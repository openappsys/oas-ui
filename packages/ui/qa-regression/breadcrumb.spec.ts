// 复核回归：breadcrumb——历史缺陷固化断言。

import { test, expect } from '@playwright/test'
import { lockInPlacePortal, up } from './helpers'

// 遗留流程套件锁定原位路径；默认 portal 行为见 breadcrumb-portal.spec.ts
test.beforeEach(async ({ page }) => {
  await lockInPlacePortal(page)
})

test('breadcrumb 折叠：超出 max-items 中间项折叠为 …，点击展开下拉、点击项派发 oas-select', async ({ page }) => {
  // 真实链接不阻止默认行为（原生跳转）。测试模拟 SPA 宿主拦截导航：capture 阶段 preventDefault，
  // 事件仍派发 oas-select（宿主可借此做路由），页面不卸载。
  // 注意：shadow DOM 内锚点点击在 document 层 target 已重定向为宿主，须用 composedPath() 找锚点。
  await page.addInitScript(() => {
    document.addEventListener(
      'click',
      (e) => {
        const a = (e.composedPath() as Array<Element | EventTarget>).find(
          (n): n is HTMLAnchorElement => n instanceof HTMLAnchorElement,
        )
        if (a && a.getAttribute('href') && a.getAttribute('href') !== '#') e.preventDefault()
      },
      true,
    )
  })
  await page.goto('/components/breadcrumb.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, 'oas-breadcrumb#bc-collapsed')
  // 折叠态：可见 item 4（首 + … + 末2），省略按钮可聚焦（aria-expanded=false）、下拉默认关闭
  const r0 = await page.evaluate(() => {
    const el = document.querySelector('oas-breadcrumb#bc-collapsed')!
    const root = el.shadowRoot!
    const btn = root.querySelector<HTMLButtonElement>('.ellipsis-btn')!
    const dd = root.querySelector<HTMLElement>('.ellipsis-dropdown')!
    return {
      itemCount: root.querySelectorAll('nav > .item').length,
      realItemCount: root.querySelectorAll('nav > .item:not(.ellipsis-wrap)').length,
      totalItems: JSON.parse(el.getAttribute('items') ?? '[]').length as number,
      btnText: btn.textContent,
      ariaExpanded: btn.getAttribute('aria-expanded'),
      ariaLabel: btn.getAttribute('aria-label'),
      open: dd.classList.contains('open'),
      hiddenLabels: [...dd.querySelectorAll('a')].map((a) => a.textContent),
      current: root.querySelector('[part="current"]')?.textContent ?? '',
    }
  })
  // 折叠语义不变量：实际可见项 = 全部项 − 收进下拉的项；可见序列 = 实际项 + 1 个 … 伪项
  expect(r0.realItemCount, '折叠态实际可见项 = 全部项 − 收进下拉的项').toBe(r0.totalItems - r0.hiddenLabels.length)
  expect(r0.itemCount - r0.realItemCount, '可见序列含且仅含 1 个 … 折叠伪项').toBe(1)
  expect(r0.btnText).toContain('…')
  expect(r0.ariaExpanded).toBe('false')
  expect(r0.ariaLabel).toBe('展开被折叠的面包屑项')
  expect(r0.open).toBe(false)
  expect(r0.hiddenLabels).toEqual(['组件', '导航', '数据展示'])
  expect(r0.current).toBe('面包屑')
  // 点击 … 展开下拉
  await page.evaluate(() => {
    const el = document.querySelector('oas-breadcrumb#bc-collapsed')!
    el.shadowRoot!.querySelector<HTMLElement>('.ellipsis-btn')!.click()
  })
  await page.waitForFunction(() => {
    const el = document.querySelector('oas-breadcrumb#bc-collapsed')!
    return el.shadowRoot!.querySelector('.ellipsis-dropdown')!.classList.contains('open')
  })
  // 点击折叠项：派发 oas-select（demo 输出可见反馈）+ 下拉关闭
  await page.evaluate(() => {
    const el = document.querySelector('oas-breadcrumb#bc-collapsed')!
    el.shadowRoot!.querySelector<HTMLElement>('.ellipsis-dropdown a')!.click()
  })
  await page.waitForFunction(() => {
    const el = document.querySelector('oas-breadcrumb#bc-collapsed')!
    return !el.shadowRoot!.querySelector('.ellipsis-dropdown')!.classList.contains('open')
  })
  const output = await page.locator('#bc-collapsed-result').textContent()
  expect(output).toContain('已点击')
})

test('breadcrumb 真实链接：原生跳转不阻止 + oas-select 照常派发（target=_blank 新窗）', async ({ page }) => {
  await page.goto('/components/breadcrumb.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, 'oas-breadcrumb#bc-real')
  // 链接为真实 <a href>（原生跳转能力保留），target=_blank 自动补 rel（第 2 个链接）
  const r = await page.evaluate(() => {
    const el = document.querySelector('oas-breadcrumb#bc-real')!
    const root = el.shadowRoot!
    const links = [...root.querySelectorAll<HTMLAnchorElement>('a[part="link"]')]
    return {
      count: links.length,
      href: links[1]!.getAttribute('href'),
      target: links[1]!.getAttribute('target'),
      rel: links[1]!.getAttribute('rel'),
    }
  })
  expect(r.href).toBe('/components')
  expect(r.target).toBe('_blank')
  expect(r.rel).toContain('noopener')
  // 点击 target=_blank 链接：新窗口打开（原生跳转）+ oas-select 派发（demo tag 反馈，页面不卸载）
  const first = page.locator('oas-breadcrumb#bc-real a[part="link"]').nth(1)
  const popup = page.waitForEvent('popup')
  await first.click()
  const pop = await popup
  expect(pop.url()).not.toBe('about:blank')
  await pop.close()
  const output = await page.locator('#bc-real-result').textContent()
  expect(output).toContain('已点击')
})

test('breadcrumb 单行省略：ellipsis 时 nav 不换行 class + 链接带全文 title', async ({ page }) => {
  await page.goto('/components/breadcrumb.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, 'oas-breadcrumb#bc-ellipsis')
  const r = await page.evaluate(() => {
    const el = document.querySelector('oas-breadcrumb#bc-ellipsis')!
    const root = el.shadowRoot!
    const nav = root.querySelector('nav')!
    const link = root.querySelector<HTMLAnchorElement>('nav > .item > [part="link"]')!
    return {
      ellipsis: nav.classList.contains('ellipsis'),
      title: link.getAttribute('title'),
    }
  })
  expect(r.ellipsis).toBe(true)
  expect(r.title).toBe('首页')
})

test('breadcrumb ellipsis 模式项下拉不被裁剪：面板 elementFromPoint 真实命中', async ({ page }) => {
  await page.goto('/components/breadcrumb.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, 'oas-breadcrumb')
  const r = await page.evaluate(async () => {
    const host = [...document.querySelectorAll('oas-breadcrumb')].find((b) =>
      (b.getAttribute('items') || '').includes('"dropdown"'),
    )
    if (!host)
      return {
        skip: 'host' as const,
        open: false,
        height: 0,
        hitInside: false,
      }
    host.scrollIntoView({ block: 'center' })
    await new Promise((res) => setTimeout(res, 300))
    const trig = host.shadowRoot!.querySelector<HTMLElement>('[aria-haspopup]')
    if (!trig)
      return {
        skip: 'trigger' as const,
        open: false,
        height: 0,
        hitInside: false,
      }
    trig.click()
    await new Promise((res) => setTimeout(res, 400))
    const panel = host.shadowRoot!.querySelector<HTMLElement>('.menu-panel.open')
    if (!panel) return { skip: null, open: false, height: 0, hitInside: false }
    const rect = panel.getBoundingClientRect()
    const hit = document.elementFromPoint(rect.left + rect.width / 2, Math.min(rect.top + 8, rect.bottom - 4))
    return {
      skip: null,
      open: true,
      height: rect.height,
      hitInside: !!hit && (host.shadowRoot!.contains(hit) || host.contains(hit)),
    }
  })
  expect(r.skip, 'demo 必须存在 dropdown 实例与触发按钮').toBeNull()
  expect(r.open, '下拉面板应打开').toBe(true)
  expect(r.height, '下拉面板应有高度').toBeGreaterThan(20)
  expect(r.hitInside, '下拉面板顶部应真实可见（不被 nav overflow 裁剪）').toBe(true)
})

// —— 缺陷回归：toolbar 溢出收纳的子项防收缩 ——
// 曾现缺陷：slotted 子项无 flex-shrink:0，窄容器下被 flex 压扁成窄条，
// scrollWidth 恒等于 clientWidth，溢出收纳判定永不触发（「···」不出现）。
// 修复：::slotted(*) flex-shrink:0，溢出真实出现后由 syncOverflow 收纳。

// 移动端专项：coarse 下折叠钮/触发器/下拉行最小高度 ≥44px；下拉面板支持 flip-down 垂直翻转（视口底部避让）
test('breadcrumb 移动端：coarse 下折叠钮与下拉行 ≥44px，面板含 flip-down 垂直翻转规则', async ({ browser }) => {
  const ctx = await browser.newContext({
    viewport: { width: 375, height: 667 },
    hasTouch: true,
    isMobile: true,
  })
  const page = await ctx.newPage()
  await lockInPlacePortal(page)
  try {
    await page.goto('/components/breadcrumb.html', {
      waitUntil: 'domcontentloaded',
    })
    await up(page, 'oas-breadcrumb')
    const r = await page.evaluate(() => {
      const el = document.createElement('oas-breadcrumb')
      el.setAttribute(
        'items',
        JSON.stringify([
          { label: '首页', href: '/' },
          { label: '组件', href: '/components' },
          { label: '导航', href: '/components/anchor' },
          { label: '面包屑', href: '/components/breadcrumb' },
          { label: '当前页' },
        ]),
      )
      el.setAttribute('collapsed', '')
      el.setAttribute('max-items', '2')
      // 同一同步 evaluate 内创建即点击：MutationObserver 微任务尚未打标，显式锁定原位路径
      el.setAttribute('portal', 'off')
      document.body.appendChild(el)
      const root = el.shadowRoot!
      const css = (window as unknown as { __oasShadowStyleText: (root: ShadowRoot) => string }).__oasShadowStyleText(
        root,
      )
      const btn = root.querySelector<HTMLElement>('.ellipsis-btn')!
      btn.click()
      const row = root.querySelector<HTMLElement>('.ellipsis-dropdown .ellipsis-item')!
      const out = {
        coarseRule: css.includes('@media (pointer: coarse)') && css.includes('--oas-touch-target-min'),
        flipDownCss: css.includes('.menu-panel.flip-down'),
        btnMin: parseFloat(getComputedStyle(btn).minHeight),
        rowMin: parseFloat(getComputedStyle(row).minHeight),
      }
      el.remove()
      return out
    })
    expect(r.coarseRule, '样式表应有 coarse 触摸目标规则').toBe(true)
    expect(r.flipDownCss, '样式表应有 flip-down 垂直翻转规则（getViewport 判定）').toBe(true)
    expect(r.btnMin, '折叠钮 coarse 下最小高度 ≥44px').toBeGreaterThanOrEqual(44)
    expect(r.rowMin, '下拉行 coarse 下最小高度 ≥44px').toBeGreaterThanOrEqual(44)
  } finally {
    await ctx.close()
  }
})
