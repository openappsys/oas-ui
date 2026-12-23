import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setLocale, registerLocale } from '@oas-ui/i18n'
import en from '@oas-ui/i18n/en'
import de from '@oas-ui/i18n/de'
import '@oas-ui/i18n'
import { OASMap } from './index.js'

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
  props: { geojson?: unknown; values?: unknown; colors?: unknown } = {},
  attrs: Record<string, string> = {},
): OASMap {
  const el = new OASMap()
  // 容错用例会注入非法输入（string / 畸形对象），helper 侧放宽通道类型
  const ch = el as unknown as { geojson: unknown; values: unknown; colors: unknown }
  if (props.geojson !== undefined) ch.geojson = props.geojson
  if (props.values !== undefined) ch.values = props.values
  if (props.colors !== undefined) ch.colors = props.colors
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  document.body.appendChild(el)
  return el
}

function svgOf(el: OASMap): SVGSVGElement {
  return el.shadowRoot!.querySelector('svg')!
}

function regionsOf(el: OASMap): NodeListOf<SVGPathElement> {
  return el.shadowRoot!.querySelectorAll('svg .region')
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
