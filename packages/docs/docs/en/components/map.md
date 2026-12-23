---
description: A choropleth data map (self-developed pure SVG rendering, zero third-party dependencies); region GeoJSON and numeric series are fully host-injected; continuous color scale by default, bins quantization, neutral fill for no-data regions, and a click event for drill-down.
---

# Map

A choropleth data map. Self-developed pure SVG rendering with zero third-party dependencies; token-based coloring and dark-mode adaptation in the same family as the chart component. **Region boundary data and business values are fully host-injected** (the component ships no region data); the Web Mercator projection proportionally fits the data bounding box. Hover highlighting plus a native per-region `<title>` (region name + value); clicking dispatches `oas-region-click` (drill-down orchestration is up to the host); `prefers-reduced-motion` disables animation and `forced-colors` maps system colors, same as the chart component.

> The region boundary data on this page comes from the public **DataV.GeoAtlas** (China provinces); world country boundaries come from **Natural Earth** (110m, both simplified), and China country boundaries use the DataV.GeoAtlas China dataset. All numbers are **demo data**, not real statistics.

## World Map

The same default capability at world scope: region keys still come from the feature `properties.name` field (English country names here), and countries without injected values take the neutral no-data fill. Numbers are public **population magnitudes as demo data** (unit: millions, roughly 2023 levels rounded, not precise statistics). Note: Web Mercator noticeably stretches areas at high latitudes (large high-latitude countries look especially distorted); equal-area / Natural Earth projection options are planned — see the "Boundaries" section below. Data source: world boundaries are simplified Natural Earth 110m; China country boundaries use the DataV.GeoAtlas China dataset (same source as the provincial demo above).

<DemoBlock title="World map (population magnitudes)" :script="worldScript">
  <div style="width: 100%">
    <oas-map id="map-world" aria-label="World population magnitude distribution map" onoas-region-click="message.info('Click: ' + (event.detail.key ?? 'unnamed region') + (event.detail.value != null ? ' = ' + event.detail.value + ' million' : ''))"></oas-map>
  </div>
</DemoBlock>

## Continuous scale (China provinces)

The default continuous scale maps normalized values onto a token blue gradient (background → primary, a `color-mix()` expression that follows dark mode automatically); regions not covered by `values` get a neutral token fill (see the no-data fallback block below for the full no-data demo).

<DemoBlock title="Continuous scale (full 34 provincial coverage)" :script="continuousScript">
  <div style="width: 100%">
    <oas-map id="map-continuous" aria-label="Demo value distribution map" onoas-region-click="message.info('Click: ' + (event.detail.key ?? 'unnamed region') + (event.detail.value != null ? ' = ' + event.detail.value : ''))"></oas-map>
  </div>
</DemoBlock>

`geojson` / `values` are property channels (structured data a JSON attribute cannot express): `el.geojson = featureCollection` and `el.values = { regionKey: number }`. The region key is selected by the `region-key` attribute (default `name`; can point to `adcode` or another feature property). Region names come from the data itself.

## Quantized Scale (bins)

The `bins` attribute (integer 2–12) switches to a quantized scale: values are bucketed into equal-width classes, each class showing its representative color (same class, same color), and the legend switches to class swatches with range labels. Invalid values (out of range / non-integer) fall back to the continuous scale.

<DemoBlock title="bins=5 quantized scale" :script="binsScript">
  <div style="width: 100%">
    <oas-map id="map-bins" bins="5" aria-label="Demo value classes map"></oas-map>
  </div>
</DemoBlock>

## No-data Fallback (plain basemap)

With an empty `values` or entirely invalid numbers, a plain basemap renders (all regions in the neutral color) without errors; an invalid GeoJSON shows the empty placeholder (one dev warning, no throw).

<DemoBlock title="No-data fallback (empty values basemap)" :script="noDataScript">
  <div style="width: 100%">
    <oas-map id="map-nodata" aria-label="Plain basemap (no data)"></oas-map>
  </div>
</DemoBlock>

## Gradient Endpoint Override

The `colors` property (`[from, to]`) overrides the gradient endpoints: it is passed verbatim into the CSS `color-mix()` expression (hex / rgb / CSS variables all work — the browser evaluates per current theme), and region fills and the legend gradient update together.

```html
<oas-map id="map" aria-label="Custom endpoints map"></oas-map>
```

```ts
const el = document.getElementById('map')
el.geojson = featureCollection
el.values = values
el.colors = ['#e6f4ff', '#0958d9'] // any expressible CSS color (including var(--x))
```

## Boundaries

- The base chain only ships the choropleth body: no tile / interactive basemap (depends on external runtimes and tile services — belongs to recipes and templates); no smart label collision avoidance; no contour / heat interpolation or 3D.
- No region boundary data is bundled — data freshness and size are the host's responsibility (demo data is illustrative only).
- Drill-down orchestration (level stack / breadcrumb / transitions), bubble and annotation layers are separate follow-up batches; `oas-region-click`'s `detail` already carries the region key / feature properties / value, so hosts can start orchestrating today.
- The projection is fixed Web Mercator (equally-scaled to preserve shape); equal-area / Natural Earth projection options are follow-up batches.
- Only `type: 'FeatureCollection'` inputs whose geometry is Polygon / MultiPolygon are accepted; point / line features are ignored.
- If any ring of a feature contains an invalid coordinate, that ring is skipped entirely (shape integrity first, same as mainstream geo renderers); features missing the `region-key` field are treated as no-data.
- Input tolerance: invalid `geojson` / `values` / `colors` each warn once in dev and fall back to a safe render, never throwing.
- Non-finite values (NaN / Infinity) in `values` are treated as no data for coloring.
- The legend only covers the numeric range (min–max / class ranges), not categorical legends (use the chart family for multi-series categories).
- Colors only reference CSS variable tokens (with dark variants): the scale is a `color-mix(background → primary)` expression that follows dark / high-contrast automatically, with zero raw color values.

<script setup>
import { onMounted } from 'vue'

// Full example code shown in "View code" (script prop): property injection and event consumption at a glance.
// Demo snippets use the whenTagDefined upgrade guard (writing properties before upgrade shadows the setter)
const continuousScript = `whenTagDefined('oas-map', () => {
  const el = document.getElementById('map-continuous')
  el.geojson = featureCollection          // FeatureCollection (Polygon / MultiPolygon features)
  el.values = {                           // region key → value (uncovered regions get the neutral fill)
    北京市: 128,
    广东省: 96,
    江苏省: 88,
    /* ... */
  }
  el.addEventListener('oas-region-click', (e) => {
    const { key, properties, value } = e.detail   // drill-down entry point
  })
})`

const binsScript = `whenTagDefined('oas-map', () => {
  const el = document.getElementById('map-bins')
  el.setAttribute('bins', '5')            // integer 2–12; missing/invalid = continuous scale
  el.geojson = featureCollection
  el.values = demoValues                  // same values, equal-width buckets share one color
})`

const noDataScript = `whenTagDefined('oas-map', () => {
  const el = document.getElementById('map-nodata')
  el.geojson = featureCollection          // boundaries only, no numbers → plain basemap
  // empty values / invalid geojson are tolerated without throwing (one dev warning)
})`

const worldScript = `whenTagDefined('oas-map', () => {
  const el = document.getElementById('map-world')
  el.geojson = worldFeatureCollection     // world boundaries (Natural Earth 110m simplified; China boundaries from DataV, fetched at runtime)
  el.values = worldValues                 // country name → population (millions); uncovered countries get the neutral fill
})`

onMounted(async () => {
  const { message } = await import('@oas-ui/ui')
  window.message = message
  // Two boundary datasets (China provinces + world countries) feed all four demos
  // (fetched at runtime, not bundled)
  let fc
  try {
    fc = await (await fetch('/demo/china-simplified.json')).json()
  } catch {
    return
  }
  let worldFc
  try {
    worldFc = await (await fetch('/demo/world-simplified.json')).json()
  } catch {
    worldFc = null
  }
  // Demo numbers (original example values, not real statistics): covers all 34 provincial-level
  // regions; there is also an
  // unnamed geographic feature (whose `name` is an
  // empty string in the fixture) that carries no value and renders in the neutral no-data fill.
  // Region keys are the `name` field values in the dataset (Chinese province names)
  const demoValues = {
    北京市: 128, 天津市: 62, 河北省: 54, 内蒙古自治区: 38, 辽宁省: 47,
    吉林省: 29, 黑龙江省: 25, 上海市: 96, 江苏省: 88, 浙江省: 82,
    安徽省: 51, 福建省: 60, 台湾省: 42, 江西省: 36, 山东省: 74,
    河南省: 66, 湖北省: 58, 湖南省: 52, 广东省: 118, 香港特别行政区: 20,
    澳门特别行政区: 6, 广西壮族自治区: 34, 海南省: 22, 重庆市: 44, 四川省: 68,
    贵州省: 28, 云南省: 32, 西藏自治区: 8, 陕西省: 46, 甘肃省: 18,
    青海省: 12, 宁夏回族自治区: 14, 山西省: 16, 新疆维吾尔自治区: 24,
  }
  // World population magnitudes as demo data (roughly 2023 levels rounded, unit: millions,
  // not precise statistics); keys must match the dataset's `name` field exactly
  const worldValues = {
    China: 1410, India: 1430, 'United States of America': 340, Indonesia: 280,
    Brazil: 220, Nigeria: 220, Pakistan: 240, Russia: 144, Japan: 124, Mexico: 130, Ethiopia: 126,
    Philippines: 120, Egypt: 112, 'Democratic Republic of the Congo': 100, Vietnam: 100,
    Iran: 90, Turkey: 85, Germany: 84, Thailand: 72, 'United Kingdom': 68, France: 68,
    'United Republic of Tanzania': 65, 'South Africa': 60, Kenya: 55, Myanmar: 55,
    Colombia: 52, 'South Korea': 52,
  }
  const bind = (id, setup) => {
    const el = document.getElementById(id)
    if (!el) return
    el.geojson = fc
    setup?.(el)
  }
  bind('map-continuous', (el) => {
    el.values = demoValues
  })
  bind('map-bins', (el) => {
    el.setAttribute('bins', '5')
    el.values = demoValues
  })
  bind('map-nodata')
  const worldEl = document.getElementById('map-world')
  if (worldEl && worldFc) {
    worldEl.geojson = worldFc
    worldEl.values = worldValues             // uncovered countries fall back to the neutral no-data fill
  }
})
</script>

## API

### oas-map

#### Attributes

| Attribute | Description | Type | Default |
| --- | --- | --- | --- |
| `aria-label` | Map description (falls back to the locale string "Choropleth map") | — | — |
| `bins` | Quantization classes: an integer 2–12 switches to the quantized scale (equal-width buckets, one representative color per class; the legend becomes class swatches with range labels); missing / invalid = continuous scale | — | — |
| `legend` | Scale legend toggle (on by default): a gradient bar with min/max labels in continuous mode, class swatches with range labels in bins mode; `"false"` hides it | `string` | `true` |
| `locale` | Effective locale for number formatting (own attribute > config-provider > global locale; invalid tags fall back safely without throwing). Drives the grouping / decimal separators of `<title>` and legend numbers; switching the attribute or the global locale at runtime redraws immediately | — | — |
| `region-key` | Region key field: which feature `properties` field to use as the numeric matching key (default `name`; can point to `adcode` or another feature property; features missing it are treated as no-data) | `string` | `name` |

#### Property (JS property; see each row for attribute reflection)

| Property | Description | Type | Default |
| --- | --- | --- | --- |
| `colors` | Gradient endpoint override: a `[from, to]` pair of non-empty strings, passed verbatim into a CSS `color-mix()` expression (hex / rgb / CSS variables all work — evaluated per current theme); missing / invalid falls back to the token blue gradient (background → primary). Assigning redraws | `[string, string] \| null` | — |
| `geojson` | Region boundary data: a GeoJSON FeatureCollection (only Polygon / MultiPolygon geometry is accepted; points and lines are ignored). Structured data cannot be expressed as an attribute — property channel only; invalid input warns once in dev and renders the empty placeholder without throwing. Assigning redraws | `GeoFeatureCollection \| null` | — |
| `values` | Value mapping: `Record<region key, number>` (keys match the stringified `region-key` field values; non-finite numbers are treated as no data). An empty object / non-object input renders every region in the neutral no-data fill. Assigning redraws | `MapValues \| null` | — |

#### Events

| Event | Description |
| --- | --- |
| `oas-region-click` | Dispatched when a region is clicked, `detail: { key, properties, value }` (region key / original feature.properties / value; `value` is null for no-data); drill-down orchestration is up to the host |
