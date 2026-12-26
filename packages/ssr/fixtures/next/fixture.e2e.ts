import { test, expect, type Page } from '@playwright/test'

/**
 * Next fixture 验收（生产构建 + `next start`）：
 * 1. 冷/热混合 locale 请求：同一进程连续请求 zh-CN / en-US / ar，再回到 zh-CN（热），逐 ID 校验文案；
 * 2. 禁 JS：DSD 快照必须自带全部文本与结构（区分服务端渲染 vs 客户端补渲染）；
 * 3. 水合：延迟客户端 chunk 后给快照 shadow 内的 style 打标，客户端注册完成后标记必须仍在
 *    （证明真水合复用原 shadow root，而不是重建）；
 * 4. tool-call 真实点击：展开/收起各一次，`oas-toggle` 每次点击恰好一次；
 * 5. 三种 locale 导航 console error/warning 与 pageerror 均为零。
 */

const CASES = [
  {
    path: '/zh-CN',
    request: 'zh-CN',
    render: 'zh-CN',
    empty: '暂无数据',
    select: '请选择',
    tool: '已完成',
    cartAll: '全选',
    codeSend: '获取验证码',
  },
  {
    path: '/en-US',
    request: 'en-US',
    render: 'en',
    empty: 'No data',
    select: 'Please select',
    tool: 'Completed',
    cartAll: 'Select all',
    codeSend: 'Get code',
  },
  {
    path: '/ar',
    request: 'ar',
    render: 'ar',
    empty: 'لا توجد بيانات',
    select: 'يرجى الاختيار',
    tool: 'مكتمل',
    cartAll: 'تحديد الكل',
    codeSend: 'الحصول على الرمز',
  },
] as const

/** map 区域名与 commerce 演示数据文本来自数据本身（与请求 locale 无关，逐 locale 断言共用） */
const MAP_REGION = '示例区域甲'
const CART_ITEM_TITLE = '咖啡豆'

const HOSTS = {
  empty: 'oas-empty',
  table: 'oas-table',
  select: 'oas-select',
  tool: 'oas-tool-call',
  map: 'oas-map',
  price: 'oas-price',
  'submit-bar': 'oas-submit-bar',
  'product-card': 'oas-product-card',
  'member-card': 'oas-member-card',
  'safe-area': 'oas-safe-area',
  'status-bar': 'oas-status-bar',
  cart: 'oas-cart',
  'goods-list': 'oas-goods-list',
  'order-list': 'oas-order-list',
  'order-card': 'oas-order-card',
  category: 'oas-category',
  ecard: 'oas-ecard',
  logistics: 'oas-logistics',
  'goods-action': 'oas-goods-action',
  coupon: 'oas-coupon',
  sku: 'oas-sku',
  filter: 'oas-filter',
  address: 'oas-address',
  invoice: 'oas-invoice',
  'time-select': 'oas-time-select',
  matrix: 'oas-matrix',
  rank: 'oas-rank',
  'chips-input': 'oas-chips-input',
  'code-button': 'oas-code-button',
  'search-bar': 'oas-search-bar',
  'rolling-text': 'oas-rolling-text',
  'number-keyboard': 'oas-number-keyboard',
  'page-loading': 'oas-page-loading',
} as const

/** 各宿主在禁 JS 快照 shadow 内应可见的固定演示文本（safe-area/status-bar 为纯 CSS 占位单独验几何） */
const SNAPSHOT_TEXT: Record<string, string> = {
  price: '1,234',
  'submit-bar': '立即结算',
  'product-card': '无线机械键盘',
  'member-card': '黄金会员',
  cart: CART_ITEM_TITLE,
  'goods-list': '商品甲',
  'order-list': '全部',
  'order-card': 'ORD-1001',
  category: '数码',
  ecard: '百元年卡',
  logistics: '派送中',
  'goods-action': '加入购物车',
  coupon: '选择优惠券',
  sku: '曜石黑',
  filter: '颜色：红色',
  address: '示例市',
  invoice: '服务费用',
  'time-select': '09:00-12:00',
  matrix: '质量',
  rank: '选项乙',
  'chips-input': 'a@example.com',
  'rolling-text': '123.45',
  'number-keyboard': '1234567890',
  'page-loading': '数据加载中',
}

/** 读自定义元素 shadow root 的文本（DSD 解析后与升级后都可用） */
async function shadowText(page: Page, caseId: keyof typeof HOSTS): Promise<string> {
  return page
    .locator(`[data-case="${caseId}"] ${HOSTS[caseId]}`)
    .evaluate((el) => (el.shadowRoot?.textContent ?? '').replace(/\s+/g, ' ').trim())
}

test.describe('Next.js App Router fixture', () => {
  test('冷/热混合 locale 请求逐 ID 语言正确且请求互不串扰', async ({ page, request }) => {
    // 顺序：zh-CN（冷）→ en-US → ar → zh-CN（热，验证无全局 locale 锁）
    const order = [...CASES, CASES[0]]

    for (const item of order) {
      // 原始响应即含 DSD 与目标语言文本（不是客户端补渲染）
      const response = await request.get(item.path)
      expect(response.status(), item.path).toBe(200)
      const html = await response.text()
      expect(html, item.path).toContain('shadowrootmode="open"')
      expect(html, item.path).toContain(`data-locale="${item.render}"`)
      expect(html, item.path).toContain(`data-request-locale="${item.request}"`)
      expect(html, `${item.path} empty`).toContain(item.empty)
      expect(html, `${item.path} tool`).toContain(item.tool)
      expect(html, `${item.path} select`).toContain(item.select)
      for (const other of CASES) {
        if (other.path === item.path) continue
        expect(html, `${item.path} 不应含 ${other.request} 文案`).not.toContain(other.empty)
        expect(html, `${item.path} 不应含 ${other.request} 文案`).not.toContain(other.tool)
        expect(html, `${item.path} 不应含 ${other.request} 文案`).not.toContain(other.select)
      }

      await page.goto(item.path)
      expect(await page.locator('main').getAttribute('data-locale')).toBe(item.render)
      expect(await page.locator('main').getAttribute('dir')).toBe(item.render === 'ar' ? 'rtl' : 'ltr')
      // 文档级语义：<html lang> 跟随内容语言（en-US 请求归一为 en），<html dir> 为 RTL/LTR
      expect(await page.locator('html').getAttribute('lang')).toBe(item.render)
      expect(await page.locator('html').getAttribute('dir')).toBe(item.render === 'ar' ? 'rtl' : 'ltr')
      await expect.poll(() => shadowText(page, 'empty'), { message: `${item.path} oas-empty` }).toContain(item.empty)
      await expect.poll(() => shadowText(page, 'table'), { message: `${item.path} oas-table` }).toContain(item.empty)
      await expect.poll(() => shadowText(page, 'select'), { message: `${item.path} oas-select` }).toContain(item.select)
      await expect.poll(() => shadowText(page, 'tool'), { message: `${item.path} oas-tool-call` }).toContain(item.tool)
      // map 区域名与 cart 商品名来自数据（locale 无关）；cart 全选文案走请求 locale
      await expect.poll(() => shadowText(page, 'map'), { message: `${item.path} oas-map` }).toContain(MAP_REGION)
      await expect
        .poll(() => shadowText(page, 'cart'), { message: `${item.path} oas-cart 全选` })
        .toContain(item.cartAll)
      await expect
        .poll(() => shadowText(page, 'cart'), { message: `${item.path} oas-cart 条目` })
        .toContain(CART_ITEM_TITLE)
    }
  })

  test('禁 JS 时 DSD 快照逐 ID 可见（服务端渲染证据）', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false })
    const page = await context.newPage()
    try {
      for (const item of CASES) {
        const response = await page.goto(item.path)
        expect(response?.status(), item.path).toBe(200)

        const snapshot = await page.evaluate((hosts) => {
          const entries: Record<string, { host: boolean; shadow: boolean; text: string }> = {}
          for (const [id, tag] of Object.entries(hosts)) {
            const el = document.querySelector(`[data-case="${id}"] ${tag}`)
            entries[id] = {
              host: el !== null,
              shadow: el?.shadowRoot !== null && el?.shadowRoot !== undefined,
              text: (el?.shadowRoot?.textContent ?? '').replace(/\s+/g, ' ').trim(),
            }
          }
          const area = document.querySelector('[data-case="safe-area"] oas-safe-area')
          const status = document.querySelector('[data-case="status-bar"] oas-status-bar')
          const submitPrice = document
            .querySelector('[data-case="submit-bar"] oas-submit-bar')
            ?.shadowRoot?.querySelector('oas-price')
          const skuPrice = document.querySelector('[data-case="sku"] oas-sku')?.shadowRoot?.querySelector('oas-price')
          const searchInput = document
            .querySelector('[data-case="search-bar"] oas-search-bar')
            ?.shadowRoot?.querySelector('input')
          const addressNameInput = document
            .querySelector('[data-case="address"] oas-address')
            ?.shadowRoot?.querySelector('input[name="name"]')
          return {
            entries,
            safeAreaHeight: area ? getComputedStyle(area).height : '',
            statusBarHeight: status ? getComputedStyle(status).height : '',
            submitInnerPriceText:
              submitPrice?.shadowRoot?.querySelector('.price')?.textContent?.replace(/\s+/g, '') ?? '',
            skuInnerPriceText: skuPrice?.shadowRoot?.querySelector('.price')?.textContent?.replace(/\s+/g, '') ?? '',
            searchBarValue: searchInput instanceof HTMLInputElement ? searchInput.value : '',
            addressNameValue: addressNameInput instanceof HTMLInputElement ? addressNameInput.value : '',
            leftoverTemplates: document.querySelectorAll('template[shadowrootmode]').length,
            clientRegistered: typeof customElements.get === 'function' && !!customElements.get('oas-empty'),
          }
        }, HOSTS)

        const expectedTexts: Record<string, string> = {
          ...SNAPSHOT_TEXT,
          empty: item.empty,
          table: item.empty,
          select: item.select,
          tool: item.tool,
          map: MAP_REGION,
          cart: `${CART_ITEM_TITLE}`,
        }
        for (const [id, tag] of Object.entries(HOSTS)) {
          if (id === 'safe-area' || id === 'status-bar' || id === 'search-bar') continue
          const expected = id === 'cart' ? item.cartAll : id === 'code-button' ? item.codeSend : expectedTexts[id]!
          const seen = snapshot.entries[id]!
          expect(seen.host, `${item.path} ${id}（${tag}）宿主存在`).toBe(true)
          expect(seen.shadow, `${item.path} ${id}（${tag}）已附加 shadow root`).toBe(true)
          expect(seen.text, `${item.path} ${id}（${tag}）文案`).toContain(expected)
        }
        // 纯 CSS 占位件无可见文本，核对解析期 shadow 与固定高度；内嵌 oas-price 嵌套 DSD 金额同步可见
        expect(snapshot.entries['safe-area']!.host && snapshot.entries['safe-area']!.shadow).toBe(true)
        expect(snapshot.entries['status-bar']!.host && snapshot.entries['status-bar']!.shadow).toBe(true)
        expect(snapshot.safeAreaHeight).toBe('24px')
        expect(snapshot.statusBarHeight).toBe('44px')
        expect(snapshot.submitInnerPriceText).toBe('¥256.00')
        expect(snapshot.skuInnerPriceText).toBe('¥199.00')
        expect(snapshot.searchBarValue).toBe('机械键盘')
        expect(snapshot.addressNameValue).toBe('张三')
        expect(snapshot.leftoverTemplates, `${item.path} DSD 模板不残留`).toBe(0)
        // 禁 JS 场景下组件不可能被注册/升级：文本只能来自服务端快照
        expect(snapshot.clientRegistered, `${item.path} 组件未注册`).toBe(false)
      }
      // 暗色同样禁 JS：token 来自根级 data-theme（proxy 把 ?theme= 提升为请求头）
      await page.goto('/zh-CN?theme=dark')
      expect(await page.evaluate(() => document.documentElement.getAttribute('data-theme'))).toBe('dark')
      await expect.poll(() => shadowText(page, 'empty')).toContain('暂无数据')
    } finally {
      await context.close()
    }
  })

  test('水合复用 DSD shadow root（style/meta 节点引用不重建）', async ({ page }) => {
    const problems: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error' || message.type() === 'warning')
        problems.push(`[console.${message.type()}] ${message.text()}`)
    })
    page.on('pageerror', (error) => problems.push(`[pageerror] ${error.message}`))

    // 延迟客户端 chunk：在升级发生前给快照节点打标（goto commit + 等 DSD 解析，不触发 load 等待链）
    await page.route('**/_next/static/**/*.js', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1200))
      await route.continue()
    })
    await page.goto('/zh-CN', { waitUntil: 'commit' })
    await page.locator('[data-case="empty"] oas-empty').waitFor({ state: 'attached' })

    const stamped = await page.evaluate((hosts) => {
      const map: Record<string, boolean> = {}
      for (const [id, tag] of Object.entries(hosts)) {
        const el = document.querySelector(`[data-case="${id}"] ${tag}`)
        const root = el?.shadowRoot
        const meta = root?.querySelector('meta[data-oas-ssr]')
        const anchor = root
          ? [...root.children].find((node) => node.tagName !== 'STYLE' && node.tagName !== 'META')
          : undefined
        if (!anchor || !meta) throw new Error(`${id} 缺少水合锚点`)
        anchor.setAttribute('data-hydration-mark', id)
        map[id] = true
      }
      return map
    }, HOSTS)
    expect(stamped).toEqual(Object.fromEntries(Object.keys(HOSTS).map((id) => [id, true])))

    // 客户端注册完成 → 组件按 DSD 指纹水合
    await page.waitForFunction((tags) => tags.every((tag) => !!customElements.get(tag)), Object.values(HOSTS), {
      timeout: 30_000,
    })
    await page.waitForTimeout(500)

    const after = await page.evaluate((hosts) => {
      const result: Record<string, { mark: string | null; meta: boolean; styleCount: number; adoptedCount: number }> =
        {}
      for (const [id, tag] of Object.entries(hosts)) {
        const el = document.querySelector(`[data-case="${id}"] ${tag}`)
        result[id] = {
          mark: el?.shadowRoot?.querySelector('[data-hydration-mark]')?.getAttribute('data-hydration-mark') ?? null,
          meta: !!el?.shadowRoot?.querySelector('meta[data-oas-ssr]'),
          styleCount: el?.shadowRoot?.querySelectorAll('style').length ?? 0,
          adoptedCount: el?.shadowRoot?.adoptedStyleSheets?.length ?? 0,
        }
      }
      return result
    }, HOSTS)
    for (const id of Object.keys(HOSTS)) {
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
    await page.goto('/zh-CN')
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
      await page.goto(item.path)
      await page.waitForFunction(() => (window as unknown as { __oasClientReady?: boolean }).__oasClientReady === true)
      await expect.poll(() => shadowText(page, 'empty')).toContain(item.empty)
    }
    expect(problems).toEqual([])
  })
})
