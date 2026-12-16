// portal 语义回归：modal / drawer 的 append-to 逃生通道——插槽桥接 + 上下文转发。
// 覆盖：fixed 陷阱卡片（transform: translateZ(0) + overflow: hidden）内 append-to="body" 打开，
// 遮罩铺满视口、面板完整可见、全部插槽文字与按钮可见可点（elementFromPoint 真实命中）、
// 暗色主题下同样成立、关闭还原后原位再次打开正常。
import { test, expect } from '@playwright/test'
import { up } from './helpers'

/** 富插槽内容：默认插槽 + title/description/footer 命名插槽（footer 含真按钮供命中/点击） */
const RICH_CONTENT = `
  陷阱卡片内的正文<strong>加粗重点</strong>
  <span slot="title">portal 标题</span>
  <span slot="description">portal 描述行</span>
  <div slot="footer"><button id="slot-footer-btn" type="button">插槽按钮</button></div>
`

/** fixed 陷阱卡片 + 目标组件：transform 祖先会把原位 fixed 浮层困在卡片盒内（回归前提） */
async function setup(page: import('@playwright/test').Page, tag: string): Promise<void> {
  await page.evaluate(
    ({ tag, content }) => {
      const card = document.createElement('div')
      card.id = 'portal-trap-card'
      card.style.cssText =
        'position: relative; transform: translateZ(0); overflow: hidden; height: 240px; margin: 12px; border: 1px solid #888;'
      card.innerHTML = '<p id="trap-under">卡片内容（打开后应被全视口遮罩盖住）</p>'
      const comp = document.createElement(tag)
      comp.id = 'portal-target-comp'
      comp.setAttribute('append-to', 'body')
      comp.innerHTML = content
      card.appendChild(comp)
      document.body.prepend(card)
    },
    { tag, content: RICH_CONTENT },
  )
}

/** openAndAssert 的测量结果（供暗色用例补断言可读性） */
interface PortalProbe {
  maskBg: string
  panelBg: string
  strongColor: string
  [k: string]: unknown
}

/** 打开 → 等 portal 宿主落位 → 断言几何 + 插槽投影 + 命中测试（亮/暗两用） */
async function openAndAssert(page: import('@playwright/test').Page, tag: string): Promise<PortalProbe> {
  await page.evaluate((sel) => document.querySelector(sel)!.setAttribute('visible', ''), tag)
  const portalSel = tag === 'oas-modal' ? '.oas-portal-modal' : '.oas-portal-drawer'
  await page.waitForFunction(
    ({ sel, portalSel }) => {
      const comp = document.querySelector(sel)
      const host = [...document.querySelectorAll(portalSel)].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
      )
      if (!host) return false
      // 开合动画（scale/滑动）结束的稳态信号：打开静息态 transform 归 none
      const panel =
        host.shadowRoot?.querySelector('[part="dialog"]') ?? host.shadowRoot?.querySelector('[part="panel"]')
      return panel != null && getComputedStyle(panel).transform === 'none'
    },
    { sel: tag, portalSel },
    { timeout: 5000 },
  )
  const r = await page.evaluate(
    async ({ sel, portalSel }) => {
      // slotchange → update（解除 description hidden 等）是 microtask 异步——等两帧渲染后再测量
      await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)))
      const comp = document.querySelector(sel)!
      const host = [...document.querySelectorAll<HTMLElement>(portalSel)].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
      )!
      const root = host.shadowRoot!
      const mask = root.querySelector<HTMLElement>('[part="mask"]')!
      const panel =
        root.querySelector<HTMLElement>('[part="dialog"]') ?? root.querySelector<HTMLElement>('[part="panel"]')!
      const mr = mask.getBoundingClientRect()
      const pr = panel.getBoundingClientRect()
      const vw = window.innerWidth
      const vh = window.innerHeight
      // 插槽投影：桥接后 light 内容在宿主内、slot 分配命中
      const strongInHost = host.querySelector('strong')
      const titleAssigned = root
        .querySelector<HTMLSlotElement>('slot[name="title"]')!
        .assignedNodes()
        .map((n) => n.textContent)
        .join('')
      const footerBtn = host.querySelector<HTMLButtonElement>('#slot-footer-btn')!
      const br = footerBtn.getBoundingClientRect()
      const btnHit = document.elementFromPoint(br.left + br.width / 2, br.top + br.height / 2)
      // 无穿透：面板外取点应命中遮罩通道（原位 fixed 会被陷阱卡片困住，遮罩无法铺满视口）。
      // UA 的 document.elementFromPoint 对 shadow host 内容返回宿主元素——宿主即遮罩拦截的证据
      const cornerHit = document.elementFromPoint(8, vh - 8)
      const cs = (el: Element) => getComputedStyle(el)
      const descEl = root.querySelector('[part="description"]')
      return {
        maskW: Math.round(mr.width),
        maskH: Math.round(mr.height),
        maskX: Math.round(mr.left),
        maskY: Math.round(mr.top),
        panelVisible: pr.width > 100 && pr.height > 60 && pr.left >= 0 && pr.top >= 0 && pr.bottom <= vh + 1,
        strongText: strongInHost?.textContent ?? '',
        titleAssigned,
        descVisible: descEl != null && !descEl.hasAttribute('hidden') && descEl.getBoundingClientRect().height > 0,
        btnHitIsButton: btnHit === footerBtn || footerBtn.contains(btnHit),
        cornerHitIsMask: cornerHit === host || cornerHit === mask,
        maskBg: cs(mask).backgroundColor,
        panelBg: cs(panel).backgroundColor,
        strongColor: strongInHost ? cs(strongInHost).color : '',
        hostDirection: host.style.direction || cs(host).direction,
      }
    },
    { sel: tag, portalSel },
  )
  const vw = await page.evaluate(() => window.innerWidth)
  const vh = await page.evaluate(() => window.innerHeight)
  expect(r.maskX, '遮罩贴视口左缘').toBeLessThanOrEqual(1)
  expect(r.maskY, '遮罩贴视口上缘').toBeLessThanOrEqual(1)
  expect(r.maskW, '遮罩铺满视口宽').toBe(vw)
  expect(r.maskH, '遮罩铺满视口高').toBe(vh)
  expect(r.panelVisible, '面板完整可见且在视口内').toBe(true)
  expect(r.strongText, '默认插槽文字桥接进宿主').toBe('加粗重点')
  expect(r.titleAssigned, 'title 命名插槽分配命中').toContain('portal 标题')
  if (tag === 'oas-modal') {
    expect(r.descVisible, 'description 插槽可见（slot 判定驱动 hidden 解除）').toBe(true)
  }
  expect(r.btnHitIsButton, 'footer 插槽按钮 elementFromPoint 真实命中').toBe(true)
  expect(r.cornerHitIsMask, '视口角落命中遮罩（无穿透、无困于卡片）').toBe(true)
  expect(r.maskBg, '遮罩背景非透明').not.toBe('rgba(0, 0, 0, 0)')
  expect(r.panelBg, '面板背景非透明').not.toBe('rgba(0, 0, 0, 0)')
  return r
}

test('modal append-to=body：fixed 陷阱卡片内遮罩满屏、插槽可见可点、关闭还原后再次打开正常', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-modal')
  await setup(page, 'oas-modal')
  await openAndAssert(page, 'oas-modal')
  // 插槽按钮真实可点（真点击链 + window 计数）
  await page.evaluate(() => {
    ;(window as unknown as { __slotClicks?: number }).__slotClicks = 0
    document.querySelector('#slot-footer-btn')?.addEventListener('click', () => {
      ;(window as unknown as { __slotClicks?: number }).__slotClicks!++
    })
  })
  const pt = await page.evaluate(() => {
    const b = document.querySelector('#slot-footer-btn')!
    const r = b.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })
  await page.mouse.click(pt.x, pt.y)
  expect(await page.evaluate(() => (window as unknown as { __slotClicks?: number }).__slotClicks)).toBe(1)
  // 关闭：portal 宿主回收、面板回组件 shadow
  await page.evaluate(() => document.querySelector('#portal-target-comp')!.removeAttribute('visible'))
  await page.waitForFunction(
    ({ sel }) => {
      const comp = document.querySelector(sel)
      return ![...document.querySelectorAll('.oas-portal-modal')].some(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
      )
    },
    { sel: '#portal-target-comp' },
    { timeout: 5000 },
  )
  const restored = await page.evaluate(
    () => document.querySelector<HTMLElement>('#portal-target-comp')!.shadowRoot!.querySelector('.dialog') != null,
  )
  expect(restored, '关闭后面板还原组件 shadow').toBe(true)
  // 原位置再次打开正常
  await openAndAssert(page, 'oas-modal')
})

test('modal append-to=body：暗色主题下几何/插槽/命中与可读性同样成立', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-modal')
  await setup(page, 'oas-modal')
  await page.evaluate(() => document.documentElement.classList.add('dark'))
  const r = await openAndAssert(page, 'oas-modal')
  // 暗色可读性粗判：插槽文字色与面板背景色不同（丢字/同色不可读回归）
  expect(r.strongColor, '暗色下插槽文字色非空').not.toBe('')
  expect(r.strongColor).not.toBe(r.panelBg)
})

test('drawer append-to=body：fixed 陷阱卡片内遮罩满屏、插槽可见可点、关闭还原后再次打开正常', async ({ page }) => {
  await page.goto('/components/drawer.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-drawer')
  await setup(page, 'oas-drawer')
  await openAndAssert(page, 'oas-drawer')
  const pt = await page.evaluate(() => {
    const b = document.querySelector('#slot-footer-btn')!
    const r = b.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })
  await page.mouse.click(pt.x, pt.y)
  // 插槽按钮真实点击计数（对齐 modal 用例的 __slotClicks 断言）
  await page.evaluate(() => {
    ;(window as unknown as { __slotClicksDrawer?: number }).__slotClicksDrawer = 0
    document.querySelector('#slot-footer-btn')?.addEventListener('click', () => {
      ;(window as unknown as { __slotClicksDrawer?: number }).__slotClicksDrawer!++
    })
  })
  const pt2 = await page.evaluate(() => {
    const b = document.querySelector('#slot-footer-btn')!
    const r = b.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })
  await page.mouse.click(pt2.x, pt2.y)
  expect(
    await page.evaluate(() => (window as unknown as { __slotClicksDrawer?: number }).__slotClicksDrawer),
    'drawer 插槽按钮真实点击可达（事件写回计数）',
  ).toBe(1)
  // 关闭还原
  await page.evaluate(() => document.querySelector('#portal-target-comp')!.removeAttribute('visible'))
  await page.waitForFunction(
    ({ sel }) => {
      const comp = document.querySelector(sel)
      return ![...document.querySelectorAll('.oas-portal-drawer')].some(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
      )
    },
    { sel: '#portal-target-comp' },
    { timeout: 5000 },
  )
  const restored = await page.evaluate(
    () => document.querySelector<HTMLElement>('#portal-target-comp')!.shadowRoot!.querySelector('.panel') != null,
  )
  expect(restored, '关闭后面板还原组件 shadow').toBe(true)
  await openAndAssert(page, 'oas-drawer')
})

test('drawer append-to=body：暗色主题下几何/插槽/命中与可读性同样成立', async ({ page }) => {
  await page.goto('/components/drawer.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-drawer')
  await setup(page, 'oas-drawer')
  await page.evaluate(() => document.documentElement.classList.add('dark'))
  const r = await openAndAssert(page, 'oas-drawer')
  expect(r.strongColor, '暗色下插槽文字色非空').not.toBe('')
  expect(r.strongColor).not.toBe(r.panelBg)
})

// —— C-1：内部下拉不得引发遮罩自抬（宿主 update 期间层级稳定） ——

/** append-to modal 内嵌 select：打开下拉 → 宿主 update → 下拉仍在遮罩之上且可点写回、z 不膨胀 */
async function innerSelectStaysAbove(page: import('@playwright/test').Page, tag: string): Promise<void> {
  // demo 页无 select 元素（up 等的是 DOM 元素）——等全量组件注册完成
  await page.waitForFunction(() => customElements.get('oas-select') != null, null, { timeout: 15000 })
  const portalSel = tag === 'oas-modal' ? '.oas-portal-modal' : '.oas-portal-drawer'
  const panelPart = tag === 'oas-modal' ? '[part="dialog"]' : '[part="panel"]'
  await page.evaluate(
    ({ tag }) => {
      const comp = document.createElement(tag)
      comp.id = 'portal-select-comp'
      comp.setAttribute('append-to', 'body')
      comp.innerHTML = `<oas-select id="portal-inner-select"><oas-option value="a">选项甲</oas-option><oas-option value="b">选项乙</oas-option></oas-select>`
      document.body.appendChild(comp)
      comp.setAttribute('visible', '')
    },
    { tag },
  )
  await page.waitForFunction(
    ({ portalSel }) => document.querySelectorAll(portalSel).length > 0,
    { portalSel },
    { timeout: 5000 },
  )
  // 打开内嵌 select 下拉
  await page.evaluate(() => {
    const host = document.querySelector('#portal-inner-select') as HTMLElement
    ;(host.shadowRoot!.querySelector('[part="trigger"]') as HTMLElement)?.click()
  })
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-select').length > 0, null, {
    timeout: 5000,
  })
  await page.waitForFunction(
    ({ portalSel }) => {
      const sh = document.querySelector('.oas-portal-select') as HTMLElement
      const item = sh?.shadowRoot?.querySelector('[part="option"]')
      return item != null && item.getBoundingClientRect().height > 0
    },
    { portalSel },
    { timeout: 5000 },
  )
  const read = () =>
    page.evaluate(
      ({ portalSel, panelPart }) => {
        const comp = document.querySelector('#portal-select-comp')!
        const mh = [...document.querySelectorAll<HTMLElement>(portalSel)].find(
          (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
        )!
        const panel = mh.shadowRoot!.querySelector(panelPart)!
        const sh = document.querySelector<HTMLElement>('.oas-portal-select')!
        const dz = Number.parseInt(getComputedStyle(panel).zIndex, 10)
        const sz = Number.parseInt(getComputedStyle(sh).zIndex, 10)
        const item = sh.shadowRoot!.querySelector('[part="option"]')!
        const ir = item.getBoundingClientRect()
        const hit = document.elementFromPoint(ir.left + ir.width / 2, ir.top + ir.height / 2)
        // UA 的 document.elementFromPoint 对 shadow host 内容返回宿主元素——宿主被命中即
        // 选项拦截了点击（真实事件路由对 pointer-events:none 宿主穿透到 shadow 子树）
        const mz = Number.parseInt(getComputedStyle(mh).zIndex, 10)
        return { dz, sz, mz, dropAbove: sz > dz, optHit: hit === item || item.contains(hit) || hit === sh }
      },
      { portalSel, panelPart },
    )
  const first = await read()
  expect(first.dropAbove, '下拉宿主层级高于面板（modal 未自抬盖住自家下拉）').toBe(true)
  expect(first.optHit, '下拉选项 elementFromPoint 命中').toBe(true)
  // 触发宿主 update（属性变化 → update → applyZ 同步落 z）：双 rAF 等渲染帧后采样
  await page.evaluate(async () => {
    document.querySelector('#portal-select-comp')!.setAttribute('ok-text', '改文案')
    document.querySelector('#portal-select-comp')!.setAttribute('title', '标题变更')
    await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)))
  })
  const second = await read()
  expect(second.dz, '宿主 update 后面板 z 不膨胀').toBe(first.dz)
  expect(second.dropAbove, 'update 后下拉仍在面板之上').toBe(true)
  expect(second.optHit, 'update 后下拉仍可点').toBe(true)
  // 真实点击选项写回
  await page.evaluate(() => {
    ;(window as unknown as { __selChanges?: number }).__selChanges = 0
    document.querySelector('#portal-inner-select')?.addEventListener('oas-change', () => {
      ;(window as unknown as { __selChanges?: number }).__selChanges!++
    })
  })
  const optPt = await page.evaluate(() => {
    const sh = document.querySelector('.oas-portal-select') as HTMLElement
    const item = sh.shadowRoot!.querySelector('[part="option"]')!
    const r = item.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })
  await page.mouse.click(optPt.x, optPt.y)
  expect(await page.evaluate(() => (window as unknown as { __selChanges?: number }).__selChanges)).toBe(1)
}

test('modal append-to=body：内嵌 select 下拉展开后宿主 update 不自抬遮罩、下拉可点写回', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-modal')
  await innerSelectStaysAbove(page, 'oas-modal')
})

test('drawer append-to=body：内嵌 select 下拉展开后宿主 update 不自抬遮罩、下拉可点写回', async ({ page }) => {
  await page.goto('/components/drawer.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-drawer')
  await innerSelectStaysAbove(page, 'oas-drawer')
})

// —— I-1：关闭过渡在 portal 内播完（同帧拆会面板瞬消） ——

test('modal append-to=body：关闭动画中段面板仍处过渡中间值，动画结束后宿主回收', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-modal')
  await setup(page, 'oas-modal')
  await openAndAssert(page, 'oas-modal')
  const mid = await page.evaluate(async () => {
    const comp = document.querySelector('#portal-target-comp')!
    comp.removeAttribute('visible')
    await new Promise((r) => setTimeout(r, 60))
    const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
    )
    if (!host) return { hostGone: true as const }
    const dialog = host.shadowRoot!.querySelector('[part="dialog"]')!
    const cs = getComputedStyle(dialog)
    return { hostGone: false as const, opacity: Number(cs.opacity) }
  })
  expect(mid.hostGone, '关闭动画中 portal 未被同帧拆').toBe(false)
  expect(mid.opacity, '60ms 时面板 opacity 处于过渡中间值（非终态瞬消）').toBeGreaterThan(0.05)
  expect(mid.opacity).toBeLessThan(0.95)
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-modal').length === 0, null, { timeout: 5000 })
})

test('drawer append-to=body：关闭滑出动画中段面板仍在过渡途中，动画结束后宿主回收', async ({ page }) => {
  await page.goto('/components/drawer.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-drawer')
  await setup(page, 'oas-drawer')
  await openAndAssert(page, 'oas-drawer')
  const vw = await page.evaluate(() => window.innerWidth)
  const mid = await page.evaluate(async () => {
    const comp = document.querySelector('#portal-target-comp')!
    comp.removeAttribute('visible')
    await new Promise((r) => setTimeout(r, 60))
    const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-drawer')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
    )
    if (!host) return { hostGone: true as const }
    const panel = host.shadowRoot!.querySelector('[part="panel"]')!
    const tf = getComputedStyle(panel).transform
    const e = tf === 'none' ? 0 : new DOMMatrix(tf).e
    return { hostGone: false as const, tx: e }
  })
  expect(mid.hostGone, '关闭动画中 portal 未被同帧拆').toBe(false)
  // 滑出已启动（离开打开位）且未瞬间到达关闭位（视口外）——过渡中途的精确边界
  expect(mid.tx, '60ms 时滑出已启动（位移离开打开位 0）').not.toBe(0)
  expect(mid.tx, '未瞬间跳到关闭位（视口外）').toBeLessThan(vw - 1)
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-drawer').length === 0, null, {
    timeout: 5000,
  })
})

// —— I-2：portal 态焦点陷阱不漏出 body、Esc 归还触发器 ——

/** 焦点是否落在浮层可达区域（宿主 light 按钮 / 宿主自身 / 组件元素——宿主重定向目标） */
const WITHIN_REACH = (compSel: string) =>
  `(function(ae) {
    if (!ae || ae === document.body) return false
    const comp = document.querySelector('${compSel}')
    const host = [...document.querySelectorAll('.oas-portal-modal, .oas-portal-drawer')].find(
      (h) => h.__overlayPortalOwner === comp,
    )
    return ae === host || ae === comp || (host != null && host.contains(ae)) || (comp != null && comp.contains(ae))
  })(document.activeElement)`

test('modal no-footer + append-to=body：Tab 循环不出 body、Esc 归还触发器', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-modal')
  await page.evaluate(() => {
    const trigger = document.createElement('button')
    trigger.id = 'portal-focus-trigger'
    trigger.textContent = '打开'
    document.body.appendChild(trigger)
    const comp = document.createElement('oas-modal')
    comp.id = 'portal-focus-comp'
    comp.setAttribute('append-to', 'body')
    comp.setAttribute('no-footer', '')
    comp.innerHTML = `<button id="slot-fa">插槽甲</button><button id="slot-fb">插槽乙</button>`
    document.body.appendChild(comp)
    trigger.addEventListener('click', () => comp.setAttribute('visible', ''))
    // 焦点链经 JS 建立（聚焦触发器后打开）——后续 Tab/Esc 走真实键盘
    trigger.focus()
    comp.setAttribute('visible', '')
  })
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-modal').length > 0, null, {
    timeout: 5000,
  })
  // 连续 Tab 走完一圈（✕ → 插槽甲 → 插槽乙 → 回 ✕），任何一步焦点都不得漏出可达区域
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('Tab')
    const within = await page.evaluate(WITHIN_REACH('#portal-focus-comp'))
    expect(within, `第 ${i + 1} 次 Tab 后焦点仍在浮层可达区域`).toBe(true)
  }
  await page.keyboard.press('Escape')
  await page.waitForFunction(
    ({ sel }) => !document.querySelector(sel)?.hasAttribute('visible'),
    { sel: '#portal-focus-comp' },
    { timeout: 5000 },
  )
  expect(await page.evaluate(() => document.activeElement?.id), 'Esc 关闭后焦点归还触发器').toBe('portal-focus-trigger')
})

test('drawer 自定义 slot=footer + append-to=body：Tab 循环不出 body、Esc 归还触发器', async ({ page }) => {
  await page.goto('/components/drawer.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-drawer')
  await page.evaluate(() => {
    const trigger = document.createElement('button')
    trigger.id = 'portal-focus-trigger'
    trigger.textContent = '打开抽屉'
    document.body.appendChild(trigger)
    const comp = document.createElement('oas-drawer')
    comp.id = 'portal-focus-comp'
    comp.setAttribute('append-to', 'body')
    comp.innerHTML = `<div slot="footer"><button id="slot-fa">插槽甲</button><button id="slot-fb">插槽乙</button></div>`
    document.body.appendChild(comp)
    trigger.addEventListener('click', () => comp.setAttribute('visible', ''))
    // 焦点链经 JS 建立（聚焦触发器后打开）——后续 Tab/Esc 走真实键盘
    trigger.focus()
    comp.setAttribute('visible', '')
  })
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-drawer').length > 0, null, {
    timeout: 5000,
  })
  await page.waitForFunction(
    () => {
      const comp = document.querySelector('#portal-focus-comp')
      const host = [...document.querySelectorAll('.oas-portal-drawer')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
      )
      const panel = host?.shadowRoot?.querySelector('[part="panel"]')
      return panel != null && getComputedStyle(panel).transform === 'none'
    },
    null,
    { timeout: 5000 },
  )
  // Tab 一圈 + Shift+Tab 反向一圈：插槽按钮在圈内、焦点不漏出可达区域
  const aeDesc = () =>
    page.evaluate(() => {
      const ae = document.activeElement as Element | null
      return `${ae?.id || ae?.tagName}.${(ae as HTMLElement | null)?.className?.toString?.().slice(0, 30) ?? ''}`
    })
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('Tab')
    const within = await page.evaluate(WITHIN_REACH('#portal-focus-comp'))
    expect(within, `第 ${i + 1} 次 Tab 后焦点仍在浮层可达区域（实际：${await aeDesc()}）`).toBe(true)
  }
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('Shift+Tab')
    const within = await page.evaluate(WITHIN_REACH('#portal-focus-comp'))
    expect(within, `第 ${i + 1} 次 Shift+Tab 后焦点仍在浮层可达区域（实际：${await aeDesc()}）`).toBe(true)
  }
  await page.keyboard.press('Escape')
  await page.waitForFunction(
    ({ sel }) => !document.querySelector(sel)?.hasAttribute('visible'),
    { sel: '#portal-focus-comp' },
    { timeout: 5000 },
  )
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-drawer').length === 0, null, {
    timeout: 5000,
  })
  expect(await page.evaluate(() => document.activeElement?.id), 'Esc 关闭后焦点归还触发器').toBe('portal-focus-trigger')
})
