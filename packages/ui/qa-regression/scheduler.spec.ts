import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { up } from './helpers'

// scheduler 浏览器回归：视图渲染/切换/芯片/全天行/重复展开/agenda/console 零告警
test('scheduler 浏览器回归：月/周/agenda 视图渲染与切换 + console 零告警', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto('/components/scheduler.html', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#scheduler-basic', { timeout: 15000 })

  // 月视图：芯片 + +N
  const basic = page.locator('#scheduler-basic')
  await expect(basic.locator('.day[data-date="2026-08-08"] .chip').first()).toContainText('发布 v2.6')
  await expect(basic.locator('.day[data-date="2026-08-22"] .more')).toHaveText('+1 条')

  // 周视图：时刻表 + 定时块 + band 全天行（band 结构与 gutter 对齐）
  const week = page.locator('#scheduler-week')
  await expect(week.locator('.timeview .col')).toHaveCount(7)
  await expect(week.locator('.col[data-date="2026-08-10"] .event')).toHaveCount(2)
  await expect(week.locator('.band-col[data-date="2026-08-11"] .allday .chip')).toContainText('全天活动')
  // gutter 首标签与首行网格线对齐（band 修正后）：gutter 首个 span 与 track 顶部同线
  const aligned = await week.evaluate(() => {
    const el = document.getElementById('scheduler-week')!
    const gutterFirst = el.shadowRoot!.querySelector('.gutter span') as HTMLElement
    const track = el.shadowRoot!.querySelector('.track') as HTMLElement
    const g = gutterFirst.getBoundingClientRect()
    const t = track.getBoundingClientRect()
    return Math.abs(g.top + g.height / 2 - t.top) < 30
  })
  expect(aligned, 'gutter 首刻度应与 track 首网格线对齐（band 修正）').toBe(true)

  // 日视图切换（oas-view-change）
  await week.locator('[part="views"] button[data-view="day"]').click()
  await expect(week.locator('.timeview .col')).toHaveCount(1)

  // 重复 demo：daily 展开多日芯片
  const repeat = page.locator('#scheduler-repeat')
  await expect(repeat.locator('.day[data-date="2026-08-04"] .chip')).toContainText('每日站会')

  // 跨日全天：周视图渲染连续长条，不再逐日重复芯片
  const span = page.locator('#scheduler-span')
  await expect(span.locator('.band-span')).toHaveCount(3)
  await expect(span.locator('.band-span', { hasText: '设计冻结' })).toBeVisible()
  await expect(span.locator('.band-span.timed-span', { hasText: '夜间值守' })).toContainText('22:00')
  await expect(span.locator('.band-col .chip')).toHaveCount(0)

  // 键盘可达：聚焦连续条后左右方向键按天平移
  const keyboardBar = span.locator('.band-span', { hasText: '回归窗口' })
  await expect(keyboardBar).toHaveAttribute('aria-keyshortcuts', 'ArrowLeft ArrowRight Alt+ArrowLeft Alt+ArrowRight')
  await keyboardBar.focus()
  await page.keyboard.press('ArrowRight')
  await expect
    .poll(() =>
      span.evaluate((el) =>
        (el as unknown as { events: Array<{ title: string; date: string; endDate?: string }> }).events.find(
          (item) => item.title === '回归窗口',
        ),
      ),
    )
    .toMatchObject({ date: '2026-08-14', endDate: '2026-08-15' })
  const focusId = await span.evaluate(
    (el) => (el.shadowRoot?.activeElement as HTMLElement | null)?.getAttribute('data-id') ?? null,
  )
  expect(focusId, '平移后焦点应回到同一条 continuous bar').toBe('ev2')
  await page.keyboard.press('ArrowLeft')
  await expect
    .poll(() =>
      span.evaluate((el) =>
        (el as unknown as { events: Array<{ title: string; date: string; endDate?: string }> }).events.find(
          (item) => item.title === '回归窗口',
        ),
      ),
    )
    .toMatchObject({ date: '2026-08-13', endDate: '2026-08-14' })

  // 跨日连续条拖动：按列宽吸附平移日期并回写 events
  const bar = span.locator('.band-span', { hasText: '设计冻结' })
  await bar.scrollIntoViewIfNeeded()
  const bandBox = await span.locator('.band').boundingBox()
  const barBox = await bar.boundingBox()
  if (!bandBox || !barBox) throw new Error('band/bar bounding box missing')
  const colW = bandBox.width / 7
  await page.mouse.move(barBox.x + barBox.width / 2, barBox.y + barBox.height / 2)
  await page.mouse.down()
  await page.mouse.move(barBox.x + barBox.width / 2 + colW, barBox.y + barBox.height / 2, { steps: 4 })
  await page.mouse.up()
  await expect
    .poll(() =>
      span.evaluate((el) => (el as unknown as { events: Array<{ date: string; endDate?: string }> }).events[0]),
    )
    .toMatchObject({ date: '2026-08-11', endDate: '2026-08-13' })

  // agenda 视图：分组 + 行
  const agenda = page.locator('#scheduler-agenda')
  await expect(agenda.locator('.ag-row', { hasText: '晨会' }).first()).toBeVisible()

  // agenda 行不被 flex 压缩：内容超 max-height 应滚动溢出而非压扁行（实抓：行被压到 13px 裁掉文本上半）
  const agendaMetrics = await agenda.evaluate((host) => {
    const s = (host as HTMLElement).shadowRoot!
    const row = s.querySelector('.ag-row') as HTMLElement
    const box = s.querySelector('.agenda') as HTMLElement
    return { rowH: row.getBoundingClientRect().height, scrollable: box.scrollHeight > box.clientHeight + 1 }
  })
  expect(agendaMetrics.rowH, 'agenda 行应保持自然高度（flex-shrink:0），不被压扁').toBeGreaterThanOrEqual(24)
  expect(agendaMetrics.scrollable, 'agenda 内容超高应出现纵向滚动').toBe(true)

  // 暗色：各视图仍可见（类切换同步进级联；toBeVisible 自带自动等待）
  await page.evaluate(() => document.documentElement.classList.add('dark'))
  await expect(basic.locator('.day[data-date="2026-08-08"] .chip').first()).toBeVisible()
  await expect(week.locator('.col[data-date="2026-08-10"] .event').first()).toBeVisible()

  expect(errors).toEqual([])
})

test('scheduler DST 翻页：America/New_York 回拨日 day 下一页推进到次日（不原地不动）', async ({ browser }) => {
  const context = await browser.newContext({ timezoneId: 'America/New_York' })
  const page = await context.newPage()
  try {
    await page.goto('/components/scheduler.html', { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('#scheduler-week', { timeout: 15000 })
    const el = page.locator('#scheduler-week')
    await el.evaluate((host) => {
      host.setAttribute('view', 'day')
      host.setAttribute('page-show-date', '2026-11-01')
    })
    await el.locator('[part="next"]').click()
    await expect(el.locator('[part="title"]')).toHaveText('2026-11-02')
  } finally {
    await context.close()
  }
})

// 资源视图（单日 + 周 × 资源）+ 拖拽创建 + now 线
test('scheduler RTL 连续条方向键按视觉方向镜像', async ({ page }) => {
  await page.goto('/components/scheduler.html', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#scheduler-span', { timeout: 15000 })
  const span = page.locator('#scheduler-span')
  await span.evaluate((el) => el.setAttribute('dir', 'rtl'))
  const bar = span.locator('.band-span', { hasText: '回归窗口' })
  await bar.focus()
  await page.keyboard.press('ArrowRight')
  await expect
    .poll(() =>
      span.evaluate((el) =>
        (el as unknown as { events: Array<{ title: string; date: string; endDate?: string }> }).events.find(
          (item) => item.title === '回归窗口',
        ),
      ),
    )
    .toMatchObject({ date: '2026-08-12', endDate: '2026-08-13' })
  // RTL 下 Alt+ArrowLeft 是视觉向左 = 终点向后扩一天
  await page.keyboard.press('Alt+ArrowLeft')
  await expect
    .poll(() =>
      span.evaluate((el) =>
        (el as unknown as { events: Array<{ title: string; date: string; endDate?: string }> }).events.find(
          (item) => item.title === '回归窗口',
        ),
      ),
    )
    .toMatchObject({ date: '2026-08-12', endDate: '2026-08-14' })
})

test('scheduler 跨日条终点缩放只改 endDate，可单步撤销', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto('/components/scheduler.html', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#scheduler-span', { timeout: 15000 })
  const span = page.locator('#scheduler-span')
  await span.evaluate((el) =>
    (el as unknown as { addEvent: (ev: Record<string, string>) => string }).addEvent({
      date: '2026-08-10',
      title: '单日全天',
    }),
  )
  // 受控桥接常见回声：把 oas-events-change 的 events 原样写回，不应清空撤销快照
  await span.evaluate((el) => {
    el.addEventListener(
      'oas-events-change',
      (e) => {
        ;(el as unknown as { events: unknown[] }).events = (e as CustomEvent<{ events: unknown[] }>).detail.events
      },
      { once: true },
    )
  })
  const chip = span.locator('.band-col[data-date="2026-08-10"] .allday .chip', { hasText: '单日全天' })
  await expect(chip).toBeVisible()
  const bar = span.locator('.band-span', { hasText: '设计冻结' })
  await bar.scrollIntoViewIfNeeded()
  const chipBox = await chip.boundingBox()
  const barBox = await bar.boundingBox()
  if (!chipBox || !barBox) throw new Error('chip/bar bounding box missing')
  expect(chipBox.y + chipBox.height, '跨日条不应盖住同周单日全天芯片').toBeLessThanOrEqual(barBox.y + 1)
  const barTops = await span
    .locator('.band-span')
    .evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)))
  expect(new Set(barTops).size, '重叠的跨日条应上下分层，避免末端手柄被盖住').toBeGreaterThan(1)
  const bandBox = await span.locator('.band').boundingBox()
  const handleBox = await bar.locator('.span-resize').boundingBox()
  if (!bandBox || !handleBox) throw new Error('band/handle bounding box missing')
  const colW = bandBox.width / 7
  // 末端手柄真实拖拽：只拉长 endDate，不移动 date
  await page.mouse.move(handleBox.x + handleBox.width / 2, handleBox.y + handleBox.height / 2)
  await page.mouse.down()
  await page.mouse.move(handleBox.x + handleBox.width / 2 + colW, handleBox.y + handleBox.height / 2, {
    steps: 4,
  })
  await page.mouse.up()
  await expect
    .poll(() =>
      span.evaluate((el) =>
        (el as unknown as { events: Array<{ title: string; date: string; endDate?: string }> }).events.find(
          (item) => item.title === '设计冻结',
        ),
      ),
    )
    .toMatchObject({ date: '2026-08-10', endDate: '2026-08-13' })
  expect(await span.evaluate((el) => (el as unknown as { canUndo: boolean }).canUndo)).toBe(true)
  await span.evaluate((el) => (el as unknown as { undo: () => boolean }).undo())
  await expect
    .poll(() =>
      span.evaluate((el) =>
        (el as unknown as { events: Array<{ title: string; date: string; endDate?: string }> }).events.find(
          (item) => item.title === '设计冻结',
        ),
      ),
    )
    .toMatchObject({ date: '2026-08-10', endDate: '2026-08-12' })
  // Alt+方向键等价路径
  await bar.focus()
  await page.keyboard.press('Alt+ArrowRight')
  await expect
    .poll(() =>
      span.evaluate((el) =>
        (el as unknown as { events: Array<{ title: string; date: string; endDate?: string }> }).events.find(
          (item) => item.title === '设计冻结',
        ),
      ),
    )
    .toMatchObject({ date: '2026-08-10', endDate: '2026-08-13' })
  expect(
    await span.evaluate((el) => (el as unknown as { canUndo: boolean }).canUndo),
    '跨日缩放后应有单步撤销快照',
  ).toBe(true)
  await span.evaluate((el) => (el as unknown as { undo: () => boolean }).undo())
  await expect
    .poll(() =>
      span.evaluate((el) =>
        (el as unknown as { events: Array<{ title: string; date: string; endDate?: string }> }).events.find(
          (item) => item.title === '设计冻结',
        ),
      ),
    )
    .toMatchObject({ date: '2026-08-10', endDate: '2026-08-12' })
  expect(await span.evaluate((el) => (el as unknown as { canUndo: boolean }).canUndo)).toBe(false)
  expect(errors).toEqual([])
})

test('scheduler 时间块顶缘拖拽改 start，底缘仍改 end', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto('/components/scheduler.html', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#scheduler-week', { timeout: 15000 })
  const week = page.locator('#scheduler-week')
  const event = week.locator('.col[data-date="2026-08-10"] .event[data-id]').first()
  await event.scrollIntoViewIfNeeded()
  const box = await event.boundingBox()
  if (!box) throw new Error('event bounding box missing')
  await page.mouse.move(box.x + box.width / 2, box.y + 3)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2, box.y - 24, { steps: 4 })
  await page.mouse.up()
  await expect
    .poll(() =>
      week.evaluate((el) =>
        (el as unknown as { events: Array<{ title: string; start?: string; end?: string }> }).events.find(
          (item) => item.title === '晨会',
        ),
      ),
    )
    .toMatchObject({ start: '08:30', end: '10:00' })
  expect(errors).toEqual([])
})

test('scheduler 范围托管：range-start/end 未覆盖时派发 oas-range-request', async ({ page }) => {
  await page.goto('/components/scheduler.html', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#scheduler-span', { timeout: 15000 })
  const detail = await page.evaluate(
    () =>
      new Promise<{ startMs: number; endMs: number; reason: string }>((resolve) => {
        const el = document.querySelector('#scheduler-span')!
        el.addEventListener('oas-range-request', (e) => resolve((e as CustomEvent).detail), { once: true })
        el.setAttribute('range-start', '2026-08-10')
        el.setAttribute('range-end', '2026-08-12')
      }),
  )
  expect(detail).toMatchObject({
    startMs: new Date(2026, 7, 10).getTime(),
    endMs: new Date(2026, 7, 17).getTime(),
    reason: 'init',
  })
})

test('scheduler 资源视图 + 拖拽创建 + now 线 浏览器回归', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto('/components/scheduler.html', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#scheduler-res-day', { timeout: 15000 })

  // 单日资源视图：行 = 资源；定时事件渲染横条、全天事件渲染芯片
  const resDay = page.locator('#scheduler-res-day')
  await expect(resDay.locator('.res-row')).toHaveCount(3)
  await expect(resDay.locator('.res-row[data-resource="a"] .res-bar')).toContainText('晨会')
  await expect(resDay.locator('.res-row[data-resource="c"] .res-allDayChip')).toContainText('维护')

  // 资源分组 + 第二时区
  const grouped = page.locator('#scheduler-res-group')
  await expect(grouped.locator('.res-row.res-group')).toHaveCount(2)
  await expect(grouped.locator('.res-row.res-group .res-group-label')).toHaveText(['华东', '公共'])
  await expect(grouped.locator('.res-tick[data-tz]').first()).toBeVisible()

  // 周 × 资源矩阵：7 列日头 + 格内事件
  const resWeek = page.locator('#scheduler-res-week')
  await expect(resWeek.locator('.res-dayhead')).toHaveCount(7)
  await expect(resWeek.locator('.res-cell[data-date="2026-08-12"][data-resource="a"] .chip')).toContainText('全天巡检')

  // 拖拽创建：日视图时间格空白处拖出区间 → oas-create → 宿主 addEvent
  const create = page.locator('#scheduler-create')
  const track = create.locator('.timeview .col .track')
  await track.scrollIntoViewIfNeeded()
  const box = (await track.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + 8)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2, box.y + 104, { steps: 6 })
  await page.mouse.up()
  await expect(page.locator('#scheduler-create-output')).toContainText('oas-create')
  await expect(create.locator('.event', { hasText: '新建（拖拽）' })).toHaveCount(1)

  // now 线：含今天的时间视图渲染 nowline，show-now=false 不渲染
  const now = await page.evaluate(() => {
    const on = document.createElement('oas-scheduler') as HTMLElement & { shadowRoot: ShadowRoot }
    on.setAttribute('view', 'day')
    on.setAttribute('start-hour', '0')
    on.setAttribute('end-hour', '24')
    on.setAttribute('show-now', 'true')
    document.body.appendChild(on)
    const hasOn = on.shadowRoot.querySelector('.nowline') !== null
    const off = document.createElement('oas-scheduler') as HTMLElement & { shadowRoot: ShadowRoot }
    off.setAttribute('view', 'day')
    off.setAttribute('start-hour', '0')
    off.setAttribute('end-hour', '24')
    off.setAttribute('show-now', 'false')
    document.body.appendChild(off)
    const hasOff = off.shadowRoot.querySelector('.nowline') !== null
    on.remove()
    off.remove()
    return { hasOn, hasOff }
  })
  expect(now.hasOn, '默认显示 now 线').toBe(true)
  expect(now.hasOff, 'show-now=false 不渲染 now 线').toBe(false)

  // RTL：资源视图容器 direction=rtl
  const rtl = await page.evaluate(() => {
    const el = document.createElement('oas-scheduler') as HTMLElement & { shadowRoot: ShadowRoot }
    el.setAttribute('dir', 'rtl')
    el.setAttribute('view', 'resource')
    el.setAttribute('page-show-date', '2026-08-10')
    el.setAttribute('resources', '[{"id":"a","title":"A"}]')
    document.body.appendChild(el)
    const res = el.shadowRoot.querySelector('[part="resource"]') as HTMLElement
    const out = { hasRtl: res.hasAttribute('data-rtl'), dir: getComputedStyle(res).direction }
    el.remove()
    return out
  })
  expect(rtl.hasRtl, 'RTL 下资源视图带 data-rtl').toBe(true)
  expect(rtl.dir, 'RTL 下资源视图 direction=rtl').toBe('rtl')

  // 暗色：资源视图仍可见（类切换同步进级联；toBeVisible 自带自动等待）
  await page.evaluate(() => document.documentElement.classList.add('dark'))
  await expect(resDay.locator('.res-row[data-resource="a"] .res-bar')).toBeVisible()

  expect(errors).toEqual([])
})

// 虚拟化回归（机制与量界；视觉/交互态需浏览器人工复核）：
// - 资源行窗口：500 资源渲染行数上界 + spacer 守恒总高 + 中部滚动覆盖
// - 时间轴（小时轴）窗口：24h 刻度 DOM 上界 + gutter/track 总高守恒 + 中部滚动覆盖
// - 拖拽创建在虚拟化路径下仍派发 oas-create
test('scheduler 虚拟化：资源行/时间轴窗口量界 + 滚动覆盖 + 拖拽创建回归', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto('/components/scheduler.html', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#scheduler-basic', { timeout: 15000 })

  // —— 资源行虚拟化：500 资源（宿主限高 600px 模拟滚动视口）——
  await page.evaluate(() => {
    const el = document.createElement('oas-scheduler')
    el.id = 'scheduler-virtual-res'
    el.setAttribute('view', 'resource')
    el.setAttribute('page-show-date', '2026-08-10')
    el.setAttribute(
      'resources',
      JSON.stringify(Array.from({ length: 500 }, (_, i) => ({ id: `r${i}`, title: `资源 ${i}` }))),
    )
    document.body.appendChild(el)
    const view = el.shadowRoot!.querySelector('[part="resource"]') as HTMLElement
    view.style.maxHeight = '600px' // shadow 内元素只能内联限高（外部样式穿不进 shadow DOM）
    ;(el as unknown as { requestUpdate(): void }).requestUpdate()
  })
  const virtualRes = page.locator('#scheduler-virtual-res')
  const rowCount = await virtualRes.locator('.res-row').count()
  expect(rowCount, '500 资源渲染行数有上界（可视行 ±buffer，非全量 500）').toBeLessThanOrEqual(24)
  // 精确下界：窗口行必须铺满可视区 = ceil(600px 限高 / 37px 行高) = 17（实测 21 = 17 可视 + 4 行
  // 预渲染；预渲染量属实现细节，故取「铺满可视区」这一契约下界）
  expect(rowCount, '窗口行铺满可视区（≥ ceil(600/37) = 17）').toBeGreaterThanOrEqual(17)
  await expect(virtualRes.locator('.res-row[data-resource="r0"]').first()).toBeVisible()

  // 总高守恒：pad-top + 渲染行 × 37 + pad-bottom === 500 × 37
  const totalH = await virtualRes.evaluate((host) => {
    const s = host.shadowRoot!
    const padTop = s.querySelector<HTMLElement>('.res-pad-top')
    const padBottom = s.querySelector<HTMLElement>('.res-pad-bottom')
    const rows = s.querySelectorAll('.res-row').length
    return parseFloat(padTop?.style.height ?? '0') + rows * 37 + parseFloat(padBottom?.style.height ?? '0')
  })
  expect(totalH, 'spacer + 渲染行守恒总高 500×37').toBe(500 * 37)

  // 中部滚动覆盖：滚到第 250 行 → 中部行渲染、顶部行移出
  await virtualRes.evaluate((host) => {
    const view = host.shadowRoot!.querySelector('[part="resource"]') as HTMLElement
    view.scrollTop = 250 * 37
    view.dispatchEvent(new Event('scroll'))
  })
  await expect(virtualRes.locator('.res-row[data-resource="r250"]')).toHaveCount(1)
  await expect(virtualRes.locator('.res-row[data-resource="r0"]')).toHaveCount(0)
  // 回归：窗口平移重建不得把 scrollTop 钳回 0（清 DOM 后读 scrollTop 会强制同步布局、
  // scrollHeight 塌陷触发浏览器钳制 → 窗口永远算回首屏、用户滚动跳回顶部）
  const st = await virtualRes.evaluate(
    (host) => (host.shadowRoot!.querySelector('[part="resource"]') as HTMLElement).scrollTop,
  )
  expect(st, '窗口平移重建后 scrollTop 应保持（视图不跳回顶部）').toBe(250 * 37)

  // —— 时间轴（小时轴）虚拟化：day 视图 0-24 时（timeview 自带 max-height 640）——
  await page.evaluate(() => {
    const el = document.createElement('oas-scheduler')
    el.id = 'scheduler-virtual-day'
    el.setAttribute('view', 'day')
    el.setAttribute('page-show-date', '2026-08-10')
    el.setAttribute('start-hour', '0')
    el.setAttribute('end-hour', '24')
    document.body.appendChild(el)
  })
  const virtualDay = page.locator('#scheduler-virtual-day')
  const spanCount = await virtualDay.locator('.gutter span').count()
  expect(spanCount, '24 小时刻度按窗口渲染（DOM 上界，非全量 24）').toBeLessThanOrEqual(18)
  // 精确下界：刻度必须铺满视口 = ceil(640px timeview 高 / 48px 小时高) = 14（实测 16 = 14 + 2 格预渲染）
  expect(spanCount, '刻度铺满可视区（≥ ceil(640/48) = 14）').toBeGreaterThanOrEqual(14)

  // 总高守恒：gutter 与 track 均保持 24 × 48（滚动范围不变）
  const axisH = await virtualDay.evaluate((host) => {
    const s = host.shadowRoot!
    return {
      gutter: parseFloat(s.querySelector<HTMLElement>('.gutter')!.style.height),
      track: parseFloat(s.querySelector<HTMLElement>('.track')!.style.height),
    }
  })
  expect(axisH.gutter, 'gutter 总高守恒 24×48').toBe(24 * 48)
  expect(axisH.track, 'track 总高守恒 24×48').toBe(24 * 48)

  // 中部滚动覆盖：滚到 12:00 → 中部刻度渲染
  await virtualDay.evaluate((host) => {
    const tv = host.shadowRoot!.querySelector('[part="timeview"]') as HTMLElement
    tv.scrollTop = 12 * 48
    tv.dispatchEvent(new Event('scroll'))
  })
  await expect(virtualDay.locator('.gutter span', { hasText: '12:00' })).toHaveCount(1)

  // —— 拖拽创建在虚拟化路径下仍派发 oas-create ——
  await virtualDay.evaluate((host) => {
    ;(window as unknown as Record<string, unknown>).__schedCreateFired = false
    host.addEventListener('oas-create', () => {
      ;(window as unknown as Record<string, unknown>).__schedCreateFired = true
    })
  })
  // 宿主先滚入视口（组件位于长页底部，物理鼠标事件只落在视口内）；滚到 12:00 后
  // track（1152px）顶端在 timeview 视口上方，拖拽点取 track ∩ timeview ∩ 浏览器视口
  // 三者交集的顶部 +8px——等同真实用户在可视区内拖拽
  await virtualDay.scrollIntoViewIfNeeded()
  const geo = await virtualDay.evaluate((host) => {
    const tv = host.shadowRoot!.querySelector('[part="timeview"]') as HTMLElement
    const track = host.shadowRoot!.querySelector('.col .track') as HTMLElement
    const t = track.getBoundingClientRect()
    const v = tv.getBoundingClientRect()
    // 文档站顶栏是 fixed 覆盖层；1440×720 等较矮视口滚到底时宿主顶部会落到顶栏下方，
    // 拖拽起点必须再让开顶栏底边，否则物理鼠标实际命中 NAV（组件收不到 pointerdown）。
    const headerBottom = Math.max(
      document.querySelector('.VPNav')?.getBoundingClientRect().bottom ?? 0,
      document.querySelector('.VPNavBar')?.getBoundingClientRect().bottom ?? 0,
      // 顶栏菜单盒比 header 更高（向下溢出 16px），也要纳入命中禁区。
      document.querySelector('.VPNavMenu')?.getBoundingClientRect().bottom ?? 0,
    )
    return {
      x: t.left,
      w: t.width,
      top: Math.max(t.top, v.top, headerBottom, 0),
      bottom: Math.min(t.bottom, v.bottom, window.innerHeight),
    }
  })
  const dragY = geo.top + 8
  await page.mouse.move(geo.x + geo.w / 2, dragY)
  await page.mouse.down()
  await page.mouse.move(geo.x + geo.w / 2, dragY + 96, { steps: 6 })
  await page.mouse.up()
  await expect
    .poll(() => page.evaluate(() => (window as unknown as Record<string, unknown>).__schedCreateFired))
    .toBe(true)

  await page.evaluate(() => {
    document.getElementById('scheduler-virtual-res')?.remove()
    document.getElementById('scheduler-virtual-day')?.remove()
  })

  expect(errors, 'console 零告警').toEqual([])
})

// 虚拟化复审回归：
// - 时间轴窗口原点扣 band 高：band（列头+全天行）随全天事件数增长，scrollTop 必须先扣 band
//   再算窗口，否则滚动中部时窗口整体错位——顶部约 1 小时的刻度/事件被裁（窗口起于更晚小时）
// - 窗口重建回焦：滚动触发窗口平移重建后 shadow.activeElement 仍为同一事件 id
test('scheduler 虚拟化复审：band 高度偏移（多全天事件滚到中部顶部刻度/事件在）+ 重建回焦', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto('/components/scheduler.html', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#scheduler-basic', { timeout: 15000 })

  await page.evaluate(() => {
    const el = document.createElement('oas-scheduler')
    el.id = 'scheduler-virtual-band'
    el.setAttribute('view', 'day')
    el.setAttribute('page-show-date', '2026-08-10')
    el.setAttribute('start-hour', '0')
    el.setAttribute('end-hour', '24')
    const allDay: Array<{ date: string; title: string; start?: string; end?: string }> = Array.from(
      { length: 30 },
      (_, i) => ({ date: '2026-08-10', title: `全天事项占用行高-${i}` }),
    )
    allDay.push({ date: '2026-08-10', title: '早班检查', start: '08:00', end: '09:00' })
    el.setAttribute('events', JSON.stringify(allDay))
    document.body.appendChild(el)
  })
  const band = page.locator('#scheduler-virtual-band')

  // 前提成立：30 个全天事件换行 ≥3 行芯片（band 明显高于单行 ~33px 的基准）
  const bandH = await band.evaluate(
    (host) => (host.shadowRoot!.querySelector('.band') as HTMLElement).getBoundingClientRect().height,
  )
  expect(bandH, '30 个全天事件应撑起 band ≥90px（≥3 行芯片）').toBeGreaterThanOrEqual(90)

  // 滚到 12:00：窗口原点扣 band 后起于更早小时 → 顶部附近刻度（08:00）与事件（早班检查）必须渲染
  // （不扣 band 时窗口起于 10:00 → 08:00 刻度与 08:00-09:00 事件都被裁掉）
  await band.evaluate(() => {
    const el = document.getElementById('scheduler-virtual-band')!
    const tv = el.shadowRoot!.querySelector('[part="timeview"]') as HTMLElement
    tv.scrollTop = 12 * 48
    tv.dispatchEvent(new Event('scroll'))
  })
  await expect(band.locator('.gutter span', { hasText: '08:00' })).toHaveCount(1)
  await expect(band.locator('.col .event', { hasText: '早班检查' })).toHaveCount(1)

  // 聚焦事件条 → 再滚动触发窗口平移重建 → shadow.activeElement 仍为同一事件 id
  const focus = await band.evaluate(() => {
    const el = document.getElementById('scheduler-virtual-band')!
    const s = el.shadowRoot!
    const ev = s.querySelector<HTMLElement>('.col .event')!
    const evTitle = (ev.textContent ?? '').trim()
    const evId = ev.getAttribute('data-id')
    ev.focus()
    const active = s.activeElement as HTMLElement | null
    return {
      evTitle,
      evId,
      activeId: active?.getAttribute('data-id') ?? null,
      activeTitle: (active?.textContent ?? '').trim(),
    }
  })
  // 精确值：.col 首个事件条即「早班检查」（前置数据），聚焦后 shadow.activeElement 必须就是它
  expect([focus.evTitle, focus.activeTitle], '前置：聚焦落在「早班检查」事件条上').toEqual(['早班检查', '早班检查'])
  // 精确契约：两处取到的 data-id 相同且非空（后续「回焦」轮询以它为对照，空值会让该断言空转）
  expect(focus.activeId, '前置：聚焦事件条取得非空 data-id').toMatch(/^\S+$/)
  expect(focus.activeId).toBe(focus.evId)
  const focusId = focus.activeId
  await band.evaluate(() => {
    const el = document.getElementById('scheduler-virtual-band')!
    const tv = el.shadowRoot!.querySelector('[part="timeview"]') as HTMLElement
    tv.scrollTop = 6 * 48
    tv.dispatchEvent(new Event('scroll'))
  })
  await expect
    .poll(() =>
      band.evaluate(
        () =>
          (
            (document.getElementById('scheduler-virtual-band')!.shadowRoot!.activeElement as HTMLElement | null) ??
            undefined
          )?.getAttribute('data-id') ?? null,
      ),
    )
    .toBe(focusId)

  await page.evaluate(() => document.getElementById('scheduler-virtual-band')?.remove())
  expect(errors, 'console 零告警').toEqual([])
})

// 虚拟化终审 F1 回归：资源视图大数据量滚动帧按资源索引取数（O(窗口行 × 该行事件数)，
// 不随「窗口行数 × 事件总量」线性增长——性能量界由单测诊断计数断言，此处固化 DOM 机制面）：
// - 500 资源 × 5000+ 事件：渲染行数上界 + aria-rowcount 含「未分配」行
// - 中部滚动覆盖：r250 的 10 个事件条渲染、顶部行移出
// - 未分配归行：无 resource 与未知 resource 事件都归末行「未分配」（定时条 + 全天芯片并存）
test('scheduler 虚拟化终审：500 资源 × 5000+ 事件滚动覆盖 + 未分配归行 + console 零告警', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto('/components/scheduler.html', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#scheduler-basic', { timeout: 15000 })

  await page.evaluate(() => {
    const el = document.createElement('oas-scheduler')
    el.id = 'scheduler-virtual-index'
    el.setAttribute('view', 'resource')
    el.setAttribute('page-show-date', '2026-08-10')
    const events: Array<{ date: string; title: string; start?: string; end?: string; resource?: string }> = []
    for (let i = 0; i < 500; i++) {
      for (let j = 0; j < 10; j++) {
        const h = String(8 + j).padStart(2, '0')
        events.push({
          date: '2026-08-10',
          title: `R${i}-E${j}`,
          start: `${h}:00`,
          end: `${h}:30`,
          resource: `r${i}`,
        })
      }
    }
    for (let i = 0; i < 5; i++)
      events.push({ date: '2026-08-10', title: `未分配定时${i}`, start: '09:00', end: '09:30' })
    for (let i = 0; i < 5; i++) events.push({ date: '2026-08-10', title: `未分配全天${i}` })
    for (let i = 0; i < 5; i++)
      events.push({ date: '2026-08-10', title: `幽灵定时${i}`, start: '10:00', end: '10:30', resource: 'ghost' })
    el.setAttribute(
      'resources',
      JSON.stringify(Array.from({ length: 500 }, (_, i) => ({ id: `r${i}`, title: `资源 ${i}` }))),
    )
    el.setAttribute('events', JSON.stringify(events))
    document.body.appendChild(el)
    const view = el.shadowRoot!.querySelector('[part="resource"]') as HTMLElement
    view.style.maxHeight = '600px' // shadow 内元素只能内联限高（外部样式穿不进 shadow DOM）
    ;(el as unknown as { requestUpdate(): void }).requestUpdate()
  })
  const idx = page.locator('#scheduler-virtual-index')

  // 渲染行数上界：501 行只渲染可视窗口（600px 限高 → 可视行 ±buffer）
  const rowCount = await idx.locator('.res-row').count()
  expect(rowCount, '501 行只渲染窗口行').toBeLessThanOrEqual(24)
  // 精确下界：窗口行铺满可视区 = ceil(600px 限高 / 37px 行高) = 17（实测 21）
  expect(rowCount, '窗口行铺满可视区（≥ ceil(600/37) = 17）').toBeGreaterThanOrEqual(17)

  // aria-rowcount = 500 资源 + 1 未分配（存在无 resource / 未知 resource 事件）
  await expect(idx.locator('[role="grid"]')).toHaveAttribute('aria-rowcount', '501')

  // 中部滚动覆盖：r250 的 10 个事件条按索引渲染（滚动帧路径），顶部行移出
  await idx.evaluate((host) => {
    const view = host.shadowRoot!.querySelector('[part="resource"]') as HTMLElement
    view.scrollTop = 250 * 37
    view.dispatchEvent(new Event('scroll'))
  })
  await expect(idx.locator('.res-row[data-resource="r250"] .res-bar')).toHaveCount(10)
  await expect(idx.locator('.res-row[data-resource="r0"]')).toHaveCount(0)

  // 未分配归行：滚到末行，无 resource（定时 5 + 全天 5）与未知 resource（定时 5）都归「未分配」
  await idx.evaluate((host) => {
    const view = host.shadowRoot!.querySelector('[part="resource"]') as HTMLElement
    view.scrollTop = 500 * 37
    view.dispatchEvent(new Event('scroll'))
  })
  const unassigned = idx.locator('.res-row[data-resource=""]')
  await expect(unassigned).toHaveCount(1)
  await expect(unassigned.locator('.res-bar')).toHaveCount(10)
  await expect(unassigned.locator('.res-allDayChip')).toHaveCount(5)
  await expect(unassigned).toHaveAttribute('aria-rowindex', '501')

  await page.evaluate(() => document.getElementById('scheduler-virtual-index')?.remove())
  expect(errors, 'console 零告警').toEqual([])
})

// 资源视图默认限高：宿主只给 height=600px、不内联改 shadow 内 max-height 时，
// `.resourceview` 自身按默认 640px 形成滚动视口 → 纵向窗口化生效（渲染行有界、总高守恒）。
test('scheduler 资源视图默认限高：宿主 height=600px + 500 资源内部滚动并窗口化', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto('/components/scheduler.html', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#scheduler-basic', { timeout: 15000 })

  await page.evaluate(() => {
    const el = document.createElement('oas-scheduler')
    el.id = 'scheduler-res-height'
    el.style.height = '600px'
    el.setAttribute('view', 'resource')
    el.setAttribute('page-show-date', '2026-08-10')
    el.setAttribute(
      'resources',
      JSON.stringify(Array.from({ length: 500 }, (_, i) => ({ id: `r${i}`, title: `资源 ${i}` }))),
    )
    document.body.appendChild(el)
  })
  const host = page.locator('#scheduler-res-height')
  await expect(host.locator('.res-row').first()).toBeVisible()

  const read = () =>
    host.evaluate((h) => {
      const view = h.shadowRoot!.querySelector('[part="resource"]') as HTMLElement
      return {
        hostH: h.getBoundingClientRect().height,
        maxH: getComputedStyle(view).maxHeight,
        clientH: view.clientHeight,
        scrollH: view.scrollHeight,
        scrollTop: view.scrollTop,
        rows: h.shadowRoot!.querySelectorAll('.res-row').length,
      }
    })
  const before = await read()
  expect(before.hostH, '宿主 height=600px 生效').toBeCloseTo(600, 0)
  expect(before.maxH, '资源视图默认限高 640px（与 timeview 一致）').toBe('640px')
  // 精确契约：内部限高即实际滚动视口高 —— 视口 clientHeight 必须等于生效 max-height（实测 640，
  // 宿主 600px 不钳内层；为 0 时下一条 scrollH > clientH 会假绿）
  expect(before.clientH, '资源视图形成滚动视口：视口高 = 生效 max-height').toBe(parseFloat(before.maxH))
  expect(before.scrollH, '500 行内容超过视口：内部产生滚动').toBeGreaterThan(before.clientH + 1)
  // 窗口行数上界 = ceil(640/37)=18 可视行 + 上下预渲染 buffer 各 4（RES_ROW_BUFFER）。
  // 首屏顶部 buffer 被 clamp 到 0 时为 22；滚动到中部上下 buffer 均满 → 26 为精确上界
  expect(before.rows, '500 行只渲染可视窗口（非全量）').toBeLessThanOrEqual(26)
  // 精确下界：窗口行铺满视口 = ceil(640/37) = 18（实测 22 = 18 可视 + 4 行顶部 buffer；上界 26 已断言）
  expect(before.rows, '窗口行铺满视口（≥ ceil(640/37) = 18）').toBeGreaterThanOrEqual(18)

  // 中部滚动：行窗口平移覆盖可视区；spacer 守恒总高（scrollHeight 不随窗口重建缩水）
  // 记录写入后浏览器接受的滚动位置：断言「位置保持」而非复写像素常数
  const requestedTop = await host.evaluate((h) => {
    const view = h.shadowRoot!.querySelector('[part="resource"]') as HTMLElement
    view.scrollTop = 250 * 37
    view.dispatchEvent(new Event('scroll'))
    return view.scrollTop
  })
  await expect(host.locator('.res-row[data-resource="r250"]')).toHaveCount(1)
  await expect(host.locator('.res-row[data-resource="r0"]')).toHaveCount(0)
  const after = await read()
  expect(after.scrollTop, '窗口平移重建后 scrollTop 保持（不跳回顶部）').toBe(requestedTop)
  expect(Math.abs(after.scrollH - before.scrollH), 'scrollHeight 守恒（spacer 撑起全量总高）').toBeLessThanOrEqual(1)
  // 同上：滚动中部上下 buffer 均不被裁剪，26 为精确上界（实测 26，原 ≤24 未算双 buffer）
  expect(after.rows, '窗口行数仍有界').toBeLessThanOrEqual(26)

  // 宿主可覆盖 token：自定义属性穿透 shadow 生效
  const overridden = await host.evaluate((h) => {
    h.style.setProperty('--oas-scheduler-resource-max-height', '300px')
    const view = h.shadowRoot!.querySelector('[part="resource"]') as HTMLElement
    return getComputedStyle(view).maxHeight
  })
  expect(overridden, '--oas-scheduler-resource-max-height 可覆盖默认限高').toBe('300px')

  await page.evaluate(() => document.getElementById('scheduler-res-height')?.remove())
  expect(errors, 'console 零告警').toEqual([])
})

// 滚动容器键盘可达（axe: scrollable-region-focusable）：
// - day 视图无事件：timeview 可滚动且无可聚焦子元素
// - resource-week 空事件：resourceview 可滚动且行头为 div（无可聚焦子元素）
test('scheduler 滚动容器键盘可达：day 无事件 / resource-week 空事件 axe 零违规', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto('/components/scheduler.html', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#scheduler-basic', { timeout: 15000 })

  await page.evaluate(() => {
    const day = document.createElement('oas-scheduler')
    day.id = 'scheduler-axe-day'
    day.style.cssText = 'display:block;width:800px;margin:12px'
    day.setAttribute('view', 'day')
    day.setAttribute('page-show-date', '2026-08-10')
    day.setAttribute('start-hour', '0')
    day.setAttribute('end-hour', '24')
    document.body.appendChild(day)

    const wk = document.createElement('oas-scheduler')
    wk.id = 'scheduler-axe-resweek'
    wk.style.cssText = 'display:block;width:900px;margin:12px'
    wk.setAttribute('view', 'resource-week')
    wk.setAttribute('page-show-date', '2026-08-10')
    wk.setAttribute(
      'resources',
      JSON.stringify(Array.from({ length: 50 }, (_, i) => ({ id: `w${i}`, title: `资源 ${i}` }))),
    )
    document.body.appendChild(wk)
  })
  await page.waitForFunction(
    () => {
      const day = document.getElementById('scheduler-axe-day') as (HTMLElement & { shadowRoot?: ShadowRoot }) | null
      const wk = document.getElementById('scheduler-axe-resweek') as (HTMLElement & { shadowRoot?: ShadowRoot }) | null
      return (
        !!day?.shadowRoot?.querySelector('[part="timeview"] .gutter span') &&
        !!wk?.shadowRoot?.querySelector('[part="resource"] .res-row')
      )
    },
    undefined,
    { timeout: 15000 },
  )

  const probe = await page.evaluate(() => {
    const day = document.getElementById('scheduler-axe-day') as HTMLElement & { shadowRoot: ShadowRoot }
    const wk = document.getElementById('scheduler-axe-resweek') as HTMLElement & { shadowRoot: ShadowRoot }
    const tv = day.shadowRoot.querySelector('[part="timeview"]') as HTMLElement
    const rv = wk.shadowRoot.querySelector('[part="resource"]') as HTMLElement
    return {
      tvTab: tv.getAttribute('tabindex'),
      tvScrollH: tv.scrollHeight,
      tvClientH: tv.clientHeight,
      rvTab: rv.getAttribute('tabindex'),
      rvScrollH: rv.scrollHeight,
      rvClientH: rv.clientHeight,
    }
  })
  expect(probe.tvScrollH, 'day 无事件时 timeview 确实可滚动').toBeGreaterThan(probe.tvClientH + 1)
  expect(probe.tvTab, 'timeview 可滚动 → tabindex=0（键盘可达）').toBe('0')
  expect(probe.rvScrollH, 'resource-week 空事件时 resourceview 确实可滚动').toBeGreaterThan(probe.rvClientH + 1)
  expect(probe.rvTab, 'resourceview 可滚动 → tabindex=0（键盘可达）').toBe('0')

  const results = await new AxeBuilder({ page })
    .include('#scheduler-axe-day')
    .include('#scheduler-axe-resweek')
    .withRules(['scrollable-region-focusable'])
    .analyze()
  expect(
    results.violations.filter((v) => v.id === 'scrollable-region-focusable'),
    'axe scrollable-region-focusable 零违规',
  ).toEqual([])

  // 临时探针删除（不留 DOM）
  await page.evaluate(() => {
    document.getElementById('scheduler-axe-day')?.remove()
    document.getElementById('scheduler-axe-resweek')?.remove()
  })
  expect(errors, 'console 零告警').toEqual([])
})

test('scheduler windowed 资源切片 + 打印样式：绝对行号、窗口请求、@media print', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto('/components/scheduler.html', { waitUntil: 'domcontentloaded' })
  // 先确保组件已注册：避免 evaluate 内自定义元素同步升级 + 整页重型 demo 渲染把单个 evaluate 拖满超时
  await up(page, 'oas-scheduler')
  // 同步创建并挂载即返回；等待落定交给下方 Node 侧 expect.poll（不把等待塞进单次 evaluate）
  await page.evaluate(() => {
    const el = document.createElement('oas-scheduler')
    el.id = 'scheduler-windowed-qa'
    el.setAttribute('view', 'resource')
    el.setAttribute('page-show-date', '2026-08-10')
    el.setAttribute('windowed', '')
    el.setAttribute('total', '100')
    el.setAttribute('window-start', '40')
    el.setAttribute(
      'resources',
      JSON.stringify(Array.from({ length: 20 }, (_, i) => ({ id: `r${40 + i}`, title: `R${40 + i}` }))),
    )
    const state: { req?: unknown } = {}
    ;(window as unknown as { __schedWin?: typeof state }).__schedWin = state
    el.addEventListener('oas-window-request', (e) => {
      state.req = (e as CustomEvent).detail
    })
    document.body.appendChild(el)
  })
  const readState = () =>
    page.evaluate(() => {
      const el = document.getElementById('scheduler-windowed-qa') as (HTMLElement & { shadowRoot: ShadowRoot }) | null
      if (!el?.shadowRoot) return null
      const root = el.shadowRoot
      return {
        rowCount: root.querySelector('[role="grid"]')?.getAttribute('aria-rowcount') ?? null,
        firstIndex: root.querySelector('.res-row[data-resource="r40"]')?.getAttribute('aria-rowindex') ?? null,
        req: (window as unknown as { __schedWin?: { req?: unknown } }).__schedWin?.req ?? null,
        printCss: (window as unknown as { __oasShadowStyleText: (root: ShadowRoot) => string })
          .__oasShadowStyleText(root)
          .includes('@media print'),
        scrollTop: root.querySelector('[part="resource"]')?.scrollTop ?? 0,
        // 行高实测 + 切片起点（属性）：期望首屏滚动量 = 切片起点 × 行高，均为 DOM/属性现算
        rowH: root.querySelector<HTMLElement>('.res-row')?.getBoundingClientRect().height ?? 0,
        windowStart: Number(el.getAttribute('window-start') ?? '0'),
      }
    })
  // 首屏落定条件：行数/绝对行号/窗口请求覆盖切片 [40,60) 且 reason=init/打印样式/滚动锚定 同时成立
  await expect
    .poll(
      async () => {
        const s = await readState()
        if (!s) return null
        const winReq = s.req as { start: number; end: number; reason: string } | null
        return {
          rowCount: s.rowCount,
          firstIndex: s.firstIndex,
          coversSlice: winReq !== null && winReq.start <= 40 && winReq.end >= 60,
          reason: winReq?.reason ?? null,
          printCss: s.printCss,
          anchored: s.rowH > 0 && s.scrollTop >= s.windowStart * s.rowH,
        }
      },
      {
        timeout: 20000,
        message:
          'scheduler windowed 首屏落定：行数 100、绝对行号 41、窗口请求覆盖 [40,60) 且 reason=init、打印样式、滚动锚定',
      },
    )
    .toEqual({
      rowCount: '100',
      firstIndex: '41',
      coversSlice: true,
      reason: 'init',
      printCss: true,
      anchored: true,
    })
  const r = await readState()
  if (!r) throw new Error('scheduler-windowed-qa 未挂载 shadowRoot')
  expect(r.rowCount).toBe('100')
  // 行高契约：单日资源行 = RES_ROW_H 37px（.res-label/.res-lane min-height 36px + 1px border-block-end），
  // 与组件定高模型 / spacer / anchorWindowedScroll 同一事实源；容差 ±0.05px 吸收亚像素取整
  expect(r.rowH, '单日资源行高实测应对齐 RES_ROW_H=37px 契约').toBeCloseTo(37, 1)
  expect(r.scrollTop, `首屏应锚定到切片首行（切片起点 ${r.windowStart} × 实测行高 ${r.rowH}）`).toBeGreaterThanOrEqual(
    r.windowStart * r.rowH,
  )
  expect(r.firstIndex).toBe('41')
  // 精确契约：窗口请求必须覆盖当前切片 [40, 60)，且 reason=init（null 时下面的对象直接不等）
  const winReq = r.req as { start: number; end: number; reason: string } | null
  expect(
    { coversSlice: winReq !== null && winReq.start <= 40 && winReq.end >= 60, reason: winReq?.reason ?? null },
    `应派发覆盖切片 [40,60) 的 oas-window-request（实得 ${JSON.stringify(r.req)}）`,
  ).toEqual({ coversSlice: true, reason: 'init' })
  expect(r.printCss, '应包含 @media print').toBe(true)
  expect(errors).toEqual([])
})

// 月历窄容器：长 nowrap 标题不得撑爆 repeat(7,1fr) 轨道（.day 缺 min-width:0 的回归）。
test('scheduler 月历窄容器：长标题不撑爆 7 列、末列不越界、芯片省略', async ({ page }) => {
  await page.goto('/components/scheduler.html', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#scheduler-basic', { timeout: 15000 })
  const r = await page.evaluate(async () => {
    const el = document.getElementById('scheduler-basic') as HTMLElement & { events: unknown[] }
    el.style.width = '700px'
    el.events = [
      { date: '2026-08-01', title: '这是一个非常非常长的事件标题用于制造最小内容宽度溢出' },
      { date: '2026-08-02', title: '另一个同样很长很长的事件标题用于制造最小内容宽度溢出' },
    ]
    await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res(null))))
    const sr = el.shadowRoot!
    const grid = sr.querySelector('.grid') as HTMLElement
    const days = [...sr.querySelectorAll('.day')] as HTMLElement[]
    const g = grid.getBoundingClientRect()
    const widths = days.map((d) => Math.round(d.getBoundingClientRect().width))
    const lastRow = days.slice(-7)
    return {
      gridScroll: grid.scrollWidth,
      gridClient: grid.clientWidth,
      hostScroll: el.scrollWidth,
      hostClient: el.clientWidth,
      widths,
      lastRowRight: Math.round(Math.max(...lastRow.map((d) => d.getBoundingClientRect().right))),
      gridRight: Math.round(g.right),
      chipsInCell: [...sr.querySelectorAll('.chip')].every((c) => {
        const day = c.closest('.day')!
        return c.getBoundingClientRect().right <= day.getBoundingClientRect().right + 1
      }),
      longChipsTruncated: [...sr.querySelectorAll('.chip')]
        .filter((c) => (c.textContent ?? '').includes('非常非常长') || (c.textContent ?? '').includes('同样很长'))
        .every((c) => c.scrollWidth > c.clientWidth + 1),
    }
  })
  expect(new Set(r.widths).size, '7 列等宽').toBe(1)
  expect(r.gridScroll, '网格无横向溢出').toBeLessThanOrEqual(r.gridClient + 1)
  expect(r.hostScroll, '宿主无横向溢出').toBeLessThanOrEqual(r.hostClient + 1)
  expect(r.lastRowRight, '末列不越出网格').toBeLessThanOrEqual(r.gridRight + 1)
  expect(r.chipsInCell, '芯片外框在格内').toBe(true)
  expect(r.longChipsTruncated, '长标题被省略号截断而非撑开').toBe(true)
})

test('scheduler 打印预览：agenda 取消限高 + Chromium PDF 可生成', async ({ page, browserName }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto('/components/scheduler.html', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#scheduler-print', { timeout: 15000 })
  await page.emulateMedia({ media: 'print' })
  const style = await page.evaluate(() => {
    const el = document.getElementById('scheduler-print') as HTMLElement & {
      shadowRoot?: ShadowRoot | null
    }
    const agenda = el.shadowRoot?.querySelector('.agenda') as HTMLElement | null
    const cs = agenda ? getComputedStyle(agenda) : null
    return { maxHeight: cs?.maxHeight ?? '', overflow: cs?.overflowY ?? '' }
  })
  expect(style.maxHeight, 'print 下 agenda 不应再限高 640px').toBe('none')
  expect(style.overflow, 'print 下 agenda 应可见溢出').toBe('visible')
  if (browserName === 'chromium') {
    const pdf = await page.pdf({ format: 'A4', printBackground: true })
    expect(pdf.length, '打印预览应能生成 PDF').toBeGreaterThan(1000)
  }
  expect(errors).toEqual([])
})

test('scheduler 日视图：重叠定时事件按车道并排（不再完全叠印）', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto('/components/scheduler.html', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#scheduler-week', { timeout: 15000 })

  const r = await page.evaluate(async () => {
    const el = document.createElement('oas-scheduler') as HTMLElement & { events: unknown[] }
    el.setAttribute('view', 'day')
    el.setAttribute('page-show-date', '2026-08-10')
    el.setAttribute('start-hour', '8')
    el.setAttribute('end-hour', '18')
    el.style.width = '720px'
    el.style.height = '600px'
    document.body.appendChild(el)
    el.events = [
      { date: '2026-08-10', title: 'A', start: '09:00', end: '11:00' },
      { date: '2026-08-10', title: 'B', start: '09:30', end: '10:30' },
      { date: '2026-08-10', title: 'C', start: '12:00', end: '14:00' },
    ]
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const evs = [...(el.shadowRoot!.querySelectorAll('.timeview .col .event') as NodeListOf<HTMLElement>)]
    const rect = (t: string) => {
      const e = evs.find((x) => x.textContent === t)
      if (!e) return null
      const b = e.getBoundingClientRect()
      return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, w: b.width }
    }
    const trackEl = el.shadowRoot!.querySelector<HTMLElement>('.timeview .col .track')!
    const tb = trackEl.getBoundingClientRect()
    const track = { left: tb.left, right: tb.right, w: tb.width }
    // 3 车道场景：同一时刻三条事件
    const el3 = document.createElement('oas-scheduler') as HTMLElement & { events: unknown[] }
    el3.setAttribute('view', 'day')
    el3.setAttribute('page-show-date', '2026-08-10')
    el3.setAttribute('start-hour', '8')
    el3.setAttribute('end-hour', '18')
    el3.style.width = '720px'
    document.body.appendChild(el3)
    el3.events = ['D', 'E', 'F'].map((title) => ({ date: '2026-08-10', title, start: '09:00', end: '10:00' }))
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const evs3 = [...(el3.shadowRoot!.querySelectorAll('.timeview .col .event') as NodeListOf<HTMLElement>)]
    const tb3 = el3.shadowRoot!.querySelector<HTMLElement>('.timeview .col .track')!.getBoundingClientRect()
    const lanes3 = evs3
      .map((e) => {
        const b = e.getBoundingClientRect()
        return { left: b.left, right: b.right, w: b.width }
      })
      .sort((x, y) => x.left - y.left)
    el3.remove()
    return {
      a: rect('A'),
      b: rect('B'),
      c: rect('C'),
      host: el.getBoundingClientRect().width,
      track,
      lanes3,
      track3: { left: tb3.left, right: tb3.right },
    }
  })

  // 三条事件条是否渲染由下方几何断言承担（r.a/r.b/r.c 为 null 时访问即抛错）
  // 同一聚簇两车道：A/B 各占约半列，横向错开且有间隙，纵向仍重叠（同一时段）
  expect(r.a!.w).toBeLessThan(r.host * 0.6)
  expect(r.b!.w).toBeLessThan(r.host * 0.6)
  expect(Math.min(r.a!.right, r.b!.right) - Math.max(r.a!.left, r.b!.left)).toBeLessThanOrEqual(1)
  // 精确契约：B（09:30–10:30）整体落在 A（09:00–11:00）内 → 纵向重叠恰为 B 的整高
  expect(
    Math.min(r.a!.bottom, r.b!.bottom) - Math.max(r.a!.top, r.b!.top),
    'B 落在 A 时段内 → 纵向重叠 = B 的整高',
  ).toBeCloseTo(r.b!.bottom - r.b!.top, 0)
  // 列内 4px 外边距 + 车道间 2px 间隙（与单车道 C 同口径）
  expect(Math.abs(r.a!.left - r.track.left - 4), '首车道左缘保留 4px 外边距').toBeLessThanOrEqual(1)
  expect(Math.abs(r.track.right - r.b!.right - 4), '末车道右缘保留 4px 外边距').toBeLessThanOrEqual(1)
  expect(Math.abs(r.b!.left - r.a!.right - 2), '车道间隙 2px').toBeLessThanOrEqual(1)
  expect(Math.abs(r.c!.left - r.track.left - 4), '单车道同样保留 4px 外边距').toBeLessThanOrEqual(1)
  expect(Math.abs(r.track.right - r.c!.right - 4), '单车道右缘 4px').toBeLessThanOrEqual(1)
  // 不重叠的 C 占满整列
  expect(r.c!.w).toBeGreaterThan(r.host * 0.8)
  // 三车道：3 条等宽、起点互异、首末仍留 4px
  expect(r.lanes3).toHaveLength(3)
  expect(Math.abs(r.lanes3[0]!.w - r.lanes3[1]!.w)).toBeLessThanOrEqual(1)
  expect(Math.abs(r.lanes3[1]!.w - r.lanes3[2]!.w)).toBeLessThanOrEqual(1)
  expect(Math.abs(r.lanes3[0]!.left - r.track3.left - 4)).toBeLessThanOrEqual(1)
  expect(Math.abs(r.track3.right - r.lanes3[2]!.right - 4)).toBeLessThanOrEqual(1)
  expect(new Set(r.lanes3.map((l) => Math.round(l.left))).size, '三条车道起点互异').toBe(3)
  expect(errors).toEqual([])
})

// 早到/晚走事件必须按 start-hour..end-hour 夹取：不得越出轨道盖住列表头或下方
test('scheduler 日视图：早到/晚走事件夹取在轨道内，不盖列头', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto('/components/scheduler.html', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#scheduler-week', { timeout: 15000 })

  const r = await page.evaluate(async () => {
    const el = document.createElement('oas-scheduler') as HTMLElement & { events: unknown[] }
    el.setAttribute('view', 'day')
    el.setAttribute('page-show-date', '2026-08-10')
    el.setAttribute('start-hour', '8')
    el.setAttribute('end-hour', '18')
    el.style.width = '720px'
    el.style.height = '600px'
    document.body.appendChild(el)
    el.events = [
      { date: '2026-08-10', title: '早到', start: '07:00', end: '09:00' },
      { date: '2026-08-10', title: '晚走', start: '17:00', end: '19:00' },
      { date: '2026-08-10', title: '贴底', start: '17:45', end: '18:00' },
    ]
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const track = el.shadowRoot!.querySelector<HTMLElement>('.col[data-date="2026-08-10"] .track')!
    const head = el.shadowRoot!.querySelector<HTMLElement>('.band-col[data-date="2026-08-10"] .col-head')!
    const rect = (n: Element) => {
      const b = n.getBoundingClientRect()
      return { top: b.top, bottom: b.bottom, height: b.height }
    }
    const byTitle = new Map(
      [...el.shadowRoot!.querySelectorAll<HTMLElement>('.col[data-date="2026-08-10"] .event')].map((e) => [
        e.textContent,
        rect(e),
      ]),
    )
    const out = {
      track: rect(track),
      head: rect(head),
      early: byTitle.get('早到')!,
      late: byTitle.get('晚走')!,
      short: byTitle.get('贴底')!,
    }
    el.remove()
    return out
  })

  expect(r.early.top, '早到事件从轨道顶开始（不进入列头）').toBeGreaterThanOrEqual(r.track.top - 1)
  expect(r.early.top, '早到事件不覆盖列头').toBeGreaterThanOrEqual(r.head.bottom - 1)
  expect(r.late.bottom, '晚走事件在轨道底截止').toBeLessThanOrEqual(r.track.bottom + 1)
  expect(r.short.bottom, '贴底短事件不向下溢出').toBeLessThanOrEqual(r.track.bottom + 1)
  expect(r.early.height, '早到事件高度裁到 08:00–09:00（1 小时）').toBeCloseTo(48, 0)
  expect(r.late.height, '晚走事件高度裁到 17:00–18:00（1 小时）').toBeCloseTo(48, 0)
  expect(r.short.height, '贴底事件高度让位于剩余轨道').toBeLessThanOrEqual(12.5)
  expect(errors).toEqual([])
})

// 资源时间轴视图（第 7 档）浏览器回归：跨日事件画连续横条（不断列）+ 键盘平移回写 +
// windowed 绝对行号/spacer 守恒 + RTL + 暗色可见 + console 零告警。
// 机制与量界在单测覆盖；条视觉/悬停/拖拽手柄等感知态需浏览器人工复核。
test('scheduler 资源时间轴：跨日连续条不断列 + 键盘平移回写 + windowed 行号 + console 零告警', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto('/components/scheduler.html', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#scheduler-res-timeline', { timeout: 15000 })

  const tl = page.locator('#scheduler-res-timeline')
  // 7 天刻度；行 = 资源 + 未分配（ghost 事件归行）
  await expect(tl.locator('.res-tl-tick')).toHaveCount(7)
  await expect(tl.locator('.res-tl-row')).toHaveCount(3)
  // 跨日事件 = 一条连续横条（08-11..08-14 = 4 天），不在列边界断开。
  // 宽比断言按「相邻刻度间距」归一（轴条含行名列头，直接比轴宽会随容器宽度漂移——CI 视口下
  // 曾 0.464 < 0.5 误判红；dayW = 相邻 tick 的 x 差，与容器宽度/列头占比无关）
  const bar = tl.locator('.res-row[data-resource="a"] .res-tl-bar', { hasText: '驻场改造' })
  await expect(bar).toBeVisible()
  const dayCount = await tl.evaluate((host) => {
    const s = host.shadowRoot!
    const b = [...s.querySelectorAll<HTMLElement>('.res-row[data-resource="a"] .res-tl-bar')].find((el) =>
      el.textContent?.includes('驻场改造'),
    )
    const ticks = [...s.querySelectorAll<HTMLElement>('.res-tl-tick')]
    if (!b || ticks.length < 2) return -1 // 前置断言（toBeVisible/hasText）会先将更精确的失败
    const dayW = ticks[1]!.getBoundingClientRect().x - ticks[0]!.getBoundingClientRect().x
    return b.getBoundingClientRect().width / dayW
  })
  expect(dayCount, '跨日条宽 ≈ 4 个日格（4 天连续，无断口）').toBeGreaterThan(3.5)
  expect(dayCount, '跨日条宽 ≈ 4 个日格（4 天连续，无断口）').toBeLessThan(4.5)
  await expect(tl.locator('.res-row[data-resource=""] .res-tl-bar')).toContainText('外勤支持')

  // 键盘：聚焦横条 ArrowRight → date/endDate 整天平移并回写 events；焦点回同条
  const barId = await bar.evaluate((el) => el.getAttribute('data-id'))
  expect(barId, '前置：横条携带非空 data-id').toMatch(/^\S+$/)
  await bar.focus()
  await page.keyboard.press('ArrowRight')
  await expect
    .poll(() =>
      tl.evaluate((el) =>
        (el as unknown as { events: Array<{ title: string; date: string; endDate?: string }> }).events.find(
          (item) => item.title === '驻场改造',
        ),
      ),
    )
    .toMatchObject({ date: '2026-08-12', endDate: '2026-08-15' })
  const focusId = await tl.evaluate(
    (el) => (el.shadowRoot?.activeElement as HTMLElement | null)?.getAttribute('data-id') ?? null,
  )
  expect(focusId, '平移后焦点回同条（data-id 与拖拽前一致）').toBe(barId)

  // windowed 探针：绝对行号 + spacer 守恒（临时挂载即删，不留 DOM）
  const win = await page.evaluate(() => {
    const el = document.createElement('oas-scheduler')
    el.id = 'scheduler-tl-windowed'
    el.setAttribute('view', 'resource-timeline')
    el.setAttribute('page-show-date', '2026-08-10')
    el.setAttribute('windowed', '')
    el.setAttribute('total', '80')
    el.setAttribute('window-start', '30')
    el.setAttribute(
      'resources',
      JSON.stringify(Array.from({ length: 10 }, (_, i) => ({ id: `w${30 + i}`, title: `W${30 + i}` }))),
    )
    document.body.appendChild(el)
    const s = el.shadowRoot!
    const rowH = 61
    const padTop = parseFloat(s.querySelector<HTMLElement>('.res-pad-top')!.style.height)
    const padBottom = parseFloat(s.querySelector<HTMLElement>('.res-pad-bottom')!.style.height)
    const out = {
      rowCount: s.querySelector('[role="grid"]')?.getAttribute('aria-rowcount') ?? null,
      firstIndex: s.querySelector('.res-row[data-resource="w30"]')?.getAttribute('aria-rowindex') ?? null,
      conserved: padTop + s.querySelectorAll('.res-tl-row').length * rowH + padBottom === 80 * rowH,
    }
    el.remove()
    return out
  })
  expect(win.rowCount).toBe('80')
  expect(win.firstIndex).toBe('31')
  expect(win.conserved, 'spacer + 渲染行守恒全量总高').toBe(true)

  // RTL：容器带 data-rtl
  const rtl = await page.evaluate(() => {
    const el = document.createElement('oas-scheduler')
    el.setAttribute('dir', 'rtl')
    el.setAttribute('view', 'resource-timeline')
    el.setAttribute('page-show-date', '2026-08-10')
    document.body.appendChild(el)
    const has = (el.shadowRoot!.querySelector('[part="resource"]') as HTMLElement).hasAttribute('data-rtl')
    el.remove()
    return has
  })
  expect(rtl, 'RTL 下容器带 data-rtl').toBe(true)

  // 暗色：横条仍可见
  await page.evaluate(() => document.documentElement.classList.add('dark'))
  await expect(bar).toBeVisible()

  expect(errors, 'console 零告警').toEqual([])
})

// P0 冲突校验 + 时刻块键盘可达（真实键盘事件）：
// - conflict-check demo：重叠块（c1/c2）带 .conflict 且计算样式为虚线 outline、合法块（c3）不带
// - oas-event-conflict 有宿主可见反馈（输出行文本）
// - 时刻块真实键盘 ←/→ 整天改 date 回写（day 视图跟随翻页 + 焦点保持）、Alt+→ 缩放 end ±15 分钟
test('scheduler conflict-check 冲突标记计算样式 + 时刻块真实键盘改期回写', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto('/components/scheduler.html', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#scheduler-conflict', { timeout: 15000 })
  const conf = page.locator('#scheduler-conflict')

  // 冲突标记：只有重叠的 c1/c2 带 .conflict
  await expect(conf.locator('.timeview .event.conflict')).toHaveCount(2)
  await expect(conf.locator('.event[data-id="c3"]')).not.toHaveClass(/conflict/)

  // 计算样式：重叠块虚线 outline（宽度非 none），合法块无 outline
  const outline = await conf.evaluate((host) => {
    const s = host.shadowRoot!
    const on = s.querySelector<HTMLElement>('.event.conflict')!
    const off = s.querySelector<HTMLElement>('.event:not(.conflict)')!
    const cs = getComputedStyle(on)
    return { style: cs.outlineStyle, width: cs.outlineWidth, offStyle: getComputedStyle(off).outlineStyle }
  })
  expect(outline.style, '重叠块计算样式为虚线 outline').toBe('dashed')
  expect(outline.width, 'outline 有实际宽度（forced-colors 下同样可见的形状）').not.toBe('0px')
  expect(outline.offStyle, '合法块无 outline').toBe('none')

  // 宿主可见反馈：demo 输出行有 oas-event-conflict 文本（首帧派发）
  await expect(page.locator('#scheduler-conflict-output')).toContainText('oas-event-conflict')

  // 真实键盘改期：点击聚焦 c3 → ArrowRight 整天后移（day 视图跟随翻页 + 焦点保持 + 回写）
  await conf.locator('.col[data-date="2026-08-10"] .event[data-id="c3"]').click()
  // WebKit/Safari 点击不聚焦按钮（平台惯例）——显式 focus 保证跨引擎键盘路径确定性（按键目标才是被测对象）
  await conf.locator('.col[data-date="2026-08-10"] .event[data-id="c3"]').focus()
  await page.keyboard.press('ArrowRight')
  await expect
    .poll(() =>
      conf.evaluate((el) =>
        (el as unknown as { events: Array<{ id: string; date: string }> }).events.find((x) => x.id === 'c3'),
      ),
    )
    .toMatchObject({ date: '2026-08-11' })
  await expect(conf.locator('[part="title"]'), 'day 视图跟随翻页到 08-11').toHaveText('2026-08-11')
  await expect(conf.locator('.col[data-date="2026-08-11"] .event[data-id="c3"]')).toBeVisible()
  const focusId = await conf.evaluate(
    (el) => (el.shadowRoot?.activeElement as HTMLElement | null)?.getAttribute('data-id') ?? null,
  )
  expect(focusId, '重建后焦点回同一时刻块').toBe('c3')

  // Alt+ArrowRight 缩放 end：15:00 → 15:15（±15 分钟步进）
  await page.keyboard.press('Alt+ArrowRight')
  await expect
    .poll(() =>
      conf.evaluate((el) =>
        (el as unknown as { events: Array<{ id: string; end?: string }> }).events.find((x) => x.id === 'c3'),
      ),
    )
    .toMatchObject({ end: '15:15' })

  expect(errors, 'console 零告警').toEqual([])
})
