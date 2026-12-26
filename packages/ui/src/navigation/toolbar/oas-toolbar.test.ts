import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import '@oas-ui/i18n'
import { setLocale } from '@oas-ui/i18n'
import en from '@oas-ui/i18n/en'
import { OASToolbar, OASToolbarToggle, OASToolbarSeparator, OASToolbarInput } from './index.js'
import { readShadowStyleText } from '@oas-ui/core/styles'
import '../../basic/button/index.js'

function mount(innerHTML = ''): OASToolbar {
  const el = new OASToolbar()
  el.innerHTML = innerHTML
  document.body.appendChild(el)
  return el
}

/** 把 `<oas-xxx attr="v" bare>` 字符串转成可控创建的 widget（attrs 逐个 setAttribute 后 append） */
function mountWidget<T extends HTMLElement>(cls: new () => T, tag: string, attrs: string, items?: string): T {
  const el = new cls()
  if (items != null) el.setAttribute('items', items)
  for (const m of attrs.matchAll(/([a-z-]+)="([^"]*)"/g)) {
    el.setAttribute(m[1]!, m[2]!)
  }
  // 裸布尔属性（无 = 值）
  for (const m of attrs.matchAll(/(?:^|\s)([a-z-]+)(?=\s|$)/g)) {
    const name = m[1]!
    if (name !== tag && !attrs.includes(`${name}=`)) el.setAttribute(name, '')
  }
  document.body.appendChild(el)
  return el
}

function buttons(el: OASToolbar): HTMLButtonElement[] {
  return [...el.querySelectorAll<HTMLButtonElement>('button')]
}

describe('OASToolbar', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('宿主 role=toolbar + aria-label（locale 默认）', () => {
    const el = mount('<button>加粗</button><button>斜体</button>')
    expect(el.getAttribute('role')).toBe('toolbar')
    expect(el.getAttribute('aria-label')).toBe('工具栏')
  })

  it('aria-label 随 locale 切换', () => {
    const el = mount('<button>加粗</button>')
    setLocale(en)
    expect(el.getAttribute('aria-label')).toBe('Toolbar')
    setLocale('zh-CN')
    expect(el.getAttribute('aria-label')).toBe('工具栏')
  })

  it('roving tabindex：仅首项可 Tab 到达', () => {
    const el = mount('<button>加粗</button><button>斜体</button><button>下划线</button>')
    const btns = buttons(el)
    expect(btns[0]!.getAttribute('tabindex')).toBe('0')
    expect(btns[1]!.getAttribute('tabindex')).toBe('-1')
    expect(btns[2]!.getAttribute('tabindex')).toBe('-1')
  })

  it('ArrowRight 移动焦点到下一按钮，ArrowLeft 回退', () => {
    const el = mount('<button>加粗</button><button>斜体</button><button>下划线</button>')
    const btns = buttons(el)
    btns[0]!.focus()
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    expect(document.activeElement).toBe(btns[1])
    expect(btns[1]!.getAttribute('tabindex')).toBe('0')
    expect(btns[0]!.getAttribute('tabindex')).toBe('-1')
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }))
    expect(document.activeElement).toBe(btns[0])
  })

  it('ArrowRight 到末尾循环到第一项', () => {
    const el = mount('<button>加粗</button><button>斜体</button>')
    const btns = buttons(el)
    btns[1]!.focus()
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    expect(document.activeElement).toBe(btns[0])
  })

  it('Home / End 跳转', () => {
    const el = mount('<button>加粗</button><button>斜体</button><button>下划线</button>')
    const btns = buttons(el)
    btns[1]!.focus()
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home' }))
    expect(document.activeElement).toBe(btns[0])
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'End' }))
    expect(document.activeElement).toBe(btns[2])
  })

  it('禁用按钮不参与 roving', () => {
    const el = mount('<button>加粗</button><button disabled>斜体</button><button>下划线</button>')
    const btns = buttons(el)
    expect(btns[0]!.getAttribute('tabindex')).toBe('0')
    expect(btns[2]!.getAttribute('tabindex')).toBe('-1')
    btns[0]!.focus()
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    expect(document.activeElement).toBe(btns[2])
  })

  it('data-toolbar-ignore 排除项不参与', () => {
    const el = mount('<button>加粗</button><button data-toolbar-ignore>忽略</button><button>斜体</button>')
    const btns = buttons(el)
    expect(btns[1]!.getAttribute('tabindex')).toBeNull()
    btns[0]!.focus()
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    expect(document.activeElement).toBe(btns[2])
  })

  it('自定义元素（oas-button）参与 roving', () => {
    const el = mount('<oas-button>加粗</oas-button><oas-button>斜体</oas-button>')
    const items = [...el.children] as HTMLElement[]
    expect(items[0]!.getAttribute('tabindex')).toBe('0')
    expect(items[1]!.getAttribute('tabindex')).toBe('-1')
    ;(items[0] as HTMLElement).focus()
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    expect(document.activeElement).toBe(items[1])
    expect(items[1]!.getAttribute('tabindex')).toBe('0')
  })

  it('slotchange 后新增按钮自动参与 roving', () => {
    const el = mount('<button>加粗</button>')
    const btn = document.createElement('button')
    btn.textContent = '斜体'
    el.appendChild(btn)
    // slotchange 异步触发，需微任务等待
    return new Promise<void>((resolve) => {
      requestAnimationFrame(() => {
        expect(btn.getAttribute('tabindex')).toBe('-1')
        resolve()
      })
    })
  })

  it('空工具栏不报错', () => {
    const el = mount()
    expect(el.getAttribute('role')).toBe('toolbar')
  })
})

// ============ 增强：orientation / loop / disabled / size / far / 链接 part ============

describe('OASToolbar 属性增强', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('orientation="vertical"：aria-orientation + vertical class', () => {
    const el = mount('<button>一</button>')
    el.setAttribute('orientation', 'vertical')
    expect(el.getAttribute('aria-orientation')).toBe('vertical')
    expect(el.classList.contains('vertical')).toBe(true)
  })

  it('默认 orientation：aria-orientation=horizontal', () => {
    const el = mount('<button>一</button>')
    expect(el.getAttribute('aria-orientation')).toBe('horizontal')
  })

  it('loop 默认开（false 关闭）：loop="false" 时末尾 ArrowRight 不循环、首项 ArrowLeft 不循环', () => {
    const el = mount('<button>一</button><button>二</button>')
    el.setAttribute('loop', 'false')
    const btns = buttons(el)
    btns[1]!.focus()
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    expect(document.activeElement).toBe(btns[1])
    btns[0]!.focus()
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }))
    expect(document.activeElement).toBe(btns[0])
  })

  it('disabled：宿主 aria-disabled + inert，按钮不参与 roving', () => {
    const el = mount('<button>一</button><button>二</button>')
    el.setAttribute('disabled', '')
    expect(el.getAttribute('aria-disabled')).toBe('true')
    expect(el.hasAttribute('inert')).toBe(true)
    expect(buttons(el)[0]!.hasAttribute('tabindex')).toBe(false)
  })

  it('disabled + focusable-when-disabled：项保持可聚焦（aria-disabled）且点击被拦截', () => {
    const el = mount('<button>一</button><button>二</button>')
    const btn = buttons(el)[0]!
    let clicks = 0
    btn.addEventListener('click', () => clicks++)
    el.setAttribute('disabled', '')
    el.setAttribute('focusable-when-disabled', '')
    expect(el.hasAttribute('inert')).toBe(false)
    expect(btn.getAttribute('aria-disabled')).toBe('true')
    expect(btn.getAttribute('tabindex')).toBe('0')
    btn.click()
    expect(clicks).toBe(0)
  })

  it('disabled 解除后恢复 aria-disabled', () => {
    const el = mount('<button>一</button>')
    el.setAttribute('disabled', '')
    el.setAttribute('focusable-when-disabled', '')
    const btn = buttons(el)[0]!
    expect(btn.getAttribute('aria-disabled')).toBe('true')
    el.removeAttribute('disabled')
    expect(btn.getAttribute('aria-disabled')).toBeNull()
  })

  it('size：宿主 CSS 变量 + 每个子项 data-size', () => {
    const el = mount(
      '<button>一</button><oas-toolbar-toggle items=\'[{"label":"A","value":"a"}]\'></oas-toolbar-toggle>',
    )
    el.setAttribute('size', 'small')
    expect(el.style.getPropertyValue('--oas-toolbar-size')).toBe('small')
    for (const c of [...el.children]) {
      expect(c.getAttribute('data-size')).toBe('small')
    }
  })

  it('is-attached：贴边形态样式规则存在（边框/圆角/底色/内边距走 token，dark 自动跟随）', () => {
    const el = mount('<button>一</button>')
    el.setAttribute('is-attached', '')
    const style = readShadowStyleText(el.shadowRoot!)
    // happy-dom 不解析 var() 计算值，断言规则存在且引用语义 token：
    // dark 下 --oas-color-border/--oas-color-bg-elevated 由主题表切变体，贴边形态自动跟随
    const rule = style.split(':host([is-attached]) {')[1]?.split('}')[0] ?? ''
    expect(rule, 'is-attached 贴边形态规则必须存在').not.toBe('')
    expect(rule).toContain('border: 1px solid var(--oas-color-border)')
    expect(rule).toContain('border-radius: var(--oas-radius-md)')
    expect(rule).toContain('background: var(--oas-color-bg-elevated)')
    expect(rule).toContain('padding: var(--oas-space-1)')
    expect(rule).not.toMatch(/#[0-9a-f]{3,8}\b/i)
  })

  it('oas-toolbar-separator：role=separator + 自动 data-toolbar-ignore，不参与 roving', () => {
    const el = mount('<button>一</button><oas-toolbar-separator></oas-toolbar-separator><button>二</button>')
    const sep = el.querySelector('oas-toolbar-separator')!
    expect(sep.hasAttribute('data-toolbar-ignore')).toBe(true)
    expect(sep.hasAttribute('tabindex')).toBe(false)
    const btns = buttons(el)
    btns[0]!.focus()
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    expect(document.activeElement).toBe(btns[1])
  })

  it('data-toolbar-far：首个 far 项 margin-inline-start:auto（其余不设）', () => {
    const el = mount('<button>一</button><button data-toolbar-far>二</button><button>三</button>')
    const btns = buttons(el)
    expect(btns[1]!.style.getPropertyValue('margin-inline-start')).toBe('auto')
    expect(btns[0]!.style.getPropertyValue('margin-inline-start')).not.toBe('auto')
    expect(btns[2]!.style.getPropertyValue('margin-inline-start')).not.toBe('auto')
  })

  it('vertical + data-toolbar-far：margin-block-start:auto', () => {
    const el = mount('<button>一</button><button data-toolbar-far>二</button>')
    el.setAttribute('orientation', 'vertical')
    expect(buttons(el)[1]!.style.getPropertyValue('margin-block-start')).toBe('auto')
  })

  it('a[href] 链接项获得 part="link"', () => {
    const el = mount('<a href="#">帮助</a><button>一</button>')
    const link = el.querySelector('a')!
    expect(link.getAttribute('part')).toBe('link')
    expect(link.getAttribute('tabindex')).toBe('0')
  })

  it('焦点在 oas-toolbar-input 内部时方向键不移动工具栏焦点（文本编辑豁免）', () => {
    const el = mount('<oas-toolbar-input></oas-toolbar-input><button>一</button>')
    const host = el.querySelector('oas-toolbar-input')!
    const inner = host.shadowRoot!.querySelector('input') as HTMLInputElement
    inner.focus()
    expect(host.shadowRoot!.activeElement).toBe(inner)
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    expect(document.activeElement).not.toBe(buttons(el)[0])
    expect(host.shadowRoot!.activeElement).toBe(inner)
  })

  it('oas-toolbar-input：IME 组合态 Enter 不提交 oas-change 且不 preventDefault，组合结束后恢复', () => {
    const el = mount('<oas-toolbar-input value="筛选词"></oas-toolbar-input>')
    const host = el.querySelector('oas-toolbar-input')!
    const inner = host.shadowRoot!.querySelector('input') as HTMLInputElement
    const details: unknown[] = []
    host.addEventListener('oas-change', (e) => details.push((e as CustomEvent).detail))

    inner.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }))
    const composingEv = new KeyboardEvent('keydown', {
      key: 'Enter',
      isComposing: true,
      bubbles: true,
      cancelable: true,
    })
    inner.dispatchEvent(composingEv)
    expect(composingEv.defaultPrevented).toBe(false)
    const legacyEv = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    Object.defineProperty(legacyEv, 'keyCode', { value: 229 })
    inner.dispatchEvent(legacyEv)
    expect(legacyEv.defaultPrevented).toBe(false)
    const safariEv = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    inner.dispatchEvent(safariEv)
    expect(safariEv.defaultPrevented).toBe(false)
    expect(details).toEqual([])

    inner.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }))
    const normalEv = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    inner.dispatchEvent(normalEv)
    expect(normalEv.defaultPrevented).toBe(true)
    expect(details).toEqual([{ value: '筛选词' }])
  })

  it('焦点在 oas-toolbar-toggle 内部时方向键不移动工具栏焦点（复合组件接管）', () => {
    const el = mount(
      '<oas-toolbar-toggle items=\'[{"label":"A","value":"a"},{"label":"B","value":"b"}]\'></oas-toolbar-toggle><button>一</button>',
    )
    const tg = el.querySelector('oas-toolbar-toggle')!
    const btnA = tg.shadowRoot!.querySelectorAll('button')[0] as HTMLButtonElement
    btnA.focus()
    expect(tg.shadowRoot!.activeElement).toBe(btnA)
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    expect(document.activeElement).not.toBe(buttons(el)[0])
    expect(tg.shadowRoot!.activeElement).toBe(btnA)
  })

  it('overflow：窄容器溢出项收进「···」，镜像项点击派发到原控件', () => {
    const el = mount('<button>一</button><button>二</button><button>三</button>')
    const btns = buttons(el)
    let clicked = 0
    btns[1]!.addEventListener('click', () => clicked++)
    Object.defineProperty(el, 'clientWidth', { value: 130, configurable: true })
    // 溢出判定走 scrollWidth > clientWidth（真实溢出，防 shrink-to-fit 假溢出），mock 之
    Object.defineProperty(el, 'scrollWidth', { value: 192, configurable: true })
    for (const b of btns) Object.defineProperty(b, 'offsetWidth', { value: 60, configurable: true })
    const moreBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="more"]')!
    Object.defineProperty(moreBtn, 'offsetWidth', { value: 20, configurable: true })
    el.syncOverflow()
    expect(moreBtn.hidden).toBe(false)
    expect(btns[0]!.hasAttribute('data-collapsed')).toBe(false)
    expect(btns[1]!.hasAttribute('data-collapsed')).toBe(true)
    expect(btns[2]!.hasAttribute('data-collapsed')).toBe(true)
    // 打开弹层
    moreBtn.click()
    const panel = el.shadowRoot!.querySelector<HTMLElement>('[part="more-panel"]')!
    expect(panel.hidden).toBe(false)
    const mirrors = panel.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')
    expect(mirrors.length).toBe(2)
    mirrors[0]!.click()
    expect(clicked).toBe(1)
  })

  it('overflow：无溢出时「···」隐藏', () => {
    const el = mount('<button>一</button>')
    const moreBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="more"]')!
    expect(moreBtn.hidden).toBe(true)
  })

  it('overflow：点「···」再点一次收起，Esc 关闭', () => {
    const el = mount('<button>一</button>')
    const moreBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="more"]')!
    const panel = el.shadowRoot!.querySelector<HTMLElement>('[part="more-panel"]')!
    moreBtn.click()
    expect(panel.hidden).toBe(false)
    moreBtn.click()
    expect(panel.hidden).toBe(true)
    moreBtn.click()
    panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(panel.hidden).toBe(true)
  })

  // ---------- 重连丢失修复（document pointerdown / ResizeObserver 恢复） ----------
  it('断开→重连后 document 外点关闭与 ResizeObserver 重算仍生效（监听不随断连丢失）', () => {
    let lastRO: { cb: () => void; observed: Element[] } | null = null
    class FakeRO {
      cb: () => void
      observed: Element[] = []
      constructor(cb: () => void) {
        this.cb = cb
        lastRO = this
      }
      observe(el: Element) {
        this.observed.push(el)
      }
      disconnect() {}
      unobserve() {}
    }
    vi.stubGlobal('ResizeObserver', FakeRO as unknown as typeof ResizeObserver)
    try {
      const el = mount('<button>一</button><button>二</button>')
      const moreBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="more"]')!
      const panel = el.shadowRoot!.querySelector<HTMLElement>('[part="more-panel"]')!
      expect(lastRO!.observed, '挂载即观察宿主').toContain(el)
      // 断开 → 重连：重连后 ResizeObserver 重新 observe 本宿主
      el.remove()
      document.body.appendChild(el)
      expect(lastRO!.observed).toContain(el)
      // 外点关闭弹层恢复
      moreBtn.click()
      expect(panel.hidden).toBe(false)
      document.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
      expect(panel.hidden).toBe(true)
      // 宽度变化重算收纳恢复：mock 宽度后触发 RO 回调 → 项被收纳
      Object.defineProperty(el, 'clientWidth', { value: 120, configurable: true })
      Object.defineProperty(el, 'scrollWidth', { value: 300, configurable: true })
      for (const b of el.querySelectorAll('button')) {
        Object.defineProperty(b, 'offsetWidth', { value: 60, configurable: true })
      }
      Object.defineProperty(moreBtn, 'offsetWidth', { value: 20, configurable: true })
      lastRO!.cb()
      expect(buttons(el)[1]!.hasAttribute('data-collapsed')).toBe(true)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  // ---------- 溢出弹层视口下缘翻转 ----------
  it('溢出弹层：面板下缘超出视口时向上翻转（flip-up），空间足够时不翻转', () => {
    const el = mount('<button>一</button><button>二</button>')
    const moreBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="more"]')!
    const panel = el.shadowRoot!.querySelector<HTMLElement>('[part="more-panel"]')!
    Object.defineProperty(window, 'innerHeight', { value: 700, configurable: true })
    // 面板下缘 900 > 视口 700 → 向上弹
    Object.defineProperty(panel, 'getBoundingClientRect', {
      value: () =>
        ({
          top: 200,
          bottom: 900,
          left: 0,
          right: 160,
          width: 160,
          height: 700,
          x: 0,
          y: 200,
        }) as DOMRect,
      configurable: true,
    })
    moreBtn.click()
    expect(panel.hidden).toBe(false)
    expect(panel.classList.contains('flip-up')).toBe(true)
    // 空间足够（下缘 500 < 700）→ 不翻转
    Object.defineProperty(panel, 'getBoundingClientRect', {
      value: () =>
        ({
          top: 200,
          bottom: 500,
          left: 0,
          right: 160,
          width: 160,
          height: 300,
          x: 0,
          y: 200,
        }) as DOMRect,
      configurable: true,
    })
    moreBtn.click()
    moreBtn.click()
    expect(panel.classList.contains('flip-up')).toBe(false)
  })

  // ---------- 镜像项语义：menuitemcheckbox + aria-checked ----------
  it('镜像项：toggle 镜像用 role=menuitemcheckbox + aria-checked，勾选走 CSS 前置样式（无文本前缀）', () => {
    const el = mount(
      '<oas-toolbar-toggle multiple value=\'["bold"]\' items=\'[{"label":"加粗","value":"bold"},{"label":"斜体","value":"italic"}]\'></oas-toolbar-toggle>',
    )
    Object.defineProperty(el, 'clientWidth', { value: 100, configurable: true })
    Object.defineProperty(el, 'scrollWidth', { value: 300, configurable: true })
    for (const c of [...el.children]) {
      Object.defineProperty(c, 'offsetWidth', { value: 160, configurable: true })
    }
    const moreBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="more"]')!
    Object.defineProperty(moreBtn, 'offsetWidth', { value: 20, configurable: true })
    el.syncOverflow()
    expect(moreBtn.hidden).toBe(false)
    moreBtn.click()
    const panel = el.shadowRoot!.querySelector<HTMLElement>('[part="more-panel"]')!
    const mirrors = panel.querySelectorAll<HTMLButtonElement>('[role="menuitemcheckbox"]')
    expect(mirrors.length).toBe(2)
    expect(mirrors[0]!.getAttribute('aria-checked')).toBe('true')
    expect(mirrors[1]!.getAttribute('aria-checked')).toBe('false')
    expect(mirrors[0]!.textContent).toBe('加粗')
    expect(mirrors[0]!.textContent).not.toContain('✓')
    // 勾选样式：CSS 前置（token 取色），替代文本前缀
    const css = readShadowStyleText(el.shadowRoot!)
    const rule = css.split(".mirror[aria-checked='true']::before {")[1]?.split('}')[0] ?? ''
    expect(rule, '勾选前置样式必须存在').not.toBe('')
    expect(rule).toContain('var(--oas-color-primary)')
    expect(rule).not.toMatch(/#[0-9a-f]{3,8}\b/i)
    // 弹层键盘（Esc 关闭）覆盖 checkbox 镜像项
    panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(panel.hidden).toBe(true)
  })

  // ---------- start/end 命名插槽 ----------
  it('start/end 命名插槽：渲染顺序 start → 默认 → end，roving 依视觉顺序（首项在 start）', () => {
    const el = mount(
      '<button id="tb-def">中</button><button id="tb-start" slot="start">左</button><button id="tb-end" slot="end">右</button>',
    )
    const st = el.querySelector('#tb-start')!
    const def = el.querySelector('#tb-def')!
    const en = el.querySelector('#tb-end')!
    expect(st.getAttribute('tabindex')).toBe('0')
    expect(def.getAttribute('tabindex')).toBe('-1')
    expect(en.getAttribute('tabindex')).toBe('-1')
    ;(st as HTMLElement).focus()
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    expect(document.activeElement).toBe(def)
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    expect(document.activeElement).toBe(en)
    // 循环回 start
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    expect(document.activeElement).toBe(st)
  })

  it('slotchange 后新增 slot="end" 项自动参与 roving（尾端）', () => {
    const el = mount('<button>一</button>')
    const btn = document.createElement('button')
    btn.textContent = '尾端'
    btn.setAttribute('slot', 'end')
    el.appendChild(btn)
    return new Promise<void>((resolve) => {
      requestAnimationFrame(() => {
        expect(btn.getAttribute('tabindex')).toBe('-1')
        expect(buttons(el)[0]!.getAttribute('tabindex')).toBe('0')
        resolve()
      })
    })
  })
})

// ============ oas-toolbar-toggle 切换组 ============

const TOGGLE_ITEMS =
  '[{"label":"加粗","value":"bold"},{"label":"斜体","value":"italic"},{"label":"下划线","value":"underline"}]'

describe('OASToolbarToggle', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('默认单选：value 驱动 aria-pressed，点击切换 + oas-change', () => {
    const el = mountWidget(OASToolbarToggle, 'oas-toolbar-toggle', 'value="bold"', TOGGLE_ITEMS)
    const btns = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('button')
    expect(btns.length).toBe(3)
    expect(btns[0]!.getAttribute('aria-pressed')).toBe('true')
    expect(btns[1]!.getAttribute('aria-pressed')).toBe('false')
    let detail: unknown
    el.addEventListener('oas-change', (e) => (detail = (e as CustomEvent).detail))
    btns[1]!.click()
    expect(el.getAttribute('value')).toBe('italic')
    expect(detail).toEqual({ value: 'italic' })
    expect(btns[1]!.getAttribute('aria-pressed')).toBe('true')
    expect(btns[0]!.getAttribute('aria-pressed')).toBe('false')
  })

  it('单选点已选中项不变更、不派发事件', () => {
    const el = mountWidget(OASToolbarToggle, 'oas-toolbar-toggle', 'value="bold"', TOGGLE_ITEMS)
    const btns = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('button')
    let fired = 0
    el.addEventListener('oas-change', () => fired++)
    btns[0]!.click()
    expect(fired).toBe(0)
    expect(el.getAttribute('value')).toBe('bold')
  })

  it('multiple：多选切换 + value 为 JSON 数组', () => {
    const el = mountWidget(OASToolbarToggle, 'oas-toolbar-toggle', 'multiple', TOGGLE_ITEMS)
    const btns = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('button')
    let detail: unknown
    el.addEventListener('oas-change', (e) => (detail = (e as CustomEvent).detail))
    btns[0]!.click()
    btns[1]!.click()
    expect(el.getAttribute('value')).toBe('["bold","italic"]')
    expect(detail).toEqual({ value: ['bold', 'italic'] })
    btns[0]!.click()
    expect(el.getAttribute('value')).toBe('["italic"]')
  })

  it('disabled 项不参与选择', () => {
    const el = mountWidget(
      OASToolbarToggle,
      'oas-toolbar-toggle',
      '',
      '[{"label":"A","value":"a"},{"label":"B","value":"b","disabled":true}]',
    )
    const btns = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('button')
    expect(btns[1]!.getAttribute('aria-disabled')).toBe('true')
    let fired = 0
    el.addEventListener('oas-change', () => fired++)
    btns[1]!.click()
    expect(fired).toBe(0)
  })

  it('单选内部键盘：方向键移动并选中；多选方向键只移动、Space 切换', () => {
    const el = mountWidget(OASToolbarToggle, 'oas-toolbar-toggle', '', TOGGLE_ITEMS)
    const group = el.shadowRoot!.querySelector('.group')!
    const btns = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('button')
    btns[0]!.focus()
    group.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    expect(el.getAttribute('value')).toBe('italic')

    const el2 = mountWidget(OASToolbarToggle, 'oas-toolbar-toggle', 'multiple', TOGGLE_ITEMS)
    const group2 = el2.shadowRoot!.querySelector('.group')!
    const b2 = el2.shadowRoot!.querySelectorAll<HTMLButtonElement>('button')
    b2[0]!.focus()
    group2.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    expect(el2.getAttribute('value')).toBeNull()
    group2.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }))
    expect(el2.getAttribute('value')).toBe('["italic"]')
  })

  it('RTL 镜像：水平方向键换向（ArrowRight 视觉右移 = 前一项，单选回绕选中末项）', () => {
    const el = mountWidget(OASToolbarToggle, 'oas-toolbar-toggle', 'dir="rtl"', TOGGLE_ITEMS)
    const group = el.shadowRoot!.querySelector('.group')!
    group.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    expect(el.getAttribute('value')).toBe('underline')
    group.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))
    expect(el.getAttribute('value')).toBe('bold')
  })

  it('宿主聚焦转发到内部按钮（复合组件单 Tab 停靠）', () => {
    const el = mountWidget(OASToolbarToggle, 'oas-toolbar-toggle', '', TOGGLE_ITEMS)
    const btns = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('button')
    btns[1]!.focus()
    el.focus()
    expect(el.shadowRoot!.activeElement).toBe(btns[1])
  })

  it('容器 role=group + aria-label（locale）', () => {
    const el = mountWidget(OASToolbarToggle, 'oas-toolbar-toggle', '', TOGGLE_ITEMS)
    const group = el.shadowRoot!.querySelector('.group')!
    expect(group.getAttribute('role')).toBe('group')
    expect(group.getAttribute('aria-label')).toBe('切换组')
  })

  it('选中态样式走 primary token 体系（light/dark 主题切换生效的先决条件，禁硬编码色值）', () => {
    const el = mountWidget(OASToolbarToggle, 'oas-toolbar-toggle', 'value="bold"', TOGGLE_ITEMS)
    const style = readShadowStyleText(el.shadowRoot!)
    // happy-dom 不解析 var() 计算值，断言规则存在且引用语义 token：
    // dark 下 --oas-color-primary/--oas-color-text-on-primary 由主题表切变体，选中态自动跟随
    const rule = style.split(".item[aria-pressed='true'] {")[1]?.split('}')[0] ?? ''
    expect(rule, '选中态规则必须存在').not.toBe('')
    expect(rule).toContain('background: var(--oas-color-primary)')
    expect(rule).toContain('border-color: var(--oas-color-primary)')
    expect(rule).toContain('color: var(--oas-color-text-on-primary)')
    expect(rule).not.toMatch(/#[0-9a-f]{3,8}\b/i)
    // hover 态同样走 primary-hover token（dark 反转为提亮）
    const hoverRule = style.split(".item[aria-pressed='true']:hover {")[1]?.split('}')[0] ?? ''
    expect(hoverRule).toContain('background: var(--oas-color-primary-hover)')
  })
})

// ============ oas-toolbar-toggle 子元素声明式通道（oas-toolbar-toggle-item） ============

describe('OASToolbarToggle 子元素声明式通道', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  /** 以 oas-toolbar-toggle-item 子元素构建切换组，opts: [value, label, extraAttrs?] */
  function childToggle(
    opts: Array<[string, string, Record<string, string>?]>,
    hostAttrs: Record<string, string> = {},
  ): OASToolbarToggle {
    const el = new OASToolbarToggle()
    for (const [k, v] of Object.entries(hostAttrs)) el.setAttribute(k, v)
    for (const [value, label, attrs] of opts) {
      const item = document.createElement('oas-toolbar-toggle-item')
      item.setAttribute('value', value)
      item.textContent = label
      for (const [k, v] of Object.entries(attrs ?? {})) item.setAttribute(k, v)
      el.appendChild(item)
    }
    document.body.appendChild(el)
    return el
  }

  it('基础：oas-toolbar-toggle-item 解析渲染，aria-pressed 跟随 value（单选）', () => {
    const el = childToggle(
      [
        ['bold', '加粗'],
        ['italic', '斜体'],
        ['underline', '下划线'],
      ],
      { value: 'bold' },
    )
    const btns = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('button')
    expect(btns.length).toBe(3)
    expect(btns[0]!.getAttribute('aria-pressed')).toBe('true')
    expect(btns[1]!.getAttribute('aria-pressed')).toBe('false')
    let detail: unknown
    el.addEventListener('oas-change', (e) => (detail = (e as CustomEvent).detail))
    btns[1]!.click()
    expect(el.getAttribute('value')).toBe('italic')
    expect(detail).toEqual({ value: 'italic' })
    expect(btns[1]!.getAttribute('aria-pressed')).toBe('true')
    expect(btns[0]!.getAttribute('aria-pressed')).toBe('false')
  })

  it('items 显式优先：items 属性并存时子元素被忽略', () => {
    const el = new OASToolbarToggle()
    el.setAttribute('items', TOGGLE_ITEMS)
    const item = document.createElement('oas-toolbar-toggle-item')
    item.setAttribute('value', 'child-only')
    item.textContent = '子元素独有'
    el.appendChild(item)
    document.body.appendChild(el)
    const btns = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('button')]
    expect(btns.length).toBe(3)
    expect(btns.every((b) => b.textContent !== '子元素独有')).toBe(true)
  })

  it('属性映射：disabled 拦截选择 + aria-disabled，不参与方向键导航', () => {
    const el = childToggle([
      ['a', 'A'],
      ['b', 'B', { disabled: '' }],
    ])
    const btns = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('button')
    expect(btns[1]!.getAttribute('aria-disabled')).toBe('true')
    let fired = 0
    el.addEventListener('oas-change', () => fired++)
    btns[1]!.click()
    expect(fired).toBe(0)
  })

  it('MutationObserver：运行时 append oas-toolbar-toggle-item 后刷新出现新按钮', async () => {
    const el = childToggle([['a', 'A']])
    expect(el.shadowRoot!.querySelectorAll('button').length).toBe(1)
    const item = document.createElement('oas-toolbar-toggle-item')
    item.setAttribute('value', 'b')
    item.textContent = 'B'
    el.appendChild(item)
    await new Promise((r) => setTimeout(r, 0))
    const btns = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('button')
    expect(btns.length).toBe(2)
    expect(btns[1]!.textContent).toBe('B')
  })

  it('单选/多选语义不变：子元素通道下 multiple 切换 + value 数组，方向键行为一致', () => {
    // 多选：每项独立切换，value 为 JSON 数组
    const el = childToggle(
      [
        ['bold', '加粗'],
        ['italic', '斜体'],
      ],
      { multiple: '' },
    )
    const btns = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('button')
    let detail: unknown
    el.addEventListener('oas-change', (e) => (detail = (e as CustomEvent).detail))
    btns[0]!.click()
    btns[1]!.click()
    expect(el.getAttribute('value')).toBe('["bold","italic"]')
    expect(detail).toEqual({ value: ['bold', 'italic'] })
    btns[0]!.click()
    expect(el.getAttribute('value')).toBe('["italic"]')
    // 单选：方向键移动即选中
    const el2 = childToggle([
      ['a', 'A'],
      ['b', 'B'],
    ])
    const group2 = el2.shadowRoot!.querySelector('.group')!
    const b2 = el2.shadowRoot!.querySelectorAll<HTMLButtonElement>('button')
    b2[0]!.focus()
    group2.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    expect(el2.getAttribute('value')).toBe('b')
    expect(b2[1]!.getAttribute('aria-pressed')).toBe('true')
  })
})

// ============ oas-toolbar-separator 分隔符 ============

describe('OASToolbarSeparator', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('role=separator + 自动 data-toolbar-ignore', () => {
    const sep = new OASToolbarSeparator()
    document.body.appendChild(sep)
    expect(sep.getAttribute('role')).toBe('separator')
    expect(sep.hasAttribute('data-toolbar-ignore')).toBe(true)
  })

  it('横向工具栏内：aria-orientation=vertical（竖线）', () => {
    const tb = new OASToolbar()
    document.body.appendChild(tb)
    tb.innerHTML = '<oas-toolbar-separator></oas-toolbar-separator>'
    return new Promise<void>((resolve) => {
      requestAnimationFrame(() => {
        const sep = tb.querySelector('oas-toolbar-separator')!
        expect(sep.getAttribute('aria-orientation')).toBe('vertical')
        resolve()
      })
    })
  })

  it('纵向工具栏内：aria-orientation=horizontal + vertical class', () => {
    const tb = new OASToolbar()
    tb.setAttribute('orientation', 'vertical')
    document.body.appendChild(tb)
    tb.innerHTML = '<oas-toolbar-separator></oas-toolbar-separator>'
    return new Promise<void>((resolve) => {
      requestAnimationFrame(() => {
        const sep = tb.querySelector('oas-toolbar-separator')!
        expect(sep.getAttribute('aria-orientation')).toBe('horizontal')
        expect(sep.classList.contains('vertical')).toBe(true)
        resolve()
      })
    })
  })
})

// ============ oas-toolbar-input 输入框部件 ============

describe('OASToolbarInput', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('placeholder / value 同步到内部 input', () => {
    const el = new OASToolbarInput()
    el.setAttribute('placeholder', '搜索')
    el.setAttribute('value', 'abc')
    document.body.appendChild(el)
    const inner = el.shadowRoot!.querySelector('input')!
    expect(inner.getAttribute('placeholder')).toBe('搜索')
    expect(inner.value).toBe('abc')
  })

  it('输入派发 oas-input，Enter 派发 oas-change', () => {
    const el = new OASToolbarInput()
    document.body.appendChild(el)
    const inner = el.shadowRoot!.querySelector('input') as HTMLInputElement
    let inputDetail: unknown
    let changeDetail: unknown
    el.addEventListener('oas-input', (e) => (inputDetail = (e as CustomEvent).detail))
    el.addEventListener('oas-change', (e) => (changeDetail = (e as CustomEvent).detail))
    inner.value = '你好'
    inner.dispatchEvent(new Event('input', { bubbles: true }))
    expect(inputDetail).toEqual({ value: '你好' })
    inner.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(changeDetail).toEqual({ value: '你好' })
  })

  it('disabled：内部 input disabled', () => {
    const el = new OASToolbarInput()
    el.setAttribute('disabled', '')
    document.body.appendChild(el)
    const inner = el.shadowRoot!.querySelector('input') as HTMLInputElement
    expect(inner.disabled).toBe(true)
  })

  it('宿主聚焦转发到内部 input', () => {
    const el = new OASToolbarInput()
    document.body.appendChild(el)
    const inner = el.shadowRoot!.querySelector('input')!
    el.focus()
    expect(el.shadowRoot!.activeElement).toBe(inner)
  })
})

// ===== 移动端触摸目标（coarse pointer 抬升 ≥44px） =====

describe('OASToolbar 触摸目标（coarse pointer 抬升）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
    vi.unstubAllGlobals()
  })

  it('coarse pointer 媒体查询进样式表，「···」收纳钮与镜像行最小高度走 --oas-touch-target-min（默认 44px）', () => {
    const el = mount('<button>一</button>')
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toContain('@media (pointer: coarse)')
    expect(css).toContain('var(--oas-touch-target-min, 44px)')
    const coarse = css.split('@media (pointer: coarse)')[1]!
    expect(coarse).toContain('.more')
    expect(coarse).toContain('.mirror')
    expect(coarse).toContain('min-height')
  })

  // ===== RTL（右到左）逻辑方向化 =====

  describe('RTL 逻辑方向化', () => {
    function mountRtl(innerHTML = ''): OASToolbar {
      const el = mount(innerHTML)
      el.setAttribute('dir', 'rtl')
      return el
    }

    it('dir=rtl 时宿主打 data-rtl 钩子，移除 dir 后回退', () => {
      const el = mount()
      expect(el.hasAttribute('data-rtl')).toBe(false)
      el.setAttribute('dir', 'rtl')
      expect(el.hasAttribute('data-rtl')).toBe(true)
      el.removeAttribute('dir')
      expect(el.hasAttribute('data-rtl')).toBe(false)
    })

    it('RTL：横向方向键镜像（ArrowRight = 书写起点方向 = prev）', () => {
      const el = mountRtl(
        '<button type="button">A</button><button type="button">B</button><button type="button">C</button>',
      )
      const btns = [...el.querySelectorAll<HTMLButtonElement>('button')]
      btns[1]!.focus()
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
      expect(document.activeElement).toBe(btns[0]!)
      // ArrowLeft 镜像为 next：从 A（起点）前进到 B
      btns[0]!.focus()
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))
      expect(document.activeElement).toBe(btns[1]!)
    })

    it('RTL：收纳顺序语义不变（镜像的是视觉方向，先收 DOM 尾部 = 视觉终点端）', () => {
      const el = mountRtl(
        '<button type="button">A</button><button type="button">B</button><button type="button">C</button>',
      )
      // happy-dom 无真实布局：mock 容器宽 250、按钮各 100、more 占 40 → 只收尾部 C
      Object.defineProperty(el, 'clientWidth', { value: 250, configurable: true })
      Object.defineProperty(el, 'scrollWidth', { value: 320, configurable: true })
      for (const b of el.querySelectorAll<HTMLElement>('button')) {
        Object.defineProperty(b, 'offsetWidth', { value: 100, configurable: true })
      }
      const moreBtn = el.shadowRoot!.querySelector('.more') as HTMLElement
      Object.defineProperty(moreBtn, 'offsetWidth', { value: 40, configurable: true })
      el.syncOverflow()
      const collapsed = [...el.querySelectorAll<HTMLElement>('[data-collapsed]')]
      expect(collapsed.map((b) => b.textContent)).toEqual(['C'])
    })

    it('RTL：样式表含弹层逻辑 inset 与镜像文本对齐（无物理 right: 0 / text-align: left）', () => {
      const el = mount()
      const css = readShadowStyleText(el.shadowRoot!)
      expect(css).toMatch(/\.more-panel\s*\{[^}]*inset-inline-end:\s*0/)
      expect(css).not.toMatch(/text-align:\s*left/)
    })
  })
})

// ===== visualViewport 可视带（offsetTop）：溢出弹层翻转按可见带界定 =====

describe('OASToolbar visualViewport 可视带', () => {
  const savedVv = Object.getOwnPropertyDescriptor(window, 'visualViewport')
  const savedH = Object.getOwnPropertyDescriptor(window, 'innerHeight')

  afterEach(() => {
    document.body.innerHTML = ''
    if (savedH) Object.defineProperty(window, 'innerHeight', savedH)
    if (savedVv) Object.defineProperty(window, 'visualViewport', savedVv)
    else delete (window as { visualViewport?: unknown }).visualViewport
  })

  function stubPanelBottom(panel: HTMLElement, bottom: number): void {
    Object.defineProperty(panel, 'getBoundingClientRect', {
      value: () =>
        ({
          top: 200,
          bottom,
          left: 0,
          right: 160,
          width: 160,
          height: bottom - 200,
          x: 0,
          y: 200,
        }) as DOMRect,
      configurable: true,
    })
  }

  it('offsetTop=120、height=380：面板下缘翻转按可视带 [120, 500] 判定', () => {
    Object.defineProperty(window, 'innerHeight', { value: 700, configurable: true })
    Object.defineProperty(window, 'visualViewport', {
      value: { width: 800, height: 380, offsetLeft: 0, offsetTop: 120, scale: 1 },
      configurable: true,
      writable: true,
    })
    const el = mount('<button>一</button><button>二</button>')
    const moreBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="more"]')!
    const panel = el.shadowRoot!.querySelector<HTMLElement>('[part="more-panel"]')!
    // 面板下缘 550 > 可视带底 500 → 上翻（旧实现按布局 innerHeight=700：550 ≤ 700 → 不翻）
    stubPanelBottom(panel, 550)
    moreBtn.click()
    expect(panel.hidden).toBe(false)
    expect(panel.classList.contains('flip-up')).toBe(true)
    // 下缘 480 ≤ 带底 500 → 不翻
    stubPanelBottom(panel, 480)
    moreBtn.click()
    moreBtn.click()
    expect(panel.classList.contains('flip-up')).toBe(false)
  })
})

describe('size 别名等价（toolbar 族）', () => {
  const normCss = (s: string): string => s.replace(/\s+/g, ' ').trim()
  const ruleBodyOf = (rawCss: string, target: string): string => {
    const css = rawCss.replace(/\/\*[\s\S]*?\*\//g, '')
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const sels = (m[1] ?? '').split(',').map(normCss)
      if (sels.includes(normCss(target))) return normCss(m[2] ?? '')
    }
    return ''
  }

  it('oas-toolbar：sm/md/lg 归一写 --oas-toolbar-size 且 CSS 档位规则等价', () => {
    const tb = mount()
    tb.setAttribute('size', 'sm')
    expect(tb.style.getPropertyValue('--oas-toolbar-size')).toBe('small')
    tb.setAttribute('size', 'md')
    expect(tb.style.getPropertyValue('--oas-toolbar-size')).toBe('medium')
    tb.setAttribute('size', 'lg')
    expect(tb.style.getPropertyValue('--oas-toolbar-size')).toBe('large')
    const css = readShadowStyleText(tb.shadowRoot!).replace(/\s+/g, ' ')
    const smallGap = ruleBodyOf(readShadowStyleText(tb.shadowRoot!), ":host([size='small'])")
    expect(smallGap).not.toBe('')
    expect(ruleBodyOf(readShadowStyleText(tb.shadowRoot!), ":host([size='sm'])")).toBe(smallGap)
    const smallBtn = ruleBodyOf(readShadowStyleText(tb.shadowRoot!), ":host([size='small']) ::slotted(button)")
    expect(ruleBodyOf(readShadowStyleText(tb.shadowRoot!), ":host([size='sm']) ::slotted(button)")).toBe(smallBtn)
    const largeBtn = ruleBodyOf(readShadowStyleText(tb.shadowRoot!), ":host([size='large']) ::slotted(button)")
    expect(ruleBodyOf(readShadowStyleText(tb.shadowRoot!), ":host([size='lg']) ::slotted(button)")).toBe(largeBtn)
    expect(css).toContain('::slotted(button)')
    tb.remove()
  })

  it('oas-toolbar-input：自身 sm/lg 生效，非法自身值回落父 toolbar 缩写档', () => {
    const tb = mount()
    tb.setAttribute('size', 'lg')
    const ti = new OASToolbarInput()
    ti.setAttribute('size', 'sm')
    tb.appendChild(ti)
    expect(ti.classList.contains('oas-ti-small')).toBe(true)
    ti.setAttribute('size', 'huge')
    expect(ti.classList.contains('oas-ti-large')).toBe(true)
    expect(ti.classList.contains('oas-ti-small')).toBe(false)
    tb.remove()
  })

  it('oas-toolbar-toggle：sm/md/lg 映射相同档位类', () => {
    const el = mountWidget(OASToolbarToggle, 'oas-toolbar-toggle', 'size="sm"', TOGGLE_ITEMS)
    expect(el.classList.contains('oas-tt-small')).toBe(true)
    el.setAttribute('size', 'lg')
    expect(el.classList.contains('oas-tt-large')).toBe(true)
    expect(el.classList.contains('oas-tt-small')).toBe(false)
    el.remove()
  })
})
