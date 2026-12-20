import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { OASTour, type TourStep } from './index.js'
import { getRegisteredOverlayMaxZ } from '../../shared/overlay-z.js'
import { hasActiveEscapeLayer, pushEscapeLayer } from '../../shared/overlay-stack.js'

import { readShadowStyleText } from '@oas-ui/core/styles'
const STEPS = JSON.stringify([
  { selector: '#step1', title: '第一步', description: '这里是第一步' },
  { selector: '#step2', title: '第二步', description: '这里是第二步' },
])

/** 构造 DOMRect mock（happy-dom 不做布局，getBoundingClientRect 恒为 0） */
function rect(x: number, y: number, w: number, h: number): DOMRect {
  return {
    x,
    y,
    width: w,
    height: h,
    top: y,
    left: x,
    right: x + w,
    bottom: y + h,
    toJSON: () => ({}),
  } as DOMRect
}

function setTargetRect(id: string, r: DOMRect): void {
  const el = document.getElementById(id)
  if (el) Object.defineProperty(el, 'getBoundingClientRect', { value: () => r, configurable: true })
}

function mount(attrs: Record<string, string> = {}, steps = STEPS): OASTour {
  document.body.innerHTML = `<div id="step1" style="height:40px;width:120px"></div><div id="step2" style="height:40px;width:120px"></div>`
  setTargetRect('step1', rect(100, 100, 120, 40))
  setTargetRect('step2', rect(100, 300, 120, 40))
  const el = new OASTour()
  el.setAttribute('steps', steps)
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  document.body.appendChild(el)
  return el
}

/** 当前实例拥有的 portal 宿主（默认 portal 或显式 append-to 打开期间存在） */
function hostOfTour(el: OASTour): HTMLElement | undefined {
  return [...document.querySelectorAll<HTMLElement>('[data-oas-tour-portal]')].find(
    (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
  )
}

/** 浮层当前所在 shadow 根：portal 期间在宿主 shadow，原位时在组件 shadow */
function tourRoot(el: OASTour): ShadowRoot {
  return hostOfTour(el)?.shadowRoot ?? el.shadowRoot!
}

function popup(el: OASTour): HTMLElement {
  return tourRoot(el).querySelector<HTMLElement>('.popup')!
}
function maskSegs(el: OASTour): HTMLElement[] {
  return [...tourRoot(el).querySelectorAll<HTMLElement>('.mask-seg')]
}
function targetOf(el: OASTour): HTMLElement {
  return document.getElementById('step1')!
}

async function tick(): Promise<void> {
  await new Promise((r) => requestAnimationFrame(() => r(null)))
}

/** update() 为 protected，测试经类型桥触发增量同步 */
function forceUpdate(el: OASTour): void {
  ;(el as unknown as { update(): void }).update()
}

beforeEach(() => {
  document.body.innerHTML = ''
  localStorage.clear()
})

afterEach(() => {
  // happy-dom 清空 innerHTML 不保证触发 disconnectedCallback：先显式 remove 打开态 tour，
  // 确保 portal 会话/全屏账本/层级账本完整回收，不跨用例残留
  document.querySelectorAll('oas-tour').forEach((el) => el.remove())
  document.body.innerHTML = ''
  localStorage.clear()
  vi.restoreAllMocks()
})

describe('A 定位与滚动', () => {
  it('默认 placement=bottom：弹层在目标下方，data-placement 同步', async () => {
    const el = mount()
    el.setAttribute('open', '')
    await tick()
    const p = popup(el)
    p.getBoundingClientRect = () => rect(0, 0, 200, 80)
    forceUpdate(el)
    expect(p.style.top).toBe('148px')
    expect(p.style.left).toBe('60px')
    expect(p.getAttribute('data-placement')).toBe('bottom')
  })

  it('placement=right：弹层在目标右侧并垂直居中', async () => {
    const el = mount({ placement: 'right' })
    el.setAttribute('open', '')
    await tick()
    const p = popup(el)
    p.getBoundingClientRect = () => rect(0, 0, 200, 80)
    forceUpdate(el)
    expect(p.style.top).toBe('80px')
    expect(p.style.left).toBe('228px')
    expect(p.getAttribute('data-placement')).toBe('right')
  })

  it('目标贴视口底边：bottom 溢出自动翻转 top', async () => {
    window.innerHeight = 600
    window.innerWidth = 800
    const el = mount()
    setTargetRect('step1', rect(100, 540, 120, 60))
    el.setAttribute('open', '')
    await tick()
    const p = popup(el)
    p.getBoundingClientRect = () => rect(0, 0, 200, 80)
    forceUpdate(el)
    expect(p.getAttribute('data-placement')).toBe('top')
    expect(p.style.top).toBe('452px')
  })

  it('空 steps 安全：open 时不抛错、弹层隐藏', async () => {
    const el = mount({}, '[]')
    el.setAttribute('open', '')
    await tick()
    expect(() => forceUpdate(el)).not.toThrow()
  })

  it('open 时目标 scrollIntoView 被调用（可配 options）', async () => {
    const el = mount({ 'scroll-into-view-options': '{"behavior":"smooth","block":"center"}' })
    const t = targetOf(el)
    const spy = vi.fn()
    ;(t as unknown as { scrollIntoView: unknown }).scrollIntoView = spy
    el.setAttribute('open', '')
    await tick()
    expect(spy).toHaveBeenCalled()
    expect(spy.mock.calls[0]![0]).toEqual({ behavior: 'smooth', block: 'center' })
  })

  it('scroll-padding 设置目标 scrollMargin（px）', async () => {
    const el = mount({ 'scroll-padding': '24' })
    el.setAttribute('open', '')
    await tick()
    expect(targetOf(el).style.scrollMargin).toContain('24px')
  })

  it('滚动后重定位：目标 rect 变化 + window scroll → 弹层位置更新', async () => {
    const el = mount()
    el.setAttribute('open', '')
    await tick()
    setTargetRect('step1', rect(100, 200, 120, 40))
    window.dispatchEvent(new Event('scroll'))
    await tick()
    const p = popup(el)
    p.getBoundingClientRect = () => rect(0, 0, 200, 80)
    forceUpdate(el)
    expect(p.style.top).toBe('248px')
  })

  it('arrow 默认显示，arrow="false" 隐藏，data-placement 随翻转同步', async () => {
    const el = mount()
    el.setAttribute('open', '')
    await tick()
    const arrow = tourRoot(el).querySelector<HTMLElement>('[data-popper-arrow]')!
    expect(arrow.hidden).toBe(false)
    expect(popup(el).getAttribute('data-placement')).toBe('bottom')
    el.setAttribute('arrow', 'false')
    expect(arrow.hidden).toBe(true)
  })

  it('auto-reposition="false"：不翻转、不夹取（保持声明 placement 与原始坐标）', async () => {
    window.innerHeight = 600
    window.innerWidth = 800
    const el = mount({ 'auto-reposition': 'false' })
    setTargetRect('step1', rect(100, 540, 120, 60))
    el.setAttribute('open', '')
    await tick()
    const p = popup(el)
    p.getBoundingClientRect = () => rect(0, 0, 200, 80)
    forceUpdate(el)
    // 底部空间不足也不翻转到 top
    expect(p.getAttribute('data-placement')).toBe('bottom')
    // 不做视口避让：top = 540+60+8 = 608 > 600
    expect(p.style.top).toBe('608px')
  })

  it('-start/-end 对齐：箭头内联偏移指向目标中心投影（不再固定 16px）', async () => {
    const el = mount({ placement: 'bottom-start' })
    el.setAttribute('open', '')
    await tick()
    const p = popup(el)
    p.getBoundingClientRect = () => rect(0, 0, 200, 80)
    forceUpdate(el)
    const arrow = tourRoot(el).querySelector<HTMLElement>('[data-popper-arrow]')!
    // bottom-start：popup 左缘 = 目标左缘（100），目标中心 X=160 → 箭头 left = 160-100-4 = 56
    expect(arrow.style.left).toBe('56px')
  })

  it('arrow-point-at-center：弹层被视口夹取偏移后箭头仍指向目标中心', async () => {
    const el = mount({ 'arrow-point-at-center': 'true' })
    setTargetRect('step1', rect(10, 100, 120, 40))
    el.setAttribute('open', '')
    await tick()
    const p = popup(el)
    p.getBoundingClientRect = () => rect(0, 0, 200, 80)
    forceUpdate(el)
    const arrow = tourRoot(el).querySelector<HTMLElement>('[data-popper-arrow]')!
    // bottom 中心对齐 + 目标贴左缘：popup left 被夹取到 4，目标中心 X=70 → 箭头 left = 70-4-4 = 62
    expect(arrow.style.left).toBe('62px')
  })

  it('无 arrow-point-at-center：center 对齐箭头保持 CSS 居中（不写内联偏移）', async () => {
    const el = mount()
    setTargetRect('step1', rect(10, 100, 120, 40))
    el.setAttribute('open', '')
    await tick()
    const p = popup(el)
    p.getBoundingClientRect = () => rect(0, 0, 200, 80)
    forceUpdate(el)
    const arrow = tourRoot(el).querySelector<HTMLElement>('[data-popper-arrow]')!
    expect(arrow.style.left).toBe('')
  })
})

describe('A 遮罩与形态', () => {
  it('mask 默认模态：4 条遮罩段渲染并覆盖', async () => {
    const el = mount()
    el.setAttribute('open', '')
    await tick()
    expect(maskSegs(el).length).toBe(4)
    for (const s of maskSegs(el)) expect(s.style.display).not.toBe('none')
  })

  it('mask="false" 非模态：遮罩段隐藏', async () => {
    const el = mount({ mask: 'false' })
    el.setAttribute('open', '')
    await tick()
    for (const s of maskSegs(el)) expect(s.style.display).toBe('none')
  })

  it('mask 颜色可配：mask=\'{"color":"#112233"}\' → 遮罩段背景色', async () => {
    const el = mount({ mask: '{"color":"#112233"}' })
    el.setAttribute('open', '')
    await tick()
    for (const s of maskSegs(el)) expect(s.style.background).toBe('#112233')
  })

  it('type=primary：弹层 data-type 同步（CSS 类选择器钩子）', async () => {
    const el = mount({ type: 'primary' })
    el.setAttribute('open', '')
    await tick()
    expect(popup(el).getAttribute('data-type')).toBe('primary')
  })

  it('gap 数字 → 高亮内边距（padding）', async () => {
    const el = mount({ gap: '8' })
    el.setAttribute('open', '')
    await tick()
    const h = tourRoot(el).querySelector<HTMLElement>('.highlight')!
    expect(h.style.top).toBe('92px') // 100 - 8
    expect(h.style.left).toBe('92px')
    expect(h.style.width).toBe('136px') // 120 + 16
    expect(h.style.height).toBe('56px') // 40 + 16
  })

  it('gap 对象 {padding,radius} → 高亮内边距 + 圆角', async () => {
    const el = mount({ gap: '{"padding":10,"radius":16}' })
    el.setAttribute('open', '')
    await tick()
    const h = tourRoot(el).querySelector<HTMLElement>('.highlight')!
    expect(h.style.top).toBe('90px')
    expect(h.style.borderRadius).toBe('16px')
  })

  it('gap offset 双轴：{"offset":[10,20]} 水平/垂直独立外扩', async () => {
    const el = mount({ gap: '{"offset":[10,20]}' })
    el.setAttribute('open', '')
    await tick()
    const h = tourRoot(el).querySelector<HTMLElement>('.highlight')!
    expect(h.style.top).toBe('76px') // 100 - 4(padding) - 20(垂直)
    expect(h.style.left).toBe('86px') // 100 - 4 - 10(水平)
    expect(h.style.width).toBe('148px') // 120 + (4+10)*2
    expect(h.style.height).toBe('88px') // 40 + (4+20)*2
  })

  it('gap offset 数字：{"offset":6} 四周统一外扩', async () => {
    const el = mount({ gap: '{"offset":6}' })
    el.setAttribute('open', '')
    await tick()
    const h = tourRoot(el).querySelector<HTMLElement>('.highlight')!
    expect(h.style.top).toBe('90px') // 100 - 4 - 6
    expect(h.style.left).toBe('90px')
  })

  it('step 级 gap offset（property 通道对象）', async () => {
    const el = mount()
    el.steps = [{ target: document.getElementById('step1')!, title: 's1', gap: { offset: [5, 10] } }]
    el.setAttribute('open', '')
    await tick()
    const h = tourRoot(el).querySelector<HTMLElement>('.highlight')!
    expect(h.style.top).toBe('86px') // 100 - 4 - 10
    expect(h.style.left).toBe('91px') // 100 - 4 - 5
  })

  it('mask="false" 非模态：aria-modal 降级为 false（读屏不误判模态）', async () => {
    const el = mount({ mask: 'false' })
    el.setAttribute('open', '')
    await tick()
    expect(popup(el).getAttribute('aria-modal')).toBe('false')
  })

  it('mask 默认模态：aria-modal="true"', async () => {
    const el = mount()
    el.setAttribute('open', '')
    await tick()
    expect(popup(el).getAttribute('aria-modal')).toBe('true')
  })

  it('遮罩点击行为：mask-click-behavior=close → 点遮罩派发 oas-cancel 并关闭', async () => {
    const el = mount()
    el.setAttribute('open', '')
    let cancelled = 0
    el.addEventListener('oas-cancel', () => cancelled++)
    ;(maskSegs(el)[0] as HTMLElement).click()
    expect(cancelled).toBe(1)
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('遮罩点击行为：mask-click-behavior=next → 点遮罩推进步骤', async () => {
    const el = mount({ 'mask-click-behavior': 'next' })
    el.setAttribute('open', '')
    let detail: unknown
    el.addEventListener('oas-step', (e: Event) => (detail = (e as CustomEvent).detail))
    ;(maskSegs(el)[0] as HTMLElement).click()
    expect(detail).toMatchObject({ index: 1 })
    expect(el.getAttribute('current')).toBe('1')
  })

  it('遮罩点击行为：mask-click-behavior=none → 点遮罩无响应', async () => {
    const el = mount({ 'mask-click-behavior': 'none' })
    el.setAttribute('open', '')
    let cancelled = 0
    el.addEventListener('oas-cancel', () => cancelled++)
    ;(maskSegs(el)[0] as HTMLElement).click()
    expect(cancelled).toBe(0)
    expect(el.hasAttribute('open')).toBe(true)
  })

  it('高亮区可交互：target-area-clickable → 拦截层隐藏（点击穿透目标）', async () => {
    const el = mount({ 'target-area-clickable': 'true' })
    el.setAttribute('open', '')
    await tick()
    const inter = tourRoot(el).querySelector<HTMLElement>('.hl-interceptor')!
    expect(inter.style.display).toBe('none')
  })

  it('disabled-interaction：拦截层显示（禁止高亮区交互）', async () => {
    const el = mount({ 'disabled-interaction': 'true' })
    el.setAttribute('open', '')
    await tick()
    const inter = tourRoot(el).querySelector<HTMLElement>('.hl-interceptor')!
    expect(inter.style.display).not.toBe('none')
  })
})

describe('A 导航与按钮', () => {
  it('键盘 →/← 推进步骤并派发 oas-step，首步 ← 不越界', async () => {
    const el = mount()
    el.setAttribute('open', '')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }))
    expect(tourRoot(el).textContent).toContain('第一步')
    let detail: unknown
    el.addEventListener('oas-step', (e: Event) => (detail = (e as CustomEvent).detail))
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    expect(el.getAttribute('current')).toBe('1')
    expect(detail).toMatchObject({ index: 1 })
  })

  it('keyboard="false" 时方向键不响应', async () => {
    const el = mount({ keyboard: 'false' })
    el.setAttribute('open', '')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    expect(el.getAttribute('current')).toBeNull()
    expect(tourRoot(el).textContent).toContain('第一步')
  })

  it('close-on-press-escape="false" 时 Esc 不关闭', async () => {
    const el = mount({ 'close-on-press-escape': 'false' })
    el.setAttribute('open', '')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(el.hasAttribute('open')).toBe(true)
  })

  it('show-close 默认显示关闭按钮，点击派发 oas-close 并关闭', async () => {
    const el = mount()
    el.setAttribute('open', '')
    let closed = 0
    el.addEventListener('oas-close', () => closed++)
    tourRoot(el).querySelector<HTMLElement>('[part="close"]')!.click()
    expect(closed).toBe(1)
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('show-close="false" 隐藏关闭按钮', async () => {
    const el = mount({ 'show-close': 'false' })
    el.setAttribute('open', '')
    expect(tourRoot(el).querySelector<HTMLElement>('[part="close"]')!.style.display).toBe('none')
  })

  it('close-icon 自定义关闭按钮内容（HTML）', async () => {
    const el = mount({ 'close-icon': '<b>X</b>' })
    el.setAttribute('open', '')
    expect(tourRoot(el).querySelector<HTMLElement>('[part="close"]')!.innerHTML).toContain('<b>X</b>')
  })

  it('hide-prev / hide-skip / hide-next / hide-counter 控制显隐', async () => {
    const el = mount({
      'hide-prev': 'true',
      'hide-skip': 'true',
      'hide-next': 'true',
      'hide-counter': 'true',
    })
    el.setAttribute('open', '')
    await tick()
    const shadow = tourRoot(el)
    expect(shadow.querySelector<HTMLElement>('[part="prev"]')!.style.display).toBe('none')
    expect(shadow.querySelector<HTMLElement>('[part="skip"]')!.style.display).toBe('none')
    expect(shadow.querySelector<HTMLElement>('[part="next"]')!.style.display).toBe('none')
    expect(shadow.querySelector<HTMLElement>('[part="step-count"]')!.style.display).toBe('none')
  })

  it('按钮 props 透传：next-button-props JSON → 按钮属性生效', async () => {
    const el = mount({ 'next-button-props': '{"data-x":"1","disabled":""}' })
    el.setAttribute('open', '')
    const btn = tourRoot(el).querySelector<HTMLButtonElement>('[part="next"]')!
    expect(btn.getAttribute('data-x')).toBe('1')
  })

  it('finish-button-props：末步应用在 next（完成）按钮上，非末步不应用', async () => {
    const el = mount({ 'finish-button-props': '{"data-fin":"1"}' })
    el.setAttribute('open', '')
    const nextBtn = () => tourRoot(el).querySelector<HTMLButtonElement>('[part="next"]')!
    expect(nextBtn().getAttribute('data-fin'), '首步（非末步）不应用 finish props').toBeNull()
    nextBtn().click() // 进入末步
    expect(nextBtn().getAttribute('data-fin'), '末步（next 即完成按钮）应用 finish props').toBe('1')
  })

  it('finish-button-props：step 级 finishButtonProps 覆盖全局，next props 保留其余键', async () => {
    const steps = JSON.stringify([
      { selector: '#step1', title: '1', description: 'a' },
      { selector: '#step2', title: '2', description: 'b', finishButtonProps: { 'data-fin': 'step' } },
    ])
    const el = mount({ 'finish-button-props': '{"data-fin":"global","data-x":"g"}' }, steps)
    el.setAttribute('open', '')
    tourRoot(el).querySelector<HTMLButtonElement>('[part="next"]')!.click()
    const btn = tourRoot(el).querySelector<HTMLButtonElement>('[part="next"]')!
    expect(btn.getAttribute('data-fin'), 'step 级覆盖全局').toBe('step')
    expect(btn.getAttribute('data-x'), '全局其它键保留').toBe('g')
  })

  it('skip 按钮派发 oas-skip + oas-cancel + oas-destroy', async () => {
    const el = mount()
    el.setAttribute('open', '')
    let skipped = 0
    let cancelled = 0
    let destroyed = 0
    el.addEventListener('oas-skip', () => skipped++)
    el.addEventListener('oas-cancel', () => cancelled++)
    el.addEventListener('oas-destroy', () => destroyed++)
    tourRoot(el).querySelector<HTMLElement>('[part="skip"]')!.click()
    expect(skipped).toBe(1)
    expect(cancelled).toBe(1)
    expect(destroyed).toBe(1)
  })

  it('断开→重连后 Esc / 方向键仍生效（keydown 幂等重挂）', async () => {
    const el = mount()
    el.setAttribute('open', '')
    await tick()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    expect(el.getAttribute('current')).toBe('1')
    // 断开：cleanup 移除 document keydown
    el.remove()
    // 重连：update 路径幂等重挂 keydown
    document.body.appendChild(el)
    let cancelled = 0
    el.addEventListener('oas-cancel', () => cancelled++)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(cancelled).toBe(1)
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('slot="actions"：有内容时隐藏内置 prev/skip/next 按钮', () => {
    const el = mount()
    const custom = document.createElement('div')
    custom.setAttribute('slot', 'actions')
    const b = document.createElement('button')
    b.textContent = '自定义下一步'
    custom.appendChild(b)
    el.appendChild(custom)
    el.setAttribute('open', '')
    const shadow = tourRoot(el)
    expect(shadow.querySelector<HTMLElement>('[part="prev"]')!.style.display).toBe('none')
    expect(shadow.querySelector<HTMLElement>('[part="skip"]')!.style.display).toBe('none')
    expect(shadow.querySelector<HTMLElement>('[part="next"]')!.style.display).toBe('none')
    const slotEl = shadow.querySelector<HTMLSlotElement>('slot[name="actions"]')!
    expect(slotEl.assignedNodes().length).toBe(1)
  })
})

describe('B 步骤配置与内容', () => {
  it('step 级 placement 覆盖全局', async () => {
    const steps = JSON.stringify([
      { selector: '#step1', title: 's1', placement: 'right' },
      { selector: '#step2', title: 's2' },
    ])
    const el = mount({ placement: 'bottom' }, steps)
    el.setAttribute('open', '')
    await tick()
    const p = popup(el)
    p.getBoundingClientRect = () => rect(0, 0, 200, 80)
    forceUpdate(el)
    expect(p.getAttribute('data-placement')).toBe('right')
  })

  it('step 级 mask=false 覆盖全局 mask', async () => {
    const steps = JSON.stringify([{ selector: '#step1', title: 's1', mask: false }])
    const el = mount({}, steps)
    el.setAttribute('open', '')
    await tick()
    for (const s of maskSegs(el)) expect(s.style.display).toBe('none')
  })

  it('step 级 type=primary 覆盖全局', async () => {
    const steps = JSON.stringify([{ selector: '#step1', title: 's1', type: 'primary' }])
    const el = mount({}, steps)
    el.setAttribute('open', '')
    await tick()
    expect(popup(el).getAttribute('data-type')).toBe('primary')
  })

  it('cover 图片：step.cover → img 显示且 src 正确', async () => {
    const steps = JSON.stringify([{ selector: '#step1', title: 's1', cover: 'https://example.com/a.png' }])
    const el = mount({}, steps)
    el.setAttribute('open', '')
    const img = tourRoot(el).querySelector<HTMLImageElement>('.cover-img')!
    expect(img.hidden).toBe(false)
    expect(img.getAttribute('src')).toBe('https://example.com/a.png')
  })

  it('cover-img[hidden] CSS 兜底：作者级 .cover-img{display:block} 不覆盖 hidden 属性（无 cover 步骤不渲染空 img 占位）', async () => {
    // 隐藏态：步骤无 cover 时 hidden 属性在位（逻辑层既有行为）
    const el = mount({}, JSON.stringify([{ selector: '#step1', title: 's1' }]))
    el.setAttribute('open', '')
    const img = tourRoot(el).querySelector('.cover-img')!
    expect(img.hasAttribute('hidden'), '无 cover 步骤时 cover-img 应带 hidden 属性').toBe(true)
    // CSS 层兜底：display:block 压过模板静态 hidden，必须显式补回（与 card .cover-img[hidden] 同款兜底）
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css, '作者层 display:block 压过 UA hidden，必须有 .cover-img[hidden] 兜底').toMatch(
      /\.cover-img\[hidden\]\s*\{[^}]*display:\s*none/,
    )
    // 非 hidden 态：步骤有 cover 时 hidden 摘除，基础 display 语义保持 block
    const el2 = mount({}, JSON.stringify([{ selector: '#step1', title: 's1', cover: 'https://example.com/a.png' }]))
    el2.setAttribute('open', '')
    expect(tourRoot(el2).querySelector('.cover-img')!.hasAttribute('hidden')).toBe(false)
    expect(css).toMatch(/\.cover-img\s*\{[^}]*display:\s*block/)
  })

  it('actions 插槽包裹容器样式：::slotted([slot=actions]) 补 inline-flex + space-2 gap', () => {
    const el = mount()
    const css = readShadowStyleText(el.shadowRoot!)
    const clean = css.replace(/\/\*[\s\S]*?\*\//g, '')
    const rule = /\.actions\s+::slotted\(\[slot='actions'\]\)\s*\{[^}]*\}/.exec(clean)?.[0] ?? ''
    expect(rule).toMatch(/display:\s*inline-flex/)
    expect(rule).toMatch(/align-items:\s*center/)
    expect(rule).toMatch(/gap:\s*var\(--oas-space-2\)/)
  })

  it('target 元素形态：steps property 传 HTMLElement', async () => {
    const el = mount()
    el.steps = [{ target: document.getElementById('step2')!, title: '元素目标' }]
    el.setAttribute('open', '')
    expect(tourRoot(el).textContent).toContain('元素目标')
  })

  it('target 函数形态：steps property 传 () => HTMLElement', async () => {
    const el = mount()
    el.steps = [{ target: () => document.getElementById('step2'), title: '函数目标' }]
    el.setAttribute('open', '')
    expect(tourRoot(el).textContent).toContain('函数目标')
  })

  it('waitForElement：目标缺失时等待出现后再高亮', async () => {
    vi.useFakeTimers()
    try {
      const steps = JSON.stringify([{ selector: '#late', title: '延迟目标', waitForElement: 200 }])
      const el = mount({}, steps)
      el.setAttribute('open', '')
      const h = tourRoot(el).querySelector<HTMLElement>('.highlight')!
      expect(h.style.display).toBe('none')
      const late = document.createElement('div')
      late.id = 'late'
      document.body.appendChild(late)
      Object.defineProperty(late, 'getBoundingClientRect', { value: () => rect(50, 50, 60, 30) })
      vi.advanceTimersByTime(250)
      await Promise.resolve()
      expect(h.style.display).not.toBe('none')
      late.remove()
    } finally {
      vi.useRealTimers()
    }
  })

  it('skipMissingElement：等待超时后跳过该步骤', async () => {
    vi.useFakeTimers()
    try {
      const steps = JSON.stringify([
        { selector: '#ghost', title: '缺失目标', waitForElement: 100, skipMissingElement: true },
        { selector: '#step2', title: '第二步' },
      ])
      const el = mount({}, steps)
      el.setAttribute('open', '')
      vi.advanceTimersByTime(150)
      await Promise.resolve()
      expect(el.getAttribute('current')).toBe('1')
      expect(tourRoot(el).textContent).toContain('第二步')
    } finally {
      vi.useRealTimers()
    }
  })

  it('mode=dialog：无目标弹层居中（style top/left 50% 语义）', async () => {
    const steps = JSON.stringify([{ title: '对话框步骤', description: '居中' }])
    const el = mount({}, steps)
    el.setAttribute('open', '')
    await tick()
    const p = popup(el)
    expect(p.style.top).toBe('50%')
    expect(p.style.left).toBe('50%')
  })

  it('step 级 mode=dialog 覆盖全局 popup', async () => {
    const steps = JSON.stringify([{ selector: '#step1', title: 's1', mode: 'dialog' }])
    const el = mount({}, steps)
    el.setAttribute('open', '')
    await tick()
    expect(popup(el).style.top).toBe('50%')
  })

  it('progress-text 模板：{{current}}/{{total}} 替换', async () => {
    const el = mount({ 'progress-text': '{{current}}/{{total}} 步' })
    el.setAttribute('open', '')
    expect(tourRoot(el).querySelector<HTMLElement>('[part="step-count"]')!.textContent).toContain('1/2')
  })

  it('show-progress：进度条宽度随步骤推进（内联宽度百分比）', async () => {
    const el = mount({ 'show-progress': 'true' })
    el.setAttribute('open', '')
    const bar = tourRoot(el).querySelector<HTMLElement>('[part="progress"]')!
    expect(bar.style.width).toBe('50%')
    el.setAttribute('current', '1')
    expect(bar.style.width).toBe('100%')
  })

  it('advance-on-click：点击拦截层推进下一步', async () => {
    const el = mount({ 'advance-on-click': 'true' })
    el.setAttribute('open', '')
    await tick()
    const inter = tourRoot(el).querySelector<HTMLElement>('.hl-interceptor')!
    inter.click()
    expect(el.getAttribute('current')).toBe('1')
  })

  it('advance-on-click：步骤间 target 不同 → 旧 target 无残留 click 监听', async () => {
    const el = mount({ 'advance-on-click': 'true', 'target-area-clickable': 'true' })
    el.setAttribute('open', '')
    await tick()
    const t1 = document.getElementById('step1')!
    const t2 = document.getElementById('step2')!
    let finished = 0
    el.addEventListener('oas-finish', () => finished++)
    // 点击 step1 目标 → 推进到第 2 步（目标切换为 step2）
    t1.click()
    expect(el.getAttribute('current')).toBe('1')
    // 旧目标 step1 上的监听必须已移除：再点它不应推进/关闭
    t1.click()
    expect(el.getAttribute('current')).toBe('1')
    expect(el.hasAttribute('open')).toBe(true)
    expect(finished).toBe(0)
    // 新目标 step2 监听仍在：点它完成引导
    t2.click()
    expect(finished).toBe(1)
    expect(el.hasAttribute('open')).toBe(false)
  })
})

describe('B 指示器与生命周期', () => {
  it('show-bullets：圆点渲染，点击圆点跳步并派发 oas-step', async () => {
    const el = mount({ 'show-bullets': 'true' })
    el.setAttribute('open', '')
    const bullets = tourRoot(el).querySelectorAll<HTMLButtonElement>('[part="bullet"]')
    expect(bullets.length).toBe(2)
    let detail: unknown
    el.addEventListener('oas-step', (e: Event) => (detail = (e as CustomEvent).detail))
    ;(bullets[1] as HTMLButtonElement).click()
    expect(detail).toMatchObject({ index: 1 })
    expect(el.getAttribute('current')).toBe('1')
  })

  it('indicators=number：步骤序号显示', async () => {
    const el = mount({ indicators: 'number' })
    el.setAttribute('open', '')
    expect(tourRoot(el).querySelector<HTMLElement>('[part="step-count"]')!.textContent).toContain('1')
  })

  it('slot="indicators"：有内容时隐藏内置圆点/数字指示器', () => {
    const el = mount({ 'show-bullets': 'true' })
    const custom = document.createElement('span')
    custom.setAttribute('slot', 'indicators')
    custom.textContent = '2 / 2'
    el.appendChild(custom)
    el.setAttribute('open', '')
    const shadow = tourRoot(el)
    expect(shadow.querySelector<HTMLElement>('[part="step-count"]')!.style.display).toBe('none')
    expect(shadow.querySelector<HTMLElement>('[part="bullets"]')!.style.display).toBe('none')
    const slotEl = shadow.querySelector<HTMLSlotElement>('slot[name="indicators"]')!
    expect(slotEl.assignedNodes().length).toBe(1)
  })

  it('slot="indicators" 无内容：内置指示器照常显示', () => {
    const el = mount({ 'show-bullets': 'true' })
    el.setAttribute('open', '')
    const bullets = tourRoot(el).querySelector<HTMLElement>('[part="bullets"]')!
    expect(bullets.style.display).not.toBe('none')
  })

  it('生命周期：oas-highlight-start / oas-highlight-end / oas-destroy', async () => {
    const el = mount()
    const fired: string[] = []
    el.addEventListener('oas-highlight-start', () => fired.push('start'))
    el.addEventListener('oas-highlight-end', () => fired.push('end'))
    el.addEventListener('oas-destroy', () => fired.push('destroy'))
    el.setAttribute('open', '')
    await tick()
    expect(fired).toContain('start')
    expect(fired).toContain('end')
    tourRoot(el).querySelector<HTMLElement>('[part="close"]')!.click()
    expect(fired).toContain('destroy')
  })

  it('lock-scroll：引导期间锁 body 滚动，关闭恢复', async () => {
    const el = mount({ 'lock-scroll': 'true' })
    el.setAttribute('open', '')
    expect(document.body.style.overflow).toBe('hidden')
    el.removeAttribute('open')
    expect(document.body.style.overflow).not.toBe('hidden')
  })

  it('lock-scroll：关闭恢复宿主 inline overflow 原值（不得置空抹掉宿主样式）', () => {
    document.body.style.overflow = 'scroll'
    const el = mount({ 'lock-scroll': 'true' })
    el.setAttribute('open', '')
    expect(document.body.style.overflow).toBe('hidden')
    el.removeAttribute('open')
    expect(document.body.style.overflow, '恢复宿主原值 scroll').toBe('scroll')
    document.body.removeAttribute('style')
  })

  it('open 受控移除（外部 removeAttribute）也派发 oas-destroy', async () => {
    const el = mount()
    el.setAttribute('open', '')
    let destroyed = 0
    el.addEventListener('oas-destroy', () => destroyed++)
    el.removeAttribute('open')
    expect(destroyed).toBe(1)
  })
})

describe('hints / 记忆 / 多页 / 打字机 / 挂载', () => {
  it('hints 信标渲染并定位到目标中心', async () => {
    const hints = JSON.stringify([{ id: 'h1', selector: '#step1', title: '提示一', description: '这里有个功能' }])
    const el = mount({ hints })
    await tick()
    const beacons = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('.beacon')
    expect(beacons.length).toBe(1)
    expect(beacons[0]!.style.left).toBe('160px') // 100 + 60 中心
    expect(beacons[0]!.style.top).toBe('120px') // 100 + 20 中心
  })

  it('点击信标弹气泡，点「知道了」关闭', async () => {
    const hints = JSON.stringify([{ id: 'h1', selector: '#step1', title: '提示一', description: '这里有个功能' }])
    const el = mount({ hints })
    await tick()
    el.shadowRoot!.querySelector<HTMLButtonElement>('.beacon')!.click()
    const bubble = el.shadowRoot!.querySelector<HTMLElement>('.hint-popup')!
    expect(bubble.hidden).toBe(false)
    expect(bubble.textContent).toContain('这里有个功能')
    bubble.querySelector<HTMLElement>('[part="hint-dismiss"]')!.click()
    expect(bubble.hidden).toBe(true)
  })

  it('hint dismissable：点知道了后 localStorage 记忆，信标消失', async () => {
    const hints = JSON.stringify([{ id: 'h1', selector: '#step1', title: '提示一', dismissable: true }])
    const el = mount({ hints })
    await tick()
    el.shadowRoot!.querySelector<HTMLButtonElement>('.beacon')!.click()
    el.shadowRoot!.querySelector<HTMLElement>('[part="hint-dismiss"]')!.click()
    expect(localStorage.getItem('oas-tour-hint-h1')).toBe('1')
    forceUpdate(el)
    expect(el.shadowRoot!.querySelectorAll<HTMLButtonElement>('.beacon').length).toBe(0)
  })

  it('dont-show-again：勾选关闭后 localStorage 记忆，再次 open 被拦截并派发 oas-dismiss', async () => {
    const el = mount({ 'dont-show-again': 'true', 'storage-key': 'oas-tour-test' })
    el.setAttribute('open', '')
    const cb = tourRoot(el).querySelector<HTMLInputElement>('input[type="checkbox"]')!
    cb.checked = true
    cb.dispatchEvent(new Event('change'))
    let dismissed = 0
    el.addEventListener('oas-dismiss', () => dismissed++)
    tourRoot(el).querySelector<HTMLElement>('[part="close"]')!.click()
    expect(localStorage.getItem('oas-tour-test')).toBe('1')
    el.setAttribute('open', '')
    expect(el.hasAttribute('open')).toBe(false)
    expect(dismissed).toBe(1)
  })

  it('persist：引导状态写入 localStorage，重新连接恢复 open/current', async () => {
    const el = mount({ persist: 'true', 'storage-key': 'oas-tour-state-test' })
    el.setAttribute('open', '')
    el.setAttribute('current', '1')
    el.remove()
    const el2 = mount({ persist: 'true', 'storage-key': 'oas-tour-state-test' })
    el2.setAttribute('persist', 'true')
    await tick()
    expect(el2.hasAttribute('open')).toBe(true)
    expect(el2.getAttribute('current')).toBe('1')
  })

  it('typewriter：描述逐字显示，最终完整', async () => {
    vi.useFakeTimers()
    try {
      const el = mount({ typewriter: 'true', 'typewriter-speed': '10' })
      el.setAttribute('open', '')
      const desc = tourRoot(el).querySelector<HTMLElement>('[part="desc"]')!
      expect(desc.textContent!.length).toBeLessThan('这里是第一步'.length)
      vi.advanceTimersByTime(500)
      await Promise.resolve()
      expect(desc.textContent).toBe('这里是第一步')
    } finally {
      vi.useRealTimers()
    }
  })

  it('append-to="body"：overlay 移入 body（portal 容器），组件 shadow 内不再持有', async () => {
    const el = mount({ 'append-to': 'body' })
    el.setAttribute('open', '')
    await tick()
    const portalHost = document.querySelector<HTMLElement>('[data-oas-tour-portal]')!
    expect(document.body.contains(portalHost)).toBe(true)
    const overlay = portalHost.shadowRoot!.querySelector<HTMLElement>('.overlay')!
    expect(overlay.getRootNode()).not.toBe(el.shadowRoot)
    expect(el.shadowRoot!.querySelector('.overlay')).toBeNull()
  })

  it('append-to + slot="cover"：cover 内容桥接到 portal host light DOM，关闭移回宿主', async () => {
    const el = mount({ 'append-to': 'body' })
    const cover = document.createElement('div')
    cover.setAttribute('slot', 'cover')
    cover.textContent = '封面富内容'
    el.appendChild(cover)
    el.setAttribute('open', '')
    await tick()
    const portalHost = document.querySelector<HTMLElement>('[data-oas-tour-portal]')!
    // 宿主 light DOM 不再持有 cover 节点（已桥接到 portal host）
    expect(el.querySelector('[slot="cover"]')).toBeNull()
    const bridged = portalHost.querySelector<HTMLElement>('[slot="cover"]')
    expect(bridged!.textContent).toBe('封面富内容')
    // popup 内 <slot name="cover"> 能跨 host 分配到桥接节点（不断供）
    const slotEl = portalHost.shadowRoot!.querySelector<HTMLSlotElement>('.popup slot[name="cover"]')!
    expect(slotEl.assignedNodes().some((n) => n.textContent === '封面富内容')).toBe(true)
    // 关闭：portal 拆除，节点移回宿主，无孤儿
    el.removeAttribute('open')
    expect(document.querySelector('[data-oas-tour-portal]')).toBeNull()
    expect(el.querySelector('[slot="cover"]')?.textContent).toBe('封面富内容')
  })

  it('z-index 属性 → overlay 内联 zIndex', async () => {
    const el = mount({ 'z-index': '9999' })
    el.setAttribute('open', '')
    const overlay = tourRoot(el).querySelector<HTMLElement>('.overlay')!
    expect(overlay.style.zIndex).toBe('9999')
  })

  it('append-to：宿主局部变量与 RTL 转发、data-open 镜像、overlay 容器穿透语义、打开态入账、关闭无孤儿', async () => {
    const el = mount({ 'append-to': 'body' })
    el.style.setProperty('--oas-tour-popup-bg', '#123456')
    el.setAttribute('dir', 'rtl')
    el.style.direction = 'rtl' // happy-dom computed 不解析 dir 属性，inline 保证可解析
    el.setAttribute('open', '')
    await tick()
    const host = document.querySelector<HTMLElement>('[data-oas-tour-portal]')!
    expect(host.style.getPropertyValue('--oas-tour-popup-bg')).toBe('#123456')
    expect(host.style.direction).toBe('rtl')
    // portal shadow 内 :host 是宿主 div：open 态镜像为 data-open 驱动显示规则
    expect(host.hasAttribute('data-open')).toBe(true)
    // overlay 容器保持 pointer-events:none（遮罩段/弹层各自恢复交互，容器 auto 会吞掉高亮孔洞的穿透点击）
    const overlayEl = host.shadowRoot!.querySelector<HTMLElement>('.overlay')!
    expect(overlayEl.style.pointerEvents).toBe('none')
    // 打开态入账：portal 宿主进入显式层级账本（happy-dom 不解析 calc，桩定档位）
    const real = window.getComputedStyle.bind(window)
    vi.stubGlobal('getComputedStyle', (n: Element) =>
      n === host ? { getPropertyValue: () => '', zIndex: '1050' } : real(n),
    )
    expect(getRegisteredOverlayMaxZ()).toBe(1050)
    // 关闭：单宿主承载的 overlay/hints/hint-popup 全部还原、宿主移除、账本无孤儿
    el.removeAttribute('open')
    await tick()
    expect(document.querySelector('[data-oas-tour-portal]')).toBeNull()
    const restoredOverlay = tourRoot(el).querySelector<HTMLElement>('.overlay')
    const restoredHints = tourRoot(el).querySelector<HTMLElement>('.hints')
    const restoredHintPopup = tourRoot(el).querySelector<HTMLElement>('.hint-popup')
    expect(restoredOverlay, 'overlay 已还原回组件 shadow').toBeInstanceOf(HTMLElement)
    expect(restoredHints, 'hints 已还原回组件 shadow').toBeInstanceOf(HTMLElement)
    expect(restoredHintPopup, 'hint-popup 已还原回组件 shadow').toBeInstanceOf(HTMLElement)
    // 还原精度：overlay 的 inline pointer-events 随会话销毁移除（CSS none 语义接管），
    // hints/hint-popup 恢复关闭态默认（气泡隐藏）
    expect(restoredOverlay!.style.pointerEvents).toBe('')
    expect(restoredHints!.className).toBe('hints')
    expect(restoredHintPopup!.hidden).toBe(true)
    expect(getRegisteredOverlayMaxZ()).toBeNaN()
    vi.unstubAllGlobals()
  })

  it('开态 portal 复用分支刷新：动态改 hints 镜像 / 追加 actions 插槽即时生效', async () => {
    const el = mount({ 'append-to': 'body' })
    el.setAttribute('open', '')
    await tick()
    const host = document.querySelector<HTMLElement>('[data-oas-tour-portal]')!
    expect(host.hasAttribute('hints'), '前置：未设 hints 属性不镜像').toBe(false)
    // 动态设 hints 属性：镜像随复用分支刷新（portal shadow 的 :host([hints]) 显示规则前提）
    el.setAttribute('hints', '[]')
    forceUpdate(el)
    await tick()
    expect(host.hasAttribute('hints'), 'hints 属性镜像随复用分支刷新').toBe(true)
    // 移除属性：镜像同步移除
    el.removeAttribute('hints')
    forceUpdate(el)
    await tick()
    expect(host.hasAttribute('hints')).toBe(false)
    // 追加 actions 插槽节点：无需手动 update，经 light DOM 观察器自动桥接进宿主（跨 host 分配不断供）
    const actions = document.createElement('button')
    actions.setAttribute('slot', 'actions')
    actions.textContent = '自定义动作'
    el.appendChild(actions)
    await tick()
    expect(host.querySelector('[slot="actions"]'), 'actions 插槽桥接进宿主 light DOM').toBe(actions)
    // 关闭还原无孤儿
    el.removeAttribute('open')
    await tick()
    expect(document.querySelector('[data-oas-tour-portal]')).toBeNull()
    expect(el.querySelector('[slot="actions"]')).toBe(actions)
  })

  it('断连兜底：append-to 打开 → 断开 → 重连 → 再断开，portal 宿主清零且账本回落', async () => {
    const el = mount({ 'append-to': 'body' })
    el.setAttribute('open', '')
    await tick()
    expect(document.querySelectorAll('[data-oas-tour-portal]').length, '前置：宿主已挂载').toBe(1)
    // 桩须在 stubGlobal 之前绑定真实实现（stubGlobal 后 window.getComputedStyle 即桩自身，会无限递归）
    const real = window.getComputedStyle.bind(window)
    vi.stubGlobal('getComputedStyle', (n: Element) =>
      n === document.querySelector('[data-oas-tour-portal]') ? { getPropertyValue: () => '', zIndex: '1050' } : real(n),
    )
    expect(getRegisteredOverlayMaxZ()).toBe(1050)

    el.remove()
    await tick()
    expect(document.querySelectorAll('[data-oas-tour-portal]').length, '断连即拆、无孤儿宿主').toBe(0)

    // 重连：组件仍 open + append-to，portal 合理重建（重新挂载）；再次断开必须清零
    document.body.appendChild(el)
    await tick()

    el.remove()
    await tick()
    expect(document.querySelectorAll('[data-oas-tour-portal]').length, '再断开仍清零').toBe(0)
    expect(getRegisteredOverlayMaxZ()).toBeNaN()
    vi.unstubAllGlobals()
  })
})

describe('既有行为回归', () => {
  it('open 时显示引导气泡与遮罩', async () => {
    const el = mount()
    el.setAttribute('open', '')
    await Promise.resolve()
    expect(tourRoot(el).querySelectorAll('[part="mask-top"]').length).toBe(1)
    expect(tourRoot(el).textContent).toContain('第一步')
  })

  it('下一步切换步骤并派发 oas-step', async () => {
    const el = mount()
    el.setAttribute('open', '')
    let detail: unknown
    el.addEventListener('oas-step', (e: Event) => (detail = (e as CustomEvent).detail))
    ;(tourRoot(el).querySelector('[part="next"]') as HTMLElement).click()
    expect(detail).toMatchObject({ index: 1 })
    expect(tourRoot(el).textContent).toContain('第二步')
  })

  it('最后一步完成派发 oas-finish 并关闭', async () => {
    const el = mount()
    el.setAttribute('open', '')
    el.setAttribute('current', '1')
    let finished = 0
    el.addEventListener('oas-finish', () => finished++)
    ;(tourRoot(el).querySelector('[part="next"]') as HTMLElement).click()
    expect(finished).toBe(1)
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('Esc 派发 oas-cancel', async () => {
    const el = mount()
    el.setAttribute('open', '')
    let cancelled = 0
    el.addEventListener('oas-cancel', () => cancelled++)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(cancelled).toBe(1)
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('target 缺失时弹层居中（非 dialog 隐式 fallback）', async () => {
    const steps = JSON.stringify([{ selector: '#nope', title: '找不到目标' }])
    const el = mount({}, steps)
    el.setAttribute('open', '')
    await tick()
    expect(popup(el).style.top).toBe('50%')
  })
})

// ===== SSR 快照结构：新增部件必须在模板中保持（水合 probe 依赖） =====
describe('SSR 模板结构', () => {
  it('模板包含遮罩/高亮/弹层/箭头/进度/关闭/圆点容器与命名插槽', () => {
    const el = new OASTour()
    el.setAttribute('steps', STEPS)
    document.body.appendChild(el)
    const shadow = el.shadowRoot!
    expect(shadow.querySelectorAll('.overlay').length).toBe(1)
    expect(shadow.querySelectorAll('.highlight').length).toBe(1)
    expect(shadow.querySelectorAll('.popup').length).toBe(1)
    expect(shadow.querySelectorAll('[data-popper-arrow]').length).toBe(1)
    expect(shadow.querySelectorAll('.progress').length).toBe(1)
    expect(shadow.querySelectorAll('.close').length).toBe(1)
    expect(shadow.querySelectorAll('.hints').length).toBe(1)
    expect(shadow.querySelectorAll('.hint-popup').length).toBe(1)
    expect(shadow.querySelectorAll('slot[name="cover"]').length).toBe(1)
    expect(shadow.querySelectorAll('slot[name="indicators"]').length).toBe(1)
    expect(shadow.querySelectorAll('slot[name="actions"]').length).toBe(1)
  })
})

// ===== 移动端适配（触摸目标抬升 + 定位走 visualViewport） =====

describe('OASTour 移动端适配', () => {
  afterEach(() => {
    document.body.innerHTML = ''
    vi.unstubAllGlobals()
  })

  it('触摸目标：coarse pointer 媒体查询进样式表，关闭钮与步骤钮最小高度走 --oas-touch-target-min（默认 44px）', () => {
    const el = mount()
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toContain('@media (pointer: coarse)')
    expect(css).toContain('var(--oas-touch-target-min, 44px)')
    const coarse = css.split('@media (pointer: coarse)')[1]!
    expect(coarse).toContain('.close')
    expect(coarse).toContain('.btn')
    expect(coarse).toContain('min-height')
  })

  it('定位边界走 visualViewport：软键盘/工具栏压缩后的可见区域参与遮罩与弹层避让', async () => {
    const el = mount()
    el.setAttribute('open', '')
    await Promise.resolve()
    // 布局视口 800×600 不变，visualViewport 压缩到 400×300（模拟软键盘顶起）：
    // 目标 bottom 280+40=320 超出 300 → 判定需要滚动；遮罩底段按 300 计算应为 0
    // （若误用 innerHeight=600，底段会得到 600-320-pad ≈ 270 的非零值）
    setTargetRect('step1', rect(100, 280, 120, 40))
    vi.stubGlobal('visualViewport', { width: 400, height: 300, offsetLeft: 0, offsetTop: 0, scale: 1 })
    forceUpdate(el)
    await tick()
    const bottomSeg = tourRoot(el).querySelector<HTMLElement>('[data-mask-seg="bottom"]')!
    expect(parseFloat(bottomSeg.style.height)).toBe(0)
  })
})

// ===== 属性-方法撞名回归（observedAttributes 的 camelCase 与原型方法同名） =====
//
// 机制：宿主框架按 camelCase 做 property 桥接或用户 JS 写 `el.xxx = ...` 会在实例上
// 建自有属性遮蔽原型同名方法，组件内部 `this.xxx()` 随后抛 TypeError。
// 私有方法已改名（storageKey → storageKeyValue）。
describe('OASTour 属性-方法撞名回归', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    try {
      localStorage.clear()
    } catch {
      /* 忽略不可用环境 */
    }
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('property 写入 storageKey 后打开前置校验不抛错', () => {
    const el = mount({ 'dont-show-again': 'true', 'storage-key': 'oas-tour-collision' })
    ;(el as unknown as Record<string, unknown>).storageKey = 'x'
    expect(() => el.setAttribute('open', '')).not.toThrow()
    expect(el.hasAttribute('open')).toBe(true)
  })
})

// ===== 二次断连：全局监听幂等移除 =====
//
// 基类 onCleanup 首次 disconnect 执行后清空；重连后的 update() 会重新挂 document keydown
// 与 window scroll/resize/scrollend 跟随，二次 disconnect 必须再摘一次。
describe('OASTour 二次断连全局监听清理', () => {
  it('重连后再断开：document keydown 与 window scroll/resize/scrollend 监听被移除', async () => {
    const el = mount()
    el.setAttribute('open', '')
    await tick()
    el.remove()
    document.body.appendChild(el) // 重连：update 重新挂载 keydown/跟随监听
    await tick()
    const docRemove = vi.spyOn(document, 'removeEventListener')
    const winRemove = vi.spyOn(window, 'removeEventListener')
    el.remove()
    expect(docRemove).toHaveBeenCalledWith('keydown', expect.any(Function))
    expect(winRemove).toHaveBeenCalledWith('scroll', expect.any(Function), expect.objectContaining({ capture: true }))
    expect(winRemove).toHaveBeenCalledWith('resize', expect.any(Function))
    expect(winRemove).toHaveBeenCalledWith('scrollend', expect.any(Function))
    expect((el as unknown as { keydownBound: boolean }).keydownBound).toBe(false)
  })

  it('二次断开后 ArrowRight 不再推进步骤（监听确实摘除）', async () => {
    const el = mount()
    el.setAttribute('open', '')
    await tick()
    el.remove()
    document.body.appendChild(el)
    await tick()
    // 重连后监听应已恢复：方向键正常推进/后退
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    expect(el.getAttribute('current'), '重连后方向键恢复').toBe('1')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }))
    expect(el.getAttribute('current')).toBe('0')
    // 二次断开后派发方向键不得再改动已脱离实例
    el.remove()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    expect(el.getAttribute('current'), '残留监听会继续推进步骤').toBe('0')
  })
})

// ===== 断连微任务不复活全局副作用 =====
//
// 根因：打开态带命名插槽时直接 remove()，disconnectedCallback 里 destroyPortal 还原插槽
// 节点 → 浏览器派发 slotchange → update() 在断连态执行。此前挂载分支（bindKeydown /
// applyScrollLock / syncEscapeLayer / syncFollow）无连接态守卫，会在断连态重新挂
// document keydown、共享滚动锁、Esc 层与 window 跟随监听——表现为：body 永久锁死、
// 幽灵 Esc 层抢在可见浮层之前消费按键、方向键继续推进已脱离实例。
//
// 测试手法：happy-dom 不保证自动派发 slotchange，手动对 shadow 内 slot 派发该事件
// 等价复现生产时序（与 popover / sidebar 同套路）。
describe('OASTour 断连微任务不复活全局副作用', () => {
  beforeEach(() => {
    document.body.removeAttribute('style')
  })

  /** 构造打开态 + 命名插槽 + append-to 的 tour，并模拟断连后的 slotchange → update() */
  function openWithSlotThenRemove(steps: string): OASTour {
    const el = mount({ 'append-to': 'body' }, steps)
    const actions = document.createElement('button')
    actions.setAttribute('slot', 'actions')
    actions.textContent = '操作'
    el.appendChild(actions)
    el.setAttribute('open', '')
    return el
  }

  function fireSlotchange(el: OASTour): void {
    for (const s of tourRoot(el).querySelectorAll<HTMLSlotElement>('slot')) {
      s.dispatchEvent(new Event('slotchange'))
    }
  }

  it('打开态（append-to + lock-scroll + slot="actions"）直接 remove()：滚动锁 / Esc 层 / document keydown 不复活', async () => {
    const el = openWithSlotThenRemove(JSON.stringify([{ title: 't', mode: 'dialog' }]))
    el.setAttribute('lock-scroll', 'true')
    forceUpdate(el)
    await tick()
    expect(document.body.style.overflow, '前置：打开态滚动锁生效').toBe('hidden')
    expect(hasActiveEscapeLayer(), '前置：打开态 Esc 层在栈').toBe(true)

    el.remove()
    await tick()
    fireSlotchange(el)
    await tick()

    expect(document.body.style.overflow, '断连态 update 不得复活滚动锁').toBe('')
    expect(hasActiveEscapeLayer(), '断连态 update 不得复活幽灵 Esc 层').toBe(false)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    expect(el.getAttribute('current'), '幽灵 keydown 会推进已脱离实例').toBeNull()
    expect(document.querySelectorAll('[data-oas-tour-portal]').length, '不得残留 portal 宿主').toBe(0)
  })

  it('断连后 Esc 消费权交还下层浮层：已断连 tour 不收到 oas-cancel、open 不被摘除，重连后 Esc 恢复关闭自身', async () => {
    let lowerClosed = 0
    const releaseLower = pushEscapeLayer({
      name: 'lower-overlay',
      handle: () => {
        lowerClosed++
        return true
      },
    })
    try {
      const el = openWithSlotThenRemove(JSON.stringify([{ title: 't', mode: 'dialog' }]))
      await tick()
      let cancelled = 0
      el.addEventListener('oas-cancel', () => cancelled++)

      el.remove()
      await tick()
      fireSlotchange(el)
      await tick()

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
      expect(lowerClosed, 'Esc 应交给下层浮层（幽灵层不得抢消费）').toBe(1)
      expect(cancelled, '已断连 tour 不得收到 oas-cancel').toBe(0)
      expect(el.hasAttribute('open'), '已断连 tour 的 open 不得被幽灵层摘除').toBe(true)

      // 重连：update()（连接态）幂等补挂 Esc 层，Esc 恢复关闭 tour 自身
      document.body.appendChild(el)
      await tick()
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
      expect(cancelled, '重连后 Esc 恢复关闭 tour').toBe(1)
      expect(el.hasAttribute('open')).toBe(false)
      expect(lowerClosed, '重连后 tour 层在最上，Esc 只关闭 tour').toBe(1)
    } finally {
      releaseLower()
    }
  })
})

// ===== inert-background：dialog 模态步骤背景 inert 屏蔽（浮层宿主表面适配 ②） =====

describe('OASTour inert-background', () => {
  let bg: HTMLElement

  beforeEach(() => {
    bg = document.createElement('div')
    bg.id = 'inert-bg'
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  const inertModes: Array<{ name: string; attrs: Record<string, string> }> = [
    { name: '默认 portal', attrs: {} },
    { name: 'inline (portal="off")', attrs: { portal: 'off' } },
  ]
  for (const mode of inertModes) {
    it(`${mode.name} dialog 步骤打开屏蔽背景：切到 popup 步骤释放、切回重施加、关闭还原`, () => {
      const el = mount(
        mode.attrs,
        JSON.stringify([
          { title: '对话框步骤', mode: 'dialog' },
          { selector: '#step1', title: '气泡步骤' },
        ]),
      )
      document.body.appendChild(bg)
      el.setAttribute('open', '')
      expect(bg.hasAttribute('inert'), 'dialog 步骤（模态语义）屏蔽背景').toBe(true)
      if (mode.attrs.portal === 'off') {
        expect(el.hasAttribute('inert'), '原位 tour 自身不屏蔽').toBe(false)
      } else {
        const host = hostOfTour(el)!
        expect(host, '默认 portal 宿主已挂载').toBeInstanceOf(HTMLElement)
        expect(host.hasAttribute('inert'), 'portal 宿主豁免不屏蔽').toBe(false)
        expect(host.closest('[inert]'), 'portal 宿主祖先链无 inert').toBeNull()
      }
      el.setAttribute('current', '1')
      expect(bg.hasAttribute('inert'), '切到 popup 气泡步骤释放（不屏蔽全页）').toBe(false)
      el.setAttribute('current', '0')
      expect(bg.hasAttribute('inert'), '切回 dialog 步骤重施加').toBe(true)
      el.removeAttribute('open')
      expect(bg.hasAttribute('inert'), '关闭还原背景').toBe(false)
    })
  }

  it('popup 步骤打开不屏蔽背景（信标/气泡步骤不屏蔽全页）', () => {
    const el = mount({}, JSON.stringify([{ selector: '#step1', title: '气泡步骤' }]))
    document.body.appendChild(bg)
    el.setAttribute('open', '')
    expect(bg.hasAttribute('inert'), '非 dialog 步骤不屏蔽').toBe(false)
    el.removeAttribute('open')
  })

  it('inert-background="off" 不屏蔽；开态动态切 off 即时还原、切回 on 重施加', () => {
    const el = mount({ 'inert-background': 'off' }, JSON.stringify([{ title: '对话框步骤', mode: 'dialog' }]))
    document.body.appendChild(bg)
    el.setAttribute('open', '')
    expect(bg.hasAttribute('inert'), 'off 回退不屏蔽').toBe(false)
    el.removeAttribute('inert-background')
    expect(bg.hasAttribute('inert'), '切回缺省 on 重施加').toBe(true)
    el.setAttribute('inert-background', 'off')
    expect(bg.hasAttribute('inert'), '开态动态切 off 即时还原').toBe(false)
    el.removeAttribute('open')
  })

  it('dialog 打开态直接 remove()：断连微任务后背景无残留 inert', async () => {
    const el = mount({}, JSON.stringify([{ title: '对话框步骤', mode: 'dialog' }]))
    document.body.appendChild(bg)
    el.setAttribute('open', '')
    expect(bg.hasAttribute('inert')).toBe(true)
    el.remove()
    await Promise.resolve()
    await Promise.resolve()
    expect(bg.hasAttribute('inert'), '断连微任务无残留').toBe(false)
  })

  it('popup 聚焦背景 input 后切 dialog：焦点移入弹层而非 body/背景；切回 popup 不抢焦；关闭归还来源', () => {
    const el = mount(
      {},
      JSON.stringify([
        { selector: '#step1', title: '气泡步骤', mode: 'popup' },
        { title: '对话框步骤', mode: 'dialog' },
      ]),
    )
    const trigger = document.createElement('button')
    const bgInput = document.createElement('input')
    document.body.append(trigger, bgInput, bg)
    trigger.focus()
    el.setAttribute('open', '')
    expect(bg.hasAttribute('inert')).toBe(false)

    bgInput.focus()
    expect(document.activeElement).toBe(bgInput)
    el.setAttribute('current', '1')
    expect(bg.hasAttribute('inert'), 'dialog 步骤屏蔽背景').toBe(true)
    expect(document.activeElement, '焦点不在 body').not.toBe(document.body)
    expect(document.activeElement, '焦点进入 tour 浮层宿主').toBe(hostOfTour(el) ?? el)
    expect(tourRoot(el).activeElement, '焦点进入 tour 弹层').toBe(popup(el))

    el.setAttribute('current', '0')
    expect(bg.hasAttribute('inert'), '切回 popup 释放背景').toBe(false)
    bgInput.focus()
    expect(document.activeElement, '切回 popup 不抢焦').toBe(bgInput)

    el.setAttribute('current', '1')
    expect(document.activeElement, '再次切入 dialog 焦点移入弹层').toBe(hostOfTour(el) ?? el)
    el.removeAttribute('open')
    expect(bg.hasAttribute('inert')).toBe(false)
    expect(document.activeElement, '关闭归还最初来源焦点').toBe(trigger)
  })

  it('嵌在外层组件 shadow 内：off → on 时焦点已在 next 按钮上不抢回 .popup', () => {
    const outer = document.createElement('div')
    const outerRoot = outer.attachShadow({ mode: 'open' })
    document.body.appendChild(outer)
    document.body.appendChild(bg)
    const el = new OASTour()
    el.setAttribute('inert-background', 'off')
    el.setAttribute('steps', JSON.stringify([{ title: '对话框步骤', mode: 'dialog' }]))
    outerRoot.appendChild(el)
    el.setAttribute('open', '')

    const nextBtn = el.shadowRoot!.querySelector<HTMLElement>('[part="next"]')!
    nextBtn.focus()
    expect(el.shadowRoot!.activeElement).toBe(nextBtn)

    el.setAttribute('inert-background', 'on')
    expect(el.shadowRoot!.activeElement, '焦点仍在 next 按钮不被抢回弹层容器').toBe(nextBtn)
    el.remove()
    outer.remove()
  })

  it('嵌在闭合（mode:closed）shadow 宿主内：off → on 时焦点已在 next 按钮上不抢回 .popup', () => {
    const outer = document.createElement('div')
    const outerRoot = outer.attachShadow({ mode: 'closed' })
    document.body.appendChild(outer)
    document.body.appendChild(bg)
    const el = new OASTour()
    el.setAttribute('inert-background', 'off')
    el.setAttribute('steps', JSON.stringify([{ title: '对话框步骤', mode: 'dialog' }]))
    outerRoot.appendChild(el)
    el.setAttribute('open', '')

    const nextBtn = el.shadowRoot!.querySelector<HTMLElement>('[part="next"]')!
    nextBtn.focus()
    expect(el.shadowRoot!.activeElement).toBe(nextBtn)

    el.setAttribute('inert-background', 'on')
    expect(el.shadowRoot!.activeElement, '闭合 shadow 内焦点仍在 next 按钮').toBe(nextBtn)
    el.remove()
    outer.remove()
  })

  it('嵌在闭合 shadow 宿主内：聚焦 slot="actions" 的 light DOM 按钮切 off → on 不抢焦', () => {
    const outer = document.createElement('div')
    const outerRoot = outer.attachShadow({ mode: 'closed' })
    document.body.appendChild(outer)
    document.body.appendChild(bg)
    const el = new OASTour()
    el.setAttribute('inert-background', 'off')
    el.setAttribute('steps', JSON.stringify([{ title: '对话框步骤', mode: 'dialog' }]))
    const act = document.createElement('button')
    act.id = 'act'
    act.slot = 'actions'
    act.textContent = '自定义操作'
    el.appendChild(act)
    outerRoot.appendChild(el)
    el.setAttribute('open', '')

    act.focus()
    expect(outerRoot.activeElement).toBe(act)
    el.setAttribute('inert-background', 'on')
    expect(outerRoot.activeElement, '闭合 shadow 内插槽按钮焦点保持不抢焦').toBe(act)
    el.remove()
    outer.remove()
  })

  it('append-to=body + dialog 首开：ensurePortal 先于 syncTourInert（宿主豁免、空壳屏蔽）', () => {
    const el = mount({ 'append-to': 'body' }, JSON.stringify([{ title: '对话框步骤', mode: 'dialog' }]))
    document.body.appendChild(bg)
    el.setAttribute('open', '')
    const host = document.querySelector<HTMLElement>('.oas-portal-tour')!
    expect(host.hasAttribute('inert'), 'portal 宿主首轮即豁免').toBe(false)
    expect(el.hasAttribute('inert'), '原位移空壳不残留豁免').toBe(true)
    expect(document.activeElement, '焦点进入 portal 宿主').toBe(host)
    el.removeAttribute('open')
    expect(bg.hasAttribute('inert')).toBe(false)
  })

  it('下层 tour 热切 append-to 不抢栈顶：B 保持交互、A 新宿主被屏蔽、关 B 回退豁免 A', () => {
    const alt = document.createElement('div')
    alt.id = 'tour-inert-alt'
    document.body.appendChild(alt)
    const steps = JSON.stringify([{ title: '对话框步骤', mode: 'dialog' }])
    const hostOf = (owner: HTMLElement): HTMLElement =>
      [...document.querySelectorAll<HTMLElement>('.oas-portal-tour')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === owner,
      )!
    const make = (): OASTour => {
      const el = new OASTour()
      el.setAttribute('steps', steps)
      el.setAttribute('append-to', 'body')
      document.body.appendChild(el)
      el.setAttribute('open', '')
      return el
    }
    const a = make()
    const b = make()
    expect(hostOf(b).hasAttribute('inert'), '前置：B 为栈顶豁免').toBe(false)
    expect(hostOf(a).hasAttribute('inert'), '前置：A 宿主被 B 屏蔽').toBe(true)

    a.setAttribute('append-to', '#tour-inert-alt')
    const hostA = hostOf(a)
    expect(hostA.parentElement, 'A 新宿主落入 alt 容器').toBe(alt)
    expect(hostOf(b).hasAttribute('inert'), 'A 热切 append-to 后 B 仍为栈顶可交互').toBe(false)
    expect(hostA.closest('[inert]'), 'A 新宿主仍被栈顶 B 屏蔽').toBe(alt)
    expect(alt.hasAttribute('inert'), 'alt 容器被栈顶 B 屏蔽').toBe(true)

    b.removeAttribute('open')
    expect(hostA.hasAttribute('inert'), '关 B 后 A 新宿主恢复可交互').toBe(false)
    expect(hostA.closest('[inert]'), '关 B 后 A 新宿主脱离屏蔽').toBeNull()
    expect(alt.hasAttribute('inert'), '关 B 后 alt 容器还原').toBe(false)
    a.removeAttribute('open')
  })
})

// ===== visualViewport 可视带（offsetTop / offsetLeft）：弹层、遮罩与信标气泡按可见带界定 =====

describe('OASTour visualViewport 可视带', () => {
  const savedVv = Object.getOwnPropertyDescriptor(window, 'visualViewport')

  function stubBand(geo: { width: number; height: number; offsetLeft?: number; offsetTop?: number }) {
    const listeners = new Map<string, Set<() => void>>()
    const viewport = {
      width: geo.width,
      height: geo.height,
      offsetLeft: geo.offsetLeft ?? 0,
      offsetTop: geo.offsetTop ?? 0,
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
    Object.defineProperty(window, 'visualViewport', { value: viewport, configurable: true, writable: true })
    return {
      set(patch: Partial<typeof viewport>) {
        Object.assign(viewport, patch)
      },
      fire(type: 'resize' | 'scroll') {
        for (const fn of listeners.get(type) ?? []) fn()
      },
      listenerCount() {
        let n = 0
        for (const set of listeners.values()) n += set.size
        return n
      },
    }
  }

  afterEach(() => {
    document.body.innerHTML = ''
    localStorage.clear()
    if (savedVv) Object.defineProperty(window, 'visualViewport', savedVv)
    else delete (window as { visualViewport?: unknown }).visualViewport
  })

  it('offsetTop=120、height=380：弹层夹取落在可视带 [120, 500] 内', async () => {
    window.innerWidth = 1024
    window.innerHeight = 700
    stubBand({ width: 1024, height: 380, offsetTop: 120 })
    const el = mount()
    setTargetRect('step1', rect(100, 20, 120, 40))
    el.setAttribute('open', '')
    await tick()
    const p = popup(el)
    p.getBoundingClientRect = () => rect(0, 0, 200, 80)
    forceUpdate(el)
    // 初算 top = 20 + 40 + 8 = 68 越出带顶 120 → 夹到 124（padding 4）；旧实现按 [0, 380] 保持 68
    expect(p.getAttribute('data-placement')).toBe('bottom')
    expect(p.style.top).toBe('124px')
  })

  it('offsetTop=120、height=380：下缘放不下时翻到上方并落在带内', async () => {
    window.innerWidth = 1024
    window.innerHeight = 700
    stubBand({ width: 1024, height: 380, offsetTop: 120 })
    const el = mount()
    setTargetRect('step1', rect(100, 440, 120, 40))
    el.setAttribute('open', '')
    await tick()
    const p = popup(el)
    p.getBoundingClientRect = () => rect(0, 0, 200, 80)
    forceUpdate(el)
    // 下方 480 + 80 + 8 = 568 > 500 → 上翻；top = 440 - 80 - 8 = 352（旧实现被夹到 380 - 80 - 4 = 296）
    expect(p.getAttribute('data-placement')).toBe('top')
    expect(p.style.top).toBe('352px')
  })

  it('offsetTop=120、height=380：遮罩四段覆盖可视带 [120, 500]', async () => {
    window.innerWidth = 1024
    window.innerHeight = 700
    stubBand({ width: 1024, height: 380, offsetLeft: 0, offsetTop: 120 })
    const el = mount()
    setTargetRect('step1', rect(100, 200, 120, 40))
    el.setAttribute('open', '')
    await tick()
    forceUpdate(el)
    const seg = (name: string): HTMLElement => tourRoot(el).querySelector<HTMLElement>(`[data-mask-seg="${name}"]`)!
    // 孔上缘 200 - 4 = 196、孔下缘 240 + 4 = 244
    expect(seg('top').style.top).toBe('120px')
    expect(seg('top').style.height).toBe('76px')
    expect(seg('bottom').style.top).toBe('244px')
    expect(seg('bottom').style.height).toBe('256px')
  })

  it('offsetLeft=40：遮罩左右段覆盖可视带 [40, 800]', async () => {
    window.innerWidth = 1024
    window.innerHeight = 700
    stubBand({ width: 760, height: 380, offsetLeft: 40, offsetTop: 120 })
    const el = mount()
    setTargetRect('step1', rect(100, 200, 120, 40))
    el.setAttribute('open', '')
    await tick()
    forceUpdate(el)
    const seg = (name: string): HTMLElement => tourRoot(el).querySelector<HTMLElement>(`[data-mask-seg="${name}"]`)!
    // 孔左缘 100 - 4 = 96、孔右缘 220 + 4 = 224
    expect(seg('left').style.left).toBe('40px')
    expect(seg('left').style.width).toBe('56px')
    expect(seg('right').style.left).toBe('224px')
    expect(seg('right').style.width).toBe('576px')
  })

  it('offsetTop=120：hints 气泡夹取落在可视带内', async () => {
    window.innerWidth = 1024
    window.innerHeight = 700
    stubBand({ width: 1024, height: 380, offsetTop: 120 })
    const hints = JSON.stringify([{ id: 'h1', selector: '#step1', title: '提示一', description: '说明' }])
    const el = mount({ hints })
    await tick()
    el.shadowRoot!.querySelector<HTMLButtonElement>('.beacon')!.click()
    const bubble = el.shadowRoot!.querySelector<HTMLElement>('.hint-popup')!
    // 初算 top = 100 - 8 = 92 越出带顶 120 → 夹到 124（旧实现按 [0, 380] 保持 92）
    expect(bubble.style.top).toBe('124px')
  })

  it('visualViewport scroll：开态订阅两路并驱动重定位，关闭退订', async () => {
    window.innerWidth = 1024
    window.innerHeight = 700
    const band = stubBand({ width: 1024, height: 380, offsetTop: 120 })
    const el = mount()
    setTargetRect('step1', rect(100, 20, 120, 40))
    el.setAttribute('open', '')
    await tick()
    expect(band.listenerCount()).toBe(2)
    band.set({ offsetTop: 200 })
    band.fire('scroll')
    await tick()
    const p = popup(el)
    p.getBoundingClientRect = () => rect(0, 0, 200, 80)
    expect(p.style.top).toBe('204px')
    el.removeAttribute('open')
    expect(band.listenerCount(), '关闭退订 vv 监听').toBe(0)
  })
})

describe('OASTour 默认 portal（缺省 portal="on"）', () => {
  const created: HTMLElement[] = []

  afterEach(() => {
    while (created.length) created.pop()?.remove()
    document.body.innerHTML = ''
    localStorage.clear()
  })

  function hostOf(el: OASTour): HTMLElement | undefined {
    return [...document.querySelectorAll<HTMLElement>('[data-oas-tour-portal]')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
    )
  }

  it('未设 append-to：打开即挂入 body 级 portal 宿主（镜像 data-open、遮罩容器穿透），关闭还原 shadow', () => {
    const el = mount({ open: '' })
    const host = hostOf(el)
    expect(host, '未设 append-to 也应挂入 portal 宿主').toBeInstanceOf(HTMLElement)
    expect(host!.parentNode).toBe(document.body)
    expect(host!.hasAttribute('data-open')).toBe(true)
    const overlay = host!.shadowRoot?.querySelector<HTMLElement>('.overlay')
    expect(overlay).toBeInstanceOf(HTMLElement)
    expect(host!.shadowRoot?.querySelector('.popup')).toBeInstanceOf(HTMLElement)
    expect(overlay!.style.pointerEvents, 'overlay 容器保持穿透，高亮孔洞可点').toBe('none')
    expect(el.shadowRoot!.querySelector('.overlay')).toBeNull()

    el.removeAttribute('open')
    expect(hostOf(el)).toBeUndefined()
    expect(tourRoot(el).querySelector('.overlay')).toBeInstanceOf(HTMLElement)
  })

  it('portal="off"：未设 append-to 时保持原位 shadow，不建 portal 宿主', () => {
    const el = mount({ open: '', portal: 'off' })
    expect(hostOf(el)).toBeUndefined()
    expect(tourRoot(el).querySelector('.overlay')).toBeInstanceOf(HTMLElement)
    expect(tourRoot(el).querySelector('.popup')!.textContent).toContain('第一步')
  })

  it('开态动态切 portal="off" 立即拆回 shadow（hints 随迁还原），切回 on 重新挂入 body 宿主', () => {
    const el = mount({ open: '', hints: '' }, JSON.stringify([{ selector: '#step1', title: '信标步', hints: true }]))
    const first = hostOf(el)
    expect(first?.parentNode).toBe(document.body)
    expect(first!.shadowRoot!.querySelector('.hints'), 'hints 随面板迁入宿主').toBeInstanceOf(HTMLElement)

    el.setAttribute('portal', 'off')
    expect(hostOf(el)).toBeUndefined()
    expect(tourRoot(el).querySelector('.overlay')).toBeInstanceOf(HTMLElement)
    expect(tourRoot(el).querySelector('.hints'), 'hints 随拆会话还原回组件 shadow').toBeInstanceOf(HTMLElement)
    expect(tourRoot(el).querySelector('.hint-popup')).toBeInstanceOf(HTMLElement)

    el.setAttribute('portal', 'on')
    const second = hostOf(el)
    expect(second).toBeInstanceOf(HTMLElement)
    expect(second!.parentNode).toBe(document.body)
    expect(second!.shadowRoot!.querySelector('.hints')).toBeInstanceOf(HTMLElement)
    expect(el.shadowRoot!.querySelector('.overlay')).toBeNull()

    el.removeAttribute('portal')
    expect(hostOf(el)).toBe(second)
  })

  it('显式 append-to 优先于 portal 开关；开态移除 append-to 迁移到默认 body 宿主', () => {
    const el = mount({})
    const target = document.createElement('div')
    target.id = 'tour-default-explicit'
    document.body.appendChild(target)
    created.push(target)

    el.setAttribute('append-to', '#tour-default-explicit')
    el.setAttribute('portal', 'off')
    el.setAttribute('open', '')
    expect(hostOf(el)?.parentNode).toBe(target)

    el.removeAttribute('append-to')
    expect(hostOf(el)).toBeUndefined()
    expect(tourRoot(el).querySelector('.overlay')).toBeInstanceOf(HTMLElement)

    el.removeAttribute('portal')
    expect(hostOf(el)?.parentNode).toBe(document.body)
    expect(target.querySelector('[data-oas-tour-portal]')).toBeNull()
  })

  it('内嵌他组件 shadowRoot（getRootNode() !== document）：默认 portal 不生效，保持原位', () => {
    const outer = document.createElement('div')
    outer.attachShadow({ mode: 'open' })
    document.body.appendChild(outer)
    created.push(outer)

    const el = document.createElement('oas-tour') as OASTour
    el.setAttribute('steps', STEPS)
    outer.shadowRoot!.appendChild(el)
    el.setAttribute('open', '')

    expect(el.getRootNode()).toBe(outer.shadowRoot)
    expect(hostOf(el)).toBeUndefined()
    expect(tourRoot(el).querySelector('.overlay')).toBeInstanceOf(HTMLElement)
  })

  it('默认 portal 打开态断连：宿主回收、hints 还原、无 inert 残留', () => {
    const el = mount({ open: '', hints: '' }, JSON.stringify([{ title: '对话框', mode: 'dialog' }]))
    expect(hostOf(el)).toBeInstanceOf(HTMLElement)
    expect(document.querySelector('[inert]')).toBeInstanceOf(HTMLElement)

    el.remove()
    expect(hostOf(el)).toBeUndefined()
    expect(document.querySelector('[data-oas-tour-portal]')).toBeNull()
    expect(document.querySelector('[inert]')).toBeNull()
    expect(tourRoot(el).querySelector('.overlay')).toBeInstanceOf(HTMLElement)
    expect(tourRoot(el).querySelector('.hints')).toBeInstanceOf(HTMLElement)
    expect(tourRoot(el).querySelector('.hint-popup')).toBeInstanceOf(HTMLElement)
  })

  it('默认 portal：跨步切换 mask.style → mask:true 后旧内联样式清空且容器保持穿透', async () => {
    const steps = JSON.stringify([
      { selector: '#step1', title: '第一步', mask: { style: 'background: rgba(0, 0, 0, 0.6); opacity: 0.85' } },
      { selector: '#step2', title: '第二步', mask: true },
    ])
    const el = mount({ open: '' }, steps)
    await tick()
    const host = hostOfTour(el)!
    const overlay = host.shadowRoot!.querySelector<HTMLElement>('.overlay')!
    expect(overlay.style.background).toBe('rgba(0, 0, 0, 0.6)')
    expect(overlay.style.opacity).toBe('0.85')
    expect(overlay.style.pointerEvents).toBe('none')

    el.setAttribute('current', '1')
    await tick()
    expect(overlay.style.background, '切到 mask:true 后旧 background 内联清空').toBe('')
    expect(overlay.style.opacity, '切到 mask:true 后旧 opacity 内联清空').toBe('')
    expect(overlay.style.pointerEvents, 'portal 期间仍保持容器穿透').toBe('none')
  })

  it('默认 portal：开态设 z-index 后移除属性，overlay.style.zIndex 同步清空', async () => {
    const el = mount({ open: '', 'z-index': '1300' })
    await tick()
    const overlay = hostOfTour(el)!.shadowRoot!.querySelector<HTMLElement>('.overlay')!
    expect(overlay.style.zIndex).toBe('1300')

    el.removeAttribute('z-index')
    await tick()
    expect(overlay.style.zIndex, '移除 z-index 属性后旧内联层级清空').toBe('')
    expect(overlay.style.pointerEvents).toBe('none')
  })

  it('portal="off"：跨步清 mask.style 与移除 z-index 同口径不回归', async () => {
    const steps = JSON.stringify([
      { selector: '#step1', title: '第一步', mask: { style: 'background: rgba(0, 0, 0, 0.6); opacity: 0.85' } },
      { selector: '#step2', title: '第二步', mask: true },
    ])
    const el = mount({ open: '', portal: 'off', 'z-index': '1300' }, steps)
    await tick()
    const overlay = el.shadowRoot!.querySelector<HTMLElement>('.overlay')!
    expect(overlay.style.background).toBe('rgba(0, 0, 0, 0.6)')
    expect(overlay.style.zIndex).toBe('1300')

    el.setAttribute('current', '1')
    el.removeAttribute('z-index')
    await tick()
    expect(overlay.style.background).toBe('')
    expect(overlay.style.opacity).toBe('')
    expect(overlay.style.zIndex).toBe('')
    expect(overlay.style.pointerEvents, '原位无 portal 时不写 inline pointer-events').toBe('')
  })

  it('默认 portal 开态追加 slot="actions"：无需手动 update 即桥接且可点击，断连后观察器断开', async () => {
    const el = mount({ open: '' })
    await tick()
    const host = hostOfTour(el)!
    const btn = document.createElement('button')
    btn.slot = 'actions'
    btn.textContent = '自定义动作'
    let clicks = 0
    btn.addEventListener('click', () => {
      clicks++
    })
    el.appendChild(btn)
    // 仅等观察器微任务与渲染帧，不手动调用 update
    await tick()
    expect(host.querySelector('[slot="actions"]'), '动态追加的 actions 自动桥接进宿主').toBe(btn)
    const slot = host.shadowRoot!.querySelector<HTMLSlotElement>('.popup slot[name="actions"]')!
    expect(slot.assignedNodes()).toContain(btn)
    btn.click()
    expect(clicks).toBe(1)

    el.remove()
    expect(host.isConnected).toBe(false)
    expect((el as unknown as { slotBridgeObserver: MutationObserver | null }).slotBridgeObserver).toBe(null)
  })

  it('默认 portal + typewriter：开态追加 slot="actions" 即时桥接，highlight-end 不连发且打字机不清空重打', async () => {
    vi.useFakeTimers()
    try {
      const text = '这是一段用于打字机渲染的描述文本'
      const el = mount(
        { open: '', typewriter: 'true', 'typewriter-speed': '10' },
        JSON.stringify([{ selector: '#step1', title: '第一步', description: text }]),
      )
      const desc = tourRoot(el).querySelector<HTMLElement>('[part="desc"]')!
      vi.advanceTimersByTime(50)
      const partial = desc.textContent ?? ''
      expect(partial.length, '前置：打字机已打出前 5 字').toBe(5)
      expect(partial.length).toBeLessThan(text.length)

      let highlightEnds = 0
      el.addEventListener('oas-highlight-end', () => {
        highlightEnds++
      })
      const btn = document.createElement('button')
      btn.slot = 'actions'
      btn.textContent = '追加动作'
      el.appendChild(btn)
      // 仅刷新观察器微任务与 slotchange，不手动 update
      await Promise.resolve()
      vi.advanceTimersByTime(0)
      await Promise.resolve()

      expect(hostOfTour(el)!.querySelector('[slot="actions"]'), '追加按钮即时桥接进宿主').toBe(btn)
      expect(highlightEnds, '一次追加至多触发一次完整 update').toBeLessThanOrEqual(1)
      expect(desc.textContent, '打字机进度不被插槽追加清空重打').toBe(partial)

      vi.advanceTimersByTime(500)
      expect(desc.textContent).toBe(text)
    } finally {
      vi.useRealTimers()
    }
  })

  it('默认 portal + dialog 步骤：背景 inert 且宿主豁免，Esc 关闭后回收宿主并归还焦点', () => {
    const el = mount({}, JSON.stringify([{ selector: '#step1', title: '对话框', mode: 'dialog' }]))
    const trigger = document.createElement('button')
    document.body.appendChild(trigger)
    created.push(trigger)
    trigger.focus()

    el.setAttribute('open', '')
    const host = hostOf(el)!
    expect(host).toBeInstanceOf(HTMLElement)
    expect(trigger.hasAttribute('inert'), '背景触发器被 inert').toBe(true)
    expect(host.hasAttribute('inert'), 'portal 宿主自身豁免').toBe(false)
    expect(host.closest('[inert]'), 'portal 宿主祖先链无 inert').toBeNull()

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(el.hasAttribute('open')).toBe(false)
    expect(hostOf(el)).toBeUndefined()
    expect(trigger.hasAttribute('inert')).toBe(false)
    expect(document.activeElement).toBe(trigger)
  })
})
