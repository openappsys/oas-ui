import { expect, test } from '@playwright/test'

// —— T81 回归：WebKit/Safari 鼠标点击 <button> 不移动焦点（平台惯例），下拉展开后焦点
// 仍在 body，组件本地 keydown 通道收不到 Esc——面板悬空拦截下方内容点击（schema-form
// WebKit 实抓），modal 内还会穿透关掉底层模态框。
// 修复：7 个表单下拉组件的 handleDocTabKey（document capture，仅展开态挂载、关闭即摘）
// 补 Escape 分支（对齐 overlay-stack 规则 3「补听，与层栈不双通道重复消费」）。
// 本 spec 用「展开后强制 blur 悬空焦点」在全部引擎复现同一形态，三引擎回归。

interface DropdownCase {
  page: string
  tag: string
  trigger: string
  /** 展开前置动作（auto-complete 需输入；combobox 聚焦即展开） */
  expand: 'click' | 'focus' | 'type'
}

const CASES: DropdownCase[] = [
  { page: '/components/select.html', tag: 'oas-select', trigger: '.trigger', expand: 'click' },
  { page: '/components/auto-complete.html', tag: 'oas-auto-complete', trigger: 'input', expand: 'type' },
  { page: '/components/cascader.html', tag: 'oas-cascader', trigger: 'button[part="trigger"]', expand: 'click' },
  { page: '/components/combobox.html', tag: 'oas-combobox', trigger: 'input', expand: 'focus' },
  { page: '/components/date-picker.html', tag: 'oas-date-picker', trigger: '[part="trigger"]', expand: 'click' },
  { page: '/components/tree-select.html', tag: 'oas-tree-select', trigger: 'button[part="trigger"]', expand: 'click' },
  { page: '/components/time-picker.html', tag: 'oas-time-picker', trigger: '[part="trigger"]', expand: 'click' },
]

for (const c of CASES) {
  test(`安全/T81：${c.tag} 焦点悬空 body 时 Esc 关闭面板（capture 补听）`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text())
    })

    await page.goto(c.page, { waitUntil: 'domcontentloaded' })
    await page.waitForFunction((tag) => customElements.get(tag) != null, c.tag, { timeout: 15_000 })

    const host = page.locator(`${c.tag}`).first()
    const trigger = host.locator(c.trigger)
    await trigger.waitFor({ state: 'visible', timeout: 15_000 })
    await trigger.scrollIntoViewIfNeeded()

    if (c.expand === 'click') {
      await trigger.click()
    } else if (c.expand === 'focus') {
      await trigger.click()
    } else {
      await trigger.click()
      await trigger.fill('a')
    }
    await expect(trigger, '前置：面板展开').toHaveAttribute('aria-expanded', 'true', { timeout: 10_000 })

    // 强制 blur（WebKit 点击 button 后焦点即在 body——T81 缺陷形态；Firefox blur 不移焦点、
    // 本地通道可达无此形态。两形态下 Esc 都必须能关闭：capture 补听 or 本地通道二选一生效）
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())

    await page.keyboard.press('Escape')
    await expect(trigger, 'Esc capture 补听应关闭面板').toHaveAttribute('aria-expanded', 'false', {
      timeout: 10_000,
    })
    expect(errors, 'console/pageerror 零告警').toEqual([])
  })
}

test('安全/T81：modal 内 oas-select 焦点悬空时 Esc 只关下拉不关模态框', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })

  await page.goto('/components/select.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(
    () => customElements.get('oas-select') != null && customElements.get('oas-modal') != null,
    undefined,
    {
      timeout: 15_000,
    },
  )

  // 动态构造：modal（visible）内放 select——模拟任务书穿透场景
  await page.evaluate(() => {
    const modal = document.createElement('oas-modal')
    modal.id = 't81-modal'
    modal.setAttribute('visible', '')
    const sel = document.createElement('oas-select')
    sel.id = 't81-modal-select'
    modal.appendChild(sel)
    document.body.appendChild(modal)
  })

  const trigger = page.locator('#t81-modal-select .trigger')
  await trigger.waitFor({ state: 'attached', timeout: 15_000 })
  await trigger.click({ force: true })
  await expect(trigger).toHaveAttribute('aria-expanded', 'true', { timeout: 10_000 })

  // WebKit 形态：点击 trigger 不聚焦，焦点悬空 body
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())

  await page.keyboard.press('Escape')
  await expect(trigger, '下拉面板关闭').toHaveAttribute('aria-expanded', 'false', { timeout: 10_000 })
  const modalVisible = await page.evaluate(() => document.querySelector('#t81-modal')!.hasAttribute('visible'))
  expect(modalVisible, '底层模态框不得被穿透关闭').toBe(true)
  expect(errors, 'console/pageerror 零告警').toEqual([])
})
