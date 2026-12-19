// 复核回归：time-picker——历史缺陷固化断言。

import { test, expect } from '@playwright/test'
import { up } from './helpers'

// 遗留流程套件：time-picker 面板 portal 缺省开启后，本套件维持原位路径覆盖
// （面板驻留组件 shadow，shadow 作用域查询才成立）。portal 流由各组件 portal 专属回归覆盖
// （对齐 select / select-portal 先例）。动态创建的实例也纳入：document 级 MutationObserver
// 在节点插入瞬间打上 portal="off"。
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const patch = (root: ParentNode) => {
      root.querySelectorAll?.('oas-time-picker').forEach((el) => el.setAttribute('portal', 'off'))
    }
    const obs = new MutationObserver((muts) => {
      for (const m of muts) {
        for (const n of m.addedNodes) {
          if (n instanceof Element && n.localName === 'oas-time-picker') n.setAttribute('portal', 'off')
          if (n instanceof Element) patch(n)
        }
      }
    })
    obs.observe(document, { childList: true, subtree: true })
    patch(document)
  })
})

// 移动端专项：bottom-sheet 底部抽屉承载（data-mobile-sheet 标记 + sheet open + dropdown 静态化 + oas-close 同步收起）
test('time-picker 移动端：底部抽屉贴视口底展开 + 时间列可交互 + 点遮罩同步收起', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true })
  const page = await ctx.newPage()
  try {
    await page.goto('/components/time-picker.html', { waitUntil: 'domcontentloaded' })
    await up(page, 'oas-time-picker')
    const host = page.locator('oas-time-picker').first()
    await expect(host).toHaveAttribute('data-mobile-sheet', '')
    await host.locator('[part="trigger"]').click()
    await page.waitForFunction(
      () => {
        const root = document.querySelector('oas-time-picker')!.shadowRoot!
        return root.querySelector('[part="dropdown"]')!.classList.contains('open')
      },
      null,
      { timeout: 5000 },
    )
    // 等底部抽屉升起动画真正落定后再量几何，避免量到动画中途或起步前窗口：
    // 合成器加速的 transform 过渡在起步提交前，主线程几何可能先暴露目标态（bottom ≈ vh），
    // 只看「贴底 <1px」会提前放行、随后在 evaluate 采到起步帧（bottom - vh ≈ 面板全高）。
    // 优先以「观测到 running 后静息」为准；若首次采样往返晚于过渡时长（错过 running），
    // 则以「已过完整过渡窗口 + 连续 2 次采样稳定贴底」兜底收敛，既不提前放行也不死等。
    const sheetPollStart = Date.now()
    let sawSheetRunning = false
    let sheetStableCount = 0
    await expect
      .poll(
        async () => {
          const s = await host.evaluate((el) => {
            const sheet = el.shadowRoot!.querySelector('oas-bottom-sheet') as HTMLElement
            const panel = sheet.shadowRoot!.querySelector('.sheet') as HTMLElement
            const cs = getComputedStyle(panel)
            const running = panel.getAnimations().some((a) => a.playState === 'running' || a.pending)
            const toMs = (v: string): number => {
              const n = Number.parseFloat(v)
              if (!Number.isFinite(n) || n <= 0) return 0
              return v.trim().endsWith('ms') ? n : n * 1000
            }
            const durations = cs.transitionDuration.split(',').map(toMs)
            const delays = cs.transitionDelay.split(',').map(toMs)
            const durationMs = Math.max(0, ...durations.map((d, i) => d + (delays[i] ?? delays[0] ?? 0)))
            const rect = panel.getBoundingClientRect()
            return {
              open: sheet.hasAttribute('open'),
              running,
              durationMs,
              height: rect.height,
              identity: cs.transform === 'none' || cs.transform === 'matrix(1, 0, 0, 1, 0, 0)',
              bottomGap: Math.abs(rect.bottom - window.innerHeight),
            }
          })
          if (s.running) sawSheetRunning = true
          const atTarget = s.open && !s.running && s.height > 0 && s.identity && s.bottomGap < 1
          if (!atTarget) {
            sheetStableCount = 0
            return false
          }
          sheetStableCount++
          return (
            sawSheetRunning ||
            s.durationMs <= 0 ||
            (Date.now() - sheetPollStart >= s.durationMs && sheetStableCount >= 2)
          )
        },
        { timeout: 5000, intervals: [16, 50, 100, 100] },
      )
      .toBe(true)
    const info = await host.evaluate((el) => {
      const root = el.shadowRoot!
      const sheet = root.querySelector('oas-bottom-sheet')!
      const sheetRoot = sheet.shadowRoot!
      const panel = sheetRoot.querySelector<HTMLElement>('.sheet')!
      const backdrop = sheetRoot.querySelector<HTMLElement>('.backdrop')!
      const handle = sheetRoot.querySelector<HTMLElement>('.handle')!
      const dropdown = root.querySelector<HTMLElement>('[part="dropdown"]')!
      const pr = panel.getBoundingClientRect()
      return {
        sheetOpen: sheet.hasAttribute('open'),
        sheetPassive: sheet.hasAttribute('passive'),
        dropdownPosition: getComputedStyle(dropdown).position,
        panelBottom: pr.bottom,
        panelLeft: pr.left,
        panelRight: pr.right,
        vw: window.innerWidth,
        vh: window.innerHeight,
        backdropOpacity: Number(getComputedStyle(backdrop).opacity),
        handleVisible: getComputedStyle(handle).display !== 'none',
        // 面板可用：抽屉内能取到时间列选项
        columns: dropdown.querySelectorAll('.column').length,
        options: dropdown.querySelectorAll('.option').length,
        // 触控目标抬升：首个时间列选项行几何
        optionH: (() => {
          const opt = dropdown.querySelector<HTMLElement>('.column .option')!
          return opt.getBoundingClientRect().height
        })(),
      }
    })
    expect(info.sheetOpen, '移动端展开时 sheet 应带 open').toBe(true)
    expect(info.sheetPassive, '移动端 sheet 应去 passive 变容器').toBe(false)
    expect(info.dropdownPosition, '移动端 dropdown 应静态化').toBe('static')
    expect(Math.abs(info.panelBottom - info.vh), '抽屉面板应贴视口底（≤1px 亚像素容差）').toBeLessThanOrEqual(1)
    expect(info.panelLeft, '抽屉面板应左贴视口').toBe(0)
    expect(Math.abs(info.panelRight - info.vw), '抽屉面板应右贴视口（≤1px 亚像素容差）').toBeLessThanOrEqual(1)
    expect(info.backdropOpacity, '遮罩应可见').toBeGreaterThan(0.5)
    expect(info.handleVisible, 'drag handle 应可见').toBe(true)
    expect(info.columns, '抽屉内应渲染时间列').toBe(3)
    expect(info.options, '抽屉内时间列应有可点选项').toBe(144)
    // 触控目标抬升：移动形态下时间列选项行高度 ≥44px（--oas-touch-target-min）
    expect(info.optionH, `移动形态时间选项行高度 ${Math.round(info.optionH)}px 应 ≥44px`).toBeGreaterThanOrEqual(44)
    // 抽屉内点选交互：点第一列首个可选项 → 组件进入待提交态（选中态可见）
    await host.evaluate((el) => {
      const col = el.shadowRoot!.querySelector<HTMLElement>('.column')!
      const opt = col.querySelector<HTMLElement>('.option:not(.disabled)')!
      opt.click()
    })
    const selected = await host.evaluate((el) => el.shadowRoot!.querySelectorAll('.option.selected').length)
    expect(selected, '抽屉内点选应产生选中态').toBe(3)
    // oas-close 同步收起：点遮罩
    await host.evaluate((el) => {
      const sheet = el.shadowRoot!.querySelector('oas-bottom-sheet')!
      sheet.shadowRoot!.querySelector<HTMLElement>('.backdrop')!.click()
    })
    await expect
      .poll(() => host.evaluate((el) => el.shadowRoot!.querySelector('oas-bottom-sheet')!.hasAttribute('open')))
      .toBe(false)
  } finally {
    await ctx.close()
  }
})

// —— 能力缺口 P2 批：hide-disabled-options（禁用选项隐藏而非灰显）——

test('time-picker hide-disabled-options：打烊时段（14-16 点）直接隐藏，与置灰 demo 对照', async ({ page }) => {
  await page.goto('/components/time-picker.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-time-picker#time-picker-hide-disabled')
  const host = page.locator('oas-time-picker#time-picker-hide-disabled')
  await host.scrollIntoViewIfNeeded()
  await host.locator('[part="trigger"]').click()
  await page.waitForFunction(
    () =>
      document
        .querySelector('oas-time-picker#time-picker-hide-disabled')
        ?.shadowRoot?.querySelector('[part="dropdown"]')
        ?.classList.contains('open'),
    null,
    { timeout: 5000 },
  )
  const r = await host.evaluate((el) => {
    const hourCol = el.shadowRoot!.querySelectorAll<HTMLElement>('.column')[0]!
    const texts = [...hourCol.querySelectorAll<HTMLElement>('.option')].map((o) => o.textContent)
    return {
      count: texts.length,
      missing: ['14', '15', '16'].filter((t) => !texts.includes(t)),
    }
  })
  // 小时域常数（0-23 共 24 个，时间语义域而非被测系统校准值）；列项数 + 隐藏禁用项 = 全域
  const HOUR_DOMAIN = 24
  expect(r.count, '小时列项数 = 小时全域 - 隐藏的禁用项数').toBe(HOUR_DOMAIN - r.missing.length)
  expect(r.missing, '14/15/16 应从列中消失（而非置灰）').toEqual(['14', '15', '16'])
  // 收起面板（清理现场，避免影响后续截图类断言）
  await host.evaluate((el) =>
    (el.shadowRoot!.querySelector('[part="trigger"]') as HTMLElement).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    ),
  )
})

// —— 能力缺口 D 批：timezone（「此刻」按钮按指定时区墙钟取值）——

test('time-picker timezone：此刻按钮按指定时区墙钟取值', async ({ page }) => {
  await page.goto('/components/time-picker.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#time-picker-timezone-utc')
  const host = page.locator('#time-picker-timezone-utc')
  await host.scrollIntoViewIfNeeded()
  await host.locator('[part="trigger"]').click()
  await page.waitForFunction(
    () => !!document.querySelector('#time-picker-timezone-utc')?.shadowRoot?.querySelector('[part="now"]'),
    null,
    { timeout: 5000 },
  )
  const r = await host.evaluate((el) => {
    const utc = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'UTC',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).format(new Date())
    el.shadowRoot!.querySelector<HTMLElement>('[part="now"]')!.click()
    return { value: el.getAttribute('value'), utc }
  })
  const toSec = (v: string): number => {
    const [h, m, s] = v.split(':').map(Number)
    return h! * 3600 + m! * 60 + s!
  }
  const diff = Math.abs(toSec(r.value!) - toSec(r.utc))
  expect(Math.min(diff, 86400 - diff), '此刻应取 UTC 墙钟（允许跨秒 ±1）').toBeLessThanOrEqual(1)
})

// 展开态列选项/面板上 Tab 曾无处理——面板保持打开（焦点跳出组件后面板悬空）。
// 契约：面板内 Tab 先确认提交（与外点关闭同口径，Esc 才是取消）+ 焦点还 trigger，再放行原生
// 顺序导航（不 preventDefault），焦点落在面板外下一可聚焦元素。真实键盘事件断言。
test('time-picker 展开态面板上 Tab：确认提交收面板且焦点落面板外锚 button（不落 body）', async ({ page }) => {
  await page.goto('/components/time-picker.html', { waitUntil: 'domcontentloaded' })
  await page.evaluate(() => {
    const fixture = document.createElement('div')
    fixture.id = 'tp-tab-fixture'
    fixture.style.cssText =
      'position:fixed;top:8px;left:8px;z-index:99999;background:var(--oas-color-bg,#fff);padding:4px;'
    const el = document.createElement('oas-time-picker')
    el.id = 'tp-tab-target'
    el.setAttribute('value', '09:05:30')
    const after = document.createElement('button')
    after.id = 'tp-tab-anchor'
    after.textContent = '下一停靠点'
    fixture.append(el, after)
    document.body.appendChild(fixture)
  })
  await up(page, '#tp-tab-fixture oas-time-picker')
  const host = page.locator('#tp-tab-fixture oas-time-picker')
  await host.locator('[part="trigger"]').click({ force: true })
  await page.waitForFunction(
    () =>
      document
        .querySelector('#tp-tab-fixture oas-time-picker')!
        .shadowRoot!.querySelector('[part="dropdown"]')!
        .classList.contains('open'),
    null,
    { timeout: 5000 },
  )
  const focusBefore = await page.evaluate(() => {
    const el = document.querySelector('#tp-tab-fixture oas-time-picker')!
    let n = document.activeElement
    while (n && n.shadowRoot && n.shadowRoot.activeElement) n = n.shadowRoot.activeElement
    ;(el as any).__t31FocusBefore = n ? `${n.tagName}.${n.className}` : 'null'
    el.addEventListener('oas-confirm', (e) => {
      ;(el as any).__t31Confirm = String((e as CustomEvent).detail?.value ?? '')
    })
    return (el as { __t31FocusBefore?: string }).__t31FocusBefore
  })
  await page.keyboard.press('Tab')
  const r = await page.evaluate(() => {
    const ae = document.activeElement
    const root = document.querySelector('#tp-tab-fixture oas-time-picker')!.shadowRoot!
    return {
      anchorFocused: ae === document.querySelector('#tp-tab-anchor'),
      activeIsBody: ae === document.body || ae === null,
      open: root.querySelector('[part="dropdown"]')!.classList.contains('open'),
      expanded: root.querySelector('[part="trigger"]')!.getAttribute('aria-expanded'),
      confirm: String((document.querySelector('#tp-tab-fixture oas-time-picker') as any).__t31Confirm ?? ''),
      value: document.querySelector('#tp-tab-fixture oas-time-picker')!.getAttribute('value'),
    }
  })
  expect(focusBefore, 'Tab 前焦点在面板列选项上（面板通道）').toBe('BUTTON.option selected')
  expect(r.open, 'Tab 后面板已收起').toBe(false)
  expect(r.expanded, 'aria-expanded 同步收起').toBe('false')
  expect(r.activeIsBody, '焦点不落 body（掉焦点回归）').toBe(false)
  expect(r.anchorFocused, '焦点落在面板外下一可聚焦元素（夹具锚 button）').toBe(true)
  expect(r.confirm, 'Tab 收面板走确认通道（与外点同口径）派发 oas-confirm').toBe('09:05:30')
  expect(r.value, '未调整时提交不改变值').toBe('09:05:30')
})

// 展开态 trigger 输入框上 Tab 曾无处理——面板保持打开。契约：先收面板再放行，
// 手输的提交仍由 blur 的 commitTyped 负责。
test('time-picker 展开态 trigger 上 Tab：面板收起且焦点顺序导航落锚 button', async ({ page }) => {
  await page.goto('/components/time-picker.html', { waitUntil: 'domcontentloaded' })
  await page.evaluate(() => {
    const fixture = document.createElement('div')
    fixture.id = 'tp-trigger-tab-fixture'
    fixture.style.cssText =
      'position:fixed;top:8px;left:8px;z-index:99999;background:var(--oas-color-bg,#fff);padding:4px;'
    const el = document.createElement('oas-time-picker')
    el.id = 'tp-trigger-tab-target'
    el.setAttribute('value', '09:05:30')
    const after = document.createElement('button')
    after.id = 'tp-trigger-tab-anchor'
    after.textContent = '下一停靠点'
    fixture.append(el, after)
    document.body.appendChild(fixture)
  })
  await up(page, '#tp-trigger-tab-fixture oas-time-picker')
  const host = page.locator('#tp-trigger-tab-fixture oas-time-picker')
  await host.locator('[part="trigger"]').click({ force: true })
  await page.waitForFunction(
    () =>
      document
        .querySelector('#tp-trigger-tab-fixture oas-time-picker')!
        .shadowRoot!.querySelector('[part="dropdown"]')!
        .classList.contains('open'),
    null,
    { timeout: 5000 },
  )
  // 焦点拉回 trigger（点击打开后焦点在列选项上），再真实 Tab
  await host.locator('[part="trigger"]').focus()
  await page.keyboard.press('Tab')
  const r = await page.evaluate(() => {
    const ae = document.activeElement
    const root = document.querySelector('#tp-trigger-tab-fixture oas-time-picker')!.shadowRoot!
    return {
      anchorFocused: ae === document.querySelector('#tp-trigger-tab-anchor'),
      open: root.querySelector('[part="dropdown"]')!.classList.contains('open'),
      value: document.querySelector('#tp-trigger-tab-fixture oas-time-picker')!.getAttribute('value'),
    }
  })
  expect(r.open, 'trigger 上 Tab 面板收起').toBe(false)
  expect(r.anchorFocused, '焦点落在面板外下一可聚焦元素').toBe(true)
  expect(r.value, '未编辑时值不变').toBe('09:05:30')
})
