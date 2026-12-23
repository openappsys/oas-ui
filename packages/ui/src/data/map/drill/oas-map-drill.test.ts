import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setLocale } from '@oas-ui/i18n'
import '@oas-ui/i18n'
import { OASMap, type MapValues } from '../oas-map.js'
import { OASMapDrill, type MapDrillRegionClickDetail } from './index.js'
import type { GeoFeatureCollection } from '../map-geometry.js'

/** 两省最小 GeoJSON（Polygon + MultiPolygon），与 oas-map.test 同源口径 */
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
} as unknown as GeoFeatureCollection

/** 单区 GeoJSON（第二下钻目标层 / 换新根层fixture，与 CITY_FC 可区分——验证旧响应不嫁接） */
const TOWN_FC = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: { name: '乙区' },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [110.1, 30.1],
            [111.1, 30.1],
            [111.1, 31.1],
            [110.1, 31.1],
            [110.1, 30.1],
          ],
        ],
      },
    },
  ],
} as unknown as GeoFeatureCollection

/** 单市 GeoJSON（下钻目标层） */
const CITY_FC = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: { name: '甲市' },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [100.1, 30.1],
            [101.1, 30.1],
            [101.1, 31.1],
            [100.1, 31.1],
            [100.1, 30.1],
          ],
        ],
      },
    },
  ],
} as unknown as GeoFeatureCollection

function mount(
  props: { geojson?: unknown; values?: unknown; colors?: unknown; loadLevel?: unknown } = {},
  attrs: Record<string, string> = {},
): OASMapDrill {
  const el = new OASMapDrill()
  const ch = el as unknown as {
    geojson: unknown
    values: unknown
    colors: unknown
    loadLevel: unknown
  }
  if (props.geojson !== undefined) ch.geojson = props.geojson
  if (props.values !== undefined) ch.values = props.values
  if (props.colors !== undefined) ch.colors = props.colors
  if (props.loadLevel !== undefined) ch.loadLevel = props.loadLevel
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  document.body.appendChild(el)
  return el
}

function innerMapOf(el: OASMapDrill): OASMap {
  return el.shadowRoot!.querySelector('oas-map')!
}

function breadcrumbOf(el: OASMapDrill): HTMLElement {
  return el.shadowRoot!.querySelector('.breadcrumb')!
}

function crumbButtonsOf(el: OASMapDrill): NodeListOf<HTMLButtonElement> {
  return el.shadowRoot!.querySelectorAll('.crumb-btn')
}

function backBtnOf(el: OASMapDrill): HTMLButtonElement {
  return el.shadowRoot!.querySelector('.back')!
}

function holderOf(el: OASMapDrill): HTMLElement {
  return el.shadowRoot!.querySelector('.map-holder')!
}

/** 从内部地图点击区域（直接派发模拟 oas-region-click——drill 侧消费逻辑是本组件测试对象） */
function clickRegion(
  map: OASMap,
  key: string,
  properties: Record<string, unknown> | null,
  value: number | null = null,
): void {
  map.dispatchEvent(
    new CustomEvent('oas-region-click', {
      bubbles: true,
      composed: true,
      detail: { key, properties, value },
    }),
  )
}

/** rAF 立即同步执行（等价「下一帧」，让切级过渡类挂卸在本测试内可见） */
function stubRafSync(): void {
  vi.stubGlobal('requestAnimationFrame', ((cb: FrameRequestCallback) => {
    cb(0)
    return 1
  }) as typeof requestAnimationFrame)
}

describe('OASMapDrill', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('注册为 oas-map-drill；内部 oas-map 随子路径入口注册', () => {
    expect(customElements.get('oas-map-drill')).toBe(OASMapDrill)
    expect(customElements.get('oas-map')).toBe(OASMap)
  })

  it('根层渲染：geojson/values 注入内部地图；面包屑与返回钮在根层隐藏', () => {
    const el = mount({ geojson: FC, values: { 甲省: 5 }, loadLevel: () => Promise.resolve(null) })
    const map = innerMapOf(el)
    expect(map.geojson).toEqual(FC)
    expect(map.values).toEqual({ 甲省: 5 })
    expect(breadcrumbOf(el).hidden).toBe(true)
    expect(backBtnOf(el).hidden).toBe(true)
    expect(map.hasAttribute('aria-busy')).toBe(false)
  })

  it('透传属性：region-key / bins / legend / locale 原样下发内部地图；缺省时移除', () => {
    const el = mount(
      { geojson: FC, loadLevel: () => Promise.resolve(null) },
      { 'region-key': 'adcode', bins: '5', legend: 'false', locale: 'de-DE' },
    )
    const map = innerMapOf(el)
    expect(map.getAttribute('region-key')).toBe('adcode')
    expect(map.getAttribute('bins')).toBe('5')
    expect(map.getAttribute('legend')).toBe('false')
    expect(map.getAttribute('locale')).toBe('de-DE')
    el.removeAttribute('bins')
    expect(map.hasAttribute('bins')).toBe(false)
  })

  it('loadLevel 成功：压栈换级（内部地图切换数据 + values 重置）+ 面包屑追加', async () => {
    stubRafSync()
    const el = mount({
      geojson: FC,
      values: { 甲省: 5 },
      loadLevel: () => Promise.resolve(CITY_FC),
    })
    clickRegion(innerMapOf(el), '甲省', { name: '甲省', adcode: 100 })
    // loadLevel microtask 结算
    await Promise.resolve()
    await Promise.resolve()
    const map = innerMapOf(el)
    expect(map.geojson).toEqual(CITY_FC)
    expect(map.values).toBeNull()
    expect(el.values).toBeNull()
    // 面包屑出现：根 + 当前层（当前层为静态文本不可点）
    expect(breadcrumbOf(el).hidden).toBe(false)
    const buttons = crumbButtonsOf(el)
    expect(buttons.length).toBe(1)
    expect(buttons[0]!.textContent).toBe('全部')
    expect(el.shadowRoot!.querySelector('.crumb-current')!.textContent).toBe('甲省')
    expect(backBtnOf(el).hidden).toBe(false)
  })

  it('下钻成功后 re-dispatch oas-region-click：detail 附 level（= 新层级），不再让内部事件穿出（无双收）', async () => {
    stubRafSync()
    const el = mount({ geojson: FC, loadLevel: () => Promise.resolve(CITY_FC) })
    const events: CustomEvent[] = []
    el.addEventListener('oas-region-click', (e) => events.push(e as CustomEvent))
    clickRegion(innerMapOf(el), '甲省', { name: '甲省' }, 5)
    await Promise.resolve()
    await Promise.resolve()
    // 恰好一次（内部穿出被 stopPropagation 拦截，re-dispatch 从 drill 边界派发）
    expect(events.length).toBe(1)
    const d = events[0]!.detail as MapDrillRegionClickDetail
    expect(d.key).toBe('甲省')
    expect(d.properties).toEqual({ name: '甲省' })
    expect(d.value, 'map 原始 detail 的 value 透传').toBe(5)
    expect(d.level, '下钻成功 level = 新层级索引 1').toBe(1)
    // bubbles + composed：可穿出 drill 自身 shadow（宿主在任意深度可监听）
    expect(events[0]!.bubbles).toBe(true)
    expect(events[0]!.composed).toBe(true)
  })

  it('loadLevel 返回 null：保持现状（数据/栈/面包屑不变）+ devWarn 一次 + 派发 level=原层', async () => {
    stubRafSync()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const el = mount({ geojson: FC, loadLevel: () => Promise.resolve(null) })
    const received: MapDrillRegionClickDetail[] = []
    el.addEventListener('oas-region-click', (e) => received.push((e as CustomEvent).detail))
    clickRegion(innerMapOf(el), '甲省', { name: '甲省' })
    await Promise.resolve()
    await Promise.resolve()
    expect(innerMapOf(el).geojson).toEqual(FC)
    expect(breadcrumbOf(el).hidden).toBe(true)
    expect(received.length).toBe(1)
    expect(received[0]!.level).toBe(0)
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it('loadLevel 抛错：保持现状 + devWarn（错误信息入告警），不抛出未处理异常', async () => {
    stubRafSync()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const el = mount({
      geojson: FC,
      loadLevel: () => Promise.reject(new Error('network down')),
    })
    clickRegion(innerMapOf(el), '甲省', { name: '甲省' })
    await Promise.resolve()
    await Promise.resolve()
    expect(innerMapOf(el).geojson).toEqual(FC)
    expect(breadcrumbOf(el).hidden).toBe(true)
    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0]?.[0])).toContain('loadLevel 抛错')
  })

  it('loadLevel 返回非法 GeoJSON：devWarn + 保持现状', async () => {
    stubRafSync()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const el = mount({
      geojson: FC,
      loadLevel: () => Promise.resolve({ type: 'FeatureCollection', features: [] } as never),
    })
    clickRegion(innerMapOf(el), '甲省', { name: '甲省' })
    await Promise.resolve()
    await Promise.resolve()
    expect(innerMapOf(el).geojson).toEqual(FC)
    expect(breadcrumbOf(el).hidden).toBe(true)
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it('loadLevel 缺失：devWarn once（第二次点击不再告警），不换级不派发', async () => {
    stubRafSync()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const el = mount({ geojson: FC })
    const received: unknown[] = []
    el.addEventListener('oas-region-click', (e) => received.push((e as CustomEvent).detail))
    clickRegion(innerMapOf(el), '甲省', { name: '甲省' })
    await Promise.resolve()
    expect(warn).toHaveBeenCalledTimes(1)
    expect(received.length).toBe(0)
    clickRegion(innerMapOf(el), '乙省', { name: '乙省' })
    await Promise.resolve()
    expect(warn).toHaveBeenCalledTimes(1)
    expect(received.length).toBe(0)
    expect(innerMapOf(el).geojson).toEqual(FC)
  })

  it('loadLevel pending：地图挂 loading 视觉态（data-loading + aria-busy + spinner），结算后解除', async () => {
    let resolveLoad!: () => void
    const el = mount({
      geojson: FC,
      loadLevel: () =>
        new Promise<GeoFeatureCollection | null>((resolve) => {
          resolveLoad = () => resolve(CITY_FC)
        }),
    })
    clickRegion(innerMapOf(el), '甲省', { name: '甲省' })
    // pending 期间：loading 视觉态
    expect(holderOf(el).hasAttribute('data-loading')).toBe(true)
    expect(holderOf(el).getAttribute('aria-busy')).toBe('true')
    expect((el.shadowRoot!.querySelector('.spinner') as HTMLElement)!.hidden).toBe(false)
    resolveLoad()
    await Promise.resolve()
    await Promise.resolve()
    expect(holderOf(el).hasAttribute('data-loading')).toBe(false)
    expect(holderOf(el).getAttribute('aria-busy')).toBe('false')
    expect((el.shadowRoot!.querySelector('.spinner') as HTMLElement)!.hidden).toBe(true)
  })

  it('并发守卫：旧响应后到不覆盖新层级（快速连点两个区域按最新请求结算）', async () => {
    stubRafSync()
    const gates: Array<() => void> = []
    const el = mount({
      geojson: FC,
      loadLevel: (key: string) =>
        new Promise<GeoFeatureCollection | null>((resolve) => {
          gates.push(() => resolve(key === '甲省' ? CITY_FC : null))
        }),
    })
    clickRegion(innerMapOf(el), '甲省', { name: '甲省' })
    clickRegion(innerMapOf(el), '乙省', { name: '乙省' })
    // 旧请求先结算（结果有效 CITY_FC）——必须被守卫丢弃
    gates[0]!()
    await Promise.resolve()
    await Promise.resolve()
    // 新请求结算（null）→ 保持乙省所在的根层
    gates[1]!()
    await Promise.resolve()
    await Promise.resolve()
    expect(innerMapOf(el).geojson).toEqual(FC)
    expect(breadcrumbOf(el).hidden).toBe(true)
  })

  it('pending 中回跳：回跳瞬间作废在途响应并解除 loading（不等旧响应到达，三件套不悬挂）', async () => {
    stubRafSync()
    const gates: Array<() => void> = []
    const el = mount({
      geojson: FC,
      loadLevel: () =>
        new Promise<GeoFeatureCollection | null>((resolve) => {
          const index = gates.length
          gates.push(() => resolve(index === 0 ? CITY_FC : TOWN_FC))
        }),
    })
    // 第一次下钻成功到「甲省」层（栈深 2，面包屑出现）
    clickRegion(innerMapOf(el), '甲省', { name: '甲省' })
    gates[0]!()
    await Promise.resolve()
    await Promise.resolve()
    expect(breadcrumbOf(el).hidden).toBe(false)
    // 第二次下钻 pending（响应门控不放开）
    clickRegion(innerMapOf(el), '甲市', { name: '甲市' })
    expect(holderOf(el).hasAttribute('data-loading')).toBe(true)
    expect(holderOf(el).getAttribute('aria-busy')).toBe('true')
    expect((el.shadowRoot!.querySelector('.spinner') as HTMLElement)!.hidden).toBe(false)
    // pending 中点「返回上一级」→ 回跳 = 放弃在途加载：loading 三件套应瞬间解除
    // （不等旧响应到达；面包屑隐藏、底图回省级数据）
    backBtnOf(el).click()
    expect(breadcrumbOf(el).hidden).toBe(true)
    expect(innerMapOf(el).geojson).toEqual(FC)
    expect(holderOf(el).hasAttribute('data-loading'), '回跳瞬间 loading 应解除（不等旧响应）').toBe(false)
    expect(holderOf(el).getAttribute('aria-busy')).toBe('false')
    expect((el.shadowRoot!.querySelector('.spinner') as HTMLElement)!.hidden).toBe(true)
    // 旧响应迟到到达：epoch 失配 → 守卫丢弃（不嫁接回跳层），loading 保持已解除态
    gates[1]!()
    await Promise.resolve()
    await Promise.resolve()
    expect(breadcrumbOf(el).hidden, '旧响应不得嫁接回跳后的层级栈').toBe(true)
    expect(holderOf(el).hasAttribute('data-loading'), '旧响应到达后 loading 仍应为解除态').toBe(false)
    expect(holderOf(el).getAttribute('aria-busy')).toBe('false')
    expect((el.shadowRoot!.querySelector('.spinner') as HTMLElement)!.hidden).toBe(true)
    expect(innerMapOf(el).geojson).toEqual(FC)
  })

  it('pending 中回跳 + loadLevel 永不 resolve：回跳后 loading 立即解除，无永久悬挂', async () => {
    stubRafSync()
    let calls = 0
    const el = mount({
      geojson: FC,
      loadLevel: () =>
        ++calls === 1
          ? Promise.resolve(CITY_FC)
          : // 第二次起永不 resolve（模拟宿主钩子悬挂）：回跳不得等它
            new Promise<GeoFeatureCollection | null>(() => {}),
    })
    // 第一次下钻成功到「甲省」层（栈深 2，返回钮可见）
    clickRegion(innerMapOf(el), '甲省', { name: '甲省' })
    await Promise.resolve()
    await Promise.resolve()
    expect(backBtnOf(el).hidden).toBe(false)
    // 第二次下钻：loadLevel 永不 resolve，loading 挂起
    clickRegion(innerMapOf(el), '甲市', { name: '甲市' })
    expect(holderOf(el).hasAttribute('data-loading')).toBe(true)
    // 回跳：唯一能解除 loading 的入口——不等（也不可能有）响应到达
    backBtnOf(el).click()
    expect(breadcrumbOf(el).hidden).toBe(true)
    expect(innerMapOf(el).geojson).toEqual(FC)
    expect(holderOf(el).hasAttribute('data-loading'), '钩子永不 resolve 时回跳也必须解除 loading').toBe(false)
    expect(holderOf(el).getAttribute('aria-busy')).toBe('false')
    expect((el.shadowRoot!.querySelector('.spinner') as HTMLElement)!.hidden).toBe(true)
    // 再等若干 microtask：状态稳定不回弹（无永久悬挂的直接证据）
    await Promise.resolve()
    await Promise.resolve()
    expect(holderOf(el).hasAttribute('data-loading')).toBe(false)
    expect((el.shadowRoot!.querySelector('.spinner') as HTMLElement)!.hidden).toBe(true)
  })

  it('pending 中换新 geojson：旧响应作废（不嫁接新根层栈）+ loading 解除', async () => {
    stubRafSync()
    let resolveLoad!: () => void
    const el = mount({
      geojson: FC,
      loadLevel: () =>
        new Promise<GeoFeatureCollection | null>((resolve) => {
          resolveLoad = () => resolve(CITY_FC)
        }),
    })
    clickRegion(innerMapOf(el), '甲省', { name: '甲省' })
    expect(holderOf(el).hasAttribute('data-loading')).toBe(true)
    // pending 中宿主注入新根层边界（栈重建回根层）
    el.geojson = TOWN_FC
    expect(el.geojson).toEqual(TOWN_FC)
    // 换新即作废在途请求：loading 解除（不等旧响应到达）
    expect(holderOf(el).hasAttribute('data-loading'), 'geojson 换新后 loading 应立即解除').toBe(false)
    expect(holderOf(el).getAttribute('aria-busy')).toBe('false')
    // 旧响应到达：epoch 失配 → 丢弃，不嫁接新根层（层级不污染、面包屑不出现）
    resolveLoad()
    await Promise.resolve()
    await Promise.resolve()
    expect(innerMapOf(el).geojson, '旧响应不得嫁接到新根层').toEqual(TOWN_FC)
    expect(breadcrumbOf(el).hidden).toBe(true)
    expect(holderOf(el).hasAttribute('data-loading')).toBe(false)
  })

  it('pending 中换 loadLevel 钩子：旧钩子响应作废（不嫁接）+ loading 解除，新钩子生效', async () => {
    stubRafSync()
    let resolveOld!: () => void
    const el = mount({
      geojson: FC,
      loadLevel: () =>
        new Promise<GeoFeatureCollection | null>((resolve) => {
          resolveOld = () => resolve(CITY_FC)
        }),
    })
    clickRegion(innerMapOf(el), '甲省', { name: '甲省' })
    expect(holderOf(el).hasAttribute('data-loading')).toBe(true)
    // pending 中宿主换新钩子（旧钩子在途响应失源，一并作废）
    el.loadLevel = () => Promise.resolve(TOWN_FC)
    expect(holderOf(el).hasAttribute('data-loading'), '钩子换新后 loading 应立即解除').toBe(false)
    // 旧钩子响应到达：丢弃不嫁接
    resolveOld()
    await Promise.resolve()
    await Promise.resolve()
    expect(innerMapOf(el).geojson).toEqual(FC)
    expect(breadcrumbOf(el).hidden).toBe(true)
    // 新钩子生效：再点击 → 换级到新钩子的数据（面包屑名 = 所点区域「甲省」，数据源已换新）
    clickRegion(innerMapOf(el), '甲省', { name: '甲省' })
    await Promise.resolve()
    await Promise.resolve()
    expect(breadcrumbOf(el).hidden).toBe(false)
    expect(el.shadowRoot!.querySelector('.crumb-current')!.textContent).toBe('甲省')
    expect(innerMapOf(el).geojson, '换级数据应来自新钩子').toEqual(TOWN_FC)
  })

  it('面包屑回跳任意上级：弹栈 + 缓存引用免重复 loadLevel', async () => {
    stubRafSync()
    let loadCalls = 0
    const cityValues: MapValues = { 甲市: 9 }
    const el = mount({
      geojson: FC,
      values: { 甲省: 5 },
      loadLevel: () => {
        loadCalls++
        return Promise.resolve(CITY_FC)
      },
    })
    clickRegion(innerMapOf(el), '甲省', { name: '甲省' })
    await Promise.resolve()
    await Promise.resolve()
    expect(el.values).toBeNull()
    // 宿主注入下一层 values（re-dispatch 后的既定用法）
    el.values = cityValues
    expect(innerMapOf(el).values).toBe(cityValues)
    // 回跳根层（点击面包屑首项）
    crumbButtonsOf(el)[0]!.click()
    const map = innerMapOf(el)
    expect(map.geojson).toEqual(FC)
    // 回跳层缓存 values 自恢复
    expect(map.values).toEqual({ 甲省: 5 })
    expect(el.values).toEqual({ 甲省: 5 })
    expect(breadcrumbOf(el).hidden).toBe(true)
    // 再次下钻：重新 loadLevel（深层缓存已随弹栈丢弃，无脏悬挂）
    clickRegion(map, '甲省', { name: '甲省' })
    await Promise.resolve()
    await Promise.resolve()
    expect(loadCalls).toBe(2)
  })

  it('返回上一级按钮：点击回到上一层；深层回跳后更深层级丢弃', async () => {
    stubRafSync()
    const el = mount({
      geojson: FC,
      loadLevel: (key: string) => {
        // 两个不同目标层（甲省 → 甲市；乙省 → 乙市用同一 CITY_FC 简化，label 仍区分）
        void key
        return Promise.resolve(CITY_FC)
      },
    })
    const map = innerMapOf(el)
    clickRegion(map, '甲省', { name: '甲省' })
    await Promise.resolve()
    await Promise.resolve()
    clickRegion(map, '甲市', { name: '甲市' })
    await Promise.resolve()
    await Promise.resolve()
    // 栈深 3：全部 / 甲省 / 甲市；两个可点上级
    expect(crumbButtonsOf(el).length).toBe(2)
    expect(el.shadowRoot!.querySelector('.crumb-current')!.textContent).toBe('甲市')
    // 点击「返回上一级」→ 回到甲省级
    backBtnOf(el).click()
    expect(crumbButtonsOf(el).length).toBe(1)
    expect(el.shadowRoot!.querySelector('.crumb-current')!.textContent).toBe('甲省')
    expect(backBtnOf(el).hidden).toBe(false)
    // 直接再点根层按钮 → 回根层，返回钮隐藏
    crumbButtonsOf(el)[0]!.click()
    expect(breadcrumbOf(el).hidden).toBe(true)
    expect(backBtnOf(el).hidden).toBe(true)
  })

  it('geojson 赋值重置层级栈：下钻后再注入新根层边界 → 回根层', async () => {
    stubRafSync()
    const el = mount({ geojson: FC, loadLevel: () => Promise.resolve(CITY_FC) })
    clickRegion(innerMapOf(el), '甲省', { name: '甲省' })
    await Promise.resolve()
    await Promise.resolve()
    expect(breadcrumbOf(el).hidden).toBe(false)
    el.geojson = CITY_FC
    expect(breadcrumbOf(el).hidden).toBe(true)
    expect(innerMapOf(el).geojson).toEqual(CITY_FC)
  })

  it('geojson 置 null：内层地图显式回空态（path 清空，不残留上一份数据图层）', () => {
    const el = mount({ geojson: FC, loadLevel: () => Promise.resolve(null) })
    const map = innerMapOf(el)
    expect(map.shadowRoot!.querySelectorAll('path.region').length, '注入后内层应有区域 path（两省要素）').toBe(2)
    el.geojson = null
    expect(el.geojson).toBeNull()
    expect(map.geojson).toBeNull()
    expect(map.values).toBeNull()
    expect(map.shadowRoot!.querySelectorAll('path.region').length, '置 null 后内层 path 应清空').toBe(0)
  })

  it('values / colors property 转发内部地图；非法输入 devWarn + 回退', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const el = mount({ geojson: FC, loadLevel: () => Promise.resolve(null) })
    el.values = { 甲省: 7 }
    expect(innerMapOf(el).values).toEqual({ 甲省: 7 })
    el.colors = ['#111', '#222']
    expect(innerMapOf(el).colors).toEqual(['#111', '#222'])
    // 非法输入：告警 + null 回退（不抛错）
    el.values = 'bad' as unknown as MapValues
    el.colors = 'bad' as unknown as [string, string]
    el.loadLevel = 'bad' as unknown as never
    expect(el.values).toBeNull()
    expect(el.colors).toBeNull()
    expect(el.loadLevel).toBeNull()
    expect(warn).toHaveBeenCalledTimes(3)
  })

  it('切级过渡类：换级瞬间挂 data-switching，下一帧移除（CSS 机制，reduced-motion 下无副作用）', async () => {
    let rafCb: FrameRequestCallback | null = null
    vi.stubGlobal('requestAnimationFrame', ((cb: FrameRequestCallback) => {
      rafCb = cb
      return 1
    }) as typeof requestAnimationFrame)
    const el = mount({ geojson: FC, loadLevel: () => Promise.resolve(CITY_FC) })
    clickRegion(innerMapOf(el), '甲省', { name: '甲省' })
    await Promise.resolve()
    await Promise.resolve()
    // 压暗类已挂（等下一帧移除）
    expect(holderOf(el).hasAttribute('data-switching')).toBe(true)
    rafCb!(0)
    expect(holderOf(el).hasAttribute('data-switching')).toBe(false)
  })

  it('断开重连：onReconnect 重绑点击链（移除后再挂载，下钻仍可用）', async () => {
    stubRafSync()
    const el = mount({ geojson: FC, loadLevel: () => Promise.resolve(CITY_FC) })
    el.remove()
    document.body.appendChild(el)
    clickRegion(innerMapOf(el), '甲省', { name: '甲省' })
    await Promise.resolve()
    await Promise.resolve()
    expect(breadcrumbOf(el).hidden).toBe(false)
  })

  it('未注入 geojson：空壳渲染（内部地图走自身空态），不抛错', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const el = mount({ loadLevel: () => Promise.resolve(null) })
    expect(innerMapOf(el).geojson).toBeNull()
    expect(breadcrumbOf(el).hidden).toBe(true)
    // 非法 geojson：devWarn + 空态
    el.geojson = 'bad' as unknown as GeoFeatureCollection
    expect(el.geojson).toBeNull()
    expect(warn).toHaveBeenCalled()
  })
})
