import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { OASResource } from './index.js'
import { mount, shadowOf, barsOf, barOf, tickTexts } from './resource-test-utils.js'

import { readShadowStyleText } from '@oas-ui/core/styles'
describe('OASResource 横向虚拟化（时间轴 period 列窗口）', { timeout: 30_000 }, () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
    vi.unstubAllGlobals()
  })

  /** 冲刷一帧 rAF：scroll handler 的窗口重渲染在下一帧执行 */
  const flushRaf = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))

  /**
   * 注入 FakeRO（happy-dom 的 ResizeObserver 是永不回调的 stub）：记录创建实例，测试手动触发回调。
   * 必须在 mount() 前调用（bind 时决定是否建立观察器）。
   */
  type FakeRO = { cb: ResizeObserverCallback; observed: Element[]; disconnected: number }
  const installFakeRO = (): FakeRO[] => {
    const created: FakeRO[] = []
    class RO {
      cb: ResizeObserverCallback
      observed: Element[] = []
      disconnected = 0
      constructor(cb: ResizeObserverCallback) {
        this.cb = cb
        created.push(this as unknown as FakeRO)
      }
      observe(t: Element): void {
        this.observed.push(t)
      }
      unobserve(): void {}
      disconnect(): void {
        this.disconnected++
      }
    }
    vi.stubGlobal('ResizeObserver', RO as unknown as typeof ResizeObserver)
    return created
  }

  /** 泳道布局缓存视图（含窗口查询索引与快路径边界） */
  type LaneCache = {
    entries: Array<{ key: string; taskId: string; index: number; segIndex: number; xStart: number; w: number }>
    segs: number
    order: number[]
    segTree: Float64Array | null
    segTreeSize: number
    maxEnd: number
    minStart: number
  }
  /** 内部诊断视图（只读）：布局缓存 / 负载矩阵缓存 / 窗口索引 / 预计算计数 / cull 访问计数 */
  type Internals = {
    laneLayout: Map<string, LaneCache>
    loadRows: Array<{
      resource: { id: string }
      capacities: number[]
      loads: number[]
      overCount: number
    }>
    winColStart: number
    winColEnd: number
    laneLayoutBuilds: number
    laneCullVisits: number
    canvasW: number
  }
  const internals = (el: OASResource): Internals => el as unknown as Internals
  /** 当前列窗口的像素范围（与 renderLanes 的 cull 口径一致） */
  const winRange = (el: OASResource): { left: number; right: number } => {
    const colW = 36
    return { left: internals(el).winColStart * colW - colW, right: internals(el).winColEnd * colW + colW }
  }

  /** 2026-01-01..2028-12-31（day 档）：1096 个 period，锚点 2026-01-01，colW=36 */
  const LONG_TOTAL = 1096
  const LONG_TASKS = JSON.stringify([
    { id: 'long', name: '三年', start: '2026-01-01', end: '2028-12-31', resources: ['r1'] },
  ])
  const longMount = (extra: Record<string, string> = {}): OASResource =>
    mount({
      scale: 'day',
      resources: JSON.stringify([{ id: 'r1', name: 'A' }]),
      tasks: LONG_TASKS,
      ...extra,
    })
  const scrollerOf = (el: OASResource): HTMLElement => shadowOf(el).querySelector<HTMLElement>('.scroller')!
  const tickLefts = (el: OASResource): number[] =>
    [...shadowOf(el).querySelectorAll<HTMLElement>('.ticks .tick')].map((t) => Number.parseFloat(t.style.left))
  /** 伪视口：happy-dom 无布局（clientWidth 恒 0），显式定值并触发窗口重算 */
  const stubViewport = (el: OASResource, clientWidth: number): HTMLElement => {
    const sc = scrollerOf(el)
    Object.defineProperty(sc, 'clientWidth', { value: clientWidth, configurable: true })
    el.requestUpdate()
    return sc
  }

  it('① 视口受限：只建窗口 + overscan 的刻度与负载列（远少于全量），滚动长度仍 = periods × colW', () => {
    const el = longMount()
    stubViewport(el, 360)
    const ticks = tickLefts(el)
    expect(ticks.length, '窗口化后刻度数（360/36 + 双侧 overscan 4）').toBe(14)
    expect(ticks.length, '窗口 + overscan（360/36 + 4 = 14）左右').toBeLessThan(100)
    expect(ticks.length, '确实发生窗口化（远少于全量）').toBeLessThan(LONG_TOTAL)
    // 滚动长度不变：刻度容器 / 泳道轨 / 直方图表头宽仍 = canvasW（scrollbar 长度不缩水）
    const canvasW = LONG_TOTAL * 36
    const sr = shadowOf(el)
    expect(sr.querySelector<HTMLElement>('.ticks')!.style.width).toBe(`${canvasW}px`)
    expect(sr.querySelector<HTMLElement>('.lane .track')!.style.width).toBe(`${canvasW}px`)
    expect(sr.querySelector<HTMLElement>('.hist-pad')!.style.width).toBe(`${canvasW}px`)
    // 负载列同步窗口化：列数 == 刻度数（同一窗口），柱体只建窗口内
    expect(sr.querySelectorAll('.load .col').length).toBe(ticks.length)
    expect(sr.querySelectorAll('.load .pillar').length).toBeLessThan(LONG_TOTAL)
  })

  it('② 滚动平移：scrollLeft 变大 → 窗口右移（首刻度 left 前移），rAF 节流后生效', async () => {
    const el = longMount()
    const sc = stubViewport(el, 360)
    expect(tickLefts(el)[0], '初始窗口自画布左缘始').toBe(0)
    sc.scrollLeft = 3600
    sc.dispatchEvent(new Event('scroll'))
    await flushRaf()
    // floor(3600/36) = 100 → 窗口起点 100 − 4 = 96 → 首刻度 left = 96 × 36
    expect(tickLefts(el)[0], '窗口随滚动平移').toBe(96 * 36)
  })

  it('③ 视口不可测（无布局，clientWidth=0）→ 回落全量渲染（既有非虚拟口径不变）', () => {
    const el = longMount()
    el.requestUpdate()
    expect(tickLefts(el).length, '回落全量：刻度数 == periods 总数').toBe(LONG_TOTAL)
  })

  it('④ RTL 负值 scrollLeft：窗口与同 |scrollLeft| 的 LTR 一致（abs 标准化）', async () => {
    const ltr = longMount()
    const ltrSc = stubViewport(ltr, 360)
    ltrSc.scrollLeft = 3600
    ltrSc.dispatchEvent(new Event('scroll'))
    await flushRaf()

    const rtl = longMount({ dir: 'rtl' })
    const rtlSc = stubViewport(rtl, 360)
    rtlSc.scrollLeft = -3600
    rtlSc.dispatchEvent(new Event('scroll'))
    await flushRaf()

    expect(tickTexts(rtl), 'RTL 窗口与 LTR 同窗口同刻度序列').toEqual(tickTexts(ltr))
    expect(tickTexts(rtl)[0], '窗口已右移（非全量首刻度）').not.toBe('01-01')
  })

  it('⑤ 泳道条按列窗口相交 cull：窗口外不建 DOM、窗口内相交（含跨边界）仍建；段堆叠仍按全部任务', () => {
    const el = mount({
      scale: 'day',
      resources: JSON.stringify([{ id: 'r1', name: 'A' }]),
      tasks: JSON.stringify([
        { id: 'near', name: '近', start: '2026-01-02', end: '2026-01-03', resources: ['r1'] },
        { id: 'cross', name: '跨边', start: '2026-01-10', end: '2026-01-20', resources: ['r1'] },
        { id: 'far1', name: '远1', start: '2028-06-01', end: '2028-06-05', resources: ['r1'] },
        { id: 'far2', name: '远2', start: '2028-06-03', end: '2028-06-07', resources: ['r1'] },
      ]),
    })
    stubViewport(el, 360)
    const ids = [...shadowOf(el).querySelectorAll<HTMLElement>('.lane .bar')].map((b) => b.dataset['taskId'])
    expect(ids, '窗口内条保留').toContain('near')
    expect(ids, '跨窗口边界条（相交）保留').toContain('cross')
    expect(ids, '窗口外条被 cull（不建 DOM）').not.toContain('far1')
    expect(ids).not.toContain('far2')
    // 段堆叠仍按全部 assigned 计算：far2 与 far1 重叠 → 2 段（与是否建 DOM 无关）
    const track = shadowOf(el).querySelector<HTMLElement>('.lane .track')!
    expect(track.style.height).toContain('2 * var(--oas-resource-bar-height')
  })

  it('⑥ 负载矩阵大数据集（5 资源 × 2000 任务 × 3 年 day 档）：period 数正确且逐 period 负载与朴素重叠统计一致', () => {
    const RES_N = 5
    const TASK_N = 2000
    const resources = Array.from({ length: RES_N }, (_, i) => ({ id: `r${i}`, name: `R${i}` }))
    const START_UTC = Date.UTC(2026, 0, 1)
    const isoAt = (dayIndex: number): string => {
      const d = new Date(START_UTC + dayIndex * 86_400_000)
      const p = (n: number): string => String(n).padStart(2, '0')
      return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`
    }
    const base = Array.from({ length: TASK_N }, (_, i) => {
      const iso = isoAt(i % LONG_TOTAL)
      return { id: `t${i}`, name: `T${i}`, start: iso, end: iso, resources: [`r${i % RES_N}`] }
    })
    // 制造同资源同档叠加（maxLoad > 1）：每个资源在 2026-01-01 各压 3 条单日任务
    const busy = Array.from({ length: RES_N * 3 }, (_, i) => ({
      id: `b${i}`,
      name: `B${i}`,
      start: '2026-01-01',
      end: '2026-01-01',
      resources: [`r${i % RES_N}`],
    }))
    const tasks = [...base, ...busy]
    const el = mount({ scale: 'day', resources: JSON.stringify(resources), tasks: JSON.stringify(tasks) })
    // period 数未被截断到异常（1096 远小于 MAX_PERIODS = 5000）
    expect(shadowOf(el).querySelectorAll('.ticks .tick').length).toBe(LONG_TOTAL)
    // 逐 period 负载与朴素「任务区间 ∩ period 区间」统计一致（测试侧独立实现，不读组件内部状态）
    const naive = new Array<number>(LONG_TOTAL).fill(0)
    for (const t of tasks) {
      if (t.resources[0] !== 'r0') continue
      const [y, m, d] = t.start.split('-').map(Number)
      const idx = Math.round((Date.UTC(y!, m! - 1, d!) - START_UTC) / 86_400_000)
      naive[idx] = naive[idx]! + 1
    }
    const cols = [...shadowOf(el).querySelectorAll<HTMLElement>('.load[data-resource-id="r0"] .col')]
    expect(cols.length, '负载列覆盖全部 period').toBe(LONG_TOTAL)
    const got = cols.map((c) => {
      const pillar = c.querySelector<HTMLElement>('.pillar')
      return pillar ? Number(pillar.dataset['load']) : 0
    })
    expect(got, '逐 period 负载与朴素统计一致').toEqual(naive)
    expect(Math.max(...naive), '数据集确实产生叠加负载（maxLoad > 1）').toBeGreaterThan(1)
  }, 30_000)

  it('⑦ scrollToDate 命令式滚动即时同步窗口：调用返回后目标区已渲染（不等 scroll 的 rAF 帧）', () => {
    const el = mount({
      scale: 'day',
      resources: JSON.stringify([{ id: 'r1', name: 'A' }]),
      tasks: JSON.stringify([
        { id: 'head', name: '头', start: '2026-01-01', end: '2026-01-05', resources: ['r1'] },
        { id: 'mid', name: '中', start: '2026-04-01', end: '2026-04-05', resources: ['r1'] },
      ]),
    })
    const sc = scrollerOf(el)
    Object.defineProperty(sc, 'clientWidth', { value: 520, configurable: true })
    el.requestUpdate()
    // 视口受限：滚动前远端条在窗口外（未建 DOM）
    expect(barOf(el, 'mid', 'r1'), '窗口外远端条初始被 cull').toBeFalsy()
    el.scrollToDate('2026-04-01')
    expect(barOf(el, 'mid', 'r1').getAttribute('data-task-id'), '命令式滚动后目标条同步在 DOM').toBe('mid')
    expect(barOf(el, 'head', 'r1'), '已移出窗口的远端条被 cull').toBeFalsy()
  })

  it('⑧ 断开连接取消防泄漏：挂起的滚动帧被 cancelAnimationFrame 取消', () => {
    const cancel = vi.spyOn(globalThis, 'cancelAnimationFrame')
    try {
      const el = longMount()
      const sc = stubViewport(el, 360)
      sc.scrollLeft = 3600
      sc.dispatchEvent(new Event('scroll')) // 挂起一帧（rAF 节流）
      document.body.removeChild(el) // 断开 → cleanup 取消挂起帧
      expect(cancel, '断开时取消挂起帧（不在游离 shadow 上重渲染）').toHaveBeenCalled()
    } finally {
      cancel.mockRestore()
    }
  })

  it('⑨ 容器尺寸变化（无 scroll / 无数据变更）→ ResizeObserver 重算列窗口：刻度覆盖新右缘、列数增加', () => {
    const ros = installFakeRO()
    const el = longMount()
    const sc = stubViewport(el, 600)
    const before = tickLefts(el)
    expect(before.length, '600px 视口下已窗口化').toBeLessThan(LONG_TOTAL)
    expect(ros.length, 'bind 时挂了 ResizeObserver').toBe(1)
    expect(ros[0]!.observed, '观察 scroller').toContain(sc)
    // 变宽到 1200（不派发 scroll、不改数据），仅由 ResizeObserver 触发窗口重算。
    // 反证「无 RO」实现：窗口恒停在 600px 的 21 列（右缘 756 < 1200）→ 右缘露白
    Object.defineProperty(sc, 'clientWidth', { value: 1200, configurable: true })
    ros[0]!.cb([], {} as ResizeObserver)
    const after = tickLefts(el)
    expect(after.length, '列数随视口变宽增加').toBeGreaterThan(before.length)
    const lastRight = after[after.length - 1]! + 36
    expect(lastRight, '末刻度右缘覆盖新视口右缘（scrollLeft 0 + 1200）').toBeGreaterThanOrEqual(1200)
    expect(after.length, '仍为窗口化（远少于全量）').toBeLessThan(LONG_TOTAL)
  })

  it('⑩ 隐藏/0 宽挂载回落全量；容器变宽 + ResizeObserver 回调 → 切回窗口（不再 1096 条）', () => {
    const ros = installFakeRO()
    const el = longMount()
    const sc = scrollerOf(el)
    // 挂载期不可测（happy-dom clientWidth 恒 0，等价 display:none 容器）→ 回落全量
    el.requestUpdate()
    expect(tickLefts(el).length, '不可测视口 → 全量渲染').toBe(LONG_TOTAL)
    // 容器可见/变宽 → RO 触发 → 切换为窗口渲染（反证「无 RO」实现：永久停留 1096 条全量）
    Object.defineProperty(sc, 'clientWidth', { value: 600, configurable: true })
    ros[0]!.cb([], {} as ResizeObserver)
    const ticks = tickLefts(el)
    expect(ticks.length, 'RO 触发后切回窗口（不再全量）').toBeLessThan(LONG_TOTAL)
    expect(ticks.length, '窗口内有刻度（600/36 + 双侧 overscan 4）').toBe(21)
  })

  it('⑪ 横向滚动重渲染复用条节点：聚焦条在窗口滑动后仍在 DOM、焦点保持，事件/aria/data 不变', async () => {
    const el = mount({
      scale: 'day',
      resources: JSON.stringify([{ id: 'r1', name: 'A' }]),
      tasks: JSON.stringify([
        { id: 'long', name: '三年', start: '2026-01-01', end: '2028-12-31', resources: ['r1'] },
        { id: 'mid', name: '中', start: '2026-01-11', end: '2026-01-11', resources: ['r1'] },
      ]),
    })
    const sc = stubViewport(el, 360)
    const bar = barOf(el, 'mid', 'r1')
    expect(bar.getAttribute('data-task-id'), '目标条在窗口内').toBe('mid')
    bar.focus()
    expect(shadowOf(el).activeElement, '前置：条已聚焦').toBe(bar)
    const beforeFirstTick = tickLefts(el)[0]
    // 横向滚动一屏（窗口确实平移，非空操作）
    sc.scrollLeft = 360
    sc.dispatchEvent(new Event('scroll'))
    await flushRaf()
    // 反证「整段重建」实现：renderLanes 无条件 innerHTML='' → bar 被替换、activeElement 掉回 body
    expect(tickLefts(el)[0], '窗口已平移（确实重渲染了）').not.toBe(beforeFirstTick)
    expect(bar.isConnected, '聚焦条节点未被重建（仍在 DOM）').toBe(true)
    expect(barOf(el, 'mid', 'r1'), '仍是同一节点（复用而非重建）').toBe(bar)
    expect(shadowOf(el).activeElement, '焦点不掉（activeElement 仍为该条）').toBe(bar)
    // 复用路径下事件/几何/易读名称不退化
    expect(bar.dataset['taskId']).toBe('mid')
    expect(bar.dataset['resourceId']).toBe('r1')
    expect(bar.getAttribute('aria-label') ?? '').toContain('中')
    const clicks: string[] = []
    el.addEventListener('oas-task-click', ((e: CustomEvent<{ id: string }>) => {
      clicks.push(e.detail.id)
    }) as EventListener)
    bar.click()
    expect(clicks, '复用条点击仍派发 oas-task-click').toEqual(['mid'])
  })

  it('⑫ 窗口滑动后无重复/泄漏条：窗口内条数 === 布局缓存相交数，key 互不重复且都能命中缓存', async () => {
    const el = mount({
      scale: 'day',
      resources: JSON.stringify([{ id: 'r1', name: 'A' }]),
      tasks: JSON.stringify([
        { id: 't1', name: 'A', start: '2026-03-05', end: '2026-03-05', resources: ['r1'] },
        { id: 't2', name: 'B', start: '2026-03-12', end: '2026-03-13', resources: ['r1'] },
        { id: 't3', name: 'C', start: '2026-04-10', end: '2026-04-12', resources: ['r1'] },
        { id: 't4', name: 'D', start: '2026-04-20', end: '2026-04-20', resources: ['r1'] },
        { id: 't5', name: 'E', start: '2026-05-30', end: '2026-05-30', resources: ['r1'] },
      ]),
    })
    const sc = stubViewport(el, 360)
    sc.scrollLeft = 1296 // 对齐 2026-04-10（锚点 2026-03-05 后 36 天）
    sc.dispatchEvent(new Event('scroll'))
    await flushRaf()
    const layout = internals(el).laneLayout.get('r1')!
    const { left, right } = winRange(el)
    const expected = layout.entries.filter((e) => !(e.xStart > right || e.xStart + e.w < left)).length
    expect(expected, '窗口内有相交条（t3/t4，断言非平凡）').toBe(2)
    expect(expected, '窗口外仍有被 cull 的条（断言非平凡）').toBeLessThan(layout.entries.length)
    const bars = barsOf(el, 'r1')
    expect(bars.length, '窗口内条数 === 缓存相交数').toBe(expected)
    const keys = bars.map((b) => b.dataset['key'] ?? '')
    expect(new Set(keys).size, 'key 无重复').toBe(keys.length)
    const cacheKeys = new Set(layout.entries.map((e) => e.key))
    expect(
      keys.every((k) => cacheKeys.has(k)),
      'DOM 条 key 都能命中缓存（无孤儿）',
    ).toBe(true)
  })

  it('⑬ scroll 帧不重新分段：布局预计算只在 update() 跑（1500 重叠 span 亦不随全量增长）', async () => {
    const TASK_N = 1500
    const isoAt = (dayIndex: number): string => {
      const d = new Date(Date.UTC(2026, 0, 1) + dayIndex * 86_400_000)
      const p = (n: number): string => String(n).padStart(2, '0')
      return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`
    }
    // 相邻两天任务互相重叠（跨度 2 天、起点逐日推进）→ 每资源 2 段、1500 条条几何
    const tasks = Array.from({ length: TASK_N }, (_, i) => ({
      id: `t${i}`,
      name: `T${i}`,
      start: isoAt(i),
      end: isoAt(i + 1),
      resources: ['r1'],
    }))
    const el = mount({
      scale: 'day',
      resources: JSON.stringify([{ id: 'r1', name: 'A' }]),
      tasks: JSON.stringify(tasks),
    })
    const sc = stubViewport(el, 360)
    const builds = internals(el).laneLayoutBuilds
    // 预计算次数随 update 触发次数（渲染管线实现细节），无稳定精确契约值；下界 1 证明已执行布局预计算。
    expect(builds, 'update() 触发布局预计算').toBeGreaterThanOrEqual(1)
    for (let i = 1; i <= 5; i++) {
      sc.scrollLeft = i * 360
      sc.dispatchEvent(new Event('scroll'))
      await flushRaf()
    }
    // 反证「scroll 帧重新 filter/sort/贪心」实现：每帧都会触发布局重算（builds 随帧递增）
    expect(internals(el).laneLayoutBuilds, '滚动帧不触发布局重算/分段').toBe(builds)
    expect(barsOf(el, 'r1').length, '窗口内条数有界（虚拟化生效）').toBeLessThan(100)
  })

  it('⑭ 负载超载档数随矩阵预算缓存（滚动帧不重算矩阵/不重做 reduce）+ scroller 禁用滚动锚定', async () => {
    const el = mount({
      scale: 'day',
      resources: JSON.stringify([{ id: 'r1', name: 'A' }]),
      tasks: JSON.stringify([
        { id: 'a', name: 'A1', start: '2026-03-02', end: '2026-03-02', resources: ['r1'] },
        { id: 'b', name: 'A2', start: '2026-03-02', end: '2026-03-02', resources: ['r1'] },
        { id: 'c', name: 'B', start: '2026-12-31', end: '2026-12-31', resources: ['r1'] },
      ]),
    })
    const sc = stubViewport(el, 360)
    // overCount 缓存值正确（默认 capacity=1，2026-03-02 档 load=2 → 1 个超载档），a11y 名称照旧反映
    const rows = internals(el).loadRows
    expect(rows[0]!.overCount, '超载档数随矩阵预算').toBe(1)
    const track = shadowOf(el).querySelector('.load .load-track')!
    expect(track.getAttribute('aria-label') ?? '', 'a11y 名称仍读超载档数').toContain('超载')
    // 滚动帧复用同一负载矩阵（不重算矩阵 → 不重做整条 loads 的 reduce）
    const matrixBefore = internals(el).loadRows
    sc.scrollLeft = 3600
    sc.dispatchEvent(new Event('scroll'))
    await flushRaf()
    expect(internals(el).loadRows, '滚动帧不重建负载矩阵').toBe(matrixBefore)
    // overflow-anchor: none（滚动期重建窗口内容会触发滚动锚定 → 滚轮增量被逐帧放大）
    const css = readShadowStyleText(shadowOf(el))
    const start = css.indexOf('.scroller {')
    const block = css.slice(start, css.indexOf('}', start)).replace(/\s+/g, ' ')
    expect(block, 'scroller 声明 overflow-anchor: none').toContain('overflow-anchor: none')
  })

  it('⑮ 断开连接 disconnect 旧观察器（防泄漏）；重连幂等重挂且尺寸变化仍生效', () => {
    const ros = installFakeRO()
    const el = longMount()
    const sc = stubViewport(el, 600)
    expect(ros.length).toBe(1)
    document.body.removeChild(el)
    expect(ros[0]!.disconnected, '断开连接 disconnect 旧观察器').toBeGreaterThanOrEqual(1)
    // 重连：bind 幂等重挂新观察器（observe scroller）
    document.body.appendChild(el)
    expect(ros.length, '重连重挂新观察器').toBe(2)
    expect(ros[1]!.observed, '新观察器观察 scroller').toContain(sc)
    // 重连后尺寸变化仍驱动窗口重算（不因断连丢失观察）
    const before = tickLefts(el).length
    Object.defineProperty(sc, 'clientWidth', { value: 1200, configurable: true })
    ros[1]!.cb([], {} as ResizeObserver)
    expect(tickLefts(el).length, '重连后 RO 重算仍生效').toBeGreaterThan(before)
  })

  // ===== ：窗口 cull 变为「窗口相关」而非「全量相关」 =====

  /** 2026-01-01 起第 n 天的 ISO 日期（day 档一天一个 period） */
  const isoDay = (n: number): string => {
    const d = new Date(Date.UTC(2026, 0, 1) + n * 86_400_000)
    const p = (v: number): string => String(v).padStart(2, '0')
    return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`
  }
  /** 任意列宽下的窗口像素范围（既有 winRange 固定 day 档 colW=36，month 档需自算） */
  const winRangeWith = (el: OASResource, colW: number): { left: number; right: number } => ({
    left: internals(el).winColStart * colW - colW,
    right: internals(el).winColEnd * colW + colW,
  })
  /** 朴素全量扫描（改造前 renderLanes 的口径）：相交条在 entries 中的下标，按 entries 原序 */
  const naiveCull = (cache: LaneCache, left: number, right: number): number[] => {
    const out: number[] = []
    cache.entries.forEach((e, i) => {
      if (!(e.xStart > right || e.xStart + e.w < left)) out.push(i)
    })
    return out
  }
  /** 断言 DOM 条与朴素全量扫描逐条一致（key 序列 + 每条 left/width 几何），返回朴素结果 */
  const expectCullMatchesNaive = (el: OASResource, rid: string, colW: number): number[] => {
    const cache = internals(el).laneLayout.get(rid)!
    const { left, right } = winRangeWith(el, colW)
    const expected = naiveCull(cache, left, right)
    const bars = barsOf(el, rid)
    expect(
      bars.map((b) => b.dataset['key']),
      `窗口 [${left},${right}] 条集合/顺序与朴素全量扫描一致`,
    ).toEqual(expected.map((i) => cache.entries[i]!.key))
    for (let k = 0; k < bars.length; k++) {
      const e = cache.entries[expected[k]!]!
      // happy-dom 把内联 px 值截到 6 位小数 → 用数值比较（5 位精度足够判定几何一致）
      expect(Number.parseFloat(bars[k]!.style.width), '条宽与布局几何一致').toBeCloseTo(e.w, 4)
      expect(Number.parseFloat(bars[k]!.style.left), '条左缘与布局几何一致（LTR）').toBeCloseTo(e.xStart, 4)
    }
    return expected
  }
  /** 滚到指定 scrollLeft 并冲刷渲染帧 */
  const scrollTo = async (sc: HTMLElement, scrollLeft: number): Promise<void> => {
    sc.scrollLeft = scrollLeft
    sc.dispatchEvent(new Event('scroll'))
    await flushRaf()
  }

  it('⑯ 结构等价①：day 档多窗口下「二分 + 段树下探」cull 与朴素全量扫描逐条一致（含跨窗口长条/贴边条）', async () => {
    const tasks: Array<Record<string, unknown>> = [
      { id: 'long', name: '跨整画布', start: '2026-01-01', end: '2028-12-31', resources: ['r1'] },
    ]
    for (let d = 0; d < 300; d++) {
      tasks.push({ id: `d${d}`, name: `D${d}`, start: isoDay(d), end: isoDay(d), resources: ['r1'] })
    }
    const el = mount({
      scale: 'day',
      resources: JSON.stringify([{ id: 'r1', name: 'A' }]),
      tasks: JSON.stringify(tasks),
    })
    const sc = stubViewport(el, 360)
    const cache = internals(el).laneLayout.get('r1')!
    expect(cache.entries.length, '全部条都在布局缓存里').toBe(tasks.length)
    // 索引自检：order 按 xStart 升序（同值保原序）；段树根 == 全量 max(xEnd)
    const maxEnd = Math.max(...cache.entries.map((e) => e.xStart + e.w))
    expect(cache.order, 'order 按 xStart 升序且稳定').toEqual(
      [...cache.order].sort((a, b) => cache.entries[a]!.xStart - cache.entries[b]!.xStart || a - b),
    )
    expect(cache.segTree![1], '段树已建且根 == 全量 max(xEnd)').toBe(maxEnd)
    expect(cache.maxEnd).toBe(maxEnd)
    expect(cache.minStart).toBe(Math.min(...cache.entries.map((e) => e.xStart)))

    let longHits = 0
    let onlyLong = 0
    for (const sl of [0, 36, 36 * 97, 36 * 150, 36 * 299, 36 * 600, 36 * 1000]) {
      await scrollTo(sc, sl)
      const expected = expectCullMatchesNaive(el, 'r1', 36)
      if (expected.some((i) => cache.entries[i]!.taskId === 'long')) longHits++
      if (expected.length === 1) onlyLong++
    }
    expect(longHits, '跨窗口长条在每个窗口都命中（不丢条）').toBe(7)
    expect(onlyLong, '确有「只剩长条」的窗口（短条已全部被 cull）').toBe(2)
  })

  it('⑰ 结构等价②：month 档被钳到 MIN_BAR_W 的条，多窗口下仍与朴素全量扫描逐条一致', async () => {
    // 2026 年 month 档（12 列 × 110px）：单日条按比例内插 w ≈ 3.5 → 钳到 MIN_BAR_W = 8
    const tasks: Array<Record<string, unknown>> = [
      { id: 'long', name: '跨整画布', start: '2026-01-01', end: '2026-12-31', resources: ['r1'] },
    ]
    for (let d = 1; d <= 31; d++) {
      const day = `2026-03-${String(d).padStart(2, '0')}`
      tasks.push({ id: `m${d}`, name: `M${d}`, start: day, end: day, resources: ['r1'] })
    }
    const el = mount({
      scale: 'month',
      resources: JSON.stringify([{ id: 'r1', name: 'A' }]),
      tasks: JSON.stringify(tasks),
    })
    const sc = stubViewport(el, 360)
    const cache = internals(el).laneLayout.get('r1')!
    expect(cache.entries.filter((e) => e.w === 8).length, '确有被钳到最小宽的条（31 个单日条）').toBe(31)
    for (const sl of [0, 110, 110 * 2, 110 * 5, 10 ** 6]) {
      await scrollTo(sc, sl)
      expectCullMatchesNaive(el, 'r1', 110)
    }
  })

  it('㉑ 随机化性质等价：200 个任意窗口位置下 cullLane 与朴素全量扫描逐条相同（含钳制/跨界/空集窗口）', () => {
    // 确定性 LCG（不引依赖）：跨度 1..45 天的任务随机铺满三年 → 大量重叠段堆叠 + 长短混合
    let seed = 20260101
    const rnd = (): number => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
    const tasks: Array<Record<string, unknown>> = []
    for (let i = 0; i < 400; i++) {
      const s = Math.floor(rnd() * (LONG_TOTAL - 60))
      const len = 1 + Math.floor(rnd() * 45)
      tasks.push({ id: `r${i}`, name: `R${i}`, start: isoDay(s), end: isoDay(s + len - 1), resources: ['r1'] })
    }
    // 一条跨整画布长条：任意窗口都含跨界长条 → 每个窗口都应命中（漏条立刻暴露）
    tasks.push({ id: 'span', name: '整窗', start: '2026-01-01', end: '2028-12-31', resources: ['r1'] })
    const el = mount({
      scale: 'day',
      resources: JSON.stringify([{ id: 'r1', name: 'A' }]),
      tasks: JSON.stringify(tasks),
    })
    // cullLane 只看画布坐标系、与视口无关，可直接喂任意像素窗口（无需滚动/建视口）
    const cache = internals(el).laneLayout.get('r1')!
    const view = el as unknown as { cullLane: (l: LaneCache, left: number, right: number) => number[] }
    const canvasW = internals(el).canvasW
    let hits = 0
    for (let w = 0; w < 200; w++) {
      const left = Math.floor(rnd() * (canvasW + 200)) - 100
      const right = left + Math.floor(rnd() * 900)
      const got = view.cullLane(cache, left, right)
      expect(got, `窗口 [${left},${right}] 条集合/顺序与朴素全量扫描一致`).toEqual(naiveCull(cache, left, right))
      expect(new Set(got).size, '无重复下标').toBe(got.length)
      expect(got, '升序（entries 原序）').toEqual([...got].sort((a, b) => a - b))
      if (got.length > 0) hits++
    }
    expect(hits, '每个窗口都命中跨窗长条（无漏条窗口）').toBe(200)
  })

  it('⑱ 帧成本不随总量线性：单资源 5000 条铺满三年画布，窗口内条数有界且候选访问数 << 总条数', async () => {
    const N = 5000
    const tasks = Array.from({ length: N }, (_, i) => {
      const day = i % LONG_TOTAL
      return { id: `t${i}`, name: `T${i}`, start: isoDay(day), end: isoDay(day), resources: ['r1'] }
    })
    const el = mount({
      scale: 'day',
      resources: JSON.stringify([{ id: 'r1', name: 'A' }]),
      tasks: JSON.stringify(tasks),
    })
    const sc = stubViewport(el, 360)
    const cache = internals(el).laneLayout.get('r1')!
    expect(cache.entries.length, '全量条都在缓存').toBe(N)
    // 反证「全量扫描」实现：每次窗口帧都遍历 5000 条 → laneCullVisits ≈ 5000，本组断言必红
    const visitLog: number[] = []
    for (const sl of [0, 3600, 36 * 500, 36 * 900]) {
      await scrollTo(sc, sl)
      const bars = barsOf(el, 'r1')
      // 窗口内条数随滚动位置（5000 条按日铺满三年）在数十条量级，无单一精确值；
      // 下界 1 证明窗口渲染非空，上界由下一行 200 条约束。
      expect(bars.length, '窗口内条数有界（虚拟化生效）').toBeGreaterThanOrEqual(1)
      expect(bars.length, '窗口内条数远小于总条数').toBeLessThan(200)
      const visits = internals(el).laneCullVisits
      expect(visits, '候选访问数有界（不随 5000 条线性增长）').toBeLessThan(400)
      expect(visits, '候选访问数远小于总条数').toBeLessThan(N / 10)
      visitLog.push(visits)
      expectCullMatchesNaive(el, 'r1', 36)
    }
    expect(visitLog.length, '逐窗口都取到访问计数（非恒真断言）').toBe(4)
    expect(Math.max(...visitLog), '任一窗口的访问数都远小于总条数').toBeLessThan(N / 10)
  })

  it('⑲ 反向毒化回归：远端长条 + 5000 条窗口左外侧短条，候选访问数仍有界（前缀最大回扫实现会退化为全量）', async () => {
    const SHORT = 5000
    const tasks: Array<Record<string, unknown>> = [
      { id: 'long', name: '三年', start: '2026-01-01', end: '2028-12-31', resources: ['r1'] },
    ]
    // 短条全落在前 250 天（每天 20 条 → 段数有界、贪心分段仍是 O(n·segs)）。
    // 窗口滚到约第 900 天时它们整体位于 winLeft 左侧且与窗口不相交——正是「前缀最大被长条毒化」的反例。
    for (let i = 0; i < SHORT; i++) {
      const day = Math.floor(i / 20)
      tasks.push({ id: `s${i}`, name: `S${i}`, start: isoDay(day), end: isoDay(day), resources: ['r1'] })
    }
    const el = mount({
      scale: 'day',
      resources: JSON.stringify([{ id: 'r1', name: 'A' }]),
      tasks: JSON.stringify(tasks),
    })
    const sc = stubViewport(el, 360)
    const cache = internals(el).laneLayout.get('r1')!
    expect(cache.entries.length, '总量 5001 条（断言非平凡）').toBe(SHORT + 1)
    await scrollTo(sc, 36 * 900)
    expect(
      barsOf(el, 'r1').map((b) => b.dataset['taskId']),
      '仅跨窗口长条命中（短条全部被 cull）',
    ).toEqual(['long'])
    expect(expectCullMatchesNaive(el, 'r1', 36), '与朴素口径一致：窗口内仅 1 条').toHaveLength(1)
    const visits = internals(el).laneCullVisits
    expect(visits, '候选访问数有界（不随 5001 条线性增长）').toBeLessThan(200)
    expect(visits, '候选访问数远小于总条数').toBeLessThan(cache.entries.length / 10)
    // 反证：换成「xEnd 前缀最大 + 自 hi−1 回扫」实现时，跨窗长条令全部前缀 max ≥ winLeft，
    // 回扫走满 5001 条 → 上面两条断言变红（实测该写法 visits = 5001，本实现 = 30）
  })

  it('⑳ 边界：首窗 winLeft≤0 / 末窗 winRight≥canvasW / 空 entries / 单条跨整窗', async () => {
    // 单条跨整窗：任意窗口都恰好命中 1 条，访问数只随 log n
    const solo = mount({
      scale: 'day',
      resources: JSON.stringify([{ id: 'r1', name: 'A' }]),
      tasks: JSON.stringify([{ id: 'one', name: '整窗', start: '2026-01-01', end: '2028-12-31', resources: ['r1'] }]),
    })
    const soloSc = stubViewport(solo, 360)
    for (const sl of [0, 36 * 400, 10 ** 6]) {
      await scrollTo(soloSc, sl)
      expect(expectCullMatchesNaive(solo, 'r1', 36), '单条跨整窗恒命中').toEqual([0])
      expect(internals(solo).laneCullVisits, '单条时访问数极小（O(log n)）').toBeLessThan(16)
    }

    // 首窗（winLeft = −colW ≤ 0）：贴画布左缘的条不丢
    const el = mount({
      scale: 'day',
      resources: JSON.stringify([{ id: 'r1', name: 'A' }]),
      tasks: JSON.stringify([
        { id: 'head', name: '头', start: '2026-01-01', end: '2026-01-02', resources: ['r1'] },
        { id: 'far', name: '远', start: '2028-12-01', end: '2028-12-02', resources: ['r1'] },
      ]),
    })
    const sc = stubViewport(el, 360)
    const firstWindow = winRangeWith(el, 36)
    expect(firstWindow.left, '首窗 winLeft ≤ 0').toBeLessThanOrEqual(0)
    expect(expectCullMatchesNaive(el, 'r1', 36), '首窗含贴左缘条且远端条被 cull').toEqual([0])

    // 末窗：scrollLeft 超界被夹到末尾 → winRight ≥ canvasW，远端条不丢
    await scrollTo(sc, 10 ** 6)
    expect(winRangeWith(el, 36).right, '末窗 winRight ≥ canvasW').toBeGreaterThanOrEqual(internals(el).canvasW)
    expect(expectCullMatchesNaive(el, 'r1', 36), '末窗命中末端条').toHaveLength(1)

    // 空 entries：无任务资源泳道 / 完全无任务都不崩、零访问
    const empty = mount({
      scale: 'day',
      resources: JSON.stringify([
        { id: 'r1', name: 'A' },
        { id: 'r2', name: 'B' },
      ]),
      tasks: '[]',
    })
    expect(shadowOf(empty).querySelectorAll('.bar').length, '无任务 → 无条').toBe(0)
    expect(internals(empty).laneCullVisits, '空 entries 不产生候选访问').toBe(0)

    const partial = mount({
      scale: 'day',
      resources: JSON.stringify([
        { id: 'r1', name: 'A' },
        { id: 'r2', name: 'B' },
      ]),
      tasks: JSON.stringify([{ id: 't', name: 'T', start: '2026-01-01', end: '2026-01-02', resources: ['r1'] }]),
    })
    stubViewport(partial, 360)
    expect(barsOf(partial, 'r2').length, '无任务资源泳道无条（空 entries 不崩）').toBe(0)
    expect(expectCullMatchesNaive(partial, 'r2', 36), '空泳道朴素口径同为空').toEqual([])
  })
})

describe('OASResource 行虚拟化（纵向窗口，泳道/负载两区独立）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  /** 冲刷一帧 rAF：scroll handler 的窗口重渲染在下一帧执行（同横向虚拟化组口径） */
  const flushRaf = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))

  /** 内部诊断视图（只读）：列/行窗口索引与行高前缀模型 */
  type RowInternals = {
    winColStart: number
    winColEnd: number
    winLaneStart: number
    winLaneEnd: number
    winLoadStart: number
    winLoadEnd: number
    laneRowOffsets: number[]
  }
  const internals = (el: OASResource): RowInternals => el as unknown as RowInternals

  /** 行虚拟化默认 token 模型高（happy-dom 读不到 token → 回落缺省）：泳道行 36+1px 框线、负载行 64+1px */
  const LANE_ROW_H = 37
  const LOAD_ROW_H = 65

  const laneRows = (el: OASResource): HTMLElement[] => [
    ...shadowOf(el).querySelectorAll<HTMLElement>('.lanes .row.lane'),
  ]
  const loadRows = (el: OASResource): HTMLElement[] => [
    ...shadowOf(el).querySelectorAll<HTMLElement>('.loads .row.load'),
  ]
  const laneSpacers = (el: OASResource): HTMLElement[] => [
    ...shadowOf(el).querySelectorAll<HTMLElement>('.lanes > .row-spacer'),
  ]
  const loadSpacers = (el: OASResource): HTMLElement[] => [
    ...shadowOf(el).querySelectorAll<HTMLElement>('.loads > .row-spacer'),
  ]

  /** N 资源共用一条单日任务（时间轴 1 个 period；每资源 1 条/1 柱），stub 视口 400×180 并重算窗口 */
  const mountMany = (n: number, vh = 180): OASResource => {
    const resources = Array.from({ length: n }, (_, i) => ({ id: `r${i}`, name: `R${i}` }))
    const task = { id: 't0', name: 'T', start: '2026-03-02', end: '2026-03-02', resources: resources.map((r) => r.id) }
    const el = mount({
      scale: 'day',
      resources: JSON.stringify(resources),
      tasks: JSON.stringify([task]),
    })
    const sc = shadowOf(el).querySelector<HTMLElement>('.scroller')!
    Object.defineProperty(sc, 'clientWidth', { value: 400, configurable: true })
    Object.defineProperty(sc, 'clientHeight', { value: vh, configurable: true })
    el.requestUpdate()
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
    const sc = shadowOf(el).querySelector<HTMLElement>('.scroller')!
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
    const sc = shadowOf(el).querySelector<HTMLElement>('.scroller')!
    // 只 stub clientWidth（列虚拟化生效），clientHeight 保持 0 → 行虚拟化回落全量
    Object.defineProperty(sc, 'clientWidth', { value: 400, configurable: true })
    el.requestUpdate()
    expect(laneRows(el).length, '泳道行全量渲染').toBe(N)
    expect(loadRows(el).length, '负载行全量渲染').toBe(N)
    expect(laneSpacers(el).length, '全量模式无 spacer（DOM 与旧实现一致）').toBe(0)
    expect(loadSpacers(el).length, '全量模式无 spacer').toBe(0)
  })

  it('④ 纵向滚动窗口平移：窗口内存活行的条节点被复用（聚焦条不丢焦点）', async () => {
    const el = mountMany(500)
    const sc = shadowOf(el).querySelector<HTMLElement>('.scroller')!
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
    const sc = shadowOf(el).querySelector<HTMLElement>('.scroller')!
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
    const sc = shadowOf(el).querySelector<HTMLElement>('.scroller')!
    Object.defineProperty(sc, 'clientHeight', { value: 180, configurable: true })
    expect(() => el.requestUpdate(), '空数据窗口化不抛').not.toThrow()
    expect(laneRows(el).length).toBe(0)
    expect(laneSpacers(el).length).toBe(0)
    expect(loadRows(el).length).toBe(0)
  })

  // 该用例构造 60 资源 × 三年 day 档（1096 列）：行+列虚拟化同时生效，单次渲染/统计较重，
  // 在 CI 并发下贴 5s 默认上限（既有基线同样紧），显式放宽超时避免偶发红
  // 重用例（3 年 day 档 1096 列 × 60 资源）：单跑约 5s，CI 满载 runner 实测 6 倍级慢——
  // 30s 上限被慢机顶穿（30589ms 超时），按慢机余量放宽到 90s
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
    const sc = shadowOf(el).querySelector<HTMLElement>('.scroller')!
    Object.defineProperty(sc, 'clientWidth', { value: 400, configurable: true })
    Object.defineProperty(sc, 'clientHeight', { value: 180, configurable: true })
    el.requestUpdate()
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

describe('OASResource 服务端窗口（windowed 行窗口 + 宿主托管时间轴范围）', { timeout: 30_000 }, () => {
  // 契约见 packages/ui/src/shared/window-data.ts：
  // - 行窗口：windowed + total + window-start，绝对行号半开区间，未覆盖派发 oas-window-request
  // - 范围：range-start/range-end（ISO，range-end 含当日）托管时间轴，未覆盖派发 oas-range-request
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  /** 冲刷一帧 rAF（scroll handler 的窗口重渲染与请求在下一帧执行） */
  const flushRaf = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))

  /** 内部窗口视图（只读诊断） */
  type WinInternals = {
    winMode: { windowed: boolean; total: number; windowStart: number; loaded: { start: number; end: number } }
    winColStart: number
    winColEnd: number
    winLaneStart: number
    winLaneEnd: number
    winLoadStart: number
    winLoadEnd: number
    periods: Array<{ startMs: number; endMs: number; label: string }>
    canvasW: number
    axisMs: { startMs: number; endMs: number } | null
  }
  const internals = (el: OASResource): WinInternals => el as unknown as WinInternals

  const scrollerOf = (el: OASResource): HTMLElement => shadowOf(el).querySelector<HTMLElement>('.scroller')!
  const laneRows = (el: OASResource): HTMLElement[] => [
    ...shadowOf(el).querySelectorAll<HTMLElement>('.lanes .row.lane'),
  ]
  const loadRows = (el: OASResource): HTMLElement[] => [
    ...shadowOf(el).querySelectorAll<HTMLElement>('.loads .row.load'),
  ]
  const laneSpacers = (el: OASResource): HTMLElement[] => [
    ...shadowOf(el).querySelectorAll<HTMLElement>('.lanes > .row-spacer'),
  ]
  const loadSpacers = (el: OASResource): HTMLElement[] => [
    ...shadowOf(el).querySelectorAll<HTMLElement>('.loads > .row-spacer'),
  ]
  /** 缺省 token 模型高（happy-dom 读不到 token → 回落缺省）：泳道行 36+1px、负载行 64+1px */
  const LANE_ROW_H = 37
  const LOAD_ROW_H = 65

  type RowReq = { start: number; end: number; reason: string }
  type RangeReq = { startMs: number; endMs: number; reason: string }
  const record = (el: OASResource): { rows: RowReq[]; ranges: RangeReq[] } => {
    const rows: RowReq[] = []
    const ranges: RangeReq[] = []
    el.addEventListener('oas-window-request', ((e: CustomEvent<RowReq>) => {
      rows.push(e.detail)
    }) as EventListener)
    el.addEventListener('oas-range-request', ((e: CustomEvent<RangeReq>) => {
      ranges.push(e.detail)
    }) as EventListener)
    return { rows, ranges }
  }

  /** 本地日零点（与组件 parseIsoDayMs 同构，TZ 无关地可复现期望值） */
  const dayMs = (iso: string): number => {
    const [y, m, d] = iso.split('-').map(Number)
    return new Date(y!, m! - 1, d!).getTime()
  }

  /** 只定时间轴、不产生任务条的任务（resources 空）：保证时间轴来自 2026 整年、泳道行高恒为单段 37px */
  const AXIS_TASKS = JSON.stringify([{ id: 'axis', name: 'A', start: '2026-01-01', end: '2026-12-31', resources: [] }])

  /**
   * windowed fixture：先按非 windowed 挂载（首帧无布局）→ stub 视口 → 逐条设置 windowed 相关属性。
   * 最后一次 setAttribute 触发的 update 即「切入 windowed 的首帧」（reason=init）。
   * 装载 n 行（id r{start}..r{start+n-1}）；tasks 只定轴不产条 → 行高恒 37px（虚拟化窗口推导可复现）。
   */
  const mountWindowed = (opts: {
    total: number | string
    loaded: number
    start?: number
    vw?: number
    vh?: number
    /** 覆盖默认 tasks（AXIS_TASKS：只定轴不产条）——用于需要真实条几何的用例 */
    tasks?: string
    /** 追加到宿主上的属性（如 dir=rtl / range-start / range-end），挂在 mount 之前（首帧即生效） */
    attrs?: Record<string, string>
  }): { el: OASResource; reqs: { rows: RowReq[]; ranges: RangeReq[] } } => {
    const start = opts.start ?? 0
    const resources = Array.from({ length: opts.loaded }, (_, i) => ({ id: `r${start + i}`, name: `R${start + i}` }))
    const el = mount({
      scale: 'day',
      resources: JSON.stringify(resources),
      tasks: opts.tasks ?? AXIS_TASKS,
      ...(opts.attrs ?? {}),
    })
    const sc = scrollerOf(el)
    Object.defineProperty(sc, 'clientWidth', { value: opts.vw ?? 400, configurable: true })
    Object.defineProperty(sc, 'clientHeight', { value: opts.vh ?? 180, configurable: true })
    const reqs = record(el)
    el.setAttribute('total', String(opts.total))
    el.setAttribute('window-start', String(start))
    el.setAttribute('windowed', '')
    return { el, reqs }
  }

  // ===== 行窗口（windowed）=====

  it('⑧ windowed 首帧 init：期望区间 [0,17) 未被已装载 [0,10) 覆盖 → 派发行请求', () => {
    const { reqs } = mountWindowed({ total: 500, loaded: 10 })
    // 可视 [0,9)（180/37 = 4.86 → 5 行 + 两侧 buffer 4）± margin 8 → 期望 [0,17)
    expect(reqs.rows, 'init 请求：绝对行半开区间 + reason').toEqual([{ start: 0, end: 17, reason: 'init' }])
    expect(reqs.ranges, '未提供 range-* → 无范围请求').toEqual([])
  })

  it('⑨ 反证：已装载区间覆盖期望区间 → 不派发行请求；缺 windowed 属性 → 完全不派', () => {
    const covered = mountWindowed({ total: 500, loaded: 20 })
    expect(covered.reqs.rows, '已装载 [0,20) ⊇ 期望 [0,17) → 不派').toEqual([])

    // 反证：windowed 属性缺失时 total / window-start 只是普通属性，回落本地全量口径
    const plain = mount({
      scale: 'day',
      resources: JSON.stringify([{ id: 'r1', name: 'R1' }]),
      tasks: AXIS_TASKS,
      total: '500',
      'window-start': '0',
    })
    const sc = scrollerOf(plain)
    Object.defineProperty(sc, 'clientWidth', { value: 400, configurable: true })
    Object.defineProperty(sc, 'clientHeight', { value: 180, configurable: true })
    const plainReqs = record(plain)
    plain.requestUpdate()
    expect(internals(plain).winMode.windowed, '缺 windowed 属性 → 不生效').toBe(false)
    expect(plainReqs.rows, '非 windowed 不派行请求').toEqual([])
  })

  it('⑩ 滚动 → scroll 请求；宿主回填后按绝对行号渲染且 spacer 总高守恒', async () => {
    const { el, reqs } = mountWindowed({ total: 500, loaded: 20 })
    expect(reqs.rows, '初装已覆盖期望区间（无 init）').toEqual([])
    const sc = scrollerOf(el)

    sc.scrollTop = 400
    sc.dispatchEvent(new Event('scroll'))
    await flushRaf()
    // 可视 [5,19)（floor((400−33)/37)=9 −4）± margin 8 → 期望 [0,27)，已装载 [0,20) 不覆盖
    expect(reqs.rows, 'scroll 请求（reason=scroll，非 init/data）').toEqual([{ start: 0, end: 27, reason: 'scroll' }])

    // 宿主回填绝对行 [100,140) 并滚到该区
    reqs.rows.length = 0
    el.setAttribute(
      'resources',
      JSON.stringify(Array.from({ length: 40 }, (_, i) => ({ id: `r${100 + i}`, name: `R${100 + i}` }))),
    )
    el.setAttribute('window-start', '100')
    sc.scrollTop = 3733 // (100 − 4) × 37 + 33 → 行窗口 [96,109)
    sc.dispatchEvent(new Event('scroll'))
    await flushRaf()

    const ids = laneRows(el).map((r) => r.dataset['resourceId'])
    expect(ids[0], '首渲染行 = 绝对行 100（按绝对行号定位，非本地 0）').toBe('r100')
    expect(ids.length, '可视 [96,109) ∩ 装载 [100,140) = 9 行').toBe(9)
    const [top, bottom] = laneSpacers(el) as [HTMLElement, HTMLElement]
    expect(top.style.height, '行 0..99 未装载 → 顶部占位 = 100 × 37').toBe(`${100 * LANE_ROW_H}px`)
    const sum = Number.parseFloat(top.style.height) + ids.length * LANE_ROW_H + Number.parseFloat(bottom.style.height)
    expect(Math.round(sum), '泳道区总高守恒 = 500 × 37（不随窗口位置漂移）').toBe(500 * LANE_ROW_H)
    // 画布宽守恒：轨道宽 = canvasW（365 天 × 36）
    expect(shadowOf(el).querySelector<HTMLElement>('.lane .track')!.style.width).toBe(`${365 * 36}px`)
    // 请求区间只取与视口相交的区（负载区此时远在下方 → 不并入，否则 need 会被拉回行 0）
    expect(reqs.rows.at(-1), '回填/滚动后按需再派（reason=scroll，区间限可视行窗）').toEqual({
      start: 88,
      end: 117,
      reason: 'scroll',
    })
  })

  it('⑪ windowed 但视口高不可测（clientHeight=0）→ 不派请求，已装载行全量渲染且尾部占位守恒', () => {
    const { el, reqs } = mountWindowed({ total: 500, loaded: 30, vh: 0 })
    expect(reqs.rows, '无 virtualization 通道 → 不外扩请求（防请求发散）').toEqual([])
    expect(laneRows(el).length, '已装载 30 行全量渲染（回落）').toBe(30)
    const [top, bottom] = laneSpacers(el) as [HTMLElement, HTMLElement]
    expect(Number.parseFloat(top.style.height), '切片起点 0 → 顶部无未装载占位').toBe(0)
    expect(Number.parseFloat(bottom.style.height), '尾部未装载 470 行 → 占位 470 × 37').toBe(470 * LANE_ROW_H)
  })

  it('⑫ windowed 告警：负载统计基于部分数据 + 缺 range-* 回落（实例级各一次）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { el } = mountWindowed({ total: 500, loaded: 10 })
    const msgs = warn.mock.calls.map((c) => String(c[0]))
    expect(
      msgs.some((m) => m.includes('负载/超载统计仅基于已装载')),
      '负载/超载基于部分数据的告警',
    ).toBe(true)
    expect(
      msgs.some((m) => m.includes('range-start/range-end')),
      '缺轴范围回落告警',
    ).toBe(true)
    const n = warn.mock.calls.length
    el.requestUpdate()
    el.setAttribute('window-start', '0')
    expect(warn.mock.calls.length, '实例级去重：后续 update 不重复告警').toBe(n)

    // 反证：提供**两个**合法 range-* 后不再有「范围不可用」告警（该告警确由范围缺失/非法触发）。
    // 注意属性是逐条设置的：仅 range-start 在场的中间态属「给了其一但不可用」（告警），故在两条
    // 都落定后清一次告警记录，再断言「齐备后不再告警」。
    warn.mockClear()
    el.setAttribute('range-start', '2026-01-01')
    el.setAttribute('range-end', '2026-12-31')
    warn.mockClear()
    el.requestUpdate()
    expect(
      warn.mock.calls.map((c) => String(c[0])).some((m) => m.includes('range-start/range-end')),
      '已提供完整范围 → 不再回落告警',
    ).toBe(false)

    // 反证：非 windowed 缺 range-* 不告警（回落是既有口径，非配置错误）
    warn.mockClear()
    mount({ scale: 'day', resources: JSON.stringify([{ id: 'r1', name: 'R1' }]), tasks: AXIS_TASKS })
    expect(warn.mock.calls.length, '非 windowed 不产生 windowed 告警').toBe(0)
  })

  it('⑬ windowed 负载统计保留「部分数据」口径：负载行/柱只按已装载切片渲染、尾部占位按 total', () => {
    const resources = Array.from({ length: 3 }, (_, i) => ({ id: `r${i}`, name: `R${i}` }))
    const tasks = [{ id: 't0', name: 'T', start: '2026-01-05', end: '2026-01-05', resources: ['r0', 'r1', 'r2'] }]
    const el = mount({ scale: 'day', resources: JSON.stringify(resources), tasks: JSON.stringify(tasks) })
    const sc = scrollerOf(el)
    Object.defineProperty(sc, 'clientWidth', { value: 400, configurable: true })
    Object.defineProperty(sc, 'clientHeight', { value: 180, configurable: true })
    el.setAttribute('total', '500')
    el.setAttribute('window-start', '0')
    el.setAttribute('windowed', '')
    expect(loadRows(el).length, '负载行仅已装载 3 行（非 total 500）').toBe(3)
    expect(
      shadowOf(el).querySelectorAll('.load .pillar').length,
      '柱只来自已装载任务（部分数据口径由宿主补全量）',
    ).toBeLessThanOrEqual(3)
    const [top, bottom] = loadSpacers(el) as [HTMLElement, HTMLElement]
    expect(Number.parseFloat(top.style.height)).toBe(0)
    expect(Number.parseFloat(bottom.style.height), '负载区尾部占位 (500−3) × 65').toBe(497 * LOAD_ROW_H)
  })

  it('⑭ 非 windowed 行为不变：既有全量口径下窗口化渲染仍无任何请求', () => {
    const resources = Array.from({ length: 200 }, (_, i) => ({ id: `r${i}`, name: `R${i}` }))
    const el = mount({ scale: 'day', resources: JSON.stringify(resources), tasks: AXIS_TASKS })
    const sc = scrollerOf(el)
    Object.defineProperty(sc, 'clientWidth', { value: 400, configurable: true })
    Object.defineProperty(sc, 'clientHeight', { value: 180, configurable: true })
    const reqs = record(el)
    el.requestUpdate()
    sc.scrollTop = 100 * LANE_ROW_H
    sc.dispatchEvent(new Event('scroll'))
    expect(reqs.rows, '200 行全在本地（装载区间覆盖一切窗口）→ 永不请求').toEqual([])
    expect(reqs.ranges).toEqual([])
    expect(laneRows(el).length, '本地行窗口照常生效（< 200）').toBeLessThan(200)
  })

  it('㉑ windowed 窗口完全落在装载区外：不渲染行但 spacer 总高守恒、请求区间锚定可视行窗', async () => {
    const { el, reqs } = mountWindowed({ total: 500, loaded: 20 })
    expect(reqs.rows, '初装已覆盖期望区间（无 init）').toEqual([])
    const sc = scrollerOf(el)
    // 装载 [0,20)；滚到绝对行 ~300（远超装载区）→ 行窗口 [295,308) 与装载区无交集
    sc.scrollTop = 300 * LANE_ROW_H
    sc.dispatchEvent(new Event('scroll'))
    await flushRaf()
    expect(laneRows(el).length, '窗口与装载区无交集 → 不渲染任何行').toBe(0)
    const [top, bottom] = laneSpacers(el) as [HTMLElement, HTMLElement]
    const sum = Number.parseFloat(top.style.height) + Number.parseFloat(bottom.style.height)
    expect(Math.round(sum), '无行渲染时 spacer 总高仍 = 500 × 37（空交集不虚增）').toBe(500 * LANE_ROW_H)
    // 反证：若把离屏区的夹取窗口（负载区 = [0,9)）并入，need 会被拉回行 0（这里必须是可视行窗 ±8）
    expect(reqs.rows.at(-1), '请求区间锚定可视行窗 [295,308) ± 8').toEqual({
      start: 287,
      end: 316,
      reason: 'scroll',
    })
  })

  it('㉒ windowed 滚入负载区：离屏的泳道区不并入请求区间，负载区行窗独立生效', async () => {
    // 装载 [200,220)；滚到负载区顶（泳道区 500×37 = 18500 之上已离屏、负载区开始可见）
    const { el, reqs } = mountWindowed({ total: 500, loaded: 20, start: 200 })
    expect(reqs.rows, '初装：行窗口 [0,9) 不被装载 [200,220) 覆盖 → init').toEqual([
      { start: 0, end: 17, reason: 'init' },
    ])
    reqs.rows.length = 0
    const sc = scrollerOf(el)
    sc.scrollTop = 18600 // loadTop ≈ 33 + 18500 + 33 = 18566 → 负载区 [0,8) 可见
    sc.dispatchEvent(new Event('scroll'))
    await flushRaf()
    expect(laneRows(el).length, '泳道区已整体离屏 → 不渲染泳道行').toBe(0)
    expect(loadRows(el).length, '负载区窗口 [0,8) 与装载 [200,220) 无交集 → 也不渲染').toBe(0)
    const [top, bottom] = loadSpacers(el) as [HTMLElement, HTMLElement]
    const sum = Number.parseFloat(top.style.height) + Number.parseFloat(bottom.style.height)
    expect(Math.round(sum), '负载区 spacer 总高仍 = 500 × 65（空交集不虚增）').toBe(500 * LOAD_ROW_H)
    // 负载区此时显示绝对行 0..8（它自己的滚动坐标）→ 请求区间即为该窗 ±8（而非被泳道区抬高）
    expect(reqs.rows.at(-1), '请求区间取负载区行窗（泳道区离屏不并入）').toEqual({
      start: 0,
      end: 16,
      reason: 'scroll',
    })
  })

  // ===== 宿主托管时间轴范围（range-start / range-end）=====

  /** 任务远离轴范围：若轴被忽略（回落任务 min/max）则 period 数与刻度完全不同 */
  const FAR_TASKS = JSON.stringify([{ id: 'far', name: 'F', start: '2027-06-01', end: '2027-06-02', resources: [] }])
  const mountAxis = (extra: Record<string, string> = {}): OASResource =>
    mount({ scale: 'day', resources: JSON.stringify([{ id: 'r1', name: 'R1' }]), tasks: FAR_TASKS, ...extra })

  it('⑮ 轴托管：period 由 range-* 生成（非任务 min/max）+ 首帧 init 范围请求', () => {
    const el = mountAxis()
    const sc = scrollerOf(el)
    Object.defineProperty(sc, 'clientWidth', { value: 400, configurable: true })
    Object.defineProperty(sc, 'clientHeight', { value: 180, configurable: true })
    const ranges: RangeReq[] = []
    el.addEventListener('oas-range-request', ((e: CustomEvent<RangeReq>) => {
      ranges.push(e.detail)
    }) as EventListener)
    el.setAttribute('range-start', '2026-01-01')
    el.setAttribute('range-end', '2026-12-31')
    // 轴 = [2026-01-01, 2027-01-01)（range-end 含当日）→ day 档 365 列
    expect(internals(el).periods.length, 'period 覆盖宿主给定范围（365 天）而非任务 2 天').toBe(365)
    expect(tickTexts(el)[0], '首刻度 = 轴起点').toBe('01-01')
    expect(internals(el).canvasW).toBe(365 * 36)
    // 可视列窗 [0,16)（400/36 = 11.1 → 12 列 + overscan 4）→ 可视时长 16 天 → need 前后各扩 16 天
    expect(ranges, 'need 起点早于轴起点 → 未覆盖 → 派发（半开 ms）').toEqual([
      { startMs: dayMs('2025-12-16'), endMs: dayMs('2026-02-02'), reason: 'init' },
    ])
  })

  it('⑯ 反证：列窗位于轴中部（need ⊆ 轴）→ 不派范围请求', async () => {
    const el = mountAxis({ 'range-start': '2026-01-01', 'range-end': '2026-12-31' })
    const sc = scrollerOf(el)
    Object.defineProperty(sc, 'clientWidth', { value: 400, configurable: true })
    Object.defineProperty(sc, 'clientHeight', { value: 180, configurable: true })
    const ranges: RangeReq[] = []
    el.addEventListener('oas-range-request', ((e: CustomEvent<RangeReq>) => {
      ranges.push(e.detail)
    }) as EventListener)
    el.requestUpdate()
    expect(ranges.length, '前置：轴头部 need 越界 → 已派 1 次（断言非空，防下条恒真）').toBe(1)
    sc.scrollLeft = 6624 // floor(6624/36) = 184 → 列窗 [180,200)，位于轴中部
    sc.dispatchEvent(new Event('scroll'))
    await flushRaf()
    expect(internals(el).winColStart, '列窗已滚到轴中部').toBe(180)
    expect(ranges.length, 'need ⊆ 轴 → 无新请求').toBe(1)
  })

  it('⑰ 范围请求去重与复位：同 need 不重复；被轴覆盖后复位，同一 need 可再派', async () => {
    const el = mountAxis({ 'range-start': '2026-01-01', 'range-end': '2026-12-31' })
    const sc = scrollerOf(el)
    Object.defineProperty(sc, 'clientWidth', { value: 400, configurable: true })
    Object.defineProperty(sc, 'clientHeight', { value: 180, configurable: true })
    const ranges: RangeReq[] = []
    el.addEventListener('oas-range-request', ((e: CustomEvent<RangeReq>) => {
      ranges.push(e.detail)
    }) as EventListener)
    el.requestUpdate()
    expect(ranges.length, '轴头部越界 → 1 次').toBe(1)
    const headNeed = { ...ranges[0]! }

    // 同列窗内微滚（不改窗口）→ need 相同 → 去重
    sc.scrollLeft = 10
    sc.dispatchEvent(new Event('scroll'))
    await flushRaf()
    expect(ranges.length, '同一 need 不重复派发').toBe(1)

    // 滚到轴中部：need ⊆ 轴 → 覆盖 → 去重状态复位（仍不派）
    sc.scrollLeft = 6624 // floor(6624/36) = 184 → 列窗 [180,200)
    sc.dispatchEvent(new Event('scroll'))
    await flushRaf()
    expect(internals(el).winColStart, '列窗已到轴中部').toBe(180)
    expect(ranges.length, 'need ⊆ 轴 → 不派').toBe(1)

    // 滚回轴头部：need 与首次完全相同——若去重未被覆盖复位则应被抑制，故本条即复位证明
    sc.scrollLeft = 0
    sc.dispatchEvent(new Event('scroll'))
    await flushRaf()
    expect(ranges.length, '复位后同一 need 可再派').toBe(2)
    // 区间逐位相同（reason 由触发路径决定：首帧 data / 本次 scroll）——同 need 能再派即复位证明
    expect({ startMs: ranges[1]!.startMs, endMs: ranges[1]!.endMs }).toEqual({
      startMs: headNeed.startMs,
      endMs: headNeed.endMs,
    })

    // 滚到轴尾（列窗夹取到末端）→ need 越界 → 再派
    sc.scrollLeft = 999999
    sc.dispatchEvent(new Event('scroll'))
    await flushRaf()
    expect(ranges.length, '轴尾越界 → 再派').toBe(3)
    expect(ranges[2]!.endMs, '轴尾 need 越过轴末（2027-01-01）').toBeGreaterThan(dayMs('2027-01-01'))
  })

  it('⑱ 轴托管但列虚拟化未生效（画布不溢出视口）→ 不派范围请求', () => {
    const el = mountAxis({ 'range-start': '2026-01-01', 'range-end': '2026-01-05' }) // 5 天 = 180px < 视口
    const sc = scrollerOf(el)
    Object.defineProperty(sc, 'clientWidth', { value: 400, configurable: true })
    Object.defineProperty(sc, 'clientHeight', { value: 180, configurable: true })
    const ranges: RangeReq[] = []
    el.addEventListener('oas-range-request', ((e: CustomEvent<RangeReq>) => {
      ranges.push(e.detail)
    }) as EventListener)
    el.requestUpdate()
    expect(internals(el).canvasW, '轴 5 天 × 36 = 180px').toBe(180)
    expect(ranges, '全轴可见（列窗 = 全量）→ 无「滚出轴范围」通道 → 不派').toEqual([])
  })

  // ===== 两类窗口并存 / 失效回落 =====

  it('⑲ windowed + 轴托管：行请求与范围请求各自按需派发（互不干扰）', () => {
    const resources = Array.from({ length: 10 }, (_, i) => ({ id: `r${i}`, name: `R${i}` }))
    const el = mount({ scale: 'day', resources: JSON.stringify(resources), tasks: '[]' })
    const sc = scrollerOf(el)
    Object.defineProperty(sc, 'clientWidth', { value: 400, configurable: true })
    Object.defineProperty(sc, 'clientHeight', { value: 180, configurable: true })
    const reqs = record(el)
    el.setAttribute('total', '500')
    el.setAttribute('window-start', '0')
    el.setAttribute('windowed', '')
    el.setAttribute('range-start', '2026-01-01')
    el.setAttribute('range-end', '2026-12-31')
    expect(reqs.rows, '行请求：init 一次，need [0,17)').toEqual([{ start: 0, end: 17, reason: 'init' }])
    expect(reqs.ranges.length, '范围请求：init 一次（轴切换后仍只 init）').toBe(1)
    expect(reqs.ranges[0]!.reason).toBe('init')
    // 轴范围把时间轴撑到 365 天（tasks 为空也成立：轴托管不依赖任务）
    expect(tickTexts(el).length, '刻度按列窗口渲染（400/36 + 双侧 overscan 4）').toBe(16)
  })

  it('⑳ total 非法 / 为 0 → windowed 不生效，回落本地全量口径（无行请求、绝对行号被忽略）', () => {
    const resources = JSON.stringify(Array.from({ length: 30 }, (_, i) => ({ id: `r${i}`, name: `R${i}` })))
    const el = mount({
      scale: 'day',
      resources,
      tasks: AXIS_TASKS,
      windowed: '',
      total: 'abc',
      'window-start': '0',
    })
    const sc = scrollerOf(el)
    Object.defineProperty(sc, 'clientWidth', { value: 400, configurable: true })
    Object.defineProperty(sc, 'clientHeight', { value: 180, configurable: true })
    const reqs = record(el)
    el.requestUpdate()
    expect(internals(el).winMode.windowed, 'total 非法 → windowed 不生效').toBe(false)
    expect(reqs.rows, '非 windowed 不派行请求').toEqual([])
    expect(laneRows(el).length, '本地全量口径：30 行按窗口渲染（< 30）').toBeLessThan(30)
    expect(laneRows(el)[0]!.dataset['resourceId'], 'window-start 被忽略（本地第 0 行即首行）').toBe('r0')

    // total=0 同样不算 windowed（readWindowedMode 契约）
    el.setAttribute('total', '0')
    expect(internals(el).winMode.windowed).toBe(false)
  })

  // ===== ：a11y 行网格（aria-rowcount / aria-rowindex）=====

  it('㉓ a11y：aria-rowcount = total（全量行空间），aria-rowindex = 绝对行号 1 基（经 window-start 换算）', async () => {
    const { el } = mountWindowed({ total: 500, loaded: 40, start: 100 })
    const sc = scrollerOf(el)
    sc.scrollTop = 3733 // 绝对行窗 [96,109)
    sc.dispatchEvent(new Event('scroll'))
    await flushRaf()
    const lanes = shadowOf(el).querySelector<HTMLElement>('.lanes')!
    expect(lanes.getAttribute('role'), '泳道区为行网格（aria-rowcount/rowindex 的合法宿主）').toBe('grid')
    expect(lanes.getAttribute('aria-rowcount'), '全量行数口径 = total（非已装载 40）').toBe('500')
    const rows = laneRows(el)
    expect(rows.map((r) => r.dataset['resourceId'])[0], '首渲染行 = 绝对行 100').toBe('r100')
    // 可视 [96,109) ∩ 装载 [100,140) = 9 行 → 绝对行号 101..109（1 基，含 window-start 偏移）
    expect(rows.map((r) => r.getAttribute('aria-rowindex'))).toEqual([
      '101',
      '102',
      '103',
      '104',
      '105',
      '106',
      '107',
      '108',
      '109',
    ])
    expect(
      rows.map((r) => r.getAttribute('role')),
      '每行 role=row（否则 aria-rowindex 无合法宿主）',
    ).toEqual(new Array(9).fill('row'))
    expect(rows[0]!.querySelector('.name')!.getAttribute('role'), '资源名为 rowheader').toBe('rowheader')
    expect(rows[0]!.querySelector('.track')!.getAttribute('role'), '时间轴单元格为 gridcell').toBe('gridcell')

    // 视口高不可测（回落全量渲染）时同样按绝对行号；aria-rowcount 仍取 total
    const flat = mountWindowed({ total: 500, loaded: 30, start: 10, vh: 0 })
    const flatRows = laneRows(flat.el)
    expect(flatRows.length, '回落全量渲染 30 行').toBe(30)
    expect(flatRows[0]!.getAttribute('aria-rowindex'), '首行 = window-start + 1').toBe('11')
    expect(flatRows.at(-1)!.getAttribute('aria-rowindex'), '末行 = window-start + 装载行数').toBe('40')
    expect(shadowOf(flat.el).querySelector('.lanes')!.getAttribute('aria-rowcount')).toBe('500')
  })

  it('㉔ RTL × windowed：绝对行渲染 / aria-rowindex / spacer 与 LTR 一致；条 left 镜像（left_LTR + left_RTL + w = canvasW）', async () => {
    // 轴任务（resources 空、不产条）+ 每行一条任务（同资源单条 → 段数 1 → 行模型高恒 37px）
    const tasks = JSON.stringify([
      { id: 'axis', name: 'A', start: '2026-01-01', end: '2026-12-31', resources: [] },
      ...Array.from({ length: 40 }, (_, i) => ({
        id: `t${100 + i}`,
        name: `T${100 + i}`,
        start: '2026-01-02',
        end: '2026-01-04',
        resources: [`r${100 + i}`],
      })),
    ])
    const ltr = mountWindowed({ total: 500, loaded: 40, start: 100, tasks })
    const rtl = mountWindowed({ total: 500, loaded: 40, start: 100, tasks, attrs: { dir: 'rtl' } })
    expect(rtl.el.hasAttribute('data-rtl'), 'RTL 生效标记').toBe(true)
    for (const f of [ltr, rtl]) {
      const sc = scrollerOf(f.el)
      sc.scrollTop = 3733 // 绝对行窗 [96,109)
      sc.dispatchEvent(new Event('scroll'))
    }
    await flushRaf()
    const lRows = laneRows(ltr.el)
    const rRows = laneRows(rtl.el)
    expect(
      rRows.map((r) => r.dataset['resourceId']),
      'RTL 同按绝对行号定位',
    ).toEqual(lRows.map((r) => r.dataset['resourceId']))
    expect(
      rRows.map((r) => r.getAttribute('aria-rowindex')),
      'RTL 绝对行号与 LTR 一致',
    ).toEqual(lRows.map((r) => r.getAttribute('aria-rowindex')))
    const [lTop, lBottom] = laneSpacers(ltr.el) as [HTMLElement, HTMLElement]
    const [rTop, rBottom] = laneSpacers(rtl.el) as [HTMLElement, HTMLElement]
    expect(rTop.style.height, 'spacer 与 LTR 同（纵向与方向无关）').toBe(lTop.style.height)
    expect(rBottom.style.height).toBe(lBottom.style.height)
    // 横向镜像：同一 xStart 的条 left_LTR = xStart、left_RTL = canvasW − xStart − w
    const lBar = shadowOf(ltr.el).querySelector<HTMLElement>('.lanes .row.lane .bar')!
    const rBar = shadowOf(rtl.el).querySelector<HTMLElement>('.lanes .row.lane .bar')!
    const lLeft = Number.parseFloat(lBar.style.left)
    const rLeft = Number.parseFloat(rBar.style.left)
    const w = Number.parseFloat(lBar.style.width)
    expect(lLeft, 'LTR 基准 left = 1 天 × 36').toBe(36)
    expect(w, '条宽 = 3 天 × 36').toBe(3 * 36)
    expect(rLeft, 'RTL：left = canvasW − xStart − w').toBe(internals(ltr.el).canvasW - lLeft - w)
  })

  it('㉕ RTL × 轴托管：负值 scrollLeft 模型下列窗口与范围请求机制同 LTR（轴中不派 / 轴头复位再派）', async () => {
    const { el, reqs } = mountWindowed({
      total: 500,
      loaded: 10,
      attrs: { dir: 'rtl', 'range-start': '2026-01-01', 'range-end': '2026-12-31' },
    })
    expect(el.hasAttribute('data-rtl'), 'RTL 生效标记').toBe(true)
    expect(reqs.ranges.length, '首帧 init 范围请求').toBe(1)
    const sc = scrollerOf(el)
    // RTL 负值 scrollLeft：|scrollLeft| = 自初始端滚出距离（与 LTR 正 scrollLeft 同口径）
    sc.scrollLeft = -6624
    sc.dispatchEvent(new Event('scroll'))
    await flushRaf()
    expect(internals(el).winColStart, 'RTL 列窗与 LTR 同（|scrollLeft| 口径）').toBe(180)
    expect(reqs.ranges.length, 'need ⊆ 轴 → 无新范围请求').toBe(1)
    sc.scrollLeft = 0
    sc.dispatchEvent(new Event('scroll'))
    await flushRaf()
    expect(reqs.ranges.length, '回到轴头（去重状态复位）→ 同一 need 可再派').toBe(2)
  })

  // ===== ：切片越界（window-start + 装载行数 > total）=====

  it('㉖ 切片越界：越界行被丢弃（不渲染）+ devWarn 一次（实例级）', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const { el } = mountWindowed({ total: 100, loaded: 40, start: 80 })
      const sliceMsgs = (): string[] =>
        warn.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('超出全量范围'))
      expect(sliceMsgs().length, '切片越界告警一次').toBe(1)
      expect(sliceMsgs()[0], '告警含窗口起点').toContain('window-start 80')
      expect(sliceMsgs()[0], '告警含全量行数依据').toContain('total 100')

      const sc = scrollerOf(el)
      sc.scrollTop = 95 * LANE_ROW_H // 绝对行窗 [90,100)（夹到 total 100）
      sc.dispatchEvent(new Event('scroll'))
      await flushRaf()
      const ids = laneRows(el).map((r) => r.dataset['resourceId'])
      expect(ids.length, '窗口 ∩ total = 10 行（装载的越界 20 行不渲染）').toBe(10)
      expect(ids.at(-1), '末行 = total − 1 = r99（越界部分丢弃）').toBe('r99')
      expect(ids.length, '远少于装载的 40 行（越界行确未进 DOM）').toBeLessThan(40)
      expect(shadowOf(el).querySelector('.lanes')!.getAttribute('aria-rowcount'), '行数口径 = total').toBe('100')
      const [top, bottom] = laneSpacers(el) as [HTMLElement, HTMLElement]
      const sum = Number.parseFloat(top.style.height) + ids.length * LANE_ROW_H + Number.parseFloat(bottom.style.height)
      expect(Math.round(sum), '滚动总高按 total 守恒（越界行不计入）').toBe(100 * LANE_ROW_H)

      el.requestUpdate()
      expect(sliceMsgs().length, '实例级去重：后续 update 不重复告警').toBe(1)
    } finally {
      warn.mockRestore()
    }
  })

  // ===== ：range-* 「给了但不可用」（只有其一 / 颠倒）=====

  it('㉗ windowed × 轴非法：忽略轴托管 + devWarn 一次 + 回落数据派生（单测反证 period 数）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const invalidMsgs = (): string[] => warn.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('非法'))

      // ① 只有 range-start
      const onlyStart = mountWindowed({ total: 500, loaded: 10, attrs: { 'range-start': '2026-06-01' } })
      expect(internals(onlyStart.el).axisMs, '轴被忽略（axisMs = null）').toBeNull()
      expect(internals(onlyStart.el).periods.length, '回落数据派生：AXIS_TASKS 覆盖 2026 全年 → 365 天').toBe(365)
      expect(invalidMsgs().length, '只有其一时告警一次').toBe(1)
      onlyStart.el.requestUpdate()
      expect(invalidMsgs().length, '实例级去重').toBe(1)

      // ② 颠倒（range-start 晚于 range-end）
      warn.mockClear()
      const reversed = mountWindowed({
        total: 500,
        loaded: 10,
        attrs: { 'range-start': '2026-12-31', 'range-end': '2026-01-01' },
      })
      expect(internals(reversed.el).axisMs).toBeNull()
      expect(internals(reversed.el).periods.length, '颠倒同样回落数据派生（365 天而非 1 天）').toBe(365)
      expect(invalidMsgs().length, '颠倒告警一次').toBe(1)

      // 反证：合法轴 → 不产生「非法」告警
      warn.mockClear()
      mountWindowed({
        total: 500,
        loaded: 10,
        attrs: { 'range-start': '2026-01-01', 'range-end': '2026-12-31' },
      })
      expect(invalidMsgs().length, '合法轴不告警').toBe(0)

      // 反证：两者都不给 → 走「未提供」告警（措辞与「非法」区分，不重复报）
      warn.mockClear()
      mountWindowed({ total: 500, loaded: 10 })
      const msgs = warn.mock.calls.map((c) => String(c[0]))
      expect(
        msgs.some((m) => m.includes('未提供 range-start/range-end')),
        '未提供 → 缺范围告警',
      ).toBe(true)
      expect(invalidMsgs().length, '未提供 ≠ 非法').toBe(0)
    } finally {
      warn.mockRestore()
    }
  })
})
