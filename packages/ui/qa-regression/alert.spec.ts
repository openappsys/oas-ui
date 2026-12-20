// 复核回归：alert——历史缺陷固化断言（关闭真正隐藏 / 退场过渡收尾 / 受控重开闭环 / demo 属性存活）。

import { test, expect } from '@playwright/test'
import { gotoFixture, up } from './helpers'

test('alert 关闭后真正隐藏：closeable 点击关闭按钮 host 视觉消失（:host([hidden]) 兜底 author display 规则）', async ({
  page,
}) => {
  await page.goto('/components/alert.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-alert[closeable]')
  const firstCloseable = page.locator('oas-alert[closeable]').first()
  const host = firstCloseable
  // 点击关闭按钮：shadow 内 [part=close]
  await host.locator('[part="close"]').click()
  // host 应视觉消失（此前 :host{display:block} 覆盖 UA [hidden]，点击后仍可见——已修复）
  await expect(host).toBeHidden()
  expect(await host.getAttribute('hidden')).toBe('')
})

test('alert 退场过渡收尾：data-closing 移除、open 属性回写移除、最终隐藏态落定', async ({ page }) => {
  await page.goto('/components/alert.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#alert-reopen')
  const host = page.locator('#alert-reopen')
  await host.locator('[part="close"]').click()
  // 过渡结束后（toBeHidden 自动等待）：data-closing 已移除（[hidden] 单独生效）、open 被移除
  await expect(host).toBeHidden()
  expect(await host.getAttribute('data-closing')).toBeNull()
  expect(await host.getAttribute('hidden')).toBe('')
  expect(await host.getAttribute('open')).toBeNull()
})

test('alert 受控重开：关闭后 demo 按钮重设 open 恢复可见（oas-open-change 闭环可见反馈）', async ({ page }) => {
  await page.goto('/components/alert.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#alert-reopen')
  const host = page.locator('#alert-reopen')
  await host.locator('[part="close"]').click()
  await expect(host).toBeHidden()
  // demo 的「重新打开」按钮：真点按钮（用户视角可交互）→ 设置 open → 重新可见
  await page.locator('#alert-reopen-btn').click()
  await expect(host).toBeVisible()
  expect(await host.getAttribute('hidden')).toBeNull()
})

test('alert demo 属性存活（Vue 不剥离）：close-text / max-line / banner / border 均在宿主上', async ({ page }) => {
  await page.goto('/components/alert.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-alert[close-text]')
  expect(await page.locator('oas-alert[close-text]').count()).toBe(1)
  expect(await page.locator('oas-alert[max-line]').count()).toBe(1)
  expect(await page.locator('oas-alert[banner]').count()).toBe(2)
  expect(await page.locator('oas-alert[border]').count()).toBe(2)
  expect(await page.locator('oas-alert[center]').count()).toBe(3)
  expect(await page.locator('oas-alert[variant="filled"]').count()).toBe(1)
  // close-text 文案渲染进关闭按钮
  const customClose = page.locator('oas-alert[close-text]').first()
  await expect(customClose.locator('[part="close"]')).toContainText('知道了')
})

test('alert action 插槽：span 包裹双按钮间距 ≥3px（space-1=4px），点击事件正常派发且零告警', async ({ page }) => {
  const errors = await gotoFixture(page, {
    body:
      `<oas-alert type="warning" title="存储空间即将用尽" description="建议及时清理历史文件">` +
      `<span slot="action"><oas-button id="al-view" size="small" type="text">查看详情</oas-button><oas-button id="al-ignore" size="small" type="text">忽略</oas-button></span>` +
      `</oas-alert>`,
    waitFor: ['oas-alert', 'oas-button'],
  })
  await page.waitForFunction(
    () => document.querySelector('#al-ignore')?.shadowRoot?.querySelector('button') != null,
    null,
    { timeout: 5000 },
  )
  const r = await page.evaluate(() => {
    const wrap = document.querySelector<HTMLElement>('span[slot="action"]')!
    const r1 = document.querySelector('#al-view')!.getBoundingClientRect()
    const r2 = document.querySelector('#al-ignore')!.getBoundingClientRect()
    return {
      display: getComputedStyle(wrap).display,
      columnGap: getComputedStyle(wrap).columnGap,
      gap: r2.left - r1.right,
    }
  })
  expect(['flex', 'inline-flex']).toContain(r.display)
  expect(r.columnGap).toBe('4px')
  expect(r.gap, 'alert action 包裹容器内双按钮间距应 ≥3px').toBeGreaterThanOrEqual(3)

  await page.evaluate(() => {
    ;(window as unknown as { __alClicks: number }).__alClicks = 0
    document
      .querySelector('#al-view')!
      .addEventListener('oas-click', () => (window as unknown as { __alClicks: number }).__alClicks++)
  })
  await page.locator('#al-view').click()
  expect(await page.evaluate(() => (window as unknown as { __alClicks: number }).__alClicks)).toBe(1)
  expect(errors, `console/pageerror 零告警：${errors.join(' | ')}`).toEqual([])
})
