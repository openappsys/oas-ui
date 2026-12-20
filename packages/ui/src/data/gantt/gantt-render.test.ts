import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { OASGantt } from './index.js'
import { pickVisibleLabels } from './oas-gantt.js'
import type { GanttTask } from './index.js'
import { mount, shadowOf, bars, barOf, nameRows, dragSeq, BASE_TASKS, taskSlice, tbodyOf } from './gantt-test-utils.js'

import { readShadowStyleText } from '@oas-ui/core/styles'
describe('OASGantt 渲染基础', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('任务条渲染：bar 定位/宽度（day 档 col=36，5 天条宽 180）；milestone 菱形', () => {
    const el = mount({ tasks: JSON.stringify(BASE_TASKS) })
    const t1 = barOf(el, 't1')
    expect(Number.parseFloat(t1.style.width)).toBe(5 * 36)
    const left1 = Number.parseFloat(t1.style.left)
    const t2 = barOf(el, 't2')
    expect(Number.parseFloat(t2.style.left)).toBeGreaterThan(left1)
    const m1 = barOf(el, 'm1')
    expect(m1.classList.contains('milestone')).toBe(true)
  })

  it('时间轴起始留白小：首个任务贴近左缘（起始留白 1 档；旧值 7 天把任务推到可见区右缘）', () => {
    const el = mount({ tasks: JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-03' }]) })
    // anchor = 03-02，起始留白 1 天 → 03-01 为第 0 列，任务左缘 = 1 × 36
    expect(Number.parseFloat(barOf(el, 'a').style.left)).toBe(36)
  })

  // 自身 `locale` 走统一归一链（shared/element-locale + DateTimeFormat 探针）：
  // 下划线别名 de_DE 归一为 de-DE 后渲染正常；非法标签回落全局，均不抛 RangeError
  it('locale=de_DE（下划线别名）：任务条/时间轴表头正常渲染，不抛 RangeError', () => {
    const el = mount({ tasks: JSON.stringify(BASE_TASKS), locale: 'de_DE' })
    expect(bars(el).length).toBe(3)
    expect(shadowOf(el).querySelector('.head-major')!.textContent).not.toBe('')
  })

  it('locale 非法标签：回落全局 locale 渲染，不抛错', () => {
    const el = mount({ tasks: JSON.stringify(BASE_TASKS), locale: 'not-a-locale!' })
    expect(bars(el).length).toBe(3)
    expect(shadowOf(el).querySelector('.head-major')!.textContent).not.toBe('')
  })

  it('行名超长省略号：.row-name .name 具 min-width:0 + ellipsis（flex 子项默认不收缩会硬裁）', () => {
    const el = mount({ tasks: JSON.stringify(BASE_TASKS) })
    const css = readShadowStyleText(shadowOf(el))
    expect(css).toMatch(/\.row-name \.name \{[^}]*min-width: 0/)
    expect(css).toMatch(/\.row-name \.name \{[^}]*text-overflow: ellipsis/)
  })

  it('.tbody 禁用滚动锚定：overflow-anchor: none（滚动期重建 DOM 会触发 Chrome 锚定放大，同 oas-virtual-list）', () => {
    const el = mount({ tasks: JSON.stringify(BASE_TASKS) })
    const css = readShadowStyleText(shadowOf(el))
    expect(css).toMatch(/\.tbody \{[^}]*overflow-anchor: none/)
  })

  it('名称列渲染：行名与任务一一对应；aria-label 含名称与起止', () => {
    const el = mount({ tasks: JSON.stringify(BASE_TASKS) })
    const names = nameRows(el).map((r) => r.textContent ?? '')
    expect(names.some((t) => t.includes('需求分析'))).toBe(true)
    expect(names.some((t) => t.includes('发布'))).toBe(true)
    const t1 = barOf(el, 't1')
    expect(t1.getAttribute('aria-label') ?? '').toContain('需求分析')
  })

  it('空数据：空态占位（i18n 文案非 key 本身），无任务条', () => {
    const el = mount({ tasks: '[]' })
    expect(bars(el).length).toBe(0)
    const empty = shadowOf(el).querySelector('.empty')
    expect(empty!.textContent ?? '').not.toContain('gantt.')
    expect(empty!.textContent).toBe('暂无任务')
  })

  it('slot="empty" 覆盖默认空态文案', () => {
    const el = new OASGantt()
    el.setAttribute('tasks', '[]')
    const tpl = document.createElement('template')
    tpl.setAttribute('slot', 'empty')
    tpl.content.textContent = '自定义空态'
    el.appendChild(tpl)
    document.body.appendChild(el)
    expect(shadowOf(el).querySelector('.empty')?.textContent).toContain('自定义空态')
  })

  it('点任务条派发 oas-task-click（detail { id, task }）；双击派发 oas-task-dblclick', () => {
    const el = mount({ tasks: JSON.stringify(BASE_TASKS) })
    const clicks: string[] = []
    const dbl: string[] = []
    el.addEventListener('oas-task-click', ((e: CustomEvent<{ id: string; task: { name: string } }>) => {
      clicks.push(`${e.detail.id}:${e.detail.task.name}`)
    }) as EventListener)
    el.addEventListener('oas-task-dblclick', ((e: CustomEvent<{ id: string }>) => {
      dbl.push(e.detail.id)
    }) as EventListener)
    barOf(el, 't1').click()
    barOf(el, 't2').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    expect(clicks).toEqual(['t1:需求分析'])
    expect(dbl).toEqual(['t2'])
  })

  it('每条任务渲染后派发 oas-task-render（detail { task, element }）', () => {
    const el = mount({ tasks: JSON.stringify(BASE_TASKS.slice(0, 2)) })
    const rendered: string[] = []
    el.addEventListener('oas-task-render', ((e: CustomEvent<{ task: { id: string } }>) => {
      rendered.push(e.detail.task.id)
    }) as EventListener)
    el.requestUpdate()
    expect(rendered.sort()).toEqual(['t1', 't2'])
  })

  it('非法数据清洗：坏日期/空名/非对象丢弃；缺 id 自动分配且不重复', () => {
    const el = mount({
      tasks: JSON.stringify([
        { name: '坏日期', start: 'bad' },
        { id: 'ok1', name: '', start: '2026-03-02' },
        'junk',
        { name: '合法', start: '2026-03-02' },
        { name: '合法2', start: '2026-03-03' },
      ]),
    })
    expect(el.tasks.length).toBe(2)
    const ids = el.tasks.map((t) => t.id ?? '')
    expect(new Set(ids).size).toBe(2)
    expect(ids.every((id) => id.length > 0)).toBe(true)
  })

  it('progress 越界 clamp 0-100；非法 scale 回退 day', () => {
    const el = mount({
      tasks: JSON.stringify([{ id: 'p1', name: 'x', start: '2026-03-02', end: '2026-03-03', progress: 140 }]),
      scale: 'bogus',
    })
    expect(el.tasks[0]!.progress).toBe(100)
    expect(shadowOf(el).querySelectorAll('.head-minor .unit').length).toBe(7)
  })

  it('milestone 显式声明优先：type="milestone" 即使带 end 也按里程碑渲染（菱形，end 忽略）+ console.warn 一次', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const el = mount({
        tasks: JSON.stringify([
          { id: 'm', name: '矛盾里程碑', start: '2026-03-05', end: '2026-03-10', type: 'milestone' },
        ]),
      })
      const bar = barOf(el, 'm')
      expect(bar.classList.contains('milestone')).toBe(true)
      // end 忽略：菱形宽 16px（条形则会按 end 计算宽）
      expect(bar.style.width).toBe('16px')
      expect(bar.querySelectorAll('.dia').length).toBe(1)
      // 数据矛盾告警一次（重渲染不重复告警；同值 setAttribute 会被 attrCache 短路，用 requestUpdate 触发重建）
      expect(warn.mock.calls.filter((c) => String(c[0]).includes('milestone')).length).toBe(1)
      el.requestUpdate()
      expect(warn.mock.calls.filter((c) => String(c[0]).includes('milestone')).length).toBe(1)
    } finally {
      warn.mockRestore()
    }
  })

  it('milestone 拖动：显式 type="milestone" 携带的 end 归一为 start（契约 start == end）', () => {
    const el = mount({
      tasks: JSON.stringify([{ id: 'm', name: '节点', start: '2026-03-05', end: '2026-03-10', type: 'milestone' }]),
    })
    dragSeq(barOf(el, 'm'), 36)
    expect(el.tasks[0]!.start).toBe('2026-03-06')
    // 矛盾 end 归一为 start，不留 start>end 隐患（渲染只出单点，end 语义本就忽略）
    expect(el.tasks[0]!.end).toBe('2026-03-06')
  })

  it('显式 type="milestone" 且无 end：拖动只写 start，不凭空添 end、无矛盾告警', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const el = mount({ tasks: JSON.stringify([{ id: 'm', name: '节点', start: '2026-03-05', type: 'milestone' }]) })
      dragSeq(barOf(el, 'm'), 36)
      expect(el.tasks[0]!.start).toBe('2026-03-06')
      expect(el.tasks[0]!.end).toBeUndefined()
      expect(warn.mock.calls.filter((c) => String(c[0]).includes('milestone')).length).toBe(0)
    } finally {
      warn.mockRestore()
    }
  })

  it('milestone 改期事件 oldEnd 取旧 start（勿用新 start）', () => {
    const el = mount({ tasks: JSON.stringify([{ id: 'm', name: '节点', start: '2026-03-05', type: 'milestone' }]) })
    const seen: Array<{ oldStart: string; oldEnd: string; start: string; end: string }> = []
    el.addEventListener('oas-task-change', (e) => seen.push((e as CustomEvent).detail))
    dragSeq(barOf(el, 'm'), 36)
    expect(seen).toHaveLength(1)
    expect(seen[0]!.oldStart).toBe('2026-03-05')
    expect(seen[0]!.start).toBe('2026-03-06')
    expect(seen[0]!.oldEnd, 'oldEnd 应是旧 start 而非新 start').toBe('2026-03-05')
  })

  it('start 晚于 end（日期颠倒）：清洗层自动交换 + console.warn 一次；同日任务（1 天工期）不交换', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const el = mount({
        tasks: JSON.stringify([{ id: 'x', name: '颠倒', start: '2026-03-10', end: '2026-03-05' }]),
      })
      expect(el.tasks[0]!.start).toBe('2026-03-05')
      expect(el.tasks[0]!.end).toBe('2026-03-10')
      // 交换后按正常条形渲染（03-05..03-10 含端 6 天 × 36 = 216px，非 2px 假条）
      expect(Number.parseFloat(barOf(el, 'x').style.width)).toBe(216)
      expect(warn.mock.calls.filter((c) => String(c[0]).includes('颠倒')).length).toBe(1)
      // 同日（start == end，含端语义 1 天工期）合法不交换
      const el2 = mount({
        tasks: JSON.stringify([{ id: 'y', name: '同日', start: '2026-03-05', end: '2026-03-05' }]),
      })
      expect(el2.tasks[0]!.start).toBe('2026-03-05')
      expect(el2.tasks[0]!.end).toBe('2026-03-05')
      expect(warn.mock.calls.filter((c) => String(c[0]).includes('颠倒')).length).toBe(1)
    } finally {
      warn.mockRestore()
    }
  })

  it('updateTask 颠倒 patch（start 晚于 end）同样自动交换', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const el = mount({ tasks: JSON.stringify([{ id: 't', name: 'T', start: '2026-03-02', end: '2026-03-08' }]) })
      expect(el.updateTask('t', { start: '2026-03-15' })).toBe(true)
      expect(el.tasks[0]!.start).toBe('2026-03-08')
      expect(el.tasks[0]!.end).toBe('2026-03-15')
    } finally {
      warn.mockRestore()
    }
  })

  it('start 晚于 end 自愈交换：parent / dependencies 引用不受影响（交换只动日期字段）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const el = mount({
        tasks: JSON.stringify([
          { id: 'p', name: '父', start: '2026-03-01', end: '2026-03-20', type: 'summary' },
          { id: 'c', name: '子', start: '2026-03-10', end: '2026-03-05', parent: 'p', dependencies: [{ id: 'z' }] },
          { id: 'z', name: 'Z', start: '2026-03-01', end: '2026-03-02' },
        ]),
      })
      const c = el.tasks.find((t) => t.id === 'c')!
      expect(c.start).toBe('2026-03-05')
      expect(c.end).toBe('2026-03-10')
      expect(c.parent, 'parent 指针保留').toBe('p')
      expect(c.dependencies, 'dependencies 保留').toEqual([{ id: 'z' }])
      // 行树仍按父子关系渲染（c 在 p 之下）
      const names = nameRows(el).map((r) => r.textContent ?? '')
      expect(names.findIndex((t) => t.includes('子'))).toBeGreaterThan(names.findIndex((t) => t.includes('父')))
    } finally {
      warn.mockRestore()
    }
  })

  it('显式 type:"milestone" 但有子任务：按摘要渲染（形态与聚合一致）+ 告警文案指向摘要而非里程碑', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const el = mount({
        tasks: JSON.stringify([
          {
            id: 'p',
            name: '父',
            start: '2026-03-02',
            end: '2026-03-10',
            type: 'milestone',
            children: [{ id: 'c', name: '子', start: '2026-03-02', end: '2026-03-04' }],
          },
        ]),
      })
      const bar = barOf(el, 'p')
      expect(bar.classList.contains('summary'), '有子级恒为摘要').toBe(true)
      expect(bar.classList.contains('milestone')).toBe(false)
      const msgs = warn.mock.calls.map((c) => String(c[0]))
      expect(msgs.some((m) => m.includes('milestone') && m.includes('摘要'))).toBe(true)
      expect(
        msgs.some((m) => m.includes('已按里程碑渲染')),
        '不得声称按里程碑渲染（实际是摘要）',
      ).toBe(false)
    } finally {
      warn.mockRestore()
    }
  })

  it('受控反复重写 tasks：milestone 矛盾告警去重不刷屏（warnedMilestones 生命周期）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const el = mount({
        tasks: JSON.stringify([{ id: 'm', name: 'M', start: '2026-03-05', end: '2026-03-10', type: 'milestone' }]),
      })
      const before = warn.mock.calls.length
      expect(before, '挂载时矛盾里程碑已告警一次').toBe(1)
      // 同 id 内容变更重写 → 重新清洗 + 重渲染，仍不重复告警
      el.setAttribute(
        'tasks',
        JSON.stringify([{ id: 'm', name: 'M2', start: '2026-03-05', end: '2026-03-10', type: 'milestone' }]),
      )
      el.requestUpdate()
      expect(warn.mock.calls.length).toBe(before)
    } finally {
      warn.mockRestore()
    }
  })
})

describe('OASGantt height 属性映射（--oas-gantt-height，与 oas-resource 同协议）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('① height="260" → 组件写宿主自定义属性 --oas-gantt-height:260px；宿主 height 内联不被触碰', () => {
    const el = mount({ tasks: JSON.stringify(BASE_TASKS), height: '260' })
    expect(el.style.getPropertyValue('--oas-gantt-height')).toBe('260px')
    expect(el.style.height, '组件从不写宿主 height 内联').toBe('')
    const ganttEl = shadowOf(el).querySelector<HTMLElement>('.gantt')!
    expect(ganttEl.style.height, 'shadow 内 .gantt 也不落内联高度（高度走 token 变量）').toBe('')
  })

  it('② 宿主内联 --oas-gantt-height:500px（无 height 属性）不受影响；属性接管后移除 → 归零回落（不残留）', () => {
    const el = mount({ tasks: JSON.stringify(BASE_TASKS) })
    el.style.setProperty('--oas-gantt-height', '500px')
    el.requestUpdate()
    expect(el.style.getPropertyValue('--oas-gantt-height'), '无 height 属性 → 组件不写不清宿主 token').toBe('500px')
    el.setAttribute('height', '480')
    el.requestUpdate()
    expect(el.style.getPropertyValue('--oas-gantt-height'), '属性在场：接管为 480px').toBe('480px')
    el.removeAttribute('height')
    el.requestUpdate()
    expect(el.style.getPropertyValue('--oas-gantt-height'), '移除属性：归零回落 token 缺省（不残留 480）').toBe('')
  })

  it('③ 非法值/空串：从未写过不写、写过则清除；px 后缀合法', () => {
    const el = mount({ tasks: JSON.stringify(BASE_TASKS), height: 'bad' })
    expect(el.style.getPropertyValue('--oas-gantt-height'), '非法值不写（回落 token 缺省 320）').toBe('')
    el.setAttribute('height', '480')
    el.requestUpdate()
    expect(el.style.getPropertyValue('--oas-gantt-height')).toBe('480px')
    el.setAttribute('height', 'bad')
    el.requestUpdate()
    expect(el.style.getPropertyValue('--oas-gantt-height'), '非法值清除自写值（回落 320/宿主 CSS）').toBe('')
    const el2 = mount({ tasks: JSON.stringify(BASE_TASKS), height: '' })
    expect(el2.style.getPropertyValue('--oas-gantt-height'), '空串按未设置处理').toBe('')
    const el3 = mount({ tasks: JSON.stringify(BASE_TASKS), height: '260px' })
    expect(el3.style.getPropertyValue('--oas-gantt-height'), 'px 后缀合法').toBe('260px')
  })

  it('④ 宿主自带 height 内联（无 height 属性）→ 组件不清除、不覆盖、不写变量', () => {
    const el = new OASGantt()
    el.style.height = '400px'
    el.setAttribute('tasks', JSON.stringify(BASE_TASKS))
    document.body.appendChild(el)
    expect(el.style.height, '宿主内联 height 原样保留').toBe('400px')
    expect(el.hasAttribute('height')).toBe(false)
    expect(el.style.getPropertyValue('--oas-gantt-height')).toBe('')
  })
})

describe('OASGantt row-height 属性映射（--oas-gantt-row-height，行名高度与网格行高同源）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('① row-height="32" → 组件写宿主自定义属性 --oas-gantt-row-height:32px', () => {
    const el = mount({ tasks: JSON.stringify(BASE_TASKS), 'row-height': '32' })
    expect(el.style.getPropertyValue('--oas-gantt-row-height')).toBe('32px')
  })

  it('② 无 row-height 属性 → 不写 token（.row-name 回落 CSS 缺省 36px）；宿主内联 token 不被清除', () => {
    const el = mount({ tasks: JSON.stringify(BASE_TASKS) })
    expect(el.style.getPropertyValue('--oas-gantt-row-height'), '未设置 → 不写').toBe('')
    el.style.setProperty('--oas-gantt-row-height', '40px')
    el.requestUpdate()
    expect(el.style.getPropertyValue('--oas-gantt-row-height'), '无属性时不清宿主自设 token').toBe('40px')
    el.setAttribute('row-height', '32')
    el.requestUpdate()
    expect(el.style.getPropertyValue('--oas-gantt-row-height'), '属性在场：接管').toBe('32px')
    el.removeAttribute('row-height')
    el.requestUpdate()
    expect(el.style.getPropertyValue('--oas-gantt-row-height'), '移除属性：清除自写值（不残留 32px）').toBe('')
  })

  it('③ 非法值（<20 下限 / 非数 / px 后缀与 rowHeightPx 口径一致为非法）不写；写过则清除', () => {
    const el = mount({ tasks: JSON.stringify(BASE_TASKS), 'row-height': '10' })
    expect(el.style.getPropertyValue('--oas-gantt-row-height'), '低于 20 下限不写').toBe('')
    el.setAttribute('row-height', '32px')
    el.requestUpdate()
    expect(
      el.style.getPropertyValue('--oas-gantt-row-height'),
      'px 后缀对 row-height 非法（与 rowHeightPx 回落口径一致）',
    ).toBe('')
    el.setAttribute('row-height', '28')
    el.requestUpdate()
    expect(el.style.getPropertyValue('--oas-gantt-row-height')).toBe('28px')
    el.setAttribute('row-height', 'abc')
    el.requestUpdate()
    expect(el.style.getPropertyValue('--oas-gantt-row-height'), '非法值清除自写值（回落 CSS 缺省 36px）').toBe('')
  })
})

describe('OASGantt 行 hover（hover 属性，默认开；hover="false" 关闭）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  /** hover 触发用 pointer 系事件（MouseEvent 兜底：happy-dom 未必有 PointerEvent；
   *  处理器以 pointerType !== 'touch' 放行，MouseEvent 无 pointerType 等价鼠标） */
  function firePointer(target: EventTarget, type: string): void {
    const win = window as unknown as { PointerEvent?: typeof MouseEvent }
    const evt = win.PointerEvent
      ? new win.PointerEvent(type, { bubbles: true, pointerType: 'mouse' } as PointerEventInit)
      : new MouseEvent(type, { bubbles: true })
    target.dispatchEvent(evt)
  }

  function hoverTasks(n: number): GanttTask[] {
    return Array.from({ length: n }, (_, i) => ({
      id: `t${i}`,
      name: `T${i}`,
      start: '2026-03-02',
      end: '2026-03-06',
    }))
  }

  it('① CSS：行名 hover 走 --_row-hover-bg（回落 --oas-gantt-row-hover-bg → bg-hover），定义在斑马纹之后、selected 之前', () => {
    const el = mount({ tasks: JSON.stringify(BASE_TASKS) })
    const css = readShadowStyleText(shadowOf(el))
    expect(css).toMatch(
      /\.row-name:hover\s*\{[^}]*var\(--_row-hover-bg,\s*var\(--oas-gantt-row-hover-bg,\s*var\(--oas-color-bg-hover\)\)\)/,
    )
    expect(css).toMatch(/:host\(\[hover='false'\]\)\s*\{[^}]*--_row-hover-bg:\s*transparent/)
    // 优先级序：stripe < hover < selected（源码声明序：条纹规则在 hover 之前，selected 在 hover 之后）
    const iStripe = css.indexOf('.row-name[data-stripe]')
    const iHover = css.indexOf('.row-name:hover')
    const iSelected = css.indexOf('.row-name.selected')
    expect(iStripe, '斑马纹规则在 hover 之前（条纹 < hover）').toBeGreaterThan(-1)
    expect(iHover, 'hover 规则在斑马纹之后').toBeGreaterThan(iStripe)
    expect(iSelected, 'selected 规则在 hover 之后（hover < selected）').toBeGreaterThan(iHover)
    // 时间轴 hover 装饰层：absolute + pointer-events:none + 同 token 链
    expect(css).toMatch(/\.row-hover\s*\{[^}]*position:\s*absolute[^}]*pointer-events:\s*none/)
    expect(css).toMatch(
      /\.row-hover\s*\{[^}]*var\(--_row-hover-bg,\s*var\(--oas-gantt-row-hover-bg,\s*var\(--oas-color-bg-hover\)\)\)/,
    )
    expect(OASGantt.observedAttributes, 'hover 进 observedAttributes 支持运行时切换').toContain('hover')
  })

  it('② 鼠标移入行名 → 时间轴出现 .row-hover 装饰层（top=absRowTop、height=rowH、width=canvasW）；移出清除', () => {
    const el = mount({ tasks: JSON.stringify(hoverTasks(4)) })
    const sr = shadowOf(el)
    const rowH = 36
    const name = sr.querySelector<HTMLElement>('.side-body .row-name[data-key="t1"]')!
    firePointer(name, 'pointerover')
    let layer = sr.querySelector<HTMLElement>('.row-hover')!
    expect(layer.style.top, 'hover 装饰层出现；top = 绝对行号 × 行高').toBe(`${rowH}px`)
    expect(layer.style.height).toBe(`${rowH}px`)
    expect(layer.style.width, '覆盖完整时间轴画布宽').toBe('360px')
    expect(layer.getAttribute('aria-hidden'), '装饰层对读屏隐藏').toBe('true')
    // 移到另一行 → 层跟随（不堆叠多个层）
    const name3 = sr.querySelector<HTMLElement>('.side-body .row-name[data-key="t3"]')!
    firePointer(name3, 'pointerover')
    layer = sr.querySelector<HTMLElement>('.row-hover')!
    expect(sr.querySelectorAll('.row-hover').length, '同一时刻只有一个 hover 层').toBe(1)
    expect(layer.style.top).toBe(`${3 * rowH}px`)
    // 移出左侧列表 → 层清除
    const sideBody = sr.querySelector<HTMLElement>('.side-body')!
    firePointer(sideBody, 'pointerleave')
    expect(sr.querySelector('.row-hover'), 'pointerleave 后层清除').toBeNull()
  })

  it('③ 鼠标移入任务条 → 同行点亮；hover="false" → 不生成层', () => {
    const el = mount({ tasks: JSON.stringify(hoverTasks(4)) })
    const sr = shadowOf(el)
    const bar = sr.querySelector<HTMLElement>('.bars .bar[data-id="t2"]')!
    firePointer(bar, 'pointerover')
    expect(sr.querySelector<HTMLElement>('.row-hover')?.style.top, '条 hover 点亮相同行').toBe(`${2 * 36}px`)
    // hover="false"：条与行名都不生成层
    const el2 = mount({ tasks: JSON.stringify(hoverTasks(4)), hover: 'false' })
    const sr2 = shadowOf(el2)
    firePointer(sr2.querySelector<HTMLElement>('.side-body .row-name')!, 'pointerover')
    firePointer(sr2.querySelector<HTMLElement>('.bars .bar')!, 'pointerover')
    expect(sr2.querySelector('.row-hover'), 'hover=false 零装饰层').toBeNull()
  })

  // 回归：断开重连（路由缓存摘挂 / v-if 重挂）时 cleanup 曾只把 hoverEl 引用置空、不移除节点，
  // 重连后旧层留在 shadow 里（假高亮永挂），下一次 hover 再建一个新层 → 同时两个层。
  it('④ 断开重连：旧装饰层不残留，再 hover 另一行仍只有一个层且指到该行', () => {
    const el = mount({ tasks: JSON.stringify(hoverTasks(4)) })
    const sr = shadowOf(el)
    firePointer(sr.querySelector<HTMLElement>('.side-body .row-name[data-key="t1"]')!, 'pointerover')
    expect(sr.querySelectorAll('.row-hover').length, '前置：hover 行 1 已建层').toBe(1)

    el.remove() // 断开：cleanup 应连同节点一起摘除
    expect(sr.querySelectorAll('.row-hover').length, '断开即移除装饰层节点（不留幽灵层）').toBe(0)

    document.body.appendChild(el) // 重连：render 不重建，shadow 结构原样保留
    firePointer(sr.querySelector<HTMLElement>('.side-body .row-name[data-key="t3"]')!, 'pointerover')
    const layers = [...sr.querySelectorAll<HTMLElement>('.row-hover')]
    expect(layers.length, '重连后再 hover 不得叠出第二个层').toBe(1)
    expect(layers[0]!.style.top, '唯一层指向新 hover 行（行 3）').toBe(`${3 * 36}px`)
  })

  // 回归：绘制序（同为 absolute 无 z-index → DOM 序即绘制序）必须是 条纹 < hover < 周末/假日列。
  // 运行期开 stripe 时条纹容器会插入到 .grid-canvas 之前（可能在已存在的 hover 层之后），
  // 曾把不透明的条纹压到 hover 之上 → 自定义 --oas-gantt-row-hover-bg 时奇数行 hover 静默失效。
  it('⑤ 运行期开启 stripe：条纹层仍排在 hover 层之前（任何创建顺序都保持 stripes < hover）', () => {
    const el = mount({ tasks: JSON.stringify(hoverTasks(4)) })
    const sr = shadowOf(el)
    // ① 先 hover 建层，后开 stripe（层已存在，不会重建 → 最容易翻转的顺序）
    firePointer(sr.querySelector<HTMLElement>('.side-body .row-name[data-key="t1"]')!, 'pointerover')
    el.setAttribute('stripe', '')
    const inner = sr.querySelector<HTMLElement>('.inner')!
    const order = [...inner.children].map((n) => n.className)
    expect(order.indexOf('stripe-canvas'), `实际顺序：${order.join(',')}`).toBeGreaterThan(-1)
    expect(order.indexOf('row-hover'), 'hover 层在场').toBeGreaterThan(-1)
    expect(order.indexOf('stripe-canvas'), '条纹在下（先绘）').toBeLessThan(order.indexOf('row-hover'))
    expect(order.indexOf('row-hover'), 'hover 层紧贴 .grid-canvas 之前（周末/假日列仍在其上）').toBe(
      order.indexOf('grid-canvas') - 1,
    )

    // ② 反向顺序：先开 stripe 再 hover（原正确路径不得回归）
    const el2 = mount({ tasks: JSON.stringify(hoverTasks(4)), stripe: '' })
    const sr2 = shadowOf(el2)
    firePointer(sr2.querySelector<HTMLElement>('.side-body .row-name[data-key="t2"]')!, 'pointerover')
    const order2 = [...sr2.querySelector<HTMLElement>('.inner')!.children].map((n) => n.className)
    expect(order2.indexOf('stripe-canvas')).toBeLessThan(order2.indexOf('row-hover'))

    // ③ 关 stripe 再 hover 回来：仍单层且顺序稳定
    el.removeAttribute('stripe')
    firePointer(sr.querySelector<HTMLElement>('.side-body .row-name[data-key="t2"]')!, 'pointerover')
    const order3 = [...inner.children].map((n) => n.className)
    expect(order3.indexOf('stripe-canvas'), 'stripe 关闭后容器整体移除').toBe(-1)
    expect(order3.indexOf('row-hover')).toBe(order3.indexOf('grid-canvas') - 1)
  })

  // 与 JS 的 pointerType=touch 守卫配套：触屏（hover: none）不激活 CSS :hover，避免
  // 点按后左侧行名粘住高亮、而时间轴不出装饰层（左右不一致）。happy-dom 不解析媒体查询，
  // 只能锁源码结构：:hover 规则必须落在 @media (hover: hover) 内。
  it('⑥ CSS：行名 :hover 底色仅在 (hover: hover) 媒体查询内声明（触屏不粘住）', () => {
    const el = mount({ tasks: JSON.stringify(BASE_TASKS) })
    const css = readShadowStyleText(shadowOf(el))
    const media = css.match(/@media \(hover: hover\) \{([\s\S]*?)\n\}/)?.[1] ?? ''
    expect(media, '@media (hover: hover) 块存在').toContain('.row-name:hover')
    expect(media).toMatch(/\.row-name:hover\s*\{[^}]*var\(--_row-hover-bg/)
  })
})

describe('OASGantt 刻度六档', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  const one: GanttTask[] = [{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-20' }]

  function minorCount(el: OASGantt): number {
    return shadowOf(el).querySelectorAll('.head-minor .unit').length
  }

  it('day（默认）/ week / month / quarter / year / hour 六档均渲染双层表头且粒度不同', () => {
    const day = mount({ tasks: JSON.stringify(one) })
    const dayN = minorCount(day)
    expect(dayN).toBeGreaterThan(10)
    const dayMajors = [...shadowOf(day).querySelectorAll('.head-major .unit')].map((u) => u.textContent ?? '')
    expect(dayMajors.some((t) => t.includes('2026-03'))).toBe(true)

    const week = mount({ tasks: JSON.stringify(one), scale: 'week' })
    const weekN = minorCount(week)
    expect(weekN).toBeGreaterThan(1)
    expect(weekN, 'week 档单元数应少于 day 档').toBeLessThan(dayN)
    expect(
      [...shadowOf(week).querySelectorAll('.head-minor .unit')].some((u) => (u.textContent ?? '').match(/W\d/)),
    ).toBe(true)

    const month = mount({ tasks: JSON.stringify(one), scale: 'month' })
    expect(
      [...shadowOf(month).querySelectorAll('.head-minor .unit')].some((u) => (u.textContent ?? '').includes('2026-03')),
    ).toBe(true)
    const majors = [...shadowOf(month).querySelectorAll('.head-major .unit')].map((u) => u.textContent ?? '')
    expect(majors.some((t) => t.includes('2026'))).toBe(true)

    const quarter = mount({ tasks: JSON.stringify(one), scale: 'quarter' })
    expect(
      [...shadowOf(quarter).querySelectorAll('.head-minor .unit')].some((u) => (u.textContent ?? '').includes('Q')),
    ).toBe(true)

    const year = mount({ tasks: JSON.stringify(one), scale: 'year' })
    expect(
      [...shadowOf(year).querySelectorAll('.head-minor .unit')].some((u) => (u.textContent ?? '').includes('2026')),
    ).toBe(true)

    const hour = mount({
      tasks: JSON.stringify([{ id: 'h', name: 'H', start: '2026-03-02 08:00', end: '2026-03-02 12:00' }]),
      scale: 'hour',
    })
    expect(
      [...shadowOf(hour).querySelectorAll('.head-minor .unit')].some((u) => (u.textContent ?? '').includes('08')),
    ).toBe(true)
  })

  it('主刻度标签靠 inline-start 对齐（合并格宽于视口时居中会把标签推出视口）', () => {
    const el = mount({ tasks: JSON.stringify(one) })
    const css = readShadowStyleText(shadowOf(el))
    expect(css).toMatch(/\.head-major \.unit \{[^}]*justify-content: flex-start/)
  })

  it('scale 属性切换重渲染并派发 oas-scale-change（首次吸收不派发）', () => {
    const el = mount({ tasks: JSON.stringify(one) })
    const log: string[] = []
    el.addEventListener('oas-scale-change', ((e: CustomEvent<{ scale: string }>) => {
      log.push(e.detail.scale)
    }) as EventListener)
    el.setAttribute('scale', 'month')
    expect(log).toEqual(['month'])
    expect(el.getAttribute('scale')).toBe('month')
  })

  it('轴标签抽稀纯函数：列宽不足时取漂亮步进按 N 取一（日号不堆叠）', () => {
    const dayStrides = [1, 2, 7, 14, 28]
    // 宽列：全显示
    expect(pickVisibleLabels(['01', '02', '03', '04', '05'], 40, dayStrides)).toEqual([0, 1, 2, 3, 4])
    // 窄列（16px）：步进 2（2 × 16 = 32 ≥ 2 字符估宽 13.2 + 间隙 6）
    expect(pickVisibleLabels(['01', '02', '03', '04', '05', '06'], 16, dayStrides)).toEqual([0, 2, 4])
    // 极窄列（8px）：跃到周步进 7
    expect(pickVisibleLabels(new Array(10).fill('01'), 8, dayStrides)).toEqual([0, 7])
    // 月档长标签（7 字符）：44px 列宽下步进 2，且相邻可见标签间距 ≥ 估宽 + 间隙
    const labels = new Array(12).fill('2026-09')
    const idx = pickVisibleLabels(labels, 44, [1, 2, 3, 6, 12], 6)
    expect(idx).toEqual([0, 2, 4, 6, 8, 10])
    expect(44 * (idx[1]! - idx[0]!)).toBeGreaterThanOrEqual(7 * 6.6 + 6)
    // 边界：空标签集 / 列宽不可用（无布局环境）→ 不抽稀
    expect(pickVisibleLabels([], 16, dayStrides)).toEqual([])
    expect(pickVisibleLabels(['a', 'b', 'c'], 0, dayStrides)).toEqual([0, 1, 2])
  })

  it('视口压窄：辅刻度按 N 抽稀（保留格数，仅隐藏文本），相邻可见标签间距 ≥ 2 格', () => {
    const el = mount({ tasks: JSON.stringify([{ id: 'a', name: 'A', start: '2026-02-01', end: '2026-04-30' }]) })
    const tbody = shadowOf(el).querySelector<HTMLElement>('.tbody')!
    // happy-dom 无布局：显式 mock 视口宽触发自适应列宽重排
    Object.defineProperty(tbody, 'clientWidth', { value: 200, configurable: true })
    ;(el as unknown as { onViewportResize(): void }).onViewportResize()
    const cells = [...shadowOf(el).querySelectorAll<HTMLElement>('.head-minor .unit')]
    const visible = cells.filter((c) => (c.textContent ?? '') !== '')
    expect(cells.length, '格线格数不因抽稀减少').toBeGreaterThan(visible.length)
    expect(visible.length).toBeGreaterThan(1)
    // day 档 200px 视口 / 90 天 → 列宽取到下限附近 → 步进 2：可见标签间隔 2 格
    const lefts = visible.map((c) => Number.parseFloat(c.style.left))
    const gap = lefts[1]! - lefts[0]!
    expect(gap).toBeGreaterThanOrEqual(2 * 16 - 0.001)
    for (let i = 1; i < lefts.length; i++) expect(lefts[i]! - lefts[i - 1]!).toBeCloseTo(gap, 5)
  })
})

describe('OASGantt 行树（WBS）与折叠', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  const TREE: GanttTask[] = [
    {
      id: 'p1',
      name: '阶段一',
      start: '2026-03-02',
      end: '2026-03-13',
      type: 'summary',
      children: [
        { id: 'c1', name: '设计', start: '2026-03-02', end: '2026-03-06' },
        { id: 'c2', name: '编码', start: '2026-03-04', end: '2026-03-13', progress: 50 },
      ],
    },
    { id: 't9', name: '独立任务', start: '2026-03-16', end: '2026-03-17' },
  ]

  it('children 嵌套输入自动拍平：行序父在子前；tasks 读回为扁平 parent 指针', () => {
    const el = mount({ tasks: JSON.stringify(TREE) })
    const names = nameRows(el).map((r) => r.textContent ?? '')
    const i1 = names.findIndex((t) => t.includes('阶段一'))
    const i2 = names.findIndex((t) => t.includes('设计'))
    const i3 = names.findIndex((t) => t.includes('编码'))
    expect(i1).toBe(0)
    expect(i2).toBe(1)
    expect(i3).toBe(2)
    const read = el.tasks
    expect(read.find((t) => t.id === 'c1')?.parent).toBe('p1')
    expect(read.find((t) => t.id === 'c1')?.children, '拍平后子项不再携带 children').toBeUndefined()
  })

  it('扁平 parent 指针等价：行序按数组序展开', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'p', name: '父', start: '2026-03-02', end: '2026-03-13', type: 'summary' },
        { id: 'a', name: '子A', start: '2026-03-02', end: '2026-03-06', parent: 'p' },
        { id: 'b', name: '子B', start: '2026-03-04', end: '2026-03-13', parent: 'p' },
      ]),
    })
    const names = nameRows(el).map((r) => r.textContent ?? '')
    expect(names.length).toBe(3)
    expect(names[0]).toContain('父')
    expect(names[1]).toContain('子A')
  })

  it('summary 摘要条 = 子任务时间并集（隐式推导：被引用为父的任务自动 summary）', () => {
    const el = mount({ tasks: JSON.stringify(TREE) })
    const p1 = barOf(el, 'p1')
    expect(p1.classList.contains('summary')).toBe(true)
    const c1 = barOf(el, 'c1')
    const c2 = barOf(el, 'c2')
    const left = (b: HTMLElement): number => Number.parseFloat(b.style.left)
    const width = (b: HTMLElement): number => Number.parseFloat(b.style.width)
    // 并集 [03-02, 03-13]：左缘 ≤ 子最小左缘，右缘 ≥ 子最大右缘
    expect(left(p1)).toBeLessThanOrEqual(Math.min(left(c1), left(c2)))
    expect(left(p1) + width(p1)).toBeGreaterThanOrEqual(Math.max(left(c1) + width(c1), left(c2) + width(c2)))
  })

  it('点击折叠钮收起子行：expanded 属性写回 JSON 数组（已展开集合）+ oas-expand-change；再点展开', () => {
    const el = mount({ tasks: JSON.stringify(TREE) })
    const log: Array<{ id: string; expanded: boolean }> = []
    el.addEventListener('oas-expand-change', ((e: CustomEvent<{ id: string; expanded: boolean }>) => {
      log.push({ id: e.detail.id, expanded: e.detail.expanded })
    }) as EventListener)
    const toggle = shadowOf(el).querySelector<HTMLButtonElement>('.row-name[data-key="p1"] .toggle')!
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    toggle.click()
    expect(nameRows(el).length, '折叠后子行消失').toBe(2)
    // 缺省全展开 → 折叠唯一 summary 后受控集合为空
    expect(JSON.parse(el.getAttribute('expanded') ?? '[]')).toEqual([])
    expect(log).toEqual([{ id: 'p1', expanded: false }])
    // renderWindow 重建行：重新取 toggle 引用
    const toggleAfter = shadowOf(el).querySelector<HTMLButtonElement>('.row-name[data-key="p1"] .toggle')!
    expect(toggleAfter.getAttribute('aria-expanded')).toBe('false')
    toggleAfter.click()
    expect(nameRows(el).length).toBe(4)
    expect(log.length).toBe(2)
    expect(log[1]).toEqual({ id: 'p1', expanded: true })
    expect(JSON.parse(el.getAttribute('expanded') ?? '[]')).toEqual(['p1'])
  })

  it('expanded 属性受控：集合即展开集（缺省缺省全展开；显式 [] 全收起）', () => {
    const el = mount({ tasks: JSON.stringify(TREE), expanded: '[]' })
    expect(nameRows(el).length, '受控空集合 → 全部收起').toBe(2)
    const el2 = mount({ tasks: JSON.stringify(TREE), expanded: '["p1"]' })
    expect(nameRows(el2).length).toBe(4)
  })

  it('数据 expanded:false 收起（缺省展开的例外）；点击展开后写回受控集合', () => {
    const data: GanttTask[] = [
      {
        id: 'p',
        name: '父',
        start: '2026-03-02',
        end: '2026-03-06',
        type: 'summary',
        expanded: false,
        children: [{ id: 'c', name: '子', start: '2026-03-02', end: '2026-03-03' }],
      },
    ]
    const el = mount({ tasks: JSON.stringify(data) })
    expect(nameRows(el).length).toBe(1)
    expect(el.getAttribute('expanded')).toBeNull()
    shadowOf(el).querySelector<HTMLButtonElement>('.row-name[data-key="p"] .toggle')!.click()
    expect(nameRows(el).length).toBe(2)
    expect(JSON.parse(el.getAttribute('expanded') ?? '[]')).toEqual(['p'])
  })

  it('parent 指针成环：断环按根渲染（不整图空白）+ console.warn 一次', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const el = mount({
        tasks: JSON.stringify([
          { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-04', parent: 'b' },
          { id: 'b', name: 'B', start: '2026-03-03', end: '2026-03-06', parent: 'a' },
        ]),
      })
      expect(nameRows(el).length).toBe(2)
      expect(bars(el).length).toBe(2)
      expect(warn.mock.calls.filter((c) => String(c[0]).includes('成环')).length).toBe(1)
    } finally {
      warn.mockRestore()
    }
  })

  it('悬空 parent 按根渲染（console.warn 一次）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const el = mount({
        tasks: JSON.stringify([{ id: 'x', name: '孤儿', start: '2026-03-02', end: '2026-03-03', parent: 'ghost' }]),
      })
      expect(nameRows(el).length).toBe(1)
      expect(warn.mock.calls.filter((c) => String(c[0]).includes('ghost')).length).toBe(1)
    } finally {
      warn.mockRestore()
    }
  })

  it('aria：summary 行 aria-expanded 同步；树容器 role=tree；行 role=treeitem + aria-level', () => {
    const el = mount({ tasks: JSON.stringify(TREE) })
    expect(shadowOf(el).querySelectorAll('.side-body [role="tree"]').length).toBe(1)
    const p1Row = shadowOf(el).querySelector('.row-name[data-key="p1"]')
    expect(p1Row?.getAttribute('role')).toBe('treeitem')
    expect(p1Row?.getAttribute('aria-level')).toBe('1')
    const c1Row = shadowOf(el).querySelector('.row-name[data-key="c1"]')
    expect(c1Row?.getAttribute('aria-level')).toBe('2')
  })

  it('展开集合缓存不串味：折叠 → 滚动重渲染 → 再展开，行数随受控集合变化', () => {
    const el = mount({ tasks: JSON.stringify(TREE) })
    const toggle = (): HTMLButtonElement =>
      shadowOf(el).querySelector<HTMLButtonElement>('.row-name[data-key="p1"] .toggle')!
    toggle().click()
    expect(nameRows(el).length).toBe(2)
    // 滚动重渲染复用 buildRows 缓存：仍保持收起
    shadowOf(el).querySelector<HTMLElement>('.tbody')!.dispatchEvent(new Event('scroll'))
    expect(nameRows(el).length).toBe(2)
    toggle().click()
    expect(nameRows(el).length).toBe(4)
  })

  it('group-by-project：自动生成项目根摘要并收拢同项目根任务', () => {
    const tasks: GanttTask[] = [
      { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-06', project: 'Alpha' },
      { id: 'b', name: 'B', start: '2026-03-04', end: '2026-03-10', project: 'Alpha' },
      { id: 'c', name: 'C', start: '2026-03-09', end: '2026-03-12', project: 'Beta' },
    ]
    const el = mount({ tasks: JSON.stringify(tasks), 'group-by-project': '' })
    const rows = nameRows(el)
    expect(rows.map((r) => r.dataset.key)).toEqual(['__oas_project__:Alpha', 'a', 'b', '__oas_project__:Beta', 'c'])
    expect(rows[0]!.getAttribute('aria-level')).toBe('1')
    expect(rows[1]!.getAttribute('aria-level')).toBe('2')
    expect(el.tasks, '原任务数组不被合成行污染').toHaveLength(3)
  })

  it('undo/redo：任务提交可撤销重做，外部整体重写重置历史', () => {
    const noHistory = mount({
      tasks: JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-06' }]),
    })
    noHistory.updateTask('a', { name: 'A1' })
    expect(noHistory.canUndo, 'history 未开启默认不记录').toBe(false)
    expect(noHistory.undo()).toBe(false)

    const el = mount({
      tasks: JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-06' }]),
      history: '',
    })
    const actions: string[] = []
    el.addEventListener('oas-history-change', (e) => actions.push((e as CustomEvent).detail.action))
    expect(el.canUndo).toBe(false)
    expect(el.updateTask('a', { name: 'A1' })).toBe(true)
    expect(el.updateTask('a', { name: 'A2' })).toBe(true)
    expect(el.canUndo).toBe(true)
    expect(el.undo()).toBe(true)
    expect(el.tasks[0]!.name).toBe('A1')
    expect(el.undo()).toBe(true)
    expect(el.tasks[0]!.name).toBe('A')
    expect(el.canUndo).toBe(false)
    expect(el.redo()).toBe(true)
    expect(el.tasks[0]!.name).toBe('A1')
    expect(el.canRedo).toBe(true)
    el.updateTask('a', { name: 'A3' })
    expect(el.canRedo, '新提交应清空重做栈').toBe(false)
    const id = el.addTask({ name: 'B', start: '2026-03-09', end: '2026-03-10' })
    expect(el.tasks.some((t) => t.id === id)).toBe(true)
    el.undo()
    expect(el.tasks.some((t) => t.id === id)).toBe(false)
    el.tasks = [{ id: 'x', name: 'X', start: '2026-03-01', end: '2026-03-02' }]
    expect(el.canUndo).toBe(false)
    expect(el.canRedo).toBe(false)
    expect(actions).toContain('change')
    expect(actions).toContain('undo')
    expect(actions).toContain('redo')
  })

  it('受控回写不清历史：语义相同的整体重写（含键序差异）保留撤销栈，且不记伪提交', () => {
    const el = mount({
      tasks: JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-06', alpha: 1, beta: 2 }]),
      history: '',
    })
    expect(el.updateTask('a', { name: 'A1' })).toBe(true)
    expect(el.canUndo).toBe(true)
    const echo = el.tasks // 宿主把 oas-tasks-change 的 tasks 原样写回
    el.tasks = echo
    expect(el.canUndo, '逐字节相同的受控回写不清历史').toBe(true)
    // 键序不同但语义相同（自定义字段顺序打乱）：同样不清理、不追加撤销步
    el.tasks = echo.map((t) => ({
      beta: t['beta'],
      alpha: t['alpha'],
      end: t.end,
      start: t.start,
      name: t.name,
      id: t.id,
    }))
    expect(el.canUndo, '键序差异不算语义变化').toBe(true)
    expect(el.undo(), '撤销一次即回到 A（回写未追加伪提交）').toBe(true)
    expect(el.tasks[0]!.name).toBe('A')
  })

  it('group-by-resource 按首个分配资源生成泳道，多资源任务只出现一次', () => {
    const tasks: GanttTask[] = [
      { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-03', resources: ['r1'] },
      { id: 'b', name: 'B', start: '2026-03-03', end: '2026-03-04', resources: ['r2'] },
      { id: 'c', name: 'C', start: '2026-03-04', end: '2026-03-05', resources: ['r1', 'r2'] },
      { id: 'd', name: 'D', start: '2026-03-05', end: '2026-03-06' },
    ]
    const el = mount({
      tasks: JSON.stringify(tasks),
      resources: JSON.stringify([
        { id: 'r1', name: '设计' },
        { id: 'r2', name: '开发' },
      ]),
      'group-by-resource': '',
    })
    const rows = nameRows(el)
    expect(rows.map((r) => r.dataset.key)).toEqual(['__oas_resource__:r1', 'a', 'c', '__oas_resource__:r2', 'b', 'd'])
    expect(rows[0]!.textContent).toContain('设计')
    expect(rows[3]!.textContent).toContain('开发')
    expect(el.tasks, '原任务不被泳道复制').toHaveLength(4)
  })

  it('group-by-project 关闭时保持原行序', () => {
    const tasks: GanttTask[] = [
      { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-06', project: 'Alpha' },
      { id: 'b', name: 'B', start: '2026-03-04', end: '2026-03-10', project: 'Beta' },
    ]
    const el = mount({ tasks: JSON.stringify(tasks) })
    expect(nameRows(el).map((r) => r.dataset.key)).toEqual(['a', 'b'])
  })
})

describe('OASGantt 只读三级与任务级禁用', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  function dragBar(el: OASGantt, id: string, dx = 72): void {
    dragSeq(barOf(el, id), dx)
  }

  it('readonly：拖期与拖进度全部无效（零事件）', () => {
    const el = mount({
      tasks: JSON.stringify([{ id: 't1', name: 'x', start: '2026-03-02', end: '2026-03-06', progress: 40 }]),
      readonly: '',
    })
    let changed = 0
    el.addEventListener('oas-task-change', () => changed++)
    el.addEventListener('oas-progress-change', () => changed++)
    dragBar(el, 't1')
    expect(el.tasks[0]!.start).toBe('2026-03-02')
    expect(barOf(el, 't1').querySelector('.progress-handle')).toBeNull()
    expect(changed).toBe(0)
  })

  it('dates-readonly：拖期无效、拖进度有效', () => {
    const el = mount({
      tasks: JSON.stringify([{ id: 't1', name: 'x', start: '2026-03-02', end: '2026-03-06', progress: 40 }]),
      'dates-readonly': '',
    })
    let dateChanged = 0
    el.addEventListener('oas-task-change', () => dateChanged++)
    dragBar(el, 't1')
    expect(el.tasks[0]!.start).toBe('2026-03-02')
    expect(dateChanged).toBe(0)
    dragSeq(barOf(el, 't1').querySelector<HTMLElement>('.progress-handle')!, 36)
    expect(el.tasks[0]!.progress).toBe(60)
  })

  it('progress-readonly：拖进度无效、拖期有效', () => {
    const el = mount({
      tasks: JSON.stringify([{ id: 't1', name: 'x', start: '2026-03-02', end: '2026-03-06', progress: 40 }]),
      'progress-readonly': '',
    })
    let progChanged = 0
    el.addEventListener('oas-progress-change', () => progChanged++)
    expect(barOf(el, 't1').querySelector('.progress-handle')).toBeNull()
    dragBar(el, 't1')
    expect(el.tasks[0]!.start).toBe('2026-03-04')
    expect(progChanged).toBe(0)
  })

  it('任务级 disabled：该任务禁拖、其他任务正常', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'a', name: '锁', start: '2026-03-02', end: '2026-03-04', disabled: true },
        { id: 'b', name: '自由', start: '2026-03-05', end: '2026-03-07' },
      ]),
    })
    dragBar(el, 'a')
    expect(el.tasks.find((t) => t.id === 'a')!.start).toBe('2026-03-02')
    dragBar(el, 'b')
    expect(el.tasks.find((t) => t.id === 'b')!.start).toBe('2026-03-07')
  })
})

describe('OASGantt 今日线 / 周末与假日 / tooltip / 标签', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('今日线：范围内且 show-today（默认开）→ 渲染；范围外或 show-today="false" → 隐藏（aria-hidden 装饰）', () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(new Date('2026-03-10T10:00:00'))
      const el = mount({ tasks: JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-20' }]) })
      const line = shadowOf(el).querySelector('.today-line')
      expect(line!.getAttribute('aria-hidden')).toBe('true')
      expect(line!.hasAttribute('hidden')).toBe(false)
      const el2 = mount({
        tasks: JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-20' }]),
        'show-today': 'false',
      })
      expect(shadowOf(el2).querySelector('.today-line:not([hidden])')).toBeNull()
      const el3 = mount({ tasks: JSON.stringify([{ id: 'a', name: 'A', start: '2026-05-02', end: '2026-05-20' }]) })
      expect(shadowOf(el3).querySelector('.today-line:not([hidden])')).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('周末列高亮（day 档默认开；weekends="false" 关闭）；holidays 假日高亮', () => {
    const el = mount({ tasks: JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-08' }]) })
    // 2026-03-07 是周六、03-08 是周日 → 至少 2 个高亮格
    expect(shadowOf(el).querySelectorAll('.grid-canvas .weekend').length).toBeGreaterThanOrEqual(2)
    const el2 = mount({
      tasks: JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-08' }]),
      weekends: 'false',
    })
    expect(shadowOf(el2).querySelectorAll('.grid-canvas .weekend').length).toBe(0)
    const el3 = mount({
      tasks: JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-08' }]),
      holidays: JSON.stringify(['2026-03-04']),
    })
    expect(shadowOf(el3).querySelectorAll('.grid-canvas .holiday').length).toBe(1)
  })

  it('holidaySet 缓存：同一属性原文复用同一 Set（每帧 JSON.parse 消除）；属性变更即失效，语义与逐次解析一致', () => {
    const el = mount({
      tasks: JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-08' }]),
      holidays: JSON.stringify(['2026-03-04']),
    })
    const api = el as unknown as { holidaySet(): Set<string> }
    const s1 = api.holidaySet()
    const s2 = api.holidaySet()
    expect(s2, '同属性原文 → 复用同一实例（无缓存实现每次 new Set → 此断言红）').toBe(s1)
    expect([...s1]).toEqual(['2026-03-04'])
    // 属性原文变化 → 缓存失效、内容更新
    el.setAttribute('holidays', JSON.stringify(['2026-03-05']))
    const s3 = api.holidaySet()
    expect(s3, '属性原文变化 → 换新缓存').not.toBe(s1)
    expect([...s3]).toEqual(['2026-03-05'])
    // 非法 JSON → 空集（渲染零假日格，与逐次解析语义一致）
    el.setAttribute('holidays', '{bad')
    expect(api.holidaySet().size).toBe(0)
  })

  it('tooltip：mouseenter 显示浮层（含名称），mouseleave 关闭；template[slot=tooltip] 覆盖内容', () => {
    const el = mount({
      tasks: JSON.stringify([{ id: 'a', name: '悬停我', start: '2026-03-02', end: '2026-03-06', progress: 40 }]),
    })
    const bar = barOf(el, 'a')
    bar.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    const tip = shadowOf(el).querySelector('.tooltip')
    expect(tip!.textContent ?? '').toContain('悬停我')
    bar.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }))
    expect(shadowOf(el).querySelector('.tooltip')!.hasAttribute('hidden')).toBe(true)

    const el2 = new OASGantt()
    el2.setAttribute('tasks', JSON.stringify([{ id: 'a', name: 'x', start: '2026-03-02', end: '2026-03-03' }]))
    const tpl = document.createElement('template')
    tpl.setAttribute('slot', 'tooltip')
    const b = document.createElement('b')
    b.setAttribute('data-task-name', '')
    tpl.content.appendChild(b)
    el2.appendChild(tpl)
    document.body.appendChild(el2)
    barOf(el2, 'a').dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    const tip2 = shadowOf(el2).querySelector('.tooltip')!
    expect(tip2.querySelector('[data-task-name]')?.textContent).toBe('x')
  })

  it('label-position：缺省 none（行名列已承载名称，条旁不再重复）；inside/right/left 显式开启', () => {
    const tasks = JSON.stringify([{ id: 'a', name: '标签', start: '2026-03-02', end: '2026-03-06' }])
    // 缺省：不渲染条旁/条内标签（旧缺陷：与左侧行名重复）
    const el = mount({ tasks })
    const bar = barOf(el, 'a')
    expect(bar.classList.contains('label-right')).toBe(false)
    expect(bar.classList.contains('label-inside')).toBe(false)
    expect(bar.querySelector('.bar-label')).toBeNull()
    // 显式开启：三种位置各自生效且渲染标签文本
    const el2 = mount({ tasks, 'label-position': 'inside' })
    const inside = barOf(el2, 'a')
    expect(inside.classList.contains('label-inside')).toBe(true)
    expect(inside.querySelector('.bar-label')?.textContent).toBe('标签')
    const el3 = mount({ tasks, 'label-position': 'right' })
    expect(barOf(el3, 'a').classList.contains('label-right')).toBe(true)
    const el4 = mount({ tasks, 'label-position': 'left' })
    expect(barOf(el4, 'a').classList.contains('label-left')).toBe(true)
    // 非法值回落 none（不渲染标签）
    const el5 = mount({ tasks, 'label-position': 'bogus' })
    expect(barOf(el5, 'a').querySelector('.bar-label')).toBeNull()
  })
})

describe('OASGantt RTL', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('dir=rtl：data-rtl 标记 + 条 left 镜像（ltr left + width === rtl 右缘距）', () => {
    const tasks = JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-06' }])
    const ltr = mount({ tasks })
    const rtl = mount({ tasks, dir: 'rtl' })
    expect(rtl.hasAttribute('data-rtl')).toBe(true)
    const b1 = barOf(ltr, 'a')
    const b2 = barOf(rtl, 'a')
    const l1 = Number.parseFloat(b1.style.left)
    const w = Number.parseFloat(b1.style.width)
    const l2 = Number.parseFloat(b2.style.left)
    expect(w).toBe(Number.parseFloat(b2.style.width))
    const canvasW = Number.parseFloat(shadowOf(ltr).querySelector<HTMLElement>('.inner')!.style.width)
    expect(l1 + w, 'rtl 镜像：右缘到画布右缘的距离 = ltr 左缘').toBeCloseTo(canvasW - l2, 5)
  })

  it('RTL 下拖拽方向镜像：向左拖 = 时间前进', () => {
    const tasks = JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-06' }])
    const rtl = mount({ tasks, dir: 'rtl' })
    dragSeq(barOf(rtl, 'a'), -72)
    expect(rtl.tasks[0]!.start).toBe('2026-03-04')
  })

  it('RTL：刻度表头单元格镜像（左缘 = canvasW − 区间右缘），末端格贴右缘后落回 0', () => {
    const tasks = JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-06' }])
    const rtl = mount({ tasks, dir: 'rtl' })
    const canvasW = Number.parseFloat(shadowOf(rtl).querySelector<HTMLElement>('.inner')!.style.width)
    const colW = 36
    const minors = [...shadowOf(rtl).querySelectorAll<HTMLElement>('.head-minor .unit')]
    // 最后一格覆盖 [canvasW − colW, canvasW]，镜像后左缘 = canvasW − canvasW = 0
    expect(Number.parseFloat(minors[minors.length - 1]!.style.left)).toBeCloseTo(0, 5)
    // 第二格镜像后左缘 = canvasW − 2 × colW
    expect(Number.parseFloat(minors[1]!.style.left)).toBeCloseTo(canvasW - 2 * colW, 5)
  })

  it('RTL 下 scrollToDate 走 scrollLeft 负值模型（真实浏览器 RTL：0 在最右、向左滚为负）', () => {
    const tasks = JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-06' }])
    const ltr = mount({ tasks })
    const rtl = mount({ tasks, dir: 'rtl' })
    // happy-dom 无布局：显式 mock 视口/画布尺寸（clientWidth 200、scrollWidth 360 = 画布宽 10 格，
    // 与 .inner 宽自洽 → 最大滚动量 maxScroll = 160）
    for (const el of [ltr, rtl]) {
      const tbody = shadowOf(el).querySelector<HTMLElement>('.tbody')!
      Object.defineProperty(tbody, 'clientWidth', { value: 200, configurable: true })
      Object.defineProperty(tbody, 'scrollWidth', { value: 360, configurable: true })
    }
    ltr.scrollToDate('2026-03-05')
    rtl.scrollToDate('2026-03-05')
    const canvasW = Number.parseFloat(shadowOf(ltr).querySelector<HTMLElement>('.inner')!.style.width)
    const ltrLeft = ltr.shadowRoot!.querySelector<HTMLElement>('.tbody')!.scrollLeft
    const rtlLeft = rtl.shadowRoot!.querySelector<HTMLElement>('.tbody')!.scrollLeft
    // LTR：scrollLeft = 目标物理 x − 半视口（正值模型）
    expect(ltrLeft, 'LTR 正值滚动模型（目标居中）').toBe(44)
    // RTL 物理 x 是镜像坐标（p = canvasW − x = canvasW − ltrLeft − half）：
    // scrollLeft = (p − half) − maxScroll = canvasW − ltrLeft − 2×half − maxScroll ∈ [−maxScroll, 0]
    expect(rtlLeft).toBe(canvasW - ltrLeft - 200 - 160)
    expect(rtlLeft).toBeLessThan(0)
    // 目标在时间轴起点（RTL 画布物理右端，镜像 p = canvasW → 视口左缘越上界）：钳制在 0（不越成正值）
    rtl.scrollToDate('2026-03-01')
    expect(rtl.shadowRoot!.querySelector<HTMLElement>('.tbody')!.scrollLeft).toBe(0)
    // 目标在画布最左端（RTL 视角的时间轴末端，镜像 p = 0）：钳制在 −maxScroll
    rtl.scrollToDate('2026-04-01')
    expect(rtl.shadowRoot!.querySelector<HTMLElement>('.tbody')!.scrollLeft).toBe(-160)
  })
})

describe('OASGantt 暗色 token 与样式纪律', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('样式无硬编码色值；颜色全走 CSS 变量（语义 token + 组件级 --oas-gantt-* 出口）', async () => {
    const el = mount({ tasks: JSON.stringify(BASE_TASKS) })
    const css = readShadowStyleText(shadowOf(el))
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    expect(css).toContain('--oas-gantt-bar-bg')
    expect(css).toContain('--oas-gantt-link-color')
    expect(css).toContain('--oas-gantt-today-color')
    expect(css).toContain('var(--oas-color-')
  })

  it('触摸手势：条身 touch-action pan-y（横向留给拖拽、纵向仍滚动）；手柄/进度点 none', () => {
    const el = mount({ tasks: JSON.stringify(BASE_TASKS) })
    const css = readShadowStyleText(shadowOf(el))
    expect(css).toMatch(/\.bar \{[^}]*touch-action: pan-y/)
    expect(css).toMatch(/\.handle \{[^}]*touch-action: none/)
    expect(css).toMatch(/\.progress-handle \{[^}]*touch-action: none/)
  })
})

describe('OASGantt tasks 通道与方法', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('property get/set tasks：读为拷贝；写反射 attribute + 派发 oas-tasks-change + 重渲染', () => {
    const el = mount({})
    let changed = 0
    el.addEventListener('oas-tasks-change', () => changed++)
    el.tasks = [{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-03' }]
    expect(changed).toBe(1)
    expect(el.getAttribute('tasks')).toContain('2026-03-02')
    expect(barOf(el, 'a').getAttribute('data-id')).toBe('a')
    const read = el.tasks
    expect(read).not.toBe(el.tasks)
    expect(read[0]!.id).toBe('a')
  })

  it('自定义字段透传：assignee 等白名单外字段原样保留（读/写/克隆/增量更新）', () => {
    const el = mount({
      tasks: JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-04', assignee: '张三', tag: 7 }]),
    })
    expect((el.tasks[0] as Record<string, unknown>).assignee).toBe('张三')
    expect((el.tasks[0] as Record<string, unknown>).tag).toBe(7)
    // 增量更新保留其他自定义字段
    el.updateTask('a', { progress: 50 })
    expect((el.tasks[0] as Record<string, unknown>).assignee).toBe('张三')
    // 克隆保留
    const id = el.duplicateTask('a')!
    expect((el.tasks.find((t) => t.id === id) as Record<string, unknown>).assignee).toBe('张三')
    // addTask 携带自定义字段
    const newId = el.addTask({ name: 'B', start: '2026-03-05', end: '2026-03-06', assignee: '李四' })
    expect((el.tasks.find((t) => t.id === newId) as Record<string, unknown>).assignee).toBe('李四')
  })

  it('updateTask(id, patch)：合并写回 + 派发 oas-tasks-change；找不到返回 false；非法 patch 被拒', () => {
    const el = mount({ tasks: JSON.stringify(BASE_TASKS) })
    let changed = 0
    el.addEventListener('oas-tasks-change', () => changed++)
    expect(el.updateTask('t1', { end: '2026-03-09' })).toBe(true)
    expect(el.tasks[0]!.end).toBe('2026-03-09')
    expect(changed).toBe(1)
    expect(el.updateTask('nope', { end: '2026-03-09' })).toBe(false)
    expect(el.updateTask('t1', { start: 'not-a-date' })).toBe(false)
    expect(el.tasks[0]!.start).toBe('2026-03-02')
  })

  it('updateTask 非法 end 拒绝（不把 task 悄悄降级为 milestone）；显式空串转 milestone', () => {
    const el = mount({ tasks: JSON.stringify([{ id: 't1', name: 'x', start: '2026-03-02', end: '2026-03-06' }]) })
    expect(el.updateTask('t1', { end: 'bad' })).toBe(false)
    expect(el.tasks[0]!.end).toBe('2026-03-06')
    expect(barOf(el, 't1').classList.contains('milestone')).toBe(false)
    expect(el.updateTask('t1', { end: '' })).toBe(true)
    expect(barOf(el, 't1').classList.contains('milestone')).toBe(true)
  })

  it('updateTask patch.children：子条目忽略（数据契约以扁平 parent 指针为准）+ devWarn 一次', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const el = mount({ tasks: JSON.stringify([{ id: 'p', name: 'P', start: '2026-03-02', end: '2026-03-06' }]) })
      expect(
        el.updateTask('p', {
          name: 'P2',
          children: [{ id: 'c', name: 'C', start: '2026-03-02', end: '2026-03-03' }],
        }),
      ).toBe(true)
      expect(el.tasks.length, 'patch.children 不被拍平进数据（丢弃改为告警，层级走 parent 指针）').toBe(1)
      expect(el.tasks[0]!.name).toBe('P2')
      expect(warn.mock.calls.some((c) => String(c[0]).includes('patch.children'))).toBe(true)
    } finally {
      warn.mockRestore()
    }
  })

  it('scrollToDate / scrollToToday 可用（滚到目标日期）', () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(new Date('2026-03-10T10:00:00'))
      const el = mount({ tasks: JSON.stringify(BASE_TASKS) })
      expect(() => el.scrollToDate('2026-03-15')).not.toThrow()
      expect(() => el.scrollToToday()).not.toThrow()
      expect(shadowOf(el).querySelectorAll('.bars .bar').length).toBe(3)
    } finally {
      vi.useRealTimers()
    }
  })

  it('hour 档改期写回保留时间精度（yyyy-MM-dd HH:mm）', () => {
    const el = mount({
      tasks: JSON.stringify([{ id: 'h', name: 'H', start: '2026-03-02 08:00', end: '2026-03-02 12:00' }]),
      scale: 'hour',
    })
    dragSeq(barOf(el, 'h'), 44) // 1 小时
    expect(el.tasks[0]!.start).toBe('2026-03-02 09:00')
    expect(el.tasks[0]!.end).toBe('2026-03-02 13:00')
  })
})

describe('property 通道接受 JSON 字符串（框架把静态 attribute 写成 property）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  it('tasks setter 字符串 → 解析为任务数组', () => {
    const el = mount()
    // @ts-expect-error 以字符串写入：模拟框架把静态 attribute 当 property 传入
    el.tasks = JSON.stringify([{ id: 't1', name: 'A', start: '2026-03-02', end: '2026-03-03' }])
    expect(el.tasks.length).toBe(1)
    expect(el.tasks[0]!.id).toBe('t1')
  })
})

describe('OASGantt 行斑马纹（stripe）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  const ROW_H = 36

  function flatTasks(n: number): GanttTask[] {
    return Array.from({ length: n }, (_, i) => ({
      id: `s${i}`,
      name: `S${i}`,
      start: '2026-03-02',
      end: '2026-03-06',
    }))
  }

  /** top（px）→ 绝对行号：非 windowed top = i×行高、windowed top = (window-start+i)×行高，
   *  两模式下 top/行高都是**全量绝对行号**（absRowTop 契约），断言口径统一 */
  const absOf = (top: string): number => Math.round(Number.parseFloat(top) / ROW_H)

  function stripeAbsRows(el: OASGantt): number[] {
    return [...shadowOf(el).querySelectorAll<HTMLElement>('.stripe-canvas .stripe')].map((s) => absOf(s.style.top))
  }

  /** 私有窗口：触发同步 renderWindow（不走 scroll → rAF 合帧，确定性断言） */
  const rerender = (el: OASGantt): void => (el as unknown as { renderWindow(): void }).renderWindow()

  it('① 默认关：无 .stripe-canvas/.stripe 元素、行名无 data-stripe（零额外 DOM）；stripe="false" 同样关', () => {
    const el = mount({ tasks: JSON.stringify(flatTasks(12)), height: '180', 'row-height': String(ROW_H) })
    expect(shadowOf(el).querySelector('.stripe-canvas')).toBeNull()
    expect(shadowOf(el).querySelectorAll('.stripe').length).toBe(0)
    expect(shadowOf(el).querySelectorAll('.row-name[data-stripe]').length).toBe(0)
    // 防宿主布尔绑定写成 stripe="false" 意外开启（同 auto-schedule / show-critical-path 口径）
    const el2 = mount({
      tasks: JSON.stringify(flatTasks(12)),
      stripe: 'false',
      height: '180',
      'row-height': String(ROW_H),
    })
    expect(shadowOf(el2).querySelector('.stripe-canvas')).toBeNull()
    expect(shadowOf(el2).querySelectorAll('.row-name[data-stripe]').length).toBe(0)
  })

  it('② 开启：窗口内奇数绝对行有条纹、偶数无；行名 data-stripe 同口径且与条纹集合一致', () => {
    const el = mount({
      tasks: JSON.stringify(flatTasks(24)),
      stripe: '',
      height: '180',
      'row-height': String(ROW_H),
    })
    // happy-dom 无布局：viewportH 回落 height 180 → 窗口 [0,11)，奇数绝对行 1/3/5/7/9
    const stripes = stripeAbsRows(el)
    expect(stripes, '窗口行已渲染（前提自检）').toEqual([1, 3, 5, 7, 9])
    const names = nameRows(el)
    expect(names.length).toBe(11)
    names.forEach((r) => {
      const abs = absOf(r.style.top)
      expect(r.hasAttribute('data-stripe'), `绝对行 ${abs} 的行名 data-stripe 应为 ${abs % 2 === 1}`).toBe(
        abs % 2 === 1,
      )
    })
    // 条纹集合与行名底色集合一致（无漏行/残影）
    expect(stripes).toEqual(names.filter((r) => r.hasAttribute('data-stripe')).map((r) => absOf(r.style.top)))
  })

  it('③ 滚动到中部：条纹按绝对奇偶稳定（winStart=21 → 21 有/22 无）；DOM 序着色会整体错位（反证锚点）', () => {
    const el = mount({
      tasks: JSON.stringify(flatTasks(60)),
      stripe: '',
      height: '180',
      'row-height': String(ROW_H),
    })
    const tb = tbodyOf(el)
    // scrollTop = 27×36 → floor=27，−buffer 6 → winStart=21（奇）：首个渲染行即绝对行 21
    tb.scrollTop = 27 * ROW_H
    rerender(el)
    const names = nameRows(el)
    expect(names.length, '窗口 [15,32) 共 17 行').toBe(17)
    expect(absOf(names[0]!.style.top), '首渲染行 = 绝对行 21（窗口数学自检）').toBe(21)
    // 反证锚点：DOM 序 0 若按序着色应无底色——按**绝对奇偶**必须有（winStart 为奇时两者必错位）
    expect(names[0]!.hasAttribute('data-stripe'), '绝对行 21（奇）→ 行名有底色').toBe(true)
    expect(absOf(names[1]!.style.top)).toBe(22)
    expect(names[1]!.hasAttribute('data-stripe'), '绝对行 22（偶）→ 无').toBe(false)
    for (const abs of stripeAbsRows(el)) expect(abs % 2, `条纹行 ${abs} 应为奇数绝对行`).toBe(1)
    names.forEach((r) => expect(r.hasAttribute('data-stripe')).toBe(absOf(r.style.top) % 2 === 1))
  })

  it('④ windowed 切片：条纹按全量绝对行奇偶（切片 i=0 ↔ 绝对行 21 → 有条纹）', () => {
    const el = new OASGantt()
    el.setAttribute('windowed', '')
    el.setAttribute('total', '100')
    el.setAttribute('window-start', '21')
    el.setAttribute('height', '180')
    el.setAttribute('row-height', String(ROW_H))
    el.setAttribute('stripe', '')
    el.setAttribute('tasks', taskSlice(21, 5))
    document.body.appendChild(el)
    const tb = tbodyOf(el)
    // 可视窗口与装载切片 [21,26) 相交：scrollTop = 21×36 → 全量窗口 [15,32) ∩ [21,26) → 局部 [0,5)
    tb.scrollTop = 21 * ROW_H
    rerender(el)
    const names = nameRows(el)
    expect(names.length, '切片 5 行全渲染').toBe(5)
    // 绝对行号 = window-start + 局部 i：21 奇/22 偶/23 奇/24 偶/25 奇
    names.forEach((r, i) => {
      const abs = absOf(r.style.top)
      expect(abs, 'windowed 定位按绝对行号（absRowTop 契约）').toBe(21 + i)
      expect(r.hasAttribute('data-stripe'), `绝对行 ${abs} 行名底色应为 ${abs % 2 === 1}`).toBe(abs % 2 === 1)
    })
    expect(stripeAbsRows(el)).toEqual([21, 23, 25])
  })

  it('⑤ CSS：--oas-gantt-row-stripe-bg token（缺省 bg-hover）与 .stripe/.stripe-canvas 规则（不拦指针）；行名选中态优先', () => {
    const el = mount({ tasks: JSON.stringify(flatTasks(6)), stripe: '' })
    const css = readShadowStyleText(shadowOf(el))
    expect(css).toContain('--oas-gantt-row-stripe-bg')
    expect(css).toMatch(/\.stripe-canvas \{[^}]*pointer-events: none/)
    expect(css).toMatch(/\.stripe-canvas \.stripe \{[^}]*var\(--oas-gantt-row-stripe-bg, var\(--oas-color-bg-hover\)\)/)
    expect(css).toMatch(/\.stripe-canvas \.stripe \{[^}]*pointer-events: none/)
    expect(css).toMatch(
      /\.row-name\[data-stripe\] \{[^}]*var\(--oas-gantt-row-stripe-bg, var\(--oas-color-bg-hover\)\)/,
    )
    // 同特异性下后规则胜：.row-name.selected（选中底色）须定义在 [data-stripe] 之后
    expect(css.indexOf('.row-name[data-stripe]'), '选中态背景覆盖斑马纹').toBeLessThan(
      css.indexOf('.row-name.selected'),
    )
  })

  it('⑤b CSS：周末/假日列基于组件底色不透明混合（不与斑马纹二次叠加撞色）', () => {
    const el = mount({ tasks: JSON.stringify(flatTasks(6)), stripe: '' })
    const css = readShadowStyleText(shadowOf(el))
    expect(css).toMatch(
      /\.grid-canvas \.cell \{[^}]*color-mix\(in srgb, var\(--oas-color-bg-hover\) 60%, var\(--oas-color-bg\)\)/,
    )
    expect(css).toMatch(
      /\.grid-canvas \.cell\.holiday \{[^}]*color-mix\(in srgb, var\(--oas-color-warning\) 12%, var\(--oas-color-bg\)\)/,
    )
    expect(css).not.toMatch(/\.grid-canvas \.cell \{[^}]*--oas-color-bg-hover\) 60%, transparent\)/)
  })

  it('⑥ 移除属性：条纹容器与行名底色即时清除（回归既有外观）', () => {
    const el = mount({
      tasks: JSON.stringify(flatTasks(12)),
      stripe: '',
      height: '180',
      'row-height': String(ROW_H),
    })
    expect(shadowOf(el).querySelectorAll('.stripe').length, '首屏窗口 11 行中奇数行条纹 5 条').toBe(5)
    el.removeAttribute('stripe')
    expect(shadowOf(el).querySelector('.stripe-canvas'), '关闭后容器整体移除，不留一个条纹').toBeNull()
    expect(shadowOf(el).querySelectorAll('.stripe').length).toBe(0)
    expect(shadowOf(el).querySelectorAll('.row-name[data-stripe]').length).toBe(0)
  })
})

// ===== 属性-方法撞名回归（observedAttributes 的 camelCase 与原型方法同名） =====
//
// 机制：宿主框架（Vue 等按 camelCase 做 property 桥接）或用户 JS 写 `el.rowHeight = 48`
// 会在实例上建自有属性遮蔽原型同名方法，组件内部 `this.rowHeight()` 随后抛 TypeError。
// 私有方法已改名（rowHeightPx / labelPositionMode / showTodayOn / datesReadonlyOn /
// progressReadonlyOn），此处锁定：property 写入后 attribute 通道行为仍与未写入时等价。
describe('OASGantt 属性-方法撞名回归', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('property 写入 rowHeight 后 update 不抛错，行高随 row-height 属性生效（.inner 高度 = 行数 × 行高）', () => {
    const el = mount({ tasks: JSON.stringify(BASE_TASKS) })
    ;(el as unknown as Record<string, unknown>).rowHeight = 48
    // attribute 变更同步触发 update → 内部 rowHeightPx() 调用；改名前此处抛 TypeError
    expect(() => el.setAttribute('row-height', '48')).not.toThrow()
    // 行为等价断言：BASE_TASKS 3 行 × 48px
    expect(shadowOf(el).querySelector<HTMLElement>('.inner')!.style.height).toBe('144px')
  })

  it('property 写入 labelPosition / showToday / datesReadonly / progressReadonly 后 update 不抛错，行为与 attribute 等价', () => {
    const el = mount({ tasks: JSON.stringify(BASE_TASKS) })
    const rec = el as unknown as Record<string, unknown>
    rec.labelPosition = 'inside'
    rec.showToday = false
    rec.datesReadonly = true
    rec.progressReadonly = true
    expect(() => {
      el.setAttribute('label-position', 'inside')
      el.setAttribute('show-today', 'false')
      el.setAttribute('dates-readonly', '')
      el.setAttribute('progress-readonly', '')
    }).not.toThrow()
    // label-position=inside：条旁标签渲染
    expect(barOf(el, 't1').querySelectorAll('.bar-label').length).toBe(1)
    // show-today=false：今日线隐藏
    expect(shadowOf(el).querySelector<HTMLElement>('.today-line')!.hidden).toBe(true)
    // dates-readonly / progress-readonly：拖拽手柄与进度手柄不渲染
    expect(barOf(el, 't1').querySelector('.handle')).toBeNull()
    expect(barOf(el, 't1').querySelector('.progress-handle')).toBeNull()
  })
})

// ===== 二期 opt-in 扩展（默认全关：默认形态零变化）=====
//
// G1 show-effort 工时列 / G2 show-status-line 进度线 + status-date / G3 baselines 多基线。

describe('OASGantt show-effort 工时列（opt-in）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  const TASKS: GanttTask[] = [
    { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-06', effort: 12 },
    { id: 'b', name: 'B', start: '2026-03-05', end: '2026-03-09', effort: 2.5 },
    { id: 'm', name: 'M', start: '2026-03-16' },
  ]

  it('默认关：无 .effort 节点、表头无 has-effort 且为空（默认形态零变化）', () => {
    const el = mount({ tasks: JSON.stringify(TASKS) })
    expect(shadowOf(el).querySelectorAll('.effort').length).toBe(0)
    const head = shadowOf(el).querySelector<HTMLElement>('.side-head')!
    expect(head.classList.contains('has-effort')).toBe(false)
    expect(head.textContent).toBe('')
    expect(head.querySelector('.head-effort')).toBeNull()
  })

  it('show-effort="false" 显式关闭（防宿主布尔绑定意外开启，同 stripe 口径）', () => {
    const el = mount({ tasks: JSON.stringify(TASKS), 'show-effort': 'false' })
    expect(shadowOf(el).querySelectorAll('.effort').length).toBe(0)
  })

  it('开启：表头两列 + 列头「工时」；行尾 .effort 右列，整数/小数格式化、缺失为空', () => {
    const el = mount({ tasks: JSON.stringify(TASKS), 'show-effort': '' })
    const head = shadowOf(el).querySelector<HTMLElement>('.side-head')!
    expect(head.classList.contains('has-effort')).toBe(true)
    expect(head.querySelectorAll('.head-name').length).toBe(1)
    expect(head.querySelector<HTMLElement>('.head-effort')!.textContent).toBe('工时')
    const cells = [...shadowOf(el).querySelectorAll<HTMLElement>('.row-name .effort')]
    expect(cells.length, '每行一个工时单元格').toBe(3)
    expect(cells[0]!.textContent).toBe('12')
    expect(cells[1]!.textContent, '两位小数截断去尾零').toBe('2.5')
    expect(cells[2]!.textContent, '无 effort 显示空').toBe('')
  })

  it('清洗层：负数/非有限/非数值 effort 丢弃为 undefined；展示两位小数四舍五入；超大值科学计数防超长数字', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const el = mount({
        tasks: JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-03', effort: 1.256 }]),
        'show-effort': '',
      })
      expect(el.tasks[0]!.effort, '有限数值原样保留（清洗不改动数值）').toBe(1.256)
      const cell = shadowOf(el).querySelector<HTMLElement>('.row-name .effort')!
      expect(cell.textContent).toBe('1.26')
      expect(cell.getAttribute('aria-label'), '可读名带单位（i18n gantt.effortValue）').toBe('工时 1.26 天')
      // property 通道非法值清洗：负数（对齐 costRate 口径）/非有限/非 number 一律丢弃为 undefined
      el.tasks = [{ id: 'b', name: 'B', start: '2026-03-02', end: '2026-03-03', effort: -3 }]
      expect(el.tasks[0]!.effort, '负数丢弃').toBeUndefined()
      el.tasks = [{ id: 'b', name: 'B', start: '2026-03-02', end: '2026-03-03', effort: Number.NaN }]
      expect(el.tasks[0]!.effort).toBeUndefined()
      expect(shadowOf(el).querySelector<HTMLElement>('.row-name .effort')!.textContent).toBe('')
      expect(
        shadowOf(el).querySelector<HTMLElement>('.row-name .effort')!.hasAttribute('aria-label'),
        '空值无可读名碎片',
      ).toBe(false)
      // 超大值：清洗保留（合法有限数），格式化转科学计数防 21 位长数字撑破列
      el.tasks = [{ id: 'c', name: 'C', start: '2026-03-02', end: '2026-03-03', effort: 1.5e21 }]
      expect(el.tasks[0]!.effort).toBe(1.5e21)
      const big = shadowOf(el).querySelector<HTMLElement>('.row-name .effort')!
      expect(big.textContent, '科学计数（≤ 8 字符）').toBe('1.50e+21')
    } finally {
      warn.mockRestore()
    }
  })

  it('effort 单元格可读名：aria-label 走 i18n 带单位文案（工时 N 天），空值不加', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-03', effort: 12 },
        { id: 'b', name: 'B', start: '2026-03-02', end: '2026-03-03' },
      ]),
      'show-effort': '',
    })
    const cells = shadowOf(el).querySelectorAll<HTMLElement>('.row-name .effort')
    expect(cells[0]!.getAttribute('aria-label')).toBe('工时 12 天')
    expect(cells[0]!.textContent).toBe('12')
    expect(cells[1]!.hasAttribute('aria-label'), '空值不产出可读名碎片').toBe(false)
    // en 文案由 locale 文件承载（完备性测试保证非空），此处只断 zh 缺省通道
  })

  it('工时列 CSS：行内 .effort 右对齐 + tabular-nums，与表头共用列宽 token（暗色走 token 不硬编码）', () => {
    const el = mount({ tasks: JSON.stringify(TASKS), 'show-effort': '' })
    const css = readShadowStyleText(shadowOf(el))
    expect(css).toMatch(/\.row-name \.effort \{[^}]*text-align: end/)
    expect(css).toMatch(/\.row-name \.effort \{[^}]*font-variant-numeric: tabular-nums/)
    expect(css).toMatch(/\.row-name \.effort \{[^}]*width: var\(--oas-gantt-effort-width, 56px\)/)
    expect(css).toMatch(/\.side-head \.head-effort \{[^}]*width: var\(--oas-gantt-effort-width, 56px\)/)
  })
})

describe('OASGantt show-status-line 进度线 + status-date（opt-in）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  /** 轴钉在 2026-03-01..03-31（day 档 col=36），消除锚点推断的不确定性 */
  const RANGE = { 'range-start': '2026-03-01', 'range-end': '2026-03-31' }
  const TASKS: GanttTask[] = [
    { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-11' }, // 10 天：03-04 → 2/10
    { id: 'm', name: 'M', start: '2026-03-06' }, // 里程碑：03-04 未到 → 0；03-07 已到 → 1
    { id: 'p', name: 'P', start: '2026-03-02', end: '2026-03-11', type: 'summary' },
    { id: 'c', name: 'C', start: '2026-03-02', end: '2026-03-06', parent: 'p' },
  ]

  it('默认关：状态线 hidden、条内无 .plan-tick（默认形态零变化）', () => {
    const el = mount({ tasks: JSON.stringify(TASKS), ...RANGE })
    expect(shadowOf(el).querySelector<HTMLElement>('.status-line')!.hidden).toBe(true)
    expect(shadowOf(el).querySelectorAll('.plan-tick').length).toBe(0)
  })

  it('status-date 落在范围内：竖线渲染在对应列位（col 36 × 偏移），title = 归一化日期；超出范围隐藏', () => {
    const el = mount({
      tasks: JSON.stringify(TASKS),
      'show-status-line': '',
      'status-date': '2026-03-04',
      ...RANGE,
    })
    const line = shadowOf(el).querySelector<HTMLElement>('.status-line')!
    expect(line.hidden).toBe(false)
    // 轴首留白 1 档：range-start 03-01 占 col 1 → 03-04 在 col 4 → left = 4 × 36
    expect(Number.parseFloat(line.style.left)).toBe(4 * 36)
    expect(line.title).toBe('2026-03-04')
    expect(line.getAttribute('aria-hidden')).toBe('true')
    const out = mount({
      tasks: JSON.stringify(TASKS),
      'show-status-line': '',
      'status-date': '2026-05-10',
      ...RANGE,
    })
    expect(out.shadowRoot!.querySelector<HTMLElement>('.status-line')!.hidden).toBe(true)
  })

  it('status-date 非法/缺省回落当天（fake timers 钉住 2026-03-05）', () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(new Date(2026, 2, 5, 12, 0, 0))
      for (const statusDate of ['', 'not-a-date']) {
        const attrs: Record<string, string> = { tasks: JSON.stringify(TASKS), 'show-status-line': '', ...RANGE }
        if (statusDate !== '') attrs['status-date'] = statusDate
        const el = mount(attrs)
        const line = el.shadowRoot!.querySelector<HTMLElement>('.status-line')!
        expect(line.hidden).toBe(false)
        // 03-05 在 col 5（轴首留白 1 档）
        expect(Number.parseFloat(line.style.left)).toBe(5 * 36)
        expect(line.title).toBe('2026-03-05')
      }
    } finally {
      vi.useRealTimers()
    }
  })

  it('条内计划进度刻度：普通任务按含端日粒度（10 天任务 03-04 → 0.3）；里程碑二值；summary 不画；关闭不画', () => {
    const el = mount({
      tasks: JSON.stringify(TASKS),
      'show-status-line': '',
      'status-date': '2026-03-04',
      ...RANGE,
    })
    const tickA = barOf(el, 'a').querySelector<HTMLElement>('.plan-tick')!
    expect(tickA.dataset['planRatio'], '10 天任务 status 03-04：已耗 3 天（含端）→ 0.3').toBe('0.3')
    expect(tickA.getAttribute('aria-hidden')).toBe('true')
    const tickM = barOf(el, 'm').querySelector<HTMLElement>('.plan-tick')!
    expect(tickM.dataset['planRatio'], '里程碑未到 → 0').toBe('0')
    const summaryBar = barOf(el, 'p')
    expect(summaryBar.classList.contains('summary')).toBe(true)
    expect(summaryBar.querySelector('.plan-tick'), 'summary 不画刻度').toBeNull()
    // 里程碑已过（03-07 ≥ start 03-06）→ 二值 1
    const after = mount({
      tasks: JSON.stringify(TASKS),
      'show-status-line': '',
      'status-date': '2026-03-07',
      ...RANGE,
    })
    expect(after.shadowRoot!.querySelector<HTMLElement>('.bar[data-id="m"] .plan-tick')!.dataset['planRatio']).toBe('1')
    // 子任务 c（03-02..03-06 共 5 天）：status 03-07 已到右缘 → clamp 1
    expect(after.shadowRoot!.querySelector<HTMLElement>('.bar[data-id="c"] .plan-tick')!.dataset['planRatio']).toBe('1')
    // 时刻越界：早于 start → 0；晚于 end → 1（clamp）
    const late = mount({
      tasks: JSON.stringify(TASKS),
      'show-status-line': '',
      'status-date': '2026-03-30',
      ...RANGE,
    })
    expect(late.shadowRoot!.querySelector<HTMLElement>('.bar[data-id="a"] .plan-tick')!.dataset['planRatio']).toBe('1')
    const off = mount({ tasks: JSON.stringify(TASKS), 'status-date': '2026-03-04', ...RANGE })
    expect(off.shadowRoot!.querySelectorAll('.plan-tick').length).toBe(0)
  })

  it('刻度数据属性：data-plan-ratio 精确值（10 天任务 03-06 → 0.5，含端口径），样式 token 走 warning 色族（不硬编码色值）', () => {
    const el = mount({
      tasks: JSON.stringify(TASKS),
      'show-status-line': '',
      'status-date': '2026-03-06',
      ...RANGE,
    })
    const tick = barOf(el, 'a').querySelector<HTMLElement>('.plan-tick')!
    // 精确断言：10 天任务 status 03-06 → 已耗 5 天（含端）→ 0.5（口径与 evm planned 一致，见跨包测试）
    expect(tick.dataset['planRatio']).toBe('0.5')
    const css = readShadowStyleText(shadowOf(el))
    expect(css).toMatch(
      /\.plan-tick \{[^}]*background: var\(--oas-gantt-status-line-color, var\(--oas-color-warning\)\)/,
    )
    expect(css).toMatch(
      /\.status-line \{[^}]*background: var\(--oas-gantt-status-line-color, var\(--oas-color-warning\)\)/,
    )
  })
})

// ===== 高对比（forced-colors: active）兜底契约 =====
// 系统强制色会覆盖 background、禁用 box-shadow：凡「只凭底色/阴影」传达信息的元素
// （今日线/状态线/进度刻度、周末假日列、基线条、行选中态、任务条本体、进度填充、
// 里程碑菱形）必须有 outline/border 兜底，否则高对比下信息整体不可见。

describe('OASGantt forced-colors 高对比兜底', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  function forcedBlock(el: OASGantt): string {
    const css = readShadowStyleText(shadowOf(el))
    const start = css.indexOf('@media (forced-colors: active)')
    expect(start, '存在 forced-colors 回退块').toBeGreaterThan(-1)
    return css.slice(start)
  }

  it('竖线与细条类（today/status/plan-tick/baseline/milestone 菱形）outline 兜底', () => {
    const el = mount({
      tasks: JSON.stringify(BASE_TASKS),
      'range-start': '2026-03-01',
      'range-end': '2026-03-31',
    })
    expect(forcedBlock(el)).toMatch(
      /\.today-line,\s*\.status-line,\s*\.plan-tick,\s*\.baseline,\s*\.bar\.milestone \.dia\s*\{[^}]*outline:\s*1px solid/,
    )
  })

  it('周末/假日列高亮 inset outline 兜底', () => {
    const el = mount({
      tasks: JSON.stringify(BASE_TASKS),
      'range-start': '2026-03-01',
      'range-end': '2026-03-31',
    })
    expect(forcedBlock(el)).toMatch(/\.grid-canvas \.cell\s*\{[^}]*outline:\s*1px solid[^}]*outline-offset:\s*-1px/)
  })

  it('行名选中态 inset outline 兜底（box-shadow 失效；含 RTL 高特异性选择器）', () => {
    const el = mount({
      tasks: JSON.stringify(BASE_TASKS),
      'range-start': '2026-03-01',
      'range-end': '2026-03-31',
    })
    expect(forcedBlock(el)).toMatch(
      /\.row-name\.selected,\s*:host\(\[data-rtl\]\) \.row-name\.selected\s*\{[^}]*box-shadow:\s*none[^}]*outline:\s*2px solid[^}]*outline-offset:\s*-2px/,
    )
  })

  it('任务条 border 兜底（milestone 例外）+ 进度填充前沿 border-inline-end 兜底', () => {
    const el = mount({
      tasks: JSON.stringify(BASE_TASKS),
      'range-start': '2026-03-01',
      'range-end': '2026-03-31',
    })
    const block = forcedBlock(el)
    expect(block, '任务条本体 border 兜底').toMatch(/\.bar:not\(\.milestone\)\s*\{[^}]*border:\s*1px solid/)
    expect(block, '进度前沿兜底').toMatch(/\.bar-progress\s*\{[^}]*border-inline-end:\s*2px solid/)
  })
})
