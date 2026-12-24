import { test, expect, type Page } from '@playwright/test'

/**
 * Astro fixture 验收（`astro build` + `astro preview`，Node standalone SSR）。
 *
 * 验收面与 next / nuxt fixture 对齐，但宿主是 Astro 的 .astro 页面：
 * 1. 冷/热混合 locale 请求：同一 Node 进程连续请求 zh-CN / en-US / ar，再回到 zh-CN（热），
 *    原始响应即含 DSD（`<template shadowrootmode="open">` + SSR 指纹），逐 locale 校验文案且互不串扰；
 * 2. 禁 JS：DSD 快照必须自带全部文本与结构（服务端渲染证据，而不是客户端补渲染）；
 * 3. 水合：延迟 Astro 的客户端 bundle 后给快照 shadow 内的 style 打标，组件注册完成后
 *    **同一个 ShadowRoot 对象**、style 标记仍在、指纹 meta 被消费（真水合复用，不重建不重复注入样式）；
 * 4. tool-call 真实点击：展开/收起各一次，`oas-toggle` 每次点击恰好一次；
 * 5. 多 locale 导航 console error/warning 与 pageerror 均为零。
 *
 * 构建前提：`astro preview` 只服务 `dist/` 的预构建产物。修改主仓 `@oas-ui/*` 后必须先在本目录
 * `pnpm build`；旧客户端 bundle 缺少当前水合语义（如静态 `<style>` 置换为共享 `adoptedStyleSheets`），
 * 会让水合用例误红。
 */

const CASES = [
  { locale: 'zh-CN', render: 'zh-CN', empty: '暂无数据', dir: 'ltr' },
  { locale: 'en-US', render: 'en', empty: 'No data', dir: 'ltr' },
  { locale: 'ar', render: 'ar', empty: 'لا توجد بيانات', dir: 'rtl' },
] as const

const HOSTS = {
  empty: 'oas-empty',
  button: 'oas-button',
  tool: 'oas-tool-call',
} as const

const url = (locale: string, theme = 'light') => `/?locale=${encodeURIComponent(locale)}&theme=${theme}`

/** 读自定义元素 shadow root 的文本（DSD 解析后与升级后都可用） */
async function shadowText(page: Page, caseId: keyof typeof HOSTS): Promise<string> {
  return page
    .locator(`[data-case="${caseId}"] ${HOSTS[caseId]}`)
    .evaluate((el) => (el.shadowRoot?.textContent ?? '').replace(/\s+/g, ' ').trim())
}

test.describe('Astro fixture', () => {
  test('冷/热混合 locale 请求逐 ID 语言正确且请求互不串扰', async ({ page, request }) => {
    // 顺序：zh-CN（冷）→ en-US → ar → zh-CN（热，验证渲染器无全局 locale 锁）
    const order = [...CASES, CASES[0]]

    for (const item of order) {
      // 原始响应即含 DSD 与目标语言文本（不是客户端补渲染）
      const response = await request.get(url(item.locale))
      expect(response.status(), item.locale).toBe(200)
      const html = await response.text()
      expect(html, item.locale).toContain('shadowrootmode="open"')
      expect(html, item.locale).toContain('data-oas-ssr="oas-empty"')
      expect(html, item.locale).toContain('data-oas-ssr="oas-button"')
      expect(html, item.locale).toContain('data-oas-ssr="oas-tool-call"')
      expect(html, item.locale).toContain(`data-locale="${item.render}"`)
      expect(html, item.locale).toContain(`data-request-locale="${item.locale}"`)
      expect(html, `${item.locale} empty`).toContain(item.empty)
      for (const other of CASES) {
        if (other.locale === item.locale) continue
        expect(html, `${item.locale} 不应含 ${other.locale} 文案`).not.toContain(other.empty)
      }

      await page.goto(url(item.locale))
      expect(await page.locator('main').getAttribute('data-locale')).toBe(item.render)
      expect(await page.locator('html').getAttribute('lang')).toBe(item.locale)
      expect(await page.locator('html').getAttribute('dir')).toBe(item.dir)
      await expect.poll(() => shadowText(page, 'empty')).toContain(item.empty)
    }
  })

  test('禁 JS 时 DSD 快照逐 ID 可见（服务端渲染证据）', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false })
    const page = await context.newPage()
    try {
      for (const item of CASES) {
        const response = await page.goto(url(item.locale))
        expect(response?.status(), item.locale).toBe(200)

        const snapshot = await page.evaluate(() => {
          const read = (id: string, tag: string) => {
            const el = document.querySelector(`[data-case="${id}"] ${tag}`)
            return {
              host: el !== null,
              shadow: !!el?.shadowRoot,
              text: (el?.shadowRoot?.textContent ?? '').replace(/\s+/g, ' ').trim(),
            }
          }
          return {
            empty: read('empty', 'oas-empty'),
            button: read('button', 'oas-button'),
            tool: read('tool', 'oas-tool-call'),
            // DSD 模板已被 HTML 解析器消费：页面上不应残留可再次解析的 shadowrootmode 模板
            leftoverTemplates: document.querySelectorAll('template[shadowrootmode]').length,
            clientRegistered: typeof customElements.get === 'function' && !!customElements.get('oas-empty'),
          }
        })

        for (const [id, expected] of [
          ['empty', item.empty],
          // button 文案走 light DOM slot，shadow 内只有样式与插槽占位
          ['button', 'Create project'],
          ['tool', 'Search the API reference'],
        ] as const) {
          const seen = snapshot[id]
          expect(seen.host, `${item.locale} ${id} 宿主存在`).toBe(true)
          expect(seen.shadow, `${item.locale} ${id} 已附加 shadow root`).toBe(true)
          if (id === 'button') {
            // slot 内容不在 shadow 内：读宿主 light DOM
            const light = await page
              .locator('[data-case="button"] oas-button')
              .evaluate((el) => (el.textContent ?? '').replace(/\s+/g, ' ').trim())
            expect(light, `${item.locale} ${id} slot 文案`).toContain(expected)
          } else {
            expect(seen.text, `${item.locale} ${id} 文案`).toContain(expected)
          }
        }
        expect(snapshot.leftoverTemplates, `${item.locale} DSD 模板不残留`).toBe(0)
        // 禁 JS 场景下组件不可能被注册/升级：文本只能来自服务端快照
        expect(snapshot.clientRegistered, `${item.locale} 组件未注册`).toBe(false)
      }

      // 暗色同样禁 JS：token 由主题 CSS 的 [data-theme='dark'] 提供
      await page.goto(url('zh-CN', 'dark'))
      expect(await page.evaluate(() => document.documentElement.getAttribute('data-theme'))).toBe('dark')
      await expect.poll(() => shadowText(page, 'empty')).toContain('暂无数据')
    } finally {
      await context.close()
    }
  })

  test('水合复用 DSD shadow root（同一 ShadowRoot 对象、style/meta 节点不重建）', async ({ page }) => {
    const problems: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error' || message.type() === 'warning')
        problems.push(`[console.${message.type()}] ${message.text()}`)
    })
    page.on('pageerror', (error) => problems.push(`[pageerror] ${error.message}`))

    // 延迟 Astro 的客户端 bundle：在组件注册前登记 ShadowRoot 引用、指纹并给快照 style 打标
    await page.route('**/_astro/*.js', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1200))
      await route.continue()
    })
    await page.goto(url('zh-CN'), { waitUntil: 'commit' })
    await page.locator('[data-case="empty"] oas-empty').waitFor({ state: 'attached' })

    const stamped = await page.evaluate(() => {
      const w = window as unknown as { __dsdRoots?: Record<string, ShadowRoot | null> }
      w.__dsdRoots = {}
      const map: Record<string, boolean> = {}
      for (const [id, tag] of Object.entries({
        empty: 'oas-empty',
        button: 'oas-button',
        tool: 'oas-tool-call',
      })) {
        const el = document.querySelector(`[data-case="${id}"] ${tag}`)
        const root = el?.shadowRoot ?? null
        w.__dsdRoots[id] = root
        const meta = root?.querySelector('meta[data-oas-ssr]')
        const anchor = root
          ? [...root.children].find((node) => node.tagName !== 'STYLE' && node.tagName !== 'META')
          : undefined
        if (!anchor || !meta) throw new Error(`${id} 缺少水合锚点`)
        anchor.setAttribute('data-hydration-mark', id)
        map[id] = true
      }
      return map
    })
    expect(stamped).toEqual({ empty: true, button: true, tool: true })

    // 客户端注册完成 → 组件按 DSD 指纹水合
    await page.waitForFunction(
      () =>
        (window as unknown as { __oasClientReady?: boolean }).__oasClientReady === true &&
        ['oas-empty', 'oas-button', 'oas-tool-call'].every((tag) => !!customElements.get(tag)),
      undefined,
      { timeout: 30_000 },
    )
    await page.waitForTimeout(500)

    const after = await page.evaluate(() => {
      const w = window as unknown as { __dsdRoots: Record<string, ShadowRoot | null> }
      const result: Record<
        string,
        { sameRoot: boolean; mark: string | null; meta: boolean; styleCount: number; adoptedCount: number }
      > = {}
      for (const [id, tag] of Object.entries({
        empty: 'oas-empty',
        button: 'oas-button',
        tool: 'oas-tool-call',
      })) {
        const root = document.querySelector(`[data-case="${id}"] ${tag}`)?.shadowRoot ?? null
        result[id] = {
          sameRoot: root !== null && root === w.__dsdRoots[id],
          mark: root?.querySelector('[data-hydration-mark]')?.getAttribute('data-hydration-mark') ?? null,
          meta: !!root?.querySelector('meta[data-oas-ssr]'),
          styleCount: root?.querySelectorAll('style').length ?? 0,
          adoptedCount: root?.adoptedStyleSheets?.length ?? 0,
        }
      }
      return result
    })
    for (const id of Object.keys(HOSTS)) {
      expect(after[id]?.sameRoot, `${id} 的 shadow root 被重建（水合未复用解析期快照）`).toBe(true)
      expect(after[id]?.mark, `${id} 的快照锚点节点被重建（水合未复用快照）`).toBe(id)
      expect(after[id]?.meta, `${id} 的 SSR 指纹 meta 未被消费（hydrate 未接管，走了 render 重建）`).toBe(false)
      // 静态 <style> 置换为共享 adoptedStyleSheets（零重复样式表）
      expect(after[id]?.styleCount, `${id} 水合后 shadow 内静态 style 数量`).toBe(0)
      expect(after[id]?.adoptedCount, `${id} 水合后共享 sheet 数量`).toBeGreaterThan(0)
    }
    // 水合后仍是同一语言文案
    await expect.poll(() => shadowText(page, 'empty')).toContain('暂无数据')
    expect(problems).toEqual([])
  })

  test('tool-call 点击展开/收起，oas-toggle 每次点击恰好一次', async ({ page }) => {
    await page.goto(url('zh-CN'))
    await page.waitForFunction(() => !!customElements.get('oas-tool-call'))

    const host = page.locator('[data-case="tool"] oas-tool-call')
    const head = host.locator('[part="head"]')
    const body = host.locator('[part="body"]')
    await expect(head).toHaveAttribute('aria-expanded', 'false')
    await expect(body).toBeHidden()

    await page.evaluate(() => {
      const el = document.querySelector('[data-case="tool"] oas-tool-call')
      const events: Array<{ open: boolean; name: string }> = []
      ;(window as unknown as { __toggleEvents: typeof events }).__toggleEvents = events
      el?.addEventListener('oas-toggle', (event) => {
        events.push((event as CustomEvent).detail)
      })
    })

    await head.click()
    await expect(head).toHaveAttribute('aria-expanded', 'true')
    await expect(body).toBeVisible()
    await expect.poll(() => host.getAttribute('open')).toBe('')

    await head.click()
    await expect(head).toHaveAttribute('aria-expanded', 'false')
    await expect(body).toBeHidden()
    await expect.poll(() => host.getAttribute('open')).toBeNull()

    const events = await page.evaluate(
      () => (window as unknown as { __toggleEvents: Array<{ open: boolean; name: string }> }).__toggleEvents,
    )
    expect(events).toEqual([
      { open: true, name: 'search_docs' },
      { open: false, name: 'search_docs' },
    ])
  })

  test('locale 导航 console error/warning 与 pageerror 均为零', async ({ page }) => {
    const problems: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error' || message.type() === 'warning')
        problems.push(`[console.${message.type()}] ${message.text()}`)
    })
    page.on('pageerror', (error) => problems.push(`[pageerror] ${error.message}`))

    for (const item of CASES) {
      await page.goto(url(item.locale))
      await page.waitForFunction(() => (window as unknown as { __oasClientReady?: boolean }).__oasClientReady === true)
      await expect.poll(() => shadowText(page, 'empty')).toContain(item.empty)
    }
    expect(problems).toEqual([])
  })
})
