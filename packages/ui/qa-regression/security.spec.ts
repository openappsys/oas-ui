import { expect, test } from '@playwright/test'

const PAYLOAD = 'red" onload="window.__oas_xss=1'

test('安全：URL/SVG 属性注入不产生可执行属性', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })

  await page.goto('/components/button.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => customElements.get('oas-button') != null)
  const button = await page.evaluate(async () => {
    const el = document.createElement('oas-button')
    el.setAttribute('href', 'javascript:window.__oas_xss=1')
    el.textContent = 'unsafe'
    document.body.appendChild(el)
    await new Promise((resolve) => setTimeout(resolve, 0))
    return {
      anchor: !!el.shadowRoot?.querySelector('a'),
      xss: (window as unknown as { __oas_xss?: number }).__oas_xss ?? 0,
    }
  })
  expect(button.anchor).toBe(false)
  expect(button.xss).toBe(0)

  await page.goto('/components/qrcode.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => customElements.get('oas-qrcode') != null)
  const qrcode = await page.evaluate(async (payload) => {
    const el = document.createElement('oas-qrcode')
    el.setAttribute('value', 'HELLO')
    el.setAttribute('color', payload)
    el.setAttribute('bg-color', payload)
    document.body.appendChild(el)
    await new Promise((resolve) => setTimeout(resolve, 0))
    return {
      injected: [...(el.shadowRoot?.querySelectorAll('*') ?? [])].some(
        (node) => node.hasAttribute('onload') || node.hasAttribute('onmouseover'),
      ),
      xss: (window as unknown as { __oas_xss?: number }).__oas_xss ?? 0,
    }
  }, PAYLOAD)
  expect(qrcode.injected).toBe(false)
  expect(qrcode.xss).toBe(0)

  await page.goto('/components/tag.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => customElements.get('oas-tag') != null)
  const tag = await page.evaluate(async (payload) => {
    const el = document.createElement('oas-tag')
    el.setAttribute('href', payload)
    el.textContent = 'unsafe'
    document.body.appendChild(el)
    await new Promise((resolve) => setTimeout(resolve, 0))
    return {
      injected: [...(el.shadowRoot?.querySelectorAll('*') ?? [])].some(
        (node) => node.hasAttribute('onload') || node.hasAttribute('onmouseover'),
      ),
      xss: (window as unknown as { __oas_xss?: number }).__oas_xss ?? 0,
    }
  }, PAYLOAD)
  expect(tag.injected).toBe(false)
  expect(tag.xss).toBe(0)
  expect(errors).toEqual([])
})

// ---- oas-icon src 远程 SVG 消毒回归：真实浏览器解析语义下（div.innerHTML 上下文中
// foreignObject 内 img-onerror 曾真实执行），XML 模式 inert 解析 + 白名单消毒后不可达 ----
test('安全：oas-icon src 远程 SVG 消毒（img-onerror / svg-onload / script 不执行，合法图标正常渲染）', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })

  await page.route('**/xss-icon-payload.svg', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body:
        '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 24 24" onload="window.__oas_xss=1">' +
        '<foreignObject><img src="x" onerror="window.__oas_xss=1"/></foreignObject>' +
        '<script>window.__oas_xss=1</script>' +
        '<animate attributeName="href" values="javascript:window.__oas_xss=1"/>' +
        '<a xlink:href="javascript:window.__oas_xss=1"><path d="M-1 -1"/></a>' +
        '<use href="data:image/svg+xml;base64,PHN2Zz48L3N2Zz4="/>' +
        '<path d="M2 2" onclick="window.__oas_xss=1" style="background:url(javascript:window.__oas_xss=1)"/>' +
        '</svg>',
    }),
  )
  await page.route('**/xss-icon-legit.svg', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body:
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" stroke="currentColor" fill-rule="evenodd">' +
        '<defs><linearGradient id="lg"><stop offset="0" stop-color="#f00"/><stop offset="1" stop-color="#00f"/></linearGradient>' +
        '<clipPath id="cp"><circle cx="12" cy="12" r="9"/></clipPath></defs>' +
        '<title><![CDATA[合法图标]]></title>' +
        '<g clip-path="url(#cp)"><path d="M1 1 L5 5" fill="url(#lg)" stroke-linecap="round"/><use href="#cp"/></g></svg>',
    }),
  )

  await page.goto('/components/icon.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => customElements.get('oas-icon') != null)
  await page.evaluate((payload) => {
    const [src, id] = payload.split('#')
    const el = document.createElement('oas-icon')
    el.setAttribute('src', src!)
    el.id = id!
    document.body.appendChild(el)
  }, '/xss-icon-payload.svg#e2e-xss-icon-evil')
  await page.evaluate((payload) => {
    const [src, id] = payload.split('#')
    const el = document.createElement('oas-icon')
    el.setAttribute('src', src!)
    el.id = id!
    document.body.appendChild(el)
  }, '/xss-icon-legit.svg#e2e-xss-icon-legit')
  // 轮询到远程内容写入完成（不依赖固定延时）
  await page.waitForFunction(
    () =>
      document.querySelector('#e2e-xss-icon-evil')?.shadowRoot?.querySelector('path') != null &&
      document.querySelector('#e2e-xss-icon-legit')?.shadowRoot?.querySelector('g > path') != null,
    undefined,
    { timeout: 10_000 },
  )
  const result = await page.evaluate(() => {
    const audit = (
      root: ShadowRoot | null,
    ): { bad: string[]; d: string | null; useHrefs: string[]; styles: string[] } => {
      if (!root) return { bad: ['no-shadow'], d: null, useHrefs: [], styles: [] }
      const bad: string[] = []
      for (const tag of [
        'script',
        'foreignObject',
        'img',
        'image',
        'iframe',
        'animate',
        'animateTransform',
        'animateMotion',
        'set',
        'discard',
        'a',
      ]) {
        if (root.querySelector(tag)) bad.push(tag)
      }
      for (const node of root.querySelectorAll('*')) {
        for (const attr of Array.from(node.attributes)) {
          if (attr.name.toLowerCase().startsWith('on')) bad.push(`${attr.name}@${node.tagName}`)
        }
      }
      return {
        bad,
        d: root.querySelector('path')?.getAttribute('d') ?? null,
        useHrefs: [...root.querySelectorAll('use')].map((u) => u.getAttribute('href') ?? ''),
        styles: [...root.querySelectorAll('[style]')].map((n) => n.getAttribute('style') ?? ''),
      }
    }
    const evilRoot = document.querySelector('#e2e-xss-icon-evil')!.shadowRoot
    const legitRoot = document.querySelector('#e2e-xss-icon-legit')!.shadowRoot
    return {
      xss: (window as unknown as { __oas_xss?: number }).__oas_xss ?? 0,
      evil: audit(evilRoot),
      legitTitle: legitRoot?.querySelector('title')?.textContent ?? null,
      legitFill: legitRoot?.querySelector('g > path')?.getAttribute('fill') ?? null,
      legitClip: legitRoot?.querySelector('g')?.getAttribute('clip-path') ?? null,
      viewBox: legitRoot?.querySelector('svg')?.getAttribute('viewBox') ?? null,
      legitStroke: legitRoot?.querySelector('svg')?.getAttribute('stroke') ?? null,
    }
  })
  expect(result.xss, 'img-onerror / svg-onload / script 均不应执行').toBe(0)
  expect(result.evil.bad, 'shadow 内不应有危险标签或事件属性').toEqual([])
  expect(result.evil.d, '恶意源中的合法兄弟 path 保留').toBe('M2 2')
  expect(result.evil.useHrefs, 'use 的 data: 协议 href 被剥（仅允许 #fragment）').toEqual([''])
  expect(result.evil.styles, '危险 style 整条被剥').toEqual([])
  expect(result.legitTitle, 'CDATA 标题保留（真实浏览器 DOMParser 支持）').toBe('合法图标')
  expect(result.legitFill, 'fill=url(#lg) 保留').toBe('url(#lg)')
  expect(result.legitClip, 'clip-path=url(#cp) 保留').toBe('url(#cp)')
  expect(result.legitStroke, 'stroke 表现属性复制').toBe('currentColor')
  expect(result.viewBox, 'viewBox 同步').toBe('0 0 24 24')
  expect(errors).toEqual([])
})

// ---- oas-icon slot 消毒（纵深防御）：页面内 createElementNS 构造带 onload 的 svg 塞进
// <oas-icon>（避开 light DOM 预升级解析差异），断言 shadow 克隆无 on* 事件属性 ----
test('安全：oas-icon slot 内联 svg 消毒（onload/onclick 克隆链路上被剥，表现属性保留）', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })

  await page.goto('/components/icon.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => customElements.get('oas-icon') != null)
  await page.evaluate(() => {
    const SVG_NS = 'http://www.w3.org/2000/svg'
    const el = document.createElement('oas-icon')
    el.id = 'e2e-xss-icon-slot'
    const s = document.createElementNS(SVG_NS, 'svg')
    s.setAttribute('viewBox', '0 0 32 32')
    s.setAttribute('fill', 'blue')
    s.setAttribute('onload', 'window.__oas_xss_slot=1')
    const path = document.createElementNS(SVG_NS, 'path')
    path.setAttribute('d', 'M0 0 L9 9')
    path.setAttribute('onclick', 'window.__oas_xss_slot=1')
    path.setAttribute('fill', 'green')
    s.appendChild(path)
    const script = document.createElementNS(SVG_NS, 'script')
    s.appendChild(script)
    el.appendChild(s)
    document.body.appendChild(el)
    el.setAttribute('size', '32') // 触发 update → renderSlotSvg 克隆消毒
  })
  await page.waitForFunction(
    () => document.querySelector('#e2e-xss-icon-slot')?.shadowRoot?.querySelector('path') != null,
    undefined,
    { timeout: 10_000 },
  )
  const result = await page.evaluate(() => {
    const root = document.querySelector('#e2e-xss-icon-slot')!.shadowRoot!
    return {
      xss: (window as unknown as { __oas_xss_slot?: number }).__oas_xss_slot ?? 0,
      badTags: ['script', 'foreignObject', 'image'].filter((tag) => root.querySelector(tag) != null),
      onAttrs: [...root.querySelectorAll('*')].flatMap((node) =>
        Array.from(node.attributes)
          .filter((attr) => attr.name.toLowerCase().startsWith('on'))
          .map((attr) => `${attr.name}@${node.tagName}`),
      ),
      d: root.querySelector('path')?.getAttribute('d') ?? null,
      fill: root.querySelector('path')?.getAttribute('fill') ?? null,
      hostFill: root.querySelector('svg')?.getAttribute('fill') ?? null,
      viewBox: root.querySelector('svg')?.getAttribute('viewBox') ?? null,
      width: root.querySelector('svg')?.getAttribute('width') ?? null,
    }
  })
  expect(result.xss, 'slot svg 的 onload/onclick 不应执行').toBe(0)
  expect(result.badTags, 'shadow 内不应有危险标签').toEqual([])
  expect(result.onAttrs, '克隆链路上 on* 全部被剥').toEqual([])
  expect(result.d, '合法 path 保留').toBe('M0 0 L9 9')
  expect(result.fill, 'path 的 fill 保留').toBe('green')
  expect(result.hostFill, 'slot 根 fill 保留').toBe('blue')
  expect(result.viewBox, 'viewBox 同步').toBe('0 0 32 32')
  expect(result.width, '组件统一外观控制仍生效').toBe('32')
  expect(errors).toEqual([])
})
