// portal 语义回归：avatar-group 折叠弹层默认 portal（缺省 on）——面板搬入 body 级宿主。
// 覆盖：宿主落位与 owner 匹配、克隆头像投影、hover 开启、Escape 关闭回收还原。
import { test, expect } from '@playwright/test'
import { up } from './helpers'

test('avatar-group 折叠弹层默认 portal：落位宿主、克隆成员投影、Escape 回收还原', async ({ page }) => {
  await page.goto('/components/avatar.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-avatar-group[max="4"]')
  const group = page.locator('oas-avatar-group[max="4"]')
  await group.locator('[part="count"]').hover()
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-avatar-group').length > 0, null, {
    timeout: 5000,
  })
  const r = await page.evaluate(() => {
    const el = document.querySelector('oas-avatar-group[max="4"]')!
    const ph = [...document.querySelectorAll('.oas-portal-avatar-group')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner === el,
    )
    if (!ph) return { error: 'no portal host' }
    const clones = ph.shadowRoot?.querySelectorAll('[part="overflow-list"] oas-avatar').length ?? 0
    const panel = ph.shadowRoot?.querySelector('[part="overflow"]')
    const pr = panel?.getBoundingClientRect()
    return {
      clones,
      panelRect: pr ? { w: Math.round(pr.width), h: Math.round(pr.height) } : null,
      ariaHidden: panel?.getAttribute('aria-hidden'),
      detached: el.shadowRoot?.querySelector('[part="overflow"]') == null,
    }
  })
  expect(r.error).toBeUndefined()
  // 克隆成员列表渲染在 portal 宿主 shadow 内（黑洞回归）
  expect(r.clones).toBe(2)
  expect(r.panelRect?.w).toBeGreaterThan(50)
  expect(r.ariaHidden).toBe('false')
  // 面板已离开组件 shadow
  expect(r.detached).toBe(true)

  // Escape 关闭 → 宿主回收 → 面板还原
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-avatar-group').length === 0, null, {
    timeout: 5000,
  })
  const restored = await page.evaluate(
    () => document.querySelector('oas-avatar-group[max="4"]')?.shadowRoot?.querySelector('[part="overflow"]') != null,
  )
  expect(restored).toBe(true)
})
