// portal 语义回归：coupon 默认 portal（缺省 on）——弹层（backdrop+panel 一体）搬入 body 级宿主。
// 覆盖：宿主落位与 owner 匹配、选项渲染、选中关闭后宿主回收与面板还原。
import { test, expect } from '@playwright/test'
import { up } from './helpers'

test('coupon 默认 portal：打开落位宿主、选项渲染、选中关闭后回收还原', async ({ page }) => {
  await page.goto('/components/coupon.html', { waitUntil: 'domcontentloaded' })
  // 自建确定性实例（list 形态才支持弹层）
  await page.evaluate(() => {
    const el = document.createElement('oas-coupon')
    el.id = 'cp-portal'
    el.setAttribute(
      'list',
      JSON.stringify([
        { code: 'a30', amount: 30, threshold: 199, validity: '2026-01-01 ~ 2026-06-30' },
        { code: 'a10', amount: 10, threshold: 0, validity: '长期有效' },
      ]),
    )
    document.body.appendChild(el)
  })
  await up(page, '#cp-portal')
  // 打开（点击触发按钮）
  await page.evaluate(() => {
    const el = document.querySelector('#cp-portal')!
    ;(el.shadowRoot?.querySelector('[part="trigger"]') as HTMLElement | null)?.click()
  })
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-coupon').length > 0, null, { timeout: 5000 })
  const r = await page.evaluate(() => {
    const el = document.querySelector('#cp-portal')!
    const ph = [...document.querySelectorAll('.oas-portal-coupon')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner === el,
    )
    if (!ph) return { error: 'no portal host' }
    const overlay = ph.shadowRoot?.querySelector('[part="overlay"]')
    const or = overlay?.getBoundingClientRect()
    const options = ph.shadowRoot?.querySelectorAll('[part="option"]').length ?? 0
    return {
      overlayW: or ? Math.round(or.width) : null,
      overlayH: or ? Math.round(or.height) : null,
      options,
      detached: el.shadowRoot?.querySelector('[part="overlay"]') == null,
    }
  })
  expect(r.error).toBeUndefined()
  // 弹层全视口宽（backdrop 层贴边）
  expect(r.overlayW).toBe(await page.evaluate(() => window.innerWidth))
  expect(r.overlayH).toBeGreaterThan(100)
  // 两张券渲染在 portal 宿主内（选项随面板搬移仍可见）
  expect(r.options).toBe(2)
  expect(r.detached).toBe(true)

  // 选中一张 → 弹层关闭 → 宿主回收 → 面板还原组件 shadow
  await page.evaluate(() => {
    const el = document.querySelector('#cp-portal')!
    const ph = [...document.querySelectorAll('.oas-portal-coupon')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner === el,
    )
    const input = ph?.shadowRoot?.querySelector('input')
    if (input) {
      input.checked = true
      input.dispatchEvent(new Event('change', { bubbles: true }))
    }
  })
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-coupon').length === 0, null, {
    timeout: 5000,
  })
  const restored = await page.evaluate(
    () => document.querySelector('#cp-portal')?.shadowRoot?.querySelector('[part="overlay"]') != null,
  )
  expect(restored).toBe(true)
})
