import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { OASSlider } from './index.js'
import { SSR_SNAPSHOT_VERSION } from '@oas-ui/core/oas-element'
import { setLocale } from '@oas-ui/i18n'
import { readShadowStyleText } from '@oas-ui/core/styles'
import '../form/index.js'

function mount(attrs: Record<string, string> = {}): OASSlider {
  const el = new OASSlider()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  document.body.appendChild(el)
  return el
}

function range(el: OASSlider): HTMLInputElement {
  return el.shadowRoot!.querySelector('input')!
}

function byRole(el: OASSlider, role: string): HTMLInputElement {
  return el.shadowRoot!.querySelector<HTMLInputElement>(`[data-role="${role}"]`)!
}

function inputsWrap(el: OASSlider): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>('[part="inputs"]')!
}

function thumbEl(el: OASSlider, which: 'value' | 'min' | 'max'): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>(`.custom-thumb[data-thumb="${which}"]`)!
}

function fillEl(el: OASSlider): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>('.fill')!
}

function marksEl(el: OASSlider): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>('.marks')!
}

function markItems(el: OASSlider): HTMLElement[] {
  return [...marksEl(el).querySelectorAll<HTMLElement>('.mark')]
}

describe('OASSlider', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('渲染原生 range input，min/max/step 透传', async () => {
    const el = mount({ min: '0', max: '100', step: '5' })
    const input = range(el)
    await Promise.resolve()
    expect(input.type).toBe('range')
    expect(Number(input.min)).toBe(0)
    expect(Number(input.max)).toBe(100)
    expect(Number(input.step)).toBe(5)
  })

  it('样式表覆盖 Firefox 伪元素（::-moz-range-track/thumb），防回归', () => {
    const el = mount()
    const css = readShadowStyleText(el.shadowRoot!)
    // Firefox 曾因此缺失整条轨道横线；moz 伪元素必须与 webkit 分开书写
    expect(css).toContain('::-moz-range-track')
    expect(css).toContain('::-moz-range-thumb')
    expect(css).toContain('::-webkit-slider-runnable-track')
    expect(css).not.toMatch(/::-webkit-slider-runnable-track\s*,\s*input::-moz-range-track/)
  })

  it('拇指 hover 放大：纵向自定义拇指选择器有效 + hover 能力守卫 + 无链式 :host 写法', () => {
    const css = readShadowStyleText(mount().shadowRoot!)
    // 曾现 bug：`:host(:hover):not([data-readonly])` 在 Chromium 下整条不匹配（规则从未生效），
    // 纵向/自定义拇指一直没有 hover 反馈。必须把 :not 写进 :host() 参数内。
    expect(css).toContain(':host(:hover:not([data-readonly])) .custom-thumb')
    expect(css).not.toMatch(/:host\([^)]*\):not\(/)
    // hover 放大须在 hover 能力守卫内（触屏点按后 :hover 粘滞会让拇指恒放大）
    expect(css).toMatch(
      /@media \(hover: hover\)\s*{[^}]*:host\(:hover:not\(\[data-readonly\]\)\) \.custom-thumb\s*{[^}]*scale\(1\.15\)/,
    )
    expect(css).toMatch(/@media \(hover: hover\)\s*{[^}]*input::-webkit-slider-thumb:hover/)
    expect(css).toMatch(/@media \(hover: hover\)\s*{[^}]*input::-moz-range-thumb:hover/)
  })

  it('value 受控同步 + 外部变更增量更新', () => {
    const el = mount({ value: '40' })
    const input = range(el)
    expect(Number(input.value)).toBe(40)
    el.setAttribute('value', '60')
    expect(range(el)).toBe(input)
    expect(Number(input.value)).toBe(60)
  })

  it('input 事件派发 oas-input（实时），change 派发 oas-change', () => {
    const el = mount()
    let inputDetail: unknown
    let changeDetail: unknown
    el.addEventListener('oas-input', (e: Event) => (inputDetail = (e as CustomEvent).detail))
    el.addEventListener('oas-change', (e: Event) => (changeDetail = (e as CustomEvent).detail))
    const input = range(el)
    input.value = '50'
    input.dispatchEvent(new Event('input'))
    input.dispatchEvent(new Event('change'))
    expect(inputDetail).toEqual({ value: 50 })
    expect(changeDetail).toEqual({ value: 50 })
  })

  it('disabled 透传', () => {
    const el = mount({ disabled: '' })
    expect(range(el).disabled).toBe(true)
  })

  describe('marks 刻度', () => {
    it('无 marks 时刻度区隐藏', () => {
      const el = mount()
      expect(marksEl(el).hidden).toBe(true)
      expect(markItems(el)).toHaveLength(0)
    })

    it('对象形式：渲染刻度点 + 标签，位置映射到百分比', () => {
      const el = mount({
        min: '0',
        max: '100',
        marks: JSON.stringify({ '0': '0°C', '26': '26°C', '60': '60°C' }),
      })
      expect(marksEl(el).hidden).toBe(false)
      const items = markItems(el)
      expect(items).toHaveLength(3)
      expect(items.map((n) => n.getAttribute('data-value'))).toEqual(['0', '26', '60'])
      expect(items.map((n) => n.style.left)).toEqual(['0%', '26%', '60%'])
      const labels = [...marksEl(el).querySelectorAll('.mark-label')].map((n) => n.textContent)
      expect(labels).toEqual(['0°C', '26°C', '60°C'])
    })

    it('数组形式：渲染刻度点，标签回退为数值文本', () => {
      const el = mount({
        min: '0',
        max: '100',
        marks: JSON.stringify([0, 26, 60]),
      })
      const items = markItems(el)
      expect(items).toHaveLength(3)
      expect(items.map((n) => n.style.left)).toEqual(['0%', '26%', '60%'])
      const labels = [...marksEl(el).querySelectorAll('.mark-label')].map((n) => n.textContent)
      expect(labels).toEqual(['0', '26', '60'])
    })

    it('位置随 min/max 重新映射不错位', () => {
      const el = mount({
        min: '-50',
        max: '50',
        marks: JSON.stringify({ '-50': 'min', '0': '中', '50': 'max' }),
      })
      expect(markItems(el).map((n) => n.style.left)).toEqual(['0%', '50%', '100%'])
    })

    it('当前值经过的刻度高亮 data-passed，未经过不高亮', () => {
      const el = mount({
        value: '30',
        min: '0',
        max: '100',
        marks: JSON.stringify([0, 26, 60]),
      })
      expect(markItems(el).map((n) => n.getAttribute('data-passed'))).toEqual(['true', 'true', 'false'])
      // 值增大后增量刷新高亮
      el.setAttribute('value', '70')
      expect(markItems(el).map((n) => n.getAttribute('data-passed'))).toEqual(['true', 'true', 'true'])
      expect(markItems(el)).toHaveLength(3)
    })

    it('input 事件实时刷新经过状态（不重建节点）', () => {
      const el = mount({
        value: '0',
        min: '0',
        max: '100',
        marks: JSON.stringify([0, 50, 100]),
      })
      const input = range(el)
      const before = markItems(el)
      input.value = '80'
      input.dispatchEvent(new Event('input'))
      const after = markItems(el)
      expect(after.map((n) => n.getAttribute('data-passed'))).toEqual(['true', 'true', 'false'])
      // 节点未被重建（同一引用）
      expect(after).toEqual(before)
    })

    it('marks 非法 JSON 时回退为空（隐藏）', () => {
      const el = mount({ marks: '{oops' })
      expect(marksEl(el).hidden).toBe(true)
      expect(markItems(el)).toHaveLength(0)
    })
  })

  describe('show-input 带输入框联动', () => {
    it('默认输入区隐藏；设置 show-input 后显示并同步当前值', () => {
      const el = mount({ value: '40' })
      expect(inputsWrap(el).hidden).toBe(true)
      el.setAttribute('show-input', '')
      expect(inputsWrap(el).hidden).toBe(false)
      expect(byRole(el, 'num').hidden).toBe(false)
      expect(byRole(el, 'num').value).toBe('40')
    })

    it('拖滑块实时更新输入框并派发 oas-input（detail.value 为数字）', () => {
      const el = mount({ 'show-input': '', value: '20' })
      const input = range(el)
      let detail: unknown
      el.addEventListener('oas-input', (e: Event) => (detail = (e as CustomEvent).detail))
      input.value = '65'
      input.dispatchEvent(new Event('input'))
      expect(byRole(el, 'num').value).toBe('65')
      expect(detail).toEqual({ value: 65 })
    })

    it('输入数字：防抖 300ms 后驱动滑块并夹取范围，输入框归一化', () => {
      vi.useFakeTimers()
      try {
        const el = mount({
          'show-input': '',
          min: '0',
          max: '100',
          value: '20',
        })
        const num = byRole(el, 'num')
        num.value = '120' // 越界
        num.dispatchEvent(new Event('input'))
        // 防抖窗口内滑块不动
        expect(Number(range(el).value)).toBe(20)
        vi.advanceTimersByTime(400)
        // 夹取到 max
        expect(Number(range(el).value)).toBe(100)
        expect(num.value).toBe('100')
      } finally {
        vi.useRealTimers()
      }
    })

    it('输入数字：change（Enter/失焦）立即提交并派发 oas-change', () => {
      const el = mount({ 'show-input': '', value: '20' })
      const num = byRole(el, 'num')
      let changeDetail: unknown
      el.addEventListener('oas-change', (e: Event) => (changeDetail = (e as CustomEvent).detail))
      num.value = '70'
      num.dispatchEvent(new Event('change'))
      expect(Number(range(el).value)).toBe(70)
      expect(changeDetail).toEqual({ value: 70 })
    })

    it('输入非法值（空/非数字）时还原为当前值，不破坏滑块', () => {
      vi.useFakeTimers()
      try {
        const el = mount({ 'show-input': '', value: '40' })
        const num = byRole(el, 'num')
        num.value = 'abc'
        num.dispatchEvent(new Event('input'))
        vi.advanceTimersByTime(400)
        expect(Number(range(el).value)).toBe(40)
        expect(num.value).toBe('40')
      } finally {
        vi.useRealTimers()
      }
    })

    it('外部 setAttribute(value) 受控同步到滑块与输入框', () => {
      const el = mount({ 'show-input': '', value: '40' })
      const input = range(el)
      el.setAttribute('value', '85')
      expect(Number(input.value)).toBe(85)
      expect(byRole(el, 'num').value).toBe('85')
    })

    it('disabled 时输入框同步禁用', () => {
      const el = mount({ 'show-input': '', disabled: '', value: '30' })
      expect(byRole(el, 'num').disabled).toBe(true)
    })
  })

  describe('range 范围模式', () => {
    it('value 为 JSON 数组：渲染两个 range 输入并同步，单值输入隐藏', () => {
      const el = mount({ range: '', value: '[20, 80]' })
      expect(byRole(el, 'range').hidden).toBe(true)
      expect(byRole(el, 'range-min').hidden).toBe(false)
      expect(byRole(el, 'range-max').hidden).toBe(false)
      expect(Number(byRole(el, 'range-min').value)).toBe(20)
      expect(Number(byRole(el, 'range-max').value)).toBe(80)
    })

    it('value 为逗号分隔字符串同样可解析', () => {
      const el = mount({ range: '', value: '30,70' })
      expect(Number(byRole(el, 'range-min').value)).toBe(30)
      expect(Number(byRole(el, 'range-max').value)).toBe(70)
    })

    it('拖动任一滑块派发 oas-input/oas-change，detail.value 为数组', () => {
      const el = mount({ range: '', value: '[20, 80]' })
      const min = byRole(el, 'range-min')
      const max = byRole(el, 'range-max')
      let inputDetail: unknown
      let changeDetail: unknown
      el.addEventListener('oas-input', (e: Event) => (inputDetail = (e as CustomEvent).detail))
      el.addEventListener('oas-change', (e: Event) => (changeDetail = (e as CustomEvent).detail))
      min.value = '35'
      min.dispatchEvent(new Event('input'))
      expect(inputDetail).toEqual({ value: [35, 80] })
      min.dispatchEvent(new Event('change'))
      expect(changeDetail).toEqual({ value: [35, 80] })
      // max 侧
      max.value = '95'
      max.dispatchEvent(new Event('input'))
      expect(inputDetail).toEqual({ value: [35, 95] })
    })

    it('range + show-input：min/max 两个数字输入框联动', () => {
      vi.useFakeTimers()
      try {
        const el = mount({ range: '', 'show-input': '', value: '[20, 80]' })
        const numMin = byRole(el, 'num-min')
        const numMax = byRole(el, 'num-max')
        expect(byRole(el, 'num').hidden).toBe(true)
        expect(numMin.hidden).toBe(false)
        expect(numMax.hidden).toBe(false)
        expect(numMin.value).toBe('20')
        expect(numMax.value).toBe('80')
        // 输 min：防抖后驱动 min 滑块
        numMin.value = '35'
        numMin.dispatchEvent(new Event('input'))
        vi.advanceTimersByTime(400)
        expect(Number(byRole(el, 'range-min').value)).toBe(35)
        expect(Number(byRole(el, 'range-max').value)).toBe(80)
        // 输 max：防抖后驱动 max 滑块
        numMax.value = '90'
        numMax.dispatchEvent(new Event('input'))
        vi.advanceTimersByTime(400)
        expect(Number(byRole(el, 'range-max').value)).toBe(90)
      } finally {
        vi.useRealTimers()
      }
    })

    it('范围输入越界：min 超过 max 时推着 max 走（约束范围）', () => {
      vi.useFakeTimers()
      try {
        const el = mount({
          range: '',
          'show-input': '',
          min: '0',
          max: '100',
          value: '[20, 80]',
        })
        const numMin = byRole(el, 'num-min')
        numMin.value = '120'
        numMin.dispatchEvent(new Event('input'))
        vi.advanceTimersByTime(400)
        expect(Number(byRole(el, 'range-min').value)).toBe(100) // 夹取到 max
        expect(Number(byRole(el, 'range-max').value)).toBe(100) // max 被推着走
      } finally {
        vi.useRealTimers()
      }
    })

    it('外部受控 setAttribute(value) 同步两个滑块', () => {
      const el = mount({ range: '', value: '[20, 80]' })
      el.setAttribute('value', '[10, 60]')
      expect(Number(byRole(el, 'range-min').value)).toBe(10)
      expect(Number(byRole(el, 'range-max').value)).toBe(60)
    })

    it('range + marks：落在 [lo, hi] 区间内的刻度高亮', () => {
      const el = mount({
        range: '',
        value: '[20, 80]',
        min: '0',
        max: '100',
        marks: JSON.stringify([0, 26, 60, 100]),
      })
      expect(markItems(el).map((n) => n.getAttribute('data-passed'))).toEqual(['false', 'true', 'true', 'false'])
    })
  })

  describe('reverse 反向', () => {
    it('range input 方向反转（dir=rtl，min 在右）', () => {
      const el = mount({ reverse: '', value: '30' })
      expect(range(el).dir).toBe('rtl')
      const normal = mount({ value: '30' })
      expect(range(normal).dir).toBe('ltr')
    })

    it('填充区从右端起（单值）', () => {
      const normal = mount({ value: '30', min: '0', max: '100' })
      expect(fillEl(normal).style.left).toBe('0%')
      expect(fillEl(normal).style.width).toBe('30%')
      const el = mount({ reverse: '', value: '30', min: '0', max: '100' })
      // 视觉等价于「右端起」：值 30 的镜像位置是 70%，向右填充到 100%
      expect(fillEl(el).style.left).toBe('70%')
      expect(fillEl(el).style.width).toBe('30%')
    })

    it('范围模式填充区镜像：左端为 hi 的位置', () => {
      const el = mount({
        range: '',
        reverse: '',
        value: '[20, 80]',
        min: '0',
        max: '100',
      })
      expect(fillEl(el).style.left).toBe('20%') // 100 - pct(hi=80)
      expect(fillEl(el).style.width).toBe('60%')
    })

    it('自定义滑块 data-pct 镜像（值 30 → 70%）', () => {
      const el = mount({ reverse: '', 'show-tooltip': '', value: '30' })
      expect(thumbEl(el, 'value').getAttribute('data-pct')).toBe('70')
    })

    it('marks 位置镜像（0/50/100 → 100/50/0）', () => {
      const el = mount({
        reverse: '',
        min: '0',
        max: '100',
        marks: JSON.stringify([0, 50, 100]),
      })
      expect(markItems(el).map((n) => n.style.left)).toEqual(['100%', '50%', '0%'])
    })
  })

  describe('custom-thumb 自定义滑块', () => {
    it('template[slot="custom-thumb"] 克隆进滑块，原生 thumb 隐藏', async () => {
      const el = mount()
      el.innerHTML = '<template slot="custom-thumb"><span class="t-glyph">★</span></template>'
      await new Promise((r) => setTimeout(r))
      const thumb = thumbEl(el, 'value')
      expect(thumb.hidden).toBe(false)
      expect(thumb.querySelector('.thumb-content')!.textContent).toContain('★')
      expect(el.hasAttribute('data-custom-thumb')).toBe(true)
    })

    it('普通 [slot="custom-thumb"] 元素同样克隆进滑块', async () => {
      const el = mount()
      el.innerHTML = '<span slot="custom-thumb">🔥</span>'
      await new Promise((r) => setTimeout(r))
      const thumb = thumbEl(el, 'value')
      expect(thumb.hidden).toBe(false)
      expect(thumb.textContent).toContain('🔥')
    })

    it('range 模式下模板克隆到 min/max 两个滑块', async () => {
      const el = mount({ range: '', 'show-tooltip': '', value: '[20, 80]' })
      el.innerHTML = '<template slot="custom-thumb"><b>●</b></template>'
      await new Promise((r) => setTimeout(r))
      expect(thumbEl(el, 'min').hidden).toBe(false)
      expect(thumbEl(el, 'max').hidden).toBe(false)
      expect(thumbEl(el, 'min').textContent).toContain('●')
      expect(thumbEl(el, 'max').textContent).toContain('●')
    })

    it('无自定义内容且无 tooltip 时，不使用自定义滑块（隐藏）', () => {
      const el = mount({ value: '30' })
      expect(thumbEl(el, 'value').hidden).toBe(true)
      expect(el.hasAttribute('data-custom-thumb')).toBe(false)
    })
  })

  describe('观察器生命周期（断连清理与重连恢复）', () => {
    class TrackedMO extends MutationObserver {
      static instances: TrackedMO[] = []
      targets: Node[] = []
      disconnectCalls = 0
      active = false

      constructor(callback: MutationCallback) {
        super(callback)
        TrackedMO.instances.push(this)
      }

      override observe(target: Node, options?: MutationObserverInit): void {
        this.active = true
        this.targets.push(target)
        super.observe(target, options)
      }

      override disconnect(): void {
        this.active = false
        this.disconnectCalls++
        super.disconnect()
      }
    }

    class TrackedRO {
      static instances: TrackedRO[] = []
      targets: Element[] = []
      disconnectCalls = 0
      active = false
      private cb: ResizeObserverCallback

      constructor(callback: ResizeObserverCallback) {
        this.cb = callback
        TrackedRO.instances.push(this)
      }

      observe(target: Element): void {
        this.active = true
        this.targets.push(target)
      }

      unobserve(target: Element): void {
        this.targets = this.targets.filter((t) => t !== target)
      }

      disconnect(): void {
        this.active = false
        this.disconnectCalls++
      }

      trigger(): void {
        if (this.active) this.cb([], this as unknown as ResizeObserver)
      }
    }

    beforeEach(() => {
      TrackedMO.instances = []
      TrackedRO.instances = []
      vi.stubGlobal('MutationObserver', TrackedMO)
      vi.stubGlobal('ResizeObserver', TrackedRO)
    })

    afterEach(() => {
      document.body.innerHTML = ''
      vi.unstubAllGlobals()
    })

    function sliderObservers(el: OASSlider): { mos: TrackedMO[]; ros: TrackedRO[] } {
      const wrap = el.shadowRoot!.querySelector<HTMLElement>('[part="track-wrap"]')!
      return {
        // 过滤掉 OASFormElement 外部 label 的文档级共享 observer，只统计观察本宿主的 thumbObserver
        mos: TrackedMO.instances.filter((m) => m.targets.includes(el)),
        ros: TrackedRO.instances.filter((r) => r.targets.includes(wrap)),
      }
    }

    it('挂载后 el.remove() 断开连接：thumbObserver 与 trackObserver 均调用 disconnect 并释放引用', () => {
      const el = mount({ value: '30' })
      const host = el as unknown as { thumbObserver: MutationObserver | null; trackObserver: ResizeObserver | null }
      const { mos, ros } = sliderObservers(el)
      expect(mos).toHaveLength(1)
      expect(ros).toHaveLength(1)
      const [mo] = mos
      const [ro] = ros
      expect(mo!.disconnectCalls).toBe(0)
      expect(ro!.disconnectCalls).toBe(0)
      expect(host.thumbObserver).toBe(mo)
      expect(host.trackObserver).toBe(ro)

      el.remove()
      expect(mo!.disconnectCalls, '断连时 thumbObserver.disconnect 被调用').toBe(1)
      expect(ro!.disconnectCalls, '断连时 trackObserver.disconnect 被调用').toBe(1)
      expect(mo!.active).toBe(false)
      expect(ro!.active).toBe(false)
      expect(host.thumbObserver, '断连后释放 thumbObserver 引用').toBeNull()
      expect(host.trackObserver, '断连后释放 trackObserver 引用').toBeNull()
    })

    it('document.body.appendChild(el) 重连（含多轮摘挂）后重新 observe，各自仅 1 个活跃实例不叠加', () => {
      const el = mount({ value: '30' })
      const wrap = el.shadowRoot!.querySelector<HTMLElement>('[part="track-wrap"]')!
      const initial = sliderObservers(el)
      expect(initial.mos.filter((m) => m.active)).toHaveLength(1)
      expect(initial.ros.filter((r) => r.active)).toHaveLength(1)

      for (let cycle = 1; cycle <= 2; cycle++) {
        el.remove()
        const detached = sliderObservers(el)
        expect(
          detached.mos.filter((m) => m.active),
          `第 ${cycle} 轮断连后无活跃 thumbObserver`,
        ).toHaveLength(0)
        expect(
          detached.ros.filter((r) => r.active),
          `第 ${cycle} 轮断连后无活跃 trackObserver`,
        ).toHaveLength(0)

        document.body.appendChild(el)
        const reconnected = sliderObservers(el)
        const activeMOs = reconnected.mos.filter((m) => m.active)
        const activeROs = reconnected.ros.filter((r) => r.active)
        expect(activeMOs, `第 ${cycle} 轮重连后恰好 1 个活跃 thumbObserver`).toHaveLength(1)
        expect(activeROs, `第 ${cycle} 轮重连后恰好 1 个活跃 trackObserver`).toHaveLength(1)
        expect(activeMOs[0]!.targets.at(-1)).toBe(el)
        expect(activeROs[0]!.targets.at(-1)).toBe(wrap)
      }
    })

    it('重连后修改 light DOM 子节点，thumbObserver 驱动 syncThumbContent 与轨道 RO 驱动 syncOverlay', async () => {
      const el = mount({ value: '30' })
      el.remove()
      document.body.appendChild(el)
      await new Promise((r) => setTimeout(r))
      const syncThumbSpy = vi.spyOn(el as unknown as { syncThumbContent: () => void }, 'syncThumbContent')
      const syncOverlaySpy = vi.spyOn(el as unknown as { syncOverlay: () => void }, 'syncOverlay')

      el.innerHTML = '<template slot="custom-thumb"><span class="reconnected-glyph">◆</span></template>'
      await new Promise((r) => setTimeout(r))

      expect(syncThumbSpy, '重连后 light DOM 变更触发 syncThumbContent').toHaveBeenCalled()
      const content = thumbEl(el, 'value').querySelector<HTMLElement>('.thumb-content')!
      expect(content.textContent).toContain('◆')
      expect(el.hasAttribute('data-custom-thumb')).toBe(true)

      const { ros } = sliderObservers(el)
      const activeRO = ros.find((r) => r.active)!
      syncOverlaySpy.mockClear()
      activeRO.trigger()
      expect(syncOverlaySpy, '重连后轨道尺寸变化触发 syncOverlay').toHaveBeenCalledTimes(1)
    })
  })

  describe('show-tooltip 值气泡', () => {
    it('气泡显示当前值并随受控 value 更新', () => {
      const el = mount({ 'show-tooltip': '', value: '40' })
      const tip = thumbEl(el, 'value').querySelector<HTMLElement>('.thumb-tip')!
      expect(tip.textContent).toBe('40')
      el.setAttribute('value', '75')
      expect(tip.textContent).toBe('75')
    })

    it('拖动时气泡随 value 实时更新（不依赖 show-tooltip）', () => {
      const el = mount({ value: '10' })
      const tip = thumbEl(el, 'value').querySelector<HTMLElement>('.thumb-tip')!
      expect(tip.hidden).toBe(true)
      const input = range(el)
      input.value = '55'
      input.dispatchEvent(new Event('input'))
      expect(tip.hidden).toBe(false)
      expect(tip.textContent).toBe('55')
      input.dispatchEvent(new Event('change'))
      expect(tip.hidden).toBe(true)
    })
  })

  describe('ARIA 与键盘可达', () => {
    it('range input 带 locale aria-label，role/aria-valuenow 由原生提供', () => {
      const el = mount({ value: '40' })
      const input = range(el)
      expect(input.getAttribute('aria-label')).toBe('滑块')
      expect(input.getAttribute('role')).toBe('slider')
      // 原生 range：aria-valuenow 自动反映 value
      expect(input.getAttribute('aria-valuenow')).toBe('40')
    })

    it('range 模式两个滑块分别带 min/max aria-label', () => {
      const el = mount({ range: '', value: '[20, 80]' })
      expect(byRole(el, 'range-min').getAttribute('aria-label')).toBe('最小值')
      expect(byRole(el, 'range-max').getAttribute('aria-label')).toBe('最大值')
    })
  })

  describe('受控状态写回（宿主 attr 可读）', () => {
    it('单值拖动后 value 属性写回宿主（input 与 change 均同步）', () => {
      const el = mount({ value: '20' })
      const input = range(el)
      input.value = '65'
      input.dispatchEvent(new Event('input'))
      expect(el.getAttribute('value')).toBe('65')
      input.value = '70'
      input.dispatchEvent(new Event('change'))
      expect(el.getAttribute('value')).toBe('70')
    })

    it('range 双滑块拖动后 value 属性写回为 JSON 数组字符串（表单序列化友好）', () => {
      const el = mount({ range: '', value: '10,80' })
      const lo = byRole(el, 'range-min')
      const hi = byRole(el, 'range-max')
      lo.value = '25'
      lo.dispatchEvent(new Event('input'))
      hi.value = '75'
      hi.dispatchEvent(new Event('change'))
      expect(el.getAttribute('value')).toBe('[25,75]')
      expect(() => JSON.parse(el.getAttribute('value')!)).not.toThrow()
    })

    it('数值输入框提交后 value 属性同步写回', () => {
      const el = mount({ 'show-input': '', value: '20' })
      const num = byRole(el, 'num')
      num.value = '70'
      num.dispatchEvent(new Event('change'))
      expect(el.getAttribute('value')).toBe('70')
    })

    it('写回不产生二次事件（setAttribute 循环防护）', () => {
      const el = mount({ value: '20' })
      const input = range(el)
      let inputEvents = 0
      let changeEvents = 0
      el.addEventListener('oas-input', () => inputEvents++)
      el.addEventListener('oas-change', () => changeEvents++)
      input.value = '50'
      input.dispatchEvent(new Event('change'))
      expect(inputEvents).toBe(0)
      expect(changeEvents).toBe(1)
    })
  })

  describe('vertical 垂直模式', () => {
    it('vertical 属性镜像 data-vertical，input 获 orient 属性与 aria-orientation', () => {
      const el = mount({ vertical: '', value: '30' })
      expect(el.hasAttribute('data-vertical')).toBe(true)
      const input = range(el)
      expect(input.getAttribute('orient')).toBe('vertical')
      expect(input.getAttribute('aria-orientation')).toBe('vertical')
      const normal = mount({ value: '30' })
      expect(normal.hasAttribute('data-vertical')).toBe(false)
      expect(range(normal).hasAttribute('aria-orientation')).toBe(false)
    })

    it('填充区换轴：top/height 定位（而非 left/width，垂直 min 在下）', () => {
      const el = mount({ vertical: '', value: '30', min: '0', max: '100' })
      const fill = fillEl(el)
      expect(fill.style.top).toBe('70%')
      expect(fill.style.height).toBe('30%')
      // 切回水平时垂直轴残留被清理
      el.removeAttribute('vertical')
      expect(fill.style.top).toBe('')
      expect(fill.style.height).toBe('')
      expect(fill.style.left).toBe('0%')
      expect(fill.style.width).toBe('30%')
    })

    it('marks 刻度换轴：top 定位（垂直 min 在下 → 值越大越靠上）', () => {
      const el = mount({
        vertical: '',
        min: '0',
        max: '100',
        marks: JSON.stringify([0, 26, 60]),
      })
      expect(markItems(el).map((n) => n.style.top)).toEqual(['100%', '74%', '40%'])
      expect(markItems(el).map((n) => n.style.left)).toEqual(['', '', ''])
    })

    it('custom-thumb 换轴定位（top 百分比，min 在下）', () => {
      const el = mount({ vertical: '', 'show-tooltip': '', value: '40' })
      // happy-dom 无轨道尺寸 → 回落百分比：垂直值 40 = 距顶 60%
      expect(thumbEl(el, 'value').style.top).toBe('60%')
    })

    it('range 模式 pointerdown 由 pointer 接管：不再提升原生 z-index，值不被污染', () => {
      // 垂直拖动已由 pointer 事件接管（原生竖直拖拽 hit-test 失效），z-index 抢夺仅保留给水平 range；
      // happy-dom 无布局尺寸，定位路径早退——断言不崩溃、值不污染、原生 z-index 不变
      const el = mount({ vertical: '', range: '', value: '[20, 80]' })
      const min = byRole(el, 'range-min')
      const max = byRole(el, 'range-max')
      const track = el.shadowRoot!.querySelector<HTMLElement>('.track-wrap')!
      const e = new Event('pointerdown', { cancelable: true }) as PointerEvent
      Object.assign(e, { pointerId: 1, clientY: 40 })
      track.dispatchEvent(e)
      expect(min.style.zIndex).toBe('')
      expect(max.style.zIndex).toBe('')
      expect(el.getAttribute('value')).toBe('[20, 80]')
    })

    it('vertical + reverse：dir=ltr（min 在上），aria-orientation 保留', () => {
      const el = mount({ vertical: '', reverse: '', value: '30' })
      expect(range(el).dir).toBe('ltr')
      expect(range(el).getAttribute('aria-orientation')).toBe('vertical')
    })
  })

  describe('垂直拖动（pointer 接管）', () => {
    function stubTrack(el: OASSlider, rect: { top: number; bottom: number; height: number }): HTMLElement {
      const wrap = el.shadowRoot!.querySelector<HTMLElement>('.track-wrap')!
      wrap.getBoundingClientRect = () =>
        ({
          top: rect.top,
          bottom: rect.bottom,
          height: rect.height,
          left: 0,
          right: 0,
          width: 0,
          x: 0,
          y: rect.top,
          toJSON: () => ({}),
        }) as DOMRect
      return wrap
    }

    function pointer(wrap: HTMLElement, type: string, pointerId: number, clientY: number): PointerEvent {
      const e = new Event(type, {
        cancelable: true,
        bubbles: true,
      }) as PointerEvent
      Object.assign(e, { pointerId, clientY })
      wrap.dispatchEvent(e)
      return e
    }

    function recordEvents(el: OASSlider): Array<{ type: string; value: unknown }> {
      const events: Array<{ type: string; value: unknown }> = []
      el.addEventListener('oas-input', (e) => events.push({ type: 'input', value: (e as CustomEvent).detail.value }))
      el.addEventListener('oas-change', (e) => events.push({ type: 'change', value: (e as CustomEvent).detail.value }))
      return events
    }

    it('pointerdown 点击轨道定位到指针处（min 在下：越靠 bottom 值越大）并派发 oas-input', () => {
      const el = mount({ vertical: '', value: '0' })
      const wrap = stubTrack(el, { top: 100, bottom: 300, height: 200 })
      const events = recordEvents(el)
      pointer(wrap, 'pointerdown', 7, 150)
      // p = (300-150)/200 = 0.75 → 值 75
      expect(range(el).value).toBe('75')
      expect(events).toEqual([{ type: 'input', value: 75 }])
    })

    it('step 吸附：定位值按 step 取整', () => {
      const el = mount({ vertical: '', step: '10', value: '0' })
      const wrap = stubTrack(el, { top: 100, bottom: 300, height: 200 })
      pointer(wrap, 'pointerdown', 7, 146)
      // p = 0.77 → raw 77 → step 10 吸附 → 80
      expect(range(el).value).toBe('80')
    })

    it('reverse 镜像：同一指针位置映射为 1-p（min 在上）', () => {
      const el = mount({ vertical: '', reverse: '', value: '0' })
      const wrap = stubTrack(el, { top: 100, bottom: 300, height: 200 })
      pointer(wrap, 'pointerdown', 7, 150)
      expect(range(el).value).toBe('25')
    })

    it('拖动跟随：pointermove 更新值；松手按最终值派发 oas-change', () => {
      const el = mount({ vertical: '', value: '0' })
      const wrap = stubTrack(el, { top: 100, bottom: 300, height: 200 })
      const events = recordEvents(el)
      pointer(wrap, 'pointerdown', 7, 150)
      pointer(wrap, 'pointermove', 7, 250)
      expect(range(el).value).toBe('25')
      pointer(wrap, 'pointerup', 7, 250)
      expect(events).toEqual([
        { type: 'input', value: 75 },
        { type: 'input', value: 25 },
        { type: 'change', value: 25 },
      ])
    })

    it('点击位置即当前值（定位无变化）时松手不派发 oas-change', () => {
      const el = mount({ vertical: '', value: '75' })
      const wrap = stubTrack(el, { top: 100, bottom: 300, height: 200 })
      const events = recordEvents(el)
      pointer(wrap, 'pointerdown', 7, 150)
      pointer(wrap, 'pointerup', 7, 150)
      expect(events).toEqual([])
    })

    it('readonly 拦截：preventDefault 且值不变', () => {
      const el = mount({ vertical: '', readonly: '', value: '10' })
      const wrap = stubTrack(el, { top: 100, bottom: 300, height: 200 })
      const e = pointer(wrap, 'pointerdown', 7, 150)
      expect(e.defaultPrevented).toBe(true)
      expect(range(el).value).toBe('10')
    })

    it('disabled 守卫：不进入拖动、值不变', () => {
      const el = mount({ vertical: '', disabled: '', value: '10' })
      const wrap = stubTrack(el, { top: 100, bottom: 300, height: 200 })
      pointer(wrap, 'pointerdown', 7, 150)
      expect(range(el).value).toBe('10')
    })

    it('早退守卫：非有限 clientY / 零高矩形不崩溃、值不变', () => {
      const el = mount({ vertical: '', value: '10' })
      const wrap = stubTrack(el, { top: 100, bottom: 300, height: 200 })
      pointer(wrap, 'pointerdown', 7, Number.NaN)
      expect(range(el).value).toBe('10')
      const zero = stubTrack(el, { top: 100, bottom: 100, height: 0 })
      pointer(zero, 'pointerdown', 9, 150)
      expect(range(el).value).toBe('10')
    })

    it('range 垂直拖动：值更接近哪个 thumb 推哪个', () => {
      const el = mount({ vertical: '', range: '', value: '[20, 80]' })
      const wrap = stubTrack(el, { top: 100, bottom: 300, height: 200 })
      pointer(wrap, 'pointerdown', 7, 150)
      // raw 75 更接近 hi=80 → 推 max
      expect(byRole(el, 'range-max').value).toBe('75')
      expect(byRole(el, 'range-min').value).toBe('20')
      pointer(wrap, 'pointermove', 7, 240)
      // raw 30 更接近 lo=20 → 改推 min
      expect(byRole(el, 'range-min').value).toBe('30')
    })
  })

  describe('tooltip 格式化（双通道）', () => {
    function tipOf(el: OASSlider, which: 'value' | 'min' | 'max'): HTMLElement {
      return thumbEl(el, which).querySelector<HTMLElement>('.thumb-tip')!
    }

    it('format 模板串：${value} 占位替换进气泡与 aria-valuetext', () => {
      const el = mount({
        'show-tooltip': '',
        format: '${value}%',
        value: '40',
      })
      expect(tipOf(el, 'value').textContent).toBe('40%')
      expect(range(el).getAttribute('aria-valuetext')).toBe('40%')
    })

    it('format 无占位符时原样显示', () => {
      const el = mount({ 'show-tooltip': '', format: 'USD', value: '40' })
      expect(tipOf(el, 'value').textContent).toBe('USD')
    })

    it('el.formatTooltip 函数 property：气泡与 aria-valuetext 同步', () => {
      const el = mount({ 'show-tooltip': '', value: '40' })
      el.formatTooltip = (v) => `$${v}`
      expect(tipOf(el, 'value').textContent).toBe('$40')
      expect(range(el).getAttribute('aria-valuetext')).toBe('$40')
    })

    it('formatTooltip 优先于 format 模板串；置 null 清除回落裸数字', () => {
      const el = mount({
        'show-tooltip': '',
        format: '${value}%',
        value: '40',
      })
      el.formatTooltip = (v) => `${v} 元`
      expect(tipOf(el, 'value').textContent).toBe('40 元')
      el.formatTooltip = null
      expect(tipOf(el, 'value').textContent).toBe('40%')
    })

    it('拖动中气泡与 aria-valuetext 随值实时更新', () => {
      const el = mount({ value: '10', format: '${value}px' })
      const input = range(el)
      input.value = '55'
      input.dispatchEvent(new Event('input'))
      expect(tipOf(el, 'value').textContent).toBe('55px')
      expect(input.getAttribute('aria-valuetext')).toBe('55px')
    })

    it('range 模式双滑块各自的 aria-valuetext', () => {
      const el = mount({ range: '', value: '[20, 80]', format: '${value}km' })
      expect(byRole(el, 'range-min').getAttribute('aria-valuetext')).toBe('20km')
      expect(byRole(el, 'range-max').getAttribute('aria-valuetext')).toBe('80km')
    })

    it('无格式化时不设 aria-valuetext（回落原生 valuenow）', () => {
      const el = mount({ value: '40' })
      expect(range(el).hasAttribute('aria-valuetext')).toBe(false)
    })
  })

  describe('tooltip 常显与方向', () => {
    it('tooltip-always：无需拖动/聚焦气泡常显', () => {
      const el = mount({ 'tooltip-always': '', value: '40' })
      const tip = thumbEl(el, 'value').querySelector<HTMLElement>('.thumb-tip')!
      expect(tip.hidden).toBe(false)
      expect(tip.textContent).toBe('40')
    })

    it('聚焦滑块时气泡显示（focus 语义，不依赖 show-tooltip）', () => {
      const el = mount({ value: '40' })
      const tip = thumbEl(el, 'value').querySelector<HTMLElement>('.thumb-tip')!
      expect(tip.hidden).toBe(true)
      range(el).dispatchEvent(new Event('focusin', { bubbles: true }))
      expect(tip.hidden).toBe(false)
      range(el).dispatchEvent(new Event('focusout', { bubbles: true }))
      expect(tip.hidden).toBe(true)
    })

    it('tooltip-position 四向镜像 data-tooltip-pos；非法值回退', () => {
      const el = mount({ 'tooltip-position': 'bottom', value: '40' })
      expect(el.getAttribute('data-tooltip-pos')).toBe('bottom')
      el.setAttribute('tooltip-position', 'left')
      expect(el.getAttribute('data-tooltip-pos')).toBe('left')
      el.setAttribute('tooltip-position', 'diagonal')
      expect(el.getAttribute('data-tooltip-pos')).toBe('top')
    })

    it('vertical 默认气泡方向 right', () => {
      const el = mount({ vertical: '', value: '40' })
      expect(el.getAttribute('data-tooltip-pos')).toBe('right')
      // 显式属性优先于 vertical 默认
      el.setAttribute('tooltip-position', 'top')
      expect(el.getAttribute('data-tooltip-pos')).toBe('top')
    })
  })

  describe('step="mark" 仅刻度值约束', () => {
    it('原生 input step 设为 any（吸附由组件接管）', () => {
      const el = mount({
        step: 'mark',
        marks: JSON.stringify([0, 26, 60]),
        value: '26',
      })
      expect(range(el).step).toBe('any')
    })

    it('拖动到非刻度值吸附最近刻度（含 value 写回）', () => {
      const el = mount({
        step: 'mark',
        marks: JSON.stringify([0, 26, 60]),
        min: '0',
        max: '100',
        value: '26',
      })
      const input = range(el)
      input.value = '30'
      input.dispatchEvent(new Event('input'))
      expect(Number(input.value)).toBe(26)
      expect(el.getAttribute('value')).toBe('26')
      input.value = '45'
      input.dispatchEvent(new Event('input'))
      expect(Number(input.value)).toBe(60)
    })

    it('受控 value 为非刻度值时显示层吸附', () => {
      const el = mount({
        step: 'mark',
        marks: JSON.stringify([0, 26, 60]),
        min: '0',
        max: '100',
        value: '40',
      })
      expect(Number(range(el).value)).toBe(26)
    })

    it('range 双滑块各自吸附且保持 lo ≤ hi', () => {
      const el = mount({
        range: '',
        step: 'mark',
        marks: JSON.stringify([0, 26, 60, 100]),
        min: '0',
        max: '100',
        value: '[26, 60]',
      })
      const lo = byRole(el, 'range-min')
      lo.value = '40'
      lo.dispatchEvent(new Event('input'))
      expect(Number(lo.value)).toBe(26)
      const hi = byRole(el, 'range-max')
      hi.value = '90'
      hi.dispatchEvent(new Event('input'))
      expect(Number(hi.value)).toBe(100)
    })

    it('无 marks 时 step=mark 回退普通步进（step=1）', () => {
      const el = mount({ step: 'mark', value: '20' })
      expect(range(el).step).toBe('1')
    })

    it('键盘 Arrow 在刻度间跳档（非连续步进）', () => {
      const el = mount({
        step: 'mark',
        marks: JSON.stringify([0, 26, 60, 100]),
        min: '0',
        max: '100',
        value: '26',
      })
      const input = range(el)
      input.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'ArrowRight',
          bubbles: true,
          cancelable: true,
        }),
      )
      expect(Number(input.value)).toBe(60)
      input.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'ArrowLeft',
          bubbles: true,
          cancelable: true,
        }),
      )
      expect(Number(input.value)).toBe(26)
    })

    it('键盘 Home/End 跳到首末刻度', () => {
      const el = mount({
        step: 'mark',
        marks: JSON.stringify([0, 26, 60, 100]),
        min: '0',
        max: '100',
        value: '26',
      })
      const input = range(el)
      input.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'End',
          bubbles: true,
          cancelable: true,
        }),
      )
      expect(Number(input.value)).toBe(100)
      input.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Home',
          bubbles: true,
          cancelable: true,
        }),
      )
      expect(Number(input.value)).toBe(0)
    })
  })

  describe('show-stops 刻度点', () => {
    it('按 step 渲染刻度点（无标签节点）', () => {
      const el = mount({
        'show-stops': '',
        min: '0',
        max: '100',
        step: '20',
        value: '50',
      })
      expect(marksEl(el).hidden).toBe(false)
      const items = markItems(el)
      expect(items).toHaveLength(6)
      expect(items.map((n) => n.getAttribute('data-value'))).toEqual(['0', '20', '40', '60', '80', '100'])
      expect(marksEl(el).querySelectorAll('.mark-label')).toHaveLength(0)
    })

    it('stops 点经过高亮跟随当前值', () => {
      const el = mount({
        'show-stops': '',
        min: '0',
        max: '100',
        step: '25',
        value: '30',
      })
      expect(markItems(el).map((n) => n.getAttribute('data-passed'))).toEqual([
        'true',
        'true',
        'false',
        'false',
        'false',
      ])
    })

    it('marks 存在时刻度以 marks 为准（不叠加 stops）', () => {
      const el = mount({
        'show-stops': '',
        marks: JSON.stringify([0, 50, 100]),
        min: '0',
        max: '100',
        step: '10',
      })
      expect(markItems(el)).toHaveLength(3)
    })

    it('stops 超上限（100 个）不渲染', () => {
      const el = mount({ 'show-stops': '', min: '0', max: '100', step: '0.5' })
      expect(marksEl(el).hidden).toBe(true)
      expect(markItems(el)).toHaveLength(0)
    })

    it('小数步长浮点误差修正（0.1 步长的刻度值）', () => {
      const el = mount({ 'show-stops': '', min: '0', max: '0.3', step: '0.1' })
      expect(markItems(el).map((n) => n.getAttribute('data-value'))).toEqual(['0', '0.1', '0.2', '0.3'])
    })

    it('超 4 位小数 step 不截断：step=0.00005 刻度值互异且严格递增（不再四舍五入重叠）', () => {
      const el = mount({ 'show-stops': '', min: '0', max: '0.001', step: '0.00005' })
      const values = markItems(el).map((n) => Number(n.getAttribute('data-value')))
      expect(values, '刻度点数 = (max-min)/step + 1').toHaveLength(21)
      expect(new Set(values).size, '刻度值互不重叠').toBe(values.length)
      for (let i = 1; i < values.length; i++) {
        expect(values[i]!, `第 ${i} 个刻度严格递增`).toBeGreaterThan(values[i - 1]!)
      }
      expect(values[1], '首个非零刻度精确（5e-5 不被 4 位舍入吞掉）').toBe(0.00005)
      expect(values[values.length - 1], '末端刻度精确落位').toBe(0.001)
    })

    it('vertical 模式 stops 换 top 轴（min 在下 → 0 刻度在底部）', () => {
      const el = mount({
        vertical: '',
        'show-stops': '',
        min: '0',
        max: '100',
        step: '50',
      })
      expect(markItems(el).map((n) => n.style.top)).toEqual(['100%', '50%', '0%'])
    })
  })

  describe('start-point 填充起点', () => {
    it('单值填充从起点向当前值延伸（温度计中点起）', () => {
      const el = mount({
        'start-point': '0',
        min: '-100',
        max: '100',
        value: '40',
      })
      const fill = fillEl(el)
      expect(fill.style.left).toBe('50%')
      expect(fill.style.width).toBe('20%')
    })

    it('值小于起点时向左延伸', () => {
      const el = mount({
        'start-point': '0',
        min: '-100',
        max: '100',
        value: '-40',
      })
      const fill = fillEl(el)
      expect(fill.style.left).toBe('30%')
      expect(fill.style.width).toBe('20%')
    })

    it('start-point 越界夹取到 [min, max]', () => {
      const el = mount({
        'start-point': '500',
        min: '0',
        max: '100',
        value: '40',
      })
      expect(fillEl(el).style.left).toBe('40%')
      expect(fillEl(el).style.width).toBe('60%')
    })

    it('marks passed 区间改为 [start, value]', () => {
      const el = mount({
        'start-point': '0',
        min: '-100',
        max: '100',
        value: '-40',
        marks: JSON.stringify([-100, -20, 0, 60]),
      })
      expect(markItems(el).map((n) => n.getAttribute('data-passed'))).toEqual(['false', 'true', 'true', 'false'])
    })

    it('range 模式忽略 start-point（区间填充不变）', () => {
      const el = mount({
        range: '',
        'start-point': '0',
        min: '-100',
        max: '100',
        value: '[20, 60]',
      })
      const fill = fillEl(el)
      expect(fill.style.left).toBe('60%')
      expect(fill.style.width).toBe('20%')
    })

    it('非法 start-point 视为未设置（从 min 填充）', () => {
      const el = mount({
        'start-point': 'abc',
        min: '0',
        max: '100',
        value: '40',
      })
      expect(fillEl(el).style.left).toBe('0%')
      expect(fillEl(el).style.width).toBe('40%')
    })
  })

  describe('size 尺寸档', () => {
    it('size 三档镜像 data-size（medium/large 词表归一）', () => {
      const el = mount({ size: 'sm' })
      expect(el.getAttribute('data-size')).toBe('sm')
      el.setAttribute('size', 'medium')
      expect(el.getAttribute('data-size')).toBe('md')
      el.setAttribute('size', 'large')
      expect(el.getAttribute('data-size')).toBe('lg')
      el.removeAttribute('size')
      expect(el.getAttribute('data-size')).toBe('md')
    })

    it('非法值回落 md', () => {
      const el = mount({ size: 'giant' })
      expect(el.getAttribute('data-size')).toBe('md')
    })

    it('CSS 尺寸变量按档切换（轨道/thumb 与 JS 换算常量成对）', () => {
      const el = mount()
      const css = readShadowStyleText(el.shadowRoot!)
      expect(css).toContain("[data-size='sm']")
      expect(css).toContain("[data-size='lg']")
      expect(css).toContain('--oas-slider-thumb-size')
      expect(css).toContain('--oas-slider-track-size')
    })
  })

  describe('color / track-color 自定义色', () => {
    it('预设语义色映射到 token 变量', () => {
      const el = mount({ color: 'success' })
      expect(el.style.getPropertyValue('--oas-slider-color')).toBe('var(--oas-color-success)')
      el.setAttribute('color', 'danger')
      expect(el.style.getPropertyValue('--oas-slider-color')).toBe('var(--oas-color-danger)')
    })

    it('非预设值原样透传（任意 CSS 色）', () => {
      const el = mount({ color: '#ff5500', 'track-color': 'rgb(10 20 30)' })
      expect(el.style.getPropertyValue('--oas-slider-color')).toBe('#ff5500')
      expect(el.style.getPropertyValue('--oas-slider-track')).toBe('rgb(10 20 30)')
    })

    it('移除属性时清理变量（回落默认 token）', () => {
      const el = mount({ color: 'success', 'track-color': 'warning' })
      el.removeAttribute('color')
      el.removeAttribute('track-color')
      expect(el.style.getPropertyValue('--oas-slider-color')).toBe('')
      expect(el.style.getPropertyValue('--oas-slider-track')).toBe('')
    })
  })

  describe('readonly 只读', () => {
    it('可聚焦不灰显：input 不 disabled，aria-readonly 同步', () => {
      const el = mount({ readonly: '', value: '40' })
      const input = range(el)
      expect(input.disabled).toBe(false)
      expect(input.getAttribute('aria-readonly')).toBe('true')
      expect(el.hasAttribute('data-readonly')).toBe(true)
    })

    it('pointerdown 被拦截（不可拖动）', () => {
      const el = mount({ readonly: '', value: '40' })
      const e = new Event('pointerdown', { cancelable: true })
      el.shadowRoot!.querySelector('.track-wrap')!.dispatchEvent(e)
      expect(e.defaultPrevented).toBe(true)
    })

    it('键盘值键被拦截且值不变、不派发事件', () => {
      const el = mount({ readonly: '', value: '40' })
      const input = range(el)
      let events = 0
      el.addEventListener('oas-input', () => events++)
      el.addEventListener('oas-change', () => events++)
      const e = new KeyboardEvent('keydown', {
        key: 'ArrowRight',
        bubbles: true,
        cancelable: true,
      })
      input.dispatchEvent(e)
      expect(e.defaultPrevented).toBe(true)
      expect(Number(input.value)).toBe(40)
      expect(events).toBe(0)
    })

    it('show-input 联动输入框同步只读', () => {
      const el = mount({ readonly: '', 'show-input': '', value: '40' })
      expect(byRole(el, 'num').readOnly).toBe(true)
      expect(byRole(el, 'num').disabled).toBe(false)
    })

    it('disabled 优先于 readonly（同时设置时按禁用处理）', () => {
      const el = mount({ readonly: '', disabled: '', value: '40' })
      expect(range(el).disabled).toBe(true)
    })
  })

  describe('键盘大步进', () => {
    function pressKey(el: OASSlider, role: string, init: KeyboardEventInit): KeyboardEvent {
      const e = new KeyboardEvent('keydown', {
        bubbles: true,
        cancelable: true,
        ...init,
      })
      byRole(el, role).dispatchEvent(e)
      return e
    }

    it('PageUp 默认大步 = 10 × step，派发 oas-input + oas-change', () => {
      const el = mount({ value: '20', min: '0', max: '100', step: '1' })
      let inputDetail: unknown
      let changeDetail: unknown
      el.addEventListener('oas-input', (e: Event) => (inputDetail = (e as CustomEvent).detail))
      el.addEventListener('oas-change', (e: Event) => (changeDetail = (e as CustomEvent).detail))
      const e = pressKey(el, 'range', { key: 'PageUp' })
      expect(e.defaultPrevented).toBe(true)
      expect(Number(range(el).value)).toBe(30)
      expect(inputDetail).toEqual({ value: 30 })
      expect(changeDetail).toEqual({ value: 30 })
      expect(el.getAttribute('value')).toBe('30')
    })

    it('PageDown 反向；Shift+ArrowRight 同为大步', () => {
      const el = mount({ value: '50', min: '0', max: '100' })
      pressKey(el, 'range', { key: 'PageDown' })
      expect(Number(range(el).value)).toBe(40)
      pressKey(el, 'range', { key: 'ArrowRight', shiftKey: true })
      expect(Number(range(el).value)).toBe(50)
    })

    it('large-step 显式覆盖大步量', () => {
      const el = mount({
        value: '20',
        'large-step': '25',
        min: '0',
        max: '100',
      })
      pressKey(el, 'range', { key: 'PageUp' })
      expect(Number(range(el).value)).toBe(45)
    })

    it('大步夹取边界不越界', () => {
      const el = mount({ value: '95', min: '0', max: '100' })
      pressKey(el, 'range', { key: 'PageUp' })
      expect(Number(range(el).value)).toBe(100)
      pressKey(el, 'range', { key: 'PageUp' })
      expect(Number(range(el).value)).toBe(100)
    })

    it('普通箭头/Home/End 不拦截（保留原生行为）', () => {
      const el = mount({ value: '50', min: '0', max: '100' })
      expect(pressKey(el, 'range', { key: 'ArrowRight' }).defaultPrevented).toBe(false)
      expect(pressKey(el, 'range', { key: 'Home' }).defaultPrevented).toBe(false)
    })

    // 回归（WebKit 实抓）：原生 range 在 dir=rtl 下不镜像方向键（ArrowRight 仍增值），
    // Chromium/Gecko 镜像。视觉反转型（RTL / reverse）下普通箭头必须由组件接管，
    // 否则同一组件在不同引擎给出相反的值方向。
    it('dir=rtl 下普通 ArrowRight 由组件接管并向低值方向（视觉方向一致，跨引擎一致）', () => {
      const el = mount({ dir: 'rtl', value: '50', min: '0', max: '100' })
      const res = pressKey(el, 'range', { key: 'ArrowRight' })
      expect(res.defaultPrevented, '视觉反转形态下普通方向键不再交给原生').toBe(true)
      expect(Number(range(el).value), 'RTL：ArrowRight 视觉向右 = 值减小').toBe(49)
      pressKey(el, 'range', { key: 'ArrowLeft' })
      expect(Number(range(el).value), 'RTL：ArrowLeft 视觉向左 = 值增大').toBe(50)
    })

    it('reverse 属性下普通 ArrowRight 同样由组件接管（单向镜像）', () => {
      const el = mount({ reverse: '', value: '50', min: '0', max: '100' })
      expect(pressKey(el, 'range', { key: 'ArrowRight' }).defaultPrevented).toBe(true)
      expect(Number(range(el).value)).toBe(49)
      pressKey(el, 'range', { key: 'ArrowLeft' })
      expect(Number(range(el).value)).toBe(50)
    })

    // 回归：视觉反转型曾把**所有** Arrow* 都取反，导致 Up/Down 在 RTL / reverse 下反向。
    // 原生 range 三引擎约定：Up 恒增、Down 恒减（与书写方向无关），只有 Left/Right 随视觉镜像。
    it('视觉反转型（RTL / reverse）下 Up 恒增、Down 恒减，只有 Left/Right 镜像', () => {
      const rtl = mount({ dir: 'rtl', value: '50', min: '0', max: '100' })
      expect(pressKey(rtl, 'range', { key: 'ArrowUp' }).defaultPrevented, '翻转形态由组件接管方向键').toBe(true)
      expect(Number(range(rtl).value), 'RTL：ArrowUp 仍为增值').toBe(51)
      pressKey(rtl, 'range', { key: 'ArrowDown' })
      expect(Number(range(rtl).value), 'RTL：ArrowDown 仍为减值').toBe(50)

      const rev = mount({ reverse: '', value: '50', min: '0', max: '100' })
      pressKey(rev, 'range', { key: 'ArrowUp' })
      expect(Number(range(rev).value), 'reverse：ArrowUp 仍为增值').toBe(51)
      pressKey(rev, 'range', { key: 'ArrowDown' })
      expect(Number(range(rev).value), 'reverse：ArrowDown 仍为减值').toBe(50)
      pressKey(rev, 'range', { key: 'ArrowRight' })
      expect(Number(range(rev).value), 'reverse：ArrowRight 镜像为减值').toBe(49)
      pressKey(rev, 'range', { key: 'ArrowLeft' })
      expect(Number(range(rev).value), 'reverse：ArrowLeft 镜像为增值').toBe(50)
    })

    it('vertical + reverse 下 Up/Down 保持值语义（PageUp/Down 也不随视觉翻转）', () => {
      const el = mount({ vertical: '', reverse: '', value: '50', min: '0', max: '100' })
      pressKey(el, 'range', { key: 'ArrowUp', shiftKey: true })
      expect(Number(range(el).value), 'Up 大步恒增').toBe(60)
      pressKey(el, 'range', { key: 'ArrowDown', shiftKey: true })
      expect(Number(range(el).value), 'Down 大步恒减').toBe(50)
      pressKey(el, 'range', { key: 'PageUp' })
      expect(Number(range(el).value), 'PageUp 恒增').toBe(60)
      pressKey(el, 'range', { key: 'PageDown' })
      expect(Number(range(el).value), 'PageDown 恒减').toBe(50)
    })

    it('非翻转形态四个方向键全部保留原生（不 preventDefault 不改值）', () => {
      const el = mount({ value: '50', min: '0', max: '100' })
      for (const key of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) {
        expect(pressKey(el, 'range', { key }).defaultPrevented, `${key} 未反转形态交还原生`).toBe(false)
      }
      expect(Number(range(el).value), 'happy-dom 无原生步进，值保持不变（机制断言）').toBe(50)
    })

    it('reverse（rtl）下 ArrowRight 大步为减值', () => {
      const el = mount({ reverse: '', value: '50', min: '0', max: '100' })
      pressKey(el, 'range', { key: 'ArrowRight', shiftKey: true })
      expect(Number(range(el).value)).toBe(40)
    })

    it('vertical 下 ArrowUp 大步为增值', () => {
      const el = mount({ vertical: '', value: '50', min: '0', max: '100' })
      pressKey(el, 'range', { key: 'ArrowUp', shiftKey: true })
      expect(Number(range(el).value)).toBe(60)
    })

    it('range 模式大步作用于聚焦的滑块并写回数组', () => {
      const el = mount({ range: '', value: '[20, 80]', min: '0', max: '100' })
      pressKey(el, 'range-max', { key: 'PageUp' })
      expect(Number(byRole(el, 'range-max').value)).toBe(90)
      expect(Number(byRole(el, 'range-min').value)).toBe(20)
      expect(el.getAttribute('value')).toBe('[20,90]')
    })

    it('step=mark 时大步跳 3 档刻度', () => {
      const el = mount({
        step: 'mark',
        marks: JSON.stringify([0, 10, 20, 30, 40, 50]),
        min: '0',
        max: '100',
        value: '10',
      })
      pressKey(el, 'range', { key: 'PageUp' })
      expect(Number(range(el).value)).toBe(40)
    })
  })

  describe('RTL 逻辑方向化', () => {
    it('dir=rtl 时水平轴有效反转：原生 input dir=rtl、填充镜像到视觉右段（右缘贴轨道终点）', async () => {
      const el = mount({ dir: 'rtl', value: '30', min: '0', max: '100' })
      await Promise.resolve()
      expect(range(el).getAttribute('dir')).toBe('rtl')
      expect(fillEl(el).style.left).toBe('70%')
      // LTR 对照：同值填充贴视觉起点（left 0%）
      const ltr = mount({ value: '30', min: '0', max: '100' })
      await Promise.resolve()
      expect(range(ltr).getAttribute('dir')).toBe('ltr')
      expect(fillEl(ltr).style.left).toBe('0%')
    })

    it('dir=rtl 时键盘大步方向镜像（Shift+ArrowRight 大步为减值），vertical 不受 RTL 影响', async () => {
      const press = (slider: OASSlider, role: string, init: KeyboardEventInit): void => {
        byRole(slider, role).dispatchEvent(
          new KeyboardEvent('keydown', {
            bubbles: true,
            cancelable: true,
            ...init,
          }),
        )
      }
      const el = mount({ dir: 'rtl', value: '50', min: '0', max: '100' })
      await Promise.resolve()
      press(el, 'range', { key: 'ArrowRight', shiftKey: true })
      expect(Number(range(el).value)).toBe(40)
      const v = mount({
        dir: 'rtl',
        vertical: '',
        value: '50',
        min: '0',
        max: '100',
      })
      await Promise.resolve()
      press(v, 'range', { key: 'ArrowUp', shiftKey: true })
      expect(Number(range(v).value)).toBe(60)
    })

    it('marks 视觉位置随 RTL 镜像（值 0 的刻度在视觉右端 100%）', async () => {
      const el = mount({
        dir: 'rtl',
        value: '50',
        min: '0',
        max: '100',
        marks: JSON.stringify([0, 50, 100]),
      })
      await Promise.resolve()
      expect(markItems(el).map((n) => n.style.left)).toEqual(['100%', '50%', '0%'])
    })
  })

  describe('表单序列化（range 双值）', () => {
    it('oas-form 内拖动提交后，字段值为合法 JSON 数组字符串', () => {
      const form = document.createElement('oas-form') as Element & {
        shadowRoot: ShadowRoot
      }
      form.innerHTML = '<oas-slider name="price" range min="0" max="100" value="[20, 80]"></oas-slider>'
      document.body.appendChild(form)
      const slider = form.querySelector('oas-slider')!
      const lo = slider.shadowRoot!.querySelector<HTMLInputElement>('[data-role="range-min"]')!
      lo.value = '35'
      lo.dispatchEvent(new Event('input'))
      lo.dispatchEvent(new Event('change'))
      let detail: unknown
      form.addEventListener('oas-submit', (e: Event) => (detail = (e as CustomEvent).detail))
      form.shadowRoot.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
      const values = (detail as { values: Record<string, string> }).values
      expect(values.price).toBe('[35,80]')
      expect(JSON.parse(values.price!)).toEqual([35, 80])
    })
  })
})

describe('OASSlider label 可访问名', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })
  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('label 属性覆盖主滑块 aria-label（对齐 input label 契约）', () => {
    const el = mount({ label: '音量' })
    expect(byRole(el, 'range').getAttribute('aria-label')).toBe('音量')
  })

  it('label 缺省回落 locale 默认（slider.valueLabel）', () => {
    const el = mount()
    expect(byRole(el, 'range').getAttribute('aria-label')).toBe('滑块')
  })

  it('range 模式：label 组合 min/max 语义（「音量 最小值」/「音量 最大值」）', () => {
    const el = mount({ label: '温度', range: '' })
    expect(byRole(el, 'range-min').getAttribute('aria-label')).toBe('温度 最小值')
    expect(byRole(el, 'range-max').getAttribute('aria-label')).toBe('温度 最大值')
  })

  it('range 模式缺省 label：回落 locale 默认（不叠加前缀）', () => {
    const el = mount({ range: '' })
    expect(byRole(el, 'range-min').getAttribute('aria-label')).toBe('最小值')
    expect(byRole(el, 'range-max').getAttribute('aria-label')).toBe('最大值')
  })

  it('show-input 数值输入框同样使用 label 可访问名', () => {
    const el = mount({ label: '音量', 'show-input': '' })
    expect(byRole(el, 'num').getAttribute('aria-label')).toBe('音量')
  })

  it('运行时修改 label：aria-label 即时跟随', () => {
    const el = mount({ label: '音量' })
    el.setAttribute('label', '亮度')
    expect(byRole(el, 'range').getAttribute('aria-label')).toBe('亮度')
  })
})

// ---- ：多滑块泛化（value N 元数组 → N 把手；range 为 N=2 特例） ----

describe('OASSlider 多滑块泛化', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  function thumbValues(el: OASSlider): number[] {
    return [...el.shadowRoot!.querySelectorAll<HTMLInputElement>('[data-role^="thumb-"]')].map((n) => Number(n.value))
  }

  it('value="[10,30,70]" → 3 把手（thumb-0/1/2），data-multi 镜像，单值槽位隐藏', () => {
    const el = mount({ value: '[10,30,70]', min: '0', max: '100' })
    expect(el.hasAttribute('data-multi')).toBe(true)
    const exact = el.shadowRoot!.querySelectorAll('[data-role="thumb-0"]')
    expect(exact).toHaveLength(1)
    expect(thumbValues(el)).toEqual([10, 30, 70])
    expect((el.shadowRoot!.querySelector('[data-role="range"]') as HTMLInputElement).hidden).toBe(true)
    // 3 个自定义视觉层
    expect(el.shadowRoot!.querySelectorAll('.custom-thumb')).toHaveLength(3)
  })

  it('N 元数组泛化：4 个值 → 4 把手', () => {
    const el = mount({ value: '[5,25,50,90]' })
    expect(thumbValues(el)).toEqual([5, 25, 50, 90])
    expect(el.shadowRoot!.querySelectorAll('[data-role^="thumb-"]')).toHaveLength(4)
  })

  it('range 为 N=2 特例：保留 range-min/range-max 旧契约，并镜像 data-multi', () => {
    const el = mount({ range: '', value: '[20,80]' })
    expect(el.hasAttribute('data-multi')).toBe(true)
    expect(Number(byRole(el, 'range-min').value)).toBe(20)
    expect(Number(byRole(el, 'range-max').value)).toBe(80)
    expect(el.shadowRoot!.querySelectorAll('[data-role^="thumb-"]')).toHaveLength(0)
  })

  it('二元数组（无 range 属性）同样渲染 2 把手', () => {
    const el = mount({ value: '[20,80]' })
    expect(thumbValues(el)).toEqual([20, 80])
    expect(el.hasAttribute('data-multi')).toBe(true)
  })

  it('非数组 / 非法数组值回落单把手（既有契约不回归）', () => {
    const single = mount({ value: '40' })
    expect(single.hasAttribute('data-multi')).toBe(false)
    expect(Number(byRole(single, 'range').value)).toBe(40)
    single.remove()
    const bad = mount({ value: '["a","b"]' })
    expect(bad.hasAttribute('data-multi')).toBe(false)
    expect(Number(byRole(bad, 'range').value)).toBe(50)
  })

  it('每把手独立拖拽：拖动 thumb-1 只改该把手，value 属性写回 JSON 数组', () => {
    const el = mount({ value: '[10,30,70]' })
    const details: unknown[] = []
    el.addEventListener('oas-input', (e: Event) => details.push((e as CustomEvent).detail))
    el.addEventListener('oas-change', (e: Event) => details.push((e as CustomEvent).detail))
    const t1 = byRole(el, 'thumb-1')
    t1.value = '45'
    t1.dispatchEvent(new Event('input'))
    expect(thumbValues(el)).toEqual([10, 45, 70])
    expect(el.getAttribute('value')).toBe('[10,45,70]')
    expect(details[0]).toEqual({ value: [10, 45, 70] })
    t1.dispatchEvent(new Event('change'))
    expect(details[1]).toEqual({ value: [10, 45, 70] })
  })

  it('相邻把手约束：拖动 thumb-1 越过 thumb-2 时夹到 thumb-2 值（不被穿越）', () => {
    const el = mount({ value: '[10,50,90]' })
    const t1 = byRole(el, 'thumb-1')
    t1.value = '100'
    t1.dispatchEvent(new Event('input'))
    expect(thumbValues(el)).toEqual([10, 90, 90])
    // 反向：thumb-1 拖到低于 thumb-0 → 夹到 thumb-0
    t1.value = '0'
    t1.dispatchEvent(new Event('input'))
    expect(thumbValues(el)).toEqual([10, 10, 90])
  })

  it('键盘作用于聚焦把手（PageUp 大步只改该把手并派发数组 detail）', () => {
    const el = mount({
      value: '[10,50,90]',
      'large-step': '10',
      min: '0',
      max: '100',
    })
    const details: unknown[] = []
    el.addEventListener('oas-change', (e: Event) => details.push((e as CustomEvent).detail))
    byRole(el, 'thumb-1').dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'PageUp',
        bubbles: true,
        cancelable: true,
      }),
    )
    expect(thumbValues(el)).toEqual([10, 60, 90])
    expect(details[0]).toEqual({ value: [10, 60, 90] })
  })

  it('show-input 多值：num-0/1/2 输入框 + 分隔符，提交驱动对应把手', () => {
    vi.useFakeTimers()
    try {
      const el = mount({
        value: '[10,30,70]',
        'show-input': '',
        min: '0',
        max: '100',
      })
      expect(el.shadowRoot!.querySelectorAll('[data-role^="num-"]')).toHaveLength(3)
      expect(byRole(el, 'num-1').value).toBe('30')
      expect(el.shadowRoot!.querySelectorAll('.input-sep')).toHaveLength(2)
      byRole(el, 'num-1').value = '55'
      byRole(el, 'num-1').dispatchEvent(new Event('input'))
      vi.advanceTimersByTime(400)
      expect(thumbValues(el)).toEqual([10, 55, 70])
    } finally {
      vi.useRealTimers()
    }
  })

  it('数值输入越界推着相邻把手走（保持升序）', () => {
    const el = mount({
      value: '[10,30,70]',
      'show-input': '',
      min: '0',
      max: '100',
    })
    const num0 = byRole(el, 'num-0')
    num0.value = '80'
    num0.dispatchEvent(new Event('change'))
    // thumb-0=80 推着 thumb-1/2 至少不小于 80
    expect(thumbValues(el)).toEqual([80, 80, 80])
  })

  it('逐把手 aria-label：label-1/label-2/label-3 属性优先', () => {
    const el = mount({
      value: '[10,30,70]',
      'label-1': '低',
      'label-2': '中',
      'label-3': '高',
    })
    expect(byRole(el, 'thumb-0').getAttribute('aria-label')).toBe('低')
    expect(byRole(el, 'thumb-1').getAttribute('aria-label')).toBe('中')
    expect(byRole(el, 'thumb-2').getAttribute('aria-label')).toBe('高')
  })

  it('逐把手 aria-label：labels JSON 数组通道', () => {
    const el = mount({ value: '[10,30,70]', labels: '["low","mid","high"]' })
    expect(byRole(el, 'thumb-0').getAttribute('aria-label')).toBe('low')
    expect(byRole(el, 'thumb-2').getAttribute('aria-label')).toBe('high')
  })

  it('labels property 写通道（collision-guard 回归）：赋值不抛且同步 attribute，读走基类 FACE 语义', () => {
    const el = mount({ value: '[10,30,70]', labels: '["low","mid","high"]' })
    // 基类 OASFormElement 的 get labels 无 set：修复前 `el.labels = …` 抛 TypeError 崩宿主
    expect(() => {
      ;(el as unknown as { labels: unknown }).labels = '["甲","乙"]'
    }).not.toThrow()
    expect(el.getAttribute('labels')).toBe('["甲","乙"]')
    // 数组赋值 JSON 化同步 attribute
    expect(() => {
      ;(el as unknown as { labels: unknown }).labels = ['壹', '贰']
    }).not.toThrow()
    expect(el.getAttribute('labels')).toBe('["壹","贰"]')
    // null 清除 attribute
    ;(el as unknown as { labels: unknown }).labels = null
    expect(el.hasAttribute('labels')).toBe(false)
    // attribute 通道功能不回归（aria-label 仍按 JSON 数组生效）
    el.setAttribute('labels', '["low","mid","high"]')
    expect(byRole(el, 'thumb-0').getAttribute('aria-label')).toBe('low')
    // 读取仍走基类 FACE labels（关联 label NodeList 语义），不被子类覆盖
    const faceLabels = (el as unknown as { labels: unknown }).labels
    expect(faceLabels === null || faceLabels instanceof NodeList).toBe(true)
  })

  it('逐把手 aria-label：缺省回落 label + 序号 / 内置文案 + 序号', () => {
    const el = mount({ value: '[10,30,70]', label: '通道' })
    expect(byRole(el, 'thumb-0').getAttribute('aria-label')).toBe('通道 1')
    expect(byRole(el, 'thumb-2').getAttribute('aria-label')).toBe('通道 3')
    el.removeAttribute('label')
    expect(byRole(el, 'thumb-1').getAttribute('aria-label')).toBe('滑块 2')
  })

  it('多把手 + marks：经过区间按首末把手覆盖高亮', () => {
    const el = mount({
      value: '[10,30,70]',
      min: '0',
      max: '100',
      marks: JSON.stringify([0, 20, 50, 80, 100]),
    })
    expect(markItems(el).map((n) => n.getAttribute('data-passed'))).toEqual(['false', 'true', 'true', 'false', 'false'])
    // 拖动末把手扩大覆盖区间
    const t2 = byRole(el, 'thumb-2')
    t2.value = '95'
    t2.dispatchEvent(new Event('input'))
    expect(markItems(el).map((n) => n.getAttribute('data-passed'))).toEqual(['false', 'true', 'true', 'true', 'false'])
  })

  it('多把手填充区覆盖首末把手之间', () => {
    const el = mount({ value: '[20,50,80]', min: '0', max: '100' })
    const fill = fillEl(el)
    expect(fill.style.left).toBe('20%')
    expect(fill.style.width).toBe('60%')
  })

  it('表单序列化：多把手拖动提交后字段为合法 JSON 数组', () => {
    const form = document.createElement('oas-form') as Element & {
      shadowRoot: ShadowRoot
    }
    form.innerHTML = '<oas-slider name="levels" min="0" max="100" value="[10,30,70]"></oas-slider>'
    document.body.appendChild(form)
    const slider = form.querySelector('oas-slider')!
    const t = slider.shadowRoot!.querySelector<HTMLInputElement>('[data-role="thumb-1"]')!
    t.value = '45'
    t.dispatchEvent(new Event('input'))
    t.dispatchEvent(new Event('change'))
    let detail: unknown
    form.addEventListener('oas-submit', (e: Event) => (detail = (e as CustomEvent).detail))
    form.shadowRoot.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    const values = (detail as { values: Record<string, string> }).values
    expect(values.levels).toBe('[10,45,70]')
    expect(JSON.parse(values.levels!)).toEqual([10, 45, 70])
  })

  it('CSS：多把手叠层定位规则存在（data-multi），range 旧规则保留', () => {
    const css = readShadowStyleText(mount().shadowRoot!)
    expect(css).toContain(":host([data-multi]) input[type='range']")
    expect(css).toContain(":host([data-range]) input[data-role='range-min']")
  })
})

describe('OASSlider value property（get/set）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('get value 单把手为数值（初值 + 交互后）', () => {
    const el = mount({ value: '40' })
    expect(el.value).toBe(40)
    const r = range(el)
    r.value = '70'
    r.dispatchEvent(new Event('input', { bubbles: true }))
    expect(el.value).toBe(70)
  })

  it('get value 多把手为数值数组', () => {
    const el = mount({ range: '', value: '[20, 80]' })
    expect(el.value).toEqual([20, 80])
  })

  it('set value 写入属性并同步把手，不派发事件', () => {
    const el = mount({ value: '10' })
    let fired = 0
    el.addEventListener('oas-change', () => fired++)
    el.value = 55
    expect(el.getAttribute('value')).toBe('55')
    expect(el.value).toBe(55)
    expect(Number(range(el).value)).toBe(55)
    expect(fired).toBe(0)
  })

  it("'value' in el === true（原型访问器，非实例 expando）", () => {
    const el = mount()
    expect('value' in el).toBe(true)
    expect(Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')).toBeDefined()
    el.value = 3
    expect(Object.hasOwn(el, 'value')).toBe(false)
  })

  it('set value 接受 JSON 数组字符串（range/多值）：解析为数值数组，不双重编码', () => {
    const el = mount({ range: '' })
    ;(el as unknown as { value: unknown }).value = '[20,80]'
    expect(el.getAttribute('value')).toBe('[20,80]')
    expect(el.value).toEqual([20, 80])
    expect([Number(byRole(el, 'range-min').value), Number(byRole(el, 'range-max').value)]).toEqual([20, 80])

    const multi = mount()
    ;(multi as unknown as { value: unknown }).value = '[10, 30, 70]'
    expect(JSON.parse(multi.getAttribute('value')!)).toEqual([10, 30, 70])
    expect(multi.value).toEqual([10, 30, 70])
    const multiThumbs = [...multi.shadowRoot!.querySelectorAll<HTMLInputElement>('[data-role^="thumb-"]')].map((n) =>
      Number(n.value),
    )
    expect(multiThumbs).toEqual([10, 30, 70])
  })

  it('set value 接受数字字符串（按数值而非整串）', () => {
    const el = mount({ value: '10' })
    ;(el as unknown as { value: unknown }).value = '55'
    expect(el.getAttribute('value')).toBe('55')
    expect(el.value).toBe(55)
    expect(Number(range(el).value)).toBe(55)
  })

  it('set value 非法 JSON 不抛：回落属性通道（逗号数组仍可解析）', () => {
    const single = mount({ value: '10' })
    expect(() => {
      ;(single as unknown as { value: unknown }).value = '{oops'
    }).not.toThrow()
    // 属性通道原样保留非法串，getter 按属性语义回落数值（不抛、不丢受控属性）
    expect(single.getAttribute('value')).toBe('{oops')
    expect(Number.isFinite(single.value)).toBe(true)

    // range 属性通道既有的逗号数组写法原样透传，由 update 解析
    const rangeEl = mount({ range: '' })
    ;(rangeEl as unknown as { value: unknown }).value = '30,70'
    expect(rangeEl.getAttribute('value')).toBe('30,70')
    expect(rangeEl.value).toEqual([30, 70])
  })

  it('set value 数组通道不回归（紧凑 JSON + 把手同步）', () => {
    const el = mount({ range: '' })
    el.value = [20, 80]
    expect(el.getAttribute('value')).toBe('[20,80]')
    expect(el.value).toEqual([20, 80])
    expect([Number(byRole(el, 'range-min').value), Number(byRole(el, 'range-max').value)]).toEqual([20, 80])
  })
})

describe('OASSlider 数值 scrub（读数区像素锚定计步）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function numInput(el: OASSlider): HTMLInputElement {
    return el.shadowRoot!.querySelector<HTMLInputElement>('[data-role="num"]')!
  }

  function pointer(type: string, x: number, id = 1, mods: { shift?: boolean; alt?: boolean } = {}): PointerEvent {
    return new PointerEvent(type, {
      clientX: x,
      pointerId: id,
      bubbles: true,
      cancelable: true,
      shiftKey: !!mods.shift,
      altKey: !!mods.alt,
    })
  }

  it('横移每 4px 计一步：拖 +16px（step=1）→ 值 +4，过程派发 oas-input', () => {
    const el = mount({
      value: '10',
      min: '0',
      max: '100',
      step: '1',
      'show-input': '',
    })
    const inputs: number[] = []
    el.addEventListener('oas-input', (e) => inputs.push((e as CustomEvent).detail.value))
    numInput(el).dispatchEvent(pointer('pointerdown', 100))
    window.dispatchEvent(pointer('pointermove', 116))
    expect(el.value).toBe(14)
    expect(inputs.length, '单次 pointermove 派发一次 oas-input').toBe(1)
    window.dispatchEvent(pointer('pointerup', 116))
    // 松手提交：派发 oas-change
    let changed = 0
    el.addEventListener('oas-change', () => changed++)
    numInput(el).dispatchEvent(pointer('pointerdown', 116))
    window.dispatchEvent(pointer('pointermove', 120))
    window.dispatchEvent(pointer('pointerup', 120))
    expect(el.value).toBe(15)
    expect(changed).toBe(1)
  })

  it('位移不足 4px 不激活：按普通点击处理（值不变、无事件）', () => {
    const el = mount({ value: '10', 'show-input': '' })
    let fired = 0
    el.addEventListener('oas-input', () => fired++)
    el.addEventListener('oas-change', () => fired++)
    numInput(el).dispatchEvent(pointer('pointerdown', 100))
    window.dispatchEvent(pointer('pointermove', 102))
    window.dispatchEvent(pointer('pointerup', 102))
    expect(el.value).toBe(10)
    expect(fired).toBe(0)
  })

  it('拖回锚点精确恢复基准值', () => {
    const el = mount({ value: '30', 'show-input': '' })
    numInput(el).dispatchEvent(pointer('pointerdown', 100))
    window.dispatchEvent(pointer('pointermove', 120))
    expect(el.value).toBe(35)
    window.dispatchEvent(pointer('pointermove', 100))
    expect(el.value).toBe(30)
    window.dispatchEvent(pointer('pointerup', 100))
    // 值未变：松手不派发 change
    let changed = 0
    el.addEventListener('oas-change', () => changed++)
    expect(changed).toBe(0)
  })

  it('Shift 精调（×0.2）、Alt 超精调（×0.04），与 knob 口径一致', () => {
    const el = mount({ value: '10', step: '1', 'show-input': '' })
    numInput(el).dispatchEvent(pointer('pointerdown', 100))
    // 20px = 5 步 × 0.2 = +1
    window.dispatchEvent(pointer('pointermove', 120, 1, { shift: true }))
    expect(el.value).toBe(11)
    window.dispatchEvent(pointer('pointerup', 120, 1, { shift: true }))
  })

  it('Alt 超精调（×0.04）：同为 20px 位移仅 +0.2（比 Shift 更细一档）', () => {
    const el = mount({ value: '10', step: '1', 'show-input': '' })
    numInput(el).dispatchEvent(pointer('pointerdown', 100))
    // 20px = 5 步 × 0.04 = +0.2（浮点尾巴自动收敛为一位小数）
    window.dispatchEvent(pointer('pointermove', 120, 1, { alt: true }))
    expect(el.value).toBeCloseTo(10.2, 6)
    window.dispatchEvent(pointer('pointerup', 120, 1, { alt: true }))
  })

  it('无 precision 时浮点尾巴自动收敛：step=0.1 拖 3 步值通道干净（0.3 而非 0.30000000000000004）', () => {
    const el = mount({
      value: '0',
      min: '0',
      max: '1',
      step: '0.1',
      'show-input': '',
    })
    const changes: number[] = []
    el.addEventListener('oas-change', (e) => changes.push((e as CustomEvent).detail.value as number))
    numInput(el).dispatchEvent(pointer('pointerdown', 100))
    window.dispatchEvent(pointer('pointermove', 112))
    expect(el.value).toBe(0.3)
    window.dispatchEvent(pointer('pointerup', 112))
    expect(changes).toEqual([0.3])
  })

  it('step="mark" 模式 scrub 值吸附最近刻度（thumb 与 value 属性同步吸附，无脏档漂移）', () => {
    const el = mount({
      value: '26',
      min: '0',
      max: '60',
      step: 'mark',
      marks: '[0,26,60]',
      'show-input': '',
    })
    numInput(el).dispatchEvent(pointer('pointerdown', 100))
    // 16 步 → 26+16=42（档位外）：吸附语义下最近档为 26（|42-26|=16 < |42-60|=18）
    window.dispatchEvent(pointer('pointermove', 164))
    expect(el.value).toBe(26)
    // value 属性与 getter 同源（表单序列化/宿主 attribute 读不得拿到档位外的脏值）
    expect(el.getAttribute('value')).toBe('26')
    window.dispatchEvent(pointer('pointerup', 164))
    expect(el.getAttribute('value')).toBe('26')
  })

  it('scrub 中读数框带 data-scrubbing，松手移除', () => {
    const el = mount({ value: '10', 'show-input': '' })
    const num = numInput(el)
    num.dispatchEvent(pointer('pointerdown', 100))
    window.dispatchEvent(pointer('pointermove', 116))
    expect(num.hasAttribute('data-scrubbing')).toBe(true)
    window.dispatchEvent(pointer('pointerup', 116))
    expect(num.hasAttribute('data-scrubbing')).toBe(false)
  })

  it('scrub="false" 关闭（读数区拖动不写值）', () => {
    const el = mount({ value: '10', 'show-input': '', scrub: 'false' })
    numInput(el).dispatchEvent(pointer('pointerdown', 100))
    window.dispatchEvent(pointer('pointermove', 120))
    window.dispatchEvent(pointer('pointerup', 120))
    expect(el.value).toBe(10)
  })

  it('min/max 夹取', () => {
    const el = mount({ value: '98', min: '0', max: '100', 'show-input': '' })
    numInput(el).dispatchEvent(pointer('pointerdown', 100))
    window.dispatchEvent(pointer('pointermove', 200))
    expect(el.value).toBe(100)
    window.dispatchEvent(pointer('pointerup', 200))
  })

  it('多把手（range）scrub 各读数框独立生效', () => {
    const el = mount({
      range: '',
      value: '[20, 80]',
      min: '0',
      max: '100',
      'show-input': '',
    })
    const minNum = el.shadowRoot!.querySelector<HTMLInputElement>('[data-role="num-min"]')!
    minNum.dispatchEvent(pointer('pointerdown', 100))
    window.dispatchEvent(pointer('pointermove', 116))
    expect((el.value as number[])[0]).toBe(24)
    window.dispatchEvent(pointer('pointerup', 116))
  })

  it('断连重连后读数 scrub 不失效（scrub 状态随断连复位，防早退守卫恒真）', () => {
    const el = mount({ value: '10', min: '0', max: '100', 'show-input': '' })
    const num = numInput(el)
    // 按下后未松手即断连（re-parent/路由摘挂）——cleanup 摘监听并复位状态
    num.dispatchEvent(pointer('pointerdown', 100))
    el.remove()
    document.body.appendChild(el)
    // 重连后同一 readout 仍可 scrub（未复位则 beginNumScrub 早退、值不变）
    num.dispatchEvent(pointer('pointerdown', 100))
    window.dispatchEvent(pointer('pointermove', 120))
    expect(el.value).toBe(15)
    window.dispatchEvent(pointer('pointerup', 120))
  })
})

describe('OASSlider 双击复位（reset-value）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function dblclickTrack(el: OASSlider): void {
    el.shadowRoot!.querySelector<HTMLElement>('[part="track-wrap"]')!.dispatchEvent(
      new MouseEvent('dblclick', { bubbles: true }),
    )
  }

  it('双击轨道复位到 reset-value，派发 oas-input + oas-change', () => {
    const el = mount({
      value: '70',
      min: '0',
      max: '100',
      'reset-value': '25',
    })
    const events: string[] = []
    el.addEventListener('oas-input', () => events.push('input'))
    el.addEventListener('oas-change', () => events.push('change'))
    dblclickTrack(el)
    expect(el.value).toBe(25)
    expect(events).toEqual(['input', 'change'])
  })

  it('未设 reset-value 回落 min', () => {
    const el = mount({ value: '70', min: '10', max: '100' })
    dblclickTrack(el)
    expect(el.value).toBe(10)
  })

  it('多把手（range）不响应双击复位（区间无单一复位语义）', () => {
    const el = mount({ range: '', value: '[20, 80]', 'reset-value': '50' })
    dblclickTrack(el)
    expect(el.value).toEqual([20, 80])
  })

  it('disabled / readonly 下双击复位被拦截', () => {
    const a = mount({ value: '70', 'reset-value': '25', disabled: '' })
    dblclickTrack(a)
    expect(a.value).toBe(70)
    const b = mount({ value: '70', 'reset-value': '25', readonly: '' })
    dblclickTrack(b)
    expect(b.value).toBe(70)
  })

  it('step="mark" 模式复位值吸附最近刻度', () => {
    const el = mount({
      value: '70',
      step: 'mark',
      marks: '{"0":"XS","30":"S","60":"M","100":"XL"}',
      'reset-value': '28',
    })
    dblclickTrack(el)
    expect(el.value).toBe(30)
  })
})

describe('OASSlider 专业属性（precision / value-width / accent-color / show-track）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('precision：无 format 通道时气泡与 aria-valuetext 按精度修约显示', () => {
    const el = mount({
      value: '0.30000000000000004',
      precision: '2',
      'show-tooltip': '',
    })
    const tip = el.shadowRoot!.querySelector<HTMLElement>('.thumb-tip')!
    expect(tip.textContent).toBe('0.3')
    expect(range(el).getAttribute('aria-valuetext')).toBe('0.3')
  })

  it('precision 不覆盖 format 模板串（format 优先）', () => {
    const el = mount({
      value: '0.30000000000000004',
      precision: '2',
      format: '${value}%',
      'show-tooltip': '',
    })
    const tip = el.shadowRoot!.querySelector<HTMLElement>('.thumb-tip')!
    expect(tip.textContent).toBe('0.30000000000000004%')
  })

  it('value-width：数字补 px 写入宿主 CSS 变量；移除属性时清除', () => {
    const el = mount({ 'value-width': '120' })
    expect(el.style.getPropertyValue('--oas-slider-value-width')).toBe('120px')
    el.removeAttribute('value-width')
    expect(el.style.getPropertyValue('--oas-slider-value-width')).toBe('')
  })

  it('value-width 接受带单位值原样透传', () => {
    const el = mount({ 'value-width': '8em' })
    expect(el.style.getPropertyValue('--oas-slider-value-width')).toBe('8em')
  })

  it('accent-color：预设语义色映射 token、任意值透传、空值清除', () => {
    const el = mount({ 'accent-color': 'success' })
    expect(el.style.getPropertyValue('--oas-slider-accent')).toBe('var(--oas-color-success)')
    el.setAttribute('accent-color', '#ff5500')
    expect(el.style.getPropertyValue('--oas-slider-accent')).toBe('#ff5500')
    el.removeAttribute('accent-color')
    expect(el.style.getPropertyValue('--oas-slider-accent')).toBe('')
  })

  it('show-track="false"：宿主镜像 data-track=false（CSS 隐藏轨道与填充）；未设置时不写 data-track（SSR 快照零漂移）', () => {
    const el = mount({ 'show-track': 'false' })
    expect(el.getAttribute('data-track')).toBe('false')
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toMatch(/:host\(\[data-track='false'\]\)\s+\.track-wrap::before/)
    el.removeAttribute('show-track')
    expect(el.hasAttribute('data-track')).toBe(false)
  })

  it('默认 show-track 开（不写 data-track，轨道可见）', () => {
    const el = mount()
    expect(el.hasAttribute('data-track')).toBe(false)
  })

  it('precision 超大值钳到 100 不抛 RangeError（toFixed 上限）', () => {
    expect(() => {
      const el = mount({ value: '1.5', precision: '101', 'show-tooltip': '' })
      const tip = el.shadowRoot!.querySelector<HTMLElement>('.thumb-tip')!
      expect(tip.textContent).toBe('1.5')
    }).not.toThrow()
  })
})

// ---- 增强批：thumb 两形态（pointer 细指针 / round 圆推子） ----

describe('OASSlider thumb 两形态（pointer / round）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('缺省 round：镜像 data-thumb-shape="round"，自定义视觉层不启用', () => {
    const el = mount({ value: '30' })
    expect(el.getAttribute('data-thumb-shape')).toBe('round')
    expect(thumbEl(el, 'value').hidden).toBe(true)
    expect(el.hasAttribute('data-custom-thumb')).toBe(false)
  })

  it('thumb="round" 显式时同缺省', () => {
    const el = mount({ thumb: 'round', value: '30' })
    expect(el.getAttribute('data-thumb-shape')).toBe('round')
    expect(thumbEl(el, 'value').hidden).toBe(true)
  })

  it('thumb="pointer"：镜像 pointer，且自定义视觉层恒启用（原生拇指隐藏）', () => {
    const el = mount({ thumb: 'pointer', value: '30' })
    expect(el.getAttribute('data-thumb-shape')).toBe('pointer')
    expect(thumbEl(el, 'value').hidden).toBe(false)
    expect(el.hasAttribute('data-custom-thumb')).toBe(true)
  })

  it('thumb 非法值回落 round', () => {
    const el = mount({ thumb: 'triangle', value: '30' })
    expect(el.getAttribute('data-thumb-shape')).toBe('round')
  })

  it('运行时切换 thumb：镜像随之更新，视觉层按形态显隐', () => {
    const el = mount({ value: '30' })
    expect(thumbEl(el, 'value').hidden).toBe(true)
    el.setAttribute('thumb', 'pointer')
    expect(el.getAttribute('data-thumb-shape')).toBe('pointer')
    expect(thumbEl(el, 'value').hidden).toBe(false)
    el.setAttribute('thumb', 'round')
    expect(el.getAttribute('data-thumb-shape')).toBe('round')
    expect(thumbEl(el, 'value').hidden).toBe(true)
  })

  it('vertical + pointer：指针形态在垂直轴定位（top）、data-vertical 保留', () => {
    const el = mount({ vertical: '', thumb: 'pointer', value: '40' })
    expect(el.getAttribute('data-thumb-shape')).toBe('pointer')
    expect(el.hasAttribute('data-vertical')).toBe(true)
    const th = thumbEl(el, 'value')
    expect(th.hidden).toBe(false)
    // happy-dom 无轨道尺寸 → 回落百分比：垂直值 40 = 距顶 60%
    expect(th.style.top).toBe('60%')
  })

  it('CSS：pointer 形态规则存在且随垂直轴互换，round 默认样式保留', () => {
    const css = readShadowStyleText(mount().shadowRoot!)
    expect(css).toContain(":host([data-thumb-shape='pointer']) .custom-thumb")
    expect(css).toContain(":host([data-thumb-shape='pointer'][data-vertical]) .custom-thumb")
    expect(css).toContain('--oas-slider-thumb-size')
  })
})

// ---- 增强批：立体声电平表（levels {left,right}） ----

describe('OASSlider 立体声电平表（levels）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function levelsOf(el: OASSlider): HTMLElement {
    return thumbEl(el, 'value').querySelector<HTMLElement>('.levels')!
  }

  function fillHeights(el: OASSlider): string[] {
    return [...levelsOf(el).querySelectorAll<HTMLElement>('.level-fill')].map((n) => n.style.height)
  }

  it('levels 提供 {left,right}：电平表常显 + 两条填充高度按归一化值', () => {
    const el = mount({ value: '50', levels: '{"left":0.8,"right":0.4}' })
    expect(levelsOf(el).hidden).toBe(false)
    expect(levelsOf(el).querySelectorAll('.level-bar')).toHaveLength(2)
    expect(fillHeights(el)).toEqual(['80%', '40%'])
    // 电平表为装饰性，不参与交互
    expect(levelsOf(el).getAttribute('aria-hidden')).toBe('true')
  })

  it('电平表存在时恒启用自定义视觉层（不需拖动/聚焦）', () => {
    const el = mount({ value: '50', levels: '{"left":0.5,"right":0.5}' })
    expect(thumbEl(el, 'value').hidden).toBe(false)
    expect(el.hasAttribute('data-custom-thumb')).toBe(true)
  })

  it('越界值夹取到 [0,1]', () => {
    const el = mount({ value: '50', levels: '{"left":2,"right":-1}' })
    expect(fillHeights(el)).toEqual(['100%', '0%'])
  })

  it('多拇指/range 不渲染电平表（levels 单值语义，避免每把手一副重复电平）', () => {
    const el = mount({
      value: '[20,60]',
      thumb: 'round',
      levels: '{"left":0.8,"right":0.4}',
    })
    const meters = el.shadowRoot!.querySelectorAll<HTMLElement>('.levels')
    expect(meters.length, 'range 每把手一副电平表').toBe(2)
    for (const m of meters) expect(m.hidden, '每个把手的电平表都隐藏').toBe(true)
  })

  it('缺省单侧时另一侧回落 0', () => {
    const el = mount({ value: '50', levels: '{"left":0.5}' })
    expect(fillHeights(el)).toEqual(['50%', '0%'])
  })

  it('无 levels / 非法 JSON：电平表隐藏', () => {
    const none = mount({ value: '50' })
    expect(levelsOf(none).hidden).toBe(true)
    const bad = mount({ value: '50', levels: '{oops' })
    expect(levelsOf(bad).hidden).toBe(true)
    const arr = mount({ value: '50', levels: '[0.1,0.2]' })
    expect(levelsOf(arr).hidden).toBe(true)
  })

  it('pointer 形态不渲染电平表（电平表仅属圆推子）', () => {
    const el = mount({
      value: '50',
      thumb: 'pointer',
      levels: '{"left":0.9,"right":0.1}',
    })
    expect(levelsOf(el).hidden).toBe(true)
  })

  it('levels property：对象赋值反射为 JSON attribute，getter 返回解析对象', () => {
    const el = mount({ value: '50' })
    el.levels = { left: 0.25, right: 0.75 }
    expect(el.getAttribute('levels')).toBe('{"left":0.25,"right":0.75}')
    expect(el.levels).toEqual({ left: 0.25, right: 0.75 })
    expect(fillHeights(el)).toEqual(['25%', '75%'])
    el.levels = null
    expect(el.hasAttribute('levels')).toBe(false)
    expect(el.levels).toBeNull()
    expect(levelsOf(el).hidden).toBe(true)
  })

  it('运行时更新 levels：填充高度实时跟随', () => {
    const el = mount({ value: '50', levels: '{"left":0.1,"right":0.2}' })
    expect(fillHeights(el)).toEqual(['10%', '20%'])
    el.setAttribute('levels', '{"left":0.9,"right":0.6}')
    expect(fillHeights(el)).toEqual(['90%', '60%'])
  })

  it('vertical 下电平表同样渲染（定位轴由 CSS 切换）', () => {
    const el = mount({
      vertical: '',
      value: '50',
      levels: '{"left":0.3,"right":0.7}',
    })
    expect(levelsOf(el).hidden).toBe(false)
    expect(el.hasAttribute('data-vertical')).toBe(true)
  })

  it('CSS：电平表容器 / 两条目 / hidden 覆盖规则存在', () => {
    const css = readShadowStyleText(mount().shadowRoot!)
    expect(css).toContain('.levels')
    expect(css).toContain('.level-bar')
    expect(css).toContain('.level-fill')
    expect(css).toMatch(/\.levels\[hidden\]\s*{\s*display:\s*none/)
    expect(css).toMatch(/:host\(\[data-vertical\]\)\s*\.levels/)
  })
})

// ---- 增强批：色轨（track = hue / saturation / luminance / gradient） ----

describe('OASSlider 色轨（track 预设渐变）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function trackImage(el: OASSlider): string {
    return el.style.getPropertyValue('--oas-slider-track-image')
  }

  it('track="hue"：写宿主渐变变量（光谱）+ data-color-track 镜像', () => {
    const el = mount({ track: 'hue', value: '40' })
    const img = trackImage(el)
    expect(img).toContain('linear-gradient(to right')
    expect(img).toContain('#ff0000')
    expect(img).toContain('#0000ff')
    expect(el.hasAttribute('data-color-track')).toBe(true)
  })

  it('track="saturation"：轨道色→推子色的 token 渐变', () => {
    const el = mount({ track: 'saturation', value: '40' })
    const img = trackImage(el)
    expect(img).toContain('var(--oas-color-border-strong)')
    expect(img).toContain('var(--oas-slider-color)')
  })

  it('track="luminance"：黑→白渐变', () => {
    const el = mount({ track: 'luminance', value: '40' })
    const img = trackImage(el)
    expect(img).toContain('#000000')
    expect(img).toContain('#ffffff')
  })

  it('track="gradient"：轨道色→推子色两段 CSS 渐变', () => {
    const el = mount({ track: 'gradient', value: '40' })
    const img = trackImage(el)
    expect(img).toContain('linear-gradient')
    expect(img).toContain('var(--oas-slider-track)')
    expect(img).toContain('var(--oas-slider-color)')
  })

  it('未设置 / 非法 track：不写渐变变量、无 data-color-track（回落纯色轨道）', () => {
    const none = mount({ value: '40' })
    expect(trackImage(none)).toBe('')
    expect(none.hasAttribute('data-color-track')).toBe(false)
    const bad = mount({ track: 'neon', value: '40' })
    expect(trackImage(bad)).toBe('')
    expect(bad.hasAttribute('data-color-track')).toBe(false)
  })

  it('方向随轴与反转感知：reverse → to left；RTL → to left', async () => {
    const rev = mount({ track: 'hue', reverse: '', value: '40' })
    expect(trackImage(rev)).toContain('to left')
    const rtl = mount({ track: 'hue', dir: 'rtl', value: '40' })
    await Promise.resolve()
    expect(trackImage(rtl)).toContain('to left')
  })

  it('垂直模式：min 在下 → to top；vertical + reverse → to bottom', () => {
    const v = mount({ track: 'hue', vertical: '', value: '40' })
    expect(trackImage(v)).toContain('to top')
    const vr = mount({ track: 'hue', vertical: '', reverse: '', value: '40' })
    expect(trackImage(vr)).toContain('to bottom')
  })

  it('运行时切换 track：变量随属性更新，移除后清理', () => {
    const el = mount({ value: '40' })
    el.setAttribute('track', 'hue')
    expect(trackImage(el)).toContain('linear-gradient')
    el.setAttribute('track', 'luminance')
    expect(trackImage(el)).toContain('#ffffff')
    el.removeAttribute('track')
    expect(trackImage(el)).toBe('')
    expect(el.hasAttribute('data-color-track')).toBe(false)
  })

  it('CSS：轨道伪元素消费渐变变量，色轨隐藏填充（show-track=false 规则仍保留）', () => {
    const css = readShadowStyleText(mount().shadowRoot!)
    expect(css).toContain('background-image: var(--oas-slider-track-image, none)')
    expect(css).toMatch(/:host\(\[data-color-track\]\)\s*\.fill\s*{\s*display:\s*none/)
    expect(css).toMatch(/:host\(\[data-track='false'\]\)\s*\.track-wrap::before/)
  })
})

// ===== 属性-方法撞名回归（observedAttributes 的 camelCase 与原型方法同名） =====
//
// 机制：宿主框架按 camelCase 做 property 桥接或用户 JS 写 `el.xxx = ...` 会在实例上
// 建自有属性遮蔽原型同名方法，组件内部 `this.xxx()` 随后抛 TypeError。
// 私有方法已改名（tooltipPosition → tooltipPositionValue）。
describe('OASSlider 属性-方法撞名回归', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('property 写入 tooltipPosition 后气泡方向同步不抛错', () => {
    const el = mount({ value: '40' })
    ;(el as unknown as Record<string, unknown>).tooltipPosition = 'bottom'
    expect(() => el.setAttribute('tooltip-position', 'left')).not.toThrow()
    expect(el.getAttribute('data-tooltip-pos')).toBe('left')
  })
})

// ===== DSD 真水合：收养 SSR 既有把手/气泡/数字框/兼容槽 + 缺省值原生复位回归 =====
//
// 根因一（水合重复创建）：hydrate() 只校验 [part="track-wrap"] 存在即接管，未把 SSR 快照里
// 的 input[part="track"] / .custom-thumb / input[part="input"] / 隐藏兼容槽收养进实例数组——
// 随后 update() 的懒创建逻辑发现 this.thumbs 等为空数组，向快照容器再追加一整套
// （水合后出现 2 个 role="slider"、2 个 .thumb-tip）。
// 根因二（缺省值中点复位）：update() 对无 value 属性的单把手执行 r.value = ''，真实浏览器
// 对 input[type=range] 赋空串按 (min+max)/2 复位（0..100 → 50），与 SSR/happy-dom（保持 ''
// → 气泡算 0）不一致。
//
// 快照用「先渲染参照实例再取其 shadow.innerHTML」构造（与 feedback 批次同构），保证与组件
// 渲染路径严格一致；升级后断言收养同一性（引用相等）而非仅数量。
describe('OASSlider DSD 真水合（收养 SSR 节点）与缺省值', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  interface HydrateFixture {
    name: string
    attrs: Record<string, string>
    thumbs: number
    inputs: number
    seps: number
    /** 键盘 Shift+ArrowRight 后首个把手的期望值（无反转形态组件大步接管，跨引擎确定） */
    afterBigStep: number
    /** 期望的 oas-change detail.value（单值 number / 多值数组） */
    changeDetail: number | number[]
  }

  const FIXTURES: HydrateFixture[] = [
    { name: '无属性', attrs: {}, thumbs: 1, inputs: 1, seps: 0, afterBigStep: 10, changeDetail: 10 },
    { name: 'value=30', attrs: { value: '30' }, thumbs: 1, inputs: 1, seps: 0, afterBigStep: 40, changeDetail: 40 },
    {
      name: 'range [20,80]',
      attrs: { range: '', value: '[20,80]' },
      thumbs: 2,
      inputs: 2,
      seps: 1,
      afterBigStep: 30,
      changeDetail: [30, 80],
    },
    {
      name: 'value=[10,20,30] show-input',
      attrs: { value: '[10,20,30]', 'show-input': '' },
      thumbs: 3,
      inputs: 3,
      seps: 2,
      afterBigStep: 20,
      changeDetail: [20, 20, 30],
    },
  ]

  /** 渲染一个参照实例并返回其 shadow 快照（SSR DSD 场景等价物：__OAS_SSR__ 下保留 <style>） */
  function captureSnapshot(attrs: Record<string, string>): string {
    const w = window as Window & { __OAS_SSR__?: boolean }
    const prev = w.__OAS_SSR__
    w.__OAS_SSR__ = true
    try {
      const el = new OASSlider()
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
      document.body.appendChild(el)
      const html = el.shadowRoot!.innerHTML
      el.remove()
      return html
    } finally {
      if (prev === undefined) delete w.__OAS_SSR__
      else w.__OAS_SSR__ = prev
    }
  }

  /** 注入快照 + 指纹后升级（模拟浏览器 DSD upgrade），并记录升级前快照节点引用 */
  function upgradeFromSnapshot(
    attrs: Record<string, string>,
    shadowHtml: string,
  ): {
    el: OASSlider
    thumbRefs: HTMLInputElement[]
    overlayRefs: HTMLElement[]
    numInputRefs: HTMLInputElement[]
    legacyRangeRef: HTMLInputElement | null
    legacyNumRef: HTMLInputElement | null
  } {
    const el = new OASSlider()
    const tag = el.tagName.toLowerCase()
    el.shadowRoot!.innerHTML = `<meta data-oas-ssr="${tag}" data-oas-ssr-v="${SSR_SNAPSHOT_VERSION}">${shadowHtml}`
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    const thumbRefs = [...el.shadowRoot!.querySelectorAll<HTMLInputElement>('input[part="track"]')]
    const overlayRefs = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.custom-thumb')]
    const numInputRefs = [...el.shadowRoot!.querySelectorAll<HTMLInputElement>('input[part="input"]')]
    const legacyRangeRef = el.shadowRoot!.querySelector<HTMLInputElement>(
      'input[data-role="range"][aria-hidden="true"]:not([part="track"])',
    )
    const legacyNumRef = el.shadowRoot!.querySelector<HTMLInputElement>(
      'input[data-role="num"][aria-hidden="true"]:not([part="input"])',
    )
    document.body.appendChild(el)
    return { el, thumbRefs, overlayRefs, numInputRefs, legacyRangeRef, legacyNumRef }
  }

  for (const f of FIXTURES) {
    it(`真水合收养不重建：${f.name}——把手/气泡/数字框数量不翻倍且与快照节点引用同一`, () => {
      const snap = captureSnapshot(f.attrs)
      expect(snap.includes('part="track"'), 'SSR 快照应含水合收养目标（否则夹具失效）').toBe(true)
      const before = upgradeFromSnapshot(f.attrs, snap)
      const root = before.el.shadowRoot!

      // 数量不翻倍：水合 + 首次 update 后与快照一致
      const thumbs = [...root.querySelectorAll<HTMLInputElement>('input[part="track"]')]
      const overlays = [...root.querySelectorAll<HTMLElement>('.custom-thumb')]
      const numInputs = [...root.querySelectorAll<HTMLInputElement>('input[part="input"]')]
      expect(thumbs, 'role=slider 把手数与 SSR 快照一致').toHaveLength(f.thumbs)
      expect(overlays, '.custom-thumb 数与 SSR 快照一致').toHaveLength(f.thumbs)
      expect(numInputs, 'input[part="input"] 数与 SSR 快照一致').toHaveLength(f.inputs)
      expect([...root.querySelectorAll('.input-sep')], '分隔符数与 SSR 快照一致').toHaveLength(f.seps)

      // 收养同一性：升级后节点与升级前快照引用相等（真水合接管，未重建）
      thumbs.forEach((r, i) => expect(r, `把手 ${i} 引用同一`).toBe(before.thumbRefs[i]))
      overlays.forEach((r, i) => expect(r, `气泡 ${i} 引用同一`).toBe(before.overlayRefs[i]))
      numInputs.forEach((r, i) => expect(r, `数字框 ${i} 引用同一`).toBe(before.numInputRefs[i]))

      // 隐藏兼容槽恰 1 份且为快照原节点（ensureLegacySlots 不再建第二套）
      expect(
        root.querySelectorAll('input[data-role="range"][aria-hidden="true"]:not([part="track"])'),
        'range 兼容槽恰 1 份',
      ).toHaveLength(1)
      expect(
        root.querySelectorAll('input[data-role="num"][aria-hidden="true"]:not([part="input"])'),
        'num 兼容槽恰 1 份',
      ).toHaveLength(1)
      const legacyRange = root.querySelector<HTMLInputElement>(
        'input[data-role="range"][aria-hidden="true"]:not([part="track"])',
      )
      const legacyNum = root.querySelector<HTMLInputElement>(
        'input[data-role="num"][aria-hidden="true"]:not([part="input"])',
      )
      expect(legacyRange).toBe(before.legacyRangeRef)
      expect(legacyNum).toBe(before.legacyNumRef)

      // 收养后的把手响应键盘：Shift+ArrowRight 组件大步接管（跨引擎确定），aria/事件/数字框联动
      const inputEvents: unknown[] = []
      const changeEvents: Array<{ value: number | number[] }> = []
      before.el.addEventListener('oas-input', (e) => inputEvents.push((e as CustomEvent).detail))
      before.el.addEventListener('oas-change', (e) =>
        changeEvents.push((e as CustomEvent<{ value: number | number[] }>).detail),
      )
      thumbs[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true }))
      expect(thumbs[0]!.getAttribute('aria-valuenow')).toBe(String(f.afterBigStep))
      expect(changeEvents.map((d) => d.value)).toEqual([f.changeDetail])
      // applyKeyboardValue 每次按键派发恰好一次 input + 一次 change（完整确认语义）
      expect(inputEvents).toHaveLength(1)
      // show-input 场景：收养后的数字框联动更新
      if (f.attrs['show-input'] !== undefined) {
        expect(numInputs[0]!.value).toBe(String(f.afterBigStep))
      }
    })
  }

  it('无属性水合：缺省值取 0（aria-valuenow/气泡与 SSR 快照一致，不走浏览器中点复位）', () => {
    const snap = captureSnapshot({})
    const { el } = upgradeFromSnapshot({}, snap)
    const r = el.shadowRoot!.querySelector<HTMLInputElement>('input[part="track"]')!
    expect(r.value).toBe('0')
    expect(r.getAttribute('aria-valuenow')).toBe('0')
    expect(el.shadowRoot!.querySelector<HTMLElement>('.thumb-tip')!.textContent).toBe('0')
    expect(el.value).toBe(0)
  })

  it('reverse 单把手收养后：ArrowLeft 沿视觉方向增值（收养的 keydown 监听生效）', () => {
    const attrs = { value: '30', reverse: '' }
    const snap = captureSnapshot(attrs)
    const { el } = upgradeFromSnapshot(attrs, snap)
    const r = el.shadowRoot!.querySelector<HTMLInputElement>('input[part="track"]')!
    r.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))
    expect(r.value).toBe('31')
    expect(r.getAttribute('aria-valuenow')).toBe('31')
  })

  it('快照缺关键结构（无 thumb-overlays）时回退 render() 全量重建，功能正常', () => {
    const el = new OASSlider()
    el.shadowRoot!.innerHTML =
      `<meta data-oas-ssr="oas-slider" data-oas-ssr-v="${SSR_SNAPSHOT_VERSION}">` +
      '<div class="wrap" part="wrap"><div class="track-wrap" part="track-wrap"><div class="track-inputs" part="track-inputs"></div></div></div>'
    document.body.appendChild(el)
    // 缺 thumb-overlays / inputs 容器 → hydrate 返回 false → render 重建（指纹被消费）
    expect(el.shadowRoot!.querySelector('meta[data-oas-ssr]')).toBeNull()
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="thumb-overlays"]')?.className).toBe('thumb-overlays')
    expect(el.shadowRoot!.querySelectorAll('input[part="track"]').length).toBe(1)
    expect(el.shadowRoot!.querySelector<HTMLInputElement>('input[part="track"]')!.value).toBe('0')
  })

  it('缺省 value（CSR）：单把手取 0，aria-valuenow 与气泡一致（不触发浏览器中点复位语义）', () => {
    const el = mount()
    const r = el.shadowRoot!.querySelector<HTMLInputElement>('input[part="track"]')!
    expect(r.value).toBe('0')
    expect(r.getAttribute('aria-valuenow')).toBe('0')
    expect(el.shadowRoot!.querySelector<HTMLElement>('.thumb-tip')!.textContent).toBe('0')
  })

  it('缺省 value + min=10：缺省夹取到 min（不落原生 (min+max)/2 = 55）', () => {
    const el = mount({ min: '10' })
    const r = el.shadowRoot!.querySelector<HTMLInputElement>('input[part="track"]')!
    expect(r.value).toBe('10')
    expect(r.getAttribute('aria-valuenow')).toBe('10')
  })
})

// ---------------------------------------------------------------------------
// 原生表单集成（T77）：OASSlider 接入 OASFormElement——FormData 按模式收集
// （单把手 name=值字符串；range 双把手 name-start/name-end；多把手同名多条），
// required 走原生校验链，form.reset 恢复基线不派发事件。
// ---------------------------------------------------------------------------

describe('OASSlider 原生表单集成', () => {
  const fakeInternals = (el: OASSlider) => {
    const fake = { setFormValue: vi.fn(), setValidity: vi.fn(), labels: null, form: null }
    ;(el as unknown as { internals_: unknown }).internals_ = fake
    return fake
  }

  /** 以受控 value 触发一次 update（attributeChangedCallback → update → syncFormValue） */
  const resync = (el: OASSlider, value: string) => {
    el.setAttribute('value', value)
  }

  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('单把手：getFormValue 返回当前值字符串（未渲染返回 null）', () => {
    const el = mount({ name: 'volume', value: '40' })
    expect((el as unknown as { getFormValue(): string | FormData | null }).getFormValue()).toBe('40')
    const bare = new (el.constructor as typeof OASSlider)()
    expect(
      (bare as unknown as { getFormValue(): string | FormData | null }).getFormValue(),
      '未渲染（无把手）返回 null',
    ).toBeNull()
  })

  it('初始化与受控写入经 syncFormValue 同步（fakeInternals 断言）', () => {
    const el = mount({ name: 'volume', value: '40' })
    const fake = fakeInternals(el)
    resync(el, '55')
    expect(fake.setFormValue).toHaveBeenLastCalledWith('55')
  })

  it('用户拖动把手置脏并同步 FormData（setFormValue 收新值）', () => {
    const el = mount({ name: 'volume', value: '40' })
    const fake = fakeInternals(el)
    const thumb = byRole(el, 'range')
    thumb.value = '60'
    thumb.dispatchEvent(new Event('input', { bubbles: true }))
    expect(fake.setFormValue).toHaveBeenLastCalledWith('60')
    expect((el as unknown as { valueDirty: boolean }).valueDirty, '用户交互置脏').toBe(true)
  })

  it('range 双把手：FormData 含 name-start / name-end 两条 entry（PRD 范围惯例）', () => {
    const el = mount({ name: 'r', range: '', value: '[20,80]' })
    const fake = fakeInternals(el)
    resync(el, '[20,80]')
    const last = fake.setFormValue.mock.calls.at(-1)?.[0] as FormData
    expect(last, 'range 模式提交 FormData').toBeInstanceOf(FormData)
    expect([...last.entries()]).toEqual([
      ['r-start', '20'],
      ['r-end', '80'],
    ])
  })

  it('多把手（>2）：FormData 同名多条 entry', () => {
    const el = mount({ name: 'n', value: '[10,50,90]' })
    const fake = fakeInternals(el)
    resync(el, '[10,50,90]')
    const last = fake.setFormValue.mock.calls.at(-1)?.[0] as FormData
    expect(last).toBeInstanceOf(FormData)
    expect([...last.entries()]).toEqual([
      ['n', '10'],
      ['n', '50'],
      ['n', '90'],
    ])
  })

  it('required：有效值不触发 valueMissing（校验链同步走 setValidity({})）', () => {
    const el = mount({ name: 'volume', value: '40', required: '' })
    const fake = fakeInternals(el)
    resync(el, '40')
    expect(fake.setValidity).toHaveBeenLastCalledWith({})
  })

  it('formResetCallback：恢复 value 基线、刷新把手、不派发 input/change', () => {
    const el = mount({ name: 'volume', value: '40' })
    const events: string[] = []
    el.addEventListener('oas-input', () => events.push('input'))
    el.addEventListener('oas-change', () => events.push('change'))
    // 用户拖动置脏（自身派发 oas-input）
    const thumb = byRole(el, 'range')
    thumb.value = '70'
    thumb.dispatchEvent(new Event('input', { bubbles: true }))
    expect(el.getAttribute('value')).toBe('70')
    const eventsBeforeReset = events.length
    // reset：恢复基线
    ;(el as unknown as { formResetCallback(): void }).formResetCallback()
    expect(el.getAttribute('value'), 'reset 恢复 value 基线').toBe('40')
    expect(byRole(el, 'range').value, '内部把手刷新').toBe('40')
    expect(events.length, 'reset 不派发 input/change').toBe(eventsBeforeReset)
    expect((el as unknown as { valueDirty: boolean }).valueDirty, 'reset 清脏').toBe(false)
  })

  it('observedAttributes 观察 name/required 且不冗余观察 form（对齐 FACE 先例）', () => {
    expect(OASSlider.observedAttributes).toContain('name')
    expect(OASSlider.observedAttributes).toContain('required')
    expect(OASSlider.observedAttributes).not.toContain('form')
  })

  it('innerControl 返回首个把手 input（label 点击聚焦）', () => {
    const el = mount({ name: 'volume', value: '40' })
    expect((el as unknown as { innerControl: HTMLElement | null }).innerControl).toBe(byRole(el, 'range'))
  })
})
