import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { OASAddress } from './index.js'

function mount(attrs: Record<string, string> = {}): OASAddress {
  const el = new OASAddress()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  document.body.appendChild(el)
  return el
}

function q<T extends Element>(el: OASAddress, selector: string): T {
  return el.shadowRoot!.querySelector(selector) as T
}

const REGIONS = JSON.stringify([
  {
    name: '浙江省',
    children: [
      { name: '杭州市', children: [{ name: '西湖区' }, { name: '滨江区' }] },
      { name: '宁波市', children: [{ name: '海曙区' }] },
    ],
  },
  { name: '江苏省', children: [{ name: '南京市', children: [{ name: '玄武区' }] }] },
])

const VALUE = JSON.stringify({
  name: '张三',
  phone: '13800000000',
  province: '浙江省',
  city: '杭州市',
  district: '西湖区',
  detail: '文三路 100 号',
})

const ITEMS_JSON = JSON.stringify([
  {
    id: 'a1',
    name: '张三',
    phone: '13800000000',
    province: '浙江省',
    city: '杭州市',
    district: '西湖区',
    detail: '文三路 100 号',
    isDefault: true,
  },
  {
    id: 'a2',
    name: '李四',
    phone: '13900000000',
    province: '江苏省',
    city: '南京市',
    district: '玄武区',
    detail: '中山路 8 号',
  },
])

describe('OASAddress', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('edit 模式渲染联系人 / 地区 / 详细地址字段与保存按钮', () => {
    const el = mount({ regions: REGIONS })
    expect(q<HTMLInputElement>(el, 'input[name="name"]').tagName).toBe('INPUT')
    expect(q<HTMLInputElement>(el, 'input[name="phone"]').inputMode).toBe('tel')
    expect([...q<HTMLSelectElement>(el, '.province').options].map((o) => o.value)).toEqual(['', '浙江省', '江苏省'])
    expect([...q<HTMLSelectElement>(el, '.city').options].map((o) => o.value)).toEqual([''])
    expect([...q<HTMLSelectElement>(el, '.district').options].map((o) => o.value)).toEqual([''])
    expect(q<HTMLTextAreaElement>(el, 'textarea[name="detail"]').tagName).toBe('TEXTAREA')
    expect(q<HTMLElement>(el, '[part="submit-text"]').textContent).toBe('保存地址')
    expect(q<HTMLElement>(el, '.list').hidden).toBe(true)
  })

  it('value 受控预填：字段与三级联动选中项同步', () => {
    const el = mount({ regions: REGIONS, value: VALUE })
    expect(q<HTMLInputElement>(el, 'input[name="name"]').value).toBe('张三')
    expect(q<HTMLInputElement>(el, 'input[name="phone"]').value).toBe('13800000000')
    expect(q<HTMLSelectElement>(el, '.province').value).toBe('浙江省')
    expect(q<HTMLSelectElement>(el, '.city').value).toBe('杭州市')
    expect(q<HTMLSelectElement>(el, '.district').value).toBe('西湖区')
    expect(q<HTMLTextAreaElement>(el, 'textarea[name="detail"]').value).toBe('文三路 100 号')
  })

  it('省 → 市 → 区三级联动：上级变更重置下级并派发 oas-change', () => {
    const el = mount({ regions: REGIONS })
    const events: Array<{ field: string }> = []
    el.addEventListener('oas-change', (e) => events.push((e as CustomEvent).detail))
    const province = q<HTMLSelectElement>(el, '.province')
    province.value = '江苏省'
    province.dispatchEvent(new Event('change'))
    const city = q<HTMLSelectElement>(el, '.city')
    expect([...city.options].map((o) => o.value)).toEqual(['', '南京市'])
    expect(q<HTMLSelectElement>(el, '.district').options.length).toBe(1)

    city.value = '南京市'
    city.dispatchEvent(new Event('change'))
    const district = q<HTMLSelectElement>(el, '.district')
    expect([...district.options].map((o) => o.value)).toEqual(['', '玄武区'])
    expect(events.map((e) => e.field)).toEqual(['region', 'region'])
  })

  it('地区深度按整棵树的最大层级判定（首个省份无下级不影响其他省份联动）', () => {
    const regions = JSON.stringify([
      { name: '北京市' },
      {
        name: '浙江省',
        children: [{ name: '杭州市', children: [{ name: '西湖区' }] }],
      },
    ])
    const el = mount({ regions })
    const province = q<HTMLSelectElement>(el, '.province')
    province.value = '浙江省'
    province.dispatchEvent(new Event('change'))
    const city = q<HTMLSelectElement>(el, '.city')
    expect(city.disabled).toBe(false)
    expect([...city.options].map((o) => o.value)).toEqual(['', '杭州市'])
    city.value = '杭州市'
    city.dispatchEvent(new Event('change'))
    expect(q<HTMLSelectElement>(el, '.district').disabled).toBe(false)
    expect([...q<HTMLSelectElement>(el, '.district').options].map((o) => o.value)).toEqual(['', '西湖区'])
  })

  it('提交通过校验派发 oas-submit，值包含当前草稿', () => {
    const el = mount({ regions: REGIONS })
    ;(q<HTMLInputElement>(el, 'input[name="name"]') as HTMLInputElement).value = '李四'
    q<HTMLInputElement>(el, 'input[name="phone"]').value = '13900000000'
    const province = q<HTMLSelectElement>(el, '.province')
    province.value = '浙江省'
    province.dispatchEvent(new Event('change'))
    const city = q<HTMLSelectElement>(el, '.city')
    city.value = '杭州市'
    city.dispatchEvent(new Event('change'))
    const district = q<HTMLSelectElement>(el, '.district')
    district.value = '滨江区'
    district.dispatchEvent(new Event('change'))
    q<HTMLTextAreaElement>(el, 'textarea[name="detail"]').value = '江南大道 1 号'

    let detail: { value: Record<string, unknown> } | null = null
    el.addEventListener('oas-submit', (e) => (detail = (e as CustomEvent).detail))
    q<HTMLFormElement>(el, 'form').dispatchEvent(new Event('submit'))
    expect(detail!.value).toMatchObject({
      name: '李四',
      phone: '13900000000',
      province: '浙江省',
      city: '杭州市',
      district: '滨江区',
      detail: '江南大道 1 号',
    })
  })

  it('校验失败派发 oas-invalid，标记字段并同步 aria-invalid', () => {
    const el = mount({ regions: REGIONS })
    let fields: string[] = []
    el.addEventListener('oas-invalid', (e) => (fields = (e as CustomEvent).detail.fields))
    q<HTMLFormElement>(el, 'form').dispatchEvent(new Event('submit'))
    expect(fields).toContain('name')
    expect(fields).toContain('phone')
    expect(q<HTMLElement>(el, '.contact-group .field').getAttribute('data-invalid')).toBe('')
    expect(q<HTMLInputElement>(el, 'input[name="name"]').getAttribute('aria-invalid')).toBe('true')
    expect(q<HTMLElement>(el, '.contact-group .error').hidden).toBe(false)
  })

  it('电话格式非法派发 oas-invalid（invalidPhone 文案）', () => {
    const el = mount({})
    q<HTMLInputElement>(el, 'input[name="name"]').value = '王五'
    const phone = q<HTMLInputElement>(el, 'input[name="phone"]')
    phone.value = 'abc'
    let fields: string[] = []
    el.addEventListener('oas-invalid', (e) => (fields = (e as CustomEvent).detail.fields))
    q<HTMLFormElement>(el, 'form').dispatchEvent(new Event('submit'))
    expect(fields).toEqual(['phone'])
    expect(q<HTMLElement>(el, '.contact-group .field:nth-of-type(2) .error').textContent).toBe('手机号码格式不正确')
  })

  it('list 模式渲染地址卡，默认地址预选中，点击其他项派发 oas-select', () => {
    const items = JSON.stringify([
      { id: 'a', name: '张三', phone: '13800000000', detail: '文三路 100 号', isDefault: true },
      { id: 'b', name: '李四', phone: '13900000000', detail: '江南大道 1 号' },
    ])
    const el = mount({ mode: 'list', items })
    const cards = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.card')]
    expect(cards.length).toBe(2)
    expect(cards[0]!.hasAttribute('data-selected')).toBe(true)
    expect(cards[0]!.querySelector<HTMLInputElement>('input')!.checked).toBe(true)
    expect(cards[0]!.querySelector('.badge')!.textContent).toBe('默认')

    let detail: { id: string } | null = null
    el.addEventListener('oas-select', (e) => (detail = (e as CustomEvent).detail))
    cards[1]!.querySelector<HTMLInputElement>('input')!.click()
    expect(detail!.id).toBe('b')
    expect(el.getAttribute('selected-id')).toBe('b')
    expect(cards[1]!.isConnected, '选中变化不重建列表（焦点不丢）').toBe(true)
    expect(cards[1]!.hasAttribute('data-selected')).toBe(true)
  })

  it('list 空态显示 empty 文案，新增按钮派发 oas-add', () => {
    const el = mount({ mode: 'list', items: '[]' })
    expect(q<HTMLElement>(el, '.empty').hidden).toBe(false)
    expect(q<HTMLElement>(el, '.empty').textContent).toBe('暂无收货地址')
    let fired = false
    el.addEventListener('oas-add', () => (fired = true))
    q<HTMLButtonElement>(el, '.add').click()
    expect(fired).toBe(true)
  })

  it('contact 轻模式只显示姓名与电话，输入派发 oas-change', () => {
    const el = mount({ mode: 'contact' })
    expect(q<HTMLElement>(el, '.region-group').hidden).toBe(true)
    expect(q<HTMLElement>(el, '.default-field').hidden).toBe(true)
    expect(q<HTMLElement>(el, '.actions').hidden).toBe(true)
    let detail: { field: string } | null = null
    el.addEventListener('oas-change', (e) => (detail = (e as CustomEvent).detail))
    const name = q<HTMLInputElement>(el, 'input[name="name"]')
    name.value = '赵六'
    name.dispatchEvent(new Event('input'))
    expect(detail!.field).toBe('name')
  })

  it('disabled 时保存按钮禁用且不派发提交事件', () => {
    const el = mount({ disabled: '' })
    const btn = q<HTMLButtonElement>(el, 'button[type="submit"]')
    expect(btn.disabled).toBe(true)
    let fired = false
    el.addEventListener('oas-submit', () => (fired = true))
    btn.click()
    expect(fired).toBe(false)
  })

  it('readonly 用原生 readOnly（可聚焦复制），提交与新增仍禁用', () => {
    const el = mount({ readonly: '', value: VALUE })
    const name = q<HTMLInputElement>(el, 'input[name="name"]')
    expect(name.readOnly).toBe(true)
    expect(name.disabled, 'readonly 不得等于 disabled（否则无法聚焦复制）').toBe(false)
    expect(q<HTMLTextAreaElement>(el, 'textarea[name="detail"]').readOnly).toBe(true)
    expect(q<HTMLButtonElement>(el, 'button[type="submit"]').disabled).toBe(true)
    expect(name.hasAttribute('aria-disabled')).toBe(false)
    // 只读仍拦截提交
    let fired = false
    el.addEventListener('oas-submit', () => (fired = true))
    q<HTMLFormElement>(el, 'form').dispatchEvent(new Event('submit'))
    expect(fired).toBe(false)
  })

  it('非法 regions JSON 不抛异常，按空数据渲染', () => {
    const el = mount({ regions: '{bad' })
    expect(q<HTMLSelectElement>(el, '.province').options.length).toBe(1)
  })

  it('地区必填校验：错误可见 + aria-invalid 落在三级下拉上（不再静默）', () => {
    const el = mount({ regions: REGIONS })
    q<HTMLInputElement>(el, 'input[name="name"]').value = '张三'
    q<HTMLInputElement>(el, 'input[name="phone"]').value = '13800000000'
    let fields: string[] = []
    el.addEventListener('oas-invalid', (e) => (fields = (e as CustomEvent).detail.fields))
    q<HTMLFormElement>(el, 'form').dispatchEvent(new Event('submit'))
    expect(fields).toContain('region')
    const field = el.shadowRoot!.querySelector<HTMLElement>('.region-group > .field')!
    expect(field.hasAttribute('data-invalid')).toBe(true)
    const error = field.querySelector<HTMLElement>('.error')!
    expect(error.hidden).toBe(false)
    expect(error.textContent).toBe('该项为必填项')
    const province = q<HTMLSelectElement>(el, '.province')
    expect(province.getAttribute('aria-invalid')).toBe('true')
    expect(province.getAttribute('aria-describedby')).toBe(error.id)

    // 选全三级后错误清除
    province.value = '浙江省'
    province.dispatchEvent(new Event('change'))
    expect(field.hasAttribute('data-invalid')).toBe(false)
    expect(province.hasAttribute('aria-invalid')).toBe(false)
  })

  it('电话格式收紧：纯符号串 / 加号不在首位 / 数字不足 6 位均判非法', () => {
    const el = mount({})
    const phone = q<HTMLInputElement>(el, 'input[name="phone"]')
    const name = q<HTMLInputElement>(el, 'input[name="name"]')
    name.value = '张三'
    let fields: string[] = []
    el.addEventListener('oas-invalid', (e) => (fields = (e as CustomEvent).detail.fields))
    for (const bad of ['------', '+', '12-34', '++13800000000', '138+00000000']) {
      fields = []
      phone.value = bad
      q<HTMLFormElement>(el, 'form').dispatchEvent(new Event('submit'))
      expect(fields, `${bad} 不应通过电话格式校验`).toContain('phone')
    }
    for (const ok of ['13800000000', '+86 138 0000 0000', '021-12345678']) {
      fields = []
      phone.value = ok
      q<HTMLFormElement>(el, 'form').dispatchEvent(new Event('submit'))
      expect(fields, `${ok} 应通过电话格式校验`).toEqual([])
    }
  })

  it('非法 mode 告警一次并按 edit 渲染（不随 update 刷屏）', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const el = mount({ mode: 'weird' })
      el.setAttribute('value', JSON.stringify({ name: '张三', phone: '13800000000' }))
      el.setAttribute('items', '[]')
      expect(el.getAttribute('data-mode')).toBe('edit')
      const hits = spy.mock.calls.filter((call) => String(call[0]).includes('mode="weird"'))
      expect(hits.length).toBe(1)
    } finally {
      spy.mockRestore()
    }
  })

  it('property 通道：value / items / regions 收数组对象与 JSON 字符串，均反射 attribute', () => {
    const el = mount()
    el.regions = [{ name: '探针省', children: [{ name: '探针市', children: [{ name: '探针区' }] }] }]
    el.value = { name: '张三', phone: '13800000000', province: '探针省' }
    expect(JSON.parse(el.getAttribute('regions')!)).toEqual([
      { name: '探针省', children: [{ name: '探针市', children: [{ name: '探针区' }] }] },
    ])
    expect(JSON.parse(el.getAttribute('value')!)).toMatchObject({ name: '张三', phone: '13800000000' })
    expect(el.regions).toEqual([{ name: '探针省', children: [{ name: '探针市', children: [{ name: '探针区' }] }] }])
    expect(el.value).toMatchObject({ name: '张三', phone: '13800000000' })
    expect(q<HTMLInputElement>(el, 'input[name="name"]').value).toBe('张三')
    expect([...q<HTMLSelectElement>(el, '.province').options].map((o) => o.value)).toEqual(['', '探针省'])

    el.items = JSON.stringify([{ id: 'x1', name: '李四', phone: '13900000000' }])
    expect(el.items).toMatchObject([{ id: 'x1', name: '李四' }])
    expect(el.getAttribute('items')).toBe('[{"id":"x1","name":"李四","phone":"13900000000"}]')
  })

  it('选中项被宿主删除后 selected-id 回落 default / 首项并派发 oas-select', () => {
    const el = mount({
      mode: 'list',
      items: JSON.stringify([
        { id: 'a1', name: '张三', phone: '13800000000', isDefault: true },
        { id: 'a2', name: '李四', phone: '13900000000' },
      ]),
      'selected-id': 'a2',
    })
    expect(el.shadowRoot!.querySelector('.card[data-id="a2"]')!.hasAttribute('data-selected')).toBe(true)
    let detail: { id: string; item: { name: string } | null } | null = null
    el.addEventListener('oas-select', (e) => (detail = (e as CustomEvent).detail))
    // 宿主删掉 a2：只剩 a1（default）
    el.setAttribute('items', JSON.stringify([{ id: 'a1', name: '张三', phone: '13800000000', isDefault: true }]))
    expect(el.getAttribute('selected-id')).toBe('a1')
    expect(detail).toMatchObject({ id: 'a1', item: { name: '张三' } })
    expect(el.shadowRoot!.querySelector('.card[data-id="a1"]')!.getAttribute('data-selected')).toBe('')
  })

  it('contact 模式 Enter 隐式提交被拦截（无提交按钮契约）', () => {
    const el = mount({ mode: 'contact', value: JSON.stringify({ name: '王五', phone: '13700000000' }) })
    let submitted = false
    let invalidated = false
    el.addEventListener('oas-submit', () => (submitted = true))
    el.addEventListener('oas-invalid', () => (invalidated = true))
    q<HTMLFormElement>(el, 'form').dispatchEvent(new Event('submit'))
    expect(submitted).toBe(false)
    expect(invalidated).toBe(false)
  })

  it('分区显隐与 inert 同步：隐藏分区不可聚焦，切回后恢复', () => {
    const el = mount({ mode: 'list', items: '[]' })
    const form = q<HTMLFormElement>(el, 'form')
    expect(form.hidden).toBe(true)
    expect(form.hasAttribute('inert'), '隐藏表单必须 inert（防键盘/读屏可达）').toBe(true)

    el.setAttribute('mode', 'edit')
    expect(form.hidden).toBe(false)
    expect(form.hasAttribute('inert'), '可见表单不得残留 inert').toBe(false)
    expect(q<HTMLElement>(el, '.region-group').hasAttribute('inert')).toBe(false)

    // contact：地区/详细地址/保存按钮整组隐藏并 inert，联系人分区可见
    el.setAttribute('mode', 'contact')
    expect(q<HTMLElement>(el, '.region-group').hasAttribute('inert')).toBe(true)
    expect(q<HTMLElement>(el, '.contact-group').hasAttribute('inert')).toBe(false)
  })

  it('列表行编辑钮：每张卡一个，点击派发 oas-edit({ id, item }) 且不改变选中', () => {
    const el = mount({ mode: 'list', items: ITEMS_JSON })
    const details: Array<{ id?: string; item?: { id?: string } }> = []
    let selects = 0
    el.addEventListener('oas-edit', (e) => details.push((e as CustomEvent).detail))
    el.addEventListener('oas-select', () => selects++)
    const editBtns = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="card-edit"]')]
    expect(editBtns).toHaveLength(2)
    editBtns[1]!.click()
    expect(details).toHaveLength(1)
    expect(details[0]!.id).toBe('a2')
    expect(details[0]!.item?.id).toBe('a2')
    expect(selects).toBe(0)
    // 禁用态拦截
    el.setAttribute('disabled', '')
    expect(el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="card-edit"]')[0]!.disabled).toBe(true)
  })

  it('show-delete：删除钮只在属性在场时渲染，点击派发 oas-delete({ id, item })', () => {
    expect(mount({ mode: 'list', items: ITEMS_JSON }).shadowRoot!.querySelectorAll('[part="card-delete"]').length).toBe(
      0,
    )
    const el = mount({ mode: 'list', items: ITEMS_JSON, 'show-delete': '' })
    const delBtns = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="card-delete"]')]
    expect(delBtns).toHaveLength(2)
    const details: Array<{ id?: string; item?: { id?: string } }> = []
    el.addEventListener('oas-delete', (e) => details.push((e as CustomEvent).detail))
    delBtns[0]!.click()
    expect(details).toHaveLength(1)
    expect(details[0]!.id).toBe('a1')
    el.setAttribute('disabled', '')
    expect(el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="card-delete"]')[0]!.disabled).toBe(true)
  })

  it('deleting 态：删除钮禁用 + aria-busy + spinner；saving 态：保存钮禁用 + aria-busy + spinner', () => {
    const list = mount({ mode: 'list', items: ITEMS_JSON, 'show-delete': '', deleting: '' })
    const del = list.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="card-delete"]')[0]!
    expect(del.disabled).toBe(true)
    expect(del.getAttribute('aria-busy')).toBe('true')
    // deleting 态删除钮的 spinner 真实可见（hidden=false）
    expect(del.querySelector<HTMLElement>('[part="card-delete-spinner"]')?.hidden).toBe(false)
    const edit = list.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="card-edit"]')[0]!
    expect(edit.disabled).toBe(false)
    list.removeAttribute('deleting')
    expect(list.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="card-delete"]')[0]!.disabled).toBe(false)

    const form = mount({ regions: REGIONS, saving: '' })
    const submitBtn = q<HTMLButtonElement>(form, 'button[type="submit"]')
    expect(submitBtn.disabled).toBe(true)
    expect(submitBtn.getAttribute('aria-busy')).toBe('true')
    // saving 态保存钮的 spinner 真实可见（hidden=false）
    expect(submitBtn.querySelector<HTMLElement>('[part="save-spinner"]')?.hidden).toBe(false)
    form.removeAttribute('saving')
    expect(q<HTMLButtonElement>(form, 'button[type="submit"]').disabled).toBe(false)
  })

  it('运行时切 deleting：列表不重建（DOM 引用不变，保焦点/滚动），忙态增量同步上/下', () => {
    const list = mount({ mode: 'list', items: ITEMS_JSON, 'show-delete': '' })
    const before = [...list.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="card-delete"]')]
    expect(before[0]!.querySelector<HTMLElement>('[part="card-delete-spinner"]')?.hidden).toBe(true)
    // 开：卡片节点身份不变（重建签名不含 busy），spinner 转可见 + aria-busy + 禁用
    list.setAttribute('deleting', '')
    const after = [...list.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="card-delete"]')]
    expect(after[0]).toBe(before[0])
    expect(after[1]).toBe(before[1])
    expect(after[0]!.disabled).toBe(true)
    expect(after[0]!.getAttribute('aria-busy')).toBe('true')
    expect(after[0]!.querySelector<HTMLElement>('[part="card-delete-spinner"]')?.hidden).toBe(false)
    // 关：忙态撤下，节点身份依旧不变
    list.removeAttribute('deleting')
    const final = [...list.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="card-delete"]')]
    expect(final[0]).toBe(before[0])
    expect(final[0]!.disabled).toBe(false)
    expect(final[0]!.hasAttribute('aria-busy')).toBe(false)
    expect(final[0]!.querySelector<HTMLElement>('[part="card-delete-spinner"]')?.hidden).toBe(true)
  })

  it('validator property：返回错误串并入 oas-invalid（字段标记 + fields 数组含自定义键）', () => {
    const el = mount({ regions: REGIONS })
    el.validator = (key, value) => {
      if (key === 'phone' && value.endsWith('00000000')) return '该手机号已拉黑'
      if (key === 'detail' && value.includes('文三路')) return '详细地址含敏感词'
      return null
    }
    el.setAttribute(
      'value',
      JSON.stringify({
        name: '张三',
        phone: '13800000000',
        province: '浙江省',
        city: '杭州市',
        district: '西湖区',
        detail: '文三路 100 号',
      }),
    )
    const invalids: Array<{ fields?: string[] }> = []
    el.addEventListener('oas-invalid', (e) => invalids.push((e as CustomEvent).detail))
    q<HTMLFormElement>(el, 'form').dispatchEvent(new Event('submit'))
    expect(invalids).toHaveLength(1)
    expect(invalids[0]!.fields).toEqual(['phone', 'detail'])
    // 自定义错误串渲染在对应字段下方
    expect(q<HTMLElement>(el, 'input[name="phone"]').closest('.field')!.querySelector('.error')!.textContent).toBe(
      '该手机号已拉黑',
    )
    // 合法值重新提交通过（换一个不含敏感词的详细地址 + 未拉黑手机号）
    el.setAttribute(
      'value',
      JSON.stringify({
        name: '张三',
        phone: '13911112222',
        province: '浙江省',
        city: '杭州市',
        district: '西湖区',
        detail: '中山路 2 号',
      }),
    )
    let submitted = 0
    el.addEventListener('oas-submit', () => submitted++)
    q<HTMLFormElement>(el, 'form').dispatchEvent(new Event('submit'))
    expect(submitted).toBe(1)
  })

  it('validator 抛错：devWarn 一次并按无错误处理（不阻断提交）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const el = mount({ regions: REGIONS })
      el.validator = () => {
        throw new Error('boom')
      }
      el.setAttribute(
        'value',
        JSON.stringify({
          name: '张三',
          phone: '13800000000',
          province: '浙江省',
          city: '杭州市',
          district: '西湖区',
          detail: '文三路 1 号',
        }),
      )
      let invalids = 0
      let submitted = 0
      el.addEventListener('oas-invalid', () => invalids++)
      el.addEventListener('oas-submit', () => submitted++)
      q<HTMLFormElement>(el, 'form').dispatchEvent(new Event('submit'))
      expect(invalids).toBe(0)
      expect(submitted).toBe(1)
      expect(warn.mock.calls.some((c) => String(c[0]).includes('boom'))).toBe(true)
    } finally {
      warn.mockRestore()
    }
  })

  it('value-format="code"：oas-submit / oas-change 输出区划编码；缺省 name 通道不变', () => {
    const REGIONS_WITH_CODE = JSON.stringify([
      {
        name: '浙江省',
        code: '330000',
        children: [{ name: '杭州市', code: '330100', children: [{ name: '西湖区', code: '330106' }] }],
      },
    ])
    // 缺省：输出名称（现状不变）
    const byName = mount({ regions: REGIONS_WITH_CODE })
    byName.setAttribute(
      'value',
      JSON.stringify({
        name: '张三',
        phone: '13800000000',
        province: '浙江省',
        city: '杭州市',
        district: '西湖区',
        detail: '文三路 1 号',
      }),
    )
    let nameDetail: { value?: { province?: string } } | null = null
    byName.addEventListener('oas-submit', (e) => (nameDetail = (e as CustomEvent).detail))
    q<HTMLFormElement>(byName, 'form').dispatchEvent(new Event('submit'))
    expect(nameDetail!.value!.province).toBe('浙江省')

    // code 档：输出编码；回填按编码匹配到下拉（下拉显示名称）
    const byCode = mount({ regions: REGIONS_WITH_CODE, 'value-format': 'code' })
    byCode.setAttribute(
      'value',
      JSON.stringify({
        name: '张三',
        phone: '13800000000',
        province: '330000',
        city: '330100',
        district: '330106',
        detail: '文三路 1 号',
      }),
    )
    expect(q<HTMLSelectElement>(byCode, '.province').value).toBe('浙江省')
    expect(q<HTMLSelectElement>(byCode, '.district').value).toBe('西湖区')
    let codeDetail: { value?: { province?: string; city?: string; district?: string } } | null = null
    byCode.addEventListener('oas-submit', (e) => (codeDetail = (e as CustomEvent).detail))
    q<HTMLFormElement>(byCode, 'form').dispatchEvent(new Event('submit'))
    expect(codeDetail!.value!.province).toBe('330000')
    expect(codeDetail!.value!.city).toBe('330100')
    expect(codeDetail!.value!.district).toBe('330106')
  })

  // ── N 级区划扩展（任意深度 ≤10，regionPath 双 key 契约）──

  const REGIONS_4 = JSON.stringify([
    {
      name: '浙江省',
      children: [
        {
          name: '杭州市',
          children: [{ name: '西湖区', children: [{ name: '文三路街道' }, { name: '翠苑街道' }] }],
        },
      ],
    },
  ])

  /** 挂 change 监听并逐级选择，返回最后一次 region change 的 detail.value（draft 输出通道） */
  function selectPath(
    el: OASAddress,
    values: string[],
  ): { regionPath?: string[]; province?: string; city?: string; district?: string } {
    let last: { regionPath?: string[]; province?: string; city?: string; district?: string } = {}
    el.addEventListener('oas-change', (e) => {
      const detail = (e as CustomEvent).detail as { field: string; value: typeof last }
      if (detail.field === 'region') last = detail.value
    })
    const selects = [...el.shadowRoot!.querySelectorAll<HTMLSelectElement>('.selects .select')]
    values.forEach((value, index) => {
      selects[index]!.value = value
      selects[index]!.dispatchEvent(new Event('change'))
    })
    return last
  }

  it('级联 select 外观契约：每个 select 都有同源 chevron 覆盖层（与 oas-select 箭头一致）', () => {
    const el = mount({ regions: REGIONS_4 })
    const wraps = [...el.shadowRoot!.querySelectorAll('.selects .select-wrap')]
    expect(wraps.length, '每个级联下拉一个包装（网格项）').toBe(4)
    for (const wrap of wraps) {
      const sel = wrap.querySelector('select.select')
      const chevron = wrap.querySelector('svg.select-chevron')
      expect(sel, '包装内有原生 select').toBeInstanceOf(HTMLSelectElement)
      expect(chevron, 'select 旁有 chevron 覆盖层').toBeInstanceOf(SVGElement)
      expect(chevron!.getAttribute('aria-hidden'), 'chevron 装饰性（可访问名由 select aria-label 承担）').toBe('true')
      expect(chevron!.getAttribute('viewBox'), '与 icons 包 chevron-down 同几何').toBe('0 0 16 16')
      expect(chevron!.innerHTML, 'path 与 icons 包同源').toContain('stroke="currentColor"')
    }
    // 深度重建路径（DOM 差量重建）同样带 chevron——改 regions 深度触发重建
    el.setAttribute('regions', JSON.stringify([{ name: '浙江省', children: [{ name: '杭州市' }] }]))
    const rebuilt = [...el.shadowRoot!.querySelectorAll('.selects .select-wrap')]
    expect(rebuilt.length, '重建后 2 级').toBe(2)
    expect(
      rebuilt.every((w) => w.querySelector('svg.select-chevron') !== null),
      '重建路径每个 select 仍带 chevron',
    ).toBe(true)
  })

  it('4 级区划：渲染 4 个级联 select，逐级选择后 regionPath 四级完整、旧三 key=前三级', () => {
    const el = mount({ regions: REGIONS_4 })
    expect(el.shadowRoot!.querySelectorAll('.selects .select').length, '数据深度 4 → 4 个下拉').toBe(4)
    const last = selectPath(el, ['浙江省', '杭州市', '西湖区', '文三路街道'])
    expect(last.regionPath, 'regionPath 完整四级').toEqual(['浙江省', '杭州市', '西湖区', '文三路街道'])
    expect(last.province, '旧 key = 第 1 级').toBe('浙江省')
    expect(last.city).toBe('杭州市')
    expect(last.district, '旧 key = 第 3 级').toBe('西湖区')
    const fourth = el.shadowRoot!.querySelectorAll<HTMLSelectElement>('.selects .select')[3]!
    expect(fourth.getAttribute('aria-label'), '第 4 级可访问名称走 i18n 插值').toContain('第 4 级')
  })

  it('4 级区划：改中间级清空下游（regionPath 截断 + 下游 select 重置）', () => {
    const el = mount({ regions: REGIONS_4 })
    const selects = [...el.shadowRoot!.querySelectorAll<HTMLSelectElement>('.selects .select')]
    const pick = (index: number, value: string) => {
      selects[index]!.value = value
      selects[index]!.dispatchEvent(new Event('change'))
    }
    pick(0, '浙江省')
    pick(1, '杭州市')
    pick(2, '西湖区')
    pick(3, '文三路街道')
    pick(1, '') // 清空第 2 级
    expect(selects[2]!.options.length, '第 3 级只剩占位').toBe(1)
    expect(selects[3]!.options.length, '第 4 级只剩占位').toBe(1)
    // 路径字段随 draft 截断：重新选到第 2 级后 regionPath 只含前两级
    const last = selectPath(el, ['浙江省', '杭州市'])
    expect(last.regionPath).toEqual(['浙江省', '杭州市'])
  })

  it('regionPath 兼容旧 value（仅三 key）：value 读端按前缀还原路径', () => {
    const el = mount({ regions: REGIONS_4, value: VALUE })
    expect(el.value.regionPath, '旧 value 仅三 key → 路径按前缀还原').toEqual(['浙江省', '杭州市', '西湖区'])
    expect(q<HTMLSelectElement>(el, '.province').value).toBe('浙江省')
  })

  it('value-format="code"：regionPath 逐级输出编码', () => {
    const regions = JSON.stringify([
      {
        code: '330000',
        name: '浙江省',
        children: [
          {
            code: '330100',
            name: '杭州市',
            children: [{ code: '330106', name: '西湖区', children: [{ code: '330106001', name: '文三路街道' }] }],
          },
        ],
      },
    ])
    const el = mount({ regions, 'value-format': 'code' })
    const last = selectPath(el, ['浙江省', '杭州市', '西湖区', '文三路街道'])
    expect(last.regionPath, 'regionPath 输出编码').toEqual(['330000', '330100', '330106', '330106001'])
    expect(last.province).toBe('330000')
    expect(last.city).toBe('330100')
    expect(last.district).toBe('330106')
  })

  it('深度超 10 级：截断到 10 级渲染 + devWarn 一次', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    let node: { name: string; children?: unknown[] } = { name: 'L12' }
    for (let i = 11; i >= 1; i--) node = { name: `L${i}`, children: [node] }
    const el = mount({ regions: JSON.stringify([node]) })
    expect(el.shadowRoot!.querySelectorAll('.selects .select').length, '截断到上限 10 级').toBe(10)
    expect(
      warn.mock.calls.some((c) => String(c[0]).includes('超过上限')),
      '截断告警一次',
    ).toBe(true)
    warn.mockRestore()
  })

  it('regions property 写入循环引用：不抛异常，devWarn 忽略本次写入（环守卫防线）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const el = mount({})
    const root: Record<string, unknown> = { name: '环根' }
    const child: Record<string, unknown> = { name: '环子', children: [root] }
    root.children = [child]
    expect(() => {
      el.regions = [root as never]
    }).not.toThrow()
    expect(String(warn.mock.calls.map((c) => c[0]).join(' '))).toContain('循环引用')
    warn.mockRestore()
  })
})

describe('OASAddress SSR 快照契约', () => {
  it('两实例 shadow 内 id/for 各自自洽、radio name 用固定 shadow 前缀且 innerHTML 逐字节一致', () => {
    const attrs = {
      mode: 'edit',
      value: JSON.stringify({
        name: '张三',
        phone: '13800000000',
        regionPath: ['示例省', '示例市', '示例区'],
        detail: '示例路 1 号',
        isDefault: true,
      }),
      regions: JSON.stringify([{ name: '示例省', children: [{ name: '示例市', children: [{ name: '示例区' }] }] }]),
    }
    const a = mount(attrs)
    const b = mount(attrs)
    expect(a.shadowRoot!.innerHTML).toBe(b.shadowRoot!.innerHTML)
    const label = q<HTMLLabelElement>(a, 'label[for]')
    const target = a.shadowRoot!.querySelector<HTMLInputElement>(`#${CSS.escape(label.htmlFor)}`)
    expect(target?.getAttribute('name')).toBe('name')
    expect(q<HTMLInputElement>(a, 'input[name="name"]').getAttribute('value')).toBe('张三')
    expect(q<HTMLInputElement>(a, 'input[name="phone"]').getAttribute('value')).toBe('13800000000')
    expect(a.shadowRoot!.querySelector('textarea[name="detail"]')?.textContent).toBe('示例路 1 号')
    expect(a.shadowRoot!.querySelector<HTMLOptionElement>('option[value="示例区"]')?.hasAttribute('selected')).toBe(
      true,
    )
  })

  it('双实例 list 模式 radio name 自洽：label 关联可解析、同实例单选互斥、双实例选择互不干扰', () => {
    const listAttrs = {
      mode: 'list',
      items: ITEMS_JSON,
      'selected-id': 'a1',
    }
    const a = mount({ ...listAttrs })
    const b = mount({ ...listAttrs, 'selected-id': 'a2' })
    const radiosOf = (el: OASAddress) => [...el.shadowRoot!.querySelectorAll<HTMLInputElement>('input[type="radio"]')]
    const cardsOf = (el: OASAddress) => [...el.shadowRoot!.querySelectorAll<HTMLElement>('.card')]
    const ra = radiosOf(a)
    const rb = radiosOf(b)
    expect(ra.length).toBe(2)
    expect(rb.length).toBe(2)

    // 每个实例内 radio name 一致非空（固定 shadow 前缀 'oas-address'），且 label 解析均落在本实例内
    const namesA = new Set(ra.map((r) => r.name))
    const namesB = new Set(rb.map((r) => r.name))
    expect(namesA).toEqual(new Set(['oas-address']))
    expect(namesB).toEqual(namesA)
    for (const host of [a, b]) {
      for (const lbl of host.shadowRoot!.querySelectorAll<HTMLLabelElement>('label')) {
        if (lbl.htmlFor) {
          const target = host.shadowRoot!.getElementById(lbl.htmlFor)
          expect(target !== null && host.shadowRoot!.contains(target)).toBe(true)
        }
        if (lbl.querySelector('input[type="radio"]')) {
          expect(lbl.control === lbl.querySelector('input[type="radio"]')).toBe(true)
        }
      }
    }
    // 每个 radio 的外包 label.control 精确指向该 radio 自身（不串到另一实例）
    expect(ra.map((r) => (r.closest('label') as HTMLLabelElement).control)).toEqual(ra)
    expect(rb.map((r) => (r.closest('label') as HTMLLabelElement).control)).toEqual(rb)

    // 初始选中互异：A 选第 1 项、B 选第 2 项
    expect(ra.map((r) => r.checked)).toEqual([true, false])
    expect(rb.map((r) => r.checked)).toEqual([false, true])

    let selectA = 0
    let selectB = 0
    a.addEventListener('oas-select', () => {
      selectA += 1
    })
    b.addEventListener('oas-select', () => {
      selectB += 1
    })

    // A 点第 2 项：A 内互斥切换、宿主 selected-id 与卡片态同步；B 完全不变
    ra[1]!.click()
    expect(a.getAttribute('selected-id')).toBe(ra[1]!.value)
    expect(ra.map((r) => r.checked)).toEqual([false, true])
    expect(cardsOf(a).map((c) => c.hasAttribute('data-selected'))).toEqual([false, true])
    expect(rb.map((r) => r.checked)).toEqual([false, true])
    expect(cardsOf(b).map((c) => c.hasAttribute('data-selected'))).toEqual([false, true])
    expect(b.getAttribute('selected-id')).toBe(rb[1]!.value)
    expect(selectA).toBe(1)
    expect(selectB).toBe(0)

    // B 点第 1 项：B 内互斥切换；A 保持刚才的选择不被改回
    rb[0]!.click()
    expect(rb.map((r) => r.checked)).toEqual([true, false])
    expect(ra.map((r) => r.checked)).toEqual([false, true])
    expect(a.getAttribute('selected-id')).toBe(ra[1]!.value)
    expect(b.getAttribute('selected-id')).toBe(rb[0]!.value)
    expect(selectA).toBe(1)
    expect(selectB).toBe(1)
  })
})
