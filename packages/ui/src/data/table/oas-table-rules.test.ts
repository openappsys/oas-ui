import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import vm from 'node:vm'
import { setLocale } from '@oas-ui/i18n'
import '@oas-ui/i18n'
import { OASTable } from './index.js'
// 行内编辑能力（默认入口不含 edit 能力包——用例需编辑 machinery 时显式注册，
// 与 oas-table.test.ts 同口径）
import './edit/index.js'
import { runValidationRules, resetInvalidPatternWarnDedup, type RuleTextFn } from './oas-table-edit.js'

/**
 * 声明式校验 rules（T24-③）单测：
 *
 * 列定义 `rules: TableValidationRule[]`（声明式配置对象，property / attribute JSON
 * 双通道皆可表达——不含函数字段）：
 * - 规则词汇：required / minLength / maxLength / pattern + message 覆盖 + trigger 时机；
 * - 触发时机：缺省 'blur'（失焦/提交时校验，与既有提交校验同通道）；'change' 的规则
 *   在编辑器值变化时即时校验（input 事件），错误即时显示/清除，不阻断输入；
 * - 优先级：列 validate 函数在场时优先于 rules（向后兼容，行为不变）；validate 与
 *   rules 都缺席时 date 列内置形态校验维持不变；
 * - 错误展示通道：复用既有编辑态错误样式（.edit-error 错误条 + data-invalid 红底/内环），
 *   提交失败照旧派发 oas-edit-invalid；change 即时校验仅视觉反馈（不派事件、不写数据，
 *   但同步增删 data-invalid——修正后红底随错误条一起消失）。
 */

/** i18n 文案注入 stub（与 OASTable.translateText 同签名；真实走 @oas-ui/i18n 注册表） */
const t: RuleTextFn = (key, params) => {
  const probe = new OASTable()
  return probe.translateText(key, params)
}

describe('runValidationRules（声明式校验纯函数）', () => {
  it('required：空值（含空白串）拦截，非空通过', () => {
    const rules = [{ required: true }]
    expect(runValidationRules(rules, '', {}, t)).toBe('该字段为必填项')
    expect(runValidationRules(rules, '   ', {}, t)).toBe('该字段为必填项')
    expect(runValidationRules(rules, '内容', {}, t)).toBeUndefined()
  })

  it('minLength / maxLength：边界含等号（等于限值即通过）', () => {
    const rules = [
      { minLength: 2, message: '至少 2 字' },
      { maxLength: 4, message: '至多 4 字' },
    ]
    expect(runValidationRules(rules, 'ab', {}, t)).toBeUndefined()
    expect(runValidationRules(rules, 'a', {}, t)).toBe('至少 2 字')
    expect(runValidationRules(rules, 'abcd', {}, t)).toBeUndefined()
    expect(runValidationRules(rules, 'abcde', {}, t)).toBe('至多 4 字')
  })

  it('pattern：字符串形态（attribute JSON 通道可表达）', () => {
    const rules = [{ pattern: '^\\d+$', message: '仅数字' }]
    expect(runValidationRules(rules, '123', {}, t)).toBeUndefined()
    expect(runValidationRules(rules, '12a', {}, t)).toBe('仅数字')
  })

  it('数组顺序求值，首个失败规则胜出（required 先于 minLength）', () => {
    const rules = [
      { required: true, message: '必填' },
      { minLength: 5, message: '太短' },
    ]
    expect(runValidationRules(rules, '', {}, t)).toBe('必填')
    expect(runValidationRules(rules, 'ab', {}, t)).toBe('太短')
  })

  it('空值跳过格式类规则（minLength/maxLength/pattern 不管空值——required 管空值）', () => {
    const rules = [{ minLength: 5 }, { pattern: '^\\d+$' }]
    expect(runValidationRules(rules, '', {}, t)).toBeUndefined()
  })

  it('message 缺省走 i18n（required → form.valueMissing 文案）', () => {
    const rules = [{ required: true }]
    const msg = runValidationRules(rules, '', {}, t)
    expect(msg, '命中注册表文案（非 key 原文）').toBe('该字段为必填项')
    expect(msg).not.toBe('form.valueMissing')
  })

  it('M5 fail-closed：非法 pattern 字符串视为不匹配（不放行）', () => {
    resetInvalidPatternWarnDedup() // 模块级告警去重（M-9）：重置后断言不依赖执行顺序
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    // '[a-' 是非法正则（未闭合字符类）→ new RegExp 抛错
    const rules = [{ pattern: '[a-', message: '永不通过' }]
    expect(runValidationRules(rules, 'abc', {}, t)).toBe('永不通过')
    expect(runValidationRules(rules, 'a', {}, t)).toBe('永不通过')
    expect(
      warnSpy.mock.calls.some((c) => String(c[0]).includes('fail-closed') || String(c[0]).includes('不匹配')),
    ).toBe(true)
    warnSpy.mockRestore()
  })

  it('M6：minLength/maxLength 与空值判定同口径（按 trim 后长度）', () => {
    const rules = [{ minLength: 3 }]
    // trim 后 2 字符 < 3 → 拦截（原始 4 字符但首尾空白不计入）
    expect(runValidationRules(rules, ' ab ', {}, t)).toBe('长度不能少于 3 个字符')
    // trim 后 3 字符 → 通过
    expect(runValidationRules(rules, ' abc ', {}, t)).toBeUndefined()
    const maxRules = [{ maxLength: 3 }]
    expect(runValidationRules(maxRules, 'abcd', {}, t)).toBe('长度不能超过 3 个字符')
    expect(runValidationRules(maxRules, ' ab ', {}, t)).toBeUndefined()
  })

  it('M7：/g 正则连续三次校验结果一致（lastIndex 粘滞状态不漂移）', () => {
    const re = /^\d+$/g
    const rules = [{ pattern: re }]
    for (let i = 0; i < 3; i++) {
      expect(runValidationRules(rules, '123', {}, t), `第 ${i + 1} 次（合法值）`).toBeUndefined()
      expect(runValidationRules(rules, 'abc', {}, t), `第 ${i + 1} 次（非法值）`).toBe('格式不符合要求')
    }
  })

  it('M-3：cross-realm RegExp（vm/iframe 来源，instanceof 失效）pattern 正常生效', () => {
    const crossRe = vm.runInNewContext('/^[A-Z]\\d$/') as RegExp
    expect(crossRe instanceof RegExp, '前置：cross-realm 正则 instanceof 判定失效').toBe(false)
    const rules = [{ pattern: crossRe, message: '格式' }]
    expect(runValidationRules(rules, 'B2', {}, t), '合法值通过（不被 JSON 化摧毁）').toBeUndefined()
    expect(runValidationRules(rules, 'b2', {}, t), '非法值拦截').toBe('格式')
  })

  it('M4：未知 trigger 值按缺省 blur 处理（输入过程不报错，提交时校验）', () => {
    const el = rulesMount({
      rules: [{ pattern: '^\\d+$', message: '仅数字', trigger: 'unknown' as unknown as 'blur' }],
    })
    const td = el.shadowRoot!.querySelector<HTMLElement>('td[data-col="code"]')!
    const input = enterEdit(el)
    input.value = 'abc'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    expect(td.querySelector('.edit-error'), '未知 trigger 不做即时校验').toBeNull()
    // 提交时仍校验（blur 语义）
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(td.querySelector('.edit-error')!.textContent).toBe('仅数字')
  })

  it('attribute JSON 通道 rules：columns attribute 声明（pattern 字符串形态）提交拦截', () => {
    const el = new OASTable()
    el.setAttribute('editable', '')
    el.setAttribute('row-key', 'name')
    el.setAttribute('data', JSON.stringify([{ name: '张三', code: 'A1' }]))
    el.setAttribute(
      'columns',
      JSON.stringify([
        { key: 'name', title: '姓名' },
        {
          key: 'code',
          title: '编码',
          editable: true,
          rules: [
            { required: true, message: '编码必填' },
            { pattern: '^[A-Z]\\d{3}$', message: '格式不对' },
          ],
        },
      ]),
    )
    document.body.appendChild(el)
    const td = el.shadowRoot!.querySelector<HTMLElement>('td[data-col="code"]')!
    td.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    const input = td.querySelector<HTMLInputElement>('input.cell-editor')!
    input.value = 'zz'
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(td.querySelector('input.cell-editor'), 'attribute JSON 规则同样拦截').toBeInstanceOf(HTMLInputElement)
    expect(td.querySelector('.edit-error')!.textContent).toBe('格式不对')
  })

  it('M3：子元素 <oas-table-column rules> attribute 通道生效；sorter attribute 给 devWarn', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const host = document.createElement('div')
    host.innerHTML =
      '<oas-table editable row-key="name" data=\'[{"name":"张三","code":"A1"}]\'>' +
      '<oas-table-column key="name" title="姓名"></oas-table-column>' +
      '<oas-table-column key="code" title="编码" editable rules=\'[{"required":true,"message":"编码必填"}]\'></oas-table-column>' +
      '<oas-table-column key="lv" title="等级" sortable sorter="byLevel"></oas-table-column>' +
      '</oas-table>'
    document.body.appendChild(host)
    const el = host.querySelector('oas-table')!
    const td = el.shadowRoot!.querySelector<HTMLElement>('td[data-col="code"]')!
    td.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    const input = td.querySelector<HTMLInputElement>('input.cell-editor')!
    input.value = ''
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(td.querySelector('.edit-error')!.textContent, '子元素通道 rules 生效').toBe('编码必填')
    // sorter attribute 误用 devWarn（一次性）
    expect(warnSpy.mock.calls.some((c) => String(c[0]).includes('sorter'))).toBe(true)
    warnSpy.mockRestore()
  })
})

function rulesMount(options: {
  rules?: unknown[]
  validate?: (v: string, row: Record<string, unknown>) => string | boolean | undefined
  type?: string
  data?: unknown[]
}): OASTable {
  const el = new OASTable()
  el.setAttribute('editable', '')
  el.setAttribute('row-key', 'name')
  el.setAttribute('data', JSON.stringify(options.data ?? [{ name: '张三', code: 'A1' }]))
  el.columns = [
    { key: 'name', title: '姓名' },
    {
      key: 'code',
      title: '编码',
      editable: true,
      ...(options.type ? { type: options.type } : {}),
      ...(options.rules ? { rules: options.rules } : {}),
      ...(options.validate ? { validate: options.validate } : {}),
    } as never,
  ]
  document.body.appendChild(el)
  return el
}

function enterEdit(el: OASTable, colKey = 'code'): HTMLInputElement {
  const td = el.shadowRoot!.querySelector<HTMLElement>(`td[data-col="${colKey}"]`)!
  td.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
  return td.querySelector<HTMLInputElement>('input.cell-editor')!
}

describe('OASTable rules（组件层）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('提交拦截：rules 失败不提交、保持编辑态、edit-error 可见 + data-invalid + oas-edit-invalid', () => {
    const el = rulesMount({ rules: [{ required: true, message: '编码必填' }] })
    let detail: { message?: string } | undefined
    el.addEventListener('oas-edit-invalid', (e: Event) => (detail = (e as CustomEvent).detail))
    const td = el.shadowRoot!.querySelector<HTMLElement>('td[data-col="code"]')!
    const input = enterEdit(el)
    input.value = ''
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(JSON.parse(el.getAttribute('data')!)[0].code).toBe('A1')
    expect(td.querySelector<HTMLInputElement>('input.cell-editor')).toBeInstanceOf(HTMLInputElement)
    expect(td.getAttribute('data-invalid')).toBe('true')
    expect(td.querySelector('.edit-error')!.textContent).toBe('编码必填')
    expect(detail?.message).toBe('编码必填')
  })

  it('rules 通过：正常提交退出编辑', () => {
    const el = rulesMount({ rules: [{ pattern: '^[A-Z]\\d$', message: '格式：大写字母+数字' }] })
    const td = el.shadowRoot!.querySelector<HTMLElement>('td[data-col="code"]')!
    const input = enterEdit(el)
    input.value = 'B2'
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(JSON.parse(el.getAttribute('data')!)[0].code).toBe('B2')
    expect(td.querySelector('input.cell-editor')).toBeNull()
  })

  it('I1 回归：rules[].pattern 为 RegExp 时正常拦截（setter 含函数检测须识别 RegExp）', () => {
    // 修复前：RegExp 不触发内存通道 → JSON.stringify 把 pattern 变 {} → new RegExp({}) 恒匹配
    // → 非法值 'b2' 也提交成功，该列规则永远失效
    const el = rulesMount({ rules: [{ pattern: /^[A-Z]\d$/, message: '大写字母+数字' }] })
    const td = el.shadowRoot!.querySelector<HTMLElement>('td[data-col="code"]')!
    const input = enterEdit(el)
    input.value = 'b2'
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(td.querySelector('input.cell-editor'), '小写值被 RegExp 拦截（保持编辑态）').toBeInstanceOf(HTMLInputElement)
    expect(td.querySelector('.edit-error')!.textContent).toBe('大写字母+数字')
    // 合法值（大写+数字）提交成功
    input.value = 'B2'
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(td.querySelector('input.cell-editor')).toBeNull()
    expect(JSON.parse(el.getAttribute('data')!)[0].code).toBe('B2')
  })

  it('validate 函数优先于 rules（validate 放行则提交，rules 不参与）', () => {
    const el = rulesMount({
      rules: [{ required: true, message: '必填' }],
      validate: () => '', // validate 放行一切
    })
    const td = el.shadowRoot!.querySelector<HTMLElement>('td[data-col="code"]')!
    const input = enterEdit(el)
    input.value = ''
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(td.querySelector('input.cell-editor'), 'validate 优先：rules 未参与，提交成功').toBeNull()
  })

  it('trigger=change：输入即校验（错误即时显示，修正即时清除），不阻断输入不提交', () => {
    const el = rulesMount({ rules: [{ pattern: '^\\d+$', message: '仅数字', trigger: 'change' }] })
    const td = el.shadowRoot!.querySelector<HTMLElement>('td[data-col="code"]')!
    const input = enterEdit(el)
    input.value = 'abc'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    expect(td.querySelector('.edit-error')!.textContent).toBe('仅数字')
    // I2：change 校验失败与提交通道同视觉——td data-invalid 同步置位（danger 底色 + 内环）
    expect(td.getAttribute('data-invalid')).toBe('true')
    // 修正：错误条与 data-invalid 即时全部清除（未提交，无「无文案但红底」的矛盾态）
    input.value = '9'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    expect(td.querySelector('.edit-error')).toBeNull()
    expect(td.hasAttribute('data-invalid')).toBe(false)
  })

  it('I2/IME：组词中途（composition 期间）不校验，compositionend 后按上屏值补校验', () => {
    const el = rulesMount({ rules: [{ pattern: '^\\d+$', message: '仅数字', trigger: 'change' }] })
    const td = el.shadowRoot!.querySelector<HTMLElement>('td[data-col="code"]')!
    const input = enterEdit(el)
    // 组词开始：拼音字母落进 value（必然不匹配数字规则）——不得误报
    input.dispatchEvent(new Event('compositionstart', { bubbles: true }))
    input.value = 'beijing123'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    expect(td.querySelector('.edit-error'), '组词中途不误报').toBeNull()
    expect(td.hasAttribute('data-invalid')).toBe(false)
    // 组词上屏：按最终值补校验一次（数字上屏 → 通过）
    input.value = '123'
    input.dispatchEvent(new Event('compositionend', { bubbles: true }))
    expect(td.querySelector('.edit-error')).toBeNull()
    expect(td.hasAttribute('data-invalid')).toBe(false)
    // 上屏值非法 → 补校验报错
    input.value = 'abc'
    input.dispatchEvent(new Event('compositionend', { bubbles: true }))
    expect(td.querySelector('.edit-error')!.textContent).toBe('仅数字')
    expect(td.getAttribute('data-invalid')).toBe('true')
  })

  it('I2/IME：input 事件携带 isComposing=true 时跳过（双保险路径）', () => {
    const el = rulesMount({ rules: [{ pattern: '^\\d+$', message: '仅数字', trigger: 'change' }] })
    const td = el.shadowRoot!.querySelector<HTMLElement>('td[data-col="code"]')!
    const input = enterEdit(el)
    input.value = 'xyz'
    const composingInput =
      typeof InputEvent === 'function'
        ? new InputEvent('input', { bubbles: true, isComposing: true })
        : new Event('input', { bubbles: true })
    input.dispatchEvent(composingInput)
    expect(td.querySelector('.edit-error'), 'isComposing 事件不触发校验').toBeNull()
  })

  it('I2：change 校验置位 data-invalid 后 Esc 取消编辑 → 红底残留清除', () => {
    const el = rulesMount({ rules: [{ pattern: '^\\d+$', message: '仅数字', trigger: 'change' }] })
    const td = el.shadowRoot!.querySelector<HTMLElement>('td[data-col="code"]')!
    const input = enterEdit(el)
    input.value = 'abc'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    expect(td.hasAttribute('data-invalid')).toBe(true)
    // Esc 取消：编辑态退出，invalid 标记不得残留（非编辑格不携带失败视觉）
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(td.hasAttribute('data-invalid')).toBe(false)
    expect(td.querySelector('.edit-error')).toBeNull()
    // 数据不变（取消非破坏）
    expect(JSON.parse(el.getAttribute('data')!)[0].code).toBe('A1')
  })

  it('缺省 trigger=blur：输入过程中不报错（提交/失焦时才校验）', () => {
    const el = rulesMount({ rules: [{ pattern: '^\\d+$', message: '仅数字' }] })
    const td = el.shadowRoot!.querySelector<HTMLElement>('td[data-col="code"]')!
    const input = enterEdit(el)
    input.value = 'abc'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    expect(td.querySelector('.edit-error')).toBeNull()
  })

  it('message 缺省走 i18n 文案（required 提交空值显示注册表文案）', () => {
    const el = rulesMount({ rules: [{ required: true }] })
    const td = el.shadowRoot!.querySelector<HTMLElement>('td[data-col="code"]')!
    const input = enterEdit(el)
    input.value = ''
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    const msg = td.querySelector('.edit-error')!.textContent ?? ''
    expect(msg, '显示了真实文案（非 key 原文）').toBe('该字段为必填项')
    expect(msg).not.toBe('required')
  })

  it('validate 与 rules 都缺席时 date 内置校验不受影响（分支回归）', () => {
    const el = rulesMount({ type: 'date', data: [{ name: '张三', code: '2024-01-15' }] })
    const td = el.shadowRoot!.querySelector<HTMLElement>('td[data-col="code"]')!
    const input = enterEdit(el)
    input.value = 'not-a-date'
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(td.getAttribute('data-invalid'), 'date 内置形态校验仍生效').toBe('true')
  })

  it('I-4 回归：旧格校验失败时不切格（不留孤儿编辑器），修正后才进入新格', () => {
    const el = rulesMount({})
    // 两列均可编辑（code 带 required 规则；name 无规则——切格目标）
    el.columns = [
      { key: 'name', title: '姓名', editable: true },
      { key: 'code', title: '编码', editable: true, rules: [{ required: true, message: '编码必填' }] },
    ]
    const tdA = el.shadowRoot!.querySelector<HTMLElement>('td[data-col="code"]')!
    const input = enterEdit(el)
    // 清空 → Enter 提交被 required 拦截（保持编辑态）
    input.value = ''
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(tdA.querySelector('.edit-error')!.textContent).toBe('编码必填')
    // 双击另一可编辑格（name 列）：提交失败 → 不得切格，旧格编辑器/错误条原样保留
    const tdB = el.shadowRoot!.querySelector<HTMLElement>('td[data-col="name"]')!
    tdB.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    expect(tdB.querySelector('input.cell-editor'), '校验失败不得切格（新格无编辑器）').toBeNull()
    expect(tdA.querySelector('input.cell-editor'), '旧格编辑器保留').toBeInstanceOf(HTMLInputElement)
    expect(tdA.querySelector('.edit-error')!.textContent, '旧格错误条保留').toBe('编码必填')
    // 修正旧格 → 提交成功 → 再双击新格可正常进入
    const retry = tdA.querySelector<HTMLInputElement>('input.cell-editor')!
    retry.value = 'B2'
    retry.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    // 提交成功触发非受控回写重渲染（旧 td 引用已脱离文档，必须重查）
    expect(el.shadowRoot!.querySelector('td[data-col="code"] input.cell-editor'), '修正后退出编辑').toBeNull()
    const tdB2 = el.shadowRoot!.querySelector<HTMLElement>('td[data-col="name"]')!
    tdB2.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    expect(tdB2.querySelector('input.cell-editor'), '提交成功后切格正常').toBeInstanceOf(HTMLInputElement)
  })

  it('M-3：columns property 通道识别 cross-realm RegExp（不遭 JSON 序列化摧毁）', () => {
    const crossRe = vm.runInNewContext('/^\\d+$/') as RegExp
    const el = rulesMount({})
    el.columns = [
      { key: 'name', title: '姓名' },
      { key: 'code', title: '编码', editable: true, rules: [{ pattern: crossRe, message: '仅数字' }] },
    ]
    const back = (el.columns as { rules?: { pattern?: unknown }[] }[])[1]!.rules![0]!.pattern
    expect(Object.prototype.toString.call(back), 'pattern 以 RegExp 形态存活（未被 JSON 化成 {}）').toBe(
      '[object RegExp]',
    )
  })

  it('M-7：多级表头子列里的字符串 sorter 同样 devWarn（与 I1 递归检测同口径）', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const el = rulesMount({})
    el.columns = [
      { key: 'name', title: '姓名' },
      {
        key: 'grp',
        title: '分组',
        children: [{ key: 'code', title: '编码', sorter: 'byLength' as unknown as undefined }],
      },
    ]
    expect(
      warnSpy.mock.calls.some((c) => String(c[0]).includes('sorter')),
      '子列字符串 sorter 触发 devWarn',
    ).toBe(true)
    warnSpy.mockRestore()
  })
})
