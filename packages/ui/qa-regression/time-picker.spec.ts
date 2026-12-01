// 复核回归：time-picker——历史缺陷固化断言。

import { test, expect } from '@playwright/test'
import { up } from './helpers'

// 移动端专项：bottom-sheet 底部抽屉承载（data-mobile-sheet 标记 + sheet open + dropdown 静态化 + oas-close 同步收起）
test('time-picker 移动端：底部抽屉贴视口底展开 + 时间列可交互 + 点遮罩同步收起', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true })
  const page = await ctx.newPage()
  try {
    await page.goto('/components/time-picker.html', { waitUntil: 'domcontentloaded' })
    await up(page, 'oas-time-picker')
    const host = page.locator('oas-time-picker').first()
    await expect(host).toHaveAttribute('data-mobile-sheet', '')
    await host.locator('[part="trigger"]').click()
    await page.waitForFunction(
      () => {
        const root = document.querySelector('oas-time-picker')!.shadowRoot!
        return root.querySelector('[part="dropdown"]')!.classList.contains('open')
      },
      null,
      { timeout: 5000 },
    )
    // 等底部抽屉升起动画落定（transform 收敛、面板贴视口底）后再量几何，避免量到动画中途
    await page.waitForFunction(
      () => {
        const root = document.querySelector('oas-time-picker')!.shadowRoot!
        const sheet = root.querySelector('oas-bottom-sheet') as HTMLElement
        const panel = sheet.shadowRoot!.querySelector('.sheet') as HTMLElement
        return Math.abs(panel.getBoundingClientRect().bottom - window.innerHeight) < 1
      },
      null,
      { timeout: 5000 },
    )
    const info = await host.evaluate((el) => {
      const root = el.shadowRoot!
      const sheet = root.querySelector('oas-bottom-sheet')!
      const sheetRoot = sheet.shadowRoot!
      const panel = sheetRoot.querySelector<HTMLElement>('.sheet')!
      const backdrop = sheetRoot.querySelector<HTMLElement>('.backdrop')!
      const handle = sheetRoot.querySelector<HTMLElement>('.handle')!
      const dropdown = root.querySelector<HTMLElement>('[part="dropdown"]')!
      const pr = panel.getBoundingClientRect()
      return {
        sheetOpen: sheet.hasAttribute('open'),
        sheetPassive: sheet.hasAttribute('passive'),
        dropdownPosition: getComputedStyle(dropdown).position,
        panelBottom: pr.bottom,
        panelLeft: pr.left,
        panelRight: pr.right,
        vw: window.innerWidth,
        vh: window.innerHeight,
        backdropOpacity: Number(getComputedStyle(backdrop).opacity),
        handleVisible: getComputedStyle(handle).display !== 'none',
        // 面板可用：抽屉内能取到时间列选项
        columns: dropdown.querySelectorAll('.column').length,
        options: dropdown.querySelectorAll('.option').length,
        // 触控目标抬升：首个时间列选项行几何
        optionH: (() => {
          const opt = dropdown.querySelector<HTMLElement>('.column .option')!
          return opt.getBoundingClientRect().height
        })(),
      }
    })
    expect(info.sheetOpen, '移动端展开时 sheet 应带 open').toBe(true)
    expect(info.sheetPassive, '移动端 sheet 应去 passive 变容器').toBe(false)
    expect(info.dropdownPosition, '移动端 dropdown 应静态化').toBe('static')
    expect(Math.abs(info.panelBottom - info.vh), '抽屉面板应贴视口底（≤1px 亚像素容差）').toBeLessThanOrEqual(1)
    expect(info.panelLeft, '抽屉面板应左贴视口').toBe(0)
    expect(Math.abs(info.panelRight - info.vw), '抽屉面板应右贴视口（≤1px 亚像素容差）').toBeLessThanOrEqual(1)
    expect(info.backdropOpacity, '遮罩应可见').toBeGreaterThan(0.5)
    expect(info.handleVisible, 'drag handle 应可见').toBe(true)
    expect(info.columns, '抽屉内应渲染时间列').toBe(3)
    expect(info.options, '抽屉内时间列应有可点选项').toBe(144)
    // 触控目标抬升：移动形态下时间列选项行高度 ≥44px（--oas-touch-target-min）
    expect(info.optionH, `移动形态时间选项行高度 ${Math.round(info.optionH)}px 应 ≥44px`).toBeGreaterThanOrEqual(44)
    // 抽屉内点选交互：点第一列首个可选项 → 组件进入待提交态（选中态可见）
    await host.evaluate((el) => {
      const col = el.shadowRoot!.querySelector<HTMLElement>('.column')!
      const opt = col.querySelector<HTMLElement>('.option:not(.disabled)')!
      opt.click()
    })
    const selected = await host.evaluate((el) => el.shadowRoot!.querySelectorAll('.option.selected').length)
    expect(selected, '抽屉内点选应产生选中态').toBe(3)
    // oas-close 同步收起：点遮罩
    await host.evaluate((el) => {
      const sheet = el.shadowRoot!.querySelector('oas-bottom-sheet')!
      sheet.shadowRoot!.querySelector<HTMLElement>('.backdrop')!.click()
    })
    await expect
      .poll(() => host.evaluate((el) => el.shadowRoot!.querySelector('oas-bottom-sheet')!.hasAttribute('open')))
      .toBe(false)
  } finally {
    await ctx.close()
  }
})

// —— 能力缺口 P2 批：hide-disabled-options（禁用选项隐藏而非灰显）——

test('time-picker hide-disabled-options：打烊时段（14-16 点）直接隐藏，与置灰 demo 对照', async ({ page }) => {
  await page.goto('/components/time-picker.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-time-picker#time-picker-hide-disabled')
  const host = page.locator('oas-time-picker#time-picker-hide-disabled')
  await host.scrollIntoViewIfNeeded()
  await host.locator('[part="trigger"]').click()
  await page.waitForFunction(
    () =>
      document
        .querySelector('oas-time-picker#time-picker-hide-disabled')
        ?.shadowRoot?.querySelector('[part="dropdown"]')
        ?.classList.contains('open'),
    null,
    { timeout: 5000 },
  )
  const r = await host.evaluate((el) => {
    const hourCol = el.shadowRoot!.querySelectorAll<HTMLElement>('.column')[0]!
    const texts = [...hourCol.querySelectorAll<HTMLElement>('.option')].map((o) => o.textContent)
    return {
      count: texts.length,
      missing: ['14', '15', '16'].filter((t) => !texts.includes(t)),
    }
  })
  // 小时域常数（0-23 共 24 个，时间语义域而非被测系统校准值）；列项数 + 隐藏禁用项 = 全域
  const HOUR_DOMAIN = 24
  expect(r.count, '小时列项数 = 小时全域 - 隐藏的禁用项数').toBe(HOUR_DOMAIN - r.missing.length)
  expect(r.missing, '14/15/16 应从列中消失（而非置灰）').toEqual(['14', '15', '16'])
  // 收起面板（清理现场，避免影响后续截图类断言）
  await host.evaluate((el) =>
    (el.shadowRoot!.querySelector('[part="trigger"]') as HTMLElement).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    ),
  )
})

// —— 能力缺口 D 批：timezone（「此刻」按钮按指定时区墙钟取值）——

test('time-picker timezone：此刻按钮按指定时区墙钟取值', async ({ page }) => {
  await page.goto('/components/time-picker.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#time-picker-timezone-utc')
  const host = page.locator('#time-picker-timezone-utc')
  await host.scrollIntoViewIfNeeded()
  await host.locator('[part="trigger"]').click()
  await page.waitForFunction(
    () => !!document.querySelector('#time-picker-timezone-utc')?.shadowRoot?.querySelector('[part="now"]'),
    null,
    { timeout: 5000 },
  )
  const r = await host.evaluate((el) => {
    const utc = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'UTC',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).format(new Date())
    el.shadowRoot!.querySelector<HTMLElement>('[part="now"]')!.click()
    return { value: el.getAttribute('value'), utc }
  })
  const toSec = (v: string): number => {
    const [h, m, s] = v.split(':').map(Number)
    return h! * 3600 + m! * 60 + s!
  }
  const diff = Math.abs(toSec(r.value!) - toSec(r.utc))
  expect(Math.min(diff, 86400 - diff), '此刻应取 UTC 墙钟（允许跨秒 ±1）').toBeLessThanOrEqual(1)
})
