// 复核回归：color-picker 浮层缺省 portal（T9「组件可被嵌入任意布局」收口）。
// 真实 Chromium 验证（原位 fixed 面板被 transform / contain 祖先捕获包含块后锚定错位，
// portal 搬入 body 级宿主后 fixed 视口坐标系回到视口根，偏移归零）：
// 1. transform 捕获祖先下打开：面板 portal 到宿主、锚定精确（±2px：bottom 居中对齐 + 4px 间距）
// 2. 真实指针拖动 2D 色域与 hue 竖条更新 value（portal 态 designer 交互链路穿透）
// 3. 预设色点选（面板双位置渲染 + 提交链路）
// 4. Esc / 外点关闭还原（面板归还原位、宿主移除、再开复用正常）
// 5. 开态切 dark：主题共享监听重跑变量转发，面板底色跟随（#ffffff → #18181b）
// 6. 全程 console 零告警

import { test, expect, type Page, type Locator } from '@playwright/test'
import { up } from './helpers'

const HOST = '#cp-2d'
const PANEL_GAP = 4
/** 期望对齐精度（px）：真实浏览器定位不受捕获祖先影响的硬口径 */
const PRECISION = 2

/** 给 demo 元素套一层 transform + contain 祖先（模拟动画/裁剪容器的包含块捕获） */
async function wrapInTransform(page: Page, sel: string): Promise<void> {
  await page.evaluate((s) => {
    const el = document.querySelector(s)
    if (!el) throw new Error('元素不存在: ' + s)
    const wrap = document.createElement('div')
    wrap.style.cssText = 'transform: translateZ(0); contain: paint; padding: 16px; margin: 4px;'
    el.parentNode!.insertBefore(wrap, el)
    wrap.appendChild(el)
  }, sel)
}

/** portal 态面板状态：锚定偏差（按实际 data-placement 动态求期望位）+ 挂载位置 + 显隐 */
async function panelState(
  page: Page,
  sel: string,
): Promise<{
  dx: number
  dy: number
  portaled: boolean
  display: string
  placement: string | null
}> {
  return page.evaluate(
    ({ s, gap }) => {
      const el = document.querySelector(s) as HTMLElement & { shadowRoot: ShadowRoot }
      const trig = el.shadowRoot.querySelector('[part="trigger"]') as HTMLElement
      const host = document.querySelector<HTMLElement>('.oas-portal-color-picker')
      const panel = (host?.shadowRoot?.querySelector('[part="panel"]') as HTMLElement | null) ?? null
      if (!panel || !trig) return { dx: Number.NaN, dy: Number.NaN, portaled: false, display: '', placement: null }
      const tr = trig.getBoundingClientRect()
      const pr = panel.getBoundingClientRect()
      // 默认 bottom（center 对齐）；空间不足自动翻转为 top——期望位按实际 data-placement 求解
      const placement = panel.getAttribute('data-placement')
      const main = placement?.split('-')[0] ?? 'bottom'
      const expectLeft = tr.left + tr.width / 2 - pr.width / 2
      const expectTop = main === 'top' ? tr.top - pr.height - gap : tr.bottom + gap
      return {
        dx: Math.abs(pr.left - expectLeft),
        dy: Math.abs(pr.top - expectTop),
        portaled: !!host && !!host.shadowRoot?.contains(panel),
        display: getComputedStyle(panel).display,
        placement,
      }
    },
    { s: sel, gap: PANEL_GAP },
  )
}

/** shadow 内元素（穿透 portal 宿主）的几何框（视口坐标） */
async function boxOf(
  page: Page,
  inner: string,
): Promise<{ x: number; y: number; width: number; height: number; top: number }> {
  return page.evaluate((i) => {
    const host = document.querySelector<HTMLElement>('.oas-portal-color-picker')!
    const box = (host.shadowRoot!.querySelector(i) as HTMLElement).getBoundingClientRect()
    return {
      x: box.left + box.width / 2,
      y: box.top + box.height / 2,
      width: box.width,
      height: box.height,
      top: box.top,
    }
  }, inner)
}

async function openPanel(page: Page, sel: string): Promise<Locator> {
  await page.click(sel)
  await page.waitForSelector('.oas-portal-color-picker', { state: 'attached' })
  return page.locator('.oas-portal-color-picker')
}

async function valueOf(page: Page, sel: string): Promise<string | null> {
  return page.evaluate((s) => document.querySelector(s)?.getAttribute('value') ?? null, sel)
}

test('portal：transform 捕获祖先下锚定精确（±2px）+ 真实指针拖动 SV/hue 更新 value + 预设点选', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 })
  await page.goto('/components/color-picker.html', { waitUntil: 'domcontentloaded' })
  await up(page, HOST)
  // 触发器滚动到视口中央：排除边缘翻转/夹取干扰（翻转场景由 panelState 按 data-placement 动态求期望位兜底）
  await page.evaluate((s) => {
    const el = document.querySelector(s) as HTMLElement
    el.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior })
  }, HOST)
  await wrapInTransform(page, HOST)

  const host = await openPanel(page, HOST)
  const st = await panelState(page, HOST)
  expect(st.portaled, '面板已 portal 到宿主').toBe(true)
  expect(st.display, 'portal 态面板可见').toBe('block')
  expect(st.placement, 'data-placement 落位标记在位').toBeTruthy()
  expect(st.dx, '水平锚定偏差 ≤2px（捕获祖先下 center 对齐不漂移）').toBeLessThanOrEqual(PRECISION)
  expect(st.dy, '垂直锚定偏差 ≤2px（gap=4）').toBeLessThanOrEqual(PRECISION)

  // 真实指针拖动 2D 色域（pointerdown 即提交）：value 更新
  const before = await valueOf(page, HOST)
  expect(before).toBe('#0b6cff')
  const sv = await boxOf(page, '.sv2d')
  await page.mouse.move(sv.x, sv.y)
  await page.mouse.down()
  // 拖到色域右上象限（高饱和高亮度）再松开
  await page.mouse.move(sv.x + sv.width * 0.35, sv.y - sv.height * 0.25, { steps: 6 })
  await page.mouse.up()
  const afterSv = await valueOf(page, HOST)
  expect(afterSv, 'SV 拖动更新 value').not.toBe(before)
  expect(afterSv ?? '', 'SV 提交为 hex 格式').toMatch(/^#[0-9a-fA-F]{6}$/)

  // 真实指针拖动 hue 竖条：value 再次变化（hue 变色）
  const hue = await boxOf(page, '.hue')
  await page.mouse.move(hue.x, hue.top + hue.height * 0.2)
  await page.mouse.down()
  await page.mouse.move(hue.x, hue.top + hue.height * 0.7, { steps: 6 })
  await page.mouse.up()
  const afterHue = await valueOf(page, HOST)
  expect(afterHue, 'hue 拖动再次更新 value').not.toBe(afterSv)

  // 拖动全程面板锚定不漂移（fixed 坐标系稳定）
  const stAfterDrag = await panelState(page, HOST)
  expect(stAfterDrag.dx).toBeLessThanOrEqual(PRECISION)
  expect(stAfterDrag.dy).toBeLessThanOrEqual(PRECISION)

  // 预设色点选（portal shadow 内渲染 + 提交）
  await host.locator('.preset').first().click()
  const afterPreset = await valueOf(page, HOST)
  expect(afterPreset, '预设点选写回首格默认色').toBe('#0b6cff')
})

test('portal：Esc / 外点关闭还原（面板归位、宿主移除、再开复用），inline 与 off 恒原位', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 })
  await page.goto('/components/color-picker.html', { waitUntil: 'domcontentloaded' })
  await up(page, HOST)

  // Esc 关闭：面板还原组件 shadow、宿主移除
  const host = await openPanel(page, HOST)
  await expect(host.locator('[part="panel"]')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.waitForSelector('.oas-portal-color-picker', { state: 'detached' })
  const restored = await page.evaluate((s) => {
    const el = document.querySelector(s) as HTMLElement & { shadowRoot: ShadowRoot }
    const panel = el.shadowRoot.querySelector('[part="panel"]') as HTMLElement
    const wrapper = el.shadowRoot.querySelector('.wrapper') as HTMLElement
    return {
      inPlace: wrapper.contains(panel),
      openClass: panel.classList.contains('open'),
      expanded: (el.shadowRoot.querySelector('[part="trigger"]') as HTMLElement).getAttribute('aria-expanded'),
    }
  }, HOST)
  expect(restored.inPlace, 'Esc 后面板还原 .wrapper 原位').toBe(true)
  expect(restored.openClass, '还原后收起').toBe(false)
  expect(restored.expanded).toBe('false')

  // 再开复用（会话重建路径）+ 外点关闭
  await openPanel(page, HOST)
  const st = await panelState(page, HOST)
  expect(st.portaled).toBe(true)
  await page.mouse.click(6, 6)
  await page.waitForSelector('.oas-portal-color-picker', { state: 'detached' })
  const closed = await page.evaluate((s) => {
    const el = document.querySelector(s) as HTMLElement & { shadowRoot: ShadowRoot }
    return el.shadowRoot.querySelector('.wrapper')!.contains(el.shadowRoot.querySelector('[part="panel"]'))
  }, HOST)
  expect(closed, '外点关闭后同样归还原位').toBe(true)

  // portal="off" 恒原位：打开无宿主（回退路径存活验证）
  await page.evaluate((s) => document.querySelector(s)!.setAttribute('portal', 'off'), HOST)
  await page.click(HOST)
  await page.waitForFunction(
    (s) =>
      (document.querySelector(s) as HTMLElement & { shadowRoot: ShadowRoot }).shadowRoot
        .querySelector('[part="panel"]')
        ?.classList.contains('open') === true,
    HOST,
    { timeout: 5000 },
  )
  expect(await page.locator('.oas-portal-color-picker').count(), 'off 模式无 portal 宿主').toBe(0)
})

test('portal：开态切 dark 面板底色跟随（变量转发重跑）+ 全程 console 零告警', async ({ page }) => {
  const consoleIssues: string[] = []
  page.on('console', (msg) => {
    if (msg.type() === 'error' || msg.type() === 'warning') consoleIssues.push(`${msg.type()}: ${msg.text()}`)
  })
  page.on('pageerror', (err) => consoleIssues.push(`pageerror: ${err.message}`))

  await page.setViewportSize({ width: 1200, height: 900 })
  await page.goto('/components/color-picker.html', { waitUntil: 'domcontentloaded' })
  await up(page, HOST)
  await wrapInTransform(page, HOST)

  const host = await openPanel(page, HOST)
  const panel = host.locator('[part="panel"]')
  const lightBg = await panel.evaluate((el) => getComputedStyle(el).backgroundColor)

  // 开态切 dark：主题共享监听观察 documentElement class → 重跑 forwardVars → 底色跟随
  await page.evaluate(() => document.documentElement.classList.add('dark'))
  await expect
    .poll(async () => panel.evaluate((el) => getComputedStyle(el).backgroundColor), {
      timeout: 5000,
      message: 'dark 下面板底色应变化（变量转发重跑）',
    })
    .not.toBe(lightBg)
  const hostVars = await host.evaluate((el) => el.style.getPropertyValue('--oas-color-bg'))
  expect(hostVars, '宿主 inline 转发 dark 的 --oas-color-bg').toBe('#18181b')

  // 切回 light：底色还原
  await page.evaluate(() => document.documentElement.classList.remove('dark'))
  await expect
    .poll(async () => panel.evaluate((el) => getComputedStyle(el).backgroundColor), { timeout: 5000 })
    .toBe(lightBg)

  // 面板内交互一遍（designer 拖动 + Esc）确认无运行时报错
  const sv = await boxOf(page, '.sv2d')
  await page.mouse.move(sv.x, sv.y)
  await page.mouse.down()
  await page.mouse.move(sv.x + 30, sv.y + 30, { steps: 4 })
  await page.mouse.up()
  await page.keyboard.press('Escape')
  await page.waitForSelector('.oas-portal-color-picker', { state: 'detached' })

  expect(consoleIssues, '全程 console 零 error/warning').toEqual([])
})
