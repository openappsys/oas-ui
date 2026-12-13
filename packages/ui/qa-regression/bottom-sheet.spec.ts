// 复核回归：bottom-sheet——打开贴底、遮罩/Esc 关闭手势（oas-close reason 区分 + 宿主移除 open）、max-height 限高。
// 注意：demo 的抽屉由按钮动态创建（openBs 每次先移除同 id 旧实例再新建），断言前须等动态实例挂载。

import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { up } from './helpers'

// 点 demo 按钮动态创建抽屉，等实例挂载 + shadow 就绪 + open 在场
async function openByButton(page: Page, buttonId: string, sheetId: string) {
  await page.evaluate((id) => {
    ;(document.getElementById(id) as HTMLElement | null)?.click()
  }, buttonId)
  await page.waitForFunction(
    (sid) => {
      const el = document.getElementById(sid)
      return el != null && el.shadowRoot != null && el.hasAttribute('open')
    },
    sheetId,
    { timeout: 5000 },
  )
}

test('bottom-sheet 打开：面板可见且贴视口底边、全宽', async ({ page }) => {
  await page.goto('/components/bottom-sheet.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-bottom-sheet')
  await openByButton(page, 'bs-open', 'bs-basic')
  // 打开动画（translateY 100% → 0）结束后量几何：面板贴底、在视口内可见
  await page.waitForFunction(
    () => {
      const sheet = document.getElementById('bs-basic')?.shadowRoot?.querySelector('[part="sheet"]')
      return sheet != null && sheet.getBoundingClientRect().bottom >= window.innerHeight - 1
    },
    null,
    { timeout: 5000 },
  )
  const r = await page.evaluate(() => {
    const sheet = document.getElementById('bs-basic')!.shadowRoot!.querySelector<HTMLElement>('[part="sheet"]')!
    const b = sheet.getBoundingClientRect()
    return {
      top: b.top,
      bottom: b.bottom,
      height: b.height,
      left: b.left,
      right: b.right,
      vw: window.innerWidth,
      vh: window.innerHeight,
    }
  })
  expect(r.height).toBe(192)
  expect(r.top, '面板应可见（不整块停在屏幕外）').toBeLessThan(r.vh)
  expect(r.bottom, '面板应贴视口底边').toBeGreaterThanOrEqual(r.vh - 1)
  expect(r.left, '面板应贴左缘（全宽）').toBeLessThanOrEqual(1)
  expect(r.right, '面板应贴右缘（全宽）').toBeGreaterThanOrEqual(r.vw - 1)
})

test('bottom-sheet 点遮罩请求关闭：oas-close reason=backdrop、宿主移除 open、toast 反馈', async ({ page }) => {
  await page.goto('/components/bottom-sheet.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-bottom-sheet')
  await openByButton(page, 'bs-open', 'bs-basic')
  await page.evaluate(() => {
    ;(window as any).__closeDetail = null
    const el = document.getElementById('bs-basic')!
    el.addEventListener('oas-close', (e: Event) => {
      ;(window as any).__closeDetail = (e as CustomEvent).detail
    })
    ;(el.shadowRoot!.querySelector('[part="backdrop"]') as HTMLElement).click()
  })
  await page.waitForFunction(() => (window as any).__closeDetail != null, null, { timeout: 5000 })
  expect(await page.evaluate(() => (window as any).__closeDetail)).toEqual({ reason: 'backdrop' })
  // 受控契约：组件只派发请求，收起由宿主（demo 监听器）移除 open 完成
  await page.waitForFunction(() => !document.getElementById('bs-basic')?.hasAttribute('open'), null, {
    timeout: 5000,
  })
  // demo 用户可见反馈：toast 提示关闭来源（oas-toast 为 shadow 组件，title 在 shadow 内 [part="title"]）
  await page.waitForFunction(
    () => {
      const t = document.querySelector('oas-toast')
      const title = t?.shadowRoot?.querySelector('[part="title"]')?.textContent ?? ''
      return title.includes('点击遮罩')
    },
    null,
    { timeout: 5000 },
  )
})

test('bottom-sheet Esc 关闭：oas-close reason=esc、宿主移除 open', async ({ page }) => {
  await page.goto('/components/bottom-sheet.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-bottom-sheet')
  await openByButton(page, 'bs-open', 'bs-basic')
  // 把焦点放进面板内首个 oas-button 的原生 button（真实焦点位置），Esc 走真实键盘
  await page.evaluate(() => {
    const first = document.getElementById('bs-basic')!.querySelector('oas-button')!
    const native = first.shadowRoot!.querySelector('button')
    ;(native as HTMLElement).focus()
  })
  await page.evaluate(() => {
    ;(window as any).__closeDetail = null
    const el = document.getElementById('bs-basic')!
    el.addEventListener('oas-close', (e: Event) => {
      ;(window as any).__closeDetail = (e as CustomEvent).detail
    })
  })
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => (window as any).__closeDetail != null, null, { timeout: 5000 })
  expect(await page.evaluate(() => (window as any).__closeDetail)).toEqual({ reason: 'esc' })
  await page.waitForFunction(() => !document.getElementById('bs-basic')?.hasAttribute('open'), null, {
    timeout: 5000,
  })
})

// WebKit 焦点路由缺陷回归：Esc 由 overlay-stack 文档级层栈承接，不依赖焦点路由——
// 点击面板空白（真实鼠标，焦点按浏览器实现落 body 或面板容器）后按 Esc 必须仍能关闭。
// 修复前：Esc 监听挂 shadowRoot，焦点掉 body 时 shadow 收不到 keydown，Esc 关不掉弹层。
test('bottom-sheet 点击面板空白（焦点出控件）后 Esc 仍关闭：文档级层栈，不依赖焦点路由', async ({ page }) => {
  await page.goto('/components/bottom-sheet.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-bottom-sheet')
  await openByButton(page, 'bs-open', 'bs-basic')
  // 真实鼠标点击面板空白区（标题文案处，非控件），焦点离开按钮控件
  await page.evaluate(() => {
    const p = document.getElementById('bs-basic')!.querySelector('p') as HTMLElement
    const r = p.getBoundingClientRect()
    ;(window as any).__blankPoint = { x: r.left + r.width / 2, y: r.top + Math.min(r.height / 2, 12) }
  })
  const pt = await page.evaluate(() => (window as any).__blankPoint)
  await page.mouse.click(pt.x, pt.y)
  await page.evaluate(() => {
    ;(window as any).__closeDetail = null
    const el = document.getElementById('bs-basic')!
    el.addEventListener('oas-close', (e: Event) => {
      ;(window as any).__closeDetail = (e as CustomEvent).detail
    })
  })
  // 不断言焦点具体落点（浏览器差异），只要求 Esc 在任意焦点位置都生效
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => (window as any).__closeDetail != null, null, { timeout: 5000 })
  expect(await page.evaluate(() => (window as any).__closeDetail)).toEqual({ reason: 'esc' })
  await page.waitForFunction(() => !document.getElementById('bs-basic')?.hasAttribute('open'), null, {
    timeout: 5000,
  })
})

// 打开态聚焦兜底：首控件 focus（Chromium 首帧即成功）或 WebKit 焦点时序异常时
// rAF 重试 → 仍失败聚焦面板容器（tabindex=-1）。断言「焦点在面板内」这一不变量。
test('bottom-sheet 打开后 activeElement 落在面板内（首控件或面板容器兜底）', async ({ page }) => {
  await page.goto('/components/bottom-sheet.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-bottom-sheet')
  await openByButton(page, 'bs-open', 'bs-basic')
  await page.waitForFunction(
    () => {
      const el = document.getElementById('bs-basic') as HTMLElement
      if (!el?.shadowRoot) return false
      const ae = document.activeElement as Element | null
      if (!ae) return false
      // 轻 DOM 控件直接落在面板内；面板容器（shadow 内 .sheet）聚焦时 retarget 到 host
      return el.contains(ae) || ae === el
    },
    null,
    { timeout: 5000 },
  )
})

// Esc 层栈协议：多层同开后开者先关（LIFO），一次 Esc 只关一层；
// 关闭即退栈——全关后 Esc 不再被消费（不阻断文档其他监听）。
test('bottom-sheet Esc 层栈：两层同开后开者先关；全关后无幽灵层', async ({ page }) => {
  await page.goto('/components/bottom-sheet.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-bottom-sheet')
  await page.evaluate(() => {
    const make = (id: string): HTMLElement => {
      document.getElementById(id)?.remove()
      const el = document.createElement('oas-bottom-sheet')
      el.id = id
      el.innerHTML = `<p style="margin:0">${id}</p><button>act</button>`
      el.addEventListener('oas-close', () => el.removeAttribute('open'))
      el.setAttribute('open', '')
      document.body.appendChild(el)
      return el
    }
    make('bs-stack-first')
    make('bs-stack-second')
  })
  await page.waitForFunction(
    () =>
      document.getElementById('bs-stack-first')?.hasAttribute('open') &&
      document.getElementById('bs-stack-second')?.hasAttribute('open'),
    null,
    { timeout: 5000 },
  )
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.getElementById('bs-stack-second')?.hasAttribute('open'), null, {
    timeout: 5000,
  })
  expect(
    await page.evaluate(() => document.getElementById('bs-stack-first')?.hasAttribute('open')),
    '一次 Esc 只关后开者（栈顶）',
  ).toBe(true)
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.getElementById('bs-stack-first')?.hasAttribute('open'), null, {
    timeout: 5000,
  })
  // 幽灵层守卫：全关后再按 Esc，事件不被消费（哨兵监听照常收到且不被 preventDefault）
  const ghost = await page.evaluate(() => {
    let sentinel = 0
    const listener = (): void => {
      sentinel++
    }
    document.addEventListener('keydown', listener)
    const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    document.body.dispatchEvent(e)
    document.removeEventListener('keydown', listener)
    return {
      sentinel,
      prevented: e.defaultPrevented,
      firstOpen: document.getElementById('bs-stack-first')?.hasAttribute('open'),
    }
  })
  expect(ghost.sentinel, '无层消费，哨兵照常收到 Esc').toBe(1)
  expect(ghost.prevented, 'Esc 未被 preventDefault 吞掉').toBe(false)
  expect(ghost.firstOpen, '全关后 Esc 不得再触发关闭').toBe(false)
})

test('bottom-sheet max-height 限高：50vh 封顶写入手柄且面板不超限', async ({ page }) => {
  await page.goto('/components/bottom-sheet.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-bottom-sheet')
  await openByButton(page, 'bs-open-capped', 'bs-capped')
  const r = await page.evaluate(() => {
    const sheet = document.getElementById('bs-capped')!.shadowRoot!.querySelector<HTMLElement>('[part="sheet"]')!
    return { maxHeight: sheet.style.maxHeight, height: sheet.getBoundingClientRect().height, vh: window.innerHeight }
  })
  expect(r.maxHeight, 'max-height 值应原样写入面板内联样式').toBe('50vh')
  expect(r.height).toBe(192)
  expect(r.height, '面板实际高度不得超过 50vh').toBeLessThanOrEqual(r.vh * 0.5 + 1)
})

// ---------------------------------------------------------------------------
// 下滑判定升级（速度关断 + 多段档位）——移动仿真（isMobile 仅 Chromium 支持）
// ---------------------------------------------------------------------------

/** 在页面内创建指定档位配置的抽屉（固定内容高度，几何可预测） */
async function mountSheet(page: Page, id: string, detents?: string): Promise<void> {
  await page.evaluate(
    ({ id, detents }) => {
      document.getElementById(id)?.remove()
      const el = document.createElement('oas-bottom-sheet')
      el.id = id
      if (detents) el.setAttribute('detents', detents)
      el.innerHTML = '<div style="height:240px;margin:0">内容</div>'
      el.addEventListener('oas-close', (e: Event) => {
        ;(window as any).__bsCloseDetail = (e as CustomEvent).detail
        el.removeAttribute('open')
      })
      el.setAttribute('open', '')
      document.body.appendChild(el)
    },
    { id, detents },
  )
  await page.waitForFunction(
    (sid) => {
      const el = document.getElementById(sid) as HTMLElement | null
      return el?.shadowRoot != null && el.hasAttribute('open')
    },
    id,
    { timeout: 5000 },
  )
}

/** 读面板几何 / 档位状态 / aria 快照 */
async function sheetSnapshot(page: Page, id: string) {
  return page.evaluate((sid) => {
    const el = document.getElementById(sid) as HTMLElement
    const root = el.shadowRoot!
    const sheet = root.querySelector('[part="sheet"]') as HTMLElement
    const handle = root.querySelector('[part="handle"]') as HTMLElement
    const status = root.querySelector('[part="status"]') as HTMLElement
    return {
      height: sheet.getBoundingClientRect().height,
      transform: sheet.style.transform,
      detent: el.getAttribute('data-detent'),
      open: el.hasAttribute('open'),
      role: handle.getAttribute('role'),
      expanded: handle.getAttribute('aria-expanded'),
      label: handle.getAttribute('aria-label'),
      status: status.textContent,
    }
  }, id)
}

/**
 * 受控时间戳下发一次下滑手势（同单测手法：合成事件同刻构造时 timeStamp 不可控，
 * 显式覆盖实例属性驱动速度窗口）。points = [[clientY, timeStamp], ...]：首点为 down，
 * 其余点均为 move（末点位置即落定位置），组件在末点位置派发 up。
 */
async function dragSheet(page: Page, id: string, points: Array<[number, number]>): Promise<void> {
  await page.evaluate(
    ({ id, points }) => {
      const el = document.getElementById(id)!
      const handle = el.shadowRoot!.querySelector('[part="handle"]') as HTMLElement
      const pe = (type: string, y: number, timeStamp: number): PointerEvent => {
        const ev = new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          composed: true,
          button: 0,
          pointerId: 9,
          clientX: 100,
          clientY: y,
        })
        Object.defineProperty(ev, 'timeStamp', { value: timeStamp })
        return ev
      }
      handle.dispatchEvent(pe('pointerdown', points[0]![0], points[0]![1]))
      for (let i = 1; i < points.length; i++) document.dispatchEvent(pe('pointermove', points[i]![0], points[i]![1]))
      const last = points[points.length - 1]!
      document.dispatchEvent(pe('pointerup', last[0], last[1]))
    },
    { id, points },
  )
}

test.describe('下滑判定升级（移动仿真）', () => {
  test.use({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true })
  test.skip(({ browserName }) => browserName !== 'chromium', '移动触屏仿真仅 chromium')

  test.beforeEach(async ({ page }) => {
    await page.goto('/components/bottom-sheet.html', { waitUntil: 'domcontentloaded' })
    await up(page, 'oas-bottom-sheet')
    await page.evaluate(() => {
      ;(window as any).__bsCloseDetail = null
    })
  })

  test('快速下滑（位移未过半）按速度请求关闭：oas-close reason=drag 且宿主收起', async ({ page }) => {
    await mountSheet(page, 'bs-fast')
    // 15px / 20ms = 0.75px/ms ≥ 0.5（末段 7px/10ms）：位移远不足半高也关
    await dragSheet(page, 'bs-fast', [
      [400, 0],
      [408, 10],
      [415, 20],
    ])
    await page.waitForFunction(() => (window as any).__bsCloseDetail != null, null, { timeout: 5000 })
    expect(await page.evaluate(() => (window as any).__bsCloseDetail)).toEqual({ reason: 'drag' })
    await page.waitForFunction(() => !document.getElementById('bs-fast')?.hasAttribute('open'))
  })

  test('慢速拖拽：不足面板一半回弹全开；过一半请求关闭', async ({ page }) => {
    await mountSheet(page, 'bs-slow')
    const h = (await sheetSnapshot(page, 'bs-slow')).height
    expect(h, '面板应有可测高度').toBeGreaterThan(200)
    // 0.4h / 1000ms ≈ 0.12px/ms：速度不达标，按位移判定 → 回弹
    await dragSheet(page, 'bs-slow', [
      [400, 0],
      [400 + h * 0.2, 500],
      [400 + h * 0.4, 1000],
    ])
    let snap = await sheetSnapshot(page, 'bs-slow')
    expect(snap.open).toBe(true)
    expect(snap.transform, '回弹归位').toBe('')
    expect(await page.evaluate(() => (window as any).__bsCloseDetail)).toBeNull()
    // 0.6h → 过一半 → 请求关闭
    await dragSheet(page, 'bs-slow', [
      [400, 0],
      [400 + h * 0.3, 1500],
      [400 + h * 0.6, 2000],
    ])
    await page.waitForFunction(() => (window as any).__bsCloseDetail != null, null, { timeout: 5000 })
    expect(await page.evaluate(() => (window as any).__bsCloseDetail)).toEqual({ reason: 'drag' })
  })

  test('detents 三态：全开 → 半开（吸附停驻）→ 关闭；向上拖回全开', async ({ page }) => {
    await mountSheet(page, 'bs-detents', 'half')
    const h = (await sheetSnapshot(page, 'bs-detents')).height
    // 全开 → 半开（慢速下拉 0.3h）
    await dragSheet(page, 'bs-detents', [
      [400, 0],
      [400 + h * 0.15, 500],
      [400 + h * 0.3, 1000],
    ])
    let snap = await sheetSnapshot(page, 'bs-detents')
    expect(snap.open).toBe(true)
    expect(snap.detent).toBe('half')
    expect(parseFloat(/translateY\(([-\d.]+)px\)/.exec(snap.transform)?.[1] ?? '0')).toBeCloseTo(h / 2, 0)
    // 半开 → 关闭（再慢速下拉 0.4h → 0.9h，越过判定）
    await dragSheet(page, 'bs-detents', [
      [400, 0],
      [400 + h * 0.2, 1500],
      [400 + h * 0.4, 2000],
    ])
    await page.waitForFunction(() => (window as any).__bsCloseDetail != null, null, { timeout: 5000 })
    expect(await page.evaluate(() => (window as any).__bsCloseDetail)).toEqual({ reason: 'drag' })
    await page.waitForFunction(() => !document.getElementById('bs-detents')?.hasAttribute('open'))

    // 重新打开：半开 → 向上拖回全开
    await mountSheet(page, 'bs-detents', 'half')
    await dragSheet(page, 'bs-detents', [
      [400, 0],
      [400 + h * 0.15, 2500],
      [400 + h * 0.3, 3000],
    ])
    expect((await sheetSnapshot(page, 'bs-detents')).detent).toBe('half')
    await dragSheet(page, 'bs-detents', [
      [400, 0],
      [400 - h * 0.15, 3500],
      [400 - h * 0.3, 4000],
    ])
    snap = await sheetSnapshot(page, 'bs-detents')
    expect(snap.open).toBe(true)
    expect(snap.detent).toBe('full')
    expect(snap.transform, '全开无内联位移').toBe('')
  })

  test('detents 档位 aria：把手 role=button + aria-expanded，档位变化读屏文案同步', async ({ page }) => {
    await mountSheet(page, 'bs-aria', 'half')
    const h = (await sheetSnapshot(page, 'bs-aria')).height
    let snap = await sheetSnapshot(page, 'bs-aria')
    expect(snap.role).toBe('button')
    expect(snap.expanded, '全开 aria-expanded=true').toBe('true')
    expect(snap.label).toBe('面板档位')
    await dragSheet(page, 'bs-aria', [
      [400, 0],
      [400 + h * 0.15, 500],
      [400 + h * 0.3, 1000],
    ])
    snap = await sheetSnapshot(page, 'bs-aria')
    expect(snap.expanded, '半开 aria-expanded=false').toBe('false')
    expect(snap.status).toBe('面板已半展开')
  })
})
