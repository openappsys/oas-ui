import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { OASCheckbox, OASCheckboxGroup } from './index.js'
import { readShadowStyleText } from '@oas-ui/core/styles'
import '../../framework/config-provider/index.js'

function mountCheckbox(attrs: Record<string, string> = {}, slot = '选项'): OASCheckbox {
  const el = new OASCheckbox()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  el.textContent = slot
  document.body.appendChild(el)
  return el
}

function native(el: OASCheckbox): HTMLInputElement {
  return el.shadowRoot!.querySelector('input')!
}

describe('OASCheckbox', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('渲染原生 checkbox，label 关联', async () => {
    const el = mountCheckbox({}, '记住我')
    const input = native(el)
    await Promise.resolve()
    expect(input.type).toBe('checkbox')
    expect(el.textContent).toContain('记住我')
    expect(input.id).toMatch(/^oas-cb-[a-z0-9]+$/)
    expect(el.shadowRoot!.querySelector('label')!.getAttribute('for')).toBe(input.id)
  })

  it('checked 受控同步，点击切换并派发 oas-change', () => {
    const el = mountCheckbox({ checked: '' })
    expect(native(el).checked).toBe(true)
    el.addEventListener('oas-change', () => undefined)
    native(el).click()
    expect(native(el).checked).toBe(false)
  })

  it('外部改 checked 属性增量同步', () => {
    const el = mountCheckbox()
    const input = native(el)
    el.setAttribute('checked', '')
    expect(native(el)).toBe(input)
    expect(input.checked).toBe(true)
  })

  it('indeterminate 半选状态', () => {
    const el = mountCheckbox({ indeterminate: '' })
    expect(native(el).indeterminate).toBe(true)
  })

  it('disabled 不可交互', () => {
    const el = mountCheckbox({ disabled: '', checked: '' })
    const input = native(el)
    input.click()
    expect(input.checked).toBe(true)
    expect(input.disabled).toBe(true)
  })
})

describe('OASCheckbox 尺寸档（size）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('size 镜像 data-size，默认 medium', () => {
    const el = mountCheckbox()
    expect(el.getAttribute('data-size')).toBe('medium')
  })

  it('size=small/large 镜像对应档', () => {
    expect(mountCheckbox({ size: 'small' }).getAttribute('data-size')).toBe('small')
    expect(mountCheckbox({ size: 'large' }).getAttribute('data-size')).toBe('large')
  })

  it('非法 size 静默回落 medium', () => {
    expect(mountCheckbox({ size: 'huge' }).getAttribute('data-size')).toBe('medium')
  })

  it('外部改 size 属性增量同步 data-size', () => {
    const el = mountCheckbox()
    el.setAttribute('size', 'small')
    expect(el.getAttribute('data-size')).toBe('small')
  })
})

describe('OASCheckbox 只读（readonly）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('readonly 可聚焦不切换，aria-readonly 同步', () => {
    const el = mountCheckbox({ readonly: '' })
    const input = native(el)
    expect(input.getAttribute('aria-readonly')).toBe('true')
    input.click()
    expect(input.checked).toBe(false)
    // 可聚焦：focus 委托仍生效（disabled 才不可聚焦）
    el.focus()
    expect(el.shadowRoot!.activeElement).toBe(input)
  })

  it('readonly 已选项点击保持勾选', () => {
    const el = mountCheckbox({ readonly: '', checked: '' })
    const input = native(el)
    input.click()
    expect(input.checked).toBe(true)
    expect(el.hasAttribute('checked')).toBe(true)
  })

  it('移除 readonly 恢复可切换', () => {
    const el = mountCheckbox({ readonly: '' })
    el.removeAttribute('readonly')
    native(el).click()
    expect(native(el).checked).toBe(true)
  })
})

describe('OASCheckbox 校验态（status）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('status 镜像 data-status', () => {
    expect(mountCheckbox({ status: 'error' }).getAttribute('data-status')).toBe('error')
    expect(mountCheckbox({ status: 'warning' }).getAttribute('data-status')).toBe('warning')
    expect(mountCheckbox({ status: 'success' }).getAttribute('data-status')).toBe('success')
  })

  it('status=error 联动 aria-invalid，清理时移除', () => {
    const el = mountCheckbox({ status: 'error' })
    expect(el.getAttribute('aria-invalid')).toBe('true')
    el.setAttribute('status', 'success')
    expect(el.getAttribute('aria-invalid')).toBe(null)
  })

  it('移除 status 属性清空 data-status', () => {
    const el = mountCheckbox({ status: 'error' })
    el.removeAttribute('status')
    expect(el.getAttribute('data-status')).toBe(null)
  })

  it('非法 status 静默回落（无 data-status）', () => {
    expect(mountCheckbox({ status: 'fatal' }).getAttribute('data-status')).toBe(null)
  })
})

describe('OASCheckbox 自定义指示器插槽', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('checked-icon 插槽内容在场时镜像 data-custom-checked-icon', () => {
    const el = new OASCheckbox()
    el.textContent = '收藏'
    const tpl = document.createElement('template')
    tpl.setAttribute('slot', 'checked-icon')
    tpl.innerHTML = '<svg>♡</svg>'
    el.appendChild(tpl)
    document.body.appendChild(el)
    expect(el.getAttribute('data-custom-checked-icon')).toBe('')
  })

  it('template[slot] 指示器内容克隆展开进指示器容器', () => {
    const el = new OASCheckbox()
    el.textContent = '收藏'
    const tpl = document.createElement('template')
    tpl.setAttribute('slot', 'checked-icon')
    tpl.innerHTML = '<span class="fav">♥</span>'
    el.appendChild(tpl)
    document.body.appendChild(el)
    const holder = el.shadowRoot!.querySelector('.indicator-checked')!.querySelector('.indicator-tpl')
    expect(holder!.querySelectorAll('.fav').length).toBe(1)
  })

  it('indeterminate-icon 插槽同理', () => {
    const el = new OASCheckbox()
    el.textContent = '全选'
    const tpl = document.createElement('template')
    tpl.setAttribute('slot', 'indeterminate-icon')
    tpl.innerHTML = '<span>—</span>'
    el.appendChild(tpl)
    document.body.appendChild(el)
    expect(el.getAttribute('data-custom-indeterminate-icon')).toBe('')
  })

  it('无插槽时不镜像（回落原生 input 显示）', () => {
    const el = mountCheckbox()
    expect(el.hasAttribute('data-custom-checked-icon')).toBe(false)
  })
})

describe('OASCheckbox 辅助文本（description）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('description 属性渲染为次要文本', () => {
    const el = mountCheckbox({}, '主文案')
    el.setAttribute('description', '副文本说明')
    const desc = el.shadowRoot!.querySelector('.description')!
    expect(desc.textContent).toContain('副文本说明')
  })

  it('无 description 时隐藏次要文本容器', () => {
    const el = mountCheckbox()
    const desc = el.shadowRoot!.querySelector('.description') as HTMLElement
    expect(desc.hidden).toBe(true)
  })

  it('slot="description" 分发优先于属性（.desc-text 让位）', () => {
    const el = new OASCheckbox()
    el.setAttribute('description', '属性文本')
    el.innerHTML = '主文案<span slot="description">插槽文本</span>'
    document.body.appendChild(el)
    const desc = el.shadowRoot!.querySelector('.description') as HTMLElement
    expect(desc.hidden).toBe(false)
    const descSlot = el.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="description"]')!
    expect(descSlot.assignedElements().some((n) => (n.textContent ?? '').includes('插槽文本'))).toBe(true)
    // 有分发时属性文本节点让位隐藏
    expect((desc.querySelector('.desc-text') as HTMLElement).hidden).toBe(true)
  })

  it('组件永不写 description slot 的子树（slotchange 自激死循环回归防护）', () => {
    const el = mountCheckbox({}, '主文案')
    el.setAttribute('description', '副文本')
    el.setAttribute('description', '再改一次')
    const descSlot = el.shadowRoot!.querySelector('slot[name="description"]')!
    expect(descSlot.childNodes.length).toBe(0)
  })
})

describe('OASCheckbox label 位置（label-position）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('label-position 属性透传存活（视觉由 CSS row-reverse 切换）', () => {
    const el = mountCheckbox({ 'label-position': 'start' })
    expect(el.getAttribute('label-position')).toBe('start')
  })
})

describe('OASCheckbox 卡片形态（variant=card）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('variant 镜像 data-variant，非法值回落 default', () => {
    expect(mountCheckbox({ variant: 'card' }).getAttribute('data-variant')).toBe('card')
    expect(mountCheckbox().getAttribute('data-variant')).toBe('default')
    expect(mountCheckbox({ variant: 'pill' }).getAttribute('data-variant')).toBe('default')
  })
})

describe('OASCheckbox focus / blur 事件', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('input 聚焦/失焦派发 oas-focus / oas-blur', () => {
    const el = mountCheckbox()
    const events: string[] = []
    el.addEventListener('oas-focus', () => events.push('focus'))
    el.addEventListener('oas-blur', () => events.push('blur'))
    native(el).focus()
    native(el).blur()
    expect(events).toEqual(['focus', 'blur'])
  })
})

describe('OASCheckboxGroup', () => {
  function mountGroup(): OASCheckboxGroup {
    const el = new OASCheckboxGroup()
    el.setAttribute('value', '["a"]')
    el.innerHTML = `
      <oas-checkbox value="a">A</oas-checkbox>
      <oas-checkbox value="b">B</oas-checkbox>
      <oas-checkbox value="c">C</oas-checkbox>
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

  it('用原生 fieldset + legend 组织，value 数组驱动子项勾选', async () => {
    const el = mountGroup()
    await Promise.resolve()
    expect(el.shadowRoot!.querySelectorAll('fieldset').length).toBe(1)
    const checkbox = el.querySelector('oas-checkbox')!
    expect(checkbox.hasAttribute('checked')).toBe(true)
  })

  it('子项变化同步 group 的 value', () => {
    const el = mountGroup()
    const b = el.querySelector('oas-checkbox[value="b"]')!
    ;(b.shadowRoot!.querySelector('input')! as HTMLInputElement).click()
    expect(el.getAttribute('value')).toContain('"b"')
  })
})

describe('OASCheckboxGroup 组级能力', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  function mountGroup(attrs: Record<string, string> = {}): OASCheckboxGroup {
    const el = new OASCheckboxGroup()
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    el.innerHTML = `
      <oas-checkbox value="a">A</oas-checkbox>
      <oas-checkbox value="b">B</oas-checkbox>
      <oas-checkbox value="c">C</oas-checkbox>
    `
    document.body.appendChild(el)
    return el
  }

  function itemInput(el: OASCheckboxGroup, value: string): HTMLInputElement {
    const item = el.querySelector(`oas-checkbox[value="${value}"]`)!
    return item.shadowRoot!.querySelector('input')!
  }

  it('子项点击只派发一次组 oas-change（重复挂监听债修复）', () => {
    const el = mountGroup({ value: '["a"]' })
    let count = 0
    // 只计组自身派发的 oas-change（子项事件 bubbles 穿过组 host，属正常传播不算）
    el.addEventListener('oas-change', (e) => {
      if (e.target === el) count++
    })
    // 多轮 attribute 变化触发 collect 重跑（历史债场景）
    el.setAttribute('value', '["a","b"]')
    el.setAttribute('value', '["a"]')
    itemInput(el, 'b').click()
    expect(count).toBe(1)
  })

  it('组级 disabled 不抹掉子项自身 disabled（豁免语义分立）', () => {
    const el = mountGroup()
    const b = el.querySelector('oas-checkbox[value="b"]')!
    b.setAttribute('disabled', '')
    expect(itemInput(el, 'b').disabled).toBe(true)
    expect(itemInput(el, 'a').disabled).toBe(false)
    // 组级 disabled 下发时全部禁用
    el.setAttribute('disabled', '')
    expect(itemInput(el, 'a').disabled).toBe(true)
  })

  it('组级 size/status/readonly 下发子项（data-group-* 镜像）', () => {
    const el = mountGroup({ size: 'small', status: 'error', readonly: '' })
    const a = el.querySelector('oas-checkbox[value="a"]')!
    expect(a.getAttribute('data-group-size')).toBe('small')
    expect(a.getAttribute('data-group-status')).toBe('error')
    expect(a.getAttribute('data-group-readonly')).toBe('')
    // 子项显式 size 优先于组下发
    a.setAttribute('size', 'large')
    expect(a.getAttribute('data-size')).toBe('large')
  })

  it('direction 镜像 data-direction，默认 vertical', () => {
    expect(mountGroup().getAttribute('data-direction')).toBe('vertical')
    expect(mountGroup({ direction: 'horizontal' }).getAttribute('data-direction')).toBe('horizontal')
    expect(mountGroup({ direction: 'diagonal' }).getAttribute('data-direction')).toBe('vertical')
  })

  it('options 数据通道渲染子项并可交互', () => {
    const el = mountGroup({
      value: '["x"]',
      options: JSON.stringify([
        { label: '选项X', value: 'x' },
        { label: '选项Y', value: 'y', description: 'Y 的说明' },
        { label: '选项Z', value: 'z', disabled: true },
      ]),
    })
    const options = el.shadowRoot!.querySelector('.options')!
    const items = [...options.querySelectorAll('oas-checkbox')]
    expect(items.length).toBe(3)
    expect(items[0]!.hasAttribute('checked')).toBe(true)
    expect(items[1]!.getAttribute('description')).toBe('Y 的说明')
    expect(items[2]!.hasAttribute('disabled')).toBe(true)
    // 点击 options 渲染的子项同步组 value
    ;(items[1]!.shadowRoot!.querySelector('input')! as HTMLInputElement).click()
    expect(JSON.parse(el.getAttribute('value')!)).toEqual(['x', 'y'])
  })

  it('options 属性在场时忽略子元素声明', () => {
    const el = mountGroup({ options: JSON.stringify([{ label: 'X', value: 'x' }]) })
    const fieldset = el.shadowRoot!.querySelector('fieldset')!
    const light = el.querySelector('oas-checkbox[value="a"]') as HTMLElement
    expect(fieldset.querySelectorAll('oas-checkbox').length).toBe(1)
    expect(light.hasAttribute('hidden')).toBe(false) // light 子项不删（仅视觉让位）
  })

  it('max 达上限未选项拦截并派发 oas-exceed-limit，已选项仍可取消', () => {
    const el = mountGroup({ value: '["a","b"]', max: '2' })
    // 未选项 c 被 limit 拦截
    const c = el.querySelector('oas-checkbox[value="c"]')!
    expect(c.hasAttribute('data-limit-blocked')).toBe(true)
    const events: unknown[] = []
    el.addEventListener('oas-exceed-limit', (e) => events.push((e as CustomEvent).detail))
    itemInput(el, 'c').click()
    expect(itemInput(el, 'c').checked).toBe(false)
    expect(events).toEqual([{ value: 'c', max: 2 }])
    // 已选项 b 可取消，取消后 c 解锁
    itemInput(el, 'b').click()
    expect(c.hasAttribute('data-limit-blocked')).toBe(false)
  })

  it('达限锁定项内层 input 带 aria-disabled（仍可聚焦、非原生 disabled），解锁后移除', () => {
    const el = mountGroup({ value: '["a","b"]', max: '2' })
    const c = itemInput(el, 'c')
    expect(c.getAttribute('aria-disabled')).toBe('true')
    // 锁定不是原生 disabled：Tab 仍可达，只是语义上不可切换（点击回传 oas-limit-blocked）
    expect(c.disabled).toBe(false)
    expect(c.tabIndex).toBe(0)
    // 已选项不受限
    expect(itemInput(el, 'a').hasAttribute('aria-disabled')).toBe(false)
    // 取消一项 → 解锁后属性移除（不残留 "false"）
    itemInput(el, 'b').click()
    expect(itemInput(el, 'c').hasAttribute('aria-disabled')).toBe(false)
  })

  it('项自身 disabled 与达限锁定并存：原生 disabled 承载语义，不重复挂 aria-disabled', () => {
    const el = mountGroup({ value: '["a","b"]', max: '2' })
    const d = el.querySelector('oas-checkbox[value="c"]')!
    d.setAttribute('disabled', '')
    expect(itemInput(el, 'c').disabled).toBe(true)
    expect(itemInput(el, 'c').hasAttribute('aria-disabled')).toBe(false)
    // 解除自身禁用：达限锁定语义回落到 aria-disabled
    d.removeAttribute('disabled')
    expect(itemInput(el, 'c').disabled).toBe(false)
    expect(itemInput(el, 'c').getAttribute('aria-disabled')).toBe('true')
  })

  it('min 保底：≤min 时已选项拦截取消', () => {
    const el = mountGroup({ value: '["a"]', min: '1' })
    const a = el.querySelector('oas-checkbox[value="a"]')!
    expect(a.hasAttribute('data-limit-blocked')).toBe(true)
    itemInput(el, 'a').click()
    expect(itemInput(el, 'a').checked).toBe(true)
    // 未选项不受 min 影响
    itemInput(el, 'b').click()
    expect(itemInput(el, 'b').checked).toBe(true)
  })

  it('非法 max/min 忽略', () => {
    const el = mountGroup({ value: '["a"]', max: 'abc', min: '-1' })
    expect(el.querySelector('oas-checkbox')!.hasAttribute('data-limit-blocked')).toBe(false)
  })

  it('组级 readonly 下发后子项不可切换', () => {
    const el = mountGroup({ readonly: '' })
    itemInput(el, 'a').click()
    expect(itemInput(el, 'a').checked).toBe(false)
  })
})

describe('OASCheckboxGroup loading / 空态', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  function mountGroup(attrs: Record<string, string> = {}, html = ''): OASCheckboxGroup {
    const el = new OASCheckboxGroup()
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    el.innerHTML = html
    document.body.appendChild(el)
    return el
  }

  function status(el: OASCheckboxGroup): HTMLElement {
    return el.shadowRoot!.querySelector<HTMLElement>('.status')!
  }

  it('loading：行为可观测（spinner + 文案 + fieldset aria-busy），移除后状态块隐藏', () => {
    const el = mountGroup({ loading: '' }, '<oas-checkbox value="a">A</oas-checkbox>')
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

describe('OASCheckboxGroup 全选联动（check-all）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  function mountCheckAll(attrs: Record<string, string> = {}): OASCheckboxGroup {
    const el = new OASCheckboxGroup()
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    el.innerHTML = `
      <oas-checkbox value="a">A</oas-checkbox>
      <oas-checkbox value="b">B</oas-checkbox>
      <oas-checkbox value="c" disabled>C（禁用）</oas-checkbox>
    `
    const all = document.createElement('oas-checkbox')
    all.setAttribute('check-all', '')
    all.textContent = '全选'
    el.prepend(all)
    document.body.appendChild(el)
    return el
  }

  function allItem(el: OASCheckboxGroup): OASCheckbox {
    return el.querySelector('oas-checkbox[check-all]')! as OASCheckbox
  }

  function itemInput(el: OASCheckboxGroup, value: string): HTMLInputElement {
    const item = el.querySelector(`oas-checkbox[value="${value}"]`)!
    return item.shadowRoot!.querySelector('input')!
  }

  it('子项部分选中时全选项呈半选', () => {
    const el = mountCheckAll({ value: '["a"]' })
    const all = allItem(el)
    expect(all.hasAttribute('checked')).toBe(false)
    expect(all.hasAttribute('indeterminate')).toBe(true)
  })

  it('子项全选中（跳过禁用项）时全选项勾选', () => {
    const el = mountCheckAll({ value: '["a","b"]' })
    const all = allItem(el)
    expect(all.hasAttribute('checked')).toBe(true)
    expect(all.hasAttribute('indeterminate')).toBe(false)
  })

  it('无选中时全选项空态', () => {
    const el = mountCheckAll()
    const all = allItem(el)
    expect(all.hasAttribute('checked')).toBe(false)
    expect(all.hasAttribute('indeterminate')).toBe(false)
  })

  it('点击全选项选中全部可选项，再点取消', () => {
    const el = mountCheckAll()
    const allInput = allItem(el).shadowRoot!.querySelector('input')!
    allInput.click()
    expect(JSON.parse(el.getAttribute('value')!)).toEqual(['a', 'b'])
    expect(allItem(el).hasAttribute('checked')).toBe(true)
    allInput.click()
    expect(JSON.parse(el.getAttribute('value')!)).toEqual([])
    expect(allItem(el).hasAttribute('checked')).toBe(false)
  })

  it('子项变化回写全选项半选态', () => {
    const el = mountCheckAll()
    itemInput(el, 'a').click()
    expect(allItem(el).hasAttribute('indeterminate')).toBe(true)
    itemInput(el, 'b').click()
    expect(allItem(el).hasAttribute('checked')).toBe(true)
    expect(allItem(el).hasAttribute('indeterminate')).toBe(false)
  })

  it('check-all 项不参与组 value', () => {
    const el = mountCheckAll()
    const all = allItem(el)
    expect(all.getAttribute('value')).toBe(null)
    itemInput(el, 'a').click()
    expect(JSON.parse(el.getAttribute('value')!)).toEqual(['a'])
  })

  it('与 max 组合：全选受上限截断且呈半选', () => {
    const el = mountCheckAll({ max: '1' })
    const allInput = allItem(el).shadowRoot!.querySelector('input')!
    allInput.click()
    expect(JSON.parse(el.getAttribute('value')!).length).toBe(1)
    expect(allItem(el).hasAttribute('indeterminate')).toBe(true)
  })
})

describe('OASCheckboxGroup focus / blur 事件', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('子项聚焦派发组 oas-focus，离开派发 oas-blur', () => {
    const el = new OASCheckboxGroup()
    el.innerHTML = `<oas-checkbox value="a">A</oas-checkbox>`
    document.body.appendChild(el)
    const events: string[] = []
    el.addEventListener('oas-focus', () => events.push('focus'))
    el.addEventListener('oas-blur', () => events.push('blur'))
    const input = el.querySelector('oas-checkbox')!.shadowRoot!.querySelector('input')!
    input.focus()
    expect(events).toEqual(['focus'])
    input.blur()
    expect(events).toEqual(['focus', 'blur'])
  })

  it('组内子项间转移不误报（relatedTarget 在组内）', () => {
    const el = new OASCheckboxGroup()
    el.innerHTML = `<oas-checkbox value="a">A</oas-checkbox><oas-checkbox value="b">B</oas-checkbox>`
    document.body.appendChild(el)
    const events: string[] = []
    el.addEventListener('oas-focus', () => events.push('focus'))
    el.addEventListener('oas-blur', () => events.push('blur'))
    const [a, b] = [...el.querySelectorAll('oas-checkbox')]
    const ia = a!.shadowRoot!.querySelector('input')!
    const ib = b!.shadowRoot!.querySelector('input')!
    ia.focus()
    // 手动派发带 relatedTarget 的 focusout（模拟浏览器焦点转移）
    ia.dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true, relatedTarget: ib }))
    ib.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: true }))
    expect(events).toEqual(['focus'])
  })
})

describe('OASCheckbox focus 委托', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('host.focus() 委托到 shadow 内原生 checkbox', () => {
    const el = new OASCheckbox()
    el.textContent = '记住我'
    document.body.appendChild(el)
    el.focus()
    expect(el.shadowRoot!.activeElement).toBe(el.shadowRoot!.querySelector('input'))
  })
})

describe('OASCheckbox 全局禁用注入（config-provider disabled）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('provider disabled：checkbox 无显式 disabled 时继承禁用 + 宿主 data-disabled 镜像', () => {
    const cp = document.createElement('oas-config-provider')
    cp.setAttribute('disabled', '')
    const el = new OASCheckbox()
    el.textContent = '选项'
    cp.appendChild(el)
    document.body.appendChild(cp)

    expect(native(el).disabled).toBe(true)
    expect(el.hasAttribute('data-disabled')).toBe(true)
  })

  it('provider disabled + disabled-skip：checkbox 保持可交互（不镜像）', () => {
    const cp = document.createElement('oas-config-provider')
    cp.setAttribute('disabled', '')
    const el = new OASCheckbox()
    el.setAttribute('disabled-skip', '')
    el.textContent = '选项'
    cp.appendChild(el)
    document.body.appendChild(cp)

    expect(native(el).disabled).toBe(false)
    expect(el.hasAttribute('data-disabled')).toBe(false)
  })

  it('provider disabled 时点击不改变勾选态', () => {
    const cp = document.createElement('oas-config-provider')
    cp.setAttribute('disabled', '')
    const el = new OASCheckbox()
    el.textContent = '选项'
    cp.appendChild(el)
    document.body.appendChild(cp)

    const i = native(el)
    i.click()
    expect(i.checked).toBe(false)
  })
})

describe('OASCheckbox true-value / false-value（值映射）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  const fakeInternals = (el: OASCheckbox) => {
    const fake = { setFormValue: vi.fn(), setValidity: vi.fn(), labels: null, form: null }
    ;(el as unknown as { internals_: unknown }).internals_ = fake
    return fake
  }

  it('设置映射后 oas-change detail.value 返回映射值（对齐 switch）', () => {
    const el = mountCheckbox({ 'true-value': 'YES', 'false-value': 'NO' })
    const details: unknown[] = []
    el.addEventListener('oas-change', (e: Event) => details.push((e as CustomEvent).detail))
    native(el).click()
    native(el).click()
    expect(details).toEqual([
      { checked: true, value: 'YES' },
      { checked: false, value: 'NO' },
    ])
  })

  it('未设置映射时 detail.value 保持 value 属性语义（零破坏）', () => {
    const el = mountCheckbox({ value: 'agree' })
    const details: unknown[] = []
    el.addEventListener('oas-change', (e: Event) => details.push((e as CustomEvent).detail))
    native(el).click()
    native(el).click()
    expect(details).toEqual([
      { checked: true, value: 'agree' },
      { checked: false, value: 'agree' },
    ])
  })

  it('部分设置映射：缺失侧回落布尔（对齐 switch）', () => {
    const el = mountCheckbox({ 'true-value': 'YES' })
    const details: unknown[] = []
    el.addEventListener('oas-change', (e: Event) => details.push((e as CustomEvent).detail))
    native(el).click()
    native(el).click()
    expect(details).toEqual([
      { checked: true, value: 'YES' },
      { checked: false, value: false },
    ])
  })

  it('value getter 返回当前映射值；未设置映射时为 value 属性（选项标识通道）', () => {
    const mapped = mountCheckbox({ 'true-value': 'YES', 'false-value': 'NO' })
    expect(mapped.value).toBe('NO')
    native(mapped).click()
    expect(mapped.value).toBe('YES')
    const plain = mountCheckbox({ value: 'agree', checked: '' })
    expect(plain.value).toBe('agree')
  })

  it('value setter：写映射值驱动 checked，未匹配的值忽略', () => {
    const el = mountCheckbox({ 'true-value': 'YES', 'false-value': 'NO' })
    expect(el.hasAttribute('checked')).toBe(false)
    el.value = 'YES'
    expect(el.hasAttribute('checked')).toBe(true)
    el.value = 'NO'
    expect(el.hasAttribute('checked')).toBe(false)
    el.value = 'UNMATCHED'
    expect(el.hasAttribute('checked')).toBe(false)
  })

  it('value setter 未设置映射：布尔切换勾选；字符串写回 value 属性（Vue property 通道兼容）', () => {
    const el = mountCheckbox()
    el.value = true
    expect(el.hasAttribute('checked')).toBe(true)
    el.value = false
    expect(el.hasAttribute('checked')).toBe(false)
    el.value = 'other-id'
    expect(el.getAttribute('value')).toBe('other-id')
  })

  it('表单提交值：勾选提交 true-value，取消提交 null（照「开才提交」语义）', () => {
    const el = mountCheckbox({ 'true-value': 'YES', 'false-value': 'NO' })
    const fake = fakeInternals(el)
    native(el).click()
    expect(fake.setFormValue).toHaveBeenLastCalledWith('YES')
    native(el).click()
    expect(fake.setFormValue).toHaveBeenLastCalledWith(null)
    // 未设置映射回落既有语义：value 属性 / 缺省 on
    const plain = mountCheckbox({ value: 'agree', checked: '' })
    const fakePlain = fakeInternals(plain)
    plain.setAttribute('size', 'small') // 触发 update → 同步 FormData
    expect(fakePlain.setFormValue).toHaveBeenLastCalledWith('agree')
    const bare = mountCheckbox({ checked: '' })
    const fakeBare = fakeInternals(bare)
    bare.setAttribute('size', 'small')
    expect(fakeBare.setFormValue).toHaveBeenLastCalledWith('on')
  })

  it('checkbox-group 内映射不生效：detail.value 与表单提交值保持选项标识（组内 value 语义不变）', () => {
    const group = new OASCheckboxGroup()
    group.setAttribute('value', '[]')
    const child = new OASCheckbox()
    child.setAttribute('value', 'a')
    child.setAttribute('true-value', 'YES')
    child.setAttribute('false-value', 'NO')
    child.textContent = 'A'
    group.appendChild(child)
    document.body.appendChild(group)
    const fake = fakeInternals(child)
    const details: unknown[] = []
    child.addEventListener('oas-change', (e: Event) => details.push((e as CustomEvent).detail))
    native(child).click()
    expect(details).toEqual([{ checked: true, value: 'a' }])
    expect(fake.setFormValue).toHaveBeenLastCalledWith('a')
    // 组值照常收集（不受映射干扰）
    expect(JSON.parse(group.getAttribute('value')!)).toEqual(['a'])
  })

  it('true-value / false-value 进入 observedAttributes', () => {
    expect(OASCheckbox.observedAttributes).toContain('true-value')
    expect(OASCheckbox.observedAttributes).toContain('false-value')
  })
})

describe('OASCheckbox RTL 逻辑方向化', () => {
  it('勾选框与文本间距走逻辑属性（flex gap），无物理方向 padding/margin', () => {
    const el = mountCheckbox({}, '记住我')
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toMatch(/label \{[^}]*gap: var\(--oas-space-2\)/)
    expect(css).not.toMatch(/(padding|margin)-(left|right)/)
    expect(css).not.toMatch(/(^|[^-a-z])(left|right):\s/)
    // label-position=start 的镜像走 row-reverse（RTL 下 flex 自动再镜像）
    expect(css).toContain('flex-direction: row-reverse')
  })
})

describe('form-associated（原生表单集成）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  const fakeInternals = (el: OASCheckbox) => {
    const fake = { setFormValue: vi.fn(), setValidity: vi.fn(), labels: null, form: null }
    ;(el as unknown as { internals_: unknown }).internals_ = fake
    return fake
  }

  it('静态声明 formAssociated = true；无 ElementInternals 环境下 labels/form 为 null（静默降级）', () => {
    expect((OASCheckbox as unknown as { formAssociated: boolean }).formAssociated).toBe(true)
    const el = mountCheckbox()
    expect(el.labels).toBeNull()
    expect(el.form).toBeNull()
  })

  it('勾选才提交：checked 时 setFormValue(value 属性值)；无 value 属性提交缺省 on', () => {
    const named = mountCheckbox({ checked: '', value: 'agree' })
    const fakeNamed = fakeInternals(named)
    named.setAttribute('size', 'small') // 触发 update → 同步 FormData
    expect(fakeNamed.setFormValue).toHaveBeenLastCalledWith('agree')

    const plain = mountCheckbox({ checked: '' })
    const fakePlain = fakeInternals(plain)
    plain.setAttribute('size', 'small')
    expect(fakePlain.setFormValue).toHaveBeenLastCalledWith('on')
  })

  it('未勾选提交 null（FormData 不含此项）', () => {
    const el = mountCheckbox({ value: 'agree' })
    const fake = fakeInternals(el)
    el.setAttribute('size', 'small')
    expect(fake.setFormValue).toHaveBeenLastCalledWith(null)
  })

  it('点击切换同步 FormData：勾上提交 value、取消提交 null', () => {
    const el = mountCheckbox({ value: 'agree' })
    const fake = fakeInternals(el)
    native(el).click()
    expect(fake.setFormValue).toHaveBeenLastCalledWith('agree')
    native(el).click()
    expect(fake.setFormValue).toHaveBeenLastCalledWith(null)
  })

  it('受控 checked 写入同步 FormData', () => {
    const el = mountCheckbox({ value: 'agree' })
    const fake = fakeInternals(el)
    el.setAttribute('checked', '')
    expect(fake.setFormValue).toHaveBeenLastCalledWith('agree')
  })

  it('checked 场景下改 value 属性同步新提交值；indeterminate 不影响提交（checked 管提交，与原生一致）', () => {
    const el = mountCheckbox({ checked: '', value: 'a' })
    const fake = fakeInternals(el)
    el.setAttribute('value', 'b')
    expect(fake.setFormValue).toHaveBeenLastCalledWith('b')
    el.setAttribute('indeterminate', '')
    expect(fake.setFormValue).toHaveBeenLastCalledWith('b')
  })

  it('formResetCallback：恢复 checked 属性态并重同步 FormData，不派发事件', () => {
    const el = mountCheckbox({ checked: '', value: 'agree' })
    const fake = fakeInternals(el)
    let changes = 0
    el.addEventListener('oas-change', () => changes++)
    // 模拟未走属性同步的直接改写（属性态仍为勾选）
    native(el).checked = false
    el.formResetCallback()
    expect(native(el).checked).toBe(true)
    expect(fake.setFormValue).toHaveBeenLastCalledWith('agree')
    expect(changes, 'reset 不派发 oas-change').toBe(0)
  })

  it('required：未勾 valueMissing，勾选后恢复合法', () => {
    const el = mountCheckbox({ required: '', value: 'agree' })
    const fake = fakeInternals(el)
    el.setAttribute('size', 'small') // 触发 update → 校验链同步
    // flag 为 true 时 message 按 Chromium 契约必须非空（基类 setValidity 会显式补 anchor 实参，只查前两个参数）
    const missing = fake.setValidity.mock.calls.at(-1)
    expect(missing?.[0]).toEqual({ valueMissing: true })
    expect(typeof missing?.[1]).toBe('string')
    expect(missing?.[1] as string).toMatch(/\S/)
    native(el).click()
    expect(fake.setValidity).toHaveBeenLastCalledWith({})
  })

  it('formDisabledCallback：表单链路禁用并入（不回写 disabled 属性防自锁），解除后恢复', () => {
    const el = mountCheckbox()
    el.formDisabledCallback(true)
    expect(el.hasAttribute('disabled'), '不回写 disabled 属性（自锁防线）').toBe(false)
    expect(native(el).disabled).toBe(true)
    expect(el.hasAttribute('data-disabled')).toBe(true)
    el.formDisabledCallback(false)
    expect(native(el).disabled).toBe(false)
    expect(el.hasAttribute('data-disabled')).toBe(false)
  })

  it('label 点击（派到宿主的 click）聚焦 shadow 内真实 input；点击内层不再重复聚焦', () => {
    const el = mountCheckbox()
    const spy = vi.spyOn(native(el), 'focus')
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(spy).toHaveBeenCalledTimes(1)
    spy.mockClear()
    native(el).dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(spy).not.toHaveBeenCalled()
  })

  it('focus() 转到 shadow 内真实 input', () => {
    const el = mountCheckbox()
    const spy = vi.spyOn(native(el), 'focus')
    el.focus()
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('宿主点击（外部 label 合成 click 同路径）切换勾选；用户交互后 reset 回初始基线（交互不污染基线）', () => {
    const el = mountCheckbox({ name: 'agree' })
    // 初始未勾；宿主 click → 转发内层原生 click → 勾选（与原生「label 点击勾选」对齐）
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(el.hasAttribute('checked')).toBe(true)
    expect(native(el).checked).toBe(true)

    // 用户交互已置脏；reset 回初始挂载态（未勾），不是交互后的勾选态
    el.formResetCallback()
    expect(el.hasAttribute('checked')).toBe(false)
    expect(native(el).checked).toBe(false)

    // 再点宿主 → 再次勾选（reset 已清脏，行为可重复）
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(el.hasAttribute('checked')).toBe(true)
  })
})

describe('OASCheckbox tabindex 透传', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('tabindex="3" 透传内层 input（tabIndex=3）', () => {
    const el = mountCheckbox({ tabindex: '3' })
    expect(native(el).tabIndex).toBe(3)
  })

  it('tabindex="-1" 移出 Tab 序（tabIndex=-1）', () => {
    const el = mountCheckbox({ tabindex: '-1' })
    expect(native(el).tabIndex).toBe(-1)
  })

  it('缺省不设 tabindex 属性（回落内层默认 0）', () => {
    const el = mountCheckbox()
    expect(native(el).hasAttribute('tabindex')).toBe(false)
    expect(native(el).tabIndex).toBe(0)
  })

  it('运行时移除 tabindex：内层同步摘除', () => {
    const el = mountCheckbox({ tabindex: '3' })
    el.removeAttribute('tabindex')
    expect(native(el).hasAttribute('tabindex')).toBe(false)
  })

  it('运行时修改 tabindex：内层即时跟随', () => {
    const el = mountCheckbox({ tabindex: '3' })
    el.setAttribute('tabindex', '-1')
    expect(native(el).tabIndex).toBe(-1)
  })

  it('非法值（非数字）不透传', () => {
    const el = mountCheckbox({ tabindex: 'abc' })
    expect(native(el).hasAttribute('tabindex')).toBe(false)
  })
})

describe('OASCheckbox 可访问名镜像（aria-label）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('宿主 aria-label 镜像给内层 input（空 slot 纯勾选格场景的可访问名）', () => {
    const el = mountCheckbox({ 'aria-label': '任务 · 张三' })
    expect(native(el).getAttribute('aria-label')).toBe('任务 · 张三')
  })

  it('运行时设置 aria-label：内层即时跟随', () => {
    const el = mountCheckbox()
    expect(native(el).hasAttribute('aria-label')).toBe(false)
    el.setAttribute('aria-label', '勾选该项')
    expect(native(el).getAttribute('aria-label')).toBe('勾选该项')
  })

  it('运行时移除 aria-label：内层同步摘除（回落 label 包裹的 slot 文字）', () => {
    const el = mountCheckbox({ 'aria-label': '临时名' })
    el.removeAttribute('aria-label')
    expect(native(el).hasAttribute('aria-label')).toBe(false)
  })

  it('空 aria-label 不镜像（不产生空名）', () => {
    const el = mountCheckbox({ 'aria-label': '' })
    expect(native(el).hasAttribute('aria-label')).toBe(false)
  })
})

describe('OASCheckbox 可访问名镜像（aria-labelledby）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('宿主 aria-labelledby 镜像给内层 input（idref 列表原样拷贝）', () => {
    const el = mountCheckbox({ 'aria-labelledby': 'cb-title cb-desc' }, '')
    expect(native(el).getAttribute('aria-labelledby')).toBe('cb-title cb-desc')
  })

  it('运行时设置 aria-labelledby：内层即时跟随', () => {
    const el = mountCheckbox({}, '')
    expect(native(el).hasAttribute('aria-labelledby')).toBe(false)
    el.setAttribute('aria-labelledby', 'cb-hint')
    expect(native(el).getAttribute('aria-labelledby')).toBe('cb-hint')
  })

  it('运行时移除 aria-labelledby：内层同步摘除（回落 label 包裹的 slot 文字）', () => {
    const el = mountCheckbox({ 'aria-labelledby': 'cb-hint' }, '')
    el.removeAttribute('aria-labelledby')
    expect(native(el).hasAttribute('aria-labelledby')).toBe(false)
  })

  it('空 aria-labelledby 不镜像（不产生空 idref 引用）', () => {
    const el = mountCheckbox({ 'aria-labelledby': '' }, '')
    expect(native(el).hasAttribute('aria-labelledby')).toBe(false)
  })

  it('aria-labelledby 有有效引用：可访问名以引用文本优先（跨根解析，覆盖 aria-label 通道）', () => {
    const hint = document.createElement('span')
    hint.id = 'cb-hint'
    hint.textContent = '任务说明'
    document.body.appendChild(hint)
    const el = mountCheckbox({ 'aria-label': '任务 · 张三', 'aria-labelledby': 'cb-hint' }, '')
    expect(native(el).getAttribute('aria-labelledby')).toBe('cb-hint')
    expect(native(el).getAttribute('aria-label')).toBe('任务说明')
  })

  it('跨根引用解析：引用元素存在时内层 aria-label 写引用文本快照（真实 AT 可用名）', () => {
    const hint = document.createElement('span')
    hint.id = 'cb-live'
    hint.textContent = '同步开关说明'
    document.body.appendChild(hint)
    const el = mountCheckbox({ 'aria-labelledby': 'cb-live' }, '')
    expect(native(el).getAttribute('aria-labelledby')).toBe('cb-live')
    expect(native(el).getAttribute('aria-label')).toBe('同步开关说明')
  })

  it('部分 idref 缺失容错：跳过缺失项，只用可解析元素文本', () => {
    const hint = document.createElement('span')
    hint.id = 'cb-part'
    hint.textContent = '有效项'
    document.body.appendChild(hint)
    const el = mountCheckbox({ 'aria-labelledby': 'cb-ghost cb-part' }, '')
    expect(native(el).getAttribute('aria-label')).toBe('有效项')
  })

  it('引用全缺失容错：aria-label 回落宿主 aria-label 通道（不写空名）', () => {
    const el = mountCheckbox({ 'aria-label': '宿主名', 'aria-labelledby': 'cb-ghost-only' }, '')
    expect(native(el).getAttribute('aria-labelledby')).toBe('cb-ghost-only')
    expect(native(el).getAttribute('aria-label')).toBe('宿主名')
  })

  it('运行时移除 aria-labelledby（引用曾解析成功）：内层摘除且 aria-label 恢复宿主通道', () => {
    const hint = document.createElement('span')
    hint.id = 'cb-rm'
    hint.textContent = '引用名'
    document.body.appendChild(hint)
    const el = mountCheckbox({ 'aria-labelledby': 'cb-rm' }, '')
    expect(native(el).getAttribute('aria-label')).toBe('引用名')
    el.removeAttribute('aria-labelledby')
    expect(native(el).hasAttribute('aria-labelledby')).toBe(false)
    expect(native(el).hasAttribute('aria-label')).toBe(false)
    // 宿主 aria-label 通道恢复独立可用
    el.setAttribute('aria-label', '宿主名')
    expect(native(el).getAttribute('aria-label')).toBe('宿主名')
  })
})

describe('OASCheckboxGroup value property（get/set）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  function mountGroup(attrs: Record<string, string> = {}): OASCheckboxGroup {
    const el = new OASCheckboxGroup()
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    el.innerHTML = `
      <oas-checkbox value="a">A</oas-checkbox>
      <oas-checkbox value="b">B</oas-checkbox>
      <oas-checkbox value="c">C</oas-checkbox>
    `
    document.body.appendChild(el)
    return el
  }

  it('get value 读勾选值数组（初值 + 交互后）', () => {
    const el = mountGroup({ value: '["a"]' })
    expect(el.value).toEqual(['a'])
    const b = el.querySelector('oas-checkbox[value="b"]')!
    b.shadowRoot!.querySelector<HTMLInputElement>('input')!.click()
    expect(el.value).toEqual(['a', 'b'])
  })

  it('set value 写入 JSON 并同步子项勾选态，不派发事件', () => {
    const el = mountGroup()
    let fired = 0
    el.addEventListener('oas-change', () => fired++)
    el.value = ['b', 'c']
    expect(JSON.parse(el.getAttribute('value')!)).toEqual(['b', 'c'])
    expect(el.value).toEqual(['b', 'c'])
    expect(el.querySelector('oas-checkbox[value="b"]')!.hasAttribute('checked')).toBe(true)
    expect(el.querySelector('oas-checkbox[value="a"]')!.hasAttribute('checked')).toBe(false)
    expect(fired).toBe(0)
  })

  it("'value' in el === true（原型访问器，非实例 expando）", () => {
    const el = mountGroup()
    expect('value' in el).toBe(true)
    expect(Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')).toBeDefined()
    el.value = ['a']
    expect(Object.hasOwn(el, 'value')).toBe(false)
  })
})

// ---- ：min/max 数量限制拦截信号方向可区分（min 不得冒充 max） ----

describe('OASCheckboxGroup 数量限制拦截信号方向', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  function mountGroup(attrs: Record<string, string> = {}): OASCheckboxGroup {
    const el = new OASCheckboxGroup()
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    el.innerHTML = `
      <oas-checkbox value="a">A</oas-checkbox>
      <oas-checkbox value="b">B</oas-checkbox>
      <oas-checkbox value="c">C</oas-checkbox>
    `
    document.body.appendChild(el)
    return el
  }

  function itemInput(el: OASCheckboxGroup, value: string): HTMLInputElement {
    return el.querySelector(`oas-checkbox[value="${value}"]`)!.shadowRoot!.querySelector('input')!
  }

  function collect(el: OASCheckboxGroup): { blocked: unknown[]; exceeded: unknown[] } {
    const blocked: unknown[] = []
    const exceeded: unknown[] = []
    // 只收组自身派发的事件（子项信号不得以同名事件二次穿透到宿主）
    el.addEventListener('oas-limit-blocked', (e) => {
      if (e.target === el) blocked.push((e as CustomEvent).detail)
    })
    el.addEventListener('oas-exceed-limit', (e) => exceeded.push((e as CustomEvent).detail))
    return { blocked, exceeded }
  }

  it('min 下限拦截：组派 oas-limit-blocked(limit=min)，不派 oas-exceed-limit（min+max 并存也不得串味）', () => {
    const el = mountGroup({ value: '["a"]', min: '1', max: '2' })
    const { blocked, exceeded } = collect(el)
    itemInput(el, 'a').click()
    expect(itemInput(el, 'a').checked, '下限保护：已选项不可取消').toBe(true)
    expect(blocked).toEqual([{ value: 'a', limit: 'min', min: 1 }])
    expect(exceeded, 'min 拦截不得冒充 max 越界').toEqual([])
  })

  it('max 上限拦截：保留 oas-exceed-limit 兼容契约，同时派 oas-limit-blocked(limit=max)', () => {
    const el = mountGroup({ value: '["a","b"]', max: '2' })
    const { blocked, exceeded } = collect(el)
    itemInput(el, 'c').click()
    expect(exceeded).toEqual([{ value: 'c', max: 2 }])
    expect(blocked).toEqual([{ value: 'c', limit: 'max', max: 2 }])
  })

  it('防御回滚路径（程序直改）：min 回滚同样派 limit=min 且不派 exceed-limit', () => {
    const el = mountGroup({ value: '["a"]', min: '1', max: '2' })
    const a = el.querySelector('oas-checkbox[value="a"]')!
    const { blocked, exceeded } = collect(el)
    a.removeAttribute('checked')
    a.dispatchEvent(new CustomEvent('oas-change', { detail: { checked: false, value: 'a' } }))
    expect(a.hasAttribute('checked'), 'min 防御回滚保持勾选').toBe(true)
    expect(blocked).toEqual([{ value: 'a', limit: 'min', min: 1 }])
    expect(exceeded).toEqual([])
  })

  it('防御回滚路径（程序直改）：max 回滚派 exceed-limit 与 limit-blocked(limit=max)', () => {
    const el = mountGroup({ value: '["a","b"]', max: '2' })
    const c = el.querySelector('oas-checkbox[value="c"]')!
    const { blocked, exceeded } = collect(el)
    c.setAttribute('checked', '')
    c.dispatchEvent(new CustomEvent('oas-change', { detail: { checked: true, value: 'c' } }))
    expect(c.hasAttribute('checked'), 'max 防御回滚取消勾选').toBe(false)
    expect(exceeded).toEqual([{ value: 'c', max: 2 }])
    expect(blocked).toEqual([{ value: 'c', limit: 'max', max: 2 }])
  })
})

describe('size 别名等价（checkbox / checkbox-group）', () => {
  it('单项 size 接受 sm/md/lg', () => {
    const el = mountCheckbox({ size: 'sm' })
    expect(el.getAttribute('data-size')).toBe('small')
    el.setAttribute('size', 'lg')
    expect(el.getAttribute('data-size')).toBe('large')
    el.setAttribute('size', 'md')
    expect(el.getAttribute('data-size')).toBe('medium')
    el.remove()
  })

  it('组 size 接受 sm/lg 别名下发全称，缺省不下发', () => {
    const g = new OASCheckboxGroup()
    g.setAttribute('size', 'sm')
    const c = new OASCheckbox()
    g.appendChild(c)
    document.body.appendChild(g)
    expect(c.getAttribute('data-group-size')).toBe('small')
    expect(c.getAttribute('data-size')).toBe('small')
    g.setAttribute('size', 'lg')
    expect(c.getAttribute('data-group-size')).toBe('large')
    g.removeAttribute('size')
    expect(c.hasAttribute('data-group-size')).toBe(false)
    g.remove()
  })
})
