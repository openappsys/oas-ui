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
      // 固定 600ms 关闭过渡：60ms 中间帧采样在高负载下也能确定落在过渡途中（默认 180ms 窗口过窄），
      // 组件 animFallbackMs 按 computed transition-duration 自动延长兜底
      comp.style.setProperty('--oas-transition-base', '600ms')
      comp.innerHTML = content
      card.appendChild(comp)
      document.body.prepend(card)
    },
    { tag, content: RICH_CONTENT },
  )
}

/**
 * 断言 portal 宿主内的面板 computed transition-duration 已吃到 --oas-transition-base: 600ms
 * （组件宿主上的变量经 portal forwardVars 穿透进宿主；否则 600ms 只是空设）。
 */
async function assertPortalSlowTransition(
  page: import('@playwright/test').Page,
  portalSel: string,
  panelPart: string,
  compId: string,
): Promise<void> {
  const r = await page.evaluate(
    ({ portalSel, panelPart, compId }) => {
      const comp = document.getElementById(compId)
      const host = [...document.querySelectorAll<HTMLElement>(portalSel)].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
      )
      const panel = host?.shadowRoot?.querySelector<HTMLElement>(panelPart)
      if (!panel) return { found: false, durations: [] as string[] }
      const raw = getComputedStyle(panel).transitionDuration
      return { found: true, durations: raw.split(',').map((s) => s.trim()) }
    },
    { portalSel, panelPart, compId },
  )
  expect(r.found, 'portal 宿主内面板存在（变量穿透校验前提）').toBe(true)
  expect(
    r.durations.filter((d) => d !== '0s'),
    '面板 computed transition-duration 含 0.6s（--oas-transition-base 穿透 portal 宿主）',
  ).toContain('0.6s')
  expect(
    r.durations.filter((d) => d !== '0s').every((d) => d === '0.6s'),
    '面板所有非零 transition-duration 均为 0.6s',
  ).toBe(true)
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
  // 固定非减弱动画：60ms 过渡中间值断言依赖非 reduce 过渡（防 Linux headless Firefox 默认 reduce 瞬拆宿主）
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-modal')
  await setup(page, 'oas-modal')
  await openAndAssert(page, 'oas-modal')
  await assertPortalSlowTransition(page, '.oas-portal-modal', '[part="dialog"]', 'portal-target-comp')
  const mid = await page.evaluate(async () => {
    const comp = document.querySelector('#portal-target-comp')!
    comp.removeAttribute('visible')
    // 高负载 runner 下「关闭类名写入 → 样式刷新 → 过渡首帧」可能晚于固定 60ms 采样点
    // （采样到尚未启动的 opacity=1）：rAF 步进轮询至过渡真实启动（opacity 离开 1 且低于
    // 600ms 过渡的 60ms 理论位置 0.9）再取中段值；轮询期间宿主若被同帧拆除立即返回
    const raf = () => new Promise<void>((r) => requestAnimationFrame(() => r()))
    const deadline = performance.now() + 3000
    while (performance.now() < deadline) {
      await raf()
      const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
      )
      if (!host) return { hostGone: true as const }
      const dialog = host.shadowRoot!.querySelector('[part="dialog"]')!
      const opacity = Number(getComputedStyle(dialog).opacity)
      if (opacity <= 0.9) return { hostGone: false as const, opacity }
    }
    // 过渡迟迟未启动：按原样返回当前值，中段断言按真实失败签名（opacity=1）暴露
    return { hostGone: false as const, opacity: 1 }
  })
  expect(mid.hostGone, '关闭动画中 portal 未被同帧拆').toBe(false)
  expect(mid.opacity, '60ms 时面板 opacity 处于过渡中间值（非终态瞬消）').toBeGreaterThan(0.05)
  expect(mid.opacity).toBeLessThan(0.95)
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-modal').length === 0, null, { timeout: 5000 })
})

test('drawer append-to=body：关闭滑出动画中段面板仍在过渡途中，动画结束后宿主回收', async ({ page }) => {
  // 固定非减弱动画：60ms 滑出中间值断言依赖非 reduce 过渡（防 Linux headless Firefox 默认 reduce 瞬拆宿主）
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/components/drawer.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-drawer')
  await setup(page, 'oas-drawer')
  await openAndAssert(page, 'oas-drawer')
  await assertPortalSlowTransition(page, '.oas-portal-drawer', '[part="panel"]', 'portal-target-comp')
  const vw = await page.evaluate(() => window.innerWidth)
  const mid = await page.evaluate(async () => {
    const comp = document.querySelector('#portal-target-comp')!
    comp.removeAttribute('visible')
    // 同 modal 中段采样：高负载下固定 60ms 采样可能落在过渡首帧样式刷新之前（位移仍为 0），
    // rAF 步进轮询至滑出真实启动（|tx| 离开打开位 4px 以上）再取途中值；宿主同帧拆除立即返回
    const raf = () => new Promise<void>((r) => requestAnimationFrame(() => r()))
    const deadline = performance.now() + 3000
    while (performance.now() < deadline) {
      await raf()
      const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-drawer')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
      )
      if (!host) return { hostGone: true as const }
      const panel = host.shadowRoot!.querySelector('[part="panel"]')!
      const tf = getComputedStyle(panel).transform
      const e = tf === 'none' ? 0 : new DOMMatrix(tf).e
      if (Math.abs(e) >= 4) return { hostGone: false as const, tx: e }
    }
    // 滑出迟迟未启动：按原样返回打开位，途中断言按真实失败签名（tx=0）暴露
    return { hostGone: false as const, tx: 0 }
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

// —— I-1：打开态带命名插槽直接 remove()——断连 slotchange → update() 重入 onOpenStart()
//    曾永久锁死页面滚动（重入重新 lockBodyScroll/pushStack/pushEscapeLayer 且无人释放） ——

test('drawer 打开态（命名插槽）直接 remove()：body 不被断连重入锁死、无孤儿宿主、重开层级不膨胀', async ({ page }) => {
  await page.goto('/components/drawer.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-drawer')
  await page.evaluate(() => {
    const comp = document.createElement('oas-drawer')
    comp.id = 'i1-remove-comp'
    comp.setAttribute('append-to', 'body')
    comp.setAttribute('visible', '')
    comp.innerHTML = `<p>正文</p><span slot="title">标题</span><div slot="footer">底栏</div>`
    document.body.appendChild(comp)
  })
  await page.waitForFunction(
    () => {
      const comp = document.querySelector('#i1-remove-comp')
      const host = [...document.querySelectorAll('.oas-portal-drawer')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
      )
      const panel = host?.shadowRoot?.querySelector('[part="panel"]')
      return panel != null && getComputedStyle(panel).transform === 'none'
    },
    null,
    { timeout: 5000 },
  )
  const zBefore = await page.evaluate(() => {
    const comp = document.querySelector('#i1-remove-comp')
    const host = [...document.querySelectorAll('.oas-portal-drawer')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
    )!
    return host.shadowRoot!.querySelector<HTMLElement>('.mask')!.style.zIndex
  })
  expect(await page.evaluate(() => document.body.style.overflow), '打开态滚动锁已建立（基线）').toBe('hidden')
  // 打开稳定后直接 remove()
  await page.evaluate(() => document.querySelector('#i1-remove-comp')!.remove())
  // 微任务（slotchange → update 断连重入）+ 宏任务后：滚动必须已解锁（曾永久 hidden）
  await page.waitForFunction(() => document.body.style.overflow === '', null, { timeout: 5000 })
  expect(await page.evaluate(() => document.querySelectorAll('.oas-portal-drawer').length), '无孤儿 portal 宿主').toBe(
    0,
  )
  // 后续新开 drawer 层级不膨胀（幽灵栈已随断连清空：z 档位与移除前一致）
  await page.evaluate(() => {
    const comp = document.createElement('oas-drawer')
    comp.id = 'i1-fresh-comp'
    comp.setAttribute('append-to', 'body')
    comp.setAttribute('visible', '')
    comp.innerHTML = '<p>新抽屉</p>'
    document.body.appendChild(comp)
  })
  await page.waitForFunction(
    () => {
      const comp = document.querySelector('#i1-fresh-comp')
      const host = [...document.querySelectorAll('.oas-portal-drawer')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
      )
      const panel = host?.shadowRoot?.querySelector('[part="panel"]')
      return panel != null && getComputedStyle(panel).transform === 'none'
    },
    null,
    { timeout: 5000 },
  )
  const zAfter = await page.evaluate(() => {
    const comp = document.querySelector('#i1-fresh-comp')
    const host = [...document.querySelectorAll('.oas-portal-drawer')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
    )!
    return host.shadowRoot!.querySelector<HTMLElement>('.mask')!.style.zIndex
  })
  expect(zAfter, '幽灵出栈：新开 drawer z 档位不膨胀').toBe(zBefore)
  // 新抽屉关闭后滚动解锁（无幽灵滚动锁/Esc 层残留）
  await page.evaluate(() => document.querySelector('#i1-fresh-comp')!.removeAttribute('visible'))
  await page.waitForFunction(() => document.body.style.overflow === '', null, { timeout: 5000 })
  // 重连被移除的抽屉（visible 属性仍在）：正常走完整打开路径（重新加锁/桥接），关闭后解锁
  await page.evaluate(() => {
    const comp = document.createElement('oas-drawer')
    comp.id = 'i1-reconnect-comp'
    comp.setAttribute('append-to', 'body')
    comp.setAttribute('visible', '')
    comp.innerHTML = `<p>正文</p><span slot="title">标题</span><div slot="footer">底栏</div>`
    document.body.appendChild(comp)
  })
  await page.waitForFunction(
    () => {
      const comp = document.querySelector('#i1-reconnect-comp')
      const host = [...document.querySelectorAll('.oas-portal-drawer')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
      )
      const panel = host?.shadowRoot?.querySelector('[part="panel"]')
      return panel != null && getComputedStyle(panel).transform === 'none'
    },
    null,
    { timeout: 5000 },
  )
  expect(await page.evaluate(() => document.body.style.overflow), '重连后正常打开并加锁').toBe('hidden')
  await page.evaluate(() => document.querySelector('#i1-reconnect-comp')!.removeAttribute('visible'))
  await page.waitForFunction(() => document.body.style.overflow === '', null, { timeout: 5000 })
  expect(await page.evaluate(() => document.querySelectorAll('.oas-portal-drawer').length), '关闭后无残留宿主').toBe(0)
})

// —— M-1：关闭动画中途 remove() 再重连（无 visible）——closing 曾恒 true，
//    命令式 dispose（isNeverOpenedOrClosed 判定 closing）永久等待永不到来的 oas-closed ——

test('modal 关闭动画中途 remove() 再重连：closing 复位、命令式销毁判定恢复', async ({ page }) => {
  // 固定非减弱动画：关闭淡出已启动的中间帧采样依赖非 reduce 过渡（防 Linux headless Firefox 默认 reduce 跳过中间帧）
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-modal')
  await page.evaluate(() => {
    const comp = document.createElement('oas-modal')
    comp.id = 'm1-modal-comp'
    // 600ms 过渡：关闭淡出已启动的中间帧采样窗口放宽（高负载下 180ms 内可能尚未起帧）
    comp.style.setProperty('--oas-transition-base', '600ms')
    const p = document.createElement('p')
    p.textContent = '正文'
    comp.appendChild(p)
    document.body.appendChild(comp)
    comp.setAttribute('visible', '')
    ;(window as unknown as { __m1modal?: Element }).__m1modal = comp
  })
  await page.waitForFunction(
    () => (window as unknown as { __m1modal?: { opened?: boolean } }).__m1modal?.opened === true,
    null,
    { timeout: 5000 },
  )
  await assertPortalSlowTransition(page, '.oas-portal-modal', '[part="dialog"]', 'm1-modal-comp')
  await page.evaluate(() => (window as unknown as { __m1modal: HTMLElement }).__m1modal!.removeAttribute('visible'))
  // 等关闭淡出过渡已启动（确定性「动画中途」，替代固定 waitForTimeout）再移除
  // （默认 portal 态下面板在所属 portal 宿主 shadow 内，双位置解析）
  await page.waitForFunction(
    () => {
      const comp = (window as unknown as { __m1modal?: HTMLElement }).__m1modal
      const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
      )
      const dlg = (host?.shadowRoot ?? comp?.shadowRoot)?.querySelector('[part="dialog"]')
      return dlg != null && Number(getComputedStyle(dlg).opacity) < 0.99
    },
    null,
    { timeout: 5000 },
  )
  await page.evaluate(() => (window as unknown as { __m1modal: HTMLElement }).__m1modal!.remove())
  // 断连清理同步完成；两帧真实时间推进后重连（无 visible）
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  await page.evaluate(() => document.body.appendChild((window as unknown as { __m1modal: HTMLElement }).__m1modal!))
  const state = await page.evaluate(() => {
    const el = (
      window as unknown as {
        __m1modal?: HTMLElement & { opened?: boolean; closing?: boolean }
      }
    ).__m1modal!
    return { closing: el.closing, disposable: !el.hasAttribute('visible') && !el.opened && !el.closing }
  })
  expect(state.closing, '重连后 closing 复位（曾恒 true 致 dispose 永久等待）').toBe(false)
  expect(state.disposable, '命令式销毁判定（isNeverOpenedOrClosed 同口径）恢复「已完全关闭」').toBe(true)
})

test('drawer 关闭动画中途 remove() 再重连：closing 复位、命令式销毁判定恢复', async ({ page }) => {
  // 固定非减弱动画：关闭滑出已启动的中间帧采样依赖非 reduce 过渡（防 Linux headless Firefox 默认 reduce 跳过中间帧）
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/components/drawer.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-drawer')
  await page.evaluate(() => {
    const comp = document.createElement('oas-drawer')
    comp.id = 'm1-drawer-comp'
    // 600ms 过渡：关闭滑出已启动的中间帧采样窗口放宽（高负载下 180ms 内可能尚未起帧）
    comp.style.setProperty('--oas-transition-base', '600ms')
    const p = document.createElement('p')
    p.textContent = '正文'
    comp.appendChild(p)
    document.body.appendChild(comp)
    comp.setAttribute('visible', '')
    ;(window as unknown as { __m1drawer?: Element }).__m1drawer = comp
  })
  await page.waitForFunction(
    () => (window as unknown as { __m1drawer?: { opened?: boolean } }).__m1drawer?.opened === true,
    null,
    { timeout: 5000 },
  )
  await assertPortalSlowTransition(page, '.oas-portal-drawer', '[part="panel"]', 'm1-drawer-comp')
  await page.evaluate(() => (window as unknown as { __m1drawer: HTMLElement }).__m1drawer!.removeAttribute('visible'))
  // 等关闭滑出过渡已启动（确定性「动画中途」，替代固定 waitForTimeout）再移除
  // （默认 portal 态下面板在所属 portal 宿主 shadow 内，双位置解析）
  await page.waitForFunction(
    () => {
      const comp = (window as unknown as { __m1drawer?: HTMLElement }).__m1drawer
      const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-drawer')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
      )
      const panel = (host?.shadowRoot ?? comp?.shadowRoot)?.querySelector('[part="panel"]')
      return panel != null && getComputedStyle(panel).transform !== 'none'
    },
    null,
    { timeout: 5000 },
  )
  await page.evaluate(() => (window as unknown as { __m1drawer: HTMLElement }).__m1drawer!.remove())
  // 断连清理同步完成；两帧真实时间推进后重连（无 visible）
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  await page.evaluate(() => document.body.appendChild((window as unknown as { __m1drawer: HTMLElement }).__m1drawer!))
  const state = await page.evaluate(() => {
    const el = (
      window as unknown as {
        __m1drawer?: HTMLElement & { opened?: boolean; closing?: boolean }
      }
    ).__m1drawer!
    return { closing: el.closing, disposable: !el.hasAttribute('visible') && !el.opened && !el.closing }
  })
  expect(state.closing, '重连后 closing 复位（曾恒 true 致 dispose 永久等待）').toBe(false)
  expect(state.disposable, '命令式销毁判定（isNeverOpenedOrClosed 同口径）恢复「已完全关闭」').toBe(true)
})

// —— M-3：焦点陷阱圈首末位为嵌套自定义元素（oas-button / oas-input 内层控件）——
//    collectFocusables 穿透 shadow 收集内层原生控件作圈首末，而 resolveActive 曾返回外层
//    宿主（或 inline 模式返回 null），active === last 不成立 → Tab/Shift+Tab 漏出 body ——

/** 聚焦嵌套自定义元素的内层原生控件（真实浏览器 document.activeElement 重定向为宿主） */
const focusNestedControl = (p: import('@playwright/test').Page, winKey: string, innerSel: string): Promise<void> =>
  p.evaluate(
    ({ winKey, innerSel }) => {
      const wrap = (window as unknown as Record<string, HTMLElement | undefined>)[winKey]!
      ;(wrap.shadowRoot!.querySelector(innerSel) as HTMLElement).focus()
    },
    { winKey, innerSel },
  )

test('drawer footer 插槽 oas-button 收尾：Tab/Shift+Tab 循环不出 body（append-to=body portal 模式）', async ({
  page,
}) => {
  await page.goto('/components/drawer.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-drawer')
  await page.waitForFunction(() => customElements.get('oas-button') != null, null, { timeout: 15000 })
  await page.evaluate(() => {
    const comp = document.createElement('oas-drawer')
    comp.id = 'm3-drawer-portal'
    comp.setAttribute('append-to', 'body')
    comp.setAttribute('visible', '')
    const p = document.createElement('p')
    p.textContent = '正文'
    comp.appendChild(p)
    const footer = document.createElement('div')
    footer.setAttribute('slot', 'footer')
    const btn = document.createElement('oas-button')
    btn.textContent = '确定'
    footer.appendChild(btn)
    comp.appendChild(footer)
    document.body.appendChild(comp)
    ;(window as unknown as { __m3drawerBtn?: Element }).__m3drawerBtn = btn
  })
  await page.waitForFunction(
    () => {
      const comp = document.querySelector('#m3-drawer-portal')
      const host = [...document.querySelectorAll('.oas-portal-drawer')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
      )
      const panel = host?.shadowRoot?.querySelector('[part="panel"]')
      return panel != null && getComputedStyle(panel).transform === 'none'
    },
    null,
    { timeout: 5000 },
  )
  await focusNestedControl(page, '__m3drawerBtn', 'button')
  expect(
    await page.evaluate(
      () => document.activeElement === (window as unknown as { __m3drawerBtn?: Element }).__m3drawerBtn,
    ),
    '焦点在嵌套 oas-button（宿主重定向）',
  ).toBe(true)
  // 圈末位 Tab：拦截回圈首 ✕（portal 宿主 shadow 内 → activeElement = portal 宿主 div），不漏出 body
  await page.keyboard.press('Tab')
  // 诊断（一次性）：宿主数量 / 焦点是否落在 comp 自有宿主上
  const probe = await page.evaluate(() => {
    const comp = document.querySelector('#m3-drawer-portal')
    const hosts = [...document.querySelectorAll<HTMLElement>('.oas-portal-drawer')]
    const owned = hosts.filter(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
    )
    return {
      count: hosts.length,
      ownedCount: owned.length,
      onOwnedHost: owned.includes(document.activeElement as HTMLElement),
    }
  })
  expect(probe.count, 'portal 宿主数量诊断').toBe(1)
  expect(probe.onOwnedHost, 'Tab 回圈首（portal 宿主持有焦点）').toBe(true)
  expect(await page.evaluate(WITHIN_REACH('#m3-drawer-portal')), '焦点不出可达区域').toBe(true)
  // Shift+Tab：回圈末（嵌套 oas-button 宿主）
  await page.keyboard.press('Shift+Tab')
  expect(
    await page.evaluate(
      () => document.activeElement === (window as unknown as { __m3drawerBtn?: Element }).__m3drawerBtn,
    ),
    'Shift+Tab 回嵌套圈末（oas-button 宿主）',
  ).toBe(true)
})

test('drawer footer 插槽 oas-button 收尾：Tab/Shift+Tab 循环不出 body（inline 模式）', async ({ page }) => {
  await page.goto('/components/drawer.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-drawer')
  await page.waitForFunction(() => customElements.get('oas-button') != null, null, { timeout: 15000 })
  await page.evaluate(() => {
    const comp = document.createElement('oas-drawer')
    comp.id = 'm3-drawer-inline'
    comp.setAttribute('portal', 'off')
    comp.setAttribute('visible', '')
    const p = document.createElement('p')
    p.textContent = '正文'
    comp.appendChild(p)
    const footer = document.createElement('div')
    footer.setAttribute('slot', 'footer')
    const btn = document.createElement('oas-button')
    btn.textContent = '确定'
    footer.appendChild(btn)
    comp.appendChild(footer)
    document.body.appendChild(comp)
    ;(window as unknown as { __m3inlineBtn?: Element }).__m3inlineBtn = btn
  })
  await page.waitForFunction(
    () => {
      const panel = document.querySelector('#m3-drawer-inline')?.shadowRoot?.querySelector('[part="panel"]')
      return panel != null && getComputedStyle(panel).transform === 'none'
    },
    null,
    { timeout: 5000 },
  )
  await focusNestedControl(page, '__m3inlineBtn', 'button')
  await page.keyboard.press('Tab')
  expect(
    await page.evaluate(() => document.activeElement === document.querySelector('#m3-drawer-inline')),
    'Tab 回圈首（✕ 在组件 shadow 内，焦点宿主重定向为组件元素）',
  ).toBe(true)
  expect(await page.evaluate(WITHIN_REACH('#m3-drawer-inline')), '焦点不出可达区域').toBe(true)
  await page.keyboard.press('Shift+Tab')
  expect(
    await page.evaluate(
      () => document.activeElement === (window as unknown as { __m3inlineBtn?: Element }).__m3inlineBtn,
    ),
    'Shift+Tab 回嵌套圈末（oas-button 宿主）',
  ).toBe(true)
})

test('modal no-footer 默认插槽 oas-input 收尾：Tab/Shift+Tab 循环不出 body（inline 模式）', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-modal')
  await page.waitForFunction(() => customElements.get('oas-input') != null, null, { timeout: 15000 })
  await page.evaluate(() => {
    const comp = document.createElement('oas-modal')
    comp.id = 'm3-modal-inline'
    comp.setAttribute('portal', 'off')
    comp.setAttribute('no-footer', '')
    const p = document.createElement('p')
    p.textContent = '正文'
    comp.appendChild(p)
    const input = document.createElement('oas-input')
    comp.appendChild(input)
    document.body.appendChild(comp)
    comp.setAttribute('visible', '')
    ;(window as unknown as { __m3modalInput?: Element }).__m3modalInput = input
  })
  await page.waitForFunction(
    () => document.querySelector('#m3-modal-inline')?.shadowRoot?.querySelector('[part="dialog"]') != null,
    null,
    { timeout: 5000 },
  )
  await focusNestedControl(page, '__m3modalInput', 'input')
  // 圈末位 Tab：拦截回圈首 ✕（组件 shadow 内 → activeElement = 组件元素），不漏出 body
  await page.keyboard.press('Tab')
  expect(
    await page.evaluate(() => document.activeElement === document.querySelector('#m3-modal-inline')),
    'Tab 回圈首（焦点宿主重定向为组件元素）',
  ).toBe(true)
  expect(await page.evaluate(WITHIN_REACH('#m3-modal-inline')), '焦点不出可达区域').toBe(true)
  await page.keyboard.press('Shift+Tab')
  expect(
    await page.evaluate(
      () => document.activeElement === (window as unknown as { __m3modalInput?: Element }).__m3modalInput,
    ),
    'Shift+Tab 回嵌套圈末（oas-input 宿主）',
  ).toBe(true)
})

// —— 动画监听治理：append-to=body 快速连续开关（可视带夹取态）——
// 动画被新一轮开关取代时旧监听/定时器必须立即清理：最终事件各一次、无重复 oas-closed、
// 无残留孤儿宿主、闭包不累积、关闭后夹取内联清零且焦点归还触发器。

/** 可控 visualViewport 桩（压缩可视带）：让 modal / drawer 进入可视带夹取态 */
const RAPID_VV_INIT = `
  const listeners = new Map()
  const viewport = {
    width: 800, height: 380, offsetLeft: 40, offsetTop: 120, scale: 1,
    addEventListener(type, fn) {
      let set = listeners.get(type)
      if (!set) listeners.set(type, (set = new Set()))
      set.add(fn)
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn)
    },
  }
  Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => viewport })
`

async function rapidToggleScenario(
  page: import('@playwright/test').Page,
  tag: 'oas-modal' | 'oas-drawer',
): Promise<void> {
  const portalSel = tag === 'oas-modal' ? '.oas-portal-modal' : '.oas-portal-drawer'
  const pagePath = tag === 'oas-modal' ? '/components/modal.html' : '/components/drawer.html'
  const consoleMsgs: string[] = []
  page.on('console', (msg) => {
    if (msg.type() !== 'error' && msg.type() !== 'warning') return
    if (/_ga_RXS142HBXF|Google Analytics|gtag/.test(msg.text())) return
    // firefox 引擎级 scroll-linked 提示（非组件告警）
    if (/scroll-linked positioning effect/i.test(msg.text())) return
    consoleMsgs.push(`${msg.type()}: ${msg.text()}`)
  })
  // 固定非减弱动画：快速开关间隔须短于开合过渡时长（不受宿主系统「关闭动画」偏好影响）
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.addInitScript(RAPID_VV_INIT)
  await page.goto(pagePath, { waitUntil: 'domcontentloaded' })
  await up(page, tag)

  await page.evaluate((htmlTag) => {
    const trigger = document.createElement('button')
    trigger.id = 'rapid-trigger'
    trigger.textContent = '切换浮层'
    document.body.appendChild(trigger)
    const comp = document.createElement(htmlTag)
    comp.id = 'rapid-comp'
    comp.setAttribute('append-to', 'body')
    comp.innerHTML = '<p>快速开关正文</p><span slot="title">快速开关</span>'
    document.body.appendChild(comp)
    const state = { opened: 0, closed: 0 }
    ;(window as unknown as { __rapidState?: typeof state }).__rapidState = state
    comp.addEventListener('oas-opened', () => state.opened++)
    comp.addEventListener('oas-closed', () => state.closed++)
    trigger.addEventListener('click', () => comp.setAttribute('visible', ''))
  }, tag)
  await up(page, '#rapid-comp')

  // 首次打开：等打开稳态，确认已在可视带压缩态写入夹取内联
  await page.evaluate(() => {
    const trigger = document.getElementById('rapid-trigger') as HTMLButtonElement
    trigger.focus()
    trigger.click()
  })
  await page.waitForFunction(
    ({ sel, compId }) => {
      const comp = document.getElementById(compId)
      const host = [...document.querySelectorAll<HTMLElement>(sel)].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
      )
      if (!host) return false
      const panel = host.shadowRoot?.querySelector('[part="dialog"], [part="panel"]') as HTMLElement | null
      return panel != null && getComputedStyle(panel).transform === 'none'
    },
    { sel: portalSel, compId: 'rapid-comp' },
    { timeout: 5000 },
  )
  const clamped = await page.evaluate((sel) => {
    const comp = document.getElementById('rapid-comp')
    const host = [...document.querySelectorAll<HTMLElement>(sel)].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
    )!
    const panel = (host.shadowRoot!.querySelector('[part="dialog"]') ??
      host.shadowRoot!.querySelector('[part="panel"]')) as HTMLElement
    return { top: panel.style.top, maxHeight: panel.style.maxHeight }
  }, portalSel)
  expect(clamped.top, '可视带压缩态下写入夹取定位内联').not.toBe('')
  expect(clamped.maxHeight, '可视带压缩态下写入夹取高度上限内联').not.toBe('')

  // 关闭首次打开的浮层并复位事件计数，再进入快速连续开关循环
  await page.evaluate(() => document.getElementById('rapid-comp')!.removeAttribute('visible'))
  await page.waitForFunction(
    () => (window as unknown as { __rapidState?: { closed: number } }).__rapidState?.closed === 1,
    null,
    { timeout: 5000 },
  )
  await page.evaluate(() => {
    const state = (window as unknown as { __rapidState: { opened: number; closed: number } }).__rapidState
    state.opened = 0
    state.closed = 0
  })

  // 快速连续点击开 → 关 ×3（同一任务内同步点击，远短于开合过渡时长，旧动画必然被下一轮取代）
  await page.evaluate(() => {
    const comp = document.getElementById('rapid-comp')!
    const trigger = document.getElementById('rapid-trigger') as HTMLButtonElement
    const closeBtn = (): HTMLButtonElement | null => {
      const hosts = [...document.querySelectorAll<HTMLElement>('.oas-portal-modal, .oas-portal-drawer')]
      const host = hosts.find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
      )
      return (
        host?.shadowRoot?.querySelector<HTMLButtonElement>('[part="close"]') ??
        comp.shadowRoot!.querySelector<HTMLButtonElement>('[part="close"]')
      )
    }
    for (let i = 0; i < 3; i++) {
      trigger.focus()
      trigger.click()
      const btn = closeBtn()
      if (!btn) throw new Error('close button not found in portal host')
      btn.click()
    }
    // 末次完整打开：打开动画正常播完（只此一次 oas-opened）
    trigger.focus()
    trigger.click()
  })
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __rapidState: { opened: number } }).__rapidState.opened), {
      timeout: 5000,
    })
    .toBe(1)
  // 末次关闭：走关闭按钮真实点击链（只此一次 oas-closed）
  await page.evaluate(() => {
    const comp = document.getElementById('rapid-comp')!
    const hosts = [...document.querySelectorAll<HTMLElement>('.oas-portal-modal, .oas-portal-drawer')]
    const host = hosts.find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
    )
    const btn =
      host?.shadowRoot?.querySelector<HTMLButtonElement>('[part="close"]') ??
      comp.shadowRoot!.querySelector<HTMLButtonElement>('[part="close"]')
    btn?.click()
  })
  await page.waitForFunction(
    () => (window as unknown as { __rapidState?: { closed: number } }).__rapidState?.closed === 1,
    null,
    { timeout: 5000 },
  )
  // 收尾稳定窗口：等两帧渲染后再抓重复/迟到事件
  await page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res))))
  const state = await page.evaluate(
    () => (window as unknown as { __rapidState: { opened: number; closed: number } }).__rapidState,
  )
  expect(state.opened, '快速开关后 oas-opened 仅末次一次').toBe(1)
  expect(state.closed, '快速开关后 oas-closed 无重复（仅末次一次）').toBe(1)
  await page.waitForFunction(
    (sel) => {
      const comp = document.getElementById('rapid-comp')
      return ![...document.querySelectorAll<HTMLElement>(sel)].some(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
      )
    },
    portalSel,
    { timeout: 5000 },
  )
  const orphans = await page.evaluate((sel) => {
    const comp = document.getElementById('rapid-comp')
    return [...document.querySelectorAll<HTMLElement>(sel)].filter(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
    ).length
  }, portalSel)
  expect(orphans, '关闭后无残留孤儿 portal 宿主').toBe(0)
  // 关闭后夹取内联清零 + 焦点归还触发器
  const after = await page.evaluate((htmlTag) => {
    const comp = document.getElementById('rapid-comp')!
    const panel = comp.shadowRoot!.querySelector<HTMLElement>('[part="dialog"], [part="panel"]')!
    return { top: panel.style.top, maxHeight: panel.style.maxHeight, tag: comp.tagName.toLowerCase() === htmlTag }
  }, tag)
  expect(after.tag, '组件本体仍在文档').toBe(true)
  expect(after.top, '关闭后夹取 top 内联清零').toBe('')
  expect(after.maxHeight, '关闭后夹取 maxHeight 内联清零').toBe('')
  await page.waitForFunction(() => document.activeElement?.id === 'rapid-trigger', null, { timeout: 5000 })
  expect(consoleMsgs, 'console 零告警').toEqual([])
}

test('modal append-to=body：快速连续开关（可视带夹取态）无孤儿宿主、事件各一次、焦点归还', async ({ page }) => {
  await rapidToggleScenario(page, 'oas-modal')
})

test('drawer append-to=body：快速连续开关（可视带夹取态）无孤儿宿主、事件各一次、焦点归还', async ({ page }) => {
  await rapidToggleScenario(page, 'oas-drawer')
})

// —— 自定义 --oas-transition-base 更长过渡：兜底定时器须跟随 computed transitionDuration，不早于真实过渡触发 ——
for (const tag of ['oas-modal', 'oas-drawer'] as const) {
  test(`${tag}：--oas-transition-base: 400ms 时 opened/closed 不早于真实过渡结束且各恰好一次`, async ({ page }) => {
    const pagePath = tag === 'oas-modal' ? '/components/modal.html' : '/components/drawer.html'
    const consoleMsgs: string[] = []
    page.on('console', (msg) => {
      if (msg.type() !== 'error' && msg.type() !== 'warning') return
      if (/_ga_RXS142HBXF|Google Analytics|gtag/.test(msg.text())) return
      if (/scroll-linked positioning effect/i.test(msg.text())) return
      consoleMsgs.push(`${msg.type()}: ${msg.text()}`)
    })
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.goto(pagePath, { waitUntil: 'domcontentloaded' })
    await up(page, tag)

    await page.evaluate((htmlTag) => {
      const comp = document.createElement(htmlTag)
      comp.id = 'slow-anim-comp'
      comp.setAttribute('append-to', 'body')
      comp.style.setProperty('--oas-transition-base', '400ms')
      comp.innerHTML = '<p>慢过渡正文</p><span slot="title">慢过渡</span>'
      document.body.appendChild(comp)
      const state = { openStart: 0, closeStart: 0, openedAt: 0, closedAt: 0, opened: 0, closed: 0 }
      ;(window as unknown as { __slowAnim?: typeof state }).__slowAnim = state
      comp.addEventListener('oas-opened', () => {
        state.opened++
        state.openedAt = performance.now()
      })
      comp.addEventListener('oas-closed', () => {
        state.closed++
        state.closedAt = performance.now()
      })
    }, tag)
    await up(page, '#slow-anim-comp')

    await page.evaluate(() => {
      const state = (window as unknown as { __slowAnim: { openStart: number } }).__slowAnim
      state.openStart = performance.now()
      document.getElementById('slow-anim-comp')!.setAttribute('visible', '')
    })
    await page.waitForFunction(
      () => (window as unknown as { __slowAnim?: { opened: number } }).__slowAnim?.opened === 1,
    )
    const openElapsed = await page.evaluate(() => {
      const s = (window as unknown as { __slowAnim: { openedAt: number; openStart: number } }).__slowAnim
      return s.openedAt - s.openStart
    })
    expect(openElapsed, '400ms 打开过渡不得在旧 260ms 兜底处提前派发 oas-opened').toBeGreaterThanOrEqual(350)

    await page.evaluate(() => {
      const state = (window as unknown as { __slowAnim: { closeStart: number } }).__slowAnim
      state.closeStart = performance.now()
      document.getElementById('slow-anim-comp')!.removeAttribute('visible')
    })
    await page.waitForFunction(
      () => (window as unknown as { __slowAnim?: { closed: number } }).__slowAnim?.closed === 1,
    )
    const closeElapsed = await page.evaluate(() => {
      const s = (window as unknown as { __slowAnim: { closedAt: number; closeStart: number } }).__slowAnim
      return s.closedAt - s.closeStart
    })
    expect(closeElapsed, '400ms 关闭过渡不得在旧 260ms 兜底处提前派发 oas-closed').toBeGreaterThanOrEqual(350)

    // 收尾两帧确认无迟到重复事件
    await page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res))))
    const counts = await page.evaluate(() => {
      const s = (window as unknown as { __slowAnim: { opened: number; closed: number } }).__slowAnim
      return { opened: s.opened, closed: s.closed }
    })
    expect(counts).toEqual({ opened: 1, closed: 1 })
    expect(consoleMsgs, 'console 零告警').toEqual([])
  })
}

// ===== 默认 portal（portal 缺省 on，不设 append-to）：陷阱卡片满屏 + 真实点击 + Esc 宿主清零与焦点归还 =====

/** 圆角 fixed 陷阱卡片（transform: translateZ(0) + overflow: hidden）+ 触发器，不设 append-to */
async function setupDefaultTrap(
  page: import('@playwright/test').Page,
  tag: 'oas-modal' | 'oas-drawer',
  portalOff: boolean,
): Promise<void> {
  await page.goto(tag === 'oas-modal' ? '/components/modal.html' : '/components/drawer.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, tag)
  await page.evaluate(
    ({ tag, portalOff, content }) => {
      const trigger = document.createElement('button')
      trigger.id = 'default-portal-trigger'
      trigger.type = 'button'
      trigger.textContent = '打开浮层'
      document.body.prepend(trigger)

      const card = document.createElement('div')
      card.id = 'default-trap-card'
      card.style.cssText =
        'position: relative; transform: translateZ(0); overflow: hidden; border-radius: 16px; height: 220px; margin: 48px; border: 1px solid var(--oas-color-border);'
      card.innerHTML = '<p>陷阱卡片背景内容</p>'
      const comp = document.createElement(tag)
      comp.id = 'default-portal-comp'
      if (portalOff) comp.setAttribute('portal', 'off')
      else comp.style.setProperty('--oas-transition-base', '600ms')
      comp.innerHTML = content
      card.appendChild(comp)
      document.body.prepend(card)
      trigger.addEventListener('click', () => comp.setAttribute('visible', ''))
    },
    { tag, portalOff, content: RICH_CONTENT.replace(/slot-footer-btn/g, 'default-slot-footer-btn') },
  )
}

async function assertDefaultPortalFlow(
  page: import('@playwright/test').Page,
  tag: 'oas-modal' | 'oas-drawer',
): Promise<void> {
  // 固定非减弱动画：Esc 关闭期间宿主保留断言依赖非 reduce 过渡（防 Linux headless Firefox 默认 reduce 瞬拆宿主）
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  const consoleMsgs: string[] = []
  page.on('console', (msg) => {
    if (msg.type() !== 'error' && msg.type() !== 'warning') return
    if (/_ga_RXS142HBXF|Google Analytics|gtag/.test(msg.text())) return
    if (/scroll-linked positioning effect/i.test(msg.text())) return
    consoleMsgs.push(`${msg.type()}: ${msg.text()}`)
  })
  const portalSel = tag === 'oas-modal' ? '.oas-portal-modal' : '.oas-portal-drawer'
  const panelPart = tag === 'oas-modal' ? '[part="dialog"]' : '[part="panel"]'

  await page.evaluate(() => {
    ;(window as unknown as { __defClicks?: number }).__defClicks = 0
    document.querySelector('#default-slot-footer-btn')?.addEventListener('click', () => {
      ;(window as unknown as { __defClicks?: number }).__defClicks!++
    })
    const t = document.getElementById('default-portal-trigger') as HTMLButtonElement
    t.focus()
    t.click()
  })
  await page.waitForFunction(
    ({ compId, portalSel, panelPart }) => {
      const comp = document.getElementById(compId)
      const host = [...document.querySelectorAll<HTMLElement>(portalSel)].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
      )
      if (!host || host.parentElement !== document.body) return false
      const panel = host.shadowRoot?.querySelector<HTMLElement>(panelPart)
      return panel != null && getComputedStyle(panel).transform === 'none'
    },
    { compId: 'default-portal-comp', portalSel, panelPart },
    { timeout: 5000 },
  )
  await assertPortalSlowTransition(page, portalSel, panelPart, 'default-portal-comp')
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const geom = await page.evaluate(
    ({ compId, portalSel, panelPart }) => {
      const comp = document.getElementById(compId)!
      const host = [...document.querySelectorAll<HTMLElement>(portalSel)].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
      )!
      const root = host.shadowRoot!
      const mask = root.querySelector<HTMLElement>('[part="mask"]')!
      const panel = root.querySelector<HTMLElement>(panelPart)!
      const mr = mask.getBoundingClientRect()
      const pr = panel.getBoundingClientRect()
      const vw = window.innerWidth
      const vh = window.innerHeight
      const cornerHit = document.elementFromPoint(8, vh - 8)
      const desc = root.querySelector<HTMLElement>('[part="description"]')
      return {
        vw,
        vh,
        mask: { x: mr.x, y: mr.y, w: mr.width, h: mr.height },
        panel: {
          left: pr.left,
          top: pr.top,
          right: pr.right,
          bottom: pr.bottom,
          cx: pr.left + pr.width / 2,
        },
        cornerHitIsMask: cornerHit === host || cornerHit === mask,
        title: root
          .querySelector<HTMLSlotElement>('slot[name="title"]')!
          .assignedNodes()
          .map((n) => n.textContent)
          .join(''),
        descVisible: desc != null && !desc.hidden && desc.getBoundingClientRect().height > 0,
      }
    },
    { compId: 'default-portal-comp', portalSel, panelPart },
  )
  expect(geom.mask.x).toBeLessThanOrEqual(1)
  expect(geom.mask.y).toBeLessThanOrEqual(1)
  expect(Math.round(geom.mask.w), '默认 portal 遮罩铺满视口宽').toBe(geom.vw)
  expect(Math.round(geom.mask.h), '默认 portal 遮罩铺满视口高').toBe(geom.vh)
  expect(geom.panel.left).toBeGreaterThanOrEqual(0)
  expect(geom.panel.top).toBeGreaterThanOrEqual(0)
  expect(geom.panel.right).toBeLessThanOrEqual(geom.vw + 1)
  expect(geom.panel.bottom).toBeLessThanOrEqual(geom.vh + 1)
  if (tag === 'oas-modal') {
    expect(Math.abs(geom.panel.cx - geom.vw / 2), 'modal 面板水平居中于视口').toBeLessThanOrEqual(2)
    expect(geom.descVisible, 'description 命名插槽可见').toBe(true)
  } else {
    expect(Math.abs(geom.panel.right - geom.vw), 'drawer 默认右贴边贴近视口右缘').toBeLessThanOrEqual(1)
  }
  expect(geom.title).toContain('portal 标题')
  expect(geom.cornerHitIsMask, '视口左下角命中遮罩（未困于 transform+overflow 卡片）').toBe(true)

  const pt = await page.evaluate(() => {
    const b = document.getElementById('default-slot-footer-btn') as HTMLElement
    const r = b.getBoundingClientRect()
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    if (!(hit === b || b.contains(hit))) throw new Error('slot button not hit-testable')
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })
  await page.mouse.click(pt.x, pt.y)
  expect(await page.evaluate(() => (window as unknown as { __defClicks?: number }).__defClicks)).toBe(1)

  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.getElementById('default-portal-comp')!.hasAttribute('visible'))
  const mid = await page.evaluate(
    ({ compId, portalSel }) => {
      const comp = document.getElementById(compId)!
      const host = [...document.querySelectorAll<HTMLElement>(portalSel)].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
      )
      return { kept: !!host, btnInHost: !!host?.querySelector('#default-slot-footer-btn') }
    },
    { compId: 'default-portal-comp', portalSel },
  )
  expect(mid.kept, 'Esc 关闭动画期间宿主保留（同帧不瞬消）').toBe(true)
  expect(mid.btnInHost, '关闭动画期间插槽仍在宿主内').toBe(true)
  await page.waitForFunction(
    ({ compId, portalSel }) => {
      const comp = document.getElementById(compId)
      return ![...document.querySelectorAll<HTMLElement>(portalSel)].some(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
      )
    },
    { compId: 'default-portal-comp', portalSel },
    { timeout: 5000 },
  )
  const restored = await page.evaluate(
    ({ compId, panelPart }) => {
      const comp = document.getElementById(compId)!
      return {
        panelInShadow: comp.shadowRoot!.querySelector(panelPart) != null,
        btnInComp: comp.querySelector('#default-slot-footer-btn') != null,
        activeId: document.activeElement?.id ?? '',
      }
    },
    { compId: 'default-portal-comp', panelPart },
  )
  expect(restored.panelInShadow, '关闭动画结束后 panel 还原组件 shadow').toBe(true)
  expect(restored.btnInComp, '关闭动画结束后插槽还原组件').toBe(true)
  expect(restored.activeId, '关闭动画结束后焦点归还触发器').toBe('default-portal-trigger')
  expect(consoleMsgs, 'console 零告警').toEqual([])
}

async function assertPortalOffInline(
  page: import('@playwright/test').Page,
  tag: 'oas-modal' | 'oas-drawer',
): Promise<void> {
  const portalSel = tag === 'oas-modal' ? '.oas-portal-modal' : '.oas-portal-drawer'
  const panelPart = tag === 'oas-modal' ? '[part="dialog"]' : '[part="panel"]'
  await page.evaluate(() => {
    const t = document.getElementById('default-portal-trigger') as HTMLButtonElement
    t.focus()
    t.click()
  })
  await page.waitForFunction(
    ({ compId, panelPart }) => {
      const comp = document.getElementById(compId)!
      const panel = comp.shadowRoot?.querySelector<HTMLElement>(panelPart)
      return panel != null && panel.hasAttribute('data-open') && getComputedStyle(panel).transform === 'none'
    },
    { compId: 'default-portal-comp', panelPart },
    { timeout: 5000 },
  )
  const state = await page.evaluate(
    ({ compId, portalSel, panelPart }) => {
      const comp = document.getElementById(compId)!
      const card = document.getElementById('default-trap-card')!
      const panel = comp.shadowRoot!.querySelector<HTMLElement>(panelPart)!
      return {
        portalCount: document.querySelectorAll(portalSel).length,
        panelInCompShadow: comp.shadowRoot!.contains(panel),
        cardContainsComp: card.contains(comp),
        slotAssigned:
          comp.shadowRoot!.querySelector<HTMLSlotElement>('.body slot:not([name])')!.assignedNodes().length > 0,
      }
    },
    { compId: 'default-portal-comp', portalSel, panelPart },
  )
  expect(state.portalCount, 'portal="off" 不建 body 级 portal 宿主').toBe(0)
  expect(state.panelInCompShadow, 'portal="off" 面板保持组件 shadow 原位').toBe(true)
  expect(state.cardContainsComp, '组件仍在 transform+overflow 陷阱卡片内').toBe(true)
  expect(state.slotAssigned, '原位 slot 正常投影').toBe(true)
  await page.evaluate(
    ({ compId, panelPart }) => {
      const comp = document.getElementById(compId)!
      comp.removeAttribute('visible')
      comp.shadowRoot!.querySelector(panelPart)!.dispatchEvent(new Event('transitionend'))
    },
    { compId: 'default-portal-comp', panelPart },
  )
}

test('modal 默认 portal（不设 append-to）：fixed 圆角陷阱卡片内遮罩满屏、插槽真实点击、Esc 播完宿主清零且焦点归还', async ({
  page,
}) => {
  await setupDefaultTrap(page, 'oas-modal', false)
  await assertDefaultPortalFlow(page, 'oas-modal')
})

test('drawer 默认 portal（不设 append-to）：fixed 圆角陷阱卡片内遮罩满屏、插槽真实点击、Esc 播完宿主清零且焦点归还', async ({
  page,
}) => {
  await setupDefaultTrap(page, 'oas-drawer', false)
  await assertDefaultPortalFlow(page, 'oas-drawer')
})

test('modal portal="off"（不设 append-to）：fixed 圆角陷阱卡片内保持组件 shadow 原位、不建 portal 宿主', async ({
  page,
}) => {
  await setupDefaultTrap(page, 'oas-modal', true)
  await assertPortalOffInline(page, 'oas-modal')
})

test('drawer portal="off"（不设 append-to）：fixed 圆角陷阱卡片内保持组件 shadow 原位、不建 portal 宿主', async ({
  page,
}) => {
  await setupDefaultTrap(page, 'oas-drawer', true)
  await assertPortalOffInline(page, 'oas-drawer')
})

test('默认 portal 全屏适配：modal 自身为 fullscreenElement 时宿主挂入其 shadowRoot（update 复用），退出全屏迁回 body', async ({
  page,
}) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-modal')
  await page.evaluate(() => {
    const btn = document.createElement('button')
    btn.id = 'fs-owner-btn'
    btn.textContent = '全屏并打开'
    document.body.appendChild(btn)
    const m = document.createElement('oas-modal')
    m.id = 'fs-owner-modal'
    m.innerHTML = '<p>全屏内正文</p><button id="fs-owner-inner" type="button">内层按钮</button>'
    document.body.appendChild(m)
    btn.addEventListener('click', () => {
      void m.requestFullscreen?.()
      m.setAttribute('visible', '')
    })
  })
  await page.evaluate(() => (document.getElementById('fs-owner-btn') as HTMLButtonElement).click())
  const fsOk = await page
    .waitForFunction(() => document.fullscreenElement?.id === 'fs-owner-modal', null, { timeout: 3000 })
    .then(() => true)
    .catch(() => false)
  test.skip(!fsOk, '当前引擎 headless 不支持 Fullscreen API')
  await page.waitForFunction(() => {
    const m = document.getElementById('fs-owner-modal')!
    const host = m.shadowRoot?.querySelector<HTMLElement>('.oas-portal-modal')
    return (
      host != null &&
      (host as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === m &&
      host.shadowRoot?.querySelector('[part="dialog"][data-open]') != null
    )
  })
  const sameHost = await page.evaluate(async () => {
    const m = document.getElementById('fs-owner-modal')!
    const before = m.shadowRoot!.querySelector('.oas-portal-modal')
    m.setAttribute('ok-text', '改文案')
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    const after = m.shadowRoot!.querySelector('.oas-portal-modal')
    return before != null && before === after
  })
  expect(sameHost, 'fs===owner 下普通 update 复用同一 portal 宿主').toBe(true)
  await page.evaluate(() => void document.exitFullscreen?.())
  await page.waitForFunction(() => {
    const m = document.getElementById('fs-owner-modal')!
    const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === m,
    )
    return document.fullscreenElement == null && host?.parentElement === document.body
  })
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-modal').length === 0)
})

test('默认 portal：modal.prompt 打开自动聚焦输入框可立即键入；用户先聚焦其他按钮后异步插入 initial-focus 目标不抢焦', async ({
  page,
}) => {
  const consoleMsgs: string[] = []
  page.on('console', (msg) => {
    if (msg.type() !== 'error' && msg.type() !== 'warning') return
    if (/_ga_RXS142HBXF|Google Analytics|gtag/.test(msg.text())) return
    if (/scroll-linked positioning effect/i.test(msg.text())) return
    consoleMsgs.push(`${msg.type()}: ${msg.text()}`)
  })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-modal')
  await page.waitForFunction(
    () => typeof (window as unknown as { modal?: { prompt?: unknown } }).modal?.prompt === 'function',
  )

  // ① 默认 portal 下 modal.prompt：打开自动聚焦桥接后的输入框，真实键盘立即键入
  await page.evaluate(() => {
    const api = (window as unknown as { modal: { prompt: (o: unknown) => Promise<unknown> & { close: () => void } } })
      .modal
    const h = api.prompt({ title: '自动聚焦验证', placeholder: '请输入项目名称' })
    ;(window as unknown as { __promptHandle?: { close: () => void } }).__promptHandle = h
  })
  await page.waitForFunction(() => {
    const comp = document.querySelector('oas-modal[visible]')
    const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].find(
      (el) => (el as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
    )
    const input = host?.querySelector('input')
    return input != null && document.activeElement === input
  })
  await page.keyboard.type('OAS-Portal-42')
  expect(
    await page.evaluate(() => {
      const comp = document.querySelector('oas-modal[visible]')
      const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].find(
        (el) => (el as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
      )
      return host?.querySelector('input')?.value ?? ''
    }),
    '打开后无需手动点击即可立即键入',
  ).toBe('OAS-Portal-42')
  await page.evaluate(() => (window as unknown as { __promptHandle?: { close: () => void } }).__promptHandle?.close())
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-modal').length === 0)

  // ② 用户真实 Tab 聚焦到 portal 宿主 shadow 内「确定」按钮（document.activeElement 重定向回宿主），
  //    异步任务再插入 initial-focus 目标：不得因 activeElement === 宿主而抢焦，且清除待补焦标记
  await page.evaluate(() => {
    const comp = document.createElement('oas-modal')
    comp.id = 'late-focus-guard'
    comp.setAttribute('initial-focus', '#late-async-input')
    comp.innerHTML = '<p>正文</p>'
    document.body.appendChild(comp)
    comp.setAttribute('visible', '')
  })
  await page.waitForFunction(() => {
    const comp = document.getElementById('late-focus-guard')
    const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].find(
      (el) => (el as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
    )
    const panel = host?.shadowRoot?.querySelector<HTMLElement>('[part="dialog"]')
    return (
      panel != null &&
      getComputedStyle(panel).transform === 'none' &&
      host?.shadowRoot?.activeElement?.getAttribute('part') === 'cancel'
    )
  })
  await page.keyboard.press('Tab')
  await page.waitForFunction(() => {
    const comp = document.getElementById('late-focus-guard')
    const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].find(
      (el) => (el as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
    )
    return document.activeElement === host && host?.shadowRoot?.activeElement?.getAttribute('part') === 'ok'
  })
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        setTimeout(() => {
          const input = document.createElement('input')
          input.id = 'late-async-input'
          document.getElementById('late-focus-guard')!.appendChild(input)
          setTimeout(resolve, 80)
        }, 40)
      }),
  )
  const guard = await page.evaluate(() => {
    const comp = document.getElementById('late-focus-guard') as HTMLElement & { pendingInitialFocus?: boolean }
    const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].find(
      (el) => (el as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
    )
    return {
      deepPart: host?.shadowRoot?.activeElement?.getAttribute('part') ?? null,
      activeIsLateInput: document.activeElement?.id === 'late-async-input',
      pending: comp.pendingInitialFocus ?? null,
    }
  })
  expect(guard.activeIsLateInput, '用户已 Tab 到 shadow 内确定按钮时异步目标不抢焦').toBe(false)
  expect(guard.deepPart, '焦点留在用户选择的确定按钮').toBe('ok')
  expect(guard.pending, '不抢焦后待补焦标记已清除').toBe(false)
  await page.evaluate(() => document.getElementById('late-focus-guard')!.remove())
  expect(consoleMsgs, 'console 零告警').toEqual([])
})
