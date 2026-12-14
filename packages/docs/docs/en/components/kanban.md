---
description: "A board view of columns and cards: drag cards across columns or reorder them within a column, with column reordering, WIP limits, multi-select, and swimlanes on top; every settled move emits…"
---

# Kanban

A board view of columns and cards: drag cards across columns or reorder them within a column, with column reordering, WIP limits, multi-select, and swimlanes on top; every settled move emits `oas-change` so the host can sync data. Fits staged workflows such as task boards, idea pools, and hiring pipelines.

## Basic usage

Both `columns` (column definitions) and `cards` are passed as JSON attributes (property arrays work the same). Cards are grouped by their `column` field and render `title` by default:

<DemoBlock title="Three-column board">
  <div style="width: 100%">
    <oas-kanban
      id="kanban-basic"
      columns='[{"key":"todo","title":"To do"},{"key":"doing","title":"In progress"},{"key":"done","title":"Done"}]'
      cards='[{"id":"t1","column":"todo","title":"Map the billing flow"},{"id":"t2","column":"todo","title":"Dark-theme review for the board"},{"id":"t3","column":"todo","title":"Trash-can interaction review"},{"id":"t4","column":"doing","title":"Build the kanban component"},{"id":"t5","column":"doing","title":"Polish the drop indicator"},{"id":"t6","column":"done","title":"Freeze the data channel contract"}]'
    ></oas-kanban>
    <p id="kanban-basic-log" style="width: 100%; margin: var(--oas-space-3) 0 0; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)">
      Drag any card onto another column and drop it — the oas-change feedback shows up here.
    </p>
  </div>
</DemoBlock>

## Drag across columns and reorder

HTML5 DnD: drag a card onto a target column and the drop point shows a primary-color insertion indicator (top/bottom half of a hovered card selects before/after; empty columns highlight the tail). On drop the component writes the card data (new `column` plus new order) back to `cards` and emits `oas-change` with `detail` `{ id, from, to, index }` — `index` is the insertion position in the target column (measured after removing the dragged card itself; hosts can reproduce with `splice(index, 0, card)` on the target array). Dropping back at the original spot is a no-op (no event).

<DemoBlock title="Move and reorder (independently scrolling columns)">
  <div style="width: 100%">
    <oas-kanban
      id="kanban-scroll"
      style="height: 320px"
      columns='[{"key":"backlog","title":"Backlog"},{"key":"sprint","title":"Sprint"},{"key":"verify","title":"Verifying"}]'
      cards='[{"id":"b1","column":"backlog","title":"Bulk form import"},{"id":"b2","column":"backlog","title":"Audit log export"},{"id":"b3","column":"backlog","title":"Mobile gesture tuning"},{"id":"b4","column":"backlog","title":"Theme editor presets"},{"id":"b5","column":"backlog","title":"Chart linked brushing"},{"id":"b6","column":"backlog","title":"Add Thai translations"},{"id":"s1","column":"sprint","title":"Finish the kanban component"},{"id":"s2","column":"sprint","title":"Pin qa-regression specs"},{"id":"s3","column":"sprint","title":"Recheck perf budgets"},{"id":"v1","column":"verify","title":"Verify the touch move menu"}]'
    ></oas-kanban>
    <p style="width: 100%; margin: var(--oas-space-3) 0 0; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)">
      Setting <code>height</code> on the component makes each column body scroll independently; drag a card up/down inside a column to reorder.
    </p>
  </div>
</DemoBlock>

## Column reordering

Use the drag handle on the left of each column header to move whole columns (or focus the handle and press ←/→); the drop point shows a primary-color insertion line between columns. On settle the component writes the new order back to `columns` and emits `oas-column-reorder` with `detail` `{ from, to, keys }` — `from` is the moved column's original position, `to` its new one, `keys` the full reordered list; card data is untouched. Dropping back at the original spot is a no-op. Touch devices (`pointer: coarse`) get move-left/move-right buttons inside the column header (boundary items disabled):

<DemoBlock title="Column reordering">
  <div style="width: 100%">
    <oas-kanban
      id="kanban-reorder"
      columns='[{"key":"todo","title":"To do"},{"key":"doing","title":"In progress"},{"key":"done","title":"Done"}]'
      cards='[{"id":"o1","column":"todo","title":"Draft the release checklist"},{"id":"o2","column":"doing","title":"Regression testing"},{"id":"o3","column":"done","title":"Release notes"}]'
    ></oas-kanban>
    <p id="kanban-reorder-log" style="width: 100%; margin: var(--oas-space-3) 0 0; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)">
      Drag the handle on a column header (or focus it and press ←/→) — the oas-column-reorder feedback shows up here.
    </p>
  </div>
</DemoBlock>

## WIP limits

Add `limit` (a number) to a column definition: when the column's card count exceeds it, the header count turns warning-colored and the column gets a `data-over-limit` marker. The limit is advisory, not blocking — dropping into an over-limit column still lands; whether to warn is up to the host. Unset, 0, or negative means unlimited:

<DemoBlock title="WIP limit (In progress has limit=2, currently over)">
  <div style="width: 100%">
    <oas-kanban
      columns='[{"key":"todo","title":"To do"},{"key":"doing","title":"In progress","limit":2},{"key":"done","title":"Done"}]'
      cards='[{"id":"w1","column":"doing","title":"Integrate the data channel"},{"id":"w2","column":"doing","title":"Dark-theme walkthrough"},{"id":"w3","column":"doing","title":"Tidy the regression list"},{"id":"w4","column":"todo","title":"Draft the release checklist"}]'
    ></oas-kanban>
    <p style="width: 100%; margin: var(--oas-space-3) 0 0; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)">
      The "In progress" column is 3/2 — over its limit: warning-colored count plus <code>data-over-limit</code>, yet cards can still be dropped in.
    </p>
  </div>
</DemoBlock>

## Multi-select

Ctrl/Cmd+click toggles cards into the selection; Shift+click selects a range (from the anchor card to the clicked one; both must be in the same column and the same lane band — across columns / lanes it degrades to single-select); selected cards get a primary-color outline. Drag any selected card and all selected cards move together to the drop column, emitting a single `oas-change` whose `detail` gains an `ids` array (`id` stays the first). Click blank space or press Esc to clear the selection; a plain click falls back to single-select. Touch devices have no multi-select (the move menu acts on its own card only):

<DemoBlock title="Multi-select batch move">
  <div style="width: 100%">
    <oas-kanban
      id="kanban-multi"
      columns='[{"key":"todo","title":"To do"},{"key":"doing","title":"In progress"},{"key":"done","title":"Done"}]'
      cards='[{"id":"m1","column":"todo","title":"Map the billing flow"},{"id":"m2","column":"todo","title":"Dark-theme review for the board"},{"id":"m3","column":"todo","title":"Trash-can interaction review"},{"id":"m4","column":"doing","title":"Build the kanban component"}]'
    ></oas-kanban>
    <p id="kanban-multi-log" style="width: 100%; margin: var(--oas-space-3) 0 0; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)">
      Ctrl/Cmd+click a couple of cards in "To do", then drag any of them to a target column — the batch-move feedback shows up here.
    </p>
  </div>
</DemoBlock>

## Swimlanes

`swimlane-by="fieldKey"` splits the board into horizontal bands by that field's value: each band has a header row (field value + count + fold arrow; click to fold/unfold, all expanded by default, fold state survives data changes) and its cards are grouped by column inside. Dropping a card into another band rewrites that field's value (`oas-change` detail gains `swimlane: { from, to }`); cards missing the value fall into the "(empty)" band and empty cells show a placeholder (bands derive from existing cards — no fully-empty band form). Note: the `swimlane-by` field name must not collide with the built-in `column` field (cross-band dragging rewrites that field — a same-named field would destroy column assignment). Hovering a collapsed band during a drag auto-expands it for drop targeting; cancelling the drag keeps it expanded (the user has seen the content — no rollback):

<DemoBlock title="Swimlanes (grouped by priority)">
  <div style="width: 100%">
    <oas-kanban
      id="kanban-swim"
      swimlane-by="prio"
      columns='[{"key":"todo","title":"To do"},{"key":"doing","title":"In progress"},{"key":"done","title":"Done"}]'
      cards='[{"id":"p1","column":"todo","title":"Login page redesign","prio":"High"},{"id":"p2","column":"doing","title":"Polish card dragging","prio":"High"},{"id":"p3","column":"todo","title":"Proofread the docs","prio":"Low"},{"id":"p4","column":"done","title":"Freeze the data channel","prio":"Low"},{"id":"p5","column":"todo","title":"Unscheduled task"}]'
    ></oas-kanban>
    <p id="kanban-swim-log" style="width: 100%; margin: var(--oas-space-3) 0 0; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)">
      Drag a card into another band (e.g. pull "Unscheduled task" into High) — the swimlane feedback shows up here; click a band header to fold it.
    </p>
  </div>
</DemoBlock>

## Empty columns

Empty columns show a "Drag cards here" placeholder (translated via locale); the `empty-column-text` attribute overrides it:

<DemoBlock title="Empty column with custom placeholder">
  <div style="width: 100%">
    <oas-kanban
      columns='[{"key":"open","title":"Not started"},{"key":"ship","title":"Shipped"}]'
      cards='[{"id":"e1","column":"open","title":"Waiting for scheduling"}]'
      empty-column-text="No cards yet — drag one over"
    ></oas-kanban>
  </div>
</DemoBlock>

## Custom card rendering (renderCard)

Only `title` renders by default; for richer cards (tags, owners, progress) use the `renderCard` property function: `(card) => Node | string`. A returned Node is mounted directly; a returned string renders as plain text (injection-safe). While the function is present the data is not reflected back to the `cards` attribute (functions cannot be serialized — the host owns the data); dragging still emits `oas-change` and positions/groups keep updating.

<DemoBlock title="renderCard rich cards">
  <div style="width: 100%">
    <oas-kanban
      id="kanban-render"
      columns='[{"key":"design","title":"Design"},{"key":"dev","title":"Development"}]'
      cards='[{"id":"r1","column":"design","title":"Redesign mockups","owner":"Lin Xiaoyu","state":"In review"},{"id":"r2","column":"design","title":"Icon pack tidy-up","owner":"Zhou Ke","state":"In progress"},{"id":"r3","column":"dev","title":"Board data channel","owner":"Chen Yining","state":"Integrating"}]'
    ></oas-kanban>
  </div>
</DemoBlock>

## Touch and keyboard

- Touch devices (`pointer: coarse`) cannot drive HTML5 drag: every card gets a move button in its top-right corner that opens a small menu — move up / move down / move to a column (move up is disabled on the first card, move down on the last); column headers get move-left/move-right buttons for reordering (boundary items disabled);
- Keyboard accessible: cards are focusable (`tabindex=0`), non-empty column bodies are `role="list"` (empty columns carry no list semantics), cards are `role="listitem"`, with readable names from column titles and card titles; column reordering also works by focusing the column handle and pressing ←/→;
- The move menu acts on its own card only (multi-select does not change menu behavior).

## Priority accent color (optional color)

Columns and cards may carry an optional `color` (CSS color or token) — rendered only as a **3px accent bar** (top of the column header / inline-start edge of the card, logical properties so RTL mirrors automatically). It does not color the whole column/card and does not change layout; use it for quick priority/category recognition. Absent means no accent and zero visual change. Color is not the only information channel (column/title text remains readable).

<DemoBlock title="Column and card accent color (color)">
  <div style="width: 100%">
    <oas-kanban
      columns='[{"key":"urgent","title":"Urgent","color":"var(--oas-color-danger)"},{"key":"plain","title":"Normal"}]'
      cards='[{"id":"p1","column":"urgent","title":"Fix production incident","color":"var(--oas-color-danger)"},{"id":"p2","column":"plain","title":"Update docs","color":"var(--oas-color-warning)"}]'
    ></oas-kanban>
  </div>
</DemoBlock>

## Large datasets (column virtualization)

With `height` set on a column body (host-constrained), each column body scrolls independently and renders cards for the visible window only — thousands of cards in one column keep the DOM bounded (cards outside the window are not in the DOM: an inherent virtualization trade-off, keyboard reach is limited to the rendered window, cross-window via scrolling and refocus). Cards carry `aria-posinset` (absolute position) and `aria-setsize` (full card count of the column) so screen readers can announce the full position. Without `height` (full content height) virtualization is off and behavior matches previous versions.

The estimated step for unmeasured cards defaults to 68px and can be configured via the `card-estimate` attribute (px) or the `--oas-kanban-card-step` CSS variable (attribute wins; ResizeObserver corrects measurements afterwards) — raise it when cards are clearly taller than the default to reduce first-frame offset error. Attribute changes apply immediately; the CSS variable has no built-in change notification and takes effect after any update path (attribute/data/size change).

## Column collapsing and totals

With `collapsible` (a boolean attribute, off by default — zero visual change by default), each column header in the plain layout gains a collapse button: clicking it folds the column into a narrow rail (vertical column title + card count), clicking the rail expands it back; the fold state survives data changes; folding/expanding emits `oas-collapse-change` (with `detail` `{ columnId, collapsed }`, where `columnId` is the column key). Folded columns do not accept drops (no column body); swimlanes do not offer column collapsing (the band matrix has no rail form).

The collapsed set can be host-controlled: `collapsed-columns` (a JSON string array of column keys) is parsed into the collapsed set and rebuilds the board whenever the host writes the attribute (controlled write-back); user collapse/expand interactions only dispatch the event and never write this attribute back (a controlled input channel — listening to `oas-collapse-change` and writing the attribute back gives the host fully controlled fold-state persistence); invalid JSON silently falls back to an empty set with a single dev warning. An unchanged attribute (or an echoed write-back identical to the current collapsed set) is not re-parsed and does not rebuild the board — the controlled echo never interrupts keyboard focus.

Adding an optional `summary` (a number) to a column definition renders a totals row at the bottom of that column (the label is translated with the locale): the value is business-defined by the host (effort hours, amounts, etc.); columns without `summary` (or with a non-finite value) render no totals row — each column is independent; the value re-renders when the host data updates (via the existing data channel, no new event). Swimlanes render no totals row (columns are split into bands — no column-bottom form):

<DemoBlock title="Column collapsing and totals">
  <div style="width: 100%">
    <oas-kanban
      id="kanban-collapse"
      collapsible
      columns='[{"key":"todo","title":"To do","summary":12},{"key":"doing","title":"In progress","summary":3},{"key":"done","title":"Done"}]'
      cards='[{"id":"k1","column":"todo","title":"Map the billing flow"},{"id":"k2","column":"todo","title":"Dark-theme review for the board"},{"id":"k3","column":"todo","title":"Trash-can interaction review"},{"id":"k4","column":"doing","title":"Polish the drop indicator"},{"id":"k5","column":"done","title":"Freeze the data channel contract"}]'
    ></oas-kanban>
    <p id="kanban-collapse-log" style="width: 100%; margin: var(--oas-space-3) 0 0; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)">
      Click the collapse button on a column header to fold it into a rail, click the rail to expand — the oas-collapse-change feedback shows up here.
    </p>
  </div>
</DemoBlock>

## API

### oas-kanban

#### Attributes

| Attribute | Description | Type | Default |
| --- | --- | --- | --- |
| `card-estimate` | Estimated step (px, default 68) for unmeasured cards in column virtualization: numeric values <= 0 / invalid fall back to 68; ResizeObserver progressively corrects measurements. Only when the attribute is absent is the CSS variable --oas-kanban-card-step read as a fallback (attribute wins) | — | — |
| `cards` | Card data (JSON array [{ id, column, title, ...arbitrary fields }] where column is the owning column key). After a drop the component writes the new grouping/order back to this attribute (uncontrolled write-back + attribute reflection); skipped while a renderCard function is present (the host owns the data); a card may carry an optional `color` (CSS color or token): rendered as a 3px accent bar on the card's inline-start edge (absolutely positioned, no layout shift) for priority/category; absent means no accent | `KanbanCard[] \| string` | `[]` |
| `collapsed-columns` | Host-controlled collapsed set (JSON string array of column keys): writing the attribute parses it into the collapsed set and rebuilds the board (controlled write-back; pairs with collapsible; no effect when collapsible is off or in swimlane mode); user collapse/expand interactions only dispatch oas-collapse-change and never write this attribute back (controlled input channel — the host decides whether to write it back from the event for fully controlled usage); invalid JSON / non-array silently falls back to an empty set with a single dev warning | — | — |
| `collapsible` | Column collapsing (boolean attribute, off by default — zero visual change by default): when on, each column header in the plain layout gains a collapse button; clicking it folds the column into a narrow rail (vertical column title + card count), clicking the rail expands it back; the fold state survives data changes; folded columns do not accept drops; swimlanes do not offer column collapsing (the band matrix has no rail form) | `boolean` | — |
| `columns` | Column definitions (JSON array [{ key, title, limit?, summary? }]; the same-named property array channel works identically — the setter reflects back to the attribute). limit is a WIP limit: when the column's card count exceeds it, the header count turns warning-colored and the column gets a data-over-limit marker (advisory only — drops still land); unset/0/negative = unlimited; a column may carry an optional `color`: rendered as a 3px accent bar on top of the column header (no width/layout change); a column may carry an optional `summary` (a number): a totals row renders at the bottom of the column (label via the i18n kanban.total key); absent/non-finite values render nothing and the value re-renders when the host data updates | `KanbanColumn[] \| string` | `[]` |
| `empty-column-text` | Override for the empty-column / empty swimlane-cell placeholder text (defaults to the i18n kanban.emptyColumn key, translated with the locale) | `string` | — |
| `portal` | Move menu mounting: default on — the menu portals to a body-level host when opened (escapes containing-block capture); off keeps it in place. CSS variables and theme are forwarded | `string` | `on` |
| `swimlane-by` | Swimlane field key: splits the board into horizontal bands by that field's value (band header = fold arrow + field value + count; all expanded by default, fold state survives data changes); missing/empty values fall into the "(empty)" band; dropping a card into another band rewrites the swimlane field value; omit for the plain column layout | `string` | — |

#### Property (JS property; see each row for attribute reflection)

| Property | Description | Type | Default |
| --- | --- | --- | --- |
| `renderCard` | Custom card renderer (card) => Node \| string (property channel; functions cannot be serialized and stay out of attributes/SSR). A returned Node mounts directly; a returned string renders as plain text (injection-safe). While present, card data is not reflected back to the cards attribute (the host owns the data) while drag and the touch move menu still emit oas-change. Set to null to restore the default title rendering | `KanbanCardRenderer \| null` | — |

#### Events

| Event | Description |
| --- | --- |
| `oas-change` | Emitted after a drag cross-column move, an in-column reorder, or a touch move-menu action settles (dropping back at the original spot emits nothing). detail { id, from, to, index } — from/to are column keys, index is the insertion position in the target column (measured after removing the moved cards; hosts can reproduce with splice(index, 0, card) on the target array); multi-select drags move all selected cards and emit one event whose detail gains ids (all selected ids in data order, id is the first); cross-swimlane drops also gain swimlane { from, to } (the swimlane field value change) |
| `oas-collapse-change` | Emitted after a column folds/expands (clicking the column-head collapse button or the folded rail). detail { columnId, collapsed } — columnId is the column key, collapsed is the post-toggle fold state (true=folded, false=expanded); summary value changes emit no event (they re-render through the existing data channel) |
| `oas-column-reorder` | Emitted after a column reorder settles (column-head handle drag / keyboard ←/→ / touch move buttons; no-op at the original position emits nothing). detail { from, to, keys } — from is the moved column's original position, to its new position after the reorder, keys the full reordered list of column keys; the component also writes the new order back to the columns attribute (card data is untouched) |

#### CSS Variables

| CSS Variable | Default |
| --- | --- |
| `--oas-kanban-card-color` | `transparent` |
| `--oas-kanban-column-color` | `transparent` |
| `--oas-kanban-column-min-height` | `60px` |
| `--oas-kanban-column-min-width` | `220px` |
| `--oas-kanban-rail-title-max-height` | `180px` |
| `--oas-kanban-rail-width` | `44px` |

<script setup>
import { onMounted } from 'vue'

onMounted(() => {
  customElements.whenDefined('oas-kanban').then(() => {
    // Basic usage: oas-change feedback
    const basic = document.querySelector('#kanban-basic')
    if (basic) {
      const titles = {}
      for (const c of basic.cards) titles[c.id] = c.title
      const log = document.querySelector('#kanban-basic-log')
      basic.addEventListener('oas-change', (e) => {
        const { id, from, to, index } = e.detail
        if (log) log.textContent = `oas-change emitted: "${titles[id] ?? id}" moved from "${from}" to "${to}" at position ${index + 1}.`
      })
    }

    // Custom rendering: renderCard property channel (functions cannot be serialized — attach in onMounted)
    const render = document.querySelector('#kanban-render')
    if (render) {
      render.renderCard = (card) => {
        const box = document.createElement('div')
        box.style.cssText = 'display:flex;flex-direction:column;gap:var(--oas-space-1);padding-inline-end:var(--oas-space-4)'
        const title = document.createElement('span')
        title.textContent = card.title
        title.style.fontWeight = '500'
        const meta = document.createElement('span')
        meta.style.cssText = 'display:flex;gap:var(--oas-space-2);align-items:center;color:var(--oas-color-text-secondary);font-size:var(--oas-font-size-xs)'
        const owner = document.createElement('span')
        owner.textContent = card.owner
        const state = document.createElement('oas-tag')
        state.textContent = card.state
        state.setAttribute('size', 'small')
        meta.appendChild(owner)
        meta.appendChild(state)
        box.appendChild(title)
        box.appendChild(meta)
        return box
      }
    }

    // Column reordering: oas-column-reorder feedback
    const reorder = document.querySelector('#kanban-reorder')
    if (reorder) {
      const log = document.querySelector('#kanban-reorder-log')
      reorder.addEventListener('oas-column-reorder', (e) => {
        const { from, to, keys } = e.detail
        if (log) log.textContent = `oas-column-reorder emitted: column ${from + 1} moved to position ${to + 1}; new order [${keys.join(', ')}].`
      })
    }

    // Multi-select batch move: ids feedback on oas-change
    const multi = document.querySelector('#kanban-multi')
    if (multi) {
      const titles = {}
      for (const c of multi.cards) titles[c.id] = c.title
      const log = document.querySelector('#kanban-multi-log')
      multi.addEventListener('oas-change', (e) => {
        const { id, ids, from, to } = e.detail
        const moved = (ids ?? [id]).map((cardId) => titles[cardId] ?? cardId)
        if (log) log.textContent = `Moved ${moved.length} card(s) (${moved.join(', ')}) from "${from}" to "${to}".`
      })
    }

    // Swimlanes: cross-band drop feedback
    const swim = document.querySelector('#kanban-swim')
    if (swim) {
      const titles = {}
      for (const c of swim.cards) titles[c.id] = c.title
      const log = document.querySelector('#kanban-swim-log')
      swim.addEventListener('oas-change', (e) => {
        const { id, swimlane } = e.detail
        if (!swimlane) return
        if (log) log.textContent = `"${titles[id] ?? id}" moved from the "${swimlane.from || '(empty)'}" band to "${swimlane.to || '(empty)'}".`
      })
    }

    // Column collapsing: oas-collapse-change feedback
    const collapse = document.querySelector('#kanban-collapse')
    if (collapse) {
      const titles = {}
      for (const c of collapse.columns) titles[c.key] = c.title
      const log = document.querySelector('#kanban-collapse-log')
      collapse.addEventListener('oas-collapse-change', (e) => {
        const { columnId, collapsed } = e.detail
        if (log) log.textContent = `oas-collapse-change emitted: column "${titles[columnId] ?? columnId}" ${collapsed ? 'folded into a rail' : 'expanded'}.`
      })
    }
  })
})
</script>
