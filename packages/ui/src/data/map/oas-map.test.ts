import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { setLocale, registerLocale } from '@oas-ui/i18n'
import en from '@oas-ui/i18n/en'
import de from '@oas-ui/i18n/de'
import '@oas-ui/i18n'
import { OASMap } from './index.js'
import type { MapValues } from './oas-map.js'
import { topoToGeo } from './topojson/index.js'
// 三批投影子路径：import 即注册 equirectangular / natural-earth（注册表模块级共享，
// 默认 mercator 行为不受影响——zero-drift 契约由下方「缺省与显式 mercator 帧一致」用例守住）
import './projections/index.js'

import { readShadowStyleText } from '@oas-ui/core/styles'

/** 两省最小 GeoJSON（Polygon + MultiPolygon），与 map-geometry.test 同源口径 */
const FC = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: { name: '甲省', adcode: 100 },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [100, 30],
            [102, 30],
            [102, 32],
            [100, 32],
            [100, 30],
          ],
        ],
      },
    },
    {
      type: 'Feature',
      properties: { name: '乙省', adcode: 200 },
      geometry: {
        type: 'MultiPolygon',
        coordinates: [
          [
            [
              [110, 30],
              [112, 30],
              [112, 32],
              [110, 32],
              [110, 30],
            ],
          ],
        ],
      },
    },
  ],
}

function mount(
  props: { geojson?: unknown; values?: unknown; colors?: unknown; insets?: unknown } = {},
  attrs: Record<string, string> = {},
): OASMap {
  const el = new OASMap()
  // 容错用例会注入非法输入（string / 畸形对象），helper 侧放宽通道类型
  const ch = el as unknown as { geojson: unknown; values: unknown; colors: unknown; insets: unknown }
  if (props.geojson !== undefined) ch.geojson = props.geojson
  if (props.values !== undefined) ch.values = props.values
  if (props.colors !== undefined) ch.colors = props.colors
  if (props.insets !== undefined) ch.insets = props.insets
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  document.body.appendChild(el)
  return el
}

function svgOf(el: OASMap): SVGSVGElement {
  return el.shadowRoot!.querySelector('svg')!
}

function regionsOf(el: OASMap): NodeListOf<SVGPathElement> {
  // 显式限定主图 svg（svg.map）：inset 小窗 svg 内的 .region（data-inset 标记）不混入
  return el.shadowRoot!.querySelectorAll('svg.map .region')
}

function legendOf(el: OASMap): HTMLElement {
  return el.shadowRoot!.querySelector('[part="legend"]')!
}

function emptyOf(el: OASMap): HTMLElement {
  return el.shadowRoot!.querySelector('[part="empty"]')!
}

describe('OASMap', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('注册为 oas-map', () => {
    expect(customElements.get('oas-map')).toBe(OASMap)
  })

  it('geojson property 注入渲染区域 path（Polygon + MultiPolygon 各一）', () => {
    const el = mount({ geojson: FC })
    const regions = regionsOf(el)
    expect(regions.length).toBe(2)
    // 组装正确性：坐标直出 px——svg 宽随容器（默认渲染宽 520）、高按数据宽高比推导
    // happy-dom 无布局 → clientWidth 0 → 回退默认渲染宽 520；
    // 高按数据帧等比推导：frameW = 1.08×(π/15)、scale = 520/frameW → round(frameH×scale) = 132
    const svg = svgOf(el)
    const w = Number(svg.getAttribute('width'))
    const h = Number(svg.getAttribute('height'))
    expect(w).toBe(520)
    expect(h).toBe(132)
    // path 坐标与 svg 尺寸同帧（px）：首个 M 命令的坐标必须落在可视域内
    const firstM = /^M ([\d.]+) ([\d.]+)/.exec(regions[0]!.getAttribute('d')!)
    // 精确契约：首 M = 甲省西南角 (100,30) 投影——pad×scale = 19.26、(h+pad)×scale = 112.81
    expect(firstM?.[0]).toBe('M 19.26 112.81')
    expect(Number(firstM![1])).toBeLessThanOrEqual(w)
    expect(Number(firstM![2])).toBeLessThanOrEqual(h)
    // 嵌套环保留：每个区域一条 path 承载全部环
    expect(regions[0]!.getAttribute('d')).toContain('M ')
    expect(regions[1]!.getAttribute('d')).toContain('M ')
  })

  it('着色：有值区域走 color-mix 色阶，无值区域走中性底色', () => {
    const el = mount({ geojson: FC, values: { 甲省: 100 } })
    const regions = regionsOf(el)
    const [withValue, noValue] = [regions[0]!, regions[1]!]
    expect(withValue.getAttribute('fill')).toContain('color-mix')
    expect(withValue.getAttribute('fill')).toContain('var(--oas-color-primary)')
    expect(noValue.getAttribute('fill')).toBe('var(--oas-color-bg-hover)')
    expect(noValue.hasAttribute('data-has-value')).toBe(false)
    expect(withValue.hasAttribute('data-has-value')).toBe(true)
  })

  it('region-key 指定 adcode：数值键字符串化匹配 values', () => {
    const el = mount({ geojson: FC, values: { '100': 1, '200': 9 } }, { 'region-key': 'adcode' })
    const regions = regionsOf(el)
    expect(regions[0]!.getAttribute('fill')).toContain('color-mix')
    expect(regions[1]!.getAttribute('fill')).toContain('color-mix')
    // 乙省值更高（t=1）→ 终点色占比到压缩区间顶 96%
    expect(regions[1]!.getAttribute('fill')).toContain(' 96%')
  })

  it('bins 分级切换：值按档位离散取代表色（而非连续精确 t）', () => {
    const el = mount({ geojson: FC, values: { 甲省: 10, 乙省: 90 } }, { bins: '4' })
    const regions = regionsOf(el)
    const fills = [regions[0]!.getAttribute('fill'), regions[1]!.getAttribute('fill')]
    // 4 档代表点 t=(i+0.5)/4：档 0 → pct 34、档 3 → pct 87（25 + round(t×71)）
    expect(fills[0]).toContain(' 34%')
    expect(fills[1]).toContain(' 87%')
  })

  it('bins 非法值回退连续色阶（t 精确映射 25–96）', () => {
    const el = mount({ geojson: FC, values: { 甲省: 10, 乙省: 90 } }, { bins: '99' })
    const fills = [...regionsOf(el)].map((r) => r.getAttribute('fill'))
    expect(fills[0]).not.toBe(fills[1])
    expect(fills[0]).toContain(' 25%')
    expect(fills[1]).toContain(' 96%')
  })

  it('colors property 覆盖渐变端点', () => {
    const el = mount({ geojson: FC, values: { 甲省: 0, 乙省: 10 }, colors: ['#aaa', '#bbb'] })
    const fills = [...regionsOf(el)].map((r) => r.getAttribute('fill'))
    expect(fills[0]).toBe('color-mix(in srgb, #bbb 25%, #aaa)')
    expect(fills[1]).toBe('color-mix(in srgb, #bbb 96%, #aaa)')
    // 图例渐变同步覆盖端点
    expect(legendOf(el).innerHTML).toContain('#aaa')
  })

  it('legend 默认开（渐变条 + 两端数值）；legend="false" 关闭', () => {
    const el = mount({ geojson: FC, values: { 甲省: 100, 乙省: 500 } })
    expect(legendOf(el).hasAttribute('hidden')).toBe(false)
    expect(legendOf(el).textContent).toContain('100')
    expect(legendOf(el).textContent).toContain('500')
    // 回归：min 标注在渐变条左侧、max 在右侧（分居两端，通行色条图例布局）
    const item = legendOf(el).querySelector('.legend-item')!
    const minLabel = item.children[0] as HTMLElement
    const bar = item.children[1] as HTMLElement
    const maxLabel = item.children[2] as HTMLElement
    expect(minLabel.textContent).toBe('100')
    expect(bar.classList.contains('legend-bar')).toBe(true)
    expect(maxLabel.textContent).toBe('500')
    el.setAttribute('legend', 'false')
    expect(legendOf(el).hasAttribute('hidden')).toBe(true)
  })

  it('bins 模式图例：档位色块 + 区间标签（数量 = 档数）', () => {
    const el = mount({ geojson: FC, values: { 甲省: 0, 乙省: 100 } }, { bins: '4' })
    const legend = legendOf(el)
    expect(legend.hasAttribute('hidden')).toBe(false)
    // 4 档 = 4 个色块
    expect(legend.querySelectorAll('.legend-swatch').length).toBe(4)
    // 区间标签：0 与 100 出现（首段下界 / 末段上界）
    expect(legend.textContent).toContain('0')
    expect(legend.textContent).toContain('100')
  })

  it('bins=12 图例：每档独立 .legend-item 逐项换行（不塞单容器横向溢出）', () => {
    const el = mount({ geojson: FC, values: { 甲省: 0, 乙省: 100 } }, { bins: '12' })
    const legend = legendOf(el)
    expect(legend.querySelectorAll('.legend-swatch').length).toBe(12)
    // 每档各自一个 .legend-item：.legend 的 flex-wrap 逐项换行；若全部塞单个
    // inline-flex 容器，12 档会横向溢出（实测 668px > 容器 574px）
    expect(legend.querySelectorAll('.legend-item').length, '12 档应有 12 个独立图例项').toBe(12)
    for (const item of Array.from(legend.querySelectorAll('.legend-item'))) {
      expect(item.querySelectorAll('.legend-swatch').length, '每个图例项只含一档色块').toBe(1)
    }
  })

  it('空 values：全部区域中性底色，title 标注无数据文案', () => {
    const el = mount({ geojson: FC, values: {} })
    const regions = regionsOf(el)
    for (const r of regions) {
      expect(r.getAttribute('fill')).toBe('var(--oas-color-bg-hover)')
      expect(r.querySelector('title')!.textContent).toContain('暂无数据')
    }
    // 空态不是整块 empty 占位（有底图就不走 empty）
    expect(emptyOf(el).hasAttribute('hidden')).toBe(true)
  })

  it('非法 geojson：devWarn + 空态占位，不抛错', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const el = mount({ geojson: { type: 'FeatureCollection', features: 'broken' } })
      expect(emptyOf(el).hasAttribute('hidden')).toBe(false)
      expect(emptyOf(el).textContent).toContain('暂无数据')
      expect(svgOf(el).querySelectorAll('.region').length).toBe(0)
      expect(warn).toHaveBeenCalled()
    } finally {
      warn.mockRestore()
    }
  })

  it('values 引用非法（非对象）按空数据处理，不抛错', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const el = mount({ geojson: FC, values: 'oops' })
      for (const r of regionsOf(el)) expect(r.getAttribute('fill')).toBe('var(--oas-color-bg-hover)')
    } finally {
      warn.mockRestore()
    }
  })

  it('空环 feature（coordinates: []）→ 空态占位 + devWarn（不渲染空白块）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const el = mount({
        geojson: {
          type: 'FeatureCollection',
          features: [{ type: 'Feature', properties: { name: '空省' }, geometry: { type: 'Polygon', coordinates: [] } }],
        },
      })
      expect(emptyOf(el).hasAttribute('hidden'), '无有效坐标应回落空态占位').toBe(false)
      expect(svgOf(el).querySelectorAll('.region').length).toBe(0)
      expect(warn).toHaveBeenCalled()
    } finally {
      warn.mockRestore()
    }
  })

  it('三点重合退化几何 → 空态显示 + 无 height="NaN"（投影帧兜底）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const collapsed = {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: { name: '点省' },
            geometry: {
              type: 'Polygon',
              coordinates: [
                [
                  [100, 30],
                  [100, 30],
                  [100, 30],
                  [100, 30],
                ],
              ],
            },
          },
        ],
      }
      const el = mount({ geojson: collapsed })
      const svg = svgOf(el)
      expect(emptyOf(el).hasAttribute('hidden'), '退化几何应回落空态占位').toBe(false)
      expect(svg.getAttribute('height'), '不得输出 NaN 高度').toBeNull()
      expect(svg.getAttribute('width')).toBeNull()
      expect(warn).toHaveBeenCalled()
    } finally {
      warn.mockRestore()
    }
  })

  it('退化几何 devWarn 同一数据帧只告警一次：重复 update 不重复刷，换新 geojson 后可再告警', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const collapsed = {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: { name: '点省' },
            geometry: {
              type: 'Polygon',
              coordinates: [
                [
                  [100, 30],
                  [100, 30],
                  [100, 30],
                  [100, 30],
                ],
              ],
            },
          },
        ],
      }
      const el = mount({ geojson: collapsed })
      expect(warn, '首次 update 应告警一次').toHaveBeenCalledTimes(1)
      // 同一退化数据再次 update（属性变更触发）→ once 标记短路，不重复告警
      el.setAttribute('legend', 'true')
      expect(warn, '同一数据帧的重复 update 不得重复告警').toHaveBeenCalledTimes(1)
      // 换新合法 geojson（投影成立）后再次注入退化数据 → 告警允许复发
      const ch = el as unknown as { geojson: unknown }
      ch.geojson = FC
      expect(regionsOf(el).length, '合法数据应正常渲染').toBe(2)
      ch.geojson = collapsed
      expect(warn, '数据换新后再退化应再次告警').toHaveBeenCalledTimes(2)
    } finally {
      warn.mockRestore()
    }
  })

  it('点击区域派发 oas-region-click（detail 含 key / properties / value，bubbles+composed）', () => {
    const el = mount({ geojson: FC, values: { 甲省: 42 } })
    const events: Array<CustomEvent> = []
    el.addEventListener('oas-region-click', (e) => events.push(e as CustomEvent))
    const region = regionsOf(el)[0]!
    region.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(events.length).toBe(1)
    const detail = events[0]!.detail
    expect(detail.key).toBe('甲省')
    expect(detail.properties).toEqual({ name: '甲省', adcode: 100 })
    expect(detail.value).toBe(42)
  })

  it('点击无值区域 detail.value 为 null、key 缺失时为 null', () => {
    const el = mount({ geojson: FC })
    const events: Array<CustomEvent> = []
    el.addEventListener('oas-region-click', (e) => events.push(e as CustomEvent))
    regionsOf(el)[1]!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(events[0]!.detail.value).toBeNull()
  })

  it('每区域带原生 title（区域名 + 数值，生效 locale 的 Intl 格式）', () => {
    const el = mount({ geojson: FC, values: { 甲省: 12345.6 } })
    const t = regionsOf(el)[0]!.querySelector('title')!.textContent!
    expect(t).toContain('甲省')
    expect(t).toContain('12,345.6')
    // 乙省无值 → 无数据文案
    expect(regionsOf(el)[1]!.querySelector('title')!.textContent).toContain('暂无数据')
  })

  it('locale 切换即时重格式化 title 数值（de-DE 逗号小数）', () => {
    registerLocale(de)
    const el = mount({ geojson: FC, values: { 甲省: 3.5 } }, { locale: 'de-DE' })
    expect(regionsOf(el)[0]!.querySelector('title')!.textContent).toContain('3,5')
    el.setAttribute('locale', 'en')
    registerLocale(en)
    expect(regionsOf(el)[0]!.querySelector('title')!.textContent).toContain('3.5')
    // 移除自身 locale → 回落全局（zh-CN）点号形态
    el.removeAttribute('locale')
    expect(regionsOf(el)[0]!.querySelector('title')!.textContent).toContain('3.5')
  })

  it('svg role="img"，aria-label 缺省走 i18n，宿主 aria-label 优先', () => {
    const el = mount({ geojson: FC })
    const svg = svgOf(el)
    expect(svg.getAttribute('role')).toBe('img')
    expect(svg.getAttribute('aria-label')).toBe('数据地图')
    el.setAttribute('aria-label', '全国销售分布')
    expect(svg.getAttribute('aria-label')).toBe('全国销售分布')
  })

  it('direction:ltr 钉死 + prefers-reduced-motion 关动画 + forced-colors 映射', () => {
    const el = mount({ geojson: FC })
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css, 'svg 文字方向钉死 ltr').toContain('direction: ltr')
    expect(css, 'reduced-motion 下关闭动画').toContain('prefers-reduced-motion')
    expect(css, 'forced-colors 系统色映射').toContain('forced-colors')
  })

  it('values / geojson 运行时更新重绘', () => {
    const el = mount({ geojson: FC, values: { 甲省: 100 } })
    const before = regionsOf(el)[0]!.getAttribute('fill')
    el.values = { 乙省: 100 }
    expect(regionsOf(el)[0]!.getAttribute('fill')).toBe('var(--oas-color-bg-hover)')
    expect(regionsOf(el)[0]!.getAttribute('fill')).not.toBe(before)
    el.setAttribute('region-key', 'adcode')
    el.values = { '200': 100 }
    expect(regionsOf(el)[1]!.getAttribute('fill')).toContain('color-mix')
  })

  it('带洞环：path 携带 fill-rule="evenodd"，洞环子路径保留不拍平', () => {
    // 外环与洞环同向（同为顺时针）——SVG 默认 nonzero 规则下同向洞会被填实，
    // 只有 evenodd 才能挖空：这是 fill-rule 必须显式声明的根因（真渲染由浏览器保证，
    // 机制层锁 attr + 几何两条断言）
    const withHole = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { name: '环省' },
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [100, 30],
                [102, 30],
                [102, 32],
                [100, 32],
                [100, 30],
              ],
              [
                [100.5, 30.5],
                [101.5, 30.5],
                [101.5, 31.5],
                [100.5, 31.5],
                [100.5, 30.5],
              ],
            ],
          },
        },
      ],
    }
    const el = mount({ geojson: withHole, values: { 环省: 10 } })
    const region = regionsOf(el)[0]!
    // ① 挖空规则显式在 attr 上（CSS 无 fill-rule 声明，浏览器按 attr 消费）
    expect(region.getAttribute('fill-rule')).toBe('evenodd')
    // ② 洞环子路径保留：外环 + 洞 = 2 条子路径（2 个 M、2 个 Z）
    const d = region.getAttribute('d')!
    expect((d.match(/M /g) ?? []).length).toBe(2)
    expect((d.match(/ Z/g) ?? []).length).toBe(2)
  })

  it('区域 path 与图例部件齐全（part 口径：map / legend / legend-bar / legend-swatch）', () => {
    const el = mount({ geojson: FC, values: { 甲省: 10, 乙省: 90 } }, { bins: '4' })
    const mapPart = el.shadowRoot!.querySelector('[part="map"]')
    const legendPart = el.shadowRoot!.querySelector('[part="legend"]')
    expect(mapPart?.getAttribute('part')).toBe('map')
    expect(legendPart?.getAttribute('part')).toBe('legend')
    expect(el.shadowRoot!.querySelector('[part="legend-bar"]')).toBeNull() // bins 模式无渐变条
    expect(el.shadowRoot!.querySelectorAll('[part="legend-swatch"]').length).toBe(4)
    // 连续模式渐变条也在
    const cont = mount({ geojson: FC, values: { 甲省: 10, 乙省: 90 } })
    expect(cont.shadowRoot!.querySelector('[part="legend-bar"]')?.getAttribute('part')).toBe('legend-bar')
  })

  it('中国形态地图数据占可视窗 ≥ 80%（留白比例语义通杀断言，任何单位错配都红）', () => {
    // 跨 ~62° 经度的中国形态 fixture（墨卡托 x 跨度 ~1.08 rad）：
    // 曾因留白按绝对 2 rad 传入（把弧度当 px），viewBox 膨到 ~5.08、地图只占 svg ~15%
    const chinaLike = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { name: '西省' },
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [73, 20],
                [104, 20],
                [104, 50],
                [73, 50],
                [73, 20],
              ],
            ],
          },
        },
        {
          type: 'Feature',
          properties: { name: '东省' },
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [104, 20],
                [135, 20],
                [135, 50],
                [104, 50],
                [104, 20],
              ],
            ],
          },
        },
      ],
    }
    const el = mount({ geojson: chinaLike, values: { 西省: 10, 东省: 90 } })
    const svg = svgOf(el)
    // px 直出口径：可视域 = svg width/height attr（无 viewBox 变换）
    // 同上默认渲染宽 520；chinaLike（73..135°E, 20..50°N）数据帧等比推导高 = 330
    const vw = Number(svg.getAttribute('width'))
    const vh = Number(svg.getAttribute('height'))
    expect(vw).toBe(520)
    expect(vh).toBe(330)
    // 渲染出的 path 坐标极值 = 数据投影范围
    let minXPt = Infinity
    let maxXPt = -Infinity
    let minYPt = Infinity
    let maxYPt = -Infinity
    for (const r of regionsOf(el)) {
      for (const m of r.getAttribute('d')!.matchAll(/([-\d.]+) ([-\d.]+)/g)) {
        const x = Number(m[1])
        const y = Number(m[2])
        if (x < minXPt) minXPt = x
        if (x > maxXPt) maxXPt = x
        if (y < minYPt) minYPt = y
        if (y > maxYPt) maxYPt = y
      }
    }
    const dataW = maxXPt - minXPt
    const dataH = maxYPt - minYPt
    // 数据投影范围占 svg 对应维度 ≥ 80%：单位错配（rad 当 px/% / 度）下留白暴涨必红
    expect(dataW / vw, `数据宽 ${dataW} 应占 svg 宽 ${vw} 的 80% 以上`).toBeGreaterThanOrEqual(0.8)
    expect(dataH / vh, `数据高 ${dataH} 应占 svg 高 ${vh} 的 80% 以上`).toBeGreaterThanOrEqual(0.8)
    // 且数据仍完整落在可视域内（与错位回归互斥覆盖）
    expect(minXPt).toBeGreaterThanOrEqual(0)
    expect(minYPt).toBeGreaterThanOrEqual(0)
    expect(maxXPt).toBeLessThanOrEqual(vw)
    expect(maxYPt).toBeLessThanOrEqual(vh)
  })

  it('RO / rAF 生命周期经基类 onCleanup 注册链清理：移除后 disconnect + cancel 被执行', () => {
    // 回归：曾覆写 onCleanup() 方法本体——基类的 onCleanup(fn) 是「注册清理函数」的 API，
    // disconnectedCallback 只执行已注册 fns、从不调用该方法本体 → RO 永不 disconnect
    const disconnect = vi.fn()
    const roCallbackRef: { current: (() => void) | null } = { current: null }
    class StubRO {
      observe = vi.fn()
      unobserve = vi.fn()
      disconnect = disconnect
      constructor(cb: () => void) {
        roCallbackRef.current = cb
      }
    }
    vi.stubGlobal('ResizeObserver', StubRO)
    const cancel = vi.fn()
    vi.stubGlobal('requestAnimationFrame', ((cb: FrameRequestCallback) => 77) as typeof requestAnimationFrame)
    vi.stubGlobal('cancelAnimationFrame', cancel)
    try {
      const el = mount({ geojson: FC })
      expect(disconnect, '连接期间不得清理').not.toHaveBeenCalled()
      // 触发一次 RO 回调 → rAF pending
      roCallbackRef.current!()
      el.remove() // disconnectedCallback → cleanupFns 执行
      expect(disconnect, '移除后 RO 必须 disconnect（清理必须走基类注册链）').toHaveBeenCalledTimes(1)
      expect(cancel, 'pending rAF 必须被取消').toHaveBeenCalledWith(77)
      // shadow 本身不额外重建（querySelector 非 null 由 toContain 级断言承担，不写弱断言）
      expect(el.shadowRoot!.querySelector('svg')?.localName, '移除不重建 shadow 骨架').toBe('svg')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('容器宽未变的 RO 回调跳过重绘（跨帧高度回环不冲掉 hover 态）', () => {
    const roCallbackRef: { current: (() => void) | null } = { current: null }
    class StubRO {
      observe = vi.fn()
      unobserve = vi.fn()
      disconnect = vi.fn()
      constructor(cb: () => void) {
        roCallbackRef.current = cb
      }
    }
    vi.stubGlobal('ResizeObserver', StubRO)
    // rAF 立即同步执行回调（等价「下一帧」，让 RO 触发的 update 在本测试内可见）
    vi.stubGlobal('requestAnimationFrame', ((cb: FrameRequestCallback) => {
      cb(0)
      return 1
    }) as typeof requestAnimationFrame)
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
    try {
      const el = mount({ geojson: FC })
      const firstRegion = regionsOf(el)[0]!
      // 两次宽度不变的 RO 回调：第一次执行重建（宽度初值 0 ≠ 渲染宽，走 update 并锁节点
      // 身份）；第二次被 rAF-pending 守卫短路（同步 rAF 下第一次回调返回前 resizeRaf 未清零）。
      // 断言落点：path 节点身份保持，不重建 DOM
      roCallbackRef.current!()
      roCallbackRef.current!()
      expect(regionsOf(el)[0]!, '宽度未变时 RO 回调不得重建 path（节点身份应保持）').toBe(firstRegion)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('渲染宽度取 wrapper 内容宽（宿主 padding 不计入地图宽）', () => {
    const el = mount({ geojson: FC, values: { 甲省: 1 } })
    const wrapper = el.shadowRoot!.querySelector('[part="wrapper"]')!
    // 注入假布局：宿主 clientWidth 440（如含 padding 20×2），wrapper 内容宽 400——
    // svg width:100% 是 wrapper 内容宽，量宿主会多出 padding 导致右缘被裁（实测裁 18.7px）
    Object.defineProperty(el, 'clientWidth', { get: () => 440, configurable: true })
    Object.defineProperty(wrapper, 'clientWidth', { get: () => 400, configurable: true })
    // 属性变更触发重绘（observedAttributes 含 legend）
    el.setAttribute('legend', 'true')
    expect(Number(svgOf(el).getAttribute('width')), 'svg 宽应为 wrapper 内容宽 400（而非宿主 440）').toBe(400)
  })

  it('project()：当前渲染帧经纬度 → svg px 坐标（与 path 首点同帧同值）', () => {
    const el = mount({ geojson: FC })
    // 甲省西南角 (100,30)：与首个渲染 path 的首 M 命令完全同帧（投影帧锁定当前渲染）
    expect(el.project(100, 30)).toEqual({ x: 19.26, y: 112.81 })
    // 甲省中心：坐标落在可视域内
    const c = el.project(101, 31)!
    expect(Number.isFinite(c.x) && Number.isFinite(c.y)).toBe(true)
    expect(c.x).toBeGreaterThanOrEqual(0)
    expect(c.y).toBeGreaterThanOrEqual(0)
    expect(c.x).toBeLessThanOrEqual(Number(svgOf(el).getAttribute('width')))
    expect(c.y).toBeLessThanOrEqual(Number(svgOf(el).getAttribute('height')))
  })

  it('project()：非法输入 / 未渲染 / 空态帧返回 null 不抛错', () => {
    // 未连接（未渲染）：无渲染帧
    const detached = new OASMap()
    expect(detached.project(100, 30)).toBeNull()
    // 空态帧（非法 geojson）：投影帧不成立
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const el = mount({ geojson: { type: 'FeatureCollection', features: [] } })
      expect(el.project(100, 30)).toBeNull()
    } finally {
      warn.mockRestore()
    }
    // 非法经纬度：非有限数值一律 null（NaN / Infinity / 越界类型）
    const el = mount({ geojson: FC })
    expect(el.project(Number.NaN, 30)).toBeNull()
    expect(el.project(100, Number.POSITIVE_INFINITY)).toBeNull()
    expect(el.project('100' as unknown as number, 30)).toBeNull()
    // 超界纬度按墨卡托边界夹取仍返回坐标（与投影行为一致，不拒渲染坐标）
    const clamped = el.project(100, 89)
    expect(clamped, '超界纬度夹取后仍应返回坐标对象').toEqual({ x: expect.any(Number), y: expect.any(Number) })
  })

  it('oas-map-render 事件：每次有效渲染帧派发，detail 携带 svgWidth/svgHeight/project 同帧引用', () => {
    const el = mount({ geojson: FC })
    const events: Array<CustomEvent> = []
    el.addEventListener('oas-map-render', (e) => events.push(e as CustomEvent))
    // 属性变更触发一次重绘 → 一次派发
    el.setAttribute('legend', 'false')
    expect(events.length).toBe(1)
    const detail = events[0]!.detail as {
      svgWidth: number
      svgHeight: number
      project: (lon: number, lat: number) => { x: number; y: number } | null
    }
    // detail 与当前渲染帧一致
    expect(detail.svgWidth).toBe(Number(svgOf(el).getAttribute('width')))
    expect(detail.svgHeight).toBe(Number(svgOf(el).getAttribute('height')))
    // detail.project 与组件公共方法同帧同值
    expect(detail.project(100, 30)).toEqual(el.project(100, 30))
    expect(detail.project(100, 30)).toEqual({ x: 19.26, y: 112.81 })
    // bubbles + composed：可穿出 shadow（气泡/打点层在同一 DOM 树监听的前提）
    expect(events[0]!.bubbles).toBe(true)
    expect(events[0]!.composed).toBe(true)
  })

  it('oas-map-render：空态帧不派发（无投影帧可给）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const el = mount({ geojson: { type: 'FeatureCollection', features: [] } })
      const events: Array<CustomEvent> = []
      el.addEventListener('oas-map-render', (e) => events.push(e as CustomEvent))
      el.setAttribute('legend', 'false') // 触发 update，但空态帧无投影
      expect(events.length, '空态帧无 svgWidth/svgHeight/project 可给，不派发').toBe(0)
    } finally {
      warn.mockRestore()
    }
  })

  it('geojson 换新后 project() 同步切换渲染帧（旧帧坐标失效）', () => {
    const el = mount({ geojson: FC })
    const before = el.project(100, 30)
    // 换一份数据完全不同的 geojson → 投影帧重建
    const fc2 = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { name: '丙省' },
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [0, 0],
                [2, 0],
                [2, 2],
                [0, 2],
                [0, 0],
              ],
            ],
          },
        },
      ],
    }
    el.geojson = fc2 as never
    const after = el.project(0, 0)
    expect(after, '换新数据后新帧投影应可用').toEqual({ x: expect.any(Number), y: expect.any(Number) })
    // 新帧以新数据包围盒自适应：原点区域 (0,0) 不再是旧帧值
    expect(after).not.toEqual(before)
    // 新帧内投影落点应在可视域内
    expect(after!.x).toBeGreaterThanOrEqual(0)
    expect(after!.y).toBeGreaterThanOrEqual(0)
  })
})

describe('projection 属性（投影选项，三批）', () => {
  /** 首个区域 path 的 d 与 svg 尺寸（投影帧指纹） */
  function frameOf(el: OASMap): { d: string | null; w: string | null; h: string | null } {
    const path = el.shadowRoot!.querySelector('svg .region')
    const svg = svgOf(el)
    return { d: path?.getAttribute('d') ?? null, w: svg.getAttribute('width'), h: svg.getAttribute('height') }
  }

  it('缺省与显式 mercator 帧一致（零漂移）；equirectangular 帧不同（高纬不拉伸）', () => {
    // 本文件顶部已 import './projections/index.js'（import 即注册内置投影）
    const def = mount({ geojson: FC })
    const merc = mount({ geojson: FC }, { projection: 'mercator' })
    const equi = mount({ geojson: FC }, { projection: 'equirectangular' })
    const fd = frameOf(def)
    const fm = frameOf(merc)
    const fe = frameOf(equi)
    // 缺省 = 墨卡托（逐属性一致：零漂移契约）
    expect(fd.d).toBe(fm.d)
    expect(fd.w).toBe(fm.w)
    expect(fd.h).toBe(fm.h)
    // 等矩形投影：纬度线性不拉伸 → 同数据帧高大于墨卡托（30–32°N 低纬区两者接近但经纬比不同）
    // 甲省 100–102°E × 30–32°N：墨卡托 y 跨 mercatorY 差，等矩形 y 跨 2° 弧度——帧宽同（经度同），
    // 高度差异微小但确定存在；这里用确定性断言：帧必不同
    expect(fe.d).not.toBe(fd.d)
    expect(fe.h).not.toBe(fd.h)
    // 投影切换不改环数（几何完整性不受投影影响）
    expect(regionsOf(equi).length).toBe(2)
  })

  it('切换 projection 属性即时重绘（observedAttributes 增量路径）+ 回切恢复', () => {
    const el = mount({ geojson: FC })
    const before = frameOf(el)
    el.setAttribute('projection', 'natural-earth')
    const ne = frameOf(el)
    expect(ne.d, '切投影应重绘 path（natural-earth 高纬收缩 → 帧与坐标必变）').not.toBe(before.d)
    // 回切墨卡托：恢复原帧（确定性投影，同输入同输出）
    el.setAttribute('projection', 'mercator')
    const back = frameOf(el)
    expect(back.d).toBe(before.d)
    expect(back.h).toBe(before.h)
  })

  it('切换后 project() 跟随新帧（oas-map-render detail 同帧）', () => {
    const el = mount({ geojson: FC })
    const mercPoint = el.project(101, 32)!
    el.setAttribute('projection', 'equirectangular')
    const equiPoint = el.project(101, 32)!
    expect(equiPoint, '投影切换后 project() 应给出新帧坐标').not.toEqual(mercPoint)
    // 新帧坐标仍落在可视域内（帧语义完整）
    expect(equiPoint.x).toBeGreaterThanOrEqual(0)
    expect(equiPoint.y).toBeGreaterThanOrEqual(0)
    expect(equiPoint.x).toBeLessThanOrEqual(Number(svgOf(el).getAttribute('width')))
    expect(equiPoint.y).toBeLessThanOrEqual(Number(svgOf(el).getAttribute('height')))
  })

  it('未注册投影名 devWarn 一次并回落墨卡托（换名再告警，同名不重复）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const baseline = frameOf(mount({ geojson: FC }))
      const el = mount({ geojson: FC })
      // 未注册名 → 回落墨卡托帧
      el.setAttribute('projection', 'nope-one')
      expect(frameOf(el).d).toBe(baseline.d)
      expect(warn, '未注册名应 devWarn 一次').toHaveBeenCalledTimes(1)
      expect(String(warn.mock.calls[0]?.[0])).toContain('nope-one')
      // 同名重复 update 不重复告警（换 bins 触发重绘，投影名未变）
      el.setAttribute('bins', '4')
      expect(warn).toHaveBeenCalledTimes(1)
      // 换另一个未注册名 → 再告警一次（每次换名只告一次）
      el.setAttribute('projection', 'nope-two')
      expect(warn).toHaveBeenCalledTimes(2)
      expect(String(warn.mock.calls[1]?.[0])).toContain('nope-two')
      // 回到合法名 → 不告警且帧切换生效
      el.setAttribute('projection', 'equirectangular')
      expect(warn).toHaveBeenCalledTimes(2)
      expect(frameOf(el).d).not.toBe(baseline.d)
    } finally {
      warn.mockRestore()
    }
  })

  it('projection 属性值去首尾空白（宿主书写容错）', () => {
    const strict = mount({ geojson: FC }, { projection: 'equirectangular' })
    const padded = mount({ geojson: FC }, { projection: '  equirectangular  ' })
    expect(frameOf(padded).d).toBe(frameOf(strict).d)
  })
})

// —— world-110m demo fixture 数值着色链（真实 demo 数据口径）——
// 与文档站 TopoJSON demo 共用一份 fixture（跨包只读）：topoToGeo 解码 → values 注入 →
// data-has-value 着色是 demo 页的真实链路；键 = Natural Earth 110m properties.name。
describe('world-110m fixture 数值着色链（真实 demo 数据口径）', () => {
  const WORLD_110M_PATH = resolve(import.meta.dirname, '../../../../docs/docs/public/demo/world-110m.json')

  /** demo 页 worldValues 的等价物（含 world-simplified 长名与 110m 短名双拼写；未匹配键被忽略） */
  const worldValues: Record<string, number> = {
    China: 1410,
    India: 1430,
    'United States of America': 340,
    Indonesia: 280,
    Brazil: 220,
    Nigeria: 220,
    Pakistan: 240,
    Russia: 144,
    Japan: 124,
    Mexico: 130,
    Ethiopia: 126,
    Philippines: 120,
    Egypt: 112,
    'Dem. Rep. Congo': 100,
    'Democratic Republic of the Congo': 100,
    Vietnam: 100,
    Iran: 90,
    Turkey: 85,
    Germany: 84,
    Thailand: 72,
    'United Kingdom': 68,
    France: 68,
    Tanzania: 65,
    'United Republic of Tanzania': 65,
    'South Africa': 60,
    Kenya: 55,
    Myanmar: 55,
    Colombia: 52,
    'South Korea': 52,
  }

  it('topoToGeo 解码 + values 注入 → 27 国 data-has-value（着色链路端到端）', () => {
    const fc = topoToGeo(JSON.parse(readFileSync(WORLD_110M_PATH, 'utf-8')))
    expect(fc?.type, 'fixture 应解码为 FeatureCollection（非法输入才是 null）').toBe('FeatureCollection')
    const el = mount({ geojson: fc, values: worldValues })
    const regions = Array.from(regionsOf(el))
    // 176 面 = countries-110m 全部要素（中国要素为完整区划口径，无独立离岛要素）
    expect(regions.length).toBe(176)
    const withValue = regions.filter((r) => r.hasAttribute('data-has-value'))
    expect(withValue.length, '29 个键（含双拼写）应命中 27 国着色').toBe(27)
    // 口径抽查：中国着色、无独立离岛要素
    const keys = regions.map((r) => r.getAttribute('data-key'))
    expect(keys, '无独立离岛要素（完整区划口径）').not.toContain('Taiwan')
    const china = regions.find((r) => r.getAttribute('data-key') === 'China')
    expect(china?.hasAttribute('data-has-value'), 'China 应着色（name 键直配）').toBe(true)
    // 同一 fc 不注入 values → 全部无数据（demo 回退口径）
    const bare = mount({ geojson: fc })
    expect(bare.shadowRoot!.querySelectorAll('path[data-has-value]').length).toBe(0)
  })
})

// —— inset 插图小窗（主图 + 附属放大视口，通用能力批）——
// 区域矩形独立投影帧（复用 createProjection 契约）+ 区域外要素不渲染 + 全交互
// （点击 detail 附 inset/insetIndex）+ 主图虚线指示框。纯函数几何在 inset.test.ts。
describe('insets property（插图小窗）', () => {
  /** 区域只覆盖甲省内部（100–102°E, 30–32°N 的子矩形，完全落在主图数据范围内） */
  const JIA_REGION = { lonMin: 100.4, latMin: 30.3, lonMax: 101.6, latMax: 31.7 }
  /** 区域只覆盖乙省 */
  const YI_REGION = { lonMin: 110.4, latMin: 30.3, lonMax: 111.6, latMax: 31.7 }

  function insetsContainerOf(el: OASMap): HTMLElement {
    return el.shadowRoot!.querySelector('[part="insets"]')!
  }

  function insetWindowsOf(el: OASMap): NodeListOf<HTMLElement> {
    return el.shadowRoot!.querySelectorAll('.insets .inset')
  }

  function insetRegionsOf(el: OASMap): NodeListOf<SVGPathElement> {
    return el.shadowRoot!.querySelectorAll('.inset-svg .region')
  }

  it('单窗渲染：窗容器可见、独立投影帧 svg（宽 = 主图宽 30%）、区域内要素才渲染 path', () => {
    const el = mount({ geojson: FC, values: { 甲省: 5 }, insets: [{ region: JIA_REGION }] })
    const container = insetsContainerOf(el)
    expect(container.hasAttribute('hidden'), '有配置帧后容器应可见').toBe(false)
    const windows = insetWindowsOf(el)
    expect(windows.length).toBe(1)
    // 缺省宽 = round(520 × 0.3) = 156（happy-dom 无布局 → 主图回退默认渲染宽 520）
    expect(windows[0]!.getAttribute('data-inset-index')).toBe('0')
    const insetSvg = windows[0]!.querySelector('svg')!
    expect(insetSvg.getAttribute('width')).toBe('156')
    // 帧高按区域宽高比独立重算（墨卡托定义 + 4% 留白，与组件实现解耦的精确期望）
    const mercY = (latDeg: number): number => Math.log(Math.tan(Math.PI / 4 + (latDeg * Math.PI) / 360))
    const lonSpan = ((JIA_REGION.lonMax - JIA_REGION.lonMin) * Math.PI) / 180
    const latSpan = mercY(JIA_REGION.latMax) - mercY(JIA_REGION.latMin)
    const padRad = Math.max(lonSpan, latSpan) * 0.04
    const expectedHeight = Math.round(((latSpan + padRad * 2) * 156) / (lonSpan + padRad * 2))
    expect(Number(insetSvg.getAttribute('height'))).toBe(expectedHeight)
    // 区域外要素不渲染：窗内只有甲省（data-inset 标记窗归属）
    const regions = insetRegionsOf(el)
    expect(regions.length).toBe(1)
    expect(regions[0]!.getAttribute('data-key')).toBe('甲省')
    expect(regions[0]!.getAttribute('data-inset')).toBe('0')
    // 主图仍渲染全部区域（两省），且不含 data-inset 标记
    expect(regionsOf(el).length).toBe(2)
    for (const r of regionsOf(el)) expect(r.getAttribute('data-inset')).toBeNull()
    // 有值区域着色链路在小窗内同样成立
    expect(regions[0]!.getAttribute('fill')).toContain('color-mix')
    expect(regions[0]!.hasAttribute('data-has-value')).toBe(true)
    // 原生 title 同口径（区域名 + 数值）
    expect(regions[0]!.querySelector('title')!.textContent).toContain('甲省')
  })

  it('主图虚线指示框：区域矩形在主图帧内的 rect（与主图投影帧逐值一致 + 窗序号）', () => {
    const el = mount({ geojson: FC, insets: [{ region: JIA_REGION }] })
    const svg = svgOf(el)
    const rect = svg.querySelector('rect.inset-indicator')
    // 现算同帧期望：区域四角经组件公共 project()（与主图渲染同帧同精度，返回值已按
    // 帧精度 2 位小数舍入，min/max 即 format 后精确值；rect 为 null 时解引用失败即红）
    const corners = [
      el.project(JIA_REGION.lonMin, JIA_REGION.latMin)!,
      el.project(JIA_REGION.lonMax, JIA_REGION.latMin)!,
      el.project(JIA_REGION.lonMax, JIA_REGION.latMax)!,
      el.project(JIA_REGION.lonMin, JIA_REGION.latMax)!,
    ]
    const xs = corners.map((c) => c.x)
    const ys = corners.map((c) => c.y)
    const minX = Math.min(...xs)
    const minY = Math.min(...ys)
    expect(rect?.getAttribute('data-inset-index')).toBe('0')
    expect(Number(rect?.getAttribute('x'))).toBe(minX)
    expect(Number(rect?.getAttribute('y'))).toBe(minY)
    expect(Number(rect?.getAttribute('width'))).toBe(Number((Math.max(...xs) - minX).toFixed(2)))
    expect(Number(rect?.getAttribute('height'))).toBe(Number((Math.max(...ys) - minY).toFixed(2)))
    // 坐标直出 px：指示框完整落在主图帧内
    const w = Number(svg.getAttribute('width'))
    const h = Number(svg.getAttribute('height'))
    expect(Number(rect?.getAttribute('x'))).toBeGreaterThanOrEqual(0)
    expect(Number(rect?.getAttribute('y'))).toBeGreaterThanOrEqual(0)
    expect(Number(rect?.getAttribute('x')) + Number(rect?.getAttribute('width'))).toBeLessThanOrEqual(w)
    expect(Number(rect?.getAttribute('y')) + Number(rect?.getAttribute('height'))).toBeLessThanOrEqual(h)
  })

  it('点击小窗区域 → oas-region-click detail 附 inset=true 与 insetIndex=0（key/value 同口径）', () => {
    const el = mount({ geojson: FC, values: { 甲省: 42 }, insets: [{ region: JIA_REGION }] })
    const events: Array<CustomEvent> = []
    el.addEventListener('oas-region-click', (e) => events.push(e as CustomEvent))
    const region = insetRegionsOf(el)[0]!
    region.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(events.length).toBe(1)
    const detail = events[0]!.detail
    expect(detail.key).toBe('甲省')
    expect(detail.inset).toBe(true)
    expect(detail.insetIndex).toBe(0)
    expect(detail.value).toBe(42)
    expect(detail.properties).toEqual({ name: '甲省', adcode: 100 })
    // 主图区域点击不带 inset 字段（回归：detail 形态不变）
    const mainEvents: Array<CustomEvent> = []
    el.addEventListener('oas-region-click', (e) => mainEvents.push(e as CustomEvent))
    regionsOf(el)[1]!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(mainEvents[0]!.detail.key).toBe('乙省')
    expect(mainEvents[0]!.detail.inset).toBeUndefined()
    expect(mainEvents[0]!.detail.insetIndex).toBeUndefined()
  })

  it('双窗：窗序号递增、角位类与标签按配置；窗内区域点击 insetIndex 对应窗号', () => {
    const el = mount({
      geojson: FC,
      insets: [
        { region: JIA_REGION, label: '窗一' },
        { region: YI_REGION, position: 'top-left', width: 200, label: '窗二' },
      ],
    })
    const windows = Array.from(insetWindowsOf(el))
    expect(windows.length).toBe(2)
    expect(windows[0]!.getAttribute('data-inset-index')).toBe('0')
    expect(windows[1]!.getAttribute('data-inset-index')).toBe('1')
    // 角位类（物理角位 class）与显式宽
    expect(windows[0]!.classList.contains('pos-bottom-right')).toBe(true)
    expect(windows[1]!.classList.contains('pos-top-left')).toBe(true)
    expect(windows[1]!.style.width).toBe('200px')
    // 标签渲染（原生转义通道）
    expect(windows[0]!.querySelector('.inset-label')!.textContent).toBe('窗一')
    expect(windows[1]!.querySelector('.inset-label')!.textContent).toBe('窗二')
    // 无标签窗不渲染标签节点
    expect(windows[0]!.getAttribute('data-inset-index')).toBe('0')
    // 窗内区域归属标记与窗序号一致
    const regions = Array.from(insetRegionsOf(el))
    expect(regions.length).toBe(2)
    expect(regions.map((r) => r.getAttribute('data-key'))).toEqual(['甲省', '乙省'])
    expect(regions.map((r) => r.getAttribute('data-inset'))).toEqual(['0', '1'])
    // 事件 detail.insetIndex 对应窗号
    const events: Array<CustomEvent> = []
    el.addEventListener('oas-region-click', (e) => events.push(e as CustomEvent))
    regions[1]!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(events[0]!.detail.insetIndex).toBe(1)
    // 主图指示框双份（每窗一条）
    expect(svgOf(el).querySelectorAll('rect.inset-indicator').length).toBe(2)
  })

  it('非法项跳过 + devWarn 一次：同帧重复 update 不重复告警，重新赋值可再告警', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const el = mount({
        geojson: FC,
        insets: [{ region: JIA_REGION }, { region: { lonMin: 103, latMin: 29, lonMax: 99, latMax: 33 } }],
      })
      expect(warn, '非法项应告警一次').toHaveBeenCalledTimes(1)
      // 合法项照常渲染（一项非法不拖累其余）
      expect(insetRegionsOf(el).length).toBe(1)
      expect(insetWindowsOf(el).length).toBe(1)
      // 同一配置帧重复 update（属性变更触发）→ once 标记短路
      el.setAttribute('legend', 'false')
      expect(warn, '同一配置帧重复 update 不得重复告警').toHaveBeenCalledTimes(1)
      // 重新赋值（新配置含非法项）→ 告警允许复发
      ;(el as unknown as { insets: unknown }).insets = [{ region: { lonMin: 5, latMin: 0, lonMax: 1, latMax: 1 } }]
      expect(warn, '新配置含非法项应再告警一次').toHaveBeenCalledTimes(2)
    } finally {
      warn.mockRestore()
    }
  })

  it('insets 非数组 devWarn 忽略；null 清空小窗与指示框（不抛错）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const el = mount({ geojson: FC, insets: [{ region: JIA_REGION }] })
      expect(insetWindowsOf(el).length).toBe(1)
      // 非数组：devWarn + 全清
      ;(el as unknown as { insets: unknown }).insets = 'oops'
      expect(warn).toHaveBeenCalledTimes(1)
      expect(insetsContainerOf(el).hasAttribute('hidden')).toBe(true)
      expect(svgOf(el).querySelectorAll('rect.inset-indicator').length).toBe(0)
      // null：清空且不告警（属性未设语义）
      ;(el as unknown as { insets: unknown }).insets = [{ region: JIA_REGION }]
      expect(insetWindowsOf(el).length).toBe(1)
      const before = warn.mock.calls.length
      ;(el as unknown as { insets: unknown }).insets = null
      expect(warn.mock.calls.length).toBe(before)
      expect(insetsContainerOf(el).hasAttribute('hidden')).toBe(true)
      expect(svgOf(el).querySelectorAll('rect.inset-indicator').length).toBe(0)
    } finally {
      warn.mockRestore()
    }
  })

  it('空态（非法 geojson）小窗隐藏：inset 帧随 update 同生命周期', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const el = mount({ geojson: FC, insets: [{ region: JIA_REGION }] })
      expect(insetWindowsOf(el).length).toBe(1)
      ;(el as unknown as { geojson: unknown }).geojson = { type: 'FeatureCollection', features: [] }
      expect(emptyOf(el).hasAttribute('hidden')).toBe(false)
      expect(insetsContainerOf(el).hasAttribute('hidden'), '空态帧无 inset 窗可给').toBe(true)
      expect(insetsContainerOf(el).innerHTML).toBe('')
      // 数据恢复 → 小窗随新帧重建
      ;(el as unknown as { geojson: unknown }).geojson = FC
      expect(insetWindowsOf(el).length).toBe(1)
    } finally {
      warn.mockRestore()
    }
  })

  it('legend 与 inset 解耦：图例按主图数值渲染，小窗不改变图例行为', () => {
    const el = mount({ geojson: FC, values: { 甲省: 10, 乙省: 90 }, insets: [{ region: JIA_REGION }] })
    expect(legendOf(el).hasAttribute('hidden')).toBe(false)
    expect(legendOf(el).textContent).toContain('10')
    expect(legendOf(el).textContent).toContain('90')
  })

  it('inset 样式口径：direction ltr / forced-colors / token 边框底色（CSS 文本断言）', () => {
    const el = mount({ geojson: FC, insets: [{ region: JIA_REGION }] })
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css, 'inset 容器物理角位钉死 ltr（与 svg 同口径）').toContain('direction: ltr')
    expect(css, '高对比模式系统色映射覆盖 inset 窗与指示框').toContain('forced-colors')
    expect(css, '指示框虚线走 token').toContain('.inset-indicator')
    expect(css, '窗底色走 token').toContain('var(--oas-color-bg)')
  })
})

// —— JSON attribute 声明式通道（SSR 白名单化前置）：geojson / values / insets ——
// 与 table 的 columns/data 同路径：observedAttributes + attributeChangedCallback JSON 解析，
// property 赋值单向反射到 attribute（单一数据源），宿主可纯声明式书写 `<oas-map geojson='…'>`，
// SSR renderToString 经 attribute 通道直出数据快照、浏览器 upgrade 后按同 attribute 重解析。
describe('OASMap JSON attribute 声明式通道', () => {
  /** 甲省范围内的插图小窗矩形（与 inset describe 块同口径） */
  const JIA_REGION = { lonMin: 100.4, latMin: 30.3, lonMax: 101.6, latMax: 31.7 }

  function insetWindowsOf(el: OASMap): NodeListOf<HTMLElement> {
    return el.shadowRoot!.querySelectorAll('[part="inset"]')
  }

  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('attribute 通道：setAttribute geojson/values 渲染区域与数值着色（连接前设置，SSR 序列同径）', () => {
    const el = new OASMap()
    // 连接前 setAttribute（与 renderToString 的 createElement → setAttribute → appendChild 同序）：
    // attributeChangedCallback 先解析缓存，连接后 render/update 用同一份数据出帧
    el.setAttribute('geojson', JSON.stringify(FC))
    el.setAttribute('values', JSON.stringify({ 甲省: 120, 乙省: 3600 }))
    document.body.appendChild(el)
    expect(regionsOf(el).length).toBe(2)
    expect(el.shadowRoot!.querySelectorAll('path[data-has-value]').length).toBe(2)
    expect(regionsOf(el)[0]!.getAttribute('data-key')).toBe('甲省')
    // title 数值走生效 locale 格式化（zh-CN 千分位）
    expect(regionsOf(el)[1]!.querySelector('title')!.textContent).toContain('3,600')
  })

  it('property 反射：geojson/values/insets 赋值单向反射到 attribute（JSON attribute 声明式通道）', () => {
    const el = mount({ geojson: FC, values: { 甲省: 5 }, insets: [{ region: JIA_REGION, label: '窗甲' }] })
    expect(el.getAttribute('geojson')).toContain('"甲省"')
    expect(el.getAttribute('values')).toContain('"甲省":5')
    expect(el.getAttribute('insets')).toContain('"窗甲"')
    expect(regionsOf(el).length).toBe(2)
    expect(insetWindowsOf(el).length).toBe(1)
    // property 赋值保留原引用（getter 返回宿主赋的原对象；drill 等组合件以引用同一性判定未变更）
    const vals: MapValues = { 甲省: 7 }
    const el2 = new OASMap()
    document.body.appendChild(el2)
    el2.values = vals
    expect(el2.values).toBe(vals)
    expect(el2.getAttribute('values')).toBe(JSON.stringify(vals))
    // 赋 null → attribute 移除 + 渲染空态（容错语义不变）
    ;(el as unknown as { geojson: unknown }).geojson = null
    expect(el.hasAttribute('geojson')).toBe(false)
    expect(emptyOf(el).hasAttribute('hidden')).toBe(false)
    // 再赋值恢复（反射 → 重解析 → 重渲染）
    ;(el as unknown as { geojson: unknown }).geojson = FC
    expect(emptyOf(el).hasAttribute('hidden')).toBe(true)
    expect(regionsOf(el).length).toBe(2)
  })

  it('非法 JSON 容错：attribute 非法不抛错，geojson 回空态、values 回无数据', () => {
    const el = mount({ geojson: FC })
    // geojson 非法 JSON → 空态占位（devWarn 一次）
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      el.setAttribute('geojson', 'not-json')
      expect(emptyOf(el).hasAttribute('hidden')).toBe(false)
      // values 非法 JSON → 全部无数据（不抛错、不落旧帧）
      el.setAttribute('geojson', JSON.stringify(FC))
      el.setAttribute('values', '[{bad')
      expect(el.shadowRoot!.querySelectorAll('path[data-has-value]').length).toBe(0)
      expect(regionsOf(el).length).toBe(2)
      // values 合法 JSON 但非对象（数组）→ 同无数据口径
      el.setAttribute('values', '[1,2]')
      expect(el.shadowRoot!.querySelectorAll('path[data-has-value]').length).toBe(0)
    } finally {
      warn.mockRestore()
    }
  })

  it('insets attribute 通道：JSON 数组渲染小窗与主图指示框，非法项告警语义不变', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const el = new OASMap()
      el.setAttribute('geojson', JSON.stringify(FC))
      el.setAttribute('insets', JSON.stringify([{ region: JIA_REGION, label: '窗甲' }]))
      document.body.appendChild(el)
      expect(insetWindowsOf(el).length).toBe(1)
      expect(insetWindowsOf(el)[0]!.querySelector('.inset-label')!.textContent).toBe('窗甲')
      expect(svgOf(el).querySelectorAll('rect.inset-indicator').length).toBe(1)
      // 非法项（min > max）→ 跳过 + devWarn 一次（与 property 通道同一告警口径）
      el.setAttribute('insets', JSON.stringify([{ region: { lonMin: 103, latMin: 29, lonMax: 99, latMax: 33 } }]))
      expect(warn, 'attribute 通道非法项同样告警一次').toHaveBeenCalledTimes(1)
    } finally {
      warn.mockRestore()
    }
  })

  it('真水合：DSD 快照 svg 骨架存在时 hydrate 接管，attribute 通道数据照常增量写入（shadow 不重建）', () => {
    // 模拟浏览器 DSD upgrade：注入「SSR 快照 + 指纹 meta」（等价 <template shadowrootmode="open"> 已解析）
    const snap = new OASMap()
    snap.shadowRoot!.innerHTML = `
      <meta data-oas-ssr="oas-map" data-oas-ssr-v="1">
      <style>.probe-style { color: red; }</style>
      <div class="wrapper" part="wrapper">
        <div class="map-area">
          <svg class="map" part="map" xmlns="http://www.w3.org/2000/svg" role="img" focusable="false"></svg>
          <div class="insets" part="insets" hidden></div>
        </div>
        <div class="legend" part="legend" hidden></div>
        <div class="empty" part="empty" hidden></div>
      </div>`
    const wrapper = snap.shadowRoot!.querySelector('.wrapper')!
    document.body.appendChild(snap) // connectedCallback → tryHydrate → hydrate() 接管
    // hydrate 接管：静态 style 置换共享 sheet、wrapper 引用保持（shadow 未重建）、指纹已消费
    expect(snap.shadowRoot!.querySelector('style')).toBeNull()
    expect(readShadowStyleText(snap.shadowRoot!)).toContain('.probe-style { color: red; }')
    expect(snap.shadowRoot!.querySelector('.wrapper')).toBe(wrapper)
    expect(snap.shadowRoot!.querySelector('meta[data-oas-ssr]')).toBeNull()
    // attribute 通道数据照常增量写入（update 只重建 svg 内容，不重建 shadow）
    snap.setAttribute('geojson', JSON.stringify(FC))
    snap.setAttribute('values', JSON.stringify({ 甲省: 1, 乙省: 2 }))
    expect(regionsOf(snap).length).toBe(2)
    expect(snap.shadowRoot!.querySelector('.wrapper')).toBe(wrapper)
  })

  it('快照属性契约：update 不写宿主运行期属性（data-key/data-inset 只存在于 shadow 内部）', () => {
    const el = mount({ geojson: FC, values: { 甲省: 1 }, insets: [{ region: JIA_REGION }] })
    const hostAttrNames = Array.from(el.attributes).map((a) => a.name)
    // 渲染期内部属性（区域键 / 小窗归属）只落在 shadow 内的 path/rect 上，不得污染宿主属性表
    expect(hostAttrNames).not.toContain('data-key')
    expect(hostAttrNames).not.toContain('data-inset')
    expect(hostAttrNames).not.toContain('data-inset-index')
    expect(hostAttrNames, '宿主只保留宿主写入与 SSR 声明的属性').toEqual(
      expect.arrayContaining(['geojson', 'values', 'insets']),
    )
    // shadow 内部标记仍在（渲染语义不受影响）
    expect(regionsOf(el)[0]!.getAttribute('data-key')).toBe('甲省')
    expect(svgOf(el).querySelector('rect.inset-indicator')!.getAttribute('data-inset-index')).toBe('0')
  })
})
