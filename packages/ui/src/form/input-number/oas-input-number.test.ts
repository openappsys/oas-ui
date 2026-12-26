import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { OASInputNumber } from './index.js'
import { setLocale } from '@oas-ui/i18n'
import '@oas-ui/i18n'
// de 语言包按文件显式引入（setLocale 传 Locale 对象自动注册），测试全局 locale 链路
import de from '@oas-ui/i18n/de'

import { readShadowStyleText } from '@oas-ui/core/styles'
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

describe('OASInputNumber 浮点步进/吸附精确收敛', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('步进按钮 0.1 + step 0.2 → attribute/property/回显均精确 0.3（无二进制浮点残渣）', () => {
    const el = mount({ value: '0.1', step: '0.2' })
    let detail: { value: number } | undefined
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    upBtn(el).click()
    expect(el.getAttribute('value')).toBe('0.3')
    expect(el.value).toBe('0.3')
    expect(input(el).value).toBe('0.3')
    expect(detail).toEqual({ value: 0.3 })
  })

  it('步进按钮 0.3 − step 0.1 → 0.2（无 0.19999999999999998）', () => {
    const el = mount({ value: '0.3', step: '0.1' })
    downBtn(el).click()
    expect(el.getAttribute('value')).toBe('0.2')
    expect(input(el).value).toBe('0.2')
  })

  it('键盘 ArrowUp 走同一收敛路径：0.1 + 0.2 → 0.3', () => {
    const el = mount({ value: '0.1', step: '0.2' })
    input(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true, bubbles: true }))
    expect(el.getAttribute('value')).toBe('0.3')
    expect(input(el).value).toBe('0.3')
  })

  it('step-strictly 以 min 为吸附基点：0.42 → 0.45（按基点网格对齐，非 0 基点的 0.4）', () => {
    const el = mount({ min: '0.35', max: '2', step: '0.1', 'step-strictly': '' })
    type(el, '0.42')
    commit(el)
    expect(el.getAttribute('value')).toBe('0.45')
    expect(input(el).value).toBe('0.45')
  })

  it('step-strictly 以 min 为吸附基点：0.68 → 0.65（min+3×step 无浮点尾差）', () => {
    const el = mount({ min: '0.35', max: '2', step: '0.1', 'step-strictly': '' })
    type(el, '0.68')
    commit(el)
    expect(el.getAttribute('value')).toBe('0.65')
    expect(input(el).value).toBe('0.65')
  })

  it('step-strictly 无 min（基点 0）：0.7 → 0.7（无 0.7000000000000001）', () => {
    const el = mount({ step: '0.1', 'step-strictly': '' })
    type(el, '0.7')
    commit(el)
    expect(el.getAttribute('value')).toBe('0.7')
    expect(input(el).value).toBe('0.7')
  })

  it('step-strictly 负 min 基点：min=-1.2 step=0.3 输入 0 → 0（基点 + 4×step 精确归位）', () => {
    const el = mount({ min: '-1.2', step: '0.3', 'step-strictly': '' })
    type(el, '0')
    commit(el)
    expect(el.getAttribute('value')).toBe('0')
    expect(input(el).value).toBe('0')
  })

  it('科学计数法小数位：step="1e-7" 从 0.1 步进一次 → 0.1000001（指数形式的小数位参与残渣收敛）', () => {
    const el = mount({ value: '0.1', step: '1e-7' })
    upBtn(el).click()
    expect(el.getAttribute('value')).toBe('0.1000001')
    expect(input(el).value).toBe('0.1000001')
  })

  it('科学计数法小数位护栏：step="1e-7" 从 0 连步 3 次 → 3e-7（指数形式解析不得回退）', () => {
    const el = mount({ value: '0', step: '1e-7' })
    upBtn(el).click()
    upBtn(el).click()
    upBtn(el).click()
    expect(el.getAttribute('value')).toBe('3e-7')
    expect(input(el).value).toBe('3e-7')
  })

  it('未开 step-strictly：手动键入 0.1234567890123456 失焦原样提交（步进修约不波及用户键入精度）', () => {
    const el = mount({ step: '0.1' })
    type(el, '0.1234567890123456')
    commit(el)
    expect(el.getAttribute('value')).toBe('0.1234567890123456')
    expect(input(el).value).toBe('0.1234567890123456')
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
    const expected = new Intl.NumberFormat('zh-CN', { useGrouping: true }).format(1234567)
    expect(input(el).value).toBe(expected)

    type(el, expected)
    commit(el)
    expect(el.getAttribute('value')).toBe('1234567')
    expect(input(el).value).toBe(expected) // 提交后回显格式化
  })

  it('format=currency:USD 货币显示（含 aria-valuetext）', () => {
    const el = mount({ value: '1234.5', format: 'currency:USD' })
    const expected = new Intl.NumberFormat('zh-CN', {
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
    expect(input(el).value).toBe(new Intl.NumberFormat('zh-CN', { style: 'percent' }).format(0.15))
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    type(el, '20')
    commit(el)
    expect(detail).toEqual({ value: 0.2 })
    expect(el.getAttribute('value')).toBe('0.2')
  })

  it('precision 同时控制显示小数位：1.5 显示 1.50', () => {
    const el = mount({ value: '1.5', precision: '2' })
    const expected = new Intl.NumberFormat('zh-CN', {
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
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toContain(":host([controls='false']) .controls")
    expect(css).toContain('display: none')
    // 隐藏后键盘箭头仍可用（属性只管视觉）
    input(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true, bubbles: true }))
    expect(input(el).value).toBe('6')
  })

  it('controls-position=both 切换两侧 +/- 形态（CSS 规则存在性）', () => {
    const el = mount({ value: '5', 'controls-position': 'both' })
    const css = readShadowStyleText(el.shadowRoot!)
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
    const css = readShadowStyleText(el.shadowRoot!)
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
    const css = readShadowStyleText(el.shadowRoot!)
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
    const css = readShadowStyleText(el.shadowRoot!)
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
    return readShadowStyleText(el.shadowRoot!)
  }

  /**
   * 组件默认生效 locale（zh-CN：无自身 locale/provider 时回落全局，测试 setup 固定 zh-CN）
   * 的小数分隔符——不用 `undefined`（宿主默认）：德/法宿主跑单测会误红（I3 复审项）
   */
  const localeSep = new Intl.NumberFormat('zh-CN').formatToParts(1.1).find((p) => p.type === 'decimal')?.value ?? '.'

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
    const intl = new Intl.NumberFormat('zh-CN', { useGrouping: true }).format(1234.5)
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
    const css = readShadowStyleText(el.shadowRoot!)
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

// ===== 生效 locale（resolveElementLocale 链）：自身 locale > config-provider > 全局 =====
//
// 机制：observedAttributes 含 'locale'（运行时切换触发 update）；formatDisplay 用生效
// locale 构造 Intl.NumberFormat——缺省 undefined 时用宿主默认 ICU，SSR 服务端默认
// locale 与浏览器不同即产生失焦回显水合漂移；小数分隔符按规范化 locale 键控缓存
// （曾为进程级单值缓存：多 locale SSR 请求互相污染、同文档双实例互串）。
describe('OASInputNumber 生效 locale（resolveElementLocale 链）', () => {
  /** 挂进指定父元素（config-provider 场景需先挂 provider 再挂组件） */
  function mountIn(parent: HTMLElement, attrs: Record<string, string>): OASInputNumber {
    const el = new OASInputNumber()
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    parent.appendChild(el)
    return el
  }

  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('locale 进 observedAttributes（运行时切换触发增量同步）', () => {
    expect(OASInputNumber.observedAttributes).toContain('locale')
  })

  it('locale="de-DE" + precision + grouping：失焦回显 1.234,50（与 Intl de-DE 同源）', () => {
    const el = mount({ value: '1234.5', precision: '2', grouping: '', locale: 'de-DE' })
    const expected = new Intl.NumberFormat('de-DE', {
      useGrouping: true,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(1234.5)
    expect(expected).toBe('1.234,50')
    expect(input(el).value).toBe(expected)
    expect(input(el).getAttribute('aria-valuetext')).toBe(expected)
  })

  it('locale="de-DE"：键入 2,5 提交 2.5（生效 locale 小数分隔符参与解析）', () => {
    const el = mount({ value: '1', locale: 'de-DE' })
    type(el, '2,5')
    commit(el)
    expect(el.getAttribute('value')).toBe('2.5')
    expect(input(el).value).toBe('2,5')
  })

  it('config-provider locale=de-DE：无自身 locale 的实例按注入 locale 格式化', () => {
    const cp = document.createElement('oas-config-provider')
    cp.setAttribute('locale', 'de-DE')
    document.body.appendChild(cp)
    const el = mountIn(cp, { value: '1234.5', precision: '2', grouping: '' })
    expect(input(el).value).toBe('1.234,50')
  })

  it('自身 locale="en-US" 覆盖 config-provider de-DE', () => {
    const cp = document.createElement('oas-config-provider')
    cp.setAttribute('locale', 'de-DE')
    document.body.appendChild(cp)
    const el = mountIn(cp, { value: '1234.5', precision: '2', grouping: '', locale: 'en-US' })
    expect(input(el).value).toBe('1,234.50')
  })

  it('双实例缓存隔离：de-DE 与 en-US 并存，分隔符与千分位各自正确、互不污染', () => {
    const deEl = mount({ value: '1234.5', precision: '2', grouping: '', locale: 'de-DE' })
    const enEl = mount({ value: '1234.5', precision: '2', grouping: '', locale: 'en-US' })
    expect(input(deEl).value).toBe('1.234,50')
    expect(input(enEl).value).toBe('1,234.50')
    // 后建 de 实例仍正确（旧进程级单值缓存已被 en 实例覆盖为 '.' → 缺陷形态必红）
    const deAgain = mount({ value: '1234.5', precision: '2', grouping: '', locale: 'de-DE' })
    expect(input(deAgain).value).toBe('1.234,50')
  })

  it('运行时 setAttribute("locale", ...)：失焦回显即时切换、不滞留旧格式', () => {
    const el = mount({ value: '1234.5', precision: '2', grouping: '', locale: 'de-DE' })
    expect(input(el).value).toBe('1.234,50')
    el.setAttribute('locale', 'en-US')
    expect(input(el).value).toBe('1,234.50')
    el.setAttribute('locale', 'de-DE')
    expect(input(el).value).toBe('1.234,50')
  })

  it('全局 setLocale 切换：无自身 locale 的实例失焦回显即时刷新（afterEach 恢复全局）', () => {
    setLocale(de)
    const el = mount({ value: '1234.5', precision: '2', grouping: '' })
    expect(input(el).value).toBe('1.234,50')
    setLocale('zh-CN')
    expect(input(el).value).toBe('1,234.50')
  })

  it('非法 locale 标签安全回落全局 locale（不抛 RangeError）', () => {
    const el = mount({ value: '1234.5', precision: '2', grouping: '', locale: 'not_a_locale!' })
    // 非法自身标签被 resolveElementLocale 跳过 → 回落全局 zh-CN：'1,234.50'
    expect(input(el).value).toBe('1,234.50')
  })
})

// ===== 非拉丁数字 locale：显示↔解析闭环 =====
//
// fa / ar-EG / bn 下 Intl.NumberFormat 输出非 ASCII 数字（fa 小数分隔符为 U+066B ٫），
// 解析必须按生效 locale 做数字与分隔符归一（反向映射由 Intl 数字系统动态建立，零硬编码码表），
// 否则显示与提交双向断裂（键入 ۲٫۵ 会被剥成错值）。
describe('OASInputNumber 非拉丁数字 locale：显示↔解析闭环', () => {
  const faOpts: Intl.NumberFormatOptions = {
    useGrouping: true,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }

  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('fa：显示波斯数字 ۱٬۲۳۴٫۵۰；键入 ۲٫۵ 与 ۲,۵ 均提交 2.5', () => {
    const el = mount({ value: '1234.5', precision: '2', grouping: '', locale: 'fa' })
    const expected = new Intl.NumberFormat('fa', faOpts).format(1234.5)
    // 锁死非拉丁形态（防 ICU 静默变化让同源断言恒真）：۱(U+06F1) ٬(U+066C group) ٫(U+066B decimal)
    expect(expected).toBe('\u06F1\u066C\u06F2\u06F3\u06F4\u066B\u06F5\u06F0')
    expect(input(el).value).toBe(expected)
    // 键入 locale 原生小数分隔符 ٫（U+066B）
    type(el, '\u06F2\u066B\u06F5') // ۲٫۵
    commit(el)
    expect(el.getAttribute('value')).toBe('2.5')
    // 键入 ASCII 逗号（物理键盘现实：fa 官方分组符为 U+066C ٬，ASCII 逗号不承担官方职责，作 decimal 输入容错）
    type(el, '\u06F2,\u06F5') // ۲,۵
    commit(el)
    expect(el.getAttribute('value')).toBe('2.5')
  })

  it('fa：显示文本失焦回读解析不失真（۱٬۲۳۴٫۵۰ → 1234.5）', () => {
    const el = mount({ value: '1234.5', precision: '2', grouping: '', locale: 'fa' })
    commit(el)
    expect(el.getAttribute('value')).toBe('1234.5')
    expect(input(el).value).toBe(new Intl.NumberFormat('fa', faOpts).format(1234.5))
  })

  it('ar-EG：显示东阿拉伯数字 ١٬٢٣٤٫٥٠；键入 ٢٫٥ 提交 2.5', () => {
    const el = mount({ value: '1234.5', precision: '2', grouping: '', locale: 'ar-EG' })
    const expected = new Intl.NumberFormat('ar-EG', faOpts).format(1234.5)
    // ١(U+0661) ٢(U+0662) ٣(U+0663) ٤(U+0664) ٥(U+0665) ٠(U+0660)
    expect(expected).toBe('\u0661\u066C\u0662\u0663\u0664\u066B\u0665\u0660')
    expect(input(el).value).toBe(expected)
    type(el, '\u0662\u066B\u0665') // ٢٫٥
    commit(el)
    expect(el.getAttribute('value')).toBe('2.5')
  })

  it('bn：孟加拉数字 + ASCII 分隔（১,২৩৪.৫০）；显示回读与键入 ২.۵ 均正确', () => {
    const el = mount({ value: '1234.5', precision: '2', grouping: '', locale: 'bn' })
    const expected = new Intl.NumberFormat('bn', faOpts).format(1234.5)
    // ১(U+09E7) ২(U+09E8) ৩(U+09E9) ৪(U+09EA) ৫(U+09EB) ০(U+09E6)；bn 分隔符为 ASCII（, 分组 / . 小数）
    expect(expected).toBe('\u09E7,\u09E8\u09E9\u09EA.\u09EB\u09E6')
    expect(input(el).value).toBe(expected)
    commit(el)
    expect(el.getAttribute('value')).toBe('1234.5')
    type(el, '\u09E8.\u09EB') // ২.৫
    commit(el)
    expect(el.getAttribute('value')).toBe('2.5')
  })

  it('fa -u-nu-latn 数字系统扩展：显示拉丁数字（1,234.50），键入 2.5 正常提交', () => {
    const el = mount({ value: '1234.5', precision: '2', grouping: '', locale: 'fa-u-nu-latn' })
    const expected = new Intl.NumberFormat('fa-u-nu-latn', faOpts).format(1234.5)
    expect(expected).toBe('1,234.50')
    expect(input(el).value).toBe(expected)
    type(el, '2.5')
    commit(el)
    expect(el.getAttribute('value')).toBe('2.5')
  })
})

// ===== 聚焦中切 locale：失焦不静默改值 =====
//
// 显示文本属「键入时 locale」的形态：聚焦未键入时失焦不得把旧形态文本按新 locale 误解析
// （de 的 1,50 按 en 解析会变 150）；键入后切 locale 的提交必须按键入时 locale 解析。
describe('OASInputNumber 聚焦中切 locale：失焦不静默改值', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('聚焦未键入（dirty=false）切 locale：失焦按新 locale 重排显示，值不变、不派 oas-change', () => {
    const el = mount({ value: '1.5', precision: '2', grouping: '', locale: 'de-DE' })
    expect(input(el).value).toBe('1,50')
    let changes = 0
    el.addEventListener('oas-change', () => changes++)
    input(el).focus()
    el.setAttribute('locale', 'en-US') // 聚焦中：update 不重排显示
    expect(input(el).value, '聚焦中显示不被受控回显打断').toBe('1,50')
    input(el).dispatchEvent(new Event('change'))
    expect(changes, '未键入：失焦不派 oas-change').toBe(0)
    expect(el.getAttribute('value'), '未键入：失焦不改受控值').toBe('1.5')
    expect(input(el).value, '失焦按新 locale 重排已提交值').toBe('1.50')
  })

  it('键入 2,5（de）后切 en-US：失焦仍按键入时 locale 提交 2.5，并按新 locale 回显', () => {
    const el = mount({ value: '5', locale: 'de-DE' })
    input(el).focus()
    type(el, '2,5')
    el.setAttribute('locale', 'en-US') // 聚焦中显示不被重排
    expect(input(el).value).toBe('2,5')
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    input(el).dispatchEvent(new Event('change'))
    expect(detail, '按键入时 locale（de-DE）解析：2,5 → 2.5').toEqual({ value: 2.5 })
    expect(el.getAttribute('value')).toBe('2.5')
    expect(input(el).value, '提交后按当前生效 locale 回显').toBe('2.5')
  })
})

describe('size 别名等价（input-number 控高与字号变量）', () => {
  const normCss = (s: string): string => s.replace(/\s+/g, ' ').trim()
  const ruleBodyOf = (rawCss: string, target: string): string => {
    const css = rawCss.replace(/\/\*[\s\S]*?\*\//g, '')
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const sels = (m[1] ?? '').split(',').map(normCss)
      if (sels.includes(normCss(target))) return normCss(m[2] ?? '')
    }
    return ''
  }

  it('small 与 sm、large 与 lg 规则体一致且含控高变量，md/medium 走默认档', () => {
    const el = mount({ size: 'small' })
    const css = readShadowStyleText(el.shadowRoot!)
    const smallRule = ruleBodyOf(css, ":host([size='sm'])")
    expect(smallRule).toContain('--oas-input-number-height')
    expect(ruleBodyOf(css, ":host([size='small'])")).toBe(smallRule)
    const lgRule = ruleBodyOf(css, ":host([size='lg'])")
    expect(lgRule).not.toBe('')
    expect(ruleBodyOf(css, ":host([size='large'])")).toBe(lgRule)
    expect(ruleBodyOf(css, ':host')).toContain('--oas-control-height-md')
    el.remove()
  })
})
