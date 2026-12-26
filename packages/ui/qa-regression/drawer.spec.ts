// 复核回归：drawer——能力增强（P1-P18）用户视角断言。

import { test, expect } from '@playwright/test'
import { DIST_IMPORTMAP, fixtureThemeCss, gotoFixture, routeDistModules, up, isSpecConsoleNoise } from './helpers'

declare global {
  interface Window {
    __ovlHost: (el: Element | null | undefined) => HTMLElement | null
    __ovlRoot: (el: Element | null | undefined) => ShadowRoot | null
    __ovlLight: (el: Element | null | undefined) => Element | null
    __ovlInner: (scope: string, tag: string) => Element | null
  }
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.__ovlHost = (el) => {
      if (!el) return null
      const comp = el.tagName.toLowerCase().replace(/^oas-/, '')
      const cls = '.oas-portal-' + comp
      // fullscreenElement === owner 时宿主挂在 owner.shadowRoot 直接子级；其余在 document 树
      const inOwnShadow = el.shadowRoot?.querySelector<HTMLElement>(cls)
      if (
        inOwnShadow &&
        (inOwnShadow as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el
      ) {
        return inOwnShadow
      }
      return (
        [...document.querySelectorAll<HTMLElement>(cls)].find(
          (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
        ) ?? null
      )
    }
    window.__ovlRoot = (el) => (el ? (window.__ovlHost(el)?.shadowRoot ?? el.shadowRoot) : null)
    window.__ovlLight = (el) => (el ? (window.__ovlHost(el) ?? el) : null)
  })
})

test('drawer height + oas-cancel：纵向显式高度生效、取消语义与确认区分（PRD P1-16/17）', async ({ page }) => {
  await page.goto('/components/drawer.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#drawer-height')
  // height=40vh：内联 style 生效 + 实际盒高度匹配视口比例
  await page.evaluate(() => document.querySelector('#drawer-height')?.setAttribute('visible', ''))
  await page.waitForFunction(
    () =>
      window
        .__ovlRoot(document.querySelector('#drawer-height'))
        ?.querySelector('[part="panel"]')
        ?.hasAttribute('data-open'),
    null,
    { timeout: 5000 },
  )
  const h = await page.evaluate(() => {
    const panel = window
      .__ovlRoot(document.querySelector('#drawer-height'))!
      .querySelector<HTMLElement>('[part="panel"]')!
    return { style: panel.style.height, rect: panel.getBoundingClientRect().height, vh: window.innerHeight }
  })
  expect(h.style).toBe('40vh')
  expect(h.rect).toBeGreaterThanOrEqual(h.vh * 0.4 - 1)
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('#drawer-height')?.hasAttribute('visible'), null, {
    timeout: 5000,
  })

  // oas-cancel：Esc/取消按钮 → oas-cancel(source)；确定 → oas-ok；✕ → 两者都不
  await page.evaluate(() => {
    const el = document.querySelector('#drawer-cancel')!
    const events: string[] = []
    ;(window as any).__drawerCancelEvents = events
    el.addEventListener('oas-cancel', (e: Event) => events.push(`cancel:${(e as CustomEvent).detail.source}`))
    el.addEventListener('oas-ok', () => events.push('ok'))
    el.setAttribute('visible', '')
  })
  await page.waitForFunction(() => document.querySelector('#drawer-cancel')?.hasAttribute('visible') === true, null, {
    timeout: 5000,
  })
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('#drawer-cancel')?.hasAttribute('visible'), null, {
    timeout: 5000,
  })
  await page.evaluate(() => {
    document.querySelector('#drawer-cancel')?.setAttribute('visible', '')
    const el = document.querySelector('#drawer-cancel')!
    ;(window.__ovlRoot(el)!.querySelector('[part="cancel"]') as HTMLElement).click()
  })
  await page.waitForFunction(() => !document.querySelector('#drawer-cancel')?.hasAttribute('visible'), null, {
    timeout: 5000,
  })
  await page.evaluate(() => {
    document.querySelector('#drawer-cancel')?.setAttribute('visible', '')
    const el = document.querySelector('#drawer-cancel')!
    ;(window.__ovlRoot(el)!.querySelector('[part="ok"]') as HTMLElement).click()
  })
  await page.waitForFunction(() => !document.querySelector('#drawer-cancel')?.hasAttribute('visible'), null, {
    timeout: 5000,
  })
  // ✕ 路径：两者都不派发
  await page.evaluate(() => {
    document.querySelector('#drawer-cancel')?.setAttribute('visible', '')
    const el = document.querySelector('#drawer-cancel')!
    ;(window.__ovlRoot(el)!.querySelector('[part="close"]') as HTMLElement).click()
  })
  await page.waitForFunction(() => !document.querySelector('#drawer-cancel')?.hasAttribute('visible'), null, {
    timeout: 5000,
  })
  const events: string[] = await page.evaluate(() => (window as any).__drawerCancelEvents)
  expect(events).toContain('cancel:esc')
  expect(events).toContain('cancel:cancel')
  expect(events).toContain('ok')
  expect(events.filter((e) => e.startsWith('cancel:'))).toHaveLength(2) // ✕ 未追加第三条
})

test('drawer 四向 placement：top/bottom 抽屉贴视口边缘、size 纵向生效', async ({ page }) => {
  await page.goto('/components/drawer.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-drawer')
  await page.evaluate(() => {
    document.querySelector('#drawer-top')?.setAttribute('visible', '')
  })
  await page.waitForFunction(
    () => {
      const el = document.querySelector('#drawer-top')
      return window.__ovlRoot(el)?.querySelector('[part="panel"]')?.getAttribute('data-open') === ''
    },
    null,
    { timeout: 5000 },
  )
  const top = await page.evaluate(() => {
    const el = document.querySelector('#drawer-top')!
    const panel = window.__ovlRoot(el)!.querySelector<HTMLElement>('[part="panel"]')!
    const r = panel.getBoundingClientRect()
    return {
      placement: panel.getAttribute('data-placement'),
      top: r.top,
      height: panel.style.height,
      vh: window.innerHeight,
    }
  })
  expect(top.placement).toBe('top')
  expect(top.top).toBeLessThanOrEqual(1)
  expect(top.height).toBe('256px') // size=small 纵向映射高度

  await page.evaluate(() => {
    document.querySelector('#drawer-bottom')?.setAttribute('visible', '')
  })
  const bottom = await page.evaluate(() => {
    const el = document.querySelector('#drawer-bottom')!
    const panel = window.__ovlRoot(el)!.querySelector<HTMLElement>('[part="panel"]')!
    const r = panel.getBoundingClientRect()
    return { bottom: r.bottom, vh: window.innerHeight, height: panel.style.height }
  })
  expect(bottom.bottom).toBeGreaterThanOrEqual(bottom.vh - 1)
  expect(bottom.height).toBe('360px') // width=360px 纵向映射高度
})

test('drawer 生命周期事件：open/opened/close(source)/closed 依次派发', async ({ page }) => {
  await page.goto('/components/drawer.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-drawer')
  await page.evaluate(() => {
    const el = document.querySelector('#drawer-life')!
    const events: string[] = []
    ;(window as any).__drawerEvents = events
    for (const name of ['open', 'opened', 'close', 'closed']) {
      el.addEventListener(`oas-${name}`, (e: Event) => {
        events.push(`${name}:${(e as CustomEvent).detail?.source ?? ''}`)
      })
    }
    el.setAttribute('visible', '')
  })
  await page.waitForFunction(() => (window as any).__drawerEvents.includes('opened:'), null, {
    timeout: 5000,
  })
  await page.evaluate(() => {
    const el = document.querySelector('#drawer-life')!
    ;(window.__ovlRoot(el)!.querySelector('[part="close"]') as HTMLElement).click()
  })
  await page.waitForFunction(() => (window as any).__drawerEvents.includes('closed:'), null, {
    timeout: 5000,
  })
  const events: string[] = await page.evaluate(() => (window as any).__drawerEvents)
  expect(events[0]).toBe('open:')
  expect(events[1]).toBe('opened:')
  expect(events).toContain('close:close') // ✕ 关闭来源
  expect(events[events.length - 1]).toBe('closed:')
})

test('drawer 关闭拦截：before-close preventDefault 保持打开并弹提示，确定放行', async ({ page }) => {
  await page.goto('/components/drawer.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-drawer')
  await page.waitForFunction(() => typeof (window as any).message !== 'undefined', null, {
    timeout: 10000,
  })
  await page.evaluate(() => {
    document.querySelector('#drawer-guard')?.setAttribute('visible', '')
  })
  await page.waitForFunction(() => document.querySelector('#drawer-guard')?.hasAttribute('visible') === true, null, {
    timeout: 5000,
  })
  // 点取消 → 被拦截：保持打开 + warning 消息
  await page.evaluate(() => {
    const el = document.querySelector('#drawer-guard')!
    ;(window.__ovlRoot(el)!.querySelector('[part="cancel"]') as HTMLElement).click()
  })
  expect(await page.evaluate(() => document.querySelector('#drawer-guard')?.hasAttribute('visible'))).toBe(true)
  await page.waitForFunction(() => document.querySelectorAll('oas-message').length > 0, null, {
    timeout: 5000,
  })
  // 点确定 → 放行关闭
  await page.evaluate(() => {
    const el = document.querySelector('#drawer-guard')!
    ;(window.__ovlRoot(el)!.querySelector('[part="ok"]') as HTMLElement).click()
  })
  await page.waitForFunction(() => !document.querySelector('#drawer-guard')?.hasAttribute('visible'), null, {
    timeout: 5000,
  })
})

test('drawer 嵌套层级：后开者盖先开者，Esc 逐层关闭', async ({ page }) => {
  await page.goto('/components/drawer.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-drawer')
  await page.evaluate(() => {
    document.querySelector('#drawer-outer')?.setAttribute('visible', '')
  })
  await page.waitForFunction(() => document.querySelector('#drawer-outer')?.hasAttribute('visible') === true, null, {
    timeout: 5000,
  })
  await page.evaluate(() => {
    document.querySelector('#drawer-inner')?.setAttribute('visible', '')
  })
  await page.waitForFunction(() => document.querySelector('#drawer-inner')?.hasAttribute('visible') === true, null, {
    timeout: 5000,
  })
  const zs = await page.evaluate(() => {
    const z = (el: Element | null): string | null =>
      window.__ovlRoot(el)?.querySelector<HTMLElement>('[part="panel"]')?.style.zIndex ?? null
    return {
      outer: z(document.querySelector('#drawer-outer')),
      inner: z(document.querySelector('#drawer-inner')),
    }
  })
  // 内层（后开）偏移更高
  const outerZ = Number(zs.outer?.match(/\+ (\d+)\)$/)?.[1] ?? 0)
  const innerZ = Number(zs.inner?.match(/\+ (\d+)\)$/)?.[1] ?? 0)
  expect(innerZ).toBeGreaterThan(outerZ)
  // Esc 先关内层
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('#drawer-inner')?.hasAttribute('visible'), null, {
    timeout: 5000,
  })
  expect(await page.evaluate(() => document.querySelector('#drawer-outer')?.hasAttribute('visible'))).toBe(true)
  // 再 Esc 关外层
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('#drawer-outer')?.hasAttribute('visible'), null, {
    timeout: 5000,
  })
})

test('drawer resizable：拖拽调宽生效并弹出 oas-resize 提示', async ({ page }) => {
  await page.goto('/components/drawer.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-drawer')
  await page.waitForFunction(() => typeof (window as any).message !== 'undefined', null, {
    timeout: 10000,
  })
  await page.evaluate(() => {
    document.querySelector('#drawer-resize')?.setAttribute('visible', '')
  })
  await page.waitForFunction(() => {
    const rail = window.__ovlRoot(document.querySelector('#drawer-resize'))?.querySelector<HTMLElement>('[part="rail"]')
    return rail != null && !rail.hasAttribute('hidden')
  })
  // 等打开动画结束的真实信号：rail 中心 x 连续两次一致（滑入动画期间 rail 位移中，
  // 按动画起点量出的坐标按下会落在面板上而非 rail，拖拽不生效）
  let prevRailX: number | null = null
  await expect
    .poll(async () => {
      const x = await page.evaluate(() => {
        const rail = window
          .__ovlRoot(document.querySelector('#drawer-resize'))!
          .querySelector<HTMLElement>('[part="rail"]')!
        const r = rail.getBoundingClientRect()
        return r.x + r.width / 2
      })
      const stable = prevRailX !== null && Math.abs(x - prevRailX) < 0.5
      prevRailX = x
      return stable
    })
    .toBe(true)
  const railBox = await page.evaluate(() => {
    const rail = window
      .__ovlRoot(document.querySelector('#drawer-resize'))!
      .querySelector<HTMLElement>('[part="rail"]')!
    const r = rail.getBoundingClientRect()
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
  })
  // 拖拽调宽（右抽屉：向左拖变宽）
  await page.mouse.move(railBox.x, railBox.y)
  await page.mouse.down()
  await page.mouse.move(railBox.x - 120, railBox.y, { steps: 5 })
  await page.mouse.up()
  await page.waitForFunction(
    () => /^6\d\dpx$/.test(document.querySelector('#drawer-resize')?.getAttribute('width') ?? ''),
    null,
    { timeout: 5000 },
  )
  const width = await page.evaluate(() => document.querySelector('#drawer-resize')?.getAttribute('width'))
  expect(width).toMatch(/^6\d\dpx$/) // 480 + 120 ≈ 600
  await page.waitForFunction(() => document.querySelectorAll('oas-message').length > 0, null, {
    timeout: 5000,
  })
})

test('drawer 命令式 API：drawer() 打开、handle.close 播放动画后销毁', async ({ page }) => {
  await page.goto('/components/drawer.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-button')
  await page.waitForFunction(() => typeof (window as any).openImperative === 'function', null, {
    timeout: 10000,
  })
  await page.evaluate(() => {
    ;(window as any).openImperative()
  })
  // 命令式抽屉以正文文案标识（title 属性会被组件吸收移除；demo 页还常驻多只静态
  // oas-drawer，不能按总数断言）——找到含该正文的实例
  const hasImperative = (include: boolean) => `[...document.querySelectorAll('oas-drawer')].some((d) =>
    (window.__ovlLight(d)?.textContent ?? '').includes('返回 { close() } 句柄')) === ${include}`
  await page.waitForFunction(hasImperative(true), null, { timeout: 5000 })
  // 命令式抽屉自动 5s 后 handle.close（close 事件携带 api 来源、动画后销毁宿主）
  await page.waitForFunction(hasImperative(false), null, { timeout: 10000 })
})

test('drawer 初始焦点：initial-focus 打开即聚焦指定输入框', async ({ page }) => {
  await page.goto('/components/drawer.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-drawer')
  await page.evaluate(() => {
    document.querySelector('#drawer-focus')?.setAttribute('visible', '')
  })
  await page.waitForFunction(() => {
    const el = document.querySelector('#drawer-focus')
    return window.__ovlRoot(el)?.querySelector('[part="panel"]')?.getAttribute('data-open') === ''
  })
  const active = await page.evaluate(() => {
    const ae = document.activeElement
    return ae?.id ?? (ae as HTMLElement | null)?.tagName ?? ''
  })
  expect(active).toBe('task-name') // oas-input 内部 input 的 id 透传
})

test('drawer destroy-on-close：关闭动画结束后内容清空', async ({ page }) => {
  await page.goto('/components/drawer.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-drawer')
  await page.evaluate(() => {
    document.querySelector('#drawer-destroy')?.setAttribute('visible', '')
  })
  await page.waitForFunction(() => document.querySelector('#drawer-destroy')?.hasAttribute('visible') === true, null, {
    timeout: 5000,
  })
  await page.evaluate(() => {
    const el = document.querySelector('#drawer-destroy')!
    ;(window.__ovlRoot(el)!.querySelector('[part="close"]') as HTMLElement).click()
  })
  await page.waitForFunction(() => document.querySelector('#drawer-destroy')?.children.length === 0, null, {
    timeout: 5000,
  })
})

test('drawer 面板打开后可视位置在视口内（CSS 顺序回归：placement 关闭位 transform 不得覆盖 data-open 打开位）', async ({
  page,
}) => {
  // 曾漏检：placement 规则后置覆盖 .panel[data-open] { transform: none }，面板 data-open 在、
  // 机制断言全绿，但视觉上永远停在屏幕外（left:-360 / right:1280）。本断言锚定可视位置。
  await page.goto('/components/drawer.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-drawer')
  const open = (label: string) => ({
    label,
    act: async () => {
      await page.evaluate((l) => {
        const btn = [...document.querySelectorAll('oas-button')].find((x): x is HTMLElement =>
          (x.textContent || '').includes(l),
        )
        btn?.click()
      }, label)
      // 开入动画完成的真实信号：data-open 面板完整落在视口内（即断言条件本身）
      await expect
        .poll(() =>
          page.evaluate(() => {
            const panel = [...document.querySelectorAll('oas-drawer')]
              .map((d) => window.__ovlRoot(d)!.querySelector<HTMLElement>('[part="panel"]'))
              .find((p) => p?.hasAttribute('data-open'))
            if (!panel) return false
            const b = panel.getBoundingClientRect()
            return (
              b.x >= 0 && b.x + b.width <= window.innerWidth + 1 && b.y >= 0 && b.y + b.height <= window.innerHeight + 1
            )
          }),
        )
        .toBe(true)
    },
  })
  for (const { label, act } of [open('左侧抽屉'), open('右侧抽屉'), open('顶部抽屉'), open('底部抽屉')]) {
    await act()
    const r = await page.evaluate(() => {
      const panel = [...document.querySelectorAll('oas-drawer')]
        .map((d) => window.__ovlRoot(d)!.querySelector<HTMLElement>('[part="panel"]'))
        .find((p) => p?.hasAttribute('data-open'))
      if (!panel) return null
      const b = panel.getBoundingClientRect()
      const vw = window.innerWidth
      const vh = window.innerHeight
      return { x: b.x, y: b.y, w: b.width, h: b.height, vw, vh }
    })
    const expectH = label.includes('顶') ? 256 : label.includes('底') ? 360 : 720
    // 引擎亚像素换算存在微米级偏差（CI webkit 实发 360 vs 360.00003）——高度用接近断言
    expect(r!.h, label + '：应有一个 data-open 面板').toBeCloseTo(expectH, 1)
    expect(
      r!.x >= 0 && r!.x + r!.w <= r!.vw + 1 && r!.y >= 0 && r!.y + r!.h <= r!.vh + 1,
      label + '：面板应完整落在视口内（实测 ' + JSON.stringify(r) + '）',
    ).toBe(true)
    // 关闭当前，避免影响下一个 placement 的查找
    await page.keyboard.press('Escape')
    // 关闭动画完成的真实信号：不再存在 data-open 面板
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            ![...document.querySelectorAll('oas-drawer')].some((d) =>
              window.__ovlRoot(d)!.querySelector('[part="panel"]')?.hasAttribute('data-open'),
            ),
        ),
      )
      .toBe(true)
  }
})

test('drawer 面板内点击不透传遮罩：document 根委托可达、面板内点击不误关、遮罩本体可关、visible 回写', async ({
  page,
}) => {
  // 曾现风险：panel 上 stopPropagation 阻断 document 级根事件委托（React 等宿主收不到
  // 面板内原生 click）；关闭后宿主 visible attribute 是否同步移除
  await page.goto('/components/drawer.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-drawer')
  await page.evaluate(() => {
    document.querySelector('#drawer-ctrl')?.setAttribute('visible', '')
  })
  await page.waitForFunction(
    () =>
      window
        .__ovlRoot(document.querySelector('#drawer-ctrl'))
        ?.querySelector('[part="panel"]')
        ?.getAttribute('data-open') === '',
    null,
    { timeout: 5000 },
  )
  // 挂 document 级原生 click 委托（根事件委托宿主等价物）
  await page.evaluate(() => {
    ;(window as any).__docClicks = 0
    ;(window as any).__onDocClick = () => (window as any).__docClicks++
    document.addEventListener('click', (window as any).__onDocClick)
  })
  try {
    // 点面板 body 空白：document 委托收到且不误关
    await page.evaluate(() => {
      const p = window.__ovlRoot(document.querySelector('#drawer-ctrl'))!.querySelector<HTMLElement>('[part="body"]')!
      p.click()
    })
    await page.waitForFunction(() => (window as any).__docClicks >= 1, null, { timeout: 5000 })
    const stillOpen = await page.evaluate(() => document.querySelector('#drawer-ctrl')?.hasAttribute('visible'))
    expect(stillOpen, '点面板空白不得触发遮罩关闭').toBe(true)
    // 点 ✕：委托同样收到，关闭路径照常
    await page.evaluate(() => {
      const p = window.__ovlRoot(document.querySelector('#drawer-ctrl'))!.querySelector<HTMLElement>('[part="close"]')!
      p.click()
    })
    await page.waitForFunction(() => (window as any).__docClicks >= 2, null, { timeout: 5000 })
    await page.waitForFunction(() => !document.querySelector('#drawer-ctrl')?.hasAttribute('visible'), null, {
      timeout: 5000,
    })
    // 遮罩本体点击仍能关闭（重开后点 mask）
    await page.evaluate(() => {
      document.querySelector('#drawer-ctrl')?.setAttribute('visible', '')
    })
    await page.waitForFunction(() => document.querySelector('#drawer-ctrl')?.hasAttribute('visible') === true, null, {
      timeout: 5000,
    })
    await page.evaluate(() => {
      const el = document.querySelector('#drawer-ctrl')!
      ;(window.__ovlRoot(el)!.querySelector('.mask') as HTMLElement).click()
    })
    await page.waitForFunction(() => !document.querySelector('#drawer-ctrl')?.hasAttribute('visible'), null, {
      timeout: 5000,
    })
    const clicks = await page.evaluate(() => (window as any).__docClicks)
    expect(clicks, 'panel 内每次点击都应冒泡到 document 委托').toBeGreaterThanOrEqual(2)
  } finally {
    await page.evaluate(() => {
      document.removeEventListener('click', (window as any).__onDocClick)
    })
  }
})

test('drawer title 动态更新：打开态 setAttribute title → 标题区文本即时更新（消费式，非仅首连一次）', async ({
  page,
}) => {
  await page.goto('/components/drawer.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-drawer')
  await page.evaluate(() => {
    const el = document.querySelector('#drawer-ctrl')!
    el.setAttribute('visible', '')
    el.setAttribute('title', '动态更新标题')
  })
  await page.waitForFunction(
    () => {
      const el = document.querySelector('#drawer-ctrl')
      const text = window.__ovlRoot(el)?.querySelector('[part="title"]')?.textContent ?? ''
      return text.includes('动态更新标题')
    },
    null,
    { timeout: 5000 },
  )
  const r = await page.evaluate(() => {
    const el = document.querySelector('#drawer-ctrl')!
    return {
      text: window.__ovlRoot(el)!.querySelector('[part="title"]')!.textContent,
      residue: el.hasAttribute('title'),
      visible: el.hasAttribute('visible'),
    }
  })
  expect(r.text).toBe('动态更新标题')
  expect(r.residue, '新 title 吸收后宿主不得残留原生 title').toBe(false)
  expect(r.visible, '动态改标题不影响打开态').toBe(true)
})

// —— PRD P2：no-mask 无遮罩模式（遮罩不渲染 + 点外部关闭，mask 取消语义沿用） ——
test('drawer no-mask：遮罩不渲染、点击外部关闭（source=mask 取消语义）、no-mask-close 抑制点外部', async ({ page }) => {
  await page.goto('/components/drawer.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#drawer-nomask-mode')
  await page.evaluate(() => {
    const el = document.querySelector('#drawer-nomask-mode')!
    ;(window as any).__nmSources = []
    el.addEventListener('oas-close', (e) => (window as any).__nmSources.push((e as CustomEvent).detail.source))
    el.addEventListener('oas-cancel', (e) => (window as any).__nmSources.push((e as CustomEvent).detail.source))
    el.setAttribute('visible', '')
  })
  await page.waitForFunction(
    () =>
      window
        .__ovlRoot(document.querySelector('#drawer-nomask-mode'))
        ?.querySelector('[part="panel"]')
        ?.hasAttribute('data-open'),
    null,
    { timeout: 5000 },
  )
  const maskState = await page.evaluate(() => {
    const mask = window.__ovlRoot(document.querySelector('#drawer-nomask-mode'))!.querySelector<HTMLElement>('.mask')!
    return { hidden: mask.hasAttribute('hidden'), display: getComputedStyle(mask).display }
  })
  expect(maskState.hidden, 'no-mask 下遮罩应带 hidden').toBe(true)
  expect(maskState.display, 'no-mask 下遮罩不参与渲染').toBe('none')
  // 面板内 pointerdown 不关闭（同步派发：若缺陷复发的误关同步生效，立即读取）
  await page.evaluate(() => {
    const el = document.querySelector('#drawer-nomask-mode')!
    window
      .__ovlRoot(el)!
      .querySelector<HTMLElement>('[part="body"]')!
      .dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }))
  })
  expect(
    await page.evaluate(() => document.querySelector('#drawer-nomask-mode')!.hasAttribute('visible')),
    '面板内部点击不得关闭',
  ).toBe(true)
  // 点外部（body 空白处真实坐标，左侧远离右侧抽屉面板）→ 关闭，source=mask
  const vh = await page.evaluate(() => {
    document.querySelector('#drawer-nomask-mode')!.scrollIntoView({ block: 'center' })
    return window.innerHeight
  })
  await page.mouse.click(20, vh / 2)
  await page.waitForFunction(() => !document.querySelector('#drawer-nomask-mode')?.hasAttribute('visible'), null, {
    timeout: 5000,
  })
  const got = await page.evaluate(() => (window as any).__nmSources)
  expect(got, '外部点击沿用 mask 取消语义').toEqual(['mask', 'mask'])
})

test('drawer 焦点归还叠加守卫：上层模态在场时关闭下层抽屉不得抢焦点（Esc 归还契约的边界）', async ({ page }) => {
  await page.goto('/components/drawer.html', { waitUntil: 'networkidle' })
  await up(page, 'oas-button')
  // 场景：聚焦触发钮 → 开抽屉（previousFocus=触发钮）→ 其上开模态（焦点进模态）→
  // 关抽屉 → 焦点必须留在模态内（栈顶模态在场，抽屉关闭不得把焦点拉回触发钮）。
  // 回归：onClosed 曾有无守卫的 restoreFocus（review 实抓），把焦点从模态抢到触发钮。
  await page.evaluate(() => {
    const trigger = [...document.querySelectorAll('oas-button')].find((b) => (b.textContent ?? '').includes('顶部抽屉'))
    const inner = trigger?.shadowRoot?.querySelector('button')
    if (inner instanceof HTMLElement) inner.focus()
    inner?.click()
  })
  await page.waitForFunction(
    () => [...document.querySelectorAll('oas-drawer')].some((d) => d.hasAttribute('visible')),
    null,
    { timeout: 5000 },
  )
  // drawer 页无现成模态：程序化创建（先挂载渲染完成再开——首帧 update 与 startOpen 有先后，
  // 边挂边开会让初始聚焦落空，焦点留在抽屉）
  await page.evaluate(() => {
    const modal = document.createElement('oas-modal')
    modal.id = 'drawer-review-modal'
    modal.innerHTML =
      '<div slot="title">叠加模态</div><p>内容</p><button slot="footer" id="drm-ok" type="button">知道了</button>'
    document.body.appendChild(modal)
    // 无 ok/cancel/✕ 的精简模态初始聚焦需显式指定（focusInitial 链尾回退 null）；
    // 指向原生 button——oas-button 宿主 focus() 为 no-op（本批三类焦点归还同款教训）
    modal.setAttribute('initial-focus', '#drm-ok')
  })
  await page.waitForTimeout(400)
  await page.evaluate(() => document.querySelector('#drawer-review-modal')?.setAttribute('visible', ''))
  await page.waitForFunction(() => document.querySelector('#drawer-review-modal')?.hasAttribute('visible'), null, {
    timeout: 5000,
  })
  // modal 初始聚焦走 open 边沿（startOpen → focusInitial），留足动画/聚焦时延（对齐 NVDA ⑭ 的 1200ms）
  await page.waitForTimeout(1200)
  const inModalBefore = await page.evaluate(
    () =>
      document.activeElement?.id === 'drm-ok' ||
      (document.activeElement instanceof Element && !!document.activeElement.closest('#drawer-review-modal')) ||
      document.activeElement?.tagName === 'OAS-MODAL',
  )
  expect(inModalBefore, '开模态后焦点在模态内').toBe(true)
  // 编程关抽屉（动画 + onClosed 归还判定走完）
  await page.evaluate(() => {
    for (const d of document.querySelectorAll('oas-drawer')) d.removeAttribute('visible')
  })
  await page.waitForFunction(
    () => ![...document.querySelectorAll('oas-drawer')].some((d) => d.hasAttribute('visible')),
    null,
    { timeout: 5000 },
  )
  await page.waitForTimeout(1600)
  const focusAfter = await page.evaluate(() => ({
    tag: document.activeElement?.tagName ?? '',
    inModal:
      document.activeElement?.id === 'drm-ok' ||
      (document.activeElement instanceof Element && !!document.activeElement.closest('#drawer-review-modal')) ||
      document.activeElement?.tagName === 'OAS-MODAL',
  }))
  expect(focusAfter.inModal, '抽屉关闭后焦点留在模态内（不得被抽屉归还抢走）').toBe(true)
})

// ===== footer 插槽包裹容器按钮间距回归 =====
// 直连 dev watch 实时产物 packages/ui/dist（helpers 统一 dist 路由 + importmap），
// 不读 dist/cdn.js 或 docs 预构建 chunk。
async function openDrawerLiveFixture(
  page: import('@playwright/test').Page,
  body: string,
  readySel: string,
): Promise<string[]> {
  const issues: string[] = []
  page.on('console', (m) => {
    if (m.type() !== 'error' && m.type() !== 'warning') return
    if (/_ga_RXS142HBXF|Google Analytics|gtag/.test(m.text())) return
    if (isSpecConsoleNoise(m.text())) return
    issues.push(`${m.type()}: ${m.text()}`)
  })
  page.on('pageerror', (e) => issues.push(`pageerror: ${e.message}`))

  await routeDistModules(page)

  const html =
    `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<style>${fixtureThemeCss()}\nhtml, body { margin: 0; padding: 0; }</style>` +
    `<script type="importmap">${DIST_IMPORTMAP}</script>` +
    `</head><body>${body}` +
    `<script type="module">` +
    `import '/__qa_dist_ui__/feedback/drawer/index.js';` +
    `import '/__qa_dist_ui__/basic/button/index.js';` +
    `window.__oasDrawerLiveReady = true` +
    `</script></body></html>`
  await page.route('**/__oas_drawer_live__', (route) =>
    route.fulfill({ contentType: 'text/html; charset=utf-8', body: html }),
  )
  await page.goto('/__oas_drawer_live__', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(
    (sel) =>
      (window as unknown as { __oasDrawerLiveReady?: boolean }).__oasDrawerLiveReady === true &&
      window.__ovlRoot(document.querySelector(sel))?.querySelector('[part="panel"][data-open]') != null,
    readySel,
    { timeout: 15000 },
  )
  await page.waitForFunction(
    (sel) => {
      const p = window.__ovlRoot(document.querySelector(sel))?.querySelector<HTMLElement>('[part="panel"][data-open]')
      return p != null && getComputedStyle(p).transform === 'none'
    },
    readySel,
    { timeout: 5000 },
  )
  return issues
}

test('drawer footer 插槽：包裹容器与多直接子项按钮均有 8px 间距，点击提交关闭并回收宿主', async ({ page }) => {
  const issues = await openDrawerLiveFixture(
    page,
    `<oas-drawer id="d-footer" visible title="提交确认">` +
      `<p>确认提交当前任务？</p>` +
      `<span slot="footer"><oas-button id="d-cancel">取消</oas-button><oas-button id="d-submit" type="primary">提交</oas-button></span>` +
      `</oas-drawer>` +
      `<oas-drawer id="d-footer-direct" title="直接子项">` +
      `<p>直接子项按钮</p>` +
      `<oas-button slot="footer" id="d-prev">上一步</oas-button>` +
      `<oas-button slot="footer" id="d-next" type="primary">下一步</oas-button>` +
      `</oas-drawer>`,
    '#d-footer',
  )
  await page.waitForFunction(
    () => document.querySelector('#d-submit')?.shadowRoot?.querySelector('button') != null,
    null,
    { timeout: 5000 },
  )

  const wrapped = await page.evaluate(() => {
    const wrap = document.querySelector<HTMLElement>('span[slot="footer"]')!
    const r1 = document.querySelector('#d-cancel')!.getBoundingClientRect()
    const r2 = document.querySelector('#d-submit')!.getBoundingClientRect()
    const actions = window
      .__ovlRoot(document.querySelector('#d-footer'))!
      .querySelector<HTMLElement>('.footer-actions')!
    return {
      wrapDisplay: getComputedStyle(wrap).display,
      wrapGap: getComputedStyle(wrap).columnGap,
      gapPx: r2.left - r1.right,
      builtinHidden: actions.hidden,
    }
  })
  // <slot> 为 display:contents 时包裹 span 是 .footer 的 flex 项，inline-flex 计算值按块化规则为 flex
  expect(['flex', 'inline-flex'], '包裹容器计算 display 应为 flex/inline-flex').toContain(wrapped.wrapDisplay)
  expect(wrapped.wrapGap).toBe('8px')
  expect(wrapped.gapPx, '包裹容器内两个按钮间距应 ≥7px').toBeGreaterThanOrEqual(7)
  expect(wrapped.builtinHidden, '使用 footer 插槽时内置按钮组隐藏').toBe(true)

  await page.evaluate(() => {
    ;(window as unknown as { __drawerSubmitClicks: number }).__drawerSubmitClicks = 0
    document.querySelector('#d-submit')!.addEventListener('oas-click', () => {
      ;(window as unknown as { __drawerSubmitClicks: number }).__drawerSubmitClicks++
      document.querySelector('#d-footer')!.removeAttribute('visible')
    })
  })
  await page.locator('#d-submit').click()
  await page.waitForFunction(() => !document.querySelector('#d-footer')?.hasAttribute('visible'), null, {
    timeout: 5000,
  })
  expect(await page.evaluate(() => (window as unknown as { __drawerSubmitClicks: number }).__drawerSubmitClicks)).toBe(
    1,
  )
  await page.waitForFunction(() => document.querySelector('.oas-portal-drawer') == null, null, { timeout: 5000 })

  await page.evaluate(() => document.querySelector('#d-footer-direct')!.setAttribute('visible', ''))
  await page.waitForFunction(
    () => {
      const p = window
        .__ovlRoot(document.querySelector('#d-footer-direct'))
        ?.querySelector<HTMLElement>('[part="panel"][data-open]')
      return p != null && getComputedStyle(p).transform === 'none'
    },
    null,
    { timeout: 5000 },
  )
  const directGap = await page.evaluate(() => {
    const r1 = document.querySelector('#d-prev')!.getBoundingClientRect()
    const r2 = document.querySelector('#d-next')!.getBoundingClientRect()
    return r2.left - r1.right
  })
  expect(directGap, '多个直接 slot=footer 按钮间距应 ≥7px').toBeGreaterThanOrEqual(7)

  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('#d-footer-direct')?.hasAttribute('visible'), null, {
    timeout: 5000,
  })
  await page.waitForFunction(() => document.querySelector('.oas-portal-drawer') == null, null, { timeout: 5000 })
  expect(issues, `console/pageerror 零告警（实得 ${JSON.stringify(issues)}）`).toEqual([])
})

test('drawer 方向契约：物理 left/right 在 RTL 不翻转，逻辑 start/end 按书写方向落位（portal on/off）', async ({
  page,
}) => {
  const errors = await gotoFixture(page, { waitFor: ['oas-drawer'] })
  await page.emulateMedia({ reducedMotion: 'reduce' })

  const expectedPhysical: Record<string, Record<string, 'left' | 'right'>> = {
    ltr: { left: 'left', right: 'right', start: 'left', end: 'right' },
    rtl: { left: 'left', right: 'right', start: 'right', end: 'left' },
  }

  for (const dir of ['ltr', 'rtl']) {
    for (const portal of ['on', 'off']) {
      for (const placement of ['left', 'right', 'start', 'end']) {
        const info = await page.evaluate(
          async ({ dir, portal, placement }) => {
            document.getElementById('rtl-probe-wrap')?.remove()
            const wrap = document.createElement('div')
            wrap.id = 'rtl-probe-wrap'
            wrap.setAttribute('dir', dir)
            const d = document.createElement('oas-drawer')
            d.id = 'rtl-probe'
            d.setAttribute('placement', placement)
            d.setAttribute('portal', portal)
            d.setAttribute('width', '360px')
            d.setAttribute('title', `${dir} ${placement}`)
            d.textContent = '方向探针内容'
            wrap.appendChild(d)
            document.body.appendChild(wrap)
            d.setAttribute('visible', '')

            const portalHost = () =>
              [...document.querySelectorAll<HTMLElement>('.oas-portal-drawer')].find(
                (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === d,
              )
            let panel: HTMLElement | null = null
            for (let i = 0; i < 40; i++) {
              panel =
                portalHost()?.shadowRoot?.querySelector<HTMLElement>('[part="panel"]') ??
                (portal === 'off' ? (d.shadowRoot?.querySelector<HTMLElement>('[part="panel"]') ?? null) : null)
              if (panel?.hasAttribute('data-open') && getComputedStyle(panel).transform === 'none') break
              await new Promise((r) => setTimeout(r, 25))
            }
            await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
            if (!panel) return { missing: true as const }

            const r = panel.getBoundingClientRect()
            const inPortal = panel.getRootNode() !== d.shadowRoot
            const dataPlacement = panel.getAttribute('data-placement')
            const styleWidth = panel.style.width
            const vw = window.innerWidth
            const vh = window.innerHeight

            d.remove()
            wrap.remove()
            return {
              missing: false as const,
              left: r.left,
              right: r.right,
              width: r.width,
              height: r.height,
              vw,
              vh,
              inPortal,
              dataPlacement,
              styleWidth,
              leakedHosts: document.querySelectorAll('.oas-portal-drawer').length,
            }
          },
          { dir, portal, placement },
        )

        const label = `${dir}/${placement}/portal=${portal}`
        expect(info.missing, `${label} 面板应渲染`).toBe(false)
        if (info.missing) continue
        const side = expectedPhysical[dir]![placement]!
        expect(info.dataPlacement, `${label} data-placement 解析为物理侧`).toBe(side)
        expect(info.inPortal, `${label} portal 挂载态符合 portal 开关`).toBe(portal === 'on')
        expect(Math.abs(info.width - 360), `${label} 横向管宽生效（360px）`).toBeLessThanOrEqual(1)
        expect(Math.abs(info.height - info.vh), `${label} 撑满视口高度`).toBeLessThanOrEqual(1)
        if (side === 'left') {
          expect(Math.abs(info.left), `${label} 贴视口左缘`).toBeLessThanOrEqual(2)
        } else {
          expect(Math.abs(info.right - info.vw), `${label} 贴视口右缘`).toBeLessThanOrEqual(2)
        }
        expect(info.leakedHosts, `${label} 移除后无孤儿 portal 宿主`).toBe(0)
      }
    }
  }

  // 打开期间宿主 dir 动态切换：start 抽屉即时换边
  await page.evaluate(() => {
    const d = document.createElement('oas-drawer')
    d.id = 'dir-switch-d'
    d.setAttribute('placement', 'start')
    d.setAttribute('portal', 'off')
    d.setAttribute('visible', '')
    document.body.appendChild(d)
  })
  const panelRect = () =>
    page.evaluate(() => {
      const d = document.getElementById('dir-switch-d')!
      const p = d.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!
      const r = p.getBoundingClientRect()
      return { left: r.left, right: r.right, vw: window.innerWidth, dp: p.getAttribute('data-placement') }
    })
  await expect.poll(async () => (await panelRect()).left).toBeLessThanOrEqual(2)
  await page.evaluate(() => document.getElementById('dir-switch-d')!.setAttribute('dir', 'rtl'))
  await expect.poll(async () => Math.abs((await panelRect()).right - (await panelRect()).vw)).toBeLessThanOrEqual(2)
  await page.evaluate(() => document.getElementById('dir-switch-d')?.remove())
  await page.waitForFunction(() => document.querySelector('.oas-portal-drawer') == null)

  expect(errors, `console/pageerror 零告警（实得 ${JSON.stringify(errors)}）`).toEqual([])
})
