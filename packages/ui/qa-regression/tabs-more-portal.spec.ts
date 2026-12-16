// 复核回归：tabs more 下拉默认 portal（嵌入合规）——overflow:hidden 圆角卡片内的裁切逃逸。
//
// 机制：more 下拉原位 absolute（top:100% 右下挂）在 overflow:hidden 卡片内，下拉下半部被
// 裁且不可点（卡片不是定位上下文，裁切边界直接吃掉下拉溢出区）。portal 化后开态下拉搬入
// body 级宿主（.oas-portal-tabs-more），改 position:fixed 按「更多」触发钮右对齐锚定，
// 下拉完整可见可点；关闭还原组件 shadow 原位并清 inline 定位。
// 本 spec 在真实三引擎锁定：
// 1. 默认 portal：overflow:hidden + border-radius:12px 卡片内打开 more 下拉，完整可见、
//    elementFromPoint 命中下拉（portal 宿主 div）、真实点击切换标签成功；
// 2. portal="off" 对照：同场景复现裁切（下拉伸出区 elementFromPoint 不再命中）。
// 遗留流程套件（tabs.spec.ts / oas-tabs.test.ts）统一 portal="off" 走原位，见各文件头注释。

import { test, expect, type Page } from '@playwright/test'
import { up, defocus } from './helpers'

const TABS_ID = 'tabs-more-portal'
const CARD_ID = 'tabs-more-portal-card'

/** 动态构建实验场：overflow:hidden 圆角卡片 + N 个宽标签的 more 模式 tabs（标签必然溢出） */
async function mountCard(
  page: Page,
  portal: 'on' | 'off',
  cardWidth: number,
  dir?: string,
  tabCount = 8,
): Promise<void> {
  await page.evaluate(
    ({ portal, cardWidth, dir, tabCount, tabsId, cardId }) => {
      document.getElementById(cardId)?.remove()
      const card = document.createElement('div')
      card.id = cardId
      if (dir) card.setAttribute('dir', dir)
      // 关键：overflow:hidden + 圆角（P0 缺陷场景：原位下拉下半部被裁且不可点）
      card.style.cssText = `overflow: hidden; border-radius: 12px; border: 1px solid var(--oas-color-border, #ddd); padding: 4px; margin: 16px; width: ${cardWidth}px;`
      const tabs = document.createElement('oas-tabs')
      tabs.id = tabsId
      tabs.setAttribute('more', '')
      tabs.setAttribute('portal', portal)
      tabs.setAttribute('aria-label', 'more portal 回归')
      for (let i = 0; i < tabCount; i++) {
        const p = document.createElement('oas-tab-panel')
        p.setAttribute('label', `标签项目实验${i + 1}`)
        p.setAttribute('value', `t${i}`)
        p.innerHTML = `<p>内容${i + 1}</p>`
        tabs.appendChild(p)
      }
      card.appendChild(tabs)
      const anchor = document.querySelector('#tabs-demo')
      ;(anchor?.parentElement ?? document.body).appendChild(card)
    },
    { portal, cardWidth, dir, tabCount, tabsId: TABS_ID, cardId: CARD_ID },
  )
  await up(page, `#${TABS_ID}`)
  // 等溢出检测与 more 按钮就位（ResizeObserver / update 异步链）
  await page.waitForFunction(
    (id) => {
      const el = document.getElementById(id) as HTMLElement & { shadowRoot: ShadowRoot }
      const btn = el?.shadowRoot?.querySelector('.more-btn') as HTMLElement | null
      return !!btn && !btn.hidden
    },
    TABS_ID,
    { timeout: 15000 },
  )
}

/** 定位目标 tabs 的 portal 宿主（同页可能有其它浮层宿主——按 owner 反向引用过滤） */
function findHostExpr(): string {
  return `(() => {
    const tabs = document.getElementById(${JSON.stringify(TABS_ID)})
    return [...document.querySelectorAll('.oas-portal-tabs-more')].find((h) => h.__overlayPortalOwner === tabs) ?? null
  })()`
}

interface ProbeState {
  dropdownInPortal: boolean
  dropdownRect: { top: number; bottom: number; left: number; right: number }
  cardRect: { bottom: number; right: number }
  lastItemCenter: { x: number; y: number }
  lastItemBeyondCard: boolean
  hitLocal: string | null
  hitIsPortalHost: boolean
}

/** 开态探针：下拉位置（portal 宿主或组件 shadow 双位置）、末项几何、elementFromPoint 命中 */
async function probe(page: Page): Promise<ProbeState> {
  return page.evaluate(
    ({ tabsId, cardId, hostExpr }) => {
      const tabs = document.getElementById(tabsId) as HTMLElement & { shadowRoot: ShadowRoot }
      const card = document.getElementById(cardId) as HTMLElement
      const host = new Function(`return ${hostExpr}`)() as HTMLElement | null
      const dropdown =
        (host?.shadowRoot?.querySelector('.more-dropdown') as HTMLElement | null) ??
        (tabs.shadowRoot.querySelector('.more-dropdown') as HTMLElement | null)
      if (!dropdown) throw new Error('下拉不存在（未打开）')
      const items = [...dropdown.querySelectorAll<HTMLElement>('.more-item')].filter((i) => !i.hidden)
      const last = items[items.length - 1]!
      const dr = dropdown.getBoundingClientRect()
      const lr = last.getBoundingClientRect()
      const cr = card.getBoundingClientRect()
      const cx = lr.left + lr.width / 2
      const cy = lr.top + lr.height / 2
      const hit = document.elementFromPoint(cx, cy)
      return {
        dropdownInPortal: !!host && host.shadowRoot!.contains(dropdown),
        dropdownRect: { top: dr.top, bottom: dr.bottom, left: dr.left, right: dr.right },
        cardRect: { bottom: cr.bottom, right: cr.right },
        lastItemCenter: { x: cx, y: cy },
        lastItemBeyondCard: lr.bottom > cr.bottom + 1,
        hitLocal: hit ? hit.localName : null,
        hitIsPortalHost: !!host && hit === host,
      }
    },
    { tabsId: TABS_ID, cardId: CARD_ID, hostExpr: findHostExpr() },
  )
}

/** 点击 more 按钮（真实鼠标事件；滚动卡片到视口中央） */
async function clickMore(page: Page): Promise<void> {
  await defocus(page)
  const pt = await page.evaluate((id) => {
    const el = document.getElementById(id) as HTMLElement & { shadowRoot: ShadowRoot }
    const btn = el.shadowRoot.querySelector('.more-btn') as HTMLElement
    btn.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior })
    const r = btn.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  }, TABS_ID)
  await page.mouse.click(pt.x, pt.y)
}

/** portal 态打开：点击后等宿主出现 */
async function openMore(page: Page): Promise<void> {
  await clickMore(page)
  await page.waitForSelector('.oas-portal-tabs-more', { state: 'attached' })
}

test('more 下拉默认 portal：overflow 卡片内完整可见可点 + 真实点击切换 + 关闭还原 + off 对照复现裁切', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 900 })
  await page.goto('/components/tabs.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#tabs-demo')
  await mountCard(page, 'on', 420)

  await openMore(page)
  const on = await probe(page)
  expect(on.dropdownInPortal, '开态下拉在 portal 宿主').toBe(true)
  expect(on.lastItemBeyondCard, '末项几何上伸出卡片（原位必被裁的区域）').toBe(true)
  expect(on.dropdownRect.bottom <= 900 && on.dropdownRect.top >= 0, '下拉完整在视口内（fixed 锚定不被裁）').toBe(true)
  expect(on.dropdownRect.right, '下拉右对齐触发钮、不越出视口右缘').toBeLessThanOrEqual(1200)
  expect(on.hitIsPortalHost, 'elementFromPoint 命中 portal 宿主（下拉可点，未被裁）').toBe(true)

  // 真实点击末项 → 标签切换成功（portal 态交互流穿透）
  const activeBefore = await page.evaluate(
    (id) => (document.getElementById(id) as HTMLElement).getAttribute('active'),
    TABS_ID,
  )
  await page.mouse.click(on.lastItemCenter.x, on.lastItemCenter.y)
  await page.waitForFunction(
    ({ id, prev }) => (document.getElementById(id) as HTMLElement).getAttribute('active') !== prev,
    { id: TABS_ID, prev: activeBefore },
    { timeout: 5000 },
  )
  const activeAfter = await page.evaluate(
    (id) => (document.getElementById(id) as HTMLElement).getAttribute('active'),
    TABS_ID,
  )
  expect(activeAfter, '真实点击下拉项切换标签成功').toMatch(/^t[0-7]$/)

  // 关闭还原：portal 宿主移除、下拉回组件 shadow（同一节点复用）
  await page.waitForSelector('.oas-portal-tabs-more', { state: 'detached' })
  const restored = await page.evaluate((id) => {
    const el = document.getElementById(id) as HTMLElement & { shadowRoot: ShadowRoot }
    const dropdown = el.shadowRoot.querySelector('.more-dropdown') as HTMLElement
    return { back: !!dropdown, hidden: dropdown.hasAttribute('hidden'), noInline: dropdown.style.position === '' }
  }, TABS_ID)
  expect(restored.back, '关闭后下拉还原组件 shadow').toBe(true)
  expect(restored.hidden, '还原为关闭态').toBe(true)
  expect(restored.noInline, '无 inline fixed 定位残留').toBe(true)

  // ===== portal="off" 对照：同场景复现裁切 =====
  await mountCard(page, 'off', 420)
  await clickMore(page)
  await page.waitForFunction(
    (id) => {
      const el = document.getElementById(id) as HTMLElement & { shadowRoot: ShadowRoot }
      const d = el.shadowRoot.querySelector('.more-dropdown') as HTMLElement
      return !!d && !d.hidden
    },
    TABS_ID,
    { timeout: 5000 },
  )
  const off = await probe(page)
  expect(off.dropdownInPortal, 'off 态不走 portal（原位）').toBe(false)
  expect(off.lastItemBeyondCard, '末项伸出卡片裁切区（对照面）').toBe(true)
  expect(off.hitIsPortalHost, 'off 态不存在 portal 宿主可命中').toBe(false)
  // 裁切生效：末项中心点的命中元素不在 tabs 内（落到卡片下方/下层元素）
  expect(off.hitLocal, '裁切区内 elementFromPoint 不命中 tabs 宿主').not.toBe('oas-tabs')
})

test('more 下拉 portal 态：RTL 容器左对齐镜像 + 暗色上下文跟随（inheritContext）', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 })
  await page.goto('/components/tabs.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#tabs-demo')
  // RTL：卡片 dir=rtl，more 按钮在书写终点（物理左），下拉应左对齐按钮左缘
  await mountCard(page, 'on', 420, 'rtl')
  await openMore(page)
  const rtlState = await page.evaluate(
    ({ tabsId, hostExpr }) => {
      const tabs = document.getElementById(tabsId) as HTMLElement & { shadowRoot: ShadowRoot }
      const host = new Function(`return ${hostExpr}`)() as HTMLElement
      const dropdown = host.shadowRoot!.querySelector('.more-dropdown') as HTMLElement
      const btn = tabs.shadowRoot.querySelector('.more-btn') as HTMLElement
      const br = btn.getBoundingClientRect()
      const dr = dropdown.getBoundingClientRect()
      return {
        dropdownLeft: dr.left,
        btnLeft: br.left,
        direction: getComputedStyle(dropdown).direction,
      }
    },
    { tabsId: TABS_ID, hostExpr: findHostExpr() },
  )
  expect(
    Math.abs(rtlState.dropdownLeft - rtlState.btnLeft),
    'RTL 下拉左对齐触发钮左缘（逻辑终点侧镜像，≤12px）',
  ).toBeLessThanOrEqual(12)
  expect(rtlState.direction, 'RTL 继承（inheritContext direction 转发）').toBe('rtl')

  // 暗色：切 .dark 后 portal 态下拉文字色跟随暗色 token（共享主题监听重跑 forwardVars）
  await page.evaluate(() => document.documentElement.classList.add('dark'))
  await page.waitForFunction(
    ({ hostExpr }) => {
      const host = new Function(`return ${hostExpr}`)() as HTMLElement | null
      return !!host?.shadowRoot?.querySelector('.more-item')
    },
    { hostExpr: findHostExpr() },
    { timeout: 5000 },
  )
  const colors = await page.evaluate(
    ({ tabsId, hostExpr }) => {
      const host = new Function(`return ${hostExpr}`)() as HTMLElement
      // 取非选中项（aria-current 首项走 primary 高亮色，不与宿主文字色同通道）
      const item = [...host.shadowRoot!.querySelectorAll<HTMLElement>('.more-item')].find(
        (i) => i.getAttribute('aria-current') !== 'true',
      )!
      return {
        itemColor: getComputedStyle(item).color,
        hostColor: getComputedStyle(document.getElementById(tabsId)!).color,
      }
    },
    { tabsId: TABS_ID, hostExpr: findHostExpr() },
  )
  expect(colors.itemColor, '暗色下拉文字色跟随宿主上下文（非硬编码亮色）').toBe(colors.hostColor)
  // 清理暗色标记（不污染同页其它测试）
  await page.evaluate(() => document.documentElement.classList.remove('dark'))
})

/** 等两帧 rAF（滚动/缩放跟随经 rAF 节流） */
async function waitFollowFrame(page: Page): Promise<void> {
  await page.evaluate(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  )
}

/** 读取 more 下拉与触发钮的视口间距/右缘对齐差 */
async function moreGap(page: Page): Promise<{ inPortal: boolean; topGap: number; rightDiff: number }> {
  return page.evaluate(
    ({ tabsId, hostExpr }) => {
      const tabs = document.getElementById(tabsId) as HTMLElement & { shadowRoot: ShadowRoot }
      const host = new Function(`return ${hostExpr}`)() as HTMLElement | null
      const dropdown =
        (host?.shadowRoot?.querySelector('.more-dropdown') as HTMLElement | null) ??
        (tabs.shadowRoot.querySelector('.more-dropdown') as HTMLElement | null)
      const btn = tabs.shadowRoot.querySelector('.more-btn') as HTMLElement
      const dr = dropdown!.getBoundingClientRect()
      const br = btn.getBoundingClientRect()
      return {
        inPortal: !!host && host.shadowRoot!.contains(dropdown),
        topGap: dr.top - br.bottom,
        rightDiff: Math.abs(dr.right - br.right),
      }
    },
    { tabsId: TABS_ID, hostExpr: findHostExpr() },
  )
}

test('I2：more 下拉 portal 开态跟随 window 滚动（含嵌套滚动容器 capture）与 resize 重定位', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 })
  await page.goto('/components/tabs.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#tabs-demo')
  await defocus(page)
  await mountCard(page, 'on', 420)
  await openMore(page)

  const initial = await moreGap(page)
  expect(initial.inPortal).toBe(true)
  expect(Math.abs(initial.topGap - 6), '初始下缘间距 6px').toBeLessThanOrEqual(2)
  expect(initial.rightDiff, '初始右缘贴触发钮右缘').toBeLessThanOrEqual(2)

  // 页面滚动 150px：fixed 快照若脱锚，间距会从 6px 漂到 156px
  await page.evaluate(() => window.scrollBy({ top: 150, behavior: 'instant' as ScrollBehavior }))
  await waitFollowFrame(page)
  const afterWinScroll = await moreGap(page)
  expect(Math.abs(afterWinScroll.topGap - 6), 'window 滚动 150px 后间距仍恒定为 6px').toBeLessThanOrEqual(2)
  expect(afterWinScroll.rightDiff, 'window 滚动后右缘仍贴触发钮').toBeLessThanOrEqual(2)

  // 嵌套滚动容器：scroll 事件不冒泡，靠 window capture 监听捕获
  await page.keyboard.press('Escape')
  await page.waitForFunction(
    ({ tabsId, hostExpr }) => {
      const tabs = document.getElementById(tabsId)!
      return ![...document.querySelectorAll<HTMLElement>('.oas-portal-tabs-more')].some(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner === tabs,
      )
    },
    { tabsId: TABS_ID, hostExpr: findHostExpr() },
  )
  await page.evaluate((cardId) => {
    const card = document.getElementById(cardId)!
    const scroller = document.createElement('div')
    scroller.id = 'tabs-nested-scroller'
    scroller.style.cssText = 'height: 140px; overflow-y: auto; margin: 16px;'
    const inner = document.createElement('div')
    inner.style.cssText = 'height: 420px; padding-top: 180px; box-sizing: border-box;'
    card.parentNode!.insertBefore(scroller, card)
    inner.appendChild(card)
    scroller.appendChild(inner)
    scroller.scrollTop = 100
  }, CARD_ID)
  await openMore(page)
  await page.evaluate(() => {
    document.getElementById('tabs-nested-scroller')!.scrollTop = 175
  })
  await waitFollowFrame(page)
  const afterNested = await moreGap(page)
  expect(Math.abs(afterNested.topGap - 6), '嵌套容器滚动 75px 后间距仍恒定为 6px').toBeLessThanOrEqual(2)
  expect(afterNested.rightDiff).toBeLessThanOrEqual(2)

  // 窗口 resize：右缘仍跟随触发钮
  await page.setViewportSize({ width: 820, height: 800 })
  await waitFollowFrame(page)
  const afterResize = await moreGap(page)
  expect(Math.abs(afterResize.topGap - 6), 'resize 后间距仍恒定为 6px').toBeLessThanOrEqual(2)
  expect(afterResize.rightDiff, 'resize 后右缘仍贴触发钮').toBeLessThanOrEqual(2)
  await page.keyboard.press('Escape')
})

test('I4：more 下拉 portal 上翻态搜索过滤收缩高度后重定位——底缘仍贴触发钮顶（间距 ~6px）', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 800 })
  await page.goto('/components/tabs.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#tabs-demo')
  await defocus(page)
  // 10 个标签 → 视口外 >5 项显示搜索框
  await mountCard(page, 'on', 360, undefined, 10)
  // 把触发钮滚到距视口底仅 24px 处（下方放不下过滤后的单项高度，保持上翻态）
  await page.evaluate((id) => {
    const tabs = document.getElementById(id) as HTMLElement & { shadowRoot: ShadowRoot }
    const btn = tabs.shadowRoot.querySelector('.more-btn') as HTMLElement
    const r = btn.getBoundingClientRect()
    window.scrollBy({ top: r.bottom - (window.innerHeight - 24), behavior: 'instant' as ScrollBehavior })
  }, TABS_ID)
  await defocus(page)
  // 直接按当前坐标真实点击（不走 clickMore 的 scrollIntoView center，保持贴底几何）
  const btnPt = await page.evaluate((id) => {
    const tabs = document.getElementById(id) as HTMLElement & { shadowRoot: ShadowRoot }
    const r = (tabs.shadowRoot.querySelector('.more-btn') as HTMLElement).getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  }, TABS_ID)
  await page.mouse.click(btnPt.x, btnPt.y)
  await page.waitForSelector('.oas-portal-tabs-more', { state: 'attached' })

  const before = await page.evaluate(
    ({ tabsId, hostExpr }) => {
      const tabs = document.getElementById(tabsId) as HTMLElement & { shadowRoot: ShadowRoot }
      const host = new Function(`return ${hostExpr}`)() as HTMLElement
      const dropdown = host.shadowRoot!.querySelector('.more-dropdown') as HTMLElement
      const btn = tabs.shadowRoot.querySelector('.more-btn') as HTMLElement
      const dr = dropdown.getBoundingClientRect()
      const br = btn.getBoundingClientRect()
      const search = dropdown.querySelector('.more-search') as HTMLInputElement
      return {
        flippedUp: dr.bottom < br.top,
        bottomGap: br.top - dr.bottom,
        height: dr.height,
        searchVisible: !search.hidden,
      }
    },
    { tabsId: TABS_ID, hostExpr: findHostExpr() },
  )
  expect(before.searchVisible, '视口外项 >5 显示搜索框').toBe(true)
  expect(before.flippedUp, '触发钮贴底 → 下拉上翻').toBe(true)
  expect(Math.abs(before.bottomGap - 6), '过滤前上翻底缘距触发钮顶 6px').toBeLessThanOrEqual(2)

  // 真实输入过滤至 1 项：高度收缩后须重算上翻 top，否则底缘悬空远离触发钮
  await page.locator('.oas-portal-tabs-more .more-search').fill('标签项目实验10')
  await page.waitForFunction(
    ({ hostExpr }) => {
      const host = new Function(`return ${hostExpr}`)() as HTMLElement
      return host.shadowRoot!.querySelectorAll('.more-item:not([hidden])').length === 1
    },
    { hostExpr: findHostExpr() },
  )
  const after = await page.evaluate(
    ({ tabsId, hostExpr }) => {
      const tabs = document.getElementById(tabsId) as HTMLElement & { shadowRoot: ShadowRoot }
      const host = new Function(`return ${hostExpr}`)() as HTMLElement
      const dropdown = host.shadowRoot!.querySelector('.more-dropdown') as HTMLElement
      const btn = tabs.shadowRoot.querySelector('.more-btn') as HTMLElement
      const dr = dropdown.getBoundingClientRect()
      const br = btn.getBoundingClientRect()
      return { flippedUp: dr.bottom < br.top, bottomGap: br.top - dr.bottom, height: dr.height }
    },
    { tabsId: TABS_ID, hostExpr: findHostExpr() },
  )
  expect(after.height, '过滤后面板高度显著收缩').toBeLessThan(before.height - 80)
  expect(after.flippedUp, '过滤后仍保持上翻贴合').toBe(true)
  expect(Math.abs(after.bottomGap - 6), '过滤收缩后底缘仍距触发钮顶 6px（不悬空）').toBeLessThanOrEqual(2)
  await page.keyboard.press('Escape')
})
