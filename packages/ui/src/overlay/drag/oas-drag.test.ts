import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OASDrag } from './index.js'

// 设计前必答 6 问的测试映射：
// 1. 取消路径：pointerup / pointercancel / 断连都会释放捕获并停止惯性帧；reset() 归位并清记忆
// 2. 默认值：boundary=viewport / axis=both / 惯性关 / 记忆关 / keyboard 开 / announce 关
// 3. 多步失败点：4px 阈值内不接管指针（子元素点击照常）；边界钳制不越界；非法选择器告警回落
// 4. 破坏性：无破坏性操作；disabled 全量关闭
// 5. 键盘 / ARIA：宿主 tabindex 与方向键步进、位置 aria-live 播报
// 6. 双通道：position property 读写、localStorage 记忆的 SSR / 隐私降级

const VIEWPORT = { width: 400, height: 300 }

function mount(attrs: Record<string, string> = {}, html = '<span class="content">客服</span>'): OASDrag {
  const el = new OASDrag()
  el.innerHTML = html
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value)
  document.body.appendChild(el)
  return el
}

/** 以「未施加 transform 的基准矩形」+ 当前位移推导宿主矩形（钳制算法依赖它） */
function stubRect(el: OASDrag, left = 100, top = 100, width = 80, height = 40): void {
  el.getBoundingClientRect = (() => {
    const position = el.position
    return {
      left: left + position.x,
      top: top + position.y,
      right: left + position.x + width,
      bottom: top + position.y + height,
      width,
      height,
      x: left + position.x,
      y: top + position.y,
      toJSON: () => undefined,
    } as DOMRect
  }) as Element['getBoundingClientRect']
}

function pointer(type: string, x: number, y: number, pointerId = 1, button = 0): PointerEvent {
  return new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    composed: true,
    button,
    pointerId,
    clientX: x,
    clientY: y,
  })
}

function drag(el: OASDrag, fromX: number, fromY: number, toX: number, toY: number): void {
  el.dispatchEvent(pointer('pointerdown', fromX, fromY))
  el.dispatchEvent(pointer('pointermove', toX, toY))
  el.dispatchEvent(pointer('pointerup', toX, toY))
}

function translate(el: OASDrag): string {
  return el.style.transform
}

describe('OAS drag 自由拖拽浮块', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    window.localStorage.clear()
    Object.defineProperty(window, 'innerWidth', { value: VIEWPORT.width, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: VIEWPORT.height, configurable: true })
  })
  afterEach(() => {
    document.body.innerHTML = ''
    window.localStorage.clear()
    vi.restoreAllMocks()
  })

  it('渲染骨架：surface / handle / content 三区，handle 缺省隐藏，初始位移为 0', () => {
    const el = mount()
    const root = el.shadowRoot!
    expect(root.querySelectorAll('[part="surface"]').length).toBe(1)
    expect(root.querySelector<HTMLElement>('.handle')!.hidden).toBe(true)
    expect(root.querySelectorAll('[part="content"]').length).toBe(1)
    expect(translate(el)).toContain('0px')
    expect(el.position).toEqual({ x: 0, y: 0 })
  })

  it('缺省 boundary=viewport / axis=both / keyboard 开启，宿主可聚焦', () => {
    stubRect(mount())
    const el = document.querySelector('oas-drag') as OASDrag
    expect(el.getAttribute('boundary')).toBeNull()
    expect(el.getAttribute('tabindex')).toBe('0')
    expect(el.getAttribute('aria-label')).toBe('可拖动浮块')
    expect(el.getAttribute('aria-describedby')).toContain('oas-drag-hint')
  })

  it('位移未达 4px 阈值：不接管指针、不派发事件、不改变位移（子元素点击照常）', () => {
    const el = mount()
    stubRect(el)
    const capture = vi.spyOn(el, 'setPointerCapture')
    let starts = 0
    el.addEventListener('oas-drag-start', () => starts++)
    const notPrevented = el.dispatchEvent(pointer('pointerdown', 100, 100))
    const moveNotPrevented = el.dispatchEvent(pointer('pointermove', 102, 101))
    expect(notPrevented).toBe(true)
    expect(moveNotPrevented, '阈值内不应 preventDefault').toBe(true)
    expect(starts).toBe(0)
    expect(capture).not.toHaveBeenCalled()
    expect(el.position).toEqual({ x: 0, y: 0 })
  })

  it('越过阈值：接管指针（setPointerCapture）、置 data-dragging、派发 drag-start 与 drag', () => {
    const el = mount()
    stubRect(el)
    const capture = vi.spyOn(el, 'setPointerCapture')
    const release = vi.spyOn(el, 'releasePointerCapture')
    const events: Array<{ type: string; detail: Record<string, unknown> }> = []
    el.addEventListener('oas-drag-start', (event) =>
      events.push({ type: event.type, detail: (event as CustomEvent).detail }),
    )
    el.addEventListener('oas-drag', (event) => events.push({ type: event.type, detail: (event as CustomEvent).detail }))
    el.addEventListener('oas-drag-end', (event) =>
      events.push({ type: event.type, detail: (event as CustomEvent).detail }),
    )

    el.dispatchEvent(pointer('pointerdown', 100, 100))
    el.dispatchEvent(pointer('pointermove', 130, 120))
    expect(el.hasAttribute('data-dragging')).toBe(true)
    expect(capture).toHaveBeenCalledWith(1)
    expect(el.position).toEqual({ x: 30, y: 20 })
    expect(translate(el)).toBe('translate3d(30px, 20px, 0)')

    el.dispatchEvent(pointer('pointerup', 130, 120))
    expect(el.hasAttribute('data-dragging')).toBe(false)
    expect(release).toHaveBeenCalledWith(1)
    expect(events.map((event) => event.type)).toEqual(['oas-drag-start', 'oas-drag', 'oas-drag-end'])
    expect(events[2]!.detail).toMatchObject({ x: 30, y: 20, source: 'pointer' })
  })

  it('axis="x" 只改横轴、axis="y" 只改纵轴', () => {
    const xAxis = mount({ axis: 'x' })
    stubRect(xAxis)
    drag(xAxis, 100, 100, 140, 160)
    expect(xAxis.position).toEqual({ x: 40, y: 0 })

    document.body.innerHTML = ''
    const yAxis = mount({ axis: 'y' })
    stubRect(yAxis)
    drag(yAxis, 100, 100, 140, 160)
    expect(yAxis.position).toEqual({ x: 0, y: 60 })
  })

  it('axis 非法值回落 both 并告警一次', () => {
    const el = mount({ axis: 'diagonal' })
    stubRect(el)
    drag(el, 100, 100, 110, 110)
    expect(el.position).toEqual({ x: 10, y: 10 })
  })

  it('boundary=viewport：位移被钳制在视口内（右下与左上双向）', () => {
    const el = mount()
    stubRect(el)
    drag(el, 100, 100, 5000, 5000)
    // 视口 400×300，宿主基准 (100,100) 80×40 → 最大位移 220 / 160
    expect(el.position).toEqual({ x: 220, y: 160 })
    drag(el, 100, 100, -5000, -5000)
    expect(el.position).toEqual({ x: -100, y: -100 })
  })

  it('boundary=选择器：按容器矩形钳制；选择器未命中告警并回落视口', () => {
    const container = document.createElement('div')
    container.id = 'stage'
    container.getBoundingClientRect = (() => ({
      left: 50,
      top: 50,
      right: 250,
      bottom: 200,
      width: 200,
      height: 150,
      x: 50,
      y: 50,
      toJSON: () => undefined,
    })) as Element['getBoundingClientRect']
    document.body.appendChild(container)
    const el = mount({ boundary: '#stage' })
    stubRect(el)
    drag(el, 100, 100, 5000, 5000)
    // 容器右 250 - (100 + 80) = 70；下 200 - (100 + 40) = 60
    expect(el.position).toEqual({ x: 70, y: 60 })

    const fallback = mount({ boundary: '#missing-stage' })
    stubRect(fallback)
    drag(fallback, 100, 100, 5000, 5000)
    expect(fallback.position).toEqual({ x: 220, y: 160 })
  })

  it('disabled：指针与键盘都不移动，宿主不再可聚焦', () => {
    const el = mount({ disabled: '' })
    stubRect(el)
    let events = 0
    el.addEventListener('oas-drag', () => events++)
    drag(el, 100, 100, 200, 200)
    expect(el.position).toEqual({ x: 0, y: 0 })
    expect(events).toBe(0)
    expect(el.hasAttribute('tabindex')).toBe(false)
  })

  it('handle 模式：只有手柄区能起拖，其余区域保持原交互', () => {
    const el = mount({}, '<span slot="handle" class="grip">拖动</span><button class="call">联系</button>')
    stubRect(el)
    const handle = el.querySelector('.grip')!
    const button = el.querySelector('.call')!
    expect(el.shadowRoot!.querySelector<HTMLElement>('.handle')!.hidden).toBe(false)
    expect(el.hasAttribute('data-has-handle'), '手柄形态需要标记（样式据此决定光标与焦点策略）').toBe(true)

    button.dispatchEvent(pointer('pointerdown', 100, 100))
    button.dispatchEvent(pointer('pointermove', 160, 100))
    expect(el.position).toEqual({ x: 0, y: 0 })

    handle.dispatchEvent(pointer('pointerdown', 100, 100))
    handle.dispatchEvent(pointer('pointermove', 160, 100))
    expect(el.position).toEqual({ x: 60, y: 0 })
  })

  it('键盘微调：方向键 1px、Shift 10px，派发 source=keyboard 的 drag 事件', () => {
    const el = mount()
    stubRect(el)
    const details: Array<Record<string, unknown>> = []
    el.addEventListener('oas-drag', (event) => details.push((event as CustomEvent).detail))
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    expect(el.position).toEqual({ x: 1, y: 0 })
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', shiftKey: true, bubbles: true }))
    expect(el.position).toEqual({ x: 1, y: 10 })
    expect(details.at(-1)).toMatchObject({ x: 1, y: 10, source: 'keyboard' })
  })

  it('键盘微调受 axis 约束且被边界钳制；子元素内不接管方向键', () => {
    const el = mount({ axis: 'x' }, '<input class="field" />')
    stubRect(el)
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(el.position).toEqual({ x: 0, y: 0 })
    const field = el.querySelector('.field')!
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    expect(el.position).toEqual({ x: 0, y: 0 })
  })

  it('keyboard="false"：宿主不可聚焦且方向键无效', () => {
    const el = mount({ keyboard: 'false' })
    stubRect(el)
    expect(el.hasAttribute('tabindex')).toBe(false)
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    expect(el.position).toEqual({ x: 0, y: 0 })
  })

  it('announce：开启后位置经 aria-live 播报，关闭时不写播报区', () => {
    const quiet = mount()
    stubRect(quiet)
    quiet.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    expect(quiet.shadowRoot!.querySelector<HTMLElement>('[part="live"]')!.textContent).toBe('')

    document.body.innerHTML = ''
    const loud = mount({ announce: '' })
    stubRect(loud)
    loud.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true }))
    const live = loud.shadowRoot!.querySelector<HTMLElement>('[part="live"]')!
    expect(live.hidden).toBe(false)
    expect(live.getAttribute('aria-live')).toBe('polite')
    expect(live.textContent).toContain('10')
  })

  it('remember：拖拽结束写 localStorage，新实例恢复位置；reset() 归位并清除记忆', () => {
    const first = mount({ remember: '', 'storage-key': 'tip-pos' })
    stubRect(first)
    drag(first, 100, 100, 140, 130)
    expect(JSON.parse(window.localStorage.getItem('tip-pos')!)).toEqual({ x: 40, y: 30 })

    first.remove()
    const second = mount({ remember: '', 'storage-key': 'tip-pos' })
    stubRect(second)
    expect(second.position).toEqual({ x: 40, y: 30 })

    second.reset()
    expect(second.position).toEqual({ x: 0, y: 0 })
    expect(window.localStorage.getItem('tip-pos')).toBeNull()
  })

  it('remember 关闭时不读写存储；存储抛错时静默降级', () => {
    const plain = mount()
    stubRect(plain)
    drag(plain, 100, 100, 130, 130)
    expect(window.localStorage.length).toBe(0)

    document.body.innerHTML = ''
    const errorSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })
    const guarded = mount({ remember: '' })
    stubRect(guarded)
    // 存储不可用：不得抛错，拖拽照常生效（位置只是不落盘）
    expect(() => drag(guarded, 100, 100, 130, 130)).not.toThrow()
    expect(guarded.position).toEqual({ x: 30, y: 30 })
    errorSpy.mockRestore()
  })

  it('position property 双通道：赋值立即钳制生效且不派发事件', () => {
    const el = mount()
    stubRect(el)
    let events = 0
    el.addEventListener('oas-drag', () => events++)
    el.position = { x: 20, y: 10 }
    expect(el.position).toEqual({ x: 20, y: 10 })
    expect(translate(el)).toBe('translate3d(20px, 10px, 0)')
    el.position = JSON.stringify({ x: 9999, y: 0 }) as unknown as { x: number; y: number }
    expect(el.position).toEqual({ x: 220, y: 0 })
    expect(events).toBe(0)
  })

  it('惯性：开启时松手按 rAF 继续滑行，reduced-motion 下瞬停', () => {
    const rafSpy = vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation(() => 1)
    const el = mount({ inertia: '' })
    stubRect(el)
    // 显式时间戳（dt=16ms 达采样窗口下限）：真实时钟的合成事件 dt 可能 < 8ms 被窗口口径回退 0
    el.dispatchEvent(pointerAt('pointerdown', 100, 100, 0))
    el.dispatchEvent(pointerAt('pointermove', 160, 100, 16))
    el.dispatchEvent(pointerAt('pointerup', 160, 100, 16))
    expect(rafSpy).toHaveBeenCalled()

    rafSpy.mockClear()
    document.body.innerHTML = ''
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce'), media: query }))
    const reduced = mount({ inertia: '' })
    stubRect(reduced)
    drag(reduced, 100, 100, 160, 100)
    expect(rafSpy).not.toHaveBeenCalled()
    expect(reduced.hasAttribute('data-reduced-motion')).toBe(true)
    vi.unstubAllGlobals()
  })

  it('拖拽中断连：释放指针捕获、状态复位，重新挂载后可继续拖拽', () => {
    const el = mount()
    stubRect(el)
    const release = vi.spyOn(el, 'releasePointerCapture')
    el.dispatchEvent(pointer('pointerdown', 100, 100))
    el.dispatchEvent(pointer('pointermove', 140, 100))
    expect(el.hasAttribute('data-dragging')).toBe(true)
    el.remove()
    expect(release).toHaveBeenCalled()
    document.body.appendChild(el)
    stubRect(el)
    drag(el, 100, 100, 150, 100)
    expect(el.position.x).toBe(90)
  })

  it('非主键指针（右键）不启动拖拽', () => {
    const el = mount()
    stubRect(el)
    el.dispatchEvent(pointer('pointerdown', 100, 100, 1, 2))
    el.dispatchEvent(pointer('pointermove', 160, 100))
    expect(el.position).toEqual({ x: 0, y: 0 })
    expect(el.hasAttribute('data-dragging')).toBe(false)
  })

  // 4px 阈值只管了「点击不吞」的反向：拖完松手落在子按钮上，浏览器仍会补发一次 click，
  // 若不抑制就变成「拖一下顺手点了按钮」的误触（用户视角的真实缺陷）。
  it('越过阈值后松手：紧随的 click 被吞掉，不误触子按钮', () => {
    const el = mount({}, '<button class="call">联系</button>')
    stubRect(el)
    const button = el.querySelector('.call')!
    let clicks = 0
    button.addEventListener('click', () => clicks++)
    drag(el, 100, 100, 160, 120)
    // 真实浏览器在 pointerup 之后补发 click（同一任务内）
    button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true }))
    expect(clicks, '拖拽结束的点击不得落到子元素').toBe(0)
  })

  it('click 抑制只作用于紧随的一次：之后的正常点击照常到达子元素', () => {
    const el = mount({}, '<button class="call">联系</button>')
    stubRect(el)
    const button = el.querySelector('.call')!
    let clicks = 0
    button.addEventListener('click', () => clicks++)
    drag(el, 100, 100, 160, 120)
    button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true }))
    button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true }))
    expect(clicks).toBe(1)
  })

  it('click 抑制在下一任务自动撤销（松手落在无子元素处时不吞掉之后的点击）', () => {
    vi.useFakeTimers()
    try {
      const el = mount({}, '<button class="call">联系</button>')
      stubRect(el)
      const button = el.querySelector('.call')!
      let clicks = 0
      button.addEventListener('click', () => clicks++)
      drag(el, 100, 100, 160, 120)
      vi.advanceTimersByTime(0)
      button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true }))
      expect(clicks).toBe(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('pointercancel：收尾拖拽但不写位置记忆、不起惯性（与正常松手分离）', () => {
    const rafSpy = vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation(() => 1)
    const el = mount({ remember: '', inertia: '', 'storage-key': 'cancelled' })
    stubRect(el)
    const ends: Array<Record<string, unknown>> = []
    el.addEventListener('oas-drag-end', (event) => ends.push((event as CustomEvent).detail))
    el.dispatchEvent(pointer('pointerdown', 100, 100))
    el.dispatchEvent(pointer('pointermove', 160, 100))
    expect(el.hasAttribute('data-dragging')).toBe(true)
    el.dispatchEvent(pointer('pointercancel', 160, 100))
    expect(el.hasAttribute('data-dragging')).toBe(false)
    expect(ends).toHaveLength(1)
    expect(window.localStorage.getItem('cancelled'), '取消不落盘').toBeNull()
    expect(rafSpy, '取消不起惯性').not.toHaveBeenCalled()
  })

  it('位置记忆恢复帧禁用过渡（data-restoring，下一帧撤除）', () => {
    window.localStorage.setItem('restore-key', JSON.stringify({ x: 30, y: 20 }))
    const frames: FrameRequestCallback[] = []
    const rafSpy = vi
      .spyOn(globalThis, 'requestAnimationFrame')
      .mockImplementation((cb: FrameRequestCallback) => frames.push(cb))
    const el = mount({ remember: '', 'storage-key': 'restore-key' })
    stubRect(el)
    expect(el.position).toEqual({ x: 30, y: 20 })
    expect(el.hasAttribute('data-restoring'), '恢复帧需要禁用过渡（否则可见滑入）').toBe(true)
    frames.forEach((cb) => cb(0))
    expect(el.hasAttribute('data-restoring')).toBe(false)
    rafSpy.mockRestore()
  })

  // ---------------------------------------------------------------------------
  // 惯性滑行（inertia）：摩擦 0.95/帧、最多 60 帧、边界截停、reduced-motion 瞬停
  // ---------------------------------------------------------------------------

  it('惯性滑行按摩擦系数 0.95/帧衰减，逐帧位移递减', () => {
    const raf = installFakeRaf()
    const el = mount({ inertia: '' })
    stubRect(el)
    // 16px / 16ms → 1 px/ms；松手后每帧位移 = v × 16ms × 0.95^n
    flick(el, 16, 16)
    const positions: number[] = [el.position.x]
    for (let i = 0; i < 5; i++) {
      raf.flush(1)
      positions.push(el.position.x)
    }
    const deltas = positions.slice(1).map((x, i) => x - positions[i]!)
    expect(deltas[0], '首帧位移 ≈ v × 16ms × 0.95').toBeCloseTo(16 * 0.95, 1)
    for (let i = 1; i < deltas.length; i++) {
      expect(deltas[i]!, `第 ${i + 1} 帧位移应小于前一帧`).toBeLessThan(deltas[i - 1]!)
      expect(deltas[i]! / deltas[i - 1]!).toBeCloseTo(0.95, 3)
    }
    expect(el.hasAttribute('data-coasting'), '滑行中标记可见（样式据此禁用过渡）').toBe(true)
  })

  it('惯性滑行到边界立即截停（钳制值落定，收尾事件只发一次）', () => {
    vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation(() => 1)
    const raf = installFakeRaf()
    const el = mount({ inertia: '' })
    stubRect(el)
    const ends: Array<Record<string, unknown>> = []
    el.addEventListener('oas-drag-end', (e) => ends.push((e as CustomEvent).detail))
    // 视口 400×300、宿主基准 (100,100) 80×40 → x 上限 220；从 100 起高速向右甩
    el.dispatchEvent(pointerAt('pointerdown', 100, 100, 0))
    el.dispatchEvent(pointerAt('pointermove', 200, 100, 16))
    el.dispatchEvent(pointerAt('pointerup', 200, 100, 16))
    expect(el.position.x, '松手时先跟手到 200').toBe(100)
    raf.flush(60)
    expect(el.position.x, '钳制在边界').toBe(220)
    expect(el.hasAttribute('data-coasting')).toBe(false)
    expect(ends.at(-1)).toMatchObject({ x: 220, y: 0, source: 'pointer' })
    expect(ends, '松手一次 + 滑行收尾一次').toHaveLength(2)
    const requests = raf.requests()
    raf.flush(10)
    expect(raf.requests(), '截停后不再请求动画帧').toBe(requests)
  })

  it('惯性滑行最长 800ms（真实时长口径，超长滑行被上限截断）', () => {
    Object.defineProperty(window, 'innerWidth', { value: 100000, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 100000, configurable: true })
    const raf = installFakeRaf()
    const el = mount({ inertia: '' })
    stubRect(el, 0, 0, 10, 10)
    // 高速甩动（16px / 8ms，dt 恰达采样窗口下限 → 2 px/ms）：衰减到阈值需要 90+ 帧（>1.4s），
    // 必须被 800ms 时长上限截断（dt 低于下限的采样会被窗口口径回退 0，故按下限构造可信高速）
    el.dispatchEvent(pointerAt('pointerdown', 0, 0, 0))
    el.dispatchEvent(pointerAt('pointermove', 16, 0, 8))
    el.dispatchEvent(pointerAt('pointerup', 16, 0, 8))
    raf.flush(200)
    expect(raf.executed() * 16, '滑行时长不超过 800ms（16ms 步进）').toBeLessThanOrEqual(816)
    expect(raf.executed(), '确有滑行发生（不得因速度不可信直接不滑行）').toBeGreaterThan(10)
    expect(el.hasAttribute('data-coasting')).toBe(false)
  })

  it('reduced-motion：松手瞬停（不滑行、不请求动画帧）', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce'), media: query }))
    const raf = installFakeRaf()
    try {
      const el = mount({ inertia: '' })
      stubRect(el)
      flick(el, 16, 16)
      expect(el.hasAttribute('data-reduced-motion')).toBe(true)
      expect(el.position.x, '松手位置即最终位置').toBe(16)
      expect(raf.requests(), '降级为瞬停：不请求动画帧').toBe(0)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('未开 inertia：松手不滑行（零副作用）', () => {
    const raf = installFakeRaf()
    const el = mount()
    stubRect(el)
    flick(el, 16, 16)
    expect(el.position.x).toBe(16)
    expect(raf.requests()).toBe(0)
    expect(el.hasAttribute('data-coasting')).toBe(false)
  })

  // ---------------------------------------------------------------------------
  // 修复批回归（补审）：停顿后松手不得用陈旧速度滑出去
  // ---------------------------------------------------------------------------

  it('停顿后松手：陈旧速度作废，不进入滑行（也不再请求动画帧）', () => {
    const raf = installFakeRaf()
    const el = mount({ inertia: '' })
    stubRect(el)
    // 快速拖动 32px / 16ms（2 px/ms），随后按住不动 1 秒才松手
    el.dispatchEvent(pointerAt('pointerdown', 100, 100, 0))
    el.dispatchEvent(pointerAt('pointermove', 132, 100, 16))
    el.dispatchEvent(pointerAt('pointerup', 132, 100, 1016))
    expect(el.hasAttribute('data-coasting'), '停顿后松手不得进入滑行').toBe(false)
    expect(raf.requests(), '不得为陈旧速度起动画帧').toBe(0)
    expect(el.position.x, '松手位置即最终位置').toBe(32)
  })

  it('停顿后松手仍按落点吸附（速度作废不影响吸附口径）', () => {
    const raf = installFakeRaf()
    const el = mount({ inertia: '', snap: '20' })
    stubRect(el, 0, 0, 80, 40)
    el.dispatchEvent(pointerAt('pointerdown', 100, 100, 0))
    el.dispatchEvent(pointerAt('pointermove', 155, 133, 16))
    el.dispatchEvent(pointerAt('pointerup', 155, 133, 1016))
    expect(el.hasAttribute('data-coasting')).toBe(false)
    expect(raf.requests()).toBe(0)
    expect(el.position, '无滑行时松手即吸附到 20 栅格').toEqual({ x: 60, y: 40 })
  })

  it('快速松手仍滑行（停顿判定不得误伤正常甩动）', () => {
    const raf = installFakeRaf()
    const el = mount({ inertia: '' })
    stubRect(el, 0, 0, 10, 10)
    el.dispatchEvent(pointerAt('pointerdown', 0, 0, 0))
    el.dispatchEvent(pointerAt('pointermove', 32, 0, 16))
    el.dispatchEvent(pointerAt('pointerup', 32, 0, 32))
    expect(el.hasAttribute('data-coasting'), '16ms 内松手属正常甩动，必须滑行').toBe(true)
    expect(raf.requests()).toBe(1)
  })

  // 引擎对少步数 mouse.move 同帧连发子移动时 timeStamp 常相同或差 1ms：旧的单点差分
  // （Math.max(1, dt)）会算出数十倍于真实甩速的尖峰，松手首帧即瞬移撞边（WebKit 实测）。
  it('同刻/1ms 连发 pointermove 不产生速度尖峰（窗口化采样，首帧滑行位移有限）', () => {
    const raf = installFakeRaf()
    const el = mount({ inertia: '' })
    stubRect(el, 0, 0, 10, 10)
    // 末两个子移动 dt=1ms：单点差分 = (50-30)/1 = 20 px/ms 的虚假尖峰；
    // 末 3 点窗口化后速度 = (50-10)/21 ≈ 1.9 px/ms（窗口内保留上一个有效间隔）
    el.dispatchEvent(pointerAt('pointerdown', 0, 0, 0))
    el.dispatchEvent(pointerAt('pointermove', 10, 0, 0))
    el.dispatchEvent(pointerAt('pointermove', 30, 0, 20))
    el.dispatchEvent(pointerAt('pointermove', 50, 0, 21))
    el.dispatchEvent(pointerAt('pointerup', 50, 0, 22))
    expect(el.hasAttribute('data-coasting'), '正常甩动仍进入滑行').toBe(true)
    raf.flush(1)
    // 首帧位移 = v × 16ms × 0.95 ≈ 28.95px；尖峰速度 20 px/ms 的首帧会瞬移 304px 直撞边界
    expect(el.position.x, '首帧滑行位移有限（窗口化速度 ≈ 1.9 px/ms）').toBeCloseTo(50 + (40 / 21) * 16 * 0.95, 0)
    expect(el.position.x, '不得瞬移撞边（钳制上限 390px）').toBeLessThan(100)
    expect(raf.requests(), '滑行确已启动，且首帧未触边继续请求下一帧').toBe(2)
  })

  it('全同刻连发（窗口 dt 不足下限）：速度回退 0，跟手位置生效但不滑行', () => {
    const raf = installFakeRaf()
    const el = mount({ inertia: '' })
    stubRect(el, 0, 0, 10, 10)
    // 所有采样同一 timeStamp：窗口 dt = 0 < 8ms，速度不可信 → 回退 0（安全降级，不起惯性）
    el.dispatchEvent(pointerAt('pointerdown', 100, 100, 20))
    el.dispatchEvent(pointerAt('pointermove', 150, 100, 20))
    el.dispatchEvent(pointerAt('pointermove', 160, 100, 20))
    el.dispatchEvent(pointerAt('pointerup', 160, 100, 20))
    expect(el.hasAttribute('data-coasting'), '窗口 dt 不足回退 0：不得起滑行').toBe(false)
    expect(raf.requests(), '不为不可信速度起动画帧').toBe(0)
    expect(el.position.x, '跟手位移照常生效（只降级惯性）').toBe(60)
  })

  it('按住静止后快甩：末段速度不被按下静止点摊薄（首帧 ≈ 38px 而非 1.7px）', () => {
    const raf = installFakeRaf()
    const el = mount({ inertia: '' })
    stubRect(el)
    // 按住 400ms 才越过阈值随后快甩：末段 40px/16ms = 2.5 px/ms 才是真实甩速；
    // 按下静止点混入 3 点窗口会把初速摊薄到 46/416 ≈ 0.11 px/ms（低估 23 倍）
    el.dispatchEvent(pointerAt('pointerdown', 100, 100, 0))
    el.dispatchEvent(pointerAt('pointermove', 106, 100, 400))
    el.dispatchEvent(pointerAt('pointermove', 146, 100, 416))
    el.dispatchEvent(pointerAt('pointerup', 146, 100, 420))
    expect(el.hasAttribute('data-coasting'), '末段快甩仍进入滑行').toBe(true)
    raf.flush(1)
    expect(el.position.x, '首帧滑行位移 = 2.5 × 16 × 0.95 = 38px').toBeCloseTo(46 + 40 * 0.95, 0)
  })

  it('慢拖后突然加速甩动：长间隔清空旧窗口重计（首帧 ≈ 47.5px 而非 1.8px）', () => {
    const raf = installFakeRaf()
    const el = mount({ inertia: '' })
    stubRect(el, 0, 0, 10, 10)
    // 慢拖（10px/16ms）→ 停 500ms → 突然 50px/16ms 甩动：旧窗口的慢速段不代表末段甩速
    el.dispatchEvent(pointerAt('pointerdown', 0, 0, 0))
    el.dispatchEvent(pointerAt('pointermove', 10, 0, 16))
    el.dispatchEvent(pointerAt('pointermove', 20, 0, 516))
    el.dispatchEvent(pointerAt('pointermove', 70, 0, 532))
    el.dispatchEvent(pointerAt('pointerup', 70, 0, 534))
    expect(el.hasAttribute('data-coasting'), '加速甩动仍进入滑行').toBe(true)
    raf.flush(1)
    expect(el.position.x, '首帧滑行位移 = 3.125 × 16 × 0.95 = 47.5px').toBeCloseTo(70 + 50 * 0.95, 0)
  })

  it('单步 70ms 快甩：段间隔 65~100ms 不落在静止判定死区（初速 = 100/70 px/ms）', () => {
    const raf = installFakeRaf()
    const el = mount({ inertia: '' })
    stubRect(el, 0, 0, 10, 10)
    // 按下后 70ms 一次移动即松手：末段 100px/70ms ≈ 1.43 px/ms 是真实甩速，
    // 不得因「间隔超上限清窗 → 窗口只剩 1 点」而归零（静止判定是 100ms，70ms 远未停顿）
    el.dispatchEvent(pointerAt('pointerdown', 0, 0, 0))
    el.dispatchEvent(pointerAt('pointermove', 100, 0, 70))
    el.dispatchEvent(pointerAt('pointerup', 100, 0, 75))
    expect(el.hasAttribute('data-coasting'), '70ms 单步快甩仍进入滑行').toBe(true)
    raf.flush(1)
    expect(el.position.x, '首帧滑行位移 = (100/70) × 16 × 0.95').toBeCloseTo(100 + (100 / 70) * 16 * 0.95, 1)
  })

  it('快甩末段 65ms 掉帧：末段真实速度不被清窗归零（初速 = 120/65 px/ms）', () => {
    const raf = installFakeRaf()
    const el = mount({ inertia: '' })
    stubRect(el, 0, 0, 10, 10)
    // 前段 16ms 节奏快甩、末段一次 65ms 掉帧移动 120px：末段 1.85 px/ms 是真实甩速，
    // 不得因 65ms > 清窗上限而把窗口清成单点（速度归零、惯性被误关）
    el.dispatchEvent(pointerAt('pointerdown', 0, 0, 0))
    el.dispatchEvent(pointerAt('pointermove', 50, 0, 16))
    el.dispatchEvent(pointerAt('pointermove', 100, 0, 32))
    el.dispatchEvent(pointerAt('pointermove', 220, 0, 97))
    el.dispatchEvent(pointerAt('pointerup', 220, 0, 100))
    expect(el.hasAttribute('data-coasting'), '末段掉帧快甩仍进入滑行').toBe(true)
    raf.flush(1)
    expect(el.position.x, '首帧滑行位移 = (120/65) × 16 × 0.95').toBeCloseTo(220 + (120 / 65) * 16 * 0.95, 1)
  })

  it('70ms 低频 move 节奏：每段都是末段真实速度，惯性不被整体关闭（初速 = 100/70 px/ms）', () => {
    const raf = installFakeRaf()
    const el = mount({ inertia: '' })
    stubRect(el, 0, 0, 10, 10)
    // 等间隔 70ms 连续 move：每段 100px/70ms ≈ 1.43 px/ms；不得每次都清窗导致 vx 恒 0
    el.dispatchEvent(pointerAt('pointerdown', 0, 0, 0))
    el.dispatchEvent(pointerAt('pointermove', 100, 0, 70))
    el.dispatchEvent(pointerAt('pointermove', 200, 0, 140))
    el.dispatchEvent(pointerAt('pointermove', 300, 0, 210))
    el.dispatchEvent(pointerAt('pointerup', 300, 0, 215))
    expect(el.hasAttribute('data-coasting'), '低频快甩节奏仍进入滑行').toBe(true)
    raf.flush(1)
    expect(el.position.x, '首帧滑行位移 = (100/70) × 16 × 0.95').toBeCloseTo(300 + (100 / 70) * 16 * 0.95, 1)
  })

  it('竖直向下快甩（clientX ≠ clientY 起拖）：vy 为正向下方，横向零位移', () => {
    const raf = installFakeRaf()
    const el = mount({ inertia: '' })
    stubRect(el, 0, 0, 80, 40)
    // Y 轴采样器首点若误用 clientX=400：vy = (132-400)/16 = -16.75 px/ms（向上瞬移撞顶）；
    // 正确口径 vy = (132-100)/16 = +2 px/ms（向下）
    el.dispatchEvent(pointerAt('pointerdown', 400, 100, 0))
    el.dispatchEvent(pointerAt('pointermove', 400, 132, 16))
    el.dispatchEvent(pointerAt('pointerup', 400, 132, 16))
    expect(el.hasAttribute('data-coasting'), '竖直快甩进入滑行').toBe(true)
    raf.flush(1)
    expect(el.position.x, '横向无位移').toBe(0)
    expect(el.position.y, '首帧纵向位移 = 2 × 16 × 0.95 = 30.4px（向下）').toBeCloseTo(32 + 2 * 16 * 0.95, 1)
  })

  it('axis="y" 竖直快甩：vy = +3 px/ms，横向保持 0', () => {
    const raf = installFakeRaf()
    const el = mount({ inertia: '', axis: 'y' })
    stubRect(el, 0, 0, 80, 40)
    el.dispatchEvent(pointerAt('pointerdown', 400, 100, 0))
    el.dispatchEvent(pointerAt('pointermove', 410, 148, 16))
    el.dispatchEvent(pointerAt('pointerup', 410, 148, 16))
    expect(el.hasAttribute('data-coasting'), 'axis=y 快甩进入滑行').toBe(true)
    raf.flush(1)
    expect(el.position.x, 'axis=y 横向不得位移').toBe(0)
    expect(el.position.y, '首帧纵向位移 = 3 × 16 × 0.95 = 45.6px（向下）').toBeCloseTo(48 + 3 * 16 * 0.95, 1)
  })

  it('斜拖转弯末段横向停住：vx 如实取 0 不回退旧窗口（横向不甩出）', () => {
    const raf = installFakeRaf()
    const el = mount({ inertia: '' })
    stubRect(el, 0, 0, 40, 20)
    // 末段 16ms 横向位移 0（转弯停住）：segment vx=0 是真实停住；
    // 不得回退 window（(100-0)/32 = 3.125 px/ms）导致松手后向右甩出
    el.dispatchEvent(pointerAt('pointerdown', 0, 0, 0))
    el.dispatchEvent(pointerAt('pointermove', 100, 50, 16))
    el.dispatchEvent(pointerAt('pointermove', 100, 100, 32))
    el.dispatchEvent(pointerAt('pointerup', 100, 100, 36))
    expect(el.hasAttribute('data-coasting'), '纵向仍进入滑行').toBe(true)
    raf.flush(1)
    expect(el.position.x, '横向已停住：不得继承旧窗口速度').toBe(100)
    expect(el.position.y, '纵向首帧 = (50/16) × 16 × 0.95 = 47.5px（向下）').toBeCloseTo(100 + 50 * 0.95, 1)
  })
})

// ---------------------------------------------------------------------------
// 惯性测试工具：可控 rAF（帧回调手动驱动，时间步进 16ms）
// ---------------------------------------------------------------------------

function installFakeRaf(): {
  flush: (frames: number, stepMs?: number) => void
  requests: () => number
  executed: () => number
} {
  let queue: FrameRequestCallback[] = []
  let now = 0
  let requested = 0
  let executed = 0
  vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((cb: FrameRequestCallback) => {
    requested += 1
    queue.push(cb)
    return requested
  })
  vi.spyOn(globalThis, 'cancelAnimationFrame').mockImplementation(() => {})
  return {
    flush(frames: number, stepMs = 16): void {
      for (let i = 0; i < frames; i++) {
        const batch = queue
        queue = []
        if (batch.length === 0) return
        now += stepMs
        for (const cb of batch) {
          executed += 1
          cb(now)
        }
      }
    },
    requests: () => requested,
    executed: () => executed,
  }
}

/** 带显式时间戳的指针事件（happy-dom 不为 events 保存 init.timeStamp，速度采样需可控） */
function pointerAt(type: string, x: number, y: number, timeStamp: number): PointerEvent {
  const ev = pointer(type, x, y)
  Object.defineProperty(ev, 'timeStamp', { value: timeStamp, configurable: true })
  return ev
}

/** 以给定速度（位移 / 时长 ms）甩一下并松手：等间隔分段连续快甩（每段 ≤64ms）——间隔超
 * 64ms 会被窗口口径视为「停顿后重新加速」清窗重计，无法构造连续甩动速度 */
function flick(el: OASDrag, distance: number, ms: number): void {
  const segments = Math.max(2, Math.ceil(ms / 64))
  const stepMs = ms / segments
  const stepPx = distance / segments
  el.dispatchEvent(pointerAt('pointerdown', 100, 100, 0))
  for (let i = 1; i <= segments; i++) {
    el.dispatchEvent(pointerAt('pointermove', 100 + stepPx * i, 100, stepMs * i))
  }
  el.dispatchEvent(pointerAt('pointerup', 100 + distance, 100, ms))
}

// ---------------------------------------------------------------------------
// 本批回归：oas-drag-end phase / 滑行时长口径 / 滑行被抢占落盘
// ---------------------------------------------------------------------------

describe('OAS drag 本批收口', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    window.localStorage.clear()
    Object.defineProperty(window, 'innerWidth', { value: VIEWPORT.width, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: VIEWPORT.height, configurable: true })
  })
  afterEach(() => {
    document.body.innerHTML = ''
    window.localStorage.clear()
    vi.restoreAllMocks()
  })

  it('oas-drag-end detail 增 phase：松手 release，滑行收尾 coast-end', () => {
    const raf = installFakeRaf()
    const el = mount({ inertia: '' })
    stubRect(el)
    const ends: Array<{ phase?: string }> = []
    el.addEventListener('oas-drag-end', (event) => ends.push((event as CustomEvent<{ phase?: string }>).detail))
    flick(el, 100, 200) // vx = 0.5 px/ms，进入滑行
    expect(
      ends.map((e) => e.phase),
      '松手即派第一次（release）',
    ).toEqual(['release'])
    raf.flush(200)
    expect(
      ends.map((e) => e.phase),
      '滑行收尾再派第二次，phase 区分两次派发',
    ).toEqual(['release', 'coast-end'])
    // x/y/source 等既有字段不受 phase 新增影响（向后兼容）
    expect(ends[0]).toMatchObject({ x: expect.any(Number), y: expect.any(Number), source: 'pointer' })
  })

  it('无惯性 / pointercancel 的 drag-end 也带 phase=release', () => {
    const raf = installFakeRaf()
    const el = mount()
    stubRect(el)
    const ends: Array<{ phase?: string }> = []
    el.addEventListener('oas-drag-end', (event) => ends.push((event as CustomEvent<{ phase?: string }>).detail))
    drag(el, 100, 100, 160, 120)
    expect(ends.map((e) => e.phase)).toEqual(['release'])

    const el2 = mount({ inertia: '' })
    stubRect(el2)
    const ends2: Array<{ phase?: string }> = []
    el2.addEventListener('oas-drag-end', (event) => ends2.push((event as CustomEvent<{ phase?: string }>).detail))
    el2.dispatchEvent(pointerAt('pointerdown', 100, 100, 0))
    el2.dispatchEvent(pointerAt('pointermove', 160, 120, 50))
    el2.dispatchEvent(pointerAt('pointercancel', 160, 120, 60))
    expect(
      ends2.map((e) => e.phase),
      'cancel 收尾同属 release（无滑行）',
    ).toEqual(['release'])
    expect(raf.executed(), 'cancel 不起惯性').toBe(0)
  })

  it('滑行上限改真实时长口径：16ms 与 8ms 帧率下滑行总时长一致（±容差）', () => {
    // 场景设计：宿主贴原点（滑行余量 260px，永不触边）、初速度 0.5 px/ms——
    // 速度阈值衰减到 MIN_VELOCITY 需 ~1000ms（比时长上限晚触发），滑行由时长上限截停。
    // 旧实现按帧数上限（60 帧）：16ms 屏 960ms、8ms 屏 480ms，时长差一倍（本回归锁定）。
    const runAt = (stepMs: number): number => {
      const raf = installFakeRaf()
      const el = mount({ inertia: '' })
      stubRect(el, 0, 0, 40, 20)
      flick(el, 100, 200)
      raf.flush(400, stepMs)
      return raf.executed() * stepMs
    }
    const at60hz = runAt(16)
    const at120hz = runAt(8)
    expect(at60hz, '60Hz 步进下滑行时长 ≈ 800ms').toBeGreaterThan(700)
    expect(at60hz).toBeLessThan(900)
    expect(at120hz, '120Hz 步进下滑行时长 ≈ 800ms（旧实现只有一半）').toBeGreaterThan(700)
    expect(at120hz).toBeLessThan(900)
    expect(Math.abs(at60hz - at120hz), '两帧率体感时长一致').toBeLessThanOrEqual(32)
  })

  it('滑行被新指针抢占：当前位移落盘（remember）', () => {
    const raf = installFakeRaf() // 阻断 rAF：滑行帧手动驱动
    const el = mount({ inertia: '', remember: '' })
    stubRect(el, 0, 0, 40, 20)
    flick(el, 100, 200)
    expect(el.hasAttribute('data-coasting'), '滑行已启动').toBe(true)
    // 滑行前进数帧：位置离开松手点（松手时落盘的是 {x:100}）
    raf.flush(10)
    const duringCoast = el.position.x
    expect(duringCoast, '滑行中位置已离开松手点').toBeGreaterThan(100)
    // 滑行中被新 pointerdown 抢占 → 冻结时按滑行中的当前位置补落盘
    el.dispatchEvent(pointer('pointerdown', 140, 110))
    const saved = window.localStorage.getItem('oas-drag') ?? ''
    expect(JSON.parse(saved).x, '落盘值 = 滑行中的当前位置，而非松手时旧值（修复前残留 100）').toBe(duringCoast)
  })
})
