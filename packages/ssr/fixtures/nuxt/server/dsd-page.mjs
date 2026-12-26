/**
 * DSD 页面构造（在独立 worker 线程里执行）。
 *
 * 为什么必须在独立线程：`@oas-ui/ssr` 首次渲染会把 happy-dom 的 `window` / `document` /
 * `HTMLElement` 等安装到 `globalThis`（组件类求值需要）。若与 Nuxt 的 Vue SSR 同进程，
 * 后续 Vue 页面会误判运行在浏览器（实测 `/vue` 在 DSD 请求之后 500：`history is not defined`）。
 * 独立 worker 的 globalThis 隔离，两个渲染栈可共存；worker 常驻 → 模块/标签缓存复用，
 * 同一进程内后续请求为热路径。
 */
import { renderToString } from '@oas-ui/ssr'
import { THEME_CSS } from './theme-css.generated.mjs'

export const REQUEST_LOCALES = ['zh-CN', 'en-US', 'ar']

const LOCALES = {
  'zh-CN': { render: 'zh-CN', dir: 'ltr', label: 'zh-CN' },
  'en-US': { render: 'en', dir: 'ltr', label: 'en-US' },
  ar: { render: 'ar', dir: 'rtl', label: 'ar' },
}

export function resolveRequestLocale(input) {
  return Object.prototype.hasOwnProperty.call(LOCALES, input) ? input : null
}

const TABLE_COLUMNS = JSON.stringify([
  { key: 'name', title: 'Name' },
  { key: 'status', title: 'Status' },
])

const SELECT_OPTIONS = JSON.stringify([
  { label: 'Alpha', value: 'alpha' },
  { label: 'Beta', value: 'beta' },
])

const TOOL_ATTRS = {
  name: 'search_docs',
  summary: 'Search the API reference',
  status: 'success',
  args: '{"query":"oas-ui"}',
  result: '{"hits":3}',
}

// oas-map JSON attribute 声明式通道：geojson/values 均为可序列化 JSON 文本，
// 区域名为中性演示数据（与 locale 无关，逐 locale 请求只换 i18n 文案）
const MAP_GEOJSON = JSON.stringify({
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: { name: '示例区域甲' },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [100, 30],
            [104, 30],
            [104, 34],
            [100, 34],
            [100, 30],
          ],
        ],
      },
    },
    {
      type: 'Feature',
      properties: { name: '示例区域乙' },
      geometry: {
        type: 'MultiPolygon',
        coordinates: [
          [
            [
              [110, 30],
              [114, 30],
              [114, 34],
              [110, 34],
              [110, 30],
            ],
          ],
        ],
      },
    },
  ],
})
const MAP_VALUES = JSON.stringify({ 示例区域甲: 1200, 示例区域乙: 3600 })

// commerce 12 件 + layout 占位 2 件：数据文本用中文中性演示数据（跨 locale 恒定），
// 价格格式化显式锁 locale="zh-CN"（避免 oas-price 回落 <html lang> 导致 SSR 与客户端区域格式不一致）；
// 组件自身 i18n 文案仍由请求级 opts / config-provider 驱动。
const GOODS_ITEMS = JSON.stringify([
  { title: '商品甲', price: 59, originalPrice: 79 },
  { title: '商品乙', price: 39, originalPrice: 49 },
  { title: '商品丙', price: 19, originalPrice: 29 },
  { title: '商品丁', price: 29, originalPrice: 39 },
])
const CART_ITEMS = JSON.stringify([
  { id: 'c1', title: '咖啡豆', price: 68, quantity: 2, selected: true },
  { id: 'c2', title: '滤纸', price: 20, quantity: 1 },
])
const ORDER_TABS = JSON.stringify([
  { key: 'all', label: '全部', count: 3 },
  { key: 'pay', label: '待付款', count: 1 },
])
const CATEGORY_TREE = JSON.stringify([
  {
    key: 'c1',
    label: '数码',
    children: [{ key: 'c1-1', label: '耳机' }],
    items: [{ key: 'g1', label: '降噪耳机' }],
  },
  { key: 'c2', label: '家居' },
])
const ECARD_CARDS = JSON.stringify([
  { id: 'card-a', name: '百元年卡', value: 100, faceValue: '100元', price: '95元' },
  { id: 'card-b', name: '年卡尊享', value: 200, faceValue: '200元' },
])
const LOGISTICS_STEPS = JSON.stringify([
  { title: '派送中', time: '2026-12-24T10:00:00+08:00', state: 'current' },
  { title: '已发货', time: '2026-12-23T20:00:00+08:00', state: 'done' },
  { title: '已下单', time: '2026-12-23T12:00:00+08:00', state: 'done' },
])
const GA_ITEMS = JSON.stringify([
  { key: 'favorite', active: true, badge: 3 },
  { key: 'cart', label: '购物车', badge: 120 },
])
const GA_ACTIONS = JSON.stringify([
  { key: 'add', text: '加入购物车' },
  { key: 'buy', text: '立即购买', primary: true },
])

// 其余 12 件（coupon/filter 关闭态、sku 内嵌形态、time-select 固定日期锚点）：中性演示数据
const COUPON_LIST = JSON.stringify([
  { code: 'c10', amount: 10, threshold: 50, validity: '本月有效' },
  { code: 'c20', amount: 20, validity: '长期有效' },
  { code: 'c30', amount: 30, validity: '已过期', status: 'expired' },
])
const SKU_SPECS = JSON.stringify([
  {
    key: 'color',
    label: '颜色',
    values: [
      { value: 'black', label: '曜石黑' },
      { value: 'white', label: '云朵白' },
    ],
  },
])
const SKU_ROWS = JSON.stringify([
  { id: 's1', specs: { color: 'black' }, price: 199, stock: 10 },
  { id: 's2', specs: { color: 'white' }, price: 209, stock: 5 },
])
const FILTER_SORTS = JSON.stringify([
  { key: 'price', label: '价格', toggled: true },
  { key: 'sales', label: '销量' },
])
const FILTER_GROUPS = JSON.stringify([
  {
    key: 'color',
    label: '颜色',
    options: [
      { value: 'red', label: '红色' },
      { value: 'blue', label: '蓝色' },
    ],
  },
])
const FILTER_CONDITIONS = JSON.stringify({ sort: 'price', order: 'desc', groups: { color: ['red'] } })
const ADDRESS_VALUE = JSON.stringify({
  name: '张三',
  phone: '13800000000',
  regionPath: ['示例省', '示例市', '示例区'],
  detail: '示例路 1 号',
  isDefault: true,
})
const ADDRESS_REGIONS = JSON.stringify([
  { name: '示例省', children: [{ name: '示例市', children: [{ name: '示例区' }] }] },
])
const INVOICE_CONTENTS = JSON.stringify([
  { value: 'goods', label: '商品明细' },
  { value: 'service', label: '服务费用' },
])
const TIME_SLOTS = JSON.stringify([
  { key: 'am', label: '09:00-12:00' },
  { key: 'pm', label: '14:00-18:00', full: true },
  { key: 'night', label: '18:00-21:00', disabled: true },
])
const MATRIX_ROWS = JSON.stringify([
  { key: 'q1', label: '质量' },
  { key: 'q2', label: '物流' },
])
const MATRIX_COLS = JSON.stringify([
  { key: 'good', label: '好' },
  { key: 'mid', label: '中' },
  { key: 'bad', label: '差' },
])
const RANK_OPTIONS = JSON.stringify([
  { key: 'a', label: '选项甲' },
  { key: 'b', label: '选项乙' },
  { key: 'c', label: '选项丙' },
])

/**
 * 显式 locale 直接交给渲染器：`RenderToStringOptions.locale` 已内置官方语言名
 * （含 ar），渲染器按需装载并注册语言包，fixture 不再手工 bootstrap / registerLocale。
 */
function renderOptionsFor(locale) {
  return { locale }
}

const FIXTURE_CSS = `
*, *::before, *::after { box-sizing: border-box; }
body {
  margin: 0;
  min-height: 100vh;
  background: var(--oas-color-bg-hover);
  color: var(--oas-color-text-primary);
  font-family: system-ui, -apple-system, 'Segoe UI', sans-serif;
}
.page { max-width: 1080px; margin: 0 auto; padding: 48px 24px 72px; }
.hero { margin: 0 0 32px; }
.eyebrow {
  margin: 0 0 8px; font-size: 13px; letter-spacing: .14em; text-transform: uppercase;
  color: var(--oas-color-text-secondary);
}
.hero h1 { margin: 0 0 8px; font-size: clamp(28px, 4vw, 44px); line-height: 1.15; }
.lede { margin: 0 0 20px; max-width: 62ch; color: var(--oas-color-text-secondary); }
.locales { display: flex; flex-wrap: wrap; gap: 8px; }
.locales a {
  display: inline-flex; align-items: center; min-height: 32px; padding: 4px 12px;
  border: 1px solid var(--oas-color-border); border-radius: 999px; color: inherit;
  font-size: 13px; text-decoration: none; background: var(--oas-color-bg);
}
.locales a[aria-current='true'] { border-color: var(--oas-color-primary); color: var(--oas-color-primary-text); font-weight: 600; }
.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 20px; }
.case {
  min-width: 0; padding: 20px; border: 1px solid var(--oas-color-border);
  border-radius: 14px; background: var(--oas-color-bg);
}
.case h2 { margin: 0 0 4px; font-size: 15px; }
.case p { margin: 0 0 16px; font-size: 13px; color: var(--oas-color-text-secondary); }
.case .oas-ssr { display: block; }
.tool-hint { font-size: 12px; color: var(--oas-color-text-secondary); }
.vue-link { font-size: 13px; color: var(--oas-color-primary-text); }
`

function escapeHtml(value) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/**
 * 生成完整 DSD 文档。33 个组件分两批并发生成——同一请求内并发调用也必须各自语言正确
 * （locale 是请求局部临时 provider，无全局锁）。
 */
export async function buildDsdDocument({ requestLocale, theme = 'light' }) {
  const config = LOCALES[requestLocale]
  if (!config) throw new Error(`[nuxt-fixture] 未知 locale「${requestLocale}」`)
  const opts = renderOptionsFor(config.render)

  const [
    empty,
    table,
    select,
    tool,
    map,
    price,
    submitBar,
    productCard,
    memberCard,
    safeArea,
    statusBar,
    cart,
    goodsList,
    orderList,
    orderCard,
    category,
    ecard,
    logistics,
    goodsAction,
  ] = await Promise.all([
    renderToString('oas-empty', {}, '', opts),
    renderToString('oas-table', { columns: TABLE_COLUMNS, data: '[]', bordered: 'true' }, '', opts),
    renderToString('oas-select', { options: SELECT_OPTIONS, 'aria-label': 'select' }, '', opts),
    renderToString('oas-tool-call', TOOL_ATTRS, '', opts),
    renderToString('oas-map', { geojson: MAP_GEOJSON, values: MAP_VALUES, bins: '3', 'region-key': 'name' }, '', opts),
    renderToString('oas-price', { value: '1234.5', original: '1999', currency: 'CNY', locale: 'zh-CN' }, '', opts),
    renderToString(
      'oas-submit-bar',
      { total: '256', 'action-text': '立即结算', tip: '满199元包邮', currency: 'CNY', locale: 'zh-CN' },
      '',
      opts,
    ),
    renderToString(
      'oas-product-card',
      { title: '无线机械键盘', price: '299', currency: 'CNY', locale: 'zh-CN' },
      '',
      opts,
    ),
    renderToString('oas-member-card', { grade: '黄金会员', expire: '2027-12-31' }, '', opts),
    renderToString('oas-safe-area', { position: 'bottom', size: '24' }, '', opts),
    renderToString('oas-status-bar', { height: '44' }, '', opts),
    renderToString('oas-cart', { items: CART_ITEMS, currency: 'CNY', locale: 'zh-CN' }, '', opts),
    renderToString(
      'oas-goods-list',
      { items: GOODS_ITEMS, columns: '2', 'no-more': '', currency: 'CNY', locale: 'zh-CN' },
      '',
      opts,
    ),
    renderToString('oas-order-list', { tabs: ORDER_TABS, active: 'pay', 'no-more': '' }, '<div>订单卡占位</div>', opts),
    renderToString(
      'oas-order-card',
      {
        'order-id': 'ORD-1001',
        status: '已付款',
        items: '[{"title":"保温杯","quantity":2}]',
        payable: '89',
        currency: 'CNY',
        locale: 'zh-CN',
      },
      '',
      opts,
    ),
    renderToString('oas-category', { categories: CATEGORY_TREE, 'active-key': 'c1' }, '', opts),
    renderToString('oas-ecard', { cards: ECARD_CARDS, 'selected-id': 'card-a' }, '', opts),
    renderToString('oas-logistics', { steps: LOGISTICS_STEPS, collapsed: '' }, '', opts),
    renderToString('oas-goods-action', { items: GA_ITEMS, actions: GA_ACTIONS }, '', opts),
  ])

  const [
    coupon,
    sku,
    filter,
    address,
    invoice,
    timeSelect,
    matrix,
    rank,
    chipsInput,
    codeButton,
    searchBar,
    rollingText,
    numberKey,
    pageLoading,
  ] = await Promise.all([
    renderToString(
      'oas-coupon',
      { list: COUPON_LIST, 'trigger-text': '选择优惠券', currency: 'CNY', locale: 'zh-CN' },
      '',
      opts,
    ),
    renderToString(
      'oas-sku',
      {
        layout: 'embedded',
        specs: SKU_SPECS,
        skus: SKU_ROWS,
        value: '{"color":"black"}',
        quantity: '2',
        currency: 'CNY',
        locale: 'zh-CN',
      },
      '',
      opts,
    ),
    renderToString(
      'oas-filter',
      { sorts: FILTER_SORTS, groups: FILTER_GROUPS, conditions: FILTER_CONDITIONS },
      '',
      opts,
    ),
    renderToString('oas-address', { mode: 'edit', value: ADDRESS_VALUE, regions: ADDRESS_REGIONS }, '', opts),
    renderToString(
      'oas-invoice',
      {
        type: 'company',
        title: '示例科技有限公司',
        'tax-id': '91330000TEST12345X',
        content: 'service',
        contents: INVOICE_CONTENTS,
        'save-titles': '[{"id":"t1","title":"示例科技（旧抬头）","taxId":"91330000OLD12345X"}]',
      },
      '',
      opts,
    ),
    renderToString(
      'oas-time-select',
      {
        'start-date': '2027-08-16',
        days: '3',
        mode: 'schedule',
        slots: TIME_SLOTS,
        value: '{"date":"2027-08-16","slot":"am"}',
      },
      '',
      opts,
    ),
    renderToString(
      'oas-matrix',
      {
        rows: MATRIX_ROWS,
        columns: MATRIX_COLS,
        mode: 'radio',
        value: '{"q1":"good","q2":"mid"}',
        label: '满意度调查',
      },
      '',
      opts,
    ),
    renderToString(
      'oas-rank',
      { options: RANK_OPTIONS, value: '["b","a"]', 'min-ranks': '2', label: '偏好排序' },
      '',
      opts,
    ),
    renderToString('oas-chips-input', { value: '["a@example.com","b@example.com"]' }, '', opts),
    renderToString('oas-code-button', { cooldown: '60' }, '', opts),
    renderToString('oas-search-bar', { value: '机械键盘' }, '<span slot="history">键盘</span>', opts),
    renderToString('oas-rolling-text', { value: '123.45', 'prefix-text': '¥', duration: '400' }, '', opts),
    renderToString('oas-number-keyboard', { random: '' }, '', opts),
    renderToString(
      'oas-page-loading',
      {
        open: '',
        portal: 'off',
        text: '数据加载中',
        style: '--oas-page-loading-mask:transparent;pointer-events:none',
      },
      '',
      opts,
    ),
  ])

  const commerceSections = [
    { id: 'price', tag: 'oas-price', html: price },
    { id: 'submit-bar', tag: 'oas-submit-bar', html: submitBar },
    { id: 'product-card', tag: 'oas-product-card', html: productCard },
    { id: 'member-card', tag: 'oas-member-card', html: memberCard },
    { id: 'safe-area', tag: 'oas-safe-area', html: safeArea },
    { id: 'status-bar', tag: 'oas-status-bar', html: statusBar },
    { id: 'cart', tag: 'oas-cart', html: cart },
    { id: 'goods-list', tag: 'oas-goods-list', html: goodsList },
    { id: 'order-list', tag: 'oas-order-list', html: orderList },
    { id: 'order-card', tag: 'oas-order-card', html: orderCard },
    { id: 'category', tag: 'oas-category', html: category },
    { id: 'ecard', tag: 'oas-ecard', html: ecard },
    { id: 'logistics', tag: 'oas-logistics', html: logistics },
    { id: 'goods-action', tag: 'oas-goods-action', html: goodsAction },
    { id: 'coupon', tag: 'oas-coupon', html: coupon },
    { id: 'sku', tag: 'oas-sku', html: sku },
    { id: 'filter', tag: 'oas-filter', html: filter },
    { id: 'address', tag: 'oas-address', html: address },
    { id: 'invoice', tag: 'oas-invoice', html: invoice },
    { id: 'time-select', tag: 'oas-time-select', html: timeSelect },
    { id: 'matrix', tag: 'oas-matrix', html: matrix },
    { id: 'rank', tag: 'oas-rank', html: rank },
    { id: 'chips-input', tag: 'oas-chips-input', html: chipsInput },
    { id: 'code-button', tag: 'oas-code-button', html: codeButton },
    { id: 'search-bar', tag: 'oas-search-bar', html: searchBar },
    { id: 'rolling-text', tag: 'oas-rolling-text', html: rollingText },
    { id: 'number-keyboard', tag: 'oas-number-keyboard', html: numberKey },
    { id: 'page-loading', tag: 'oas-page-loading', html: pageLoading },
  ]
    .map(
      (item) => `<section class="case" data-case="${item.id}">
          <h2>${item.tag}</h2>
          <p>Commerce / layout snapshot rendered on the server via declarative attributes.</p>
          <div class="oas-ssr">${item.html}</div>
        </section>`,
    )
    .join('\n')

  const nav = REQUEST_LOCALES.map((locale) => {
    const current = locale === requestLocale ? ' aria-current="true"' : ''
    return `<a data-nav="${escapeHtml(locale)}" href="/?locale=${encodeURIComponent(locale)}&amp;theme=${theme}"${current}>${escapeHtml(locale)}</a>`
  }).join('')

  return `<!doctype html>
<html lang="${escapeHtml(config.label)}" dir="${config.dir}" data-theme="${theme}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>OAS-UI · Nuxt fixture · ${escapeHtml(config.label)}</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Crect width='16' height='16' rx='4' fill='%230b6cff'/%3E%3C/svg%3E">
<style>${THEME_CSS}</style>
<style>${FIXTURE_CSS}</style>
</head>
<body>
<main class="page" data-locale="${config.render}" data-request-locale="${escapeHtml(requestLocale)}" data-theme="${theme}" dir="${config.dir}">
  <header class="hero">
    <p class="eyebrow">OAS-UI · Nuxt 4 · Nitro SSR</p>
    <h1>Server-rendered Web Components</h1>
    <p class="lede">
      Declarative Shadow DOM straight from the Nitro response stream. No JavaScript is required to read this
      page; the module below only registers the components so the same shadow roots are hydrated in place.
    </p>
    <nav class="locales" aria-label="Locale requests">${nav}</nav>
    <p><a class="vue-link" href="/vue">Vue template page (Nuxt module isCustomElement)</a></p>
  </header>
  <div class="grid-wrap">
    <oas-config-provider locale="${config.render}">
      <div class="grid">
        <section class="case" data-case="empty">
          <h2>oas-empty</h2>
          <p>Default description comes from the request locale.</p>
          <div class="oas-ssr">${empty}</div>
        </section>
        <section class="case" data-case="table">
          <h2>oas-table</h2>
          <p>Empty data set keeps the header and localized empty state.</p>
          <div class="oas-ssr">${table}</div>
        </section>
        <section class="case" data-case="select">
          <h2>oas-select</h2>
          <p>Placeholder text is resolved through the component i18n catalog.</p>
          <div class="oas-ssr">${select}</div>
        </section>
        <section class="case" data-case="tool">
          <h2>oas-tool-call</h2>
          <p>Click the header to expand. Each click dispatches exactly one oas-toggle event.</p>
          <div class="oas-ssr">${tool}</div>
          <p class="tool-hint">Hydrated interaction · one event per click</p>
        </section>
        <section class="case" data-case="map">
          <h2>oas-map</h2>
          <p>
            geojson / values ride the JSON attribute channel: the snapshot renders regions, numeric titles and the
            bins legend with no JavaScript.
          </p>
          <div class="oas-ssr">${map}</div>
        </section>
        ${commerceSections}
      </div>
    </oas-config-provider>
  </div>
</main>
<script type="module" src="/vendor/oas-client.js"></script>
</body>
</html>`
}
