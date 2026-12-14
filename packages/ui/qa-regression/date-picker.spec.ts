// 复核回归：date-picker——历史缺陷固化断言。

import { test, expect } from '@playwright/test'
import { up } from './helpers'

// 遗留流程套件：date-picker 面板 portal 缺省开启后，本套件维持原位路径覆盖
// （面板驻留组件 shadow，shadow 作用域几何断言才成立）。portal 流由 portal-regression.spec.ts
// 的 date-picker 用例与各组件 portal 专属 spec 覆盖（对齐 select / select-portal 先例）。
// 动态创建的实例也纳入：document 级 MutationObserver 在节点插入瞬间打上 portal="off"。
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const patch = (root: ParentNode) => {
      root.querySelectorAll?.('oas-date-picker').forEach((el) => el.setAttribute('portal', 'off'))
      root.querySelectorAll?.('oas-time-picker').forEach((el) => el.setAttribute('portal', 'off'))
    }
    const obs = new MutationObserver((muts) => {
      for (const m of muts) {
        for (const n of m.addedNodes) {
          if (n instanceof Element && (n.localName === 'oas-date-picker' || n.localName === 'oas-time-picker'))
            n.setAttribute('portal', 'off')
          if (n instanceof Element) patch(n)
        }
      }
    })
    obs.observe(document, { childList: true, subtree: true })
    patch(document)
  })
})

test('date-picker / time-picker 面板贴输入框下方（:host 为定位祖先）', async ({ page }) => {
  // 曾现 bug：:host 缺 position: relative，[part=dropdown] 的 absolute 定位基准逃逸出 shadow，
  // top: calc(100% + 4px) 相对页面底部定位，面板掉到页面底部。
  // 修复：:host 补 position: relative；本测试锁定「dropdown 有定位祖先」不变量。
  for (const name of ['date-picker', 'time-picker'] as const) {
    await page.goto(`/components/${name}.html`, {
      waitUntil: 'domcontentloaded',
    })
    await up(page, `oas-${name}`)
    const host = page.locator(`oas-${name}`).first()
    await host.locator('[part="trigger"]').click()
    await page.waitForFunction(
      (sel) => document.querySelector(sel)?.shadowRoot?.querySelector('[part="dropdown"]')?.classList.contains('open'),
      `oas-${name}`,
      { timeout: 5000 },
    )
    const r = await host.evaluate((el) => {
      const root = el.shadowRoot!
      const dropdown = root.querySelector<HTMLElement>('[part="dropdown"]')!
      const trigger = root.querySelector<HTMLElement>('[part="trigger"]')!
      const d = dropdown.getBoundingClientRect()
      const t = trigger.getBoundingClientRect()
      return {
        hostPosition: getComputedStyle(el).position,
        dropdownPosition: getComputedStyle(dropdown).position,
        placement: dropdown.getAttribute('data-placement'),
        dropdownTop: d.top,
        dropdownBottom: d.bottom,
        triggerBottom: t.bottom,
        triggerTop: t.top,
        inViewport: d.right <= window.innerWidth && d.left >= 0,
      }
    })
    // 两组件统一走库内浮层定位引擎（fixed + computePosition 锚定触发器，逃出祖先 overflow）
    // ——锁定架构不变量：fixed 定位 + 面板与触发器相邻（gap=4）+ 视口内不裁 + 碰撞翻转钩子
    // 可读且朝向与几何自洽（下方空间不足上翻 top-start / 充足下翻 bottom-start——两种朝向均
    // 合法，硬编码单一朝向对 demo 页布局敏感属脆弱断言）
    expect(r.dropdownPosition, `${name} dropdown 应为 fixed 定位`).toBe('fixed')
    expect(r.placement, `${name} 应有 data-placement 定位钩子`).toMatch(/^(top|bottom)-start$/)
    const gap = r.dropdownTop - r.triggerBottom >= 0 ? r.dropdownTop - r.triggerBottom : r.triggerTop - r.dropdownBottom
    expect(gap, `${name} 面板应与触发器相邻（gap 4，下翻或上翻）`).toBeCloseTo(4, 1)
    expect(
      r.placement === 'top-start' ? r.dropdownBottom <= r.triggerTop : r.dropdownTop >= r.triggerBottom,
      `${name} 朝向与几何自洽（${r.placement}）`,
    ).toBe(true)
    expect(r.inViewport, `${name} 面板应完整在视口内`).toBe(true)
  }
})

test('date-picker 范围手输：separator 拆分、提交 JSON、倒置自动交换、非法回退', async ({ page }) => {
  await page.goto('/components/date-picker.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, 'oas-date-picker')
  const host = page.locator('oas-date-picker[type="daterange"]').first()
  const trigger = host.locator('[part="trigger"]')
  await expect(trigger).toHaveJSProperty('readOnly', false)

  await trigger.fill('2026-09-01 ~ 2026-09-10')
  await trigger.press('Tab')
  await expect.poll(() => host.getAttribute('value')).toBe('["2026-09-01","2026-09-10"]')
  await expect(trigger).toHaveValue('2026-09-01 ~ 2026-09-10')

  // 倒置自动交换提交（与 ranges/property 预设端点对调同口径）
  await trigger.fill('2026-09-12 ~ 2026-09-03')
  await trigger.press('Tab')
  await expect.poll(() => host.getAttribute('value')).toBe('["2026-09-03","2026-09-12"]')
  await expect(trigger).toHaveValue('2026-09-03 ~ 2026-09-12')

  // 真非法（不存在的日期）整体回退到当前值，不污染另一端
  await trigger.fill('2026-09-32 ~ 2026-10-05')
  await trigger.press('Tab')
  await expect.poll(() => host.getAttribute('value')).toBe('["2026-09-03","2026-09-12"]')
  await expect(trigger).toHaveValue('2026-09-03 ~ 2026-09-12')
})

// 移动端专项：bottom-sheet 底部抽屉承载（data-mobile-sheet 标记 + sheet open + dropdown 静态化 + oas-close 同步收起）
test('date-picker 移动端：底部抽屉贴视口底展开 + dropdown 静态化 + 点遮罩同步收起', async ({ browser }) => {
  const ctx = await browser.newContext({
    viewport: { width: 375, height: 667 },
    hasTouch: true,
    isMobile: true,
  })
  const page = await ctx.newPage()
  try {
    await page.goto('/components/date-picker.html', {
      waitUntil: 'domcontentloaded',
    })
    await up(page, 'oas-date-picker')
    const host = page.locator('oas-date-picker').first()
    await expect(host).toHaveAttribute('data-mobile-sheet', '')
    await host.locator('[part="trigger"]').click()
    await page.waitForFunction(
      () => {
        const root = document.querySelector('oas-date-picker')!.shadowRoot!
        return root.querySelector('[part="dropdown"]')!.classList.contains('open')
      },
      null,
      { timeout: 5000 },
    )
    // 等底部抽屉升起动画落定（transform 收敛、面板贴视口底）后再量几何，避免量到动画中途
    await page.waitForFunction(
      () => {
        const root = document.querySelector('oas-date-picker')!.shadowRoot!
        const sheet = root.querySelector('oas-bottom-sheet') as HTMLElement
        const panel = sheet.shadowRoot!.querySelector('.sheet') as HTMLElement
        return Math.abs(panel.getBoundingClientRect().bottom - window.innerHeight) < 1
      },
      null,
      { timeout: 5000 },
    )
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
        // 面板可用：抽屉内能取到日格按钮
        dayButtons: dropdown.querySelectorAll('.day').length,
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
    expect(info.dayButtons, '抽屉内面板应可交互（有日格）').toBe(42)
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

// 移动端专项：视口/指针形态变化（窗口缩放、设备仿真、横竖屏）时重判定移动/PC 形态——不必强刷
test('date-picker 视口切换：PC↔窄视口不刷新即重判定形态', async ({ page }) => {
  // PC 起步（宽视口，fine pointer——无触摸模拟）
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/components/date-picker.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, 'oas-date-picker')
  const host = page.locator('oas-date-picker').first()
  // PC：不带 data-mobile-sheet
  await expect(host).not.toHaveAttribute('data-mobile-sheet')
  // 缩到窄视口（不刷新）→ 应变移动形态
  await page.setViewportSize({ width: 375, height: 667 })
  await expect(host).toHaveAttribute('data-mobile-sheet', '')
  // 拉宽回 PC（不刷新）→ 应回落 PC 形态
  await page.setViewportSize({ width: 1280, height: 800 })
  await expect(host).not.toHaveAttribute('data-mobile-sheet')
})

// 移动端专项：单月面板在抽屉里水平居中 + 日格触摸友好（≈44px），范围双月堆叠成单列纵向滚动
test('date-picker 移动端：单月面板水平居中 + 日格触摸友好，范围双月单列堆叠', async ({ browser }) => {
  const ctx = await browser.newContext({
    viewport: { width: 375, height: 667 },
    hasTouch: true,
    isMobile: true,
  })
  const page = await ctx.newPage()
  try {
    await page.goto('/components/date-picker.html', {
      waitUntil: 'domcontentloaded',
    })
    await up(page, 'oas-date-picker')

    // —— 单月（首个无 type 的 date-picker）——
    const single = page.locator('oas-date-picker:not([type])').first()
    await expect(single).toHaveAttribute('data-mobile-sheet', '')
    await single.locator('[part="trigger"]').click()
    await page.waitForFunction(
      () =>
        document.querySelector('oas-date-picker')!.shadowRoot!.querySelector('oas-bottom-sheet')!.hasAttribute('open'),
      null,
      { timeout: 5000 },
    )
    // 等底部抽屉升起动画落定再量几何
    await page.waitForFunction(
      () => {
        const el = document.querySelector('oas-date-picker')!
        const sheet = el.shadowRoot!.querySelector('oas-bottom-sheet') as HTMLElement
        const panel = sheet.shadowRoot!.querySelector('.sheet') as HTMLElement
        return Math.abs(panel.getBoundingClientRect().bottom - window.innerHeight) < 1
      },
      null,
      { timeout: 5000 },
    )
    const s = await single.evaluate((el) => {
      const panel = el.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!
      const day = panel.querySelector<HTMLElement>('.day')!
      const pr = panel.getBoundingClientRect()
      const dr = day.getBoundingClientRect()
      return {
        left: pr.left,
        right: pr.right,
        cellW: dr.width,
        cellH: dr.height,
        vw: window.innerWidth,
      }
    })
    // 面板水平居中：左右边距对称（≤2px 容差）
    expect(
      Math.abs(s.left - (s.vw - s.right)),
      `单月面板应水平居中（左边距 ${Math.round(s.left)} / 右边距 ${Math.round(s.vw - s.right)}）`,
    ).toBeLessThanOrEqual(2)
    // 日格触摸友好：宽 ≥ 40px（≈44 触摸目标）
    expect(s.cellW, `日格宽度 ${Math.round(s.cellW)}px 应触摸友好（≥40）`).toBeGreaterThanOrEqual(40)
    // 日格触控目标抬升：移动形态下日格高度 ≥44px（--oas-touch-target-min）
    expect(s.cellH, `移动形态日格高度 ${Math.round(s.cellH)}px 应 ≥44px（触摸目标）`).toBeGreaterThanOrEqual(44)

    // 收起单月
    await single.evaluate((el) => {
      const sheet = el.shadowRoot!.querySelector('oas-bottom-sheet') as HTMLElement
      sheet.shadowRoot!.querySelector<HTMLElement>('.backdrop')!.click()
    })
    await page.waitForFunction(
      () =>
        !document.querySelector('oas-date-picker')!.shadowRoot!.querySelector('oas-bottom-sheet')!.hasAttribute('open'),
      null,
      { timeout: 5000 },
    )

    // —— 范围（type=daterange）：双月堆叠成单列 ——
    const range = page.locator('oas-date-picker[type="daterange"]').first()
    await range.locator('[part="trigger"]').click()
    await page.waitForFunction(
      () =>
        document
          .querySelector('oas-date-picker[type="daterange"]')!
          .shadowRoot!.querySelector('oas-bottom-sheet')!
          .hasAttribute('open'),
      null,
      { timeout: 5000 },
    )
    const g = await range.evaluate((el) => {
      const grids = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.range-grid')]
      const a = grids[0]!.getBoundingClientRect()
      const b = grids[1]!.getBoundingClientRect()
      return { aBottom: a.bottom, bTop: b.top }
    })
    // 第二月在第一月下方（堆叠），而非并排
    expect(
      g.bTop,
      `范围第二月应堆叠在第一月下方（第二月 top=${Math.round(g.bTop)} 应 ≥ 第一月 bottom=${Math.round(g.aBottom)}）`,
    ).toBeGreaterThanOrEqual(g.aBottom - 1)
  } finally {
    await ctx.close()
  }
})

test('date-picker 月/年/区间面板：内容铺满不留右侧空白（非范围收窄为 240）', async ({ page }) => {
  // 曾现 bug：月/年网格的 fr 轨道在 shrink-to-fit 容器下塌缩到内容宽，把面板撑到 378/431 且右侧留大片
  // 空白；范围面板两栏按内容宽排布、右侧同样留白。修复：非范围面板收窄为 240 + 网格显式等宽 + range-grid 均分。
  await page.goto('/components/date-picker.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, 'oas-date-picker')
  const closePanel = (sel: string) =>
    page.evaluate((s) => {
      const trig = document.querySelector(s)!.shadowRoot!.querySelector('[part="trigger"]') as HTMLElement
      trig.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Escape',
          bubbles: true,
          cancelable: true,
        }),
      )
      trig.blur()
    }, sel)
  for (const [name, sel] of [
    ['month', 'oas-date-picker[type="month"]'],
    ['year', 'oas-date-picker[type="year"]'],
    ['monthrange', 'oas-date-picker[type="monthrange"]'],
    ['yearrange', 'oas-date-picker[type="yearrange"]'],
    ['daterange', 'oas-date-picker[type="daterange"]'],
  ] as const) {
    const host = page.locator(sel).first()
    await host.scrollIntoViewIfNeeded()
    await host.locator('[part="trigger"]').click()
    await page.waitForFunction(
      (s) => document.querySelector(s)?.shadowRoot?.querySelector('[part="dropdown"]')?.classList.contains('open'),
      sel,
      { timeout: 5000 },
    )
    const r = await host.evaluate((el) => {
      const panel = el.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!
      const pr = panel.getBoundingClientRect()
      const rs = [...panel.querySelectorAll<HTMLElement>('.month-cell, .year-cell, .quarter-cell, .day')].map((c) =>
        c.getBoundingClientRect(),
      )
      return {
        panelW: pr.width,
        blankRight: pr.right - Math.max(...rs.map((x) => x.right)),
        blankLeft: Math.min(...rs.map((x) => x.left)) - pr.left,
      }
    })
    expect(r.blankRight, `${name} 面板右侧不应留大片空白`).toBeLessThanOrEqual(2)
    expect(r.blankLeft, `${name} 面板左侧不应留白`).toBeLessThanOrEqual(2)
    if (name === 'month' || name === 'year') {
      expect(r.panelW, `${name} 非范围面板应收窄为 240`).toBeCloseTo(240, 0)
    }
    await closePanel(sel)
  }
})

test('date-picker 单元格渲染：template[slot=cell] 内容保留、每个日格有数字与标记点', async ({ page }) => {
  // 曾现 bug：docs demo 里的 <template slot="cell"> 被 Vue 编译管线吞空，组件克隆到空模板 →
  // 日格 textContent 被清空，42 个日期数字全消失（只剩背景块）。修复：demo 宿主加 v-pre。
  await page.goto('/components/date-picker.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#date-picker-cell-render')
  const host = page.locator('#date-picker-cell-render')
  await host.locator('[part="trigger"]').click()
  await page.waitForFunction(
    () => {
      const el = document.querySelector('#date-picker-cell-render')
      const dd = el?.shadowRoot?.querySelector('[part="dropdown"]')
      return !!dd?.classList.contains('open') && !!el?.shadowRoot?.querySelector('.day')
    },
    null,
    { timeout: 5000 },
  )
  const r = await host.evaluate((el) => {
    const tpl = el.querySelector('template[slot="cell"]')
    const days = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.day')]
    const dates = days.map((d) => d.getAttribute('data-date') ?? '')
    // 首尾日期跨度（自然日数）：整周网格渲染下 = 格数（无缺口、无残行）
    const sorted = [...new Set(dates)].sort()
    const dateSpan =
      sorted.length === 0
        ? 0
        : Math.round((Date.parse(sorted[sorted.length - 1]!) - Date.parse(sorted[0]!)) / 86400000) + 1
    return {
      hasTemplateContent: !!tpl && tpl.innerHTML.trim().length > 0,
      dayCount: days.length,
      withNumber: days.filter((d) => /\d/.test(d.textContent ?? '')).length,
      uniqueDateCount: new Set(dates).size,
      dateSpan,
      dottedDates: [...el.shadowRoot!.querySelectorAll('.day .cell-dot')]
        .map((d) => d.closest('.day')?.getAttribute('data-date') ?? '')
        .sort(),
    }
  })
  expect(r.hasTemplateContent, 'template[slot=cell] 内容应被保留').toBe(true)
  // 月视图整周网格语义不变量：格数 = 首尾日期跨度（2026-08 视图即 42 格连续区间），且日期一一对应
  expect(r.dayCount, '日格数 = 首尾日期跨度（整周网格无缺口）').toBe(r.dateSpan)
  expect(r.uniqueDateCount, '日格与日期一一对应（无重复）').toBe(r.dayCount)
  expect(r.withNumber, '每个日格都应有日期数字').toBe(r.dayCount)
  // 标记点只落在 demo 脚本 marks 集合的固定三天：曾误把 .cell-dot 放进模板，导致每格都长红点
  expect(r.dottedDates, '标记点精确落在固定三天（2026-08-10/20/28），不能每格都有').toEqual([
    '2026-08-10',
    '2026-08-20',
    '2026-08-28',
  ])
})

// —— 能力缺口 P2 批：separator / prefix·suffix icon 插槽 / default-time ——

test('date-picker separator：范围分隔符自定义显示', async ({ page }) => {
  await page.goto('/components/date-picker.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#date-picker-separator')
  const host = page.locator('#date-picker-separator')
  await host.scrollIntoViewIfNeeded()
  const v = await host.evaluate((el) => (el.shadowRoot!.querySelector('[part="trigger"]') as HTMLInputElement).value)
  expect(v, '触发器显示应使用自定义分隔符').toBe('2026-08-05 → 2026-08-15')
})

test('date-picker prefix-icon 插槽：图标显示 + 点击穿透开面板', async ({ page }) => {
  await page.goto('/components/date-picker.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#date-picker-affix-icons')
  const host = page.locator('#date-picker-affix-icons')
  await host.scrollIntoViewIfNeeded()
  const r = await host.evaluate((el) => ({
    prefixVisible: !el.shadowRoot!.querySelector<HTMLElement>('[part="prefix-icon"]')!.hidden,
    assigned: el.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="prefix-icon"]')!.assignedNodes().length,
  }))
  expect(r.prefixVisible, '分发图标后 affix 应显示').toBe(true)
  expect(r.assigned, '插槽应收到宿主内容').toBe(1)
  // 真实链路：affix 为装饰位（pointer-events:none），点击图标区应穿透到 trigger 开面板
  const box = await host.boundingBox()
  await page.mouse.click(box!.x + 15, box!.y + box!.height / 2)
  await page.waitForFunction(
    () =>
      document
        .querySelector('#date-picker-affix-icons')
        ?.shadowRoot?.querySelector('[part="dropdown"]')
        ?.classList.contains('open'),
    null,
    { timeout: 5000 },
  )
})

test('date-picker default-time：打开面板起止时间列默认 00/23，选日期确定得整天区间', async ({ page }) => {
  await page.goto('/components/date-picker.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#date-picker-default-time')
  const host = page.locator('#date-picker-default-time')
  await host.scrollIntoViewIfNeeded()
  await host.locator('[part="trigger"]').click()
  await page.waitForFunction(
    () =>
      document
        .querySelector('#date-picker-default-time')
        ?.shadowRoot?.querySelector('[part="dropdown"]')
        ?.classList.contains('open'),
    null,
    { timeout: 5000 },
  )
  const seeded = await host.evaluate((el) => {
    const hourOf = (side: 'start' | 'end') =>
      el.shadowRoot!.querySelector<HTMLElement>(
        `.time-section[data-side="${side}"] .time-col[data-unit="h"] .time-option.selected`,
      )?.textContent ?? null
    return { start: hourOf('start'), end: hourOf('end') }
  })
  expect(seeded.start, '起点时刻列默认 00').toBe('00')
  expect(seeded.end, '终点时刻列默认 23（default-time 惯例）').toBe('23')
  // 真实链路：点起点 → 终点 → 确定 → value 端点带默认时刻
  await host.evaluate((el) => {
    const day = (iso: string) => el.shadowRoot!.querySelector<HTMLButtonElement>(`.day[data-date="${iso}"]`)!
    day('2026-08-10').click()
    day('2026-08-20').click()
    ;(el.shadowRoot!.querySelector('[part="confirm"]') as HTMLElement).click()
  })
  await expect(host).toHaveAttribute('value', '["2026-08-10T00:00:00","2026-08-20T23:59:59"]')
})

// —— 能力缺口 D 批：timezone（面板「今天」高亮与快捷预设按指定时区解析）——

test('date-picker timezone：面板「今天」高亮与「今天」快捷预设按指定时区解析', async ({ page }) => {
  await page.goto('/components/date-picker.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#date-picker-timezone-ny')
  const host = page.locator('#date-picker-timezone-ny')
  await host.scrollIntoViewIfNeeded()
  await host.locator('[part="trigger"]').click()
  await page.waitForFunction(
    () => !!document.querySelector('#date-picker-timezone-ny')?.shadowRoot?.querySelector('.day.today'),
    null,
    { timeout: 5000 },
  )
  const r = await host.evaluate((el) => {
    const today = el.shadowRoot!.querySelector('.day.today')!.getAttribute('data-date')
    const ny = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/New_York',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date())
    // 真实链路：点内置「今天」快捷预设 → value 应为纽约时区当日墙钟
    el.shadowRoot!.querySelector<HTMLElement>('.shortcut')!.click()
    return { today, ny, value: el.getAttribute('value') }
  })
  expect(r.today, '面板「今天」高亮应落在纽约时区当日').toBe(r.ny)
  expect(r.value, '「今天」快捷预设应按纽约时区当日解析').toBe(r.ny)
})

// —— caption 下拉（caption-layout=dropdown，dob 出生日期远年快速跳转）——

test('date-picker caption 下拉：月/年 select 渲染 + 真实选年跳远年不改值 + 焦点保持在下拉', async ({ page }) => {
  await page.goto('/components/date-picker.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, 'oas-date-picker[caption-layout="dropdown"]')
  const host = page.locator('oas-date-picker[caption-layout="dropdown"]').first()
  await host.scrollIntoViewIfNeeded()
  await host.locator('[part="trigger"]').click()
  await page.waitForFunction(
    () => {
      const root = document.querySelector('oas-date-picker[caption-layout="dropdown"]')?.shadowRoot
      return !!root?.querySelector('.day') && !!root?.querySelector('[part="caption-year"]')
    },
    null,
    { timeout: 5000 },
  )
  const r = await host.evaluate((el) => {
    const root = el.shadowRoot!
    const monthSel = root.querySelector<HTMLSelectElement>('[part="caption-month"]')!
    const yearSel = root.querySelector<HTMLSelectElement>('[part="caption-year"]')!
    const thisYear = new Date().getFullYear()
    const values = [...yearSel.options].map((o) => Number(o.value))
    return {
      monthOptions: monthSel.options.length,
      windowStart: values[0],
      windowEnd: values[values.length - 1],
      expectedStart: thisYear - 100,
      expectedEnd: thisYear + 10,
      hasFar: [...yearSel.options].some((o) => o.value === String(thisYear - 100)),
    }
  })
  expect(r.monthOptions, '月下拉 12 项').toBe(12)
  expect(r.windowStart, '年下拉默认窗口起点为今年-100').toBe(r.expectedStart)
  expect(r.windowEnd, '年下拉默认窗口终点为今年+10').toBe(r.expectedEnd)
  expect(r.hasFar, '远年（今年-100）应在年下拉内可选').toBe(true)

  // 真实链路：selectOption 选远年 → 日格重建到远年、value/触发器不变、焦点回落下拉
  const farYear = String(new Date().getFullYear() - 100)
  await host.locator('[part="caption-year"]').selectOption(farYear)
  await page.waitForFunction(
    (y) => {
      const root = document.querySelector('oas-date-picker[caption-layout="dropdown"]')!.shadowRoot!
      return [...root.querySelectorAll('.day')].some((d) => d.getAttribute('data-date')?.startsWith(`${y}-`))
    },
    farYear,
    { timeout: 5000 },
  )
  const after = await host.evaluate((el) => {
    const root = el.shadowRoot!
    return {
      value: el.getAttribute('value'),
      trigger: (root.querySelector('[part="trigger"]') as HTMLInputElement).value,
      focusedPart: (root.activeElement as HTMLElement | null)?.getAttribute('part') ?? null,
    }
  })
  expect(after.value, '下拉导航是纯导航，不改 value（dob demo 空值）').toBe(null)
  expect(after.trigger, '触发器显示不变').toBe('')
  expect(after.focusedPart, '面板重建后焦点回落年下拉（键盘连续跳转不断链）').toBe('caption-year')
})

// 定性记录（本族 Tab 契约经实测定性为「不套收面板契约」，本用例固化不可丢失的无障碍能力）：
// date-picker 面板是真实焦点网格（roving），Tab 原生遍历面板内控件后穿出（面板保持打开）；
// 其中 datetime/datetimerange 的确认按钮 [part=confirm] 是键盘完成值的唯一通道（Enter 只落
// pendingDate 不提交），caption-layout="dropdown" 的月/年下拉也仅经 Tab 可达。若后续统一
// 「Tab 收面板」契约，必须先为这两处设计替代键盘路径，否则本用例会失败——失败即提示勿裸改。
test('date-picker datetime 键盘确认通道在位：Tab 入时间区、confirm 经真实 Tab 序可达且 Enter 提交收面板', async ({
  page,
}) => {
  await page.goto('/components/date-picker.html', { waitUntil: 'domcontentloaded' })
  await page.evaluate(() => {
    const fixture = document.createElement('div')
    fixture.id = 'dp-kbd-fixture'
    fixture.style.cssText =
      'position:fixed;top:8px;left:8px;z-index:99999;background:var(--oas-color-bg,#fff);padding:4px;'
    const el = document.createElement('oas-date-picker')
    el.id = 'dp-kbd-target'
    el.setAttribute('type', 'datetime')
    el.setAttribute('value', '2026-12-03 10:30:00')
    fixture.append(el)
    document.body.appendChild(fixture)
  })
  await up(page, '#dp-kbd-fixture oas-date-picker')
  const host = page.locator('#dp-kbd-fixture oas-date-picker')
  await host.locator('[part="trigger"]').click({ force: true })
  await page.waitForFunction(
    () =>
      document
        .querySelector('#dp-kbd-fixture oas-date-picker')!
        .shadowRoot!.querySelector('.dropdown')!
        .classList.contains('open'),
    null,
    { timeout: 5000 },
  )
  // 展开后焦点在网格单元（roving）；Tab 一次进时间区选项（当前设计：面板不收、控件 Tab 可达）
  await page.keyboard.press('Tab')
  const inPanel = await page.evaluate(() => {
    const root = document.querySelector('#dp-kbd-fixture oas-date-picker')!.shadowRoot!
    let n = document.activeElement
    while (n && n.shadowRoot && n.shadowRoot.activeElement) n = n.shadowRoot.activeElement
    return {
      focusCls: n?.getAttribute('class') ?? '',
      open: root.querySelector('.dropdown')!.classList.contains('open'),
    }
  })
  expect(inPanel.open, '当前设计：网格 Tab 进面板内控件（收面板契约定夺前不得破坏时间区键盘可达）').toBe(true)
  expect(inPanel.focusCls, 'Tab 落在时间区（选项或列容器——引擎对可滚动容器是否加 Tab 停靠点而异）').toMatch(
    /time-(option|col)/,
  )
  // 确认按钮键盘可达（真实键盘 Tab 序，不用 evaluate 模拟 focus+click——锁真实用户路径）：
  // 从网格出发穿越时间区（时 24 + 分 60 + 秒 60 = 144 个 time-option，全量真实渲染）与
  // footer today 按钮到达 confirm。步数随引擎浮动（firefox 对可滚动列容器多一个 Tab 停靠点，
  // chromium 实测 145），故断言「可达」而非写死步数；上限 200 步防失控，实测步数进失败消息便于诊断。
  let steps = 0
  let atConfirm = false
  while (steps < 200) {
    await page.keyboard.press('Tab')
    steps++
    atConfirm = await page.evaluate(() => {
      const root = document.querySelector('#dp-kbd-fixture oas-date-picker')!.shadowRoot!
      let n = root.activeElement as HTMLElement | null
      while (n?.shadowRoot?.activeElement) n = n.shadowRoot.activeElement as HTMLElement
      return n?.getAttribute('part') === 'confirm'
    })
    if (atConfirm) break
  }
  expect(
    atConfirm,
    `真实 Tab 序到达 confirm（实测 ${steps} 步；时间区 144 option + today + confirm，引擎间有容器停靠差）`,
  ).toBe(true)
  // confirm 上真实 Enter 原生激活（button type=button 的键盘激活通道）→ 提交收面板
  await page.keyboard.press('Enter')
  const committed = await page.evaluate(() => {
    const el = document.querySelector('#dp-kbd-fixture oas-date-picker')!
    const root = el.shadowRoot!
    return {
      value: el.getAttribute('value'),
      open: root.querySelector('.dropdown')!.classList.contains('open'),
    }
  })
  expect(committed.value, 'confirm 提交 datetime 值（datetime 值格式为 ISO T 分隔）').toBe('2026-12-03T10:30:00')
  expect(committed.open, '确认后面板收起').toBe(false)
})

// Esc 还焦回归：此前面板内（网格/时间列等焦点位）按 Esc 收面板后焦点落 body（display:none
// 内节点失焦无人接管）——AT 焦点丢失、后续 Tab 从 body 重算。契约（对照 select/cascader
// 同款）：面板内 Esc → 收面板 + 焦点还到触发器输入框。真实浏览器焦点断言（happy-dom 无法
// 验证迁移路径）。真实键盘 Esc 派发到当前焦点（面板内 day 按钮），冒泡到 dropdown 生效。
test('date-picker 面板内 Esc：收面板且焦点还到触发器输入框（不落 body）', async ({ page }) => {
  await page.goto('/components/date-picker.html', { waitUntil: 'domcontentloaded' })
  await page.evaluate(() => {
    const fixture = document.createElement('div')
    fixture.id = 'dp-esc-fixture'
    fixture.style.cssText =
      'position:fixed;top:8px;left:8px;z-index:99999;background:var(--oas-color-bg,#fff);padding:4px;'
    const el = document.createElement('oas-date-picker')
    el.id = 'dp-esc-target'
    el.setAttribute('value', '2026-08-09')
    fixture.append(el)
    document.body.appendChild(fixture)
  })
  await up(page, '#dp-esc-fixture oas-date-picker')
  const host = page.locator('#dp-esc-fixture oas-date-picker')
  await host.locator('[part="trigger"]').click({ force: true })
  await page.waitForFunction(
    () =>
      document
        .querySelector('#dp-esc-fixture oas-date-picker')!
        .shadowRoot!.querySelector('.dropdown')!
        .classList.contains('open'),
    null,
    { timeout: 5000 },
  )
  // 展开后焦点在网格 roving 单元（renderColumns focusNow 真实浏览器行为）
  const before = await page.evaluate(() => {
    const root = document.querySelector('#dp-esc-fixture oas-date-picker')!.shadowRoot!
    let n = root.activeElement as HTMLElement | null
    while (n?.shadowRoot?.activeElement) n = n.shadowRoot.activeElement as HTMLElement
    return { focusInGrid: n?.classList.contains('day') ?? false }
  })
  expect(before.focusInGrid, '展开后焦点在面板网格内（Esc 生效前提）').toBe(true)
  await page.keyboard.press('Escape')
  const after = await page.evaluate(() => {
    const el = document.querySelector('#dp-esc-fixture oas-date-picker')!
    const root = el.shadowRoot!
    let n = root.activeElement as HTMLElement | null
    while (n?.shadowRoot?.activeElement) n = n.shadowRoot.activeElement as HTMLElement
    return {
      open: root.querySelector('.dropdown')!.classList.contains('open'),
      focusIsTrigger: n === root.querySelector('input[part="trigger"]'),
      focusIsBody: n === document.body || n === null,
    }
  })
  expect(after.open, 'Esc 后面板收起').toBe(false)
  expect(after.focusIsBody, '焦点不落 body（收面板掉焦点回归）').toBe(false)
  expect(after.focusIsTrigger, '焦点还到触发器输入框').toBe(true)
})
