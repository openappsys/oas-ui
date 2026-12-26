import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { OASEditable } from './index.js'

import { readShadowStyleText } from '@oas-ui/core/styles'
function mount(attrs: Record<string, string> = {}): OASEditable {
  const el = new OASEditable()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  document.body.appendChild(el)
  return el
}

function display(el: OASEditable): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>('[part="display"]')!
}

function field(el: OASEditable): HTMLInputElement {
  return el.shadowRoot!.querySelector<HTMLInputElement>('input')!
}

function okBtn(el: OASEditable): HTMLButtonElement {
  return el.shadowRoot!.querySelector<HTMLButtonElement>('.ok')!
}

function cancelBtn(el: OASEditable): HTMLButtonElement {
  return el.shadowRoot!.querySelector<HTMLButtonElement>('.cancel')!
}

function pressField(el: OASEditable, keyName: string): void {
  field(el).dispatchEvent(new KeyboardEvent('keydown', { key: keyName, bubbles: true, cancelable: true }))
}

function pressDisplay(el: OASEditable, keyName: string): void {
  display(el).dispatchEvent(new KeyboardEvent('keydown', { key: keyName, bubbles: true, cancelable: true }))
}

describe('OASEditable', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('展示态：显示 value，role=button，aria-label=编辑', async () => {
    const el = mount({ value: 'hello' })
    await Promise.resolve()
    expect(display(el).textContent).toBe('hello')
    expect(display(el).getAttribute('role')).toBe('button')
    expect(display(el).getAttribute('aria-label')).toBe('编辑')
  })

  it('空值展示 placeholder', () => {
    const el = mount({ placeholder: '点击编辑' })
    expect(display(el).textContent).toBe('点击编辑')
  })

  it('点击展示态进入编辑，输入框聚焦并带值', () => {
    const el = mount({ value: 'hello' })
    display(el).click()
    expect(display(el).hidden).toBe(true)
    expect(field(el).hidden).toBe(false)
    expect(field(el).value).toBe('hello')
  })

  it('编辑框宽度自适应内容（镜像测量，输入时跟随；无布局环境退化为 ch 估算）', () => {
    const el = mount({ value: 'hello' })
    display(el).click()
    const w0 = field(el).style.width
    expect(w0, '进入编辑即同步宽度（非固定 140px 起跳）').not.toBe('')
    // 输入更长文本 → 宽度跟随变化
    field(el).value = 'hello world, this is a much longer value'
    field(el).dispatchEvent(new Event('input', { bubbles: true }))
    expect(field(el).style.width).not.toBe(w0)
  })

  it('展示态模板迟到填充：空模板先回落纯文本，内容到达后经 content 观察器升级自定义展示', async () => {
    const el = mount({ value: '张三' })
    // 模拟 dev 渲染时序：先挂空 template（组件克隆到空气 → 回落纯文本），内容后到
    const tpl = document.createElement('template')
    tpl.setAttribute('slot', 'display')
    el.appendChild(tpl)
    el.dispatchEvent(new CustomEvent('force-update')) // 触发不了也无妨，childObserver 已因 append 触发 update
    await new Promise((r) => setTimeout(r, 30))
    expect(el.shadowRoot!.querySelector('.display-custom')).toBeNull() // 空克隆不占位
    expect(display(el).textContent).toContain('张三') // 回落纯文本

    // 内容迟到填充 → displayTplObserver 触发 update → 升级自定义展示并绑定当前值
    const icon = document.createElement('span')
    icon.textContent = '👤 '
    tpl.content.appendChild(icon)
    const bind = document.createElement('span')
    bind.setAttribute('data-display-value', '')
    tpl.content.appendChild(bind)
    await new Promise((r) => setTimeout(r, 50))
    expect(el.shadowRoot!.querySelectorAll('.display-custom').length).toBe(1)
    expect(el.shadowRoot!.querySelector('[data-display-value]')?.textContent).toBe('张三')
  })

  it('编辑态 CSS：display[hidden] 规则存在（hidden 属性须真实隐藏原文，防「原文残留 + 编辑框并排」）', () => {
    const el = mount({ value: 'hello' })
    display(el).click()
    // 属性断言抓不住视觉失效（.display 的 inline-flex 特异性压过 UA 的 [hidden] 规则）——锁定 CSS 规则本身
    expect(display(el).hidden).toBe(true)
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toMatch(/\.display\[hidden\]\s*\{\s*display:\s*none/)
  })

  it('展示态 Enter/空格进入编辑', () => {
    const el = mount({ value: 'x' })
    pressDisplay(el, 'Enter')
    expect(field(el).hidden).toBe(false)
    const el2 = mount({ value: 'x' })
    const d2 = display(el2)
    d2.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }))
    expect(field(el2).hidden).toBe(false)
  })

  it('编辑态 Enter 提交并派发 oas-change', () => {
    const el = mount({ value: 'hello' })
    display(el).click()
    field(el).value = 'world'
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    pressField(el, 'Enter')
    expect(detail).toEqual({ value: 'world' })
    expect(el.getAttribute('value')).toBe('world')
    expect(display(el).textContent).toBe('world')
  })

  it('编辑态 Esc 还原旧值并派发 oas-cancel', () => {
    const el = mount({ value: 'hello' })
    display(el).click()
    field(el).value = 'changed'
    let detail: unknown
    el.addEventListener('oas-cancel', (e: Event) => (detail = (e as CustomEvent).detail))
    pressField(el, 'Escape')
    expect(detail).not.toBeUndefined()
    expect(el.getAttribute('value')).toBe('hello')
    expect(display(el).textContent).toBe('hello')
  })

  it('空值提交：还原旧值并派发 oas-cancel（默认非破坏）', () => {
    const el = mount({ value: 'hello' })
    display(el).click()
    field(el).value = ''
    let cancelled = false
    el.addEventListener('oas-cancel', () => (cancelled = true))
    pressField(el, 'Enter')
    expect(cancelled).toBe(true)
    expect(el.getAttribute('value')).toBe('hello')
    expect(display(el).textContent).toBe('hello')
  })

  it('submit-on-enter=false 时 Enter 不提交', () => {
    const el = mount({ value: 'a', 'submit-on-enter': 'false' })
    display(el).click()
    field(el).value = 'b'
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    pressField(el, 'Enter')
    expect(detail).toBeUndefined()
  })

  it('点击确认按钮提交、取消按钮还原', () => {
    const el = mount({ value: 'a' })
    display(el).click()
    field(el).value = 'b'
    okBtn(el).click()
    expect(el.getAttribute('value')).toBe('b')
    const el2 = mount({ value: 'c' })
    display(el2).click()
    field(el2).value = 'd'
    cancelBtn(el2).click()
    expect(el2.getAttribute('value')).toBe('c')
  })

  it('maxlength 透传到输入框', () => {
    const el = mount({ maxlength: '10' })
    display(el).click()
    expect(field(el).maxLength).toBe(10)
  })

  it('disabled 时不可进入编辑', () => {
    const el = mount({ disabled: '', value: 'x' })
    display(el).click()
    expect(display(el).hidden).toBe(false)
    expect(el.shadowRoot!.querySelector<HTMLElement>('.edit')!.hidden).toBe(true)
  })

  it('编辑态输入框保持 aria-label=编辑', () => {
    const el = mount({ value: 'x' })
    display(el).click()
    expect(field(el).getAttribute('aria-label')).toBe('编辑')
  })

  it('值未变化提交不派发事件', () => {
    const el = mount({ value: 'same' })
    display(el).click()
    field(el).value = 'same'
    let fired = false
    el.addEventListener('oas-change', () => (fired = true))
    el.addEventListener('oas-cancel', () => (fired = true))
    pressField(el, 'Enter')
    expect(fired).toBe(false)
  })
})

describe('OASEditable submit-on-blur 四态', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function blurField(el: OASEditable): void {
    field(el).dispatchEvent(new FocusEvent('blur', { relatedTarget: document.body }))
  }

  it('默认 blur 提交（现状行为）', () => {
    const el = mount({ value: 'a' })
    display(el).click()
    field(el).value = 'b'
    blurField(el)
    expect(el.getAttribute('value')).toBe('b')
  })

  it('submit-on-blur=false：blur 不提交、保持编辑态', () => {
    const el = mount({ value: 'a', 'submit-on-blur': 'false' })
    display(el).click()
    field(el).value = 'b'
    blurField(el)
    expect(el.getAttribute('value')).toBe('a')
    expect(display(el).hidden).toBe(true)
  })

  it('submit-on-enter=false + submit-on-blur=false：仅按钮提交', () => {
    const el = mount({ value: 'a', 'submit-on-enter': 'false', 'submit-on-blur': 'false' })
    display(el).click()
    field(el).value = 'b'
    pressField(el, 'Enter')
    blurField(el)
    expect(el.getAttribute('value')).toBe('a')
    okBtn(el).click()
    expect(el.getAttribute('value')).toBe('b')
  })

  it('blur 提交与空值取消不抢焦点（不调用 displayEl.focus），Enter / Esc 仍回焦触发器', () => {
    // blur 提交新值：焦点已移往外部目标，不得抢回展示态
    const el = mount({ value: 'a' })
    display(el).click()
    const displayFocus = vi.spyOn(display(el), 'focus')
    field(el).value = 'b'
    blurField(el)
    expect(el.getAttribute('value')).toBe('b')
    expect(displayFocus).not.toHaveBeenCalled()

    // blur 空值非破坏还原：同样不得抢焦点
    const elEmpty = mount({ value: 'a' })
    display(elEmpty).click()
    const emptyDisplayFocus = vi.spyOn(display(elEmpty), 'focus')
    field(elEmpty).value = ''
    let cancelled = false
    elEmpty.addEventListener('oas-cancel', () => (cancelled = true))
    blurField(elEmpty)
    expect(cancelled).toBe(true)
    expect(elEmpty.getAttribute('value')).toBe('a')
    expect(emptyDisplayFocus).not.toHaveBeenCalled()

    // Enter 提交：仍回焦展示态触发器
    const elEnter = mount({ value: 'a' })
    display(elEnter).click()
    field(elEnter).value = 'b'
    pressField(elEnter, 'Enter')
    expect(elEnter.shadowRoot!.activeElement).toBe(display(elEnter))

    // Esc 取消：仍回焦展示态触发器
    const elEsc = mount({ value: 'a' })
    display(elEsc).click()
    field(elEsc).value = 'c'
    pressField(elEsc, 'Escape')
    expect(elEsc.shadowRoot!.activeElement).toBe(display(elEsc))
  })
})

describe('OASEditable editing 受控 / default-editing', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('宿主设 editing 属性进入编辑态并派发 oas-editing', () => {
    const el = mount({ value: 'a' })
    const states: unknown[] = []
    el.addEventListener('oas-editing', (e: Event) => states.push((e as CustomEvent).detail))
    el.setAttribute('editing', '')
    expect(display(el).hidden).toBe(true)
    expect(states).toEqual([{ editing: true }])
  })

  it('宿主移除 editing 属性退出编辑（走取消路径，非破坏）', () => {
    const el = mount({ value: 'a' })
    el.setAttribute('editing', '')
    field(el).value = 'changed'
    let cancelled = false
    const states: unknown[] = []
    el.addEventListener('oas-cancel', () => (cancelled = true))
    el.addEventListener('oas-editing', (e: Event) => states.push((e as CustomEvent).detail))
    el.removeAttribute('editing')
    expect(el.getAttribute('value')).toBe('a')
    expect(cancelled).toBe(true)
    expect(states).toEqual([{ editing: false }])
  })

  it('受控进入后宿主移除 editing 退出不抢焦点（外部按钮保持焦点），仍走非破坏取消路径', () => {
    const outside = document.createElement('button')
    outside.type = 'button'
    document.body.appendChild(outside)
    // submit-on-blur=false 隔离失焦自动提交，专测宿主移除 editing 的受控退出路径
    const el = mount({ value: 'a', 'submit-on-blur': 'false' })
    el.setAttribute('editing', '')
    field(el).value = 'changed'
    outside.focus()
    expect(el.hasAttribute('editing')).toBe(true)
    expect(document.activeElement).toBe(outside)
    const displayFocus = vi.spyOn(display(el), 'focus')
    let cancelDetail: unknown
    const states: unknown[] = []
    el.addEventListener('oas-cancel', (e: Event) => (cancelDetail = (e as CustomEvent).detail))
    el.addEventListener('oas-editing', (e: Event) => states.push((e as CustomEvent).detail))
    el.removeAttribute('editing')
    expect(document.activeElement, '宿主编程退出不得从外部焦点目标抢回焦点').toBe(outside)
    expect(displayFocus).not.toHaveBeenCalled()
    expect(el.getAttribute('value'), '受控退出走非破坏取消路径，不改写原值').toBe('a')
    expect(display(el).textContent).toBe('a')
    expect(cancelDetail).toEqual({ value: 'a' })
    expect(states).toEqual([{ editing: false }])
  })

  it('default-editing：挂载即编辑态', () => {
    const el = mount({ value: 'a', 'default-editing': '' })
    expect(display(el).hidden).toBe(true)
    expect(field(el).value).toBe('a')
  })

  it('内部进入/退出编辑时 editing 属性反射', () => {
    const el = mount({ value: 'a' })
    display(el).click()
    expect(el.hasAttribute('editing')).toBe(true)
    pressField(el, 'Escape')
    expect(el.hasAttribute('editing')).toBe(false)
  })

  it('disabled 下宿主设 editing 不进入编辑', () => {
    const el = mount({ value: 'a', disabled: '' })
    el.setAttribute('editing', '')
    expect(display(el).hidden).toBe(false)
  })
})

describe('OASEditable readonly / status / size', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('readonly：role=textbox + aria-readonly，可聚焦但不可进入编辑', () => {
    const el = mount({ value: 'a', readonly: '' })
    expect(display(el).getAttribute('role')).toBe('textbox')
    expect(display(el).getAttribute('aria-readonly')).toBe('true')
    expect(display(el).tabIndex).toBe(0)
    display(el).click()
    expect(display(el).hidden).toBe(false)
  })

  it('动态移除 readonly：aria-readonly 残留清除，回落 role=button（role=button 不允许 aria-readonly）', () => {
    const el = mount({ value: 'a', readonly: '' })
    expect(display(el).getAttribute('aria-readonly')).toBe('true')
    el.removeAttribute('readonly')
    expect(display(el).hasAttribute('aria-readonly'), '非 readonly 态不得残留 aria-readonly').toBe(false)
    expect(display(el).getAttribute('role')).toBe('button')
    expect(display(el).tabIndex).toBe(0)
  })

  it('readonly 后切 trigger=icon：aria-readonly 同样清除（icon 分支优先，不得残留）', () => {
    const el = mount({ value: 'a', readonly: '' })
    expect(display(el).getAttribute('aria-readonly')).toBe('true')
    el.setAttribute('trigger', 'icon')
    expect(display(el).hasAttribute('aria-readonly'), 'icon 触发路径不得残留 aria-readonly').toBe(false)
    expect(display(el).getAttribute('role')).toBeNull()
  })

  it('status=error 镜像 data-status 且编辑框 aria-invalid', () => {
    const el = mount({ value: 'a', status: 'error' })
    expect(el.getAttribute('data-status')).toBe('error')
    display(el).click()
    expect(field(el).getAttribute('aria-invalid')).toBe('true')
  })

  it('非法 status 不镜像', () => {
    const el = mount({ value: 'a', status: 'oops' })
    expect(el.hasAttribute('data-status')).toBe(false)
  })

  it('size 镜像 data-size，非法回落 medium', () => {
    const el = mount({ value: 'a', size: 'small' })
    expect(el.getAttribute('data-size')).toBe('small')
    const el2 = mount({ value: 'a', size: 'xx' })
    expect(el2.getAttribute('data-size')).toBe('medium')
  })
})

describe('OASEditable display 插槽', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('template[slot=display] 克隆展示态内容，data-display-value 绑定值', async () => {
    const el = mount({ value: '张三' })
    const tpl = document.createElement('template')
    tpl.setAttribute('slot', 'display')
    tpl.innerHTML = '<span class="rich">👤 <span data-display-value></span></span>'
    el.appendChild(tpl)
    await Promise.resolve()
    expect(display(el).querySelectorAll('.rich').length).toBe(1)
    expect(display(el).querySelector('[data-display-value]')!.textContent).toBe('张三')
  })

  it('display 插槽下仍可点击进入编辑', async () => {
    const el = mount({ value: 'a' })
    const tpl = document.createElement('template')
    tpl.setAttribute('slot', 'display')
    tpl.innerHTML = '<span class="rich"><span data-display-value></span></span>'
    el.appendChild(tpl)
    await Promise.resolve()
    display(el).click()
    expect(display(el).hidden).toBe(true)
  })
})

describe('OASEditable multiline 多行编辑', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function textarea(el: OASEditable): HTMLTextAreaElement {
    return el.shadowRoot!.querySelector<HTMLTextAreaElement>('textarea')!
  }

  function pressMulti(el: OASEditable, key: string, ctrl = false): void {
    textarea(el).dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey: ctrl, bubbles: true, cancelable: true }))
  }

  it('multiline 渲染 textarea 而非 input', () => {
    const el = mount({ value: 'a', multiline: '' })
    display(el).click()
    expect(el.shadowRoot!.querySelectorAll('textarea').length).toBe(1)
    expect(el.shadowRoot!.querySelector('input')).toBeNull()
  })

  it('展示态保留换行：white-space: pre-line 仅挂在 :host([multiline]) 下（含自定义展示值），单行 .display 不覆写', () => {
    const el = mount({ value: '第一行\n第二行', multiline: '' })
    const css = readShadowStyleText(el.shadowRoot!)
    const rule = css.split(':host([multiline]) .display,')[1]?.split('}')[0] ?? ''
    expect(rule, 'multiline 展示态规则须同时覆盖默认 .display 与自定义模板 [data-display-value]').toContain(
      ':host([multiline]) .display [data-display-value]',
    )
    expect(rule).toMatch(/white-space:\s*pre-line/)
    // 基础 .display 规则不写 white-space：未设 multiline 的单行模式不命中该宿主选择器，保持默认 normal
    const baseDisplay = css.match(/(?:^|\})\s*\.display\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(baseDisplay).not.toMatch(/white-space/)
  })

  it('Enter 换行不提交，Ctrl+Enter 提交', () => {
    const el = mount({ value: 'a', multiline: '' })
    display(el).click()
    textarea(el).value = 'line1'
    pressMulti(el, 'Enter')
    expect(display(el).hidden).toBe(true)
    pressMulti(el, 'Enter', true)
    expect(el.getAttribute('value')).toBe('line1')
  })

  it('metaKey+Enter（⌘）提交', () => {
    const el = mount({ value: 'a', multiline: '' })
    display(el).click()
    textarea(el).value = 'b'
    textarea(el).dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        metaKey: true,
        bubbles: true,
        cancelable: true,
      }),
    )
    expect(el.getAttribute('value')).toBe('b')
  })

  it('Esc 取消', () => {
    const el = mount({ value: 'a', multiline: '' })
    display(el).click()
    textarea(el).value = 'changed'
    pressMulti(el, 'Escape')
    expect(el.getAttribute('value')).toBe('a')
  })

  it('IME 组合中 Ctrl+Enter 不提交（选词确认不误触）', () => {
    const el = mount({ value: 'a', multiline: '' })
    display(el).click()
    textarea(el).value = '中文'
    textarea(el).dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        ctrlKey: true,
        isComposing: true,
        bubbles: true,
        cancelable: true,
      }),
    )
    expect(el.getAttribute('value')).toBe('a')
    expect(display(el).hidden).toBe(true)
  })
})

// ============ 多行字段 hidden 挂载的零尺寸守卫 + 尺寸自愈 ============
// 缺陷背景：autoResize 直接写 `height = scrollHeight + 'px'`；容器 display:none 时
// scrollHeight=0 → 字段内联高被写成 0（CSS min-height 只兜住 1 行，第二行起被
// overflow:hidden 裁掉）。容器转可见后若无 input/update 触发便不复测 → 编辑框停在
// 1 行高、内容被裁。修复：量到 0 不写入（保留自然高/上次有效值）并标记待测，
// 由宿主尺寸 0→非 0 的 ResizeObserver 回调或连接后一次性 rAF 补测自愈（非轮询）。
describe('OASEditable 多行 hidden 挂载尺寸守卫/自愈', () => {
  let roRef: { cb: () => void } | null = null
  class FakeRO {
    cb: () => void
    constructor(cb: () => void) {
      this.cb = cb
      roRef = this
    }
    observe(): void {}
    disconnect(): void {}
    unobserve(): void {}
  }

  beforeEach(() => {
    document.body.innerHTML = ''
    roRef = null
    vi.stubGlobal('ResizeObserver', FakeRO as unknown as typeof ResizeObserver)
  })

  afterEach(() => {
    document.body.innerHTML = ''
    vi.unstubAllGlobals()
  })

  function ta(el: OASEditable): HTMLTextAreaElement {
    return el.shadowRoot!.querySelector<HTMLTextAreaElement>('textarea')!
  }

  it('零尺寸守卫：scrollHeight=0（未布局/容器 hidden）不写入 0px', () => {
    const el = mount({ value: '第一行\n第二行', multiline: '', editing: '' })
    const field = ta(el)
    expect(field.tagName, '多行编辑态应渲染 textarea').toBe('TEXTAREA')
    expect(field.style.height, '量到 0 不得写入 0px（保留 CSS 自然高）').not.toBe('0px')
  })

  it('零尺寸守卫：已有有效高时量到 0 不覆盖（保留上次有效值）', () => {
    const el = mount({ value: 'a', multiline: '' })
    display(el).click()
    const field = ta(el)
    Object.defineProperty(field, 'scrollHeight', { value: 52, configurable: true })
    field.dispatchEvent(new Event('input', { bubbles: true }))
    expect(field.style.height).toBe('52px')
    // 容器瞬时不显示 → 量到 0：不得覆盖有效高
    Object.defineProperty(field, 'scrollHeight', { value: 0, configurable: true })
    field.dispatchEvent(new Event('input', { bubbles: true }))
    expect(field.style.height, '量到 0 不覆盖既有有效高').toBe('52px')
  })

  it('容器 hidden→visible：宿主尺寸 0→非 0 触发 ResizeObserver，多行高按真实尺寸自愈', () => {
    const el = mount({ value: '第一行\n第二行', multiline: '', editing: '' })
    const field = ta(el)
    expect(typeof roRef!.cb, '应建立宿主尺寸观察器回调').toBe('function')
    // 可见后拿到真实内容高 → 复测补写（此前量到 0 不写）
    Object.defineProperty(field, 'scrollHeight', { value: 52, configurable: true })
    roRef!.cb()
    expect(field.style.height).toBe('52px')
  })

  it('连接后一次性 rAF 复测：首帧不可测时下一帧拿到尺寸即补写', async () => {
    const el = mount({ value: '第一行\n第二行', multiline: '', editing: '' })
    const field = ta(el)
    Object.defineProperty(field, 'scrollHeight', { value: 52, configurable: true })
    await new Promise((r) => requestAnimationFrame(() => r(null)))
    expect(field.style.height).toBe('52px')
  })

  it('单行 input 不参与高度自愈（不留内联高）', () => {
    const el = mount({ value: 'a', editing: '' })
    expect(field(el).style.height).toBe('')
  })
})

describe('OASEditable trigger=icon 图标触发', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function pencil(el: OASEditable): HTMLButtonElement {
    return el.shadowRoot!.querySelector<HTMLButtonElement>('.trigger-icon')!
  }

  it('默认 text 触发：无铅笔按钮，展示态 role=button', () => {
    const el = mount({ value: 'a' })
    expect(pencil(el).hidden).toBe(true)
    expect(display(el).getAttribute('role')).toBe('button')
  })

  it('icon 触发：点文本不进编辑，点铅笔进入', () => {
    const el = mount({ value: 'a', trigger: 'icon' })
    expect(pencil(el).hidden).toBe(false)
    expect(display(el).getAttribute('role')).toBeNull()
    display(el).click()
    expect(display(el).hidden).toBe(false)
    pencil(el).click()
    expect(display(el).hidden).toBe(true)
  })

  it('铅笔按钮键盘可达（Enter/空格进入编辑）', () => {
    const el = mount({ value: 'a', trigger: 'icon' })
    pencil(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    expect(display(el).hidden).toBe(true)
    const el2 = mount({ value: 'a', trigger: 'icon' })
    pencil(el2).dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }))
    expect(display(el2).hidden).toBe(true)
  })
})

describe('OASEditable allow-empty / 图标插槽', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('默认空值提交还原旧值（非破坏）；allow-empty 时空值照常提交', () => {
    const el = mount({ value: 'a' })
    display(el).click()
    field(el).value = ''
    let changed = false
    el.addEventListener('oas-change', () => (changed = true))
    pressField(el, 'Enter')
    expect(changed).toBe(false)
    expect(el.getAttribute('value')).toBe('a')

    const el2 = mount({ value: 'a', 'allow-empty': '' })
    display(el2).click()
    field(el2).value = ''
    let detail: unknown
    el2.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    pressField(el2, 'Enter')
    expect(detail).toEqual({ value: '' })
    expect(el2.getAttribute('value')).toBe('')
    expect(display(el2).textContent).toBe('')
  })

  it('template[slot=ok-icon] / [slot=cancel-icon] 替换默认按钮图标', async () => {
    const el = mount({ value: 'a' })
    const ok = document.createElement('template')
    ok.setAttribute('slot', 'ok-icon')
    ok.innerHTML = '<span class="my-ok">✓</span>'
    const cancel = document.createElement('template')
    cancel.setAttribute('slot', 'cancel-icon')
    cancel.innerHTML = '<span class="my-cancel">✗</span>'
    el.append(ok, cancel)
    await Promise.resolve()
    display(el).click()
    expect(okBtn(el).querySelectorAll('.my-ok').length).toBe(1)
    expect(cancelBtn(el).querySelectorAll('.my-cancel').length).toBe(1)
  })
})

describe('OASEditable oas-editing 事件（进入/退出各一次）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('进入编辑派发 {editing:true}，提交退出派发 {editing:false}', () => {
    const el = mount({ value: 'a' })
    const states: unknown[] = []
    el.addEventListener('oas-editing', (e: Event) => states.push((e as CustomEvent).detail))
    display(el).click()
    field(el).value = 'b'
    pressField(el, 'Enter')
    expect(states).toEqual([{ editing: true }, { editing: false }])
  })
})

describe('OASEditable trigger=dblclick 双击触发', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('dblclick 触发：单击不进编辑，双击进入', () => {
    const el = mount({ value: 'a', trigger: 'dblclick' })
    expect(display(el).getAttribute('role')).toBe('button')
    display(el).click()
    expect(display(el).hidden).toBe(false) // 单击不触发
    display(el).dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    expect(display(el).hidden).toBe(true) // 双击进入编辑
  })

  it('dblclick 触发：Enter/空格聚焦时进编辑（键盘逃生）', () => {
    const el = mount({ value: 'a', trigger: 'dblclick' })
    display(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    expect(display(el).hidden).toBe(true)
  })

  it('dblclick 触发：icon 模式下双击不进编辑（铅笔承担）', () => {
    const el = mount({ value: 'a', trigger: 'icon' })
    display(el).dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    expect(display(el).hidden).toBe(false)
  })
})

describe('OASEditable RTL 逻辑方向化', () => {
  it('展示/编辑布局走逻辑属性（flex + gap，图标位置随书写方向自动镜像，无物理方向间距）', () => {
    const el = mount({ value: '文本', trigger: 'icon' })
    const css = readShadowStyleText(el.shadowRoot!)
    // 图标/按钮位置由 inline-flex + gap 驱动（gap 为逻辑间距），物理方向属性清零
    expect(css).toMatch(/\.display \{[^}]*gap:/)
    expect(css).toMatch(/\.edit \{[^}]*gap:/)
    expect(css).not.toMatch(/(padding|margin)-(left|right)/)
    expect(css).not.toMatch(/(^|[^-a-z])(left|right):\s/)
  })
})

describe('OASEditable value property（get/set）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('get value 非编辑态读属性，编辑中读内部输入框', () => {
    const el = mount({ value: 'abc' })
    expect(el.value).toBe('abc')
    display(el).click()
    expect(el.value).toBe('abc')
    field(el).value = 'xyz'
    expect(el.value).toBe('xyz')
  })

  it('set value 写入属性并回写编辑框，不派发事件', () => {
    const el = mount({ value: 'abc' })
    display(el).click()
    let fired = 0
    el.addEventListener('oas-change', () => fired++)
    el.value = 'next'
    expect(el.getAttribute('value')).toBe('next')
    expect(el.value).toBe('next')
    expect(field(el).value).toBe('next')
    expect(fired).toBe(0)
  })

  it("'value' in el === true（原型访问器，非实例 expando）", () => {
    const el = mount()
    expect('value' in el).toBe(true)
    expect(Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')).toBeDefined()
    el.value = 'z'
    expect(Object.hasOwn(el, 'value')).toBe(false)
  })
})

// ===== 属性-方法撞名回归（observedAttributes 的 camelCase 与原型方法同名） =====
//
// 机制：宿主框架按 camelCase 做 property 桥接或用户 JS 写 `el.xxx = ...` 会在实例上
// 建自有属性遮蔽原型同名方法，组件内部 `this.xxx()` 随后抛 TypeError。
// 私有方法已改名（submitOnEnter → submitOnEnterEnabled / submitOnBlur → submitOnBlurEnabled）。
describe('OASEditable 属性-方法撞名回归', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('property 写入 submitOnEnter / submitOnBlur 后 Enter 与 blur 提交路径不抛错', () => {
    const el = mount({ value: 'a' })
    const rec = el as unknown as Record<string, unknown>
    rec.submitOnEnter = false
    rec.submitOnBlur = false
    display(el).click()
    field(el).value = 'b'
    expect(() => pressField(el, 'Enter')).not.toThrow()
    expect(el.getAttribute('value'), '默认 submit-on-enter=true：Enter 提交').toBe('b')
    display(el).click()
    field(el).value = 'c'
    expect(() => field(el).dispatchEvent(new FocusEvent('blur', { relatedTarget: document.body }))).not.toThrow()
    expect(el.getAttribute('value'), '默认 submit-on-blur=true：blur 提交').toBe('c')
  })
})

describe('size 别名等价（editable）', () => {
  it('sm/md/lg 与全称映射相同 data-size', () => {
    for (const [alias, full] of [
      ['sm', 'small'],
      ['md', 'medium'],
      ['lg', 'large'],
    ] as const) {
      const a = mount({ size: alias })
      const b = mount({ size: full })
      expect(a.getAttribute('data-size')).toBe(b.getAttribute('data-size'))
      expect(a.getAttribute('data-size')).toBe(full)
      a.remove()
      b.remove()
    }
  })
})
