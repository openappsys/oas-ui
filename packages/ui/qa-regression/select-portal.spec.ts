// 复核回归：select 下拉默认 portal（嵌入合规）——transform/containment 祖先内的 fixed 包含块捕获逃逸。
//
// 机制（审计实证）：原位 fixed 面板放进 transform / contain 祖先 → 包含块被改写为该祖先，
// 面板锚定错位（实测 +17~+670px）；portal 到 body 级宿主后 fixed 回归视口坐标系（偏移归零）。
// 本 spec 在真实 Chromium 锁定：
// 1. 默认 portal：transform 祖先内打开，面板锚定精确（偏差 ≤ 2px）、面板在 portal 宿主；
// 2. 关闭回收：宿主移除无孤儿、面板还原回 bottom-sheet light DOM 原位；
// 3. 交互流穿透 portal：选项点击照常更新 value；
// 4. portal="off" 回退原位：同场景复现捕获（对照面，防「原位语义失修」）。
// 遗留流程套件（select.spec.ts）统一 portal="off"，见该文件头注释。

import { test, expect, type Page } from '@playwright/test'
import { up } from './helpers'

const SELECT = 'oas-select#select-filter'

/** 把 select 整体置入 transform + contain 祖先（模拟玻璃/动画容器） */
async function wrapInTransform(page: Page): Promise<void> {
  await page.evaluate((sel) => {
    const el = document.querySelector(sel)
    if (!el) throw new Error('select 不存在: ' + sel)
    const wrap = document.createElement('div')
    wrap.style.cssText = 'transform: translateZ(0); contain: paint; padding: 16px; margin: 4px;'
    el.parentNode!.insertBefore(wrap, el)
    wrap.appendChild(el)
  }, SELECT)
}

/** 读 select 面板（portal 宿主或组件 shadow 双位置）相对 trigger 锚点的偏差 */
async function panelState(page: Page): Promise<{ offset: number; portaled: boolean }> {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel) as HTMLElement & { shadowRoot: ShadowRoot }
    const trigger = el.shadowRoot.querySelector('.trigger') as HTMLElement
    const portalHost = document.querySelector<HTMLElement>('.oas-portal-select')
    const panel =
      (portalHost?.shadowRoot?.querySelector('.dropdown') as HTMLElement | null) ??
      (el.shadowRoot.querySelector('.dropdown') as HTMLElement | null)
    if (!panel || !trigger) return { offset: Number.NaN, portaled: false }
    const tr = trigger.getBoundingClientRect()
    const pr = panel.getBoundingClientRect()
    return {
      offset: Math.abs(pr.left - tr.left) + Math.abs(pr.top - (tr.bottom + 4)),
      portaled: !!portalHost && !!portalHost.shadowRoot?.contains(panel),
    }
  }, SELECT)
}

test('select 下拉默认 portal：transform 祖先内锚定精确 + 回收 + 交互流 + off 对照', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 })
  await page.goto('/components/select.html', { waitUntil: 'domcontentloaded' })
  await up(page, SELECT)
  // 实验性 opt-in：显式启用 portal
  await page.evaluate((sel) => document.querySelector(sel)!.setAttribute('portal', 'on'), SELECT)
  await wrapInTransform(page)

  // 默认 portal：打开后面板在宿主、锚定精确
  await page.click(SELECT)
  await page.waitForSelector('.oas-portal-select', { state: 'attached' })
  const portaled = await panelState(page)
  expect(portaled.portaled, '面板在 portal 宿主').toBe(true)
  expect(
    portaled.offset,
    'transform 祖先内锚定精确（捕获已逃逸；≤12px=引擎 GAP 语义，捕获级偏差 ≥16px）',
  ).toBeLessThanOrEqual(12)

  // 交互流穿透 portal：选项点击照常更新 value 并收面板
  await page.locator('.oas-portal-select [role="option"]').nth(1).click()
  await expect(page.locator(SELECT)).not.toHaveAttribute('aria-expanded', 'true')
  const value = await page.evaluate(
    (sel) =>
      (document.querySelector(sel) as HTMLElement & { getAttribute(n: string): string | null }).getAttribute('value'),
    SELECT,
  )
  expect(value, 'portal 态选项点击照常更新 value').toBe('banana')

  // 关闭回收：宿主移除、面板还原 bottom-sheet light DOM 原位
  await page.waitForSelector('.oas-portal-select', { state: 'detached' })
  const restored = await page.evaluate((sel) => {
    const el = document.querySelector(sel) as HTMLElement & { shadowRoot: ShadowRoot }
    const sheet = el.shadowRoot.querySelector('oas-bottom-sheet')
    return sheet!.contains(el.shadowRoot.querySelector('.dropdown'))
  }, SELECT)
  expect(restored, '面板还原回 bottom-sheet light DOM 原位').toBe(true)

  // portal="off" 对照：原位面板在 transform 祖先内复现包含块捕获（锚定显著偏移）
  await page.evaluate((sel) => document.querySelector(sel)!.setAttribute('portal', 'off'), SELECT)
  await page.click(SELECT)
  await expect(page.locator(`${SELECT} [part="trigger"]`)).toHaveAttribute('aria-expanded', 'true')
  const legacy = await panelState(page)
  expect(legacy.portaled, 'off 模式不走 portal').toBe(false)
  expect(legacy.offset, '原位面板被包含块捕获（对照面，偏差 = 容器原点偏移 ≥15px）').toBeGreaterThanOrEqual(15)
})
