---
description: A masonry layout container based on CSS columns; child items are automatically distributed across columns without being split.
---

# Masonry

A masonry layout container based on CSS columns; child items are automatically distributed across columns without being split.

## Basic Usage

<DemoBlock title="Four-column masonry">
  <oas-masonry style="width: 100%">
    <oas-card style="margin-bottom: var(--oas-space-2)"><p>Short card</p></oas-card>
    <oas-card style="margin-bottom: var(--oas-space-2)"><p>This is taller content, showing how cards of different heights are staggered in a masonry layout; a few more lines are added to increase the height.</p><p>A second paragraph.</p></oas-card>
    <oas-card style="margin-bottom: var(--oas-space-2)"><p>Medium height</p><p>Additional notes.</p></oas-card>
    <oas-card style="margin-bottom: var(--oas-space-2)"><p>Another short card</p></oas-card>
    <oas-card style="margin-bottom: var(--oas-space-2)"><p>A taller card with multiple lines of description and a list.</p><ul><li>Point 1</li><li>Point 2</li></ul></oas-card>
    <oas-card style="margin-bottom: var(--oas-space-2)"><p>Normal card</p></oas-card>
    <oas-card style="margin-bottom: var(--oas-space-2)"><p>An example in the last column.</p></oas-card>
  </oas-masonry>
</DemoBlock>

## Columns and Gap

<DemoBlock title="Three columns, larger gap">
  <oas-masonry columns="3" gap="16" style="width: 100%">
    <oas-card style="margin-bottom: var(--oas-space-3)"><p>Item A</p></oas-card>
    <oas-card style="margin-bottom: var(--oas-space-3)"><p>Item B; the masonry auto-fills when heights differ.</p></oas-card>
    <oas-card style="margin-bottom: var(--oas-space-3)"><p>Item C</p></oas-card>
    <oas-card style="margin-bottom: var(--oas-space-3)"><p>Item D</p></oas-card>
  </oas-masonry>
</DemoBlock>

## Responsive Columns

`columns` accepts breakpoint shorthand: a base value plus space-separated `breakpoint:value` pairs (breakpoints `sm`=640 / `md`=768 / `lg`=1024 / `xl`=1280, mobile-first). Breakpoints are measured against the **host's actual width** (container scope): inside a narrow column or narrow card the column count follows the space available, not the window — two narrow containers side by side each pick their own column count.

<DemoBlock title="2 columns at base, 3 at md, 4 at lg">
  <oas-masonry columns="2 md:3 lg:4" style="width: 100%">
    <oas-card><p>The column count follows the width of the area this component sits in, not the window.</p></oas-card>
    <oas-card><p>Breakpoints: `sm`=640px / `md`=768px / `lg`=1024px / `xl`=1280px (mobile-first min-width); below a breakpoint the base value applies.</p></oas-card>
    <oas-card><p>A third card, demonstrating the multi-column distribution.</p></oas-card>
    <oas-card><p>A fourth card.</p></oas-card>
    <oas-card><p>A fifth card; children reflow automatically when the column count changes.</p></oas-card>
    <oas-card><p>A sixth card.</p></oas-card>
  </oas-masonry>
  <p style="width: 100%; margin: var(--oas-space-2) 0 0; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)">
    Note: this demo lives inside the doc content column (~570px wide), so container scope resolves to the base value of 2. Only a wider host (≥768px / ≥1024px) switches to 3 / 4 columns — that is exactly how container scope differs from viewport scope.
  </p>
</DemoBlock>

## Row / Column Gap

<DemoBlock title="Row gap 12, column gap 24">
  <oas-masonry columns="3" gap="12 24" style="width: 100%">
    <oas-card><p>Row gap 12px (children's margin-bottom), column gap 24px (column-gap); two values separated by a space: `gap="row col"`.</p></oas-card>
    <oas-card><p>Item B.</p></oas-card>
    <oas-card><p>Item C.</p></oas-card>
    <oas-card><p>Item D.</p></oas-card>
    <oas-card><p>Item E.</p></oas-card>
  </oas-masonry>
</DemoBlock>

## fresh Continuous Reflow

<DemoBlock title="fresh: watch child size changes">
  <oas-masonry columns="3" fresh style="width: 100%">
    <oas-card><p>With `fresh`, the component keeps listening for child size changes (e.g. height changes when images arrive late) via ResizeObserver and triggers a recompute on each change.</p></oas-card>
    <oas-card><p>Item B.</p></oas-card>
    <oas-card><p>Item C, taller.</p><p>Additional notes.</p></oas-card>
    <oas-card><p>Item D.</p></oas-card>
    <oas-card><p>Item E.</p></oas-card>
  </oas-masonry>
  <p style="width: 100%; margin: var(--oas-space-2) 0 0; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)">
    Under the CSS columns implementation the browser already reflows children when their size changes; `fresh` guarantees an extra recompute opportunity (semantic alignment and a hook for a future JS-based layout).
  </p>
</DemoBlock>

## Pin Children to a Column

<DemoBlock title="Specify the target column of children">
  <oas-masonry columns="4" style="width: 100%">
    <oas-card column="2"><p>This card has `column="2"` and is reordered into column 2.</p></oas-card>
    <oas-card column="4"><p>This card has `column="4"` and is reordered into column 4.</p></oas-card>
    <oas-card><p>Normal card A, auto-filled.</p></oas-card>
    <oas-card><p>Normal card B.</p></oas-card>
    <oas-card><p>Normal card C.</p></oas-card>
    <oas-card><p>Normal card D.</p></oas-card>
    <oas-card><p>Normal card E.</p></oas-card>
  </oas-masonry>
  <p style="width: 100%; margin: var(--oas-space-2) 0 0; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)">
    A child's `column` (1-based) pins it to a column; values beyond the current column count or non-numeric values are ignored (with a dev warning). When used with responsive columns, the reorder follows the currently effective column count.
  </p>
</DemoBlock>

## Sequential masonry

By default items are distributed to balance column heights. With `sequential`, items instead **fill columns in round-robin by original order** — item i lands in column `i % columns + 1`, so the reading order advances across columns (1→col 1, 2→col 2, …, back to col 1). It is mutually exclusive with a child's `column` pin (sequential ignores `column`); when breakpoint columns change, the rotation recomputes against the currently effective column count.

<DemoBlock title="sequential round-robin fill">
  <oas-masonry columns="3" sequential style="width: 100%">
    <oas-card class="seq-1"><p><strong>Card 1</strong> → top of column 1</p></oas-card>
    <oas-card class="seq-2"><p><strong>Card 2</strong> → top of column 2</p></oas-card>
    <oas-card class="seq-3"><p><strong>Card 3</strong> → top of column 3</p></oas-card>
    <oas-card class="seq-4"><p><strong>Card 4</strong> → back to column 1</p></oas-card>
    <oas-card class="seq-5"><p><strong>Card 5</strong> → column 2</p></oas-card>
    <oas-card class="seq-6"><p><strong>Card 6</strong> → column 3</p></oas-card>
  </oas-masonry>
  <p style="width: 100%; margin: var(--oas-space-2) 0 0; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)">
    With equal-height cards each of the three columns holds exactly two items (1/4, 2/5, 3/6); when heights vary a lot, CSS columns still balances by height — the strict round-robin holds for equal-height items.
  </p>
</DemoBlock>

## No Children

<DemoBlock title="Empty container">
  <oas-masonry style="width: 100%; min-height: 80px; border: 1px dashed var(--oas-color-border); border-radius: var(--oas-radius-md)"></oas-masonry>
  <p style="width: 100%; margin: var(--oas-space-2) 0 0; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)">
    With no children it renders an empty container without errors.
  </p>
</DemoBlock>

## items Data-Driven

<DemoBlock title="Card flow rendered from an items JSON array">
  <oas-masonry style="width: 100%" items='[{"text":"Short card A"},{"text":"This is taller content, showing how cards of different heights are staggered in a data-driven masonry; a few more lines are added to increase the height.","height":180},{"text":"Medium-height card","height":120},{"text":"Another short card"},{"text":"A taller card with multiple lines of description.","height":200},{"text":"Normal card"},{"text":"An example in the last column."}]'></oas-masonry>
  <p style="width: 100%; margin: var(--oas-space-2) 0 0; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)">
    `items` is a JSON array (also assignable via `el.items = [...]` as a property): `text` renders as plain text into a card, `height` is the item's minimum height (px). When explicitly set and non-empty, items take precedence over slotted children (ignored); absent / empty array / invalid JSON fall back to the slot channel.
  </p>
</DemoBlock>

<DemoBlock title="Pin items to a column">
  <oas-masonry style="width: 100%" columns="4" items='[{"text":"This card has column=2 and is reordered into column 2.","column":2},{"text":"This card has column=4 and is reordered into column 4.","column":4},{"text":"Normal card A, auto-filled."},{"text":"Normal card B."},{"text":"Normal card C."},{"text":"Normal card D."},{"text":"Normal card E."}]'></oas-masonry>
  <p style="width: 100%; margin: var(--oas-space-2) 0 0; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)">
    The `column` field (1-based) pins an item to a column, reusing the same reorder logic as the child `column` attribute. This demo uses a fixed 4 columns (`columns="4"`) so the placement is visible; with breakpoint columns the reorder follows the currently effective column count (a `column` value beyond it is ignored).
  </p>
</DemoBlock>

## API

### oas-masonry

#### Attributes

| Attribute | Description | Type | Default |
| --- | --- | --- | --- |
| `columns` | Number of columns (default 4); supports breakpoint shorthand: a base value plus space-separated `breakpoint:value` pairs (e.g. `1 md:2 lg:4`; breakpoints `sm`=640px / `md`=768px / `lg`=1024px / `xl`=1280px, mobile-first min-width, base below breakpoints); breakpoints are measured against **this component's host width** (container scope, following the container it is placed in rather than the window); invalid values (non-positive integers / decimals / 0 / negatives) fall back to 1 | — | — |
| `fresh` | Keep listening for child size changes via ResizeObserver and trigger a recompute; under the CSS columns implementation the browser already reflows automatically, so `fresh` is a semantic hook aligned with a future JS-based layout | `boolean` | — |
| `gap` | Spacing (px, default 8). A single value sets the column gap; two values `row col` (e.g. `8 16`) set the row gap on children's margin-bottom and the column gap; plain numbers get `px` appended; invalid values fall back to the default | — | — |
| `items` | Masonry items JSON `[{text, height?, column?}]`; also assignable as an array property. When explicitly set and non-empty it takes precedence over slotted children (ignored); absent / empty array / invalid JSON fall back to the slot channel (invalid JSON logs a deduplicated dev warning). text is rendered safely as plain text; height is the item's minimum height (px, written to the rendered item's min-height); column pins the item to a column (1-based, same reorder logic as the child `column` attribute) | `MasonryItem[] \| string` | `[]` |
| `sequential` | Sequential masonry: fill columns round-robin by original order instead of height balancing; mutually exclusive with a child column pin (sequential wins) | `boolean` | — |

#### Slots

| Name | Description |
| --- | --- |
| default | Masonry child items; children automatically get `break-inside: avoid`; children with a `column` attribute (1-based) are reordered into the target column; when the `items` attribute is explicitly set and non-empty, children are ignored (items take precedence) |

#### CSS Variables

| CSS Variable | Description | Default |
| --- | --- | --- |
| `--oas-masonry-columns` (derived) | Column-count override channel (wins over the breakpoint-matched value). With breakpoint shorthand the default falls back to the internal `--oas-masonry-columns-cq`, written by `@container oas-masonry` from the host width | `var(--oas-masonry-columns-cq, ${base})` |
| `--oas-masonry-item-gap` (derived) | Child row gap (written to children's margin-bottom by the two-value `gap` syntax; falls back to `--oas-space-2`) | `var(--oas-space-2)` |

### Child Attributes

| Child Attribute | Description |
| --- | --- |
| `column` | Pin a child to a column (1-based): under the CSS columns implementation the DOM is reordered to physically move the child into the target column; with responsive columns the reorder follows the currently effective column count. Invalid values (non-integers / ≤0 / beyond the current column count) are ignored with a dev warning |

Parts: `::part(masonry)` the masonry container, `::part(masonry-item)` each rendered item (items channel).
