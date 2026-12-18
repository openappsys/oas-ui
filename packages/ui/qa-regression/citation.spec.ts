import { expect, test, type Page } from '@playwright/test'
import { gotoFixture, up } from './helpers'

// 引用标注回归（轻量 fixture 通道，真实 dist/cdn.js）：
// portal 逃逸与回收、跨宿主悬停桥、Esc 不穿透 modal、受控 open 静默吸收、
// 危险 URL / HTML 注入降级、多出处列表、暗色与 RTL、console 零告警。

type PortalHost = HTMLElement & { __overlayPortalOwner?: Element }

const SOURCE = JSON.stringify({
  title: 'OAS-UI 工程规范',
  url: 'https://example.com/spec',
  description: '第 3 章：引用标注与预览卡契约',
  domain: 'example.com',
})

async function waitOpen(page: Page, id: string): Promise<void> {
  await page.waitForFunction(
    (citeId) => {
      const owner = document.getElementById(citeId)
      if (!owner) return false
      const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-citation')].find(
        (h) => (h as PortalHost).__overlayPortalOwner === owner,
      )
      const card =
        host?.shadowRoot?.querySelector<HTMLElement>('[part="card"]') ??
        owner.shadowRoot?.querySelector<HTMLElement>('[part="card"]')
      return card?.getAttribute('aria-hidden') === 'false' && card.getBoundingClientRect().width > 0
    },
    id,
    { timeout: 8000 },
  )
}

async function waitClosed(page: Page, id: string): Promise<void> {
  await page.waitForFunction(
    (citeId) => {
      const owner = document.getElementById(citeId)
      if (!owner) return false
      const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-citation')].find(
        (h) => (h as PortalHost).__overlayPortalOwner === owner,
      )
      if (host) return false
      const card = owner.shadowRoot?.querySelector<HTMLElement>('[part="card"]')
      return !!card && card.getAttribute('aria-hidden') === 'true'
    },
    id,
    { timeout: 8000 },
  )
}

async function portalHostState(page: Page, id: string) {
  return page.evaluate((citeId) => {
    const owner = document.getElementById(citeId)!
    const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-citation')].find(
      (h) => (h as PortalHost).__overlayPortalOwner === owner,
    )
    if (!host) return null
    const card = host.shadowRoot?.querySelector<HTMLElement>('[part="card"]') ?? null
    const r = card?.getBoundingClientRect()
    const ownerStyle = getComputedStyle(owner)
    const cardStyle = card ? getComputedStyle(card) : null
    const source = card?.querySelector<HTMLElement>('[part="source"]') ?? null
    const cardWidthToken = ownerStyle.getPropertyValue('--oas-citation-card-width').trim()
    const minCardHeight = cardStyle
      ? (source?.getBoundingClientRect().height ?? 0) +
        parseFloat(cardStyle.paddingTop) +
        parseFloat(cardStyle.paddingBottom) +
        parseFloat(cardStyle.borderTopWidth) +
        parseFloat(cardStyle.borderBottomWidth)
      : 0
    return {
      onBody: host.parentNode === document.body,
      cardInHost: !!card,
      cardInOwner: !!owner.shadowRoot?.querySelector('[part="card"]'),
      card: r ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height } : null,
      cardWidthToken,
      minCardHeight,
      vw: window.innerWidth,
      vh: window.innerHeight,
    }
  }, id)
}

test('portal 逃逸：裁剪卡片内打开挂 body 宿主、几何贴合视口、Esc 收合回焦触发器并零孤儿', async ({ page }) => {
  const errors = await gotoFixture(page, {
    waitFor: ['oas-citation'],
    body: `<div id="trap" style="position:fixed;left:160px;top:160px;width:140px;height:70px;padding:6px;box-sizing:border-box;transform:translateZ(0);overflow:hidden;backdrop-filter:blur(4px);border:1px solid var(--oas-color-border);border-radius:var(--oas-radius-md);background:var(--oas-color-bg)">
      <oas-citation id="cite" number="1" source='${SOURCE}'></oas-citation>
    </div>`,
  })
  await up(page, '#cite')
  const trigger = page.locator('#cite [part="trigger"]')
  await trigger.click()
  await waitOpen(page, 'cite')
  const host = await portalHostState(page, 'cite')
  expect(host, '默认 portal 挂 body 宿主').toMatchObject({
    onBody: true,
    cardInHost: true,
    cardInOwner: false,
  })
  expect(host!.cardWidthToken, '卡片宽 token 解析为 320px').toBe('320px')
  expect(host!.card!.width, '卡片宽等于 --oas-citation-card-width').toBeCloseTo(parseFloat(host!.cardWidthToken), 0)
  expect(host!.card!.height, '卡片高容纳出处内容与内边距').toBeGreaterThanOrEqual(host!.minCardHeight - 1)
  expect(host!.card!.left).toBeGreaterThanOrEqual(0)
  expect(host!.card!.top).toBeGreaterThanOrEqual(0)
  expect(host!.card!.right).toBeLessThanOrEqual(host!.vw)
  expect(host!.card!.bottom).toBeLessThanOrEqual(host!.vh)
  // 卡片比裁剪容器宽：被 portal 搬到 body 后完整可见，不被 overflow:hidden 截断
  const trap = await page.evaluate(() => {
    const r = document.getElementById('trap')!.getBoundingClientRect()
    return { left: r.left, right: r.right }
  })
  expect(host!.card!.left < trap.left || host!.card!.right > trap.right, '卡片越过裁剪容器边界').toBe(true)
  await expect(trigger).toHaveAttribute('aria-expanded', 'true')

  // 卡片内链接属性：外链安全属性齐全（不真实点击导航）
  const link = await page.evaluate(() => {
    const owner = document.getElementById('cite')!
    const hostEl = [...document.querySelectorAll<HTMLElement>('.oas-portal-citation')].find(
      (h) => (h as PortalHost).__overlayPortalOwner === owner,
    )!
    const a = hostEl.shadowRoot!.querySelector<HTMLAnchorElement>('a[part="source-link"]')!
    return { href: a.getAttribute('href'), target: a.getAttribute('target'), rel: a.getAttribute('rel') }
  })
  expect(link.href).toBe('https://example.com/spec')
  expect(link.target).toBe('_blank')
  expect(link.rel).toContain('noopener')
  expect(link.rel).toContain('noreferrer')

  // 焦点进卡片链接后按 Esc：卡收合、焦点回触发器、宿主回收
  await page.evaluate(() => {
    const owner = document.getElementById('cite')!
    const hostEl = [...document.querySelectorAll<HTMLElement>('.oas-portal-citation')].find(
      (h) => (h as PortalHost).__overlayPortalOwner === owner,
    )!
    hostEl.shadowRoot!.querySelector<HTMLElement>('a[part="source-link"]')!.focus()
  })
  await page.keyboard.press('Escape')
  await waitClosed(page, 'cite')
  expect(await page.locator('.oas-portal-citation').count(), '关闭后零孤儿宿主').toBe(0)
  await expect(trigger).toHaveAttribute('aria-expanded', 'false')
  const focusBack = await page.evaluate(() => {
    const owner = document.getElementById('cite') as HTMLElement
    const deep = owner.shadowRoot?.activeElement
    return deep?.getAttribute('part') === 'trigger'
  })
  expect(focusBack, 'Esc 后焦点回焦触发器').toBe(true)
  expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
})

test('悬停桥：悬停延迟打开、移入卡片保持打开（跨 portal 宿主 120ms 桥）、移出关闭回收', async ({ page }) => {
  const errors = await gotoFixture(page, {
    waitFor: ['oas-citation'],
    body: `<div id="trap" style="position:fixed;left:200px;top:180px;width:160px;height:70px;padding:6px;transform:translateZ(0);overflow:hidden">
      <oas-citation id="cite-hover" number="1" source='${SOURCE}'></oas-citation>
    </div>`,
  })
  await up(page, '#cite-hover')
  const trigger = page.locator('#cite-hover [part="trigger"]')
  await trigger.hover()
  await waitOpen(page, 'cite-hover')
  const card = await page.evaluate(() => {
    const owner = document.getElementById('cite-hover')!
    const hostEl = [...document.querySelectorAll<HTMLElement>('.oas-portal-citation')].find(
      (h) => (h as PortalHost).__overlayPortalOwner === owner,
    )!
    const el = hostEl.shadowRoot!.querySelector<HTMLElement>('[part="card"]')!
    const r = el.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })
  // 真实鼠标移入卡片（跨越触发器与卡片间隙）：进入卡片取消关闭，悬停关闭计时器已清且保持打开
  await page.mouse.move(card.x, card.y, { steps: 6 })
  await page.waitForFunction(
    (citeId) => {
      const owner = document.getElementById(citeId) as (HTMLElement & { hideTimer?: unknown }) | null
      if (!owner || !owner.hasAttribute('open')) return false
      const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-citation')].find(
        (h) => (h as PortalHost).__overlayPortalOwner === owner,
      )
      const cardEl = host?.shadowRoot?.querySelector<HTMLElement>('[part="card"]')
      return !!cardEl && cardEl.matches(':hover') && owner.hideTimer == null
    },
    'cite-hover',
    { timeout: 3000 },
  )
  const stillOpen = await page.evaluate(() => {
    const owner = document.getElementById('cite-hover')!
    return (owner as HTMLElement).hasAttribute('open')
  })
  expect(stillOpen, '指针进入卡片后保持打开').toBe(true)

  await page.mouse.move(4, 4)
  await waitClosed(page, 'cite-hover')
  expect(await page.locator('.oas-portal-citation').count()).toBe(0)
  expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
})

test('Esc 层：modal 内打开引用预览卡，一次 Esc 只收卡不穿透 modal，再次 Esc 才关 modal', async ({ page }) => {
  const errors = await gotoFixture(page, {
    waitFor: ['oas-citation', 'oas-modal'],
    body: `<oas-modal id="cite-modal" visible title="底层对话框">
      <div style="padding:16px">
        <oas-citation id="cite-in-modal" number="1" source='${SOURCE}'></oas-citation>
      </div>
    </oas-modal>`,
  })
  await up(page, '#cite-in-modal')
  const trigger = page.locator('#cite-in-modal [part="trigger"]')
  await expect(trigger).toBeVisible({ timeout: 8000 })
  await trigger.click()
  await waitOpen(page, 'cite-in-modal')
  await page.keyboard.press('Escape')
  await waitClosed(page, 'cite-in-modal')
  expect(
    await page.evaluate(() => document.getElementById('cite-modal')!.hasAttribute('visible')),
    '第一次 Esc 不得关闭底层 modal',
  ).toBe(true)
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.getElementById('cite-modal')!.hasAttribute('visible'), null, {
    timeout: 8000,
  })
  expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
})

test('受控 open：宿主写属性/property 静默吸收不回派；内部点击切换派发 oas-open-change 与 oas-click', async ({
  page,
}) => {
  const errors = await gotoFixture(page, {
    waitFor: ['oas-citation'],
    body: `<oas-citation id="cite-ctl" number="2" source='${SOURCE}' portal="off"></oas-citation>`,
  })
  await up(page, '#cite-ctl')
  expect(
    await page.evaluate(() =>
      document.getElementById('cite-ctl')!.shadowRoot!.querySelector('[part="trigger"]')!.getAttribute('aria-disabled'),
    ),
    '启用态不输出 aria-disabled（仅禁用态设 true）',
  ).toBeNull()
  await page.evaluate(() => {
    const el = document.getElementById('cite-ctl')!
    const w = window as unknown as {
      __changes: boolean[]
      __clicks: Array<Record<string, unknown>>
    }
    w.__changes = []
    w.__clicks = []
    el.addEventListener('oas-open-change', (e) => w.__changes.push((e as CustomEvent).detail.open))
    el.addEventListener('oas-click', (e) => {
      const d = (e as CustomEvent).detail
      w.__clicks.push({
        number: d.number,
        title: d.source?.title,
        sources: Array.isArray(d.sources) ? d.sources.length : -1,
        hasEvent: d.originalEvent instanceof Event,
      })
    })
  })
  // 宿主写 open 属性 → 打开但不回派事件
  await page.evaluate(() => document.getElementById('cite-ctl')!.setAttribute('open', ''))
  await waitOpen(page, 'cite-ctl')
  await page.evaluate(() => document.getElementById('cite-ctl')!.removeAttribute('open'))
  await waitClosed(page, 'cite-ctl')
  // 宿主写 property → 同样静默
  await page.evaluate(() => {
    ;(document.getElementById('cite-ctl') as HTMLElement & { open: boolean }).open = true
  })
  await waitOpen(page, 'cite-ctl')
  await page.evaluate(() => {
    ;(document.getElementById('cite-ctl') as HTMLElement & { open: boolean }).open = false
  })
  await waitClosed(page, 'cite-ctl')
  expect(await page.evaluate(() => (window as unknown as { __changes: boolean[] }).__changes)).toEqual([])

  const trigger = page.locator('#cite-ctl [part="trigger"]')
  await trigger.click()
  await waitOpen(page, 'cite-ctl')
  await trigger.click()
  await waitClosed(page, 'cite-ctl')
  const result = await page.evaluate(() => {
    const w = window as unknown as {
      __changes: boolean[]
      __clicks: Array<Record<string, unknown>>
    }
    return { changes: w.__changes, clicks: w.__clicks }
  })
  expect(result.changes).toEqual([true, false])
  expect(result.clicks).toHaveLength(2)
  expect(result.clicks[0]).toMatchObject({
    number: 2,
    title: 'OAS-UI 工程规范',
    sources: 1,
    hasEvent: true,
  })
  expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
})

test('危险 URL 与 HTML 字符串：可执行协议降级纯文本、出处字段不产生注入元素', async ({ page }) => {
  const errors = await gotoFixture(page, {
    waitFor: ['oas-citation'],
    body: `<oas-citation id="cite-danger" number="4" portal="off"></oas-citation>`,
  })
  await up(page, '#cite-danger')
  await page.evaluate(() => {
    const w = window as unknown as { __xss?: number }
    w.__xss = 0
    const el = document.getElementById('cite-danger') as HTMLElement & { sources: unknown }
    el.sources = [
      { title: '安全来源', url: 'https://example.com/a', description: '合法外链' },
      { title: '相对来源', url: '/docs/guide' },
      { title: 'js 协议', url: 'javascript:window.__xss=1' },
      { title: '换行绕过', url: 'java\nscript:window.__xss=2' },
      { title: 'data 协议', url: 'data:text/html,<script>window.__xss=3</script>' },
      { title: '<img src=x onerror="window.__xss=4">', description: '<b onmouseover="window.__xss=5">x</b>' },
    ]
  })
  await page.locator('#cite-danger [part="trigger"]').click()
  await waitOpen(page, 'cite-danger')
  const report = await page.evaluate(() => {
    const owner = document.getElementById('cite-danger')!
    const card = owner.shadowRoot!.querySelector<HTMLElement>('[part="card"]')!
    const links = [...card.querySelectorAll<HTMLAnchorElement>('a')].map((a) => a.getAttribute('href') ?? '')
    return {
      links,
      injectedImg: !!card.querySelector('img[src="x"]'),
      injectedB: !!card.querySelector('b'),
      titleText: [...card.querySelectorAll('[part="source-title"]')].map((n) => n.textContent?.trim() ?? ''),
      xss: (window as unknown as { __xss?: number }).__xss ?? 0,
    }
  })
  expect(report.links).toEqual(['https://example.com/a', '/docs/guide'])
  for (const href of report.links) expect(href).not.toMatch(/^\s*(javascript|data|vbscript):/i)
  expect(report.injectedImg).toBe(false)
  expect(report.injectedB).toBe(false)
  expect(report.titleText).toContain('<img src=x onerror="window.__xss=4">')
  expect(report.xss).toBe(0)
  expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
})

test('多出处：纵向列出各出处、逐条外链属性齐全、点击事件细节含全部来源', async ({ page }) => {
  const errors = await gotoFixture(page, {
    waitFor: ['oas-citation'],
    body: `<oas-citation id="cite-multi" number="2" sources='[{"title":"来源甲","url":"https://example.com/a","domain":"example.com","description":"甲描述"},{"title":"来源乙","url":"javascript:alert(1)","description":"乙描述"},{"title":"来源丙"}]'></oas-citation>`,
  })
  await up(page, '#cite-multi')
  await page.evaluate(() => {
    const w = window as unknown as { __clickDetail?: Record<string, unknown> }
    document.getElementById('cite-multi')!.addEventListener('oas-click', (e) => {
      const d = (e as CustomEvent).detail
      w.__clickDetail = { number: d.number, sources: d.sources.length, first: d.source.title }
    })
  })
  await page.locator('#cite-multi [part="trigger"]').click()
  await waitOpen(page, 'cite-multi')
  const items = await page.evaluate(() => {
    const owner = document.getElementById('cite-multi')!
    const hostEl = [...document.querySelectorAll<HTMLElement>('.oas-portal-citation')].find(
      (h) => (h as PortalHost).__overlayPortalOwner === owner,
    )!
    const card = hostEl.shadowRoot!.querySelector<HTMLElement>('[part="card"]')!
    return [...card.querySelectorAll<HTMLElement>('[part="source"]')].map((li) => {
      const r = li.getBoundingClientRect()
      const a = li.querySelector<HTMLAnchorElement>('a[part="source-link"]')
      return {
        title: li.querySelector('[part="source-title"]')?.textContent?.trim(),
        text: li.textContent ?? '',
        top: r.top,
        left: r.left,
        anchor: a
          ? { href: a.getAttribute('href'), target: a.getAttribute('target'), rel: a.getAttribute('rel') }
          : null,
      }
    })
  })
  expect(items).toHaveLength(3)
  expect(items[0]!.anchor).toMatchObject({
    href: 'https://example.com/a',
    target: '_blank',
    rel: 'noopener noreferrer',
  })
  expect(items[1]!.anchor).toBeNull()
  expect(items[2]!.anchor).toBeNull()
  expect(items[0]!.text).toContain('example.com')
  expect(items[0]!.text).toContain('甲描述')
  // 纵向堆叠：top 递增、left 基本一致
  expect(items[1]!.top).toBeGreaterThan(items[0]!.top)
  expect(items[2]!.top).toBeGreaterThan(items[1]!.top)
  expect(Math.abs(items[1]!.left - items[0]!.left)).toBeLessThan(1)
  expect(await page.evaluate(() => (window as unknown as { __clickDetail?: unknown }).__clickDetail)).toEqual({
    number: 2,
    sources: 3,
    first: '来源甲',
  })
  // 外点关闭并回收宿主
  await page.mouse.click(4, 4)
  await waitClosed(page, 'cite-multi')
  expect(await page.locator('.oas-portal-citation').count()).toBe(0)
  expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
})

test('暗色主题与 RTL：卡片继承方向与暗色 token，视觉真实解析且 console 零告警', async ({ page }) => {
  const body = `<div style="padding:40px"><oas-citation id="cite-theme" number="1" source='${SOURCE}'></oas-citation></div>`
  const errors = await gotoFixture(page, { theme: 'dark', dir: 'rtl', waitFor: ['oas-citation'], body })
  await up(page, '#cite-theme')
  await page.locator('#cite-theme [part="trigger"]').click()
  await waitOpen(page, 'cite-theme')
  const dark = await page.evaluate(() => {
    const owner = document.getElementById('cite-theme')!
    const hostEl = [...document.querySelectorAll<HTMLElement>('.oas-portal-citation')].find(
      (h) => (h as PortalHost).__overlayPortalOwner === owner,
    )!
    const card = hostEl.shadowRoot!.querySelector<HTMLElement>('[part="card"]')!
    const cs = getComputedStyle(card)
    const r = card.getBoundingClientRect()
    return {
      theme: document.documentElement.getAttribute('data-theme'),
      dir: getComputedStyle(document.documentElement).direction,
      cardDir: cs.direction,
      bg: cs.backgroundColor,
      color: cs.color,
      inViewport: r.left >= -1 && r.top >= -1 && r.right <= window.innerWidth + 1 && r.bottom <= window.innerHeight + 1,
    }
  })
  expect(dark.theme).toBe('dark')
  expect(dark.dir).toBe('rtl')
  expect(dark.cardDir).toBe('rtl')
  expect(dark.bg).toMatch(/^rgb/)
  expect(dark.color).toMatch(/^rgb/)
  expect(dark.bg).not.toBe(dark.color)
  expect(dark.inViewport).toBe(true)

  // 亮色对照：暗色卡片背景 token 与亮色不同（真实命中暗色变体）
  await page.evaluate(() => document.getElementById('cite-theme')!.removeAttribute('open'))
  await gotoFixture(page, { waitFor: ['oas-citation'], body })
  await up(page, '#cite-theme')
  await page.locator('#cite-theme [part="trigger"]').click()
  await waitOpen(page, 'cite-theme')
  const lightBg = await page.evaluate(() => {
    const owner = document.getElementById('cite-theme')!
    const hostEl = [...document.querySelectorAll<HTMLElement>('.oas-portal-citation')].find(
      (h) => (h as PortalHost).__overlayPortalOwner === owner,
    )!
    return getComputedStyle(hostEl.shadowRoot!.querySelector<HTMLElement>('[part="card"]')!).backgroundColor
  })
  expect(lightBg).not.toBe(dark.bg)
  expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
})

test('焦点判定：点击卡内不可聚焦描述文字不误关卡片（可选中复制），Tab 移出组件后收起', async ({ page }) => {
  const errors = await gotoFixture(page, {
    waitFor: ['oas-citation'],
    body: `<oas-citation id="cite-focus" number="1" source='${SOURCE}'></oas-citation>
      <button id="cite-outside" type="button">外部按钮</button>`,
  })
  await up(page, '#cite-focus')
  const trigger = page.locator('#cite-focus [part="trigger"]')
  await trigger.click()
  await waitOpen(page, 'cite-focus')
  // 真实鼠标点击 portal 卡片内的 .source-desc（不可聚焦 <p>）：焦点落到 body，不得误关卡片
  const descPoint = await page.evaluate(() => {
    const owner = document.getElementById('cite-focus')!
    const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-citation')].find(
      (h) => (h as PortalHost).__overlayPortalOwner === owner,
    )!
    const p = host.shadowRoot!.querySelector<HTMLElement>('.source-desc')!
    const r = p.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })
  await page.mouse.click(descPoint.x, descPoint.y)
  // 焦点从触发器迁移完成（未落在触发器上）且卡片仍打开后，再读取稳定状态
  await page.waitForFunction(
    (citeId) => {
      const owner = document.getElementById(citeId)
      if (!owner || !owner.hasAttribute('open')) return false
      const trigger = owner.shadowRoot?.querySelector('[part="trigger"]')
      return !!trigger && owner.shadowRoot?.activeElement !== trigger
    },
    'cite-focus',
    { timeout: 3000 },
  )
  const afterClick = await page.evaluate(() => {
    const owner = document.getElementById('cite-focus')!
    const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-citation')].find(
      (h) => (h as PortalHost).__overlayPortalOwner === owner,
    )
    return {
      open: owner.hasAttribute('open'),
      hasDesc: !!host?.shadowRoot?.querySelector('.source-desc'),
      triggerExpanded: owner.shadowRoot!.querySelector('[part="trigger"]')!.getAttribute('aria-expanded'),
    }
  })
  expect(afterClick, '点击卡内描述文字后卡片保持打开且内容仍在').toEqual({
    open: true,
    hasDesc: true,
    triggerExpanded: 'true',
  })
  // 键盘焦点回到触发器后 Tab 移出组件（焦点落到外部按钮）→ 收起并回收宿主
  await page.locator('#cite-focus [part="trigger"]').focus()
  expect(
    await page.evaluate(() => document.getElementById('cite-focus')!.hasAttribute('open')),
    '焦点回到组件内仍保持打开',
  ).toBe(true)
  await page.keyboard.press('Tab')
  await waitClosed(page, 'cite-focus')
  expect(await page.evaluate(() => document.activeElement?.id), 'Tab 移出后焦点落在外部按钮').toBe('cite-outside')
  expect(await page.locator('.oas-portal-citation').count()).toBe(0)
  expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
})

test('portal 插槽桥接：description 与默认插槽节点随卡片移入宿主，关闭后按原位还原', async ({ page }) => {
  const errors = await gotoFixture(page, {
    waitFor: ['oas-citation'],
    body: `<oas-citation id="cite-slots" number="1" source='${SOURCE}'><p id="slot-desc" slot="description">自定义描述</p><span id="slot-body">正文片段</span></oas-citation>`,
  })
  await up(page, '#cite-slots')
  await page.locator('#cite-slots [part="trigger"]').click()
  await waitOpen(page, 'cite-slots')
  const bridged = await page.evaluate(() => {
    const owner = document.getElementById('cite-slots')!
    const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-citation')].find(
      (h) => (h as PortalHost).__overlayPortalOwner === owner,
    )!
    const card = host.shadowRoot!.querySelector<HTMLElement>('[part="card"]')!
    return {
      descInHost: !!host.querySelector('#slot-desc'),
      bodyInHost: !!host.querySelector('#slot-body'),
      descInOwner: !!owner.querySelector('#slot-desc'),
      descWrapHidden: card.querySelector('.desc-slot')?.hasAttribute('hidden'),
      bodyWrapHidden: card.querySelector('.body-slot')?.hasAttribute('hidden'),
    }
  })
  expect(bridged).toEqual({
    descInHost: true,
    bodyInHost: true,
    descInOwner: false,
    descWrapHidden: false,
    bodyWrapHidden: false,
  })

  // 打开期间宿主新增 slotted 节点：slotBridgeObserver 触发一次桥接，不形成 update 回环/重复宿主
  await page.evaluate(() => {
    const owner = document.getElementById('cite-slots')!
    const extra = document.createElement('span')
    extra.id = 'slot-extra'
    extra.textContent = '追加片段'
    owner.appendChild(extra)
  })
  // 等待桥接落定：宿主唯一、三个插槽节点各恰一份且组件 light DOM 已搬空
  await page.waitForFunction(
    (citeId) => {
      const owner = document.getElementById(citeId)
      if (!owner) return false
      const hosts = [...document.querySelectorAll<HTMLElement>('.oas-portal-citation')]
      const host = hosts[0]
      if (hosts.length !== 1 || !host) return false
      if (!host.querySelector('#slot-extra') || owner.querySelector('#slot-extra')) return false
      return (
        host.querySelectorAll('#slot-desc').length === 1 &&
        host.querySelectorAll('#slot-body').length === 1 &&
        host.querySelectorAll('#slot-extra').length === 1 &&
        !owner.querySelector('[slot], #slot-extra')
      )
    },
    'cite-slots',
    { timeout: 5000 },
  )
  const stable = await page.evaluate(() => {
    const hosts = [...document.querySelectorAll<HTMLElement>('.oas-portal-citation')]
    const host = hosts[0]
    return {
      hosts: hosts.length,
      descCount: host ? host.querySelectorAll('#slot-desc').length : 0,
      bodyCount: host ? host.querySelectorAll('#slot-body').length : 0,
      extraCount: host ? host.querySelectorAll('#slot-extra').length : 0,
      ownerHasSlots: !!document.getElementById('cite-slots')!.querySelector('[slot], #slot-extra'),
    }
  })
  expect(stable, '桥接节点不重复、无多次宿主/回环抖动').toEqual({
    hosts: 1,
    descCount: 1,
    bodyCount: 1,
    extraCount: 1,
    ownerHasSlots: false,
  })

  await page.keyboard.press('Escape')
  await waitClosed(page, 'cite-slots')
  const restored = await page.evaluate(() =>
    [...document.getElementById('cite-slots')!.children].map((child) => child.id),
  )
  expect(restored).toEqual(['slot-desc', 'slot-body', 'slot-extra'])
  expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
})

test('variant 归一（计算样式）：省略 / bogus 呈 number 上标缩小字号，label 回到基线', async ({ page }) => {
  const errors = await gotoFixture(page, {
    waitFor: ['oas-citation'],
    body: `<div id="cite-para" style="font-size:20px;padding:24px">
      <oas-citation id="cite-default" number="1" source='${SOURCE}'></oas-citation>
      <oas-citation id="cite-bogus" variant="bogus" number="2" source='${SOURCE}'></oas-citation>
      <oas-citation id="cite-label" variant="label" source='${SOURCE}'></oas-citation>
    </div>`,
  })
  await up(page, '#cite-default')
  await up(page, '#cite-bogus')
  await up(page, '#cite-label')
  const styles = await page.evaluate(() => {
    const read = (id: string) => {
      const el = document.getElementById(id)!
      const cs = getComputedStyle(el)
      const trigger = el.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!
      return {
        variant: el.dataset.variant,
        verticalAlign: cs.verticalAlign,
        fontSize: parseFloat(cs.fontSize),
        triggerFontSize: parseFloat(getComputedStyle(trigger).fontSize),
      }
    }
    return {
      parentFont: parseFloat(getComputedStyle(document.getElementById('cite-para')!).fontSize),
      default: read('cite-default'),
      bogus: read('cite-bogus'),
      label: read('cite-label'),
    }
  })
  for (const item of [styles.default, styles.bogus]) {
    expect(item.variant).toBe('number')
    expect(item.verticalAlign, '缺省/非法 variant 呈上标 vertical-align: super').toBe('super')
    expect(item.fontSize, '上标字号小于正文字号').toBeLessThan(styles.parentFont)
  }
  expect(styles.label.variant).toBe('label')
  expect(styles.label.verticalAlign).toBe('baseline')
  expect(styles.label.fontSize).toBe(styles.parentFont)
  expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
})

test('多出处矮视口：卡片 max-height 约束在视口内、overflow-y auto 且滚动可达最后一条链接', async ({ page }) => {
  await page.setViewportSize({ width: 480, height: 360 })
  const sources = Array.from({ length: 12 }, (_, i) => ({
    title: `来源 ${i + 1}`,
    url: `https://example.com/${i + 1}`,
    domain: 'example.com',
    description: `第 ${i + 1} 条出处描述，用于撑高卡片以触发内部滚动与视口高度约束。`,
  }))
  const errors = await gotoFixture(page, {
    waitFor: ['oas-citation'],
    body: `<div style="padding:12px"><oas-citation id="cite-many" number="1" portal="off"></oas-citation></div>`,
  })
  await up(page, '#cite-many')
  await page.evaluate((list) => {
    const el = document.getElementById('cite-many') as HTMLElement & { sources: unknown }
    el.sources = list
  }, sources)
  await page.locator('#cite-many [part="trigger"]').click()
  await waitOpen(page, 'cite-many')
  const metrics = await page.evaluate(() => {
    const card = document.getElementById('cite-many')!.shadowRoot!.querySelector<HTMLElement>('[part="card"]')!
    const r = card.getBoundingClientRect()
    return {
      top: r.top,
      bottom: r.bottom,
      vh: window.innerHeight,
      overflowY: getComputedStyle(card).overflowY,
      maxHeight: card.style.maxHeight,
      scrollHeight: card.scrollHeight,
      clientHeight: card.clientHeight,
    }
  })
  expect(metrics.top).toBeGreaterThanOrEqual(-0.5)
  expect(metrics.bottom, '卡片底边不溢出视口').toBeLessThanOrEqual(metrics.vh + 0.5)
  expect(metrics.overflowY).toBe('auto')
  expect(metrics.maxHeight).toMatch(/^\d+px$/)
  expect(metrics.scrollHeight).toBeGreaterThan(metrics.clientHeight)
  const bottom = await page.evaluate(() => {
    const card = document.getElementById('cite-many')!.shadowRoot!.querySelector<HTMLElement>('[part="card"]')!
    card.scrollTop = card.scrollHeight
    const links = [...card.querySelectorAll<HTMLAnchorElement>('a[part="source-link"]')]
    const last = links[links.length - 1]!
    const cr = card.getBoundingClientRect()
    const lr = last.getBoundingClientRect()
    return {
      scrollTop: card.scrollTop,
      maxScrollTop: card.scrollHeight - card.clientHeight,
      inCard: lr.top >= cr.top - 0.5 && lr.bottom <= cr.bottom + 0.5,
      linkCount: links.length,
      lastHref: last.getAttribute('href'),
    }
  })
  expect(bottom.scrollTop, '滚动到底后位于最大滚动偏移').toBe(bottom.maxScrollTop)
  expect(bottom.inCard, '滚动到底部后最后一条链接在卡片可视区内').toBe(true)
  expect(bottom.linkCount, '每条安全 URL 出处渲染一条外链').toBe(sources.length)
  expect(bottom.lastHref).toBe(sources[sources.length - 1]!.url)
  expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
})

test('键盘可达：Tab 到触发器开卡 → ArrowDown / Enter 入卡聚焦来源链接 → Esc 回焦触发器', async ({ page }) => {
  const errors = await gotoFixture(page, {
    waitFor: ['oas-citation'],
    body: `<button id="cite-before" type="button">前一个控件</button>
      <oas-citation id="cite-kbd" number="1" source='${SOURCE}'></oas-citation>`,
  })
  await up(page, '#cite-kbd')
  const deepPart = () =>
    page.evaluate(() => {
      let el: Element | null = document.activeElement
      while (el && el.shadowRoot && el.shadowRoot.activeElement) {
        el = el.shadowRoot.activeElement
      }
      return { part: el?.getAttribute('part') ?? null, id: el?.id ?? null }
    })
  await page.locator('#cite-before').focus()
  await page.keyboard.press('Tab')
  await waitOpen(page, 'cite-kbd')
  expect((await deepPart()).part, 'Tab 到触发器聚焦并开卡').toBe('trigger')
  await page.keyboard.press('ArrowDown')
  expect((await deepPart()).part, 'ArrowDown 入卡聚焦首个来源链接').toBe('source-link')
  await page.keyboard.press('Escape')
  await waitClosed(page, 'cite-kbd')
  expect((await deepPart()).part, 'Esc 回焦触发器').toBe('trigger')

  // Enter 路径：关闭态 Enter 由原生 button 激活开卡；展开态 Enter 入卡聚焦链接
  await page.keyboard.press('Enter')
  await waitOpen(page, 'cite-kbd')
  await page.keyboard.press('Enter')
  expect((await deepPart()).part, 'Enter 入卡聚焦首个来源链接').toBe('source-link')
  await page.keyboard.press('Escape')
  await waitClosed(page, 'cite-kbd')
  expect((await deepPart()).part, 'Esc 再次回焦触发器').toBe('trigger')
  expect(await page.locator('.oas-portal-citation').count()).toBe(0)
  expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
})

test('Label in Name：label 变体 title 插槽可见文本进入触发器可访问名', async ({ page }) => {
  const errors = await gotoFixture(page, {
    waitFor: ['oas-citation'],
    body: `<oas-citation id="cite-lin" variant="label" source='${SOURCE}'><span slot="title">可见标题</span></oas-citation>`,
  })
  await up(page, '#cite-lin')
  const trigger = page.locator('#cite-lin [part="trigger"]')
  expect(await trigger.getAttribute('aria-label')).toBe('引用 1：可见标题')
  await expect(trigger).toHaveAccessibleName('引用 1：可见标题')
  expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
})

test('Esc 回焦嵌套 shadow：默认插槽内 oas-button 聚焦时 Esc 仍回焦触发器', async ({ page }) => {
  const errors = await gotoFixture(page, {
    waitFor: ['oas-citation', 'oas-button'],
    body: `<oas-citation id="cite-nested" number="1" source='${SOURCE}'>
      <oas-button id="cite-slot-btn">卡内按钮</oas-button>
    </oas-citation>`,
  })
  await up(page, '#cite-nested')
  await up(page, '#cite-slot-btn')
  await page.locator('#cite-nested [part="trigger"]').click()
  await waitOpen(page, 'cite-nested')
  await page.evaluate(() => {
    const btn = document.getElementById('cite-slot-btn') as HTMLElement
    const inner =
      btn.shadowRoot!.querySelector<HTMLElement>('[part="button"]') ??
      btn.shadowRoot!.querySelector<HTMLElement>('button')
    inner!.focus()
  })
  await page.keyboard.press('Escape')
  await waitClosed(page, 'cite-nested')
  const focused = await page.evaluate(() => {
    const owner = document.getElementById('cite-nested') as HTMLElement
    const hostFocused = document.activeElement === owner
    let el: Element | null = document.activeElement
    while (el && el.shadowRoot && el.shadowRoot.activeElement) {
      el = el.shadowRoot.activeElement
    }
    return { hostFocused, part: el?.getAttribute('part') ?? null }
  })
  expect(focused, 'Esc 后焦点回焦 citation 触发器').toEqual({ hostFocused: true, part: 'trigger' })
  expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
})

test('开态追加 description 插槽后卡片位置重算且不溢出视口', async ({ page }) => {
  await page.setViewportSize({ width: 480, height: 420 })
  const errors = await gotoFixture(page, {
    waitFor: ['oas-citation'],
    body: `<div style="position:fixed;left:140px;bottom:20px">
      <oas-citation id="cite-geo" number="1" source='${SOURCE}'></oas-citation>
    </div>`,
  })
  await up(page, '#cite-geo')
  await page.locator('#cite-geo [part="trigger"]').click()
  await waitOpen(page, 'cite-geo')
  const readCard = () =>
    page.evaluate(() => {
      const owner = document.getElementById('cite-geo')!
      const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-citation')].find(
        (h) => (h as PortalHost).__overlayPortalOwner === owner,
      )!
      const card = host.shadowRoot!.querySelector<HTMLElement>('[part="card"]')!
      const r = card.getBoundingClientRect()
      return { top: r.top, bottom: r.bottom, height: r.height, left: r.left, vh: window.innerHeight }
    })
  const before = await readCard()
  await page.evaluate(() => {
    const owner = document.getElementById('cite-geo')!
    const desc = document.createElement('div')
    desc.setAttribute('slot', 'description')
    desc.style.height = '120px'
    desc.textContent = '高描述块'
    owner.appendChild(desc)
  })
  // 等待高度增长后的重定位几何稳定：卡片增高、顶边上移且底边仍在视口内
  await page.waitForFunction(
    (baseline: { top: number; height: number }) => {
      const owner = document.getElementById('cite-geo')!
      const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-citation')].find(
        (h) => (h as PortalHost).__overlayPortalOwner === owner,
      )
      const card = host?.shadowRoot?.querySelector<HTMLElement>('[part="card"]')
      const descWrap = card?.querySelector<HTMLElement>('.desc-slot')
      if (!card || !descWrap || descWrap.hasAttribute('hidden')) return false
      const r = card.getBoundingClientRect()
      return r.height > baseline.height && r.top < baseline.top && r.bottom <= window.innerHeight + 0.5
    },
    { top: before.top, height: before.height },
    { timeout: 5000 },
  )
  const after = await readCard()
  expect(after.height).toBeGreaterThan(before.height + 60)
  expect(after.top, '高度增加后卡片顶边上移（位置已重算）').toBeLessThan(before.top - 30)
  expect(after.top).toBeGreaterThanOrEqual(-0.5)
  expect(after.bottom).toBeLessThanOrEqual(after.vh + 0.5)
  expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
})

test('父 modal 关闭级联收起 citation：open 清除、portal 宿主清零、不误发 oas-open-change', async ({ page }) => {
  const errors = await gotoFixture(page, {
    waitFor: ['oas-citation', 'oas-modal'],
    body: `<oas-modal id="cite-parent-modal" visible title="父层对话框">
      <div style="padding:16px">
        <oas-citation id="cite-in-parent" number="1" source='${SOURCE}'></oas-citation>
      </div>
    </oas-modal>`,
  })
  await up(page, '#cite-in-parent')
  await page.evaluate(() => {
    const w = window as unknown as { __citeCascadeChanges: boolean[] }
    w.__citeCascadeChanges = []
    document.getElementById('cite-in-parent')!.addEventListener('oas-open-change', (e) => {
      w.__citeCascadeChanges.push((e as CustomEvent).detail.open)
    })
  })
  await page.locator('#cite-in-parent [part="trigger"]').click()
  await waitOpen(page, 'cite-in-parent')
  await page.evaluate(() => {
    ;(window as unknown as { __citeCascadeChanges: boolean[] }).__citeCascadeChanges = []
    document.getElementById('cite-parent-modal')!.removeAttribute('visible')
  })
  await waitClosed(page, 'cite-in-parent')
  const state = await page.evaluate(() => ({
    open: document.getElementById('cite-in-parent')!.hasAttribute('open'),
    hosts: document.querySelectorAll('.oas-portal-citation').length,
    changes: (window as unknown as { __citeCascadeChanges: boolean[] }).__citeCascadeChanges,
  }))
  expect(state, '父 modal 关闭边沿级联收起 citation 且静默').toEqual({ open: false, hosts: 0, changes: [] })
  expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
})

test('portal="off" 原位与 append-to 显式目标：原位不建宿主、显式目标挂入指定容器', async ({ page }) => {
  const errors = await gotoFixture(page, {
    waitFor: ['oas-citation'],
    body: `<div id="trap-inline" style="position:fixed;left:180px;top:160px;transform:translateZ(0);overflow:hidden">
      <oas-citation id="cite-off" number="1" source='${SOURCE}' portal="off"></oas-citation>
    </div>
    <div id="cite-pad"></div>
    <oas-citation id="cite-append" number="2" source='${SOURCE}' append-to="#cite-pad"></oas-citation>`,
  })
  await up(page, '#cite-off')
  await up(page, '#cite-append')
  await page.locator('#cite-off [part="trigger"]').click()
  await page.waitForFunction(() => {
    const el = document.getElementById('cite-off')
    return el?.shadowRoot?.querySelector('[part="card"]')?.getAttribute('aria-hidden') === 'false'
  })
  expect(await page.locator('.oas-portal-citation').count(), 'portal="off" 不创建 portal 宿主').toBe(0)
  const inline = await page.evaluate(() => {
    const card = document.getElementById('cite-off')!.shadowRoot!.querySelector<HTMLElement>('[part="card"]')!
    return { top: card.style.top, left: card.style.left }
  })
  expect(inline.top).not.toBe('')
  expect(inline.left).not.toBe('')

  await page.locator('#cite-append [part="trigger"]').click()
  await page.waitForFunction(() => {
    const owner = document.getElementById('cite-append')
    const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-citation')].find(
      (h) => (h as PortalHost).__overlayPortalOwner === owner,
    )
    return !!host && host.parentNode === document.getElementById('cite-pad')
  })
  expect(
    await page.evaluate(() => document.getElementById('cite-pad')!.querySelectorAll('.oas-portal-citation').length),
    'append-to 显式目标挂入指定容器',
  ).toBe(1)
  await page.keyboard.press('Escape')
  await waitClosed(page, 'cite-append')
  expect(await page.evaluate(() => document.getElementById('cite-pad')!.children.length)).toBe(0)
  expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
})
