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
  const pollStart = Date.now()
  let sawRunning = false
  let stableCount = 0
  await expect
    .poll(
      async () => {
        const s = await page.evaluate((e) => {
          const host = document.querySelector('.oas-portal-sidebar-drawer')
          const p = host?.shadowRoot?.querySelector<HTMLElement>('.panel')
          if (!p) return null
          const cs = getComputedStyle(p)
          const r = p.getBoundingClientRect()
          const toMs = (v: string): number => {
            const n = Number.parseFloat(v)
            if (!Number.isFinite(n) || n <= 0) return 0
            return v.trim().endsWith('ms') ? n : n * 1000
          }
          const durations = cs.transitionDuration.split(',').map(toMs)
          const delays = cs.transitionDelay.split(',').map(toMs)
          const durationMs = Math.max(0, ...durations.map((d, i) => d + (delays[i] ?? delays[0] ?? 0)))
          // WebKit 亚像素负零归一：Math.round(-0.00001) 产出 -0（Object.is(-0, 0) 为 false），-0 + 0 === 0 归一为 +0
          const round0 = (n: number): number => Math.round(n) + 0
          return {
            visible: cs.visibility === 'visible',
            running: p.getAnimations().some((a) => a.playState === 'running' || a.pending),
            durationMs,
            atEdge: e === 'left' ? round0(r.left) === 0 : round0(r.right) === window.innerWidth,
            sized: r.width > 0 && r.height > 0,
          }
        }, edge)
        if (!s) {
          stableCount = 0
          return false
        }
        if (s.running) sawRunning = true
        if (!s.visible || !s.sized || !s.atEdge || s.running) {
          stableCount = 0
          return false
        }
        stableCount++
        if (sawRunning || s.durationMs <= 0) return true
        // 合成器过渡起步前主线程可能先暴露目标态：兜底放行须同时满足「已耗时 ≥ 计算过渡时长」
        // 与「连续 ≥2 次采样稳定」——既防起步前目标态旁路，又覆盖首次采样错过 running 或
        // 开态热切 portal off→on（无过渡）两条路径，杜绝死等。
        return Date.now() - pollStart >= s.durationMs && stableCount >= 2
      },
      { timeout: 5000, intervals: [16, 50, 100, 100] },
    )
    .toBe(true)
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
      // WebKit 亚像素负零归一：-0 + 0 === 0
      const round0 = (n: number): number => Math.round(n) + 0
      const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-sidebar-trigger')][0]
      const r = host?.shadowRoot?.querySelector('[part="trigger"]')?.getBoundingClientRect()
      return r ? { left: round0(r.left), top: round0(r.top), width: round0(r.width) } : null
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
    // WebKit 亚像素负零归一：-0 + 0 === 0
    const round0 = (n: number): number => Math.round(n) + 0
    const host = document.querySelector<HTMLElement>('.oas-portal-sidebar-drawer')!
    const panel = host.shadowRoot!.querySelector<HTMLElement>('.panel')!
    const mask = host.shadowRoot!.querySelector<HTMLElement>('.mask')!
    const pr = panel.getBoundingClientRect()
    const mr = mask.getBoundingClientRect()
    const z = (el: Element) => Number.parseInt(getComputedStyle(el).zIndex, 10)
    const trigHost = [...document.querySelectorAll<HTMLElement>('.oas-portal-sidebar-trigger')][0]!
    return {
      panel: {
        left: round0(pr.left),
        top: round0(pr.top),
        width: round0(pr.width),
        height: round0(pr.height),
      },
      mask: {
        left: round0(mr.left),
        top: round0(mr.top),
        width: round0(mr.width),
        height: round0(mr.height),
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
      // WebKit 亚像素负零归一：-0 + 0 === 0
      const round0 = (n: number): number => Math.round(n) + 0
      const sb = document.querySelector(sid)
      const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-sidebar-trigger')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === sb,
      )!
      const r = host.shadowRoot!.querySelector('[part="trigger"]')!.getBoundingClientRect()
      return { left: round0(r.left), right: round0(r.right), top: round0(r.top) }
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
    // WebKit 亚像素负零归一：-0 + 0 === 0
    const round0 = (n: number): number => Math.round(n) + 0
    const host = document.querySelector<HTMLElement>('.oas-portal-sidebar-drawer')!
    return round0(host.shadowRoot!.querySelector('.panel')!.getBoundingClientRect().right)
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
      // WebKit 亚像素负零归一：-0 + 0 === 0
      const round0 = (n: number): number => Math.round(n) + 0
      const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-sidebar-trigger')][0]
      const btn = host!.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!
      const cs = getComputedStyle(btn)
      const r = btn.getBoundingClientRect()
      return { bg: cs.backgroundColor, left: round0(r.left), top: round0(r.top) }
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

// —— 追加回归：同拍挂载层序 + 开态热切换 portal 焦点保全 ——
// 同拍路径（开态 remove() 重连 / 初始连接即开 / portal off→on）下 update() 若对调为
// 「先抽屉后触发钮」，触发钮宿主会被层级协调抬到抽屉宿主之上（触发钮浮在遮罩上可误点）。
// 常规点击路径（触发钮宿主首帧已挂）测不出对调差异——本组用例专钉同拍路径。

/** 按 owner 归属取该实例的两类 portal 宿主与 (24,24) 命中链归属 */
function remountProbe(page: Page, sid: string) {
  return page.evaluate((id) => {
    const sb = document.querySelector(id)
    const hostOf = (sel: string) =>
      [...document.querySelectorAll<HTMLElement>(sel)].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === sb,
      )!
    const drawer = hostOf('.oas-portal-sidebar-drawer')
    const trigger = hostOf('.oas-portal-sidebar-trigger')
    const z = (el: HTMLElement | null) => (el ? Number.parseInt(getComputedStyle(el).zIndex, 10) : Number.NaN)
    const hit = document.elementFromPoint(24, 24)
    const chainHas = (target: Element | null): boolean => {
      let cur: Node | null = hit
      while (cur) {
        if (cur === target) return true
        cur = cur.parentNode ?? (cur instanceof ShadowRoot ? cur.host : null)
      }
      return false
    }
    return {
      zDrawer: z(drawer),
      zTrigger: z(trigger),
      hitDrawer: chainHas(drawer ?? null),
      hitTrigger: chainHas(trigger ?? null),
    }
  }, sid)
}

/** 深层活动元素（下钻 open shadow 链） */
function deepActive(page: Page) {
  return page.evaluate(() => {
    let a = document.activeElement
    for (let i = 0; i < 8; i++) {
      if (!(a instanceof HTMLElement) || !a.shadowRoot) break
      const inner = a.shadowRoot.activeElement
      if (!inner || inner === a) break
      a = inner
    }
    return { part: a instanceof Element ? (a.getAttribute('part') ?? null) : null, isBody: a === document.body }
  })
}

test('开态 remove() 重连同拍重挂：抽屉宿主 z 高于触发钮宿主、(24,24) 命中抽屉层而非触发钮', async ({ page }) => {
  await page.evaluate(() => {
    document.querySelectorAll('oas-sidebar').forEach((s) => s.remove())
    const sb = document.createElement('oas-sidebar')
    sb.id = 'qa-trig-remount'
    sb.setAttribute('items', JSON.stringify([{ label: '首页', value: 'home', icon: 'star' }]))
    document.body.appendChild(sb)
  })
  await page.waitForFunction(
    () => (document.querySelector('#qa-trig-remount') as HTMLElement)?.dataset.mobile === 'true',
  )
  // 常规开抽屉（此时触发钮宿主首帧已挂，抽屉宿主后挂抬升）→ 开态整元素 remove → 同元素重连
  await page.evaluate(() =>
    (document.querySelector('#qa-trig-remount') as HTMLElement & { openDrawer(): void }).openDrawer(),
  )
  await waitDrawerVisible(page)
  await page.evaluate(() => {
    const sb = document.querySelector('#qa-trig-remount')!
    ;(window as unknown as { __qaRemountSb?: Element }).__qaRemountSb = sb
    sb.remove()
  })
  // 开态断连：双宿主即刻回收（无孤儿）
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          !document.querySelector('.oas-portal-sidebar-drawer') &&
          !document.querySelector('.oas-portal-sidebar-trigger'),
      ),
    )
    .toBe(true)
  // 重连：drawer-open 属性仍在元素上——update 首帧同拍重建双宿主
  await page.evaluate(() => document.body.appendChild((window as unknown as { __qaRemountSb: Element }).__qaRemountSb!))
  await page.waitForFunction(
    () =>
      !!document.querySelector('.oas-portal-sidebar-drawer') && !!document.querySelector('.oas-portal-sidebar-trigger'),
    undefined,
    { timeout: 5000 },
  )
  await waitDrawerVisible(page)
  const r = await remountProbe(page, '#qa-trig-remount')
  expect(r.zDrawer, '重连同拍：抽屉宿主 z 高于触发钮宿主（层序不因同拍重挂颠倒）').toBeGreaterThan(r.zTrigger)
  expect(r.hitDrawer, '(24,24) 命中抽屉层（面板区域）').toBe(true)
  expect(r.hitTrigger, '(24,24) 不命中触发钮（被遮罩/面板盖住不可误点）').toBe(false)
  // 收尾无孤儿
  await page.evaluate(() => {
    const sb = document.querySelector('#qa-trig-remount')
    ;(window as unknown as { __qaRemountSb?: Element }).__qaRemountSb = undefined
    sb?.remove()
  })
})

test('初始连接即开（drawer-open 预置）：同拍双宿主层序与命中归属正确', async ({ page }) => {
  await page.evaluate(() => {
    document.querySelectorAll('oas-sidebar').forEach((s) => s.remove())
    const sb = document.createElement('oas-sidebar')
    sb.id = 'qa-trig-preopen'
    sb.setAttribute('drawer-open', '')
    sb.setAttribute('items', JSON.stringify([{ label: '首页', value: 'home', icon: 'star' }]))
    document.body.appendChild(sb)
  })
  await page.waitForFunction(
    () =>
      (document.querySelector('#qa-trig-preopen') as HTMLElement)?.dataset.mobile === 'true' &&
      !!document.querySelector('.oas-portal-sidebar-drawer'),
    undefined,
    { timeout: 5000 },
  )
  await waitDrawerVisible(page)
  const r = await remountProbe(page, '#qa-trig-preopen')
  expect(r.zDrawer, '预置开态同拍：抽屉宿主 z 高于触发钮宿主').toBeGreaterThan(r.zTrigger)
  expect(r.hitDrawer, '(24,24) 命中抽屉层').toBe(true)
  expect(r.hitTrigger, '(24,24) 不命中触发钮').toBe(false)
  await page.evaluate(() => document.querySelector('#qa-trig-preopen')?.remove())
})

test('开态热切换 portal="off"→"on"：面板内焦点不丢 body、触发钮焦点搬移后补焦', async ({ page }) => {
  await page.setViewportSize({ width: 480, height: 800 })
  await page.evaluate(() => {
    document.querySelectorAll('oas-sidebar').forEach((s) => s.remove())
    const sb = document.createElement('oas-sidebar')
    sb.id = 'qa-trig-hotportal'
    sb.setAttribute('items', JSON.stringify([{ label: '首页', value: 'home', icon: 'star' }]))
    document.body.appendChild(sb)
  })
  await page.waitForFunction(
    () => (document.querySelector('#qa-trig-hotportal') as HTMLElement)?.dataset.mobile === 'true',
  )
  await page.evaluate(() =>
    (document.querySelector('#qa-trig-hotportal') as HTMLElement & { openDrawer(): void }).openDrawer(),
  )
  await waitDrawerVisible(page)
  // 打开入焦：深焦点在面板首项（抽屉宿主 shadow 内）
  await expect.poll(() => deepActive(page), '前置：打开入焦面板首项').toEqual({ part: 'item', isBody: false })
  // 热切 off：双宿主拆解、面板/触发钮搬回组件 shadow——面板内焦点经快照恢复不丢 body
  await page.evaluate(() => document.querySelector('#qa-trig-hotportal')!.setAttribute('portal', 'off'))
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          !document.querySelector('.oas-portal-sidebar-drawer') &&
          !document.querySelector('.oas-portal-sidebar-trigger'),
      ),
    )
    .toBe(true)
  await expect
    .poll(() => deepActive(page), '热切 off：面板内焦点恢复（不落 body）')
    .toEqual({ part: 'item', isBody: false })
  // 热切回 on：面板随会话搬入宿主——焦点保持面板内
  await page.evaluate(() => document.querySelector('#qa-trig-hotportal')!.setAttribute('portal', 'on'))
  await page.waitForFunction(() => !!document.querySelector('.oas-portal-sidebar-drawer'), undefined, { timeout: 5000 })
  await waitDrawerVisible(page)
  await expect
    .poll(() => deepActive(page), '切回 on：焦点随面板搬入宿主保持（不落 body）')
    .toEqual({ part: 'item', isBody: false })
  // 关闭抽屉后聚焦触发钮，再热切 off：触发钮焦点经 triggerQuery 补焦不丢 body
  await page.evaluate(() =>
    (document.querySelector('#qa-trig-hotportal') as HTMLElement & { closeDrawer(): void }).closeDrawer(),
  )
  await expect.poll(() => page.evaluate(() => !document.querySelector('.oas-portal-sidebar-drawer'))).toBe(true)
  await page.evaluate(() => {
    const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-sidebar-trigger')].find(
      (h) =>
        (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner ===
        document.querySelector('#qa-trig-hotportal'),
    )!
    ;(host.shadowRoot!.querySelector('[part="trigger"]') as HTMLElement).focus()
  })
  await expect.poll(() => deepActive(page), '前置：焦点在触发钮').toEqual({ part: 'trigger', isBody: false })
  await page.evaluate(() => document.querySelector('#qa-trig-hotportal')!.setAttribute('portal', 'off'))
  await expect.poll(() => page.evaluate(() => !document.querySelector('.oas-portal-sidebar-trigger'))).toBe(true)
  await expect
    .poll(() => deepActive(page), '关闭态热切 off：触发钮焦点搬回后补焦（不落 body）')
    .toEqual({ part: 'trigger', isBody: false })
  await page.evaluate(() => document.querySelector('#qa-trig-hotportal')?.remove())
})

test('交互全程 console 零告警（触发钮开合 / Esc / 遮罩 / portal 切换 / 断连回收）', async ({ page }) => {
  const errs: string[] = []
  const warns: string[] = []
  page.on('console', (m) => {
    // 与 helpers.ts SPEC_CONSOLE_IGNORE 同口径：仅豁免文档站第三方分析脚本（GA/gtag）的 cookie 覆盖噪音
    if (/_ga_RXS142HBXF|Google Analytics|gtag/.test(m.text())) return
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
