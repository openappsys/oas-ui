import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { OASGantt } from './index.js'
import { parseTaskDate } from './gantt-utils.js'
import { toISODate } from '../../form/calendar/date-grid.js'
import type { GanttTask, GanttReparentDetail } from './index.js'
import type { GanttTaskAddDetail } from './oas-gantt.js'
import {
  mount,
  shadowOf,
  barOf,
  nameRows,
  dragSeq,
  todayIso,
  stubProp,
  taskOf,
  stubRect,
  pointerAt,
  marqueeGesture,
  DAY_MS,
} from './gantt-test-utils.js'

describe('OASGantt 创作：addTask', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('缺省新增：name 走 gantt.newTask、start=今天、end=start（1 天含端）、追加根级末尾、派发 oas-task-add', () => {
    const el = mount({ tasks: JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-03' }]) })
    const added: GanttTaskAddDetail[] = []
    el.addEventListener('oas-task-add', ((e: CustomEvent<GanttTaskAddDetail>) => {
      added.push(e.detail)
    }) as EventListener)
    const id = el.addTask()
    expect(id).not.toBe('')
    const tasks = el.tasks
    expect(tasks).toHaveLength(2)
    expect(tasks[tasks.length - 1]!.id).toBe(id)
    const t = tasks.find((x) => x.id === id)!
    expect(t.name, '默认 zh-CN 文案').toBe('新任务')
    expect(t.start).toBe(todayIso())
    expect(t.end).toBe(todayIso())
    expect(added).toHaveLength(1)
    expect(added[0]!.id).toBe(id)
    expect(added[0]!.task.name).toBe('新任务')
  })

  it('指定 id 生效；id 冲突时自动避让', () => {
    const el = mount({ tasks: JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02' }]) })
    const explicit = el.addTask({ id: 'custom', name: 'E', start: '2026-03-04' })
    expect(explicit).toBe('custom')
    const clone = el.addTask({ id: 'a', name: 'Dup', start: '2026-03-04' })
    expect(clone).not.toBe('a')
    expect(el.tasks.filter((t) => t.id === 'a')).toHaveLength(1)
  })

  it('parent 指定挂到该父级子级；parent 不存在按根处理', () => {
    const el = mount({
      tasks: JSON.stringify([
        {
          id: 'p',
          name: 'P',
          start: '2026-03-02',
          end: '2026-03-06',
          children: [{ id: 'c', name: 'C', start: '2026-03-02', end: '2026-03-03' }],
        },
      ]),
    })
    const child = el.addTask({ name: 'N', start: '2026-03-04', end: '2026-03-05' }, { parent: 'p' })
    expect(el.tasks.find((t) => t.id === child)!.parent).toBe('p')
    const orphan = el.addTask({ name: 'O', start: '2026-03-04' }, { parent: 'ghost' })
    expect(el.tasks.find((t) => t.id === orphan)!.parent).toBeUndefined()
  })

  it('opts.before / opts.after 定位插入点', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-03' },
        { id: 'x', name: 'X', start: '2026-03-09', end: '2026-03-10' },
      ]),
    })
    const before = el.addTask({ name: 'B', start: '2026-03-04' }, { before: 'x' })
    expect(el.tasks.map((t) => t.id).indexOf(before)).toBe(el.tasks.map((t) => t.id).indexOf('x') - 1)
    const after = el.addTask({ name: 'AF', start: '2026-03-04' }, { after: 'x' })
    expect(el.tasks.map((t) => t.id).indexOf(after)).toBe(el.tasks.map((t) => t.id).indexOf('x') + 1)
  })

  it('type=milestone 不补 end（单点，无 end）', () => {
    const el = mount({ tasks: '[]' })
    const id = el.addTask({ type: 'milestone' })
    expect(el.tasks.find((t) => t.id === id)!.end).toBeUndefined()
  })

  it('非法输入（start 非法）返回空串且零改动/零事件', () => {
    const el = mount({ tasks: JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02' }]) })
    let events = 0
    el.addEventListener('oas-task-add', () => events++)
    el.addEventListener('oas-tasks-change', () => events++)
    const before = JSON.stringify(el.tasks)
    expect(el.addTask({ name: 'N', start: 'nope' })).toBe('')
    expect(JSON.stringify(el.tasks)).toBe(before)
    expect(events).toBe(0)
  })

  it('受控 expanded 未展开 parent 时，新增子级自动展开 parent 并回写属性', () => {
    const el = mount({
      tasks: JSON.stringify([
        {
          id: 'p',
          name: 'P',
          start: '2026-03-02',
          end: '2026-03-06',
          children: [{ id: 'c', name: 'C', start: '2026-03-02' }],
        },
      ]),
      expanded: '[]',
    })
    const id = el.addTask({ start: '2026-03-04' }, { parent: 'p' })
    expect(id).not.toBe('')
    expect(JSON.parse(el.getAttribute('expanded')!)).toContain('p')
    expect(nameRows(el).some((n) => n.dataset.key === id)).toBe(true)
  })
})

describe('OASGantt 创作：moveTask', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  const TREE = JSON.stringify([
    {
      id: 'p',
      name: 'P',
      start: '2026-03-02',
      end: '2026-03-06',
      children: [{ id: 'c', name: 'C', start: '2026-03-02', end: '2026-03-03' }],
    },
    { id: 'x', name: 'X', start: '2026-03-09', end: '2026-03-10' },
  ])

  it('改 parent 并派发 oas-reparent（含移动后同级序号）', () => {
    const el = mount({ tasks: TREE })
    const rep: GanttReparentDetail[] = []
    el.addEventListener('oas-reparent', ((e: CustomEvent<GanttReparentDetail>) => {
      rep.push(e.detail)
    }) as EventListener)
    expect(el.moveTask('x', { parent: 'p' })).toBe(true)
    expect(el.tasks.find((t) => t.id === 'x')!.parent).toBe('p')
    expect(rep).toHaveLength(1)
    expect(rep[0]).toEqual({ id: 'x', parent: 'p', index: 1 })
  })

  it('按 index 在同一 parent 下重排（顺序改变）', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'p', name: 'P', start: '2026-03-02', end: '2026-03-06', type: 'summary' },
        { id: 'a', name: 'A', start: '2026-03-02', parent: 'p' },
        { id: 'b', name: 'B', start: '2026-03-02', parent: 'p' },
        { id: 'c', name: 'C', start: '2026-03-02', parent: 'p' },
      ]),
    })
    const rep: GanttReparentDetail[] = []
    el.addEventListener('oas-reparent', ((e: CustomEvent<GanttReparentDetail>) => {
      rep.push(e.detail)
    }) as EventListener)
    expect(el.moveTask('c', { parent: 'p', index: 0 })).toBe(true)
    expect(el.tasks.map((t) => t.id)).toEqual(['p', 'c', 'a', 'b'])
    expect(rep[0]).toEqual({ id: 'c', parent: 'p', index: 0 })
  })

  it('index 超出范围钳制到同级末尾', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'p', name: 'P', start: '2026-03-02', end: '2026-03-06', type: 'summary' },
        { id: 'a', name: 'A', start: '2026-03-02', parent: 'p' },
        { id: 'b', name: 'B', start: '2026-03-02', parent: 'p' },
      ]),
    })
    expect(el.moveTask('a', { parent: 'p', index: 99 })).toBe(true)
    expect(el.tasks.map((t) => t.id)).toEqual(['p', 'b', 'a'])
  })

  it('防环/防悬空：自身、其后代、不存在 → false 且零改动', () => {
    const el = mount({ tasks: TREE })
    const before = JSON.stringify(el.tasks)
    expect(el.moveTask('p', { parent: 'p' })).toBe(false)
    expect(el.moveTask('p', { parent: 'c' })).toBe(false)
    expect(el.moveTask('p', { parent: 'ghost' })).toBe(false)
    expect(el.moveTask('ghost', { parent: null })).toBe(false)
    expect(JSON.stringify(el.tasks)).toBe(before)
  })

  it('零变化（原地放下）返回 false 且不派发', () => {
    const el = mount({ tasks: JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02' }]) })
    let n = 0
    el.addEventListener('oas-reparent', () => n++)
    expect(el.moveTask('a', { parent: null })).toBe(false)
    expect(n).toBe(0)
  })
})

describe('OASGantt 创作：duplicateTask', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('深拷贝子树：各自新 id、parent 映射到新 id、紧跟原子树之后', () => {
    const el = mount({
      tasks: JSON.stringify([
        {
          id: 'p',
          name: 'P',
          start: '2026-03-02',
          end: '2026-03-06',
          children: [
            { id: 'c1', name: 'C1', start: '2026-03-02', end: '2026-03-03' },
            { id: 'c2', name: 'C2', start: '2026-03-04', end: '2026-03-05' },
          ],
        },
        { id: 'x', name: 'X', start: '2026-03-09', end: '2026-03-10' },
      ]),
    })
    const added: GanttTaskAddDetail[] = []
    el.addEventListener('oas-task-add', ((e: CustomEvent<GanttTaskAddDetail>) => {
      added.push(e.detail)
    }) as EventListener)
    const newId = el.duplicateTask('p')!
    expect(newId).not.toBe('')
    expect(newId).not.toBe('p')
    const tasks = el.tasks
    const clones = tasks.filter((t) => t.id === newId || t.parent === newId)
    expect(clones, '根 + 两个子全新 id').toHaveLength(3)
    expect(clones.some((t) => ['p', 'c1', 'c2'].includes(t.id ?? ''))).toBe(false)
    // DFS 序紧跟原子树（原数组 [p,c1,c2,x] → 克隆插在 index 3）
    expect(tasks.map((t) => t.id).slice(3, 6)).toEqual([newId, clones[1]!.id, clones[2]!.id])
    expect(clones[1]!.parent).toBe(newId)
    expect(clones[2]!.parent).toBe(newId)
    expect(added).toHaveLength(1)
    expect(added[0]!.id).toBe(newId)
  })

  it('opts.id / opts.name / opts.parent 覆盖根克隆', () => {
    const el = mount({
      tasks: JSON.stringify([
        {
          id: 'p',
          name: 'P',
          start: '2026-03-02',
          end: '2026-03-06',
          children: [{ id: 'c', name: 'C', start: '2026-03-02' }],
        },
        { id: 'q', name: 'Q', start: '2026-03-09', end: '2026-03-10', type: 'summary' },
        { id: 'z', name: 'Z', start: '2026-03-09', parent: 'q' },
      ]),
    })
    const newId = el.duplicateTask('c', { id: 'copy', name: '副本', parent: 'q' })!
    expect(newId).toBe('copy')
    const t = el.tasks.find((x) => x.id === 'copy')!
    expect(t.name).toBe('副本')
    expect(t.parent).toBe('q')
  })

  it('id 不存在 → null', () => {
    const el = mount({ tasks: '[]' })
    expect(el.duplicateTask('nope')).toBeNull()
  })

  it('opts.parent 指向不存在的 id → 按根处理（不留悬空父指针）', () => {
    const el = mount({ tasks: JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02' }]) })
    const newId = el.duplicateTask('a', { parent: 'ghost' })!
    expect(el.tasks.find((t) => t.id === newId)!.parent).toBeUndefined()
  })
})

describe('OASGantt 创作：依赖命令式 API', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  const AB = JSON.stringify([
    { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-03' },
    { id: 'b', name: 'B', start: '2026-03-04', end: '2026-03-05' },
  ])

  it('addDependency：追加（type 缺省 fs）、同源同型去重、自身/不存在 false、事件', () => {
    const el = mount({ tasks: AB })
    const evs: Array<{ taskId: string; dependencies: Array<{ id: string; type?: string }> }> = []
    el.addEventListener('oas-dependencies-change', ((e: CustomEvent) => {
      evs.push(e.detail)
    }) as EventListener)
    expect(el.addDependency('b', { id: 'a' })).toBe(true)
    expect(el.tasks.find((t) => t.id === 'b')!.dependencies).toEqual([{ id: 'a', type: 'fs' }])
    expect(el.addDependency('b', { id: 'a', type: 'fs' }), '同源同型重复').toBe(false)
    expect(el.addDependency('b', { id: 'a', type: 'ss' }), '同源异型可并存').toBe(true)
    expect(el.addDependency('b', { id: 'b' }), '自身').toBe(false)
    expect(el.addDependency('b', { id: 'ghost' }), '不存在').toBe(false)
    expect(el.addDependency('ghost', { id: 'a' }), '宿主任务不存在').toBe(false)
    expect(evs, '仅两次真实变更').toHaveLength(2)
    expect(evs[1]!.taskId).toBe('b')
    expect(evs[1]!.dependencies).toEqual([
      { id: 'a', type: 'fs' },
      { id: 'a', type: 'ss' },
    ])
  })

  it('removeDependency：给 type 只删该型；未给 type 删该 id 全部；找不到 false', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-03' },
        {
          id: 'b',
          name: 'B',
          start: '2026-03-04',
          end: '2026-03-05',
          dependencies: [
            { id: 'a', type: 'fs' },
            { id: 'a', type: 'ss' },
          ],
        },
      ]),
    })
    const evs: unknown[] = []
    el.addEventListener('oas-dependencies-change', ((e: CustomEvent) => {
      evs.push(e.detail)
    }) as EventListener)
    expect(el.removeDependency('b', { id: 'a', type: 'fs' })).toBe(true)
    expect(el.tasks.find((t) => t.id === 'b')!.dependencies).toEqual([{ id: 'a', type: 'ss' }])
    expect(el.removeDependency('b', { id: 'a', type: 'ff' }), '无该型').toBe(false)
    expect(el.removeDependency('b', { id: 'a' }), '删该 id 全部').toBe(true)
    expect(el.tasks.find((t) => t.id === 'b')!.dependencies).toBeUndefined()
    expect(el.removeDependency('ghost', { id: 'a' })).toBe(false)
    expect(evs).toHaveLength(2)
  })

  it('updateDependency：to.type 缺省继承 from.type、重复去重、非法 false', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-03' },
        { id: 'b', name: 'B', start: '2026-03-04', end: '2026-03-05' },
        {
          id: 'c',
          name: 'C',
          start: '2026-03-06',
          end: '2026-03-07',
          dependencies: [{ id: 'a', type: 'ss' }],
        },
        {
          id: 'd',
          name: 'D',
          start: '2026-03-08',
          end: '2026-03-09',
          dependencies: [
            { id: 'a', type: 'fs' },
            { id: 'b', type: 'fs' },
          ],
        },
      ]),
    })
    const evs: Array<{ taskId: string; dependencies: Array<{ id: string; type?: string }> }> = []
    el.addEventListener('oas-dependencies-change', ((e: CustomEvent) => {
      evs.push(e.detail)
    }) as EventListener)
    // 继承 from.type=ss
    expect(el.updateDependency('c', { id: 'a', type: 'ss' }, { id: 'b' })).toBe(true)
    expect(el.tasks.find((t) => t.id === 'c')!.dependencies).toEqual([{ id: 'b', type: 'ss' }])
    // 去重：a→b 后与既有 b 重复，只保留一条
    expect(el.updateDependency('d', { id: 'a', type: 'fs' }, { id: 'b', type: 'fs' })).toBe(true)
    expect(el.tasks.find((t) => t.id === 'd')!.dependencies).toEqual([{ id: 'b', type: 'fs' }])
    // 非法
    expect(el.updateDependency('c', { id: 'nope' }, { id: 'b' }), 'from 不存在').toBe(false)
    expect(el.updateDependency('c', { id: 'b', type: 'ss' }, { id: 'ghost' }), 'to 不存在').toBe(false)
    expect(el.updateDependency('c', { id: 'b', type: 'ss' }, { id: 'c' }), 'to 指向自身').toBe(false)
    // 无实际变化
    expect(el.updateDependency('c', { id: 'b', type: 'ss' }, { id: 'b', type: 'ss' })).toBe(false)
    expect(evs).toHaveLength(2)
  })
})

describe('OASGantt 创作：updateTasks 批量', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('批量浅合并返回生效条数，只派发一次 oas-tasks-change', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-03' },
        { id: 'b', name: 'B', start: '2026-03-04', end: '2026-03-05' },
      ]),
    })
    let n = 0
    el.addEventListener('oas-tasks-change', () => n++)
    const applied = el.updateTasks([
      { id: 'a', name: 'A2' },
      { id: 'b', progress: 50 },
      { id: 'ghost', name: 'G' },
    ])
    expect(applied).toBe(2)
    expect(n, '一次提交一次事件').toBe(1)
    expect(el.tasks.find((t) => t.id === 'a')!.name).toBe('A2')
    expect(el.tasks.find((t) => t.id === 'b')!.progress).toBe(50)
  })

  it('非法 end 跳过该条；全非法时零事件零渲染', () => {
    const el = mount({ tasks: JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-03' }]) })
    let n = 0
    el.addEventListener('oas-tasks-change', () => n++)
    expect(el.updateTasks([{ id: 'a', end: 'nope' }])).toBe(0)
    expect(n).toBe(0)
    expect(el.tasks.find((t) => t.id === 'a')!.end).toBe('2026-03-03')
  })
})

describe('OASGantt 创作：zoomIn / zoomOut / fit', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('zoomIn 向细档、zoomOut 向粗档步进并派发 oas-scale-change；端点 no-op', () => {
    const el = mount({ tasks: JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02' }]), scale: 'day' })
    const scales: string[] = []
    el.addEventListener('oas-scale-change', ((e: CustomEvent<{ scale: string }>) => {
      scales.push(e.detail.scale)
    }) as EventListener)
    el.zoomIn()
    expect(el.getAttribute('scale')).toBe('hour')
    el.zoomIn()
    expect(el.getAttribute('scale'), '最细档端点 no-op').toBe('hour')
    el.zoomOut()
    expect(el.getAttribute('scale')).toBe('day')
    el.zoomOut()
    expect(el.getAttribute('scale')).toBe('week')
    expect(scales).toEqual(['hour', 'day', 'week'])
  })

  it('最粗档 zoomOut 为 no-op', () => {
    const el = mount({ tasks: JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02' }]), scale: 'year' })
    el.zoomOut()
    expect(el.getAttribute('scale')).toBe('year')
  })

  it('fit：无任务 no-op（scale 不变）', () => {
    const el = mount({ tasks: '[]', scale: 'day' })
    el.fit()
    expect(el.getAttribute('scale')).toBe('day')
  })

  it('fit：取最细且能容纳全部任务的档并滚动定位到最早任务', () => {
    const el = mount({ tasks: JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-04' }]) })
    const spy = vi.spyOn(el, 'scrollToDate')
    const tb = shadowOf(el).querySelector<HTMLElement>('.tbody')!
    // 3 天跨度、可用宽 1200：hour 需 72*22=1584 放不下，day 需 3*16=48 可容纳 → day（最细可视档）
    stubProp(tb, 'clientWidth', 1200)
    el.fit()
    expect(el.getAttribute('scale')).toBe('day')
    expect(spy).toHaveBeenCalledWith('2026-03-02')
    spy.mockRestore()
  })

  it('fit：可用宽收窄则回落更粗档，极窄回落最粗 year', () => {
    const el = mount({ tasks: JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-04' }]) })
    const tb = shadowOf(el).querySelector<HTMLElement>('.tbody')!
    stubProp(tb, 'clientWidth', 40) // day 需 48 放不下，week 需 3/7*36≈15.4 可容纳 → week
    el.fit()
    expect(el.getAttribute('scale')).toBe('week')
    stubProp(tb, 'clientWidth', 1) // 逐档皆放不下 → 最粗 year
    el.fit()
    expect(el.getAttribute('scale')).toBe('year')
  })
})

describe('OASGantt 创作：creatable 行内新建', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  const TREE = JSON.stringify([
    {
      id: 'p',
      name: 'P',
      start: '2026-03-02',
      end: '2026-03-06',
      children: [{ id: 'c', name: 'C', start: '2026-03-02', end: '2026-03-03' }],
    },
  ])

  it('creatable 关（默认）不渲染 .row-add', () => {
    const el = mount({ tasks: TREE })
    expect(shadowOf(el).querySelectorAll('.row-add').length).toBe(0)
  })

  it('creatable 开：每行渲染 .row-add，摘要行 aria-label 走 gantt.addChild、叶子走 gantt.addTask', () => {
    const el = mount({ tasks: TREE, creatable: '' })
    expect(shadowOf(el).querySelectorAll('.row-add').length).toBe(2)
    expect(
      shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="p"] .row-add')!.getAttribute('aria-label'),
    ).toBe('添加子任务')
    expect(
      shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="c"] .row-add')!.getAttribute('aria-label'),
    ).toBe('添加任务')
  })

  it('点击摘要行「＋」加子级并聚焦/进入重命名', () => {
    const el = mount({ tasks: TREE, creatable: '' })
    const added: GanttTaskAddDetail[] = []
    el.addEventListener('oas-task-add', ((e: CustomEvent<GanttTaskAddDetail>) => {
      added.push(e.detail)
    }) as EventListener)
    shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="p"] .row-add')!.click()
    expect(added).toHaveLength(1)
    expect(el.tasks.find((t) => t.id === added[0]!.id)!.parent).toBe('p')
    expect(shadowOf(el).querySelectorAll('.rename-input').length, '进入行内重命名').toBe(1)
  })

  it('点击叶子行「＋」在其后加同级', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-03' },
        { id: 'b', name: 'B', start: '2026-03-04', end: '2026-03-05' },
      ]),
      creatable: '',
    })
    const added: GanttTaskAddDetail[] = []
    el.addEventListener('oas-task-add', ((e: CustomEvent<GanttTaskAddDetail>) => {
      added.push(e.detail)
    }) as EventListener)
    shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="a"] .row-add')!.click()
    expect(added).toHaveLength(1)
    const ids = el.tasks.map((t) => t.id)
    expect(ids.indexOf(added[0]!.id)).toBe(ids.indexOf('a') + 1)
    expect(el.tasks.find((t) => t.id === added[0]!.id)!.parent).toBeUndefined()
  })

  it('readonly 不渲染 .row-add；disabled 行不渲染', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-03' },
        { id: 'b', name: 'B', start: '2026-03-04', end: '2026-03-05', disabled: true },
      ]),
      creatable: '',
    })
    expect(shadowOf(el).querySelectorAll('.row-name[data-key="a"] .row-add').length).toBe(1)
    expect(shadowOf(el).querySelector('.row-name[data-key="b"] .row-add'), 'disabled 行').toBeNull()
    el.setAttribute('readonly', '')
    expect(shadowOf(el).querySelectorAll('.row-add').length, 'readonly 全不渲染').toBe(0)
  })

  it('行尾「＋」新建继承所在行开始日（不落到今天/视线外）', () => {
    const el = mount({
      tasks: JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-04' }]),
      creatable: '',
    })
    shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="a"] .row-add')!.click()
    const added = el.tasks.filter((t) => t.id !== 'a')
    expect(added).toHaveLength(1)
    expect(added[0]!.start).toBe('2026-03-02')
    expect(added[0]!.end).toBe('2026-03-02')
  })

  it('双击 tbody 空白按落点日期建任务并进入重命名', () => {
    const el = mount({
      tasks: JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-04' }]),
      creatable: '',
    })
    const tbody = shadowOf(el).querySelector<HTMLElement>('.tbody')!
    const inner = shadowOf(el).querySelector<HTMLElement>('.inner')!
    inner.getBoundingClientRect = () =>
      ({ left: 0, right: 400, top: 0, bottom: 200, width: 400, height: 200, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect
    stubProp(tbody, 'scrollLeft', 0)
    const added: GanttTaskAddDetail[] = []
    el.addEventListener('oas-task-add', ((e: CustomEvent<GanttTaskAddDetail>) => {
      added.push(e.detail)
    }) as EventListener)
    const ev = new MouseEvent('dblclick', { bubbles: true })
    // colW=36（无布局回落基准）；units[0]=03-01 → units[2]=03-03
    Object.defineProperty(ev, 'clientX', { value: 2 * 36 + 5 })
    Object.defineProperty(ev, 'clientY', { value: 10 })
    tbody.dispatchEvent(ev)
    expect(added).toHaveLength(1)
    expect(el.tasks.find((t) => t.id === added[0]!.id)!.start).toBe('2026-03-03')
    expect(shadowOf(el).querySelectorAll('.rename-input').length).toBe(1)
  })

  it('双击 side-body 空白按今天建任务', () => {
    const el = mount({ tasks: '[]', creatable: '' })
    const added: GanttTaskAddDetail[] = []
    el.addEventListener('oas-task-add', ((e: CustomEvent<GanttTaskAddDetail>) => {
      added.push(e.detail)
    }) as EventListener)
    shadowOf(el)
      .querySelector<HTMLElement>('.side-body')!
      .dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    expect(added).toHaveLength(1)
    expect(el.tasks.find((t) => t.id === added[0]!.id)!.start).toBe(todayIso())
  })

  it('双击任务条不触发新建（忽略交互元素）', () => {
    const el = mount({
      tasks: JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-04' }]),
      creatable: '',
    })
    // 让落点解析可用（否则 dateAtClientX 因无布局恒 null，用例无法区分守卫是否有效）
    const inner = shadowOf(el).querySelector<HTMLElement>('.inner')!
    inner.getBoundingClientRect = () =>
      ({
        left: 0,
        right: 4000,
        top: 0,
        bottom: 200,
        width: 4000,
        height: 200,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect
    let n = 0
    el.addEventListener('oas-task-add', () => n++)
    barOf(el, 'a').dispatchEvent(new MouseEvent('dblclick', { bubbles: true, composed: true }))
    expect(n).toBe(0)
  })

  it('creatable 关时双击空白不新建', () => {
    const el = mount({ tasks: JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-04' }]) })
    let n = 0
    el.addEventListener('oas-task-add', () => n++)
    shadowOf(el)
      .querySelector<HTMLElement>('.tbody')!
      .dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    expect(n).toBe(0)
  })
})

describe('OASGantt 创作：复审修复回归（守卫 / 克隆依赖 / RTL 落点 / 非法 end）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('行尾「＋」上的 pointerdown 不触发行重排', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-04' },
        { id: 'b', name: 'B', start: '2026-03-05', end: '2026-03-07' },
      ]),
      creatable: '',
    })
    let fired = 0
    el.addEventListener('oas-reparent', () => fired++)
    // 给侧栏真实几何盒：若守卫失效，拖到 b 行会触发重排（否则落点恒为自身、用例无法区分）
    const side = shadowOf(el).querySelector<HTMLElement>('.side-body')!
    side.getBoundingClientRect = () =>
      ({
        top: 0,
        left: 0,
        right: 300,
        bottom: 1000,
        width: 300,
        height: 1000,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect
    Object.defineProperty(side, 'scrollTop', { value: 0, configurable: true })
    const add = shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="a"] .row-add')!
    const down = new PointerEvent('pointerdown', { bubbles: true, composed: true, pointerId: 1, button: 0 })
    Object.defineProperty(down, 'clientX', { value: 0 })
    Object.defineProperty(down, 'clientY', { value: 0 })
    add.dispatchEvent(down)
    const move = new PointerEvent('pointermove', { bubbles: true, composed: true, pointerId: 1 })
    Object.defineProperty(move, 'clientX', { value: 0 })
    Object.defineProperty(move, 'clientY', { value: 36 + 30 }) // 落到 b 行下半区（after，产生真实变更）
    document.dispatchEvent(move)
    document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true, pointerId: 1 }))
    expect(fired, '＋ 上按下不应进入行重排').toBe(0)
    expect(el.tasks.map((t) => t.id)).toEqual(['a', 'b'])
  })

  it('未受控 + 摘要行数据 expanded:false：点「＋」加子级会自动展开并进入重命名', () => {
    const el = mount({
      creatable: '',
      tasks: JSON.stringify([
        {
          id: 'p',
          name: 'P',
          start: '2026-03-02',
          end: '2026-03-06',
          type: 'summary',
          expanded: false,
          children: [{ id: 'c', name: 'C', start: '2026-03-02', end: '2026-03-03' }],
        },
      ]),
    })
    // 初始收起：子行不渲染
    expect(shadowOf(el).querySelector('.row-name[data-key="c"]')).toBeNull()
    shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="p"] .row-add')!.click()
    const added = el.tasks.filter((t) => t.parent === 'p' && t.id !== 'c')
    expect(added).toHaveLength(1)
    expect(
      shadowOf(el).querySelectorAll(`.row-name[data-key="${added[0]!.id}"]`).length,
      '新子级应可见（自动展开）',
    ).toBe(1)
    expect(shadowOf(el).querySelectorAll('.rename-input').length).toBe(1)
  })

  it('行尾「＋」聚焦后 Space/Enter 不被行 keydown 抢走（不改选中）', () => {
    const el = mount({
      tasks: JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-04' }]),
      creatable: '',
    })
    let sel = 0
    el.addEventListener('oas-selection-change', () => sel++)
    const add = shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="a"] .row-add')!
    add.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }))
    add.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(sel, '＋ 上按键不应触发行选中').toBe(0)
  })

  it('双击依赖连线命中路径不触发空白新建', () => {
    const el = mount({
      creatable: '',
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-04' },
        { id: 'b', name: 'B', start: '2026-03-05', end: '2026-03-07', dependencies: [{ id: 'a' }] },
      ]),
    })
    let n = 0
    el.addEventListener('oas-task-add', () => n++)
    const inner = shadowOf(el).querySelector<HTMLElement>('.inner')!
    inner.getBoundingClientRect = () =>
      ({
        left: 0,
        right: 4000,
        top: 0,
        bottom: 200,
        width: 4000,
        height: 200,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect
    const hit = shadowOf(el).querySelector<HTMLElement>('.link-hit')!
    hit.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, composed: true }))
    expect(n, '双击连线不应新建任务').toBe(0)
  })

  it('duplicateTask：子树内部依赖映射到克隆 id（不与原体串联），外部依赖保留原 id', () => {
    const el = mount({
      tasks: JSON.stringify([
        {
          id: 'p',
          name: 'P',
          start: '2026-03-02',
          end: '2026-03-10',
          children: [
            { id: 'c1', name: 'C1', start: '2026-03-02', end: '2026-03-04' },
            {
              id: 'c2',
              name: 'C2',
              start: '2026-03-05',
              end: '2026-03-07',
              dependencies: [{ id: 'c1' }, { id: 'ext' }],
            },
          ],
        },
        { id: 'ext', name: 'EXT', start: '2026-03-01', end: '2026-03-02' },
      ]),
    })
    const newId = el.duplicateTask('p')!
    const tasks = el.tasks
    // 克隆子级 c2：parent 指向克隆根，依赖 c1 → 克隆 c1（非原 c1），ext 保留
    const cloneC1 = tasks.find((t) => t.parent === newId && t.name === 'C1')!
    const clonedChild2 = tasks.find((t) => t.parent === newId && t.name === 'C2')!
    expect(clonedChild2.dependencies!.map((d) => d.id)).toEqual([cloneC1.id, 'ext'])
    expect(
      clonedChild2.dependencies!.some((d) => d.id === 'c1'),
      '不应指向原 c1',
    ).toBe(false)
  })

  it('addTask：非法 end 显式拒绝（返回空串，零改动零事件）', () => {
    const el = mount({ tasks: '[]' })
    let n = 0
    el.addEventListener('oas-task-add', () => n++)
    expect(el.addTask({ name: 'N', start: '2026-03-02', end: 'nope' })).toBe('')
    expect(el.tasks).toHaveLength(0)
    expect(n).toBe(0)
  })

  it('双击 tbody 空白：按 .inner 逆变换取落点日期（与 bar.left 精确互逆）', () => {
    const el = mount({
      creatable: '',
      tasks: JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-25' }]),
    })
    const units = (el as unknown as { units: Array<{ startMs: number }> }).units
    const inner = shadowOf(el).querySelector<HTMLElement>('.inner')!
    inner.getBoundingClientRect = () =>
      ({
        left: 0,
        right: 4000,
        top: 0,
        bottom: 200,
        width: 4000,
        height: 200,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect
    const added: GanttTaskAddDetail[] = []
    el.addEventListener('oas-task-add', ((e: CustomEvent<GanttTaskAddDetail>) => {
      added.push(e.detail)
    }) as EventListener)
    const i = Math.min(3, units.length - 1)
    const colW = (el as unknown as { colW(): number }).colW()
    const ev = new MouseEvent('dblclick', { bubbles: true })
    Object.defineProperty(ev, 'clientX', { value: i * colW + colW / 2 }) // 落在第 i 格中央
    Object.defineProperty(ev, 'clientY', { value: 10 })
    shadowOf(el).querySelector<HTMLElement>('.tbody')!.dispatchEvent(ev)
    expect(added).toHaveLength(1)
    const d = new Date(units[i]!.startMs)
    const pad = (n: number) => String(n).padStart(2, '0')
    expect(el.tasks.find((t) => t.id === added[0]!.id)!.start).toBe(
      `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    )
  })

  it('RTL 双击 tbody 空白：x = canvasW − physical（镜像逆变换，含已滚动）', () => {
    const el = mount({
      dir: 'rtl',
      creatable: '',
      tasks: JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-25' }]),
    })
    const units = (el as unknown as { units: Array<{ startMs: number }> }).units
    const canvasW = (el as unknown as { canvasW: number }).canvasW
    const colW = (el as unknown as { colW(): number }).colW()
    const scroll = 5 * colW
    const inner = shadowOf(el).querySelector<HTMLElement>('.inner')!
    inner.getBoundingClientRect = () =>
      ({
        left: -scroll,
        right: 4000,
        top: 0,
        bottom: 200,
        width: 4000,
        height: 200,
        x: -scroll,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect
    stubProp(shadowOf(el).querySelector<HTMLElement>('.tbody')!, 'scrollLeft', -scroll)
    const i = Math.min(4, units.length - 1)
    // 期望 x = i*colW + colW/2；physical = x − ... → clientX = inner.left + canvasW − x
    const clientX = -scroll + canvasW - (i * colW + colW / 2)
    const added: GanttTaskAddDetail[] = []
    el.addEventListener('oas-task-add', ((e: CustomEvent<GanttTaskAddDetail>) => {
      added.push(e.detail)
    }) as EventListener)
    const ev = new MouseEvent('dblclick', { bubbles: true })
    Object.defineProperty(ev, 'clientX', { value: clientX })
    Object.defineProperty(ev, 'clientY', { value: 10 })
    shadowOf(el).querySelector<HTMLElement>('.tbody')!.dispatchEvent(ev)
    expect(added).toHaveLength(1)
    const d = new Date(units[i]!.startMs)
    const pad = (n: number) => String(n).padStart(2, '0')
    expect(el.tasks.find((t) => t.id === added[0]!.id)!.start).toBe(
      `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    )
  })
})

describe('OASGantt 依赖联动排程（auto-schedule）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  function watchReschedule(el: OASGantt): string[][] {
    const seen: string[][] = []
    el.addEventListener('oas-reschedule', (e) => seen.push((e as CustomEvent<{ ids: string[] }>).detail.ids))
    return seen
  }

  it('fs：后继起点早于前置右缘 → 最小前推，工期不变', () => {
    const el = mount({
      'auto-schedule': '',
      tasks: JSON.stringify([
        { id: 'd', name: 'D', start: '2026-03-02', end: '2026-03-06' }, // 右缘 03-07
        { id: 't', name: 'T', start: '2026-03-02', end: '2026-03-04', dependencies: [{ id: 'd' }] }, // 工期 3 天
      ]),
    })
    const seen = watchReschedule(el)
    expect(el.updateTask('t', { name: 'T2', start: '2026-03-02', end: '2026-03-04' })).toBe(true)
    expect(taskOf(el, 't').start).toBe('2026-03-07')
    expect(taskOf(el, 't').end).toBe('2026-03-09')
    expect(seen).toEqual([['t']])
  })

  it('ss：后继起点早于前置起点 → 前推到前置起点', () => {
    const el = mount({
      'auto-schedule': '',
      tasks: JSON.stringify([
        { id: 'd', name: 'D', start: '2026-03-05', end: '2026-03-06' },
        { id: 't', name: 'T', start: '2026-03-01', end: '2026-03-02', dependencies: [{ id: 'd', type: 'ss' }] },
      ]),
    })
    const seen = watchReschedule(el)
    el.updateTask('t', { start: '2026-03-01', end: '2026-03-02' })
    expect(taskOf(el, 't').start).toBe('2026-03-05')
    expect(taskOf(el, 't').end).toBe('2026-03-06')
    expect(seen).toEqual([['t']])
  })

  it('ff：后继完成早于前置完成 → 前推（保持工期）', () => {
    const el = mount({
      'auto-schedule': '',
      tasks: JSON.stringify([
        { id: 'd', name: 'D', start: '2026-03-02', end: '2026-03-06' }, // 右缘 03-07
        { id: 't', name: 'T', start: '2026-03-01', end: '2026-03-02', dependencies: [{ id: 'd', type: 'ff' }] }, // 工期 2 天
      ]),
    })
    const seen = watchReschedule(el)
    el.updateTask('t', { start: '2026-03-01', end: '2026-03-02' })
    expect(taskOf(el, 't').start).toBe('2026-03-05')
    expect(taskOf(el, 't').end).toBe('2026-03-06')
    expect(seen).toEqual([['t']])
  })

  it('sf：后继完成早于前置起点 → 前推（保持工期）', () => {
    const el = mount({
      'auto-schedule': '',
      tasks: JSON.stringify([
        { id: 'd', name: 'D', start: '2026-03-05', end: '2026-03-06' },
        { id: 't', name: 'T', start: '2026-03-01', end: '2026-03-02', dependencies: [{ id: 'd', type: 'sf' }] },
      ]),
    })
    const seen = watchReschedule(el)
    el.updateTask('t', { start: '2026-03-01', end: '2026-03-02' })
    expect(taskOf(el, 't').start).toBe('2026-03-03')
    expect(taskOf(el, 't').end).toBe('2026-03-04')
    expect(seen).toEqual([['t']])
  })

  it('shifts: [] 资源不可用：依赖推进不得排进非工作日，保持原日期并 devWarn 一次', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const el = mount({
      'auto-schedule': '',
      resources: JSON.stringify([{ id: 'r1', name: 'R1', shifts: [] }]),
      tasks: JSON.stringify([
        { id: 'd', name: 'D', start: '2026-03-06', end: '2026-03-06' }, // 右缘 03-07（周六）
        { id: 't', name: 'T', start: '2026-03-02', end: '2026-03-04', resources: ['r1'], dependencies: [{ id: 'd' }] },
      ]),
    })
    const seen = watchReschedule(el)
    el.updateTask('t', { start: '2026-03-02', end: '2026-03-04' })
    expect(taskOf(el, 't').start, '不可排程任务保持原日期（旧实现前推到周六 03-07）').toBe('2026-03-02')
    expect(taskOf(el, 't').end).toBe('2026-03-04')
    expect(seen, '不发生移动就不派发 reschedule').toEqual([])
    expect(
      warn.mock.calls.filter((c) => String(c[0]).includes('不可排程')).length,
      'devWarn 一次（不逐任务刷屏）',
    ).toBe(1)
    // 生产环境 devWarn 静默——冻结必须可见：不可排程任务并入违约集打 .conflict；
    // 依赖随之违约（T 早于 D 右缘），负总时差落在前驱 D 上（既有 CPM 归因），同样可见
    const bar = el.shadowRoot!.querySelector('.bar[data-id="t"]')
    expect(bar?.classList.contains('conflict'), '不可排程任务应打 conflict 标记（冻结可见）').toBe(true)
    expect(
      el.shadowRoot!.querySelector('.bar[data-id="d"]')?.classList.contains('conflict'),
      '依赖违约在前驱上标出（负总时差归因）',
    ).toBe(true)
    warn.mockRestore()
  })

  it('workdays 交集为空同样不可排程（守卫与 conflict 标记一致）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const el = mount({
      'auto-schedule': '',
      resources: JSON.stringify([
        { id: 'r1', name: 'R1', workdays: [1, 2] },
        { id: 'r2', name: 'R2', workdays: [4, 5] },
      ]),
      tasks: JSON.stringify([
        { id: 'd', name: 'D', start: '2026-03-06', end: '2026-03-06' },
        {
          id: 't',
          name: 'T',
          start: '2026-03-02',
          end: '2026-03-04',
          resources: ['r1', 'r2'],
          dependencies: [{ id: 'd' }],
        },
      ]),
    })
    el.updateTask('t', { start: '2026-03-02', end: '2026-03-04' })
    expect(taskOf(el, 't').start, 'workdays 交集为空 = 不可排程，保持原日期').toBe('2026-03-02')
    expect(el.shadowRoot!.querySelector('.bar[data-id="t"]')?.classList.contains('conflict')).toBe(true)
    warn.mockRestore()
  })

  it('shifts: [] 资源不可用：snet 下限同样被守卫（保持原日期，待 conflict 标记）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const el = mount({
      'auto-schedule': '',
      resources: JSON.stringify([{ id: 'r1', name: 'R1', shifts: [] }]),
      tasks: JSON.stringify([
        {
          id: 't',
          name: 'T',
          start: '2026-03-02',
          end: '2026-03-03',
          resources: ['r1'],
          constraint: 'snet',
          constraintDate: '2026-03-10',
        },
      ]),
    })
    // snet 只前推不提前；但空日历无可吸附日——守卫拦截，保持原日期
    expect(taskOf(el, 't').start).toBe('2026-03-02')
    warn.mockRestore()
  })

  it('shifts: [] 资源不可用：mso 显式约束优先（用户锚点不受日历守卫拦截）', () => {
    const el = mount({
      'auto-schedule': '',
      resources: JSON.stringify([{ id: 'r1', name: 'R1', shifts: [] }]),
      tasks: JSON.stringify([
        {
          id: 't',
          name: 'T',
          start: '2026-03-03',
          end: '2026-03-04',
          resources: ['r1'],
          constraint: 'mso',
          constraintDate: '2026-03-07',
        },
      ]),
    })
    // mso 是显式用户约束：资源不可用也要拉回锚点（守卫只拦依赖推进，不拦显式约束）
    expect(taskOf(el, 't').start).toBe('2026-03-07')
  })

  it('级联：拖 A 后 B/C 逐级顺延；工期保持；一次操作只发一次 oas-tasks-change + reschedule 一次', () => {
    const el = mount({
      'auto-schedule': '',
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-02' },
        { id: 'b', name: 'B', start: '2026-03-02', end: '2026-03-02', dependencies: [{ id: 'a' }] },
        { id: 'c', name: 'C', start: '2026-03-02', end: '2026-03-02', dependencies: [{ id: 'b' }] },
      ]),
    })
    const seen = watchReschedule(el)
    // 契约（写回单通道收口后）：一次用户操作只发一次 oas-tasks-change——旧实现「拖拽自身 +
    // reschedule」各发一次（共 2 次）；现在联动收口并入外层提交口统一派发（含联动后最终数据），
    // 事件序为 reschedule（联动收口）→ tasks-change（提交口）
    const order: string[] = []
    el.addEventListener('oas-tasks-change', () => order.push('tasks-change'))
    el.addEventListener('oas-reschedule', () => order.push('reschedule'))
    dragSeq(barOf(el, 'a'), 72)
    expect(taskOf(el, 'a').start).toBe('2026-03-04')
    expect(taskOf(el, 'b').start).toBe('2026-03-05')
    expect(taskOf(el, 'c').start).toBe('2026-03-06')
    expect(seen).toHaveLength(1)
    expect([...seen[0]!].sort()).toEqual(['b', 'c'])
    expect(order).toEqual(['reschedule', 'tasks-change'])
    // 属性与 DOM 最终一致
    expect(JSON.parse(el.getAttribute('tasks') ?? '[]').find((t: { id: string }) => t.id === 'c').start).toBe(
      '2026-03-06',
    )
  })

  it('属性通道直接改写 tasks：联动排程事件序统一为 reschedule → tasks-change（一次 tasks-change）', () => {
    const el = mount({
      'auto-schedule': '',
      tasks: JSON.stringify([
        { id: 'd', name: 'D', start: '2026-03-02', end: '2026-03-06' },
        { id: 't', name: 'T', start: '2026-03-02', end: '2026-03-04', dependencies: [{ id: 'd' }] },
      ]),
    })
    const order: string[] = []
    el.addEventListener('oas-tasks-change', () => order.push('tasks-change'))
    el.addEventListener('oas-reschedule', () => order.push('reschedule'))
    // 属性通道（非内部写回）：同数据再次写入 → update 末尾 reschedule 前推 t
    el.setAttribute(
      'tasks',
      JSON.stringify([
        { id: 'd', name: 'D', start: '2026-03-02', end: '2026-03-06' },
        { id: 't', name: 'T', start: '2026-03-02', end: '2026-03-04', dependencies: [{ id: 'd' }] },
      ]),
    )
    expect(taskOf(el, 't').start).toBe('2026-03-07')
    expect(order).toEqual(['reschedule', 'tasks-change'])
  })

  it('迭代松弛：依赖链数组顺序逆序（后继在前）也能级联到稳定', () => {
    const el = mount({
      'auto-schedule': '',
      tasks: JSON.stringify([
        { id: 'c', name: 'C', start: '2026-03-02', end: '2026-03-02', dependencies: [{ id: 'b' }] },
        { id: 'b', name: 'B', start: '2026-03-02', end: '2026-03-02', dependencies: [{ id: 'a' }] },
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-02' },
      ]),
    })
    const seen = watchReschedule(el)
    el.updateTask('a', { start: '2026-03-05', end: '2026-03-05' })
    // 单趟松弛只会把 c 推到 b 的旧值（03-03）；迭代到位应为 03-07
    expect(taskOf(el, 'a').start).toBe('2026-03-05')
    expect(taskOf(el, 'b').start).toBe('2026-03-06')
    expect(taskOf(el, 'c').start).toBe('2026-03-07')
    expect(seen).toHaveLength(1)
    expect([...seen[0]!].sort()).toEqual(['b', 'c'])
  })

  it('只推不提前：约束已满足时零改动零 reschedule 事件', () => {
    const el = mount({
      'auto-schedule': '',
      tasks: JSON.stringify([
        { id: 'd', name: 'D', start: '2026-03-02', end: '2026-03-06' },
        { id: 't', name: 'T', start: '2026-03-10', end: '2026-03-12', dependencies: [{ id: 'd' }] },
      ]),
    })
    const seen = watchReschedule(el)
    el.updateTask('t', { start: '2026-03-10', end: '2026-03-12' })
    expect(taskOf(el, 't').start).toBe('2026-03-10')
    expect(seen).toHaveLength(0)
  })

  it('跳过 disabled 任务与摘要（有子级）：仅普通后继被推', () => {
    const el = mount({
      'auto-schedule': '',
      tasks: JSON.stringify([
        { id: 'd', name: 'D', start: '2026-03-02', end: '2026-03-06' },
        { id: 'dis', name: 'Dis', start: '2026-03-01', end: '2026-03-02', disabled: true, dependencies: [{ id: 'd' }] },
        {
          id: 'p',
          name: 'P',
          start: '2026-03-01',
          end: '2026-03-02',
          children: [{ id: 'pc', name: 'PC', start: '2026-03-01', end: '2026-03-02' }],
          dependencies: [{ id: 'd' }],
        },
        { id: 'x', name: 'X', start: '2026-03-01', end: '2026-03-02', dependencies: [{ id: 'd' }] },
      ]),
    })
    const seen = watchReschedule(el)
    el.updateTask('x', { start: '2026-03-01', end: '2026-03-02' })
    expect(taskOf(el, 'dis').start).toBe('2026-03-01')
    expect(taskOf(el, 'p').start).toBe('2026-03-01')
    expect(taskOf(el, 'x').start).toBe('2026-03-07')
    expect(seen).toEqual([['x']])
  })

  it('成环（A→B→A）不死循环、不抛异常（迭代上限收敛）', () => {
    const el = mount({
      'auto-schedule': '',
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-02', dependencies: [{ id: 'b' }] },
        { id: 'b', name: 'B', start: '2026-03-02', end: '2026-03-02', dependencies: [{ id: 'a' }] },
      ]),
    })
    const seen = watchReschedule(el)
    expect(() => el.updateTask('a', { start: '2026-03-02', end: '2026-03-02' })).not.toThrow()
    // 成环 → 排程无解：跳过（不推远数据、零 reschedule 事件），不挂死
    expect(seen).toHaveLength(0)
    expect(taskOf(el, 'a').start).toBe('2026-03-02')
    expect(taskOf(el, 'b').start).toBe('2026-03-02')
    for (const t of el.tasks) {
      expect(Number.isNaN(Date.parse(t.start))).toBe(false)
      expect(Number.isNaN(Date.parse(t.end ?? t.start))).toBe(false)
    }
  })

  it('auto-schedule 关（默认）：拖拽 / updateTask 零额外改动与事件', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-02' },
        { id: 'b', name: 'B', start: '2026-03-02', end: '2026-03-02', dependencies: [{ id: 'a' }] },
      ]),
    })
    const seen = watchReschedule(el)
    let tasksChanged = 0
    el.addEventListener('oas-tasks-change', () => tasksChanged++)
    dragSeq(barOf(el, 'a'), 72)
    expect(taskOf(el, 'b').start).toBe('2026-03-02')
    expect(seen).toHaveLength(0)
    expect(tasksChanged).toBe(1)
    el.updateTask('b', { start: '2026-03-02', end: '2026-03-02' })
    expect(seen).toHaveLength(0)
    expect(tasksChanged).toBe(2)
  })

  it('auto-schedule="false" 显式关：等效默认关（不改数据、零事件）', () => {
    const el = mount({
      'auto-schedule': 'false',
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-02' },
        { id: 'b', name: 'B', start: '2026-03-02', end: '2026-03-02', dependencies: [{ id: 'a' }] },
      ]),
    })
    const seen = watchReschedule(el)
    dragSeq(barOf(el, 'a'), 72)
    expect(taskOf(el, 'b').start).toBe('2026-03-02')
    expect(seen).toHaveLength(0)
  })

  it('updateTasks：含 start/end 变更时触发；仅改其它字段不触发', () => {
    const el = mount({
      'auto-schedule': '',
      tasks: JSON.stringify([
        { id: 'd', name: 'D', start: '2026-03-02', end: '2026-03-06' },
        { id: 't', name: 'T', start: '2026-03-02', end: '2026-03-04', dependencies: [{ id: 'd' }] },
      ]),
    })
    const seen = watchReschedule(el)
    // 挂载即开 auto-schedule → 首次 update 已规整（t 前推到 03-07）
    expect(taskOf(el, 't').start).toBe('2026-03-07')
    expect(el.updateTasks([{ id: 't', progress: 50 }])).toBe(1)
    expect(seen).toHaveLength(0)
    expect(taskOf(el, 't').start).toBe('2026-03-07')
    // 再改回违约日期 → 触发联动前推
    expect(el.updateTasks([{ id: 't', start: '2026-03-01', end: '2026-03-02' }])).toBe(1)
    expect(seen).toEqual([['t']])
    expect(taskOf(el, 't').start).toBe('2026-03-07')
  })

  it('addDependency 成功后触发联动前推', () => {
    const el = mount({
      'auto-schedule': '',
      tasks: JSON.stringify([
        { id: 'd', name: 'D', start: '2026-03-02', end: '2026-03-06' },
        { id: 't', name: 'T', start: '2026-03-01', end: '2026-03-02' },
      ]),
    })
    const seen = watchReschedule(el)
    expect(el.addDependency('t', { id: 'd' })).toBe(true)
    expect(taskOf(el, 't').start).toBe('2026-03-07')
    expect(taskOf(el, 't').end).toBe('2026-03-08')
    expect(seen).toEqual([['t']])
  })

  it('updateDependency 约束收紧后触发联动前推', () => {
    const el = mount({
      'auto-schedule': '',
      tasks: JSON.stringify([
        { id: 'd1', name: 'D1', start: '2026-03-02', end: '2026-03-04' },
        { id: 'd2', name: 'D2', start: '2026-03-10', end: '2026-03-12' },
        { id: 't', name: 'T', start: '2026-03-05', end: '2026-03-06', dependencies: [{ id: 'd1' }] },
      ]),
    })
    const seen = watchReschedule(el)
    expect(el.updateDependency('t', { id: 'd1' }, { id: 'd2' })).toBe(true)
    expect(taskOf(el, 't').start).toBe('2026-03-13')
    expect(taskOf(el, 't').end).toBe('2026-03-14')
    expect(seen).toEqual([['t']])
  })

  it('多前置取最靠后约束（fs 需 03-11 vs ss 需 03-20 → 取 03-20）', () => {
    const el = mount({
      'auto-schedule': '',
      tasks: JSON.stringify([
        { id: 'p1', name: 'P1', start: '2026-03-08', end: '2026-03-10' },
        { id: 'p2', name: 'P2', start: '2026-03-20', end: '2026-03-22' },
        {
          id: 't',
          name: 'T',
          start: '2026-03-01',
          end: '2026-03-02',
          dependencies: [
            { id: 'p1', type: 'fs' },
            { id: 'p2', type: 'ss' },
          ],
        },
      ]),
    })
    el.updateTasks([{ id: 'p2', start: '2026-03-20', end: '2026-03-22' }])
    expect(taskOf(el, 't').start).toBe('2026-03-20')
  })

  it('依赖成环：跳过排程（数据不推远、零 reschedule 事件）', () => {
    const el = mount({
      'auto-schedule': '',
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-02', dependencies: [{ id: 'b' }] },
        { id: 'b', name: 'B', start: '2026-03-02', end: '2026-03-02', dependencies: [{ id: 'a' }] },
      ]),
    })
    const seen = watchReschedule(el)
    el.updateTasks([{ id: 'a', start: '2026-03-02', end: '2026-03-02' }])
    expect(taskOf(el, 'a').start).toBe('2026-03-02')
    expect(taskOf(el, 'b').start).toBe('2026-03-02')
    expect(seen).toEqual([])
  })

  it('带时间精度任务参与排程时保持日期时间格式', () => {
    const el = mount({
      'auto-schedule': '',
      tasks: JSON.stringify([
        { id: 'd', name: 'D', start: '2026-03-02 08:00', end: '2026-03-02 12:00' },
        { id: 't', name: 'T', start: '2026-03-02 06:00', end: '2026-03-02 07:00', dependencies: [{ id: 'd' }] },
      ]),
    })
    el.updateTasks([{ id: 'd', start: '2026-03-02 08:00', end: '2026-03-02 12:00' }])
    expect(taskOf(el, 't').start).toBe('2026-03-02 12:00')
    expect(taskOf(el, 't').end).toBe('2026-03-02 13:00')
  })

  it('摘要作前置：按后代聚合区间约束（忽略摘要自身 date 字段）', () => {
    const el = mount({
      'auto-schedule': '',
      tasks: JSON.stringify([
        {
          id: 's',
          name: 'S',
          start: '2026-03-02',
          end: '2026-03-06',
          type: 'summary',
          children: [{ id: 'c1', name: 'C1', start: '2026-03-02', end: '2026-03-10' }],
        },
        { id: 't', name: 'T', start: '2026-03-01', end: '2026-03-02', dependencies: [{ id: 's' }] },
      ]),
    })
    // 聚合 end = 03-10（含端 → 右缘 03-11）→ t.start = 03-11（非摘要自身 end 03-06 的 03-07）
    expect(taskOf(el, 't').start).toBe('2026-03-11')
  })

  it('运行期开启 auto-schedule：立即规整既存违约一次', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'd', name: 'D', start: '2026-03-02', end: '2026-03-06' },
        { id: 't', name: 'T', start: '2026-03-01', end: '2026-03-02', dependencies: [{ id: 'd' }] },
      ]),
    })
    expect(taskOf(el, 't').start, '未开启前不动').toBe('2026-03-01')
    el.setAttribute('auto-schedule', '')
    expect(taskOf(el, 't').start, '开启后立即前推').toBe('2026-03-07')
  })
})

describe('OASGantt 框选多任务（marquee）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  const TASKS = JSON.stringify([
    { id: 'x', name: 'X', start: '2026-03-02', end: '2026-03-06' },
    { id: 'y', name: 'Y', start: '2026-03-09', end: '2026-03-13' },
    { id: 'z', name: 'Z', start: '2026-03-16', end: '2026-03-20' },
  ])

  function side(el: OASGantt): HTMLElement {
    return shadowOf(el).querySelector<HTMLElement>('.side-body')!
  }
  function body(el: OASGantt): HTMLElement {
    return shadowOf(el).querySelector<HTMLElement>('.tbody')!
  }
  function stubSide(el: OASGantt): void {
    const s = side(el)
    stubRect(s, 0, 0, 300, 1000)
    stubProp(s, 'scrollTop', 0)
  }

  it('行带框选：选中与选框纵向相交的窗口行', () => {
    const el = mount({ tasks: TASKS })
    stubSide(el)
    marqueeGesture(side(el), [20, 10], [40, 50])
    expect(el.selection).toEqual(['x', 'y'])
    expect(shadowOf(el).querySelector('.marquee')).toBeNull()
  })

  it('拖动中渲染 .marquee 覆盖层（内联几何），松开移除', () => {
    const el = mount({ tasks: TASKS })
    stubSide(el)
    pointerAt('pointerdown', 20, 10, side(el))
    pointerAt('pointermove', 40, 50, document)
    const overlay = shadowOf(el).querySelector<HTMLElement>('.marquee')
    expect(Number.parseFloat(overlay!.style.width)).toBe(20)
    expect(Number.parseFloat(overlay!.style.height)).toBe(40)
    pointerAt('pointerup', 40, 50, document)
    expect(shadowOf(el).querySelector('.marquee')).toBeNull()
  })

  it('条相交框选：命中 .bar client rect 的任务（替换语义）', () => {
    const el = mount({ tasks: TASKS })
    stubRect(barOf(el, 'x'), 0, 0, 100, 10)
    stubRect(barOf(el, 'y'), 36, 0, 100, 10)
    stubRect(barOf(el, 'z'), 72, 0, 100, 10)
    marqueeGesture(body(el), [0, 0], [50, 40])
    expect(el.selection).toEqual(['x', 'y'])
  })

  it('Ctrl 追加：求和而非替换', () => {
    const el = mount({ tasks: TASKS })
    stubSide(el)
    el.selection = ['z']
    marqueeGesture(side(el), [20, 10], [40, 50], { ctrlKey: true })
    expect(el.selection.slice().sort()).toEqual(['x', 'y', 'z'])
  })

  it('空白单击（未拖动）清空选择', () => {
    const el = mount({ tasks: TASKS })
    stubSide(el)
    el.selection = ['x', 'y']
    marqueeGesture(side(el), [20, 10], [20, 10])
    expect(el.selection).toEqual([])
    expect(shadowOf(el).querySelector('.marquee')).toBeNull()
  })

  it('readonly：框选仍可用（查看态）', () => {
    const el = mount({ tasks: TASKS, readonly: '' })
    stubSide(el)
    marqueeGesture(side(el), [20, 10], [40, 50])
    expect(el.selection).toEqual(['x', 'y'])
  })

  it('不误触行拖拽：行上起手走重排，无 marquee 覆盖层', () => {
    const el = mount({ tasks: TASKS })
    stubSide(el)
    let reparent = 0
    el.addEventListener('oas-reparent', () => reparent++)
    const row = shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="x"]')!
    pointerAt('pointerdown', 0, 0, row)
    pointerAt('pointermove', 0, 80, document)
    pointerAt('pointerup', 0, 80, document)
    expect(reparent).toBe(1)
    expect(shadowOf(el).querySelector('.marquee')).toBeNull()
    expect(el.selection).toEqual([])
  })

  it('不误触条拖拽：条上起手走改期，无 marquee 覆盖层', () => {
    const el = mount({ tasks: TASKS })
    let changed = 0
    el.addEventListener('oas-task-change', () => changed++)
    dragSeq(barOf(el, 'x'), 72)
    expect(changed).toBe(1)
    expect(shadowOf(el).querySelector('.marquee')).toBeNull()
    expect(el.selection).toEqual([])
  })
})

describe('OASGantt 拖拽建任务（creatable 时间轴空白拖）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  const TASKS = JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-04' }])

  /** 让 dateAtClientX 可用：stub .inner 几何盒 + tbody.scrollLeft（day 档 colW=36，units[0]=03-01） */
  function setupLayout(el: OASGantt): HTMLElement {
    const tbody = shadowOf(el).querySelector<HTMLElement>('.tbody')!
    const inner = shadowOf(el).querySelector<HTMLElement>('.inner')!
    stubRect(inner, 0, 0, 4000, 200)
    stubProp(tbody, 'scrollLeft', 0)
    return tbody
  }

  it('空白拖出区间：按起止列建任务并进入重命名', () => {
    const el = mount({ tasks: TASKS, creatable: '' })
    const tbody = setupLayout(el)
    const added: GanttTaskAddDetail[] = []
    el.addEventListener('oas-task-add', ((e: CustomEvent<GanttTaskAddDetail>) => {
      added.push(e.detail)
    }) as EventListener)
    marqueeGesture(tbody, [2 * 36 + 5, 10], [4 * 36 + 5, 10])
    expect(added).toHaveLength(1)
    const t = taskOf(el, added[0]!.id)
    expect(t.start).toBe('2026-03-03')
    expect(t.end).toBe('2026-03-05')
    expect(shadowOf(el).querySelectorAll('.rename-input').length).toBe(1)
  })

  it('反向拖（从右向左）：起止取 min/max，跨度一致且不触发 start>end 自愈告警', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const el = mount({ tasks: TASKS, creatable: '' })
      const tbody = setupLayout(el)
      const added: string[] = []
      el.addEventListener('oas-task-add', ((e: CustomEvent<GanttTaskAddDetail>) => {
        added.push(e.detail.id)
      }) as EventListener)
      marqueeGesture(tbody, [4 * 36 + 5, 10], [2 * 36 + 5, 10])
      expect(added).toHaveLength(1)
      const t = taskOf(el, added[0]!)
      expect(t.start).toBe('2026-03-03')
      expect(t.end).toBe('2026-03-05')
      // 若按原始落点顺序写（start > end），清洗层会自愈交换并告警一次——断言无此告警
      expect(warn.mock.calls.filter((c) => String(c[0]).includes('颠倒')).length).toBe(0)
    } finally {
      warn.mockRestore()
    }
  })

  it('同格拖 → 1 天（end = start）', () => {
    const el = mount({ tasks: TASKS, creatable: '' })
    const tbody = setupLayout(el)
    const added: string[] = []
    el.addEventListener('oas-task-add', ((e: CustomEvent<GanttTaskAddDetail>) => {
      added.push(e.detail.id)
    }) as EventListener)
    marqueeGesture(tbody, [2 * 36 + 5, 10], [2 * 36 + 11, 10])
    expect(added).toHaveLength(1)
    const t = taskOf(el, added[0]!)
    expect(t.start).toBe('2026-03-03')
    expect(t.end).toBe('2026-03-03')
  })

  it('非 creatable：时间轴空白拖走框选，不建任务', () => {
    const el = mount({ tasks: TASKS })
    const tbody = setupLayout(el)
    let added = 0
    el.addEventListener('oas-task-add', () => added++)
    marqueeGesture(tbody, [10, 10], [200, 60])
    expect(added).toBe(0)
    expect(el.tasks).toHaveLength(1)
  })

  it('readonly + creatable：拖拽不建任务', () => {
    const el = mount({ tasks: TASKS, creatable: '', readonly: '' })
    const tbody = setupLayout(el)
    let added = 0
    el.addEventListener('oas-task-add', () => added++)
    marqueeGesture(tbody, [10, 10], [200, 60])
    expect(added).toBe(0)
    expect(el.tasks).toHaveLength(1)
  })

  it('无布局（.inner 宽 0）：拖拽不建任务', () => {
    const el = mount({ tasks: TASKS, creatable: '' })
    const tbody = shadowOf(el).querySelector<HTMLElement>('.tbody')!
    let added = 0
    el.addEventListener('oas-task-add', () => added++)
    marqueeGesture(tbody, [10, 10], [200, 10])
    expect(added).toBe(0)
  })

  it('creatable 下空白单击：清空已有选择（与左侧列表一致）', () => {
    const el = mount({ tasks: TASKS, creatable: '' })
    const tbody = setupLayout(el)
    el.selection = ['a']
    let changed = 0
    el.addEventListener('oas-selection-change', () => changed++)
    marqueeGesture(tbody, [50, 10], [50, 10])
    expect(el.selection).toEqual([])
    expect(changed).toBe(1)
    expect(el.tasks).toHaveLength(1)
  })

  it('拖拽建任务中按 Esc：取消手势、不建任务、移除覆盖层', () => {
    const el = mount({ tasks: TASKS, creatable: '' })
    const tbody = setupLayout(el)
    let added = 0
    el.addEventListener('oas-task-add', () => added++)
    const down = new PointerEvent('pointerdown', { bubbles: true, composed: true, pointerId: 1, button: 0 })
    Object.defineProperty(down, 'clientX', { value: 2 * 36 + 5 })
    Object.defineProperty(down, 'clientY', { value: 10 })
    tbody.dispatchEvent(down)
    const move = new PointerEvent('pointermove', { bubbles: true, composed: true, pointerId: 1 })
    Object.defineProperty(move, 'clientX', { value: 5 * 36 + 5 })
    Object.defineProperty(move, 'clientY', { value: 10 })
    document.dispatchEvent(move)
    expect(shadowOf(el).querySelectorAll('.marquee').length).toBe(1)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true, pointerId: 1 }))
    expect(added, 'Esc 后不应建任务').toBe(0)
    expect(shadowOf(el).querySelector('.marquee')).toBeNull()
  })

  it('触屏（pointerType=touch）：时间轴空白拖不建任务、不框选（留给原生滚动）', () => {
    const el = mount({ tasks: TASKS, creatable: '' })
    const tbody = setupLayout(el)
    let added = 0
    el.addEventListener('oas-task-add', () => added++)
    const opt = { bubbles: true, composed: true, pointerId: 1, button: 0, pointerType: 'touch' }
    const down = new PointerEvent('pointerdown', opt)
    Object.defineProperty(down, 'clientX', { value: 2 * 36 + 5 })
    Object.defineProperty(down, 'clientY', { value: 10 })
    tbody.dispatchEvent(down)
    const move = new PointerEvent('pointermove', opt)
    Object.defineProperty(move, 'clientX', { value: 5 * 36 + 5 })
    Object.defineProperty(move, 'clientY', { value: 10 })
    document.dispatchEvent(move)
    document.dispatchEvent(new PointerEvent('pointerup', opt))
    expect(added).toBe(0)
    expect(shadowOf(el).querySelector('.marquee')).toBeNull()
  })
})

describe('OASGantt 依赖 lag/lead', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  /** 前置 d（03-02..03-06，右缘 03-07）+ 后继 t（03-01..03-02，工期 2 天）单一依赖 */
  const pair = (dep: Record<string, unknown>): string =>
    JSON.stringify([
      { id: 'd', name: 'D', start: '2026-03-02', end: '2026-03-06' },
      { id: 't', name: 'T', start: '2026-03-01', end: '2026-03-02', dependencies: [dep] },
    ])

  it('sanitizeDeps：保留合法 lag；非法 lag 丢弃；lag 不参与去重键（同源同型不同 lag 仍去重）', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02' },
        {
          id: 'b',
          name: 'B',
          start: '2026-03-03',
          end: '2026-03-04',
          dependencies: [
            { id: 'a', type: 'fs', lag: 2 },
            { id: 'a', type: 'fs', lag: 3 }, // 同源同型 → 去重（lag 不参与键）
            { id: 'a', type: 'ss', lag: 'x' }, // 非法 lag（字符串）→ 丢弃 lag 键
          ],
        },
      ]),
    })
    expect(el.tasks.find((t) => t.id === 'b')!.dependencies).toEqual([
      { id: 'a', type: 'fs', lag: 2 },
      { id: 'a', type: 'ss' },
    ])
  })

  it('sanitizeDeps：NaN / Infinity lag 经 property 通道丢弃（有限数值才保留）', () => {
    const el = mount({})
    el.tasks = [
      { id: 'a', name: 'A', start: '2026-03-02' },
      {
        id: 'b',
        name: 'B',
        start: '2026-03-03',
        end: '2026-03-04',
        dependencies: [
          { id: 'a', type: 'fs', lag: Number.NaN },
          { id: 'a', type: 'ss', lag: Number.POSITIVE_INFINITY },
          { id: 'a', type: 'ff', lag: -1.5 },
        ],
      },
    ]
    expect(el.tasks.find((t) => t.id === 'b')!.dependencies).toEqual([
      { id: 'a', type: 'fs' },
      { id: 'a', type: 'ss' },
      { id: 'a', type: 'ff', lag: -1.5 },
    ])
  })

  it('fs + 正 lag：后继起点 = 前置右缘 + lag 天（工期不变）', () => {
    const el = mount({ 'auto-schedule': '', tasks: pair({ id: 'd', type: 'fs', lag: 2 }) })
    // d 右缘 03-07 + 2 天 = 03-09；工期 2 天 → end 03-10
    expect(taskOf(el, 't').start).toBe('2026-03-09')
    expect(taskOf(el, 't').end).toBe('2026-03-10')
  })

  it('ss + 正 lag：后继起点 = 前置起点 + lag 天', () => {
    const el = mount({ 'auto-schedule': '', tasks: pair({ id: 'd', type: 'ss', lag: 2 }) })
    // d 起点 03-02 + 2 天 = 03-04；工期 2 天 → end 03-05
    expect(taskOf(el, 't').start).toBe('2026-03-04')
    expect(taskOf(el, 't').end).toBe('2026-03-05')
  })

  it('ff + 正 lag：后继右缘 = 前置右缘 + lag 天', () => {
    const el = mount({ 'auto-schedule': '', tasks: pair({ id: 'd', type: 'ff', lag: 2 }) })
    // d 右缘 03-07 + 2 天 = 03-09（后继右缘）→ 起点 = 03-09 − 工期 2 = 03-07；end 数据（含端）= 03-08
    expect(taskOf(el, 't').start).toBe('2026-03-07')
    expect(taskOf(el, 't').end).toBe('2026-03-08')
  })

  it('sf + 正 lag：后继右缘 = 前置起点 + lag 天', () => {
    const el = mount({ 'auto-schedule': '', tasks: pair({ id: 'd', type: 'sf', lag: 2 }) })
    // d 起点 03-02 + 2 天 = 03-04（后继右缘）→ 起点 = 03-04 − 工期 2 = 03-02；end 数据（含端）= 03-03
    expect(taskOf(el, 't').start).toBe('2026-03-02')
    expect(taskOf(el, 't').end).toBe('2026-03-03')
  })

  it('负 lag（lead）：约束更松（允许重叠），前推距离小于 lag=0', () => {
    const zero = mount({ 'auto-schedule': '', tasks: pair({ id: 'd', type: 'fs', lag: 0 }) })
    expect(taskOf(zero, 't').start, 'lag=0 → 03-07').toBe('2026-03-07')
    const lead = mount({ 'auto-schedule': '', tasks: pair({ id: 'd', type: 'fs', lag: -2 }) })
    // lead 2 天：右缘 03-07 − 2 天 = 03-05，早于 lag=0 的 03-07（约束更松）；工期 2 天 → end 03-06
    expect(taskOf(lead, 't').start).toBe('2026-03-05')
    expect(taskOf(lead, 't').end).toBe('2026-03-06')
  })

  it('lag 安全域：极大有限 lag（1e8 天）+ auto-schedule 不抛 RangeError（hour 精度走 fmtIso/Intl 崩溃路径）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      // 旧实现：1e8 × DAY_MS = 8.64e15 恰在 Date 合法域边缘（Number.isFinite 放行），
      // 排程叠加真实日期后超域 → Invalid Date → fmtIso → Intl.formatToParts 抛 RangeError（白屏）
      const el = mount({
        'auto-schedule': '',
        tasks: JSON.stringify([
          { id: 'd', name: 'D', start: '2026-03-02 08:00', end: '2026-03-02 12:00' },
          {
            id: 't',
            name: 'T',
            start: '2026-03-03 09:00',
            end: '2026-03-03 10:00',
            dependencies: [{ id: 'd', lag: 1e8 }],
          },
        ]),
      })
      // 挂载即清洗：越域 lag 丢弃为无 lag（依赖保留）；fs 约束本已满足 → 数据原样
      expect(taskOf(el, 't').dependencies).toEqual([{ id: 'd' }])
      expect(taskOf(el, 't').start).toBe('2026-03-03 09:00')
      // 命令式改期触发联动前推：前置右缘 03-02 12:00（fmtIso 正常，不产生 Invalid Date）
      expect(() => el.updateTask('t', { start: '2026-03-01 09:00', end: '2026-03-01 10:00' })).not.toThrow()
      expect(taskOf(el, 't').start).toBe('2026-03-02 12:00')
      expect(taskOf(el, 't').end).toBe('2026-03-02 13:00')
      // 组件可渲染（非白屏）
      expect(barOf(el, 't').getAttribute('data-id')).toBe('t')
    } finally {
      warn.mockRestore()
    }
  })

  it('lag 安全域：日精度极大 lag（1e9 天）属性通道清洗为无 lag，排程产出合法日期（不写 NaN 数据串）', () => {
    const el = mount({
      'auto-schedule': '',
      tasks: JSON.stringify([
        { id: 'd', name: 'D', start: '2026-03-02', end: '2026-03-06' },
        { id: 't', name: 'T', start: '2026-03-01', end: '2026-03-02', dependencies: [{ id: 'd', lag: 1e9 }] },
      ]),
    })
    const t = taskOf(el, 't')
    expect(t.dependencies).toEqual([{ id: 'd' }])
    // lag 清洗为 0 → 前推到前置右缘 03-07（工期 2 天 → end 03-08）；
    // 旧实现在此写出 NaN-NaN-NaN 数据串（toISODate(Invalid Date)）
    expect(t.start).toBe('2026-03-07')
    expect(t.end).toBe('2026-03-08')
    expect(t.start, '不产生 Invalid Date 数据串').not.toContain('NaN')
    expect(barOf(el, 't').getAttribute('data-id')).toBe('t')
  })

  it('lag 安全域：1e7 天（旧上限放行）按 0 处理——不写 5 位年份、回写不丢任务、属性通道告警一次', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const el = mount({
        'auto-schedule': '',
        tasks: JSON.stringify([
          { id: 'd', name: 'D', start: '2026-03-02', end: '2026-03-06' },
          {
            id: 't',
            name: 'T',
            start: '2026-03-01',
            end: '2026-03-02',
            dependencies: [{ id: 'd', type: 'fs', lag: 1e7 }],
          },
        ]),
      })
      const t = taskOf(el, 't')
      // 旧上限 1e15 ms（≈1.15e7 天）放行 1e7 天 → 2026 + 27397 年 = 29405（5 位年份）
      expect(t.dependencies).toEqual([{ id: 'd', type: 'fs' }])
      expect(t.start).toBe('2026-03-07')
      expect(t.start, '不写出 5 位年份（旧实现 29405-…）').not.toMatch(/^\d{5}-/)
      // 属性通道越域告警一次（实例级去重）
      const msgs = (): string[] => warn.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('超出安全域'))
      expect(msgs().length).toBe(1)
      expect(msgs()[0]).toContain('lag=10000000')
      el.requestUpdate()
      expect(msgs().length, '重渲染不重复告警').toBe(1)
      // 回写：旧实现 5 位年份不能被 parseTaskDate 回读 → 清洗层静默丢任务
      el.tasks = el.tasks
      expect(el.tasks.map((x) => x.id).sort()).toEqual(['d', 't'])
      expect(taskOf(el, 't').start).toBe('2026-03-07')
    } finally {
      warn.mockRestore()
    }
  })

  it('lag 安全域：1e8 / 1e10 天仍按 0 处理且回写不崩（不写 5 位年份）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const el = mount({
        'auto-schedule': '',
        tasks: JSON.stringify([
          { id: 'd', name: 'D', start: '2026-03-02', end: '2026-03-06' },
          {
            id: 't',
            name: 'T',
            start: '2026-03-01',
            end: '2026-03-02',
            dependencies: [
              { id: 'd', type: 'ss', lag: 1e8 },
              { id: 'd', type: 'ff', lag: 1e10 },
            ],
          },
        ]),
      })
      expect(taskOf(el, 't').dependencies).toEqual([
        { id: 'd', type: 'ss' },
        { id: 'd', type: 'ff' },
      ])
      expect(() => {
        el.tasks = el.tasks
      }).not.toThrow()
      expect(el.tasks.map((x) => x.id).sort()).toEqual(['d', 't'])
      for (const x of el.tasks) expect(x.start).not.toMatch(/^\d{5}-/)
    } finally {
      warn.mockRestore()
    }
  })

  it('lag 安全域：写回结果必须可回读——边界年份（9999）叠加越界时不写 5 位年份、回写不丢任务', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const el = mount({
        'auto-schedule': '',
        tasks: JSON.stringify([
          { id: 'd', name: 'D', start: '9999-12-01', end: '9999-12-10' },
          {
            id: 't',
            name: 'T',
            start: '9999-12-01',
            end: '9999-12-02',
            dependencies: [{ id: 'd', type: 'fs', lag: 10000 }], // 安全域内，但叠加 9999 年后为 5 位年份
          },
        ]),
      })
      // 越界写回被拒（不写 10027-…），数据保持可回读
      expect(taskOf(el, 't').start).toBe('9999-12-01')
      expect(taskOf(el, 't').start).not.toMatch(/^\d{5}-/)
      el.tasks = el.tasks
      expect(el.tasks.map((x) => x.id).sort()).toEqual(['d', 't'])
      for (const x of el.tasks) expect(x.start).not.toMatch(/^\d{5}-/)
    } finally {
      warn.mockRestore()
    }
  })

  it('lag 安全域：命令式 addDependency / updateDependency 传 1e308/1e10/Infinity/NaN 不抛且结果合法', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const el = mount({
        'auto-schedule': '',
        tasks: JSON.stringify([
          { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-03' },
          { id: 'b', name: 'B', start: '2026-03-04', end: '2026-03-05' },
        ]),
      })
      // a 右缘 03-04 = b 起点：fs 约束已满足（联动不改日期），聚焦 lag 清洗口径
      expect(() => el.addDependency('b', { id: 'a', lag: 1e308 })).not.toThrow()
      expect(el.tasks.find((t) => t.id === 'b')!.dependencies).toEqual([{ id: 'a', type: 'fs' }])
      expect(() => el.addDependency('b', { id: 'a', type: 'ss', lag: 1e10 })).not.toThrow()
      expect(() => el.addDependency('b', { id: 'a', type: 'ff', lag: Number.POSITIVE_INFINITY })).not.toThrow()
      expect(() => el.addDependency('b', { id: 'a', type: 'sf', lag: Number.NaN })).not.toThrow()
      expect(el.tasks.find((t) => t.id === 'b')!.dependencies).toEqual([
        { id: 'a', type: 'fs' },
        { id: 'a', type: 'ss' },
        { id: 'a', type: 'ff' },
        { id: 'a', type: 'sf' },
      ])
      // 命令式通道告警一次（warnOnce key = lag:<taskId>，同任务去重）
      expect(warn.mock.calls.some((c) => String(c[0]).includes('addDependency 的 lag'))).toBe(true)
      // updateDependency：越域 to.lag → 回退继承原 lag（fs 无原 lag → 不落 lag 键）
      expect(() => el.updateDependency('b', { id: 'a', type: 'fs' }, { id: 'a', type: 'fs', lag: 1e10 })).not.toThrow()
      expect(el.tasks.find((t) => t.id === 'b')!.dependencies![0]).toEqual({ id: 'a', type: 'fs' })
      // 正常 lag 命令式通道不受影响
      expect(el.updateDependency('b', { id: 'a', type: 'fs' }, { id: 'a', type: 'fs', lag: 3 })).toBe(true)
      expect(el.tasks.find((t) => t.id === 'b')!.dependencies![0]).toEqual({ id: 'a', type: 'fs', lag: 3 })
    } finally {
      warn.mockRestore()
    }
  })

  it('lag 安全域：正常 lag（±3）属性通道不受影响', () => {
    const lag3 = mount({
      'auto-schedule': '',
      tasks: JSON.stringify([
        { id: 'd', name: 'D', start: '2026-03-02', end: '2026-03-06' },
        { id: 't', name: 'T', start: '2026-03-01', end: '2026-03-02', dependencies: [{ id: 'd', lag: 3 }] },
      ]),
    })
    expect(taskOf(lag3, 't').dependencies).toEqual([{ id: 'd', lag: 3 }])
    // d 右缘 03-07 + 3 天 = 03-10；工期 2 天（03-01..03-02 含端）→ end 03-11
    expect(taskOf(lag3, 't').start).toBe('2026-03-10')
    expect(taskOf(lag3, 't').end).toBe('2026-03-11')
    const lead3 = mount({
      'auto-schedule': '',
      tasks: JSON.stringify([
        { id: 'd', name: 'D', start: '2026-03-10', end: '2026-03-12' },
        { id: 't', name: 'T', start: '2026-03-01', end: '2026-03-02', dependencies: [{ id: 'd', lag: -3 }] },
      ]),
    })
    expect(taskOf(lead3, 't').dependencies).toEqual([{ id: 'd', lag: -3 }])
    // d 右缘 03-13 − 3 天 = 03-10（lead 约束更松）；工期 2 天 → end 03-11
    expect(taskOf(lead3, 't').start).toBe('2026-03-10')
    expect(taskOf(lead3, 't').end).toBe('2026-03-11')
  })

  it('addDependency：透传 lag；缺省不写 lag；同源同型不同 lag 仍视为重复', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-03' },
        { id: 'b', name: 'B', start: '2026-03-04', end: '2026-03-05' },
      ]),
    })
    expect(el.addDependency('b', { id: 'a', lag: 3 })).toBe(true)
    expect(el.tasks.find((t) => t.id === 'b')!.dependencies).toEqual([{ id: 'a', type: 'fs', lag: 3 }])
    // 同源同型（lag 不参与去重键）→ false，不追加
    expect(el.addDependency('b', { id: 'a', lag: 5 })).toBe(false)
    expect(el.tasks.find((t) => t.id === 'b')!.dependencies).toHaveLength(1)
    // 缺省 lag 不写键
    expect(el.addDependency('b', { id: 'a', type: 'ss' })).toBe(true)
    expect(el.tasks.find((t) => t.id === 'b')!.dependencies).toEqual([
      { id: 'a', type: 'fs', lag: 3 },
      { id: 'a', type: 'ss' },
    ])
  })

  it('updateDependency：to.lag 缺省继承 from.lag；显式覆盖；无变化（含 lag）返回 false', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-03' },
        { id: 'b', name: 'B', start: '2026-03-04', end: '2026-03-05' },
        {
          id: 'c',
          name: 'C',
          start: '2026-03-06',
          end: '2026-03-07',
          dependencies: [{ id: 'a', type: 'ss', lag: 4 }],
        },
      ]),
    })
    // 缺省继承 from.lag=4
    expect(el.updateDependency('c', { id: 'a', type: 'ss' }, { id: 'b' })).toBe(true)
    expect(el.tasks.find((t) => t.id === 'c')!.dependencies).toEqual([{ id: 'b', type: 'ss', lag: 4 }])
    // 无变化（含 lag 一致）→ false
    expect(el.updateDependency('c', { id: 'b', type: 'ss' }, { id: 'b', type: 'ss', lag: 4 })).toBe(false)
    // lag 变化 → true
    expect(el.updateDependency('c', { id: 'b', type: 'ss' }, { id: 'b', type: 'ss', lag: 7 })).toBe(true)
    expect(el.tasks.find((t) => t.id === 'c')!.dependencies).toEqual([{ id: 'b', type: 'ss', lag: 7 }])
    // 显式 to.lag 覆盖继承
    expect(el.updateDependency('c', { id: 'b', type: 'ss' }, { id: 'a', type: 'fs', lag: -1 })).toBe(true)
    expect(el.tasks.find((t) => t.id === 'c')!.dependencies).toEqual([{ id: 'a', type: 'fs', lag: -1 }])
  })

  it('duplicateTask：克隆保留依赖 lag', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'q', name: 'Q', start: '2026-02-01' },
        { id: 'p', name: 'P', start: '2026-03-02', end: '2026-03-06', dependencies: [{ id: 'q', lag: 2 }] },
      ]),
    })
    const newId = el.duplicateTask('p')!
    expect(el.tasks.find((t) => t.id === newId)!.dependencies).toEqual([{ id: 'q', lag: 2 }])
  })

  it('连线命中路径：lag>0 附「lag N 天」+ data-lag；lag<0 附「lead N 天」；0 不附', () => {
    const mk = (lag?: number): OASGantt =>
      mount({
        tasks: JSON.stringify([
          { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-06' },
          {
            id: 'b',
            name: 'B',
            start: '2026-03-09',
            end: '2026-03-13',
            dependencies: [lag === undefined ? { id: 'a' } : { id: 'a', lag }],
          },
        ]),
      })
    const lag2 = mk(2)
    const hit2 = shadowOf(lag2).querySelector<SVGPathElement>('.link-hit[data-from="b"][data-to="a"]')!
    expect(hit2.getAttribute('data-lag')).toBe('2')
    expect(hit2.getAttribute('aria-label')).toContain('滞后 2 天')

    const lead1 = mk(-1)
    const hitLead = shadowOf(lead1).querySelector<SVGPathElement>('.link-hit[data-from="b"][data-to="a"]')!
    expect(hitLead.getAttribute('data-lag')).toBe('-1')
    expect(hitLead.getAttribute('aria-label')).toContain('提前 1 天')

    const none = mk()
    const hitNone = shadowOf(none).querySelector<SVGPathElement>('.link-hit[data-from="b"][data-to="a"]')!
    expect(hitNone.getAttribute('data-lag')).toBeNull()
    expect(hitNone.getAttribute('aria-label') ?? '').not.toMatch(/lag|lead/)
  })

  it('极大有限 lag（×DAY_MS 溢出）被丢弃，组件不崩（无 Invalid Date）', () => {
    const el = mount({
      'auto-schedule': '',
      tasks: JSON.stringify([
        { id: 'd', name: 'D', start: '2026-03-02', end: '2026-03-06' },
        { id: 't', name: 'T', start: '2026-03-09', end: '2026-03-10', dependencies: [{ id: 'd', lag: 1e308 }] },
      ]),
    })
    // lag 被清洗丢弃 → 依赖退化为无 lag；渲染/排程均正常
    expect(el.tasks.find((x) => x.id === 't')!.dependencies![0]!.lag).toBeUndefined()
    expect(barOf(el, 't').getAttribute('data-id')).toBe('t')
  })

  it('连线 lag 可见标签：非 0 渲染 .link-label（+N/−N），0 不渲染', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-06' },
        { id: 'b', name: 'B', start: '2026-03-09', end: '2026-03-13', dependencies: [{ id: 'a', lag: 2 }] },
        { id: 'c', name: 'C', start: '2026-03-16', end: '2026-03-18', dependencies: [{ id: 'b' }] },
      ]),
    })
    const labels = [...shadowOf(el).querySelectorAll('text.link-label')].map((t) => t.textContent)
    expect(labels).toEqual(['+2'])
  })
})

describe('OASGantt updateDependency：lag 归零删键', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('lag 2 → 显式 0：依赖对象无 lag 键（不留 lag: 0）；缺省继承仍保留既有 lag', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-03' },
        { id: 'b', name: 'B', start: '2026-03-04', end: '2026-03-05', dependencies: [{ id: 'a', lag: 2 }] },
      ]),
    })
    const depOf = (): GanttTask['dependencies'] => taskOf(el, 'b').dependencies

    expect(depOf()).toEqual([{ id: 'a', lag: 2 }])
    // 显式清零 → 删键（不是写 lag: 0）
    expect(el.updateDependency('b', { id: 'a', lag: 2 }, { id: 'a', lag: 0 })).toBe(true)
    expect('lag' in depOf()![0]!).toBe(false)
    expect(depOf()).toEqual([{ id: 'a', type: 'fs' }])
    expect(JSON.stringify(el.tasks.find((t) => t.id === 'b')!.dependencies)).not.toContain('lag')

    // 缺省继承（既有 lag=2）→ 仍保留 lag 键
    expect(el.updateDependency('b', { id: 'a' }, { id: 'a', lag: 2 })).toBe(true)
    expect(depOf()).toEqual([{ id: 'a', type: 'fs', lag: 2 }])

    // 再清零 → 再次删键
    expect(el.updateDependency('b', { id: 'a' }, { id: 'a', lag: 0 })).toBe(true)
    expect('lag' in depOf()![0]!).toBe(false)
  })
})

describe('OASGantt 行名列自定义模板（template[slot="row"]）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  function mountTpl(): OASGantt {
    const el = new OASGantt()
    const tpl = document.createElement('template')
    tpl.setAttribute('slot', 'row')
    tpl.innerHTML = `<span data-task-name></span><span class="owner"></span><input class="owner-edit" />`
    el.appendChild(tpl)
    el.setAttribute(
      'tasks',
      JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-04', owner: '张三' }]),
    )
    document.body.appendChild(el)
    return el
  }

  it('模板克隆进每行、[data-task-name] 自动填名、自定义字段可渲染', () => {
    const el = mountTpl()
    const name = shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="a"] .name')!
    expect(name.querySelector('[data-task-name]')!.textContent).toBe('A')
    expect(name.querySelectorAll('.owner-edit').length).toBe(1)
    // 宿主可读自定义字段 owner 渲染
    const task = el.tasks.find((t) => t.id === 'a') as Record<string, unknown>
    expect(task.owner).toBe('张三')
  })

  it('模板内交互控件不被行拖拽/选中劫持（pointerdown/keydown 守卫）', () => {
    const el = mountTpl()
    const input = shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="a"] .owner-edit')!
    let sel = 0
    el.addEventListener('oas-selection-change', () => sel++)
    let reparent = 0
    el.addEventListener('oas-reparent', () => reparent++)
    const down = new PointerEvent('pointerdown', { bubbles: true, composed: true, pointerId: 1, button: 0 })
    Object.defineProperty(down, 'clientX', { value: 0 })
    Object.defineProperty(down, 'clientY', { value: 0 })
    input.dispatchEvent(down)
    const move = new PointerEvent('pointermove', { bubbles: true, composed: true, pointerId: 1 })
    Object.defineProperty(move, 'clientX', { value: 0 })
    Object.defineProperty(move, 'clientY', { value: 40 })
    document.dispatchEvent(move)
    document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true, pointerId: 1 }))
    expect(sel, '模板控件上按下不应选行').toBe(0)
    expect(reparent, '模板控件上拖动不应重排').toBe(0)
  })

  it('模板存在时不绑定行内重命名（宿主自管控件）', () => {
    const el = mountTpl()
    const name = shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="a"] .name')!
    name.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, composed: true }))
    expect(shadowOf(el).querySelector('.rename-input')).toBeNull()
  })
})
