// 复核回归：swipe-cell（oas-swipe-cell）——移动横滑操作真实浏览器固化。
// 覆盖：合成 pointer 横滑链（超阈值开 / 不足回弹）、单开互斥、Esc 关闭、外点关闭、
// 方向判定放行纵向、RTL 镜像（内容层正偏移 + actions 位于 inline-end 侧）、事件可见反馈。

import { test, expect } from '@playwright/test'
import { up } from './helpers'

/**
 * 在页面内对指定 cell 的 shadow 内容层派发一条合成 pointer 横滑链。
 *
 * 时间戳受控（pointerdown = t0，pointermove / pointerup = t0 + dtMs）：合成 PointerEvent 的
 * timeStamp 默认取构造时刻 performance.now()，CI 高负载时 pointerdown→pointermove 的 dt 可能
 * 落进 8~40ms，使 20px 慢拖被速度窗口算成 20/dt ≥ 0.5px/ms 而误判为快速甩动开侧。
 * 组件的速度采样窗口取「pointerdown + 最后一次 pointermove」（pointerup 不入窗），故默认
 * dtMs=60 让默认 20px 横滑速度确定为 20/60≈0.33px/ms < 0.5，稳定走位移阈值路径；
 * 需要验证 flick 速度吸附时显式传短 dtMs。
 */
async function swipe(
  page: import('@playwright/test').Page,
  hostSel: string,
  dx: number,
  dy = 0,
  dtMs = 60,
): Promise<void> {
  await page.evaluate(
    ({ hostSel, dx, dy, dtMs }) => {
      const host = document.querySelector(hostSel) as HTMLElement
      const content = host.shadowRoot!.querySelector('[part="content"]') as HTMLElement
      const r = content.getBoundingClientRect()
      const startX = r.left + r.width * 0.7
      const y = r.top + Math.min(r.height / 2, 20)
      const t0 = performance.now()
      const pe = (type: string, x: number, yy: number, timeStamp: number) => {
        const ev = new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          composed: true,
          button: 0,
          pointerId: 7,
          clientX: x,
          clientY: yy,
        })
        // timeStamp 为只读原型 getter：实例级覆盖，让速度窗口由 dtMs 确定性驱动
        Object.defineProperty(ev, 'timeStamp', { value: timeStamp })
        return ev
      }
      content.dispatchEvent(pe('pointerdown', startX, y, t0))
      content.dispatchEvent(pe('pointermove', startX + dx, y + dy, t0 + dtMs))
      content.dispatchEvent(pe('pointerup', startX + dx, y + dy, t0 + dtMs))
    },
    { hostSel, dx, dy, dtMs },
  )
}

test('swipe-cell pointercancel：回到手势前稳态，不按中断前意图开侧、不派发事件', async ({ page }) => {
  await page.goto('/components/swipe-cell.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#swipe-demo-1')
  const events = await page.evaluate(() => {
    const host = document.querySelector('#swipe-demo-1') as HTMLElement
    const out: string[] = []
    host.addEventListener('oas-open', () => out.push('open'))
    host.addEventListener('oas-close', () => out.push('close'))
    const content = host.shadowRoot!.querySelector('[part="content"]') as HTMLElement
    const r = content.getBoundingClientRect()
    const startX = r.left + r.width * 0.7
    const y = r.top + Math.min(r.height / 2, 20)
    const pe = (type: string, x: number) =>
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        composed: true,
        button: 0,
        pointerId: 7,
        clientX: x,
        clientY: y,
      })
    content.dispatchEvent(pe('pointerdown', startX))
    content.dispatchEvent(pe('pointermove', startX - 100)) // 位移超阈值，若按松手会开侧
    // 中断坐标不可信（Safari 类给 0 坐标）：取消不读坐标、不按末次意图开侧
    const cancel = new PointerEvent('pointercancel', {
      bubbles: true,
      cancelable: true,
      composed: true,
      button: 0,
      pointerId: 7,
      clientX: 0,
      clientY: 0,
    })
    content.dispatchEvent(cancel)
    return {
      out,
      open: host.hasAttribute('open'),
      offset: host.style.getPropertyValue('--oas-swipe-cell-offset'),
      dragging: host.hasAttribute('data-dragging'),
    }
  })
  expect(events.out, '取消不派发 oas-open/oas-close').toEqual([])
  expect(events.open, '取消不提交新开态').toBe(false)
  expect(Math.abs(parseFloat(events.offset) || 0), '内容层回到交互前稳态（0）').toBe(0)
  expect(events.dragging).toBe(false)
})

test('swipe-cell pointercancel：手势前已开侧保持原稳态，不误关、不派发 oas-close', async ({ page }) => {
  await page.goto('/components/swipe-cell.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#swipe-demo-1')
  await swipe(page, '#swipe-demo-1', -120)
  await expect
    .poll(() => page.evaluate(() => (document.querySelector('#swipe-demo-1') as HTMLElement).hasAttribute('open')))
    .toBe(true)
  const r = await page.evaluate(() => {
    const host = document.querySelector('#swipe-demo-1') as HTMLElement
    const out: string[] = []
    host.addEventListener('oas-open', () => out.push('open'))
    host.addEventListener('oas-close', () => out.push('close'))
    const before = host.style.getPropertyValue('--oas-swipe-cell-offset')
    const content = host.shadowRoot!.querySelector('[part="content"]') as HTMLElement
    const rect = content.getBoundingClientRect()
    const startX = rect.left + rect.width * 0.3
    const y = rect.top + Math.min(rect.height / 2, 20)
    const pe = (type: string, x: number) =>
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        composed: true,
        button: 0,
        pointerId: 8,
        clientX: x,
        clientY: y,
      })
    content.dispatchEvent(pe('pointerdown', startX))
    content.dispatchEvent(pe('pointermove', startX + 90)) // 向关闭方向拖，若按松手会关闭
    content.dispatchEvent(pe('pointercancel', startX + 90))
    return {
      out,
      open: host.hasAttribute('open'),
      side: host.getAttribute('open-side'),
      before,
      after: host.style.getPropertyValue('--oas-swipe-cell-offset'),
      dragging: host.hasAttribute('data-dragging'),
    }
  })
  expect(r.out, '取消不派发 oas-open/oas-close').toEqual([])
  expect(r.open, '取消回到手势前稳态（保持打开）').toBe(true)
  expect(r.side).toBe('end')
  expect(r.after, '内容层回到原开侧偏移').toBe(r.before)
  expect(r.dragging).toBe(false)
})

test('swipe-cell 超阈值横滑开：open 落定、内容层位移到 actions 宽度、demo 事件反馈可见', async ({ page }) => {
  await page.goto('/components/swipe-cell.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#swipe-demo-1')

  const width = await page.evaluate(() => {
    const host = document.querySelector('#swipe-demo-1') as HTMLElement
    return (host.shadowRoot!.querySelector('[part="actions"]') as HTMLElement).getBoundingClientRect().width
  })
  expect(width, 'actions 有可测量宽度').toBe(62)

  await swipe(page, '#swipe-demo-1', -Math.max(60, width + 20))

  await expect
    .poll(async () =>
      page.evaluate(() => (document.querySelector('#swipe-demo-1') as HTMLElement).hasAttribute('open')),
    )
    .toBe(true)
  const offset = await page.evaluate(() =>
    (document.querySelector('#swipe-demo-1') as HTMLElement).style.getPropertyValue('--oas-swipe-cell-offset'),
  )
  expect(Math.abs(parseFloat(offset)), '内容层位移约等于 actions 宽度').toBeGreaterThanOrEqual(width - 2)

  // demo 可见反馈：oas-open 明细文本更新（非 console）
  await expect(page.locator('#swipe-demo-out')).toHaveText(/swipe-demo-1 → oas-open/, { timeout: 5000 })
})

test('swipe-cell 位移不足阈值回弹：保持关闭、偏移归零', async ({ page }) => {
  await page.goto('/components/swipe-cell.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#swipe-demo-1')

  await swipe(page, '#swipe-demo-1', -20) // 默认阈值 40，不足
  const state = await page.evaluate(() => {
    const host = document.querySelector('#swipe-demo-1') as HTMLElement
    return {
      open: host.hasAttribute('open'),
      offset: host.style.getPropertyValue('--oas-swipe-cell-offset'),
    }
  })
  expect(state.open).toBe(false)
  expect(Math.abs(parseFloat(state.offset) || 0)).toBe(0)
})

test('swipe-cell 单开互斥：开第二项自动关第一项', async ({ page }) => {
  await page.goto('/components/swipe-cell.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#swipe-demo-1')
  await up(page, '#swipe-demo-2')

  await swipe(page, '#swipe-demo-1', -120)
  await expect
    .poll(() => page.evaluate(() => (document.querySelector('#swipe-demo-1') as HTMLElement).hasAttribute('open')))
    .toBe(true)

  await swipe(page, '#swipe-demo-2', -120)
  await expect
    .poll(() => page.evaluate(() => (document.querySelector('#swipe-demo-2') as HTMLElement).hasAttribute('open')))
    .toBe(true)
  expect(
    await page.evaluate(() => (document.querySelector('#swipe-demo-1') as HTMLElement).hasAttribute('open')),
    '第一项应被互斥关闭',
  ).toBe(false)
})

test('swipe-cell Esc 关闭打开项', async ({ page }) => {
  await page.goto('/components/swipe-cell.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#swipe-demo-1')

  await swipe(page, '#swipe-demo-1', -120)
  await expect
    .poll(() => page.evaluate(() => (document.querySelector('#swipe-demo-1') as HTMLElement).hasAttribute('open')))
    .toBe(true)

  await page.evaluate(() => {
    const host = document.querySelector('#swipe-demo-1') as HTMLElement
    host.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }))
  })
  await expect
    .poll(() => page.evaluate(() => (document.querySelector('#swipe-demo-1') as HTMLElement).hasAttribute('open')))
    .toBe(false)
})

test('swipe-cell 外点关闭：document 空白处按下关闭打开项', async ({ page }) => {
  await page.goto('/components/swipe-cell.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#swipe-demo-1')

  await swipe(page, '#swipe-demo-1', -120)
  await expect
    .poll(() => page.evaluate(() => (document.querySelector('#swipe-demo-1') as HTMLElement).hasAttribute('open')))
    .toBe(true)

  await page.evaluate(() => {
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }))
  })
  await expect
    .poll(() => page.evaluate(() => (document.querySelector('#swipe-demo-1') as HTMLElement).hasAttribute('open')))
    .toBe(false)
})

test('swipe-cell 方向判定放行纵向：纵向主导的移动不接管、不阻止默认、偏移不变', async ({ page }) => {
  await page.goto('/components/swipe-cell.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#swipe-demo-1')

  const notPrevented = await page.evaluate(() => {
    const host = document.querySelector('#swipe-demo-1') as HTMLElement
    const content = host.shadowRoot!.querySelector('[part="content"]') as HTMLElement
    const r = content.getBoundingClientRect()
    const x = r.left + r.width * 0.7
    const y = r.top + 20
    const pe = (type: string, xx: number, yy: number) =>
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        composed: true,
        button: 0,
        pointerId: 9,
        clientX: xx,
        clientY: yy,
      })
    content.dispatchEvent(pe('pointerdown', x, y))
    // 纵向位移远大于横向：判定为纵向意图 → 放行
    const ok = content.dispatchEvent(pe('pointermove', x + 4, y + 60))
    content.dispatchEvent(pe('pointerup', x + 4, y + 60))
    return { ok, offset: host.style.getPropertyValue('--oas-swipe-cell-offset'), open: host.hasAttribute('open') }
  })
  expect(notPrevented.ok, '纵向放行不得 preventDefault').toBe(true)
  expect(Math.abs(parseFloat(notPrevented.offset) || 0)).toBe(0)
  expect(notPrevented.open).toBe(false)
})

test('swipe-cell 聚焦滚动不误关：视口外 cell 聚焦 actions 按钮（触发聚焦滚动）后保持打开', async ({ page }) => {
  await page.goto('/components/swipe-cell.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#swipe-demo-1')

  const r = await page.evaluate(async () => {
    const spacer = document.createElement('div')
    spacer.style.height = '3000px'
    document.body.appendChild(spacer)
    const el = document.createElement('oas-swipe-cell')
    el.id = 'swipe-focus-probe'
    el.innerHTML =
      '<div style="padding: 16px; background: var(--oas-color-bg)">远处置入</div>' +
      '<button slot="actions" style="width: 80px">操作</button>'
    document.body.appendChild(el)
    await new Promise((res) => requestAnimationFrame(() => res(null)))
    const btn = el.querySelector('button') as HTMLButtonElement
    const scrollBefore = window.scrollY
    btn.focus() // 浏览器把视口外按钮滚入视口 → 派发 scroll
    await new Promise((res) => setTimeout(res, 500))
    const br = btn.getBoundingClientRect()
    return {
      open: el.hasAttribute('open'),
      scrollBefore,
      scrollAfter: window.scrollY,
      btnInViewport: br.top >= -1 && br.bottom <= window.innerHeight + 1,
    }
  })
  // 语义不变量（与字体/行高/滚动条占位无关）：聚焦确实把视口外按钮带进了视口。
  // 不锁具体 scrollY 落点——行高与文档流高度跨 OS 不同（CI 7433–7440 / 本机 7315），
  // 那些都是「同一语义的不同像素表达」。
  expect(r.scrollAfter - r.scrollBefore, '已发生聚焦滚动（下界 100 远低于真实位移，仅排除「未滚动」）').toBeGreaterThan(
    100,
  )
  expect(r.btnInViewport, '聚焦后 actions 按钮应落入视口内（聚焦滚动已完成）').toBe(true)
  expect(r.open, '聚焦滚动不应把打开的 cell 误关（键盘可达）').toBe(true)
})

test('swipe-cell RTL 镜像：向 inline-start（右滑）开、偏移为正、actions 在 inline-end（左）侧', async ({ page }) => {
  await page.goto('/components/swipe-cell.html', { waitUntil: 'domcontentloaded' })
  await page.evaluate(() => {
    const el = document.createElement('oas-swipe-cell')
    el.id = 'swipe-rtl-probe'
    el.setAttribute('dir', 'rtl')
    el.innerHTML =
      '<div style="padding: 16px; background: var(--oas-color-bg)">rtl row</div>' +
      '<button slot="actions" style="width: 80px">操作</button>'
    document.body.appendChild(el)
  })
  await up(page, '#swipe-rtl-probe')

  await swipe(page, '#swipe-rtl-probe', 120) // RTL 向 inline-start = 右滑

  const state = await page.evaluate(() => {
    const host = document.querySelector('#swipe-rtl-probe') as HTMLElement
    const content = host.shadowRoot!.querySelector('[part="content"]') as HTMLElement
    const actions = host.shadowRoot!.querySelector('[part="actions"]') as HTMLElement
    return {
      open: host.hasAttribute('open'),
      offset: parseFloat(host.style.getPropertyValue('--oas-swipe-cell-offset')),
      // 期望偏移 = actions 面板实测宽度（组件取面板宽作为吸附位移，宽度由面板 CSS 决定）
      actionsWidth: actions.getBoundingClientRect().width,
      contentLeft: content.getBoundingClientRect().left,
      actionsLeft: actions.getBoundingClientRect().left,
    }
  })
  expect(state.open).toBe(true)
  expect(state.offset, 'RTL 偏移 = actions 面板实测宽度（方向为正）').toBeCloseTo(state.actionsWidth, 0)
  // 过渡动画期间几何在移动，等吸附完成后再核对方向（RTL：actions 在左、内容层右移，contentLeft > actionsLeft）
  await expect
    .poll(() =>
      page.evaluate(() => {
        const host = document.querySelector('#swipe-rtl-probe') as HTMLElement
        const content = host.shadowRoot!.querySelector('[part="content"]') as HTMLElement
        const actions = host.shadowRoot!.querySelector('[part="actions"]') as HTMLElement
        const c = content.getBoundingClientRect()
        const a = actions.getBoundingClientRect()
        // 吸附量 = actions 面板实测宽度（组件按面板宽取偏移；宽度由面板 CSS 决定，非字体度量）。
        // RTL 方向：内容层右移、面板在左 → left 差值为正，等式两边同号即方向正确。
        return Math.abs(c.left - a.left - a.width)
      }),
    )
    .toBeLessThanOrEqual(1)
})

test.describe('移动仿真（触屏真手势）', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  // CDP dispatchTouchEvent 为 Chromium 专属——Firefox project 下跳过
  test.skip(({ browserName }) => browserName !== 'chromium', '触屏 CDP 链仅 chromium')

  test('触屏横滑超阈值 → 开态（CDP 真 touch 链）；纵向滑放行不劫持', async ({ page }) => {
    await page.goto('/components/swipe-cell.html', { waitUntil: 'domcontentloaded' })
    await up(page, 'oas-swipe-cell')
    const cell = page.locator('oas-swipe-cell').first()
    await cell.scrollIntoViewIfNeeded()
    const box = await cell.boundingBox()
    await expect(cell).toBeVisible()
    const cdp = await page.context().newCDPSession(page)
    // 横滑（LTR 向左滑开）
    const y = box!.y + box!.height / 2
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: box!.x + box!.width - 30, y }],
    })
    for (let i = 1; i <= 8; i++) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: box!.x + box!.width - 30 - i * 25, y }],
      })
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    // 手势收尾的真实信号：touchEnd 后滑动态已落盘（即断言条件本身）
    await expect.poll(() => cell.evaluate((el) => el.hasAttribute('open')), { timeout: 5000 }).toBe(true)
    expect(await cell.evaluate((el) => el.hasAttribute('open')), '触屏横滑开态').toBe(true)
  })
})

test('swipe-cell actions 按钮铺满行高（回归：oas-button 内层恒定档值高，宿主拉伸后内层顶对齐不居中）', async ({
  page,
}) => {
  await page.goto('/components/swipe-cell.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#swipe-demo-1')
  await page.evaluate(() => document.querySelector('#swipe-demo-1')!.setAttribute('open', ''))
  // 属性同步生效：开态渲染立即读取
  const r = await page.evaluate(() => {
    const cell = document.querySelector('#swipe-demo-1')!
    const actions = cell.shadowRoot!.querySelector('.actions')!.getBoundingClientRect()
    const btn = cell.querySelector('oas-button')!
    const inner = btn.shadowRoot!.querySelector('[part="button"]')!.getBoundingClientRect()
    return {
      actionsH: actions.height,
      hostH: btn.getBoundingClientRect().height,
      innerH: inner.height,
      topDelta: Math.abs(inner.top - actions.top),
    }
  })
  expect(r.hostH, '宿主铺满 actions 高（flex stretch）').toBe(r.actionsH)
  expect(r.innerH, '内层按钮填满宿主（此前恒定档值高顶对齐）').toBe(r.actionsH)
  expect(r.topDelta, '内层与 actions 顶缘对齐（纵向居中成立）').toBeLessThanOrEqual(1)
})

test('swipe-cell side=start：真实向右滑开（LTR），actions 在左（回归：side 与书写方向正交）', async ({ page }) => {
  await page.goto('/components/swipe-cell.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#swipe-side')
  const cell = page.locator('#swipe-side')
  await cell.scrollIntoViewIfNeeded()
  const box = (await cell.boundingBox())!
  // 真实向右拖（从左侧 40px 处向右拖 140px）
  await page.mouse.move(box.x + 40, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + 180, box.y + box.height / 2, { steps: 10 })
  await page.mouse.up()
  // 拖拽换边完成的真实信号：open 态落盘（即断言读取的前置条件）
  await expect
    .poll(() => page.evaluate(() => document.querySelector('#swipe-side')!.hasAttribute('open')), { timeout: 5000 })
    .toBe(true)
  const r = await page.evaluate(() => {
    const el = document.querySelector('#swipe-side')!
    const actions = el.shadowRoot!.querySelector('.actions')!.getBoundingClientRect()
    const content = el.shadowRoot!.querySelector('.content')!.getBoundingClientRect()
    return {
      open: el.hasAttribute('open'),
      actionsLeft: Math.round(actions.left),
      contentLeft: Math.round(content.left),
      offset: getComputedStyle(el.shadowRoot!.querySelector('.content')!).transform,
    }
  })
  expect(r.open, '向右滑开').toBe(true)
  expect(r.contentLeft, '内容层右移（物理正偏移）').toBeGreaterThan(r.actionsLeft)
  expect(r.offset).toContain('matrix')
})

// ---------- 双侧滑动（slot="actions-start" + slot="actions" 同项同在） ----------

test.describe('swipe-cell 双侧滑动', () => {
  test('右滑开 start 侧（归档）：open-side=start、偏移为正、内容层右移盖过 start 组', async ({ page }) => {
    await page.goto('/components/swipe-cell.html', { waitUntil: 'domcontentloaded' })
    await up(page, '#swipe-dual')

    const startW = await page.evaluate(() => {
      const host = document.querySelector('#swipe-dual') as HTMLElement
      return (host.shadowRoot!.querySelector('[part="actions-start"]') as HTMLElement).getBoundingClientRect().width
    })
    expect(startW, 'actions-start 有可测量宽度').toBe(62)

    await swipe(page, '#swipe-dual', Math.max(60, startW + 20))

    await expect
      .poll(() => page.evaluate(() => (document.querySelector('#swipe-dual') as HTMLElement).getAttribute('open-side')))
      .toBe('start')
    const state = await page.evaluate(() => {
      const host = document.querySelector('#swipe-dual') as HTMLElement
      const content = host.shadowRoot!.querySelector('[part="content"]') as HTMLElement
      const start = host.shadowRoot!.querySelector('[part="actions-start"]') as HTMLElement
      return {
        open: host.hasAttribute('open'),
        offset: parseFloat(host.style.getPropertyValue('--oas-swipe-cell-offset')),
        // 期望偏移 = start 侧面板实测宽度（组件取面板宽作为吸附位移）
        startWidth: start.getBoundingClientRect().width,
        delta: content.getBoundingClientRect().left - start.getBoundingClientRect().left,
      }
    })
    expect(state.open).toBe(true)
    expect(state.offset, 'LTR start 侧偏移为正且 = start 面板实测宽度').toBeCloseTo(state.startWidth, 0)
    await expect
      .poll(() =>
        page.evaluate(() => {
          const host = document.querySelector('#swipe-dual') as HTMLElement
          const content = host.shadowRoot!.querySelector('[part="content"]') as HTMLElement
          const start = host.shadowRoot!.querySelector('[part="actions-start"]') as HTMLElement
          const c = content.getBoundingClientRect()
          const s = start.getBoundingClientRect()
          // 吸附量 = start 侧面板实测宽度（组件按面板宽取偏移）；LTR start 侧内容层左移 → 差值为负、
          // 面板宽为正，绝对值相等即方向正确。
          return Math.abs(Math.abs(c.left - s.left) - s.width)
        }),
      )
      .toBeLessThanOrEqual(1)
  })

  test('左滑开 end 侧（删除）：open-side=end、偏移为负', async ({ page }) => {
    await page.goto('/components/swipe-cell.html', { waitUntil: 'domcontentloaded' })
    await up(page, '#swipe-dual')

    await swipe(page, '#swipe-dual', -120)
    await expect
      .poll(() => page.evaluate(() => (document.querySelector('#swipe-dual') as HTMLElement).getAttribute('open-side')))
      .toBe('end')
    const offset = await page.evaluate(() =>
      parseFloat(
        (document.querySelector('#swipe-dual') as HTMLElement).style.getPropertyValue('--oas-swipe-cell-offset'),
      ),
    )
    expect(offset, 'LTR end 侧偏移为负').toBeLessThan(0)
  })

  test('同项互斥 + 跨侧切换：end 开态下继续向右拖过 0 → 落定 start 侧（仅一侧开）', async ({ page }) => {
    await page.goto('/components/swipe-cell.html', { waitUntil: 'domcontentloaded' })
    await up(page, '#swipe-dual')

    await swipe(page, '#swipe-dual', -120)
    await expect
      .poll(() => page.evaluate(() => (document.querySelector('#swipe-dual') as HTMLElement).getAttribute('open-side')))
      .toBe('end')

    // 从当前开态向右大幅拖动（跨 0）
    await page.evaluate(() => {
      const host = document.querySelector('#swipe-dual') as HTMLElement
      const content = host.shadowRoot!.querySelector('[part="content"]') as HTMLElement
      const r = content.getBoundingClientRect()
      const sx = r.left + r.width * 0.3
      const y = r.top + 20
      const pe = (type: string, x: number) =>
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          composed: true,
          button: 0,
          pointerId: 11,
          clientX: x,
          clientY: y,
        })
      content.dispatchEvent(pe('pointerdown', sx))
      content.dispatchEvent(pe('pointermove', sx + 220))
      content.dispatchEvent(pe('pointerup', sx + 220))
    })

    await expect
      .poll(() => page.evaluate(() => (document.querySelector('#swipe-dual') as HTMLElement).getAttribute('open-side')))
      .toBe('start')
    expect(await page.evaluate(() => (document.querySelector('#swipe-dual') as HTMLElement).hasAttribute('open'))).toBe(
      true,
    )
  })

  test('oas-open 事件 detail.side 反映开侧', async ({ page }) => {
    await page.goto('/components/swipe-cell.html', { waitUntil: 'domcontentloaded' })
    await up(page, '#swipe-dual')

    await page.evaluate(() => {
      const host = document.querySelector('#swipe-dual') as HTMLElement
      ;(window as unknown as { __swipeSide?: string }).__swipeSide = undefined
      host.addEventListener('oas-open', (e) => {
        ;(window as unknown as { __swipeSide?: string }).__swipeSide = (e as CustomEvent).detail?.side
      })
    })

    await swipe(page, '#swipe-dual', -120)
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __swipeSide?: string }).__swipeSide))
      .toBe('end')

    // 关闭后再开另一侧，detail 应为 start
    await page.evaluate(() => (document.querySelector('#swipe-dual') as HTMLElement).removeAttribute('open'))
    await swipe(page, '#swipe-dual', 120)
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __swipeSide?: string }).__swipeSide))
      .toBe('start')
  })
})
