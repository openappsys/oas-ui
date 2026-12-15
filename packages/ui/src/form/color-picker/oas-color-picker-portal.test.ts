import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { OASColorPicker } from './index.js'

/**
 * color-picker 浮层 portal 接线（T9 组件可被嵌入任意布局）：
 *
 * 缺省 on：打开时面板搬入 body 级 portal 宿主（规避 transform/contain 祖先捕获
 * fixed 包含块），关闭还原原位；`portal="off"` 大小写不敏感回退原位；inline 模式
 * 恒原位；开态动态切 portal/inline 经 update 即时搬移/还原；外点判定含宿主不误关；
 * 断连回收会话不留孤儿宿主、重连按开态恢复；渐变模式面板同样生效。
 */

const GRAD_VALUE = 'linear-gradient(90deg, #0b6cff 0%, #16a34a 100%)'

function mount(attrs: Record<string, string> = {}): OASColorPicker {
  const el = new OASColorPicker()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  document.body.appendChild(el)
  return el
}

function trigger(el: OASColorPicker): HTMLButtonElement {
  return el.shadowRoot!.querySelector('button[part="trigger"]')!
}

function portalHost(): HTMLElement | null {
  return document.querySelector<HTMLElement>('.oas-portal-color-picker')
}

/** 面板双位置查找：原位在组件 shadow；portal 态在宿主 shadow */
function panelEl(el: OASColorPicker): HTMLElement | null {
  return (
    el.shadowRoot!.querySelector('[part="panel"]') ?? portalHost()?.shadowRoot?.querySelector('[part="panel"]') ?? null
  )
}

function inShadow(el: OASColorPicker): boolean {
  const panel = panelEl(el)
  return panel != null && el.shadowRoot!.contains(panel)
}

function inPortal(el: OASColorPicker): boolean {
  const panel = panelEl(el)
  return panel != null && portalHost() != null && portalHost()!.shadowRoot!.contains(panel)
}

function sessionOf(el: OASColorPicker): unknown {
  return (el as unknown as { portalSession?: unknown }).portalSession
}

function isOpen(el: OASColorPicker): boolean {
  return el.hasAttribute('open')
}

describe('OASColorPicker portal', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('缺省 on：打开 → 面板搬入 portal 宿主（宿主挂 body、open 同步）；关闭 → 还原组件 shadow 原位', () => {
    const el = mount({ value: '#0b6cff' })
    trigger(el).click()

    const host = portalHost()
    expect(host, 'portal 会话已建立').not.toBeNull()
    expect(sessionOf(el), '组件持有会话').not.toBeNull()
    expect(host!.parentElement, '宿主挂 body').toBe(document.body)
    expect(host!.hasAttribute('data-oas-color-picker-portal'), '宿主带标记属性').toBe(true)
    expect(inPortal(el), '面板已搬入宿主 shadow').toBe(true)
    expect(panelEl(el)!.classList.contains('open'), '搬移后 open 显隐同步').toBe(true)
    expect(trigger(el).getAttribute('aria-expanded'), 'trigger aria-expanded 同步').toBe('true')
    // 面板内容在 portal 态仍可查询渲染（presets/RGB 通道走双位置查询）
    const proot = host!.shadowRoot!
    expect(proot.querySelectorAll('.preset').length, '预设网格在 portal shadow 内渲染').toBeGreaterThan(0)
    const rInput = proot.querySelector<HTMLInputElement>('.r')
    expect(rInput, 'RGB 通道在 portal shadow 内同步').not.toBeNull()
    expect(rInput!.value, 'syncControls 面板内查询穿透').toBe('11')

    trigger(el).click()
    expect(sessionOf(el), '关闭后会话回收').toBeNull()
    expect(portalHost(), '宿主自文档移除').toBeNull()
    expect(inShadow(el), '面板还原组件 shadow 原位').toBe(true)
    expect(panelEl(el)!.classList.contains('open'), '还原后收起').toBe(false)
    expect(trigger(el).getAttribute('aria-expanded')).toBe('false')
  })

  it('portal="off"（大小写不敏感）恒原位：打开不建会话', () => {
    const el = mount({ value: '#0b6cff', portal: 'OFF' })
    trigger(el).click()
    expect(sessionOf(el), 'off 模式无会话').toBeNull()
    expect(portalHost(), '无宿主').toBeNull()
    expect(inShadow(el), '面板原位').toBe(true)
    expect(panelEl(el)!.classList.contains('open')).toBe(true)
  })

  it('inline 模式恒原位：面板常显不 portal', () => {
    const el = mount({ value: '#9333ea', inline: '' })
    expect(sessionOf(el)).toBeNull()
    expect(portalHost()).toBeNull()
    expect(inShadow(el), 'inline 面板常驻 shadow').toBe(true)
    expect(panelEl(el)!.classList.contains('open')).toBe(true)
  })

  it('开态动态切 portal：on→off 还原原位仍展开；off→on 重新搬入仍展开', () => {
    const el = mount({ value: '#0b6cff' })
    trigger(el).click()
    expect(inPortal(el)).toBe(true)

    el.setAttribute('portal', 'off')
    expect(sessionOf(el), '开态切 off 即拆会话').toBeNull()
    expect(portalHost()).toBeNull()
    expect(inShadow(el), '面板还原原位').toBe(true)
    expect(panelEl(el)!.classList.contains('open'), '开态保持').toBe(true)
    expect(trigger(el).getAttribute('aria-expanded')).toBe('true')

    el.setAttribute('portal', 'on')
    expect(sessionOf(el), '开态切 on 即搬入').not.toBeNull()
    expect(inPortal(el), '面板重新搬入宿主').toBe(true)
    expect(panelEl(el)!.classList.contains('open'), '开态保持（搬移后）').toBe(true)
  })

  it('开态动态切 inline：portal 会话拆除、面板还原组件 shadow', () => {
    const el = mount({ value: '#0b6cff' })
    trigger(el).click()
    expect(inPortal(el)).toBe(true)
    el.setAttribute('inline', '')
    expect(sessionOf(el), '切 inline 拆会话').toBeNull()
    expect(portalHost()).toBeNull()
    expect(inShadow(el), '面板还原组件 shadow').toBe(true)
    expect(panelEl(el)!.classList.contains('open'), 'inline 恒显').toBe(true)
  })

  it('外点判定含 portal 宿主：面板/宿主内点击不误关，真外点关闭', () => {
    const el = mount({ value: '#0b6cff' })
    trigger(el).click()
    const host = portalHost()!
    expect(isOpen(el)).toBe(true)

    // 面板内点击（事件经宿主 retarget，composedPath 含宿主）
    const panelInPortal = host.shadowRoot!.querySelector('[part="panel"]')!
    panelInPortal.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(isOpen(el), '面板内点击不误关').toBe(true)

    // 宿主自身点击同样不算外点
    host.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(isOpen(el), '宿主内点击不误关').toBe(true)

    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(isOpen(el), '真外点关闭').toBe(false)
    expect(portalHost(), '关闭还原宿主移除').toBeNull()
  })

  it('断连回收会话不留孤儿宿主，面板归还原位；重连后按开态恢复', () => {
    const el = mount({ value: '#0b6cff' })
    trigger(el).click()
    expect(inPortal(el)).toBe(true)

    el.remove()
    expect(sessionOf(el), '断连即回收会话').toBeNull()
    expect(portalHost(), '断连后无孤儿宿主').toBeNull()
    expect(inShadow(el), '面板断连前归还原位（owner 子树内）').toBe(true)

    document.body.appendChild(el)
    expect(sessionOf(el), '重连后按开态恢复会话').not.toBeNull()
    expect(inPortal(el), '重连后面板重新搬入').toBe(true)
    expect(panelEl(el)!.classList.contains('open'), '重连后开态保持').toBe(true)
  })

  it('收起态切 portal=off 不残留会话（收起也走会话同步）', () => {
    const el = mount({ value: '#0b6cff' })
    trigger(el).click()
    trigger(el).click()
    expect(sessionOf(el), '收起即拆会话').toBeNull()
    el.setAttribute('portal', 'off')
    expect(sessionOf(el)).toBeNull()
    el.setAttribute('portal', 'on')
    expect(sessionOf(el), '收起态切 on 不建会话').toBeNull()
  })

  it('渐变模式（mode=gradient）面板同样 portal：designer 编辑区在宿主 shadow 内可用', () => {
    const el = mount({ mode: 'gradient', value: GRAD_VALUE })
    trigger(el).click()
    const host = portalHost()
    expect(sessionOf(el), '渐变模式会话建立').not.toBeNull()
    const proot = host!.shadowRoot!
    expect(inPortal(el), '渐变面板搬入宿主').toBe(true)
    // designer 面板内查询穿透（syncGradientControls / paintSvHue 走面板所在根）
    expect(proot.querySelectorAll('.grad-stop').length, '渐变 stops 在 portal shadow 内重建').toBe(2)
    const sv = proot.querySelector<HTMLElement>('.sv2d')
    expect(sv, '2D 色域在 portal shadow 内').not.toBeNull()
    expect(sv!.style.background, 'paintSvHue 在 portal 态仍绘制').not.toBe('')
    expect(proot.querySelector<HTMLElement>('.hue'), 'hue 竖条在 portal shadow 内').not.toBeNull()
  })
})
