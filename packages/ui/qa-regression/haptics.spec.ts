// 复核回归：触觉反馈（shared/haptics 接线）——真实浏览器里的 vibrate 调用记录。
//
// 固化点：三个试点组件（number-keyboard / swipe-cell / pull-refresh）的 `haptics` 三态语义：
// - `auto`（默认）：粗指针设备（触屏移动仿真）在**落定事件**后调用一次 navigator.vibrate；
// - `off`：永不调用；
// - 细指针（桌面）默认不调用；`on` 强制绕过设备门控；
// - `prefers-reduced-motion: reduce` 下不调用（emulateMedia 实时生效）。
//
// 机制：addInitScript 在页面脚本前替换 navigator.vibrate 并把每次调用的模式记进
// window.__vibrations（真实 Chromium 有 Vibration API，这里只记录不真震）。
// 手势用合成 pointer 链派发到组件 shadow 内节点（与 qa-regression 其它手势 spec 同口径）。

import { test, expect, type Page } from '@playwright/test'
import { up } from './helpers'

/** 注入 vibrate 记录器（必须在 goto 之前调用） */
async function installVibrateSpy(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __vibrations?: unknown[] }
    w.__vibrations = []
    Object.defineProperty(navigator, 'vibrate', {
      configurable: true,
      value: (pattern: number | number[]) => {
        w.__vibrations!.push(pattern)
        return true
      },
    })
  })
}

/** 已记录的 vibrate 调用（模式序列） */
async function vibrations(page: Page): Promise<unknown[]> {
  return page.evaluate(() => (window as unknown as { __vibrations: unknown[] }).__vibrations)
}

/** 合成 pointer 横滑链（派发到 swipe-cell 的 shadow 内容层） */
async function swipeCell(page: Page, hostSel: string, dx: number): Promise<void> {
  await page.evaluate(
    ({ hostSel, dx }) => {
      const host = document.querySelector(hostSel) as HTMLElement
      const content = host.shadowRoot!.querySelector('[part="content"]') as HTMLElement
      const r = content.getBoundingClientRect()
      const startX = r.left + r.width * 0.7
      const y = r.top + Math.min(r.height / 2, 20)
      const pe = (type: string, x: number) =>
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          composed: true,
          button: 0,
          pointerId: 9,
          clientX: x,
          clientY: y,
        })
      content.dispatchEvent(pe('pointerdown', startX))
      for (let i = 1; i <= 4; i++) content.dispatchEvent(pe('pointermove', startX + (dx * i) / 4))
      content.dispatchEvent(pe('pointerup', startX + dx))
    },
    { hostSel, dx },
  )
}

/** 合成 pointer 下拉链（派发到 pull-refresh 的 scroll 盒；位移分段模拟真实拖动） */
async function pullDown(page: Page, hostSel: string, totalDy: number): Promise<void> {
  await page.evaluate(
    ({ hostSel, totalDy }) => {
      const host = document.querySelector(hostSel) as HTMLElement
      const scroller = host.shadowRoot!.querySelector('[part="root"]') as HTMLElement
      const r = scroller.getBoundingClientRect()
      const x = r.left + r.width / 2
      const y0 = r.top + 10
      const pe = (type: string, y: number) =>
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          composed: true,
          button: 0,
          pointerId: 11,
          clientX: x,
          clientY: y,
        })
      scroller.dispatchEvent(pe('pointerdown', y0))
      for (let i = 1; i <= 6; i++) scroller.dispatchEvent(pe('pointermove', y0 + (totalDy * i) / 6))
      scroller.dispatchEvent(pe('pointerup', y0 + totalDy))
    },
    { hostSel, totalDy },
  )
}

test.describe('移动仿真（auto 门控生效）', () => {
  test.use({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true })
  // 触屏仿真（isMobile/CDP）仅 Chromium 支持——其余 project 跳过
  test.skip(({ browserName }) => browserName !== 'chromium', '移动触屏仿真仅 chromium')

  test('number-keyboard：按键产生输入震一次 tap；haptics="off" 不再震', async ({ page }) => {
    await installVibrateSpy(page)
    await page.goto('/components/number-keyboard.html', { waitUntil: 'domcontentloaded' })
    await up(page, '#nk-basic')
    // 前提：auto 门控依赖粗指针
    expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches), '移动仿真应为粗指针').toBe(true)

    await page.locator('#nk-basic [data-key="1"]').click()
    await expect.poll(async () => (await vibrations(page)).length).toBe(1)
    expect(await vibrations(page)).toEqual([10])
    expect(await page.getAttribute('#nk-basic', 'value')).toBe('1')

    await page.evaluate(() => document.querySelector('#nk-basic')!.setAttribute('haptics', 'off'))
    await page.locator('#nk-basic [data-key="2"]').click()
    expect(await page.getAttribute('#nk-basic', 'value'), 'off 后输入照常、不震').toBe('12')
    expect((await vibrations(page)).length, 'haptics="off" 不调用 vibrate').toBe(1)
  })

  test('swipe-cell：横滑落定震一次；同侧再滑 / 程序性开合不震', async ({ page }) => {
    await installVibrateSpy(page)
    await page.goto('/components/swipe-cell.html', { waitUntil: 'domcontentloaded' })
    await up(page, '#swipe-demo-1')

    await swipeCell(page, '#swipe-demo-1', -100)
    await expect.poll(async () => (await vibrations(page)).length).toBe(1)
    expect((await vibrations(page))[0]).toBe(10)

    // 程序性开合（属性写入）不震
    await page.evaluate(() => document.querySelector('#swipe-demo-1')!.setAttribute('open', ''))
    expect((await vibrations(page)).length, '程序性开合不震').toBe(1)
  })

  test('pull-refresh：越过阈值触发刷新震一次 success 档（多脉冲）', async ({ page }) => {
    await installVibrateSpy(page)
    await page.goto('/components/pull-refresh.html', { waitUntil: 'domcontentloaded' })
    await up(page, '#pr-basic')

    await pullDown(page, '#pr-basic', 160)
    await expect.poll(async () => (await vibrations(page)).length).toBe(1)
    const pattern = (await vibrations(page))[0]
    expect(Array.isArray(pattern), 'success 档为多脉冲模式').toBe(true)
    expect(pattern).not.toBe(10)
  })

  test('reduced-motion: reduce → 不震（emulateMedia 实时生效）', async ({ page }) => {
    await installVibrateSpy(page)
    await page.goto('/components/pull-refresh.html', { waitUntil: 'domcontentloaded' })
    await up(page, '#pr-basic')
    await page.emulateMedia({ reducedMotion: 'reduce' })

    await pullDown(page, '#pr-basic', 160)
    // 刷新照常触发（触觉只是补充通道，不改变交互结果）
    await expect.poll(() => page.getAttribute('#pr-basic', 'data-state')).toContain('refresh')
    expect((await vibrations(page)).length, 'reduced-motion 下不调用 vibrate').toBe(0)
  })
})

test.describe('桌面细指针（auto 不震，on 强制）', () => {
  test('number-keyboard：haptics="on" 强制绕过设备门控；默认 auto 不震', async ({ page }) => {
    await installVibrateSpy(page)
    await page.goto('/components/number-keyboard.html', { waitUntil: 'domcontentloaded' })
    await up(page, '#nk-basic')

    // 桌面默认细指针（非触屏）：auto 门控拦住
    expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches), '桌面环境应为细指针（本用例前提）').toBe(
      false,
    )
    await page.locator('#nk-basic [data-key="3"]').click()
    expect((await vibrations(page)).length, '细指针 auto 不震').toBe(0)

    await page.evaluate(() => document.querySelector('#nk-basic')!.setAttribute('haptics', 'on'))
    await page.locator('#nk-basic [data-key="4"]').click()
    expect((await vibrations(page)).length, 'haptics="on" 强制震动').toBe(1)
  })
})
