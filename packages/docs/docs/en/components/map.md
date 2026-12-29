---
description: A choropleth data map (self-developed pure SVG rendering, zero third-party dependencies); region GeoJSON and numeric series are fully host-injected; continuous color scale by default, bins quantization, neutral fill for no-data regions, and a click event for drill-down.
---

# Map

A choropleth data map. Self-developed pure SVG rendering with zero third-party dependencies; token-based coloring and dark-mode adaptation in the same family as the chart component. **Region boundary data and business values are fully host-injected** (the component ships no region data); the Web Mercator projection proportionally fits the data bounding box. Hover highlighting plus a native per-region `<title>` (region name + value); clicking dispatches `oas-region-click` (drill-down orchestration is up to the host); `prefers-reduced-motion` disables animation and `forced-colors` maps system colors, same as the chart component.

> The region boundary data on this page comes from the public **DataV.GeoAtlas** (China provinces); world country boundaries come from **Natural Earth** (110m, both simplified), and China country boundaries use the DataV.GeoAtlas China dataset. All numbers are **demo data**, not real statistics.

## World Map

The same default capability at world scope: region keys still come from the feature `properties.name` field (English country names here), and countries without injected values take the neutral no-data fill. Numbers are public **population magnitudes as demo data** (unit: millions, roughly 2023 levels rounded, not precise statistics). Legend endpoints and title values are formatted per the `locale` attribute — this demo uses `locale="de-DE"`; the German grouping separator makes `1,430` → `1.430` instantly recognizable (defaults to the global locale). Note: Web Mercator noticeably stretches areas at high latitudes (large high-latitude countries look especially distorted) — switch to Natural Earth in the "Projection options" section below to compare. Data source: world boundaries are simplified Natural Earth 110m; China country boundaries use the DataV.GeoAtlas China dataset (same source as the provincial demo below).

<DemoBlock title="World map (population magnitudes)" :script="worldScript">
  <div style="width: 100%">
    <oas-map id="map-world" locale="de-DE" aria-label="World population magnitude distribution map" onoas-region-click="message.info('Click: ' + (event.detail.key ?? 'unnamed region') + (event.detail.value != null ? ' = ' + event.detail.value + ' million' : ''))"></oas-map>
  </div>
</DemoBlock>

## Continuous scale (China provinces)

The default continuous scale maps normalized values onto a token blue gradient (background → primary, a `color-mix()` expression that follows dark mode automatically); regions not covered by `values` get a neutral token fill (see the no-data fallback block below for the full no-data demo).

<DemoBlock title="Continuous scale (full 34 provincial coverage)" :script="continuousScript">
  <div style="width: 100%">
    <oas-map id="map-continuous" aria-label="Demo value distribution map" onoas-region-click="message.info('Click: ' + (event.detail.key ?? 'unnamed region') + (event.detail.value != null ? ' = ' + event.detail.value : ''))"></oas-map>
  </div>
</DemoBlock>

`geojson` / `values` / `insets` take the JSON attribute declarative channel (structured JSON data, like `columns` / `data` on table): property assignment (`el.geojson = featureCollection`, `el.values = { regionKey: number }`) reflects one-way to the attribute, and purely declarative usage can write the attribute directly (`<oas-map geojson='{"type":"FeatureCollection",…}'>`) — the browser re-parses the same attribute at upgrade. The region key is selected by the `region-key` attribute (default `name`; can point to `adcode` or another feature property). Region names come from the data itself.

## Quantized Scale (bins)

The `bins` attribute (integer 2–12) switches to a quantized scale: values are bucketed into equal-width classes, each class showing its representative color (same class, same color), and the legend switches to class swatches with range labels. Invalid values (out of range / non-integer) fall back to the continuous scale.

<DemoBlock title="bins=5 quantized scale" :script="binsScript">
  <div style="width: 100%">
    <oas-map id="map-bins" bins="5" aria-label="Demo value classes map"></oas-map>
  </div>
</DemoBlock>

## Region Key (region-key)

The `region-key` attribute switches the key field: the default is the feature `properties.name`, and it can point to any feature property — for example, China province datasets commonly carry an `adcode` administrative code; with `region-key="adcode"` the `values` keys switch to administrative codes (matched against the field value as a string). The demo below assigns values to 5 provinces only; the rest naturally take the no-data fill (a real combination of key switching and the no-data fallback).

<DemoBlock title="region-key=adcode (administrative code keys)" :script="adcodeScript">
  <div style="width: 100%">
    <oas-map id="map-adcode" region-key="adcode" aria-label="adcode keyed demo (five provinces, others no data)"></oas-map>
  </div>
</DemoBlock>

## No-data Fallback (plain basemap)

With an empty `values` or entirely invalid numbers, a plain basemap renders (all regions in the neutral color) without errors; an invalid GeoJSON shows the empty placeholder (one dev warning, no throw). `legend="false"` hides the color-scale legend (on by default; rendered below the map when values exist) — a no-data map has no legend anyway, so this explicitly toggles the attribute once for demonstration.

<DemoBlock title="No-data fallback (empty values basemap)" :script="noDataScript">
  <div style="width: 100%">
    <oas-map id="map-nodata" legend="false" aria-label="Plain basemap (no data)"></oas-map>
  </div>
</DemoBlock>

## Gradient Endpoint Override

The `colors` property (`[from, to]`) overrides the gradient endpoints: it is passed verbatim into the CSS `color-mix()` expression (hex / rgb / CSS variables all work — the browser evaluates per current theme), and region fills and the legend gradient update together.

```html
<oas-map id="map" aria-label="Custom endpoints map"></oas-map>
```

```ts
import type { MapValues, OASMap } from '@oas-ui/ui/data/map'

const el = document.getElementById('map') as OASMap | null
// featureCollection and values are host-prepared (type declarations only here): GeoJSON polygon boundaries and region-key → value map
declare const featureCollection: NonNullable<OASMap['geojson']>
declare const values: MapValues

if (el) {
  el.geojson = featureCollection
  el.values = values
  el.colors = ['#e6f4ff', '#0958d9'] // any expressible CSS color (including var(--x))
}
```

## Drill-down orchestration (oas-map-drill)

A drill-down orchestration composite: `<oas-map>` plus a level stack / breadcrumb / level-switch transition, shipped as an opt-in sub-path (`@oas-ui/ui/data/map/drill`, not in the full entry — the batch boundary is the tree-shaking boundary). Data contracts are host-injected: initial boundaries / values and the **next-level data source hook `loadLevel`** (required) all come from the host; `region-key` / `bins` / `colors` / `legend` pass through to the inner map.

Behavior: click a region → `loadLevel(key, properties)` → success switches the level (stack push + breadcrumb append + data swap; the current level's values reset to null); failure / null / throw keeps the current level and warns in dev; while loading the map dims with a spinner (`aria-busy`); clicking a breadcrumb jumps back to any level (cached references in the stack, no repeated loads), and a "back" button appears with stack depth; level switches cross-fade via opacity (`prefers-reduced-motion` disables it); rapid consecutive drills settle on the latest request (stale responses are dropped). Outward it dispatches `oas-region-click` (detail carries the `level` index; the inner event is captured and re-dispatched so the host receives exactly one) — the host injects the next level's values there.

Listen for `oas-region-click` in the default (bubble) phase: a capture-phase listener (`addEventListener(..., true)`) receives the inner map's original event before the internal `stopPropagation` runs, so it would receive both the inner event and the re-dispatched one.

<DemoBlock title="Province → city drill-down (click a province to switch, breadcrumb to jump back)" :script="drillScript">
  <div style="width: 100%">
    <oas-map-drill id="map-drill" aria-label="Guangdong city-level drill-down demo" onoas-region-click="message.info('Level ' + event.detail.level + ': ' + (event.detail.key ?? 'root'))"></oas-map-drill>
  </div>
</DemoBlock>

## Bubble layer (oas-map-points)

A bubble overlay element: put it in the same `position: relative` container as the target `<oas-map>` and point the `map` property at it; it listens to the map's `oas-map-render` event and uses `project` to place lon/lat points onto the current rendered frame (following data swaps / container resizes automatically). Shipped as an opt-in sub-path (`@oas-ui/ui/data/map/points`).

The `points` property takes `{ lon, lat, value?, label? }[]`: bubble size maps linearly to value (6–18px), no value uses the mid size; the fill shares the same expression family as the map scale (token blue `color-mix`, follows dark mode, `colors` overrides endpoints). The overlay itself does not capture the pointer (clicks / hovers pass through to map regions), only bubbles are interactive; `label` feeds the bubble accessible name and native `title` tooltip; `prefers-reduced-motion` disables the entrance animation and `forced-colors` maps system outlines.

<DemoBlock title="Major-city bubbles (value → bubble size, hover for numbers)" :script="pointsScript">
  <div style="position: relative; width: 100%">
    <oas-map id="map-points-base" aria-label="China basemap (city bubble demo)"></oas-map>
    <oas-map-points id="map-points" aria-label="Major city demo bubbles"></oas-map-points>
  </div>
</DemoBlock>

## Projection options (projection)

Web Mercator is the default (conformal cylindrical, latitude clamped to ±85.05° to keep the poles finite). The `projection` attribute switches to any registered projection by name: `import '@oas-ui/ui/data/map/projections'` registers the two built-in world projections `equirectangular` (linear, no high-latitude stretching) and `natural-earth` (Natural Earth pseudo-cylindrical); an unregistered name warns once in dev and falls back to Mercator, and switching the attribute redraws immediately (same data, direct visual comparison). High-latitude distortion comparison: Mercator stretches high-latitude areas dramatically (Russia / Canada / Greenland look huge), while natural-earth shrinks parallels toward the poles and keeps area proportions far closer to reality; equirectangular is a purely linear mapping (negligible for small provincial extents like the demos above, obvious at world scale). Custom projections can be registered with the exported `registerMapProjection` (same-name overwrites).

<DemoBlock title="Projection switch (same world data: Mercator ↔ Natural Earth)" :script="projectionScript">
  <div style="width: 100%">
    <oas-segmented id="map-projection-switch" value="natural-earth" options='[{"label":"Mercator (default)","value":"mercator"},{"label":"Natural Earth","value":"natural-earth"}]' style="margin-bottom:var(--oas-space-2)"></oas-segmented>
    <oas-map id="map-projection" aria-label="Projection switch demo (world population magnitudes)"></oas-map>
  </div>
</DemoBlock>

## TopoJSON input (topoToGeo)

Boundary data can also be TopoJSON (topology encoding, shared arc segments — smaller than GeoJSON for the same source data): `import { topoToGeo } from '@oas-ui/ui/data/map/topojson'` decodes a Topology into a GeoJSON FeatureCollection that can be injected into `geojson`. It supports quantized `transform` reversal + `arcs` delta decoding, reversed negative-index arcs stitching, Polygon / MultiPolygon (including holes) and `properties` passthrough; non-polygon geometries (Point / LineString etc.) are skipped with one dev warning and invalid input returns null (no throwing — same tolerance contract as the component). The demo below fetches world-atlas **countries-110m** (data source: Natural Earth 110m; the fixture is antimeridian-split — the component emits px coordinates directly with no spherical clipping, so rings crossing ±180° would render as a horizontal band across the whole map — and normalizes China's boundaries per the **complete China boundary convention**, same as the world fixture above) → `topoToGeo` → injects and renders 176 country polygons; with `values` injected, 27 countries color by population magnitude (`properties.name` direct match, uninjected countries take the no-data fill).

<DemoBlock title="World map (TopoJSON: world-atlas countries-110m)" :script="topoScript">
  <div style="width: 100%">
    <oas-map id="map-topo" aria-label="TopoJSON world map demo (Natural Earth 110m)"></oas-map>
  </div>
</DemoBlock>

## Inset windows (insets)

The print-map inset convention: when a region is too small at the main viewport scale (sub-pixel, physically invisible), open a small window beside the main map and render the given lon/lat rectangle with an **independent zoomed projection**. The `insets` property (max 2 windows) takes `{ region, position?, width?, label? }` items — `region` is a decimal-degree rectangle `{ lonMin, latMin, lonMax, latMax }`, `position` is the window corner within the map area (default `bottom-right`, four corners available), `width` is the window content width in px (default 30% of the map width), `label` is the window caption. Each window builds an independent projection frame from the same geojson/values; features outside the region are not rendered; the main map draws a dashed indicator box for the region (token dashes); regions inside the window are **fully interactive** (hover highlight / title / click — the `oas-region-click` detail carries `inset: true` and the `insetIndex` window ordinal); invalid items are skipped with one dev warning. The demo below zooms into the low-latitude ring area in a bottom-right window (same data and values as the world map above) — that band is under 1px wide in the world viewport, while the window makes hover / click reachable.

<DemoBlock title="Inset window (bottom-right, zoomed low-latitude band)" :script="insetScript">
  <div style="width: 100%">
    <oas-map id="map-inset" aria-label="World map inset window demo (bottom-right low-latitude zoom)"></oas-map>
  </div>
</DemoBlock>

## Boundaries

- The base chain only ships the choropleth body: no tile / interactive basemap (depends on external runtimes and tile services — belongs to recipes and templates); no smart label collision avoidance (the bubble layer's `label` is a point label — no leader lines / callouts / anti-overlap layout).
- No region boundary data is bundled — data freshness and size are the host's responsibility (demo data is illustrative only).
- Drill-down orchestration (`oas-map-drill`) and the bubble layer (`oas-map-points`) are separate sub-paths: import on demand; the base chain `@oas-ui/ui/data/map` never carries their bytes. The per-level data sources and the semantics of post-drill values are host contracts (the component only orchestrates the level stack and breadcrumb).
- The projection defaults to Web Mercator (equally-scaled to preserve shape); the `projection` attribute switches to any registered projection (the projections sub-path bundles equirectangular / Natural Earth; unregistered names warn once and fall back to Mercator; custom projections register via `registerMapProjection`).
- `insets` allows at most 2 windows; invalid items (bad region / position / width / label types) are skipped with one dev warning; multiple windows on the same corner overlap (pick different corners per window); a region intersecting no feature renders an empty window (ocean areas are a normal semantic); the window coordinate frame is independent of the main map — `project()` only serves the main frame (no public projection method for windows).
- TopoJSON input goes through `topoToGeo` (topojson sub-path) which decodes it into a FeatureCollection before injection; the component itself does not parse TopoJSON.
- Only `type: 'FeatureCollection'` inputs whose geometry is Polygon / MultiPolygon are accepted; point / line features are ignored.
- If any ring of a feature contains an invalid coordinate, that ring is skipped entirely (shape integrity first, same as mainstream geo renderers); features missing the `region-key` field are treated as no-data.
- Input tolerance: invalid `geojson` / `values` / `colors` each warn once in dev and fall back to a safe render, never throwing.
- Non-finite values (NaN / Infinity) in `values` are treated as no data for coloring.
- The legend only covers the numeric range (min–max / class ranges), not categorical legends (use the chart family for multi-series categories).
- The default palette only references CSS variable tokens (with dark variants): the scale is a `color-mix(background → primary)` expression that follows dark / high-contrast automatically, with zero raw color values. The one exception is an explicitly injected `colors` property — its endpoint pair goes verbatim into the same `color-mix()` expression (hex / rgb / var all work; contrast is the host's responsibility); missing / invalid falls back to the token blue gradient.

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

const adcodeScript = `whenTagDefined('oas-map', () => {
  const el = document.getElementById('map-adcode')
  el.geojson = featureCollection          // region-key="adcode" (see element attr): values keyed by admin codes
  el.values = { 110000: 128, 440000: 118, 320000: 88, 510000: 68, 650000: 24 }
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

const projectionScript = `whenTagDefined('oas-map', async () => {
  // Projection options are an opt-in sub-path: importing registers the built-ins (await the
  // registration before switching the attribute)
  await import('@oas-ui/ui/data/map/projections')
  const el = document.getElementById('map-projection')
  el.geojson = worldFeatureCollection     // same world data; the projection attribute switches the projection
  el.values = worldValues
  el.setAttribute('projection', 'natural-earth') // unregistered names fall back to Mercator (one dev warning)
  // Toggle switch: oas-change → projection attribute (switching redraws immediately)
  document.getElementById('map-projection-switch')?.addEventListener('oas-change', (e) => {
    el.setAttribute('projection', e.detail?.value ?? 'mercator')
  })
})`

const topoScript = `whenTagDefined('oas-map', async () => {
  // TopoJSON input is an opt-in sub-path: decode with topoToGeo before injecting
  const { topoToGeo } = await import('@oas-ui/ui/data/map/topojson')
  const el = document.getElementById('map-topo')
  const res = await fetch('/demo/world-110m.json')   // world-atlas countries-110m (Natural Earth 110m)
  el.geojson = res.ok ? topoToGeo(await res.json()) : null
  el.values = worldValues                            // country name → population (millions); properties.name direct match
})`

const insetScript = `whenTagDefined('oas-map', () => {
  const el = document.getElementById('map-inset')
  el.geojson = worldFeatureCollection     // world boundaries (same source as the world map above, fetched at runtime)
  el.values = worldValues                 // same population magnitude demo values
  el.insets = [                           // inset window: independent zoom of a region at the map's bottom-right
    {
      region: { lonMin: 106, latMin: 2, lonMax: 122, latMax: 24 },  // low-latitude band region
      position: 'bottom-right',            // default is bottom-right (four corners available)
      label: 'South enlarged',
    },
  ]
  // Regions inside the window dispatch oas-region-click too: detail carries inset: true and insetIndex
  el.addEventListener('oas-region-click', (e) => {
    if (e.detail.inset) message.info('Inset click: ' + (e.detail.key ?? 'unnamed region') + ' (window ' + e.detail.insetIndex + ')')
  })
})`

const drillScript = `whenTagDefined('oas-map-drill', async () => {
  // Drill-down orchestration is an opt-in sub-path (this page imports '@oas-ui/ui/data/map/drill' at the top)
  const el = document.getElementById('map-drill')
  // Root level: China provinces + root values
  el.geojson = featureCollection
  el.values = demoValues
  // Next-level data source hook (required, host responsibility): click "广东省" → return the
  // Guangdong city-level GeoJSON; other provinces return null (keeps the current level — demo of the failure path)
  el.loadLevel = async (key) => {
    if (key !== '广东省') return null
    const res = await fetch('/demo/guangdong-simplified.json')
    return res.ok ? res.json() : null
  }
  // After the level switch the host injects the next level's values (detail.level = new level index; demo data here)
  el.addEventListener('oas-region-click', (e) => {
    if (e.detail.level === 1) {
      el.values = { 广州市: 118, 深圳市: 96, 东莞市: 52, 佛山市: 44, 湛江市: 18 }
    }
  })
})`

const pointsScript = `whenTagDefined('oas-map-points', () => {
  // The bubble layer is an opt-in sub-path (this page imports '@oas-ui/ui/data/map/points' at the top)
  const layer = document.getElementById('map-points')
  layer.map = document.getElementById('map-points-base')
  // value = resident population magnitude (10k people, roughly 2023 levels rounded — original demo data, not precise statistics)
  layer.points = [
    { lon: 116.41, lat: 39.90, value: 2180, label: '北京' },
    { lon: 121.47, lat: 31.23, value: 2480, label: '上海' },
    { lon: 113.26, lat: 23.13, value: 1870, label: '广州' },
    { lon: 114.06, lat: 22.55, value: 1780, label: '深圳' },
    { lon: 104.07, lat: 30.57, value: 2140, label: '成都' },
    { lon: 114.31, lat: 30.59, value: 1370, label: '武汉' },
    { lon: 108.94, lat: 34.34, value: 1300, label: '西安' },
    { lon: 126.64, lat: 45.75, value: 980, label: '哈尔滨' },
    { lon: 87.62, lat: 43.79, value: 410, label: '乌鲁木齐' },
    { lon: 91.11, lat: 29.65, value: 90, label: '拉萨' },
  ]
})`

onMounted(async () => {
  const { message } = await import('@oas-ui/ui')
  window.message = message
  // Opt-in sub-paths: drill-down orchestration and the bubble layer are not in the full entry
  // (the batch boundary is the tree-shaking boundary)
  void import('@oas-ui/ui/data/map/drill')
  void import('@oas-ui/ui/data/map/points')
  // Opt-in sub-paths (third batch): world projection options (importing registers the built-ins)
  // and TopoJSON decoding
  void import('@oas-ui/ui/data/map/projections')
  void import('@oas-ui/ui/data/map/topojson')
  // Two boundary datasets (China provinces + world countries) feed the base demos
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
    // Population magnitudes as demo data (roughly 2023 levels rounded, unit: millions, not precise
  // statistics). DR Congo / Tanzania keep the world-simplified long names alongside the Natural
  // Earth 110m short names (the TopoJSON world map uses short names) — both spellings of the same
  // country map to one value; unmatched keys are ignored by the component
  const worldValues = {
    China: 1410, India: 1430, 'United States of America': 340, Indonesia: 280,
    Brazil: 220, Nigeria: 220, Pakistan: 240, Russia: 144, Japan: 124, Mexico: 130, Ethiopia: 126,
    Philippines: 120, Egypt: 112, 'Democratic Republic of the Congo': 100, 'Dem. Rep. Congo': 100, Vietnam: 100,
    Iran: 90, Turkey: 85, Germany: 84, Thailand: 72, 'United Kingdom': 68, France: 68,
    'United Republic of Tanzania': 65, Tanzania: 65, 'South Africa': 60, Kenya: 55, Myanmar: 55,
    Colombia: 52, 'South Korea': 52,
  }
  // region-key="adcode" demo values (administrative-code keys, five provinces; the rest naturally
  // take the no-data fill)
  const adcodeValues = { 110000: 128, 440000: 118, 320000: 88, 510000: 68, 650000: 24 }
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
  // —— region-key="adcode" demo (administrative-code keys): same province boundaries, values
  //    switch to adcode keys ——
  bind('map-adcode', (el) => {
    el.values = adcodeValues
  })
  const worldEl = document.getElementById('map-world')
  if (worldEl && worldFc) {
    worldEl.geojson = worldFc
    worldEl.values = worldValues             // uncovered countries fall back to the neutral no-data fill
  }
  // —— Projection switch demo (projection attribute): same data as the world demo, the toggle
  //    switches the attribute and redraws immediately ——
  const projEl = document.getElementById('map-projection')
  const projSwitch = document.getElementById('map-projection-switch')
  if (projEl && worldFc) {
    customElements.whenDefined('oas-map').then(async () => {
      // Register first: wait for the projections sub-path before setting the projection attribute
      // (an unregistered name would fall back to Mercator)
      await import('@oas-ui/ui/data/map/projections')
      projEl.geojson = worldFc
      projEl.values = worldValues
      // Start on Natural Earth (contrasts with the Mercator world demo); the toggle redraws live
      projEl.setAttribute('projection', 'natural-earth')
      projSwitch?.addEventListener('oas-change', (e) => {
        projEl.setAttribute('projection', e.detail?.value ?? 'mercator')
      })
    })
  }
  // —— TopoJSON demo: fetch world-atlas countries-110m → topoToGeo → inject (values colored) ——
  const topoEl = document.getElementById('map-topo')
  if (topoEl) {
    customElements.whenDefined('oas-map').then(async () => {
      try {
        const [{ topoToGeo }, res] = await Promise.all([import('@oas-ui/ui/data/map/topojson'), fetch('/demo/world-110m.json')])
        topoEl.geojson = res.ok ? topoToGeo(await res.json()) : null
        topoEl.values = worldValues          // country name → population; properties.name direct match (27 colored)
      } catch {
        topoEl.geojson = null               // demo data failed to load → component empty state
      }
    })
  }
  // —— Inset window demo (insets property): world map + bottom-right low-latitude zoom, same as the shown code ——
  const insetEl = document.getElementById('map-inset')
  if (insetEl && worldFc) {
    customElements.whenDefined('oas-map').then(() => {
      insetEl.geojson = worldFc
      insetEl.values = worldValues
      insetEl.insets = [
        { region: { lonMin: 106, latMin: 2, lonMax: 122, latMax: 24 }, position: 'bottom-right', label: 'South enlarged' },
      ]
    })
  }
  // —— Drill-down demo (oas-map-drill): inject after the tag is defined, same as the shown code ——
  const drillEl = document.getElementById('map-drill')
  if (drillEl) {
    customElements.whenDefined('oas-map-drill').then(() => {
      drillEl.geojson = fc
      drillEl.values = demoValues
      drillEl.loadLevel = async (key) => {
        if (key !== '广东省') return null    // no demo data below other provinces → keep the current level
        const res = await fetch('/demo/guangdong-simplified.json')
        return res.ok ? res.json() : null
      }
      drillEl.addEventListener('oas-region-click', (e) => {
        if (e.detail.level === 1) {
          drillEl.values = { 广州市: 118, 深圳市: 96, 东莞市: 52, 佛山市: 44, 湛江市: 18 }
        }
      })
    })
  }
  // —— Bubble layer demo (oas-map-points): basemap + overlay in the same container ——
  const pointsLayer = document.getElementById('map-points')
  const pointsBase = document.getElementById('map-points-base')
  if (pointsLayer && pointsBase) {
    customElements.whenDefined('oas-map-points').then(() => {
      pointsBase.geojson = fc
      pointsLayer.map = pointsBase
      // value = resident population magnitude (10k people, roughly 2023 levels rounded — original demo data, not precise statistics)
      pointsLayer.points = [
        { lon: 116.41, lat: 39.9, value: 2180, label: '北京' },
        { lon: 121.47, lat: 31.23, value: 2480, label: '上海' },
        { lon: 113.26, lat: 23.13, value: 1870, label: '广州' },
        { lon: 114.06, lat: 22.55, value: 1780, label: '深圳' },
        { lon: 104.07, lat: 30.57, value: 2140, label: '成都' },
        { lon: 114.31, lat: 30.59, value: 1370, label: '武汉' },
        { lon: 108.94, lat: 34.34, value: 1300, label: '西安' },
        { lon: 126.64, lat: 45.75, value: 980, label: '哈尔滨' },
        { lon: 87.62, lat: 43.79, value: 410, label: '乌鲁木齐' },
        { lon: 91.11, lat: 29.65, value: 90, label: '拉萨' },
      ]
    })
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
| `geojson` | Region boundary data: a GeoJSON FeatureCollection (only `type: "FeatureCollection"` with Polygon / MultiPolygon geometry is accepted; boundary data is injected by the host, the component bundles none). JSON attribute channel: the attribute carries the JSON text and property assignment reflects to the attribute (original-reference semantics); invalid JSON / structure warns once in dev and renders the empty placeholder without throwing. Assigning redraws | `GeoFeatureCollection \| null` | — |
| `insets` | Inset window config: `MapInsetConfig[]` (up to 2 windows), each `{ region, position?, width?, label? }` — `region` is a decimal-degree lon/lat rectangle `{ lonMin, latMin, lonMax, latMax }` (min < max, longitude within ±180 / latitude within ±90); `position` is the physical corner inside the map area (`bottom-right` / `bottom-left` / `top-right` / `top-left`, default `bottom-right`); `width` is the window content width in px (default 30% of the main render width, clipped to the main width); `label` is the window header (absent/blank = not rendered). JSON attribute channel: the attribute carries the JSON text and property assignment reflects to the attribute. Each window renders `region` with an independent projection over the same geojson/values (printed-map inset convention); features outside the region are not rendered and the main map draws a dashed indicator; invalid entries are skipped with a one-time dev warning (no repeats within one config frame). Assigning redraws | `MapInsetConfig[] \| null` | — |
| `legend` | Scale legend toggle (on by default): a gradient bar with min/max labels in continuous mode, class swatches with range labels in bins mode; `"false"` hides it | `string` | `true` |
| `locale` | Effective locale for number formatting (own attribute > config-provider > global locale; invalid tags fall back safely without throwing). Drives the grouping / decimal separators of `<title>` and legend numbers; switching the attribute or the global locale at runtime redraws immediately | — | — |
| `projection` | Projection name (default `mercator` = built-in Web Mercator): `import '@oas-ui/ui/data/map/projections'` registers the built-in world projections `equirectangular` (linear) and `natural-earth` (Natural Earth pseudo-cylindrical) for switching by name; an unregistered name warns once in dev and falls back to Mercator; switching the attribute redraws immediately (same data, direct visual comparison). Register custom projections with the sub-path's exported `registerMapProjection` (same-name overwrites) | `string` | `mercator` |
| `region-key` | Region key field: which feature `properties` field to use as the numeric matching key (default `name`; can point to `adcode` or another feature property; features missing it are treated as no-data) | `string` | `name` |
| `values` | Value mapping: `Record<region key, number>` (keys string-match the `region-key` field value; non-finite numbers join as no-data). JSON attribute channel: the attribute carries the JSON text and property assignment reflects to the attribute (original reference kept — composite components use reference identity to detect no-change); an empty object / non-object input renders all regions in the no-data fill without throwing. Assigning redraws | `MapValues \| null` | — |

#### Property (JS property; see each row for attribute reflection)

| Property | Description | Type | Default |
| --- | --- | --- | --- |
| `colors` | Gradient endpoint override: a `[from, to]` pair of non-empty strings, passed verbatim into a CSS `color-mix()` expression (hex / rgb / CSS variables all work — evaluated per current theme); missing / invalid falls back to the token blue gradient (background → primary). Assigning redraws | `[string, string] \| null` | — |
| `geojson` | Region boundary data: a GeoJSON FeatureCollection (only `type: "FeatureCollection"` with Polygon / MultiPolygon geometry is accepted; boundary data is injected by the host, the component bundles none). JSON attribute channel: the attribute carries the JSON text and property assignment reflects to the attribute (original-reference semantics); invalid JSON / structure warns once in dev and renders the empty placeholder without throwing. Assigning redraws | `GeoFeatureCollection \| null` | — |
| `insets` | Inset window config: `MapInsetConfig[]` (up to 2 windows), each `{ region, position?, width?, label? }` — `region` is a decimal-degree lon/lat rectangle `{ lonMin, latMin, lonMax, latMax }` (min < max, longitude within ±180 / latitude within ±90); `position` is the physical corner inside the map area (`bottom-right` / `bottom-left` / `top-right` / `top-left`, default `bottom-right`); `width` is the window content width in px (default 30% of the main render width, clipped to the main width); `label` is the window header (absent/blank = not rendered). JSON attribute channel: the attribute carries the JSON text and property assignment reflects to the attribute. Each window renders `region` with an independent projection over the same geojson/values (printed-map inset convention); features outside the region are not rendered and the main map draws a dashed indicator; invalid entries are skipped with a one-time dev warning (no repeats within one config frame). Assigning redraws | `MapInsetConfig[] \| null` | — |
| `values` | Value mapping: `Record<region key, number>` (keys string-match the `region-key` field value; non-finite numbers join as no-data). JSON attribute channel: the attribute carries the JSON text and property assignment reflects to the attribute (original reference kept — composite components use reference identity to detect no-change); an empty object / non-object input renders all regions in the no-data fill without throwing. Assigning redraws | `MapValues \| null` | — |

#### Methods

| Method | Signature | Description |
| --- | --- | --- |
| `project` | `project(lon: number, lat: number): { x: number; y: number } \| null` | Projects lon/lat (decimal degrees) to svg pixel coordinates for the current rendered frame. The result matches the rendered paths frame-for-frame (follows data swaps / container resizes automatically); returns null when not rendered, on empty-state frames, or for non-finite input. Out-of-range latitudes follow each projection: built-in Mercator clamps to ±85.05° and still returns coordinates (matching rendering); equirectangular / natural-earth and custom raws compute per their own definitions without clamping (beyond ±90° is invalid data); a raw returning null makes project return null for finite input too. Pair with the `oas-map-render` event so overlay layers (bubbles / pins) can reposition in batch |

#### Events

| Event | Description |
| --- | --- |
| `oas-map-render` | Dispatched after every valid rendered frame (bubbles + composed), `detail: { svgWidth, svgHeight, project }` (frame size plus the frame-bound projection, the same reference as the public `project()`); empty-state frames (invalid / degenerate geojson) do not dispatch; bubble / pin overlays listen to reposition via project |
| `oas-region-click` | Dispatched when a region is clicked, `detail: { key, properties, value }` (region key / original feature.properties / value; `value` is null for no-data); when the click lands inside an inset window the detail additionally carries `inset: true` and `insetIndex` (window ordinal, starting at 0); drill-down orchestration is up to the host |

### oas-map-drill

#### Attributes

| Attribute | Description | Type | Default |
| --- | --- | --- | --- |
| `aria-label` | Map description (passed to the inner map's aria-label; falls back to the locale string "Choropleth map") | — | — |
| `bins` | Passed to the inner map: quantization classes (integer 2–12 switches to the quantized scale; missing / invalid = continuous scale) | — | — |
| `legend` | Passed to the inner map: scale legend toggle (on by default; `"false"` hides it) | — | — |
| `locale` | Passed to the inner map: effective locale for number formatting (own attribute > config-provider > global locale; invalid tags fall back safely) | — | — |
| `region-key` | Passed to the inner map: region key field (default `name`; can point to `adcode` or another feature property) | — | — |

#### Property (JS property; see each row for attribute reflection)

| Property | Description | Type | Default |
| --- | --- | --- | --- |
| `colors` | Gradient endpoint override: a `[from, to]` pair of non-empty strings (passed to the inner map). Missing / invalid falls back to the token blue gradient. Assigning redraws | `[string, string] \| null` | — |
| `geojson` | Root-level region boundary data: a GeoJSON FeatureCollection (only Polygon / MultiPolygon geometry is accepted, same normalization as oas-map). Assigning rebuilds the level stack back to the root (drill-down state resets) | `GeoFeatureCollection \| null` | — |
| `loadLevel` | Next-level data source hook (required, host responsibility): `(key, properties) => Promise<FeatureCollection \| null>`; resolve with the next level's FeatureCollection to drill down, null / rejection keeps the current level and warns. When missing, a click warns once and neither drills nor dispatches | `MapLoadLevel \| null` | — |
| `values` | Current-level value mapping: `Record<region key, number>` (forwarded to the inner map and the stack top). Reset to null on drill-down; inject the next level's values via `oas-region-click` (level = new level). Breadcrumb jumps restore the cached level value. An empty object / non-object input renders every region in the neutral no-data fill | `MapValues \| null` | — |

#### Events

| Event | Description |
| --- | --- |
| `oas-region-click` | Dispatched when a region is clicked (the inner map event is captured inside the shadow and re-dispatched once, `detail: { key, properties, value, level }`; level = level index at settlement, 0 = root). On successful drill-down it fires after the level switch (level = new level — inject the next level's values there); on failure / null / rejection the current level is kept and it still dispatches (level = previous level). Breadcrumb jumps do not dispatch (cache restores itself) |

### oas-map-points

#### Attributes

| Attribute | Description | Type | Default |
| --- | --- | --- | --- |
| `aria-label` | Overlay accessible name (explicit host naming; absent by default — the overlay is an auxiliary layer and does not compete with the map for the accessible name) | — | — |

#### Property (JS property; see each row for attribute reflection)

| Property | Description | Type | Default |
| --- | --- | --- | --- |
| `colors` | Gradient endpoint override: a `[from, to]` pair of non-empty strings (same expression family as the map scale). Missing / invalid falls back to the token blue gradient. Assigning redraws | `[string, string] \| null` | — |
| `map` | Target map element: the `<oas-map>` reference placed in the same relative container (property channel). Binds its `oas-map-render` event to reposition bubbles; assigning an already-rendered map positions immediately. Rebinding unbinds the old listener; non-element input warns and clears | `OASMap \| null` | — |
| `points` | Bubble positions: `{ lon, lat, value?, label? }[]` (lon/lat in decimal degrees). value drives the linear 6–18px radius and the color step; no value uses the mid size; label feeds the bubble accessible name and native `title` tooltip. Invalid entries (non-finite lon/lat / non-object) are dropped one by one with a dev warning; non-array input renders empty. Assigning repositions | `MapPoint[] \| null` | `[]` |
