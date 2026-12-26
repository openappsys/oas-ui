import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { OASPopover } from './index.js'
import { pushEscapeLayer } from '../../shared/overlay-stack.js'
import { readShadowStyleText } from '@oas-ui/core/styles'
import '../tooltip/index.js' // 副作用：确保 oas-tooltip 已注册（嵌套关闭断言用）
import '../../conversation/citation/index.js' // 副作用：确保 oas-citation 已注册（嵌套级联关闭断言用）
// 右键族（右键光标定位 / 触屏长按 / 断点响应）为 contextmenu 能力包；本文件含 P20/P23
// 全链路用例。主路径 index 已默认含该能力（v2.5.0 语义：主路径内置能力包），此处显式
// import 为幂等冗余（与族包/全量入口同注册路径）。
// 纯核 core 入口（不含能力）的右键族边界行为由 oas-popover-contextmenu-capability.test.ts 覆盖。
import './contextmenu/index.js'
// oas-icon（shadow 自渲染自定义元素）：hide-empty 内容判据的「light DOM 无子节点」形态用例
import '../../basic/icon/index.js'

// portal 挂载同步重入复现钩子：真实浏览器中 mountOverlayPortal 桥接命名 slot 节点会同步
// 触发 slotchange → update → syncPortal 重入（此刻 portalSession 尚未赋值）。happy-dom 不
// 保证派发 slotchange，测试经 beforePortalMount 在挂载进行中同步触发一次宿主属性 update，
// 等价复现重入窗口（默认 null 时包装直接透传真实现，其余用例行为不变）。
const beforePortalMount = vi.hoisted(() => ({ fn: null as (() => void) | null }))
// 拆除期重入钩子：destroyPortal → session.destroy() 进行中同步改宿主属性（真实浏览器中
// slot 节点移回宿主触发 slotchange 的等价复现窗口），覆盖「拆除中重入写 open」形态。
const beforePortalDestroy = vi.hoisted(() => ({ fn: null as (() => void) | null }))
vi.mock('../../shared/overlay-portal.js', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../../shared/overlay-portal.js')>()
  return {
    ...mod,
    mountOverlayPortal: (options: Parameters<typeof mod.mountOverlayPortal>[0]) => {
      const before = beforePortalMount.fn
      beforePortalMount.fn = null
      before?.()
      const session = mod.mountOverlayPortal(options)
      if (session) {
        const origDestroy = session.destroy.bind(session)
        session.destroy = () => {
          const fn = beforePortalDestroy.fn
          beforePortalDestroy.fn = null
          fn?.()
          origDestroy()
        }
      }
      return session
    },
  }
})

/** 本测试文件内所有 mount 的元素（happy-dom 的 innerHTML 清空不触发 disconnectedCallback，
 *  模块级状态——modal 滚动锁计数 / Esc 层栈——必须靠显式 remove() 复位，见 unmountAll） */
const mounted: OASPopover[] = []

function mount(attrs: Record<string, string> = {}): OASPopover {
  const el = new OASPopover()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  el.innerHTML = `<button>触发</button>`
  document.body.appendChild(el)
  mounted.push(el)
  return el
}

/** 显式移除全部挂载元素（remove 触发 disconnectedCallback → 模块级监听/计数复位，无跨测试泄漏；
 *  happy-dom 的 isConnected getter 在 afterEach 时机不可靠，remove() 对已 detach 元素本就是 no-op） */
function unmountAll(): void {
  while (mounted.length) {
    const el = mounted.pop()
    if (el) el.remove()
  }
}

/** 当前实例拥有的 portal 宿主（默认 portal 或显式 append-to 打开期间存在） */
function portalHostFor(el: OASPopover): HTMLElement | undefined {
  return [...document.querySelectorAll<HTMLElement>('[data-oas-popover-portal]')].find(
    (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
  )
}

/** 面板当前所在 shadow 根：portal 期间在宿主 shadow，原位时在组件 shadow（不弱化任何面板断言） */
function panelScope(el: OASPopover): ShadowRoot {
  return portalHostFor(el)?.shadowRoot ?? el.shadowRoot!
}

function panelOf(el: OASPopover): HTMLElement {
  return panelScope(el).querySelector('[part="panel"]')!
}

/** happy-dom 无布局引擎：stub 面板 getBoundingClientRect，让 computePosition 拿到固定尺寸 */
function stubPanelRect(p: HTMLElement, w: number, h: number): void {
  p.getBoundingClientRect = () =>
    ({
      x: 0,
      y: 0,
      width: w,
      height: h,
      left: 0,
      top: 0,
      right: w,
      bottom: h,
      toJSON: () => ({}),
    }) as DOMRect
}

/** 通用 stub：任意元素固定矩形（锚点用） */
function stubRect(el: HTMLElement, r: { left: number; top: number; width: number; height: number }): void {
  el.getBoundingClientRect = () =>
    ({
      x: r.left,
      y: r.top,
      width: r.width,
      height: r.height,
      left: r.left,
      top: r.top,
      right: r.left + r.width,
      bottom: r.top + r.height,
      toJSON: () => ({}),
    }) as DOMRect
}

/** 固定视口尺寸（定位越界/翻转断言依赖确定性的 viewport） */
function setViewport(w: number, h: number): void {
  Object.defineProperty(window, 'innerWidth', { value: w, configurable: true })
  Object.defineProperty(window, 'innerHeight', {
    value: h,
    configurable: true,
  })
}

/** 模拟页面纵向滚动（scrollY 变化——滞留 scroll 事件防御按 scrollY 比对，真实滚动必然变值） */
function setScrollY(y: number): void {
  Object.defineProperty(window, 'scrollY', { value: y, configurable: true })
}

// 文件级复位：scrollY stub 跨测试不残留（滞留 scroll 守卫按「打开时 scrollY」比对）
beforeEach(() => setScrollY(0))

/** 组装嵌套浮层：父 popover 的 content 插槽内再放一个 popover 子层 */
function mountNested(): { parent: OASPopover; child: OASPopover } {
  const parent = mount({ title: '父' })
  const child = document.createElement('oas-popover') as OASPopover
  child.setAttribute('title', '子')
  child.innerHTML = '<button>子触发</button>'
  parent.appendChild(child)
  parent.setAttribute('open', '')
  child.setAttribute('open', '')
  return { parent, child }
}

describe('OASPopover', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => unmountAll())

  it('open 时显示面板，含标题与内容', async () => {
    const el = mount({ open: '', title: '标题', content: '内容区域' })
    await Promise.resolve()
    const panel = panelOf(el)
    expect(panel.getAttribute('role')).toBe('dialog')
    expect(panelScope(el).textContent).toContain('标题')
    expect(panelScope(el).querySelector('[part="content"]')!.textContent).toContain('内容区域')
  })

  it('点击触发元素切换 open', async () => {
    const el = mount({ title: 'x' })
    ;(el.querySelector('button') as HTMLElement).click()
    expect(panelOf(el).getAttribute('aria-hidden')).toBe('false')
  })

  it('外部点击关闭（退场动画结束后隐藏）', async () => {
    const el = mount({ open: '', title: 'x' })
    await Promise.resolve()
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(el.hasAttribute('open')).toBe(false)
    await sleep(220) // 退场动画（fade/scale）结束后才落 aria-hidden
    expect(panelOf(el).getAttribute('aria-hidden')).toBe('true')
  })

  // WebKit 对非交互目标上的 tap 不合成兼容 click（只有 pointer 事件）——外点关闭必须同时
  // 挂 pointerup（触屏/笔）通道，否则触屏上浮层只能靠 Esc 关闭（真机 WebKit 实测）
  it('触屏外点：pointerup（pointerType=touch）关闭面板（WebKit 无兼容 click 的路径）', async () => {
    const el = mount({ open: '', title: 'x' })
    await Promise.resolve()
    document.body.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch' }))
    expect(el.hasAttribute('open'), '触屏抬手（pointerup）即外点关闭').toBe(false)
  })

  it('鼠标 pointerup 不接管外点关闭（桌面仍按 click 语义，避免按下即关）', async () => {
    const el = mount({ open: '', title: 'x' })
    await Promise.resolve()
    document.body.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'mouse' }))
    expect(el.hasAttribute('open'), '鼠标 pointerup 不得关闭（click 通道负责）').toBe(true)
  })

  it('面板内 pointerup（触屏）不关闭：命中检测与 click 通道同口径', async () => {
    const el = mount({ open: '', title: 'x' })
    await Promise.resolve()
    const panel = panelOf(el)
    panel.dispatchEvent(
      new PointerEvent('pointerup', {
        bubbles: true,
        composed: true,
        pointerType: 'touch',
      }),
    )
    expect(el.hasAttribute('open')).toBe(true)
  })

  it('close-on-outside="false"：pointerup 通道同样不关闭', async () => {
    const el = mount({ open: '', title: 'x', 'close-on-outside': 'false' })
    await Promise.resolve()
    document.body.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch' }))
    expect(el.hasAttribute('open')).toBe(true)
  })

  describe('嵌套浮层（nested）', () => {
    it('父关闭时嵌套子浮层一并关闭（退场动画结束后双双隐藏）', async () => {
      const { parent, child } = mountNested()
      expect(panelOf(child).getAttribute('aria-hidden')).toBe('false')
      parent.removeAttribute('open')
      await sleep(220)
      expect(panelOf(child).getAttribute('aria-hidden')).toBe('true')
      expect(panelOf(parent).getAttribute('aria-hidden')).toBe('true')
    })

    it('父关闭时嵌套 tooltip 一并关闭', () => {
      const parent = mount({ title: '父' })
      const tip = document.createElement('oas-tooltip')
      tip.setAttribute('open', '')
      parent.appendChild(tip)
      parent.setAttribute('open', '')
      tip.setAttribute('open', '')
      const tipHost = [...document.querySelectorAll<HTMLElement>('[data-oas-tooltip-portal]')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === tip,
      )
      const tipEl = (tipHost?.shadowRoot ?? tip.shadowRoot)!.querySelector('[part="tip"]')!
      expect(tipEl.getAttribute('aria-hidden')).toBe('false')
      parent.removeAttribute('open')
      expect(tipEl.getAttribute('aria-hidden')).toBe('true')
    })

    it('Esc 一次只关闭最内层，逐层关闭', async () => {
      const { parent, child } = mountNested()
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      await sleep(220) // 子层退场动画结束
      expect(panelOf(child).getAttribute('aria-hidden')).toBe('true')
      expect(panelOf(parent).getAttribute('aria-hidden')).toBe('false')
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      await sleep(220) // 父层退场动画结束
      expect(panelOf(parent).getAttribute('aria-hidden')).toBe('true')
    })

    // Esc 层栈语义（对齐 overlay-stack 唯一收口点）：popover 开态压入共享 Esc 层，
    // 与底层模态层（此处以注入的模拟层代表 modal/drawer）逐层退出——
    // 否则 modal 内打开的 popover 收不到 Esc（modal 的层先消费），一次 Esc 关错层。
    it('压栈语义：底层模态层在下、嵌套 popover 在上时 Esc 逐层退出（一次只关一层）', () => {
      let modalClosed = 0
      const releaseModal = pushEscapeLayer({
        name: 'modal-test',
        handle: () => {
          modalClosed++
          return true
        },
      })
      const { parent, child } = mountNested()
      try {
        expect(child.hasAttribute('open'), '前置：子层开').toBe(true)
        expect(parent.hasAttribute('open'), '前置：父层开').toBe(true)

        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
        expect(child.hasAttribute('open'), '第一次 Esc 只关子层').toBe(false)
        expect(parent.hasAttribute('open'), '父层保持打开').toBe(true)
        expect(modalClosed, '底层模态层不被误关').toBe(0)

        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
        expect(parent.hasAttribute('open'), '第二次 Esc 关父层').toBe(false)
        expect(modalClosed, '底层模态层仍不被误关').toBe(0)

        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
        expect(modalClosed, '第三次 Esc 才轮到底层模态层').toBe(1)
      } finally {
        releaseModal()
      }
    })

    it('popover 实际关闭的 Esc 消费事件：preventDefault + stopPropagation（文档级监听不再收到）', () => {
      const el = mount({ open: '', title: 'x' })
      const docSaw: KeyboardEvent[] = []
      const spy = (e: KeyboardEvent): void => {
        docSaw.push(e)
      }
      document.addEventListener('keydown', spy)
      try {
        const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
        document.dispatchEvent(e)
        expect(el.hasAttribute('open'), 'Esc 关闭').toBe(false)
        expect(e.defaultPrevented, '实际关闭时 preventDefault').toBe(true)
        expect(docSaw, 'stopPropagation：后注册的文档级监听不再收到').toEqual([])
      } finally {
        document.removeEventListener('keydown', spy)
      }
    })

    it('oas-before-close 拦截的 Esc：消费但不关闭、不穿透下层（对齐 drawer no-esc-close 先例）', () => {
      let modalClosed = 0
      const releaseModal = pushEscapeLayer({
        name: 'modal-test',
        handle: () => {
          modalClosed++
          return true
        },
      })
      const el = mount({ open: '', title: 'x' })
      el.addEventListener('oas-before-close', (e) => e.preventDefault())
      try {
        const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
        document.dispatchEvent(e)
        expect(el.hasAttribute('open'), '拦截后面板保持打开').toBe(true)
        expect(e.defaultPrevented, 'Esc 已归属本层：消费（不穿透关掉下层模态）').toBe(true)
        expect(modalClosed, '被拦截的 popover 不连带关闭底层模态层').toBe(0)
      } finally {
        releaseModal()
      }
    })

    it('内层已消费的 Esc（defaultPrevented）不关闭 popover；isComposing 同样不关闭', () => {
      const el = mount({ open: '', title: 'x' })

      const consumed = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      consumed.preventDefault()
      document.dispatchEvent(consumed)
      expect(el.hasAttribute('open'), '内层已消费 → popover 不响应').toBe(true)

      const ime = new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true, cancelable: true })
      document.dispatchEvent(ime)
      expect(el.hasAttribute('open'), 'IME 组合态不关闭').toBe(true)
    })

    // M3 回归：断连态写 open（attributeChangedCallback 仍会跑 update）不得压入任何 Esc 层——
    // 共享层（armEscapeLayer 的 isConnected 守卫）与模块栈（registerLayer 的 isConnected 守卫）
    // 都不得收编断连实例，否则 Esc 仍会关闭/消费断连实例。重连由 onReconnect 补注册恢复。
    it('断连态写 open：不压 Esc 层，Esc 不关闭不消费不派发 oas-before-close；重连后 Esc 恢复关闭', () => {
      const el = mount({ title: 'x' })
      el.remove()
      el.setAttribute('open', '')
      expect(
        (el as unknown as { releaseEscapeLayer: (() => void) | null }).releaseEscapeLayer,
        '断连态不压共享层（防幽灵层吞后续 Esc）',
      ).toBeNull()
      const beforeClose: Event[] = []
      el.addEventListener('oas-before-close', (e) => beforeClose.push(e))
      const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      document.dispatchEvent(e)
      expect(el.hasAttribute('open'), '断连实例不被 Esc 关闭').toBe(true)
      expect(beforeClose, '不派发 oas-before-close（不假装关闭）').toEqual([])
      expect(e.defaultPrevented, 'Esc 不被断连实例消费（继续交给外层）').toBe(false)
      // 重连：onReconnect 补注册（共享层 + 模块栈）→ Esc 恢复关闭
      document.body.appendChild(el)
      const e2 = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      document.dispatchEvent(e2)
      expect(el.hasAttribute('open'), '重连后 Esc 恢复关闭').toBe(false)
      expect(e2.defaultPrevented, '重连后实际关闭时 preventDefault').toBe(true)
    })

    it('父层 open 期间子层受控可独立关闭，父不受影响', async () => {
      const { parent, child } = mountNested()
      child.removeAttribute('open')
      await sleep(220)
      expect(panelOf(child).getAttribute('aria-hidden')).toBe('true')
      expect(panelOf(parent).getAttribute('aria-hidden')).toBe('false')
    })

    it('父层内部关闭级联子层：父派发 open-change，子层按宿主写属性口径静默', () => {
      const { parent, child } = mountNested()
      const parentEvents: boolean[] = []
      const childEvents: boolean[] = []
      parent.addEventListener('oas-open-change', (e: Event) => parentEvents.push((e as CustomEvent).detail.open))
      child.addEventListener('oas-open-change', (e: Event) => childEvents.push((e as CustomEvent).detail.open))
      // 内部关闭入口（公开 closeWith）：父层事件照常派发，级联移除子层 open 等同宿主写属性
      expect(parent.closeWith('escape')).toBe(true)
      expect(parentEvents).toEqual([false])
      expect(childEvents, '级联关闭静默（子层视为宿主写属性）').toEqual([])
      expect(child.hasAttribute('open')).toBe(false)
    })

    it('父层关闭级联收起嵌套 oas-citation：open 清除、portal 宿主清零、不误发 oas-open-change', () => {
      const parent = mount({ title: '父', open: '' })
      const cite = document.createElement('oas-citation') as HTMLElement & { open: boolean }
      cite.setAttribute('source', JSON.stringify({ title: 'OAS-UI 工程规范', url: 'https://example.com/spec' }))
      parent.appendChild(cite)
      const changes: boolean[] = []
      cite.addEventListener('oas-open-change', (e) => changes.push((e as CustomEvent).detail.open))
      cite.open = true
      expect(cite.hasAttribute('open'), '前置：citation 已开').toBe(true)
      expect(document.querySelectorAll('.oas-portal-citation').length).toBeGreaterThanOrEqual(1)
      changes.length = 0
      parent.removeAttribute('open')
      expect(cite.hasAttribute('open'), 'popover 关闭边沿清除 citation open').toBe(false)
      expect(document.querySelectorAll('.oas-portal-citation').length, 'citation portal 宿主清零').toBe(0)
      expect(changes, '级联收起静默（不误发 oas-open-change）').toEqual([])
      cite.remove()
    })
  })

  describe('虚拟触发（virtual，同 tooltip）', () => {
    it('virtual 模式按 virtual-x/virtual-y 坐标定位（无锚点元素）', () => {
      const el = mount({
        open: '',
        virtual: '',
        'virtual-x': '100',
        'virtual-y': '80',
        placement: 'right',
      })
      const p = panelOf(el)
      expect(p.getAttribute('aria-hidden')).toBe('false')
      expect(p.getAttribute('data-placement')).toBe('right')
      expect(p.style.left).toMatch(/^\d+(\.\d+)?px$/)
      expect(p.style.top).toMatch(/^\d+(\.\d+)?px$/)
    })

    it('virtual-anchor：按选择器锚定元素定位', () => {
      const dot = document.createElement('div')
      dot.id = 'pop-dot-test'
      document.body.appendChild(dot)
      const el = mount({
        open: '',
        virtual: '',
        'virtual-anchor': '#pop-dot-test',
      })
      const p = panelOf(el)
      expect(p.getAttribute('aria-hidden')).toBe('false')
      expect(p.getAttribute('data-placement')).toMatch(/^(top|bottom|left|right)(-(start|end))?$/)
      expect(p.style.left).toMatch(/^\d+(\.\d+)?px$/)
    })

    it('virtual 坐标精确定位：placement=right → left=x+8、top=y-h/2（不依赖真实布局）', () => {
      const el = mount({
        virtual: '',
        'virtual-x': '160',
        'virtual-y': '90',
        placement: 'right',
      })
      const p = panelOf(el)
      // happy-dom 无布局引擎：stub 面板尺寸，computePosition 用该尺寸计算
      stubPanelRect(p, 200, 60)
      setViewport(1280, 800)
      el.setAttribute('open', '') // 打开瞬间读取 stub 尺寸完成定位
      expect(p.getAttribute('aria-hidden')).toBe('false')
      expect(p.getAttribute('data-placement')).toBe('right')
      expect(p.style.left).toBe('168px') // 160 + gap 8
      expect(p.style.top).toBe('60px') // 90 - 60/2
    })

    it('virtual 坐标更新（宿主移动鼠标）→ 面板重新定位', () => {
      const el = mount({
        virtual: '',
        'virtual-x': '100',
        'virtual-y': '100',
        placement: 'top',
      })
      const p = panelOf(el)
      stubPanelRect(p, 200, 60)
      setViewport(1280, 800)
      el.setAttribute('open', '')
      el.setAttribute('virtual-x', '500')
      el.setAttribute('virtual-y', '300')
      expect(p.style.top).toBe('232px') // 300 - 60 - 8
      expect(p.style.left).toBe('400px') // 500 - 200/2
    })

    it('点位贴视口顶：placement=top 自动翻转到 bottom 且不越界', () => {
      const el = mount({
        virtual: '',
        'virtual-x': '300',
        'virtual-y': '0',
        placement: 'top',
      })
      const p = panelOf(el)
      stubPanelRect(p, 200, 60)
      setViewport(1280, 800)
      el.setAttribute('open', '')
      expect(p.getAttribute('data-placement')).toBe('bottom')
      expect(p.style.top).toBe('8px')
      expect(p.style.left).toBe('200px') // 300 - 200/2
    })

    it('点位贴视口右缘：placement=right 自动翻转到 left 并避让不越界', () => {
      const el = mount({
        virtual: '',
        'virtual-x': '1260',
        'virtual-y': '200',
        placement: 'right',
      })
      const p = panelOf(el)
      stubPanelRect(p, 200, 60)
      setViewport(1280, 800)
      el.setAttribute('open', '')
      expect(p.getAttribute('data-placement')).toBe('left')
      expect(p.style.left).toBe('1052px') // 1260 - 200 - 8
      expect(p.style.top).toBe('170px') // 200 - 30
      expect(parseFloat(p.style.left) + 200).toBeLessThanOrEqual(1280)
    })

    it('virtual 模式点击触发元素不切换显隐（宿主控制）', () => {
      const el = mount({ virtual: '' })
      ;(el.querySelector('button') as HTMLElement).click()
      expect(panelOf(el).getAttribute('aria-hidden')).toBe('true')
    })

    it('virtual 模式外部点击不关闭（宿主控制生命周期）', () => {
      const el = mount({ open: '', virtual: '' })
      document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      expect(panelOf(el).getAttribute('aria-hidden')).toBe('false')
    })

    it('未设置坐标与锚点时打开不定位且不报错', () => {
      const el = mount({ open: '', virtual: '' })
      const p = panelOf(el)
      expect(p.getAttribute('aria-hidden')).toBe('false')
      expect(p.style.left).toBe('')
    })

    it('宿主直接写 open 属性静默吸收（不回派 oas-open-change）', () => {
      const el = mount({ title: 'x' })
      const opened: boolean[] = []
      el.addEventListener('oas-open-change', (e) => opened.push((e as CustomEvent<{ open: boolean }>).detail.open))
      el.setAttribute('open', '')
      expect(opened, '宿主打开不应回声').toEqual([])
      el.removeAttribute('open')
      expect(opened, '宿主关闭不应回声').toEqual([])
    })

    it('oas-open-change 内同步反向写 open 不被外层旧状态覆盖', () => {
      const el = mount()
      const events: boolean[] = []
      el.addEventListener('oas-open-change', (e) => {
        const open = (e as CustomEvent<{ open: boolean }>).detail.open
        events.push(open)
        if (open) el.removeAttribute('open')
      })
      ;(el.querySelector('button') as HTMLElement).click()
      expect(el.hasAttribute('open')).toBe(false)
      expect(events).toEqual([true, false])
      expect(panelOf(el).getAttribute('aria-hidden')).toBe('true')
    })

    it('内部交互（点击触发器/外点/Esc）关闭仍派发 oas-open-change', async () => {
      const clickEl = mount({ title: 'x' })
      const clickDetail: Array<{ open: boolean }> = []
      clickEl.addEventListener('oas-open-change', (e) =>
        clickDetail.push((e as CustomEvent).detail as { open: boolean }),
      )
      ;(clickEl.querySelector('button') as HTMLElement).click()
      expect(clickDetail).toEqual([{ open: true }])
      // 外点关闭
      document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      expect(clickDetail).toEqual([{ open: true }, { open: false }])
      await sleep(220)
      clickEl.remove()

      // Esc 关闭：宿主先静默打开，再由内部 Esc 关闭派发
      const escEl = mount({ open: '', title: 'x' })
      const escDetail: Array<{ open: boolean }> = []
      escEl.addEventListener('oas-open-change', (e) => escDetail.push((e as CustomEvent).detail as { open: boolean }))
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      expect(escDetail).toEqual([{ open: false }])
      await sleep(220)
    })
  })

  describe('焦点管理', () => {
    it('focus-on-open：打开时焦点移入面板内可聚焦内容', () => {
      const el = mount({ title: 'x', 'focus-on-open': '' })
      const inner = document.createElement('button')
      inner.setAttribute('slot', 'content')
      inner.textContent = '面板按钮'
      el.appendChild(inner)
      el.setAttribute('open', '')
      expect(document.activeElement).toBe(inner)
    })

    it('Esc 关闭后焦点还原到触发元素', async () => {
      const el = mount({ open: '', title: 'x' })
      const trigger = el.querySelector('button')!
      trigger.focus()
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      await sleep(220) // 退场动画结束才隐藏，焦点还原立即发生
      expect(panelOf(el).getAttribute('aria-hidden')).toBe('true')
      expect(document.activeElement).toBe(trigger)
    })

    it('嵌套 Esc 关闭子层后焦点还原到子层触发元素', () => {
      const { child } = mountNested()
      const childTrigger = child.querySelector('button')!
      childTrigger.focus()
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      expect(document.activeElement).toBe(childTrigger)
    })
  })

  // —— 箭头（arrow）——

  it('箭头元素存在：part=arrow + data-popper-arrow + aria-hidden，不破坏面板内容', () => {
    const el = mount({ open: '', title: '标题', content: '内容区' })
    const p = panelOf(el)
    const arrow = p.querySelector<HTMLElement>('[data-popper-arrow]')
    expect(arrow!.getAttribute('part')).toBe('arrow')
    expect(arrow!.getAttribute('aria-hidden')).toBe('true')
    expect(p.querySelector('[part="title"]')!.textContent).toBe('标题')
    expect(p.querySelector('[part="content"]')!.textContent).toBe('内容区')
  })

  it('virtual 各 placement：箭头随面板就位在对应边上（尖朝锚点），两条外露边带边框色', () => {
    // computePosition 语义：placement=bottom 面板在锚点下方 → 箭头悬顶边(top:-4px、尖朝上)；
    //   top → 底边(bottom:-4px)；left → 右边(right:-4px)；right → 左边(left:-4px)。
    // 旋转 45° 后 border-top/right/bottom/left 依次对应菱形右上/右下/左下/左上边，
    //   「汇于尖端」的两条外露边需带 1px 边框色与面板描边衔接。
    const cases = {
      bottom: {
        edge: 'top',
        borders: ['border-top-width', 'border-left-width'],
      },
      top: {
        edge: 'bottom',
        borders: ['border-right-width', 'border-bottom-width'],
      },
      left: {
        edge: 'right',
        borders: ['border-top-width', 'border-right-width'],
      },
      right: {
        edge: 'left',
        borders: ['border-left-width', 'border-bottom-width'],
      },
    } as const
    for (const p of ['top', 'bottom', 'left', 'right'] as const) {
      const el = mount({
        open: '',
        virtual: '',
        'virtual-x': '400',
        'virtual-y': '300',
        placement: p,
      })
      const panel = panelOf(el)
      const arrow = panel.querySelector<HTMLElement>('[data-popper-arrow]')!
      expect(panel.getAttribute('data-placement')).toBe(p)
      const cs = window.getComputedStyle(arrow)
      const c = cases[p]
      // happy-dom 对 calc(var()/…) 不求最终数值（真实浏览器得 -6px，e2e 验证）；
      // 锁「token 回退 12px 后半值外探」的表达式形态
      expect(cs.getPropertyValue(c.edge), `placement=${p} 箭头应落在面板${c.edge}边`).toBe('calc(12px / -2)')
      // happy-dom 不解析 var() 颜色的 border 声明（getComputedStyle 返回空串），
      // 边框对改由 shadow <style> 规则文本锁定——回归点：left/right 曾把外露边框对写反。
      // 12 向 placement（bottom-start 等）使 data-placement 带对齐后缀，箭头落边规则用前缀匹配；
      // 边框色走 --pop-border（.panel 上定义的 CSS 变量，颜色变体只覆写该变量）
      const styleText = readShadowStyleText(el.shadowRoot!)
      const block = styleText.split(`.panel[data-placement^='${p}'] .arrow {`)[1]!.split('}')[0]!
      for (const prop of ['top', 'right', 'bottom', 'left']) {
        const expectBorder = (c.borders as readonly string[]).includes(`border-${prop}-width`)
        const hasBorder = block.includes(`border-${prop}: 1px solid var(--pop-border)`)
        expect(hasBorder, `placement=${p} border-${prop} 应${expectBorder ? '' : '不'}出现在箭头规则中`).toBe(
          expectBorder,
        )
      }
    }
  })

  // —— 箭头显隐（arrow，默认 true）——

  it('arrow 默认 true：箭头可见（hidden=false）', () => {
    const el = mount({ open: '', title: 'x' })
    const arrow = panelOf(el).querySelector<HTMLElement>('[data-popper-arrow]')!
    expect(arrow.hidden).toBe(false)
    expect(arrow.hasAttribute('hidden')).toBe(false)
  })

  it('arrow="false"：隐藏箭头（hidden=true），元素与 part 保留', () => {
    const el = mount({ open: '', title: 'x', arrow: 'false' })
    const arrow = panelOf(el).querySelector<HTMLElement>('[data-popper-arrow]')!
    expect(arrow.getAttribute('part')).toBe('arrow')
    expect(arrow.hidden).toBe(true)
  })

  it('arrow 动态切换：arrow="false" ↔ 移除 → hidden 同步', () => {
    const el = mount({ open: '', title: 'x' })
    const arrow = panelOf(el).querySelector<HTMLElement>('[data-popper-arrow]')!
    el.setAttribute('arrow', 'false')
    expect(arrow.hidden).toBe(true)
    el.removeAttribute('arrow')
    expect(arrow.hidden).toBe(false)
  })

  // —— 箭头永远跟随锚点（实测：窄视口 clamp 后默认箭头不指宿主）——

  it('箭头默认跟随锚点：面板被视口边缘 clamp 平移时，箭头仍指向锚点中心（无需 arrow-point-at-center）', () => {
    const el = mount({ open: '', placement: 'bottom' })
    const p = panelOf(el)
    stubPanelRect(p, 240, 60)
    const btn = el.querySelector('button')!
    stubRect(btn, { left: 12, top: 300, width: 64, height: 32 }) // 锚点中心 X = 44
    setViewport(1280, 800)
    el.setAttribute('content', 'x') // 触发重定位（stub 尺寸生效）
    // 面板被 clamp 到视口左缘：left = max(4, 44-120) = 4 → 面板中心 124 ≠ 锚点中心 44
    expect(p.style.left).toBe('4px')
    const arrow = p.querySelector<HTMLElement>('[data-popper-arrow]')!
    // happy-dom 的 stub 矩形不随 style.left 更新：把面板矩形同步为实际落位（left=4）后
    // 触发重定位，验证箭头投影跟随锚点中心：44 - 4 - 6 = 34
    stubRect(p, { left: 4, top: 340, width: 240, height: 60 })
    el.setAttribute('content', 'y')
    // 默认（无 arrow-point-at-center）：clamp 后箭头也跟随锚点中心 → --arrow-x = 34px
    expect(arrow.style.getPropertyValue('--arrow-x')).toBe('34px')
  })

  // —— 视口自动调整（auto-adjust-overflow，默认 true）——

  it('auto-adjust-overflow 默认 true：空间不足自动翻转', () => {
    const el = mount({ open: '', placement: 'bottom' })
    const p = panelOf(el)
    stubPanelRect(p, 240, 60)
    const btn = el.querySelector('button')!
    stubRect(btn, { left: 200, top: 760, width: 64, height: 32 })
    setViewport(1280, 800)
    el.setAttribute('content', 'x')
    expect(p.getAttribute('data-placement')).toBe('top')
  })

  it('auto-adjust-overflow="false"：空间不足不翻转，保持声明 placement', () => {
    const el = mount({
      open: '',
      placement: 'bottom',
      'auto-adjust-overflow': 'false',
    })
    const p = panelOf(el)
    stubPanelRect(p, 240, 60)
    const btn = el.querySelector('button')!
    stubRect(btn, { left: 200, top: 760, width: 64, height: 32 })
    setViewport(1280, 800)
    el.setAttribute('content', 'x')
    expect(p.getAttribute('data-placement')).toBe('bottom')
    expect(p.style.top).toBe('800px') // 792 + 8，不避让视口底缘
  })
})

/** 真实计时器等待（防抖延时 / 退场动画 / auto-close） */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** 中段坐标四向均不翻转的基准：锚点 {400,300,80,32}，面板 {350,332,200,100}，视口 1280x800 */
function mountOpen(attrs: Record<string, string>): OASPopover {
  const el = mount(attrs)
  stubRect(el.querySelector('button')!, {
    left: 400,
    top: 300,
    width: 80,
    height: 32,
  })
  stubPanelRect(panelOf(el), 200, 100)
  setViewport(1280, 800)
  el.setAttribute('open', '')
  return el
}

describe('OASPopover 触发方式（trigger）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => unmountAll())

  it('trigger / hover-delay / hover-hide-delay / open-delay / close-delay 列入 observedAttributes', () => {
    expect(OASPopover.observedAttributes).toEqual(
      expect.arrayContaining(['trigger', 'hover-delay', 'hover-hide-delay', 'open-delay', 'close-delay']),
    )
  })

  it('trigger="hover"：悬停开、移出关（hover-delay=0 立即）', async () => {
    const el = mount({
      trigger: 'hover',
      'hover-delay': '0',
      'hover-hide-delay': '0',
    })
    el.dispatchEvent(new MouseEvent('mouseenter'))
    await sleep(20)
    expect(el.hasAttribute('open')).toBe(true)
    el.dispatchEvent(new MouseEvent('mouseleave'))
    await sleep(20)
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('hover 悬停到浮层面板不关闭（悬停区域 = 宿主 + 面板）', async () => {
    const el = mount({
      trigger: 'hover',
      'hover-delay': '0',
      'hover-hide-delay': '0',
    })
    el.dispatchEvent(new MouseEvent('mouseenter'))
    await sleep(20)
    el.dispatchEvent(new MouseEvent('mouseleave', { relatedTarget: panelOf(el) }))
    await sleep(30)
    expect(el.hasAttribute('open')).toBe(true)
  })

  it('hover-delay / hover-hide-delay：开合防抖延时生效', async () => {
    const el = mount({
      trigger: 'hover',
      'hover-delay': '60',
      'hover-hide-delay': '60',
    })
    el.dispatchEvent(new MouseEvent('mouseenter'))
    expect(el.hasAttribute('open')).toBe(false) // 开延时未到不开
    await sleep(90)
    expect(el.hasAttribute('open')).toBe(true)
    el.dispatchEvent(new MouseEvent('mouseleave'))
    expect(el.hasAttribute('open')).toBe(true) // 关延时未到仍开
    await sleep(90)
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('trigger="focus"：聚焦开、失焦（焦点移出宿主/面板）关', () => {
    const el = mount({ trigger: 'focus' })
    el.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    expect(el.hasAttribute('open')).toBe(true)
    el.dispatchEvent(
      new FocusEvent('focusout', {
        bubbles: true,
        relatedTarget: document.body,
      }),
    )
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('trigger 多选 "click hover"：click 切换与 hover 开合共存', async () => {
    const el = mount({
      trigger: 'click hover',
      'hover-delay': '0',
      'hover-hide-delay': '0',
    })
    ;(el.querySelector('button') as HTMLElement).click()
    expect(el.hasAttribute('open')).toBe(true)
    el.dispatchEvent(new MouseEvent('mouseleave'))
    await sleep(20)
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('trigger="hover"（无 click）：点击不切换', () => {
    const el = mount({ trigger: 'hover' })
    ;(el.querySelector('button') as HTMLElement).click()
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('trigger="manual"：click/hover/focus 均不改变状态（宿主 open 控制）', async () => {
    const el = mount({ trigger: 'manual', 'hover-delay': '0' })
    ;(el.querySelector('button') as HTMLElement).click()
    expect(el.hasAttribute('open')).toBe(false)
    el.dispatchEvent(new MouseEvent('mouseenter'))
    await sleep(20)
    expect(el.hasAttribute('open')).toBe(false)
    el.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    expect(el.hasAttribute('open')).toBe(false)
    el.setAttribute('open', '')
    expect(panelOf(el).getAttribute('aria-hidden')).toBe('false')
  })

  it('trigger 含 contextmenu：右键打开', () => {
    const el = mount({ trigger: 'click contextmenu' })
    const btn = el.querySelector('button') as HTMLElement
    btn.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))
    expect(el.hasAttribute('open')).toBe(true)
  })

  it('disabled：click / hover / focus 触发均不响应', async () => {
    const el = mount({
      disabled: '',
      trigger: 'click hover focus',
      'hover-delay': '0',
      'hover-hide-delay': '0',
    })
    ;(el.querySelector('button') as HTMLElement).click()
    expect(el.hasAttribute('open')).toBe(false)
    el.dispatchEvent(new MouseEvent('mouseenter'))
    await sleep(20)
    expect(el.hasAttribute('open')).toBe(false)
    el.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('disabled：宿主 aria-disabled 同步 + 视觉降饱和规则', () => {
    const el = mount({ disabled: '' })
    expect(el.getAttribute('aria-disabled')).toBe('true')
    const styleText = readShadowStyleText(el.shadowRoot!)
    expect(styleText).toMatch(/:host\(\[disabled\]\)\s*\{[^}]*opacity:\s*0\.6/)
  })

  it('open-delay / close-delay：点击打开延迟、关闭延迟', async () => {
    const el = mount({ 'open-delay': '60', 'close-delay': '60' })
    const btn = el.querySelector('button') as HTMLElement
    btn.click()
    expect(el.hasAttribute('open')).toBe(false) // open-delay 未到
    await sleep(90)
    expect(el.hasAttribute('open')).toBe(true)
    btn.click()
    expect(el.hasAttribute('open')).toBe(true) // close-delay 未到
    await sleep(90)
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('trigger-keys：指定按键在触发元素聚焦时切换开合', () => {
    const el = mount({ 'trigger-keys': 'Enter' })
    const btn = el.querySelector('button') as HTMLElement
    btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(el.hasAttribute('open')).toBe(true)
    btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('trigger-keys 未指定的按键不响应', () => {
    const el = mount({ 'trigger-keys': 'Enter' })
    const btn = el.querySelector('button') as HTMLElement
    btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }))
    expect(el.hasAttribute('open')).toBe(false)
  })
})

describe('OASPopover 12 向 placement', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => unmountAll())

  it('-start/-end 交叉轴对齐：bottom-start 左对齐（最常见形态）、bottom-end 右对齐', () => {
    const start = mountOpen({ placement: 'bottom-start' })
    expect(panelOf(start).getAttribute('data-placement')).toBe('bottom-start')
    expect(panelOf(start).style.top).toBe('340px') // 332 + 8
    expect(panelOf(start).style.left).toBe('400px') // 面板左缘 = 锚点左缘
    const end = mountOpen({ placement: 'bottom-end' })
    expect(panelOf(end).getAttribute('data-placement')).toBe('bottom-end')
    expect(panelOf(end).style.left).toBe('280px') // 锚点右缘 480 - 面板宽 200
  })

  it('right-start：面板上缘对齐锚点上缘；top-end：下缘对齐', () => {
    const rs = mountOpen({ placement: 'right-start' })
    expect(panelOf(rs).getAttribute('data-placement')).toBe('right-start')
    expect(panelOf(rs).style.left).toBe('488px') // 480 + 8
    expect(panelOf(rs).style.top).toBe('300px') // 面板上缘 = 锚点上缘
    const te = mountOpen({ placement: 'top-end' })
    expect(panelOf(te).getAttribute('data-placement')).toBe('top-end')
    expect(panelOf(te).style.top).toBe('192px') // 300 - 100 - 8
    expect(panelOf(te).style.left).toBe('280px')
  })

  it('翻转保留对齐后缀：bottom-start 空间不足 → top-start（不回落为无对齐 top）', () => {
    const el = mount({ placement: 'bottom-start' })
    stubRect(el.querySelector('button')!, {
      left: 400,
      top: 700,
      width: 80,
      height: 32,
    })
    stubPanelRect(panelOf(el), 200, 100)
    setViewport(1280, 800)
    el.setAttribute('open', '')
    expect(panelOf(el).getAttribute('data-placement')).toBe('top-start')
    expect(panelOf(el).style.top).toBe('592px') // 700 - 100 - 8
    expect(panelOf(el).style.left).toBe('400px') // 对齐后缀在翻转后仍保留
  })

  it('对齐后再视口夹取：bottom-start 靠视口右缘不越界', () => {
    const el = mount({ placement: 'bottom-start' })
    stubRect(el.querySelector('button')!, {
      left: 1200,
      top: 300,
      width: 80,
      height: 32,
    })
    stubPanelRect(panelOf(el), 200, 100)
    setViewport(1280, 800)
    el.setAttribute('open', '')
    expect(panelOf(el).style.left).toBe('1076px') // 1280 - 200 - 4
  })

  it('auto-adjust-overflow=false：bottom-start 严格保持不翻转不避让', () => {
    const el = mount({
      placement: 'bottom-start',
      'auto-adjust-overflow': 'false',
    })
    stubRect(el.querySelector('button')!, {
      left: 400,
      top: 700,
      width: 80,
      height: 32,
    })
    stubPanelRect(panelOf(el), 200, 100)
    setViewport(1280, 800)
    el.setAttribute('open', '')
    expect(panelOf(el).getAttribute('data-placement')).toBe('bottom-start')
    expect(panelOf(el).style.top).toBe('740px') // 732 + 8
  })

  it('非法 placement 回落 top', () => {
    const el = mount({ placement: 'diagonal' })
    stubRect(el.querySelector('button')!, {
      left: 400,
      top: 300,
      width: 80,
      height: 32,
    })
    stubPanelRect(panelOf(el), 200, 100)
    setViewport(1280, 800)
    el.setAttribute('open', '')
    expect(panelOf(el).getAttribute('data-placement')).toBe('top')
  })
})

describe('OASPopover 12 向箭头对准锚点（-start/-end 贴向对齐端部并指向锚点）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => unmountAll())

  /** mountOpen 打开（面板 200x100、锚点 {400,300,80,32}、视口 1280x800）后，
   *  把面板 stub rect 同步为实际落位再触发一次重定位——positionArrow 读面板
   *  getBoundingClientRect 计算箭头局部坐标（真实浏览器由强制布局保证同步） */
  function openWithSyncedRect(placement: string, extra: Record<string, string> = {}): OASPopover {
    const el = mountOpen({ placement, ...extra })
    const p = panelOf(el)
    stubRect(p, {
      left: parseFloat(p.style.left),
      top: parseFloat(p.style.top),
      width: 200,
      height: 100,
    })
    el.setAttribute('content', 'sync') // 触发重定位（箭头用同步后的面板 rect 计算）
    return el
  }

  it('-start/-end 8 向：箭头内联偏移指向锚点中心投影（对准宿主，不再恒居中）', () => {
    // mountOpen 基准：锚点 {400,300,80,32}（中心 440,316）；面板 200x100：
    //   bottom/top-start 面板 left=400、-end 面板 left=280；
    //   left/right-start 面板 top=300、-end 面板 top=232
    const cases: Record<string, { prop: string; value: string }> = {
      'bottom-start': { prop: '--arrow-x', value: '34px' }, // 440-400-6
      'bottom-end': { prop: '--arrow-x', value: '154px' }, // 440-280-6
      'top-start': { prop: '--arrow-x', value: '34px' },
      'top-end': { prop: '--arrow-x', value: '154px' },
      'left-start': { prop: '--arrow-y', value: '10px' }, // 316-300-6
      'left-end': { prop: '--arrow-y', value: '78px' }, // 316-232-6
      'right-start': { prop: '--arrow-y', value: '10px' },
      'right-end': { prop: '--arrow-y', value: '78px' },
    }
    for (const [placement, { prop, value }] of Object.entries(cases)) {
      const el = openWithSyncedRect(placement)
      const arrow = panelOf(el).querySelector<HTMLElement>('[data-popper-arrow]')!
      expect(arrow.style.getPropertyValue(prop), `${placement} 箭头应指向锚点中心投影（${prop}=${value}）`).toBe(value)
    }
  })

  it('center（无后缀）placement：箭头跟随锚点中心（未 clamp 时计算值与 CSS 中心一致）', () => {
    // 新契约：箭头永远跟随锚点，clamp 平移后不漂移；
    // 未 clamp 时 bottom：锚点中心 440、面板 left=340（居中未避让）→ 440-340-6=94 = calc(50%-6px)
    const el = openWithSyncedRect('bottom')
    const arrow = panelOf(el).querySelector<HTMLElement>('[data-popper-arrow]')!
    expect(arrow.style.getPropertyValue('--arrow-x')).toBe('94px')
    expect(arrow.style.getPropertyValue('--arrow-y')).toBe('')
  })

  it('锚点中心投影越出面板边时箭头夹取（clamp 到面板内不越界）', () => {
    const el = mount({ placement: 'bottom-start' })
    stubRect(el.querySelector('button')!, {
      left: 400,
      top: 300,
      width: 400,
      height: 32,
    }) // 锚点比面板宽
    stubPanelRect(panelOf(el), 200, 100)
    setViewport(1280, 800)
    el.setAttribute('open', '')
    const p = panelOf(el)
    stubRect(p, {
      left: parseFloat(p.style.left),
      top: parseFloat(p.style.top),
      width: 200,
      height: 100,
    })
    el.setAttribute('content', 'sync')
    // 面板 [400,600]、锚点中心 X=600 → 裸算 194 超过 200-8-12=180 → 夹取 180
    const arrow = p.querySelector<HTMLElement>('[data-popper-arrow]')!
    expect(arrow.style.getPropertyValue('--arrow-x')).toBe('180px')
  })

  it('virtual 坐标点：箭头指向虚拟锚点坐标（P6 定夺：箭头对准点本身）', () => {
    const el = mount({
      virtual: '',
      'virtual-x': '160',
      'virtual-y': '90',
      placement: 'right',
    })
    const p = panelOf(el)
    stubPanelRect(p, 200, 60)
    setViewport(1280, 800)
    el.setAttribute('open', '')
    stubRect(p, {
      left: parseFloat(p.style.left),
      top: parseFloat(p.style.top),
      width: 200,
      height: 60,
    })
    el.setAttribute('content', 'sync')
    // 面板 top = 90-30 = 60；箭头 y = 90 - 60 - 6 = 24px
    const arrow = p.querySelector<HTMLElement>('[data-popper-arrow]')!
    expect(arrow.style.getPropertyValue('--arrow-y')).toBe('24px')
  })

  it('virtual 点近视口缘翻转后：箭头仍指向虚拟点（避让偏移不失准）', () => {
    const el = mount({
      virtual: '',
      'virtual-x': '1200',
      'virtual-y': '200',
      placement: 'right',
    })
    const p = panelOf(el)
    stubPanelRect(p, 200, 60)
    setViewport(1280, 800)
    el.setAttribute('open', '')
    expect(p.getAttribute('data-placement')).toBe('left') // 翻转
    stubRect(p, {
      left: parseFloat(p.style.left),
      top: parseFloat(p.style.top),
      width: 200,
      height: 60,
    })
    el.setAttribute('content', 'sync')
    // 翻转 left：面板 left = 1200-200-8 = 992、箭头 x = 1200 - 992 - 4 = 204 > 184 → 夹 184？
    // 等等——翻转后箭头悬面板右边（right 系基向 left → ^='left' 悬 right 边），--arrow-y 才是交叉轴：
    // left 基向是垂直交叉轴 → 箭头 y = 200 - 170 - 6 = 24px
    const arrow = p.querySelector<HTMLElement>('[data-popper-arrow]')!
    expect(arrow.style.getPropertyValue('--arrow-y')).toBe('24px')
  })
})

describe('OASPopover 宽度（width）与偏移（offset 双轴）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => unmountAll())

  it('width 数字：面板宽度设为 px', () => {
    const el = mount({ open: '', width: '300' })
    expect(panelOf(el).style.width).toBe('300px')
  })

  it('width="trigger"：面板与触发元素同宽', () => {
    const el = mount({ open: '', width: 'trigger' })
    const btn = el.querySelector('button') as HTMLElement
    stubRect(btn, { left: 100, top: 200, width: 180, height: 32 })
    el.setAttribute('content', 'x') // 触发重定位应用宽度
    expect(panelOf(el).style.width).toBe('180px')
  })

  it('width CSS 值（如 50%）原样应用', () => {
    const el = mount({ open: '', width: '50%' })
    expect(panelOf(el).style.width).toBe('50%')
  })

  // ---- 能力缺口 ：same-width（面板宽度=触发器宽度） ----

  it('same-width 进入 observedAttributes', () => {
    expect(OASPopover.observedAttributes).toContain('same-width')
  })

  it('same-width：面板宽度=触发器宽度，并归零内联 min-width 保证严格等宽', () => {
    const el = mount({ open: '', 'same-width': '' })
    const btn = el.querySelector('button') as HTMLElement
    stubRect(btn, { left: 100, top: 200, width: 180, height: 32 })
    el.setAttribute('content', 'x') // 触发重定位应用宽度
    const panel = panelOf(el)
    expect(panel.style.width).toBe('180px')
    expect(panel.style.minWidth).toBe('0px')
  })

  it('显式 width 属性优先于 same-width（width="300" 时面板 300px）', () => {
    const el = mount({ open: '', 'same-width': '', width: '300' })
    const btn = el.querySelector('button') as HTMLElement
    stubRect(btn, { left: 100, top: 200, width: 180, height: 32 })
    el.setAttribute('content', 'x')
    const panel = panelOf(el)
    expect(panel.style.width).toBe('300px')
    expect(panel.style.minWidth).toBe('')
  })

  it('移除 same-width 后内联宽度与 min-width 兜底恢复（min-width 归还 CSS）', () => {
    const el = mount({ open: '', 'same-width': '' })
    const btn = el.querySelector('button') as HTMLElement
    stubRect(btn, { left: 100, top: 200, width: 180, height: 32 })
    el.setAttribute('content', 'x')
    expect(panelOf(el).style.width).toBe('180px')
    el.removeAttribute('same-width')
    el.setAttribute('content', 'y') // 触发重同步
    const panel = panelOf(el)
    expect(panel.style.width).toBe('')
    expect(panel.style.minWidth).toBe('')
  })

  it('same-width + 锚点宽度为 0（虚拟点位/无布局）：不写宽度，保留 min-width 兜底', () => {
    const el = mount({ open: '', 'same-width': '', virtual: '' })
    el.setAttribute('content', 'x')
    const panel = panelOf(el)
    expect(panel.style.width).toBe('')
    expect(panel.style.minWidth).toBe('')
  })

  it('offset="16"：主轴间距 16（默认 8）', () => {
    const el = mount({
      placement: 'bottom',
      'auto-adjust-overflow': 'false',
      offset: '16',
    })
    stubRect(el.querySelector('button')!, {
      left: 400,
      top: 300,
      width: 80,
      height: 32,
    })
    stubPanelRect(panelOf(el), 200, 100)
    setViewport(1280, 800)
    el.setAttribute('open', '')
    expect(panelOf(el).style.top).toBe('348px') // 332 + 16
  })

  it('offset="12, 20"：主轴 12 + 交叉轴 skid 20（bottom → 面板右移 20）', () => {
    const el = mount({
      placement: 'bottom',
      'auto-adjust-overflow': 'false',
      offset: '12, 20',
    })
    stubRect(el.querySelector('button')!, {
      left: 400,
      top: 300,
      width: 80,
      height: 32,
    })
    stubPanelRect(panelOf(el), 200, 100)
    setViewport(1280, 800)
    el.setAttribute('open', '')
    expect(panelOf(el).style.top).toBe('344px') // 332 + 12
    expect(panelOf(el).style.left).toBe('360px') // 340 + 20
  })

  it('offset="12, 20"：right placement 交叉轴 skid 向下', () => {
    const el = mount({
      placement: 'right',
      'auto-adjust-overflow': 'false',
      offset: '12, 20',
    })
    stubRect(el.querySelector('button')!, {
      left: 400,
      top: 300,
      width: 80,
      height: 32,
    })
    stubPanelRect(panelOf(el), 200, 100)
    setViewport(1280, 800)
    el.setAttribute('open', '')
    expect(panelOf(el).style.left).toBe('492px') // 480 + 12
    expect(panelOf(el).style.top).toBe('286px') // 316 - 50 + 20
  })
})

describe('OASPopover 开合动画', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => unmountAll())

  it('入场/退场 keyframes + oas-closing 类 + transform-origin 变量 + 减少动效保护', () => {
    const styleText = readShadowStyleText(mount().shadowRoot!)
    expect(styleText).toContain('@keyframes oas-pop-in')
    expect(styleText).toContain('@keyframes oas-pop-out')
    expect(styleText).toContain('.panel.oas-closing .panel-inner')
    expect(styleText).toMatch(/transform-origin:\s*var\(--oas-origin-x/)
    expect(styleText).toMatch(/@media \(prefers-reduced-motion: reduce\)/)
  })

  it('transform-origin 感知方向：bottom-start → 顶左（top left）、right-end → 左底', () => {
    const start = mountOpen({ placement: 'bottom-start' })
    const panel = panelOf(start)
    expect(panel.style.getPropertyValue('--oas-origin-x')).toBe('left')
    expect(panel.style.getPropertyValue('--oas-origin-y')).toBe('top')
    const re = mountOpen({ placement: 'right-end' })
    const rePanel = panelOf(re)
    expect(rePanel.style.getPropertyValue('--oas-origin-x')).toBe('left')
    expect(rePanel.style.getPropertyValue('--oas-origin-y')).toBe('bottom')
  })

  it('关闭时 aria-hidden 立即落地 + oas-closing 播完退场动画（语义状态不滞后于动画）', async () => {
    const el = mount()
    const p = panelOf(el)
    ;(el.querySelector('button') as HTMLElement).click()
    expect(p.getAttribute('aria-hidden')).toBe('false')
    ;(el.querySelector('button') as HTMLElement).click()
    // 语义状态立即落地（Esc 栈/外部观察者同步可见）；oas-closing 类让面板保持显示播完退场动画
    expect(p.getAttribute('aria-hidden')).toBe('true')
    expect(p.classList.contains('oas-closing')).toBe(true) // 动画期间仍在屏（CSS: [aria-hidden=true].oas-closing 保持显示）
    await sleep(220)
    expect(p.getAttribute('aria-hidden')).toBe('true')
    expect(p.classList.contains('oas-closing')).toBe(false)
  })

  it('退场期间重开：取消隐藏、不残留 oas-closing 类', async () => {
    const el = mount()
    const p = panelOf(el)
    ;(el.querySelector('button') as HTMLElement).click()
    ;(el.querySelector('button') as HTMLElement).click() // 开始退场
    expect(p.classList.contains('oas-closing')).toBe(true)
    ;(el.querySelector('button') as HTMLElement).click() // 重开
    expect(p.classList.contains('oas-closing')).toBe(false)
    expect(p.getAttribute('aria-hidden')).toBe('false')
    await sleep(220) // 旧退场定时器到点不应误关已重开的面板
    expect(p.getAttribute('aria-hidden')).toBe('false')
    expect(el.hasAttribute('open')).toBe(true)
  })
})

describe('OASPopover 初始焦点（initial-focus）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => unmountAll())

  it('initial-focus：打开时焦点移入指定选择器元素（优先于 focus-on-open）', () => {
    const el = mount({
      'focus-on-open': '',
      'initial-focus': '#pop-focus-target',
    })
    const target = document.createElement('button')
    target.id = 'pop-focus-target'
    target.setAttribute('slot', 'content')
    el.appendChild(target)
    el.setAttribute('open', '')
    expect(document.activeElement).toBe(target)
  })

  it('initial-focus 解析不到时回落 focus-on-open 首个可聚焦', () => {
    const el = mount({
      'focus-on-open': '',
      'initial-focus': '#pop-nonexistent',
    })
    const inner = document.createElement('button')
    inner.setAttribute('slot', 'content')
    el.appendChild(inner)
    el.setAttribute('open', '')
    expect(document.activeElement).toBe(inner)
  })

  it('initial-focus 存在但 focus-on-open 未开：仍按 initial-focus 聚焦', () => {
    const el = mount({ 'initial-focus': '#pop-focus-only' })
    const target = document.createElement('button')
    target.id = 'pop-focus-only'
    target.setAttribute('slot', 'content')
    el.appendChild(target)
    el.setAttribute('open', '')
    expect(document.activeElement).toBe(target)
  })
})

describe('OASPopover portal（append-to）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => unmountAll())

  /** body 上的 portal host（每实例一个，data-oas-popover-portal 标记） */
  function portalHostOf(): HTMLElement | null {
    return document.querySelector<HTMLElement>('[data-oas-popover-portal]')
  }

  /** 面板可能被 portal 出 shadow（append-to），需在原 shadow 与 portal host shadow 两处查 */
  function panelAnywhere(el: OASPopover): HTMLElement {
    return (el.shadowRoot!.querySelector('[part="panel"]') ??
      portalHostOf()?.shadowRoot?.querySelector('[part="panel"]') ??
      document.body.querySelector('[part="panel"]')) as HTMLElement
  }

  it('append-to="body"：面板移入 body 的 portal host（独立 shadow + STYLE 注入保真），关闭移回 shadow、host 无孤儿', () => {
    // 曾缺陷（P2）：裸 appendChild 到 body——面板脱离 shadow 树后 scoped CSS 全部失效
    // （position:fixed / 背景 / 边框 / 圆角丢失），以 static 掉到文档流末尾且随滚动乱飘
    const el = mount({ open: '', 'append-to': 'body' })
    const p = panelAnywhere(el)
    const host = portalHostOf()
    expect(document.body.contains(host!)).toBe(true)
    expect(host!.shadowRoot!.contains(p)).toBe(true)
    expect(el.shadowRoot!.contains(p)).toBe(false)
    // 样式作用域保真：portal shadow 内注入同一份 STYLE
    expect(readShadowStyleText(host!.shadowRoot!)).toContain('.panel')
    // 关闭：面板移回原 shadow，host 从 body 移除（无孤儿产物）
    el.removeAttribute('open')
    expect(el.shadowRoot!.contains(p)).toBe(true)
    expect(portalHostOf()).toBeNull()
  })

  it('append-to 选择器：portal host 挂到指定容器', () => {
    const port = document.createElement('div')
    port.id = 'pop-port'
    document.body.appendChild(port)
    const el = mount({ open: '', 'append-to': '#pop-port' })
    const host = port.querySelector<HTMLElement>('[data-oas-popover-portal]')
    expect(host!.shadowRoot!.contains(panelAnywhere(el))).toBe(true)
  })

  it('append-to：slot 内容桥接——slotted 节点随面板移入 portal host light DOM（跨 host 分配不断供），关闭移回宿主', () => {
    const el = mount({ open: '', 'append-to': 'body' })
    const inner = document.createElement('button')
    inner.setAttribute('slot', 'content')
    inner.textContent = '面板按钮'
    el.appendChild(inner)
    el.setAttribute('content', 'x') // 触发 update（后加的 slot 节点也要桥接）
    const host = portalHostOf()!
    expect(host.contains(inner)).toBe(true)
    // slot 分配生效：面板内 slot 的 assignedNodes 含桥接节点
    const slot = panelAnywhere(el).querySelector('slot[name="content"]') as HTMLSlotElement
    expect(slot.assignedNodes()).toContain(inner)
    el.removeAttribute('open')
    expect(el.contains(inner)).toBe(true)
  })

  it('append-to：portal 后点击面板内部不触发外部点击关闭', () => {
    const el = mount({ open: '', 'append-to': 'body' })
    const p = panelAnywhere(el)
    p.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(el.hasAttribute('open')).toBe(true)
  })

  it('append-to：断开连接时面板与 slot 节点移回、portal host 不残留于 body（孤儿防御）', () => {
    const el = mount({ open: '', 'append-to': 'body' })
    const inner = document.createElement('button')
    inner.setAttribute('slot', 'content')
    el.appendChild(inner)
    el.setAttribute('content', 'x')
    const p = panelAnywhere(el)
    el.remove()
    expect(document.body.contains(p)).toBe(false)
    expect(portalHostOf()).toBeNull()
    expect(el.contains(inner)).toBe(true)
    expect(el.shadowRoot!.contains(p)).toBe(true)
  })

  it('append-to + modal：portal host z 序高于遮罩层（面板抬到遮罩之上）', () => {
    const el = mount({ open: '', 'append-to': 'body', modal: '' })
    const host = portalHostOf()!
    expect(host.style.zIndex).toContain('--oas-z-overlay')
    const plain = mount({ open: '', 'append-to': 'body' })
    const hosts = document.querySelectorAll('[data-oas-popover-portal]')
    const plainHost = hosts[hosts.length - 1] as HTMLElement
    expect(plainHost.style.zIndex).toContain('--oas-z-dropdown')
    expect(plain.hasAttribute('open')).toBe(true)
  })

  it('断连微任务复活防御：断连后 update（slotchange/属性通道等价窗口）不得重挂外点/滚动锁/滚动跟随/portal 宿主', async () => {
    // 根因：打开态带命名插槽 + modal/trap-focus 的 popover remove() 后，destroyPortal 还原
    // 插槽在微任务里触发 slotchange → update()，断连态 open 分支会把 document keydown、
    // modal 滚动锁、window scroll 监听、外点监听全部重新挂回（整页滚动被锁、按键被吞）。
    // happy-dom 不保证派发 slotchange，用属性通道触发同一 update 入口（attributeChangedCallback
    // 断连后照跑），等价复现复活窗口。
    const el = mount({
      open: '',
      'append-to': 'body',
      modal: '',
      'trap-focus': '',
      'close-on-scroll': '',
      title: 'x',
    })
    const inner = document.createElement('button')
    inner.setAttribute('slot', 'content')
    el.appendChild(inner)
    el.setAttribute('content', 'x') // 桥接 slot 节点（与真实 fixture 同形态：命名插槽在桥）
    stubPanelRect(panelAnywhere(el), 200, 60)
    stubRect(el.querySelector('button')!, { left: 400, top: 300, width: 80, height: 32 })
    setViewport(1280, 800)
    // 前置：打开态全局副作用齐备
    const wheelOpen = new WheelEvent('wheel', { cancelable: true })
    window.dispatchEvent(wheelOpen)
    expect(wheelOpen.defaultPrevented, '前置：modal 滚动锁在位').toBe(true)
    expect(portalHostOf(), '前置：portal 宿主已挂').toBeInstanceOf(HTMLElement)

    el.remove()
    // 断连兜底：全局副作用即时释放
    const wheelAfterRemove = new WheelEvent('wheel', { cancelable: true })
    window.dispatchEvent(wheelAfterRemove)
    expect(wheelAfterRemove.defaultPrevented, '断连即释放滚动锁').toBe(false)

    // 复活窗口：断连后 update 跑一遍 open 分支
    el.setAttribute('title', '断连后改标题')

    // —— 断连态 update 不得复活任何全局副作用 ——
    const wheelRes = new WheelEvent('wheel', { cancelable: true })
    window.dispatchEvent(wheelRes)
    expect(wheelRes.defaultPrevented, 'modal 滚动锁不得复活').toBe(false)
    const keyRes = new KeyboardEvent('keydown', { key: ' ', cancelable: true })
    window.dispatchEvent(keyRes)
    expect(keyRes.defaultPrevented, '滚动方向键拦截不得复活').toBe(false)
    setScrollY(300)
    window.dispatchEvent(new Event('scroll'))
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))
    expect(el.hasAttribute('open'), '滚动跟随不得复活（close-on-scroll 不得在断连态关闭实例）').toBe(true)
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(el.hasAttribute('open'), '外点监听不得复活（断连实例不得被外点关闭）').toBe(true)
    expect(portalHostOf(), '断连态不得重挂 portal 宿主').toBeNull()
    expect(document.body.style.overflow, 'body 滚动锁零残留').toBe('')

    // 重连：connectedCallback → update 幂等补挂，交互全部恢复
    document.body.appendChild(el)
    const wheelRe = new WheelEvent('wheel', { cancelable: true })
    window.dispatchEvent(wheelRe)
    expect(wheelRe.defaultPrevented, '重连后滚动锁恢复').toBe(true)
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(el.hasAttribute('open'), '重连后外点关闭恢复').toBe(false)
    expect(portalHostOf()).toBeNull()
  })

  it('含命名 slot 的 popover：portal 挂载中同步重入不双挂，关闭后宿主数恒 0、重开正常', () => {
    // 曾缺陷：mountOverlayPortal 内 bridgeSlots 同步搬移命名 slot 节点触发 slotchange →
    // update → syncPortal(true) 重入，此刻 portalSession 尚未赋值仍为 null → 二次挂载覆盖
    // 句柄，首个会话泄漏——关闭后 body 残留孤儿 portal 宿主（面板还被困在残留宿主内）
    const el = new OASPopover()
    el.setAttribute('append-to', 'body')
    el.innerHTML = '<button>触发</button><span slot="title">标题</span><div slot="content">内容</div>'
    document.body.appendChild(el)
    mounted.push(el)
    const hosts = () => document.querySelectorAll('[data-oas-popover-portal]')
    // 在挂载进行中（portalSession 赋值前）同步触发 update → syncPortal 重入（slotchange 等价路径）
    beforePortalMount.fn = () => el.setAttribute('content', '重入')
    el.setAttribute('open', '')
    expect(hosts().length, '重入不得产生第二个 portal 宿主').toBe(1)
    el.removeAttribute('open')
    expect(hosts().length, '关闭后 portal 宿主数恒为 0（无双挂孤儿）').toBe(0)
    expect(el.shadowRoot!.contains(panelAnywhere(el)), '面板移回组件 shadow').toBe(true)
    expect(el.querySelector('[slot="title"]'), '桥接 slot 节点移回宿主').toBe(el.querySelector('[slot="title"]'))
    // 重开正常挂载、正常回收
    el.setAttribute('open', '')
    expect(hosts().length, '重开正常挂载（单宿主）').toBe(1)
    el.removeAttribute('open')
    expect(hosts().length, '重开后关闭仍无孤儿').toBe(0)
  })

  it('portal 挂载中同步重入 removeAttribute(open)：重入的关闭请求不丢弃（无孤儿宿主、wasOpen 配平、重开 Esc 正常）', () => {
    const el = new OASPopover()
    el.setAttribute('append-to', 'body')
    el.innerHTML = '<button>触发</button><div slot="content">内容</div>'
    document.body.appendChild(el)
    mounted.push(el)
    const hosts = () => document.querySelectorAll('[data-oas-popover-portal]')
    // 挂载进行中（portalSession 赋值前）同步移除 open：重入 update 的关闭请求曾被守卫直接
    // 丢弃——最终 hasOpen=false 但 wasOpen 滞留 true、portalSession 残留孤儿宿主，且重开
    // 时 wasOpen===true 跳过压层分支 → Esc 永久失效
    beforePortalMount.fn = () => el.removeAttribute('open')
    el.setAttribute('open', '')
    expect(hosts().length, '重入的关闭请求已重放：无孤儿 portal 宿主').toBe(0)
    expect(el.shadowRoot!.contains(panelAnywhere(el)), '面板移回组件 shadow').toBe(true)
    expect(
      (el as unknown as { wasOpen: boolean }).wasOpen,
      'wasOpen 按最终 open 属性配平（曾滞留 true → 重开跳过压层）',
    ).toBe(false)
    // 重开：层栈按最终态重新压入，Esc 正常关闭
    el.setAttribute('open', '')
    expect(hosts().length, '重开正常挂载（单宿主）').toBe(1)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    expect(el.hasAttribute('open'), '重开后 Esc 正常关闭（曾层栈失衡永久失效）').toBe(false)
    expect(hosts().length, 'Esc 关闭后无孤儿宿主').toBe(0)
  })

  it('portal 挂载中同步重入改 append-to：宿主按最新目标落位（重入请求不丢弃）', () => {
    const other = document.createElement('div')
    other.id = 'portal-reentry-target'
    document.body.appendChild(other)
    const el = new OASPopover()
    el.setAttribute('append-to', 'body')
    el.innerHTML = '<button>触发</button><div slot="content">内容</div>'
    document.body.appendChild(el)
    mounted.push(el)
    const hostIn = (root: ParentNode): HTMLElement | null =>
      root.querySelector<HTMLElement>('[data-oas-popover-portal]')
    // 挂载进行中同步改 append-to：重入的换目标请求曾被丢弃，宿主滞留旧目标
    beforePortalMount.fn = () => el.setAttribute('append-to', '#portal-reentry-target')
    el.setAttribute('open', '')
    expect(hostIn(other), '重入的 append-to 变更已重放：宿主迁到新目标').toBeInstanceOf(HTMLElement)
    let bodyDirectHosts = 0
    for (const child of Array.from(document.body.children)) {
      if (child.hasAttribute('data-oas-popover-portal')) bodyDirectHosts++
    }
    expect(bodyDirectHosts, '旧目标（body 直挂宿主）不残留').toBe(0)
    expect(document.querySelectorAll('[data-oas-popover-portal]').length, '全文档仅新目标 1 个宿主').toBe(1)
    // 关闭回收无孤儿
    el.removeAttribute('open')
    expect(document.querySelectorAll('[data-oas-popover-portal]').length, '关闭后宿主全部回收').toBe(0)
  })

  it('portal 拆除中同步重入 setAttribute(open)：重开的打开请求不丢弃（会话重放 + Esc 层栈配平）', () => {
    const el = new OASPopover()
    el.setAttribute('append-to', 'body')
    el.innerHTML = '<button>触发</button><div slot="content">内容</div>'
    document.body.appendChild(el)
    mounted.push(el)
    const hosts = () => document.querySelectorAll('[data-oas-popover-portal]')
    el.setAttribute('open', '')
    expect(hosts().length, '前置：正常打开单宿主').toBe(1)
    // 拆除进行中同步置 open：外层 close 分支已解除 Esc 层，重入的打开请求曾被整体丢弃——
    // 视觉展开但 portalSession 为空、wasOpen=false、层栈空 → Esc 失效
    beforePortalDestroy.fn = () => el.setAttribute('open', '')
    el.removeAttribute('open')
    expect(hosts().length, '重入的打开请求已重放：会话按最终 open 态重建').toBe(1)
    expect((el as unknown as { wasOpen: boolean }).wasOpen, 'wasOpen 按最终 open 属性配平（曾滞留 false）').toBe(true)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    expect(el.hasAttribute('open'), 'Esc 正常关闭（曾视觉展开但层栈已拆失效）').toBe(false)
    expect(hosts().length, '关闭后无孤儿宿主').toBe(0)
  })

  it('hide-empty + 纯命名 slot 内容：判空不随桥接翻转（挂载/拆除双向重入不乒乓），展开不挂死、关闭无孤儿', () => {
    // 复核 I-1：isEmptyPopup 只查宿主 light DOM——桥接把 [slot=content] 搬进 portal 宿主后
    // 误判空 → showPanel 翻转 → 拆会话搬回 → 又判非空 → 再挂……无限乒乓（真实浏览器由
    // slotchange 驱动该重入，Chromium 挂死 / happy-dom OOM）。happy-dom 不派发 slotchange，
    // 按本文件既有钩子约定等价复现「挂载/拆除进行中的嵌套 update」双向重入窗口；重入属性
    // 写用 size（不触碰判空口径），挂载计数超限即抛错快速失败（不真挂死测试进程）。
    const el = new OASPopover()
    el.setAttribute('append-to', 'body')
    el.setAttribute('hide-empty', '')
    el.innerHTML = '<button>触发</button><div slot="content">面板内容</div>'
    document.body.appendChild(el)
    mounted.push(el)
    const hosts = () => document.querySelectorAll('[data-oas-popover-portal]')
    let mounts = 0
    const mountHook = (): void => {
      mounts++
      if (mounts > 50) throw new Error(`portal 重放未收敛（hide-empty 判空翻转乒乓）：mounts=${mounts}`)
      beforePortalMount.fn = mountHook
      el.setAttribute('size', 'small') // 嵌套 update（属性写，无 open 迁移、不影响判空）
    }
    const destroyHook = (): void => {
      beforePortalDestroy.fn = destroyHook
      el.setAttribute('size', 'medium')
    }
    beforePortalMount.fn = mountHook
    beforePortalDestroy.fn = destroyHook
    const content = el.querySelector('[slot="content"]')
    el.setAttribute('open', '')
    beforePortalMount.fn = null
    beforePortalDestroy.fn = null
    expect(el.hasAttribute('open')).toBe(true)
    expect(mounts, '挂载收敛（判空恒定，不随桥接翻转反复拆挂）').toBe(1)
    expect(panelAnywhere(el).getAttribute('aria-hidden'), 'hide-empty 有内容：面板正常显示').toBe('false')
    expect(hosts().length, '单 portal 会话').toBe(1)
    expect(hosts()[0]!.contains(content), '命名 slot 已桥接进宿主').toBe(true)
    el.removeAttribute('open')
    expect(hosts().length, '关闭后无孤儿宿主').toBe(0)
    expect(el.contains(content), '桥接节点移回宿主').toBe(true)
  }, 5000)

  // —— 桥接事件回传后的宿主/owner 双绑定去重 ——
  it('桥接插槽点击 + 否决 before-close：dismiss-on-select 单次点击恰触发 1 次（宿主路径不双跑）', () => {
    const el = new OASPopover()
    el.setAttribute('append-to', 'body')
    el.setAttribute('dismiss-on-select', '')
    el.innerHTML =
      '<button>触发</button><div slot="content"><button id="dedup-slot-btn" type="button">插槽按钮</button></div>'
    document.body.appendChild(el)
    mounted.push(el)
    let beforeClose = 0
    el.addEventListener('oas-before-close', (e) => {
      beforeClose++
      e.preventDefault() // 否决：open 保持，第二次触发即双发实锤
    })
    el.setAttribute('open', '')
    const slotBtn = document.getElementById('dedup-slot-btn')
    expect(slotBtn !== null, '插槽按钮已桥接进宿主（可从 document 查到）').toBe(true)
    expect(portalHostFor(el)?.contains(slotBtn!), '桥接前置：插槽按钮物理在宿主 light DOM').toBe(true)
    slotBtn!.click()
    expect(beforeClose, '否决态下单次插槽点击 before-close 恰 1 次（宿主/owner 双绑定去重）').toBe(1)
    expect(el.hasAttribute('open'), 'before-close 被否决：面板保持打开').toBe(true)
  })

  it('打开后动态追加命名插槽 + 否决 before-close：宿主守卫顺序无关恰 1 次', async () => {
    // 顺序无关回归：打开时 slotSelector 命中 0 个节点（懒挂接未启动、转发器晚于组件宿主
    // 监听注册），运行中动态追加插槽后点击——宿主守卫按桥接归属判定（而非转发登记时序），
    // 原事件路径不得双跑
    const el = new OASPopover()
    el.setAttribute('append-to', 'body')
    el.setAttribute('dismiss-on-select', '')
    el.innerHTML = '<button>触发</button>'
    document.body.appendChild(el)
    mounted.push(el)
    let beforeClose = 0
    el.addEventListener('oas-before-close', (e) => {
      beforeClose++
      e.preventDefault()
    })
    el.setAttribute('open', '')
    expect(portalHostFor(el)?.querySelector('[slot="content"]'), '打开时无命名插槽（0 桥接前提）').toBeNull()
    const content = document.createElement('div')
    content.setAttribute('slot', 'content')
    content.innerHTML = '<button id="dedup-dyn-btn" type="button">动态插槽按钮</button>'
    el.appendChild(content)
    await Promise.resolve() // slotBridgeObserver 回调（微任务）触发重同步与补桥接
    const dynBtn = document.getElementById('dedup-dyn-btn')
    expect(dynBtn !== null, '动态插槽按钮已入宿主').toBe(true)
    expect(portalHostFor(el)?.contains(dynBtn!), '动态插槽已桥接进宿主').toBe(true)
    dynBtn!.click()
    expect(beforeClose, '动态追加插槽否决点击 before-close 恰 1 次（宿主守卫顺序无关）').toBe(1)
    expect(el.hasAttribute('open'), 'before-close 被否决：面板保持打开').toBe(true)
  })

  it('桥接插槽 focusout 至外部 + 否决 before-close：恰触发 1 次', () => {
    const el = new OASPopover()
    el.setAttribute('append-to', 'body')
    el.setAttribute('trigger', 'focus') // focus 触发形态才走焦点迁移关闭链（onFocusOut）
    el.innerHTML =
      '<button>触发</button><div slot="content"><input id="dedup-slot-input" placeholder="插槽输入框" /></div>'
    document.body.appendChild(el)
    mounted.push(el)
    let beforeClose = 0
    el.addEventListener('oas-before-close', (e) => {
      beforeClose++
      e.preventDefault()
    })
    el.setAttribute('open', '')
    document
      .getElementById('dedup-slot-input')!
      .dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true }))
    expect(beforeClose, '否决态下桥接插槽失焦 before-close 恰 1 次（focusout 通道去重）').toBe(1)
  })

  it('panel 内部按钮（非插槽）点击仍正常触发 dismiss-on-select 关闭（宿主路径防误杀）', () => {
    const el = new OASPopover()
    el.setAttribute('append-to', 'body')
    el.setAttribute('dismiss-on-select', '')
    el.innerHTML = '<button>触发</button><div slot="content">插槽内容</div>'
    document.body.appendChild(el)
    mounted.push(el)
    let beforeClose = 0
    el.addEventListener('oas-before-close', () => beforeClose++)
    el.setAttribute('open', '')
    // 面板在宿主 shadow 内（非桥接子树）：其内部按钮点击不经转发器，宿主监听必须照常执行
    panelOf(el)
      .querySelectorAll('button')
      .forEach((b) => b.remove())
    const panelBtn = document.createElement('button')
    panelBtn.type = 'button'
    panelBtn.id = 'dedup-panel-btn'
    panelOf(el).appendChild(panelBtn)
    expect(el.hasAttribute('open')).toBe(true)
    panelBtn.click()
    expect(beforeClose, '面板内部点击 before-close 触发 1 次').toBe(1)
    expect(el.hasAttribute('open'), 'dismiss-on-select 正常关闭（宿主路径未被去重误杀）').toBe(false)
  })

  it('portal 重放硬上限：持续振荡时强制收敛（不挂死、宿主不残留）', () => {
    // 复核 I-1 兜底：syncPortal 重放循环加最大轮次——判空/目标态异常振荡时超限强制
    // destroyPortal 收敛并告警一次，杜绝任何未知同步死循环。振荡源：每次挂载都换新
    // append-to 目标（重入请求持续在场），无上限即无限拆挂。
    const el = new OASPopover()
    el.setAttribute('append-to', 'body')
    el.innerHTML = '<button>触发</button><div slot="content">内容</div>'
    document.body.appendChild(el)
    mounted.push(el)
    const mkTarget = (n: number): void => {
      const t = document.createElement('div')
      t.id = `portal-osc-target-${n}`
      document.body.appendChild(t)
    }
    let n = 0
    const oscillate = (): void => {
      n++
      if (n > 9) throw new Error(`portal 重放未收敛（append-to 振荡未触发硬上限）：mounts=${n}`)
      mkTarget(n)
      beforePortalMount.fn = oscillate
      el.setAttribute('append-to', `#portal-osc-target-${n}`)
    }
    beforePortalMount.fn = oscillate
    el.setAttribute('open', '')
    beforePortalMount.fn = null
    expect(el.hasAttribute('open')).toBe(true)
    expect(n, '重放轮次被硬上限截停（8 轮，每轮恰好一次挂载）').toBe(8)
    expect(
      document.querySelectorAll('[data-oas-popover-portal]').length,
      '超限强制收敛：宿主全部回收（不再拆挂振荡）',
    ).toBe(0)
    // 收敛后元素仍可用：正常关闭、无孤儿
    el.removeAttribute('open')
    expect(document.querySelectorAll('[data-oas-popover-portal]').length).toBe(0)
  }, 5000)

  it('挂载中重入关闭：不按过期 open 执行 applyInitialFocus 偷焦点（focus-on-open）', () => {
    // 复核 I-2：syncPortal 返回后外层仍按捕获时 open=true 跑开分支副作用——嵌套 update
    // 已把 open 关掉时 applyInitialFocus 仍执行，焦点被偷进已关闭面板
    const el = mount({ 'append-to': 'body', 'focus-on-open': '' })
    const btn = el.querySelector('button')!
    const content = document.createElement('div')
    content.setAttribute('slot', 'content')
    content.textContent = '面板内容'
    el.appendChild(content)
    beforePortalMount.fn = () => el.removeAttribute('open')
    btn.focus()
    el.setAttribute('open', '')
    expect(el.hasAttribute('open'), '重入的关闭请求生效').toBe(false)
    expect(document.activeElement, '焦点留在触发器（不进已关闭面板）').toBe(btn)
    expect(el.shadowRoot!.activeElement, '组件 shadow 内无焦点残留').toBeNull()
  })

  it('内部开 → 挂载中关 → 再开：oas-open-change 恰为 [false, true]（无重复尾包）', () => {
    // 复核 I-3：外层 open 迁移捕获的 openChanged 在重入往返回到同一 open 值时仍补发——
    // 嵌套 update 已各自派发过，外层尾包重复。前置先内部开/关各一次，让外层的这次「开」
    // 是真实迁移（prevOpen=false → true，openChanged=true），事件监听从交互窗口前挂起。
    const el = mount({ 'append-to': 'body' })
    const btn = el.querySelector('button')!
    const content = document.createElement('div')
    content.setAttribute('slot', 'content')
    content.textContent = '面板内容'
    el.appendChild(content)
    btn.click() // 首次内部开：首帧不派发（prevOpen null 口径），仅推进 prevOpen
    el.closeWith('前置关') // 内部关：此时无监听，不采集；prevOpen=false
    const events: boolean[] = []
    el.addEventListener('oas-open-change', (e) => events.push((e as CustomEvent<{ open: boolean }>).detail.open))
    beforePortalMount.fn = () => {
      el.closeWith('挂载中关')
      btn.click()
    }
    btn.click()
    expect(events, '嵌套关/开各派发一次，外层尾包不重复').toEqual([false, true])
    expect(el.hasAttribute('open'), '终态：再开生效').toBe(true)
  })

  it('内部关 → 拆除中重开 → 再关：oas-open-change 恰为 [true, false]（无重复尾包）', () => {
    // 对称形态：外层是真实关迁移（prevOpen=true → false），拆除中嵌套重开再关各派发一次，
    // 外层收尾回到同一 open 值时不得重复补发
    const el = mount({ 'append-to': 'body' })
    const btn = el.querySelector('button')!
    const content = document.createElement('div')
    content.setAttribute('slot', 'content')
    content.textContent = '面板内容'
    el.appendChild(content)
    el.setAttribute('open', '') // 宿主写开（吸收口径，无事件）：prevOpen=true
    const events: boolean[] = []
    el.addEventListener('oas-open-change', (e) => events.push((e as CustomEvent<{ open: boolean }>).detail.open))
    beforePortalDestroy.fn = () => {
      btn.click()
      el.closeWith('拆除中再关')
    }
    el.closeWith('内部关')
    expect(events, '嵌套开/关各派发一次，外层尾包不重复').toEqual([true, false])
    expect(el.hasAttribute('open'), '终态：关闭生效').toBe(false)
  })

  it('append-to：变量转发 + 继承排版上下文——宿主 --oas-popover-* 与 direction/font-size 随面板进 portal', () => {
    const el = new OASPopover()
    for (const [k, v] of Object.entries({ open: '', 'append-to': 'body' })) el.setAttribute(k, v)
    el.innerHTML = '<button>触发</button>'
    // 挂载前设好变量与 computed 桩：portal 挂载即跑 forwardVars，桩值随挂载写入宿主 inline
    el.style.setProperty('--oas-popover-bg', '#123456')
    const real = window.getComputedStyle.bind(window)
    const vars = new Map<string, string>([
      ['direction', 'rtl'],
      ['font-size', '18px'],
      ['--oas-popover-bg', '#123456'],
    ])
    vi.stubGlobal('getComputedStyle', (target: Element) =>
      target === el ? { getPropertyValue: (name: string) => vars.get(name) ?? '', zIndex: '' } : real(target),
    )
    mounted.push(el)
    try {
      document.body.appendChild(el)
      const host = portalHostOf()
      expect(host?.hasAttribute('data-oas-popover-portal'), '前置：面板已 portal（body 级宿主就位）').toBe(true)
      expect(host!.style.getPropertyValue('--oas-popover-bg'), '宿主组件变量转发（面板取到覆写色）').toBe('#123456')
      expect(host!.style.getPropertyValue('direction'), '继承排版上下文：direction（RTL 跟随宿主）').toBe('rtl')
      expect(host!.style.getPropertyValue('font-size'), '继承排版上下文：font-size').toBe('18px')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('开态 update 复用 portal 会话：宿主 inline 变量随最新 computed 刷新（forwardVars 不缺席）', () => {
    // 复用分支（session 在场且 target 未变）此前只补桥接不刷新变量：开态期间 owner 的
    // computed 变化（嵌套 provider 切主题 / 宿主级变量覆写）不会反映到宿主 inline，
    // 面板停留旧主题/旧色。与 select / bottom-sheet 的复用口径对齐（forwardVars + bridgeSlots）。
    const el = new OASPopover()
    for (const [k, v] of Object.entries({ open: '', 'append-to': 'body', title: 'x' })) el.setAttribute(k, v)
    el.innerHTML = '<button>触发</button>'
    const real = window.getComputedStyle.bind(window)
    const vars = new Map<string, string>([['--oas-popover-bg', '#111111']])
    vi.stubGlobal('getComputedStyle', (target: Element) =>
      target === el ? { getPropertyValue: (name: string) => vars.get(name) ?? '', zIndex: '' } : real(target),
    )
    mounted.push(el)
    try {
      document.body.appendChild(el)
      const host = portalHostOf()
      expect(host?.style.getPropertyValue('--oas-popover-bg'), '前置：挂载期转发初值').toBe('#111111')

      // 开态属性变化触发 update → 复用分支（session 在场且 target 未变）→ 按最新 computed 刷新
      vars.set('--oas-popover-bg', '#222222')
      el.setAttribute('title', 'changed')
      expect(
        host?.style.getPropertyValue('--oas-popover-bg'),
        '复用分支 forwardVars 不缺席：宿主 inline 取到新值',
      ).toBe('#222222')
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('OASPopover 碰撞细调（collision-padding / fallback-placements / hide-when-detached）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => unmountAll())

  it('collision-padding：视口夹取边距可配（默认 4）', () => {
    const el = mount({
      open: '',
      placement: 'bottom',
      'collision-padding': '20',
    })
    const p = panelOf(el)
    stubPanelRect(p, 200, 60)
    const btn = el.querySelector('button')!
    stubRect(btn, { left: 12, top: 300, width: 64, height: 32 }) // 锚点中心 X = 44 → 面板左缘 -76 → 夹取
    setViewport(1280, 800)
    el.setAttribute('content', 'x')
    expect(p.style.left).toBe('20px')
  })

  it('fallback-placements：请求不 fit 时按序列选首个 fit 回退', () => {
    const el = mount({
      open: '',
      placement: 'bottom',
      'fallback-placements': 'left, right',
    })
    const p = panelOf(el)
    stubPanelRect(p, 200, 60)
    const btn = el.querySelector('button')!
    stubRect(btn, { left: 400, top: 780, width: 80, height: 32 }) // bottom 不 fit（812+60+8 > 796）
    setViewport(1280, 800)
    el.setAttribute('content', 'x')
    expect(p.getAttribute('data-placement')).toBe('left')
    expect(p.style.left).toBe('192px') // 400 - 200 - 8
  })

  it('fallback-placements：请求 fit 时用请求 placement（回退不生效）', () => {
    const el = mount({
      open: '',
      placement: 'bottom',
      'fallback-placements': 'left, right',
    })
    const p = panelOf(el)
    stubPanelRect(p, 200, 60)
    const btn = el.querySelector('button')!
    stubRect(btn, { left: 400, top: 300, width: 80, height: 32 })
    setViewport(1280, 800)
    el.setAttribute('content', 'x')
    expect(p.getAttribute('data-placement')).toBe('bottom')
  })

  it('hide-when-detached：锚点完全脱离视口时面板隐藏', () => {
    const el = mount({
      open: '',
      'hide-when-detached': '',
      placement: 'bottom',
    })
    const p = panelOf(el)
    stubPanelRect(p, 200, 60)
    const btn = el.querySelector('button')!
    stubRect(btn, { left: -300, top: -200, width: 80, height: 32 })
    setViewport(1280, 800)
    el.setAttribute('content', 'x')
    expect(p.hidden).toBe(true)
  })

  it('hide-when-detached：锚点在视口内正常显示', () => {
    const el = mount({
      open: '',
      'hide-when-detached': '',
      placement: 'bottom',
    })
    const p = panelOf(el)
    stubPanelRect(p, 200, 60)
    const btn = el.querySelector('button')!
    stubRect(btn, { left: 400, top: 300, width: 80, height: 32 })
    setViewport(1280, 800)
    el.setAttribute('content', 'x')
    expect(p.hidden).toBe(false)
  })

  it('打开期间滚动：rAF 节流重算定位（fixed 与页面脱节修复）', async () => {
    const el = mount({ open: '', placement: 'bottom' })
    const p = panelOf(el)
    stubPanelRect(p, 200, 60)
    const btn = el.querySelector('button')!
    stubRect(btn, { left: 400, top: 300, width: 80, height: 32 })
    setViewport(1280, 800)
    el.setAttribute('content', 'x')
    expect(p.style.top).toBe('340px') // 332 + 8
    stubRect(btn, { left: 400, top: 250, width: 80, height: 32 }) // 页面滚动：锚点随视口上移
    setScrollY(300)
    window.dispatchEvent(new Event('scroll'))
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))
    expect(p.style.top).toBe('290px') // 282 + 8
  })
})

describe('OASPopover 关闭按钮与声明式关层', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => unmountAll())

  it('closable：显示关闭按钮（part=close），点击关闭并还原焦点', () => {
    const el = mount({ open: '', closable: '', title: 'x' })
    const btn = panelScope(el).querySelector<HTMLButtonElement>('[part="close"]')!
    expect(btn.hidden).toBe(false)
    const trigger = el.querySelector('button')!
    trigger.focus()
    btn.click()
    expect(el.hasAttribute('open')).toBe(false)
    expect(document.activeElement).toBe(trigger)
  })

  it('closable：面板挂 oas-closable 类（CSS .panel.oas-closable .close-btn 显示规则的钩子，右上角 ✕ 可见）', () => {
    // 回归点：close-btn 默认 display:none，可见性由 `.panel.oas-closable .close-btn` 驱动；
    // 曾缺陷——CSS 有该规则但无人给面板挂类，✕ 永不显示（hidden 移除了也看不见）
    const el = mount({ open: '', closable: '', title: 'x' })
    expect(panelOf(el).classList.contains('oas-closable')).toBe(true)
    el.removeAttribute('closable')
    expect(panelOf(el).classList.contains('oas-closable')).toBe(false)
    el.setAttribute('closable', '')
    expect(panelOf(el).classList.contains('oas-closable')).toBe(true)
  })

  it('无 closable：关闭按钮隐藏', () => {
    const el = mount({ open: '', title: 'x' })
    expect(panelScope(el).querySelector<HTMLElement>('[part="close"]')!.hidden).toBe(true)
  })

  it('声明式关层：内容内 data-popover="close" 按钮点击关闭', () => {
    const el = mount({ open: '' })
    const inner = document.createElement('button')
    inner.setAttribute('slot', 'content')
    inner.setAttribute('data-popover', 'close')
    el.appendChild(inner)
    inner.click()
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('内容内普通按钮不触发声明式关层', () => {
    const el = mount({ open: '' })
    const inner = document.createElement('button')
    inner.setAttribute('slot', 'content')
    el.appendChild(inner)
    inner.click()
    expect(el.hasAttribute('open')).toBe(true)
  })
})

describe('OASPopover 颜色变体（color）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => unmountAll())

  it('color="primary"：面板写 data-color，变体走 token（color-mix + --pop-* 变量覆写）', () => {
    const el = mount({ open: '', color: 'primary' })
    expect(panelOf(el).getAttribute('data-color')).toBe('primary')
    const styleText = readShadowStyleText(el.shadowRoot!)
    expect(styleText).toContain(".panel[data-color='primary']")
    expect(styleText).toMatch(/var\(--oas-color-primary\)/)
    // 变体只覆写 --pop-bg / --pop-border（P8 后默认值走 --oas-popover-* 变量链），面板与箭头共用
    expect(styleText).toMatch(/--pop-border:\s*var\(--oas-popover-border,\s*var\(--oas-color-border\)\)/)
  })

  it('color 未知值：不写 data-color（默认中性面板）', () => {
    const el = mount({ open: '', color: 'what' })
    expect(panelOf(el).hasAttribute('data-color')).toBe(false)
  })
})

describe('OASPopover modal 化', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => unmountAll())

  it('modal：backdrop 显示 + aria-modal + 焦点移入面板', () => {
    const el = mount({ open: '', modal: '' })
    const backdrop = panelScope(el).querySelector<HTMLElement>('.backdrop')!
    expect(backdrop.classList.contains('oas-show')).toBe(true)
    expect(panelOf(el).getAttribute('aria-modal')).toBe('true')
  })

  it('非 modal：backdrop 隐藏、无 aria-modal', () => {
    const el = mount({ open: '' })
    const backdrop = panelScope(el).querySelector<HTMLElement>('.backdrop')!
    expect(backdrop.classList.contains('oas-show')).toBe(false)
    expect(panelOf(el).hasAttribute('aria-modal')).toBe(false)
  })

  it('modal：点击 backdrop 关闭', () => {
    const el = mount({ open: '', modal: '' })
    panelScope(el).querySelector<HTMLElement>('.backdrop')!.click()
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('modal：焦点陷阱 Tab/Shift+Tab 在面板内循环', () => {
    const el = mount({ open: '', modal: '' })
    const a = document.createElement('button')
    a.setAttribute('slot', 'content')
    el.appendChild(a)
    const b = document.createElement('button')
    b.setAttribute('slot', 'content')
    el.appendChild(b)
    el.setAttribute('open', '')
    b.focus()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    expect(document.activeElement).toBe(a)
    a.focus()
    document.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Tab',
        shiftKey: true,
        bubbles: true,
      }),
    )
    expect(document.activeElement).toBe(b)
  })

  it('modal：焦点逃逸到面板外时 Tab 拉回首个可聚焦', () => {
    const el = mount({ open: '', modal: '' })
    const a = document.createElement('button')
    a.setAttribute('slot', 'content')
    el.appendChild(a)
    el.setAttribute('open', '')
    const out = document.createElement('button')
    document.body.appendChild(out)
    out.focus()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    expect(document.activeElement).toBe(a)
  })

  it('modal：焦点陷阱仅最上层 modal 接管（子层 modal 不被父层拉回）', () => {
    const parent = mount({ open: '', modal: '' })
    const pa = document.createElement('button')
    pa.setAttribute('slot', 'content')
    parent.appendChild(pa)
    const child = document.createElement('oas-popover') as OASPopover
    child.setAttribute('modal', '')
    child.setAttribute('open', '')
    child.innerHTML = '<button>子触发</button><button slot="content">子面板按钮</button>'
    document.body.appendChild(child)
    mounted.push(child) // 手动创建元素同样追踪，afterEach remove() 复位模块级 modal 滚动锁计数
    const childPanelBtn = (portalHostFor(child) ?? child).querySelector('button[slot="content"]') as HTMLElement
    const childTrigger = child.querySelector('button') as HTMLElement
    childTrigger.focus()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    expect(document.activeElement).toBe(childPanelBtn)
    expect(document.activeElement).not.toBe(pa) // 父层未接管
  })

  it('modal：打开时锁定滚动（wheel preventDefault），关闭后解锁', () => {
    const el = mount({ open: '', modal: '' })
    const ev = new WheelEvent('wheel', { bubbles: true, cancelable: true })
    window.dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(true)
    // 回归固化：open 期间多次 update（内容变化触发）不得重复加锁，否则关闭只解一次锁会残留
    el.setAttribute('content', 'x')
    const ev1b = new WheelEvent('wheel', { bubbles: true, cancelable: true })
    window.dispatchEvent(ev1b)
    expect(ev1b.defaultPrevented).toBe(true)
    el.removeAttribute('open')
    const ev2 = new WheelEvent('wheel', { bubbles: true, cancelable: true })
    window.dispatchEvent(ev2)
    expect(ev2.defaultPrevented).toBe(false)
  })
})

describe('OASPopover fresh / auto-close / arrow-merge', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => unmountAll())

  it('无 fresh：关闭时内容不持续更新（冻结，打开时写入最新）', () => {
    const el = mount({ title: '旧', content: '旧内容' })
    el.setAttribute('content', '新内容')
    expect(panelScope(el).querySelector('[part="content"]')!.textContent).toBe('旧内容')
    el.setAttribute('open', '')
    expect(panelScope(el).querySelector('[part="content"]')!.textContent).toBe('新内容')
  })

  it('fresh：关闭时内容持续更新', () => {
    const el = mount({ title: 'x', fresh: '' })
    el.setAttribute('content', '第一版')
    expect(panelScope(el).querySelector('[part="content"]')!.textContent).toBe('第一版')
    el.setAttribute('content', '第二版')
    expect(panelScope(el).querySelector('[part="content"]')!.textContent).toBe('第二版')
  })

  it('auto-close：打开后超时自动关闭', async () => {
    const el = mount({ open: '', 'auto-close': '80' })
    expect(el.hasAttribute('open')).toBe(true)
    await sleep(120)
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('auto-close 未设置：不自动关闭', async () => {
    const el = mount({ open: '' })
    await sleep(120)
    expect(el.hasAttribute('open')).toBe(true)
  })

  // ================= arrow-merge 直角三角形态（对齐 tooltip 的「直角三角贴角共边」） =================
  // 曾现缺陷：merge 箭头沿用 8×8 方块 rotate(45deg) 旋转菱形、菱心骑在面板角点上、尖端
  // 沿 45° 斜向凸出——不指向锚点，观感「怪」（tooltip 同款用户反馈缺陷族）。改为通用
  // 形态：不旋转方块整悬面板外贴角 + clip-path 裁直角三角——直角顶点贴面板角点，两条
  // 直角边与角两边共线，尖端正交外探 8px 指向锚点侧。popover 面板有 1px 描边：箭头贴角
  // 让位 1px（主轴边压进面板描边带、起止侧边 -1px），两条直角边的描边（--pop-border）
  // 恰好与面板描边带共带续接，斜边不描边（clip 裁平，视觉干净）。

  /** shadow 内 STYLE 文本（空白折叠后做规则断言） */
  function mergeCss(el: OASPopover): string {
    return readShadowStyleText(el.shadowRoot!).replace(/\s+/g, ' ')
  }

  it('arrow-merge：面板写 data-arrow-merge，center placement 不触发贴角规则（仅 -start/-end 生效）', () => {
    const el = mount({
      open: '',
      placement: 'bottom-start',
      'arrow-merge': '',
    })
    expect(panelOf(el).hasAttribute('data-arrow-merge')).toBe(true)
    const css = mergeCss(el)
    expect(css).toMatch(/\[data-placement='bottom-start'\]\[data-arrow-merge\]/)
    expect(css).toContain('border-top-left-radius: 0')
    // bottom 无后缀 → 不匹配贴角规则
    expect(css).not.toMatch(/\[data-placement='bottom'\]\[data-arrow-merge\]/)
  })

  it('arrow-merge 逐角置零：8 个 -start/-end placement 的角 radius 规则各就各位', () => {
    const css = mergeCss(mount())
    const cornerOf: Record<string, string> = {
      // bottom 系箭头悬顶边：start→左上角、end→右上角
      'bottom-start': 'border-top-left-radius: 0;',
      'bottom-end': 'border-top-right-radius: 0;',
      // top 系箭头悬底边：start→左下角、end→右下角
      'top-start': 'border-bottom-left-radius: 0;',
      'top-end': 'border-bottom-right-radius: 0;',
      // left 系箭头悬右边：start→右上角、end→右下角
      'left-start': 'border-top-right-radius: 0;',
      'left-end': 'border-bottom-right-radius: 0;',
      // right 系箭头悬左边：start→左上角、end→左下角
      'right-start': 'border-top-left-radius: 0;',
      'right-end': 'border-bottom-left-radius: 0;',
    }
    for (const [p, decl] of Object.entries(cornerOf)) {
      expect(css, `merge ${p} 应置零 ${decl}`).toContain(`[data-placement='${p}'][data-arrow-merge] { ${decl} }`)
    }
  })

  it('arrow-merge 直角三角贴角共边：8 向箭头盒整悬面板外、transform none、描边覆盖汇于尖端的两条边（直角边 + 斜边）', () => {
    const css = mergeCss(mount())
    const B = '1px solid var(--pop-border)'
    // 盒定位：主轴边外 -8px（压进面板描边带 1px 共带）、起止侧边 -1px（描边带对齐）；
    // 不旋转 + 描边策略（实测反馈）：直角边（贴面板边、与面板描边共带续接）用 border；
    // 斜边（汇于尖端的主要外露边）用 45°/135° 渐变带补 2px 法向线（45° 抗锯齿下与直角边 1px 同观感）——斜边精确落在渐变 50%
    // 等值线上（盒对角线上），clip 保留三角内侧。贴面板的那条直角边是「融合边」不留描边
    // （只在外露的两条边留线），否则融合处多一条线、观感割裂。曾缺陷：斜边不描边→箭头尖端
    // 轮廓缺失、白三角贴白页不可见；贴边有描边→融合处割裂
    const grad = (angle: number) =>
      `linear-gradient(${angle}deg, var(--pop-bg) 0 calc(50% - 1px), var(--pop-border) calc(50% - 1px) calc(50% + 1px), var(--pop-bg) calc(50% + 1px))`
    const rules: Record<string, string> = {
      'bottom-start': `top: -8px; left: -1px; transform: none; border: none; border-left: ${B}; background: ${grad(45)}; clip-path: polygon(0% 0%, 0% 100%, 100% 100%);`,
      'bottom-end': `top: -8px; right: -1px; left: auto; transform: none; border: none; border-right: ${B}; background: ${grad(135)}; clip-path: polygon(100% 0%, 0% 100%, 100% 100%);`,
      'top-start': `bottom: -8px; left: -1px; transform: none; border: none; border-left: ${B}; background: ${grad(135)}; clip-path: polygon(0% 0%, 100% 0%, 0% 100%);`,
      'top-end': `bottom: -8px; right: -1px; left: auto; transform: none; border: none; border-right: ${B}; background: ${grad(45)}; clip-path: polygon(0% 0%, 100% 0%, 100% 100%);`,
      'left-start': `right: -8px; top: -1px; transform: none; border: none; border-top: ${B}; background: ${grad(135)}; clip-path: polygon(0% 0%, 100% 0%, 0% 100%);`,
      'left-end': `right: -8px; bottom: -1px; top: auto; transform: none; border: none; border-bottom: ${B}; background: ${grad(45)}; clip-path: polygon(0% 0%, 0% 100%, 100% 100%);`,
      'right-start': `left: -8px; top: -1px; transform: none; border: none; border-top: ${B}; background: ${grad(45)}; clip-path: polygon(0% 0%, 100% 0%, 100% 100%);`,
      'right-end': `left: -8px; bottom: -1px; top: auto; transform: none; border: none; border-bottom: ${B}; background: ${grad(135)}; clip-path: polygon(100% 0%, 0% 100%, 100% 100%);`,
    }
    for (const [p, decl] of Object.entries(rules)) {
      expect(css, `merge ${p} 箭头应为直角三角贴角共边（斜边渐变描边）`).toContain(
        `.panel[data-placement='${p}'][data-arrow-merge] .arrow { ${decl} }`,
      )
    }
    // 旧「菱形骑角」规则（基向前缀 + 半宽 -4px 骑角）不得残留
    expect(css).not.toMatch(/\[data-placement\^='bottom'\]\[data-arrow-merge\] \.arrow/)
    expect(css).not.toMatch(/\[data-placement\^='top'\]\[data-arrow-merge\] \.arrow/)
    expect(css).not.toMatch(/\[data-placement\^='left'\]\[data-arrow-merge\] \.arrow/)
    expect(css).not.toMatch(/\[data-placement\^='right'\]\[data-arrow-merge\] \.arrow/)
  })

  it('arrow-merge 斜边渐变角度几何：斜边精确落渐变 50% 等值线（45° 斜边配 45deg、反斜配 135deg）', () => {
    // 盒 8x8：斜边 (0%,0%)→(100%,100%)（主对角线）时轴 (1,-1)=45deg 命中；
    // 斜边 (100%,0%)→(0%,100%)（反对角线）时轴 (1,1)=135deg 命中。
    // 45/135deg 渐变的 gradient line 沿对角方向、长度 8√2，斜边恰在 50% 处（垂直于轴）
    const diagonalOf: Record<string, 'main' | 'anti'> = {
      'bottom-start': 'main',
      'bottom-end': 'anti',
      'top-start': 'anti',
      'top-end': 'main',
      'left-start': 'anti',
      'left-end': 'main',
      'right-start': 'main',
      'right-end': 'anti',
    }
    const css = mergeCss(mount())
    for (const [p, diag] of Object.entries(diagonalOf)) {
      const angle = diag === 'main' ? 45 : 135
      const m = css.match(
        new RegExp(
          `\\.panel\\[data-placement='${p}'\\]\\[data-arrow-merge\\] \\.arrow \\{ [^}]*background: linear-gradient\\((\\d+)deg`,
        ),
      )
      expect(Number(m![1]), `merge ${p} 应有斜边渐变，斜边 ${diag} 对角线应配 ${angle}deg`).toBe(angle)
    }
  })

  it('arrow-merge 8 向三角几何：直角顶点贴面板角、两直角边与角两边共线、尖端正交外探 8px 指向锚点侧', () => {
    const css = mergeCss(mount())
    // 每向：clip-path 顶点（盒内 8×8 百分比坐标）→ 面板角点位于盒的哪个角 + 三角朝向
    // corner: 面板角点在箭头盒内的位置；edge: 贴边腿顶点相对角点的位移（沿面板边向内 8px，
    // 该腿与面板真实边段共边）；tip: 尖端相对角点的正交位移 8px（指向锚点侧）
    const geom: Record<
      string,
      {
        corner: [number, number]
        edge: [number, number]
        tip: [number, number]
      }
    > = {
      // bottom 系：盒悬顶边上方 → 角点在盒底边；start 贴左（贴边腿向右）、end 贴右（向左）；尖端朝上
      'bottom-start': { corner: [0, 8], edge: [8, 0], tip: [0, -8] },
      'bottom-end': { corner: [8, 8], edge: [-8, 0], tip: [0, -8] },
      // top 系：盒悬底边下方 → 角点在盒顶边；尖端朝下
      'top-start': { corner: [0, 0], edge: [8, 0], tip: [0, 8] },
      'top-end': { corner: [8, 0], edge: [-8, 0], tip: [0, 8] },
      // left 系：盒悬右边右侧 → 角点在盒左边；贴边腿沿面板右边（start 向下、end 向上）；尖端朝右
      'left-start': { corner: [0, 0], edge: [0, 8], tip: [8, 0] },
      'left-end': { corner: [0, 8], edge: [0, -8], tip: [8, 0] },
      // right 系：盒悬左边左侧 → 角点在盒右边；尖端朝左
      'right-start': { corner: [8, 0], edge: [0, 8], tip: [-8, 0] },
      'right-end': { corner: [8, 8], edge: [0, -8], tip: [-8, 0] },
    }
    // 从 STYLE 文本解析某 placement 的 clip-path 顶点（百分比 → 8×8 盒内 px 坐标）
    const verticesOf = (p: string): Array<[number, number]> => {
      const m = css.match(
        new RegExp(
          `\\.panel\\[data-placement='${p}'\\]\\[data-arrow-merge\\] \\.arrow \\{ [^}]*clip-path: polygon\\(([^)]+)\\)`,
        ),
      )
      if (!m) throw new Error(`merge ${p} 规则缺失`)
      return m[1]!.split(',').map((v) => {
        const [xs, ys] = v.trim().split(/\s+/)
        return [(parseFloat(xs!) / 100) * 8, (parseFloat(ys!) / 100) * 8] as [number, number]
      })
    }
    const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6
    for (const [p, { corner, edge, tip }] of Object.entries(geom)) {
      const vs = verticesOf(p)
      expect(vs.length, `${p} clip-path 应为三角（3 顶点）`).toBe(3)
      // 找直角顶点：与另两顶点构成的向量内积为 0
      const rightIdx = vs.findIndex((v, i) => {
        const a = vs[(i + 1) % 3]!
        const b = vs[(i + 2) % 3]!
        return near((a[0] - v[0]) * (b[0] - v[0]) + (a[1] - v[1]) * (b[1] - v[1]), 0)
      })
      expect(rightIdx, `${p} clip-path 应含直角顶点`).toBeGreaterThanOrEqual(0)
      const rv = vs[rightIdx]!
      // 直角顶点精确落面板角点（角点在盒内的已知位置）
      expect(near(rv[0], corner[0]) && near(rv[1], corner[1]), `${p} 直角顶点应落面板角点`).toBe(true)
      // 另两顶点：一个沿面板边向内 8px（贴边腿与面板真实边段共边）、一个为尖端
      // （角点 + 正交位移 8px 指向锚点侧）
      const others = vs.filter((_, i) => i !== rightIdx)
      const isEdge = (v: [number, number]): boolean => near(v[0] - rv[0], edge[0]) && near(v[1] - rv[1], edge[1])
      const isTip = (v: [number, number]): boolean => near(v[0] - rv[0], tip[0]) && near(v[1] - rv[1], tip[1])
      expect(
        (isEdge(others[0]!) && isTip(others[1]!)) || (isTip(others[0]!) && isEdge(others[1]!)),
        `${p} 两直角边应分别与面板边共边（向内 8px）与正交外探尖端（8px）`,
      ).toBe(true)
    }
  })

  it('arrow-merge：箭头钉死角点，不写内联偏移（直角三角不脱离角；popover 箭头默认即跟锚点，无需 arrow-point-at-center 开关）', () => {
    const el = mount({
      open: '',
      placement: 'bottom-start',
      'arrow-merge': '',
    })
    const p = panelOf(el)
    stubPanelRect(p, 240, 60)
    const btn = el.querySelector('button')!
    stubRect(btn, { left: 12, top: 300, width: 64, height: 32 }) // 锚点中心≠面板中心（有内联偏移动机）
    setViewport(1280, 800)
    el.setAttribute('content', 'x') // 触发重定位
    const arrow = p.querySelector<HTMLElement>('[data-popper-arrow]')!
    expect(arrow.style.getPropertyValue('--arrow-x')).toBe('')
    expect(arrow.style.getPropertyValue('--arrow-y')).toBe('')
  })
})

describe('OASPopover title 吸收（消除宿主原生 tooltip）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => unmountAll())

  it('挂载后宿主不再残留 title 属性，标题照常渲染进面板标题区', () => {
    const el = mount({ open: '', title: '面板标题' })
    expect(el.hasAttribute('title'), '宿主原生 title 应被吸收移除').toBe(false)
    expect(panelOf(el).querySelector('[part="title"]')!.textContent).toBe('面板标题')
    // aria-labelledby 仍指向标题区（无障碍语义不受吸收影响）
    expect(panelOf(el).getAttribute('aria-labelledby')).toBe('pop-title')
  })

  it('吸收触发的二次 update 幂等（标题不丢失）', () => {
    const el = mount({ open: '', title: '面板标题' })
    el.setAttribute('content', '新内容') // 触发二次 update
    expect(panelOf(el).querySelector('[part="title"]')!.textContent).toBe('面板标题')
    expect(el.hasAttribute('title')).toBe(false)
  })

  it('打开态运行时改 title 属性：新值吸收渲染，宿主仍无残留', () => {
    const el = mount({ open: '', title: '旧标题' })
    el.setAttribute('title', '新标题')
    expect(panelOf(el).querySelector('[part="title"]')!.textContent).toBe('新标题')
    expect(el.hasAttribute('title')).toBe(false)
  })

  it('title="" 清空标题（属性在场=宿主意图），头部折叠', () => {
    const el = mount({ open: '', title: '面板标题' })
    el.setAttribute('title', '')
    expect(panelOf(el).querySelector('[part="title"]')!.textContent).toBe('')
    expect(panelOf(el).querySelector('.head')!.classList.contains('oas-empty')).toBe(true)
    expect(el.hasAttribute('title')).toBe(false)
  })

  it('无 fresh：关闭态冻结对缓存生效——title 不重写不吸收，打开时写入最新', () => {
    const el = mount({ title: '旧' })
    expect(panelOf(el).querySelector('[part="title"]')!.textContent).toBe('旧')
    expect(el.hasAttribute('title')).toBe(false)
    // 关闭态（非 fresh）改 title：冻结 gate 拦住缓存更新与吸收（宿主暂留属性，语义不变）
    el.setAttribute('title', '新')
    expect(panelOf(el).querySelector('[part="title"]')!.textContent).toBe('旧')
    // 打开：不冻结 → 吸收新值渲染
    el.setAttribute('open', '')
    expect(panelOf(el).querySelector('[part="title"]')!.textContent).toBe('新')
    expect(el.hasAttribute('title')).toBe(false)
  })

  it('fresh：关闭态也持续吸收更新', () => {
    const el = mount({ title: 'x', fresh: '' })
    expect(panelOf(el).querySelector('[part="title"]')!.textContent).toBe('x')
    expect(el.hasAttribute('title')).toBe(false)
    el.setAttribute('title', '新')
    expect(panelOf(el).querySelector('[part="title"]')!.textContent).toBe('新')
    expect(el.hasAttribute('title')).toBe(false)
  })

  it('水合恢复：快照标题区有文本时恢复缓存，水合后标题不丢失', () => {
    const ref = new OASPopover()
    ref.setAttribute('title', '水合标题')
    ref.innerHTML = '<button>触发</button>'
    document.body.appendChild(ref)
    const snap = ref.shadowRoot!.innerHTML
    ref.remove()

    const el = new OASPopover()
    el.innerHTML = '<button>触发</button>'
    el.shadowRoot!.innerHTML = `<meta data-oas-ssr="oas-popover" data-oas-ssr-v="1">${snap}`
    document.body.appendChild(el)
    expect(
      el.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!.querySelector('[part="title"]')!.textContent,
    ).toBe('水合标题')
    expect(el.hasAttribute('title')).toBe(false)
    el.remove()
  })
})

describe('OASPopover title 双通道（slot="title" 富内容覆盖属性文本）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => unmountAll())

  it('slot 有内容时覆盖属性文本（兜底隐藏、插槽渲染、aria 保持可访问名）', () => {
    const el = new OASPopover()
    el.setAttribute('open', '')
    el.setAttribute('title', '属性标题')
    el.innerHTML = `<button>触发</button><b slot="title">富标题</b>`
    document.body.appendChild(el)
    mounted.push(el)
    const p = panelOf(el)
    const slot = p.querySelector<HTMLSlotElement>('slot[name="title"]')!
    const fallback = p.querySelector<HTMLElement>('.title-text')!
    expect(slot.assignedNodes().length).toBe(1)
    expect(fallback.hidden).toBe(true)
    // 属性仍被吸收缓存（兜底隐而不删），宿主无残留原生悬浮提示
    expect(fallback.textContent).toBe('属性标题')
    expect(el.hasAttribute('title')).toBe(false)
    // aria-labelledby 关联标题区容器（含插槽内容）→ 富内容同样构成面板可访问名
    expect(p.getAttribute('aria-labelledby')).toBe('pop-title')
  })

  it('仅 slot 无属性：标题区渲染插槽内容，head 不折叠', () => {
    const el = new OASPopover()
    el.setAttribute('open', '')
    el.innerHTML = `<button>触发</button><span slot="title">插槽标题</span>`
    document.body.appendChild(el)
    mounted.push(el)
    const p = panelOf(el)
    const slot = p.querySelector<HTMLSlotElement>('slot[name="title"]')!
    expect(slot.assignedNodes().length).toBe(1)
    expect(p.querySelector<HTMLElement>('.title-text')!.hidden).toBe(true)
    expect(p.querySelector('.head')!.classList.contains('oas-empty')).toBe(false)
    expect(p.getAttribute('aria-labelledby')).toBe('pop-title')
  })

  it('双空（无 title 无 slot）：头部折叠保持（oas-empty）', () => {
    const el = mount({ open: '' })
    const p = panelOf(el)
    expect(p.querySelector<HTMLElement>('.title-text')!.textContent).toBe('')
    expect(p.querySelector<HTMLElement>('.title-text')!.hidden).toBe(false)
    expect(p.querySelector('.head')!.classList.contains('oas-empty')).toBe(true)
    expect(p.hasAttribute('aria-labelledby')).toBe(false)
  })

  it('fresh 冻结：关闭态 slot 变更不重写面板（冻结语义回归），打开后以插槽为准', async () => {
    const el = mount() // 关闭、非 fresh
    const p = panelOf(el)
    // 初始写入已完成（contentWritten=true），关闭态非 fresh → 冻结
    expect(p.querySelector('.head')!.classList.contains('oas-empty')).toBe(true)
    // 关闭态加 slot 标题：slotchange 被冻结 gate 拦截 → 面板不被重写（头部仍折叠、aria 不新增）
    const rich = document.createElement('b')
    rich.setAttribute('slot', 'title')
    rich.textContent = '富标题'
    el.appendChild(rich)
    await new Promise((r) => setTimeout(r, 0))
    expect(p.querySelector('.head')!.classList.contains('oas-empty')).toBe(true)
    expect(p.querySelector<HTMLElement>('.title-text')!.hidden).toBe(false)
    expect(p.hasAttribute('aria-labelledby')).toBe(false)
    // 打开：解除冻结 → slot 生效（兜底隐藏、head 展开、aria 就位）
    el.setAttribute('open', '')
    expect(p.querySelector<HTMLElement>('.title-text')!.hidden).toBe(true)
    expect(p.querySelector('.head')!.classList.contains('oas-empty')).toBe(false)
    expect(p.getAttribute('aria-labelledby')).toBe('pop-title')
  })

  it('fresh 开启：关闭态 slot 变更即生效（不被冻结）', async () => {
    const el = mount({ fresh: '' })
    const p = panelOf(el)
    const rich = document.createElement('b')
    rich.setAttribute('slot', 'title')
    rich.textContent = '富标题'
    el.appendChild(rich)
    await new Promise((r) => setTimeout(r, 0))
    expect(p.querySelector<HTMLElement>('.title-text')!.hidden).toBe(true)
    expect(p.querySelector('.head')!.classList.contains('oas-empty')).toBe(false)
    expect(p.getAttribute('aria-labelledby')).toBe('pop-title')
  })

  it('动态移除 slot 内容后回落属性文本（头部状态同步）', async () => {
    const el = new OASPopover()
    el.setAttribute('open', '')
    el.setAttribute('title', '属性标题')
    el.innerHTML = `<button>触发</button><span slot="title">插槽标题</span>`
    document.body.appendChild(el)
    mounted.push(el)
    const p = panelOf(el)
    const fallback = p.querySelector<HTMLElement>('.title-text')!
    expect(fallback.hidden).toBe(true)
    const node = (portalHostFor(el) ?? el).querySelector('span[slot="title"]')!
    node.remove()
    await new Promise((r) => setTimeout(r, 0))
    expect(fallback.hidden).toBe(false)
    expect(fallback.textContent).toBe('属性标题')
    expect(p.getAttribute('aria-labelledby')).toBe('pop-title')
  })

  it('append-to portal 期间 title slot 桥接（跨 host 分配不断供），关闭移回宿主', () => {
    const el = mount({ open: '', 'append-to': 'body' })
    const rich = document.createElement('b')
    rich.setAttribute('slot', 'title')
    rich.textContent = '富标题'
    el.appendChild(rich)
    el.setAttribute('content', 'x') // 触发 update 桥接
    const host = portalHostFor(el)!
    expect(host.contains(rich)).toBe(true)
    const p =
      el.shadowRoot!.querySelector('[part="panel"]') ??
      document.querySelector<HTMLElement>('[data-oas-popover-portal]')?.shadowRoot?.querySelector('[part="panel"]')
    const slot = p!.querySelector<HTMLSlotElement>('slot[name="title"]')!
    expect(slot.assignedNodes()).toContain(rich)
    el.removeAttribute('open')
    expect(el.contains(rich)).toBe(true)
  })
})

// ============================================================================
// 能力增强（P1-P25，2026-09 批次）
// ============================================================================

/** 构造带 touches 的 touch 事件（happy-dom 不完整支持 Touch，挂数组兜底；同 context-menu 测试） */
function touchEvent(type: string, touches: Array<{ clientX: number; clientY: number }>): Event {
  const e = new Event(type, { bubbles: true, cancelable: true })
  Object.defineProperty(e, 'touches', { value: touches })
  return e
}

/** 非原生 button 锚点挂载（trigger-keys 默认值 / 幂等守卫场景：div 锚点不合成 click） */
function mountDivAnchor(attrs: Record<string, string> = {}): OASPopover {
  const el = new OASPopover()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  el.innerHTML = '<div tabindex="0">触发</div>'
  document.body.appendChild(el)
  mounted.push(el)
  return el
}

describe('OASPopover P1 触发元素 ARIA 关联', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => unmountAll())

  it('绑定时机：锚点同步 aria-haspopup="dialog"', () => {
    const el = mount()
    const btn = el.querySelector('button')!
    expect(btn.getAttribute('aria-haspopup')).toBe('dialog')
  })

  it('开/关时机：aria-expanded 随 open 同步，aria-controls 指向面板 id（文档唯一）', () => {
    const el = mount()
    const btn = el.querySelector('button')!
    el.setAttribute('open', '')
    const p = panelOf(el)
    expect(btn.getAttribute('aria-expanded')).toBe('true')
    expect(p.id).toMatch(/^oas-popover-panel-[0-9a-z]+$/)
    expect(btn.getAttribute('aria-controls')).toBe(p.id)
    el.removeAttribute('open')
    expect(btn.getAttribute('aria-expanded')).toBe('false')
    // 关闭后 aria-controls 保留指向（面板仍在 DOM，关联关系不变）
    expect(btn.getAttribute('aria-controls')).toBe(p.id)
  })

  it('多实例面板 id：同内容确定性一致（各自 shadow 内解析，无串扰）', () => {
    const a = mount()
    const b = mount()
    a.setAttribute('open', '')
    b.setAttribute('open', '')
    // 维护批 fix round：id 由 title/content 身份派生——同内容实例 id 一致（SSR 可复现）；
    // panel 恒在各自 shadow 内，id 相同无串扰
    expect(panelOf(a).id).toBe(panelOf(b).id)
  })

  it('不同内容的实例面板 id 不同（身份属性参与派生）', () => {
    const a = mount({ title: 'A 标题' })
    const b = mount({ title: 'B 标题' })
    a.setAttribute('open', '')
    b.setAttribute('open', '')
    expect(panelOf(a).id).not.toBe(panelOf(b).id)
  })

  it('virtual 模式不写触发元素 ARIA（宿主自管触发器）', () => {
    const el = mount({ virtual: '' })
    const btn = el.querySelector('button')!
    expect(btn.hasAttribute('aria-haspopup')).toBe(false)
    expect(btn.hasAttribute('aria-expanded')).toBe(false)
  })
})

describe('OASPopover P2 trigger-keys 默认 Enter/Space', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => unmountAll())

  it('未设置 trigger-keys：div 锚点 Enter / Space 默认切换开合', () => {
    const el = mountDivAnchor()
    const div = el.querySelector('div')!
    div.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
        cancelable: true,
      }),
    )
    expect(el.hasAttribute('open')).toBe(true)
    div.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
        cancelable: true,
      }),
    )
    expect(el.hasAttribute('open')).toBe(false)
    div.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: ' ',
        bubbles: true,
        cancelable: true,
      }),
    )
    expect(el.hasAttribute('open')).toBe(true)
  })

  it('未设置 trigger-keys：非 Enter/Space 按键不响应', () => {
    const el = mountDivAnchor()
    el.querySelector('div')!.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'a',
        bubbles: true,
        cancelable: true,
      }),
    )
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('幂等守卫：原生 button 锚点 keydown(Enter) 立即切换，同一次按键的合成 click 被吞没', () => {
    const el = mount() // 默认锚点 <button>，trigger 含 click
    const btn = el.querySelector('button')!
    // 模拟浏览器对 button Enter 的完整派发序列：keydown（preventDefault + toggle）→ 合成 click。
    // 守卫：keydown 已切换（open=true），随后同一次按键的合成 click 在时间窗内被吞没，不闪断
    btn.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
        cancelable: true,
      }),
    )
    expect(el.hasAttribute('open')).toBe(true)
    btn.click() // 同一次按键的合成 click → 吞没
    expect(el.hasAttribute('open')).toBe(true)
    // 第二轮：关闭方向同样单次切换
    btn.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
        cancelable: true,
      }),
    )
    expect(el.hasAttribute('open')).toBe(false)
    btn.click()
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('幂等守卫：Space 在 button 上同样单次切换（合成 click 吞没）', () => {
    const el = mount()
    const btn = el.querySelector('button')!
    btn.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: ' ',
        bubbles: true,
        cancelable: true,
      }),
    )
    expect(el.hasAttribute('open')).toBe(true)
    btn.click()
    expect(el.hasAttribute('open')).toBe(true)
  })

  it('时间窗外的独立 click 正常切换（守卫不误伤）', () => {
    const el = mount()
    const btn = el.querySelector('button')!
    btn.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
        cancelable: true,
      }),
    )
    expect(el.hasAttribute('open')).toBe(true)
    // 模拟时间窗外的一次全新 click（真实用户隔 350ms+ 的再次点击）
    ;(el as unknown as Record<string, number>).lastKeydownToggle = -1e6
    btn.click()
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('幂等守卫：trigger 不含 click 时 keydown 直接 toggle（无 click 路径可让位）', () => {
    const el = mount({ trigger: 'manual' })
    // trigger=manual：鼠标路径全关，但 trigger-keys 键盘路径仍可用（与现状语义一致）
    const btn = el.querySelector('button')!
    btn.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
        cancelable: true,
      }),
    )
    expect(el.hasAttribute('open')).toBe(true)
  })

  it('按键重复（e.repeat）不重复触发', () => {
    const el = mountDivAnchor()
    const div = el.querySelector('div')!
    div.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
        cancelable: true,
        repeat: true,
      }),
    )
    // repeat 的第一次 keydown 视为持续按住的重复事件，不触发
    expect(el.hasAttribute('open')).toBe(false)
    div.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
        cancelable: true,
      }),
    )
    expect(el.hasAttribute('open')).toBe(true)
    // 按住不放的后续 repeat 不把面板关掉
    div.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
        cancelable: true,
        repeat: true,
      }),
    )
    expect(el.hasAttribute('open')).toBe(true)
  })

  it('trigger-keys 可覆盖默认（设置后只响应指定键）', () => {
    const el = mountDivAnchor({ 'trigger-keys': 'F2' })
    const div = el.querySelector('div')!
    div.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
        cancelable: true,
      }),
    )
    expect(el.hasAttribute('open')).toBe(false)
    div.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'F2',
        bubbles: true,
        cancelable: true,
      }),
    )
    expect(el.hasAttribute('open')).toBe(true)
  })
})

describe('OASPopover P3 trap-focus 独立开关', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => unmountAll())

  it('trap-focus（无 modal）：Tab/Shift+Tab 在面板内循环，且不出现遮罩', () => {
    const el = mount({ open: '', 'trap-focus': '' })
    const a = document.createElement('button')
    a.setAttribute('slot', 'content')
    const b = document.createElement('button')
    b.setAttribute('slot', 'content')
    el.appendChild(a)
    el.appendChild(b)
    el.setAttribute('content', 'x') // 触发 update
    b.focus()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    expect(document.activeElement).toBe(a)
    a.focus()
    document.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Tab',
        shiftKey: true,
        bubbles: true,
      }),
    )
    expect(document.activeElement).toBe(b)
    expect(panelScope(el).querySelector('.backdrop')!.classList.contains('oas-show')).toBe(false)
  })

  it('trap-focus 关闭后解除陷阱', () => {
    const el = mount({ open: '', 'trap-focus': '' })
    const a = document.createElement('button')
    a.setAttribute('slot', 'content')
    el.appendChild(a)
    el.setAttribute('content', 'x')
    el.removeAttribute('open')
    const out = document.createElement('button')
    document.body.appendChild(out)
    out.focus()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    expect(document.activeElement).toBe(out) // 不再被拉回
  })

  it('modal + trap-focus 叠加幂等：陷阱只挂一份、关闭恰好解一次', () => {
    const el = mount({ open: '', modal: '', 'trap-focus': '' })
    const a = document.createElement('button')
    a.setAttribute('slot', 'content')
    el.appendChild(a)
    el.setAttribute('content', 'x') // open 期间二次 update 不重复挂
    const out = document.createElement('button')
    document.body.appendChild(out)
    out.focus()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    expect(document.activeElement).toBe(a)
    el.removeAttribute('open')
    out.focus()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    expect(document.activeElement).toBe(out)
  })

  it('默认（无 trap-focus 无 modal）：无焦点陷阱', () => {
    const el = mount({ open: '' })
    const out = document.createElement('button')
    document.body.appendChild(out)
    out.focus()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    expect(document.activeElement).toBe(out)
  })
})

describe('OASPopover P4 外点 / Esc 关闭开关', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => unmountAll())

  it('close-on-outside="false"：外部点击不关闭（默认 true 保持现行为）', () => {
    const el = mount({ open: '', 'close-on-outside': 'false' })
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(el.hasAttribute('open')).toBe(true)
    // 对照：默认外点关闭
    const other = mount({ open: '' })
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(other.hasAttribute('open')).toBe(false)
  })

  it('close-on-escape="false"：Esc 不关闭该层（默认 true 保持现行为）', async () => {
    const el = mount({ open: '', 'close-on-escape': 'false' })
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(el.hasAttribute('open')).toBe(true)
    const other = mount({ open: '' })
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await sleep(220)
    expect(other.hasAttribute('open')).toBe(false)
  })

  it('Esc 栈跳过禁 Esc 层：禁 Esc 的下层打开时，Esc 关闭的是栈内最近可关层', async () => {
    // 先开禁 Esc 层（栈底），再开普通层（栈顶）：Esc 只关普通层
    const muted = mount({ open: '', 'close-on-escape': 'false', title: 'm' })
    const normal = mount({ open: '', title: 'n' })
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await sleep(220)
    expect(normal.hasAttribute('open')).toBe(false)
    expect(muted.hasAttribute('open')).toBe(true)
    expect(panelOf(normal).getAttribute('aria-hidden')).toBe('true')
  })
})

describe('OASPopover P5 可取消 oas-before-close', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => unmountAll())

  /** 挂 preventDefault 拦截器，返回收集到的 source 列表 */
  function intercept(el: OASPopover): string[] {
    const sources: string[] = []
    el.addEventListener('oas-before-close', (e) => {
      sources.push((e as CustomEvent<{ source: string }>).detail.source)
      e.preventDefault()
    })
    return sources
  }

  it('事件 cancelable：preventDefault 后触发路径不关闭', async () => {
    const el = mount({ 'close-delay': '0' })
    const sources = intercept(el)
    const btn = el.querySelector('button')!
    btn.click() // 开
    expect(el.hasAttribute('open')).toBe(true)
    btn.click() // 关（trigger 路径，被拦）
    expect(el.hasAttribute('open')).toBe(true)
    expect(sources).toContain('trigger')
  })

  it('外点路径被拦截不关闭', () => {
    const el = mount({ open: '' })
    intercept(el)
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(el.hasAttribute('open')).toBe(true)
  })

  it('Esc 路径被拦截不关闭', () => {
    const el = mount({ open: '' })
    intercept(el)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(el.hasAttribute('open')).toBe(true)
  })

  it('关闭按钮 / 声明式关层 / backdrop 路径被拦截不关闭', () => {
    const el = mount({ open: '', closable: '', modal: '', title: 'x' })
    intercept(el)
    panelScope(el).querySelector<HTMLButtonElement>('[part="close"]')!.click()
    expect(el.hasAttribute('open')).toBe(true)
    const inner = document.createElement('button')
    inner.setAttribute('slot', 'content')
    inner.setAttribute('data-popover', 'close')
    el.appendChild(inner)
    inner.click()
    expect(el.hasAttribute('open')).toBe(true)
    panelScope(el).querySelector<HTMLElement>('.backdrop')!.click()
    expect(el.hasAttribute('open')).toBe(true)
  })

  it('auto-close 路径被拦截不关闭', async () => {
    const el = mount({ open: '', 'auto-close': '60' })
    intercept(el)
    await sleep(120)
    expect(el.hasAttribute('open')).toBe(true)
  })

  it('未拦截时正常关闭且 detail.source 正确（外点 = outside）', () => {
    const el = mount({ open: '' })
    const sources: string[] = []
    el.addEventListener('oas-before-close', (e) => sources.push((e as CustomEvent<{ source: string }>).detail.source))
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(el.hasAttribute('open')).toBe(false)
    expect(sources).toEqual(['outside'])
  })

  it('拦截与 P2 幂等守卫互斥场景：before-close 拦截后再次触发 Enter→click 走完整关闭流（仍被拦）', () => {
    const el = mount()
    const btn = el.querySelector('button')!
    intercept(el)
    btn.click() // 开
    btn.click() // 关被拦（source=trigger）
    expect(el.hasAttribute('open')).toBe(true)
    btn.click() // 此时 open 仍为 true → 再关（仍被拦，open 不震荡）
    expect(el.hasAttribute('open')).toBe(true)
  })
})

describe('OASPopover P6 size 尺寸变体', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => unmountAll())

  it('size 写 data-size，默认 medium', () => {
    const el = mount({ open: '' })
    expect(panelOf(el).getAttribute('data-size')).toBe('medium')
  })

  it('small / large 档位生效', () => {
    expect(panelOf(mount({ open: '', size: 'small' })).getAttribute('data-size')).toBe('small')
    expect(panelOf(mount({ open: '', size: 'large' })).getAttribute('data-size')).toBe('large')
  })

  it('非法值回落 medium', () => {
    expect(panelOf(mount({ open: '', size: 'huge' })).getAttribute('data-size')).toBe('medium')
  })

  it('尺寸档 CSS 规则走 token（padding / min-width / 字号分档）', () => {
    const css = readShadowStyleText(mount().shadowRoot!)
    expect(css).toMatch(/\.panel\[data-size='small'\]/)
    expect(css).toMatch(/\.panel\[data-size='large'\]/)
    expect(css).toMatch(/--oas-popover-padding/)
  })
})

describe('OASPopover P7 description 插槽', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => unmountAll())

  it('slot="description" 渲染且面板 aria-describedby 关联', () => {
    const el = mount({ open: '', title: 'x' })
    const desc = document.createElement('p')
    desc.setAttribute('slot', 'description')
    desc.textContent = '补充说明'
    el.appendChild(desc)
    el.setAttribute('content', 'x') // 触发 update
    const p = panelOf(el)
    const descBox = p.querySelector('[part="description"]')!
    // slot 分配判定（shadow 容器 textContent 不含分配内容）
    expect(descBox.querySelector<HTMLSlotElement>('slot[name="description"]')!.assignedNodes()).toContain(desc)
    expect(p.getAttribute('aria-describedby')).toBe(descBox.id)
  })

  it('无 description：不渲染关联、无 aria-describedby', () => {
    const el = mount({ open: '', title: 'x' })
    expect(panelOf(el).hasAttribute('aria-describedby')).toBe(false)
  })

  it('description 移除后 aria-describedby 同步摘除', async () => {
    const el = mount({ open: '', title: 'x' })
    const desc = document.createElement('p')
    desc.setAttribute('slot', 'description')
    desc.textContent = '说明'
    el.appendChild(desc)
    el.setAttribute('content', 'x')
    expect(panelOf(el).hasAttribute('aria-describedby')).toBe(true)
    desc.remove()
    await new Promise((r) => setTimeout(r, 0))
    expect(panelOf(el).hasAttribute('aria-describedby')).toBe(false)
  })
})

describe('OASPopover P8 面板 CSS 变量暴露', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => unmountAll())

  it('面板 bg/border/阴影/圆角/内边距变量走 --oas-popover-*（fallback token，dark 自动跟随）', () => {
    const css = readShadowStyleText(mount().shadowRoot!)
    expect(css).toMatch(/--pop-bg:\s*var\(--oas-popover-bg,\s*var\(--oas-color-bg\)\)/)
    expect(css).toMatch(/--pop-border:\s*var\(--oas-popover-border,\s*var\(--oas-color-border\)\)/)
    expect(css).toMatch(/box-shadow:\s*var\(--oas-popover-shadow,/)
    expect(css).toMatch(/border-radius:\s*var\(--oas-popover-radius,\s*var\(--oas-radius-md\)\)/)
    expect(css).toMatch(/padding:\s*var\(--oas-popover-padding,/)
    expect(css).toMatch(/min-width:\s*var\(--oas-popover-min-width,/)
  })
})

describe('OASPopover P9 available-height / P10 scrollable', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => unmountAll())

  it('available-height：面板 max-height 约束为视口剩余空间（主轴方向）', () => {
    const el = mount({ open: '', 'available-height': '', placement: 'bottom' })
    const p = panelOf(el)
    stubPanelRect(p, 200, 60)
    stubRect(el.querySelector('button')!, {
      left: 400,
      top: 300,
      width: 80,
      height: 32,
    })
    setViewport(1280, 800)
    el.setAttribute('content', 'x')
    // 底部剩余：800 - (300+32) - 8(gap) - 4(pad) = 456
    expect(p.style.maxHeight).toBe('456px')
  })

  it('available-height：top 向按锚点上方剩余空间', () => {
    const el = mount({ open: '', 'available-height': '', placement: 'top' })
    const p = panelOf(el)
    stubPanelRect(p, 200, 60)
    stubRect(el.querySelector('button')!, {
      left: 400,
      top: 300,
      width: 80,
      height: 32,
    })
    setViewport(1280, 800)
    el.setAttribute('content', 'x')
    // 上方剩余：300 - 8 - 4 = 288
    expect(p.style.maxHeight).toBe('288px')
  })

  it('available-height 未开启：不写 max-height（现行为不变）', () => {
    const el = mount({ open: '', placement: 'bottom' })
    const p = panelOf(el)
    stubPanelRect(p, 200, 60)
    stubRect(el.querySelector('button')!, {
      left: 400,
      top: 300,
      width: 80,
      height: 32,
    })
    setViewport(1280, 800)
    el.setAttribute('content', 'x')
    expect(p.style.maxHeight).toBe('')
  })

  it('scrollable：面板挂 data-scrollable，CSS 走 body 区滚动（head/foot 固定）', () => {
    const el = mount({ open: '', scrollable: '', placement: 'bottom' })
    const p = panelOf(el)
    expect(p.hasAttribute('data-scrollable')).toBe(true)
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toMatch(/\.panel\[data-scrollable\][\s\S]*?overflow-y:\s*auto/)
  })

  it('scrollable 单独开启：max-height 兜底视口约束（滚动有界）', () => {
    const el = mount({ open: '', scrollable: '', placement: 'bottom' })
    const p = panelOf(el)
    stubPanelRect(p, 200, 60)
    stubRect(el.querySelector('button')!, {
      left: 400,
      top: 300,
      width: 80,
      height: 32,
    })
    setViewport(1280, 800)
    el.setAttribute('content', 'x')
    expect(p.style.maxHeight).toBe('456px')
  })
})

describe('OASPopover P11 header / footer 插槽', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => unmountAll())

  it('slot="header" 有内容时接管头部（title 兜底隐藏）', () => {
    const el = mount({ open: '', title: '属性标题' })
    const header = document.createElement('div')
    header.setAttribute('slot', 'header')
    header.textContent = '自定义头部'
    el.appendChild(header)
    el.setAttribute('content', 'x')
    const p = panelOf(el)
    const headerSlot = p.querySelector<HTMLSlotElement>('slot[name="header"]')!
    expect(headerSlot.assignedNodes()).toContain(header)
    expect(p.querySelector<HTMLElement>('.title-text')!.hidden).toBe(true)
  })

  it('slot="footer" 有内容时显示 foot 区，无内容不显示', () => {
    const el = mount({ open: '' })
    el.setAttribute('content', 'x')
    const p = panelOf(el)
    const foot = p.querySelector<HTMLElement>('[part="foot"]')!
    expect(foot.classList.contains('oas-empty')).toBe(true)
    const footer = document.createElement('div')
    footer.setAttribute('slot', 'footer')
    footer.textContent = '底部操作'
    el.appendChild(footer)
    el.setAttribute('content', 'y')
    expect(foot.classList.contains('oas-empty')).toBe(false)
    expect(foot.querySelector<HTMLSlotElement>('slot[name="footer"]')!.assignedNodes()).toContain(footer)
  })

  it('header/footer 与 title/content 并存（互不挤占）', () => {
    const el = mount({ open: '', title: 'T', content: 'C' })
    el.innerHTML = '<button>触发</button><div slot="header">H</div><div slot="footer">F</div>'
    el.setAttribute('open', '')
    const p = panelOf(el)
    expect(p.querySelector<HTMLSlotElement>('slot[name="header"]')!.assignedNodes().length).toBe(1)
    expect(p.querySelector('[part="content"]')!.textContent).toBe('C')
    expect(p.querySelector<HTMLSlotElement>('slot[name="footer"]')!.assignedNodes().length).toBe(1)
  })
})

describe('OASPopover P13 final-focus（关闭后焦点归还目标）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => unmountAll())

  it('final-focus 选择器：Esc 关闭后焦点到指定元素（非触发元素）', () => {
    const other = document.createElement('button')
    other.id = 'pop-final-target'
    document.body.appendChild(other)
    const el = mount({ open: '', 'final-focus': '#pop-final-target' })
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(document.activeElement).toBe(other)
  })

  it('finalFocusEl property 优先于 final-focus 选择器与触发元素', () => {
    const viaProp = document.createElement('button')
    viaProp.id = 'pop-final-prop'
    document.body.appendChild(viaProp)
    const el = mount({ open: '', 'final-focus': '#pop-final-prop' })
    const viaAttr = document.createElement('button')
    viaAttr.id = 'pop-final-attr'
    document.body.appendChild(viaAttr)
    el.setAttribute('final-focus', '#pop-final-attr')
    el.finalFocusEl = viaProp
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(document.activeElement).toBe(viaProp)
  })

  it('未配置时维持现行为：归还触发元素', () => {
    const el = mount({ open: '' })
    const trigger = el.querySelector('button')!
    trigger.focus()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(document.activeElement).toBe(trigger)
  })
})

describe('OASPopover P14 close-on-scroll', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => unmountAll())

  it('close-on-scroll：打开期间页面滚动即关闭（默认关闭，现行为是跟随重定位）', async () => {
    const el = mount({ open: '', 'close-on-scroll': '', placement: 'bottom' })
    const p = panelOf(el)
    stubPanelRect(p, 200, 60)
    stubRect(el.querySelector('button')!, {
      left: 400,
      top: 300,
      width: 80,
      height: 32,
    })
    setViewport(1280, 800)
    el.setAttribute('content', 'x')
    setScrollY(300)
    window.dispatchEvent(new Event('scroll'))
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('默认（未开启）：滚动不关闭，跟随重定位（现行为回归）', async () => {
    const el = mount({ open: '', placement: 'bottom' })
    const p = panelOf(el)
    stubPanelRect(p, 200, 60)
    stubRect(el.querySelector('button')!, {
      left: 400,
      top: 300,
      width: 80,
      height: 32,
    })
    setViewport(1280, 800)
    el.setAttribute('content', 'x')
    setScrollY(300)
    window.dispatchEvent(new Event('scroll'))
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))
    expect(el.hasAttribute('open')).toBe(true)
  })
})

describe('OASPopover P15 hide-empty（无内容隐藏面板）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => unmountAll())

  it('无 title/content/slot 内容：触发路径不打开（open 属性不挂）', () => {
    const el = mount({ 'hide-empty': '' })
    el.querySelector('button')!.click()
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('受控强开：面板保持隐藏（aria-hidden=true，无空白面板）', () => {
    const el = mount({ open: '', 'hide-empty': '' })
    expect(panelOf(el).getAttribute('aria-hidden')).toBe('true')
  })

  it('有内容正常打开（title 或 content 任一即可）', () => {
    const a = mount({ 'hide-empty': '', title: 'x' })
    a.querySelector('button')!.click()
    expect(panelOf(a).getAttribute('aria-hidden')).toBe('false')
    const b = mount({ 'hide-empty': '', content: 'x' })
    b.querySelector('button')!.click()
    expect(panelOf(b).getAttribute('aria-hidden')).toBe('false')
  })

  it('slot 内容（content/header/footer/description）也算有内容', () => {
    const el = mount({ 'hide-empty': '' })
    const s = document.createElement('div')
    s.setAttribute('slot', 'content')
    s.textContent = 'x'
    el.appendChild(s)
    el.querySelector('button')!.click()
    expect(el.hasAttribute('open')).toBe(true)
  })
})

describe('OASPopover P18 sticky（关闭位粘滞三档）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => unmountAll())

  it('默认 partial：滚动跟随重定位（现行为不变）', async () => {
    const el = mount({ open: '', placement: 'bottom' })
    const p = panelOf(el)
    stubPanelRect(p, 200, 60)
    stubRect(el.querySelector('button')!, {
      left: 400,
      top: 300,
      width: 80,
      height: 32,
    })
    setViewport(1280, 800)
    el.setAttribute('content', 'x')
    expect(p.style.top).toBe('340px')
    stubRect(el.querySelector('button')!, {
      left: 400,
      top: 250,
      width: 80,
      height: 32,
    })
    setScrollY(300)
    window.dispatchEvent(new Event('scroll'))
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))
    expect(p.style.top).toBe('290px')
  })

  it('sticky="off"：滚动不跟随（面板原地不动）', async () => {
    const el = mount({ open: '', sticky: 'off', placement: 'bottom' })
    const p = panelOf(el)
    stubPanelRect(p, 200, 60)
    stubRect(el.querySelector('button')!, {
      left: 400,
      top: 300,
      width: 80,
      height: 32,
    })
    setViewport(1280, 800)
    el.setAttribute('content', 'x')
    expect(p.style.top).toBe('340px')
    stubRect(el.querySelector('button')!, {
      left: 400,
      top: 250,
      width: 80,
      height: 32,
    })
    setScrollY(300)
    window.dispatchEvent(new Event('scroll'))
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))
    expect(p.style.top).toBe('340px')
  })

  it('sticky="off" + close-on-scroll：两属性正交——滚动即关闭，不被 sticky=off 吞掉', async () => {
    const el = mount({ open: '', sticky: 'off', 'close-on-scroll': '', placement: 'bottom' })
    const p = panelOf(el)
    stubPanelRect(p, 200, 60)
    stubRect(el.querySelector('button')!, {
      left: 400,
      top: 300,
      width: 80,
      height: 32,
    })
    setViewport(1280, 800)
    el.setAttribute('content', 'x')
    expect(el.hasAttribute('open')).toBe(true)
    setScrollY(300)
    window.dispatchEvent(new Event('scroll'))
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))
    expect(el.hasAttribute('open'), 'sticky=off 只关跟随重定位，不应吞掉 close-on-scroll').toBe(false)
  })

  it('sticky="off" + close-on-scroll：resize 只刷新快照不重定位（sticky=off 不跟随重定位）', async () => {
    const el = mount({ open: '', sticky: 'off', 'close-on-scroll': '', placement: 'bottom' })
    const p = panelOf(el)
    stubPanelRect(p, 200, 60)
    const anchor = el.querySelector('button')!
    stubRect(anchor, { left: 400, top: 300, width: 80, height: 32 })
    setViewport(1280, 800)
    el.setAttribute('content', 'x')
    expect(p.style.top).toBe('340px')
    stubRect(anchor, { left: 400, top: 250, width: 80, height: 32 })
    // 只 spy scheduleScrollWork 所在的 rAF 通道：happy-dom 的 window resize 会同步触发所有
    // MediaQueryList change（含 contextmenu 能力断点刷新 update → position），与滚动跟随无关
    const withPosition = el as unknown as { position: () => void }
    const origPos = withPosition.position.bind(el)
    let posCalls = 0
    withPosition.position = () => {
      posCalls++
      origPos()
    }
    window.dispatchEvent(new Event('resize'))
    const syncCalls = posCalls
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))
    expect(posCalls, 'sticky=off 下 resize 的 rAF 通道不应触发重定位').toBe(syncCalls)
    expect(el.hasAttribute('open'), 'resize 不触发 close-on-scroll').toBe(true)
  })

  it('sticky="off" + close-on-scroll：scrollY 不变、仅 vv 几何变化触发 scroll 时不重定位也不关闭', async () => {
    const vv = stubVvViewport({ width: 800, height: 700, offsetLeft: 0, offsetTop: 0 })
    try {
      setViewport(1280, 800)
      const el = mount({ open: '', sticky: 'off', 'close-on-scroll': '', placement: 'bottom' })
      const p = panelOf(el)
      stubPanelRect(p, 200, 60)
      const anchor = el.querySelector('button')!
      stubRect(anchor, { left: 400, top: 300, width: 80, height: 32 })
      setScrollY(0)
      el.setAttribute('content', 'x')
      expect(p.style.top).toBe('340px')

      // 锚点移动（一旦误调 position 就会改写 top）；scrollY 保持 0，仅 vv 触发 scroll（iOS 键盘推起通道）
      stubRect(anchor, { left: 400, top: 250, width: 80, height: 32 })
      const withPosition = el as unknown as { position: () => void }
      const origPos = withPosition.position.bind(el)
      let posCalls = 0
      withPosition.position = () => {
        posCalls++
        origPos()
      }
      vv.mutate({ offsetTop: 120, height: 480 }, 'scroll')
      await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))
      expect(posCalls, 'sticky=off 下 scroll 通道的 vv 几何变化不得触发重定位').toBe(0)
      expect(p.style.top, 'sticky=off 面板保持原位').toBe('340px')
      expect(el.hasAttribute('open'), 'scrollY 未变（非用户滚动）不得触发 close-on-scroll').toBe(true)
    } finally {
      vv.restore()
    }
  })

  it('sticky="off"（无 close-on-scroll）：不挂 scroll/resize 监听；close-on-scroll 动态增删即时挂摘', async () => {
    const addSpy = vi.spyOn(window, 'addEventListener')
    const removeSpy = vi.spyOn(window, 'removeEventListener')
    try {
      const el = mount({ open: '', sticky: 'off', placement: 'bottom' })
      const p = panelOf(el)
      stubPanelRect(p, 200, 60)
      const anchor = el.querySelector('button')!
      stubRect(anchor, { left: 400, top: 300, width: 80, height: 32 })
      setViewport(1280, 800)
      el.setAttribute('content', 'x')
      expect(p.style.top).toBe('340px')
      const scrollAdds = () => addSpy.mock.calls.filter(([type]) => type === 'scroll').length
      const resizeAdds = () => addSpy.mock.calls.filter(([type]) => type === 'resize').length
      expect(scrollAdds(), 'sticky=off 且无 close-on-scroll 不应挂 scroll 监听').toBe(0)
      expect(resizeAdds(), 'sticky=off 且无 close-on-scroll 不应挂 resize 监听').toBe(0)

      // 动态加 close-on-scroll：即时挂监听，真实滚动即关闭
      el.setAttribute('close-on-scroll', '')
      expect(scrollAdds(), '动态加 close-on-scroll 应立即挂一次 scroll 监听').toBe(1)
      setScrollY(300)
      window.dispatchEvent(new Event('scroll'))
      await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))
      expect(el.hasAttribute('open')).toBe(false)
      expect(
        removeSpy.mock.calls.some(([type]) => type === 'scroll'),
        '关闭时应摘除 scroll 监听',
      ).toBe(true)

      // 重开（仍 sticky=off + close-on-scroll）→ 动态摘 close-on-scroll：监听即时摘除，滚动不关闭不重定位
      el.setAttribute('open', '')
      expect(el.hasAttribute('open')).toBe(true)
      el.removeAttribute('close-on-scroll')
      stubRect(anchor, { left: 400, top: 250, width: 80, height: 32 })
      setScrollY(500)
      window.dispatchEvent(new Event('scroll'))
      await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))
      expect(el.hasAttribute('open'), '摘掉 close-on-scroll 后滚动不应关闭').toBe(true)
      expect(p.style.top, 'sticky=off 下滚动不应重定位').toBe('340px')
    } finally {
      addSpy.mockRestore()
      removeSpy.mockRestore()
    }
  })

  it('sticky="always"：锚点滚出视口后面板贴视口边缘不消失', async () => {
    const el = mount({ open: '', sticky: 'always', placement: 'bottom' })
    const p = panelOf(el)
    stubPanelRect(p, 200, 60)
    stubRect(el.querySelector('button')!, {
      left: 400,
      top: 300,
      width: 80,
      height: 32,
    })
    setViewport(1280, 800)
    el.setAttribute('content', 'x')
    expect(p.style.top).toBe('340px')
    // 锚点滚出视口底：面板贴视口（clamp 到 800-60-4=736 内）
    stubRect(el.querySelector('button')!, {
      left: 400,
      top: 900,
      width: 80,
      height: 32,
    })
    setScrollY(300)
    window.dispatchEvent(new Event('scroll'))
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))
    expect(p.hidden).toBe(false)
    expect(parseFloat(p.style.top)).toBeLessThanOrEqual(736)
  })

  it('sticky="always" + hide-when-detached：always 优先，锚点滚出不隐藏', async () => {
    const el = mount({
      open: '',
      sticky: 'always',
      'hide-when-detached': '',
      placement: 'bottom',
    })
    const p = panelOf(el)
    stubPanelRect(p, 200, 60)
    stubRect(el.querySelector('button')!, {
      left: 400,
      top: 300,
      width: 80,
      height: 32,
    })
    setViewport(1280, 800)
    el.setAttribute('content', 'x')
    stubRect(el.querySelector('button')!, {
      left: 400,
      top: 900,
      width: 80,
      height: 32,
    })
    setScrollY(300)
    window.dispatchEvent(new Event('scroll'))
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))
    expect(p.hidden).toBe(false)
  })

  it('sticky="always" 打开瞬间就贴边：打开时锚点已脱离视口，面板直接贴视口边缘', () => {
    const el = mount({ sticky: 'always', placement: 'bottom' })
    const p = panelOf(el)
    stubPanelRect(p, 200, 60)
    stubRect(el.querySelector('button')!, {
      left: 400,
      top: 900,
      width: 80,
      height: 32,
    })
    setViewport(1280, 800)
    el.setAttribute('open', '')
    expect(p.hidden).toBe(false)
    expect(parseFloat(p.style.top)).toBeLessThanOrEqual(736)
  })
})

describe('OASPopover P20 contextmenu 光标定位 + 触屏长按', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => unmountAll())

  it('contextmenu 触发：面板定位到光标坐标（非锚点矩形）', () => {
    const el = mount({ trigger: 'contextmenu', placement: 'right' })
    const p = panelOf(el)
    stubPanelRect(p, 200, 60)
    stubRect(el.querySelector('button')!, {
      left: 400,
      top: 300,
      width: 80,
      height: 32,
    })
    setViewport(1280, 800)
    el.querySelector('button')!.dispatchEvent(
      new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        clientX: 600,
        clientY: 200,
      }),
    )
    expect(el.hasAttribute('open')).toBe(true)
    expect(p.getAttribute('data-placement')).toBe('right')
    // 光标 (600,200)：left = 600 + 8 = 608、top = 200 - 30 = 170（按光标点而非锚点中心）
    expect(p.style.left).toBe('608px')
    expect(p.style.top).toBe('170px')
  })

  it('contextmenu 光标定位后滚动重定位回到锚点（光标点无滚动语义）', async () => {
    const el = mount({ trigger: 'contextmenu', placement: 'right' })
    const p = panelOf(el)
    stubPanelRect(p, 200, 60)
    const btn = el.querySelector('button')!
    stubRect(btn, { left: 400, top: 300, width: 80, height: 32 })
    setViewport(1280, 800)
    btn.dispatchEvent(
      new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        clientX: 600,
        clientY: 200,
      }),
    )
    expect(p.style.left).toBe('608px')
    // 滚动：锚点上移 50 → 回到锚点定位：left = 480 + 8 = 488、top = 锚点中心 266 - 30 = 236
    stubRect(btn, { left: 400, top: 250, width: 80, height: 32 })
    setScrollY(300)
    window.dispatchEvent(new Event('scroll'))
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))
    expect(p.style.left).toBe('488px')
    expect(p.style.top).toBe('236px')
  })

  it('click 触发（无 contextmenu）：打开仍按锚点定位（现行为不变）', () => {
    const el = mount({ placement: 'right' })
    const p = panelOf(el)
    stubPanelRect(p, 200, 60)
    stubRect(el.querySelector('button')!, {
      left: 400,
      top: 300,
      width: 80,
      height: 32,
    })
    setViewport(1280, 800)
    el.querySelector('button')!.click()
    expect(p.style.left).toBe('488px')
    expect(p.style.top).toBe('286px') // 锚点中心 316 - 30
  })

  it('滞留 scroll 事件防御：scrollY 未变（打开前滚动的异步派发）不重定位，光标定位不被锚点覆盖', async () => {
    // 真实浏览器实测竞态：scrollIntoViewIfNeeded 滚动后立即触发打开，scroll 事件 task
    // 异步派发晚于打开执行——若不防御会把 contextmenu 光标定位覆盖回锚点定位
    const el = mount({ trigger: 'contextmenu', placement: 'right' })
    const p = panelOf(el)
    stubPanelRect(p, 200, 60)
    stubRect(el.querySelector('button')!, {
      left: 400,
      top: 300,
      width: 80,
      height: 32,
    })
    setViewport(1280, 800)
    el.querySelector('button')!.dispatchEvent(
      new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        clientX: 600,
        clientY: 200,
      }),
    )
    expect(p.style.left).toBe('608px')
    // 打开后到达的滞留 scroll（scrollY 与打开瞬间相同 → 无有效滚动）
    window.dispatchEvent(new Event('scroll'))
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))
    expect(p.style.left).toBe('608px')
    expect(p.style.top).toBe('170px')
  })

  it('触屏长按（trigger 含 contextmenu）：默认 500ms 打开并定位到触点', async () => {
    const el = mount({ trigger: 'contextmenu', placement: 'right' })
    const p = panelOf(el)
    stubPanelRect(p, 200, 60)
    stubRect(el.querySelector('button')!, {
      left: 400,
      top: 300,
      width: 80,
      height: 32,
    })
    setViewport(1280, 800)
    const btn = el.querySelector('button')!
    btn.dispatchEvent(touchEvent('touchstart', [{ clientX: 300, clientY: 120 }]))
    await sleep(80)
    expect(el.hasAttribute('open')).toBe(false) // 未到 500ms
    await sleep(480)
    expect(el.hasAttribute('open')).toBe(true)
    expect(p.style.left).toBe('308px') // 300 + 8
    expect(p.style.top).toBe('90px') // 120 - 30
  })

  it('触屏滑动超过阈值取消长按（滚动手势）', async () => {
    const el = mount({ trigger: 'contextmenu', placement: 'right' })
    const btn = el.querySelector('button')!
    btn.dispatchEvent(touchEvent('touchstart', [{ clientX: 100, clientY: 90 }]))
    await sleep(60)
    btn.dispatchEvent(touchEvent('touchmove', [{ clientX: 160, clientY: 95 }]))
    await sleep(520)
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('触屏提前抬起取消长按', async () => {
    const el = mount({ trigger: 'contextmenu', placement: 'right' })
    const btn = el.querySelector('button')!
    btn.dispatchEvent(touchEvent('touchstart', [{ clientX: 100, clientY: 90 }]))
    await sleep(60)
    btn.dispatchEvent(touchEvent('touchend', []))
    await sleep(520)
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('trigger 不含 contextmenu：长按不触发', async () => {
    const el = mount({ placement: 'right' })
    const btn = el.querySelector('button')!
    btn.dispatchEvent(touchEvent('touchstart', [{ clientX: 100, clientY: 90 }]))
    await sleep(560)
    expect(el.hasAttribute('open')).toBe(false)
  })
})

describe('OASPopover P21 dismiss-on-select', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => unmountAll())

  it('dismiss-on-select：面板内点击（slot 内容）即关闭', () => {
    const el = mount({ open: '', 'dismiss-on-select': '' })
    const inner = document.createElement('button')
    inner.setAttribute('slot', 'content')
    inner.textContent = '选项 A'
    el.appendChild(inner)
    el.setAttribute('content', 'x')
    inner.click()
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('未开启：面板内点击不关闭（现行为）', () => {
    const el = mount({ open: '' })
    const inner = document.createElement('button')
    inner.setAttribute('slot', 'content')
    el.appendChild(inner)
    el.setAttribute('content', 'x')
    inner.click()
    expect(el.hasAttribute('open')).toBe(true)
  })

  it('dismiss-on-select 与 oas-before-close 汇聚：面板内点击的关闭可被拦截', () => {
    const el = mount({ open: '', 'dismiss-on-select': '' })
    el.addEventListener('oas-before-close', (e) => e.preventDefault())
    const inner = document.createElement('button')
    inner.setAttribute('slot', 'content')
    el.appendChild(inner)
    el.setAttribute('content', 'x')
    inner.click()
    expect(el.hasAttribute('open')).toBe(true)
  })

  it('dismiss-on-select：触发元素点击（默认 slot）不触发 dismiss（点开即关防御）', () => {
    const el = mount({ 'dismiss-on-select': '' })
    const trigger = el.querySelector('button')!
    trigger.click() // 打开（同一次 click 冒泡到 host 不得触发 dismiss）
    expect(el.hasAttribute('open')).toBe(true)
    // 打开后再点触发元素（toggle 关闭路径，dismiss 不抢先/不叠加）
    trigger.click()
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('dismiss-on-select：面板 shadow 内点击（含关闭按钮）也走 dismiss 汇聚', () => {
    const el = mount({
      open: '',
      'dismiss-on-select': '',
      closable: '',
      title: 'x',
    })
    panelScope(el).querySelector<HTMLButtonElement>('[part="close"]')!.click()
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('关闭按钮在 dismiss-on-select 下照常关闭（幂等）', () => {
    const el = mount({
      open: '',
      'dismiss-on-select': '',
      closable: '',
      title: 'x',
    })
    panelScope(el).querySelector<HTMLButtonElement>('[part="close"]')!.click()
    expect(el.hasAttribute('open')).toBe(false)
  })
})

describe('OASPopover P22 destroy-on-hide（关闭后销毁内容）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => unmountAll())

  it('关闭后卸载面板内容：content 文本清空、slot 节点暂存不可见', async () => {
    const el = mount({ 'destroy-on-hide': '', title: 'T' })
    const inner = document.createElement('button')
    inner.setAttribute('slot', 'content')
    inner.textContent = '面板按钮'
    el.appendChild(inner)
    el.querySelector('button')!.click() // 开
    const p = panelOf(el)
    expect(p.querySelector<HTMLSlotElement>('slot[name="content"]')!.assignedNodes()).toContain(inner)
    el.removeAttribute('open')
    await sleep(20)
    // 关闭后：slot 节点仍在宿主（宿主资产不删）但脱离面板分配（移入暂存区不可见）
    expect(el.contains(inner)).toBe(true)
    expect(p.querySelector<HTMLSlotElement>('slot[name="content"]')!.assignedNodes()).not.toContain(inner)
    expect(inner.hidden).toBe(true)
  })

  it('重开后内容重新挂载（slot 分配恢复、content 属性文本重写）', async () => {
    const el = mount({
      'destroy-on-hide': '',
      title: 'T',
      content: '文本内容',
    })
    const inner = document.createElement('button')
    inner.setAttribute('slot', 'content')
    inner.textContent = '面板按钮'
    el.appendChild(inner)
    el.querySelector('button')!.click()
    const p = panelOf(el)
    el.removeAttribute('open')
    await sleep(20)
    el.setAttribute('open', '')
    expect(p.querySelector<HTMLSlotElement>('slot[name="content"]')!.assignedNodes()).toContain(inner)
    expect(inner.hidden).toBe(false)
    // content 属性是声明式 API：重开照常写入（销毁的是 DOM 呈现，不是宿主声明）
    expect(p.querySelector('[part="content"]')!.textContent).toBe('文本内容')
  })

  it('未开启：关闭后内容保留（冻结语义现行为）', () => {
    const el = mount({ open: '', title: 'T', content: 'C' })
    el.removeAttribute('open')
    expect(panelOf(el).querySelector('[part="content"]')!.textContent).toBe('C')
  })
})

describe('OASPopover P15×P22 hide-empty × destroy-on-hide（关闭后再开）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => unmountAll())

  it('hide-empty + destroy-on-hide + 命名 slot：点击开 → 点击关 → 再点击正常重开', () => {
    const el = mount({ 'hide-empty': '', 'destroy-on-hide': '' })
    const inner = document.createElement('div')
    inner.setAttribute('slot', 'content')
    inner.textContent = '面板内容'
    el.appendChild(inner)
    const trigger = el.querySelector('button')!
    trigger.click() // 开
    expect(el.hasAttribute('open')).toBe(true)
    trigger.click() // 关（destroy-on-hide 暂存 slot 节点：改名 + hidden）
    expect(el.hasAttribute('open')).toBe(false)
    expect(inner.hidden, '前置：关闭后 slot 节点已暂存不可见').toBe(true)
    trigger.click() // 再开：requestOpen 判空须把暂存节点算作内容，否则永远无法重开
    expect(el.hasAttribute('open'), '关闭后再次点击应正常重开').toBe(true)
    expect(inner.hidden, '重开后暂存节点恢复挂载').toBe(false)
  })

  it('hide-empty + destroy-on-hide：空 footer 暂存 + 关闭态清空唯一内容 → 再点仍判空拦截不开', () => {
    const el = mount({ 'hide-empty': '', 'destroy-on-hide': '', content: '真实内容' })
    const footer = document.createElement('div')
    footer.setAttribute('slot', 'footer')
    el.appendChild(footer)
    const trigger = el.querySelector('button')!
    trigger.click() // 开
    expect(el.hasAttribute('open'), '前置：content 属性有内容可开').toBe(true)
    trigger.click() // 关（空 footer 同样被打上暂存标记）
    expect(el.hasAttribute('open')).toBe(false)
    expect(footer.hasAttribute('data-oas-popover-stash'), '前置：空 footer 已带暂存标记').toBe(true)
    el.setAttribute('content', '') // 关闭态清空唯一真实内容
    trigger.click() // 再点
    expect(el.hasAttribute('open'), '暂存标记存在但子树无真实内容：不得再弹空白面板').toBe(false)
  })

  it('hide-empty + destroy-on-hide + append-to=body：portal 搬回宿主后点击正常重开', async () => {
    const el = mount({ 'hide-empty': '', 'destroy-on-hide': '', 'append-to': 'body' })
    const inner = document.createElement('div')
    inner.setAttribute('slot', 'content')
    inner.textContent = '面板内容'
    el.appendChild(inner)
    const trigger = el.querySelector('button')!
    trigger.click() // 开
    await sleep(20)
    expect(el.hasAttribute('open')).toBe(true)
    trigger.click() // 关
    await sleep(20)
    expect(el.hasAttribute('open')).toBe(false)
    const stashed = el.querySelector<HTMLElement>('[data-oas-popover-stash]')
    expect(
      stashed?.getAttribute('data-oas-popover-stash'),
      'append-to 关闭后节点带暂存标记（宿主/portal 宿主双 scope 暂存）',
    ).toBe('content')
    expect(stashed?.getAttribute('slot'), '暂存节点 slot 名已改写脱离面板分配').toBe('oas-popover-stash')
    expect(stashed?.hidden, '暂存节点不可见').toBe(true)
    trigger.click() // 再开
    await sleep(20)
    expect(el.hasAttribute('open'), 'append-to 关闭后再次点击应正常重开').toBe(true)
  })
})

describe('OASPopover P15 hide-empty 内容判据（void 元素 / template / 空白）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => unmountAll())

  it('<img> 直挂命名 slot（无文本 void 可渲染元素）：视为有内容可打开', () => {
    const el = mount({ 'hide-empty': '' })
    const img = document.createElement('img')
    img.setAttribute('slot', 'content')
    el.appendChild(img)
    el.querySelector('button')!.click()
    expect(el.hasAttribute('open'), 'img 直挂命名 slot 应打开（不套 div 也算内容）').toBe(true)
  })

  it('<input> 直挂命名 slot（无文本表控元素）：视为有内容可打开', () => {
    const el = mount({ 'hide-empty': '' })
    const input = document.createElement('input')
    input.setAttribute('slot', 'content')
    el.appendChild(input)
    el.querySelector('button')!.click()
    expect(el.hasAttribute('open'), 'input 直挂命名 slot 应打开').toBe(true)
  })

  it('空容器 <div slot="content"></div> 仍判空拦截（空包裹节点不弹空白面板）', () => {
    const el = mount({ 'hide-empty': '' })
    const empty = document.createElement('div')
    empty.setAttribute('slot', 'content')
    el.appendChild(empty)
    el.querySelector('button')!.click()
    expect(el.hasAttribute('open'), '完全空的容器不构成内容（既有契约）').toBe(false)
  })

  it('<span slot="content"> </span>（仅空白文本）仍判空拦截', () => {
    const el = mount({ 'hide-empty': '' })
    const span = document.createElement('span')
    span.setAttribute('slot', 'content')
    span.textContent = '   '
    el.appendChild(span)
    el.querySelector('button')!.click()
    expect(el.hasAttribute('open'), '空白文本容器不构成内容').toBe(false)
  })

  it('<div slot="content"><img></div>（容器含 void 子元素）视为有内容可打开', () => {
    const el = mount({ 'hide-empty': '' })
    const box = document.createElement('div')
    box.setAttribute('slot', 'content')
    box.appendChild(document.createElement('img'))
    el.appendChild(box)
    el.querySelector('button')!.click()
    expect(el.hasAttribute('open'), '容器内的 img 构成可渲染内容').toBe(true)
  })

  it('裸空白文本节点仍判空拦截（无元素直挂不构成内容）', () => {
    const el = mount({ 'hide-empty': '' })
    el.appendChild(document.createTextNode('   '))
    el.querySelector('button')!.click()
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('<template slot="content"> 仍判空拦截（模板不是可渲染内容）', () => {
    const el = mount({ 'hide-empty': '' })
    const tpl = document.createElement('template')
    tpl.setAttribute('slot', 'content')
    tpl.innerHTML = '<span>模板内容</span>'
    el.appendChild(tpl)
    el.querySelector('button')!.click()
    expect(el.hasAttribute('open'), 'template 直挂命名 slot 不构成内容').toBe(false)
  })

  it('<div slot="content"><!-- 占位 --></div>（仅注释节点）仍判空拦截', () => {
    const el = mount({ 'hide-empty': '' })
    const box = document.createElement('div')
    box.setAttribute('slot', 'content')
    box.innerHTML = '<!-- 占位 -->'
    el.appendChild(box)
    el.querySelector('button')!.click()
    expect(el.hasAttribute('open'), '注释节点（含 Vue SSR fragment 锚点 <!--[--><!--]-->）不是可见内容').toBe(false)
  })

  it('<div slot="content"><oas-icon name="info"></oas-icon></div>（容器包裹 shadow 自渲染自定义元素）视为有内容可打开', () => {
    const el = mount({ 'hide-empty': '' })
    const box = document.createElement('div')
    box.setAttribute('slot', 'content')
    const icon = document.createElement('oas-icon')
    icon.setAttribute('name', 'info')
    box.appendChild(icon)
    el.appendChild(box)
    el.querySelector('button')!.click()
    expect(el.hasAttribute('open'), '自定义元素在自身 shadow 渲染（light DOM 无子节点）算内容').toBe(true)
  })

  it('<oas-icon slot="content"> 直挂命名 slot：视为有内容可打开', () => {
    const el = mount({ 'hide-empty': '' })
    const icon = document.createElement('oas-icon')
    icon.setAttribute('slot', 'content')
    icon.setAttribute('name', 'info')
    el.appendChild(icon)
    el.querySelector('button')!.click()
    expect(el.hasAttribute('open'), '已升级自定义元素直挂命名 slot 不再误判为空').toBe(true)
  })
})

describe('OASPopover P23 breakpoints（断点响应）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => unmountAll())

  it('placement 断点简写："bottom md:right"——窄屏用 base，md 宽屏用 right', () => {
    const el = mount({ open: '', placement: 'bottom md:right' })
    const p = panelOf(el)
    stubPanelRect(p, 200, 60)
    stubRect(el.querySelector('button')!, {
      left: 400,
      top: 300,
      width: 80,
      height: 32,
    })
    setViewport(700, 800) // < 768
    el.setAttribute('content', 'x')
    expect(p.getAttribute('data-placement')).toBe('bottom')
    setViewport(900, 800) // >= 768
    el.setAttribute('content', 'y')
    expect(p.getAttribute('data-placement')).toBe('right')
  })

  it('多断点梯次："bottom sm:right xl:top" 按最宽命中生效', () => {
    const el = mount({ open: '', placement: 'bottom sm:right xl:top' })
    const p = panelOf(el)
    stubPanelRect(p, 200, 60)
    stubRect(el.querySelector('button')!, {
      left: 400,
      top: 300,
      width: 80,
      height: 32,
    })
    setViewport(700, 800) // 命中 sm
    el.setAttribute('content', 'x')
    expect(p.getAttribute('data-placement')).toBe('right')
    setViewport(1400, 800) // 命中 xl
    el.setAttribute('content', 'y')
    expect(p.getAttribute('data-placement')).toBe('top')
  })

  it('size 断点简写："small md:large" 生效值随断点切换', () => {
    const el = mount({ open: '', size: 'small md:large' })
    setViewport(700, 800)
    el.setAttribute('content', 'x')
    expect(panelOf(el).getAttribute('data-size')).toBe('small')
    setViewport(900, 800)
    el.setAttribute('content', 'y')
    expect(panelOf(el).getAttribute('data-size')).toBe('large')
  })

  it('非法断点名回落基础值（不生效）', () => {
    const el = mount({ open: '', placement: 'bottom xx:right' })
    const p = panelOf(el)
    stubPanelRect(p, 200, 60)
    stubRect(el.querySelector('button')!, {
      left: 400,
      top: 300,
      width: 80,
      height: 32,
    })
    setViewport(1400, 800)
    el.setAttribute('content', 'x')
    expect(p.getAttribute('data-placement')).toBe('bottom')
  })
})

describe('OASPopover P24 trigger=mousedown', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => unmountAll())

  it('trigger="mousedown"：按下切换开合（无需抬起）', () => {
    const el = mount({ trigger: 'mousedown' })
    const btn = el.querySelector('button')!
    btn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    expect(el.hasAttribute('open')).toBe(true)
    btn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('默认（无 mousedown）：mousedown 不触发（click 才触发）', () => {
    const el = mount()
    el.querySelector('button')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('mousedown 与 click 多选并存时各自生效一次（不叠加）', () => {
    const el = mount({ trigger: 'mousedown click' })
    const btn = el.querySelector('button')!
    btn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    expect(el.hasAttribute('open')).toBe(true)
    // 同一次交互的 click 不再切换（mousedown 已处理该次按压）——由 suppress 标记守卫
    btn.click()
    expect(el.hasAttribute('open')).toBe(true)
  })
})

describe('OASPopover P25 render-panel（无触发纯面板）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => unmountAll())

  it('无触发子元素也能挂载不报错，open 受控显示面板', () => {
    const el = new OASPopover()
    el.setAttribute('render-panel', '')
    el.setAttribute('title', '纯面板')
    document.body.appendChild(el)
    mounted.push(el)
    expect(() => el.setAttribute('open', '')).not.toThrow()
    expect(panelOf(el).getAttribute('aria-hidden')).toBe('false')
  })

  it('点击宿主内容不切换（trigger 一律按 manual 处理）', () => {
    const el = new OASPopover()
    el.setAttribute('render-panel', '')
    el.innerHTML = '<button>子元素</button>'
    document.body.appendChild(el)
    mounted.push(el)
    el.querySelector('button')!.click()
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('trigger-keys 键盘路径同样关闭（纯面板无任何触发）', () => {
    const el = new OASPopover()
    el.setAttribute('render-panel', '')
    el.innerHTML = '<button>子元素</button>'
    document.body.appendChild(el)
    mounted.push(el)
    el.querySelector('button')!.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
        cancelable: true,
      }),
    )
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('触发元素 ARIA 关联跳过（宿主自组触发器）', () => {
    const el = new OASPopover()
    el.setAttribute('render-panel', '')
    el.innerHTML = '<button>子元素</button>'
    document.body.appendChild(el)
    mounted.push(el)
    expect(el.querySelector('button')!.hasAttribute('aria-haspopup')).toBe(false)
  })

  it('配合 virtual 坐标定位（宿主自组场景常见组合）', () => {
    const el = new OASPopover()
    el.setAttribute('render-panel', '')
    el.setAttribute('virtual-x', '100')
    el.setAttribute('virtual-y', '80')
    el.setAttribute('placement', 'right')
    document.body.appendChild(el)
    mounted.push(el)
    const p = panelOf(el)
    stubPanelRect(p, 200, 60)
    setViewport(1280, 800)
    el.setAttribute('open', '')
    expect(p.style.left).toBe('108px')
    expect(p.style.top).toBe('50px')
  })
})

// ================= 触屏降级（P3 扩展）：coarse pointer 下 hover 回落 tap 切换 =================

describe('触屏降级（P3）：coarse pointer 下 trigger 含 hover 回落 tap 切换', () => {
  /** mock 触屏环境（pointer: coarse；addEventListener 兜底防 contextmenu 能力断点监听炸） */
  function mockCoarsePointer(): void {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      () =>
        ({
          matches: true,
          addEventListener() {},
          removeEventListener() {},
        }) as unknown as MediaQueryList,
    )
  }

  /** 无 touches 构造器的 touch 事件（happy-dom 不实现 Touch/TouchList） */
  function touchEvent(type: string, touches: Array<{ clientX: number; clientY: number }>): Event {
    const e = new Event(type, { bubbles: true, cancelable: true })
    Object.defineProperty(e, 'touches', { value: touches })
    return e
  }

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('coarse：hover 通道停用（tap 合成的 mouseenter 不打开），点按锚点 tap 切换开/关', () => {
    mockCoarsePointer()
    const el = mount({ trigger: 'hover', title: 'x' })
    const btn = el.querySelector('button')!
    // mouseenter 不冒泡：直接派发宿主（hover 监听绑在宿主上）
    el.dispatchEvent(new MouseEvent('mouseenter'))
    expect(el.hasAttribute('open'), '触屏下 hover 不得打开').toBe(false)
    // 点按开
    btn.click()
    expect(el.hasAttribute('open')).toBe(true)
    // 再点按关
    btn.click()
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('coarse：focusin 不打开（tap 会 focusin+click 连发，防"刚开即关"）', () => {
    mockCoarsePointer()
    const el = mount({ trigger: 'hover focus', title: 'x' })
    el.querySelector('button')!.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('coarse：tap 打开后点按文档其他位置关闭（外点关闭，触屏无 hover-out 语义）', () => {
    mockCoarsePointer()
    const el = mount({ trigger: 'hover', title: 'x' })
    const btn = el.querySelector('button')!
    btn.click()
    expect(el.hasAttribute('open')).toBe(true)
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('coarse：tap 切换仍派发 oas-open-change（受控闭环不变）', () => {
    mockCoarsePointer()
    const el = mount({ trigger: 'hover', title: 'x' })
    const detail: Array<{ open: boolean }> = []
    el.addEventListener('oas-open-change', (e) => detail.push((e as CustomEvent).detail as { open: boolean }))
    el.querySelector('button')!.click()
    expect(detail).toEqual([{ open: true }])
  })

  it('coarse：触屏长按（long-press-delay）打开后抬手的 click 不立即关闭', async () => {
    mockCoarsePointer()
    const el = mount({
      trigger: 'contextmenu hover',
      'long-press-delay': '20',
      title: 'x',
    })
    const btn = el.querySelector('button')!
    btn.dispatchEvent(touchEvent('touchstart', [{ clientX: 100, clientY: 100 }]))
    await sleep(60) // 超过 long-press-delay=20，长按到点打开
    expect(el.hasAttribute('open')).toBe(true)
    btn.dispatchEvent(touchEvent('touchend', []))
    btn.click() // 长按手势收尾的合成 click：不得切换关闭
    expect(el.hasAttribute('open')).toBe(true)
    await sleep(850) // 超出长按收尾守卫窗口
    btn.click() // 下一次点按才切换关闭
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('coarse：disabled 时点按不打开', () => {
    mockCoarsePointer()
    const el = mount({ trigger: 'hover', disabled: '', title: 'x' })
    el.querySelector('button')!.click()
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('coarse：manual 不受 tap 降级影响（受控语义保持）', () => {
    mockCoarsePointer()
    const el = mount({ trigger: 'manual', title: 'x' })
    el.querySelector('button')!.click()
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('fine pointer：hover 打开行为不受影响（回归保护）', () => {
    const el = mount({ trigger: 'hover', 'hover-delay': '0', title: 'x' })
    el.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    expect(el.hasAttribute('open')).toBe(true)
  })
})

// ===== 属性-方法撞名回归（observedAttributes 的 camelCase 与原型方法同名） =====
//
// 机制：宿主框架按 camelCase 做 property 桥接或用户 JS 写 `el.xxx = ...` 会在实例上
// 建自有属性遮蔽原型同名方法，组件内部 `this.xxx()` 随后抛 TypeError。
// 私有方法已改名（openDelay → openDelayMs / closeDelay → closeDelayMs /
// collisionPadding → collisionPaddingPx）。
describe('OASPopover 属性-方法撞名回归', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => unmountAll())

  it('property 写入 collisionPadding 后定位路径不抛错', () => {
    const el = mountOpen({ placement: 'bottom' })
    const rec = el as unknown as Record<string, unknown>
    rec.collisionPadding = 999
    const p = panelOf(el)
    stubPanelRect(p, 200, 60)
    const btn = el.querySelector('button')!
    stubRect(btn, { left: 12, top: 300, width: 64, height: 32 })
    setViewport(1280, 800)
    expect(() => el.setAttribute('collision-padding', '20')).not.toThrow()
    expect(p.style.left).toBe('20px')
  })

  it('property 写入 openDelay / closeDelay 后 hover 开关路径不抛错', async () => {
    const el = mount({
      trigger: 'hover',
      'hover-delay': '0',
      'hover-hide-delay': '0',
      'open-delay': '0',
      'close-delay': '0',
    })
    const rec = el as unknown as Record<string, unknown>
    rec.openDelay = 1
    rec.closeDelay = 1
    expect(() => el.dispatchEvent(new MouseEvent('mouseenter'))).not.toThrow()
    await sleep(20)
    expect(el.hasAttribute('open')).toBe(true)
    expect(() => el.dispatchEvent(new MouseEvent('mouseleave'))).not.toThrow()
    await sleep(20)
    expect(el.hasAttribute('open')).toBe(false)
  })
})

// ===== 断开重连（append / re-parent / 路由缓存摘挂）=====
//
// 缺陷背景：打开态 remove() → append() 后，disconnectedCallback 的 cleanup 执行了
// unregisterLayer（Esc 层出栈），重连 update 因 wasOpen 仍为 true 跳过「打开瞬间」分支，
// Esc 层不再重压 → Esc 永久失效。修复后 onReconnect 幂等重压，且不得把 wasOpen 置 false
// （否则 update 走打开瞬间分支跑 applyInitialFocus，重连时抢走用户焦点）。
describe('OASPopover 断开重连（打开态）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => unmountAll())

  it('打开 → remove → append 后按 Esc 仍关闭（Esc 层重压）', () => {
    const el = mount({ open: '', title: 'x' })
    expect(panelOf(el).getAttribute('aria-hidden')).toBe('false')
    el.remove()
    document.body.appendChild(el)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(el.hasAttribute('open'), '重连后 Esc 应关闭面板').toBe(false)
  })

  it('重连不抢焦：initial-focus 只在打开瞬间执行，重连保持用户当前焦点', () => {
    const target = document.createElement('button')
    target.id = 'pop-af-target'
    document.body.appendChild(target)
    const outside = document.createElement('button')
    outside.id = 'pop-outside-focus'
    document.body.appendChild(outside)
    const el = mount({ open: '', 'initial-focus': '#pop-af-target' })
    expect(document.activeElement, '打开瞬间聚焦 initial-focus 目标').toBe(target)
    outside.focus()
    el.remove()
    document.body.appendChild(el)
    expect(document.activeElement, '重连不得抢焦').toBe(outside)
  })

  it('重连后外点关闭仍生效', () => {
    const el = mount({ open: '', title: 'x' })
    el.remove()
    document.body.appendChild(el)
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('重连后滚动跟随重挂（close-on-scroll 仍能关闭）', async () => {
    const el = mount({
      open: '',
      'close-on-scroll': '',
      title: 'x',
      placement: 'bottom',
    })
    stubPanelRect(panelOf(el), 200, 60)
    stubRect(el.querySelector('button')!, {
      left: 400,
      top: 300,
      width: 80,
      height: 32,
    })
    setViewport(1280, 800)
    el.remove()
    document.body.appendChild(el)
    setScrollY(300)
    window.dispatchEvent(new Event('scroll'))
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))
    expect(el.hasAttribute('open'), '重连后滚动监听应已恢复').toBe(false)
  })

  it('重连后 modal 焦点陷阱恢复（Tab 不再逃逸到面板外）', () => {
    const outside = document.createElement('button')
    outside.id = 'pop-trap-outside'
    document.body.appendChild(outside)
    const el = mount({ open: '', modal: '', title: 'x' })
    el.innerHTML = '<button>触发</button><button slot="content" id="pop-trap-in">面板内</button>'
    el.setAttribute('open', '')
    el.remove()
    document.body.appendChild(el)
    outside.focus()
    const ev = new KeyboardEvent('keydown', {
      key: 'Tab',
      bubbles: true,
      cancelable: true,
    })
    document.dispatchEvent(ev)
    const inner = (portalHostFor(el) ?? el).querySelector<HTMLElement>('#pop-trap-in')!
    expect(ev.defaultPrevented, '焦点在面板外时 Tab 应被拦截').toBe(true)
    // happy-dom 会把 shadow 内焦点 retarget 到宿主，回退 shadowRoot.activeElement 取真实焦点
    expect(el.shadowRoot!.activeElement ?? document.activeElement).toBe(inner)
  })

  it('重连后再次断开仍执行 cleanup（Esc 层不泄漏，文档监听不遗留）', () => {
    const el = mount({ open: '', title: 'x' })
    el.remove()
    document.body.appendChild(el)
    el.remove()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(el.hasAttribute('open'), '已断开元素的残留 Esc 层不得再收事件').toBe(true)
  })

  it('嵌套双层同时重连：Esc 仍按层级先关子层（重压顺序 = 连接顺序）', () => {
    const { parent, child } = mountNested()
    parent.remove()
    document.body.appendChild(parent)
    // happy-dom 不为重插子树的子孙派发 connectedCallback，显式重插子层模拟浏览器
    // 「父先子后」的连接顺序（真实浏览器子树重连由 qa-regression 覆盖）
    child.remove()
    parent.appendChild(child)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(child.hasAttribute('open'), '子层应由一次 Esc 关闭').toBe(false)
    expect(parent.hasAttribute('open'), '父层保持打开').toBe(true)
  })

  it('焦点归还：触发元素是不可聚焦的自定义元素宿主时，退化到其 shadow 内可见控件（不掉 body）', async () => {
    // oas-button 这类宿主无 tabindex、focus() 为 no-op——直接 anchor.focus() 会让焦点掉 body
    class TestAnchor extends HTMLElement {
      constructor() {
        super()
        this.attachShadow({ mode: 'open' }).innerHTML =
          '<button type="button" hidden>hidden</button><button type="button" id="vis">触发</button>'
      }
    }
    if (!customElements.get('oas-test-anchor')) customElements.define('oas-test-anchor', TestAnchor)
    const el = new OASPopover()
    const anchor = document.createElement('oas-test-anchor')
    el.appendChild(anchor)
    const content = document.createElement('div')
    content.setAttribute('slot', 'content')
    content.textContent = '面板内容'
    el.appendChild(content)
    document.body.appendChild(el)
    mounted.push(el)
    // 打开 popover，再把焦点移到面板内（模拟 initial-focus）
    el.setAttribute('open', '')
    await Promise.resolve()
    const panelInput = document.createElement('input')
    panelOf(el).appendChild(panelInput)
    panelInput.focus()
    // Esc 关闭 → 焦点应经 anchor shadow 内可见按钮回宿主，而不是掉 body
    el.restoreFocus()
    expect(document.activeElement, '焦点归还到触发元素宿主').toBe(anchor)
  })
})

describe('OASPopover 滚动帧调度清理（scrollRaf）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => unmountAll())

  for (const mode of ['close', 'disconnect'] as const) {
    it(`排帧后${mode === 'close' ? '关闭' : '断连'}：resetScrollState 取消挂起 scrollRaf，手动触发滞留回调零写入`, () => {
      setViewport(1280, 800)
      const el = mount({ open: '', placement: 'bottom' })
      const p = panelOf(el)
      stubPanelRect(p, 200, 60)
      const anchor = el.querySelector('button')!
      stubRect(anchor, { left: 400, top: 300, width: 80, height: 32 })
      el.setAttribute('content', 'x')
      expect(p.style.top).toBe('340px')

      // 打开链路落定后再接管 rAF，精确捕获滚动跟随排入的帧回调
      const scheduled = new Map<number, FrameRequestCallback>()
      let nextId = 700
      const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
        const id = ++nextId
        scheduled.set(id, cb)
        return id
      })
      const cancelSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => {
        scheduled.delete(id)
      })
      try {
        const withPosition = el as unknown as { position: () => void }
        const origPos = withPosition.position.bind(el)
        let posCalls = 0
        withPosition.position = () => {
          posCalls++
          origPos()
        }

        stubRect(anchor, { left: 400, top: 250, width: 80, height: 32 })
        setScrollY(200)
        window.dispatchEvent(new Event('scroll'))
        expect(scheduled.size, '滚动事件已排入待执行帧').toBe(1)
        const pendingEntries = [...scheduled.entries()]
        const pendingId = pendingEntries[0]![0]
        const staleCallback = pendingEntries[0]![1]

        if (mode === 'close') el.removeAttribute('open')
        else el.remove()
        expect(cancelSpy, 'resetScrollState 必须取消挂起的 scrollRaf').toHaveBeenCalledWith(pendingId)
        expect(scheduled.size).toBe(0)

        // 即便浏览器/测试手动触发已取消的滞留回调，也不得再写面板位置或改动开态
        const callsBeforeStale = posCalls
        const styleBeforeStale = p.getAttribute('style')
        staleCallback(0)
        expect(posCalls, '滞留回调不得再调用 position()').toBe(callsBeforeStale)
        expect(p.getAttribute('style'), '滞留回调不得改写面板内联样式').toBe(styleBeforeStale)
        expect(el.hasAttribute('open'), mode === 'close' ? '关闭后 open 移除' : '断连保留 open 供重连恢复').toBe(
          mode === 'disconnect',
        )
      } finally {
        rafSpy.mockRestore()
        cancelSpy.mockRestore()
      }
    })
  }
})

// ---------------------------------------------------------------------------
// visualViewport offset（捏合缩放 / 软键盘把可视带在布局视口内推移）：
// 定位夹取、脱离判定、available-height 上限均按可视带 [offsetTop, offsetTop+height] 界定
// ---------------------------------------------------------------------------

/** 可视视口桩：布局视口固定 800×700，可视带默认 offsetTop=120、height=380（纵向 [120, 520]） */
function stubVvViewport(init: { width?: number; height?: number; offsetLeft?: number; offsetTop?: number } = {}) {
  const listeners = new Map<string, Set<() => void>>()
  const viewport = {
    width: init.width ?? 800,
    height: init.height ?? 380,
    offsetLeft: init.offsetLeft ?? 0,
    offsetTop: init.offsetTop ?? 120,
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
  Object.defineProperty(window, 'visualViewport', { value: viewport, configurable: true })
  return {
    /** 改几何并派发事件（模拟键盘推起 / 捏合缩放的 vv 变化路径） */
    mutate(
      patch: { width?: number; height?: number; offsetLeft?: number; offsetTop?: number },
      type: 'resize' | 'scroll' = 'scroll',
    ) {
      Object.assign(viewport, patch)
      for (const fn of listeners.get(type) ?? []) fn()
    },
    listenerCount() {
      let total = 0
      for (const set of listeners.values()) total += set.size
      return total
    },
    restore() {
      delete (window as { visualViewport?: unknown }).visualViewport
    },
  }
}

describe('OASPopover visualViewport offset（可视带推移）', () => {
  const originalW = window.innerWidth
  const originalH = window.innerHeight
  let vv: ReturnType<typeof stubVvViewport>

  beforeEach(() => {
    document.body.innerHTML = ''
    Object.defineProperty(window, 'innerWidth', { value: 800, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 700, configurable: true })
    vv = stubVvViewport()
  })

  afterEach(() => {
    unmountAll()
    vv.restore()
    Object.defineProperty(window, 'innerWidth', { value: originalW, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: originalH, configurable: true })
  })

  it('可视带 [120, 520]：bottom 放置贴带顶 + padding 夹取，不落回旧 [0, height] 边界', () => {
    const el = mount({ placement: 'bottom' })
    const p = panelOf(el)
    stubRect(el.querySelector('button')!, { left: 400, top: 20, width: 80, height: 32 })
    stubPanelRect(p, 200, 100)
    el.setAttribute('open', '')
    // top 初值 60 越出可视带顶 120 → 夹到 120 + collisionPadding 4；旧实现按 [0, 380] 夹保持 60（带外）
    expect(p.style.top).toBe('124px')
    expect(p.style.left, '水平无偏移不受影响（bottom 居中 = 锚点中心 - 面板半宽）').toBe('340px')
  })

  it('offsetTop 动态推起（键盘）：vv scroll 事件驱动重定位，面板贴合新可视带', async () => {
    const el = mount({ placement: 'bottom' })
    const p = panelOf(el)
    stubRect(el.querySelector('button')!, { left: 400, top: 20, width: 80, height: 32 })
    stubPanelRect(p, 200, 100)
    el.setAttribute('open', '')
    expect(p.style.top).toBe('124px')
    vv.mutate({ offsetTop: 200 }, 'scroll') // 可视带 → [200, 580]
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))
    expect(p.style.top, '推起后重定位到新带顶 + padding').toBe('204px')
  })

  it('打开期间挂 vv resize/scroll 双监听，关闭即摘（无残留）', () => {
    const el = mount({ placement: 'bottom' })
    stubRect(el.querySelector('button')!, { left: 400, top: 20, width: 80, height: 32 })
    stubPanelRect(panelOf(el), 200, 100)
    el.setAttribute('open', '')
    expect(vv.listenerCount(), 'open 态订阅 resize + scroll 两路').toBe(2)
    el.removeAttribute('open')
    expect(vv.listenerCount(), '关闭必须退订').toBe(0)
  })

  it('offsetLeft=40（可视带水平 [40, 350]）：水平夹取从带左缘起算', () => {
    vv.mutate({ width: 310, offsetLeft: 40 }, 'resize')
    const el = mount({ placement: 'right' })
    const p = panelOf(el)
    stubRect(el.querySelector('button')!, { left: 0, top: 100, width: 20, height: 40 })
    stubPanelRect(p, 300, 50)
    el.setAttribute('open', '')
    // left 初值 28 < 带左缘 40 → 夹到 44；旧实现按 [0, 310] 夹到 6（带外）
    expect(p.style.left).toBe('44px')
  })

  it('available-height 上限按可视带底扣减（不按布局视口高）', () => {
    const el = mount({ placement: 'bottom', 'available-height': '' })
    const p = panelOf(el)
    stubRect(el.querySelector('button')!, { left: 400, top: 160, width: 80, height: 32 })
    stubPanelRect(p, 200, 100)
    el.setAttribute('open', '')
    // 可视带底 520 - 锚点底 192 - gap 8 - padding 4 = 296；旧实现按 380 - 192 - 12 = 176
    expect(p.style.maxHeight).toBe('296px')
  })

  it('sticky=always + 锚点脱离可视带：锚点夹到带内保位，面板不隐藏', () => {
    const el = mount({ placement: 'top', sticky: 'always', 'hide-when-detached': '' })
    const p = panelOf(el)
    stubRect(el.querySelector('button')!, { left: 400, top: 600, width: 80, height: 32 })
    stubPanelRect(p, 200, 100)
    el.setAttribute('open', '')
    expect(p.hidden, 'sticky=always 不隐藏').toBe(false)
    // 锚点 top 600 越出带底 520 → 夹到 464（带底 - padding - 锚高）；面板 top = 464 - 100 - 8 = 356（带内）
    expect(p.style.top).toBe('356px')
  })

  it('仅 vv.height 收缩（offsetTop=0、scrollY 未变）：resize 驱动翻转/夹取进新可视带，不触发 close-on-scroll', async () => {
    vv.restore()
    vv = stubVvViewport({ width: 800, height: 800, offsetLeft: 0, offsetTop: 0 })
    setViewport(1280, 800)
    const el = mount({ placement: 'bottom', 'close-on-scroll': '' })
    const p = panelOf(el)
    stubRect(el.querySelector('button')!, { left: 400, top: 360, width: 80, height: 32 })
    stubPanelRect(p, 200, 100)
    setScrollY(0)
    el.setAttribute('open', '')
    expect(p.getAttribute('data-placement'), '初始可视带 [0, 800]：下方放得下').toBe('bottom')
    expect(p.style.top).toBe('400px')
    vv.mutate({ height: 420, offsetTop: 0 }, 'resize') // 仅高度变化（offsetTop 恒 0、scrollY 不变）
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))
    expect(p.getAttribute('data-placement'), '下方放不下 → 翻转到上方').toBe('top')
    expect(p.style.top, '面板夹进新可视带 [0, 420]').toBe('252px')
    expect(el.hasAttribute('open'), '可视带高度变化不触发 close-on-scroll').toBe(true)
  })

  it('vv offsetTop 推起（不关）后再真实 scrollY 变化：close-on-scroll 仍正常关闭（不锁存 vvMoved）', async () => {
    setViewport(1280, 800)
    const el = mount({ placement: 'bottom', 'close-on-scroll': '' })
    const p = panelOf(el)
    stubRect(el.querySelector('button')!, { left: 400, top: 160, width: 80, height: 32 })
    stubPanelRect(p, 200, 100)
    setScrollY(0)
    el.setAttribute('open', '')
    vv.mutate({ offsetTop: 200 }, 'scroll') // 可视带 [120, 520] → [200, 580]（键盘推起）
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))
    expect(el.hasAttribute('open'), 'vv 推移不触发 close-on-scroll').toBe(true)
    setScrollY(300)
    window.dispatchEvent(new Event('scroll'))
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))
    expect(el.hasAttribute('open'), '推起后用户真实滚动仍触发 close-on-scroll').toBe(false)
  })

  it('窗口拉高致 scrollY 被动回夹（resize + scroll 同帧）：不误触 close-on-scroll；随后真实滚动仍关闭', async () => {
    setViewport(1280, 500)
    const el = mount({ placement: 'bottom', 'close-on-scroll': '' })
    const p = panelOf(el)
    stubRect(el.querySelector('button')!, { left: 400, top: 200, width: 80, height: 32 })
    stubPanelRect(p, 200, 100)
    setScrollY(300)
    el.setAttribute('open', '')
    // 窗口拉高使滚动范围缩小：浏览器被动把 scrollY 300 夹到 100，并先后派发 resize + scroll
    setViewport(1280, 700)
    setScrollY(100)
    window.dispatchEvent(new Event('resize'))
    window.dispatchEvent(new Event('scroll'))
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))
    expect(el.hasAttribute('open'), 'resize 被动回夹 scrollY 不得触发 close-on-scroll').toBe(true)
    // 随后用户真实滚动（scrollY 100 → 0，>1px）：close-on-scroll 正常关闭
    setScrollY(0)
    window.dispatchEvent(new Event('scroll'))
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))
    expect(el.hasAttribute('open'), '被动回夹后真实滚动仍触发 close-on-scroll').toBe(false)
  })
})

describe('OASPopover 默认 portal（缺省 portal="on"）', () => {
  const extraMounted: HTMLElement[] = []

  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    unmountAll()
    while (extraMounted.length) extraMounted.pop()?.remove()
    document.body.innerHTML = ''
  })

  function hostOf(el: OASPopover): HTMLElement | undefined {
    return [...document.querySelectorAll<HTMLElement>('[data-oas-popover-portal]')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
    )
  }

  function panelAnywhere(el: OASPopover): HTMLElement {
    return (hostOf(el)?.shadowRoot?.querySelector('[part="panel"]') ??
      el.shadowRoot!.querySelector('[part="panel"]')) as HTMLElement
  }

  it('未设 append-to：打开即挂入 body 级 portal 宿主（不在组件 shadow），关闭拆会话还原', () => {
    const el = mount({ open: '', title: '默认 portal', content: '内容' })
    const host = hostOf(el)
    expect(host, '未设 append-to 也应挂入 portal 宿主').toBeInstanceOf(HTMLElement)
    expect(host!.parentNode, '默认宿主挂在 document.body').toBe(document.body)
    expect(host!.shadowRoot?.querySelector('[part="panel"]'), '面板在 portal 宿主 shadow 内').toBeInstanceOf(
      HTMLElement,
    )
    expect(el.shadowRoot!.querySelector('[part="panel"]'), '组件 shadow 内不再持有面板').toBeNull()

    el.removeAttribute('open')
    expect(hostOf(el), '关闭后宿主回收').toBeUndefined()
    expect(el.shadowRoot!.querySelector('[part="panel"]'), '面板还原回组件 shadow').toBeInstanceOf(HTMLElement)
  })

  it('portal="off"：未设 append-to 时保持原位 shadow，不建 portal 宿主', () => {
    const el = mount({ open: '', portal: 'off', content: '原位内容' })
    expect(hostOf(el), 'portal="off" 不建宿主').toBeUndefined()
    expect(el.shadowRoot!.querySelector('[part="panel"]')).toBeInstanceOf(HTMLElement)
  })

  it('开态动态切 portal="off" 立即拆回 shadow，切回 on 重新挂入 body 宿主', () => {
    const el = mount({ open: '', content: '动态切换' })
    const firstHost = hostOf(el)
    expect(firstHost?.parentNode).toBe(document.body)

    el.setAttribute('portal', 'off')
    expect(hostOf(el), '开态切 portal="off" 立即拆会话').toBeUndefined()
    expect(el.shadowRoot!.querySelector('[part="panel"]')).toBeInstanceOf(HTMLElement)

    el.setAttribute('portal', 'on')
    const secondHost = hostOf(el)
    expect(secondHost, '切回 portal="on" 重新挂出').toBeInstanceOf(HTMLElement)
    expect(secondHost!.parentNode).toBe(document.body)
    expect(el.shadowRoot!.querySelector('[part="panel"]')).toBeNull()

    el.removeAttribute('portal')
    expect(hostOf(el), '缺省与 on 等价，复用同一会话不重建').toBe(secondHost)
  })

  it('显式 append-to 优先于 portal 开关；开态移除 append-to 迁移到默认 body 宿主', () => {
    const target = document.createElement('div')
    target.id = 'pop-default-explicit-target'
    document.body.appendChild(target)
    extraMounted.push(target)

    const el = mount({ open: '', 'append-to': '#pop-default-explicit-target', portal: 'off', content: '显式优先' })
    expect(hostOf(el)?.parentNode, '显式 append-to 不受 portal="off" 影响').toBe(target)

    el.removeAttribute('append-to')
    expect(hostOf(el)?.parentNode, '移除 append-to 且 portal="off" 时拆回 shadow').toBeUndefined()
    expect(el.shadowRoot!.querySelector('[part="panel"]')).toBeInstanceOf(HTMLElement)

    el.removeAttribute('portal')
    expect(hostOf(el)?.parentNode, '移除 append-to 且 portal 缺省时挂入默认 body 宿主').toBe(document.body)
    expect(target.querySelector('[data-oas-popover-portal]')).toBeNull()
  })

  it('内嵌他组件 shadowRoot（getRootNode() !== document）：默认 portal 不生效，保持原位', () => {
    const outer = document.createElement('div')
    outer.attachShadow({ mode: 'open' })
    document.body.appendChild(outer)
    extraMounted.push(outer)

    const el = new OASPopover()
    el.setAttribute('content', '嵌套在 shadow 内')
    el.innerHTML = '<button>触发</button><div slot="content">面板内容</div>'
    outer.shadowRoot!.appendChild(el)
    mounted.push(el)
    el.setAttribute('open', '')

    expect(el.getRootNode()).toBe(outer.shadowRoot)
    expect(hostOf(el), '内嵌他组件 shadow 时不挂 document 级宿主').toBeUndefined()
    const panel = el.shadowRoot!.querySelector('[part="panel"]')
    expect(panel).toBeInstanceOf(HTMLElement)
    const slot = panel!.querySelector<HTMLSlotElement>('slot[name="content"]')!
    expect(slot.assignedNodes().some((n) => n.textContent?.includes('面板内容'))).toBe(true)
  })

  it('默认 portal 打开态断连：宿主回收、插槽与面板还原、零孤儿', () => {
    const el = mount({ open: '', title: '断连回收', content: '正文' })
    const content = document.createElement('button')
    content.slot = 'content'
    content.textContent = '操作'
    el.appendChild(content)
    expect(hostOf(el)).toBeInstanceOf(HTMLElement)

    el.remove()
    expect(hostOf(el)).toBeUndefined()
    expect(document.querySelector('[data-oas-popover-portal]')).toBeNull()
    expect(el.shadowRoot!.querySelector('[part="panel"]')).toBeInstanceOf(HTMLElement)
    expect(el.contains(content), '桥接插槽节点还原回组件 light DOM').toBe(true)
  })

  it('默认 portal + modal / trap-focus：浏览器焦点重定向到 portal 宿主时 Tab/Shift+Tab 仍在面板内循环', () => {
    const el = mount({ open: '', modal: '', 'trap-focus': '', content: '焦点陷阱' })
    const a = document.createElement('button')
    a.slot = 'content'
    a.textContent = '甲'
    const b = document.createElement('button')
    b.slot = 'content'
    b.textContent = '乙'
    el.append(a, b)
    const host = hostOf(el)!
    expect(host).toBeInstanceOf(HTMLElement)

    // 真实浏览器中面板内焦点会把 document.activeElement 重定向为 portal 宿主元素，
    // 真实控件经 portalHost.shadowRoot.activeElement 暴露
    let deepFocus: HTMLElement = a
    const docDesc =
      Object.getOwnPropertyDescriptor(document, 'activeElement') ??
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(document), 'activeElement')
    const shadowDesc =
      Object.getOwnPropertyDescriptor(host.shadowRoot!, 'activeElement') ??
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(host.shadowRoot!), 'activeElement')
    const focusSpies = [a, b].map((btn) =>
      vi.spyOn(btn, 'focus').mockImplementation(() => {
        deepFocus = btn
      }),
    )
    Object.defineProperty(document, 'activeElement', {
      configurable: true,
      get: () => (deepFocus === a || deepFocus === b ? host : (docDesc?.get?.call(document) ?? null)),
    })
    Object.defineProperty(host.shadowRoot!, 'activeElement', {
      configurable: true,
      get: () => (deepFocus === a || deepFocus === b ? deepFocus : null),
    })
    try {
      b.focus()
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
      expect(deepFocus, '末位 Tab 循环到首位').toBe(a)

      a.focus()
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }))
      expect(deepFocus, '首位 Shift+Tab 循环到末位').toBe(b)

      deepFocus = host
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
      expect(deepFocus, '焦点逃逸到面板外时拉回首个可聚焦').toBe(a)
    } finally {
      for (const s of focusSpies) s.mockRestore()
      if (docDesc) Object.defineProperty(document, 'activeElement', docDesc)
      else delete (document as { activeElement?: unknown }).activeElement
      if (shadowDesc) Object.defineProperty(host.shadowRoot!, 'activeElement', shadowDesc)
      else delete (host.shadowRoot as { activeElement?: unknown }).activeElement
    }
  })

  it('开态动态切 modal：复用会话同步刷新 portal 宿主 inline z-index', () => {
    const el = mount({ open: '', content: '层级切换' })
    const host = hostOf(el)!
    const dropdownZ = 'calc(var(--oas-z-index-base, 0) + var(--oas-z-dropdown, 1000))'
    const modalZ = 'calc(calc(var(--oas-z-index-base, 0) + var(--oas-z-overlay, 1040)) + 1)'
    expect(host.style.zIndex).toBe(dropdownZ)
    expect(panelOf(el).classList.contains('oas-modal')).toBe(false)

    el.setAttribute('modal', '')
    expect(hostOf(el), '切 modal 复用原会话不重建').toBe(host)
    expect(host.style.zIndex, '非 modal → modal 宿主层级抬到遮罩档之上').toBe(modalZ)
    expect(panelOf(el).classList.contains('oas-modal')).toBe(true)
    expect(panelOf(el).getAttribute('aria-modal')).toBe('true')

    el.removeAttribute('modal')
    expect(hostOf(el)).toBe(host)
    expect(host.style.zIndex, 'modal → 非 modal 宿主层级回落下拉档').toBe(dropdownZ)
    expect(panelOf(el).classList.contains('oas-modal')).toBe(false)
    expect(panelOf(el).hasAttribute('aria-modal')).toBe(false)
  })

  it('默认 portal：复用会话普通 update 不覆写挂载期 LIFO 抬升，切 modal 重算仍保持 LIFO 在上', async () => {
    const { registerOverlayLayer } = await import('../../shared/overlay-z.js')
    const bgOwner = document.createElement('div')
    const bgLayer = document.createElement('div')
    bgLayer.style.zIndex = '1050'
    document.body.append(bgOwner, bgLayer)
    extraMounted.push(bgOwner, bgLayer)
    const un = registerOverlayLayer(bgLayer, bgOwner)
    const real = window.getComputedStyle.bind(window)
    vi.stubGlobal('getComputedStyle', (el: Element) => {
      if (el instanceof HTMLElement && el.hasAttribute('data-oas-popover-portal')) {
        const raw = el.style.zIndex
        const z = raw.includes('1040') ? '1041' : raw.includes('1000') ? '1000' : raw || '0'
        return { getPropertyValue: (n: string) => real(el).getPropertyValue(n), zIndex: z } as CSSStyleDeclaration
      }
      return real(el)
    })
    try {
      const el = mount({ open: '', content: '初始内容' })
      const host = hostOf(el)!
      expect(host.style.zIndex, '挂载期已按活跃层 LIFO 抬升至 1051').toBe('1051')

      // 普通 content 更新：即使外部更高层出现，也不得在复用分支重写宿主 inline z-index
      bgLayer.style.zIndex = '2000'
      el.setAttribute('content', '第一次变更')
      el.setAttribute('content', '第二次变更')
      await Promise.resolve()
      expect(hostOf(el)).toBe(host)
      expect(host.style.zIndex, '普通 update 不触碰宿主 inline z-index').toBe('1051')

      // 开态切 modal：先落名义档再走同源 LIFO 协调，仍高于既有 2000 层
      el.setAttribute('modal', '')
      expect(host.style.zIndex, '切 modal 重算保持 LIFO 在最高活跃层之上').toBe('2001')
      expect(panelOf(el).classList.contains('oas-modal')).toBe(true)
    } finally {
      un()
      vi.unstubAllGlobals()
    }
  })

  it('默认 portal + trigger="focus"：焦点从触发器迁入 portal 面板不关闭，迁出面板才关闭', () => {
    const el = mount({ trigger: 'focus', content: '焦点触发' })
    const trigger = el.querySelector('button')!
    const action = document.createElement('button')
    action.slot = 'content'
    action.textContent = '面板操作'
    el.appendChild(action)

    trigger.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    expect(el.hasAttribute('open')).toBe(true)
    const host = hostOf(el)!
    expect(host).toBeInstanceOf(HTMLElement)

    // 焦点从触发器移入 portal 宿主（浏览器 relatedTarget 重定向为宿主元素）
    trigger.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: host }))
    expect(el.hasAttribute('open'), '焦点迁入 portal 面板不得误关').toBe(true)

    // 焦点在 portal 面板内部移动（relatedTarget 为宿主 shadow 内节点）
    host.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: action }))
    expect(el.hasAttribute('open'), '面板内部焦点移动不得误关').toBe(true)

    // 焦点离开面板到页面其他位置
    const outside = document.createElement('button')
    document.body.appendChild(outside)
    extraMounted.push(outside)
    host.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: outside }))
    expect(el.hasAttribute('open'), '焦点离开宿主与面板后关闭').toBe(false)
  })
})

describe('size 别名等价（popover 面板档位）', () => {
  it('sm/md/lg 在 resolveResponsive 之后归一为全称 data-size', () => {
    expect(panelOf(mount({ open: '', size: 'sm' })).getAttribute('data-size')).toBe('small')
    expect(panelOf(mount({ open: '', size: 'md' })).getAttribute('data-size')).toBe('medium')
    expect(panelOf(mount({ open: '', size: 'lg' })).getAttribute('data-size')).toBe('large')
  })
})
