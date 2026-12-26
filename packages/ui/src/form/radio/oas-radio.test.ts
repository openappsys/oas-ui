import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { OASRadio, OASRadioGroup } from './index.js'

import { readShadowStyleText } from '@oas-ui/core/styles'
function mountRadio(attrs: Record<string, string> = {}, slot = '选项'): OASRadio {
  const el = new OASRadio()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  el.textContent = slot
  document.body.appendChild(el)
  return el
}

function native(el: OASRadio): HTMLInputElement {
  return el.shadowRoot!.querySelector('input')!
}

describe('OASRadio', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('渲染原生 radio，value 属性透传', async () => {
    const el = mountRadio({ value: 'a' }, 'A')
    const input = native(el)
    await Promise.resolve()
    expect(input.type).toBe('radio')
    expect(el.getAttribute('value')).toBe('a')
    expect(el.textContent).toContain('A')
  })

  it('checked 受控同步，点击后选中', () => {
    const el = mountRadio()
    expect(native(el).checked).toBe(false)
    native(el).click()
    expect(native(el).checked).toBe(true)
    expect(el.hasAttribute('checked')).toBe(true)
  })

  it('disabled 不可交互', () => {
    const el = mountRadio({ disabled: '', checked: '' })
    const input = native(el)
    input.click()
    expect(input.checked).toBe(true)
  })

  it('同名 radio 互斥：选中第二个后第一个取消选中', () => {
    const a = mountRadio({ name: 'g', value: 'a' }, 'A')
    const b = mountRadio({ name: 'g', value: 'b' }, 'B')
    native(b).click()
    expect(native(a).checked).toBe(false)
    expect(a.hasAttribute('checked')).toBe(false)
    expect(native(b).checked).toBe(true)
    expect(b.hasAttribute('checked')).toBe(true)
  })

  it('无 name 的 radio 不受同名互斥影响', () => {
    const a = mountRadio({}, 'A')
    const b = mountRadio({ name: 'g', value: 'b' }, 'B')
    native(b).click()
    expect(native(a).checked).toBe(false)
  })
})

describe('OASRadio 尺寸档（size）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('size 镜像 data-size，默认 medium，非法回落', () => {
    expect(mountRadio().getAttribute('data-size')).toBe('medium')
    expect(mountRadio({ size: 'small' }).getAttribute('data-size')).toBe('small')
    expect(mountRadio({ size: 'large' }).getAttribute('data-size')).toBe('large')
    expect(mountRadio({ size: 'huge' }).getAttribute('data-size')).toBe('medium')
  })
})

describe('OASRadio 只读（readonly）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('readonly 点击不选中，aria-disabled 传达不可操作，可聚焦', () => {
    const el = mountRadio({ readonly: '' })
    const input = native(el)
    expect(input.getAttribute('aria-disabled')).toBe('true')
    input.click()
    expect(input.checked).toBe(false)
    el.focus()
    expect(el.shadowRoot!.activeElement).toBe(input)
  })

  it('readonly 已选项点击保持选中', () => {
    const el = mountRadio({ readonly: '', checked: '' })
    native(el).click()
    expect(native(el).checked).toBe(true)
  })
})

describe('OASRadio 校验态（status，含单项级）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('status 镜像 data-status；error 联动 aria-invalid', () => {
    const el = mountRadio({ status: 'error' })
    expect(el.getAttribute('data-status')).toBe('error')
    expect(el.getAttribute('aria-invalid')).toBe('true')
    el.setAttribute('status', '')
    expect(el.getAttribute('data-status')).toBe(null)
    expect(el.getAttribute('aria-invalid')).toBe(null)
  })

  it('组级 status 下发子项，单项显式 status 优先', () => {
    const g = new OASRadioGroup()
    g.setAttribute('status', 'error')
    g.innerHTML = `<oas-radio value="a">A</oas-radio><oas-radio value="b" status="success">B</oas-radio>`
    document.body.appendChild(g)
    const [a, b] = [...g.querySelectorAll('oas-radio')]
    expect(a!.getAttribute('data-group-status')).toBe('error')
    expect(a!.getAttribute('data-status')).toBe('error')
    expect(b!.getAttribute('data-status')).toBe('success')
  })
})

describe('OASRadio checked-icon 插槽与 description / label-position / variant', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('checked-icon 插槽内容在场时镜像 data-custom-checked-icon', () => {
    const el = new OASRadio()
    el.textContent = '选项'
    const tpl = document.createElement('template')
    tpl.setAttribute('slot', 'checked-icon')
    tpl.innerHTML = '<svg>●</svg>'
    el.appendChild(tpl)
    document.body.appendChild(el)
    expect(el.getAttribute('data-custom-checked-icon')).toBe('')
  })

  it('template[slot] 指示器内容克隆展开进指示器容器', () => {
    const el = new OASRadio()
    el.textContent = '选项'
    const tpl = document.createElement('template')
    tpl.setAttribute('slot', 'checked-icon')
    tpl.innerHTML = '<span class="dot">◉</span>'
    el.appendChild(tpl)
    document.body.appendChild(el)
    const holder = el.shadowRoot!.querySelector('.indicator-checked')!.querySelector('.indicator-tpl')
    expect(holder!.querySelectorAll('.dot').length).toBe(1)
  })

  it('description 属性渲染次要文本，无则隐藏', () => {
    const el = mountRadio({}, '主文案')
    el.setAttribute('description', '副文本')
    const desc = el.shadowRoot!.querySelector('.description') as HTMLElement
    expect(desc.hidden).toBe(false)
    expect(desc.textContent).toContain('副文本')
    el.removeAttribute('description')
    expect((el.shadowRoot!.querySelector('.description') as HTMLElement).hidden).toBe(true)
  })

  it('组件永不写 description slot 的子树（slotchange 自激死循环回归防护）', () => {
    const el = mountRadio({}, '主文案')
    el.setAttribute('description', '副文本')
    el.setAttribute('description', '再改一次')
    const descSlot = el.shadowRoot!.querySelector('slot[name="description"]')!
    expect(descSlot.childNodes.length).toBe(0)
  })

  it('label-position 属性透传存活（视觉由 CSS 切换）', () => {
    expect(mountRadio({ 'label-position': 'start' }).getAttribute('label-position')).toBe('start')
  })

  it('variant 镜像 data-variant，非法回落 default', () => {
    expect(mountRadio({ variant: 'card' }).getAttribute('data-variant')).toBe('card')
    expect(mountRadio({ variant: 'pill' }).getAttribute('data-variant')).toBe('default')
  })
})

describe('OASRadio focus / blur 事件', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('input 聚焦/失焦派发 oas-focus / oas-blur', () => {
    const el = mountRadio()
    const events: string[] = []
    el.addEventListener('oas-focus', () => events.push('focus'))
    el.addEventListener('oas-blur', () => events.push('blur'))
    native(el).focus()
    native(el).blur()
    expect(events).toEqual(['focus', 'blur'])
  })
})

describe('OASRadioGroup', () => {
  function mountGroup(): OASRadioGroup {
    const el = new OASRadioGroup()
    el.setAttribute('value', 'a')
    el.innerHTML = `
      <oas-radio value="a">A</oas-radio>
      <oas-radio value="b">B</oas-radio>
    `
    document.body.appendChild(el)
    return el
  }

  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('fieldset 组织，value 驱动子项选中', async () => {
    const el = mountGroup()
    await Promise.resolve()
    expect(el.shadowRoot!.querySelectorAll('fieldset').length).toBe(1)
    const a = el.querySelector('oas-radio[value="a"]')!
    expect(a.hasAttribute('checked')).toBe(true)
  })

  it('选择子项后 group value 更新为该项值', () => {
    const el = mountGroup()
    const b = el.querySelector('oas-radio[value="b"]')!
    ;(b.shadowRoot!.querySelector('input')! as HTMLInputElement).click()
    expect(el.getAttribute('value')).toBe('b')
  })
})

describe('OASRadioGroup 组级能力', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  function mountGroup(attrs: Record<string, string> = {}): OASRadioGroup {
    const el = new OASRadioGroup()
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    el.innerHTML = `
      <oas-radio value="a">A</oas-radio>
      <oas-radio value="b">B</oas-radio>
      <oas-radio value="c" disabled>C（禁用）</oas-radio>
    `
    document.body.appendChild(el)
    return el
  }

  function itemInput(el: OASRadioGroup, value: string): HTMLInputElement {
    const item = el.querySelector(`oas-radio[value="${value}"]`)!
    return item.shadowRoot!.querySelector('input')!
  }

  it('子项点击只派发一次组 oas-change（重复挂监听债修复）', () => {
    const el = mountGroup({ value: 'a' })
    let count = 0
    // 只计组自身派发的 oas-change（子项事件 bubbles 穿过组 host，属正常传播不算）
    el.addEventListener('oas-change', (e) => {
      if (e.target === el) count++
    })
    el.setAttribute('value', 'b')
    el.setAttribute('value', 'a')
    itemInput(el, 'b').click()
    expect(count).toBe(1)
  })

  it('组级 disabled 不抹掉子项自身 disabled', () => {
    const el = mountGroup()
    expect(itemInput(el, 'c').disabled).toBe(true)
    expect(itemInput(el, 'a').disabled).toBe(false)
    el.setAttribute('disabled', '')
    expect(itemInput(el, 'a').disabled).toBe(true)
  })

  it('组级 size/readonly 下发子项', () => {
    const el = mountGroup({ size: 'small', readonly: '' })
    const a = el.querySelector('oas-radio[value="a"]')!
    expect(a.getAttribute('data-group-size')).toBe('small')
    expect(a.getAttribute('data-group-readonly')).toBe('')
    a.setAttribute('size', 'large')
    expect(a.getAttribute('data-size')).toBe('large')
  })

  it('组级 readonly 下发后子项不可切换', () => {
    const el = mountGroup({ readonly: '' })
    itemInput(el, 'a').click()
    expect(itemInput(el, 'a').checked).toBe(false)
  })

  it('direction 镜像 data-direction，默认 vertical', () => {
    expect(mountGroup().getAttribute('data-direction')).toBe('vertical')
    expect(mountGroup({ direction: 'horizontal' }).getAttribute('data-direction')).toBe('horizontal')
  })

  it('options 数据通道渲染子项并可交互', () => {
    const el = mountGroup({
      value: 'x',
      options: JSON.stringify([
        { label: '选项X', value: 'x' },
        { label: '选项Y', value: 'y', description: 'Y 的说明' },
        { label: '选项Z', value: 'z', disabled: true },
      ]),
    })
    const options = el.shadowRoot!.querySelector('.options')!
    const items = [...options.querySelectorAll('oas-radio')]
    expect(items.length).toBe(3)
    expect(items[0]!.hasAttribute('checked')).toBe(true)
    expect(items[1]!.getAttribute('description')).toBe('Y 的说明')
    expect(items[2]!.hasAttribute('disabled')).toBe(true)
    ;(items[1]!.shadowRoot!.querySelector('input')! as HTMLInputElement).click()
    expect(el.getAttribute('value')).toBe('y')
  })

  it('组级 focus/blur：子项聚焦派发 oas-focus，离开派发 oas-blur', () => {
    const el = mountGroup()
    const events: string[] = []
    el.addEventListener('oas-focus', () => events.push('focus'))
    el.addEventListener('oas-blur', () => events.push('blur'))
    itemInput(el, 'a').focus()
    expect(events).toEqual(['focus'])
    itemInput(el, 'a').blur()
    expect(events).toEqual(['focus', 'blur'])
  })
})

describe('OASRadioGroup loading / 空态', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  function mountGroup(attrs: Record<string, string> = {}, html = ''): OASRadioGroup {
    const el = new OASRadioGroup()
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    el.innerHTML = html
    document.body.appendChild(el)
    return el
  }

  function status(el: OASRadioGroup): HTMLElement {
    return el.shadowRoot!.querySelector<HTMLElement>('.status')!
  }

  it('loading：行为可观测（spinner + 文案 + fieldset aria-busy），移除后状态块隐藏', () => {
    const el = mountGroup({ loading: '' }, '<oas-radio value="a">A</oas-radio>')
    const box = status(el)
    expect(box.hidden).toBe(false)
    expect(box.querySelector('.spinner')!.getAttribute('aria-hidden')).toBe('true')
    expect(box.textContent).toBe('加载中…')
    expect(el.shadowRoot!.querySelector('fieldset')!.hasAttribute('aria-busy')).toBe(true)
    el.removeAttribute('loading')
    expect(box.hidden).toBe(true)
    expect(el.shadowRoot!.querySelector('fieldset')!.hasAttribute('aria-busy')).toBe(false)
  })

  it('空态：无可选项显示默认空态文案（独立使用不受容器抑制影响）', () => {
    const el = mountGroup({ options: '[]' })
    expect(status(el).hidden).toBe(false)
    expect(status(el).textContent).toBe('暂无数据')
  })

  it('data-suppress-empty（容器接管空态）：空态文案让位，加载态 spinner 不受影响', () => {
    // 容器标记在建元素时即写入（schema-form 渲染路径），故按「挂载前带标记」构造
    const el = mountGroup({ options: '[]', 'data-suppress-empty': '' })
    expect(status(el).hidden).toBe(true)
    expect(status(el).textContent).toBe('')
    // 抑制只针对空态：loading 仍给可见反馈（schema-form 加载中同样要看得到 spinner）
    el.setAttribute('loading', '')
    expect(status(el).hidden).toBe(false)
    expect(status(el).textContent).toBe('加载中…')
  })
})

describe('OASRadioGroup 键盘组模式（roving tabindex + 方向键循环）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  function mountGroup(attrs: Record<string, string> = {}): OASRadioGroup {
    const el = new OASRadioGroup()
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    el.innerHTML = `
      <oas-radio value="a">A</oas-radio>
      <oas-radio value="b">B</oas-radio>
      <oas-radio value="c" disabled>C（禁用）</oas-radio>
      <oas-radio value="d">D</oas-radio>
    `
    document.body.appendChild(el)
    return el
  }

  function itemInput(el: OASRadioGroup, value: string): HTMLInputElement {
    const item = el.querySelector(`oas-radio[value="${value}"]`)!
    return item.shadowRoot!.querySelector('input')!
  }

  function key(el: OASRadioGroup, keyName: string, fromValue: string): void {
    const host = el.querySelector(`oas-radio[value="${fromValue}"]`)!
    host.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: keyName,
        bubbles: true,
        composed: true,
        cancelable: true,
      }),
    )
  }

  it('roving tabindex：选中项为唯一 Tab 停靠点，未选中项 -1', () => {
    const el = mountGroup({ value: 'b' })
    expect(itemInput(el, 'b').tabIndex).toBe(0)
    expect(itemInput(el, 'a').tabIndex).toBe(-1)
    expect(itemInput(el, 'd').tabIndex).toBe(-1)
  })

  it('无选中时首个可用项为 Tab 停靠点', () => {
    const el = mountGroup()
    expect(itemInput(el, 'a').tabIndex).toBe(0)
    expect(itemInput(el, 'b').tabIndex).toBe(-1)
  })

  it('ArrowDown 移动到下一可用项并即选中，roving 随之更新', () => {
    const el = mountGroup({ value: 'a' })
    key(el, 'ArrowDown', 'a')
    expect(el.getAttribute('value')).toBe('b')
    expect(itemInput(el, 'b').tabIndex).toBe(0)
    expect(itemInput(el, 'a').tabIndex).toBe(-1)
    const b = el.querySelector('oas-radio[value="b"]')!
    expect(b.hasAttribute('checked')).toBe(true)
  })

  it('ArrowDown 跳过禁用项', () => {
    const el = mountGroup({ value: 'b' })
    key(el, 'ArrowDown', 'b')
    expect(el.getAttribute('value')).toBe('d')
  })

  it('末项 ArrowDown 循环回首项', () => {
    const el = mountGroup({ value: 'd' })
    key(el, 'ArrowDown', 'd')
    expect(el.getAttribute('value')).toBe('a')
  })

  it('ArrowUp 反向移动并循环', () => {
    const el = mountGroup({ value: 'a' })
    key(el, 'ArrowUp', 'a')
    expect(el.getAttribute('value')).toBe('d')
    key(el, 'ArrowUp', 'd')
    expect(el.getAttribute('value')).toBe('b')
  })

  it('ArrowRight / ArrowLeft 与纵向键等价', () => {
    const el = mountGroup({ value: 'a' })
    key(el, 'ArrowRight', 'a')
    expect(el.getAttribute('value')).toBe('b')
    key(el, 'ArrowLeft', 'b')
    expect(el.getAttribute('value')).toBe('a')
  })

  it('Home / End 跳首末可用项', () => {
    const el = mountGroup({ value: 'b' })
    key(el, 'End', 'b')
    expect(el.getAttribute('value')).toBe('d')
    key(el, 'Home', 'd')
    expect(el.getAttribute('value')).toBe('a')
  })

  it('方向键选中派发组 oas-change', () => {
    const el = mountGroup({ value: 'a' })
    let fired = 0
    // 只计组自身派发的 oas-change（子项事件 bubbles 穿过组 host，属正常传播不算）
    el.addEventListener('oas-change', (e) => {
      if (e.target === el) fired++
    })
    key(el, 'ArrowDown', 'a')
    expect(fired).toBe(1)
  })

  it('焦点随移动转移到目标项 input', () => {
    const el = mountGroup({ value: 'a' })
    key(el, 'ArrowDown', 'a')
    expect(el.querySelector('oas-radio[value="b"]')!.shadowRoot!.activeElement).toBe(itemInput(el, 'b'))
  })

  it('组级 readonly 时方向键不切换', () => {
    const el = mountGroup({ value: 'a', readonly: '' })
    key(el, 'ArrowDown', 'a')
    expect(el.getAttribute('value')).toBe('a')
  })

  it('组级 disabled 时方向键不响应', () => {
    const el = mountGroup({ value: 'a', disabled: '' })
    key(el, 'ArrowDown', 'a')
    expect(el.getAttribute('value')).toBe('a')
  })

  it('选中变化后 roving 停靠点跟随（点击路径）', () => {
    const el = mountGroup({ value: 'a' })
    itemInput(el, 'd').click()
    expect(itemInput(el, 'd').tabIndex).toBe(0)
    expect(itemInput(el, 'a').tabIndex).toBe(-1)
  })

  it('options 通道渲染的子项同样参与键盘导航', () => {
    const el = new OASRadioGroup()
    el.setAttribute('value', 'x')
    el.setAttribute(
      'options',
      JSON.stringify([
        { label: 'X', value: 'x' },
        { label: 'Y', value: 'y' },
      ]),
    )
    document.body.appendChild(el)
    const items = [...el.shadowRoot!.querySelectorAll('oas-radio')]
    items[0]!.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'ArrowDown',
        bubbles: true,
        composed: true,
        cancelable: true,
      }),
    )
    expect(el.getAttribute('value')).toBe('y')
  })
})

describe('OASRadio focus 委托', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('host.focus() 委托到 shadow 内原生 radio', () => {
    const el = new OASRadio()
    el.textContent = '选项 A'
    document.body.appendChild(el)
    el.focus()
    expect(el.shadowRoot!.activeElement).toBe(el.shadowRoot!.querySelector('input'))
  })
})

describe('OASRadio RTL 逻辑方向化', () => {
  it('圆点与文本间距走逻辑属性（flex gap），无物理方向 padding/margin', () => {
    const el = mountRadio({}, '选项 A')
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toMatch(/label \{[^}]*gap: var\(--oas-space-2\)/)
    expect(css).not.toMatch(/(padding|margin)-(left|right)/)
    expect(css).not.toMatch(/(^|[^-a-z])(left|right):\s/)
  })
})

describe('OASRadioGroup RTL 键盘镜像', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function mountRtlGroup(): OASRadioGroup {
    const el = new OASRadioGroup()
    el.setAttribute('value', 'a')
    el.setAttribute('dir', 'rtl')
    el.innerHTML = `
      <oas-radio value="a">A</oas-radio>
      <oas-radio value="b">B</oas-radio>
      <oas-radio value="c" disabled>C（禁用）</oas-radio>
      <oas-radio value="d">D</oas-radio>
    `
    document.body.appendChild(el)
    return el
  }

  function pressFrom(el: OASRadioGroup, keyName: string, fromValue: string): void {
    el.querySelector(`oas-radio[value="${fromValue}"]`)!.dispatchEvent(
      new KeyboardEvent('keydown', { key: keyName, bubbles: true, composed: true, cancelable: true }),
    )
  }

  it('dir=rtl 时水平方向键视觉镜像：ArrowLeft 前进、ArrowRight 后退', () => {
    const el = mountRtlGroup()
    pressFrom(el, 'ArrowLeft', 'a')
    expect(el.getAttribute('value')).toBe('b')
    pressFrom(el, 'ArrowRight', 'b')
    expect(el.getAttribute('value')).toBe('a')
    // 上下键语义不变
    pressFrom(el, 'ArrowDown', 'a')
    expect(el.getAttribute('value')).toBe('b')
  })
})

describe('form-associated（原生表单集成）', () => {
  const fakeInternals = (el: OASRadio) => {
    const fake = { setFormValue: vi.fn(), setValidity: vi.fn(), labels: null, form: null }
    ;(el as unknown as { internals_: unknown }).internals_ = fake
    return fake
  }

  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('静态声明 formAssociated = true；无 ElementInternals 环境下 labels/form 为 null（静默降级）', () => {
    expect((OASRadio as unknown as { formAssociated: boolean }).formAssociated).toBe(true)
    const el = mountRadio()
    expect(el.labels).toBeNull()
    expect(el.form).toBeNull()
  })

  it('选中才提交：未选中同步 null，选中后提交 value（缺省 on）', () => {
    const el = mountRadio({ name: 'g' })
    const fake = fakeInternals(el)
    // 未选中：受控属性变化点同步 null（FormData 不含该项）
    el.setAttribute('name', 'g')
    expect(fake.setFormValue).toHaveBeenLastCalledWith(null)
    // 点击选中：change 值变化点同步提交值（value 属性缺省提交 'on'，与原生一致）
    native(el).click()
    expect(fake.setFormValue).toHaveBeenLastCalledWith('on')

    const el2 = mountRadio({ name: 'g', value: 'a' })
    const fake2 = fakeInternals(el2)
    native(el2).click()
    expect(fake2.setFormValue).toHaveBeenLastCalledWith('a')
  })

  it('同名互斥：被清除项同步 null，FormData 自然只含选中的那个', () => {
    const a = mountRadio({ name: 'g', value: 'a', checked: '' }, 'A')
    const b = mountRadio({ name: 'g', value: 'b' }, 'B')
    const fakeA = fakeInternals(a)
    const fakeB = fakeInternals(b)
    native(b).click()
    expect(fakeB.setFormValue).toHaveBeenLastCalledWith('b')
    // a 的 checked 属性被互斥移除 → 其 update 值变化点同步 null
    expect(fakeA.setFormValue).toHaveBeenLastCalledWith(null)
    expect(native(a).checked).toBe(false)
  })

  it('受控 checked 属性写入/移除同步表单数据', () => {
    const el = mountRadio({ name: 'g', value: 'a' })
    const fake = fakeInternals(el)
    el.setAttribute('checked', '')
    expect(fake.setFormValue).toHaveBeenLastCalledWith('a')
    el.removeAttribute('checked')
    expect(fake.setFormValue).toHaveBeenLastCalledWith(null)
  })

  it('formResetCallback：恢复 checked 属性声明态并重同步，不派发事件', () => {
    const el = mountRadio({ name: 'g', value: 'a', checked: '' })
    const fake = fakeInternals(el)
    const events: string[] = []
    el.addEventListener('oas-change', () => events.push('change'))
    // 构造内部态与属性态漂移（编程赋值不派发 change、不动 checked 属性）
    native(el).checked = false
    expect(native(el).checked).toBe(false)
    el.formResetCallback()
    expect(native(el).checked).toBe(true)
    expect(native(el).getAttribute('aria-checked')).toBe('true')
    expect(fake.setFormValue).toHaveBeenLastCalledWith('a')
    expect(events).toEqual([])
  })

  it('required：未选中 valueMissing，选中后恢复合法', () => {
    const el = mountRadio({ name: 'g' })
    const fake = fakeInternals(el)
    el.setAttribute('required', '')
    // flag 为 true 时 message 按 Chromium 契约必须非空（基类 setValidity 会显式补 anchor 实参，只查前两个参数）
    const missing = fake.setValidity.mock.calls.at(-1)
    expect(missing?.[0]).toEqual({ valueMissing: true })
    expect(typeof missing?.[1]).toBe('string')
    expect(missing?.[1] as string).toMatch(/\S/)
    native(el).click()
    expect(fake.setValidity).toHaveBeenLastCalledWith({})
  })

  it('formDisabledCallback：表单链路禁用并入（不回写 disabled 属性防自锁），解除后恢复', () => {
    const el = mountRadio({})
    el.formDisabledCallback(true)
    expect(el.hasAttribute('disabled'), '不回写 disabled 属性（自锁防线）').toBe(false)
    expect(native(el).disabled).toBe(true)
    expect(el.hasAttribute('data-disabled')).toBe(true)
    el.formDisabledCallback(false)
    expect(native(el).disabled).toBe(false)
    expect(el.hasAttribute('data-disabled')).toBe(false)
  })

  it('label 点击（派到宿主的 click）聚焦 shadow 内原生 radio；点击内层不再重复聚焦', () => {
    const el = mountRadio()
    const spy = vi.spyOn(native(el), 'focus')
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(spy).toHaveBeenCalledTimes(1)
    spy.mockClear()
    native(el).dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(spy).not.toHaveBeenCalled()
  })

  it('focus() 转到 shadow 内原生 radio', () => {
    const el = mountRadio()
    const spy = vi.spyOn(native(el), 'focus')
    el.focus()
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('宿主点击（label 合成 click 同路径）选中；互斥清除不冲刷被清项 reset 基线', () => {
    const a = mountRadio({ name: 'g-base', value: 'a' })
    const b = mountRadio({ name: 'g-base', value: 'b', checked: '' })
    document.body.append(a, b)

    // 用户点 a（宿主 click → 内层原生 click）→ a 选中、b 被互斥清除
    a.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(a.hasAttribute('checked')).toBe(true)
    expect(b.hasAttribute('checked')).toBe(false)

    // b 的 reset 基线未被互斥清除冲刷：恢复初始书写态（选中）
    b.formResetCallback()
    expect(b.hasAttribute('checked')).toBe(true)
    // a 的基线是初始未选中：reset 回未选中
    a.formResetCallback()
    expect(a.hasAttribute('checked')).toBe(false)
  })
})

describe('OASRadioGroup required（form-associated 原生校验链）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  const fakeInternals = (el: OASRadioGroup) => {
    const fake = { setFormValue: vi.fn(), setValidity: vi.fn(), labels: null, form: null }
    ;(el as unknown as { internals_: unknown }).internals_ = fake
    return fake
  }

  function mountGroup(attrs: Record<string, string> = {}): OASRadioGroup {
    const el = new OASRadioGroup()
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    el.innerHTML = `
      <oas-radio value="a">A</oas-radio>
      <oas-radio value="b">B</oas-radio>
    `
    document.body.appendChild(el)
    return el
  }

  function itemInput(el: OASRadioGroup, value: string): HTMLInputElement {
    return el.querySelector(`oas-radio[value="${value}"]`)!.shadowRoot!.querySelector('input')!
  }

  it('声明 formAssociated = true（走 form-associated 原生校验链）', () => {
    expect((OASRadioGroup as unknown as { formAssociated: boolean }).formAssociated).toBe(true)
  })

  it('required 且无选中：setValidity valueMissing（message 按 Chromium 契约非空）', () => {
    const el = mountGroup({ required: '' })
    const fake = fakeInternals(el)
    el.setAttribute('size', 'small') // 驱动 update → 校验链同步
    const missing = fake.setValidity.mock.calls.at(-1)
    expect(missing?.[0]).toEqual({ valueMissing: true })
    expect(typeof missing?.[1]).toBe('string')
    expect(missing?.[1] as string).toMatch(/\S/)
  })

  it('required 且已有选中：校验通过 setValidity({})', () => {
    const el = mountGroup({ required: '', value: 'a' })
    const fake = fakeInternals(el)
    el.setAttribute('size', 'small')
    expect(fake.setValidity).toHaveBeenLastCalledWith({})
  })

  it('用户选中子项：校验恢复通过 + FormData 收到选中值', () => {
    const el = mountGroup({ required: '' })
    const fake = fakeInternals(el)
    itemInput(el, 'b').click()
    expect(fake.setValidity).toHaveBeenLastCalledWith({})
    expect(fake.setFormValue).toHaveBeenLastCalledWith('b')
    expect(el.getAttribute('value')).toBe('b')
  })

  it('无选中提交 null（FormData 不含此项）；未设 required 时恒通过', () => {
    const el = mountGroup()
    const fake = fakeInternals(el)
    el.setAttribute('size', 'small')
    expect(fake.setFormValue).toHaveBeenLastCalledWith(null)
    expect(fake.setValidity).toHaveBeenLastCalledWith({})
  })

  it('formResetCallback：恢复初始 value 基线（用户选中后 reset 回初始选中项）', () => {
    const el = mountGroup({ value: 'a' })
    const fake = fakeInternals(el)
    itemInput(el, 'b').click()
    expect(el.getAttribute('value')).toBe('b')
    el.formResetCallback()
    expect(el.getAttribute('value'), 'reset 应恢复初始选中 a').toBe('a')
    expect(fake.setFormValue).toHaveBeenLastCalledWith('a')
    expect(itemInput(el, 'a').checked).toBe(true)
    expect(itemInput(el, 'b').checked).toBe(false)
  })

  it('oas-form 收集组值：collectFields 纳入 radio-group（value 属性通道）', async () => {
    const { OASForm } = await import('../form/index.js')
    const form = new OASForm()
    form.innerHTML =
      '<oas-radio-group name="plan" value="b"><oas-radio value="a">A</oas-radio><oas-radio value="b">B</oas-radio></oas-radio-group>'
    document.body.appendChild(form)
    let detail: unknown
    form.addEventListener('oas-submit', (e) => (detail = (e as CustomEvent).detail))
    form.submit()
    expect((detail as { values: Record<string, string> }).values.plan).toBe('b')
  })
})

describe('oas-radio-group × config-provider size 注入（injectValue 改动回归）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('provider size=large：组内 options 子项跟随（与改动前逐字一致）', async () => {
    const { OASConfigProvider } = await import('../../framework/config-provider/index.js')
    const provider = new OASConfigProvider()
    provider.setAttribute('size', 'large')
    provider.innerHTML = '<oas-radio-group options=\'[{"label":"A","value":"a"}]\'></oas-radio-group>'
    document.body.appendChild(provider)
    const group = provider.querySelector('oas-radio-group')!
    await new Promise((r) => setTimeout(r, 0))
    expect(group.shadowRoot!.querySelector('oas-radio')?.getAttribute('data-size')).toBe('large')
  })
})

describe('OASRadio value property（公开读/写通道）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('get value 返回提交值语义（对齐原生 radio.value）：缺省 on，与选中态分立', () => {
    const el = mountRadio({ value: 'a' })
    expect(el.value).toBe('a')
    expect(native(el).checked).toBe(false)
    native(el).click()
    expect(el.hasAttribute('checked')).toBe(true)
    expect(el.value).toBe('a') // value 是提交值本身，选中与否走 checked 通道
    el.setAttribute('value', 'b')
    expect(el.value).toBe('b')
    const bare = mountRadio()
    expect(bare.value).toBe('on')
  })

  it('set value 写受控属性并同步 FormData 提交口径，不派发事件', () => {
    const el = mountRadio({ name: 'g', value: 'a', checked: '' })
    const fake = { setFormValue: vi.fn(), setValidity: vi.fn(), labels: null, form: null }
    ;(el as unknown as { internals_: unknown }).internals_ = fake
    let fired = 0
    el.addEventListener('oas-change', () => fired++)
    el.value = 'b'
    expect(el.getAttribute('value')).toBe('b')
    expect(el.value).toBe('b')
    expect(fake.setFormValue).toHaveBeenLastCalledWith('b') // 选中态下提交值随写刷新
    expect(fired).toBe(0)
  })

  it("'value' in el === true（访问器在原型上、非实例 expando）", () => {
    const el = mountRadio()
    expect('value' in el).toBe(true)
    const desc = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')
    expect(desc).toBeDefined()
    expect(typeof desc!.get).toBe('function')
    expect(typeof desc!.set).toBe('function')
    el.value = 'b'
    expect(Object.hasOwn(el, 'value')).toBe(false)
  })
})

// ---------------------------------------------------------------------------
// 组托管表单去重（T77）：组内子 <oas-radio> 由 oas-radio-group 作为唯一表单提交者——
// 组 collect() 打 data-group-managed 标记，子项 getFormValue() 命中标记返回 null，
// 不再把组内互斥 name（oas-radio-group-N）泄漏进 new FormData(form)；独立使用的
// <oas-radio name="x" checked> 保持原有 x=y 提交语义；组托管子项 reset 恢复权归组
// （form.reset 逐元素回调时不得覆盖组 value 基线下发的选中态）。
// ---------------------------------------------------------------------------

describe('OASRadio 组托管表单去重', () => {
  const fakeInternals = (el: OASRadio) => {
    const fake = { setFormValue: vi.fn(), setValidity: vi.fn(), labels: null, form: null }
    ;(el as unknown as { internals_: unknown }).internals_ = fake
    return fake
  }

  function mountGroup(html: string, attrs: Record<string, string> = {}): OASRadioGroup {
    const g = document.createElement('oas-radio-group') as OASRadioGroup
    for (const [k, v] of Object.entries(attrs)) g.setAttribute(k, v)
    g.innerHTML = html
    document.body.appendChild(g)
    return g
  }

  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('组内子项打 data-group-managed 标记且 getFormValue() 返回 null（groupName 不泄漏进 FormData）', () => {
    const g = mountGroup('<oas-radio value="m" checked></oas-radio><oas-radio value="f"></oas-radio>', {
      name: 'gender',
      value: 'm',
    })
    const radios = g.querySelectorAll('oas-radio')
    expect(radios.length).toBe(2)
    for (const r of radios) {
      expect(r.hasAttribute('data-group-managed'), '组托管标记在场').toBe(true)
      expect((r as unknown as { getFormValue(): string | null }).getFormValue(), '组内子项不提交').toBeNull()
    }
  })

  it('组内子项的 FormData 通道收到 null（syncFormValue 经 fakeInternals 断言）', () => {
    const g = mountGroup('<oas-radio value="m" checked></oas-radio>', { name: 'gender', value: 'm' })
    const first = g.querySelector('oas-radio') as OASRadio
    const fake = fakeInternals(first)
    first.setAttribute('value', 'm') // 触发 attributeChangedCallback → update → syncFormValue
    expect(fake.setFormValue).toHaveBeenLastCalledWith(null)
  })

  it('独立 radio（不在组内）保持 checked 提交语义（x=y）', () => {
    const r = mountRadio({ name: 'x', value: 'y', checked: '' })
    const fake = fakeInternals(r)
    expect(r.hasAttribute('data-group-managed'), '独立子项无组托管标记').toBe(false)
    r.setAttribute('checked', '') // 触发 update → syncFormValue
    expect(fake.setFormValue).toHaveBeenLastCalledWith('y')
  })

  it('组托管子项 formResetCallback 早退（恢复权归组，不覆盖组 value 基线下发的选中态）', () => {
    // 子项初始 checked（initialChecked=true），但组 value 基线指向 f → collect 下发 m 为 unchecked
    const g = mountGroup('<oas-radio value="m" checked></oas-radio><oas-radio value="f" checked></oas-radio>', {
      name: 'gender',
      value: 'f',
    })
    const m = g.querySelector<HTMLElement>('oas-radio[value="m"]')!
    // 组基线下发后 m 未选中（同名互斥）
    expect(m.hasAttribute('checked'), '组基线下发：m 未选中').toBe(false)
    ;(m as unknown as { formResetCallback(): void }).formResetCallback()
    expect(m.hasAttribute('checked'), '组托管子项 reset 不恢复自身 initialChecked（否则与组 value 基线打架）').toBe(
      false,
    )
  })
})

it('SSR 运行时 collect 不写 data-group-managed / name（快照确定性契约），祖先兜底仍判组托管', () => {
  // collect 在 SSR renderToString 时也会执行：客户端运行时标记（托管标记 / 组内互斥 name）
  // 写进 SSR HTML 快照会破坏属性契约与确定性（T77 回归）——SSR 阶段两者均跳过；
  // 禁 JS 时子项不随原生表单提交（由服务端校验），水合后写真实标记与 name 恢复去重与互斥
  const w = window as Window & { __OAS_SSR__?: boolean }
  w.__OAS_SSR__ = true
  try {
    const g = document.createElement('oas-radio-group')
    g.setAttribute('name', 'gender')
    g.setAttribute('value', 'm')
    g.innerHTML = '<oas-radio value="m" checked></oas-radio>'
    document.body.appendChild(g)
    const r = g.querySelector('oas-radio') as OASRadio
    expect(r.hasAttribute('data-group-managed'), 'SSR 快照不含客户端托管标记').toBe(false)
    expect(r.hasAttribute('name'), 'SSR 快照不含组内互斥 name').toBe(false)
    // 零属性 DOM 祖先兜底：打标前的窗口期也不误以独立 radio 身份提交
    expect((r as unknown as { isGroupManaged(): boolean }).isGroupManaged(), 'DOM 祖先兜底仍判组托管').toBe(true)
    expect((r as unknown as { getFormValue(): string | null }).getFormValue(), 'SSR 下仍不误提交').toBeNull()
  } finally {
    delete w.__OAS_SSR__
    document.body.innerHTML = ''
  }
})

describe('OASRadioGroup 表单集成', () => {
  function mountGroup(html: string, attrs: Record<string, string> = {}): OASRadioGroup {
    const g = document.createElement('oas-radio-group') as OASRadioGroup
    for (const [k, v] of Object.entries(attrs)) g.setAttribute(k, v)
    g.innerHTML = html
    document.body.appendChild(g)
    return g
  }

  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('组 getFormValue：有选中返回选中值、无选中返回 null（FormData 零 entry）', () => {
    const g = mountGroup('<oas-radio value="m" checked></oas-radio>', { name: 'gender', value: 'm' })
    expect((g as unknown as { getFormValue(): string | null }).getFormValue()).toBe('m')
    const g2 = mountGroup('<oas-radio value="m"></oas-radio>', { name: 'gender' })
    expect((g2 as unknown as { getFormValue(): string | null }).getFormValue(), '无选中提交 null').toBeNull()
  })

  it('组 formResetCallback：恢复 value 基线并重下发子项选中态', () => {
    const g = mountGroup('<oas-radio value="m"></oas-radio><oas-radio value="f"></oas-radio>', {
      name: 'gender',
      value: 'f',
    })
    const m = g.querySelector<HTMLElement>('oas-radio[value="m"]')!
    const f = g.querySelector<HTMLElement>('oas-radio[value="f"]')!
    // 用户选中 m（置脏 + 组 value 同步）
    m.querySelector === null // noop 保类型
    ;(m as unknown as { shadowRoot: ShadowRoot }).shadowRoot?.querySelector('input')?.click()
    expect(g.getAttribute('value')).toBe('m')
    // reset：恢复基线 f
    ;(g as unknown as { formResetCallback(): void }).formResetCallback()
    expect(g.getAttribute('value'), '组 reset 恢复 value 基线').toBe('f')
    expect(f.hasAttribute('checked'), '基线子项恢复选中').toBe(true)
    expect(m.hasAttribute('checked'), '非基线子项未选中').toBe(false)
  })
})

describe('size 别名等价（radio / radio-group）', () => {
  it('单项 size 接受 sm/md/lg', () => {
    const el = mountRadio({ size: 'sm' })
    expect(el.getAttribute('data-size')).toBe('small')
    el.setAttribute('size', 'lg')
    expect(el.getAttribute('data-size')).toBe('large')
    el.setAttribute('size', 'md')
    expect(el.getAttribute('data-size')).toBe('medium')
    el.remove()
  })

  it('组 size 接受 sm/lg 别名下发全称，缺省不下发', () => {
    const g = new OASRadioGroup()
    g.setAttribute('size', 'sm')
    const r = new OASRadio()
    g.appendChild(r)
    document.body.appendChild(g)
    expect(r.getAttribute('data-group-size')).toBe('small')
    expect(r.getAttribute('data-size')).toBe('small')
    g.setAttribute('size', 'lg')
    expect(r.getAttribute('data-group-size')).toBe('large')
    g.removeAttribute('size')
    expect(r.hasAttribute('data-group-size')).toBe(false)
    g.remove()
  })
})
