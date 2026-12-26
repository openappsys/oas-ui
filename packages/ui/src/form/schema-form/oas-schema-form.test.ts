import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OASSchemaForm } from './index.js'

/** select 默认 portal：面板查询双位置（组件 shadow 落空查 body 级 portal 宿主） */
function panelRootOf(comp: Element): ParentNode {
  if (comp.shadowRoot!.querySelector('.dropdown, .listbox')) return comp.shadowRoot!
  const host = document.querySelector('.oas-portal-select')
  return host?.shadowRoot ?? comp.shadowRoot!
}

function mount(
  schema: unknown,
  options: {
    uiSchema?: unknown
    initialValues?: Record<string, unknown>
    attrs?: Record<string, string>
  } = {},
): OASSchemaForm {
  const el = new OASSchemaForm()
  if (typeof schema === 'string') el.setAttribute('schema', schema)
  else el.schema = schema
  if (options.uiSchema !== undefined) el.uiSchema = options.uiSchema
  if (options.initialValues !== undefined) el.initialValues = options.initialValues
  for (const [key, value] of Object.entries(options.attrs ?? {})) el.setAttribute(key, value)
  document.body.appendChild(el)
  return el
}

function formItems(el: OASSchemaForm): HTMLElement[] {
  return Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('oas-form-item'))
}

function widgetOf(el: OASSchemaForm, name: string): HTMLElement | null {
  return el.shadowRoot!.querySelector<HTMLElement>(`[name="${name}"]`)
}

function arrayList(el: OASSchemaForm, key = 'array:users'): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>(`[data-schema-array-key="${key}"]`)!
}

function clickArrayAdd(el: OASSchemaForm, key = 'array:users'): void {
  const list = arrayList(el, key)
  list.shadowRoot!.querySelector<HTMLButtonElement>('[part="add"]')!.click()
}

function clickArrayRemove(el: OASSchemaForm, index: number, key = 'array:users'): void {
  const list = arrayList(el, key)
  const buttons = list.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="remove"]')
  buttons[index]!.click()
}

const basicSchema = {
  type: 'object',
  required: ['name'],
  properties: {
    name: { type: 'string', title: '姓名', minLength: 2 },
    age: { type: 'integer', title: '年龄' },
    vip: { type: 'boolean', title: '会员' },
    city: { type: 'string', title: '城市', enum: ['bj', 'sh'] },
    mail: { type: 'string', title: '邮箱', format: 'email' },
  },
}

describe('oas-schema-form 渲染（schema → 控件树）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('按默认 widget 映射渲染 form-item + 控件，label 取 title', () => {
    const el = mount(basicSchema)
    const items = formItems(el)
    expect(items).toHaveLength(5)
    expect(items[0]!.getAttribute('label')).toBe('姓名')
    expect(items[0]!.hasAttribute('required')).toBe(true)
    expect(widgetOf(el, 'name')!.tagName.toLowerCase()).toBe('oas-input')
    expect(widgetOf(el, 'age')!.tagName.toLowerCase()).toBe('oas-input-number')
    expect(widgetOf(el, 'vip')!.tagName.toLowerCase()).toBe('oas-switch')
    expect(widgetOf(el, 'city')!.tagName.toLowerCase()).toBe('oas-select')
    expect(widgetOf(el, 'mail')!.getAttribute('type')).toBe('email')
  })

  it('initialValues 经 form 内核写入控件，getValues 为字符串语义', () => {
    const el = mount(basicSchema, { initialValues: { name: '张三', age: 30, vip: true } })
    expect(widgetOf(el, 'name')!.getAttribute('value')).toBe('张三')
    expect(widgetOf(el, 'age')!.getAttribute('value')).toBe('30')
    expect(widgetOf(el, 'vip')!.hasAttribute('checked')).toBe(true)
    expect(el.getValues()).toMatchObject({ name: '张三', age: '30', vip: 'true' })
  })

  it('schema default 作为初始值兜底，宿主 initialValues 优先', () => {
    const schema = {
      type: 'object',
      properties: {
        nickname: { type: 'string', default: '默认昵称' },
        city: { type: 'string', default: 'bj' },
      },
    }
    const el = mount(schema, { initialValues: { city: 'sh' } })
    expect(widgetOf(el, 'nickname')!.getAttribute('value')).toBe('默认昵称')
    expect(widgetOf(el, 'city')!.getAttribute('value')).toBe('sh')
  })

  it('对象嵌套渲染为分组容器，字段名带前缀', () => {
    const el = mount({
      type: 'object',
      properties: {
        address: { type: 'object', title: '地址', properties: { street: { type: 'string', title: '街道' } } },
      },
    })
    const group = el.shadowRoot!.querySelector<HTMLElement>('[part="group"]')!
    expect(group.querySelector('.group-title')!.textContent).toBe('地址')
    expect(group.querySelector<HTMLElement>('[name="address.street"]')?.tagName).toMatch(/^OAS-/)
  })

  it('空 schema / 零字段有占位（非空白渲染）', () => {
    const empty = mount({})
    const emptyEl = empty.shadowRoot!.querySelector<HTMLElement>('[part="empty"]')!
    expect(emptyEl.hidden).toBe(false)
    expect(emptyEl.textContent).not.toBe('')
    const broken = mount('{invalid json}')
    expect(broken.shadowRoot!.querySelector<HTMLElement>('[part="empty"]')!.hidden).toBe(false)
  })

  it('先挂 schema 再写 initialValues：初始值落盘（结构重建快照不得回压初始值）', () => {
    const el = mount(basicSchema)
    el.initialValues = { name: '后来写入', vip: true, plan: 'sh' }
    expect(widgetOf(el, 'name')!.getAttribute('value')).toBe('后来写入')
    expect(widgetOf(el, 'vip')!.hasAttribute('checked')).toBe(true)
  })

  it('schema 变更重建并保留已填值（快照回填，initialValues 不回压用户编辑）', () => {
    const el = mount(basicSchema, { initialValues: { name: '原名' } })
    expect(widgetOf(el, 'name')!.getAttribute('value')).toBe('原名')
    // 用户改写（与初始值不同）：重建必须保住编辑值，而不是重放 initialValues
    const input = widgetOf(el, 'name')!
    input.setAttribute('value', '编辑后的值')
    input.dispatchEvent(
      new CustomEvent('oas-input', { bubbles: true, composed: true, detail: { value: '编辑后的值' } }),
    )
    el.schema = {
      type: 'object',
      properties: { ...basicSchema.properties, extra: { type: 'string', title: '备注' } },
    }
    expect(widgetOf(el, 'extra')?.tagName).toMatch(/^OAS-/)
    expect(widgetOf(el, 'name')!.getAttribute('value')).toBe('编辑后的值')
  })

  it('加无关字段（结构重建）不回压用户编辑；改写 initialValues 时初始值才胜过快照', () => {
    const el = mount(basicSchema, { initialValues: { name: '原名', age: 30 } })
    const name = widgetOf(el, 'name')!
    name.setAttribute('value', '用户编辑')
    name.dispatchEvent(new CustomEvent('oas-input', { bubbles: true, composed: true, detail: { value: '用户编辑' } }))
    // ① schema 加字段 → 快照（用户编辑）胜过 initial
    el.schema = {
      type: 'object',
      properties: { ...basicSchema.properties, extra: { type: 'string', title: '备注' } },
    }
    expect(widgetOf(el, 'name')!.getAttribute('value')).toBe('用户编辑')
    // ② 宿主改写 initialValues → 初始值通道变化，允许覆盖快照
    el.initialValues = { name: '新初始值', age: 30 }
    expect(widgetOf(el, 'name')!.getAttribute('value')).toBe('新初始值')
  })

  it('表格/尺寸等表级属性透传给内层 oas-form', () => {
    const el = mount(basicSchema, { attrs: { layout: 'grid', 'label-align': 'left', size: 'small' } })
    const form = el.shadowRoot!.querySelector('oas-form')!
    expect(form.getAttribute('layout')).toBe('grid')
    expect(form.getAttribute('label-align')).toBe('left')
    expect(form.getAttribute('size')).toBe('small')
    expect(formItems(el)[0]!.getAttribute('span')).toBeNull()
  })
})

describe('oas-schema-form 校验（迷你校验器 + 数组级）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('必填与 minLength 校验失败：aria-invalid + 错误文案 + oas-validate-fail', async () => {
    const el = mount(basicSchema)
    let detail: { errors?: Record<string, string> } | null = null
    el.addEventListener('oas-validate-fail', (e) => {
      detail = (e as CustomEvent<{ errors: Record<string, string> }>).detail
    })
    await expect(el.validate()).resolves.toBe(false)
    expect(widgetOf(el, 'name')!.getAttribute('aria-invalid')).toBe('true')
    const item = widgetOf(el, 'name')!.closest('oas-form-item')!
    expect(item.shadowRoot!.querySelector<HTMLElement>('[part="error"]')!.textContent).toContain('必填')
    expect(detail).toBeNull()

    // 提交路径派发 validate-fail
    el.submit()
    await Promise.resolve()
    expect((detail as { errors?: Record<string, string> } | null)?.errors).toBeTypeOf('object')
  })

  it('填对后通过（minLength 满足）并派发 oas-submit', async () => {
    const el = mount(basicSchema)
    const name = widgetOf(el, 'name')!
    name.setAttribute('value', '张三')
    name.dispatchEvent(new CustomEvent('oas-input', { bubbles: true, composed: true, detail: { value: '张三' } }))
    let values: Record<string, unknown> | null = null
    el.addEventListener('oas-submit', (e) => {
      values = (e as CustomEvent<{ values: Record<string, unknown> }>).detail.values
    })
    el.submit()
    await Promise.resolve()
    expect(values).toMatchObject({ name: '张三' })
  })

  it('format=email 校验走 i18n 文案', async () => {
    const el = mount(basicSchema, { initialValues: { name: '张三', mail: 'bad' } })
    await expect(el.validate()).resolves.toBe(false)
    const item = widgetOf(el, 'mail')!.closest('oas-form-item')!
    expect(item.shadowRoot!.querySelector<HTMLElement>('[part="error"]')!.textContent).toContain('邮箱格式不正确')
  })

  it('数组级校验（minItems）注入数组路径并渲染 array-error 错误条', async () => {
    const el = mount({
      type: 'object',
      properties: {
        users: {
          type: 'array',
          title: '成员',
          minItems: 1,
          items: { type: 'object', properties: { nick: { type: 'string' } } },
        },
      },
    })
    await expect(el.validate()).resolves.toBe(false)
    const error = el.shadowRoot!.querySelector<HTMLElement>('[part="array-error"]')!
    expect(error.hidden).toBe(false)
    expect(error.textContent).toContain('至少需要 1 项')
    expect(el.getValues()).toEqual({})
  })

  it('uniqueItems：重复项被拦截，去重后通过', async () => {
    const el = mount({
      type: 'object',
      properties: {
        users: {
          type: 'array',
          uniqueItems: true,
          items: { type: 'object', properties: { nick: { type: 'string' } } },
        },
      },
    })
    el.initialValues = { users: [{ nick: 'a' }, { nick: 'a' }] }
    await expect(el.validate()).resolves.toBe(false)
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="array-error"]')!.textContent).toContain('重复')
  })

  it('uniqueItems 深比较：键序不同的相同项判为重复（JSON.stringify 会漏）', async () => {
    const el = mount({
      type: 'object',
      properties: {
        rows: {
          type: 'array',
          uniqueItems: true,
          items: { type: 'object', properties: { a: { type: 'string' }, b: { type: 'string' } } },
        },
      },
    })
    el.initialValues = {
      rows: [
        { a: '1', b: '2' },
        { b: '2', a: '1' },
      ],
    }
    await expect(el.validate()).resolves.toBe(false)
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="array-error"]')!.textContent).toContain('重复')
  })

  it('校验时序：先内核字段校验、后数组级校验（PRD 冻结时序）', async () => {
    const el = mount({
      type: 'object',
      required: ['name'],
      properties: {
        name: { type: 'string', title: '姓名' },
        users: {
          type: 'array',
          title: '成员',
          minItems: 1,
          items: { type: 'object', properties: { nick: { type: 'string' } } },
        },
      },
    })
    const order: string[] = []
    const record = (records: MutationRecord[]): void => {
      for (const record of records) {
        if (record.type !== 'attributes') continue
        const target = record.target as HTMLElement
        // 只认「内核字段校验落态（aria-invalid）」与「数组错误条上屏（hidden 被移除）」两个信号：
        // 联动求值先写的 aria-required / 清上一轮错误条的 hidden=true 不参与排序
        if (target.getAttribute('data-schema-widget') === 'name' && record.attributeName === 'aria-invalid') {
          order.push('field')
        } else if (target.getAttribute('part') === 'array-error' && record.attributeName === 'hidden') {
          if (!target.hasAttribute('hidden')) order.push('array')
        }
      }
    }
    const observer = new MutationObserver((records) => record(records))
    observer.observe(el.shadowRoot!, { attributes: true, subtree: true })
    await expect(el.validate()).resolves.toBe(false)
    record(observer.takeRecords())
    observer.disconnect()
    expect(order, '内核字段校验（aria-invalid）必须先于数组级错误条上屏').toContain('field')
    expect(order).toContain('array')
    expect(order.indexOf('field')).toBeLessThan(order.indexOf('array'))
  })

  it('联动 required 参与字段校验：fulfill required:true 真拦截（不只有星号）', async () => {
    const el = mount(
      {
        type: 'object',
        properties: {
          country: { type: 'string', title: '国家', enum: ['CN', 'US'] },
          province: { type: 'string', title: '省份' },
        },
      },
      {
        initialValues: { country: 'CN' },
        uiSchema: {
          country: {
            reactions: [{ whenSchema: { schema: { const: 'CN' } }, target: 'province', fulfill: { required: true } }],
          },
        },
      },
    )
    expect(widgetOf(el, 'province')!.getAttribute('aria-required')).toBe('true')
    await expect(el.validate()).resolves.toBe(false)
    expect(widgetOf(el, 'province')!.getAttribute('aria-invalid')).toBe('true')
    const item = widgetOf(el, 'province')!.closest('oas-form-item')!
    expect(item.shadowRoot!.querySelector<HTMLElement>('[part="error"]')!.textContent).toContain('必填')

    // 条件不再成立（改 country=US）→ required 撤销，校验通过
    const country = widgetOf(el, 'country')!
    country.setAttribute('value', 'US')
    country.dispatchEvent(new CustomEvent('oas-change', { bubbles: true, composed: true, detail: { value: 'US' } }))
    await expect(el.validate()).resolves.toBe(true)
  })

  it('联动 required 参与数组级校验：空数组被 reactions 的 required:true 拦截', async () => {
    const el = mount(
      {
        type: 'object',
        properties: {
          plan: { type: 'string', title: '套餐', enum: ['basic', 'pro'] },
          users: {
            type: 'array',
            title: '成员',
            items: { type: 'object', properties: { nick: { type: 'string', title: '昵称' } } },
          },
        },
      },
      {
        initialValues: { plan: 'pro' },
        uiSchema: {
          plan: {
            reactions: [{ whenSchema: { schema: { const: 'pro' } }, target: 'users', fulfill: { required: true } }],
          },
        },
      },
    )
    await expect(el.validate()).resolves.toBe(false)
    const error = el.shadowRoot!.querySelector<HTMLElement>('[part="array-error"]')!
    expect(error.hidden).toBe(false)
    expect(error.textContent).toContain('必填')

    // 切回 basic：required 撤销，空数组通过
    const plan = widgetOf(el, 'plan')!
    plan.setAttribute('value', 'basic')
    plan.dispatchEvent(new CustomEvent('oas-change', { bubbles: true, composed: true, detail: { value: 'basic' } }))
    await expect(el.validate()).resolves.toBe(true)
    expect(error.hidden).toBe(true)
  })
})

describe('oas-schema-form 联动（whenSchema 单轨）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  const schema = {
    type: 'object',
    properties: {
      country: { type: 'string', title: '国家', enum: ['CN', 'US'] },
      province: { type: 'string', title: '省份' },
      city: { type: 'string', title: '城市' },
    },
  }

  it('visible:false 卸载字段（值不提交），条件撤销后复显', () => {
    const el = mount(schema, {
      initialValues: { country: 'US', province: 'CA' },
      uiSchema: {
        country: {
          reactions: [{ whenSchema: { schema: { const: 'US' } }, target: 'province', fulfill: { visible: false } }],
        },
      },
    })
    expect(widgetOf(el, 'province')).toBeNull()
    expect(el.getValues()).toEqual({ country: 'US', city: '' })

    // 改回 CN → 依赖命中，字段复显（值已被清空，符合 clearValueOnHidden）
    const country = el.shadowRoot!.querySelector<HTMLElement>('[name="country"]')!
    country.setAttribute('value', 'CN')
    country.dispatchEvent(new CustomEvent('oas-change', { bubbles: true, composed: true, detail: { value: 'CN' } }))
    expect(widgetOf(el, 'province')?.tagName).toMatch(/^OAS-/)
  })

  it('required / disabled 随条件同步（含 aria-required）', () => {
    const el = mount(schema, {
      initialValues: { country: 'CN' },
      uiSchema: {
        country: {
          reactions: [
            {
              whenSchema: { schema: { const: 'CN' } },
              target: ['province', 'city'],
              fulfill: { required: true, disabled: true },
            },
          ],
        },
      },
    })
    const provinceItem = widgetOf(el, 'province')!.closest('oas-form-item')!
    expect(provinceItem.hasAttribute('required')).toBe(true)
    expect(widgetOf(el, 'province')!.getAttribute('aria-required')).toBe('true')
    expect(widgetOf(el, 'province')!.hasAttribute('disabled')).toBe(true)
    expect(widgetOf(el, 'city')!.hasAttribute('disabled')).toBe(true)
  })

  it('依赖图未命中的值变化不刷新视觉（无副作用）', () => {
    const el = mount(schema, {
      uiSchema: {
        country: {
          reactions: [{ whenSchema: { schema: { const: 'US' } }, target: 'province', fulfill: { visible: false } }],
        },
      },
    })
    const before = widgetOf(el, 'province')
    const city = widgetOf(el, 'city')!
    city.setAttribute('value', 'X')
    city.dispatchEvent(new CustomEvent('oas-input', { bubbles: true, composed: true, detail: { value: 'X' } }))
    expect(widgetOf(el, 'province')).toBe(before)
  })

  it('数组行内字段卸载保留键位（空串而非删键）', () => {
    const el = mount(
      {
        type: 'object',
        properties: {
          users: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                vip: { type: 'boolean', title: 'VIP' },
                nick: { type: 'string', title: '昵称' },
              },
            },
          },
        },
      },
      {
        initialValues: { users: [{ vip: true, nick: 'a' }] },
        uiSchema: {
          'users[].vip': {
            reactions: [
              { whenSchema: { schema: { const: true } }, target: 'users[].nick', fulfill: { visible: false } },
            ],
          },
        },
      },
    )
    // 行内字段隐藏（保留键位）：键仍在，值为空串
    expect(widgetOf(el, 'users.0.nick')?.tagName).toMatch(/^OAS-/)
    expect((widgetOf(el, 'users.0.nick')!.closest('oas-form-item') as HTMLElement).hidden).toBe(true)
    expect(el.getValues()).toMatchObject({ users: [{ vip: 'true', nick: '' }] })
  })
})

describe('oas-schema-form 数组（初始行 / 增删 / 嵌套）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  const schema = {
    type: 'object',
    properties: {
      users: {
        type: 'array',
        title: '成员',
        items: {
          type: 'object',
          required: ['nick'],
          properties: {
            nick: { type: 'string', title: '昵称' },
            matrix: {
              type: 'array',
              title: '标签组',
              items: { type: 'object', properties: { label: { type: 'string', title: '标签' } } },
            },
          },
        },
      },
    },
  }

  it('初始数组长度驱动建行（1 行必须渲染 1 行）', () => {
    const el = mount(schema, { initialValues: { users: [{ nick: 'a' }, { nick: 'b' }] } })
    const list = arrayList(el)
    expect(list.querySelectorAll(':scope > [data-oas-form-list-item]')).toHaveLength(2)
    expect(widgetOf(el, 'users.0.nick')?.tagName).toMatch(/^OAS-/)
    expect(widgetOf(el, 'users.1.nick')!.getAttribute('value')).toBe('b')
  })

  it('嵌套数组：外层 name 带 {index}，内层字段名拼成 users.N.matrix.M.label', () => {
    const el = mount(schema, {
      initialValues: { users: [{ nick: 'a', matrix: [{ label: 'x' }, { label: 'y' }] }] },
    })
    expect(widgetOf(el, 'users.0.matrix.0.label')?.tagName).toMatch(/^OAS-/)
    expect(widgetOf(el, 'users.0.matrix.1.label')!.getAttribute('value')).toBe('y')
  })

  it('增删走 form-list 既有交互，值随行号重绑', () => {
    const el = mount(schema, { initialValues: { users: [{ nick: 'a' }] } })
    clickArrayAdd(el)
    expect(arrayList(el).querySelectorAll(':scope > [data-oas-form-list-item]')).toHaveLength(2)
    expect(widgetOf(el, 'users.1.nick')?.tagName).toMatch(/^OAS-/)
    clickArrayRemove(el, 0)
    expect(el.getValues()).toMatchObject({ users: [{ nick: '' }] })
  })

  it('空数组有占位（非空白），添加后占位消失', () => {
    const el = mount(schema)
    const empty = el.shadowRoot!.querySelector<HTMLElement>('[data-schema-key="array:users"] > [part="array-empty"]')!
    expect(empty.hidden).toBe(false)
    clickArrayAdd(el)
    expect(arrayList(el).querySelectorAll(':scope > [data-oas-form-list-item]')).toHaveLength(1)
    expect(empty.hidden).toBe(true)
  })

  it('reset()：值回初始基线且行数回初始长度', async () => {
    const el = mount(schema, { initialValues: { users: [{ nick: 'a' }] } })
    clickArrayAdd(el)
    expect(arrayList(el).querySelectorAll(':scope > [data-oas-form-list-item]')).toHaveLength(2)
    el.reset()
    expect(arrayList(el).querySelectorAll(':scope > [data-oas-form-list-item]')).toHaveLength(1)
    expect(el.getValues()).toMatchObject({ users: [{ nick: 'a' }] })
  })

  it('行内必填校验按行号注册（第二行未填即失败）', async () => {
    const el = mount(schema, { initialValues: { users: [{ nick: 'a' }, { nick: '' }] } })
    await expect(el.validate()).resolves.toBe(false)
    expect(widgetOf(el, 'users.1.nick')!.getAttribute('aria-invalid')).toBe('true')
    expect(widgetOf(el, 'users.0.nick')!.hasAttribute('aria-invalid')).toBe(false)
  })
})

describe('oas-schema-form 组合面（错误注入 / 事件 / 生命周期 / questionnaire 契约）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('setErrors 注入服务端错误到对应 form-item，clearErrors 清除', () => {
    const el = mount(basicSchema)
    el.setErrors([
      { path: 'users[0].name', message: '服务端：重复' },
      { path: 'name', message: '服务端：姓名重复' },
    ])
    const item = widgetOf(el, 'name')!.closest('oas-form-item')!
    expect(item.shadowRoot!.querySelector<HTMLElement>('[part="error"]')!.textContent).toContain('姓名重复')
    el.clearErrors(['name'])
    // 回落规则错误（name 必填且为空）：错误位仍可见，但文案已不再是注入项
    expect(item.shadowRoot!.querySelector<HTMLElement>('[part="error"]')!.textContent).not.toContain('姓名重复')
  })

  it('oas-values-change 穿出（composed），供问卷等容器汇总', () => {
    const el = mount(basicSchema)
    let detail: { name?: string; values?: unknown } | null = null
    el.addEventListener('oas-values-change', (e) => {
      detail = (e as CustomEvent<{ name: string; values: unknown }>).detail
    })
    const name = widgetOf(el, 'name')!
    name.setAttribute('value', 'abc')
    name.dispatchEvent(new CustomEvent('oas-input', { bubbles: true, composed: true, detail: { value: 'abc' } }))
    expect(detail!.name).toBe('name')
    expect(detail!.values).toMatchObject({ name: 'abc' })
  })

  it('questionnaire 组合契约：提供 getValues()/validate()（duck-typed）', async () => {
    const el = mount(basicSchema, { initialValues: { name: '张三' } })
    expect(typeof el.getValues).toBe('function')
    await expect(el.validate()).resolves.toBe(true)
  })

  it('setValues 受控写通道生效（V1b）：按路径写字段且不重建 DOM', () => {
    const el = mount(basicSchema)
    const item = formItems(el)[0]!
    el.setValues({ name: 'x' })
    expect(widgetOf(el, 'name')!.getAttribute('value')).toBe('x')
    expect(formItems(el)[0], '结构未重建（节点引用不变，不打断焦点）').toBe(item)
    expect(el.getValues()).toMatchObject({ name: 'x' })
  })

  it('断开重连（onCleanup 清理）后仍可交互', () => {
    const el = mount(basicSchema, { initialValues: { name: '张三' } })
    const parent = el.parentElement!
    el.remove()
    expect(el.getValues()).toMatchObject({ name: '张三' })
    parent.appendChild(el)
    const name = widgetOf(el, 'name')!
    name.setAttribute('value', 'lisi')
    name.dispatchEvent(new CustomEvent('oas-input', { bubbles: true, composed: true, detail: { value: 'lisi' } }))
    expect(el.getValues()).toMatchObject({ name: 'lisi' })
  })

  it('断开重连后绑定恢复：联动复算 + 数组增删重索引（onReconnect → bind）', async () => {
    const el = mount(
      {
        type: 'object',
        properties: {
          country: { type: 'string', title: '国家', enum: ['CN', 'US'] },
          province: { type: 'string', title: '省份' },
          users: {
            type: 'array',
            title: '成员',
            items: { type: 'object', required: ['nick'], properties: { nick: { type: 'string', title: '昵称' } } },
          },
        },
      },
      {
        initialValues: { country: 'CN' },
        uiSchema: {
          country: {
            reactions: [{ whenSchema: { schema: { const: 'US' } }, target: 'province', fulfill: { visible: false } }],
          },
        },
      },
    )
    expect(widgetOf(el, 'province')?.tagName).toMatch(/^OAS-/)

    const parent = el.parentElement!
    el.remove()
    parent.appendChild(el)
    // 重连后值不丢
    expect(el.getValues()).toMatchObject({ country: 'CN' })

    // ① 联动监听已重绑：改 source 字段 → 依赖命中 → province 卸载
    const country = widgetOf(el, 'country')!
    country.setAttribute('value', 'US')
    country.dispatchEvent(new CustomEvent('oas-change', { bubbles: true, composed: true, detail: { value: 'US' } }))
    expect(widgetOf(el, 'province')).toBeNull()

    // ② 数组增删监听已重绑：加一行后规则按新行号重挂（空行必填被拦）
    clickArrayAdd(el, 'array:users')
    expect(arrayList(el, 'array:users').querySelectorAll(':scope > [data-oas-form-list-item]')).toHaveLength(1)
    expect(widgetOf(el, 'users.0.nick')?.tagName).toMatch(/^OAS-/)
    await expect(el.validate()).resolves.toBe(false)
    expect(widgetOf(el, 'users.0.nick')!.getAttribute('aria-invalid'), '重连后 oas-add 必须重挂新行规则').toBe('true')
  })

  it('标签页容器：role/tab 语义 + 方向键切页', () => {
    const el = mount(
      {
        type: 'object',
        properties: {
          group: { type: 'object', title: '分组', properties: { a: { type: 'string' }, b: { type: 'string' } } },
        },
      },
      {
        uiSchema: {
          group: {
            layout: {
              type: 'tabs',
              tabs: [
                { key: 't1', title: '甲', fields: ['a'] },
                { key: 't2', title: '乙', fields: ['b'] },
              ],
            },
          },
        },
      },
    )
    const tabs = el.shadowRoot!.querySelector<HTMLElement>('[part="tablist"]')!
    expect(tabs.getAttribute('role')).toBe('tablist')
    const buttons = tabs.querySelectorAll<HTMLElement>('[role="tab"]')
    expect(buttons).toHaveLength(2)
    expect(buttons[0]!.getAttribute('aria-selected')).toBe('true')
    tabs.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    expect(buttons[1]!.getAttribute('aria-selected')).toBe('true')
    const panels = el.shadowRoot!.querySelectorAll<HTMLElement>('[role="tabpanel"]')
    expect(panels[0]!.hidden).toBe(true)
    expect(panels[1]!.hidden).toBe(false)
  })

  it('双向通道：JSON attribute 与对象 property 均可设置（防重入）', () => {
    const el = mount(JSON.stringify(basicSchema))
    expect(formItems(el)).toHaveLength(5)
    el.schema = { type: 'object', properties: { only: { type: 'string' } } }
    expect(formItems(el)).toHaveLength(1)
    // attribute 改动后 property 通道失效（防 attr/prop 漂移）
    el.setAttribute(
      'schema',
      JSON.stringify({ type: 'object', properties: { a: { type: 'string' }, b: { type: 'string' } } }),
    )
    expect(formItems(el)).toHaveLength(2)
  })
})

describe('oas-schema-form 子路径入口注册面', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('只引本子路径时题型控件元素已注册并升级（matrix / rank 不缺 import）', () => {
    expect(typeof customElements.get('oas-matrix')).toBe('function')
    expect(typeof customElements.get('oas-rank')).toBe('function')
    const el = mount(
      {
        type: 'object',
        properties: {
          grid: { type: 'object', title: '矩阵' },
          order: { type: 'string', title: '排序' },
        },
      },
      {
        uiSchema: {
          grid: {
            widget: 'oas-matrix',
            options: {
              rows: [{ key: 'speed', label: '响应速度' }],
              columns: [{ key: 'good', label: '好' }],
            },
          },
          order: { widget: 'oas-rank', options: { options: [{ key: 'a', label: '苹果' }] } },
        },
      },
    )
    const grid = widgetOf(el, 'grid')!
    const order = widgetOf(el, 'order')!
    expect(grid.tagName.toLowerCase()).toBe('oas-matrix')
    expect(order.tagName.toLowerCase()).toBe('oas-rank')
    // 未注册时自定义元素不升级（shadowRoot 为 null）——静默空渲染；按真实渲染产物断言
    expect(grid.shadowRoot!.querySelectorAll('[part="cell"]')).toHaveLength(1)
    expect(order.shadowRoot!.querySelectorAll('button.option')).toHaveLength(1)
    expect(el.getValues()).toMatchObject({ grid: '', order: '' })
  })
})

describe('oas-schema-form 清值二次传播（隐藏字段的下游反应）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('A 隐藏 B，C 依赖 B 的值：B 被清值后 C 的效果同步更新', () => {
    const el = mount(
      {
        type: 'object',
        properties: {
          country: { type: 'string', title: '国家', enum: ['CN', 'US'] },
          province: { type: 'string', title: '省份' },
          city: { type: 'string', title: '城市' },
        },
      },
      {
        initialValues: { country: 'CN', province: 'CA' },
        uiSchema: {
          country: {
            reactions: [{ whenSchema: { schema: { const: 'US' } }, target: 'province', fulfill: { visible: false } }],
          },
          province: {
            // 表达式轨：空值不短路（whenSchema 对空值一律放行，观察不到清值效果）
            reactions: [{ when: '{province} == "CA"', target: 'city', fulfill: { required: true } }],
          },
        },
      },
    )
    // 初始：province 有值 CA → city 必填
    const city = widgetOf(el, 'city')!
    expect(city.getAttribute('aria-required')).toBe('true')
    expect(city.closest('oas-form-item')!.hasAttribute('required')).toBe(true)

    // A 改成 US → province 隐藏并清值 → city 的必填必须跟着撤销（旧实现停在旧效果）
    const country = widgetOf(el, 'country')!
    country.setAttribute('value', 'US')
    country.dispatchEvent(new CustomEvent('oas-change', { bubbles: true, composed: true, detail: { value: 'US' } }))
    expect(widgetOf(el, 'province')).toBeNull()
    expect(el.getValues()).toMatchObject({ country: 'US', city: '' })
    expect(widgetOf(el, 'city')!.getAttribute('aria-required')).toBeNull()
    expect(widgetOf(el, 'city')!.closest('oas-form-item')!.hasAttribute('required')).toBe(false)
  })

  it('数组行内字段被隐藏清值：依赖该行的下游反应重算', () => {
    const el = mount(
      {
        type: 'object',
        properties: {
          users: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                vip: { type: 'boolean', title: 'VIP' },
                nick: { type: 'string', title: '昵称' },
                note: { type: 'string', title: '备注' },
              },
            },
          },
        },
      },
      {
        initialValues: { users: [{ vip: false, nick: 'a' }] },
        uiSchema: {
          'users[].vip': {
            reactions: [{ when: '$self == true', target: 'users[].nick', fulfill: { visible: false } }],
          },
          'users[].nick': {
            // 行内字段被隐藏后清值（空串）→ 条件失效 → note 的必填必须撤销
            reactions: [{ when: '$self == "a"', target: 'users[].note', fulfill: { required: true } }],
          },
        },
      },
    )
    // 初始：nick = 'a' → note 必填
    expect((widgetOf(el, 'users.0.nick')!.closest('oas-form-item') as HTMLElement).hidden).toBe(false)
    expect(widgetOf(el, 'users.0.note')!.getAttribute('aria-required')).toBe('true')
    const vip = widgetOf(el, 'users.0.vip')!
    vip.toggleAttribute('checked', true)
    vip.dispatchEvent(new CustomEvent('oas-change', { bubbles: true, composed: true, detail: { value: 'true' } }))
    // 行内隐藏保留键位，值为空串；下游 note 的必填跟着撤销
    expect((widgetOf(el, 'users.0.nick')!.closest('oas-form-item') as HTMLElement).hidden).toBe(true)
    expect(el.getValues()).toMatchObject({ users: [{ vip: 'true', nick: '', note: '' }] })
    expect(widgetOf(el, 'users.0.note')!.getAttribute('aria-required')).toBeNull()
  })
})

describe('oas-schema-form 快照回填走内核 writer 通道', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('自定义 writer（model-value 通道）：结构重建后用户编辑保留', async () => {
    const { registerSchemaWidget } = await import('./registry.js')
    const unregister = registerSchemaWidget('probe-widget', 'oas-probe-widget', {
      reader: (el) => el.getAttribute('model-value') ?? '',
      writer: (el, value) => el.setAttribute('model-value', value),
    })
    try {
      const schema = {
        type: 'object',
        properties: {
          probe: { type: 'string', title: '探针' },
          other: { type: 'string', title: '其它' },
        },
      }
      const el = mount(schema, {
        uiSchema: { probe: { widget: 'probe-widget' } },
        initialValues: { probe: 'init' },
      })
      const widget = widgetOf(el, 'probe') as HTMLElement & { setAttribute(name: string, value: string): void }
      expect(widget.getAttribute('model-value')).toBe('init')
      // 用户编辑走自定义通道（writer 只认 model-value）
      widget.setAttribute('model-value', 'edited')
      widget.dispatchEvent(
        new CustomEvent('oas-change', { bubbles: true, composed: true, detail: { value: 'edited' } }),
      )
      expect(el.getValues()).toMatchObject({ probe: 'edited' })
      // 改 schema 无关字段触发结构重建：快照必须经 writer 回填（旧实现 setAttribute('value') 被组件忽略）
      el.schema = {
        type: 'object',
        properties: {
          probe: { type: 'string', title: '探针' },
          other: { type: 'string', title: '其它' },
          extra: { type: 'string', title: '额外' },
        },
      }
      expect(widgetOf(el, 'probe')!.getAttribute('model-value')).toBe('edited')
      expect(el.getValues()).toMatchObject({ probe: 'edited' })
    } finally {
      unregister()
    }
  })
})

describe('oas-schema-form 内嵌拾取器可达性（axe aria-input-field-name / aria-required-attr）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('enum 字段的内嵌 oas-select：触发器 aria-controls 指向 shadow 内 listbox，列表有名', () => {
    const el = mount(basicSchema)
    const select = widgetOf(el, 'city') as HTMLElement & { shadowRoot: ShadowRoot }
    const trigger = select.shadowRoot.querySelector<HTMLElement>('button[part="trigger"]')!
    const id = trigger.getAttribute('aria-controls')
    expect(id, '内嵌 select 的 aria-controls 指向其常驻 listbox').toBe('oas-select-listbox')
    const listbox = panelRootOf(select).querySelector<HTMLElement>('[role="listbox"]')!
    expect(panelRootOf(select).querySelector(`#${id}`)).toBe(listbox)
    expect(listbox.getAttribute('aria-label'), '列名镜像触发器可访问名').toBe(trigger.getAttribute('aria-label'))
  })

  it('展开内嵌 select 后列表仍有可访问名（交互态审计口径）', () => {
    const el = mount(basicSchema)
    const select = widgetOf(el, 'city') as HTMLElement & { shadowRoot: ShadowRoot }
    const trigger = select.shadowRoot.querySelector<HTMLButtonElement>('button[part="trigger"]')!
    trigger.click()
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    const listbox = panelRootOf(select).querySelector<HTMLElement>('[role="listbox"]')!
    expect(listbox.getAttribute('aria-label'), '列名镜像触发器可访问名').toBe(trigger.getAttribute('aria-label'))
    expect(trigger.getAttribute('aria-controls')).toBe(listbox.getAttribute('id'))
  })

  it('boolean 字段 title 与 switch 可访问名关联（宿主 aria-label 镜像进内部 button）', () => {
    const el = mount(basicSchema)
    const vip = widgetOf(el, 'vip') as HTMLElement & { shadowRoot: ShadowRoot }
    expect(vip.tagName.toLowerCase()).toBe('oas-switch')
    expect(vip.getAttribute('aria-label'), '字段 title 注入宿主 aria-label').toBe('会员')
    const button = vip.shadowRoot.querySelector<HTMLElement>('button[role="switch"]')!
    expect(button.getAttribute('aria-label'), '跨 shadow 镜像后内部 button 承载可访问名（真实 AX 名通道）').toBe('会员')
  })

  it('array-table 行内 boolean 字段 title 同样关联 switch 可访问名', () => {
    const el = mount(
      {
        type: 'object',
        properties: {
          users: {
            type: 'array',
            title: '成员',
            items: {
              type: 'object',
              properties: {
                nick: { type: 'string', title: '昵称' },
                vip: { type: 'boolean', title: 'VIP' },
              },
            },
          },
        },
      },
      { uiSchema: { users: { widget: 'array-table' } }, initialValues: { users: [{ nick: 'A', vip: true }] } },
    )
    const vip = widgetOf(el, 'users.0.vip') as HTMLElement & { shadowRoot: ShadowRoot }
    if (!vip) throw new Error('表格行内字段按全名可查：widgetOf(el, users.0.vip) 未命中')
    expect(vip.tagName.toLowerCase()).toBe('oas-switch')
    expect(vip.getAttribute('aria-label'), '列头承载视觉标签，单元格 switch 名走 title 注入').toBe('VIP')
    const button = vip.shadowRoot.querySelector<HTMLElement>('button[role="switch"]')!
    expect(button.getAttribute('aria-label'), '内部 button 镜像成立').toBe('VIP')
  })

  it('无 title 的 boolean 字段：switch 可访问名回落字段键（与 form-item 可见标签同源）', () => {
    const el = mount({
      type: 'object',
      properties: { flag: { type: 'boolean' } },
    })
    const flag = widgetOf(el, 'flag') as HTMLElement & { shadowRoot: ShadowRoot }
    expect(flag.tagName.toLowerCase()).toBe('oas-switch')
    const item = flag.closest('oas-form-item')!
    expect(item.getAttribute('label'), '编译层 label 缺省回落字段键').toBe('flag')
    expect(flag.getAttribute('aria-label'), '可访问名与可见标签同源（Label in Name）').toBe('flag')
  })
})

describe('size 别名等价（schema-form 透传至内层 form）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('size="sm" 透传给内层 form 并归一下发 small 到字段', () => {
    const el = mount(basicSchema, { attrs: { size: 'sm' } })
    const form = el.shadowRoot!.querySelector('oas-form')!
    expect(form.getAttribute('size')).toBe('sm')
    const field = widgetOf(el, 'name')!
    expect(field.getAttribute('data-form-size')).toBe('small')
    expect(field.getAttribute('data-size')).toBe('small')
  })
})
