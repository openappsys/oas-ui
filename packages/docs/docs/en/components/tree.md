---
description: Displays hierarchical data with support for expand / collapse, selection, cascading checks, multi-select by click, search filtering, lazy loading, keyboard operation, and node drag-and-drop.
---

# Tree

Displays hierarchical data with support for expand / collapse, selection, cascading checks, multi-select by click, search filtering, lazy loading, keyboard operation, and node drag-and-drop.

> **⚠️ Breaking change (v2.5): `expanded` / `checked` changed from comma-separated strings to JSON string arrays.**
> The old form `expanded="a,b"` / `checked="a-1,b"` no longer works — migrate to `expanded='["a","b"]'` / `checked='["a-1","b"]'`.
> Why: keys containing commas broke comma-string parsing; JSON arrays unify the shape with `oas-tree-select`'s `expanded` / `value`. If your keys may contain commas, rebuild the attribute using the array form when upgrading.

## Basic Usage

<DemoBlock title="Hierarchical tree">
  <div style="width: 100%">
    <oas-tree data='[{"key":"a","label":"Node A","children":[{"key":"a-1","label":"Child 1"},{"key":"a-2","label":"Child 2"}]},{"key":"b","label":"Node B","children":[{"key":"b-1","label":"Child 1"}]},{"key":"c","label":"Node C"}]'></oas-tree>
  </div>
</DemoBlock>

Click the expand arrow to show / hide child nodes; click a node label to select it. The tree is fully keyboard operable (↑/↓ move focus, → expand, ← collapse, Home/End, Space toggles a checkbox, Enter activates).

Touch adaptation: the expand arrow stays visually 20px, while its hit area grows to the 44px touch target under coarse pointers (via an invisible ::before overlay), keeping both tap accuracy and visual density.

<DemoBlock title="Persisting expansion (oas-expand → host storage → initial restore)">
  <div style="width: 100%">
    <oas-tree id="tree-persist" data='[{"key":"pa","label":"Node A","children":[{"key":"pa-1","label":"Child 1"},{"key":"pa-2","label":"Child 2"}]},{"key":"pb","label":"Node B","children":[{"key":"pb-1","label":"Child 1"}]},{"key":"pc","label":"Node C"}]'></oas-tree>
    <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: 0">
      Persisted expanded keys: <span id="tree-persist-status" style="font-family: ui-monospace, monospace">—</span> (restored after a reload)
    </p>
  </div>
</DemoBlock>

To persist expansion, **listen to `oas-expand` — do not poll the `expanded` attribute**. Every interaction reports the change; store it and feed the key array back into `expanded` on the next render:

```js
const KEY = 'tree-expanded'
tree.addEventListener('oas-expand', (e) => {
  const keys = new Set(JSON.parse(localStorage.getItem(KEY) ?? '[]'))
  e.detail.expanded ? keys.add(e.detail.key) : keys.delete(e.detail.key)
  localStorage.setItem(KEY, JSON.stringify([...keys]))
})
tree.setAttribute('expanded', localStorage.getItem(KEY) ?? '[]') // initial restore
```

`oas-expand` covers every **user interaction** (expand arrow, `expand-trigger="node"`, keyboard →/←); the imperative methods (`expand` / `collapse` / `expandAll` / `collapseAll` / `scrollTo`) only write `expanded` and emit no event — if you use them, persist the attribute yourself after the call.

## Controlled Expansion and Selection

<DemoBlock title="Initial expansion and selection">
  <div style="width: 100%">
    <oas-tree expanded='["a"]' selected="a-1" data='[{"key":"a","label":"Node A","children":[{"key":"a-1","label":"Child 1"},{"key":"a-2","label":"Child 2"}]},{"key":"b","label":"Node B"}]'></oas-tree>
  </div>
</DemoBlock>

`expanded` is a JSON string array (e.g. `'["a","b"]'`), `selected` is the selected node key. It composes with `default-expand-all` (expand everything on first render; an explicit `expanded` wins), `auto-expand-parent` (automatically fill in ancestors when a deep key is injected externally), and `expand-trigger="node"` (clicking a node also expands / collapses it).

## Checkboxes (Cascading)

<DemoBlock title="Cascading checks (parent selects all, half state shown)">
  <div style="width: 100%">
    <oas-tree id="tree-check" checkable check-strategy="all" expanded='["grp"]' data='[{"key":"grp","label":"R&D team","children":[{"key":"fe","label":"Frontend","children":[{"key":"a-1","label":"Member A"},{"key":"a-2","label":"Member B"}]},{"key":"be","label":"Backend","children":[{"key":"b-1","label":"Member C"},{"key":"b-2","label":"Member D"}]}]},{"key":"ops","label":"Ops"}]'></oas-tree>
    <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: 0">
      Checked set (<code>checked</code> attribute, JSON array): <span id="tree-check-value" style="font-family: ui-monospace, monospace">—</span>
    </p>
  </div>
</DemoBlock>

With `checkable` the model is **cascading** (same semantics as `oas-tree-select`): checking a parent checks all its checkable children; when every child of a parent becomes checked the parent converges to checked; partial children show the parent checkbox in half state (`indeterminate`).

- `check-strategy`: `all` (default, parents + children all in the value) / `parent` (collapse fully-checked children into their parent) / `child` (leaves only);
- `check-strictly`: decouple parent/child — no cascading, no half state;
- Data can mark `disableCheckbox: true` to disable a single node's checkbox (skipped by the cascade); use the component-level `disabled` attribute to disable all interaction.

<DemoBlock title="Non-cascading checks (check-strictly) & default expand">
  <div style="width: 100%">
    <oas-tree checkable check-strictly default-expand-all auto-expand-parent data='[{"key":"x","label":"Parent X (no cascading)","children":[{"key":"x-1","label":"Child 1"},{"key":"x-2","label":"Child 2"}]},{"key":"y","label":"Parent Y"}]'></oas-tree>
    <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: 0">
      <code>check-strictly</code> disables cascading; <code>default-expand-all</code> expands everything initially; <code>auto-expand-parent</code> auto-fills ancestor expansion when the host writes the <code>expanded</code> attribute (checking / clicking does not trigger it).
    </p>
  </div>
</DemoBlock>

<DemoBlock title="Empty state (empty text & empty slot)">
  <div style="width: 100%">
    <oas-tree empty="The tree is empty"></oas-tree>
    <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: 0">
      The <code>empty</code> attribute customizes the empty text; rich content can go in <code>template[slot="empty"]</code>.
    </p>
  </div>
</DemoBlock>

## Multi-Select by Click

<DemoBlock title="Multi-select (multiple, click again to deselect)">
  <div style="width: 100%">
    <oas-tree multiple selected='["a-1","c"]' data='[{"key":"a","label":"Node A","children":[{"key":"a-1","label":"Child 1"},{"key":"a-2","label":"Child 2"}]},{"key":"b","label":"Node B","disabled":true},{"key":"c","label":"Node C"}]'></oas-tree>
  </div>
</DemoBlock>

With `multiple`, `selected` becomes a JSON string array: a plain click toggles that key (click again to deselect), Ctrl/⌘-click toggles, and **Shift-click selects a range from the anchor in current visible order** (Ctrl/⌘+Shift adds the range to the existing selection; plain Shift replaces it). **Shift+↑/↓ extends the anchor range to the focused row** (Ctrl/⌘+Shift adds; plain Shift replaces). The `oas-select` detail also includes `selectedIds` with the full selection set. Checkboxes (`checkable`) and click-selection (`multiple` / `selected`) are two independent models and can be combined.

## Expansion Behaviour

<DemoBlock title="Accordion + tree lines + expand on node click">
  <div style="width: 100%">
    <oas-tree accordion expand-trigger="node" tree-lines data='[{"key":"g1","label":"Category 1","children":[{"key":"g1-1","label":"Item 1"}]},{"key":"g2","label":"Category 2","children":[{"key":"g2-1","label":"Item 2"}]},{"key":"g3","label":"Category 3","children":[{"key":"g3-1","label":"Item 3"}]}]'></oas-tree>
  </div>
</DemoBlock>

- `accordion`: expanding a node collapses its siblings at the same level (mutually exclusive);
- `tree-lines`: renders ancestor indent guides (attribute name matches `oas-tree-select`);
- `expand-trigger="node"`: clicking the node text also expands / collapses (default `"toggle"` only reacts to the arrow);
- `auto-expand-parent`: when the host sets `expanded` to a deep key (`setAttribute('expanded', '["deep-key"]')`), the component automatically fills in the ancestors.

## Search Filtering

<DemoBlock title="In-tree filtering (keeps matched branches; optional highlight)">
  <div style="width: 100%">
    <oas-input id="tree-filter-input" placeholder="Type to filter (e.g. React)" style="width: 100%; margin-bottom: var(--oas-space-2)"></oas-input>
    <oas-tree id="tree-filter" filter-highlight data='[{"key":"fe","label":"Frontend","children":[{"key":"fe-react","label":"React team","children":[{"key":"r1","label":"Member R"}]},{"key":"fe-vue","label":"Vue team"}]},{"key":"be","label":"Backend","children":[{"key":"be-node","label":"Node team"}]}]'></oas-tree>
  </div>
</DemoBlock>

`filter` is the search term (attribute-driven; the host places the search box itself, here wired to an `oas-input`). Matches keep all their ancestors (path context) and the whole matched subtree, independent of the expanded state; no match shows the empty state. `filter-highlight` wraps matched slices of the default label text in `<mark>`. Use the `filterNode(label, node)` property for custom matching (default: case-insensitive label containment).

## Field Mapping

<DemoBlock title="Field aliases (field-names)">
  <div style="width: 100%">
    <oas-tree field-names='{"key":"id","label":"name","children":"subs","disabled":"off"}' expanded='["dept"]' data='[{"id":"dept","name":"Department","subs":[{"id":"alice","name":"Alice"},{"id":"bob","name":"Bob","off":true}]}]'></oas-tree>
  </div>
</DemoBlock>

Use `field-names` (a JSON object mapping the keys `key`/`label`/`children`/`disabled`/`isLeaf`/`loaded` to your data field names) when your data shape differs — normalization happens once at the data entry and shares the same field machinery as `oas-tree-select`.

## Disabled States

<DemoBlock title="Node-level disabled / selectable / disableCheckbox">
  <div style="width: 100%">
    <oas-tree expanded='["p"]' data='[{"key":"p","label":"Permission","children":[{"key":"read","label":"Read only","disabled":true},{"key":"write","label":"Write","disableCheckbox":true},{"key":"no-sel","label":"Not selectable","selectable":false}]}]'></oas-tree>
  </div>
</DemoBlock>

- Node `disabled: true`: the whole row is inert (no click / expand / check);
- Node `selectable: false`: excluded from click and keyboard selection, while checkboxes and expansion still work;
- Node `disableCheckbox: true`: the checkbox is disabled and skipped by the cascade;
- Component-level `disabled`: disables all interaction on the whole tree (read-only tree).

Component-level disabling can be toggled dynamically (writing / removing the `disabled` attribute takes effect immediately; the config-provider global disable injection uses the same channel):

<DemoBlock title="Whole-tree disabled (disabled, toggleable)">
  <div style="width: 100%">
    <oas-tree id="tree-host-disabled" disabled checkable expanded='["p"]' data='[{"key":"p","label":"Root","children":[{"key":"p-1","label":"Child 1"},{"key":"p-2","label":"Child 2"}]}]'></oas-tree>
    <oas-space size="small" style="margin-top: var(--oas-space-2)">
      <oas-button id="tree-host-disabled-toggle" size="small">Re-enable</oas-button>
      <span id="tree-host-disabled-out" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)">Whole tree disabled: select / expand / check all stop responding</span>
    </oas-space>
  </div>
</DemoBlock>

## Imperative Methods and Scrolling

<DemoBlock title="Expand all / collapse all / locate a node">
  <div style="width: 100%">
    <div style="display: flex; gap: var(--oas-space-2); margin-bottom: var(--oas-space-2)">
      <oas-button id="tree-cmd-expand-all" size="small">Expand all</oas-button>
      <oas-button id="tree-cmd-collapse-all" size="small">Collapse all</oas-button>
      <oas-button id="tree-cmd-scroll" size="small">Scroll to "Child 58"</oas-button>
    </div>
    <oas-tree id="tree-cmd" height="200" row-height="32" data='[]'></oas-tree>
  </div>
</DemoBlock>

Imperative methods (data stays host-controlled; the methods only recompute the expansion set / scroll position):

- `expandAll()` / `collapseAll()`: expand / collapse every node;
- `expand(keys: string[])` / `collapse(keys: string[])`: expand / collapse the given keys;
- `scrollTo(key, { expand?: boolean })`: scroll the node into view (expands the ancestor chain by default; pass `expand: false` to leave the expanded state untouched).

## Lazy Loading

<DemoBlock title="Lazy loading (async child fill-in on expand)">
  <div style="width: 100%">
    <oas-tree id="tree-lazy" lazy data='[{"key":"dir-a","label":"Folder A"},{"key":"dir-b","label":"Folder B","isLeaf":true},{"key":"file-1","label":"File 1","isLeaf":true}]'></oas-tree>
    <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: 0">
      <span id="tree-lazy-status">Click the expand arrow before "Folder A" to trigger loading</span>
    </p>
  </div>
</DemoBlock>

<DemoBlock title="Lazy load failure retry (oas-load-error)">
  <div style="width: 100%">
    <oas-tree id="tree-lazy-fail" lazy data='[{"key":"ok","label":"Succeeds"},{"key":"fail","label":"Fails first (click twice for retry)"}]'></oas-tree>
    <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: 0">
      <span id="tree-lazy-fail-status">Click "Fails first"'s expand arrow to see the error event and retry</span>
    </p>
  </div>
</DemoBlock>

With `lazy`, nodes without `children` and not marked `isLeaf` / `loaded` are considered "not loaded": clicking the expand arrow emits `oas-load` (`detail: { key }`) and calls the `load` callback; the host refills the child nodes and resets the `data` attribute. During loading, a loading placeholder is shown in place of the expand arrow (replaceable via `template[slot="toggle-loading"]`); after the fill-in completes, the node auto-expands and the placeholder is removed. When the `load` callback returns a Promise that rejects, the component clears the loading state, rolls the expansion back, and emits `oas-load-error` (`detail: { key, error }`) — the node is clickable again to retry. Nodes marked `isLeaf: true` do not show an expand arrow.

> **⚠️ Under lazy loading the expanded state belongs to the component: read `oas-expand` for persistence, never write `expanded` back.**
> Expansion caused by interactions is already written into `expanded` by the component. If the host also writes its
> own cached expansion set back, the loading state and the component state keep overwriting each other — typically
> **an already-collapsed folder gets resurrected**, and refilled data plus the expansion set compound until the row
> count grows without bound (observed in a host app). Persist by listening to `oas-expand`
> (`detail: { key, expanded, node }`) only, restore once on the initial render, and never poll `expanded` to infer state.
>
> To **refresh a single folder** (re-fetch its children): collapse the node, then remove its `children` from `data`
> (do not set `children: []` — an empty array means "loaded and empty"), reset `data`, then expand again to trigger
> `oas-load` anew.

## Node Drag and Drop

<DemoBlock title="Draggable (reorder / reparent)">
  <div style="width: 100%">
    <oas-tree id="tree-dnd" draggable expanded='["grp-1"]' data='[{"key":"grp-1","label":"Group 1","children":[{"key":"item-1","label":"Item 1"},{"key":"item-2","label":"Item 2"}]},{"key":"grp-2","label":"Group 2","children":[{"key":"item-3","label":"Item 3"}]}]'></oas-tree>
    <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: 0">
      <span id="tree-dnd-status">Drag a node to the upper / lower / middle of a target row to insert before / after / inside it</span>
    </p>
  </div>
</DemoBlock>

With `draggable`, nodes can be dragged to reorder or reparent: dropping on the top 25% of a target row inserts before it (`before`), the bottom 25% inserts after it (`after`), and the middle (when the target is expandable) moves it inside (`inner`; when the target is not expandable the middle falls back to `before` / `after` by the upper / lower half). An insertion line and highlight feedback are shown during the drag; on release, `oas-node-drop` is emitted (`detail: { dragKey, dropKey, position }`) and the host updates the data and resets the `data` attribute. Dropping on empty tree space moves the node to the root (`dropKey` empty string, `position: 'inner'`).

The full drag lifecycle is also observable: `oas-node-dragstart` (`detail: { dragKey }`), `oas-node-dragover` / `oas-node-dragleave` (`detail: { dragKey, dropKey, position }`; `dropKey` is empty and `position` is `'inner'` over blank space), and `oas-node-dragend` (`detail: { dragKey }`) — useful for custom drag hints or cross-tree interactions.

Guard the drop targets with the property callbacks (rejected during the drag — no insertion line feedback):

```js
tree.allowDrop = ({ dragKey, dropKey, position }) => dropKey !== 'grp-1' // disallow dropping into this node
tree.allowDrag = (node) => node.key !== 'item-1' // this node cannot be dragged
```

> Built-in cycle guard: dropping a node onto itself or any of its own descendants (in `before`, `after`, or `inner` position) is always rejected — no `oas-node-dragover` / `oas-node-drop` is emitted and no insertion indicator is shown, even if `allowDrop` returns `true`, preventing cyclic `data` updates that would detach the subtree from the root.

## Large Data Sets (Virtual Scroll)

<DemoBlock title="Virtual scroll with 10k nodes">
  <div style="width: 100%">
    <oas-tree id="tree-virtual" virtual height="360" item-height="32" expanded='["n0"]'></oas-tree>
    <div style="margin-top: var(--oas-space-2); display: flex; gap: var(--oas-space-2); align-items: center">
      <oas-button size="small" id="tree-virtual-generate">Generate 10,000 nodes</oas-button>
      <span id="tree-virtual-status" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)"></span>
    </div>
  </div>
</DemoBlock>

`virtual` turns on client-side virtual scrolling: the tree flattens the currently expanded, visible nodes into a linear list and renders only the slice that fits the viewport (reusing `oas-virtual-list`). With tens of thousands of nodes the DOM holds only "viewport rows + top/bottom buffer", and scrolling just recomputes the window.

- `height`: viewport height (px, default `360`); `item-height`: row height (px, default `32`; the default can be overridden with the `--oas-tree-row-height` token, `row-height` is the legacy name and `item-height` wins when both are present).
- `height="fill"`: follow the container height (see below) — the right choice when the tree should fill a panel.
- Expanding / collapsing / data changes recompute the window immediately and keep the scroll position (no jump back to the top). The expanded state still lives in the `expanded` attribute and survives scrolling and re-renders.
- Keyboard navigation (↑↓ / Home / End / →←) and `scrollTo()` work against the **full flattened list**: when the target row is outside the window it is scrolled into view and then focused, so moving across windows never stalls.
- ARIA keeps full-data semantics: each row's `aria-posinset` / `aria-setsize` reflect its position in the whole hierarchy, not in the rendered slice.

> Compatibility: the previous usage with only `height` (no `virtual`) still enables virtual scrolling, unchanged.

### Container-driven height (height="fill")

<DemoBlock title="height=&quot;fill&quot; fills the container (240px box, 8px padding)">
  <div style="height: 240px; padding: 8px; box-sizing: border-box; border: 1px solid var(--oas-color-border); border-radius: var(--oas-radius-md)">
    <oas-tree id="tree-fill" height="fill" item-height="32" expanded='["f0"]' data='[{"key":"f0","label":"Project A","children":[{"key":"f0-1","label":"Task 1"},{"key":"f0-2","label":"Task 2"},{"key":"f0-3","label":"Task 3"}]},{"key":"f1","label":"Project B"},{"key":"f2","label":"Project C"},{"key":"f3","label":"Project D"},{"key":"f4","label":"Project E"},{"key":"f5","label":"Project F"},{"key":"f6","label":"Project G"},{"key":"f7","label":"Project H"},{"key":"f8","label":"Project I"},{"key":"f9","label":"Project J"}]'></oas-tree>
  </div>
  <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: var(--oas-space-2) 0 0">
    The tree follows the container's content box (240 − 16 padding − 2 border) and re-fits when the container resizes.
  </p>
</DemoBlock>

`height="fill"` makes the component measure the content box of its **direct parent** (`clientHeight` minus top/bottom `padding`):

- **Do not sync the container's pixel height into the `height` attribute by hand** — that creates a "measure → write attribute → re-render → measure again" feedback loop (a host measured a steady +8px per second), and forgetting to subtract padding leaves a fixed offset. With `fill`, a built-in ResizeObserver follows the container: it only updates the internal viewport height and **never writes back to `height`**; callbacks with an unchanged value (including sub-pixel jitter) are skipped.
- The parent must be a **definite-height** container (fixed height / flex / grid stretch). If the parent's height is driven by its content there is no spare space to fill, and `fill` degrades to the current viewport height. When several trees share one container, wrap each in its own element — `fill` measures the **direct parent**.
- `height="fill"` enables virtual scrolling just like setting `height` alone.
- The `check-all` row and the tree's own vertical padding are subtracted from the available height, so the tree is never pushed past the container bottom.
- When no size can be measured (hidden / unlaid-out container) it falls back to the default `360`, and the ResizeObserver corrects it once the container becomes visible.

## Custom Node Rendering

<DemoBlock title="Custom nodes (icon + rich text)">
  <div style="width: 100%">
    <oas-tree id="tree-custom" expanded='["proj-a"]' data='[{"key":"proj-a","label":"Project A","children":[{"key":"task-1","label":"Task 1"},{"key":"task-2","label":"Task 2"},{"key":"task-3","label":"Task 3"}]},{"key":"proj-b","label":"Project B","children":[{"key":"task-4","label":"Task 4"}]},{"key":"notes","label":"Notes"}]'>
      <template slot="toggle">
        <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
          <path d="M6 4 L10 8 L6 12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </template>
      <template slot="node">
        <svg class="node-demo-glyph" width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
          <rect x="3" y="2.5" width="10" height="11" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.3"/>
          <path d="M6 7.5 H10" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>
        </svg>
        <span data-node-label style="min-width: 60px; display: inline-block"></span>
        <span class="node-demo-count" style="font-size: var(--oas-font-size-xs); padding: 0 6px; border-radius: 999px; background: var(--oas-color-bg-hover); color: var(--oas-color-text-primary); display: inline-block; margin-left: var(--oas-space-2)"></span>
      </template>
    </oas-tree>
  </div>
</DemoBlock>

Node content can be provided as a static skeleton via `template[slot="node"]` (the `[data-node-label]` node is bound to the node label automatically), and `template[slot="toggle"]` replaces the default expand arrow. After each node row renders, `oas-node-render` is emitted (`detail: { node, element, level, expanded, selected, checked }`); the host can listen and rewrite `element` into any icon / rich text. In this example the task-count badge is written by that event. Keyboard access and ARIA (`treeitem` / `aria-expanded` / `aria-level`) stay intact under custom rendering.

<style>
  /* demo node custom-render styles: slot content lives in light DOM with unique class names,
     placed at file top level so Vue does not drop style tags inside DemoBlock templates */
  .node-demo-glyph { width: 14px; height: 14px; color: var(--oas-color-primary); margin-right: var(--oas-space-1); vertical-align: -2px; }
  .node-demo-count { margin-left: var(--oas-space-2); font-size: var(--oas-font-size-xs); color: var(--oas-color-text-primary); background: var(--oas-color-bg-hover); border-radius: 999px; padding: 0 6px; }
  .node-demo-glyph + [data-node-label] { font-weight: 500; }
</style>

## Directory Mode (File Browser)

<DemoBlock title="Directory mode (file browser style)">
  <div style="width: 100%">
    <oas-tree id="tree-dir" directory tree-lines expanded='["src","assets"]' data='[{"key":"src","label":"src","children":[{"key":"components","label":"components","children":[{"key":"button.tsx","label":"button.tsx","isLeaf":true},{"key":"tree.tsx","label":"tree.tsx","isLeaf":true}]},{"key":"index.ts","label":"index.ts","isLeaf":true}]},{"key":"assets","label":"assets","children":[{"key":"logo.svg","label":"logo.svg","isLeaf":true}]},{"key":"package.json","label":"package.json","isLeaf":true},{"key":"README.md","label":"README.md","isLeaf":true}]'></oas-tree>
  </div>
</DemoBlock>

With `directory`, the tree renders in a file-browser style: nodes with `children` (or not yet loaded under lazy) show a folder icon, nodes with `isLeaf` / no `children` show a file icon; the folder icon switches between collapsed / expanded, and the depth-based indent and hover row highlight follow the row styles. Combine with `tree-lines` to show ancestor guide lines.

## File Explorer Recipe

A file explorer does not need a new component: use `oas-tree directory` as the body and compose the toolbar, breadcrumb, upload, context menu and selected-path display on the host side. The demo shows the directory tree, expand/collapse, breadcrumb, selected path and the inline-rename entry point.

<DemoBlock title="Directory tree + toolbar + breadcrumb + selected path">
  <div style="width: 100%">
    <div style="display:flex;gap:var(--oas-space-2);flex-wrap:wrap;align-items:center;margin-bottom:var(--oas-space-2)">
      <oas-button id="tree-explorer-expand" size="small">Expand all</oas-button>
      <oas-button id="tree-explorer-collapse" size="small">Collapse all</oas-button>
      <span id="tree-explorer-path" style="color:var(--oas-color-text-secondary);font-size:var(--oas-font-size-sm)">No node selected</span>
    </div>
    <oas-breadcrumb id="tree-explorer-crumb" separator="chevron-right" items='[{"label":"Root"}]' style="margin-bottom:var(--oas-space-2)"></oas-breadcrumb>
    <oas-tree
      id="tree-explorer-tree"
      directory
      tree-lines
      can-rename
      selectable
      height="220"
      data='[{"key":"src","label":"src","children":[{"key":"components","label":"components","children":[{"key":"button.tsx","label":"button.tsx","isLeaf":true},{"key":"tree.tsx","label":"tree.tsx","isLeaf":true}]},{"key":"index.ts","label":"index.ts","isLeaf":true}]},{"key":"assets","label":"assets","children":[{"key":"logo.svg","label":"logo.svg","isLeaf":true}]},{"key":"package.json","label":"package.json","isLeaf":true},{"key":"README.md","label":"README.md","isLeaf":true}]'
    ></oas-tree>
    <p style="color:var(--oas-color-text-secondary);font-size:var(--oas-font-size-sm);margin:var(--oas-space-2) 0 0">
      Select a node, then double-click its label or press F2 to rename. Upload, new-folder and context menu are composed by the host with `oas-upload` / `oas-context-menu`.
    </p>
  </div>
</DemoBlock>

## Node Renaming

<DemoBlock title="Inline renaming (double-click or F2, Enter commits / Esc cancels)">
  <div style="width: 100%">
    <oas-tree id="tree-rename" can-rename data='[{"key":"fe","label":"R&D team","children":[{"key":"a-1","label":"Member A"},{"key":"a-2","label":"Protected member","renamable":false}]},{"key":"ops","label":"Ops team"}]'></oas-tree>
    <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: 0">
      <span id="tree-rename-status">Double-click "R&D team" or one of its children, or press F2 after selecting a node</span>
    </p>
  </div>
</DemoBlock>

With `can-rename`, node renaming is enabled: **double-click a node label** (or press **F2** with the node focused) enters the inline editing state; **Enter / blur commits**, **Esc cancels** (restores the old value without emitting). While editing, arrow keys stay inside the input so tree roving keyboard navigation is unaffected; mark a node `renamable: false` in the data to disable renaming for that node individually.

Data stays host-controlled: on commit the component only **emits `oas-node-rename`** (`detail: { key, label, oldLabel }`) and never mutates the data model — the host listens, writes the new label back into the data, and resets the `data` attribute; only then does the row show the new name. If the host does nothing, the old value is kept (no desync from one-sided component mutation).

## Expand / Collapse Transition

<DemoBlock title="Expand/collapse motion (toggle to compare)">
  <div style="width: 100%">
    <div style="display: flex; gap: var(--oas-space-2); align-items: center; margin-bottom: var(--oas-space-2)">
      <oas-button id="tree-motion-toggle" size="small">Enable motion</oas-button>
      <span id="tree-motion-status" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)">Motion off (expand arrow toggles instantly)</span>
    </div>
    <oas-tree id="tree-motion" data='[{"key":"g1","label":"Group 1","children":[{"key":"g1-1","label":"Item 1-1","children":[{"key":"g1-1-a","label":"Leaf A"},{"key":"g1-1-b","label":"Leaf B"}]},{"key":"g1-2","label":"Item 1-2"}]},{"key":"g2","label":"Group 2","children":[{"key":"g2-1","label":"Item 2-1"},{"key":"g2-2","label":"Item 2-2"}]}]'></oas-tree>
  </div>
</DemoBlock>

With `motion`, expand/collapse animates with a **height transition** (off by default): expanding grows the newly added child rows smoothly from zero height to their natural height; collapsing first shrinks the child rows away before removing them. Duration and easing follow the `--oas-transition-*` tokens. In virtual-scroll mode (a `height` is set) the expand entrance degrades to a fade and collapse switches instantly — virtual rows use a fixed height where height animation would cause jank and misalignment. The animation respects `prefers-reduced-motion` (auto-disabled when the user asks for reduced motion).

## Expand / Collapse Event

<DemoBlock title="oas-expand (node expand / collapse)">
  <div style="width: 100%">
    <oas-tree id="tree-expand-event" expanded='["a"]' data='[{"key":"a","label":"Node A","children":[{"key":"a-1","label":"Child 1","children":[{"key":"a-1-1","label":"Grandchild 1-1"}]}]},{"key":"b","label":"Node B"}]'></oas-tree>
    <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: 0">
      Last action: <span id="tree-expand-status">Click an expand arrow</span>
    </p>
  </div>
</DemoBlock>

Every expand/collapse interaction (toggle arrow, `expand-trigger="node"`, keyboard →/←) emits `oas-expand` with `detail: { key, expanded, node }` — `node` is a snapshot of the data node, so hosts can drive other views from it.

## Events

<DemoBlock title="Selection and check events">
  <div style="width: 100%">
    <oas-tree id="tree-event" checkable expanded='["a"]' data='[{"key":"a","label":"Node A","children":[{"key":"a-1","label":"Child 1"}]},{"key":"b","label":"Node B"}]'></oas-tree>
    <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: 0">
      Selected: <span id="tree-select">—</span> · Checked: <span id="tree-check">—</span>
    </p>
  </div>
</DemoBlock>

<script setup>
import { onMounted } from 'vue'
onMounted(() => {
  // Expansion persistence demo: oas-expand → localStorage → initial restore into expanded.
  // Demonstrates API discoverability: no need to poll the expanded attribute (imperative
  // methods emit no event — see the prose note above).
  const persistTree = document.querySelector('#tree-persist')
  if (persistTree) {
    const PERSIST_KEY = 'oas-tree-persist-demo'
    const readKeys = () => {
      try {
        const raw = JSON.parse(localStorage.getItem(PERSIST_KEY) ?? '[]')
        return Array.isArray(raw) ? raw : []
      } catch {
        return []
      }
    }
    const showKeys = () => {
      const el = document.querySelector('#tree-persist-status')
      if (el) el.textContent = readKeys().join(', ') || '—'
    }
    persistTree.setAttribute('expanded', JSON.stringify(readKeys())) // initial restore
    showKeys()
    persistTree.addEventListener('oas-expand', (e) => {
      const keys = new Set(readKeys())
      if (e.detail.expanded) keys.add(e.detail.key)
      else keys.delete(e.detail.key)
      localStorage.setItem(PERSIST_KEY, JSON.stringify([...keys]))
      showKeys()
    })
  }

  // whenDefined guards against pre-upgrade expando shadowing the load property
  customElements.whenDefined('oas-tree').then(() => {
    const failTree = document.querySelector('#tree-lazy-fail')
    if (!failTree) return
    let retried = false
    failTree.load = ({ key }) => {
      if (key === 'fail' && !retried) {
        retried = true
        return Promise.reject(new Error('Network timeout'))
      }
      return new Promise((resolve) => {
        setTimeout(() => {
          const nodes = JSON.parse(failTree.getAttribute('data'))
          for (const n of nodes) {
            if (n.key === key) n.children = [{ key: `${key}-1`, label: `${key} child`, isLeaf: true }]
          }
          failTree.setAttribute('data', JSON.stringify(nodes))
          document.querySelector('#tree-lazy-fail-status').textContent = `${key} loaded`
          resolve()
        }, 300)
      })
    }
    failTree.addEventListener('oas-load-error', (e) => {
      document.querySelector('#tree-lazy-fail-status').textContent =
        `Load failed: ${e.detail.error} (click again to retry)`
    })
  })
  const tree = document.querySelector('#tree-event')
  tree?.addEventListener('oas-select', (e) => {
    document.querySelector('#tree-select').textContent = e.detail.key
  })
  tree?.addEventListener('oas-check', (e) => {
    const span = document.querySelector('#tree-check')
    span.textContent = span.textContent === '—' ? e.detail.key : `${span.textContent}, ${e.detail.key}`
  })

  // Expand/collapse event demo: visible feedback for oas-expand (label + state)
  const expandTree = document.querySelector('#tree-expand-event')
  expandTree?.addEventListener('oas-expand', (e) => {
    const { expanded, node } = e.detail
    document.querySelector('#tree-expand-status').textContent = `${expanded ? 'Expanded' : 'Collapsed'} "${node.label}"`
  })
  // Drag lifecycle demo: visible feedback across dragstart/dragover/dragleave/dragend
  const dndTree = document.querySelector('#tree-dnd')
  const dndStatus = document.querySelector('#tree-dnd-status')
  const dndDefault = 'Drag a node to the upper / lower / middle of a target row to insert before / after / inside it'
  dndTree?.addEventListener('oas-node-dragstart', (e) => {
    if (dndStatus) dndStatus.textContent = `Started dragging "${e.detail.dragKey}"`
  })
  dndTree?.addEventListener('oas-node-dragover', (e) => {
    if (dndStatus) dndStatus.textContent = `Over "${e.detail.dropKey || 'root'}" — ${e.detail.position}`
  })
  dndTree?.addEventListener('oas-node-dragleave', () => {
    if (dndStatus) dndStatus.textContent = 'Left the drop target'
  })
  dndTree?.addEventListener('oas-node-dragend', () => {
    if (dndStatus) dndStatus.textContent = dndDefault
  })

  // Cascading-check demo: reflect the checked attribute after each oas-check
  const checkTree = document.querySelector('#tree-check')
  if (checkTree) {
    checkTree.addEventListener('oas-check', () => {
      document.querySelector('#tree-check-value').textContent = checkTree.getAttribute('checked')
    })
  }

  // Virtual scroll demo: 10,000 root nodes (every 100th has 20 children); the button regenerates and shows the cost
  const virtual = document.querySelector('#tree-virtual')
  if (virtual) {
    const status = document.querySelector('#tree-virtual-status')
    const generate = () => {
      const t0 = performance.now()
      const count = 10000
      const nodes = Array.from({ length: count }, (_, i) => ({
        key: `n${i}`,
        label: `Node ${i}`,
        ...(i % 100 === 0
          ? {
              children: Array.from({ length: 20 }, (_, j) => ({
                key: `n${i}-${j}`,
                label: `Child ${i}-${j}`,
              })),
            }
          : {}),
      }))
      virtual.setAttribute('data', JSON.stringify(nodes))
      // Visible feedback: node count + elapsed time (virtual scrolling keeps only window rows in the DOM)
      const vroot = virtual.shadowRoot?.querySelector('oas-virtual-list')?.shadowRoot
      const rowsText = vroot ? ` · ${vroot.querySelectorAll('[part="item"]').length} rows rendered` : ''
      if (status) {
        status.textContent = `Generated ${count.toLocaleString()} nodes · ${Math.round(performance.now() - t0)} ms${rowsText}`
      }
    }
    generate()
    document.querySelector('#tree-virtual-generate')?.addEventListener('click', generate)
  }

  // Custom node demo: oas-node-render writes the task-count badge (element is the node label container)
  const custom = document.querySelector('#tree-custom')
  if (custom) {
    custom.addEventListener('oas-node-render', (e) => {
      const { node, element } = e.detail
      const badge = element.querySelector('.node-demo-count')
      const count = node.children?.length ?? 0
      if (badge) badge.textContent = count > 0 ? `${count} items` : ''
    })
    // Force one refresh after attaching the listener so the initial render carries badges
    custom.setAttribute('data', custom.getAttribute('data'))
  }

  // Lazy loading demo: listen to oas-load, simulate async child backfill, then reset data
  const lazy = document.querySelector('#tree-lazy')
  if (lazy) {
    lazy.addEventListener('oas-load', (e) => {
      const { key } = e.detail
      const status = document.querySelector('#tree-lazy-status')
      status.textContent = `Loading ${key}…`
      setTimeout(() => {
        const nodes = JSON.parse(lazy.getAttribute('data'))
        const fill = (list) => {
          for (const n of list) {
            if (n.key === key) {
              n.children = [
                { key: `${key}-1`, label: `Child 1 of ${key}`, isLeaf: true },
                { key: `${key}-2`, label: `Child 2 of ${key}`, isLeaf: true },
              ]
              return true
            }
            if (n.children && fill(n.children)) return true
          }
          return false
        }
        fill(nodes)
        lazy.setAttribute('data', JSON.stringify(nodes))
        status.textContent = `${key} loaded, 2 children backfilled`
      }, 500)
    })
  }

  // Drag demo: reorder data by the oas-node-drop result, then reset data
  const dnd = document.querySelector('#tree-dnd')
  if (dnd) {
    dnd.addEventListener('oas-node-drop', (e) => {
      const { dragKey, dropKey, position } = e.detail
      const nodes = JSON.parse(dnd.getAttribute('data'))
      const locate = (list, key) => {
        for (let i = 0; i < list.length; i++) {
          if (list[i].key === key) return { list, index: i, node: list[i] }
          if (list[i].children) {
            const found = locate(list[i].children, key)
            if (found) return found
          }
        }
        return null
      }
      const drag = locate(nodes, dragKey)
      if (drag) {
        drag.list.splice(drag.index, 1)
        if (dropKey === '' && position === 'inner') {
          nodes.push(drag.node)
        } else {
          const target = locate(nodes, dropKey)
          if (target) {
            if (position === 'inner') {
              target.node.children = target.node.children || []
              target.node.children.push(drag.node)
            } else {
              const idx =
                target.list.indexOf(target.node) + (position === 'after' ? 1 : 0)
              target.list.splice(idx, 0, drag.node)
            }
          }
        }
        dnd.setAttribute('data', JSON.stringify(nodes))
      }
      document.querySelector('#tree-dnd-status').textContent =
        `Dropped: ${dragKey} → ${dropKey || 'root'} (${position})`
    })
  }

  // Inline-rename demo: listen to oas-node-rename and write the label back into the data
  // (the component keeps data host-controlled, so the row only updates after the host resets data)
  const renameTree = document.querySelector('#tree-rename')
  if (renameTree) {
    renameTree.addEventListener('oas-node-rename', (e) => {
      const { key, label, oldLabel } = e.detail
      const nodes = JSON.parse(renameTree.getAttribute('data'))
      const walk = (list) => {
        for (const n of list) {
          if (n.key === key) {
            n.label = label
            return true
          }
          if (n.children && walk(n.children)) return true
        }
        return false
      }
      walk(nodes)
      renameTree.setAttribute('data', JSON.stringify(nodes))
      document.querySelector('#tree-rename-status').textContent = `Renamed: ${oldLabel} → ${label}`
    })
  }

  // Motion demo: toggle the motion attribute to compare expand/collapse transitions
  const motionTree = document.querySelector('#tree-motion')
  document.querySelector('#tree-motion-toggle')?.addEventListener('click', () => {
    const on = !motionTree?.hasAttribute('motion')
    if (on) motionTree?.setAttribute('motion', '')
    else motionTree?.removeAttribute('motion')
    document.querySelector('#tree-motion-status').textContent = on
      ? 'Motion on: children grow from zero height on expand and shrink away before collapse'
      : 'Motion off (expand arrow toggles instantly)'
  })

  // Filter demo: drive the filter attribute from the search input
  const filterInput = document.querySelector('#tree-filter-input')
  const filterTree = document.querySelector('#tree-filter')
  filterInput?.addEventListener('input', (e) => {
    filterTree?.setAttribute('filter', e.target.value)
  })

  // Imperative demo: 500-node tree + buttons driving expandAll / collapseAll / scrollTo
  const cmd = document.querySelector('#tree-cmd')
  if (cmd) {
    const group = Array.from({ length: 10 }, (_, g) => ({
      key: `group-${g}`,
      label: `Group ${g}`,
      children: Array.from({ length: 50 }, (_, i) => ({
        key: `g${g}-n${i}`,
        label: `Child ${g * 50 + i}`,
        isLeaf: true,
      })),
    }))
    cmd.setAttribute('data', JSON.stringify(group))
    document.querySelector('#tree-cmd-expand-all')?.addEventListener('click', () => cmd.expandAll())
    document.querySelector('#tree-cmd-collapse-all')?.addEventListener('click', () => cmd.collapseAll())
    document.querySelector('#tree-cmd-scroll')?.addEventListener('click', () => {
      cmd.collapseAll()
      cmd.scrollTo('g1-n8') // expands the ancestor chain then scrolls (g1-n8 is "Child 58")
    })
  }

  // P2 batch demos: block-node / selectable toggle feedback
  const blockBtn = document.querySelector('#tree-block-toggle')
  const blockTree = document.querySelector('#tree-block')
  blockBtn?.addEventListener('click', () => {
    const on = !blockTree?.hasAttribute('block-node')
    if (on) blockTree?.setAttribute('block-node', '')
    else blockTree?.removeAttribute('block-node')
    document.querySelector('#tree-block-status').textContent = on
      ? 'block-node on: taller row blocks'
      : 'off: compact rows'
  })
  const selTree = document.querySelector('#tree-selectable')
  selTree?.addEventListener('oas-select', (e) => {
    const el = document.querySelector('#tree-selectable-status')
    if (el) el.textContent = `Selected: ${e.detail.key}`
  })
  document.querySelector('#tree-selectable-off')?.addEventListener('click', () => {
    selTree?.setAttribute('selectable', 'false')
    const el = document.querySelector('#tree-selectable-status')
    if (el) el.textContent = 'selectable="false" set: clicking no longer selects (expand/check unaffected)'
  })
  document.querySelector('#tree-selectable-on')?.addEventListener('click', () => {
    selTree?.setAttribute('selectable', 'true')
    const el = document.querySelector('#tree-selectable-status')
    if (el) el.textContent = 'selectable="true" set: clicking selects again'
  })

  // check-all check-all-label="Select all nodes" demo: visible feedback for oas-check-all
  const checkAllTree = document.querySelector('#tree-check-all')
  checkAllTree?.addEventListener('oas-check-all', (e) => {
    const { checked, values } = e.detail
    const el = document.querySelector('#tree-check-all-status')
    if (el) el.textContent = checked ? `All selected: ${values.join(', ') || '(no checkable nodes)'}` : 'Selection cleared'
  })
  // File explorer recipe: toolbar + selected path + breadcrumb
  const explorerTree = document.querySelector('#tree-explorer-tree')
  const explorerPath = document.querySelector('#tree-explorer-path')
  const explorerCrumb = document.querySelector('#tree-explorer-crumb')
  const explorerData = () => JSON.parse(explorerTree?.getAttribute('data') || '[]')
  const labelPath = (nodes, key, trail = []) => {
    for (const node of nodes) {
      const next = [...trail, node.label]
      if (node.key === key) return next
      const hit = node.children ? labelPath(node.children, key, next) : null
      if (hit) return hit
    }
    return null
  }
  const syncCrumb = (key) => {
    if (!explorerCrumb) return
    const labels = key ? labelPath(explorerData(), key) || [] : []
    explorerCrumb.setAttribute(
      'items',
      JSON.stringify([{ label: 'Root' }, ...labels.map((label) => ({ label }))]),
    )
  }
  document.querySelector('#tree-explorer-expand')?.addEventListener('click', () => explorerTree?.expandAll())
  document.querySelector('#tree-explorer-collapse')?.addEventListener('click', () => explorerTree?.collapseAll())
  explorerTree?.addEventListener('oas-select', (e) => {
    if (explorerPath) explorerPath.textContent = e.detail.selected ? `Selected: ${e.detail.key}` : 'No node selected'
    syncCrumb(e.detail.selected ? e.detail.key : '')
  })
  // Rename events write back to data (tree data is host-controlled; the component only emits intent)
  explorerTree?.addEventListener('oas-node-rename', (e) => {
    const { key, label } = e.detail
    const data = explorerData()
    const rename = (nodes) =>
      nodes.map((node) =>
        node.key === key
          ? { ...node, label }
          : node.children
            ? { ...node, children: rename(node.children) }
            : node,
      )
    explorerTree.setAttribute('data', JSON.stringify(rename(data)))
    if (explorerPath) explorerPath.textContent = `Selected: ${label}`
    syncCrumb(key)
  })

  // Whole-tree disabled toggle: writing / removing the disabled attribute takes effect
  // immediately (same channel as the config-provider global disable injection)
  const treeDisabled = document.getElementById('tree-host-disabled')
  const treeDisabledToggle = document.getElementById('tree-host-disabled-toggle')
  const treeDisabledOut = document.getElementById('tree-host-disabled-out')
  const renderTreeDisabled = () => {
    if (!treeDisabled || !treeDisabledOut || !treeDisabledToggle) return
    if (treeDisabled.hasAttribute('disabled')) {
      treeDisabledOut.textContent = 'Whole tree disabled: select / expand / check all stop responding'
      treeDisabledToggle.textContent = 'Re-enable'
    } else {
      treeDisabledOut.textContent = 'Re-enabled: selecting, expanding children and checking all work as usual'
      treeDisabledToggle.textContent = 'Disable again'
    }
  }
  treeDisabledToggle?.addEventListener('click', () => {
    if (!treeDisabled) return
    if (treeDisabled.hasAttribute('disabled')) treeDisabled.removeAttribute('disabled')
    else treeDisabled.setAttribute('disabled', '')
    renderTreeDisabled()
  })
})
</script>

## Five Size Tiers (size)

`size` scales the whole tree's font size and row padding across five tiers: `xs / small / medium / large / xl` (the `sm / md / lg` aliases are accepted as equivalents; invalid values fall back to `medium`). `medium` is the default tier (identical to not setting the attribute).

<DemoBlock title="Size tiers compared">
  <div style="width: 100%; display: flex; flex-direction: column; gap: var(--oas-space-4)">
    <oas-tree size="xs" default-expand-all data='[{"key":"x1","label":"xs extra small","children":[{"key":"x1-1","label":"Child"}]}]'></oas-tree>
    <oas-tree size="small" default-expand-all data='[{"key":"s1","label":"small","children":[{"key":"s1-1","label":"Child"}]}]'></oas-tree>
    <oas-tree size="large" default-expand-all data='[{"key":"l1","label":"large","children":[{"key":"l1-1","label":"Child"}]}]'></oas-tree>
    <oas-tree size="xl" default-expand-all data='[{"key":"x2","label":"xl extra large","children":[{"key":"x2-1","label":"Child"}]}]'></oas-tree>
  </div>
</DemoBlock>

## Full-row block selection area (block-node)

`block-node` renders rows as taller block-level hit areas: the selection/hover band already covers the whole row, and enabling this adds one tier of row height — useful for dense pointing (touch screens, frequent selection). Off by default (compact rows).

<DemoBlock title="block-node toggle">
  <div style="width: 100%">
    <oas-tree id="tree-block" block-node default-expand-all data='[{"key":"b1","label":"Design guidelines","children":[{"key":"b1-1","label":"Color"},{"key":"b1-2","label":"Typography"}]},{"key":"b2","label":"Engineering guidelines"}]'></oas-tree>
    <div style="margin-top: var(--oas-space-3); display: flex; gap: var(--oas-space-2); align-items: center">
      <oas-button size="small" id="tree-block-toggle">Toggle block-node</oas-button>
      <span id="tree-block-status" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)">block-node on: taller row blocks</span>
    </div>
  </div>
</DemoBlock>

## Whole-tree selection switch (selectable)

`selectable` toggles row selection for the whole tree (default on, current behavior); setting `"false"` stops click/keyboard selection and no `oas-select` is dispatched — expanding and checking are unaffected. The node-level `selectable: false` data field still excludes individual nodes.

<DemoBlock title="selectable switch">
  <div style="width: 100%">
    <oas-tree id="tree-selectable" default-expand-all data='[{"key":"c1","label":"Selectable node","children":[{"key":"c1-1","label":"Child"}]},{"key":"c2","label":"Another node"}]'></oas-tree>
    <div style="margin-top: var(--oas-space-3); display: flex; gap: var(--oas-space-2); align-items: center">
      <oas-button size="small" id="tree-selectable-off">Disable selectable</oas-button>
      <oas-button size="small" id="tree-selectable-on">Enable selectable</oas-button>
      <span id="tree-selectable-status" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)">Try clicking a row</span>
    </div>
  </div>
</DemoBlock>

## Select all (check-all)

`check-all` (effective together with `checkable`) renders a select-all row above the tree: checking it selects every checkable node, a partial selection shows an indeterminate checkbox, and clicking again clears the selection. `disabled` / `disableCheckbox` nodes are excluded. The default label is "Select all"; override it with `check-all-label`. Each toggle emits `oas-check-all` (`detail: { checked, values }`).

<DemoBlock title="check-all select all">
  <div style="width: 100%">
    <oas-tree id="tree-check-all" checkable check-all default-expand-all data='[{"key":"p1","label":"Frontend","children":[{"key":"p1-1","label":"vue"},{"key":"p1-2","label":"react"}]},{"key":"p2","label":"Backend","children":[{"key":"p2-1","label":"go"},{"key":"p2-2","label":"rust"}]}]'></oas-tree>
    <p id="tree-check-all-status" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: var(--oas-space-2) 0 0">Toggle the "Select all" row or check items one by one to see the tri-state; click again to clear.</p>
  </div>
</DemoBlock>

## Server-side root window (windowed)

> Very large trees (hundreds of thousands of roots): the host supplies only the **root-node slice** near the visible window and the component holds no full root set. The expected root window is derived from the flattened visible rows (8 roots of margin on both sides); when not covered, `oas-window-request` is emitted for the host to refill, and rows render by **absolute root index**.

Attributes: `windowed` + `total` (full root count) + `window-start` (absolute root index of the slice's first root); `data` carries the root slice only (children travel with their root; `lazy` loading unchanged). Event `oas-window-request`: `detail: { start, end, reason }` (half-open, absolute root indices; reason = `init`/`scroll`/`resize`/`data`), the same expected window is not emitted twice.

ARIA in windowed mode: root nodes report `aria-setsize = total` and `aria-posinset = window-start + rootIndex + 1` (absolute); children report their loaded sibling count. Selection state is mirrored to `aria-selected` (counts follow the visible set when filtering).

Boundaries of local capabilities in windowed mode: **local `filter` and top-level check-all are unavailable** (skipped with a devWarn — filter/select on the full dataset on the host side, then refill); keyboard navigation at the slice start/end emits a window request; row drag cannot cross unloaded roots. Refill atomically as "`data` first, then `window-start`" (the component anchors scrolling during refill, but a host that replaces the slice wholesale on every request may ping-pong across the margins; widening the window is recommended).

> Refill with a **widened window** rather than an exact replacement (otherwise the start edge may converge toward 0 step by step with the margin).

> For the full host recipe (segment fetch, abort in-flight, merge by id, atomic refill) and a runnable example, see [Server-side windowed data](/en/guide/windowed-data).

## Drag Indicator Styling

The insertion line and inner-drop highlight can be themed with CSS variables (the `--oas-*` token system):

| Variable | Default | Description |
| --- | --- | --- |
| `--oas-tree-drop-line-color` | `var(--oas-color-primary)` | Insertion line color for before / after |
| `--oas-tree-drop-line-thickness` | `2px` | Insertion line thickness |
| `--oas-tree-drop-inner-bg` | primary 12% mix | Background for an inner drop |

## Accessibility

Disabled nodes carry `aria-disabled="true"` on their `treeitem` (node-level `disabled`, field aliases and whole-tree `disabled` propagation all resolve to the same marker), so screen readers can perceive the disabled state; enabled nodes never keep the attribute.

## API

### oas-tree

#### Attributes

| Attribute | Description | Type | Default |
| --- | --- | --- | --- |
| `accordion` | Accordion (only one sibling branch open at a time) | `boolean` | — |
| `auto-expand-parent` | Auto-fills ancestor expansion when the host injects deep keys into `expanded` (not triggered by checking / selecting) | `boolean` | — |
| `block-node` | Full-row block selection/hover zone (rows one tier taller) | `boolean` | — |
| `can-rename` | Master switch for node renaming: when on, double-click a node label or press F2 to enter inline editing; Enter commits / Esc cancels / blur commits; committing emits `oas-node-rename` (mark a node `renamable: false` in the data to exclude it individually) | `boolean` | — |
| `check-all` | Renders a select-all row above the tree with a tri-state checkbox (requires checkable) | `boolean` | — |
| `check-all-label` | Select-all row label (defaults to the i18n select-all copy) | `string` | — |
| `check-strategy` | Check export strategy: `all` (default) / `parent` / `child` (with checkable cascading) | `string` | `all` |
| `check-strictly` | Decouple parent/child checking | `boolean` | — |
| `checkable` | Whether to show checkboxes | `boolean` | — |
| `checked` | Set of checked node keys (JSON string array, e.g. `'["a"]'`; the pre-v2.5 comma string is deprecated and falls back to an empty set with a warning) | `string` | — |
| `data` | Node data `[{ key, label, children?, disabled?, isLeaf?, loaded?, renamable? }]`, JSON string | `TreeNode[] \| string` | `[]` |
| `default-expand-all` | Expand all nodes by default (applies when the expanded attribute is absent) | `boolean` | — |
| `directory` | Directory mode: nodes with `children` (or not yet loaded under lazy) show a folder icon, nodes with `isLeaf` / no `children` show a file icon; the folder icon switches on expand / collapse | `boolean` | — |
| `disabled` | Whole-tree disabled (select/check/expand/drag all inert, browsing kept) | `boolean` | — |
| `draggable` | Nodes can be dragged to reorder / reparent; drop shows insertion line / highlight; release emits `oas-node-drop` | `boolean` | — |
| `empty` | Empty-state text (when no data; no-match uses the locale no-match text) | `string` | — |
| `expand-trigger` | Node expansion trigger: `toggle` (default, arrow only) / `node` (clicking the node row) | `string` | `toggle` |
| `expanded` | Set of expanded node keys (JSON string array, e.g. `'["a"]'`; the pre-v2.5 comma string is deprecated and falls back to an empty set with a warning) | `string` | — |
| `field-names` | Field-alias JSON (e.g. `{"label":"name","value":"id","children":"subs"}`; data is not copy-mapped — node-render receives your original objects) | `string` | — |
| `filter` | In-tree search filter (keyword input; pair with filter-highlight and el.filterNode) | `string` | — |
| `filter-highlight` | Highlight matched fragments (mark tag) | `boolean` | — |
| `height` | Virtual scroll viewport height in px (default 360), or `fill` to follow the parent container's content box (padding excluded) and track container size changes — with `fill` the host must not sync the container height into this attribute; works with virtual (the legacy usage with only height still enables virtual scrolling) | `string` | `360` |
| `item-height` | Virtual row height (px), default 32; the default can be overridden with the `--oas-tree-row-height` token (`row-height` is the legacy name and `item-height` wins when both are present) | `string` | — |
| `lazy` | Lazy loading: nodes without `children` and not marked `isLeaf` / `loaded` trigger loading on expand | `boolean` | — |
| `motion` | Expand/collapse height transition animation (off by default): non-virtual mode transitions row-container max-height on expand/collapse, virtual-scroll mode degrades to a fade-in on expand with instant collapse; duration/easing follow `--oas-transition-*`, disabled under `prefers-reduced-motion` | `boolean` | — |
| `multiple` | Click multi-select (Ctrl/⌘ toggles, Shift-click/Shift+↑↓ range selection/extension, Ctrl/⌘+Shift adds; selected is a JSON array) | `boolean` | — |
| `row-height` | Fixed row height when virtualized (px); legacy name, same as `item-height` (default 32) | `string` | — |
| `selectable` | Whole-tree selection switch; `"false"` stops click/keyboard selection while expand/check keep working | `string` | `true` |
| `selected` | Key of the selected node | `string` | — |
| `size` | Five-tier tree font/padding scale (xs~xl, aliases accepted, invalid falls back to medium) | `string` | `medium` |
| `total` | Full root-node count in windowed mode; 0 or invalid disables windowed (falls back to normal mode) | `string` | — |
| `tree-lines` | Tree indentation guide lines | `boolean` | — |
| `virtual` | Client-side virtual scrolling (boolean, off by default): flattens the currently expanded visible nodes and renders only the viewport slice (reuses oas-virtual-list); expansion/data changes recompute the window and keep the scroll position, and keyboard navigation / ARIA use the full flattened list | `boolean` | — |
| `window-start` | Absolute root index (within the full dataset) of the first root node in the slice (windowed mode) | `string` | `0` |
| `windowed` | Server-side root-node window mode (boolean, off by default): with total / window-start, data carries only the root-node slice (children travel with their root; lazy loading unchanged); when the expected root window is not covered, oas-window-request is emitted for the host to refill. Non-windowed behavior unchanged | `boolean` | — |

#### Property (JS property; see each row for attribute reflection)

| Property | Description | Type | Default |
| --- | --- | --- | --- |
| `load` | Lazy-load function (property channel, `(node) => Promise<children>`) | `(payload: { key: string }) => void \| Promise<unknown>` | — |

#### Methods

| Method | Signature | Description |
| --- | --- | --- |
| `expandAll` | `expandAll(): void` | Expand all: expands every node that already has children (lazy-loading does not load unloaded nodes) |
| `collapseAll` | `collapseAll(): void` | Collapse all |
| `expand` | `expand(keys: string[]): void` | Expand the given key set |
| `collapse` | `collapse(keys: string[]): void` | Collapse the given key set (including subtrees) |
| `scrollTo` | `scrollTo(target?: string \| number \| ScrollToOptions, optionsOrY?: number \| { expand?: boolean }): void` | Scroll to a node. By default its ancestor chain is expanded first; with options.expand=false the expansion state is left unchanged (the node must already be visible) |

#### Events

| Event | Description |
| --- | --- |
| `oas-check` | Check state change, `detail: { key, checked }` |
| `oas-check-all` | Fired when the select-all row toggles, `detail: { checked, values }` |
| `oas-expand` | Dispatched on node expand/collapse, `detail: { key, expanded, node }` (node is a data snapshot) |
| `oas-load` | Lazy loading triggered, `detail: { key }`; the host refills `children` and resets the `data` attribute |
| `oas-load-error` | Lazy load failed, `detail: { key, error }` where `error` is the error message string (loading clears, clickable to retry) |
| `oas-node-dragend` | Dispatched when a drag ends, `detail: { dragKey }` |
| `oas-node-dragleave` | Dispatched when a drag leaves a target, `detail: { dragKey, dropKey, position }` |
| `oas-node-dragover` | Dispatched while dragging over a target, `detail: { dragKey, dropKey, position }` (empty area: dropKey empty, position `inner`) |
| `oas-node-dragstart` | Dispatched when a drag starts, `detail: { dragKey }` |
| `oas-node-drop` | Node dropped, `detail: { dragKey, dropKey, position }`; `position` is `before` / `after` / `inner`; an empty-string `dropKey` means moved to the root |
| `oas-node-rename` | Inline rename committed (Enter / blur), `detail: { key, label, oldLabel }`; data stays host-controlled — the component does not mutate the model, so the new label only shows once the host updates `data` (keeps the old value otherwise; Esc cancel does not emit) |
| `oas-node-render` | Dispatched for each rendered node row, `detail: { node, element, level, expanded, selected, checked }` (element is the node label container; the host can rewrite it into icon / rich text) |
| `oas-select` | Node selected, detail: { key, selected, selectedIds }; selectedIds is the current selection set (one element for single-select) |
| `oas-window-request` | Emitted in windowed mode when the expected root window is not covered by the loaded range; detail: { start, end, reason } (half-open, absolute root indices; reason is init / scroll / resize / data). The same expected window is not emitted twice |

#### Slots

| Name | Description |
| --- | --- |
| `empty` | Custom empty-state template: provide with `<template slot="empty">` (cloned content replaces the default empty / no-match text) |
| `node` | Static row template: provide with `<template slot="node">`, cloned into each node label container; the `[data-node-label]` node auto-binds the node label |
| `toggle` | Static expand-button template: provide with `<template slot="toggle">`, cloned into each expandable node's expand button (replaces the default › icon) |
| `toggle-loading` | Loading indicator template for lazy expansion: provide with `<template slot="toggle-loading">` (cloned content replaces the spinner) |

#### CSS Variables

| CSS Variable | Default |
| --- | --- |
| `--oas-tree-drop-inner-bg` (derived) | `color-mix(in srgb, var(--oas-color-primary) 12%, transparent)` |
| `--oas-tree-drop-line-color` (derived) | `var(--oas-color-primary)` |
| `--oas-tree-drop-line-thickness` | `2px` |

> Node field notes: `isLeaf: true` marks an explicit leaf (no expand arrow under lazy loading); `loaded: true` marks a node as fully loaded (used with `children` to avoid triggering loading repeatedly); `renamable: false` disables renaming for that node (used with `can-rename`; nodes are renameable by default).
