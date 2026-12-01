// 复核回归：page-header——title 吸收、back 事件可见反馈、responsive 紧凑、ghost 钩子固化断言。

import { test, expect } from '@playwright/test'
import { up, realClick } from './helpers'

test('page-header title 吸收不残留原生 title；点返回 oas-back 有消息可见反馈；ghost 类名钩子', async ({ page }) => {
  await page.goto('/components/page-header.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-page-header')
  const r = await page.evaluate(() => {
    const headers = [...document.querySelectorAll('oas-page-header')]
    const backArias = [...document.querySelectorAll('oas-page-header[back]')].map(
      (el) => el.shadowRoot!.querySelector('[part="back"]')?.getAttribute('aria-label') ?? '',
    )
    return {
      total: headers.length,
      titleResidue: headers.filter((el) => el.hasAttribute('title')).length,
      titled: headers.filter((el) => (el.shadowRoot!.querySelector('[part="title"]')?.textContent ?? '') !== '').length,
      backCount: backArias.length,
      backAriaOk: backArias.every((a) => a.length > 0),
      ghostOk: [...document.querySelectorAll('oas-page-header[ghost]')].every((el) =>
        el.classList.contains('oas-page-header--ghost'),
      ),
    }
  })
  expect(r.total, '页面有 page-header demo').toBe(14)
  expect(r.titleResidue, 'title 吸收：宿主不残留原生 title（悬停不弹原生提示）').toBe(0)
  expect(r.titled, '标题照常渲染进可见标题区').toBe(13)
  expect(r.backCount, 'back 头部有返回钮').toBe(7)
  expect(r.backAriaOk, '返回钮有可读名称（i18n aria-label）').toBe(true)
  expect(r.ghostOk, 'ghost 变体挂宿主类名钩子（背景/分隔线规则的 CSS 入口）').toBe(true)

  // 事件反馈 demo：onoas-back → message.info 可见反馈
  await realClick(page, 'oas-page-header[onoas-back]', '[part="back"]')
  await page.waitForFunction(() => document.querySelectorAll('oas-message').length > 0, null, { timeout: 5000 })
})

test('page-header responsive 紧凑：组件宽 <768px 时 data-compact 生效、加宽后还原（ResizeObserver 驱动）', async ({
  page,
  browserName,
}) => {
  // headless WebKit 的 ResizeObserver 派发缺陷：初始通知后永久静默（实测 contentRect 持续
  // 变化但 observer 不再回调，chromium/firefox 正常）——RO 驱动行为由 chromium/firefox 覆盖，
  // 真实 Safari 归 T7 真机终验
  test.skip(browserName === 'webkit', 'headless WebKit RO 停止派发（环境怪癖，非组件缺陷）')
  await page.goto('/components/page-header.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-page-header[responsive]')
  const sel = 'oas-page-header[responsive]'
  // docs 内容列天然窄（组件 clientWidth <768）→ 紧凑布局生效
  const narrow = await page.evaluate((s) => {
    const el = document.querySelector(s)!
    return { w: el.clientWidth, compact: el.hasAttribute('data-compact') }
  }, sel)
  expect(narrow.w, 'demo 内组件宽 <768px').toBeLessThan(768)
  expect(narrow.compact, '窄宽下紧凑钩子生效').toBe(true)

  // 宿主加宽 ≥768px → RO 触发重算 → 紧凑还原（data-compact 移除）。
  // demo 容器为 flex（flex-shrink 会缩回宽度）且子项 max-width:100%，需一并解除
  await page.evaluate((s) => {
    const el = document.querySelector(s) as HTMLElement
    el.style.width = '900px'
    el.style.maxWidth = 'none'
    el.style.flex = 'none'
  }, sel)
  await expect
    .poll(
      () =>
        page.evaluate((s) => {
          const el = document.querySelector(s)!
          return { wide: el.clientWidth >= 768, compact: el.hasAttribute('data-compact') }
        }, sel),
      // RO 回调在 webkit 满载（8 worker e2e）下延迟显著——默认 5s poll 曾两轮挂（隔离跑必过）
      { timeout: 15_000 },
    )
    .toEqual({ wide: true, compact: false })

  // 恢复宿主宽度 → 紧凑重新生效。WebKit RO 怪癖：清除内联样式（style.width=''）不派发
  // RO 通知（加宽派发、恢复不派发，实测 fires 计数不变）——改用显式窄宽度（布局驱动必发），
  // 语义等价（宿主从宽回到窄）
  await page.evaluate((s) => {
    const el = document.querySelector(s) as HTMLElement
    el.style.width = '600px'
    el.style.maxWidth = 'none'
    el.style.flex = 'none'
  }, sel)
  await expect
    .poll(
      () =>
        page.evaluate((s) => {
          const el = document.querySelector(s)!
          return { narrow: el.clientWidth > 0 && el.clientWidth < 768, compact: el.hasAttribute('data-compact') }
        }, sel),
      { timeout: 15_000 },
    )
    .toEqual({ narrow: true, compact: true })
})
