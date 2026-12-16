import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resolveSheetMaxHeightPx } from './sheet-max-height.js'

const CSS_VAR = '--oas-test-sheet-max-height'

function stubInnerHeight(height: number): () => void {
  const original = window.innerHeight
  window.innerHeight = height
  return () => {
    window.innerHeight = original
  }
}

interface ProbeLayoutStub {
  computedHeight?: string
  computedMaxHeight?: string
  offsetHeight?: number
  rectHeight?: number
}

/** 只替换目标 sheet 的 computed maxHeight / 自定义属性（可选探针 computed height/maxHeight），其余元素走真实 getComputedStyle */
function mockComputed(sheet: HTMLElement, maxHeight: string, customVar = '', probeLayout?: ProbeLayoutStub): void {
  const real = window.getComputedStyle.bind(window)
  vi.spyOn(window, 'getComputedStyle').mockImplementation((target, pseudo) => {
    if (target === sheet) {
      return {
        maxHeight,
        length: 0,
        getPropertyValue: (name: string) => (name === CSS_VAR ? customVar : ''),
      } as unknown as CSSStyleDeclaration
    }
    if (
      probeLayout &&
      (probeLayout.computedHeight !== undefined || probeLayout.computedMaxHeight !== undefined) &&
      target instanceof HTMLElement &&
      target.hasAttribute('data-oas-sheet-probe')
    ) {
      return {
        height: probeLayout.computedHeight ?? '100000px',
        maxHeight: probeLayout.computedMaxHeight ?? target.style.maxHeight,
      } as CSSStyleDeclaration
    }
    return real(target, pseudo ?? undefined)
  })
}

/** 模拟真实布局引擎：按选择器给探针返回指定高度（默认 0 = happy-dom 无布局） */
function stubProbeHeight(height: number | ((probe: HTMLElement) => number)): void {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const h = this.hasAttribute('data-oas-sheet-probe') ? (typeof height === 'function' ? height(this) : height) : 0
    return { height: h, width: 0, top: 0, left: 0, right: 0, bottom: 0, x: 0, y: 0, toJSON: () => ({}) } as DOMRect
  })
}

/** 模拟探针的 offsetHeight / rect 读数（computed height 经 mockComputed 的 probeLayout 注入） */
function stubProbeLayout(layout: ProbeLayoutStub): void {
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this.hasAttribute('data-oas-sheet-probe') ? (layout.offsetHeight ?? 0) : 0
  })
  stubProbeHeight(layout.rectHeight ?? 0)
}

describe('shared/sheet-max-height：浮层声明上限解析', () => {
  let restoreInnerHeight: () => void
  let host: HTMLElement
  let sheet: HTMLElement

  beforeEach(() => {
    document.body.innerHTML = ''
    restoreInnerHeight = stubInnerHeight(800)
    host = document.createElement('div')
    sheet = document.createElement('div')
    sheet.className = 'sheet'
    host.appendChild(sheet)
    document.body.appendChild(host)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    restoreInnerHeight()
    document.body.innerHTML = ''
  })

  it('computed 为 none 或空串：返回 null（无声明上限，仅按可视带收紧）', () => {
    mockComputed(sheet, 'none', 'none')
    expect(resolveSheetMaxHeightPx(sheet, CSS_VAR, 0.8)).toBeNull()

    mockComputed(sheet, '', '')
    expect(resolveSheetMaxHeightPx(sheet, CSS_VAR, 0.8)).toBeNull()
  })

  it('纯 px：直接解析数值（含 0px 与小数）', () => {
    mockComputed(sheet, '300px', '300px')
    expect(resolveSheetMaxHeightPx(sheet, CSS_VAR, 0.8)).toBe(300)

    mockComputed(sheet, '0px', '0px')
    expect(resolveSheetMaxHeightPx(sheet, CSS_VAR, 0.8)).toBe(0)

    mockComputed(sheet, '320.5px', '320.5px')
    expect(resolveSheetMaxHeightPx(sheet, CSS_VAR, 0.8)).toBe(320.5)
  })

  it('纯 %：按布局视口高折算（Chromium 对 max-height 百分比保留 %）', () => {
    mockComputed(sheet, '50%', '50%')
    expect(resolveSheetMaxHeightPx(sheet, CSS_VAR, 0.8)).toBe(400)

    mockComputed(sheet, '37.5%', '37.5%')
    expect(resolveSheetMaxHeightPx(sheet, CSS_VAR, 0.85)).toBe(300)
  })

  it('calc(50% - 50px)：有布局时优先用同 shadow 探针精确求值，且探针不挂进 sheet 内部、用完即删', () => {
    mockComputed(sheet, 'calc(50% - 50px)', 'calc(50% - 50px)')
    const seen: Array<{ parent: Node | null; insideSheet: boolean; maxHeight: string; cssText: string }> = []
    stubProbeHeight((probe) => {
      seen.push({
        parent: probe.parentNode,
        insideSheet: sheet.contains(probe),
        maxHeight: probe.style.maxHeight,
        cssText: probe.style.cssText,
      })
      return 350
    })

    expect(resolveSheetMaxHeightPx(sheet, CSS_VAR, 0.8)).toBe(350)
    expect(seen.length).toBe(1)
    expect(seen[0]!.parent).toBe(host)
    expect(seen[0]!.insideSheet, 'sheet 自带 transform/flex，探针不得挂进 sheet 内').toBe(false)
    expect(seen[0]!.maxHeight).toBe('calc(50% - 50px)')
    expect(seen[0]!.cssText).toContain('position: fixed')
    expect(seen[0]!.cssText).toContain('visibility: hidden')
    expect(seen[0]!.cssText).toContain('pointer-events: none')
    expect(seen[0]!.cssText).toContain('height: 100000px')
    expect(host.querySelectorAll('[data-oas-sheet-probe]').length, '探针用完必须移除').toBe(0)
  })

  it('calc 双项直解（无布局回退）：% ± px、px + px、% + %，负值钳到 0', () => {
    stubProbeHeight(0)
    const cases: Array<[string, number]> = [
      ['calc(50% - 50px)', 350],
      ['calc(50% + 20px)', 420],
      ['calc(100px + 50px)', 150],
      ['calc(200px - 50px)', 150],
      ['calc(30% + 20%)', 400],
      ['calc(60% - 10%)', 400],
      ['calc(20px + 30%)', 260],
      ['calc(50% - 1000px)', 0],
    ]
    for (const [expr, expected] of cases) {
      mockComputed(sheet, expr, expr)
      expect(resolveSheetMaxHeightPx(sheet, CSS_VAR, 0.8), expr).toBe(expected)
    }
  })

  it('clamp(200px, 60%, 500px)：有布局时按浏览器求值（480），无布局 + 显式变量时返回 null 绝不放大', () => {
    mockComputed(sheet, 'clamp(200px, 60%, 500px)', 'clamp(200px, 60%, 500px)')
    stubProbeHeight(480)
    expect(resolveSheetMaxHeightPx(sheet, CSS_VAR, 0.8)).toBe(480)

    vi.restoreAllMocks()
    mockComputed(sheet, 'clamp(200px, 60%, 500px)', 'clamp(200px, 60%, 500px)')
    stubProbeHeight(0)
    expect(resolveSheetMaxHeightPx(sheet, CSS_VAR, 0.8), '无布局无法求值时不得回退 0.8*800=640').toBeNull()
    expect(resolveSheetMaxHeightPx(sheet, CSS_VAR, 0.85), '无布局无法求值时不得回退 0.85*800=680').toBeNull()
  })

  it('无布局 + 显式变量 + 不可直解表达式：返回 null（只按可视带收紧，不猜比例放大）', () => {
    mockComputed(sheet, 'calc(1rem + 2px)', 'calc(1rem + 2px)')
    stubProbeHeight(0)
    expect(resolveSheetMaxHeightPx(sheet, CSS_VAR, 0.8)).toBeNull()
  })

  it('无布局 + 未设自定义变量：不可直解表达式回退 innerHeight * fallbackRatio', () => {
    mockComputed(sheet, 'min(80dvh, 100vw)', '')
    stubProbeHeight(0)
    expect(resolveSheetMaxHeightPx(sheet, CSS_VAR, 0.8)).toBe(640)
    expect(resolveSheetMaxHeightPx(sheet, CSS_VAR, 0.85)).toBe(680)
  })

  it('无布局 + 视口单位（vh / dvh）：按布局视口折算（覆盖测试环境不解析 dvh 的场景）', () => {
    stubProbeHeight(0)
    mockComputed(sheet, '70dvh', '70dvh')
    expect(resolveSheetMaxHeightPx(sheet, CSS_VAR, 0.85)).toBe(560)

    mockComputed(sheet, '50vh', '50vh')
    expect(resolveSheetMaxHeightPx(sheet, CSS_VAR, 0.85)).toBe(400)
  })

  it('探针测量抛错：finally 仍移除探针并走回退，不向外抛错', () => {
    mockComputed(sheet, 'calc(50% - 50px)', 'calc(50% - 50px)')
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.hasAttribute('data-oas-sheet-probe')) throw new Error('layout unavailable')
      return { height: 0 } as DOMRect
    })
    expect(resolveSheetMaxHeightPx(sheet, CSS_VAR, 0.8)).toBe(350)
    expect(host.querySelectorAll('[data-oas-sheet-probe]').length).toBe(0)
  })

  it('SSR 运行段（__OAS_SSR__）：不挂探针、不读 computed，直接返回布局视口 × fallbackRatio', () => {
    ;(window as Window & { __OAS_SSR__?: boolean }).__OAS_SSR__ = true
    const csSpy = vi.spyOn(window, 'getComputedStyle')
    try {
      expect(resolveSheetMaxHeightPx(sheet, CSS_VAR, 0.8)).toBe(640)
      expect(csSpy).not.toHaveBeenCalled()
      expect(host.querySelectorAll('[data-oas-sheet-probe]').length).toBe(0)
    } finally {
      delete (window as Window & { __OAS_SSR__?: boolean }).__OAS_SSR__
    }
  })

  it('探针优先读 computed height（布局 px），不采用祖先 scale/zoom 缩放后的视觉 rect 高度', () => {
    const expr = 'calc(50% - 50.5px)'
    // 布局高 449.5px，祖先 scale(0.8) 下 getBoundingClientRect 返回视觉高 359.6px
    mockComputed(sheet, expr, expr, { computedHeight: '449.5px' })
    stubProbeLayout({ offsetHeight: 450, rectHeight: 359.6 })
    expect(resolveSheetMaxHeightPx(sheet, CSS_VAR, 0.8)).toBe(449.5)
  })

  it('纯 % 在有布局能力时走探针按真实包含块求值（非视口包含块不按 window.innerHeight 折算）', () => {
    // 布局视口 800（50% = 400），但 transform 祖先包含块高 500（50% = 250）
    mockComputed(sheet, '50%', '50%', { computedHeight: '250px' })
    stubProbeLayout({ offsetHeight: 250, rectHeight: 200 })
    expect(resolveSheetMaxHeightPx(sheet, CSS_VAR, 0.8)).toBe(250)
  })

  it('探针 computed height 不可用时回退 offsetHeight（整数布局 px），再回退 rect', () => {
    const expr = 'calc(50% - 50.5px)'
    mockComputed(sheet, expr, expr, { computedHeight: 'auto' })
    stubProbeLayout({ offsetHeight: 450, rectHeight: 359.6 })
    expect(resolveSheetMaxHeightPx(sheet, CSS_VAR, 0.8)).toBe(450)

    vi.restoreAllMocks()
    mockComputed(sheet, expr, expr, { computedHeight: '100000px' })
    stubProbeLayout({ offsetHeight: 0, rectHeight: 359.6 })
    expect(
      resolveSheetMaxHeightPx(sheet, CSS_VAR, 0.8),
      'computed 停留在未夹取哨兵值且 offsetHeight=0 时末位回退 rect',
    ).toBe(359.6)
  })

  it('夹取到 0px：小包含块下 calc(50% - 1000px) / min(0px, 50%) 返回 0，不回退视口折算放大', () => {
    // 视口 3000（若误落回视口直解，calc(50% - 1000px) 会放大成 500），真实包含块夹取为 0
    restoreInnerHeight()
    restoreInnerHeight = stubInnerHeight(3000)
    mockComputed(sheet, 'calc(50% - 1000px)', 'calc(50% - 1000px)', { computedHeight: '0px' })
    stubProbeLayout({ offsetHeight: 0, rectHeight: 0 })
    expect(resolveSheetMaxHeightPx(sheet, CSS_VAR, 0.8)).toBe(0)

    vi.restoreAllMocks()
    mockComputed(sheet, 'min(0px, 50%)', 'min(0px, 50%)', { computedHeight: '0px' })
    stubProbeLayout({ offsetHeight: 0, rectHeight: 0 })
    expect(resolveSheetMaxHeightPx(sheet, CSS_VAR, 0.8)).toBe(0)

    vi.restoreAllMocks()
    // 未设自定义变量时同样不得回退 3000 * 0.8 = 2400
    mockComputed(sheet, 'clamp(0px, 50% - 1000px, 100px)', '', { computedHeight: '0px' })
    stubProbeLayout({ offsetHeight: 0, rectHeight: 0 })
    expect(resolveSheetMaxHeightPx(sheet, CSS_VAR, 0.8)).toBe(0)
  })

  it('computed height 不可读但探针布局读数为 0（真实夹取到 0）：采信 offsetHeight / rect 的 0', () => {
    mockComputed(sheet, 'calc(50% - 1000px)', 'calc(50% - 1000px)', { computedHeight: 'auto' })
    stubProbeLayout({ offsetHeight: 0, rectHeight: 0 })
    expect(resolveSheetMaxHeightPx(sheet, CSS_VAR, 0.8)).toBe(0)
  })

  it('超大上限：calc(100000px) / calc(120000px) 不被探针期望高度哨兵误杀（含未设自定义变量）', () => {
    mockComputed(sheet, 'calc(100000px)', 'calc(100000px)', {
      computedHeight: '100000px',
      computedMaxHeight: '100000px',
    })
    stubProbeLayout({ offsetHeight: 100000, rectHeight: 100000 })
    expect(resolveSheetMaxHeightPx(sheet, CSS_VAR, 0.8)).toBe(100000)

    vi.restoreAllMocks()
    // 未设自定义变量时也不得落回 800 * 0.8 = 640
    mockComputed(sheet, 'calc(100000px)', '', { computedHeight: '100000px', computedMaxHeight: '100000px' })
    stubProbeLayout({ offsetHeight: 100000, rectHeight: 100000 })
    expect(resolveSheetMaxHeightPx(sheet, CSS_VAR, 0.8)).toBe(100000)

    vi.restoreAllMocks()
    // 声明上限高于探针期望高度：computed max-height 已解析为 120000px 时返回精确解析值 120000，不截断为探针满高
    mockComputed(sheet, 'calc(120000px)', 'calc(120000px)', {
      computedHeight: '100000px',
      computedMaxHeight: '120000px',
    })
    stubProbeLayout({ offsetHeight: 100000, rectHeight: 100000 })
    expect(resolveSheetMaxHeightPx(sheet, CSS_VAR, 0.8)).toBe(120000)

    vi.restoreAllMocks()
    // 任意更大纯 px 上限（250000px）同样不被 100000px 探针基准高截断，且无需读布局 rect
    const rectSpy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect')
    mockComputed(sheet, 'calc(250000px)', 'calc(250000px)', {
      computedHeight: '100000px',
      computedMaxHeight: '250000px',
    })
    stubProbeLayout({ offsetHeight: 100000, rectHeight: 100000 })
    expect(resolveSheetMaxHeightPx(sheet, CSS_VAR, 0.8)).toBe(250000)
    expect(rectSpy).not.toHaveBeenCalled()
  })

  it('不定高包含块 %（探针 computed max-height 为 none）：声明未夹取，不采信探针残留读数，走既有安全回退', () => {
    mockComputed(sheet, '50%', '50%', {
      computedHeight: '100000px',
      computedMaxHeight: 'none',
      offsetHeight: 250,
      rectHeight: 200,
    })
    stubProbeLayout({ offsetHeight: 250, rectHeight: 200 })
    expect(resolveSheetMaxHeightPx(sheet, CSS_VAR, 0.8)).toBe(400)

    vi.restoreAllMocks()
    mockComputed(sheet, 'clamp(200px, 50%, 500px)', 'clamp(200px, 50%, 500px)', {
      computedHeight: '100000px',
      computedMaxHeight: 'none',
    })
    stubProbeLayout({ offsetHeight: 0, rectHeight: 0 })
    expect(resolveSheetMaxHeightPx(sheet, CSS_VAR, 0.8), '无法直解且未夹取时不得放大为 640').toBeNull()
  })

  it('CSS-wide keyword（initial / inherit / unset / revert / revert-layer）不挂探针，显式变量返回 null', () => {
    let probeReads = 0
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.hasAttribute('data-oas-sheet-probe')) probeReads++
      return { height: 0 } as DOMRect
    })
    for (const keyword of ['initial', 'inherit', 'unset', 'revert', 'revert-layer']) {
      mockComputed(sheet, keyword, keyword)
      expect(resolveSheetMaxHeightPx(sheet, CSS_VAR, 0.8), keyword).toBeNull()
    }
    expect(probeReads, 'CSS-wide keyword 不得挂载探针').toBe(0)
  })
})
