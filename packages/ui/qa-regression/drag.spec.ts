// 用户回归：drag 的真实鼠标拖拽 / 点击阈值 / 手柄形态 / 键盘微调
// 只验证"机制"不够：这里断言真实指针移动后的位移、阈值内的点击、手柄区互斥与键盘可达。

import { expect, test } from '@playwright/test'
import { captureConsole, expectConsoleClean, up } from './helpers'

// 交互期 console/pageerror 零告警闭环（页面加载期由 console-sweep.spec.ts 覆盖）
test.beforeEach(async ({ page }) => {
  captureConsole(page)
})

test.afterEach(async ({ page }) => {
  expectConsoleClean(page)
})

/** 真实鼠标拖拽：从宿主中心按下并移动 */
async function dragBy(page: import('@playwright/test').Page, host: string, dx: number, dy: number): Promise<void> {
  const box = await page.locator(host).boundingBox()
  if (!box) throw new Error(`${host} 无可见矩形`)
  const startX = box.x + box.width / 2
  const startY = box.y + box.height / 2
  await page.mouse.move(startX, startY)
  await page.mouse.down()
  await page.mouse.move(startX + dx / 2, startY + dy / 2, { steps: 4 })
  await page.mouse.move(startX + dx, startY + dy, { steps: 4 })
  await page.mouse.up()
}

test('drag：真实鼠标拖拽越过阈值派发一次 oas-drag-start（source=pointer），阈值内点击不派发', async ({ page }) => {
  await page.goto('/components/drag.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#dg-button')
  await page.evaluate(() => {
    const el = document.querySelector('#dg-button')!
    const w = window as unknown as { __starts: Array<Record<string, unknown>> }
    w.__starts = []
    el.addEventListener('oas-drag-start', (event) => {
      w.__starts.push({ ...(event as CustomEvent).detail })
    })
  })
  const box = await page.locator('#dg-button').boundingBox()
  if (!box) throw new Error('#dg-button 无可见矩形')
  const startX = box.x + box.width / 2
  const startY = box.y + box.height / 2

  // 阈值内（2px）：视为点击，不得派发 drag-start
  await page.mouse.move(startX, startY)
  await page.mouse.down()
  await page.mouse.move(startX + 2, startY + 1)
  await page.mouse.up()
  expect(
    await page.evaluate(() => (window as unknown as { __starts: unknown[] }).__starts.length),
    '阈值内点击不得派发 oas-drag-start',
  ).toBe(0)

  // 真实鼠标拖拽（越过 4px）：恰好一次，detail 为起点坐标 + pointer 来源
  await dragBy(page, '#dg-button', -50, -30)
  const starts = await page.evaluate(() => (window as unknown as { __starts: Array<Record<string, unknown>> }).__starts)
  expect(starts, '一次拖拽只派发一次 oas-drag-start').toHaveLength(1)
  expect(starts[0]).toEqual({ x: 0, y: 0, source: 'pointer' })
})

test('drag：真实鼠标拖动客服钮，位移生效、位置记忆落盘、demo 反馈可见', async ({ page }) => {
  await page.goto('/components/drag.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#dg-button')
  const before = await page.evaluate(() => {
    const el = document.querySelector('#dg-button') as HTMLElement & { position: { x: number; y: number } }
    return { ...el.position, transform: el.style.transform }
  })
  // 客服钮初始贴在演示区右下角：向右已贴边（会被钳制），向左上拖才能自由移动
  await dragBy(page, '#dg-button', -60, -40)
  const after = await page.evaluate(() => {
    const el = document.querySelector('#dg-button') as HTMLElement & { position: { x: number; y: number } }
    return {
      position: { ...el.position },
      transform: el.style.transform,
      stored: window.localStorage.getItem('oas-drag-demo-button'),
      feedback: document.querySelector('#dg-button-out')!.textContent ?? '',
    }
  })
  expect(after.position.x, '横向位移应跟手').toBeLessThan(before.x - 30)
  expect(after.position.y, '纵向位移应跟手').toBeLessThan(before.y - 15)
  expect(after.transform, '位移必须体现在 transform 上（用户可见）').toContain('translate3d')
  expect(JSON.parse(after.stored ?? '{}'), 'remember 开启时应写入 localStorage').toMatchObject({
    x: expect.any(Number),
    y: expect.any(Number),
  })
  expect(after.feedback, 'demo 需要显示拖拽结束后的位置').toContain('客服钮位置结束')
})

test('drag：位移未达 4px 阈值时视为点击，宿主内按钮照常收到 click', async ({ page }) => {
  await page.goto('/components/drag.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#dg-button')
  await page.evaluate(() => {
    const button = document.querySelector('#dg-button oas-button')!
    ;(window as unknown as { __clicks: number }).__clicks = 0
    button.addEventListener('click', () => {
      ;(window as unknown as { __clicks: number }).__clicks += 1
    })
  })
  const box = await page.locator('#dg-button').boundingBox()
  const startX = box!.x + box!.width / 2
  const startY = box!.y + box!.height / 2
  await page.mouse.move(startX, startY)
  await page.mouse.down()
  await page.mouse.move(startX + 2, startY + 1)
  await page.mouse.up()

  const result = await page.evaluate(() => {
    const el = document.querySelector('#dg-button') as HTMLElement & { position: { x: number; y: number } }
    return { position: { ...el.position }, clicks: (window as unknown as { __clicks: number }).__clicks }
  })
  expect(result.position, '阈值内不得产生位移').toEqual({ x: 0, y: 0 })
  expect(result.clicks, '阈值内点击必须传到子元素').toBe(1)
})

test('drag：手柄形态只有手柄区起拖，面板内容区拖动无效', async ({ page }) => {
  await page.goto('/components/drag.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#dg-panel')
  // 从面板内容区（非手柄）拖动：不应移动
  await page.evaluate(() => {
    const panel = document.querySelector('#dg-panel') as HTMLElement
    const content = panel.querySelector('div:not([slot="handle"])') as HTMLElement
    const box = content.getBoundingClientRect()
    const send = (type: string, x: number, y: number) =>
      content.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          composed: true,
          pointerId: 9,
          clientX: x,
          clientY: y,
        }),
      )
    send('pointerdown', box.left + 10, box.top + 10)
    send('pointermove', box.left + 90, box.top + 10)
    send('pointerup', box.left + 90, box.top + 10)
  })
  const untouched = await page.evaluate(
    () => (document.querySelector('#dg-panel') as HTMLElement & { position: { x: number } }).position.x,
  )
  expect(untouched, '内容区不得起拖').toBe(0)

  // 从手柄拖动：应移动
  await page.evaluate(() => {
    const panel = document.querySelector('#dg-panel') as HTMLElement
    const handle = panel.querySelector('[slot="handle"]') as HTMLElement
    const box = handle.getBoundingClientRect()
    const send = (type: string, x: number, y: number) =>
      handle.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          composed: true,
          pointerId: 9,
          clientX: x,
          clientY: y,
        }),
      )
    send('pointerdown', box.left + 10, box.top + 10)
    send('pointermove', box.left + 70, box.top + 30)
    send('pointerup', box.left + 70, box.top + 30)
  })
  const moved = await page.evaluate(
    () => (document.querySelector('#dg-panel') as HTMLElement & { position: { x: number; y: number } }).position,
  )
  expect(moved.x).toBe(60)
  expect(moved.y).toBe(20)
})

test('drag：键盘方向键微调可聚焦生效，Shift 加速 10px，announce 有 aria-live 播报', async ({ page }) => {
  await page.goto('/components/drag.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#dg-chip')
  await page.evaluate(() => {
    const el = document.querySelector('#dg-chip') as HTMLElement
    el.focus()
  })
  await page.keyboard.press('ArrowRight')
  const afterOne = await page.evaluate(
    () => (document.querySelector('#dg-chip') as HTMLElement & { position: { x: number } }).position.x,
  )
  expect(afterOne, '单步应为 1px').toBe(1)

  await page.keyboard.down('Shift')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.up('Shift')
  const afterShift = await page.evaluate(() => {
    const el = document.querySelector('#dg-chip') as HTMLElement & { position: { x: number } }
    return {
      x: el.position.x,
      live: el.shadowRoot!.querySelector('[part="live"]')!.textContent ?? '',
      feedback: document.querySelector('#dg-chip-out')!.textContent ?? '',
    }
  })
  expect(afterShift.x, 'Shift 单步应为 10px').toBe(11)
  expect(afterShift.live, 'announce 开启时应有位置播报').not.toBe('')
  expect(afterShift.feedback).toContain('键盘')
})

test('drag：越过阈值拖完后，紧随的 click 被吞掉（落在子按钮的情形），下一次照常到达', async ({ page }) => {
  await page.goto('/components/drag.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#dg-button')
  // 说明：Chromium 在指针捕获后会把 click 派到最近公共祖先（oas-drag）而非子按钮；
  // 其他引擎 / 捕获失败时 click 会落到子按钮上（历史误触来源）。这里在真实浏览器里
  // 显式把 click 派到子按钮，验证「拖拽后那一次点击被拦下、下一次照常」的机制。
  const result = await page.evaluate(() => {
    const host = document.querySelector('#dg-button') as HTMLElement & { position: { x: number; y: number } }
    const button = document.querySelector('#dg-button oas-button') as HTMLElement
    const w = window as unknown as { __clicks: number }
    w.__clicks = 0
    button.addEventListener('click', () => {
      w.__clicks += 1
    })
    const box = host.getBoundingClientRect()
    const send = (type: string, x: number, y: number): void => {
      host.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          composed: true,
          pointerId: 21,
          button: 0,
          clientX: x,
          clientY: y,
        }),
      )
    }
    // 同一任务内完成一次完整拖拽（引擎在 pointerup 之后补发 click）
    send('pointerdown', box.left + 40, box.top + 20)
    send('pointermove', box.left + 40 - 50, box.top + 20 - 30)
    send('pointerup', box.left - 10, box.top - 10)
    const movedX = host.position.x
    button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true }))
    const afterDrag = w.__clicks
    button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true }))
    return { movedX, afterDrag, afterAll: w.__clicks }
  })
  expect(result.movedX, '拖拽本身要生效').toBeLessThan(-20)
  expect(result.afterDrag, '拖拽结束的 click 不得误触子按钮').toBe(0)
  expect(result.afterAll, '之后的正常点击不得被吞掉').toBe(1)
})

test('drag：惯性滑行真实几何终值（松手后继续前进、方向轴约束、最终停稳不回弹）', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/components/drag.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#dg-chip')

  const read = () =>
    page.evaluate(() => {
      const el = document.querySelector('#dg-chip') as HTMLElement & { position: { x: number; y: number } }
      const stage = document.querySelector('#dg-stage-axis') as HTMLElement
      const chipRect = el.getBoundingClientRect()
      const stageRect = stage.getBoundingClientRect()
      return {
        x: el.position.x,
        y: el.position.y,
        // 元素右缘相对舞台右缘的余量（边界钳制的几何证据）
        edgeGap: stageRect.right - chipRect.right,
        coasting: el.hasAttribute('data-coasting'),
      }
    })

  // 松手位置取 oas-drag-end（phase=release）事件里的同步 detail：该事件在惯性启动前同步派发。
  // mouse.up() 之后再异步读 position 会与首帧滑行竞态（WebKit 已实测），读到的是滑行后的位置。
  // 命名 handler：phase / 目标都对上才消费并移除——避免监听被无关的 oas-drag-end 提前消费
  await page.evaluate(() => {
    const w = window as unknown as { __dragRelease: { x: number; y: number } | null }
    w.__dragRelease = null
    const chip = document.querySelector('#dg-chip')
    const handler = (event: Event): void => {
      const detail = (event as CustomEvent<{ phase: string; x: number; y: number }>).detail
      if (detail.phase !== 'release' || event.target !== chip) return
      ;(window as unknown as { __dragRelease: { x: number; y: number } | null }).__dragRelease = {
        x: detail.x,
        y: detail.y,
      }
      document.removeEventListener('oas-drag-end', handler)
    }
    document.addEventListener('oas-drag-end', handler)
  })
  // 确定性快甩（+45@16ms → +90@32ms → 松手）：速度 = 窗口 3 点 (90-0)/32 = 2.8125 px/ms，
  // 三引擎一致滑行；真实鼠标快甩的派发时序引擎间不可复现（WebKit 已实测在「尖峰」与
  // 「同刻回退 0」之间随机抖动），惯性物理契约需要确定性速度输入才能稳定断言
  await flickSynthetic(page, '#dg-chip', 90)
  const release = await page.evaluate(() => {
    const captured = (window as unknown as { __dragRelease: { x: number; y: number } | null }).__dragRelease
    if (!captured) throw new Error('未捕获 oas-drag-end（phase=release）：松手事件未按契约同步派发')
    return captured
  })

  // 滑行窗口：等到 x 明显超过松手位置或已撞边界停下（条件等待，不用固定 sleep）
  await page.waitForFunction(
    (rx) => {
      const el = document.querySelector('#dg-chip') as HTMLElement & { position: { x: number } }
      return el.position.x > rx + 15 || !el.hasAttribute('data-coasting')
    },
    release.x,
    { timeout: 5000 },
  )
  const glided = await read()
  expect(glided.x, '松手后必须继续前进（惯性生效）').toBeGreaterThan(release.x + 15)
  expect(glided.y, 'axis="x" 下纵向不得漂移').toBe(0)
  expect(glided.edgeGap, '滑行终值不得越过舞台边界').toBeGreaterThanOrEqual(-1)

  // 停稳：再等一段时间后位置不再变化（衰减到停止，不回弹）
  await page.waitForFunction(
    () => {
      const el = document.querySelector('#dg-chip') as HTMLElement
      return !el.hasAttribute('data-coasting')
    },
    undefined,
    { timeout: 5000 },
  )
  const settled = await read()
  await page.waitForFunction(
    (sx) => {
      const el = document.querySelector('#dg-chip') as HTMLElement & { position: { x: number } }
      return Math.abs(el.position.x - sx) < 0.5
    },
    settled.x,
    { timeout: 2000 },
  )
  const stable = await read()
  expect(Math.abs(stable.x - settled.x), '停稳后位置不得继续漂移').toBeLessThan(0.5)
  expect(stable.x, '惯性只前进不倒退（不得回弹到起点）').toBeGreaterThanOrEqual(glided.x - 0.5)
  expect(stable.x).toBeGreaterThan(release.x)
})

test('drag：真实鼠标拖拽后的 click 抑制不泄漏到下一次真实点击', async ({ page }) => {
  await page.goto('/components/drag.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#dg-button')
  await page.evaluate(() => {
    const w = window as unknown as { __clicks: number }
    w.__clicks = 0
    document.querySelector('#dg-button oas-button')!.addEventListener('click', () => {
      w.__clicks += 1
    })
  })
  const box = await page.locator('#dg-button').boundingBox()
  const startX = box!.x + box!.width / 2
  const startY = box!.y + box!.height / 2
  await page.mouse.move(startX, startY)
  await page.mouse.down()
  await page.mouse.move(startX - 30, startY - 20, { steps: 4 })
  await page.mouse.move(startX - 50, startY - 30, { steps: 4 })
  await page.mouse.up()
  const movedX = await page.evaluate(
    () => (document.querySelector('#dg-button') as HTMLElement & { position: { x: number } }).position.x,
  )
  expect(movedX, '真实拖拽要生效').toBeLessThan(-20)
  // 真实拖拽后的下一次真实点击（不移动）必须照常到达子元素
  await page.mouse.click(startX - 50, startY - 30)
  const clicks = await page.evaluate(() => (window as unknown as { __clicks: number }).__clicks)
  expect(clicks, '拖拽后的正常点击不得被吞掉').toBe(1)
})

// ---------------------------------------------------------------------------
// 惯性（inertia）：真实浏览器里松手续行 / axis 约束 / 边界钳停 / reduced-motion 瞬停
// ---------------------------------------------------------------------------

/**
 * 确定性惯性输入：页面内合成 pointer 序列 + 显式 timeStamp（t=0/16/32ms，松手速度 = dx/32 px/ms）。
 *
 * 为什么不用真实鼠标快甩：引擎对 mouse.move 少步数子移动的派发时序不可复现——WebKit 常把
 * 整个手势（含 down 与 up）同帧连发，速度采样在「单点差分尖峰（瞬移撞边）」与「窗口 dt 不足
 * 回退 0（不滑行）」之间随机抖动（两种形态都已在 CI 实测假红）。惯性物理契约（滑行 → 撞边 →
 * 钳停）需要确定性速度输入才能稳定断言；真实指针路径由本文件其余真实鼠标用例覆盖
 * （阈值 / 跟手 / click 抑制 / 位置记忆）。
 */
async function flickSynthetic(page: import('@playwright/test').Page, host: string, dx: number): Promise<void> {
  await page.evaluate(
    ({ sel, dx }: { sel: string; dx: number }) => {
      const el = document.querySelector(sel) as HTMLElement | null
      if (!el) throw new Error(`${sel} 未找到`)
      // chip 在页面下方第三个 demo 块：必须先滚进视口
      el.scrollIntoView({ block: 'center', behavior: 'instant' })
      const box = el.getBoundingClientRect()
      const x0 = box.left + box.width / 2
      const y0 = box.top + box.height / 2
      const send = (type: string, x: number, y: number, t: number): void => {
        const ev = new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          composed: true,
          pointerId: 7,
          button: 0,
          clientX: x,
          clientY: y,
          isPrimary: true,
        })
        // 实例属性遮蔽原型 timeStamp getter：速度采样的时间输入完全确定
        Object.defineProperty(ev, 'timeStamp', { value: t })
        el.dispatchEvent(ev)
      }
      send('pointerdown', x0, y0, 0)
      send('pointermove', x0 + dx / 2, y0, 16)
      send('pointermove', x0 + dx, y0, 32)
      send('pointerup', x0 + dx, y0, 32)
    },
    { sel: host, dx },
  )
}

/** 部署 data-coasting 生命周期观察：宿主该属性的出现/移除各记一条（ MutationObserver 异步记录不丢帧） */
async function watchCoasting(page: import('@playwright/test').Page, host: string): Promise<void> {
  await page.evaluate((sel) => {
    const el = document.querySelector(sel)
    if (!el) return
    const w = window as unknown as { __coastEvents: string[] }
    w.__coastEvents = []
    new MutationObserver((records) => {
      for (const r of records) w.__coastEvents.push(r.attributeName ?? '')
    }).observe(el, { attributes: true, attributeFilter: ['data-coasting'] })
  }, host)
}

test('drag：inertia 松手后惯性续行，axis="x" 全程 y=0，滑行撞右缘钳停并收尾', async ({ page }) => {
  await page.goto('/components/drag.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#dg-chip')
  // 舞台缩到 300px：无论甩动速度高低，滑行都在短距离内撞到右缘 → 几何终值确定（贴缘）
  await page.evaluate(() => {
    ;(document.querySelector('#dg-stage-axis') as HTMLElement).style.width = '300px'
  })
  await watchCoasting(page, '#dg-chip')
  await flickSynthetic(page, '#dg-chip', 120)

  // 等滑行收尾：data-coasting 移除且位置连续两轮轮询一致（不再有任何位移驱动）
  await page.waitForFunction(
    () => {
      const w = window as unknown as { __coastX?: number }
      const el = document.querySelector('#dg-chip') as (HTMLElement & { position: { x: number; y: number } }) | null
      if (!el || el.hasAttribute('data-coasting')) return false
      if (w.__coastX !== el.position.x) {
        w.__coastX = el.position.x
        return false
      }
      return true
    },
    undefined,
    { timeout: 5000, polling: 100 },
  )
  const settled = await page.evaluate(
    () => (document.querySelector('#dg-chip') as HTMLElement & { position: { x: number; y: number } }).position,
  )
  const final = await page.evaluate(() => {
    const el = document.querySelector('#dg-chip') as HTMLElement & { position: { x: number; y: number } }
    const chip = el.getBoundingClientRect()
    const stage = document.querySelector('#dg-stage-axis')!.getBoundingClientRect()
    return {
      position: { ...el.position },
      chipRight: chip.right,
      stageRight: stage.right,
      coastEvents: (window as unknown as { __coastEvents: string[] }).__coastEvents,
      feedback: document.querySelector('#dg-chip-out')!.textContent ?? '',
    }
  })
  expect(final.position, '收尾后位置稳定：不再有任何滑行').toEqual(settled)
  expect(final.position.y, 'axis="x" 惯性只沿横向，y 全程 0').toBe(0)
  expect(final.position.x, '惯性应松手续行（终值明显超过 120px 的跟手位移）').toBeGreaterThan(140)
  expect(final.chipRight, '滑行撞右缘钳停：宿主右缘贴合边界右缘（几何终值）').toBeCloseTo(final.stageRight, 1)
  expect(final.coastEvents, '滑行期间挂 data-coasting（样式据此禁用过渡）且收尾后恰好移除一次').toEqual([
    'data-coasting',
    'data-coasting',
  ])
  expect(final.feedback, '滑行收尾的 oas-drag-end 需要可见的 demo 反馈').toContain('结束')
})

test('drag：dt=1ms 同帧连发子移动不产生速度尖峰（滑行首帧不瞬移，自然衰减不撞右缘）', async ({ page }) => {
  await page.goto('/components/drag.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#dg-chip')
  // 宽舞台：旧单点差分下末两点 25px/1ms = 25 px/ms，首帧瞬移 ~450px、总滑行 >7000px 必撞右缘
  // （贴缘钳停）；窗口化后 v = 50/21 ≈ 2.38 px/ms，正常 16ms 帧滑行实测 ~686px、掉帧按 64ms
  // 单帧 dt 积分上界 ~820px，加跟手 70px + 初始偏移后 ~900px。
  // 取 1600px 且必须同时解除 demo 布局钳制：#dg-stage-axis 是 .demo-block__body（flex row）
  // 的 flex item（flex-shrink:1 + max-width:100%），只改 width 会被压回内容列宽（实测 574px，
  // 滑行终值距右缘仅 ~14px，掉帧即贴缘钳停——Firefox 曾 1/5 flaky 的真实根因）；1600px 留
  // >600px 余量杜绝贴边抖动，旧尖峰仍必撞右缘——两种终值几何可判，RED 区分度不变
  await page.evaluate(() => {
    const stage = document.querySelector('#dg-stage-axis') as HTMLElement
    stage.style.width = '1600px'
    stage.style.flex = 'none'
    stage.style.maxWidth = 'none'
  })
  // 护栏：钳制解除必须真实生效——若布局再次吃掉宽度，本用例会退化成贴缘 flaky 而非确定性红
  expect(
    await page.evaluate(() => (document.querySelector('#dg-stage-axis') as HTMLElement).getBoundingClientRect().width),
    '舞台 1600px 必须真实渲染（不被 flex 压回内容列宽）',
  ).toBeGreaterThanOrEqual(1590)
  // 松手位置 + 逐帧位置流（oas-drag 每次位移派发，页面内同步记录，无轮询竞态）
  await page.evaluate(() => {
    const w = window as unknown as { __dragRelease: { x: number; y: number } | null; __dragTrail: number[] }
    w.__dragRelease = null
    w.__dragTrail = []
    const chip = document.querySelector('#dg-chip')
    const releaseHandler = (event: Event): void => {
      const detail = (event as CustomEvent<{ phase: string; x: number; y: number }>).detail
      if (detail.phase !== 'release' || event.target !== chip) return
      ;(window as unknown as { __dragRelease: { x: number; y: number } | null }).__dragRelease = {
        x: detail.x,
        y: detail.y,
      }
      document.removeEventListener('oas-drag-end', releaseHandler)
    }
    document.addEventListener('oas-drag-end', releaseHandler)
    chip!.addEventListener('oas-drag', (event) => {
      ;(window as unknown as { __dragTrail: number[] }).__dragTrail.push((event as CustomEvent<{ x: number }>).detail.x)
    })
  })
  await page.evaluate(
    ({ sel }: { sel: string }) => {
      const el = document.querySelector(sel) as HTMLElement | null
      if (!el) throw new Error(`${sel} 未找到`)
      el.scrollIntoView({ block: 'center', behavior: 'instant' })
      const box = el.getBoundingClientRect()
      const x0 = box.left + box.width / 2
      const y0 = box.top + box.height / 2
      const send = (type: string, x: number, y: number, t: number): void => {
        const ev = new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          composed: true,
          pointerId: 7,
          button: 0,
          clientX: x,
          clientY: y,
          isPrimary: true,
        })
        Object.defineProperty(ev, 'timeStamp', { value: t })
        el.dispatchEvent(ev)
      }
      // 末两个子移动仅差 1ms：旧单点差分 = (70-45)/1 = 25 px/ms 虚假尖峰
      send('pointerdown', x0, y0, 0)
      send('pointermove', x0 + 20, y0, 0)
      send('pointermove', x0 + 45, y0, 20)
      send('pointermove', x0 + 70, y0, 21)
      send('pointerup', x0 + 70, y0, 21)
    },
    { sel: '#dg-chip' },
  )
  const release = await page.evaluate(() => {
    const captured = (window as unknown as { __dragRelease: { x: number; y: number } | null }).__dragRelease
    if (!captured) throw new Error('未捕获 oas-drag-end（phase=release）：松手事件未按契约同步派发')
    return captured
  })
  expect(release.x, '跟手位移 70px 生效').toBe(70)
  await page.waitForFunction(
    () => !(document.querySelector('#dg-chip') as HTMLElement).hasAttribute('data-coasting'),
    undefined,
    { timeout: 5000 },
  )
  const final = await page.evaluate(() => {
    const el = document.querySelector('#dg-chip') as HTMLElement & { position: { x: number; y: number } }
    return {
      position: { ...el.position },
      chipRight: el.getBoundingClientRect().right,
      stageRight: (document.querySelector('#dg-stage-axis') as HTMLElement).getBoundingClientRect().right,
      trail: (window as unknown as { __dragTrail: number[] }).__dragTrail,
    }
  })
  // 滑行首帧（位置流中第一个离开松手位置的采样）：窗口速度 50/21 ≈ 2.38 px/ms → 首帧 ≈ +36px；
  // 旧单点差分尖峰 25 px/ms → 首帧 ≈ +380px（本断言旧实现必红）
  const firstGlided = final.trail.find((x) => x > release.x + 0.5)
  expect(firstGlided, '滑行首帧位置有限（不瞬移）').toBeLessThan(200)
  expect(final.position.x, '松手后继续前进（惯性生效）').toBeGreaterThan(release.x + 15)
  expect(final.position.y, 'axis="x" 纵向不漂移').toBe(0)
  expect(final.chipRight, '滑行自然衰减停驻（未瞬移撞右缘钳停）').toBeLessThan(final.stageRight - 1)
})

test('drag：prefers-reduced-motion 下 inertia 瞬停（松手跟手位置即终值，不滑行）', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/components/drag.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#dg-chip')
  await watchCoasting(page, '#dg-chip')
  await flickSynthetic(page, '#dg-chip', 80)
  // 瞬停同步收尾：直接等 demo 反馈出现（不固定等待）
  await page.waitForFunction(
    () => (document.querySelector('#dg-chip-out')?.textContent ?? '').includes('结束'),
    undefined,
    { timeout: 5000 },
  )
  const final = await page.evaluate(() => {
    const el = document.querySelector('#dg-chip') as HTMLElement & { position: { x: number; y: number } }
    return {
      position: { ...el.position },
      coastEvents: (window as unknown as { __coastEvents: string[] }).__coastEvents,
      feedback: document.querySelector('#dg-chip-out')!.textContent ?? '',
    }
  })
  expect(final.position, '瞬停：松手跟手位置即终值，不得续行').toEqual({ x: 80, y: 0 })
  expect(final.coastEvents, '瞬停不出现滑行标记').toEqual([])
  expect(final.feedback, '结束事件仍要派发（demo 反馈可见）').toContain('结束')
})

// ---------------------------------------------------------------------------
// 吸附（snap / snap-targets）：真实拖拽后的落点必须落在网格 / 吸附点上，且提示环可见
// ---------------------------------------------------------------------------

test('drag：snap 网格吸附真实落点对齐（拖拽松手后位移是网格倍数）+ demo 反馈可见', async ({ page }) => {
  await page.goto('/components/drag.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#dg-snap-grid')
  await page.evaluate(() => {
    ;(document.querySelector('#dg-stage-snap') as HTMLElement).scrollIntoView({ block: 'center', behavior: 'instant' })
  })
  const box = await page.locator('#dg-snap-grid').boundingBox()
  if (!box) throw new Error('#dg-snap-grid 无可见矩形')
  const startX = box.x + box.width / 2
  const startY = box.y + box.height / 2
  await page.mouse.move(startX, startY)
  await page.mouse.down()
  await page.mouse.move(startX + 34, startY + 26, { steps: 4 })
  await page.mouse.move(startX + 47, startY + 33, { steps: 4 })
  await page.mouse.up()

  const position = await page.evaluate(
    () => (document.querySelector('#dg-snap-grid') as HTMLElement & { position: { x: number; y: number } }).position,
  )
  expect(position.x % 20, '松手落点必须对齐 20px 网格（x）').toBe(0)
  expect(position.y % 20, '松手落点必须对齐 20px 网格（y）').toBe(0)
  await expect(page.locator('#dg-snap-out')).toContainText('网格吸附落点')
})

test('drag：snap-targets 阈值内精确吸附 + 拖拽中提示环可见（视觉提示）', async ({ page }) => {
  await page.goto('/components/drag.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#dg-snap-target')
  await page.evaluate(() => {
    ;(document.querySelector('#dg-stage-snap') as HTMLElement).scrollIntoView({ block: 'center', behavior: 'instant' })
  })
  const box = await page.locator('#dg-snap-target').boundingBox()
  if (!box) throw new Error('#dg-snap-target 无可见矩形')
  const startX = box.x + box.width / 2
  const startY = box.y + box.height / 2
  await page.mouse.move(startX, startY)
  await page.mouse.down()
  // 拖到吸附点 (200,30) 附近（相对宿主原点的位移）：提示环应出现
  await page.mouse.move(startX + 196, startY + 26, { steps: 6 })
  const hintVisible = await page.evaluate(() => {
    const el = document.querySelector('#dg-snap-target') as HTMLElement
    const hint = el.shadowRoot!.querySelector('[part="snap-hint"]') as HTMLElement
    return !hint.hidden
  })
  expect(hintVisible, '接近吸附点时提示环可见').toBe(true)
  await page.mouse.move(startX + 198, startY + 28, { steps: 2 })
  await page.mouse.up()

  const position = await page.evaluate(
    () => (document.querySelector('#dg-snap-target') as HTMLElement & { position: { x: number; y: number } }).position,
  )
  expect(position, '阈值内必须精确吸附到吸附点').toEqual({ x: 200, y: 30 })
  await expect(page.locator('#dg-snap-out')).toContainText('吸附点落点')
  const hintHidden = await page.evaluate(() => {
    const el = document.querySelector('#dg-snap-target') as HTMLElement
    return (el.shadowRoot!.querySelector('[part="snap-hint"]') as HTMLElement).hidden
  })
  expect(hintHidden, '松手后提示环隐藏').toBe(true)
})
