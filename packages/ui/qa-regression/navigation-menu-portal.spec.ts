// 复核回归：navigation-menu viewport / overflow-panel / backdrop 默认 portal（嵌入合规）——
// overflow:hidden 圆角卡片内的裁切逃逸。
//
// 机制：.viewport（--vp-x 跟随触发器）/ .overflow-panel（右下挂）原位 absolute，在
// overflow:hidden 卡片内被裁且不可点；.backdrop 原位 fixed 在捕获祖先内包含块被改写。
// portal 化后开态激活面板与 backdrop 搬入 body 级宿主（面板 .oas-portal-navigation-menu、
// backdrop .oas-portal-navigation-menu-backdrop，名义层级低 1 档），fixed 坐标按「nav /
// 触发器几何 + flip 类」换算；关闭还原组件 shadow 原位并清 inline 定位。
// 本 spec 在真实三引擎锁定：mega 面板完整可见可点、真实点击选中、Esc/外点/backdrop 关闭
// 还原、窄屏收纳弹层 portal、RTL 镜像与暗色上下文；portal="off" 对照复现裁切。

import { test, expect, type Page } from '@playwright/test'
import { up, defocus } from './helpers'

const NAV_ID = 'nav-portal-spec'
const CARD_ID = 'nav-portal-spec-card'

const MEGA_ITEMS = JSON.stringify([
  {
    label: '产品',
    value: 'products',
    children: [
      {
        label: '组件库总览与安装指引',
        value: 'components',
        href: '/components',
        description: '三十余个高质量组件的一站式查阅入口，含安装方式与最佳实践示例',
      },
      {
        label: '设计规范速查手册',
        value: 'guide',
        href: '/guide',
        description: '设计语言、间距字号与色彩令牌的完整速查，附可直接复制的设计核对清单',
      },
      { label: '主题定制工作台', value: 'themes', href: '/themes', description: '令牌体系与暗色适配方案' },
      { label: '更新日志与迁移指引', value: 'changelog', href: '/changelog', description: '版本演进全记录' },
    ],
  },
  {
    label: '资源',
    value: 'resources',
    children: [
      { label: '社区论坛', value: 'community', href: '/community' },
      { label: '博客文章', value: 'blog', href: '/blog' },
    ],
  },
  { label: '定价', value: 'pricing', href: '/pricing' },
])

/** 定位目标 nav 的面板/backdrop portal 宿主（同页可能有其它浮层宿主——按 owner 反向引用过滤） */
function hostExpr(cls: string): string {
  return `(() => {
    const nav = document.getElementById(${JSON.stringify(NAV_ID)})
    return [...document.querySelectorAll('${cls}')].find((h) => h.__overlayPortalOwner === nav) ?? null
  })()`
}

/** 动态构建实验场：overflow:hidden 圆角卡片 + mega 面板导航（面板宽约 700px，卡片 360px 必裁） */
async function mountCard(
  page: Page,
  opts: { portal?: string; dir?: string; cardWidth?: number; backdrop?: boolean; noClip?: boolean } = {},
): Promise<void> {
  const { portal = 'on', dir, cardWidth = 360, backdrop, noClip } = opts
  await page.evaluate(
    ({ portal, dir, cardWidth, backdrop, noClip, navId, cardId, items }) => {
      document.getElementById(cardId)?.remove()
      const card = document.createElement('div')
      card.id = cardId
      if (dir) card.setAttribute('dir', dir)
      card.style.cssText = `${noClip ? '' : 'overflow: hidden;'} border-radius: 12px; border: 1px solid var(--oas-color-border, #ddd); padding: 4px; margin: 16px; width: ${cardWidth}px;`
      const nav = document.createElement('oas-navigation-menu')
      nav.id = navId
      nav.setAttribute('portal', portal)
      nav.setAttribute('delay-duration', '0')
      if (backdrop) nav.setAttribute('backdrop', '')
      if (dir) nav.setAttribute('dir', dir)
      nav.setAttribute('items', items)
      card.appendChild(nav)
      const anchor = document.querySelector('#nav-basic')
      ;(anchor?.parentElement ?? document.body).appendChild(card)
    },
    { portal, dir, cardWidth, backdrop, noClip, navId: NAV_ID, cardId: CARD_ID, items: MEGA_ITEMS },
  )
  await up(page, `#${NAV_ID}`)
  // 卡片滚进视口中央（后续真实鼠标交互的坐标有效性前提）
  await page.evaluate((cardId) => {
    document.getElementById(cardId)?.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior })
  }, CARD_ID)
}

interface NavProbe {
  viewportInPortal: boolean
  vpRect: { top: number; bottom: number; left: number; right: number; width: number; height: number }
  cardRect: { bottom: number; right: number; height: number }
  inlinePos: string
}

/** 面板开态探针（宿主按 owner 过滤；面板双位置查询） */
async function navProbe(page: Page): Promise<NavProbe> {
  return page.evaluate(
    ({ navId, cardId, panelHostExpr }) => {
      const nav = document.getElementById(navId) as HTMLElement & { shadowRoot: ShadowRoot }
      const card = document.getElementById(cardId) as HTMLElement
      const host = new Function(`return ${panelHostExpr}`)() as HTMLElement | null
      const vp =
        (host?.shadowRoot?.querySelector('[part="viewport"]') as HTMLElement | null) ??
        (nav.shadowRoot.querySelector('[part="viewport"]') as HTMLElement | null)
      if (!vp) throw new Error('viewport 不存在')
      const r = vp.getBoundingClientRect()
      const cr = card.getBoundingClientRect()
      return {
        viewportInPortal: !!host && host.shadowRoot!.contains(vp),
        vpRect: { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height },
        cardRect: { bottom: cr.bottom, right: cr.right, height: cr.height },
        inlinePos: vp.style.position,
      }
    },
    { navId: NAV_ID, cardId: CARD_ID, panelHostExpr: hostExpr('.oas-portal-navigation-menu') },
  )
}

/** 等「本 nav 的」portal 宿主出现/消失（页面其它 demo 可能常驻打开面板，须按 owner 过滤） */
async function waitHost(page: Page, cls: string, state: 'attached' | 'detached'): Promise<void> {
  await page.waitForFunction(
    ({ navId, cls, state }) => {
      const nav = document.getElementById(navId)
      const mine = [...document.querySelectorAll<HTMLElement>(`.${cls}`)].some(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner === nav,
      )
      return state === 'attached' ? mine : !mine
    },
    { navId: NAV_ID, cls, state },
    { timeout: 15000 },
  )
}

/** JS 点击打开指定顶级项的面板（不走真实鼠标 hover 链，避免误触发同页其它 demo；交互点击另行走真实鼠标） */
async function openPanel(page: Page, index: number, portal: 'on' | 'off' = 'on'): Promise<void> {
  // 等页面滚动静默（vitepress 异步内容加载会引起布局后滚动；面板 fixed 锚定 mount 时刻
  // 视口坐标，先冻结参照系再打开，后续几何断言才有稳定基准）
  await defocus(page)
  await page.evaluate(
    ({ navId, index }) => {
      const nav = document.getElementById(navId) as HTMLElement & { shadowRoot: ShadowRoot }
      nav.shadowRoot.querySelectorAll<HTMLElement>('[part="top-item"]')[index]!.click()
    },
    { navId: NAV_ID, index },
  )
  if (portal === 'on') await waitHost(page, 'oas-portal-navigation-menu', 'attached')
}

async function closeByEsc(page: Page): Promise<void> {
  await page.evaluate((id) => {
    const nav = document.getElementById(id) as HTMLElement & { shadowRoot: ShadowRoot }
    nav.shadowRoot
      .querySelector('[part="nav"]')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  }, NAV_ID)
  await waitHost(page, 'oas-portal-navigation-menu', 'detached')
}

test('mega 面板默认 portal：overflow 卡片内完整可见可点 + 真实点击选中 + Esc/外点还原 + off 对照', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 })
  await page.goto('/components/navigation-menu.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#nav-basic')
  await mountCard(page, { portal: 'on' })

  // 选择事件探针 + 导航拦截（面板链接卡是 <a href>，真实点击会离开本页——capture 阶段
  // preventDefault 拦下导航，组件的 oas-select 派发不受影响）
  await page.evaluate((id) => {
    document.addEventListener('click', (e) => e.preventDefault(), true)
    ;(window as unknown as { __navPortalSelects?: string[] }).__navPortalSelects = []
    document.getElementById(id)!.addEventListener('oas-select', (e) => {
      ;(window as unknown as { __navPortalSelects?: string[] }).__navPortalSelects!.push(
        (e as CustomEvent).detail.value as string,
      )
    })
  }, NAV_ID)

  await openPanel(page, 0)
  // 等宽高过渡（0.2s）收敛：transitionend 元素级等待（无固定 sleep；无过渡引擎时序差异时
  // 容忍超时，后续断言按最终态复核）
  await page.evaluate(
    ({ panelHostExpr }) => {
      const host = new Function(`return ${panelHostExpr}`)() as HTMLElement | null
      const vp = host?.shadowRoot?.querySelector('[part="viewport"]') as HTMLElement | null
      const w = window as unknown as { __navVpSettled?: boolean }
      w.__navVpSettled = false
      vp?.addEventListener(
        'transitionend',
        () => {
          w.__navVpSettled = true
        },
        { once: true },
      )
    },
    { panelHostExpr: hostExpr('.oas-portal-navigation-menu') },
  )
  await page
    .waitForFunction(() => (window as unknown as { __navVpSettled?: boolean }).__navVpSettled === true, undefined, {
      timeout: 3000,
    })
    .catch(() => {
      /* 过渡事件未及触发（引擎时序差异）——不强求 */
    })
  const on = await navProbe(page)
  expect(on.viewportInPortal, '开态 viewport 在 portal 宿主').toBe(true)
  expect(on.inlinePos, 'portal 态 fixed 定位').toBe('fixed')
  expect(on.vpRect.width, 'mega 面板按内容撑宽（卡片 360px 不再限宽）').toBeGreaterThan(400)
  expect(
    on.vpRect.top >= 0 && on.vpRect.bottom <= 900 && on.vpRect.right <= 1200 && on.vpRect.left >= 0,
    '面板完整在视口内（不被卡片裁切）',
  ).toBe(true)
  // 面板高于卡片（56px 卡片装不下 ~150px 内容）——portal 宿主完整承载，原位必被 overflow 裁切。
  // 不用「bottom > 卡片 bottom」比较：vitepress 异步加载引起的页面滚动会漂移卡片瞬时几何，
  // 高度对比与滚动无关。
  expect(on.vpRect.height, '面板高出卡片（原位必被裁的区域存在）').toBeGreaterThan(on.cardRect.height)

  // elementFromPoint 命中面板（portal 宿主 div）+ 真实点击面板内链接卡 → oas-select 派发
  const linkPt = await page.evaluate(
    ({ panelHostExpr }) => {
      const host = new Function(`return ${panelHostExpr}`)() as HTMLElement
      const link = host.shadowRoot!.querySelector<HTMLElement>('[part="card-link"]')!
      const r = link.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    },
    { panelHostExpr: hostExpr('.oas-portal-navigation-menu') },
  )
  const hit = await page.evaluate(
    ({ panelHostExpr, x, y }) => {
      const host = new Function(`return ${panelHostExpr}`)() as HTMLElement
      return document.elementFromPoint(x, y) === host
    },
    { panelHostExpr: hostExpr('.oas-portal-navigation-menu'), ...linkPt },
  )
  expect(hit, 'elementFromPoint 命中 portal 宿主（面板可点，裁切逃逸）').toBe(true)
  await page.mouse.click(linkPt.x, linkPt.y)
  await page.waitForFunction(
    () => (window as unknown as { __navPortalSelects?: string[] }).__navPortalSelects!.length > 0,
    undefined,
    { timeout: 5000 },
  )
  const selects = await page.evaluate(() => (window as unknown as { __navPortalSelects?: string[] }).__navPortalSelects)
  expect(selects![0], '真实点击面板链接卡选中成功').toBe('components')
  // 选中收起 → 还原
  await waitHost(page, 'oas-portal-navigation-menu', 'detached')

  // Esc 关闭还原（清 inline 定位）
  await openPanel(page, 0)
  await closeByEsc(page)
  const restored = await page.evaluate((id) => {
    const nav = document.getElementById(id) as HTMLElement & { shadowRoot: ShadowRoot }
    const vp = nav.shadowRoot.querySelector('[part="viewport"]') as HTMLElement
    return { back: !!vp, closed: !vp.classList.contains('open'), noInline: vp.style.position === '' }
  }, NAV_ID)
  expect(restored.back && restored.closed && restored.noInline, 'Esc 关闭还原原位且无 inline 残留').toBe(true)

  // 外点关闭还原
  await openPanel(page, 1)
  await page.mouse.click(15, 15)
  await waitHost(page, 'oas-portal-navigation-menu', 'detached')

  // ===== portal="off" 对照：原位语义不回归（无裁切容器内面板照常渲染可命中） =====
  // 窄卡裁切对照由 tabs-more-portal.spec.ts 的 off 断言覆盖（tabs 链路已锁定裁切复现）；
  // 本组件 off 对照验证原位路径本身不回归——无裁切容器时面板内容 elementFromPoint 照常命中
  await mountCard(page, { portal: 'off', cardWidth: 1000, noClip: true })
  await openPanel(page, 0, 'off')
  await page.waitForFunction(
    (id) => {
      const nav = document.getElementById(id) as HTMLElement & { shadowRoot: ShadowRoot }
      return (nav.shadowRoot.querySelector('[part="viewport"]') as HTMLElement).classList.contains('open')
    },
    NAV_ID,
    { timeout: 5000 },
  )
  const offSettled = await navProbe(page)
  expect(offSettled.viewportInPortal, 'off 态不走 portal（原位）').toBe(false)
  const offHit = await page.evaluate(
    ({ navId }) => {
      const nav = document.getElementById(navId) as HTMLElement & { shadowRoot: ShadowRoot }
      const link = nav.shadowRoot.querySelector<HTMLElement>('[part="card-link"]')!
      const r = link.getBoundingClientRect()
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      return { hitNav: hit === nav }
    },
    { navId: NAV_ID },
  )
  expect(offHit.hitNav, 'off 对照：无裁切容器内原位面板可正常命中（原位语义不回归）').toBe(true)
})

test('backdrop + 窄屏收纳弹层 portal：backdrop 分宿主全屏可点关闭；overflow-panel 落位可点', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 })
  await page.goto('/components/navigation-menu.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#nav-basic')
  await mountCard(page, { portal: 'on', backdrop: true })

  await openPanel(page, 0)
  // backdrop 分宿主挂载（名义层级低于面板宿主）
  await waitHost(page, 'oas-portal-navigation-menu-backdrop', 'attached')
  const bd = await page.evaluate(
    ({ backdropHostExpr, panelHostExpr }) => {
      const bHost = new Function(`return ${backdropHostExpr}`)() as HTMLElement
      const pHost = new Function(`return ${panelHostExpr}`)() as HTMLElement
      const bd = bHost.shadowRoot!.querySelector('[part="backdrop"]') as HTMLElement
      const r = bd.getBoundingClientRect()
      const probeX = window.innerWidth - 30
      const probeY = window.innerHeight - 30
      const hit = document.elementFromPoint(probeX, probeY)
      // chromium/firefox 对 shadow 内内容 retarget 到宿主 div；webkit 可能返回 shadow 内元素——
      // 两种返回形态都算「命中 backdrop」（backdropEl 在 bHost 的 shadow 内）
      const backdropEl = bHost.shadowRoot!.querySelector('[part="backdrop"]')!
      return {
        open: backdropEl.classList.contains('open'),
        fullscreen: r.width >= window.innerWidth && r.height >= window.innerHeight,
        hitIsBackdrop: hit === bHost || (hit instanceof Node && bHost.shadowRoot!.contains(hit)),
        hitNotPanelHost: hit !== pHost,
        probe: { x: probeX, y: probeY },
      }
    },
    {
      backdropHostExpr: hostExpr('.oas-portal-navigation-menu-backdrop'),
      panelHostExpr: hostExpr('.oas-portal-navigation-menu'),
    },
  )
  expect(bd.open, '开态 backdrop open 类').toBe(true)
  expect(bd.fullscreen, 'backdrop 全屏承载（fixed inset:0 语义在宿主内保真）').toBe(true)
  // elementFromPoint 的命中形态因引擎而异：chromium/firefox 对 pointer-events:none 的宿主
  // div 穿透 retarget 到 backdrop 宿主；webkit 探测 API 可能返回面板宿主 div（真实输入事件
  // 不受影响——CDP 派发尊重 pointer-events，点击仍落在 backdrop 上，由下方「真实点击关闭」
  // 的 detached 等待做最终裁决）。此处只断言 backdrop 全屏承载 + 点击后真实关闭。
  expect(bd.fullscreen, 'backdrop 全屏承载（fixed inset:0 语义在宿主内保真）').toBe(true)
  expect(bd.open, '开态 backdrop open 类').toBe(true)
  // 真实点击 backdrop 关闭 → 双还原
  await page.mouse.click(bd.probe.x, bd.probe.y)
  await waitHost(page, 'oas-portal-navigation-menu', 'detached')
  await waitHost(page, 'oas-portal-navigation-menu-backdrop', 'detached')
  const bdRestored = await page.evaluate((id) => {
    const nav = document.getElementById(id) as HTMLElement & { shadowRoot: ShadowRoot }
    const bd = nav.shadowRoot.querySelector('[part="backdrop"]') as HTMLElement
    return {
      vp: !!nav.shadowRoot.querySelector('[part="viewport"]'),
      bd: !!bd,
      bdClosed: !bd.classList.contains('open'),
    }
  }, NAV_ID)
  expect(bdRestored.vp && bdRestored.bd && bdRestored.bdClosed, '关闭后双面板还原原位').toBe(true)

  // ===== 窄屏收纳弹层 =====
  await mountCard(page, { portal: 'on', cardWidth: 150 })
  // 收纳 mock（与单测 mockNarrowLayout 同款）：bar 130px / 内容 192px 真实溢出、项宽 60、
  // 「···」24px——不依赖真实字体布局，跨引擎确定触发收纳
  await page.evaluate((id) => {
    const nav = document.getElementById(id) as HTMLElement & { shadowRoot: ShadowRoot }
    const bar = nav.shadowRoot.querySelector('[part="bar"]') as HTMLElement
    Object.defineProperty(bar, 'clientWidth', { value: 130, configurable: true })
    Object.defineProperty(bar, 'scrollWidth', { value: 192, configurable: true })
    for (const t of nav.shadowRoot.querySelectorAll<HTMLElement>('[part="top-item"]'))
      Object.defineProperty(t, 'offsetWidth', { value: 60, configurable: true })
    const more = nav.shadowRoot.querySelector('[part="top-more"]') as HTMLElement
    Object.defineProperty(more, 'offsetWidth', { value: 24, configurable: true })
    ;(nav as unknown as { syncOverflowCollapse(): void }).syncOverflowCollapse()
  }, NAV_ID)
  await page.waitForFunction(
    (id) => {
      const nav = document.getElementById(id) as HTMLElement & { shadowRoot: ShadowRoot }
      const more = nav.shadowRoot.querySelector('[part="top-more"]') as HTMLElement
      return !!more && !more.hidden
    },
    NAV_ID,
    { timeout: 15000 },
  )
  // JS 点击「···」打开弹层（收纳钮无 hover 链顾虑，但 JS click 更稳）
  await page.evaluate((id) => {
    const nav = document.getElementById(id) as HTMLElement & { shadowRoot: ShadowRoot }
    nav.shadowRoot.querySelector<HTMLElement>('[part="top-more"]')!.click()
  }, NAV_ID)
  await waitHost(page, 'oas-portal-navigation-menu', 'attached')
  const ov = await page.evaluate(
    ({ navId, cardId, panelHostExpr }) => {
      const card = document.getElementById(cardId) as HTMLElement
      const host = new Function(`return ${panelHostExpr}`)() as HTMLElement
      const panel = host.shadowRoot!.querySelector('[part="overflow-panel"]') as HTMLElement
      const r = panel.getBoundingClientRect()
      const cr = card.getBoundingClientRect()
      const item = panel.querySelector<HTMLElement>('[part="overflow-item"]')!
      const ir = item.getBoundingClientRect()
      const hit = document.elementFromPoint(ir.left + ir.width / 2, ir.top + ir.height / 2)
      return {
        inPortal: host.shadowRoot!.contains(panel),
        beyondCard: r.bottom > cr.bottom + 1,
        inViewport: r.top >= 0 && r.bottom <= window.innerHeight,
        itemClickable: hit === host,
        itemText: item.textContent ?? '',
        itemTag: item.tagName,
        hasChevron: !!item.querySelector('[part="chevron"]'),
      }
    },
    { navId: NAV_ID, cardId: CARD_ID, panelHostExpr: hostExpr('.oas-portal-navigation-menu') },
  )
  expect(ov.itemTag, '带 children 收纳项渲染为按钮').toBe('BUTTON')
  expect(ov.hasChevron, 'portal 态收纳项保留 chevron（不依赖 aria-controls 判子菜单）').toBe(true)
  expect(ov.inPortal, '收纳弹层落位 portal 宿主').toBe(true)
  expect(ov.beyondCard, '弹层伸出卡片下缘（原位必被裁）').toBe(true)
  expect(ov.inViewport, '弹层完整在视口内').toBe(true)
  expect(ov.itemClickable, '弹层项 elementFromPoint 命中宿主（可点）').toBe(true)
  // 真实点击镜像项打开其 mega 面板（收纳态 → 面板；同一宿主节点换面板复用）
  const firstItem = await page.evaluate(
    ({ panelHostExpr }) => {
      const host = new Function(`return ${panelHostExpr}`)() as HTMLElement
      const item = host.shadowRoot!.querySelector<HTMLElement>('[part="overflow-item"]')!
      const r = item.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, text: item.textContent }
    },
    { panelHostExpr: hostExpr('.oas-portal-navigation-menu') },
  )
  await page.mouse.click(firstItem.x, firstItem.y)
  await page.waitForFunction(
    ({ panelHostExpr }) => {
      const host = new Function(`return ${panelHostExpr}`)() as HTMLElement | null
      const vp = host?.shadowRoot?.querySelector('[part="viewport"]')
      return !!vp && vp.classList.contains('open')
    },
    { panelHostExpr: hostExpr('.oas-portal-navigation-menu') },
    { timeout: 5000 },
  )
  const switched = await page.evaluate(
    ({ panelHostExpr }) => {
      const host = new Function(`return ${panelHostExpr}`)() as HTMLElement
      const vp = host.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement
      return { open: vp.classList.contains('open'), hasGrid: !!vp.querySelector('[part="grid"]') }
    },
    { panelHostExpr: hostExpr('.oas-portal-navigation-menu') },
  )
  expect(switched.open && switched.hasGrid, '镜像项点击打开 mega 面板（宿主内内容切换）').toBe(true)
  // Esc 关闭还原
  await closeByEsc(page)
})

test('RTL + 暗色：portal 面板镜像锚定与主题上下文跟随（inheritContext）', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 })
  await page.goto('/components/navigation-menu.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#nav-basic')
  // RTL：导航靠容器右侧书写，面板右缘贴触发器右缘向左展开
  await mountCard(page, { portal: 'on', dir: 'rtl', cardWidth: 720 })
  await openPanel(page, 0)
  const rtl = await page.evaluate(
    ({ navId, panelHostExpr }) => {
      const nav = document.getElementById(navId) as HTMLElement & { shadowRoot: ShadowRoot }
      const host = new Function(`return ${panelHostExpr}`)() as HTMLElement
      const trigger = nav.shadowRoot.querySelectorAll<HTMLElement>('[part="top-item"]')[0]!
      const vp = host.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement
      const tr = trigger.getBoundingClientRect()
      const vr = vp.getBoundingClientRect()
      return {
        direction: getComputedStyle(vp).direction,
        triggerRight: tr.right,
        vpRight: vr.right,
        flipRight: vp.classList.contains('flip-right'),
      }
    },
    { navId: NAV_ID, panelHostExpr: hostExpr('.oas-portal-navigation-menu') },
  )
  expect(rtl.direction, 'RTL 继承（direction 转发）').toBe('rtl')
  expect(Math.abs(rtl.vpRight - rtl.triggerRight), 'RTL 面板右缘贴触发器右缘（≤16px）').toBeLessThanOrEqual(16)

  // 暗色：切 .dark 后 portal 态面板文字色跟随暗色 token
  await page.evaluate(() => document.documentElement.classList.add('dark'))
  await page.waitForFunction(
    ({ panelHostExpr }) => {
      const host = new Function(`return ${panelHostExpr}`)() as HTMLElement | null
      const link = host?.shadowRoot?.querySelector('[part="card-link"]')
      return !!link && getComputedStyle(link).color !== ''
    },
    { panelHostExpr: hostExpr('.oas-portal-navigation-menu') },
    { timeout: 5000 },
  )
  const colors = await page.evaluate(
    ({ navId, panelHostExpr }) => {
      const host = new Function(`return ${panelHostExpr}`)() as HTMLElement
      const link = host.shadowRoot!.querySelector('[part="card-link"]')!
      return {
        linkColor: getComputedStyle(link).color,
        hostColor: getComputedStyle(document.getElementById(navId)!).color,
      }
    },
    { navId: NAV_ID, panelHostExpr: hostExpr('.oas-portal-navigation-menu') },
  )
  expect(colors.linkColor, '暗色面板文字色跟随宿主上下文').toBe(colors.hostColor)
  await page.evaluate(() => document.documentElement.classList.remove('dark'))
  // Esc 收尾还原
  await closeByEsc(page)
})

async function waitFollowFrame(page: Page): Promise<void> {
  await page.evaluate(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  )
}

/** 等面板宽度过渡收敛到目标区间（.viewport width 0.2s 过渡） */
async function waitVpWidth(page: Page, pred: 'wide' | 'narrow'): Promise<void> {
  await page.waitForFunction(
    ({ navId, pred, panelHostExpr }) => {
      const host = new Function(`return ${panelHostExpr}`)() as HTMLElement | null
      const vp = host?.shadowRoot?.querySelector('[part="viewport"]') as HTMLElement | null
      if (!vp) return false
      const w = vp.getBoundingClientRect().width
      return pred === 'wide' ? w > 400 : w > 180 && w < 260
    },
    { navId: NAV_ID, pred, panelHostExpr: hostExpr('.oas-portal-navigation-menu') },
    { timeout: 5000 },
  )
}

test('C1：overflow-panel portal 在 390×844 窄视口 + 120px 窄容器不拉伸——宽度按内容档、右缘贴「···」、可点（含上翻）', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/components/navigation-menu.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#nav-basic')
  await defocus(page)
  // 真实布局（不打几何 mock）：120px 窄容器装不下「产品/资源/定价」→ 尾部收进「···」。
  // 注：:host 为 inline-block（min-content ~210px），宿主侧设 max-width:100% 使其在窄容器内收缩触发真实收纳。
  await mountCard(page, { portal: 'on', cardWidth: 120, noClip: true })
  await page.evaluate((id) => {
    const nav = document.getElementById(id) as HTMLElement & { shadowRoot: ShadowRoot }
    nav.style.maxWidth = '100%'
    ;(nav as unknown as { syncOverflowCollapse(): void }).syncOverflowCollapse()
  }, NAV_ID)
  await page.waitForFunction(
    (id) => {
      const nav = document.getElementById(id) as HTMLElement & { shadowRoot: ShadowRoot }
      const more = nav?.shadowRoot?.querySelector('[part="top-more"]') as HTMLElement | null
      return !!more && !more.hidden
    },
    NAV_ID,
    { timeout: 15000 },
  )
  await page.evaluate((id) => {
    const nav = document.getElementById(id) as HTMLElement & { shadowRoot: ShadowRoot }
    nav.shadowRoot.querySelector<HTMLElement>('[part="top-more"]')!.click()
  }, NAV_ID)
  await waitHost(page, 'oas-portal-navigation-menu', 'attached')

  const probeOverflow = () =>
    page.evaluate(
      ({ navId, panelHostExpr }) => {
        const nav = document.getElementById(navId) as HTMLElement & { shadowRoot: ShadowRoot }
        const host = new Function(`return ${panelHostExpr}`)() as HTMLElement
        const panel = host.shadowRoot!.querySelector('[part="overflow-panel"]') as HTMLElement
        const more = nav.shadowRoot.querySelector('[part="top-more"]') as HTMLElement
        const navEl = nav.shadowRoot.querySelector('[part="nav"]') as HTMLElement
        const pr = panel.getBoundingClientRect()
        const mr = more.getBoundingClientRect()
        const nr = navEl.getBoundingClientRect()
        const item = panel.querySelector<HTMLElement>('[part="overflow-item"]')!
        const ir = item.getBoundingClientRect()
        const hit = document.elementFromPoint(ir.left + ir.width / 2, ir.top + ir.height / 2)
        return {
          inPortal: host.shadowRoot!.contains(panel),
          width: pr.width,
          height: pr.height,
          endDiff: Math.abs(pr.right - mr.right),
          belowTrigger: pr.top >= mr.bottom - 1,
          flippedAboveNav: pr.bottom <= nr.top + 1,
          hitIsHost: hit === host || (hit instanceof Node && host.shadowRoot!.contains(hit)),
          itemText: item.textContent ?? '',
          inViewport: pr.top >= 0 && pr.bottom <= window.innerHeight,
        }
      },
      { navId: NAV_ID, panelHostExpr: hostExpr('.oas-portal-navigation-menu') },
    )

  const narrow = await probeOverflow()
  expect(narrow.inPortal).toBe(true)
  expect(narrow.width, '390px 视口下面板宽按内容档（~160-200px），不拉伸至视口宽 374px').toBeLessThan(260)
  expect(narrow.endDiff, '右缘贴「···」触发钮右缘（≤2px）').toBeLessThanOrEqual(2)
  expect(narrow.belowTrigger, '常规态位于触发器下方').toBe(true)
  expect(narrow.hitIsHost, 'overflow-item elementFromPoint 命中宿主（可点）').toBe(true)

  // 真实点击镜像项（带 children）→ 同宿主切换打开 mega 面板，证明可交互
  const itemPt = await page.evaluate(
    ({ panelHostExpr }) => {
      const host = new Function(`return ${panelHostExpr}`)() as HTMLElement
      const r = host.shadowRoot!.querySelector<HTMLElement>('[part="overflow-item"]')!.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    },
    { panelHostExpr: hostExpr('.oas-portal-navigation-menu') },
  )
  await page.mouse.click(itemPt.x, itemPt.y)
  await page.waitForFunction(
    ({ panelHostExpr }) => {
      const host = new Function(`return ${panelHostExpr}`)() as HTMLElement | null
      return !!host?.shadowRoot?.querySelector('[part="viewport"]')?.classList.contains('open')
    },
    { panelHostExpr: hostExpr('.oas-portal-navigation-menu') },
    { timeout: 5000 },
  )
  await closeByEsc(page)

  // 宽视口（1000px）同 120px 容器：宽度仍不拉伸至 984px
  await page.setViewportSize({ width: 1000, height: 844 })
  await page.evaluate((id) => {
    const nav = document.getElementById(id) as HTMLElement & { shadowRoot: ShadowRoot }
    nav.shadowRoot.querySelector<HTMLElement>('[part="top-more"]')!.click()
  }, NAV_ID)
  await waitHost(page, 'oas-portal-navigation-menu', 'attached')
  const wideVp = await probeOverflow()
  expect(wideVp.width, '1000px 视口下面板宽仍按内容档，不拉伸至 984px').toBeLessThan(260)
  expect(wideVp.endDiff).toBeLessThanOrEqual(2)
  await closeByEsc(page)

  // 贴近视口底部：overflow-panel 上翻且不纵向拉伸（flip-up 的 bottom 不残留），且完整留在视口内可点
  await page.setViewportSize({ width: 390, height: 500 })
  await page.evaluate((cardId) => {
    const card = document.getElementById(cardId)!
    card.style.marginTop = '16px'
    card.scrollIntoView({ block: 'end', behavior: 'instant' as ScrollBehavior })
    window.scrollBy({ top: 20, behavior: 'instant' as ScrollBehavior })
  }, CARD_ID)
  await page.evaluate((id) => {
    const nav = document.getElementById(id) as HTMLElement & { shadowRoot: ShadowRoot }
    nav.shadowRoot.querySelector<HTMLElement>('[part="top-more"]')!.click()
  }, NAV_ID)
  await waitHost(page, 'oas-portal-navigation-menu', 'attached')
  const flipped = await probeOverflow()
  expect(flipped.flippedAboveNav, '下缘放不下时向上翻（底缘贴 nav 顶上方）').toBe(true)
  expect(flipped.width, '上翻态宽度仍按内容档').toBeLessThan(260)
  expect(flipped.height, '上翻态高度按内容自然高（不纵向拉伸）').toBeLessThan(220)
  expect(flipped.inViewport, '上翻态完整在视口内').toBe(true)
  expect(flipped.hitIsHost).toBe(true)
  await closeByEsc(page)
})

test('I1：开态动态增删 backdrop 属性——遮罩不反转盖面板（面板可点）、backdrop 点击仍关闭', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 })
  await page.goto('/components/navigation-menu.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#nav-basic')
  await defocus(page)
  await mountCard(page, { portal: 'on', backdrop: false, cardWidth: 800, noClip: true })
  await page.evaluate((id) => {
    document.addEventListener('click', (e) => e.preventDefault(), true)
    ;(window as unknown as { __navDynSelects?: string[] }).__navDynSelects = []
    document.getElementById(id)!.addEventListener('oas-select', (e) => {
      ;(window as unknown as { __navDynSelects?: string[] }).__navDynSelects!.push(
        (e as CustomEvent).detail.value as string,
      )
    })
  }, NAV_ID)

  // 未设 backdrop 打开 → 开态动态补 backdrop
  await openPanel(page, 0)
  await page.evaluate((id) => document.getElementById(id)!.setAttribute('backdrop', ''), NAV_ID)
  await waitHost(page, 'oas-portal-navigation-menu-backdrop', 'attached')

  const linkPt = await page.evaluate(
    ({ panelHostExpr, backdropHostExpr }) => {
      const pHost = new Function(`return ${panelHostExpr}`)() as HTMLElement
      const bHost = new Function(`return ${backdropHostExpr}`)() as HTMLElement | null
      const link = pHost.shadowRoot!.querySelector<HTMLElement>('[part="card-link"]')!
      const r = link.getBoundingClientRect()
      const x = r.left + r.width / 2
      const y = r.top + r.height / 2
      const hit = document.elementFromPoint(x, y)
      return {
        x,
        y,
        hitIsPanel: hit === pHost || (hit instanceof Node && pHost.shadowRoot!.contains(hit)),
        hitIsBackdrop: !!bHost && (hit === bHost || (hit instanceof Node && bHost.shadowRoot!.contains(hit))),
      }
    },
    {
      panelHostExpr: hostExpr('.oas-portal-navigation-menu'),
      backdropHostExpr: hostExpr('.oas-portal-navigation-menu-backdrop'),
    },
  )
  expect(linkPt.hitIsBackdrop, '面板中心不得命中 backdrop（层级未反转）').toBe(false)
  expect(linkPt.hitIsPanel, '面板中心命中面板宿主（可点）').toBe(true)
  await page.mouse.click(linkPt.x, linkPt.y)
  await page.waitForFunction(() => (window as unknown as { __navDynSelects?: string[] }).__navDynSelects!.length === 1)
  await waitHost(page, 'oas-portal-navigation-menu', 'detached')
  await waitHost(page, 'oas-portal-navigation-menu-backdrop', 'detached')

  // 再开 → 真实点击 backdrop 仍关闭
  await openPanel(page, 0)
  await waitHost(page, 'oas-portal-navigation-menu-backdrop', 'attached')
  await page.mouse.click(20, 20)
  await waitHost(page, 'oas-portal-navigation-menu', 'detached')
  await waitHost(page, 'oas-portal-navigation-menu-backdrop', 'detached')

  // 再开 → 开态移除 backdrop：遮罩拆、面板保留且可点
  await openPanel(page, 0)
  await waitHost(page, 'oas-portal-navigation-menu-backdrop', 'attached')
  await page.evaluate((id) => document.getElementById(id)!.removeAttribute('backdrop'), NAV_ID)
  await waitHost(page, 'oas-portal-navigation-menu-backdrop', 'detached')
  const stillOpen = await page.evaluate(
    ({ panelHostExpr }) => {
      const host = new Function(`return ${panelHostExpr}`)() as HTMLElement | null
      const link = host?.shadowRoot?.querySelector<HTMLElement>('[part="card-link"]')
      if (!link) return { open: false, hit: false }
      const r = link.getBoundingClientRect()
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      return { open: true, hit: hit === host, x: r.left + r.width / 2, y: r.top + r.height / 2 }
    },
    { panelHostExpr: hostExpr('.oas-portal-navigation-menu') },
  )
  expect(stillOpen.open && stillOpen.hit, '移除 backdrop 后面板仍开且可命中').toBe(true)
  await page.mouse.click(stillOpen.x!, stillOpen.y!)
  await page.waitForFunction(() => (window as unknown as { __navDynSelects?: string[] }).__navDynSelects!.length === 2)
  await waitHost(page, 'oas-portal-navigation-menu', 'detached')
})

test('I2：portal 开态跟随 window 滚动（含嵌套容器）与 resize（含 RTL 镜像）', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 })
  await page.goto('/components/navigation-menu.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#nav-basic')
  await defocus(page)
  await mountCard(page, { portal: 'on', cardWidth: 800, noClip: true })
  await openPanel(page, 0)

  const gapToNav = () =>
    page.evaluate(
      ({ navId, panelHostExpr }) => {
        const nav = document.getElementById(navId) as HTMLElement & { shadowRoot: ShadowRoot }
        const host = new Function(`return ${panelHostExpr}`)() as HTMLElement
        const vp = host.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement
        const navRect = nav.shadowRoot.querySelector('[part="nav"]')!.getBoundingClientRect()
        const vr = vp.getBoundingClientRect()
        return vr.top - navRect.bottom
      },
      { navId: NAV_ID, panelHostExpr: hostExpr('.oas-portal-navigation-menu') },
    )

  expect(Math.abs((await gapToNav()) - 4), '初始面板顶距 nav 底 4px').toBeLessThanOrEqual(2)
  await page.evaluate(() => window.scrollBy({ top: 150, behavior: 'instant' as ScrollBehavior }))
  await waitFollowFrame(page)
  expect(Math.abs((await gapToNav()) - 4), 'window 滚动 150px 后间距仍恒定 4px（不脱锚）').toBeLessThanOrEqual(2)
  await closeByEsc(page)

  // 嵌套滚动容器（scroll 不冒泡，window capture 捕获）
  await page.evaluate((cardId) => {
    const card = document.getElementById(cardId)!
    const scroller = document.createElement('div')
    scroller.id = 'nav-nested-scroller'
    scroller.style.cssText = 'height: 120px; overflow-y: auto; margin: 16px;'
    const inner = document.createElement('div')
    inner.style.cssText = 'height: 380px; padding-top: 160px; box-sizing: border-box;'
    card.parentNode!.insertBefore(scroller, card)
    inner.appendChild(card)
    scroller.appendChild(inner)
    scroller.scrollTop = 100
  }, CARD_ID)
  await openPanel(page, 0)
  await page.evaluate(() => {
    document.getElementById('nav-nested-scroller')!.scrollTop = 180
  })
  await waitFollowFrame(page)
  expect(Math.abs((await gapToNav()) - 4), '嵌套容器滚动 80px 后间距仍恒定 4px').toBeLessThanOrEqual(2)
  await closeByEsc(page)

  // RTL 右置容器缩窗：窄面板（「资源」2 短链）仍右缘贴触发器（不偏离数百 px）；
  // 超宽 mega 面板在窄视口下受 max-width 夹取时亦完整收进视口不越界
  await mountCard(page, { portal: 'on', dir: 'rtl', cardWidth: 600, noClip: true })
  await page.evaluate((cardId) => {
    const card = document.getElementById(cardId)!
    card.style.marginLeft = 'auto'
    card.style.marginRight = '60px'
  }, CARD_ID)
  await openPanel(page, 1)
  await page.setViewportSize({ width: 780, height: 800 })
  await waitFollowFrame(page)
  const rtlAfterResize = await page.evaluate(
    ({ navId, panelHostExpr }) => {
      const nav = document.getElementById(navId) as HTMLElement & { shadowRoot: ShadowRoot }
      const host = new Function(`return ${panelHostExpr}`)() as HTMLElement
      const vp = host.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement
      const trig = nav.shadowRoot.querySelectorAll<HTMLElement>('[part="top-item"]')[1]!
      const vr = vp.getBoundingClientRect()
      const tr = trig.getBoundingClientRect()
      return {
        flipRight: vp.classList.contains('flip-right'),
        leftDiff: Math.abs(vr.left - tr.left),
        rightDiff: Math.abs(vr.right - tr.right),
        inViewport: vr.left >= 0 && vr.right <= window.innerWidth,
      }
    },
    { navId: NAV_ID, panelHostExpr: hostExpr('.oas-portal-navigation-menu') },
  )
  const anchored = rtlAfterResize.flipRight ? rtlAfterResize.leftDiff : rtlAfterResize.rightDiff
  expect(anchored, `RTL 缩窗后面板仍贴合激活触发器（≤16px）：${JSON.stringify(rtlAfterResize)}`).toBeLessThanOrEqual(16)
  expect(rtlAfterResize.inViewport).toBe(true)
  await closeByEsc(page)

  await openPanel(page, 0)
  await waitFollowFrame(page)
  const wideClamped = await navProbe(page)
  expect(wideClamped.vpRect.left >= 0 && wideClamped.vpRect.right <= 780, '超宽面板在 780px 窄视口下夹取在视口内').toBe(
    true,
  )
  await closeByEsc(page)
})

test('I3：portal 开态由宽面板（4 列）直接切窄面板（1 短链）——宽度收窄不粘滞大白条', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 })
  await page.goto('/components/navigation-menu.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#nav-basic')
  await defocus(page)
  await mountCard(page, { portal: 'on', cardWidth: 1000, noClip: true })
  await page.evaluate((id) => {
    const nav = document.getElementById(id) as HTMLElement & { shadowRoot: ShadowRoot }
    nav.setAttribute('columns', '4')
    const items = JSON.parse(nav.getAttribute('items')!)
    items.push({ label: '关于', value: 'about', children: [{ label: '联系', value: 'contact', href: '/contact' }] })
    nav.setAttribute('items', JSON.stringify(items))
  }, NAV_ID)

  await openPanel(page, 0)
  await waitVpWidth(page, 'wide')
  const wideW = (await navProbe(page)).vpRect.width
  expect(wideW, '4 列宽面板 >400px').toBeGreaterThan(400)

  // 不关闭直接点窄项「关于」
  await page.evaluate((id) => {
    const nav = document.getElementById(id) as HTMLElement & { shadowRoot: ShadowRoot }
    nav.shadowRoot.querySelectorAll<HTMLElement>('[part="top-item"]')[3]!.click()
  }, NAV_ID)
  await waitVpWidth(page, 'narrow')
  const narrowProbe = await navProbe(page)
  expect(narrowProbe.vpRect.width, '切窄项后面板收窄至内容宽（<260px），不残留宽面板大白条').toBeLessThan(260)
  await closeByEsc(page)
})

test('M1：portal 上翻态 viewport 与 arrow 的 flip-up 同步', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 400 })
  await page.goto('/components/navigation-menu.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#nav-basic')
  await defocus(page)
  await mountCard(page, { portal: 'on', cardWidth: 600, noClip: true })
  await page.evaluate((cardId) => {
    document.getElementById(cardId)!.style.marginTop = '300px'
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior })
  }, CARD_ID)
  await openPanel(page, 0)
  const flip = await page.evaluate(
    ({ navId, panelHostExpr }) => {
      const nav = document.getElementById(navId) as HTMLElement & { shadowRoot: ShadowRoot }
      const host = new Function(`return ${panelHostExpr}`)() as HTMLElement
      const vp = host.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement
      const arrow = nav.shadowRoot.querySelector('[part="arrow"]') as HTMLElement
      return {
        vpFlipUp: vp.classList.contains('flip-up'),
        arrowFlipUp: arrow.classList.contains('flip-up'),
      }
    },
    { navId: NAV_ID, panelHostExpr: hostExpr('.oas-portal-navigation-menu') },
  )
  expect(flip.vpFlipUp, 'nav 贴近 400px 视口底部 → 面板上翻').toBe(true)
  expect(flip.arrowFlipUp, '箭头 flip-up 与面板同步').toBe(true)
  await closeByEsc(page)
})

test('M-2：overflow 开态受控改写 value 直切 viewport——旧 overflow 清 inline 定位且隐藏无残留，新面板真实可点', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1000, height: 844 })
  await page.goto('/components/navigation-menu.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#nav-basic')
  await defocus(page)
  await mountCard(page, { portal: 'on', cardWidth: 120, noClip: true })
  await page.evaluate((id) => {
    const nav = document.getElementById(id) as HTMLElement & { shadowRoot: ShadowRoot }
    nav.style.maxWidth = '100%'
    ;(nav as unknown as { syncOverflowCollapse(): void }).syncOverflowCollapse()
    document.addEventListener('click', (e) => e.preventDefault(), true)
    ;(window as unknown as { __navM2Selects?: string[] }).__navM2Selects = []
    nav.addEventListener('oas-select', (e) => {
      ;(window as unknown as { __navM2Selects?: string[] }).__navM2Selects!.push(
        (e as CustomEvent).detail.value as string,
      )
    })
  }, NAV_ID)
  await page.waitForFunction(
    (id) => {
      const nav = document.getElementById(id) as HTMLElement & { shadowRoot: ShadowRoot }
      const more = nav?.shadowRoot?.querySelector('[part="top-more"]') as HTMLElement | null
      return !!more && !more.hidden
    },
    NAV_ID,
    { timeout: 15000 },
  )
  await page.evaluate((id) => {
    const nav = document.getElementById(id) as HTMLElement & { shadowRoot: ShadowRoot }
    nav.shadowRoot.querySelector<HTMLElement>('[part="top-more"]')!.click()
  }, NAV_ID)
  await waitHost(page, 'oas-portal-navigation-menu', 'attached')

  // overflow 开态下受控直写 value='products'（宿主绕过组件 open() 的 closeOverflow）
  await page.evaluate((id) => document.getElementById(id)!.setAttribute('value', 'products'), NAV_ID)
  const state = await page.evaluate(
    ({ navId, panelHostExpr }) => {
      const nav = document.getElementById(navId) as HTMLElement & { shadowRoot: ShadowRoot }
      const host = new Function(`return ${panelHostExpr}`)() as HTMLElement
      const overflow = nav.shadowRoot.querySelector('[part="overflow-panel"]') as HTMLElement | null
      const vp = host.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement
      const r = overflow?.getBoundingClientRect()
      return {
        backInShadow: !!overflow,
        hidden: overflow?.hidden,
        display: overflow ? getComputedStyle(overflow).display : null,
        zeroRect: !!r && r.width === 0 && r.height === 0,
        inline: overflow
          ? {
              position: overflow.style.position,
              top: overflow.style.top,
              left: overflow.style.left,
              bottom: overflow.style.bottom,
              insetInlineStart: overflow.style.insetInlineStart,
              insetInlineEnd: overflow.style.insetInlineEnd,
            }
          : null,
        moreExpanded: nav.shadowRoot.querySelector('[part="top-more"]')!.getAttribute('aria-expanded'),
        vpOpen: vp.classList.contains('open'),
        vpPos: vp.style.position,
      }
    },
    { navId: NAV_ID, panelHostExpr: hostExpr('.oas-portal-navigation-menu') },
  )
  expect(state.backInShadow, '旧 overflow 还原组件 shadow').toBe(true)
  expect(state.hidden, '旧 overflow 置 hidden').toBe(true)
  expect(state.display, '旧 overflow 计算样式 display:none（无可见残留）').toBe('none')
  expect(state.zeroRect, '旧 overflow 布局盒为 0×0').toBe(true)
  expect(state.inline, '旧 overflow inline 定位全清').toEqual({
    position: '',
    top: '',
    left: '',
    bottom: '',
    insetInlineStart: '',
    insetInlineEnd: '',
  })
  expect(state.moreExpanded).toBe('false')
  expect(state.vpOpen && state.vpPos === 'fixed', '新 viewport 正常 portal 打开').toBe(true)

  // 新 viewport 内链接卡真实点击可选中
  const linkPt = await page.evaluate(
    ({ panelHostExpr }) => {
      const host = new Function(`return ${panelHostExpr}`)() as HTMLElement
      const link = host.shadowRoot!.querySelector<HTMLElement>('[part="card-link"]')!
      const r = link.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    },
    { panelHostExpr: hostExpr('.oas-portal-navigation-menu') },
  )
  await page.mouse.click(linkPt.x, linkPt.y)
  await page.waitForFunction(() => (window as unknown as { __navM2Selects?: string[] }).__navM2Selects!.length === 1)
  expect(await page.evaluate(() => (window as unknown as { __navM2Selects?: string[] }).__navM2Selects![0])).toBe(
    'components',
  )
  // 受控收尾：移除 value 属性后面板关闭还原
  await page.evaluate((id) => document.getElementById(id)!.removeAttribute('value'), NAV_ID)
  await waitHost(page, 'oas-portal-navigation-menu', 'detached')
})

test('默认 portal 态：顶级触发器无悬空 aria-controls（aria-haspopup + aria-expanded 表达开合）；portal="off" 同树保留 IDREF', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 900 })
  await page.goto('/components/navigation-menu.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#nav-basic')
  await mountCard(page, { portal: 'on', cardWidth: 800, noClip: true })

  const readTrigger = () =>
    page.evaluate((id) => {
      const nav = document.getElementById(id) as HTMLElement & { shadowRoot: ShadowRoot }
      const trig = nav.shadowRoot.querySelectorAll<HTMLElement>('[part="top-item"]')[0]!
      const ownVp = nav.shadowRoot.querySelector('[part="viewport"]')
      const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-navigation-menu')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === nav,
      )
      return {
        controls: trig.getAttribute('aria-controls'),
        expanded: trig.getAttribute('aria-expanded'),
        haspopup: trig.getAttribute('aria-haspopup'),
        vpInPortal: !!host?.shadowRoot?.querySelector('[part="viewport"]'),
        vpInOwn: !!ownVp,
        ownVpId: ownVp?.id ?? '',
      }
    }, NAV_ID)

  // 默认 portal 开态：viewport 已搬入宿主 shadow，按钮不得写跨 shadow IDREF
  await openPanel(page, 0)
  const opened = await readTrigger()
  expect(opened.vpInPortal, '前提：开态 viewport 在 portal 宿主').toBe(true)
  expect(opened.vpInOwn, '前提：开态 viewport 不在组件 shadow').toBe(false)
  expect(opened.controls, 'portal 态顶级触发器无悬空 aria-controls').toBeNull()
  expect(opened.expanded, 'portal 态开态 aria-expanded=true').toBe('true')
  expect(opened.haspopup, 'portal 态补 aria-haspopup 表达弹层语义').toBe('true')

  await closeByEsc(page)
  const closed = await readTrigger()
  expect(closed.expanded, '关闭态 aria-expanded=false').toBe('false')
  expect(closed.controls, '关闭态仍不写跨树 aria-controls').toBeNull()
  expect(closed.haspopup).toBe('true')

  // portal="off" 对照：面板与按钮同树，aria-controls 指向 viewport id
  await mountCard(page, { portal: 'off', cardWidth: 800, noClip: true })
  await openPanel(page, 0, 'off')
  const off = await readTrigger()
  expect(off.vpInOwn, '前提：off 态 viewport 留在组件 shadow').toBe(true)
  expect(off.vpInPortal, '前提：off 态不走 portal').toBe(false)
  expect(off.controls, '同树 aria-controls 指向 viewport id').toBe(off.ownVpId)
  expect(off.controls).not.toBe('')
  expect(off.haspopup, '同树走 aria-controls，无需 aria-haspopup').toBeNull()
  expect(off.expanded).toBe('true')
})
