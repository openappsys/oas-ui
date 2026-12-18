import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OASShareSheet } from './index.js'

import { readShadowStyleText } from '@oas-ui/core/styles'
const CHANNELS = JSON.stringify([
  { key: 'copy', name: '复制链接', icon: 'copy' },
  { key: 'mail', name: '邮件', icon: 'mail' },
  { key: 'more', name: '更多' },
])

function mount(attrs: Record<string, string> = {}): OASShareSheet {
  const el = new OASShareSheet()
  el.setAttribute('portal', 'off')
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  document.body.appendChild(el)
  return el
}

function channels(el: OASShareSheet): HTMLButtonElement[] {
  return [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('button.channel')]
}

function click(el: OASShareSheet, selector: string): void {
  el.shadowRoot!.querySelector<HTMLElement>(selector)!.click()
}

describe('OASShareSheet 渲染与文案', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('默认标题/取消/关闭文案走 i18n', () => {
    const el = mount({ open: '', channels: CHANNELS })
    expect(el.shadowRoot!.querySelector('.heading')!.textContent).toBe('分享到')
    expect(el.shadowRoot!.querySelector('.cancel')!.textContent).toBe('取消')
    expect(el.shadowRoot!.querySelector('.close-btn')!.getAttribute('aria-label')).toBe('关闭')
  })

  it('heading / cancel-text 覆盖默认文案', () => {
    const el = mount({ open: '', channels: CHANNELS, heading: '发给好友', 'cancel-text': '算了' })
    expect(el.shadowRoot!.querySelector('.heading')!.textContent).toBe('发给好友')
    expect(el.shadowRoot!.querySelector('.cancel')!.textContent).toBe('算了')
    expect(el.shadowRoot!.querySelector('.sheet')!.getAttribute('aria-label')).toBe('发给好友')
  })

  it('按 channels 渲染宫格渠道（图标名 + 名称）', () => {
    const el = mount({ open: '', channels: CHANNELS })
    const items = channels(el)
    expect(items.length).toBe(3)
    expect(items[0]!.textContent).toContain('复制链接')
    expect(items[0]!.querySelector('oas-icon')!.getAttribute('name')).toBe('copy')
    // 无图标渠道用名称首字符占位
    expect(items[2]!.querySelector('.channel-icon')!.textContent).toBe('更')
  })

  it('空渠道显示空态文案', () => {
    const el = mount({ open: '', channels: '[]' })
    expect(el.shadowRoot!.querySelector('.empty')!.textContent).toBe('暂无可分享渠道')
  })

  it('非法 channels JSON 忽略并告警一次', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const el = mount({ open: '', channels: '{not json' })
    expect(channels(el).length).toBe(0)
    expect(el.shadowRoot!.querySelector('.empty')?.textContent).toBe('暂无可分享渠道')
    el.setAttribute('channels', '{not json')
    expect(warn).toHaveBeenCalledTimes(1)
    warn.mockRestore()
  })

  it('非法渠道项（缺 key/name）跳过，不影响合法项', () => {
    const el = mount({
      open: '',
      channels: JSON.stringify([{ name: '缺 key' }, { key: 'ok', name: '合法' }, { key: '', name: '' }]),
    })
    const items = channels(el)
    expect(items.length).toBe(1)
    expect(items[0]!.textContent).toContain('合法')
  })

  it('对话框使用 aria-modal + 标题作为可读名称', () => {
    const el = mount({ open: '', channels: CHANNELS })
    const sheet = el.shadowRoot!.querySelector('[part="sheet"]')!
    expect(sheet.getAttribute('role')).toBe('dialog')
    expect(sheet.getAttribute('aria-modal')).toBe('true')
    expect(sheet.getAttribute('aria-label')).toBe('分享到')
  })

  it('关闭态 visibility:hidden（离屏面板不可聚焦/不进可访问性树），打开时恢复', () => {
    const el = mount({ channels: CHANNELS })
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toMatch(/\.sheet\s*\{[^}]*visibility: hidden/)
    expect(css).toMatch(/:host\(\[open\]\) \.sheet\s*\{[^}]*visibility: visible/)
  })
})

describe('OASShareSheet 交互与事件', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('点击渠道派发 oas-select（含 key/name/channel）后自动关闭并派发 oas-close', () => {
    const el = mount({ open: '', channels: CHANNELS })
    const select = vi.fn()
    const close = vi.fn()
    el.addEventListener('oas-select', select)
    el.addEventListener('oas-close', close)
    channels(el)[1]!.click()
    expect(select).toHaveBeenCalledTimes(1)
    const detail = select.mock.calls[0]![0].detail
    expect(detail.key).toBe('mail')
    expect(detail.name).toBe('邮件')
    expect(detail.channel.key).toBe('mail')
    expect(el.hasAttribute('open')).toBe(false)
    expect(close.mock.calls[0]![0].detail).toEqual({ reason: 'select', key: 'mail' })
  })

  it('取消按钮关闭（reason=cancel），不派发 oas-select', () => {
    const el = mount({ open: '', channels: CHANNELS })
    const select = vi.fn()
    const close = vi.fn()
    el.addEventListener('oas-select', select)
    el.addEventListener('oas-close', close)
    click(el, '.cancel')
    expect(select).not.toHaveBeenCalled()
    expect(el.hasAttribute('open')).toBe(false)
    expect(close.mock.calls[0]![0].detail).toEqual({ reason: 'cancel' })
  })

  it('关闭按钮 / 点遮罩 / Esc 分别派发对应 reason', () => {
    const el = mount({ open: '', channels: CHANNELS })
    const close = vi.fn()
    el.addEventListener('oas-close', close)
    click(el, '.close-btn')
    expect(close.mock.calls.at(-1)![0].detail).toEqual({ reason: 'close' })

    el.setAttribute('open', '')
    click(el, '.backdrop')
    expect(close.mock.calls.at(-1)![0].detail).toEqual({ reason: 'backdrop' })

    el.setAttribute('open', '')
    el.shadowRoot!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(close.mock.calls.at(-1)![0].detail).toEqual({ reason: 'esc' })
  })

  // 开态真实关闭即消费：stopPropagation（文档级监听不再收到，底层 modal/drawer 不被连带）。
  it('Esc 关闭并消费（stopPropagation：文档级监听不再收到）', () => {
    const el = mount({ open: '', channels: CHANNELS })
    const docSaw: KeyboardEvent[] = []
    const spy = (e: KeyboardEvent): void => {
      docSaw.push(e)
    }
    document.addEventListener('keydown', spy)
    try {
      const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true })
      el.shadowRoot!.dispatchEvent(e)
      expect(el.hasAttribute('open'), 'Esc 关闭').toBe(false)
      expect(e.defaultPrevented, '真实关闭时 preventDefault').toBe(true)
      expect(docSaw, 'stopPropagation：文档级监听不再收到').toEqual([])
    } finally {
      document.removeEventListener('keydown', spy)
    }
  })

  // M2 回归：IME 组合期的 Esc 用于取消组词，不关闭浮层。
  it('IME 组合态 Esc 不关闭（取消组词交还输入法）', () => {
    const el = mount({ open: '', channels: CHANNELS })
    el.shadowRoot!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, isComposing: true }),
    )
    expect(el.hasAttribute('open'), 'IME 组合态保持打开').toBe(true)
  })

  it('show() 展开、close() 收起并派发 api 来源', () => {
    const el = mount({ channels: CHANNELS })
    const close = vi.fn()
    el.addEventListener('oas-close', close)
    el.show()
    expect(el.hasAttribute('open')).toBe(true)
    el.close()
    expect(el.hasAttribute('open')).toBe(false)
    expect(close.mock.calls[0]![0].detail).toEqual({ reason: 'api' })
  })

  it('未打开时 Esc / 遮罩点击不派发事件', () => {
    const el = mount({ channels: CHANNELS })
    const close = vi.fn()
    el.addEventListener('oas-close', close)
    click(el, '.backdrop')
    el.shadowRoot!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(close).not.toHaveBeenCalled()
  })

  it('打开时焦点进入首个渠道（键盘可达基础）', () => {
    const el = mount({ channels: CHANNELS })
    el.show()
    const first = channels(el)[0]!
    const root = el.shadowRoot!
    expect(root.activeElement === first || document.activeElement === first).toBe(true)
  })
})

describe('OASShareSheet property 通道（channels）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('赋数组 → 反射为 JSON 属性并渲染渠道（不被 update() 覆盖回空态）', () => {
    const el = mount()
    el.channels = [
      { key: 'a', name: '甲' },
      { key: 'b', name: '乙', icon: 'copy' },
    ]
    expect(el.getAttribute('channels')).toBe(
      JSON.stringify([
        { key: 'a', name: '甲' },
        { key: 'b', name: '乙', icon: 'copy' },
      ]),
    )
    expect(channels(el).length).toBe(2)
    expect(channels(el)[0]!.textContent).toContain('甲')
    // 后续属性变更触发 update() 不得把数组写入清掉（历史缺陷：字段同名被解析结果覆盖）
    el.setAttribute('heading', '再同步一次')
    expect(el.channels.map((c) => c.key)).toEqual(['a', 'b'])
    expect(channels(el).length).toBe(2)
  })

  it('赋合法 JSON 字符串走属性通道，getter 读回解析结果', () => {
    const el = mount()
    el.channels = JSON.stringify([{ key: 'copy', name: '复制链接', icon: 'copy' }])
    expect(el.channels).toEqual([{ key: 'copy', name: '复制链接', icon: 'copy' }])
    expect(channels(el).length).toBe(1)
  })

  it('赋空数组 → 清空渠道显示空态；非法项被跳过', () => {
    const el = mount({ channels: CHANNELS })
    expect(channels(el).length).toBe(3)
    el.channels = []
    expect(channels(el).length).toBe(0)
    expect(el.shadowRoot!.querySelector('.empty')!.textContent).toBe('暂无可分享渠道')
    el.channels = [
      { key: '', name: '缺 key' },
      { key: 'ok', name: '合法' },
    ]
    expect(el.channels!.map((c) => c.key)).toEqual(['ok'])
  })

  it('原型上有 get+set 双通道，实例无同名 own property（框架 property 写入不丢值）', () => {
    const el = mount()
    expect(Object.prototype.hasOwnProperty.call(el, 'channels')).toBe(false)
    const desc = Object.getOwnPropertyDescriptor(OASShareSheet.prototype, 'channels')
    expect(typeof desc?.get).toBe('function')
    expect(typeof desc?.set).toBe('function')
  })
})

// ---------------------------------------------------------------------------
// 软键盘感知（对齐 bottom-sheet 口径）：可视带被键盘/捏合缩放推移时，底部弹出面板
// 的 CSS 缺省上限（80vh/80dvh 跟布局视口）不感知推移——内插 > 0 时收紧到「可见带高 - 两侧余量」
// ---------------------------------------------------------------------------

/** innerHeight 800：键盘可见时上下各留 8px 余量 */
const SHARE_KEYBOARD_LIMIT = '464px'

function stubShareVv() {
  const innerHeight = 800
  const originalInnerHeight = window.innerHeight
  const listeners = new Map<string, Set<() => void>>()
  const viewport = {
    height: innerHeight,
    width: 390,
    offsetTop: 0,
    offsetLeft: 0,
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
  Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport })
  // 经 setter 赋值：vitest 的 window 是代理，defineProperty 只改代理自有属性，
  // happy-dom CSS 引擎读底层 BrowserWindow.innerHeight 会停留在默认 768
  window.innerHeight = innerHeight
  return {
    /** inset：真实底部遮挡（内插）；offsetTop：可视带在布局视口内的推起量 */
    setInset(inset: number, type: 'resize' | 'scroll' = 'resize', offsetTop = 0) {
      viewport.height = innerHeight - offsetTop - inset
      viewport.offsetTop = offsetTop
      for (const fn of listeners.get(type) ?? []) fn()
    },
    listenerCount() {
      let total = 0
      for (const set of listeners.values()) total += set.size
      return total
    },
    restore() {
      delete (window as { visualViewport?: unknown }).visualViewport
      window.innerHeight = originalInnerHeight
    },
  }
}

describe('OASShareSheet 软键盘感知（可视带收紧上限）', () => {
  let vp: ReturnType<typeof stubShareVv>

  beforeEach(() => {
    document.body.innerHTML = ''
    vp = stubShareVv()
  })
  afterEach(() => {
    vp.restore()
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  function sheetOf(el: OASShareSheet): HTMLElement {
    return el.shadowRoot!.querySelector<HTMLElement>('.sheet')!
  }

  it('键盘可见（含 offsetTop 推起）：面板上限收紧到「可见带高 - 两侧余量」', () => {
    // innerHeight 800、可视带高 480（offsetTop=120、键盘遮挡 200 ≥ 120）：上限 = 480 - 16 = 464
    const el = mount({ open: '', channels: CHANNELS })
    expect(sheetOf(el).style.maxHeight, '无键盘时保持 CSS 缺省（不写内联）').toBe('')
    vp.setInset(200, 'resize', 120)
    expect(sheetOf(el).style.maxHeight).toBe(SHARE_KEYBOARD_LIMIT)
  })

  it('键盘收起恢复 CSS 缺省上限', () => {
    const el = mount({ open: '', channels: CHANNELS })
    vp.setInset(200)
    expect(sheetOf(el).style.maxHeight).toBe('584px') // 600 - 16
    vp.setInset(0)
    expect(sheetOf(el).style.maxHeight, '恢复后清内联，回到 80vh/80dvh 规则').toBe('')
  })

  it('offsetTop 推起但真实遮挡低于阈值：不收紧（与键盘阈值同口径）', () => {
    // 可视带高 380 被推到 offsetTop=320：真实遮挡 = 100 < 120 → 不判键盘
    const el = mount({ open: '', channels: CHANNELS })
    vp.setInset(100, 'resize', 320)
    expect(sheetOf(el).style.maxHeight).toBe('')
  })

  it('键盘推挤动画中 offsetTop 持续变化：内插跌破阈值即恢复（scroll 通道重同步）', () => {
    const el = mount({ open: '', channels: CHANNELS })
    vp.setInset(200, 'resize', 120)
    expect(sheetOf(el).style.maxHeight).toBe(SHARE_KEYBOARD_LIMIT)
    vp.setInset(100, 'scroll', 200) // 内插 200→100：不再判键盘
    expect(sheetOf(el).style.maxHeight).toBe('')
  })

  it('关闭即退订并清内联上限（无残留监听）', () => {
    const el = mount({ open: '', channels: CHANNELS })
    vp.setInset(200)
    expect(vp.listenerCount(), 'open 态订阅 resize + scroll 两路').toBe(2)
    expect(sheetOf(el).style.maxHeight).toBe('584px')
    el.removeAttribute('open')
    expect(vp.listenerCount(), '关闭必须退订').toBe(0)
    expect(sheetOf(el).style.maxHeight, '关闭恢复 CSS 缺省').toBe('')
  })

  it('断开连接退订（不留全局 vv 监听）', () => {
    const el = mount({ open: '', channels: CHANNELS })
    expect(vp.listenerCount()).toBe(2)
    el.remove()
    expect(vp.listenerCount()).toBe(0)
  })

  it('声明上限更小（--oas-share-sheet-max-height: 300px）：键盘收紧为 min(300, 464)=300px，只收紧不放大', () => {
    const el = mount({ open: '', channels: CHANNELS })
    const sheet = sheetOf(el)
    const real = window.getComputedStyle.bind(window)
    const spy = vi
      .spyOn(window, 'getComputedStyle')
      .mockImplementation((target, pseudo) =>
        target === sheet ? ({ maxHeight: '300px' } as CSSStyleDeclaration) : real(target, pseudo ?? undefined),
      )
    try {
      vp.setInset(200, 'resize', 120) // vv.height 480, limit 464
      expect(sheet.style.maxHeight, 'CSS 上限 300 < 可见带上限 464：保持 300，绝不放大').toBe('300px')
      vp.setInset(0)
      expect(sheet.style.maxHeight, '恢复后清内联回到 CSS 规则').toBe('')
    } finally {
      spy.mockRestore()
    }
  })

  it('默认 80dvh 声明上限：键盘内插 130（vv.height 670）收紧为 min(640, 654)=640px', () => {
    const el = mount({ open: '', channels: CHANNELS })
    const sheet = sheetOf(el)
    // happy-dom 不解析 dvh：computed 无 px 时回退布局视口 80% = 800 * 0.8 = 640
    vp.setInset(130, 'resize', 0) // vv.height 670, limit 654
    expect(sheet.style.maxHeight, '取 min(默认 640, 664) = 640').toBe('640px')
    vp.setInset(0)
    expect(sheet.style.maxHeight).toBe('')
  })

  it('computed 返回 50%（百分比上限）：按布局视口折算，不放大（min(400, 464)=400px）', () => {
    const el = mount({ open: '', channels: CHANNELS })
    const sheet = sheetOf(el)
    const real = window.getComputedStyle.bind(window)
    const spy = vi
      .spyOn(window, 'getComputedStyle')
      .mockImplementation((target, pseudo) =>
        target === sheet
          ? ({ maxHeight: '50%', getPropertyValue: () => '' } as unknown as CSSStyleDeclaration)
          : real(target, pseudo ?? undefined),
      )
    try {
      vp.setInset(200, 'resize', 120) // vv.height 480, limit 464；50% of 800 = 400
      expect(sheet.style.maxHeight, '50% 上限 400 < 可见带 464：保持 400，绝不放大').toBe('400px')
      vp.setInset(0)
      expect(sheet.style.maxHeight).toBe('')
    } finally {
      spy.mockRestore()
    }
  })

  it('computed 返回 none（无声明上限）：只按可见带收紧到 limit 664px，不落回 80% 猜测值 640px', () => {
    const el = mount({ open: '', channels: CHANNELS })
    const sheet = sheetOf(el)
    const real = window.getComputedStyle.bind(window)
    const spy = vi
      .spyOn(window, 'getComputedStyle')
      .mockImplementation((target, pseudo) =>
        target === sheet
          ? ({ maxHeight: 'none', getPropertyValue: () => '' } as unknown as CSSStyleDeclaration)
          : real(target, pseudo ?? undefined),
      )
    try {
      vp.setInset(120, 'resize', 0) // vv.height 680, limit 664
      expect(sheet.style.maxHeight, 'none 无声明上限：只收紧到 limit 664').toBe('664px')
      vp.setInset(0)
      expect(sheet.style.maxHeight).toBe('')
    } finally {
      spy.mockRestore()
    }
  })

  it('非 px 未解析值 + 显式 --oas-share-sheet-max-height：回退 null 只按可见带收紧（不猜 80%）', () => {
    const el = mount({ open: '', channels: CHANNELS })
    const sheet = sheetOf(el)
    const real = window.getComputedStyle.bind(window)
    const spy = vi.spyOn(window, 'getComputedStyle').mockImplementation((target, pseudo) =>
      target === sheet
        ? ({
            maxHeight: 'calc(1rem + 2px)',
            getPropertyValue: (name: string) => (name === '--oas-share-sheet-max-height' ? '10rem' : ''),
          } as unknown as CSSStyleDeclaration)
        : real(target, pseudo ?? undefined),
    )
    try {
      vp.setInset(120, 'resize', 0) // vv.height 680, limit 664
      expect(sheet.style.maxHeight, '显式变量 + 不可解析 computed：按可见带 limit 664 收紧，不猜 640').toBe('664px')
    } finally {
      spy.mockRestore()
    }
  })

  it('真实变量通道 --oas-share-sheet-max-height: 50%：收紧取 min(400, 464)=400px，恢复清内联', () => {
    const el = mount({ open: '', channels: CHANNELS })
    el.style.setProperty('--oas-share-sheet-max-height', '50%')
    vp.setInset(200, 'resize', 120)
    expect(sheetOf(el).style.maxHeight).toBe('400px')
    vp.setInset(0)
    expect(sheetOf(el).style.maxHeight).toBe('')
  })

  it('真实变量通道 --oas-share-sheet-max-height: none：只收紧到可见带 664px，不落回 640px，恢复清内联', () => {
    const el = mount({ open: '', channels: CHANNELS })
    el.style.setProperty('--oas-share-sheet-max-height', 'none')
    vp.setInset(120) // vv.height 680, limit 664 > 0.8 × 800 = 640
    expect(sheetOf(el).style.maxHeight).toBe('664px')
    vp.setInset(0)
    expect(sheetOf(el).style.maxHeight).toBe('')
  })

  it('真实变量通道 --oas-share-sheet-max-height: calc(50% - 50px)：收紧取 min(350, 464)=350px，恢复清内联', () => {
    const el = mount({ open: '', channels: CHANNELS })
    el.style.setProperty('--oas-share-sheet-max-height', 'calc(50% - 50px)')
    vp.setInset(200, 'resize', 120)
    expect(sheetOf(el).style.maxHeight).toBe('350px')
    vp.setInset(0)
    expect(sheetOf(el).style.maxHeight).toBe('')
  })

  it('computed 返回 calc(50% - 50px)：收紧取 350px 不放大，恢复清内联', () => {
    const el = mount({ open: '', channels: CHANNELS })
    const sheet = sheetOf(el)
    const real = window.getComputedStyle.bind(window)
    const spy = vi.spyOn(window, 'getComputedStyle').mockImplementation((target, pseudo) =>
      target === sheet
        ? ({
            maxHeight: 'calc(50% - 50px)',
            getPropertyValue: (name: string) => (name === '--oas-share-sheet-max-height' ? 'calc(50% - 50px)' : ''),
          } as unknown as CSSStyleDeclaration)
        : real(target, pseudo ?? undefined),
    )
    try {
      vp.setInset(200, 'resize', 120)
      expect(sheet.style.maxHeight).toBe('350px')
      vp.setInset(0)
      expect(sheet.style.maxHeight).toBe('')
    } finally {
      spy.mockRestore()
    }
  })
})
