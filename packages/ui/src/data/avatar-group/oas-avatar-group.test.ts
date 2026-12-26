import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { setLocale } from '@oas-ui/i18n'
import '@oas-ui/i18n'
import { OASAvatarGroup } from './index.js'
import { pushEscapeLayer } from '../../shared/overlay-stack.js'

import { readShadowStyleText } from '@oas-ui/core/styles'
function mount(count = 5): OASAvatarGroup {
  const el = new OASAvatarGroup()
  for (let i = 0; i < count; i++) {
    const a = document.createElement('oas-avatar')
    a.textContent = `成员${i}`
    el.appendChild(a)
  }
  // 遗留单测原位路径（弹层 portal 流由真浏览器 e2e 覆盖）
  el.setAttribute('portal', 'off')
  document.body.appendChild(el)
  return el
}

describe('OASAvatarGroup', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('渲染分组容器并保留全部头像', () => {
    const el = mount(5)
    expect(el.shadowRoot!.querySelectorAll('[part="group"]').length).toBe(1)
    expect(el.querySelectorAll('oas-avatar').length).toBe(5)
  })

  it('max 超限时隐藏多余头像并显示 +N 计数', () => {
    const el = mount(5)
    el.setAttribute('max', '3')
    const avatars = el.querySelectorAll<HTMLElement>('oas-avatar')
    expect(avatars[3]!.style.display).toBe('none')
    expect(avatars[4]!.style.display).toBe('none')
    const count = el.shadowRoot!.querySelector('[part="count"]')!
    expect(count.hasAttribute('hidden')).toBe(false)
    expect(count.textContent).toBe('+2')
  })

  it('未超过 max 时全部显示、无计数', () => {
    const el = mount(3)
    el.setAttribute('max', '5')
    const count = el.shadowRoot!.querySelector('[part="count"]')!
    expect(count.hasAttribute('hidden')).toBe(true)
    expect(count.textContent).toBe('')
  })

  it('移除 max 后恢复隐藏头像', () => {
    const el = mount(5)
    el.setAttribute('max', '3')
    el.removeAttribute('max')
    const avatars = el.querySelectorAll<HTMLElement>('oas-avatar')
    expect(avatars[3]!.style.display).toBe('')
    expect(el.shadowRoot!.querySelector('[part="count"]')!.hasAttribute('hidden')).toBe(true)
  })

  it('重叠陈列使用负向 margin', () => {
    const el = mount()
    const style = readShadowStyleText(el.shadowRoot!)
    expect(style).toContain('-8px')
  })

  it('size 属性透传给头像并适配计数圆点', () => {
    const el = mount(4)
    el.setAttribute('max', '3')
    el.setAttribute('size', '48')
    const avatars = el.querySelectorAll<HTMLElement>('oas-avatar')
    expect(avatars[0]!.getAttribute('size')).toBe('48')
    const count = el.shadowRoot!.querySelector<HTMLElement>('[part="count"]')!
    expect(count.style.width).toBe('48px')
  })
})

describe('OASAvatarGroup spacing（间距控制）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('叠距变量化：CSS 消费 --oas-avatar-group-overlap（默认 -8px）', () => {
    const el = mount(2)
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toContain('var(--oas-avatar-group-overlap, -8px)')
    // 成员描边防透叠：token ring（页面背景色，含 dark 变体）
    expect(css).toMatch(
      /::slotted\(oas-avatar\)[^{]*\{[^}]*box-shadow:\s*0 0 0 2px var\(--oas-avatar-group-ring, var\(--oas-color-bg\)\)/s,
    )
  })

  it('spacing 属性（数字）注入叠距变量，正负均可', () => {
    const el = mount(2)
    el.setAttribute('spacing', '4')
    expect(el.style.getPropertyValue('--oas-avatar-group-overlap')).toBe('4px')
    el.setAttribute('spacing', '-16')
    expect(el.style.getPropertyValue('--oas-avatar-group-overlap')).toBe('-16px')
  })

  it('移除 spacing 后回落 CSS 默认叠距', () => {
    const el = mount(2)
    el.setAttribute('spacing', '4')
    el.removeAttribute('spacing')
    expect(el.style.getPropertyValue('--oas-avatar-group-overlap')).toBe('')
  })
})

describe('OASAvatarGroup +N 折叠弹层', () => {
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  function panel(el: OASAvatarGroup): HTMLElement {
    return el.shadowRoot!.querySelector<HTMLElement>('[part="overflow"]')!
  }

  function countBtn(el: OASAvatarGroup): HTMLElement {
    return el.shadowRoot!.querySelector<HTMLElement>('[part="count"]')!
  }

  it('计数元素是按钮：aria-expanded 同步、可聚焦', () => {
    const el = mount(5)
    el.setAttribute('max', '3')
    const btn = countBtn(el)
    expect(btn.tagName).toBe('BUTTON')
    expect(btn.getAttribute('aria-expanded')).toBe('false')
    expect(btn.getAttribute('aria-controls')).toBe(panel(el).getAttribute('id'))
  })

  it('点击 +N：弹出浮层展示全部被折叠成员（克隆头像，display 已复位）', async () => {
    const el = mount(5)
    el.setAttribute('max', '3')
    countBtn(el).click()
    await sleep(0)
    expect(panel(el).getAttribute('aria-hidden')).toBe('false')
    expect(countBtn(el).getAttribute('aria-expanded')).toBe('true')
    const clones = panel(el).querySelectorAll('oas-avatar')
    expect(clones.length).toBe(2)
    expect((clones[0] as HTMLElement).style.display).toBe('')
  })

  it('再次点击（toggle）关闭浮层', async () => {
    const el = mount(5)
    el.setAttribute('max', '3')
    countBtn(el).click()
    await sleep(0)
    countBtn(el).click()
    await sleep(0)
    expect(panel(el).getAttribute('aria-hidden')).toBe('true')
    expect(countBtn(el).getAttribute('aria-expanded')).toBe('false')
  })

  it('Escape 关闭浮层（模块级 Esc 栈）', async () => {
    const el = mount(5)
    el.setAttribute('max', '3')
    countBtn(el).click()
    await sleep(0)
    expect(panel(el).getAttribute('aria-hidden')).toBe('false')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await sleep(0)
    expect(panel(el).getAttribute('aria-hidden')).toBe('true')
  })

  // 同族收敛回归：折叠弹层开态压入共享 Esc 层（与 popover 同配方）——
  // modal 先开时其层先消费 Esc 的注册顺序问题不再存在（一次 Esc 只关最上层）。
  it('modal 层先开时 Esc 关折叠弹层而非误关 modal（共享 Esc 层 LIFO）', async () => {
    let modalClosed = 0
    const releaseModal = pushEscapeLayer({
      name: 'modal-test',
      handle: () => {
        modalClosed++
        return true
      },
    })
    const el = mount(5)
    el.setAttribute('max', '3')
    countBtn(el).click()
    await sleep(0)
    try {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
      await sleep(0)
      expect(panel(el).getAttribute('aria-hidden'), 'Esc 关折叠弹层（后开的层先收）').toBe('true')
      expect(modalClosed, '底层 modal 不被连带').toBe(0)

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
      expect(modalClosed, '第二次 Esc 才轮到 modal').toBe(1)
    } finally {
      releaseModal()
    }
  })

  it('IME 组合态 Esc 不关闭折叠弹层（取消组词交还输入法）', async () => {
    const el = mount(5)
    el.setAttribute('max', '3')
    countBtn(el).click()
    await sleep(0)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true, isComposing: true }))
    await sleep(0)
    expect(panel(el).getAttribute('aria-hidden'), 'IME 组合态保持打开').toBe('false')
  })

  // I-3 回归：模块 Esc 栈注册守卫——断连态开层（public openOverflow 可在断连后触发）
  // 不得登记幽灵实例：Esc 不被断连实例消费/误关；重连重开后恢复注册，Esc 恢复关闭。
  it('断连态开层后 Esc：实例不关闭、不消费事件；重连后恢复', async () => {
    const el = mount(5)
    el.setAttribute('max', '3')
    el.remove() // 断连（连接期未开层，不注册 Esc 栈）
    el.openOverflow() // 断连开层：此前 registerLayer 无守卫 → 幽灵登记
    await sleep(0)
    expect(panel(el).getAttribute('aria-hidden'), '前置：断连开层生效').toBe('false')
    const e = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true })
    document.dispatchEvent(e)
    await sleep(0)
    expect(panel(el).getAttribute('aria-hidden'), '断连态 Esc 不误关幽灵实例').toBe('false')
    expect(e.defaultPrevented, '断连态不消费 Esc').toBe(false)
    document.body.appendChild(el)
    await sleep(0)
    // 重连后按正常开层路径重开一次（恢复注册），Esc 恢复关闭
    el.closeOverflow()
    el.openOverflow()
    await sleep(0)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
    await sleep(0)
    expect(panel(el).getAttribute('aria-hidden'), '重连后 Esc 恢复关闭').toBe('true')
  })

  // 开态断连重连回归：此前 onReconnect 未实现——remove→append 后 Esc 层/模块栈不重挂，
  // Esc 永久失效。对齐断开重连先例：onReconnect 开态补挂（注册幂等，closed 态零副作用）。
  it('开态断连重连：按 Esc 仍只关浮层并回焦豁免防重开（底层 modal 不连带）', async () => {
    let modalClosed = 0
    const releaseModal = pushEscapeLayer({
      name: 'modal-test',
      handle: () => {
        modalClosed++
        return true
      },
    })
    const el = mount(5)
    el.setAttribute('max', '3')
    countBtn(el).click()
    await sleep(0)
    expect(panel(el).getAttribute('aria-hidden'), '前置：浮层已开').toBe('false')
    el.remove()
    document.body.appendChild(el)
    await sleep(0)
    try {
      // 回焦探针：包一层真实 focus（保留真实 focusin 派发，回焦豁免才有输入）
      const btn = countBtn(el)
      const realFocus = btn.focus.bind(btn)
      let refocused = false
      btn.focus = (): void => {
        refocused = true
        realFocus()
      }
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
      await sleep(0)
      expect(panel(el).getAttribute('aria-hidden'), '重连后 Esc 仍关闭浮层').toBe('true')
      expect(modalClosed, '底层 modal 不被连带').toBe(0)
      expect(refocused, 'Escape 路径回焦计数按钮').toBe(true)
      await sleep(0)
      expect(panel(el).getAttribute('aria-hidden'), '回焦豁免：程序性回焦触发的 focusin 不重开浮层').toBe('true')
    } finally {
      releaseModal()
    }
  })

  it('重连后再次断开仍执行 cleanup（Esc 层不泄漏，断连实例不再收 Esc）', async () => {
    const el = mount(5)
    el.setAttribute('max', '3')
    countBtn(el).click()
    await sleep(0)
    el.remove()
    document.body.appendChild(el)
    await sleep(0)
    el.remove()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
    await sleep(0)
    expect(
      panel(el).getAttribute('aria-hidden'),
      '已断开实例的浮层保持原态属性（重挂的 Esc 层已随 cleanup 摘除）',
    ).toBe('false')
  })

  it('外部点击关闭浮层', async () => {
    const el = mount(5)
    el.setAttribute('max', '3')
    countBtn(el).click()
    await sleep(0)
    document.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await sleep(0)
    expect(panel(el).getAttribute('aria-hidden')).toBe('true')
  })

  it('聚焦 +N 打开，焦点移出关闭（键盘可达）', async () => {
    const el = mount(5)
    el.setAttribute('max', '3')
    countBtn(el).dispatchEvent(new FocusEvent('focusin'))
    await sleep(0)
    expect(panel(el).getAttribute('aria-hidden')).toBe('false')
    countBtn(el).dispatchEvent(new FocusEvent('focusout', { relatedTarget: document.body }))
    await sleep(0)
    expect(panel(el).getAttribute('aria-hidden')).toBe('true')
  })

  it('hover +N 延时打开，移出关闭；移入浮层取消关闭', async () => {
    const el = mount(5)
    el.setAttribute('max', '3')
    const btn = countBtn(el)
    btn.dispatchEvent(new MouseEvent('mouseenter'))
    await sleep(150)
    expect(panel(el).getAttribute('aria-hidden')).toBe('false')
    // 移出按钮但进入浮层：不关
    btn.dispatchEvent(new MouseEvent('mouseleave', { relatedTarget: panel(el) }))
    await sleep(150)
    panel(el).dispatchEvent(new MouseEvent('mouseenter'))
    await sleep(0)
    expect(panel(el).getAttribute('aria-hidden')).toBe('false')
    // 移出浮层：关闭
    panel(el).dispatchEvent(new MouseEvent('mouseleave'))
    await sleep(150)
    expect(panel(el).getAttribute('aria-hidden')).toBe('true')
  })

  it('浮层面板带无障碍名称（aria-label 走 locale）', () => {
    const el = mount(5)
    el.setAttribute('max', '3')
    expect(panel(el).getAttribute('aria-label')).toBe('全部成员')
  })

  it('未折叠（无 +N）时点击不计数按钮不弹层', () => {
    const el = mount(3)
    el.setAttribute('max', '5')
    expect(countBtn(el).hidden).toBe(true)
  })

  it('打开期间移除 max：计数隐藏且浮层关闭', async () => {
    const el = mount(5)
    el.setAttribute('max', '3')
    countBtn(el).click()
    await sleep(0)
    el.removeAttribute('max')
    await sleep(0)
    expect(panel(el).getAttribute('aria-hidden')).toBe('true')
    expect(countBtn(el).hidden).toBe(true)
  })

  it('动态新增成员（slotchange）刷新折叠计数', async () => {
    const el = mount(4)
    el.setAttribute('max', '3')
    expect(countBtn(el).textContent).toBe('+1')
    const a = document.createElement('oas-avatar')
    a.textContent = '新成员'
    el.appendChild(a)
    await new Promise<void>((resolve) => {
      setTimeout(() => {
        expect(countBtn(el).textContent).toBe('+2')
        resolve()
      }, 0)
    })
  })
})

/** 可视视口桩：布局视口 800×700，可视带默认水平 [40, 800]、纵向 [120, 500] */
function stubVv() {
  const listeners = new Map<string, Set<() => void>>()
  const viewport = {
    width: 760,
    height: 380,
    offsetLeft: 40,
    offsetTop: 120,
    scale: 1,
    addEventListener(type: string, fn: () => void) {
      let set = listeners.get(type)
      if (!set) listeners.set(type, (set = new Set()))
      set.add(fn)
    },
    removeEventListener(type: string, fn: () => void) {
      listeners.get(type)?.delete(fn)
    },
  }
  const saved = Object.getOwnPropertyDescriptor(window, 'visualViewport')
  Object.defineProperty(window, 'visualViewport', { value: viewport, configurable: true })
  return {
    mutate(patch: Partial<typeof viewport>, type: 'resize' | 'scroll' = 'scroll') {
      Object.assign(viewport, patch)
      for (const fn of listeners.get(type) ?? []) fn()
    },
    listenerCount() {
      let total = 0
      for (const set of listeners.values()) total += set.size
      return total
    },
    restore() {
      if (saved) Object.defineProperty(window, 'visualViewport', saved)
      else delete (window as { visualViewport?: unknown }).visualViewport
    },
  }
}

function rectOf(left: number, top: number, width: number, height: number): DOMRect {
  return {
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
    toJSON: () => ({}),
  } as DOMRect
}

describe('OASAvatarGroup visualViewport offset（可视带推移）', () => {
  const originalW = window.innerWidth
  const originalH = window.innerHeight
  let vv: ReturnType<typeof stubVv>

  beforeEach(() => {
    document.body.innerHTML = ''
    Object.defineProperty(window, 'innerWidth', { value: 800, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 700, configurable: true })
    vv = stubVv()
  })

  afterEach(() => {
    document.body.innerHTML = ''
    vv.restore()
    Object.defineProperty(window, 'innerWidth', { value: originalW, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: originalH, configurable: true })
  })

  function openGroup(anchor: DOMRect, popup: DOMRect): { el: OASAvatarGroup; panel: HTMLElement } {
    const el = mount(5)
    el.setAttribute('max', '3')
    const btn = el.shadowRoot!.querySelector<HTMLElement>('[part="count"]')!
    const p = el.shadowRoot!.querySelector<HTMLElement>('[part="overflow"]')!
    btn.getBoundingClientRect = () => anchor
    p.getBoundingClientRect = () => popup
    el.openOverflow()
    return { el, panel: p }
  }

  it('可视带 [40, 800] × [120, 500]：上方不足翻转到下方，水平从带左缘夹取', () => {
    const { panel } = openGroup(rectOf(20, 200, 40, 40), rectOf(0, 0, 200, 150))
    // 旧按 [0, 380] 判 200-150-8=42 ≥ 0 保持 top（top=42 带外）；可视带顶 120 → 翻 bottom（top=248）
    expect(panel.getAttribute('data-placement')).toBe('bottom')
    expect(panel.style.top).toBe('248px')
    expect(panel.style.left, 'left 初值 -60 < 带左缘 40 → 夹到 44').toBe('44px')
  })

  it('offsetTop 动态推起（键盘）：vv scroll 驱动重定位贴合新可视带，关闭/断连摘除监听', async () => {
    const { el, panel } = openGroup(rectOf(100, 300, 40, 40), rectOf(0, 0, 200, 150))
    expect(panel.getAttribute('data-placement')).toBe('top')
    expect(panel.style.top).toBe('142px')
    expect(vv.listenerCount(), '展开跟随订阅 vv resize + scroll').toBe(2)
    vv.mutate({ offsetTop: 200 }, 'scroll')
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))
    // 可视带 → [200, 580]：上方 142 < 200 → 翻 bottom（340+8=348）
    expect(panel.getAttribute('data-placement')).toBe('bottom')
    expect(panel.style.top).toBe('348px')
    el.closeOverflow()
    expect(vv.listenerCount(), '关闭必须退订').toBe(0)
    el.openOverflow()
    expect(vv.listenerCount()).toBe(2)
    el.remove()
    expect(vv.listenerCount(), '断连必须退订').toBe(0)
  })
})

describe('size 别名等价（avatar-group 透传）', () => {
  it('组 size 缩写原样下发子 oas-avatar（由子组件归一为同一 px）', () => {
    const g = mount(2)
    g.setAttribute('size', 'lg')
    expect(g.querySelector('oas-avatar')!.getAttribute('size')).toBe('lg')
    g.remove()
  })
})
