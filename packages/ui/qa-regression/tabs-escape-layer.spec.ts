// tabs 系浮层 Esc 层补齐回归（三引擎）：
// 普通与 top-layer modal 内分别打开 oas-tabs 的「更多」下拉与 manager 标签右键菜单：
// - 焦点在菜单项上按 Esc：只收菜单、modal 保持可见（top-layer <dialog> 保持 open）、焦点回触发器；
// - 焦点移到 modal 内其他按钮（菜单仍开着）按 Esc：只收菜单、modal 保持打开、不抢焦；
// - 菜单关闭后再按 Esc：modal 正常关闭（不吞 Esc、无幽灵层）；
// - 全程 console / pageerror 零告警。
import { test, expect, type Page } from '@playwright/test'
import { fileURLToPath } from 'node:url'

/** packages/ui/dist/cdn.js：自包含构建产物，独立 fixture 页直接加载 */
const builtCdn = fileURLToPath(new URL('../dist/cdn.js', import.meta.url))

/** 独立 fixture 页：路由空 HTML（charset=utf-8）+ 模块脚本加载构建产物 */
async function openFixture(page: Page, body: string): Promise<string[]> {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (msg) => {
    if (msg.type() !== 'error' && msg.type() !== 'warning') return
    // 引擎级无关提示（与组件行为无关）过滤
    if (/scroll-linked positioning effect/i.test(msg.text())) return
    errors.push(`${msg.type()}: ${msg.text()}`)
  })
  await page.route('**/__qa_tabs_esc_cdn__/**', (route) =>
    route.fulfill({ path: builtCdn, contentType: 'text/javascript; charset=utf-8' }),
  )
  await page.route('**/__qa_tabs_esc_page__', (route) =>
    route.fulfill({
      // 无 charset 的 text/html 会被按 latin1 解码：fixture 里的中文全乱码
      contentType: 'text/html; charset=utf-8',
      body: `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>
        html, body { margin: 0; padding: 0; }
        .tabs-wrap { width: 320px; }
      </style></head><body>${body}<script type="module">import '/__qa_tabs_esc_cdn__/cdn.js'</script></body></html>`,
    }),
  )
  await page.goto('/__qa_tabs_esc_page__')
  await page.waitForFunction(
    () => customElements.get('oas-modal') != null && customElements.get('oas-tabs') != null,
    null,
    { timeout: 15000 },
  )
  return errors
}

/** 等 modal 的 portal 宿主出现且面板过渡到打开静息态 */
async function waitModalOpen(page: Page, topLayer: boolean): Promise<void> {
  await page.waitForFunction(
    ({ topLayer }) => {
      const comp = document.querySelector('#m')
      const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
      )
      if (!host) return false
      const panel = host.shadowRoot?.querySelector('[part="dialog"]') as HTMLElement | null
      if (panel == null) return false
      const anims = typeof panel.getAnimations === 'function' ? panel.getAnimations() : []
      if (anims.some((a) => a.playState === 'running')) return false
      if (topLayer) return (host as HTMLDialogElement).open === true
      return true
    },
    { topLayer },
    { timeout: 8000 },
  )
}

/** 等 modal 关闭：visible 移除（普通 / top-layer 同口径） */
async function waitModalClosed(page: Page): Promise<void> {
  await page.waitForFunction(() => !document.querySelector('#m')?.hasAttribute('visible'), null, { timeout: 8000 })
}

/** 模态是否仍打开（普通看 visible；top-layer 另核 dialog.open） */
async function modalStillOpen(
  page: Page,
  topLayer: boolean,
): Promise<{ visible: boolean; dialogOpen: boolean | null }> {
  return page.evaluate(
    ({ topLayer }) => {
      const modal = document.querySelector('#m')
      const dialog = [...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === modal,
      )
      return {
        visible: !!modal?.hasAttribute('visible'),
        dialogOpen: topLayer ? (dialog ? (dialog as HTMLDialogElement).open === true : false) : null,
      }
    },
    { topLayer },
  )
}

/** 真实焦点下钻（穿透 shadow / portal 宿主） */
async function deepActive(page: Page) {
  return page.evaluate(() => {
    let e: Element | null = document.activeElement
    while (e instanceof HTMLElement && e.shadowRoot?.activeElement) e = e.shadowRoot.activeElement
    return {
      tag: e?.localName ?? '',
      cls: typeof e?.className === 'string' ? e.className : '',
      value: e?.getAttribute?.('data-value') ?? null,
      id: e?.id ?? '',
    }
  })
}

/** 注入带 oas-tabs（more + context-menu）的 modal fixture 主体 */
function modalBody(topLayer: boolean): string {
  const panels = Array.from(
    { length: 10 },
    (_, i) => `<oas-tab-panel label="标签项目实验${i + 1}" value="t${i}"><p>内容${i + 1}</p></oas-tab-panel>`,
  ).join('')
  return `
    <oas-modal id="m" ${topLayer ? 'top-layer ' : ''}title="tabs Esc 层">
      <div class="tabs-wrap">
        <oas-tabs id="tabs" more context-menu aria-label="tabs Esc 层回归">
          ${panels}
        </oas-tabs>
      </div>
      <button id="other-btn" type="button">模态内其他按钮</button>
    </oas-modal>`
}

/** 等 more 按钮可用并打开 more 下拉（开态路由：portal 宿主存在 + 焦点落菜单项） */
async function openMoreDropdown(page: Page): Promise<void> {
  await page.waitForFunction(
    () => {
      const el = document.querySelector<HTMLElement & { shadowRoot: ShadowRoot }>('#tabs')
      const btn = el?.shadowRoot?.querySelector('.more-btn') as HTMLElement | null
      return !!btn && !btn.hidden
    },
    null,
    { timeout: 10000 },
  )
  await page.evaluate(() => {
    const el = document.querySelector<HTMLElement & { shadowRoot: ShadowRoot }>('#tabs')!
    ;(el.shadowRoot.querySelector('.more-btn') as HTMLElement).click()
  })
  await page.waitForFunction(
    () => {
      const host = document.querySelector<HTMLElement>('.oas-portal-tabs-more')
      const item = host?.shadowRoot?.querySelector<HTMLElement>('.more-item')
      if (!host || !item) return false
      let e: Element | null = document.activeElement
      while (e instanceof HTMLElement && e.shadowRoot?.activeElement) e = e.shadowRoot.activeElement
      return e === item
    },
    null,
    { timeout: 8000 },
  )
}

/** 等 more 下拉关闭（portal 宿主回收 + 组件 shadow 下拉隐藏） */
async function waitMoreClosed(page: Page): Promise<void> {
  await page.waitForFunction(
    () => {
      const el = document.querySelector<HTMLElement & { shadowRoot: ShadowRoot }>('#tabs')
      const dropdown = el?.shadowRoot?.querySelector<HTMLElement>('.more-dropdown')
      return (
        document.querySelectorAll('.oas-portal-tabs-more').length === 0 && !!dropdown && dropdown.hasAttribute('hidden')
      )
    },
    null,
    { timeout: 8000 },
  )
}

/** 真实右键标签订单菜单开态路由：portal 宿主存在 + 焦点落菜单首项 */
async function openContextMenu(page: Page): Promise<void> {
  const pt = await page.evaluate(() => {
    const el = document.querySelector<HTMLElement & { shadowRoot: ShadowRoot }>('#tabs')!
    const tab = el.shadowRoot.querySelector<HTMLElement>('[role="tab"][data-value="t1"]')!
    const r = tab.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })
  await page.mouse.click(pt.x, pt.y, { button: 'right' })
  await page.waitForFunction(
    () => {
      const host = document.querySelector<HTMLElement>('.oas-portal-tabs-context-menu')
      const item = host?.shadowRoot?.querySelector<HTMLElement>('.ctx-item')
      if (!host || !item) return false
      let e: Element | null = document.activeElement
      while (e instanceof HTMLElement && e.shadowRoot?.activeElement) e = e.shadowRoot.activeElement
      return e === item
    },
    null,
    { timeout: 8000 },
  )
}

/** 等右键菜单关闭（portal 宿主回收 + 还原隐藏态） */
async function waitContextClosed(page: Page): Promise<void> {
  await page.waitForFunction(
    () => {
      const el = document.querySelector<HTMLElement & { shadowRoot: ShadowRoot }>('#tabs')
      const menu = el?.shadowRoot?.querySelector<HTMLElement>('.ctx-menu')
      return (
        document.querySelectorAll('.oas-portal-tabs-context-menu').length === 0 && !!menu && menu.hasAttribute('hidden')
      )
    },
    null,
    { timeout: 8000 },
  )
}

/** 把焦点移到 modal 内其他按钮（菜单仍保持打开） */
async function focusOtherButton(page: Page): Promise<void> {
  await page.evaluate(() => {
    ;(document.querySelector('#other-btn') as HTMLElement).focus()
  })
}

for (const topLayer of [false, true]) {
  const mode = topLayer ? 'top-layer modal' : '普通 modal'

  test(`${mode} 内 tabs more 下拉：焦点内/外按 Esc 均只收下拉、回焦/不抢焦，关闭后再按才关 modal`, async ({ page }) => {
    const errors = await openFixture(page, modalBody(topLayer))
    await page.evaluate(() => document.querySelector('#m')!.setAttribute('visible', ''))
    await waitModalOpen(page, topLayer)

    // 场景 A：焦点在 more 下拉项上按 Esc → 只收下拉、modal 保持打开、焦点回 more 触发钮
    await openMoreDropdown(page)
    await page.keyboard.press('Escape')
    await waitMoreClosed(page)
    let st = await modalStillOpen(page, topLayer)
    expect(st.visible, '场景 A：modal 保持 visible').toBe(true)
    if (topLayer) expect(st.dialogOpen, '场景 A：top-layer dialog 保持 open').toBe(true)
    let active = await deepActive(page)
    expect(active.cls, '场景 A：焦点回 more 触发钮').toContain('more-btn')
    expect(await page.evaluate(() => document.querySelector('#m')!.hasAttribute('visible'))).toBe(true)

    // 场景 B：重开 more 下拉，焦点移到 modal 内其他按钮 → Esc 只收下拉、不抢焦、modal 保持打开
    await openMoreDropdown(page)
    await focusOtherButton(page)
    await page.keyboard.press('Escape')
    await waitMoreClosed(page)
    st = await modalStillOpen(page, topLayer)
    expect(st.visible, '场景 B：modal 保持 visible').toBe(true)
    if (topLayer) expect(st.dialogOpen, '场景 B：top-layer dialog 保持 open').toBe(true)
    active = await deepActive(page)
    expect(active.id, '场景 B：焦点在菜单外不抢焦（留在其他按钮）').toBe('other-btn')

    // 菜单关闭后再按 Esc → modal 正常关闭（无幽灵层）
    await page.keyboard.press('Escape')
    await waitModalClosed(page)
    st = await modalStillOpen(page, topLayer)
    expect(st.visible, '菜单关闭后 Esc 关 modal').toBe(false)
    expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
  })

  test(`${mode} 内 tabs 标签右键菜单：焦点内/外按 Esc 均只收菜单、回焦/不抢焦，关闭后再按才关 modal`, async ({
    page,
  }) => {
    const errors = await openFixture(page, modalBody(topLayer))
    await page.evaluate(() => document.querySelector('#m')!.setAttribute('visible', ''))
    await waitModalOpen(page, topLayer)

    // 场景 A：焦点在菜单项上按 Esc → 只收菜单、modal 保持打开、焦点回触发右键的标签
    await openContextMenu(page)
    await page.keyboard.press('Escape')
    await waitContextClosed(page)
    let st = await modalStillOpen(page, topLayer)
    expect(st.visible, '场景 A：modal 保持 visible').toBe(true)
    if (topLayer) expect(st.dialogOpen, '场景 A：top-layer dialog 保持 open').toBe(true)
    let active = await deepActive(page)
    expect(active.value, '场景 A：焦点回触发右键的标签').toBe('t1')
    expect(active.cls, '场景 A：焦点落回标签按钮').toContain('tab')

    // 场景 B：重开右键菜单，焦点移到 modal 内其他按钮 → Esc 只收菜单、不抢焦、modal 保持打开
    await openContextMenu(page)
    await focusOtherButton(page)
    await page.keyboard.press('Escape')
    await waitContextClosed(page)
    st = await modalStillOpen(page, topLayer)
    expect(st.visible, '场景 B：modal 保持 visible').toBe(true)
    if (topLayer) expect(st.dialogOpen, '场景 B：top-layer dialog 保持 open').toBe(true)
    active = await deepActive(page)
    expect(active.id, '场景 B：焦点在菜单外不抢焦（留在其他按钮）').toBe('other-btn')

    // 菜单关闭后再按 Esc → modal 正常关闭（无幽灵层）
    await page.keyboard.press('Escape')
    await waitModalClosed(page)
    st = await modalStillOpen(page, topLayer)
    expect(st.visible, '菜单关闭后 Esc 关 modal').toBe(false)
    expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
  })
}
