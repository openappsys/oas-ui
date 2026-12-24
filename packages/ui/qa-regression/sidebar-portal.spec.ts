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
  // WebKit translateX(0) 序列化可能返回 -0（Object.is(-0, 0) 为 false）——逐字段近似断言
  expect(Math.abs(r.onPanel.left), 'portal 态面板贴视口左缘').toBeLessThanOrEqual(1)
  expect(Math.abs(r.onPanel.top), 'portal 态面板贴视口顶缘').toBeLessThanOrEqual(1)
  expect(r.onPanel.width).toBe(220)
  expect(r.onPanel.height).toBe(800)
  expect(Math.abs(r.onMask.left)).toBeLessThanOrEqual(1)
  expect(Math.abs(r.onMask.top)).toBeLessThanOrEqual(1)
  expect(r.onMask.width).toBe(480)
  expect(r.onMask.height).toBe(800)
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
    // 指针语义开面板（click detail≥1，不动焦点）：键盘语义（detail=0）会把焦点送入面板
    // 首项，第二个实例开面板时的焦点迁出会按 focusout 收口关闭前一面板——本用例的几何
    // 对照需要两个面板同开同测
    ;(parentOf(off.sb) as HTMLElement).dispatchEvent(
      new MouseEvent('click', { bubbles: true, composed: true, detail: 1 }),
    )
    ;(parentOf(on.sb) as HTMLElement).dispatchEvent(
      new MouseEvent('click', { bubbles: true, composed: true, detail: 1 }),
    )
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
    expect(c.open.panelLeft, `第 ${i + 1} 次开：面板贴视口 x=0`).toBeCloseTo(0, 0)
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
    // 反证假绿：重新打开 flyout 后「开态直接 remove」——宿主必须随断连即刻回收
    // （先 Esc 关闭再 remove 的旧路径对回收逻辑是恒真断言，抓不住开态断连的孤儿）
    parent('sys').click()
    const reopened = { hosts: hostCount() }
    sb.remove()
    return {
      aOpen,
      bOpen,
      closed,
      reopened,
      orphanAfterRemove: document.querySelectorAll('.oas-portal-sidebar-flyout').length,
    }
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
  expect(r.reopened.hosts, '开态重建宿主在场（反证前置）').toBe(1)
  expect(r.orphanAfterRemove, 'flyout 开态直接 remove 后无孤儿宿主').toBe(0)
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

// —— C1/I1 回归：portal 态抽屉键盘导航。焦点随面板迁入宿主 shadow（retarget 到宿主 div），
// 位次判定须下钻深层活动元素——读组件 shadow 的 activeElement 恒为空会把 ↑/↓ 卡死在首/末项。
test('portal 抽屉键盘导航：真实按键 ↑/↓ 循环移动、Home/End 跳首末（跨宿主 shadow 位次）', async ({ page }) => {
  await page.setViewportSize({ width: 480, height: 800 })
  await page.waitForFunction(() => !!customElements.get('oas-sidebar'))
  await page.evaluate(() => {
    document.querySelector('#qa-drawer-kbd')?.remove()
    const el = document.createElement('oas-sidebar')
    el.id = 'qa-drawer-kbd'
    el.setAttribute('mobile-breakpoint', '600')
    el.setAttribute(
      'items',
      JSON.stringify([
        { label: '一', value: 'a' },
        { label: '二', value: 'b' },
        { label: '三', value: 'c' },
      ]),
    )
    document.body.appendChild(el)
  })
  await page.waitForFunction(() => (document.querySelector('#qa-drawer-kbd') as HTMLElement)?.dataset.mobile === 'true')
  await page.evaluate(() =>
    (document.querySelector('#qa-drawer-kbd') as HTMLElement & { openDrawer(): void }).openDrawer(),
  )
  await page.waitForFunction(() => !!document.querySelector('.oas-portal-sidebar-drawer'))
  const focused = () =>
    page.evaluate(() => {
      const host = document.querySelector('.oas-portal-sidebar-drawer')
      const deep = host?.shadowRoot?.activeElement as HTMLElement | null
      return deep?.dataset?.value ?? null
    })
  await expect.poll(focused, '打开入焦首项').toBe('a')
  await page.keyboard.press('ArrowDown')
  await expect.poll(focused, '↓ 移到第二项（portal 态位次不卡首项）').toBe('b')
  await page.keyboard.press('ArrowDown')
  await expect.poll(focused, '↓ 移到末项').toBe('c')
  await page.keyboard.press('ArrowDown')
  await expect.poll(focused, '↓ 末项环绕到首项').toBe('a')
  await page.keyboard.press('ArrowUp')
  await expect.poll(focused, '↑ 首项环绕到末项（portal 态位次不卡末项）').toBe('c')
  await page.keyboard.press('Home')
  await expect.poll(focused, 'Home 跳首项').toBe('a')
  await page.keyboard.press('End')
  await expect.poll(focused, 'End 跳末项').toBe('c')
  await page.evaluate(() => document.querySelector('#qa-drawer-kbd')?.remove())
})

// —— C1/M1② 回归：portal 态抽屉真实 Tab / Shift+Tab 焦点位次与首尾环绕（不只查
// defaultPrevented）。slotted footer 输入随桥接迁入宿主，必须落在焦点环内。 ——
test('portal 抽屉连续 Tab/Shift+Tab：焦点位次贴合 DOM 序 + 首尾环绕 + slotted footer 输入在环内', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 })
  await page.waitForFunction(() => !!customElements.get('oas-sidebar'))
  await page.evaluate(() => {
    document.querySelector('#qa-tab-cycle')?.remove()
    const el = document.createElement('oas-sidebar') as HTMLElement & { openDrawer(): void }
    el.id = 'qa-tab-cycle'
    el.setAttribute('mobile-breakpoint', '600')
    el.setAttribute(
      'items',
      JSON.stringify([
        { label: '收件箱', value: 'a' },
        { label: '设置', value: 'b' },
      ]),
    )
    const in1 = document.createElement('input')
    in1.slot = 'footer'
    in1.id = 'qa-tab-in1'
    in1.setAttribute('aria-label', '筛选项一')
    const in2 = document.createElement('input')
    in2.slot = 'footer'
    in2.id = 'qa-tab-in2'
    in2.setAttribute('aria-label', '筛选项二')
    el.append(in1, in2)
    document.body.appendChild(el)
    el.openDrawer()
  })
  await page.waitForFunction(() => !!document.querySelector('.oas-portal-sidebar-drawer'))
  const focused = () =>
    page.evaluate(() => {
      const probe = (n: Element | null): string | null => {
        if (!n) return null
        const id = (n as HTMLElement).id
        if (id?.startsWith('qa-tab-')) return `input:${id.slice('qa-tab-'.length)}`
        const v = (n as HTMLElement).dataset?.value
        if (v) return `item:${v}`
        const p = n.getAttribute('part')
        return p ? `part:${p}` : n.tagName.toLowerCase()
      }
      const host = document.querySelector('.oas-portal-sidebar-drawer')
      // 焦点可能在 portal 宿主 shadow 内（nav 项/关闭钮）或宿主 light DOM 内（桥接的
      // slotted 输入——document.activeElement 直达元素），两层都探
      return (
        probe((host?.shadowRoot?.activeElement as Element | null) ?? null) ??
        probe(document.activeElement as Element | null)
      )
    })
  await expect.poll(focused, '打开入焦首个导航项').toBe('item:a')
  await page.keyboard.press('Tab')
  await expect.poll(focused).toBe('item:b')
  await page.keyboard.press('Tab')
  await expect.poll(focused, 'Tab 进入 slotted footer 输入一（桥接后不跳过）').toBe('input:in1')
  await page.keyboard.press('Tab')
  await expect.poll(focused).toBe('input:in2')
  await page.keyboard.press('Tab')
  await expect.poll(focused, 'Tab 到面板关闭钮').toBe('part:close')
  await page.keyboard.press('Tab')
  await expect.poll(focused, 'Tab 末尾环绕回首项').toBe('item:a')
  await page.keyboard.press('Shift+Tab')
  await expect.poll(focused, 'Shift+Tab 反向环绕到关闭钮').toBe('part:close')
  await page.keyboard.press('Shift+Tab')
  await expect.poll(focused).toBe('input:in2')
  await page.evaluate(() => document.querySelector('#qa-tab-cycle')?.remove())
})

// —— C1 回归：portal 态复合 slotted 输入（自定义元素 shadow 内控件）打开后入焦不被抢回
// （ensureDrawerFocus 的「焦点在抽屉内」判定须感知 portal 宿主 light DOM）。 ——
test('portal 抽屉复合 slotted 输入：打开后入焦保持（不被抢回首项）', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 })
  await page.waitForFunction(() => !!customElements.get('oas-sidebar') && !!customElements.get('oas-input'))
  const r = await page.evaluate(async () => {
    document.querySelector('#qa-comp-input')?.remove()
    const el = document.createElement('oas-sidebar') as HTMLElement & { openDrawer(): void }
    el.id = 'qa-comp-input'
    el.setAttribute('mobile-breakpoint', '600')
    el.setAttribute('items', JSON.stringify([{ label: '收件箱', value: 'inbox' }]))
    const custom = document.createElement('oas-input')
    custom.slot = 'footer'
    const next = document.createElement('input')
    next.slot = 'footer'
    next.setAttribute('aria-label', '下一项')
    el.append(custom, next)
    document.body.appendChild(el)
    // 同步链路：openDrawer（桥接 + 打开边沿入焦 + 微任务幂等检查）后立即入焦复合输入内部控件，
    // 微任务的「焦点在抽屉内」判定不得把它抢回首项
    el.openDrawer()
    ;(custom.shadowRoot!.querySelector('input') as HTMLInputElement).focus()
    await new Promise((resolve) => setTimeout(resolve, 120))
    return {
      activeIsCustom: document.activeElement === custom,
      customBridged: !!document.querySelector('.oas-portal-sidebar-drawer')?.contains(custom),
    }
  })
  expect(r.customBridged, '前置：复合输入已随桥接迁入宿主').toBe(true)
  expect(r.activeIsCustom, '复合输入焦点保持（ensureDrawerFocus 不误抢）').toBe(true)
  await page.evaluate(() => document.querySelector('#qa-comp-input')?.remove())
})

// —— C1 回归：portal 态移动抽屉 footer sticky 钉底（面板搬移后 sticky 参照与几何不变）。 ——
test('portal 移动抽屉 footer：滚动全程钉在抽屉底边且不越出面板', async ({ page }) => {
  await page.setViewportSize({ width: 500, height: 700 })
  await page.waitForFunction(() => !!customElements.get('oas-sidebar'))
  const r = await page.evaluate(async () => {
    document.querySelector('#qa-drawer-foot')?.remove()
    const el = document.createElement('oas-sidebar') as HTMLElement & { openDrawer(): void; closeDrawer(): void }
    el.id = 'qa-drawer-foot'
    el.setAttribute('mobile-breakpoint', '600')
    el.setAttribute(
      'items',
      JSON.stringify(
        Array.from({ length: 30 }, (_, i) => ({ label: `菜单 ${i + 1}`, value: `m${i + 1}`, icon: 'star' })),
      ),
    )
    const footer = document.createElement('div')
    footer.setAttribute('slot', 'footer')
    footer.textContent = '成员筛选'
    footer.style.cssText = 'padding:8px'
    el.appendChild(footer)
    document.body.appendChild(el)
    const frame = () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res(null))))
    el.openDrawer()
    const settle = async (pred: () => boolean): Promise<void> => {
      const t0 = performance.now()
      while (performance.now() - t0 < 5000) {
        if (pred()) return
        await new Promise((res) => requestAnimationFrame(res))
      }
    }
    await settle(() => {
      const p = document.querySelector('.oas-portal-sidebar-drawer')?.shadowRoot?.querySelector('.panel')
      return !!p && getComputedStyle(p).visibility === 'visible' && Math.round(p.getBoundingClientRect().left) === 0
    })
    const host = document.querySelector('.oas-portal-sidebar-drawer')!
    const panel = host.shadowRoot!.querySelector<HTMLElement>('.panel')!
    const foot = host.shadowRoot!.querySelector<HTMLElement>('[part="foot"]')!
    const read = () => {
      const p = panel.getBoundingClientRect()
      const f = foot.getBoundingClientRect()
      return {
        scrollTop: Math.round(panel.scrollTop),
        visible: f.top < p.bottom && f.bottom > p.top,
        pinned: Math.abs(f.bottom - p.bottom) <= 1,
        inside: f.left >= p.left - 1 && f.right <= p.right + 1 && f.top >= p.top - 1,
      }
    }
    const top = read()
    panel.scrollTop = panel.scrollHeight / 2
    await frame()
    const mid = read()
    panel.scrollTop = panel.scrollHeight
    await frame()
    const end = read()
    el.closeDrawer()
    el.remove()
    return { top, mid, end }
  })
  for (const [pos, v] of Object.entries({ top: r.top, mid: r.mid, end: r.end })) {
    expect(v.visible, `${pos}: footer 可见`).toBe(true)
    expect(v.pinned, `${pos}: footer 钉在抽屉底边`).toBe(true)
    expect(v.inside, `${pos}: footer 在抽屉面板内`).toBe(true)
  }
})

// —— I3 回归：抽屉打开期间动态改 width——宽度 token 先于会话同步写入，复用分支 forwardVars
// 以最新解析值刷新宿主；后写会转发旧值，面板宽度停在旧值。 ——
test('portal 抽屉打开期间动态改 width：面板宽度跟随新值', async ({ page }) => {
  await page.setViewportSize({ width: 480, height: 800 })
  await page.waitForFunction(() => !!customElements.get('oas-sidebar'))
  await page.evaluate(() => {
    document.querySelector('#qa-drawer-width')?.remove()
    const el = document.createElement('oas-sidebar') as HTMLElement & { openDrawer(): void }
    el.id = 'qa-drawer-width'
    el.setAttribute('mobile-breakpoint', '600')
    el.setAttribute('items', JSON.stringify([{ label: '首页', value: 'home' }]))
    document.body.appendChild(el)
    el.openDrawer()
  })
  await page.waitForFunction(() => {
    const p = document.querySelector('.oas-portal-sidebar-drawer')?.shadowRoot?.querySelector('.panel')
    return !!p && getComputedStyle(p).visibility === 'visible' && Math.round(p.getBoundingClientRect().left) === 0
  })
  const width = () =>
    page.evaluate(() => {
      const p = document.querySelector('.oas-portal-sidebar-drawer')?.shadowRoot?.querySelector('.panel')
      return p ? Math.round(p.getBoundingClientRect().width) : 0
    })
  await expect.poll(width, '初始宽度 220').toBe(220)
  await page.evaluate(() => document.querySelector('#qa-drawer-width')!.setAttribute('width', '300px'))
  await expect.poll(width, '开态改宽后面板宽度跟随 300（80vw=384 不钳位）').toBe(300)
  await page.evaluate(() => document.querySelector('#qa-drawer-width')?.remove())
})

// —— I4 回归：折叠 flyout portal 态键盘可达——键盘打开入焦首项（Tab 不跳过面板）、
// 面板内 ↑/↓ 导航、Esc 回焦父项。 ——
test('portal 折叠 flyout 键盘：方向键开面板入焦首项、面板内 ↑/↓ 导航、Esc 回焦父项', async ({ page }) => {
  await page.waitForFunction(() => !!customElements.get('oas-sidebar'))
  await page.evaluate(() => {
    document.querySelector('#qa-flyout-kbd')?.remove()
    const el = document.createElement('oas-sidebar')
    el.id = 'qa-flyout-kbd'
    el.setAttribute('collapsed', '')
    el.setAttribute(
      'items',
      JSON.stringify([
        {
          label: '业务管理',
          value: 'biz',
          icon: 'star',
          children: [
            { label: '订单', value: 'ord' },
            { label: '成员', value: 'mem' },
          ],
        },
      ]),
    )
    el.style.cssText = 'position: fixed; top: 80px; left: 20px; height: 400px; z-index: 5000'
    document.body.appendChild(el)
  })
  const deepIn = (sel: string) =>
    page.evaluate((s) => {
      const root = s
        ? (document.querySelector(s)?.shadowRoot as ShadowRoot | undefined)
        : (document.querySelector('oas-sidebar#qa-flyout-kbd')?.shadowRoot as ShadowRoot | undefined)
      const el = root?.activeElement as HTMLElement | null
      return el?.dataset?.value ?? null
    }, sel)
  // 键盘打开（ArrowDown 直开面板 + 入焦首项）
  await page.evaluate(() => {
    const btn = document
      .querySelector('oas-sidebar#qa-flyout-kbd')!
      .shadowRoot!.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]')!
    btn.focus()
  })
  await page.keyboard.press('ArrowDown')
  await page.waitForFunction(() => !!document.querySelector('.oas-portal-sidebar-flyout'))
  await expect.poll(() => deepIn('.oas-portal-sidebar-flyout'), '方向键开面板后焦点入首项（不跳过面板）').toBe('ord')
  await page.keyboard.press('ArrowDown')
  await expect.poll(() => deepIn('.oas-portal-sidebar-flyout'), '面板内 ↓ 移到第二项').toBe('mem')
  await page.keyboard.press('ArrowUp')
  await expect.poll(() => deepIn('.oas-portal-sidebar-flyout'), '面板内 ↑ 移回首项').toBe('ord')
  // Esc 关闭回焦父项
  await page.keyboard.press('Escape')
  await expect.poll(() => deepIn(''), 'Esc 回焦父项（深层焦点回到组件内父项按钮）').toBe('biz')
  await expect
    .poll(() => page.evaluate(() => document.querySelectorAll('.oas-portal-sidebar-flyout').length), 'Esc 后宿主移除')
    .toBe(0)
  // 键盘打开（Enter 原生 click 路径）同样入焦首项
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => !!document.querySelector('.oas-portal-sidebar-flyout'))
  await expect.poll(() => deepIn('.oas-portal-sidebar-flyout'), 'Enter 开面板后焦点入首项').toBe('ord')
  await page.keyboard.press('Escape')
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('.oas-portal-sidebar-flyout').length)).toBe(0)
  await page.evaluate(() => document.querySelector('#qa-flyout-kbd')?.remove())
})

// —— I5 回归：expand-on-hover × flyout portal——指针移入面板后宿主不再 :hover，
// 开态标记 data-flyout-open 维持展开规则，侧栏不收回 64px、面板不悬空。 ——
test('expand-on-hover × flyout portal：指针移入面板驻留后侧栏保持展开宽（不收回 64px）', async ({ page }) => {
  await page.waitForFunction(() => !!customElements.get('oas-sidebar'))
  await page.evaluate(() => {
    document.querySelector('#qa-hover-flyout')?.remove()
    const el = document.createElement('oas-sidebar')
    el.id = 'qa-hover-flyout'
    el.setAttribute('collapsed', '')
    el.setAttribute('expand-on-hover', '')
    el.setAttribute(
      'items',
      JSON.stringify([
        {
          label: '业务管理',
          value: 'biz',
          icon: 'star',
          children: [
            { label: '订单', value: 'ord' },
            { label: '成员', value: 'mem' },
          ],
        },
      ]),
    )
    el.style.cssText = 'position: fixed; top: 80px; left: 20px; height: 400px; z-index: 5000'
    document.body.appendChild(el)
  })
  // 真实鼠标轨迹：hover 父项 → 悬停展开（180ms 过渡）+ flyout 打开（150ms 延迟）
  const target = await page.evaluate(() => {
    const el = document.querySelector('oas-sidebar#qa-hover-flyout')!
    const btn = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]')!
    const r = btn.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })
  await page.mouse.move(target.x, target.y)
  await page.waitForFunction(() => !!document.querySelector('.oas-portal-sidebar-flyout'))
  await page.waitForFunction(
    () => Math.round(document.querySelector('oas-sidebar#qa-hover-flyout')!.getBoundingClientRect().width) === 220,
  )
  // 移入 portal 面板内驻留：宿主离开 ：hover，开态标记须维持展开
  const into = await page.evaluate(() => {
    const host = document.querySelector('.oas-portal-sidebar-flyout')!
    const flyout = host.shadowRoot!.querySelector<HTMLElement>('[part="flyout"]')!
    const r = flyout.getBoundingClientRect()
    return { x: r.left + 20, y: r.top + 20 }
  })
  await page.mouse.move(into.x, into.y, { steps: 5 })
  // 负向计时断言：被测语义是「驻留超过 CLOSE_DELAY(300ms) + 收回过渡(180ms) 后仍展开」，
  // 时间流逝即被测行为，无 DOM 信号可等——时间窗在 evaluate 内表达
  await page.evaluate(() => new Promise<void>((r) => setTimeout(r, 650)))
  const final = await page.evaluate(() => {
    const el = document.querySelector('oas-sidebar#qa-hover-flyout')!
    const host = document.querySelector('.oas-portal-sidebar-flyout')
    const flyout = host?.shadowRoot?.querySelector<HTMLElement>('[part="flyout"]')
    return {
      width: Math.round(el.getBoundingClientRect().width),
      flyoutOpen: !!flyout && !flyout.hidden,
      stateAttr: el.hasAttribute('data-flyout-open'),
    }
  })
  expect(final.stateAttr, 'flyout 开态宿主带 data-flyout-open 标记').toBe(true)
  expect(final.width, '指针移入面板驻留后侧栏保持展开宽 220（不收回 64px 致面板悬空）').toBe(220)
  expect(final.flyoutOpen, '面板驻留期间保持打开').toBe(true)
  // 收尾：Esc 关闭 → 标记清除 → 侧栏收回
  await page.keyboard.press('Escape')
  await expect
    .poll(() =>
      page.evaluate(() => ({
        hosts: document.querySelectorAll('.oas-portal-sidebar-flyout').length,
        attr: document.querySelector('oas-sidebar#qa-hover-flyout')?.hasAttribute('data-flyout-open') ?? null,
      })),
    )
    .toEqual({ hosts: 0, attr: false })
  await page.evaluate(() => document.querySelector('#qa-hover-flyout')?.remove())
})

// —— M1③ 回归：RTL + side=right 的 portal 抽屉几何——镜像属性（data-rtl/side）须落宿主，
// 抽屉贴视觉左缘（RTL 下 side=right 的 inline-end 镜像），开态贴 x=0。 ——
test('RTL + side=right 的 portal 抽屉：关闭态藏视觉左外、开态贴视觉左缘、镜像属性落宿主', async ({ page }) => {
  await page.setViewportSize({ width: 480, height: 800 })
  await page.waitForFunction(() => !!customElements.get('oas-sidebar'))
  await page.evaluate(() => {
    document.querySelector('#qa-drawer-rtl')?.remove()
    const el = document.createElement('oas-sidebar') as HTMLElement & { openDrawer(): void }
    el.id = 'qa-drawer-rtl'
    el.setAttribute('dir', 'rtl')
    el.setAttribute('side', 'right')
    el.setAttribute('mobile-breakpoint', '600')
    el.setAttribute('items', JSON.stringify([{ label: '首页', value: 'home' }]))
    document.body.appendChild(el)
  })
  await page.waitForFunction(() => (document.querySelector('#qa-drawer-rtl') as HTMLElement)?.dataset.mobile === 'true')
  // 关闭态（原位，未挂 portal）：side=right + RTL → 贴视觉左缘且藏到左外（x ∈ [-220, 0]）。
  // 首帧 data-mobile 在 render 后才置位，面板从「无移动规则」过渡到关闭态（180ms），须等落定
  await page.waitForFunction(() => {
    const p = document.querySelector('#qa-drawer-rtl')!.shadowRoot!.querySelector<HTMLElement>('.panel')!
    const r = p.getBoundingClientRect()
    return getComputedStyle(p).visibility === 'hidden' && Math.round(r.right) === 0 && Math.round(r.left) === -220
  })
  const closed = await page.evaluate(() => {
    const p = document.querySelector('#qa-drawer-rtl')!.shadowRoot!.querySelector<HTMLElement>('.panel')!
    const r = p.getBoundingClientRect()
    return { left: Math.round(r.left), right: Math.round(r.right) }
  })
  expect(closed.right, '关闭态面板右缘贴视口 0（贴视觉左缘）').toBeCloseTo(0, 0)
  expect(closed.left, '关闭态面板整体藏到左外（translateX(-100%)）').toBe(-220)
  await page.evaluate(() =>
    (document.querySelector('#qa-drawer-rtl') as HTMLElement & { openDrawer(): void }).openDrawer(),
  )
  await page.waitForFunction(() => {
    const p = document.querySelector('.oas-portal-sidebar-drawer')?.shadowRoot?.querySelector('.panel')
    return !!p && getComputedStyle(p).visibility === 'visible'
  })
  // 滑入过渡（translateX(-220) → 0，180ms）落定后再取几何
  await page.waitForFunction(() => {
    const p = document.querySelector('.oas-portal-sidebar-drawer')?.shadowRoot?.querySelector('.panel')
    return !!p && Math.round(p.getBoundingClientRect().left) === 0
  })
  const opened = await page.evaluate(() => {
    const host = document.querySelector<HTMLElement>('.oas-portal-sidebar-drawer')!
    const panel = host.shadowRoot!.querySelector<HTMLElement>('.panel')!
    const mask = host.shadowRoot!.querySelector<HTMLElement>('.mask')!
    const pr = panel.getBoundingClientRect()
    const mr = mask.getBoundingClientRect()
    return {
      mirrorRtl: host.hasAttribute('data-rtl'),
      mirrorSide: host.getAttribute('side'),
      panelLeft: Math.round(pr.left),
      panelRight: Math.round(pr.right),
      panelWidth: Math.round(pr.width),
      mask: {
        left: Math.round(mr.left),
        top: Math.round(mr.top),
        width: Math.round(mr.width),
        height: Math.round(mr.height),
      },
    }
  })
  expect(opened.mirrorRtl, 'data-rtl 已镜像到 portal 宿主（RTL 面板规则在宿主 shadow 内生效的前提）').toBe(true)
  expect(opened.mirrorSide, 'side 已镜像到 portal 宿主').toBe('right')
  expect(opened.panelLeft, '开态面板贴视觉左缘 x=0（side=right×RTL 镜像在 portal shadow 内正确）').toBeCloseTo(0, 0)
  expect(opened.panelRight, '开态面板右缘 = 宽度（不贴右缘即镜像失效）').toBe(220)
  expect(opened.panelWidth).toBe(220)
  expect(opened.mask, '遮罩盖满视口').toEqual({ left: 0, top: 0, width: 480, height: 800 })
  await page.evaluate(() => document.querySelector('#qa-drawer-rtl')?.remove())
})

// —— 二批 I-新1 回归：抽屉桥接态子元素通道属性失聪——载体迁入宿主 light DOM 后组件
//    childObserver 收不到，设施 hostObserver 须观察属性并回灌 update。 ——
test('portal 抽屉桥接态子元素通道属性变化：badge/disabled 变更照常刷新菜单', async ({ page }) => {
  await page.setViewportSize({ width: 480, height: 800 })
  await page.waitForFunction(() => !!customElements.get('oas-sidebar'))
  await page.evaluate(() => {
    document.querySelector('#qa-drawer-carrier-attr')?.remove()
    const el = document.createElement('oas-sidebar') as HTMLElement & { openDrawer(): void }
    el.id = 'qa-drawer-carrier-attr'
    el.setAttribute('mobile-breakpoint', '600')
    el.innerHTML = `
      <oas-sidebar-item value="a" icon="star">一</oas-sidebar-item>
      <oas-sidebar-item value="b" icon="gear">二</oas-sidebar-item>
    `
    document.body.appendChild(el)
    el.openDrawer()
  })
  await page.waitForFunction(() => !!document.querySelector('.oas-portal-sidebar-drawer'))
  const r = await page.evaluate(async () => {
    const el = document.querySelector('#qa-drawer-carrier-attr')!
    const host = document.querySelector('.oas-portal-sidebar-drawer')!
    const carrier = host.querySelector<HTMLElement>('oas-sidebar-item[value="a"]')
    if (!carrier)
      return { bridged: false as boolean, badgeText: null as string | null, disabledAfter: null as boolean | null }
    const settle = async (pred: () => boolean): Promise<void> => {
      const t0 = performance.now()
      while (performance.now() - t0 < 5000) {
        if (pred()) return
        await new Promise((res) => requestAnimationFrame(res))
      }
    }
    // 宿主侧载体属性变化（组件 childObserver 观察不到）
    carrier.setAttribute('badge', '5')
    await settle(() => !!host.shadowRoot!.querySelector('[data-value="a"] [part="badge"]'))
    const badgeText =
      host.shadowRoot!.querySelector<HTMLElement>('[data-value="a"] [part="badge"]')?.textContent ?? null
    carrier.setAttribute('disabled', '')
    await settle(
      () => host.shadowRoot!.querySelector<HTMLElement>('[data-value="a"]')?.hasAttribute('disabled') === true,
    )
    const disabledAfter =
      host.shadowRoot!.querySelector<HTMLElement>('[data-value="a"]')?.hasAttribute('disabled') ?? null
    ;(el as HTMLElement & { closeDrawer(): void }).closeDrawer()
    return { bridged: true, badgeText, disabledAfter }
  })
  expect(r.bridged, '前置：数据载体已随桥接迁入宿主 light DOM').toBe(true)
  expect(r.badgeText, '宿主侧 badge 属性变化 → 抽屉菜单徽标刷新（桥接态不耳鸣）').toBe('5')
  expect(r.disabledAfter, '宿主侧 disabled 属性变化 → 菜单项禁用刷新').toBe(true)
  await page.evaluate(() => document.querySelector('#qa-drawer-carrier-attr')?.remove())
})

/** 深层焦点所在菜单项 value：优先探 flyout portal 宿主 shadow，其次组件 shadow */
function flyoutFocusValue(page: import('@playwright/test').Page, sidebarId: string) {
  return page.evaluate((id) => {
    const sb = document.querySelector(id)
    const portal = [...document.querySelectorAll<HTMLElement>('.oas-portal-sidebar-flyout')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === sb,
    )
    const deep =
      (portal?.shadowRoot?.activeElement as HTMLElement | null) ??
      ((sb as HTMLElement)?.shadowRoot?.activeElement as HTMLElement | null)
    return deep?.dataset?.value ?? null
  }, sidebarId)
}

/** 折叠态树形 children flyout 固定装置（视口内 fixed 定位防碰撞钳位失真） */
async function mountFlyoutFixture(
  page: import('@playwright/test').Page,
  id: string,
): Promise<{ x: number; y: number }> {
  await page.evaluate((fid) => {
    document.querySelector(`#${fid}`)?.remove()
    const el = document.createElement('oas-sidebar')
    el.id = fid
    el.setAttribute('collapsed', '')
    el.setAttribute(
      'items',
      JSON.stringify([
        {
          label: '业务管理',
          value: 'biz',
          icon: 'star',
          children: [
            { label: '订单', value: 'ord' },
            { label: '成员', value: 'mem' },
          ],
        },
      ]),
    )
    el.style.cssText = 'position: fixed; top: 80px; left: 20px; height: 400px; z-index: 5000'
    document.body.appendChild(el)
  }, id)
  return page.evaluate((fid) => {
    const el = document.querySelector(`oas-sidebar#${fid}`)!
    const btn = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]')!
    const r = btn.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  }, id)
}

// —— 二批 M-新1 回归：pointerleave 启动 300ms 关闭计时 → 300ms 内键盘 ↓ 入焦面板 →
//    计时到点焦点不丢 body、面板不被裸关（机制：focusin 取消计时 + 到点驻留检查）。 ——
test('portal 折叠 flyout：pointerleave 关闭计时 × 键盘焦点驻留——计时到点焦点不丢 body', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.waitForFunction(() => !!customElements.get('oas-sidebar'))
  const btnBox = await mountFlyoutFixture(page, 'qa-flyout-focus')
  // 键盘焦点先到父项，随后 hover 打开
  await page.evaluate(() => {
    const el = document.querySelector('oas-sidebar#qa-flyout-focus')!
    ;(el.shadowRoot!.querySelector('[part="item"][aria-haspopup="true"]') as HTMLElement).focus()
  })
  await page.mouse.move(btnBox.x, btnBox.y)
  await page.waitForFunction(() => !!document.querySelector('.oas-portal-sidebar-flyout'))
  // 键盘 ↓ 入焦面板首项
  await page.keyboard.press('ArrowDown')
  await expect.poll(() => flyoutFocusValue(page, '#qa-flyout-focus'), '键盘 ↓ 入焦面板首项').toBe('ord')
  // 指针移离（block pointerleave → 启动 300ms 关闭计时）
  await page.mouse.move(900, 800)
  // 负向计时断言：被测语义是「驻留超过 CLOSE_DELAY(300ms) 后面板仍在、焦点不丢」，
  // 时间流逝即被测行为，无 DOM 信号可等——时间窗在 evaluate 内表达
  await page.evaluate(() => new Promise<void>((r) => setTimeout(r, 500)))
  const r = await page.evaluate(() => {
    const host = document.querySelector('.oas-portal-sidebar-flyout')
    const flyout = host?.shadowRoot?.querySelector<HTMLElement>('[part="flyout"]')
    const sb = document.querySelector('oas-sidebar#qa-flyout-focus')
    const deep =
      (host?.shadowRoot?.activeElement as HTMLElement | null) ??
      ((sb as HTMLElement)?.shadowRoot?.activeElement as HTMLElement | null)
    return {
      flyoutOpen: !!flyout && !flyout?.hidden,
      focusValue: deep?.dataset?.value ?? null,
      focusIsBody: document.activeElement === document.body,
    }
  })
  expect(r.focusIsBody, '焦点不丢 body').toBe(false)
  expect(r.flyoutOpen, '计时到点焦点驻留面板：面板保持打开（不裸关）').toBe(true)
  expect(r.focusValue, '深层焦点仍在面板首项').toBe('ord')
  // 收尾：Esc 关闭归还父项
  await page.keyboard.press('Escape')
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('.oas-portal-sidebar-flyout').length)).toBe(0)
  await expect.poll(() => flyoutFocusValue(page, '#qa-flyout-focus'), 'Esc 焦点归还父项').toBe('biz')
  await page.evaluate(() => document.querySelector('#qa-flyout-focus')?.remove())
})

// —— 二批 M-新2 回归：键盘激活判定改 click detail=0——非受信 Enter keydown 未产生 click
//    （激活被拦截场景）不得留下粘性标记，后续纯 hover 打开不抢焦点。 ——
test('portal 折叠 flyout：Enter keydown 未产生 click 后 hover 打开不抢焦点（粘性标记无残留）', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.waitForFunction(() => !!customElements.get('oas-sidebar'))
  const btnBox = await mountFlyoutFixture(page, 'qa-flyout-sticky')
  // 派发非受信 Enter keydown（不触发原生 click——模拟宿主 preventDefault 拦截激活）
  await page.evaluate(() => {
    const el = document.querySelector('oas-sidebar#qa-flyout-sticky')!
    const btn = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]')!
    btn.focus()
    btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }))
  })
  // 纯 hover 打开
  await page.mouse.move(btnBox.x, btnBox.y)
  await page.waitForFunction(() => !!document.querySelector('.oas-portal-sidebar-flyout'))
  await expect
    .poll(() => flyoutFocusValue(page, '#qa-flyout-sticky'), 'hover 打开不抢焦点——焦点仍停留父项 biz')
    .toBe('biz')
  // 反证：Esc 关掉 hover 面板后，同装置键盘 Enter 真激活（原生 click detail=0）仍入焦首项
  await page.keyboard.press('Escape')
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('.oas-portal-sidebar-flyout').length)).toBe(0)
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => !!document.querySelector('.oas-portal-sidebar-flyout'))
  await expect.poll(() => flyoutFocusValue(page, '#qa-flyout-sticky'), '键盘 Enter 激活照常入焦面板首项').toBe('ord')
  await page.keyboard.press('Escape')
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('.oas-portal-sidebar-flyout').length)).toBe(0)
  await page.evaluate(() => document.querySelector('#qa-flyout-sticky')?.remove())
})

// —— 二批既有缺陷回归：子元素通道 Alt+↓ 重排——swapChildEntries 触发观察器微任务
//    二次 update 重绘 nav，销毁同步聚焦的按钮、焦点丢 body；重绘须保全焦点。真浏览器
//    await 微任务后断言，portal on/off 双覆盖。 ——
test('子元素通道 Alt+↓ 重排：微任务重绘后焦点仍在被移项（portal on/off 双覆盖）', async ({ page }) => {
  await page.setViewportSize({ width: 480, height: 800 })
  await page.waitForFunction(() => !!customElements.get('oas-sidebar'))
  await page.evaluate(() => {
    for (const id of ['qa-reorder-off', 'qa-reorder-on']) document.querySelector(`#${id}`)?.remove()
    const make = (id: string, portal: string, mobileBp: string) => {
      const el = document.createElement('oas-sidebar')
      el.id = id
      el.setAttribute('portal', portal)
      el.setAttribute('mobile-breakpoint', mobileBp)
      el.innerHTML = `
        <oas-sidebar-item value="a">一</oas-sidebar-item>
        <oas-sidebar-item value="b">二</oas-sidebar-item>
        <oas-sidebar-item value="c">三</oas-sidebar-item>
      `
      el.style.cssText = 'position: fixed; top: 80px; height: 300px; z-index: 5000'
      document.body.appendChild(el)
    }
    make('qa-reorder-off', 'off', '300')
    make('qa-reorder-on', 'on', '600')
  })
  // portal=off 桌面实例：聚焦首项 → Alt+↓ → await 微任务（观察器二次重绘）后焦点仍在被移项
  await page.evaluate(() => {
    const el = document.querySelector('#qa-reorder-off')!
    ;(el.shadowRoot!.querySelector('[data-value="a"]') as HTMLElement).focus()
  })
  await page.keyboard.press('Alt+ArrowDown')
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const el = document.querySelector('#qa-reorder-off')!
          const order = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.nav [data-value]')].map(
            (b) => (b as HTMLElement).dataset.value,
          )
          const deep = el.shadowRoot!.activeElement as HTMLElement | null
          return { order, focus: deep?.dataset?.value ?? null, isBody: document.activeElement === document.body }
        }),
      'portal=off：重排后新序生效且焦点仍在被移项 a（微任务重绘不丢焦）',
    )
    .toEqual({ order: ['b', 'a', 'c'], focus: 'a', isBody: false })
  // portal=on：移动抽屉打开态（nav 随面板迁入宿主 shadow）同样保全
  await page.evaluate(() =>
    (document.querySelector('#qa-reorder-on') as HTMLElement & { openDrawer(): void }).openDrawer(),
  )
  await page.waitForFunction(() => !!document.querySelector('.oas-portal-sidebar-drawer'))
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const host = document.querySelector('.oas-portal-sidebar-drawer')
          const deep = (host?.shadowRoot?.activeElement as HTMLElement | null) ?? null
          return deep?.dataset?.value ?? null
        }),
      '前置：抽屉打开入焦首项',
    )
    .toBe('a')
  await page.keyboard.press('Alt+ArrowDown')
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const host = document.querySelector('.oas-portal-sidebar-drawer')
          const order = [...host!.shadowRoot!.querySelectorAll<HTMLElement>('.nav [data-value]')].map(
            (b) => (b as HTMLElement).dataset.value,
          )
          const deep = host!.shadowRoot!.activeElement as HTMLElement | null
          return { order, focus: deep?.dataset?.value ?? null, isBody: document.activeElement === document.body }
        }),
      'portal=on 抽屉态：重排后焦点仍在被移项 a（不丢 body）',
    )
    .toEqual({ order: ['b', 'a', 'c'], focus: 'a', isBody: false })
  await page.evaluate(() => {
    ;(document.querySelector('#qa-reorder-on') as HTMLElement & { closeDrawer(): void }).closeDrawer()
    document.querySelector('#qa-reorder-off')?.remove()
    document.querySelector('#qa-reorder-on')?.remove()
  })
})

// —— 三轮复审 I-1 回归：hover A 开面板后指针掠过 B（未满 150ms 未开）再移出到空白，
//    B 的 300ms 关闭计时到点不得误清全局会话（data-flyout-open/Esc 失效）或误拆 A 的
//    portal 会话（面板还原 hidden=false 卡死不可关）。真鼠标轨迹复现。 ——
test('折叠 flyout 关闭计时归属分流：掠过未开项再移出后，已开面板不受牵连（宿主保持 + Esc 可关）', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.waitForFunction(() => !!customElements.get('oas-sidebar'))
  await page.evaluate(() => {
    document.querySelector('#qa-flyout-stray')?.remove()
    const el = document.createElement('oas-sidebar')
    el.id = 'qa-flyout-stray'
    el.setAttribute('collapsed', '')
    el.setAttribute(
      'items',
      JSON.stringify([
        { label: '业务管理', value: 'biz', icon: 'star', children: [{ label: '订单', value: 'ord' }] },
        { label: '系统设置', value: 'sys', icon: 'gear', children: [{ label: '成员', value: 'mem' }] },
      ]),
    )
    el.style.cssText = 'position: fixed; top: 80px; left: 20px; height: 400px; z-index: 5000'
    document.body.appendChild(el)
  })
  const btnBox = (value: string) =>
    page.evaluate((v) => {
      const btn = document
        .querySelector('oas-sidebar#qa-flyout-stray')!
        .shadowRoot!.querySelector<HTMLElement>(`[part="item"][data-value="${v}"]`)!
      const r = btn.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    }, value)
  // 真实鼠标轨迹：hover A → flyout A 打开（150ms 延迟）
  const a = await btnBox('biz')
  await page.mouse.move(a.x, a.y)
  await page.waitForFunction(() => !!document.querySelector('.oas-portal-sidebar-flyout'))
  // 掠过 B（<150ms 不开）随即移出到空白：B 排下 300ms 关闭计时
  const b = await btnBox('sys')
  await page.mouse.move(b.x, b.y)
  await page.mouse.move(900, 800)
  // 负向计时断言：被测语义是「B 的关闭计时到点后 A 不受牵连」，时间流逝即被测行为，
  // 无 DOM 信号可等——时间窗在 evaluate 内表达
  await page.evaluate(() => new Promise<void>((r) => setTimeout(r, 500)))
  const mid = await page.evaluate(() => {
    const host = document.querySelector('.oas-portal-sidebar-flyout')
    const flyout = host?.shadowRoot?.querySelector<HTMLElement>('[part="flyout"]')
    const sb = document.querySelector('oas-sidebar#qa-flyout-stray')!
    return {
      hosts: document.querySelectorAll('.oas-portal-sidebar-flyout').length,
      open: !!flyout && !flyout.hidden,
      stateAttr: sb.hasAttribute('data-flyout-open'),
    }
  })
  expect(mid.hosts, 'A 的 portal 宿主不被 B 的计时误拆').toBe(1)
  expect(mid.open, 'A 面板仍正常打开（不被误关、不卡死还原）').toBe(true)
  expect(mid.stateAttr, '全局会话不被误清（data-flyout-open 维持）').toBe(true)
  // 会话存活的可用性证明：Esc 可关闭
  await page.keyboard.press('Escape')
  await expect
    .poll(() => page.evaluate(() => document.querySelectorAll('.oas-portal-sidebar-flyout').length), 'Esc 可关闭')
    .toBe(0)
  await page.evaluate(() => document.querySelector('#qa-flyout-stray')?.remove())
})

// —— 三轮复审 I-2 回归：纯键盘 Enter 开面板后 Tab 过末项——焦点移出面板无 focusout 收口
//    则 portal 态浮层悬空、data-flyout-open 残留。收口路径不得抢回焦点（closeAllFlyouts(false)）。 ——
test('折叠 flyout 键盘 Tab 出面板：浮层关闭、开态标记清除、焦点不被抢回父项（portal on/off）', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.waitForFunction(() => !!customElements.get('oas-sidebar'))
  // —— portal on：Enter 开 → Tab 过末项出面板（面板外补一个落点按钮保证 Tab 落点确定）——
  await page.evaluate(() => {
    document.querySelector('#qa-flyout-tab')?.remove()
    document.querySelector('#qa-flyout-tab-after')?.remove()
    const el = document.createElement('oas-sidebar')
    el.id = 'qa-flyout-tab'
    el.setAttribute('collapsed', '')
    el.setAttribute(
      'items',
      JSON.stringify([
        {
          label: '业务管理',
          value: 'biz',
          icon: 'star',
          children: [
            { label: '订单', value: 'ord' },
            { label: '成员', value: 'mem' },
          ],
        },
      ]),
    )
    el.style.cssText = 'position: fixed; top: 80px; left: 20px; height: 400px; z-index: 5000'
    document.body.appendChild(el)
    el.shadowRoot!.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]')!.focus()
  })
  // 受信 Enter 按键 → 原生激活（click detail=0）→ 键盘语义开面板 + 焦点入首项
  // （合成 keydown 不产生原生 click——组件按 detail=0 判定键盘激活）
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => !!document.querySelector('.oas-portal-sidebar-flyout'))
  await expect.poll(() => flyoutFocusValue(page, '#qa-flyout-tab'), '键盘 Enter 开面板后焦点入首项').toBe('ord')
  // 面板外落点（宿主之后入 body → 宿主之前的自然 Tab 后继）。fixed 定位：聚焦它不触发
  // 页面滚动（页面级滚动的 scroll 事件会走「滚动关闭 flyout」路径，抖动掉后续断言前提）
  await page.evaluate(() => {
    const after = document.createElement('button')
    after.id = 'qa-flyout-tab-after'
    after.textContent = '面板外落点'
    after.style.cssText = 'position: fixed; top: 16px; right: 16px; z-index: 6000'
    document.body.appendChild(after)
  })
  await page.keyboard.press('Tab') // ord → mem（仍在面板内）
  await expect.poll(() => flyoutFocusValue(page, '#qa-flyout-tab'), '面板内 Tab 移到第二项').toBe('mem')
  await page.keyboard.press('Tab') // mem → 面板外（focusout 收口）
  await expect
    .poll(
      () => page.evaluate(() => document.querySelectorAll('.oas-portal-sidebar-flyout').length),
      'Tab 出面板后面板关闭（宿主回收）',
    )
    .toBe(0)
  await expect
    .poll(
      () =>
        page.evaluate(
          () => document.querySelector('oas-sidebar#qa-flyout-tab')?.hasAttribute('data-flyout-open') ?? null,
        ),
      '开态标记清除',
    )
    .toBe(false)
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const sb = document.querySelector('oas-sidebar#qa-flyout-tab')!
          const btn = sb.shadowRoot!.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]')!
          const deep = document.activeElement
          return { onAfter: deep?.id === 'qa-flyout-tab-after', onParent: deep === btn }
        }),
      '焦点不被抢回父项（停留 Tab 落点）',
    )
    .toEqual({ onAfter: true, onParent: false })
  // 还原面板回到组件 shadow 且收起（不残留开态）
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const f = document
            .querySelector('oas-sidebar#qa-flyout-tab')!
            .shadowRoot!.querySelector<HTMLElement>('[part="flyout"]')
          return !!f && f.hidden
        }),
      '面板还原回组件 shadow 且收起',
    )
    .toBe(true)
  // —— portal off 对照：同样 Tab 出面板关闭，焦点自然落到下一导航项（不被抢回父项）——
  await page.evaluate(() => {
    document.querySelector('#qa-flyout-tab-off')?.remove()
    const el = document.createElement('oas-sidebar')
    el.id = 'qa-flyout-tab-off'
    el.setAttribute('collapsed', '')
    el.setAttribute('portal', 'off')
    el.setAttribute(
      'items',
      JSON.stringify([
        {
          label: '业务管理',
          value: 'biz',
          icon: 'star',
          children: [
            { label: '订单', value: 'ord' },
            { label: '成员', value: 'mem' },
          ],
        },
        { label: '系统设置', value: 'sys', icon: 'gear', children: [{ label: '权限', value: 'perm' }] },
      ]),
    )
    el.style.cssText = 'position: fixed; top: 80px; left: 20px; height: 400px; z-index: 5000'
    document.body.appendChild(el)
    el.shadowRoot!.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]')!.focus()
  })
  // 受信 Enter 按键 → 原生激活开面板（同 portal on 分支口径）
  await page.keyboard.press('Enter')
  await page.waitForFunction(
    () => {
      const f = document
        .querySelector('oas-sidebar#qa-flyout-tab-off')!
        .shadowRoot!.querySelector<HTMLElement>('[part="flyout"]')
      return !!f && !f.hidden
    },
    undefined,
    { timeout: 5000 },
  )
  await expect.poll(() => flyoutFocusValue(page, '#qa-flyout-tab-off'), '原位开面板焦点入首项').toBe('ord')
  await page.keyboard.press('Tab')
  await expect.poll(() => flyoutFocusValue(page, '#qa-flyout-tab-off'), '面板内 Tab 移到第二项').toBe('mem')
  await page.keyboard.press('Tab')
  const off = await page.evaluate(() => {
    const sb = document.querySelector('oas-sidebar#qa-flyout-tab-off')!
    const flyout = sb.shadowRoot!.querySelector<HTMLElement>('[part="flyout"]')!
    const deep = sb.shadowRoot!.activeElement as HTMLElement | null
    return {
      flyoutHidden: flyout.hidden,
      stateAttr: sb.hasAttribute('data-flyout-open'),
      focusValue: deep?.dataset?.value ?? null,
    }
  })
  expect(off.flyoutHidden, '原位：Tab 出面板后面板关闭').toBe(true)
  expect(off.stateAttr, '原位：开态标记清除').toBe(false)
  expect(off.focusValue, '原位：焦点落在下一导航项 sys（不被抢回父项 biz）').toBe('sys')
  await page.evaluate(() => {
    document.querySelector('#qa-flyout-tab')?.remove()
    document.querySelector('#qa-flyout-tab-after')?.remove()
    document.querySelector('#qa-flyout-tab-off')?.remove()
  })
})

// —— 四轮复审 I-2 回归：portal 态焦点在组件 shadow 内移动时 focusout 的 relatedTarget 跨
//    shadow retarget 为组件自身（三引擎实测），「回父项不误关」的原位判定被击穿——须走
//    微任务 deepActiveElement 实测分流：回对应父项保持打开；移其它导航项关闭不抢焦。 ——
test('折叠 flyout portal retarget 收口：焦点回父项保持打开、移其它导航项关闭不抢焦（真浏览器）', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.waitForFunction(() => !!customElements.get('oas-sidebar'))
  await page.evaluate(() => {
    document.querySelector('#qa-flyout-retarget')?.remove()
    const el = document.createElement('oas-sidebar')
    el.id = 'qa-flyout-retarget'
    el.setAttribute('collapsed', '')
    el.setAttribute(
      'items',
      JSON.stringify([
        {
          label: '业务管理',
          value: 'biz',
          icon: 'star',
          children: [
            { label: '订单', value: 'ord' },
            { label: '成员', value: 'mem' },
          ],
        },
        { label: '系统设置', value: 'sys', icon: 'gear', children: [{ label: '权限', value: 'perm' }] },
      ]),
    )
    el.style.cssText = 'position: fixed; top: 80px; left: 20px; height: 400px; z-index: 5000'
    document.body.appendChild(el)
    el.shadowRoot!.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]')!.focus()
  })
  // 受信 Enter 按键 → 原生激活开面板（click detail=0 键盘语义）→ 焦点入首项
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => !!document.querySelector('.oas-portal-sidebar-flyout'))
  await expect.poll(() => flyoutFocusValue(page, '#qa-flyout-retarget'), '键盘 Enter 开面板后焦点入首项').toBe('ord')
  // —— 相位 A：焦点移回对应父项 biz（真实跨 shadow 移动，relatedTarget retarget 为组件自身）
  //    → 微任务实测深层焦点回父项 → 面板保持打开 ——
  await page.evaluate(() => {
    ;(
      document
        .querySelector('oas-sidebar#qa-flyout-retarget')!
        .shadowRoot!.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]') as HTMLElement
    ).focus()
  })
  await expect
    .poll(
      () =>
        page.evaluate(() => ({
          hosts: document.querySelectorAll('.oas-portal-sidebar-flyout').length,
          open: document.querySelector('oas-sidebar#qa-flyout-retarget')?.hasAttribute('data-flyout-open') ?? null,
        })),
      '焦点回对应父项：面板保持打开（宿主在场、开态标记维持）',
    )
    .toEqual({ hosts: 1, open: true })
  await expect.poll(() => flyoutFocusValue(page, '#qa-flyout-retarget'), '焦点停在父项 biz').toBe('biz')
  // —— 相位 B：ArrowDown 真实键再入面板首项，随后焦点移到另一导航项 sys → 关闭、宿主回收、
  //    不抢回父项（落点保持在 sys）——
  await page.keyboard.press('ArrowDown')
  await expect.poll(() => flyoutFocusValue(page, '#qa-flyout-retarget'), 'ArrowDown 再入面板首项').toBe('ord')
  await page.evaluate(() => {
    ;(
      document
        .querySelector('oas-sidebar#qa-flyout-retarget')!
        .shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="sys"]') as HTMLElement
    ).focus()
  })
  await expect
    .poll(
      () => page.evaluate(() => document.querySelectorAll('.oas-portal-sidebar-flyout').length),
      '焦点移到其它导航项 sys：面板关闭、宿主回收',
    )
    .toBe(0)
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const sb = document.querySelector('oas-sidebar#qa-flyout-retarget')!
          const flyout = sb.shadowRoot!.querySelector<HTMLElement>('[part="flyout"][data-parent="biz"]')!
          return { stateAttr: sb.hasAttribute('data-flyout-open'), restoredHidden: flyout.hidden }
        }),
      '开态标记清除、面板还原回组件 shadow 且收起',
    )
    .toEqual({ stateAttr: false, restoredHidden: true })
  await expect.poll(() => flyoutFocusValue(page, '#qa-flyout-retarget'), '焦点不被抢回父项（停留 sys）').toBe('sys')
  await page.evaluate(() => document.querySelector('#qa-flyout-retarget')?.remove())
})

// —— 四轮复审 I-3 回归：portal flyout 指针移入面板后再移出空白（不回到任何块/面板/其它项）
//    须触发 hover 关闭——此前面板无 pointerleave 处理器，移出空白后面板永不关闭。 ——
test('折叠 flyout portal：指针移入面板再移出空白 → 关闭计时到点关闭、开态标记清除、侧栏收回 64px', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.waitForFunction(() => !!customElements.get('oas-sidebar'))
  await page.evaluate(() => {
    document.querySelector('#qa-flyout-blank-leave')?.remove()
    const el = document.createElement('oas-sidebar')
    el.id = 'qa-flyout-blank-leave'
    el.setAttribute('collapsed', '')
    el.setAttribute('expand-on-hover', '')
    el.setAttribute(
      'items',
      JSON.stringify([
        {
          label: '业务管理',
          value: 'biz',
          icon: 'star',
          children: [
            { label: '订单', value: 'ord' },
            { label: '成员', value: 'mem' },
          ],
        },
      ]),
    )
    el.style.cssText = 'position: fixed; top: 80px; left: 20px; height: 400px; z-index: 5000'
    document.body.appendChild(el)
  })
  // 真实鼠标轨迹：hover 父项 → 悬停展开（180ms）+ flyout 打开（150ms）
  const target = await page.evaluate(() => {
    const el = document.querySelector('oas-sidebar#qa-flyout-blank-leave')!
    const btn = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]')!
    const r = btn.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })
  await page.mouse.move(target.x, target.y)
  await page.waitForFunction(() => !!document.querySelector('.oas-portal-sidebar-flyout'))
  await page.waitForFunction(
    () =>
      Math.round(document.querySelector('oas-sidebar#qa-flyout-blank-leave')!.getBoundingClientRect().width) === 220,
  )
  // 移入面板驻留：pointerenter 清一切计时——驻留超 CLOSE_DELAY 面板仍开、侧栏保持展开
  const into = await page.evaluate(() => {
    const host = document.querySelector('.oas-portal-sidebar-flyout')!
    const flyout = host.shadowRoot!.querySelector<HTMLElement>('[part="flyout"]')!
    const r = flyout.getBoundingClientRect()
    return { x: r.left + 20, y: r.top + 20 }
  })
  await page.mouse.move(into.x, into.y, { steps: 5 })
  // 负向计时断言：被测语义是「面板内驻留超过 CLOSE_DELAY(300ms) 后仍打开」，时间流逝即
  // 被测行为，无 DOM 信号可等——时间窗在 evaluate 内表达
  await page.evaluate(() => new Promise<void>((r) => setTimeout(r, 400)))
  const dwell = await page.evaluate(() => ({
    hosts: document.querySelectorAll('.oas-portal-sidebar-flyout').length,
    open: document.querySelector('oas-sidebar#qa-flyout-blank-leave')?.hasAttribute('data-flyout-open') ?? null,
    width: Math.round(document.querySelector('oas-sidebar#qa-flyout-blank-leave')!.getBoundingClientRect().width),
  }))
  expect(dwell.hosts, '面板内驻留不被关闭（pointerenter 清计时）').toBe(1)
  expect(dwell.open, '驻留期间开态标记维持').toBe(true)
  expect(dwell.width, '驻留期间侧栏保持展开宽 220').toBe(220)
  // 移出面板到空白（不回到任何块/面板/其它项）：flyout pointerleave 启动 300ms 关闭计时，
  // 到点关闭有 DOM 终态信号——轮询等待关闭完成（宿主回收 + 开态清除 + 收回折叠 + 面板还原收起）
  await page.mouse.move(900, 800)
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const sb = document.querySelector<HTMLElement>('oas-sidebar#qa-flyout-blank-leave')
          const flyout = sb?.shadowRoot?.querySelector<HTMLElement>('[part="flyout"][data-parent="biz"]') ?? null
          return {
            hosts: document.querySelectorAll('.oas-portal-sidebar-flyout').length,
            open: sb?.hasAttribute('data-flyout-open') ?? false,
            width: Math.round(sb?.getBoundingClientRect().width ?? 0),
            restoredHidden: flyout?.hidden ?? null,
          }
        }),
      '移出空白超 CLOSE_DELAY(300ms) + 收回过渡(180ms) 后到点关闭',
    )
    .toEqual({ hosts: 0, open: false, width: 64, restoredHidden: true })
  // M-2：回归复发时旧写法 sb.shadowRoot!.querySelector(...)! 直接抛 TypeError 掩盖断言
  // 差异——防空引用 + 有意义的断言（宿主回收/开态清除/收回折叠宽）前置
  const after = await page.evaluate(() => {
    const sb = document.querySelector<HTMLElement>('oas-sidebar#qa-flyout-blank-leave')
    const flyout = sb?.shadowRoot?.querySelector<HTMLElement>('[part="flyout"][data-parent="biz"]') ?? null
    return {
      hosts: document.querySelectorAll('.oas-portal-sidebar-flyout').length,
      open: sb?.hasAttribute('data-flyout-open') ?? false,
      width: Math.round(sb?.getBoundingClientRect().width ?? 0),
      restoredHidden: flyout?.hidden ?? null,
    }
  })
  expect(after.hosts, '移出空白到点关闭（宿主回收）').toBe(0)
  expect(after.open, '开态标记清除').toBe(false)
  expect(after.width, '侧栏收回折叠宽 64px').toBe(64)
  expect(after.restoredHidden, '面板还原回组件 shadow 且收起').toBe(true)
  await page.evaluate(() => document.querySelector('#qa-flyout-blank-leave')?.remove())
})

// —— 四轮复审 I-1 回归：真实 Shift+Tab 回父项在 Chromium/WebKit 误关 flyout——键盘顺序
//    导航在 focusout 与 focusin 之间插入微任务检查点，收口微任务恰在空窗读到暂态 body
//    （新落点尚未 focusin）→ 误判离开。编程 .focus() 无空窗，必须真实键盘轨迹复现。 ——

/** 折叠 flyout 真实键盘 Shift+Tab 固定装置：hover 打开 + ↓ 入焦面板首项 */
async function mountShiftTabFixture(
  page: import('@playwright/test').Page,
  id: string,
  items: unknown,
  hideToggle: boolean,
) {
  await page.evaluate(
    ({ fid, list, ht }) => {
      document.querySelector(`#${fid}`)?.remove()
      const el = document.createElement('oas-sidebar')
      el.id = fid
      el.setAttribute('collapsed', '')
      if (ht) el.setAttribute('hide-toggle', '')
      el.setAttribute('items', list)
      el.style.cssText = 'position: fixed; top: 80px; left: 20px; height: 400px; z-index: 5000'
      document.body.appendChild(el)
      const btn = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]')!
      btn.focus()
    },
    { fid: id, list: JSON.stringify(items), ht: hideToggle },
  )
  // 真实键盘 Enter 激活（原生 click detail=0）→ 键盘打开语义，焦点入面板首项
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => !!document.querySelector('.oas-portal-sidebar-flyout'))
  await expect.poll(() => flyoutFocusValue(page, `#${id}`), '前置：键盘焦点驻留面板首项').toBe('ord')
}

test('折叠 flyout portal：真实 Shift+Tab 回父项（biz 为面板外最后可聚焦项）保持打开', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.waitForFunction(() => !!customElements.get('oas-sidebar'))
  // 仅一个父项（含 children）+ hide-toggle：面板外唯一可聚焦项是父项 biz——
  // 真实 Shift+Tab 从面板首项回跳的自然落点即父项（focusout relatedTarget 跨 shadow
  // retarget 为组件自身，键盘导航在 focusout 与 focusin 之间有空窗）
  await mountShiftTabFixture(
    page,
    'qa-flyout-shiftab-parent',
    [
      {
        label: '业务管理',
        value: 'biz',
        icon: 'star',
        children: [
          { label: '订单', value: 'ord' },
          { label: '成员', value: 'mem' },
        ],
      },
    ],
    true,
  )
  await page.keyboard.press('Shift+Tab')
  await expect
    .poll(
      () => page.evaluate(() => document.querySelectorAll('.oas-portal-sidebar-flyout').length),
      '回父项：flyout 宿主保持（不误关）',
    )
    .toBe(1)
  await expect.poll(() => flyoutFocusValue(page, '#qa-flyout-shiftab-parent'), '焦点停在父项 biz').toBe('biz')
  const r = await page.evaluate(() => {
    const sb = document.querySelector<HTMLElement>('oas-sidebar#qa-flyout-shiftab-parent')
    const flyout = document
      .querySelector<HTMLElement>('.oas-portal-sidebar-flyout')
      ?.shadowRoot?.querySelector<HTMLElement>('[part="flyout"]')
    return { open: sb?.hasAttribute('data-flyout-open') ?? false, flyoutHidden: flyout?.hidden ?? null }
  })
  expect(r.open, '开态标记维持').toBe(true)
  expect(r.flyoutHidden, '面板保持打开').toBe(false)
  // Esc 收尾归还父项
  await page.keyboard.press('Escape')
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('.oas-portal-sidebar-flyout').length)).toBe(0)
  await page.evaluate(() => document.querySelector('#qa-flyout-shiftab-parent')?.remove())
})

test('折叠 flyout portal：真实 Shift+Tab 落 toggle/其它导航项 → 正常关闭且不抢焦', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.waitForFunction(() => !!customElements.get('oas-sidebar'))
  // 场景一：无 hide-toggle，折叠切换钮是面板外最后可聚焦项——Shift+Tab 落 toggle，正常关闭
  await mountShiftTabFixture(
    page,
    'qa-flyout-shiftab-toggle',
    [
      {
        label: '业务管理',
        value: 'biz',
        icon: 'star',
        children: [
          { label: '订单', value: 'ord' },
          { label: '成员', value: 'mem' },
        ],
      },
    ],
    false,
  )
  await page.keyboard.press('Shift+Tab')
  await expect
    .poll(
      () => page.evaluate(() => document.querySelectorAll('.oas-portal-sidebar-flyout').length),
      '落 toggle：到点收口、宿主回收',
    )
    .toBe(0)
  const toggleLanding = await page.evaluate(() => {
    const sb = document.querySelector<HTMLElement>('oas-sidebar#qa-flyout-shiftab-toggle')
    const deep = sb?.shadowRoot?.activeElement as HTMLElement | null
    return {
      open: sb?.hasAttribute('data-flyout-open') ?? false,
      focusPart: deep?.getAttribute('part') ?? null,
      focusValue: deep?.dataset?.value ?? null,
    }
  })
  expect(toggleLanding.open, '开态标记清除').toBe(false)
  expect(toggleLanding.focusPart, '焦点停在折叠切换钮').toBe('toggle')
  expect(toggleLanding.focusValue, '焦点不被抢回父项（toggle 无 data-value）').toBeNull()
  await page.evaluate(() => document.querySelector('#qa-flyout-shiftab-toggle')?.remove())

  // 场景二：hide-toggle + 后续普通项 sys——Shift+Tab 落其它导航项，正常关闭且不抢焦
  await mountShiftTabFixture(
    page,
    'qa-flyout-shiftab-sys',
    [
      {
        label: '业务管理',
        value: 'biz',
        icon: 'star',
        children: [
          { label: '订单', value: 'ord' },
          { label: '成员', value: 'mem' },
        ],
      },
      { label: '系统设置', value: 'sys', icon: 'gear' },
    ],
    true,
  )
  await page.keyboard.press('Shift+Tab')
  await expect
    .poll(
      () => page.evaluate(() => document.querySelectorAll('.oas-portal-sidebar-flyout').length),
      '落其它导航项：宿主回收',
    )
    .toBe(0)
  await expect
    .poll(() => flyoutFocusValue(page, '#qa-flyout-shiftab-sys'), '焦点停留在落点 sys（不抢回父项）')
    .toBe('sys')
  await expect
    .poll(() =>
      page.evaluate(
        () => document.querySelector('oas-sidebar#qa-flyout-shiftab-sys')?.hasAttribute('data-flyout-open') ?? null,
      ),
    )
    .toBe(false)
  await page.evaluate(() => document.querySelector('#qa-flyout-shiftab-sys')?.remove())
})

// —— 末轮复审回归：focusout 文档级落点同步关闭 / 空窗封顶后 rAF 终检 ——

test('折叠 flyout portal：focusout relatedTarget 为 body/documentElement（明确落点）→ 同步关闭不进空窗重试', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.waitForFunction(() => !!customElements.get('oas-sidebar'))
  await mountShiftTabFixture(
    page,
    'qa-flyout-docland',
    [
      {
        label: '业务管理',
        value: 'biz',
        icon: 'star',
        children: [
          { label: '订单', value: 'ord' },
          { label: '成员', value: 'mem' },
        ],
      },
    ],
    true,
  )
  // 两轮（body / documentElement）都在同一次 evaluate 内 dispatch 后立即读状态：
  // 文档级落点是明确落点，当拍收口——不得进空窗重试链（WebKit 下重试链拖延数十毫秒才关）
  const r = await page.evaluate(() => {
    const sb = document.querySelector<HTMLElement>('oas-sidebar#qa-flyout-docland')!
    const parent = () => sb.shadowRoot!.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]')!
    const panelItem = () =>
      document
        .querySelector<HTMLElement>('.oas-portal-sidebar-flyout')
        ?.shadowRoot?.querySelector<HTMLElement>('[part="flyout"] [part="item"]')
    const open = () => {
      const hostCount = () => document.querySelectorAll('.oas-portal-sidebar-flyout').length
      // fixture 已用真实 Enter 开着面板：先以同款 click 收掉（toggle 互斥），再键盘语义重开
      if (hostCount() > 0) parent().dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, detail: 0 }))
      parent().dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, detail: 0 }))
      return hostCount() > 0
    }
    const out: Record<string, { opened: boolean; immediateHosts: number; immediateOpen: boolean }> = {}
    for (const landing of ['body', 'documentElement'] as const) {
      const opened = open()
      const item = panelItem()
      if (!opened || !item) {
        out[landing] = { opened, immediateHosts: -1, immediateOpen: true }
        continue
      }
      item.dispatchEvent(
        new FocusEvent('focusout', {
          relatedTarget: landing === 'body' ? document.body : document.documentElement,
          bubbles: true,
          composed: true,
        }),
      )
      out[landing] = {
        opened,
        immediateHosts: document.querySelectorAll('.oas-portal-sidebar-flyout').length,
        immediateOpen: sb.hasAttribute('data-flyout-open'),
      }
    }
    return out
  })
  for (const landing of ['body', 'documentElement'] as const) {
    expect(r[landing]?.opened, `[${landing}] 前置：面板已开`).toBe(true)
    expect(r[landing]?.immediateHosts, `[${landing}] 同拍回收宿主（不进空窗重试链）`).toBe(0)
    expect(r[landing]?.immediateOpen, `[${landing}] 同拍清除开态标记`).toBe(false)
  }
  // 面板还原回组件 shadow 且收起（无残留）
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const f = document
            .querySelector('oas-sidebar#qa-flyout-docland')!
            .shadowRoot!.querySelector<HTMLElement>('[part="flyout"]')
          return !!f && f.hidden
        }),
      '面板还原且收起',
    )
    .toBe(true)
  await page.evaluate(() => document.querySelector('#qa-flyout-docland')?.remove())
})

test('折叠 flyout portal：空窗重试封顶后 rAF 终检——跨帧恢复焦点保持打开，永不落地则收口无残留', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.waitForFunction(() => !!customElements.get('oas-sidebar'))
  await mountShiftTabFixture(
    page,
    'qa-flyout-raf-final',
    [
      {
        label: '业务管理',
        value: 'biz',
        icon: 'star',
        children: [
          { label: '订单', value: 'ord' },
          { label: '成员', value: 'mem' },
        ],
      },
    ],
    true,
  )
  // 空窗构造：Esc 关面板（焦点归还父项）→ 父项 blur（焦点归 body，不涉及面板事件）→
  // 指针语义重开面板（detail=1 不动焦点）→ 深层焦点保持 body。真实浏览器里移除已聚焦
  // 面板项会派发 fixup focusout（relatedTarget=null 同步关闭），不能用移除法构造空窗。
  await page.keyboard.press('Escape')
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('.oas-portal-sidebar-flyout').length)).toBe(0)
  const prepareEmptyWindow = (): Promise<boolean> =>
    page.evaluate(() => {
      const sb = document.querySelector<HTMLElement>('oas-sidebar#qa-flyout-raf-final')!
      const parent = sb.shadowRoot!.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]')!
      parent.blur() // 焦点 → body（父项的 focusout 不经过面板，面板不收口）
      parent.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, detail: 1 }))
      return !!document.querySelector('.oas-portal-sidebar-flyout')
    })
  // 场景一：面板开、深层焦点 body（空窗）→ 合成 retarget 形 focusout 触发收口链 →
  // 封顶重试期间下一帧把焦点恢复到父项（框架双 rAF 跨帧恢复轨迹）→ 终检读到落点保持打开
  expect(await prepareEmptyWindow(), '场景一前置：面板已开').toBe(true)
  await page.evaluate(() => {
    const sb = document.querySelector<HTMLElement>('oas-sidebar#qa-flyout-raf-final')!
    const parent = sb.shadowRoot!.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]')!
    const flyout = document
      .querySelector<HTMLElement>('.oas-portal-sidebar-flyout')!
      .shadowRoot!.querySelector<HTMLElement>('[part="flyout"]')!
    requestAnimationFrame(() => parent.focus())
    flyout
      .querySelector<HTMLElement>('[part="item"]')!
      .dispatchEvent(new FocusEvent('focusout', { relatedTarget: sb, bubbles: true, composed: true }))
  })
  await expect
    .poll(
      () => page.evaluate(() => document.querySelectorAll('.oas-portal-sidebar-flyout').length),
      '跨帧恢复焦点落地父项：宿主保持（不被提前误关）',
    )
    .toBe(1)
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            document
              .querySelector('oas-sidebar#qa-flyout-raf-final')!
              .shadowRoot!.activeElement?.getAttribute('data-value') ?? null,
        ),
      '焦点停在父项 biz',
    )
    .toBe('biz')
  await page.keyboard.press('Escape')
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('.oas-portal-sidebar-flyout').length)).toBe(0)
  // 场景二：同款空窗构造，焦点永不落地 → rAF 终检后按已离开收口，无残留
  expect(await prepareEmptyWindow(), '场景二前置：面板已开').toBe(true)
  await page.evaluate(() => {
    const sb = document.querySelector<HTMLElement>('oas-sidebar#qa-flyout-raf-final')!
    const flyout = document
      .querySelector<HTMLElement>('.oas-portal-sidebar-flyout')!
      .shadowRoot!.querySelector<HTMLElement>('[part="flyout"]')!
    flyout
      .querySelector<HTMLElement>('[part="item"]')!
      .dispatchEvent(new FocusEvent('focusout', { relatedTarget: sb, bubbles: true, composed: true }))
  })
  await expect
    .poll(
      () => page.evaluate(() => document.querySelectorAll('.oas-portal-sidebar-flyout').length),
      '焦点永不落地：rAF 终检后宿主回收（不残留常驻计时器）',
    )
    .toBe(0)
  const rest = await page.evaluate(() => ({
    open: document.querySelector('oas-sidebar#qa-flyout-raf-final')!.hasAttribute('data-flyout-open'),
    focusTag: document.activeElement?.tagName ?? null,
  }))
  expect(rest.open, '开态标记清除').toBe(false)
  expect(rest.focusTag, '焦点不被抢回父项（保持悬空 body）').toBe('BODY')
  await page.evaluate(() => document.querySelector('#qa-flyout-raf-final')?.remove())
})

// —— 本轮复审 I-1 回归：空窗收口链在途时断连重连 / 同拍关→开同一父项——旧链只比对
//    data-parent 字符串，同值重开的次世代面板会被当「焦点在外」误关。链重试窗口仅数毫秒
//    （5×0ms + 双 rAF），跨 evaluate 往返必先被 rAF 终检收口——全同步单 evaluate 构造
//    「链在途 + 会话更替 + 重开」，稳定态断言用 expect.poll 隔多个帧观察。 ——
test('折叠 flyout portal：空窗链在途断连重连后重开同一父项 → 新面板不被旧链误关', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.waitForFunction(() => !!customElements.get('oas-sidebar'))
  await mountShiftTabFixture(
    page,
    'qa-flyout-reconnect',
    [
      {
        label: '业务管理',
        value: 'biz',
        icon: 'star',
        children: [
          { label: '订单', value: 'ord' },
          { label: '成员', value: 'mem' },
        ],
      },
    ],
    true,
  )
  // 真实 Enter 已开面板 + 焦点入首项（fixture 辅助）→ Esc 关（焦点归父项 biz）
  await page.keyboard.press('Escape')
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('.oas-portal-sidebar-flyout').length)).toBe(0)
  // 全同步单 evaluate：blur（焦点归 body 空窗）→ 指针语义重开（detail=1 不动焦点）→
  // 合成 retarget 形 focusout（收口链进空窗重试）→ 同拍断连重连（nav 重建、旧面板节点作废）
  // → 键盘语义重开同一父项（detail=0 入焦首项）
  const prep = await page.evaluate(() => {
    const sb = document.querySelector<HTMLElement>('oas-sidebar#qa-flyout-reconnect')!
    const parent = sb.shadowRoot!.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]')!
    parent.blur()
    parent.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, detail: 1 }))
    const panelItem = document
      .querySelector<HTMLElement>('.oas-portal-sidebar-flyout')
      ?.shadowRoot?.querySelector<HTMLElement>('[part="flyout"] [part="item"]')
    if (!panelItem) return { panelOpen: false }
    panelItem.dispatchEvent(new FocusEvent('focusout', { relatedTarget: sb, bubbles: true, composed: true }))
    sb.remove()
    document.body.appendChild(sb)
    const reopened = sb.shadowRoot!.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]')!
    reopened.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    return {
      panelOpen: true,
      reopenedAttr: sb.hasAttribute('data-flyout-open'),
      hostsAfterReopen: document.querySelectorAll('.oas-portal-sidebar-flyout').length,
    }
  })
  expect(prep.panelOpen, '前置：空窗面板已开').toBe(true)
  expect(prep.reopenedAttr, '前置：断连重连后同一父项已重开').toBe(true)
  // 旧链首拍（微任务/宏任务重试/rAF 终检）不得把重开面板当「焦点在外」关掉——跨多帧观察稳定态
  await expect
    .poll(
      () =>
        page.evaluate(() => ({
          hosts: document.querySelectorAll('.oas-portal-sidebar-flyout').length,
          open: document.querySelector('oas-sidebar#qa-flyout-reconnect')?.hasAttribute('data-flyout-open') ?? false,
        })),
      '断连重连重开：宿主保持（旧链按会话作废，不误关新面板）',
    )
    .toEqual({ hosts: 1, open: true })
  await expect.poll(() => flyoutFocusValue(page, '#qa-flyout-reconnect'), '焦点驻留新面板首项').toBe('ord')
  // 会话存活的可用性证明：Esc 可关闭（面板未卡死）
  await page.keyboard.press('Escape')
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('.oas-portal-sidebar-flyout').length)).toBe(0)
  await page.evaluate(() => document.querySelector('#qa-flyout-reconnect')?.remove())
})

test('折叠 flyout portal：空窗链在途同拍关→开同一父项（复用同节点）→ 重开面板不被旧链误关', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.waitForFunction(() => !!customElements.get('oas-sidebar'))
  await mountShiftTabFixture(
    page,
    'qa-flyout-reopen',
    [
      {
        label: '业务管理',
        value: 'biz',
        icon: 'star',
        children: [
          { label: '订单', value: 'ord' },
          { label: '成员', value: 'mem' },
        ],
      },
    ],
    true,
  )
  // 真实 Enter 已开面板 + 焦点入首项（fixture 辅助）→ Esc 关（焦点归父项 biz）
  await page.keyboard.press('Escape')
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('.oas-portal-sidebar-flyout').length)).toBe(0)
  // 全同步单 evaluate：空窗构造 → 合成 focusout（链在途）→ 同拍 toggle 关→开同一父项
  // （面板节点复用、data-parent 不变——只有会话序号能区分新旧链归属）
  const prep = await page.evaluate(() => {
    const sb = document.querySelector<HTMLElement>('oas-sidebar#qa-flyout-reopen')!
    const parent = sb.shadowRoot!.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]')!
    parent.blur()
    parent.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, detail: 1 }))
    const panelItem = document
      .querySelector<HTMLElement>('.oas-portal-sidebar-flyout')
      ?.shadowRoot?.querySelector<HTMLElement>('[part="flyout"] [part="item"]')
    if (!panelItem) return { panelOpen: false }
    panelItem.dispatchEvent(new FocusEvent('focusout', { relatedTarget: sb, bubbles: true, composed: true }))
    // 同拍关→开：两次键盘语义 toggle（关闭归焦父项 → 重开入焦首项）
    parent.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    const closedAttr = sb.hasAttribute('data-flyout-open')
    parent.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    return {
      panelOpen: true,
      closedAttr,
      reopenedAttr: sb.hasAttribute('data-flyout-open'),
      hostsAfterReopen: document.querySelectorAll('.oas-portal-sidebar-flyout').length,
    }
  })
  expect(prep.panelOpen, '前置：空窗面板已开').toBe(true)
  expect(prep.closedAttr, '前置：同拍已关').toBe(false)
  expect(prep.reopenedAttr, '前置：同拍已重开').toBe(true)
  await expect
    .poll(
      () =>
        page.evaluate(() => ({
          hosts: document.querySelectorAll('.oas-portal-sidebar-flyout').length,
          open: document.querySelector('oas-sidebar#qa-flyout-reopen')?.hasAttribute('data-flyout-open') ?? false,
        })),
      '同拍关→开同一父项：宿主保持（旧链按会话作废，不误关同值重开面板）',
    )
    .toEqual({ hosts: 1, open: true })
  await expect.poll(() => flyoutFocusValue(page, '#qa-flyout-reopen'), '焦点驻留重开面板首项').toBe('ord')
  await page.keyboard.press('Escape')
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('.oas-portal-sidebar-flyout').length)).toBe(0)
  await page.evaluate(() => document.querySelector('#qa-flyout-reopen')?.remove())
})

test('折叠 flyout portal：终检双 rAF 窗口内焦点回到面板内 → 保持打开且焦点不丢 body', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.waitForFunction(() => !!customElements.get('oas-sidebar'))
  await mountShiftTabFixture(
    page,
    'qa-flyout-refocus-panel',
    [
      {
        label: '业务管理',
        value: 'biz',
        icon: 'star',
        children: [
          { label: '订单', value: 'ord' },
          { label: '成员', value: 'mem' },
        ],
      },
    ],
    true,
  )
  // 真实 Enter 已开面板 + 焦点入首项（fixture 辅助）→ Esc 关（焦点归父项 biz）
  await page.keyboard.press('Escape')
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('.oas-portal-sidebar-flyout').length)).toBe(0)
  // 空窗构造 → 合成 focusout（收口链进重试）→ 下一帧焦点回到面板内（面板剩余项）→
  // rAF 终检读到深层焦点驻留面板 → 保持打开
  await page.evaluate(() => {
    const sb = document.querySelector<HTMLElement>('oas-sidebar#qa-flyout-refocus-panel')!
    const parent = sb.shadowRoot!.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]')!
    parent.blur()
    parent.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, detail: 1 }))
    const host = document.querySelector<HTMLElement>('.oas-portal-sidebar-flyout')!
    const flyout = host.shadowRoot!.querySelector<HTMLElement>('[part="flyout"]')!
    const panelItem = flyout.querySelector<HTMLElement>('[part="item"]')!
    // 先注册焦点恢复（同一帧先于组件终检的 rAF 入队），再触发收口链
    requestAnimationFrame(() => panelItem.focus())
    panelItem.dispatchEvent(new FocusEvent('focusout', { relatedTarget: sb, bubbles: true, composed: true }))
  })
  await expect
    .poll(
      () =>
        page.evaluate(() => ({
          hosts: document.querySelectorAll('.oas-portal-sidebar-flyout').length,
          open:
            document.querySelector('oas-sidebar#qa-flyout-refocus-panel')?.hasAttribute('data-flyout-open') ?? false,
        })),
      '终检窗口内焦点回到面板内：面板保持打开（不被终检误关）',
    )
    .toEqual({ hosts: 1, open: true })
  await expect.poll(() => flyoutFocusValue(page, '#qa-flyout-refocus-panel'), '焦点驻留面板内首项').toBe('ord')
  const focusState = await page.evaluate(() => ({
    activeIsBody: document.activeElement === document.body,
    flyoutHidden: document
      .querySelector<HTMLElement>('.oas-portal-sidebar-flyout')
      ?.shadowRoot?.querySelector<HTMLElement>('[part="flyout"]')?.hidden,
  }))
  expect(focusState.activeIsBody, '焦点不丢 body（面板内焦点 retarget 宿主）').toBe(false)
  expect(focusState.flyoutHidden, '面板保持展开').toBe(false)
  // 收尾：Esc 可关闭（面板未卡死）
  await page.keyboard.press('Escape')
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('.oas-portal-sidebar-flyout').length)).toBe(0)
  await page.evaluate(() => document.querySelector('#qa-flyout-refocus-panel')?.remove())
})

test('portal 折叠 flyout 悬停打开：宿主全视口且透明——左缘无色条（组件 :host 几何/底色不得命中门户宿主）', async ({
  page,
}) => {
  await page.evaluate(() => {
    const el = document.createElement('oas-sidebar')
    el.id = 'qa-portal-host-guard-flyout'
    el.setAttribute('collapsed', '')
    el.setAttribute(
      'items',
      JSON.stringify([{ label: '业务管理', value: 'biz', icon: 'star', children: [{ label: '订单', value: 'ord' }] }]),
    )
    // fixed 钉在视口左上部：长页 demo 流末尾追加会落到视口外/被 demo 内容盖住（hover 被拦截）。
    // demo 页自身 3 个移动态侧栏（mobile-breakpoint=2000，任意视口皆 data-mobile）的 trigger portal
    // 触发按钮固定于 (16,16) 与 (1224,16)，40×40 且 pointer-events:auto——fixture 钉 top:0 时首项
    // 中心 (32,28) 恰被左钮盖住。下移避开（top:56 即按钮底缘之下）；藏宿主不可靠：守卫
    // PORTAL_HOST_GUARD 的 :host display:block !important 压过任何 inline display（含 !important）
    el.style.cssText = 'position: fixed; top: 80px; left: 0; z-index: 999;'
    document.body.appendChild(el)
  })
  // 真点悬停父项（pointerenter → 150ms 开延迟）——用户视角还原「悬停折叠项 → 左缘色条」现场
  await page.hover('oas-sidebar#qa-portal-host-guard-flyout [part="item"][data-value="biz"]')
  await page.waitForFunction(
    () => {
      const host = document.querySelector('.oas-portal-sidebar-flyout')
      const p = host?.shadowRoot?.querySelector('.flyout') as HTMLElement | null
      return !!p && !p.hidden
    },
    undefined,
    { timeout: 5000 },
  )
  const r = await page.evaluate(() => {
    const host = document.querySelector<HTMLElement>('.oas-portal-sidebar-flyout')!
    const b = host.getBoundingClientRect()
    const cs = getComputedStyle(host)
    return {
      width: Math.round(b.width),
      height: Math.round(b.height),
      left: Math.round(b.left),
      top: Math.round(b.top),
      bg: cs.backgroundColor,
      display: cs.display,
      transitionProperty: cs.transitionProperty,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
    }
  })
  // 门户宿主 = fixed 全视口 pointer-events:none 脚手架：须满视口且底色透明
  expect(r.bg, '宿主底色透明（组件 :host 背景规则不命中宿主）').toBe('rgba(0, 0, 0, 0)')
  expect(r.width, '宿主宽 == 视口宽（不被压成折叠宽 64px 色条）').toBe(r.viewportWidth)
  expect(r.height, '宿主高 == 视口高').toBe(r.viewportHeight)
  expect(r.left, '宿主贴视口左缘').toBe(0)
  expect(r.top, '宿主贴视口顶缘').toBe(0)
  // 加固项：display 口径三处统一（trigger 用例同款断言）；transitionProperty 无 width 与守卫
  // transition: none 直接对应——宿主任何后续宽度变化都不得拖着组件 :host 的 180ms 过渡
  expect(r.display, '宿主 display 为 block（组件 :host display:flex 不命中宿主）').toBe('block')
  expect(r.transitionProperty, '宿主不得带组件 :host 的 width 过渡（守卫 transition: none 切断）').not.toContain(
    'width',
  )
  await page.keyboard.press('Escape')
  await page.evaluate(() => document.querySelector('#qa-portal-host-guard-flyout')?.remove())
})

test('portal 移动抽屉打开：宿主全视口且透明——左缘无色条（drawer 会话同守卫）', async ({ page }) => {
  await page.setViewportSize({ width: 480, height: 800 })
  await page.evaluate(() => {
    const el = document.createElement('oas-sidebar')
    el.id = 'qa-portal-host-guard-drawer'
    el.setAttribute('mobile-breakpoint', '600')
    el.setAttribute('items', JSON.stringify([{ label: '首页', value: 'home', icon: 'star' }]))
    document.body.appendChild(el)
    ;(el as HTMLElement & { openDrawer(): void }).openDrawer()
  })
  await page.waitForFunction(
    () => {
      const host = document.querySelector('.oas-portal-sidebar-drawer')
      const p = host?.shadowRoot?.querySelector('.panel')
      return !!p && getComputedStyle(p).visibility === 'visible'
    },
    undefined,
    { timeout: 5000 },
  )
  const r = await page.evaluate(() => {
    const host = document.querySelector<HTMLElement>('.oas-portal-sidebar-drawer')!
    const b = host.getBoundingClientRect()
    const cs = getComputedStyle(host)
    return {
      width: Math.round(b.width),
      height: Math.round(b.height),
      left: Math.round(b.left),
      top: Math.round(b.top),
      bg: cs.backgroundColor,
      display: cs.display,
      transitionProperty: cs.transitionProperty,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
    }
  })
  expect(r.bg, '宿主底色透明').toBe('rgba(0, 0, 0, 0)')
  expect(r.width, '宿主宽 == 视口宽（不被压成侧栏宽 220px 色条）').toBe(r.viewportWidth)
  expect(r.height, '宿主高 == 视口高').toBe(r.viewportHeight)
  expect(r.left, '宿主贴视口左缘').toBe(0)
  expect(r.top, '宿主贴视口顶缘').toBe(0)
  // 区分度锁定项：transitionProperty 无 width 在无守卫时必红（data-mobile 镜像只重置几何/
  // 底色、不重置 transition——RED 实证：退回裸 STYLE 时此项红）；
  // display 由 PORTAL_HOST_CSS 的 inline display:block 兜底、守卫双保险，与 trigger 用例同口径
  expect(r.display, '宿主 display 为 block（组件 :host display:flex 不命中宿主）').toBe('block')
  expect(r.transitionProperty, '宿主不得带组件 :host 的 width 过渡（守卫 transition: none 切断）').not.toContain(
    'width',
  )
  await page.evaluate(() => {
    const el = document.querySelector<HTMLElement>('oas-sidebar#qa-portal-host-guard-drawer')
    ;(el as unknown as { closeDrawer(): void })?.closeDrawer()
    el?.remove()
  })
})

test('portal 移动触发钮宿主：全视口且透明——左缘无色条（syncTriggerPortal 会话同守卫）', async ({ page }) => {
  await page.setViewportSize({ width: 480, height: 800 })
  await page.evaluate(() => {
    const el = document.createElement('oas-sidebar')
    el.id = 'qa-portal-host-guard-trigger'
    el.setAttribute('mobile-breakpoint', '600')
    el.setAttribute('portal', 'on')
    el.setAttribute('items', JSON.stringify([{ label: '首页', value: 'home', icon: 'star' }]))
    document.body.appendChild(el)
  })
  // data-mobile + portal=on → syncTriggerPortal 把触发钮搬入 body 级宿主
  // （demo 页自身移动态侧栏同样会产生一个，逐一断言）。
  // wait 锚定 fixture 自身宿主：demo 页在 480 视口下自带 3 个移动态侧栏，其 trigger 宿主
  // 从加载起就恒在——「数量 > 0」恒真，不等于 fixture 宿主已建；必须等
  // __overlayPortalOwner === fixture 的宿主出现（防后续断言在 demo 宿主上假绿）
  await page.waitForFunction(
    () => {
      const owner = document.querySelector('#qa-portal-host-guard-trigger')
      if (!owner) return false
      return Array.from(document.querySelectorAll('.oas-portal-sidebar-trigger')).some(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === owner,
      )
    },
    undefined,
    { timeout: 5000 },
  )
  const r = await page.evaluate(() => {
    const fixture = document.querySelector('#qa-portal-host-guard-trigger')
    const hosts = Array.from(document.querySelectorAll<HTMLElement>('.oas-portal-sidebar-trigger'))
    const vw = window.innerWidth
    const vh = window.innerHeight
    const bad: Array<{ bg: string; width: number; height: number }> = []
    const leaky: string[] = []
    for (const h of hosts) {
      const b = h.getBoundingClientRect()
      const cs = getComputedStyle(h)
      if (cs.backgroundColor !== 'rgba(0, 0, 0, 0)' || Math.round(b.width) !== vw || Math.round(b.height) !== vh) {
        bad.push({ bg: cs.backgroundColor, width: Math.round(b.width), height: Math.round(b.height) })
      }
      // 守卫锁定项：STYLE 头部 :host 的 width 过渡不得漏到宿主（data-mobile 只重置几何/底色，
      // 不重置 transition——宿主任何后续宽度变化都会拖着 180ms 过渡，守卫须一并切断）
      if (cs.transitionProperty.split(',').some((p) => p.trim() === 'width')) leaky.push(cs.transitionProperty)
    }
    return {
      hostCount: hosts.length,
      hasFixtureHost: hosts.some(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === fixture,
      ),
      bad,
      leaky,
      viewportWidth: vw,
      viewportHeight: vh,
    }
  })
  // 存在性前置（强断言在下方两个数组逐项比对；存在性断言属审计弱断言模式，用 OrEqual 变体）
  expect(r.hostCount, '触发钮门户宿主存在（移动态 demo 侧栏 + fixture）').toBeGreaterThanOrEqual(1)
  expect(r.hasFixtureHost, '宿主集合须含 fixture 自身宿主（防 demo 宿主上假绿）').toBe(true)
  expect(
    r.bad,
    `所有触发钮宿主须满视口且底色透明（组件 :host 几何/底色不命中宿主），异常宿主：${JSON.stringify(r.bad)}`,
  ).toEqual([])
  expect(
    r.leaky,
    `触发钮宿主不得带组件 :host 的 width 过渡（守卫 transition: none），漏出：${JSON.stringify(r.leaky)}`,
  ).toEqual([])
  await page.evaluate(() => document.querySelector('#qa-portal-host-guard-trigger')?.remove())
})
