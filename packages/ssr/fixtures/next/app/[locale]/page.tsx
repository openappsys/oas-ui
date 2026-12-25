import { notFound } from 'next/navigation'
import { renderOptionsFor, resolveRequestLocale } from '../../lib/locale'
import { loadSsr } from '../../lib/ssr-runtime'

// 每个请求都真实执行 renderToString：禁止构建期静态化/请求缓存（locale 是请求局部状态）。
export const dynamic = 'force-dynamic'

const TABLE_COLUMNS = String(
  JSON.stringify([
    { key: 'name', title: 'Name' },
    { key: 'status', title: 'Status' },
  ]),
)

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
// 价格格式化显式锁 locale="zh-CN"（oas-price 未传 locale 时回落 <html lang>，显式属性保证
// 与 SSR 快照同源同格式）；组件自身 i18n 文案仍由请求级 opts / config-provider 驱动。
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

interface PageProps {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ theme?: string }>
}

export async function generateMetadata({ params }: Pick<PageProps, 'params'>) {
  const { locale } = await params
  return { title: `OAS-UI · Next.js · ${locale}` }
}

/**
 * DSD 快照经 `dangerouslySetInnerHTML` 进 RSC 输出流：浏览器 HTML 解析器在首屏解析时
 * 附加 shadow root（禁 JS 可见）；客户端注册后按快照指纹水合，不重建 shadow root。
 */
function Dsd({ html }: { html: string }) {
  return <div className="oas-ssr" dangerouslySetInnerHTML={{ __html: html }} />
}

export default async function LocalePage({ params, searchParams }: PageProps) {
  const [{ locale: raw }, query] = await Promise.all([params, searchParams])
  const resolved = resolveRequestLocale(raw)
  if (!resolved) notFound()
  const { request, render, dir } = resolved
  const theme = query.theme === 'dark' ? 'dark' : 'light'
  const opts = renderOptionsFor(render)
  const { renderToString } = await loadSsr()

  // 同一请求内并发生成 19 个快照：证明 locale 是请求局部状态（无全局锁、无串语言）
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
  ]

  return (
    <main className="page" data-locale={render} data-request-locale={request} data-theme={theme} dir={dir}>
      <header className="hero">
        <p className="eyebrow">OAS-UI · Next.js App Router · production build</p>
        <h1>Server-rendered Web Components</h1>
        <p className="lede">
          Each request renders Declarative Shadow DOM with a request-scoped locale. With JavaScript disabled the
          snapshot below is complete; with JavaScript enabled the same shadow roots are hydrated in place.
        </p>
        <nav className="locales" aria-label="Locale requests">
          <a data-nav="zh-CN" href="/zh-CN" aria-current={request === 'zh-CN' ? 'true' : undefined}>
            zh-CN
          </a>
          <a data-nav="en-US" href="/en-US" aria-current={request === 'en-US' ? 'true' : undefined}>
            en-US
          </a>
          <a data-nav="ar" href="/ar" aria-current={request === 'ar' ? 'true' : undefined}>
            ar
          </a>
        </nav>
      </header>

      <oas-config-provider locale={render}>
        <div className="grid">
          <section className="case" data-case="empty">
            <h2>oas-empty</h2>
            <p>Default description comes from the request locale.</p>
            <Dsd html={empty} />
          </section>

          <section className="case" data-case="table">
            <h2>oas-table</h2>
            <p>Empty data set keeps the header and localized empty state.</p>
            <Dsd html={table} />
          </section>

          <section className="case" data-case="select">
            <h2>oas-select</h2>
            <p>Placeholder text is resolved through the component i18n catalog.</p>
            <Dsd html={select} />
          </section>

          <section className="case" data-case="tool">
            <h2>oas-tool-call</h2>
            <p>Click the header to expand. Each click dispatches exactly one oas-toggle event.</p>
            <Dsd html={tool} />
            <p className="tool-hint">Hydrated interaction · one event per click</p>
          </section>

          <section className="case" data-case="map">
            <h2>oas-map</h2>
            <p>
              geojson / values ride the JSON attribute channel: the snapshot renders regions, numeric titles and the
              bins legend with no JavaScript.
            </p>
            <Dsd html={map} />
          </section>

          {commerceSections.map((item) => (
            <section key={item.id} className="case" data-case={item.id}>
              <h2>{item.tag}</h2>
              <p>Commerce / layout snapshot rendered on the server via declarative attributes.</p>
              <Dsd html={item.html} />
            </section>
          ))}
        </div>
      </oas-config-provider>
    </main>
  )
}
