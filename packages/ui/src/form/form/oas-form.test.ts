import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { OASForm, registerFormControl, parseNamePath } from './index.js'

/** select 默认 portal：面板查询双位置（组件 shadow 落空查 body 级 portal 宿主） */
function panelRootOf(comp: Element): ParentNode {
  if (comp.shadowRoot!.querySelector('.dropdown, .listbox')) return comp.shadowRoot!
  const host = document.querySelector('.oas-portal-select')
  return host?.shadowRoot ?? comp.shadowRoot!
}

import type { Rule } from './index.js'
import { OASFormItem } from '../form-item/index.js'
import { OASInput } from '../input/index.js'
import { setLocale } from '@oas-ui/i18n'
import { readShadowStyleText } from '@oas-ui/core/styles'
import '../switch/index.js'
import '../transfer/index.js'
import '../checkbox/index.js'
import '../cascader/index.js'
import '../radio/index.js'
import '../picker/index.js'
import '../dynamic-tags/index.js'
import '../chips-input/index.js'
import '../select/index.js'
import '../combobox/index.js'
import '../auto-complete/index.js'
function mount(): OASForm {
  const el = new OASForm()
  el.setAttribute(
    'rules',
    JSON.stringify({
      name: [{ required: true, message: '请输入姓名' }],
      email: [
        { required: true, message: '请输入邮箱' },
        { pattern: '^\\S+@\\S+$', message: '邮箱格式不正确' },
      ],
    }),
  )
  el.innerHTML = `
    <oas-input name="name" value=""></oas-input>
    <oas-input name="email" value=""></oas-input>
  `
  document.body.appendChild(el)
  return el
}

describe('OASForm', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('渲染原生 form，含 slot', async () => {
    const el = mount()
    await Promise.resolve()
    expect(el.shadowRoot!.querySelectorAll('form').length).toBe(1)
    expect(el.shadowRoot!.querySelectorAll('slot:not([name])').length).toBe(1)
  })

  it('校验通过时派发 oas-submit，detail 携带 values', () => {
    const el = mount()
    const name = el.querySelector('oas-input[name="name"]')!
    const email = el.querySelector('oas-input[name="email"]')!
    name.setAttribute('value', '张三')
    email.setAttribute('value', 'zhang@example.com')
    let detail: unknown
    el.addEventListener('oas-submit', (e: Event) => (detail = (e as CustomEvent).detail))
    el.shadowRoot!.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    expect((detail as { values: Record<string, string> }).values).toEqual({
      name: '张三',
      email: 'zhang@example.com',
    })
  })

  it('submit() 走 requestSubmit：校验通过时与点击提交派发同样的 oas-submit 与 values', () => {
    const el = mount()
    const name = el.querySelector('oas-input[name="name"]')!
    const email = el.querySelector('oas-input[name="email"]')!
    name.setAttribute('value', '张三')
    email.setAttribute('value', 'zhang@example.com')
    let detail: unknown
    el.addEventListener('oas-submit', (e: Event) => (detail = (e as CustomEvent).detail))
    el.submit()
    expect((detail as { values: Record<string, string> }).values).toEqual({
      name: '张三',
      email: 'zhang@example.com',
    })
  })

  it('submit() 校验失败路径派发 oas-validate-fail，不派发 oas-submit', () => {
    const el = mount()
    let submitFired = 0
    let failDetail: unknown
    el.addEventListener('oas-submit', () => submitFired++)
    el.addEventListener('oas-validate-fail', (e: Event) => (failDetail = (e as CustomEvent).detail))
    el.submit()
    expect(submitFired).toBe(0)
    const name = el.querySelector('oas-input[name="name"]')!
    expect(name.hasAttribute('aria-invalid')).toBe(true)
    expect((failDetail as { errors: Record<string, string> }).errors.name).toBe('请输入姓名')
  })

  it('collectFields 覆盖常用控件（switch/transfer/date-picker/slider/rate）', () => {
    const el = new OASForm()
    el.innerHTML = `
      <oas-switch name="enabled" checked></oas-switch>
      <oas-transfer name="sel" value='["a","b"]'></oas-transfer>
      <oas-date-picker name="birth" value="2026-08-27"></oas-date-picker>
      <oas-slider name="age" value="25"></oas-slider>
      <oas-rate name="score" value="4"></oas-rate>
    `
    document.body.appendChild(el)
    let detail: unknown
    el.addEventListener('oas-submit', (e: Event) => (detail = (e as CustomEvent).detail))
    el.shadowRoot!.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    expect((detail as { values: Record<string, string> }).values).toEqual({
      enabled: 'true',
      sel: '["a","b"]',
      birth: '2026-08-27',
      age: '25',
      score: '4',
    })
  })

  it('collectFields 覆盖 dynamic-input（model-value 通道，复合系遗留补注册）', () => {
    const el = new OASForm()
    el.innerHTML = `
      <oas-dynamic-input name="env" model-value='[{"key":"A","value":"1"}]'></oas-dynamic-input>
    `
    document.body.appendChild(el)
    let detail: unknown
    el.addEventListener('oas-submit', (e: Event) => (detail = (e as CustomEvent).detail))
    el.shadowRoot!.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    expect((detail as { values: Record<string, string> }).values).toEqual({
      env: '[{"key":"A","value":"1"}]',
    })
  })

  it('内置注册表含 oas-picker：values 收集 / required 拦截 / reset 恢复 / initial-values 驱动（回归）', () => {
    const COLORS = '[{"label":"颜色","items":[{"label":"黑"},{"label":"白"}]}]'
    const mk = (attrs: Record<string, string>, inner: string): OASForm => {
      const el = new OASForm()
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
      el.innerHTML = inner
      document.body.appendChild(el)
      return el
    }
    const RULES = JSON.stringify({ spec: [{ required: true, message: '必选规格' }] })
    const el = mk(
      { rules: RULES },
      `<oas-picker name="spec" columns='${COLORS}' value='["黑"]'></oas-picker><oas-input name="title"></oas-input>`,
    )
    const submitted: Array<Record<string, string>> = []
    el.addEventListener('oas-submit', (e) => submitted.push((e as CustomEvent).detail.values))
    el.submit()
    expect(submitted.length).toBe(1)
    expect(submitted[0]!.spec, 'values 含 picker 字段').toBe('["黑"]')

    // required 空值被拦（实证形态：必填空值照样提交成功）
    const el2 = mk({ rules: RULES }, `<oas-picker name="spec" columns='[{"items":[]}]'></oas-picker>`)
    const fails: unknown[] = []
    const subs: unknown[] = []
    el2.addEventListener('oas-validate-fail', (e) => fails.push(e))
    el2.addEventListener('oas-submit', (e) => subs.push(e))
    el2.submit()
    expect(fails.length, '必填空 picker 应拦截').toBe(1)
    expect(subs.length, '必填空 picker 不得提交').toBe(0)

    // reset 恢复 initial-values
    const el3 = mk(
      { 'initial-values': '{"spec":["白"]}' },
      `<oas-picker name="spec" columns='${COLORS}' value='["黑"]'></oas-picker>`,
    )
    el3.reset()
    expect(el3.querySelector('oas-picker')!.getAttribute('value'), 'reset 恢复初始值').toBe('["白"]')
  })

  it('默认 input 档：picker 滚轮选值触发字段校验 + 选择类控件改对即清（回归）', async () => {
    const el = new OASForm()
    el.setAttribute('rules', JSON.stringify({ spec: [{ required: true, message: '必选规格' }] }))
    el.innerHTML =
      `<oas-picker name="spec" columns='[{"items":[]}]'></oas-picker>` +
      `<oas-picker name="color" columns='[{"label":"颜色","items":[{"label":"黑"},{"label":"白"}]}]' value='["黑"]'></oas-picker>`
    document.body.appendChild(el)
    // 先提交制造错误（spec 空）
    el.submit()
    expect(Object.hasOwn(el.getErrors(), 'spec')).toBe(true)
    // 改对（给 spec 设置 columns 并滚动选值）→ oas-change 触发复校清错
    const picker = el.querySelector('oas-picker[name="spec"]')!
    picker.setAttribute('columns', '[{"label":"规格","items":[{"label":"甲"},{"label":"乙"}]}]')
    await new Promise((r) => setTimeout(r, 200))
    const col = picker.shadowRoot!.querySelector('.column') as HTMLElement
    col.scrollTop = 36
    col.dispatchEvent(new Event('scroll'))
    await new Promise((r) => setTimeout(r, 300))
    expect(Object.hasOwn(el.getErrors(), 'spec'), 'oas-change 清错').toBe(false)
  })

  it('change 档已出错字段的 oas-change 不重复校验（回归：曾 triggerEvents + clearOnEdit 双触发）', () => {
    let calls = 0
    const el = new OASForm()
    el.setAttribute('validate-trigger', 'change')
    // validator 是函数：必须走 property 通道（JSON 序列化丢函数）
    el.rules = {
      spec: [
        {
          validator: () => {
            calls++
            return calls > 1 || '再想想'
          },
        },
      ],
    }
    el.innerHTML = `<oas-picker name="spec" columns='[{"label":"颜色","items":[{"label":"黑"},{"label":"白"}]}]'></oas-picker>`
    document.body.appendChild(el)
    el.submit()
    expect(calls, '提交校验一次').toBe(1)
    // change 档字段出错后，oas-change 触发档校验一次（clearOnEdit 不得叠加第二次）
    const picker = el.querySelector('oas-picker')!
    const col = picker.shadowRoot!.querySelector('.column') as HTMLElement
    col.scrollTop = 36
    col.dispatchEvent(new Event('scroll'))
    return new Promise((r) => setTimeout(r, 300)).then(() => {
      expect(calls, 'oas-change 只校验一次（不双触发）').toBe(2)
    })
  })

  it('registerFormControl 允许收集自定义控件', () => {
    const unreg = registerFormControl('oas-custom-field', (el) => el.getAttribute('model-value'))
    try {
      const el = new OASForm()
      el.innerHTML = '<oas-custom-field name="x" model-value="hello"></oas-custom-field>'
      document.body.appendChild(el)
      let detail: unknown
      el.addEventListener('oas-submit', (e: Event) => (detail = (e as CustomEvent).detail))
      el.shadowRoot!.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
      expect((detail as { values: Record<string, string> }).values).toEqual({ x: 'hello' })
    } finally {
      unreg()
    }
  })

  it('校验失败不派发 oas-submit，错误项标记 aria-invalid', () => {
    const el = mount()
    let fired = 0
    el.addEventListener('oas-submit', () => fired++)
    el.shadowRoot!.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    expect(fired).toBe(0)
    const name = el.querySelector('oas-input[name="name"]')!
    expect(name.hasAttribute('aria-invalid')).toBe(true)
  })

  it('pattern 不匹配时校验失败，getErrors 含错误消息', () => {
    const el = mount()
    el.querySelector('oas-input[name="name"]')!.setAttribute('value', '李四')
    el.querySelector('oas-input[name="email"]')!.setAttribute('value', 'bad-email')
    let fired = 0
    el.addEventListener('oas-submit', () => fired++)
    el.shadowRoot!.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    expect(fired).toBe(0)
    const errors = (el as unknown as OASForm).getErrors()
    expect(Object.values(errors).some((m) => m.includes('邮箱格式'))).toBe(true)
  })

  it('校验失败后字段后有 .error-text 显示 message，修正后移除', () => {
    const el = mount()
    const submit = () => el.shadowRoot!.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    const name = el.querySelector('oas-input[name="name"]')!
    const email = el.querySelector('oas-input[name="email"]')!

    // 首次提交全部为空，两个字段都校验失败
    submit()
    expect(name.hasAttribute('aria-invalid')).toBe(true)
    expect(email.hasAttribute('aria-invalid')).toBe(true)
    const nameError = name.nextElementSibling!
    expect(nameError.classList.contains('error-text')).toBe(true)
    expect(nameError.textContent).toBe('请输入姓名')
    expect(email.nextElementSibling!.textContent).toBe('请输入邮箱')

    // 修正后重新校验通过，错误元素移除
    name.setAttribute('value', '张三')
    email.setAttribute('value', 'zhang@example.com')
    submit()
    expect(name.hasAttribute('aria-invalid')).toBe(false)
    expect(email.hasAttribute('aria-invalid')).toBe(false)
    expect(el.querySelector('.error-text')).toBeNull()
  })
})

describe('OASForm 行内布局（inline）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function mountInline(attrs: Record<string, string> = {}): OASForm {
    const el = new OASForm()
    el.setAttribute('inline', '')
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    document.body.appendChild(el)
    return el
  }

  it('inline：form 元素为可换行 flex 行，项间距默认 var(--oas-space-4)', () => {
    const el = mountInline()
    const form = el.shadowRoot!.querySelector('form')!
    expect(form.style.display).toBe('flex')
    expect(form.style.flexWrap).toBe('wrap')
    expect(form.style.alignItems).toBe('flex-start')
    expect(form.style.gap).toBe('var(--oas-space-4)')
  })

  it('inline：gap 属性可覆盖默认项间距', () => {
    const el = mountInline({ gap: 'var(--oas-space-2)' })
    const form = el.shadowRoot!.querySelector('form')!
    expect(form.style.gap).toBe('var(--oas-space-2)')
  })

  it('inline：host 暴露 --oas-form-layout=inline 与 --oas-form-label-align=left', () => {
    const el = mountInline()
    expect(el.style.getPropertyValue('--oas-form-layout')).toBe('inline')
    expect(el.style.getPropertyValue('--oas-form-label-align')).toBe('left')
  })

  it('inline 与 layout 并存：inline 优先于 grid（display flex、无 grid 列）', () => {
    const el = mountInline({ layout: 'grid' })
    const form = el.shadowRoot!.querySelector('form')!
    expect(form.style.display).toBe('flex')
    expect(form.style.gridTemplateColumns).toBe('')
  })

  it('inline 移除后回退 vertical（块级、无 flex）', () => {
    const el = mountInline()
    const form = el.shadowRoot!.querySelector('form')!
    el.removeAttribute('inline')
    expect(form.style.display).toBe('block')
    expect(form.style.flexWrap).toBe('')
    expect(el.style.getPropertyValue('--oas-form-layout')).toBe('vertical')
  })

  it('inline：form-item 感知行内模式（label-align 强制 left、label-width 自动）', () => {
    const el = new OASForm()
    el.setAttribute('inline', '')
    el.setAttribute('label-width', '120px')
    const item = new OASFormItem()
    item.setAttribute('label', '姓名')
    item.innerHTML = '<oas-input name="name"></oas-input>'
    el.appendChild(item)
    document.body.appendChild(el)
    expect(item.dataset.formLayout).toBe('inline')
    expect(item.dataset.formLabelAlign).toBe('left')
    expect(item.style.getPropertyValue('--oas-form-label-width')).toBe('')
  })

  it('inline：form-item 的 span 忽略（gridColumn 清空）', () => {
    const el = new OASForm()
    el.setAttribute('inline', '')
    const item = new OASFormItem()
    item.setAttribute('span', '6')
    item.innerHTML = '<oas-input name="name"></oas-input>'
    el.appendChild(item)
    document.body.appendChild(el)
    expect(item.style.gridColumn).toBe('')
  })

  it('inline 运行时切换 grid ↔ inline，form-item 即时重刷（refreshLayout 链路）', () => {
    const el = new OASForm()
    const item = new OASFormItem()
    item.innerHTML = '<oas-input name="name"></oas-input>'
    el.appendChild(item)
    document.body.appendChild(el)
    expect(item.dataset.formLabelAlign).toBe('top')

    el.setAttribute('inline', '')
    expect(item.dataset.formLayout).toBe('inline')
    expect(item.dataset.formLabelAlign).toBe('left')

    el.removeAttribute('inline')
    el.setAttribute('layout', 'grid')
    expect(item.dataset.formLayout).toBeUndefined()
    expect(item.dataset.formLabelAlign).toBe('top')
    expect(item.style.gridColumn).toBe('span 24')
  })

  it('inline：校验失败错误文本写入 form-item 错误位（角色 alert 可见）', () => {
    const el = new OASForm()
    el.setAttribute('inline', '')
    el.setAttribute('rules', JSON.stringify({ name: [{ required: true, message: '请输入用户名' }] }))
    const item = new OASFormItem()
    item.setAttribute('label', '用户名')
    item.setAttribute('required', '')
    item.innerHTML = '<oas-input name="name"></oas-input>'
    el.appendChild(item)
    document.body.appendChild(el)
    el.shadowRoot!.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    const input = item.querySelector('oas-input')!
    expect(input.hasAttribute('aria-invalid')).toBe(true)
    const err = item.shadowRoot!.querySelector('[part="error"]')!
    expect(err.hasAttribute('hidden')).toBe(false)
    expect(err.textContent).toBe('请输入用户名')
  })
})

describe('OASForm 栅格布局增强', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('layout="grid"：form 元素 24 列 grid + gap', () => {
    const el = new OASForm()
    el.setAttribute('layout', 'grid')
    el.setAttribute('gap', 'var(--oas-space-4)')
    document.body.appendChild(el)
    const form = el.shadowRoot!.querySelector('form')!
    expect(form.style.display).toBe('grid')
    expect(form.style.gridTemplateColumns).toBe('repeat(24, 1fr)')
    expect(form.style.gap).toBe('var(--oas-space-4)')
  })

  it('layout 非枚举值回退 vertical（块级、无 grid）', () => {
    const el = new OASForm()
    el.setAttribute('layout', 'inline')
    document.body.appendChild(el)
    const form = el.shadowRoot!.querySelector('form')!
    expect(form.style.display).toBe('block')
    expect(form.style.gridTemplateColumns).toBe('')
  })

  it('layout 运行时切换 grid ↔ vertical', () => {
    const el = new OASForm()
    document.body.appendChild(el)
    const form = el.shadowRoot!.querySelector('form')!
    el.setAttribute('layout', 'grid')
    expect(form.style.display).toBe('grid')
    el.setAttribute('layout', 'vertical')
    expect(form.style.display).toBe('block')
    expect(form.style.gridTemplateColumns).toBe('')
  })

  it('grid 模式下 form-item 的 label-align 默认 top', () => {
    const el = new OASForm()
    el.setAttribute('layout', 'grid')
    const item = new OASFormItem()
    item.innerHTML = '<oas-input name="name"></oas-input>'
    el.appendChild(item)
    document.body.appendChild(el)
    expect(item.dataset.formLabelAlign).toBe('top')
  })

  it('校验失败错误提示写入 form-item 错误位（字段后不插入 div）', () => {
    const el = new OASForm()
    el.setAttribute('rules', JSON.stringify({ name: [{ required: true, message: '请输入姓名' }] }))
    const item = new OASFormItem()
    item.setAttribute('label', '姓名')
    item.innerHTML = '<oas-input name="name"></oas-input>'
    el.appendChild(item)
    document.body.appendChild(el)
    const submit = () => el.shadowRoot!.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))

    submit()
    const input = item.querySelector('oas-input')!
    expect(input.hasAttribute('aria-invalid')).toBe(true)
    expect(input.nextElementSibling).toBeNull()
    const err = item.shadowRoot!.querySelector('[part="error"]')!
    expect(err.hasAttribute('hidden')).toBe(false)
    expect(err.textContent).toBe('请输入姓名')

    input.setAttribute('value', '张三')
    submit()
    expect(err.hasAttribute('hidden')).toBe(true)
  })

  it('form-item 与裸字段混合：错误提示分别路由，互不影响', () => {
    const el = new OASForm()
    el.setAttribute(
      'rules',
      JSON.stringify({
        a: [{ required: true, message: 'A 必填' }],
        b: [{ required: true, message: 'B 必填' }],
      }),
    )
    const item = new OASFormItem()
    item.innerHTML = '<oas-input name="a"></oas-input>'
    el.appendChild(item)
    el.insertAdjacentHTML('beforeend', '<oas-input name="b"></oas-input>')
    document.body.appendChild(el)
    el.shadowRoot!.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))

    const a = el.querySelector('oas-input[name="a"]')!
    const b = el.querySelector('oas-input[name="b"]')!
    expect(a.nextElementSibling).toBeNull() // a 被 form-item 收编
    expect(b.nextElementSibling!.classList.contains('error-text')).toBe(true) // b 裸字段保持旧行为
    expect(item.shadowRoot!.querySelector('[part="error"]')!.textContent).toBe('A 必填')
  })
})

describe('OASForm 表单级 disabled', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function mountForm(fields: string, attrs: Record<string, string> = {}): OASForm {
    const el = new OASForm()
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    el.innerHTML = fields
    document.body.appendChild(el)
    return el
  }

  it('form disabled：字段经 formDisabled 通道并入 injectDisabled 禁用（镜像 data-disabled + 内层禁用），不回写字段 disabled 属性防自锁', () => {
    const el = mountForm('<oas-input name="name" value="x"></oas-input>', { disabled: '' })
    const field = el.querySelector('oas-input') as OASInput
    expect(field instanceof OASInput).toBe(true)
    expect(field.hasAttribute('disabled')).toBe(false)
    expect(field.hasAttribute('data-disabled')).toBe(true)
    const inner = field.shadowRoot!.querySelector('input') as HTMLInputElement
    expect(inner.disabled).toBe(true)
  })

  it('移除 form disabled：字段恢复可用（镜像清除、内层解禁）', () => {
    const el = mountForm('<oas-input name="name" value="x"></oas-input>', { disabled: '' })
    const field = el.querySelector('oas-input') as OASInput
    expect(field.hasAttribute('data-disabled')).toBe(true)
    el.removeAttribute('disabled')
    expect(field.hasAttribute('data-disabled')).toBe(false)
    const inner = field.shadowRoot!.querySelector('input') as HTMLInputElement
    expect(inner.disabled).toBe(false)
  })

  it('form disabled + 字段 disabled-skip：表单链路禁用优先于豁免（对齐 formDisabledCallback 原生语义，fieldset 场景一致）', () => {
    const el = mountForm('<oas-input name="name" value="x" disabled-skip></oas-input>', { disabled: '' })
    const field = el.querySelector('oas-input') as OASInput
    expect(field.hasAttribute('data-disabled')).toBe(true)
    el.removeAttribute('disabled')
    expect(field.hasAttribute('data-disabled')).toBe(false)
  })

  it('form disabled 时提交跳过校验：空必填字段不拦截 oas-submit', () => {
    const el = mountForm('<oas-input name="name" value=""></oas-input>', {
      disabled: '',
      rules: JSON.stringify({ name: [{ required: true, message: '必填' }] }),
    })
    let fired = 0
    let failed = 0
    el.addEventListener('oas-submit', () => fired++)
    el.addEventListener('oas-validate-fail', () => failed++)
    el.submit()
    expect(fired).toBe(1)
    expect(failed).toBe(0)
  })

  it('form disabled + disabled-skip 字段同样跳过校验（表单链路优先于豁免）：空必填不拦截 oas-submit', () => {
    const el = mountForm('<oas-input name="name" value="" disabled-skip></oas-input>', {
      disabled: '',
      rules: JSON.stringify({ name: [{ required: true, message: '必填' }] }),
    })
    let fired = 0
    let failed = 0
    el.addEventListener('oas-submit', () => fired++)
    el.addEventListener('oas-validate-fail', () => failed++)
    el.submit()
    expect(fired).toBe(1)
    expect(failed).toBe(0)
  })

  it('字段自身 disabled 恒禁：form 解除禁用后不连带解除字段自身禁用', () => {
    const el = mountForm('<oas-input name="name" value="x" disabled></oas-input>', { disabled: '' })
    const field = el.querySelector('oas-input') as OASInput
    const inner = field.shadowRoot!.querySelector('input') as HTMLInputElement
    expect(inner.disabled).toBe(true)
    el.removeAttribute('disabled')
    expect(inner.disabled).toBe(true)
  })

  it('非 form-associated 字段（未升级元素）按属性回退判定：form disabled 时同样跳过校验', () => {
    const el = mountForm(
      '<oas-textarea name="a" value="" disabled-skip></oas-textarea><oas-textarea name="b" value=""></oas-textarea>',
      {
        disabled: '',
        rules: JSON.stringify({
          a: [{ required: true, message: 'A 必填' }],
          b: [{ required: true, message: 'B 必填' }],
        }),
      },
    )
    let fired = 0
    let failed = 0
    el.addEventListener('oas-submit', () => fired++)
    el.addEventListener('oas-validate-fail', (e) => failed++)
    el.submit()
    expect(fired).toBe(1)
    expect(failed).toBe(0)
  })
})

describe('OASForm scroll-to-first-error', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
    vi.unstubAllGlobals()
  })

  function mountForm(fields: string, attrs: Record<string, string> = {}): OASForm {
    const el = new OASForm()
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    el.innerHTML = fields
    document.body.appendChild(el)
    return el
  }

  function stubScrollIntoView(): { calls: ScrollIntoViewOptions[]; restore: () => void } {
    const calls: ScrollIntoViewOptions[] = []
    const orig = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = function (this: Element, opts?: ScrollIntoViewOptions) {
      if (opts) calls.push(opts)
    }
    return {
      calls,
      restore: () => {
        Element.prototype.scrollIntoView = orig
      },
    }
  }

  function rules(): string {
    return JSON.stringify({
      a: [{ required: true, message: 'A 必填' }],
      b: [{ required: true, message: 'B 必填' }],
    })
  }

  it('设置属性时校验失败平滑滚动到首个错误字段并聚焦其控件', () => {
    const stub = stubScrollIntoView()
    try {
      const el = mountForm('<oas-input name="a" value="ok"></oas-input><oas-input name="b" value=""></oas-input>', {
        'scroll-to-first-error': '',
        rules: rules(),
      })
      let failed = 0
      el.addEventListener('oas-validate-fail', () => failed++)
      el.submit()
      expect(failed).toBe(1)
      expect(stub.calls).toEqual([{ behavior: 'smooth', block: 'center' }])
      // activeElement 不穿 shadow 边界：聚焦内层 input 时报告宿主
      const b = el.querySelector('oas-input[name="b"]') as OASInput
      expect(document.activeElement).toBe(b)
    } finally {
      stub.restore()
    }
  })

  it('prefers-reduced-motion 时降级瞬跳（behavior auto）', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }))
    const stub = stubScrollIntoView()
    try {
      const el = mountForm('<oas-input name="a" value="ok"></oas-input><oas-input name="b" value=""></oas-input>', {
        'scroll-to-first-error': '',
        rules: rules(),
      })
      el.submit()
      expect(stub.calls).toEqual([{ behavior: 'auto', block: 'center' }])
    } finally {
      stub.restore()
    }
  })

  it('未设置属性时不滚动不聚焦（默认关闭）', () => {
    const stub = stubScrollIntoView()
    try {
      const el = mountForm('<oas-input name="a" value=""></oas-input>', { rules: rules() })
      el.submit()
      expect(stub.calls).toEqual([])
      const a = el.querySelector('oas-input[name="a"]') as OASInput
      expect(document.activeElement === a).toBe(false)
    } finally {
      stub.restore()
    }
  })

  it('校验全部通过时不滚动不聚焦', () => {
    const stub = stubScrollIntoView()
    try {
      const el = mountForm('<oas-input name="a" value="ok"></oas-input>', {
        'scroll-to-first-error': '',
        rules: rules(),
      })
      let fired = 0
      el.addEventListener('oas-submit', () => fired++)
      el.submit()
      expect(fired).toBe(1)
      expect(stub.calls).toEqual([])
    } finally {
      stub.restore()
    }
  })
})

describe('OASForm Rule.validator', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function mountForm(fields: string, rules?: unknown): OASForm {
    const el = new OASForm()
    if (rules !== undefined) el.setAttribute('rules', JSON.stringify(rules))
    el.innerHTML = fields
    document.body.appendChild(el)
    return el
  }

  it('同步 validator 返回 string 为错误消息，返回 true 通过', () => {
    const el = mountForm('<oas-input name="name" value="admin"></oas-input>')
    el.rules = { name: [{ validator: (v) => (v === 'admin' ? '用户名被占用' : true) }] }
    let errors: Record<string, string> = {}
    el.addEventListener('oas-validate-fail', (e) => (errors = (e as CustomEvent).detail.errors))
    el.submit()
    expect(errors.name).toBe('用户名被占用')

    const field = el.querySelector('oas-input')!
    field.setAttribute('value', 'free')
    let values: Record<string, string> = {}
    el.addEventListener('oas-submit', (e) => (values = (e as CustomEvent).detail.values))
    el.submit()
    expect(values.name).toBe('free')
  })

  it('异步 validator（Promise）：resolve string 报错、resolve true 通过', async () => {
    const el = mountForm('<oas-input name="name" value="bad"></oas-input>')
    el.rules = {
      name: [{ validator: (v) => Promise.resolve(v === 'bad' ? '异步校验失败' : true) }],
    }
    let errors: Record<string, string> = {}
    el.addEventListener('oas-validate-fail', (e) => (errors = (e as CustomEvent).detail.errors))
    el.submit()
    await new Promise((r) => setTimeout(r, 0))
    expect(errors.name).toBe('异步校验失败')

    el.querySelector('oas-input')!.setAttribute('value', 'good')
    let fired = 0
    el.addEventListener('oas-submit', () => fired++)
    el.submit()
    await new Promise((r) => setTimeout(r, 0))
    expect(fired).toBe(1)
  })

  it('validator 最后跑：同 rule 内 required 先失败时 validator 不执行', () => {
    const validator = vi.fn(() => '校验器消息')
    const el = mountForm('<oas-input name="name" value=""></oas-input>')
    el.rules = { name: [{ required: true, message: '必填', validator }] }
    let errors: Record<string, string> = {}
    el.addEventListener('oas-validate-fail', (e) => (errors = (e as CustomEvent).detail.errors))
    el.submit()
    expect(errors.name).toBe('必填')
    expect(validator).not.toHaveBeenCalled()
  })

  it('validator 收到 (value, values) 两参（values 为全表快照）', () => {
    let seen: { value: string; values: Record<string, string> } | null = null
    const el = mountForm('<oas-input name="a" value="x"></oas-input><oas-input name="b" value="y"></oas-input>')
    el.rules = {
      a: [
        {
          validator: (v, values) => {
            seen = { value: v, values: { ...values } }
            return true
          },
        },
      ],
    }
    el.submit()
    expect(seen).toEqual({ value: 'x', values: { a: 'x', b: 'y' } })
  })

  it('validator 返回非 true 非 string（false/undefined）按默认文案失败', () => {
    const el = mountForm('<oas-input name="name" value="x"></oas-input>')
    el.rules = { name: [{ validator: (() => false) as unknown as Rule['validator'] }] }
    let errors: Record<string, string> = {}
    el.addEventListener('oas-validate-fail', (e) => (errors = (e as CustomEvent).detail.errors))
    el.submit()
    expect(typeof errors.name).toBe('string')
    expect(errors.name).toMatch(/\S/)
  })

  it('validator 与既有规则组合：先到先报（pattern 失败则 validator 不再执行）', () => {
    const validator = vi.fn((): true => true)
    const el = mountForm('<oas-input name="name" value="abc"></oas-input>')
    el.rules = {
      name: [{ pattern: '^\\d+$', message: '仅数字', validator }],
    }
    let errors: Record<string, string> = {}
    el.addEventListener('oas-validate-fail', (e) => (errors = (e as CustomEvent).detail.errors))
    el.submit()
    expect(errors.name).toBe('仅数字')
    expect(validator).not.toHaveBeenCalled()
  })
})

describe('OASForm validate-trigger', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function mountForm(fields: string, attrs: Record<string, string> = {}): OASForm {
    const el = new OASForm()
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    el.innerHTML = fields
    document.body.appendChild(el)
    return el
  }

  const RULES = JSON.stringify({ name: [{ pattern: '^\\d+$', message: '仅数字' }] })

  function fireInput(el: OASForm, name: string, value: string): void {
    const field = el.querySelector(`oas-input[name="${name}"]`)!
    field.dispatchEvent(new CustomEvent('oas-input', { bubbles: true, composed: true, detail: { value } }))
  }

  function fireChange(el: OASForm, name: string, value: string): void {
    const field = el.querySelector(`oas-input[name="${name}"]`)!
    field.dispatchEvent(new CustomEvent('oas-change', { bubbles: true, composed: true, detail: { value } }))
  }

  function fireBlur(el: OASForm, name: string, value: string): void {
    const field = el.querySelector(`oas-input[name="${name}"]`)!
    field.dispatchEvent(new CustomEvent('oas-blur', { bubbles: true, composed: true, detail: { value } }))
  }

  function invalid(el: OASForm, name: string): boolean {
    return el.querySelector(`oas-input[name="${name}"]`)!.hasAttribute('aria-invalid')
  }

  it('默认 input：字段 oas-input 即校验该字段（失败标记 aria-invalid + 错误文案）', () => {
    const el = mountForm('<oas-input name="name" value=""></oas-input>', { rules: RULES })
    fireInput(el, 'name', 'abc')
    expect(invalid(el, 'name')).toBe(true)
    const err = el.querySelector('.error-text')!
    expect(err.textContent).toBe('仅数字')

    fireInput(el, 'name', '123')
    expect(invalid(el, 'name')).toBe(false)
    expect(el.querySelector('.error-text')).toBeNull()
  })

  it('validate-trigger=blur：oas-change 不校验，oas-blur 校验（值以 oas-input 同步为准）', () => {
    const el = mountForm('<oas-input name="name" value=""></oas-input>', {
      rules: RULES,
      'validate-trigger': 'blur',
    })
    fireChange(el, 'name', 'abc')
    expect(invalid(el, 'name')).toBe(false)

    fireInput(el, 'name', 'abc')
    fireBlur(el, 'name', 'abc')
    expect(invalid(el, 'name')).toBe(true)
  })

  it('validate-trigger=input：oas-input 即校验', () => {
    const el = mountForm('<oas-input name="name" value=""></oas-input>', {
      rules: RULES,
      'validate-trigger': 'input',
    })
    fireInput(el, 'name', 'abc')
    expect(invalid(el, 'name')).toBe(true)

    fireInput(el, 'name', '1')
    expect(invalid(el, 'name')).toBe(false)
  })

  it('Rule.validateTrigger 覆盖表级（表 change、字段 blur）', () => {
    const el = mountForm('<oas-input name="name" value=""></oas-input>', {
      rules: JSON.stringify({ name: [{ pattern: '^\\d+$', message: '仅数字', validateTrigger: 'blur' }] }),
    })
    fireInput(el, 'name', 'abc')
    fireChange(el, 'name', 'abc')
    expect(invalid(el, 'name')).toBe(false)

    fireBlur(el, 'name', 'abc')
    expect(invalid(el, 'name')).toBe(true)
  })

  it('触发校验不派发 oas-submit / oas-validate-fail（仅字段级状态更新）', () => {
    const el = mountForm('<oas-input name="name" value=""></oas-input>', { rules: RULES })
    let submitFired = 0
    let failFired = 0
    el.addEventListener('oas-submit', () => submitFired++)
    el.addEventListener('oas-validate-fail', () => failFired++)
    fireInput(el, 'name', 'abc')
    expect(submitFired).toBe(0)
    expect(failFired).toBe(0)
    expect(invalid(el, 'name')).toBe(true)
  })

  it('非法 validate-trigger 值回退 input；禁用字段不触发校验', () => {
    const el = mountForm('<oas-input name="name" value="" disabled></oas-input>', {
      rules: RULES,
      'validate-trigger': 'nonsense',
    })
    fireInput(el, 'name', 'abc')
    expect(invalid(el, 'name')).toBe(false)
  })

  it('validate-trigger=blur：已出错字段在 oas-input 时实时复校，改对即清（避免残留错误文案在随后点击的 blur 才移除，布局位移吞掉该次点击）', () => {
    const el = mountForm('<oas-input name="name" value=""></oas-input>', {
      rules: RULES,
      'validate-trigger': 'blur',
    })
    fireInput(el, 'name', 'abc')
    fireBlur(el, 'name', 'abc')
    expect(invalid(el, 'name')).toBe(true)

    fireInput(el, 'name', '123')
    expect(invalid(el, 'name')).toBe(false)
    expect(el.querySelector('.error-text')).toBeNull()
  })

  it('validate-trigger=blur：未出错字段的 oas-input 不校验（实时复校仅作用于已出错字段）', () => {
    const el = mountForm('<oas-input name="name" value=""></oas-input>', {
      rules: RULES,
      'validate-trigger': 'blur',
    })
    fireInput(el, 'name', 'abc')
    expect(invalid(el, 'name')).toBe(false)
    expect(el.querySelector('.error-text')).toBeNull()
  })

  it('validate-trigger=blur：已出错字段输入仍非法值时实时复校并刷新错误文案（区分于仅残留旧文案）', () => {
    const el = mountForm('<oas-input name="name" value=""></oas-input>', { 'validate-trigger': 'blur' })
    el.rules = {
      name: [{ validator: (v: string) => (v === 'abc' ? '错误abc' : v === 'xyz' ? '错误xyz' : true) }],
    }
    fireInput(el, 'name', 'abc')
    fireBlur(el, 'name', 'abc')
    expect(el.querySelector('.error-text')?.textContent).toBe('错误abc')

    // 输入仍非法的另一值：复校发生才会把文案刷成 xyz 版（若仅残留旧文案则仍是 abc 版）
    fireInput(el, 'name', 'xyz')
    expect(invalid(el, 'name')).toBe(true)
    expect(el.querySelector('.error-text')?.textContent).toBe('错误xyz')
  })
})

describe('OASForm initial-values 与 reset', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function mountForm(fields: string, attrs: Record<string, string> = {}): OASForm {
    const el = new OASForm()
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    el.innerHTML = fields
    document.body.appendChild(el)
    return el
  }

  const FIELDS =
    '<oas-input name="name" value=""></oas-input><oas-switch name="enabled"></oas-switch><oas-transfer name="tags" value=""></oas-transfer>'

  it('initial-values 属性挂载后写入对应字段（input value / switch checked / transfer value）', () => {
    const el = mountForm(FIELDS, {
      'initial-values': JSON.stringify({ name: '张三', enabled: true, tags: ['a', 'b'] }),
    })
    expect(el.querySelector('oas-input')!.getAttribute('value')).toBe('张三')
    expect(el.querySelector('oas-switch')!.hasAttribute('checked')).toBe(true)
    expect(el.querySelector('oas-transfer')!.getAttribute('value')).toBe('["a","b"]')
  })

  it('initialValues property 通道生效且优先于 attribute', () => {
    const el = mountForm(FIELDS, { 'initial-values': JSON.stringify({ name: '王五' }) })
    expect(el.querySelector('oas-input')!.getAttribute('value')).toBe('王五')
    el.initialValues = { name: '李四' }
    expect(el.querySelector('oas-input')!.getAttribute('value')).toBe('李四')
    expect(el.querySelector('oas-switch')!.hasAttribute('checked')).toBe(false)
  })

  it('reset()：修改后回到初始值，且不派发 oas-input / oas-change / oas-values-change', () => {
    const el = mountForm(FIELDS, {
      'initial-values': JSON.stringify({ name: '初始', enabled: true }),
    })
    let events = 0
    el.addEventListener('oas-input', () => events++)
    el.addEventListener('oas-change', () => events++)
    el.addEventListener('oas-values-change', () => events++)

    el.querySelector('oas-input')!.setAttribute('value', '改了')
    el.querySelector('oas-switch')!.removeAttribute('checked')
    el.reset()
    expect(el.querySelector('oas-input')!.getAttribute('value')).toBe('初始')
    expect(el.querySelector('oas-switch')!.hasAttribute('checked')).toBe(true)
    expect(events).toBe(0)
  })

  it('reset() 同时清除校验错误态（aria-invalid + 错误文案）', () => {
    const el = mountForm('<oas-input name="name" value="初始"></oas-input>', {
      'initial-values': JSON.stringify({ name: '初始' }),
      rules: JSON.stringify({ name: [{ required: true, message: '必填' }] }),
    })
    el.querySelector('oas-input')!.setAttribute('value', '')
    el.submit()
    expect(el.querySelector('oas-input')!.hasAttribute('aria-invalid')).toBe(true)
    el.reset()
    expect(el.querySelector('oas-input')!.hasAttribute('aria-invalid')).toBe(false)
    expect(el.querySelector('.error-text')).toBeNull()
    expect(el.querySelector('oas-input')!.getAttribute('value')).toBe('初始')
  })

  it('未配置 initial-values 时 reset() 清空字段（回到挂载时值基线）', () => {
    const el = mountForm(
      '<oas-input name="name" value="出厂值"></oas-input><oas-switch name="on" checked></oas-switch>',
    )
    el.querySelector('oas-input')!.setAttribute('value', '改了')
    el.reset()
    expect(el.querySelector('oas-input')!.getAttribute('value')).toBe('出厂值')
    expect(el.querySelector('oas-switch')!.hasAttribute('checked')).toBe(true)
  })

  it('initial-values 覆盖字段出厂值：reset 回 initial-values 而非出厂值', () => {
    const el = mountForm('<oas-input name="name" value="出厂值"></oas-input>', {
      'initial-values': JSON.stringify({ name: '初始值' }),
    })
    el.reset()
    expect(el.querySelector('oas-input')!.getAttribute('value')).toBe('初始值')
  })
})

describe('OASForm oas-values-change', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function mountForm(fields: string, attrs: Record<string, string> = {}): OASForm {
    const el = new OASForm()
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    el.innerHTML = fields
    document.body.appendChild(el)
    return el
  }

  it('字段 oas-input 派发 oas-values-change，detail { name, value, values }（values 全表快照）', () => {
    const el = mountForm('<oas-input name="a" value=""></oas-input><oas-input name="b" value="keep"></oas-input>')
    let detail: { name: string; value: string; values: Record<string, string> } | null = null
    let count = 0
    el.addEventListener('oas-values-change', (e) => {
      detail = (e as CustomEvent).detail
      count++
    })
    const a = el.querySelector('oas-input[name="a"]')!
    a.dispatchEvent(new CustomEvent('oas-input', { bubbles: true, composed: true, detail: { value: 'v1' } }))
    expect(count).toBe(1)
    expect(detail!.name).toBe('a')
    expect(detail!.value).toBe('v1')
    expect(detail!.values).toEqual({ a: 'v1', b: 'keep' })
    expect(a.getAttribute('value')).toBe('v1')
  })

  it('字段 oas-change 同样派发（复合值 JSON 串形态）', () => {
    const el = mountForm('<oas-input name="a" value=""></oas-input>')
    let detail: { name: string; value: string; values: Record<string, string> } | null = null
    el.addEventListener('oas-values-change', (e) => (detail = (e as CustomEvent).detail))
    const a = el.querySelector('oas-input[name="a"]')!
    a.dispatchEvent(new CustomEvent('oas-change', { bubbles: true, composed: true, detail: { value: ['x', 'y'] } }))
    expect(detail!.name).toBe('a')
    expect(detail!.value).toBe('["x","y"]')
    expect(detail!.values).toEqual({ a: '["x","y"]' })
  })

  it('无名目标不派发', () => {
    const el = mountForm('<oas-input value=""></oas-input>')
    let count = 0
    el.addEventListener('oas-values-change', () => count++)
    el.querySelector('oas-input')!.dispatchEvent(
      new CustomEvent('oas-input', { bubbles: true, composed: true, detail: { value: 'v' } }),
    )
    expect(count).toBe(0)
  })

  it('reset() / initial-values 写入不派发 oas-values-change（静默通道）', () => {
    const el = mountForm('<oas-input name="a" value=""></oas-input>', {
      'initial-values': JSON.stringify({ a: 'x' }),
    })
    let count = 0
    el.addEventListener('oas-values-change', () => count++)
    el.reset()
    expect(count).toBe(0)
  })
})

describe('OASForm review 回归（真实路径，非合成事件造假绿）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('：form 内真实键击→blur，字段 oas-change 正常派发 + change 触发即时校验（值同步回声不得吞提交）', () => {
    const el = ((): OASForm => {
      const f = new OASForm()
      f.setAttribute('rules', JSON.stringify({ n1: [{ pattern: '^\\d+$', message: '只收数字' }] }))
      f.innerHTML = '<oas-input name="n1"></oas-input>'
      document.body.appendChild(f)
      return f
    })()
    const field = el.querySelector('oas-input') as OASInput
    let changeFired = 0
    field.addEventListener('oas-change', () => changeFired++)
    const inner = field.shadowRoot!.querySelector('input')!
    inner.value = 'abc'
    inner.dispatchEvent(new Event('input', { bubbles: true }))
    inner.dispatchEvent(new Event('blur'))
    expect(changeFired, 'blur 提交应派发 oas-change（回声不得吞掉）').toBe(1)
    expect(field.getAttribute('aria-invalid'), 'change 触发即时校验：非数字应判错').toBe('true')
  })

  it('：calendar range 在 form 内提交（detail 无 value 键）不抹字段 value', () => {
    const el = ((): OASForm => {
      const f = new OASForm()
      f.innerHTML = '<oas-calendar name="dates" range></oas-calendar>'
      document.body.appendChild(f)
      return f
    })()
    const cal = el.querySelector('oas-calendar')!
    cal.setAttribute('value', '["2026-08-05","2026-08-15"]')
    cal.dispatchEvent(
      new CustomEvent('oas-change', {
        detail: { start: '2026-08-05', end: '2026-08-15' },
        bubbles: true,
        composed: true,
      }),
    )
    expect(cal.getAttribute('value'), 'range 区间 JSON 不得被值同步抹掉').toBe('["2026-08-05","2026-08-15"]')
  })

  it('事件载荷原型契约：oas-validate-fail 的 detail.errors 与 validator 的 values 形参均为普通原型（宿主可调 hasOwnProperty）', () => {
    const el = ((): OASForm => {
      const f = new OASForm()
      f.setAttribute('rules', JSON.stringify({ a: [{ required: true, message: '必填' }] }))
      f.innerHTML = '<oas-input name="a"></oas-input>'
      document.body.appendChild(f)
      return f
    })()
    let detail: { errors: Record<string, string> } | null = null
    el.addEventListener('oas-validate-fail', (e) => (detail = (e as CustomEvent).detail))
    el.shadowRoot!.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    expect(typeof detail!.errors.hasOwnProperty, 'detail.errors 普通原型').toBe('function')
    expect(detail!.errors.hasOwnProperty('a'), '错误键可读').toBe(true)
    el.remove()
    // validator 的 values 形参
    const el2 = ((): OASForm => {
      const f = new OASForm()
      f.innerHTML = '<oas-input name="x" value="v"></oas-input>'
      document.body.appendChild(f)
      return f
    })()
    let protoOk = false
    el2.rules = {
      x: [
        {
          validator: (_v: string, values: Record<string, string>) => {
            protoOk = typeof values.hasOwnProperty === 'function'
            return true
          },
        },
      ],
    }
    el2.shadowRoot!.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    expect(protoOk, 'validator values 形参普通原型').toBe(true)
    el2.remove()
  })

  it('rules getter 原型契约：初值/非法 JSON catch/合法 attribute/property 四路径均普通原型（hasOwnProperty 可用）', () => {
    const el = new OASForm()
    expect(typeof el.rules.hasOwnProperty, '升级前初值普通原型').toBe('function')
    el.setAttribute('rules', '{bad json')
    el.innerHTML = '<oas-input name="a"></oas-input>'
    document.body.appendChild(el)
    expect(typeof el.rules.hasOwnProperty, '非法 JSON catch 分支普通原型').toBe('function')
    el.setAttribute('rules', '{"a":[{"required":true}]}')
    expect(typeof el.rules.hasOwnProperty, '合法 attribute 普通原型').toBe('function')
    const host = { b: [{ required: true }] }
    el.rules = host
    expect(el.rules, 'property 通道同引用（引用语义恢复）').toBe(host)
    el.remove()
  })

  it('errors 原型链穿透真靶点：无规则字段名 toString 提交后不得误标 aria-invalid', () => {
    const el = ((): OASForm => {
      const f = new OASForm()
      f.innerHTML = '<oas-input name="toString" value="x"></oas-input>'
      document.body.appendChild(f)
      return f
    })()
    el.shadowRoot!.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    const field = el.querySelector('oas-input[name="toString"]')!
    expect(
      field.getAttribute('aria-invalid'),
      "'toString' in errors 原型穿透会误标——Object.hasOwn 后必须为 null",
    ).toBeNull()
  })

  it('字段名撞 Object.prototype 成员（toString/valueOf）不再炸：输入与提交全链路安全', () => {
    const el = ((): OASForm => {
      const f = new OASForm()
      f.innerHTML =
        '<oas-input name="toString" value="v1"></oas-input><oas-input name="valueOf" value="v2"></oas-input>'
      document.body.appendChild(f)
      return f
    })()
    let detail: unknown = null
    el.addEventListener('oas-submit', (e) => (detail = (e as CustomEvent).detail))
    // 输入路径（effectiveTrigger 读点）
    const field = el.querySelector('oas-input[name="toString"]') as OASInput
    const inner = field.shadowRoot!.querySelector('input')!
    inner.value = 'typed'
    inner.dispatchEvent(new Event('input', { bubbles: true }))
    // 提交路径（firstFieldError 读点）
    el.shadowRoot!.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    const values = (detail as { values: Record<string, unknown> } | null)?.values
    expect(values?.toString, '继承成员名字段的值正常进 values').toBe('typed')
    expect(values?.valueOf).toBe('v2')
  })

  it('原型污染防护：name="__proto__.x" 的字段被拒绝进嵌套组装（Object.prototype 零污染）', () => {
    const el = ((): OASForm => {
      const f = new OASForm()
      f.innerHTML = '<oas-input name="__proto__.oasPolluted" value="pwned"></oas-input>'
      document.body.appendChild(f)
      return f
    })()
    let detail: unknown
    el.addEventListener('oas-submit', (e) => (detail = (e as CustomEvent).detail))
    el.shadowRoot!.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    expect(({} as Record<string, unknown>).oasPolluted, 'Object.prototype 不得被污染').toBeUndefined()
    const values = (detail as { values: Record<string, unknown> }).values
    expect(JSON.stringify(values).includes('pwned'), '拒绝路径的值不进 values').toBe(false)
    expect(parseNamePath('__proto__.x'), '保留键段整块拒绝').toBeNull()
    expect(parseNamePath('constructor.x'), 'constructor 段拒绝').toBeNull()
    expect(parseNamePath('a.prototype.b'), 'prototype 段拒绝').toBeNull()
    expect(parseNamePath('users.0.name'), '正常路径不受影响')!.toEqual(['users', '0', 'name'])
    // initial-values 通道同守门：保留键名字段不得被写入（readPath 空数组会返回整个对象）
    const el2 = ((): OASForm => {
      const f = new OASForm()
      f.setAttribute('initial-values', JSON.stringify({ a: 'x' }))
      f.innerHTML = '<oas-input name="__proto__.y"></oas-input><oas-input name="a"></oas-input>'
      document.body.appendChild(f)
      return f
    })()
    const bad = el2.querySelector('oas-input[name="__proto__.y"]')!
    expect(bad.getAttribute('value'), '保留键字段不写值').toBeNull()
    expect(el2.querySelector('oas-input[name="a"]')!.getAttribute('value'), '正常字段照写').toBe('x')
  })

  it('混合同步/异步 validator：scroll-to-first-error 定位 DOM 序首错（非入队序）', async () => {
    const el = ((): OASForm => {
      const f = new OASForm()
      f.setAttribute('scroll-to-first-error', '')
      f.innerHTML = '<oas-input name="first"></oas-input><oas-input name="second"></oas-input>'
      document.body.appendChild(f)
      return f
    })()
    // first=异步错（Promise 后落地）+ second=同步错——入队序 second 在前，DOM 序 first 在前
    el.rules = {
      first: [{ validator: (v: string) => Promise.resolve(v === '' ? '异步错' : true) }],
      second: [{ required: true, message: '同步错' }],
    }
    const first = el.querySelector('oas-input[name="first"]') as OASInput
    const scrollCalls: Element[] = []
    const orig = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = function (this: Element) {
      scrollCalls.push(this)
    }
    try {
      el.submit()
      await new Promise((r) => setTimeout(r, 20))
    } finally {
      Element.prototype.scrollIntoView = orig
    }
    const second = el.querySelector('oas-input[name="second"]') as OASInput
    expect(first.getAttribute('aria-invalid')).toBe('true')
    expect(second.getAttribute('aria-invalid')).toBe('true')
    expect(scrollCalls[0], '首个滚动定位必须是 DOM 序首错字段（或其内层）').toBeDefined()
    // scrollIntoView 的目标是字段元素（revealField 对字段调用）
    expect(
      scrollCalls.some((c) => c === first || first.contains(c) || c.contains(first)),
      '滚动定位落在 first 字段',
    ).toBe(true)
  })

  it('：validate-trigger=input + 异步 validator，慢旧结果不覆盖快新结果（竞态令牌）', async () => {
    const el = ((): OASForm => {
      const f = new OASForm()
      f.setAttribute('validate-trigger', 'input')
      f.innerHTML = '<oas-input name="n1"></oas-input>'
      document.body.appendChild(f)
      return f
    })()
    // 慢旧（'a' → 60ms 后判错）+ 快新（'ab' → 5ms 后通过）
    el.rules = {
      n1: [
        {
          validator: (v: string) =>
            new Promise<true | string>((res) => setTimeout(() => res(v === 'a' ? '错A' : true), v === 'a' ? 60 : 5)),
        },
      ],
    }
    const field = el.querySelector('oas-input') as OASInput
    const inner = field.shadowRoot!.querySelector('input')!
    inner.value = 'a'
    inner.dispatchEvent(new Event('input', { bubbles: true }))
    inner.value = 'ab'
    inner.dispatchEvent(new Event('input', { bubbles: true }))
    await new Promise((r) => setTimeout(r, 90))
    expect(field.getAttribute('aria-invalid'), '最新一次（快，通过）生效，慢旧结果不得覆盖').toBeNull()
  })

  it('：提交作废在途字段级异步校验——慢旧结果不得覆盖提交终态（默认 input 下每击键起异步校验，实抓竞态）', async () => {
    const el = ((): OASForm => {
      const f = new OASForm()
      f.innerHTML = '<oas-input name="n1"></oas-input>'
      document.body.appendChild(f)
      return f
    })()
    el.rules = {
      n1: [
        {
          validator: (v: string) =>
            new Promise<true | string>((res) =>
              setTimeout(() => res(v === 'a' ? '慢旧错误' : true), v === 'a' ? 60 : 0),
            ),
        },
      ],
    }
    const field = el.querySelector('oas-input') as OASInput
    const inner = field.shadowRoot!.querySelector('input')!
    let submitted = 0
    el.addEventListener('oas-submit', () => submitted++)
    inner.value = 'a'
    inner.dispatchEvent(new Event('input', { bubbles: true })) // 字段级慢校验起飞
    field.setAttribute('value', 'ok')
    inner.value = 'ok'
    el.submit()
    await new Promise((r) => setTimeout(r, 200))
    expect(submitted, '提交通过').toBe(1)
    expect(field.hasAttribute('aria-invalid'), '提交通过后慢旧字段结果不得覆盖').toBe(false)
    expect(el.getErrors()).toEqual({})
  })

  it('：initial-values 经 checkbox property setter 驱动映射勾选 + reset 恢复 checked', async () => {
    const el = ((): OASForm => {
      const f = new OASForm()
      f.setAttribute('initial-values', JSON.stringify({ agree: 'YES' }))
      f.innerHTML = '<oas-checkbox name="agree" true-value="YES" false-value="NO"></oas-checkbox>'
      document.body.appendChild(f)
      return f
    })()
    const cb = el.querySelector('oas-checkbox')!
    await new Promise((r) => setTimeout(r, 0))
    expect(cb.hasAttribute('checked'), 'initial-values YES 应勾选（true-value 映射）').toBe(true)
    cb.removeAttribute('checked')
    el.reset()
    await new Promise((r) => setTimeout(r, 0))
    expect(cb.hasAttribute('checked'), 'reset 应恢复 checked=true（初始值基线）').toBe(true)
  })
})

describe('OASForm 表级 size 注入', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  function mountForm(fields: string, attrs: Record<string, string> = {}): OASForm {
    const el = new OASForm()
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    el.innerHTML = fields
    document.body.appendChild(el)
    return el
  }

  it('radio-group options 通道消费表级 size（组 shadow 内子项经 injectValue 链下发）', async () => {
    const el = mountForm(
      '<oas-radio-group name="plan" options=\'[{"label":"A","value":"a"},{"label":"B","value":"b"}]\'></oas-radio-group>',
      { size: 'large' },
    )
    const group = el.querySelector('oas-radio-group')!
    await new Promise((r) => setTimeout(r, 0))
    const firstItem = group.shadowRoot!.querySelector('oas-radio')
    expect(firstItem?.getAttribute('data-group-size'), '组内 options 子项应收到表级尺寸').toBe('large')
    el.setAttribute('size', 'small')
    await new Promise((r) => setTimeout(r, 0))
    expect(group.shadowRoot!.querySelector('oas-radio')?.getAttribute('data-group-size'), '动态切换跟随').toBe('small')
  })

  it('form size 覆盖无 name 控件 + 非 form-associated 控件（requestUpdate 兜底重渲染）', async () => {
    const el = mountForm(
      '<oas-input name="a" value=""></oas-input><oas-cascader placeholder="无 name 展示件"></oas-cascader>',
      { size: 'small' },
    )
    const cascader = el.querySelector('oas-cascader')!
    await new Promise((r) => setTimeout(r, 0))
    expect(cascader.getAttribute('data-form-size'), '无 name 控件也收到下发').toBe('small')
    expect(cascader.getAttribute('data-size'), '非 form-associated 控件经 requestUpdate 即时重渲染').toBe('small')
    el.setAttribute('size', 'large')
    await new Promise((r) => setTimeout(r, 0))
    expect(cascader.getAttribute('data-size'), '动态切换跟随').toBe('large')
  })

  it('form size 动态切换：form-associated 字段经 formSizeCallback 即时重渲染（input data-size 跟随）', async () => {
    const el = mountForm('<oas-input name="a" value=""></oas-input>', { size: 'small' })
    const field = el.querySelector('oas-input')!
    await new Promise((r) => setTimeout(r, 0))
    expect(field.getAttribute('data-size')).toBe('small')
    el.setAttribute('size', 'large')
    await new Promise((r) => setTimeout(r, 0))
    expect(field.getAttribute('data-size'), '动态切换应即时重渲染（回调通道）').toBe('large')
    el.removeAttribute('size')
    await new Promise((r) => setTimeout(r, 0))
    expect(field.getAttribute('data-size')).toBe('medium')
  })

  it('form size=large：字段注入 data-form-size=large（不回写自身 size 属性）', () => {
    const el = mountForm('<oas-input name="a" value="x"></oas-input><oas-checkbox name="b"></oas-checkbox>', {
      size: 'large',
    })
    const a = el.querySelector('oas-input[name="a"]')!
    const b = el.querySelector('oas-checkbox[name="b"]')!
    expect(a.getAttribute('data-form-size')).toBe('large')
    expect(b.getAttribute('data-form-size')).toBe('large')
    expect(a.hasAttribute('size'), '不得回写字段自身 size 属性（显式语义保留给用户）').toBe(false)
  })

  it('字段自身显式 size 优先：form size 不覆盖', () => {
    const el = mountForm('<oas-input name="a" value="x" size="small"></oas-input>', { size: 'large' })
    const a = el.querySelector('oas-input[name="a"]')!
    expect(a.hasAttribute('data-form-size')).toBe(false)
    expect(a.getAttribute('size')).toBe('small')
  })

  it('非法 size 值不下发', () => {
    const el = mountForm('<oas-input name="a" value="x"></oas-input>', { size: 'huge' })
    expect(el.querySelector('oas-input')!.hasAttribute('data-form-size')).toBe(false)
  })

  it('移除 form size：字段 data-form-size 同步清除', () => {
    const el = mountForm('<oas-input name="a" value="x"></oas-input>', { size: 'small' })
    expect(el.querySelector('oas-input')!.getAttribute('data-form-size')).toBe('small')
    el.removeAttribute('size')
    expect(el.querySelector('oas-input')!.hasAttribute('data-form-size')).toBe(false)
  })

  it('运行时切换 size：字段即时跟随', () => {
    const el = mountForm('<oas-input name="a" value="x"></oas-input>', { size: 'small' })
    el.setAttribute('size', 'medium')
    expect(el.querySelector('oas-input')!.getAttribute('data-form-size')).toBe('medium')
  })

  it('字段消费 data-form-size：checkbox data-size 生效（form 下发 > provider 注入）', () => {
    const el = mountForm('<oas-checkbox name="b"></oas-checkbox>', { size: 'large' })
    const b = el.querySelector('oas-checkbox')!
    expect(b.getAttribute('data-size')).toBe('large')
  })
})

describe('OASForm colon 标签冒号', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('form colon：form-item 镜像 data-colon', () => {
    const el = new OASForm()
    el.setAttribute('colon', '')
    const item = new OASFormItem()
    item.setAttribute('label', '姓名')
    item.innerHTML = '<oas-input name="name"></oas-input>'
    el.appendChild(item)
    document.body.appendChild(el)
    expect(item.hasAttribute('data-colon')).toBe(true)
  })

  it('移除 form colon：data-colon 消失（refreshLayout 链路即时同步）', () => {
    const el = new OASForm()
    el.setAttribute('colon', '')
    const item = new OASFormItem()
    item.setAttribute('label', '姓名')
    el.appendChild(item)
    document.body.appendChild(el)
    el.removeAttribute('colon')
    expect(item.hasAttribute('data-colon')).toBe(false)
  })

  it('form-item 冒号走 CSS ::after（content 渲染不进 DOM 文本）', () => {
    const el = new OASForm()
    el.setAttribute('colon', '')
    const item = new OASFormItem()
    item.setAttribute('label', '姓名')
    el.appendChild(item)
    document.body.appendChild(el)
    const css = readShadowStyleText(item.shadowRoot!)
    expect(css).toContain('data-colon')
    expect(css).toContain("content: ':'")
  })

  it('独立 form-item（不在 form 内）不冒号', () => {
    const item = new OASFormItem()
    item.setAttribute('label', '姓名')
    document.body.appendChild(item)
    expect(item.hasAttribute('data-colon')).toBe(false)
  })
})

describe('OASForm validate-messages 校验文案模板', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  function mountForm(rules: unknown): OASForm {
    const el = new OASForm()
    el.setAttribute('rules', JSON.stringify(rules))
    el.innerHTML = '<oas-input name="a" value=""></oas-input>'
    document.body.appendChild(el)
    return el
  }

  function failErrors(el: OASForm): Record<string, string> {
    let errors: Record<string, string> = {}
    el.addEventListener('oas-validate-fail', (e) => (errors = (e as CustomEvent).detail.errors))
    el.submit()
    return errors
  }

  it('property 通道：required 模板覆盖 locale 默认文案', () => {
    const el = mountForm({ a: [{ required: true }] })
    el.validateMessages = { required: '这一项不能空着' }
    const errors = failErrors(el)
    expect(errors.a).toBe('这一项不能空着')
  })

  it('minLength 模板支持 ${min} 插值', () => {
    const el = mountForm({ a: [{ minLength: 6 }] })
    el.querySelector('oas-input')!.setAttribute('value', 'abc')
    el.validateMessages = { minLength: '至少 ${min} 个字符' }
    const errors = failErrors(el)
    expect(errors.a).toBe('至少 6 个字符')
  })

  it('maxLength 模板支持 ${max} 插值', () => {
    const el = mountForm({ a: [{ maxLength: 2 }] })
    el.querySelector('oas-input')!.setAttribute('value', 'abcd')
    el.validateMessages = { maxLength: '不能超过 ${max} 个字' }
    const errors = failErrors(el)
    expect(errors.a).toBe('不能超过 2 个字')
  })

  it('pattern 模板覆盖', () => {
    const el = mountForm({ a: [{ pattern: '^\\d+$' }] })
    el.querySelector('oas-input')!.setAttribute('value', 'abc')
    el.validateMessages = { pattern: '只能填数字' }
    const errors = failErrors(el)
    expect(errors.a).toBe('只能填数字')
  })

  it('default 兜底：未命中具体 key 的规则失败走 default', () => {
    const el = mountForm({ a: [{ pattern: '^\\d+$' }] })
    el.querySelector('oas-input')!.setAttribute('value', 'abc')
    el.validateMessages = { default: '统一提示' }
    const errors = failErrors(el)
    expect(errors.a).toBe('统一提示')
  })

  it('rule.message 显式消息优先于 validate-messages', () => {
    const el = mountForm({ a: [{ required: true, message: '显式消息' }] })
    el.validateMessages = { required: '模板消息' }
    const errors = failErrors(el)
    expect(errors.a).toBe('显式消息')
  })

  it('attribute JSON 通道生效；property 赋值后优先于 attribute', () => {
    const el = mountForm({ a: [{ required: true }] })
    el.setAttribute('validate-messages', JSON.stringify({ required: '属性通道文案' }))
    let errors = failErrors(el)
    expect(errors.a).toBe('属性通道文案')

    el.validateMessages = { required: 'property 通道文案' }
    errors = failErrors(el)
    expect(errors.a).toBe('property 通道文案')
  })

  it('validateMessages getter 回读当前生效模板（property 优先）', () => {
    const el = mountForm({ a: [{ required: true }] })
    el.setAttribute('validate-messages', JSON.stringify({ required: 'A' }))
    expect(el.validateMessages).toEqual({ required: 'A' })
    el.validateMessages = { required: 'B' }
    expect(el.validateMessages).toEqual({ required: 'B' })
  })

  it('未配置模板时回落 locale 默认（form.validationFailed）', () => {
    setLocale('zh-CN')
    const el = mountForm({ a: [{ required: true }] })
    const errors = failErrors(el)
    expect(errors.a).toBe('校验未通过')
  })
})

describe('OASForm 内置 phone/email 预设规则', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  function mountForm(rules: unknown, value = ''): OASForm {
    const el = new OASForm()
    el.setAttribute('rules', JSON.stringify(rules))
    el.innerHTML = `<oas-input name="a" value="${value}"></oas-input>`
    document.body.appendChild(el)
    return el
  }

  function failErrors(el: OASForm): Record<string, string> {
    let errors: Record<string, string> = {}
    el.addEventListener('oas-validate-fail', (e) => (errors = (e as CustomEvent).detail.errors))
    el.submit()
    return errors
  }

  function submitOk(el: OASForm): boolean {
    let ok = false
    el.addEventListener('oas-submit', () => (ok = true))
    el.submit()
    return ok
  }

  it('phone：13x-19x 号段 11 位通过', () => {
    for (const v of ['13800001111', '13012345678', '19912345678', '16600001111']) {
      const el = mountForm({ a: [{ phone: true }] }, v)
      expect(submitOk(el), `${v} 应通过`).toBe(true)
    }
  })

  it('phone：12 开头（非号段）/ 10 位 / 12 位 / 含字母均失败，报 locale 默认文案', () => {
    for (const v of ['12345678901', '1380000111', '138000011112', '1380000111a']) {
      const el = mountForm({ a: [{ phone: true }] }, v)
      expect(failErrors(el).a, `${v} 应失败`).toBe('手机号格式不正确')
    }
  })

  it('phone：空值跳过（非 required 不拦截提交，与 pattern 空值语义一致）', () => {
    const el = mountForm({ a: [{ phone: true }] })
    expect(submitOk(el)).toBe(true)
  })

  it('email：实用子集通过（短域名 / 加点 local / 加号 tag / 多级域名）', () => {
    for (const v of ['a@b.co', 'zhang.san@example.com', 'name+tag@sub.example.com']) {
      const el = mountForm({ a: [{ email: true }] }, v)
      expect(submitOk(el), `${v} 应通过`).toBe(true)
    }
  })

  it('email：缺 TLD / 双 @ / 含空格 / 缺 local / 缺 domain / 空 TLD 均失败，报 locale 默认文案', () => {
    for (const v of ['a@b', 'a@@b.com', 'a b@c.com', '@b.com', 'a@', 'a@b.']) {
      const el = mountForm({ a: [{ email: true }] }, v)
      expect(failErrors(el).a, `${v} 应失败`).toBe('邮箱格式不正确')
    }
  })

  it('email：空值跳过（非 required 不拦截提交）', () => {
    const el = mountForm({ a: [{ email: true }] })
    expect(submitOk(el)).toBe(true)
  })

  it('字段级 rule.message 覆盖预设文案', () => {
    const el = mountForm({ a: [{ phone: true, message: '请填写 11 位手机号' }] }, '123')
    expect(failErrors(el).a).toBe('请填写 11 位手机号')
  })

  it('validate-messages 表级模板 phone/email 键覆盖 locale 默认', () => {
    const el = mountForm({ a: [{ email: true }] }, 'bad')
    el.validateMessages = { email: '邮箱要按 x@y.zz 填' }
    expect(failErrors(el).a).toBe('邮箱要按 x@y.zz 填')
  })

  it('与 required 组合：空值报 required 文案而非 phone（规则序先到先报）', () => {
    const el = mountForm({ a: [{ required: true, message: '手机号必填' }, { phone: true }] })
    expect(failErrors(el).a).toBe('手机号必填')
  })

  it('与 required 组合：非空非法值报 phone 预设文案', () => {
    const el = mountForm({ a: [{ required: true, message: '手机号必填' }, { phone: true }] }, '123')
    expect(failErrors(el).a).toBe('手机号格式不正确')
  })

  it('property 通道 rules 同样生效（函数式宿主写法）', () => {
    const el = new OASForm()
    el.innerHTML = '<oas-input name="a" value="bad"></oas-input>'
    document.body.appendChild(el)
    el.rules = { a: [{ email: true, message: '邮箱不对' }] }
    expect(failErrors(el).a).toBe('邮箱不对')
  })
})

describe('OASForm 嵌套 name 路径', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  function mountForm(fields: string, attrs: Record<string, string> = {}): OASForm {
    const el = new OASForm()
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    el.innerHTML = fields
    document.body.appendChild(el)
    return el
  }

  it('点路径：提交 values 组装嵌套对象/数组（users.0.name → { users: [{ name }] }）', () => {
    const el = mountForm(
      '<oas-input name="name" value="外层"></oas-input>' +
        '<oas-input name="users.0.name" value="张三"></oas-input>' +
        '<oas-input name="users.1.name" value="李四"></oas-input>' +
        '<oas-input name="profile.city" value="杭州"></oas-input>',
    )
    let detail: unknown
    el.addEventListener('oas-submit', (e) => (detail = (e as CustomEvent).detail))
    el.submit()
    expect((detail as { values: unknown }).values).toEqual({
      name: '外层',
      users: [{ name: '张三' }, { name: '李四' }],
      profile: { city: '杭州' },
    })
  })

  it('方括号语法与点路径等价（users[0].name / a[0][0]）', () => {
    const el = mountForm(
      '<oas-input name="users[0].name" value="张三"></oas-input>' +
        '<oas-input name="matrix[0][0]" value="m00"></oas-input>',
    )
    let detail: unknown
    el.addEventListener('oas-submit', (e) => (detail = (e as CustomEvent).detail))
    el.submit()
    expect((detail as { values: unknown }).values).toEqual({
      users: [{ name: '张三' }],
      matrix: [['m00']],
    })
  })

  it('扁平名与嵌套名混用：扁平字段组装结果与既有行为一致', () => {
    const el = mountForm('<oas-input name="plain" value="v"></oas-input><oas-input name="a.b" value="w"></oas-input>')
    let detail: unknown
    el.addEventListener('oas-submit', (e) => (detail = (e as CustomEvent).detail))
    el.submit()
    expect((detail as { values: unknown }).values).toEqual({ plain: 'v', a: { b: 'w' } })
  })

  it('rules 按完整路径键匹配：users.0.name required 失败标记该字段', () => {
    const el = mountForm('<oas-input name="users.0.name" value=""></oas-input>', {
      rules: JSON.stringify({ 'users.0.name': [{ required: true, message: '姓名必填' }] }),
    })
    let errors: Record<string, string> = {}
    el.addEventListener('oas-validate-fail', (e) => (errors = (e as CustomEvent).detail.errors))
    el.submit()
    expect(errors['users.0.name']).toBe('姓名必填')
    expect(el.querySelector('oas-input')!.hasAttribute('aria-invalid')).toBe(true)
  })

  it('initial-values 嵌套写入：{ users: [{ name }] } 写进 users.0.name；reset 回初始值', () => {
    const el = mountForm('<oas-input name="users.0.name" value=""></oas-input>', {
      'initial-values': JSON.stringify({ users: [{ name: '张三' }] }),
    })
    const field = el.querySelector('oas-input')!
    expect(field.getAttribute('value')).toBe('张三')
    field.setAttribute('value', '改了')
    el.reset()
    expect(field.getAttribute('value')).toBe('张三')
  })

  it('initial-values 嵌套方括号等价读取：users[0].name 命中 users 数组', () => {
    const el = mountForm('<oas-input name="users[0].name" value=""></oas-input>', {
      'initial-values': JSON.stringify({ users: [{ name: '李四' }] }),
    })
    expect(el.querySelector('oas-input')!.getAttribute('value')).toBe('李四')
  })

  it('oas-values-change 的 values 为嵌套快照（name/value 保持原始路径与字符串）', () => {
    const el = mountForm('<oas-input name="users.0.name" value=""></oas-input>')
    let detail: unknown
    el.addEventListener('oas-values-change', (e) => (detail = (e as CustomEvent).detail))
    el.querySelector('oas-input')!.dispatchEvent(
      new CustomEvent('oas-input', { bubbles: true, composed: true, detail: { value: 'v1' } }),
    )
    const d = detail as { name: string; value: string; values: unknown }
    expect(d.name).toBe('users.0.name')
    expect(d.value).toBe('v1')
    expect(d.values).toEqual({ users: [{ name: 'v1' }] })
  })

  it('oas-validate-fail 的 values 同样嵌套', () => {
    const el = mountForm('<oas-input name="users.0.name" value=""></oas-input>', {
      rules: JSON.stringify({ 'users.0.name': [{ required: true }] }),
    })
    let detail: unknown
    el.addEventListener('oas-validate-fail', (e) => (detail = (e as CustomEvent).detail))
    el.submit()
    expect((detail as { values: unknown }).values).toEqual({ users: [{ name: '' }] })
  })

  it('validator 的 values 参数保持扁平（键为原始路径字符串，向后兼容）', () => {
    let seen: Record<string, string> | null = null
    const el = mountForm('<oas-input name="users.0.name" value="x"></oas-input>')
    el.rules = {
      'users.0.name': [
        {
          validator: (_v, values) => {
            seen = { ...values }
            return true
          },
        },
      ],
    }
    el.submit()
    expect(seen).toEqual({ 'users.0.name': 'x' })
  })

  it('reapplyInitialValues：只为快照建立后新增的字段补写初始值，不动已有字段', () => {
    const el = mountForm('<oas-input name="users.0.name" value=""></oas-input>', {
      'initial-values': JSON.stringify({ users: [{ name: '张三' }], title: '标题' }),
    })
    // 用户编辑已有字段（初始值写入后）
    el.querySelector('oas-input')!.setAttribute('value', '用户改过')
    // 模拟动态字段容器（如 oas-form-list）后创建字段
    const late = document.createElement('oas-input')
    late.setAttribute('name', 'title')
    late.setAttribute('value', '')
    el.appendChild(late)
    ;(el as unknown as { reapplyInitialValues: () => void }).reapplyInitialValues()
    // 已有字段不被覆盖（用户已编辑值受保护）
    expect(el.querySelector('oas-input[name="users.0.name"]')!.getAttribute('value')).toBe('用户改过')
    // 新字段补到初始值
    expect(late.getAttribute('value')).toBe('标题')
    // 新字段进基线：reset 回初始值
    late.setAttribute('value', '改了')
    el.reset()
    expect(late.getAttribute('value')).toBe('标题')
  })
})

describe('OASForm.validate()（公开校验入口，供分步容器等外部门控复用）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  /** 局部挂载：rules + 字段 light DOM */
  function mountValidate(fields: string, rules?: unknown): OASForm {
    const el = new OASForm()
    if (rules !== undefined) el.setAttribute('rules', JSON.stringify(rules))
    el.innerHTML = fields
    document.body.appendChild(el)
    return el
  }

  it('全部字段通过返回 true，且不派发 oas-submit / oas-validate-fail', async () => {
    const el = mountValidate('<oas-input name="name" value="张三"></oas-input>', {
      name: [{ required: true, message: '必填' }],
    })
    let events = 0
    el.addEventListener('oas-submit', () => events++)
    el.addEventListener('oas-validate-fail', () => events++)
    await expect(el.validate()).resolves.toBe(true)
    expect(events, 'validate() 是纯校验入口，不得触发提交事件').toBe(0)
  })

  it('校验失败返回 false：aria-invalid 与错误文案上屏，getErrors() 可读，不派发事件', async () => {
    const el = mountValidate(
      '<oas-input name="name" value=""></oas-input><oas-input name="mail" value="bad"></oas-input>',
      {
        name: [{ required: true, message: '姓名必填' }],
        mail: [{ pattern: '^\\S+@\\S+$', message: '邮箱格式不正确' }],
      },
    )
    let events = 0
    el.addEventListener('oas-submit', () => events++)
    el.addEventListener('oas-validate-fail', () => events++)
    await expect(el.validate()).resolves.toBe(false)
    expect(events).toBe(0)
    const name = el.querySelector('oas-input[name="name"]')!
    const mail = el.querySelector('oas-input[name="mail"]')!
    expect(name.hasAttribute('aria-invalid')).toBe(true)
    expect(mail.hasAttribute('aria-invalid')).toBe(true)
    expect(el.getErrors()).toEqual({ name: '姓名必填', mail: '邮箱格式不正确' })
  })

  it('校验通过后清除既有错误态（aria-invalid 摘除、错误文案移除）', async () => {
    const el = mountValidate('<oas-input name="name" value=""></oas-input>', {
      name: [{ required: true, message: '必填' }],
    })
    await el.validate()
    expect(el.querySelector('oas-input')!.hasAttribute('aria-invalid')).toBe(true)
    el.querySelector('oas-input')!.setAttribute('value', '已填')
    await expect(el.validate()).resolves.toBe(true)
    expect(el.querySelector('oas-input')!.hasAttribute('aria-invalid')).toBe(false)
    expect(el.shadowRoot!.querySelector('.error-text')).toBeNull()
  })

  it('支持异步 validator：await 后才出结果', async () => {
    const el = new OASForm()
    el.innerHTML = '<oas-input name="name" value="admin"></oas-input>'
    document.body.appendChild(el)
    el.rules = {
      name: [
        {
          validator: (v) =>
            new Promise<true | string>((resolve) => {
              setTimeout(() => resolve(v === 'admin' ? '已被保留' : true), 5)
            }),
        },
      ],
    }
    await expect(el.validate()).resolves.toBe(false)
    expect(el.querySelector('oas-input')!.hasAttribute('aria-invalid')).toBe(true)
  })

  it('禁用字段跳过校验（对齐提交口径）', async () => {
    const el = mountValidate(
      '<oas-input name="name" value=""></oas-input><oas-input name="locked" value="" disabled></oas-input>',
      {
        name: [{ required: true, message: '必填' }],
        locked: [{ required: true, message: '禁用字段不应参与' }],
      },
    )
    await expect(el.validate()).resolves.toBe(false)
    expect(el.querySelector('oas-input[name="locked"]')!.hasAttribute('aria-invalid')).toBe(false)
    expect(Object.hasOwn(el.getErrors(), 'locked')).toBe(false)
  })

  it('无 rules 的空表单返回 true（默认放行，供无校验步骤复用）', async () => {
    const el = mountValidate('<oas-input name="free" value=""></oas-input>')
    await expect(el.validate()).resolves.toBe(true)
  })
})

// ---- 复合控件真实值通道：transfer=value / dynamic-tags=model-value ----

const TRANSFER_DATA = '[{"key":"a","label":"苹果"},{"key":"b","label":"香蕉"}]'

const OPTIONS = JSON.stringify([
  { label: '苹果', value: 'apple' },
  { label: '香蕉', value: 'banana' },
])

function mountChannelForm(fields: string, attrs: Record<string, string> = {}): OASForm {
  const el = new OASForm()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  el.innerHTML = fields
  document.body.appendChild(el)
  return el
}

function submittedValues(el: OASForm): Record<string, string> {
  let detail: { values: Record<string, string> } | null = null
  el.addEventListener('oas-submit', (e) => (detail = (e as CustomEvent).detail))
  el.submit()
  return detail!.values
}

describe('OASForm 复合控件真实值通道（transfer / dynamic-tags）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('：transfer 读 value 通道（model-value 不参与），声明式初值进提交', () => {
    const el = mountChannelForm(
      `<oas-transfer name="tags" data='${TRANSFER_DATA}' value='["a"]' model-value='["b"]'></oas-transfer>`,
    )
    expect(el.getValues()).toEqual({ tags: '["a"]' })
    expect(submittedValues(el)).toEqual({ tags: '["a"]' })
  })

  it('：initial-values 写入 transfer 的 value 属性（不写 model-value）', () => {
    const el = mountChannelForm(`<oas-transfer name="tags" data='${TRANSFER_DATA}'></oas-transfer>`, {
      'initial-values': JSON.stringify({ tags: ['a', 'b'] }),
    })
    const transfer = el.querySelector('oas-transfer')!
    expect(transfer.getAttribute('value')).toBe('["a","b"]')
    expect(transfer.hasAttribute('model-value')).toBe(false)
    expect(el.getValues()).toEqual({ tags: '["a","b"]' })
  })

  it('：reset 把 transfer 恢复到 value 通道初始值', () => {
    const el = mountChannelForm(`<oas-transfer name="tags" data='${TRANSFER_DATA}' value='["a"]'></oas-transfer>`)
    const transfer = el.querySelector('oas-transfer')!
    transfer.setAttribute('value', '["b"]')
    el.reset()
    expect(transfer.getAttribute('value')).toBe('["a"]')
    expect(el.getValues()).toEqual({ tags: '["a"]' })
  })

  it('：transfer 真实穿梭交互 → oas-values-change + 提交读到新值', () => {
    const el = mountChannelForm(`<oas-transfer name="tags" data='${TRANSFER_DATA}'></oas-transfer>`)
    const transfer = el.querySelector('oas-transfer')!
    const changes: Array<{ name: string; value: string; values: Record<string, string> }> = []
    el.addEventListener('oas-values-change', (e) => changes.push((e as CustomEvent).detail))
    ;(transfer.shadowRoot!.querySelector('.listbox.left .option') as HTMLElement).click()
    ;(transfer.shadowRoot!.querySelector('.to-right') as HTMLButtonElement).click()
    expect(transfer.getAttribute('value'), '交互后 value 属性同步').toBe('["a"]')
    expect(changes).toEqual([{ name: 'tags', value: '["a"]', values: { tags: '["a"]' } }])
    expect(submittedValues(el)).toEqual({ tags: '["a"]' })
  })

  it('：dynamic-tags 读 model-value 通道（value 属性不参与），声明式初值进提交', () => {
    const el = mountChannelForm(`<oas-dynamic-tags name="tags" model-value='["a"]' value='["b"]'></oas-dynamic-tags>`)
    expect(el.getValues()).toEqual({ tags: '["a"]' })
    expect(submittedValues(el)).toEqual({ tags: '["a"]' })
  })

  it('：initial-values 写入 dynamic-tags 的 model-value 属性', () => {
    const el = mountChannelForm('<oas-dynamic-tags name="tags"></oas-dynamic-tags>', {
      'initial-values': JSON.stringify({ tags: ['vue', 'svelte'] }),
    })
    const tags = el.querySelector('oas-dynamic-tags')!
    expect(tags.getAttribute('model-value')).toBe('["vue","svelte"]')
    expect(tags.hasAttribute('value')).toBe(false)
    expect(el.getValues()).toEqual({ tags: '["vue","svelte"]' })
  })

  it('：reset 把 dynamic-tags 恢复到 model-value 初始值', () => {
    const el = mountChannelForm('<oas-dynamic-tags name="tags" model-value=\'["vue"]\'></oas-dynamic-tags>')
    const tags = el.querySelector('oas-dynamic-tags')!
    tags.setAttribute('model-value', '["react"]')
    el.reset()
    expect(tags.getAttribute('model-value')).toBe('["vue"]')
    expect(el.getValues()).toEqual({ tags: '["vue"]' })
  })

  it('：dynamic-tags 真实输入 Enter 建标签 → oas-values-change + 提交读到新值', () => {
    const el = mountChannelForm('<oas-dynamic-tags name="tags" model-value="[]"></oas-dynamic-tags>')
    const tags = el.querySelector('oas-dynamic-tags')!
    const changes: Array<{ name: string; value: string; values: Record<string, string> }> = []
    el.addEventListener('oas-values-change', (e) => changes.push((e as CustomEvent).detail))
    const input = tags.shadowRoot!.querySelector('input')!
    input.value = 'svelte'
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    expect(tags.getAttribute('model-value'), '交互回写 model-value 通道').toBe('["svelte"]')
    expect(changes).toEqual([{ name: 'tags', value: '["svelte"]', values: { tags: '["svelte"]' } }])
    expect(submittedValues(el)).toEqual({ tags: '["svelte"]' })
  })
})

describe('OASForm chips-input 值通道（value JSON 数组串）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('声明式初值（value JSON attribute）进提交', () => {
    const el = mountChannelForm(`<oas-chips-input name="to" value='["a@b.co","c@d.co"]'></oas-chips-input>`)
    expect(el.getValues()).toEqual({ to: '["a@b.co","c@d.co"]' })
    expect(submittedValues(el)).toEqual({ to: '["a@b.co","c@d.co"]' })
  })

  it('initial-values 写入 value 属性（JSON 数组串）', () => {
    const el = mountChannelForm('<oas-chips-input name="to"></oas-chips-input>', {
      'initial-values': JSON.stringify({ to: ['x@y.co'] }),
    })
    const chips = el.querySelector('oas-chips-input')!
    expect(chips.getAttribute('value')).toBe('["x@y.co"]')
    expect(el.getValues()).toEqual({ to: '["x@y.co"]' })
  })

  it('reset 把 chips-input 恢复到 value 通道初始值', () => {
    const el = mountChannelForm(`<oas-chips-input name="to" value='["a@b.co"]'></oas-chips-input>`)
    const chips = el.querySelector('oas-chips-input')!
    chips.setAttribute('value', '["c@d.co"]')
    el.reset()
    expect(chips.getAttribute('value')).toBe('["a@b.co"]')
    expect(el.getValues()).toEqual({ to: '["a@b.co"]' })
  })

  it('真实输入 Enter 成 chip → oas-values-change + 提交读到新值', () => {
    const el = mountChannelForm('<oas-chips-input name="to"></oas-chips-input>')
    const chips = el.querySelector('oas-chips-input')!
    const changes: Array<{ name: string; value: string; values: Record<string, string> }> = []
    el.addEventListener('oas-values-change', (e) => changes.push((e as CustomEvent).detail))
    const input = chips.shadowRoot!.querySelector<HTMLInputElement>('.chip-input')!
    input.value = 'new@b.co'
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    expect(chips.getAttribute('value'), '交互回写 value 通道').toBe('["new@b.co"]')
    expect(changes).toEqual([{ name: 'to', value: '["new@b.co"]', values: { to: '["new@b.co"]' } }])
    expect(submittedValues(el)).toEqual({ to: '["new@b.co"]' })
  })

  it('required：零 chip（无 value 属性 / value=[]）触发必填错误', () => {
    const el = mountChannelForm('<oas-chips-input name="to"></oas-chips-input>', {
      rules: JSON.stringify({ to: [{ required: true, message: '请填写收件人' }] }),
    })
    let submitFired = 0
    let failDetail: unknown
    el.addEventListener('oas-submit', () => submitFired++)
    el.addEventListener('oas-validate-fail', (e: Event) => (failDetail = (e as CustomEvent).detail))
    el.submit()
    expect(submitFired, '零 chip 不得放行提交').toBe(0)
    expect((failDetail as { errors: Record<string, string> }).errors.to).toBe('请填写收件人')
    // 用户删光 chip 后组件回写 value='[]'——空数组同样是空值语义，required 仍拦截
    const chips = el.querySelector('oas-chips-input')!
    chips.setAttribute('value', '[]')
    el.submit()
    expect(submitFired, 'value=[] 同样按空值拦截').toBe(0)
    expect((failDetail as { errors: Record<string, string> }).errors.to).toBe('请填写收件人')
  })
})

describe('OASForm 搜索词 oas-input 不回写字段值', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('select remote：搜索输入只派发 source=search 的 oas-input，不覆盖已选 value、不派 oas-values-change', () => {
    const el = mountChannelForm(
      `<oas-select name="fruit" remote searchable options='${OPTIONS}' value="apple"></oas-select>`,
    )
    const select = el.querySelector('oas-select')!
    let detail: Record<string, unknown> | null = null
    select.addEventListener('oas-input', (e) => (detail = (e as CustomEvent).detail))
    let changes = 0
    el.addEventListener('oas-values-change', () => changes++)
    ;(select.shadowRoot!.querySelector('button[part="trigger"]') as HTMLElement).click()
    const search = panelRootOf(select).querySelector<HTMLInputElement>('[part="search-input"]')!
    search.value = '香'
    search.dispatchEvent(new Event('input', { bubbles: true }))
    expect(detail, 'oas-input detail 带搜索词来源标记').toEqual({ value: '香', source: 'search' })
    expect(select.getAttribute('value'), '已选值不得被搜索词覆盖').toBe('apple')
    expect(changes, '搜索词不是值变化').toBe(0)
    expect(el.getValues()).toEqual({ fruit: 'apple' })
  })

  it('combobox：过滤输入只派发 source=search 的 oas-input，不覆盖已选 value', () => {
    const el = mountChannelForm(`<oas-combobox name="fruit" options='${OPTIONS}' value="apple"></oas-combobox>`)
    const combo = el.querySelector('oas-combobox')!
    let detail: Record<string, unknown> | null = null
    combo.addEventListener('oas-input', (e) => (detail = (e as CustomEvent).detail))
    let changes = 0
    el.addEventListener('oas-values-change', () => changes++)
    const input = combo.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!
    input.value = '香'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    expect(detail).toEqual({ value: '香', source: 'search' })
    expect(combo.getAttribute('value'), '已选值不得被过滤词覆盖').toBe('apple')
    expect(changes).toBe(0)
    expect(el.getValues()).toEqual({ fruit: 'apple' })
  })

  it('auto-complete：自由文本即字段值（不带 source 标记，输入回写不丢提交）', () => {
    const el = mountChannelForm(`<oas-auto-complete name="fruit" options='${OPTIONS}'></oas-auto-complete>`)
    const ac = el.querySelector('oas-auto-complete')!
    let detail: Record<string, unknown> | null = null
    ac.addEventListener('oas-input', (e) => (detail = (e as CustomEvent).detail))
    let changes = 0
    el.addEventListener('oas-values-change', () => changes++)
    const input = ac.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!
    input.value = '香'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    expect(detail, 'auto-complete 文本即值，不标搜索来源').toEqual({ value: '香' })
    expect(ac.getAttribute('value')).toBe('香')
    expect(changes).toBe(1)
    expect(el.getValues()).toEqual({ fruit: '香' })
  })

  it('combobox：无已选值时草稿文本即表单值（submit/getValues 不丢草稿）', () => {
    const el = mountChannelForm(`<oas-combobox name="fruit" options='${OPTIONS}'></oas-combobox>`)
    const combo = el.querySelector('oas-combobox')!
    const input = combo.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!
    input.value = '香'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    expect(combo.getAttribute('value'), '草稿不写 value 属性（由 value property 承载）').toBe(null)
    expect(el.getValues()).toEqual({ fruit: '香' })
  })

  it('真实文本输入（无 source 标记）照旧回写 value 并派发 oas-values-change', () => {
    const el = mountChannelForm('<oas-input name="q" value=""></oas-input>')
    const input = el.querySelector('oas-input')!
    let detail: { name: string; value: string } | null = null
    el.addEventListener('oas-values-change', (e) => (detail = (e as CustomEvent).detail))
    const inner = input.shadowRoot!.querySelector('input')!
    inner.value = 'abc'
    inner.dispatchEvent(new Event('input', { bubbles: true }))
    expect(input.getAttribute('value')).toBe('abc')
    expect(detail).toEqual({ name: 'q', value: 'abc', values: { q: 'abc' } })
  })

  it('字段错误转发 status 通道：oas-input 得到 status=error、内层 input aria-invalid=true；通过后一并清除（NVDA 可播报「无效」）', () => {
    const el = mount()
    const name = el.querySelector('oas-input[name="name"]') as OASInput
    const inner = (): HTMLInputElement => name.shadowRoot!.querySelector('input')!
    // 空提交 → 错误态转发
    el.submit()
    expect(name.getAttribute('status'), 'host 转发 status=error').toBe('error')
    expect(inner().getAttribute('aria-invalid'), '内层可聚焦控件标记无效').toBe('true')
    // 修正后提交 → 清除（只清本表单设的）
    name.setAttribute('value', '张三')
    el.querySelector('oas-input[name="email"]')!.setAttribute('value', 'zhang@example.com')
    el.submit()
    expect(name.getAttribute('status'), '通过后移除本表单设的 status').toBe(null)
    expect(inner().getAttribute('aria-invalid')).toBe(null)
  })

  it('转发不吞宿主手设的 status：表单置错→恢复原值，而不是删除', () => {
    const el = mount()
    const name = el.querySelector('oas-input[name="name"]') as OASInput
    // 宿主先手工标了 warning（不是表单设的）
    name.setAttribute('status', 'warning')
    el.submit()
    expect(name.getAttribute('status'), '无效期由表单覆盖为 error').toBe('error')
    name.setAttribute('value', '张三')
    el.querySelector('oas-input[name="email"]')!.setAttribute('value', 'zhang@example.com')
    el.submit()
    expect(name.getAttribute('status'), '恢复宿主原值而非删除').toBe('warning')
  })

  it('连续两次校验失败后修正：原值仍还原（覆盖「双置错」路径）', () => {
    const el = mount()
    const name = el.querySelector('oas-input[name="name"]') as OASInput
    name.setAttribute('status', 'warning')
    el.submit()
    el.submit() // 第二次失败：applyFieldInvalid(el, true) 会再次执行，原值不得被 error 覆盖
    expect(name.getAttribute('status')).toBe('error')
    name.setAttribute('value', '张三')
    el.querySelector('oas-input[name="email"]')!.setAttribute('value', 'zhang@example.com')
    el.submit()
    expect(name.getAttribute('status'), '双置错后仍还原为宿主原值 warning').toBe('warning')
  })
})

describe('size 别名等价（form 表级下发）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  function mountF(fields: string, attrs: Record<string, string> = {}): OASForm {
    const el = new OASForm()
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    el.innerHTML = fields
    document.body.appendChild(el)
    return el
  }

  it('sm/md/lg 归一为全称后下发 data-form-size 与子控件 data-size', () => {
    const el = mountF('<oas-input name="a"></oas-input><oas-cascader></oas-cascader>', { size: 'sm' })
    const inp = el.querySelector('oas-input')!
    const cas = el.querySelector('oas-cascader')!
    expect(inp.getAttribute('data-form-size')).toBe('small')
    expect(inp.getAttribute('data-size')).toBe('small')
    expect(cas.getAttribute('data-form-size')).toBe('small')
    expect(cas.getAttribute('data-size')).toBe('small')
    el.setAttribute('size', 'lg')
    expect(inp.getAttribute('data-form-size')).toBe('large')
    expect(inp.getAttribute('data-size')).toBe('large')
    el.setAttribute('size', 'md')
    expect(inp.getAttribute('data-form-size')).toBe('medium')
  })
})
