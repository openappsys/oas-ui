import { test, expect } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'

// 冷启动竞态对策：等到自定义元素**升级并首帧渲染**（而非 waitForSelector 默认的「可见」——
// 未升级的 <oas-gantt> 是 0 尺寸空盒子，高并发下升级被 CPU 抢占推迟 → 「可见」假失败）。
// 渲染出 .bar 才继续，超时放宽以吸收冷加载抖动。
async function waitGantt(page: Page, id: string): Promise<void> {
  await page.waitForFunction(
    (target) => {
      const el = document.getElementById(target) as (HTMLElement & { shadowRoot?: ShadowRoot | null }) | null
      return !!el && !!el.shadowRoot && !!el.shadowRoot.querySelector('.bar')
    },
    id,
    { timeout: 30000 },
  )
}

interface Rect {
  x: number
  y: number
  width: number
  height: number
}

/**
 * 等页面滚动落定：连续两次 scrollY 一致（`scrollIntoView` 触发的滚动结束后几何才可用）。
 * 用 JS 滚动而不是 `locator.scrollIntoViewIfNeeded()`：后者要求元素句柄在「等稳定 → 滚动」
 * 全程有效，见 stableRect 的说明。
 */
async function waitPageScrollSettled(page: Page): Promise<void> {
  let prev: number | null = null
  await expect
    .poll(async () => {
      const y = await page.evaluate(() => window.scrollY)
      const stable = prev !== null && y === prev
      prev = y
      return stable
    })
    .toBe(true)
}

/**
 * 取「连续两次量到同一矩形」的稳定几何。
 *
 * 存在理由：gantt 的行名/条在**窗口重建时逐帧替换**（滚动、尺寸变化、数据回填都走
 * onScroll → flushScrollWindow → renderWindow），旧节点会被摘出 DOM。Playwright 的
 * `locator.scrollIntoViewIfNeeded()` 会先「等元素连续两帧几何稳定」再滚动，一旦节点在这段
 * 期间被重建，句柄失效 → 直接抛 `Element is not attached to the DOM`（该错误不重试）——
 * 冷启动未落定时尤其容易命中。这是「虚拟列表 + 元素句柄」的固有冲突，不是产品缺陷。
 *
 * 故这里每次**重新解析 locator**（拿到当前存活节点）、量不到就继续轮询，量到几何静止才返回：
 * 语义等价于「等重新附着」，与引擎/OS/机器核数无关（不按某个时间常数校准）。
 */
async function stableRect(locator: Locator, timeout = 15_000): Promise<Rect> {
  let prev: string | null = null
  // 用持有对象而不是裸变量：poll 回调里赋值、回调外读取，对象属性不会被 TS 收窄成 null
  const holder: { rect: Rect | null } = { rect: null }
  await expect
    .poll(
      async () => {
        let box: Rect | null = null
        try {
          box = await locator.boundingBox()
        } catch {
          box = null // 节点被重建摘出：下一轮重新解析 locator
        }
        const sig = box ? [box.x, box.y, box.width, box.height].map((n) => Math.round(n)).join('|') : null
        if (box && sig !== null && sig === prev) {
          holder.rect = box
          return true
        }
        prev = sig
        return false
      },
      { timeout, intervals: [50], message: '虚拟窗口持续重建，元素几何未静止（无法取拖拽起点）' },
    )
    .toBe(true)
  if (!holder.rect) throw new Error('stableRect：轮询判真却没有记录矩形（不应发生）')
  return holder.rect
}

// gantt 浏览器回归：渲染/刻度/行树折叠/依赖连线/今日线/拖拽改期真指针操作/console 零告警/暗色
test('gantt 浏览器回归：渲染 + 刻度切换 + 折叠 + 拖拽改期 + console 零告警', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    // 口径对齐 scheduler.spec：只收 error（firefox 引擎噪音如 scroll-linked 警告/GA cookie 不属组件缺陷）
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-basic')

  const basic = page.locator('#gantt-basic')

  // 渲染：任务条 + 摘要条（WBS 缺省展开）；p2 数据 expanded:false 收起 → 先展开再断言里程碑
  await expect(basic.locator('.bars .bar[data-id="t1"]')).toBeVisible()
  await expect(basic.locator('.bars .bar[data-id="p1"].summary')).toBeVisible()
  await expect(basic.locator('.bars .bar[data-id="m1"].milestone')).toHaveCount(0)
  await basic.locator('.row-name[data-key="p2"] .toggle').click()
  await expect(basic.locator('.bars .bar[data-id="m1"].milestone')).toBeVisible()
  await expect(basic.locator('.side-body .row-name[data-key="t2"]')).toBeVisible()

  // 项目分组 + 偏差徽标：合成项目根摘要下挂根任务，行名后显示 Δ±Nd
  const project = page.locator('#gantt-project')
  await waitGantt(page, 'gantt-project')
  await expect(project.locator('.side-body .row-name[data-key="__oas_project__:Alpha"] .toggle')).toBeVisible()
  await expect(project.locator('.side-body .row-name[data-key="a1"]')).toBeVisible()
  await expect(project.locator('.side-body .row-name[data-key="a1"] .variance')).toContainText('Δ')
  await expect(project.locator('.side-body .row-name[data-key="b1"]')).toBeVisible()

  // 依赖连线（SVG path data-type）
  await expect(basic.locator('svg.links path[data-from][data-to]').first()).toBeVisible()

  // 今日线渲染（#gantt-today demo 动态注入覆盖今天的区间；基础 demo 静态 3 月数据不含今天 → 无线属预期）
  const todayDemo = page.locator('#gantt-today')
  await expect(todayDemo.locator('.today-line:not([hidden])')).toBeVisible()

  // 行树折叠：点折叠钮 → 子行消失 + expanded 写回
  const toggle = basic.locator('.row-name[data-key="p1"] .toggle')
  await toggle.click()
  await expect(basic.locator('.side-body .row-name[data-key="t2"]')).toHaveCount(0)
  const expandedAttr = await basic.evaluate((el) => el.getAttribute('expanded'))
  expect(JSON.parse(expandedAttr ?? '[]')).not.toContain('p1')
  await basic.locator('.row-name[data-key="p1"] .toggle').click()
  await expect(basic.locator('.side-body .row-name[data-key="t2"]')).toBeVisible()

  // 刻度切换（宿主 segmented → scale 属性 → oas-scale-change；监听挂在 scale demo 实例上）
  const scaleChanged = page.locator('#gantt-scale').evaluate(
    (el) =>
      new Promise<string>((resolve) => {
        el.addEventListener(
          'oas-scale-change',
          ((e: CustomEvent<{ scale: string }>) => resolve(e.detail.scale)) as EventListener,
          {
            once: true,
          },
        )
      }),
  )
  await page.locator('#gantt-scale-switch [part="item"]', { hasText: '周' }).click()
  expect(await scaleChanged).toBe('week')
  // 列窗口切片后首个渲染格可能是 blank/非周标签 → 按文本定位目标刻度单元
  await expect(page.locator('#gantt-scale .head-minor .unit', { hasText: /W\d/ }).first()).toContainText('W')
  // 切回 day
  await page.locator('#gantt-scale-switch [part="item"]', { hasText: '日' }).click()

  // 拖拽改期（真实指针）：t1 右拖 72px（2 格）→ oas-task-change 派发 + 数据写回
  // mouse 事件不自动滚动：先滚进视口
  await basic.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  // 滚动静默的真实信号：连续两次 scrollY 一致（滚动结束后几何才可用）
  await waitPageScrollSettled(page)
  const before = await basic.evaluate(
    (el) => (el as unknown as { tasks: Array<{ id: string; start: string }> }).tasks.find((t) => t.id === 't1')?.start,
  )
  const bar = basic.locator('.bars .bar[data-id="t1"]')
  const box = await bar.boundingBox()
  if (box) {
    const y = box.y + box.height / 2
    await page.mouse.move(box.x + box.width / 2, y)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2 + 72, y, { steps: 5 })
    await page.mouse.up()
  }
  const after = await basic.evaluate(
    (el) => (el as unknown as { tasks: Array<{ id: string; start: string }> }).tasks.find((t) => t.id === 't1')?.start,
  )
  expect(after, '真指针拖拽后 start 应写回前移 2 天').not.toBe(before)

  // tooltip（真实 hover）
  const bar2 = basic.locator('.bars .bar[data-id="t2"]')
  await bar2.hover()
  await expect(basic.locator('.tooltip:not([hidden])')).toBeVisible()

  // 暗色：条与今日线仍可见（类切换同步进级联；toBeVisible 自带自动等待）
  await page.evaluate(() => document.documentElement.classList.add('dark'))
  await expect(basic.locator('.bars .bar[data-id="t1"]').first()).toBeVisible()
  await expect(todayDemo.locator('.today-line:not([hidden])')).toBeVisible()

  expect(errors).toEqual([])
})

// 窗口自适应与可见性回归：默认窗口贴合数据（首任务不被起始留白推到右缘）、今日线/里程碑在视口内、
// 行名超长出省略号、跨月主刻度标签靠左可见（旧缺陷：合并格居中把标签推出视口）
test('gantt 窗口自适应/可见性回归：首任务贴近左缘 + 今日线/里程碑在视口 + 行名 ellipsis + 主刻度标签可见', async ({
  page,
}) => {
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-basic')

  const basic = page.locator('#gantt-basic')
  await basic.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  // 滚动静默 + 窗口适配完成的真实信号：首任务条已落位到时间轴左半区（即断言条件本身）
  await expect
    .poll(async () => {
      const tbodyBox = await basic.locator('.tbody').boundingBox()
      const t1Box = await basic.locator('.bars .bar[data-id="t1"]').boundingBox()
      return !!tbodyBox && !!t1Box && t1Box.x >= tbodyBox.x && t1Box.x < tbodyBox.x + tbodyBox.width / 2
    })
    .toBe(true)

  // 首任务左缘落在时间轴左半区（旧缺陷：起始留白 7 天把条推到 252px 接近右缘）
  const tbodyBox = (await basic.locator('.tbody').boundingBox())!
  const t1Box = (await basic.locator('.bars .bar[data-id="t1"]').boundingBox())!
  expect(t1Box.x).toBeGreaterThanOrEqual(tbodyBox.x)
  expect(t1Box.x).toBeLessThan(tbodyBox.x + tbodyBox.width / 2)

  // 主刻度标签靠 inline-start：文本左缘贴近合并格左缘（居中会把宽月格的标签推到格中部）
  const majorAlign = await basic
    .locator('.head-major .unit')
    .first()
    .evaluate((el) => {
      const cell = el.getBoundingClientRect()
      const range = document.createRange()
      range.selectNodeContents(el)
      const text = range.getBoundingClientRect()
      return { delta: text.left - cell.left, width: cell.width }
    })
  expect(majorAlign.delta).toBeLessThan(30)

  // 今日线在视口内（#gantt-today 数据动态覆盖今天；旧缺陷：窗口起点留白使今日线滚出视口）
  // toBeInViewport 自带自动等待（滚动落定后重试到入视口）
  const todayDemo = page.locator('#gantt-today')
  await todayDemo.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await expect(todayDemo.locator('.today-line:not([hidden])')).toBeInViewport()

  // 里程碑菱形在视口内（拖拽 demo 的 dg2；旧缺陷：滚出视口 → 整行无菱形）
  const drag = page.locator('#gantt-drag')
  await drag.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await expect(drag.locator('.bars .bar[data-id="dg2"].milestone')).toBeInViewport()
  await expect(drag.locator('.bars .bar[data-id="dg2"] .dia')).toBeVisible()

  // readonly 整图只读 demo：任务条在视口内（旧缺陷：条被推到右缘外看似空白）
  const readonly = page.locator('oas-gantt[readonly]')
  await readonly.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await expect(readonly.locator('.bars .bar[data-id="r1"]')).toBeInViewport()

  // 行名超长省略号：.name 收缩到行宽内且 ellipsis（旧缺陷：flex 子项不收缩 → 硬裁无省略号）
  const nameStyle = await drag.locator('.row-name[data-key="dg1"] .name').evaluate((el) => {
    const cs = getComputedStyle(el)
    return {
      textOverflow: cs.textOverflow,
      overflow: cs.overflow,
      clientW: el.clientWidth,
      scrollW: el.scrollWidth,
    }
  })
  expect(nameStyle.textOverflow).toBe('ellipsis')
  expect(nameStyle.overflow).toBe('hidden')
  expect(nameStyle.scrollW).toBeGreaterThan(nameStyle.clientW)

  // 条旁标签缺省不渲染（行名列已承载名称，旧缺陷：条旁重复行名）；显式 inside/right 才渲染
  await expect(basic.locator('.bars .bar[data-id="t1"] .bar-label')).toHaveCount(0)
  await expect(page.locator('oas-gantt[label-position="inside"] .bar-label').first()).toBeVisible()
  await expect(page.locator('oas-gantt[label-position="right"] .bar-label').first()).toBeVisible()

  // 轴标签抽稀：日档窄容器下相邻可见辅刻度中心距 ≥ 阈值（旧缺陷：14.4px 列宽下双位日号首尾相接）
  const scaleDemo = page.locator('#gantt-scale')
  await scaleDemo.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  // 滚动静默的真实信号：连续两次 scrollY 一致（刻度中心量测须在终态滚动位置采样）
  let prevScaleY: number | null = null
  await expect
    .poll(async () => {
      const y = await page.evaluate(() => window.scrollY)
      const stable = prevScaleY !== null && y === prevScaleY
      prevScaleY = y
      return stable
    })
    .toBe(true)
  const centers = await scaleDemo.locator('.head-minor .unit').evaluateAll((cells) =>
    cells
      .filter((c) => (c.textContent ?? '').trim() !== '')
      .map((c) => {
        const r = c.getBoundingClientRect()
        return r.left + r.width / 2
      }),
  )
  expect(centers.length, '抽稀后仍有可见刻度标签').toBeGreaterThan(2)
  for (let i = 1; i < centers.length; i++) {
    expect(centers[i]! - centers[i - 1]!, '相邻可见刻度标签不得堆叠').toBeGreaterThanOrEqual(16)
  }
})

// RTL scrollToDate 走真实浏览器 scrollLeft 负值模型（0 在最右、向左滚为负）——
// happy-dom 无 RTL 滚动布局，单测只能锁公式，负值语义必须真浏览器验证；
// 附带显式 type:"milestone" 带 end 的浏览器渲染（菱形可见，end 不渲染成条形）
test('gantt RTL scrollToDate 负值模型 + 显式 milestone 带 end 渲染菱形', async ({ page }) => {
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-basic')
  const result = await page.evaluate(async () => {
    await customElements.whenDefined('oas-gantt')
    const tasks = JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-20' }])
    const make = (dir?: string) => {
      const el = document.createElement('oas-gantt')
      if (dir) el.setAttribute('dir', dir)
      el.setAttribute('tasks', tasks)
      el.style.position = 'fixed'
      el.style.width = '400px' // 固定宽：视口半宽小于目标 x，scrollLeft 计算不被钳 0
      el.style.top = '-9999px' // 离屏挂载：有真实布局测量，不干扰页面视觉
      document.body.appendChild(el)
      return el
    }
    const ltr = make() as HTMLElement & { scrollToDate(d: string): void }
    const rtl = make('rtl') as HTMLElement & { scrollToDate(d: string): void }
    const ms = make('rtl')
    ms.setAttribute(
      'tasks',
      JSON.stringify([
        {
          id: 'm',
          name: 'M',
          start: '2026-03-05',
          end: '2026-03-10',
          type: 'milestone',
        },
      ]),
    )
    // 感知层验证：RTL 下 scrollToDate 后目标列真的落在视口内（旧缺陷：LTR 公式把视口钉在画布左端）
    const target = make('rtl') as HTMLElement & {
      scrollToDate(d: string): void
    }
    target.setAttribute('tasks', JSON.stringify([{ id: 'x', name: 'X', start: '2026-03-18', end: '2026-03-19' }]))
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    ltr.scrollToDate('2026-03-18')
    rtl.scrollToDate('2026-03-18')
    target.scrollToDate('2026-03-18')
    const tbRect = (target.shadowRoot!.querySelector('.tbody') as HTMLElement).getBoundingClientRect()
    const barRect = (target.shadowRoot!.querySelector('.bar[data-id="x"]') as HTMLElement).getBoundingClientRect()
    const centered =
      barRect.width > 0 &&
      barRect.left >= tbRect.left - 1 &&
      barRect.left + barRect.width <= tbRect.left + tbRect.width + 1
    const out = {
      rtlAttr: rtl.hasAttribute('data-rtl'),
      ltr: (ltr.shadowRoot!.querySelector('.tbody') as HTMLElement).scrollLeft,
      rtl: (rtl.shadowRoot!.querySelector('.tbody') as HTMLElement).scrollLeft,
      milestoneDiamond: !!ms.shadowRoot!.querySelector('.bar.milestone .dia'),
      milestoneW: (ms.shadowRoot!.querySelector('.bar.milestone') as HTMLElement).style.width,
      centered,
    }
    ltr.remove()
    rtl.remove()
    ms.remove()
    target.remove()
    return out
  })
  expect(result.rtlAttr).toBe(true)
  // 精确契约（镜像对称）：同一目标日期在 LTR / RTL 两个 400px 实例上滚动，scrollLeft 互为相反数
  // （时间轴镜像、视口半宽对齐同一点）；浏览器 RTL scrollLeft 存在 1px 亚像素取整，故容差 1px
  expect(
    Math.abs(result.ltr + result.rtl),
    `LTR scrollLeft ${result.ltr} 应 = −(RTL ${result.rtl})（镜像对称）`,
  ).toBeLessThanOrEqual(1)
  // RTL 负值模型：同一目标日期 scrollLeft 为负（时间轴镜像，0 在画布最右）
  expect(result.rtl).toBeLessThan(0)
  // 感知层：目标日期列滚动后落在视口内（不只是公式为负）
  expect(result.centered, 'RTL scrollToDate 后目标列应可见').toBe(true)
  expect(result.milestoneDiamond).toBe(true)
  // end 忽略：菱形容器恒 16px 宽（按 end 渲染则会是条形宽度）
  expect(result.milestoneW).toBe('16px')
})

// 行拖拽重排（真实指针）+ 基线对比渲染
test('gantt 行拖拽重排 oas-reparent + 基线对比渲染', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-reparent')

  // 基线对比：demo 页 show-baseline 实例渲染基线条
  await expect(page.locator('oas-gantt[show-baseline] .baseline').first()).toBeVisible()

  // 行重排：把 w4 拖到 w3 上半区（before），收口派发 oas-reparent
  const host = page.locator('#gantt-reparent')
  const w4 = host.locator('.row-name[data-key="w4"]')
  const w3 = host.locator('.row-name[data-key="w3"]')
  await w4.scrollIntoViewIfNeeded()
  const b4 = (await w4.boundingBox())!
  const b3 = (await w3.boundingBox())!
  await page.mouse.move(b4.x + 12, b4.y + b4.height / 2)
  await page.mouse.down()
  await page.mouse.move(b3.x + 12, b3.y + 4, { steps: 5 })
  // 落点指示线可见（评审：drop-line 曾零宽度不可见）。
  // 精确契约：横跨左侧行区 —— 宽 = 行区宽 − inset-inline-start（8 + 层级缩进）− inset-inline-end(8)
  const drop = await host.locator('.drop-line').evaluate((el) => {
    const cs = getComputedStyle(el)
    return {
      w: el.getBoundingClientRect().width,
      rowsW: (el.parentElement as HTMLElement).clientWidth,
      start: parseFloat(cs.insetInlineStart),
      end: parseFloat(cs.insetInlineEnd),
    }
  })
  expect(
    drop.w,
    `落点线宽 ${drop.w} 应 = 行区宽 ${drop.rowsW} − 起点缩进 ${drop.start} − 收尾 ${drop.end}`,
  ).toBeCloseTo(drop.rowsW - drop.start - drop.end, 0)
  await page.mouse.up()
  await expect(page.locator('#gantt-reparent-output')).toContainText('oas-reparent')

  expect(errors).toEqual([])
})

// 依赖连线交互编辑：悬停出连线点 → 真拖建依赖 → 点选删除
test('gantt 连线拖拽建依赖 + 选中 Delete 删除', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-link')

  const host = page.locator('#gantt-link')
  const l1 = host.locator('.bar[data-id="l1"]')
  const l2 = host.locator('.bar[data-id="l2"]')
  await l1.scrollIntoViewIfNeeded()
  await l1.hover()
  const endDot = l1.locator('.link-dot.link-end')
  await expect(endDot).toHaveCSS('opacity', '1')
  const dRect = (await endDot.boundingBox())!
  const b2 = (await l2.boundingBox())!
  await page.mouse.move(dRect.x + dRect.width / 2, dRect.y + dRect.height / 2)
  await page.mouse.down()
  await page.mouse.move(b2.x + 4, b2.y + b2.height / 2, { steps: 5 }) // 目标左半 → 后继 l2 依赖 l1（fs）
  await page.mouse.up()
  await expect(page.locator('#gantt-link-output')).toContainText('l1(fs)')

  // 新增连线：真实鼠标点中连线（走命中测试，防 .bars 遮挡假绿）→ 选中 → Delete 删除
  const hit = host.locator('.link-hit[data-from="l2"][data-to="l1"]')
  await expect(hit).toHaveCount(1)
  const pt = await hit.evaluate((el) => {
    const p = el as SVGPathElement
    const c = p.getPointAtLength(p.getTotalLength() / 2)
    const r = (p.ownerSVGElement as SVGSVGElement).getBoundingClientRect()
    return { x: r.left + c.x, y: r.top + c.y }
  })
  await page.mouse.click(pt.x, pt.y)
  await expect(hit).toHaveClass(/selected/)
  await page.keyboard.press('Delete')
  await expect(page.locator('#gantt-link-output')).toContainText('（无）')

  expect(errors).toEqual([])
})

// 拖拽自动滚动：拖条到视口下缘 → tbody 自动向底滚
test('gantt 拖拽到视口下缘自动滚动', async ({ page }) => {
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-virtual')
  const host = page.locator('#gantt-virtual')
  const tbody = host.locator('.tbody')
  // 滚入页面视口走 evaluate（宿主节点稳定，不参与窗口重建），随后等滚动落定；
  // 不用 `bar.scrollIntoViewIfNeeded()`——虚拟窗口重建会换掉条节点，句柄失效即硬失败（见 stableRect）
  await host.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await waitPageScrollSettled(page)
  // 容器置顶：直接写 scrollTop（引擎无关），保证首条落在 .tbody 可视区顶部
  await tbody.evaluate((el) => {
    el.scrollTop = 0
  })
  // 几何静止后再取坐标（稳态下 .tbody 不滚动，窗口不再重建）
  const bar = host.locator('.bar').first()
  const bb = await stableRect(bar)
  const tbBox = await stableRect(tbody)
  await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2)
  await page.mouse.down()
  await page.mouse.move(bb.x + bb.width / 2, tbBox.y + tbBox.height - 4, {
    steps: 8,
  })
  await page.waitForFunction(
    () => {
      const t = (
        document.getElementById('gantt-virtual') as HTMLElement & {
          shadowRoot: ShadowRoot
        }
      ).shadowRoot.querySelector('.tbody') as HTMLElement
      return t.scrollTop > 0
    },
    undefined,
    { timeout: 8000 },
  )
  const st = await host.locator('.tbody').evaluate((el) => el.scrollTop)
  // 自动滚动量随「指针停留边缘的帧数」累积（每帧步进 ≤24px，见组件 autoScrollTick），取不到精确值；
  // 下界 16px（< 单帧上限 24px）= 拖拽确实把内容推进了至少半个 40px 行高，而非 1px 抖动
  expect(st, '拖到边缘应自动滚动（下界 16px = 半个行高）').toBeGreaterThanOrEqual(16)
  await page.mouse.up()
})

// 多选：点行选中 + Shift 范围连选 → oas-selection-change 反馈
test('gantt 多选点选与 Shift 连选派发 oas-selection-change', async ({ page }) => {
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-select')
  const host = page.locator('#gantt-select')
  const out = page.locator('#gantt-select-output')
  await host.locator('.row-name[data-key="s1"]').click()
  await expect(out).toContainText('已选 1 条')
  await host.locator('.row-name[data-key="s3"]').click({ modifiers: ['Shift'] })
  await expect(out).toContainText('已选 3 条')
})

// 行 treeitem 暴露 aria-posinset / aria-setsize（同级全集）
test('gantt 行 aria-posinset/aria-setsize', async ({ page }) => {
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-select')
  const host = page.locator('#gantt-select')
  await expect(host.locator('.row-name[data-key="s1"]')).toHaveAttribute('aria-posinset', '1')
  await expect(host.locator('.row-name[data-key="s1"]')).toHaveAttribute('aria-setsize', '4')
  await expect(host.locator('.row-name[data-key="s4"]')).toHaveAttribute('aria-posinset', '4')
})

// 条上 Delete 不冒泡误删已选连线；连线键盘删除后焦点交回组件（非 body）
test('gantt 条上 Delete 不误删连线 + 删连线后焦点交回组件', async ({ page }) => {
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-link')
  const host = page.locator('#gantt-link')
  const hit = host.locator('.link-hit[data-from="l3"][data-to="l2"]')
  await expect(hit).toHaveCount(1)
  await hit.click()
  await expect(hit).toHaveClass(/selected/)
  await host.locator('.bar[data-id="l1"]').focus()
  await page.keyboard.press('Delete')
  await expect(hit, '条上 Delete 不应删连线').toHaveCount(1)
  await hit.click()
  await hit.focus()
  await page.keyboard.press('Enter')
  await expect(hit).toHaveCount(0)
  const focused = await page.evaluate(() => document.activeElement?.id)
  expect(focused, '焦点应留在组件上而非 body').toBe('gantt-link')
})

// 属性通道重写 tasks（非 property）同样剪枝选中并派发 selection-change
test('gantt 属性通道重写 tasks 剪枝选中', async ({ page }) => {
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-select')
  const host = page.locator('#gantt-select')
  const out = page.locator('#gantt-select-output')
  await host.locator('.row-name[data-key="s1"]').click()
  await host.locator('.row-name[data-key="s3"]').click({ modifiers: ['Shift'] })
  await expect(out).toContainText('已选 3 条')
  await page.evaluate(() => {
    const el = document.getElementById('gantt-select') as HTMLElement
    el.setAttribute('tasks', JSON.stringify([{ id: 's3', name: '测试', start: '2026-03-16', end: '2026-03-20' }]))
  })
  await expect(out).toContainText('已选 1 条')
  await expect(out).toContainText('s3')
})

// RTL：选中行高亮条镜像到 inline-start（右缘）
test('gantt RTL 选中行高亮条镜像', async ({ page }) => {
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-select')
  await page.evaluate(() => {
    const el = document.createElement('oas-gantt')
    el.id = 'gantt-rtl-probe'
    el.setAttribute('dir', 'rtl')
    el.setAttribute('tasks', JSON.stringify([{ id: 'r1', name: 'R1', start: '2026-03-02', end: '2026-03-06' }]))
    document.body.appendChild(el)
  })
  const probe = page.locator('#gantt-rtl-probe')
  const row = probe.locator('.row-name[data-key="r1"]')
  await expect(row).toBeVisible()
  await row.click()
  await expect(row).toHaveClass(/selected/)
  const shadow = await row.evaluate((el) => getComputedStyle(el).boxShadow)
  expect(shadow, 'RTL 下高亮条应落在 -2px（右缘）').toContain('-2px')
})

// 触屏（coarse）：重排手柄渲染（≥24px 触达）且从手柄拖拽改序
test.describe('gantt 触屏硬指针', () => {
  test.use({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 460, height: 720 },
  })
  test.skip(({ browserName }) => browserName !== 'chromium', 'coarse 触屏模拟仅 Chromium 支持')

  test('gantt 触屏手柄 ≥24px 且从手柄拖拽改序', async ({ page }) => {
    await page.goto('/components/gantt.html', {
      waitUntil: 'domcontentloaded',
    })
    await waitGantt(page, 'gantt-reparent')
    const host = page.locator('#gantt-reparent')
    const out = page.locator('#gantt-reparent-output')
    const handle = host.locator('.row-name[data-key="w4"] .row-drag')
    await expect(handle).toBeVisible()
    expect(await handle.evaluate((el) => getComputedStyle(el).minWidth)).toBe('24px')
    await handle.scrollIntoViewIfNeeded()
    const hb = (await handle.boundingBox())!
    // 拖 w4 到 w3 之上（w4 原本已在 w3 之后 → 前移一位才是真实变更）
    const target = (await host.locator('.row-name[data-key="w3"]').boundingBox())!
    await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2)
    await page.mouse.down()
    await page.mouse.move(hb.x + hb.width / 2, target.y + 4, { steps: 6 })
    await page.mouse.up()
    await expect(out).toContainText('oas-reparent')
  })
})

// 任务管理示例：命令式增删改 + creatable 行内新建（真点 + console 零 error）
test('gantt 任务管理示例：命令式增删改 + creatable 行内新建', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-tm')
  const host = page.locator('#gantt-tm')
  const out = page.locator('#gantt-tm-output')

  await expect(host.locator('.row-add')).toHaveCount(4)

  await page.locator('#gantt-tm-add').click()
  await expect(out).toContainText('addTask →')

  await host.locator('.row-name[data-key="d2"]').click()
  await page.locator('#gantt-tm-copy').click()
  await expect(out).toContainText('duplicateTask(d2)')

  await page.locator('#gantt-tm-dep').click()
  await expect(out).toContainText('依赖')

  await page.locator('#gantt-tm-fit').click()
  await expect(out).toContainText('fit →')

  // 行内「＋」新建 → 进入重命名
  await host.locator('.row-name[data-key="d1"] .row-add').first().click()
  await expect(host.locator('.rename-input')).toHaveCount(1)
  await page.keyboard.press('Escape')

  // 删除所选
  await host.locator('.row-name[data-key="d4"]').click()
  await page.locator('#gantt-tm-del').click()
  await expect(out).toContainText('removeTasks →')

  // 改（updateTasks 批量浅合并）
  await host.locator('.row-name[data-key="d1"]').click()
  await page.locator('#gantt-tm-progress').click()
  await expect(out).toContainText('updateTasks →')

  expect(errors).toEqual([])
})

// 表头随横向滚动对齐列/条：LTR 与 RTL 下滚动前后「同一条与其日期表头格」的相对位移须不变（修复 RTL 表头错位）
test('gantt 表头横向对齐（LTR/RTL 滚动不变）', async ({ page }) => {
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-select')
  const res = await page.evaluate(async () => {
    const p = (n: number) => String(n).padStart(2, '0')
    const iso = (d: Date) => `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
    const raf = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    const probe = async (dir: string, s0: number, s1: number) => {
      const el = document.createElement('oas-gantt') as HTMLElement & {
        tasks: unknown
        shadowRoot: ShadowRoot
      }
      if (dir) el.setAttribute('dir', dir)
      el.style.width = '640px'
      document.body.appendChild(el)
      const tasks = []
      for (let i = 0; i < 60; i++) {
        tasks.push({
          id: 't' + i,
          name: 'T' + i,
          start: iso(new Date(2026, 2, 2 + i)),
          end: iso(new Date(2026, 2, 4 + i)),
        })
      }
      el.tasks = tasks
      await raf()
      const sr = el.shadowRoot
      const tb = sr.querySelector('.tbody') as HTMLElement
      // 列窗口切片后 .head-minor .unit 的 DOM 序号 ≠ 全局列索引 → 按日期标签定位。
      // 轴范围 03-01..05-03 里日号 '07' 出现两次（03-07/04-07），但两个滚动位置的列窗口
      // 都只到 3 月段（≤26 列），渲染出的 '07' 唯一 → find 结果稳定
      const gap = () => {
        const cell = [...sr.querySelectorAll<HTMLElement>('.head-minor .unit')].find(
          (c) => (c.textContent ?? '').trim() === '07',
        )!
        const bar = sr.querySelector<HTMLElement>('.bar[data-id="t5"]')!
        return cell.getBoundingClientRect().left - bar.getBoundingClientRect().left
      }
      tb.scrollLeft = s0
      await raf()
      const g0 = gap()
      tb.scrollLeft = s1
      await raf()
      const g1 = gap()
      el.remove()
      return { g0, g1 }
    }
    return {
      ltr: await probe('', 0, 120),
      rtl: await probe('rtl', 0, -120),
    }
  })
  for (const [dir, d] of Object.entries(res)) {
    // 滚动前后相对位移不变（修复前 RTL 会漂移 maxScroll 像素）
    expect(Math.abs(d.g1 - d.g0), `${dir} 表头-条相对位移应滚动不变`).toBeLessThanOrEqual(1)
  }
})

// 横向列虚拟化：3 年 day 档（≈1100 列）表头/背景格只渲染窗口列（远小于总列数），
// 滚到时间轴中部后窗口平移且可视区仍有刻度覆盖（切片不得漏掉可视列）
test('gantt 长跨度列虚拟化：表头格数有上界 + 滚动后窗口平移覆盖可视区', async ({ page }) => {
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-basic')
  const res = await page.evaluate(async () => {
    const raf = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    const el = document.createElement('oas-gantt') as unknown as HTMLElement & {
      tasks: unknown
      units: Array<{ startMs: number }>
      scrollToDate(d: string): void
      shadowRoot: ShadowRoot
    }
    el.style.width = '600px'
    el.style.position = 'fixed'
    el.style.top = '-9999px' // 离屏挂载：有真实布局测量，不干扰页面视觉
    document.body.appendChild(el)
    el.tasks = [{ id: 'a', name: 'A', start: '2026-01-01', end: '2028-12-31' }]
    await raf()
    const sr = el.shadowRoot!
    const tb = sr.querySelector('.tbody') as HTMLElement
    const tbRect = () => tb.getBoundingClientRect()
    const hasCoverage = () =>
      [...sr.querySelectorAll<HTMLElement>('.head-minor .unit')].some((c) => {
        const r = c.getBoundingClientRect()
        return r.left < tbRect().right && r.right > tbRect().left
      })
    const before = {
      units: el.units.length,
      minors: sr.querySelectorAll('.head-minor .unit').length,
      coverage: hasCoverage(),
    }
    el.scrollToDate('2027-06-15')
    // scroll 事件 → onScroll → rAF 合帧重建列窗口（等待窗口追上滚动位置）
    await raf()
    await raf()
    const firstUnit = sr.querySelector<HTMLElement>('.head-minor .unit')!
    const after = {
      scrollLeft: tb.scrollLeft,
      minors: sr.querySelectorAll('.head-minor .unit').length,
      coverage: hasCoverage(),
      // 视口宽 / 单列宽（列窗口下界 = ceil(视口宽 / 列宽)）
      clientW: tb.clientWidth,
      colW: parseFloat(firstUnit.style.width),
    }
    el.remove()
    return { before, after }
  })
  expect(res.before.units, '3 年 day 档 ≈1100 列').toBeGreaterThan(1000)
  expect(res.before.minors, '窗口列远小于总列数').toBeLessThan(200)
  expect(res.before.coverage, '未滚动时可视区有刻度覆盖').toBe(true)
  expect(res.after.scrollLeft, 'scrollToDate 已滚动').not.toBe(0)
  expect(res.after.minors, '滚到中部后窗口格数仍有上界').toBeLessThan(200)
  // 精确下界：列窗口必须铺满可视区 = ceil(视口宽 / 列宽)；实测 32（含前后预渲染列，预渲染量随
  // 滚动位置裁剪，故不能取精确值；上界 200 已断言）
  expect(res.after.minors, '滚到中部后列窗口覆盖整屏').toBeGreaterThanOrEqual(
    Math.ceil(res.after.clientW / res.after.colW),
  )
  expect(res.after.coverage, '滚到中部后可视区仍有刻度覆盖').toBe(true)
})

// 宿主容器变宽（无滚动）→ 列窗口必须扩展到新右缘：长跨度下自适应列宽被钳在 SCALE_MIN_COL，
// 旧实现只比较 displayColW（不变）→ 早退跳过列窗口/表头重算 → 时间轴右侧露白
test('gantt 容器变宽：列窗口扩展覆盖新右缘（无滚动不露白）', async ({ page }) => {
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-basic')
  const res = await page.evaluate(async () => {
    const raf = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    const el = document.createElement('oas-gantt') as HTMLElement & {
      tasks: unknown
      shadowRoot: ShadowRoot
    }
    el.style.cssText = 'position:fixed;top:-9999px;left:0;width:600px' // 离屏：有真实布局测量
    document.body.appendChild(el)
    el.tasks = [{ id: 'a', name: 'A', start: '2026-01-01', end: '2028-12-31' }]
    await raf()
    const sr = el.shadowRoot!
    const tb = sr.querySelector('.tbody') as HTMLElement
    const probe = () => {
      const units = [...sr.querySelectorAll<HTMLElement>('.head-minor .unit')]
      const last = units[units.length - 1]
      return {
        clientW: tb.clientWidth,
        count: units.length,
        lastRight: last ? last.getBoundingClientRect().right : Number.NEGATIVE_INFINITY,
        tbRight: tb.getBoundingClientRect().right,
      }
    }
    const narrow = probe()
    // 宿主容器变宽：不滚动、不改数据 → ResizeObserver 回调路径重算列窗口
    el.style.width = '1200px'
    await raf()
    await raf()
    const wide = probe()
    el.remove()
    return { narrow, wide }
  })
  expect(res.wide.clientW, '容器变宽后 tbody 视口变宽').toBeGreaterThan(res.narrow.clientW)
  expect(
    res.wide.lastRight,
    `最后可见刻度右缘应覆盖变宽后的视口右缘（wide.last=${res.wide.lastRight.toFixed(0)} wide.tbRight=${res.wide.tbRight.toFixed(0)}）`,
  ).toBeGreaterThanOrEqual(res.wide.tbRight - 1)
  expect(res.wide.count, '可见刻度格数随窗口扩展增加').toBeGreaterThan(res.narrow.count)
})

// 宿主容器变高（无滚动）→ 行窗口必须补齐新视口：旧实现 onViewportResize 只比较
// 「视口宽 + displayColW」，高度变化早退跳过 renderWindow → 底部露白直到滚动才重建。
// 行窗口与列窗口同因（视口尺寸快照判据），一并兜住
test('gantt 容器变高：行窗口扩展覆盖新视口底部（无滚动不露白）', async ({ page }) => {
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-basic')
  await page.evaluate(async () => {
    const raf = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    const el = document.createElement('oas-gantt') as HTMLElement & {
      tasks: unknown
      shadowRoot: ShadowRoot
    }
    el.id = 'gantt-grow-h'
    el.style.cssText = 'position:fixed;top:-9999px;left:0;width:600px;--oas-gantt-height:200px' // 离屏：有真实布局测量
    document.body.appendChild(el)
    el.tasks = Array.from({ length: 60 }, (_, i) => ({
      id: 'g' + i,
      name: 'G' + i,
      start: '2026-01-01',
      end: '2026-03-31',
    }))
    await raf()
  })
  const probe = () =>
    page.evaluate(() => {
      const el = document.getElementById('gantt-grow-h') as (HTMLElement & { shadowRoot: ShadowRoot }) | null
      if (!el) return null
      const sr = el.shadowRoot
      const tb = sr.querySelector('.tbody') as HTMLElement
      const names = [...sr.querySelectorAll<HTMLElement>('.side-body .row-name')]
      const last = names[names.length - 1]
      return {
        scrollTop: tb.scrollTop,
        clientH: tb.clientHeight,
        rows: names.length,
        lastBottom: last ? last.getBoundingClientRect().bottom : Number.NEGATIVE_INFINITY,
        tbBottom: tb.getBoundingClientRect().bottom,
      }
    })
  const before = await probe()
  // 容器变高：零滚动、零数据变化 → ResizeObserver 回调路径（onViewportResize）补行窗口
  await page.evaluate(() => {
    document.getElementById('gantt-grow-h')!.style.setProperty('--oas-gantt-height', '560px')
  })
  await page.waitForFunction(
    () => {
      const el = document.getElementById('gantt-grow-h') as (HTMLElement & { shadowRoot: ShadowRoot }) | null
      if (!el) return false
      const tb = el.shadowRoot.querySelector('.tbody') as HTMLElement
      const names = el.shadowRoot.querySelectorAll('.side-body .row-name')
      const last = names[names.length - 1] as HTMLElement | undefined
      return !!last && last.getBoundingClientRect().bottom >= tb.getBoundingClientRect().bottom - 2
    },
    undefined,
    { timeout: 8000 },
  )
  const after = (await probe())!
  await page.evaluate(() => document.getElementById('gantt-grow-h')?.remove())
  expect(after.scrollTop, '零滚动（行窗口补齐不依赖滚动事件）').toBe(0)
  expect(after.clientH, 'tbody 视口已变高').toBeGreaterThan(before!.clientH)
  expect(after.rows, '渲染行数随视口变高增加（旧行窗口不补则此断言红）').toBeGreaterThan(before!.rows)
  expect(
    after.lastBottom,
    `最后可见行底缘应覆盖变高后的视口底部（last=${after.lastBottom.toFixed(0)} tb=${after.tbBottom.toFixed(0)}）`,
  ).toBeGreaterThanOrEqual(after.tbBottom - 2)
})

// 增强示例：auto-schedule 联动 + 框选 + 拖拽建任务（真点 + console 零 error）
test('gantt 增强示例：auto-schedule 联动 + 框选 + 拖拽建任务', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-auto')
  const host = page.locator('#gantt-auto')
  await host.evaluate((el) => {
    ;(el as HTMLElement).scrollIntoView({ block: 'center' })
  })
  const colW = await host.evaluate((el) => (el as unknown as { colW(): number }).colW())

  // 1) auto-schedule：拖 a2 右移 3 格 → a3 顺延
  const startOf = (id: string) =>
    host.evaluate(
      (el, i) =>
        (el as unknown as { tasks: Array<{ id: string; start: string }> }).tasks.find((t) => t.id === i)!.start,
      id,
    )
  const before = await startOf('a3')
  const a2 = (await host.locator('.bar[data-id="a2"]').boundingBox())!
  await page.mouse.move(a2.x + a2.width / 2, a2.y + a2.height / 2)
  await page.mouse.down()
  await page.mouse.move(a2.x + a2.width / 2 + 3 * colW, a2.y + a2.height / 2, {
    steps: 8,
  })
  await page.mouse.up()
  const after = await startOf('a3')
  expect(after > before, `a3 应随 a2 顺延（${before} → ${after}）`).toBe(true)

  // 2) 框选：左侧列表空白纵向拖 → 选中多行
  const side = (await host.locator('.side-body').boundingBox())!
  await page.mouse.move(side.x + side.width / 2, side.y + side.height - 6)
  await page.mouse.down()
  await page.mouse.move(side.x + side.width / 2, side.y + 4, { steps: 8 })
  await page.mouse.up()
  const selCount = await host.evaluate((el) => (el as unknown as { selection: string[] }).selection.length)
  expect(selCount, '框选应选中多行').toBeGreaterThanOrEqual(2)

  // 3) 拖拽建任务：时间轴空白拖出区间 → 任务数 +1
  const count = () => host.evaluate((el) => (el as unknown as { tasks: unknown[] }).tasks.length)
  const before2 = await count()
  const tb = (await host.locator('.tbody').boundingBox())!
  const yEmpty = tb.y + tb.height - 8
  await page.mouse.move(tb.x + 40, yEmpty)
  await page.mouse.down()
  await page.mouse.move(tb.x + 40 + 3 * colW, yEmpty, { steps: 8 })
  await page.mouse.up()
  expect(await count(), '空白拖出区间应新建 1 条').toBe(before2 + 1)

  expect(errors).toEqual([])
})

// 排程深化示例：关键路径高亮（k1/k2 关键、k3 有时差不高亮）
test('gantt 排程深化示例：关键路径高亮', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-critical')
  const host = page.locator('#gantt-critical')
  const critical = await host.evaluate((el) =>
    [...(el as HTMLElement & { shadowRoot: ShadowRoot }).shadowRoot.querySelectorAll('.bar.critical')].map(
      (b) => (b as HTMLElement).dataset.id,
    ),
  )
  expect(critical.sort()).toEqual(['k1', 'k2'])
  expect(errors).toEqual([])
})

// 宿主集成配方 demo：编辑弹窗（双击条→弹窗→保存写回）+ 导出 JSON
test('gantt 集成配方：编辑弹窗写回 + 导出 JSON', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-edit')
  const host = page.locator('#gantt-edit')
  await host.evaluate((el) => {
    ;(el as HTMLElement).scrollIntoView({ block: 'center' })
  })
  // 双击条打开弹窗，且表单控件已回填该任务名（配方选择器须命中控件而非 form-item）
  await host.locator('.bar[data-id="e2"]').dblclick()
  await expect(page.locator('#gantt-edit-modal')).toHaveAttribute('visible', '')
  const nameInput = page.locator('#gantt-edit-form oas-input[name="name"] input')
  await expect(nameInput).toHaveValue('开发（李四 + 未登记 ghost）')
  // 改名 → 弹窗「确定」（oas-ok → form.submit）→ updateTask 写回
  await nameInput.fill('开发（改）')
  await page.evaluate(() => {
    document.getElementById('gantt-edit-modal')!.dispatchEvent(new CustomEvent('oas-ok'))
  })
  await expect
    .poll(async () =>
      host.evaluate(
        (el) =>
          (el as unknown as { tasks: Array<{ id: string; name: string }> }).tasks.find((t) => t.id === 'e2')!.name,
      ),
    )
    .toBe('开发（改）')

  // 导出 JSON
  await page.locator('#gantt-export').scrollIntoViewIfNeeded()
  await page.evaluate(() => {
    document.getElementById('gantt-export')!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
  await expect(page.locator('#gantt-export-output')).toContainText('x1')

  expect(errors).toEqual([])
})

// 工作日日历：拖前置 → 后置吸附到工作日（跳周末）；连线 lag 标签可见
test('gantt 工作日日历：前推吸附工作日 + lag 标签', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-workdays')
  const host = page.locator('#gantt-workdays')
  await host.evaluate((el) => {
    ;(el as HTMLElement).scrollIntoView({ block: 'center' })
  })
  const colW = await host.evaluate((el) => (el as unknown as { colW(): number }).colW())
  // 连线 lag 标签（+2）
  await expect(host.locator('text.link-label')).toHaveCount(1)
  // 拖 w1 右移，w2 应吸附到工作日（周一~周五）
  const w1 = (await host.locator('.bar[data-id="w1"]').boundingBox())!
  await page.mouse.move(w1.x + w1.width / 2, w1.y + w1.height / 2)
  await page.mouse.down()
  await page.mouse.move(w1.x + w1.width / 2 + 6 * colW, w1.y + w1.height / 2, {
    steps: 10,
  })
  await page.mouse.up()
  const res = await host.evaluate((el) => {
    const t = (el as unknown as { tasks: Array<{ id: string; start: string }> }).tasks.find((x) => x.id === 'w2')!
    const d = new Date(t.start)
    return { start: t.start, day: d.getDay() }
  })
  expect(res.start, '后置应被前推').not.toBe('2026-03-09')
  expect([1, 2, 3, 4, 5], `吸附到工作日（实得 ${res.start} 周${res.day}）`).toContain(res.day)

  expect(errors).toEqual([])
})

// auto-schedule × show-critical-path 组合：拖前置后关键链高亮
test('gantt auto-schedule + show-critical-path 组合高亮', async ({ page }) => {
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-select')
  const res = await page.evaluate(async () => {
    const el = document.createElement('oas-gantt') as HTMLElement & {
      tasks: unknown
      shadowRoot: ShadowRoot
    }
    el.setAttribute('auto-schedule', '')
    el.setAttribute('show-critical-path', '')
    el.style.width = '600px'
    document.body.appendChild(el)
    el.tasks = [
      { id: 'c1', name: 'C1', start: '2026-03-02', end: '2026-03-04' },
      {
        id: 'c2',
        name: 'C2',
        start: '2026-03-05',
        end: '2026-03-09',
        dependencies: [{ id: 'c1' }],
      },
      {
        id: 'c3',
        name: 'C3',
        start: '2026-03-05',
        end: '2026-03-06',
        dependencies: [{ id: 'c1' }],
      },
    ]
    const raf = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    await raf()
    const ids = [...el.shadowRoot.querySelectorAll('.bar.critical')].map((b) => (b as HTMLElement).dataset.id)
    el.remove()
    return ids.sort()
  })
  expect(res).toEqual(['c1', 'c2'])
})

// height 属性映射 --oas-gantt-height（与 oas-resource 同协议）：属性值生效（rect 高 = 盒高 260 +
// 上下边框 = 262，旧行为属性完全无效恒 320）、缺省回落 320、宿主自身 height 内联始终优先（组件不
// 触碰）、移除属性归零回落。
// 真实布局断言（getBoundingClientRect）——happy-dom 无布局，单测只能锁「变量写入」机制
test('gantt height 属性映射 --oas-gantt-height：属性生效/缺省 320/宿主内联优先/移除归零', async ({ page }) => {
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-basic')
  const res = await page.evaluate(async () => {
    await customElements.whenDefined('oas-gantt')
    const raf = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    const tasks = JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-06' }])
    const make = (heightAttr?: string, inlineHeight?: string) => {
      const el = document.createElement('oas-gantt') as HTMLElement & {
        shadowRoot: ShadowRoot
      }
      el.setAttribute('tasks', tasks)
      if (heightAttr != null) el.setAttribute('height', heightAttr)
      el.style.cssText = `position:fixed;top:-9999px;left:0;width:600px${inlineHeight ? `;height:${inlineHeight}` : ''}`
      document.body.appendChild(el)
      return el
    }
    const withAttr = make('260')
    const noAttr = make()
    const inlineHost = make(undefined, '400px') // 宿主内联 height、无 height 属性
    await raf()
    const read = (el: HTMLElement) => ({
      v: el.style.getPropertyValue('--oas-gantt-height'),
      h: Math.round(el.getBoundingClientRect().height),
      inlineHeight: el.style.height,
    })
    const out = {
      withAttr: read(withAttr),
      noAttr: read(noAttr),
      inlineHost: read(inlineHost),
    }
    // 移除属性 → 组件自写值归零，回落 token 缺省 320
    withAttr.removeAttribute('height')
    await raf()
    const afterRemove = read(withAttr)
    withAttr.remove()
    noAttr.remove()
    inlineHost.remove()
    return { ...out, afterRemove }
  })
  // rect 高口径（实测 + 源码确认）：height: var(--oas-gantt-height, 320px) 设在内部 .gantt 上
  // （content-box），上下边框（各 1px）也在 .gantt 上 → token 通道 rect = 盒高 + 2（默认 320 → 322）；
  // 宿主自身无边框，宿主内联 height 是 border-box 高 → 内联通道 rect = 内联值。故 token 通道高度
  // 用差值/加边框口径断言，不把 CSS 盒高直接当 rect 高。base 取无属性回落态，borderOffset 记录边框贡献。
  const base = res.noAttr.h
  const borderOffset = base - 320
  expect(borderOffset, '无 height 属性 → 回落 token 缺省 320（rect = 320 + .gantt 上下边框 = 322）').toBe(2)
  expect(res.withAttr.v, 'height="260" → 组件写 --oas-gantt-height:260px').toBe('260px')
  expect(
    base - res.withAttr.h,
    'height="260" → 盒高 320−60=260，rect = 260 + 边框（旧缺陷属性无效时盒高恒 320，差值为 0）',
  ).toBe(60)
  expect(res.withAttr.inlineHeight, '宿主 height 内联未被组件触碰').toBe('')
  expect(res.noAttr.v, '无 height 属性 → 组件不写变量（宿主 token 通道不受影响）').toBe('')
  expect(res.inlineHost.v, '无 height 属性 → 组件不写变量').toBe('')
  expect(res.inlineHost.inlineHeight, '宿主内联 height 原样保留').toBe('400px')
  expect(
    res.inlineHost.h,
    '宿主内联 height:400px 优先（无属性）→ 宿主无边框、内联 height 即 border-box 高 → rect = 400（内部 .gantt 回落 322 不撑满）',
  ).toBe(400)
  expect(res.afterRemove.v, '移除 height 属性 → 自写值归零').toBe('')
  expect(res.afterRemove.h, '移除后回落 token 缺省 320（rect 与默认态一致）').toBe(base)
})

// height token 通道（宿主 class 规则 --oas-gantt-height，无 height 属性）：宿主 token 生效 → height 属性
// 接管 → 移除属性回落宿主 token。真实几何 + 边框口径（token 挂在内部 .gantt 上，rect = 盒高 + 上下边框 2）
test('gantt height token 通道：宿主 token 500 → height="480" 接管 → 移除回落 500', async ({ page }) => {
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-basic')
  // 宿主元素级 class 规则设置 --oas-gantt-height（无 height 属性 → 组件不写该变量）
  await page.addStyleTag({
    content: '.gantt-h-token { --oas-gantt-height: 500px }',
  })
  const res = await page.evaluate(async () => {
    await customElements.whenDefined('oas-gantt')
    const raf = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    const tasks = JSON.stringify([{ id: 'a', name: 'A', start: '2026-03-02', end: '2026-03-06' }])
    const make = (cls: string | null): HTMLElement & { requestUpdate(): void; shadowRoot: ShadowRoot } => {
      const el = document.createElement('oas-gantt') as HTMLElement & {
        requestUpdate(): void
        shadowRoot: ShadowRoot
      }
      if (cls) el.classList.add(cls)
      el.setAttribute('tasks', tasks)
      el.style.cssText = 'position:fixed;top:-9999px;left:0;width:600px'
      document.body.appendChild(el)
      return el
    }
    const def = make(null)
    const el = make('gantt-h-token')
    await raf()
    const h = (e: HTMLElement) => Math.round(e.getBoundingClientRect().height)
    const v = (e: HTMLElement) => e.style.getPropertyValue('--oas-gantt-height')
    const before = { h: h(el), v: v(el) }
    el.setAttribute('height', '480')
    el.requestUpdate()
    await raf()
    const attr = { h: h(el), v: v(el) }
    el.removeAttribute('height')
    el.requestUpdate()
    await raf()
    const after = { h: h(el), v: v(el) }
    const out = { defH: h(def), before, attr, after }
    def.remove()
    el.remove()
    return out
  })
  const borderOffset = res.defH - 320
  expect(borderOffset, '无 height 属性 → 回落 token 缺省 320（rect = 320 + .gantt 上下边框 = 322）').toBe(2)
  expect(res.before.v, '无 height 属性 → 组件不写变量，宿主 class token 生效').toBe('')
  expect(res.before.h, '宿主 token 500 → rect = 500 + 边框 2 = 502').toBe(500 + borderOffset)
  expect(res.attr.v, 'height="480" → 组件接管变量').toBe('480px')
  expect(res.attr.h, 'height="480" → rect = 480 + 边框 2 = 482').toBe(480 + borderOffset)
  expect(res.after.v, '移除属性 → 自写值归零').toBe('')
  expect(res.after.h, '回落宿主 token 500 → rect 502（不残留 480）').toBe(500 + borderOffset)
})

// windowed（服务端行窗口模式）+ 宿主托管时间范围（range-start/range-end）浏览器回归：
// 真实布局路径下——① 首帧 init 派发 oas-window-request（tasks 未装载）→ 宿主按请求区间精确
// 回填（真实宿主行为：读 detail.start/end）→ 覆盖后不再重复派发；② 滚出装载区 → 派发 scroll
// 请求（绝对行区间）；③ 宿主回填新窗口 → 新切片按**绝对行号**渲染；④ 轴托管：首帧 need 前扩
// 1 视口宽越出轴头派发 oas-range-request（reason=init，可视列窗贴轴起点 ±1 视口宽必越出——
// 与 oas-resource 同设计），滚到轴端派发（reason=scroll）。happy-dom 单测只锁机制（无布局），
// 本 spec 补真实滚动/布局感知层。
// 事件监听必须在 appendChild **之前**挂：首帧 update() 在 connectedCallback 内同步跑完，
// init 请求在 appendChild 返回前已派发（后挂监听会漏掉 init 请求 → coveredAfterFill 假失败）。
test('gantt windowed：滚动派发行窗口请求 + 绝对行回填 + 轴端 range 请求', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  // 组件就绪信号：custom element 升级 + 首帧**结构性元素**（.tbody）存在——不依赖 demo 数据的
  // 任务条（本用例 fixture 自建实例，gantt-basic 有无 .bar 与 windowed 机制无关）
  await page.waitForFunction(
    () => {
      const el = document.getElementById('gantt-basic') as (HTMLElement & { shadowRoot?: ShadowRoot | null }) | null
      return !!el && !!el.shadowRoot && !!el.shadowRoot.querySelector('.tbody')
    },
    undefined,
    { timeout: 30000 },
  )
  const res = await page.evaluate(async () => {
    await customElements.whenDefined('oas-gantt')
    const raf = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    const el = document.createElement('oas-gantt') as HTMLElement & {
      shadowRoot: ShadowRoot
    }
    el.setAttribute('windowed', '')
    el.setAttribute('total', '500')
    el.setAttribute('window-start', '0')
    el.setAttribute('height', '200') // 视口 200/40 = 5 行
    el.setAttribute('row-height', '40')
    // 宽轴托管（两年）：轴头/轴尾按 need ± 1 视口宽评估
    el.setAttribute('range-start', '2026-01-01')
    el.setAttribute('range-end', '2027-12-31')
    el.style.cssText = 'position:fixed;top:-9999px;left:0;width:600px' // 离屏：有真实布局测量
    const slice = (start: number, len: number): string =>
      JSON.stringify(
        Array.from({ length: len }, (_, i) => ({
          id: 't' + (start + i),
          name: '任务' + (start + i),
          start: `2026-03-${String((i % 27) + 1).padStart(2, '0')}`,
          end: `2026-03-${String((i % 27) + 2).padStart(2, '0')}`,
        })),
      )
    const winReqs: Array<{ start: number; end: number; reason: string }> = []
    const rangeReqs: Array<{ startMs: number; endMs: number; reason: string }> = []
    el.addEventListener('oas-window-request', (e) => {
      const d = (e as CustomEvent).detail
      winReqs.push({ start: d.start, end: d.end, reason: d.reason })
    })
    el.addEventListener('oas-range-request', (e) => {
      const d = (e as CustomEvent).detail
      rangeReqs.push({ startMs: d.startMs, endMs: d.endMs, reason: d.reason })
    })
    document.body.appendChild(el)
    // 首帧 init：tasks 未装载 → 期望区间自绝对行 0 起、越出空装载区
    const initReq = winReqs[0] ?? null
    // 宿主喂首屏切片 [0,6)（窄于期望区间）→ 同 need 去重，不重复派发
    el.setAttribute('tasks', slice(0, 6))
    await raf()
    const afterInit = winReqs.length
    // ① 宿主按 init 请求区间精确回填（覆盖期望区间）→ 不再重复派发
    if (initReq) el.setAttribute('tasks', slice(initReq.start, initReq.end - initReq.start))
    await raf()
    const coveredAfterFill = !!initReq && initReq.reason === 'init' && winReqs.length === afterInit
    // 轴托管首帧：need 前扩越出轴头 → 派发（reason=init；与 oas-resource 同设计）
    const rangeInit = rangeReqs[0] ?? null
    // ② 滚出装载区 → 派发 scroll 请求（绝对行区间）
    const tb = el.shadowRoot.querySelector('.tbody') as HTMLElement
    tb.scrollTop = 1200 // 行 30
    tb.dispatchEvent(new Event('scroll'))
    await raf()
    await raf()
    const scrollReq = winReqs.find((r) => r.reason === 'scroll') ?? null
    // ③ 宿主按请求回填新窗口 [100,117) + 滚到该窗口 → 绝对行号渲染（行 100 的 top = 100 × 40）
    el.setAttribute('window-start', '100')
    el.setAttribute('tasks', slice(100, 17))
    tb.scrollTop = 4000 // 行 100
    tb.dispatchEvent(new Event('scroll'))
    await raf()
    await raf()
    const firstName = el.shadowRoot.querySelector('.side-body .row-name') as HTMLElement | null
    // ④ 滚到时间轴最右端（可视时间窗贴近 range-end）→ 派发 range 请求
    const rangeBeforeEnd = rangeReqs.length
    tb.scrollLeft = tb.scrollWidth - tb.clientWidth
    tb.dispatchEvent(new Event('scroll'))
    await raf()
    await raf()
    const rangeAtEnd = rangeReqs.length > rangeBeforeEnd
    const out = {
      initReq,
      coveredAfterFill,
      rangeInit,
      scrollReq,
      absKey: firstName?.getAttribute('data-key') ?? '',
      absTop: firstName?.style.top ?? '',
      rangeAtEnd,
      rangeReason: rangeReqs[rangeReqs.length - 1]?.reason ?? '',
    }
    el.remove()
    return out
  })
  // 首帧 init 请求：reason=init、绝对半开区间自 0 起、越出首屏切片（未覆盖才派）
  expect(res.initReq !== null && res.initReq.reason === 'init', '首帧派发 init 行窗口请求').toBe(true)
  expect(res.initReq !== null && res.initReq.start === 0, '期望区间自绝对行 0 起').toBe(true)
  expect(res.initReq !== null && res.initReq.end > 6, '期望区间越出首屏切片 [0,6)（未覆盖才派）').toBe(true)
  expect(res.coveredAfterFill, '宿主回填覆盖期望区间后不再重复派发').toBe(true)
  expect(
    res.rangeInit !== null && res.rangeInit.reason === 'init',
    '轴托管首帧派发 range 请求（need 前扩越出轴头，与 oas-resource 同设计）',
  ).toBe(true)
  expect(
    res.rangeInit !== null && res.rangeInit.startMs < new Date(2026, 0, 1).getTime(),
    '首帧 range need 起点越出轴起点（可视列窗贴轴头 ±1 视口宽）',
  ).toBe(true)
  // 装载区内滚动零请求已由上一条锁定；此处不再单列「scrollReq 非空」——下方覆盖区间断言
  //（res.scrollReq !== null && …）为 null 时直接失败并打印实得值
  expect(
    res.scrollReq !== null && res.scrollReq.start <= 30 && res.scrollReq.end > 30,
    `scroll 请求应覆盖滚动行 30（实得 ${JSON.stringify(res.scrollReq)}）`,
  ).toBe(true)
  expect(res.absKey, '回填后渲染新切片首行').toBe('t100')
  expect(res.absTop, '按绝对行号定位（行 100 × 40px，局部下标定位会得 0px）').toBe('4000px')
  expect(res.rangeAtEnd, '滚到轴端派发 range 请求').toBe(true)
  expect(res.rangeReason, 'range 请求原因为 scroll').toBe('scroll')
  expect(errors).toEqual([])
})

// windowed × 层级切片（含折叠父级）回归：切片即行序（不递归 children / 忽略 expanded）——
// 旧实现按树递归 rows 塌缩（1 行 ≪ 切片长度）→ 覆盖判定误吞请求 + 滚动装载区空白。
// 真实布局下断言：装载区中部滚动有行渲染（无空白）、装载区内滚动零请求（覆盖契约）、
// aria 坐标按全量口径（posinset/rowindex=绝对行号 1 基、setsize=total、容器 rowcount=total）。
// 机制层（含 devWarn/反证）由单测锁定，本用例补真实布局感知层。
test('gantt windowed 层级切片扁平化：装载区滚动无空白 + aria 全量口径', async ({ page }) => {
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(
    () => {
      const el = document.getElementById('gantt-basic') as (HTMLElement & { shadowRoot?: ShadowRoot | null }) | null
      return !!el && !!el.shadowRoot && !!el.shadowRoot.querySelector('.tbody')
    },
    undefined,
    { timeout: 30000 },
  )
  const res = await page.evaluate(async () => {
    const raf = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    const el = document.createElement('oas-gantt') as HTMLElement & {
      shadowRoot: ShadowRoot
    }
    el.setAttribute('windowed', '')
    el.setAttribute('total', '1000')
    el.setAttribute('window-start', '0')
    el.setAttribute('height', '200') // 视口 200/40 = 5 行 + buffer
    el.setAttribute('row-height', '40')
    el.setAttribute('expanded', '[]') // 全收起：旧实现树递归后 rows 塌缩成 1 行的触发条件
    // 层级切片：1 父 + 200 子（拍平后切片长度 201）——旧实现把切片当树展开 → 只渲染父级 1 行
    el.setAttribute(
      'tasks',
      JSON.stringify([
        {
          id: 'p',
          name: '父',
          start: '2026-03-02',
          end: '2026-03-05',
          children: Array.from({ length: 200 }, (_, i) => ({
            id: `c${i}`,
            name: `子${i}`,
            start: '2026-03-02',
            end: '2026-03-05',
          })),
        },
      ]),
    )
    const reqs: Array<{ start: number; end: number; reason: string }> = []
    el.addEventListener('oas-window-request', (e) => {
      const d = (e as CustomEvent).detail
      reqs.push({ start: d.start, end: d.end, reason: d.reason })
    })
    document.body.appendChild(el)
    await raf()
    const sr = el.shadowRoot!
    const tb = sr.querySelector('.tbody') as HTMLElement
    const names = () => [...sr.querySelectorAll<HTMLElement>('.side-body .row-name')]
    const initFirst = names()[0]?.dataset.key ?? ''
    // 滚到装载区中部（行 120，仍在 [0,201) 内）→ 有行渲染（旧实现塌缩 → 空白且零请求）
    tb.scrollTop = 120 * 40
    tb.dispatchEvent(new Event('scroll'))
    await raf()
    await raf()
    const mid = { count: names().length, first: names()[0]?.dataset.key ?? '' }
    const reqsInLoaded = reqs.length // 装载区内滚动：期望区间被覆盖 → 零请求
    // aria 全量口径：首渲染行 = 扁平行 114（父占 1 行）→ 绝对行号 115（1 基）
    const aria = {
      posinset: names()[0]?.getAttribute('aria-posinset') ?? '',
      rowindex: names()[0]?.getAttribute('aria-rowindex') ?? '',
      setsize: names()[0]?.getAttribute('aria-setsize') ?? '',
      rowcount: sr.querySelector('.side-rows')?.getAttribute('aria-rowcount') ?? '',
    }
    el.remove()
    return { initFirst, mid, reqsInLoaded, aria }
  })
  expect(res.initFirst, '切片即行序：首行 = 切片首任务（expanded 收起不塌缩）').toBe('p')
  // 「中部滚动有行渲染」由下一条首行断言承担（空窗口时 first = '' 直接失败），不再单列 count > 0
  expect(res.mid.first, '滚动后首渲染行按扁平行序（行 120 - buffer 6 → c113）').toBe('c113')
  expect(res.reqsInLoaded, '装载区内滚动零请求（期望区间被覆盖）').toBe(0)
  expect(res.aria.posinset, 'posinset = 绝对行号（1 基）').toBe('115')
  expect(res.aria.rowindex, 'treeitem 不使用 aria-rowindex（axe aria-allowed-attr）').toBe('')
  expect(res.aria.setsize, 'setsize = 全量 total').toBe('1000')
  expect(res.aria.rowcount, 'tree 不使用 aria-rowcount（全量口径由 setsize 承载）').toBe('')
})

// 万行「选择变化」增量回归：真实浏览器连点选择 20 次（Ctrl 累加/退选）——
// ① 渲染行/条数保持窗口量级（选择不得触发整窗/全量重建扩张）；② 窗口行节点身份不变
// （dataset.probe 是「局部 patch vs 整窗重建」的客观判据：重建会丢标记）；③ 未选中行带着
// 显式 data-selected="false"（状态写入一致，无漏写/残留 true）；④ console 零告警。
// 耗时只打 annotation + console.log（人工观察趋势），**不作时间断言**——CI 机器抖动会变 flaky。
test('gantt 万行选择增量：连点 20 次选择零重建、渲染行数有界、console 零告警', async ({ page }) => {
  const errors: string[] = []
  const warnings: string[] = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`error: ${m.text()}`)
    // 组件自身 devWarn（页面外壳/引擎噪音不带该前缀，不属本用例口径）
    if (m.type() === 'warning' && m.text().includes('[oas-gantt]')) warnings.push(m.text())
  })
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(
    () => {
      const el = document.getElementById('gantt-basic') as (HTMLElement & { shadowRoot?: ShadowRoot | null }) | null
      return !!el && !!el.shadowRoot && !!el.shadowRoot.querySelector('.tbody')
    },
    undefined,
    { timeout: 30000 },
  )

  // 万行实例：真实布局容器（有实际高度，虚拟行窗口按宿主 clientHeight 计算）
  await page.evaluate(async () => {
    await customElements.whenDefined('oas-gantt')
    const el = document.createElement('oas-gantt') as HTMLElement & {
      tasks: unknown
      shadowRoot: ShadowRoot
    }
    el.id = 'gantt-10k-select'
    el.setAttribute('height', '400')
    el.setAttribute('row-height', '36')
    el.style.cssText = 'width:900px'
    document.body.appendChild(el)
    // property 通道在连接后写入（先 append 再赋 tasks：render 骨架已就绪）
    el.tasks = Array.from({ length: 10000 }, (_, i) => ({
      id: `k${i}`,
      name: `任务${i}`,
      start: `2026-03-${String((i % 27) + 1).padStart(2, '0')}`,
      end: `2026-03-${String((i % 27) + 2).padStart(2, '0')}`,
    }))
  })
  const host = page.locator('#gantt-10k-select')
  await host.locator('.row-name[data-key="k0"]').waitFor({ state: 'visible' })
  // 先把宿主整体滚入页面视口：页面自身滚动会平移宿主，令「首行 top / 行数」断言失去可比基准。
  // 后续手势在页面内派生（不触发浏览器 scrollIntoView），不会去滚内部 .tbody。
  await host.scrollIntoViewIfNeeded()

  // 探针 + 基线：窗口行/条数、首行节点标记、首行 top（滚动位置）
  const before = await host.evaluate((el) => {
    const sr = (el as HTMLElement & { shadowRoot: ShadowRoot }).shadowRoot
    const rows = [...sr.querySelectorAll<HTMLElement>('.side-body .row-name')]
    rows[0]!.dataset.probe = 'keep'
    return {
      rows: rows.length,
      bars: sr.querySelectorAll('.bars .bar').length,
      top: rows[0]!.style.top,
    }
  })
  expect(before.rows, '万行下只渲染窗口行（全量 10000）').toBeLessThan(40)
  expect(before.bars, '万行下只渲染窗口条（全量 10000）').toBeLessThan(40)

  const warnBase = warnings.length
  // 连点 20 次：Ctrl 累加/退选（同一行偶数次退选、奇数次选中）→ 期望选中 k4..k7
  const keys = ['k2', 'k3', 'k4', 'k5', 'k6', 'k7']
  const started = Date.now()
  // 页面内真实手势，不用 locator.click：后者的可操作性重试会对**虚拟化行**反复
  // scrollIntoView → 触发窗口重建换节点 → 命中目标反复失效（实测报 “subtree intercepts
  // pointer events” 死循环至 60s 超时）。组件选择链路是「行 pointerdown 起手 + document
  // pointerup 收口」，合成事件同样命中（与单测 clickRow 同一路径），且不引入额外滚动。
  const clickDiag = await host.evaluate((el, ks) => {
    const sr = (el as HTMLElement & { shadowRoot: ShadowRoot }).shadowRoot
    const missing: string[] = []
    let dispatched = 0
    for (let i = 0; i < 20; i++) {
      const key = ks[i % ks.length]!
      const row = sr.querySelector<HTMLElement>(`.row-name[data-key="${key}"]`)
      if (!row) {
        missing.push(key)
        continue
      }
      row.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          composed: true,
          pointerId: 1,
          button: 0,
          clientX: 40,
          clientY: 40,
        }),
      )
      document.dispatchEvent(
        new PointerEvent('pointerup', {
          bubbles: true,
          composed: true,
          pointerId: 1,
          ctrlKey: true,
        }),
      )
      dispatched++
    }
    return { dispatched, missing }
  }, keys)
  const elapsedMs = Date.now() - started
  expect(clickDiag.missing, '连选目标行均在虚拟窗口内（否则手势落空）').toEqual([])
  expect(clickDiag.dispatched, '20 次页面内手势全部发出').toBe(20)
  // 选中态由同步链路写入；等公开 selection 收敛后再断言（避免读到中间态）
  await page
    .waitForFunction(() => {
      const el = document.getElementById('gantt-10k-select') as (HTMLElement & { selection?: string[] }) | null
      const sel = el?.selection ?? []
      return sel.length === 4 && sel.slice().sort().join(',') === 'k4,k5,k6,k7'
    })
    .catch(() => {})
  const metrics = `gantt 10k selection×20 ${elapsedMs}ms`
  console.log('[gantt-select-incremental]', metrics)
  test.info().annotations.push({
    type: 'gantt-10k-selection-20x',
    description: metrics,
  })

  const after = await host.evaluate((el) => {
    const sr = (el as HTMLElement & { shadowRoot: ShadowRoot }).shadowRoot
    const rows = [...sr.querySelectorAll<HTMLElement>('.side-body .row-name')]
    const bars = [...sr.querySelectorAll<HTMLElement>('.bars .bar')]
    return {
      rows: rows.length,
      bars: bars.length,
      probe: rows[0]?.dataset.probe ?? '',
      top: rows[0]?.style.top ?? '',
      selected: rows.filter((r) => r.classList.contains('selected')).map((r) => r.dataset.key ?? ''),
      selectedBars: bars.filter((b) => b.classList.contains('selected')).map((b) => b.dataset.id ?? ''),
      ariaTrue: rows.filter((r) => r.getAttribute('aria-selected') === 'true').length,
      dataTrue: rows.filter((r) => r.getAttribute('data-selected') === 'true').length,
      dataFalse: rows.filter((r) => r.getAttribute('data-selected') === 'false').length,
      multiselectable: sr.querySelector('.side-rows')?.getAttribute('aria-multiselectable') ?? '',
      selection: (el as HTMLElement & { selection: string[] }).selection.slice().sort(),
    }
  })

  // 渲染规模有界：选择变化不得把窗口行/条扩成全量重建
  expect(after.rows, '连点 20 次后窗口行数仍有界').toBeLessThan(40)
  expect(after.bars, '连点 20 次后窗口条数仍有界').toBeLessThan(40)
  expect(after.rows, '行数不因选择变化扩张').toBe(before.rows)
  // 节点身份：首行仍带探针 → 窗口未被整窗重建（重建会丢 dataset.probe），滚动位置也未漂移
  expect(after.probe, '窗口行未被整窗重建（局部 patch）').toBe('keep')
  expect(after.top, '滚动位置不因选择变化漂移').toBe(before.top)
  // 选择结果（感知层可见态）：行 class 与条 class 同步，公开 selection 一致
  expect(after.selected, 'Ctrl 连点后选中 k4..k7（偶数次退选、奇数次选中）').toEqual(['k4', 'k5', 'k6', 'k7'])
  expect(after.selectedBars, '条选中态与行同步').toEqual(['k4', 'k5', 'k6', 'k7'])
  expect(after.selection).toEqual(['k4', 'k5', 'k6', 'k7'])
  // 状态写入一致：aria/data 的 true 计数 = 选中数，且未选中行带显式 false
  expect(after.ariaTrue).toBe(4)
  expect(after.dataTrue).toBe(4)
  // 精确契约：渲染行要么选中（aria/data true）要么显式写 false —— 未选中行数 = 窗口行数 − true 数
  expect(after.dataFalse, '未选中行仍带显式 data-selected="false"').toBe(after.rows - after.dataTrue)
  expect(after.multiselectable, '树容器声明多选语义').toBe('true')

  expect(errors, 'console 零 error').toEqual([])
  expect(warnings.slice(warnBase), '交互期间无组件告警').toEqual([])
})

// 行斑马纹（stripe，opt-in）：真实浏览器断言——① 开启后奇数绝对行有底色、偶数无，
// 行名（.row-name data-stripe）与时间轴条纹（.stripe）同口径，computed background 奇偶不同，
// 条纹层 pointer-events:none（不拦条拖拽/框选/连线命中）；② 滚动到中部后条纹随**绝对行号**
// 移动（winStart=21 → DOM 序 0 的行必有底色——按窗口局部序/nth-child 着色此断言必红，反证锚点）；
// ③ 暗色主题下奇偶仍不同（token 有暗色变体 #27272a vs 亮色 #f4f4f5）；④ 关闭（移除属性）后
// 条纹容器与行名底色一并清除（零额外 DOM）；⑤ console 零告警。
// 机制层（含窗口数学反证）由单测锁定，本用例补真实布局 + computed style 感知层。
test('gantt stripe 斑马纹：绝对行号奇偶 + 滚动稳定 + 暗色 + 关闭清除 + console 零告警', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-basic')
  const res = await page.evaluate(async () => {
    await customElements.whenDefined('oas-gantt')
    const raf = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    const el = document.createElement('oas-gantt') as HTMLElement & {
      tasks: unknown
      shadowRoot: ShadowRoot
    }
    el.setAttribute('stripe', '')
    el.setAttribute('height', '360')
    el.setAttribute('row-height', '36')
    el.style.cssText = 'position:fixed;top:-9999px;left:0;width:600px' // 离屏：有真实布局测量
    document.body.appendChild(el)
    el.tasks = Array.from({ length: 60 }, (_, i) => ({
      id: 'z' + i,
      name: 'Z' + i,
      start: '2026-03-02',
      end: '2026-03-06',
    }))
    await raf()
    const sr = el.shadowRoot
    const ROW_H = 36
    // top(px) → 绝对行号（非 windowed top = i×行高；windowed = (window-start+i)×行高，同构）
    const absOf = (pxTop: string): number => Math.round(parseFloat(pxTop) / ROW_H)
    const bg = (e: HTMLElement): string => getComputedStyle(e).backgroundColor
    const snapshot = () => {
      const names = [...sr.querySelectorAll<HTMLElement>('.side-body .row-name')]
      const stripes = [...sr.querySelectorAll<HTMLElement>('.stripe-canvas .stripe')]
      return {
        names: names.map((n) => ({
          abs: absOf(n.style.top),
          striped: n.hasAttribute('data-stripe'),
          bg: bg(n),
        })),
        stripes: stripes.map((s) => ({
          abs: absOf(s.style.top),
          bg: bg(s),
          pe: getComputedStyle(s).pointerEvents,
        })),
        canvas: !!sr.querySelector('.stripe-canvas'),
      }
    }
    const light = snapshot()
    // 滚到中部：scrollTop = 27×36 → 首可见行 27 − buffer 6 → winStart = 21（奇）
    const tb = sr.querySelector('.tbody') as HTMLElement
    tb.scrollTop = 27 * ROW_H
    await raf()
    await raf()
    const scrolled = snapshot()
    // 暗色：token 暗色变体生效（#27272a ≠ 亮色 #f4f4f5）
    document.documentElement.classList.add('dark')
    await raf()
    const dark = snapshot()
    document.documentElement.classList.remove('dark')
    // 关闭：移除属性 → 条纹容器与行名底色一并清除
    el.removeAttribute('stripe')
    await raf()
    const off = snapshot()
    el.remove()
    return { light, scrolled, dark, off }
  })

  // ① 开启：奇数绝对行有底色、偶数无；行名与条纹同口径；条纹不拦指针
  expect(res.light.canvas, '开启后条纹容器存在').toBe(true)
  // 窗口行非空由下方 names.find(...) 的使用承担（空窗口时 find 返回 undefined → 访问即抛错）
  for (const n of res.light.names) {
    expect(n.striped, `绝对行 ${n.abs} 行名 data-stripe 应为 ${n.abs % 2 === 1}`).toBe(n.abs % 2 === 1)
  }
  for (const s of res.light.stripes) {
    expect(s.abs % 2, `条纹落在绝对行 ${s.abs} 应为奇数`).toBe(1)
    expect(s.pe, '条纹层不拦指针（条拖拽/框选/连线命中不受影响）').toBe('none')
  }
  const stripedName = res.light.names.find((n) => n.striped)!
  const plainName = res.light.names.find((n) => !n.striped)!
  expect(stripedName.bg, '奇数行行名有底色').not.toBe(plainName.bg)
  expect(res.light.stripes.length, '时间轴条纹与行名底色行数一致').toBe(res.light.names.filter((n) => n.striped).length)
  expect(res.light.stripes[0]!.bg, '条纹背景 = 行名底色（同 token）').toBe(stripedName.bg)

  // ② 滚动后仍按绝对奇偶：winStart=21 → 首渲染行（DOM 序 0）必有底色
  expect(res.scrolled.names[0]!.abs, '滚动后首渲染行 = 绝对行 21（窗口数学自检）').toBe(21)
  expect(res.scrolled.names[0]!.striped, '绝对行 21（奇）→ 底色；DOM 序着色此处必红（反证锚点）').toBe(true)
  for (const n of res.scrolled.names) {
    expect(n.striped, `滚动后绝对行 ${n.abs} 行名 data-stripe 应为 ${n.abs % 2 === 1}`).toBe(n.abs % 2 === 1)
  }
  for (const s of res.scrolled.stripes) {
    expect(s.abs % 2, `滚动后条纹落在绝对行 ${s.abs} 应为奇数`).toBe(1)
  }

  // ③ 暗色：奇偶仍不同，且条纹底色为暗色变体（≠ 亮色值）
  for (const n of res.dark.names) {
    expect(n.striped, `暗色下绝对行 ${n.abs} 同口径`).toBe(n.abs % 2 === 1)
  }
  const darkStriped = res.dark.names.find((n) => n.striped)!
  const darkPlain = res.dark.names.find((n) => !n.striped)!
  expect(darkStriped.bg, '暗色下奇数行底色 ≠ 偶数行').not.toBe(darkPlain.bg)
  expect(darkStriped.bg, '暗色 token 变体生效（≠ 亮色底色）').not.toBe(stripedName.bg)

  // ④ 关闭（移除属性）：容器与行名底色一并清除（零额外 DOM）
  expect(res.off.canvas, '关闭后条纹容器移除').toBe(false)
  expect(res.off.stripes.length).toBe(0)
  expect(
    res.off.names.some((n) => n.striped),
    '关闭后行名无 data-stripe',
  ).toBe(false)
  expect(res.off.names[0]!.bg, '关闭后行名回落无底色（= 亮色无条纹行基线）').toBe(plainName.bg)

  expect(errors, 'console 零 error').toEqual([])
})

test('gantt stripe × weekend：斑马行与普通行上的周末列同色（像素级），暗色下也不吸收条纹色', async ({ page }) => {
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-basic')
  const geometry = await page.evaluate(async () => {
    await customElements.whenDefined('oas-gantt')
    const raf = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    const el = document.createElement('oas-gantt') as HTMLElement & {
      tasks: unknown
      shadowRoot: ShadowRoot
    }
    el.setAttribute('stripe', '')
    el.setAttribute('height', '220')
    el.setAttribute('row-height', '36')
    el.style.cssText = 'position:fixed;top:120px;left:120px;width:620px;z-index:9999'
    document.body.appendChild(el)
    el.tasks = [
      { id: 'p0', name: '普通行', start: '2026-03-02', end: '2026-03-06' },
      { id: 'p1', name: '斑马行', start: '2026-03-02', end: '2026-03-06' },
      { id: 'p2', name: '普通行 2', start: '2026-03-02', end: '2026-03-06' },
      { id: 'p3', name: '斑马行 2', start: '2026-03-02', end: '2026-03-06' },
      {
        id: 'range',
        name: '范围到周末',
        start: '2026-03-02',
        end: '2026-03-08',
      },
    ]
    await raf()
    const sr = el.shadowRoot
    const weekend = sr.querySelector<HTMLElement>('.grid-canvas .cell.weekend')!
    const names = [...sr.querySelectorAll<HTMLElement>('.side-body .row-name')]
    const inner = sr.querySelector<HTMLElement>('.inner')!
    const rect = inner.getBoundingClientRect()
    const rowCenter = (idx: number) => {
      const r = names[idx]!.getBoundingClientRect()
      return r.top + r.height / 2 - rect.top
    }
    const points = {
      x: weekend.getBoundingClientRect().left + weekend.getBoundingClientRect().width / 2 - rect.left,
      stripeX: weekend.getBoundingClientRect().left - weekend.getBoundingClientRect().width / 2 - rect.left,
      plainY: rowCenter(0),
      stripedY: rowCenter(1),
      stripeBgY: sr.querySelector<HTMLElement>('.stripe-canvas .stripe')!.getBoundingClientRect().top + 2 - rect.top,
    }
    document.documentElement.classList.add('dark')
    await raf()
    return {
      clip: {
        x: rect.left,
        y: rect.top,
        width: rect.width,
        height: rect.height,
      },
      points,
    }
  })

  const sample = async () => {
    const shot = await page.screenshot({ clip: geometry.clip })
    return page.evaluate(
      async ({ dataUrl, points }) => {
        const img = new Image()
        img.src = dataUrl
        await img.decode()
        const canvas = document.createElement('canvas')
        canvas.width = img.naturalWidth
        canvas.height = img.naturalHeight
        const ctx = canvas.getContext('2d')!
        ctx.drawImage(img, 0, 0)
        const px = (x: number, y: number) => {
          const d = ctx.getImageData(Math.round(x), Math.round(y), 1, 1).data
          return [d[0] ?? 0, d[1] ?? 0, d[2] ?? 0]
        }
        return {
          weekendOnPlain: px(points.x, points.plainY),
          weekendOnStripe: px(points.x, points.stripedY),
          stripe: px(points.stripeX, points.stripeBgY),
        }
      },
      {
        dataUrl: `data:image/png;base64,${shot.toString('base64')}`,
        points: geometry.points,
      },
    )
  }

  const dark = await sample()
  const maxDelta = (a: readonly number[], b: readonly number[]) => Math.max(...a.map((v, i) => Math.abs(v - b[i]!)))
  expect(
    maxDelta(dark.weekendOnPlain, dark.weekendOnStripe),
    '暗色下周末列在普通行与斑马行上应保持同色',
  ).toBeLessThanOrEqual(1)
  expect(maxDelta(dark.weekendOnStripe, dark.stripe), '暗色下周末列不应被斑马纹染成条纹色').toBeGreaterThan(3)
})

test('gantt 虚拟滚动 demo：斑马纹开关真实切换条纹层', async ({ page }) => {
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-virtual')
  const gantt = page.locator('#gantt-virtual')
  const toggle = page.locator('#gantt-stripe-switch')
  await expect(gantt.locator('.stripe-canvas')).toBeAttached()
  await toggle.click()
  await expect(gantt.locator('.stripe-canvas')).toHaveCount(0)
  await toggle.click()
  await expect(gantt.locator('.stripe-canvas')).toBeAttached()
})

test('gantt row-height 属性：行名高度与网格行高同源（斑马行名底边与条纹底边对齐，几何级）', async ({ page }) => {
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-basic')
  const res = await page.evaluate(async () => {
    await customElements.whenDefined('oas-gantt')
    const raf = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    const el = document.createElement('oas-gantt') as HTMLElement & {
      tasks: unknown
      shadowRoot: ShadowRoot
    }
    el.setAttribute('stripe', '')
    el.setAttribute('row-height', '32')
    el.setAttribute('height', '220')
    el.style.cssText = 'position:fixed;top:100px;left:100px;width:640px;z-index:9999'
    document.body.appendChild(el)
    el.tasks = [
      { id: 'a', name: '行 A', start: '2026-03-02', end: '2026-03-04' },
      { id: 'b', name: '行 B', start: '2026-03-02', end: '2026-03-04' },
      { id: 'c', name: '行 C', start: '2026-03-02', end: '2026-03-04' },
      { id: 'd', name: '行 D', start: '2026-03-02', end: '2026-03-04' },
    ]
    await raf()
    const sr = el.shadowRoot
    const names = [...sr.querySelectorAll<HTMLElement>('.side-body .row-name')]
    const stripes = [...sr.querySelectorAll<HTMLElement>('.stripe-canvas .stripe')]
    return {
      token: el.style.getPropertyValue('--oas-gantt-row-height'),
      names: names.map((n) => {
        const b = n.getBoundingClientRect()
        return {
          top: b.top,
          bottom: b.bottom,
          h: b.height,
          striped: n.hasAttribute('data-stripe'),
        }
      }),
      stripes: stripes.map((s) => {
        const b = s.getBoundingClientRect()
        return { top: b.top, bottom: b.bottom, h: b.height }
      }),
    }
  })
  expect(res.token, 'row-height 属性映射 --oas-gantt-row-height').toBe('32px')
  expect(res.names.length).toBeGreaterThanOrEqual(4)
  for (const n of res.names) {
    expect(n.h, '行名高度 = row-height（与网格行高同源，不再恒为 36px 缺省）').toBe(32)
  }
  for (const s of res.stripes) {
    expect(s.h, '条纹高度 = row-height').toBe(32)
  }
  // 斑马行名（data-stripe）与时间轴条纹同奇偶同口径 → 顶边/底边逐一相等（±0.5 抗亚像素）
  const stripedNames = res.names.filter((n) => n.striped)
  expect(stripedNames.length).toBe(res.stripes.length)
  res.stripes.forEach((s, i) => {
    const n = stripedNames[i]!
    expect(Math.abs(n.top - s.top), `条纹 ${i} 顶边对齐`).toBeLessThanOrEqual(0.5)
    expect(Math.abs(n.bottom - s.bottom), `条纹 ${i} 底边对齐`).toBeLessThanOrEqual(0.5)
  })
})

// 行 hover（hover 属性，默认开）：真实鼠标 hover 行名 → 左侧行名底色激活 + 时间轴 .row-hover 装饰层
// 按绝对行号对齐（top/height 与行名 rect 一致）；hover 任务条 → 相同行点亮（层跟随不堆叠）；
// hover="false" → 行名/条 hover 均无底色、零装饰层；暗色下 token 有暗色变体；console 零告警。
test('gantt 行 hover：行名/条点亮整行（左右几何对齐）+ hover="false" 关闭 + 暗色 + console 零告警', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-basic')
  const gantt = page.locator('#gantt-basic')

  // ① hover 行名（第 2 行）→ 左侧行名底色激活 + 时间轴层几何对齐
  await gantt.locator('.side-body .row-name').nth(1).hover()
  const onName = await page.evaluate(() => {
    const sr = (
      document.getElementById('gantt-basic') as HTMLElement & {
        shadowRoot: ShadowRoot
      }
    ).shadowRoot
    const name = sr.querySelectorAll<HTMLElement>('.side-body .row-name')[1]!
    const layer = sr.querySelector<HTMLElement>('.row-hover')
    const nameRect = name.getBoundingClientRect()
    const layerRect = layer?.getBoundingClientRect()
    return {
      nameBg: getComputedStyle(name).backgroundColor,
      plainBg: getComputedStyle(sr.querySelectorAll<HTMLElement>('.side-body .row-name')[0]!).backgroundColor,
      layer: layer
        ? {
            top: layerRect!.top,
            height: layerRect!.height,
            pe: getComputedStyle(layer).pointerEvents,
          }
        : null,
      align: layer
        ? Math.abs(layerRect!.top - nameRect.top) <= 0.5 && Math.abs(layerRect!.height - nameRect.height) <= 0.5
        : false,
    }
  })
  expect(onName.layer!.height, 'hover 行名 → 时间轴出现 .row-hover 层').toBe(36)
  expect(onName.align, 'hover 层与行名顶边/高度几何对齐').toBe(true)
  expect(onName.layer!.pe, '装饰层不拦指针').toBe('none')
  expect(onName.nameBg, '行名底色激活').not.toBe(onName.plainBg)

  // ② hover 第 3 行任务条 → 层跟随到该行（单元素不堆叠）
  await gantt.locator('.bars .bar').first().hover()
  const onBar = await page.evaluate(() => {
    const sr = (
      document.getElementById('gantt-basic') as HTMLElement & {
        shadowRoot: ShadowRoot
      }
    ).shadowRoot
    const bar = sr.querySelector<HTMLElement>('.bars .bar')!
    const layer = sr.querySelector<HTMLElement>('.row-hover')!
    const barRect = bar.getBoundingClientRect()
    const name = [...sr.querySelectorAll<HTMLElement>('.side-body .row-name')].find((n) => {
      const r = n.getBoundingClientRect()
      return barRect.top >= r.top - 1 && barRect.bottom <= r.bottom + 1
    })!
    const nameRect = name.getBoundingClientRect()
    return {
      count: sr.querySelectorAll('.row-hover').length,
      align:
        Math.abs(layer.getBoundingClientRect().top - nameRect.top) <= 0.5 &&
        Math.abs(layer.getBoundingClientRect().height - nameRect.height) <= 0.5,
    }
  })
  expect(onBar.count, '同一时刻只有一个 hover 层').toBe(1)
  expect(onBar.align, '条 hover 点亮条所在行').toBe(true)

  // ③ 暗色下 hover 仍激活（token 暗色变体）
  await page.evaluate(() => document.documentElement.classList.add('dark'))
  await gantt.locator('.side-body .row-name').nth(1).hover()
  const darkBg = await page.evaluate(() => {
    const sr = (
      document.getElementById('gantt-basic') as HTMLElement & {
        shadowRoot: ShadowRoot
      }
    ).shadowRoot
    return getComputedStyle(sr.querySelectorAll<HTMLElement>('.side-body .row-name')[1]!).backgroundColor
  })
  expect(darkBg, '暗色下 hover 底色与亮色不同（暗色变体生效）').not.toBe(onName.nameBg)

  // ④ hover="false"：行名/条 hover 均无底色、零装饰层
  await page.evaluate(() => {
    document.getElementById('gantt-basic')!.setAttribute('hover', 'false')
  })
  await gantt.locator('.side-body .row-name').nth(1).hover()
  await gantt.locator('.bars .bar').first().hover()
  const off = await page.evaluate(() => {
    const sr = (
      document.getElementById('gantt-basic') as HTMLElement & {
        shadowRoot: ShadowRoot
      }
    ).shadowRoot
    const name = sr.querySelectorAll<HTMLElement>('.side-body .row-name')[1]!
    return {
      nameBg: getComputedStyle(name).backgroundColor,
      layerCount: sr.querySelectorAll('.row-hover').length,
    }
  })
  expect(off.layerCount, 'hover=false 零装饰层').toBe(0)
  // gantt-basic 无 stripe → 行名基础底色透明；hover=false 时 hover 也不生效，应保持透明
  expect(off.nameBg, 'hover=false 行名无 hover 底色').toBe('rgba(0, 0, 0, 0)')

  expect(errors, 'console 零 error').toEqual([])
})

// 回归（lag 安全域）：极大有限 lag（1e8 天）× auto-schedule 曾把排程运算推出 Date 合法域
// （±8.64e15 ms）→ Invalid Date → fmtIso 内 Intl.formatToParts 抛 RangeError（整图白屏）。
// 修复口径：越域 lag 清洗为无 lag（等价 0，依赖保留），排程按 0 计算。
// 本用例走 hour 精度任务（fmtIso → Intl 崩溃路径的触发条件）：① 组件可渲染（非白屏）；
// ② lag 被清洗；③ 日期数据合法（无 NaN）；④ console 零 error。
test('gantt 极大 lag 安全域：lag=1e8 + auto-schedule 渲染正常 + console 零 error', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`error: ${m.text()}`)
  })
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-basic')
  const res = await page.evaluate(async () => {
    await customElements.whenDefined('oas-gantt')
    const raf = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    const el = document.createElement('oas-gantt') as HTMLElement & {
      tasks: Array<{
        id: string
        name: string
        start: string
        end?: string
        dependencies?: Array<{ id: string; lag?: number }>
      }>
      shadowRoot: ShadowRoot
      updateTask(id: string, patch: Record<string, string>): boolean
    }
    el.setAttribute('auto-schedule', '')
    el.style.cssText = 'position:fixed;top:-9999px;left:0;width:600px' // 离屏：有真实布局测量
    document.body.appendChild(el)
    el.tasks = [
      {
        id: 'd',
        name: 'D',
        start: '2026-03-02 08:00',
        end: '2026-03-02 12:00',
      },
      {
        id: 't',
        name: 'T',
        start: '2026-03-03 09:00',
        end: '2026-03-03 10:00',
        dependencies: [{ id: 'd', lag: 1e8 }],
      },
    ]
    await raf()
    const t = el.tasks.find((x) => x.id === 't')!
    // 命令式改期触发联动前推（旧实现在此 fmtIso(Invalid Date) → RangeError）
    let updateThrew = false
    try {
      el.updateTask('t', {
        start: '2026-03-01 09:00',
        end: '2026-03-01 10:00',
      })
    } catch {
      updateThrew = true
    }
    const t2 = el.tasks.find((x) => x.id === 't')!
    const out = {
      bars: el.shadowRoot.querySelectorAll('.bars .bar').length,
      lagDropped: t.dependencies?.[0]?.lag === undefined,
      startBefore: t.start,
      updateThrew,
      startAfter: t2.start,
      endAfter: t2.end ?? '',
      datesValid: [t.start, t2.start, t2.end ?? ''].every((s) => s !== '' && !s.includes('NaN')),
    }
    el.remove()
    return out
  })
  expect(res.bars, '组件可渲染（非白屏，两条任务条都在）').toBe(2)
  expect(res.lagDropped, '越域 lag 清洗为无 lag（等价 0，依赖保留）').toBe(true)
  expect(res.updateThrew, '命令式联动改期不抛 RangeError').toBe(false)
  expect(res.startAfter, '联动前推到前置右缘 03-02 12:00（合法日期）').toBe('2026-03-02 12:00')
  expect(res.datesValid, `日期数据合法（实得 ${res.startBefore}/${res.startAfter}/${res.endAfter}）`).toBe(true)
  expect(errors, 'console 零 error').toEqual([])
})

// 回归（lag 安全域上限）：旧上限 1e15 ms（注释曾误写 ≈11574 天，实为 ≈1.15e7 天）放行
// lag=1e7 天 → 2026 + 27397 年 = 29405（5 位年份）→ 组件 parseTaskDate（parseISODate 只收 4 位年）
// 无法回读 → el.tasks = el.tasks 时清洗层静默丢任务。新上限 1e12 ms（≈11574 天）。
test('gantt lag 安全域 1e7 天：不写 5 位年份、回写不丢任务（告警口径由单测锁定）', async ({ page }) => {
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-basic')
  const res = await page.evaluate(async () => {
    await customElements.whenDefined('oas-gantt')
    const raf = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    type Task = {
      id: string
      name: string
      start: string
      end?: string
      dependencies?: Array<{ id: string; type?: string; lag?: number }>
    }
    const el = document.createElement('oas-gantt') as HTMLElement & {
      tasks: Task[]
      shadowRoot: ShadowRoot
    }
    el.setAttribute('auto-schedule', '')
    el.style.cssText = 'position:fixed;top:-9999px;left:0;width:600px' // 离屏：有真实布局测量
    document.body.appendChild(el)
    el.tasks = [
      { id: 'd', name: 'D', start: '2026-03-02', end: '2026-03-06' },
      {
        id: 't',
        name: 'T',
        start: '2026-03-01',
        end: '2026-03-02',
        dependencies: [{ id: 'd', type: 'fs', lag: 1e7 }],
      },
    ]
    await raf()
    const before = el.tasks
    const start = before.find((x) => x.id === 't')!.start
    const lagDropped = before.find((x) => x.id === 't')!.dependencies?.[0]?.lag === undefined
    // 回写：旧实现 5 位年份不能被回读 → 任务被清洗掉
    el.tasks = el.tasks
    await raf()
    const after = el.tasks
    const out = {
      lagDropped,
      start,
      fiveDigit: /^\d{5}-/.test(start),
      idsBefore: before.map((x) => x.id).sort(),
      idsAfter: after.map((x) => x.id).sort(),
      startAfter: after.find((x) => x.id === 't')?.start ?? '',
      bars: el.shadowRoot.querySelectorAll('.bars .bar').length,
    }
    el.remove()
    return out
  })
  expect(res.lagDropped, '越域 lag 按 0 处理（依赖保留）').toBe(true)
  expect(res.start, '排程到前置右缘 03-07').toBe('2026-03-07')
  expect(res.fiveDigit, '不写出 5 位年份（旧实现 29405-…）').toBe(false)
  expect(res.idsAfter, 'el.tasks = el.tasks 回写不丢任务').toEqual(res.idsBefore)
  expect(res.startAfter, '回写后日期仍可回读').toBe('2026-03-07')
  expect(res.bars, '组件正常渲染两条任务条').toBe(2)
})

// 回归（事件序）：属性通道直接改写 tasks 时联动排程序原为 tasks-change → reschedule，
// 与提交口 reschedule → tasks-change 相反。现两通道统一为「reschedule → tasks-change」。
test('gantt 属性通道联动排程事件序：reschedule → tasks-change（一次）', async ({ page }) => {
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-basic')
  const events = await page.evaluate(async () => {
    await customElements.whenDefined('oas-gantt')
    const raf = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    const el = document.createElement('oas-gantt')
    el.setAttribute('auto-schedule', '')
    el.style.cssText = 'position:fixed;top:-9999px;left:0;width:600px'
    const order: string[] = []
    el.addEventListener('oas-reschedule', () => order.push('reschedule'))
    el.addEventListener('oas-tasks-change', () => order.push('tasks-change'))
    document.body.appendChild(el)
    // 属性通道写入：d 右缘 03-07，t 起点 03-02 → update 末尾联动前推 t
    el.setAttribute(
      'tasks',
      JSON.stringify([
        { id: 'd', name: 'D', start: '2026-03-02', end: '2026-03-06' },
        {
          id: 't',
          name: 'T',
          start: '2026-03-02',
          end: '2026-03-04',
          dependencies: [{ id: 'd' }],
        },
      ]),
    )
    await raf()
    const start = (el as unknown as { tasks: Array<{ id: string; start: string }> }).tasks.find(
      (x) => x.id === 't',
    )?.start
    el.remove()
    return { order, start }
  })
  expect(events.start, '联动前推已发生（否则事件序断言无意义）').toBe('2026-03-07')
  expect(events.order, '属性通道与提交口统一事件序').toEqual(['reschedule', 'tasks-change'])
})

// 回归（windowed 切片越界）：window-start + 装载行数 > total 时旧实现静默截断，
// 宿主误以为切片全部生效。现越界行按 total 夹取不渲染 + 实例级 devWarn 一次。
test('gantt windowed 切片越界：越界行不渲染 + total 夹取（告警口径由单测锁定）', async ({ page }) => {
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-basic')
  const res = await page.evaluate(async () => {
    await customElements.whenDefined('oas-gantt')
    const raf = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    const el = document.createElement('oas-gantt')
    el.setAttribute('windowed', '')
    el.setAttribute('total', '100')
    el.setAttribute('window-start', '95')
    el.setAttribute('height', '120')
    el.setAttribute('row-height', '40')
    el.setAttribute('range-start', '2026-03-01')
    el.setAttribute('range-end', '2026-03-31')
    el.style.cssText = 'position:fixed;top:-9999px;left:0;width:600px'
    document.body.appendChild(el)
    // loaded [95,115) 越过 total 100 → 越界 15 行
    el.setAttribute(
      'tasks',
      JSON.stringify(
        Array.from({ length: 20 }, (_, i) => ({
          id: `t${95 + i}`,
          name: `T${95 + i}`,
          start: '2026-03-02',
          end: '2026-03-06',
        })),
      ),
    )
    await raf()
    const tb = el.shadowRoot!.querySelector('.tbody') as HTMLElement
    tb.scrollTop = 95 * 40
    tb.dispatchEvent(new Event('scroll'))
    await raf()
    const rows = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.side-body .row-name')].map((r) => r.dataset.key)
    const innerH = (el.shadowRoot!.querySelector('.inner') as HTMLElement).style.height
    el.remove()
    return { rows, innerH }
  })
  expect(res.rows, 'total 夹取：只渲染 95..99 五行').toEqual(['t95', 't96', 't97', 't98', 't99'])
  expect(res.innerH, '滚动域仍按 total 撑起').toBe(`${100 * 40}px`)
})

test('gantt 任务名与条形标签文字可选中复制（不牺牲可选中文本）', async ({ page, browserName }) => {
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-basic')
  await page.waitForFunction(() => {
    const host = document.querySelector('oas-gantt[label-position="inside"]') as HTMLElement | null
    return !!host?.shadowRoot?.querySelector('.bar-label')
  })

  const r = await page.evaluate(() => {
    const basic = document.querySelector('#gantt-basic') as HTMLElement
    const labelHost = document.querySelector('oas-gantt[label-position="inside"]') as HTMLElement
    const rowName = basic.shadowRoot!.querySelector('.row-name .name') as HTMLElement
    const barLabel = labelHost.shadowRoot!.querySelector('.bar-label') as HTMLElement
    const selectText = (el: HTMLElement): string => {
      const range = document.createRange()
      range.selectNodeContents(el)
      const sel = window.getSelection()!
      sel.removeAllRanges()
      sel.addRange(range)
      // 返回 Range 自身文本：WebKit（Playwright 构建）的 window.getSelection() 不反映
      // shadow 树内的选区（toString() 为空），Range.toString() 才是引擎无关的可选文本证据
      return range.toString()
    }
    return {
      rowUserSelect: getComputedStyle(rowName).userSelect,
      barUserSelect: getComputedStyle(barLabel).userSelect,
      rowText: selectText(rowName),
      barText: selectText(barLabel),
      barLabelText: (barLabel.textContent ?? '').trim(),
    }
  })
  expect(r.rowUserSelect, '任务名列应允许文本选择').toBe('text')
  expect(r.barUserSelect, '条标签应允许文本选择').toBe('text')
  expect(r.rowText).toContain('一期')
  // 精确值：条内标签（inside 档）文本 = 该条任务名；demo「inside」实例首条带标签的条为 w1「设计」
  expect([r.barText, r.barLabelText], '条内标签文本可划选（选区文本 = 标签文本「设计」）').toEqual(['设计', '设计'])

  // 真实鼠标拖选（不是只读 computedStyle）：行名文本可被用户划选复制。
  // 引擎能力缺口：WebKit（Playwright 构建）不把 shadow 树内选区暴露给 window.getSelection()，
  // 也未实现 ShadowRoot.getSelection()——拖选结果无读取通道（上方 Range.toString() 已锁定
  // 「文本真实可选中」，此处仅该引擎跳过读取断言，不是产品不可选）。
  if (browserName !== 'webkit') {
    const name = page.locator('#gantt-basic .row-name[data-key="t1"] .name')
    await name.scrollIntoViewIfNeeded()
    const box = await name.boundingBox()
    if (box) {
      await page.evaluate(() => window.getSelection()?.removeAllRanges())
      await page.mouse.move(box.x + 2, box.y + box.height / 2)
      await page.mouse.down()
      await page.mouse.move(box.x + box.width - 2, box.y + box.height / 2, {
        steps: 5,
      })
      await page.mouse.up()
      const selected = await page.evaluate(() => window.getSelection()?.toString() ?? '')
      // 精确值：行名 t1 = 「需求分析」，从行名左缘拖到右缘必须选中整段文本
      expect(selected.trim(), '真实拖选应选中整段行名文本「需求分析」').toBe('需求分析')
    }
  }
})

test('gantt deadline / show-float / baseline.progress：截止违约、浮时标签与基线进度可见', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-basic')
  await page.evaluate(() => {
    const el = document.createElement('oas-gantt')
    el.id = 'gantt-qa-advanced'
    el.setAttribute('show-baseline', '')
    el.setAttribute('show-float', '')
    el.setAttribute(
      'tasks',
      JSON.stringify([
        {
          id: 'd1',
          name: 'Design',
          start: '2026-03-02',
          end: '2026-03-04',
          deadline: '2026-03-03',
          progress: 40,
          baseline: { start: '2026-03-02', end: '2026-03-03', progress: 25 },
        },
        {
          id: 'd2',
          name: 'Build',
          start: '2026-03-05',
          end: '2026-03-09',
          dependencies: [{ id: 'd1' }],
        },
      ]),
    )
    document.body.appendChild(el)
  })
  const el = page.locator('#gantt-qa-advanced')
  await expect(el.locator('.bars .bar[data-id="d1"].conflict')).toBeVisible()
  await expect(el.locator('.deadline[data-id="d1"]')).toBeVisible()
  await expect(el.locator('.float-label').first()).toBeVisible()
  await expect(el.locator('.baseline[data-id="d1"] .baseline-progress')).toBeVisible()
  expect(
    await el.locator('.baseline[data-id="d1"] .baseline-progress').evaluate((n) => (n as HTMLElement).style.width),
  ).toBe('25%')
  expect(errors).toEqual([])
})

test('gantt history：更新后撤销/重做，oas-history-change 反馈', async ({ page }) => {
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-history')
  const host = page.locator('#gantt-history')
  await page.locator('#gantt-history-change').click()
  await expect(page.locator('#gantt-history-output')).toContainText('change')
  expect(
    await host.evaluate(
      (el) => (el as unknown as { tasks: Array<{ id: string; end: string }> }).tasks.find((t) => t.id === 'h1')?.end,
    ),
  ).toBe('2026-03-10')
  await page.locator('#gantt-history-undo').click()
  await expect(page.locator('#gantt-history-output')).toContainText('undo')
  expect(
    await host.evaluate(
      (el) => (el as unknown as { tasks: Array<{ id: string; end: string }> }).tasks.find((t) => t.id === 'h1')?.end,
    ),
  ).toBe('2026-03-06')
  await page.locator('#gantt-history-redo').click()
  await expect(page.locator('#gantt-history-output')).toContainText('redo')
  expect(
    await host.evaluate(
      (el) => (el as unknown as { tasks: Array<{ id: string; end: string }> }).tasks.find((t) => t.id === 'h1')?.end,
    ),
  ).toBe('2026-03-10')
})

test('gantt DST 日轴：America/New_York 回拨周 minor 标签不重复（日历日步进）', async ({ browser }) => {
  const context = await browser.newContext({ timezoneId: 'America/New_York' })
  const page = await context.newPage()
  try {
    await page.goto('/components/gantt.html', {
      waitUntil: 'domcontentloaded',
    })
    // 就绪判定走 waitGantt（升级 + 首帧渲染，30s）：`page.waitForSelector('oas-gantt')` 默认等
    // **可见**，而页面上 38 个 <oas-gantt> 是 markdown 里的原始标签——bundle 未加载/未升级时
    // 首个实例是 0 尺寸空盒子，「可见」会一直判否（CI 2 核 + 冷上下文实抓：15s 超时而元素早就在）
    await waitGantt(page, 'gantt-basic')
    const labels = await page.evaluate(() => {
      const el = document.createElement('oas-gantt')
      el.setAttribute('scale', 'day')
      el.setAttribute('tasks', JSON.stringify([{ id: 'dst', name: 'DST', start: '2026-10-30', end: '2026-11-04' }]))
      document.body.appendChild(el)
      const rendered = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.head-minor .unit')].map((u) =>
        (u.textContent ?? '').trim(),
      )
      // 期望序列由轴单元自身推出（日档辅刻度 = 单元起始日的两位日号），与渲染窗口/单元数解耦
      const units = (el as unknown as { units: Array<{ startMs: number }> }).units
      const expected = units.map((u) => String(new Date(u.startMs).getDate()).padStart(2, '0'))
      el.remove()
      return { rendered, expected }
    })
    // 精确契约：渲染出的日号序列 = 轴日序列（同时保证非空 + 顺序 + 格式；日号重复由下一条锁定）
    expect(labels.rendered, '渲染日号 = 轴单元日号（日历日步进）').toEqual(labels.expected)
    expect(new Set(labels.rendered).size, 'DST 回拨周日标签不得重复').toBe(labels.rendered.length)
  } finally {
    await context.close()
  }
})

test('gantt 逐资源日历：资源假期/工作日交集驱动前推', async ({ page }) => {
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-resource-cal')
  const host = page.locator('#gantt-resource-cal')
  await expect(host.locator('.bars .bar[data-id="rc2"]')).toBeVisible()
  expect(
    await host.evaluate(
      (el) =>
        (
          el as unknown as {
            tasks: Array<{ id: string; start: string; resources?: string[] }>
          }
        ).tasks.find((t) => t.id === 'rc2')?.start,
    ),
  ).toBe('2026-03-11')
  expect(
    await host.evaluate(
      (el) =>
        (
          el as unknown as {
            tasks: Array<{ id: string; resources?: string[] }>
          }
        ).tasks.find((t) => t.id === 'rc2')?.resources,
    ),
  ).toEqual(['ra', 'rb'])
})

test('gantt 资源泳道：按首个资源分组、多资源任务不重复', async ({ page }) => {
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-resource-lanes')
  const host = page.locator('#gantt-resource-lanes')
  const rows = await host.evaluate((el) => {
    const shadow = (el as HTMLElement).shadowRoot!
    return [...shadow.querySelectorAll<HTMLElement>('.side-body .row-name')].map((row) => ({
      key: row.dataset.key,
      text: (row.textContent || '').trim(),
    }))
  })
  expect(rows.map((row) => row.key)).toEqual(['__oas_resource__:ra', 'rl1', 'rl3', '__oas_resource__:rb', 'rl2', 'rl4'])
  expect(rows[0]!.text).toContain('设计')
  expect(rows[3]!.text).toContain('开发')
  expect(rows.filter((row) => row.key === 'rl3')).toHaveLength(1)
})

test('gantt 小时级班次：前推落在班次外吸附到下一班次起点', async ({ page }) => {
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-shift-hour')
  const host = page.locator('#gantt-shift-hour')
  expect(
    await host.evaluate((el) =>
      (
        el as unknown as {
          tasks: Array<{ id: string; start: string; end: string }>
        }
      ).tasks.find((task) => task.id === 'sh2'),
    ),
  ).toMatchObject({ start: '2026-03-03 09:00', end: '2026-03-03 10:00' })
})

test('gantt 小时级班次交集：多资源共同班次 11-12，后继落到次日 11:00', async ({ page }) => {
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-shift-intersect')
  const host = page.locator('#gantt-shift-intersect')
  expect(
    await host.evaluate((el) =>
      (
        el as unknown as {
          tasks: Array<{ id: string; start: string; end: string }>
        }
      ).tasks.find((task) => task.id === 'shi2'),
    ),
  ).toMatchObject({ start: '2026-03-03 11:00', end: '2026-03-03 12:00' })
})

// ===== 二期 opt-in 扩展（默认关 → 开启逐节点；暗色存在性；console 零告警）=====
// 动态挂载（页内 evaluate 建元素 + 固定 range 锚点），不依赖文档 demo 的数据漂移。

type GanttShadowHost = HTMLElement & { shadowRoot: ShadowRoot }

async function mountGantt(page: Page, id: string, attrs: Record<string, string>): Promise<void> {
  await page.evaluate(
    ({ id, attrs }) => {
      const el = document.createElement('oas-gantt')
      el.id = id
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
      document.body.appendChild(el)
    },
    { id, attrs },
  )
  await page.waitForFunction(
    (target) => {
      const el = document.getElementById(target) as GanttShadowHost | null
      return !!el?.shadowRoot && !!el.shadowRoot.querySelector('.bar')
    },
    id,
    { timeout: 30000 },
  )
}

test('gantt show-effort 工时列：默认关零节点、开启两列右对齐、暗色存在；console 零告警', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  const TASKS = JSON.stringify([
    {
      id: 'ef1',
      name: '任务一（12 天）',
      start: '2026-03-02',
      end: '2026-03-06',
      effort: 12,
    },
    {
      id: 'ef2',
      name: '任务二（2.5 天）',
      start: '2026-03-05',
      end: '2026-03-09',
      effort: 2.5,
    },
    {
      id: 'ef3',
      name: '任务三（未填）',
      start: '2026-03-10',
      end: '2026-03-11',
    },
  ])
  // 默认关：无 .effort 节点、表头无 has-effort
  await mountGantt(page, 'gantt-effort-off', {
    tasks: TASKS,
    'range-start': '2026-03-01',
    'range-end': '2026-03-31',
  })
  const off = page.locator('#gantt-effort-off')
  await expect(off.locator('.effort')).toHaveCount(0)
  expect(await off.locator('.side-head').evaluate((el) => el.classList.contains('has-effort'))).toBe(false)
  // 开启：表头 has-effort + 列头「工时」；三行各一个 .effort（12 / 2.5 / 空）
  await mountGantt(page, 'gantt-effort-on', {
    tasks: TASKS,
    'show-effort': '',
    'range-start': '2026-03-01',
    'range-end': '2026-03-31',
  })
  const on = page.locator('#gantt-effort-on')
  expect(await on.locator('.side-head').evaluate((el) => el.classList.contains('has-effort'))).toBe(true)
  await expect(on.locator('.side-head .head-effort')).toHaveText('工时')
  const cells = on.locator('.side-body .row-name .effort')
  await expect(cells).toHaveCount(3)
  await expect(cells.nth(0)).toHaveText('12')
  // 可读名带单位（i18n gantt.effortValue，与 resource 行头「成本 N」前缀方案对齐）
  await expect(cells.nth(0)).toHaveAttribute('aria-label', '工时 12 天')
  await expect(cells.nth(1)).toHaveText('2.5')
  await expect(cells.nth(2)).toHaveText('')
  // 暗色存在性（token 切换不丢节点）
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'))
  await expect(on.locator('.side-body .row-name .effort').first()).toBeVisible()
  expect(errors).toEqual([])
})

test('gantt show-status-line：状态竖线 + 条内 plan-ratio 刻度（里程碑二值/summary 不画）、默认关零节点、暗色存在', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  const TASKS = JSON.stringify([
    {
      id: 'st1',
      name: '任务（10 天）',
      start: '2026-03-02',
      end: '2026-03-11',
    },
    { id: 'stm', name: '里程碑', start: '2026-03-06' },
    {
      id: 'stp',
      name: '阶段',
      start: '2026-03-02',
      end: '2026-03-11',
      type: 'summary',
    },
    {
      id: 'stc',
      name: '子任务',
      start: '2026-03-02',
      end: '2026-03-06',
      parent: 'stp',
    },
    {
      id: 'std',
      name: '次日单日',
      start: '2026-03-03',
      end: '2026-03-03',
      parent: 'stp',
    },
  ])
  const RANGE = { 'range-start': '2026-03-01', 'range-end': '2026-03-31' }
  // 默认关：状态线 hidden、无刻度
  await mountGantt(page, 'gantt-status-off', {
    tasks: TASKS,
    'status-date': '2026-03-06',
    ...RANGE,
  })
  const off = page.locator('#gantt-status-off')
  await expect(off.locator('.status-line')).toBeHidden()
  await expect(off.locator('.plan-tick')).toHaveCount(0)
  // 开启（status-date 钉 03-06）：竖线可见且落在 03-06 列位（自适应列宽 → 相对几何断言：
  // 以 03-02 条（stc）为锚，col = std.left − stc.left（相邻两天），line.left = stc.left + 4 × col）
  await mountGantt(page, 'gantt-status-on', {
    tasks: TASKS,
    'show-status-line': '',
    'status-date': '2026-03-06',
    ...RANGE,
  })
  const on = page.locator('#gantt-status-on')
  await expect(on.locator('.status-line')).toBeVisible()
  const geom = await on.evaluate((el) => {
    const shadow = (el as unknown as { shadowRoot: ShadowRoot }).shadowRoot
    const leftOf = (id: string) =>
      Number.parseFloat(shadow.querySelector<HTMLElement>(`.bar[data-id="${id}"]`)?.style.left ?? 'NaN')
    return {
      line: Number.parseFloat(shadow.querySelector<HTMLElement>('.status-line')?.style.left ?? 'NaN'),
      stc: leftOf('stc'),
      std: leftOf('std'),
    }
  })
  const col = geom.std - geom.stc
  expect(col, '相邻两天列宽为正').toBeCloseTo(29.36, 1)
  expect(geom.line, '状态线落在 03-06 列位 = 03-02 条 + 4 列').toBeCloseTo(geom.stc + 4 * col, 1)
  await expect(on.locator('.bar[data-id="st1"] .plan-tick')).toHaveAttribute('data-plan-ratio', '0.5')
  await expect(on.locator('.bar[data-id="stc"] .plan-tick')).toHaveAttribute('data-plan-ratio', '1')
  // 含端日粒度：stc 03-02..03-06 在 status 03-06 已满 5/5 天；st1 10 天任务已耗 5 天（口径同 evm planned）
  // 里程碑二值：03-06 已到 start → 1；summary 无刻度
  await expect(on.locator('.bar[data-id="stm"] .plan-tick')).toHaveAttribute('data-plan-ratio', '1')
  await expect(on.locator('.bar[data-id="stp"] .plan-tick')).toHaveCount(0)
  // 暗色存在性
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'))
  await expect(on.locator('.bar[data-id="st1"] .plan-tick')).toBeVisible()
  expect(errors).toEqual([])
})

test('gantt baselines 多基线：baseline-id 选中条几何、未命中回落第一条 + 告警一次、暗色存在', async ({ page }) => {
  const errors: string[] = []
  const warns: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
    else if (m.type() === 'warning') warns.push(m.text())
  })
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  const TASKS = JSON.stringify([
    {
      id: 'mb1',
      name: '多基线任务',
      start: '2026-03-05',
      end: '2026-03-09',
      baselines: [
        { id: 'plan-a', start: '2026-03-01', end: '2026-03-03' },
        { id: 'plan-b', start: '2026-03-04', end: '2026-03-08', progress: 50 },
      ],
    },
  ])
  const RANGE = { 'range-start': '2026-03-01', 'range-end': '2026-03-31' }
  // 无 show-baseline：不渲染基线条（默认关）
  await mountGantt(page, 'gantt-baseline-off', {
    tasks: TASKS,
    'baseline-id': 'plan-b',
    ...RANGE,
  })
  await expect(page.locator('#gantt-baseline-off .baseline')).toHaveCount(0)
  // 开启 + plan-b：基线条 = 03-04..03-08（col 4 起，宽 5 天），进度覆盖层 50%
  await mountGantt(page, 'gantt-baseline-b', {
    tasks: TASKS,
    'show-baseline': '',
    'baseline-id': 'plan-b',
    ...RANGE,
  })
  const bl = page.locator('#gantt-baseline-b .baseline[data-id="mb1"]')
  await expect(bl).toBeVisible()
  // 自适应列宽 → 相对几何：col = bar(mb1).left − bl.left（任务 03-05 与基线 03-04 恰差 1 天）；
  // plan-b 宽 5 天 = 5 × col，进度覆盖层 50%
  const geo = await page.locator('#gantt-baseline-b').evaluate((el) => {
    const shadow = (el as unknown as { shadowRoot: ShadowRoot }).shadowRoot
    const num = (sel: string) => Number.parseFloat(shadow.querySelector<HTMLElement>(sel)?.style.left ?? 'NaN')
    const w = (sel: string) => Number.parseFloat(shadow.querySelector<HTMLElement>(sel)?.style.width ?? 'NaN')
    return {
      barLeft: num('.bar[data-id="mb1"]'),
      blLeft: num('.baseline[data-id="mb1"]'),
      blWidth: w('.baseline[data-id="mb1"]'),
    }
  })
  const col = geo.barLeft - geo.blLeft
  expect(col, '任务与基线恰差 1 天 → col 为正列宽').toBeCloseTo(29.36, 1)
  expect(geo.blWidth).toBeCloseTo(5 * col, 1)
  await expect(bl.locator('.baseline-progress')).toHaveAttribute('style', /width:\s*50%/)
  // baseline-id 未命中 → 回落第一条（03-01 起，col 1 = 36px，宽 3 天）+ 告警恰好一次
  await mountGantt(page, 'gantt-baseline-fallback', {
    tasks: TASKS,
    'show-baseline': '',
    'baseline-id': 'nope',
    ...RANGE,
  })
  const fb = page.locator('#gantt-baseline-fallback .baseline[data-id="mb1"]')
  await expect(fb).toBeVisible()
  // 回落第一条（03-01..03-03）：相对几何 —— 宽 = 3 天 = 3 × col（col 由 plan-b 实例同锚推导：
  // fallback 实例内任务条同一日期锚 → bar.left − fb.left = 4 天 × col）
  const fbGeo = await page.locator('#gantt-baseline-fallback').evaluate((el) => {
    const shadow = (el as unknown as { shadowRoot: ShadowRoot }).shadowRoot
    const num = (sel: string) => Number.parseFloat(shadow.querySelector<HTMLElement>(sel)?.style.left ?? 'NaN')
    const w = (sel: string) => Number.parseFloat(shadow.querySelector<HTMLElement>(sel)?.style.width ?? 'NaN')
    return {
      barLeft: num('.bar[data-id="mb1"]'),
      blLeft: num('.baseline[data-id="mb1"]'),
      blWidth: w('.baseline[data-id="mb1"]'),
    }
  })
  const fbCol = (fbGeo.barLeft - fbGeo.blLeft) / 4
  expect(fbCol, '任务 03-05 与基线 03-01 相差 4 天 → 推导列宽为正').toBeCloseTo(29.36, 1)
  expect(fbGeo.blWidth).toBeCloseTo(3 * fbCol, 1)
  // devWarn 一次的告警断言在单测覆盖（预览站为生产构建，devWarn 被静默，e2e 只验证回落几何）
  // 暗色存在性
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'))
  await expect(bl).toBeVisible()
  expect(errors).toEqual([])
})

// 回归：违约行名（.row-name.conflict）落在斑马纹行底上必须仍达 WCAG AA 4.5:1。
// 旧缺省 --oas-color-danger（#dc2626）在 --oas-color-bg-hover（#f4f4f5）条纹底上实测 4.42 < 4.5；
// 缺省改 --oas-color-danger-text（危险文字色，暗色另有变体）后达标。
// 断言口径：用真实计算色（getComputedStyle）算 WCAG 相对亮度对比，不锁具体 token 值。
/** 量测违约行名在斑马纹行底上的 WCAG 对比度（dark 时切 html.dark 后重新量测） */
async function measureConflictContrast(page: Page, dark: boolean): Promise<{ ratio: number; fg: string; bg: string }> {
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  return page.evaluate(async (darkMode: boolean) => {
    await customElements.whenDefined('oas-gantt')
    if (darkMode) document.documentElement.classList.add('dark')
    const tasks = JSON.stringify([
      { id: 'ok', name: '按期', start: '2026-03-02', end: '2026-03-04' },
      // 结束晚于截止日 → 违约（.conflict）；绝对行号 1 = 斑马纹行
      { id: 'late', name: '违约', start: '2026-03-02', end: '2026-03-04', deadline: '2026-03-03' },
    ])
    const el = document.createElement('oas-gantt')
    el.id = 'gantt-conflict-contrast'
    el.setAttribute('stripe', '')
    el.setAttribute('tasks', tasks)
    el.setAttribute('range-start', '2026-03-01')
    el.setAttribute('range-end', '2026-03-31')
    el.style.width = '900px'
    document.body.appendChild(el)
    await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))
    const row = el.shadowRoot?.querySelector<HTMLElement>('.row-name.conflict[data-stripe]')
    if (!row) return { ratio: -1, fg: '', bg: '' }
    const parse = (css: string): [number, number, number] => {
      const m = css.match(/rgba?\(([^)]+)\)/)
      if (!m) return [0, 0, 0]
      const parts = m[1]!.split(',').map((v) => Number.parseFloat(v))
      return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0]
    }
    const lum = ([r, g, b]: [number, number, number]): number => {
      const lin = (c: number): number => {
        const s = c / 255
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
      }
      return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
    }
    const cs = getComputedStyle(row)
    const fg = parse(cs.color)
    const bg = parse(cs.backgroundColor)
    const l1 = lum(fg)
    const l2 = lum(bg)
    const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
    return { ratio, fg: cs.color, bg: cs.backgroundColor }
  }, dark)
}

test('gantt 违约行名在斑马纹底上对比度 ≥ 4.5（WCAG AA，亮色）', async ({ page }) => {
  const result = await measureConflictContrast(page, false)
  expect(result.ratio, `违约行名 ${result.fg} 落在条纹底 ${result.bg} 上应 ≥ 4.5:1`).toBeGreaterThanOrEqual(4.5)
})

test('gantt 违约行名在斑马纹底上对比度 ≥ 4.5（WCAG AA，暗色）', async ({ page }) => {
  const result = await measureConflictContrast(page, true)
  expect(result.ratio, `暗色违约行名 ${result.fg} 落在条纹底 ${result.bg} 上应 ≥ 4.5:1`).toBeGreaterThanOrEqual(4.5)
})

test('gantt 超配避让 levelConflicts：oas-level 事件派发 + 冲突标注消除 + 幂等（真实链路固化）', async ({ page }) => {
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-level-demo')
  const fired: string[] = []
  await page.evaluate(() => {
    ;(window as unknown as { __levelFired: unknown[] }).__levelFired = []
    document.querySelector('#gantt-level-demo')!.addEventListener('oas-level', (e) => {
      ;(window as unknown as { __levelFired: unknown[] }).__levelFired.push((e as CustomEvent).detail)
    })
  })
  const conflictsBefore = await page.evaluate(
    () =>
      document.querySelector('#gantt-level-demo')!.shadowRoot!.querySelectorAll('.conflict, [class*="conflict"]')
        .length,
  )
  // demo 数据固定（张三双任务交叠）：精确断言 4 个冲突标注（2 条 × 行名/条各一处）
  expect(conflictsBefore, '避让前池内冲突标注数（固定 demo 数据）').toBe(4)
  await page.click('#gantt-level-run')
  // 事件驱动等待（不固定 sleep）：输出区切到「移动 N 条」即应用完成
  await page.waitForFunction(
    () => {
      const t = document.querySelector('#gantt-level-out')?.textContent ?? ''
      return t.includes('移动')
    },
    undefined,
    { timeout: 10000 },
  )
  const detail = await page.evaluate(
    () => (window as unknown as { __levelFired: Array<{ moved: unknown[] }> }).__levelFired[0],
  )
  // demo 场景确定性移动 1 条（lb）：事件派发 + detail 结构 + 精确移动数一并将死
  expect(detail?.moved.length, 'oas-level detail.moved 应为 [lb]').toBe(1)
  expect((detail?.moved[0] as { id?: string })?.id, '被移动任务应为 lb').toBe('lb')
  const conflictsAfter = await page.evaluate(
    () =>
      document.querySelector('#gantt-level-demo')!.shadowRoot!.querySelectorAll('.conflict, [class*="conflict"]')
        .length,
  )
  expect(conflictsAfter, '避让后冲突标注应清零').toBe(0)
  // 幂等：二次调用零移动（demo 输出区文案切换）
  await page.click('#gantt-level-run')
  await page.waitForFunction(
    () => {
      const t = document.querySelector('#gantt-level-out')?.textContent ?? ''
      return t.includes('幂等') || t.includes('未移动')
    },
    undefined,
    { timeout: 10000 },
  )
  const output = await page.evaluate(() => document.querySelector('#gantt-level-out')?.textContent ?? '')
  expect(output, '二次调用应反馈幂等未移动').toContain('幂等')
})

test('gantt reassign 改派模式：日期不动换资源 + 撤销回位（真实链路固化）', async ({ page }) => {
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-reassign-demo')
  type RaTask = { id: string; start: string; end?: string; resources?: string[] }
  const ra2Of = (): { start: string; end: string; resources: string[] } => {
    const g = document.querySelector('#gantt-reassign-demo')
    const t = (g as unknown as { tasks: RaTask[] }).tasks.find((x) => x.id === 'ra2')!
    return { start: t.start, end: t.end ?? t.start, resources: t.resources ?? [] }
  }
  const before = await page.evaluate(ra2Of)
  expect(before, 'demo 固定数据：ra2 在 alice').toEqual({
    start: '2026-03-05',
    end: '2026-03-09',
    resources: ['alice'],
  })
  await page.click('#gantt-reassign-run')
  await page.waitForFunction(
    () => (document.querySelector('#gantt-reassign-out')?.textContent ?? '').includes('改派'),
    undefined,
    { timeout: 10000 },
  )
  const after = await page.evaluate(ra2Of)
  // 日期不动、改派给空闲的 bob（确定性：受害者 = start 晚者 ra2，唯一空闲目标 bob）
  expect(after.start, '改派后起期不动').toBe('2026-03-05')
  expect(after.end, '改派后止期不动').toBe('2026-03-09')
  expect(after.resources, '改派后资源为 bob').toEqual(['bob'])
  const out = await page.evaluate(() => document.querySelector('#gantt-reassign-out')?.textContent ?? '')
  expect(out, '反馈应含改派目标与日期不动说明').toContain('bob')
  // 撤销回位：一条事务还原日期与分配
  await page.click('#gantt-reassign-undo')
  await page.waitForFunction(
    () => (document.querySelector('#gantt-reassign-out')?.textContent ?? '').includes('撤销'),
    undefined,
    { timeout: 10000 },
  )
  const undone = await page.evaluate(ra2Of)
  expect(undone, '撤销还原改派前分配').toEqual({ start: '2026-03-05', end: '2026-03-09', resources: ['alice'] })
})

test('gantt reassign 日历过滤：班次为空的空闲资源不可选，改派落可排者（固化）', async ({ page }) => {
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-reassign-cal-demo')
  type RcTask = { id: string; start: string; end?: string; resources?: string[] }
  const rc2Of = (): { start: string; end: string; resources: string[] } => {
    const g = document.querySelector('#gantt-reassign-cal-demo')
    const t = (g as unknown as { tasks: RcTask[] }).tasks.find((x) => x.id === 'rc2')!
    return { start: t.start, end: t.end ?? t.start, resources: t.resources ?? [] }
  }
  const before = await page.evaluate(rc2Of)
  expect(before, 'demo 固定数据：rc2 在 alice').toEqual({
    start: '2026-03-05',
    end: '2026-03-09',
    resources: ['alice'],
  })
  await page.click('#gantt-reassign-cal-run')
  await page.waitForFunction(
    () => (document.querySelector('#gantt-reassign-cal-out')?.textContent ?? '').includes('改派目标'),
    undefined,
    { timeout: 10000 },
  )
  const after = await page.evaluate(rc2Of)
  // r3 班次为空（resources 属性 shifts: [] → taskCalendar days 空集 = 永不可排）：
  // 虽时间完全空闲且池首见序在 bob 之前，改派仍须跳过它，落可排的 bob；日期不动
  expect(after.start, '改派后起期不动').toBe('2026-03-05')
  expect(after.end, '改派后止期不动').toBe('2026-03-09')
  expect(after.resources, '改派落可排的 bob（不可排的 r3 被跳过）').toEqual(['bob'])
  const out = await page.evaluate(() => document.querySelector('#gantt-reassign-cal-out')?.textContent ?? '')
  expect(out, '反馈应含改派目标 bob').toContain('bob')
  expect(out, '反馈不得把 r3 报告为改派目标').not.toContain('r3')
})

/** 真实点击指定 modal 的「确定」：按 __overlayPortalOwner 匹配所属 portal 宿主（含 fs===owner 挂自身 shadow），回退组件原位 shadow */
async function clickModalOk(page: Page, modalSel: string): Promise<void> {
  const findOk = (sel: string): HTMLElement | null => {
    const owner = document.querySelector(sel)
    if (!owner) return null
    const portalSel = '.oas-portal-modal'
    const ownHost = owner.shadowRoot?.querySelector<HTMLElement>(portalSel)
    const host =
      ownHost && (ownHost as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === owner
        ? ownHost
        : [...document.querySelectorAll<HTMLElement>(portalSel)].find(
            (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === owner,
          )
    return (
      host?.shadowRoot?.querySelector<HTMLElement>('[part="ok"]') ??
      owner.shadowRoot?.querySelector<HTMLElement>('[part="ok"]') ??
      null
    )
  }
  await page.waitForFunction(findOk, modalSel, { timeout: 5000 })
  const handle = await page.evaluateHandle(findOk, modalSel)
  const okBtn = handle.asElement()
  try {
    if (!okBtn) throw new Error(`未找到弹窗确定按钮：${modalSel}`)
    await okBtn.click()
  } finally {
    await handle.dispose()
  }
}

test('gantt 任务-资源分配编辑：编辑弹窗池内多选 + 未登记只读 chip + updateTask 写回 + 任务管理器入口切换', async ({
  page,
}) => {
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-edit')
  const ged = page.locator('#gantt-edit')

  // 打开 e2（bob 勾选 + 未登记 ghost 只读 chip）
  await ged.locator('.bars .bar[data-id="e2"]').dblclick()
  await page.waitForFunction(
    () => document.querySelector('#gantt-edit-modal')?.hasAttribute('visible') === true,
    undefined,
    { timeout: 10000 },
  )
  const state = await page.evaluate(() => {
    const g = document.getElementById('gantt-edit-res') as unknown as { shadowRoot: ShadowRoot; value: string[] }
    const boxes = [...g.shadowRoot.querySelectorAll('oas-checkbox')]
    return {
      labels: boxes.map((b) => b.textContent.trim()),
      value: g.value,
      chips: [...document.querySelectorAll('#gantt-edit-res-chips [data-unregistered]')].map((c) =>
        c.textContent.trim(),
      ),
    }
  })
  // 共享池跨 demo 共存：同页其他 demo（如 reassign 候选日历 demo）也会登记资源——
  // 断言只锁前两位池登记序（张三/李四），不锁全集长度（防同页 demo 互相污染）
  expect(state.labels.slice(0, 2), '池内已登记资源渲染为多选勾选（池登记序）').toEqual(['张三', '李四'])
  expect(state.value, '任务现有池内分配应预勾选').toEqual(['bob'])
  expect(state.chips, '未登记 id 渲染为只读 chip').toEqual(['ghost'])

  // 勾选张三 → 保存 → updateTask 写回（保留 ghost）
  await page.locator('#gantt-edit-res oas-checkbox').first().click()
  await clickModalOk(page, '#gantt-edit-modal')
  await page.waitForFunction(
    () => document.querySelector('#gantt-edit-modal')?.hasAttribute('visible') === false,
    undefined,
    { timeout: 10000 },
  )
  const e2res = await page.evaluate(
    () =>
      (
        document.querySelector('#gantt-edit') as unknown as { tasks: Array<{ id: string; resources?: string[] }> }
      ).tasks.find((t) => t.id === 'e2')!.resources,
  )
  expect(e2res, '保存应写回勾选结果 + 只读 chip 保留').toEqual(['alice', 'bob', 'ghost'])

  // 重开 e1（alice 预勾选、无 chip）→ 取消勾选保存 → resources 清空（字段删除）
  await ged.locator('.bars .bar[data-id="e1"]').dblclick()
  await page.waitForFunction(
    () => document.querySelector('#gantt-edit-modal')?.hasAttribute('visible') === true,
    undefined,
    { timeout: 10000 },
  )
  const state1 = await page.evaluate(() => {
    const g = document.getElementById('gantt-edit-res') as unknown as { value: string[] }
    return { value: g.value, chips: document.querySelectorAll('#gantt-edit-res-chips [data-unregistered]').length }
  })
  expect(state1.value, 'e1 预勾选 alice').toEqual(['alice'])
  expect(state1.chips, 'e1 无未登记 chip').toBe(0)
  await page.locator('#gantt-edit-res oas-checkbox').first().click()
  await clickModalOk(page, '#gantt-edit-modal')
  await page.waitForFunction(
    () => document.querySelector('#gantt-edit-modal')?.hasAttribute('visible') === false,
    undefined,
    { timeout: 10000 },
  )
  const e1HasRes = await page.evaluate(() => {
    const t = (
      document.querySelector('#gantt-edit') as unknown as { tasks: Array<{ id: string; resources?: string[] }> }
    ).tasks.find((x) => x.id === 'e1')!
    return Array.isArray(t.resources) && t.resources.length > 0
  })
  expect(e1HasRes, '清空勾选保存后 resources 应删除').toBe(false)

  // 任务管理器入口：选中行 → 切换资源分配按钮（同一 updateTask 通道）
  await waitGantt(page, 'gantt-tm')
  await page.locator('#gantt-tm .side-body .row-name[data-key="d2"]').click()
  await page.click('#gantt-tm-assign')
  await page.waitForFunction(
    () => (document.querySelector('#gantt-tm-output')?.textContent ?? '').includes('取消张三'),
    undefined,
    { timeout: 10000 },
  )
  const d2a = await page.evaluate(
    () =>
      (
        document.querySelector('#gantt-tm') as unknown as { tasks: Array<{ id: string; resources?: string[] }> }
      ).tasks.find((t) => t.id === 'd2')!.resources ?? [],
  )
  expect(d2a, '切换后取消 alice').not.toContain('alice')
  await page.click('#gantt-tm-assign')
  await page.waitForFunction(
    () => (document.querySelector('#gantt-tm-output')?.textContent ?? '').includes('已分配张三'),
    undefined,
    { timeout: 10000 },
  )
  const d2b = await page.evaluate(
    () =>
      (
        document.querySelector('#gantt-tm') as unknown as { tasks: Array<{ id: string; resources?: string[] }> }
      ).tasks.find((t) => t.id === 'd2')!.resources ?? [],
  )
  expect(d2b, '再次切换恢复 alice').toContain('alice')
})

test('gantt 泳道内嵌负荷：lane 摘要行缩略条 + 超配格 + 成员行/未分配行无', async ({ page }) => {
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-resource-lanes')
  const el = page.locator('#gantt-resource-lanes')
  const ra = el.locator('.side-body .row-name[data-key="__oas_resource__:ra"] .lane-load')
  const rb = el.locator('.side-body .row-name[data-key="__oas_resource__:rb"] .lane-load')
  await expect(ra, 'ra 泳道行渲染缩略条').toBeVisible()
  await expect(rb, 'rb 泳道行渲染缩略条').toBeVisible()
  // rl2(03-03..03-06) × rl3(03-05..03-07) 在 rb 上交叠 03-05..03-06 → 200% 超配格；ra 无交叠
  expect(await ra.locator('i.over').count(), 'ra 无超配格').toBe(0)
  expect(await rb.locator('i.over').count(), 'rb 有超配格').toBeGreaterThanOrEqual(1)
  const rbTitle = await rb.getAttribute('title')
  expect(rbTitle, 'hover title 带峰值百分数').toContain('200%')
  await expect(el.locator('.side-body .row-name[data-key="rl1"] .lane-load'), '成员行不渲染缩略条').toHaveCount(0)
  await expect(el.locator('.side-body .row-name[data-key="rl4"] .lane-load'), '未分配任务行不渲染缩略条').toHaveCount(0)
})

// 任务网格面板（task-columns / checkable）：工单排产 demo 真实链路固化——
// 列头三列与行逐列左缘一致、复选/列头三态、全选写 selection 并刷新页面反馈、console 零 error、暗色可渲染。
test('gantt 任务网格面板：列头三列 + 复选三态 + 列头全选写 selection + 反馈刷新（工单排产 demo）', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-grid-demo')

  const state = await page.evaluate(() => {
    const g = document.getElementById('gantt-grid-demo') as HTMLElement & { shadowRoot: ShadowRoot }
    const root = g.shadowRoot
    const head = root.querySelector('.side-head')!
    const rows = [...root.querySelectorAll('.row-name')]
    return {
      headers: [...head.querySelectorAll('.head-col')].map((h) => h.textContent!.trim()),
      rows: rows.length,
      checkCells: rows.filter((r) => !!r.querySelector('.check-cell .gantt-check')).length,
      headState: head.querySelector('.head-check .gantt-check')!.getAttribute('aria-checked'),
      colLeftsHead: [...head.querySelectorAll('.head-col')].map((c) => Math.round(c.getBoundingClientRect().left)),
      colLeftsRow: [...rows[0]!.querySelectorAll('.task-cell')].map((c) => Math.round(c.getBoundingClientRect().left)),
    }
  })
  expect(state.headers, '列头文案来自 task-columns 声明').toEqual(['工单 / 工序', '产品明细', '数量'])
  expect(state.checkCells, '每行都有复选格').toBe(state.rows)
  expect(state.headState, '初始无选中：列头三态 false').toBe('false')
  expect(state.colLeftsRow, '表头与行逐列左缘一致（列对齐契约）').toEqual(state.colLeftsHead)

  // 真点第一行复选 → mixed + 页面反馈文本
  await page.evaluate(() => {
    const root = (document.getElementById('gantt-grid-demo') as HTMLElement & { shadowRoot: ShadowRoot }).shadowRoot
    ;(root.querySelector('.row-name .check-cell .gantt-check') as HTMLButtonElement).click()
  })
  await expect(page.locator('#gantt-grid-out'), '行勾选刷新宿主反馈').toContainText('已选 1 行')
  expect(
    await page.evaluate(() => {
      const root = (document.getElementById('gantt-grid-demo') as HTMLElement & { shadowRoot: ShadowRoot }).shadowRoot
      return root.querySelector('.head-check .gantt-check')!.getAttribute('aria-checked')
    }),
    '部分选中：列头 mixed',
  ).toBe('mixed')

  // 列头全选 → selection 全量写回 + 三态 true
  await page.evaluate(() => {
    const root = (document.getElementById('gantt-grid-demo') as HTMLElement & { shadowRoot: ShadowRoot }).shadowRoot
    ;(root.querySelector('.head-check .gantt-check') as HTMLButtonElement).click()
  })
  const all = await page.evaluate(() => {
    const g = document.getElementById('gantt-grid-demo') as HTMLElement & {
      shadowRoot: ShadowRoot
      selection: string[]
    }
    return {
      sel: g.selection.length,
      head: g.shadowRoot.querySelector('.head-check .gantt-check')!.getAttribute('aria-checked'),
    }
  })
  expect(all.sel, '列头全选写入全部 7 行').toBe(7)
  expect(all.head, '全选后列头三态 true').toBe('true')

  // 暗色：网格与复选格仍可见（token 通道）
  await page.evaluate(() => document.documentElement.classList.add('dark'))
  const darkOk = await page.evaluate(() => {
    const root = (document.getElementById('gantt-grid-demo') as HTMLElement & { shadowRoot: ShadowRoot }).shadowRoot
    const check = root.querySelector('.row-name .check-cell .gantt-check') as HTMLElement
    const cell = root.querySelector('.row-name .task-cell') as HTMLElement
    return {
      checkVisible: check.getBoundingClientRect().width > 0,
      cellVisible: cell.getBoundingClientRect().width > 0,
      cellColor: getComputedStyle(cell).color,
    }
  })
  expect(darkOk.checkVisible, '暗色下复选格可见').toBe(true)
  expect(darkOk.cellVisible, '暗色下网格单元格可见').toBe(true)
  expect(darkOk.cellColor, '暗色单元格走 token 颜色（非空）').not.toBe('')
  expect(errors, 'console 零 error').toEqual([])
})

// 空态 zh 文案回归锁（i18n data 域切片细分批）：空 tasks → .empty 显示 gantt.empty「暂无任务」，
// 固化「用户可见 zh 文案」——域切片导入/注册链若破坏，此处的文案会回退成 raw key（可见 regression）
test('gantt 空态 zh 文案：空数据显示「暂无任务」（域切片细分回归锁）', async ({ page }) => {
  await page.goto('/components/gantt.html', { waitUntil: 'domcontentloaded' })
  await waitGantt(page, 'gantt-basic')
  // demo 页无空数据实例：动态注入一个空 tasks 的 gantt（customElements 已随页面就绪）
  await page.evaluate(() => {
    const el = document.createElement('oas-gantt') as HTMLElement & { tasks: unknown[] }
    el.id = 'qa-gantt-empty'
    el.setAttribute('height', '120')
    document.body.appendChild(el)
    el.tasks = []
  })
  const empty = page.locator('#qa-gantt-empty').locator('.empty:not([hidden])')
  await expect(empty, '空态容器应在数据为空时显示').toBeVisible()
  await expect(empty, '空态文案应为 zh 文案「暂无任务」（gantt.empty），不得回退 raw key').toContainText('暂无任务')
})
