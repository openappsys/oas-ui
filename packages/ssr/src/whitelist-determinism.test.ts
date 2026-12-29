import { describe, it, expect } from 'vitest'
import { renderToString, WHITELIST, type WhiteListTag } from './index.js'

/**
 * 全白名单快照确定性实测（维护批 fix round）：
 * 每个 tag 用最小样本属性连续渲染两次，逐字节比对——任何组件把模块级/静态自增
 * 计数（uid/seq/Counter）写进快照都会在此红。
 *
 * 分工：light DOM 子项通道的组件（avatar-group / tabs / stepper——id 派生种子来自
 * 子元素外征）由 `index.test.ts` 的表驱动 slot 用例覆盖（本文件默认 slotHTML 为空，
 * 仅 `SAMPLE_SLOTS` 为需覆盖触发器交互绑定路径的浮层组件登记非空 slotHTML 样本），
 * 两套互补构成完整确定性门禁。
 *
 * 新增白名单组件时本用例自动纳入（WHITELIST 驱动）；若新组件最小形态不触发其
 * id 输出路径，请同步在 SAMPLE_ATTRS 补该组件的触发属性。
 */

/** 相对 packages/ssr 运行目录 */

const SAMPLE_ATTRS: Partial<Record<WhiteListTag, Record<string, string>>> = {
  'oas-picker': { columns: '[{"items":[{"label":"a"},{"label":"b"}]}]' },
  'oas-index-bar': { sections: '[{"title":"A","items":[{"label":"a1"}]}]' },
  'oas-chart': { data: '{"labels":["一","二"],"series":[{"name":"s","data":[1,2]}]}' },
  'oas-tabs': { active: 'a' },
  'oas-stepper': { steps: '[{"title":"一"}]', current: '0' },
  'oas-menu': { items: '[{"label":"首页"}]' },
  'oas-command': { items: '[{"label":"复制"}]' },
  'oas-select': { items: '[{"label":"甲","value":"1"}]' },
  'oas-combobox': { items: '[{"label":"甲","value":"1"}]' },
  'oas-auto-complete': { items: '[{"label":"甲","value":"1"}]' },
  'oas-mentions': { items: '[{"label":"甲","value":"1"}]' },
  'oas-tree-select': { items: '[{"label":"甲","value":"1"}]' },
  'oas-table': { columns: '[{"title":"列","key":"c"}]', data: '[{"c":"v"}]' },
  'oas-radio-group': { options: '[{"label":"甲","value":"1"}]' },
  // segmented 必须带 options：无选项时 buildItem 不执行，uid/name 输出路径不触发（漏配曾致
  // 确定性门禁对其实效盲区——segmented 的 uid 写快照缺陷因此逃过红 Gate）
  'oas-segmented': { options: '[{"label":"甲","value":"1"}]' },
  'oas-checkbox-group': { options: '[{"label":"甲","value":"1"}]' },
  'oas-switch': { 'checked-text': '开' },
  'oas-checkbox': { value: 'v' },
  'oas-radio': { value: 'v', name: 'g' },
  'oas-navigation-menu': {
    items:
      '[{"label":"产品","value":"products","children":[{"label":"组件","value":"components","href":"/c"}]},{"label":"定价","value":"pricing","href":"/p"}]',
    'keep-mounted': '',
  },
  'oas-dropdown': { items: '[{"label":"A","value":"a"}]' },
  'oas-popover': { title: 'T', content: 'C' },
  'oas-tooltip': { content: 'TIP' },
  'oas-popconfirm': { title: '确认？' },
  'oas-floating-panel': { open: '', 'panel-title': 'P', rect: '0,0,300,200' },
  // map 必须带数据触发投影/色阶/图例/小窗全路径（空态帧不触发 id 输出路径，门禁会实效盲区）
  'oas-map': {
    geojson:
      '{"type":"FeatureCollection","features":[{"type":"Feature","properties":{"name":"甲"},"geometry":{"type":"Polygon","coordinates":[[[100,30],[104,30],[104,34],[100,34],[100,30]]]}},{"type":"Feature","properties":{"name":"乙"},"geometry":{"type":"MultiPolygon","coordinates":[[[[110,30],[114,30],[114,34],[110,34],[110,30]]]]}}]}',
    values: '{"甲":12.5,"乙":88.25}',
    bins: '4',
    insets: '[{"region":{"lonMin":100.5,"latMin":30.5,"lonMax":103.5,"latMax":33.5},"label":"窗"}]',
  },
  // commerce 族 12 件 + layout 安全区/状态栏 2 件：全部带非空业务样本触发主输出路径
  // （含卡片价格、趋势、角标、步进、状态徽标、折叠物流、时间 datetime 等分支），防空态帧造成假绿
  'oas-price': { value: '128.5', original: '199', currency: 'CNY', locale: 'zh-CN', trend: 'up', 'trend-value': '3.5' },
  'oas-submit-bar': {
    total: '256',
    'action-text': '立即结算',
    tip: '满199包邮',
    currency: 'CNY',
    locale: 'zh-CN',
  },
  'oas-product-card': {
    title: '示例商品',
    price: '99',
    'original-price': '129',
    image: 'https://example.com/a.png',
    'image-ratio': '4:3',
    locale: 'zh-CN',
  },
  'oas-member-card': { grade: '黄金会员', variant: 'gradient', expire: '2027-12-31' },
  'oas-safe-area': { position: 'bottom', size: '24' },
  'oas-status-bar': { height: '44', color: 'blue' },
  'oas-cart': {
    items:
      '[{"id":"i1","title":"咖啡豆","price":68,"quantity":2,"selected":true},{"id":"i2","title":"滤纸","price":20,"quantity":1,"maxQuantity":5}]',
    currency: 'CNY',
    locale: 'zh-CN',
  },
  'oas-goods-list': {
    items: '[{"title":"商品甲","price":59,"originalPrice":79,"tags":["包邮"]},{"title":"商品乙","price":39}]',
    columns: '2',
    layout: 'waterfall',
  },
  'oas-order-list': {
    tabs: '[{"key":"all","label":"全部","count":2},{"key":"pay","label":"待付款","count":1}]',
    active: 'pay',
    'no-more': '',
  },
  'oas-order-card': {
    'order-id': 'ORD-1001',
    status: 'paid',
    'status-map': '{"paid":{"label":"已付款","tone":"success"}}',
    items: '[{"title":"保温杯","spec":"白色","quantity":2}]',
    payable: '89',
    original: '99',
    discount: '10',
    locale: 'zh-CN',
  },
  'oas-category': {
    categories:
      '[{"key":"c1","label":"数码","children":[{"key":"c1-1","label":"耳机"}],"items":[{"key":"g1","label":"降噪耳机","meta":"¥199"}]}]',
    'active-key': 'c1',
  },
  'oas-ecard': {
    cards:
      '[{"id":"c1","name":"百元年卡","value":100,"faceValue":"100元","price":"95元"},{"id":"c2","name":"年卡","value":200,"faceValue":"200元"}]',
    'selected-id': 'c1',
    amount: '88',
    currency: '¥',
    agreed: '',
  },
  'oas-logistics': {
    steps:
      '[{"title":"已签收","time":"2026-12-24T18:20:00+08:00","desc":"本人签收","state":"done"},{"title":"派送中","time":"2026-12-24T10:00:00+08:00","state":"current"},{"title":"已发货","time":"2026-12-23T20:00:00+08:00","state":"done"}]',
    collapsed: '',
  },
  'oas-goods-action': {
    items: '[{"key":"favorite","active":true,"badge":3},{"key":"cart","label":"购物车","badge":120}]',
    actions: '[{"key":"add","text":"加入购物车"},{"key":"buy","text":"立即购买","primary":true,"loading":true}]',
    label: '商品底部操作',
  },
  // 其余 12 件 A 类收口：全量带非空样本触发主输出路径（浮层类锁关闭态、sku 锁内嵌形态、time-select 固定日期锚点）
  'oas-coupon': {
    list: '[{"code":"c10","amount":10,"threshold":50,"validity":"本月有效"},{"code":"c20","amount":20,"validity":"长期有效","status":"used"}]',
    currency: 'CNY',
    locale: 'zh-CN',
  },
  'oas-sku': {
    layout: 'embedded',
    specs: '[{"key":"color","label":"颜色","values":[{"value":"black","label":"曜石黑"}]}]',
    skus: '[{"id":"s1","specs":{"color":"black"},"price":199,"stock":10}]',
    value: '{"color":"black"}',
    quantity: '2',
    currency: 'CNY',
    locale: 'zh-CN',
  },
  'oas-filter': {
    sorts: '[{"key":"price","label":"价格","toggled":true},{"key":"sales","label":"销量"}]',
    groups:
      '[{"key":"color","label":"颜色","options":[{"value":"red","label":"红色"},{"value":"blue","label":"蓝色"}]}]',
    conditions: '{"sort":"price","order":"desc","groups":{"color":["red"]}}',
    panel: 'dropdown',
  },
  'oas-address': {
    mode: 'edit',
    value:
      '{"name":"张三","phone":"13800000000","regionPath":["示例省","示例市","示例区"],"detail":"示例路 1 号","isDefault":true}',
    regions: '[{"name":"示例省","children":[{"name":"示例市","children":[{"name":"示例区"}]}]}]',
  },
  'oas-invoice': {
    type: 'company',
    title: '示例科技有限公司',
    'tax-id': '91330000TEST12345X',
    content: 'goods',
    contents: '[{"value":"goods","label":"商品明细"},{"value":"service","label":"服务费用"}]',
    'save-titles': '[{"id":"t1","title":"示例科技（旧抬头）","taxId":"91330000OLD12345X"}]',
  },
  'oas-time-select': {
    'start-date': '2027-03-15',
    days: '3',
    mode: 'schedule',
    slots:
      '[{"key":"am","label":"09:00-12:00"},{"key":"pm","label":"14:00-18:00","full":true},{"key":"night","label":"18:00-21:00","disabled":true}]',
    value: '{"date":"2027-03-15","slot":"am"}',
  },
  'oas-matrix': {
    rows: '[{"key":"q1","label":"质量"},{"key":"q2","label":"物流"}]',
    columns: '[{"key":"good","label":"好"},{"key":"mid","label":"中"},{"key":"bad","label":"差"}]',
    mode: 'radio',
    value: '{"q1":"good","q2":"mid"}',
    label: '满意度矩阵',
  },
  'oas-rank': {
    options: '[{"key":"a","label":"选项甲"},{"key":"b","label":"选项乙"},{"key":"c","label":"选项丙"}]',
    value: '["b","a"]',
    'min-ranks': '2',
    label: '偏好排序',
  },
  'oas-chips-input': { value: '["a@example.com","b@example.com"]', placeholder: '输入邮箱地址', max: '5' },
  'oas-code-button': { cooldown: '30', loading: '' },
  'oas-search-bar': { value: '机械键盘', placeholder: '搜索商品名称' },
  'oas-rolling-text': { value: '1234.5', precision: '2', 'prefix-text': '¥', 'suffix-text': '元' },
  // B 类收口 2 件：number-keyboard 必须开 random 触发洗牌路径（验证 isSsrRuntime 闸门跳过洗牌），
  // page-loading 必须带 open 触发遮罩/面板/进度或骨架主输出路径与 portal 拒挂分支
  'oas-number-keyboard': { random: '', value: '12', 'extra-key': 'X' },
  'oas-page-loading': { open: '', mode: 'progress', text: '数据加载中', value: '64' },
}

/** 非空 slotHTML 触发器样本：覆盖父组件向插槽 oas-button 绑定监听的渲染路径，防只测空 slot 漏检 */
const SAMPLE_SLOTS: Partial<Record<WhiteListTag, string>> = {
  'oas-dropdown': '<oas-button type="primary">打开</oas-button>',
  'oas-popconfirm': '<oas-button type="primary">删除</oas-button>',
  'oas-popover': '<oas-button type="primary">悬浮</oas-button>',
  'oas-tooltip': '<oas-button type="primary">提示</oas-button>',
}

describe('全白名单快照确定性（穷尽实测）', () => {
  // timeout 30s：207 tag × 两次最小渲染是全 CPU 型串行工作，空闲 ~1.4s，但全量套件并发负载下
  // 5s 阈值反复超时（rehearse 实抓）——本测试断言快照确定性而非性能（性能有 perf 系列门禁），
  // 阈值只防挂死。
  it('每个白名单 tag 最小渲染两次逐字节一致（207 tag 穷尽，含 SAMPLE_SLOTS 触发器样本）', {
    timeout: 30_000,
  }, async () => {
    const nondeterministic: string[] = []
    for (const tag of WHITELIST) {
      const attrs = SAMPLE_ATTRS[tag] ?? {}
      const slotHTML = SAMPLE_SLOTS[tag] ?? ''
      const first = await renderToString(tag, attrs, slotHTML)
      const second = await renderToString(tag, attrs, slotHTML)
      if (first !== second) nondeterministic.push(tag)
    }
    expect(nondeterministic, '同属性与 slotHTML 两次渲染必须逐字节一致（自增计数进快照即违例）').toEqual([])
  })
})
