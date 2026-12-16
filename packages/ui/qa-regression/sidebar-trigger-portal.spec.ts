// portal 移动触发钮的真浏览器回归：触发钮与抽屉面板同为 fixed 定位，捕获祖先
// （transform: translateZ(0) + overflow:hidden 定高滚动容器）会一并改写其包含块——
// 抽屉经既有 portal 逃逸后，入口按钮仍被捕获（随容器滚动/偏移、被裁剪），用户失去
// 打开入口。修复后触发钮移入 body 级轻量宿主：关闭抽屉时钉在视口、真实点击可开抽屉；
// 抽屉打开时遮罩/面板整层（宿主层级协调抬升）盖住触发钮不可误点；Esc/遮罩关闭后焦点
// 归还触发钮可重开；side=right 与 RTL 镜像定位一致；暗色主题一致；全程 console 零告警。
// 机制层（会话/回收/无重复触发钮）由 oas-sidebar.test.ts 的 portal 移动触发钮 describe 覆盖。
import { expect, test, type Page } from '@playwright/test'

/** 等待抽屉面板真实可见且滑入落定（visibility 先行翻转，transform 过渡 180ms 未完时读几何会拿到滑出位） */
async function waitDrawerVisible(page: Page, edge: 'left' | 'right' = 'left'): Promise<void> {
  await page.waitForFunction(
    ([e]) => {
      const host = document.querySelector('.oas-portal-sidebar-drawer')
      const p = host?.shadowRoot?.querySelector('.panel')
      if (!p || getComputedStyle(p).visibility !== 'visible') return false
      const r = p.getBoundingClientRect()
      return e === 'left' ? Math.round(r.left) === 0 : Math.round(r.right) === window.innerWidth
    },
    [edge] as ['left' | 'right'],
    { timeout: 5000 },
  )
}

/** 触发钮 portal 宿主（按设施写入的 owner 反向引用精确归属，不用类名 querySelector 歧义取） */
function triggerHostOf(page: Page, sid: string) {
  return page.evaluate((id) => {
    const sb = document.querySelector(id)
    return (
      [...document.querySelectorAll<HTMLElement>('.oas-portal-sidebar-trigger')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === sb,
      ) ?? null
    )
  }, sid)
}

/** 命中元素链（elementFromPoint + 跨 shadow 上溯）是否包含目标节点 */
function hitChainHas(page: Page, x: number, y: number, sid: string, kind: 'trigger-host' | 'drawer-host') {
  return page.evaluate(
    ([px, py, id, k]) => {
      const sel = k === 'trigger-host' ? '.oas-portal-sidebar-trigger' : '.oas-portal-sidebar-drawer'
      const target = [...document.querySelectorAll<HTMLElement>(sel)].find(
        (h) =>
          (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === document.querySelector(id!),
      )
      if (!target) return false
      const hit = document.elementFromPoint(px!, py!)
      let cur: Node | null = hit
      while (cur) {
        if (cur === target) return true
        cur = cur.parentNode ?? (cur instanceof ShadowRoot ? cur.host : null)
      }
      return false
    },
    [x, y, sid, kind] as [number, number, string, 'trigger-host' | 'drawer-host'],
  )
}

/** 等待移动面板关闭过渡落定（断点置位后有 180ms transform/visibility 过渡窗口，窗口内面板尚在收起途中） */
async function waitPanelClosed(page: Page, sid: string): Promise<void> {
  await page.waitForFunction(
    (id) => {
      const p = document.querySelector(id)?.shadowRoot?.querySelector('.panel')
      return !!p && getComputedStyle(p).visibility === 'hidden'
    },
    sid,
    { timeout: 5000 },
  )
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 480, height: 800 })
  await page.goto('/components/sidebar.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => !!customElements.get('oas-sidebar'), undefined, { timeout: 15000 })
})

test('捕获祖先内移动 sidebar：浮动触发钮钉住视口（滚动不变）、真实点击开抽屉、遮罩/面板盖钮、关闭回焦可重开', async ({
  page,
}) => {
  await page.evaluate(() => {
    // 移除页面自带 demo（含 mobile-breakpoint=2000 的常驻移动实例）：其触发钮宿主同钉
    // 视口左上，与 fixture 命中点重叠会干扰真实点击与命中断言
    document.querySelectorAll('oas-sidebar').forEach((s) => s.remove())
    // 捕获祖先：transform 改写 fixed 包含块 + overflow:hidden 定高裁剪 + 程序滚动（嵌套滚动容器）
    const box = document.createElement('div')
    box.id = 'qa-trig-capture'
    box.style.cssText = 'transform: translateZ(0); overflow: hidden; height: 300px; width: 360px; margin-top: 1400px;'
    const tall = document.createElement('div')
    tall.style.cssText = 'height: 1200px;'
    const sb = document.createElement('oas-sidebar')
    sb.id = 'qa-trig-sb'
    sb.setAttribute(
      'items',
      JSON.stringify([
        { label: '首页', value: 'home', icon: 'star' },
        { label: '设置', value: 'set', icon: 'gear' },
      ]),
    )
    box.append(tall, sb)
    document.body.appendChild(box)
    box.scrollTop = 260
  })
  // 触发钮宿主在场（触发钮随会话移入 body 级宿主）
  await expect.poll(() => triggerHostOf(page, '#qa-trig-sb') !== null, '触发钮 portal 宿主在场').toBe(true)
  // 等关闭过渡落定再交互（窗口内面板尚在收起途中，命中会被途经的面板截走）
  await waitPanelClosed(page, '#qa-trig-sb')
  const trigBox = () =>
    page.evaluate(() => {
      const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-sidebar-trigger')][0]
      const r = host?.shadowRoot?.querySelector('[part="trigger"]')?.getBoundingClientRect()
      return r ? { left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width) } : null
    })
  // 钉住视口左上（16px 边距 token），不随捕获祖先偏移/滚动
  await expect.poll(trigBox, '触发钮钉在视口左上（16,16）').toEqual({ left: 16, top: 16, width: 40 })
  // 滚动容器继续滚动：捕获祖先原位偏移后触发钮仍钉在视口（修复前 fixed 被捕获随内容滚动）
  await page.evaluate(() => {
    const box = document.querySelector('#qa-trig-capture') as HTMLElement
    box.scrollTop = 700
  })
  await expect.poll(trigBox, '容器滚动后触发钮仍钉在视口左上').toEqual({ left: 16, top: 16, width: 40 })
  // 命中可达：视口 (36,36) 的命中链包含触发钮宿主（未被 overflow:hidden 裁剪、未被页面内容覆盖）
  expect(await hitChainHas(page, 36, 36, '#qa-trig-sb', 'trigger-host'), '触发钮在命中链上（可达可点）').toBe(true)
  // 真实点击打开抽屉（命中测试 + 事件全链路）
  await page.mouse.click(36, 36)
  await waitDrawerVisible(page)
  const opened = await page.evaluate(() => {
    const host = document.querySelector<HTMLElement>('.oas-portal-sidebar-drawer')!
    const panel = host.shadowRoot!.querySelector<HTMLElement>('.panel')!
    const mask = host.shadowRoot!.querySelector<HTMLElement>('.mask')!
    const pr = panel.getBoundingClientRect()
    const mr = mask.getBoundingClientRect()
    const z = (el: Element) => Number.parseInt(getComputedStyle(el).zIndex, 10)
    const trigHost = [...document.querySelectorAll<HTMLElement>('.oas-portal-sidebar-trigger')][0]!
    return {
      panel: {
        left: Math.round(pr.left),
        top: Math.round(pr.top),
        width: Math.round(pr.width),
        height: Math.round(pr.height),
      },
      mask: {
        left: Math.round(mr.left),
        top: Math.round(mr.top),
        width: Math.round(mr.width),
        height: Math.round(mr.height),
      },
      zDrawerHost: z(host),
      zTriggerHost: z(trigHost),
      zMask: z(mask),
    }
  })
  expect(opened.panel, '抽屉面板滑入贴视口左缘（220 宽全高）').toEqual({ left: 0, top: 0, width: 220, height: 800 })
  expect(opened.mask, '遮罩铺满视口').toEqual({ left: 0, top: 0, width: 480, height: 800 })
  // 层序：抽屉宿主（遮罩/面板整层）经层级协调抬升到触发钮宿主之上，遮罩 z 高于触发钮所在宿主
  expect(opened.zDrawerHost, '抽屉宿主 z 高于触发钮宿主（遮罩盖钮前提）').toBeGreaterThan(opened.zTriggerHost)
  expect(opened.zMask, '遮罩 z 数值低于抽屉宿主名义档（宿主间相对序成立）').toBeLessThan(opened.zDrawerHost)
  // 打开态触发钮被盖住不可误点：命中链不再包含触发钮宿主（落在面板/遮罩上）
  expect(
    await hitChainHas(page, 36, 36, '#qa-trig-sb', 'trigger-host'),
    '打开态触发钮不在命中链上（被遮罩/面板盖住）',
  ).toBe(false)
  expect(await hitChainHas(page, 36, 36, '#qa-trig-sb', 'drawer-host'), '命中落在抽屉层（面板区域）').toBe(true)
  // Esc 关闭：宿主回收、焦点归还宿主内触发钮（深层活动元素）
  await page.keyboard.press('Escape')
  await expect.poll(() => triggerHostOf(page, '#qa-trig-sb') === null).toBe(false) // 触发钮宿主常驻
  await expect
    .poll(() =>
      page.evaluate(() => {
        const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-sidebar-trigger')][0]
        const deep = host?.shadowRoot?.activeElement as HTMLElement | null
        return {
          drawerGone: !document.querySelector('.oas-portal-sidebar-drawer'),
          deepPart: deep?.getAttribute('part') ?? null,
        }
      }),
    )
    .toEqual({ drawerGone: true, deepPart: 'trigger' })
  // 再点可重开；遮罩点击（视口中点，避开面板宽 220）收起
  await page.mouse.click(36, 36)
  await waitDrawerVisible(page)
  await page.mouse.click(360, 400)
  await expect
    .poll(() => page.evaluate(() => !document.querySelector('.oas-portal-sidebar-drawer')), '遮罩点击收起抽屉')
    .toBe(true)
  // 无孤儿宿主
  await page.evaluate(() => document.querySelector('#qa-trig-sb')?.remove())
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document.querySelectorAll('.oas-portal-sidebar-trigger').length +
          document.querySelectorAll('.oas-portal-sidebar-drawer').length,
      ),
    )
    .toBe(0)
})

test('side=right 与 RTL 镜像：触发钮钉视口行内末端（RTL 换视觉左缘），捕获祖先下一致可点', async ({ page }) => {
  await page.evaluate(() => {
    document.querySelectorAll('oas-sidebar').forEach((s) => s.remove())
    const make = (id: string, attrs: Record<string, string>) => {
      const box = document.createElement('div')
      box.id = `${id}-box`
      box.style.cssText = 'transform: translateZ(0); overflow: hidden; height: 300px; width: 360px; margin-top: 1400px;'
      const tall = document.createElement('div')
      tall.style.cssText = 'height: 1200px;'
      const sb = document.createElement('oas-sidebar')
      sb.id = id
      for (const [k, v] of Object.entries(attrs)) sb.setAttribute(k, v)
      sb.setAttribute('items', JSON.stringify([{ label: '首页', value: 'home', icon: 'star' }]))
      box.append(tall, sb)
      document.body.appendChild(box)
      box.scrollTop = 400
    }
    make('qa-trig-right', { side: 'right' })
    make('qa-trig-rtl', { side: 'right', dir: 'rtl' })
  })
  await expect.poll(() => triggerHostOf(page, '#qa-trig-right') !== null).toBe(true)
  await expect.poll(() => triggerHostOf(page, '#qa-trig-rtl') !== null).toBe(true)
  await waitPanelClosed(page, '#qa-trig-right')
  await waitPanelClosed(page, '#qa-trig-rtl')
  const rectOf = (id: string) =>
    page.evaluate((sid) => {
      const sb = document.querySelector(sid)
      const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-sidebar-trigger')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === sb,
      )!
      const r = host.shadowRoot!.querySelector('[part="trigger"]')!.getBoundingClientRect()
      return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top) }
    }, id)
  // side=right（LTR）：行内末端 = 视口右缘 - 16 边距；钉住视口不随捕获祖先偏移
  expect(await rectOf('#qa-trig-right'), 'side=right 触发钮钉视口右上（右缘 -16）').toEqual({
    left: 424,
    right: 464,
    top: 16,
  })
  // side=right + RTL：行内末端逻辑属性镜像到视觉左缘（16px 边距）
  expect(await rectOf('#qa-trig-rtl'), 'side=right × RTL 触发钮镜像钉视口左上').toEqual({
    left: 16,
    right: 56,
    top: 16,
  })
  // 真实点击右侧实例开抽屉：面板贴视口右缘
  await page.mouse.click(444, 36)
  await waitDrawerVisible(page, 'right')
  const panel = await page.evaluate(() => {
    const host = document.querySelector<HTMLElement>('.oas-portal-sidebar-drawer')!
    return Math.round(host.shadowRoot!.querySelector('.panel')!.getBoundingClientRect().right)
  })
  expect(panel, 'side=right 抽屉面板贴视口右缘').toBe(480)
  await page.keyboard.press('Escape')
  await expect.poll(() => page.evaluate(() => !document.querySelector('.oas-portal-sidebar-drawer'))).toBe(true)
  await page.evaluate(() => {
    document.querySelector('#qa-trig-right')?.remove()
    document.querySelector('#qa-trig-rtl')?.remove()
  })
})

test('暗色主题一致：触发钮 token 随主题切换（变量转发）、几何不变、真实点击开合正常', async ({ page }) => {
  await page.evaluate(() => {
    document.querySelectorAll('oas-sidebar').forEach((s) => s.remove())
    const box = document.createElement('div')
    box.id = 'qa-trig-dark-box'
    box.style.cssText = 'transform: translateZ(0); overflow: hidden; height: 300px; width: 360px; margin-top: 1400px;'
    const tall = document.createElement('div')
    tall.style.cssText = 'height: 1200px;'
    const sb = document.createElement('oas-sidebar')
    sb.id = 'qa-trig-dark'
    sb.setAttribute('items', JSON.stringify([{ label: '首页', value: 'home', icon: 'star' }]))
    box.append(tall, sb)
    document.body.appendChild(box)
    box.scrollTop = 300
  })
  await expect.poll(() => triggerHostOf(page, '#qa-trig-dark') !== null).toBe(true)
  await waitPanelClosed(page, '#qa-trig-dark')
  const probe = () =>
    page.evaluate(() => {
      const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-sidebar-trigger')][0]
      const btn = host!.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!
      const cs = getComputedStyle(btn)
      const r = btn.getBoundingClientRect()
      return { bg: cs.backgroundColor, left: Math.round(r.left), top: Math.round(r.top) }
    })
  const light = await probe()
  await page.evaluate(() => document.documentElement.classList.add('dark'))
  // 主题变化经共享监听异步重跑会话 forwardVars（MutationObserver 拍）——poll 等转发落地
  await expect.poll(async () => (await probe()).bg, '暗色下触发钮底色随主题切换（宿主变量转发生效）').not.toBe(light.bg)
  const dark = await probe()
  expect([dark.left, dark.top], '暗色下几何不变').toEqual([light.left, light.top])
  // 暗色下真实开合
  await page.mouse.click(light.left + 20, light.top + 20)
  await waitDrawerVisible(page)
  await page.keyboard.press('Escape')
  await expect.poll(() => page.evaluate(() => !document.querySelector('.oas-portal-sidebar-drawer'))).toBe(true)
  await page.evaluate(() => document.documentElement.classList.remove('dark'))
  await page.evaluate(() => document.querySelector('#qa-trig-dark')?.remove())
})

test('交互全程 console 零告警（触发钮开合 / Esc / 遮罩 / portal 切换 / 断连回收）', async ({ page }) => {
  const errs: string[] = []
  const warns: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error') errs.push(m.text())
    if (m.type() === 'warning') warns.push(m.text())
  })
  page.on('pageerror', (e) => errs.push(`pageerror: ${e.message}`))
  await page.evaluate(() => {
    document.querySelectorAll('oas-sidebar').forEach((s) => s.remove())
    const box = document.createElement('div')
    box.id = 'qa-trig-console-box'
    box.style.cssText = 'transform: translateZ(0); overflow: hidden; height: 300px; width: 360px; margin-top: 1400px;'
    const tall = document.createElement('div')
    tall.style.cssText = 'height: 1200px;'
    const sb = document.createElement('oas-sidebar')
    sb.id = 'qa-trig-console'
    sb.setAttribute('items', JSON.stringify([{ label: '首页', value: 'home', icon: 'star' }]))
    box.append(tall, sb)
    document.body.appendChild(box)
  })
  await expect.poll(() => triggerHostOf(page, '#qa-trig-console') !== null).toBe(true)
  // 开（宿主内 DOM click）→ Esc 关 → 开 → 遮罩关
  await page.evaluate(() => {
    const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-sidebar-trigger')][0]
    ;(host!.shadowRoot!.querySelector('[part="trigger"]') as HTMLElement).click()
  })
  await waitDrawerVisible(page)
  await page.keyboard.press('Escape')
  await expect.poll(() => page.evaluate(() => !document.querySelector('.oas-portal-sidebar-drawer'))).toBe(true)
  await page.evaluate(() => {
    const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-sidebar-trigger')][0]
    ;(host!.shadowRoot!.querySelector('[part="trigger"]') as HTMLElement).click()
  })
  await waitDrawerVisible(page)
  await page.mouse.click(360, 400)
  await expect.poll(() => page.evaluate(() => !document.querySelector('.oas-portal-sidebar-drawer'))).toBe(true)
  // 断点穿越回桌面：触发钮还原回组件 shadow，触发钮宿主回收
  await page.evaluate(() => document.querySelector('#qa-trig-console')!.setAttribute('mobile-breakpoint', '200'))
  await expect
    .poll(() =>
      page.evaluate(() => {
        const sb = document.querySelector('#qa-trig-console') as HTMLElement
        return {
          hosts: document.querySelectorAll('.oas-portal-sidebar-trigger').length,
          triggerInShadow: !!sb.shadowRoot?.querySelector('[part="trigger"]'),
          triggerCount: sb.shadowRoot?.querySelectorAll('[part="trigger"]').length ?? -1,
        }
      }),
    )
    .toEqual({ hosts: 0, triggerInShadow: true, triggerCount: 1 })
  // 开态断连：双宿主回收无孤儿
  await page.evaluate(() => {
    document.querySelector('#qa-trig-console')!.setAttribute('mobile-breakpoint', '768')
    ;(document.querySelector('#qa-trig-console') as HTMLElement & { openDrawer(): void }).openDrawer()
  })
  await expect.poll(() => page.evaluate(() => !!document.querySelector('.oas-portal-sidebar-drawer'))).toBe(true)
  await page.evaluate(() => document.querySelector('#qa-trig-console')?.remove())
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document.querySelectorAll('.oas-portal-sidebar-trigger').length +
          document.querySelectorAll('.oas-portal-sidebar-drawer').length,
      ),
    )
    .toBe(0)
  expect(errs, `console error:\n${[...new Set(errs)].slice(0, 5).join('\n')}`).toEqual([])
  expect(warns, `console warning:\n${[...new Set(warns)].slice(0, 5).join('\n')}`).toEqual([])
})
