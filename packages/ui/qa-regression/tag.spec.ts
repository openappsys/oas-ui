// 复核回归：tag——历史缺陷固化断言。

import { test, expect } from '@playwright/test'
import { up } from './helpers'

test('tag primary clickable hover 文字可读（白字）', async ({ page }) => {
  await page.goto('/components/tag.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-tag[clickable][type="primary"]')
  const tag = page.locator('oas-tag[clickable][type="primary"]').first()
  await tag.hover()
  const r = await tag.evaluate((el) => {
    const cs = getComputedStyle(el.shadowRoot!.querySelector('.tag')!)
    return { color: cs.color, bg: cs.backgroundColor }
  })
  expect(r.color).toBe('rgb(255, 255, 255)') // 白字不被主题色覆盖
  expect(r.bg).not.toBe(r.color) // 底与字不同色
})

test('tag 插槽 svg 与文字同排（宿主全局 reset display:block 不顶成竖排）', async ({ page }) => {
  // 曾现 bug：文档站全局 reset img/svg{display:block} 把插槽手写 svg 顶成块级，图标标签竖排。
  // 修复：.content 改 inline-flex（svg 被 block 化也只是横向 flex item）。
  await page.goto('/components/tag.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-tag')
  const r = await page.evaluate(() => {
    const t = [...document.querySelectorAll('oas-tag:not([icon])')].find((x) => x.querySelector(':scope > svg'))!
    const svg = t.querySelector(':scope > svg')!
    const textNode = [...t.childNodes].find((nd) => nd.nodeType === 3 && (nd.textContent ?? '').trim())!
    const range = document.createRange()
    range.selectNode(textNode)
    const tb = range.getBoundingClientRect()
    const sb = svg.getBoundingClientRect()
    return {
      sameRow: Math.abs(sb.y + sb.height / 2 - (tb.y + tb.height / 2)) <= 3,
      leftOfText: sb.x + sb.width <= tb.x + 6,
    }
  })
  expect(r.sameRow, '插槽 svg 应与文字同一行').toBe(true)
  expect(r.leftOfText, '插槽 svg 应在文字左侧').toBe(true)
})

test('tag 页事件反馈不自激：点选项 A 后消息自动关闭不再触发「标签已关闭」循环', async ({ page }) => {
  // 用户实测缺陷：tag 页 document 级 oas-close 监听未筛 target，捕获到 message 自身
  // 自动关闭派发的 oas-close（全库通用事件名）→ 弹新 message → 再关闭 → 无限自激
  await page.goto('/components/tag.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-tag-group')
  await page.locator('oas-tag-group oas-tag', { hasText: '选项 A' }).first().click()
  // 等首条「选中：a」消息自动关闭（默认时长约 3s）+ 潜在自激链至少一轮
  // audit-exception: 「3s 默认时长后自动关闭 + 自激链一轮」是时间流逝语义（定时关闭回归锁），
  // 无 DOM 信号可等；5000ms = 3s 时长 + 2s 自激链余量
  await page.waitForTimeout(5000)
  const texts = await page.evaluate(() =>
    [...document.querySelectorAll('oas-message')].map((m) => (m.textContent || '').trim()),
  )
  expect(
    texts.filter((t) => t.includes('标签已关闭')),
    '不应出现「标签已关闭」自激消息',
  ).toEqual([])
})

test.describe('tag 移动端触控目标（coarse pointer 抬升）', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 3,
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 15_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.0 Mobile/15E148 Safari/604.1',
  })

  test('coarse 下 checkable/clickable 整签高 ≥44px，关闭 × 命中区（::before）≥44px', async ({ page }) => {
    await page.goto('/components/tag.html', { waitUntil: 'domcontentloaded' })
    await up(page, 'oas-tag[checkable]')
    const r = await page.evaluate(() => {
      const tagH = (sel: string) => {
        const el = document.querySelector(sel)
        if (!el) return -1
        return el.shadowRoot!.querySelector('.tag')!.getBoundingClientRect().height
      }
      const closeable = document.querySelector('oas-tag[closable]')!
      const btn = closeable.shadowRoot!.querySelector('button')!
      const before = getComputedStyle(btn, '::before')
      return {
        checkableH: tagH('oas-tag[checkable]'),
        clickableH: tagH('oas-tag[clickable]'),
        beforeW: parseFloat(before.width),
        beforeH: parseFloat(before.height),
      }
    })
    expect(r.checkableH, 'coarse 下 checkable 整签 ≥44px').toBeGreaterThanOrEqual(44)
    expect(r.clickableH, 'coarse 下 clickable 整签 ≥44px').toBeGreaterThanOrEqual(44)
    expect(r.beforeW, 'coarse 下关闭 × 命中区宽 ≥44px').toBeGreaterThanOrEqual(44)
    expect(r.beforeH, 'coarse 下关闭 × 命中区高 ≥44px').toBeGreaterThanOrEqual(44)
  })
})

test('PC fine pointer 下 tag 零抬升：checkable 整签 24px、关闭钮命中区 24px（非 coarse 44 泄漏）', async ({ page }) => {
  // 锁定 coarse 44px 触控抬升不泄漏到桌面：PC 下整签高度不变、关闭钮命中区为 24×24
  // （F1 演进：fine 也生成 ::before 热区但 24×24——原「无伪元素」断言随目标尺寸达标演进，
  //  回归本质保留：桌面命中区不得抬到触控 44 档）
  await page.goto('/components/tag.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-tag[checkable]')
  const r = await page.evaluate(() => {
    const checkable = document.querySelector('oas-tag[checkable]')!
    const tagH = checkable.shadowRoot!.querySelector('.tag')!.getBoundingClientRect().height
    const closeable = document.querySelector('oas-tag[closable]')!
    const btn = closeable.shadowRoot!.querySelector('button')!
    const cs = getComputedStyle(btn, '::before')
    return { tagH, beforeContent: cs.content, beforeW: parseFloat(cs.width), beforeH: parseFloat(cs.height) }
  })
  expect(r.tagH, 'PC 下 checkable 整签仍为 24px').toBe(24)
  expect(r.beforeContent, 'fine 下关闭钮命中区热区在场（2.5.8 目标尺寸）').not.toBe('none')
  expect(r.beforeW, '命中热区 24px 宽（非 coarse 44 档泄漏）').toBe(24)
  expect(r.beforeH, '命中热区 24px 高（非 coarse 44 档泄漏）').toBe(24)
})
