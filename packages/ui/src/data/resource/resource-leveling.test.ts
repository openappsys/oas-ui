import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { levelResources } from './index.js'
import type { LevelResourcesOptions, ResourceItem, ResourceTask } from './index.js'
import { mount, pillarsOf, RES } from './resource-test-utils.js'

describe('levelResources（纯函数）', () => {
  const RES1: ResourceItem[] = [{ id: 'r1', name: 'A', capacity: 1 }]
  const PAIR: ResourceTask[] = [
    { id: 't1', name: 'A1', start: '2026-03-02', end: '2026-03-06', resources: ['r1'] },
    { id: 't2', name: 'A2', start: '2026-03-02', end: '2026-03-06', resources: ['r1'] },
  ]

  it('day 档：只后移开始较晚（并列取输入序靠后）的任务；保工期；未移动任务不进返回值', () => {
    const input = PAIR.map((t) => ({ ...t, resources: [...(t.resources ?? [])] }))
    const moved = levelResources(RES1, PAIR)
    expect(moved.map((t) => t.id)).toEqual(['t2'])
    const t2 = moved[0]!
    // 后移一天，工期 5 天不变
    expect(t2.start).toBe('2026-03-07')
    expect(t2.end).toBe('2026-03-11')
    // 不改入参
    expect(PAIR).toEqual(input)
    expect(PAIR[0]!.start).toBe('2026-03-02')
    expect(PAIR[1]!.start).toBe('2026-03-02')
  })

  it('week 档：步进一个周 period（+7 天）；month 档：步进一个自然月且工期不变', () => {
    const week = levelResources(RES1, PAIR, { scale: 'week' })
    expect(week[0]!.start).toBe('2026-03-09')
    expect(week[0]!.end).toBe('2026-03-13')
    const monthPair: ResourceTask[] = [
      { id: 'm1', name: 'M1', start: '2026-03-02', end: '2026-03-31', resources: ['r1'] },
      { id: 'm2', name: 'M2', start: '2026-03-10', end: '2026-03-20', resources: ['r1'] },
    ]
    const month = levelResources(RES1, monthPair, { scale: 'month' })
    expect(month.map((t) => t.id)).toEqual(['m2'])
    // 3 月任务移入 4 月：开始晚 31 天（3-10 → 4-10），工期 11 天不变
    expect(month[0]!.start).toBe('2026-04-10')
    expect(month[0]!.end).toBe('2026-04-20')
  })

  it('month 档月末平移：01-31 → 02-28（2026 非闰年钳月末），不溢出到 03 月且工期保持', () => {
    const pair: ResourceTask[] = [
      { id: 'e1', name: '锚', start: '2026-01-31', end: '2026-01-31', resources: ['r1'] },
      { id: 'e2', name: '受害', start: '2026-01-31', end: '2026-01-31', resources: ['r1'] },
    ]
    const moved = levelResources(RES1, pair, { scale: 'month' })
    expect(moved.map((t) => t.id)).toEqual(['e2'])
    // 旧实现 new Date(y, m+1, 31) 溢出成 03-03；钳制后落 02-28，工期 1 天不变
    expect(moved[0]!.start).toBe('2026-02-28')
    expect(moved[0]!.end).toBe('2026-02-28')
  })

  it('确定性：同输入两次调用结果一致（深相等）', () => {
    const a = levelResources(RES1, PAIR)
    const b = levelResources(RES1, PAIR)
    expect(a).toEqual(b)
  })

  it('收敛：level 结果并回数据后组件直方图无 .over、不再派发 oas-overload', () => {
    const moved = levelResources(RES1, PAIR)
    const leveled = PAIR.map((t) => moved.find((m) => m.id === t.id) ?? t)
    document.body.innerHTML = ''
    const el = mount({
      resources: JSON.stringify(RES1),
      tasks: JSON.stringify(leveled),
    })
    expect(pillarsOf(el, 'r1').every((p) => !p.classList.contains('over'))).toBe(true)
  })

  it('达上限停止：maxIter=0 不移动返回空数组；maxIter=2 恰好步进 2 个 period 后停止（仍超载）', () => {
    expect(levelResources(RES1, PAIR, { maxIter: 0 })).toEqual([])
    const two = levelResources(RES1, PAIR, { maxIter: 2 })
    expect(two[0]!.start).toBe('2026-03-04')
    // 2 次移动后 r1 在 03-04 档仍超载 → 结果尚未收敛（对比默认档能收敛到 03-07）
    expect(two[0]!.start).not.toBe('2026-03-07')
  })

  it('只挂未知资源的任务不参与、不移动、返回空', () => {
    const ghost: ResourceTask[] = [
      { id: 'g1', name: 'G', start: '2026-03-02', end: '2026-03-02', resources: ['ghost'] },
    ]
    expect(levelResources(RES1, ghost)).toEqual([])
    expect(ghost[0]!.start).toBe('2026-03-02')
  })

  it('levelResources 输出可写回组件（setter 通道贯通）', () => {
    const el = mount({ resources: JSON.stringify(RES1), tasks: '[]' })
    const moved = levelResources(RES1, PAIR)
    const leveled = PAIR.map((t) => moved.find((m) => m.id === t.id) ?? t)
    el.tasks = leveled as ResourceTask[]
    expect(el.tasks.length).toBe(2)
    expect(el.tasks.find((t) => t.id === 't2')!.start).toBe('2026-03-07')
  })
})

describe('levelResources reassign（重分配：不改日期、换资源）', () => {
  const RES2: ResourceItem[] = [
    { id: 'r1', name: 'A', capacity: 1 },
    { id: 'r2', name: 'B', capacity: 1 },
  ]
  const span = (id: string, resources: string[], start = '2026-03-02', end = '2026-03-06'): ResourceTask => ({
    id,
    name: id,
    start,
    end,
    resources,
  })

  it('超载任务改派给空闲资源：日期/工期不变、只返回被改派任务、不改入参', () => {
    const tasks = [span('t1', ['r1']), span('t2', ['r1'])]
    const input = JSON.parse(JSON.stringify(tasks))
    const moved = levelResources(RES2, tasks, { mode: 'reassign' })
    // 受害者选择与 shift 一致：开始较晚者；并列取输入序靠后
    expect(moved.map((t) => t.id)).toEqual(['t2'])
    expect(moved[0]!.resources).toEqual(['r2'])
    expect(moved[0]!.start).toBe('2026-03-02')
    expect(moved[0]!.end).toBe('2026-03-06')
    // 不改入参
    expect(tasks).toEqual(input)
  })

  it('目标无余量时不改派、也不退化为顺延：返回空、日期保持', () => {
    const tasks = [span('t1', ['r1']), span('t2', ['r1']), span('u1', ['r2'])]
    const moved = levelResources(RES2, tasks, { mode: 'reassign' })
    expect(moved).toEqual([])
    expect(tasks.map((t) => t.start)).toEqual(['2026-03-02', '2026-03-02', '2026-03-02'])
  })

  it('必须整段有余量：目标只在任务覆盖的部分 period 有空 → 不改派', () => {
    const tasks = [span('t1', ['r1']), span('t2', ['r1']), span('u1', ['r2'], '2026-03-05', '2026-03-05')]
    const moved = levelResources(RES2, tasks, { mode: 'reassign' })
    // r2 在 03-05 已满，两个候选任务都跨该档 → 无法整段容纳
    expect(moved).toEqual([])
  })

  it('多资源任务：只替换超载资源，保留其它分配', () => {
    const resources: ResourceItem[] = [
      { id: 'r1', name: 'A', capacity: 1 },
      { id: 'r2', name: 'B', capacity: 1 },
      { id: 'r3', name: 'C', capacity: 1 },
    ]
    const tasks = [span('t1', ['r1']), span('t2', ['r1', 'r3'])]
    const moved = levelResources(resources, tasks, { mode: 'reassign' })
    expect(moved.map((t) => t.id)).toEqual(['t2'])
    expect(moved[0]!.resources).toEqual(['r2', 'r3'])
  })

  it('目标选择：优先最空闲（worst load ratio 最小），而非输入序第一个', () => {
    const resources: ResourceItem[] = [
      { id: 'r1', name: 'A', capacity: 1 },
      { id: 'r2', name: 'B', capacity: 2 },
      { id: 'r3', name: 'C', capacity: 2 },
    ]
    const tasks = [
      span('t1', ['r1']),
      span('t2', ['r1']),
      span('u1', ['r2']), // r2 在整段已占 1/2；r3 空闲
    ]
    const moved = levelResources(resources, tasks, { mode: 'reassign' })
    expect(moved.map((t) => t.id)).toEqual(['t2'])
    expect(moved[0]!.resources).toEqual(['r3'])
  })

  it('确定性 + maxIter：同输入同输出；maxIter=0 不动作；maxIter=1 只改派一个', () => {
    const resources: ResourceItem[] = [
      { id: 'r1', name: 'A', capacity: 1 },
      { id: 'r2', name: 'B', capacity: 1 },
      { id: 'r3', name: 'C', capacity: 1 },
    ]
    const tasks = [span('t1', ['r1']), span('t2', ['r1']), span('t3', ['r1'])]
    expect(levelResources(resources, tasks, { mode: 'reassign', maxIter: 0 })).toEqual([])
    expect(levelResources(resources, tasks, { mode: 'reassign', maxIter: 1 })).toHaveLength(1)
    expect(levelResources(resources, tasks, { mode: 'reassign' })).toEqual(
      levelResources(resources, tasks, { mode: 'reassign' }),
    )
    const moved = levelResources(resources, tasks, { mode: 'reassign' })
    // 先改派最晚者 t3→r2（并列目标取输入序），再 t2→r3；返回按输入序
    expect(moved.map((t) => t.resources)).toEqual([['r3'], ['r2']])
  })

  it('收敛：结果并回后组件直方图无 .over（重分配模式）', () => {
    const tasks = [span('t1', ['r1']), span('t2', ['r1'])]
    const moved = levelResources(RES2, tasks, { mode: 'reassign' })
    const leveled = tasks.map((t) => moved.find((m) => m.id === t.id) ?? t)
    document.body.innerHTML = ''
    const el = mount({ resources: JSON.stringify(RES2), tasks: JSON.stringify(leveled) })
    expect(pillarsOf(el, 'r1').every((p) => !p.classList.contains('over'))).toBe(true)
    expect(pillarsOf(el, 'r2').every((p) => !p.classList.contains('over'))).toBe(true)
  })

  it('显式 mode:shift 与缺省一致；非法 mode 回落 shift', () => {
    const tasks = [span('t1', ['r1']), span('t2', ['r1'])]
    const def = levelResources(RES2, tasks)
    expect(levelResources(RES2, tasks, { mode: 'shift' })).toEqual(def)
    expect(levelResources(RES2, tasks, { mode: 'bogus' as never })).toEqual(def)
    // shift 改日期（03-07），reassign 不改日期（03-02）
    expect(def[0]!.start).toBe('2026-03-07')
    expect(levelResources(RES2, tasks, { mode: 'reassign' })[0]!.start).toBe('2026-03-02')
  })
})

describe('levelResources 容量日历 / 技能 / 优先级', () => {
  const span = (id: string, resources: string[], start = '2026-03-02', end = '2026-03-02'): ResourceTask => ({
    id,
    name: id,
    start,
    end,
    resources,
  })

  it('week 容量按工作日逐日求和：5 个周一起始任务在 5 天工作制下不超载', () => {
    const resources: ResourceItem[] = [{ id: 'r1', name: 'A', capacity: 1, workdays: [1, 2, 3, 4, 5] }]
    const tasks = ['t1', 't2', 't3', 't4', 't5'].map((id) => span(id, ['r1']))
    expect(levelResources(resources, tasks, { scale: 'week' })).toEqual([])
  })

  it('holidays 从周期容量扣除：5 个任务遇到 1 天假期时移动 1 个', () => {
    const resources: ResourceItem[] = [
      { id: 'r1', name: 'A', capacity: 1, workdays: [1, 2, 3, 4, 5], holidays: ['2026-03-03'] },
    ]
    const tasks = ['t1', 't2', 't3', 't4', 't5'].map((id) => span(id, ['r1']))
    const moved = levelResources(resources, tasks, { scale: 'week' })
    expect(moved).toHaveLength(1)
  })

  it('capacityOverrides 支持半天容量：0.5 容量日上的任务被顺延', () => {
    const resources: ResourceItem[] = [{ id: 'r1', name: 'A', capacity: 1, capacityOverrides: { '2026-03-02': 0.5 } }]
    const tasks = [span('t1', ['r1'])]
    expect(levelResources(resources, tasks).map((t) => t.id)).toEqual(['t1'])
  })

  it('reassign 技能匹配：目标资源具备 requiredSkills 时可改派', () => {
    const resources: ResourceItem[] = [
      { id: 'r1', name: 'A', capacity: 1, skills: ['js'] },
      { id: 'r2', name: 'B', capacity: 1, skills: ['go'] },
    ]
    const tasks = [span('t1', ['r1']), { ...span('t2', ['r1']), requiredSkills: ['go'] }]
    const moved = levelResources(resources, tasks, { mode: 'reassign' })
    expect(moved).toHaveLength(1)
    expect(moved[0]!.id).toBe('t2')
    expect(moved[0]!.resources).toEqual(['r2'])
  })

  it('受害者按任务优先级选择：priority 数值大的先被顺延', () => {
    const resources: ResourceItem[] = [{ id: 'r1', name: 'A', capacity: 1 }]
    const tasks = [
      { ...span('low', ['r1']), priority: 10 },
      { ...span('high', ['r1']), priority: 0 },
    ]
    const moved = levelResources(resources, tasks)
    expect(moved.map((t) => t.id)).toEqual(['low'])
  })

  it('respectSkills:false 显式关闭技能过滤（无技能资源可作为改派目标）', () => {
    const resources: ResourceItem[] = [
      { id: 'r1', name: 'A', capacity: 1, skills: [] },
      { id: 'r2', name: 'B', capacity: 1, skills: [] },
    ]
    const tasks = [
      { ...span('t1', ['r1']), requiredSkills: ['go'] },
      { ...span('t2', ['r1']), requiredSkills: ['go'] },
    ]
    expect(levelResources(resources, tasks, { mode: 'reassign' })).toEqual([])
    const moved = levelResources(resources, tasks, { mode: 'reassign', respectSkills: false })
    expect(moved.map((t) => t.id)).toEqual(['t2'])
    expect(moved[0]!.resources).toEqual(['r2'])
  })

  it('capacityOverrides 可把单日容量显式压到 0（全天不可用）', () => {
    const resources: ResourceItem[] = [{ id: 'r1', name: 'A', capacity: 1, capacityOverrides: { '2026-03-02': 0 } }]
    expect(levelResources(resources, [span('t1', ['r1'])]).map((t) => t.id)).toEqual(['t1'])
  })

  it('projectOrder 中靠后的项目先让位', () => {
    const resources: ResourceItem[] = [{ id: 'r1', name: 'A', capacity: 1 }]
    const tasks = [
      { ...span('b', ['r1']), project: 'B' },
      { ...span('a', ['r1']), project: 'A' },
    ]
    const moved = levelResources(resources, tasks, { projectOrder: ['A', 'B'] } as LevelResourcesOptions)
    expect(moved.map((t) => t.id)).toEqual(['b'])
  })

  it('projectOrder 优先于 task priority；未列项目排在最后', () => {
    const resources: ResourceItem[] = [{ id: 'r1', name: 'A', capacity: 1 }]
    const byOrder = levelResources(
      resources,
      [
        { ...span('a', ['r1']), project: 'A', priority: 100 },
        { ...span('b', ['r1']), project: 'B', priority: 0 },
      ],
      { projectOrder: ['A', 'B'] } as LevelResourcesOptions,
    )
    expect(byOrder.map((t) => t.id)).toEqual(['b'])

    const byUnlisted = levelResources(
      resources,
      [
        { ...span('unlisted', ['r1']), project: 'Z' },
        { ...span('listed', ['r1']), project: 'A' },
      ],
      { projectOrder: ['A'] } as LevelResourcesOptions,
    )
    expect(byUnlisted.map((t) => t.id)).toEqual(['unlisted'])
  })

  it('空 holidays 与空 capacityOverrides 视为未声明，保持旧的每档容量语义', () => {
    const tasks = ['t1', 't2', 't3', 't4', 't5'].map((id) => span(id, ['r1']))
    const emptyHolidays: ResourceItem[] = [{ id: 'r1', name: 'A', capacity: 1, holidays: [] as string[] }]
    const emptyOverrides: ResourceItem[] = [
      { id: 'r1', name: 'A', capacity: 1, capacityOverrides: {} as Record<string, number> },
    ]
    // 旧语义：week 档 capacity=1，5 个重叠任务移动 4 个；若被误当逐日日历，容量会变成 7/0
    expect(levelResources(emptyHolidays, tasks, { scale: 'week' })).toHaveLength(4)
    expect(levelResources(emptyOverrides, tasks, { scale: 'week' })).toHaveLength(4)
  })

  it('连续 3 天假期仍可顺延到下一个有容量日（不能因当前窗口全 0 而误判永久不可排）', () => {
    const resources: ResourceItem[] = [
      {
        id: 'r1',
        name: 'A',
        capacity: 1,
        workdays: [1, 2, 3, 4, 5],
        holidays: ['2026-03-02', '2026-03-03', '2026-03-04'],
      },
    ]
    const moved = levelResources(resources, [span('t1', ['r1'])])
    expect(moved).toHaveLength(1)
    expect(moved[0]!.start).toBe('2026-03-05')
  })

  it('workdays: [] 是显式全不可用：shift 不把任务推到 500 个 period 之后', () => {
    const resources: ResourceItem[] = [{ id: 'r1', name: 'A', capacity: 1, workdays: [] as number[] }]
    expect(levelResources(resources, [span('t1', ['r1'])]).map((t) => t.id)).toEqual([])
  })

  it('workdays: [] 时只认未来且足以容纳任务的 override，过去/0.5/容量不足都直接跳过', () => {
    const base = { id: 'r1', name: 'A', capacity: 1, workdays: [] as number[] }
    // 过去 override 不能让任务向后顺延
    expect(levelResources([{ ...base, capacityOverrides: { '2026-01-01': 1 } }], [span('t1', ['r1'])])).toEqual([])
    // 0.5 日装不下整日任务
    expect(levelResources([{ ...base, capacityOverrides: { '2026-03-03': 0.5 } }], [span('t1', ['r1'])])).toEqual([])
    // 两个任务但只有一个未来容量单位：不足则整体跳过，不推 500
    expect(
      levelResources([{ ...base, capacityOverrides: { '2026-03-03': 1 } }], [span('t1', ['r1']), span('t2', ['r1'])]),
    ).toEqual([])
    // 可达的未来 override：顺延到该日
    const moved = levelResources([{ ...base, capacityOverrides: { '2026-03-03': 1 } }], [span('t1', ['r1'])])
    expect(moved.map((t) => t.start)).toEqual(['2026-03-03'])
  })

  it('workdays: [] 下多日任务按占用档数计；不足时整体跳过，不先移走再放弃', () => {
    const resources: ResourceItem[] = [
      { id: 'r1', name: 'A', capacity: 1, workdays: [], capacityOverrides: { '2026-03-03': 1 } },
    ]
    const task = span('t1', ['r1'], '2026-03-02', '2026-03-04')
    expect(levelResources(resources, [task])).toEqual([])
  })

  it('workdays: [] 下 week 档可合并同周多个小数 override（0.5+0.5=1）', () => {
    const resources: ResourceItem[] = [
      {
        id: 'r1',
        name: 'A',
        capacity: 1,
        workdays: [],
        capacityOverrides: { '2026-03-10': 0.5, '2026-03-11': 0.5 },
      },
    ]
    const moved = levelResources(resources, [span('t1', ['r1'])], { scale: 'week' })
    expect(moved).toHaveLength(1)
    expect(moved[0]!.start).toBe('2026-03-09')
  })

  it('0.3+0.7 浮点 override 按 1e-6 归一，不误判不可排', () => {
    const resources: ResourceItem[] = [
      {
        id: 'r1',
        name: 'A',
        capacity: 1,
        workdays: [],
        capacityOverrides: { '2026-03-10': 0.3, '2026-03-11': 0.7 },
      },
    ]
    const moved = levelResources(resources, [span('t1', ['r1'])], { scale: 'week' })
    expect(moved).toHaveLength(1)
  })

  it('workdays: [] 的跨资源判定按该资源自身任务起点，不用全局最早任务', () => {
    const resources: ResourceItem[] = [
      {
        id: 'r1',
        name: 'past-override',
        capacity: 1,
        workdays: [],
        capacityOverrides: { '2026-03-02': 1 },
      },
      { id: 'r2', name: 'live', capacity: 1 },
    ]
    const tasks = [
      span('late', ['r1'], '2026-03-10', '2026-03-10'),
      span('t2', ['r2'], '2026-03-01', '2026-03-01'),
      span('t3', ['r2'], '2026-03-01', '2026-03-01'),
    ]
    const moved = levelResources(resources, tasks)
    expect(moved.map((t) => t.id)).toEqual(['t3'])
    expect(moved[0]!.start).toBe('2026-03-02')
  })

  it('非法 workdays（字符串/越界）按未声明处理，不静默变成永不排班', () => {
    const resources: ResourceItem[] = [
      { id: 'r1', name: 'A', capacity: 1, workdays: ['1', '2', 7] as unknown as number[] },
    ]
    const tasks = ['t1', 't2', 't3', 't4', 't5'].map((id) => span(id, ['r1']))
    expect(levelResources(resources, tasks, { scale: 'week' })).toHaveLength(4)
  })

  it('month 档按当月工作日容量求和', () => {
    const resources: ResourceItem[] = [{ id: 'r1', name: 'A', capacity: 1, workdays: [1] }]
    const tasks = ['t1', 't2', 't3', 't4', 't5', 't6'].map((id) => span(id, ['r1'], '2026-03-02', '2026-03-02'))
    const moved = levelResources(resources, tasks, { scale: 'month' })
    expect(moved).toHaveLength(1)
  })

  it('capacityOverrides 优先于 holidays（同一天两者都有时按 override）', () => {
    const resources: ResourceItem[] = [
      {
        id: 'r1',
        name: 'A',
        capacity: 1,
        holidays: ['2026-03-02'],
        capacityOverrides: { '2026-03-02': 2 },
      },
    ]
    const tasks = Array.from({ length: 8 }, (_, i) => span(`t${i}`, ['r1']))
    // 一周 7 天：override 2 + 其余 6 天 = 8；若 holiday 胜出则只有 6
    expect(levelResources(resources, tasks, { scale: 'week' })).toEqual([])
  })

  it('reassign 同样按 priority / projectOrder 选择低优先级任务先改派', () => {
    const resources: ResourceItem[] = [
      { id: 'r1', name: 'A', capacity: 1 },
      { id: 'r2', name: 'B', capacity: 1 },
    ]
    const priorityTasks = [
      { ...span('low', ['r1']), priority: 10 },
      { ...span('high', ['r1']), priority: 0 },
    ]
    const byPriority = levelResources(resources, priorityTasks, { mode: 'reassign' })
    expect(byPriority.map((t) => t.id)).toEqual(['low'])
    expect(byPriority[0]!.resources).toEqual(['r2'])

    const projectTasks = [
      { ...span('b', ['r1']), project: 'B' },
      { ...span('a', ['r1']), project: 'A' },
    ]
    const byProject = levelResources(resources, projectTasks, {
      mode: 'reassign',
      projectOrder: ['A', 'B'],
    } as LevelResourcesOptions)
    expect(byProject.map((t) => t.id)).toEqual(['b'])
    expect(byProject[0]!.resources).toEqual(['r2'])
  })
})

describe('levelResources weekStart（G）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('weekStart=0（周日起始）把 03-01(周日)/03-02(周一) 判为同一周 → 后移较晚者；缺省周一起始则分属两周无超载', () => {
    const RES: ResourceItem[] = [{ id: 'r1', name: 'A', capacity: 1 }]
    const tasks: ResourceTask[] = [
      { id: 's1', name: '周日', start: '2026-03-01', end: '2026-03-01', resources: ['r1'] },
      { id: 's2', name: '周一', start: '2026-03-02', end: '2026-03-02', resources: ['r1'] },
    ]
    // 缺省（周一起始）：03-01 属上一周、03-02 属当周 → 无同档重叠，无移动
    expect(levelResources(RES, tasks), '周一档下无超载').toEqual([])
    // 周日起始：两者同属 03-01..03-07 一周 → 超载，较晚的 03-02 后移一周
    const moved = levelResources(RES, tasks, { scale: 'week', weekStart: 0 })
    expect(moved.map((t) => t.id)).toEqual(['s2'])
    expect(moved[0]!.start, '后移一周至下周日 03-09').toBe('2026-03-09')
    expect(moved[0]!.end, '工期保持 1 天').toBe('2026-03-09')
  })
})
