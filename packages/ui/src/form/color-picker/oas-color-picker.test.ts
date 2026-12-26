import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { OASColorPicker } from './index.js'
import { readShadowStyleText } from '@oas-ui/core/styles'

/** 与实现同步的默认值（值属性缺失时内部色板的起始色） */
const DEFAULT_VALUE = '#0066ff'

function mount(attrs: Record<string, string> = {}): OASColorPicker {
  const el = new OASColorPicker()
  // 默认 portal=off：非 portal 单测断言面板原位；portal 专项在 portal.test 覆盖
  el.setAttribute('portal', 'off')
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  document.body.appendChild(el)
  return el
}

function trigger(el: OASColorPicker): HTMLButtonElement {
  return el.shadowRoot!.querySelector('button[part="trigger"]')!
}

function panelEl(el: OASColorPicker): HTMLElement {
  return el.shadowRoot!.querySelector('[part="panel"]')!
}

function textEl(el: OASColorPicker): HTMLElement {
  return el.shadowRoot!.querySelector('.hex-text')!
}

function isOpen(el: OASColorPicker): boolean {
  return el.hasAttribute('open')
}

function open(el: OASColorPicker): void {
  trigger(el).click()
}

function setRect(el: Element, rect: Partial<DOMRect>): void {
  ;(el as unknown as { getBoundingClientRect(): DOMRect }).getBoundingClientRect = () =>
    ({ top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, ...rect }) as DOMRect
}

let savedVw = 0
let savedVh = 0
let savedEye: unknown

describe('OASColorPicker 一期增强', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    savedVw = window.innerWidth
    savedVh = window.innerHeight
    savedEye = (window as unknown as Record<string, unknown>).EyeDropper
  })

  afterEach(() => {
    document.body.innerHTML = ''
    window.innerWidth = savedVw
    window.innerHeight = savedVh
    const w = window as unknown as Record<string, unknown>
    if (savedEye === undefined) delete w.EyeDropper
    else w.EyeDropper = savedEye
  })

  // ---------- 基础渲染 ----------

  it('渲染 trigger：aria-label、value 驱动文本与色块', () => {
    const el = mount({ value: '#ff0000' })
    expect(trigger(el).getAttribute('aria-label')).toBe('颜色选择器')
    expect(trigger(el).getAttribute('aria-expanded')).toBe('false')
    expect(textEl(el).textContent).toBe('#ff0000')
    const sw = el.shadowRoot!.querySelector<HTMLElement>('.swatch')!
    expect(sw.style.backgroundColor).toBe('rgba(255, 0, 0, 1)')
  })

  it('空值渲染「未选择」占位（.placeholder 标记），色块隐藏', () => {
    const el = mount()
    expect(textEl(el).classList.contains('placeholder')).toBe(true)
    expect(el.shadowRoot!.querySelector<HTMLElement>('.swatch')!.hasAttribute('hidden')).toBe(true)
  })

  // ---------- A2 解析宽容 + 格式化 ----------

  it('value 宽容解析：CSS 颜色名 / rgb() / hsl() 归一化显示为 hex', () => {
    const red = mount({ value: 'red' })
    expect(textEl(red).textContent).toBe('#ff0000')
    red.remove()
    const rgb = mount({ value: 'rgb(0, 255, 0)' })
    expect(textEl(rgb).textContent).toBe('#00ff00')
    rgb.remove()
    const hsl = mount({ value: 'hsl(240, 100%, 50%)' })
    expect(textEl(hsl).textContent).toBe('#0000ff')
  })

  it('非法 value 不崩、不改属性、显示回落默认值', () => {
    const el = mount({ value: 'not-a-color' })
    expect(el.getAttribute('value')).toBe('not-a-color')
    expect(textEl(el).textContent).toBe(DEFAULT_VALUE)
  })

  it('color-format=rgb：文本与提交走 rgb()', () => {
    const el = mount({ value: '#ff0000', 'color-format': 'rgb' })
    expect(textEl(el).textContent).toBe('rgb(255, 0, 0)')
    open(el)
    const preset = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('.preset')
    preset[1]!.click()
    expect(el.getAttribute('value')).toBe('rgb(22, 163, 74)')
  })

  it('uppercase：hex 输出大写（rgb 格式不受影响）', () => {
    const el = mount({ value: '#0b6cff', uppercase: '' })
    expect(textEl(el).textContent).toBe('#0B6CFF')
    el.setAttribute('color-format', 'rgb')
    expect(textEl(el).textContent).toBe('rgb(11, 108, 255)')
  })

  // ---------- A8 open 受控 ----------

  it('受控回声抑制：宿主 setAttribute open 展开但静默（不派发 oas-open-change）', () => {
    const el = mount()
    const events: boolean[] = []
    el.addEventListener('oas-open-change', (e) => {
      events.push((e as CustomEvent).detail.open)
    })
    expect(isOpen(el)).toBe(false)
    el.setAttribute('open', '')
    expect(isOpen(el)).toBe(true)
    expect(panelEl(el).classList.contains('open')).toBe(true)
    expect(trigger(el).getAttribute('aria-expanded')).toBe('true')
    expect(events).toEqual([])
  })

  it('受控回声抑制：宿主 removeAttribute open 收起且静默；此后内部关闭仍派发', () => {
    const el = mount({ open: '' })
    const events: boolean[] = []
    el.addEventListener('oas-open-change', (e) => {
      events.push((e as CustomEvent).detail.open)
    })
    el.removeAttribute('open')
    expect(panelEl(el).classList.contains('open')).toBe(false)
    expect(events).toEqual([])
    // 宿主写回展开（静默）→ 内部 Esc 关闭必须照常派发 false（抑制标志不得残留）
    el.setAttribute('open', '')
    expect(panelEl(el).classList.contains('open')).toBe(true)
    expect(events).toEqual([])
    trigger(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(isOpen(el)).toBe(false)
    expect(events).toEqual([false])
  })

  it('初始 open 不派发 oas-open-change（仅变化时）', () => {
    const el = mount({ open: '' })
    let fired = 0
    el.addEventListener('oas-open-change', () => fired++)
    expect(panelEl(el).classList.contains('open')).toBe(true)
    expect(fired).toBe(0)
  })

  it('点击 trigger 纯开关（P-A：无 ↑/↓ 调亮度）：二次点击关闭', () => {
    const el = mount({ value: '#808080' })
    const events: boolean[] = []
    el.addEventListener('oas-open-change', (e) => {
      events.push((e as CustomEvent).detail.open)
    })
    trigger(el).click()
    expect(isOpen(el)).toBe(true)
    trigger(el).click()
    expect(isOpen(el)).toBe(false)
    expect(events).toEqual([true, false])
  })

  it('Esc 与外部点击关闭（派发 open-change）', () => {
    const el = mount()
    const closes: number[] = []
    el.addEventListener('oas-open-change', (e) => {
      if (!(e as CustomEvent).detail.open) closes.push(1)
    })
    open(el)
    trigger(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(isOpen(el)).toBe(false)
    open(el)
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(isOpen(el)).toBe(false)
    expect(closes.length).toBe(2)
  })

  it('面板内点击不触发外部点击关闭', () => {
    const el = mount()
    open(el)
    const preset = el.shadowRoot!.querySelector<HTMLButtonElement>('.preset')!
    preset.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(isOpen(el)).toBe(true)
  })

  // ---------- 预设（A12 label / 行列 / 任意格式串） ----------

  it('preset 字符串元素可含任意 CSS 格式；点击提交归一化 + oas-change', () => {
    const el = mount({ preset: '["red","hsl(120,100%,50%)"]' })
    let detail: unknown
    el.addEventListener('oas-change', (e) => (detail = (e as CustomEvent).detail))
    open(el)
    const presets = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('.preset')
    expect(presets.length).toBe(2)
    presets[1]!.click()
    expect(el.getAttribute('value')).toBe('#00ff00')
    expect(detail).toEqual({ value: '#00ff00' })
  })

  it('preset 元素支持 {color,label}：label 作可访问名；点击颜色生效', () => {
    const el = mount({ preset: '[{"color":"#dc2626","label":"品牌红"}]' })
    open(el)
    const btn = el.shadowRoot!.querySelector<HTMLButtonElement>('.preset')!
    expect(btn.getAttribute('aria-label')).toBe('品牌红')
    expect(btn.style.backgroundColor).toBe('rgba(220, 38, 38, 1)')
    btn.click()
    expect(el.getAttribute('value')).toBe('#dc2626')
  })

  it('preset-columns / preset-rows 可配行列（超出截断）', () => {
    const list = '["#111111","#222222","#333333","#444444","#555555","#666666","#777777","#888888","#999999"]'
    const el = mount({ preset: list, 'preset-columns': '3', 'preset-rows': '2' })
    open(el)
    const box = el.shadowRoot!.querySelector<HTMLElement>('.presets')!
    expect(box.style.getPropertyValue('--preset-cols')).toBe('3')
    expect(el.shadowRoot!.querySelectorAll('.preset').length).toBe(6)
  })

  it('重复点击同一预设不重复派发 oas-change', () => {
    const el = mount({ value: '#16a34a', preset: '["#16a34a"]' })
    let fired = 0
    el.addEventListener('oas-change', () => fired++)
    open(el)
    const btn = el.shadowRoot!.querySelector<HTMLButtonElement>('.preset')!
    btn.click()
    btn.click()
    expect(fired).toBe(0)
  })

  // ---------- 通道滑杆 / RGB 数字 ----------

  it('RGB 数字输入改变颜色', () => {
    const el = mount({ value: '#000000' })
    open(el)
    const r = el.shadowRoot!.querySelector<HTMLInputElement>('.r')!
    r.value = '255'
    r.dispatchEvent(new Event('input', { bubbles: true }))
    expect(textEl(el).textContent).toBe('#ff0000')
  })

  it('面板 hex 文本输入：聚焦全选、合法回车提交、非法红框不生效', () => {
    const el = mount({ value: '#0b6cff' })
    open(el)
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="hex-input"]')!
    expect(input.value).toBe('#0b6cff')
    input.focus()
    expect(input.selectionStart).toBe(0)
    expect(input.selectionEnd).toBe(7)
    // 非法值：Enter 不提交 + invalid 态
    input.value = 'xyz'
    input.dispatchEvent(new Event('change', { bubbles: true }))
    expect(el.getAttribute('value')).toBe('#0b6cff')
    expect(input.classList.contains('invalid')).toBe(true)
    expect(input.getAttribute('aria-invalid')).toBe('true')
    // 合法值：回车提交并清除 invalid
    input.value = '#ff0000'
    input.dispatchEvent(new Event('change', { bubbles: true }))
    expect(el.getAttribute('value')).toBe('#ff0000')
    expect(input.classList.contains('invalid')).toBe(false)
  })

  // ---------- A1 alpha 通道 ----------

  it('show-alpha 默认关：alpha 行隐藏；开启后 alpha 滑杆可调 → 8 位 hex', () => {
    const closed = mount({ value: '#0b6cff' })
    open(closed)
    const row = closed.shadowRoot!.querySelector<HTMLElement>('.alpha-row')!
    expect(row.hasAttribute('hidden')).toBe(true)
    closed.remove()

    const el = mount({ value: '#0b6cff', 'show-alpha': '' })
    expect(textEl(el).textContent).toBe('#0b6cffff')
    open(el)
    const alphaRow = el.shadowRoot!.querySelector<HTMLElement>('.alpha-row')!
    expect(alphaRow.hasAttribute('hidden')).toBe(false)
    const alpha = el.shadowRoot!.querySelector<HTMLInputElement>('.alpha')!
    expect(alpha.value).toBe('100')
    alpha.value = '50'
    alpha.dispatchEvent(new Event('input', { bubbles: true }))
    expect(el.getAttribute('value')).toBe('#0b6cff80')
  })

  it('alpha 半透明时色块显示棋盘格（.alpha-checker）', () => {
    const el = mount({ value: '#0b6cff80', 'show-alpha': '' })
    const sw = el.shadowRoot!.querySelector<HTMLElement>('.swatch')!
    expect(sw.classList.contains('alpha-checker')).toBe(true)
    expect(sw.style.backgroundColor).toBe('rgba(11, 108, 255, 0.501961)')
  })

  it('color-format=rgb + show-alpha：rgba 输出', () => {
    const el = mount({ value: '#0b6cff', 'show-alpha': '', 'color-format': 'rgb' })
    expect(textEl(el).textContent).toBe('rgba(11, 108, 255, 1)')
    open(el)
    const alpha = el.shadowRoot!.querySelector<HTMLInputElement>('.alpha')!
    alpha.value = '25'
    alpha.dispatchEvent(new Event('input', { bubbles: true }))
    expect(el.getAttribute('value')).toBe('rgba(11, 108, 255, 0.25)')
  })

  it('disabled-alpha：通道展示但滑杆禁用', () => {
    const el = mount({ value: '#0b6cff80', 'show-alpha': '', 'disabled-alpha': '' })
    open(el)
    const alpha = el.shadowRoot!.querySelector<HTMLInputElement>('.alpha')!
    expect(alpha.disabled).toBe(true)
    expect(textEl(el).textContent).toBe('#0b6cff80')
  })

  // ---------- A3 空值 + clearable ----------

  it('clearable 无值时不显示 clear 按钮（hidden）', () => {
    const el = mount({ clearable: '' })
    open(el)
    const clear = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear"]')!
    expect(clear.hasAttribute('hidden')).toBe(true)
  })

  it('clearable 点击清空：oas-clear（detail 含旧值）+ oas-change("") + 占位态', () => {
    const el = mount({ value: '#0b6cff', clearable: '' })
    open(el)
    const clears: unknown[] = []
    const changes: unknown[] = []
    el.addEventListener('oas-clear', (e) => clears.push((e as CustomEvent).detail))
    el.addEventListener('oas-change', (e) => changes.push((e as CustomEvent).detail))
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear"]')!.click()
    expect(el.hasAttribute('value')).toBe(false)
    expect(clears).toEqual([{ value: '#0b6cff' }])
    expect(changes).toEqual([{ value: '' }])
    expect(textEl(el).classList.contains('placeholder')).toBe(true)
  })

  it('value-on-clear 配置清除后的回填值', () => {
    const el = mount({ value: '#ff0000', clearable: '', 'value-on-clear': '#000000' })
    open(el)
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear"]')!.click()
    expect(el.getAttribute('value')).toBe('#000000')
  })

  // ---------- A7 trigger 插槽 + show-text ----------

  it('show-text=false：隐藏色值文本（默认仍显示）', () => {
    const shown = mount({ value: '#ff0000' })
    expect(textEl(shown).hasAttribute('hidden')).toBe(false)
    shown.remove()
    const el = mount({ value: '#ff0000', 'show-text': 'false' })
    expect(textEl(el).hasAttribute('hidden')).toBe(true)
  })

  it('自定义 trigger 插槽：内容接入 trigger 内，仍可点击开关', () => {
    // 插槽内容须在 shadow（slot）建立前挂到 light DOM，upgrade 后自动分配
    const el = new OASColorPicker()
    el.setAttribute('value', '#ff0000')
    const custom = document.createElement('span')
    custom.slot = 'trigger'
    custom.className = 'my-trigger'
    custom.textContent = '主题色'
    el.appendChild(custom)
    document.body.appendChild(el)
    const slot = el.shadowRoot!.querySelector('slot[name="trigger"]')!
    expect((slot as HTMLSlotElement).assignedNodes()).toContain(custom)
    // 自定内容渲染在 trigger 按钮内：真实浏览器点击命中 slotted 节点也会沿 slot 冒泡到按钮
    // （happy-dom 不实现 slot 内容冒泡，此处用按钮点击断言功能；浏览器穿透由 e2e/复核覆盖）
    trigger(el).click()
    expect(isOpen(el)).toBe(true)
  })

  // ---------- disabled / readonly ----------

  it('disabled：不可展开', () => {
    const el = mount({ disabled: '', value: '#0b6cff' })
    open(el)
    expect(isOpen(el)).toBe(false)
    expect(trigger(el).disabled).toBe(true)
  })

  it('readonly：不可展开、不派发 open-change', () => {
    const el = mount({ readonly: '', value: '#0b6cff' })
    let fired = 0
    el.addEventListener('oas-open-change', () => fired++)
    trigger(el).click()
    expect(isOpen(el)).toBe(false)
    expect(fired).toBe(0)
  })

  // ---------- size ----------

  it('size=large/small 三档属性存活（视觉由 CSS 承接）', () => {
    const lg = mount({ value: '#0b6cff', size: 'large' })
    expect(lg.getAttribute('size')).toBe('large')
    lg.remove()
    const sm = mount({ value: '#0b6cff', size: 'small' })
    expect(sm.getAttribute('size')).toBe('small')
  })

  // ---------- P-A 移除反模式 ----------

  it('P-A：↑/↓ 不再调亮度，不产生值变化', () => {
    const el = mount({ value: '#808080' })
    let fired = 0
    el.addEventListener('oas-change', () => fired++)
    trigger(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }))
    trigger(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(el.getAttribute('value')).toBe('#808080')
    expect(fired).toBe(0)
    expect(isOpen(el)).toBe(false)
  })

  // ---------- 吸管 ----------

  it('不支持 EyeDropper 时吸管按钮隐藏', () => {
    const el = mount({ value: '#0b6cff' })
    const btn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="eyedropper"]')!
    expect(btn.hasAttribute('hidden')).toBe(true)
  })

  it('支持 EyeDropper 时点击取色回填 value + oas-change', async () => {
    let openCalls = 0
    const fake = class {
      async open(): Promise<{ sRGBHex: string }> {
        openCalls++
        return { sRGBHex: '#dc2626' }
      }
    }
    ;(window as unknown as Record<string, unknown>).EyeDropper = fake
    const el = mount({ value: '#0b6cff' })
    const btn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="eyedropper"]')!
    expect(btn.hasAttribute('hidden')).toBe(false)
    let detail: unknown
    el.addEventListener('oas-change', (e) => (detail = (e as CustomEvent).detail))
    btn.click()
    await Promise.resolve()
    await Promise.resolve()
    expect(openCalls).toBe(1)
    expect(el.getAttribute('value')).toBe('#dc2626')
    expect(detail).toEqual({ value: '#dc2626' })
  })

  it('吸管取消（reject）不改变值、不报错', async () => {
    const fake = class {
      async open(): Promise<never> {
        throw new DOMException('canceled', 'AbortError')
      }
    }
    ;(window as unknown as Record<string, unknown>).EyeDropper = fake
    const el = mount({ value: '#0b6cff' })
    let fired = 0
    el.addEventListener('oas-change', () => fired++)
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="eyedropper"]')!.click()
    await Promise.resolve()
    await Promise.resolve()
    expect(el.getAttribute('value')).toBe('#0b6cff')
    expect(fired).toBe(0)
  })

  // ---------- FD1/FD2/FD3 placement + 防溢出翻转（computePosition 锚定） ----------

  it('FD1 非法 placement 回落 bottom 并告警一次', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const el = mount({ placement: 'under' })
    open(el)
    expect(panelEl(el).getAttribute('data-placement')).toBe('bottom')
    el.setAttribute('placement', 'over')
    expect(panelEl(el).getAttribute('data-placement')).toBe('bottom')
    expect(warn).toHaveBeenCalledTimes(1)
    warn.mockRestore()
  })

  it('FD3 默认 bottom 无碰撞：面板贴触发器下方 4px 居中，视觉与现状一致', () => {
    const el = mount()
    setRect(trigger(el), { top: 100, left: 200, right: 280, bottom: 132, width: 80, height: 32 })
    setRect(panelEl(el), { width: 220, height: 320 })
    open(el)
    const p = panelEl(el)
    expect(p.getAttribute('data-placement')).toBe('bottom')
    expect(p.style.top).toBe('136px')
    expect(p.style.left).toBe('130px')
  })

  it('FD2 右缘溢出：面板被夹取在视口内（不撑横向滚动条/不被裁切）', () => {
    window.innerWidth = 320
    const el = mount()
    setRect(trigger(el), { top: 100, left: 200, right: 280, bottom: 132, width: 80, height: 32 })
    setRect(panelEl(el), { width: 220, height: 320 })
    open(el)
    const p = panelEl(el)
    const left = parseFloat(p.style.left)
    expect(left).toBeGreaterThanOrEqual(0)
    expect(left + 220).toBeLessThanOrEqual(320)
  })

  it('FD2 底缘不足：沿主轴翻转到 top', () => {
    window.innerHeight = 700
    const el = mount()
    setRect(trigger(el), { top: 380, left: 200, right: 280, bottom: 412, width: 80, height: 32 })
    setRect(panelEl(el), { width: 220, height: 320 })
    open(el)
    expect(panelEl(el).getAttribute('data-placement')).toBe('top')
    expect(panelEl(el).style.top).toBe('56px')
  })

  it('FD2 左上角：placement=top 视口顶不足 → 翻转到 bottom', () => {
    const el = mount({ placement: 'top' })
    setRect(trigger(el), { top: 8, left: 40, right: 120, bottom: 40, width: 80, height: 32 })
    setRect(panelEl(el), { width: 220, height: 320 })
    open(el)
    expect(panelEl(el).getAttribute('data-placement')).toBe('bottom')
    expect(panelEl(el).style.top).toBe('44px')
  })

  it('FD2 左缘不足：placement=left → 翻转到 right', () => {
    const el = mount({ placement: 'left' })
    setRect(trigger(el), { top: 100, left: 10, right: 90, bottom: 132, width: 80, height: 32 })
    setRect(panelEl(el), { width: 220, height: 320 })
    open(el)
    expect(panelEl(el).getAttribute('data-placement')).toBe('right')
  })

  it('placement=bottom-end 空间足够时按声明对齐（右缘对齐触发器右缘）', () => {
    const el = mount({ placement: 'bottom-end' })
    setRect(trigger(el), { top: 100, left: 200, right: 280, bottom: 132, width: 80, height: 32 })
    setRect(panelEl(el), { width: 220, height: 320 })
    open(el)
    const p = panelEl(el)
    expect(p.getAttribute('data-placement')).toBe('bottom-end')
    expect(p.style.left).toBe('60px')
  })

  it('FD2 宽面板交叉轴右溢出：bottom-start → bottom-end 翻转对齐', () => {
    window.innerWidth = 380
    const el = mount({ placement: 'bottom-start' })
    setRect(trigger(el), { top: 100, left: 200, right: 280, bottom: 132, width: 80, height: 32 })
    setRect(panelEl(el), { width: 200, height: 320 })
    open(el)
    expect(panelEl(el).getAttribute('data-placement')).toBe('bottom-end')
  })

  it('FD1b 12 向合法 placement 全接受：视口充足时 data-placement 原样保留、不告警', () => {
    window.innerWidth = 2000
    window.innerHeight = 2000
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const placements: Array<[string, string]> = [
      ['top', 'top'],
      ['top-start', 'top-start'],
      ['top-end', 'top-end'],
      ['bottom', 'bottom'],
      ['bottom-start', 'bottom-start'],
      ['bottom-end', 'bottom-end'],
      ['left', 'left'],
      ['left-start', 'left-start'],
      ['left-end', 'left-end'],
      ['right', 'right'],
      ['right-start', 'right-start'],
      ['right-end', 'right-end'],
    ]
    for (const [declared, expected] of placements) {
      const el = mount({ placement: declared })
      setRect(trigger(el), { top: 500, left: 500, right: 600, bottom: 532, width: 100, height: 32 })
      setRect(panelEl(el), { width: 220, height: 320 })
      open(el)
      expect(panelEl(el).getAttribute('data-placement'), `placement=${declared}`).toBe(expected)
      el.remove()
    }
    expect(warn, '12 向合法值不应触发回落告警').not.toHaveBeenCalled()
    warn.mockRestore()
  })
})

// designer 能力相关用例（2D 色域 / 渐变 / inline 增强）已迁移至 oas-color-picker-designer.test.ts：
// 需 import 能力入口 '@oas-ui/ui/form/color-picker/designer'（import 即注册）后才具备设计器能力；
// 本文件只保留 core-only 行为，不得 import designer 模块（与 table edit 能力包同测试纪律）。
// mode=gradient 等 designer 配置在未 import 能力时的边界见 oas-color-picker-designer-capability.test.ts。

// ---- ：recent 最近使用色条 + recent-key 持久化 ----

describe('OASColorPicker recent 最近使用色', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    localStorage.clear()
  })

  afterEach(() => {
    document.body.innerHTML = ''
    localStorage.clear()
  })

  function recentBox(el: OASColorPicker): HTMLElement | null {
    return el.shadowRoot!.querySelector<HTMLElement>('.recent')
  }

  function swatches(el: OASColorPicker): HTMLButtonElement[] {
    return [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('.recent-swatch')]
  }

  function presetAt(el: OASColorPicker, i: number): HTMLButtonElement {
    return el.shadowRoot!.querySelectorAll<HTMLButtonElement>('.preset')[i]!
  }

  it('缺省未启用 recent：底部最近色区隐藏，提交不入栈', () => {
    const el = mount({ value: '#0b6cff' })
    open(el)
    expect(recentBox(el)!.hidden).toBe(true)
    presetAt(el, 1).click()
    expect(recentBox(el)!.hidden).toBe(true)
    expect(swatches(el)).toHaveLength(0)
  })

  it('recent：选中色入栈并在面板底部展示可点选色块（最新在前）', () => {
    const el = mount({ value: '#0b6cff', recent: '' })
    open(el)
    presetAt(el, 1).click() // #16a34a
    presetAt(el, 3).click() // #dc2626
    const sw = swatches(el)
    expect(sw).toHaveLength(2)
    expect(recentBox(el)!.hidden).toBe(false)
    expect(sw[0]!.getAttribute('aria-label')).toBe('#dc2626')
    expect(sw[1]!.getAttribute('aria-label')).toBe('#16a34a')
  })

  it('recent 去重：重复选中同色只保留一项并置顶', () => {
    const el = mount({ value: '#0b6cff', recent: '' })
    open(el)
    presetAt(el, 1).click() // #16a34a
    presetAt(el, 3).click() // #dc2626
    presetAt(el, 1).click() // 再选 #16a34a
    const sw = swatches(el)
    expect(sw).toHaveLength(2)
    expect(sw[0]!.getAttribute('aria-label')).toBe('#16a34a')
    expect(sw[1]!.getAttribute('aria-label')).toBe('#dc2626')
  })

  it('recent 上限 8：超出淘汰最旧', () => {
    const el = mount({
      value: '#0b6cff',
      recent: '',
      preset: JSON.stringify([
        '#111111',
        '#222222',
        '#333333',
        '#444444',
        '#555555',
        '#666666',
        '#777777',
        '#888888',
        '#999999',
      ]),
    })
    open(el)
    for (let i = 0; i < 9; i++) presetAt(el, i).click()
    const sw = swatches(el)
    expect(sw).toHaveLength(8)
    expect(sw[0]!.getAttribute('aria-label')).toBe('#999999')
    // 最旧的 #111111 被淘汰
    expect(sw.some((s) => s.getAttribute('aria-label') === '#111111')).toBe(false)
  })

  it('点击最近色块：提交该色并派发 oas-change', () => {
    const el = mount({ value: '#0b6cff', recent: '' })
    open(el)
    presetAt(el, 3).click() // #dc2626
    presetAt(el, 0).click() // #0b6cff 回当前
    const details: unknown[] = []
    el.addEventListener('oas-change', (e: Event) => details.push((e as CustomEvent).detail))
    swatches(el)
      .find((s) => s.getAttribute('aria-label') === '#dc2626')!
      .click()
    expect(el.getAttribute('value')).toBe('#dc2626')
    expect(details).toEqual([{ value: '#dc2626' }])
  })

  it('recent-key：持久化到 localStorage 且跨实例恢复', () => {
    const el = mount({ value: '#0b6cff', recent: '', 'recent-key': 'cp-test' })
    open(el)
    presetAt(el, 1).click() // #16a34a
    const stored = JSON.parse(localStorage.getItem('cp-test')!)
    expect(Array.isArray(stored)).toBe(true)
    expect(stored).toContain('#16a34a')
    el.remove()
    const el2 = mount({ value: '#0b6cff', recent: '', 'recent-key': 'cp-test' })
    expect(recentBox(el2)!.hidden).toBe(false)
    expect(swatches(el2).map((s) => s.getAttribute('aria-label'))).toContain('#16a34a')
  })

  it('无 recent-key：不写 localStorage（仅内存）', () => {
    const el = mount({ value: '#0b6cff', recent: '' })
    open(el)
    presetAt(el, 1).click()
    expect(localStorage.length).toBe(0)
  })
})

describe('断开重连 onReconnect 重绑（core 重连架构接线）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('断开重连后 window scroll/resize 重定位监听恢复（reposition 类字段化 + onReconnect 重挂）', () => {
    const el = mount()
    const host = el as unknown as { repositionOnViewportChange: () => void }
    expect(host.repositionOnViewportChange, 'reposition 已类字段化（接线前置）').toBeTypeOf('function')
    const original = host.repositionOnViewportChange.bind(el)
    let calls = 0
    host.repositionOnViewportChange = (): void => {
      calls++
      original()
    }
    const parent = el.parentElement!
    el.remove()
    parent.appendChild(el)
    // 断开重连后 window scroll/resize 应触发展开态重定位（cleanup 摘除 → onReconnect 重挂）
    window.dispatchEvent(new Event('scroll'))
    window.dispatchEvent(new Event('resize'))
    expect(calls, '重连后 scroll/resize 监听恢复').toBe(2)
  })
})

describe('OASColorPicker value property（get/set）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('get value 读受控 value 属性', () => {
    const el = mount({ value: '#ff0000' })
    expect(el.value).toBe('#ff0000')
  })

  it('set value 写入属性并重绘触发器文本，不派发事件', () => {
    const el = mount()
    let fired = 0
    el.addEventListener('oas-change', () => fired++)
    el.value = '#00ff00'
    expect(el.getAttribute('value')).toBe('#00ff00')
    expect(el.value).toBe('#00ff00')
    expect(textEl(el).textContent).toContain('00ff00')
    expect(fired).toBe(0)
  })

  it("'value' in el === true（原型访问器，非实例 expando）", () => {
    const el = mount()
    expect('value' in el).toBe(true)
    expect(Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')).toBeDefined()
    el.value = '#123456'
    expect(Object.hasOwn(el, 'value')).toBe(false)
  })

  it('未连接（未首渲染）时 set value 不抛错，连接后正确显示（React 19 属性先写时序）', () => {
    // React 19 宿主在元素连接前设置 property（元素已升级、render() 未跑）：
    // setter 直调 update() 会读未渲染的内部件（syncControls 的 .r/.g/.b 非空断言）→ TypeError 整树中断
    const el = document.createElement('oas-color-picker') as InstanceType<typeof OASColorPicker>
    expect(() => {
      el.value = '#ff0000'
    }).not.toThrow()
    expect(el.getAttribute('value')).toBe('#ff0000')
    document.body.appendChild(el)
    expect(el.shadowRoot!.querySelector('[part="trigger"], .trigger')!.textContent).toContain('ff0000')
  })
})

// ===== 属性-方法撞名回归（observedAttributes 的 camelCase 与原型方法同名） =====
//
// 机制：宿主框架按 camelCase 做 property 桥接或用户 JS 写 `el.xxx = ...` 会在实例上
// 建自有属性遮蔽原型同名方法，组件内部 `this.xxx()` 随后抛 TypeError。
// 私有方法已改名（presetColumns → presetColumnsCount）。
describe('OASColorPicker 属性-方法撞名回归', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('property 写入 presetColumns 后预设网格渲染不抛错', () => {
    const list = '["#111111","#222222","#333333","#444444","#555555","#666666"]'
    const el = mount({ preset: list })
    ;(el as unknown as Record<string, unknown>).presetColumns = 9
    expect(() => el.setAttribute('preset-columns', '3')).not.toThrow()
    open(el)
    const box = el.shadowRoot!.querySelector<HTMLElement>('.presets')!
    expect(box.style.getPropertyValue('--preset-cols')).toBe('3')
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

describe('OASColorPicker visualViewport offset（可视带推移）', () => {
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

  it('可视带 [40, 800] × [120, 500]：下方空间按带底 500 判定不提前翻转，水平从带左缘 + 8 夹取', () => {
    const el = mount({ value: '#ff0000' })
    setRect(trigger(el), { left: 20, top: 200, right: 100, bottom: 232, width: 80, height: 32 })
    setRect(panelEl(el), { width: 220, height: 150 })
    open(el)
    // 锚点底 232 + 面板 150 + gap 4 = 386 ≤ 带底 500 → 保持 bottom（旧按 380 翻 top 到 46px 带外）
    expect(panelEl(el).getAttribute('data-placement')).toBe('bottom')
    expect(panelEl(el).style.top).toBe('236px')
    expect(panelEl(el).style.left).toBe('48px')
  })

  it('offsetLeft=40：交叉轴右缘按带右缘 800 判定（780 ≤ 792 不提前翻转 end）', () => {
    const el = mount({ value: '#ff0000', placement: 'bottom-start' })
    setRect(trigger(el), { left: 580, top: 200, right: 680, bottom: 232, width: 100, height: 32 })
    setRect(panelEl(el), { width: 200, height: 150 })
    open(el)
    // 旧按宽 760 判 780 > 752 误翻 end、再按高 380 翻成 top-end；带右缘 800 / 带底 500 下保持 bottom-start（left=580）
    expect(panelEl(el).getAttribute('data-placement')).toBe('bottom-start')
    expect(panelEl(el).style.left).toBe('580px')
  })

  it('offsetTop 动态推起（键盘）：vv scroll 驱动重定位贴合新带顶 + 8，断连摘除监听', () => {
    const el = mount({ value: '#ff0000' })
    setRect(trigger(el), { left: 100, top: 20, right: 180, bottom: 52, width: 80, height: 32 })
    setRect(panelEl(el), { width: 220, height: 150 })
    open(el)
    expect(panelEl(el).style.top, 'top 初值 56 < 带顶 120 → 夹到 128').toBe('128px')
    expect(vv.listenerCount(), '展开跟随订阅 vv resize + scroll').toBeGreaterThanOrEqual(2)
    vv.mutate({ offsetTop: 200 }, 'scroll')
    expect(panelEl(el).style.top, '可视带 → [200, 580]，夹到 208').toBe('208px')
    el.remove()
    expect(vv.listenerCount(), '断连必须退订').toBe(0)
  })
})

describe('OASColorPicker RTL 交叉轴对齐（书写方向感知）', () => {
  const originalW = window.innerWidth
  const originalH = window.innerHeight
  let vv: ReturnType<typeof stubVv> | null = null

  beforeEach(() => {
    document.body.innerHTML = ''
    Object.defineProperty(window, 'innerWidth', { value: 800, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 700, configurable: true })
  })

  afterEach(() => {
    document.body.innerHTML = ''
    vv?.restore()
    vv = null
    Object.defineProperty(window, 'innerWidth', { value: originalW, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: originalH, configurable: true })
  })

  const bands: Array<[string, () => void]> = [
    [
      'offsetLeft=40 可视带 [40, 800]',
      () => {
        vv = stubVv()
      },
    ],
    ['offsetLeft=0 布局视口 [0, 800]', () => {}],
  ]

  for (const [label, setup] of bands) {
    it(`RTL ${label}：bottom-start 贴带右缘按右缘对齐不翻`, () => {
      setup()
      const el = mount({ value: '#ff0000', placement: 'bottom-start', dir: 'rtl' })
      setRect(trigger(el), { left: 600, top: 200, right: 700, bottom: 232, width: 100, height: 32 })
      setRect(panelEl(el), { width: 200, height: 150 })
      open(el)
      expect(panelEl(el).style.left, 'RTL start 右缘对齐：700 - 200 = 500').toBe('500px')
    })

    it(`RTL ${label}：bottom-start 左缘溢出 → 翻 bottom-end（左缘对齐）`, () => {
      setup()
      const el = mount({ value: '#ff0000', placement: 'bottom-start', dir: 'rtl' })
      setRect(trigger(el), { left: 100, top: 200, right: 200, bottom: 232, width: 100, height: 32 })
      setRect(panelEl(el), { width: 200, height: 150 })
      open(el)
      expect(panelEl(el).style.left, '翻 end 后左缘对齐触发器左缘').toBe('100px')
    })

    it(`RTL ${label}：bottom-end 贴带左缘按左缘对齐不翻`, () => {
      setup()
      const el = mount({ value: '#ff0000', placement: 'bottom-end', dir: 'rtl' })
      setRect(trigger(el), { left: 100, top: 200, right: 200, bottom: 232, width: 100, height: 32 })
      setRect(panelEl(el), { width: 200, height: 150 })
      open(el)
      expect(panelEl(el).style.left, 'RTL end 左缘对齐触发器左缘').toBe('100px')
    })
  }
})

describe('size 别名等价（color-picker 触发器 CSS）', () => {
  const normCss = (s: string): string => s.replace(/\s+/g, ' ').trim()
  const ruleBodyOf = (rawCss: string, target: string): string => {
    const css = rawCss.replace(/\/\*[\s\S]*?\*\//g, '')
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const sels = (m[1] ?? '').split(',').map(normCss)
      if (sels.includes(normCss(target))) return normCss(m[2] ?? '')
    }
    return ''
  }

  it('small/sm、large/lg 触发器 CSS 规则体一致', () => {
    const el = mount({ size: 'sm' })
    const css = readShadowStyleText(el.shadowRoot!)
    const sFull = ruleBodyOf(css, ":host([size='small']) .trigger")
    expect(sFull).toContain('--oas-control-height-sm')
    expect(ruleBodyOf(css, ":host([size='sm']) .trigger")).toBe(sFull)
    const lFull = ruleBodyOf(css, ":host([size='large']) .trigger")
    expect(lFull).not.toBe('')
    expect(ruleBodyOf(css, ":host([size='lg']) .trigger")).toBe(lFull)
    el.remove()
  })
})
