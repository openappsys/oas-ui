// 复核回归：anchor——历史缺陷固化断言（移动端触摸目标）。

import { test, expect, type Page } from '@playwright/test'
import { up, isSpecConsoleNoise } from './helpers'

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
