// 复核回归：image-group——共享预览委托 oas-image 的能力透传固化断言。

import { test, expect } from '@playwright/test'
import { up, gotoFixture } from './helpers'

test('image-group 共享预览：preview-image-action / preview-mask-closable 透传生效', async ({ page }) => {
  const src =
    'data:image/svg+xml;base64,PHN2ZyB4bWxucz0naHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmcnIHdpZHRoPSc0MDAnIGhlaWdodD0nMzAwJz48cmVjdCB3aWR0aD0nMTAwJScgaGVpZ2h0PScxMDAlJyBmaWxsPScjYjRlYzUxJy8+PC9zdmc+'
  const errors = await gotoFixture(page, {
    body: `<oas-image-group id="grp" preview-image-action="close" preview-mask-closable="false">
      <oas-image src="${src}"></oas-image>
      <oas-image src="${src}"></oas-image>
    </oas-image-group>`,
    waitFor: ['oas-image-group', 'oas-image'],
  })
  await page.locator('#grp oas-image').first().click()
  await page.waitForSelector('[data-oas-image-preview-portal]', { timeout: 15000 })
  // 点遮罩空白处不关（透传 mask-closable=false）
  const dialogLeft = await page.evaluate(() => {
    const portal = document.querySelector('[data-oas-image-preview-portal]')!
    return portal.shadowRoot!.querySelector<HTMLElement>('[part="preview-dialog"]')!.getBoundingClientRect().left
  })
  await page.mouse.click(Math.max(2, dialogLeft / 2), 2)
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())))
  expect(await page.evaluate(() => document.querySelector('[data-oas-image-preview-portal]') !== null)).toBe(true)
  // 点大图关闭（透传 preview-image-action=close）
  const p = await page.evaluate(() => {
    const portal = document.querySelector('[data-oas-image-preview-portal]')!
    const img = portal.shadowRoot!.querySelector<HTMLElement>('[part="preview-image"]')!
    const r = img.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })
  await page.mouse.click(p.x, p.y)
  await page.waitForFunction(() => document.querySelector('[data-oas-image-preview-portal]') === null, null, {
    timeout: 15000,
  })
  expect(errors).toEqual([])
})

test('image-group 共享预览：双指捏合缩放透传生效（委托 oas-image 预览实现）', async ({ page }) => {
  // 固化缺口：图集预览缩放此前只有滚轮/按钮。image 组件补 pinch 后，共享预览宿主
  // （shadow 内隐藏 oas-image）自动继承——本断言防止委托链断裂导致图集预览丢 pinch。
  await page.goto('/components/image.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#image-group-demo')
  await page.locator('#image-group-demo oas-image').first().click()
  await page.waitForSelector('[data-oas-image-preview-portal]', { timeout: 15000 })
  const before = await page.evaluate(() => {
    const portal = document.querySelector('[data-oas-image-preview-portal]')!
    return portal.shadowRoot!.querySelector<HTMLElement>('[part="preview-image"]')!.style.transform
  })
  await page.evaluate(() => {
    const portal = document.querySelector('[data-oas-image-preview-portal]')!
    const stage = portal.shadowRoot!.querySelector<HTMLElement>('.preview-stage')!
    // 双指：指距 200 → 400（2 倍）
    stage.dispatchEvent(new PointerEvent('pointerdown', { clientX: 100, clientY: 300, button: 0, pointerId: 1 }))
    stage.dispatchEvent(new PointerEvent('pointerdown', { clientX: 300, clientY: 300, button: 0, pointerId: 2 }))
    stage.dispatchEvent(new PointerEvent('pointermove', { clientX: 100, clientY: 300, pointerId: 1 }))
    stage.dispatchEvent(new PointerEvent('pointermove', { clientX: 500, clientY: 300, pointerId: 2 }))
  })
  const after = await page.evaluate(() => {
    const portal = document.querySelector('[data-oas-image-preview-portal]')!
    return portal.shadowRoot!.querySelector<HTMLElement>('[part="preview-image"]')!.style.transform
  })
  expect(before).toContain('scale(1)')
  expect(after).toContain('scale(2)')
})
