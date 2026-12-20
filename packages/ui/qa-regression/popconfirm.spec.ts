// 复核回归：popconfirm——气泡确认能力批缺陷固化断言。
// 覆盖：异步确认链路（ok-loading 阻止关闭）、焦点管理（开聚焦/关回焦）、
// aria 关联（alertdialog + expanded/controls）、theme 色阶 token、
// 12 向 placement 实际定位（fixed 视口坐标）、Vue demo 属性存活。

import { test, expect } from '@playwright/test'
import { gotoFixture, up } from './helpers'

// 遗留流程套件：portal 属性缺省开启后，本套件维持原位路径覆盖（面板驻留组件 shadow）。
// 默认 portal 路径由 <组件>-portal.spec.ts 在真实浏览器覆盖（对齐 select / select-portal 先例）。
// 动态创建的实例也纳入：document 级 MutationObserver 在节点插入瞬间打上 portal="off"。
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const patch = (root: ParentNode) => {
      root.querySelectorAll?.('oas-popconfirm').forEach((el) => el.setAttribute('portal', 'off'))
    }
    const obs = new MutationObserver((muts) => {
      for (const m of muts) {
        for (const n of m.addedNodes) {
          if (n instanceof Element && n.localName === 'oas-popconfirm') n.setAttribute('portal', 'off')
          if (n instanceof Element) patch(n)
        }
      }
    })
    obs.observe(document, { childList: true, subtree: true })
    patch(document)
  })
})

/** 在 body 顶部构造原生 button 锚点的回归实例（anchor 可聚焦，焦点语义确定） */
async function mountReg(page: import('@playwright/test').Page, id: string, attrs: string[] = []) {
  await page.evaluate(
    ({ id, attrs }) => {
      const el = document.createElement('oas-popconfirm')
      el.id = id
      // 遗留套件原位路径：mountReg 常规测试（含自建 context 的 coarse 用例）都走这里，
      // 显式 portal="off" 使 shadow 查询稳定（portal 流由 popconfirm-portal.spec.ts 覆盖）
      el.setAttribute('portal', 'off')
      for (const a of attrs) {
        const eq = a.indexOf('=')
        if (eq === -1) el.setAttribute(a, '')
        else el.setAttribute(a.slice(0, eq), a.slice(eq + 1))
      }
      el.setAttribute('title', '回归')
      el.innerHTML = '<button id="reg-trig">触发</button>'
      document.body.insertBefore(el, document.body.firstChild)
    },
    { id, attrs },
  )
  await up(page, `#${id}`)
}

test('popconfirm 基础链路：确定派发反馈 + 关闭回焦 trigger + aria 关联', async ({ page }) => {
  await page.goto('/components/popconfirm.html', { waitUntil: 'domcontentloaded' })
  await mountReg(page, 'pc-basic-reg')

  const state = () =>
    page.evaluate(() => {
      const el = document.querySelector('#pc-basic-reg')!
      const pop = el.shadowRoot!.querySelector('[part="popover"]')!
      return {
        open: el.hasAttribute('open'),
        ariaHidden: pop.getAttribute('aria-hidden'),
        role: pop.getAttribute('role'),
        expanded: el.querySelector('button')!.getAttribute('aria-expanded'),
        controls: el.querySelector('button')!.getAttribute('aria-controls'),
        popId: pop.id,
        // 真实浏览器：打开时焦点应落在确定按钮上
        shadowActive: el.shadowRoot!.activeElement?.getAttribute('part') ?? null,
      }
    })

  // 打开前：aria-expanded=false，controls 指向面板 id
  let s = await state()
  expect(s.expanded).toBe('false')
  expect(s.controls).toBe(s.popId)
  expect(s.role).toBe('alertdialog')

  await page.evaluate(() => {
    const el = document.querySelector('#pc-basic-reg')!
    ;(el.querySelector('button') as HTMLElement).click()
  })
  await page.waitForFunction(
    () =>
      document
        .querySelector('#pc-basic-reg')
        ?.shadowRoot?.querySelector('[part="popover"]')
        ?.getAttribute('aria-hidden') === 'false',
    null,
    { timeout: 5000 },
  )
  s = await state()
  expect(s.expanded).toBe('true')
  expect(s.shadowActive, '打开后焦点应落在确定按钮（part=ok）').toBe('ok')

  // 点击确定：气泡关闭 + 焦点回 trigger
  await page.evaluate(() => {
    const el = document.querySelector('#pc-basic-reg')!
    ;(el.shadowRoot!.querySelector('[part="ok"]') as HTMLElement).click()
  })
  // ok 点击 → 关闭为同步处理器：立即读取
  s = await state()
  expect(s.open).toBe(false)
  expect(s.ariaHidden).toBe('true')
  const focusBack = await page.evaluate(() => ({
    isTrigger: document.activeElement === document.querySelector('#pc-basic-reg')?.querySelector('button'),
  }))
  expect(focusBack.isTrigger, '关闭后焦点应回到 trigger').toBe(true)
})

test('popconfirm 异步确认：ok-loading 阻止自动关闭，完成后关闭（demo 可见反馈链路）', async ({ page }) => {
  await page.goto('/components/popconfirm.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#pc-async')

  const snapshot = () =>
    page.evaluate(() => {
      const el = document.querySelector('#pc-async')!
      const ok = el.shadowRoot!.querySelector('[part="ok"]')!
      return {
        open: el.hasAttribute('open'),
        loading: ok.hasAttribute('data-loading'),
        busy: ok.getAttribute('aria-busy'),
      }
    })

  await page.evaluate(() => {
    const el = document.querySelector('#pc-async')!
    ;(el.querySelector('oas-button') as HTMLElement).click()
  })
  await page.waitForFunction(() => document.querySelector('#pc-async')?.hasAttribute('open') === true, null, {
    timeout: 5000,
  })

  await page.evaluate(() => {
    const el = document.querySelector('#pc-async')!
    ;(el.shadowRoot!.querySelector('[part="ok"]') as HTMLElement).click()
  })
  // 点击确定瞬间：宿主监听器同步置 ok-loading → 气泡不关、按钮 loading
  await page.waitForFunction(
    () => {
      const ok = document.querySelector('#pc-async')?.shadowRoot?.querySelector('[part="ok"]')
      return ok?.hasAttribute('data-loading') === true
    },
    null,
    { timeout: 5000 },
  )
  let s = await snapshot()
  expect(s.open, 'ok-loading 在场时气泡保持打开').toBe(true)
  expect(s.busy).toBe('true')

  // 1.5s 后宿主完成：移除 loading + 关闭
  await page.waitForFunction(() => document.querySelector('#pc-async')?.hasAttribute('open') === false, null, {
    timeout: 5000,
  })
  s = await snapshot()
  expect(s.loading).toBe(false)
})

test('popconfirm theme 色阶：danger 确定按钮背景走 danger token + 面板 tint', async ({ page }) => {
  await page.goto('/components/popconfirm.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#pc-basic')

  // 动态构造 theme=danger 实例（demo 中 danger 按钮未设 id，直接用 evaluate 建）
  await page.evaluate(() => {
    const el = document.createElement('oas-popconfirm')
    el.id = 'pc-reg-danger'
    el.setAttribute('open', '')
    el.setAttribute('theme', 'danger')
    el.setAttribute('title', '回归')
    el.innerHTML = '<button>触发</button>'
    document.body.appendChild(el)
  })
  const s = await page.evaluate(() => {
    const el = document.querySelector('#pc-reg-danger')!
    const ok = el.shadowRoot!.querySelector('[part="ok"]') as HTMLElement
    const pop = el.shadowRoot!.querySelector('[part="popover"]') as HTMLElement
    const icon = el.shadowRoot!.querySelector('[part="icon"]') as HTMLElement
    const btnBg = getComputedStyle(ok).backgroundColor
    return {
      btnBg,
      popBg: getComputedStyle(pop).backgroundColor,
      iconColor: getComputedStyle(icon).color,
      danger: getComputedStyle(document.documentElement).getPropertyValue('--oas-color-danger').trim(),
    }
  })
  // 色值 = rgb(#dc2626) 形态；token 十六进制转 rgb 对比
  expect(s.btnBg, 'danger 时确定按钮实底 = --oas-color-danger').toBe(hexToRgb(s.danger))
  expect(s.iconColor, 'danger 时图标色 = --oas-color-danger').toBe(hexToRgb(s.danger))
  // Firefox 与 Chromium 的 color-mix 浮点末位不同（0.986274 vs 0.986275），归一化到前 5 位比较
  expect(s.popBg, '面板 tint 不等于纯背景（语义色混合）').toMatch(/^color\(srgb 0\.9862[0-9]* 0\.9149/)
})

test('popconfirm 12 向 placement：fixed 定位写视口坐标 + 箭头在场', async ({ page }) => {
  await page.goto('/components/popconfirm.html', { waitUntil: 'domcontentloaded' })
  // auto-adjust-overflow="false"：锚点在页面底部也不会被翻转，placement 确定性 = bottom-start
  await mountReg(page, 'pc-reg-place', ['placement=bottom-start', 'auto-adjust-overflow=false'])
  await page.evaluate(() => {
    document.querySelector('#pc-reg-place')?.setAttribute('open', '')
  })
  await page.waitForFunction(
    () =>
      document
        .querySelector('#pc-reg-place')
        ?.shadowRoot?.querySelector('[part="popover"]')
        ?.getAttribute('aria-hidden') === 'false',
    null,
    { timeout: 5000 },
  )
  const s = await page.evaluate(() => {
    const el = document.querySelector('#pc-reg-place')!
    const pop = el.shadowRoot!.querySelector('[part="popover"]') as HTMLElement
    const arrow = pop.querySelector('[data-popper-arrow]') as HTMLElement
    const cs = getComputedStyle(pop)
    const anchorBtn = el.querySelector('button') as HTMLElement
    return {
      placement: pop.getAttribute('data-placement'),
      top: pop.getBoundingClientRect().top,
      left: pop.getBoundingClientRect().left,
      anchorBottom: anchorBtn.getBoundingClientRect().bottom,
      anchorLeft: anchorBtn.getBoundingClientRect().left,
      position: cs.position,
      arrowHidden: arrow.hidden,
    }
  })
  expect(s.placement).toBe('bottom-start')
  expect(s.position, '面板 fixed 定位（不被 overflow 裁剪）').toBe('fixed')
  expect(s.arrowHidden).toBe(false)
  // bottom-start：面板顶缘在锚点下方（GAP=8 容差），左缘对齐锚点左缘
  expect(s.top).toBeGreaterThanOrEqual(s.anchorBottom + 6)
  expect(Math.abs(s.left - s.anchorLeft)).toBeLessThanOrEqual(2)
})

test('popconfirm Vue demo 属性存活：theme/ok-text/show-cancel/hide-icon/trigger 不被剥离', async ({ page }) => {
  await page.goto('/components/popconfirm.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#pc-basic')
  const attrs = await page.evaluate(() => {
    // 文案与图标 demo 块内的各实例（按 demo 顺序）
    const blocks = Array.from(document.querySelectorAll('oas-popconfirm'))
    return {
      themedCount: blocks.filter((b) => b.hasAttribute('theme')).length,
      dangerCount: blocks.filter((b) => b.getAttribute('theme') === 'danger').length,
      okTextCount: blocks.filter((b) => b.hasAttribute('ok-text')).length,
      showCancelCount: blocks.filter((b) => b.getAttribute('show-cancel') === 'false').length,
      hideIconCount: blocks.filter((b) => b.hasAttribute('hide-icon')).length,
      hoverCount: blocks.filter((b) => b.getAttribute('trigger') === 'hover').length,
      virtualCount: blocks.filter((b) => b.hasAttribute('virtual')).length,
      widthCount: blocks.filter((b) => b.hasAttribute('width')).length,
      arrowFalseCount: blocks.filter((b) => b.getAttribute('arrow') === 'false').length,
      autoAdjustFalseCount: blocks.filter((b) => b.getAttribute('auto-adjust-overflow') === 'false').length,
      positionCount: blocks.filter((b) => b.hasAttribute('position')).length,
      virtualXyCount: blocks.filter((b) => b.hasAttribute('virtual-x') || b.hasAttribute('virtual-y')).length,
    }
  })
  expect(attrs.themedCount, 'theme 属性在 Vue demo 中存活').toBeGreaterThanOrEqual(2)
  expect(attrs.dangerCount, 'theme=danger 存活').toBeGreaterThanOrEqual(1)
  expect(attrs.okTextCount, 'ok-text 属性存活').toBeGreaterThanOrEqual(4)
  expect(attrs.showCancelCount, 'show-cancel="false" 存活').toBeGreaterThanOrEqual(1)
  expect(attrs.hideIconCount, 'hide-icon 存活').toBeGreaterThanOrEqual(1)
  expect(attrs.hoverCount, 'trigger=hover 存活').toBeGreaterThanOrEqual(1)
  expect(attrs.virtualCount, 'virtual 存活').toBeGreaterThanOrEqual(1)
  expect(attrs.widthCount, 'width 存活').toBeGreaterThanOrEqual(1)
  expect(attrs.arrowFalseCount, 'arrow="false" 存活').toBeGreaterThanOrEqual(1)
  expect(attrs.autoAdjustFalseCount, 'auto-adjust-overflow="false" 存活').toBeGreaterThanOrEqual(1)
  expect(attrs.positionCount, '旧 position 属性兼容存活').toBeGreaterThanOrEqual(1)
  expect(attrs.virtualXyCount, 'virtual-x / virtual-y 存活').toBeGreaterThanOrEqual(1)
})

test('popconfirm oas-open-change：关闭原因流转（outside/ok）', async ({ page }) => {
  await page.goto('/components/popconfirm.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#pc-basic')
  await page.evaluate(() => {
    const el = document.querySelector('#pc-basic')!
    const w = window as unknown as { __pcReasons: string[] }
    w.__pcReasons = []
    el.addEventListener('oas-open-change', (e: Event) => {
      w.__pcReasons.push((e as CustomEvent).detail.reason)
    })
    ;(el.querySelector('oas-button') as HTMLElement).click()
  })
  await page.waitForFunction(() => document.querySelector('#pc-basic')?.hasAttribute('open') === true, null, {
    timeout: 5000,
  })
  // 点击页面空白处 → outside
  await page.mouse.click(400, 10)
  await page.waitForFunction(() => document.querySelector('#pc-basic')?.hasAttribute('open') === false, null, {
    timeout: 5000,
  })
  const reasons = (await page.evaluate(() => (window as unknown as { __pcReasons: string[] }).__pcReasons)) as string[]
  expect(reasons).toEqual(['trigger', 'outside'])
})

/** 十六进制 token（#rrggbb）→ rgb() 形态，供 computed color 对比 */
function hexToRgb(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return hex
  const n = parseInt(m[1]!, 16)
  const r = (n >> 16) & 255
  const g = (n >> 8) & 255
  const b = n & 255
  return `rgb(${r}, ${g}, ${b})`
}

test('popconfirm 窄视口 vw 保护：320px 屏宽时长标题面板不溢出视口', async ({ page }) => {
  // 曾现缺口：面板固定 max-width 360px 无 vw 兜底，窄视口(<360px)溢出屏幕。
  // 现要求 max-width 带 100vw 钳制（两侧各留 12px）。
  await page.setViewportSize({ width: 320, height: 667 })
  await page.goto('/components/popconfirm.html', { waitUntil: 'domcontentloaded' })
  await mountReg(page, 'pc-narrow-reg')
  await page.evaluate(() => {
    const el = document.querySelector('#pc-narrow-reg')!
    el.setAttribute('title', '窄视口回归：这是一条足够长的确认标题内容，用于验证面板不溢出屏幕边界。'.repeat(2))
    el.setAttribute('open', '')
  })
  await page.waitForFunction(
    () =>
      document
        .querySelector('#pc-narrow-reg')
        ?.shadowRoot?.querySelector('[part="popover"]')
        ?.getAttribute('aria-hidden') === 'false',
    null,
    { timeout: 5000 },
  )
  const r = await page.evaluate(() => {
    const el = document.querySelector('#pc-narrow-reg')!
    const pop = el.shadowRoot!.querySelector<HTMLElement>('[part="popover"]')!
    const b = pop.getBoundingClientRect()
    return { vw: window.innerWidth, left: b.left, right: b.right, maxWidth: getComputedStyle(pop).maxWidth }
  })
  expect(r.left).toBeGreaterThanOrEqual(0)
  expect(r.right).toBeLessThanOrEqual(r.vw)
  // computed max-width = min(360, 100vw - 24) = 296px @320 视口
  expect(parseFloat(r.maxWidth), 'max-width 被 vw 兜底钳制').toBeLessThanOrEqual(296.5)
})

test('popconfirm coarse 降级：trigger=hover 触屏 tap 切换开合 + 外点关闭', async ({ browser, baseURL }) => {
  // 曾现缺口：trigger=hover 在触屏上无 hover 语义，气泡永远打不开。
  // 现要求 coarse pointer 下 hover 通道停用、点击通道接管 tap 切换（点开/再点关/外点关）。
  const ctx = await browser.newContext({ hasTouch: true, viewport: { width: 375, height: 667 } })
  const page = await ctx.newPage()
  try {
    await page.goto(`${baseURL ?? ''}/components/popconfirm.html`, { waitUntil: 'domcontentloaded' })
    const coarse = await page.evaluate(() => window.matchMedia('(pointer: coarse)').matches)
    expect(coarse, 'touch 上下文应命中 pointer: coarse').toBe(true)
    await mountReg(page, 'pc-coarse-reg', ['trigger=hover'])
    // 点按开（tap 通道，无 150ms hover 防抖；:scope > 限定 light DOM 触发按钮，避开 shadow 内按钮）
    const trig = page.locator('#pc-coarse-reg > button')
    await trig.tap()
    await page.waitForFunction(
      () =>
        document
          .querySelector('#pc-coarse-reg')
          ?.shadowRoot?.querySelector('[part="popover"]')
          ?.getAttribute('aria-hidden') === 'false',
      null,
      { timeout: 5000 },
    )
    // 外点关闭（触屏无 hover-out，复用 handleOutside）
    await page.touchscreen.tap(10, 600)
    await page.waitForFunction(() => document.querySelector('#pc-coarse-reg')?.hasAttribute('open') === false, null, {
      timeout: 5000,
    })
    // 再点按开，再点按 trigger 关（tap 切换闭环）
    await trig.tap()
    await page.waitForFunction(() => document.querySelector('#pc-coarse-reg')?.hasAttribute('open') === true, null, {
      timeout: 5000,
    })
    await trig.tap()
    await page.waitForFunction(() => document.querySelector('#pc-coarse-reg')?.hasAttribute('open') === false, null, {
      timeout: 5000,
    })
  } finally {
    await ctx.close()
  }
})

test('popconfirm 打开态断开重连：Esc 仍关闭、焦点不被抢（回归：重连后 Esc 层未重压）', async ({ page }) => {
  await page.goto('/components/popconfirm.html', { waitUntil: 'domcontentloaded' })
  await page.evaluate(() => {
    const outside = document.createElement('button')
    outside.id = 'pc-reconnect-outside'
    outside.textContent = '外部按钮'
    document.body.insertBefore(outside, document.body.firstChild)
  })
  await mountReg(page, 'pc-reconnect-reg')

  const aria = () =>
    page.evaluate(
      () =>
        document
          .querySelector('#pc-reconnect-reg')!
          .shadowRoot!.querySelector('[part="popover"]')!
          .getAttribute('aria-hidden') ?? '',
    )
  const reconnect = () =>
    page.evaluate(() => {
      const el = document.querySelector('#pc-reconnect-reg')!
      el.remove()
      document.body.insertBefore(el, document.body.firstChild)
    })

  // 真实点击打开（页面存在 demo 遮罩层，pointer 点击会被 curtain 拦截——用元素 click() 走同一点击处理）
  await page.evaluate(() => (document.querySelector('#pc-reconnect-reg > button') as HTMLElement).click())
  await page.waitForFunction(
    () =>
      document
        .querySelector('#pc-reconnect-reg')!
        .shadowRoot!.querySelector('[part="popover"]')!
        .getAttribute('aria-hidden') === 'false',
    null,
    { timeout: 5000 },
  )

  // 断开重连：气泡保持打开
  await reconnect()
  expect(await aria(), '重连后气泡应保持打开').toBe('false')

  // 焦点不被抢：先聚焦外部按钮，再次断开重连 → 焦点仍在外部按钮
  await page.locator('#pc-reconnect-outside').focus()
  await reconnect()
  expect(await page.evaluate(() => document.activeElement?.id ?? ''), '重连不得抢焦').toBe('pc-reconnect-outside')

  // Escape 关闭
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => document.querySelector('#pc-reconnect-reg')?.hasAttribute('open') === false, null, {
    timeout: 5000,
  })
})

test('popconfirm actions 插槽：包裹容器与直接多子项间距 ≥7px，仅内置按钮仍 8px 无额外空白，点击确认关闭且零告警', async ({
  page,
}) => {
  const errors = await gotoFixture(page, {
    body:
      `<oas-popconfirm id="pc-wrap" title="确认删除？"><button id="t1">删除</button>` +
      `<span slot="actions"><oas-button id="pw-cancel">取消</oas-button><oas-button id="pw-ok" type="primary">确定</oas-button></span></oas-popconfirm>` +
      `<oas-popconfirm id="pc-direct" title="确认提交？"><button id="t2">提交</button>` +
      `<oas-button slot="actions" id="pd-cancel">取消</oas-button><oas-button slot="actions" id="pd-ok" type="primary">确定</oas-button></oas-popconfirm>` +
      `<oas-popconfirm id="pc-builtin" title="确认离开？"><button id="t3">离开</button></oas-popconfirm>`,
    waitFor: ['oas-popconfirm', 'oas-button'],
  })
  // 等 beforeEach 的 portal="off" 补丁落定后打开（面板驻留组件 shadow）
  await page.waitForFunction(() => document.querySelector('#pc-wrap')?.getAttribute('portal') === 'off', null, {
    timeout: 5000,
  })
  await page.evaluate(() => {
    ;(document.querySelector('#pc-wrap') as HTMLElement & { show(): void }).show()
  })
  await page.waitForFunction(
    () =>
      document.querySelector('#pc-wrap')?.shadowRoot?.querySelector('[part="popover"]')?.getAttribute('aria-hidden') ===
        'false' && document.querySelector('#pw-ok')?.shadowRoot?.querySelector('button') != null,
    null,
    { timeout: 5000 },
  )
  const wrapped = await page.evaluate(() => {
    const root = document.querySelector('#pc-wrap')!.shadowRoot!
    // 插槽按钮驻留组件 light DOM（经 <slot> 投影），.builtin-actions 在 shadowRoot
    const wrap = document.querySelector<HTMLElement>('#pc-wrap span[slot="actions"]')!
    const r1 = document.querySelector('#pw-cancel')!.getBoundingClientRect()
    const r2 = document.querySelector('#pw-ok')!.getBoundingClientRect()
    return {
      display: getComputedStyle(wrap).display,
      columnGap: getComputedStyle(wrap).columnGap,
      gap: r2.left - r1.right,
      builtinHidden: root.querySelector<HTMLElement>('.builtin-actions')!.hidden,
    }
  })
  expect(['flex', 'inline-flex']).toContain(wrapped.display)
  expect(wrapped.columnGap).toBe('8px')
  expect(wrapped.gap, 'popconfirm 包裹容器内双按钮间距应 ≥7px').toBeGreaterThanOrEqual(7)
  expect(wrapped.builtinHidden, '有 actions 插槽时内置按钮区隐藏').toBe(true)

  // 自定义 actions 插槽按契约不自动关闭、不派发 oas-ok，由宿主在 oas-click 中调 hide() 收起
  await page.evaluate(() => {
    ;(window as unknown as { __pcEvents: string[] }).__pcEvents = []
    const pc = document.querySelector('#pc-wrap') as HTMLElement & { hide(): void }
    document.querySelector('#pw-ok')!.addEventListener('oas-click', () => {
      ;(window as unknown as { __pcEvents: string[] }).__pcEvents.push('click')
      pc.hide()
    })
  })
  await page.locator('#pw-ok').click()
  await page.waitForFunction(() => !document.querySelector('#pc-wrap')?.hasAttribute('open'), null, { timeout: 5000 })
  expect(await page.evaluate(() => (window as unknown as { __pcEvents: string[] }).__pcEvents)).toEqual(['click'])

  // 多个直接 slot="actions" 子项：由 .actions 的 flex gap 分隔
  await page.evaluate(() => {
    ;(document.querySelector('#pc-direct') as HTMLElement & { show(): void }).show()
  })
  await page.waitForFunction(
    () =>
      document
        .querySelector('#pc-direct')
        ?.shadowRoot?.querySelector('[part="popover"]')
        ?.getAttribute('aria-hidden') === 'false',
    null,
    { timeout: 5000 },
  )
  const directGap = await page.evaluate(() => {
    const r1 = document.querySelector('#pd-cancel')!.getBoundingClientRect()
    const r2 = document.querySelector('#pd-ok')!.getBoundingClientRect()
    return r2.left - r1.right
  })
  expect(directGap, 'popconfirm 直接多 slot=actions 子项间距应 ≥7px').toBeGreaterThanOrEqual(7)
  await page.evaluate(() => {
    ;(document.querySelector('#pc-direct') as HTMLElement & { hide(): void }).hide()
  })

  // 仅内置按钮：.actions 单个子项 .builtin-actions，gap 零副作用（仍 8px，右对齐无额外空白）
  await page.evaluate(() => {
    ;(document.querySelector('#pc-builtin') as HTMLElement & { show(): void }).show()
  })
  await page.waitForFunction(
    () =>
      document
        .querySelector('#pc-builtin')
        ?.shadowRoot?.querySelector('[part="popover"]')
        ?.getAttribute('aria-hidden') === 'false',
    null,
    { timeout: 5000 },
  )
  const builtin = await page.evaluate(() => {
    const root = document.querySelector('#pc-builtin')!.shadowRoot!
    const actions = root.querySelector<HTMLElement>('[part="actions"]')!
    const group = root.querySelector<HTMLElement>('.builtin-actions')!
    const cancel = root.querySelector<HTMLElement>('[part="cancel"]')!.getBoundingClientRect()
    const ok = root.querySelector<HTMLElement>('[part="ok"]')!.getBoundingClientRect()
    const ar = actions.getBoundingClientRect()
    const gr = group.getBoundingClientRect()
    return {
      groupHidden: group.hidden,
      gap: ok.left - cancel.right,
      rightInset: Math.abs(ar.right - ok.right),
      singleFlexChild: getComputedStyle(group).flexGrow === '1' && Math.abs(gr.width - ar.width) <= 1,
    }
  })
  expect(builtin.groupHidden).toBe(false)
  expect(builtin.gap, '内置取消/确定按钮间距应仍为 8px').toBeGreaterThanOrEqual(7)
  expect(builtin.gap).toBeLessThanOrEqual(9)
  expect(builtin.rightInset, '内置按钮组右缘贴 .actions 右缘，无额外空白').toBeLessThanOrEqual(1)
  expect(builtin.singleFlexChild, '.builtin-actions 单 flex 项占满 .actions 不产生额外 gap 空白').toBe(true)

  expect(errors, `console/pageerror 零告警：${errors.join(' | ')}`).toEqual([])
})
