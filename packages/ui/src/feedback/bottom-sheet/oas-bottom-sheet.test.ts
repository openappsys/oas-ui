import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { setLocale } from '@oas-ui/i18n'
import '@oas-ui/i18n'
import { OASBottomSheet } from './index.js'

import { readShadowStyleText } from '@oas-ui/core/styles'
function mount(attrs: Record<string, string> = {}, content = ''): OASBottomSheet {
  const el = new OASBottomSheet()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  if (content) el.innerHTML = content
  // 遗留单测原位路径（portal 流由真浏览器 e2e 覆盖；happy-dom 跨 shadow 焦点缺陷）
  el.setAttribute('portal', 'off')
  document.body.appendChild(el)
  return el
}

function sheet(el: OASBottomSheet): HTMLElement {
  return el.shadowRoot!.querySelector('[part="sheet"]')!
}

/** 默认 portal 路径挂载（不写 portal=off）：覆盖 portal 会话边缘序列 */
function mountPortal(attrs: Record<string, string> = {}, content = ''): OASBottomSheet {
  const el = new OASBottomSheet()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  if (content) el.innerHTML = content
  document.body.appendChild(el)
  return el
}

function portalHostOf(el: OASBottomSheet): HTMLElement | null {
  return (
    [...document.querySelectorAll<HTMLElement & { __overlayPortalOwner?: Element }>('.oas-portal-bottom-sheet')].find(
      (h) => h.__overlayPortalOwner === el,
    ) ?? null
  )
}

function sheetAnywhere(el: OASBottomSheet): HTMLElement {
  return (
    el.shadowRoot!.querySelector<HTMLElement>('[part="sheet"]') ??
    portalHostOf(el)!.shadowRoot!.querySelector<HTMLElement>('[part="sheet"]')!
  )
}

function backdrop(el: OASBottomSheet): HTMLElement {
  return el.shadowRoot!.querySelector('[part="backdrop"]')!
}

describe('OASBottomSheet', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('渲染 backdrop + sheet + handle + content 结构（SSR 快照同构）', () => {
    const el = mount()
    expect(el.shadowRoot!.querySelectorAll('[part="backdrop"]').length).toBe(1)
    expect(sheet(el).getAttribute('role')).toBe('dialog')
    expect(sheet(el).getAttribute('aria-modal')).toBe('true')
    expect(el.shadowRoot!.querySelectorAll('[part="handle"]').length).toBe(1)
    expect(el.shadowRoot!.querySelectorAll('[part="content"]').length).toBe(1)
  })

  it('open 属性在场时 sheet 平移归位（transform 无 100% 下推）', () => {
    const el = mount({ open: '' })
    const style = readShadowStyleText(el.shadowRoot!)
    expect(style).toContain(':host([open]) .sheet')
    expect(style).toContain('translateY(0)')
  })

  // 暗色下面板底色与遮罩压暗背景接近、向上黑投影不可见：顶缘需 token 描边保持辨识度；
  // border-box 使内联 maxHeight 外高精确不膨胀；passive 为 PC 下拉透明结构占位，须去除顶边
  it('sheet 顶缘描边走 --oas-color-border 且 border-box 封顶不膨胀，passive 透传态去除顶边', () => {
    const el = mount({ open: '' })
    const css = readShadowStyleText(el.shadowRoot!)
    const clean = css.replace(/\/\*[\s\S]*?\*\//g, '')
    const base = /(?:^|\})\s*\.sheet\s*\{[^}]*\}/.exec(clean)?.[0] ?? ''
    expect(base).toMatch(/box-sizing:\s*border-box/)
    expect(base).toMatch(/border-top:\s*1px solid var\(--oas-color-border\)/)
    expect(base).toMatch(/outline:\s*1px solid var\(--oas-glass-ring, transparent\)/)
    const passive = /:host\(\[passive\]\)\s+\.sheet\s*\{[^}]*\}/.exec(clean)?.[0] ?? ''
    expect(passive).toMatch(/border-top:\s*0/)
  })

  it('max-height 数字按 vh → dvh 双写处理，带单位值原样使用', () => {
    // 数字值先写 vh 再写 dvh：不支持 dvh 的引擎忽略第二条赋值（保留 70vh），支持者取 70dvh。
    // happy-dom 不校验单位、照单全收，这里断言最终值 = dvh（旧引擎回退无法在 e2e 模拟，由本文件源码断言 + style-conventions 守卫锁定）。
    const a = mount({ 'max-height': '70', open: '' })
    expect(sheet(a).style.maxHeight).toBe('70dvh')
    const b = mount({ 'max-height': '600px', open: '' })
    expect(sheet(b).style.maxHeight).toBe('600px')
    // 双写机制锁在源码：两条赋值必须同时存在且 vh 在前（顺序即回退链）
    const src = readFileSync(join(__dirname, 'oas-bottom-sheet.ts'), 'utf8')
    const vhAt = src.indexOf('`${raw}vh`')
    const dvhAt = src.indexOf('`${raw}dvh`')
    expect(vhAt, '数字值先写 vh 回退').toBeGreaterThan(-1)
    expect(dvhAt, '再写 dvh 覆盖').toBeGreaterThan(vhAt)
  })

  it('小数 max-height 与整数同口径：基础态同样按 vh → dvh 双写（数值不被静默丢弃）', () => {
    // 基础态写作裸 `85.5` 会被引擎按非法长度丢弃（面板退化为无上限），下限不该由值形态决定
    const el = mount({ 'max-height': '85.5', open: '' })
    expect(sheet(el).style.maxHeight).toBe('85.5dvh')
  })

  it('点 backdrop 派发 oas-close（reason=backdrop）', () => {
    const el = mount({ open: '' })
    let detail: unknown = null
    el.addEventListener('oas-close', (e: Event) => (detail = (e as CustomEvent).detail))
    backdrop(el).click()
    expect(detail).toEqual({ reason: 'backdrop' })
  })

  it('Esc 派发 oas-close（reason=esc）——文档级层栈，焦点落在 body 也生效', () => {
    const el = mount({ open: '' })
    let detail: unknown = null
    el.addEventListener('oas-close', (e: Event) => (detail = (e as CustomEvent).detail))
    // 焦点刻意留在面板外（WebKit 焦点掉 body 的真实场景）：Esc 由 overlay-stack
    // 文档级监听承接，不依赖焦点路由
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    expect(detail).toEqual({ reason: 'esc' })
  })

  it('未开 open 时 Esc/点 backdrop 不派发（Esc 层未压栈也不吞事件）', () => {
    const el = mount()
    let fired = 0
    el.addEventListener('oas-close', () => fired++)
    const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    document.body.dispatchEvent(esc)
    backdrop(el).click()
    expect(fired).toBe(0)
    expect(esc.defaultPrevented, '无层消费时 Esc 不得被 preventDefault 吞掉').toBe(false)
  })

  it('Esc 层栈 LIFO：两层同开后开者先关，第二次 Esc 关先开者', () => {
    const a = mount({ open: '' }, '<button>a</button>')
    const b = mount({ open: '' }, '<button>b</button>')
    let closeA = 0
    let closeB = 0
    // 宿主契约模拟：收到 oas-close 即移除 open（真实宿主行为，驱动退栈）
    a.addEventListener('oas-close', () => {
      closeA++
      a.removeAttribute('open')
    })
    b.addEventListener('oas-close', () => {
      closeB++
      b.removeAttribute('open')
    })
    const esc = () =>
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    esc()
    expect(closeB, '后开者（栈顶）先关').toBe(1)
    expect(closeA, '一次 Esc 只关一层').toBe(0)
    esc()
    expect(closeA, '第二次 Esc 关先开者').toBe(1)
    expect(closeB, 'B 只关一次（退栈后不再消费）').toBe(1)
  })

  it('关闭即退栈：open 移除后 Esc 不再被本层消费', () => {
    const el = mount({ open: '' })
    let fired = 0
    el.addEventListener('oas-close', () => fired++)
    el.removeAttribute('open')
    const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    document.body.dispatchEvent(esc)
    expect(fired).toBe(0)
    expect(esc.defaultPrevented, '退栈后不得残留幽灵层吞 Esc').toBe(false)
  })

  it('断开连接退栈：open 态移除 DOM 后 Esc 不消费、不阻断文档其他监听', () => {
    const el = mount({ open: '' })
    let other = 0
    const otherListener = (): void => {
      other++
    }
    document.addEventListener('keydown', otherListener)
    el.remove()
    const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    document.body.dispatchEvent(esc)
    document.removeEventListener('keydown', otherListener)
    expect(other, '层已退栈，document 其他监听照常收到事件').toBe(1)
    expect(esc.defaultPrevented).toBe(false)
  })

  it('passive 模式不注册 Esc 层（PC 形态结构占位不抢 Esc）', () => {
    const el = mount({ open: '', passive: '' })
    let fired = 0
    el.addEventListener('oas-close', () => fired++)
    const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    document.body.dispatchEvent(esc)
    expect(fired).toBe(0)
    expect(esc.defaultPrevented).toBe(false)
  })

  it('下滑超阈值（>80px）派发 oas-close（reason=drag）；未超回弹不派发', () => {
    const el = mount({ open: '' })
    const handle = el.shadowRoot!.querySelector('.handle')!
    // 超阈值下滑
    let detail: unknown = null
    el.addEventListener('oas-close', (e: Event) => (detail = (e as CustomEvent).detail))
    handle.dispatchEvent(new PointerEvent('pointerdown', { clientY: 100, button: 0, bubbles: true }))
    document.dispatchEvent(new PointerEvent('pointermove', { clientY: 220, bubbles: true, cancelable: true }))
    document.dispatchEvent(new PointerEvent('pointerup', { clientY: 220, bubbles: true }))
    expect(detail).toEqual({ reason: 'drag' })
    // 未超阈值：小幅下滑回弹不派发
    detail = null
    handle.dispatchEvent(new PointerEvent('pointerdown', { clientY: 100, button: 0, bubbles: true }))
    document.dispatchEvent(new PointerEvent('pointermove', { clientY: 130, bubbles: true, cancelable: true }))
    document.dispatchEvent(new PointerEvent('pointerup', { clientY: 130, bubbles: true }))
    expect(detail).toBeNull()
  })

  it('下滑跟手：move 时 sheet transform 跟随 deltaY（只跟下滑）', () => {
    const el = mount({ open: '' })
    const handle = el.shadowRoot!.querySelector('.handle')!
    handle.dispatchEvent(new PointerEvent('pointerdown', { clientY: 100, button: 0, bubbles: true }))
    document.dispatchEvent(new PointerEvent('pointermove', { clientY: 160, bubbles: true, cancelable: true }))
    expect(sheet(el).style.transform).toBe('translateY(60px)')
    // 上升（负 delta）钳到 0
    document.dispatchEvent(new PointerEvent('pointermove', { clientY: 50, bubbles: true, cancelable: true }))
    expect(sheet(el).style.transform).toBe('translateY(0px)')
    document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }))
  })

  it('safe-area-inset-bottom 内边距走 env()（刘海屏手势区适配）', () => {
    const el = mount()
    const style = readShadowStyleText(el.shadowRoot!)
    expect(style).toContain('safe-area-inset-bottom')
  })

  it('焦点陷阱：最后一个可聚焦元素 Tab 循环回第一个', () => {
    const el = mount({ open: '' }, '<button id="b1">a</button><button id="b2">b</button>')
    const b1 = el.querySelector('#b1') as HTMLElement
    const b2 = el.querySelector('#b2') as HTMLElement
    b2.focus()
    expect(document.activeElement, '前置：焦点在末元素').toBe(b2)
    const ev = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, composed: true, cancelable: true })
    b2.dispatchEvent(ev)
    expect(ev.defaultPrevented, '末元素 Tab 被焦点陷阱接管').toBe(true)
    expect(document.activeElement, 'Tab 从末元素循环回首个可聚焦元素').toBe(b1)
  })

  it('打开态聚焦：焦点落到面板内首个可聚焦控件', () => {
    const el = mount({ open: '' }, '<button id="b1">a</button><button id="b2">b</button>')
    expect(document.activeElement).toBe(el.querySelector('#b1'))
  })

  it('面板容器 tabindex=-1（焦点兜底的可达性基础）', () => {
    const el = mount()
    expect(sheet(el).getAttribute('tabindex')).toBe('-1')
  })

  it('首控件 focus 失败（WebKit 焦点时序）：rAF 兜底重试后焦点进面板（容器兜底）', async () => {
    const el = mount({ 'max-height': '600px' }, '<button id="b1">a</button>')
    const b1 = el.querySelector('#b1') as HTMLElement
    // 模拟 WebKit：focus() 调过但焦点掉 body
    b1.focus = () => {}
    el.setAttribute('open', '')
    // 首帧同步尝试已失败（焦点未进面板）
    expect(document.activeElement === b1).toBe(false)
    // rAF 兜底：重试仍失败 → 聚焦面板容器（shadow 内 sheet → document.activeElement retarget 到 host）
    await new Promise((r) => setTimeout(r, 80))
    expect(document.activeElement, '兜底后焦点应进面板（落在容器 host 上）').toBe(el)
    expect(el.shadowRoot!.activeElement, '面板容器（shadow 内 .sheet）应持有焦点').toBe(
      el.shadowRoot!.querySelector('.sheet'),
    )
  })

  it('关闭/断开即弃挂起的聚焦重试：关闭后兜底不得再抢焦点', async () => {
    const el = mount({ 'max-height': '600px' }, '<button id="b1">a</button>')
    const b1 = el.querySelector('#b1') as HTMLElement
    b1.focus = () => {}
    el.setAttribute('open', '')
    // 同步序列内关闭（rAF 尚未触发）→ 兜底排程必须作废
    el.removeAttribute('open')
    await new Promise((r) => setTimeout(r, 80))
    expect(document.activeElement === el, '关闭后不得聚焦面板容器').toBe(false)
  })

  it('同 shadow root 兄弟控件持有焦点：打开时让位不抢（combobox 移动形态回归）', async () => {
    // 构造宿主组件：shadow 内 input（兄弟控件）+ bottom-sheet（打开态）
    const host = document.createElement('div')
    document.body.appendChild(host)
    const shadow = host.attachShadow({ mode: 'open' })
    const input = document.createElement('input')
    shadow.appendChild(input)
    const el = new OASBottomSheet()
    el.innerHTML = '<button>option</button>'
    shadow.appendChild(el)
    input.focus()
    expect(shadow.activeElement).toBe(input)
    // 打开：兄弟 input 持焦 → 不得抢走焦点（否则宿主 blur 收起面板）
    el.setAttribute('open', '')
    expect(shadow.activeElement, '兄弟控件持焦时打开不得抢焦点').toBe(input)
    // rAF 兜底同样让位
    await new Promise((r) => setTimeout(r, 80))
    expect(shadow.activeElement, 'rAF 兜底不得抢兄弟控件焦点').toBe(input)
  })
})

// ---------- 下滑判定升级：速度关断 + 多段档位 ----------

function handleOf(el: OASBottomSheet): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>('.handle')!
}

function statusOf(el: OASBottomSheet): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>('.status')!
}

/** 桩出面板高度（happy-dom 无布局，getBoundingClientRect 全 0） */
function stubSheetHeight(el: OASBottomSheet, height: number): void {
  sheet(el).getBoundingClientRect = () => ({ height, width: 375, top: 0, left: 0 }) as DOMRect
}

function pointerAt(type: string, y: number, timeStamp: number, pointerId = 1): PointerEvent {
  const ev = new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    composed: true,
    button: 0,
    pointerId,
    clientX: 100,
    clientY: y,
  })
  // 显式时间戳驱动速度窗口：合成事件同刻构造时 timeStamp 不可控（同 swipe-cell 手法）
  Object.defineProperty(ev, 'timeStamp', { value: timeStamp })
  return ev
}

/** 完整下滑手势：[clientY, timeStamp] 序列（首点为 down，末点为 up） */
function dragGesture(el: OASBottomSheet, points: Array<[number, number]>): void {
  const [down, ...rest] = points
  handleOf(el).dispatchEvent(pointerAt('pointerdown', down![0], down![1]))
  for (const [y, t] of rest) document.dispatchEvent(pointerAt('pointermove', y, t))
  const last = points[points.length - 1]!
  document.dispatchEvent(pointerAt('pointerup', last[0], last[1]))
}

describe('OASBottomSheet 下滑判定升级', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  function mountOpen(attrs: Record<string, string> = {}, height = 400, content = '<p>内容</p>'): OASBottomSheet {
    const el = mount({ open: '', ...attrs }, content)
    stubSheetHeight(el, height)
    return el
  }

  it('快速下滑（位移未过半）按速度请求关闭：oas-close reason=drag', () => {
    const el = mountOpen()
    const reasons: unknown[] = []
    el.addEventListener('oas-close', (e) => reasons.push((e as CustomEvent).detail))
    // 10px / 10ms = 1px/ms ≥ 0.5：位移远不足半高也关
    dragGesture(el, [
      [100, 0],
      [110, 10],
    ])
    expect(reasons).toEqual([{ reason: 'drag' }])
  })

  it('慢速下滑过面板高度一半关闭；不过半回弹全开', () => {
    const el = mountOpen()
    const reasons: unknown[] = []
    el.addEventListener('oas-close', (e) => reasons.push((e as CustomEvent).detail))
    // 慢速：250px / 1000ms = 0.25px/ms < flick；250 > 400/2
    dragGesture(el, [
      [100, 0],
      [350, 1000],
    ])
    expect(reasons).toEqual([{ reason: 'drag' }])

    const el2 = mountOpen()
    const reasons2: unknown[] = []
    el2.addEventListener('oas-close', (e) => reasons2.push((e as CustomEvent).detail))
    // 150px < 200px：回弹全开、零事件
    dragGesture(el2, [
      [100, 0],
      [250, 1000],
    ])
    expect(reasons2).toEqual([])
    expect(sheet(el2).style.transform, '回弹归位').toBe('')
    expect(el2.hasAttribute('data-detent'), '未启用 detents 不写档位镜像').toBe(false)
  })

  it('detents 关闭时零新行为：把手维持 aria-hidden 装饰语义', () => {
    const el = mountOpen()
    const handle = handleOf(el)
    expect(handle.getAttribute('aria-hidden')).toBe('true')
    expect(handle.hasAttribute('role')).toBe(false)
    expect(handle.hasAttribute('tabindex')).toBe(false)
    expect(el.hasAttribute('data-detent')).toBe(false)
  })

  it('detents=half：慢速拖动过一半吸附半开（data-detent=half、面板停半高、不派发关闭）', () => {
    const el = mountOpen({ detents: 'half' })
    const reasons: unknown[] = []
    el.addEventListener('oas-close', (e) => reasons.push((e as CustomEvent).detail))
    dragGesture(el, [
      [100, 0],
      [220, 1000],
    ])
    expect(reasons).toEqual([])
    expect(el.getAttribute('data-detent')).toBe('half')
    expect(sheet(el).style.transform, '面板停半高（400/2）').toBe('translateY(200px)')
  })

  it('detents=half：半开态再次慢速下拉越过判定请求关闭（不落到全开）', () => {
    const el = mountOpen({ detents: 'half' })
    dragGesture(el, [
      [100, 0],
      [220, 1000],
    ])
    expect(el.getAttribute('data-detent')).toBe('half')
    const reasons: unknown[] = []
    el.addEventListener('oas-close', (e) => reasons.push((e as CustomEvent).detail))
    // 起始偏移 200，慢速再下拉 120 → 320，最近档位为关闭（400）
    dragGesture(el, [
      [100, 0],
      [220, 1000],
    ])
    expect(reasons).toEqual([{ reason: 'drag' }])
  })

  it('detents=half：半开态向上拖回全开（data-detent=full、清除内联位移）', () => {
    const el = mountOpen({ detents: 'half' })
    dragGesture(el, [
      [100, 0],
      [220, 1000],
    ])
    expect(el.getAttribute('data-detent')).toBe('half')
    // 起始偏移 200，慢速上推 120 → 80，最近档位全开（0）
    dragGesture(el, [
      [200, 0],
      [80, 1000],
    ])
    expect(el.getAttribute('data-detent')).toBe('full')
    expect(sheet(el).style.transform).toBe('')
  })

  it('detents=half：aria 同步（把手 role=button + aria-expanded；status 播报档位）', () => {
    const el = mountOpen({ detents: 'half' })
    const handle = handleOf(el)
    expect(handle.getAttribute('role')).toBe('button')
    expect(handle.getAttribute('tabindex')).toBe('0')
    expect(handle.getAttribute('aria-label')).toBe('面板档位')
    expect(handle.getAttribute('aria-expanded'), '全开为 true').toBe('true')
    expect(handle.hasAttribute('aria-hidden')).toBe(false)

    dragGesture(el, [
      [100, 0],
      [220, 1000],
    ])
    expect(handle.getAttribute('aria-expanded'), '半开为 false').toBe('false')
    expect(statusOf(el).getAttribute('role')).toBe('status')
    expect(statusOf(el).textContent).toBe('面板已半展开')

    dragGesture(el, [
      [200, 0],
      [80, 1000],
    ])
    expect(handle.getAttribute('aria-expanded')).toBe('true')
    expect(statusOf(el).textContent).toBe('面板已全展开')
  })

  it('detents=half：把手键盘等价路径 Enter / Space 切换档位，且不派发 oas-close', () => {
    const el = mountOpen({ detents: 'half' })
    const handle = handleOf(el)
    const closes: unknown[] = []
    el.addEventListener('oas-close', (e) => closes.push((e as CustomEvent).detail))
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    expect(el.getAttribute('data-detent')).toBe('half')
    expect(handle.getAttribute('aria-expanded')).toBe('false')
    expect(sheet(el).style.transform).toBe('translateY(200px)')
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }))
    expect(el.getAttribute('data-detent')).toBe('full')
    expect(handle.getAttribute('aria-expanded')).toBe('true')
    // 键盘路径只切档位：档位切换不得被误判为关闭请求（宿主删掉 open 的破坏性事件）
    expect(closes, 'Enter / Space 切换档位不派发 oas-close').toEqual([])
  })

  it('detents 非法值不启用档位（不写 data-detent、把手保持装饰语义）', () => {
    const el = mountOpen({ detents: 'foo' })
    expect(el.hasAttribute('data-detent')).toBe(false)
    expect(handleOf(el).getAttribute('aria-hidden')).toBe('true')
    expect(handleOf(el).hasAttribute('role')).toBe(false)
  })

  it('多指：第二指 down 不重入、move 不驱动偏移、up 不终结拖拽（第一指松手才落定）', () => {
    const el = mountOpen()
    const handle = handleOf(el)
    const closes: unknown[] = []
    el.addEventListener('oas-close', (e) => closes.push((e as CustomEvent).detail))
    // 第一指落下 → 拖到 60px
    handle.dispatchEvent(pointerAt('pointerdown', 100, 0, 1))
    // 第二指落下：重入守卫忽略（不得重置起点/高度快照）
    handle.dispatchEvent(pointerAt('pointerdown', 50, 0, 2))
    document.dispatchEvent(pointerAt('pointermove', 160, 1000, 1))
    expect(sheet(el).style.transform, '第一指 move 按第一指起点跟手').toBe('translateY(60px)')
    // 第二指 move：会话过滤忽略，偏移不变
    document.dispatchEvent(pointerAt('pointermove', 300, 1000, 2))
    expect(sheet(el).style.transform, '第二指 move 不得驱动面板').toBe('translateY(60px)')
    // 第二指 up：不得终结拖拽（监听是持久注册 + 会话守卫，不再被 once 提前摘除）
    document.dispatchEvent(pointerAt('pointerup', 300, 1000, 2))
    expect(sheet(el).classList.contains('dragging'), '第二指松手后拖拽仍在进行').toBe(true)
    expect(closes, '第二指 up 不落定、不派发关闭').toEqual([])
    // 第一指继续 move：会话仍存活
    document.dispatchEvent(pointerAt('pointermove', 200, 2000, 1))
    expect(sheet(el).style.transform, '第一指可继续拖动').toBe('translateY(100px)')
    // 第一指 up 才落定：慢速 + 不足半高 → 回弹全开、零事件
    document.dispatchEvent(pointerAt('pointerup', 200, 2000, 1))
    expect(sheet(el).style.transform, '第一指松手落定回弹').toBe('')
    expect(closes).toEqual([])
  })

  it('detents 启用但面板关闭：把手回落装饰语义（关闭态不留控件语义）', () => {
    const el = mountOpen({ detents: 'half' })
    const handle = handleOf(el)
    expect(handle.getAttribute('role'), '展开态是控件').toBe('button')
    el.removeAttribute('open')
    expect(handle.getAttribute('aria-hidden'), '关闭态恢复装饰语义').toBe('true')
    expect(handle.hasAttribute('role')).toBe(false)
    expect(handle.hasAttribute('tabindex')).toBe(false)
    expect(handle.hasAttribute('aria-label')).toBe(false)
    expect(handle.hasAttribute('aria-expanded')).toBe(false)
    // 再打开：控件语义恢复（档位复位为全开）
    el.setAttribute('open', '')
    expect(handle.hasAttribute('aria-hidden')).toBe(false)
    expect(handle.getAttribute('role')).toBe('button')
    expect(handle.getAttribute('tabindex')).toBe('0')
    expect(handle.getAttribute('aria-expanded')).toBe('true')
  })

  it('焦点陷阱含 shadow 把手：detents 启用 + open 时排在序列首位（含初始聚焦仍落内容）', () => {
    const el = mountOpen({ detents: 'half' }, 400, '<button id="b1">a</button><button id="b2">b</button>')
    const handle = handleOf(el)
    const b2 = el.querySelector('#b2') as HTMLElement
    // 初始聚焦不抢内容焦点：仍是面板内首个 light 控件（把手只是辅助控件）
    expect(document.activeElement, '打开态初始聚焦落面板内容').toBe(el.querySelector('#b1'))
    expect(el.shadowRoot!.activeElement, '初始聚焦不落把手').not.toBe(handle)
    // 末元素 Tab → 把手（陷阱序列首位）：不逃出面板
    b2.focus()
    b2.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }))
    expect(el.shadowRoot!.activeElement, 'Tab 从末元素循环到 shadow 把手').toBe(handle)
    // 把手 Shift+Tab → 末元素：不逃出面板
    handle.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, composed: true, cancelable: true }),
    )
    expect(document.activeElement, 'Shift+Tab 从把手循环到末元素').toBe(b2)
  })

  it('detents 关闭：陷阱序列不含把手（Tab 仍在 light 控件间循环）', () => {
    const el = mountOpen({}, 400, '<button id="b1">a</button><button id="b2">b</button>')
    const handle = handleOf(el)
    const b2 = el.querySelector('#b2') as HTMLElement
    b2.focus()
    b2.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }))
    expect(document.activeElement, 'Tab 从末元素回到首个 light 控件').toBe(el.querySelector('#b1'))
    expect(el.shadowRoot!.activeElement, '把手不可聚焦').not.toBe(handle)
  })

  it('detents 关闭态不写档位镜像；关闭时清除内联位移', () => {
    const el = mountOpen({ detents: 'half' })
    expect(el.getAttribute('data-detent')).toBe('full')
    el.removeAttribute('open')
    expect(el.hasAttribute('data-detent')).toBe(false)
    expect(sheet(el).style.transform).toBe('')
    expect(statusOf(el).textContent).toBe('')
  })

  it('detents=half：视口 resize（横竖屏切换）后停驻位移按新面板高度重算', () => {
    const el = mountOpen({ detents: 'half' }, 400)
    handleOf(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    expect(sheet(el).style.transform).toBe('translateY(200px)')
    stubSheetHeight(el, 300)
    window.dispatchEvent(new Event('resize'))
    expect(sheet(el).style.transform, '半开停驻 px 按新面板高度重算').toBe('translateY(150px)')
  })

  it('detents=half：拖拽进行中 resize 不抢手势（跟手位移不被重算覆盖），落定后再按新高度吸附', () => {
    const el = mountOpen({ detents: 'half' }, 400)
    handleOf(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    expect(sheet(el).style.transform).toBe('translateY(200px)')
    // 半开态开始拖拽：起始偏移 200，慢速下拉 60 → 260
    handleOf(el).dispatchEvent(pointerAt('pointerdown', 100, 0))
    document.dispatchEvent(pointerAt('pointermove', 160, 1000))
    expect(sheet(el).style.transform).toBe('translateY(260px)')
    stubSheetHeight(el, 300)
    window.dispatchEvent(new Event('resize'))
    expect(sheet(el).style.transform, '拖拽中不被 resize 重算覆盖').toBe('translateY(260px)')
    // 落定：拖拽快照高度 400 下 260 最接近半开 200 → 吸附半开；吸附位移按当前面板高 300/2 重算
    document.dispatchEvent(pointerAt('pointerup', 160, 2000))
    expect(el.getAttribute('data-detent')).toBe('half')
    expect(sheet(el).style.transform).toBe('translateY(150px)')
  })

  it('切换 passive 清掉内联 transform（非 passive 残留不污染宿主布局）', () => {
    const el = mountOpen({ detents: 'half' }, 400)
    handleOf(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    expect(sheet(el).style.transform).toBe('translateY(200px)')
    el.setAttribute('passive', '')
    expect(sheet(el).style.transform, 'passive 分支清内联 transform').toBe('')
  })

  it('断开连接清掉内联 transform（passive/半开残留不随宿主外泄）', () => {
    const el = mountOpen({ detents: 'half' }, 400)
    handleOf(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    expect(sheet(el).style.transform).toBe('translateY(200px)')
    el.remove()
    expect(sheet(el).style.transform, 'disconnectedCallback 清内联 transform').toBe('')
  })

  it('半开态保留 open 切 passive：resize 与把手键盘路径都不把位移写回内嵌面板；切回恢复 half', () => {
    const el = mountOpen({ detents: 'half' }, 400)
    handleOf(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    expect(el.getAttribute('data-detent')).toBe('half')
    expect(sheet(el).style.transform).toBe('translateY(200px)')
    // 展开态跨断点切 PC：保留 open 加 passive，清内联位移
    el.setAttribute('passive', '')
    expect(sheet(el).style.transform, 'passive 清内联位移').toBe('')
    // PC 下窗口 resize：不得把半高位移写回 position:static 的内嵌面板
    window.dispatchEvent(new Event('resize'))
    expect(sheet(el).style.transform, 'passive 下 resize 不写回半开位移').toBe('')
    // 被动态把手键盘路径：Enter 不写位移、不切档位（切回仍是 half）
    handleOf(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    expect(sheet(el).style.transform, 'passive 下 Enter 不写内联位移').toBe('')
    el.removeAttribute('passive')
    expect(el.getAttribute('data-detent'), 'passive 下 Enter 不改档位').toBe('half')
    expect(sheet(el).style.transform, '切回非 passive 恢复 half 位移').toBe('translateY(200px)')
    // Space 同理（再次切 passive 验证）
    el.setAttribute('passive', '')
    handleOf(el).dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }))
    expect(sheet(el).style.transform, 'passive 下 Space 不写内联位移').toBe('')
    el.removeAttribute('passive')
    expect(el.getAttribute('data-detent'), 'passive 下 Space 不改档位').toBe('half')
    expect(sheet(el).style.transform).toBe('translateY(200px)')
  })
})

// ---------------------------------------------------------------------------
// passive 与 portal 边缘序列
// ---------------------------------------------------------------------------

describe('passive 与 portal 边缘序列', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('open + 默认 portal：动态切 passive 拆除 portal 会话并归位组件 shadow', () => {
    const el = mountPortal({ open: '' }, '<p>内容</p>')
    expect(el.shadowRoot!.querySelector('.overlay-root'), 'open 态默认 portal 已搬离组件 shadow').toBeNull()
    expect(portalHostOf(el), 'open 态落位 body 级 portal 宿主').toBeInstanceOf(HTMLElement)
    el.setAttribute('passive', '')
    expect(el.shadowRoot!.querySelector('.overlay-root'), 'passive 归位组件 shadow 原位').toBeInstanceOf(HTMLElement)
    expect(portalHostOf(el), 'portal 会话已拆除（无孤儿宿主）').toBeNull()
    expect(el.shadowRoot!.querySelector('[part="sheet"]'), 'sheet 已回组件 shadow').toBeInstanceOf(HTMLElement)
  })

  it('passive 切回打开态：重新落位 portal 并恢复当前 detent 位移', () => {
    const el = mountPortal({ open: '', detents: 'half' }, '<p>内容</p>')
    const sheetEl = sheetAnywhere(el)
    sheetEl.getBoundingClientRect = () => ({ height: 400, width: 375, top: 0, left: 0 }) as DOMRect
    const handle = sheetEl.querySelector<HTMLElement>('[part="handle"]')!
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    expect(el.getAttribute('data-detent')).toBe('half')
    expect(sheetEl.style.transform).toBe('translateY(200px)')
    // 切 passive：归位原位、清内联位移与档位镜像（内部档位状态保留）
    el.setAttribute('passive', '')
    expect(el.shadowRoot!.querySelector('.overlay-root')).toBeInstanceOf(HTMLElement)
    expect(sheetEl.style.transform, 'passive 清内联位移').toBe('')
    expect(el.hasAttribute('data-detent'), 'passive 不保留档位镜像').toBe(false)
    // 切回非 passive 打开态：重新落位 portal，恢复 half 档位与按面板高的停驻位移
    el.removeAttribute('passive')
    expect(portalHostOf(el), '重新落位 portal 宿主').toBeInstanceOf(HTMLElement)
    expect(el.shadowRoot!.querySelector('.overlay-root'), '面板再次搬入 portal').toBeNull()
    expect(el.getAttribute('data-detent'), '档位镜像恢复').toBe('half')
    expect(sheetEl.style.transform, '半开位移恢复（400/2）').toBe('translateY(200px)')
  })
})

// ---------------------------------------------------------------------------
// 软键盘感知（keyboard-aware）：可见视口收紧上限 + 输入聚焦滚入可见区
// ---------------------------------------------------------------------------

/** 键盘可见时上下各留的安全余量（与组件常量对齐）：800 - 300 的可见高扣掉两侧余量 = 484 */
const KEYBOARD_LIMIT_PX = '484px'

/**
 * visualViewport 桩：只实现组件订阅所需的最小面（height + resize/scroll 监听）。
 * 布局视口（innerHeight）固定 800 模拟 iOS offset 型键盘：vv.height 缩小即键盘内插。
 */
function stubVisualViewport(innerHeight = 800) {
  const originalInnerHeight = window.innerHeight
  const listeners = new Map<string, Set<() => void>>()
  const viewport = {
    height: innerHeight,
    width: 390,
    offsetTop: 0,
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
  const emit = (type: 'resize' | 'scroll') => {
    for (const fn of listeners.get(type) ?? []) fn()
  }
  return {
    /**
     * 模拟键盘弹出（inset>0）/ 收起（inset=0）；type 切换 resize / scroll 两条触发路径。
     * offsetTop 模拟键盘把可视带在布局视口内推起：可视带高 = innerHeight - offsetTop - inset。
     */
    setInset(inset: number, type: 'resize' | 'scroll' = 'resize', offsetTop = 0) {
      viewport.height = innerHeight - offsetTop - inset
      viewport.offsetTop = offsetTop
      emit(type)
    },
    /** 模拟横竖屏切换：布局视口高与可视带几何同步改写并广播 resize（双通道） */
    rotate(layoutHeight: number, height: number, offsetTop = 0) {
      innerHeight = layoutHeight
      window.innerHeight = layoutHeight
      viewport.height = height
      viewport.offsetTop = offsetTop
      emit('resize')
      window.dispatchEvent(new Event('resize'))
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

const HOST_CONTENT = '<input id="field" type="search"><button id="act">ok</button><input id="check" type="checkbox">'

describe('软键盘感知（keyboard-aware）', () => {
  const originalScrollIntoView = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView')
  let vp: ReturnType<typeof stubVisualViewport>
  let scrollSpy: ReturnType<typeof vi.fn>

  beforeEach(() => {
    document.body.innerHTML = ''
    vp = stubVisualViewport()
    scrollSpy = vi.fn()
    Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value: scrollSpy })
  })

  afterEach(() => {
    vp.restore()
    if (originalScrollIntoView) Object.defineProperty(Element.prototype, 'scrollIntoView', originalScrollIntoView)
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('键盘弹出：面板上限收到「可见高 - 上下安全余量」；收起恢复原上限', () => {
    const el = mount({ open: '' })
    expect(sheet(el).style.maxHeight, '无键盘时保持 CSS 缺省（不写内联）').toBe('')
    vp.setInset(300)
    expect(sheet(el).style.maxHeight, '可视高 500 扣掉上下各 8px 余量').toBe(KEYBOARD_LIMIT_PX)
    vp.setInset(0)
    expect(sheet(el).style.maxHeight, '键盘收起恢复 CSS 缺省').toBe('')
  })

  it('0 上限收起顶缘描边：max-height=0 与键盘夹取到 0 时标记 data-zero-cap，恢复 >0 后移除', () => {
    const el = mount({ open: '', 'max-height': '0' })
    const css = readShadowStyleText(el.shadowRoot!)
    const clean = css.replace(/\/\*[\s\S]*?\*\//g, '')
    const zeroRule = /\.sheet\[data-zero-cap\]\s*\{[^}]*\}/.exec(clean)?.[0] ?? ''
    expect(zeroRule).toMatch(/border-top-width:\s*0/)
    expect(sheet(el).style.maxHeight).toBe('0dvh')
    expect(sheet(el).hasAttribute('data-zero-cap'), 'max-height=0 时标记 0 上限').toBe(true)

    // 键盘夹取到 0（可视高 16px 扣上下各 8px 余量 = 0）：同样标记；恢复 >0 即移除
    el.setAttribute('max-height', '300px')
    expect(sheet(el).hasAttribute('data-zero-cap'), '恢复 >0 上限即移除标记').toBe(false)
    vp.setInset(784)
    expect(sheet(el).style.maxHeight).toBe('0px')
    expect(sheet(el).hasAttribute('data-zero-cap'), '键盘夹取到 0 时标记 0 上限').toBe(true)

    vp.setInset(0)
    expect(sheet(el).style.maxHeight).toBe('300px')
    expect(sheet(el).hasAttribute('data-zero-cap'), '键盘收起恢复 >0 后移除标记').toBe(false)
  })

  it('键盘 vv 的 scroll 事件同样收紧（iOS 键盘弹出会推可视视口）', () => {
    const el = mount({ open: '' })
    vp.setInset(300, 'scroll')
    expect(sheet(el).style.maxHeight).toBe(KEYBOARD_LIMIT_PX)
  })

  it('键盘伴随 offsetTop 推起：内插按「布局高 - offsetTop - 可视高」计，上限按可见带宽收紧', () => {
    // innerHeight 800、可视带高 500 被推到 offsetTop=120：真实底部遮挡 = 180（≥120 键盘可见）
    const el = mount({ open: '' })
    vp.setInset(180, 'resize', 120)
    expect(sheet(el).style.maxHeight, '可见带 500 扣两侧余量 = 484').toBe(KEYBOARD_LIMIT_PX)
    expect(sheet(el).style.getPropertyValue('--oas-keyboard-inset'), '底部让位 = 布局视口底 - 可视带底').toBe('180px')
  })

  it('底部让位 CSS 变量：键盘弹出写入 inset、收起清零（offsetTop 型 iOS 抬回可视区）', () => {
    const el = mount({ open: '' })
    expect(sheet(el).style.getPropertyValue('--oas-keyboard-inset'), '无键盘时不写让位变量').toBe('')
    vp.setInset(300)
    expect(sheet(el).style.getPropertyValue('--oas-keyboard-inset')).toBe('300px')
    // offsetTop 推起：可视带底 = 120 + 320 = 440 → 布局视口底 800 - 440 = 360
    vp.setInset(360, 'scroll', 120)
    expect(sheet(el).style.getPropertyValue('--oas-keyboard-inset')).toBe('360px')
    vp.setInset(0)
    expect(sheet(el).style.getPropertyValue('--oas-keyboard-inset'), '收起后让位归零（清内联变量）').toBe('')
  })

  it('横竖屏切换（布局视口与可视带同时变化）：上限与底部让位按新视口重算', () => {
    const el = mount({ open: '' })
    vp.setInset(180, 'resize', 120) // 800 - 120 - 500 = 180
    expect(sheet(el).style.maxHeight).toBe(KEYBOARD_LIMIT_PX)
    expect(sheet(el).style.getPropertyValue('--oas-keyboard-inset')).toBe('180px')
    // 旋转到 400 高：可视带 180、offsetTop 60 → 内插 = 400 - 60 - 180 = 160，上限 = 180 - 16 = 164
    vp.rotate(400, 180, 60)
    expect(sheet(el).style.maxHeight).toBe('164px')
    expect(sheet(el).style.getPropertyValue('--oas-keyboard-inset')).toBe('160px')
  })

  it('拖拽中键盘弹出：几何让位延后到落定（拖拽中不跳变），落定后应用', () => {
    const el = mount({ open: '' })
    // 慢速下拉 60px（未过半）：拖拽中
    handleOf(el).dispatchEvent(pointerAt('pointerdown', 100, 0))
    document.dispatchEvent(pointerAt('pointermove', 160, 1000))
    expect(sheet(el).style.transform).toBe('translateY(60px)')
    vp.setInset(300)
    expect(sheet(el).style.transform, '拖拽中跟手位移不受键盘变化打断').toBe('translateY(60px)')
    expect(sheet(el).style.maxHeight, '拖拽中不收紧上限').toBe('')
    expect(sheet(el).style.getPropertyValue('--oas-keyboard-inset'), '拖拽中不写底部让位').toBe('')
    // 松手回弹全开后才应用键盘几何
    document.dispatchEvent(pointerAt('pointerup', 160, 2000))
    expect(sheet(el).style.maxHeight).toBe(KEYBOARD_LIMIT_PX)
    expect(sheet(el).style.getPropertyValue('--oas-keyboard-inset')).toBe('300px')
  })

  it('关闭后底部让位归零（退订清内联变量）', () => {
    const el = mount({ open: '' })
    vp.setInset(300)
    expect(sheet(el).style.getPropertyValue('--oas-keyboard-inset')).toBe('300px')
    el.removeAttribute('open')
    expect(sheet(el).style.getPropertyValue('--oas-keyboard-inset')).toBe('')
    expect(sheet(el).style.maxHeight).toBe('')
  })

  it('切换 passive 清键盘让位（内插归零、不残留内联变量）', () => {
    const el = mount({ open: '' })
    vp.setInset(300)
    expect(sheet(el).style.getPropertyValue('--oas-keyboard-inset')).toBe('300px')
    el.setAttribute('passive', '')
    expect(sheet(el).style.getPropertyValue('--oas-keyboard-inset')).toBe('')
  })

  it('键盘态切 passive：清掉键盘写入的内联 max-height（passive 的 max-height:none 不被旧 px 压过）', () => {
    const el = mount({ open: '' })
    vp.setInset(300)
    expect(sheet(el).style.maxHeight).toBe(KEYBOARD_LIMIT_PX)
    el.setAttribute('passive', '')
    expect(sheet(el).style.maxHeight, '清掉键盘夹取写的 px 上限').toBe('')
    expect(getComputedStyle(sheet(el)).maxHeight, 'computed 回到 passive 的 max-height: none').toBe('none')
  })

  it('键盘态 + max-height 属性切 passive：清内联让 passive:none 生效；切回恢复属性声明上限', () => {
    const el = mount({ open: '', 'max-height': '50vh' })
    vp.setInset(300)
    expect(sheet(el).style.maxHeight).toBe('400px')
    el.setAttribute('passive', '')
    expect(sheet(el).style.maxHeight, 'passive 不残留 px 上限').toBe('')
    // 键盘收起后切回非 passive：恢复属性声明的基础上限（不再被旧键盘 px 限制）
    vp.setInset(0)
    el.removeAttribute('passive')
    expect(sheet(el).style.maxHeight, '切回非 passive 恢复属性声明上限 50vh').toBe('50vh')
  })

  it('键盘态断开连接：清掉键盘写入的内联 max-height', () => {
    const el = mount({ open: '' })
    vp.setInset(300)
    expect(sheet(el).style.maxHeight).toBe(KEYBOARD_LIMIT_PX)
    el.remove()
    expect(sheet(el).style.maxHeight, '断开清理键盘写入的内联上限').toBe('')
  })

  it('键盘态退订（keyboard-aware=off）恢复属性声明上限（不破坏非键盘态上限）', () => {
    const el = mount({ open: '', 'max-height': '50vh' })
    vp.setInset(300)
    expect(sheet(el).style.maxHeight).toBe('400px')
    el.setAttribute('keyboard-aware', 'off')
    expect(vp.listenerCount(), '退订键盘订阅').toBe(0)
    expect(sheet(el).style.maxHeight, '恢复属性声明上限 50vh').toBe('50vh')
  })

  it('offsetTop 推起但真实遮挡低于阈值：不把「innerHeight - 可视高」高估成键盘（不收紧）', () => {
    // innerHeight 800、可视带高 380 被推到 offsetTop=320：真实遮挡 = 100 < 120 → 不判键盘
    // （旧实现按 800-380=420 高估，错把上限收到 380-16=364）
    const el = mount({ open: '' })
    vp.setInset(100, 'resize', 320)
    expect(sheet(el).style.maxHeight, '真实遮挡 100 低于键盘阈值，不收紧').toBe('')
  })

  it('键盘推挤动画中 offsetTop 持续变化：内插跌破阈值即恢复原上限（scroll 通道重同步）', () => {
    const el = mount({ open: '' })
    vp.setInset(180, 'resize', 120) // 内插 180 → 收紧 484
    expect(sheet(el).style.maxHeight).toBe(KEYBOARD_LIMIT_PX)
    vp.setInset(100, 'scroll', 200) // offsetTop 120→200：内插 180→100，不再判键盘
    expect(sheet(el).style.maxHeight, '阈值以下恢复 CSS 缺省').toBe('')
  })

  it('既有 max-height 更小时保持原上限（只收紧不放大）', () => {
    const el = mount({ open: '', 'max-height': '50vh' }) // 800 * 50% = 400px < 484
    vp.setInset(300)
    expect(sheet(el).style.maxHeight).toBe('400px')
  })

  it('既有 max-height 更大时被可见视口压下来', () => {
    const el = mount({ open: '', 'max-height': '80vh' }) // 640px > 484
    vp.setInset(300)
    expect(sheet(el).style.maxHeight).toBe(KEYBOARD_LIMIT_PX)
  })

  it('数值 max-height（vh 语义）同样参与收紧', () => {
    const el = mount({ open: '', 'max-height': '70' }) // 560px > 484
    vp.setInset(300)
    expect(sheet(el).style.maxHeight).toBe(KEYBOARD_LIMIT_PX)
  })

  it('小数 max-height 键盘态按小数百分比参与夹取（与整数同口径）', () => {
    const el = mount({ open: '', 'max-height': '50.5' }) // 800 * 50.5% = 404px < 484
    vp.setInset(300)
    expect(sheet(el).style.maxHeight, '小数值换算成 px 后参与 min() 夹取').toBe('404px')
  })

  it('宿主 --oas-bottom-sheet-max-height: 50%：收紧取 min(400, 464)=400px 不放大，恢复清内联', () => {
    const el = mount({ open: '' })
    el.style.setProperty('--oas-bottom-sheet-max-height', '50%')
    vp.setInset(200, 'resize', 120) // 可视带 480，limit 464；50% × 800 = 400
    expect(sheet(el).style.maxHeight).toBe('400px')
    vp.setInset(0)
    expect(sheet(el).style.maxHeight).toBe('')
  })

  it('max-height="50%" 属性通道：收紧取 min(400, 464)=400px，恢复回 50% 基础值', () => {
    const el = mount({ open: '', 'max-height': '50%' })
    vp.setInset(200, 'resize', 120)
    expect(sheet(el).style.maxHeight).toBe('400px')
    vp.setInset(0)
    expect(sheet(el).style.maxHeight).toBe('50%')
  })

  it('宿主 --oas-bottom-sheet-max-height: none：无声明上限只收紧到可见带 864px，不落回 85% 猜测值 850px', () => {
    vp.restore()
    vp = stubVisualViewport(1000)
    const el = mount({ open: '' })
    el.style.setProperty('--oas-bottom-sheet-max-height', 'none')
    vp.setInset(120) // 可视带 880，limit 864 > 0.85 × 1000 = 850
    expect(sheet(el).style.maxHeight).toBe('864px')
    vp.setInset(0)
    expect(sheet(el).style.maxHeight).toBe('')
  })

  it('max-height="none" 属性通道：无声明上限只按可见带收紧，恢复回 none 基础值', () => {
    const el = mount({ open: '', 'max-height': 'none' })
    vp.setInset(200, 'resize', 120)
    expect(sheet(el).style.maxHeight).toBe('464px')
    vp.setInset(0)
    expect(sheet(el).style.maxHeight).toBe('none')
  })

  it('宿主 --oas-bottom-sheet-max-height: calc(50% - 50px)：收紧取 min(350, 464)=350px 不放大，恢复清内联', () => {
    const el = mount({ open: '' })
    el.style.setProperty('--oas-bottom-sheet-max-height', 'calc(50% - 50px)')
    vp.setInset(200, 'resize', 120) // 50% × 800 - 50 = 350 < 464
    expect(sheet(el).style.maxHeight).toBe('350px')
    vp.setInset(0)
    expect(sheet(el).style.maxHeight).toBe('')
  })

  it('max-height="calc(50% - 50px)" 属性通道：收紧取 350px 不放大，恢复回 calc 基础值', () => {
    const el = mount({ open: '', 'max-height': 'calc(50% - 50px)' })
    vp.setInset(200, 'resize', 120)
    expect(sheet(el).style.maxHeight).toBe('350px')
    vp.setInset(0)
    expect(sheet(el).style.maxHeight).toBe('calc(50% - 50px)')
  })

  it('detents=half：键盘收紧面板后半开位移按新面板高重算；收起后恢复', () => {
    const el = mount({ open: '', detents: 'half' }, HOST_CONTENT)
    stubSheetHeight(el, 400)
    handleOf(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    expect(sheet(el).style.transform, '全开下面板 400 → 半开位移 200').toBe('translateY(200px)')
    // 键盘收紧上限后面板实测高度变小（浏览器重排后 rect 变小）
    stubSheetHeight(el, 300)
    vp.setInset(300)
    expect(sheet(el).style.maxHeight).toBe(KEYBOARD_LIMIT_PX)
    expect(sheet(el).style.transform, '半开位移按新面板高重算（300/2），不得保留旧偏移').toBe('translateY(150px)')
    // 键盘收起：面板恢复原高，位移回到原一半
    stubSheetHeight(el, 400)
    vp.setInset(0)
    expect(sheet(el).style.transform).toBe('translateY(200px)')
    expect(el.getAttribute('data-detent'), '键盘往返不改变档位').toBe('half')
  })

  it('keyboard-aware="off"：零行为、零订阅', () => {
    const el = mount({ open: '', 'keyboard-aware': 'off' })
    expect(vp.listenerCount()).toBe(0)
    vp.setInset(300)
    expect(sheet(el).style.maxHeight).toBe('')
    expect(vp.listenerCount()).toBe(0)
  })

  it('非法值回落开启（三态：缺省/非法 = 开，仅 off 关）', () => {
    const el = mount({ open: '', 'keyboard-aware': 'whatever' })
    vp.setInset(300)
    expect(sheet(el).style.maxHeight).toBe(KEYBOARD_LIMIT_PX)
  })

  it('keyboard-aware 大小写不敏感（"OFF" 同样关闭）', () => {
    const el = mount({ open: '', 'keyboard-aware': 'OFF' })
    vp.setInset(300)
    expect(sheet(el).style.maxHeight).toBe('')
  })

  it('passive 模式不参与：不订阅、不收紧', () => {
    const el = mount({ open: '', passive: '' })
    expect(vp.listenerCount()).toBe(0)
    vp.setInset(300)
    expect(sheet(el).style.maxHeight).toBe('')
  })

  it('关闭即退订并恢复上限（无残留监听）', () => {
    const el = mount({ open: '' })
    vp.setInset(300)
    expect(vp.listenerCount(), 'open 态订阅 resize + scroll 两路').toBe(2)
    el.removeAttribute('open')
    expect(vp.listenerCount(), '关闭必须退订').toBe(0)
    expect(sheet(el).style.maxHeight).toBe('')
  })

  it('断开连接退订（不留 document 级残留监听）', () => {
    const el = mount({ open: '' })
    expect(vp.listenerCount()).toBe(2)
    el.remove()
    expect(vp.listenerCount()).toBe(0)
  })

  it('聚焦文本输入 → scrollIntoView（block: nearest）', () => {
    const el = mount({ open: '' }, HOST_CONTENT)
    const field = el.querySelector('#field') as HTMLElement
    // 打开态自动聚焦首个控件（即 #field）已经滚过一次：清空后单看 focusin 这一次
    scrollSpy.mockClear()
    field.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: true }))
    expect(scrollSpy).toHaveBeenCalledTimes(1)
    expect(scrollSpy.mock.calls[0]![0]).toEqual({ block: 'nearest' })
    expect(scrollSpy.mock.instances[0], '滚动目标是输入本身（由它向上带动滚动容器）').toBe(field)
  })

  it('非文本控件（按钮 / checkbox）聚焦不触发滚动', () => {
    const el = mount({ open: '' }, HOST_CONTENT)
    scrollSpy.mockClear()
    ;(el.querySelector('#act') as HTMLElement).dispatchEvent(
      new FocusEvent('focusin', { bubbles: true, composed: true }),
    )
    ;(el.querySelector('#check') as HTMLElement).dispatchEvent(
      new FocusEvent('focusin', { bubbles: true, composed: true }),
    )
    expect(scrollSpy).not.toHaveBeenCalled()
  })

  it('textarea 与 contenteditable 同样视为文本输入', () => {
    const el = mount({ open: '' }, '<textarea id="area"></textarea><div id="editable" contenteditable="true"></div>')
    scrollSpy.mockClear()
    ;(el.querySelector('#area') as HTMLElement).dispatchEvent(
      new FocusEvent('focusin', { bubbles: true, composed: true }),
    )
    expect(scrollSpy).toHaveBeenCalledTimes(1)
    // happy-dom 不实现 isContentEditable 的判定语义，contenteditable 分支按属性名兜底
    ;(el.querySelector('#editable') as HTMLElement).dispatchEvent(
      new FocusEvent('focusin', { bubbles: true, composed: true }),
    )
    expect(scrollSpy).toHaveBeenCalledTimes(2)
  })

  it('关闭态聚焦不滚动（面板不可交互时不打扰页面滚动）', () => {
    const el = mount({}, HOST_CONTENT)
    ;(el.querySelector('#field') as HTMLElement).dispatchEvent(
      new FocusEvent('focusin', { bubbles: true, composed: true }),
    )
    expect(scrollSpy).not.toHaveBeenCalled()
  })

  it('键盘弹出后把焦点所在的文本输入再滚一次（聚焦时键盘尚未占位）', () => {
    const el = mount({ open: '' }, HOST_CONTENT)
    const field = el.querySelector('#field') as HTMLElement
    // 打开态的首个控件就是 #field：自动聚焦已滚过一次，清空后看键盘变化这一次
    scrollSpy.mockClear()
    field.focus()
    expect(scrollSpy, '重复聚焦不再产生 focusin').not.toHaveBeenCalled()
    vp.setInset(300)
    expect(scrollSpy, '键盘占位后再次滚入可见区').toHaveBeenCalledTimes(1)
    expect(scrollSpy.mock.instances[0]).toBe(field)
    // 键盘收起不额外滚动
    vp.setInset(0)
    expect(scrollSpy).toHaveBeenCalledTimes(1)
  })
})

describe('OASBottomSheet portal 桥接双绑定去重（宿主守卫顺序无关）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('桥接插槽内容 focusin / keydown：revealTextInput 恰处理 1 次（宿主守卫顺序无关锁定）', async () => {
    // 静态插槽内容（bottom-sheet 的桥接无宿主侧动态重同步通道，动态场景由 popover 的
    // slotBridgeObserver 覆盖）——探针锁定：宿主路径跳过后软键盘滚入只经 owner 克隆回传
    // 处理 1 次
    const el = new OASBottomSheet()
    el.setAttribute('open', '')
    el.innerHTML = '<div class="sheet-body"><input id="bs-dedup-input" /></div>'
    document.body.appendChild(el)
    await Promise.resolve()
    const host = document.querySelector<HTMLElement>('[data-oas-bottom-sheet-portal]')
    expect(host?.contains(document.querySelector('.sheet-body')), '插槽内容已桥接前置').toBe(true)
    const spy = vi.spyOn(el as unknown as { revealTextInput: (t: EventTarget | null) => unknown }, 'revealTextInput')
    const input = document.getElementById('bs-dedup-input')!
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, composed: true }))
    input.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: true }))
    expect(spy.mock.calls.length, 'focusin 滚入恰处理 1 次（宿主路径不双跑）').toBe(1)
    expect(el.hasAttribute('open'), '面板不被宿主路径误关').toBe(true)
    expect(document.querySelector('[data-oas-bottom-sheet-portal]') !== null, '宿主无异常拆除').toBe(true)
  })
})
