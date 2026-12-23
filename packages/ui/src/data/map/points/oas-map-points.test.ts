import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setLocale } from '@oas-ui/i18n'
import '@oas-ui/i18n'
import { OASMap } from '../index.js' // 经子路径入口 import：副作用注册 oas-map（happy-dom 直接 new 需先定义）
import { OASMapPoints, type MapPoint } from './index.js'

/** 两省最小 GeoJSON（与 oas-map.test 同源口径：svg 520×132 帧恒定） */
const FC = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: { name: '甲省' },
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
      properties: { name: '乙省' },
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
} as never

const POINTS: MapPoint[] = [
  { lon: 101, lat: 31, value: 10, label: '甲城' },
  { lon: 111, lat: 31, label: '乙城' },
]

function mountMap(): OASMap {
  const map = new OASMap()
  map.geojson = FC
  document.body.appendChild(map)
  return map
}

function mountPoints(props: { points?: unknown; map?: unknown; colors?: unknown } = {}): OASMapPoints {
  const el = new OASMapPoints()
  const ch = el as unknown as { points: unknown; map: unknown; colors: unknown }
  if (props.points !== undefined) ch.points = props.points
  if (props.map !== undefined) ch.map = props.map
  if (props.colors !== undefined) ch.colors = props.colors
  document.body.appendChild(el)
  return el
}

function layerOf(el: OASMapPoints): HTMLElement {
  return el.shadowRoot!.querySelector('.layer')!
}

function bubblesOf(el: OASMapPoints): NodeListOf<HTMLElement> {
  return el.shadowRoot!.querySelectorAll('.bubble')
}

describe('OASMapPoints', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
    vi.restoreAllMocks()
  })

  it('注册为 oas-map-points', () => {
    expect(customElements.get('oas-map-points')).toBe(OASMapPoints)
  })

  it('map 已渲染帧上赋值：气泡按 project 定位（px 内联 left/top + 尺寸）', () => {
    const map = mountMap()
    const el = mountPoints({ points: POINTS, map })
    const bubbles = bubblesOf(el)
    expect(bubbles.length).toBe(2)
    // 与地图同帧投影：project(101,31) 应与组件公共方法一致
    const expectPos = map.project(101, 31)!
    const style = bubbles[0]!.style
    expect(style.left).toBe(`${expectPos.x}px`)
    expect(style.top).toBe(`${expectPos.y}px`)
    // value=10 / extent(10, undefined→无第二 value) —— 第二个点无 value，extent 不成立 → 中档 12px
    const size = Number.parseFloat(style.width)
    expect(size).toBe(24) // 2r，r=12 中档
    expect(style.width).toBe(style.height)
  })

  it('value 线性半径：两点有值时 extent 生效（min 值 6px 档、max 值 18px 档）', () => {
    const map = mountMap()
    const el = mountPoints({
      points: [
        { lon: 101, lat: 31, value: 0 },
        { lon: 111, lat: 31, value: 100 },
      ],
      map,
    })
    const bubbles = bubblesOf(el)
    expect(Number.parseFloat(bubbles[0]!.style.width)).toBe(12) // 2×6
    expect(Number.parseFloat(bubbles[1]!.style.width)).toBe(36) // 2×18
  })

  it('填充色走 color-mix token 表达式族；title/aria-label 承载 label + value（转义）', () => {
    const map = mountMap()
    const el = mountPoints({ points: [{ lon: 101, lat: 31, value: 0, label: '甲"城"&<b>' }], map })
    const bubble = bubblesOf(el)[0]!
    // happy-dom 对含 color-mix() 的 shorthand（style.background）不回读——断言 style attr 原文
    expect(bubble.getAttribute('style')).toContain('background:color-mix(in srgb, var(--oas-color-primary)')
    expect(bubble.getAttribute('title')).toBe('甲"城"&<b> 0')
    expect(bubble.getAttribute('aria-label')).toBe('甲"城"&<b> 0')
    // 引号转义：attribute 值不被拆断（title 含完整文本）
    expect(bubble.getAttribute('title')).toContain('"')
  })

  it('map 未绑定 / 未渲染帧：覆盖层空态（无气泡，不抛错）；render 事件后出现', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    // 未绑定 map
    const el = mountPoints({ points: POINTS })
    expect(bubblesOf(el).length).toBe(0)
    // 绑定未注入数据的 map（空态帧，无 render 事件）
    const emptyMap = new OASMap()
    document.body.appendChild(emptyMap)
    ;(el as unknown as { map: unknown }).map = emptyMap
    expect(bubblesOf(el).length).toBe(0)
    // 数据注入后地图渲染 → render 事件 → 气泡出现
    emptyMap.geojson = FC
    await new Promise((r) => setTimeout(r, 0))
    expect(bubblesOf(el).length).toBe(2)
    expect(warn).not.toHaveBeenCalled()
  })

  it('map 渲染帧变化（数据换新）：气泡跟随新帧重定位', async () => {
    const map = mountMap()
    const el = mountPoints({ points: POINTS, map })
    const before = bubblesOf(el)[0]!.style.left
    // 换一份数据（投影帧重建）→ render 事件 → 重定位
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
    map.geojson = fc2 as never
    await new Promise((r) => setTimeout(r, 0))
    const expectPos = map.project(101, 31)!
    expect(bubblesOf(el)[0]!.style.left).toBe(`${expectPos.x}px`)
    expect(bubblesOf(el)[0]!.style.left).not.toBe(before)
  })

  it('非法 points：逐项剔除 + devWarn once；非数组按空态', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const map = mountMap()
    const el = mountPoints({
      points: [{ lon: 101, lat: 31 }, 'bad', null, { lat: 1 }] as unknown as MapPoint[],
      map,
    })
    expect(bubblesOf(el).length).toBe(1)
    expect(warn).toHaveBeenCalledTimes(1)
    // 再注入非法（once 已警，不再重复）
    ;(el as unknown as { points: unknown }).points = ['x'] as unknown as MapPoint[]
    expect(bubblesOf(el).length).toBe(0)
    expect(warn).toHaveBeenCalledTimes(1)
    // 非数组：空态不告警
    ;(el as unknown as { points: unknown }).points = 'bad' as unknown as MapPoint[]
    expect(bubblesOf(el).length).toBe(0)
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it('非法 map 输入：devWarn + 解绑空态；不抛错', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const el = mountPoints({ points: POINTS, map: 'bad' as unknown as OASMap })
    expect(el.map).toBeNull()
    expect(bubblesOf(el).length).toBe(0)
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it('换绑 map：旧监听解绑（旧 map 重渲染不再驱动），新 map 生效', async () => {
    const mapA = mountMap()
    const el = mountPoints({ points: POINTS, map: mapA })
    expect(bubblesOf(el).length).toBe(2)
    const mapB = mountMap()
    ;(el as unknown as { map: unknown }).map = mapB
    // mapB 已是渲染帧 → 立即按 mapB 帧定位
    const expectPosB = mapB.project(101, 31)!
    expect(bubblesOf(el)[0]!.style.left).toBe(`${expectPosB.x}px`)
    // mapA 后续重绘不再驱动（监听已解绑）：mapA 换数据 → 气泡 left 不变
    const leftAtBind = bubblesOf(el)[0]!.style.left
    mapA.geojson = {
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
    } as never
    await new Promise((r) => setTimeout(r, 0))
    expect(bubblesOf(el)[0]!.style.left).toBe(leftAtBind)
  })

  it('断开重连：onReconnect 重绑 oas-map-render 监听（重挂后地图重渲染气泡跟随新帧）', async () => {
    const map = mountMap()
    const el = mountPoints({ points: POINTS, map })
    expect(bubblesOf(el).length).toBe(2)
    const leftBefore = bubblesOf(el)[0]!.style.left
    el.remove()
    document.body.appendChild(el)
    // shadow 不重建（骨架保留），update 重绘气泡（帧未变，坐标同前）
    expect(layerOf(el).localName, '重挂后覆盖层骨架保留').toBe('div')
    expect(bubblesOf(el).length).toBe(2)
    // 重挂后地图重渲染（数据换新重建投影帧）→ 重绑的监听驱动气泡跟随新帧坐标（非旧帧残留）
    map.geojson = {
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
    } as never
    await new Promise((r) => setTimeout(r, 0))
    const expectPos = map.project(101, 31)!
    expect(bubblesOf(el)[0]!.style.left, '重挂后气泡应跟随新帧坐标').toBe(`${expectPos.x}px`)
    expect(bubblesOf(el)[0]!.style.left, '新帧坐标应与断开前不同（非旧帧残留）').not.toBe(leftBefore)
  })

  it('colors property 覆盖端点进表达式；非法输入 devWarn + 回退', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const map = mountMap()
    const el = mountPoints({
      points: [{ lon: 101, lat: 31, value: 0 }],
      map,
      colors: ['#111', '#222'],
    })
    expect(bubblesOf(el)[0]!.getAttribute('style')).toContain('background:color-mix(in srgb, #222 25%, #111)')
    ;(el as unknown as { colors: unknown }).colors = 'bad' as unknown as [string, string]
    expect(el.colors).toBeNull()
    expect(warn).toHaveBeenCalledTimes(1)
    expect(bubblesOf(el)[0]!.getAttribute('style')).toContain('background:color-mix(in srgb, var(--oas-color-primary)')
  })

  it('空 points 数组：覆盖层空态不抛错', () => {
    const map = mountMap()
    const el = mountPoints({ points: [], map })
    expect(bubblesOf(el).length).toBe(0)
    expect(layerOf(el).childElementCount).toBe(0)
  })

  it('aria-label 属性：宿主显式命名写覆盖层（缺省不占名）', () => {
    const map = mountMap()
    const el = mountPoints({ points: POINTS, map })
    expect(layerOf(el).hasAttribute('aria-label')).toBe(false)
    el.setAttribute('aria-label', '城市点位')
    expect(layerOf(el).getAttribute('aria-label')).toBe('城市点位')
    el.removeAttribute('aria-label')
    expect(layerOf(el).hasAttribute('aria-label')).toBe(false)
  })
})
