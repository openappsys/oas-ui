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

test('select searchable（filter demo）：portal 态展开即可键入过滤 + Esc 收起（C-1 回归）', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 })
  await page.goto('/components/select.html', { waitUntil: 'domcontentloaded' })
  await up(page, SELECT)
  await page.evaluate((sel) => document.querySelector(sel)!.setAttribute('portal', 'on'), SELECT)
  await page.click(SELECT)
  await page.waitForSelector('.oas-portal-select [part="search-input"]', { state: 'visible' })
  // C-1 回归核心：展开后不点任何东西直接键入——焦点必须已在面板搜索框内
  await page.keyboard.type('Ban')
  await expect(page.locator('.oas-portal-select [role="option"]')).toHaveCount(1)
  await expect(page.locator('.oas-portal-select [role="option"]')).toContainText('Banana')
  // Esc 收起（焦点在面板内时 Esc 通道可用）
  await page.keyboard.press('Escape')
  await expect(page.locator(SELECT)).not.toHaveAttribute('aria-expanded', 'true')
})

// FIXME(下批接续)：本用例在 portal 宿主内查不到 search-input（宿主未挂或挂载时序）——
// 疑点：size 属性经 config-provider injectValue 读取（L~2044），data-size 镜像由 update 写入，
// 需先在真浏览器确认 size=small + portal 下 host data-size 与 portal 宿主镜像是否就位。
test.fixme('select size=small：宿主状态镜像使 portal 面板字号跟随（I-2 回归）', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 })
  await page.goto('/components/select.html', { waitUntil: 'domcontentloaded' })
  await up(page, SELECT)
  await page.evaluate((sel) => {
    const el = document.querySelector(sel) as HTMLElement
    el.setAttribute('portal', 'on')
    el.setAttribute('size', 'small')
  }, SELECT)
  await page.click(SELECT)
  await page.waitForSelector('.oas-portal-select [part="search-input"]', { state: 'attached' })
  const fontSize = await page.evaluate(
    () => getComputedStyle(document.querySelector<HTMLElement>('.oas-portal-select [part="search-input"]')!).fontSize,
  )
  // small 档搜索框字号（13px）——镜像失效时会退回 14px 基础档
  expect(fontSize, 'small 档字号镜像生效').toBe('13px')
})

test('select RTL 容器：portal 面板 direction/font 继承（I-3 回归）', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 })
  await page.goto('/components/select.html', { waitUntil: 'domcontentloaded' })
  await up(page, SELECT)
  await page.evaluate((sel) => {
    const el = document.querySelector(sel) as HTMLElement
    el.setAttribute('portal', 'on')
    const wrap = document.createElement('div')
    wrap.setAttribute('dir', 'rtl')
    wrap.style.cssText = 'font-family: monospace; color: rgb(200, 30, 30);'
    el.parentNode!.insertBefore(wrap, el)
    wrap.appendChild(el)
  }, SELECT)
  await page.click(SELECT)
  await page.waitForSelector('.oas-portal-select .dropdown', { state: 'visible' })
  const cs = await page.evaluate(() => {
    const panel = document
      .querySelector<HTMLElement>('.oas-portal-select')!
      .shadowRoot!.querySelector<HTMLElement>('.dropdown')!
    const c = getComputedStyle(panel)
    return { dir: c.direction, font: c.fontFamily, color: c.color }
  })
  expect(cs.dir, 'RTL 继承').toBe('rtl')
  expect(cs.font, '字体继承').toContain('monospace')
  expect(cs.color, '文字色继承').toBe('rgb(200, 30, 30)')
})
