// 复核回归：pagination——历史缺陷固化断言。

import { test, expect } from '@playwright/test'
import { gotoFixture, up } from './helpers'

test('pagination 宿主声明式 hidden 不被 update 撕掉（动态 total 触发重渲后仍隐藏）', async ({ page }) => {
  // 曾现 bug：update() 在非 hide-on-single 分支末尾无条件 removeAttribute('hidden')，
  // React/Vue 声明式宿主的 hidden 在 total/current 变化时被组件撕掉 → 元素意外可见。
  // 本用例用 demo 里真实驱动 total 变化的按钮（#pagination-boundary-inc → total 30→300）
  // 触发 update，断言宿主 hidden 保留。
  await page.goto('/components/pagination.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#pagination-boundary')
  const result = await page.evaluate(() => {
    return new Promise<{ totalChanged: boolean; hiddenKept: boolean }>((resolve) => {
      const el = document.querySelector('#pagination-boundary')!
      const btn = document.querySelector('#pagination-boundary-inc')!
      let tries = 0
      const attempt = () => {
        el.setAttribute('hidden', '')
        // demo onMounted 把 click 监听绑到宿主上（同步 setAttribute total=300）
        btn.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
        const totalChanged = el.getAttribute('total') === '300'
        const hiddenKept = el.hasAttribute('hidden')
        if (totalChanged || tries > 20) resolve({ totalChanged, hiddenKept })
        else {
          tries++
          setTimeout(attempt, 100)
        }
      }
      attempt()
    })
  })
  expect(result.totalChanged, 'demo 按钮应已触发 total 变化（update 确实发生）').toBe(true)
  expect(result.hiddenKept, 'total 变化触发 update 后宿主 hidden 应保留').toBe(true)
  await page.evaluate(() => {
    document.querySelector('#pagination-boundary')!.removeAttribute('hidden')
  })
})

test('pagination 宿主 hidden + hide-on-single 叠加：多页恢复不误摘宿主 hidden', async ({ page }) => {
  // 单属性 world 下组件只能摘除自己因 hide-on-single 写入的 hidden：宿主声明式隐藏时组件
  // 不取得所有权，恢复多页后宿主的 hidden 必须原样保留。
  await page.goto('/components/pagination.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-pagination')
  const kept = await page.evaluate(() => {
    const el = document.createElement('oas-pagination')
    el.setAttribute('hide-on-single', '')
    el.setAttribute('total', '8')
    el.setAttribute('page-size', '10')
    el.setAttribute('hidden', '') // 宿主声明式隐藏（先于组件自隐）
    document.body.appendChild(el)
    const hiddenAtSingle = el.hasAttribute('hidden')
    el.setAttribute('total', '50') // 多页 → hide-on-single 恢复
    const hiddenAfterGrow = el.hasAttribute('hidden')
    el.remove()
    return { hiddenAtSingle, hiddenAfterGrow }
  })
  expect(kept.hiddenAtSingle, '单页时宿主 hidden 应在').toBe(true)
  expect(kept.hiddenAfterGrow, 'hide-on-single 恢复不得误摘宿主 hidden').toBe(true)
})

// 移动端专项：coarse pointer 下页码/前后钮/条数切换/跳转输入最小高度 ≥44px（触控目标抬升）
test('pagination 移动端：coarse 下可点元素最小高度 ≥44px（--oas-touch-target-min）', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true })
  const page = await ctx.newPage()
  try {
    await page.goto('/components/pagination.html', { waitUntil: 'domcontentloaded' })
    await up(page, 'oas-pagination')
    const r = await page.evaluate(() => {
      const root = document.querySelector('oas-pagination')!.shadowRoot!
      const css = (window as unknown as { __oasShadowStyleText: (root: ShadowRoot) => string }).__oasShadowStyleText(
        root,
      )
      const pick = (sel: string) => parseFloat(getComputedStyle(root.querySelector(sel) as HTMLElement).minHeight)
      return {
        coarseRule: css.includes('@media (pointer: coarse)') && css.includes('--oas-touch-target-min'),
        pageMin: pick('[part="page"]'),
        prevMin: pick('[part="prev"]'),
      }
    })
    expect(r.coarseRule, '样式表应有 coarse 触摸目标规则').toBe(true)
    expect(r.pageMin, '页码钮 coarse 下最小高度 ≥44px').toBeGreaterThanOrEqual(44)
    expect(r.prevMin, '前后钮 coarse 下最小高度 ≥44px').toBeGreaterThanOrEqual(44)
  } finally {
    await ctx.close()
  }
})

test('pagination 受控宿主筛选收缩 total / 调大 page-size：current 微任务归一化回写且 oas-change 单次无回声循环', async ({
  page,
}) => {
  const errors = await gotoFixture(page, {
    body: `<oas-pagination id="pg" current="5" total="100" page-size="10"></oas-pagination>`,
    waitFor: ['oas-pagination'],
  })
  await page.evaluate(() => {
    const pg = document.querySelector('#pg')!
    const events: Array<{ page: number; pageSize: number }> = []
    ;(window as unknown as { __pgEvents: typeof events }).__pgEvents = events
    pg.addEventListener('oas-change', (e) => {
      const d = (e as CustomEvent<{ page: number; pageSize: number }>).detail
      events.push({ page: d.page, pageSize: d.pageSize })
      // 受控宿主标准回声：回写 current（同值不得触发二次事件）
      pg.setAttribute('current', String(d.page))
    })
  })

  // ① 宿主筛选使 total 100 → 15（共 2 页）：current 归一化为末页 '2'，恰 1 次 oas-change
  await page.evaluate(() => document.querySelector('#pg')!.setAttribute('total', '15'))
  await expect.poll(() => page.evaluate(() => document.querySelector('#pg')!.getAttribute('current'))).toBe('2')
  await page.waitForFunction(() => (window as unknown as { __pgEvents: unknown[] }).__pgEvents.length === 1)
  const afterShrink = await page.evaluate(() => ({
    current: document.querySelector('#pg')!.getAttribute('current'),
    active: document.querySelector('#pg')!.shadowRoot!.querySelector('[part="page"][aria-current="true"]')?.textContent,
    events: (window as unknown as { __pgEvents: unknown[] }).__pgEvents,
  }))
  expect(afterShrink).toEqual({ current: '2', active: '2', events: [{ page: 2, pageSize: 10 }] })

  // ② 同帧批量改 current=5 + total=100 + page-size=50（共 2 页）：current 归一化为 '2'，累计 2 次事件（无回声死循环）
  await page.evaluate(() => {
    const pg = document.querySelector('#pg')!
    pg.setAttribute('current', '5')
    pg.setAttribute('total', '100')
    pg.setAttribute('page-size', '50')
  })
  await expect.poll(() => page.evaluate(() => document.querySelector('#pg')!.getAttribute('current'))).toBe('2')
  await page.waitForFunction(() => (window as unknown as { __pgEvents: unknown[] }).__pgEvents.length === 2)
  const afterResize = await page.evaluate(() => ({
    current: document.querySelector('#pg')!.getAttribute('current'),
    active: document.querySelector('#pg')!.shadowRoot!.querySelector('[part="page"][aria-current="true"]')?.textContent,
    events: (window as unknown as { __pgEvents: unknown[] }).__pgEvents,
  }))
  expect(afterResize).toEqual({
    current: '2',
    active: '2',
    events: [
      { page: 2, pageSize: 10 },
      { page: 2, pageSize: 50 },
    ],
  })
  expect(errors, `console/pageerror 零告警：${errors.join(' | ')}`).toEqual([])
})
