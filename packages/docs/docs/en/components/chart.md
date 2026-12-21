---
description: A self-developed SVG chart component (no third-party chart engine) supporting line / bar / horizontal-bar / pie / area / donut / stacked-bar / radar / polar-area / gauge / funnel, plus series-level combo, dual axis, and persistent data labels.
---

# Chart

A self-developed SVG chart component (no third-party chart engine) supporting line / bar / horizontal-bar / pie / area / donut / stacked-bar / radar / polar-area / gauge / funnel, plus series-level combo, dual axis, and persistent data labels. Data updates redraw automatically, and animations are disabled under `prefers-reduced-motion`; `options.tooltip` optionally enables the built-in hover overlay (the native `<title>` is used by default).

## Line Chart

<DemoBlock title="Line chart (default)">
  <div style="width: 100%">
    <oas-chart type="line" data='[{"label":"Jan","value":10},{"label":"Feb","value":20},{"label":"Mar","value":15},{"label":"Apr","value":28},{"label":"May","value":22}]'></oas-chart>
  </div>
</DemoBlock>

The default is `type="line"`. An array `[{label, value}]` is a single series; hovering over a data point shows its value (native `<title>`).

## Bar Chart

<DemoBlock title="Bar chart">
  <div style="width: 100%">
    <oas-chart type="bar" data='[{"label":"Beijing","value":86},{"label":"Shanghai","value":92},{"label":"Guangzhou","value":65},{"label":"Shenzhen","value":78}]'></oas-chart>
  </div>
</DemoBlock>

`type="bar"` renders grouped bars.

## Horizontal Bar Chart

<DemoBlock title="Horizontal bar chart (value axis at the bottom, categories on the left)">
  <div style="width: 100%">
    <oas-chart type="horizontal-bar" data='[{"label":"Beijing","value":86},{"label":"Shanghai","value":92},{"label":"Guangzhou","value":65},{"label":"Shenzhen","value":78}]'></oas-chart>
  </div>
</DemoBlock>

`type="horizontal-bar"` puts the **value axis at the bottom** (tick labels centered under the vertical grid lines), pins category labels to the **left edge**, and grows bars from the plot's left edge to the right — a good fit for rankings with many or long category names. The data format is identical to `type="bar"` (array single series / object multi-series); multiple series are grouped top-to-bottom inside each category row, and legend / colors / `<title>` hover work the same as vertical bars. When rows are too tight the category labels are thinned vertically (labels only — never the data).

Geometry stays orthogonal to writing direction: **RTL is not mirrored** (`svg { direction: ltr }` is pinned), so bars always grow left-to-right visually. Horizontal bars do not participate in combo or dual axis (single value-axis semantics); series-level `type` / `yAxisIndex` are ignored.

## Pie Chart

<DemoBlock title="Pie chart">
  <div style="width: 100%">
    <oas-chart type="pie" data='[{"label":"Marketing","value":40},{"label":"R&D","value":35},{"label":"Operations","value":25}]'></oas-chart>
  </div>
</DemoBlock>

`type="pie"` renders sectors, with the tooltip showing the percentage.

## Donut Chart

<DemoBlock title="Donut chart">
  <div style="width: 100%">
    <oas-chart type="donut" data='[{"label":"Marketing","value":40},{"label":"R&D","value":35},{"label":"Operations","value":25}]'></oas-chart>
  </div>
</DemoBlock>

`type="donut"` uses the same data format as the pie chart, with the middle hollowed out into a ring; the tooltip also shows percentages.

## Area Chart

<DemoBlock title="Area chart (smooth + legend)">
  <div style="width: 100%">
    <oas-chart type="area" options='{"smooth":true}' data='{"labels":["Mon","Tue","Wed","Thu","Fri"],"series":[{"name":"Visits","data":[320,302,341,374,390]},{"name":"Downloads","data":[120,132,101,134,90]}]}'></oas-chart>
  </div>
</DemoBlock>

`type="area"` fills a semi-transparent area between the line and the baseline (still readable with multiple series overlaid), and supports `options.smooth` for smooth curves.

<DemoBlock title="Area chart (gradient fill)">
  <div style="width: 100%">
    <oas-chart type="area" options='{"smooth":true,"gradient":true}' data='{"labels":["Mon","Tue","Wed","Thu","Fri"],"series":[{"name":"Visits","data":[320,302,341,374,390]},{"name":"Downloads","data":[120,132,101,134,90]}]}'></oas-chart>
  </div>
</DemoBlock>

With `options.gradient` (default false), the area fill fades vertically from the series color at the line (35% opacity at the top) to transparent at the baseline, keeping the visual focus on the data line.

## Stacked Bar Chart

<DemoBlock title="Stacked bar chart">
  <div style="width: 100%">
    <oas-chart type="stacked-bar" data='{"labels":["Q1","Q2","Q3","Q4"],"series":[{"name":"Online","data":[120,132,101,134]},{"name":"Stores","data":[90,95,110,102]}]}'></oas-chart>
  </div>
</DemoBlock>

`type="stacked-bar"` stacks multiple series from bottom to top into a single bar; the bar height equals the category total, and the y-axis ticks are computed from the totals.

## Radar Chart

<DemoBlock title="Radar chart (radarShape + max scale)">
  <div style="width: 100%">
    <oas-chart type="radar" options='{"max":100}' data='{"labels":["Speed","Stability","Range","Smart","Safety"],"series":[{"name":"Model A","data":[80,92,75,88,95]},{"name":"Model B","data":[90,70,82,79,85]}]}'></oas-chart>
  </div>
</DemoBlock>

`type="radar"` reuses `labels` as dimension names (the same data shape as line/bar, zero migration cost). `options.max` sets a global unified scale (defaults to the series max passed through nice ticks); `options.radarShape` (default `polygon`, concentric polygons) can be set to `circle` for concentric-ring grid. Hovering a vertex shows "dimension: value"; legend and colors match the other chart types.

## Polar Area Chart

<DemoBlock title="Polar area chart (rose)">
  <div style="width: 100%">
    <oas-chart type="polar-area" data='[{"label":"East","value":11},{"label":"South","value":16},{"label":"West","value":7},{"label":"North","value":14}]'></oas-chart>
  </div>
</DemoBlock>

`type="polar-area"` renders equal-angle sectors whose radius encodes the value (the maximum fills the full radius); concentric reference rings provide a radial magnitude cue. Unlike the pie chart's "share" mental model, the tooltip shows the raw value instead of a percentage. Single series takes `series[0]` (same data format as pie/donut).

## Combo Chart

<DemoBlock title="Combo chart (bar + line series-level mixing)">
  <div style="width: 100%">
    <oas-chart type="bar" data='{"labels":["Jan","Feb","Mar","Apr"],"series":[{"name":"Sales","data":[120,132,101,134]},{"name":"Growth","data":[5,12,8,15],"type":"line"}]}'></oas-chart>
  </div>
</DemoBlock>

Combo has **no dedicated type value**: the top-level `type` acts as the default series type, and `series[].type` (`bar` / `line` / `area`) overrides it per series; missing/invalid values fall back to the top-level type. All series share one category axis, and line/area points align to band centers (unlike a pure line chart's endpoint alignment); the draw order is fixed to bar → area → line; colors and legend follow the series declaration order.

## Dual Axis

<DemoBlock title="Dual-axis combo (right axis + alignTicks)">
  <div style="width: 100%">
    <oas-chart type="bar" options='{"yAxis":[{"name":"Sales"},{"name":"Growth"}]}' data='{"labels":["Jan","Feb","Mar","Apr"],"series":[{"name":"Sales","data":[120,132,101,134]},{"name":"Growth","data":[5,12,8,15],"type":"line","yAxisIndex":1}]}'></oas-chart>
  </div>
</DemoBlock>

Dual axis is axis configuration, not a chart type: the right axis renders when a second entry exists in the `options.yAxis` array **AND both sides have series bound via `series[].yAxisIndex`** (`name` is the axis title rendered at the top; if either side has no bound series a single axis is rendered — no empty axis), and `series[].yAxisIndex` (`0` left, default / `1` right) binds each series; it can be combined with line / bar / combo freely. With dual axes, ticks are force-aligned (alignTicks): the secondary axis recomputes its nice ticks anchored to the primary axis' segment count, so left/right tick lines align horizontally — eliminating the misaligned-ticks misreading. Note the two axes have different units, so readings on the same line are **not comparable across axes**. `yAxis` is ignored by stacked-bar / pie-family / radar (single-axis semantics).

## Multiple Series + Legend

<DemoBlock title="Multi-series line (smooth + legend)">
  <div style="width: 100%">
    <oas-chart type="line" options='{"smooth":true}' data='{"labels":["Mon","Tue","Wed","Thu","Fri"],"series":[{"name":"Visits","data":[320,302,341,374,390]},{"name":"Downloads","data":[120,132,101,134,90]}]}'></oas-chart>
  </div>
</DemoBlock>

The object format `{labels, series:[{name, data}]}` supports multiple series; the legend is shown by default for multiple series, and `options.smooth` enables smooth curves.

## Dense Categories (Automatic Thinning / Rotation)

<DemoBlock title="36 days of daily requests (default: horizontal, thinned)">
  <div style="width: 100%">
    <oas-chart type="area" data='{"labels":["09-01","09-02","09-03","09-04","09-05","09-06","09-07","09-08","09-09","09-10","09-11","09-12","09-13","09-14","09-15","09-16","09-17","09-18","09-19","09-20","09-21","09-22","09-23","09-24","09-25","09-26","09-27","09-28","09-29","09-30","10-01","10-02","10-03","10-04","10-05","10-06"],"series":[{"name":"Requests","data":[1120,1046,1012,1058,1024,998,962,1040,1082,1106,1118,1032,1044,1010,996,902,1010,1036,1092,1150,1206,1052,1030,1024,892,1124,1108,1054,946,1140,1188,1096,1114,1090,1022,1058]}]}'></oas-chart>
  </div>
</DemoBlock>

<DemoBlock title="Same data · xLabelRotate: 90 (vertical, more labels fit)">
  <div style="width: 100%">
    <oas-chart type="area" options='{"xLabelRotate":90}' data='{"labels":["09-01","09-02","09-03","09-04","09-05","09-06","09-07","09-08","09-09","09-10","09-11","09-12","09-13","09-14","09-15","09-16","09-17","09-18","09-19","09-20","09-21","09-22","09-23","09-24","09-25","09-26","09-27","09-28","09-29","09-30","10-01","10-02","10-03","10-04","10-05","10-06"],"series":[{"name":"Requests","data":[1120,1046,1012,1058,1024,998,962,1040,1082,1106,1118,1032,1044,1010,996,902,1010,1036,1092,1150,1206,1052,1030,1024,892,1124,1108,1054,946,1140,1188,1096,1114,1090,1022,1058]}]}'></oas-chart>
  </div>
</DemoBlock>

The same 36 days laid out two ways, and the trade-offs:

- **Default (horizontal + thinning)**: when the spacing cannot fit the widest label, a stride k is derived from the label width plus gap versus the category spacing, and every k-th label is rendered (`autoSkip` semantics), keeping the endpoints when there is spare room. Fastest to read horizontally, but it skips (the 36 days above show 12 labels).
- **`xLabelRotate` (slanted / vertical)**: 0–90 degrees, default 0; when > 0 each label is rotated clockwise around its tick anchor — the first character sits under the tick and the text slants down-right (90° is vertical). Rotation shrinks the horizontal footprint (≈ label width×cosθ + line height×sinθ; at 90° just one line height), so more labels fit: the 36 days above show 18 labels at 90° (~1.5× the default), and longer labels gain more.
- **The two combine**: `xLabelRotate` only supplies the angle while thinning guarantees no pile-up — the stride is recomputed from the rotated footprint and labels keep being skipped while spacing is short. For short labels (e.g. `09-01`) a 45° slant still projects ≈0.7 of the width, so the gain is limited; 45° mainly helps long labels (e.g. `2026-09-01`).
- **Cost**: rotation lifts the plot area — the bottom padding is `10 + widest label×sinθ + line height` (for 90° driven by the label width), and the right padding must cover the rightmost label's horizontal projection; the plot gets shorter, so fewer y ticks are readable. Non-numeric angles fall back to 0; out-of-range values are clamped to 0–90.

## Custom Hover Overlay (opt-in)

<DemoBlock title="options.tooltip + tooltipFormatter (JS property channel)">
  <div style="width: 100%">
    <oas-chart id="chart-tip-format" type="bar" options='{"tooltip":true}' data='{"labels":["Q1","Q2","Q3"],"series":[{"name":"Online","data":[120,132,101]},{"name":"Stores","data":[90,95,110]}]}'></oas-chart>
  </div>
  <p id="chart-tip-out" style="margin: var(--oas-space-2) 0 0; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)">Hover a bar: the overlay shows the custom text ("series | category: value k")</p>
</DemoBlock>

<DemoBlock title="Taking over the overlay (oas-chart-tooltip + preventDefault)">
  <div style="width: 100%">
    <oas-chart id="chart-tip-takeover" type="bar" options='{"tooltip":true}' data='[{"label":"Jan","value":120},{"label":"Feb","value":132},{"label":"Mar","value":101}]'></oas-chart>
  </div>
  <p id="chart-tip-log" style="margin: var(--oas-space-2) 0 0; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)">Hover a bar: the host calls preventDefault(), the built-in overlay stays hidden and the reading lands here</p>
</DemoBlock>

```js
const chart = document.querySelector('oas-chart')
chart.setAttribute('options', '{"tooltip":true}') // attribute channel
chart.tooltipFormatter = (ctx) => `${ctx.seriesName} | ${ctx.label}: ${ctx.value} k`
chart.addEventListener('oas-chart-tooltip', (e) => {
  e.preventDefault() // take over: no built-in overlay
  console.log(e.detail) // { label, value, seriesName, seriesIndex, percent? }
})
```

- **Zero overlay by default**: `options.tooltip` defaults to `false`, so only the native `<title>` is used and **no overlay node is created** inside the shadow root. When enabled the component creates a **singleton overlay** (`part="tooltip"`, inverse tokens `--oas-tooltip-bg` / `--oas-tooltip-color`, readable in dark mode); it hides on data redraw and page scroll, and is destroyed on disconnect.
- **Text**: defaults to `seriesName · label: value`, with the percentage appended for pie/donut/funnel (e.g. `Share · R&D: 35 (35%)`; the funnel uses conversion relative to the first stage); `tooltipFormatter` overrides it and its return value is written as **plain text** (never parsed as HTML). A function cannot be expressed in an attribute — `tooltipFormatter` is **property-only**.
- **Takeover**: `oas-chart-tooltip` is dispatched before the built-in overlay is shown (`detail` is the context `{ label, value, seriesName?, seriesIndex, percent? }`; `percent` is provided by the pie family and the funnel). Calling `preventDefault()` suppresses the built-in overlay so the host can render its own.
- **Coverage**: line/area dots, bars, horizontal bars, stacked segments, pie/donut sectors, radar vertices, polar sectors, the gauge value arc/needle/hub, and every funnel layer. The overlay is a pointer-only visual enhancement: the accessible name is still the container `aria-label` and values remain in the native `<title>`.

## Persistent Data Labels

<DemoBlock title="Line chart data labels (toggle)">
  <div style="display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 12px">
    <oas-button id="chart-label-line-on" size="small">Line: labels on</oas-button>
    <oas-button id="chart-label-line-off" size="small">Line: labels off</oas-button>
  </div>
  <div style="width: 100%">
    <oas-chart id="chart-label-line" type="line" options='{"label":true}' data='{"labels":["Jan","Feb","Mar","Apr","May"],"series":[{"name":"Sales","data":[1200,3600,2200,2750,3100]}]}'></oas-chart>
  </div>
</DemoBlock>

<DemoBlock title="Bar chart data labels (with inside position)">
  <div style="display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 12px">
    <oas-button id="chart-label-bar-inside" size="small">Bar: inside</oas-button>
  </div>
  <div style="width: 100%">
    <oas-chart id="chart-label-bar" type="bar" options='{"label":true}' data='[{"label":"Beijing","value":86},{"label":"Shanghai","value":92},{"label":"Guangzhou","value":65}]'></oas-chart>
  </div>
</DemoBlock>

`options.label` enables persistent data labels (**off by default on the nine classic types** — existing rendering is unchanged; the **gauge center reading and funnel stage labels show by default**, turn them off explicitly with `label: false` / `{ "show": false }` — the gauge hides both the center value and the category title):

- **Toggle**: `label: true` equals `{ "show": true }`; `label: false` / `{ "show": false }` turns them off.
- **Text**: defaults to the locale-aware grouped number (`Intl.NumberFormat`, up to 2 decimals, e.g. `3,600` / `44.16`); pie / donut / funnel append `(xx%)` (funnel uses conversion relative to the first stage). The `labelFormatter` property can fully customize it (see below).
- **Default positions** (`position` overrides; only that chart's supported values are honored):
  - Line / area / radar: 8px above the point (`top`, clamped down at the axis top to avoid clipping); `bottom` supported;
  - Bar / stacked-bar / combo bar series: 4px above the bar top (`top`); `inside` supported (contrast text inside the top of the bar; falls back to outside when the bar is too short);
  - Horizontal bar: 4px right of the bar end (`right`); `inside` supported (inside the right end; falls back when the bar is too narrow; right padding grows with the default number text so it never overflows the viewBox; long custom `labelFormatter` output is the host's responsibility to keep short);
  - Pie / donut / polar area: 10px outside the sector mid-angle (`outside`, anchor chosen by left/right half), `inside` supported (sector centroid; donut uses the ring band middle); sectors under 15° are skipped to avoid pile-ups;
  - Funnel: wide layers label inside centered, narrow layers on the right (automatic); `inside` / `outside` can be forced (inside still falls back when it does not fit).
- **Anti-overlap**: dense points on line / area / radar / bars are thinned with a deterministic greedy collision pass over estimated text boxes (the first candidate is always kept); funnel layer labels (outside included) go through the same collision pass and are thinned automatically when stages pile up (layer spacing ≤ 16px center-to-center, from a 12px layer height on); labels are plain text and never parsed as HTML (injection-safe).
- **Combo** renders labels for bar series only (line readings would pile onto the bar tops).

<DemoBlock title="labelFormatter (JS property channel)">
  <div style="width: 100%">
    <oas-chart id="chart-label-format" type="bar" options='{"label":true}' data='[{"label":"Jan","value":3600},{"label":"Feb","value":44.16}]'></oas-chart>
  </div>
</DemoBlock>

```js
const chart = document.querySelector('oas-chart')
chart.labelFormatter = (ctx) => `${ctx.label}: ${ctx.value} USD` // plain text, never parsed as HTML
chart.labelFormatter = null // restore the default number text
```

`labelFormatter` shares the exact contract with `tooltipFormatter`: the return value is written as **plain text**; a non-string return or a throw falls back to the default number text without breaking rendering. A function cannot be expressed in an attribute — property-only; assigning redraws persistent labels immediately (including the gauge center reading).

## Gauge

<DemoBlock title="Quarterly achievement (67.92 / 0–100)">
  <div style="width: 100%">
    <oas-chart id="chart-gauge" type="gauge" options='{"max":100,"tooltip":true}' data='[{"label":"Achievement","value":67.92}]'></oas-chart>
  </div>
</DemoBlock>

<DemoBlock title="Needle styles: pendulum (default) vs pointed needle (options.needle=&quot;pointer&quot;)">
  <div style="display: flex; gap: 24px; flex-wrap: wrap">
    <div style="flex: 1 1 320px; min-width: 280px">
      <oas-chart id="chart-gauge-pendulum" type="gauge" options='{"max":100}' aria-label="Pendulum needle gauge example (default)" data='[{"label":"Achievement","value":67.92}]'></oas-chart>
    </div>
    <div style="flex: 1 1 320px; min-width: 280px">
      <oas-chart id="chart-gauge-pointer" type="gauge" options='{"max":100,"needle":"pointer"}' aria-label="Pointed needle gauge example" data='[{"label":"Achievement","value":67.92}]'></oas-chart>
    </div>
  </div>
</DemoBlock>

<DemoBlock title="Banded scale (segments=5 + bandColors range color scale)">
  <div style="width: 100%">
    <oas-chart id="chart-gauge-segments" type="gauge" options='{"segments":5,"bandColors":["#e7f5ff","#a5d8ff","#748ffc","#4dabf7","#1971c2"],"needle":"pointer"}' aria-label="Banded scale gauge example (5 bands light to dark, hiring progress 25%)" data='[{"label":"Hiring progress","value":25}]'></oas-chart>
  </div>
</DemoBlock>

`type="gauge"` renders a 180° semi-circular gauge for a single-value reading (takes `series[0].data[0]`, title from `labels[0]`):

- **Scale**: `options.min` (default 0) .. `options.max` (default 100); non-finite values or `max <= min` fall back to 0–100 as a whole; out-of-range values are clamped.
- **Parts**: bottom track arc + value arc (sweeping from the left end to the current ratio) + 4-division tick lines and tick values (min / 25% / 50% / 75% / max, locale-formatted) + needle with hub + large center value and category title under the arc center.
- **Needle style**: `options.needle` picks one of two — `'pendulum'` (**default**, pendulum triangle: sharp apex at the hub, wide base parallel to the tick band, the reading indicated by where the wide base sits on the band) | `'pointer'` (pointed thin needle: sharp tip aimed at the ticks, base tucked behind the hub — the convention of mainstream chart libraries); invalid values fall back to the default. Both styles read identically — pick by taste.
- **Banded scale**: `options.segments` (integer 2–40, default 0 = continuous track) splits the track into N arcs with 4° gaps between them (the first and last bands are inset by half a gap each, so the scale never touches either end of the semicircle); `options.bandColors` (string array cycled per band, CSS variables/colors accepted) defaults everything to the track token. Pair with `segments` for a range color scale — color depth encodes the range interval (light → dark); screen-reader semantics remain on the container `aria-label` as the redundant channel. In banded mode the value arc insets with the band area (butt cap, linear value mapping unchanged); the continuous-track mode keeps the round full-width value arc.
- **Color**: `options.colors[0]` overrides the value arc / needle / hub; defaults to the primary token.
- **Center value**: shown by default (the reading itself); `label: false` or `{ "show": false }` hides both the center value and the category title; `labelFormatter` customizes the text.
- **Accessibility & hover**: the container `aria-label` defaults to "Gauge chart: title" (16 locales); the value arc, needle and hub carry native `<title>`; with `options.tooltip` on, hovering shows the overlay and dispatches `oas-chart-tooltip` (same as other charts). The reading itself has no entrance animation.

## Funnel Chart

<DemoBlock title="Hiring funnel (7 stages)">
  <div style="width: 100%">
    <oas-chart id="chart-funnel" type="funnel" options='{"tooltip":true}' data='{"labels":["Applications","Screening","Test","Interview 1","Interview 2","Offer","Onboarded"],"series":[{"name":"Hiring","data":[1200,800,420,240,140,80,64]}]}'></oas-chart>
  </div>
</DemoBlock>

`type="funnel"` renders a vertical conversion funnel (single series, takes `series[0]` — same data shape as pie/donut):

- **Layout**: trapezoid layers centered top-to-bottom in data order, adjacent stage edges joined (layer i shows stage i's width on top and stage i+1's on the bottom — edges strictly equal), widths proportional to `value / max` (the first layer's top width = the first stage's own width; descending data starts full-width); zero-value stages render as a minimal visible 2px strip.
- **Edge values**: negatives clamp to 0; zero-value stages render as a minimal visible 2px strip; all-zero draws nothing.
- **Colors**: 8 token colors cycle per stage (same order as the pie family), `options.colors[i]` overrides per stage; 1px background-color stroke separates layers.
- **Text & events**: persistent labels show `stage value (conversion%)` (conversion = integer percent relative to the first stage; omitted entirely when the first stage is 0); native `<title>` uses the same text; with `options.tooltip` on, hovering a layer shows the overlay and `ctx.percent` is the conversion relative to the first stage (e.g. `Onboarded: 64 (5%)`).
- **Label layout boundaries**: an outside label whose anchor would overflow the viewBox right edge is clamped back to the edge and right-aligned (anchor end, no clipping); when stages pile up (layer spacing ≤ 16px center-to-center, from a 12px layer height on) labels go through the collision pass to avoid pile-ups; very long category names or long `labelFormatter` output may be clipped by the viewBox — control label length via `labelFormatter`.

## Empty Data

<DemoBlock title="Empty data placeholder">
  <div style="width: 100%">
    <oas-chart data='[]'></oas-chart>
  </div>
</DemoBlock>

No data / invalid JSON shows an empty state placeholder without errors.

## Localized ticks (locale)

<DemoBlock title="German ticks (de-DE comma decimal separator)">
  <div style="width: 100%">
    <oas-chart type="line" locale="de-DE" aria-label="German tick line chart example" data='[{"label":"Q1","value":3.5},{"label":"Q2","value":7.25},{"label":"Q3","value":4.5},{"label":"Q4","value":9}]'></oas-chart>
  </div>
</DemoBlock>

The `locale` attribute accepts a BCP 47 tag (e.g. `de-DE`); tick labels go through `Intl.NumberFormat` (locale-aware) — the decimal separator follows the locale: `de-DE` renders `2,5` (comma), `en-US` / `zh-CN` render `2.5` (dot). Tick axes always disable digit grouping to save space, so the observable aspect of `locale` is the decimal separator and similar shapes.

<DemoBlock title="Switch locale at runtime">
  <div style="width: 100%">
    <div style="display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 12px">
      <oas-button id="chart-locale-de" size="small">Deutsch (de-DE)</oas-button>
      <oas-button id="chart-locale-en" size="small">English (en-US)</oas-button>
      <oas-button id="chart-locale-zh" size="small">中文 (zh-CN)</oas-button>
    </div>
    <oas-chart id="chart-locale-runtime" type="line" locale="de-DE" aria-label="Runtime locale switch example" data='[{"label":"Jan","value":3.5},{"label":"Feb","value":7.25},{"label":"Mar","value":4.5},{"label":"Apr","value":9}]'></oas-chart>
  </div>
</DemoBlock>

Clicking a button calls `setAttribute('locale', ...)` and the tick decimal separator redraws immediately at runtime.

## Data channel contract

`data` / `options` accept both channels:

- **Attribute channel**: write a JSON string in HTML (e.g. `data='[{...}]'`); the component parses it with `JSON.parse`.
- **Property channel**: assign an object/array from JS (`el.data = [{...}]`), avoiding serialization; the property is parsed in the setter and takes precedence over the attribute.

**Reflection behavior differs (the two components read data differently — follow these rules)**:

- `oas-table`'s `columns` / `data` setters **reflect back to the attribute** — after a property assignment, `getAttribute('columns')` / `getAttribute('data')` read back the corresponding JSON string (attribute and property stay in sync as one source of truth).
- `oas-chart`'s `data` (and `options`) setter **only writes internal state and does not reflect** — after a property assignment the attribute still holds the old/empty value, so **read through the `el.data` property** (the getter returns the last assigned parsed result); do not read back with `getAttribute('data')`.

> Exception: if `oas-table`'s `columns` contain function fields (such as `render`, which JSON serialization would drop), the setter takes a pure in-memory path without reflecting — read those columns via the `el.columns` property.

<script setup>
import { onMounted } from 'vue'
import { onUpgraded } from '../../.vitepress/theme/when-defined'
onMounted(() => {
  // Property channel: a function cannot travel through an attribute (JSON drops it).
  // Upgrade guard: writing tooltipFormatter before upgrade creates an own property that shadows the setter
  const chart = document.getElementById('chart-tip-format')
  onUpgraded(chart, () => {
    if (chart) chart.tooltipFormatter = (ctx) => `${ctx.seriesName ?? ''} | ${ctx.label}: ${ctx.value} k`
  })
  // Takeover demo: preventDefault keeps the built-in overlay hidden and writes the reading back
  const takeover = document.getElementById('chart-tip-takeover')
  const log = document.getElementById('chart-tip-log')
  takeover?.addEventListener('oas-chart-tooltip', (e) => {
    e.preventDefault()
    const d = e.detail
    if (log) log.textContent = `oas-chart-tooltip taken over: ${d.label} = ${d.value} (seriesIndex ${d.seriesIndex}, built-in overlay suppressed)`
  })
  // Localized ticks: switching the locale attribute at runtime redraws the ticks (BCP 47 tag;
  // invalid tags fall back safely)
  const localeChart = document.getElementById('chart-locale-runtime')
  for (const id of ['chart-locale-de', 'chart-locale-en', 'chart-locale-zh']) {
    const btn = document.getElementById(id)
    btn?.addEventListener('click', () => {
      const tag = id.endsWith('-de') ? 'de-DE' : id.endsWith('-zh') ? 'zh-CN' : 'en-US'
      localeChart?.setAttribute('locale', tag)
    })
  }
  // Persistent data labels: buttons toggle options.label (on/off / inside demo)
  const labelLine = document.getElementById('chart-label-line')
  document.getElementById('chart-label-line-on')?.addEventListener('click', () => {
    labelLine?.setAttribute('options', '{"label":true}')
  })
  document.getElementById('chart-label-line-off')?.addEventListener('click', () => {
    labelLine?.setAttribute('options', '{}')
  })
  document.getElementById('chart-label-bar-inside')?.addEventListener('click', () => {
    document.getElementById('chart-label-bar')?.setAttribute('options', '{"label":{"show":true,"position":"inside"}}')
  })
  // labelFormatter property channel: same upgrade guard as tooltipFormatter
  // (assigning before upgrade creates an own property that shadows the setter)
  const labelFormat = document.getElementById('chart-label-format')
  onUpgraded(labelFormat, () => {
    if (labelFormat) labelFormat.labelFormatter = (ctx) => `${ctx.label}: ${ctx.value} USD`
  })
})
</script>

## API

### oas-chart

#### Attributes

| Attribute | Description | Type | Default |
| --- | --- | --- | --- |
| `aria-label` | Chart description (falls back to locale by type) | — | — |
| `data` | Data. Array single-series `[{label, value}]` or object multi-series `{labels, series:[{name, data, type?, yAxisIndex?}]}` (series-level `type` / `yAxisIndex` for combo and dual-axis) | `unknown` | — |
| `locale` | Effective locale for tick and axis-text formatting: element attribute > config-provider > global locale (invalid tags fall back safely, never throws). Shapes such as decimal separators follow it; runtime attribute or global locale switches re-render immediately | — | — |
| `options` | Config: `smooth` (smoothing), `colors` (series palette), `showLegend`, `gradient` (area-chart vertical gradient fill, default false), `max` (radar global scale / gauge scale top, default 100), `min` (gauge scale floor, default 0; the whole scale falls back to 0–100 when max <= min), `radarShape` (radar grid `polygon`/`circle`, default polygon), `xLabelRotate` (x-axis category label rotation 0–90, default 0 = horizontal + width-based auto-thinning; >0 slants/verticals the labels, still thinned by rotated footprint as a backstop), `yAxis` (dual-axis array; dual axis requires the second entry AND series bound on both sides via yAxisIndex, otherwise single axis), `label` (persistent data labels: true equals { show: true }; off by default on the nine classic types with zero drift, while the gauge center reading and funnel stage labels show by default — turn them off explicitly with false/{show:false}, the gauge hides both the value and the title; position is chosen per chart), `segments` (gauge banded scale: integer 2–40, 4° gaps between bands, default 0 = continuous track), `bandColors` (banded scale colors cycled per band, defaults to the track token; pair with segments for a range color scale), `tooltip` (opt-in built-in hover overlay, default false = native `<title>` only, no overlay node in the shadow root; `ctx.percent` of `oas-chart-tooltip` is provided by the pie family and the funnel) | `unknown` | — |
| `portal` | Custom hover tooltip mounting: default on — the tooltip portals to a body-level host when shown (escapes containing-block capture); off keeps it in place. CSS variables and theme are forwarded | `string` | `on` |
| `type` | Chart type: `line` / `bar` / `horizontal-bar` / `pie` / `area` / `donut` / `stacked-bar` / `radar` / `polar-area` / `gauge` / `funnel` (combo has no type value — override per series via `series.type`; horizontal bars put the value axis at the bottom with category labels on the left edge and do not take part in combo or dual axis; gauge is a 180° needle gauge for a single-value reading; funnel is a vertical conversion funnel) | `ChartType` | `line` |

#### Property (JS property; see each row for attribute reflection)

| Property | Description | Type | Default |
| --- | --- | --- | --- |
| `labelFormatter` | Custom persistent data label text: `(ctx: { label, value, seriesName?, seriesIndex, percent? }) => string` (ctx carries real series info); the string is written as plain text (never parsed as HTML). Set null to restore the default number text (locale-grouped, pie/donut/funnel append the percentage). Same contract as tooltipFormatter: non-function sets null; non-string return or throw falls back to the default. Only invoked when labels are enabled (including the gauge center reading and funnel labels, which show by default) — lazy evaluation. A function cannot be expressed in an attribute, so this is property-only; assigning redraws immediately | `((ctx: ChartTooltipContext) => string) \| null` | — |
| `tooltipFormatter` | Custom hover text: `(ctx: { label, value, seriesName?, seriesIndex, percent? }) => string`; the string is written as plain text. Set null to restore the default text. A function cannot be expressed in an attribute, so this is property-only | `((ctx: ChartTooltipContext) => string) \| null` | — |

#### Events

| Event | Description |
| --- | --- |
| `oas-chart-tooltip` | Dispatched before the built-in overlay is shown (only when `options.tooltip` is on), `detail: { label, value, seriesName?, seriesIndex, percent? }`; `preventDefault()` takes over and suppresses the default overlay |

#### CSS Variables

| CSS Variable | Default |
| --- | --- |
| `--oas-tooltip-bg` (derived) | `var(--oas-color-text-primary)` |
| `--oas-tooltip-color` (derived) | `var(--oas-color-bg)` |

`data` / `options` also support the property channel (JS objects, taking precedence over attributes).

### Boundaries

- Persistent data labels (`options.label`) are off by default on the nine classic types — with them off, the existing nine chart types' SVG output is byte-for-byte unchanged; the gauge center value and funnel stage labels show by default, turned off explicitly with `label: false` / `{ "show": false }` (the gauge hides both the center value and the category title); when on, labels are plain text (never parsed as HTML, injection-safe), dense points are thinned with a deterministic greedy collision pass (first candidate always kept), and line labels clamp down at the axis top instead of clipping; `labelFormatter` shares the contract with `tooltipFormatter` (non-function sets null; non-string return or throw falls back to the default text) and is only invoked when labels are enabled (lazy evaluation), property-only
- The gauge (`type="gauge"`) is a single-value reading: only `series[0].data[0]` and `labels[0]` are used — use bar / radar charts for multi-value comparisons; no multi-needle / multi-ring nesting; the scale `min` (default 0) / `max` (default 100) falls back to 0–100 when non-finite or `max <= min`, values clamp to range; the reading itself has no entrance animation
- The funnel (`type="funnel"`) takes a single `series[0]`: negatives clamp to 0, zero values render a 2px strip, all-zero draws nothing; `percent` is the integer conversion relative to the first stage (omitted everywhere when the first stage is 0); no horizontal funnel or pyramid variants
- Data updates redraw the SVG (same pattern as qrcode), without rebuilding nodes
- Empty / invalid data → empty state placeholder
- Every data point carries a native `<title>` hover hint; with the default `options.tooltip: false` the shadow root holds zero overlay nodes (zero orphaned overlays). When enabled it is a singleton overlay (`part="tooltip"`) that hides on data redraw / page scroll and is destroyed on disconnect — still no orphans
- Horizontal bars (`type="horizontal-bar"`) share the `bar` data contract, with the value axis at the bottom and category labels on the left edge; RTL is not mirrored (geometry is orthogonal to writing direction); they do not participate in combo or dual axis, and series-level `type` / `yAxisIndex` are ignored; with too many categories (>~50) the bars overlap into a solid band (same contract as vertical bars) — aggregate or thin the data instead
- `tooltipFormatter` is property-only (a function cannot be expressed in an attribute); its return value is written as plain text and never parsed as HTML. A throwing formatter or a non-string return falls back to the default text without breaking hover
- When x-axis category labels are dense (spacing cannot fit the widest label) they are auto-thinned by available width (line/area keep the endpoints with priority; bars thin by width and keep them only when clipped); thinning only affects labels (data points are never thinned) and never rotates or adds an ellipsis — use `options.xLabelRotate` (0–90) for slanted/vertical labels, which still thin by rotated footprint as a backstop; horizontal labels align inward (`start`/`end`) only when they overflow the viewBox, and neighbors that would collide with them are removed by their own widths (bar / combo / stacked included; unclipped labels stay centered on their bar groups), so nothing is clipped
- Animations are pure CSS (wrapped in `@media (prefers-reduced-motion: no-preference)`), auto-disabled under reduced-motion, with no JS timers; zero orphaned overlays
- Radar uses one global scale (`options.max` or nice ticks); per-dimension scales are not supported yet — normalize your data first if needed (e.g. a 0–100 score)
- Polar-area renders no sectors when all values are 0 (same as pie); the radius scale tops at the maximum value
- Combo only allows mixing `bar` / `line` / `area` (one cartesian coordinate system); other type values silently fall back to the top-level type
- Series-level `type` / `yAxisIndex` is consumed only by cartesian types (line / bar / area / combo); `stacked-bar` / `pie` / `donut` / `radar` / `polar-area` ignore series-level overrides and always render per the top-level `type`
- Declaring a second `options.yAxis` entry without bindings on both sides (nothing bound right, or everything bound right leaving the left axis empty) renders a single axis — no zero-tick fake axis (unused axis titles included)
- Y-axis ticks use the `1 / 2 / 2.5 / 5 / 10 × 10^n` nice-step sequence (shared by single axis / dual axis / radar / stacked bars). Label precision follows the step dynamically (e.g. 0.0025 keeps four decimals), so sub-integer ranges no longer degrade to whole steps or drop ticks. The range top rounds up to a nice step — a raw max of 90 tops at 100 and a dual-axis right max of 10 tops at 10 (visible change; the old ceil behavior was 92 / 12). **Any range top may round up by nearly 2×** (e.g. 133→200, 1206→2000); this is the trade-off of four fixed segments with a finite nice sequence — normalize data to nice boundaries first if a tighter top is required. Tick gutters are derived from the actual formatted labels on both the left axis and the dual right axis, so decimal labels never overflow the viewBox; steps ≥1e6 or <1e-4 use scientific notation (e.g. `2.5E8`, `1E-5`) to keep the axis column compact
- Tick labels use `Intl.NumberFormat` (locale-aware decimal separators). The effective locale goes through the unified resolution chain (element `locale` attribute > config-provider > global locale; legacy underscore aliases like `zh_CN` are normalized to `zh-CN` and honored); tags that still cannot be resolved (custom or non-ASCII names, empty string) fall back to a fixed `en-US` locale (keeping SSR and client snapshots consistent) instead of breaking chart rendering. Note the tick axis always disables digit grouping (`useGrouping: false`) to save space, so the observable locale surface is decimal-separator shaping. Scientific-notation glyphs (Arabic-Indic digits, exponent symbols, etc.) may vary across ICU and locale versions; the component only guarantees that they render legibly and does not pin exact glyphs, nor expose a public formatting API
- Color mapping semantics: the pie family (pie / donut / polar-area) colors by **category**, cartesian types (line / bar / area / stacked-bar / radar / combo) color by **series**; `options.colors` overrides in the same order; the default palette cycles through 8 colors (primary / success / warning / danger / purple / cyan / magenta / geekblue) and wraps only after 8
- Text inside the chart svg is pinned to `direction: ltr` (coordinate semantics are orthogonal to writing direction): a host `dir=rtl` neither flips text anchors nor mirrors geometry
