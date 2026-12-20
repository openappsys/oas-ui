import { test, expect } from '@playwright/test'
import { gotoFixture } from './helpers'

test('prompt-input 回归：输入提交 / 建议回填 / loading 停止', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto('/components/prompt-input.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => {
    const el = document.querySelector('oas-prompt-input') as (HTMLElement & { shadowRoot?: ShadowRoot | null }) | null
    return !!el?.shadowRoot?.querySelector('[part="textarea"]')
  })
  const basic = page.locator('#prompt-input-basic')
  const textarea = basic.locator('[part="textarea"]')
  await textarea.fill('你好，生成一版')
  await textarea.press('Enter')
  await expect(page.locator('#prompt-input-output')).toContainText('已提交：你好，生成一版')
  await expect(textarea).toHaveValue('')

  await basic.locator('.suggestion', { hasText: '继续写一版' }).click()
  await expect(textarea).toHaveValue('继续写一版')
  await expect(page.locator('#prompt-input-output')).toContainText('继续写一版')

  await page.locator('#prompt-input-stop [part="send"]').click()
  await expect(page.locator('#prompt-input-output')).toContainText('已停止生成')
  await expect(page.locator('#prompt-input-stop [part="send"]')).toHaveText('发送')
  expect(errors).toEqual([])
})

test('prompt-input actions 插槽：span 包裹双按钮间距 ≥3px（space-1=4px），内置发送钮并存且点击零告警', async ({
  page,
}) => {
  const errors = await gotoFixture(page, {
    body:
      `<oas-prompt-input id="pi-actions">` +
      `<span slot="actions"><oas-button id="pi-tpl" size="small" type="text">模板</oas-button><oas-button id="pi-clear" size="small" type="text">清空</oas-button></span>` +
      `</oas-prompt-input>`,
    waitFor: ['oas-prompt-input', 'oas-button'],
  })
  await page.waitForFunction(
    () => document.querySelector('#pi-clear')?.shadowRoot?.querySelector('button') != null,
    null,
    { timeout: 5000 },
  )
  const r = await page.evaluate(() => {
    const wrap = document.querySelector<HTMLElement>('span[slot="actions"]')!
    const r1 = document.querySelector('#pi-tpl')!.getBoundingClientRect()
    const r2 = document.querySelector('#pi-clear')!.getBoundingClientRect()
    const send = document.querySelector('oas-prompt-input')!.shadowRoot!.querySelector<HTMLElement>('[part="send"]')!
    return {
      display: getComputedStyle(wrap).display,
      columnGap: getComputedStyle(wrap).columnGap,
      gap: r2.left - r1.right,
      sendVisible: getComputedStyle(send).display !== 'none',
    }
  })
  expect(['flex', 'inline-flex']).toContain(r.display)
  expect(r.columnGap).toBe('4px')
  expect(r.gap, 'prompt-input actions 包裹容器内双按钮间距应 ≥3px').toBeGreaterThanOrEqual(3)
  expect(r.sendVisible, '内置发送按钮与 actions 插槽并存').toBe(true)

  await page.evaluate(() => {
    ;(window as unknown as { __piClicks: number }).__piClicks = 0
    document
      .querySelector('#pi-tpl')!
      .addEventListener('oas-click', () => (window as unknown as { __piClicks: number }).__piClicks++)
  })
  await page.locator('#pi-tpl').click()
  expect(await page.evaluate(() => (window as unknown as { __piClicks: number }).__piClicks)).toBe(1)
  expect(errors, `console/pageerror 零告警：${errors.join(' | ')}`).toEqual([])
})
