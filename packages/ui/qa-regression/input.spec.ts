// 复核回归：input——历史缺陷固化断言。

import { test, expect } from '@playwright/test'
import { realClick, up } from './helpers'

test('input addon 属性在 Vue demo 中存活并渲染', async ({ page }) => {
  await page.goto('/components/input.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-input[addon-before]')
  const attrs = await page.evaluate(() =>
    [...document.querySelectorAll('oas-input')].map((el) => el.getAttribute('addon-before')),
  )
  expect(attrs.some((v) => v !== null)).toBe(true)
  const r = await page.evaluate(() => {
    const el = document.querySelector('oas-input[addon-before]')!
    return el.shadowRoot?.querySelector('[part="prepend"]')?.textContent ?? null
  })
  expect(r).toBe('http://')
})

test('input 内嵌前后缀 slot：空 slot 无 data-slot-*、动态增删同步（flatten fallback 恒真 bug 回归）', async ({
  page,
}) => {
  await page.goto('/components/input.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-input')
  const r = await page.evaluate(async () => {
    const el = document.createElement('oas-input')
    el.setAttribute('placeholder', 'reg-slot')
    document.body.appendChild(el)
    await new Promise((res) => setTimeout(res, 200))
    const shadow = el.shadowRoot!
    const basePadding = getComputedStyle(shadow.querySelector('input')!).paddingRight
    const q = (sel: string) => shadow.querySelector<HTMLElement>(sel)!
    const empty = {
      dataSlotPrefix: el.hasAttribute('data-slot-prefix'),
      dataSlotSuffix: el.hasAttribute('data-slot-suffix'),
      prefixHidden: q('[part="prefix"]').hidden,
      suffixHidden: q('[part="suffix"]').hidden,
    }
    const sp = document.createElement('span')
    sp.textContent = 'S'
    sp.setAttribute('slot', 'suffix')
    el.appendChild(sp)
    await new Promise((res) => setTimeout(res, 200))
    const withSuffix = {
      dataSlotSuffix: el.hasAttribute('data-slot-suffix'),
      suffixHidden: q('[part="suffix"]').hidden,
      paddingRight: getComputedStyle(q('input')).paddingRight,
    }
    el.removeChild(sp)
    await new Promise((res) => setTimeout(res, 200))
    const afterRemove = {
      dataSlotSuffix: el.hasAttribute('data-slot-suffix'),
      suffixHidden: q('[part="suffix"]').hidden,
      paddingRight: getComputedStyle(q('input')).paddingRight,
    }
    el.remove()
    return { basePadding, empty, withSuffix, afterRemove }
  })
  expect(r.empty.dataSlotPrefix).toBe(false)
  expect(r.empty.dataSlotSuffix).toBe(false)
  expect(r.empty.prefixHidden).toBe(true)
  expect(r.empty.suffixHidden).toBe(true)
  expect(r.withSuffix.dataSlotSuffix).toBe(true)
  expect(r.withSuffix.suffixHidden).toBe(false)
  expect(r.withSuffix.paddingRight).not.toBe(r.basePadding)
  expect(r.afterRemove.dataSlotSuffix).toBe(false)
  expect(r.afterRemove.suffixHidden).toBe(true)
  expect(r.afterRemove.paddingRight).toBe(r.basePadding)
})

test('input prefix-text 属性在 Vue demo 中存活并渲染（覆盖 DOM 内建 prefix 冲突回归）', async ({ page }) => {
  await page.goto('/components/input.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-input[prefix-text]')
  const r = await page.evaluate(() => {
    const el = document.querySelector('oas-input[prefix-text]')!
    return {
      prefixTextAttr: el.getAttribute('prefix-text'),
      affixText: el.shadowRoot?.querySelector('[part="prefix"]')?.textContent?.trim() ?? '',
      affixHidden: el.shadowRoot?.querySelector('[part="prefix"]')?.hasAttribute('hidden') ?? null,
    }
  })
  expect(r.prefixTextAttr).toBe('$')
  expect(r.affixText).toBe('$')
  expect(r.affixHidden).toBe(false)
})

test('input addon 分发自包含控件（oas-button）：托盘退化为贴合容器 + 外角合并（真机量测回归）', async ({ page }) => {
  await page.goto('/components/input.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-input')
  await up(page, '#input-search-btn')
  const m = await page.evaluate(async () => {
    const btn = document.querySelector('#input-search-btn') as HTMLElement & { shadowRoot: ShadowRoot }
    const host = btn.closest('oas-input') as HTMLElement & { shadowRoot: ShadowRoot }
    // 等 slot 分发 + slotchange 后的 syncAddons 打下标记
    for (
      let i = 0;
      i < 60 && !host.shadowRoot.querySelector('[part="append"]')?.hasAttribute('data-addon-control');
      i++
    ) {
      await new Promise((r) => setTimeout(r, 50))
    }
    const root = host.shadowRoot
    const tray = root.querySelector('[part="append"]') as HTMLElement
    const inner = root.querySelector('input')!
    const innerBtn = btn.shadowRoot.querySelector('button') as HTMLElement
    const tcs = getComputedStyle(tray)
    const bcs = getComputedStyle(innerBtn)
    const tr = tray.getBoundingClientRect()
    const ir = inner.getBoundingClientRect()
    const br = innerBtn.getBoundingClientRect()
    return {
      control: tray.hasAttribute('data-addon-control'),
      padding: `${tcs.paddingLeft}/${tcs.paddingRight}`,
      bg: tcs.backgroundColor,
      border: `${tcs.borderTopWidth}/${tcs.borderRightWidth}/${tcs.borderBottomWidth}/${tcs.borderLeftWidth}`,
      trayW: +tr.width.toFixed(1),
      trayH: +tr.height.toFixed(1),
      btnW: +br.width.toFixed(1),
      inputH: +ir.height.toFixed(1),
      dy: +(tr.top - ir.top).toFixed(1),
      seam: +(ir.right - tr.left).toFixed(1),
      radius: `${bcs.borderTopLeftRadius} ${bcs.borderTopRightRadius} ${bcs.borderBottomRightRadius} ${bcs.borderBottomLeftRadius}`,
    }
  })
  expect(m.control, '托盘应识别自包含控件').toBe(true)
  expect(m.padding, '文本 addon 的内边距归零（消除 12px 灰带）').toBe('0px/0px')
  expect(m.bg, '灰底去除').toBe('rgba(0, 0, 0, 0)')
  expect(m.border, '托盘自身描边去除（避免灰框与双线）').toBe('0px/0px/0px/0px')
  expect(m.trayW, '托盘宽度等于按钮宽度').toBe(m.btnW)
  expect(m.trayH, '托盘高度与输入框同高').toBe(m.inputH)
  expect(m.dy, '托盘与输入框上下对齐（无 1px 台阶）').toBe(0)
  expect(m.seam, '相邻边 -1px 重叠合并为单线').toBe(1)
  expect(m.radius, '按钮外角与托盘合并（0 6px 6px 0）').toBe('0px 6px 6px 0px')

  // 贴合形态不改交互：真实点击 addon 内按钮，demo 输出区出现可见反馈
  await page.locator('#input-search-btn').click()
  await expect(page.locator('#input-search-output')).toHaveText('触发搜索')
})

// ---- 能力缺口 P1：loading 加载态 ----

test('input loading：spinner 显示 + 清除按钮让位 + 输入不禁用，退出后恢复', async ({ page }) => {
  await page.goto('/components/input.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#input-loading')
  const read = () =>
    page.evaluate(() => {
      const el = document.querySelector('#input-loading') as HTMLElement
      const root = el.shadowRoot!
      const spinner = root.querySelector<HTMLElement>('.spinner')!
      const clear = root.querySelector<HTMLButtonElement>('.clear-btn')!
      const input = root.querySelector<HTMLInputElement>('input')!
      return {
        busy: el.getAttribute('aria-busy'),
        spinnerHidden: spinner.hidden,
        clearHidden: clear.hidden,
        disabled: input.disabled,
        value: input.value,
      }
    })
  // 初始 loading：spinner 在、clear 让位、aria-busy、输入不禁用
  const initial = await read()
  expect(initial.busy).toBe('true')
  expect(initial.spinnerHidden).toBe(false)
  expect(initial.clearHidden).toBe(true)
  expect(initial.disabled).toBe(false)
  // loading 期间仍可输入（不禁用）
  await page.evaluate(() => {
    const el = document.querySelector('#input-loading') as HTMLElement
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('input')!
    input.value = 'abc'
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  // 切换按钮退出 loading：clear 恢复、spinner 隐藏、aria-busy 移除（宿主属性零残留）
  await page.locator('#btn-input-loading').click()
  await expect.poll(read).toStrictEqual({
    busy: null,
    spinnerHidden: true,
    clearHidden: false,
    disabled: false,
    value: 'abc',
  })
})

// ---- 能力缺口 P2：hint 提示文案 / clear-icon 插槽 / min-max-step 透传 ----

test('input hint：常驻提示 + aria-describedby 关联内层 input + 与校验错误独立', async ({ page }) => {
  await page.goto('/components/input.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#input-hint-error')
  const read = () =>
    page.evaluate(() => {
      const el = document.querySelector('#input-hint-error') as HTMLElement
      const root = el.shadowRoot!
      const hint = root.querySelector<HTMLElement>('[part="hint"]')!
      const inner = root.querySelector<HTMLInputElement>('input')!
      return {
        text: hint.textContent,
        hidden: hint.hidden,
        id: hint.id,
        describedBy: inner.getAttribute('aria-describedby'),
        invalid: inner.getAttribute('aria-invalid'),
      }
    })
  const before = await read()
  expect(before.text, 'hint 文案渲染').toBe('格式：YYYY-MM-DD')
  expect(before.hidden, 'hint 可见').toBe(false)
  expect(before.id, 'hint 元素有 id').not.toBe('')
  expect(before.describedBy, 'aria-describedby 关联 hint').toBe(before.id)
  expect(before.invalid, '正常态无 aria-invalid').toBeNull()

  // 真实点击切换校验错误：错误边框出现（aria-invalid），hint 与其关联独立保留
  await page.locator('#btn-input-hint-error').scrollIntoViewIfNeeded()
  await page.locator('#btn-input-hint-error').click()
  await expect.poll(read).toMatchObject({ hidden: false, invalid: 'true' })
  const after = await read()
  expect(after.text, '错误态下 hint 文案保留').toBe('格式：YYYY-MM-DD')
  expect(after.describedBy, '错误态下 aria-describedby 仍指向 hint').toBe(after.id)
  await expect(page.locator('#input-hint-output')).toHaveText('校验错误态；aria-describedby=oas-input-hint')
})

test('input clear-icon 插槽：自定义图标分发替换内置 fallback + 真实点击清空', async ({ page }) => {
  await page.goto('/components/input.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#input-clear-icon-custom')
  const r = await page.evaluate(() => {
    const custom = document.querySelector('#input-clear-icon-custom') as HTMLElement
    const dflt = document.querySelector('#input-clear-icon-default') as HTMLElement
    const cslot = custom.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="clear-icon"]')!
    const dslot = dflt.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="clear-icon"]')!
    return {
      assigned: cslot.assignedElements().map((n) => n.tagName),
      defaultHasFallbackSvg: dslot.querySelector('svg') !== null,
    }
  })
  expect(r.assigned, '自定义图标经 slot 分发').toEqual(['OAS-ICON'])
  expect(r.defaultHasFallbackSvg, '默认输入框保留内置 fallback 图标').toBe(true)

  // 真实鼠标点击清除钮 → 值清空（自定义图标不影响清除链路）
  await realClick(page, '#input-clear-icon-custom', '.clear-btn')
  await expect(page.locator('#input-clear-icon-custom input')).toHaveValue('')
})

test('input min/max/step（number 类型）透传内层原生 input', async ({ page }) => {
  await page.goto('/components/input.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#input-number-range')
  const r = await page.evaluate(() => {
    const inner = (
      document.querySelector('#input-number-range') as HTMLElement & { shadowRoot: ShadowRoot }
    ).shadowRoot.querySelector<HTMLInputElement>('input')!
    return {
      type: inner.type,
      min: inner.getAttribute('min'),
      max: inner.getAttribute('max'),
      step: inner.getAttribute('step'),
    }
  })
  expect(r).toEqual({ type: 'number', min: '0', max: '10', step: '2' })
  await expect(page.locator('#input-number-range-output')).toHaveText('原生透传：min=0 max=10 step=2')
})

// ---- 能力缺口 D7：mask 输入掩码 ----

test('input mask：真实键入序列自动跳字面量、非法字符过滤、光标保持；mask-raw 输出回显可见', async ({ page }) => {
  await page.goto('/components/input.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#input-mask')
  const maskHost = page.locator('#input-mask')
  await maskHost.scrollIntoViewIfNeeded()
  // 真实键盘键入：数字 + 非法字母混排 → 只收数字、字面量自动插入
  await maskHost.locator('input').click()
  await page.keyboard.type('12a34')
  await expect(maskHost.locator('input')).toHaveValue('123-4')
  // 光标保持在显示值末尾（跳过字面量后落位正确）
  const caret = await maskHost.locator('input').evaluate((el: HTMLInputElement) => el.selectionStart)
  expect(caret).toBe(5)
  // mask-raw 输入框：同一键入序列提交原始序列（无格式）
  const rawHost = page.locator('#input-mask-raw')
  await rawHost.locator('input').click()
  await page.keyboard.type('1234')
  await expect(rawHost.locator('input')).toHaveValue('123-4')
  // 事件反馈输出可见：mask-raw 提交的是去格式化原始序列
  await expect(page.locator('#input-mask-output')).toContainText('mask-raw')
  await expect(page.locator('#input-mask-output')).toContainText('1234')
  // 真实退格：删可编辑位字符、字面量按渐进规则回退（不会被删穿）
  await page.keyboard.press('Backspace')
  await expect(rawHost.locator('input')).toHaveValue('123')
  await page.keyboard.press('Backspace')
  await expect(rawHost.locator('input')).toHaveValue('12')
})

test('input 公开 value property：宿主程序性读当前值 / 写值即时回写（不再需事件自存 state 或穿透 shadow）', async ({
  page,
}) => {
  await page.goto('/components/input.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-input')
  const r = await page.evaluate(async () => {
    const el = document.createElement('oas-input') as HTMLElement & { value: string }
    document.body.appendChild(el)
    await new Promise((res) => setTimeout(res, 200))
    const inner = el.shadowRoot!.querySelector('input')!
    // 用户键入（只写内层、不回写宿主 attribute）→ 公开 property 应读到当前值
    inner.value = '程序输入'
    inner.dispatchEvent(new Event('input', { bubbles: true }))
    const readTyped = el.value
    // 程序性写值 → 属性 + 内部控件同步
    el.value = '程序写入'
    return {
      readTyped,
      afterWrite: el.value,
      innerAfter: inner.value,
      attr: el.getAttribute('value'),
    }
  })
  expect(r.readTyped).toBe('程序输入')
  expect(r.afterWrite).toBe('程序写入')
  expect(r.innerAfter).toBe('程序写入')
  expect(r.attr).toBe('程序写入')
})

// ---- 块级 addon（slot=block-start / block-end）----

test('input 块级 addon：block-start/end 整行分发 + outside 计数挂入 block-end 行（不与块行重叠）+ 块内按钮真实点击有可见反馈', async ({
  page,
}) => {
  await page.goto('/components/input.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#input-block-addon')
  const host = page.locator('#input-block-addon')
  await host.scrollIntoViewIfNeeded()
  const r = await host.evaluate((el) => {
    const root = el.shadowRoot!
    const blockStart = root.querySelector<HTMLElement>('[part="block-start"]')!
    const blockEnd = root.querySelector<HTMLElement>('[part="block-end"]')!
    const count = root.querySelector<HTMLElement>('.count')!
    return {
      startHidden: blockStart.hidden,
      endHidden: blockEnd.hidden,
      countInBlock: blockEnd.contains(count),
      countMark: count.getAttribute('data-in-block'),
      countHidden: count.hidden,
    }
  })
  expect(r.startHidden, 'block-start 有分发应可见').toBe(false)
  expect(r.endHidden, 'block-end 有分发应可见').toBe(false)
  expect(r.countInBlock, 'outside 计数应归属 block-end 行（绝对定位与块行同区会重叠）').toBe(true)
  expect(r.countMark).toBe('true')
  expect(r.countHidden, '计数可见').toBe(false)

  // 真实点击 block-end 行内按钮：清空输入 + 输出区可见反馈
  await page.locator('#input-block-clear').click()
  await expect(page.locator('#input-block-output')).toHaveText('已清空地址（block-end 按钮生效）')
  const innerValue = await host.evaluate((el) => (el.shadowRoot!.querySelector('input') as HTMLInputElement).value)
  expect(innerValue, '按钮应已清空输入').toBe('')
})

// ---- formatter 预设 credit-card（v2.7.0 基础表单能力②）：真实浏览器光标与感知断言 ----

test('input formatter=credit-card：真实键入分组 + 中间插入/分隔符退格光标不跳乱', async ({ page }) => {
  await page.goto('/components/input.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#input-card')
  const host = page.locator('#input-card')
  await host.scrollIntoViewIfNeeded()
  const inner = host.locator('input')
  await inner.click()
  // 清空初始态（演示位可能残留上一次值）
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.press('Delete')

  // 真实逐键输入 16 位 → 4-4-4-4 分组、光标停在末尾
  await page.keyboard.type('4242424242424242')
  await expect(inner).toHaveValue('4242 4242 4242 4242')
  const caretAtEnd = await inner.evaluate((el: HTMLInputElement) => el.selectionStart)
  expect(caretAtEnd, '满额后光标在显示值末尾').toBe(19)
  // maxlength 联动（19 字符含空格）：满额后继续键入被浏览器挡住，不会溢出到 20 位
  await page.keyboard.type('9')
  await expect(inner).toHaveValue('4242 4242 4242 4242')

  // 清空后重来 12 位，验中间插入（满额时浏览器会直接拒绝插入，测不出光标逻辑）
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.press('Delete')
  await page.keyboard.type('424242424242')
  await expect(inner).toHaveValue('4242 4242 4242')

  // 中间插入：光标放在第 4 个数字之后（分组空格之前），键入 9 → 数字落在空位前、光标跟到新数字后
  await inner.evaluate((el: HTMLInputElement) => el.setSelectionRange(4, 4))
  await page.keyboard.type('9')
  await expect(inner).toHaveValue('4242 9424 2424 2')
  const caretAfterInsert = await inner.evaluate((el: HTMLInputElement) => el.selectionStart)
  expect(caretAfterInsert, '中间插入后光标紧跟新数字（不跳到行尾/不退回空格前）').toBe(6)

  // 分隔符上的退格：光标放在「4242 |9424…」的空格之后，退格应删掉分隔符前的数字（按键不空转）
  await inner.evaluate((el: HTMLInputElement) => el.setSelectionRange(5, 5))
  await page.keyboard.press('Backspace')
  await expect(inner).toHaveValue('4249 4242 4242')
  const caretAfterDelete = await inner.evaluate((el: HTMLInputElement) => el.selectionStart)
  expect(caretAfterDelete, '分隔符退格后光标落在被删数字处').toBe(3)

  // 值语义：宿主读到的始终是纯数字序列
  const raw = await host.evaluate((el: HTMLElement & { value: string }) => el.value)
  expect(raw).toBe('424942424242')
})

test('input formatter=credit-card：品牌识别 + Luhn 反馈在 demo 里可见（图文反馈，非仅 console）', async ({ page }) => {
  await page.goto('/components/input.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#input-card')
  const host = page.locator('#input-card')
  await host.scrollIntoViewIfNeeded()
  await host.locator('input').click()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.press('Delete')
  await page.keyboard.type('378282246310005')
  // Amex 4-6-5 分组 + 品牌镜像 + 品牌图标（@oas-ui/icons 注册表内置通用图形）
  await expect(host.locator('input')).toHaveValue('3782 822463 10005')
  const brand = await host.evaluate((el) => ({
    attr: el.getAttribute('data-brand'),
    iconVisible: !(el.shadowRoot!.querySelector('[part="suffix-icon"]') as HTMLElement).hidden,
    iconSvg: el.shadowRoot!.querySelector('[part="suffix-icon"] svg') !== null,
  }))
  expect(brand.attr).toBe('amex')
  expect(brand.iconVisible, '品牌图标可见').toBe(true)
  expect(brand.iconSvg, '品牌图标以内联 SVG 渲染').toBe(true)
  // demo 回显：品牌名 + 位数 + Luhn 结论
  await expect(page.locator('#input-card-output')).toContainText('American Express')
  await expect(page.locator('#input-card-output')).toContainText('Luhn 通过')
  // 改成校验位错误的号 → Luhn 未通过（可见反馈翻转）
  await page.keyboard.press('Backspace')
  await page.keyboard.type('6')
  await expect(page.locator('#input-card-output')).toContainText('Luhn 未通过')
})

test('input formatter=credit-card × oas-form：Luhn 规则组合（校验失败文案可见、改对后提交成功）', async ({ page }) => {
  await page.goto('/components/input.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#input-card-form oas-input')
  const form = page.locator('#input-card-form')
  await form.scrollIntoViewIfNeeded()
  const inner = form.locator('oas-input input')
  await inner.click()
  await page.keyboard.type('4242424242424241') // 校验位错误
  await page.locator('#input-card-form oas-button button').click()
  await expect(page.locator('#input-card-form-output')).toContainText('oas-validate-fail')
  await expect(page.locator('#input-card-form-output')).toContainText('卡号校验未通过')
  // 改成合法卡号 → 提交通过，载荷是纯数字序列
  await inner.click()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.type('4242424242424242')
  await page.locator('#input-card-form oas-button button').click()
  await expect(page.locator('#input-card-form-output')).toContainText('oas-submit')
  await expect(page.locator('#input-card-form-output')).toContainText('4242424242424242')
})

test('input formatter=credit-card：property 字符串通道（宿主框架 patchProp 路径）同样生效', async ({ page }) => {
  await page.goto('/components/input.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-input')
  const host = page.locator('#input-card')
  await host.evaluate((el) => {
    el.removeAttribute('formatter')
    ;(el as HTMLElement & { formatter: string }).formatter = 'credit-card'
  })
  const inner = host.locator('input')
  await inner.click()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.press('Delete')
  await page.keyboard.type('42424242')
  await expect(inner).toHaveValue('4242 4242')
  expect(await host.getAttribute('formatter')).toBe('credit-card')
  // 恢复页面初始状态（后续用例依赖 attribute 通道）
  await host.evaluate((el) => {
    ;(el as HTMLElement & { formatter: string }).formatter = ''
    el.setAttribute('formatter', 'credit-card')
  })
})
