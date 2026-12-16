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

/** 动态构建实验场：overflow:hidden 圆角卡片 + 8 个宽标签的 more 模式 tabs（标签必然溢出） */
async function mountCard(page: Page, portal: 'on' | 'off', cardWidth: number, dir?: string): Promise<void> {
  await page.evaluate(
    ({ portal, cardWidth, dir, tabsId, cardId }) => {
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
      for (let i = 0; i < 8; i++) {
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
    { portal, cardWidth, dir, tabsId: TABS_ID, cardId: CARD_ID },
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
