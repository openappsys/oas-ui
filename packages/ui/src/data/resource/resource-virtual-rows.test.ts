import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { OASResource } from './index.js'
import {
  LANE_ROW_H,
  LOAD_ROW_H,
  flushRaf,
  installPrototypeViewport,
  internalsOf as internals,
  laneRows,
  laneSpacers,
  loadSpacers,
  mount,
  restorePrototypeViewport,
  scrollerOf,
  serverLoadRows as loadRows,
  shadowOf,
  stubViewport,
} from './resource-test-utils.js'

// 拆分自 resource-virtual.test.ts 的纵向行窗口组（泳道/负载两区独立）：
// happy-dom 无布局、clientWidth/Height 恒 0 → 首连渲染走「回落全量」全量建行 DOM。套件在
// beforeEach 装原型级视口桩（首连即窗口化），消除 mountMany(500)/60×1096 大表用例的首帧
// 超额全量渲染；「视口高不可测 → 回落全量」用例对实例覆写 clientHeight=0（实例属性优先于
// 原型 getter）。断言逐字保留、零删改。
describe('OASResource 行虚拟化（纵向窗口，泳道/负载两区独立）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    installPrototypeViewport()
  })
  afterEach(() => {
    document.body.innerHTML = ''
    restorePrototypeViewport()
  })

  /** N 资源共用一条单日任务（时间轴 1 个 period；每资源 1 条/1 柱），stub 视口 400×180 并重算窗口 */
  const mountMany = (n: number, vh = 180): OASResource => {
    const resources = Array.from({ length: n }, (_, i) => ({ id: `r${i}`, name: `R${i}` }))
    const task = { id: 't0', name: 'T', start: '2026-03-02', end: '2026-03-02', resources: resources.map((r) => r.id) }
    const el = mount({
      scale: 'day',
      resources: JSON.stringify(resources),
      tasks: JSON.stringify([task]),
    })
    stubViewport(el, 400, vh)
    return el
  }

  it('① 视口受限：泳道/负载行数有上界（≈窗口+缓冲），spacer 撑起总高 = 全量行数 × 行模型高', () => {
    const N = 500
    const el = mountMany(N)
    const lanes = laneRows(el)
    const loads = loadRows(el)
    expect(lanes.length, '泳道行窗口化（远少于 500）').toBeLessThan(60)
    expect(lanes.length, '窗口内有行（vh 180 → 5 行 + buffer 4）').toBe(9)
    expect(loads.length, '负载行同步窗口化（两区独立窗口）').toBeLessThan(60)
    expect(lanes.length).toBeLessThan(N)
    // 滚动总高不变：spacerTop + 窗内行 × 行模型高 + spacerBottom = 全量 N 行模型高
    expect(laneSpacers(el).length, '泳道区恰两个 spacer（上/下占位）').toBe(2)
    const [lTop, lBottom] = laneSpacers(el) as [HTMLElement, HTMLElement]
    const laneSum =
      Number.parseFloat(lTop.style.height) + lanes.length * LANE_ROW_H + Number.parseFloat(lBottom.style.height)
    expect(Math.round(laneSum), '泳道区总高 = 500 × 37（行盒 + 1px 框线同式）').toBe(N * LANE_ROW_H)
    expect(loadSpacers(el).length, '负载区恰两个 spacer').toBe(2)
    const [dTop, dBottom] = loadSpacers(el) as [HTMLElement, HTMLElement]
    const loadSum =
      Number.parseFloat(dTop.style.height) + loads.length * LOAD_ROW_H + Number.parseFloat(dBottom.style.height)
    expect(Math.round(loadSum), '负载区总高 = 500 × 65').toBe(N * LOAD_ROW_H)
  })

  it('② 滚到中部：窗口覆盖可视行（spacerTop > 0）、首末行被窗口化移除、列窗口不随纵向滚动变化', async () => {
    const el = mountMany(500)
    const sc = scrollerOf(el)
    const colBefore: [number, number] = [internals(el).winColStart, internals(el).winColEnd]
    sc.scrollTop = 200 * LANE_ROW_H
    sc.dispatchEvent(new Event('scroll'))
    await flushRaf()
    // 视口顶（scrollTop 7400，扣表头偏移 ≈33）落在 r200 附近 → r200 必在窗口内
    const ids = laneRows(el).map((r) => r.dataset['resourceId'])
    expect(ids, '可视行 r200 在窗口内').toContain('r200')
    expect(ids, '首行已随窗口平移移除').not.toContain('r0')
    expect(ids, '末行不在窗口').not.toContain('r499')
    const [lTop] = laneSpacers(el) as [HTMLElement, HTMLElement]
    expect(Number.parseFloat(lTop.style.height), '顶部 spacer = 窗口首行 195 × 行高 37').toBe(7215)
    expect(
      internals(el).winLaneEnd - internals(el).winLaneStart,
      '行窗大小有界（vh/行高 + 1 + 双侧 buffer 4）',
    ).toBeLessThanOrEqual(20)
    expect([internals(el).winColStart, internals(el).winColEnd], '列窗口不随纵向滚动变化（行/列正交）').toEqual(
      colBefore,
    )
  })

  it('③ 视口高不可测（clientHeight=0）→ 两区回落全量、无 spacer（与既有非虚拟布局一致）', () => {
    const N = 60
    const resources = Array.from({ length: N }, (_, i) => ({ id: `r${i}`, name: `R${i}` }))
    const task = { id: 't0', name: 'T', start: '2026-03-02', end: '2026-03-02', resources: resources.map((r) => r.id) }
    const el = mount({
      scale: 'day',
      resources: JSON.stringify(resources),
      tasks: JSON.stringify([task]),
    })
    const sc = scrollerOf(el)
    // 只 stub clientWidth（列虚拟化生效），clientHeight 覆写 0（视口高不可测）→ 行虚拟化回落全量
    Object.defineProperty(sc, 'clientWidth', { value: 400, configurable: true })
    Object.defineProperty(sc, 'clientHeight', { value: 0, configurable: true })
    el.requestUpdate()
    expect(laneRows(el).length, '泳道行全量渲染').toBe(N)
    expect(loadRows(el).length, '负载行全量渲染').toBe(N)
    expect(laneSpacers(el).length, '全量模式无 spacer（DOM 与旧实现一致）').toBe(0)
    expect(loadSpacers(el).length, '全量模式无 spacer').toBe(0)
  })

  it('④ 纵向滚动窗口平移：窗口内存活行的条节点被复用（聚焦条不丢焦点）', async () => {
    const el = mountMany(500)
    const sc = scrollerOf(el)
    const bar = shadowOf(el).querySelector<HTMLElement>('.lane[data-resource-id="r5"] .bar')!
    expect(bar.getAttribute('data-task-id'), 'r5 行在初始窗口内').toBe('t0')
    bar.focus()
    expect(shadowOf(el).activeElement, '前置：条已聚焦').toBe(bar)
    sc.scrollTop = LANE_ROW_H * 3 // 平移 3 行，r5 仍在窗口内（buffer 4 吸收）
    sc.dispatchEvent(new Event('scroll'))
    await flushRaf()
    expect(
      shadowOf(el).querySelector<HTMLElement>('.lane[data-resource-id="r5"] .bar')!.getAttribute('data-task-id'),
      'r5 行仍在窗口（行未被重建）',
    ).toBe('t0')
    expect(shadowOf(el).activeElement, '焦点不掉（行与条均被复用，未替换节点）').toBe(bar)
  })

  it('⑤ 滚到中部后窗口内条仍可点（oas-task-click 的 resourceId 定位正确）', async () => {
    const el = mountMany(500)
    const sc = scrollerOf(el)
    sc.scrollTop = 250 * LANE_ROW_H
    sc.dispatchEvent(new Event('scroll'))
    await flushRaf()
    const clicks: Array<{ id: string; resourceId: string }> = []
    el.addEventListener('oas-task-click', ((e: CustomEvent<{ id: string; resourceId: string }>) => {
      clicks.push({ id: e.detail.id, resourceId: e.detail.resourceId })
    }) as EventListener)
    const bar = shadowOf(el).querySelector<HTMLElement>('.lane[data-resource-id="r250"] .bar')!
    expect(bar.getAttribute('data-task-id'), 'r250 行在窗口内').toBe('t0')
    bar.click()
    expect(clicks, '窗口内条点击派发（detail 双定位正确）').toEqual([{ id: 't0', resourceId: 'r250' }])
  })

  it('⑥ 资源 0 个：窗口化路径零异常、无行无 spacer', () => {
    const el = mount({ resources: '[]', tasks: '[]' })
    const sc = scrollerOf(el)
    Object.defineProperty(sc, 'clientHeight', { value: 180, configurable: true })
    expect(() => el.requestUpdate(), '空数据窗口化不抛').not.toThrow()
    expect(laneRows(el).length).toBe(0)
    expect(laneSpacers(el).length).toBe(0)
    expect(loadRows(el).length).toBe(0)
  })

  // 该用例构造 60 资源 × 三年 day 档（1096 列）：行+列虚拟化同时生效。首连渲染已由原型级视口
  // 桩窗口化（不再全量建 1096 列 × 60 行 DOM），但 CI 满载慢机上仍可能到秒级——保留 90s 超时
  // 作为慢机余量（历史实测 30589ms 顶穿 30s 上限），避免偶发红。
  it('⑦ 行/列窗口正交：纵向滚动不变列窗口，横向滚动不变行窗口', { timeout: 90_000 }, async () => {
    const N = 60
    const resources = Array.from({ length: N }, (_, i) => ({ id: `r${i}`, name: `R${i}` }))
    // 三年 day 档（1096 列）→ 列虚拟化与行虚拟化同时生效
    const task = {
      id: 't0',
      name: 'T',
      start: '2026-01-01',
      end: '2028-12-31',
      resources: resources.map((r) => r.id),
    }
    const el = mount({ scale: 'day', resources: JSON.stringify(resources), tasks: JSON.stringify([task]) })
    const sc = scrollerOf(el)
    stubViewport(el, 400, 180)
    expect(internals(el).winColEnd - internals(el).winColStart, '列窗口已窗口化').toBeLessThan(1096)
    expect(internals(el).winLaneEnd - internals(el).winLaneStart, '行窗口已窗口化').toBeLessThan(N)
    const colBefore: [number, number] = [internals(el).winColStart, internals(el).winColEnd]
    sc.scrollTop = 20 * LANE_ROW_H
    sc.dispatchEvent(new Event('scroll'))
    await flushRaf()
    expect([internals(el).winColStart, internals(el).winColEnd], '纵向滚动不改列窗口').toEqual(colBefore)
    const laneAfterV: [number, number] = [internals(el).winLaneStart, internals(el).winLaneEnd]
    expect(laneAfterV[0], '纵向滚动确实平移了行窗口（floor((20×37−表头偏移)/37) − buffer）').toBe(15)
    sc.scrollLeft = 3600
    sc.dispatchEvent(new Event('scroll'))
    await flushRaf()
    expect(internals(el).winColStart, '横向滚动平移列窗口').toBeGreaterThan(colBefore[0])
    expect([internals(el).winLaneStart, internals(el).winLaneEnd], '横向滚动不改行窗口').toEqual(laneAfterV)
  })
})
