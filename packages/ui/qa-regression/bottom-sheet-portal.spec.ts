// portal 语义回归：bottom-sheet 默认 portal（缺省 on）——面板+遮罩搬入 body 级宿主。
// 覆盖：宿主存在性（owner 反向引用匹配）、贴底全宽、全视口遮罩、插槽内容投影、Esc 关闭回收。
import { test, expect } from '@playwright/test'
import { up } from './helpers'

test('bottom-sheet 默认 portal：打开落位宿主、贴底全宽、遮罩全视口、插槽内容投影', async ({ page }) => {
  await page.goto('/components/bottom-sheet.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-bottom-sheet')
  await page.click('#bs-open')
  await page.waitForFunction(
    () => {
      const el = [...document.querySelectorAll('oas-bottom-sheet')].find(
        (h) => !h.hasAttribute('passive') && h.hasAttribute('open'),
      )
      return el != null
    },
    null,
    { timeout: 5000 },
  )
  const r = await page.evaluate(() => {
    const open = [...document.querySelectorAll('oas-bottom-sheet')].find(
      (h) => !h.hasAttribute('passive') && h.hasAttribute('open'),
    )
    if (!open) return { error: 'no open sheet' }
    const ph = [...document.querySelectorAll('.oas-portal-bottom-sheet')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner === open,
    )
    if (!ph) return { error: 'no portal host' }
    const root = ph.shadowRoot?.querySelector('.overlay-root')
    const sheet = root?.querySelector('[part="sheet"]')
    const backdrop = root?.querySelector('[part="backdrop"]')
    const sb = sheet?.getBoundingClientRect()
    const bb = backdrop?.getBoundingClientRect()
    const slotButtons = ph.querySelectorAll('oas-button, button').length
    return {
      sheetBottom: sb ? Math.round(sb.bottom) : null,
      sheetW: sb ? Math.round(sb.width) : null,
      backdropW: bb ? Math.round(bb.width) : null,
      backdropH: bb ? Math.round(bb.height) : null,
      backdropBg: backdrop ? getComputedStyle(backdrop).backgroundColor : null,
      slotButtons,
    }
  })
  expect(r.error).toBeUndefined()
  // 抽屉贴视口底边、全宽；遮罩全视口且带暗化背景
  expect(r.sheetBottom).toBeGreaterThanOrEqual((await page.evaluate(() => window.innerHeight)) - 2)
  expect(r.sheetW).toBe(await page.evaluate(() => window.innerWidth))
  expect(r.backdropW).toBe(await page.evaluate(() => window.innerWidth))
  expect(r.backdropH).toBe(await page.evaluate(() => window.innerHeight))
  expect(r.backdropBg).not.toBe('rgba(0, 0, 0, 0)')
  // 插槽内容投影进 portal 宿主 light DOM（黑洞回归）：demo bs-basic 槽内 = 收藏/分享/完成 3 枚按钮
  expect(r.slotButtons).toBe(3)
  // 面板已离开组件 shadow（搬运单元整体迁移）
  const detached = await page.evaluate(() => {
    const open = [...document.querySelectorAll('oas-bottom-sheet')].find(
      (h) => !h.hasAttribute('passive') && h.hasAttribute('open'),
    )
    return open?.shadowRoot?.querySelector('.overlay-root') == null
  })
  expect(detached).toBe(true)
})

test('bottom-sheet 默认 portal：Esc 关闭后宿主回收、面板还原组件 shadow', async ({ page }) => {
  await page.goto('/components/bottom-sheet.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-bottom-sheet')
  await page.click('#bs-open')
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-bottom-sheet').length > 0, null, {
    timeout: 5000,
  })
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-bottom-sheet').length === 0, null, {
    timeout: 5000,
  })
  // 面板还原回组件 shadow（搬运单元归位）
  const restored = await page.evaluate(() => {
    const el = document.querySelector('oas-bottom-sheet:not([passive])')
    return el?.shadowRoot?.querySelector('.overlay-root') != null
  })
  expect(restored).toBe(true)
})
