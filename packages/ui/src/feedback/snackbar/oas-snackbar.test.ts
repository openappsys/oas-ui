import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { OASSnackbar } from './index.js'
import { pushEscapeLayer } from '../../shared/overlay-stack.js'
import { hexToRgb, perceptualContrast, relativeLuminance } from '../../../../theme/oklab'

import { readShadowStyleText } from '@oas-ui/core/styles'
/** 栈内条目间距（--oas-space-2 镜像值，happy-dom 高度为 0 时栈位=纯间距） */
const STACK_GAP = 8

function mount(attrs: Record<string, string> = {}): OASSnackbar {
  const el = new OASSnackbar()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  document.body.appendChild(el)
  return el
}

function box(el: OASSnackbar): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>('[part="box"]')!
}

/** 模拟 hover 暂停（pointerenter 派发到宿主——组件监听挂宿主，跨 shadow 重建存活） */
function hover(el: OASSnackbar): void {
  el.dispatchEvent(new Event('pointerenter'))
}
function unhover(el: OASSnackbar): void {
  el.dispatchEvent(new Event('pointerleave'))
}
/** 模拟 Escape 键 */
function escOn(target: EventTarget): void {
  target.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
      composed: true,
    }),
  )
}

describe('OASSnackbar 基础（受控打开 / ARIA / 计时）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    vi.useFakeTimers()
  })

  afterEach(() => {
    document.body.innerHTML = ''
    vi.useRealTimers()
  })

  it('open 渲染消息并派发 oas-open，role=status + aria-live=polite（P11）', () => {
    const el = new OASSnackbar()
    let opened = 0
    el.addEventListener('oas-open', () => opened++)
    el.setAttribute('open', '')
    el.setAttribute('message', '网络已断开')
    document.body.appendChild(el)
    expect(opened).toBe(1)
    expect(el.shadowRoot!.querySelector('[part="message"]')!.textContent).toBe('网络已断开')
    expect(box(el).getAttribute('role')).toBe('status')
    expect(box(el).getAttribute('aria-live')).toBe('polite')
    expect(box(el).getAttribute('aria-atomic')).toBe('true')
    expect(box(el).getAttribute('aria-hidden')).toBe('false')
    expect(el.shadowRoot!.querySelector<HTMLButtonElement>('[part="action"]')!.hidden).toBe(true)
  })

  it('有 action-text 时仍为 status+polite（不再用 alertdialog），点击派发 oas-action（P11）', () => {
    const el = mount({ open: '', message: '删除成功', 'action-text': '撤销' })
    let action = 0
    el.addEventListener('oas-action', () => action++)
    const b = box(el)
    expect(b.getAttribute('role')).toBe('status')
    expect(b.getAttribute('aria-live')).toBe('polite')
    const actionBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="action"]')!
    expect(actionBtn.hidden).toBe(false)
    expect(actionBtn.textContent).toBe('撤销')
    expect(actionBtn.type).toBe('button')
    actionBtn.click()
    expect(action).toBe(1)
  })

  it('duration 到期派发 oas-close（reason=timeout）且不自行移除 open（受控），计时器清理（P6）', () => {
    const el = mount({ open: '', message: '提示', duration: '4000' })
    const reasons: string[] = []
    el.addEventListener('oas-close', (e) => reasons.push((e as CustomEvent).detail.reason))
    expect(vi.getTimerCount()).toBe(1)
    vi.advanceTimersByTime(4000)
    expect(reasons).toEqual(['timeout'])
    expect(el.hasAttribute('open')).toBe(true)
    // 计时器已清理，继续推进不再触发
    vi.advanceTimersByTime(4000)
    expect(reasons).toEqual(['timeout'])
  })

  it('open 移除（外部关闭）时不派发 oas-close，视觉退场（oas-open 摘除），计时器归零', () => {
    const el = mount({ open: '', message: '提示' })
    let closes = 0
    el.addEventListener('oas-close', () => closes++)
    el.removeAttribute('open')
    expect(closes).toBe(0)
    expect(el.classList.contains('oas-open')).toBe(false)
    expect(box(el).getAttribute('aria-hidden')).toBe('true')
    expect(vi.getTimerCount()).toBe(0)
    vi.advanceTimersByTime(4000)
    expect(closes).toBe(0)
  })

  it('duration=0 不自动关闭，progress 不展示', () => {
    const el = mount({ open: '', message: '常驻', duration: '0', progress: '' })
    let closes = 0
    el.addEventListener('oas-close', () => closes++)
    vi.advanceTimersByTime(60000)
    expect(closes).toBe(0)
    expect(el.hasAttribute('open')).toBe(true)
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="progress"]')!.hidden).toBe(true)
  })

  it('断开连接时清理计时器与堆叠登记（无泄漏）；重连后 open 属性重新驱动打开', () => {
    const el = mount({ open: '', message: '提示' })
    expect(vi.getTimerCount()).toBe(1)
    el.remove()
    expect(vi.getTimerCount()).toBe(0)
    // 再次连接：声明式 open 仍在 → 重新走打开边沿
    document.body.appendChild(el)
    expect(vi.getTimerCount()).toBe(1)
    expect(el.classList.contains('oas-open')).toBe(true)
  })
})

describe('P1 堆叠布局（缺陷级：多条纵向排列不重叠）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    vi.useFakeTimers()
  })
  afterEach(() => {
    document.body.innerHTML = ''
    vi.useRealTimers()
  })

  it('多条同向打开时按打开顺序分配递增栈位（--snackbar-stack-shift），样式为 fixed + calc 消费', () => {
    const a = mount({ open: '', message: 'A' })
    const b = mount({ open: '', message: 'B' })
    const c = mount({ open: '', message: 'C' })
    for (const el of [a, b, c]) {
      expect(el.classList.contains('oas-open')).toBe(true)
    }
    // 最新贴边（shift=0），老条目按「比它新的条目高度 + 间距」上移（happy-dom 高度为 0 → 纯间距）
    expect(c.style.getPropertyValue('--snackbar-stack-shift')).toBe('0px')
    expect(b.style.getPropertyValue('--snackbar-stack-shift')).toBe(`${STACK_GAP}px`)
    expect(a.style.getPropertyValue('--snackbar-stack-shift')).toBe(`${STACK_GAP * 2}px`)
    // 样式机制：fixed 定位 + bottom/top calc 消费栈位变量
    const css = readShadowStyleText(a.shadowRoot!)
    expect(css).toContain(":host(:not([direction='top'])) .box")
    expect(css).toContain('calc(var(--snackbar-offset, 24px) + var(--snackbar-stack-shift, 0px))')
    expect(css).toContain('position: fixed')
  })

  it('关闭其中一条后其余条目栈位重排', () => {
    const a = mount({ open: '', message: 'A' })
    const b = mount({ open: '', message: 'B' })
    b.removeAttribute('open')
    expect(a.style.getPropertyValue('--snackbar-stack-shift')).toBe('0px')
  })

  it('direction=top 走 top 定位（同公式：最新贴顶）', () => {
    const a = mount({ open: '', message: 'A', direction: 'top' })
    const b = mount({ open: '', message: 'B', direction: 'top' })
    expect(b.style.getPropertyValue('--snackbar-stack-shift')).toBe('0px')
    expect(a.style.getPropertyValue('--snackbar-stack-shift')).toBe(`${STACK_GAP}px`)
    const css = readShadowStyleText(a.shadowRoot!)
    expect(css).toContain(":host([direction='top']) .box")
  })

  it('offset 逐元素独立生效（写宿主 CSS 变量）', () => {
    const a = mount({ open: '', message: 'A', offset: '40' })
    const b = mount({ open: '', message: 'B', offset: '80' })
    expect(a.style.getPropertyValue('--snackbar-offset')).toBe('40px')
    expect(b.style.getPropertyValue('--snackbar-offset')).toBe('80px')
  })

  it('slotted 链接走组件 token（axe 对比度修复）：解析值压 elevated 底感知分 ≥60（light/dark）', () => {
    const el = mount({ open: '', message: 'A' })
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toMatch(/::slotted\(a\[href\]\)\s*\{[^}]*--oas-snackbar-link-color[^}]*\}/)
    // 级联：文档级普通声明胜过 shadow ::slotted 普通声明，必须 !important 才能接管宿主站链接色
    expect(css).toMatch(/::slotted\(a\[href\]\)\s*\{[^}]*!important/)
    // 与无障碍门禁同源公式（packages/theme/oklab）：hex 为主题解析值（packages/theme/index.css）
    // light：primary #0b6cff 压 elevated #ffffff；dark：primary #9ecdff 压 elevated #3f3f46
    const score = (fg: string, bg: string): number =>
      Math.abs(perceptualContrast(relativeLuminance(hexToRgb(fg)), relativeLuminance(hexToRgb(bg))))
    expect(score('#0b6cff', '#ffffff'), 'light 主色压白底').toBeGreaterThanOrEqual(60)
    expect(score('#9ecdff', '#3f3f46'), 'dark 主色压深 elevated 底').toBeGreaterThanOrEqual(60)
  })

  it('打开中切换 direction 会迁移方向列表并重排原方向', () => {
    const a = mount({ open: '', message: 'A' })
    const b = mount({ open: '', message: 'B' })
    expect(a.style.getPropertyValue('--snackbar-stack-shift')).toBe(`${STACK_GAP}px`)
    a.setAttribute('direction', 'top')
    expect(a.classList.contains('oas-open')).toBe(true)
    // bottom 方向只剩 b → b 贴边
    expect(b.style.getPropertyValue('--snackbar-stack-shift')).toBe('0px')
  })

  it('堆叠上限 3：第 4 条打开时最老的一条收到 oas-close（reason=evict）并退场', () => {
    const els: OASSnackbar[] = []
    const events: Array<{ el: OASSnackbar; reason: string }> = []
    for (let i = 0; i < 4; i++) {
      const el = mount({ open: '', message: `消息${i}` })
      el.addEventListener('oas-close', (e) => events.push({ el, reason: (e as CustomEvent).detail.reason }))
      els.push(el)
    }
    expect(events.map((x) => x.el)).toEqual([els[0]])
    expect(events[0]!.reason).toBe('evict')
    expect(els[0]!.classList.contains('oas-open')).toBe(false)
    expect(els[1]!.classList.contains('oas-open')).toBe(true)
    expect(els[3]!.classList.contains('oas-open')).toBe(true)
    // 剩余三条重排：最老的贴最高栈位
    expect(els[1]!.style.getPropertyValue('--snackbar-stack-shift')).toBe(`${STACK_GAP * 2}px`)
  })

  it('P16 焦点管理：仅最新一条可 Tab（其余 inert），关闭后接力解除', () => {
    const a = mount({ open: '', message: 'A' })
    const b = mount({ open: '', message: 'B' })
    expect(box(a).hasAttribute('inert')).toBe(true)
    expect(box(b).hasAttribute('inert')).toBe(false)
    b.removeAttribute('open')
    expect(box(a).hasAttribute('inert')).toBe(false)
  })
})

describe('P2 closable 关闭按钮', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    vi.useFakeTimers()
  })
  afterEach(() => {
    document.body.innerHTML = ''
    vi.useRealTimers()
  })

  it('默认无关闭按钮；closable 时渲染且 aria-label 走 locale（snackbar.close）', () => {
    const el = mount({ open: '', message: '提示' })
    expect(el.shadowRoot!.querySelector<HTMLButtonElement>('[part="close"]')!.hidden).toBe(true)
    const el2 = mount({ open: '', message: '提示', closable: '', duration: '0' })
    const btn = el2.shadowRoot!.querySelector<HTMLButtonElement>('[part="close"]')!
    expect(btn.hidden).toBe(false)
    expect(btn.type).toBe('button')
    expect(btn.getAttribute('aria-label')).toBe('关闭')
    expect(btn.textContent!.trim()).not.toBe('')
  })

  it('点击关闭按钮派发 oas-close（reason=close）', () => {
    const el = mount({ open: '', message: '提示', closable: '', duration: '0' })
    const reasons: string[] = []
    el.addEventListener('oas-close', (e) => reasons.push((e as CustomEvent).detail.reason))
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="close"]')!.click()
    expect(reasons).toEqual(['close'])
  })
})

describe('P3 message 默认插槽（富内容）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    vi.useFakeTimers()
  })
  afterEach(() => {
    document.body.innerHTML = ''
    vi.useRealTimers()
  })

  it('无插槽时渲染 message 属性文本；有插槽时覆盖属性文本', () => {
    const el = mount({ open: '', message: '属性文案' })
    const fallback = el.shadowRoot!.querySelector<HTMLElement>('.message-text')!
    const slot = el.shadowRoot!.querySelector<HTMLSlotElement>('slot')!
    expect(fallback.textContent).toBe('属性文案')
    expect(fallback.hidden).toBe(false)
    expect(slot.assignedNodes().length).toBe(0)

    const el2 = new OASSnackbar()
    el2.setAttribute('open', '')
    el2.setAttribute('message', '属性文案')
    el2.innerHTML = '<strong>加粗</strong> 与 <a href="#">链接</a>'
    document.body.appendChild(el2)
    const slot2 = el2.shadowRoot!.querySelector<HTMLSlotElement>('slot')!
    const fallback2 = el2.shadowRoot!.querySelector<HTMLElement>('.message-text')!
    expect(slot2.assignedNodes().length, '富内容三个节点').toBe(3)
    expect(fallback2.hidden).toBe(true)
  })
})

describe('P4 hover/focus 暂停计时（默认开，剩余时长记账）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    vi.useFakeTimers()
  })
  afterEach(() => {
    document.body.innerHTML = ''
    vi.useRealTimers()
  })

  it('hover 暂停并按剩余时长续走（不重置满时长）', () => {
    const el = mount({ open: '', message: '提示', duration: '4000' })
    let closes = 0
    el.addEventListener('oas-close', () => closes++)
    vi.advanceTimersByTime(1600)
    hover(el)
    expect(closes).toBe(0)
    vi.advanceTimersByTime(3000) // 暂停期间不走
    expect(closes).toBe(0)
    unhover(el)
    vi.advanceTimersByTime(2399) // 剩余 2400，差 1ms
    expect(closes).toBe(0)
    vi.advanceTimersByTime(1)
    expect(closes).toBe(1)
  })

  it('focus（focusin/focusout）同样暂停；hover+focus 叠加时全离开才恢复', () => {
    const el = mount({ open: '', message: '提示', duration: '2000' })
    let closes = 0
    el.addEventListener('oas-close', () => closes++)
    hover(el)
    el.dispatchEvent(new Event('focusin', { bubbles: true }))
    unhover(el) // 仍被 focus 持有暂停
    vi.advanceTimersByTime(10000)
    expect(closes).toBe(0)
    el.dispatchEvent(new Event('focusout', { bubbles: true }))
    vi.advanceTimersByTime(2000)
    expect(closes).toBe(1)
  })

  it('no-pause 关闭全部自动暂停（hover 照常到期）', () => {
    const el = mount({ open: '', message: '提示', duration: '2000', 'no-pause': '' })
    let closes = 0
    el.addEventListener('oas-close', () => closes++)
    hover(el)
    vi.advanceTimersByTime(2000)
    expect(closes).toBe(1)
  })

  it('S6 页面隐藏暂停（visibilitychange），恢复可见续走', () => {
    const el = mount({ open: '', message: '提示', duration: '2000' })
    let closes = 0
    el.addEventListener('oas-close', () => closes++)
    const doc = document as Document & { hidden: boolean }
    Object.defineProperty(doc, 'hidden', { configurable: true, get: () => true })
    doc.dispatchEvent(new Event('visibilitychange'))
    vi.advanceTimersByTime(5000)
    expect(closes).toBe(0)
    Object.defineProperty(doc, 'hidden', { configurable: true, get: () => false })
    doc.dispatchEvent(new Event('visibilitychange'))
    vi.advanceTimersByTime(2000)
    expect(closes).toBe(1)
  })

  // 缺陷回归（re-parent / KeepAlive 形态）：visibilitychange 监听在 render() 注册、随
  // cleanupFns 首断即摘——基类跑完 cleanupFns 即清空且 render 仅首连一次，重连不重挂
  // 则「页面隐藏暂停」静默失效；二次起断连若无人显式摘除则监听常驻泄漏。
  it('re-parent 重连后页面隐藏暂停仍生效；二次断连后监听不泄漏', () => {
    const el = mount({ open: '', message: '提示', duration: '2000' })
    const doc = document as Document & { hidden: boolean }
    el.remove() // 首次断连：cleanupFns 清理
    document.body.appendChild(el) // re-parent 重连：open 仍在 → 重开 + 重计时
    expect(el.classList.contains('oas-open')).toBe(true)
    expect(vi.getTimerCount()).toBe(1)
    // 重连后隐藏暂停仍生效（监听已重挂）：hidden=true → 计时器挂起
    Object.defineProperty(doc, 'hidden', { configurable: true, get: () => true })
    doc.dispatchEvent(new Event('visibilitychange'))
    expect(vi.getTimerCount(), '重连后页面隐藏暂停仍生效（计时器挂起）').toBe(0)
    Object.defineProperty(doc, 'hidden', { configurable: true, get: () => false })
    doc.dispatchEvent(new Event('visibilitychange'))
    expect(vi.getTimerCount(), '恢复可见后计时续走').toBe(1)
    // 二次断连后监听不泄漏：暂停挂起态断连，恢复可见不得重建计时器
    Object.defineProperty(doc, 'hidden', { configurable: true, get: () => true })
    doc.dispatchEvent(new Event('visibilitychange'))
    el.remove() // 二次断连（cleanupFns 已被基类清空，摘除不得依赖它）
    Object.defineProperty(doc, 'hidden', { configurable: true, get: () => false })
    doc.dispatchEvent(new Event('visibilitychange'))
    expect(vi.getTimerCount(), '二次断连后监听已摘（恢复可见不创建计时器）').toBe(0)
  })
})

describe('P5 Escape 关闭 + P6 reason', () => {
  // 压入共享层的释放句柄统一在 afterEach 归还：断言抛出也不向后续用例泄漏 mock 层
  //（泄漏层会抢先消费事件，制造级联失败与假绿）
  const layerReleases: Array<() => void> = []

  beforeEach(() => {
    document.body.innerHTML = ''
    vi.useFakeTimers()
  })
  afterEach(() => {
    for (const release of layerReleases.splice(0)) release()
    document.body.innerHTML = ''
    vi.useRealTimers()
  })

  it('焦点在 snackbar 上时 Esc 关当前（reason=escape）', () => {
    const a = mount({ open: '', message: 'A', closable: '', duration: '0' })
    const b = mount({ open: '', message: 'B', duration: '0' })
    const reasons: string[] = []
    b.addEventListener('oas-close', (e) => reasons.push((e as CustomEvent).detail.reason))
    a.addEventListener('oas-close', () => reasons.push('A-closed'))
    escOn(b) // 键盘事件源自 b（焦点在其内部）
    expect(reasons).toEqual(['escape'])
  })

  it('无焦点归属时 Esc 关最老一条', () => {
    const a = mount({ open: '', message: 'A', duration: '0' })
    const b = mount({ open: '', message: 'B', duration: '0' })
    const closed: string[] = []
    a.addEventListener('oas-close', () => closed.push('A'))
    b.addEventListener('oas-close', () => closed.push('B'))
    escOn(document.body)
    expect(closed).toEqual(['A'])
    expect(b.hasAttribute('open')).toBe(true)
  })

  it('已被 preventDefault 的 Escape 不响应（不与浮层抢 Esc）', () => {
    const el = mount({ open: '', message: 'A', duration: '0' })
    let closes = 0
    el.addEventListener('oas-close', () => closes++)
    // 局部拦截器用完即摘：监听挂 body 且 body 跨用例存活，不摘会向后续用例泄漏
    //（capture 先 preventDefault → 后续 Esc 用例的事件全被吞，产生假绿/失真失败）
    const blocker = (e: Event): void => e.preventDefault()
    document.body.addEventListener('keydown', blocker, { capture: true })
    escOn(document.body)
    document.body.removeEventListener('keydown', blocker, { capture: true })
    expect(closes).toBe(0)
  })

  // 缺陷回归（LangHint 形态）：在屏 snackbar 先注册 document 监听，modal 后压层——
  // 无归属 Esc 被通知抢先「关最老一条 + preventDefault」，层栈监听见 defaultPrevented
  // 早退，modal（及其内打开的弹层）收不到 Esc。修复口径：有活跃浮层时通知零消费放行。
  it('在屏 snackbar + modal 打开（焦点在 modal 内）：Esc 只关 modal，snackbar 保留且不阻断层栈', () => {
    const el = mount({ open: '', message: '后台常驻', duration: '0' })
    expect(el.classList.contains('oas-open')).toBe(true)
    // snackbar 已先注册 document 监听；此刻 modal 压入共享 Esc 层（监听顺序：通知在前）
    let modalClosed = false
    layerReleases.push(
      pushEscapeLayer({
        handle: () => {
          modalClosed = true
          return true
        },
      }),
    )
    // 焦点在 modal 内容上（事件路径不含任何 snackbar）
    const modalBody = document.createElement('div')
    document.body.appendChild(modalBody)
    const e = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
      composed: true,
    })
    modalBody.dispatchEvent(e)
    expect(modalClosed, '无归属 Esc 交给层栈关 modal').toBe(true)
    expect(e.defaultPrevented, '事件由层栈消费（未被通知阻断）').toBe(true)
    expect(el.classList.contains('oas-open'), '后台 snackbar 不被抢关').toBe(true)
  })

  it('浮层释放后无归属 Esc 仍关最老一条（放行判据不改变既有契约）', () => {
    const a = mount({ open: '', message: 'A', duration: '0' })
    const b = mount({ open: '', message: 'B', duration: '0' })
    layerReleases.push(pushEscapeLayer({ handle: () => true }))
    layerReleases.splice(0)[0]!()
    const closed: string[] = []
    a.addEventListener('oas-close', () => closed.push('A'))
    b.addEventListener('oas-close', () => closed.push('B'))
    escOn(document.body)
    expect(closed).toEqual(['A'])
    expect(b.classList.contains('oas-open')).toBe(true)
  })

  it('焦点在 snackbar 内时 Esc 只关该 snackbar 不关 modal', () => {
    const el = mount({ open: '', message: '当前', duration: '0' })
    let modalClosed = false
    layerReleases.push(
      pushEscapeLayer({
        handle: () => {
          modalClosed = true
          return true
        },
      }),
    )
    const reasons: string[] = []
    el.addEventListener('oas-close', (e) => reasons.push((e as CustomEvent).detail.reason))
    escOn(el) // 键盘事件源自 snackbar（焦点在其内部）
    expect(reasons).toEqual(['escape'])
    expect(modalClosed, '消费后不穿透：modal 层不被连带关闭').toBe(false)
  })

  // 缺陷回归（反向时序①）：modal 层先注册（先压层后开 snackbar），焦点在 snackbar 内的
  // Esc 冒泡到 document 时层栈监听先执行——关 modal 并 stopImmediatePropagation，
  // 焦点所在的 snackbar 收不到 Esc。修复口径：焦点在 snackbar 内的分支下沉为宿主本地
  // keydown 监听（事件冒泡到 document 前消费），与 document 注册先后彻底解耦。
  it('反向时序①：modal 层先压栈、snackbar 后开，焦点在其内部按钮按 Esc 只关 snackbar（window 探针锁 stopPropagation）', () => {
    // modal 先压层：层栈 document 监听先注册
    let modalClosed = false
    layerReleases.push(
      pushEscapeLayer({
        handle: () => {
          modalClosed = true
          return true
        },
      }),
    )
    // snackbar 后开：其 document 监听排在层栈之后（反向时序）
    const el = mount({ open: '', message: '焦点内', closable: '', duration: '0' })
    expect(el.classList.contains('oas-open')).toBe(true)
    const reasons: string[] = []
    el.addEventListener('oas-close', (e) => reasons.push((e as CustomEvent).detail.reason))
    // window 冒泡探针：本地消费后事件不得继续冒泡到 window（防宿主 window 级 Esc 二次响应）
    const windowEsc: string[] = []
    const spy = (e: Event): void => {
      if ((e as KeyboardEvent).key === 'Escape') windowEsc.push('esc')
    }
    window.addEventListener('keydown', spy)
    // 焦点在 snackbar 内部关闭按钮上：事件从 shadow DOM 内派发（真实焦点路径）
    escOn(el.shadowRoot!.querySelector<HTMLButtonElement>('[part="close"]')!)
    window.removeEventListener('keydown', spy)
    expect(reasons).toEqual(['escape'])
    expect(el.classList.contains('oas-open')).toBe(false)
    expect(modalClosed, '焦点在 snackbar 内的 Esc 不连带关 modal').toBe(false)
    expect(windowEsc, 'stopPropagation 阻断：window 冒泡监听收不到本次 Esc').toEqual([])
  })

  // 缺陷回归（反向时序②）：snackbar 全关重开后，其 document 监听重新注册、排到层栈监听
  // 之后——同构的误关路径。焦点在 snackbar 内按 Esc 只关 snackbar，modal 保留。
  it('反向时序②：snackbar 全关重开后 document 监听排层栈之后，焦点入 snackbar 按 Esc 只关 snackbar 不关 modal', () => {
    const el = mount({ open: '', message: '先开', duration: '0' })
    el.removeAttribute('open') // 全关：卸载 snackbar 的 document 监听
    // modal 压层：此刻层栈监听已注册
    let modalClosed = false
    layerReleases.push(
      pushEscapeLayer({
        handle: () => {
          modalClosed = true
          return true
        },
      }),
    )
    el.setAttribute('open', '') // 重开：snackbar document 监听重新注册（排层栈之后）
    expect(el.classList.contains('oas-open')).toBe(true)
    const reasons: string[] = []
    el.addEventListener('oas-close', (e) => reasons.push((e as CustomEvent).detail.reason))
    const windowEsc: string[] = []
    const spy = (e: Event): void => {
      if ((e as KeyboardEvent).key === 'Escape') windowEsc.push('esc')
    }
    window.addEventListener('keydown', spy)
    escOn(box(el)) // 焦点在 snackbar 内部（box 位于 shadow DOM 内）
    window.removeEventListener('keydown', spy)
    expect(reasons).toEqual(['escape'])
    expect(el.classList.contains('oas-open')).toBe(false)
    expect(modalClosed, '焦点在 snackbar 内的 Esc 只关当前条，modal 保留').toBe(false)
    expect(windowEsc, 'stopPropagation 阻断：window 冒泡监听收不到本次 Esc').toEqual([])
  })

  // 缺陷回归（断连重连丢监听）：onLocalEscapeKey 曾在 render() 里经 onCleanup 摘除——
  // 基类 disconnectedCallback 会清空 cleanupFns，且重连走 onReconnect（本组件未覆写），
  // 不重跑 render() → 摘挂重连（re-parent / KeepAlive）后本地 Esc 监听永久丢失，
  // 焦点在重连条内按 Esc 被 document 兜底分支误关最老一条 / 被层栈误关 modal。
  // 修复口径（对齐同文件 pointerenter/focusin 宿主监听先例）：宿主自身监听随宿主节点
  // 存活与 GC，render() 首连仅挂一次不叠加，不进 cleanupFns。
  it('断连重连（re-parent）后本地 Esc 消费不丢失：焦点在重连的 B 内按 Esc 只关 B 不关 A', () => {
    const a = mount({ open: '', message: 'A', duration: '0' })
    const b = mount({ open: '', message: 'B', closable: '', duration: '0' })
    const closed: string[] = []
    a.addEventListener('oas-close', () => closed.push('A'))
    b.addEventListener('oas-close', () => closed.push('B'))
    b.remove()
    document.body.appendChild(b)
    expect(b.classList.contains('oas-open'), '重连后 open 属性重新驱动打开').toBe(true)
    escOn(b.shadowRoot!.querySelector<HTMLButtonElement>('[part="close"]')!)
    expect(closed).toEqual(['B'])
    expect(a.classList.contains('oas-open'), 'A 不被误关').toBe(true)
  })

  it('反向时序 + 重连：modal 层先注册、B 摘挂重连后焦点在其内按 Esc 只关 B 不关 modal', () => {
    let modalClosed = false
    layerReleases.push(
      pushEscapeLayer({
        handle: () => {
          modalClosed = true
          return true
        },
      }),
    )
    const b = mount({ open: '', message: 'B', closable: '', duration: '0' })
    b.remove()
    document.body.appendChild(b)
    expect(b.classList.contains('oas-open')).toBe(true)
    const reasons: string[] = []
    b.addEventListener('oas-close', (e) => reasons.push((e as CustomEvent).detail.reason))
    const windowEsc: string[] = []
    const spy = (e: Event): void => {
      if ((e as KeyboardEvent).key === 'Escape') windowEsc.push('esc')
    }
    window.addEventListener('keydown', spy)
    escOn(b.shadowRoot!.querySelector<HTMLButtonElement>('[part="close"]')!)
    window.removeEventListener('keydown', spy)
    expect(reasons).toEqual(['escape'])
    expect(modalClosed, '重连后本地消费仍生效：不连带关 modal').toBe(false)
    expect(windowEsc, 'stopPropagation 仍阻断 window 冒泡').toEqual([])
  })

  it('重连后监听不叠加：重开 B 后按一次 Esc 只派发一次 oas-close', () => {
    const b = mount({ open: '', message: 'B', closable: '', duration: '0' })
    b.remove()
    document.body.appendChild(b)
    // 重开：走完整关-开边沿（重连态 + 二次断开也不重挂第二份监听）
    b.removeAttribute('open')
    b.setAttribute('open', '')
    expect(b.classList.contains('oas-open')).toBe(true)
    let closes = 0
    b.addEventListener('oas-close', () => closes++)
    escOn(b.shadowRoot!.querySelector<HTMLButtonElement>('[part="close"]')!)
    expect(closes, '监听只挂一份，Esc 单次消费').toBe(1)
  })

  it('IME 组合态的 Esc 不消费（组合取消组词，不关 snackbar）', () => {
    const el = mount({ open: '', message: '提示', duration: '0' })
    let closes = 0
    el.addEventListener('oas-close', () => closes++)
    document.body.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Escape',
        isComposing: true,
        bubbles: true,
        cancelable: true,
        composed: true,
      }),
    )
    expect(closes).toBe(0)
    expect(el.classList.contains('oas-open')).toBe(true)
  })
})

describe('P10 排队模式（queue opt-in）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    vi.useFakeTimers()
  })
  afterEach(() => {
    document.body.innerHTML = ''
    vi.useRealTimers()
  })

  it('栈满时 queue 元素等待不挤掉最老的；空位后依次补上并派发 oas-open', () => {
    const els = [
      mount({ open: '', message: 'A' }),
      mount({ open: '', message: 'B' }),
      mount({ open: '', message: 'C' }),
    ]
    let evicted = 0
    els[0]!.addEventListener('oas-close', () => evicted++)
    const d = mount({ open: '', message: 'D', queue: '' })
    const e = mount({ open: '', message: 'E', queue: '' })
    expect(evicted).toBe(0)
    // D 未展示：无 oas-open 视觉态、对读屏隐藏
    expect(d.classList.contains('oas-open')).toBe(false)
    expect(box(d).getAttribute('aria-hidden')).toBe('true')
    let dOpened = 0
    d.addEventListener('oas-open', () => dOpened++)
    // 关掉最老的一条 → D 补位
    els[0]!.removeAttribute('open')
    expect(dOpened).toBe(1)
    expect(d.classList.contains('oas-open')).toBe(true)
    let eOpened = 0
    e.addEventListener('oas-open', () => eOpened++)
    expect(eOpened).toBe(0)
    // 再关一条 → E 补位
    els[1]!.removeAttribute('open')
    expect(eOpened).toBe(1)
  })

  it('排队等待中移除 open 则出队，不再补位', () => {
    const els = [
      mount({ open: '', message: 'A' }),
      mount({ open: '', message: 'B' }),
      mount({ open: '', message: 'C' }),
    ]
    const d = mount({ open: '', message: 'D', queue: '' })
    d.removeAttribute('open')
    els[0]!.removeAttribute('open')
    let dOpened = 0
    d.addEventListener('oas-open', () => dOpened++)
    expect(dOpened).toBe(0)
  })
})

describe('P12 滑动关闭（swipe）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    vi.useFakeTimers()
  })
  afterEach(() => {
    document.body.innerHTML = ''
    vi.useRealTimers()
  })

  it('纵向滑动超过阈值松手 → oas-close（reason=swipe），滑动中跟手位移', () => {
    const el = mount({ open: '', message: 'A', swipe: '', duration: '0' })
    const b = box(el)
    const reasons: string[] = []
    el.addEventListener('oas-close', (e) => reasons.push((e as CustomEvent).detail.reason))
    b.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientY: 100, cancelable: true }))
    b.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientY: 40, cancelable: true }))
    // 跟手位移（保留水平居中 translate(-50%)）
    expect(b.style.transform).toBe('translate(-50%, -60px)')
    b.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientY: 30, cancelable: true }))
    expect(reasons).toEqual(['swipe'])
  })

  it('未达阈值回弹，不关闭', () => {
    const el = mount({ open: '', message: 'A', swipe: '', duration: '0' })
    const b = box(el)
    let closes = 0
    el.addEventListener('oas-close', () => closes++)
    b.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientY: 100, cancelable: true }))
    b.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientY: 85, cancelable: true }))
    b.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientY: 80, cancelable: true }))
    expect(closes).toBe(0)
    expect(b.style.transform).toBe('')
  })

  it('未开 swipe 属性时不响应拖拽', () => {
    const el = mount({ open: '', message: 'A', duration: '0' })
    const b = box(el)
    let closes = 0
    el.addEventListener('oas-close', () => closes++)
    b.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientY: 100, cancelable: true }))
    b.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientY: 0, cancelable: true }))
    b.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientY: 0, cancelable: true }))
    expect(closes).toBe(0)
    expect(b.style.transform).toBe('')
  })
})

describe('P13 计时进度（progress）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    vi.useFakeTimers()
  })
  afterEach(() => {
    document.body.innerHTML = ''
    vi.useRealTimers()
  })

  it('暂停时进度冻结在剩余比例（scaleX）', () => {
    const el = mount({ open: '', message: '提示', duration: '4000', progress: '' })
    const bar = el.shadowRoot!.querySelector<HTMLElement>('[part="progress"]')!
    expect(bar.hidden).toBe(false)
    vi.advanceTimersByTime(2000)
    hover(el)
    expect(bar.style.transform).toBe('scaleX(0.5)')
    vi.advanceTimersByTime(1500)
    expect(bar.style.transform).toBe('scaleX(0.5)')
    unhover(el)
    expect(bar.style.transition).toContain('transform')
  })

  it('无 progress 属性时进度条隐藏', () => {
    const el = mount({ open: '', message: '提示', duration: '4000' })
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="progress"]')!.hidden).toBe(true)
  })
})

describe('P15 同内容合并 + badge 计数（group）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    vi.useFakeTimers()
  })
  afterEach(() => {
    document.body.innerHTML = ''
    vi.useRealTimers()
  })

  it('同 group 同 message 的新条目被合并：不展示、立即 oas-close（reason=group），既有条目计数 +1 且重置计时', () => {
    const a = mount({ open: '', message: '已保存', group: 'save' })
    vi.advanceTimersByTime(3000) // 剩 1000ms
    const events: Array<{ el: string; type: string; reason?: string }> = []
    a.addEventListener('oas-close', (e) =>
      events.push({ el: 'a', type: 'close', reason: (e as CustomEvent).detail.reason }),
    )
    const b = new OASSnackbar()
    let bOpened = 0
    b.setAttribute('message', '已保存')
    b.setAttribute('group', 'save')
    b.setAttribute('open', '')
    b.addEventListener('oas-open', () => bOpened++)
    b.addEventListener('oas-close', (e) =>
      events.push({ el: 'b', type: 'close', reason: (e as CustomEvent).detail.reason }),
    )
    document.body.appendChild(b)
    expect(bOpened).toBe(0)
    expect(b.classList.contains('oas-open')).toBe(false)
    expect(box(b).getAttribute('aria-hidden')).toBe('true')
    expect(events).toEqual([{ el: 'b', type: 'close', reason: 'group' }])
    const count = a.shadowRoot!.querySelector<HTMLElement>('[part="count"]')!
    expect(count.hidden).toBe(false)
    expect(count.textContent).toBe('×2')
    // 计时已重置为满时长
    vi.advanceTimersByTime(3999)
    expect(events.length).toBe(1)
    vi.advanceTimersByTime(1)
    expect(events).toContainEqual({ el: 'a', type: 'close', reason: 'timeout' })
  })

  it('同 group 不同 message 不合并（各自独立展示）', () => {
    const a = mount({ open: '', message: '已保存', group: 'save' })
    const b = mount({ open: '', message: '已另存', group: 'save' })
    expect(b.classList.contains('oas-open')).toBe(true)
    expect(a.shadowRoot!.querySelector<HTMLElement>('[part="count"]')!.hidden).toBe(true)
  })

  it('message 变化时计数重置', () => {
    const a = mount({ open: '', message: '已保存', group: 'save' })
    mount({ open: '', message: '已保存', group: 'save' })
    expect(a.shadowRoot!.querySelector<HTMLElement>('[part="count"]')!.textContent).toBe('×2')
    a.setAttribute('message', '保存中')
    const count = a.shadowRoot!.querySelector<HTMLElement>('[part="count"]')!
    expect(count.hidden).toBe(true)
  })
})

describe('外部移除 DOM（v-if / re-parent）不留幽灵条目', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    vi.useFakeTimers()
  })
  afterEach(() => {
    document.body.innerHTML = ''
    vi.useRealTimers()
  })

  /**
   * 宿主 v-if / el.remove() / re-parent 场景：open 属性仍在、DOM 直接摘除。
   * 清理若依赖基类 cleanupFns 会漏掉「重连后再次摘挂」的形态——基类只在首次
   * disconnect 跑一次 cleanupFns 随即清空，render() 不重跑、无人重注册，二次起
   * disconnect 零清理：在屏条目幽灵残留 openLists，document 级 Esc 兜底按 openSeq
   * 选中幽灵并消费本次 Esc（用户零反馈），真实在屏条目要多按一次才被关到；
   * 计时器续走、全局监听常驻、排队条目残留 waitQueues 同理。
   */

  it('re-parent 二次摘挂：计时器停走、全局 Esc 监听卸载（Esc 零消费）', () => {
    const a = mount({ open: '', message: 'A', duration: '4000' })
    a.remove() // 第一次摘挂：cleanupFns 清理正常
    document.body.appendChild(a) // 重连：重新入栈 + 重新计时
    expect(vi.getTimerCount()).toBe(1)
    a.remove() // 第二次摘挂：cleanupFns 已被基类清空，清理不得依赖它
    expect(vi.getTimerCount(), '二次断连停掉计时器').toBe(0)
    const e = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
      composed: true,
    })
    document.body.dispatchEvent(e)
    expect(e.defaultPrevented, '幽灵不吞 Esc（末条移除后全局监听已卸载）').toBe(false)
  })

  it('re-parent 过的 A 被再次摘除后：第一次 Esc 即关到真实在屏的 B（幽灵不派发 close）', () => {
    const a = mount({ open: '', message: 'A', duration: '0' })
    const b = mount({ open: '', message: 'B', duration: '0' })
    a.remove()
    document.body.appendChild(a) // re-parent 重连（同一实例，openSeq 重新分配）
    a.remove() // 再次摘除：二次 disconnect，A 此处幽灵化
    const closed: string[] = []
    a.addEventListener('oas-close', () => closed.push('A'))
    b.addEventListener('oas-close', (e) => closed.push(`B:${(e as CustomEvent).detail.reason}`))
    escOn(document.body)
    expect(closed, '第一次 Esc 关最老的真实在屏条目 B（reason=escape），幽灵 A 不派发 close').toEqual(['B:escape'])
    expect(b.classList.contains('oas-open')).toBe(false)
  })

  it('全部条目被外部移除（含 re-parent 过的）后 document Esc 零响应', () => {
    const a = mount({ open: '', message: 'A', duration: '0' })
    mount({ open: '', message: 'B', duration: '0' })
    a.remove()
    document.body.appendChild(a) // A 经历过一次摘挂（幽灵化前提）
    for (const el of [...document.querySelectorAll<OASSnackbar>('oas-snackbar')]) el.remove()
    const e = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
      composed: true,
    })
    document.body.dispatchEvent(e)
    expect(e.defaultPrevented, '无在屏条目时 Esc 不被消费（监听已摘）').toBe(false)
    expect(a.classList.contains('oas-open')).toBe(false)
  })

  it('断连清理后重连：A 只重新登记一次（无重复条目），Esc 逐条消费与常开一致', () => {
    const a = mount({ open: '', message: 'A', duration: '0' })
    const b = mount({ open: '', message: 'B', duration: '0' })
    a.remove()
    document.body.appendChild(a)
    // 重连重走打开边沿：A push 到末尾重新入栈（openSeq 重新分配，成为最新）→ openLists=[B, A]。
    // 若存在重复登记（如 [B, A, A]），B 会被顶成 2 倍间距、且 Esc 消费序列异常。
    expect(b.style.getPropertyValue('--snackbar-stack-shift')).toBe(`${STACK_GAP}px`)
    expect(a.style.getPropertyValue('--snackbar-stack-shift')).toBe('0px')
    const closed: string[] = []
    a.addEventListener('oas-close', () => closed.push('A'))
    b.addEventListener('oas-close', () => closed.push('B'))
    escOn(document.body) // 关最老 B
    escOn(document.body) // 关 A
    expect(closed, '两次 Esc 恰好各消费 B、A 一次（无重复登记）').toEqual(['B', 'A'])
  })

  it('首次 v-if 移除 A 后第一次 Esc 即关到真实在屏的 B（清理不依赖二次断连形态）', () => {
    const a = mount({ open: '', message: 'A', duration: '0' })
    const b = mount({ open: '', message: 'B', duration: '0' })
    const closed: string[] = []
    a.addEventListener('oas-close', () => closed.push('A'))
    b.addEventListener('oas-close', (e) => closed.push(`B:${(e as CustomEvent).detail.reason}`))
    a.remove() // 模拟 v-if：不移除 open 属性，直接摘 DOM
    escOn(document.body)
    expect(closed).toEqual(['B:escape'])
    expect(b.classList.contains('oas-open')).toBe(false)
  })

  it('queue 等待条目被直接 remove：出队且前排关闭后不唤醒已卸载条目，重连后正常补位一次', () => {
    const els = [
      mount({ open: '', message: 'A' }),
      mount({ open: '', message: 'B' }),
      mount({ open: '', message: 'C' }),
    ]
    const d = mount({ open: '', message: 'D', queue: '' }) // 栈满 → 等待
    let dOpened = 0
    d.addEventListener('oas-open', () => dOpened++)
    d.remove() // 等待中被宿主摘除（首次 disconnect → 出队）
    els[0]!.removeAttribute('open') // 前排腾位
    els[1]!.removeAttribute('open')
    els[2]!.removeAttribute('open')
    expect(dOpened, '已卸载条目不被 drainQueue 唤醒').toBe(0)
    expect(d.classList.contains('oas-open')).toBe(false)
    // 重连（open 仍在、栈已空）→ 直接补位展示，且只登记一次
    document.body.appendChild(d)
    expect(dOpened).toBe(1)
    expect(d.classList.contains('oas-open')).toBe(true)
    // D 重连后登记唯一：再开两条，D 作为最老一条占最高栈位（若 D 重复登记，栈位会被压低）
    mount({ open: '', message: 'E' })
    const f = mount({ open: '', message: 'F' })
    expect(d.style.getPropertyValue('--snackbar-stack-shift')).toBe(`${STACK_GAP * 2}px`)
    expect(f.style.getPropertyValue('--snackbar-stack-shift')).toBe('0px')
  })
})
