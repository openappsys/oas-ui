// portal 缺省行为的真浏览器回归：捕获祖先（transform）下的 fixed 包含块逃逸、原位还原、
// 无孤儿宿主、焦点流与 console 零告警。机制层（会话/回收/判定扩宿主）由 oas-sidebar.test.ts
// 的 portal describe 覆盖；本套件锁「用户看到的几何与感知」——机制绿不等于视觉对。
import { expect, test, type Page } from '@playwright/test'

/** 等待抽屉面板真实可见（滑入完成） */
async function waitDrawerVisible(page: Page): Promise<void> {
  await page.waitForFunction(
    () => {
      const host = document.querySelector('.oas-portal-sidebar-drawer')
      const p = host?.shadowRoot?.querySelector('.panel')
      return !!p && getComputedStyle(p).visibility === 'visible'
    },
    undefined,
    { timeout: 5000 },
  )
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/components/sidebar.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => !!customElements.get('oas-sidebar'), undefined, { timeout: 15000 })
})

test('transform 捕获祖先下移动抽屉 portal 逃逸：面板/遮罩锚定视口，portal=off 对照被捕获退化', async ({ page }) => {
  await page.setViewportSize({ width: 480, height: 800 })
  await page.waitForFunction(() => document.querySelector('oas-sidebar')?.shadowRoot != null, undefined, {
    timeout: 15000,
  })
  const r = await page.evaluate(async () => {
    const make = (portal: string) => {
      // transform 祖先改写 fixed 包含块（CSS 规范行为）：组件互嵌（modal 玻璃质感等）即触发。
      // fixed 定位把 fixture 钉在视口内（长页 demo 流末尾追加会落到视口外——锚点出视口会触发
      // 定位引擎的 collisionPadding 钳位，几何断言口径失真）
      const wrap = document.createElement('div')
      wrap.style.cssText = 'position: fixed; top: 80px; left: 20px; transform: translate(40px, 30px); height: 300px;'
      const sb = document.createElement('oas-sidebar')
      sb.setAttribute('mobile-breakpoint', '600')
      sb.setAttribute('portal', portal)
      sb.setAttribute('items', JSON.stringify([{ label: '首页', value: 'home', icon: 'star' }]))
      wrap.appendChild(sb)
      document.body.appendChild(wrap)
      return {
        wrap,
        sb: sb as HTMLElement & { openDrawer(): void; closeDrawer(): void; shadowRoot: ShadowRoot },
      }
    }
    const settle = async (pred: () => boolean): Promise<void> => {
      const t0 = performance.now()
      while (performance.now() - t0 < 5000) {
        if (pred()) return
        await new Promise((res) => requestAnimationFrame(res))
      }
    }
    const rect = (el: Element) => {
      const b = el.getBoundingClientRect()
      return {
        left: Math.round(b.left),
        top: Math.round(b.top),
        width: Math.round(b.width),
        height: Math.round(b.height),
      }
    }
    // 双实例同开 → 两个宿主：按设施写入的 owner 反向引用精确归属，不用类名 querySelector 歧义取
    const hostOf = (sb: Element) =>
      [...document.querySelectorAll<HTMLElement>('.oas-portal-sidebar-drawer')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === sb,
      ) ?? null
    const off = make('off')
    const on = make('on')
    // 先开后开 on：入焦焦点最终落在 on 的面板内（off 原位入焦会被 on 的入焦覆盖）
    off.sb.openDrawer()
    on.sb.openDrawer()
    await settle(() => {
      const p = hostOf(on.sb)?.shadowRoot?.querySelector('.panel')
      return !!p && getComputedStyle(p).visibility === 'visible' && Math.round(p.getBoundingClientRect().left) === 0
    })
    const host = hostOf(on.sb)!
    const onPanel = host.shadowRoot!.querySelector('.panel')!
    const onMask = host.shadowRoot!.querySelector('.mask')!
    const out = {
      hostCount: [...document.querySelectorAll('.oas-portal-sidebar-drawer')].filter(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === on.sb,
      ).length,
      hostDataMobile: host.hasAttribute('data-mobile'),
      onPanel: rect(onPanel),
      onMask: rect(onMask),
      offWrap: rect(off.wrap),
      offPanel: rect(off.sb.shadowRoot!.querySelector('.panel')!),
      offMask: rect(off.sb.shadowRoot!.querySelector('.mask')!),
      activeIsHost: document.activeElement === host,
      deepActivePart: host.shadowRoot!.activeElement?.getAttribute('part') ?? null,
      layerClassPresent: !!host.shadowRoot!.querySelector('.drawer-layer'),
      varsForwarded: (host.getAttribute('style') ?? '').includes('--oas-'),
    }
    // 清理：关闭回收（后续断言外不留浮层）
    on.sb.closeDrawer()
    off.sb.closeDrawer()
    return out
  })
  expect(r.hostCount, '抽屉开态恰有一个 portal 宿主').toBe(1)
  expect(r.hostDataMobile, '宿主状态镜像 data-mobile（面板 :host 规则前提）').toBe(true)
  expect(r.layerClassPresent, '遮罩+面板整层在层容器内').toBe(true)
  expect(r.varsForwarded, '主题变量经设施转发到宿主 inline').toBe(true)
  expect(r.onPanel, 'portal 态面板贴视口左上、全视口高（捕获逃逸）').toEqual({
    left: 0,
    top: 0,
    width: 220,
    height: 800,
  })
  expect(r.onMask, 'portal 态遮罩盖满视口').toEqual({ left: 0, top: 0, width: 480, height: 800 })
  // 对照组 portal=off：fixed 被捕获祖先改写 → 面板/遮罩退化成祖先盒（几何偏离视口）
  expect(r.offPanel.left, 'off 面板 x 随祖先平移（捕获证据）').toBe(r.offWrap.left)
  expect(r.offPanel.height, 'off 面板高度退化成祖先盒高').toBe(300)
  expect(r.offMask.height, 'off 遮罩高度退化成祖先盒高').toBe(300)
  // 焦点流（五类坑之二）：面板搬移后焦点仍在面板内（retarget 到宿主），未丢 body
  expect(r.activeIsHost, '面板内焦点 retarget 到宿主 div').toBe(true)
  expect(r.deepActivePart, '深层焦点在面板首项（nav item）').toBe('item')
})

test('transform 捕获祖先下折叠 flyout portal 逃逸：面板锚定父项 inline-end + gap，portal=off 对照整体偏移', async ({
  page,
}) => {
  const r = await page.evaluate(() => {
    const ITEMS = JSON.stringify([
      { label: '业务管理', value: 'biz', icon: 'star', children: [{ label: '订单', value: 'ord' }] },
    ])
    const make = (portal: string) => {
      // fixed 钉在视口内（理由同上：锚点出视口触发定位引擎钳位，几何断言失真）
      const wrap = document.createElement('div')
      wrap.style.cssText = 'position: fixed; top: 80px; left: 20px; transform: translate(40px, 30px); height: 200px;'
      const sb = document.createElement('oas-sidebar')
      sb.setAttribute('collapsed', '')
      sb.setAttribute('portal', portal)
      sb.setAttribute('items', ITEMS)
      wrap.appendChild(sb)
      document.body.appendChild(wrap)
      return { wrap, sb: sb as HTMLElement }
    }
    const rect = (el: Element) => {
      const b = el.getBoundingClientRect()
      return { left: Math.round(b.left), right: Math.round(b.right), top: Math.round(b.top) }
    }
    const hostOf = (sb: Element) =>
      [...document.querySelectorAll<HTMLElement>('.oas-portal-sidebar-flyout')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === sb,
      ) ?? null
    const off = make('off')
    const on = make('on')
    const parentOf = (sb: HTMLElement) =>
      sb.shadowRoot!.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]')!
    ;(parentOf(off.sb) as HTMLElement).click()
    ;(parentOf(on.sb) as HTMLElement).click()
    const host = hostOf(on.sb)!
    const onFlyout = host.shadowRoot!.querySelector<HTMLElement>('[part="flyout"]')!
    const offFlyout = off.sb.shadowRoot!.querySelector<HTMLElement>('[part="flyout"]')!
    const out = {
      hostCount: [...document.querySelectorAll('.oas-portal-sidebar-flyout')].filter(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === on.sb,
      ).length,
      onBtn: rect(parentOf(on.sb)),
      onFlyout: rect(onFlyout),
      offWrap: rect(off.wrap),
      offBtn: rect(parentOf(off.sb)),
      offFlyout: rect(offFlyout),
    }
    // 清理
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    return out
  })
  expect(r.hostCount, 'flyout 开态恰有一个 portal 宿主（按 owner 归属）').toBe(1)
  // 定位引擎 right-start：left = anchor.right + gap(4)，top = anchor.top（无碰撞回退的窗口内）
  expect(
    Math.abs(r.onFlyout.left - (r.onBtn.right + 4)),
    'portal 态 flyout 贴父项右缘 + 4px（视口坐标）',
  ).toBeLessThanOrEqual(1)
  expect(Math.abs(r.onFlyout.top - r.onBtn.top), 'portal 态 flyout 顶缘对齐父项顶缘').toBeLessThanOrEqual(2)
  // 对照组 portal=off：定位坐标照算，但 fixed 被捕获祖先改写 → 面板整体随祖先平移
  expect(
    Math.abs(r.offFlyout.left - (r.offWrap.left + r.offBtn.right + 4)),
    'off flyout x = 祖先原点 + 视口坐标（捕获证据）',
  ).toBeLessThanOrEqual(1)
  expect(
    Math.abs(r.offFlyout.top - (r.offWrap.top + r.offBtn.top)),
    'off flyout y = 祖先原点 + 视口坐标',
  ).toBeLessThanOrEqual(2)
})

test('移动抽屉连续开合三次：每次原位还原、无孤儿宿主、层容器不残留', async ({ page }) => {
  await page.setViewportSize({ width: 480, height: 800 })
  await page.waitForFunction(() => document.querySelector('#sidebar-drawer')?.shadowRoot != null, undefined, {
    timeout: 15000,
  })
  const r = await page.evaluate(async () => {
    const sb = document.querySelector<HTMLElement & { openDrawer(): void; closeDrawer(): void }>('#sidebar-drawer')!
    const hostCount = () => document.querySelectorAll('.oas-portal-sidebar-drawer').length
    const openSnap = () => {
      const host = document.querySelector<HTMLElement>('.oas-portal-sidebar-drawer')
      const panel = host?.shadowRoot?.querySelector('.panel')
      return {
        hosts: hostCount(),
        panelInHost: !!panel,
        // 滑入过渡落定后才取坐标（visibility 先行翻转，transform 还在动）
        panelLeft: panel ? Math.round(panel.getBoundingClientRect().left) : -999,
      }
    }
    const closedSnap = () => {
      const root = sb.shadowRoot!
      const aside = root.querySelector('aside')!
      const panel = root.querySelector('.panel') as HTMLElement | null
      return {
        hosts: hostCount(),
        panelInAside: !!panel && aside.contains(panel),
        maskLast: root.lastElementChild?.classList.contains('mask') ?? false,
        layerLeft: !!root.querySelector('.drawer-layer'),
        panelHidden: panel ? getComputedStyle(panel).visibility === 'hidden' : false,
      }
    }
    const settle = async (pred: () => boolean): Promise<void> => {
      const t0 = performance.now()
      while (performance.now() - t0 < 5000) {
        if (pred()) return
        await new Promise((res) => requestAnimationFrame(res))
      }
    }
    const cycles: Array<{ open: ReturnType<typeof openSnap>; closed: ReturnType<typeof closedSnap> }> = []
    for (let i = 0; i < 3; i++) {
      sb.openDrawer()
      await settle(() => {
        const p = document.querySelector('.oas-portal-sidebar-drawer')?.shadowRoot?.querySelector('.panel')
        return !!p && getComputedStyle(p).visibility === 'visible' && Math.round(p.getBoundingClientRect().left) === 0
      })
      cycles.push({ open: openSnap(), closed: closedSnap() })
      sb.closeDrawer()
      await settle(() => getComputedStyle(sb.shadowRoot!.querySelector('.panel')!).visibility === 'hidden')
      cycles[i]!.closed = closedSnap()
    }
    return { cycles, finalHosts: hostCount() }
  })
  expect(r.finalHosts, '收尾无孤儿宿主').toBe(0)
  for (const [i, c] of r.cycles.entries()) {
    expect(c.open.hosts, `第 ${i + 1} 次开：恰一个宿主`).toBe(1)
    expect(c.open.panelInHost, `第 ${i + 1} 次开：面板在宿主 shadow 内`).toBe(true)
    expect(c.open.panelLeft, `第 ${i + 1} 次开：面板贴视口 x=0`).toBe(0)
    expect(c.closed.hosts, `第 ${i + 1} 次关：宿主移除`).toBe(0)
    expect(c.closed.panelInAside, `第 ${i + 1} 次关：面板还原回 aside`).toBe(true)
    expect(c.closed.maskLast, `第 ${i + 1} 次关：遮罩回到模板末位`).toBe(true)
    expect(c.closed.layerLeft, `第 ${i + 1} 次关：层容器不残留`).toBe(false)
    expect(c.closed.panelHidden, `第 ${i + 1} 次关：面板关闭态隐藏（原位过渡落定）`).toBe(true)
  }
})

test('折叠 flyout 单开互斥 + Esc 逐层退出：宿主随开关进出、面板还原原位、焦点归还父项', async ({ page }) => {
  const r = await page.evaluate(() => {
    const sb = document.createElement('oas-sidebar')
    sb.setAttribute('collapsed', '')
    sb.setAttribute(
      'items',
      JSON.stringify([
        { label: '业务管理', value: 'biz', icon: 'star', children: [{ label: '订单', value: 'ord' }] },
        { label: '系统设置', value: 'sys', icon: 'gear', children: [{ label: '成员', value: 'mem' }] },
      ]),
    )
    document.body.appendChild(sb)
    const hostCount = () => document.querySelectorAll('.oas-portal-sidebar-flyout').length
    const parent = (v: string) => sb.shadowRoot!.querySelector<HTMLElement>(`[part="item"][data-value="${v}"]`)!
    const flyoutById = (v: string) => sb.shadowRoot!.querySelector<HTMLElement>(`[data-parent="${v}"]`)
    parent('biz').click()
    const hostA = document.querySelector<HTMLElement>('.oas-portal-sidebar-flyout')!
    const aOpen = {
      hosts: hostCount(),
      flyoutInHost: !!hostA.shadowRoot?.querySelector('[data-parent="biz"]'),
      flyoutInShadow: !!flyoutById('biz'),
      aExpanded: parent('biz').getAttribute('aria-expanded'),
    }
    parent('sys').click()
    const hostB = document.querySelector<HTMLElement>('.oas-portal-sidebar-flyout')!
    const bOpen = {
      hosts: hostCount(),
      flyoutInHost: !!hostB.shadowRoot?.querySelector('[data-parent="sys"]'),
      aFlyoutHiddenInShadow: flyoutById('biz')?.hidden ?? null,
      aExpanded: parent('biz').getAttribute('aria-expanded'),
      bExpanded: parent('sys').getAttribute('aria-expanded'),
    }
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    const closed = {
      hosts: hostCount(),
      bFlyoutInShadow: !!flyoutById('sys'),
      bFlyoutHidden: flyoutById('sys')?.hidden ?? null,
      bExpanded: parent('sys').getAttribute('aria-expanded'),
      focusBack: document.activeElement === sb,
    }
    sb.remove()
    return { aOpen, bOpen, closed, orphanAfterRemove: document.querySelectorAll('.oas-portal-sidebar-flyout').length }
  })
  expect(r.aOpen.hosts, 'A 开：恰一个宿主').toBe(1)
  expect(r.aOpen.flyoutInHost, 'A 开：A 面板在宿主内').toBe(true)
  expect(r.aOpen.flyoutInShadow, 'A 开：A 面板不在组件 shadow').toBe(false)
  expect(r.aOpen.aExpanded, 'A 开：父项展开态置位').toBe('true')
  expect(r.bOpen.hosts, 'B 开：仍是恰一个宿主（A 会话已被替换回收）').toBe(1)
  expect(r.bOpen.flyoutInHost, 'B 开：B 面板在宿主内').toBe(true)
  expect(r.bOpen.aFlyoutHiddenInShadow, 'A 面板已还原回 nav 且隐藏').toBe(true)
  expect(r.bOpen.aExpanded, 'A 父项展开态复位（单开互斥）').toBe('false')
  expect(r.bOpen.bExpanded, 'B 父项展开态置位').toBe('true')
  expect(r.closed.hosts, 'Esc 后宿主移除').toBe(0)
  expect(r.closed.bFlyoutInShadow, 'B 面板还原回组件 shadow').toBe(true)
  expect(r.closed.bFlyoutHidden, 'B 面板隐藏').toBe(true)
  expect(r.closed.bExpanded, 'B 父项展开态复位').toBe('false')
  expect(r.closed.focusBack, 'Esc 焦点归还父项（组件内焦点 retarget 到宿主元素）').toBe(true)
  expect(r.orphanAfterRemove, '元素移除后无孤儿宿主').toBe(0)
})

test('交互全程 console 零告警（抽屉开合 + flyout 开合/Esc/外点）', async ({ page }) => {
  const errs: string[] = []
  const warns: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error') errs.push(m.text())
    if (m.type() === 'warning') warns.push(m.text())
  })
  page.on('pageerror', (e) => errs.push(`pageerror: ${e.message}`))
  await page.setViewportSize({ width: 480, height: 800 })
  await page.waitForFunction(() => document.querySelector('#sidebar-drawer')?.shadowRoot != null, undefined, {
    timeout: 15000,
  })
  await page.evaluate(async () => {
    const settle = async (pred: () => boolean): Promise<void> => {
      const t0 = performance.now()
      while (performance.now() - t0 < 5000) {
        if (pred()) return
        await new Promise((res) => requestAnimationFrame(res))
      }
    }
    // 抽屉：开 → 关闭按钮关 → 遮罩点关 → Esc 关
    const sb = document.querySelector<HTMLElement & { openDrawer(): void; closeDrawer(): void }>('#sidebar-drawer')!
    sb.openDrawer()
    await settle(() => !!document.querySelector('.oas-portal-sidebar-drawer'))
    const host = document.querySelector<HTMLElement>('.oas-portal-sidebar-drawer')!
    ;(host.shadowRoot!.querySelector<HTMLElement>('[part="close"]') as HTMLElement).click()
    await settle(() => !document.querySelector('.oas-portal-sidebar-drawer'))
    sb.openDrawer()
    await settle(() => !!document.querySelector('.oas-portal-sidebar-drawer'))
    ;(
      document
        .querySelector<HTMLElement>('.oas-portal-sidebar-drawer')!
        .shadowRoot!.querySelector('.mask') as HTMLElement
    ).click()
    await settle(() => !document.querySelector('.oas-portal-sidebar-drawer'))
    sb.openDrawer()
    await settle(() => !!document.querySelector('.oas-portal-sidebar-drawer'))
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await settle(() => !document.querySelector('.oas-portal-sidebar-drawer'))
    // flyout：开 → 外点关（宽视口断点窄化：480 视口下默认 768 断点会进移动态、无 flyout）
    const fb = document.createElement('oas-sidebar')
    fb.setAttribute('collapsed', '')
    fb.setAttribute('mobile-breakpoint', '400')
    fb.setAttribute(
      'items',
      JSON.stringify([{ label: '业务', value: 'biz', icon: 'star', children: [{ label: '订单', value: 'ord' }] }]),
    )
    document.body.appendChild(fb)
    fb.shadowRoot!.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]')!.click()
    await settle(() => !!document.querySelector('.oas-portal-sidebar-flyout'))
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }))
    await settle(() => !document.querySelector('.oas-portal-sidebar-flyout'))
    fb.remove()
  })
  expect(errs, `console error:\n${[...new Set(errs)].slice(0, 5).join('\n')}`).toEqual([])
  expect(warns, `console warning:\n${[...new Set(warns)].slice(0, 5).join('\n')}`).toEqual([])
})
