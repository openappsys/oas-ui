// 复核回归：form——历史缺陷固化断言。

import { test, expect } from '@playwright/test'
import { up } from './helpers'

test('form-item label 点击聚焦 oas-input 的 shadow 内 input（focus 委托链）', async ({ page }) => {
  await page.goto('/components/form.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-form-item[label] oas-input')
  // 限定到基础用法 demo 块（页面后续新增 demo 的 form-item 也在首位竞争）
  const item = page.locator('#form-grid oas-form-item[label]').first()
  await item.locator('[part="label"]').click()
  // label→控件 focus 委托在 click 处理器内同步完成，立即读取
  const r = await page.evaluate(() => {
    const item = document.querySelector<HTMLElement>('#form-grid oas-form-item[label]')!
    const control = item.querySelector('oas-input')
    const inner = control?.shadowRoot?.activeElement
    return {
      hostFocused: document.activeElement === control,
      innerTag: inner?.tagName ?? null,
      sameAsInput: inner === control?.shadowRoot?.querySelector('input'),
    }
  })
  expect(r.hostFocused).toBe(true)
  expect(r.innerTag).toBe('INPUT')
  expect(r.sameAsInput).toBe(true)
})

test('form inline：表单项水平排列（同一行）、label 在控件左侧、空提交必填错误在控件下方', async ({ page }) => {
  // 曾现风险：inline 仅声明属性但无视觉效果（form 未切 flex / form-item 未感知行内）
  await page.goto('/components/form.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-form[inline] oas-form-item oas-input')
  const r = await page.evaluate(() => {
    const form = document.querySelector('#form-inline-login')!
    const formEl = form.shadowRoot!.querySelector('form')!
    const items = [...form.querySelectorAll('oas-form-item')].filter((i) => i.querySelector('oas-input, oas-select'))
    const first = items[0]!
    const second = items[1]!
    const a = first.getBoundingClientRect()
    const b = second.getBoundingClientRect()
    const labelBox = first.shadowRoot!.querySelector<HTMLElement>('[part="label"]')!.getBoundingClientRect()
    const controlBox = first.querySelector<HTMLElement>('oas-input')!.getBoundingClientRect()
    return {
      flex: getComputedStyle(formEl).display,
      wrap: getComputedStyle(formEl).flexWrap,
      sameRow: Math.abs(a.top - b.top) < 4 && b.left > a.right,
      labelLeftOfControl: labelBox.right <= controlBox.left + 1,
      labelWidth: first.shadowRoot!.querySelector<HTMLElement>('[part="label"]')!.getBoundingClientRect().width,
    }
  })
  expect(r.flex).toBe('flex')
  expect(r.wrap).toBe('wrap')
  expect(r.sameRow).toBe(true)
  expect(r.labelLeftOfControl).toBe(true)
  expect(r.labelWidth).toBeLessThan(96) // label-width 自动：不加固定 96px 列宽

  // 空表单提交 → 必填错误写入 form-item 错误位（控件下方红字）
  await page.locator('#form-inline-login oas-form-item:last-child oas-button').click()
  await page.waitForFunction(() => {
    const item = document.querySelector('#form-inline-login oas-form-item')
    const err = item?.shadowRoot?.querySelector<HTMLElement>('[part="error"]')
    return err != null && !err.hidden && (err.textContent?.length ?? 0) > 0
  })
  const err = await page.evaluate(() => {
    const item = document.querySelector('#form-inline-login oas-form-item')!
    const err = item.shadowRoot!.querySelector<HTMLElement>('[part="error"]')!
    const input = item.querySelector('oas-input')!.getBoundingClientRect()
    const errBox = err.getBoundingClientRect()
    return {
      text: err.textContent,
      belowInput: errBox.top >= input.bottom - 1,
      labelLeftOfInput:
        item.shadowRoot!.querySelector<HTMLElement>('[part="label"]')!.getBoundingClientRect().right <= input.left + 1,
    }
  })
  expect(err.text).toContain('请输入用户名')
  expect(err.belowInput).toBe(true)
  expect(err.labelLeftOfInput).toBe(true)
})

// ---- P2 批次：表级 size / colon / help / status-icon / validate-messages ----

test('form 表级 size：下发 data-form-size 且字段 data-size 镜像；冒号开关 data-colon 即时翻转', async ({ page }) => {
  await page.goto('/components/form.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#form-size-colon oas-checkbox, #form-size-colon oas-input')
  const r1 = await page.evaluate(() => {
    const form = document.getElementById('form-size-colon')!
    const bio = form.querySelector('oas-textarea[name="sc-bio"]')!
    const cbA = form.querySelector('oas-checkbox[name="sc-a"]')!
    const cbB = form.querySelector('oas-checkbox[name="sc-b"]')!
    return {
      bioFormSize: bio.getAttribute('data-form-size'),
      bioSize: bio.getAttribute('data-size'),
      cbAFormSize: cbA.getAttribute('data-form-size'),
      cbASize: cbA.getAttribute('data-size'),
      cbBFormSize: cbB.getAttribute('data-form-size'),
      cbBSize: cbB.getAttribute('data-size'),
    }
  })
  // 表级 large 下发：已接通道的组件拿 large 并镜像 data-size；自身 size=medium 优先于表级
  expect(r1.bioFormSize).toBe('large')
  expect(r1.bioSize).toBe('large')
  expect(r1.cbAFormSize).toBe('large')
  expect(r1.cbASize).toBe('large')
  expect(r1.cbBFormSize).toBe(null)
  expect(r1.cbBSize).toBe('medium')
  // colon 开关：点击后 form-item data-colon 翻转
  const r2 = await page.evaluate(() => {
    const form = document.getElementById('form-size-colon')!
    const item = form.querySelector('oas-form-item')!
    const before = item.hasAttribute('data-colon')
    form.removeAttribute('colon')
    const afterRemove = item.hasAttribute('data-colon')
    form.setAttribute('colon', '')
    const afterSet = item.hasAttribute('data-colon')
    return { before, afterRemove, afterSet }
  })
  expect(r2.before).toBe(true)
  expect(r2.afterRemove).toBe(false)
  expect(r2.afterSet).toBe(true)
})

test('form help + status-icon：帮助文案常驻，提交失败后 danger 图标可见、修正后隐藏', async ({ page }) => {
  await page.goto('/components/form.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#form-help-icon oas-form-item oas-input')
  // 提交空表单：错误文本 + 状态图标出现，help 仍在
  await page.locator('#form-help-icon oas-button[type="primary"]').click()
  await page.waitForFunction(() => {
    const item = document.querySelector('#form-help-icon oas-form-item')!
    const icon = item.shadowRoot!.querySelector('[part="status-icon"]')!
    return icon.hasAttribute('hidden') === false
  })
  const r1 = await page.evaluate(() => {
    const item = document.querySelector('#form-help-icon oas-form-item')!
    const icon = item.shadowRoot!.querySelector<HTMLElement>('[part="status-icon"]')!
    const help = item.shadowRoot!.querySelector<HTMLElement>('[part="help"]')!
    const err = item.shadowRoot!.querySelector<HTMLElement>('[part="error"]')!
    return {
      iconVisible: !icon.hasAttribute('hidden'),
      hasSvg: icon.querySelector('svg') != null,
      helpVisible: !help.hasAttribute('hidden'),
      helpText: help.textContent,
      errText: item.shadowRoot!.querySelector('.error-msg')!.textContent,
    }
  })
  expect(r1.iconVisible).toBe(true)
  expect(r1.hasSvg).toBe(true)
  expect(r1.helpVisible).toBe(true)
  expect(r1.helpText).toBe('用于接收登录验证码')
  expect(r1.errText).toBe('请输入邮箱')
  // 修正后重新提交：图标随错误一起隐藏
  await page.evaluate(() => {
    const input = document.querySelector('#form-help-icon oas-input')!
    input.setAttribute('value', 'user@example.com')
  })
  await page.locator('#form-help-icon oas-button[type="primary"]').click()
  await page.waitForFunction(() => {
    const item = document.querySelector('#form-help-icon oas-form-item')!
    const icon = item.shadowRoot!.querySelector('[part="status-icon"]')!
    return icon.hasAttribute('hidden') === true
  })
})

test('form validate-messages：property 模板覆盖 locale 默认错误文案（可见反馈）', async ({ page }) => {
  await page.goto('/components/form.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#form-vmessages oas-form-item oas-input')
  await page.locator('#form-vmessages oas-button[type="primary"]').click()
  await page.waitForFunction(() => {
    const item = document.querySelector('#form-vmessages oas-form-item')!
    return item.shadowRoot!.querySelector('[part="error"]')!.hasAttribute('hidden') === false
  })
  const msg = await page.evaluate(() => {
    const item = document.querySelector('#form-vmessages oas-form-item')!
    return item.shadowRoot!.querySelector('.error-msg')!.textContent
  })
  expect(msg, 'validate-messages.required 模板应覆盖 locale 默认').toBe('用户名不能为空')
})

// ---- D10 批次：嵌套 name 路径 + oas-form-list 动态字段组 ----

test('form 嵌套 name 路径：输入后提交 values 组装嵌套对象（demo 可见回显）', async ({ page }) => {
  await page.goto('/components/form.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#form-nested oas-input')
  const city = page.locator('#form-nested oas-input[name="profile.city"] input')
  await city.scrollIntoViewIfNeeded()
  await city.fill('杭州')
  const name = page.locator('#form-nested oas-input[name="name"] input')
  await name.fill('张三')
  await page.locator('#form-nested oas-button[type="primary"]').click()
  await page.waitForFunction(() => (document.getElementById('form-nested-output')?.textContent?.length ?? 0) > 0)
  const out = await page.evaluate(() => document.getElementById('form-nested-output')!.textContent)
  expect(out, '提交回显应为嵌套 JSON').toContain('"profile":{"city":"杭州"}')
  expect(out).toContain('"name":"张三"')
})

test('form-list 动态字段组：add/remove 真实点击，行值随行保留、删除后重新编号、提交嵌套数组', async ({ page }) => {
  await page.goto('/components/form.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#form-list-demo-list')
  const list = page.locator('#form-list-demo-list')
  // min=1：初始 1 行；添加到 2 行
  expect(await list.locator('[data-oas-form-list-item]').count()).toBe(1)
  await list.locator('[part="add"]').click()
  await page.waitForFunction(
    () => document.querySelectorAll('#form-list-demo-list [data-oas-form-list-item]').length === 2,
  )
  // 两行分别填写（行内字段 name 已被索引化为 members.N.*）
  await page.locator('#form-list-demo-list oas-input[name="members.0.name"] input').fill('张三')
  await page.locator('#form-list-demo-list oas-input[name="members.0.role"] input').fill('本人')
  await page.locator('#form-list-demo-list oas-input[name="members.1.name"] input').fill('李四')
  // 提交 → 嵌套数组回显（可见反馈）
  await page.locator('#form-list-demo oas-button[type="primary"]').click()
  await page.waitForFunction(() => (document.getElementById('form-list-output')?.textContent ?? '').includes('members'))
  let out = await page.evaluate(() => document.getElementById('form-list-output')!.textContent)
  expect(out).toContain('"members":[{"name":"张三","role":"本人"},{"name":"李四","role":""}]')
  // 删除第一行：剩余行重编号，值随行保留（李四从 members.1 变 members.0）
  await list.locator('[part="remove"]').first().click()
  await page.waitForFunction(() =>
    (document.getElementById('form-list-output')?.textContent ?? '').includes('oas-remove'),
  )
  expect(await list.locator('[data-oas-form-list-item]').count()).toBe(1)
  const remainingName = page.locator('#form-list-demo-list oas-input[name="members.0.name"] input')
  expect(await remainingName.inputValue(), '删除后剩余行的值应保留且重新编号').toBe('李四')
  // 再提交：members 数组只剩原第二行
  await page.locator('#form-list-demo oas-button[type="primary"]').click()
  await page.waitForFunction(() =>
    (document.getElementById('form-list-output')?.textContent ?? '').startsWith('oas-submit'),
  )
  out = await page.evaluate(() => document.getElementById('form-list-output')!.textContent)
  expect(out).toContain('"members":[{"name":"李四","role":""}]')
})

test('form 内置 phone/email 规则：空提交必填拦截、非法值 locale 默认文案、改对即清、合法提交回显（demo 真实交互）', async ({
  page,
}) => {
  await page.goto('/components/form.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#form-phone-email oas-input')
  const out = () => page.evaluate(() => document.getElementById('form-phone-email-output')?.textContent ?? '')
  // 字段后紧随的兄弟节点是错误 div 时返回其文本，否则 null（清除后下一兄弟是后续字段，不能按 null 判）
  const errText = (name: string) =>
    page.evaluate((n) => {
      const next = document.querySelector(`#form-phone-email oas-input[name="${n}"]`)?.nextElementSibling
      return next?.classList.contains('error-text') ? next.textContent : null
    }, name)

  // 空提交：phone 的 required 字段级文案拦截；mail 非 required 空值跳过（不进错误载荷）
  await page.locator('#form-phone-email oas-button[type="primary"]').click()
  await page.waitForFunction(() =>
    (document.getElementById('form-phone-email-output')?.textContent ?? '').startsWith('oas-validate-fail'),
  )
  expect(await out()).toContain('请输入手机号')
  expect(await out(), 'mail 空值应跳过 email 预设（非 required）').not.toContain('mail')

  // 非法手机号（12 开头非号段）：报 locale 默认 phone 文案（无字段级 message 覆盖）
  await page.locator('#form-phone-email oas-input[name="phone"] input').fill('12345678901')
  await page.waitForFunction(() => {
    const next = document.querySelector('#form-phone-email oas-input[name="phone"]')?.nextElementSibling
    return next?.classList.contains('error-text') === true && next.textContent === '手机号格式不正确'
  })
  // 非法邮箱（缺 TLD）：报 locale 默认 email 文案
  await page.locator('#form-phone-email oas-input[name="mail"] input').fill('a@b')
  await page.waitForFunction(() => {
    const next = document.querySelector('#form-phone-email oas-input[name="mail"]')?.nextElementSibling
    return next?.classList.contains('error-text') === true && next.textContent === '邮箱格式不正确'
  })

  // 改对即清（默认 input 档实时复校），提交通过并回显 values
  await page.locator('#form-phone-email oas-input[name="phone"] input').fill('13800001111')
  await page.waitForFunction(() => {
    const next = document.querySelector('#form-phone-email oas-input[name="phone"]')?.nextElementSibling
    return next?.classList.contains('error-text') !== true
  })
  await page.locator('#form-phone-email oas-input[name="mail"] input').fill('a@b.co')
  await page.waitForFunction(() => {
    const next = document.querySelector('#form-phone-email oas-input[name="mail"]')?.nextElementSibling
    return next?.classList.contains('error-text') !== true
  })
  await page.locator('#form-phone-email oas-button[type="primary"]').click()
  await page.waitForFunction(() =>
    (document.getElementById('form-phone-email-output')?.textContent ?? '').startsWith('oas-submit'),
  )
  expect(await out()).toContain('"phone":"13800001111"')
  expect(await out()).toContain('"mail":"a@b.co"')
  expect(await errText('phone')).toBeNull()
})

test('form 两段式提交：校验失败 → 修正 → 再提交应派发 oas-submit（弹窗包裹 + 真实指针点击）', async ({ page }) => {
  await page.goto('/components/form.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(
    () => customElements.get('oas-form') != null && customElements.get('oas-modal') != null,
    null,
    {
      timeout: 15000,
    },
  )
  await page.evaluate(() => {
    const modal = document.createElement('oas-modal')
    modal.setAttribute('data-testid', 'qa-2stage-modal')
    modal.setAttribute('no-footer', '')
    const form = document.createElement('oas-form') as HTMLElement & { submit(): void }
    form.id = 'qa-2stage-form'
    form.setAttribute('rules', JSON.stringify({ name: [{ required: true, message: '名称必填' }] }))
    const input = document.createElement('oas-input')
    input.setAttribute('name', 'name')
    input.setAttribute('data-testid', 'qa-2stage-name')
    input.setAttribute('value', '数码')
    form.appendChild(input)
    const btn = document.createElement('oas-button')
    btn.setAttribute('type', 'primary')
    btn.setAttribute('data-testid', 'qa-2stage-save')
    btn.textContent = '保存'
    // 走公开 API（oas-click → form.submit()）；真实指针点击能否命中即本用例的校验点
    btn.addEventListener('oas-click', () => form.submit())
    form.appendChild(btn)
    modal.appendChild(form)
    document.body.appendChild(modal)

    const out: string[] = []
    ;(window as unknown as { __qa2stage: string[] }).__qa2stage = out
    form.addEventListener('oas-submit', () => {
      out.push('submit')
      modal.removeAttribute('visible')
    })
    form.addEventListener('oas-validate-fail', () => out.push('fail'))
    modal.setAttribute('visible', '')
  })
  // 后续 fill 自带 actionability 等待（弹窗内控件可见可编辑后才填写），无需固定等待

  // 第一段：清空名称 → 真实点击保存 → 校验失败（错误文案出现）
  await page.getByTestId('qa-2stage-name').locator('input').fill('')
  await page.getByTestId('qa-2stage-save').click()
  await expect(page.locator('#qa-2stage-form .error-text')).toContainText('名称必填')

  // 第二段：填入合法值 → 真实点击保存 → oas-submit 派发、宿主关闭弹窗
  await page.getByTestId('qa-2stage-name').locator('input').fill('影音')
  await page.getByTestId('qa-2stage-save').click()
  // 提交完成的真实信号：事件桩已记录 submit（派发与关闭同一同步链）
  await expect
    .poll(
      () => page.evaluate(() => (window as unknown as { __qa2stage: string[] }).__qa2stage.join(',')),
      '修正后再提交应派发 oas-submit',
    )
    .toContain('submit')
  const events = await page.evaluate(() => (window as unknown as { __qa2stage: string[] }).__qa2stage.join(','))
  expect(events, '修正后再提交应派发 oas-submit').toContain('submit')
  await expect(page.getByTestId('qa-2stage-modal')).not.toHaveAttribute('visible', '')
})

// 错误文案在 form-item shadow、控件在 light DOM：aria-describedby 的 IDREF 跨 shadow 不生效，
// 因此走 ElementInternals.ariaDescribedByElements 直接引用节点（role=alert 仍保留）。
test('form-item 错误文案经 ElementInternals 关联到控件（可清除）', async ({ page, browserName }) => {
  await page.goto('/components/form.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => !!customElements.get('oas-input'))
  const r = await page.evaluate(async () => {
    const item = document.createElement('oas-form-item') as HTMLElement & {
      setError(message: string | null): void
    }
    const input = document.createElement('oas-input')
    item.appendChild(input)
    document.body.appendChild(item)
    await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res(null))))
    item.setError('请填写姓名')
    const internals = (input as unknown as { internals_?: ElementInternals }).internals_
    const refs = internals?.ariaDescribedByElements ?? []
    const error = item.shadowRoot!.querySelector<HTMLElement>('[part="error"]')!
    const out = {
      supported: !!internals && 'ariaDescribedByElements' in internals,
      count: refs.length,
      isError: refs[0] === error,
      linked: refs.length === 1 && refs[0] === error,
      role: error.getAttribute('role'),
      hidden: error.hidden,
    }
    item.setError(null)
    const cleared = (internals?.ariaDescribedByElements ?? []).length
    item.remove()
    return { ...out, cleared }
  })
  if (browserName === 'webkit') {
    if (r.linked) {
      expect(r.supported, '当前浏览器应支持 ariaDescribedByElements').toBe(true)
      expect(r.count, '错误时应关联 1 个错误节点').toBe(1)
      expect(r.isError, '关联目标必须是 form-item 的 error 节点').toBe(true)
    } else {
      // WebKit 对跨 shadow 的 ElementInternals 引用返回空数组：正确行为是回退到 role=alert
      expect(r.role, '不支持跨 shadow 关联时用 role=alert 兜底').toBe('alert')
    }
  } else {
    // Chromium / Firefox：必须真的建立关联，不能把 role=alert 当成实现成功的借口
    expect(r.supported, '当前浏览器应支持 ariaDescribedByElements').toBe(true)
    expect(r.count, '错误时应关联 1 个错误节点').toBe(1)
    expect(r.isError, '关联目标必须是 form-item 的 error 节点').toBe(true)
  }
  expect(r.hidden, '错误节点可见').toBe(false)
  expect(r.cleared, '清除后解除关联').toBe(0)
})
