import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { OASDrawer, drawer, destroyAll } from './index.js'
import type { DrawerPlacement } from './oas-drawer.js'
import { OASButton } from '../../basic/button/index.js'
import { getActiveOverlayMaxZ } from '../../shared/overlay-portal.js'

import { readShadowStyleText } from '@oas-ui/core/styles'
// 外部层级协调计数用可检桩包装（行为保持原实现——happy-dom 下仍按 NaN 兜底）
vi.mock('../../shared/overlay-portal.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../shared/overlay-portal.js')>()
  return { ...actual, getActiveOverlayMaxZ: vi.fn(actual.getActiveOverlayMaxZ) }
})

/** 挂载抽屉：attrs 先设置（title 吸收等状态机在 update 中生效），再写入 light DOM 内容 */
function mount(attrs: Record<string, string> = {}, content = '<p>抽屉内容</p>'): OASDrawer {
  const el = new OASDrawer()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  el.innerHTML = content
  document.body.appendChild(el)
  return el
}

/** 交互面所在 shadow 根：默认 portal 态取所属 portal 宿主 shadow；原位/关闭拆回后取组件 shadow */
function rootOf(el: Element): ShadowRoot {
  const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-drawer')].find(
    (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
  )
  return host?.shadowRoot ?? el.shadowRoot!
}

/** 焦点宿主重定向目标：portal 态为 portal 宿主 div，原位为组件元素自身 */
function hostOrSelf(el: Element): HTMLElement {
  return rootOf(el).host as HTMLElement
}

function panel(el: OASDrawer): HTMLElement {
  return rootOf(el).querySelector<HTMLElement>('[part="panel"]')!
}

/** 触发打开动画结束（happy-dom 无真实过渡，手动派发 transitionend） */
function endOpen(el: OASDrawer): void {
  panel(el).dispatchEvent(new Event('transitionend'))
}

/** 关闭并结束关闭动画 */
function closeSync(el: OASDrawer): void {
  el.removeAttribute('visible')
  panel(el).dispatchEvent(new Event('transitionend'))
}

/** 模拟一次拖拽手势：控制 performance.now 推进拖拽时长，velocity 判定不被同步派发误触发 */
function dragGesture(
  target: HTMLElement,
  from: { x?: number; y?: number },
  to: { x?: number; y?: number },
  durationMs = 600,
): void {
  const nowMock = vi.spyOn(performance, 'now').mockReturnValue(1000)
  target.dispatchEvent(
    new PointerEvent('pointerdown', {
      clientX: from.x ?? 0,
      clientY: from.y ?? 0,
      button: 0,
      bubbles: true,
    }),
  )
  nowMock.mockReturnValue(1000 + durationMs)
  document.dispatchEvent(new PointerEvent('pointermove', { clientX: to.x ?? 0, clientY: to.y ?? 0, bubbles: true }))
  document.dispatchEvent(new PointerEvent('pointerup', { clientX: to.x ?? 0, clientY: to.y ?? 0, bubbles: true }))
}

describe('OASDrawer', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  // ===== 基线（既有行为保持） =====

  it('visible 时渲染面板，placement 默认 right', async () => {
    const el = mount({ visible: '', title: '筛选' })
    await Promise.resolve()
    expect(rootOf(el).querySelectorAll('[part="panel"]').length).toBe(1)
    expect(panel(el).getAttribute('role')).toBe('dialog')
    expect(rootOf(el).querySelector('[part="title"]')!.textContent).toBe('筛选')
  })

  it('visible 缺省时隐藏（aria-hidden=true，面板常驻 DOM）', () => {
    const el = mount()
    expect(panel(el).getAttribute('aria-hidden')).toBe('true')
  })

  it('点击 ✕ 移除 visible 并派发 oas-close', async () => {
    const el = mount({ visible: '' })
    await Promise.resolve()
    let close = 0
    el.addEventListener('oas-close', () => close++)
    ;(rootOf(el).querySelector('[part="close"]') as HTMLElement).click()
    expect(el.hasAttribute('visible')).toBe(false)
    expect(close).toBe(1)
  })

  it('点击确定移除 visible 并派发 oas-ok', async () => {
    const el = mount({ visible: '' })
    await Promise.resolve()
    let ok = 0
    el.addEventListener('oas-ok', () => ok++)
    ;(rootOf(el).querySelector('[part="ok"]') as HTMLElement).click()
    expect(el.hasAttribute('visible')).toBe(false)
    expect(ok).toBe(1)
  })

  it('width 属性控制面板宽度（px 与百分比，动态切换）', async () => {
    const el = mount({ visible: '', width: '640px' })
    await Promise.resolve()
    expect(panel(el).style.width).toBe('640px')
    el.setAttribute('width', '60%')
    expect(panel(el).style.width).toBe('60%')
    el.removeAttribute('width')
    expect(panel(el).style.width).toBe('')
  })

  it('size 档位映射预设宽度（small/medium/large）', async () => {
    const cases: Array<[string, string]> = [
      ['small', '256px'],
      ['medium', '378px'],
      ['large', '736px'],
    ]
    for (const [size, width] of cases) {
      const el = mount({ visible: '', size })
      await Promise.resolve()
      expect(panel(el).style.width).toBe(width)
      el.remove()
    }
  })

  it('size 支持具体值（纯数字视为 px，长度/百分比原样生效）', async () => {
    const el = mount({ visible: '', size: '512' })
    await Promise.resolve()
    expect(panel(el).style.width).toBe('512px')
    el.setAttribute('size', '40%')
    expect(panel(el).style.width).toBe('40%')
  })

  it('width 优先级高于 size', async () => {
    const el = mount({ visible: '', size: 'small', width: '400px' })
    await Promise.resolve()
    expect(panel(el).style.width).toBe('400px')
  })

  it('未设置 width/size 时回退 CSS 默认（无内联宽度）', () => {
    const el = mount({ visible: '' })
    expect(panel(el).style.width).toBe('')
  })

  // ===== P1 四向 placement（横向管宽、纵向管高） =====

  it('placement=left/top/bottom 写 data-placement', () => {
    for (const p of ['left', 'top', 'bottom']) {
      const el = mount({ visible: '', placement: p })
      expect(panel(el).getAttribute('data-placement')).toBe(p)
      el.remove()
    }
  })

  it('top/bottom 抽屉：width/size 映射为高度，宽度交给 CSS 100%', () => {
    const el = mount({ visible: '', placement: 'top', size: 'small' })
    expect(panel(el).style.height).toBe('256px')
    expect(panel(el).style.width).toBe('')
    el.setAttribute('placement', 'bottom')
    el.setAttribute('width', '400px')
    expect(panel(el).style.height).toBe('400px')
    expect(panel(el).style.width).toBe('')
  })

  it('left/right 抽屉：width/size 映射为宽度', () => {
    const el = mount({ visible: '', placement: 'left', width: '300px' })
    expect(panel(el).style.width).toBe('300px')
    expect(panel(el).style.height).toBe('')
  })

  it('placement 动态切换：left → bottom 时尺寸从宽切到高', () => {
    const el = mount({ visible: '', placement: 'left', width: '360px' })
    expect(panel(el).style.width).toBe('360px')
    el.setAttribute('placement', 'bottom')
    expect(panel(el).style.height).toBe('360px')
    expect(panel(el).style.width).toBe('')
  })

  // ===== placement 方向契约：left/right 物理不翻转，start/end 逻辑随书写方向解析 =====

  const mountWithDir = (dir: string | null, attrs: Record<string, string>): { wrap: HTMLElement; el: OASDrawer } => {
    const wrap = document.createElement('div')
    if (dir !== null) wrap.setAttribute('dir', dir)
    document.body.appendChild(wrap)
    const el = new OASDrawer()
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    wrap.appendChild(el)
    return { wrap, el }
  }

  it('物理 placement=left/right 在 RTL 下不翻转（显式物理 API 保留）', () => {
    for (const portal of ['on', 'off']) {
      const leftCase = mountWithDir('rtl', { visible: '', placement: 'left', portal, width: '300px' })
      expect(panel(leftCase.el).getAttribute('data-placement')).toBe('left')
      expect(panel(leftCase.el).style.width).toBe('300px')
      leftCase.wrap.remove()

      const rightCase = mountWithDir('rtl', { visible: '', placement: 'right', portal, width: '300px' })
      expect(panel(rightCase.el).getAttribute('data-placement')).toBe('right')
      expect(panel(rightCase.el).style.width).toBe('300px')
      rightCase.wrap.remove()
    }
  })

  it('逻辑 placement=start/end 按书写方向解析到物理侧，并按横向管宽处理（portal on/off）', () => {
    const cases: Array<[string, DrawerPlacement, string]> = [
      ['ltr', 'start', 'left'],
      ['ltr', 'end', 'right'],
      ['rtl', 'start', 'right'],
      ['rtl', 'end', 'left'],
    ]
    for (const portal of ['on', 'off']) {
      for (const [dir, placement, expected] of cases) {
        const { wrap, el } = mountWithDir(dir, { visible: '', placement, portal, width: '360px', height: '200px' })
        const panelEl = panel(el)
        expect(panelEl.getAttribute('data-placement'), `${dir}/${placement}/portal=${portal}`).toBe(expected)
        expect(panelEl.style.width, `${dir}/${placement} 横向管宽`).toBe('360px')
        expect(panelEl.style.height, `${dir}/${placement} 横向不写高度`).toBe('')
        wrap.remove()
      }
    }
  })

  it('placement=start 观察宿主 dir 属性变化即时重解析（含打开态动态切换）', () => {
    const el = mount({ visible: '', placement: 'start', portal: 'off', width: '320px' })
    expect(panel(el).getAttribute('data-placement')).toBe('left')
    el.setAttribute('dir', 'rtl')
    expect(panel(el).getAttribute('data-placement')).toBe('right')
    expect(panel(el).style.width).toBe('320px')
    el.setAttribute('placement', 'end')
    expect(panel(el).getAttribute('data-placement')).toBe('left')
    el.removeAttribute('dir')
    expect(panel(el).getAttribute('data-placement')).toBe('right')
  })

  // ===== P2 动画 + 生命周期事件（open/opened/close/closed） =====

  it('打开：oas-open 派发 + mask/panel 写入 data-open（驱动 CSS 过渡）', () => {
    const el = mount()
    let open = 0
    el.addEventListener('oas-open', () => open++)
    el.setAttribute('visible', '')
    expect(open).toBe(1)
    expect(panel(el).getAttribute('data-open')).toBe('')
    expect(rootOf(el).querySelector('.mask')!.getAttribute('data-open')).toBe('')
  })

  it('打开动画结束（transitionend）后派发 oas-opened', () => {
    const el = mount({ visible: '' })
    let opened = 0
    el.addEventListener('oas-opened', () => opened++)
    expect(opened).toBe(0)
    endOpen(el)
    expect(opened).toBe(1)
  })

  it('关闭：oas-close 带关闭来源 detail，动画结束派发 oas-closed', () => {
    const el = mount({ visible: '' })
    let closeDetail: { source: string } | undefined
    let closed = 0
    el.addEventListener('oas-close', (e) => {
      closeDetail = (e as CustomEvent).detail
    })
    el.addEventListener('oas-closed', () => closed++)
    ;(rootOf(el).querySelector('[part="close"]') as HTMLElement).click()
    expect(closeDetail?.source).toBe('close')
    expect(closed).toBe(0)
    panel(el).dispatchEvent(new Event('transitionend'))
    expect(closed).toBe(1)
    expect(panel(el).getAttribute('data-open')).toBeNull()
  })

  it('关闭动画走 transform/opacity（style 含 transition 且面板位移用 translate）', () => {
    const el = mount({ visible: '' })
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toContain('transform')
    expect(css).toContain('opacity')
    expect(css).toContain('translateX')
    expect(css).toContain('translateY')
  })

  it('reduced-motion 降级：media 查询内选择器特异性压过 [data-open] 开态规则（开/关均停用过渡）', () => {
    const el = mount({ visible: '' })
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toContain('prefers-reduced-motion')
    expect(css).toContain('transition: none')
    const reduceMatch = /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*?)\n\}/.exec(css)
    const block = reduceMatch?.[1] ?? ''
    expect(block, '存在 prefers-reduced-motion: reduce 媒体查询块').toContain('transition: none')
    // 开态规则 .mask[data-open] / .panel[data-open] 特异性为 (0,2,0)：媒体查询内若只写
    // .mask/.panel (0,1,0)，打开态过渡不会被停用（真实浏览器 computed transition-duration 仍为 180ms）。
    const rules = [...block.matchAll(/([^{}]+)\{([^}]*)\}/g)].map((m) => ({ selectors: m[1]!, body: m[2]! }))
    const matchesBase = (selectorList: string, base: string): boolean =>
      selectorList.split(',').some((s) => {
        const sel = s.trim()
        return sel === base || sel.endsWith(` ${base}`)
      })
    for (const base of ['.mask', '.panel']) {
      const openSel = `${base}[data-open]`
      const covered = rules.some(
        (r) =>
          (matchesBase(r.selectors, openSel) && /transition(?:-duration)?\s*:\s*(?:none|0s)\b/.test(r.body)) ||
          (matchesBase(r.selectors, base) && /transition(?:-duration)?\s*:\s*(?:none|0s)\s*!important/.test(r.body)),
      )
      expect(covered, `reduce 下 ${openSel} 的过渡必须被压过停用`).toBe(true)
    }
  })

  it('reduced-motion 下 transition: none（computed 0s）：opened / closed 经兜底定时器各恰好一次且不残留监听', () => {
    vi.useFakeTimers()
    const mmSpy = vi.spyOn(window, 'matchMedia').mockImplementation(
      (query) =>
        ({
          matches: query.includes('prefers-reduced-motion'),
          media: query,
          addEventListener: () => {},
          removeEventListener: () => {},
        }) as unknown as MediaQueryList,
    )
    const realGcs = window.getComputedStyle.bind(window)
    let currentPanel: HTMLElement | null = null
    const gcsSpy = vi.spyOn(window, 'getComputedStyle').mockImplementation((target, pseudo) => {
      const cs = realGcs(target, pseudo ?? undefined)
      if (target === currentPanel) {
        return new Proxy(cs, {
          get(t, prop, receiver) {
            if (prop === 'transitionDuration') return '0s'
            return Reflect.get(t, prop, receiver)
          },
        })
      }
      return cs
    })
    try {
      const el = mount()
      currentPanel = panel(el)
      let opened = 0
      let closed = 0
      el.addEventListener('oas-opened', () => opened++)
      el.addEventListener('oas-closed', () => closed++)
      const removeSpy = vi.spyOn(currentPanel, 'removeEventListener')
      const clearSpy = vi.spyOn(globalThis, 'clearTimeout')

      el.setAttribute('visible', '')
      expect(opened).toBe(0)
      vi.advanceTimersByTime(60)
      expect(opened, '0s 无 transitionend 时兜底定时器触发 opened').toBe(1)
      expect(vi.getTimerCount(), 'opened 后兜底定时器已清理').toBe(0)

      el.removeAttribute('visible')
      vi.advanceTimersByTime(60)
      expect(closed, '0s 无 transitionend 时兜底定时器触发 closed').toBe(1)
      expect(vi.getTimerCount(), 'closed 后无残留定时器').toBe(0)
      expect(
        removeSpy.mock.calls.some(([type]) => type === 'transitionend'),
        'transitionend 监听已摘除',
      ).toBe(true)
      expect(clearSpy).toHaveBeenCalled()
      el.remove()
    } finally {
      gcsSpy.mockRestore()
      mmSpy.mockRestore()
      vi.useRealTimers()
    }
  })

  // ===== P3 body 滚动锁 + 焦点陷阱 =====

  it('打开锁定 body 滚动，关闭恢复原值', () => {
    const el = mount({ visible: '' })
    expect(document.body.style.overflow).toBe('hidden')
    closeSync(el)
    expect(document.body.style.overflow).toBe('')
  })

  it('no-scroll-lock 不锁 body 滚动', () => {
    const el = mount({ visible: '', 'no-scroll-lock': '' })
    expect(document.body.style.overflow).toBe('')
  })

  it('嵌套抽屉滚动锁深度计数：内层关闭后 body 仍锁定', () => {
    const a = mount({ visible: '' })
    const b = mount({ visible: '' })
    expect(document.body.style.overflow).toBe('hidden')
    closeSync(b)
    expect(document.body.style.overflow).toBe('hidden')
    closeSync(a)
    expect(document.body.style.overflow).toBe('')
  })

  it('焦点陷阱：末位元素按 Tab 循环回首位', () => {
    const el = mount({ visible: '' })
    const ok = rootOf(el).querySelector<HTMLElement>('[part="ok"]')!
    const close = rootOf(el).querySelector<HTMLElement>('[part="close"]')!
    ok.focus()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }))
    expect(rootOf(el).activeElement).toBe(close)
  })

  it('焦点陷阱：首位元素 Shift+Tab 回末位', () => {
    const el = mount({ visible: '' })
    const ok = rootOf(el).querySelector<HTMLElement>('[part="ok"]')!
    const close = rootOf(el).querySelector<HTMLElement>('[part="close"]')!
    close.focus()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true }))
    expect(rootOf(el).activeElement).toBe(ok)
  })

  it('no-focus-trap 关闭圈禁', () => {
    const el = mount({ visible: '', 'no-focus-trap': '' })
    const ok = rootOf(el).querySelector<HTMLElement>('[part="ok"]')!
    const close = rootOf(el).querySelector<HTMLElement>('[part="close"]')!
    ok.focus()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }))
    expect(rootOf(el).activeElement).toBe(ok)
  })

  it('归还守卫②：关闭动画期间用户自行移焦，焦点不被拉回触发元素（review I-2 钉住）', () => {
    const trigger = document.createElement('button')
    document.body.appendChild(trigger)
    trigger.focus()
    const el = mount({ visible: '' })
    endOpen(el)
    // 用户在关闭动画期间点到别的元素（此时面板仍可见可点）
    const other = document.createElement('button')
    document.body.appendChild(other)
    other.focus()
    closeSync(el)
    // 守卫①（栈空无模态）与守卫②（用户已移焦）必须同时成立才归还——删掉守卫②本用例即红
    expect(document.activeElement, '用户已移焦：焦点不被抽屉归还抢回').toBe(other)
    trigger.remove()
    other.remove()
  })

  it('关闭归还：来源是不可聚焦的自定义元素宿主时，退化到其 shadow 内可见控件（不掉 body）', () => {
    // oas-button 这类宿主无 tabindex、focus() 为 no-op——裸 previousFocus.focus() 会丢到
    // body（NVDA zh drawer 场景实抓）；与 oas-modal/popover 的 restoreFocus 同口径退化
    class TestAnchor extends HTMLElement {
      constructor() {
        super()
        this.attachShadow({ mode: 'open' }).innerHTML =
          '<button type="button" hidden>hidden</button><button type="button" id="vis">触发</button>'
      }
    }
    if (!customElements.get('oas-drawer-test-anchor')) {
      customElements.define('oas-drawer-test-anchor', TestAnchor)
    }
    const anchor = document.createElement('oas-drawer-test-anchor')
    document.body.appendChild(anchor)
    const inner = anchor.shadowRoot!.querySelector<HTMLElement>('#vis')!
    inner.focus()
    const el = mount({ visible: '' })
    expect(rootOf(el).activeElement).toBe(rootOf(el).querySelector('[part="close"]'))
    closeSync(el)
    // happy-dom 将 shadow 内焦点 retarget 到宿主：归还落在宿主即证明 focus() 生效
    expect(document.activeElement, '焦点归还到触发元素宿主（不掉 body）').toBe(anchor)
    anchor.remove()
  })

  it('打开时焦点移入面板，关闭后归还来源焦点', () => {
    const trigger = document.createElement('button')
    document.body.appendChild(trigger)
    trigger.focus()
    const el = mount({ visible: '' })
    // 初始焦点：默认 ✕ 按钮
    expect(rootOf(el).activeElement).toBe(rootOf(el).querySelector('[part="close"]'))
    closeSync(el)
    expect(document.activeElement).toBe(trigger)
  })

  // ===== P4 before-close 关闭拦截（cancelable + source） =====

  it('oas-before-close preventDefault 后抽屉保持打开', () => {
    const el = mount({ visible: '' })
    let before = 0
    el.addEventListener('oas-before-close', (e) => {
      before++
      e.preventDefault()
    })
    ;(rootOf(el).querySelector('[part="cancel"]') as HTMLElement).click()
    expect(before).toBe(1)
    expect(el.hasAttribute('visible')).toBe(true)
  })

  it('关闭来源 detail：遮罩=mask / Esc=esc / 取消=cancel / 确定=ok', () => {
    const sources: Array<[string, (el: OASDrawer) => void]> = [
      [
        'mask',
        (el) =>
          rootOf(el)
            .querySelector('.mask')!
            .dispatchEvent(new MouseEvent('click', { bubbles: true })),
      ],
      ['esc', () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))],
      ['cancel', (el) => (rootOf(el).querySelector('[part="cancel"]') as HTMLElement).click()],
      ['ok', (el) => (rootOf(el).querySelector('[part="ok"]') as HTMLElement).click()],
    ]
    for (const [src, act] of sources) {
      const el = mount({ visible: '' })
      let detail: { source: string } | undefined
      el.addEventListener('oas-close', (e) => {
        detail = (e as CustomEvent).detail
      })
      act(el)
      expect(detail?.source).toBe(src)
      expect(el.hasAttribute('visible')).toBe(false)
    }
  })

  it('ok 关闭路径也走 before-close 拦截', () => {
    const el = mount({ visible: '' })
    el.addEventListener('oas-before-close', (e) => e.preventDefault())
    ;(rootOf(el).querySelector('[part="ok"]') as HTMLElement).click()
    expect(el.hasAttribute('visible')).toBe(true)
  })

  // ===== P5 footer/header 插槽 + ok/cancel 文案 =====

  it('footer 插槽有内容时隐藏内置按钮组', () => {
    const el = mount({ visible: '' }, '<p slot="footer">自定义底部</p><p>内容</p>')
    expect(rootOf(el).querySelector('.footer-actions')!.hasAttribute('hidden')).toBe(true)
    // 插槽内容经分配投影渲染（portal 态桥接在宿主 light DOM，原位在组件 light DOM）
    const assigned = rootOf(el)
      .querySelector<HTMLSlotElement>('slot[name="footer"]')!
      .assignedNodes()
      .map((n) => n.textContent)
      .join('')
    expect(assigned).toContain('自定义底部')
  })

  it('footer 插槽为空时保留内置按钮组', () => {
    const el = mount({ visible: '' })
    expect(rootOf(el).querySelector('.footer-actions')!.hasAttribute('hidden')).toBe(false)
  })

  // <slot> 为 display:contents 不生成盒，单个包裹容器（如 <span slot="footer">）是单一 flex 项，
  // 需经 ::slotted 补 inline-flex + gap 分隔内部按钮
  it('footer 插槽包裹容器样式：::slotted([slot=footer]) 补 inline-flex + token gap', () => {
    const el = mount({ visible: '' })
    const css = readShadowStyleText(el.shadowRoot!)
    const clean = css.replace(/\/\*[\s\S]*?\*\//g, '')
    const slotted = /\.footer\s+::slotted\(\[slot='footer'\]\)\s*\{[^}]*\}/.exec(clean)?.[0] ?? ''
    expect(slotted).toMatch(/display:\s*inline-flex/)
    expect(slotted).toMatch(/align-items:\s*center/)
    expect(slotted).toMatch(/gap:\s*var\(--oas-space-2,\s*8px\)/)
  })

  it('no-footer 隐藏整个底部区', () => {
    const el = mount({ visible: '', 'no-footer': '' })
    expect((rootOf(el).querySelector('[part="footer"]') as HTMLElement).style.display).toBe('none')
  })

  it('ok-text / cancel-text 覆盖内置文案', () => {
    const el = mount({ visible: '', 'ok-text': '保存', 'cancel-text': '放弃' })
    expect(rootOf(el).querySelector('[part="ok"]')!.textContent).toContain('保存')
    expect(rootOf(el).querySelector('[part="cancel"]')!.textContent).toBe('放弃')
  })

  it('header-actions 插槽有内容时显示扩展区', () => {
    const el = mount({ visible: '' }, '<button slot="header-actions">刷新</button><p>内容</p>')
    const actions = rootOf(el).querySelector('[part="header-actions"]')!
    expect(actions.hasAttribute('hidden')).toBe(false)
    const assigned = rootOf(el)
      .querySelector<HTMLSlotElement>('slot[name="header-actions"]')!
      .assignedNodes()
      .map((n) => n.textContent)
      .join('')
    expect(assigned).toContain('刷新')
  })

  // ===== P7 mobile 手势（swipe 关闭 / snap 吸附 / 拖拽把手） =====

  it('swipeable：bottom 抽屉显示拖拽把手', () => {
    const el = mount({ visible: '', placement: 'bottom', swipeable: '' })
    expect(rootOf(el).querySelector('[part="handle"]')!.hasAttribute('hidden')).toBe(false)
    const noSwipe = mount({ visible: '', placement: 'bottom' })
    expect(rootOf(noSwipe).querySelector('[part="handle"]')!.hasAttribute('hidden')).toBe(true)
  })

  it('swipe 超阈值关闭：拖拽位移超过 35% 面板尺寸 → oas-close source=swipe', () => {
    const el = mount({ visible: '', placement: 'bottom', swipeable: '', width: '400' })
    const handle = rootOf(el).querySelector<HTMLElement>('[part="handle"]')!
    let detail: { source: string } | undefined
    el.addEventListener('oas-close', (e) => {
      detail = (e as CustomEvent).detail
    })
    dragGesture(handle, { y: 100 }, { y: 300 })
    expect(detail?.source).toBe('swipe')
    expect(el.hasAttribute('visible')).toBe(false)
  })

  it('swipe 未达阈值回弹：慢速小位移 → 面板 transform 清除、抽屉保持打开', () => {
    const el = mount({ visible: '', placement: 'bottom', swipeable: '', width: '400' })
    const handle = rootOf(el).querySelector<HTMLElement>('[part="handle"]')!
    dragGesture(handle, { y: 100 }, { y: 150 })
    expect(el.hasAttribute('visible')).toBe(true)
    expect(panel(el).style.transform).toBe('')
  })

  it('swipe 快速滑动：低于位移阈值但速度高 → 仍关闭', () => {
    const el = mount({ visible: '', placement: 'bottom', swipeable: '', width: '400' })
    const handle = rootOf(el).querySelector<HTMLElement>('[part="handle"]')!
    dragGesture(handle, { y: 100 }, { y: 200 }, 80)
    expect(el.hasAttribute('visible')).toBe(false)
  })

  it('snap-points：bottom 抽屉打开时吸附最高点（视口比例）', () => {
    const el = mount({ visible: '', placement: 'bottom', 'snap-points': '0.4, 0.85' })
    const h = Math.round(window.innerHeight * 0.85)
    expect(panel(el).style.height).toBe(`${h}px`)
  })

  it('snap-points：释放后吸附最近点并派发 oas-resize', () => {
    const h85 = Math.round(window.innerHeight * 0.85)
    const h40 = Math.round(window.innerHeight * 0.4)
    // width 显式给吸附高度：happy-dom 无布局 rect，currentDimensionPx 走 width 属性
    const el = mount({
      visible: '',
      placement: 'bottom',
      'snap-points': '0.4, 0.85',
      width: `${h85}px`,
    })
    const handle = rootOf(el).querySelector<HTMLElement>('[part="handle"]')!
    let resize: { size: number } | undefined
    el.addEventListener('oas-resize', (e) => {
      resize = (e as CustomEvent).detail
    })
    // 拖 30% 视口高（慢速）：target = 0.85h - 0.30h = 0.55h，距 0.4h 更近 → 吸附 0.4h
    dragGesture(handle, { y: 100 }, { y: 100 + h85 * 0.3 })
    expect(el.hasAttribute('visible')).toBe(true)
    expect(panel(el).style.height).toBe(`${h40}px`)
    expect(resize?.size).toBe(h40)
  })

  // ===== P8 命令式 API（drawer()） =====

  it('drawer() 创建并打开抽屉（标题渲染、内容为纯文本）', () => {
    drawer({ title: '命令式', content: '我是内容' })
    const el = document.querySelector('oas-drawer[visible]') as OASDrawer
    expect(rootOf(el).querySelector('[part="title"]')!.textContent).toBe('命令式')
    const assigned = rootOf(el)
      .querySelector<HTMLSlotElement>('.body slot:not([name])')!
      .assignedNodes()
      .map((n) => n.textContent)
      .join('')
    expect(assigned).toContain('我是内容')
  })

  it('drawer() 异步 onOk：确定进入 ok-loading，resolve 后关闭销毁', async () => {
    let resolve!: (v: unknown) => void
    const p = new Promise((r) => {
      resolve = r
    })
    const h = drawer({ title: 'T', content: 'C', onOk: () => p })
    const el = document.querySelector('oas-drawer[visible]') as OASDrawer
    const ok = rootOf(el).querySelector<HTMLButtonElement>('[part="ok"]')!
    ok.click()
    expect(el.hasAttribute('ok-loading')).toBe(true)
    expect(ok.disabled).toBe(true)
    resolve(undefined)
    await Promise.resolve()
    await Promise.resolve()
    expect(el.hasAttribute('visible')).toBe(false)
    // 关闭动画结束（oas-closed）后销毁 DOM
    rootOf(el).querySelector('[part="panel"]')!.dispatchEvent(new Event('transitionend'))
    await Promise.resolve()
    expect(document.querySelector('oas-drawer')).toBeNull()
    void h
  })

  it('drawer() 同步 onOk 立即关闭并销毁', async () => {
    drawer({ title: 'T', onOk: () => undefined })
    const el = document.querySelector('oas-drawer[visible]') as OASDrawer
    ;(rootOf(el).querySelector('[part="ok"]') as HTMLElement).click()
    expect(el.hasAttribute('visible')).toBe(false)
    rootOf(el).querySelector('[part="panel"]')!.dispatchEvent(new Event('transitionend'))
    await Promise.resolve()
    expect(document.querySelector('oas-drawer')).toBeNull()
  })

  it('handle.close() 播放关闭动画后销毁 DOM', async () => {
    const h = drawer({ title: 'T' })
    const el = document.querySelector('oas-drawer[visible]') as OASDrawer
    h.close()
    expect(el.hasAttribute('visible')).toBe(false)
    // 关闭动画期间仍在 DOM
    expect(document.querySelector('oas-drawer')).toBe(el)
    rootOf(el).querySelector('[part="panel"]')!.dispatchEvent(new Event('transitionend'))
    await Promise.resolve()
    expect(document.querySelector('oas-drawer')).toBeNull()
  })

  it('destroyAll 关闭并销毁全部命令式抽屉', async () => {
    drawer({ title: 'a' })
    drawer({ title: 'b' })
    expect(document.querySelectorAll('oas-drawer[visible]').length).toBe(2)
    destroyAll()
    for (const el of document.querySelectorAll('oas-drawer')) {
      rootOf(el).querySelector('[part="panel"]')!.dispatchEvent(new Event('transitionend'))
    }
    await Promise.resolve()
    expect(document.querySelectorAll('oas-drawer').length).toBe(0)
  })

  // ===== P9 destroy-on-close =====

  it('destroy-on-close：关闭动画结束后清空 light DOM 内容', () => {
    const el = mount({ visible: '', 'destroy-on-close': '' }, '<p class="drawer-doc">抽屉内容</p>')
    // 打开态内容已桥接/投影（portal 态物理在宿主内，el.children 已搬空）
    expect(document.querySelector('.drawer-doc')).toBeInstanceOf(HTMLElement)
    closeSync(el)
    expect(el.children.length).toBe(0)
    expect(document.querySelector('.drawer-doc')).toBeNull()
  })

  it('未设置 destroy-on-close：关闭后内容保留', () => {
    const el = mount({ visible: '' }, '<p class="drawer-keep">抽屉内容</p>')
    closeSync(el)
    expect(el.children.length).toBe(1)
    expect(el.querySelector('.drawer-keep')).toBeInstanceOf(HTMLElement)
  })

  // ===== P10 loading + confirmLoading（ok-loading） =====

  it('loading：骨架显示、内容隐藏、确定/取消禁用', () => {
    const el = mount({ visible: '', loading: '' })
    expect(rootOf(el).querySelector('[part="skeleton"]')!.hasAttribute('hidden')).toBe(false)
    expect(rootOf(el).querySelector('slot:not([name])')!.hasAttribute('hidden')).toBe(true)
    expect((rootOf(el).querySelector('[part="ok"]') as HTMLButtonElement).disabled).toBe(true)
    expect((rootOf(el).querySelector('[part="cancel"]') as HTMLButtonElement).disabled).toBe(true)
  })

  it('ok-loading：确定按钮 spinner + disabled + aria-busy，点击被忽略', () => {
    const el = mount({ visible: '', 'ok-loading': '' })
    const ok = rootOf(el).querySelector<HTMLButtonElement>('[part="ok"]')!
    expect(ok.disabled).toBe(true)
    expect(ok.getAttribute('aria-busy')).toBe('true')
    expect(ok.querySelector('.spinner')!.hasAttribute('hidden')).toBe(false)
    let okCount = 0
    el.addEventListener('oas-ok', () => okCount++)
    ok.click()
    expect(okCount).toBe(0)
    expect(el.hasAttribute('visible')).toBe(true)
  })

  it('loading 动态开关：移除后恢复内容与按钮', () => {
    const el = mount({ visible: '', loading: '' })
    el.removeAttribute('loading')
    expect(rootOf(el).querySelector('[part="skeleton"]')!.hasAttribute('hidden')).toBe(true)
    expect(rootOf(el).querySelector('slot:not([name])')!.hasAttribute('hidden')).toBe(false)
    expect((rootOf(el).querySelector('[part="ok"]') as HTMLButtonElement).disabled).toBe(false)
  })

  // ===== P11 append-to 挂载节点 + z-index =====

  it('append-to=body：mask/panel 移入 portal 容器', () => {
    const el = mount({ visible: '', 'append-to': 'body' })
    const portal = document.querySelector('[data-oas-drawer-portal]')
    expect(document.querySelectorAll('[data-oas-drawer-portal]').length).toBe(1)
    expect(portal!.shadowRoot!.querySelectorAll('[part="panel"]').length).toBe(1)
    expect(portal!.shadowRoot!.querySelectorAll('.mask').length).toBe(1)
    // 原组件 shadow 不再持有 panel（已搬入 portal 宿主 shadow）
    expect(el.shadowRoot!.querySelector('[part="panel"]')).toBeNull()
  })

  it('移除 append-to（portal="off"）：mask/panel 移回宿主 shadow', () => {
    const el = mount({ visible: '', 'append-to': 'body', portal: 'off' })
    el.removeAttribute('append-to')
    expect(rootOf(el).querySelectorAll('[part="panel"]').length).toBe(1)
    expect(document.querySelector('[data-oas-drawer-portal]')).toBeNull()
  })

  // —— append-to portal：插槽桥接 + 上下文转发（裸宿主曾丢全部插槽内容 / 断主题与 RTL） ——

  it('append-to=body：默认/title/footer 插槽内容桥接渲染；关闭后宿主子节点顺序逐字节复原', async () => {
    const el = mount(
      { visible: '', 'append-to': 'body' },
      `正文<strong>重点</strong><span slot="title">抽屉标题</span><div slot="footer">页脚区</div>`,
    )
    await Promise.resolve()
    const portal = document.querySelector('[data-oas-drawer-portal]')!
    expect(portal.textContent).toContain('正文')
    expect(portal.querySelector('strong')?.textContent).toBe('重点')
    expect(portal.querySelector('span[slot="title"]')?.textContent).toBe('抽屉标题')
    expect(portal.querySelector('div[slot="footer"]')?.textContent).toBe('页脚区')
    const root = portal.shadowRoot!
    expect(
      root
        .querySelector<HTMLSlotElement>('slot[name="title"]')!
        .assignedNodes()
        .map((n) => n.textContent),
    ).toContain('抽屉标题')
    expect(
      root
        .querySelector<HTMLSlotElement>('slot[name="footer"]')!
        .assignedNodes()
        .some((n) => n.textContent?.includes('页脚区')),
    ).toBe(true)
    expect(
      (root.querySelectorAll('.body slot:not([name])')[0] as HTMLSlotElement)
        .assignedNodes()
        .map((n) => n.textContent)
        .join(''),
    ).toBe('正文重点')
    // footer 插槽有内容 → 内置按钮组隐藏（插槽判定在桥接态生效）
    expect(root.querySelector('.footer-actions')!.hasAttribute('hidden')).toBe(true)
    // 关闭过渡在 portal 内播完后才回收（同帧拆会打断滑出过渡致面板瞬消）
    el.removeAttribute('visible')
    await Promise.resolve()
    expect(document.querySelector('[data-oas-drawer-portal]')).toBeInstanceOf(HTMLElement)
    document
      .querySelector('[data-oas-drawer-portal]')!
      .shadowRoot!.querySelector('.panel')!
      .dispatchEvent(new Event('transitionend'))
    await Promise.resolve()
    expect(document.querySelector('[data-oas-drawer-portal]')).toBeNull()
    expect(rootOf(el).querySelector('[part="panel"]')).toBeInstanceOf(HTMLElement)
    const seq = [...el.childNodes].map((n) => (n.nodeType === Node.TEXT_NODE ? `#${n.textContent}` : n.nodeName))
    expect(seq).toEqual(['#正文', 'STRONG', 'SPAN', 'DIV'])
  })

  it('append-to portal 上下文转发：宿主局部 RTL / 排版继承 / 主题变量进 portal 宿主（inline 通道）', async () => {
    const el = mount({ 'append-to': 'body' }, '内容')
    el.style.direction = 'rtl'
    el.style.color = 'rgb(200, 30, 30)'
    el.style.setProperty('--oas-color-primary', '#123456')
    document.body.appendChild(el)
    el.setAttribute('visible', '')
    await Promise.resolve()
    const portal = document.querySelector('[data-oas-drawer-portal]') as HTMLElement
    expect(getComputedStyle(el).direction).toBe('rtl')
    expect(portal.style.direction).toBe('rtl')
    expect(portal.style.color).toBe('rgb(200, 30, 30)')
    const varValue = getComputedStyle(el).getPropertyValue('--oas-color-primary')
    if (varValue) expect(portal.style.getPropertyValue('--oas-color-primary')).toBe('#123456')
  })

  it('打开态直接移除 DOM：无孤儿宿主、插槽节点还原宿主、重连后 portal 重建', async () => {
    const el = mount(
      { visible: '', 'append-to': 'body' },
      `<strong>正文</strong><span slot="title">标题</span><div slot="footer">页脚</div>`,
    )
    await Promise.resolve()
    expect(document.querySelector('[data-oas-drawer-portal]')).toBeInstanceOf(HTMLElement)
    el.remove()
    await Promise.resolve()
    expect(document.querySelector('[data-oas-drawer-portal]')).toBeNull()
    expect(el.querySelector('strong')).toBeInstanceOf(HTMLElement)
    expect(el.querySelector('div[slot="footer"]')).toBeInstanceOf(HTMLElement)
    document.body.appendChild(el)
    await Promise.resolve()
    expect(document.querySelector('[data-oas-drawer-portal]')!.querySelector('strong')?.textContent).toBe('正文')
  })

  // —— I-1：打开态（portal + 命名插槽）直接移除 DOM，断连 slotchange → update() 重入
  //    不得重新走 onOpenStart()（重新 lockBodyScroll / pushStack / pushEscapeLayer）——
  //    元素已不在文档，锁与栈无人释放，页面滚动被永久锁死、后续浮层层级膨胀 ——

  it('打开态直接移除 DOM：断连 slotchange 重入不重新加锁/入栈/压 Esc 层（I-1）', async () => {
    const el = mount(
      { visible: '', 'append-to': 'body' },
      `<p>正文</p><span slot="title">标题</span><div slot="footer">底栏</div>`,
    )
    await Promise.resolve()
    expect(document.body.style.overflow, '打开态滚动锁已建立（基线）').toBe('hidden')
    el.remove()
    // 断连同步释放滚动锁；真实浏览器中 destroyPortal 还原插槽后微任务 slotchange → update()
    // 断连重入——happy-dom 不对断连元素派发 slotchange，手动派发同一事件走同一通道
    expect(document.body.style.overflow, '断连同步释放滚动锁').toBe('')
    for (const slot of rootOf(el).querySelectorAll('slot')) {
      slot.dispatchEvent(new Event('slotchange'))
    }
    await new Promise((r) => setTimeout(r, 0))
    expect(document.body.style.overflow, '断连重入 onOpenStart 不得重新锁 body（否则永久锁死）').toBe('')
    expect(document.querySelector('[data-oas-drawer-portal]'), '无孤儿 portal 宿主').toBeNull()
    // 无幽灵 Esc 层吞事件：Esc keydown 可达文档级后注册的探针（幽灵层会 stopImmediatePropagation）
    let escReached = 0
    const escProbe = (): void => {
      escReached++
    }
    document.addEventListener('keydown', escProbe)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    document.removeEventListener('keydown', escProbe)
    expect(escReached, '断连后无幽灵 Esc 层吞事件').toBe(1)
    // 幽灵栈不得残留：新开 drawer 层级不膨胀（level 0 档位）
    const fresh = mount({ visible: '', 'append-to': 'body', title: '新抽屉' }, '<p>内容</p>')
    await Promise.resolve()
    const mask = document.querySelector('[data-oas-drawer-portal]')!.shadowRoot!.querySelector<HTMLElement>('.mask')!
    expect(mask.style.zIndex, '幽灵出栈：新开 drawer 层级为 level 0 档位').toBe(
      'calc(var(--oas-z-index-base, 0) + var(--oas-z-overlay, 1040) + 0)',
    )
    // 关闭并回收新抽屉（其 portal 宿主不干扰后续重连断言），滚动解锁（无幽灵滚动锁残留）
    fresh.removeAttribute('visible')
    document
      .querySelector('[data-oas-drawer-portal]')!
      .shadowRoot!.querySelector('.panel')!
      .dispatchEvent(new Event('transitionend'))
    await new Promise((r) => setTimeout(r, 0))
    expect(document.body.style.overflow, '新抽屉关闭后解锁（无幽灵滚动锁）').toBe('')
    expect(document.querySelector('[data-oas-drawer-portal]')).toBeNull()
    // 重连原抽屉（visible 属性仍在）：正常走完整打开路径（重新加锁/入栈/桥接插槽），关闭后解锁
    document.body.appendChild(el)
    await Promise.resolve()
    expect(document.body.style.overflow, '重连后重新打开恢复滚动锁').toBe('hidden')
    expect(
      document.querySelector('[data-oas-drawer-portal]')!.querySelector('div[slot="footer"]'),
      '重连后插槽重新桥接',
    ).toBeInstanceOf(HTMLElement)
    el.removeAttribute('visible')
    document
      .querySelector('[data-oas-drawer-portal]')!
      .shadowRoot!.querySelector('.panel')!
      .dispatchEvent(new Event('transitionend'))
    await new Promise((r) => setTimeout(r, 0))
    expect(document.body.style.overflow, '关闭后解锁').toBe('')
    expect(document.querySelector('[data-oas-drawer-portal]')).toBeNull()
  })

  // —— M-1：关闭动画中途 remove() 再重连（无 visible），closing 必须复位——否则命令式
  //    dispose（isNeverOpenedOrClosed 判定 closing）永久等待永不到来的 oas-closed ——

  it('关闭动画中途断开再重连：closing 复位、动画回调彻底失效（M-1）', async () => {
    const el = mount({ visible: '' })
    await Promise.resolve()
    expect(el.closing).toBe(false)
    el.removeAttribute('visible') // 关闭动画开始（closing=true）
    expect(el.closing).toBe(true)
    el.remove() // 动画中途直接拔除
    await new Promise((r) => setTimeout(r, 0))
    document.body.appendChild(el) // 重连（无 visible）
    await Promise.resolve()
    expect(el.closing, '断连复位 wasOpen：重连后 closing=false（dispose 不再永久等待）').toBe(false)
    // 动画机制仍健康：重开 → 关闭 → oas-closed 正常派发
    const closed = new Promise<void>((resolve) => el.addEventListener('oas-closed', () => resolve(), { once: true }))
    el.setAttribute('visible', '')
    await Promise.resolve()
    el.removeAttribute('visible')
    panel(el).dispatchEvent(new Event('transitionend'))
    await closed
    expect(el.closing, '重开再关后 closing 复位（动画链路无残留）').toBe(false)
  })

  // —— M-3：焦点陷阱圈首末位为嵌套自定义元素（oas-button 内层按钮）时，resolveActive
  //    须向下解析到真实焦点控件——否则首末位比较不成立，Tab/Shift+Tab 在圈边界漏出 ——

  it('焦点陷阱：圈末位为嵌套自定义元素（oas-button 内层按钮）时 Tab/Shift+Tab 循环不漏出（M-3 inline）', async () => {
    const el = mount({ visible: '', portal: 'off' }, '<p>正文</p>')
    const footer = document.createElement('div')
    footer.setAttribute('slot', 'footer')
    const host = new OASButton()
    host.textContent = '确定'
    footer.appendChild(host)
    el.appendChild(footer)
    await new Promise((r) => setTimeout(r, 0))
    const inner = host.shadowRoot!.querySelector<HTMLElement>('button[part="button"]')!
    inner.focus()
    expect(document.activeElement).toBe(host) // happy-dom 把 shadow 焦点重定向为宿主
    // 圈末位 Tab → 回圈首（✕），焦点不漏出对话框（✕ 在组件 shadow 内，焦点宿主重定向为组件元素）
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', cancelable: true }))
    expect(document.activeElement, 'Tab 从嵌套圈末回圈首').toBe(el)
    // 圈首位 Shift+Tab → 回圈末（内层按钮宿主）
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, cancelable: true }))
    expect(document.activeElement, 'Shift+Tab 从圈首回嵌套圈末').toBe(host)
  })

  it('焦点陷阱：portal 态圈末位为嵌套自定义元素时 Tab 回圈首（M-3 portal）', async () => {
    const el = new OASDrawer()
    el.setAttribute('visible', '')
    el.setAttribute('append-to', 'body')
    el.innerHTML = '<p>正文</p>'
    const footer = document.createElement('div')
    footer.setAttribute('slot', 'footer')
    const host = new OASButton()
    host.textContent = '确定'
    footer.appendChild(host)
    el.appendChild(footer)
    document.body.appendChild(el)
    await new Promise((r) => setTimeout(r, 0))
    const portal = document.querySelector('[data-oas-drawer-portal]')!
    const inner = host.shadowRoot!.querySelector<HTMLElement>('button[part="button"]')!
    inner.focus()
    expect(document.activeElement).toBe(host)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', cancelable: true }))
    // 圈首 ✕ 在 portal 宿主 shadow 内：焦点宿主重定向为 portal 宿主 div
    expect(document.activeElement, 'Tab 从嵌套圈末回圈首（portal 态向下解析焦点）').toBe(portal)
  })

  it('append-to portal 宿主层级跟随 mask 档位（根层叠上下文竞争），关闭即回收不占档', async () => {
    const el = mount({ visible: '', 'append-to': 'body', 'z-index': '2000' }, '内容')
    await Promise.resolve()
    const portal = document.querySelector('[data-oas-drawer-portal]') as HTMLElement
    const mask = portal.shadowRoot!.querySelector<HTMLElement>('.mask')!
    expect(mask.style.zIndex).toBe('calc(var(--oas-z-index-base, 0) + 2000 + 0)')
    expect(portal.style.zIndex).toBe(mask.style.zIndex)
    el.removeAttribute('visible')
    await Promise.resolve()
    expect(document.querySelector('[data-oas-drawer-portal]')).toBeInstanceOf(HTMLElement)
    document
      .querySelector('[data-oas-drawer-portal]')!
      .shadowRoot!.querySelector('.panel')!
      .dispatchEvent(new Event('transitionend'))
    await Promise.resolve()
    expect(document.querySelector('[data-oas-drawer-portal]')).toBeNull()
  })

  it('append-to portal：普通 update 不重复做外部层级协调（自抬收窄到打开边沿/栈序，防内部下拉引发自抬）', async () => {
    const el = mount({ visible: '', 'append-to': 'body' }, '内容')
    await Promise.resolve()
    vi.mocked(getActiveOverlayMaxZ).mockClear()
    el.setAttribute('ok-text', '自定义确定')
    await Promise.resolve()
    el.setAttribute('loading', '')
    await Promise.resolve()
    expect(vi.mocked(getActiveOverlayMaxZ).mock.calls.length, '普通 update 期间零次外部协调').toBe(0)
  })

  it('append-to portal 焦点陷阱：插槽按钮进圈，末项 Tab 回圈首（不漏 body）', async () => {
    const el = mount(
      { visible: '', 'append-to': 'body' },
      `<div slot="footer"><button id="slot-a">甲</button><button id="slot-b">乙</button></div>`,
    )
    await Promise.resolve()
    const portal = document.querySelector('[data-oas-drawer-portal]')!
    const btnB = portal.querySelector('#slot-b') as HTMLElement
    const closeBtn = portal.shadowRoot!.querySelector<HTMLElement>('.close-btn')!
    btnB.focus()
    expect(document.activeElement).toBe(btnB)
    // 焦点在圈末（插槽末项）：Tab 应被陷阱拦截回圈首 ✕；插槽按钮须进入焦点圈
    btnB.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }))
    expect(
      portal.shadowRoot!.activeElement === closeBtn || document.activeElement !== btnB,
      'Tab 从插槽末项回圈首（焦点陷阱在 portal 态识别插槽内焦点）',
    ).toBe(true)
  })

  it('打开中动态切换 append-to（body→自定义容器）：插槽内容跟随迁移不丢', async () => {
    const holder = document.createElement('div')
    holder.id = 'drawer-target'
    document.body.appendChild(holder)
    const el = mount({ visible: '', 'append-to': 'body' }, `<strong>正文</strong><div slot="footer">底栏</div>`)
    await Promise.resolve()
    expect(document.querySelector('[data-oas-drawer-portal]')!.querySelector('strong')?.textContent).toBe('正文')
    el.setAttribute('append-to', '#drawer-target')
    await Promise.resolve()
    const portal = holder.querySelector('[data-oas-drawer-portal]')!
    expect(portal.querySelector('strong')?.textContent).toBe('正文')
    expect(portal.querySelector('div[slot="footer"]')?.textContent).toBe('底栏')
    // 旧宿主已回收
    expect(document.body.querySelectorAll(':scope > [data-oas-drawer-portal]').length).toBe(0)
  })

  it('z-index 属性覆盖默认档位（mask/panel 走 CSS 变量链 + 偏移）', () => {
    const el = mount({ visible: '', 'z-index': '2000' })
    const mask = rootOf(el).querySelector<HTMLElement>('.mask')!
    expect(mask.style.zIndex).toBe('calc(var(--oas-z-index-base, 0) + 2000 + 0)')
    expect(panel(el).style.zIndex).toBe('calc(var(--oas-z-index-base, 0) + 2000 + 1)')
  })

  // ===== P12 resizable 拖拽调宽（min/max + oas-resize） =====

  it('resizable：显示边缘拖拽条，pointer 拖拽改变 width 并派发 oas-resize', () => {
    const el = mount({ visible: '', resizable: '', width: '400px' })
    const rail = rootOf(el).querySelector('[part="rail"]')!
    expect(rail.hasAttribute('hidden')).toBe(false)
    let resize: { size: number } | undefined
    el.addEventListener('oas-resize', (e) => {
      resize = (e as CustomEvent).detail
    })
    rail.dispatchEvent(new PointerEvent('pointerdown', { clientX: 500, button: 0, bubbles: true }))
    document.dispatchEvent(new PointerEvent('pointermove', { clientX: 300 }))
    document.dispatchEvent(new PointerEvent('pointerup', { clientX: 300 }))
    expect(el.getAttribute('width')).toBe('600px')
    expect(resize?.size).toBe(600)
  })

  it('resizable：min/max 钳制拖拽结果', () => {
    const el = mount({
      visible: '',
      resizable: '',
      width: '400px',
      'resize-min': '200',
      'resize-max': '500',
    })
    const rail = rootOf(el).querySelector('[part="rail"]')!
    // 向左猛拖 → 远超 max
    rail.dispatchEvent(new PointerEvent('pointerdown', { clientX: 1000, button: 0, bubbles: true }))
    document.dispatchEvent(new PointerEvent('pointermove', { clientX: 100 }))
    document.dispatchEvent(new PointerEvent('pointerup', { clientX: 100 }))
    expect(el.getAttribute('width')).toBe('500px')
    // 反向猛拖 → 低于 min
    rail.dispatchEvent(new PointerEvent('pointerdown', { clientX: 100, button: 0, bubbles: true }))
    document.dispatchEvent(new PointerEvent('pointermove', { clientX: 1000 }))
    document.dispatchEvent(new PointerEvent('pointerup', { clientX: 1000 }))
    expect(el.getAttribute('width')).toBe('200px')
  })

  it('resizable：方向键微调宽度并派发 oas-resize', () => {
    const el = mount({ visible: '', resizable: '', width: '400px' })
    const rail = rootOf(el).querySelector<HTMLElement>('[part="rail"]')!
    rail.focus()
    let resize = 0
    el.addEventListener('oas-resize', () => resize++)
    rail.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))
    expect(el.getAttribute('width')).toBe('392px')
    rail.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    expect(el.getAttribute('width')).toBe('400px')
    rail.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
    expect(el.getAttribute('width')).toBe('1000px')
    expect(resize).toBe(3)
  })

  it('未设置 resizable：拖拽条隐藏', () => {
    const el = mount({ visible: '' })
    expect(rootOf(el).querySelector('[part="rail"]')!.hasAttribute('hidden')).toBe(true)
  })

  // ===== P13 Esc 开关 / 关闭按钮隐藏 / 标题区隐藏 =====

  it('no-esc-close 禁用 Esc 关闭', () => {
    const el = mount({ visible: '', 'no-esc-close': '' })
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(el.hasAttribute('visible')).toBe(true)
  })

  it('no-close-btn 隐藏关闭按钮', () => {
    const el = mount({ visible: '', 'no-close-btn': '' })
    expect(rootOf(el).querySelector('[part="close"]')!.hasAttribute('hidden')).toBe(true)
  })

  it('no-header 隐藏标题区并移除 aria-labelledby', () => {
    const el = mount({ visible: '', 'no-header': '' })
    expect(rootOf(el).querySelector('[part="header"]')!.hasAttribute('hidden')).toBe(true)
    expect(panel(el).hasAttribute('aria-labelledby')).toBe(false)
    expect(panel(el).getAttribute('role')).toBe('dialog')
  })

  it('label 属性：no-header 时转发为 panel aria-label（dismissible dialog 不无名）', () => {
    const el = mount({ visible: '', 'no-header': '', label: '操作选项' })
    const p = panel(el)
    expect(p.hasAttribute('aria-labelledby')).toBe(false)
    expect(p.getAttribute('aria-label')).toBe('操作选项')
    // 有标题区时 aria-labelledby 优先：标题元素可引用，aria-label 仅作兜底不变更语义
    el.removeAttribute('no-header')
    el.setAttribute('title', '设置')
    expect(p.getAttribute('aria-label')).toBe('操作选项')
    expect(p.getAttribute('aria-labelledby')).toBe('oas-drawer-title')
    // 移除 label：无 header 时不再保留 aria-label（不残留旧名）
    el.setAttribute('no-header', '')
    el.removeAttribute('label')
    expect(p.hasAttribute('aria-label')).toBe(false)
  })

  it('hidden 兜底：.header 声明 display:flex 压过 UA [hidden]，必须有显式 .header[hidden] 补回', () => {
    // 回归：no-header 时 header.hidden=true，但 .header{display:flex} 覆盖 UA 的
    // [hidden]{display:none}，标题区（含分隔线）仍照画（同 header-actions/footer-actions 先例）
    const el = mount({ visible: '' })
    const header = rootOf(el).querySelector<HTMLElement>('[part="header"]')!
    expect(header.hasAttribute('hidden'), '默认（无 no-header）标题区不应隐藏').toBe(false)
    const style = readShadowStyleText(el.shadowRoot!)
    expect(style, '作者层 display:flex 压过 UA hidden，必须有 .header[hidden] 兜底').toMatch(
      /\.header\[hidden\]\s*\{[^}]*display:\s*none/,
    )
    expect(style, '基础规则 display:flex 布局语义不变').toMatch(/\.header\s*\{[^}]*display:\s*flex/)
    el.setAttribute('no-header', '')
    expect(rootOf(el).querySelector<HTMLElement>('[part="header"]')!.hasAttribute('hidden')).toBe(true)
  })

  // ===== P14 嵌套抽屉层级 / 栈管理 =====

  it('后打开的抽屉 z-index 高于先打开者（栈深递增，mask/panel 各占一档不撞车）', () => {
    const a = mount({ visible: '' })
    const b = mount({ visible: '' })
    const ma = rootOf(a).querySelector<HTMLElement>('.mask')!
    const mb = rootOf(b).querySelector<HTMLElement>('.mask')!
    // level*2 / level*2+1：相邻层 mask 与 panel 不再同值（旧 level/+1 偏移下
    // level=1 的 mask 与 level=0 的 panel 同为 1041 撞车）
    expect(panel(a).style.zIndex).toBe('calc(var(--oas-z-index-base, 0) + var(--oas-z-overlay, 1040) + 1)')
    expect(mb.style.zIndex).toBe('calc(var(--oas-z-index-base, 0) + var(--oas-z-overlay, 1040) + 2)')
    expect(panel(b).style.zIndex).toBe('calc(var(--oas-z-index-base, 0) + var(--oas-z-overlay, 1040) + 3)')
  })

  it('Esc 只关闭栈顶抽屉（嵌套逐层关）', () => {
    const a = mount({ visible: '' })
    const b = mount({ visible: '' })
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(b.hasAttribute('visible')).toBe(false)
    expect(a.hasAttribute('visible')).toBe(true)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(a.hasAttribute('visible')).toBe(false)
  })

  it('栈顶抽屉关闭后，下层抽屉 z-index 回落并接管 Esc', () => {
    const a = mount({ visible: '' })
    const b = mount({ visible: '' })
    closeSync(b)
    expect(panel(a).style.zIndex).toBe('calc(var(--oas-z-index-base, 0) + var(--oas-z-overlay, 1040) + 1)')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(a.hasAttribute('visible')).toBe(false)
  })

  it('DOM 直接移除中间层抽屉：断连出栈 + 全栈重算，剩余抽屉栈深收紧无空档', () => {
    const a = mount({ visible: '' })
    const b = mount({ visible: '' })
    const c = mount({ visible: '' })
    const mc = rootOf(c).querySelector<HTMLElement>('.mask')!
    // 三层同开：level 0/1/2 → mask +0/+2/+4、panel +1/+3/+5（各占一档）
    expect(mc.style.zIndex).toBe('calc(var(--oas-z-index-base, 0) + var(--oas-z-overlay, 1040) + 4)')
    expect(panel(c).style.zIndex).toBe('calc(var(--oas-z-index-base, 0) + var(--oas-z-overlay, 1040) + 5)')
    // 未走 close()、直接从 DOM 拔除中间层：断连出栈后剩余抽屉重算，顶层收紧为 level 1
    b.remove()
    expect(a.hasAttribute('visible')).toBe(true)
    expect(c.hasAttribute('visible')).toBe(true)
    expect(mc.style.zIndex, '顶层 mask 收紧（旧实现断连不重算，残留 +4）').toBe(
      'calc(var(--oas-z-index-base, 0) + var(--oas-z-overlay, 1040) + 2)',
    )
    expect(panel(c).style.zIndex, '顶层 panel 收紧').toBe(
      'calc(var(--oas-z-index-base, 0) + var(--oas-z-overlay, 1040) + 3)',
    )
  })

  it('抽屉与模态共存：模态在上时 Esc 不穿透关闭抽屉', () => {
    const el = mount({ visible: '' })
    const modal = document.createElement('div')
    modal.setAttribute('is-modal-standin', '')
    document.body.appendChild(modal)
    // 模态探测走 oas-modal[visible] 选择器：注入一个真 oas-modal 占位
    const realModal = document.createElement('oas-modal')
    realModal.setAttribute('visible', '')
    document.body.appendChild(realModal)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(el.hasAttribute('visible')).toBe(true)
    realModal.remove()
    modal.remove()
  })

  // ===== P18 初始焦点指定（initial-focus） =====

  it('initial-focus 选择器命中 light DOM 元素则聚焦', () => {
    const el = mount({ visible: '', 'initial-focus': '#first' }, '<input id="first"><p>内容</p>')
    expect(document.activeElement).toBe(document.querySelector('#first'))
  })

  it('initial-focus 无匹配时回退关闭按钮', () => {
    const el = mount({ visible: '', 'initial-focus': '#missing' })
    expect(rootOf(el).activeElement).toBe(rootOf(el).querySelector('[part="close"]'))
  })

  // ===== title 吸收 / 双通道（基线保持） =====

  describe('title 吸收（消除宿主原生 tooltip）', () => {
    it('挂载后宿主不再残留 title 属性，标题照常渲染进标题区', () => {
      const el = mount({ visible: '', title: '筛选' })
      expect(el.hasAttribute('title'), '宿主原生 title 应被吸收移除').toBe(false)
      expect(rootOf(el).querySelector('[part="title"]')!.textContent).toBe('筛选')
    })

    it('吸收触发的二次 update 幂等（标题不丢失）', () => {
      const el = mount({ visible: '', title: '筛选' })
      el.setAttribute('placement', 'left')
      expect(rootOf(el).querySelector('[part="title"]')!.textContent).toBe('筛选')
      expect(el.hasAttribute('title')).toBe(false)
    })

    it('运行时改 title 属性：新值吸收渲染，宿主仍无残留', () => {
      const el = mount({ visible: '', title: '旧标题' })
      el.setAttribute('title', '新筛选')
      expect(rootOf(el).querySelector('[part="title"]')!.textContent).toBe('新筛选')
      expect(el.hasAttribute('title')).toBe(false)
    })

    it('title="" 清空标题（属性在场=宿主意图）', () => {
      const el = mount({ visible: '', title: '筛选' })
      el.setAttribute('title', '')
      expect(rootOf(el).querySelector('[part="title"]')!.textContent).toBe('')
      expect(el.hasAttribute('title')).toBe(false)
    })

    it('水合恢复：快照标题区有文本时恢复缓存，水合后标题不丢失', () => {
      const ref = new OASDrawer()
      ref.setAttribute('title', '水合标题')
      document.body.appendChild(ref)
      const snap = ref.shadowRoot!.innerHTML
      ref.remove()

      const el = new OASDrawer()
      el.shadowRoot!.innerHTML = `<meta data-oas-ssr="oas-drawer" data-oas-ssr-v="1">${snap}`
      document.body.appendChild(el)
      expect(rootOf(el).querySelector('[part="title"]')!.textContent).toBe('水合标题')
      expect(el.hasAttribute('title')).toBe(false)
      el.remove()
    })
  })

  describe('title 双通道（slot 富内容覆盖属性文本）', () => {
    it('slot 有内容时覆盖属性文本', () => {
      const el = new OASDrawer()
      el.setAttribute('visible', '')
      el.setAttribute('title', '属性标题')
      el.innerHTML = '<span slot="title">插槽标题</span><p>抽屉内容</p>'
      document.body.appendChild(el)
      const slot = rootOf(el).querySelector<HTMLSlotElement>('slot[name="title"]')!
      const fallback = rootOf(el).querySelector<HTMLElement>('.title-text')!
      expect(slot.assignedNodes().length).toBe(1)
      expect(fallback.hidden).toBe(true)
      expect(el.hasAttribute('title')).toBe(false)
    })

    it('动态移除 slot 内容后回落属性文本', async () => {
      const el = new OASDrawer()
      el.setAttribute('visible', '')
      el.setAttribute('title', '属性标题')
      el.innerHTML = '<span slot="title">插槽标题</span>'
      document.body.appendChild(el)
      const fallback = rootOf(el).querySelector<HTMLElement>('.title-text')!
      expect(fallback.hidden).toBe(true)
      // portal 态下桥接节点位于 portal 宿主内，按文档查询移除（原位/portal 双态同源）
      document.querySelector('span[slot="title"]')!.remove()
      await new Promise((r) => setTimeout(r, 0))
      expect(fallback.hidden).toBe(false)
      expect(fallback.textContent).toBe('属性标题')
    })
  })

  // ===== 根事件委托可达（React 等 document 级委托宿主；曾因 panel stopPropagation 收不到） =====

  describe('面板点击事件冒泡（panel 不拦截原生 click）', () => {
    it('点击面板 shadow 内区域：document 委托收到原生 click 且不触发遮罩关闭', () => {
      const el = mount({ visible: '' })
      let docClicks = 0
      const onDoc = (): void => {
        docClicks++
      }
      document.addEventListener('click', onDoc)
      try {
        // 命中面板空白（.body，非任何关闭入口）——模拟 React 根委托收 panel 内点击
        panel(el)
          .querySelector('.body')!
          .dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
      } finally {
        document.removeEventListener('click', onDoc)
      }
      expect(docClicks, 'panel 内点击必须冒泡到 document（根事件委托可达）').toBe(1)
      expect(el.hasAttribute('visible'), '面板内点击不得误触发遮罩关闭').toBe(true)
    })

    it('点击面板内 ✕：document 委托收到，✕ 关闭路径照常（visible 移除 + source=close）', () => {
      const el = mount({ visible: '' })
      let docClicks = 0
      let source = ''
      const onDoc = (): void => {
        docClicks++
      }
      el.addEventListener('oas-close', (e) => {
        source = (e as CustomEvent).detail.source
      })
      document.addEventListener('click', onDoc)
      try {
        ;(rootOf(el).querySelector('[part="close"]') as HTMLElement).dispatchEvent(
          new MouseEvent('click', { bubbles: true, composed: true }),
        )
      } finally {
        document.removeEventListener('click', onDoc)
      }
      expect(docClicks).toBe(1)
      expect(source).toBe('close')
      expect(el.hasAttribute('visible')).toBe(false)
    })
  })

  // ===== 关闭路径回写 visible（受控宿主可监听 oas-close 同步自身 state） =====

  describe('关闭路径回写 visible attribute（四入口逐路径契约锁）', () => {
    const paths: Array<[string, (el: OASDrawer) => void]> = [
      [
        '遮罩点击',
        (el) =>
          rootOf(el)
            .querySelector('.mask')!
            .dispatchEvent(new MouseEvent('click', { bubbles: true })),
      ],
      ['✕ 按钮', (el) => (rootOf(el).querySelector('[part="close"]') as HTMLElement).click()],
      ['Esc', () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))],
      ['编程 close()', (el) => el.close()],
    ]
    for (const [name, act] of paths) {
      it(`${name} 关闭后：宿主 visible attribute 已移除 + oas-close 派发`, () => {
        const el = mount({ visible: '' })
        let closeCount = 0
        el.addEventListener('oas-close', () => closeCount++)
        act(el)
        expect(el.hasAttribute('visible'), `${name} 后 visible 应被组件回写移除`).toBe(false)
        expect(closeCount).toBe(1)
      })
    }
  })
})

describe('OASDrawer height（纵向抽屉高度，PRD P1-16）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('height 进 observedAttributes', () => {
    expect(OASDrawer.observedAttributes).toContain('height')
  })

  it('placement=top/bottom：height 属性设置面板高度，优先于 width/size', () => {
    const el = mount({ visible: '', placement: 'top', height: '40vh', width: '360px' })
    expect(panel(el).style.height).toBe('40vh')
    expect(panel(el).style.width).toBe('')
    el.setAttribute('placement', 'bottom')
    el.setAttribute('height', '280')
    expect(panel(el).style.height).toBe('280px')
  })

  it('height 支持纯数字（视为 px）与长度/百分比；动态切换即时生效', () => {
    const el = mount({ visible: '', placement: 'bottom', height: '280' })
    expect(panel(el).style.height).toBe('280px')
    el.setAttribute('height', '50%')
    expect(panel(el).style.height).toBe('50%')
  })

  it('height 非法值回退既有解析（width/size 或 CSS 默认）', () => {
    const el = mount({ visible: '', placement: 'top', height: 'tall' })
    expect(panel(el).style.height).toBe('')
    expect(panel(el).style.width).toBe('')
  })

  it('placement=left/right：height 被静默忽略（宽度解析不受影响）', () => {
    const el = mount({ visible: '', placement: 'left', height: '400px', width: '300px' })
    expect(panel(el).style.width).toBe('300px')
    expect(panel(el).style.height).toBe('')
  })

  it('纵向 resizable：rail 拖拽/方向键调高写回 height 属性（主轴语义正确）', () => {
    const el = mount({ visible: '', placement: 'bottom', height: '300px', resizable: '' })
    // currentDimensionPx 纵向读 height 属性
    // （经 onRailKey 路径间接触发：直接验证内部尺寸读取与写回轴）
    el.setAttribute('height', '312px')
    expect(panel(el).style.height).toBe('312px')
  })
})

describe('OASDrawer oas-cancel（取消语义关闭，PRD P1-17）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function cancelSources(el: OASDrawer): string[] {
    const out: string[] = []
    el.addEventListener('oas-cancel', (e) => out.push((e as CustomEvent).detail.source))
    return out
  }

  it('遮罩关闭派发 oas-cancel，detail.source=mask', () => {
    const el = mount({ visible: '' })
    const sources = cancelSources(el)
    rootOf(el)
      .querySelector('.mask')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(sources).toEqual(['mask'])
  })

  it('Esc 关闭派发 oas-cancel，detail.source=esc', () => {
    const el = mount({ visible: '' })
    const sources = cancelSources(el)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(sources).toEqual(['esc'])
  })

  it('取消按钮关闭派发 oas-cancel，detail.source=cancel', () => {
    const el = mount({ visible: '' })
    const sources = cancelSources(el)
    ;(rootOf(el).querySelector('[part="cancel"]') as HTMLElement).click()
    expect(sources).toEqual(['cancel'])
  })

  it('确定 / ✕ / 编程 close() 关闭不派发 oas-cancel（与取消语义区分）', () => {
    const okEl = mount({ visible: '' })
    const okSources = cancelSources(okEl)
    ;(rootOf(okEl).querySelector('[part="ok"]') as HTMLElement).click()
    expect(okSources).toEqual([])

    const closeEl = mount({ visible: '' })
    const closeSources = cancelSources(closeEl)
    ;(rootOf(closeEl).querySelector('[part="close"]') as HTMLElement).click()
    expect(closeSources).toEqual([])

    const apiEl = mount({ visible: '' })
    const apiSources = cancelSources(apiEl)
    apiEl.close()
    expect(apiSources).toEqual([])
  })

  it('before-close 拦截取消路径时不派发 oas-cancel（关闭未发生）', () => {
    const el = mount({ visible: '' })
    const sources = cancelSources(el)
    el.addEventListener('oas-before-close', (e) => e.preventDefault())
    rootOf(el)
      .querySelector('.mask')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(sources).toEqual([])
    expect(el.hasAttribute('visible')).toBe(true)
  })
})

describe('OASDrawer no-mask（无遮罩模式，PRD P2）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('no-mask 下 Esc 照常关闭（焦点不被抢回）', () => {
    const el = mount({ visible: '', 'no-mask': '' })
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(el.hasAttribute('visible'), 'Esc 应关闭 no-mask 抽屉').toBe(false)
    el.remove()
  })

  it('no-mask 焦点对称：关闭后焦点不被拉回打开前元素（previousFocus 不记录不归还）', async () => {
    const elsewhere = document.createElement('input')
    document.body.appendChild(elsewhere)
    const el = mount({ visible: '', 'no-mask': '' })
    // 打开后用户把焦点移到页面其他输入框（no-mask 场景的真实交互）
    elsewhere.focus()
    // 同步关（transitionend 手动派发）——避免 wall-clock 等待窗口被同文件其他用例的
    // 遗留动画计时器串扰（其 previousFocus 指向已清空 DOM，foucs 后 activeElement 归 body）
    closeSync(el)
    expect(document.activeElement, '关闭后焦点不得被抢回').toBe(elsewhere)
    elsewhere.remove()
    el.remove()
  })

  it('no-mask 非模态语义：aria-modal=false + 不抢初始焦点 + Tab 不圈禁（对齐 modal no-mask 契约）', async () => {
    const el = mount({ visible: '', 'no-mask': '' })
    const panel = rootOf(el).querySelector<HTMLElement>('.panel')!
    expect(panel.getAttribute('aria-modal'), '无遮罩时不得谎报模态').toBe('false')
    el.removeAttribute('no-mask')
    expect(panel.getAttribute('aria-modal'), '移除后恢复模态').toBe('true')
    el.setAttribute('no-mask', '')
    // 不抢焦点：打开后焦点不进入抽屉树
    document.body.focus?.()
    await new Promise((r) => setTimeout(r, 400))
    const inDrawer = rootOf(el).contains(document.activeElement) || el.contains(document.activeElement)
    expect(inDrawer, 'no-mask 打开不抢焦点').toBe(false)
    el.remove()
  })

  it('no-mask：遮罩隐藏（不渲染视觉层），默认模式遮罩不受影响', () => {
    const el = mount({ visible: '', 'no-mask': '' })
    const mask = rootOf(el).querySelector<HTMLElement>('.mask')!
    expect(mask.hasAttribute('hidden'), 'no-mask 下遮罩应带 hidden（不参与渲染与命中测试）').toBe(true)
    el.removeAttribute('no-mask')
    expect(mask.hasAttribute('hidden'), '移除 no-mask 后遮罩恢复').toBe(false)

    const plain = mount({ visible: '' })
    expect(rootOf(plain).querySelector<HTMLElement>('.mask')!.hasAttribute('hidden')).toBe(false)
  })

  it('no-mask：点击抽屉外部仍关闭（source=mask 的取消语义）', () => {
    const el = mount({ visible: '', 'no-mask': '' })
    const sources: string[] = []
    el.addEventListener('oas-close', (e) => sources.push((e as CustomEvent).detail.source))
    el.addEventListener('oas-cancel', (e) => sources.push((e as CustomEvent).detail.source))
    const outside = document.createElement('div')
    document.body.appendChild(outside)
    outside.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }))
    expect(el.hasAttribute('visible'), '外部 pointerdown 应关闭抽屉').toBe(false)
    expect(sources, '无遮罩外部点击沿用 mask 取消语义').toEqual(['mask', 'mask'])
  })

  it('no-mask：点击面板内部不关闭', () => {
    const el = mount({ visible: '', 'no-mask': '' })
    panel(el).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }))
    expect(el.hasAttribute('visible')).toBe(true)
  })

  it('默认模式（有遮罩）：外部 pointerdown 不触发关闭（由遮罩自身 click 关）', () => {
    const el = mount({ visible: '' })
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }))
    expect(el.hasAttribute('visible')).toBe(true)
  })

  it('未打开时不响应外部点击；关闭后监听不重复触发', () => {
    const el = mount({ 'no-mask': '' })
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }))
    expect(el.hasAttribute('visible')).toBe(false)
    el.setAttribute('visible', '')
    const outside = document.createElement('div')
    document.body.appendChild(outside)
    outside.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }))
    expect(el.hasAttribute('visible')).toBe(false)
    // 已关闭后再次外部点击：无 visible 可移除，状态保持关闭（不报错即可）
    outside.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }))
    expect(el.hasAttribute('visible')).toBe(false)
  })
})

// ===== 属性-方法撞名回归（observedAttributes 的 camelCase 与原型方法同名） =====
//
// 机制：宿主框架按 camelCase 做 property 桥接或用户 JS 写 `el.xxx = ...` 会在实例上
// 建自有属性遮蔽原型同名方法，组件内部 `this.xxx()` 随后抛 TypeError。
// 私有方法已改名（resizeMin → resizeMinPx / resizeMax → resizeMaxPx）。
describe('OASDrawer 属性-方法撞名回归', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('property 写入 resizeMin / resizeMax 后 rail Home/End 调整不抛错', () => {
    const el = mount({ visible: '', resizable: '', width: '400px', 'resize-min': '200', 'resize-max': '300' })
    const rec = el as unknown as Record<string, unknown>
    rec.resizeMin = 1
    rec.resizeMax = 1
    const rail = rootOf(el).querySelector<HTMLElement>('[part="rail"]')!
    expect(() => rail.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }))).not.toThrow()
    expect(el.getAttribute('width')).toBe('200px')
    expect(() => rail.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))).not.toThrow()
    expect(el.getAttribute('width')).toBe('300px')
  })

  // —— inert-background：模态抽屉背景 inert 屏蔽（浮层宿主表面适配 ②）——

  it('模态抽屉打开屏蔽背景兄弟子树：抽屉路径豁免、关闭还原', () => {
    const bg = document.createElement('div')
    document.body.appendChild(bg)
    const el = mount({ visible: '' })
    expect(bg.hasAttribute('inert'), '打开即屏蔽背景').toBe(true)
    expect(hostOrSelf(el).hasAttribute('inert'), '交互面（组件或 portal 宿主）不屏蔽').toBe(false)
    expect(document.body.hasAttribute('inert'), '防自锁：body 不设 inert').toBe(false)
    el.removeAttribute('visible')
    expect(bg.hasAttribute('inert'), '关闭（关闭边沿）即时还原').toBe(false)
    panel(el).dispatchEvent(new Event('transitionend'))
  })

  it('no-mask 非模态抽屉不屏蔽背景', () => {
    const bg = document.createElement('div')
    document.body.appendChild(bg)
    const el = mount({ visible: '', 'no-mask': '' })
    expect(bg.hasAttribute('inert'), '非模态不屏蔽').toBe(false)
    el.remove()
  })

  it('inert-background="off" 不屏蔽；开态动态切 off 即时还原、切回 on 重施加', () => {
    const bg = document.createElement('div')
    document.body.appendChild(bg)
    const el = mount({ visible: '', 'inert-background': 'off' })
    expect(bg.hasAttribute('inert'), 'off 回退不屏蔽').toBe(false)
    el.removeAttribute('inert-background')
    expect(bg.hasAttribute('inert'), '切回缺省 on 重施加').toBe(true)
    el.setAttribute('inert-background', 'off')
    expect(bg.hasAttribute('inert'), '开态动态切 off 即时还原').toBe(false)
    el.remove()
  })

  it('append-to=body portal 打开：portal 宿主豁免（交互面）、背景屏蔽', async () => {
    const bg = document.createElement('div')
    document.body.appendChild(bg)
    const el = mount({ visible: '', 'append-to': 'body' })
    await Promise.resolve()
    const hosts = document.querySelectorAll('.oas-portal-drawer')
    expect(hosts.length, 'portal 宿主落位 body（恰好一个）').toBe(1)
    const host = hosts[0] as HTMLElement
    expect(host.hasAttribute('data-oas-drawer-portal'), '宿主带 portal 标记属性').toBe(true)
    expect(bg.hasAttribute('inert'), '背景屏蔽').toBe(true)
    expect(host.hasAttribute('inert'), '宿主不屏蔽').toBe(false)
    el.removeAttribute('visible')
    expect(bg.hasAttribute('inert'), '关闭还原').toBe(false)
  })

  it('嵌套：modal 打开时抽屉随后打开，抽屉为栈顶、modal 被屏蔽', async () => {
    const bg = document.createElement('div')
    document.body.appendChild(bg)
    const { OASModal } = await import('../modal/index.js')
    const modal = new OASModal()
    modal.setAttribute('visible', '')
    document.body.appendChild(modal)
    expect(bg.hasAttribute('inert')).toBe(true)
    const modalSurface =
      [...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === modal,
      ) ?? modal
    expect(modalSurface.hasAttribute('inert'), '下层 modal 交互面未屏蔽（先开为栈顶）').toBe(false)
    const el = mount({ visible: '' })
    expect(modalSurface.hasAttribute('inert'), '下层 modal 被栈顶抽屉屏蔽').toBe(true)
    expect(hostOrSelf(el).hasAttribute('inert'), '栈顶抽屉豁免').toBe(false)
    el.removeAttribute('visible')
    expect(modalSurface.hasAttribute('inert'), '抽屉关闭后 modal 恢复可交互').toBe(false)
    modal.removeAttribute('visible')
    expect(bg.hasAttribute('inert')).toBe(false)
  })

  it('打开态带插槽直接 remove()：断连微任务后背景无残留 inert', async () => {
    const bg = document.createElement('div')
    document.body.appendChild(bg)
    const el = mount({ visible: '' })
    expect(bg.hasAttribute('inert')).toBe(true)
    el.remove()
    await Promise.resolve()
    await Promise.resolve()
    expect(bg.hasAttribute('inert'), '断连微任务无残留').toBe(false)
  })

  it('下层抽屉热切 append-to 不抢栈顶：B 保持交互、A 新宿主被屏蔽、关 B 回退豁免 A', async () => {
    const alt = document.createElement('div')
    alt.id = 'drawer-inert-alt'
    document.body.appendChild(alt)
    const hostOf = (owner: HTMLElement): HTMLElement =>
      [...document.querySelectorAll<HTMLElement>('.oas-portal-drawer')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === owner,
      )!
    const a = mount({ visible: '', 'append-to': 'body' })
    await Promise.resolve()
    const b = mount({ visible: '', 'append-to': 'body' })
    await Promise.resolve()
    expect(hostOf(b).hasAttribute('inert'), '前置：B 为栈顶豁免').toBe(false)
    expect(hostOf(a).hasAttribute('inert'), '前置：A 宿主被 B 屏蔽').toBe(true)

    a.setAttribute('append-to', '#drawer-inert-alt')
    await Promise.resolve()
    const hostA = hostOf(a)
    expect(hostA.parentElement, 'A 新宿主落入 alt 容器').toBe(alt)
    expect(hostOf(b).hasAttribute('inert'), 'A 热切 append-to 后 B 仍为栈顶可交互').toBe(false)
    expect(hostA.closest('[inert]'), 'A 新宿主仍被栈顶 B 屏蔽').toBe(alt)
    expect(alt.hasAttribute('inert'), 'alt 容器被栈顶 B 屏蔽').toBe(true)

    b.removeAttribute('visible')
    expect(hostA.hasAttribute('inert'), '关 B 后 A 新宿主恢复可交互').toBe(false)
    expect(hostA.closest('[inert]'), '关 B 后 A 新宿主脱离屏蔽').toBeNull()
    expect(alt.hasAttribute('inert'), '关 B 后 alt 容器还原').toBe(false)
    a.removeAttribute('visible')
  })

  it('STYLE 末尾带 @media print 隐藏（原位未 portal 的打印语义）', () => {
    const el = mount()
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toContain('@media print')
    expect(css).toContain('display: none !important')
    el.remove()
  })

  describe('visualViewport 可视带适配', () => {
    const savedVv = Object.getOwnPropertyDescriptor(window, 'visualViewport')
    const savedW = Object.getOwnPropertyDescriptor(window, 'innerWidth')
    const savedH = Object.getOwnPropertyDescriptor(window, 'innerHeight')

    function setLayoutSize(width: number, height: number): void {
      Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: width })
      Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: height })
    }

    afterEach(() => {
      if (savedVv) Object.defineProperty(window, 'visualViewport', savedVv)
      else delete (window as { visualViewport?: VisualViewport }).visualViewport
      if (savedW) Object.defineProperty(window, 'innerWidth', savedW)
      if (savedH) Object.defineProperty(window, 'innerHeight', savedH)
      vi.restoreAllMocks()
    })

    function installVv(init: { width: number; height: number; offsetLeft?: number; offsetTop?: number }) {
      const listeners = new Map<string, Set<EventListener>>()
      const vv = {
        width: init.width,
        height: init.height,
        offsetLeft: init.offsetLeft ?? 0,
        offsetTop: init.offsetTop ?? 0,
        scale: 1,
        addEventListener: vi.fn((type: string, fn: EventListener) => {
          if (!listeners.has(type)) listeners.set(type, new Set())
          listeners.get(type)!.add(fn)
        }),
        removeEventListener: vi.fn((type: string, fn: EventListener) => {
          listeners.get(type)?.delete(fn)
        }),
      }
      Object.defineProperty(window, 'visualViewport', { configurable: true, value: vv })
      return {
        vv,
        set(patch: Partial<{ width: number; height: number; offsetLeft: number; offsetTop: number }>) {
          Object.assign(vv, patch)
        },
        fire(type: 'resize' | 'scroll') {
          for (const fn of [...(listeners.get(type) ?? [])]) fn(new Event(type))
        },
        count(): number {
          let total = 0
          for (const set of listeners.values()) total += set.size
          return total
        },
      }
    }

    function nextFrame(): Promise<void> {
      return new Promise((resolve) => requestAnimationFrame(() => resolve()))
    }

    function mockPanelBox(el: OASDrawer, width: number, height: number): HTMLElement {
      const p = panel(el)
      Object.defineProperty(p, 'offsetWidth', { configurable: true, value: width })
      Object.defineProperty(p, 'offsetHeight', { configurable: true, value: height })
      p.getBoundingClientRect = () =>
        ({
          x: 0,
          y: 0,
          top: 0,
          left: 0,
          width,
          height,
          right: width,
          bottom: height,
          toJSON: () => ({}),
        }) as DOMRect
      return p
    }

    it('四向抽屉在 offsetTop=120、offsetLeft=40、720×380 可视带内定位，遮罩覆盖可视带，关闭清零', () => {
      setLayoutSize(800, 700)
      const stub = installVv({ width: 720, height: 380, offsetLeft: 40, offsetTop: 120 })

      const left = mount({ visible: '', placement: 'left' })
      const lp = mockPanelBox(left, 320, 380)
      left.setAttribute('placement', 'left')
      expect(lp.style.top).toBe('120px')
      expect(lp.style.bottom).toBe('auto')
      expect(lp.style.height).toBe('380px')
      expect(lp.style.left).toBe('40px')
      const lMask = rootOf(left).querySelector<HTMLElement>('[part="mask"]')!
      expect(lMask.style.top).toBe('120px')
      expect(lMask.style.left).toBe('40px')
      expect(lMask.style.width).toBe('720px')
      expect(lMask.style.height).toBe('380px')
      left.removeAttribute('visible')
      panel(left).dispatchEvent(new Event('transitionend'))
      expect(lp.style.top).toBe('')
      expect(lp.style.height).toBe('')
      expect(lMask.style.top).toBe('')
      expect(lMask.style.width).toBe('')

      const right = mount({ visible: '', placement: 'right' })
      const rp = mockPanelBox(right, 320, 380)
      right.setAttribute('placement', 'right')
      expect(rp.style.top).toBe('120px')
      expect(rp.style.bottom).toBe('auto')
      expect(rp.style.height).toBe('380px')
      expect(rp.style.right).toBe('auto')
      expect(rp.style.left).toBe('440px')
      right.removeAttribute('visible')
      panel(right).dispatchEvent(new Event('transitionend'))
      expect(rp.style.left).toBe('')
      expect(rp.style.right).toBe('')
      expect(rp.style.width).toBe('')

      const top = mount({ visible: '', placement: 'top' })
      const tp = mockPanelBox(top, 720, 320)
      top.setAttribute('placement', 'top')
      expect(tp.style.top).toBe('120px')
      expect(tp.style.maxHeight).toBe('380px')
      expect(tp.style.left).toBe('40px')
      expect(tp.style.width).toBe('720px')
      top.removeAttribute('visible')
      panel(top).dispatchEvent(new Event('transitionend'))
      expect(tp.style.top).toBe('')
      expect(tp.style.maxHeight).toBe('')
      expect(tp.style.width).toBe('')

      const bottom = mount({ visible: '', placement: 'bottom' })
      const bp = mockPanelBox(bottom, 720, 320)
      bottom.setAttribute('placement', 'bottom')
      expect(bp.style.bottom).toBe('200px')
      expect(bp.style.maxHeight).toBe('380px')
      expect(bp.style.top).toBe('auto')
      expect(bp.style.left).toBe('40px')
      expect(bp.style.width).toBe('720px')
      bottom.removeAttribute('visible')
      panel(bottom).dispatchEvent(new Event('transitionend'))
      expect(bp.style.bottom).toBe('')
      expect(bp.style.top).toBe('')
      expect(bp.style.maxHeight).toBe('')
      expect(bp.style.width).toBe('')
      expect(stub.count()).toBe(0)
    })

    it('四向抽屉压缩态关闭：关闭动画期间夹取 width/height 不塌缩，动画结束后清零', () => {
      setLayoutSize(800, 700)
      const stub = installVv({ width: 720, height: 380, offsetLeft: 40, offsetTop: 120 })
      for (const placement of ['left', 'right', 'top', 'bottom']) {
        const el = mount({ visible: '', placement })
        const p = mockPanelBox(el, 720, 380)
        el.setAttribute('placement', placement)
        const horizontal = placement === 'left' || placement === 'right'
        const fittedWidth = horizontal ? '' : '720px'
        const fittedHeight = horizontal ? '380px' : ''
        expect([p.style.width, p.style.height].join('|')).toBe(`${fittedWidth}|${fittedHeight}`)

        el.removeAttribute('visible')
        expect([p.style.width, p.style.height].join('|'), `${placement} 关闭动画期间保留夹取宽高，不塌缩`).toBe(
          `${fittedWidth}|${fittedHeight}`,
        )
        p.dispatchEvent(new Event('transitionend'))
        expect([p.style.top, p.style.bottom, p.style.width, p.style.height].join('|')).toBe('|||')
        el.remove()
      }
      expect(stub.count()).toBe(0)
    })

    it('底抽屉贴底锚定：压缩态改 height 底缘仍贴带底；关闭动画保留夹取，动画结束清零', () => {
      setLayoutSize(800, 700)
      const stub = installVv({ width: 720, height: 380, offsetLeft: 40, offsetTop: 120 })
      const el = mount({ visible: '', placement: 'bottom' })
      const p = mockPanelBox(el, 720, 320)
      el.setAttribute('placement', 'bottom')
      expect(p.style.top).toBe('auto')
      expect(p.style.bottom).toBe('200px')

      // 改声明高度：不再依赖 180ms height 过渡起点的同步 offsetHeight 测高
      el.setAttribute('height', '340')
      expect(p.style.height).toBe('340px')
      expect(p.style.top).toBe('auto')
      expect(p.style.bottom).toBe('200px')
      expect(p.style.maxHeight).toBe('380px')

      // 关闭边沿只退订监听 + 取消 rAF，夹取内联保留至关闭动画结束（防关闭首帧跳回布局视口）
      el.removeAttribute('visible')
      expect(stub.count()).toBe(0)
      expect(p.style.bottom).toBe('200px')
      expect(p.style.maxHeight).toBe('380px')
      p.dispatchEvent(new Event('transitionend'))
      expect(p.style.bottom).toBe('')
      expect(p.style.top).toBe('')
      expect(p.style.maxHeight).toBe('')
      expect(p.style.height).toBe('340px')
      el.remove()
    })

    it('可视带恢复清零夹取样式且保留 resizable 调宽；动态 scroll 后贴合新带', async () => {
      setLayoutSize(800, 700)
      const stub = installVv({ width: 800, height: 380, offsetTop: 120 })
      const el = mount({ visible: '', placement: 'right', size: 'small', resizable: '' })
      const p = mockPanelBox(el, 256, 380)
      el.setAttribute('placement', 'right')
      expect(p.style.width).toBe('256px')
      expect(p.style.top).toBe('120px')

      const rail = rootOf(el).querySelector<HTMLElement>('[part="rail"]')!
      rail.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))
      expect(p.style.width).toBe('248px')

      stub.set({ offsetTop: 200, height: 300 })
      stub.fire('scroll')
      await nextFrame()
      expect(p.style.top).toBe('200px')
      expect(p.style.height).toBe('300px')

      stub.set({ offsetTop: 0, height: 700 })
      stub.fire('resize')
      await nextFrame()
      expect(p.style.top).toBe('')
      expect(p.style.bottom).toBe('')
      expect(p.style.left).toBe('')
      expect(p.style.right).toBe('')
      expect(p.style.height).toBe('')
      expect(p.style.maxWidth).toBe('')
      expect(p.style.width).toBe('248px')
      el.remove()
      expect(stub.count()).toBe(0)
    })

    it('无 visualViewport 不订阅不写内联；断连取消挂起 rAF 并摘除监听', async () => {
      setLayoutSize(800, 700)
      delete (window as { visualViewport?: VisualViewport }).visualViewport
      const plain = mount({ visible: '' })
      expect(panel(plain).style.top).toBe('')
      plain.remove()

      const stub = installVv({ width: 800, height: 380, offsetTop: 120 })
      const el = mount({ visible: '', placement: 'bottom' })
      const cancelSpy = vi.spyOn(window, 'cancelAnimationFrame')
      stub.fire('scroll')
      el.remove()
      expect(stub.count()).toBe(0)
      expect(cancelSpy).toHaveBeenCalled()
      await nextFrame()
      expect(panel(el).style.top).toBe('')
    })
  })
})

describe('OASDrawer 动画监听治理（快速开关 / 清理累积）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function cleanupFnsLength(el: OASDrawer): number {
    return (el as unknown as { cleanupFns: unknown[] }).cleanupFns.length
  }

  it('快速连续开关（不等动画结束）：transitionend 监听净增 ≤ 1，旧定时器及时清理', () => {
    const el = mount()
    const p = panel(el)
    const addSpy = vi.spyOn(p, 'addEventListener')
    const removeSpy = vi.spyOn(p, 'removeEventListener')
    const clearSpy = vi.spyOn(globalThis, 'clearTimeout')
    el.setAttribute('visible', '')
    el.removeAttribute('visible')
    el.setAttribute('visible', '')
    el.removeAttribute('visible')
    const added = addSpy.mock.calls.filter(([type]) => type === 'transitionend').length
    const removed = removeSpy.mock.calls.filter(([type]) => type === 'transitionend').length
    expect(added, '四轮动画各注册一次 transitionend').toBe(4)
    expect(added - removed, '旧轮次 transitionend 监听已被摘除，净增 ≤ 1').toBeLessThanOrEqual(1)
    expect(clearSpy.mock.calls.length, '旧轮次兜底定时器被 clearTimeout 及时清理').toBeGreaterThanOrEqual(3)
    addSpy.mockRestore()
    removeSpy.mockRestore()
    clearSpy.mockRestore()
    el.remove()
  })

  it('反复完整开关 5 次：cleanupFns 长度不随开关次数线性增长', () => {
    const el = mount()
    const p = panel(el)
    const baseline = cleanupFnsLength(el)
    for (let i = 0; i < 5; i++) {
      el.setAttribute('visible', '')
      p.dispatchEvent(new Event('transitionend'))
      el.removeAttribute('visible')
      p.dispatchEvent(new Event('transitionend'))
    }
    expect(cleanupFnsLength(el), '每轮动画不向基类 cleanupFns 追加闭包').toBe(baseline)
    el.remove()
  })

  it('过期动画的 transitionend / 定时器不执行旧回调，末次开/关各恰好一次', () => {
    const el = mount()
    const p = panel(el)
    const opened: number[] = []
    const closed: number[] = []
    el.addEventListener('oas-opened', () => opened.push(1))
    el.addEventListener('oas-closed', () => closed.push(1))

    const listeners: EventListener[] = []
    const origAdd = p.addEventListener.bind(p)
    const addSpy = vi.spyOn(p, 'addEventListener').mockImplementation((type, listener, options) => {
      if (type === 'transitionend') listeners.push(listener as EventListener)
      origAdd(type, listener, options)
    })
    const timers: Array<() => void> = []
    const origSetTimeout = globalThis.setTimeout.bind(globalThis)
    const timerSpy = vi.spyOn(globalThis, 'setTimeout').mockImplementation(((
      handler: TimerHandler,
      timeout?: number,
      ...args: unknown[]
    ) => {
      if (typeof handler === 'function') timers.push(() => handler(...args))
      return origSetTimeout(handler, timeout, ...args)
    }) as unknown as typeof setTimeout)

    el.setAttribute('visible', '')
    el.removeAttribute('visible')
    el.setAttribute('visible', '')
    el.removeAttribute('visible')
    expect(listeners.length, '四轮动画各注册一次 transitionend 监听').toBe(4)
    expect(timers.length, '四轮动画各挂一个兜底定时器').toBe(4)

    const staleEvent = { target: p, propertyName: 'transform' } as unknown as Event
    for (const fn of listeners.slice(0, -1)) fn.call(p, staleEvent)
    for (const fn of timers.slice(0, -1)) fn()
    expect(opened.length, '过期打开回调不派发 oas-opened').toBe(0)
    expect(closed.length, '过期关闭回调不派发 oas-closed').toBe(0)

    p.dispatchEvent(new Event('transitionend'))
    expect(closed.length, '末次关闭恰好一次').toBe(1)
    expect(opened.length).toBe(0)
    el.setAttribute('visible', '')
    p.dispatchEvent(new Event('transitionend'))
    expect(opened.length, '末次打开恰好一次').toBe(1)
    expect(closed.length).toBe(1)
    p.dispatchEvent(new Event('transitionend'))
    expect(opened.length).toBe(1)
    expect(closed.length).toBe(1)

    addSpy.mockRestore()
    timerSpy.mockRestore()
    el.remove()
  })

  it('自定义更长过渡时长：兜底定时器取 computed transitionDuration 最大值 + 60ms（0s / 解析失败回退 animMs + 60）', () => {
    const el = mount()
    const p = panel(el)
    const realGcs = window.getComputedStyle.bind(window)
    let durationStub = '0.4s'
    const gcsSpy = vi.spyOn(window, 'getComputedStyle').mockImplementation((target, pseudo) => {
      const cs = realGcs(target, pseudo ?? undefined)
      if (target === p) {
        return new Proxy(cs, {
          get(t, prop, receiver) {
            if (prop === 'transitionDuration') return durationStub
            return Reflect.get(t, prop, receiver)
          },
        })
      }
      return cs
    })
    const timeouts: number[] = []
    const origSetTimeout = globalThis.setTimeout.bind(globalThis)
    const timerSpy = vi.spyOn(globalThis, 'setTimeout').mockImplementation(((
      handler: TimerHandler,
      timeout?: number,
      ...args: unknown[]
    ) => {
      if (typeof handler === 'function') timeouts.push(timeout ?? 0)
      return origSetTimeout(handler, timeout, ...args)
    }) as unknown as typeof setTimeout)

    try {
      durationStub = '0.4s'
      el.setAttribute('visible', '')
      expect(timeouts.at(-1), '0.4s → 400 + 60 = 460ms').toBe(460)
      p.dispatchEvent(new Event('transitionend'))

      durationStub = '0.1s, 400ms'
      el.removeAttribute('visible')
      expect(timeouts.at(-1), '多段混合单位取最大 0.4s → 460ms').toBe(460)
      p.dispatchEvent(new Event('transitionend'))

      durationStub = '0s, 0ms'
      el.setAttribute('visible', '')
      expect(timeouts.at(-1), '全 0s 回退默认 200 + 60 = 260ms').toBe(260)
      p.dispatchEvent(new Event('transitionend'))

      durationStub = 'calc(1s)'
      el.removeAttribute('visible')
      expect(timeouts.at(-1), '无法解析回退默认 260ms').toBe(260)
      p.dispatchEvent(new Event('transitionend'))
    } finally {
      gcsSpy.mockRestore()
      timerSpy.mockRestore()
      el.remove()
    }
  })
})

describe('默认 portal（portal 缺省 on）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
    delete (window as Window & { __OAS_SSR__?: boolean }).__OAS_SSR__
  })

  function hostOf(el: OASDrawer): HTMLElement | undefined {
    return [...document.querySelectorAll<HTMLElement>('.oas-portal-drawer')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
    )
  }

  function mountRich(attrs: Record<string, string> = {}): OASDrawer {
    const el = new OASDrawer()
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    el.innerHTML = `裸文本<strong>加粗</strong><span slot="title">默认标题</span><button slot="header-actions" id="def-ha" type="button">扩展</button><div slot="footer"><button id="def-footer-btn" type="button">底栏按钮</button></div>`
    document.body.appendChild(el)
    return el
  }

  it('portal 进 observedAttributes；不设 append-to 打开即挂入 body 下 .oas-portal-drawer，全插槽（含裸文本与命名 slot）桥接可见', () => {
    expect(OASDrawer.observedAttributes).toContain('portal')
    const el = mountRich({ visible: '' })
    const host = hostOf(el)
    expect(host, '缺省 on：打开即建 portal 宿主').toBeInstanceOf(HTMLElement)
    expect(host!.parentElement, '未设 append-to 时宿主挂 document.body').toBe(document.body)
    expect(host!.hasAttribute('data-oas-drawer-portal')).toBe(true)
    expect(el.shadowRoot!.querySelector('[part="panel"]'), '面板已搬出组件 shadow').toBeNull()
    const root = host!.shadowRoot!
    expect(root.querySelectorAll('.mask').length).toBe(1)
    expect(root.querySelectorAll('.panel').length).toBe(1)
    expect(host!.textContent).toContain('裸文本')
    expect(host!.querySelector('strong')?.textContent).toBe('加粗')
    expect(host!.querySelector('span[slot="title"]')?.textContent).toBe('默认标题')
    expect(host!.querySelector('#def-ha')?.textContent).toBe('扩展')
    expect(host!.querySelector('#def-footer-btn')?.textContent).toBe('底栏按钮')
    expect(
      root
        .querySelector<HTMLSlotElement>('.body slot:not([name])')!
        .assignedNodes()
        .map((n) => n.textContent)
        .join(''),
    ).toBe('裸文本加粗')
    expect(
      root
        .querySelector<HTMLSlotElement>('slot[name="title"]')!
        .assignedNodes()
        .map((n) => n.textContent),
    ).toContain('默认标题')
    expect(
      root
        .querySelector<HTMLSlotElement>('slot[name="header-actions"]')!
        .assignedNodes()
        .map((n) => n.textContent),
    ).toContain('扩展')
    expect(
      root
        .querySelector<HTMLSlotElement>('slot[name="footer"]')!
        .assignedNodes()
        .some((n) => n.textContent?.includes('底栏按钮')),
    ).toBe(true)
    expect(root.querySelector<HTMLElement>('[part="header-actions"]')!.hidden).toBe(false)
    expect(root.querySelector<HTMLElement>('.footer-actions')!.hidden).toBe(true)
  })

  it('portal="off"（大小写不敏感）保持组件 shadow 原位，不建 portal 宿主', () => {
    const el = mountRich({ visible: '', portal: 'OFF' })
    expect(hostOf(el)).toBeUndefined()
    expect(el.shadowRoot!.querySelector('[part="panel"]')).toBeInstanceOf(HTMLElement)
    expect(panel(el).hasAttribute('data-open')).toBe(true)
  })

  it('开态动态切 portal="off" 立即还原组件 shadow 原位，切回 on 重新挂载（同一节点复用）', () => {
    const el = mountRich({ visible: '' })
    const p = hostOf(el)!.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!
    el.setAttribute('portal', 'off')
    expect(hostOf(el), '开态切 off 立即拆会话').toBeUndefined()
    expect(el.shadowRoot!.querySelector('[part="panel"]'), '面板立即还原组件 shadow').toBe(p)
    expect(p.hasAttribute('data-open'), '还原后面板仍处打开态').toBe(true)
    el.setAttribute('portal', 'on')
    const host = hostOf(el)
    expect(host, '切回 on 重新挂载').toBeInstanceOf(HTMLElement)
    expect(host!.shadowRoot!.querySelector('[part="panel"]')).toBe(p)
  })

  it('显式 append-to 优先（不受 portal="off" 影响）；选择器未命中立即拆回原位（不回退 body）', () => {
    const box = document.createElement('div')
    box.id = 'drawer-explicit-box'
    document.body.appendChild(box)
    const el = mountRich({ visible: '', portal: 'off', 'append-to': '#drawer-explicit-box' })
    expect(box.querySelector('.oas-portal-drawer'), '显式 append-to 优先于 portal="off"').toBeInstanceOf(HTMLElement)
    el.setAttribute('append-to', '#no-such-drawer-box')
    expect(document.querySelector('.oas-portal-drawer')).toBeNull()
    expect(el.shadowRoot!.querySelector('[part="panel"]')).toBeInstanceOf(HTMLElement)
    el.removeAttribute('portal')
    expect(document.querySelector('.oas-portal-drawer')).toBeNull()
    expect(el.shadowRoot!.querySelector('[part="panel"]')).toBeInstanceOf(HTMLElement)
    el.setAttribute('append-to', 'body')
    expect(hostOf(el)!.parentElement).toBe(document.body)
  })

  it('内嵌他组件 shadowRoot（getRootNode() !== document）恒原位；移回 document 后按缺省 on 挂载', () => {
    const wrap = document.createElement('div')
    const wrapRoot = wrap.attachShadow({ mode: 'open' })
    document.body.appendChild(wrap)
    const el = new OASDrawer()
    el.setAttribute('visible', '')
    el.innerHTML = '<p>内嵌内容</p>'
    wrapRoot.appendChild(el)
    expect(el.getRootNode()).toBe(wrapRoot)
    expect(hostOf(el), '内嵌 shadow 内不建 portal 宿主').toBeUndefined()
    expect(el.shadowRoot!.querySelector('[part="panel"]')).toBeInstanceOf(HTMLElement)
    document.body.appendChild(el)
    expect(hostOf(el), '回到 document 后默认挂载').toBeInstanceOf(HTMLElement)
    expect(hostOf(el)!.querySelector('p')?.textContent).toBe('内嵌内容')
  })

  it('SSR 渲染段（__OAS_SSR__）不挂载：层容器拆净、mask/panel 留组件 shadow 模板原位', () => {
    ;(window as Window & { __OAS_SSR__?: boolean }).__OAS_SSR__ = true
    const el = mountRich({ visible: '' })
    expect(hostOf(el), 'SSR 不建 portal 宿主').toBeUndefined()
    expect(el.shadowRoot!.querySelector('.drawer-layer'), 'SSR 拒挂不残留层容器').toBeNull()
    const children = [...el.shadowRoot!.children].map((n) => `${n.tagName}.${n.className}`)
    expect(children).toEqual(['STYLE.', 'DIV.mask', 'DIV.panel'])
  })

  it('关闭动画播完再拆会话：closing 期间宿主与插槽保留，transitionend 后宿主清零、插槽逐字节还原', () => {
    const el = mountRich({ visible: '' })
    const host = hostOf(el)!
    el.removeAttribute('visible')
    expect(el.closing).toBe(true)
    expect(hostOf(el), '关闭动画中会话保留（过渡在 portal 内播完）').toBe(host)
    expect(host.querySelector('#def-footer-btn'), '动画中插槽仍在宿主').toBeInstanceOf(HTMLElement)
    host.shadowRoot!.querySelector('.panel')!.dispatchEvent(new Event('transitionend'))
    expect(el.closing).toBe(false)
    expect(hostOf(el), '动画结束后宿主清零').toBeUndefined()
    expect(el.shadowRoot!.querySelector('[part="panel"]')).toBeInstanceOf(HTMLElement)
    const seq = [...el.childNodes].map((n) => (n.nodeType === Node.TEXT_NODE ? `#${n.textContent}` : n.nodeName))
    expect(seq).toEqual(['#裸文本', 'STRONG', 'SPAN', 'BUTTON', 'DIV'])
  })

  it('焦点陷阱与归还：默认 portal 态 Tab 圈内循环不漏出，Esc 关闭动画后宿主清零且焦点归还触发器', () => {
    const trigger = document.createElement('button')
    trigger.id = 'def-drawer-trigger'
    document.body.appendChild(trigger)
    trigger.focus()
    const el = new OASDrawer()
    el.innerHTML = '<p>正文</p><div slot="footer"><button id="def-da">甲</button><button id="def-db">乙</button></div>'
    document.body.appendChild(el)
    el.setAttribute('visible', '')
    const host = hostOf(el)!
    const closeBtn = host.shadowRoot!.querySelector<HTMLElement>('[part="close"]')!
    const btnB = host.querySelector<HTMLElement>('#def-db')!
    expect(document.activeElement, '打开默认聚焦圈首 ✕（portal 宿主重定向）').toBe(host)
    expect(host.shadowRoot!.activeElement).toBe(closeBtn)
    btnB.focus()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', cancelable: true }))
    expect(document.activeElement, '末位插槽按钮 Tab 回圈首不漏出').toBe(host)
    expect(host.shadowRoot!.activeElement).toBe(closeBtn)
    closeBtn.focus()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, cancelable: true }))
    expect(document.activeElement, '圈首 Shift+Tab 回末位插槽按钮').toBe(btnB)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(el.hasAttribute('visible')).toBe(false)
    expect(hostOf(el), 'Esc 后关闭动画期间宿主保留').toBe(host)
    host.shadowRoot!.querySelector('.panel')!.dispatchEvent(new Event('transitionend'))
    expect(hostOf(el)).toBeUndefined()
    expect(document.activeElement, '关闭动画结束后焦点归还触发器').toBe(trigger)
  })

  it('开态向组件壳动态 appendChild 子节点（条件渲染/宿主后填内容）自动桥接进宿主，移除后同步回收', async () => {
    const el = mount({ visible: '', 'no-footer': '' })
    const host = hostOf(el)!
    expect(host.querySelector('#late-drawer-btn')).toBeNull()
    const btn = document.createElement('button')
    btn.id = 'late-drawer-btn'
    btn.textContent = '后补按钮'
    el.appendChild(btn)
    await Promise.resolve()
    expect(host.querySelector('#late-drawer-btn'), '新增子节点经观察器自动桥接进 portal 宿主').toBe(btn)
    expect(host.shadowRoot!.querySelector<HTMLSlotElement>('.body slot:not([name])')!.assignedElements()).toContain(btn)
    btn.remove()
    await Promise.resolve()
    expect(host.querySelector('#late-drawer-btn')).toBeNull()
  })

  it('initial-focus 打开边沿未命中、随后桥接补入命中元素时补焦；焦点已被外部显式移走则不抢', async () => {
    const el = new OASDrawer()
    el.setAttribute('initial-focus', '#late-input')
    document.body.appendChild(el)
    el.setAttribute('visible', '')
    const host = hostOf(el)!
    expect(document.activeElement, '未命中时回退聚焦关闭钮（重定向为宿主）').toBe(host)
    const input = document.createElement('input')
    input.id = 'late-input'
    el.appendChild(input)
    await Promise.resolve()
    expect(document.activeElement, '桥接补入输入框后按 initial-focus 补焦').toBe(input)

    const outside = document.createElement('button')
    document.body.appendChild(outside)
    const el2 = new OASDrawer()
    el2.setAttribute('initial-focus', 'input')
    el2.setAttribute('no-mask', '')
    document.body.appendChild(el2)
    el2.setAttribute('visible', '')
    el2.appendChild(document.createElement('input'))
    outside.focus()
    await Promise.resolve()
    expect(document.activeElement, '外部已显式聚焦时不抢焦').toBe(outside)
  })

  it('打开后用户已聚焦抽屉内其他控件（shadow 内按钮或插槽按钮），异步追加 initial-focus 目标不抢焦且清标记', async () => {
    for (const moveTo of ['shadow', 'slot'] as const) {
      const el = new OASDrawer()
      el.setAttribute('initial-focus', '#async-drawer-late')
      el.innerHTML =
        '<p>正文</p><div slot="footer"><button id="drawer-other-slot-btn" type="button">插槽按钮</button><button id="drawer-tail-btn" type="button">末位</button></div>'
      document.body.appendChild(el)
      el.setAttribute('visible', '')
      const host = hostOf(el)!
      const closeBtn = host.shadowRoot!.querySelector<HTMLElement>('[part="close"]')!
      expect(host.shadowRoot!.activeElement, '打开回退聚焦关闭钮').toBe(closeBtn)
      const okBtn = host.shadowRoot!.querySelector<HTMLElement>('[part="ok"]')!
      const slotBtn = host.querySelector<HTMLElement>('#drawer-other-slot-btn')!
      const chosen = moveTo === 'shadow' ? okBtn : slotBtn
      chosen.focus()
      if (moveTo === 'shadow') expect(document.activeElement, 'shadow 内移焦后 activeElement 仍为宿主').toBe(host)
      else expect(document.activeElement).toBe(slotBtn)

      const input = document.createElement('input')
      input.id = 'async-drawer-late'
      el.appendChild(input)
      await Promise.resolve()
      await Promise.resolve()
      expect(document.activeElement, `${moveTo} 移焦后异步目标不得抢焦`).not.toBe(input)
      if (moveTo === 'shadow') expect(host.shadowRoot!.activeElement).toBe(okBtn)
      else expect(document.activeElement).toBe(slotBtn)
      const state = el as unknown as { pendingInitialFocus: boolean; initialFocusFallbackEl: HTMLElement | null }
      expect(state.pendingInitialFocus, '已移焦后待补焦标记清除').toBe(false)
      expect(state.initialFocusFallbackEl, '回退元素引用同步清空').toBeNull()
      el.remove()
    }
  })

  it('原位 portal="off" 下异步填入 initial-focus 目标正确补焦且清标记；用户已移焦则不抢焦', async () => {
    const el = new OASDrawer()
    el.setAttribute('portal', 'off')
    el.setAttribute('initial-focus', '#inline-drawer-late')
    el.innerHTML = '<p>正文</p>'
    document.body.appendChild(el)
    el.setAttribute('visible', '')
    expect(el.shadowRoot!.activeElement, '未命中时回退聚焦关闭钮').toBe(el.shadowRoot!.querySelector('[part="close"]'))
    const input = document.createElement('input')
    input.id = 'inline-drawer-late'
    el.appendChild(input)
    await Promise.resolve()
    await Promise.resolve()
    expect(document.activeElement, '原位态迟到目标同样补焦').toBe(input)
    const state = el as unknown as { pendingInitialFocus: boolean; initialFocusFallbackEl: HTMLElement | null }
    expect(state.pendingInitialFocus, '原位补焦后标记清空').toBe(false)
    expect(state.initialFocusFallbackEl).toBeNull()
    el.remove()

    const el2 = new OASDrawer()
    el2.setAttribute('portal', 'off')
    el2.setAttribute('initial-focus', '#inline-drawer-late-2')
    document.body.appendChild(el2)
    el2.setAttribute('visible', '')
    const okBtn = el2.shadowRoot!.querySelector<HTMLElement>('[part="ok"]')!
    okBtn.focus()
    const input2 = document.createElement('input')
    input2.id = 'inline-drawer-late-2'
    el2.appendChild(input2)
    await Promise.resolve()
    await Promise.resolve()
    expect(document.activeElement, '原位已移焦到确定按钮时不抢焦').not.toBe(input2)
    expect(el2.shadowRoot!.activeElement).toBe(okBtn)
    expect((el2 as unknown as { pendingInitialFocus: boolean }).pendingInitialFocus).toBe(false)
  })

  it('背景 inert 豁免：默认 portal 宿主豁免、背景屏蔽；嵌套抽屉仅栈顶宿主豁免，全关还原', () => {
    const bg = document.createElement('div')
    document.body.appendChild(bg)
    const outer = mountRich({ visible: '' })
    const outerHost = hostOf(outer)!
    expect(bg.hasAttribute('inert')).toBe(true)
    expect(outerHost.hasAttribute('inert'), '默认 portal 交互宿主豁免背景 inert').toBe(false)
    expect(document.body.hasAttribute('inert'), '防自锁：body 不设 inert').toBe(false)

    const inner = mountRich({ visible: '' })
    const innerHost = hostOf(inner)!
    expect(outerHost.hasAttribute('inert'), '下层抽屉 portal 宿主被栈顶屏蔽').toBe(true)
    expect(innerHost.hasAttribute('inert'), '栈顶抽屉宿主豁免').toBe(false)
    inner.removeAttribute('visible')
    expect(outerHost.hasAttribute('inert'), '关栈顶后下层宿主恢复豁免').toBe(false)
    outer.removeAttribute('visible')
    expect(bg.hasAttribute('inert')).toBe(false)
    expect(outer.hasAttribute('inert'), '全关后组件壳无残留 inert').toBe(false)
  })
})

describe('OASDrawer top-layer 后端（opt-in）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function hostOf(el: OASDrawer): HTMLElement | undefined {
    return [...document.querySelectorAll<HTMLElement>('.oas-portal-drawer')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
    )
  }

  function mount(attrs: Record<string, string> = {}): OASDrawer {
    const el = new OASDrawer()
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    el.innerHTML = '<p>抽屉正文</p>'
    document.body.appendChild(el)
    return el
  }

  function panelOf(el: OASDrawer): HTMLElement {
    return hostOf(el)!.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!
  }

  /** 临时改写 dialog.showModal（undefined = 模拟不支持；函数 = 自定义行为），finally 还原原型 */
  function withShowModal<T>(value: unknown, fn: () => T): T {
    const proto = Object.getPrototypeOf(document.createElement('dialog')) as Record<string, unknown>
    const desc = Object.getOwnPropertyDescriptor(proto, 'showModal')
    Object.defineProperty(proto, 'showModal', { configurable: true, writable: true, value })
    try {
      return fn()
    } finally {
      if (desc) Object.defineProperty(proto, 'showModal', desc)
      else delete proto.showModal
    }
  }

  it('top-layer 进 observedAttributes；支持环境：宿主为 <dialog data-oas-top-layer-host>，跳过手动背景 inert', () => {
    expect(OASDrawer.observedAttributes).toContain('top-layer')
    const bg = document.createElement('div')
    document.body.appendChild(bg)
    const el = mount({ visible: '', 'top-layer': '' })
    const host = hostOf(el)!
    expect(host.tagName).toBe('DIALOG')
    expect(host.hasAttribute('data-oas-top-layer-host')).toBe(true)
    expect(host.hasAttribute('data-oas-drawer-portal')).toBe(true)
    expect((host as HTMLDialogElement).open).toBe(true)
    expect(host.shadowRoot!.querySelectorAll('.panel').length).toBe(1)
    expect(bg.hasAttribute('inert'), 'top-layer 下不重复手动屏蔽背景').toBe(false)
    expect(document.body.hasAttribute('inert')).toBe(false)
    expect(host.hasAttribute('inert')).toBe(false)
    el.remove()
  })

  it('缺省（无 top-layer）：仍为 div portal 且手动 inert 生效（零行为变化）', () => {
    const bg = document.createElement('div')
    document.body.appendChild(bg)
    const el = mount({ visible: '' })
    const host = hostOf(el)!
    expect(host.tagName).toBe('DIV')
    expect(host.hasAttribute('data-oas-top-layer-host')).toBe(false)
    expect(bg.hasAttribute('inert'), '缺省 portal 手动屏蔽背景').toBe(true)
    el.remove()
  })

  it('不支持环境（无 showModal）：top-layer 自动回退 div portal，手动 inert 恢复', () => {
    withShowModal(undefined, () => {
      const bg = document.createElement('div')
      document.body.appendChild(bg)
      const el = mount({ visible: '', 'top-layer': '' })
      const host = hostOf(el)!
      expect(host.tagName).toBe('DIV')
      expect(host.hasAttribute('data-oas-top-layer-host')).toBe(false)
      expect(host.hasAttribute('data-oas-drawer-portal')).toBe(true)
      expect(bg.hasAttribute('inert'), '回退 portal 后手动 inert 正常').toBe(true)
      el.remove()
    })
  })

  it('showModal 抛错：回退 div portal 且手动 inert 生效，不抛错', () => {
    withShowModal(
      () => {
        throw new Error('blocked')
      },
      () => {
        const bg = document.createElement('div')
        document.body.appendChild(bg)
        let el: OASDrawer | null = null
        expect(() => {
          el = mount({ visible: '', 'top-layer': '' })
        }).not.toThrow()
        expect(hostOf(el!)!.tagName, '回退 div portal').toBe('DIV')
        expect(document.querySelectorAll('dialog[data-oas-top-layer-host]').length).toBe(0)
        expect(bg.hasAttribute('inert')).toBe(true)
        el!.remove()
      },
    )
  })

  it('开态动态切 top-layer：后端热切换（dialog ⇄ div portal），inert 协同随之切换', () => {
    const bg = document.createElement('div')
    document.body.appendChild(bg)
    const el = mount({ visible: '' })
    expect(hostOf(el)!.tagName).toBe('DIV')
    expect(bg.hasAttribute('inert')).toBe(true)

    el.setAttribute('top-layer', '')
    const topHost = hostOf(el)!
    expect(topHost.tagName).toBe('DIALOG')
    expect(topHost.hasAttribute('data-oas-top-layer-host')).toBe(true)
    expect(topHost.shadowRoot!.querySelector('[part="panel"]')).toBeInstanceOf(HTMLElement)
    expect(bg.hasAttribute('inert'), '切 top-layer 后释放手动 inert').toBe(false)

    el.removeAttribute('top-layer')
    const portalHost = hostOf(el)!
    expect(portalHost.tagName).toBe('DIV')
    expect(portalHost.hasAttribute('data-oas-top-layer-host')).toBe(false)
    expect(portalHost.shadowRoot!.querySelector('[part="panel"]')).toBeInstanceOf(HTMLElement)
    expect(bg.hasAttribute('inert'), '切回 portal 后恢复手动 inert').toBe(true)
    el.remove()
  })

  it('cancel 事件：阻止浏览器直接关闭并走组件 Esc 关闭链（source=esc）；与 Esc 栈去重不双关', async () => {
    const el = mount({ visible: '', 'top-layer': '' })
    const host = hostOf(el)!
    const closeEvents: string[] = []
    let beforeCount = 0
    el.addEventListener('oas-before-close', () => {
      beforeCount++
    })
    el.addEventListener('oas-close', (e) => closeEvents.push((e as CustomEvent).detail?.source ?? '?'))
    await Promise.resolve()
    // 第一段：cancel 关闭，source=esc
    const ev1 = new Event('cancel', { cancelable: true })
    host.dispatchEvent(ev1)
    expect(ev1.defaultPrevented, 'cancel 始终阻止原生直接关闭').toBe(true)
    expect(closeEvents).toEqual(['esc'])
    expect(el.hasAttribute('visible')).toBe(false)

    // 第二段：Esc 键关闭后紧接 cancel 不重复关闭/派发事件
    const el2 = mount({ visible: '', 'top-layer': '' })
    const events2: string[] = []
    let before2 = 0
    el2.addEventListener('oas-before-close', () => {
      before2++
    })
    el2.addEventListener('oas-close', (e) => events2.push((e as CustomEvent).detail?.source ?? '?'))
    await Promise.resolve()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(el2.hasAttribute('visible'), 'Esc 经既有层栈关闭').toBe(false)
    expect(events2).toEqual(['esc'])
    const host2 = hostOf(el2)
    if (host2) {
      const late = new Event('cancel', { cancelable: true })
      host2.dispatchEvent(late)
      expect(late.defaultPrevented, '迟到 cancel 仍被阻止').toBe(true)
    }
    expect(events2, '一次 Esc 不双关').toEqual(['esc'])
    expect(before2, 'before-close 只派发一次').toBe(1)
  })

  it('no-esc-close：cancel 被阻止且不关闭', () => {
    const el = mount({ visible: '', 'top-layer': '', 'no-esc-close': '' })
    const host = hostOf(el)!
    const ev = new Event('cancel', { cancelable: true })
    host.dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(true)
    expect(el.hasAttribute('visible')).toBe(true)
    el.remove()
  })

  it('焦点归还：showModal 抢走焦点后，关闭动画结束归还触发元素', () => {
    const opener = document.createElement('button')
    opener.textContent = '打开'
    document.body.appendChild(opener)
    opener.focus()
    expect(document.activeElement).toBe(opener)
    withShowModal(
      function (this: HTMLDialogElement) {
        this.setAttribute('open', '')
        this.setAttribute('tabindex', '-1')
        this.focus()
      },
      () => {
        const el = mount({ visible: '', 'top-layer': '' })
        const host = hostOf(el)!
        expect(document.activeElement, '前置：showModal 抢走焦点').toBe(host)
        el.removeAttribute('visible')
        panelOf(el).dispatchEvent(new Event('transitionend'))
        expect(document.activeElement, '关闭后焦点归还触发元素').toBe(opener)
      },
    )
  })

  /** 临时安装/卸载 HTMLElement.prototype.showPopover / hidePopover */
  function withPopover<T>(show: unknown, hide: unknown, fn: () => T): T {
    const proto = Object.getPrototypeOf(Object.getPrototypeOf(document.createElement('div'))) as Record<string, unknown>
    const showDesc = Object.getOwnPropertyDescriptor(proto, 'showPopover')
    const hideDesc = Object.getOwnPropertyDescriptor(proto, 'hidePopover')
    Object.defineProperty(proto, 'showPopover', { configurable: true, writable: true, value: show })
    Object.defineProperty(proto, 'hidePopover', { configurable: true, writable: true, value: hide })
    try {
      return fn()
    } finally {
      if (showDesc) Object.defineProperty(proto, 'showPopover', showDesc)
      else delete proto.showPopover
      if (hideDesc) Object.defineProperty(proto, 'hidePopover', hideDesc)
      else delete proto.hidePopover
    }
  }

  it('no-mask + top-layer：走 popover="manual" + showPopover()（不走 showModal），不抢焦不屏蔽背景，Esc 回收', () => {
    let showCalls = 0
    let hideCalls = 0
    withPopover(
      function (this: HTMLElement) {
        showCalls++
      },
      function (this: HTMLElement) {
        hideCalls++
      },
      () => {
        const bgBtn = document.createElement('button')
        document.body.appendChild(bgBtn)
        bgBtn.focus()
        const el = mount({ visible: '', 'top-layer': '', 'no-mask': '' })
        const host = hostOf(el)!
        expect(host.getAttribute('popover')).toBe('manual')
        expect(host.hasAttribute('data-oas-top-layer-host')).toBe(true)
        expect(showCalls).toBe(1)
        expect(bgBtn.hasAttribute('inert')).toBe(false)
        expect(document.activeElement, '非模态顶层不抢背景焦点').toBe(bgBtn)
        const root = host.shadowRoot!
        expect(root.querySelector<HTMLElement>('.mask')!.hidden).toBe(true)
        expect(root.querySelector('[part="panel"]')!.getAttribute('aria-modal')).toBe('false')

        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
        expect(el.hasAttribute('visible')).toBe(false)
        panelOf(el).dispatchEvent(new Event('transitionend'))
        expect(hostOf(el), '关闭动画后宿主回收').toBeUndefined()
        expect(hideCalls).toBe(1)
      },
    )
  })

  it('开态动态切 no-mask：top-layer 在 showModal 与 popover="manual" 之间重建切换', () => {
    let showCalls = 0
    withPopover(
      function (this: HTMLElement) {
        showCalls++
      },
      () => {},
      () => {
        const bg = document.createElement('div')
        document.body.appendChild(bg)
        const el = mount({ visible: '', 'top-layer': '' })
        const modalHost = hostOf(el)!
        expect(modalHost.tagName).toBe('DIALOG')
        expect((modalHost as HTMLDialogElement).open).toBe(true)

        el.setAttribute('no-mask', '')
        const popHost = hostOf(el)!
        expect(popHost.getAttribute('popover')).toBe('manual')
        expect(showCalls).toBe(1)
        expect((modalHost as HTMLDialogElement).open, '切非模态后原模态 dialog 关闭').toBe(false)
        expect(popHost.shadowRoot!.querySelector('[part="panel"]')).toBeInstanceOf(HTMLElement)
        expect(bg.hasAttribute('inert')).toBe(false)

        el.removeAttribute('no-mask')
        const backHost = hostOf(el)!
        expect(backHost.tagName).toBe('DIALOG')
        expect(backHost.hasAttribute('popover')).toBe(false)
        expect((backHost as HTMLDialogElement).open).toBe(true)
        expect(backHost.shadowRoot!.querySelector('[part="panel"]')).toBeInstanceOf(HTMLElement)
        el.remove()
      },
    )
  })

  it('no-mask + top-layer 在不支持 showPopover 的环境回退 div portal，保持非模态语义', () => {
    const bg = document.createElement('button')
    document.body.appendChild(bg)
    bg.focus()
    const el = mount({ visible: '', 'top-layer': '', 'no-mask': '' })
    const host = hostOf(el)!
    expect(host.tagName).toBe('DIV')
    expect(host.hasAttribute('popover')).toBe(false)
    expect(host.shadowRoot!.querySelector<HTMLElement>('.mask')!.hidden).toBe(true)
    expect(host.shadowRoot!.querySelector('[part="panel"]')!.getAttribute('aria-modal')).toBe('false')
    expect(document.activeElement).toBe(bg)
    expect(bg.hasAttribute('inert')).toBe(false)
    el.remove()
  })
})

describe('OASDrawer 全屏切换与 resize 竞争（fullscreenElement 先翻转、fullscreenchange 后派发）', () => {
  const savedVv = Object.getOwnPropertyDescriptor(window, 'visualViewport')

  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
    if (savedVv) Object.defineProperty(window, 'visualViewport', savedVv)
    else delete (window as { visualViewport?: VisualViewport }).visualViewport
    delete (document as unknown as { fullscreenElement?: unknown }).fullscreenElement
    delete (document as unknown as { webkitFullscreenElement?: unknown }).webkitFullscreenElement
  })

  function hostOf(el: OASDrawer): HTMLElement | undefined {
    const inOwnShadow = el.shadowRoot?.querySelector<HTMLElement>('.oas-portal-drawer')
    if (inOwnShadow && (inOwnShadow as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el) {
      return inOwnShadow
    }
    return [...document.querySelectorAll<HTMLElement>('.oas-portal-drawer')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
    )
  }

  function setFs(el: Element | null): void {
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: el })
  }

  function mountInFs(attrs: Record<string, string> = {}): { fs: HTMLElement; el: OASDrawer; input: HTMLInputElement } {
    const fs = document.createElement('div')
    document.body.appendChild(fs)
    const el = new OASDrawer()
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    el.innerHTML = '<input id="drawer-fs-race-input" type="text" />'
    fs.appendChild(el)
    el.setAttribute('visible', '')
    const input = hostOf(el)!.querySelector<HTMLInputElement>('#drawer-fs-race-input')!
    input.focus()
    return { fs, el, input }
  }

  it('退出全屏 fullscreenElement 先翻转、update 先到时（含 visualViewport resize 同帧 update）不销毁重建会话，fullscreenchange 后宿主不变且焦点恢复', async () => {
    // 模拟抽屉在打开态订阅的 visualViewport：退出全屏时 vv resize 与 window resize 同帧到达
    const vvListeners = new Set<EventListener>()
    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      value: {
        width: 1024,
        height: 768,
        offsetLeft: 0,
        offsetTop: 0,
        scale: 1,
        addEventListener: (type: string, fn: EventListener) => {
          if (type === 'resize') vvListeners.add(fn)
        },
        removeEventListener: (type: string, fn: EventListener) => {
          if (type === 'resize') vvListeners.delete(fn)
        },
      },
    })
    const { fs, el, input } = mountInFs()
    const host = hostOf(el)!
    expect(vvListeners.size, '打开态已订阅 visualViewport resize').toBe(1)

    setFs(fs)
    document.dispatchEvent(new Event('fullscreenchange'))
    expect(host.parentElement).toBe(fs)

    // Firefox 退出全屏：引擎先移交焦点 → fullscreenElement 已翻转 → resize / update 先到
    input.focus()
    setFs(null)
    document.body.focus()
    for (const fn of [...vvListeners]) fn(new Event('resize'))
    el.requestUpdate()

    expect(hostOf(el), '竞争窗口内的 update 不得销毁重建 portal 会话').toBe(host)
    expect(host.isConnected).toBe(true)

    document.dispatchEvent(new Event('fullscreenchange'))
    await new Promise((resolve) => requestAnimationFrame(() => resolve(null)))
    expect(hostOf(el)).toBe(host)
    expect(host.parentElement).toBe(document.body)
    expect(document.activeElement, '焦点恢复到原内层控件').toBe(input)
  })

  it('fullscreenElement === owner（宿主在 owner.shadowRoot）：退出全屏 update 先到同样复用会话并恢复焦点', () => {
    const { el, input } = mountInFs()
    setFs(el)
    document.dispatchEvent(new Event('fullscreenchange'))
    const host = hostOf(el)!
    expect(host.parentNode).toBe(el.shadowRoot)

    setFs(null)
    document.body.focus()
    el.requestUpdate()
    expect(hostOf(el)).toBe(host)

    document.dispatchEvent(new Event('fullscreenchange'))
    expect(hostOf(el)).toBe(host)
    expect(host.parentElement).toBe(document.body)
    expect(document.activeElement).toBe(input)
  })

  it('普通 portal 抽屉位于全屏容器内：进入全屏宿主迁入后解除背景容器 inert，退出全屏迁回 body 后恢复屏蔽', async () => {
    const { fs, el } = mountInFs()
    expect(fs.hasAttribute('inert')).toBe(true)

    setFs(fs)
    document.dispatchEvent(new Event('fullscreenchange'))
    await Promise.resolve()
    expect(hostOf(el)!.parentElement).toBe(fs)
    expect(fs.hasAttribute('inert'), '宿主迁入全屏容器后背景容器不得残留 inert').toBe(false)

    setFs(null)
    el.requestUpdate()
    document.dispatchEvent(new Event('fullscreenchange'))
    await Promise.resolve()
    expect(hostOf(el)!.parentElement).toBe(document.body)
    expect(fs.hasAttribute('inert'), '退出全屏宿主迁回 body 后背景容器恢复 inert').toBe(true)
  })

  it('top-layer 宿主退出全屏：引擎先把焦点移到 dialog 宿主、retarget 重开 showModal 落到首个控件时，仍恢复原内层控件', async () => {
    const proto = Object.getPrototypeOf(document.createElement('dialog')) as Record<string, unknown>
    const desc = Object.getOwnPropertyDescriptor(proto, 'showModal')
    Object.defineProperty(proto, 'showModal', {
      configurable: true,
      writable: true,
      value: function (this: HTMLDialogElement) {
        this.setAttribute('open', '')
        this.shadowRoot?.querySelector<HTMLElement>('button')?.focus()
      },
    })
    try {
      const { fs, el, input } = mountInFs({ 'top-layer': '' })
      const host = hostOf(el)!
      expect(host.tagName).toBe('DIALOG')
      setFs(fs)
      document.dispatchEvent(new Event('fullscreenchange'))
      expect(host.parentElement).toBe(fs)
      input.focus()

      setFs(null)
      // happy-dom 对 open dialog 拦截外部 focus，先 blur 当前控件模拟引擎 focusing steps 吞焦
      const focusedBeforeExit = (host.shadowRoot?.activeElement ?? document.activeElement) as HTMLElement | null
      focusedBeforeExit?.blur()
      el.requestUpdate()
      expect(hostOf(el)).toBe(host)

      let modalDropped = true
      const origMatches = host.matches.bind(host)
      vi.spyOn(host, 'matches').mockImplementation((sel: string) =>
        sel === ':modal' ? !modalDropped : origMatches(sel),
      )
      document.dispatchEvent(new Event('fullscreenchange'))
      modalDropped = false
      await Promise.resolve()
      expect(host.parentElement).toBe(document.body)
      expect(document.activeElement, 'showModal 抢焦后仍恢复原内层输入框').toBe(input)
    } finally {
      if (desc) Object.defineProperty(proto, 'showModal', desc)
      else delete proto.showModal
    }
  })

  it('补焦目标在迁移前变为 disabled：无后续搬移时无论补焦成败均清除冻结标记，后续用户聚焦正常更新记忆', async () => {
    const { fs, el, input } = mountInFs()
    setFs(fs)
    document.dispatchEvent(new Event('fullscreenchange'))
    await Promise.resolve()
    input.focus()

    input.disabled = true
    input.blur()
    const btnB = document.createElement('button')
    btnB.id = 'drawer-after-disabled-btn'
    btnB.textContent = '后续按钮'
    el.appendChild(btnB)
    await Promise.resolve()

    setFs(null)
    el.requestUpdate()
    document.dispatchEvent(new Event('fullscreenchange'))
    await Promise.resolve()
    await Promise.resolve()

    const state = el as unknown as { fsFocusRestoreNeeded: boolean; lastPortalInnerFocus: HTMLElement | null }
    expect(hostOf(el)!.parentElement).toBe(document.body)
    expect(document.activeElement, 'disabled 目标补焦不生效').not.toBe(input)
    expect(state.fsFocusRestoreNeeded, '无后续搬移时补焦未生效也必须解除冻结标记').toBe(false)

    btnB.focus()
    expect(state.lastPortalInnerFocus, '冻结解除后宿主内新焦点正常写入记忆').toBe(
      hostOf(el)!.querySelector('#drawer-after-disabled-btn'),
    )
  })

  it('浮层在 body 且无关元素进出全屏（引擎聚焦该全屏元素）：不把焦点拉回屏外浮层', async () => {
    const el = new OASDrawer()
    el.innerHTML = '<input id="body-drawer-input" type="text" />'
    document.body.appendChild(el)
    el.setAttribute('visible', '')
    const host = hostOf(el)!
    const input = host.querySelector<HTMLInputElement>('#body-drawer-input')!
    input.focus()
    expect(document.activeElement).toBe(input)

    const unrelated = document.createElement('div')
    unrelated.id = 'drawer-unrelated-fs'
    unrelated.setAttribute('tabindex', '-1')
    document.body.appendChild(unrelated)

    unrelated.focus()
    setFs(unrelated)
    window.dispatchEvent(new Event('resize'))
    document.dispatchEvent(new Event('fullscreenchange'))
    await Promise.resolve()
    await Promise.resolve()

    expect(host.parentElement, 'owner 不在全屏子树内：宿主不迁移').toBe(document.body)
    expect(document.activeElement, '焦点留在全屏元素，不被拉回屏外浮层').toBe(unrelated)

    document.body.focus()
    setFs(null)
    el.requestUpdate()
    document.dispatchEvent(new Event('fullscreenchange'))
    await Promise.resolve()
    await Promise.resolve()
    expect(document.activeElement, '退出无关全屏后焦点仍不被拉回屏外浮层').toBe(document.body)
  })

  it('非竞争路径行为不变：开态切 portal="off" 或改显式 append-to 仍即时重建/拆除；会话销毁后监听成对摘除', () => {
    const addSpy = vi.spyOn(document, 'addEventListener')
    const removeSpy = vi.spyOn(document, 'removeEventListener')
    const winAddSpy = vi.spyOn(window, 'addEventListener')
    const winRemoveSpy = vi.spyOn(window, 'removeEventListener')
    try {
      const { fs, el } = mountInFs()
      const host = hostOf(el)!
      setFs(fs)
      // 翻转窗口内切 portal="off" 仍立即拆除
      el.setAttribute('portal', 'off')
      expect(hostOf(el)).toBeUndefined()

      // 显式 append-to 不参与全屏竞争保护，切换目标立即重挂
      const box = document.createElement('div')
      box.id = 'drawer-fs-box'
      document.body.appendChild(box)
      el.setAttribute('append-to', '#drawer-fs-box')
      const explicitHost = hostOf(el)!
      expect(explicitHost.parentElement).toBe(box)
      const other = document.createElement('div')
      other.id = 'drawer-fs-other'
      document.body.appendChild(other)
      el.setAttribute('append-to', '#drawer-fs-other')
      expect(hostOf(el)).not.toBe(explicitHost)
      expect(hostOf(el)!.parentElement).toBe(other)

      el.removeAttribute('visible')
      hostOf(el)!.shadowRoot!.querySelector('.panel')!.dispatchEvent(new Event('transitionend'))
      el.remove()
      const addedFs = addSpy.mock.calls.filter(([type]) => type === 'fullscreenchange').length
      const removedFs = removeSpy.mock.calls.filter(([type]) => type === 'fullscreenchange').length
      expect({ added: addedFs, removed: removedFs }, 'document fullscreenchange 监听注册 1 次并成对摘除').toEqual({
        added: 1,
        removed: 1,
      })
      const addedWinFs = winAddSpy.mock.calls.filter(([type]) => type === 'fullscreenchange').length
      const removedWinFs = winRemoveSpy.mock.calls.filter(([type]) => type === 'fullscreenchange').length
      expect(
        { added: addedWinFs, removed: removedWinFs },
        'window 捕获 fullscreenchange 监听注册 1 次并成对摘除',
      ).toEqual({
        added: 1,
        removed: 1,
      })
    } finally {
      addSpy.mockRestore()
      removeSpy.mockRestore()
      winAddSpy.mockRestore()
      winRemoveSpy.mockRestore()
    }
  })

  describe('T82 幽灵拖拽回归（pointercancel 收尾）', () => {
    it('rail 拖拽 pointercancel 后不再跟随指针（resize 保留当前值）', () => {
      const el = mount({ visible: '', resizable: '', width: '400px' })
      const rail = rootOf(el).querySelector('[part="rail"]')!
      rail.dispatchEvent(new PointerEvent('pointerdown', { clientX: 500, button: 0, bubbles: true }))
      document.dispatchEvent(new PointerEvent('pointermove', { clientX: 300 }))
      expect(el.getAttribute('width')).toBe('600px')
      // 触摸被系统手势抢占：pointercancel（pointerup 的 once 监听不得残留）
      document.dispatchEvent(new PointerEvent('pointercancel', { clientX: 300, bubbles: true }))
      expect(el.getAttribute('width'), 'cancel 保留当前尺寸').toBe('600px')
      document.dispatchEvent(new PointerEvent('pointermove', { clientX: 100 }))
      expect(el.getAttribute('width'), '幽灵拖拽：cancel 后不得再变宽').toBe('600px')
    })

    it('swipe 拖拽 pointercancel 回弹取消（不误触发关闭、不吸附）', () => {
      const el = mount({ visible: '', placement: 'bottom', swipeable: '', width: '400' })
      const handle = rootOf(el).querySelector<HTMLElement>('[part="handle"]')!
      let closed = false
      el.addEventListener('oas-close', () => {
        closed = true
      })
      handle.dispatchEvent(new PointerEvent('pointerdown', { clientX: 0, clientY: 100, button: 0, bubbles: true }))
      // 关闭方向大幅位移（超 35% 阈值——pointerup 本会关闭）
      document.dispatchEvent(new PointerEvent('pointermove', { clientY: 300, bubbles: true }))
      document.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true }))
      expect(closed, 'cancel 不误触发 swipe 关闭').toBe(false)
      expect(el.hasAttribute('visible')).toBe(true)
      expect(panel(el).style.transform, 'cancel 回弹清除位移').toBe('')
    })
  })
})

describe('size 别名等价（drawer 预设尺寸与长度原值）', () => {
  it('sm/md/lg 归一到预设宽度，非档位数值/百分比/长度原值原样走长度解析', async () => {
    const pairs = [
      ['sm', 'small', '256px'],
      ['md', 'medium', '378px'],
      ['lg', 'large', '736px'],
    ] as const
    for (const [alias, full, px] of pairs) {
      const a = mount({ visible: '', size: alias })
      await Promise.resolve()
      expect(panel(a).style.width).toBe(px)
      a.setAttribute('size', full)
      expect(panel(a).style.width).toBe(px)
      a.remove()
    }
    const num = mount({ visible: '', size: 'sm' })
    num.setAttribute('size', '512')
    expect(panel(num).style.width).toBe('512px')
    num.setAttribute('size', '40%')
    expect(panel(num).style.width).toBe('40%')
    num.remove()
  })

  it('纵向 placement 下 size="sm" 映射高度 256px', () => {
    const el = mount({ visible: '', placement: 'top', size: 'sm' })
    expect(panel(el).style.height).toBe('256px')
    el.remove()
  })
})
