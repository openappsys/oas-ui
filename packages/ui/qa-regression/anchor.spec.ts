// 复核回归：anchor——历史缺陷固化断言（移动端触摸目标）。

import { test, expect, type Page } from '@playwright/test'
import { up, isSpecConsoleNoise, gotoFixture } from './helpers'

test('anchor 移动端：coarse 下链接行最小高度 ≥44px（--oas-touch-target-min）', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true })
  const page = await ctx.newPage()
  try {
    await page.goto('/components/anchor.html', { waitUntil: 'domcontentloaded' })
    await up(page, 'oas-anchor')
    const r = await page.evaluate(() => {
      const root = document.querySelector('oas-anchor')!.shadowRoot!
      const css = (window as unknown as { __oasShadowStyleText: (root: ShadowRoot) => string }).__oasShadowStyleText(
        root,
      )
      const link = root.querySelector<HTMLElement>("[part='link']")!
      return {
        coarseRule: css.includes('@media (pointer: coarse)') && css.includes('--oas-touch-target-min'),
        linkMin: parseFloat(getComputedStyle(link).minHeight),
      }
    })
    expect(r.coarseRule, '样式表应有 coarse 触摸目标规则').toBe(true)
    expect(r.linkMin, '链接行 coarse 下最小高度 ≥44px').toBeGreaterThanOrEqual(44)
  } finally {
    await ctx.close()
  }
})

// —— 缺陷回归：anchor 墨水条在 hidden→visible 容器里首帧测量坍缩 ——
// 曾现缺陷：把 <oas-anchor> 挂进 display:none / 0 尺寸容器时，当前项 offsetWidth/offsetHeight
// 量到 0 被直接写进墨水条内联样式；容器转可见后若期间无 resize/scroll/active 变更，则没有
// 复测触发点 → 选中指示 width/height 停在 0（不可见）。
// 修复：量到 0 不写入（保留上一次有效值）+ 宿主尺寸 0→非 0 复测自愈（共享 measure-when-visible 助手）。
// 断言：隐藏容器挂载（A）转为可见后，墨水条尺寸与当前项/可见容器直接渲染（B）一致且 >0。
test('anchor 墨水条 hidden→visible：尺寸自愈，与可见容器直接渲染一致且 >0', async ({ page }) => {
  await page.goto('/components/anchor.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-anchor')
  const r = await page.evaluate(async () => {
    const raf = () => new Promise((res) => requestAnimationFrame(() => res(null)))
    const tick = (n: number) => new Promise((res) => setTimeout(res, n))
    const waitInkStable = async (ink: HTMLElement): Promise<void> => {
      const deadline = performance.now() + 2000
      let prev = ''
      while (performance.now() < deadline) {
        await raf()
        const r = ink.getBoundingClientRect()
        const key = `${r.width.toFixed(1)}x${r.height.toFixed(1)}@${r.top.toFixed(1)},${r.left.toFixed(1)}`
        if ((r.width > 0 || r.height > 0) && key === prev) return
        prev = key
      }
    }
    const items = JSON.stringify([
      { href: '#sec-1', title: '第一章' },
      { href: '#sec-2', title: '第二章' },
      { href: '#sec-3', title: '第三章' },
    ])
    const build = async (hidden: boolean, variant: string) => {
      const box = document.createElement('div')
      box.style.cssText = 'width:240px'
      if (hidden) box.style.display = 'none'
      document.body.appendChild(box)
      const anchor = document.createElement('oas-anchor') as HTMLElement
      anchor.setAttribute('variant', variant)
      anchor.setAttribute('items', items)
      anchor.setAttribute('active', '#sec-2')
      box.appendChild(anchor)
      await tick(60)
      if (hidden) box.style.display = ''
      await raf()
      await raf()
      const root = anchor.shadowRoot!
      const ink = root.querySelector<HTMLElement>('[part="ink"]')!
      await waitInkStable(ink)
      const active = [...root.querySelectorAll<HTMLElement>('[part="link"]')].find(
        (l) => l.getAttribute('aria-current') === 'true',
      )!
      const ir = ink.getBoundingClientRect()
      const ar = active.getBoundingClientRect()
      const out = {
        inkW: +ir.width.toFixed(2),
        inkH: +ir.height.toFixed(2),
        inkTop: +ir.top.toFixed(2),
        inkLeft: +ir.left.toFixed(2),
        linkW: +ar.width.toFixed(2),
        linkH: +ar.height.toFixed(2),
        linkTop: +ar.top.toFixed(2),
        inkDisplay: getComputedStyle(ink).display,
      }
      anchor.remove()
      box.remove()
      return out
    }
    const verticalHidden = await build(true, 'default')
    const verticalVisible = await build(false, 'default')
    const underlineHidden = await build(true, 'underline')
    const underlineVisible = await build(false, 'underline')
    return { verticalHidden, verticalVisible, underlineHidden, underlineVisible }
  })

  // 竖条（default）：高度随当前项，改前 hidden 挂载为 0
  expect(r.verticalHidden.inkDisplay, '竖条应可见').not.toBe('none')
  expect(r.verticalHidden.inkH, '竖条高 > 0（改前为 0 → RED）').toBe(28)
  expect(Math.abs(r.verticalHidden.inkH - r.verticalHidden.linkH), '竖条高应等于当前项高（±1px）').toBeLessThanOrEqual(
    1,
  )
  expect(
    Math.abs(r.verticalHidden.inkH - r.verticalVisible.inkH),
    '竖条高应与可见容器一致（±1px）',
  ).toBeLessThanOrEqual(1)
  expect(
    Math.abs(r.verticalHidden.inkTop - r.verticalHidden.linkTop),
    '竖条 top 应对齐当前项（±1px）',
  ).toBeLessThanOrEqual(1)

  // underline 横条：宽度随当前项，改前 hidden 挂载为 0
  expect(r.underlineHidden.inkDisplay, '下划线应可见').not.toBe('none')
  expect(r.underlineHidden.inkW, '下划线宽 > 0（改前为 0 → RED）').toBe(240)
  expect(
    Math.abs(r.underlineHidden.inkW - r.underlineHidden.linkW),
    '下划线宽应等于当前项宽（±1px）',
  ).toBeLessThanOrEqual(1)
  expect(
    Math.abs(r.underlineHidden.inkW - r.underlineVisible.inkW),
    '下划线宽应与可见容器一致（±1px）',
  ).toBeLessThanOrEqual(1)
})

// ===== 缺陷回归：点击目录项平滑滚动自取消（只滚几像素就停、高亮跳回上一节） =====
// 实证根因：update() 无条件 attachSpy→detachSpy 取消 scrollRafId 动画；setAttribute('active')
// 触发 update 即杀掉动画；window.scrollTo(0,y)/el.scrollTop 在页面 scroll-behavior:smooth 下
// 被转成原生平滑滚动且清零横向滚动；手算落点绕过 scroll-margin-top 被固定顶栏遮挡；断连清理
// 是一次性 onCleanup，二次断连泄漏监听。以下用例在真实浏览器里复现并固化修复。

/** 收集交互期 pageerror 与 console error（只断言 error 级，过滤共享噪音清单） */
function watchErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (msg) => {
    if (msg.type() === 'error' && !isSpecConsoleNoise(msg.text())) errors.push(msg.text())
  })
  return errors
}

async function cleanupFixture(page: Page): Promise<void> {
  await page
    .evaluate(() => {
      document.getElementById('anch-fix-root')?.remove()
      document.documentElement.style.scrollBehavior = ''
      document.documentElement.style.overflowX = ''
      document.body.style.overflowX = ''
      document.body.style.minWidth = ''
      window.scrollTo({ left: 0, top: 0, behavior: 'instant' as ScrollBehavior })
    })
    .catch(() => {})
}

interface ViewportFixOptions {
  smooth?: boolean
  anchorAttrs?: Record<string, string>
  sections?: number
  sectionHeight?: number
  scrollMarginTop?: number
  wide?: boolean
}

/** 视口滚动 fixture：固定顶栏 56px + 多节高 900px 章节（标题区块自带 scroll-margin-top 72px） */
async function mountViewportFixture(page: Page, opts: ViewportFixOptions = {}): Promise<void> {
  await page.evaluate((o) => {
    document.getElementById('anch-fix-root')?.remove()
    const n = o.sections ?? 6
    const h = o.sectionHeight ?? 900
    const mt = o.scrollMarginTop ?? 72
    document.documentElement.style.scrollBehavior = o.smooth ? 'smooth' : ''
    if (o.wide) {
      document.documentElement.style.overflowX = 'auto'
      document.body.style.overflowX = 'visible'
      document.body.style.minWidth = '3000px'
    }
    const root = document.createElement('div')
    root.id = 'anch-fix-root'
    root.style.cssText = `position:relative;z-index:2147483000;${o.wide ? 'width:3000px;' : ''}`
    const header = document.createElement('div')
    header.style.cssText =
      'position:fixed;left:0;right:0;top:0;height:56px;background:var(--oas-color-bg,#fff);z-index:10;border-bottom:1px solid #ddd;'
    root.appendChild(header)
    const items: Array<{ href: string; title: string }> = []
    for (let i = 1; i <= n; i++) {
      const sec = document.createElement('section')
      sec.id = `anch-fix-${i}`
      sec.style.cssText = `height:${h}px;box-sizing:border-box;scroll-margin-top:${mt}px;`
      const h2 = document.createElement('h2')
      h2.textContent = `章节 ${i}`
      h2.style.cssText = 'margin:0;padding-top:20px;'
      sec.appendChild(h2)
      root.appendChild(sec)
      items.push({ href: `#anch-fix-${i}`, title: `章节 ${i}` })
    }
    const dock = document.createElement('div')
    dock.style.cssText = 'position:fixed;top:80px;right:8px;width:150px;z-index:2147483001;'
    const anchor = document.createElement('oas-anchor')
    anchor.id = 'anch-fix-anchor'
    anchor.setAttribute('items', JSON.stringify(items))
    for (const [k, v] of Object.entries(o.anchorAttrs ?? {})) anchor.setAttribute(k, v)
    dock.appendChild(anchor)
    root.appendChild(dock)
    document.body.prepend(root)
    window.scrollTo({ left: 0, top: 0, behavior: 'instant' as ScrollBehavior })
    ;(window as unknown as { __anchChanges: unknown[] }).__anchChanges = []
    anchor.addEventListener('oas-change', (e) => {
      ;(window as unknown as { __anchChanges: Array<{ href: string }> }).__anchChanges.push((e as CustomEvent).detail)
    })
  }, opts)
  await page.waitForFunction(
    () => !!document.getElementById('anch-fix-anchor')?.shadowRoot?.querySelector('[part="link"]'),
  )
}

/** 容器滚动 fixture：容器自带 scroll-behavior:smooth + 有限高度 + target-offset=40 */
async function mountContainerFixture(page: Page): Promise<number> {
  const expected = await page.evaluate(() => {
    document.getElementById('anch-fix-root')?.remove()
    const root = document.createElement('div')
    root.id = 'anch-fix-root'
    root.style.cssText = 'position:relative;z-index:2147483000;padding:24px;'
    const sc = document.createElement('div')
    sc.id = 'anch-fix-sc'
    sc.style.cssText = 'height:320px;width:360px;overflow:auto;scroll-behavior:smooth;border:1px solid #ccc;'
    const items: Array<{ href: string; title: string }> = []
    for (let i = 1; i <= 5; i++) {
      const sec = document.createElement('section')
      sec.id = `anch-fix-c${i}`
      sec.style.cssText = 'height:600px;box-sizing:border-box;'
      sec.textContent = `容器章节 ${i}`
      sc.appendChild(sec)
      items.push({ href: `#anch-fix-c${i}`, title: `容器 ${i}` })
    }
    root.appendChild(sc)
    const dock = document.createElement('div')
    dock.style.cssText = 'position:fixed;top:80px;right:8px;width:150px;z-index:2147483001;'
    const anchor = document.createElement('oas-anchor')
    anchor.id = 'anch-fix-anchor'
    anchor.setAttribute('items', JSON.stringify(items))
    anchor.setAttribute('scroll-container', '#anch-fix-sc')
    anchor.setAttribute('target-offset', '40')
    dock.appendChild(anchor)
    root.appendChild(dock)
    document.body.prepend(root)
    const cRect = sc.getBoundingClientRect()
    const tRect = document.getElementById('anch-fix-c4')!.getBoundingClientRect()
    return tRect.top - cRect.top + sc.scrollTop - 40
  })
  await page.waitForFunction(
    () => !!document.getElementById('anch-fix-anchor')?.shadowRoot?.querySelector('[part="link"]'),
  )
  return expected
}

/** 真实鼠标点击目录项：取 shadow 内链接中心坐标后 page.mouse.click（避免 locator 自动滚动污染被测滚动状态） */
async function clickLink(page: Page, href: string): Promise<void> {
  const pt = await page.evaluate((h) => {
    const a = document.getElementById('anch-fix-anchor')!
    const link = a.shadowRoot!.querySelector<HTMLElement>(`[part="link"][href="${h}"]`)!
    const r = link.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  }, href)
  await page.mouse.click(pt.x, pt.y)
}

/** 等两帧让挂载期滚动事件排空后清空 oas-change 记录（只统计点击引发的变更） */
async function resetChanges(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await new Promise<void>((r) => requestAnimationFrame(() => r()))
    await new Promise<void>((r) => requestAnimationFrame(() => r()))
    ;(window as unknown as { __anchChanges: unknown[] }).__anchChanges = []
  })
}

async function readAnchorState(page: Page): Promise<{ active: string | null; current: string | null; hash: string }> {
  return page.evaluate(() => {
    const a = document.getElementById('anch-fix-anchor')!
    const cur =
      [...a.shadowRoot!.querySelectorAll('[part="link"]')]
        .find((l) => l.getAttribute('aria-current') === 'true')
        ?.getAttribute('href') ?? null
    return { active: a.getAttribute('active'), current: cur, hash: location.hash }
  })
}

async function readActive(page: Page): Promise<{ active: string | null; current: string | null }> {
  return page.evaluate(() => {
    const a = document.getElementById('anch-fix-anchor')!
    const cur =
      [...a.shadowRoot!.querySelectorAll('[part="link"]')]
        .find((l) => l.getAttribute('aria-current') === 'true')
        ?.getAttribute('href') ?? null
    return { active: a.getAttribute('active'), current: cur }
  })
}

test('anchor 点击远端目录项：平滑滚动按 scroll-margin-top 落位、高亮稳定不回跳、oas-change 只发一次', async ({
  page,
}) => {
  const errors = watchErrors(page)
  try {
    await page.goto('/components/anchor.html', { waitUntil: 'domcontentloaded' })
    await up(page, 'oas-anchor')
    await mountViewportFixture(page, { smooth: true })
    await resetChanges(page)
    const targetY = await page.evaluate(() => {
      const t = document.querySelector('#anch-fix-5')!
      return t.getBoundingClientRect().top + window.scrollY - 72
    })
    expect(targetY, '目标在首屏之外（需真实滚动）').toBeGreaterThan(await page.evaluate(() => window.innerHeight))
    await clickLink(page, '#anch-fix-5')
    await expect
      .poll(
        () => page.evaluate(() => Math.abs(document.querySelector('#anch-fix-5')!.getBoundingClientRect().top - 72)),
        { timeout: 10_000, intervals: [50] },
      )
      .toBeLessThanOrEqual(4)
    expect(
      Math.abs((await page.evaluate(() => window.scrollY)) - targetY),
      '实际滚动量应到达现算目标落点（±4px）',
    ).toBeLessThanOrEqual(4)
    await expect
      .poll(() => readAnchorState(page), { timeout: 5000, intervals: [50] })
      .toEqual({
        active: '#anch-fix-5',
        current: '#anch-fix-5',
        hash: '#anch-fix-5',
      })
    const changes = await page.evaluate(
      () => (window as unknown as { __anchChanges: Array<{ href: string }> }).__anchChanges,
    )
    expect(changes.map((c) => c.href)).toEqual(['#anch-fix-5'])
    // 落稳后再过 3 帧：高亮与滚动位置不回跳
    const settled = await page.evaluate(async () => {
      const y0 = window.scrollY
      for (let i = 0; i < 3; i++) await new Promise<void>((r) => requestAnimationFrame(() => r()))
      const a = document.getElementById('anch-fix-anchor')!
      const cur =
        [...a.shadowRoot!.querySelectorAll('[part="link"]')]
          .find((l) => l.getAttribute('aria-current') === 'true')
          ?.getAttribute('href') ?? null
      return {
        dy: Math.abs(window.scrollY - y0),
        active: a.getAttribute('active'),
        cur,
        top: document.querySelector('#anch-fix-5')!.getBoundingClientRect().top,
      }
    })
    expect(settled.dy).toBeLessThanOrEqual(1)
    expect(settled.active).toBe('#anch-fix-5')
    expect(settled.cur).toBe('#anch-fix-5')
    expect(Math.abs(settled.top - 72)).toBeLessThanOrEqual(4)
    // 再点另一个远端项（向上）：同样准确落位、高亮正确
    await clickLink(page, '#anch-fix-2')
    await expect
      .poll(
        () => page.evaluate(() => Math.abs(document.querySelector('#anch-fix-2')!.getBoundingClientRect().top - 72)),
        { timeout: 10_000, intervals: [50] },
      )
      .toBeLessThanOrEqual(4)
    await expect
      .poll(() => readAnchorState(page), { timeout: 5000, intervals: [50] })
      .toEqual({
        active: '#anch-fix-2',
        current: '#anch-fix-2',
        hash: '#anch-fix-2',
      })
    const changes2 = await page.evaluate(
      () => (window as unknown as { __anchChanges: Array<{ href: string }> }).__anchChanges,
    )
    expect(changes2.map((c) => c.href)).toEqual(['#anch-fix-5', '#anch-fix-2'])
    expect(errors).toEqual([])
  } finally {
    await cleanupFixture(page)
  }
})

test('anchor 平滑滚动途中改无关属性：不中断滚动、高亮不回跳', async ({ page }) => {
  const errors = watchErrors(page)
  try {
    await page.goto('/components/anchor.html', { waitUntil: 'domcontentloaded' })
    await up(page, 'oas-anchor')
    await mountViewportFixture(page, { smooth: true, anchorAttrs: { duration: '800' } })
    await resetChanges(page)
    const targetY = await page.evaluate(() => {
      const t = document.querySelector('#anch-fix-6')!
      return t.getBoundingClientRect().top + window.scrollY - 72
    })
    expect(targetY, '目标在首屏之外（需真实滚动）').toBeGreaterThan(await page.evaluate(() => window.innerHeight))
    await clickLink(page, '#anch-fix-6')
    // 动画途中连续改 size/variant/direction（observed 属性 → update → attachSpy）
    await page.evaluate(async () => {
      const a = document.getElementById('anch-fix-anchor')!
      const mods: Array<[string, string]> = [
        ['size', 'small'],
        ['variant', 'underline'],
        ['direction', 'vertical'],
      ]
      for (const [k, v] of mods) {
        await new Promise<void>((r) => requestAnimationFrame(() => r()))
        a.setAttribute(k, v)
      }
    })
    await expect
      .poll(
        () => page.evaluate(() => Math.abs(document.querySelector('#anch-fix-6')!.getBoundingClientRect().top - 72)),
        { timeout: 10_000, intervals: [50] },
      )
      .toBeLessThanOrEqual(4)
    expect(
      Math.abs((await page.evaluate(() => window.scrollY)) - targetY),
      '实际滚动量应到达现算目标落点（±4px）',
    ).toBeLessThanOrEqual(4)
    await expect
      .poll(() => readActive(page), { timeout: 5000, intervals: [50] })
      .toEqual({
        active: '#anch-fix-6',
        current: '#anch-fix-6',
      })
    const changes = await page.evaluate(
      () => (window as unknown as { __anchChanges: Array<{ href: string }> }).__anchChanges,
    )
    expect(changes.map((c) => c.href)).toEqual(['#anch-fix-6'])
    expect(errors).toEqual([])
  } finally {
    await cleanupFixture(page)
  }
})

test('anchor animation=false 在页面 smooth 下立即到位且不清零横向滚动', async ({ page }) => {
  const errors = watchErrors(page)
  try {
    await page.goto('/components/anchor.html', { waitUntil: 'domcontentloaded' })
    await up(page, 'oas-anchor')
    await mountViewportFixture(page, {
      smooth: true,
      wide: true,
      anchorAttrs: { animation: 'false' },
    })
    const pre = await page.evaluate(() => {
      window.scrollTo({ left: 120, top: 0, behavior: 'instant' as ScrollBehavior })
      return { sx: window.scrollX, sy: window.scrollY }
    })
    expect(pre.sx, '页面应可横向滚动以验证 scrollX 保留').toBeGreaterThanOrEqual(100)
    await clickLink(page, '#anch-fix-6')
    const after = await page.evaluate(async () => {
      const r0 = document.querySelector('#anch-fix-6')!.getBoundingClientRect().top
      await new Promise<void>((r) => requestAnimationFrame(() => r()))
      const r1 = document.querySelector('#anch-fix-6')!.getBoundingClientRect().top
      return {
        r0,
        r1,
        sx: window.scrollX,
        sy: window.scrollY,
        active: document.getElementById('anch-fix-anchor')!.getAttribute('active'),
      }
    })
    expect(Math.abs(after.r0 - 72), 'animation=false 应同步到位（不经历 CSS 平滑慢爬）').toBeLessThanOrEqual(4)
    expect(Math.abs(after.r1 - 72)).toBeLessThanOrEqual(4)
    expect(Math.abs(after.sx - pre.sx), '横向滚动位置不被清零').toBeLessThanOrEqual(1)
    expect(after.active).toBe('#anch-fix-6')
    expect(after.sy).toBeGreaterThan(2000)
    expect(errors).toEqual([])
  } finally {
    await cleanupFixture(page)
  }
})

test('anchor 平滑滚动中用户滚轮打断：不再拉往原终点且高亮恢复随视口', async ({ page }) => {
  const errors = watchErrors(page)
  try {
    await page.goto('/components/anchor.html', { waitUntil: 'domcontentloaded' })
    await up(page, 'oas-anchor')
    await mountViewportFixture(page, { smooth: true, anchorAttrs: { duration: '1200' } })
    const targetY = await page.evaluate(() => {
      const target = document.querySelector('#anch-fix-6')!
      return target.getBoundingClientRect().top + window.scrollY - 72
    })
    expect(targetY, '目标在首屏之外（需真实滚动）').toBeGreaterThan(await page.evaluate(() => window.innerHeight))
    await clickLink(page, '#anch-fix-6')
    await expect
      .poll(() => page.evaluate((t) => window.scrollY > t * 0.1 && window.scrollY < t * 0.7, targetY), {
        timeout: 5000,
        intervals: [16],
      })
      .toBe(true)
    const interrupted = await page.evaluate(async () => {
      const yBefore = window.scrollY
      window.dispatchEvent(new WheelEvent('wheel', { deltaY: 240, cancelable: true }))
      const yJustAfter = window.scrollY
      for (let i = 0; i < 4; i++) await new Promise<void>((r) => requestAnimationFrame(() => r()))
      return { yBefore, yJustAfter, yAfter: window.scrollY }
    })
    expect(Math.abs(interrupted.yAfter - interrupted.yJustAfter), '打断后组件不再继续拉动滚动').toBeLessThanOrEqual(3)
    expect(interrupted.yAfter).toBeLessThan(targetY * 0.8)
    // 手动滚到第 2 节内容顶：高亮恢复按当前视口计算
    await page.evaluate(() => {
      const target = document.querySelector('#anch-fix-2')!
      const contentTop = target.getBoundingClientRect().top + window.scrollY
      window.scrollTo({ top: contentTop, behavior: 'instant' as ScrollBehavior })
    })
    await expect
      .poll(() => readActive(page), { timeout: 5000, intervals: [50] })
      .toEqual({
        active: '#anch-fix-2',
        current: '#anch-fix-2',
      })
    expect(errors).toEqual([])
  } finally {
    await cleanupFixture(page)
  }
})

test('anchor 容器 scroll-behavior smooth：容器内平滑到位、高亮稳定、外部 active 可控', async ({ page }) => {
  const errors = watchErrors(page)
  try {
    await page.goto('/components/anchor.html', { waitUntil: 'domcontentloaded' })
    await up(page, 'oas-anchor')
    const expected = await mountContainerFixture(page)
    expect(expected).toBeGreaterThan(1000)
    await clickLink(page, '#anch-fix-c4')
    await expect
      .poll(
        () =>
          page.evaluate((e) => {
            const sc = document.getElementById('anch-fix-sc')!
            return Math.abs(sc.scrollTop - e)
          }, expected),
        { timeout: 8000, intervals: [50] },
      )
      .toBeLessThanOrEqual(2)
    await expect
      .poll(() => readActive(page), { timeout: 5000, intervals: [50] })
      .toEqual({
        active: '#anch-fix-c4',
        current: '#anch-fix-c4',
      })
    const stable = await page.evaluate(async () => {
      const sc = document.getElementById('anch-fix-sc')!
      const top0 = sc.scrollTop
      for (let i = 0; i < 3; i++) await new Promise<void>((r) => requestAnimationFrame(() => r()))
      const a = document.getElementById('anch-fix-anchor')!
      const cur =
        [...a.shadowRoot!.querySelectorAll('[part="link"]')]
          .find((l) => l.getAttribute('aria-current') === 'true')
          ?.getAttribute('href') ?? null
      return { delta: Math.abs(sc.scrollTop - top0), cur }
    })
    expect(stable.delta).toBeLessThanOrEqual(1)
    expect(stable.cur).toBe('#anch-fix-c4')
    // 外部受控 active 立即生效
    const ctrl = await page.evaluate(() => {
      const a = document.getElementById('anch-fix-anchor')!
      a.setAttribute('active', '#anch-fix-c2')
      const cur =
        [...a.shadowRoot!.querySelectorAll('[part="link"]')]
          .find((l) => l.getAttribute('aria-current') === 'true')
          ?.getAttribute('href') ?? null
      return { active: a.getAttribute('active'), cur }
    })
    expect(ctrl).toEqual({ active: '#anch-fix-c2', cur: '#anch-fix-c2' })
    expect(errors).toEqual([])
  } finally {
    await cleanupFixture(page)
  }
})

// ===== 文档页滚动 demo 可滚性护栏 =====
// 历次缺陷：多个 demo 滚动容器内容高度不足（scrollHeight === clientHeight），滚动监听与点击定位演示
// 形同虚设——点击「第二章」位移为 0，target-offset 虚线对齐 / block=center / animation=false 无法演示，
// 手动滚动也触发不了高亮切换。以下用例锁定文档页 demo 容器的可滚余量与真实点击落点；断言一律用
// 语义差值（实测几何 vs 配置偏移 / 实测 scroll-margin-top），不写死本机像素绝对位置。

/** 按 scroll-container 选择器定位 demo 锚点：返回 active 属性与 aria-current 链接 href */
async function demoAnchorState(
  page: Page,
  containerSel: string,
): Promise<{ active: string | null; current: string | null }> {
  return page.evaluate((sel) => {
    const a = [...document.querySelectorAll('oas-anchor')].find((el) => el.getAttribute('scroll-container') === sel)
    if (!a) return { active: null, current: null }
    const cur = [...a.shadowRoot!.querySelectorAll('[part="link"]')].find(
      (l) => l.getAttribute('aria-current') === 'true',
    )
    return { active: a.getAttribute('active'), current: cur?.getAttribute('href') ?? null }
  }, containerSel)
}

/** 真实鼠标点击 demo 锚点项：先把锚点滚进视口，再取 shadow 内链接中心坐标派发真实鼠标事件 */
async function clickDemoLink(page: Page, containerSel: string, href: string): Promise<void> {
  await page.evaluate(
    ({ sel, h }) => {
      const a = [...document.querySelectorAll('oas-anchor')].find((el) => el.getAttribute('scroll-container') === sel)
      const link = a?.shadowRoot?.querySelector<HTMLElement>(`[part="link"][href="${h}"]`)
      if (!link) throw new Error(`demo link missing: ${sel} ${h}`)
      link.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior })
    },
    { sel: containerSel, h: href },
  )
  const pt = await page.evaluate(
    ({ sel, h }) => {
      const a = [...document.querySelectorAll('oas-anchor')].find((el) => el.getAttribute('scroll-container') === sel)!
      const r = a.shadowRoot!.querySelector(`[part="link"][href="${h}"]`)!.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    },
    { sel: containerSel, h: href },
  )
  await page.mouse.click(pt.x, pt.y)
}

/** demo 目标几何：相对容器顶的落点、居中偏差、滚动位置与底部余量 */
async function demoGeometry(page: Page, containerSel: string, targetSel: string) {
  return page.evaluate(
    ({ c, t }) => {
      const sc = document.querySelector(c)!
      const el = document.querySelector(t)!
      const cr = sc.getBoundingClientRect()
      const er = el.getBoundingClientRect()
      return {
        scrollTop: sc.scrollTop,
        maxScroll: sc.scrollHeight - sc.clientHeight,
        relTop: er.top - cr.top,
        centerDiff: er.top - cr.top + er.height / 2 - cr.height / 2,
      }
    },
    { c: containerSel, t: targetSel },
  )
}

/** start 落点语义期望：显式 target-offset 时即其值；否则取 max(offset, 目标 computed scroll-margin-top) */
async function expectedStartRel(page: Page, containerSel: string, targetSel: string): Promise<number> {
  return page.evaluate(
    ({ c, t }) => {
      const a = [...document.querySelectorAll('oas-anchor')].find((el) => el.getAttribute('scroll-container') === c)!
      const offset = Number(a.getAttribute('offset') ?? 0) || 0
      const margin = parseFloat(getComputedStyle(document.querySelector(t)!).scrollMarginTop) || 0
      return Math.max(offset, margin)
    },
    { c: containerSel, t: targetSel },
  )
}

/** 等容器 scrollTop 连续 3 次采样不变（平滑滚动真正落稳，避免在末段几像素内提前断言） */
async function waitScrollQuiet(page: Page, containerSel: string): Promise<void> {
  await page.waitForFunction(
    (sel) => {
      const sc = document.querySelector(sel)
      if (!sc) return false
      const w = window as unknown as { __oasAnchorQuiet?: Map<string, { y: number; n: number }> }
      const store = (w.__oasAnchorQuiet ??= new Map())
      const st = store.get(sel) ?? { y: Number.NaN, n: 0 }
      if (Math.abs(sc.scrollTop - st.y) < 0.5) st.n++
      else {
        st.y = sc.scrollTop
        st.n = 0
      }
      store.set(sel, st)
      return st.n >= 3
    },
    containerSel,
    { polling: 50, timeout: 10_000 },
  )
}

test('anchor 文档页滚动 demo：全部 scroll-container 容器均具备真实可滚余量', async ({ page }) => {
  await page.goto('/components/anchor.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-anchor')
  const containers = await page.evaluate(() => {
    const selectors = [
      ...new Set(
        [...document.querySelectorAll('oas-anchor')]
          .map((a) => a.getAttribute('scroll-container'))
          .filter((s): s is string => !!s),
      ),
    ]
    return selectors.map((sel) => {
      const el = document.querySelector(sel)
      return { sel, exists: !!el, maxScroll: el ? el.scrollHeight - el.clientHeight : 0 }
    })
  })
  expect(containers.length, '应收集到全部 demo 滚动容器选择器（防选择器失效空集假绿）').toBeGreaterThanOrEqual(12)
  const notScrollable = containers.filter((c) => !c.exists || c.maxScroll <= 0)
  expect(
    notScrollable,
    `以下 demo 容器不可滚（不存在或 scrollHeight <= clientHeight）：${JSON.stringify(notScrollable)}`,
  ).toEqual([])
})

test('anchor 文档页落点 demo：真实点击非首项后滚动位移、落点几何与高亮符合契约', async ({ page }) => {
  const errors = watchErrors(page)
  let base = ''
  try {
    await page.goto('/components/anchor.html', { waitUntil: 'domcontentloaded' })
    await up(page, 'oas-anchor')
    base = await page.evaluate(() => location.pathname + location.search)

    // 1) target-offset=80（显式配置覆盖 scroll-margin-top）：目标顶落在容器顶下方 80px
    await clickDemoLink(page, '#anchor-sc-5', '#anchor-sec-l2')
    await expect
      .poll(
        async () => {
          const g = await demoGeometry(page, '#anchor-sc-5', '#anchor-sec-l2')
          return Math.abs(g.relTop - 80)
        },
        { timeout: 10_000, intervals: [50] },
      )
      .toBeLessThanOrEqual(4)
    await waitScrollQuiet(page, '#anchor-sc-5')
    const g5 = await demoGeometry(page, '#anchor-sc-5', '#anchor-sec-l2')
    expect(Math.abs(g5.relTop - 80), 'target-offset=80 落点最终几何（±4px）').toBeLessThanOrEqual(4)
    expect(g5.scrollTop, '点击后应有明显滚动位移（非 0 位移假绿）').toBeGreaterThan(50)
    expect(g5.maxScroll - g5.scrollTop, '目标未被容器底部 clamp（需保留余量）').toBeGreaterThan(40)
    await expect
      .poll(() => demoAnchorState(page, '#anchor-sc-5'), { timeout: 5_000, intervals: [50] })
      .toEqual({ active: '#anchor-sec-l2', current: '#anchor-sec-l2' })
    // 落稳 3 帧：位置与高亮不回跳
    const stable5 = await page.evaluate(async () => {
      const sc = document.getElementById('anchor-sc-5')!
      const a = [...document.querySelectorAll('oas-anchor')].find(
        (el) => el.getAttribute('scroll-container') === '#anchor-sc-5',
      )!
      const top0 = sc.scrollTop
      for (let i = 0; i < 3; i++) await new Promise<void>((r) => requestAnimationFrame(() => r()))
      const cur = [...a.shadowRoot!.querySelectorAll('[part="link"]')].find(
        (l) => l.getAttribute('aria-current') === 'true',
      )
      return { delta: Math.abs(sc.scrollTop - top0), current: cur?.getAttribute('href') ?? null }
    })
    expect(stable5.delta).toBeLessThanOrEqual(1)
    expect(stable5.current).toBe('#anchor-sec-l2')

    // 2) block=center：目标垂直居中于容器（中心偏差 ≤ 4px）
    await clickDemoLink(page, '#anchor-sc-6', '#anchor-sec-m2')
    await expect
      .poll(
        async () => {
          const g = await demoGeometry(page, '#anchor-sc-6', '#anchor-sec-m2')
          return Math.abs(g.centerDiff)
        },
        { timeout: 10_000, intervals: [50] },
      )
      .toBeLessThanOrEqual(4)
    await waitScrollQuiet(page, '#anchor-sc-6')
    const g6 = await demoGeometry(page, '#anchor-sc-6', '#anchor-sec-m2')
    expect(Math.abs(g6.centerDiff), 'block=center 居中偏差最终几何（±4px）').toBeLessThanOrEqual(4)
    expect(g6.scrollTop).toBeGreaterThan(50)
    expect(g6.maxScroll - g6.scrollTop).toBeGreaterThan(40)
    await expect
      .poll(() => demoAnchorState(page, '#anchor-sc-6'), { timeout: 5_000, intervals: [50] })
      .toEqual({ active: '#anchor-sec-m2', current: '#anchor-sec-m2' })

    // 3) animation=false：点击后极短帧内立即到位（无平滑慢爬）
    const expectRel7 = await expectedStartRel(page, '#anchor-sc-7', '#anchor-sec-i2')
    await clickDemoLink(page, '#anchor-sc-7', '#anchor-sec-i2')
    const g7 = await demoGeometry(page, '#anchor-sc-7', '#anchor-sec-i2')
    expect(Math.abs(g7.relTop - expectRel7), 'animation=false 点击后应立即落在 start 落点（±4px）').toBeLessThanOrEqual(
      4,
    )
    expect(g7.scrollTop, 'animation=false 应有明显滚动位移').toBeGreaterThan(50)
    expect(g7.maxScroll - g7.scrollTop).toBeGreaterThan(40)
    await expect
      .poll(() => demoAnchorState(page, '#anchor-sc-7'), { timeout: 5_000, intervals: [50] })
      .toEqual({ active: '#anchor-sec-i2', current: '#anchor-sec-i2' })

    // 4) 基础多章节：点击第 3 项落位并高亮，再点回第 1 项回顶并恢复高亮
    const expectRel1 = await expectedStartRel(page, '#anchor-sc-1', '#anchor-sec-3')
    await clickDemoLink(page, '#anchor-sc-1', '#anchor-sec-3')
    await expect
      .poll(
        async () => {
          const g = await demoGeometry(page, '#anchor-sc-1', '#anchor-sec-3')
          return Math.abs(g.relTop - expectRel1)
        },
        { timeout: 10_000, intervals: [50] },
      )
      .toBeLessThanOrEqual(4)
    await waitScrollQuiet(page, '#anchor-sc-1')
    const g1 = await demoGeometry(page, '#anchor-sc-1', '#anchor-sec-3')
    expect(Math.abs(g1.relTop - expectRel1), 'start 落点最终几何（±4px）').toBeLessThanOrEqual(4)
    expect(g1.scrollTop).toBeGreaterThan(50)
    expect(g1.maxScroll - g1.scrollTop).toBeGreaterThan(40)
    await expect
      .poll(() => demoAnchorState(page, '#anchor-sc-1'), { timeout: 5_000, intervals: [50] })
      .toEqual({ active: '#anchor-sec-3', current: '#anchor-sec-3' })
    await clickDemoLink(page, '#anchor-sc-1', '#anchor-sec-1')
    await expect
      .poll(async () => (await demoGeometry(page, '#anchor-sc-1', '#anchor-sec-1')).scrollTop, {
        timeout: 10_000,
        intervals: [50],
      })
      .toBeLessThanOrEqual(1)
    await waitScrollQuiet(page, '#anchor-sc-1')
    await expect
      .poll(() => demoAnchorState(page, '#anchor-sc-1'), { timeout: 5_000, intervals: [50] })
      .toEqual({ active: '#anchor-sec-1', current: '#anchor-sec-1' })

    // 5) 子元素声明式通道：点击第 2 项落位并高亮
    const expectRelChild = await expectedStartRel(page, '#anchor-sc-child', '#anchor-child-2')
    await clickDemoLink(page, '#anchor-sc-child', '#anchor-child-2')
    await expect
      .poll(
        async () => {
          const g = await demoGeometry(page, '#anchor-sc-child', '#anchor-child-2')
          return Math.abs(g.relTop - expectRelChild)
        },
        { timeout: 10_000, intervals: [50] },
      )
      .toBeLessThanOrEqual(4)
    await waitScrollQuiet(page, '#anchor-sc-child')
    const gc = await demoGeometry(page, '#anchor-sc-child', '#anchor-child-2')
    expect(Math.abs(gc.relTop - expectRelChild), '子元素通道 start 落点最终几何（±4px）').toBeLessThanOrEqual(4)
    expect(gc.scrollTop).toBeGreaterThan(50)
    expect(gc.maxScroll - gc.scrollTop).toBeGreaterThan(40)
    await expect
      .poll(() => demoAnchorState(page, '#anchor-sc-child'), { timeout: 5_000, intervals: [50] })
      .toEqual({ active: '#anchor-child-2', current: '#anchor-child-2' })
    expect(errors).toEqual([])
  } finally {
    await page.evaluate((b) => history.replaceState(null, '', b), base).catch(() => {})
  }
})

test('anchor 文档页受控与手动滚动 demo：受控 active 可控，真实滚动恢复 spy 并按 offset/bounds 切换', async ({
  page,
}) => {
  const errors = watchErrors(page)
  let base = ''
  try {
    await page.goto('/components/anchor.html', { waitUntil: 'domcontentloaded' })
    await up(page, 'oas-anchor')
    base = await page.evaluate(() => location.pathname + location.search)

    /** 真实鼠标点击带指定文案的 oas-button（先滚进视口再取宿主中心坐标） */
    const clickButton = async (text: string): Promise<void> => {
      const pt = await page.evaluate((t) => {
        const btn = [...document.querySelectorAll('oas-button')].find((el) => (el.textContent ?? '').trim() === t)!
        btn.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior })
        const r = btn.getBoundingClientRect()
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
      }, text)
      await page.mouse.click(pt.x, pt.y)
    }
    const ctrlState = () =>
      page.evaluate(() => {
        const a = document.getElementById('anchor-ctrl')!
        const cur = [...a.shadowRoot!.querySelectorAll('[part="link"]')].find(
          (l) => l.getAttribute('aria-current') === 'true',
        )
        return { active: a.getAttribute('active'), current: cur?.getAttribute('href') ?? null }
      })

    // 受控 #anchor-ctrl：外部按钮设置 / 清除 active
    await clickButton('高亮第二章')
    await expect.poll(ctrlState, { timeout: 5_000, intervals: [50] }).toEqual({
      active: '#anchor-sec-c2',
      current: '#anchor-sec-c2',
    })
    await clickButton('清除高亮')
    await expect.poll(ctrlState, { timeout: 5_000, intervals: [50] }).toEqual({ active: null, current: null })

    // 手动滚动容器使第二章顶越过检测线（offset 0 + bounds 5）→ scroll spy 恢复接管高亮
    const ctrlScroll = await page.evaluate(() => {
      const sc = document.getElementById('anchor-sc-ctrl')!
      const el = document.querySelector('#anchor-sec-c2')!
      const contentTop = el.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop
      sc.scrollTop = contentTop + 15
      return { scrollTop: sc.scrollTop, maxScroll: sc.scrollHeight - sc.clientHeight }
    })
    expect(ctrlScroll.scrollTop, '受控 demo 容器应能真实滚到第二章检测线以上').toBeGreaterThan(50)
    expect(ctrlScroll.scrollTop).toBeLessThanOrEqual(ctrlScroll.maxScroll)
    await expect.poll(ctrlState, { timeout: 5_000, intervals: [50] }).toEqual({
      active: '#anchor-sec-c2',
      current: '#anchor-sec-c2',
    })

    // #anchor-sc-2（offset=80）：检测线 = offset + 默认 bounds 5 = 85
    const line2 = await page.evaluate(() => {
      const a = [...document.querySelectorAll('oas-anchor')].find(
        (el) => el.getAttribute('scroll-container') === '#anchor-sc-2',
      )!
      return (Number(a.getAttribute('offset') ?? 0) || 0) + (Number(a.getAttribute('bounds') ?? 5) || 5)
    })
    expect(line2, 'offset=80 demo 检测线应为 85（offset + 默认 bounds）').toBe(85)
    const scrollSc2To = (relTop: number) =>
      page.evaluate((rel) => {
        const sc = document.getElementById('anchor-sc-2')!
        const el = document.querySelector('#anchor-sec-5')!
        const contentTop = el.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop
        sc.scrollTop = contentTop - rel
        return { scrollTop: sc.scrollTop, maxScroll: sc.scrollHeight - sc.clientHeight }
      }, relTop)
    const inside2 = await scrollSc2To(line2 - 10)
    expect(inside2.scrollTop).toBeGreaterThan(50)
    expect(inside2.scrollTop).toBeLessThanOrEqual(inside2.maxScroll)
    await expect
      .poll(() => demoAnchorState(page, '#anchor-sc-2'), { timeout: 5_000, intervals: [50] })
      .toEqual({ active: '#anchor-sec-5', current: '#anchor-sec-5' })
    const outside2 = await scrollSc2To(line2 + 10)
    expect(outside2.scrollTop).toBeLessThanOrEqual(outside2.maxScroll)
    await expect
      .poll(() => demoAnchorState(page, '#anchor-sc-2'), { timeout: 5_000, intervals: [50] })
      .toEqual({ active: '#anchor-sec-4', current: '#anchor-sec-4' })

    // #anchor-sc-3（bounds=40，offset 缺省 0）：检测线 = 0 + 40 = 40
    const line3 = await page.evaluate(() => {
      const a = [...document.querySelectorAll('oas-anchor')].find(
        (el) => el.getAttribute('scroll-container') === '#anchor-sc-3',
      )!
      return (Number(a.getAttribute('offset') ?? 0) || 0) + (Number(a.getAttribute('bounds') ?? 5) || 5)
    })
    expect(line3, 'bounds=40 demo 检测线应为 40（缺省 offset 0 + bounds）').toBe(40)
    const scrollSc3To = (relTop: number) =>
      page.evaluate((rel) => {
        const sc = document.getElementById('anchor-sc-3')!
        const el = document.querySelector('#anchor-sec-b2')!
        const contentTop = el.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop
        sc.scrollTop = contentTop - rel
        return { scrollTop: sc.scrollTop, maxScroll: sc.scrollHeight - sc.clientHeight }
      }, relTop)
    const inside3 = await scrollSc3To(line3 - 10)
    expect(inside3.scrollTop).toBeGreaterThan(50)
    expect(inside3.scrollTop).toBeLessThanOrEqual(inside3.maxScroll)
    await expect
      .poll(() => demoAnchorState(page, '#anchor-sc-3'), { timeout: 5_000, intervals: [50] })
      .toEqual({ active: '#anchor-sec-b2', current: '#anchor-sec-b2' })
    const outside3 = await scrollSc3To(line3 + 10)
    expect(outside3.scrollTop).toBeLessThanOrEqual(outside3.maxScroll)
    await expect
      .poll(() => demoAnchorState(page, '#anchor-sc-3'), { timeout: 5_000, intervals: [50] })
      .toEqual({ active: '#anchor-sec-b1', current: '#anchor-sec-b1' })
    expect(errors).toEqual([])
  } finally {
    await page.evaluate((b) => history.replaceState(null, '', b), base).catch(() => {})
  }
})

// —— 缺陷回归：常规模式键盘聚焦时 focus-visible 焦点环不可见 ——
// 根因：--oas-focus-ring 是 box-shadow 阴影值（0 0 0 2px …），写进 outline 会被浏览器当非法声明
// 整条丢弃 → 常规模式聚焦 outlineStyle 为 none 且无阴影，看不到焦点环。修复：焦点环走 box-shadow，
// 强制色下回退系统色实线 outline（WCAG 2.4.7）。断言用真键盘 Tab 建立键盘输入模态后读计算样式。
test('anchor 键盘聚焦：focus-visible 焦点环可见（box-shadow 环），强制色下回退实线 outline', async ({
  page,
  browserName,
}) => {
  const errors = watchErrors(page)
  const shotsDir = process.env.ANCHOR_FOCUS_SHOTS
  try {
    await gotoFixture(page, {
      body: `<div style="padding:24px;width:220px"><oas-anchor items='[{"href":"#s1","title":"第一章"},{"href":"#s2","title":"第二章"}]'></oas-anchor></div>`,
      waitFor: ['oas-anchor'],
    })
    await up(page, 'oas-anchor')
    // 先按 Tab 建立键盘输入模态并尝试 Tab 到达；WebKit 默认 Tab 策略只走文本输入控件（跳过链接），
    // 未到达时再 Tab 一次确保键盘模态后程序聚焦链接——下方仍严格断言 :focus-visible 命中
    await page.mouse.click(4, 4)
    let reached = false
    for (let i = 0; i < 12 && !reached; i++) {
      await page.keyboard.press('Tab')
      reached = await page.evaluate(() => {
        const host = document.querySelector('oas-anchor')
        const link = host?.shadowRoot?.activeElement as HTMLElement | null
        return !!link && link.getAttribute('part') === 'link'
      })
    }
    if (!reached) {
      await page.keyboard.press('Tab')
      await page.evaluate(() => {
        document.querySelector('oas-anchor')?.shadowRoot?.querySelector<HTMLElement>('[part="link"]')?.focus()
      })
    }

    const readFocus = () =>
      page.evaluate(() => {
        const host = document.querySelector('oas-anchor')!
        const root = host.shadowRoot!
        const link = root.activeElement as HTMLElement | null
        if (!link) return null
        const cs = getComputedStyle(link)
        const css = (window as unknown as { __oasShadowStyleText: (r: ShadowRoot) => string }).__oasShadowStyleText(
          root,
        )
        const r = link.getBoundingClientRect()
        return {
          focusVisible: link.matches(':focus-visible'),
          boxShadow: cs.boxShadow,
          outlineStyle: cs.outlineStyle,
          outlineWidth: cs.outlineWidth,
          borderRadius: cs.borderRadius,
          css,
          rect: { x: r.left, y: r.top, width: r.width, height: r.height },
        }
      })

    const light = (await readFocus())!
    expect(light.focusVisible, '真实 Tab 聚焦应命中 :focus-visible（防非键盘模态误判）').toBe(true)
    // 样式表口径：焦点环走 box-shadow 环，不再把阴影值塞给 outline
    expect(light.css).toContain('box-shadow: var(--oas-focus-ring)')
    expect(light.css).not.toMatch(/outline:\s*var\(--oas-focus-ring\)/)
    expect(light.css, '强制色下保留系统色实线 outline 兜底').toContain('outline: 1px solid CanvasText')
    // 计算样式口径：常规模式聚焦时确有可见阴影环（非 none、非透明空阴影，含 2px 扩散）
    expect(light.boxShadow, '聚焦链接计算样式应有 box-shadow 焦点环').not.toBe('none')
    expect(light.boxShadow).not.toMatch(/transparent|rgba\(0, 0, 0, 0\)/)
    expect(light.boxShadow).toMatch(/0(?:px)?\s+0(?:px)?\s+0(?:px)?\s+2px/)
    expect(light.borderRadius, '链接有圆角（阴影环跟随圆角贴合）').not.toBe('0px')
    if (shotsDir) {
      // 截图聚焦链接周边（含 2px 焦点环与圆角）
      const { x, y, width, height } = light.rect
      await page.screenshot({
        path: `${shotsDir}/anchor-focus-light-${browserName}.png`,
        clip: { x: Math.max(0, x - 12), y: Math.max(0, y - 12), width: width + 24, height: height + 24 },
      })
    }

    // 暗色主题：token 换暗色变体后焦点环仍可见
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'))
    const dark = (await readFocus())!
    expect(dark.focusVisible).toBe(true)
    expect(dark.boxShadow, '暗色下聚焦同样有 box-shadow 焦点环').not.toBe('none')
    expect(dark.boxShadow).not.toMatch(/transparent|rgba\(0, 0, 0, 0\)/)
    if (shotsDir) {
      const { x, y, width, height } = dark.rect
      await page.screenshot({
        path: `${shotsDir}/anchor-focus-dark-${browserName}.png`,
        clip: { x: Math.max(0, x - 12), y: Math.max(0, y - 12), width: width + 24, height: height + 24 },
      })
    }

    // 强制色模式：box-shadow 被 UA 弃用，回退系统色实线 outline（仅 Chromium 支持 emulateMedia 模拟）
    if (browserName === 'chromium') {
      await page.emulateMedia({ forcedColors: 'active' })
      const forced = (await readFocus())!
      expect(forced.outlineStyle, '强制色下焦点环回退实线 outline').toBe('solid')
      expect(forced.outlineWidth, '强制色下 outline 宽度非 0').not.toBe('0px')
      expect(forced.boxShadow, '强制色下阴影被 UA 弃用').toBe('none')
    }
    expect(errors).toEqual([])
  } finally {
    if (browserName === 'chromium') await page.emulateMedia({ forcedColors: null }).catch(() => {})
  }
})
