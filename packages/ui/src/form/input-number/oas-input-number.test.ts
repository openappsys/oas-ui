import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { OASInputNumber } from './index.js'

function mount(attrs: Record<string, string> = {}): OASInputNumber {
  const el = new OASInputNumber()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  document.body.appendChild(el)
  return el
}

function input(el: OASInputNumber): HTMLInputElement {
  return el.shadowRoot!.querySelector('input')!
}

function upBtn(el: OASInputNumber): HTMLButtonElement {
  return el.shadowRoot!.querySelector('button[part="up"]')!
}

function downBtn(el: OASInputNumber): HTMLButtonElement {
  return el.shadowRoot!.querySelector('button[part="down"]')!
}

function clearBtn(el: OASInputNumber): HTMLButtonElement {
  return el.shadowRoot!.querySelector('button[part="clear"]')!
}

function type(el: OASInputNumber, text: string): void {
  const i = input(el)
  i.value = text
  i.dispatchEvent(new Event('input', { bubbles: true }))
}

function commit(el: OASInputNumber): void {
  input(el).dispatchEvent(new Event('change'))
}

describe('OASInputNumber prefix/suffix：遮蔽只读 Element.prefix 的 property 通道', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })
  it('property 写入反射到规范属性 prefix-text/suffix-text（React JSX / Vue 绑定不崩）', () => {
    const el = mount()
    el.prefix = '¥'
    el.suffix = '.00'
    expect(el.getAttribute('prefix-text')).toBe('¥')
    expect(el.getAttribute('suffix-text')).toBe('.00')
    expect(el.prefix).toBe('¥')
    expect(el.suffix).toBe('.00')
    const v = el as unknown as { prefix: string | null; suffix: string | null }
    v.prefix = null
    v.suffix = null
    expect(el.hasAttribute('prefix-text')).toBe(false)
    expect(el.hasAttribute('suffix-text')).toBe(false)
  })
})

describe('OASInputNumber 基础', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('内层为 text 输入 + inputmode=decimal + role=spinbutton（换 text 路线后手动补 aria）', () => {
    const el = mount({ value: '5', min: '0', max: '10' })
    const i = input(el)
    expect(i.type).toBe('text')
    expect(i.getAttribute('inputmode')).toBe('decimal')
    expect(i.getAttribute('role')).toBe('spinbutton')
    expect(i.getAttribute('aria-valuemin')).toBe('0')
    expect(i.getAttribute('aria-valuemax')).toBe('10')
    expect(i.getAttribute('aria-valuenow')).toBe('5')
    expect(i.value).toBe('5')
  })

  it('value 受控同步：外部变更增量更新显示', () => {
    const el = mount({ value: '3' })
    const i = input(el)
    el.setAttribute('value', '7')
    expect(input(el)).toBe(i)
    expect(i.value).toBe('7')
    expect(i.getAttribute('aria-valuenow')).toBe('7')
  })

  it('步进按钮 + 增加、- 减少，触发 oas-change 并写回宿主', () => {
    const el = mount({ value: '5' })
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    upBtn(el).click()
    expect(input(el).value).toBe('6')
    expect(detail).toEqual({ value: 6 })
    expect(el.getAttribute('value')).toBe('6')
    downBtn(el).click()
    expect(input(el).value).toBe('5')
    expect(el.getAttribute('value')).toBe('5')
  })

  it('步进不越界 min/max，边界按钮禁用', () => {
    const el = mount({ value: '9', max: '10' })
    upBtn(el).click()
    upBtn(el).click()
    expect(input(el).value).toBe('10')
    expect(upBtn(el).disabled).toBe(true)
    expect(downBtn(el).disabled).toBe(false)
  })

  it('disabled 时步进按钮与键盘无效', () => {
    const el = mount({ value: '5', disabled: '' })
    upBtn(el).click()
    expect(input(el).value).toBe('5')
    input(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true, bubbles: true }))
    expect(input(el).value).toBe('5')
  })

  it('写回不产生二次事件（受控幂等）', () => {
    const el = mount({ value: '5' })
    let changeCount = 0
    el.addEventListener('oas-change', () => changeCount++)
    type(el, '8')
    commit(el)
    expect(changeCount).toBe(1)
    // change 后紧跟 blur（真实浏览器失焦序列），不重复派发
    input(el).dispatchEvent(new Event('blur'))
    expect(changeCount).toBe(1)
    expect(el.getAttribute('value')).toBe('8')
  })
})

describe('OASInputNumber 空值语义（clearable）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('无 value 时为空值态：显示空、无 aria-valuenow（未填 ≠ 0）', () => {
    const el = mount()
    expect(input(el).value).toBe('')
    expect(input(el).hasAttribute('aria-valuenow')).toBe(false)
  })

  it('value="null" / value="NaN" 防御性归一为空值（oas-form JSON 写回互通）', () => {
    const el = mount({ value: 'null' })
    expect(input(el).value).toBe('')
    el.setAttribute('value', 'NaN')
    expect(input(el).value).toBe('')
  })

  it('clearable：有值显示清除按钮，点击清空并派发 oas-clear + oas-change null', () => {
    const el = mount({ value: '5', clearable: '' })
    const clear = clearBtn(el)
    expect(clear.hidden).toBe(false)
    let changeDetail: unknown
    let clearCount = 0
    el.addEventListener('oas-change', (e: Event) => (changeDetail = (e as CustomEvent).detail))
    el.addEventListener('oas-clear', () => clearCount++)
    clear.click()
    expect(clearCount).toBe(1)
    expect(changeDetail).toEqual({ value: null })
    expect(el.getAttribute('value')).toBe('')
    expect(input(el).value).toBe('')
    expect(input(el).hasAttribute('aria-valuenow')).toBe(false)
    // 清空后按钮隐藏
    expect(clearBtn(el).hidden).toBe(true)
  })

  it('clearable 空值/禁用/只读时清除按钮隐藏', () => {
    const el = mount({ clearable: '' })
    expect(clearBtn(el).hidden).toBe(true)
    el.setAttribute('value', '5')
    expect(clearBtn(el).hidden).toBe(false)
    el.setAttribute('disabled', '')
    expect(clearBtn(el).hidden).toBe(true)
    el.removeAttribute('disabled')
    el.setAttribute('readonly', '')
    expect(clearBtn(el).hidden).toBe(true)
  })

  it('键入空文本失焦提交 null', () => {
    const el = mount({ value: '5', clearable: '' })
    type(el, '')
    commit(el)
    expect(el.getAttribute('value')).toBe('')
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    type(el, '')
    commit(el)
    expect(detail).toEqual({ value: null })
  })

  it('空值步进：无 min 从 0 起，有 min 从 min 起', () => {
    const el = mount({ step: '5' })
    upBtn(el).click()
    expect(input(el).value).toBe('5')

    const el2 = mount({ min: '10', step: '5' })
    upBtn(el2).click()
    expect(input(el2).value).toBe('15')
  })
})

describe('OASInputNumber 键盘与提交', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('ArrowUp / ArrowDown 键盘步进并阻止默认光标移动', () => {
    const el = mount({ value: '5' })
    const i = input(el)
    const up = i.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true, bubbles: true }))
    expect(up).toBe(false) // preventDefault 生效
    expect(i.value).toBe('6')
    i.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true, bubbles: true }))
    expect(i.value).toBe('5')
  })

  it('Enter 提交当前键入值', () => {
    const el = mount({ value: '5' })
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    type(el, '42')
    input(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(detail).toEqual({ value: 42 })
    expect(el.getAttribute('value')).toBe('42')
  })

  it('Esc 还原本次键入（取消路径），不派发事件', () => {
    const el = mount({ value: '5' })
    let changeCount = 0
    el.addEventListener('oas-change', () => changeCount++)
    type(el, '99')
    input(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(input(el).value).toBe('5')
    // 还原后失焦不再派发（值未变）
    input(el).dispatchEvent(new Event('blur'))
    expect(changeCount).toBe(0)
  })

  // M3 回归：无脏值时 Esc 纯空操作，零消费——不吞外层 modal/drawer 的 Esc。
  it('Esc 无脏值时零消费（外层 modal 正常收 Esc）', () => {
    const el = mount({ value: '5' })
    const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    input(el).dispatchEvent(e)
    expect(e.defaultPrevented, '无脏值：不消费 Esc').toBe(false)
    expect(input(el).value, '无脏值显示不变').toBe('5')
  })

  it('Esc 有脏值时消费并还原（真实取消）', () => {
    const el = mount({ value: '5' })
    type(el, '99')
    const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    input(el).dispatchEvent(e)
    expect(e.defaultPrevented, '有脏值真实还原才消费').toBe(true)
    expect(input(el).value, '还原为已提交值').toBe('5')
  })

  // IME 守卫回归：组合态 Esc 是「取消组词」不是「取消输入」——脏值在场时同样不还原、
  // 零消费（还原会吞掉用户正在组合的文本，消费会吞掉外层浮层的 Esc）。
  it('Esc 脏值 + isComposing：不还原、零消费（IME 取消组词优先）', () => {
    const el = mount({ value: '5' })
    type(el, '99')
    const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, isComposing: true })
    input(el).dispatchEvent(e)
    expect(e.defaultPrevented, '组合态不消费 Esc').toBe(false)
    expect(input(el).value, '组合中的文本不被还原').toBe('99')
  })

  it('readonly：input 只读、按钮禁用、键盘不步进', () => {
    const el = mount({ value: '5', readonly: '' })
    const i = input(el)
    expect(i.readOnly).toBe(true)
    expect(i.getAttribute('aria-readonly')).toBe('true')
    expect(upBtn(el).disabled).toBe(true)
    expect(downBtn(el).disabled).toBe(true)
    i.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true, bubbles: true }))
    expect(i.value).toBe('5')
  })

  it('placeholder 透传，aria-label 回退链 label > placeholder > 内置文案', () => {
    const el = mount({ placeholder: '请输入数量' })
    expect(input(el).placeholder).toBe('请输入数量')
    expect(input(el).getAttribute('aria-label')).toBe('请输入数量')
    el.setAttribute('label', '商品数量')
    expect(input(el).getAttribute('aria-label')).toBe('商品数量')
    el.removeAttribute('label')
    el.removeAttribute('placeholder')
    expect(input(el).getAttribute('aria-label')).toBe('数字输入框')
  })
})

describe('OASInputNumber 越界与非法输入', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('键入越界临时红显（data-out-of-range），失焦矫正后移除', () => {
    const el = mount({ value: '5', min: '0', max: '100' })
    type(el, '200')
    expect(el.hasAttribute('data-out-of-range')).toBe(true)
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    input(el).dispatchEvent(new Event('blur'))
    expect(el.hasAttribute('data-out-of-range')).toBe(false)
    expect(input(el).value).toBe('100')
    expect(detail).toEqual({ value: 100 })
  })

  it('键入越界不打断逐位输入（失焦才矫正）', () => {
    const el = mount({ value: '5', min: '50', max: '100' })
    // 先输 1（越界下限）再补 00 凑 100
    type(el, '1')
    expect(el.hasAttribute('data-out-of-range')).toBe(true)
    expect(input(el).value).toBe('1') // 不被即时钳制
    type(el, '100')
    expect(input(el).value).toBe('100')
    expect(el.hasAttribute('data-out-of-range')).toBe(false)
  })

  it('非法文本失焦还原为上一个有效值，不派发事件', () => {
    const el = mount({ value: '5' })
    let changeCount = 0
    el.addEventListener('oas-change', () => changeCount++)
    type(el, 'abc')
    expect(input(el).value).toBe('abc') // 键入过程容忍
    input(el).dispatchEvent(new Event('blur'))
    expect(input(el).value).toBe('5')
    expect(changeCount).toBe(0)
    expect(el.getAttribute('value')).toBe('5')
  })

  it('step-strictly：提交时吸附最近的 step 倍数', () => {
    const el = mount({ step: '5', 'step-strictly': '' })
    type(el, '3')
    commit(el)
    expect(el.getAttribute('value')).toBe('5')

    const el2 = mount({ step: '5', 'step-strictly': '' })
    type(el2, '2')
    commit(el2)
    expect(el2.getAttribute('value')).toBe('0')

    // 吸附后再钳制
    const el3 = mount({ min: '1', step: '5', 'step-strictly': '' })
    type(el3, '2')
    commit(el3)
    expect(el3.getAttribute('value')).toBe('1')
  })
})

describe('OASInputNumber 格式化（声明式 + 函数式）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('grouping 千分位显示，解析时剥离分组符', () => {
    const el = mount({ value: '1234567', grouping: '' })
    const expected = new Intl.NumberFormat(undefined, { useGrouping: true }).format(1234567)
    expect(input(el).value).toBe(expected)

    type(el, expected)
    commit(el)
    expect(el.getAttribute('value')).toBe('1234567')
    expect(input(el).value).toBe(expected) // 提交后回显格式化
  })

  it('format=currency:USD 货币显示（含 aria-valuetext）', () => {
    const el = mount({ value: '1234.5', format: 'currency:USD' })
    const expected = new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: 'USD',
    }).format(1234.5)
    expect(input(el).value).toBe(expected)
    expect(input(el).getAttribute('aria-valuetext')).toBe(expected)
    type(el, expected)
    commit(el)
    expect(el.getAttribute('value')).toBe('1234.5')
  })

  it('format=percent 比率语义：0.15 显示 15%，键入 20 提交 0.2', () => {
    const el = mount({ value: '0.15', format: 'percent' })
    expect(input(el).value).toBe(new Intl.NumberFormat(undefined, { style: 'percent' }).format(0.15))
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    type(el, '20')
    commit(el)
    expect(detail).toEqual({ value: 0.2 })
    expect(el.getAttribute('value')).toBe('0.2')
  })

  it('precision 同时控制显示小数位：1.5 显示 1.50', () => {
    const el = mount({ value: '1.5', precision: '2' })
    const expected = new Intl.NumberFormat(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(1.5)
    expect(input(el).value).toBe(expected)
  })

  it('函数式 formatter/parser property：优先于声明式', () => {
    const el = mount({ value: '5', grouping: '' })
    el.formatter = (v) => `€${v}`
    el.parser = (s) => Number(s.replace('€', ''))
    expect(input(el).value).toBe('€5')
    type(el, '€9')
    commit(el)
    expect(el.getAttribute('value')).toBe('9')
    expect(input(el).value).toBe('€9')
    expect(input(el).getAttribute('aria-valuetext')).toBe('€9')
  })

  it('formatter 返回非法值防御性回退数字串', () => {
    const el = mount({ value: '5' })
    el.formatter = () => undefined as unknown as string
    expect(input(el).value).toBe('5')
  })

  it('parser 抛异常按非法输入处理（失焦还原）', () => {
    const el = mount({ value: '5' })
    el.parser = () => {
      throw new Error('bad')
    }
    type(el, '9')
    commit(el)
    expect(input(el).value).toBe('5')
    expect(el.getAttribute('value')).toBe('5')
  })
})

describe('OASInputNumber prefix / suffix', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('prefix / suffix 属性渲染为内嵌文案', () => {
    const el = mount({ value: '1280', prefix: '$', suffix: '.00' })
    expect(el.shadowRoot!.querySelector('[part="prefix"]')!.textContent).toBe('$')
    expect(el.shadowRoot!.querySelector('[part="suffix"]')!.textContent).toBe('.00')
    expect(input(el).value).toBe('1280')
  })

  it('prefix / suffix 同名插槽覆盖属性文案，空态隐藏', () => {
    const el = mount({ prefix: 'x' })
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="prefix"]')!.hidden).toBe(false)
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="suffix"]')!.hidden).toBe(true)

    el.innerHTML = '<span slot="prefix">¥</span>'
    const slot = el.shadowRoot!.querySelector('slot[name="prefix"]') as HTMLSlotElement
    slot.dispatchEvent(new Event('slotchange'))
    const prefixEl = el.shadowRoot!.querySelector<HTMLElement>('[part="prefix"]')!
    expect(prefixEl.hidden).toBe(false)
    expect(slot.assignedNodes().length).toBe(1)
  })

  it('prefix-text 渲染且遗留 prefix 迁移（不再被 Vue 劫持）', () => {
    const el = mount({ 'prefix-text': '¥' })
    expect(el.shadowRoot!.querySelector('[part="prefix"]')!.textContent).toContain('¥')
    expect(el.getAttribute('prefix-text')).toBe('¥')
    // 遗留 prefix 在首帧 update 迁移到 prefix-text
    const legacy = mount({ prefix: '$' })
    expect(legacy.getAttribute('prefix-text')).toBe('$')
    expect(legacy.getAttribute('prefix')).toBeNull()
    expect(legacy.shadowRoot!.querySelector('[part="prefix"]')!.textContent).toContain('$')
  })
})

describe('OASInputNumber controls 显隐与位置', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('controls="false" 隐藏步进按钮，键盘仍可步进', () => {
    const el = mount({ value: '5', controls: 'false' })
    const css = el.shadowRoot!.querySelector('style')!.textContent ?? ''
    expect(css).toContain(":host([controls='false']) .controls")
    expect(css).toContain('display: none')
    // 隐藏后键盘箭头仍可用（属性只管视觉）
    input(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true, bubbles: true }))
    expect(input(el).value).toBe('6')
  })

  it('controls-position=both 切换两侧 +/- 形态（CSS 规则存在性）', () => {
    const el = mount({ value: '5', 'controls-position': 'both' })
    const css = el.shadowRoot!.querySelector('style')!.textContent ?? ''
    expect(css).toContain(":host([controls-position='both'])")
    expect(css).toContain('display: contents')
    // both 形态下 +/- 图标显示、chevron 隐藏
    expect(css).toContain('.icon-sign')
    expect(css).toContain('.icon-chevron')
    // 步进仍工作
    upBtn(el).click()
    expect(input(el).value).toBe('6')
  })

  it('非法 controls-position 值不崩溃（回落 right 形态）', () => {
    const el = mount({ value: '5', 'controls-position': 'diagonal' })
    expect(input(el).value).toBe('5')
    upBtn(el).click()
    expect(input(el).value).toBe('6')
  })
})

describe('OASInputNumber size / status / readonly 样式', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('size 三档走控件高度 token（CSS 规则存在性，无硬编码色值）', () => {
    const el = mount({ value: '5' })
    const css = el.shadowRoot!.querySelector('style')!.textContent ?? ''
    expect(css).toContain(":host([size='sm'])")
    expect(css).toContain(': var(--oas-control-height-sm)')
    expect(css).toContain(":host([size='lg'])")
    expect(css).toContain(': var(--oas-control-height-lg)')
    // 属性变化不崩溃
    el.setAttribute('size', 'sm')
    el.setAttribute('size', 'lg')
    expect(input(el).value).toBe('5')
  })

  it('status 三态边框走语义 token（error/warning/success）', () => {
    const el = mount({ value: '5' })
    const css = el.shadowRoot!.querySelector('style')!.textContent ?? ''
    expect(css).toContain(":host([status='error']) input")
    expect(css).toContain(":host([status='warning']) input")
    expect(css).toContain(":host([status='success']) input")
    expect(css).toContain('var(--oas-color-danger)')
    expect(css).toContain('var(--oas-color-warning)')
    expect(css).toContain('var(--oas-color-success)')
    el.setAttribute('status', 'error')
    el.setAttribute('status', 'warning')
    el.setAttribute('status', 'success')
    expect(input(el).value).toBe('5')
  })

  it('data-out-of-range 越界红显样式走 danger token', () => {
    const el = mount()
    const css = el.shadowRoot!.querySelector('style')!.textContent ?? ''
    expect(css).toContain(':host([data-out-of-range])')
    expect(css).toContain('var(--oas-color-danger)')
  })

  it('disabled 注入镜像 data-disabled 到宿主', () => {
    const el = mount({ value: '5', disabled: '' })
    expect(el.hasAttribute('data-disabled')).toBe(true)
    el.removeAttribute('disabled')
    expect(el.hasAttribute('data-disabled')).toBe(false)
  })
})

describe('OASInputNumber 长按连击', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  it('按住 800ms 后每 100ms 连击，松手停止', () => {
    const el = mount({ value: '0' })
    const btn = upBtn(el)
    btn.dispatchEvent(new Event('pointerdown'))
    // 未到 800ms 不连击（此时仅等待，步进由 release 后的 click 承担）
    vi.advanceTimersByTime(799)
    expect(input(el).value).toBe('0')
    vi.advanceTimersByTime(1) // 800ms：连击启动
    vi.advanceTimersByTime(100)
    expect(input(el).value).toBe('1')
    vi.advanceTimersByTime(300)
    expect(input(el).value).toBe('4')
    btn.dispatchEvent(new Event('pointerup'))
    vi.advanceTimersByTime(1000)
    expect(input(el).value).toBe('4')
    // 松手后的 click 正常步进一次（快速点击路径）
    btn.click()
    expect(input(el).value).toBe('5')
  })

  it('断连清理连击计时器', () => {
    const el = mount({ value: '0' })
    const btn = upBtn(el)
    btn.dispatchEvent(new Event('pointerdown'))
    vi.advanceTimersByTime(900)
    el.remove()
    vi.advanceTimersByTime(1000)
    expect(input(el).value).toBe('1') // 断连后不再步进
  })

  it('disabled / readonly 不启动连击', () => {
    const el = mount({ value: '0', readonly: '' })
    const btn = upBtn(el)
    btn.dispatchEvent(new Event('pointerdown'))
    vi.advanceTimersByTime(2000)
    expect(input(el).value).toBe('0')
  })
})

describe('OASInputNumber 滚轮步进', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('wheel 属性 + 聚焦时滚轮步进并阻止页面滚动', () => {
    const el = mount({ value: '5', wheel: '' })
    el.focus()
    const down = input(el).dispatchEvent(new WheelEvent('wheel', { deltaY: 120, cancelable: true, bubbles: true }))
    expect(down).toBe(false) // preventDefault 生效
    expect(input(el).value).toBe('4')
    input(el).dispatchEvent(new WheelEvent('wheel', { deltaY: -120, cancelable: true, bubbles: true }))
    expect(input(el).value).toBe('5')
  })

  it('未设 wheel 属性时滚轮不劫持（默认不 preventDefault）', () => {
    const el = mount({ value: '5' })
    el.focus()
    const notPrevented = input(el).dispatchEvent(
      new WheelEvent('wheel', { deltaY: 120, cancelable: true, bubbles: true }),
    )
    expect(notPrevented).toBe(true)
    expect(input(el).value).toBe('5')
  })

  it('wheel 未聚焦时不步进', () => {
    const el = mount({ value: '5', wheel: '' })
    // 不 focus
    input(el).dispatchEvent(new WheelEvent('wheel', { deltaY: 120, cancelable: true, bubbles: true }))
    expect(input(el).value).toBe('5')
  })
})

describe('OASInputNumber focus 委托与水合结构', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('host.focus() 委托到 shadow 内主输入', () => {
    const el = new OASInputNumber()
    document.body.appendChild(el)
    el.focus()
    expect(el.shadowRoot!.activeElement).toBe(el.shadowRoot!.querySelector('input'))
  })

  it('hydrate 接管结构指纹：主输入与步进按钮存在', () => {
    const el = new OASInputNumber()
    document.body.appendChild(el)
    // SSR 水合路径由 form/ssr-hydrate.test.ts 覆盖；此处校验 render 后结构稳定
    expect(el.shadowRoot!.querySelectorAll('input[part="input"]').length).toBe(1)
    expect(el.shadowRoot!.querySelectorAll('button[part="up"]').length).toBe(1)
    expect(el.shadowRoot!.querySelectorAll('button[part="down"]').length).toBe(1)
  })
})

describe('OASInputNumber form-associated（原生表单集成）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  const fakeInternals = (el: OASInputNumber) => {
    const fake = { setFormValue: vi.fn(), setValidity: vi.fn(), labels: null, form: null }
    ;(el as unknown as { internals_: unknown }).internals_ = fake
    return fake
  }

  it('静态声明 formAssociated = true；无 ElementInternals 环境下 labels/form 为 null（静默降级）', () => {
    expect((OASInputNumber as unknown as { formAssociated: boolean }).formAssociated).toBe(true)
    const el = mount({})
    expect(el.labels).toBeNull()
    expect(el.form).toBeNull()
  })

  it('键入 / 受控写入同步原生表单数据（提交制只约束事件派发，FormData 走实时解析值）', () => {
    const el = mount({ value: '5', name: 'count' })
    const fake = fakeInternals(el)

    // 键入（不提交）：FormData 反映实时解析值
    type(el, '9')
    expect(fake.setFormValue).toHaveBeenLastCalledWith('9')

    // 受控写入：value 属性变更 → update 增量同步
    el.setAttribute('value', '7')
    expect(fake.setFormValue).toHaveBeenLastCalledWith('7')
  })

  it('步进按钮改变值后同步原生表单数据（步进 = 值变化点）', () => {
    const el = mount({ value: '5' })
    const fake = fakeInternals(el)
    upBtn(el).click()
    expect(el.getAttribute('value')).toBe('6')
    expect(fake.setFormValue).toHaveBeenLastCalledWith('6')
  })

  it('空值与非法键入同步空串（对齐原生 badInput 语义，不出现 "NaN" 字面量）', () => {
    const el = mount({ value: '5', clearable: '' })
    const fake = fakeInternals(el)

    // 清除按钮 → 空值态 → FormData ''
    clearBtn(el).click()
    expect(fake.setFormValue).toHaveBeenLastCalledWith('')

    // 非法键入 → '' 而非 'NaN'
    type(el, 'abc')
    expect(fake.setFormValue).toHaveBeenLastCalledWith('')
  })

  it('required 校验链：空值 valueMissing、有值恢复；required 属性运行时增删即时生效', () => {
    const el = mount({ name: 'count', required: '' })
    const fake = fakeInternals(el)

    // 有值 → 合法（mount 时的初始同步发生在注入 fake 之前，从键入开始观察）
    type(el, '9')
    expect(fake.setValidity).toHaveBeenLastCalledWith({})

    // 键入清空 → 实时值为空 → valueMissing（message 走 translator，断言不限文案；基类三参调用）
    type(el, '')
    expect(fake.setValidity).toHaveBeenLastCalledWith({ valueMissing: true }, expect.any(String), undefined)

    // 受控写入有值 → 恢复合法
    el.setAttribute('value', '3')
    expect(fake.setValidity).toHaveBeenLastCalledWith({})

    // 运行时移除 required（observedAttributes 已含）→ 空值也合法
    el.removeAttribute('required')
    expect(fake.setValidity).toHaveBeenLastCalledWith({})
  })

  it('formResetCallback：恢复 value 属性初始值并重同步，不派发事件', () => {
    const el = mount({ value: '5', name: 'count' })
    const fake = fakeInternals(el)
    let changeCount = 0
    el.addEventListener('oas-change', () => changeCount++)

    type(el, '9')
    expect(input(el).value).toBe('9')
    el.formResetCallback()
    expect(input(el).value).toBe('5')
    expect(el.getAttribute('value')).toBe('5')
    expect(fake.setFormValue).toHaveBeenLastCalledWith('5')
    expect(changeCount, 'reset 不派发 oas-change（与原生一致）').toBe(0)
  })

  it('formDisabledCallback：表单链路禁用并入（不回写 disabled 属性防自锁），解除后恢复', () => {
    const el = mount({})
    el.formDisabledCallback(true)
    expect(el.hasAttribute('disabled'), '不回写 disabled 属性（自锁防线）').toBe(false)
    expect(input(el).disabled).toBe(true)
    expect(el.hasAttribute('data-disabled')).toBe(true)
    expect(upBtn(el).disabled).toBe(true)
    el.formDisabledCallback(false)
    expect(input(el).disabled).toBe(false)
    expect(el.hasAttribute('data-disabled')).toBe(false)
  })

  it('label 点击（派到宿主的 click）聚焦 shadow 内真实 input；点击内层不再重复聚焦', () => {
    const el = mount({})
    const spy = vi.spyOn(input(el), 'focus')
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(spy).toHaveBeenCalledTimes(1)
    spy.mockClear()
    input(el).dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(spy).not.toHaveBeenCalled()
  })

  it('focus() 转到 shadow 内真实 input', () => {
    const el = mount({})
    const spy = vi.spyOn(input(el), 'focus')
    el.focus()
    expect(spy).toHaveBeenCalledTimes(1)
  })
})

// ---- 能力缺口 P1：oas-focus / oas-blur / oas-input 事件组（对齐 input 既有契约） ----

describe('OASInputNumber focus / blur / input 事件组（能力缺口 P1）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('内层 input 聚焦派发 oas-focus，detail 携带当前已提交值（number）', () => {
    const el = mount({ value: '5' })
    let detail: unknown
    el.addEventListener('oas-focus', (e: Event) => (detail = (e as CustomEvent).detail))
    input(el).dispatchEvent(new FocusEvent('focus'))
    expect(detail).toEqual({ value: 5 })
  })

  it('空值聚焦派发 oas-focus，detail.value 为 null（未填 ≠ 0）', () => {
    const el = mount({})
    let detail: unknown
    el.addEventListener('oas-focus', (e: Event) => (detail = (e as CustomEvent).detail))
    input(el).dispatchEvent(new FocusEvent('focus'))
    expect(detail).toEqual({ value: null })
  })

  it('键入派发 oas-input，detail 携带当前显示文本（string，未提交语义），不写回受控值', () => {
    const el = mount({ value: '5' })
    const details: unknown[] = []
    el.addEventListener('oas-input', (e: Event) => details.push((e as CustomEvent).detail))
    input(el).value = '57'
    input(el).dispatchEvent(new Event('input', { bubbles: true }))
    expect(details).toEqual([{ value: '57' }])
    expect(el.getAttribute('value')).toBe('5')
  })

  it('失焦派发 oas-blur：change 先提交，blur detail 携带提交后的新值', () => {
    const el = mount({ value: '5' })
    const details: unknown[] = []
    el.addEventListener('oas-blur', (e: Event) => details.push((e as CustomEvent).detail))
    type(el, '9')
    input(el).dispatchEvent(new FocusEvent('blur'))
    expect(details).toEqual([{ value: 9 }])
    expect(el.getAttribute('value')).toBe('9')
  })

  it('formatter 场景 oas-input 携带显示文本（含格式装饰字符）', () => {
    const el = mount({ value: '1234' })
    el.formatter = (v) => `≈ ${v}`
    let detail: unknown
    el.addEventListener('oas-input', (e: Event) => (detail = (e as CustomEvent).detail))
    input(el).value = '≈ 1234'
    input(el).dispatchEvent(new Event('input', { bubbles: true }))
    expect(detail).toEqual({ value: '≈ 1234' })
  })
})

// ---- 能力缺口 P2：autofocus / decimal-separator / variant / align ----

describe('OASInputNumber P2：autofocus / decimal-separator / variant / align', () => {
  function styleText(el: OASInputNumber): string {
    return el.shadowRoot!.querySelector('style')!.textContent ?? ''
  }

  /** 运行环境默认 locale 的小数分隔符（与组件 Intl 格式化同源） */
  const localeSep = new Intl.NumberFormat(undefined).formatToParts(1.1).find((p) => p.type === 'decimal')?.value ?? '.'

  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('autofocus / decimal-separator / variant / align 进入 observedAttributes', () => {
    for (const name of ['autofocus', 'decimal-separator', 'variant', 'align']) {
      expect(OASInputNumber.observedAttributes).toContain(name)
    }
  })

  it('autofocus：挂载后聚焦内层 input（queueMicrotask 转发）', async () => {
    const el = mount({ autofocus: '' })
    await new Promise<void>((r) => queueMicrotask(() => r()))
    expect(el.shadowRoot!.activeElement).toBe(input(el))
  })

  it('无 autofocus 时不抢焦点', async () => {
    const el = mount()
    await new Promise<void>((r) => queueMicrotask(() => r()))
    expect(el.shadowRoot!.activeElement).not.toBe(input(el))
  })

  it('decimal-separator 显式设置为逗号：显示与键入均按该分隔符', () => {
    const el = mount({ value: '1.5', 'decimal-separator': ',' })
    expect(input(el).value).toBe('1,5')
    expect(input(el).getAttribute('aria-valuetext')).toBe('1,5')
    type(el, '2,5')
    commit(el)
    expect(el.getAttribute('value')).toBe('2.5')
    expect(input(el).value).toBe('2,5')
  })

  it('decimal-separator 缺省为 locale 感知的小数分隔符', () => {
    const el = mount({ value: '1.5' })
    expect(input(el).value).toBe(String(1.5).split('.').join(localeSep))
  })

  it('decimal-separator 移除后回落 locale 默认', () => {
    const el = mount({ value: '1.5', 'decimal-separator': ',' })
    expect(input(el).value).toBe('1,5')
    el.removeAttribute('decimal-separator')
    expect(input(el).value).toBe(String(1.5).split('.').join(localeSep))
  })

  it('grouping + 自定义 decimal-separator：Intl 分组显示按配置替换小数点', () => {
    const el = mount({ value: '1234.5', grouping: '', 'decimal-separator': ',' })
    const intl = new Intl.NumberFormat(undefined, { useGrouping: true }).format(1234.5)
    expect(input(el).value).toBe(intl.split(localeSep).join(','))
  })

  it('variant 未设置时不镜像 data-variant（默认 outlined 走基础样式，SSR 属性序列零扰动）', () => {
    const el = mount({ value: '5' })
    expect(el.hasAttribute('data-variant')).toBe(false)
  })

  it('variant=filled/borderless 镜像，非法值回落 outlined', () => {
    const el = mount({ value: '5', variant: 'filled' })
    expect(el.getAttribute('data-variant')).toBe('filled')
    el.setAttribute('variant', 'borderless')
    expect(el.getAttribute('data-variant')).toBe('borderless')
    el.setAttribute('variant', 'fancy')
    expect(el.getAttribute('data-variant')).toBe('outlined')
    el.removeAttribute('variant')
    expect(el.hasAttribute('data-variant')).toBe(false)
  })

  it('variant 形态样式规则存在（filled/borderless）', () => {
    const css = styleText(mount())
    expect(css).toContain("[data-variant='filled']")
    expect(css).toContain("[data-variant='borderless']")
  })

  it('align 未设置时不镜像 data-align（浏览器默认 start）；center/right 切换，非法回落 left', () => {
    const el = mount({ value: '5' })
    expect(el.hasAttribute('data-align')).toBe(false)
    el.setAttribute('align', 'center')
    expect(el.getAttribute('data-align')).toBe('center')
    el.setAttribute('align', 'right')
    expect(el.getAttribute('data-align')).toBe('right')
    el.setAttribute('align', 'middle')
    expect(el.getAttribute('data-align')).toBe('left')
    el.removeAttribute('align')
    expect(el.hasAttribute('data-align')).toBe(false)
  })

  it('align 走逻辑 text-align（left→start / right→end，RTL 安全无物理 left/right）', () => {
    const css = styleText(mount())
    expect(css).toMatch(/\[data-align='left'\]\)\s*input\s*\{[^}]*text-align:\s*start/)
    expect(css).toMatch(/\[data-align='right'\]\)\s*input\s*\{[^}]*text-align:\s*end/)
    expect(css).not.toMatch(/text-align:\s*(left|right)\b/)
  })
})

describe('OASInputNumber value property（公开读/写通道）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('get value 返回当前值（初值 → 键入后为实时解析值，等价 getFormValue 语义）', () => {
    const el = mount({ value: '5' })
    expect(el.value).toBe('5')
    type(el, '42')
    expect(el.value).toBe('42')
  })

  it('set value 写入受控属性并强制回显内部控件，不派发事件', () => {
    const el = mount({ value: '' })
    let fired = 0
    el.addEventListener('oas-input', () => fired++)
    el.addEventListener('oas-change', () => fired++)
    el.value = '42'
    expect(el.getAttribute('value')).toBe('42')
    expect(input(el).value).toBe('42')
    expect(el.value).toBe('42')
    expect(fired).toBe(0)
  })

  it('set value 在属性同值（用户键入未提交）时仍强制回显内部控件', () => {
    const el = mount({ value: '5' })
    type(el, '99')
    expect(input(el).value).toBe('99')
    el.value = '5'
    expect(input(el).value).toBe('5')
    expect(el.value).toBe('5')
  })

  it("'value' in el === true（访问器在原型上、非实例 expando）", () => {
    const el = mount()
    expect('value' in el).toBe(true)
    expect(Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')).toBeDefined()
    el.value = '7'
    expect(Object.hasOwn(el, 'value')).toBe(false)
  })
})

describe('OASInputNumber 数值 scrub（数字区像素锚定计步）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function pointer(type: string, x: number, id = 1, mods: { shift?: boolean; alt?: boolean } = {}): PointerEvent {
    return new PointerEvent(type, {
      clientX: x,
      pointerId: id,
      bubbles: true,
      cancelable: true,
      shiftKey: !!mods.shift,
      altKey: !!mods.alt,
    })
  }

  function scrub(el: OASInputNumber, fromX: number, toX: number, mods?: { shift?: boolean; alt?: boolean }): void {
    input(el).dispatchEvent(pointer('pointerdown', fromX))
    window.dispatchEvent(pointer('pointermove', toX, 1, mods))
    window.dispatchEvent(pointer('pointerup', toX, 1, mods))
  }

  it('横移每 4px 计一步：拖 +16px（step=1）→ 值 +4，松手提交（value 写回 + oas-change）', () => {
    const el = mount({ value: '5' })
    const changes: unknown[] = []
    el.addEventListener('oas-change', (e) => changes.push((e as CustomEvent).detail.value))
    scrub(el, 100, 116)
    expect(input(el).value).toBe('9')
    expect(el.getAttribute('value')).toBe('9')
    expect(changes).toEqual([9])
  })

  it('拖动过程派发 oas-input（对齐键入语义，detail.value 为显示文本）', () => {
    const el = mount({ value: '5' })
    const inputs: unknown[] = []
    el.addEventListener('oas-input', (e) => inputs.push((e as CustomEvent).detail.value))
    input(el).dispatchEvent(pointer('pointerdown', 100))
    window.dispatchEvent(pointer('pointermove', 112))
    expect(inputs.length, '单次 pointermove 派发一次 oas-input').toBe(1)
    expect(inputs.at(-1)).toBe('8')
    window.dispatchEvent(pointer('pointerup', 112))
  })

  it('位移不足 4px 不激活：普通点击（值不变、无事件）', () => {
    const el = mount({ value: '5' })
    let fired = 0
    el.addEventListener('oas-input', () => fired++)
    el.addEventListener('oas-change', () => fired++)
    scrub(el, 100, 102)
    expect(el.value).toBe('5')
    expect(fired).toBe(0)
  })

  it('拖回锚点精确恢复基准值，松手不派发 change', () => {
    const el = mount({ value: '5' })
    let changed = 0
    el.addEventListener('oas-change', () => changed++)
    input(el).dispatchEvent(pointer('pointerdown', 100))
    window.dispatchEvent(pointer('pointermove', 120))
    window.dispatchEvent(pointer('pointermove', 100))
    window.dispatchEvent(pointer('pointerup', 100))
    expect(el.value).toBe('5')
    expect(changed).toBe(0)
  })

  it('Shift 精调（×0.2）：20px = 5 步 × 0.2 = +1', () => {
    const el = mount({ value: '5', step: '1' })
    scrub(el, 100, 120, { shift: true })
    expect(el.value).toBe('6')
  })

  it('小数 step 无 precision：浮点尾巴自动收敛（显示文本与提交值都是 0.3，非 0.30000000000000004）', () => {
    const el = mount({ value: '0', step: '0.1' })
    scrub(el, 100, 112) // 12px = 3 步 × 0.1
    expect(input(el).value).toBe('0.3')
    expect(el.value).toBe('0.3')
  })

  it('min/max 夹取 + step 语义缩放', () => {
    const el = mount({ value: '90', min: '0', max: '100', step: '5' })
    scrub(el, 100, 120)
    expect(el.value).toBe('100')
  })

  it('scrub 中输入框带 data-scrubbing，松手移除', () => {
    const el = mount({ value: '5' })
    const i = input(el)
    i.dispatchEvent(pointer('pointerdown', 100))
    window.dispatchEvent(pointer('pointermove', 116))
    expect(i.hasAttribute('data-scrubbing')).toBe(true)
    window.dispatchEvent(pointer('pointerup', 116))
    expect(i.hasAttribute('data-scrubbing')).toBe(false)
  })

  it('scrub="false" 显式关闭', () => {
    const el = mount({ value: '5', scrub: 'false' })
    scrub(el, 100, 120)
    expect(el.value).toBe('5')
  })

  it('disabled / readonly 下 scrub 无效', () => {
    const a = mount({ value: '5', disabled: '' })
    scrub(a, 100, 120)
    expect(a.value).toBe('5')
    const b = mount({ value: '5', readonly: '' })
    scrub(b, 100, 120)
    expect(b.value).toBe('5')
  })

  it('空值 scrub 从 min（有 min）起步；precision 参与修约', () => {
    const el = mount({ min: '0', max: '10', precision: '1' })
    scrub(el, 100, 112)
    expect(el.value).toBe('3')
  })

  it('CSS：touch-action 放行纵向滚动 + scrub 态 ew-resize 光标（防触屏水平拖动冲突）', () => {
    const el = mount()
    const css = el.shadowRoot!.querySelector('style')!.textContent!
    expect(css).toMatch(/input\s*{[^}]*touch-action:\s*pan-y/)
    expect(css).toMatch(/input\[data-scrubbing\]\s*{[^}]*cursor:\s*ew-resize/)
  })
})

// ===== 属性-方法撞名回归（observedAttributes 的 camelCase 与原型方法同名） =====
//
// 机制：宿主框架按 camelCase 做 property 桥接或用户 JS 写 `el.xxx = ...` 会在实例上
// 建自有属性遮蔽原型同名方法，组件内部 `this.xxx()` 随后抛 TypeError。
// 私有方法已改名（decimalSeparator → decimalSeparatorValue）。
describe('OASInputNumber 属性-方法撞名回归', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('property 写入 decimalSeparator 后格式化与提交路径不抛错', () => {
    const el = mount({ value: '1.5' })
    ;(el as unknown as Record<string, unknown>).decimalSeparator = '#'
    expect(() => el.setAttribute('decimal-separator', ',')).not.toThrow()
    expect(input(el).value).toBe('1,5')
    type(el, '2,5')
    expect(() => commit(el)).not.toThrow()
    expect(el.getAttribute('value')).toBe('2.5')
  })
})
