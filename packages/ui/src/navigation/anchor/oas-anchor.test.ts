import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { OASAnchor, OASAnchorTarget } from './index.js'

import { readShadowStyleText } from '@oas-ui/core/styles'
const ITEMS = JSON.stringify([
  { href: '#section1', title: '第一节' },
  { href: '#section2', title: '第二节' },
  { href: '#section3', title: '第三节' },
])

const NESTED_ITEMS = JSON.stringify([
  {
    href: '#section1',
    title: '第一章',
    children: [
      { href: '#section1-1', title: '1.1 小节' },
      {
        href: '#section1-2',
        title: '1.2 小节',
        children: [{ href: '#section1-2-1', title: '1.2.1 小节' }],
      },
    ],
  },
  { href: '#section2', title: '第二章' },
])

interface RectLike {
  top: number
  bottom: number
  height: number
  left: number
  right: number
  width: number
  x: number
  y: number
}

function rect(top: number, height = 240): RectLike {
  return { top, bottom: top + height, height, left: 0, right: 200, width: 200, x: 0, y: top }
}

function linksOf(el: OASAnchor): HTMLElement[] {
  return Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('[part="link"]'))
}

function activeLink(el: OASAnchor): string | null {
  const link = linksOf(el).find((l) => l.getAttribute('aria-current') === 'true')
  return link ? (link.getAttribute('href') ?? null) : null
}

function mount(attrs: Record<string, string> = {}): OASAnchor {
  const el = new OASAnchor()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  if (!('items' in attrs)) el.setAttribute('items', ITEMS)
  document.body.appendChild(el)
  return el
}

/** 一次性跑完的 rAF：入参时刻必然 > performance.now()，单帧推进到终点 */
function stubRafInstant(): void {
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback): number => {
    cb(performance.now() + 100_000)
    return 1
  })
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
}

/** 按 stepMs 逐帧推进 rAF（验证多帧插值滚动） */
function stubRafFrames(stepMs: number): void {
  let base = 0
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback): number => {
    base += stepMs
    cb(performance.now() + base)
    return base
  })
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
}

function spyScrollTo(): ReturnType<typeof vi.spyOn> {
  return vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
}

/** 滚动/尺寸计算经 rAF 节流：默认 rAF stub 不执行回调，手动执行最新注册帧（模拟一帧） */
function flushRaf(): void {
  const raf = requestAnimationFrame as unknown as { mock: { calls: Array<[FrameRequestCallback]> } }
  const cb = raf.mock.calls.at(-1)?.[0]
  if (cb) cb(performance.now() + 100_000)
}

interface RafQueue {
  pending: () => number
  cancelled: number[]
  flush: (advance?: number) => void
}

/** 可控多帧 rAF 队列（可取消）：每次 flush 推进时钟并执行本帧回调，新排帧留到下一帧 */
function stubRafQueue(): RafQueue {
  let id = 0
  let now = performance.now()
  let live = new Map<number, FrameRequestCallback>()
  const cancelled: number[] = []
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback): number => {
    const rid = ++id
    live.set(rid, cb)
    return rid
  })
  vi.stubGlobal('cancelAnimationFrame', (cid: number): void => {
    cancelled.push(cid)
    live.delete(cid)
  })
  return {
    pending: () => live.size,
    cancelled,
    flush: (advance = 16): void => {
      now += advance
      const frame = live
      live = new Map()
      for (const [rid, cb] of frame) {
        if (cancelled.includes(rid)) continue
        cb(now)
      }
    },
  }
}

/** 视口滚动测试地景：scrollY 可读写 + 章节 rect 随 scrollY 相对视口偏移 */
function scrollFixture(
  tops: number[],
  height = 240,
): {
  getY: () => number
  setY: (v: number) => void
  restore: () => void
} {
  let y = 0
  const orig = Object.getOwnPropertyDescriptor(window, 'scrollY')
  Object.defineProperty(window, 'scrollY', { configurable: true, get: () => y })
  tops.forEach((top, i) => {
    const d = document.createElement('div')
    d.id = `section${i + 1}`
    document.body.appendChild(d)
    d.getBoundingClientRect = () => rect(top - y, height) as DOMRect
  })
  return {
    getY: () => y,
    setY: (v) => {
      y = v
    },
    restore: () => {
      if (orig) Object.defineProperty(window, 'scrollY', orig)
      else delete (window as unknown as Record<string, unknown>).scrollY
    },
  }
}

/** window.scrollTo 模拟：写入模拟 scrollY 并派发真实 scroll 事件（模拟浏览器滚动联动） */
function spyScrollToScrolling(setY: (v: number) => void): ReturnType<typeof vi.spyOn> {
  const spy = vi.spyOn(window, 'scrollTo')
  spy.mockImplementation(((arg?: ScrollToOptions | number, y?: number): void => {
    const top = typeof arg === 'number' ? (y ?? 0) : Number(arg?.top ?? 0)
    setY(top)
    window.dispatchEvent(new Event('scroll'))
  }) as never)
  return spy
}

function stubHistory(): {
  push: ReturnType<typeof vi.spyOn>
  replace: ReturnType<typeof vi.spyOn>
} {
  const push = vi.spyOn(window.history, 'pushState').mockImplementation(() => {})
  const replace = vi.spyOn(window.history, 'replaceState').mockImplementation(() => {})
  return { push, replace }
}

describe('OASAnchor', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn(() => 0),
    )
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    document.body.innerHTML = ''
  })

  it('渲染锚点链接列表，nav+aria-label', () => {
    const el = mount()
    const nav = el.shadowRoot!.querySelector('nav')!
    expect(nav.getAttribute('aria-label')).toBe('锚点导航')
    expect(linksOf(el).length).toBe(3)

    const labeled = mount({ 'aria-label': '文章目录' })
    expect(labeled.shadowRoot!.querySelector('nav')!.getAttribute('aria-label')).toBe('文章目录')
  })

  it('点击链接派发 oas-change（含新旧值）并标记当前项', () => {
    const el = mount()
    const details: Array<{ href: string; prevHref: string }> = []
    el.addEventListener('oas-change', (e: Event) =>
      details.push((e as CustomEvent).detail as { href: string; prevHref: string }),
    )
    stubRafInstant()
    spyScrollTo()
    stubHistory()
    ;(el.shadowRoot!.querySelector('[part="link"]') as HTMLElement).click()
    expect(details).toEqual([{ href: '#section1', prevHref: '' }])
    expect(activeLink(el)).toBe('#section1')
  })

  it('active 属性标记当前项', () => {
    const el = mount({ active: '#section2' })
    const links = linksOf(el)
    expect(links[1]!.getAttribute('aria-current')).toBe('true')
    expect(links[0]!.getAttribute('aria-current')).toBe('false')
  })

  it('清除 active 恢复无高亮态', () => {
    const el = mount({ active: '#section2' })
    el.removeAttribute('active')
    expect(activeLink(el)).toBeNull()
  })

  describe('scroll-container 滚动容器', () => {
    function scenario(attrs: Record<string, string> = {}) {
      const container = document.createElement('div')
      container.id = 'scenario-sc'
      container.style.height = '240px'
      container.style.overflow = 'auto'
      const sections = ['section1', 'section2', 'section3'].map((id) => {
        const d = document.createElement('div')
        d.id = id
        container.appendChild(d)
        return d
      })
      const el = new OASAnchor()
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
      if (!('items' in attrs)) el.setAttribute('items', ITEMS)
      document.body.appendChild(container)
      document.body.appendChild(el)
      return { el, container, sections }
    }

    function setRects(sc: ReturnType<typeof scenario>, tops: number[], containerTop = 100, height = 240): void {
      sc.container.getBoundingClientRect = () => rect(containerTop, height) as DOMRect
      sc.sections.forEach((s, i) => (s.getBoundingClientRect = () => rect(tops[i] ?? 0) as DOMRect))
    }

    function scroll(sc: ReturnType<typeof scenario>): void {
      sc.container.dispatchEvent(new Event('scroll'))
      flushRaf()
    }

    it('选择器指定滚动容器：滚动切换高亮并派发 oas-change（含新旧值）', () => {
      const sc = scenario({ 'scroll-container': '#scenario-sc' })
      const details: Array<{ href: string; prevHref: string }> = []
      sc.el.addEventListener('oas-change', (e: Event) =>
        details.push((e as CustomEvent).detail as { href: string; prevHref: string }),
      )
      // 初始：s1 在检测线上方 → 高亮 s1
      setRects(sc, [100, 400, 700])
      scroll(sc)
      expect(activeLink(sc.el)).toBe('#section1')
      expect(details).toEqual([{ href: '#section1', prevHref: '' }])
      // 滚动容器：s1 滚出、s2 顶到检测线 → 高亮切到 s2，事件带新旧值
      setRects(sc, [-200, 100, 400])
      scroll(sc)
      expect(activeLink(sc.el)).toBe('#section2')
      expect(details).toEqual([
        { href: '#section1', prevHref: '' },
        { href: '#section2', prevHref: '#section1' },
      ])
    })

    it('滚动到同一项不重复派发事件', () => {
      const sc = scenario({ 'scroll-container': '#scenario-sc' })
      let fired = 0
      sc.el.addEventListener('oas-change', () => fired++)
      setRects(sc, [100, 400, 700])
      scroll(sc)
      setRects(sc, [80, 380, 680])
      scroll(sc)
      expect(fired).toBe(1)
    })

    it('scroll-container 支持元素 id（无 # 前缀）', () => {
      const sc = scenario({ 'scroll-container': 'scenario-sc' })
      setRects(sc, [-200, 100, 400])
      scroll(sc)
      expect(activeLink(sc.el)).toBe('#section2')
    })

    it('scroll-container 支持元素引用 property（scrollContainer）', () => {
      const sc = scenario()
      sc.el.scrollContainer = sc.container
      setRects(sc, [-200, 100, 400])
      scroll(sc)
      expect(activeLink(sc.el)).toBe('#section2')
    })

    it('未指定滚动容器时按视口监听（window scroll）', () => {
      const el = mount()
      const sections = ['section1', 'section2', 'section3'].map((id) => {
        const d = document.createElement('div')
        d.id = id
        document.body.appendChild(d)
        return d
      })
      sections.forEach((s, i) => {
        const tops = [0, 300, 600]
        s.getBoundingClientRect = () => rect(tops[i]!) as DOMRect
      })
      window.dispatchEvent(new Event('scroll'))
      flushRaf()
      expect(activeLink(el)).toBe('#section1')
      // 继续滚动：s1 滚出视口、s2 到达检测线
      sections.forEach((s, i) => {
        const tops = [-200, -50, 250]
        s.getBoundingClientRect = () => rect(tops[i]!) as DOMRect
      })
      window.dispatchEvent(new Event('scroll'))
      flushRaf()
      expect(activeLink(el)).toBe('#section2')
    })

    it('目标不存在时滚动不崩、保持受控高亮', () => {
      const el = mount({ 'scroll-container': '#missing-container', active: '#section3' })
      expect(activeLink(el)).toBe('#section3')
      window.dispatchEvent(new Event('scroll'))
      expect(activeLink(el)).toBe('#section3')
    })
  })

  describe('点击落点（target-offset / block / duration / animation）', () => {
    function viewportSection(top = 400): HTMLElement {
      const d = document.createElement('div')
      d.id = 'section1'
      document.body.appendChild(d)
      d.getBoundingClientRect = () => rect(top) as DOMRect
      return d
    }

    it('target-offset 点击定位落点偏移（viewport）', () => {
      const el = mount({ 'target-offset': '80' })
      viewportSection(400)
      const spy = spyScrollTo()
      stubRafInstant()
      stubHistory()
      ;(el.shadowRoot!.querySelector('[part="link"]') as HTMLElement).click()
      expect(spy).toHaveBeenCalledWith({ top: 320, left: 0, behavior: 'instant' })
    })

    it('target-offset 未设置时回退 offset 作为落点偏移', () => {
      const el = mount({ offset: '80' })
      viewportSection(400)
      const spy = spyScrollTo()
      stubRafInstant()
      stubHistory()
      ;(el.shadowRoot!.querySelector('[part="link"]') as HTMLElement).click()
      expect(spy).toHaveBeenCalledWith({ top: 320, left: 0, behavior: 'instant' })
    })

    it('item 级 targetOffset 覆盖全局 target-offset', () => {
      const el = mount({
        items: JSON.stringify([{ href: '#section1', title: '第一节', targetOffset: 40 }]),
        'target-offset': '120',
      })
      viewportSection(400)
      const spy = spyScrollTo()
      stubRafInstant()
      stubHistory()
      ;(el.shadowRoot!.querySelector('[part="link"]') as HTMLElement).click()
      expect(spy).toHaveBeenCalledWith({ top: 360, left: 0, behavior: 'instant' })
    })

    it('scroll-container 容器内点击按容器滚动（target-offset 生效）', () => {
      const container = document.createElement('div')
      container.id = 'scenario-sc'
      container.style.overflow = 'auto'
      const s1 = document.createElement('div')
      s1.id = 'section1'
      container.appendChild(s1)
      const el = new OASAnchor()
      el.setAttribute('items', ITEMS)
      el.setAttribute('scroll-container', '#scenario-sc')
      el.setAttribute('target-offset', '80')
      document.body.append(container, el)
      // 目标在当前滚动位置：s1 内容顶 = 300（scrollTop 0 时距容器顶 300）
      container.getBoundingClientRect = () => rect(100) as DOMRect
      s1.getBoundingClientRect = () => rect(400) as DOMRect
      stubRafInstant()
      stubHistory()
      ;(el.shadowRoot!.querySelector('[part="link"]') as HTMLElement).click()
      expect(container.scrollTop).toBe(220)
    })

    it('block=center 居中标定落点', () => {
      const el = mount({ 'target-offset': '0', block: 'center' })
      viewportSection(400)
      Object.defineProperty(window, 'innerHeight', { value: 600, configurable: true })
      Object.defineProperty(window, 'scrollY', { value: 0, configurable: true })
      const spy = spyScrollTo()
      stubRafInstant()
      stubHistory()
      ;(el.shadowRoot!.querySelector('[part="link"]') as HTMLElement).click()
      expect(spy).toHaveBeenCalledWith({ top: 220, left: 0, behavior: 'instant' }) // 400 - (600-240)/2
    })

    it('block=end 底对齐标定落点', () => {
      const el = mount({ 'target-offset': '0', block: 'end' })
      viewportSection(400)
      Object.defineProperty(window, 'innerHeight', { value: 600, configurable: true })
      Object.defineProperty(window, 'scrollY', { value: 0, configurable: true })
      const spy = spyScrollTo()
      stubRafInstant()
      stubHistory()
      ;(el.shadowRoot!.querySelector('[part="link"]') as HTMLElement).click()
      expect(spy).toHaveBeenCalledWith({ top: 40, left: 0, behavior: 'instant' }) // 400 - 600 + 240
    })

    it('duration 控制滚动时长（多帧插值滚动）', () => {
      const el = mount({ 'target-offset': '80', duration: '300' })
      viewportSection(400)
      const spy = spyScrollTo()
      stubRafFrames(16)
      stubHistory()
      ;(el.shadowRoot!.querySelector('[part="link"]') as HTMLElement).click()
      expect(spy.mock.calls.length).toBeGreaterThan(3)
      expect(spy).toHaveBeenLastCalledWith({ top: 320, left: 0, behavior: 'instant' })
    })

    it('duration=0 立即滚动（单次定位）', () => {
      const el = mount({ 'target-offset': '80', duration: '0' })
      viewportSection(400)
      const spy = spyScrollTo()
      stubHistory()
      ;(el.shadowRoot!.querySelector('[part="link"]') as HTMLElement).click()
      expect(spy).toHaveBeenCalledTimes(1)
      expect(spy).toHaveBeenCalledWith({ top: 320, left: 0, behavior: 'instant' })
    })

    it('animation=false 关闭平滑滚动（立即滚动）', () => {
      const el = mount({ 'target-offset': '80', animation: 'false' })
      viewportSection(400)
      const spy = spyScrollTo()
      stubHistory()
      ;(el.shadowRoot!.querySelector('[part="link"]') as HTMLElement).click()
      expect(spy).toHaveBeenCalledTimes(1)
      expect(spy).toHaveBeenCalledWith({ top: 320, left: 0, behavior: 'instant' })
    })
  })

  describe('嵌套层级 children', () => {
    function nestedSections(): Map<string, HTMLElement> {
      const ids = ['section1', 'section1-1', 'section1-2', 'section1-2-1', 'section2']
      const map = new Map<string, HTMLElement>()
      for (const id of ids) {
        const d = document.createElement('div')
        d.id = id
        document.body.appendChild(d)
        map.set(id, d)
      }
      return map
    }

    it('嵌套 items 渲染多级链接（层级缩进）', () => {
      const el = mount({ items: NESTED_ITEMS })
      const links = linksOf(el)
      expect(links.length).toBe(5)
      const list = el.shadowRoot!.querySelector('.list')!
      const firstLi = list.children[0] as HTMLElement
      expect(firstLi.dataset.level).toBe('1')
      const sub = firstLi.querySelector<HTMLElement>('ul.anchor-children')!
      expect(sub.children.length).toBe(2)
      const l11 = sub.children[0] as HTMLElement
      expect(l11.dataset.level).toBe('2')
      const l12 = sub.children[1] as HTMLElement
      const subsub = l12.querySelector<HTMLElement>('ul.anchor-children')!
      expect(subsub.children.length).toBe(1)
      expect((subsub.children[0] as HTMLElement).dataset.level).toBe('3')
      // 文本顺序深度优先
      expect(links.map((l) => l.textContent)).toEqual(['第一章', '1.1 小节', '1.2 小节', '1.2.1 小节', '第二章'])
    })

    it('嵌套子项参与滚动高亮与事件', () => {
      const el = mount({ items: NESTED_ITEMS })
      const container = document.createElement('div')
      container.id = 'nested-sc'
      container.style.overflow = 'auto'
      const targets = nestedSections()
      const map = new Map<HTMLElement, RectLike>()
      map.set(targets.get('section1')!, rect(100))
      map.set(targets.get('section1-1')!, rect(240))
      map.set(targets.get('section1-2')!, rect(340))
      map.set(targets.get('section1-2-1')!, rect(430))
      map.set(targets.get('section2')!, rect(700))
      for (const [el2, r] of map) el2.getBoundingClientRect = () => r as DOMRect
      container.getBoundingClientRect = () => rect(100) as DOMRect
      document.body.appendChild(container)
      el.setAttribute('scroll-container', '#nested-sc')
      const details: string[] = []
      el.addEventListener('oas-change', (e: Event) => details.push((e as CustomEvent).detail.href as string))
      const fire = (): void => {
        container.dispatchEvent(new Event('scroll'))
        flushRaf()
      }
      // 滚到 1.2.1 小节：其 top 越过检测线（line=105），前面各项也越过
      for (const [el2, r] of map) {
        if (el2 === targets.get('section2')) continue
        el2.getBoundingClientRect = () => ({ ...r, top: r.top - 400 }) as DOMRect
      }
      fire()
      expect(activeLink(el)).toBe('#section1-2-1')
      expect(
        linksOf(el)
          .find((l) => l.getAttribute('href') === '#section1-2-1')
          ?.getAttribute('aria-current'),
      ).toBe('true')
      expect(details.at(-1)).toBe('#section1-2-1')
    })
  })

  describe('direction 横向模式', () => {
    it('direction=horizontal 渲染横向布局 class', () => {
      const el = mount({ direction: 'horizontal' })
      expect(el.shadowRoot!.querySelector('nav')!.classList.contains('horizontal')).toBe(true)
    })
  })

  describe('affix 吸附', () => {
    it('affix 属性启用吸顶（sticky + affix-offset）', () => {
      const el = mount({ affix: '', 'affix-offset': '60' })
      expect(el.style.position).toBe('sticky')
      expect(el.style.top).toBe('60px')
    })

    it('移除 affix 恢复默认定位', () => {
      const el = mount({ affix: '' })
      el.removeAttribute('affix')
      expect(el.style.position).toBe('')
      expect(el.style.top).toBe('')
    })
  })

  describe('轨道 + 移动墨水条', () => {
    it('墨水条随当前项移动（top/height 定位）', () => {
      const el = mount({ active: '#section2' })
      const link = linksOf(el)[1]!
      Object.defineProperty(link, 'offsetTop', { value: 40, configurable: true })
      Object.defineProperty(link, 'offsetHeight', { value: 28, configurable: true })
      el.setAttribute('active', '#section2')
      const ink = el.shadowRoot!.querySelector<HTMLElement>('.ink')!
      expect(ink.style.display).not.toBe('none')
      expect(ink.style.top).toBe('40px')
      expect(ink.style.height).toBe('28px')
    })

    it('无 active 时墨水条隐藏', () => {
      const el = mount()
      const ink = el.shadowRoot!.querySelector<HTMLElement>('.ink')!
      expect(ink.style.display).toBe('none')
    })

    it('lineless/block 变体隐藏墨水条', () => {
      for (const variant of ['lineless', 'block']) {
        const el = mount({ variant, active: '#section1' })
        const ink = el.shadowRoot!.querySelector<HTMLElement>('.ink')!
        expect(ink.style.display).toBe('none')
      }
    })
  })

  describe('bounds 触发边界', () => {
    it('bounds 调整触发边界', () => {
      const sc = { el: null as unknown as OASAnchor }
      const container = document.createElement('div')
      container.id = 'scenario-sc'
      container.style.overflow = 'auto'
      const sections = ['section1', 'section2', 'section3'].map((id) => {
        const d = document.createElement('div')
        d.id = id
        container.appendChild(d)
        return d
      })
      const el = new OASAnchor()
      el.setAttribute('items', ITEMS)
      document.body.append(container, el)
      sc.el = el
      // s2 顶在 110（距容器顶 10px，恰在默认 bounds 之外、bounds=15 之内）
      container.getBoundingClientRect = () => rect(100) as DOMRect
      sections.forEach((s, i) => {
        const tops = [-190, 110, 410]
        s.getBoundingClientRect = () => rect(tops[i]!) as DOMRect
      })
      el.setAttribute('scroll-container', '#scenario-sc')
      container.dispatchEvent(new Event('scroll'))
      flushRaf()
      expect(activeLink(el)).toBe('#section1') // 默认 bounds=5 → line=105 → s2(110) 未过线
      el.setAttribute('bounds', '15')
      container.dispatchEvent(new Event('scroll'))
      flushRaf()
      expect(activeLink(el)).toBe('#section2') // line=115 → s2(110) 过线
    })
  })

  describe('get-current-anchor 自定义高亮', () => {
    it('自定义策略接管滚动高亮', () => {
      const container = document.createElement('div')
      container.id = 'scenario-sc'
      container.style.overflow = 'auto'
      const sections = ['section1', 'section2', 'section3'].map((id) => {
        const d = document.createElement('div')
        d.id = id
        container.appendChild(d)
        return d
      })
      const el = new OASAnchor()
      el.setAttribute('items', ITEMS)
      el.setAttribute('scroll-container', '#scenario-sc')
      el.getCurrentAnchor = () => '#section3'
      document.body.append(container, el)
      container.getBoundingClientRect = () => rect(100) as DOMRect
      sections.forEach((s, i) => {
        const tops = [100, 400, 700]
        s.getBoundingClientRect = () => rect(tops[i]!) as DOMRect
      })
      const details: string[] = []
      el.addEventListener('oas-change', (e: Event) => details.push((e as CustomEvent).detail.href as string))
      container.dispatchEvent(new Event('scroll'))
      flushRaf()
      expect(activeLink(el)).toBe('#section3')
      expect(details).toEqual(['#section3'])
    })

    it('get-current-anchor 属性指定全局函数名（HTML 场景）', () => {
      const container = document.createElement('div')
      container.id = 'scenario-sc'
      container.style.overflow = 'auto'
      const sections = ['section1', 'section2', 'section3'].map((id) => {
        const d = document.createElement('div')
        d.id = id
        container.appendChild(d)
        return d
      })
      ;(window as unknown as Record<string, unknown>).anchorForceSecond = () => '#section2'
      const el = new OASAnchor()
      el.setAttribute('items', ITEMS)
      el.setAttribute('scroll-container', '#scenario-sc')
      el.setAttribute('get-current-anchor', 'anchorForceSecond')
      document.body.append(container, el)
      container.getBoundingClientRect = () => rect(100) as DOMRect
      sections.forEach((s, i) => {
        const tops = [100, 400, 700]
        s.getBoundingClientRect = () => rect(tops[i]!) as DOMRect
      })
      container.dispatchEvent(new Event('scroll'))
      flushRaf()
      expect(activeLink(el)).toBe('#section2')
    })
  })

  describe('hash / replace 历史控制', () => {
    it('点击更新 URL hash（pushState）', () => {
      const el = mount()
      const { push } = stubHistory()
      stubRafInstant()
      spyScrollTo()
      ;(el.shadowRoot!.querySelector('[part="link"]') as HTMLElement).click()
      expect(push).toHaveBeenCalledTimes(1)
      expect(String(push.mock.calls[0]![2])).toContain('#section1')
    })

    it('replace 属性改用 replaceState 替换历史', () => {
      const el = mount({ replace: '' })
      const { push, replace } = stubHistory()
      stubRafInstant()
      spyScrollTo()
      ;(el.shadowRoot!.querySelector('[part="link"]') as HTMLElement).click()
      expect(replace).toHaveBeenCalledTimes(1)
      expect(push).not.toHaveBeenCalled()
    })

    it('hash=false 不写历史', () => {
      const el = mount({ hash: 'false' })
      const { push, replace } = stubHistory()
      stubRafInstant()
      spyScrollTo()
      ;(el.shadowRoot!.querySelector('[part="link"]') as HTMLElement).click()
      expect(push).not.toHaveBeenCalled()
      expect(replace).not.toHaveBeenCalled()
    })
  })

  describe('size / variant 档位', () => {
    it('size 档位映射 nav class', () => {
      const small = mount({ size: 'small' })
      expect(small.shadowRoot!.querySelector('nav')!.classList.contains('size-small')).toBe(true)
      const large = mount({ size: 'large' })
      expect(large.shadowRoot!.querySelector('nav')!.classList.contains('size-large')).toBe(true)
    })

    it('variant 样式变体映射 nav class', () => {
      const el = mount({ variant: 'underline' })
      expect(el.shadowRoot!.querySelector('nav')!.classList.contains('variant-underline')).toBe(true)
      const block = mount({ variant: 'block' })
      expect(block.shadowRoot!.querySelector('nav')!.classList.contains('variant-block')).toBe(true)
    })
  })

  describe('scrollTo 实例方法', () => {
    it('scrollTo(href) 程序化定位并接管高亮', () => {
      const el = mount({ 'target-offset': '80' })
      const d = document.createElement('div')
      d.id = 'section1'
      document.body.appendChild(d)
      d.getBoundingClientRect = () => rect(400) as DOMRect
      const spy = spyScrollTo()
      stubRafInstant()
      el.scrollTo('#section1')
      expect(spy).toHaveBeenCalledWith({ top: 320, left: 0, behavior: 'instant' })
      // 目标不存在时静默
      expect(() => el.scrollTo('#nope')).not.toThrow()
    })
  })

  describe('target=_blank / internal-scrollable', () => {
    it('item target=_blank：不拦截默认行为并带 rel=noopener noreferrer', () => {
      const el = mount({
        items: JSON.stringify([{ href: 'https://example.com/docs', title: '外部文档', target: '_blank' }]),
      })
      const a = el.shadowRoot!.querySelector('[part="link"]')!
      expect(a.getAttribute('target')).toBe('_blank')
      expect(a.getAttribute('rel')).toBe('noopener noreferrer')
      let defaultPrevented = false
      const ev = new MouseEvent('click', { bubbles: true, cancelable: true })
      a.addEventListener('click', (e: Event) => {
        if ((e as MouseEvent).defaultPrevented) defaultPrevented = true
      })
      a.dispatchEvent(ev)
      expect(defaultPrevented).toBe(false)
      // 不派发 oas-change
      let fired = 0
      el.addEventListener('oas-change', () => fired++)
      a.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
      expect(fired).toBe(0)
    })

    it('internal-scrollable 锚点栏自身内部滚动 class', () => {
      const el = mount({ 'internal-scrollable': '' })
      expect(el.shadowRoot!.querySelector('nav')!.classList.contains('internal-scrollable')).toBe(true)
    })
  })

  describe('oas-click 事件分离（用户点击 vs 滚动联动）', () => {
    it('点击锚点派发 oas-click（detail 含 href 与完整 item）', () => {
      const el = mount()
      const clicks: Array<{ href: string; item: { href: string; title: string } }> = []
      el.addEventListener('oas-click', (e: Event) => clicks.push((e as CustomEvent).detail))
      stubRafInstant()
      spyScrollTo()
      stubHistory()
      ;(el.shadowRoot!.querySelector('[part="link"]') as HTMLElement).click()
      expect(clicks.length).toBe(1)
      expect(clicks[0]!.href).toBe('#section1')
      expect(clicks[0]!.item).toMatchObject({ href: '#section1', title: '第一节' })
    })

    it('滚动联动只派发 oas-change，不派发 oas-click', () => {
      const container = document.createElement('div')
      container.id = 'scroll-only-sc'
      container.style.overflow = 'auto'
      const sections = ['section1', 'section2', 'section3'].map((id) => {
        const d = document.createElement('div')
        d.id = id
        container.appendChild(d)
        return d
      })
      const el = new OASAnchor()
      el.setAttribute('items', ITEMS)
      el.setAttribute('scroll-container', '#scroll-only-sc')
      document.body.append(container, el)
      container.getBoundingClientRect = () => rect(100) as DOMRect
      sections.forEach((s, i) => {
        const tops = [100, 400, 700]
        s.getBoundingClientRect = () => rect(tops[i]!) as DOMRect
      })
      let clicks = 0
      let changes = 0
      el.addEventListener('oas-click', () => clicks++)
      el.addEventListener('oas-change', () => changes++)
      container.dispatchEvent(new Event('scroll'))
      flushRaf()
      expect(changes).toBe(1)
      expect(clicks).toBe(0)
    })

    it('外部链接项（target=_blank）点击仍派发 oas-click，不派发 oas-change', () => {
      const el = mount({
        items: JSON.stringify([{ href: 'https://example.com/docs', title: '外部文档', target: '_blank' }]),
      })
      const clicks: Array<{ href: string }> = []
      let changes = 0
      el.addEventListener('oas-click', (e: Event) => clicks.push((e as CustomEvent).detail))
      el.addEventListener('oas-change', () => changes++)
      el.shadowRoot!.querySelector<HTMLAnchorElement>('[part="link"]')!.click()
      expect(clicks.length).toBe(1)
      expect(clicks[0]!.href).toBe('https://example.com/docs')
      expect(changes).toBe(0)
    })
  })

  describe('resize 重算（高亮 + 墨水条）', () => {
    it('window resize（rAF 节流）重算高亮：布局变化后高亮不因无滚动而过期', () => {
      const container = document.createElement('div')
      container.id = 'resize-sc'
      container.style.overflow = 'auto'
      container.style.height = '240px'
      const sections = ['section1', 'section2', 'section3'].map((id) => {
        const d = document.createElement('div')
        d.id = id
        container.appendChild(d)
        return d
      })
      const el = new OASAnchor()
      el.setAttribute('items', ITEMS)
      el.setAttribute('scroll-container', '#resize-sc')
      document.body.append(container, el)
      container.getBoundingClientRect = () => rect(100) as DOMRect
      // 初始滚动：s2 过检测线
      sections.forEach((s, i) => {
        const tops = [-200, 100, 400]
        s.getBoundingClientRect = () => rect(tops[i]!) as DOMRect
      })
      container.dispatchEvent(new Event('scroll'))
      flushRaf()
      expect(activeLink(el)).toBe('#section2')
      // 容器宽度变化 → 章节位置整体下移 → resize 重算回落 s1（无滚动触发）
      sections.forEach((s, i) => {
        const tops = [200, 500, 800]
        s.getBoundingClientRect = () => rect(tops[i]!) as DOMRect
      })
      window.dispatchEvent(new Event('resize'))
      flushRaf()
      expect(activeLink(el)).toBe('#section1')
    })

    it('resize 后当前项不变时仍重定位墨水条（布局变化）', () => {
      const el = mount({ active: '#section2' })
      const link = linksOf(el)[1]!
      Object.defineProperty(link, 'offsetTop', { value: 40, configurable: true })
      Object.defineProperty(link, 'offsetHeight', { value: 28, configurable: true })
      el.setAttribute('active', '#section2')
      const ink = el.shadowRoot!.querySelector<HTMLElement>('.ink')!
      expect(ink.style.top).toBe('40px')
      // 布局变化：offsetTop 改变 → resize 后 ink 跟随新位置
      Object.defineProperty(link, 'offsetTop', { value: 88, configurable: true })
      window.dispatchEvent(new Event('resize'))
      flushRaf()
      expect(ink.style.top).toBe('88px')
    })
  })

  describe('block=nearest 最小滚动落点', () => {
    function viewportSection(top = 400): HTMLElement {
      const d = document.createElement('div')
      d.id = 'section1'
      document.body.appendChild(d)
      d.getBoundingClientRect = () => rect(top) as DOMRect
      return d
    }

    it('目标已完全可见：不滚动（最小滚动量语义）', () => {
      const el = mount({ 'target-offset': '0', block: 'nearest' })
      viewportSection(100)
      Object.defineProperty(window, 'innerHeight', { value: 600, configurable: true })
      Object.defineProperty(window, 'scrollY', { value: 0, configurable: true })
      const spy = spyScrollTo()
      stubHistory()
      ;(el.shadowRoot!.querySelector('[part="link"]') as HTMLElement).click()
      expect(spy).not.toHaveBeenCalled()
    })

    it('目标在视口下方：最小滚动使目标底部对齐视口底', () => {
      const el = mount({ 'target-offset': '0', block: 'nearest' })
      viewportSection(400)
      Object.defineProperty(window, 'innerHeight', { value: 600, configurable: true })
      Object.defineProperty(window, 'scrollY', { value: 0, configurable: true })
      const spy = spyScrollTo()
      stubRafInstant()
      stubHistory()
      ;(el.shadowRoot!.querySelector('[part="link"]') as HTMLElement).click()
      expect(spy).toHaveBeenCalledWith({ top: 40, left: 0, behavior: 'instant' }) // 400 - 600 + 240
    })

    it('目标在视口上方：对齐顶部（最小滚动露出）', () => {
      const el = mount({ 'target-offset': '0', block: 'nearest' })
      viewportSection(-100)
      Object.defineProperty(window, 'scrollY', { value: 800, configurable: true })
      const spy = spyScrollTo()
      stubRafInstant()
      stubHistory()
      ;(el.shadowRoot!.querySelector('[part="link"]') as HTMLElement).click()
      expect(spy).toHaveBeenCalledWith({ top: 700, left: 0, behavior: 'instant' }) // -100 + 800
    })

    it('容器内目标已可见：不滚动', () => {
      const container = document.createElement('div')
      container.id = 'nearest-sc'
      container.style.overflow = 'auto'
      container.style.height = '240px'
      const s1 = document.createElement('div')
      s1.id = 'section1'
      container.appendChild(s1)
      const el = new OASAnchor()
      el.setAttribute('items', ITEMS)
      el.setAttribute('scroll-container', '#nearest-sc')
      el.setAttribute('block', 'nearest')
      document.body.append(container, el)
      // happy-dom 不计算布局：显式给定容器可视高度（nearest 判定依赖 clientHeight）
      Object.defineProperty(container, 'clientHeight', { value: 240, configurable: true })
      container.getBoundingClientRect = () => rect(100) as DOMRect
      s1.getBoundingClientRect = () => rect(100) as DOMRect // contentTop=0，整块在容器内
      stubRafInstant()
      stubHistory()
      ;(el.shadowRoot!.querySelector('[part="link"]') as HTMLElement).click()
      expect(container.scrollTop).toBe(0)
    })

    it('容器内目标在下方：滚动到底部对齐（最小滚动量）', () => {
      const container = document.createElement('div')
      container.id = 'nearest-sc2'
      container.style.overflow = 'auto'
      container.style.height = '240px'
      const s1 = document.createElement('div')
      s1.id = 'section1'
      container.appendChild(s1)
      const el = new OASAnchor()
      el.setAttribute('items', ITEMS)
      el.setAttribute('scroll-container', '#nearest-sc2')
      el.setAttribute('block', 'nearest')
      document.body.append(container, el)
      Object.defineProperty(container, 'clientHeight', { value: 240, configurable: true })
      container.getBoundingClientRect = () => rect(100) as DOMRect
      s1.getBoundingClientRect = () => rect(400) as DOMRect // contentTop=300
      stubRafInstant()
      stubHistory()
      ;(el.shadowRoot!.querySelector('[part="link"]') as HTMLElement).click()
      expect(container.scrollTop).toBe(300) // 300 - 240 + 240
    })
  })

  describe('DSD 真水合', () => {
    it('SSR 快照接管：不重建 shadow、active 应用、事件可触发', () => {
      const el = new OASAnchor()
      el.setAttribute('items', ITEMS)
      el.setAttribute('active', '#section2')
      el.shadowRoot!.innerHTML = `
        <meta data-oas-ssr="oas-anchor" data-oas-ssr-v="1">
        <style>.probe { color: red; }</style>
        <nav part="nav" class="nav" aria-label="锚点导航">
          <div part="ink" class="ink" aria-hidden="true"></div>
          <div part="heading" class="heading" hidden><slot name="heading"></slot></div>
          <ul part="list" class="list">
            <li class="anchor-item" data-level="1"><a part="link" href="#section1" aria-current="false">第一节</a></li>
            <li class="anchor-item" data-level="1"><a part="link" href="#section2" aria-current="false">第二节</a></li>
            <li class="anchor-item" data-level="1"><a part="link" href="#section3" aria-current="false">第三节</a></li>
          </ul>
        </nav>
      `
      const navRef = el.shadowRoot!.querySelector('nav')
      document.body.appendChild(el)
      // 指纹移除、静态 <style> 置换为共享 sheet（shadow 未重建：nav 节点同一对象）
      expect(el.shadowRoot!.querySelector('meta[data-oas-ssr]')).toBeNull()
      expect(el.shadowRoot!.querySelector('style')).toBeNull()
      expect(el.shadowRoot!.adoptedStyleSheets.length).toBeGreaterThanOrEqual(1)
      expect(readShadowStyleText(el.shadowRoot!)).toBe('.probe { color: red; }')
      expect(el.shadowRoot!.querySelector('nav')).toBe(navRef)
      // items 指纹命中 → 链接不被重建
      const links = linksOf(el)
      expect(links.length).toBe(3)
      expect(links[1]!.getAttribute('aria-current')).toBe('true')
      // 水合后事件仍可触发
      let fired = 0
      el.addEventListener('oas-change', () => fired++)
      ;(links[2] as HTMLElement).click()
      expect(fired).toBe(1)
      el.remove()
    })
  })

  describe('heading 标题插槽', () => {
    it('无插槽内容时容器存在且 hidden 零占位', () => {
      const el = mount()
      const heading = el.shadowRoot!.querySelector<HTMLElement>('[part="heading"]')
      expect(heading?.localName).toBe('div')
      expect(heading!.hidden).toBe(true)
      // 位置约定：标题容器在墨水条之后、列表之前（轨道一体延伸的文档顺序）
      const nav = el.shadowRoot!.querySelector('nav')!
      const children = Array.from(nav.children).map((c) => (c as HTMLElement).getAttribute('part'))
      expect(children.indexOf('heading')).toBeGreaterThan(children.indexOf('ink'))
      expect(children.indexOf('heading')).toBeLessThan(children.indexOf('list'))
      el.remove()
    })

    it('items 模式：slot="heading" 内容显示容器、assignedElements 恰 1、列表不受影响', () => {
      const el = new OASAnchor()
      el.setAttribute('items', ITEMS)
      const title = document.createElement('div')
      title.setAttribute('slot', 'heading')
      title.textContent = '本页目录'
      el.appendChild(title)
      document.body.appendChild(el)
      const heading = el.shadowRoot!.querySelector<HTMLElement>('[part="heading"]')
      expect(heading?.localName).toBe('div')
      expect(heading!.hidden).toBe(false)
      const slot = el.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="heading"]')
      expect(slot?.name).toBe('heading')
      expect(slot!.assignedElements().length).toBe(1)
      expect(linksOf(el).length).toBe(3)
      el.remove()
    })

    it('子元素声明式模式：slot="heading" 内容不混入锚点项解析', () => {
      const el = new OASAnchor()
      const title = document.createElement('div')
      title.setAttribute('slot', 'heading')
      title.textContent = '标题'
      el.appendChild(title)
      const item = document.createElement('oas-anchor-item')
      item.setAttribute('href', '#a')
      item.textContent = 'A'
      el.appendChild(item)
      document.body.appendChild(el)
      expect(el.items.length).toBe(1)
      expect(el.items[0]!.href).toBe('#a')
      expect(linksOf(el).length).toBe(1)
      const heading = el.shadowRoot!.querySelector<HTMLElement>('[part="heading"]')
      expect(heading!.hidden).toBe(false)
      el.remove()
    })

    it('动态插入/移除插槽内容：容器显隐同步（happy-dom 经 MutationObserver/slotchange 路径）', async () => {
      const el = mount()
      const heading = el.shadowRoot!.querySelector<HTMLElement>('[part="heading"]')
      expect(heading!.hidden).toBe(true)
      const title = document.createElement('div')
      title.setAttribute('slot', 'heading')
      title.textContent = '标题'
      el.appendChild(title)
      // happy-dom 对 slot 分配变化不保证自动派发 slotchange：手动触发与浏览器事件路径
      // 一致（组件内部 slotchange 与 MutationObserver 两条通道都会收敛到同一同步入口）
      const slot = el.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="heading"]')
      slot!.dispatchEvent(new Event('slotchange'))
      await new Promise((resolve) => setTimeout(resolve, 0))
      expect(heading!.hidden).toBe(false)
      el.removeChild(title)
      slot!.dispatchEvent(new Event('slotchange'))
      await new Promise((resolve) => setTimeout(resolve, 0))
      expect(heading!.hidden).toBe(true)
      el.remove()
    })

    it('旧快照（不含 .heading）：hydrate 回退重建为新结构', () => {
      const el = new OASAnchor()
      el.setAttribute('items', ITEMS)
      el.shadowRoot!.innerHTML = `
        <meta data-oas-ssr="oas-anchor" data-oas-ssr-v="1">
        <nav part="nav" class="nav">
          <div part="ink" class="ink" aria-hidden="true"></div>
          <ul part="list" class="list">
            <li class="anchor-item" data-level="1"><a part="link" href="#section1" aria-current="false">第一节</a></li>
          </ul>
        </nav>
      `
      document.body.appendChild(el)
      // 旧快照缺 .heading 节点 → 水合放弃、回退 render() 全量重建（新模板含 heading 容器）
      expect(el.shadowRoot!.querySelector('[part="heading"]')?.localName).toBe('div')
      expect(linksOf(el).length).toBe(3)
      el.remove()
    })

    it('新快照（含 .heading）：水合接管成功且 update 同步标题显隐', () => {
      const el = new OASAnchor()
      el.setAttribute('items', ITEMS)
      el.shadowRoot!.innerHTML = `
        <meta data-oas-ssr="oas-anchor" data-oas-ssr-v="1">
        <nav part="nav" class="nav">
          <div part="ink" class="ink" aria-hidden="true"></div>
          <div part="heading" class="heading" hidden><slot name="heading"></slot></div>
          <ul part="list" class="list">
            <li class="anchor-item" data-level="1"><a part="link" href="#section1" aria-current="false">第一节</a></li>
          </ul>
        </nav>
      `
      const navRef = el.shadowRoot!.querySelector('nav')
      document.body.appendChild(el)
      // 水合接管：nav 节点同一对象（未重建）
      expect(el.shadowRoot!.querySelector('nav')).toBe(navRef)
      // light DOM 无插槽内容 → hidden 保持；再放内容并触发同步 → 显示
      const heading = el.shadowRoot!.querySelector<HTMLElement>('[part="heading"]')
      expect(heading!.hidden).toBe(true)
      const title = document.createElement('div')
      title.setAttribute('slot', 'heading')
      title.textContent = '标题'
      el.appendChild(title)
      el.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="heading"]')!.dispatchEvent(new Event('slotchange'))
      expect(heading!.hidden).toBe(false)
      el.remove()
    })

    it('横向模式：标题独占一行（flex-basis 100%）排在横排目录上方', () => {
      const el = new OASAnchor()
      document.body.appendChild(el)
      const styleText = readShadowStyleText(el.shadowRoot!)
      expect(styleText).toContain('nav.horizontal .heading')
      expect(styleText).toContain('flex-basis: 100%')
      el.remove()
    })

    it('轨道上下内距走公开变量（缺省回退 --oas-space-1，不传时外观不变）', () => {
      const el = new OASAnchor()
      document.body.appendChild(el)
      const styleText = readShadowStyleText(el.shadowRoot!)
      expect(styleText).toContain('var(--oas-anchor-rail-inset-top, var(--oas-space-1))')
      expect(styleText).toContain('var(--oas-anchor-rail-inset-bottom, var(--oas-space-1))')
      el.remove()
    })
  })

  describe('平滑滚动动画生命周期与落点保持', () => {
    beforeEach(() => {
      Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 })
      Object.defineProperty(window, 'scrollX', { configurable: true, value: 0 })
    })

    function addSection(id: string, top: number): HTMLElement {
      const d = document.createElement('div')
      d.id = id
      document.body.appendChild(d)
      d.getBoundingClientRect = () => rect(top) as DOMRect
      return d
    }

    it('点击平滑滚动：动画不被高亮联动取消，落点与高亮稳定且只发一次 oas-change', async () => {
      const raf = stubRafQueue()
      const fx = scrollFixture([0, 1000, 2000])
      try {
        const el = mount({ 'target-offset': '80' })
        const details: Array<{ href: string; prevHref: string }> = []
        el.addEventListener('oas-change', (e: Event) => details.push((e as CustomEvent).detail))
        const spy = spyScrollToScrolling(fx.setY)
        stubHistory()
        ;(linksOf(el)[2] as HTMLElement).click()
        // 动画中途：高亮与 active 属性保持点击项目，不跳到中途章节
        for (let i = 0; i < 3; i++) raf.flush(16)
        expect(activeLink(el)).toBe('#section3')
        expect(el.getAttribute('active')).toBe('#section3')
        expect(details).toEqual([{ href: '#section3', prevHref: '' }])
        // 逐帧推进到终点：可控队列时钟起点早于点击 startTime，高负载偏移下固定帧数未必收敛，按终态条件轮询泵帧
        for (let i = 0; i < 40; i++) raf.flush(16)
        await expect
          .poll(
            () => {
              for (let i = 0; i < 8; i++) raf.flush(16)
              return spy.mock.calls.length
            },
            { timeout: 5000, interval: 50 },
          )
          .toBeGreaterThan(5)
        await expect
          .poll(
            () => {
              for (let i = 0; i < 8; i++) raf.flush(16)
              return fx.getY()
            },
            { timeout: 5000, interval: 50 },
          )
          .toBe(1920)
        expect(activeLink(el)).toBe('#section3')
        expect(el.getAttribute('active')).toBe('#section3')
        expect(details).toEqual([{ href: '#section3', prevHref: '' }])
        for (const call of spy.mock.calls) {
          expect(call[0]).toMatchObject({ behavior: 'instant', left: 0 })
        }
      } finally {
        fx.restore()
      }
    })

    it('window 定位显式 behavior=instant 且保留横向 scrollX', () => {
      Object.defineProperty(window, 'scrollX', { configurable: true, value: 37 })
      const el = mount({ 'target-offset': '80', duration: '0' })
      addSection('section1', 400)
      const spy = spyScrollTo()
      stubHistory()
      ;(linksOf(el)[0] as HTMLElement).click()
      expect(spy).toHaveBeenCalledTimes(1)
      expect(spy).toHaveBeenCalledWith({ top: 320, left: 37, behavior: 'instant' })
    })

    it('用户 wheel 打断平滑滚动：停止后续帧并交还 scroll spy', async () => {
      const raf = stubRafQueue()
      const fx = scrollFixture([0, 1000, 2000])
      try {
        const el = mount({ 'target-offset': '80' })
        const spy = spyScrollToScrolling(fx.setY)
        stubHistory()
        ;(linksOf(el)[2] as HTMLElement).click()
        raf.flush(16)
        raf.flush(16)
        // 等滚动位置确实推进（仍在动画中途、远未到终点）再打断；轮询期望值与原断言一致
        await expect
          .poll(
            () => {
              for (let i = 0; i < 4; i++) raf.flush(16)
              return fx.getY()
            },
            { timeout: 5000, interval: 50 },
          )
          .toBeGreaterThan(1)
        const callsAtInterrupt = spy.mock.calls.length
        window.dispatchEvent(new WheelEvent('wheel', { deltaY: 240, cancelable: true }))
        for (let i = 0; i < 4; i++) raf.flush(16)
        // 打断即停与交还 spy 属即时语义：flush 后次数与高亮必须立即成立，保留同步断言
        expect(spy.mock.calls.length).toBe(callsAtInterrupt)
        expect(activeLink(el)).toBe('#section1')
      } finally {
        fx.restore()
      }
    })

    it('连续点击不同项：新动画取代旧动画，最终停在第二项且高亮正确', async () => {
      const raf = stubRafQueue()
      const fx = scrollFixture([0, 1000, 2000])
      try {
        const el = mount({ 'target-offset': '80' })
        const details: Array<{ href: string; prevHref: string }> = []
        el.addEventListener('oas-change', (e: Event) => details.push((e as CustomEvent).detail))
        const spy = spyScrollToScrolling(fx.setY)
        stubHistory()
        ;(linksOf(el)[1] as HTMLElement).click()
        raf.flush(16)
        raf.flush(16)
        // 第一段未越过上界的即时断言（轮询会在未推进时提前通过而变弱），保留同步
        expect(fx.getY()).toBeLessThan(920)
        ;(linksOf(el)[2] as HTMLElement).click()
        for (let i = 0; i < 60; i++) raf.flush(16)
        await expect
          .poll(
            () => {
              for (let i = 0; i < 8; i++) raf.flush(16)
              return fx.getY()
            },
            { timeout: 5000, interval: 50 },
          )
          .toBe(1920)
        await expect
          .poll(
            () => {
              for (let i = 0; i < 8; i++) raf.flush(16)
              return spy.mock.calls.length
            },
            { timeout: 5000, interval: 50 },
          )
          .toBeGreaterThan(6)
        expect(activeLink(el)).toBe('#section3')
        expect(el.getAttribute('active')).toBe('#section3')
        expect(details.map((d) => d.href)).toEqual(['#section2', '#section3'])
      } finally {
        fx.restore()
      }
    })

    it('落点保持期间外部改写 active 立即接管并恢复滚动 spy', () => {
      const el = mount({ 'target-offset': '80', duration: '0' })
      const s1 = addSection('section1', 400)
      const s2 = addSection('section2', 900)
      const s3 = addSection('section3', 1400)
      spyScrollTo()
      stubHistory()
      ;(linksOf(el)[0] as HTMLElement).click()
      expect(activeLink(el)).toBe('#section1')
      el.setAttribute('active', '#section2')
      expect(activeLink(el)).toBe('#section2')
      expect(el.getAttribute('active')).toBe('#section2')
      // 后续滚动高亮恢复由 spy 计算
      s1.getBoundingClientRect = () => rect(-600) as DOMRect
      s2.getBoundingClientRect = () => rect(-300) as DOMRect
      s3.getBoundingClientRect = () => rect(0) as DOMRect
      window.dispatchEvent(new Event('scroll'))
      flushRaf()
      expect(activeLink(el)).toBe('#section3')
    })

    it('落点保持期间外部移除 active 清除高亮并恢复滚动 spy', () => {
      const el = mount({ 'target-offset': '80', duration: '0' })
      const s1 = addSection('section1', 400)
      const s2 = addSection('section2', 900)
      const s3 = addSection('section3', 1400)
      spyScrollTo()
      stubHistory()
      ;(linksOf(el)[0] as HTMLElement).click()
      expect(activeLink(el)).toBe('#section1')
      el.removeAttribute('active')
      expect(activeLink(el)).toBeNull()
      expect(el.hasAttribute('active')).toBe(false)
      s1.getBoundingClientRect = () => rect(-600) as DOMRect
      s2.getBoundingClientRect = () => rect(0) as DOMRect
      s3.getBoundingClientRect = () => rect(300) as DOMRect
      window.dispatchEvent(new Event('scroll'))
      flushRaf()
      expect(activeLink(el)).toBe('#section2')
      expect(el.getAttribute('active')).toBe('#section2')
    })

    it('落点保持：容差内抖动不夺高亮，滚离落点后恢复 spy', () => {
      const raf = stubRafQueue()
      const fx = scrollFixture([0, 800, 1600])
      try {
        const el = mount({ 'target-offset': '80', duration: '0' })
        const details: Array<{ href: string }> = []
        el.addEventListener('oas-change', (e: Event) => details.push((e as CustomEvent).detail))
        spyScrollToScrolling(fx.setY)
        stubHistory()
        ;(linksOf(el)[1] as HTMLElement).click()
        expect(fx.getY()).toBe(720)
        // 点击落点后 setScrollTop 派发的 scroll 已排队 compute：保持拦截，高亮不被判回上一节
        raf.flush(16)
        raf.flush(16)
        expect(activeLink(el)).toBe('#section2')
        expect(details.map((d) => d.href)).toEqual(['#section2'])
        // 落点容差内（2px）小幅抖动：保持高亮
        fx.setY(718)
        window.dispatchEvent(new Event('scroll'))
        raf.flush(16)
        expect(activeLink(el)).toBe('#section2')
        // 用户滚离落点 > 2px：交还 spy，按当前视口切换高亮
        fx.setY(1600)
        window.dispatchEvent(new Event('scroll'))
        raf.flush(16)
        expect(activeLink(el)).toBe('#section3')
        fx.setY(100)
        window.dispatchEvent(new Event('scroll'))
        raf.flush(16)
        expect(activeLink(el)).toBe('#section1')
      } finally {
        fx.restore()
      }
    })

    it('prefers-reduced-motion：立即单次定位且高亮落目标项', () => {
      vi.stubGlobal('matchMedia', (q: string) => ({
        matches: q.includes('prefers-reduced-motion'),
        media: q,
      }))
      const el = mount({ 'target-offset': '80' })
      addSection('section1', 400)
      const spy = spyScrollTo()
      stubRafFrames(16)
      stubHistory()
      ;(linksOf(el)[0] as HTMLElement).click()
      expect(spy).toHaveBeenCalledTimes(1)
      expect(spy).toHaveBeenCalledWith({ top: 320, left: 0, behavior: 'instant' })
      expect(activeLink(el)).toBe('#section1')
    })

    it('block=start 未设 target-offset 尊重目标 scroll-margin-top，显式 target-offset 覆盖之', () => {
      const el = mount()
      const s = addSection('section1', 400)
      s.style.scrollMarginTop = '72px'
      const spy = spyScrollTo()
      stubRafInstant()
      stubHistory()
      ;(linksOf(el)[0] as HTMLElement).click()
      expect(spy).toHaveBeenLastCalledWith({ top: 328, left: 0, behavior: 'instant' })

      const el2 = mount({ 'target-offset': '100' })
      const s2 = addSection('section2', 400)
      s2.style.scrollMarginTop = '72px'
      ;(linksOf(el2)[1] as HTMLElement).click()
      expect(spy).toHaveBeenLastCalledWith({ top: 300, left: 0, behavior: 'instant' })
    })

    it('断开连接即停动画并摘监听，重连恢复 spy，第二次断开同样清理', async () => {
      const raf = stubRafQueue()
      const fx = scrollFixture([0, 1000, 2000])
      try {
        const el = mount({ 'target-offset': '80' })
        const spy = spyScrollToScrolling(fx.setY)
        stubHistory()
        ;(linksOf(el)[2] as HTMLElement).click()
        raf.flush(16)
        raf.flush(16)
        // 断开前先等 spy 次数与滚动位置确实推进（轮询内泵帧，期望值不变），再取断开基线
        await expect
          .poll(
            () => {
              for (let i = 0; i < 4; i++) raf.flush(16)
              return spy.mock.calls.length
            },
            { timeout: 5000, interval: 50 },
          )
          .toBeGreaterThanOrEqual(2)
        await expect
          .poll(
            () => {
              for (let i = 0; i < 4; i++) raf.flush(16)
              return fx.getY()
            },
            { timeout: 5000, interval: 50 },
          )
          .toBeGreaterThanOrEqual(2)
        const callsBeforeRemove = spy.mock.calls.length
        // 第一次断开：取消动画帧、摘监听（断开即停为即时语义，保留同步断言）
        el.remove()
        for (let i = 0; i < 5; i++) raf.flush(16)
        expect(spy.mock.calls.length).toBe(callsBeforeRemove)
        expect(fx.getY()).toBeLessThan(1920)
        // 重连：spy 重新绑定
        document.body.appendChild(el)
        fx.setY(100)
        window.dispatchEvent(new Event('scroll'))
        raf.flush(16)
        expect(activeLink(el)).toBe('#section1')
        // 第二次断开：监听摘除后窗口滚动不再更新高亮
        el.remove()
        fx.setY(1600)
        window.dispatchEvent(new Event('scroll'))
        raf.flush(16)
        expect(activeLink(el)).toBe('#section1')
      } finally {
        fx.restore()
      }
    })
  })
})

describe('OASAnchorTarget', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('渲染 part=target 包裹插槽内容，id 同步到内部 target', () => {
    const t = new OASAnchorTarget()
    t.setAttribute('id', 'mark-1')
    t.innerHTML = '<h4>目标标题</h4>'
    document.body.appendChild(t)
    const target = t.shadowRoot!.querySelector('[part="target"]')!
    expect(target.getAttribute('id')).toBe('mark-1')
    expect(target.querySelectorAll('slot:not([name])').length).toBe(1)
    expect(t.textContent).toBe('目标标题')
  })

  it('id 变化同步到内部 target', () => {
    const t = new OASAnchorTarget()
    document.body.appendChild(t)
    t.setAttribute('id', 'mark-2')
    expect(t.shadowRoot!.querySelector('[part="target"]')!.getAttribute('id')).toBe('mark-2')
    t.removeAttribute('id')
    expect(t.shadowRoot!.querySelector('[part="target"]')!.hasAttribute('id')).toBe(false)
  })
})

// ===== 子元素声明式通道（oas-anchor-item） =====

/** 子元素通道挂载：innerHTML 填 light DOM 子元素后 append（触发 render → 解析） */
function mountChildren(html: string, attrs: Record<string, string> = {}): OASAnchor {
  const el = document.createElement('oas-anchor') as OASAnchor
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  el.innerHTML = html
  document.body.appendChild(el)
  return el
}

describe('子元素声明式通道', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn(() => 0),
    )
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    document.body.innerHTML = ''
  })

  it('基础：oas-anchor-item 解析渲染（href/title/多级嵌套缩进）', () => {
    const el = mountChildren(
      `<oas-anchor-item href="#section1">第一章<oas-anchor-item href="#section1-1">1.1 小节</oas-anchor-item></oas-anchor-item>` +
        `<oas-anchor-item href="#section2">第二章</oas-anchor-item>`,
    )
    const links = linksOf(el)
    expect(links.length).toBe(3)
    expect(links[0]!.getAttribute('href')).toBe('#section1')
    expect(links[0]!.textContent).toBe('第一章')
    expect(links.map((l) => l.textContent)).toEqual(['第一章', '1.1 小节', '第二章'])
    // 多级嵌套缩进结构（与 items 通道一致）
    const list = el.shadowRoot!.querySelector('.list')!
    const firstLi = list.children[0] as HTMLElement
    expect(firstLi.dataset.level).toBe('1')
    const sub = firstLi.querySelector<HTMLElement>('ul.anchor-children')!
    expect(sub.children.length).toBe(1)
    expect((sub.children[0] as HTMLElement).dataset.level).toBe('2')
  })

  it('items 属性显式设置时优先（子元素被忽略）', () => {
    const el = document.createElement('oas-anchor') as OASAnchor
    el.setAttribute('items', JSON.stringify([{ href: '#data', title: '数据项' }]))
    el.innerHTML = `<oas-anchor-item href="#child">子元素项</oas-anchor-item>`
    document.body.appendChild(el)
    const links = linksOf(el)
    expect(links.length).toBe(1)
    expect(links[0]!.getAttribute('href')).toBe('#data')
    expect(links[0]!.textContent).toBe('数据项')
  })

  it('target/target-offset 属性映射（rel=noopener + data-target-offset）', () => {
    const el = mountChildren(
      `<oas-anchor-item href="https://example.com" target="_blank" target-offset="40">外部</oas-anchor-item>` +
        `<oas-anchor-item href="#section1" target-offset="80">第一章</oas-anchor-item>`,
    )
    const links = linksOf(el)
    expect(links[0]!.getAttribute('target')).toBe('_blank')
    expect(links[0]!.getAttribute('rel')).toBe('noopener noreferrer')
    expect(links[0]!.dataset.targetOffset).toBe('40')
    expect(links[1]!.dataset.targetOffset).toBe('80')
  })

  it('item 级 target-offset 覆盖全局 target-offset（点击落点）', () => {
    const el = mountChildren(`<oas-anchor-item href="#section1" target-offset="40">第一章</oas-anchor-item>`, {
      'target-offset': '120',
    })
    // 前面 block=nearest 测试把 window.scrollY 改为 800（defineProperty 不复原），此处显式归零
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true })
    const d = document.createElement('div')
    d.id = 'section1'
    document.body.appendChild(d)
    d.getBoundingClientRect = () => rect(400) as DOMRect
    const spy = spyScrollTo()
    stubRafInstant()
    stubHistory()
    ;(el.shadowRoot!.querySelector('[part="link"]') as HTMLElement).click()
    expect(spy).toHaveBeenCalledWith({ top: 360, left: 0, behavior: 'instant' })
  })

  it('子元素变化（MutationObserver）动态重渲染：增删与属性更新', async () => {
    const el = mountChildren(`<oas-anchor-item href="#section1">第一章</oas-anchor-item>`)
    expect(linksOf(el).length).toBe(1)
    const item = document.createElement('oas-anchor-item')
    item.setAttribute('href', '#section2')
    item.textContent = '第二章'
    el.appendChild(item)
    await new Promise((r) => setTimeout(r, 0))
    expect(linksOf(el).length).toBe(2)
    // 属性变化 → 重渲染
    item.setAttribute('href', '#changed')
    await new Promise((r) => setTimeout(r, 0))
    expect(linksOf(el)[1]!.getAttribute('href')).toBe('#changed')
    // 移除 → 回到 1
    el.querySelector('oas-anchor-item')!.remove()
    await new Promise((r) => setTimeout(r, 0))
    expect(linksOf(el).length).toBe(1)
  })

  it('滚动联动高亮在子元素通道下不变（oas-anchor-target 目标存在时）', () => {
    const container = document.createElement('div')
    container.id = 'child-sc'
    container.style.overflow = 'auto'
    document.body.appendChild(container)
    const targets: HTMLElement[] = []
    for (const id of ['child-target-1', 'child-target-2']) {
      const t = document.createElement('oas-anchor-target')
      t.setAttribute('id', id)
      t.appendChild(document.createElement('h4'))
      document.body.appendChild(t)
      targets.push(t)
    }
    const el = mountChildren(
      `<oas-anchor-item href="#child-target-1">第一章</oas-anchor-item>` +
        `<oas-anchor-item href="#child-target-2">第二章</oas-anchor-item>`,
      { 'scroll-container': '#child-sc' },
    )
    container.getBoundingClientRect = () => rect(100) as DOMRect
    targets[0]!.getBoundingClientRect = () => rect(100) as DOMRect
    targets[1]!.getBoundingClientRect = () => rect(400) as DOMRect
    // 初始：s1 过检测线（line=105）→ 高亮第一章
    container.dispatchEvent(new Event('scroll'))
    flushRaf()
    expect(activeLink(el)).toBe('#child-target-1')
    // 滚动：s1 滚出、s2 顶到检测线 → 高亮切到第二章（oas-change 联动）
    targets[0]!.getBoundingClientRect = () => rect(-200) as DOMRect
    targets[1]!.getBoundingClientRect = () => rect(100) as DOMRect
    container.dispatchEvent(new Event('scroll'))
    flushRaf()
    expect(activeLink(el)).toBe('#child-target-2')
  })
})

// ===== 移动端触摸目标（coarse pointer 抬升 ≥44px） =====

describe('OASAnchor 触摸目标（coarse pointer 抬升）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
    vi.unstubAllGlobals()
  })

  it('coarse pointer 媒体查询进样式表，链接行最小高度走 --oas-touch-target-min（默认 44px）', () => {
    const el = document.createElement('oas-anchor') as OASAnchor
    el.setAttribute('items', JSON.stringify([{ href: '#a', title: '第一章' }]))
    document.body.appendChild(el)
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toContain('@media (pointer: coarse)')
    expect(css).toContain('var(--oas-touch-target-min, 44px)')
    const coarse = css.split('@media (pointer: coarse)')[1]!
    expect(coarse).toContain("[part='link']")
    expect(coarse).toContain('min-height')
  })
})

// ===== 墨水条 hidden 容器零尺寸守卫 + 尺寸自愈（共享 measure-when-visible 助手） =====
// 缺陷背景：锚点栏挂在 display:none / 0 尺寸祖先里时，位置测量（offsetWidth/offsetHeight）
// 拿到 0 会被直接写进墨水条内联样式（width/height 0）→ 选中指示不可见；容器转可见后若期间
// 无 resize/scroll/active 变更，则没有复测触发点 → 指示永久留空。修复：量到 0 不写入
// （保留上一次有效值）并交由共享助手在宿主尺寸 0→非 0 或连接后一次性 rAF 时复测自愈。
describe('OASAnchor 墨水条 hidden 容器尺寸守卫/自愈', () => {
  let roRef: { cb: () => void } | null = null
  class FakeRO {
    cb: () => void
    constructor(cb: () => void) {
      this.cb = cb
      roRef = this
    }
    observe(): void {}
    disconnect(): void {}
    unobserve(): void {}
  }

  beforeEach(() => {
    document.body.innerHTML = ''
    roRef = null
    vi.stubGlobal('ResizeObserver', FakeRO as unknown as typeof ResizeObserver)
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn(() => 0),
    )
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
  })

  afterEach(() => {
    document.body.innerHTML = ''
    vi.unstubAllGlobals()
  })

  function inkOf(el: OASAnchor): HTMLElement {
    return el.shadowRoot!.querySelector<HTMLElement>('.ink')!
  }

  it('零尺寸守卫：当前项不可测（offsetHeight=0）时不写入 0 尺寸（链路待测）', () => {
    const el = mount({ active: '#section1' })
    expect(typeof roRef!.cb, '应建立宿主尺寸观察器以待复测').toBe('function')
    const ink = inkOf(el)
    expect(ink.style.height, '量到 0 不得写入 0px').not.toBe('0px')
    expect(ink.style.top, '量到 0 不得写入 0px').not.toBe('0px')
  })

  it('hidden→visible：宿主尺寸 0→非 0 触发 ResizeObserver，竖条按真实高/位补写', () => {
    const el = mount({ active: '#section2' })
    const link = linksOf(el)[1]!
    Object.defineProperty(link, 'offsetTop', { value: 40, configurable: true })
    Object.defineProperty(link, 'offsetHeight', { value: 28, configurable: true })
    roRef!.cb()
    const ink = inkOf(el)
    expect(ink.style.top).toBe('40px')
    expect(ink.style.height).toBe('28px')
  })

  it('hidden→visible：underline 变体横条按真实宽/位补写（量到 0 不写入）', () => {
    const el = mount({ active: '#section1', variant: 'underline' })
    const link = linksOf(el)[0]!
    expect(inkOf(el).style.width, '量到 0 不得写入 0px').not.toBe('0px')
    Object.defineProperty(link, 'offsetLeft', { value: 8, configurable: true })
    Object.defineProperty(link, 'offsetWidth', { value: 96, configurable: true })
    Object.defineProperty(link, 'offsetTop', { value: 30, configurable: true })
    Object.defineProperty(link, 'offsetHeight', { value: 20, configurable: true })
    roRef!.cb()
    const ink = inkOf(el)
    expect(ink.style.left).toBe('8px')
    expect(ink.style.width).toBe('96px')
    expect(ink.style.top).toBe('50px')
    expect(ink.style.height).toBe('2px')
  })
})

// ===== focus-visible 焦点环 =====
// 缺陷背景：--oas-focus-ring 是 box-shadow 阴影值（0 0 0 2px …），写进 outline 是非法声明，
// 浏览器整条丢弃 → 常规模式下键盘聚焦时没有任何可见焦点环。修复：焦点环走 box-shadow，
// 强制色模式（UA 弃用 box-shadow）回退系统色实线 outline 兜底（WCAG 2.4.7）。
describe('OASAnchor focus-visible 焦点环', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('focus-visible 焦点环走 box-shadow 环（outline: var(--oas-focus-ring) 是非法声明会被 UA 丢弃）', () => {
    const el = mount()
    const css = readShadowStyleText(el.shadowRoot!)
    const start = css.indexOf("[part='link']:focus-visible {")
    expect(start, '应有 [part=link]:focus-visible 规则').toBeGreaterThanOrEqual(0)
    const block = css.slice(start)
    const rule = block.slice(0, block.indexOf('}'))
    expect(rule, '焦点环用 box-shadow 环').toContain('box-shadow: var(--oas-focus-ring)')
    expect(rule, '关闭 outline 占位').toContain('outline: none')
    expect(css, '不得再把 box-shadow 值当 outline 用').not.toMatch(/outline:\s*var\(--oas-focus-ring\)/)
    // 强制色兜底：box-shadow 被 UA 弃用 → 系统色实线 outline
    const forced = css.slice(css.indexOf('@media (forced-colors: active)'))
    expect(forced).toContain("[part='link']:focus-visible")
    expect(forced).toContain('outline: 1px solid CanvasText')
    expect(forced).toContain('box-shadow: none')
  })
})

// ===== 链接行首侧内距公开变量 =====
// 背景：目录文字与竖向轨道的行首间距此前只能经 ::part(link) 或全局 spacing token 间接调整；
// 现提供专用公开变量 --oas-anchor-link-padding-inline-start：缺省随 size 档位回退
// 8px / 8px / 12px（逐像素与原先一致），设置后只调整行首一侧内距、行尾不变；
// 逻辑属性在 RTL 下自动作用于行首侧。
describe('OASAnchor 链接行首内距公开变量', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('基础 / size-small / size-large 三条规则均声明 padding-inline-start 公开变量（缺省回退 8/8/12px 与原先一致）', () => {
    const el = new OASAnchor()
    document.body.appendChild(el)
    const css = readShadowStyleText(el.shadowRoot!)
    const ruleOf = (selector: string): string => {
      const start = css.indexOf(`${selector} {`)
      expect(start, `应存在规则 ${selector}`).toBeGreaterThanOrEqual(0)
      return css.slice(start, css.indexOf('}', start))
    }
    expect(ruleOf("[part='link']")).toContain(
      'padding-inline-start: var(--oas-anchor-link-padding-inline-start, var(--oas-space-2))',
    )
    expect(ruleOf("nav.size-small [part='link']")).toContain(
      'padding-inline-start: var(--oas-anchor-link-padding-inline-start, var(--oas-space-2))',
    )
    expect(ruleOf("nav.size-large [part='link']")).toContain(
      'padding-inline-start: var(--oas-anchor-link-padding-inline-start, var(--oas-space-3))',
    )
    el.remove()
  })

  it('coarse pointer 触摸块不写 padding 简写（触摸抬升不会覆盖行首内距公开变量）', () => {
    const el = new OASAnchor()
    document.body.appendChild(el)
    const css = readShadowStyleText(el.shadowRoot!)
    const coarse = css.slice(css.indexOf('@media (pointer: coarse)'), css.indexOf('@media (forced-colors'))
    expect(coarse).toContain("[part='link']")
    expect(coarse, '触摸块内不得出现 padding 声明以避免覆盖行首内距变量').not.toContain('padding')
    el.remove()
  })

  // happy-dom 实测：可解析宿主直接设置的字面量自定义属性（设 20px → computed 20px），
  // 但不解析嵌套 var() 回退（未设变量时 computed 为空串）——缺省 8/8/12px 的计算值
  // 逐像素复核放在真浏览器（用户视角验证门禁），此处断言变量确实接到行首内距链路。
  it('宿主设 --oas-anchor-link-padding-inline-start: 20px 时行首内距解析为 20px', () => {
    const el = new OASAnchor()
    el.setAttribute('items', ITEMS)
    el.style.setProperty('--oas-anchor-link-padding-inline-start', '20px')
    document.body.appendChild(el)
    const link = el.shadowRoot!.querySelector<HTMLElement>('[part="link"]')!
    expect(getComputedStyle(link).paddingInlineStart).toBe('20px')
    el.remove()
  })
})

describe('size 别名等价（anchor）', () => {
  it('sm/md/lg 切换相同档位 class', () => {
    const el = mount({ size: 'sm' })
    const nav = el.shadowRoot!.querySelector('nav')!
    expect(nav.classList.contains('size-small')).toBe(true)
    el.setAttribute('size', 'lg')
    expect(nav.classList.contains('size-large')).toBe(true)
    expect(nav.classList.contains('size-small')).toBe(false)
    el.setAttribute('size', 'md')
    expect([nav.classList.contains('size-small'), nav.classList.contains('size-large')]).toEqual([false, false])
    el.remove()
  })
})
