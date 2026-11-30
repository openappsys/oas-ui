---
description: "Copy-ready composition patterns: each recipe shows how multiple components form a real business shape."
---

# Scenarios

Copy-ready composition patterns: each recipe shows how multiple components form a real business shape.

## Recipe Index

<!-- markdownlint-disable MD051 -->
<!-- MD051 uses github-slugger, which diverges from VitePress slugs on headings with parentheses / plus signs / colons; anchor truth is validated against dist by pnpm check:md-anchors (zero dead links on this page) -->
- [Spreadsheet-style Record Editing Form](#spreadsheet-style-record-editing-form) — browse the table → edit in a form → validated write-back
- [Desktop Address Form](#desktop-address-form) — form + cascader + input assembled by hand; two-level and three-level+email variants
- [Country Select (with Flags)](#country-select-with-flags) — searchable + groups + filterMethod multi-channel matching
- [Kanban-driven Task Flow](#kanban-driven-task-flow) — drag in the kanban → status write-back
- [Gallery View (Cards Grouped by Field)](#gallery-view-cards-grouped-by-field) — grouped cards, no dedicated component
- [Calendar View (Records Laid Out by Date)](#calendar-view-records-laid-out-by-date) — a date-grouped variant of the gallery
- [Multi-project Gantt Tree + Resource Project Priority](#multi-project-gantt-tree-resource-project-priority) — one instance, multiple project roots + levelResources
- [Action Sheet: Mobile Action Menu](#action-sheet-mobile-action-menu) — drawer + list composition, no new component
- [Terminal Panel: Dark Log + Command Line](#terminal-panel-dark-log-command-line) — log + input composition
- [Sparklines in Table Cells](#sparklines-in-table-cells-chart-per-cell-without-a-new-component) — draw inside cells via structural-render
- [AI Conversation: Thinking Fold + Streaming Bubble + Message Actions](#ai-conversation-thinking-fold-streaming-bubble-message-actions) — the full conversation-family pipeline
- [JSON Formatting Comparison: Tree vs Text](#json-formatting-comparison-tree-vs-text) — json-viewer / diff-viewer composition
<!-- markdownlint-enable MD051 -->

## Spreadsheet-style Record Editing Form

**Scenario**: `oas-table` displays structured records with typed columns (badges / progress / dates / checkmarks); clicking a row opens an `oas-form` editing dialog, and validated submissions write back into the table — a complete "browse in table → edit in form" loop.

<DemoBlock title="Click a row to open the editing form (validation + write-back)">
  <oas-table id="recipe-records" row-key="id"
    columns='[{"key":"name","title":"Name","type":"link","width":"150px"},{"key":"cat","title":"Category","type":"select","width":"100px","options":[{"value":"fruit","label":"Fruit","color":"var(--oas-color-success)"},{"value":"digital","label":"Digital","color":"var(--oas-color-primary)"}]},{"key":"stock","title":"Stock","type":"number","width":"80px"},{"key":"listed","title":"Listed","type":"date","width":"110px"},{"key":"on","title":"On Sale","type":"checkbox","width":"60px"}]'
    data='[{"id":1,"name":"https://example.com/apple","cat":"fruit","stock":15230,"listed":"2026-08-12","on":true},{"id":2,"name":"https://example.com/headphone","cat":"digital","stock":860,"listed":"2026-09-01","on":false}]'>
  </oas-table>
  <oas-modal id="recipe-modal" title="Edit Record" style="width: 420px">
    <oas-form id="recipe-form" layout="vertical"></oas-form>
    <div slot="footer">
      <oas-button id="recipe-cancel">Cancel</oas-button>
      <oas-button id="recipe-save" type="primary">Save</oas-button>
    </div>
  </oas-modal>
  <p style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)">
    Last saved: <span id="recipe-log">—</span>
  </p>
</DemoBlock>

**Pattern notes**:

1. **Typed columns own presentation** (declare `type` for badges / dates / checkmarks), the form owns editing — each side uses the most suitable component
2. **Build form fields from the clicked row's data**; validation rules are declared on the **`oas-form`** (shape `{ fieldName: [{ required, pattern, message, ... }] }`, matched by field `name`) — the save button calls `form.submit()`, and on success the form emits `oas-submit` (`detail.values` is the full form value collected by `name`)
3. **Write-back is "read all → patch one row → setAttribute the whole thing"** (the table's uncontrolled data channel, complementary to the inline-editing channel)
4. For quick single-cell edits use `editable` + `editComponent` (see the Table page); for multi-field row editing use this form recipe

## Desktop Address Form

**Scenario**: desktop back-office entry of shipping / office addresses. Such a form couples deeply with the business — which fields (email or not, company name or not), how many region levels (province / city, or province / city / district), how strict the validation — every product differs, and it usually shares layout and submit pipeline with order or customer-record forms. So this ships no composite component: assemble `oas-form` + `oas-cascader` + `oas-input`, and keep both fields and rules in the host.

> The mobile e-commerce address book — editor / list / contact shapes out of the box — is [Address](/en/components/address); that is the mature e-commerce shape, while a desktop form is free assembly. Pick per scenario.

### Variant A: two-level regions (province / city, no email)

<DemoBlock title="Two-level regions: province / city + street address">
  <oas-form
    id="recipe-addr-lite"
    layout="grid"
    gap="var(--oas-space-4)"
    style="width: 100%; max-width: 680px"
    rules='{"name":[{"required":true,"message":"Please enter the recipient"}],"phone":[{"required":true,"message":"Please enter a phone number"}],"region":[{"required":true,"message":"Please choose a region"}],"detail":[{"required":true,"message":"Please enter the street address"}]}'
  >
    <oas-form-item label="Recipient" span="12" required>
      <oas-input name="name" style="width: 100%" placeholder="Recipient name"></oas-input>
    </oas-form-item>
    <oas-form-item label="Phone" span="12" required>
      <oas-input name="phone" style="width: 100%" placeholder="Phone number"></oas-input>
    </oas-form-item>
    <oas-form-item label="Region" span="12" required>
      <oas-cascader name="region" style="width: 100%" placeholder="Province / city" options='[{"label":"Zhejiang","value":"330000","children":[{"label":"Hangzhou","value":"330100"},{"label":"Ningbo","value":"330200"}]},{"label":"Jiangsu","value":"320000","children":[{"label":"Nanjing","value":"320100"},{"label":"Suzhou","value":"320500"}]}]'></oas-cascader>
    </oas-form-item>
    <oas-form-item label="Street address" span="12" required>
      <oas-input name="detail" style="width: 100%" placeholder="Street and number"></oas-input>
    </oas-form-item>
    <oas-form-item span="24">
      <div style="display: flex; align-items: center; gap: var(--oas-space-2); flex-wrap: wrap">
        <oas-button id="recipe-addr-lite-save" type="primary">Save address</oas-button>
        <oas-button id="recipe-addr-lite-reset">Clear</oas-button>
        <span id="recipe-addr-lite-out" role="status" style="font-size: var(--oas-font-size-sm); color: var(--oas-color-text-secondary)">Not submitted</span>
      </div>
    </oas-form-item>
  </oas-form>
</DemoBlock>

### Variant B: three-level regions + email + phone format validation

<DemoBlock title="Three-level regions: province / city / district + email + phone validation">
  <oas-form
    id="recipe-addr-full"
    layout="grid"
    gap="var(--oas-space-4)"
    style="width: 100%; max-width: 680px"
    rules='{"name":[{"required":true,"message":"Please enter the recipient"}],"phone":[{"required":true,"message":"Please enter a phone number"},{"pattern":"^1\\d{10}$","message":"Invalid phone number"}],"email":[{"required":true,"message":"Please enter an email"},{"pattern":"^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$","message":"Invalid email address"}],"region":[{"required":true,"message":"Please choose a region"}],"detail":[{"required":true,"message":"Please enter the street address"}]}'
  >
    <oas-form-item label="Recipient" span="12" required>
      <oas-input name="name" style="width: 100%" placeholder="Recipient name"></oas-input>
    </oas-form-item>
    <oas-form-item label="Phone" span="12" required>
      <oas-input name="phone" style="width: 100%" placeholder="11-digit phone number"></oas-input>
    </oas-form-item>
    <oas-form-item label="Email" span="12" required>
      <oas-input name="email" style="width: 100%" placeholder="name@example.com"></oas-input>
    </oas-form-item>
    <oas-form-item label="Region" span="12" required>
      <oas-cascader name="region" style="width: 100%" placeholder="Province / city / district" options='[{"label":"Zhejiang","value":"330000","children":[{"label":"Hangzhou","value":"330100","children":[{"label":"Xihu","value":"330106"},{"label":"Binjiang","value":"330108"}]},{"label":"Ningbo","value":"330200","children":[{"label":"Haishu","value":"330203"},{"label":"Yinzhou","value":"330212"}]}]},{"label":"Jiangsu","value":"320000","children":[{"label":"Nanjing","value":"320100","children":[{"label":"Xuanwu","value":"320102"},{"label":"Gulou","value":"320106"}]},{"label":"Suzhou","value":"320500","children":[{"label":"Gusu","value":"320505"},{"label":"Wuzhong","value":"320506"}]}]}]'></oas-cascader>
    </oas-form-item>
    <oas-form-item label="Street address" span="24" required>
      <oas-input name="detail" style="width: 100%" placeholder="Street, number, floor and room"></oas-input>
    </oas-form-item>
    <oas-form-item span="24">
      <div style="display: flex; align-items: center; gap: var(--oas-space-2); flex-wrap: wrap">
        <oas-button id="recipe-addr-full-save" type="primary">Save address</oas-button>
        <oas-button id="recipe-addr-full-reset">Clear</oas-button>
        <span id="recipe-addr-full-out" role="status" style="font-size: var(--oas-font-size-sm); color: var(--oas-color-text-secondary)">Not submitted</span>
      </div>
    </oas-form-item>
  </oas-form>
</DemoBlock>

**Pattern notes**:

1. **Region is one field**: a single `oas-cascader` (`name="region"`) instead of three interlocked selects — its `value` is a path of region codes, and the level count comes from the depth of `options` (pass two levels for a two-level dataset); cascading reset, keyboard navigation and search are cascader built-ins
2. **Rules live on the form**: `rules` shape `{ fieldName: [{ required, pattern, message }] }`, keyed by the control's `name`; failed fields render their message in the matching `oas-form-item` error slot and the form dispatches `oas-validate-fail`
3. **Phone / email are hand-written `pattern` rules** (`^1\d{10}$` / `^[^@\s]+@[^@\s]+\.[^@\s]+$`) — the library ships no built-in "email / phone" rule presets today; that is a future candidate, and this page does not invent the API
4. **The two variants differ only in data and rules**: the depth of `options` plus the field set in `rules` (with or without `email`, with or without a `pattern` on `phone`) — one shell trimmed by data and rules, which is exactly why the desktop case is a recipe rather than a component
5. **Cancel path = `form.reset()`** (the "Clear" button): back to field initial values without dispatching `oas-submit`; a controlled host restores its own form state instead

Turning the submitted path back into an address object on the host side (`values.region` is a code path; map it back to names with the same dataset before persisting):

::: details Host side: path → address object (click to expand the code)

```ts
import type { OASForm } from '@oas-ui/ui'

interface RegionNode {
  label: string
  value: string
  children?: RegionNode[]
}

/** Region data is injected by the host: two levels for two-level data, three for three (no built-in divisions) */
const regions: RegionNode[] = [
  { label: 'Zhejiang', value: '330000', children: [{ label: 'Hangzhou', value: '330100' }] },
]

/** code → name: turn the path string submitted by the cascader back into a readable address */
const regionName = new Map<string, string>()
const indexRegion = (nodes: RegionNode[]): void => {
  for (const node of nodes) {
    regionName.set(node.value, node.label)
    if (node.children) indexRegion(node.children)
  }
}
indexRegion(regions)

type SubmitDetail = { values: Record<string, string> }

const addressForm = document.querySelector('#recipe-addr-full') as OASForm | null
addressForm?.addEventListener('oas-submit', (event) => {
  const { values } = (event as CustomEvent<SubmitDetail>).detail
  // The region field's value is a path array of codes, one per level
  const path: string[] = JSON.parse(values.region ?? '[]')
  const nameOf = (code: string): string => regionName.get(code) ?? code
  const [province, city, district] = path.map(nameOf)
  const payload = {
    name: values.name,
    phone: values.phone,
    email: values.email,
    province,
    city,
    district,
    detail: values.detail,
  }
  void fetch('/api/addresses', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
})
```

:::

## Country Select (with Flags)

**Scenario**: a form needs a country/region picker — with flags, searchable by Chinese/English name and ISO code, grouped by continent. `oas-select` already carries the whole interaction via `searchable` + `group` + `filterMethod`; **what's missing is data, not a component** — the country list, flags and localized names are all host-supplied (the same "externalize the data contract" principle as the composite-component admission criteria).

**Variant A: groups + flags + search**. The option `label` inlines an emoji flag (zero assets; on Windows the glyphs are missing and render as two-letter codes — see the notes at the end), `group` clusters by continent, and `searchable` gives you search out of the box (default label-contains matching):

<DemoBlock title="Country select: groups + flags + search (variant A)">
  <div style="width: 100%; max-width: 420px">
    <oas-select id="recipe-country-a" placeholder="Select a country / region" searchable clearable style="width: 100%"></oas-select>
    <p role="status" style="margin: var(--oas-space-2) 0 0; font-size: var(--oas-font-size-sm); color: var(--oas-color-text-secondary)">
      Selected: <span id="recipe-country-a-out">(none)</span>
    </p>
  </div>
</DemoBlock>

**Variant B: custom matching (zh/en/ISO/aliases)**. The default filter only matches against the label; assign a host function to the `filterMethod` property and "zhongguo / china / CN / 中国" all hit the same option:

<DemoBlock title="Country select: filterMethod multi-channel matching (variant B)">
  <div style="width: 100%; max-width: 420px">
    <oas-select id="recipe-country-b" placeholder="Try china / CN / 中国" searchable clearable style="width: 100%"></oas-select>
    <p role="status" style="margin: var(--oas-space-2) 0 0; font-size: var(--oas-font-size-sm); color: var(--oas-color-text-secondary)">
      Selected: <span id="recipe-country-b-out">(none)</span>
    </p>
  </div>
</DemoBlock>

::: details Recipe code (data + filterMethod + wiring)

```ts
import type { OASSelect } from '@oas-ui/ui'

// Data is the host's job: maintain the country list / names / aliases for your
// business (24-country sample here). Flags use emoji regional indicators —
// zero assets (on Windows they render as two-letter codes); for SVG flags,
// self-register them in the icons registry and reference via the option.icon
// field — the component ships no flag assets.
interface Country {
  code: string // ISO 3166-1 alpha-2
  zh: string
  en: string
  flag: string
  group: string
  aliases: string[] // pinyin / common aliases for filterMethod
}
const countries: Country[] = [
  { code: 'CN', zh: '中国', en: 'China', flag: '🇨🇳', group: 'Asia', aliases: ['zhongguo', 'china', 'cn'] },
  { code: 'JP', zh: '日本', en: 'Japan', flag: '🇯🇵', group: 'Asia', aliases: ['riben', 'japan', 'jp'] },
  { code: 'KR', zh: '韩国', en: 'South Korea', flag: '🇰🇷', group: 'Asia', aliases: ['hanguo', 'korea', 'kr'] },
  { code: 'SG', zh: '新加坡', en: 'Singapore', flag: '🇸🇬', group: 'Asia', aliases: ['xinjiapo', 'singapore', 'sg'] },
  { code: 'TH', zh: '泰国', en: 'Thailand', flag: '🇹🇭', group: 'Asia', aliases: ['taiguo', 'thailand', 'th'] },
  { code: 'VN', zh: '越南', en: 'Vietnam', flag: '🇻🇳', group: 'Asia', aliases: ['yuenan', 'vietnam', 'vn'] },
  { code: 'DE', zh: '德国', en: 'Germany', flag: '🇩🇪', group: 'Europe', aliases: ['deguo', 'germany', 'de'] },
  { code: 'FR', zh: '法国', en: 'France', flag: '🇫🇷', group: 'Europe', aliases: ['faguo', 'france', 'fr'] },
  { code: 'GB', zh: '英国', en: 'United Kingdom', flag: '🇬🇧', group: 'Europe', aliases: ['yingguo', 'uk', 'gb', 'britain'] },
  { code: 'IT', zh: '意大利', en: 'Italy', flag: '🇮🇹', group: 'Europe', aliases: ['yidali', 'italy', 'it'] },
  { code: 'ES', zh: '西班牙', en: 'Spain', flag: '🇪🇸', group: 'Europe', aliases: ['xibanya', 'spain', 'es'] },
  { code: 'NL', zh: '荷兰', en: 'Netherlands', flag: '🇳🇱', group: 'Europe', aliases: ['helan', 'netherlands', 'nl', 'holland'] },
  { code: 'CH', zh: '瑞士', en: 'Switzerland', flag: '🇨🇭', group: 'Europe', aliases: ['ruishi', 'switzerland', 'ch'] },
  { code: 'SE', zh: '瑞典', en: 'Sweden', flag: '🇸🇪', group: 'Europe', aliases: ['ruidian', 'sweden', 'se'] },
  { code: 'US', zh: '美国', en: 'United States', flag: '🇺🇸', group: 'North America', aliases: ['meiguo', 'usa', 'us', 'america'] },
  { code: 'CA', zh: '加拿大', en: 'Canada', flag: '🇨🇦', group: 'North America', aliases: ['jianada', 'canada', 'ca'] },
  { code: 'MX', zh: '墨西哥', en: 'Mexico', flag: '🇲🇽', group: 'North America', aliases: ['moxige', 'mexico', 'mx'] },
  { code: 'BR', zh: '巴西', en: 'Brazil', flag: '🇧🇷', group: 'South America', aliases: ['baxi', 'brazil', 'br'] },
  { code: 'AR', zh: '阿根廷', en: 'Argentina', flag: '🇦🇷', group: 'South America', aliases: ['agenting', 'argentina', 'ar'] },
  { code: 'AU', zh: '澳大利亚', en: 'Australia', flag: '🇦🇺', group: 'Oceania', aliases: ['aodaliya', 'australia', 'au'] },
  { code: 'NZ', zh: '新西兰', en: 'New Zealand', flag: '🇳🇿', group: 'Oceania', aliases: ['xinxilan', 'new zealand', 'nz'] },
  { code: 'EG', zh: '埃及', en: 'Egypt', flag: '🇪🇬', group: 'Africa', aliases: ['aiji', 'egypt', 'eg'] },
  { code: 'ZA', zh: '南非', en: 'South Africa', flag: '🇿🇦', group: 'Africa', aliases: ['nanfei', 'south africa', 'za'] },
  { code: 'NG', zh: '尼日利亚', en: 'Nigeria', flag: '🇳🇬', group: 'Africa', aliases: ['niriliya', 'nigeria', 'ng'] },
]

// options: flag inlined in label + localized name (pick zh/en per page locale),
// grouped by continent
const toOptions = (list: Country[], locale: 'zh' | 'en') =>
  list.map((c) => ({ label: `${c.flag} ${locale === 'zh' ? c.zh : c.en}`, value: c.code, group: c.group }))

const selectA = document.getElementById('recipe-country-a') as OASSelect
selectA.setAttribute('options', JSON.stringify(toOptions(countries, 'en')))
selectA.addEventListener('oas-change', (e) => {
  const code = (e as CustomEvent<{ value: string }>).detail.value
  const hit = countries.find((c) => c.code === code)
  document.getElementById('recipe-country-a-out')!.textContent = hit ? `${hit.flag} ${hit.en} (${hit.code})` : '(none)'
})

// Variant B: assign a host function to filterMethod — zh/en/ISO/alias channels
const selectB = document.getElementById('recipe-country-b') as OASSelect
selectB.setAttribute('options', JSON.stringify(toOptions(countries, 'en')))
selectB.filterMethod = (query: string, option: { label: string; value: string }) => {
  const q = query.trim().toLowerCase()
  if (!q) return true
  const hit = countries.find((c) => c.code === option.value)
  if (!hit) return option.label.toLowerCase().includes(q)
  return (
    hit.zh.includes(query.trim()) ||
    hit.en.toLowerCase().includes(q) ||
    hit.code.toLowerCase() === q ||
    hit.aliases.some((a) => a.includes(q))
  )
}
selectB.addEventListener('oas-change', (e) => {
  const code = (e as CustomEvent<{ value: string }>).detail.value
  const hit = countries.find((c) => c.code === code)
  document.getElementById('recipe-country-b-out')!.textContent = hit ? `${hit.flag} ${hit.en} / ${hit.zh}` : '(none)'
})
```

:::

**Pattern notes**:

- **Data stays external**: the country list / names / aliases are host data (localized projects pick the `zh`/`en` field per locale); the component only provides the `searchable` / `group` / `filterMethod` interaction surface.
- **Two flag paths**: emoji regional indicators (zero assets, the default here; rendered as color flags on macOS/iOS/Android/Linux, but **Windows system fonts have no flag glyphs and show a two-letter code** — use SVG flags for a consistent cross-platform look) or SVG flags self-registered in the icons registry and referenced via `option.icon` — the component ships no flag assets.
- **`filterMethod` is the matching extension point**: the default label-contains match is often enough; pinyin / alias / ISO channels are decided by your function, the component never guesses business aliases.

## Kanban-driven Task Flow

`oas-kanban`'s `oas-change` event is the data-change protocol — map `from/to/index` to your backend state transitions:

```ts
const laneField = 'state' // swimlane field (replace with your actual field name)
const kanban = document.querySelector('oas-kanban') as HTMLElement
kanban.addEventListener('oas-change', async (e) => {
  const { id, from, to, index, ids, swimlane } = (e as CustomEvent).detail
  await api.moveCards({
    cardIds: ids ?? [id], // ids is an array on multi-select batch moves
    toColumn: to,
    toIndex: index,
    ...(swimlane ? { [laneField]: swimlane.to } : {}),
  })
})
```

WIP limits are advisory (the `data-over-limit` marker); hard blocking is the host's choice, enforced after the event.

## Gallery View (Cards Grouped by Field)

**Scenario**: the "gallery" form of a spreadsheet — records are shown as rich card stacks grouped by a field value instead of rows. Compose it with `oas-card` + grouping; no dedicated component needed.

<DemoBlock title="Product gallery grouped by category">
  <div id="recipe-gallery" style="display: flex; gap: var(--oas-space-4); align-items: flex-start"></div>
</DemoBlock>

**Pattern notes**: the group key drives columns (`new Set(records.map(r => r.cat))`), and each card is a rich record view (`oas-card` + `oas-tag` status badge). The gallery is essentially "group + cards" — the badge/format semantics stay aligned with the table's `type` column (price/stock/status share one dataset).

## Calendar View (Records Laid Out by Date)

**Scenario**: the "calendar" form — lay records into calendar day cells by a date field. `oas-calendar`'s `oas-cell-render` event is the channel (fired for every day cell; the host appends content).

<DemoBlock title="Release schedule calendar (event dots + hover details)">
  <oas-calendar id="recipe-calendar" value="2026-08-09"></oas-calendar>
</DemoBlock>

**Pattern notes**: `oas-cell-render`'s `detail.element` is the day-cell container — append `.cell-dot` (the built-in dot style) and set `element.title` for hover details; index events by the `date` field — note that `detail.date` is a **Date object** (from parseISODate): format it to an ISO key (`YYYY-MM-DD`) before comparing with your event data (a direct `ev.date === detail.date` comparison always fails on type mismatch). With one shared dataset, table / gallery / calendar become three projections of the same records.

<script setup>
import { onMounted } from 'vue'
import { whenTagDefined } from '../../.vitepress/theme/when-defined'

onMounted(() => {
  // ① Record editing form: row click → build fields → form.submit() → write back on oas-submit
    const table = document.querySelector('#recipe-records')
    const modal = document.querySelector('#recipe-modal')
    const form = document.querySelector('#recipe-form')
    const log = document.querySelector('#recipe-log')
    if (table && modal && form) {
      let editingId = null
      // Validation rules are declared on the form (shape { fieldName: Rule[] }), matched by field name
      form.setAttribute(
        'rules',
        JSON.stringify({
          stock: [
            { required: true, message: 'Stock is required' },
            { pattern: '^\\d+$', message: 'Must be an integer' },
          ],
        }),
      )
      table.addEventListener('oas-row-click', (e) => {
        const row = e.detail.row
        if (!row) return
        editingId = row.id
        form.innerHTML = ''
        const fields = [
          { tag: 'oas-input', name: 'stock', label: 'Stock', value: String(row.stock) },
          { tag: 'oas-select', name: 'cat', label: 'Category', value: row.cat, options: [{ value: 'fruit', label: 'Fruit' }, { value: 'digital', label: 'Digital' }] },
          { tag: 'oas-date-picker', name: 'listed', label: 'Listed Date', value: row.listed },
          { tag: 'oas-switch', name: 'on', label: 'On Sale', checked: !!row.on },
        ]
        for (const f of fields) {
          const field = document.createElement(f.tag)
          field.setAttribute('name', f.name)
          if (f.label) field.setAttribute('label', f.label)
          // input / select / date-picker read the value attribute; switch only observes checked
          if (f.value !== undefined) field.setAttribute('value', f.value)
          if (f.checked) field.setAttribute('checked', '')
          if (f.options) field.setAttribute('options', JSON.stringify(f.options))
          form.appendChild(field)
        }
        modal.setAttribute('visible', '')
      })
      document.querySelector('#recipe-cancel')?.addEventListener('oas-click', () => modal.removeAttribute('visible'))
      document.querySelector('#recipe-save')?.addEventListener('oas-click', () => form.submit())
      // Validation passed → oas-submit (detail.values is the full form value collected by name)
      form.addEventListener('oas-submit', (e) => {
        const v = e.detail.values
        const data = JSON.parse(table.getAttribute('data')).map((r) =>
          r.id === editingId ? { ...r, stock: Number(v.stock), cat: v.cat, listed: v.listed, on: v.on === 'true' } : r,
        )
        table.setAttribute('data', JSON.stringify(data))
        log.textContent = `id=${editingId}: stock ${v.stock} / ${v.cat} / ${v.listed} / ${v.on === 'true' ? 'on sale' : 'off'}`
        modal.removeAttribute('visible')
      })
    }

    // ② Gallery: build a card wall grouped by field
    const gallery = document.querySelector('#recipe-gallery')
    if (gallery) {
      const records = [
        { id: 1, name: 'Red Fuji Apple', cat: 'Fruit', price: 12.8, stock: 15230, on: true },
        { id: 2, name: 'Shine Muscat', cat: 'Fruit', price: 39.9, stock: 7600, on: true },
        { id: 3, name: 'ANC Headphones', cat: 'Digital', price: 899, stock: 860, on: false },
        { id: 4, name: 'Mech Keyboard', cat: 'Digital', price: 459, stock: 2341, on: true },
        { id: 5, name: 'Olive Oil', cat: 'Food', price: 88, stock: 320, on: true },
      ]
      const groups = [...new Set(records.map((r) => r.cat))]
      for (const g of groups) {
        const col = document.createElement('div')
        col.style.cssText = 'display:flex;flex-direction:column;gap:var(--oas-space-2);min-width:180px'
        const head = document.createElement('strong')
        head.textContent = `${g} (${records.filter((r) => r.cat === g).length})`
        head.style.color = 'var(--oas-color-text-secondary)'
        col.appendChild(head)
        for (const r of records.filter((x) => x.cat === g)) {
          const card = document.createElement('oas-card')
          card.setAttribute('title', r.name)
          const body = document.createElement('div')
          body.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:8px'
          const price = document.createElement('span')
          price.textContent = `$${r.price}`
          const tag = document.createElement('oas-tag')
          tag.setAttribute('type', r.on ? 'success' : 'default')
          tag.textContent = r.on ? 'On Sale' : 'Off'
          body.append(price, tag)
          const meta = document.createElement('div')
          meta.style.cssText = 'color:var(--oas-color-text-secondary);font-size:var(--oas-font-size-sm)'
          meta.textContent = `Stock ${r.stock.toLocaleString()}`
          card.append(body, meta)
          col.appendChild(card)
        }
        gallery.appendChild(col)
      }
    }

    // ③ Calendar: lay event dots via oas-cell-render
    const cal = document.querySelector('#recipe-calendar')
    if (cal) {
      const events = [
        { date: '2026-08-12', name: 'Red Fuji Apple' },
        { date: '2026-08-12', name: 'Mech Keyboard' },
        { date: '2026-08-20', name: 'ANC Headphones' },
        { date: '2026-08-27', name: 'Olive Oil' },
      ]
      cal.addEventListener('oas-cell-render', (e) => {
        // detail.date is a Date object (from parseISODate) — format to an ISO key before comparing
        const d = e.detail.date
        const dayKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
        const dayEvents = events.filter((ev) => ev.date === dayKey)
        if (dayEvents.length === 0) return
        // Built-in cell-dot + title hover details — merge same-day events into a single dot (avoids absolute-position overlap)
        const dot = document.createElement('span')
        dot.className = 'cell-dot'
        dot.title = dayEvents.map((ev) => ev.name).join(', ')
        e.detail.element.appendChild(dot)
        e.detail.element.title = dayEvents.map((ev) => ev.name).join(', ')
      })
    }

    // ④ Action Sheet: drawer (bottom + no-mask) + list action items; picking closes the sheet and updates the badge
    const sheet = document.querySelector('#recipe-sheet')
    const sheetOpen = document.querySelector('#recipe-sheet-open')
    const sheetAction = document.querySelector('#recipe-sheet-action')
    if (sheet && sheetOpen && sheetAction) {
      sheetOpen.addEventListener('oas-click', () => sheet.setAttribute('visible', ''))
      const sheetPick = (label) => {
        sheetAction.textContent = label
        sheet.removeAttribute('visible')
      }
      for (const item of sheet.querySelectorAll('oas-list-item[data-action]')) {
        item.addEventListener('oas-click', () => sheetPick(item.getAttribute('data-action')))
      }
      document.querySelector('#recipe-sheet-cancel')?.addEventListener('oas-click', () => sheet.removeAttribute('visible'))
    }

    // ⑤ Terminal panel: dark recipe (token overrides) + command echo (whenDefined guard against pre-upgrade expando shadowing)
    whenTagDefined('oas-log', () => {
      const termLog = document.querySelector('#recipe-term-log')
      const termInput = document.querySelector('#recipe-term-input')
      const termClear = document.querySelector('#recipe-term-clear')
      if (!termLog || !termInput || !termClear) return
      const termLines = ['OAS terminal ready. Type help to list commands.']
      const termLevels = ['']
      const termEcho = (text, level = '') => {
        termLines.push(text)
        termLevels.push(level)
      }
      const termFlush = () => {
        termLog.lines = [...termLines]
        // levels is attribute-only (no property setter); it must go through setAttribute
        termLog.setAttribute('levels', JSON.stringify(termLevels))
      }
      termFlush()
      termInput.addEventListener('oas-enter', (e) => {
        const raw = (e.detail?.value ?? '').trim()
        if (!raw) return
        if (raw === 'clear') {
          termLines.length = 0
          termLevels.length = 0
        } else {
          termEcho(`$ ${raw}`, 'info')
          if (raw === 'help') termEcho('Available commands: help / date / echo <text> / clear', 'success')
          else if (raw === 'date') termEcho(new Date().toLocaleString(), 'success')
          else if (raw.startsWith('echo')) termEcho(raw.slice(4).trim() || '(empty)', '')
          else termEcho(`command not found: ${raw} (type help to list commands)`, 'error')
        }
        termFlush()
        termInput.value = ''
      })
      termClear.addEventListener('oas-click', () => {
        termLines.length = 0
        termLevels.length = 0
        termFlush()
      })
    })

    // ⑥ JSON formatting comparison: two readings of one dataset (tree vs text); the data lives in a single object
    const jsonTree = document.querySelector('#recipe-json-tree')
    const jsonDiff = document.querySelector('#recipe-json-diff')
    const jsonMode = document.querySelector('#recipe-json-mode')
    if (jsonTree && jsonDiff && jsonMode) {
      const recipeJsonData = {
        order: 'SO-2026-1103',
        status: 'shipped',
        items: [
          { sku: 'OAS-CORE-01', name: 'Core runtime', qty: 2, price: 0 },
          { sku: 'OAS-ICN-24', name: 'Icon pack 24px', qty: 1, price: 12 },
        ],
        shipping: { carrier: 'SF', tracking: 'SF3100110024', eta: '2026-11-05' },
        tags: ['priority', 'b2b'],
      }
      const prettyJson = JSON.stringify(recipeJsonData, null, 2)
      const compactJson = JSON.stringify(recipeJsonData)
      const applyJsonMode = (mode) => {
        const pretty = mode !== 'compact'
        jsonTree.setAttribute('text', pretty ? prettyJson : compactJson)
        jsonDiff.setAttribute('old-text', pretty ? compactJson : prettyJson)
        jsonDiff.setAttribute('new-text', pretty ? prettyJson : compactJson)
        jsonDiff.setAttribute('old-label', pretty ? 'Minified source' : 'Formatted')
        jsonDiff.setAttribute('new-label', pretty ? 'Formatted' : 'Minified')
        jsonMode.setAttribute('value', pretty ? 'pretty' : 'compact')
      }
      applyJsonMode('pretty')
      jsonMode.addEventListener('oas-change', (e) => applyJsonMode(e.detail.value))
    }
})

    // 7) Sparklines in table cells: render(row) returns an oas-chart wrapper (columns via property; whenDefined guard = page-wide demo discipline)
    onMounted(() => {
    const sparkTable = document.querySelector('#recipe-sparkline')
    if (sparkTable) {
      const sparkSeries = [
        { name: 'Web', values: [12, 18, 15, 24, 30, 28, 36] },
        { name: 'App', values: [8, 9, 14, 12, 19, 22, 27] },
        { name: 'Mini', values: [22, 19, 24, 21, 18, 25, 23] },
      ]
      void customElements.whenDefined('oas-table').then(() => {
        sparkTable.columns = [
          { key: 'name', title: 'Channel', width: 90 },
          {
            key: 'trend',
            title: 'Last 7 days',
            width: 180,
            render: (row) => {
              const wrap = document.createElement('div')
              wrap.style.cssText = 'width: 150px; height: 32px'
              const chart = document.createElement('oas-chart')
              chart.setAttribute('type', 'area')
              chart.style.cssText = 'width: 100%; height: 100%; display: block'
              chart.setAttribute('aria-label', row.name + ' 7-day trend')
              // oas-chart data/options are attribute JSON channels too (no same-name property setters)
              chart.setAttribute(
                'data',
                JSON.stringify({
                  labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
                  series: [{ name: row.name || '', data: row.trend || [] }],
                }),
              )
              chart.setAttribute('options', JSON.stringify({ showLegend: false }))
              wrap.appendChild(chart)
              return wrap
            },
          },
          { key: 'total', title: 'Weekly', width: 80, align: 'end' },
        ]
        sparkTable.setAttribute(
          'data',
          JSON.stringify(
            sparkSeries.map((s) => ({
              name: s.name,
              trend: s.values,
              total: s.values.reduce((a, b) => a + b, 0),
            })),
          ),
        )
      })
    }
    })

onMounted(() => {
    // 8) AI reply trio: folded thinking + streaming bubble + action row
    const aiRun = document.querySelector('#recipe-ai-run')
    const aiAnswer = document.querySelector('#recipe-ai-answer')
    const aiStatus = document.querySelector('#recipe-ai-status')
    const aiThinking = document.querySelector('#recipe-ai-thinking')
    const AI_TEXT = "Sorted yesterday's 12 orders by amount, descending: top ¥8,420 (order A-1007), lowest ¥36 (A-1018). Total ¥23,904. Export a CSV?"
    if (aiRun && aiAnswer && aiStatus) {
      let timer = null
      aiRun.addEventListener('click', () => {
        if (timer) return // re-entry guard: clicks during streaming are no-ops
        aiRun.setAttribute('loading', '')
        aiAnswer.textContent = ''
        aiStatus.textContent = 'Thinking…'
        // Thinking phase: expand the fold so the reader sees the chain (a real product drives this from model-side events)
        if (aiThinking) aiThinking.setAttribute('active', 't')
        setTimeout(() => {
          aiStatus.textContent = 'Streaming…'
          let i = 0
          timer = setInterval(() => {
            i += 3
            aiAnswer.textContent = AI_TEXT.slice(0, i)
            if (i >= AI_TEXT.length) {
              clearInterval(timer)
              timer = null
              aiRun.removeAttribute('loading')
              aiStatus.textContent = 'Done (scroll following handled by auto-scroll)'
            }
          }, 40)
        }, 700)
      })
      document
        .querySelector('#recipe-ai oas-message-actions')
        ?.addEventListener('oas-action', (e) => {
          const d = e.detail
          aiStatus.textContent = `Action "${d.key}" (message-id: ${d.messageId}) — host implements the business`
        })
    }
})

onMounted(() => {
  // 9) Desktop address form recipe: fields collected by oas-form, region via cascader path,
  //    and the submitted path turned back into a readable address
  const regionLabels = {
    '330000': 'Zhejiang',
    '330100': 'Hangzhou',
    '330200': 'Ningbo',
    '330106': 'Xihu',
    '330108': 'Binjiang',
    '330203': 'Haishu',
    '330212': 'Yinzhou',
    '320000': 'Jiangsu',
    '320100': 'Nanjing',
    '320500': 'Suzhou',
    '320102': 'Xuanwu',
    '320106': 'Gulou',
    '320505': 'Gusu',
    '320506': 'Wuzhong',
  }
  const regionText = (path) => path.map((code) => regionLabels[code] ?? code).join(' / ')
  for (const variant of ['lite', 'full']) {
    const form = document.getElementById(`recipe-addr-${variant}`)
    const out = document.getElementById(`recipe-addr-${variant}-out`)
    if (!form || !out) continue
    // oas-submit only fires once validation passes (detail.values is the full form value by name)
    form.addEventListener('oas-submit', (e) => {
      const values = e.detail.values
      const path = JSON.parse(values.region || '[]')
      const email = values.email ? ` / ${values.email}` : ''
      out.textContent = `Submitted: ${regionText(path)} · ${values.detail} (${values.name} / ${values.phone}${email})`
    })
    form.addEventListener('oas-validate-fail', (e) => {
      out.textContent = `Validation failed: ${Object.keys(e.detail.errors).join(' / ')}`
    })
    document
      .getElementById(`recipe-addr-${variant}-save`)
      ?.addEventListener('oas-click', () => form.submit())
    document
      .getElementById(`recipe-addr-${variant}-reset`)
      ?.addEventListener('oas-click', () => form.reset())
  }

  // ⑩ Country select recipe: options assembled from host data (emoji flag inlined in label);
  // variant B wires filterMethod for zh/en/ISO/alias matching
  const countries = [
    { code: 'CN', zh: '中国', en: 'China', flag: '🇨🇳', group: 'Asia', aliases: ['zhongguo', 'china', 'cn'] },
    { code: 'JP', zh: '日本', en: 'Japan', flag: '🇯🇵', group: 'Asia', aliases: ['riben', 'japan', 'jp'] },
    { code: 'KR', zh: '韩国', en: 'South Korea', flag: '🇰🇷', group: 'Asia', aliases: ['hanguo', 'korea', 'kr'] },
    { code: 'SG', zh: '新加坡', en: 'Singapore', flag: '🇸🇬', group: 'Asia', aliases: ['xinjiapo', 'singapore', 'sg'] },
    { code: 'TH', zh: '泰国', en: 'Thailand', flag: '🇹🇭', group: 'Asia', aliases: ['taiguo', 'thailand', 'th'] },
    { code: 'VN', zh: '越南', en: 'Vietnam', flag: '🇻🇳', group: 'Asia', aliases: ['yuenan', 'vietnam', 'vn'] },
    { code: 'DE', zh: '德国', en: 'Germany', flag: '🇩🇪', group: 'Europe', aliases: ['deguo', 'germany', 'de'] },
    { code: 'FR', zh: '法国', en: 'France', flag: '🇫🇷', group: 'Europe', aliases: ['faguo', 'france', 'fr'] },
    { code: 'GB', zh: '英国', en: 'United Kingdom', flag: '🇬🇧', group: 'Europe', aliases: ['yingguo', 'uk', 'gb', 'britain'] },
    { code: 'IT', zh: '意大利', en: 'Italy', flag: '🇮🇹', group: 'Europe', aliases: ['yidali', 'italy', 'it'] },
    { code: 'ES', zh: '西班牙', en: 'Spain', flag: '🇪🇸', group: 'Europe', aliases: ['xibanya', 'spain', 'es'] },
    { code: 'NL', zh: '荷兰', en: 'Netherlands', flag: '🇳🇱', group: 'Europe', aliases: ['helan', 'netherlands', 'nl', 'holland'] },
    { code: 'CH', zh: '瑞士', en: 'Switzerland', flag: '🇨🇭', group: 'Europe', aliases: ['ruishi', 'switzerland', 'ch'] },
    { code: 'SE', zh: '瑞典', en: 'Sweden', flag: '🇸🇪', group: 'Europe', aliases: ['ruidian', 'sweden', 'se'] },
    { code: 'US', zh: '美国', en: 'United States', flag: '🇺🇸', group: 'North America', aliases: ['meiguo', 'usa', 'us', 'america'] },
    { code: 'CA', zh: '加拿大', en: 'Canada', flag: '🇨🇦', group: 'North America', aliases: ['jianada', 'canada', 'ca'] },
    { code: 'MX', zh: '墨西哥', en: 'Mexico', flag: '🇲🇽', group: 'North America', aliases: ['moxige', 'mexico', 'mx'] },
    { code: 'BR', zh: '巴西', en: 'Brazil', flag: '🇧🇷', group: 'South America', aliases: ['baxi', 'brazil', 'br'] },
    { code: 'AR', zh: '阿根廷', en: 'Argentina', flag: '🇦🇷', group: 'South America', aliases: ['agenting', 'argentina', 'ar'] },
    { code: 'AU', zh: '澳大利亚', en: 'Australia', flag: '🇦🇺', group: 'Oceania', aliases: ['aodaliya', 'australia', 'au'] },
    { code: 'NZ', zh: '新西兰', en: 'New Zealand', flag: '🇳🇿', group: 'Oceania', aliases: ['xinxilan', 'new zealand', 'nz'] },
    { code: 'EG', zh: '埃及', en: 'Egypt', flag: '🇪🇬', group: 'Africa', aliases: ['aiji', 'egypt', 'eg'] },
    { code: 'ZA', zh: '南非', en: 'South Africa', flag: '🇿🇦', group: 'Africa', aliases: ['nanfei', 'south africa', 'za'] },
    { code: 'NG', zh: '尼日利亚', en: 'Nigeria', flag: '🇳🇬', group: 'Africa', aliases: ['niriliya', 'nigeria', 'ng'] },
  ]
  const toOptions = (list, locale) =>
    list.map((c) => ({ label: `${c.flag} ${locale === 'zh' ? c.zh : c.en}`, value: c.code, group: c.group }))
  onUpgraded(document.getElementById('recipe-country-a'), () => {
    const sel = document.getElementById('recipe-country-a')
    sel.setAttribute('options', JSON.stringify(toOptions(countries, 'en')))
    sel.addEventListener('oas-change', (e) => {
      const code = e.detail?.value
      const hit = countries.find((c) => c.code === code)
      const out = document.getElementById('recipe-country-a-out')
      if (out) out.textContent = hit ? `${hit.flag} ${hit.en} (${hit.code})` : '(none)'
    })
  })
  onUpgraded(document.getElementById('recipe-country-b'), () => {
    const sel = document.getElementById('recipe-country-b')
    sel.setAttribute('options', JSON.stringify(toOptions(countries, 'en')))
    sel.filterMethod = (query, option) => {
      const q = query.trim().toLowerCase()
      if (!q) return true
      const hit = countries.find((c) => c.code === option.value)
      if (!hit) return option.label.toLowerCase().includes(q)
      return (
        hit.zh.includes(query.trim()) ||
        hit.en.toLowerCase().includes(q) ||
        hit.code.toLowerCase() === q ||
        hit.aliases.some((a) => a.includes(q))
      )
    }
    sel.addEventListener('oas-change', (e) => {
      const code = e.detail?.value
      const hit = countries.find((c) => c.code === code)
      const out = document.getElementById('recipe-country-b-out')
      if (out) out.textContent = hit ? `${hit.flag} ${hit.en} / ${hit.zh}` : '(none)'
    })
  })
})

</script>

## Multi-project Gantt tree + resource project priority

Do not add a second gantt instance: create one root summary task per project (`type:"summary"`) and put project tasks under it via `children`/`parent`. Project roots, task bars, dependencies and virtualization share one tree. On the resource side, use task `project` plus `levelResources({ projectOrder })` to carry project priority into leveling.

```ts
import { levelResources } from '@oas-ui/ui'

const tasks = [
  { id: `p-a`, name: `Project A`, type: `summary`, start: `2026-03-02`, end: `2026-03-13`, children: [
    { id: `a1`, name: `A design`, start: `2026-03-02`, end: `2026-03-06`, project: `A` },
  ]},
]
const leveled = levelResources(resources, resourceTasks, { projectOrder: [`A`, `B`] })
```

- Project roots only group/aggregate; dependencies live on leaf tasks and may cross projects.
- Resource leveling sorts by `projectOrder`; later projects yield first and gantt project-root dates are not rewritten.

## Action Sheet: Mobile Action Menu

**Scenario**: the mobile "more actions" menu — a set of actions sliding up from the bottom, destructive ones highlighted red, and a cancel button in its own group. Compose it from `oas-drawer` (`placement="bottom"` + `no-mask`) holding `oas-list` action items; no dedicated "action panel" component needed: slide-in animation, outside-click/Esc close and scroll lock are drawer built-ins (`no-mask` is the non-modal form and ships no focus trap), while focusability, Enter/Space activation and `oas-click` reporting are list built-ins.

<DemoBlock title="Open the Action Sheet (clicking an item gives feedback; outside click / Esc / cancel all close it)">
  <div style="width: 100%; display: flex; flex-wrap: wrap; align-items: center; gap: var(--oas-space-3)">
    <oas-button id="recipe-sheet-open" type="primary">Open Action Sheet</oas-button>
    <p role="status" style="margin: 0; font-size: var(--oas-font-size-sm); color: var(--oas-color-text-secondary)">
      Last action: <oas-tag id="recipe-sheet-action" type="default">None</oas-tag>
    </p>
  </div>
  <oas-drawer id="recipe-sheet" class="recipe-sheet" placement="bottom" no-mask no-header no-footer height="256" label="Action options">
    <div style="display: flex; flex-direction: column; gap: var(--oas-space-2)">
      <oas-list split size="lg">
        <oas-list-item clickable data-action="Take photo"><span slot="title">Take photo</span></oas-list-item>
        <oas-list-item clickable data-action="Choose from library"><span slot="title">Choose from library</span></oas-list-item>
        <oas-list-item clickable data-action="Delete"><span slot="title" style="color: var(--oas-color-danger)">Delete</span></oas-list-item>
      </oas-list>
      <oas-list split size="lg">
        <oas-list-item clickable id="recipe-sheet-cancel"><span slot="title">Cancel</span></oas-list-item>
      </oas-list>
    </div>
  </oas-drawer>
</DemoBlock>

**Pattern notes**:

1. `no-mask` renders no overlay but keeps the "click outside to close" cancel semantics; Esc close is a drawer built-in (so is scroll lock — `no-mask` is a non-modal drawer, no focus trap) — distinguish close sources via `oas-close`'s `detail.source` (`esc` / `mask`)
2. **A destructive item is not a component prop** — list items have no danger channel; drop `var(--oas-color-danger)` on the `slot="title"` span and the semantic color is yours. That flexibility is exactly what composition buys
3. Cancel sits in its own group (visual separation + semantic separation); after a pick the host closes the drawer and updates the feedback badge (a `role="status"` line, perceivable to screen readers). A `no-header` + `no-mask` drawer has no visible title, so `label="Action options"` supplies the `aria-label` accessible name (otherwise screen readers only announce "dialog")
4. The rounded top corners come from a page-level `::part(panel)` override (see the styles at the bottom of this page) — the drawer panel ships without border radius; that "last mile" belongs to the recipe. A vertical drawer needs an explicit height (`height` accepts concrete lengths only; default 320px)

## Terminal Panel: Dark Log + Command Line

**Scenario**: a deploy / build console — dark background, monospace, a numbered output stream, status + clear on top, command line at the bottom. Assembled entirely from existing components: `oas-log` (line numbers, semantic levels, empty state) + `oas-tag` (status) + `oas-button` (clear) + `oas-input` (Enter emits `oas-enter`). The dark theme comes from **container-level token overrides**: override a set of color tokens on a recipe container, CSS custom properties pierce the shadow DOM, and every component in the subtree reskins itself — a terminal palette is a scenario-fixed color (it does not flip with the light/dark theme), which is exactly the division of labor between "recipe" and "component".

<DemoBlock title="Terminal simulation (help / date / echo text / clear)">
  <div class="recipe-term">
    <div class="recipe-term__bar">
      <oas-tag id="recipe-term-status" type="success">Running</oas-tag>
      <span class="recipe-term__title">deploy@oas-ui:~/app</span>
      <oas-button id="recipe-term-clear" size="small">Clear</oas-button>
    </div>
    <oas-log id="recipe-term-log" line-number style="height: 220px; width: 100%"></oas-log>
    <oas-input id="recipe-term-input" placeholder="Type a command and press Enter (help / date / echo text / clear)" style="width: 100%"></oas-input>
  </div>
</DemoBlock>

**Pattern notes**:

1. The token overrides live only on the `.recipe-term` container — nothing else on the page is affected; the override set covers exactly the variables the subtree components actually reference (bg / bg-hover / text / border, plus the semantic `-text` set referenced by log rows and the tag badge — semantic rows on a black background need dark-background safe shades, otherwise they inherit the site theme's light-theme dark shades and become unreadable)
2. Output lines and their semantics live in two parallel arrays (`lines` / `levels`, index-aligned): command echo at `info`, success output at `success`, unknown commands at `error` — the log maps levels to semantic tokens (colors adjust automatically in dark mode)
3. Clearing has two equivalent paths (toolbar button / the `clear` command), both via the data channel `lines = []` — once empty, the log's built-in empty state appears
4. Empty commands are ignored outright (no blank lines); clearing the input after submit goes through the controlled `value` channel (no event emitted)

## Sparklines in Table Cells: Chart-per-Cell Without a New Component

**Scenario**: dashboard "trend" columns — one mini chart per row reads far better than a column of numbers. **No new component needed**: the table column render channel (`render` function field on `columns`, JS property path) + `oas-chart` (`type="area"`, legend off) is the entire material. A chart is a declarative tag; drop it into the cell template and the composition is done.

<DemoBlock title="Trend column = oas-chart sparkline (column render channel composition)">
  <oas-table id="recipe-sparkline" aria-label="Weekly trend by channel"></oas-table>
</DemoBlock>

**Pattern notes**:

1. `columns` with function fields (`render`) **must be assigned via JS property** (attributes only take JSON; function fields cannot be serialized); the signature is `render(row)` (the row object) — return a string for text, **return a Node/element to mount rich content** (the chart wrapper in this recipe relies on it); the `data` body itself goes through the `data` attribute JSON channel (no `data` property setter) — the two channels are separate
2. **Assignment must happen after `customElements.whenDefined('oas-table')`** (the component registers late via the theme's dynamic import; assigning before upgrade becomes a swallowed expando) — the same discipline every demo on this page already follows
3. Sparkline trio: a sizing wrapper div (150x32 level) + `showLegend:false` to hide the legend + `type="area"` solid translucent fill (enable `gradient` for more depth); the chart fills the wrapper at `width/height:100%`, colors default to the token family with dark-mode variants (customize via `options.colors`)
4. Don't push big/high-frequency datasets through the full `data` attribute reflection (serialization costs) — feed the current page slice; use `windowed` mode for server-side slicing (see the component page "server row window")

## AI Conversation: Thinking Fold, Streaming Bubble, Message Actions

**Scenario**: the standard three-part AI assistant reply — a collapsed thinking block (reader opens the reasoning chain on demand), streaming body text, and a trailing action row (copy / retry / regenerate). **No new component needed**: `oas-collapse` folds the thinking, `oas-bubble` holds the body, `oas-message-actions` hosts the actions — the same structure as mainstream AI products.

<DemoBlock title="AI reply trio: folded thinking + streaming body + action row">
  <div style="width: 100%; max-width: 520px; display: flex; flex-direction: column; gap: var(--oas-space-3)">
    <oas-message-scroller id="recipe-ai" style="height: 320px" default-position="end" auto-scroll>
      <oas-message-row align="end">
        <oas-avatar slot="avatar" size="32">Me</oas-avatar>
        <oas-bubble variant="secondary">Sort yesterday's orders by amount</oas-bubble>
      </oas-message-row>
      <oas-message-row>
        <oas-avatar slot="avatar" size="32">AI</oas-avatar>
        <span slot="header">Assistant · 10:03</span>
        <oas-collapse id="recipe-ai-thinking" style="font-size: var(--oas-font-size-sm)">
          <oas-collapse-item name="t" header="Thinking (2 steps)">
            <ol style="margin: 0; padding-inline-start: var(--oas-space-5); color: var(--oas-color-text-secondary)">
              <li>Resolve "yesterday" → 2026-11-07 (host timezone)</li>
              <li>Locate order data and confirm the amount field unit</li>
            </ol>
          </oas-collapse-item>
        </oas-collapse>
        <oas-bubble id="recipe-ai-answer">(Press "Run streaming answer")</oas-bubble>
        <oas-message-actions slot="footer" message-id="m-1" actions='[{"key":"copy","label":"Copy"},{"key":"retry","label":"Retry"},{"key":"regenerate","label":"Regenerate"}]'></oas-message-actions>
      </oas-message-row>
    </oas-message-scroller>
    <div style="display: flex; gap: var(--oas-space-2); align-items: center">
      <oas-button id="recipe-ai-run" size="small" type="primary">Run streaming answer</oas-button>
      <span id="recipe-ai-status" role="status" style="font-size: var(--oas-font-size-sm); color: var(--oas-color-text-secondary)">Idle</span>
    </div>
  </div>
</DemoBlock>

**Pattern notes**:

1. **Thinking block = folded into the message row's default slot**: `oas-message-row`'s default slot is a free content container (not just bubbles) — `oas-collapse` folds the reasoning chain; write the step count / duration in the header and let the reader expand on demand (start collapsed; the host owns final expand state)
2. **Streaming = update text in place, never append nodes**: update the `oas-bubble` text (`textContent`) token by token; `message-scroller`'s `auto-scroll` only follows a reader who is near the bottom — it never yanks the viewport away from a reader who scrolled up (the existing IM/AI discipline); **do not appendChild per token** (DOM explosion + scroll jitter)
3. **Action row = `oas-message-actions` in the footer slot**: declare `actions` as key/label pairs; clicks dispatch `oas-action` (detail carries message-id + key) — copy goes through `navigator.clipboard` (the host writes it in the event handler); retry/regenerate is host business, the component ships no semantics

## JSON Formatting Comparison: Tree vs Text

**Scenario**: when debugging API data, the same dataset supports two readings — the **tree reading** shows structure (expand, search, copy subtrees), the **text reading** shows bytes (what the source looks like, what formatting changed). Left `oas-json-viewer` (tree), right `oas-diff-viewer` (minified source ↔ formatted text). Keep the data as one object; both forms are projections of `JSON.stringify` — never maintain two copies of the text.

<DemoBlock title="Two readings of one dataset (switch between formatted / compact views)">
  <div style="width: 100%; display: flex; flex-direction: column; gap: var(--oas-space-3)">
    <oas-segmented
      id="recipe-json-mode"
      options='[{"label":"Formatted view","value":"pretty"},{"label":"Compact view","value":"compact"}]'
      value="pretty"
      aria-label="Switch JSON view"
    ></oas-segmented>
    <div class="recipe-json-panes">
      <div class="recipe-json-pane">
        <p>Tree reading (structure)</p>
        <oas-json-viewer id="recipe-json-tree" height="320" default-expand-depth="2" aria-label="Order data JSON tree"></oas-json-viewer>
      </div>
      <div class="recipe-json-pane">
        <p>Text reading (bytes)</p>
        <oas-diff-viewer id="recipe-json-diff" mode="split" wrap height="320" old-label="Minified source" new-label="Formatted"></oas-diff-viewer>
      </div>
    </div>
  </div>
</DemoBlock>

**Pattern notes**:

1. The segmented control switches between two views: **Formatted** shows the "compact → formatted" diff (what formatting added); **Compact** flips the direction (formatted → compact, what minification removed)
2. The tree panel's `text` switches with the view too (fed the minified or the formatted string) — the tree renders identically in both views, directly demonstrating that the structural reading is whitespace-insensitive
3. The diff panel uses `mode="split"` (degrades to unified on narrow containers, built-in responsive behavior) + `wrap` for readable long lines; `old-label` / `new-label` make the columns' semantics explicit
4. The tree panel's companion tools are ready when needed: search box (toolbar built-in), `expandAll()` / `collapseAll()`, `copyJson()` for subtree copy

<style>
/* —— Action Sheet: rounded top corners (the drawer panel ships without radius; the recipe adds it at page level) —— */
.recipe-sheet::part(panel) {
  border-radius: var(--oas-radius-lg) var(--oas-radius-lg) 0 0;
}

/* —— Terminal panel: dark recipe (container-level token overrides pierce the shadow; the palette is scenario-fixed and does not flip with the theme) —— */
.recipe-term {
  --oas-color-bg: #0b0f14;
  --oas-color-bg-hover: #141a22;
  --oas-color-text-primary: #d6dee8;
  --oas-color-text-secondary: #b0bdd0;
  --oas-color-text-disabled: #5d6b7d;
  --oas-color-border: #263140;
  --oas-color-border-strong: #3a465a;
  /* Semantic -text colors referenced by log rows and the tag badge: without overrides they
     inherit the light-theme dark shades from the site theme (e.g. success-text #11813a),
     which scores ~26 on a black background — override with dark-background safe shades
     (68~73 on black, verified offline with the same formula as packages/theme/oklab.ts). */
  --oas-color-success-text: #4ade80;
  --oas-color-warning-text: #fbbf24;
  --oas-color-danger-text: #fbb2b2;
  --oas-color-info-text: #23d3ef;
  display: flex;
  flex-direction: column;
  gap: var(--oas-space-2);
  width: 100%;
  padding: var(--oas-space-3);
  background: var(--oas-color-bg);
  border: 1px solid var(--oas-color-border);
  border-radius: var(--oas-radius-lg);
  font-family: ui-monospace, SFMono-Regular, Consolas, 'Liberation Mono', Menlo, monospace;
}
.recipe-term__bar {
  display: flex;
  align-items: center;
  gap: var(--oas-space-3);
}
.recipe-term__title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--oas-font-size-sm);
  color: var(--oas-color-text-secondary);
}

/* —— JSON comparison: two-pane split (stacks on narrow screens) —— */
.recipe-json-panes {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--oas-space-3);
  min-width: 0;
}
.recipe-json-pane {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--oas-space-2);
}
.recipe-json-pane > p {
  margin: 0;
  font-size: var(--oas-font-size-sm);
  color: var(--oas-color-text-secondary);
}
@media (max-width: 720px) {
  .recipe-json-panes {
    grid-template-columns: 1fr;
  }
}
</style>
