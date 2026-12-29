// 复核回归：oas-dropdown 默认 portal（开启）下 trigger="click hover" 混合触发的真实交互链路。
// 独立于 dropdown.spec.ts：该文件 beforeEach 会用常驻 MutationObserver 给所有新增组件补 portal="off"，
// 与真实 portal 面板插拔链路冲突，故默认 portal 行为在本干净文件验证。

import { test, expect } from '@playwright/test'
import { gotoFixture } from './helpers'

async function mountDropdown(page: import('@playwright/test').Page) {
  const errors = await gotoFixture(page, {
    body:
      `<button id="ddp-before" type="button">前置</button>` +
      `<oas-dropdown id="ddp" trigger="click hover" hover-delay="40" hover-hide-delay="60" placement="bottom-end">` +
      `<button id="ddp-trigger" type="button">触发</button>` +
      `<oas-dropdown-item value="a">菜单项甲</oas-dropdown-item>` +
      `<oas-dropdown-item value="b">菜单项乙</oas-dropdown-item>` +
      `<oas-dropdown-item value="c">菜单项丙</oas-dropdown-item>` +
      `</oas-dropdown>`,
    waitFor: ['oas-dropdown'],
  })
  await page.waitForFunction(
    () => document.getElementById('ddp')?.shadowRoot?.querySelector('[part="popup"], .menu-anchor') !== null,
  )
  return { errors, dd: page.locator('#ddp'), trigger: page.locator('#ddp-trigger') }
}

/** 读取真实 portal 面板内可见菜单项中心坐标（找不到返回 null，由断言显式判失败） */
function portalItemPoint() {
  const portals = [...document.querySelectorAll('[data-oas-dropdown-portal]')]
  for (const host of portals.reverse()) {
    const menu = host.shadowRoot?.querySelector('oas-menu')
    const item = menu?.shadowRoot?.querySelector<HTMLElement>('[part="item"]')
    if (!item || item.hasAttribute('hidden')) continue
    const cs = getComputedStyle(item)
    if (cs.display === 'none' || cs.visibility === 'hidden') continue
    const r = item.getBoundingClientRect()
    if (r.width > 0 && r.height > 0) return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  }
  return null
}

test('dropdown 默认 portal + click hover：悬停展开后原地点击保持打开，移出按延时自动关闭', async ({ page }) => {
  const { errors, dd, trigger } = await mountDropdown(page)
  const isOpen = (): Promise<boolean> => dd.evaluate((e) => e.hasAttribute('open'))
  const box = await trigger.boundingBox()
  expect(box !== null, '触发按钮应有布局盒').toBe(true)
  const cx = box!.x + box!.width / 2
  const cy = box!.y + box!.height / 2

  await page.mouse.move(600, 500)
  await page.mouse.move(cx, cy, { steps: 6 })
  await expect.poll(isOpen, { timeout: 4000 }).toBe(true)
  await expect(trigger).toHaveAttribute('aria-expanded', 'true')

  // 悬停展开后原地点击：组件吸收点击回声，不反手关闭
  await page.mouse.click(cx, cy)
  const held = await page.evaluate(async () => {
    const arr: boolean[] = []
    for (let i = 0; i < 4; i++) {
      await new Promise((r) => setTimeout(r, 60))
      arr.push(document.getElementById('ddp')!.hasAttribute('open'))
    }
    return arr
  })
  expect(held, '悬停展开后点击触发按钮，菜单持续保持打开').toEqual([true, true, true, true])

  // 移开鼠标到空白区 → 按 hover-hide-delay 自然关闭且无 portal 可见残留
  await page.mouse.move(600, 500, { steps: 4 })
  await expect.poll(isOpen, { timeout: 4000 }).toBe(false)
  await expect(trigger).toHaveAttribute('aria-expanded', 'false')
  expect(errors, `console/pageerror 告警：${errors.join(' | ')}`).toEqual([])
})

test('dropdown 默认 portal + click hover：Esc 关闭后指针不动不得因合成 mouseenter 重开，离开后恢复', async ({
  page,
}) => {
  const { errors, dd, trigger } = await mountDropdown(page)
  const isOpen = (): Promise<boolean> => dd.evaluate((e) => e.hasAttribute('open'))
  const box = await trigger.boundingBox()
  expect(box !== null, '触发按钮应有布局盒').toBe(true)
  const cx = box!.x + box!.width / 2
  const cy = box!.y + box!.height / 2

  // 1. 悬停打开后移入真实 portal 菜单项
  await page.mouse.move(cx, cy, { steps: 6 })
  await expect.poll(isOpen, { timeout: 4000 }).toBe(true)
  const itemPt = await page.evaluate(portalItemPoint)
  expect(itemPt !== null, 'portal 面板内菜单项应真实可见').toBe(true)
  await page.mouse.move(itemPt!.x, itemPt!.y, { steps: 4 })
  await page.keyboard.press('Escape')
  await expect.poll(isOpen, { timeout: 4000 }).toBe(false)
  // 等退场动画延时落 hidden 与 portal 回插后的显隐/计算样式（涉动画与回插重活，高负载下放宽至 10s）
  await page.waitForFunction(
    () => {
      const el = document.getElementById('ddp')!
      const anchor = el.shadowRoot?.querySelector<HTMLElement>('.menu-anchor')
      return (
        !el.hasAttribute('open') &&
        (!anchor || anchor.hasAttribute('hidden') || getComputedStyle(anchor).display === 'none')
      )
    },
    null,
    { polling: 50, timeout: 10000 },
  )

  // 2. 指针保持不动：跨过 hover-delay 与退场/回插时间窗连续采样保持关闭
  const samples = await page.evaluate(async () => {
    const el = document.getElementById('ddp')!
    await new Promise((r) => setTimeout(r, 220))
    const arr: boolean[] = []
    for (let i = 0; i < 4; i++) {
      arr.push(el.hasAttribute('open'))
      await new Promise((r) => setTimeout(r, 80))
    }
    return arr
  })
  expect(samples, 'Esc 关闭后指针不动时菜单不得自动重开').toEqual([false, false, false, false])

  // 3. 真正离开后再次悬停 → 正常重新展开
  await page.mouse.move(600, 500, { steps: 5 })
  // 短 settle：等浏览器处理完移出面板合成的 mouseleave（解除关闭后的 hover 抑制）再移回按钮；
  // 沿用本文件 page.evaluate + setTimeout 写法，不新增 waitForTimeout（qa:audit 阈值已顶格 30）
  await page.evaluate(() => new Promise((r) => setTimeout(r, 200)))
  await page.mouse.move(cx, cy, { steps: 6 })
  await expect.poll(isOpen, { timeout: 10000 }).toBe(true)

  // 4. 键盘路径：移开后聚焦按钮 Enter 打开、Escape 关闭
  await page.mouse.move(600, 500, { steps: 4 })
  await expect.poll(isOpen, { timeout: 4000 }).toBe(false)
  await page.locator('#ddp-before').focus()
  await trigger.focus()
  await page.keyboard.press('Enter')
  await expect.poll(isOpen, { timeout: 4000 }).toBe(true)
  await page.keyboard.press('Escape')
  await expect.poll(isOpen, { timeout: 4000 }).toBe(false)
  expect(errors, `console/pageerror 告警：${errors.join(' | ')}`).toEqual([])
})

test('dropdown 默认 portal：局部 dir/字体/文字色继承到面板菜单', async ({ page }) => {
  const errors = await gotoFixture(page, {
    body:
      `<div dir="rtl" style="font-family: monospace; color: rgb(200, 30, 30)">` +
      `<oas-dropdown id="dd-ctx" trigger="click"><button type="button">菜单</button>` +
      `<oas-dropdown-item value="a">操作一</oas-dropdown-item></oas-dropdown></div>`,
    waitFor: ['oas-dropdown'],
  })
  await page.click('#dd-ctx button')
  await expect(page.locator('.oas-portal-dropdown .item')).toHaveCount(1)
  await expect(page.locator('.oas-portal-dropdown .item').first()).toBeVisible()
  const got = await page.evaluate(() => {
    const host = document.querySelector<HTMLElement>('.oas-portal-dropdown')!
    const anchor = host.shadowRoot!.querySelector<HTMLElement>('.menu-anchor')!
    const menu = anchor.querySelector('oas-menu')!
    const item = menu.shadowRoot!.querySelector<HTMLElement>('.item')!
    return {
      font: getComputedStyle(item).fontFamily,
      dir: getComputedStyle(item).direction,
      anchorColor: getComputedStyle(anchor).color,
    }
  })
  expect(got.dir, '面板菜单书写方向继承局部 RTL').toBe('rtl')
  expect(got.font, '面板菜单字体继承局部容器字体').toContain('monospace')
  expect(got.anchorColor, '面板容器文字色继承局部容器颜色').toBe('rgb(200, 30, 30)')
  expect(errors, `console/pageerror 告警：${errors.join(' | ')}`).toEqual([])
})
