import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { OASGantt, computeVariance } from './index.js'
import { computeEvm } from './evm/index.js'
import type { GanttTask, GanttBaselineVariance } from './index.js'
import { mount, shadowOf, barOf, taskOf, conflictIdsOf, criticalIdsOf, enableAuto } from './gantt-test-utils.js'

import { readShadowStyleText } from '@oas-ui/core/styles'
describe('OASGantt 关键路径（show-critical-path）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  /** a→b、a→c 均为 fs；项目完成 = b 端（03-10 右缘）；c 有 3 天浮时 */
  const TASKS_CP: GanttTask[] = [
    { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-04' },
    { id: 'b', name: 'B', start: '2026-03-05', end: '2026-03-09', dependencies: [{ id: 'a' }] },
    { id: 'c', name: 'C', start: '2026-03-05', end: '2026-03-06', dependencies: [{ id: 'a' }] },
  ]

  it('命中关键链 a、b（float=0）；c 浮时>0 不命中；行名同步加类', () => {
    const el = mount({ 'show-critical-path': '', tasks: JSON.stringify(TASKS_CP) })
    expect(barOf(el, 'a').classList.contains('critical'), 'a 关键').toBe(true)
    expect(barOf(el, 'b').classList.contains('critical'), 'b 关键').toBe(true)
    expect(barOf(el, 'c').classList.contains('critical'), 'c 非关键（浮时 3 天）').toBe(false)
    expect(shadowOf(el).querySelector('.row-name[data-key="a"]')!.classList.contains('critical')).toBe(true)
    expect(shadowOf(el).querySelector('.row-name[data-key="c"]')!.classList.contains('critical')).toBe(false)
  })

  it('关闭 show-critical-path（缺省）：零 .critical（对既有渲染零影响）', () => {
    const el = mount({ tasks: JSON.stringify(TASKS_CP) })
    expect(shadowOf(el).querySelectorAll('.bar.critical').length).toBe(0)
    expect(shadowOf(el).querySelectorAll('.row-name.critical').length).toBe(0)
  })

  it('运行期开关属性：即时加/去 .critical', () => {
    const el = mount({ tasks: JSON.stringify(TASKS_CP) })
    expect(barOf(el, 'a').classList.contains('critical')).toBe(false)
    el.setAttribute('show-critical-path', '')
    expect(barOf(el, 'a').classList.contains('critical')).toBe(true)
    el.removeAttribute('show-critical-path')
    expect(barOf(el, 'a').classList.contains('critical')).toBe(false)
  })

  it('lag 参与 float：a→b 加 1 天 lag 后 a 退出关键路径（b 仍关键）', () => {
    const withLag: GanttTask[] = [
      { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-04' },
      { id: 'b', name: 'B', start: '2026-03-05', end: '2026-03-09', dependencies: [{ id: 'a', lag: 1 }] },
      { id: 'c', name: 'C', start: '2026-03-05', end: '2026-03-06', dependencies: [{ id: 'a' }] },
    ]
    const el = mount({ 'show-critical-path': '', tasks: JSON.stringify(withLag) })
    // a→b lag 1（须早 1 天完成）→ a 浮时 −1 天 → 非关键
    expect(barOf(el, 'a').classList.contains('critical'), 'a 因 lag 退出').toBe(false)
    expect(barOf(el, 'b').classList.contains('critical'), 'b 仍关键').toBe(true)
  })

  it('里程碑参与项目完成与关键链', () => {
    const el = mount({
      'show-critical-path': '',
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-04' },
        { id: 'm', name: 'M', start: '2026-03-10', dependencies: [{ id: 'a' }] },
      ]),
    })
    // projectEnd = 里程碑 03-10；a 浮时 5 天 → 非关键；里程碑本身 dur=0 → 关键
    expect(barOf(el, 'm').classList.contains('critical'), '里程碑关键').toBe(true)
    expect(barOf(el, 'a').classList.contains('critical'), 'a 非关键').toBe(false)
  })

  it('无依赖单任务：不崩，且为关键（唯一任务定义项目完成）', () => {
    const el = mount({
      'show-critical-path': '',
      tasks: JSON.stringify([{ id: 'solo', name: 'S', start: '2026-03-02', end: '2026-03-04' }]),
    })
    expect(barOf(el, 'solo').classList.contains('critical')).toBe(true)
  })

  it('空任务：不崩、零 .critical', () => {
    const el = mount({ 'show-critical-path': '', tasks: '[]' })
    expect(shadowOf(el).querySelectorAll('.bar.critical').length).toBe(0)
  })

  it('依赖成环：返回空集（不死循环、不抛异常）', () => {
    const el = mount({
      'show-critical-path': '',
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-04', dependencies: [{ id: 'b' }] },
        { id: 'b', name: 'B', start: '2026-03-05', end: '2026-03-09', dependencies: [{ id: 'a' }] },
      ]),
    })
    expect(shadowOf(el).querySelectorAll('.bar.critical').length).toBe(0)
  })

  it('样式：.bar.critical 描边走 CSS 变量、.row-name.critical 用 danger 色；critical 规则在 selected 之前', () => {
    const el = mount({ 'show-critical-path': '', tasks: JSON.stringify(TASKS_CP) })
    const css = readShadowStyleText(shadowOf(el))
    expect(css).toMatch(/\.bar\.critical \{[^}]*var\(--oas-gantt-critical-color, var\(--oas-color-danger\)\)/)
    expect(css).toMatch(/\.row-name\.critical \{[^}]*var\(--oas-gantt-critical-color, var\(--oas-color-danger\)\)/)
    // 顺序：critical 在 selected 之前（选中态优先级更高，不被覆盖）
    expect(css.indexOf('.bar.critical')).toBeLessThan(css.indexOf('.bar.selected'))
  })

  it('摘要自身 data 日期超出子级聚合时，真关键链仍高亮（projectEnd 只看节点）', () => {
    const el = mount({
      'show-critical-path': '',
      tasks: JSON.stringify([
        {
          id: 'p',
          name: 'P',
          start: '2026-03-02',
          end: '2026-03-20', // 过期/偏晚的摘要存储日期（渲染按子级聚合到 03-09）
          type: 'summary',
          children: [
            { id: 'c1', name: 'C1', start: '2026-03-02', end: '2026-03-06' },
            { id: 'c2', name: 'C2', start: '2026-03-07', end: '2026-03-09', dependencies: [{ id: 'c1' }] },
          ],
        },
      ]),
    })
    const ids = [...shadowOf(el).querySelectorAll<HTMLElement>('.bar.critical')].map((b) => b.dataset.id)
    expect(ids.sort()).toEqual(['c1', 'c2'])
  })

  it('show-critical-path="false" 视为关闭（不渲染 .critical）', () => {
    const el = mount({ 'show-critical-path': 'false', tasks: JSON.stringify(TASKS_CP) })
    expect(shadowOf(el).querySelectorAll('.bar.critical').length).toBe(0)
  })

  it('负总时差（违反后继约束）标 .conflict（与 .critical 区分）', () => {
    const el = mount({
      'show-critical-path': '',
      tasks: JSON.stringify([
        { id: 'p', name: 'P', start: '2026-03-05', end: '2026-03-06' },
        { id: 's', name: 'S', start: '2026-03-05', end: '2026-03-06', dependencies: [{ id: 'p' }] },
      ]),
    })
    const conflict = [...shadowOf(el).querySelectorAll<HTMLElement>('.bar.conflict')].map((b) => b.dataset.id)
    expect(conflict).toEqual(['p'])
    const crit = [...shadowOf(el).querySelectorAll<HTMLElement>('.bar.critical')].map((b) => b.dataset.id)
    expect(crit).toEqual(['s'])
  })
})

describe('OASGantt 任务约束（snet / mso / fnlt）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('snet：start 早于约束日 → 前推到约束日（工期不变；无依赖也生效）', () => {
    const el = mount({
      'auto-schedule': '',
      tasks: JSON.stringify([
        {
          id: 't',
          name: 'T',
          start: '2026-03-02',
          end: '2026-03-04',
          constraint: 'snet',
          constraintDate: '2026-03-10',
        },
      ]),
    })
    expect(taskOf(el, 't').start).toBe('2026-03-10')
    expect(taskOf(el, 't').end).toBe('2026-03-12')
    // 约束字段落数据（受控读回）
    expect(taskOf(el, 't').constraint).toBe('snet')
    expect(taskOf(el, 't').constraintDate).toBe('2026-03-10')
  })

  it('snet：已满足约束（start 晚于约束日）→ 只推不提前，零 reschedule 事件', () => {
    const el = mount({
      tasks: JSON.stringify([
        {
          id: 't',
          name: 'T',
          start: '2026-03-15',
          end: '2026-03-17',
          constraint: 'snet',
          constraintDate: '2026-03-10',
        },
      ]),
    })
    const seen = enableAuto(el)
    expect(taskOf(el, 't').start).toBe('2026-03-15')
    expect(taskOf(el, 't').end).toBe('2026-03-17')
    expect(seen).toEqual([])
  })

  it('snet：与依赖约束取较晚者（约束更晚 → 约束胜）', () => {
    const el = mount({
      'auto-schedule': '',
      tasks: JSON.stringify([
        { id: 'd', name: 'D', start: '2026-03-02', end: '2026-03-06' }, // 右缘 03-07
        {
          id: 't',
          name: 'T',
          start: '2026-03-01',
          end: '2026-03-02',
          dependencies: [{ id: 'd' }],
          constraint: 'snet',
          constraintDate: '2026-03-10',
        },
      ]),
    })
    expect(taskOf(el, 't').start).toBe('2026-03-10')
    expect(taskOf(el, 't').end).toBe('2026-03-11')
  })

  it('mso：固定锚点——依赖不得前推（约束日与数据一致时零改动零事件）', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'p', name: 'P', start: '2026-03-02', end: '2026-03-20' }, // 右缘 03-21（远超约束日）
        {
          id: 'm',
          name: 'M',
          start: '2026-03-10',
          end: '2026-03-11',
          dependencies: [{ id: 'p' }],
          constraint: 'mso',
          constraintDate: '2026-03-10',
        },
      ]),
    })
    const seen = enableAuto(el)
    expect(taskOf(el, 'm').start, '不被依赖前推').toBe('2026-03-10')
    expect(taskOf(el, 'm').end).toBe('2026-03-11')
    expect(seen).toEqual([])
  })

  it('mso：数据偏离约束日 → 拉回约束日（保持工期）+ reschedule 事件', () => {
    const el = mount({
      tasks: JSON.stringify([
        {
          id: 'm',
          name: 'M',
          start: '2026-03-20',
          end: '2026-03-21',
          constraint: 'mso',
          constraintDate: '2026-03-10',
        },
      ]),
    })
    const seen = enableAuto(el)
    expect(taskOf(el, 'm').start).toBe('2026-03-10')
    expect(taskOf(el, 'm').end).toBe('2026-03-11') // 工期 2 天保持
    expect(seen).toEqual([['m']])
  })

  it('mso：后继按固定值前推（以前置的固定区间为基准）', () => {
    const el = mount({
      'auto-schedule': '',
      tasks: JSON.stringify([
        {
          id: 'm',
          name: 'M',
          start: '2026-03-10',
          end: '2026-03-11',
          constraint: 'mso',
          constraintDate: '2026-03-10',
        },
        { id: 's', name: 'S', start: '2026-03-01', end: '2026-03-02', dependencies: [{ id: 'm' }] },
      ]),
    })
    expect(taskOf(el, 'm').start).toBe('2026-03-10')
    // m 右缘 03-12（日精度 end 含端）→ s 前推到 03-12（工期 2 天）
    expect(taskOf(el, 's').start).toBe('2026-03-12')
    expect(taskOf(el, 's').end).toBe('2026-03-13')
  })

  it('fnlt：不自动移动（数据保持原样、零 reschedule 事件）', () => {
    const el = mount({
      tasks: JSON.stringify([
        {
          id: 'f',
          name: 'F',
          start: '2026-03-02',
          end: '2026-03-20',
          constraint: 'fnlt',
          constraintDate: '2026-03-05',
        },
      ]),
    })
    const seen = enableAuto(el)
    expect(taskOf(el, 'f').start).toBe('2026-03-02')
    expect(taskOf(el, 'f').end).toBe('2026-03-20')
    expect(seen).toEqual([])
  })

  it('约束违反并入违约集 .conflict（snet 未达 / mso 未落在 / fnlt 超出；合规者不标）', () => {
    const el = mount({
      'show-critical-path': '',
      tasks: JSON.stringify([
        // snet
        {
          id: 's1',
          name: 'S1',
          start: '2026-03-02',
          end: '2026-03-04',
          constraint: 'snet',
          constraintDate: '2026-03-10',
        },
        {
          id: 's2',
          name: 'S2',
          start: '2026-03-10',
          end: '2026-03-12',
          constraint: 'snet',
          constraintDate: '2026-03-10',
        },
        // mso
        {
          id: 'm1',
          name: 'M1',
          start: '2026-03-12',
          end: '2026-03-13',
          constraint: 'mso',
          constraintDate: '2026-03-10',
        },
        {
          id: 'm2',
          name: 'M2',
          start: '2026-03-10',
          end: '2026-03-11',
          constraint: 'mso',
          constraintDate: '2026-03-10',
        },
        // fnlt（日精度 end 含端：右缘超过约束日右缘 03-06 即违约）
        {
          id: 'f1',
          name: 'F1',
          start: '2026-03-02',
          end: '2026-03-10',
          constraint: 'fnlt',
          constraintDate: '2026-03-05',
        },
        {
          id: 'f2',
          name: 'F2',
          start: '2026-03-02',
          end: '2026-03-05',
          constraint: 'fnlt',
          constraintDate: '2026-03-05',
        },
      ]),
    })
    expect(conflictIdsOf(el)).toEqual(['f1', 'm1', 's1'])
  })

  it('约束违约在 auto-schedule 开启时即标 .conflict（无需 show-critical-path）', () => {
    const el = mount({
      'auto-schedule': '',
      tasks: JSON.stringify([
        {
          id: 'f',
          name: 'F',
          start: '2026-03-02',
          end: '2026-03-10',
          constraint: 'fnlt',
          constraintDate: '2026-03-05',
        },
      ]),
    })
    const conflict = [...shadowOf(el).querySelectorAll<HTMLElement>('.bar.conflict')].map((b) => b.dataset.id)
    expect(conflict, 'auto-schedule 开即应标违约').toEqual(['f'])
  })

  it('mso 与依赖冲突：mso 任务自身标 .conflict', () => {
    const el = mount({
      'auto-schedule': '',
      'show-critical-path': '',
      tasks: JSON.stringify([
        { id: 'p', name: 'P', start: '2026-03-20', end: '2026-03-22' },
        {
          id: 'm',
          name: 'M',
          start: '2026-03-10',
          end: '2026-03-11',
          dependencies: [{ id: 'p' }],
          constraint: 'mso',
          constraintDate: '2026-03-10',
        },
      ]),
    })
    const conflict = [...shadowOf(el).querySelectorAll<HTMLElement>('.bar.conflict')].map((b) => b.dataset.id)
    expect(conflict).toContain('m')
  })

  it('mso 日精度约束 + 带时间 start：不误标 .conflict', () => {
    const el = mount({
      'auto-schedule': '',
      'show-critical-path': '',
      tasks: JSON.stringify([
        {
          id: 'm',
          name: 'M',
          start: '2026-03-10 08:00',
          end: '2026-03-10 12:00',
          constraint: 'mso',
          constraintDate: '2026-03-10',
        },
      ]),
    })
    const conflict = [...shadowOf(el).querySelectorAll<HTMLElement>('.bar.conflict')].map((b) => b.dataset.id)
    expect(conflict).toEqual([])
  })

  it('摘要行带 constraint：忽略 + devWarn 一次', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      mount({
        'show-critical-path': '',
        tasks: JSON.stringify([
          {
            id: 'p',
            name: 'P',
            start: '2026-03-02',
            end: '2026-03-06',
            type: 'summary',
            constraint: 'snet',
            constraintDate: '2026-03-10',
            children: [{ id: 'c', name: 'C', start: '2026-03-02', end: '2026-03-03' }],
          },
        ]),
      })
      expect(warn.mock.calls.filter((c) => String(c[0]).includes('摘要任务')).length).toBe(1)
    } finally {
      warn.mockRestore()
    }
  })

  it('snet/mso/fnlt 缺可解析 constraintDate → 约束整体丢弃 + 每任务告警一次（受控重写不刷屏）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const el = mount({
      tasks: JSON.stringify([
        { id: 'x', name: 'X', start: '2026-03-02', end: '2026-03-04', constraint: 'snet' },
        { id: 'y', name: 'Y', start: '2026-03-02', end: '2026-03-04', constraint: 'mso', constraintDate: '2026-13-45' },
        { id: 'z', name: 'Z', start: '2026-03-02', end: '2026-03-04', constraint: 'fnlt', constraintDate: '' },
      ]),
    })
    const countWarns = (): number => warn.mock.calls.filter((c) => String(c[0]).includes('constraintDate')).length
    expect(countWarns()).toBe(3)
    for (const id of ['x', 'y', 'z']) {
      expect(taskOf(el, id).constraint, `${id} 约束已丢弃`).toBeUndefined()
      expect(taskOf(el, id).constraintDate).toBeUndefined()
    }
    // 受控整体重写（同 id 同病因）→ warnOnce 去重，不重复刷屏
    el.tasks = [
      { id: 'x', name: 'X', start: '2026-03-02', end: '2026-03-04', constraint: 'snet' },
      { id: 'y', name: 'Y', start: '2026-03-02', end: '2026-03-04', constraint: 'mso', constraintDate: '2026-13-45' },
      { id: 'z', name: 'Z', start: '2026-03-02', end: '2026-03-04', constraint: 'fnlt', constraintDate: '' },
    ]
    expect(countWarns()).toBe(3)
    warn.mockRestore()
  })

  it('updateTask / updateTasks 改 constraint 也触发联动排程（与日期变更同口径）', () => {
    const el = mount({
      'auto-schedule': '',
      tasks: JSON.stringify([{ id: 't', name: 'T', start: '2026-03-02', end: '2026-03-04' }]),
    })
    expect(taskOf(el, 't').start).toBe('2026-03-02')
    const seen: string[][] = []
    el.addEventListener('oas-reschedule', (e) => seen.push((e as CustomEvent<{ ids: string[] }>).detail.ids))
    expect(el.updateTask('t', { constraint: 'snet', constraintDate: '2026-03-10' })).toBe(true)
    expect(taskOf(el, 't').start).toBe('2026-03-10')
    expect(taskOf(el, 't').end).toBe('2026-03-12')
    expect(seen).toEqual([['t']])
    // 批量通道同口径
    expect(el.updateTasks([{ id: 't', constraint: 'snet', constraintDate: '2026-03-20' }])).toBe(1)
    expect(taskOf(el, 't').start).toBe('2026-03-20')
    expect(taskOf(el, 't').end).toBe('2026-03-22')
    expect(seen).toEqual([['t'], ['t']])
  })

  it('asap / 非法约束 / 缺省：等同无约束（不落数据、零行为、零告警）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const el = mount({
      'auto-schedule': '',
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-04', constraint: 'asap' },
        // 非法约束 → 丢弃（白名单外不告警；constraintDate 一并丢弃）
        {
          id: 'b',
          name: 'B',
          start: '2026-03-02',
          end: '2026-03-04',
          constraint: 'urgent',
          constraintDate: '2026-03-10',
        },
        { id: 'c', name: 'C', start: '2026-03-02', end: '2026-03-04', constraintDate: '2026-03-10' },
      ]),
    })
    for (const id of ['a', 'b', 'c']) {
      expect(taskOf(el, id).constraint, `${id} 无约束`).toBeUndefined()
      expect(taskOf(el, id).constraintDate).toBeUndefined()
      expect(taskOf(el, id).start, `${id} 日期零行为`).toBe('2026-03-02')
      expect(taskOf(el, id).end).toBe('2026-03-04')
    }
    expect(warn.mock.calls.filter((c) => String(c[0]).includes('[oas-gantt]'))).toHaveLength(0)
    warn.mockRestore()
  })
})

describe('OASGantt 工作日日历（workdays）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  /** 前置 d 右缘 = 03-07（周六）；后继 t 工期 2 天（03-01..03-02） */
  const depPair = JSON.stringify([
    { id: 'd', name: 'D', start: '2026-03-02', end: '2026-03-06' },
    { id: 't', name: 'T', start: '2026-03-01', end: '2026-03-02', dependencies: [{ id: 'd' }] },
  ])

  it('逐资源日历：资源 workdays 取交集、资源 holidays 取并集，auto-schedule 跳过不可用日', () => {
    const el = mount({
      'auto-schedule': '',
      workdays: '[1,2,3,4,5]',
      resources: JSON.stringify([
        { id: 'r1', holidays: ['2026-03-09'] },
        { id: 'r2', workdays: [1, 3, 5], shifts: [{ start: '09:00', end: '18:00' }] },
      ]),
      tasks: JSON.stringify([
        { id: 'd', name: 'D', start: '2026-03-02', end: '2026-03-06' },
        {
          id: 't',
          name: 'T',
          start: '2026-03-01',
          end: '2026-03-02',
          resources: ['r1', 'r2'],
          dependencies: [{ id: 'd' }],
        },
      ]),
    })
    // 03-09 周一被 r1 假期排除；03-10 周二不在 r2 的 [1,3,5]；落到 03-11 周三
    expect(taskOf(el, 't').start).toBe('2026-03-11')
    expect(el.tasks.find((task) => task.id === 't')!.resources).toEqual(['r1', 'r2'])
  })

  it('小时级班次：依赖前推落在班次外时吸附到下一班次起点', () => {
    const el = mount({
      'auto-schedule': '',
      scale: 'hour',
      resources: JSON.stringify([{ id: 'r1', shifts: [{ start: '09:00', end: '18:00' }] }]),
      tasks: JSON.stringify([
        { id: 'd', name: 'D', start: '2026-03-02 10:00', end: '2026-03-02 19:00' },
        {
          id: 't',
          name: 'T',
          start: '2026-03-02 08:00',
          end: '2026-03-02 09:00',
          resources: ['r1'],
          dependencies: [{ id: 'd' }],
        },
      ]),
    })
    expect(taskOf(el, 't').start).toBe('2026-03-03 09:00')
    expect(taskOf(el, 't').end).toBe('2026-03-03 10:00')
  })

  it('小时级班次多资源取交集：r1 09-18 × r2 11-12 → 落到次日 11:00；无共同班次不吸附', () => {
    const el = mount({
      'auto-schedule': '',
      scale: 'hour',
      resources: JSON.stringify([
        { id: 'r1', shifts: [{ start: '09:00', end: '18:00' }] },
        { id: 'r2', shifts: [{ start: '11:00', end: '12:00' }] },
      ]),
      tasks: JSON.stringify([
        { id: 'd', name: 'D', start: '2026-03-02 10:00', end: '2026-03-02 19:00' },
        {
          id: 't',
          name: 'T',
          start: '2026-03-02 08:00',
          end: '2026-03-02 09:00',
          resources: ['r1', 'r2'],
          dependencies: [{ id: 'd' }],
        },
      ]),
    })
    expect(taskOf(el, 't').start).toBe('2026-03-03 11:00')
    expect(taskOf(el, 't').end).toBe('2026-03-03 12:00')

    const none = mount({
      'auto-schedule': '',
      scale: 'hour',
      resources: JSON.stringify([
        { id: 'r1', shifts: [{ start: '09:00', end: '10:00' }] },
        { id: 'r2', shifts: [{ start: '11:00', end: '12:00' }] },
      ]),
      tasks: JSON.stringify([
        { id: 'd', name: 'D', start: '2026-03-02 10:00', end: '2026-03-02 19:00' },
        {
          id: 't',
          name: 'T',
          start: '2026-03-02 08:00',
          end: '2026-03-02 09:00',
          resources: ['r1', 'r2'],
          dependencies: [{ id: 'd' }],
        },
      ]),
    })
    // 无共同班次：不吸附、不拖动到任何一方单边班次
    expect(taskOf(none, 't').start).toBe('2026-03-02 19:00')
  })

  it('前推落周六 → 吸附到周一（对照组：无 workdays 落在周六不吸附）', () => {
    const plain = mount({ 'auto-schedule': '', tasks: depPair })
    expect(taskOf(plain, 't').start, '对照：无 workdays → 落在周六').toBe('2026-03-07')
    expect(taskOf(plain, 't').end).toBe('2026-03-08')

    const el = mount({ 'auto-schedule': '', workdays: '[1,2,3,4,5]', tasks: depPair })
    expect(taskOf(el, 't').start, '周六 → 下周一').toBe('2026-03-09')
    expect(taskOf(el, 't').end, '工期 2 天不变').toBe('2026-03-10')
  })

  it('前推落周日 → 吸附到周一', () => {
    const el = mount({
      'auto-schedule': '',
      workdays: '[1,2,3,4,5]',
      tasks: JSON.stringify([
        { id: 'd', name: 'D', start: '2026-03-03', end: '2026-03-07' }, // 右缘 03-08（周日）
        { id: 't', name: 'T', start: '2026-03-01', end: '2026-03-02', dependencies: [{ id: 'd' }] },
      ]),
    })
    expect(taskOf(el, 't').start).toBe('2026-03-09')
  })

  it('holidays 恒为非工作日（叠加 workdays 与假日）', () => {
    const el = mount({
      'auto-schedule': '',
      workdays: '[1,2,3,4,5]',
      holidays: '["2026-03-09"]',
      tasks: depPair,
    })
    // 03-07 周六 → 03-08 周日 → 03-09 周一（假日）→ 03-10 周二
    expect(taskOf(el, 't').start).toBe('2026-03-10')
    expect(taskOf(el, 't').end).toBe('2026-03-11')

    const holOnly = mount({ 'auto-schedule': '', holidays: '["2026-03-07"]', tasks: depPair })
    // 假日恒为非工作日（与 workdays 是否开启无关）：落点 03-07 为假日 → 吸附到 03-08
    expect(taskOf(holOnly, 't').start, '假日（不依赖 workdays）触发吸附').toBe('2026-03-08')
  })

  it('workdays 缺省 / [] / 全非法 / 非数组 → 不限制（全周工作，零行为）', () => {
    for (const wd of [undefined, '[]', '[7,-1,"x"]', 'not-json', '{}', 'null']) {
      const attrs: Record<string, string> = { 'auto-schedule': '', tasks: depPair }
      if (wd !== undefined) attrs.workdays = wd
      const el = mount(attrs)
      expect(taskOf(el, 't').start, `workdays=${String(wd)} 不吸附`).toBe('2026-03-07')
      expect(taskOf(el, 't').end).toBe('2026-03-08')
    }
  })

  it('ff：吸附对应 end 再派生 start（end 落周六 → 端点上移）', () => {
    const el = mount({
      'auto-schedule': '',
      workdays: '[1,2,3,4,5]',
      tasks: JSON.stringify([
        { id: 'd', name: 'D', start: '2026-03-02', end: '2026-03-06' }, // 右缘 03-07（周六）
        { id: 't', name: 'T', start: '2026-03-01', end: '2026-03-02', dependencies: [{ id: 'd', type: 'ff' }] },
      ]),
    })
    // 吸附 end：03-07（周六）→ 03-09（周一）→ start = 03-09 − 2 天 = 03-07 → 起点再吸附到 03-09
    expect(taskOf(el, 't').start).toBe('2026-03-09')
    expect(taskOf(el, 't').end).toBe('2026-03-10')
  })

  it('snet 约束日落非工作日 → 吸附；mso 固定值不吸附（约束优先）', () => {
    const snet = mount({
      'auto-schedule': '',
      workdays: '[1,2,3,4,5]',
      tasks: JSON.stringify([
        {
          id: 't',
          name: 'T',
          start: '2026-03-01',
          end: '2026-03-02',
          constraint: 'snet',
          constraintDate: '2026-03-07', // 周六
        },
      ]),
    })
    expect(taskOf(snet, 't').start, 'snet 取 max 后吸附').toBe('2026-03-09')

    const mso = mount({
      'auto-schedule': '',
      workdays: '[1,2,3,4,5]',
      tasks: JSON.stringify([
        {
          id: 'm',
          name: 'M',
          start: '2026-03-02',
          end: '2026-03-03',
          constraint: 'mso',
          constraintDate: '2026-03-07', // 周六（固定值原样落位）
        },
      ]),
    })
    expect(taskOf(mso, 'm').start).toBe('2026-03-07')
    expect(taskOf(mso, 'm').end).toBe('2026-03-08')
  })

  it('运行期设置 workdays 触发重吸附（落点由周六改到周一）', () => {
    const el = mount({
      'auto-schedule': '',
      tasks: JSON.stringify([
        { id: 'd', name: 'D', start: '2026-03-02', end: '2026-03-06' },
        { id: 't', name: 'T', start: '2026-03-01', end: '2026-03-02', dependencies: [{ id: 'd' }] },
      ]),
    })
    expect(taskOf(el, 't').start, '无 workdays：前推到周六 03-07').toBe('2026-03-07')
    el.setAttribute('workdays', '[1,2,3,4,5]')
    expect(taskOf(el, 't').start, '设 workdays：重吸附到周一 03-09').toBe('2026-03-09')
  })

  it('整体重写 tasks（违约）在 auto-schedule 下自动规整', () => {
    const el = mount({
      'auto-schedule': '',
      tasks: JSON.stringify([{ id: 'd', name: 'D', start: '2026-03-02', end: '2026-03-06' }]),
    })
    el.setAttribute(
      'tasks',
      JSON.stringify([
        { id: 'd', name: 'D', start: '2026-03-02', end: '2026-03-06' },
        { id: 't', name: 'T', start: '2026-03-01', end: '2026-03-02', dependencies: [{ id: 'd' }] },
      ]),
    )
    expect(taskOf(el, 't').start, '重写后自动前推到 03-07').toBe('2026-03-07')
  })

  it('约束被清（constraint: undefined）也触发重排程', () => {
    const el = mount({
      'auto-schedule': '',
      tasks: JSON.stringify([
        { id: 'd', name: 'D', start: '2026-03-10', end: '2026-03-14' },
        {
          id: 't',
          name: 'T',
          start: '2026-03-02',
          end: '2026-03-04',
          dependencies: [{ id: 'd' }],
          constraint: 'mso',
          constraintDate: '2026-03-02',
        },
      ]),
    })
    // mso 固定 03-02（与依赖冲突被钉住）
    expect(taskOf(el, 't').start).toBe('2026-03-02')
    // 清约束 → 依赖生效，前推到 03-15
    el.updateTask('t', { constraint: undefined, constraintDate: undefined })
    expect(taskOf(el, 't').start).toBe('2026-03-15')
  })

  it('oas-task-change 载荷取订正后终值（与 task 快照一致）', () => {
    const el = mount({
      'auto-schedule': '',
      tasks: JSON.stringify([
        { id: 'm', name: 'M', start: '2026-03-10', end: '2026-03-11', constraint: 'mso', constraintDate: '2026-03-10' },
      ]),
    })
    const seen: Array<{ start: string; end: string }> = []
    el.addEventListener('oas-task-change', ((e: CustomEvent<{ start: string; end: string }>) => {
      seen.push({ start: e.detail.start, end: e.detail.end })
    }) as EventListener)
    // 拖动（模拟事件驱动 applyBarDragVisual 不便 → 直接用 updateTask 触发 commitDates 等价路径）
    const bar = barOf(el, 'm')
    const down = new PointerEvent('pointerdown', { bubbles: true, composed: true, pointerId: 1, button: 0 })
    Object.defineProperty(down, 'clientX', { value: 100 })
    bar.dispatchEvent(down)
    const move = new PointerEvent('pointermove', { bubbles: true, composed: true, pointerId: 1 })
    Object.defineProperty(move, 'clientX', { value: 172 })
    document.dispatchEvent(move)
    document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true, pointerId: 1 }))
    expect(seen).toHaveLength(1)
    const final = taskOf(el, 'm')
    expect(seen[0]!.start).toBe(final.start)
    expect(seen[0]!.end).toBe(final.end)
  })

  it('duplicateTask 保留 constraint / constraintDate', () => {
    const el = mount({
      tasks: JSON.stringify([
        {
          id: 'a',
          name: 'A',
          start: '2026-03-02',
          end: '2026-03-04',
          constraint: 'snet',
          constraintDate: '2026-03-05',
        },
      ]),
    })
    const id = el.duplicateTask('a')!
    const c = el.tasks.find((t) => t.id === id)!
    expect(c.constraint).toBe('snet')
    expect(c.constraintDate).toBe('2026-03-05')
  })
})

describe('OASGantt 依赖环 SCC（环内让位 / CP 仍算环外）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('A⇄B 环 + C 环外：环内 A/B 保持现网日期，环外 C 正常前推', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'd', name: 'D', start: '2026-03-10', end: '2026-03-12' }, // 右缘 03-13
        { id: 'c', name: 'C', start: '2026-03-01', end: '2026-03-02', dependencies: [{ id: 'd' }] },
        { id: 'a', name: 'A', start: '2026-03-05', end: '2026-03-06', dependencies: [{ id: 'c' }, { id: 'b' }] },
        { id: 'b', name: 'B', start: '2026-03-05', end: '2026-03-06', dependencies: [{ id: 'a' }] },
      ]),
    })
    const seen = enableAuto(el)
    expect(taskOf(el, 'c').start, '环外节点照常前推').toBe('2026-03-13')
    expect(taskOf(el, 'c').end).toBe('2026-03-14')
    expect(taskOf(el, 'a').start, '环内节点让位（不推远）').toBe('2026-03-05')
    expect(taskOf(el, 'b').start, '环内节点让位（不推远）').toBe('2026-03-05')
    expect(seen).toEqual([['c']])
  })

  it('自环节点让位；同图其它节点照常前推', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'p', name: 'P', start: '2026-03-10', end: '2026-03-11' }, // 右缘 03-12
        { id: 'a', name: 'A', start: '2026-03-01', end: '2026-03-02', dependencies: [{ id: 'a' }, { id: 'p' }] },
        { id: 'b', name: 'B', start: '2026-03-01', end: '2026-03-02', dependencies: [{ id: 'p' }] },
      ]),
    })
    const seen = enableAuto(el)
    expect(taskOf(el, 'a').start, '自环节点让位').toBe('2026-03-01')
    expect(taskOf(el, 'b').start, '环外节点照常前推').toBe('2026-03-12')
    expect(taskOf(el, 'b').end).toBe('2026-03-13')
    expect(seen).toEqual([['b']])
  })

  it('环内节点作前置：用其当前日期参与计算（best-effort，C 依赖环内 A）', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-05', end: '2026-03-06', dependencies: [{ id: 'b' }] },
        { id: 'b', name: 'B', start: '2026-03-05', end: '2026-03-06', dependencies: [{ id: 'a' }] },
        { id: 'c', name: 'C', start: '2026-03-01', end: '2026-03-02', dependencies: [{ id: 'a' }] },
      ]),
    })
    const seen = enableAuto(el)
    // A 让位保持 03-05..03-06（右缘 03-07）→ C 以其现网日期前推到 03-07
    expect(taskOf(el, 'c').start).toBe('2026-03-07')
    expect(taskOf(el, 'c').end).toBe('2026-03-08')
    expect(taskOf(el, 'a').start).toBe('2026-03-05')
    expect(seen).toEqual([['c']])
  })

  it('CP：存在环时仍标出环外关键链（环内节点不参与）', () => {
    const el = mount({
      'show-critical-path': '',
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-04', dependencies: [{ id: 'b' }] },
        { id: 'b', name: 'B', start: '2026-03-05', end: '2026-03-09', dependencies: [{ id: 'a' }] },
        { id: 'c', name: 'C', start: '2026-03-02', end: '2026-03-04' },
        { id: 'e', name: 'E', start: '2026-03-05', end: '2026-03-09', dependencies: [{ id: 'c' }] },
      ]),
    })
    expect(criticalIdsOf(el), '环外关键链 c→e').toEqual(['c', 'e'])
    expect(conflictIdsOf(el)).toEqual([])
    // 环内节点两个类都不带（连不崩、不误标）
    for (const id of ['a', 'b']) {
      expect(barOf(el, id).classList.contains('critical'), `${id} 环内不标关键`).toBe(false)
      expect(barOf(el, id).classList.contains('conflict'), `${id} 环内不标违约`).toBe(false)
    }
  })

  it('CP：逆拓扑序一趟即精确（长链逆序输入，浮时判定与顺序无关）', () => {
    const el = mount({
      'show-critical-path': '',
      tasks: JSON.stringify([
        // 逆序输入：后继在前、前置在后（单趟按数组顺序松弛会欠收敛）
        { id: 'c', name: 'C', start: '2026-03-10', end: '2026-03-12', dependencies: [{ id: 'b' }] },
        { id: 'x', name: 'X', start: '2026-03-05', end: '2026-03-06', dependencies: [{ id: 'a' }] },
        { id: 'b', name: 'B', start: '2026-03-05', end: '2026-03-09', dependencies: [{ id: 'a' }] },
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-04' },
      ]),
    })
    expect(criticalIdsOf(el), '主链 a→b→c 关键').toEqual(['a', 'b', 'c'])
    expect(barOf(el, 'x').classList.contains('critical'), 'x 浮时 6 天非关键').toBe(false)
    expect(barOf(el, 'x').classList.contains('conflict')).toBe(false)
  })
})

describe('OASGantt 基线对比（baseline）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  const TASKS = JSON.stringify([
    {
      id: 'a',
      name: 'A',
      start: '2026-03-02',
      end: '2026-03-06',
      baseline: { start: '2026-03-02', end: '2026-03-04' },
    },
    {
      id: 'b',
      name: 'B',
      start: '2026-03-02',
      end: '2026-03-06',
      baseline: { start: '2026-03-02', end: '2026-03-06' },
    },
    { id: 'c', name: 'C', start: '2026-03-02', end: '2026-03-06', baseline: { start: 'bad' } },
  ])

  it('baseline 属性关闭不渲染；开启后每任务渲染基线条并标差值（非法基线丢弃）', () => {
    const off = mount({ tasks: TASKS })
    expect(shadowOf(off).querySelectorAll('.baseline').length).toBe(0)

    const on = mount({ tasks: TASKS, 'show-baseline': '' })
    const baselines = [...shadowOf(on).querySelectorAll<HTMLElement>('.baseline')]
    // c 的 baseline.start 非法 → 丢弃；a、b 各一条
    expect(baselines.length).toBe(2)
    const a = shadowOf(on).querySelector<HTMLElement>('.baseline[data-id="a"]')!
    expect(a.title, '实际晚基线 2 天').toBe('比基线晚 2 天')
    const b = shadowOf(on).querySelector<HTMLElement>('.baseline[data-id="b"]')!
    expect(b.title, '与基线一致').toBe('与基线一致')
    expect(shadowOf(on).querySelector('.baseline[data-id="c"]'), '非法基线不渲染').toBeNull()
    expect(parseFloat(a.style.width), '基线 03-02..03-04 含端 3 天 × 36').toBe(108)
    expect(a.dataset.startDelta).toBe('0')
    expect(a.dataset.endDelta).toBe('2')
    expect(a.dataset.durationDelta).toBe('2')
  })

  it('show-variance 在行名后渲染偏差徽标与 data 属性', () => {
    const el = mount({
      tasks: JSON.stringify([
        {
          id: 'a',
          name: 'A',
          start: '2026-03-02',
          end: '2026-03-06',
          progress: 60,
          baseline: { start: '2026-03-02', end: '2026-03-04', progress: 25 },
        },
      ]),
      'show-variance': '',
    })
    const badge = shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="a"] .variance')!
    expect(badge.textContent).toBe('Δ+2d')
    expect(badge.dataset.endDelta).toBe('2')
    expect(badge.dataset.startDelta).toBe('0')
    expect(badge.dataset.durationDelta).toBe('2')
    expect(badge.dataset.progressDelta).toBe('35')
    expect(badge.dataset.late).toBe('')
    expect(badge.title).toContain('3')
    const baselineTask = JSON.stringify([
      {
        id: 'x',
        name: 'X',
        start: '2026-03-02',
        end: '2026-03-03',
        baseline: { start: '2026-03-02', end: '2026-03-02' },
      },
    ])
    expect(shadowOf(mount({ tasks: baselineTask })).querySelector('.variance')).toBeNull()
    expect(shadowOf(mount({ tasks: baselineTask, 'show-variance': 'false' })).querySelector('.variance')).toBeNull()
  })

  it('baseline start 晚于 end：自动交换（不把负工期带入差异计算）', () => {
    const el = mount({
      tasks: JSON.stringify([
        {
          id: 'rev',
          name: 'Rev',
          start: '2026-03-02',
          end: '2026-03-06',
          baseline: { start: '2026-03-06', end: '2026-03-02' },
        },
      ]),
    })
    expect(el.tasks[0]!.baseline).toEqual({ start: '2026-03-02', end: '2026-03-06' })
  })

  it('baseline 数据经 taskSnapshot 透传（task-click detail 含 deep copy）', () => {
    const el = mount({ tasks: TASKS, 'show-baseline': '' })
    let seen: GanttTask | undefined
    el.addEventListener('oas-task-click', (e) => {
      seen = (e as CustomEvent).detail.task as GanttTask
    })
    barOf(el, 'a').click()
    expect(seen?.baseline).toEqual({ start: '2026-03-02', end: '2026-03-04' })
    expect(seen?.baseline).not.toBe(el.tasks[0]!.baseline)
  })
})

describe('OASGantt 截止日 / 浮时 / 基线进度', () => {
  it('deadlines 多截止日渲染多个标记，任一超期即标 conflict', () => {
    const el = mount({
      tasks: JSON.stringify([
        {
          id: 'd',
          name: 'D',
          start: '2026-03-02',
          end: '2026-03-06',
          deadline: '2026-03-09',
          deadlines: ['2026-03-04', '2026-03-04', 'bad', '2026-03-09'],
        },
      ]),
      'show-critical-path': '',
    })
    expect(el.tasks[0]!.deadlines).toEqual(['2026-03-04', '2026-03-09'])
    expect(shadowOf(el).querySelectorAll('.deadline[data-id="d"]').length).toBe(2)
    expect(shadowOf(el).querySelector('.row-name[data-key="d"]')!.classList.contains('conflict')).toBe(true)
  })

  const TASKS_CP: GanttTask[] = [
    { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-04' },
    { id: 'b', name: 'B', start: '2026-03-05', end: '2026-03-09', dependencies: [{ id: 'a' }] },
    { id: 'c', name: 'C', start: '2026-03-05', end: '2026-03-06', dependencies: [{ id: 'a' }] },
  ]

  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('deadline：渲染截止标记；结束晚于截止日标 .conflict，未超出不标', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'late', name: 'Late', start: '2026-03-02', end: '2026-03-04', deadline: '2026-03-03' },
        { id: 'ok', name: 'OK', start: '2026-03-02', end: '2026-03-04', deadline: '2026-03-10' },
      ]),
    })
    expect(el.tasks.find((t) => t.id === 'late')!.deadline).toBe('2026-03-03')
    expect(barOf(el, 'late').classList.contains('conflict'), '超出截止日违约').toBe(true)
    expect(barOf(el, 'ok').classList.contains('conflict'), '未超出不违约').toBe(false)
    expect(shadowOf(el).querySelectorAll('.deadline').length).toBe(2)
  })

  it('show-float：显示总浮时/自由浮时数据与标签；关闭时零新增', () => {
    const off = mount({ tasks: JSON.stringify(TASKS_CP) })
    expect(barOf(off, 'a').dataset.totalFloat).toBeUndefined()
    expect(shadowOf(off).querySelectorAll('.float-label').length).toBe(0)

    const on = mount({ 'show-float': '', tasks: JSON.stringify(TASKS_CP) })
    expect(barOf(on, 'a').dataset.totalFloat).toBe('0')
    expect(barOf(on, 'c').dataset.totalFloat).toBe('3')
    expect(barOf(on, 'c').dataset.freeFloat).toBe('3')
    expect(shadowOf(on).querySelectorAll('.float-label').length).toBe(3)
    expect(barOf(on, 'c').textContent).toContain('3')
  })

  it('show-float：自由浮时按最近后继计算，可小于总浮时', () => {
    const el = mount({
      'show-float': '',
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-02' },
        { id: 'b', name: 'B', start: '2026-03-05', end: '2026-03-05', dependencies: [{ id: 'a' }] },
        { id: 'c', name: 'C', start: '2026-03-10', end: '2026-03-10', dependencies: [{ id: 'a' }] },
      ]),
    })
    expect(barOf(el, 'a').dataset.totalFloat).toBe('7')
    expect(barOf(el, 'a').dataset.freeFloat).toBe('2')
  })

  it('show-float + label-position：浮时并入任务名标签，不产生第二个绝对定位标签', () => {
    const el = mount({
      'show-float': '',
      'label-position': 'right',
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-04' },
        { id: 'b', name: 'B', start: '2026-03-05', end: '2026-03-09', dependencies: [{ id: 'a' }] },
      ]),
    })
    expect(shadowOf(el).querySelectorAll('.float-label').length).toBe(0)
    expect(barOf(el, 'a').querySelectorAll('.bar-label .float-inline').length).toBe(1)

    const inside = mount({
      'show-float': '',
      'label-position': 'inside',
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-04' },
        { id: 'b', name: 'B', start: '2026-03-05', end: '2026-03-09', dependencies: [{ id: 'a' }] },
      ]),
    })
    // 条内标签窄条会截断；inside 组合改走条外浮时标签，且颜色随实底可读
    expect(barOf(inside, 'a').querySelectorAll('.float-label').length).toBe(1)
    expect(barOf(inside, 'a').querySelector('.float-inline')).toBeNull()
  })

  it('baseline.progress：清洗 0-100 并渲染基线进度覆盖层', () => {
    const el = mount({
      'show-baseline': '',
      tasks: JSON.stringify([
        {
          id: 'a',
          name: 'A',
          start: '2026-03-02',
          end: '2026-03-06',
          progress: 60,
          baseline: { start: '2026-03-02', end: '2026-03-04', progress: 25 },
        },
      ]),
    })
    expect(el.tasks[0]!.baseline).toEqual({ start: '2026-03-02', end: '2026-03-04', progress: 25 })
    const fill = shadowOf(el).querySelector<HTMLElement>('.baseline[data-id="a"] .baseline-progress')!
    expect(fill.style.width).toBe('25%')
  })

  it('computeVariance：返回 start/end/duration/progress 差值；无基线跳过；无 baseline.progress 时 progressDelta=null', () => {
    const tasks: GanttTask[] = [
      {
        id: 'a',
        name: 'A',
        start: '2026-03-04',
        end: '2026-03-08',
        progress: 60,
        baseline: { start: '2026-03-02', end: '2026-03-06', progress: 40 },
      },
      {
        id: 'b',
        name: 'B',
        start: '2026-03-04',
        end: '2026-03-08',
        progress: 60,
        baseline: { start: '2026-03-02', end: '2026-03-06' },
      },
      { id: 'c', name: 'C', start: '2026-03-04', end: '2026-03-08' },
    ]
    const out: GanttBaselineVariance[] = computeVariance(tasks)
    expect(out.map((v) => v.id)).toEqual(['a', 'b'])
    expect(out[0]).toMatchObject({ startDelta: 2, endDelta: 2, durationDelta: 0, progressDelta: 20 })
    expect(out[1]!.progressDelta).toBeNull()

    const timed = computeVariance([
      {
        id: 'timed',
        name: 'Timed',
        start: '2026-03-04',
        end: '2026-03-08 00:00',
        baseline: { start: '2026-03-02', end: '2026-03-06' },
      },
    ])
    // 00:00 结束是右缘：当前实际结束日按 03-07 计，不是 03-08
    expect(timed[0]!.endDelta).toBe(1)
  })
})

describe('OASGantt baselines 多基线（数据通道 + baseline-id）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  const MULTI: GanttTask[] = [
    {
      id: 'a',
      name: 'A',
      start: '2026-03-05',
      end: '2026-03-09',
      baselines: [
        { id: 'b1', start: '2026-03-01', end: '2026-03-03' },
        { id: 'b2', start: '2026-03-04', end: '2026-03-08', progress: 50 },
      ],
    },
  ]
  const RANGE = { 'range-start': '2026-03-01', 'range-end': '2026-03-31' }

  it('单 baseline 字段不物化派生 baselines：el.tasks 保留原字段原样；读侧归一经 taskBaselines 生效（回归）', () => {
    const el = mount({
      tasks: JSON.stringify([
        {
          id: 'a',
          name: 'A',
          start: '2026-03-02',
          end: '2026-03-06',
          baseline: { start: '2026-03-02', end: '2026-03-04', progress: 25 },
        },
      ]),
    })
    // 清洗层不再物化派生数组：读回保持宿主输入原样（对象键随清洗补齐 end/progress，但无 baselines 键）
    expect(el.tasks[0]!.baseline).toEqual({ start: '2026-03-02', end: '2026-03-04', progress: 25 })
    expect(el.tasks[0]!.baselines).toBeUndefined()
    // 读侧归一生效：渲染（show-baseline）与 computeVariance 都能看到等价 default 条目
    const shown = mount({
      tasks: JSON.stringify([
        {
          id: 'a',
          name: 'A',
          start: '2026-03-02',
          end: '2026-03-06',
          baseline: { start: '2026-03-01', end: '2026-03-03' },
        },
      ]),
      'show-baseline': '',
      'range-start': '2026-03-01',
      'range-end': '2026-03-31',
    })
    const bl = shadowOf(shown).querySelector<HTMLElement>('.baseline[data-id="a"]')!
    expect(Number.parseFloat(bl.style.width)).toBe(3 * 36)
    expect(computeVariance(el.tasks)[0]!.startDelta, '读侧归一参与差值（当前 03-02 − 基线 03-02 = 0）').toBe(0)
  })

  it('单字段 progress 不丢：progressDelta 经读侧归一参与差值', () => {
    const el = mount({
      tasks: JSON.stringify([
        {
          id: 'a',
          name: 'A',
          start: '2026-03-02',
          end: '2026-03-06',
          progress: 80,
          baseline: { start: '2026-03-02', progress: 30 },
        },
      ]),
    })
    const v = computeVariance(el.tasks)[0]!
    expect(v.progressDelta, '80 − 30 = +50（单字段 progress 经归一参与）').toBe(50)
  })

  it('多基线清洗：id 空/start 非法条目丢弃；progress 越界 clamp；同 id 保留首个；全无效整组不落', () => {
    const el = mount({
      tasks: JSON.stringify([
        {
          id: 'a',
          name: 'A',
          start: '2026-03-02',
          end: '2026-03-06',
          baselines: [
            { id: '', start: '2026-03-01' },
            { id: 'ok', start: 'bad-date' },
            { id: 'dup', start: '2026-03-01' },
            { id: 'dup', start: '2026-03-02' },
            { id: 'p', start: '2026-03-01', progress: 250 },
          ],
        },
        { id: 'b', name: 'B', start: '2026-03-02', end: '2026-03-03', baselines: [{ id: '', start: 'nope' }] },
      ]),
    })
    const a = el.tasks[0]!
    expect(a.baselines!.map((b) => b.id)).toEqual(['dup', 'p'])
    expect(a.baselines![0]).toEqual({ id: 'dup', start: '2026-03-01' })
    expect(a.baselines![1]!.progress).toBe(100)
    expect(a.baseline).toBeUndefined()
    expect(el.tasks[1]!.baselines, '全无效 → 整组不落').toBeUndefined()
  })

  it('show-baseline 渲染取 baseline-id 选中的基线（几何/进度覆盖层按选中条）', () => {
    const el = mount({
      tasks: JSON.stringify(MULTI),
      'show-baseline': '',
      'baseline-id': 'b2',
      ...RANGE,
    })
    const bl = shadowOf(el).querySelector<HTMLElement>('.baseline[data-id="a"]')!
    // b2: 03-04..03-08（end 含端 → 右缘 03-09）→ 轴首留白 1 档下 03-04 在 col 4 → left = 144，宽 = 5 × 36
    expect(Number.parseFloat(bl.style.left)).toBe(4 * 36)
    expect(Number.parseFloat(bl.style.width)).toBe(5 * 36)
    const fill = bl.querySelector<HTMLElement>('.baseline-progress')!
    expect(fill.style.width).toBe('50%')
  })

  it('baseline-id 未命中回落第一条 + 实例级告警一次；缺省（无属性）也取第一条', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const el = mount({ tasks: JSON.stringify(MULTI), 'show-baseline': '', 'baseline-id': 'nope', ...RANGE })
      const bl = shadowOf(el).querySelector<HTMLElement>('.baseline[data-id="a"]')!
      // 回落 b1: 03-01..03-03 → 03-01 在 col 1（轴首留白 1 档）→ left = 36，宽 = 3 × 36 = 108
      expect(Number.parseFloat(bl.style.left)).toBe(1 * 36)
      expect(Number.parseFloat(bl.style.width)).toBe(3 * 36)
      const warnMsgs = warn.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('baseline-id'))
      expect(warnMsgs.length, '实例级告警一次（后续 update 不重复）').toBe(1)
      expect(warnMsgs[0], '文案含未命中 id 与回落说明').toContain('"nope"')
      expect(warnMsgs[0]).toContain('回落')
      // 关闭再开启（触发新 update）不重复告警
      el.removeAttribute('baseline-id')
      el.setAttribute('baseline-id', 'nope')
      expect(warn.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('baseline-id')).length).toBe(1)
      // 缺省 = 第一条（与未命中等价，但无告警）
      const el2 = mount({ tasks: JSON.stringify(MULTI), 'show-baseline': '', ...RANGE })
      const bl2 = el2.shadowRoot!.querySelector<HTMLElement>('.baseline[data-id="a"]')!
      expect(Number.parseFloat(bl2.style.width)).toBe(3 * 36)
      expect(warn.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('baseline-id')).length).toBe(1)
      // 实例隔离：第二个实例未命中 → 独立告警一次（互不吞并）
      const el3 = mount({ tasks: JSON.stringify(MULTI), 'show-baseline': '', 'baseline-id': 'zzz', ...RANGE })
      expect(shadowOf(el3).querySelectorAll('.baseline[data-id="a"]').length).toBe(1)
      const zzzMsgs = warn.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('"zzz"'))
      expect(zzzMsgs.length, '新实例独立告警一次').toBe(1)
    } finally {
      warn.mockRestore()
    }
  })

  it('computeVariance(tasks, baselineId)：指定 id 按该条计算；未命中回落第一条；缺省保持旧签名行为', () => {
    const task: GanttTask = {
      id: 'a',
      name: 'A',
      start: '2026-03-05',
      end: '2026-03-09',
      baselines: [
        { id: 'b1', start: '2026-03-01', end: '2026-03-03' },
        { id: 'b2', start: '2026-03-03', end: '2026-03-05', progress: 40 },
      ],
    }
    // 命中 b2：startDelta = 05 − 03 = +2；progressDelta = 0 − 40 = −40
    const hitB2 = computeVariance([task], 'b2')[0]!
    expect(hitB2.startDelta).toBe(2)
    expect(hitB2.endDelta, 'end 03-09 vs 基线 03-05（含端右缘 +1）').toBe(4)
    expect(hitB2.progressDelta).toBe(-40)
    // 缺省 = 第一条 b1：startDelta = 05 − 01 = +4
    expect(computeVariance([task])[0]!.startDelta).toBe(4)
    // 未命中回落第一条（与缺省一致）
    expect(computeVariance([task], 'zzz')[0]!.startDelta).toBe(4)
    // 兼容：只有单 baseline 字段的任务在所有签名下行为不变
    const single: GanttTask = {
      id: 's',
      name: 'S',
      start: '2026-03-04',
      end: '2026-03-06',
      baseline: { start: '2026-03-02' },
    }
    expect(computeVariance([single])[0]!.startDelta).toBe(2)
    expect(computeVariance([single], 'default')[0]!.startDelta).toBe(2)
  })
})

// ===== 复核回归：updateTask/updateTasks 的单 baseline 通道（清洗层不物化派生数组）=====
//
// 背景：派生 baselines 一旦物化进内部模型，patch 合并 {...旧, ...patch} 会把它原样带到下一轮，
// 读侧「baselines 优先」就把 patch.baseline 的新值/删除静默遮蔽。修法 = 只物化显式 baselines，
// 单字段读时归一（taskBaselines）；本组用例锁死该契约。
describe('OASGantt updateTask/updateTasks 单 baseline 通道（读改写回归）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  const RANGE = { 'range-start': '2026-03-01', 'range-end': '2026-03-31' }
  const PLAIN = JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-05', end: '2026-03-09', progress: 40 }])

  function baselineBar(el: OASGantt): HTMLElement | null {
    return shadowOf(el).querySelector<HTMLElement>('.baseline[data-id="a"]')
  }

  it('updateTask 新增单 baseline：渲染基线条 + computeVariance 同步生效', () => {
    const el = mount({ tasks: PLAIN, 'show-baseline': '', ...RANGE })
    expect(baselineBar(el)).toBeNull()
    expect(el.updateTask('a', { baseline: { start: '2026-03-03', end: '2026-03-05' } })).toBe(true)
    const bl = baselineBar(el)
    expect(bl!.getAttribute('data-id'), '基线条出现').toBe('a')
    // 03-03..03-05（含端）→ 轴首留白 1 档下 left = 3×36，宽 = 3 天 = 108
    expect(Number.parseFloat(bl!.style.left)).toBe(3 * 36)
    expect(Number.parseFloat(bl!.style.width)).toBe(3 * 36)
    expect(computeVariance(el.tasks)[0]!.startDelta, '当前 03-05 − 基线 03-03 = +2').toBe(2)
  })

  it('updateTask 修改单 baseline：几何与差值随之更新（不被旧派生值遮蔽）', () => {
    const el = mount({
      tasks: JSON.stringify([
        {
          id: 'a',
          name: 'A',
          start: '2026-03-05',
          end: '2026-03-09',
          progress: 40,
          baseline: { start: '2026-03-03', end: '2026-03-05' },
        },
      ]),
      'show-baseline': '',
      ...RANGE,
    })
    expect(Number.parseFloat(baselineBar(el)!.style.width)).toBe(3 * 36)
    expect(el.updateTask('a', { baseline: { start: '2026-03-01', end: '2026-03-06', progress: 20 } })).toBe(true)
    const bl = baselineBar(el)!
    // 新基线 03-01..03-06 → left = 1×36，宽 = 6 天
    expect(Number.parseFloat(bl.style.left)).toBe(1 * 36)
    expect(Number.parseFloat(bl.style.width)).toBe(6 * 36)
    const v = computeVariance(el.tasks)[0]!
    expect(v.startDelta).toBe(4)
    expect(v.progressDelta, '40 − 20 = +20（单字段 progress 改值生效）').toBe(20)
  })

  it('updateTask(id, { baseline: undefined }) 删除：条消失 + tasks 读回无 baseline', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-05', end: '2026-03-09', baseline: { start: '2026-03-03' } },
      ]),
      'show-baseline': '',
      ...RANGE,
    })
    expect(baselineBar(el)!.getAttribute('data-id')).toBe('a')
    expect(el.updateTask('a', { baseline: undefined })).toBe(true)
    expect(baselineBar(el), '基线条移除').toBeNull()
    expect(el.tasks[0]!.baseline).toBeUndefined()
    expect(computeVariance(el.tasks), '无基线 → 无差值行').toEqual([])
  })

  it('updateTasks 批量：新增/修改/删除混合一次提交全部生效', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-05', end: '2026-03-09', baseline: { start: '2026-03-03' } },
        { id: 'b', name: 'B', start: '2026-03-06', end: '2026-03-08' },
      ]),
      'show-baseline': '',
      ...RANGE,
    })
    const n = el.updateTasks([
      { id: 'a', baseline: undefined }, // 删
      { id: 'b', baseline: { start: '2026-03-04', end: '2026-03-07', progress: 10 } }, // 增
    ])
    expect(n).toBe(2)
    expect(baselineBar(el), 'a 的基线已删').toBeNull()
    const bl = shadowOf(el).querySelector<HTMLElement>('.baseline[data-id="b"]')!
    expect(Number.parseFloat(bl.style.left)).toBe(4 * 36)
    expect(Number.parseFloat(bl.style.width)).toBe(4 * 36)
    expect(computeVariance(el.tasks).map((v) => v.id)).toEqual(['b'])
  })

  it('宿主读改写回循环：el.tasks → 改 baseline → 写回 el.tasks 生效', () => {
    const el = mount({ tasks: PLAIN, 'show-baseline': '', ...RANGE })
    const rows = el.tasks
    rows[0]!.baseline = { start: '2026-03-02', end: '2026-03-04', progress: 15 }
    el.tasks = rows
    const bl = baselineBar(el)!
    expect(Number.parseFloat(bl.style.left)).toBe(2 * 36)
    expect(Number.parseFloat(bl.style.width)).toBe(3 * 36)
    expect(computeVariance(el.tasks)[0]!.progressDelta).toBe(25)
  })

  it('两通道并存 baselines 优先：渲染与 computeVariance 都取 baselines 首条（单字段被忽略）', () => {
    const el = mount({
      tasks: JSON.stringify([
        {
          id: 'a',
          name: 'A',
          start: '2026-03-06',
          end: '2026-03-09',
          baseline: { start: '2026-03-01', end: '2026-03-02' },
          baselines: [{ id: 'x', start: '2026-03-04', end: '2026-03-06' }],
        },
      ]),
      'show-baseline': '',
      ...RANGE,
    })
    const bl = baselineBar(el)!
    // x: 03-04..03-06 → left = 4×36，宽 = 3 天（若单字段胜出会是 1×36 / 2 天）
    expect(Number.parseFloat(bl.style.left)).toBe(4 * 36)
    expect(Number.parseFloat(bl.style.width)).toBe(3 * 36)
    expect(computeVariance(el.tasks)[0]!.startDelta, '当前 03-06 − 基线 x 03-04 = +2').toBe(2)
  })

  it('显式 baselines 通道的 updateTask 增/删同样生效（含深拷贝隔离）', () => {
    const el = mount({
      tasks: JSON.stringify([
        {
          id: 'a',
          name: 'A',
          start: '2026-03-05',
          end: '2026-03-09',
          baselines: [{ id: 'b1', start: '2026-03-02', end: '2026-03-04' }],
        },
      ]),
      'show-baseline': '',
      ...RANGE,
    })
    expect(
      el.updateTask('a', {
        baselines: [
          { id: 'b1', start: '2026-03-04', end: '2026-03-07' },
          { id: 'b2', start: '2026-03-01' },
        ],
      }),
    ).toBe(true)
    // 缺省第一条 b1：03-04..03-07 → left 4×36，宽 4 天
    const bl = baselineBar(el)!
    expect(Number.parseFloat(bl.style.left)).toBe(4 * 36)
    expect(Number.parseFloat(bl.style.width)).toBe(4 * 36)
    // 快照深拷贝：改返回的 baselines 不影响内部
    const snapshot = el.tasks[0]!.baselines!
    snapshot[0]!.start = '2026-03-30'
    expect(Number.parseFloat(baselineBar(el)!.style.left)).toBe(4 * 36)
    // 删除：整组清空 → 无基线渲染
    expect(el.updateTask('a', { baselines: undefined })).toBe(true)
    expect(baselineBar(el)).toBeNull()
  })
})

// ===== 复核回归：计划进度刻度口径（含端日粒度，与 evm planned 同构）=====
describe('OASGantt 计划刻度与 evm 同口径（跨包对表）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('同输入下条内 data-plan-ratio === computeEvm 的 planned/budget（10 天任务 03-06 → 0.5）', () => {
    const task: GanttTask = { id: 'ev', name: 'EV', start: '2026-03-02', end: '2026-03-11' }
    const r = computeEvm([task], { rates: { taskCost: { ev: 1000 } }, statusDate: '2026-03-06' })
    expect(r.byTask[0]!.budget).toBe(1000)
    expect(r.byTask[0]!.planned, '已耗 5 天 / 工期 10 天').toBeCloseTo(500, 10)
    const ratio = r.byTask[0]!.planned / r.byTask[0]!.budget
    const el = mount({
      tasks: JSON.stringify([task]),
      'show-status-line': '',
      'status-date': '2026-03-06',
      'range-start': '2026-03-01',
      'range-end': '2026-03-31',
    })
    const tick = barOf(el, 'ev').querySelector<HTMLElement>('.plan-tick')!
    expect(Number(tick.dataset['planRatio'])).toBe(ratio)
    expect(tick.dataset['planRatio']).toBe('0.5')
  })

  it('含端边界：status = start 当日 → 1/工期；status = end 当日 → 1；status 早于 start → 0', () => {
    const task: GanttTask = { id: 'w', name: 'W', start: '2026-03-02', end: '2026-03-06' } // 5 天
    const ratios = [
      { status: '2026-03-02', want: 0.2 },
      { status: '2026-03-06', want: 1 },
      { status: '2026-03-01', want: 0 },
    ]
    for (const { status, want } of ratios) {
      const el = mount({
        tasks: JSON.stringify([task]),
        'show-status-line': '',
        'status-date': status,
        'range-start': '2026-03-01',
        'range-end': '2026-03-31',
      })
      const tick = barOf(el, 'w').querySelector<HTMLElement>('.plan-tick')!
      expect(Number(tick.dataset['planRatio']), `status ${status} → ${want}`).toBe(want)
    }
    // 与 evm planned 的比值再对一次（start 当日）
    const r = computeEvm([task], { rates: { taskCost: { w: 500 } }, statusDate: '2026-03-02' })
    expect(r.byTask[0]!.planned / 500).toBe(0.2)
  })
})
