// 复核回归：bottom-sheet——打开贴底、遮罩/Esc 关闭手势（oas-close reason 区分 + 宿主移除 open）、max-height 限高。
// 注意：demo 的抽屉由按钮动态创建（openBs 每次先移除同 id 旧实例再新建），断言前须等动态实例挂载。

import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { DIST_IMPORTMAP, fixtureThemeCss, routeDistModules, up, isSpecConsoleNoise } from './helpers'

// 遗留流程套件：portal 属性缺省开启后，本套件维持原位路径覆盖（面板驻留组件 shadow）。
// 默认 portal 路径由 bottom-sheet-portal.spec.ts 在真实浏览器覆盖（对齐 select / select-portal 先例）。
// 动态创建的实例也纳入：document 级 MutationObserver 在节点插入瞬间打上 portal="off"。
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const patch = (root: ParentNode) => {
      root.querySelectorAll?.('oas-bottom-sheet').forEach((el) => el.setAttribute('portal', 'off'))
    }
    const obs = new MutationObserver((muts) => {
      for (const m of muts) {
        for (const n of m.addedNodes) {
          if (n instanceof Element && n.localName === 'oas-bottom-sheet') n.setAttribute('portal', 'off')
          if (n instanceof Element) patch(n)
        }
      }
    })
    obs.observe(document, { childList: true, subtree: true })
    patch(document)
  })
})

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
  // 内容高 192px + 1px 顶缘描边（border-box 外高 193px）
  expect(r.height).toBe(193)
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
  // 内容高 192px + 1px 顶缘描边（border-box 外高 193px）
  expect(r.height).toBe(193)
  expect(r.height, '面板实际高度不得超过 50vh').toBeLessThanOrEqual(r.vh * 0.5 + 1)
})

// ---------------------------------------------------------------------------
// 下滑判定升级（速度关断 + 多段档位）——移动仿真（isMobile 仅 Chromium 支持）
// ---------------------------------------------------------------------------

/** 在页面内创建指定档位配置的抽屉（固定内容高度，几何可预测；content 可覆盖默认内容） */
async function mountSheet(page: Page, id: string, detents?: string, content?: string): Promise<void> {
  await page.evaluate(
    ({ id, detents, content }) => {
      document.getElementById(id)?.remove()
      const el = document.createElement('oas-bottom-sheet')
      el.id = id
      if (detents) el.setAttribute('detents', detents)
      el.innerHTML = content ?? '<div style="height:240px;margin:0">内容</div>'
      el.addEventListener('oas-close', (e: Event) => {
        ;(window as any).__bsCloseDetail = (e as CustomEvent).detail
        el.removeAttribute('open')
      })
      el.setAttribute('open', '')
      document.body.appendChild(el)
    },
    { id, detents, content },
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
      ariaHidden: handle.getAttribute('aria-hidden'),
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
      // 双路径解析把手：portal 路径面板驻留 portal 宿主 shadow（__overlayPortalOwner 回链
      // 宿主元素）；原位路径（beforeEach portal=off 补丁）面板在组件自身 shadowRoot
      const portalHost = [...document.querySelectorAll<HTMLElement>('.oas-portal-bottom-sheet')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
      )
      const handle = (portalHost?.shadowRoot ?? el.shadowRoot)!.querySelector('[part="handle"]') as HTMLElement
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

// 修复回归：半开档位停驻 px 按实测面板高度计算，视口 resize（横竖屏切换）后必须重算，
// 否则旧偏移会把面板推出可见区/错位。内容高于 85vh，面板高度随视口高度变化。
test('bottom-sheet detents=half：视口 resize 后停驻位移按新面板高度重算', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/components/bottom-sheet.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-bottom-sheet')
  await mountSheet(page, 'bs-resize-half', 'half', '<div style="height:900px">内容</div>')
  // 档位切换走真实按键：聚焦把手 → Enter → 半开
  await page.evaluate(() => {
    const handle = document.getElementById('bs-resize-half')!.shadowRoot!.querySelector<HTMLElement>('[part="handle"]')!
    handle.focus()
  })
  await page.keyboard.press('Enter')
  const before = await sheetSnapshot(page, 'bs-resize-half')
  expect(before.detent).toBe('half')
  expect(parseFloat(/translateY\(([-\d.]+)px\)/.exec(before.transform)?.[1] ?? 'NaN')).toBeCloseTo(before.height / 2, 0)

  // 旋转到较矮视口：面板（85vh 上限）变矮，半开停驻位移须按新面板高重算
  await page.setViewportSize({ width: 390, height: 500 })
  await page.waitForFunction(
    () => {
      const el = document.getElementById('bs-resize-half')!
      const sheet = el.shadowRoot!.querySelector<HTMLElement>('[part="sheet"]')!
      const r = sheet.getBoundingClientRect()
      const offset = parseFloat(/translateY\(([-\d.]+)px\)/.exec(sheet.style.transform)?.[1] ?? 'NaN')
      return r.height < 500 && Math.abs(offset - r.height / 2) <= 1
    },
    null,
    { timeout: 5000 },
  )
  const after = await sheetSnapshot(page, 'bs-resize-half')
  expect(after.height, '视口变矮后面板高度随 85vh 上限缩小').toBeLessThan(before.height)
  expect(parseFloat(/translateY\(([-\d.]+)px\)/.exec(after.transform)?.[1] ?? 'NaN')).toBeCloseTo(after.height / 2, 0)
  expect(after.detent, 'resize 不改变档位').toBe('half')
})

// 修复回归：进入 passive 时清掉此前非 passive/半开写入的内联 transform，避免残留外泄污染宿主布局。
test('bottom-sheet 切换 passive：清掉内联 transform（无容器残留）', async ({ page }) => {
  await page.goto('/components/bottom-sheet.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-bottom-sheet')
  await mountSheet(page, 'bs-passive-clean', 'half')
  await page.evaluate(() => {
    const handle = document
      .getElementById('bs-passive-clean')!
      .shadowRoot!.querySelector<HTMLElement>('[part="handle"]')!
    handle.focus()
  })
  await page.keyboard.press('Enter')
  const half = await sheetSnapshot(page, 'bs-passive-clean')
  expect(half.detent).toBe('half')
  expect(half.transform).not.toBe('')
  await page.evaluate(() => document.getElementById('bs-passive-clean')!.setAttribute('passive', ''))
  const passive = await page.evaluate(() => {
    const el = document.getElementById('bs-passive-clean')!
    const sheet = el.shadowRoot!.querySelector<HTMLElement>('[part="sheet"]')!
    return { transform: sheet.style.transform, detent: el.getAttribute('data-detent') }
  })
  expect(passive.transform, 'passive 不残留内联位移').toBe('')
  expect(passive.detent, 'passive 不保留档位镜像').toBeNull()
})

// detents 启用但面板关闭：把手回落装饰语义（关闭态不进 Tab 序列、读屏不报可聚焦按钮）。
// 修复前 syncDetentUi 只看 detents 启用，关闭态仍留 role/tabindex/aria-expanded。
test('bottom-sheet detents 关闭态：把手无 role/tabindex、aria-hidden 恢复', async ({ page }) => {
  await page.goto('/components/bottom-sheet.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-bottom-sheet')
  await mountSheet(page, 'bs-closed-handle', 'half')
  const open = await sheetSnapshot(page, 'bs-closed-handle')
  expect(open.role, '展开态是档位控件').toBe('button')
  expect(open.ariaHidden).toBeNull()
  await page.evaluate(() => document.getElementById('bs-closed-handle')!.removeAttribute('open'))
  await page.waitForFunction(() => !document.getElementById('bs-closed-handle')?.hasAttribute('open'))
  const closed = await sheetSnapshot(page, 'bs-closed-handle')
  expect(closed.ariaHidden, '关闭态恢复装饰语义').toBe('true')
  expect(closed.role).toBeNull()
  expect(closed.expanded).toBeNull()
  expect(closed.label).toBeNull()
})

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

  // 多指干扰修复回归：第二指落下不得重入、move 不得驱动面板、up 不得终结拖拽；
  // 监听是持久注册 + 会话守卫（once 会被第二指 up 提前摘除，第一指卡死）。
  test('多指：第二指 down/move/up 不干扰进行中的拖拽（第一指落定）', async ({ page }) => {
    await mountSheet(page, 'bs-multi')
    const h = (await sheetSnapshot(page, 'bs-multi')).height
    const mid = await page.evaluate((height) => {
      const el = document.getElementById('bs-multi')!
      const root = el.shadowRoot!
      const sheetEl = root.querySelector('[part="sheet"]') as HTMLElement
      const handle = root.querySelector('[part="handle"]') as HTMLElement
      const pe = (type: string, y: number, pointerId: number, ts: number): PointerEvent => {
        const ev = new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          composed: true,
          button: 0,
          pointerId,
          clientX: 100,
          clientY: y,
        })
        Object.defineProperty(ev, 'timeStamp', { value: ts })
        return ev
      }
      const top = 400
      handle.dispatchEvent(pe('pointerdown', top, 1, 0))
      // 第二指落下：重入守卫忽略（不得重置起点）
      handle.dispatchEvent(pe('pointerdown', top - 200, 2, 0))
      document.dispatchEvent(pe('pointermove', top + height * 0.1, 1, 500))
      const afterFirst = sheetEl.style.transform
      document.dispatchEvent(pe('pointermove', top + height * 0.6, 2, 500))
      const afterSecondMove = sheetEl.style.transform
      document.dispatchEvent(pe('pointerup', top + height * 0.6, 2, 500))
      const draggingAfterSecondUp = sheetEl.classList.contains('dragging')
      document.dispatchEvent(pe('pointermove', top + height * 0.12, 1, 1000))
      const afterSecondUpMove = sheetEl.style.transform
      return { afterFirst, afterSecondMove, draggingAfterSecondUp, afterSecondUpMove }
    }, h)
    const px = (transform: string): number => parseFloat(/translateY\(([-\d.]+)px\)/.exec(transform)?.[1] ?? 'NaN')
    expect(px(mid.afterFirst), '第一指 move 按第一指起点跟手').toBeCloseTo(h * 0.1, 0)
    expect(mid.afterSecondMove, '第二指 move 不得驱动面板').toBe(mid.afterFirst)
    expect(mid.draggingAfterSecondUp, '第二指松手不得终结拖拽').toBe(true)
    expect(px(mid.afterSecondUpMove), '第一指可继续拖动').toBeCloseTo(h * 0.12, 0)
    // 第一指松手：慢速且不足半高 → 回弹全开、零 oas-close
    await page.evaluate(() => {
      const ev = new PointerEvent('pointerup', {
        bubbles: true,
        cancelable: true,
        composed: true,
        button: 0,
        pointerId: 1,
        clientX: 100,
        clientY: 400,
      })
      Object.defineProperty(ev, 'timeStamp', { value: 1000 })
      document.dispatchEvent(ev)
    })
    const settled = await sheetSnapshot(page, 'bs-multi')
    expect(settled.open).toBe(true)
    expect(settled.transform, '回弹归位').toBe('')
    expect(await page.evaluate(() => (window as any).__bsCloseDetail)).toBeNull()
  })

  // 焦点陷阱修复回归：detents 启用时 shadow 把手进陷阱序列首位（末元素 Tab 回把手、
  // 把手 Shift+Tab 回末元素），不逃出面板；打开态初始聚焦仍落面板内容。
  test('detents 启用：Tab 陷阱含 shadow 把手（不逃出面板）', async ({ page }) => {
    await mountSheet(page, 'bs-trap', 'half', '<button id="trap-a">a</button><button id="trap-b">b</button>')
    const initial = await page.evaluate(() => {
      const el = document.getElementById('bs-trap') as HTMLElement
      return {
        doc: (document.activeElement as HTMLElement)?.id ?? null,
        handleFocused: el.shadowRoot!.activeElement === el.shadowRoot!.querySelector('[part="handle"]'),
      }
    })
    expect(initial.doc, '打开态初始聚焦落面板内容').toBe('trap-a')
    expect(initial.handleFocused, '初始聚焦不抢把手').toBe(false)
    await page.evaluate(() => (document.getElementById('trap-b') as HTMLElement).focus())
    await page.keyboard.press('Tab')
    const afterTab = await page.evaluate(() => {
      const el = document.getElementById('bs-trap') as HTMLElement
      return {
        handleFocused: el.shadowRoot!.activeElement === el.shadowRoot!.querySelector('[part="handle"]'),
        docId: (document.activeElement as HTMLElement)?.id ?? null,
      }
    })
    expect(afterTab.handleFocused, 'Tab 从末元素循环到把手（不逃出面板）').toBe(true)
    await page.keyboard.press('Shift+Tab')
    const afterShiftTab = await page.evaluate(() => (document.activeElement as HTMLElement)?.id ?? null)
    expect(afterShiftTab, 'Shift+Tab 从把手循环回末元素').toBe('trap-b')
  })
})

// ---------------------------------------------------------------------------
// 真鼠标慢速拖拽（补洞：dragSheet 合成通道之外的命中测试/原生指针事件序列路径，三引擎全跑）
// ---------------------------------------------------------------------------

test('bottom-sheet 真鼠标慢速拖拽：跟手递增、松手回弹全开、面板不关', async ({ page }) => {
  await page.goto('/components/bottom-sheet.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-bottom-sheet')
  await page.evaluate(() => {
    ;(window as any).__bsCloseDetail = null
  })
  await mountSheet(page, 'bs-real-drag')
  const h = (await sheetSnapshot(page, 'bs-real-drag')).height
  expect(h, '面板应有可测高度').toBeGreaterThan(200)

  // 把手中心：真指针按视口坐标命中，走浏览器完整命中测试 + 原生 pointerdown/move/up 序列
  const grip = await page.evaluate(() => {
    const el = document.getElementById('bs-real-drag')!
    const r = el.shadowRoot!.querySelector<HTMLElement>('[part="handle"]')!.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })
  const readOffset = (): Promise<number> =>
    page.evaluate((sid) => {
      const sheet = document.getElementById(sid)!.shadowRoot!.querySelector<HTMLElement>('[part="sheet"]')!
      return Number.parseFloat(/translateY\(([-\d.]+)px\)/.exec(sheet.style.transform)?.[1] ?? 'NaN')
    }, 'bs-real-drag')

  // 步进设计（最坏 dt 也不触快滑判定线 FLICK 0.5px/ms）：速度采样器取末两点窗口且
  // dt<8ms 一律归零，故最坏有意义 dt=8ms；每步 3px → 最坏单步速度 3/8=0.375px/ms 仍 <0.5，
  // 名义节奏 3px/50ms=0.06px/ms（约为判定线的 1/8）。历史教训：6px/步 × dt=9ms=0.67 误触线。
  // 节奏等待用 node 侧 setTimeout（qa-regression 既有惯例）：全仓 waitForTimeout 计数
  // 已冻结在 30 上限，本文件不新增该 API 调用。
  const STEP = 3
  const PACE = 50
  const HALF = 10
  const TOTAL = 20 // 60px 总位移 < 面板半高（h/2 > 100）→ 落定走「回弹全开」分支
  const pace = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
  await page.mouse.move(grip.x, grip.y)
  await page.mouse.down()
  const samples: number[] = []
  for (let i = 1; i <= TOTAL; i++) {
    await pace(PACE)
    await page.mouse.move(grip.x, grip.y + i * STEP)
    if (i === HALF || i === TOTAL) samples.push(await readOffset())
  }
  await page.mouse.up()

  // 跟手语义不变量：面板位移与指针累计位移同刻比对（比值≈1），禁跨时序绝对量比对
  expect(samples[0]!, '半程跟手位移≈指针累计位移（30px）').toBeCloseTo(HALF * STEP, -1)
  expect(samples[1]!, '末程跟手位移≈指针累计位移（60px）').toBeCloseTo(TOTAL * STEP, -1)
  expect(samples[1]!, '拖拽中面板位移随指针单调递增').toBeGreaterThan(samples[0]!)

  // 慢拖契约：不足半高 + 远低于快滑线 → 回弹全开、面板不关、零 oas-close
  await page.waitForFunction(
    () => {
      const el = document.getElementById('bs-real-drag')!
      const sheet = el.shadowRoot!.querySelector<HTMLElement>('[part="sheet"]')!
      return el.hasAttribute('open') && sheet.style.transform === ''
    },
    null,
    { timeout: 5000 },
  )
  const settled = await sheetSnapshot(page, 'bs-real-drag')
  expect(settled.open, '慢速小幅拖拽不得关闭面板').toBe(true)
  expect(settled.transform, '松手回弹归位（无内联位移残留）').toBe('')
  expect(await page.evaluate(() => (window as any).__bsCloseDetail), '慢拖不得派发 oas-close').toBeNull()
})

// ---------------------------------------------------------------------------
// 软键盘感知（keyboard-aware）：visualViewport 桩模拟 iOS offset 型键盘
// ---------------------------------------------------------------------------

/** 键盘可见时面板上限 = 可见视口高 - 上下各 8px 安全余量（844 - 300 - 16 = 528） */
const KEYBOARD_LIMIT = 528

test.describe('软键盘感知（keyboard-aware）', () => {
  test.use({ viewport: { width: 390, height: 844 } })
  test.skip(({ browserName }) => browserName !== 'chromium', 'visualViewport 桩在 chromium 上验证（任务口径）')

  test.beforeEach(async ({ page }) => {
    // 桩：visualViewport 可编程（真实软键盘无法在自动化里唤起）；innerHeight 保持布局视口，
    // vv.height 缩小 = iOS offset 型键盘内插。窗口自有属性遮蔽原型 getter。
    await page.addInitScript(() => {
      const listeners = new Map<string, Set<EventListener>>()
      const viewport = {
        width: window.innerWidth,
        height: window.innerHeight,
        offsetTop: 0,
        offsetLeft: 0,
        scale: 1,
        addEventListener(type: string, fn: EventListener) {
          let set = listeners.get(type)
          if (!set) listeners.set(type, (set = new Set()))
          set.add(fn)
        },
        removeEventListener(type: string, fn: EventListener) {
          listeners.get(type)?.delete(fn)
        },
      }
      Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => viewport })
      ;(window as unknown as { __oasKeyboard: (inset: number, type?: 'resize' | 'scroll') => void }).__oasKeyboard = (
        inset,
        type = 'resize',
      ) => {
        viewport.height = window.innerHeight - inset
        for (const fn of listeners.get(type) ?? []) fn(new Event(type))
      }
      // 监听计数探针：opt-out / 关闭态「零订阅」可被确定性断言（不靠 sleep）
      ;(window as unknown as { __oasKeyboardListeners: () => number }).__oasKeyboardListeners = () => {
        let total = 0
        for (const set of listeners.values()) total += set.size
        return total
      }
    })
    await page.goto('/components/bottom-sheet.html', { waitUntil: 'domcontentloaded' })
    await up(page, 'oas-bottom-sheet')
  })

  /** 挂一个带输入框的表单抽屉（内容 600px 高于键盘态上限，收紧可见） */
  async function mountKeyboardSheet(page: Page, id: string, attrs: Record<string, string> = {}): Promise<void> {
    await page.evaluate(
      ({ id, attrs }) => {
        document.getElementById(id)?.remove()
        const el = document.createElement('oas-bottom-sheet')
        el.id = id
        for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
        el.innerHTML = `<div style="height:600px">表单内容</div><input id="${id}-field" type="text">`
        el.addEventListener('oas-close', () => el.removeAttribute('open'))
        el.setAttribute('open', '')
        document.body.appendChild(el)
      },
      { id, attrs },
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

  /** 读面板内联上限与实测高度 */
  async function capSnapshot(page: Page, id: string) {
    return page.evaluate((sid) => {
      const el = document.getElementById(sid) as HTMLElement
      const sheet = el.shadowRoot!.querySelector<HTMLElement>('[part="sheet"]')!
      return { inline: sheet.style.maxHeight, height: sheet.getBoundingClientRect().height }
    }, id)
  }

  test('键盘弹出：面板上限收到可见视口；收起恢复', async ({ page }) => {
    await mountKeyboardSheet(page, 'bs-kb')
    const before = await capSnapshot(page, 'bs-kb')
    expect(before.inline, '无键盘时不写内联上限（CSS 缺省 85vh）').toBe('')
    expect(before.height, '内容 600px 抽屉在键盘弹出前完整展开').toBeGreaterThan(KEYBOARD_LIMIT)
    expect(await page.evaluate(() => (window as any).__oasKeyboardListeners()), 'open 态订阅 resize + scroll').toBe(2)

    await page.evaluate(() => (window as any).__oasKeyboard(300))
    await page.waitForFunction(
      ({ sid, limit }) => {
        const el = document.getElementById(sid) as HTMLElement
        const sheet = el.shadowRoot!.querySelector<HTMLElement>('[part="sheet"]')!
        return sheet.style.maxHeight === limit
      },
      { sid: 'bs-kb', limit: `${KEYBOARD_LIMIT}px` },
      { timeout: 5000 },
    )
    const during = await capSnapshot(page, 'bs-kb')
    expect(during.inline).toBe(`${KEYBOARD_LIMIT}px`)
    expect(during.height, '面板实测高度跟着收到可见区上限内').toBeLessThanOrEqual(KEYBOARD_LIMIT + 1)

    await page.evaluate(() => (window as any).__oasKeyboard(0))
    await page.waitForFunction(
      (sid) => {
        const el = document.getElementById(sid) as HTMLElement
        const sheet = el.shadowRoot!.querySelector<HTMLElement>('[part="sheet"]')!
        return sheet.style.maxHeight === ''
      },
      'bs-kb',
      { timeout: 5000 },
    )
    const after = await capSnapshot(page, 'bs-kb')
    expect(after.height, '键盘收起恢复展开高度').toBeGreaterThan(KEYBOARD_LIMIT)
  })

  /** 半开档位几何快照：档位 / 面板高度 / 视口 top / 内联位移 / 内联上限 / 布局视口高 */
  async function halfSnapshot(page: Page, id: string) {
    return page.evaluate((sid) => {
      const el = document.getElementById(sid)!
      const sheet = el.shadowRoot!.querySelector<HTMLElement>('[part="sheet"]')!
      const r = sheet.getBoundingClientRect()
      return {
        detent: el.getAttribute('data-detent'),
        height: r.height,
        top: r.top,
        offset: Number.parseFloat(/translateY\(([-\d.]+)px\)/.exec(sheet.style.transform)?.[1] ?? 'NaN'),
        cap: sheet.style.maxHeight,
        vh: window.innerHeight,
      }
    }, id)
  }

  /** 等半开几何进最终态：内联位移 = 面板高一半，且面板顶边停在「可视带底下方一半」处 */
  async function waitHalfSettled(page: Page, id: string): Promise<void> {
    await page.waitForFunction(
      (sid) => {
        const sheet = document.getElementById(sid)!.shadowRoot!.querySelector<HTMLElement>('[part="sheet"]')!
        const r = sheet.getBoundingClientRect()
        const offset = Number.parseFloat(/translateY\(([-\d.]+)px\)/.exec(sheet.style.transform)?.[1] ?? 'NaN')
        // 贴底锚点：无键盘时 = 布局视口底；键盘让位（--oas-keyboard-inset）时 = 可视带底
        const vv = window.visualViewport
        const bandBottom = vv ? vv.offsetTop + vv.height : window.innerHeight
        return Math.abs(offset - r.height / 2) <= 1 && Math.abs(r.top - (bandBottom - r.height / 2)) <= 1
      },
      id,
      { timeout: 5000 },
    )
  }

  // 修复回归：detents=half + 键盘弹出——上限收紧后面板实测高度变小，半开内联位移必须按新面板高
  // 重算。修复前保留 translateY(旧面板高/2)，键盘态旧偏移可能超过新面板高，整面板被推出视口。
  test('detents=half：键盘弹出/收起时半开位移按新面板高重算（面板不被推出视口）', async ({ page }) => {
    await page.evaluate(() => {
      document.getElementById('bs-kb-half')?.remove()
      const el = document.createElement('oas-bottom-sheet')
      el.id = 'bs-kb-half'
      el.setAttribute('detents', 'half')
      el.innerHTML = '<div style="height:700px">内容</div>'
      el.setAttribute('open', '')
      document.body.appendChild(el)
    })
    await page.waitForFunction(
      () => {
        const el = document.getElementById('bs-kb-half') as HTMLElement | null
        return el?.shadowRoot != null && el.hasAttribute('open')
      },
      null,
      { timeout: 5000 },
    )
    // 档位切换走真实按键：焦点落把手 → Enter → 半开
    await page.evaluate(() => {
      const handle = document.getElementById('bs-kb-half')!.shadowRoot!.querySelector<HTMLElement>('[part="handle"]')!
      handle.focus()
    })
    await page.keyboard.press('Enter')
    await waitHalfSettled(page, 'bs-kb-half')
    const half = await halfSnapshot(page, 'bs-kb-half')
    expect(half.detent).toBe('half')
    expect(half.offset, '全开态面板高的一半').toBeCloseTo(half.height / 2, 0)

    // 键盘弹出（内插 500）：上限收到 844 - 500 - 16 = 328px
    await page.evaluate(() => (window as any).__oasKeyboard(500))
    await page.waitForFunction(
      () => {
        const sheet = document.getElementById('bs-kb-half')!.shadowRoot!.querySelector<HTMLElement>('[part="sheet"]')!
        return sheet.style.maxHeight === '328px'
      },
      null,
      { timeout: 5000 },
    )
    await waitHalfSettled(page, 'bs-kb-half')
    const during = await halfSnapshot(page, 'bs-kb-half')
    expect(during.cap).toBe('328px')
    expect(during.height, '面板被键盘态上限压矮').toBeLessThan(half.height - 100)
    expect(during.offset, '半开位移按新面板高重算（不得保留旧偏移）').toBeCloseTo(during.height / 2, 0)
    expect(during.top, '半开面板仍有可见部分（未被整块推出视口）').toBeLessThan(during.vh - 1)
    expect(during.top, '面板顶边不得跑到视口上方').toBeGreaterThanOrEqual(0)

    // 键盘收起：面板恢复全高，位移回到原一半；档位不变
    await page.evaluate(() => (window as any).__oasKeyboard(0))
    await page.waitForFunction(
      () => {
        const sheet = document.getElementById('bs-kb-half')!.shadowRoot!.querySelector<HTMLElement>('[part="sheet"]')!
        return sheet.style.maxHeight === ''
      },
      null,
      { timeout: 5000 },
    )
    await waitHalfSettled(page, 'bs-kb-half')
    const after = await halfSnapshot(page, 'bs-kb-half')
    expect(after.detent, '键盘往返不改变档位').toBe('half')
    expect(Math.abs(after.height - half.height), '面板恢复全高').toBeLessThanOrEqual(1)
    expect(after.offset).toBeCloseTo(after.height / 2, 0)
  })

  test('keyboard-aware="off"：键盘弹出零行为', async ({ page }) => {
    await mountKeyboardSheet(page, 'bs-kb-off', { 'keyboard-aware': 'off' })
    const before = await capSnapshot(page, 'bs-kb-off')
    expect(await page.evaluate(() => (window as any).__oasKeyboardListeners()), 'opt-out 不订阅').toBe(0)
    await page.evaluate(() => (window as any).__oasKeyboard(300))
    const during = await capSnapshot(page, 'bs-kb-off')
    expect(during.inline, 'opt-out 不订阅、不写内联上限').toBe('')
    expect(during.height).toBe(before.height)
  })

  // 既有上限的来源有两条：max-height 属性（组件写内联）与宿主变量覆盖（CSS 规则）。
  // 键盘夹取必须取二者的较小者——变量通道只能经 computed 拿到（属性推算会漏掉）。
  test('宿主 --oas-bottom-sheet-max-height 覆盖：键盘态仍以变量上限为准', async ({ page }) => {
    await page.evaluate(() => {
      document.getElementById('bs-kb-var')?.remove()
      const el = document.createElement('oas-bottom-sheet')
      el.id = 'bs-kb-var'
      el.style.setProperty('--oas-bottom-sheet-max-height', '300px')
      el.innerHTML = '<div style="height:600px">内容</div>'
      el.setAttribute('open', '')
      document.body.appendChild(el)
    })
    await page.waitForFunction(
      () => {
        const el = document.getElementById('bs-kb-var') as HTMLElement | null
        return el?.shadowRoot != null && el.hasAttribute('open')
      },
      null,
      { timeout: 5000 },
    )
    await page.evaluate(() => (window as any).__oasKeyboard(300))
    await page.waitForFunction(
      () => {
        const sheet = document.getElementById('bs-kb-var')!.shadowRoot!.querySelector<HTMLElement>('[part="sheet"]')!
        return sheet.style.maxHeight === '300px'
      },
      null,
      { timeout: 5000 },
    )
    const capped = await page.evaluate(() => {
      const sheet = document.getElementById('bs-kb-var')!.shadowRoot!.querySelector<HTMLElement>('[part="sheet"]')!
      return sheet.getBoundingClientRect().height
    })
    expect(capped, '变量上限小于键盘态可见区上限时取变量值').toBeLessThanOrEqual(301)
  })

  test('聚焦面板内文本输入：scrollIntoView 传 block: nearest', async ({ page }) => {
    // 包一层 scrollIntoView 观察调用（滚动本身在真实视口里不可靠断言，调用契约可断言）
    await page.evaluate(() => {
      const w = window as any
      w.__scrollCalls = []
      const orig = Element.prototype.scrollIntoView
      Element.prototype.scrollIntoView = function (this: Element, arg?: boolean | ScrollIntoViewOptions) {
        w.__scrollCalls.push({ id: this.id, arg: arg ?? null })
        return orig.apply(this, [arg] as never)
      }
    })
    await mountKeyboardSheet(page, 'bs-kb-scroll')
    const field = 'bs-kb-scroll-field'
    await page.evaluate((id) => (document.getElementById(id) as HTMLElement | null)?.focus(), field)
    await page.waitForFunction(
      (id) => ((window as any).__scrollCalls as Array<{ id: string }>).some((c) => c.id === id),
      field,
      { timeout: 5000 },
    )
    const calls = await page.evaluate(() => (window as any).__scrollCalls as Array<{ id: string; arg: unknown }>)
    const hit = calls.filter((c) => c.id === field)
    expect(hit[0]?.arg, '滚入可见区用 nearest（已在可见区则不动）').toEqual({ block: 'nearest' })
  })

  test('键盘弹出后焦点所在输入再滚一次（聚焦时键盘尚未占位）', async ({ page }) => {
    await page.evaluate(() => {
      const w = window as any
      w.__scrollCalls = []
      const orig = Element.prototype.scrollIntoView
      Element.prototype.scrollIntoView = function (this: Element, arg?: boolean | ScrollIntoViewOptions) {
        w.__scrollCalls.push({ id: this.id, arg: arg ?? null })
        return orig.apply(this, [arg] as never)
      }
    })
    await mountKeyboardSheet(page, 'bs-kb-reveal')
    const field = 'bs-kb-reveal-field'
    await page.evaluate((id) => (document.getElementById(id) as HTMLElement | null)?.focus(), field)
    await page.waitForFunction(
      (id) => ((window as any).__scrollCalls as Array<{ id: string }>).some((c) => c.id === id),
      field,
    )
    const beforeCount = await page.evaluate(
      (id) => ((window as any).__scrollCalls as Array<{ id: string }>).filter((c) => c.id === id).length,
      field,
    )
    await page.evaluate(() => (window as any).__oasKeyboard(300))
    await page.waitForFunction(
      ({ id, count }) =>
        ((window as any).__scrollCalls as Array<{ id: string }>).filter((c) => c.id === id).length > count,
      { id: field, count: beforeCount },
      { timeout: 5000 },
    )
  })
})

// ===== 面板顶缘描边（暗色辨识度）与 border-box 限高回归 =====
// 直连 dev watch 实时产物 packages/ui/dist（helpers 统一 dist 路由 + importmap），
// 不读 dist/cdn.js 或 docs 预构建 chunk。
async function openBottomSheetLiveFixture(page: Page, body: string): Promise<string[]> {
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
    `import '/__qa_dist_ui__/feedback/bottom-sheet/index.js';` +
    `import '/__qa_dist_ui__/basic/button/index.js';` +
    `window.__oasBsLiveReady = true` +
    `</script></body></html>`
  await page.route('**/__oas_bs_live__', (route) =>
    route.fulfill({ contentType: 'text/html; charset=utf-8', body: html }),
  )
  await page.goto('/__oas_bs_live__', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(
    () =>
      (window as unknown as { __oasBsLiveReady?: boolean }).__oasBsLiveReady === true &&
      customElements.get('oas-bottom-sheet') != null,
    null,
    { timeout: 15000 },
  )
  return issues
}

test('bottom-sheet 顶缘描边：亮/暗 1px token 顶边 + border-box 限高不膨胀、零横向溢出，拖拽与 Esc 关闭回收正常', async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 800 })
  // 纯数字 max-height 按组件契约为 vh 语义；此处用带单位 300px 验证 1px 顶边计入外高不膨胀
  const issues = await openBottomSheetLiveFixture(
    page,
    `<oas-bottom-sheet id="bs-border" max-height="300px"><div style="height:600px">长内容</div></oas-bottom-sheet>`,
  )
  // 等本文件 beforeEach 的 portal="off" 补丁微任务落定后，切回默认 portal 路径（主用户路径）
  await page.waitForFunction(() => document.getElementById('bs-border')?.getAttribute('portal') === 'off', null, {
    timeout: 5000,
  })
  await page.evaluate(() => {
    const el = document.getElementById('bs-border')!
    ;(window as unknown as { __bsCloseReasons: string[] }).__bsCloseReasons = []
    el.addEventListener('oas-close', (e) => {
      ;(window as unknown as { __bsCloseReasons: string[] }).__bsCloseReasons.push((e as CustomEvent).detail.reason)
      el.removeAttribute('open')
    })
    el.setAttribute('portal', 'on')
    el.setAttribute('open', '')
  })
  await page.waitForFunction(
    () => {
      const el = document.getElementById('bs-border')
      const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-bottom-sheet')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
      )
      const sheet = host?.shadowRoot?.querySelector<HTMLElement>('[part="sheet"]')
      return sheet != null && sheet.getBoundingClientRect().bottom >= window.innerHeight - 1
    },
    null,
    { timeout: 5000 },
  )

  const readSheet = () =>
    page.evaluate(() => {
      const el = document.getElementById('bs-border')!
      const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-bottom-sheet')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
      )!
      const sheet = host.shadowRoot!.querySelector<HTMLElement>('[part="sheet"]')!
      const cs = getComputedStyle(sheet)
      const r = sheet.getBoundingClientRect()
      const probe = document.createElement('div')
      probe.style.color = 'var(--oas-color-border)'
      document.body.appendChild(probe)
      const expectedColor = getComputedStyle(probe).color
      probe.remove()
      return {
        boxSizing: cs.boxSizing,
        borderTopWidth: cs.borderTopWidth,
        borderTopStyle: cs.borderTopStyle,
        borderTopColor: cs.borderTopColor,
        expectedColor,
        borderLeftWidth: cs.borderLeftWidth,
        borderRightWidth: cs.borderRightWidth,
        borderBottomWidth: cs.borderBottomWidth,
        inlineMaxHeight: sheet.style.maxHeight,
        width: r.width,
        height: r.height,
        left: r.left,
        bottom: r.bottom,
        vw: window.innerWidth,
        vh: window.innerHeight,
        scrollW: document.documentElement.scrollWidth,
      }
    })

  const light = await readSheet()
  expect(light.boxSizing).toBe('border-box')
  expect(light.borderTopWidth).toBe('1px')
  expect(light.borderTopStyle).toBe('solid')
  expect(light.borderTopColor).toBe(light.expectedColor)
  expect(light.borderTopColor).toBe('rgb(228, 228, 231)')
  expect(light.borderLeftWidth).toBe('0px')
  expect(light.borderRightWidth).toBe('0px')
  expect(light.borderBottomWidth).toBe('0px')
  expect(light.inlineMaxHeight).toBe('300px')
  expect(light.width).toBe(light.vw)
  expect(light.left).toBe(0)
  expect(light.bottom).toBeGreaterThanOrEqual(light.vh - 1)
  expect(light.height, 'border-box 下 300px 上限含 1px 顶边，外高不膨胀').toBeLessThanOrEqual(301)
  expect(light.height).toBeGreaterThanOrEqual(299)
  expect(light.scrollW).toBe(light.vw)

  // 暗色：portal 转发变量随主题刷新，顶缘解析为暗色 token #52525b
  await page.evaluate(() => document.documentElement.classList.add('dark'))
  await expect.poll(async () => (await readSheet()).borderTopColor, { timeout: 5000 }).toBe('rgb(82, 82, 91)')
  const dark = await readSheet()
  expect(dark.borderTopColor).toBe(dark.expectedColor)
  expect(dark.height).toBeLessThanOrEqual(301)
  expect(dark.scrollW).toBe(dark.vw)

  // 慢速小幅下滑（未过半）回弹不关闭，面板仍贴底——手势激励走 dragSheet 合成通道
  // （与「下滑判定升级」组同口径，timeStamp 显式给足间距）：30px / 1000ms = 0.03px/ms，
  // 远低于快滑判定线 FLICK 0.5px/ms。先前用真鼠标 steps:5 派发，步进间隔是 CDP 节奏
  // （不可控）：满载窗口落在 8~12ms 带时末两点 6px/步恰达判定线（实测取证：6px/9ms
  // → velocity 0.67 ≥ 0.5 → reason=drag 误关面板）——按组件契约这是「快滑」语义，
  // 激励歧义是偶发源，非组件行为缺陷；合成通道让「慢速」成为激励的定义而非巧合
  await dragSheet(page, 'bs-border', [
    [0, 0],
    [30, 1000],
  ])
  await page.waitForFunction(
    () => {
      const el = document.getElementById('bs-border')!
      const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-bottom-sheet')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
      )
      const sheet = host?.shadowRoot?.querySelector<HTMLElement>('[part="sheet"]')
      return el.hasAttribute('open') && sheet != null && sheet.getBoundingClientRect().bottom >= window.innerHeight - 1
    },
    null,
    { timeout: 5000 },
  )

  // Esc 请求关闭 → 宿主移除 open → portal 宿主回收
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.getElementById('bs-border')?.hasAttribute('open'), null, { timeout: 5000 })
  expect(await page.evaluate(() => (window as unknown as { __bsCloseReasons: string[] }).__bsCloseReasons)).toContain(
    'esc',
  )
  await page.waitForFunction(() => document.querySelector('.oas-portal-bottom-sheet') == null, null, { timeout: 5000 })

  // passive 被动透传（PC 下拉结构占位）：不多出顶缘描边
  const passiveBorder = await page.evaluate(async () => {
    const el = document.createElement('oas-bottom-sheet')
    el.setAttribute('passive', '')
    el.setAttribute('open', '')
    el.innerHTML = '<div style="height:40px">占位</div>'
    document.body.appendChild(el)
    await new Promise((r) => requestAnimationFrame(() => r(null)))
    const w = getComputedStyle(el.shadowRoot!.querySelector<HTMLElement>('[part="sheet"]')!).borderTopWidth
    el.remove()
    return w
  })
  expect(passiveBorder, 'passive 透明结构占位不得残留 1px 顶边').toBe('0px')

  expect(issues, `console/pageerror 零告警（实得 ${JSON.stringify(issues)}）`).toEqual([])
})
