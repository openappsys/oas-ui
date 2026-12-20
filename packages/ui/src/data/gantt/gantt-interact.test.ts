import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { OASGantt } from './index.js'
import type { GanttTask } from './index.js'
import { mount, shadowOf, bars, barOf, dragSeq } from './gantt-test-utils.js'

describe('OASGantt 依赖连线（FS/SS/FF/SF）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  function mountDeps(types: Array<'fs' | 'ss' | 'ff' | 'sf'>): OASGantt {
    const a: GanttTask = { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-04' }
    const b: GanttTask = { id: 'b', name: 'B', start: '2026-03-05', end: '2026-03-08', dependencies: [] }
    for (const t of types) b.dependencies!.push({ id: 'a', type: t })
    return mount({ tasks: JSON.stringify([a, b]) })
  }

  it('四种依赖类型各画一条连线（svg.links path[data-type]）', () => {
    const el = mountDeps(['fs', 'ss', 'ff', 'sf'])
    const paths = [...shadowOf(el).querySelectorAll<SVGPathElement>('svg.links path.link[data-from]')]
    expect(paths.length).toBe(4)
    const types = paths.map((p) => p.dataset.type).sort()
    expect(types).toEqual(['ff', 'fs', 'sf', 'ss'])
    expect(paths[0]!.dataset.from).toBe('b')
    expect(paths[0]!.dataset.to).toBe('a')
  })

  it('缺省 type 回落 fs；依赖目标不存在则跳过该线', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-04' },
        { id: 'b', name: 'B', start: '2026-03-05', end: '2026-03-08', dependencies: [{ id: 'a' }, { id: 'ghost' }] },
      ]),
    })
    const paths = shadowOf(el).querySelectorAll<SVGPathElement>('svg.links path.link[data-from]')
    expect(paths.length).toBe(1)
    expect(paths[0]!.dataset.type).toBe('fs')
  })

  it('连线无障碍：可见线 aria-hidden、命中路径 role=button 可聚焦', () => {
    const el = mountDeps(['fs'])
    const svg = shadowOf(el).querySelector('svg.links')!
    expect(svg.getAttribute('aria-hidden')).toBeNull()
    expect(shadowOf(el).querySelector('.link')!.getAttribute('aria-hidden')).toBe('true')
    const hit = shadowOf(el).querySelector('.link-hit')!
    expect(hit.getAttribute('role')).toBe('button')
    expect(hit.getAttribute('tabindex')).toBe('0')
    expect(hit.getAttribute('aria-label')).toMatch(/^删除依赖: .+ → .+$/)
  })
})

describe('OASGantt 多选 / 行内重命名 / 键盘重排 / 连线键盘', () => {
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

  function stubCoarse(): void {
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q.includes('coarse'),
      media: q,
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false,
    }))
  }

  function pointer(type: string, x: number, y: number, target: EventTarget = document): void {
    const e = new PointerEvent(type, { bubbles: true, composed: true, pointerId: 1, button: 0 })
    Object.defineProperty(e, 'clientX', { value: x })
    Object.defineProperty(e, 'clientY', { value: y })
    target.dispatchEvent(e)
  }

  function stubSideRect(el: OASGantt): void {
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
  }

  function clickRow(
    el: OASGantt,
    id: string,
    mods: { shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean } = {},
  ): void {
    const row = shadowOf(el).querySelector<HTMLElement>(`.row-name[data-key="${id}"]`)!
    const down = new PointerEvent('pointerdown', { bubbles: true, composed: true, pointerId: 1, button: 0 })
    Object.defineProperty(down, 'clientX', { value: 40 })
    Object.defineProperty(down, 'clientY', { value: 40 })
    row.dispatchEvent(down)
    const up = new PointerEvent('pointerup', { bubbles: true, composed: true, pointerId: 1 })
    Object.defineProperty(up, 'shiftKey', { value: !!mods.shiftKey })
    Object.defineProperty(up, 'ctrlKey', { value: !!mods.ctrlKey })
    Object.defineProperty(up, 'metaKey', { value: !!mods.metaKey })
    document.dispatchEvent(up)
  }

  it('点击选择 / Ctrl 切换 / Shift 范围；selection property 与事件', () => {
    const el = mount({ tasks: TASKS })
    const seen: string[][] = []
    el.addEventListener('oas-selection-change', (e) => seen.push((e as CustomEvent).detail.ids))
    clickRow(el, 'x')
    expect(el.selection).toEqual(['x'])
    clickRow(el, 'z', { shiftKey: true })
    expect(el.selection).toEqual(['x', 'y', 'z'])
    clickRow(el, 'y', { ctrlKey: true })
    expect(el.selection).toEqual(['x', 'z'])
    expect(seen.length).toBe(3)
    el.selection = ['y']
    expect(shadowOf(el).querySelector('.row-name[data-key="y"]')!.classList.contains('selected')).toBe(true)
  })

  it('Delete 批量删除所选（连同后代）', () => {
    const el = mount({
      tasks: JSON.stringify([
        {
          id: 'p',
          name: 'P',
          start: '2026-03-02',
          end: '2026-03-13',
          type: 'summary',
          children: [{ id: 'c', name: 'C', start: '2026-03-02', end: '2026-03-06' }],
        },
        { id: 'x', name: 'X', start: '2026-03-09', end: '2026-03-13' },
      ]),
    })
    let changed = 0
    el.addEventListener('oas-tasks-change', () => changed++)
    clickRow(el, 'p')
    const row = shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="p"]')!
    row.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }))
    expect(el.tasks.length, '删 p + 后代 c').toBe(1)
    expect(el.tasks[0]!.id).toBe('x')
    expect(changed).toBe(1)
  })

  it('Alt+↓ 键盘同级下移（派发 oas-reparent）', () => {
    const el = mount({ tasks: TASKS })
    const seen: number[] = []
    el.addEventListener('oas-reparent', (e) => seen.push((e as CustomEvent).detail.index))
    const row = shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="x"]')!
    row.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true }))
    expect(el.tasks.map((t) => t.id)).toEqual(['y', 'x', 'z'])
    expect(seen.length).toBe(1)
  })

  it('行内重命名：双击 → Enter 提交；Esc 还原', () => {
    const el = mount({ tasks: TASKS })
    let changed = 0
    el.addEventListener('oas-tasks-change', () => changed++)
    const name = shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="x"] .name')!
    name.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, composed: true }))
    const input = shadowOf(el).querySelector<HTMLInputElement>('.rename-input')!
    expect(input.value).toBe('X')
    input.value = 'X 改名'
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(el.tasks.find((t) => t.id === 'x')!.name).toBe('X 改名')
    expect(changed).toBe(1)
    // Esc 还原
    const name2 = shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="x"] .name')!
    name2.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, composed: true }))
    const input2 = shadowOf(el).querySelector<HTMLInputElement>('.rename-input')!
    input2.value = '不该改'
    input2.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(el.tasks.find((t) => t.id === 'x')!.name).toBe('X 改名')
    expect(shadowOf(el).querySelector('.rename-input')).toBeNull()
  })

  it('行内重命名 IME 组合态 Enter 不提交任务改名且不 preventDefault，组合结束后恢复', () => {
    const el = mount({ tasks: TASKS })
    let changed = 0
    el.addEventListener('oas-tasks-change', () => changed++)
    const name = shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="x"] .name')!
    name.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, composed: true }))
    const input = shadowOf(el).querySelector<HTMLInputElement>('.rename-input')!
    input.value = '中文候选'

    input.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }))
    const composingEv = new KeyboardEvent('keydown', {
      key: 'Enter',
      isComposing: true,
      bubbles: true,
      cancelable: true,
    })
    input.dispatchEvent(composingEv)
    expect(composingEv.defaultPrevented).toBe(false)
    const legacyEv = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    Object.defineProperty(legacyEv, 'keyCode', { value: 229 })
    input.dispatchEvent(legacyEv)
    expect(legacyEv.defaultPrevented).toBe(false)
    expect(changed).toBe(0)
    expect(el.tasks.find((t) => t.id === 'x')!.name).toBe('X')
    expect(shadowOf(el).querySelector('.rename-input'), '组合态 Enter 不得退出编辑态').toBeInstanceOf(HTMLInputElement)

    input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }))
    const normalEv = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    input.dispatchEvent(normalEv)
    expect(normalEv.defaultPrevented).toBe(true)
    expect(el.tasks.find((t) => t.id === 'x')!.name).toBe('中文候选')
    expect(changed).toBe(1)
  })

  it('连线键盘：命中路径聚焦 + Enter 删除依赖', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-06' },
        { id: 'b', name: 'B', start: '2026-03-09', end: '2026-03-13', dependencies: [{ id: 'a' }] },
      ]),
    })
    let fired = 0
    el.addEventListener('oas-dependencies-change', () => fired++)
    const hit = shadowOf(el).querySelector<SVGPathElement>('.link-hit[data-from="b"][data-to="a"]')!
    hit.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(fired).toBe(1)
    expect(el.tasks.find((t) => t.id === 'b')!.dependencies).toBeUndefined()
  })

  it('readonly：行键盘不改父子 / 不删任务', () => {
    const el = mount({ tasks: TASKS, readonly: '' })
    let reparent = 0
    let changed = 0
    el.addEventListener('oas-reparent', () => reparent++)
    el.addEventListener('oas-tasks-change', () => changed++)
    const row = shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="x"]')!
    row.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true }))
    row.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }))
    row.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }))
    expect(reparent).toBe(0)
    expect(changed).toBe(0)
    expect(el.tasks.length).toBe(3)
  })

  it('toggle 键盘激活不被行 keydown 劫持', () => {
    const el = mount({
      tasks: JSON.stringify([
        {
          id: 'p',
          name: 'P',
          start: '2026-03-02',
          end: '2026-03-13',
          type: 'summary',
          children: [{ id: 'c', name: 'C', start: '2026-03-02', end: '2026-03-06' }],
        },
      ]),
    })
    const toggle = shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="p"] .toggle')!
    toggle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(el.selection, '行未因 toggle 回车被选中').toEqual([])
  })

  it('removeTasks 派发 selection-change 并清锚点', () => {
    const el = mount({ tasks: TASKS })
    clickRow(el, 'x')
    expect(el.selection).toEqual(['x'])
    let sel = 0
    el.addEventListener('oas-selection-change', () => sel++)
    el.removeTasks(['x'])
    expect(sel).toBe(1)
    expect(el.selection).toEqual([])
    expect(el.tasks.length).toBe(2)
  })

  it('行 Delete 不连带删除已选连线（stopPropagation）', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-06' },
        { id: 'b', name: 'B', start: '2026-03-09', end: '2026-03-13', dependencies: [{ id: 'a' }] },
        { id: 'x', name: 'X', start: '2026-03-16', end: '2026-03-20' },
      ]),
    })
    const hit = shadowOf(el).querySelector<SVGPathElement>('.link-hit[data-from="b"][data-to="a"]')!
    hit.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true })) // 选中连线
    clickRow(el, 'x') // 选中 x
    const row = shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="x"]')!
    row.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }))
    expect(el.tasks.find((t) => t.id === 'b')!.dependencies, '连线保留').toEqual([{ id: 'a' }])
    expect(el.tasks.some((t) => t.id === 'x')).toBe(false)
  })

  it('重命名中窗口重建不卡死（可再次重命名）', () => {
    const el = mount({ tasks: TASKS })
    const name = shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="x"] .name')!
    name.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, composed: true }))
    expect(shadowOf(el).querySelectorAll('.rename-input').length).toBe(1)
    // onScroll 的窗口重建经 rAF 合帧（同帧多次 scroll 只重建一次）→ 手动 flush 触发重建
    const cbs: FrameRequestCallback[] = []
    const orig = globalThis.requestAnimationFrame
    globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => {
      cbs.push(cb)
      return cbs.length
    }) as typeof requestAnimationFrame
    try {
      shadowOf(el).querySelector('.tbody')!.dispatchEvent(new Event('scroll')) // 触发窗口重建
      cbs[0]!(0)
    } finally {
      globalThis.requestAnimationFrame = orig
    }
    const name2 = shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="x"] .name')!
    name2.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, composed: true }))
    expect(shadowOf(el).querySelectorAll('.rename-input').length, '重建后仍可重命名').toBe(1)
  })

  it('重命名 Enter 提交后输入框移除', () => {
    const el = mount({ tasks: TASKS })
    const name = shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="x"] .name')!
    name.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, composed: true }))
    const input = shadowOf(el).querySelector<HTMLInputElement>('.rename-input')!
    input.value = 'X2'
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(shadowOf(el).querySelector('.rename-input')).toBeNull()
    expect(el.tasks.find((t) => t.id === 'x')!.name).toBe('X2')
  })

  it('roving：仅活动行 tabIndex=0，其余 -1；点击行更新停靠点', () => {
    const el = mount({ tasks: TASKS })
    const rows = [...shadowOf(el).querySelectorAll<HTMLElement>('.row-name')]
    expect(rows.filter((r) => r.tabIndex === 0).length).toBe(1)
    clickRow(el, 'y')
    const rows2 = [...shadowOf(el).querySelectorAll<HTMLElement>('.row-name')]
    expect(rows2.find((r) => r.dataset.key === 'y')!.tabIndex).toBe(0)
    expect(rows2.find((r) => r.dataset.key === 'x')!.tabIndex).toBe(-1)
  })

  it('readonly：鼠标点选与键盘空格一致（可选），但不重排/不删', () => {
    const el = mount({ tasks: TASKS, readonly: '' })
    clickRow(el, 'x')
    expect(el.selection).toEqual(['x'])
    el.selection = []
    const row = shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="y"]')!
    row.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }))
    expect(el.selection).toEqual(['y'])
    let changed = 0
    el.addEventListener('oas-tasks-change', () => changed++)
    row.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }))
    expect(changed).toBe(0)
  })

  it('APG：已展开父行按 → 焦点进首个子级', () => {
    const el = mount({
      tasks: JSON.stringify([
        {
          id: 'p',
          name: 'P',
          start: '2026-03-02',
          end: '2026-03-13',
          type: 'summary',
          children: [{ id: 'c', name: 'C', start: '2026-03-02', end: '2026-03-06' }],
        },
      ]),
    })
    const row = shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="p"]')!
    row.focus()
    row.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    expect(shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="c"]')!.tabIndex).toBe(0)
  })

  it('removeTasks 清洗悬空依赖并对受影响后继派 dependencies-change', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-06' },
        { id: 'b', name: 'B', start: '2026-03-09', end: '2026-03-13', dependencies: [{ id: 'a' }] },
      ]),
    })
    const deps: string[] = []
    el.addEventListener('oas-dependencies-change', (e) => deps.push((e as CustomEvent).detail.taskId))
    el.removeTasks(['a'])
    expect(deps).toEqual(['b'])
    expect(el.tasks.find((t) => t.id === 'b')!.dependencies).toBeUndefined()
  })

  it('键盘批量删除跳过 disabled 任务', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'x', name: 'X', start: '2026-03-02', end: '2026-03-06' },
        { id: 'd', name: 'D', start: '2026-03-09', end: '2026-03-13', disabled: true },
      ]),
    })
    clickRow(el, 'x')
    clickRow(el, 'd', { ctrlKey: true })
    expect(el.selection).toEqual(['x', 'd'])
    const row = shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="x"]')!
    row.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }))
    expect(
      el.tasks.some((t) => t.id === 'x'),
      'x 删除',
    ).toBe(false)
    expect(
      el.tasks.some((t) => t.id === 'd'),
      'disabled 保留',
    ).toBe(true)
  })

  it('行聚焦按 Delete 不误删已选连线（不冒泡到 document）', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-06' },
        { id: 'b', name: 'B', start: '2026-03-09', end: '2026-03-13', dependencies: [{ id: 'a' }] },
        { id: 'y', name: 'Y', start: '2026-03-16', end: '2026-03-20' },
      ]),
    })
    const hit = shadowOf(el).querySelector<SVGPathElement>('.link-hit[data-from="b"][data-to="a"]')!
    hit.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    const row = shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="y"]')!
    row.focus()
    row.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }))
    expect(el.tasks.find((t) => t.id === 'b')!.dependencies, '连线保留').toEqual([{ id: 'a' }])
  })

  it('removeTasks 未知 id / 空数组：不派事件、数据不变', () => {
    const el = mount({ tasks: TASKS })
    let changed = 0
    el.addEventListener('oas-tasks-change', () => changed++)
    el.removeTasks(['ghost'])
    el.removeTasks([])
    expect(changed).toBe(0)
    expect(el.tasks.length).toBe(3)
  })

  it('RTL：Alt+← 缩进（方向镜像）', () => {
    const el = mount({
      dir: 'rtl',
      tasks: JSON.stringify([
        {
          id: 'p',
          name: 'P',
          start: '2026-03-02',
          end: '2026-03-13',
          type: 'summary',
          children: [{ id: 'c', name: 'C', start: '2026-03-02', end: '2026-03-06' }],
        },
        { id: 'x', name: 'X', start: '2026-03-16', end: '2026-03-20' },
      ]),
    })
    const row = shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="x"]')!
    row.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', altKey: true, bubbles: true }))
    expect(el.tasks.find((t) => t.id === 'x')!.parent).toBe('p')
  })

  it('外部重写 tasks 剪枝选中/锚点（无幽灵 id，派发 selection-change）', () => {
    const el = mount({ tasks: TASKS })
    const seen: string[][] = []
    el.addEventListener('oas-selection-change', (e) => seen.push((e as CustomEvent).detail.ids))
    clickRow(el, 'x')
    clickRow(el, 'z', { shiftKey: true })
    expect(el.selection).toEqual(['x', 'y', 'z'])
    el.tasks = [{ id: 'z', name: 'Z', start: '2026-03-16', end: '2026-03-20' }]
    expect(el.selection).toEqual(['z'])
    expect(seen.at(-1)).toEqual(['z'])
    // 锚点被剪 → 之后 Shift 点击退化为单选，不产生空区间
    clickRow(el, 'z', { shiftKey: true })
    expect(el.selection).toEqual(['z'])
  })

  it('条上 Delete/Backspace 不冒泡误删已选连线', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-06' },
        { id: 'b', name: 'B', start: '2026-03-09', end: '2026-03-13', dependencies: [{ id: 'a' }] },
      ]),
    })
    const hit = shadowOf(el).querySelector<HTMLElement>('.link-hit')!
    hit.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(shadowOf(el).querySelectorAll('.link-hit.selected').length).toBe(1)
    const bar = barOf(el, 'b')
    bar.focus()
    bar.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, composed: true }))
    expect(el.tasks.find((t) => t.id === 'b')!.dependencies?.length).toBe(1)
  })

  it('行 treeitem 暴露 aria-posinset / aria-setsize（同级全集，含折叠子级）', () => {
    const el = mount({
      tasks: JSON.stringify([
        {
          id: 'p1',
          name: 'P1',
          start: '2026-03-02',
          end: '2026-03-13',
          type: 'summary',
          children: [
            { id: 'c1', name: 'C1', start: '2026-03-02', end: '2026-03-06' },
            { id: 'c2', name: 'C2', start: '2026-03-09', end: '2026-03-13' },
          ],
        },
        { id: 'p2', name: 'P2', start: '2026-03-16', end: '2026-03-20' },
      ]),
    })
    const rp1 = shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="p1"]')!
    expect(rp1.getAttribute('aria-posinset')).toBe('1')
    expect(rp1.getAttribute('aria-setsize')).toBe('2')
    const rc2 = shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="c2"]')!
    expect(rc2.getAttribute('aria-posinset')).toBe('2')
    expect(rc2.getAttribute('aria-setsize')).toBe('2')
  })

  it('snap 平移（month 档）：日历整格平移，工期不变', () => {
    const el = mount({
      scale: 'month',
      tasks: JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-06' }]),
    })
    const colW = (el as unknown as { colW(): number }).colW()
    dragSeq(barOf(el, 'a'), colW)
    const t = el.tasks[0]!
    // month 档：整格平移（吸附到月单元起点），但工期（天数）保持一致，不产生月末幻影日期
    expect(t.start).not.toBe('2026-03-02')
    expect(t.start.startsWith('2026-04')).toBe(true)
    // 用日历日差（UTC 构造）避免 DST 时区下 ms/86400000 出现 ±1 天抖动
    const dayOf = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10))
    expect((dayOf(t.end!) - dayOf(t.start)) / 86400000).toBe(4)
  })

  it('month 档：零位移点按 / 微抖条不静默改期（snap n=0 恒等）', () => {
    const el = mount({
      scale: 'month',
      tasks: JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-06' }]),
    })
    let changed = 0
    el.addEventListener('oas-task-change', () => changed++)
    const bar = barOf(el, 'a')
    dragSeq(bar, 0) // 零位移：不得把日期锚到月首
    expect(changed, '零位移不应改期').toBe(0)
    expect(el.tasks[0]!.start).toBe('2026-03-02')
    dragSeq(bar, 10) // 微抖（< 半列宽，round → 0）同样不改期
    expect(changed, '微抖不应改期').toBe(0)
    expect(el.tasks[0]!.start).toBe('2026-03-02')
  })

  it('resize 零位移不静默改期（month/week 短任务）+ month 右拖不反向跳', () => {
    for (const scale of ['month', 'week']) {
      const el = mount({
        scale,
        tasks: JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-06' }]),
      })
      let changed = 0
      el.addEventListener('oas-task-change', () => changed++)
      dragSeq(shadowOf(el).querySelector<HTMLElement>('.bar[data-id="a"] .handle-start')!, 0)
      dragSeq(shadowOf(el).querySelector<HTMLElement>('.bar[data-id="a"] .handle-end')!, 0)
      expect(changed, `${scale} 零位移不应改期`).toBe(0)
      expect(el.tasks[0]!.start).toBe('2026-03-02')
      expect(el.tasks[0]!.end).toBe('2026-03-06')
    }
    // month 档 4 天任务右拖起点：最短跨度钳制须夹在原区间内，不得跳到原 start 之前
    const el = mount({
      scale: 'month',
      tasks: JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-06' }]),
    })
    const colW = (el as unknown as { colW(): number }).colW()
    dragSeq(shadowOf(el).querySelector<HTMLElement>('.bar[data-id="a"] .handle-start')!, colW)
    expect(Date.parse(el.tasks[0]!.start)).toBeGreaterThanOrEqual(Date.parse('2026-03-02'))
  })

  it('month 档键盘 Shift+→ 整体平移，不产生 start>end（工期不变）', () => {
    const el = mount({
      scale: 'month',
      tasks: JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-06' }]),
    })
    // 键盘改期监听在条上（onBarKeyDown），须派发到 .bar 而非行
    const bar = barOf(el, 'a')
    bar.focus()
    bar.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true }))
    const t = el.tasks[0]!
    expect(t.start, '应有实际平移（非零操作）').not.toBe('2026-03-02')
    expect(Date.parse(t.start), 'start 应早于 end（不得颠倒）').toBeLessThan(Date.parse(t.end!))
    const dayOf = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10))
    expect((dayOf(t.end!) - dayOf(t.start)) / 86400000, '工期应保持 4 天').toBe(4)
  })

  it('显式带 end 的里程碑前移跨过残留 end 不产生 start>end（end 归一为 start）', () => {
    const el = mount({
      scale: 'month',
      tasks: JSON.stringify([{ id: 'm', name: 'M', type: 'milestone', start: '2026-03-02', end: '2026-03-05' }]),
    })
    const bar = barOf(el, 'm')
    bar.focus()
    bar.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true }))
    const t = el.tasks[0]!
    expect(Date.parse(t.start), '不得颠倒 start>end').toBeLessThanOrEqual(Date.parse(t.end!))
    expect(t.end, 'end 归一为 start').toBe(t.start)
  })

  it('coarse：渲染重排手柄，从手柄拖拽触发 reparent', () => {
    stubCoarse()
    try {
      const el = mount({ tasks: TASKS })
      const handle = shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="x"] .row-drag')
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
      const seen: Array<{ id: string; parent: string | null; index: number }> = []
      el.addEventListener('oas-reparent', (e) => seen.push((e as CustomEvent).detail))
      const down = new PointerEvent('pointerdown', { bubbles: true, composed: true, pointerId: 1, button: 0 })
      Object.defineProperty(down, 'clientX', { value: 0 })
      Object.defineProperty(down, 'clientY', { value: 0 })
      handle!.dispatchEvent(down)
      const move = new PointerEvent('pointermove', { bubbles: true, composed: true, pointerId: 1 })
      Object.defineProperty(move, 'clientX', { value: 0 })
      Object.defineProperty(move, 'clientY', { value: 2 * 36 + 9 })
      document.dispatchEvent(move)
      document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true, pointerId: 1 }))
      expect(seen).toEqual([{ id: 'x', parent: null, index: 1 }])
      expect(el.tasks.map((t) => t.id)).toEqual(['y', 'x', 'z'])
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('coarse：点条揭示连线点、点空白收起', () => {
    stubCoarse()
    try {
      const el = mount({ tasks: TASKS })
      const bar = barOf(el, 'x')
      bar.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true, pointerId: 1 }))
      expect(bar.classList.contains('touch-active')).toBe(true)
      const outside = document.createElement('div')
      document.body.appendChild(outside)
      outside.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
      expect(barOf(el, 'x').classList.contains('touch-active')).toBe(false)
      pointer('pointerup', 0, 0) // 收尾：关闭条拖拽 ctx，避免 doc 监听残留到后续用例
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('coarse：点手柄（未达判拖阈值）不改变选择', () => {
    stubCoarse()
    try {
      const el = mount({ tasks: TASKS })
      stubSideRect(el)
      const handle = shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="x"] .row-drag')!
      pointer('pointerdown', 0, 0, handle)
      pointer('pointerup', 0, 0)
      expect(el.selection).toEqual([])
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('coarse：进行中的条拖拽存在时手柄被守卫忽略（零 reparent）', () => {
    stubCoarse()
    try {
      const el = mount({ tasks: TASKS })
      stubSideRect(el)
      let fired = 0
      el.addEventListener('oas-reparent', () => fired++)
      pointer('pointerdown', 100, 100, barOf(el, 'x')) // 开始条拖拽 → dragCtx
      const handle = shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="y"] .row-drag')!
      // 手柄同 x 起手：条拖拽 dx=0 不收口（否则收口走 update()→cancelReparent 会遮蔽守卫，造成假绿）
      pointer('pointerdown', 100, 0, handle) // 手柄应被 dragCtx 守卫拦下
      pointer('pointermove', 100, 10)
      pointer('pointerup', 100, 10)
      expect(fired).toBe(0)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('coarse：readonly 下从手柄判拖不重排', () => {
    stubCoarse()
    try {
      const el = mount({ tasks: TASKS, readonly: '' })
      stubSideRect(el)
      let fired = 0
      el.addEventListener('oas-reparent', () => fired++)
      const handle = shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="x"] .row-drag')!
      pointer('pointerdown', 0, 0, handle)
      pointer('pointermove', 0, 80)
      pointer('pointerup', 0, 80)
      expect(fired).toBe(0)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('attribute 通道重写 tasks 同样剪枝并补发 selection-change', () => {
    const el = mount({ tasks: TASKS })
    const seen: string[][] = []
    el.addEventListener('oas-selection-change', (e) => seen.push((e as CustomEvent).detail.ids))
    clickRow(el, 'x')
    clickRow(el, 'z', { shiftKey: true })
    expect(el.selection).toEqual(['x', 'y', 'z'])
    el.setAttribute('tasks', JSON.stringify([{ id: 'z', name: 'Z', start: '2026-03-16', end: '2026-03-20' }]))
    expect(el.selection).toEqual(['z'])
    expect(seen.length).toBe(3)
    expect(seen.at(-1)).toEqual(['z'])
  })

  it('coarse：揭示态在窗口重建后保持', () => {
    stubCoarse()
    try {
      const el = mount({ tasks: TASKS })
      barOf(el, 'x').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true, pointerId: 1 }))
      expect(barOf(el, 'x').classList.contains('touch-active')).toBe(true)
      el.setAttribute('scale', 'week') // 触发 rebuild（renderWindow → renderBars）
      expect(barOf(el, 'x').classList.contains('touch-active')).toBe(true)
      pointer('pointerup', 0, 0)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('悬空 parent 的任务归根：aria-posinset/setsize 按根同级计算', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'x', name: 'X', start: '2026-03-02', end: '2026-03-06', parent: 'ghost' },
        { id: 'y', name: 'Y', start: '2026-03-09', end: '2026-03-13' },
      ]),
    })
    const rx = shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="x"]')!
    const ry = shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="y"]')!
    expect([rx.getAttribute('aria-posinset'), rx.getAttribute('aria-setsize')]).toEqual(['1', '2'])
    expect([ry.getAttribute('aria-posinset'), ry.getAttribute('aria-setsize')]).toEqual(['2', '2'])
  })
})

describe('OASGantt 拖拽三件套（改期/拉伸/进度）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  function mountDrag(extra: Record<string, string> = {}): OASGantt {
    return mount({
      tasks: JSON.stringify([{ id: 't1', name: '任务', start: '2026-03-02', end: '2026-03-06', progress: 40 }]),
      ...extra,
    })
  }

  it('拖条改期：右移 2 天（day 档 72px）→ start/end 写回 + oas-task-change（old/new）+ oas-tasks-change + 属性反射', () => {
    const el = mountDrag()
    const changes: Array<Record<string, unknown>> = []
    let tasksChanged = 0
    el.addEventListener('oas-task-change', ((e: CustomEvent<Record<string, unknown>>) => {
      changes.push({ ...e.detail })
    }) as EventListener)
    el.addEventListener('oas-tasks-change', () => tasksChanged++)
    dragSeq(barOf(el, 't1'), 72)
    expect(changes.length).toBe(1)
    expect(changes[0]!.id).toBe('t1')
    expect(changes[0]!.oldStart).toBe('2026-03-02')
    expect(changes[0]!.oldEnd).toBe('2026-03-06')
    expect(changes[0]!.start).toBe('2026-03-04')
    expect(changes[0]!.end).toBe('2026-03-08')
    expect(tasksChanged).toBe(1)
    expect(el.tasks[0]!.start).toBe('2026-03-04')
    expect(JSON.parse(el.getAttribute('tasks') ?? '[]')[0].start).toBe('2026-03-04')
  })

  it('零位移松开：零事件零写回', () => {
    const el = mountDrag()
    let changed = 0
    el.addEventListener('oas-task-change', () => changed++)
    el.addEventListener('oas-tasks-change', () => changed++)
    dragSeq(barOf(el, 't1'), 0)
    expect(changed).toBe(0)
    expect(el.tasks[0]!.start).toBe('2026-03-02')
  })

  it('拉伸左手柄：+1 天 → start 后移；右手柄：+2 天 → end 后移（task-change 均派发）', () => {
    const el = mountDrag()
    const hStart = barOf(el, 't1').querySelector<HTMLElement>('.handle-start')!
    dragSeq(hStart, 36)
    expect(el.tasks[0]!.start).toBe('2026-03-03')
    expect(el.tasks[0]!.end).toBe('2026-03-06')
    const hEnd = barOf(el, 't1').querySelector<HTMLElement>('.handle-end')!
    dragSeq(hEnd, 72)
    expect(el.tasks[0]!.end).toBe('2026-03-08')
    expect(el.tasks[0]!.start).toBe('2026-03-03')
  })

  it('拉伸钳制：end 不得小于 start（右手柄拖过起点被钳回）', () => {
    const el = mountDrag()
    const hEnd = barOf(el, 't1').querySelector<HTMLElement>('.handle-end')!
    dragSeq(hEnd, -36 * 10)
    expect(el.tasks[0]!.end).toBe('2026-03-02')
    expect(el.tasks[0]!.start).toBe('2026-03-02')
  })

  it('拖进度手柄：+36px（条宽 180 的 1/5）→ progress 40→60 + oas-progress-change + oas-tasks-change', () => {
    const el = mountDrag()
    const prog: number[] = []
    let tasksChanged = 0
    el.addEventListener('oas-progress-change', ((e: CustomEvent<{ progress: number }>) => {
      prog.push(e.detail.progress)
    }) as EventListener)
    el.addEventListener('oas-tasks-change', () => tasksChanged++)
    const handle = barOf(el, 't1').querySelector<HTMLElement>('.progress-handle')!
    dragSeq(handle, 36)
    expect(prog).toEqual([60])
    expect(el.tasks[0]!.progress).toBe(60)
    expect(tasksChanged).toBe(1)
  })

  it('Esc 取消拖拽：视觉回滚、零事件零写回', () => {
    const el = mountDrag()
    let changed = 0
    el.addEventListener('oas-task-change', () => changed++)
    el.addEventListener('oas-tasks-change', () => changed++)
    const bar = barOf(el, 't1')
    const down = new PointerEvent('pointerdown', { bubbles: true, composed: true, pointerId: 1 })
    Object.defineProperty(down, 'clientX', { value: 100 })
    bar.dispatchEvent(down)
    const move = new PointerEvent('pointermove', { bubbles: true, composed: true, pointerId: 1 })
    Object.defineProperty(move, 'clientX', { value: 172 })
    bar.dispatchEvent(move)
    bar.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    const up = new PointerEvent('pointerup', { bubbles: true, composed: true, pointerId: 1 })
    Object.defineProperty(up, 'clientX', { value: 172 })
    bar.dispatchEvent(up)
    expect(changed).toBe(0)
    expect(el.tasks[0]!.start).toBe('2026-03-02')
    // 视觉回滚到拖前精确位置：anchor=03-01（起始留白 1 档）→ 03-02 落在第 1 列，left = 36；
    // end 含端语义 03-02..03-06 = 5 天 → 宽 180
    expect(Number.parseFloat(bar.style.left)).toBe(36)
    expect(Number.parseFloat(bar.style.width)).toBe(5 * 36)
  })

  it('拖拽中视口 resize（自适应列宽重排）：拖拽终止回滚（零事件，ctx.bar 不悬在脱节 DOM 上）', () => {
    const el = mountDrag()
    let changed = 0
    el.addEventListener('oas-task-change', () => changed++)
    const bar = barOf(el, 't1')
    const down = new PointerEvent('pointerdown', { bubbles: true, composed: true, pointerId: 1 })
    Object.defineProperty(down, 'clientX', { value: 100 })
    bar.dispatchEvent(down)
    const move = new PointerEvent('pointermove', { bubbles: true, composed: true, pointerId: 1 })
    Object.defineProperty(move, 'clientX', { value: 172 })
    bar.dispatchEvent(move)
    // ResizeObserver 回调路径：视口宽变化 → 列宽重排会重建 bars 层，
    // 进行中的拖拽必须先终止（否则 ctx.bar 持已脱离 DOM 的旧节点，视觉断线）
    ;(el as unknown as { onViewportResize(): void }).onViewportResize()
    const up = new PointerEvent('pointerup', { bubbles: true, composed: true, pointerId: 1 })
    Object.defineProperty(up, 'clientX', { value: 172 })
    document.dispatchEvent(up)
    expect(changed).toBe(0)
    expect(el.tasks[0]!.start).toBe('2026-03-02')
  })

  it('pointercancel 回滚（零事件）', () => {
    const el = mountDrag()
    let changed = 0
    el.addEventListener('oas-task-change', () => changed++)
    const bar = barOf(el, 't1')
    const down = new PointerEvent('pointerdown', { bubbles: true, composed: true, pointerId: 1 })
    Object.defineProperty(down, 'clientX', { value: 100 })
    bar.dispatchEvent(down)
    bar.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, composed: true, pointerId: 1 }))
    const up = new PointerEvent('pointerup', { bubbles: true, composed: true, pointerId: 1 })
    Object.defineProperty(up, 'clientX', { value: 200 })
    bar.dispatchEvent(up)
    expect(changed).toBe(0)
    expect(el.tasks[0]!.start).toBe('2026-03-02')
  })

  it('milestone 可拖移动（只改 start；end 保持缺省）', () => {
    const el = mount({ tasks: JSON.stringify([{ id: 'm', name: '节点', start: '2026-03-05' }]) })
    dragSeq(barOf(el, 'm'), 36)
    expect(el.tasks[0]!.start).toBe('2026-03-06')
    expect(el.tasks[0]!.end).toBeUndefined()
  })

  it('snap="false"：按像素比例平移（非整格）', () => {
    const el = mountDrag({ snap: 'false' })
    dragSeq(barOf(el, 't1'), 18) // 半格 ≈ 半天
    const start = el.tasks[0]!.start
    expect(start).toContain(' ')
    expect(start.endsWith('12:00')).toBe(true)
  })

  it('拖拽中外部 tasks 属性重写 → 拖拽终止回滚（零事件）', () => {
    const el = mountDrag()
    let changed = 0
    el.addEventListener('oas-task-change', () => changed++)
    const bar = barOf(el, 't1')
    const down = new PointerEvent('pointerdown', { bubbles: true, composed: true, pointerId: 1 })
    Object.defineProperty(down, 'clientX', { value: 100 })
    bar.dispatchEvent(down)
    const move = new PointerEvent('pointermove', { bubbles: true, composed: true, pointerId: 1 })
    Object.defineProperty(move, 'clientX', { value: 172 })
    bar.dispatchEvent(move)
    // 外部受控写回（同值重写即可触发 update）
    el.setAttribute(
      'tasks',
      JSON.stringify([{ id: 't1', name: '任务', start: '2026-03-02', end: '2026-03-06', progress: 40 }]),
    )
    const up = new PointerEvent('pointerup', { bubbles: true, composed: true, pointerId: 1 })
    Object.defineProperty(up, 'clientX', { value: 172 })
    bar.dispatchEvent(up)
    expect(changed).toBe(0)
    expect(el.tasks[0]!.start).toBe('2026-03-02')
  })

  it('键盘改期：聚焦条上 Shift+ArrowRight 移动 1 格（oas-task-change 收口）', () => {
    const el = mountDrag()
    const bar = barOf(el, 't1')
    bar.focus()
    bar.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true }))
    expect(el.tasks[0]!.start).toBe('2026-03-03')
    expect(el.tasks[0]!.end).toBe('2026-03-07')
  })
})

describe('OASGantt 行拖拽改父子 / 重排（reparent）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  const ROWS = JSON.stringify([
    {
      id: 'p1',
      name: 'P1',
      start: '2026-03-02',
      end: '2026-03-13',
      type: 'summary',
      children: [{ id: 'c1', name: 'C1', start: '2026-03-02', end: '2026-03-06' }],
    },
    { id: 'x', name: 'X', start: '2026-03-02', end: '2026-03-06' },
    { id: 'y', name: 'Y', start: '2026-03-09', end: '2026-03-13' },
  ])

  function dragRow(el: OASGantt, dragId: string, targetRowIndex: number, clientX: number, rowH = 36): void {
    const row = shadowOf(el).querySelector<HTMLElement>(`.row-name[data-key="${dragId}"]`)!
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
    row.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true, pointerId: 1, button: 0 }))
    const move = new PointerEvent('pointermove', { bubbles: true, composed: true, pointerId: 1 })
    Object.defineProperty(move, 'clientX', { value: clientX })
    Object.defineProperty(move, 'clientY', { value: targetRowIndex * rowH + rowH / 4 })
    document.dispatchEvent(move)
    document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true, pointerId: 1 }))
  }

  it('拖到目标前（before）：改同级顺序，派发 oas-reparent { id, parent:null, index }', () => {
    const el = mount({ tasks: ROWS })
    const seen: Array<{ id: string; parent: string | null; index: number }> = []
    el.addEventListener('oas-reparent', (e) => seen.push((e as CustomEvent).detail))
    // 行序：p1(0) c1(1) x(2) y(3)；把 y 拖到 x 之上
    dragRow(el, 'y', 2, 0)
    expect(seen).toEqual([{ id: 'y', parent: null, index: 1 }])
    expect(el.tasks.map((t) => t.id)).toEqual(['p1', 'c1', 'y', 'x'])
  })

  it('拖到目标上（inside）：成为目标子级，派发 parent=target、index=0', () => {
    const el = mount({ tasks: ROWS })
    const seen: Array<{ id: string; parent: string | null; index: number }> = []
    el.addEventListener('oas-reparent', (e) => seen.push((e as CustomEvent).detail))
    // 指针深入右侧 → 落到 x 之下
    dragRow(el, 'y', 2, 200)
    expect(seen).toEqual([{ id: 'y', parent: 'x', index: 0 }])
    expect(el.tasks.find((t) => t.id === 'y')!.parent).toBe('x')
  })

  it('防环：不允许把父拖进自己的后代，零事件', () => {
    const el = mount({ tasks: ROWS })
    let fired = 0
    el.addEventListener('oas-reparent', () => fired++)
    dragRow(el, 'p1', 1, 200) // 目标是 c1（p1 的子级）
    expect(fired).toBe(0)
    expect(el.tasks.find((t) => t.id === 'p1')!.parent).toBeUndefined()
  })

  it('readonly：不启动重排，零事件', () => {
    const el = mount({ tasks: ROWS, readonly: '' })
    let fired = 0
    el.addEventListener('oas-reparent', () => fired++)
    dragRow(el, 'y', 2, 0)
    expect(fired).toBe(0)
  })
})

describe('OASGantt 依赖连线交互编辑', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  const TASKS = JSON.stringify([
    { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-06' },
    { id: 'b', name: 'B', start: '2026-03-09', end: '2026-03-13' },
  ])

  function stubBar(el: OASGantt, id: string, left: number, width = 50): HTMLElement {
    const bar = shadowOf(el).querySelector<HTMLElement>(`.bars .bar[data-id="${id}"]`)!
    bar.getBoundingClientRect = () =>
      ({
        left,
        right: left + width,
        top: 0,
        bottom: 22,
        width,
        height: 22,
        x: left,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect
    return bar
  }

  function linkDrag(el: OASGantt, src: string, endpoint: 'start' | 'end', tgtX: number, tgtY = 11): void {
    const from = stubBar(el, src, 100)
    stubBar(el, src === 'a' ? 'b' : 'a', 300)
    const dot = from.querySelector<HTMLElement>(`.link-${endpoint}`)!
    dot.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true, pointerId: 1, button: 0 }))
    const move = new PointerEvent('pointermove', { bubbles: true, composed: true, pointerId: 1 })
    Object.defineProperty(move, 'clientX', { value: tgtX })
    Object.defineProperty(move, 'clientY', { value: tgtY })
    document.dispatchEvent(move)
    const up = new PointerEvent('pointerup', { bubbles: true, composed: true, pointerId: 1 })
    Object.defineProperty(up, 'clientX', { value: tgtX })
    Object.defineProperty(up, 'clientY', { value: tgtY })
    document.dispatchEvent(up)
  }

  it('从条 end 拖到目标条左半 → 建 fs 依赖，派发 oas-dependencies-change', () => {
    const el = mount({ tasks: TASKS })
    const seen: Array<{ taskId: string; dependencies: Array<{ id: string; type?: string }> }> = []
    el.addEventListener('oas-dependencies-change', (e) => seen.push((e as CustomEvent).detail))
    linkDrag(el, 'a', 'end', 310) // 目标 b [300,350]，左半 → start
    expect(seen).toEqual([{ taskId: 'b', dependencies: [{ id: 'a', type: 'fs' }] }])
    expect(el.tasks.find((t) => t.id === 'b')!.dependencies).toEqual([{ id: 'a', type: 'fs' }])
  })

  it('同源同型去重、同源多型可并存', () => {
    const el = mount({ tasks: TASKS })
    let fired = 0
    el.addEventListener('oas-dependencies-change', () => fired++)
    linkDrag(el, 'a', 'start', 310) // ss
    expect(el.tasks.find((t) => t.id === 'b')!.dependencies).toEqual([{ id: 'a', type: 'ss' }])
    expect(fired).toBe(1)
    linkDrag(el, 'a', 'start', 310) // 同源同型 → 去重，零事件
    expect(el.tasks.find((t) => t.id === 'b')!.dependencies).toEqual([{ id: 'a', type: 'ss' }])
    expect(fired, '同源同型去重不派发').toBe(1)
    linkDrag(el, 'a', 'end', 310) // fs → 与 ss 并存
    expect(el.tasks.find((t) => t.id === 'b')!.dependencies).toEqual([
      { id: 'a', type: 'ss' },
      { id: 'a', type: 'fs' },
    ])
    expect(fired).toBe(2)
  })

  it('点连线选中 → Delete 删除依赖并派发 oas-dependencies-change', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-06' },
        { id: 'b', name: 'B', start: '2026-03-09', end: '2026-03-13', dependencies: [{ id: 'a' }] },
      ]),
    })
    const hit = shadowOf(el).querySelector<SVGPathElement>('.link-hit[data-from="b"][data-to="a"]')!
    let fired = 0
    el.addEventListener('oas-dependencies-change', () => fired++)
    hit.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(hit.classList.contains('selected')).toBe(true)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }))
    expect(fired).toBe(1)
    expect(el.tasks.find((t) => t.id === 'b')!.dependencies).toBeUndefined()
  })

  it('readonly：不渲染连线点与命中路径', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-06' },
        { id: 'b', name: 'B', start: '2026-03-09', end: '2026-03-13', dependencies: [{ id: 'a' }] },
      ]),
      readonly: '',
    })
    expect(shadowOf(el).querySelectorAll('.link-dot').length).toBe(0)
    expect(shadowOf(el).querySelectorAll('.link-hit').length).toBe(0)
    expect(shadowOf(el).querySelectorAll('.link').length).toBe(1) // 可见连线仍在
  })
})

describe('OASGantt 评审修复回归', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  function dragRow(el: OASGantt, dragId: string, targetIdx: number, clientX: number, rowH = 36): void {
    const row = shadowOf(el).querySelector<HTMLElement>(`.row-name[data-key="${dragId}"]`)!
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
    row.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true, pointerId: 1, button: 0 }))
    const move = new PointerEvent('pointermove', { bubbles: true, composed: true, pointerId: 1 })
    Object.defineProperty(move, 'clientX', { value: clientX })
    Object.defineProperty(move, 'clientY', { value: targetIdx * rowH + rowH / 4 })
    document.dispatchEvent(move)
    document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true, pointerId: 1 }))
  }

  it('parent 成环数据下行拖拽不死循环（访问集守卫）', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'A', name: 'A', start: '2026-03-02', end: '2026-03-06', parent: 'B' },
        { id: 'B', name: 'B', start: '2026-03-02', end: '2026-03-06', parent: 'A' },
        { id: 'C', name: 'C', start: '2026-03-09', end: '2026-03-13' },
      ]),
    })
    let fired = 0
    el.addEventListener('oas-reparent', () => fired++)
    dragRow(el, 'C', 0, 0) // 拖到 A 之上（A 处于环内）——旧实现会死循环
    expect(fired).toBe(1) // 完成一次重排即证明未挂起；同时锁「确实生效」而非静默吞
  })

  it('零变化重排（原地/顺序未变）不派发事件', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'x', name: 'X', start: '2026-03-02', end: '2026-03-06' },
        { id: 'y', name: 'Y', start: '2026-03-09', end: '2026-03-13' },
      ]),
    })
    let fired = 0
    el.addEventListener('oas-reparent', () => fired++)
    dragRow(el, 'x', 1, 0) // x 拖到 y 之上（本就 x 在 y 前）→ 顺序不变
    expect(fired).toBe(0)
  })

  it('RTL：目标条物理左半 = 语义 end（建 ff 而非 fs）', () => {
    const el = mount({
      dir: 'rtl',
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-06' },
        { id: 'b', name: 'B', start: '2026-03-09', end: '2026-03-13' },
      ]),
    })
    const seen: string[] = []
    el.addEventListener('oas-dependencies-change', (e) => seen.push((e as CustomEvent).detail.dependencies[0].type))
    const bars = shadowOf(el).querySelector('.bars')!
    const rect = (id: string, left: number) => {
      const b = bars.querySelector(`.bar[data-id="${id}"]`) as HTMLElement
      b.getBoundingClientRect = () =>
        ({
          left,
          right: left + 50,
          top: 0,
          bottom: 22,
          width: 50,
          height: 22,
          x: left,
          y: 0,
          toJSON: () => ({}),
        }) as DOMRect
      return b
    }
    const from = rect('a', 100)
    rect('b', 300)
    const dot = from.querySelector<HTMLElement>('.link-end')!
    dot.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true, pointerId: 1, button: 0 }))
    const move = new PointerEvent('pointermove', { bubbles: true, composed: true, pointerId: 1 })
    Object.defineProperty(move, 'clientX', { value: 310 }) // 物理左半
    Object.defineProperty(move, 'clientY', { value: 11 })
    document.dispatchEvent(move)
    const up = new PointerEvent('pointerup', { bubbles: true, composed: true, pointerId: 1 })
    Object.defineProperty(up, 'clientX', { value: 310 })
    Object.defineProperty(up, 'clientY', { value: 11 })
    document.dispatchEvent(up)
    expect(seen).toEqual(['ff'])
  })

  it('同源多类型依赖：选中删除只删该类型（按 type 作用域）', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-06' },
        {
          id: 'b',
          name: 'B',
          start: '2026-03-09',
          end: '2026-03-13',
          dependencies: [
            { id: 'a', type: 'fs' },
            { id: 'a', type: 'ss' },
          ],
        },
      ]),
    })
    const hit = shadowOf(el).querySelector<SVGPathElement>('.link-hit[data-from="b"][data-to="a"][data-type="fs"]')!
    hit.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }))
    expect(el.tasks.find((t) => t.id === 'b')!.dependencies).toEqual([{ id: 'a', type: 'ss' }])
  })

  it('Delete 仅在组件持有焦点时生效：焦点移至外部输入则不删', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-06' },
        { id: 'b', name: 'B', start: '2026-03-09', end: '2026-03-13', dependencies: [{ id: 'a' }] },
      ]),
    })
    const hit = shadowOf(el).querySelector<SVGPathElement>('.link-hit[data-from="b"][data-to="a"]')!
    hit.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    const input = document.createElement('input')
    document.body.appendChild(input)
    input.focus()
    let fired = 0
    el.addEventListener('oas-dependencies-change', () => fired++)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }))
    expect(fired, '焦点在宿主输入时不劫持 Delete').toBe(0)
    expect(el.tasks.find((t) => t.id === 'b')!.dependencies).toEqual([{ id: 'a' }])
  })

  it('行拖拽 Esc 取消：零事件', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'x', name: 'X', start: '2026-03-02', end: '2026-03-06' },
        { id: 'y', name: 'Y', start: '2026-03-09', end: '2026-03-13' },
      ]),
    })
    let fired = 0
    el.addEventListener('oas-reparent', () => fired++)
    const row = shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="y"]')!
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
    row.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true, pointerId: 1, button: 0 }))
    const move = new PointerEvent('pointermove', { bubbles: true, composed: true, pointerId: 1 })
    Object.defineProperty(move, 'clientX', { value: 0 })
    Object.defineProperty(move, 'clientY', { value: 9 })
    document.dispatchEvent(move)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true, pointerId: 1 }))
    expect(fired).toBe(0)
  })

  function linkDrag(el: OASGantt, src: string, endpoint: 'start' | 'end', tgtX: number, tgtY = 11): void {
    const bars = shadowOf(el).querySelector('.bars')!
    const rect = (id: string, left: number) => {
      const b = bars.querySelector(`.bar[data-id="${id}"]`) as HTMLElement
      b.getBoundingClientRect = () =>
        ({
          left,
          right: left + 50,
          top: 0,
          bottom: 22,
          width: 50,
          height: 22,
          x: left,
          y: 0,
          toJSON: () => ({}),
        }) as DOMRect
      return b
    }
    const from = rect(src, 100)
    rect(src === 'a' ? 'b' : 'a', 300)
    const dot = from.querySelector<HTMLElement>(`.link-${endpoint}`)!
    dot.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true, pointerId: 1, button: 0 }))
    const move = new PointerEvent('pointermove', { bubbles: true, composed: true, pointerId: 1 })
    Object.defineProperty(move, 'clientX', { value: tgtX })
    Object.defineProperty(move, 'clientY', { value: tgtY })
    document.dispatchEvent(move)
    const up = new PointerEvent('pointerup', { bubbles: true, composed: true, pointerId: 1 })
    Object.defineProperty(up, 'clientX', { value: tgtX })
    Object.defineProperty(up, 'clientY', { value: tgtY })
    document.dispatchEvent(up)
  }

  it('disabled 任务可作连线源（只写后继、不改其自身）', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-06', disabled: true },
        { id: 'b', name: 'B', start: '2026-03-09', end: '2026-03-13' },
      ]),
    })
    expect(shadowOf(el).querySelectorAll('.bar[data-id="a"] .link-dot').length, 'disabled 条仍渲染起止两个连线点').toBe(
      2,
    )
    linkDrag(el, 'a', 'end', 310)
    expect(el.tasks.find((t) => t.id === 'b')!.dependencies).toEqual([{ id: 'a', type: 'fs' }])
    expect(el.tasks.find((t) => t.id === 'a')!.dependencies, 'disabled 自身未改').toBeUndefined()
  })

  it('disabled 任务不可作连线后继（拖入零依赖零事件）', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-06' },
        { id: 'b', name: 'B', start: '2026-03-09', end: '2026-03-13', disabled: true },
      ]),
    })
    let fired = 0
    el.addEventListener('oas-dependencies-change', () => fired++)
    linkDrag(el, 'a', 'end', 310)
    expect(fired).toBe(0)
    expect(el.tasks.find((t) => t.id === 'b')!.dependencies).toBeUndefined()
  })

  it('sanitizeDeps 同源同型去重（只画一条线）', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-06' },
        {
          id: 'b',
          name: 'B',
          start: '2026-03-09',
          end: '2026-03-13',
          dependencies: [{ id: 'a' }, { id: 'a' }, { id: 'a', type: 'fs' }],
        },
      ]),
    })
    expect(el.tasks.find((t) => t.id === 'b')!.dependencies).toEqual([{ id: 'a' }])
    expect(shadowOf(el).querySelectorAll('.link[data-from="b"][data-to="a"]').length).toBe(1)
  })

  it('disabled 目标禁止 drop-inside（不改其聚合）；前/后同级仍允许', () => {
    const el = mount({
      tasks: JSON.stringify([
        {
          id: 'p',
          name: 'P',
          start: '2026-03-02',
          end: '2026-03-13',
          type: 'summary',
          disabled: true,
          children: [{ id: 'c', name: 'C', start: '2026-03-02', end: '2026-03-06' }],
        },
        { id: 'x', name: 'X', start: '2026-03-09', end: '2026-03-13' },
      ]),
    })
    let fired = 0
    el.addEventListener('oas-reparent', () => fired++)
    dragRow(el, 'x', 0, 200) // inside onto disabled p → 拒绝
    expect(fired).toBe(0)
    expect(el.tasks.find((t) => t.id === 'x')!.parent).toBeUndefined()
    // 前/后同级仍允许（不改 disabled 自身数据）
    dragRow(el, 'x', 0, 0) // before p
    expect(fired).toBe(1)
    expect(el.tasks.map((t) => t.id)).toEqual(['x', 'p', 'c'])
  })

  it('disabled 后继的入边不可选删（与建链对称）；可见线仍在', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-06' },
        { id: 'b', name: 'B', start: '2026-03-09', end: '2026-03-13', disabled: true, dependencies: [{ id: 'a' }] },
      ]),
    })
    expect(shadowOf(el).querySelector('.link-hit[data-from="b"][data-to="a"]'), '禁用后继无命中路径').toBeNull()
    expect(shadowOf(el).querySelectorAll('.link[data-from="b"][data-to="a"]').length, '可见线仍画').toBe(1)
  })

  it('sanitizeDeps 保留同源多型（fs + ss 各一，两条线）', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-06' },
        {
          id: 'b',
          name: 'B',
          start: '2026-03-09',
          end: '2026-03-13',
          dependencies: [
            { id: 'a', type: 'fs' },
            { id: 'a', type: 'ss' },
          ],
        },
      ]),
    })
    expect(el.tasks.find((t) => t.id === 'b')!.dependencies).toEqual([
      { id: 'a', type: 'fs' },
      { id: 'a', type: 'ss' },
    ])
    expect(shadowOf(el).querySelectorAll('.link[data-from="b"][data-to="a"]').length).toBe(2)
  })

  it('disabled 行不可作重排源（零事件）', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'x', name: 'X', start: '2026-03-02', end: '2026-03-06', disabled: true },
        { id: 'y', name: 'Y', start: '2026-03-09', end: '2026-03-13' },
      ]),
    })
    let fired = 0
    el.addEventListener('oas-reparent', () => fired++)
    dragRow(el, 'x', 1, 0)
    expect(fired).toBe(0)
  })

  function startReparent(el: OASGantt, id: string): void {
    const row = shadowOf(el).querySelector<HTMLElement>(`.row-name[data-key="${id}"]`)!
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
    Object.defineProperty(side, 'scrollTop', { value: 0, configurable: true, writable: true })
    row.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true, pointerId: 1, button: 0 }))
    const move = new PointerEvent('pointermove', { bubbles: true, composed: true, pointerId: 1 })
    Object.defineProperty(move, 'clientX', { value: 0 })
    Object.defineProperty(move, 'clientY', { value: 9 })
    document.dispatchEvent(move)
  }

  it('拖拽中滚动取消重排（收口零事件）', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'x', name: 'X', start: '2026-03-02', end: '2026-03-06' },
        { id: 'y', name: 'Y', start: '2026-03-09', end: '2026-03-13' },
      ]),
    })
    let fired = 0
    el.addEventListener('oas-reparent', () => fired++)
    startReparent(el, 'y')
    shadowOf(el).querySelector('.tbody')!.dispatchEvent(new Event('scroll'))
    document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true, pointerId: 1 }))
    expect(fired).toBe(0)
  })

  it('scrollToTask 取消进行中的重排（收口零事件）', () => {
    const el = mount({
      tasks: JSON.stringify([
        { id: 'x', name: 'X', start: '2026-03-02', end: '2026-03-06' },
        { id: 'y', name: 'Y', start: '2026-03-09', end: '2026-03-13' },
      ]),
    })
    let fired = 0
    el.addEventListener('oas-reparent', () => fired++)
    startReparent(el, 'y')
    el.scrollToTask('x')
    document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true, pointerId: 1 }))
    expect(fired).toBe(0)
  })

  it('disabled 条/行带 aria-disabled', () => {
    const el = mount({
      tasks: JSON.stringify([{ id: 'd', name: 'D', start: '2026-03-02', end: '2026-03-06', disabled: true }]),
    })
    expect(shadowOf(el).querySelector('.bar[data-id="d"]')!.getAttribute('aria-disabled')).toBe('true')
    expect(shadowOf(el).querySelector('.row-name[data-key="d"]')!.getAttribute('aria-disabled')).toBe('true')
  })

  it('拖拽到视口下缘自动滚动（rAF tick 按边缘距离滚动 tbody）', () => {
    const el = mount({
      tasks: JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-06' }]),
    })
    const tb = shadowOf(el).querySelector('.tbody') as HTMLElement
    tb.getBoundingClientRect = () =>
      ({ top: 0, left: 0, right: 400, bottom: 200, width: 400, height: 200, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect
    Object.defineProperty(tb, 'scrollHeight', { value: 2000, configurable: true })
    Object.defineProperty(tb, 'clientHeight', { value: 200, configurable: true })
    Object.defineProperty(tb, 'scrollTop', { value: 0, configurable: true, writable: true })
    const rafCbs: FrameRequestCallback[] = []
    const orig = globalThis.requestAnimationFrame
    globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => {
      rafCbs.push(cb)
      return rafCbs.length
    }) as typeof requestAnimationFrame
    try {
      const bar = shadowOf(el).querySelector('.bar[data-id="a"]') as HTMLElement
      const down = new PointerEvent('pointerdown', { bubbles: true, composed: true, pointerId: 1, button: 0 })
      Object.defineProperty(down, 'clientX', { value: 100 })
      Object.defineProperty(down, 'clientY', { value: 100 })
      bar.dispatchEvent(down)
      const move = new PointerEvent('pointermove', { bubbles: true, composed: true, pointerId: 1 })
      Object.defineProperty(move, 'clientX', { value: 100 })
      Object.defineProperty(move, 'clientY', { value: 195 }) // 贴近下缘（band 28 → 阈值 172）
      document.dispatchEvent(move)
      expect(rafCbs.length).toBe(1)
      rafCbs[0]!(0)
      // 自动滚动步长取决于指针越界距离与速度系数，属实现细节；下界 1 证明已推进滚动。
      expect(tb.scrollTop, '自动向底滚动').toBeGreaterThanOrEqual(1)
      document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true, pointerId: 1 }))
    } finally {
      globalThis.requestAnimationFrame = orig
    }
  })

  it('RTL 横向自动滚动：贴右缘朝 0 增（不翻号、不瞬移）', () => {
    const el = mount({
      dir: 'rtl',
      tasks: JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-06' }]),
    })
    const tb = shadowOf(el).querySelector('.tbody') as HTMLElement
    tb.getBoundingClientRect = () =>
      ({ top: 0, left: 0, right: 400, bottom: 200, width: 400, height: 200, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect
    Object.defineProperty(tb, 'scrollHeight', { value: 200, configurable: true })
    Object.defineProperty(tb, 'clientHeight', { value: 200, configurable: true })
    Object.defineProperty(tb, 'scrollWidth', { value: 5471, configurable: true })
    Object.defineProperty(tb, 'clientWidth', { value: 400, configurable: true })
    Object.defineProperty(tb, 'scrollTop', { value: 0, configurable: true, writable: true })
    Object.defineProperty(tb, 'scrollLeft', { value: -2736, configurable: true, writable: true })
    const rafCbs: FrameRequestCallback[] = []
    const orig = globalThis.requestAnimationFrame
    globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => {
      rafCbs.push(cb)
      return rafCbs.length
    }) as typeof requestAnimationFrame
    try {
      const bar = shadowOf(el).querySelector('.bar[data-id="a"]') as HTMLElement
      const down = new PointerEvent('pointerdown', { bubbles: true, composed: true, pointerId: 1, button: 0 })
      Object.defineProperty(down, 'clientX', { value: 100 })
      Object.defineProperty(down, 'clientY', { value: 100 })
      bar.dispatchEvent(down)
      const move = new PointerEvent('pointermove', { bubbles: true, composed: true, pointerId: 1 })
      Object.defineProperty(move, 'clientX', { value: 398 }) // 右缘
      Object.defineProperty(move, 'clientY', { value: 100 })
      document.dispatchEvent(move)
      rafCbs[0]!(0)
      expect(tb.scrollLeft, 'RTL 贴右缘应朝 0 增').toBe(-2713)
      document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true, pointerId: 1 }))
    } finally {
      globalThis.requestAnimationFrame = orig
    }
  })

  it('横向到边界即停（不再排新帧）', () => {
    const el = mount({
      tasks: JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-06' }]),
    })
    const tb = shadowOf(el).querySelector('.tbody') as HTMLElement
    tb.getBoundingClientRect = () =>
      ({ top: 0, left: 0, right: 400, bottom: 200, width: 400, height: 200, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect
    Object.defineProperty(tb, 'scrollHeight', { value: 200, configurable: true })
    Object.defineProperty(tb, 'clientHeight', { value: 200, configurable: true })
    Object.defineProperty(tb, 'scrollWidth', { value: 800, configurable: true })
    Object.defineProperty(tb, 'clientWidth', { value: 400, configurable: true })
    Object.defineProperty(tb, 'scrollTop', { value: 0, configurable: true, writable: true })
    Object.defineProperty(tb, 'scrollLeft', { value: 400, configurable: true, writable: true }) // LTR limit=400 已到底
    const rafCbs: FrameRequestCallback[] = []
    const orig = globalThis.requestAnimationFrame
    globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => {
      rafCbs.push(cb)
      return rafCbs.length
    }) as typeof requestAnimationFrame
    try {
      const bar = shadowOf(el).querySelector('.bar[data-id="a"]') as HTMLElement
      const down = new PointerEvent('pointerdown', { bubbles: true, composed: true, pointerId: 1, button: 0 })
      Object.defineProperty(down, 'clientX', { value: 100 })
      Object.defineProperty(down, 'clientY', { value: 200 })
      bar.dispatchEvent(down)
      const move = new PointerEvent('pointermove', { bubbles: true, composed: true, pointerId: 1 })
      Object.defineProperty(move, 'clientX', { value: 398 })
      Object.defineProperty(move, 'clientY', { value: 100 })
      document.dispatchEvent(move)
      const before = rafCbs.length
      rafCbs[0]!(0)
      expect(tb.scrollLeft).toBe(400)
      expect(rafCbs.length, '到边界不再排新帧').toBe(before)
      document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true, pointerId: 1 }))
    } finally {
      globalThis.requestAnimationFrame = orig
    }
  })

  function stubTb(
    el: OASGantt,
    o: { sTop?: number; sLeft?: number; maxTop?: number; maxLeft?: number } = {},
  ): HTMLElement {
    const tb = shadowOf(el).querySelector('.tbody') as HTMLElement
    tb.getBoundingClientRect = () =>
      ({ top: 0, left: 0, right: 400, bottom: 200, width: 400, height: 200, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect
    Object.defineProperty(tb, 'clientHeight', { value: 200, configurable: true })
    Object.defineProperty(tb, 'clientWidth', { value: 400, configurable: true })
    Object.defineProperty(tb, 'scrollHeight', { value: 200 + (o.maxTop ?? 0), configurable: true })
    Object.defineProperty(tb, 'scrollWidth', { value: 400 + (o.maxLeft ?? 0), configurable: true })
    Object.defineProperty(tb, 'scrollTop', { value: o.sTop ?? 0, configurable: true, writable: true })
    Object.defineProperty(tb, 'scrollLeft', { value: o.sLeft ?? 0, configurable: true, writable: true })
    return tb
  }

  function withRaf(fn: (cbs: FrameRequestCallback[]) => void): void {
    const cbs: FrameRequestCallback[] = []
    const orig = globalThis.requestAnimationFrame
    globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => {
      cbs.push(cb)
      return cbs.length
    }) as typeof requestAnimationFrame
    try {
      fn(cbs)
    } finally {
      globalThis.requestAnimationFrame = orig
    }
  }

  function barPointer(el: OASGantt, id: string, downX: number, moveX: number, moveY: number): void {
    const bar = shadowOf(el).querySelector(`.bar[data-id="${id}"]`) as HTMLElement
    const down = new PointerEvent('pointerdown', { bubbles: true, composed: true, pointerId: 1, button: 0 })
    Object.defineProperty(down, 'clientX', { value: downX })
    Object.defineProperty(down, 'clientY', { value: moveY })
    bar.dispatchEvent(down)
    const move = new PointerEvent('pointermove', { bubbles: true, composed: true, pointerId: 1 })
    Object.defineProperty(move, 'clientX', { value: moveX })
    Object.defineProperty(move, 'clientY', { value: moveY })
    document.dispatchEvent(move)
  }

  const AB = JSON.stringify([
    { id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-06' },
    { id: 'b', name: 'B', start: '2026-03-09', end: '2026-03-13' },
  ])

  it('自动滚动触发的 scroll 不取消条拖拽（重建后收口仍提交）', () => {
    const el = mount({ tasks: AB })
    stubTb(el, { maxTop: 1800 })
    let changed = 0
    el.addEventListener('oas-task-change', () => changed++)
    withRaf((cbs) => {
      barPointer(el, 'a', 100, 136, 195) // 右移一格（colW 36）+ 贴下缘
      expect(cbs.length).toBe(1)
      cbs[0]!(0) // tick：置 autoScrolling、滚 scrollTop
      shadowOf(el).querySelector('.tbody')!.dispatchEvent(new Event('scroll')) // 浏览器随后派发
      document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true, pointerId: 1 }))
    })
    expect(changed, '自动滚动不取消，收口提交').toBe(1)
  })

  it('用户滚动取消条拖拽（零事件）', () => {
    const el = mount({ tasks: AB })
    stubTb(el, { maxTop: 1800 })
    let changed = 0
    el.addEventListener('oas-task-change', () => changed++)
    barPointer(el, 'a', 100, 136, 100)
    shadowOf(el).querySelector('.tbody')!.dispatchEvent(new Event('scroll')) // 无 tick → autoScrolling=false
    document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true, pointerId: 1 }))
    expect(changed).toBe(0)
  })

  it('条拖拽 Esc 兜底取消（document 级）', () => {
    const el = mount({ tasks: AB })
    let changed = 0
    el.addEventListener('oas-task-change', () => changed++)
    barPointer(el, 'a', 100, 136, 100)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true, pointerId: 1 }))
    expect(changed).toBe(0)
  })

  it('行重排拖拽不触发横向自动滚动（时间轴不动）', () => {
    const el = mount({
      tasks: JSON.stringify([
        {
          id: 'p',
          name: 'P',
          start: '2026-03-02',
          end: '2026-03-13',
          type: 'summary',
          children: [{ id: 'c', name: 'C', start: '2026-03-02', end: '2026-03-06' }],
        },
        { id: 'x', name: 'X', start: '2026-03-09', end: '2026-03-13' },
      ]),
    })
    const tb = stubTb(el, { sLeft: 500, maxLeft: 1000 })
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
    Object.defineProperty(side, 'scrollTop', { value: 0, configurable: true, writable: true })
    withRaf((cbs) => {
      const row = shadowOf(el).querySelector<HTMLElement>('.row-name[data-key="x"]')!
      row.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true, pointerId: 1, button: 0 }))
      const move = new PointerEvent('pointermove', { bubbles: true, composed: true, pointerId: 1 })
      Object.defineProperty(move, 'clientX', { value: 10 }) // 物理左缘带内
      Object.defineProperty(move, 'clientY', { value: 100 })
      document.dispatchEvent(move)
      expect(cbs.length).toBe(1)
      cbs[0]!(0)
      document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true, pointerId: 1 }))
    })
    expect(tb.scrollLeft, '重排不改时间轴横向位置').toBe(500)
  })

  it('里程碑只渲染完成端单点连线点', () => {
    const el = mount({ tasks: JSON.stringify([{ id: 'm', name: 'M', start: '2026-03-05' }]) })
    const bar = shadowOf(el).querySelector('.bar[data-id="m"]')!
    expect(bar.querySelectorAll('.link-dot').length).toBe(1)
    expect(bar.querySelectorAll('.link-dot.link-end').length).toBe(1)
    expect(bar.querySelector('.link-dot.link-start')).toBeNull()
  })

  it('横向自动滚动推进被拖条（位移叠加滚动增量）', () => {
    const el = mount({ tasks: JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-06' }]) })
    const tb = stubTb(el, { maxLeft: 1000 })
    let start = ''
    el.addEventListener('oas-task-change', (e) => {
      start = (e as CustomEvent).detail.start
    })
    const bar = shadowOf(el).querySelector('.bar[data-id="a"]') as HTMLElement
    const down = new PointerEvent('pointerdown', { bubbles: true, composed: true, pointerId: 1, button: 0 })
    Object.defineProperty(down, 'clientX', { value: 100 })
    Object.defineProperty(down, 'clientY', { value: 100 })
    bar.dispatchEvent(down)
    tb.scrollLeft = 36 // 模拟自动滚过一格（指针未动）
    const move = new PointerEvent('pointermove', { bubbles: true, composed: true, pointerId: 1 })
    Object.defineProperty(move, 'clientX', { value: 100 })
    Object.defineProperty(move, 'clientY', { value: 100 })
    document.dispatchEvent(move)
    document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true, pointerId: 1 }))
    expect(start, '滚动增量应推进被拖条日期').toBe('2026-03-03')
  })
})
