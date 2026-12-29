import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { OASGantt } from './index.js'
import { pickVisibleLabels, ganttRenderDiag } from './oas-gantt.js'
import { getSharedResourcePool, createResourcePool, ResourcePool } from '../resource/pool/index.js'
import { computeResourceConflicts } from './oas-gantt.js'
import { stableStringify, parseTaskDate, addLocalDays } from './gantt-utils.js'
import { laneLoadCells, laneResourceId, LANE_LOAD_CELLS } from './gantt-helpers.js'
import { toISODate } from '../../form/calendar/date-grid.js'
import type { GanttTask, GanttResourceConflict, GanttResourceConflictDetail } from './index.js'
import type { GanttLevelDetail, GanttLevelOptions, GanttTasksChangeDetail } from './oas-gantt.js'
import {
  TG,
  mount,
  shadowOf,
  bars,
  barOf,
  nameRows,
  dragSeq,
  BASE_TASKS,
  taskOf,
  stubRect,
  mountWindowed,
  flushRaf,
  DAY_MS,
  taskSlice,
  tbodyOf,
} from './gantt-test-utils.js'

import { readShadowStyleText } from '@oas-ui/core/styles'
describe('OASGantt 行虚拟滚动', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  function bigTasks(n: number): GanttTask[] {
    const out: GanttTask[] = []
    for (let i = 0; i < n; i++) {
      const d = 1 + (i % 28)
      out.push({
        id: `k${i}`,
        name: `任务${i}`,
        start: `2026-03-${String(d).padStart(2, '0')}`,
        end: `2026-03-${String(Math.min(d + 2, 28)).padStart(2, '0')}`,
      })
    }
    return out
  }

  it('行数远超视口：只渲染窗口行；.inner 总高 = 行数×行高', () => {
    const el = mount({
      tasks: JSON.stringify(bigTasks(60)),
      height: '180',
      'row-height': '36',
    })
    const rendered = shadowOf(el).querySelectorAll('.bars .bar').length
    expect(rendered, '窗口行数应远小于 60').toBeLessThan(20)
    const inner = shadowOf(el).querySelector<HTMLElement>('.inner')!
    expect(Number.parseFloat(inner.style.height)).toBe(60 * 36)
  })

  it('scrollTo(id)：滚到目标行后窗口包含该行（渲染出对应 bar）', () => {
    const el = mount({ tasks: JSON.stringify(bigTasks(60)), height: '180', 'row-height': '36' })
    el.scrollToTask('k50')
    expect(barOf(el, 'k50').getAttribute('data-id')).toBe('k50')
  })

  it('虚拟滚动下依赖两行均在窗口才画线；任一端滚出则省略', () => {
    const tasks = bigTasks(60)
    tasks[0] = { ...tasks[0]!, dependencies: [{ id: 'k55' }] }
    const el = mount({ tasks: JSON.stringify(tasks), height: '180', 'row-height': '36' })
    // k0 与 k55 都不在首屏窗口 → 无线
    expect(shadowOf(el).querySelectorAll('svg.links path[data-from]').length).toBe(0)
    el.scrollToTask('k55')
    // 现在窗口在尾部，k55 可见但 k0 不可见 → 仍无线
    expect(shadowOf(el).querySelectorAll('svg.links path[data-from]').length).toBe(0)
  })
})

describe('OASGantt 选择变化增量渲染（选择不重跑全量构建）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  interface GanttSelPriv {
    rows: Array<{ task: { id: string } }>
    units: unknown[]
    criticalIds: Set<string>
    conflictIds: Set<string>
    rowIndexById: Map<string, number>
  }
  const priv = (el: OASGantt): GanttSelPriv => el as unknown as GanttSelPriv

  /** 万行数据（id k0..k<N-1>，日期在 3 月内滚动复用） */
  function hugeTasks(n: number): GanttTask[] {
    return Array.from({ length: n }, (_, i) => {
      const d = 1 + (i % 28)
      return {
        id: `k${i}`,
        name: `任务${i}`,
        start: `2026-03-${String(d).padStart(2, '0')}`,
        end: `2026-03-${String(Math.min(d + 2, 28)).padStart(2, '0')}`,
      }
    })
  }

  /** 全量重算诊断计数快照（模块级累加，取差值判定） */
  const snap = (): { rowBuilds: number; unitBuilds: number; cpComputes: number } => ({ ...ganttRenderDiag })

  /** 行点选（pointerdown 到行 + pointerup 到 document，组件的 rowPending 收口路径） */
  function clickRow(el: OASGantt, id: string, mods: { shiftKey?: boolean; ctrlKey?: boolean } = {}): void {
    const row = shadowOf(el).querySelector<HTMLElement>(`.row-name[data-key="${id}"]`)!
    const down = new PointerEvent('pointerdown', { bubbles: true, composed: true, pointerId: 1, button: 0 })
    Object.defineProperty(down, 'clientX', { value: 40 })
    Object.defineProperty(down, 'clientY', { value: 40 })
    row.dispatchEvent(down)
    const up = new PointerEvent('pointerup', { bubbles: true, composed: true, pointerId: 1 })
    Object.defineProperty(up, 'shiftKey', { value: !!mods.shiftKey })
    Object.defineProperty(up, 'ctrlKey', { value: !!mods.ctrlKey })
    document.dispatchEvent(up)
  }

  it('万行：仅改 selection（property 多次 + 点选）→ 行树/刻度/关键路径零重建，DOM 节点身份不变', () => {
    const el = mount({
      tasks: JSON.stringify(hugeTasks(10000)),
      'show-critical-path': '',
      height: '320',
      'row-height': '36',
    })
    const g = priv(el)
    // 挂载本身已发生一次全量构建 → 计数非恒 0（否则「不增」断言是假绿）
    const base = snap()
    // 诊断计数随挂载期间的渲染次数（本用例为 6/6/2），属实现细节，无稳定精确契约值；
    // 下界 1 即证明「挂载确实触发了全量构建」，与后续「不增」断言配合构成完整契约。
    expect(base.rowBuilds, '挂载触发 buildRows').toBeGreaterThanOrEqual(1)
    expect(base.unitBuilds, '挂载触发 buildUnits').toBeGreaterThanOrEqual(1)
    expect(base.cpComputes, '挂载触发关键路径计算').toBeGreaterThanOrEqual(1)
    // 选择集 ARIA：树容器声明多选语义（与 Ctrl/Shift/框选能力一致）
    expect(shadowOf(el).querySelector('.side-rows')!.getAttribute('aria-multiselectable')).toBe('true')

    const rowsRef = g.rows
    const unitsRef = g.units
    const critRef = g.criticalIds
    const k0Row = shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="k0"]')!
    const k0Bar = barOf(el, 'k0')
    const k1Row = shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="k1"]')!

    // property 通道 ×3 + 点选 ×2（单选 + Shift 区间连选）
    el.selection = ['k0']
    el.selection = ['k0', 'k1']
    el.selection = []
    clickRow(el, 'k2')
    clickRow(el, 'k3', { shiftKey: true })

    const after = snap()
    expect(after.rowBuilds, '选择变化不得触发 buildRows（万行下 O(总量) 行树 + 摘要聚合）').toBe(base.rowBuilds)
    expect(after.unitBuilds, '选择变化不得触发 buildUnits（O(轴长) 刻度构建）').toBe(base.unitBuilds)
    expect(after.cpComputes, '选择变化不得触发关键路径重算（O(V+E) CPM）').toBe(base.cpComputes)
    // 缓存复用：rows / units / criticalIds 为同一引用（未重建）
    expect(g.rows, 'rows 缓存复用').toBe(rowsRef)
    expect(g.units, 'units 缓存复用').toBe(unitsRef)
    expect(g.criticalIds, 'criticalIds 缓存复用').toBe(critRef)
    // DOM 节点身份不变（局部 patch，非整窗重建；重建会丢焦点/拖拽锚点）
    expect(shadowOf(el).querySelector('.row-name[data-key="k0"]')).toBe(k0Row)
    expect(shadowOf(el).querySelector('.row-name[data-key="k1"]')).toBe(k1Row)
    expect(barOf(el, 'k0')).toBe(k0Bar)
    // 选中态正确切换：取消选的 k0/k1 回未选中（行 class/aria/data + 条 class/data）
    expect(k0Row.classList.contains('selected')).toBe(false)
    expect(k0Row.getAttribute('aria-selected')).toBe('false')
    expect(k0Row.getAttribute('data-selected')).toBe('false')
    expect(k0Bar.classList.contains('selected')).toBe(false)
    expect(k0Bar.getAttribute('data-selected')).toBe('false')
    expect(k1Row.getAttribute('aria-selected')).toBe('false')
    // 选中的 k2/k3（Shift 区间连选）行与条都上选中态
    const k3Row = shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="k3"]')!
    expect(k3Row.classList.contains('selected')).toBe(true)
    expect(k3Row.getAttribute('aria-selected')).toBe('true')
    expect(k3Row.getAttribute('data-selected')).toBe('true')
    expect(barOf(el, 'k3').classList.contains('selected')).toBe(true)
    expect(barOf(el, 'k3').getAttribute('data-selected')).toBe('true')
    // 公开语义未变
    expect(el.selection.slice().sort()).toEqual(['k2', 'k3'])
  })

  it('局部 patch：选择变化只写受影响行（其余行零 setAttribute、零 class 变更）', () => {
    const el = mount({ tasks: JSON.stringify(hugeTasks(10000)), height: '320', 'row-height': '36' })
    const shadow = shadowOf(el)
    const k0Row = shadow.querySelector<HTMLElement>('.row-name[data-key="k0"]')!
    const k1Row = shadow.querySelector<HTMLElement>('.row-name[data-key="k1"]')!
    const others = [...shadow.querySelectorAll<HTMLElement>('.row-name')].filter((r) => r.dataset.key !== 'k0')
    const before = others.map((r) => ({
      cls: r.className,
      aria: r.getAttribute('aria-selected'),
      data: r.getAttribute('data-selected'),
    }))
    const origSet = HTMLElement.prototype.setAttribute
    const touched: string[] = []
    HTMLElement.prototype.setAttribute = function (this: HTMLElement, name: string, value: string) {
      if (this.classList?.contains('row-name')) touched.push(this.dataset.key ?? '')
      return origSet.call(this, name, value)
    }
    try {
      el.selection = ['k0']
    } finally {
      HTMLElement.prototype.setAttribute = origSet
    }
    // 只有被选中行会被写（写次数 = 该行真正变化的属性个数，含 class 重写）
    expect([...new Set(touched)], '只有受影响行（k0）被写').toEqual(['k0'])
    expect(touched.length, `写次数应远小于窗口行数（实得 ${touched.length}）`).toBeLessThanOrEqual(3)
    expect(k0Row.classList.contains('selected')).toBe(true)
    // 未受影响行：脚本写操作零次 → class / aria-selected / data-selected 逐项不变
    expect(others.length).toBeGreaterThan(3)
    expect(
      others.map((r) => ({
        cls: r.className,
        aria: r.getAttribute('aria-selected'),
        data: r.getAttribute('data-selected'),
      })),
    ).toEqual(before)
    expect(k1Row.classList.contains('selected')).toBe(false)
    expect(k1Row.getAttribute('data-selected')).toBe('false')
  })

  it('数据/依赖/刻度/展开变化 → 计数增（缓存正确失效，计数不是恒零假绿）', () => {
    const tree: GanttTask[] = [
      {
        id: 'p',
        name: 'P',
        start: '2026-03-02',
        end: '2026-03-13',
        children: [
          { id: 'c1', name: 'C1', start: '2026-03-02', end: '2026-03-06' },
          { id: 'c2', name: 'C2', start: '2026-03-05', end: '2026-03-10' },
        ],
      },
      { id: 'x', name: 'X', start: '2026-03-16', end: '2026-03-20', dependencies: [{ id: 'c1' }] },
    ]
    const el = mount({ tasks: JSON.stringify(tree), 'show-critical-path': '' })
    let prev = snap()
    // ① 依赖变化（updateTask 走 update → 全量重算：依赖图影响 CP 与连线）
    el.updateTask('x', { dependencies: [{ id: 'c1', type: 'ss' }] })
    let next = snap()
    expect(next.rowBuilds, '依赖变化 → buildRows 增').toBeGreaterThan(prev.rowBuilds)
    expect(next.unitBuilds, '依赖变化 → buildUnits 增').toBeGreaterThan(prev.unitBuilds)
    expect(next.cpComputes, '依赖变化 → 关键路径增').toBeGreaterThan(prev.cpComputes)
    // ② tasks 整体重写（attribute 通道）
    prev = next
    el.setAttribute('tasks', JSON.stringify(tree.map((t) => ({ ...t, name: `${t.name}改` }))))
    next = snap()
    expect(next.rowBuilds, 'tasks 重写 → buildRows 增').toBeGreaterThan(prev.rowBuilds)
    expect(next.unitBuilds, 'tasks 重写 → buildUnits 增').toBeGreaterThan(prev.unitBuilds)
    expect(next.cpComputes, 'tasks 重写 → 关键路径增').toBeGreaterThan(prev.cpComputes)
    // ③ scale 变化（刻度与行树都随 update 重建）
    prev = next
    el.setAttribute('scale', 'week')
    next = snap()
    expect(next.rowBuilds, 'scale 变化 → buildRows 增').toBeGreaterThan(prev.rowBuilds)
    expect(next.unitBuilds, 'scale 变化 → buildUnits 增').toBeGreaterThan(prev.unitBuilds)
    // ④ expanded 变化（折叠改变行树）
    prev = next
    el.setAttribute('expanded', '[]')
    next = snap()
    expect(next.rowBuilds, 'expanded 变化 → buildRows 增').toBeGreaterThan(prev.rowBuilds)
    expect(shadowOf(el).querySelectorAll('.side-body .row-name').length, '折叠后仅父行').toBe(2)
  })

  it('windowed：选择变化同样零重建，绝对行号 aria 不受影响（切片内局部 patch）', async () => {
    const start = 12000
    const el = new OASGantt()
    el.setAttribute('windowed', '')
    el.setAttribute('total', '50000')
    el.setAttribute('window-start', String(start))
    el.setAttribute('height', '320')
    el.setAttribute('row-height', '36')
    el.setAttribute(
      'tasks',
      JSON.stringify(
        Array.from({ length: 20 }, (_, i) => ({
          id: `t${start + i}`,
          name: `T${start + i}`,
          start: '2026-03-02',
          end: '2026-03-06',
        })),
      ),
    )
    document.body.appendChild(el)
    // 滚到装载切片（绝对行 12000）——可视窗口与装载区相交才会渲染行
    const tb = tbodyOf(el)
    tb.scrollTop = start * 36
    tb.dispatchEvent(new Event('scroll'))
    await flushRaf()
    const g = priv(el)
    const base = snap()
    const rowsRef = g.rows
    const first = shadowOf(el).querySelector<HTMLElement>('.row-name')!
    expect(first.dataset.key).toBe('t12000')
    expect(first.getAttribute('aria-posinset'), '绝对行号（1 基）').toBe('12001')
    expect(first.hasAttribute('aria-rowindex'), 'treeitem 不使用 aria-rowindex').toBe(false)
    expect(first.getAttribute('aria-setsize')).toBe('50000')

    el.selection = ['t12003']
    el.selection = ['t12005']
    clickRow(el, 't12006')

    expect(snap(), 'windowed 下选择变化同样零全量重算').toEqual(base)
    expect(g.rows).toBe(rowsRef)
    expect(shadowOf(el).querySelector('.row-name[data-key="t12000"]')).toBe(first)
    // 绝对行号 aria 不因选择变化漂移；全量口径由行 setsize 承载（不使用 rowcount/rowindex）
    expect(first.getAttribute('aria-posinset')).toBe('12001')
    expect(first.hasAttribute('aria-rowindex')).toBe(false)
    expect(shadowOf(el).querySelector('.side-rows')!.hasAttribute('aria-rowcount')).toBe(false)
    // 选中态落到切片内目标行（行 aria/class/data + 条 class/data）
    const selRow = shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="t12006"]')!
    expect(selRow.getAttribute('aria-selected')).toBe('true')
    expect(selRow.getAttribute('data-selected')).toBe('true')
    expect(selRow.classList.contains('selected')).toBe(true)
    expect(barOf(el, 't12006').classList.contains('selected')).toBe(true)
    expect(el.selection).toEqual(['t12006'])
    el.remove()
  })

  it('写回单通道：一次 updateTask 全量构建恰好 1 次（旧实现属性通道 + 手动 update 双跑）', () => {
    const el = mount({ tasks: JSON.stringify(hugeTasks(200)), height: '320', 'row-height': '36' })
    const before = snap()
    el.updateTask('k0', { progress: 10 })
    const after = snap()
    expect(after.rowBuilds - before.rowBuilds, '一次 updateTask = 1 次 buildRows').toBe(1)
    expect(after.unitBuilds - before.unitBuilds, '一次 updateTask = 1 次 buildUnits').toBe(1)
  })

  it('写回单通道：auto-schedule 联动拖拽全量构建 2 次（拖拽帧 + 联动帧；旧实现 sync+手动双跑 ×2 = 4 次）', () => {
    const el = mount({
      'auto-schedule': '',
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-02' },
        { id: 'b', name: 'B', start: '2026-03-02', end: '2026-03-02', dependencies: [{ id: 'a' }] },
      ]),
    })
    // 挂载时联动已规整（b 前推到 03-03）→ 快照取挂载后的稳态
    const before = snap()
    dragSeq(barOf(el, 'a'), 72)
    const after = snap()
    expect(after.rowBuilds - before.rowBuilds, '联动拖拽 = 拖拽渲染 + 联动重渲染 = 2（非 4）').toBe(2)
    expect(after.unitBuilds - before.unitBuilds, 'buildUnits 同口径 2 次').toBe(2)
    expect(taskOf(el, 'b').start).toBe('2026-03-05')
  })

  it('写回单通道：auto-schedule 联动一次 updateTask 全量构建 2 次（旧实现 4 次）', () => {
    const el = mount({
      'auto-schedule': '',
      tasks: JSON.stringify([
        { id: 'd', name: 'D', start: '2026-03-02', end: '2026-03-06' },
        { id: 't', name: 'T', start: '2026-03-01', end: '2026-03-02', dependencies: [{ id: 'd' }] },
      ]),
    })
    const before = snap()
    el.updateTask('t', { start: '2026-03-01', end: '2026-03-02' })
    const after = snap()
    expect(after.rowBuilds - before.rowBuilds, '联动 updateTask = 提交帧 + 联动帧 = 2（非 4）').toBe(2)
    expect(taskOf(el, 't').start).toBe('2026-03-07')
  })
})

describe('OASGantt 列虚拟滚动（横向时间轴窗口）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  /** 3 年跨度 day 档：units ≈ 1100 列（pad 前后各 1/4 列） */
  const LONG_TASKS = JSON.stringify([{ id: 'a', name: 'A', start: '2026-01-01', end: '2028-12-31' }])

  interface GanttPriv {
    units: Array<{ startMs: number; endMs: number; major: string; minor: string }>
    majorGroups: Array<{ startCol: number; endCol: number; label: string }>
    colW(): number
    canvasW: number
    winStart: number
    winEnd: number
    winColStart: number
    winColEnd: number
    renderWindow(): void
    renderHeader(): void
    computeColWindow(): void
    onViewportResize(): void
  }
  const priv = (el: OASGantt): GanttPriv => el as unknown as GanttPriv

  function stubViewport(el: OASGantt, width: number): HTMLElement {
    const tbody = shadowOf(el).querySelector<HTMLElement>('.tbody')!
    Object.defineProperty(tbody, 'clientWidth', { value: width, configurable: true })
    priv(el).onViewportResize()
    return tbody
  }

  it('无测量环境回落：clientWidth=0 → 列窗口覆盖全部列（表头全量、.inner 总宽不变）', () => {
    const el = mount({ tasks: LONG_TASKS })
    const g = priv(el)
    expect(g.units.length, '3 年 day 档应远超视口列数').toBeGreaterThan(1000)
    expect(g.winColStart).toBe(0)
    expect(g.winColEnd).toBe(g.units.length)
    expect(shadowOf(el).querySelectorAll('.head-minor .unit').length).toBe(g.units.length)
    expect(Number.parseFloat(shadowOf(el).querySelector<HTMLElement>('.inner')!.style.width)).toBe(
      g.units.length * g.colW(),
    )
  })

  it('列数远超视口：表头/周末格只渲染窗口列（主刻度为相交子集）；.inner 总宽 = 列数×列宽', () => {
    const el = mount({ tasks: LONG_TASKS })
    const g = priv(el)
    stubViewport(el, 600)
    const colW = g.colW()
    const winSize = g.winColEnd - g.winColStart
    expect(g.winColStart, '未滚动 → 窗口从轴首起').toBe(0)
    expect(winSize, '窗口列数远小于总列数').toBeLessThan(100)
    // 辅刻度：渲染格数 === 窗口列数（含抽稀 blank 格）
    expect(shadowOf(el).querySelectorAll('.head-minor .unit').length).toBe(winSize)
    // 主刻度：只保留与窗口相交的组；left 仍按全局索引写（组起点 ∈ 窗口起点左侧或窗口内）
    const majors = [...shadowOf(el).querySelectorAll<HTMLElement>('.head-major .unit')]
    expect(majors.length, '相交主刻度组数远小于跨度总月数').toBeLessThan(10)
    expect(majors.length).toBeGreaterThanOrEqual(1)
    for (const m of majors) {
      const left = Number.parseFloat(m.style.left)
      expect(left, '组起点在窗口终点之前（相交）').toBeLessThan(g.winColEnd * colW)
      expect(left + Number.parseFloat(m.style.width), '组终点在窗口起点之后（相交）').toBeGreaterThan(
        g.winColStart * colW,
      )
    }
    // 周末/假日背景格只渲染窗口列（3 年约 470 个周末，窗口 42 列内 ≤ 窗口数）
    expect(shadowOf(el).querySelectorAll('.grid-canvas .cell').length).toBeLessThan(winSize + 1)
    // 画布总宽不变（滚动条长度保持）
    expect(Number.parseFloat(shadowOf(el).querySelector<HTMLElement>('.inner')!.style.width)).toBe(
      g.units.length * colW,
    )
  })

  it('横向滚动合帧平移列窗口：同帧多次 scroll 只重建一次，首个渲染辅刻度 left 变大', () => {
    const el = mount({ tasks: LONG_TASKS })
    const g = priv(el)
    const tbody = stubViewport(el, 600)
    const colW = g.colW()
    const firstBefore = Number.parseFloat(shadowOf(el).querySelector<HTMLElement>('.head-minor .unit')!.style.left)
    const startBefore = g.winColStart
    const cbs: FrameRequestCallback[] = []
    const orig = globalThis.requestAnimationFrame
    globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => {
      cbs.push(cb)
      return cbs.length
    }) as typeof requestAnimationFrame
    try {
      // 同一帧内连续两次 scroll（happy-dom 赋值 scrollLeft 不派发事件，手动 dispatch 走 onScroll 路径）
      Object.defineProperty(tbody, 'scrollLeft', { value: 200 * colW, configurable: true, writable: true })
      tbody.dispatchEvent(new Event('scroll'))
      Object.defineProperty(tbody, 'scrollLeft', { value: 300 * colW, configurable: true, writable: true })
      tbody.dispatchEvent(new Event('scroll'))
      expect(cbs.length, '同帧多次 scroll 只排一次 rAF').toBe(1)
      cbs[0]!(0)
      expect(g.winColStart, '窗口平移到滚动处（−buffer）').toBe(300 - 4)
      const firstAfter = Number.parseFloat(shadowOf(el).querySelector<HTMLElement>('.head-minor .unit')!.style.left)
      expect(firstAfter, '首个渲染辅刻度全局 left 变大').toBeGreaterThan(firstBefore)
      expect(firstAfter).toBe(g.winColStart * colW)
      expect(Number.parseFloat(shadowOf(el).querySelector<HTMLElement>('.inner')!.style.width)).toBe(
        g.units.length * colW,
      )
    } finally {
      globalThis.requestAnimationFrame = orig
    }
  })

  it('RTL 负值 scrollLeft：取绝对值切出同一窗口；镜像 left = canvasW − k×colW − colW', () => {
    const el = mount({ dir: 'rtl', tasks: LONG_TASKS })
    const g = priv(el)
    const tbody = stubViewport(el, 600)
    const colW = g.colW()
    Object.defineProperty(tbody, 'scrollLeft', { value: -(200 * colW), configurable: true, writable: true })
    g.renderWindow()
    expect(g.winColStart, '负值取绝对值后与 LTR 同窗口').toBe(200 - 4)
    expect(g.winColEnd).toBe(Math.min(g.units.length, 200 + Math.ceil(600 / colW) + 4))
    const minors = [...shadowOf(el).querySelectorAll<HTMLElement>('.head-minor .unit')]
    expect(minors.length).toBe(g.winColEnd - g.winColStart)
    expect(Number.parseFloat(minors[0]!.style.left), 'RTL 镜像：left 按全局索引取镜像').toBeCloseTo(
      g.canvasW - g.winColStart * colW - colW,
      5,
    )
  })

  it('容器变宽（列宽被钳位不变）：列窗口随之扩展覆盖新右缘——零 scroll、零数据变化', () => {
    const el = mount({ tasks: LONG_TASKS })
    const g = priv(el)
    stubViewport(el, 600)
    const colW = g.colW()
    expect(colW, '长跨度 day 档列宽被钳到下限 16（钳位是本回归的前提）').toBe(16)
    expect(g.winColEnd * colW, '窄视口下窗口已覆盖右缘').toBeGreaterThanOrEqual(600)
    const colsBefore = g.winColEnd - g.winColStart
    // 容器变宽：不派发 scroll、不改数据 → ResizeObserver 回调路径（onViewportResize）。
    // 回归点：旧实现只比较 displayColW（钳位下 16 === 16）→ 早退跳过窗口重算 → 右侧露白
    stubViewport(el, 1200)
    expect(g.colW(), '列宽仍被钳位（列宽不变不得作为早退依据）').toBe(16)
    expect(g.winColEnd * colW, '窗口必须覆盖变宽后的视口右缘').toBeGreaterThanOrEqual(1200)
    expect(g.winColEnd - g.winColStart, '可见列数增加').toBeGreaterThan(colsBefore)
    expect(shadowOf(el).querySelectorAll('.head-minor .unit').length, '表头格随窗口重切片').toBe(
      g.winColEnd - g.winColStart,
    )
    expect(el.tasks[0]!.start, '数据不变').toBe('2026-01-01')
    expect(
      Number.parseFloat(shadowOf(el).querySelector<HTMLElement>('.inner')!.style.width),
      '画布总宽不变（滚动范围不随窗口变化）',
    ).toBe(g.units.length * colW)
  })

  it('容器变窄（零滚动）：列窗口同步收缩且仍覆盖收缩后的右缘', () => {
    const el = mount({ tasks: LONG_TASKS })
    const g = priv(el)
    stubViewport(el, 1200)
    const colsWide = g.winColEnd - g.winColStart
    stubViewport(el, 300)
    expect(g.colW(), '列宽仍钳位 16').toBe(16)
    expect(g.winColEnd * 16, '窗口覆盖收缩后的视口右缘').toBeGreaterThanOrEqual(300)
    expect(g.winColEnd - g.winColStart, '可见列数减少').toBeLessThan(colsWide)
  })

  it('辅刻度抽稀决策全列锁定：窗口平移/变宽/列宽跨步进后逐格可见性与全量计算一致（缓存不漂移）', () => {
    const el = mount({ tasks: LONG_TASKS })
    const g = priv(el)
    const tbody = stubViewport(el, 600)
    const DAY_STRIDES = [1, 2, 7, 14, 28]
    // 期望基准 = 全列标签 + 同一纯函数（旧实现逐帧全量计算的产物）
    const expectedFor = (c: number): Set<number> =>
      new Set(
        pickVisibleLabels(
          g.units.map((u) => u.minor),
          c,
          DAY_STRIDES,
        ),
      )
    const assertWindow = (expected: Set<number>): void => {
      const cells = [...shadowOf(el).querySelectorAll<HTMLElement>('.head-minor .unit')]
      expect(cells.length).toBe(g.winColEnd - g.winColStart)
      for (let k = g.winColStart; k < g.winColEnd; k++) {
        const cell = cells[k - g.winColStart]!
        expect((cell.textContent ?? '') !== '', `第 ${k} 列可见性应与全列抽稀决策一致`).toBe(expected.has(k))
      }
    }
    const expectedNarrow = expectedFor(16)
    assertWindow(expectedNarrow)
    // 窗口平移（scrollLeft 变化后 renderWindow，等价 rAF 合帧下半段）：缓存命中仍逐格一致
    Object.defineProperty(tbody, 'scrollLeft', { value: 137 * 16, configurable: true, writable: true })
    g.renderWindow()
    assertWindow(expectedNarrow)
    // 视口变宽（列宽仍钳位）：窗口扩展后仍一致
    stubViewport(el, 1200)
    assertWindow(expectedNarrow)
    // 列宽跨抽稀步进（16 → ≈21.7：2 字符估宽 13.2 + 间隙 6 = 19.2，1×colW 越过阈值 → 步进 2 → 1）：
    // 缓存必须随 colW 失效重算（若缓存键漏 colW → 仍按步进 2 → 此断言红）
    stubViewport(el, 24000)
    expect(g.colW(), '列宽脱离钳位并跨过步进阈值').toBeGreaterThan(19.2)
    assertWindow(expectedFor(g.colW()))
  })

  it('主刻度分组预计算逐格一致：窗口切片 === 全量相邻分组后过滤（含窗口起点落组内、组跨窗口两端）', () => {
    const el = mount({ tasks: LONG_TASKS })
    const g = priv(el)
    const tbody = stubViewport(el, 600)
    const colW = g.colW()
    // 参照系 = 旧实现语义：全量相邻同标签分组，再按「与窗口相交」过滤（start < to && end > from）。
    // 预计算产物（renderHeader 实际渲染序列）必须与该参照逐一相等——否则横滚动画漂移
    const groups: Array<{ start: number; end: number; label: string }> = []
    {
      let i = 0
      while (i < g.units.length) {
        let j = i
        while (j + 1 < g.units.length && g.units[j + 1]!.major === g.units[i]!.major) j++
        groups.push({ start: i, end: j + 1, label: g.units[i]!.major })
        i = j + 1
      }
    }
    expect(groups.length, '3 年 day 档主刻度分组数（≈月数，预计算确实发生）').toBeGreaterThan(30)
    const expectWindow = (from: number, to: number): void => {
      const cells = [...shadowOf(el).querySelectorAll<HTMLElement>('.head-major .unit')]
      const expected = groups.filter((gr) => gr.start < to && gr.end > from)
      expect(cells.length, `窗口 [${from},${to}) 渲染主刻度组数 = 全量分组过滤结果`).toBe(expected.length)
      for (let k = 0; k < expected.length; k++) {
        const gr = expected[k]!
        expect(cells[k]!.textContent, `第 ${k} 组标签`).toBe(gr.label)
        expect(Number.parseFloat(cells[k]!.style.left), `第 ${k} 组 left 按全局列索引`).toBe(gr.start * colW)
        expect(Number.parseFloat(cells[k]!.style.width), `第 ${k} 组 width = 组跨度×列宽`).toBe(
          (gr.end - gr.start) * colW,
        )
      }
    }
    // ① 轴首：窗口起点 = 0（组边界与窗口起点对齐）
    expect(g.winColStart).toBe(0)
    expectWindow(g.winColStart, g.winColEnd)
    // ② 窗口起点落在组内部（137 列 ≈ 月中，二分定位的首组被窗口左缘截断）
    Object.defineProperty(tbody, 'scrollLeft', { value: 137 * colW, configurable: true, writable: true })
    g.renderWindow()
    expect(g.winColStart, '窗口已平移到轴中段（floor(137) − buffer 4）').toBe(133)
    expectWindow(g.winColStart, g.winColEnd)
    // ③ 组跨窗口两端：视口收窄到 40px（窗口 ≤ 11 列 < 月组跨度 ~28..31 列），再滚到某大组正中
    //    → 窗口完全落在单组内部（组同时跨窗口左右两缘）
    Object.defineProperty(tbody, 'clientWidth', { value: 40, configurable: true })
    ;(el as unknown as { onViewportResize(): void }).onViewportResize()
    const winSize = g.winColEnd - g.winColStart
    expect(winSize, '窄视口窗口列数（小于组跨度是本情形前提）').toBeLessThan(28)
    const big = groups.find((gr) => gr.end - gr.start >= winSize)
    expect(big!.end - big!.start, '存在跨度 ≥ 窗口的组（day 档月组）').toBeGreaterThanOrEqual(winSize)
    const mid = big!.start + Math.floor((big!.end - big!.start) / 2)
    Object.defineProperty(tbody, 'scrollLeft', { value: mid * colW, configurable: true, writable: true })
    g.renderWindow()
    expect(g.winColStart, '窗口起点落在组内部').toBeGreaterThan(big!.start)
    expect(g.winColEnd, '窗口终点落在组内部（组跨窗口两端）').toBeLessThan(big!.end)
    expectWindow(g.winColStart, g.winColEnd)
    // ④ 轴尾：窗口右缘被总列数钳制（末组被窗口右缘截断）
    Object.defineProperty(tbody, 'scrollLeft', { value: 100000, configurable: true, writable: true })
    g.renderWindow()
    expect(g.winColEnd, '窗口右缘钳在总列数').toBe(g.units.length)
    expectWindow(g.winColStart, g.winColEnd)
  })

  // 30s：10 年 day 刻度真实渲染是确定性重负载（非时序竞态），低核 CI runner 会超 vitest 默认 5s
  it('renderHeader 不随总列数线性（分组预计算 + 二分）：10 年 day 档滚动帧不再扫全列', { timeout: 30_000 }, () => {
    const el = mount({ tasks: JSON.stringify([{ id: 'a', name: 'A', start: '2016-01-01', end: '2025-12-31' }]) })
    const g = priv(el)
    const tbody = stubViewport(el, 600)
    expect(g.units.length, '10 年 day 档列数（旧实现单帧全列扫描 ≈2× 此数）').toBeGreaterThan(3500)
    expect(g.majorGroups.length, '主刻度已预计算分组（≈月数，远小于总列数）').toBeLessThan(200)
    g.renderWindow() // 预热辅刻度抽稀缓存（滚动稳态下缓存命中，计数只反映窗口切片路径）
    // 计数探针：把实例的 units 数据属性换成计数 getter——renderHeader 内每一次 this.units
    // 读取都被记录。旧实现主刻度扫描每帧读 ≈2×总列数（≈7300）；新实现只读缓存键 + 窗口内
    // 可见辅刻度格（≈30）。若退回全列扫描，此断言必红。
    let reads = 0
    const raw = g.units
    Object.defineProperty(el, 'units', {
      get: () => {
        reads++
        return raw
      },
      configurable: true,
    })
    try {
      Object.defineProperty(tbody, 'scrollLeft', { value: 1000 * g.colW(), configurable: true, writable: true })
      g.computeColWindow()
      g.renderHeader()
    } finally {
      delete (el as unknown as { units?: unknown }).units
      ;(el as unknown as { units: unknown }).units = raw
    }
    expect(reads, '滚动帧 renderHeader 读 units 次数有上界（全列扫描应 ≈7300）').toBeLessThan(200)
  })

  it('容器变高（零滚动零数据变化）：行窗口扩展覆盖新视口高——底部不露白', () => {
    const rows = Array.from({ length: 60 }, (_, i) => ({
      id: 'r' + i,
      name: 'R' + i,
      start: '2026-01-01',
      end: '2026-03-31',
    }))
    const el = mount({ tasks: JSON.stringify(rows) })
    const g = priv(el)
    const tbody = shadowOf(el).querySelector<HTMLElement>('.tbody')!
    const rowH = 36
    Object.defineProperty(tbody, 'clientWidth', { value: 600, configurable: true })
    Object.defineProperty(tbody, 'clientHeight', { value: 100, configurable: true })
    ;(el as unknown as { onViewportResize(): void }).onViewportResize()
    expect(g.winEnd * rowH, '矮视口下行窗口已覆盖视口高（卫断言：前提成立）').toBeGreaterThanOrEqual(100)
    const rowsBefore = g.winEnd - g.winStart
    // 容器变高：不滚动、不改数据 → ResizeObserver 回调路径（onViewportResize）。
    // 回归点：旧实现只比较「视口宽 + displayColW」（两者均不变）→ 早退跳过 renderWindow
    // → 行窗口不补，底部露白直到滚动才重建
    Object.defineProperty(tbody, 'clientHeight', { value: 800, configurable: true })
    ;(el as unknown as { onViewportResize(): void }).onViewportResize()
    expect(g.winEnd * rowH, '行窗口必须覆盖变高后的视口底部').toBeGreaterThanOrEqual(800)
    expect(g.winEnd - g.winStart, '可见行数随视口变高增加').toBeGreaterThan(rowsBefore)
    expect(nameRows(el).length, '渲染行名数 = 行窗口宽度').toBe(g.winEnd - g.winStart)
  })

  it('scrollToDate 同步出窗口：调用返回即已渲染目标列窗口 + 表头偏移已同步（与 resource 口径一致）', () => {
    const el = mount({ tasks: LONG_TASKS })
    const g = priv(el)
    const tbody = stubViewport(el, 600)
    const colW = g.colW()
    // 回归：scrollToDate 末尾补 syncHeaderOffset（旧实现表头 transform 只在 onScroll 里更新，
    // 调用返回瞬间表头 DOM 已切窗口、transform 仍指旧位 → 错位量 = 整段滚动位移，下一帧才归零）。
    // happy-dom 无布局：stub .inner 与 .thead 的水平 rect 差 42px，断言调用返回瞬间 transform
    // 已按最新差值重写（若漏调用，transform 停留在 mount 时的 'translateX(0px)'）
    stubRect(shadowOf(el).querySelector<HTMLElement>('.inner')!, 0, 42, 600, 200)
    stubRect(shadowOf(el).querySelector<HTMLElement>('.thead')!, 0, 0, 600, 44)
    el.scrollToDate('2027-06-15')
    // 断言窗口状态与 DOM 都已同步反映目标滚动位置（旧实现只设 scrollLeft，窗口靠异步
    // scroll → rAF 合帧补齐 → 调用返回瞬间表头/条仍是旧窗口）
    const sl = tbody.scrollLeft
    expect(sl, 'scrollToDate 已滚动').toBe(8196)
    expect(g.winColStart, '列窗口起点与 scrollLeft 同步（max(0, floor(sl/colW) − buffer)）').toBe(
      Math.max(0, Math.floor(sl / colW) - 4),
    )
    const minors = [...shadowOf(el).querySelectorAll<HTMLElement>('.head-minor .unit')]
    expect(minors.length, '表头已按目标窗口重切片').toBe(g.winColEnd - g.winColStart)
    expect(Number.parseFloat(minors[0]!.style.left), '首个渲染辅刻度 left = 窗口起点×列宽').toBe(g.winColStart * colW)
    // 回归断言：调用返回瞬间表头两层 transform 已同步（表头与 .inner 水平 rect 差 ≈ 0）
    expect(
      shadowOf(el).querySelector<HTMLElement>('.head-major')!.style.transform,
      'scrollToDate 返回瞬间主刻度层 transform 已重写',
    ).toBe('translateX(42px)')
    expect(
      shadowOf(el).querySelector<HTMLElement>('.head-minor')!.style.transform,
      'scrollToDate 返回瞬间辅刻度层 transform 已重写',
    ).toBe('translateX(42px)')
    // 感知层：目标日期列已落在新窗口内（命令式滚动返回即渲染目标区域）
    const targetMs = new Date(2027, 5, 15).getTime()
    const idx = g.units.findIndex((u) => u.startMs <= targetMs && targetMs < u.endMs)
    expect(idx, '目标日期在轴内').toBeGreaterThanOrEqual(0)
    expect(g.winColStart, '目标列不早于窗口起点').toBeLessThanOrEqual(idx)
    expect(g.winColEnd, '目标列在窗口内').toBeGreaterThan(idx)
  })
})

describe('OASGantt windowed（服务端行窗口模式）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('windowed 生效：tasks 视为 [window-start, window-start+len) 的绝对行切片，按绝对行号定位渲染', () => {
    const { el } = mountWindowed({ windowed: '', total: '100', 'window-start': '10', tasks: taskSlice(10, 5) })
    const names = nameRows(el)
    expect(names.length).toBe(5)
    expect(names[0]!.dataset.key).toBe('t10')
    expect(names[4]!.dataset.key).toBe('t14')
    // 绝对行号定位：行 j 的 top = (window-start + j) × row-height（旧口径 j × row-height 会红）
    expect(names[0]!.style.top).toBe(`${10 * 36}px`)
    expect(names[4]!.style.top).toBe(`${14 * 36}px`)
    // 画布高度按全量 total 撑起（滚动域 = 全量行数，非已装载切片）
    expect(shadowOf(el).querySelector<HTMLElement>('.inner')!.style.height).toBe(`${100 * 36}px`)
    // 左侧列表滚动域同口径
    expect(shadowOf(el).querySelector<HTMLElement>('.side-inner')!.style.height).toBe(`${100 * 36}px`)
  })

  it('首帧派发 oas-window-request（reason=init，绝对半开区间含 margin）', () => {
    // 视口 120/40=3 行 + buffer6 → 可视 [0,9)；±margin8 → 期望 [0,17)；装载 [0,3) 未覆盖
    const { reqs } = mountWindowed({
      windowed: '',
      total: '1000',
      'window-start': '0',
      height: '120',
      'row-height': '40',
      tasks: taskSlice(0, 3),
    })
    expect(reqs).toEqual([{ start: 0, end: 17, reason: 'init' }])
  })

  it('宿主回填覆盖期望区间后不再重复派发', () => {
    const { el, reqs } = mountWindowed({
      windowed: '',
      total: '1000',
      'window-start': '0',
      height: '120',
      'row-height': '40',
      tasks: taskSlice(0, 3),
    })
    expect(reqs.length).toBe(1)
    el.setAttribute('tasks', taskSlice(0, 17)) // 恰好覆盖 [0,17)
    expect(reqs.length).toBe(1) // 覆盖 → 静默（不重派）
  })

  it('滚动触发 reason=scroll 的请求；同 need 去重', async () => {
    const { el, reqs } = mountWindowed({
      windowed: '',
      total: '1000',
      'window-start': '0',
      height: '120',
      'row-height': '40',
      tasks: taskSlice(0, 17),
    })
    expect(reqs.length).toBe(0) // 已覆盖，无 init 请求
    const tb = tbodyOf(el)
    tb.scrollTop = 1200 // 行 30
    tb.dispatchEvent(new Event('scroll'))
    await flushRaf()
    // 可视 [24,39) → 期望 [16,47)；装载 [0,17) 未覆盖
    expect(reqs).toEqual([{ start: 16, end: 47, reason: 'scroll' }])
    // 同 need（滚动位置未变）再触发不重派
    tb.dispatchEvent(new Event('scroll'))
    await flushRaf()
    expect(reqs.length).toBe(1)
  })

  it('data 变更后请求 reason=data（同 need 不重派；窗口变化才派）', () => {
    const { el, reqs } = mountWindowed({
      windowed: '',
      total: '1000',
      'window-start': '0',
      height: '120',
      'row-height': '40',
      tasks: taskSlice(0, 3),
    })
    expect(reqs).toEqual([{ start: 0, end: 17, reason: 'init' }])
    // 宿主回填但未覆盖（need 同 [0,17)）→ 契约去重：不重派
    el.setAttribute('tasks', taskSlice(0, 10))
    expect(reqs.length).toBe(1)
    // 宿主覆盖 [0,17)（去重态重置）后再切窗 [500,510)：need 未覆盖 → data 原因再派
    el.setAttribute('tasks', taskSlice(0, 17))
    expect(reqs.length).toBe(1)
    el.setAttribute('window-start', '500')
    el.setAttribute('tasks', taskSlice(500, 10))
    expect(reqs.length).toBe(2)
    expect(reqs[1]).toEqual({ start: 0, end: 17, reason: 'data' })
  })

  it('虚拟 windowed：可视区间与装载区不相交时不渲染行（画布高度仍按 total 撑起，不把部分数据当全量）', () => {
    const { el, reqs } = mountWindowed({
      windowed: '',
      total: '100',
      'window-start': '20',
      height: '120',
      'row-height': '40',
      tasks: taskSlice(20, 5),
    })
    // 可视 [0,9) 与装载 [20,25) 不相交 → 无行渲染
    expect(nameRows(el).length).toBe(0)
    expect(bars(el).length).toBe(0)
    expect(shadowOf(el).querySelector<HTMLElement>('.inner')!.style.height).toBe('4000px')
    // 期望区间未覆盖 → init 请求已派发
    expect(reqs[0]).toEqual({ start: 0, end: 17, reason: 'init' })
  })

  it('windowed 未装载（tasks 空）不误显空态文案（全量意义上数据存在）', () => {
    const { el } = mountWindowed({ windowed: '', total: '100', tasks: '[]' })
    expect(shadowOf(el).querySelector<HTMLElement>('.empty')!.hidden).toBe(true)
  })

  it('total 为 0 时 windowed 不生效（回落普通模式：相对行号定位、零请求）', () => {
    const { el, reqs } = mountWindowed({
      windowed: '',
      total: '0',
      'window-start': '10',
      height: '120',
      'row-height': '40',
      tasks: taskSlice(0, 3),
    })
    expect(nameRows(el)[0]!.style.top).toBe('0px')
    expect(reqs.length).toBe(0)
  })

  it('非 windowed（缺 windowed 属性）：不派发窗口请求（本地全量模式行为不变）', () => {
    const { el, reqs } = mountWindowed({
      total: '1000',
      height: '120',
      'row-height': '40',
      tasks: taskSlice(0, 50),
    })
    expect(reqs.length).toBe(0)
    // 本地模式：行号即渲染下标
    expect(nameRows(el)[0]!.style.top).toBe('0px')
  })

  it('range-start/range-end 托管时间轴范围：buildUnits 用宿主范围（而非 rows min/max）', () => {
    const { el } = mountWindowed({
      'range-start': '2026-01-01',
      'range-end': '2026-12-31',
      tasks: JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-06' }]),
    })
    const units = (el as unknown as { units: Array<{ startMs: number; endMs: number }> }).units
    const jan1 = new Date(2026, 0, 1).getTime()
    const dec31End = new Date(2026, 11, 31).getTime() + DAY_MS
    expect(units.length, 'day 档 2026 全年（含端点留白）').toBe(370)
    // 轴覆盖宿主范围：首列起点 ≤ 01-01、末列右缘 ≥ 12-31 含端
    expect(units[0]!.startMs).toBeLessThanOrEqual(jan1)
    expect(units[units.length - 1]!.endMs).toBeGreaterThanOrEqual(dec31End)
  })

  it('windowed 且缺 range-start/range-end：devWarn 一次并回落 rows 派生（重渲染不重复告警）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const { el } = mountWindowed({
        windowed: '',
        total: '10',
        'window-start': '0',
        tasks: JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-06' }]),
      })
      expect(warn.mock.calls.some((c) => String(c[0]).includes('range-start'))).toBe(true)
      el.requestUpdate()
      expect(warn.mock.calls.filter((c) => String(c[0]).includes('range-start')).length).toBe(1)
      // 回落 rows 派生：轴覆盖 3 月数据
      const units = (el as unknown as { units: Array<{ startMs: number }> }).units
      expect(units.length, '回落 rows 派生（03-02..03-06 含端 + 留白）').toBe(10)
      expect(units[0]!.startMs).toBeLessThanOrEqual(new Date(2026, 2, 1).getTime())
    } finally {
      warn.mockRestore()
    }
  })

  it('托管轴（有 range-*）派发 oas-range-request（reason=init）；同 need 去重；范围变化后 reason=data 再派', () => {
    const { el, rangeReqs } = mountWindowed({
      windowed: '',
      total: '10',
      'window-start': '0',
      'range-start': '2026-03-01',
      'range-end': '2026-03-31',
      tasks: taskSlice(0, 3),
    })
    expect(rangeReqs.length).toBe(1)
    expect(rangeReqs[0]!.reason).toBe('init')
    // need = 可视时间窗 ± 1 视口宽 → 超出轴端点
    expect(rangeReqs[0]!.startMs).toBeLessThan(new Date(2026, 2, 1).getTime())
    expect(rangeReqs[0]!.endMs).toBeGreaterThan(new Date(2026, 2, 31).getTime() + DAY_MS)
    // 同 need（requestUpdate 重评估）→ 去重不重派
    el.requestUpdate()
    expect(rangeReqs.length).toBe(1)
    // 宿主扩大范围 → buildUnits 重建、need 随之变化 → data 原因再派
    el.setAttribute('range-start', '2026-01-01')
    expect(rangeReqs.length).toBe(2)
    expect(rangeReqs[1]!.reason).toBe('data')
  })

  it('非 windowed 且无 range-*：不派发 range 请求', () => {
    const { rangeReqs } = mountWindowed({ tasks: taskSlice(0, 3) })
    expect(rangeReqs.length).toBe(0)
  })

  it('windowed 下 auto-schedule 跳过（数据不被联动改期）+ devWarn 一次', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const { el } = mountWindowed({
        windowed: '',
        total: '10',
        'window-start': '0',
        'auto-schedule': '',
        tasks: JSON.stringify([
          { id: 'a1', name: 'A1', start: '2026-03-10', end: '2026-03-12' },
          { id: 'a2', name: 'A2', start: '2026-03-02', end: '2026-03-04', dependencies: [{ id: 'a1' }] },
        ]),
      })
      // a2.start < a1.end 违反 fs 约束；本地 auto-schedule 会把 a2 推后——windowed 下跳过
      expect(el.tasks.find((t) => t.id === 'a2')!.start).toBe('2026-03-02')
      expect(warn.mock.calls.some((c) => String(c[0]).includes('auto-schedule'))).toBe(true)
      el.requestUpdate()
      expect(warn.mock.calls.filter((c) => String(c[0]).includes('auto-schedule')).length).toBe(1)
    } finally {
      warn.mockRestore()
    }
  })

  it('windowed 下关键路径跳过（无 critical 高亮）+ devWarn 一次；非 windowed 对照照常高亮', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const chainTasks = JSON.stringify([
        { id: 'k1', name: 'K1', start: '2026-03-02', end: '2026-03-04' },
        { id: 'k2', name: 'K2', start: '2026-03-05', end: '2026-03-09', dependencies: [{ id: 'k1' }] },
      ])
      const { el } = mountWindowed({
        windowed: '',
        total: '10',
        'window-start': '0',
        'show-critical-path': '',
        tasks: chainTasks,
      })
      expect(shadowOf(el).querySelectorAll('.bar.critical').length).toBe(0)
      expect(warn.mock.calls.some((c) => String(c[0]).includes('关键路径'))).toBe(true)
      el.requestUpdate()
      expect(warn.mock.calls.filter((c) => String(c[0]).includes('关键路径')).length).toBe(1)
      // 对照（反证）：同数据非 windowed → 依赖链 k1/k2 为关键路径高亮
      const local = mount({ 'show-critical-path': '', tasks: chainTasks })
      const criticalIds = [...shadowOf(local).querySelectorAll<HTMLElement>('.bar.critical')].map((b) => b.dataset.id)
      expect(criticalIds.sort()).toEqual(['k1', 'k2'])
    } finally {
      warn.mockRestore()
    }
  })

  it('windowed 下宿主切窗回填 + 滚动后新切片按绝对行号渲染', async () => {
    const { el, reqs } = mountWindowed({
      windowed: '',
      total: '1000',
      'window-start': '0',
      height: '120',
      'row-height': '40',
      tasks: taskSlice(0, 17),
    })
    // 先滚出装载区触发 scroll 请求（宿主据此回填）
    const tb = tbodyOf(el)
    tb.scrollTop = 4000 // 行 100
    tb.dispatchEvent(new Event('scroll'))
    await flushRaf()
    expect(reqs.some((r) => r.reason === 'scroll')).toBe(true)
    // 宿主按请求回填新窗口 [100,117)
    el.setAttribute('window-start', '100')
    el.setAttribute('tasks', taskSlice(100, 17))
    const names = nameRows(el)
    expect(names.length, '窗口 [94,103) 共 9 行').toBe(9)
    // 绝对行号定位：首行 top = 100 × 40（若按局部下标 0 × 40 会红）
    expect(names[0]!.dataset.key).toBe('t100')
    expect(names[0]!.style.top).toBe(`${100 * 40}px`)
  })

  // F1 回归：windowed × 层级切片（含折叠父级）——旧实现按树递归 rows 塌缩（1 行 ≪ 切片长度），
  // 覆盖判定误吞请求 + 滚动范围内空白。修复后切片即行序（不递归 children、忽略 expanded）
  it('windowed 要求扁平行切片：层级切片不塌缩、装载区滚动无空白 + devWarn 一次（扁平切片不告警）', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      // 复现：切片 = 1 个父级 + 100 子级（拍平后 _tasks.length=101），expanded='[]' 全收起
      const slice = JSON.stringify([
        {
          id: 'p',
          name: '父',
          start: '2026-03-02',
          end: '2026-03-05',
          children: Array.from({ length: 100 }, (_, i) => ({
            id: `c${i}`,
            name: `子${i}`,
            start: '2026-03-02',
            end: '2026-03-05',
          })),
        },
      ])
      const { el, reqs } = mountWindowed({
        windowed: '',
        total: '1000',
        'window-start': '0',
        height: '200',
        'row-height': '40',
        expanded: '[]',
        tasks: slice,
      })
      // 扁平化：rows = 切片长度（父 + 100 子），loaded 口径与渲染行数一致（旧实现塌缩成 1 行会红）
      const rows = (el as unknown as { rows: Array<{ task: { id: string } }> }).rows
      expect(rows.length).toBe(101)
      expect(rows[0]!.task.id).toBe('p')
      expect(rows[1]!.task.id).toBe('c0')
      // 切片即行序：展开集合被忽略（expanded='[]' 不再塌缩），父/子按切片顺序全部成行
      const initNames = nameRows(el)
      expect(initNames.length).toBeGreaterThan(1)
      expect(initNames[0]!.dataset.key).toBe('p')
      expect(initNames[1]!.dataset.key).toBe('c0')
      // 装载区内任意滚动位置都有行渲染（旧实现 rows 塌缩 → 空白且不派请求）
      const tb = tbodyOf(el)
      tb.scrollTop = 60 * 40 // 行 60（仍在装载 [0,101) 内）
      tb.dispatchEvent(new Event('scroll'))
      await flushRaf()
      const midNames = nameRows(el)
      expect(midNames.length, '行 60 窗口 [54,71) 共 17 行').toBe(17)
      expect(midNames[0]!.dataset.key).toBe('c53') // 行 60 - buffer 6 → c53（父占 1 行）
      expect(reqs.filter((r) => r.reason === 'scroll')).toEqual([]) // 装载区内不派请求
      // 滚出装载区 → 照常派发 scroll 请求（绝对区间）
      tb.scrollTop = 500 * 40 // 行 500
      tb.dispatchEvent(new Event('scroll'))
      await flushRaf()
      expect(reqs.some((r) => r.reason === 'scroll')).toBe(true)
      // 含层级切片 → devWarn 一次（重渲染不重复）
      expect(warn.mock.calls.some((c) => String(c[0]).includes('扁平行切片'))).toBe(true)
      el.requestUpdate()
      expect(warn.mock.calls.filter((c) => String(c[0]).includes('扁平行切片')).length).toBe(1)
      // 反证：扁平切片不告警
      warn.mockClear()
      mountWindowed({ windowed: '', total: '1000', 'window-start': '0', tasks: taskSlice(0, 5) })
      expect(warn.mock.calls.some((c) => String(c[0]).includes('扁平行切片'))).toBe(false)
    } finally {
      warn.mockRestore()
    }
  })

  // F2 回归：windowed 下键盘移动到切片末端 ↓（/ 首端 ↑）→ 派发 oas-window-request
  //（need 覆盖目标绝对行 ±margin，宿主回填后可达），不得静默无响应
  it('windowed 键盘越出切片末端：派发请求覆盖目标绝对行 ±margin；同 need 去重；越出全量边界不派', () => {
    const { el, reqs } = mountWindowed({
      windowed: '',
      total: '1000',
      'window-start': '0',
      height: '120',
      'row-height': '40',
      tasks: taskSlice(0, 9), // 装载 [0,9)：init need [0,17) 未覆盖 → 先派 init
    })
    expect(reqs).toEqual([{ start: 0, end: 17, reason: 'init' }])
    const names = nameRows(el)
    expect(names.length).toBe(9)
    // 聚焦切片末行 t8 → ↓：目标绝对行 9，need = expandWindow(9,10,1000,8) = [1,18)
    names[8]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(reqs[1]).toEqual({ start: 1, end: 18, reason: 'scroll' })
    // 同 need 再按 → 去重不重派（在途请求未回填前不刷屏）
    names[8]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(reqs.length).toBe(2)
    // 反证：切片末端 = 全量末端 → 目标越出 [0,total) 不派
    const edge = mountWindowed({
      windowed: '',
      total: '9',
      'window-start': '0',
      height: '120',
      'row-height': '40',
      tasks: taskSlice(0, 9),
    })
    expect(edge.reqs.length).toBe(0) // 装载即全量 → init 也被覆盖
    nameRows(edge.el)[8]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(edge.reqs.length).toBe(0)
  })

  // 回归：windowed 下 aria 坐标用全量口径（posinset=绝对行号 1 基、setsize=total）；
  // tree/treeitem 不使用 aria-rowcount/aria-rowindex（axe aria-allowed-attr）；非 windowed 保持同级口径
  it('windowed 下 aria 坐标按全量口径；非 windowed 保持同级口径', () => {
    const { el } = mountWindowed({
      windowed: '',
      total: '1000',
      'window-start': '10',
      tasks: taskSlice(10, 5),
    })
    const names = nameRows(el)
    expect(names.length).toBe(5)
    expect(names[0]!.getAttribute('aria-posinset')).toBe('11') // 绝对行号（切片局部 1 会红）
    expect(names[0]!.hasAttribute('aria-rowindex')).toBe(false)
    expect(names[0]!.getAttribute('aria-setsize')).toBe('1000')
    expect(names[4]!.getAttribute('aria-posinset')).toBe('15')
    expect(names[4]!.hasAttribute('aria-rowindex')).toBe(false)
    expect(shadowOf(el).querySelector('.side-rows')!.hasAttribute('aria-rowcount')).toBe(false)
    // 反证：非 windowed 保持既有口径（同级 posinset/setsize，无 rowindex/rowcount）
    const local = mountWindowed({ total: '1000', 'window-start': '10', tasks: taskSlice(10, 5) })
    const lnames = nameRows(local.el)
    expect(lnames[0]!.getAttribute('aria-posinset')).toBe('1')
    expect(lnames[0]!.getAttribute('aria-setsize')).toBe('5')
    expect(lnames[0]!.hasAttribute('aria-rowindex')).toBe(false)
    expect(shadowOf(local.el).querySelector('.side-rows')!.hasAttribute('aria-rowcount')).toBe(false)
  })

  // 回归：range-end 含当日（半开 endMs = 次日 00:00，与 resource 托管轴 / 本地 endMsOf 同口径）
  // ——旧实现 day 档靠 pad 兜底、hour 档轴尾停在 range-end 当日 00:00+7h（当日大半无列）
  it('range-end 含当日：day 与 hour 档轴尾都覆盖 range-end 当日（≥ 次日 00:00）', () => {
    const tailOf = (scale: string): number => {
      const { el } = mountWindowed({
        'range-start': '2026-03-01',
        'range-end': '2026-03-31',
        scale,
        tasks: taskSlice(0, 3),
      })
      const units = (el as unknown as { units: Array<{ endMs: number }> }).units
      return units[units.length - 1]!.endMs
    }
    const nextDay = new Date(2026, 2, 31).getTime() + DAY_MS
    expect(tailOf('day')).toBeGreaterThanOrEqual(nextDay)
    expect(tailOf('hour')).toBeGreaterThanOrEqual(nextDay) // 旧实现得 03-31 07:00 → 红
  })

  // 回归：windowed 切片越界（window-start + 装载行数 > total）——越界行按 total 夹取不渲染，
  // 实例级 devWarn 一次（旧实现静默截断，宿主误以为切片全部生效）
  it('windowed 切片越界：越界行不渲染（按 total 夹取）+ devWarn 一次', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const { el } = mountWindowed({
        windowed: '',
        total: '100',
        'window-start': '95',
        height: '120',
        'row-height': '40',
        tasks: taskSlice(95, 20), // loaded [95,115) 越过 total 100 → 越界 15 行
      })
      const msgs = (): string[] =>
        warn.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('切片超出全量范围'))
      expect(msgs().length, '挂载即告警一次').toBe(1)
      expect(msgs()[0]).toContain('window-start 95')
      expect(msgs()[0]).toContain('越界 15 行')
      // 滚到全量末尾：只渲染 95..99 五行（绝对行号仍正确）
      const tb = tbodyOf(el)
      tb.scrollTop = 95 * 40
      tb.dispatchEvent(new Event('scroll'))
      await flushRaf()
      const rows = nameRows(el)
      expect(rows.map((r) => r.dataset.key)).toEqual(['t95', 't96', 't97', 't98', 't99'])
      el.requestUpdate()
      expect(msgs().length, '重渲染不重复告警').toBe(1)
    } finally {
      warn.mockRestore()
    }
  })

  // 回归：退出 windowed / 移除 range-* 复位去重态——重进/挂回后首帧重新 init（不被旧去重态吞掉）
  it('windowed 退出重进与 range-* 移除挂回：重新派发 reason=init', () => {
    const { el, reqs, rangeReqs } = mountWindowed({
      windowed: '',
      total: '1000',
      'window-start': '0',
      height: '120',
      'row-height': '40',
      'range-start': '2026-03-01',
      'range-end': '2026-03-31',
      tasks: taskSlice(0, 3),
    })
    expect(reqs.map((r) => r.reason)).toEqual(['init'])
    expect(rangeReqs.map((r) => r.reason)).toEqual(['init'])
    // 退出 windowed 再进：清 winReq 去重态 → 重进同 need 重新 init（旧实现 winReq 残留 → 静默）
    el.removeAttribute('windowed')
    el.setAttribute('windowed', '')
    expect(reqs.map((r) => r.reason)).toEqual(['init', 'init'])
    // range-* 移除再挂回（同值）：清 rangeReq/rangeInitDone → 重新 init（旧实现恒 data）
    el.removeAttribute('range-start')
    el.setAttribute('range-start', '2026-03-01')
    expect(rangeReqs.length).toBe(2)
    expect(rangeReqs[1]!.reason).toBe('init')
  })

  // 回归：windowed 下行重排禁用（切片内同级 index 对全量无意义，宿主在全量上处理）——
  // Alt+方向键不派 oas-reparent、数据不动 + devWarn 一次；非 windowed 对照照常重排
  it('windowed 下行重排禁用：Alt+↓ 不派 oas-reparent + devWarn 一次；非 windowed 照常', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const { el } = mountWindowed({
        windowed: '',
        total: '10',
        'window-start': '0',
        tasks: taskSlice(0, 3),
      })
      let reparent = 0
      el.addEventListener('oas-reparent', () => reparent++)
      nameRows(el)[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true }))
      expect(reparent).toBe(0)
      expect(el.tasks.map((t) => t.id)).toEqual(['t0', 't1', 't2'])
      expect(warn.mock.calls.some((c) => String(c[0]).includes('行重排'))).toBe(true)
      el.requestUpdate()
      expect(warn.mock.calls.filter((c) => String(c[0]).includes('行重排')).length).toBe(1)
      // 反证：非 windowed 同操作照常重排（t1 ↓ 与 t2 交换）
      const local = mountWindowed({ tasks: taskSlice(0, 3) })
      let lrep = 0
      local.el.addEventListener('oas-reparent', () => lrep++)
      nameRows(local.el)[1]!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true }),
      )
      expect(lrep).toBe(1)
      expect(local.el.tasks.map((t) => t.id)).toEqual(['t0', 't2', 't1'])
    } finally {
      warn.mockRestore()
    }
  })
})

describe('OASGantt 负荷面板桶条列虚拟化（横向时间轴窗口）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    getSharedResourcePool().clear()
  })
  afterEach(() => {
    document.body.innerHTML = ''
    getSharedResourcePool().clear()
  })

  /** 3 年跨度整轴覆盖任务（day 档桶 ≈ 全列数 ~1095）：alice/bob 各占一行 */
  const LONG_LOAD_TASKS = JSON.stringify([
    { id: 'a', name: 'A', start: '2026-01-01', end: '2028-12-31', resources: ['alice', 'bob'] },
  ])

  interface GanttLoadPriv {
    units: Array<{ startMs: number; endMs: number; major: string; minor: string }>
    colW(): number
    canvasW: number
    winColStart: number
    winColEnd: number
    renderWindow(): void
    onViewportResize(): void
  }
  const priv = (el: OASGantt): GanttLoadPriv => el as unknown as GanttLoadPriv

  function stubViewport(el: OASGantt, width: number): HTMLElement {
    const tbody = shadowOf(el).querySelector<HTMLElement>('.tbody')!
    Object.defineProperty(tbody, 'clientWidth', { value: width, configurable: true })
    priv(el).onViewportResize()
    return tbody
  }

  function loadCells(el: OASGantt): HTMLElement[] {
    return [...shadowOf(el).querySelectorAll<HTMLElement>('.load-panel .load-cell')]
  }

  function loadInner(el: OASGantt): HTMLElement {
    return shadowOf(el).querySelector<HTMLElement>('.load-panel .load-inner')!
  }

  function loadRows(el: OASGantt): HTMLElement[] {
    return [...shadowOf(el).querySelectorAll<HTMLElement>('.load-panel .load-row')]
  }

  function panelOf(el: OASGantt): HTMLElement {
    return shadowOf(el).querySelector<HTMLElement>('.load-panel')!
  }

  it('无测量环境回落：clientWidth=0 → 列窗口覆盖全部列，桶全量渲染（既有行为不变）', () => {
    const el = mount({ 'show-resource-load': '', tasks: LONG_LOAD_TASKS })
    const g = priv(el)
    const totalBuckets = loadCells(el).length
    expect(totalBuckets, '整轴覆盖任务 day 桶应远超视口容量').toBeGreaterThan(1000)
    // 每行桶数一致（两资源同行数同行内桶数）
    expect(shadowOf(el).querySelectorAll('.load-panel .load-row').length).toBe(2)
    expect(loadCells(el).length).toBe(totalBuckets)
    // spacer：inner 总宽仍 = 画布全宽（滚动条长度保持）
    expect(Number.parseFloat(loadInner(el).style.width)).toBe(g.canvasW)
  })

  it('列数远超视口：只渲染窗口相交桶（≪ 全量）；cell 像素域全与窗口相交；inner 总宽不变；行数/行名不变', () => {
    const el = mount({ 'show-resource-load': '', tasks: LONG_LOAD_TASKS })
    const g = priv(el)
    const total = loadCells(el).length
    stubViewport(el, 600)
    const colW = g.colW()
    const cells = loadCells(el)
    expect(g.winColEnd - g.winColStart, '视口窗口远小于总列数').toBeLessThan(100)
    expect(cells.length, '窗口化后桶数骤减').toBeLessThan(100)
    expect(cells.length, '全量 → 窗口化必须实际裁剪').toBeLessThan(total)
    // 结构不变量：每行渲染同一窗口桶集（桶数一致），cell 总数 = 每行桶数 × 行数；
    // 每行桶数 ≤ 窗口列数（窗口内 load>0 桶 ⊆ 窗口相交桶；pad 区 load=0 桶不渲染，可小于上界）
    const rows = loadRows(el)
    const perRow = rows.map((r) => r.querySelectorAll('.load-cell').length)
    expect(new Set(perRow).size, '两行渲染同一窗口桶集 → 每行桶数一致').toBe(1)
    expect(perRow[0], '每行桶数不超过窗口列数').toBeLessThanOrEqual(g.winColEnd - g.winColStart)
    expect(cells.length).toBe(perRow[0]! * rows.length)
    // 每个 cell 的物理区间与窗口像素域 [winColStart×colW, winColEnd×colW) 相交（LTR：left 即逻辑 x）
    const winStartPx = g.winColStart * colW
    const winEndPx = g.winColEnd * colW
    for (const c of cells) {
      const left = Number.parseFloat(c.style.left)
      const width = Number.parseFloat(c.style.width)
      expect(left + width, 'cell 右缘在窗口起点之后（相交）').toBeGreaterThan(winStartPx)
      expect(left, 'cell 左缘在窗口终点之前（相交）').toBeLessThan(winEndPx)
      expect(Number.parseFloat(c.style.height)).toBe(100)
    }
    // spacer：inner 总宽不变（撑起横向滚动条）
    expect(Number.parseFloat(loadInner(el).style.width)).toBe(g.canvasW)
    // 行结构不受列窗口化影响：行数、行名、aria 摘要全部保留
    expect(rows.length).toBe(2)
    expect(rows.map((r) => r.querySelector<HTMLElement>('.load-name')!.textContent)).toEqual(['alice', 'bob'])
    expect(panelOf(el).getAttribute('aria-label')).toContain('资源负荷')
  })

  it('横向滚动窗口滑动：首个渲染桶全局 left 变大、行数不变、inner transform 平移保持', () => {
    const el = mount({ 'show-resource-load': '', tasks: LONG_LOAD_TASKS })
    const g = priv(el)
    const tbody = stubViewport(el, 600)
    const colW = g.colW()
    const firstBefore = Number.parseFloat(loadCells(el)[0]!.style.left)
    const cbs: FrameRequestCallback[] = []
    const orig = globalThis.requestAnimationFrame
    globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => {
      cbs.push(cb)
      return cbs.length
    }) as typeof requestAnimationFrame
    try {
      Object.defineProperty(tbody, 'scrollLeft', { value: 400 * colW, configurable: true, writable: true })
      tbody.dispatchEvent(new Event('scroll'))
      cbs[0]!(0)
      const cells = loadCells(el)
      expect(g.winColStart, '窗口平移到滚动处（−buffer）').toBe(400 - 4)
      const firstAfter = Number.parseFloat(cells[0]!.style.left)
      expect(firstAfter, '首个渲染桶全局 left 变大').toBeGreaterThan(firstBefore)
      expect(loadRows(el).length, '行数不因窗口滑动变化').toBe(2)
      // inner transform 平移链路不断（syncHeaderOffset 由 scroll 同步段维护）
      expect(loadInner(el).style.transform).toContain('translateX')
    } finally {
      globalThis.requestAnimationFrame = orig
    }
  })

  it('RTL 负值 scrollLeft：切出与 LTR 同一桶窗口；镜像 left = canvasW − 逻辑x − 宽', () => {
    const el = mount({ dir: 'rtl', 'show-resource-load': '', tasks: LONG_LOAD_TASKS })
    const g = priv(el)
    const tbody = stubViewport(el, 600)
    const colW = g.colW()
    Object.defineProperty(tbody, 'scrollLeft', { value: -(200 * colW), configurable: true, writable: true })
    g.renderWindow()
    expect(g.winColStart, '负值取绝对值后与 LTR 同窗口').toBe(200 - 4)
    const cells = loadCells(el)
    const rowCount = loadRows(el).length
    // 结构不变量：每行桶数一致、总数 = 每行桶数 × 行数、每行桶数 ≤ 窗口列数
    const perRow = loadRows(el).map((r) => r.querySelectorAll('.load-cell').length)
    expect(new Set(perRow).size, '各行渲染同一窗口桶集').toBe(1)
    expect(perRow[0]).toBeLessThanOrEqual(g.winColEnd - g.winColStart)
    expect(cells.length).toBe(perRow[0]! * rowCount)
    expect(rowCount).toBe(2)
    const canvasW = g.canvasW
    for (const c of cells) {
      const left = Number.parseFloat(c.style.left)
      const width = Number.parseFloat(c.style.width)
      // RTL 镜像后物理区间仍落在画布内
      expect(left).toBeGreaterThanOrEqual(0)
      expect(left + width).toBeLessThanOrEqual(canvasW)
    }
  })

  it('桶窗口重切片复用同一窗口数学：表头列窗口与负荷桶窗口起点一致（首个 cell 逻辑 x ∈ 窗口首列邻域）', () => {
    const el = mount({ 'show-resource-load': '', tasks: LONG_LOAD_TASKS })
    const g = priv(el)
    stubViewport(el, 600)
    const colW = g.colW()
    // LTR 下首个渲染桶的物理 left 即逻辑 x：应 ≥ winColStart×colW − 1 桶宽（首桶可自窗口首列起）
    const firstLeft = Number.parseFloat(loadCells(el)[0]!.style.left)
    expect(firstLeft).toBeGreaterThanOrEqual((g.winColStart - 1) * colW)
    expect(firstLeft).toBeLessThan(g.winColEnd * colW)
  })
})

describe('泳道内嵌负荷缩略（group-by-resource 泳道行，lane-load）', () => {
  afterEach(() => {
    document.body.innerHTML = ''
    getSharedResourcePool().clear()
    vi.restoreAllMocks()
  })

  // ===== 纯函数：laneResourceId / laneLoadCells =====

  it('laneResourceId：泳道合成根 id 解析（含避让后缀），非泳道 id 返回 null', () => {
    expect(laneResourceId('__oas_resource__:ra')).toBe('ra')
    expect(laneResourceId('__oas_resource__:ra#2')).toBe('ra')
    expect(laneResourceId('t1')).toBe(null)
    expect(laneResourceId('__oas_project__:Alpha')).toBe(null)
    expect(laneResourceId('__oas_resource__:')).toBe('')
  })

  it('laneLoadCells：峰值保持降采样——格取覆盖桶最大负荷%，>100% 标 over', () => {
    // 8 桶压 4 格（桶天数百位）：第 2 格覆盖桶 2-3（100%、250%）→ 250% over；其余 ≤100
    const days = new Array(8).fill(100)
    const cells = laneLoadCells([50, 100, 100, 250, 25, 25, 25, 25], days, 4)
    expect(cells.length).toBe(4)
    expect(cells[0]).toEqual({ pct: 100, over: false }) // max(50,100)
    expect(cells[1]).toEqual({ pct: 250, over: true }) // max(100,250)
    expect(cells[2]).toEqual({ pct: 25, over: false })
    expect(cells[3]).toEqual({ pct: 25, over: false })
  })

  it('laneLoadCells：边界——空桶 / cells 非法 / bucketDays 0 桶跳过 / 恒定格数', () => {
    expect(laneLoadCells([], [], 8)).toEqual([])
    expect(laneLoadCells([100], [1], 0)).toEqual([])
    // bucketDays 0 的桶不参与（面板同口径）：2/4=50%、1/1=100%
    const cells = laneLoadCells([999, 2, 1], [0, 4, 1], 3)
    expect(cells[0]).toEqual({ pct: 0, over: false })
    expect(cells[1]).toEqual({ pct: 50, over: false })
    expect(cells[2]).toEqual({ pct: 100, over: false })
    // 缺省格数 = LANE_LOAD_CELLS（DOM 有界契约）
    const many = laneLoadCells(new Array(5000).fill(1), new Array(5000).fill(1))
    expect(many.length).toBe(LANE_LOAD_CELLS)
    // 取整前判定 over：199/200 = 99.5% 取整为 100 但不标 over
    const near = laneLoadCells([199], [200], 1)
    expect(near[0]).toEqual({ pct: 100, over: false })
  })

  // ===== 组件：泳道摘要行渲染缩略条 =====

  const LANES_TASKS = [
    { id: 'l1', name: '设计', start: '2026-03-02', end: '2026-03-04', resources: ['ra'] },
    { id: 'l2', name: '实现', start: '2026-03-03', end: '2026-03-06', resources: ['rb'] },
    { id: 'l3', name: '联调', start: '2026-03-05', end: '2026-03-07', resources: ['ra', 'rb'] },
    { id: 'l4', name: '待分配', start: '2026-03-06', end: '2026-03-07' },
  ]

  it('泳道摘要行内嵌缩略条：lane 行有 .lane-load、成员行/未分配行没有，超配资源带 .over', () => {
    const el = new OASGantt()
    for (const [k, v] of Object.entries({
      'group-by-resource': '',
      'range-start': '2026-03-01',
      'range-end': '2026-03-31',
      tasks: JSON.stringify(LANES_TASKS),
    }))
      el.setAttribute(k, v)
    document.body.appendChild(el)
    const side = el.shadowRoot!
    // rb：l2 (03-06 止) × l3 (03-05 起) 交叠 03-05..03-06 → 该格 200% → .over
    const raStrip = side.querySelector<HTMLElement>('.row-name[data-key="__oas_resource__:ra"] .lane-load')
    const rbStrip = side.querySelector<HTMLElement>('.row-name[data-key="__oas_resource__:rb"] .lane-load')
    expect(raStrip?.dataset.resource, 'ra 泳道行应渲染缩略条且携带资源 id').toBe('ra')
    expect(rbStrip?.dataset.resource, 'rb 泳道行应渲染缩略条且携带资源 id').toBe('rb')
    expect(raStrip!.getAttribute('aria-hidden'), '装饰层 aria-hidden').toBe('true')
    expect(raStrip!.title, 'hover title 带峰值百分数').toContain('%')
    expect(raStrip!.querySelectorAll('i.over').length, 'ra 无交叠 → 无超配格').toBe(0)
    expect(rbStrip!.querySelectorAll('i.over').length, 'rb 交叠 → 有超配格').toBeGreaterThanOrEqual(1)
    // 成员行 / 未分配行不渲染
    expect(side.querySelector('.row-name[data-key="l1"] .lane-load')).toBeNull()
    expect(side.querySelector('.row-name[data-key="l2"] .lane-load')).toBeNull()
    expect(side.querySelector('.row-name[data-key="l4"] .lane-load')).toBeNull()
    // 格几何：inset-inline-start / width / height 内联样式就位（机制级断言）
    const firstCell = raStrip!.querySelector<HTMLElement>('i')
    expect(firstCell!.style.getPropertyValue('height')).not.toBe('')
    expect(firstCell!.style.getPropertyValue('width')).not.toBe('')
    el.remove()
  })

  it('关闭 group-by-resource → 零缩略条（opt-in 视图默认零变化）', () => {
    const el = new OASGantt()
    for (const [k, v] of Object.entries({ tasks: JSON.stringify(LANES_TASKS) })) el.setAttribute(k, v)
    document.body.appendChild(el)
    expect(el.shadowRoot!.querySelectorAll('.lane-load').length).toBe(0)
    el.remove()
  })

  it('windowed → 跳过缩略条 + devWarn 一次（切片统计少算口径）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const el = new OASGantt()
    for (const [k, v] of Object.entries({
      'group-by-resource': '',
      windowed: '',
      total: '4',
      tasks: JSON.stringify(LANES_TASKS),
    }))
      el.setAttribute(k, v)
    document.body.appendChild(el)
    expect(el.shadowRoot!.querySelectorAll('.lane-load').length, 'windowed 不渲染缩略条').toBe(0)
    expect(
      warn.mock.calls.some((c) => String(c[0]).includes('泳道负荷缩略')),
      '含泳道缩略专属告警',
    ).toBe(true)
    // 去重：二次 update 不再告警
    el.tasks = el.tasks
    expect(warn.mock.calls.filter((c) => String(c[0]).includes('泳道负荷缩略')).length).toBe(1)
    el.remove()
  })
})

describe('OASGantt 资源池接入与跨任务超配检测（pool）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    getSharedResourcePool().clear()
  })
  afterEach(() => {
    document.body.innerHTML = ''
    getSharedResourcePool().clear()
    vi.restoreAllMocks()
  })

  /** 池登记 alice/bob（costRate 供 tooltip 费率展示断言） */
  function registerPool(): void {
    getSharedResourcePool().register([
      { id: 'alice', name: '张三', costRate: 120 },
      { id: 'bob', name: '李四', costRate: 90 },
    ])
  }

  /** 事件收集器：**挂载前**挂监听（首帧事件在 connectedCallback 同步派发，事后挂监听会漏） */
  function mountListening(attrs: Record<string, string>): { el: OASGantt; seen: GanttResourceConflictDetail[] } {
    const el = new OASGantt()
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    const seen: GanttResourceConflictDetail[] = []
    el.addEventListener('oas-resource-conflict', (e) =>
      seen.push((e as CustomEvent<GanttResourceConflictDetail>).detail),
    )
    document.body.appendChild(el)
    return { el, seen }
  }

  it('纯函数：区间相切不算超配（日精度含端——A 末日 < B 首日才相切）', () => {
    const conflicts = computeResourceConflicts(
      [
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-03', resources: ['alice'] } as TG,
        { id: 'b', name: 'B', start: '2026-03-04', end: '2026-03-06', resources: ['alice'] } as TG,
      ],
      new Set(['alice']),
    )
    expect(conflicts).toEqual([])
  })

  it('纯函数：日精度含端——共享一天即超配（A 3-02..3-04 与 B 3-04..3-06 同占 3-04）', () => {
    const conflicts = computeResourceConflicts(
      [
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-04', resources: ['alice'] } as TG,
        { id: 'b', name: 'B', start: '2026-03-04', end: '2026-03-06', resources: ['alice'] } as TG,
      ],
      new Set(['alice']),
    )
    expect(conflicts).toEqual([
      { taskA: 'a', taskB: 'b', resourceId: 'alice', overlapStart: '2026-03-04', overlapEnd: '2026-03-04' },
    ])
  })

  it('纯函数：嵌套区间触发，交叠区间 = 内层区间（overlapStart/End 为含端日期）', () => {
    const conflicts = computeResourceConflicts(
      [
        { id: 'outer', name: '外', start: '2026-03-02', end: '2026-03-10', resources: ['alice'] } as TG,
        { id: 'inner', name: '内', start: '2026-03-05', end: '2026-03-07', resources: ['alice'] } as TG,
      ],
      new Set(['alice']),
    )
    expect(conflicts).toEqual([
      { taskA: 'outer', taskB: 'inner', resourceId: 'alice', overlapStart: '2026-03-05', overlapEnd: '2026-03-07' },
    ])
  })

  it('纯函数：里程碑不触发（同资源同点双里程碑 / 里程碑与任务同区间均不产出）', () => {
    const conflicts = computeResourceConflicts(
      [
        { id: 'm1', name: '甲', start: '2026-03-05', resources: ['alice'] } as TG,
        { id: 'm2', name: '乙', start: '2026-03-05', resources: ['alice'] } as TG,
        { id: 't1', name: '丙', start: '2026-03-05', end: '2026-03-08', resources: ['alice'] } as TG,
      ],
      new Set(['alice']),
    )
    expect(conflicts).toEqual([])
  })

  it('纯函数：summary 不触发（parent 指针聚合区间与子任务同资源重叠）', () => {
    const conflicts = computeResourceConflicts(
      [
        { id: 'sum', name: '汇总', start: '2026-03-02', end: '2026-03-12', resources: ['alice'] } as TG,
        { id: 'w1', name: '子一', start: '2026-03-03', end: '2026-03-06', parent: 'sum', resources: ['alice'] } as TG,
      ],
      new Set(['alice']),
    )
    expect(conflicts).toEqual([])
  })

  it('纯函数：池未注册的资源忽略（registeredIds 不含则不产出冲突）', () => {
    const conflicts = computeResourceConflicts(
      [
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-05', resources: ['ghost'] } as TG,
        { id: 'b', name: 'B', start: '2026-03-03', end: '2026-03-06', resources: ['ghost'] } as TG,
      ],
      new Set(['alice']),
    )
    expect(conflicts).toEqual([])
  })

  it('纯函数：输出确定性（资源按首次出现序、pair 按输入序 i<j）', () => {
    const conflicts = computeResourceConflicts(
      [
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-08', resources: ['bob', 'alice'] } as TG,
        { id: 'b', name: 'B', start: '2026-03-03', end: '2026-03-06', resources: ['alice'] } as TG,
        { id: 'c', name: 'C', start: '2026-03-04', end: '2026-03-07', resources: ['bob'] } as TG,
      ],
      new Set(['alice', 'bob']),
    )
    // bob 先在任务 a 中出现 → bob 组在前；组内 pair 按输入序
    expect(conflicts.map((c) => [c.resourceId, c.taskA, c.taskB])).toEqual([
      ['bob', 'a', 'c'],
      ['alice', 'a', 'b'],
    ])
  })

  // ---- 回归：单任务资源 id 去重（helper 直喂未清洗数据的病态入口）----

  it('纯函数：单任务资源 id 重复不产出自冲突（taskA===taskB 的病态对）', () => {
    const conflicts = computeResourceConflicts(
      [{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-05', resources: ['alice', 'alice'] } as TG],
      new Set(['alice']),
    )
    expect(conflicts).toEqual([])
  })

  it('纯函数：资源 id 重复的任务与另一任务恰好产出一对冲突（去重不丢真冲突、不翻倍）', () => {
    const conflicts = computeResourceConflicts(
      [
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-05', resources: ['alice', 'alice'] } as TG,
        { id: 'b', name: 'B', start: '2026-03-03', end: '2026-03-06', resources: ['alice'] } as TG,
      ],
      new Set(['alice']),
    )
    expect(conflicts).toEqual([
      { taskA: 'a', taskB: 'b', resourceId: 'alice', overlapStart: '2026-03-03', overlapEnd: '2026-03-05' },
    ])
  })

  it('组件：pool 开启 + 同资源交叠 → 条与行名都打 .conflict；未冲突任务不打', () => {
    registerPool()
    const el = mount({
      pool: '',
      tasks: JSON.stringify([
        { id: 'a', name: '设计', start: '2026-03-02', end: '2026-03-06', resources: ['alice'] },
        { id: 'b', name: '评审', start: '2026-03-05', end: '2026-03-09', resources: ['alice'] },
        { id: 'c', name: '独立', start: '2026-03-02', end: '2026-03-06', resources: ['bob'] },
      ]),
    })
    expect(barOf(el, 'a').classList.contains('conflict')).toBe(true)
    expect(barOf(el, 'b').classList.contains('conflict')).toBe(true)
    expect(barOf(el, 'c').classList.contains('conflict')).toBe(false)
    const rowA = shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="a"]')!
    const rowB = shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="b"]')!
    expect(rowA.classList.contains('conflict')).toBe(true)
    expect(rowB.classList.contains('conflict')).toBe(true)
  })

  it('组件：pool 关闭（缺省）时同数据零 conflict、零事件（opt-in 默认关）', () => {
    registerPool()
    const { el, seen } = mountListening({
      tasks: JSON.stringify([
        { id: 'a', name: '设计', start: '2026-03-02', end: '2026-03-06', resources: ['alice'] },
        { id: 'b', name: '评审', start: '2026-03-05', end: '2026-03-09', resources: ['alice'] },
      ]),
    })
    expect(barOf(el, 'a').classList.contains('conflict')).toBe(false)
    expect(barOf(el, 'b').classList.contains('conflict')).toBe(false)
    expect(seen).toEqual([])
  })

  it('事件：detail 结构 + 同一快照不重复派发；数据变化重算后重发（消解发空数组）', () => {
    registerPool()
    const { el, seen } = mountListening({
      pool: '',
      tasks: JSON.stringify([
        { id: 'a', name: '设计', start: '2026-03-02', end: '2026-03-06', resources: ['alice'] },
        { id: 'b', name: '评审', start: '2026-03-05', end: '2026-03-09', resources: ['alice'] },
      ]),
    })
    expect(seen.length).toBe(1)
    expect(seen[0]).toEqual({
      conflicts: [
        { taskA: 'a', taskB: 'b', resourceId: 'alice', overlapStart: '2026-03-05', overlapEnd: '2026-03-06' },
      ],
    })
    // 同一快照（语义相同回写）：不重复派发
    el.tasks = el.tasks
    expect(seen.length).toBe(1)
    // 数据变化 → 消解：重发一次空数组
    el.updateTask('b', { start: '2026-03-07', end: '2026-03-10' })
    expect(seen.length).toBe(2)
    expect(seen[1]).toEqual({ conflicts: [] })
  })

  it('事件：池登记变化后宿主触发重算才生效（池变化不自动通知组件）', () => {
    const { el, seen } = mountListening({
      pool: '',
      tasks: JSON.stringify([
        { id: 'a', name: '设计', start: '2026-03-02', end: '2026-03-06', resources: ['late'] },
        { id: 'b', name: '评审', start: '2026-03-04', end: '2026-03-08', resources: ['late'] },
      ]),
    })
    // 池未登记 late：不产出
    expect(seen.at(-1)).toEqual({ conflicts: [] })
    // 登记后宿主重写 tasks 触发重算（池变化本身不通知组件，文档口径）
    getSharedResourcePool().register([{ id: 'late', name: '王五' }])
    el.tasks = el.tasks
    expect(seen.at(-1)?.conflicts).toHaveLength(1)
    expect(seen.at(-1)?.conflicts[0]).toMatchObject({ taskA: 'a', taskB: 'b', resourceId: 'late' })
  })

  it('dev 告警：>2 任务同资源同时段并发超限 devWarn 一次（实例级去重）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    registerPool()
    const el = mount({
      pool: '',
      tasks: JSON.stringify([
        { id: 'a', name: '一', start: '2026-03-02', end: '2026-03-08', resources: ['alice'] },
        { id: 'b', name: '二', start: '2026-03-03', end: '2026-03-07', resources: ['alice'] },
        { id: 'c', name: '三', start: '2026-03-04', end: '2026-03-09', resources: ['alice'] },
      ]),
    })
    const hits = warn.mock.calls.filter((args) => String(args[0]).includes('alice') && String(args[0]).includes('超配'))
    expect(hits.length).toBe(1)
    // 同实例后续 update 不再重复告警
    el.tasks = el.tasks
    expect(warn.mock.calls.filter((args) => String(args[0]).includes('超配')).length).toBe(1)
  })

  it('清洗：非法 resources 条目丢弃（非字符串 / 空串 / 空白），合法条目 trim + 去重保留', () => {
    const el = mount({
      pool: '',
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', resources: [123, '', '  ', null, ' alice ', 'alice'] },
      ]),
    })
    expect(el.tasks[0]!.resources).toEqual(['alice'])
  })

  it('hour 档：带时刻区间相交触发（同日交叠按 ms 判定）', () => {
    registerPool()
    const el = mount({
      pool: '',
      scale: 'hour',
      tasks: JSON.stringify([
        { id: 'h1', name: '上午', start: '2026-03-02 09:00', end: '2026-03-02 12:00', resources: ['bob'] },
        { id: 'h2', name: '中午', start: '2026-03-02 11:00', end: '2026-03-02 13:00', resources: ['bob'] },
      ]),
    })
    expect(barOf(el, 'h1').classList.contains('conflict')).toBe(true)
    expect(barOf(el, 'h2').classList.contains('conflict')).toBe(true)
  })

  it('tooltip：pool 开启时 hover 条追加池资源行（名称 + 费率）；池未注册资源忽略', () => {
    registerPool()
    const el = mount({
      pool: '',
      tasks: JSON.stringify([
        { id: 'a', name: '设计', start: '2026-03-02', end: '2026-03-06', resources: ['alice', 'ghost'] },
      ]),
    })
    barOf(el, 'a').dispatchEvent(new Event('mouseenter'))
    const tip = shadowOf(el).querySelector<HTMLElement>('.tooltip')!
    expect(tip.hidden).toBe(false)
    expect(tip.textContent).toContain('张三')
    expect(tip.textContent).toContain('120/h')
    expect(tip.textContent).not.toContain('ghost')
    // pool 关闭时不追加资源行
    el.removeAttribute('pool')
    barOf(el, 'a').dispatchEvent(new Event('mouseenter'))
    expect(tip.textContent).not.toContain('张三')
  })

  it('windowed：切片上跳过超配检测（零 conflict、零事件）', () => {
    registerPool()
    const { el, seen } = mountListening({
      pool: '',
      windowed: '',
      total: '2',
      'window-start': '0',
      'range-start': '2026-03-01',
      'range-end': '2026-03-31',
      tasks: JSON.stringify([
        { id: 'a', name: '设计', start: '2026-03-02', end: '2026-03-06', resources: ['alice'] },
        { id: 'b', name: '评审', start: '2026-03-05', end: '2026-03-09', resources: ['alice'] },
      ]),
    })
    expect(barOf(el, 'a').classList.contains('conflict')).toBe(false)
    expect(seen.every((d) => d.conflicts.length === 0)).toBe(true)
  })
})

describe('computeResourceConflicts 扫描线等价性与性能（千级任务防 O(n²) 回归）', () => {
  /** LCG 固定种子伪随机（无依赖、跨环境确定性：同一 seed 恒同序列） */
  function lcg(seed: number): () => number {
    let s = seed >>> 0
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0
      return s / 4294967296
    }
  }

  /** 固定种子数据集：n 任务 × resourceCount 资源，随机长度区间稀疏散布（重叠对 P = O(n) 量级） */
  function genConflictsDataset(n: number, resourceCount: number, seed: number): TG[] {
    const rand = lcg(seed)
    const out: TG[] = []
    for (let i = 0; i < n; i++) {
      const startDay = Math.floor(rand() * n * 6)
      const lenDays = 3 + Math.floor(rand() * 10)
      const start = toISODate(new Date(2026, 0, 5 + startDay))
      const end = toISODate(new Date(2026, 0, 5 + startDay + lenDays))
      out.push({ id: `t${i}`, name: `任务${i}`, start, end, resources: [`r${i % resourceCount}`] } as TG)
    }
    return out
  }

  /** 朴素双循环参考实现（与重构前实现逐行同构，行为基线 Oracle：分组 Map 序 + 组内 i<j 求交 + 扫描线 peak） */
  function naiveConflicts(
    tasks: TG[],
    registeredIds: Set<string>,
    onOverCapacity?: (resourceId: string, peak: number) => void,
  ): GanttResourceConflict[] {
    const hasChildren = new Set<string>()
    for (const t of tasks) if (t.parent) hasChildren.add(t.parent)
    const byResource = new Map<string, Array<{ task: TG; startMs: number; endMs: number }>>()
    for (const t of tasks) {
      if (hasChildren.has(t.id)) continue
      if (t.type === 'milestone' || !t.end) continue
      if (!Array.isArray(t.resources)) continue
      const s = parseTaskDate(t.start)
      if (!s) continue
      const e = parseTaskDate(t.end)
      if (!e) continue
      const startMs = s.getTime()
      const endMs = t.end.length > 10 ? e.getTime() : addLocalDays(e.getTime(), 1)
      if (endMs <= startMs) continue
      for (const rid of t.resources) {
        if (!registeredIds.has(rid)) continue
        let list = byResource.get(rid)
        if (!list) {
          list = []
          byResource.set(rid, list)
        }
        list.push({ task: t, startMs, endMs })
      }
    }
    const out: GanttResourceConflict[] = []
    for (const [resourceId, list] of byResource) {
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const a = list[i]!
          const b = list[j]!
          if (a.startMs < b.endMs && b.startMs < a.endMs) {
            const ovStart = Math.max(a.startMs, b.startMs)
            const ovEndEx = Math.min(a.endMs, b.endMs)
            out.push({
              taskA: a.task.id,
              taskB: b.task.id,
              resourceId,
              overlapStart: toISODate(new Date(ovStart)),
              overlapEnd: toISODate(new Date(ovEndEx - 1)),
            })
          }
        }
      }
      if (onOverCapacity) {
        const events: Array<[number, number]> = []
        for (const item of list) events.push([item.startMs, 1], [item.endMs, -1])
        events.sort((x, y) => x[0] - y[0] || x[1] - y[1])
        let cur = 0
        let peak = 0
        for (const [, delta] of events) {
          cur += delta
          if (cur > peak) peak = cur
        }
        if (peak > 2) onOverCapacity(resourceId, peak)
      }
    }
    return out
  }

  it('正确性：2000 任务×5 资源固定种子，与朴素双循环参考实现逐字节全等（含 onOverCapacity 回调序列）', () => {
    const tasks = genConflictsDataset(2000, 5, 20260301)
    const registered = new Set(['r0', 'r1', 'r2', 'r3', 'r4'])
    const naivePeaks: Array<[string, number]> = []
    const fastPeaks: Array<[string, number]> = []
    const naive = naiveConflicts(tasks, registered, (rid, peak) => naivePeaks.push([rid, peak]))
    const fast = computeResourceConflicts(tasks, registered, (rid, peak) => fastPeaks.push([rid, peak]))
    // sanity：数据集形态锁（固定种子 → 相交对数 / 超配回调序列恒定；数据生成器被改坏立即红灯）
    expect(naive.length).toBe(571)
    expect(naivePeaks).toEqual([
      ['r0', 4],
      ['r1', 3],
      ['r2', 4],
      ['r3', 4],
      ['r4', 4],
    ])
    // 输出逐字节全等（含顺序：资源首次出现序 + 组内 pair 输入序）
    expect(stableStringify(fast)).toBe(stableStringify(naive))
    expect(fastPeaks).toEqual(naivePeaks)
  })

  /**
   * 性能闸环境自适应常量与公式推导（防共享 CI runner 高负载墙钟虚高误红，同时保住 O(n²) 抓力）：
   *
   * 1) 校准探针负载：500 任务（与性能对同生成器/同 5 资源分布），每批连续调用 20 次，取 min-of-3 批次总耗时。
   *    本机健康基线（Node 26 空载实测）：单批 20 次耗时 ~6.4–6.8ms（单次 500 任务 ~0.33ms）。
   *    不取「单次几百任务」的原因：单次 ~0.33ms 计时抖动占比高达 ±30%，且整个突发能塞进一个 OS 调度时间片——
   *    min-of-3 极易完全逃逸 CPU 抢占（测出 factor≈1），而 ~23ms 的 large 窗口在同一负载下却次次被抢占拉长，
   *    导致「探针说很轻载、实际比值已爆」的漏判。~6.5ms 批次既保留几百任务同函数口径，又抗抖动且更接近 large 窗口的抢占统计。
   *
   * 2) 慢速因子 factor = calibrationMs / PERF_CALIBRATION_BASELINE_MS（基线 7.5ms，较本机空载实测上沿预留 ~10% 余量，
   *    使校准批次 ≤ 7.5ms 的基线机在空载/轻载下落在 factor ≤ 1 区间；校准更慢的机器 factor > 1 时同样进入缩放，
   *    不承诺任意硬件空载 factor 都 ≤ 1）。scale = max(1, factor) 作为统一放宽倍率：factor ≤ 1 时 scale 恒为 1，
   *    比值阈值严格为原值 20、灾难上限严格为原值 600ms（factor ≤ 1 时行为与旧版一致）。
   *
   * 3) 比值上限公式：ratioLimit = 20 × sqrt(scale)（在 factor ≥ 5 跳过比值闸的边界内生效）。
   *    推导与为什么选 sqrt 而非线性：
   *    - 实测信号两侧间距（本机 Node 26 预热 min-of-5）：线性扫描线 large ≈ 23ms / small ≈ 2ms → 比值 ~12×；
   *      真 O(n²) 双循环回归 large ≈ 100–116ms / small ≈ 2.4ms → 比值 ~40×。
   *    - 高负载误红根因不是整体等比变慢（等比拉伸分子分母抵消），而是「小窗口 ~2ms 的 min-of-5 能挑出未被打断的样本
   *      使 s_S≈1，大窗口 ~23ms 的 min-of-5 在 CPU 超订时几乎每个样本都叠上调度时间片尾巴使 s_L>1」，实测比值 ≈ 真实比值 × (s_L/s_S)。
   *      共享 runner 并发 20 job 实测曾出现 ratio=25.8×（对应 s_L/s_S≈2.1），而算法复杂度完全正常。
   *    - 若用线性 20 × scale：factor 刚到 2（共享 runner 最常见的轻中度争抢）阈值就升到 40，直接追平 O(n²) 的 ~40× 信号，抓力报废。
   *    - 若用 20 × scale^0.5（sqrt）：factor=1.66 时阈值已到 25.8（覆盖上述争抢实测虚高），factor=2 时阈值 28.3（仍远低于 40，
   *      O(n²) 真回归照样红），factor=3 时阈值 34.6（仍 < 40）；且 O(n²) 的 large 窗口本身长 4–5 倍，争抢下被拉长的 s_L 只大不小，
   *      其受载实测比值只会比空载 40× 更高。sqrt 只负责吸收中度争抢，重度失真交由下面的 skip 线处理，不在高因子区硬拉阈值。
   *
   * 4) 明显抢 CPU 跳过线：factor ≥ 5（校准批次 ≥ 37.5ms，环境已慢 ≥5 倍）时 skipRatio=true（「负载环境不测性能比」），
   *    不再对比值做断言——该负载下 min-of-5 墙钟比值信噪比已物理性崩溃（附加停顿可超过 O(n²) 信号余量），硬测只会误红。
   *    但绝对灾难兜底绝不一起跳过，且按 scale 线性放宽：disasterLimitMs = 600 × scale（墙钟耗时随 CPU 配额受限近似线性膨胀），
   *    继续拦下大忙等 / 百倍级常量退化 / 秒级卡顿等灾难（空载 scale=1 时仍严格为 600ms）。
   */
  const PERF_CALIBRATION_TASKS = 500
  const PERF_CALIBRATION_BATCH_REPS = 20
  const PERF_CALIBRATION_BASELINE_MS = 7.5
  const PERF_RATIO_BASE_LIMIT = 20
  const PERF_DISASTER_BASE_LIMIT_MS = 600
  const PERF_RATIO_SKIP_FACTOR = 5

  interface PerfGateMeasurers {
    /** 校准批次（20 次 500 任务调用）min-of-3 总耗时（ms），返回口径固定，便于纯函数注入 */
    measureCalibration: () => number
    measureSmall: () => number
    measureLarge: () => number
  }

  /** 真实计时测量器：数据集构建 → JIT/首轮 GC 预热 → 校准 min-of-3 与性能对 min-of-5 背靠背采样 */
  function createDefaultPerfMeasurers(): PerfGateMeasurers {
    const registered = new Set(['r0', 'r1', 'r2', 'r3', 'r4'])
    const calData = genConflictsDataset(PERF_CALIBRATION_TASKS, 5, 20260301)
    const dataSmall = genConflictsDataset(2000, 5, 20260301)
    const dataLarge = genConflictsDataset(20000, 5, 20260301)
    // 预热一轮（热 JIT + 单态化内层路径 + 提前触发数据集构建产生的首轮 GC），计时丢弃
    computeResourceConflicts(dataLarge, registered)
    for (let i = 0; i < PERF_CALIBRATION_BATCH_REPS; i++) computeResourceConflicts(calData, registered)
    const timeIt = (tasks: TG[]): number => {
      const t0 = performance.now()
      computeResourceConflicts(tasks, registered)
      return performance.now() - t0
    }
    const calBatchTime = (): number => {
      const t0 = performance.now()
      for (let r = 0; r < PERF_CALIBRATION_BATCH_REPS; r++) computeResourceConflicts(calData, registered)
      return performance.now() - t0
    }
    return {
      measureCalibration: () => Math.min(calBatchTime(), calBatchTime(), calBatchTime()),
      // min-of-5：取「理想运行时间」估计，滤掉 GC / 调度单次长尾
      measureSmall: () => Math.min(...Array.from({ length: 5 }, () => timeIt(dataSmall))),
      measureLarge: () => Math.min(...Array.from({ length: 5 }, () => timeIt(dataLarge))),
    }
  }

  /**
   * 执行负载自适应性能闸（测量函数可注入用于确定性策略单测；默认走真实计时）。
   * 返回实际生效的阈值与 skip 状态，供调用方与回归测试核验当前分支。
   */
  function runResourcePerfGate(overrides: Partial<PerfGateMeasurers> = {}) {
    // 懒构造默认测量器：三个测量函数全部注入时零真实数据集构建/计时，纯走策略与断言分支
    let defaults: PerfGateMeasurers | null = null
    const getDefaults = (): PerfGateMeasurers => (defaults ??= createDefaultPerfMeasurers())

    const calibrationMs = (overrides.measureCalibration ?? (() => getDefaults().measureCalibration()))()
    const rawFactor = calibrationMs / PERF_CALIBRATION_BASELINE_MS
    // 异常读数（NaN / 0 / 负数 / Infinity）一律回退 factor=1（原阈值 20 / 600ms），绝不因坏读数放大阈值造成假绿
    const factor = Number.isFinite(rawFactor) && rawFactor > 0 ? rawFactor : 1
    const scale = Math.max(1, factor)
    const ratioLimit = PERF_RATIO_BASE_LIMIT * Math.sqrt(scale)
    const disasterLimitMs = PERF_DISASTER_BASE_LIMIT_MS * scale
    const skipRatio = factor >= PERF_RATIO_SKIP_FACTOR
    const skipReason = skipRatio
      ? `负载环境不测性能比（校准慢速因子 ${factor.toFixed(2)}× ≥ ${PERF_RATIO_SKIP_FACTOR}×，仅保留绝对灾难兜底）`
      : ''

    const small = (overrides.measureSmall ?? (() => getDefaults().measureSmall()))()
    const large = (overrides.measureLarge ?? (() => getDefaults().measureLarge()))()
    const ratio = large / Math.max(small, 0.5)

    if (!skipRatio) {
      expect(
        ratio,
        `规模增长比 ${ratio.toFixed(1)}× 应接近线性（O(n²) 回归空载 ~40×；校准慢速因子 ${factor.toFixed(2)}×，自适应上限 ${ratioLimit.toFixed(1)}×）`,
      ).toBeLessThan(ratioLimit)
    }
    // 绝对灾难级兜底：任何负载分支都强制执行（不承担抓 O(n²) 主责——轻中度负载主闸门是上方 ratio）
    expect(
      large,
      `灾难级兜底：两万任务实际耗时 ${large.toFixed(1)}ms 应小于上限 ${disasterLimitMs.toFixed(0)}ms（基线 600ms × 因子倍率 ${scale.toFixed(2)}${skipReason ? `；${skipReason}` : ''}）`,
    ).toBeLessThan(disasterLimitMs)

    return { factor, ratioLimit, disasterLimitMs, skipRatio, skipReason, small, large, ratio }
  }

  it('性能：两万任务稀疏数据耗时防 O(n²) 回归（预热后取 min；校准探针自适应比值闸 + 按因子放宽灾难兜底双保险）', () => {
    runResourcePerfGate()
  }, 30000)

  it('性能闸环境自适应：校准正常走原阈值（25.8× 仍红）、校准极慢走跳过比值 + 按因子放宽灾难兜底（注入测量函数，不实测等待）', () => {
    const baseCal = PERF_CALIBRATION_BASELINE_MS

    // 1) 校准正常 / 轻载（因子 ≤ 1）：严格保持原阈值 20 与 600ms，行为零放宽
    const idle = runResourcePerfGate({
      measureCalibration: () => baseCal * 0.85,
      measureSmall: () => 2.0,
      measureLarge: () => 24.0,
    })
    expect(idle.factor).toBeLessThan(1)
    expect(idle.ratioLimit).toBe(20)
    expect(idle.disasterLimitMs).toBe(600)
    expect(idle.skipRatio).toBe(false)

    // 校准正常时，共享 runner 争抢曾出现的 25.8× 比值仍必须判红（证明轻载没有变摆设）
    expect(() =>
      runResourcePerfGate({
        measureCalibration: () => baseCal,
        measureSmall: () => 2.0,
        measureLarge: () => 51.6,
      }),
    ).toThrow(/规模增长比/)
    // 校准正常时，O(n²) 回归（本机实测 min-of-5 比值 ~40×）仍判红
    expect(() =>
      runResourcePerfGate({
        measureCalibration: () => baseCal * 0.9,
        measureSmall: () => 2.4,
        measureLarge: () => 96,
      }),
    ).toThrow(/规模增长比/)
    // 灾难兜底独立生效：比值正常（16.25× < 20）但两万任务耗时 650ms ≥ 600ms 仍判红
    expect(() =>
      runResourcePerfGate({
        measureCalibration: () => baseCal,
        measureSmall: () => 40,
        measureLarge: () => 650,
      }),
    ).toThrow(/灾难级兜底/)

    // 2) 校准中度慢（因子 = 2）：比值阈值 sqrt 温和放宽，但仍低于 O(n²) 的 ~40× 信号
    const moderate = runResourcePerfGate({
      measureCalibration: () => baseCal * 2,
      measureSmall: () => 2.0,
      measureLarge: () => 51.6, // ratio = 25.8×，在因子 2 下被容忍
    })
    expect(moderate.factor).toBe(2)
    expect(moderate.skipRatio).toBe(false)
    expect(moderate.ratioLimit).toBeCloseTo(20 * Math.SQRT2, 8)
    expect(moderate.disasterLimitMs).toBe(1200)
    expect(moderate.ratioLimit).toBeLessThan(40)
    // 中度争抢下 O(n²) ~40× 仍被比值闸抓红（O(n²) 抓力不因 sqrt 放宽丢失）
    expect(() =>
      runResourcePerfGate({
        measureCalibration: () => baseCal * 2,
        measureSmall: () => 2.4,
        measureLarge: () => 96,
      }),
    ).toThrow(/规模增长比/)

    // 3) 校准极慢（因子 = 12 ≥ 跳过线 5）：跳过比值闸并注明负载原因，灾难兜底按因子放宽且仍强制断言
    const heavy = runResourcePerfGate({
      measureCalibration: () => baseCal * 12,
      measureSmall: () => 1.2,
      measureLarge: () => 180, // ratio = 150×（远大于 sqrt 阈值 ~69，若不 skip 必红，可严格证明走了 skip）
    })
    expect(heavy.factor).toBe(12)
    expect(heavy.skipRatio).toBe(true)
    expect(heavy.skipReason).toContain('负载环境不测性能比')
    expect(heavy.disasterLimitMs).toBe(7200)
    // 比值被跳过，但 180ms 远小于放宽后的 7200ms 灾难上限 → 通过
    expect(heavy.large).toBe(180)
    // 灾难兜底按因子放宽验证：2000ms（超原 600ms 三倍）在因子 12 下仍不触线
    expect(() =>
      runResourcePerfGate({
        measureCalibration: () => baseCal * 12,
        measureSmall: () => 1.2,
        measureLarge: () => 2000,
      }),
    ).not.toThrow()
    // 灾难兜底并未随比值闸一起跳过：达到放宽后上限（7200ms）仍立即判红
    expect(() =>
      runResourcePerfGate({
        measureCalibration: () => baseCal * 12,
        measureSmall: () => 1.2,
        measureLarge: () => 7200,
      }),
    ).toThrow(/灾难级兜底/)

    // 4) 异常校准读数（NaN / 0 / Infinity）不得放大阈值造成假绿：回退健康基线走原阈值
    for (const bad of [Number.NaN, 0, Number.POSITIVE_INFINITY]) {
      const guard = runResourcePerfGate({
        measureCalibration: () => bad,
        measureSmall: () => 2.0,
        measureLarge: () => 24.0,
      })
      expect(guard.ratioLimit).toBe(20)
      expect(guard.disasterLimitMs).toBe(600)
      expect(guard.skipRatio).toBe(false)
    }
  })
})

describe('OASGantt 资源负荷面板（show-resource-load，opt-in）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    getSharedResourcePool().clear()
  })
  afterEach(() => {
    document.body.innerHTML = ''
    getSharedResourcePool().clear()
    vi.restoreAllMocks()
  })

  /** 有资源引用的任务集：alice 一条 5 天任务（03-02..03-06，周一到周五） */
  const LOAD_TASKS = [{ id: 'a', name: '设计', start: '2026-03-02', end: '2026-03-06', resources: ['alice'] }]

  function panelOf(el: OASGantt): HTMLElement {
    return shadowOf(el).querySelector<HTMLElement>('.load-panel')!
  }

  function loadRows(el: OASGantt): HTMLElement[] {
    return [...shadowOf(el).querySelectorAll<HTMLElement>('.load-panel .load-row')]
  }

  it('默认关：面板不渲染（hidden，无行，opt-in 零副作用）', () => {
    const el = mount({ tasks: JSON.stringify(LOAD_TASKS) })
    const panel = panelOf(el)
    expect(panel.hidden).toBe(true)
    expect(loadRows(el).length).toBe(0)
  })

  it('show-resource-load="false" 显式关闭（防宿主布尔绑定意外开启，同 stripe 口径）', () => {
    const el = mount({ tasks: JSON.stringify(LOAD_TASKS), 'show-resource-load': 'false' })
    expect(panelOf(el).hidden).toBe(true)
  })

  it('开启：每资源一行，行名 = 资源 id（pool 关）；桶条只画有覆盖的桶', () => {
    const el = mount({
      'show-resource-load': '',
      tasks: JSON.stringify([
        ...LOAD_TASKS,
        { id: 'b', name: '评审', start: '2026-03-05', end: '2026-03-09', resources: ['bob'] },
      ]),
    })
    const panel = panelOf(el)
    expect(panel.hidden).toBe(false)
    expect(panel.getAttribute('role')).toBe('img')
    const rows = loadRows(el)
    expect(rows.map((r) => r.querySelector<HTMLElement>('.load-name')!.textContent)).toEqual(['alice', 'bob'])
    // alice 覆盖 03-02..03-06（5 天桶），bob 覆盖 03-05..03-09（5 天桶）
    expect(rows[0]!.querySelectorAll('.load-cell').length).toBe(5)
    expect(rows[1]!.querySelectorAll('.load-cell').length).toBe(5)
  })

  it('>100% 超配桶走 .over（danger 通道）；几何高度封顶 100%；不超配资源不打', () => {
    const el = mount({
      'show-resource-load': '',
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-06', resources: ['alice'] },
        { id: 'b', name: 'B', start: '2026-03-05', end: '2026-03-09', resources: ['alice'] },
        { id: 'c', name: 'C', start: '2026-03-02', end: '2026-03-06', resources: ['bob'] },
      ]),
    })
    const rows = loadRows(el)
    const alice = rows.find((r) => r.querySelector('.load-name')!.textContent === 'alice')!
    const bob = rows.find((r) => r.querySelector('.load-name')!.textContent === 'bob')!
    // alice 03-05/03-06 两天被两任务同时覆盖（200%）
    const overs = [...alice.querySelectorAll<HTMLElement>('.load-cell.over')]
    expect(overs.length).toBe(2)
    expect(overs[0]!.style.height).toBe('100%')
    expect(bob.querySelectorAll('.load-cell.over').length).toBe(0)
  })

  it('空态：任务无 resources 引用时面板空态（i18n 文案，不回退 raw key）', () => {
    const el = mount({ 'show-resource-load': '', tasks: JSON.stringify(BASE_TASKS) })
    const panel = panelOf(el)
    expect(panel.hidden).toBe(false)
    expect(panel.querySelector('.load-empty')!.textContent).toBe('暂无资源负荷数据')
    expect(panel.textContent).not.toContain('gantt.resourceLoad')
    expect(loadRows(el).length).toBe(0)
  })

  it('轴同步缩放重算：scale day → week 后桶条按周桶重算（5 日桶 → 1 周桶）', () => {
    const el = mount({ 'show-resource-load': '', tasks: JSON.stringify(LOAD_TASKS) })
    expect(loadRows(el)[0]!.querySelectorAll('.load-cell').length).toBe(5)
    el.setAttribute('scale', 'week')
    expect(loadRows(el)[0]!.querySelectorAll('.load-cell').length).toBe(1)
    // 桶宽随轴参数变化（同一 xOf 映射：周桶宽 > 日桶宽）
    const weekCell = loadRows(el)[0]!.querySelector<HTMLElement>('.load-cell')!
    expect(Number.parseFloat(weekCell.style.width)).toBeGreaterThan(36)
  })

  it('ARIA：面板 role="img" + aria-label 摘要（资源数 · 峰值资源与百分比）；不进 Tab 序', () => {
    const el = mount({ 'show-resource-load': '', tasks: JSON.stringify(LOAD_TASKS) })
    const panel = panelOf(el)
    expect(panel.getAttribute('role')).toBe('img')
    // alice 单任务日桶：峰值 1/1 = 100%
    expect(panel.getAttribute('aria-label')).toBe('资源负荷：1 个资源，峰值最高 alice 100%')
    // 纯可视化摘要：面板自身不进 Tab 序；唯一可聚焦的是溢出滚动区（.load-body，
    // WCAG 2.1.1 scrollable-region-focusable——真实溢出时键盘用户可滚动浏览），无其它聚焦点
    expect(panel.querySelectorAll('button, [tabindex], input, a').length).toBe(1)
    expect(panel.querySelector('.load-body')!.getAttribute('tabindex')).toBe('0')
    expect(panel.hasAttribute('tabindex')).toBe(false)
  })

  it('pool 开：行名取池名称；pool 关：行名取 id（对照）', () => {
    getSharedResourcePool().register([{ id: 'alice', name: '张三', costRate: 120 }])
    const on = mount({ pool: '', 'show-resource-load': '', tasks: JSON.stringify(LOAD_TASKS) })
    expect(loadRows(on)[0]!.querySelector('.load-name')!.textContent).toBe('张三')
    const off = mount({ 'show-resource-load': '', tasks: JSON.stringify(LOAD_TASKS) })
    expect(loadRows(off)[0]!.querySelector('.load-name')!.textContent).toBe('alice')
  })

  it('windowed：切片上跳过负荷渲染（面板 hidden）+ devWarn 一次', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const el = mount({
      'show-resource-load': '',
      windowed: '',
      total: '1',
      'window-start': '0',
      'range-start': '2026-03-01',
      'range-end': '2026-03-31',
      tasks: JSON.stringify(LOAD_TASKS),
    })
    expect(panelOf(el).hidden).toBe(true)
    expect(warn.mock.calls.some((args) => String(args[0]).includes('资源负荷需要全量数据'))).toBe(true)
    // 再次 update 不重复告警（实例级一次）
    el.setAttribute('tasks', el.getAttribute('tasks')!)
    expect(warn.mock.calls.filter((args) => String(args[0]).includes('资源负荷需要全量数据')).length).toBe(1)
  })

  it('样式纪律：负荷桶条颜色全走 token（primary 族底色 + danger 超配通道 + 行高/行名 token 开口）', () => {
    const el = mount({ 'show-resource-load': '', tasks: JSON.stringify(LOAD_TASKS) })
    const css = readShadowStyleText(shadowOf(el))
    expect(css).toMatch(/\.load-cell \{[^}]*--oas-gantt-load-bg/)
    expect(css).toMatch(/\.load-cell \{[^}]*--oas-color-primary/)
    expect(css).toMatch(/\.load-cell\.over \{[^}]*--oas-gantt-load-over-bg/)
    expect(css).toMatch(/\.load-cell\.over \{[^}]*--oas-color-danger/)
    expect(css).toMatch(/\.load-row \{[^}]*--oas-gantt-load-row-height/)
    expect(css).toMatch(/\.load-row \.load-name \{[^}]*--oas-gantt-list-width/)
  })

  /** N 个资源各带一条 5 天任务（03-02..03-06，日桶 → 每行 5 个桶条） */
  function loadTasks(n: number): string {
    return JSON.stringify(
      Array.from({ length: n }, (_, i) => ({
        id: `t${i}`,
        name: `T${i}`,
        start: '2026-03-02',
        end: '2026-03-06',
        resources: [`r${i}`],
      })),
    )
  }

  /** 直接调私有对齐方法（照 onScroll 的调用点：scroll 事件里同步执行，不跑 rAF） */
  function syncOffset(el: OASGantt): void {
    ;(el as unknown as { syncHeaderOffset: () => void }).syncHeaderOffset.call(el)
  }

  it('负荷桶层对齐零 forced reflow：getBoundingClientRect 次数为常量，不随资源行数增长', () => {
    // 回归：旧实现循环内「逐行读 rect ×2 → 写 transform」，写脏 layout 后下一行读强制同步布局，
    // 每次 scroll（onScroll 同步执行）都是 O(资源行数) forced reflow。
    const countPerSync = (n: number): number => {
      const el = mount({ 'show-resource-load': '', tasks: loadTasks(n) })
      expect(loadRows(el).length, `${n} 个资源应渲染 ${n} 行`).toBe(n)
      const spy = vi.spyOn(Element.prototype, 'getBoundingClientRect')
      try {
        syncOffset(el)
        const first = spy.mock.calls.length
        spy.mockClear()
        // 第二次调用：transform 已是同值（组件里滚动路径即反复调用同一方法）
        syncOffset(el)
        const second = spy.mock.calls.length
        expect(second, '连续两次同步的读次数应一致').toBe(first)
        return second
      } finally {
        spy.mockRestore()
      }
    }
    const small = countPerSync(2)
    const large = countPerSync(40)
    expect(large, '40 行与 2 行的读次数必须相同（常量）').toBe(small)
    // 常量上界：内容层 1 + 表头 1 + 一个参照 track 1（旧实现为 2 + 2×行数，40 行 = 82）
    expect(large).toBeLessThanOrEqual(3)
  })

  it('负荷桶层对齐行为不变：所有行共用同一 dx（参照 rect 差），表头同源平移', () => {
    const el = mount({ 'show-resource-load': '', tasks: loadTasks(3) })
    const rect = (left: number) =>
      ({
        left,
        right: left + 4000,
        top: 0,
        bottom: 200,
        width: 4000,
        height: 200,
        x: left,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect
    shadowOf(el).querySelector<HTMLElement>('.inner')!.getBoundingClientRect = () => rect(100)
    shadowOf(el).querySelector<HTMLElement>('.thead')!.getBoundingClientRect = () => rect(60)
    // 参照 track 左缘 130 → dxTrack = 100 - 130 = -30（内容层在 track 左侧 30px）
    shadowOf(el).querySelector<HTMLElement>('.load-track')!.getBoundingClientRect = () => rect(130)
    syncOffset(el)
    const inners = [...shadowOf(el).querySelectorAll<HTMLElement>('.load-panel .load-inner')]
    expect(inners.length).toBe(3)
    for (const inner of inners) expect(inner.style.transform).toBe('translateX(-30px)')
    // 表头仍走内容层与表头的 rect 差（100 - 60 = 40），与负荷段互不干扰
    const head = shadowOf(el).querySelector<HTMLElement>('.head-major')!
    expect(head.style.transform).toBe('translateX(40px)')
  })

  it('行数超上限不截断数据：DOM 仍全量渲染，纵向滚动由 .load-body 承载（max-height token 开口）', () => {
    const n = 40
    const el = mount({ 'show-resource-load': '', tasks: loadTasks(n) })
    const panel = panelOf(el)
    const body = panel.querySelector<HTMLElement>('.load-body')!
    expect(body.parentElement, '负荷行必须包在 .load-body 滚动容器里').toBe(panel)
    // 全量 DOM：40 行全在滚动容器内 × 每行 5 个日桶桶条，一行不少（滚动只裁剪视口，不是丢数据）
    expect(body.querySelectorAll('.load-row').length).toBe(n)
    expect(body.querySelectorAll('.load-cell').length).toBe(n * 5)
    expect(loadRows(el)[n - 1]!.querySelector('.load-name')!.textContent).toBe(`r${n - 1}`)
    const css = readShadowStyleText(shadowOf(el))
    expect(css, '高度上限走 token 开口（缺省 240px）').toMatch(
      /\.load-body \{[^}]*max-height: var\(--oas-gantt-load-max-height, 240px\)/,
    )
    expect(css, '超限靠纵向滚动').toMatch(/\.load-body \{[^}]*overflow-y: auto/)
  })
})

describe('OASGantt 资源池实例隔离（resourcePool property，默认共享单例）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    getSharedResourcePool().clear()
  })
  afterEach(() => {
    document.body.innerHTML = ''
    getSharedResourcePool().clear()
    vi.restoreAllMocks()
  })

  /** 共享池登记 alice（供「自定义池同 id 覆盖显示」与「恢复共享」断言区分） */
  function registerShared(): void {
    getSharedResourcePool().register([{ id: 'alice', name: '共享张三', costRate: 120 }])
  }

  /** 独立实例池：同 id alice 但名字/费率不同 + 独有 solo（冲突检测走实例池的探针资源） */
  function makePool(): ResourcePool {
    const pool = createResourcePool()
    pool.register([
      { id: 'alice', name: '实例李四', costRate: 88 },
      { id: 'solo', name: '实例独占' },
    ])
    return pool
  }

  const POOL_TASKS = [
    { id: 'a', name: '设计', start: '2026-03-02', end: '2026-03-06', resources: ['alice'] },
    { id: 'b', name: '评审', start: '2026-03-05', end: '2026-03-09', resources: ['solo'] },
    { id: 'c', name: '复核', start: '2026-03-06', end: '2026-03-08', resources: ['solo'] },
  ]

  function tooltipText(el: OASGantt, id: string): string {
    barOf(el, id).dispatchEvent(new Event('mouseenter'))
    const tip = shadowOf(el).querySelector<HTMLElement>('.tooltip')!
    return tip.hidden ? '' : (tip.textContent ?? '')
  }

  it('默认零变化：不设 resourcePool 时共享池生效，getter 读回为当前生效池', () => {
    registerShared()
    const el = mount({ pool: '', tasks: JSON.stringify(POOL_TASKS) })
    expect(el.resourcePool.get('alice')?.name).toBe('共享张三')
    expect(el.resourcePool.version).toBe(getSharedResourcePool().version)
    // tooltip 走共享池名
    expect(tooltipText(el, 'a')).toContain('共享张三')
    // solo 未登记 → b/c 无冲突
    expect(barOf(el, 'b').classList.contains('conflict')).toBe(false)
  })

  it('传实例池：tooltip / 冲突检测 / 负荷面板全部改取实例池数据（同 id 覆盖生效）', () => {
    registerShared()
    const pool = makePool()
    const el = mount({ pool: '', 'show-resource-load': '', tasks: JSON.stringify(POOL_TASKS) })
    el.resourcePool = pool
    // tooltip：同 id alice 显示实例池名（共享名不可见）+ 实例费率
    const tip = tooltipText(el, 'a')
    expect(tip).toContain('实例李四')
    expect(tip).toContain('88/h')
    expect(tip).not.toContain('共享张三')
    // 冲突检测：solo 在实例池登记 → b/c 交叠冲突（共享池未登记 solo 时不会产出）
    expect(barOf(el, 'b').classList.contains('conflict')).toBe(true)
    expect(barOf(el, 'c').classList.contains('conflict')).toBe(true)
    // 负荷面板：行名取实例池（alice=实例李四；共享张三不可见）
    const names = [...shadowOf(el).querySelectorAll<HTMLElement>('.load-panel .load-name')].map((n) => n.textContent)
    expect(names).toContain('实例李四')
    expect(names.join('|')).not.toContain('共享张三')
  })

  it('写实例池后立即重算（不经手动 update）：冲突/负荷同步刷新', () => {
    registerShared()
    const el = mount({ pool: '', 'show-resource-load': '', tasks: JSON.stringify(POOL_TASKS) })
    // 写入前：solo 未登记（共享池）→ 无冲突
    expect(barOf(el, 'b').classList.contains('conflict')).toBe(false)
    // 写入实例池（solo 已登记）→ 不调任何 update，冲突/负荷立即按实例池重算
    el.resourcePool = makePool()
    expect(barOf(el, 'b').classList.contains('conflict')).toBe(true)
    expect(barOf(el, 'c').classList.contains('conflict')).toBe(true)
    const names = [...shadowOf(el).querySelectorAll<HTMLElement>('.load-panel .load-name')].map((n) => n.textContent)
    expect(names).toContain('实例李四')
  })

  it('写 null / 非实例值恢复共享单例；getter 读回实例引用', () => {
    registerShared()
    const el = mount({ pool: '', tasks: JSON.stringify(POOL_TASKS) })
    const pool = makePool()
    el.resourcePool = pool
    expect(el.resourcePool).toBe(pool) // 读回 = 注入实例（引用相等）
    expect(tooltipText(el, 'a')).toContain('实例李四')
    // null 恢复共享
    el.resourcePool = null
    expect(el.resourcePool.get('alice')?.name).toBe('共享张三')
    expect(el.resourcePool.get('solo')).toBeUndefined()
    expect(tooltipText(el, 'a')).toContain('共享张三')
    // 非实例值（宿主误传字符串/布尔）容错 = 恢复共享，不抛异常
    ;(el as unknown as { resourcePool: unknown }).resourcePool = 'oops'
    expect(el.resourcePool.get('alice')?.name).toBe('共享张三')
    ;(el as unknown as { resourcePool: unknown }).resourcePool = true
    expect(el.resourcePool.get('alice')?.name).toBe('共享张三')
  })

  it('实例池隔离：实例池登记不泄漏进共享池；换实例池即时切换数据源', () => {
    const el = mount({ pool: '', tasks: JSON.stringify(POOL_TASKS) })
    const poolA = createResourcePool()
    poolA.register([{ id: 'alice', name: '甲池' }])
    el.resourcePool = poolA
    expect(tooltipText(el, 'a')).toContain('甲池')
    // 实例池写入不进共享池
    expect(getSharedResourcePool().get('alice')).toBeUndefined()
    // 换另一个实例池：数据源即时切换
    const poolB = createResourcePool()
    poolB.register([{ id: 'alice', name: '乙池' }])
    el.resourcePool = poolB
    expect(tooltipText(el, 'a')).toContain('乙池')
    expect(el.resourcePool).toBe(poolB)
  })

  it('换 version 相同的独立池：负荷面板不命中旧池缓存，行数据刷新到新池', () => {
    const el = mount({ pool: '', 'show-resource-load': '', tasks: JSON.stringify(POOL_TASKS) })
    const poolA = createResourcePool()
    poolA.register([{ id: 'alice', name: '甲池' }])
    el.resourcePool = poolA
    const loadNames = () =>
      [...shadowOf(el).querySelectorAll<HTMLElement>('.load-panel .load-name')].map((n) => n.textContent ?? '')
    expect(loadNames().join('|')).toContain('甲池')
    // 两个独立池各只登记一次 → version 相同（均为 1）：负荷面板的签名缓存若不含池身份，
    // 换池后签名不变会命中旧池缓存 → 行名滞留旧池；换池必须使负荷缓存失效并按新池重算
    const poolB = createResourcePool()
    poolB.register([{ id: 'alice', name: '乙池' }])
    expect(poolB.version).toBe(poolA.version)
    el.resourcePool = poolB
    const names = loadNames()
    expect(names.join('|')).toContain('乙池')
    expect(names.join('|')).not.toContain('甲池')
  })
})

describe('OASGantt levelConflicts（超配避让）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    getSharedResourcePool().clear()
  })
  afterEach(() => {
    document.body.innerHTML = ''
    getSharedResourcePool().clear()
    vi.restoreAllMocks()
  })

  const LEVEL_TASKS = [
    { id: 't1', name: 'T1', start: '2026-03-02', end: '2026-03-05', resources: ['alice'] },
    { id: 't2', name: 'T2', start: '2026-03-04', end: '2026-03-07', resources: ['alice'] },
  ]

  /** 挂载前挂监听（首帧事件在 connectedCallback 同步派发，事后挂监听会漏） */
  function mountRecording(attrs: Record<string, string>): {
    el: OASGantt
    level: GanttLevelDetail[]
    tasksChange: GanttTasksChangeDetail[]
  } {
    const el = new OASGantt()
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    const level: GanttLevelDetail[] = []
    const tasksChange: GanttTasksChangeDetail[] = []
    el.addEventListener('oas-level', (e) => level.push((e as CustomEvent<GanttLevelDetail>).detail))
    el.addEventListener('oas-tasks-change', (e) => tasksChange.push((e as CustomEvent<GanttTasksChangeDetail>).detail))
    document.body.appendChild(el)
    return { el, level, tasksChange }
  }

  it('守卫：pool 关 → devWarn + 空结果 + 零事件零写入零 history', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { el, level, tasksChange } = mountRecording({
      history: '',
      tasks: JSON.stringify(LEVEL_TASKS),
    })
    const before = JSON.stringify(el.tasks)
    const r = el.levelConflicts()
    expect(r).toEqual({ moved: [], unresolved: [], truncated: false, skipped: [] })
    expect(level.length).toBe(0)
    expect(tasksChange.length).toBe(0)
    expect(JSON.stringify(el.tasks)).toBe(before)
    expect(el.canUndo).toBe(false)
    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0]?.[0])).toContain('levelConflicts')
  })

  it('守卫：windowed → devWarn + 空结果（切片上避让会得到错误结果）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    getSharedResourcePool().register([{ id: 'alice', name: '张三' }])
    const { el, level } = mountRecording({
      pool: '',
      windowed: '',
      total: '5',
      tasks: JSON.stringify(LEVEL_TASKS),
    })
    const r = el.levelConflicts()
    expect(r.moved).toEqual([])
    expect(level.length).toBe(0)
    expect(
      warn.mock.calls.some((c) => String(c[0]).includes('超配避让')),
      '含避让专属告警',
    ).toBe(true)
  })

  it('守卫：readonly 与 dates-readonly → devWarn + 空结果（只读态禁止改排期）', () => {
    for (const attr of ['readonly', 'dates-readonly']) {
      document.body.innerHTML = ''
      getSharedResourcePool().clear()
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      getSharedResourcePool().register([{ id: 'alice', name: '张三' }])
      const { el, level, tasksChange } = mountRecording({ pool: '', [attr]: '', tasks: JSON.stringify(LEVEL_TASKS) })
      const r = el.levelConflicts()
      expect(r.moved, attr).toEqual([])
      expect(level.length, attr).toBe(0)
      expect(tasksChange.length, attr).toBe(0)
      expect(warn).toHaveBeenCalledTimes(1)
      expect(String(warn.mock.calls[0]?.[0])).toContain('只读')
      warn.mockRestore()
    }
  })

  it('无冲突：空结果且零事件零写入零 history（幂等通道）', () => {
    getSharedResourcePool().register([{ id: 'alice', name: '张三' }])
    const { el, level, tasksChange } = mountRecording({
      pool: '',
      history: '',
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-03', resources: ['alice'] },
        { id: 'b', name: 'B', start: '2026-03-04', end: '2026-03-06', resources: ['alice'] },
      ]),
    })
    const before = JSON.stringify(el.tasks)
    const r = el.levelConflicts()
    expect(r.moved).toEqual([])
    expect(r.truncated).toBe(false)
    expect(level.length).toBe(0)
    expect(tasksChange.length).toBe(0)
    expect(JSON.stringify(el.tasks)).toBe(before)
    expect(el.canUndo).toBe(false)
  })

  it('事件序：oas-level（detail 带 moved/unresolved/truncated）→ oas-tasks-change（一次提交一次事件）', () => {
    getSharedResourcePool().register([{ id: 'alice', name: '张三' }])
    const el = new OASGantt()
    for (const [k, v] of Object.entries({ pool: '', history: '', tasks: JSON.stringify(LEVEL_TASKS) }))
      el.setAttribute(k, v)
    const order: string[] = []
    let levelDetail: GanttLevelDetail | null = null
    let tasksChangeCount = 0
    el.addEventListener('oas-level', ((e: CustomEvent<GanttLevelDetail>) => {
      order.push('level')
      levelDetail = e.detail
    }) as EventListener)
    el.addEventListener('oas-tasks-change', () => {
      order.push('tasks-change')
      tasksChangeCount++
    })
    document.body.appendChild(el)
    order.length = 0 // 吸收首帧事件（挂载不触发 level/tasks-change；防御性清零）
    const r = el.levelConflicts()
    expect(r.moved).toEqual([{ id: 't2', start: '2026-03-06', end: '2026-03-09' }])
    expect(order).toEqual(['level', 'tasks-change'])
    expect(tasksChangeCount).toBe(1)
    const detail = levelDetail as GanttLevelDetail | null
    expect(detail === null, 'oas-level 应携带 detail').toBe(false)
    expect(detail!.moved).toEqual(r.moved)
    expect(detail!.unresolved).toEqual([])
    expect(detail!.truncated).toBe(false)
    // 数据已应用（宿主无需写回）
    expect(el.tasks.find((t) => t.id === 't2')!.start).toBe('2026-03-06')
  })

  it('一次事务：多条移动一次 tasks-change + 一条 undo（undo 还原原日期）', () => {
    getSharedResourcePool().register([{ id: 'alice', name: '张三' }])
    const { el, tasksChange } = mountRecording({
      pool: '',
      history: '',
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-08', resources: ['alice'] },
        { id: 'b', name: 'B', start: '2026-03-04', end: '2026-03-09', resources: ['alice'] },
        { id: 'c', name: 'C', start: '2026-03-05', end: '2026-03-07', resources: ['alice'] },
      ]),
    })
    const before = JSON.stringify(el.tasks)
    const r = el.levelConflicts()
    expect(r.moved.length).toBeGreaterThanOrEqual(2)
    expect(tasksChange.length, '一次提交一条 tasks-change').toBe(1)
    expect(el.canUndo).toBe(true)
    expect(el.undo()).toBe(true)
    expect(JSON.stringify(el.tasks), 'undo 还原避让前数据').toBe(before)
    expect(el.canUndo).toBe(false)
  })

  it('maxIter 透传：截断时 truncated 与 unresolved 如实返回（移动已应用的部分保留）', () => {
    getSharedResourcePool().register([{ id: 'alice', name: '张三' }])
    const { el } = mountRecording({
      pool: '',
      tasks: JSON.stringify([
        { id: 't1', name: 'T1', start: '2026-03-02', end: '2026-03-05', resources: ['alice'] },
        { id: 't2', name: 'T2', start: '2026-03-02', end: '2026-03-05', resources: ['alice'] },
      ]),
    })
    const r = el.levelConflicts({ maxIter: 1 })
    expect(r.truncated).toBe(true)
    expect(r.unresolved).toEqual([{ taskA: 't1', taskB: 't2', resourceId: 'alice' }])
    expect(r.moved).toEqual([{ id: 't2', start: '2026-03-03', end: '2026-03-06' }])
  })

  it('躲避后 .conflict 缩小：避让前条/行名带标记，避让后重算归零', () => {
    getSharedResourcePool().register([{ id: 'alice', name: '张三' }])
    const { el } = mountRecording({
      pool: '',
      'range-start': '2026-03-01',
      'range-end': '2026-03-31',
      tasks: JSON.stringify(LEVEL_TASKS),
    })
    const conflictsOf = () => el.shadowRoot!.querySelectorAll('.conflict').length
    expect(conflictsOf(), '避让前 t1/t2 均带 .conflict').toBeGreaterThanOrEqual(1)
    const r = el.levelConflicts()
    expect(r.moved.length).toBe(1)
    expect(conflictsOf(), '避让后冲突标记清零').toBe(0)
    // 幂等：再调一次零移动零事件
    let levelCount = 0
    el.addEventListener('oas-level', () => levelCount++)
    const r2 = el.levelConflicts()
    expect(r2.moved).toEqual([])
    expect(levelCount).toBe(0)
  })

  it('reassign 模式：日期不动改派资源（moved 带 resources）→ updateTasks 一次提交写回', () => {
    getSharedResourcePool().register([
      { id: 'alice', name: '张三' },
      { id: 'bob', name: '李四' },
    ])
    const { el, level, tasksChange } = mountRecording({
      pool: '',
      history: '',
      tasks: JSON.stringify(LEVEL_TASKS),
    })
    const before = JSON.stringify(el.tasks)
    const r = el.levelConflicts({ mode: 'reassign' })
    // 日期保持原值，resources 改派给 bob（池内唯一空闲目标）
    expect(r.moved).toEqual([{ id: 't2', start: '2026-03-04', end: '2026-03-07', resources: ['bob'] }])
    expect(r.unresolved).toEqual([])
    // 一次提交一次事件（改派 = 一条 undo 事务）
    expect(tasksChange.length).toBe(1)
    const detail = level[0]!
    expect(detail.moved).toEqual(r.moved)
    // 数据已应用：t2 资源变为 bob、日期不变；t1 原样
    const after = el.tasks
    expect(after.find((t) => t.id === 't2')!.resources).toEqual(['bob'])
    expect(after.find((t) => t.id === 't2')!.start).toBe('2026-03-04')
    expect(after.find((t) => t.id === 't2')!.end).toBe('2026-03-07')
    expect(after.find((t) => t.id === 't1')!.resources).toEqual(['alice'])
    // 撤销：一条 undo 完整还原改派前数据（日期 + 资源一起回滚）
    expect(el.canUndo).toBe(true)
    expect(el.undo()).toBe(true)
    expect(JSON.stringify(el.tasks)).toBe(before)
  })

  it('reassign 无目标：单资源池该对 unresolved 如实回报 + 零写入零事件零 history', () => {
    getSharedResourcePool().register([{ id: 'alice', name: '张三' }])
    const { el, level, tasksChange } = mountRecording({
      pool: '',
      history: '',
      tasks: JSON.stringify(LEVEL_TASKS),
    })
    const before = JSON.stringify(el.tasks)
    const r = el.levelConflicts({ mode: 'reassign' })
    expect(r.moved).toEqual([])
    expect(r.unresolved).toEqual([{ taskA: 't1', taskB: 't2', resourceId: 'alice' }])
    expect(r.truncated).toBe(false)
    expect(level.length).toBe(0)
    expect(tasksChange.length).toBe(0)
    expect(JSON.stringify(el.tasks)).toBe(before)
    expect(el.canUndo).toBe(false)
  })

  it('mode 非法值：devWarn 一次 + 按缺省 shift 处理（moved 不带 resources、日期平移）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    getSharedResourcePool().register([{ id: 'alice', name: '张三' }])
    const { el } = mountRecording({ pool: '', tasks: JSON.stringify(LEVEL_TASKS) })
    const r = el.levelConflicts({ mode: 'bogus' as unknown as GanttLevelOptions['mode'] })
    expect(r.moved, '回落 shift：日期平移、无 resources 键').toEqual([
      { id: 't2', start: '2026-03-06', end: '2026-03-09' },
    ])
    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0]?.[0])).toContain('mode')
    // 去重：同实例二次非法 mode 不再告警
    el.setAttribute('tasks', JSON.stringify(LEVEL_TASKS))
    el.levelConflicts({ mode: 'bogus' as unknown as GanttLevelOptions['mode'] })
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it('缺省与显式 shift 不变：moved 不携带 resources 键（回归既有契约）', () => {
    getSharedResourcePool().register([{ id: 'alice', name: '张三' }])
    const { el } = mountRecording({ pool: '', tasks: JSON.stringify(LEVEL_TASKS) })
    const r = el.levelConflicts()
    expect(r.moved).toEqual([{ id: 't2', start: '2026-03-06', end: '2026-03-09' }])
    for (const m of r.moved) expect('resources' in m).toBe(false)
    const r2 = el.levelConflicts({ mode: 'shift' })
    expect(r2.moved).toEqual([])
  })
})

describe('OASGantt levelConflicts × 资源日历（resources 属性进避让，权威口径回归）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    getSharedResourcePool().clear()
  })
  afterEach(() => {
    document.body.innerHTML = ''
    getSharedResourcePool().clear()
    vi.restoreAllMocks()
  })

  const LEVEL_TASKS = [
    { id: 't1', name: 'T1', start: '2026-03-02', end: '2026-03-05', resources: ['ra'] },
    { id: 't2', name: 'T2', start: '2026-03-04', end: '2026-03-07', resources: ['ra'] },
  ]

  /** 挂载前挂监听（与 levelConflicts describe 同款辅助） */
  function mountRecording(attrs: Record<string, string>): { el: OASGantt } {
    const el = new OASGantt()
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    document.body.appendChild(el)
    return { el }
  }

  it('权威口径：吸附日历 = 任务日历 ∩ 资源日历（workdays 交集）——资源假期改写吸附落点', () => {
    // t2 平移收敛落点为 03-06；ra 假期 03-06 → 吸附逐日前进到 03-07
    getSharedResourcePool().register([{ id: 'ra', name: 'A' }])
    const { el } = mountRecording({
      pool: '',
      tasks: JSON.stringify(LEVEL_TASKS),
      resources: JSON.stringify([{ id: 'ra', holidays: ['2026-03-06'] }]),
    })
    const r = el.levelConflicts()
    expect(r.unresolved).toEqual([])
    expect(r.moved).toEqual([{ id: 't2', start: '2026-03-07', end: '2026-03-10' }])
    expect(el.tasks.find((t) => t.id === 't2')!.start).toBe('2026-03-07')
  })

  it('资源 workdays 空数组 → 任务锁定永不让位（对齐「日历 days 空集」语义）', () => {
    getSharedResourcePool().register([{ id: 'ra', name: 'A' }])
    const { el } = mountRecording({
      pool: '',
      tasks: JSON.stringify(LEVEL_TASKS),
      resources: JSON.stringify([{ id: 'ra', workdays: [] }]),
    })
    const before = JSON.stringify(el.tasks)
    // 两条任务都引用 ra（workdays 空）→ 双侧 pinned → 该对放弃，unresolved 如实回报
    const r = el.levelConflicts()
    expect(r.moved).toEqual([])
    expect(r.unresolved).toEqual([{ taskA: 't1', taskB: 't2', resourceId: 'ra' }])
    expect(r.truncated).toBe(false)
    expect(JSON.stringify(el.tasks)).toBe(before)
  })

  it('多资源任务：仅一条引用空集资源 → 该侧 pinned，另一侧让位', () => {
    // t1 引用 [ra, rb]（rb workdays 空 → t1 日历空集 pinned）；t2 只引用 ra（可动）→ t2 让位
    getSharedResourcePool().register([
      { id: 'ra', name: 'A' },
      { id: 'rb', name: 'B' },
    ])
    const { el } = mountRecording({
      pool: '',
      tasks: JSON.stringify([
        { id: 't1', name: 'T1', start: '2026-03-02', end: '2026-03-05', resources: ['ra', 'rb'] },
        { id: 't2', name: 'T2', start: '2026-03-04', end: '2026-03-07', resources: ['ra'] },
      ]),
      resources: JSON.stringify([{ id: 'rb', workdays: [] }]),
    })
    const r = el.levelConflicts()
    expect(r.moved).toEqual([{ id: 't2', start: '2026-03-06', end: '2026-03-09' }])
    expect(r.unresolved).toEqual([])
    expect(el.tasks.find((t) => t.id === 't1')!.start).toBe('2026-03-02')
  })

  it('全局 workdays ∩ 资源 workdays 交集为空 → pinned（交集语义，非并集）', () => {
    // 全局 [1..5]（一~五）∩ ra [6]（周六）= 空集 → 双侧 pinned → unresolved
    getSharedResourcePool().register([{ id: 'ra', name: 'A' }])
    const { el } = mountRecording({
      pool: '',
      workdays: JSON.stringify([1, 2, 3, 4, 5]),
      tasks: JSON.stringify(LEVEL_TASKS),
      resources: JSON.stringify([{ id: 'ra', workdays: [6] }]),
    })
    const r = el.levelConflicts()
    expect(r.moved).toEqual([])
    expect(r.unresolved).toEqual([{ taskA: 't1', taskB: 't2', resourceId: 'ra' }])
  })

  it('shifts: [] 资源 → 任务日历空集锁定（与「日历 days 空集」同语义）', () => {
    getSharedResourcePool().register([{ id: 'ra', name: 'A' }])
    const { el } = mountRecording({
      pool: '',
      tasks: JSON.stringify(LEVEL_TASKS),
      resources: JSON.stringify([{ id: 'ra', shifts: [] }]),
    })
    const r = el.levelConflicts()
    expect(r.moved).toEqual([])
    expect(r.unresolved).toEqual([{ taskA: 't1', taskB: 't2', resourceId: 'ra' }])
  })

  it('资源假期 + workdays 组合：吸附同时跳过非工作日与假期', () => {
    // ra workdays [6,0,1,2,3,4,5] 不设限；假期 03-06/03-07 → t2 落点 03-06 起连跳两天到 03-08
    getSharedResourcePool().register([{ id: 'ra', name: 'A' }])
    const { el } = mountRecording({
      pool: '',
      tasks: JSON.stringify(LEVEL_TASKS),
      resources: JSON.stringify([{ id: 'ra', holidays: ['2026-03-06', '2026-03-07'] }]),
    })
    const r = el.levelConflicts()
    expect(r.moved).toEqual([{ id: 't2', start: '2026-03-08', end: '2026-03-11' }])
  })
})
