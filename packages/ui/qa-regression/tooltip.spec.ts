// 复核回归：tooltip——历史缺陷固化断言。

import { test, expect } from '@playwright/test'
import { gotoFixture, lockInPlacePortal, up } from './helpers'

// 遗留几何/箭头套件锁定原位路径；默认 portal 行为见 overlay-default-portal.spec.ts
test.beforeEach(async ({ page }) => {
  await lockInPlacePortal(page)
})

test('tooltip virtual 坐标跟随：鼠标移入画布 tooltip 跟随显示、移出隐藏（Vue demo 属性存活 + 可见反馈）', async ({
  page,
}) => {
  await page.goto('/components/tooltip.html', { waitUntil: 'domcontentloaded' })
  // 几何断言需静止态：入场动画（scale 0.9→1，150ms）期间 getBoundingClientRect 量到缩放盒 →
  // 关动画后 rect/inViewport 类断言才与机器快慢无关（同 merge 用例的处理）
  await page.emulateMedia({ reducedMotion: 'reduce' })
  // oas-tooltip host 零尺寸（inline-block 无内容），waitForSelector 默认等可见会超时 → 等 attached + shadowRoot
  await page.waitForSelector('#tt-follow', { state: 'attached', timeout: 15000 })
  await page.waitForFunction((s) => document.querySelector(s)?.shadowRoot != null, '#tt-follow', {
    timeout: 15000,
  })
  // virtual / virtual-x / virtual-y 在 Vue demo 中存活（不被剥离）
  const attrs = await page.evaluate(() => {
    const t = document.querySelector('#tt-follow')!
    return {
      virtual: t.getAttribute('virtual'),
      x: t.getAttribute('virtual-x'),
      y: t.getAttribute('virtual-y'),
    }
  })
  expect(attrs.virtual, 'virtual 被 Vue 剥离').toBe('')
  expect(attrs.x).toBe('0')
  expect(attrs.y).toBe('0')

  // 画布滚到视口中央（避开粘性页头拦截指针）
  const canvas = page.locator('#vp-canvas')
  await canvas.scrollIntoViewIfNeeded()
  await page.evaluate(() => {
    document.querySelector('#vp-canvas')?.scrollIntoView({ block: 'center' })
  })
  // 等滚动静默的真实信号：连续两次 boundingBox 一致（smooth 滚动/惯性结束后坐标才可用）
  let prevCanvasBox: { x: number; y: number } | null = null
  await expect
    .poll(async () => {
      const b = (await canvas.boundingBox())!
      const stable =
        prevCanvasBox !== null && Math.abs(b.x - prevCanvasBox.x) < 0.5 && Math.abs(b.y - prevCanvasBox.y) < 0.5
      prevCanvasBox = { x: b.x, y: b.y }
      return stable
    })
    .toBe(true)
  const box = await canvas.boundingBox()

  // 监听 oas-open-change 计数：follow-cursor demo 由宿主脚本写 open 属性（受控吸收，静默不回派）
  await page.evaluate(() => {
    ;(window as any).__tipOpenCount = 0
    document.querySelector('#tt-follow')!.addEventListener('oas-open-change', () => {
      ;(window as any).__tipOpenCount++
    })
  })

  // 移入画布 → tooltip 按坐标跟随显示
  await page.mouse.move(box!.x + 60, box!.y + 40)
  await page.waitForFunction(() => {
    const t = document.querySelector('#tt-follow')
    const tip = t?.shadowRoot?.querySelector<HTMLElement>('[part="tip"]')
    return tip?.getAttribute('aria-hidden') === 'false' && tip?.style.top !== ''
  })
  const r = await page.evaluate(() => {
    const t = document.querySelector('#tt-follow')!
    const tip = t.shadowRoot!.querySelector<HTMLElement>('[part="tip"]')!
    const tb = tip.getBoundingClientRect()
    return {
      openCount: (window as any).__tipOpenCount,
      status: document.querySelector('#tt-follow-status')?.textContent ?? '',
      content: tip.textContent,
      placement: tip.getAttribute('data-placement'),
      top: parseFloat(tip.style.top),
      tipCenterX: (tb.left + tb.right) / 2,
      inViewport: tb.top >= 0 && tb.left >= 0 && tb.bottom <= window.innerHeight && tb.right <= window.innerWidth,
    }
  })
  expect(r.openCount, '宿主写 open 属性静默（受控吸收，不回派 oas-open-change）').toBe(0)
  expect(r.status, 'demo 状态 tag 应有可见反馈').toContain('跟随')
  expect(r.content).toContain('坐标') // 内容实时更新
  expect(r.placement).toBe('bottom')
  // 语义不变量（锚点 = 光标所在的虚拟点）：placement=bottom 时 tip 顶边 = 光标 y + 10px 间距，
  // 且在水平方向以光标为中心。不锁绝对像素——画布落位/行高跨 OS 有 1px 级差异（CI 384 / 本机 383），
  // 那是同一语义的亚像素表达；±2 只吸收取整，不掩盖「贴错侧/未跟随」这类真缺陷。
  const gapBelowCursor = r.top - (box!.y + 40)
  expect(
    gapBelowCursor,
    `tooltip 应紧跟光标下方（设计间距 10px，实测 ${gapBelowCursor.toFixed(2)}px）`,
  ).toBeGreaterThanOrEqual(8)
  expect(gapBelowCursor).toBeLessThanOrEqual(12)
  expect(r.tipCenterX, 'tooltip 应水平居中于光标（虚拟锚点）').toBeCloseTo(box!.x + 60, 0)
  expect(r.inViewport, 'tooltip 不应溢出视口').toBe(true)

  // 移出画布 → tooltip 隐藏 + 状态反馈复位
  await page.mouse.move(box!.x + box!.width + 60, box!.y + 40)
  await page.waitForFunction(
    () =>
      document.querySelector('#tt-follow')?.shadowRoot?.querySelector('[part="tip"]')?.getAttribute('aria-hidden') ===
      'true',
  )
  const closed = await page.evaluate(() => document.querySelector('#tt-follow-status')?.textContent ?? '')
  expect(closed).toContain('未跟随')
})

test('tooltip virtual-anchor：hover 图表点位 tooltip 锚定该点显示、切换点位跟随', async ({ page }) => {
  await page.goto('/components/tooltip.html', { waitUntil: 'domcontentloaded' })
  // 几何断言需静止态：入场动画（scale 0.9→1）期间 rect 量到缩放盒（同 merge 用例的处理）
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.waitForSelector('#tt-anchor', { state: 'attached', timeout: 15000 })
  await page.waitForFunction((s) => document.querySelector(s)?.shadowRoot != null, '#tt-anchor', {
    timeout: 15000,
  })
  const attrs = await page.evaluate(() => {
    const t = document.querySelector('#tt-anchor')!
    return { virtual: t.getAttribute('virtual'), anchor: t.getAttribute('virtual-anchor') }
  })
  expect(attrs.virtual, 'virtual 被 Vue 剥离').toBe('')
  expect(attrs.anchor).toBe('#vp-dot-0')

  await page.evaluate(() => {
    document.querySelector('#vp-chart')?.scrollIntoView({ block: 'center' })
  })

  // hover 点位 0 → tooltip 锚定显示（placement=top，气泡在点位上方）；hover 自带 actionability 稳定等待
  await page.locator('#vp-dot-0').hover()
  await page.waitForFunction(() => {
    const t = document.querySelector('#tt-anchor')
    const tip = t?.shadowRoot?.querySelector<HTMLElement>('[part="tip"]')
    return tip?.getAttribute('aria-hidden') === 'false'
  })
  const r0 = await page.evaluate(() => {
    const t = document.querySelector('#tt-anchor')!
    const tip = t.shadowRoot!.querySelector<HTMLElement>('[part="tip"]')!
    const tb = tip.getBoundingClientRect()
    const db = document.getElementById('vp-dot-0')!.getBoundingClientRect()
    return {
      content: tip.textContent,
      placement: tip.getAttribute('data-placement'),
      anchor: t.getAttribute('virtual-anchor'),
      aboveDot: Math.abs(tb.bottom - db.top) < 30, // 气泡底 ≈ 点位顶（8px gap）
    }
  })
  expect(r0.content).toContain('Q1')
  expect(r0.placement).toBe('top')
  expect(r0.anchor).toBe('#vp-dot-0')
  expect(r0.aboveDot, 'tooltip 应锚定在点位上方').toBe(true)

  // 切到点位 2 → virtual-anchor 与内容同步更新（跟随移动）
  await page.locator('#vp-dot-2').hover()
  await page.waitForFunction(() => {
    const t = document.querySelector('#tt-anchor')
    const tip = t?.shadowRoot?.querySelector<HTMLElement>('[part="tip"]')
    return tip?.textContent?.includes('Q3') ?? false
  })
  const r1 = await page.evaluate(() => {
    const t = document.querySelector('#tt-anchor')!
    return {
      anchor: t.getAttribute('virtual-anchor'),
      content: t.shadowRoot!.querySelector<HTMLElement>('[part="tip"]')!.textContent,
    }
  })
  expect(r1.anchor).toBe('#vp-dot-2')
  expect(r1.content).toContain('Q3')
})

// —— tooltip 定位一致性回归：hover 与 focus(click) 两条触发路径 ——
// 曾现缺陷：tip-enter 进场动画 scale(0.9) 污染 getBoundingClientRect（打开瞬间按缩小
// ~10% 的尺寸计算居中/间距），且 click → focusin 的同值 setAttribute('open') 仍触发
// attributeChangedCallback 重定位（Chromium 实测）——两条路径测量时机不同，
// 同一 placement 落点分歧（hover 打开后点击会跳位、间距/居中偏差随 tip 尺寸放大）。
test('tooltip 触发路径一致性：hover 与 click 打开的落点/方向逐像素一致（placement=top 上方 8px 居中）', async ({
  page,
}) => {
  await page.goto('/components/tooltip.html', { waitUntil: 'domcontentloaded' })
  // 几何断言需静止态：reduced-motion 关闭入场动画（scale 0.9→1，150ms），组件已实现该标准分支，
  // 比「等动画播完」更确定（同 merge 用例的处理）
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const SEL = 'oas-tooltip[placement="top"]'
  await page.waitForSelector(SEL, { state: 'attached', timeout: 15000 })
  await page.waitForFunction((s) => document.querySelector(s)?.shadowRoot != null, SEL, {
    timeout: 15000,
  })
  const btn = page.locator(`${SEL} > *`).first()
  await btn.scrollIntoViewIfNeeded()

  const read = () =>
    page.evaluate((s) => {
      const t = document.querySelector(s)!
      const tip = t.shadowRoot!.querySelector<HTMLElement>('[part="tip"]')!
      const anchor = t.querySelector(':scope > *')!
      const tb = tip.getBoundingClientRect()
      const ab = anchor.getBoundingClientRect()
      return {
        placement: tip.getAttribute('data-placement'),
        inlineTop: tip.style.top,
        inlineLeft: tip.style.left,
        gapAbove: Math.round(ab.top - tb.bottom),
        centerOff: Math.round(ab.left + ab.width / 2 - (tb.left + tb.width / 2)),
      }
    }, SEL)
  const waitOpen = () =>
    page.waitForFunction((s) => {
      const tip = document.querySelector(s)?.shadowRoot?.querySelector<HTMLElement>('[part="tip"]')
      return !!tip && tip.getAttribute('aria-hidden') === 'false' && tip.style.top !== ''
    }, SEL)
  const waitClosed = () =>
    page.waitForFunction((s) => {
      const tip = document.querySelector(s)?.shadowRoot?.querySelector('[part="tip"]')
      return tip?.getAttribute('aria-hidden') === 'true'
    }, SEL)

  // hover 打开（reduced-motion 已关入场动画，打开态即静止态）
  await btn.hover()
  await waitOpen()
  const hoverState = await read()
  expect(hoverState.placement).toBe('top')
  expect(hoverState.gapAbove, 'placement=top 间距应精确 10px').toBe(10)
  expect(hoverState.centerOff, '浮层应水平居中于锚点').toBe(0)

  // 移开关闭 → click 重新打开（mousedown → focusin 路径）
  await page.mouse.move(8, 8)
  await waitClosed()
  await btn.click()
  await waitOpen()
  const clickState = await read()
  expect(clickState.placement).toBe('top')
  expect(clickState.gapAbove).toBe(10)
  expect(clickState.centerOff).toBe(0)
  // 同一 placement 两条触发路径落点逐像素一致
  expect(clickState.inlineTop).toBe(hoverState.inlineTop)
  expect(clickState.inlineLeft).toBe(hoverState.inlineLeft)
})

// —— popover P1 补缺：嵌套浮层（nested）+ 虚拟触发（virtual）——
// 曾现缺口：popover 面板内无法再开子浮层（父关闭时子面板残留）、无图表/画布坐标提示能力。
// 本次补：父关闭级联关闭子层、Esc 逐层关闭并还原焦点；virtual 模式（同 tooltip 的
// virtual-x/virtual-y/virtual-anchor）+ oas-open-change。

test('tooltip 箭头：#tt-follow 打开后 .arrow 可见且位于面板顶部居中（placement=bottom 尖端朝上指向锚点）', async ({
  page,
}) => {
  await page.goto('/components/tooltip.html', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#tt-follow', { state: 'attached', timeout: 15000 })
  await page.waitForFunction((s) => document.querySelector(s)?.shadowRoot != null, '#tt-follow', {
    timeout: 15000,
  })
  const canvas = page.locator('#vp-canvas')
  await canvas.scrollIntoViewIfNeeded()
  await page.evaluate(() => {
    document.querySelector('#vp-canvas')?.scrollIntoView({ block: 'center' })
  })
  // 等滚动静默的真实信号：连续两次 boundingBox 一致（同 follow-cursor 画布用例）
  let prevCanvasBox: { x: number; y: number } | null = null
  await expect
    .poll(async () => {
      const b = (await canvas.boundingBox())!
      const stable =
        prevCanvasBox !== null && Math.abs(b.x - prevCanvasBox.x) < 0.5 && Math.abs(b.y - prevCanvasBox.y) < 0.5
      prevCanvasBox = { x: b.x, y: b.y }
      return stable
    })
    .toBe(true)
  const box = (await canvas.boundingBox())!
  await page.mouse.move(box.x + 60, box.y + 40)
  await page.waitForFunction(() => {
    const t = document.querySelector('#tt-follow')
    const tip = t?.shadowRoot?.querySelector<HTMLElement>('[part="tip"]')
    return tip?.getAttribute('aria-hidden') === 'false' && tip.querySelector('[data-popper-arrow]') != null
  })
  const r = await page.evaluate(() => {
    const t = document.querySelector('#tt-follow')!
    const tip = t.shadowRoot!.querySelector<HTMLElement>('[part="tip"]')!
    const arrow = tip.querySelector<HTMLElement>('[data-popper-arrow]')!
    const tb = tip.getBoundingClientRect()
    const ab = arrow.getBoundingClientRect()
    return {
      placement: tip.getAttribute('data-placement'),
      arrowPart: arrow.getAttribute('part'),
      arrowVisible: ab.width > 0 && ab.height > 0,
      arrowAtTop: ab.top <= tb.top + 2, // 箭头横跨面板顶边（top: -4px → 旋转后更靠上）
      arrowCentered: Math.abs(ab.left + ab.width / 2 - (tb.left + tb.width / 2)) <= 6,
      arrowProtrudes: ab.top < tb.top, // 箭头尖端探出面板外沿
    }
  })
  expect(r.placement, '画布中部 placement=bottom 不翻转').toBe('bottom')
  expect(r.arrowPart).toBe('arrow')
  expect(r.arrowVisible, '箭头应真实渲染（宽高 > 0）').toBe(true)
  expect(r.arrowAtTop, 'bottom placement 箭头应在面板顶部').toBe(true)
  expect(r.arrowCentered, '箭头应水平居中指向锚点').toBe(true)
  expect(r.arrowProtrudes, '箭头尖端应探出面板外沿').toBe(true)
  await page.screenshot({ path: test.info().outputPath('fix-tooltip-arrow.png') })
})

test('tooltip arrow="false"：打开后无可见箭头元素（hidden 属性 + 0 尺寸，part 保留）', async ({ page }) => {
  await page.goto('/components/tooltip.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#tt-arrow-off')
  await page.evaluate(() => {
    document.querySelector('#tt-arrow-off')!.setAttribute('open', '')
  })
  const tip = page.locator('#tt-arrow-off [part="tip"]')
  await expect(tip).toHaveAttribute('aria-hidden', 'false')
  const r = await page.evaluate(() => {
    const host = document.querySelector('#tt-arrow-off')!
    const t = host.shadowRoot!.querySelector<HTMLElement>('[part="tip"]')!
    const arrow = t.querySelector<HTMLElement>('[data-popper-arrow]')!
    const ab = arrow.getBoundingClientRect()
    return {
      part: arrow.getAttribute('part'),
      hidden: arrow.hidden,
      hasHidden: arrow.hasAttribute('hidden'),
      w: ab.width,
      h: ab.height,
    }
  })
  expect(r.part, 'arrow="false" 时 ::part(arrow) 仍保留').toBe('arrow')
  expect(r.hidden, 'arrow="false" 箭头应带 hidden 属性').toBe(true)
  expect(r.hasHidden).toBe(true)
  expect(r.w, 'hidden 箭头不应渲染（宽 0）').toBe(0)
  expect(r.h, 'hidden 箭头不应渲染（高 0）').toBe(0)
})

test('tooltip arrow-point-at-center：面板被视口边缘避让 clamp 偏移后，箭头仍指向锚点中心', async ({ page }) => {
  await page.goto('/components/tooltip.html', { waitUntil: 'domcontentloaded' })
  // 几何断言需静止态：reduced-motion 关闭入场动画（fade/scale 150ms），组件已实现该标准分支
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await up(page, '#tt-arrow-center')
  // 把触发元素钉到视口左缘（placement 默认 top）：面板水平居中会被 clamp 到视口左缘，
  // 默认箭头会随面板中心偏移（脱离锚点），arrow-point-at-center 箭头必须仍指向锚点中心
  await page.evaluate(() => {
    const host = document.querySelector('#tt-arrow-center')!
    // 锚点是 oas-button 自定义元素宿主（内部 button 在它自己的 shadow 里）
    const btn = host.querySelector('oas-button') as HTMLElement
    btn.style.position = 'fixed'
    btn.style.left = '12px'
    btn.style.top = '200px'
    host.setAttribute('open', '')
  })
  const tip = page.locator('#tt-arrow-center [part="tip"]')
  await expect(tip).toHaveAttribute('aria-hidden', 'false')
  // reduced-motion 已关入场动画：打开态即静止态，直接量几何（箭头精确指向锚点中心）
  const r = await page.evaluate(() => {
    const host = document.querySelector('#tt-arrow-center')!
    const t = host.shadowRoot!.querySelector<HTMLElement>('[part="tip"]')!
    const arrow = t.querySelector<HTMLElement>('[data-popper-arrow]')!
    const btn = host.querySelector('oas-button')!
    const tb = t.getBoundingClientRect()
    const ab = arrow.getBoundingClientRect()
    const bb = btn.getBoundingClientRect()
    return {
      placement: t.getAttribute('data-placement'),
      arrowVisible: ab.width > 0 && ab.height > 0,
      arrowCenterX: ab.left + ab.width / 2,
      btnCenterX: bb.left + bb.width / 2,
      panelClamped: tb.left < 20, // 面板确实被 clamp 到视口左缘（偏移发生）
    }
  })
  expect(r.placement, 'placement 默认 top 不应翻转').toBe('top')
  expect(r.arrowVisible, 'point-at-center 箭头应真实渲染').toBe(true)
  expect(r.panelClamped, '触发元素钉在视口左缘时面板应被 clamp 偏移').toBe(true)
  expect(
    Math.abs(r.arrowCenterX - r.btnCenterX),
    `箭头中心(${r.arrowCenterX.toFixed(1)})应指向锚点中心(${r.btnCenterX.toFixed(1)})`,
  ).toBeLessThanOrEqual(6)
})

// —— 缺陷回归：tooltip 箭头形态（用户反馈「底部箭头形态异常」同类缺陷族）——
// 曾现缺陷 1：hover 打开时 tip-enter 动画 scale(0.9) 污染定位测量，气泡按缩小 10% 的
// 尺寸落位 → 气泡中线偏离锚点中线 ~4px、主轴间距缩水 ~3.2px，箭头尖端（探出 5.66px）
// 反向扎进锚点按钮（gap 8−5.66=2.34px 被吃成负值）——肉眼观感即「箭头偏移/压按钮/变形」。
// 曾现缺陷 2：merge 贴角规则用 $='-start'/'-end' 后缀匹配、恒置零顶角、恒写水平轴——
// top 系零错角（圆角残留 × 菱形交界豁口）、left-start 箭头被拉到对侧边、*-end 箭头距角
// 16px 贴不上（12 向仅 bottom 两向正确）。
// 曾现缺陷 3：窄气泡（交叉轴 < 箭头底宽 8√2≈11.31 + 2×radius）圆角曲线侵入箭头底边
// 衔接区，接缝两侧各 ~1.5px 凹口（空内容 16px 气泡像素剖面 14.13→11.1 骤缩实测）。
// 曾现缺陷 4（用户两轮反馈）：merge 修正后箭头仍是 8×8 方块 rotate(45deg) 旋转菱形，
// 菱心骑在角点上、尖端沿 45° 斜向凸出——斜向不指向锚点，观感「怪」。改为直角三角贴角
// 共边（通用形态）：箭头不旋转、整悬面板外贴角 + clip-path 裁直角三角——直角顶点
// 精确落面板角点，两直角边与角两边共线，尖端正交外探 8px 指向锚点侧。

test('tooltip 箭头形态（用户场景）：top 方向底部箭头完整菱形、悬底边居中、尖端距锚点 2.34px 不相交', async ({
  page,
}) => {
  await page.goto('/components/tooltip.html', { waitUntil: 'domcontentloaded' })
  // 几何断言需静止态：reduced-motion 关闭入场动画（150ms），组件已实现该标准分支
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await up(page, 'oas-tooltip[placement="top"]')
  // 「四个方向」demo 的 上 按钮（placement="top"，tooltip 在按钮上方 → 箭头悬气泡底边）
  const host = page.locator('oas-tooltip[placement="top"]').first()
  const anchor = host.locator(':scope > oas-button')
  await anchor.scrollIntoViewIfNeeded()
  // 等滚动静默的真实信号：连续两次 boundingBox 一致
  let prevAnchorBox: { x: number; y: number } | null = null
  await expect
    .poll(async () => {
      const b = (await anchor.boundingBox())!
      const stable =
        prevAnchorBox !== null && Math.abs(b.x - prevAnchorBox.x) < 0.5 && Math.abs(b.y - prevAnchorBox.y) < 0.5
      prevAnchorBox = { x: b.x, y: b.y }
      return stable
    })
    .toBe(true)
  const box = (await anchor.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 })
  // reduced-motion 已关入场动画：等打开态就绪即静止态
  await expect(host.locator('[part="tip"]')).toHaveAttribute('aria-hidden', 'false')
  const r = await host.evaluate((el) => {
    const t = el.shadowRoot!.querySelector<HTMLElement>('[part="tip"]')!
    const arrow = t.querySelector<HTMLElement>('[data-popper-arrow]')!
    const an = el.querySelector('oas-button')!
    const tb = t.getBoundingClientRect()
    const ab = arrow.getBoundingClientRect()
    const bb = an.getBoundingClientRect()
    const tm = getComputedStyle(arrow).transform.match(/matrix\(([^)]+)\)/)
    const n = tm?.[1]?.split(',').map(Number) ?? []
    const pureRot =
      n.length === 6 &&
      Math.abs(n[0]! - n[3]!) < 0.01 &&
      Math.abs(n[1]! + n[2]!) < 0.01 &&
      Math.abs(n[0]! * n[3]! - n[1]! * n[2]! - 1) < 0.01 &&
      n[4] === 0 &&
      n[5] === 0
    return {
      placement: t.getAttribute('data-placement'),
      arrowW: ab.width,
      arrowH: ab.height,
      // 菱心（rect 中心）应恰落气泡底边，且与气泡中线重合
      centerOnEdge: Math.abs((ab.top + ab.bottom) / 2 - tb.bottom),
      arrowVsTipCenter: Math.abs((ab.left + ab.right) / 2 - (tb.left + tb.right) / 2),
      // 尖端（rect.bottom）到锚点顶边 = offset 8 − 半对角线 5.66 = 2.34
      apexGap: bb.top - ab.bottom,
      tipVsAnchorCenter: Math.abs((tb.left + tb.right) / 2 - (bb.left + bb.right) / 2),
      overlap: !(ab.right <= bb.left || ab.left >= bb.right || ab.bottom <= bb.top || ab.top >= bb.bottom),
      pureRot,
    }
  })
  expect(r.placement).toBe('top')
  expect(r.arrowW, '旋转方块 bounding rect 宽 ≈ 12√2').toBeCloseTo(16.97, 1)
  expect(r.arrowH, '旋转方块 bounding rect 高 ≈ 12√2').toBeCloseTo(16.97, 1)
  expect(r.pureRot, '箭头 transform 应为纯 rotate(45deg)（无缩放/平移残留）').toBe(true)
  expect(r.centerOnEdge, '菱心应悬在气泡底边上').toBeLessThanOrEqual(0.7)
  expect(r.arrowVsTipCenter, '箭头应居气泡中线').toBeLessThanOrEqual(0.7)
  expect(r.tipVsAnchorCenter, '气泡中线应对齐锚点中线（动画污染测量曾致 ~4px 偏移）').toBeLessThanOrEqual(0.7)
  // 修复前（scale 污染测量）：gap = 8 − 3.2 − 5.66 ≈ −0.86（扎进按钮）
  expect(r.apexGap, `箭头尖端距锚点应为 2.34px（实测 ${r.apexGap.toFixed(2)}）`).toBeGreaterThan(1.5)
  expect(r.apexGap).toBeLessThan(3.2)
  expect(r.overlap, '箭头不得与锚点按钮相交').toBe(false)
  await page.mouse.move(8, 8)
})

test('tooltip merge 直角三角贴角共边 8 向：直角点贴面板角点、两直角边共线、尖端正交指向锚点侧（真级联逐向验证）', async ({
  page,
}) => {
  await page.goto('/components/tooltip.html', { waitUntil: 'domcontentloaded' })
  // 几何断言必须量「静止态」：入场动画 oas-tooltip-in 为 scale(0.9)→scale(1)（默认 150ms），
  // 动画进行中 getBoundingClientRect 会拿到缩放后的盒子（≈0.9 倍）→ 三角/间距断言随机器快慢抖动
  // （组件源码亦记录该陷阱，其内部改用 offset* 规避）。此处关动画：reduced-motion 是组件已实现的
  // 标准分支（@media prefers-reduced-motion: reduce → animation: none），比「等动画播完」更确定。
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await up(page, '#tt-arrow-default')
  await page.evaluate(() => {
    // 锚点钉视口中央：排除 auto-adjust 翻转/避让对 8 向的干扰
    const host = document.querySelector('#tt-arrow-default')!
    const btn = host.querySelector('oas-button') as HTMLElement
    btn.style.position = 'fixed'
    btn.style.left = '560px'
    btn.style.top = '380px'
  })
  // 每向几何契约：cornerEdges 面板角点（tip rect 边）、edge 贴边腿位移（沿面板边向内 8px）、
  // tip 尖端位移（角点正交外探 8px 指向锚点侧）、flush 盒贴角（[箭头边, 面板边]）、
  // cornerProp 应置零的角 radius
  const cases: Array<{
    p: string
    cornerEdges: ['left' | 'right', 'top' | 'bottom']
    edge: [number, number]
    tip: [number, number]
    flush: Array<['left' | 'right' | 'top' | 'bottom', 'left' | 'right' | 'top' | 'bottom']>
    cornerProp: string
  }> = [
    {
      p: 'bottom-start',
      cornerEdges: ['left', 'top'],
      edge: [8, 0],
      tip: [0, -8],
      flush: [
        ['left', 'left'],
        ['bottom', 'top'],
      ],
      cornerProp: 'borderTopLeftRadius',
    },
    {
      p: 'bottom-end',
      cornerEdges: ['right', 'top'],
      edge: [-8, 0],
      tip: [0, -8],
      flush: [
        ['right', 'right'],
        ['bottom', 'top'],
      ],
      cornerProp: 'borderTopRightRadius',
    },
    {
      p: 'top-start',
      cornerEdges: ['left', 'bottom'],
      edge: [8, 0],
      tip: [0, 8],
      flush: [
        ['left', 'left'],
        ['top', 'bottom'],
      ],
      cornerProp: 'borderBottomLeftRadius',
    },
    {
      p: 'top-end',
      cornerEdges: ['right', 'bottom'],
      edge: [-8, 0],
      tip: [0, 8],
      flush: [
        ['right', 'right'],
        ['top', 'bottom'],
      ],
      cornerProp: 'borderBottomRightRadius',
    },
    {
      p: 'left-start',
      cornerEdges: ['right', 'top'],
      edge: [0, 8],
      tip: [8, 0],
      flush: [
        ['left', 'right'],
        ['top', 'top'],
      ],
      cornerProp: 'borderTopRightRadius',
    },
    {
      p: 'left-end',
      cornerEdges: ['right', 'bottom'],
      edge: [0, -8],
      tip: [8, 0],
      flush: [
        ['left', 'right'],
        ['bottom', 'bottom'],
      ],
      cornerProp: 'borderBottomRightRadius',
    },
    {
      p: 'right-start',
      cornerEdges: ['left', 'top'],
      edge: [0, 8],
      tip: [-8, 0],
      flush: [
        ['right', 'left'],
        ['top', 'top'],
      ],
      cornerProp: 'borderTopLeftRadius',
    },
    {
      p: 'right-end',
      cornerEdges: ['left', 'bottom'],
      edge: [0, -8],
      tip: [-8, 0],
      flush: [
        ['right', 'left'],
        ['bottom', 'bottom'],
      ],
      cornerProp: 'borderBottomLeftRadius',
    },
  ]
  // 每向量测：与旧实现逐字段一致（clip-path 顶点 → 页面坐标、直角顶点内积判定、盒贴角偏差、
  // 角 radius 置零），只把「等待」从页面内搬出——见下方收敛轮询注释。
  const measure = (c: (typeof cases)[number]) =>
    host.evaluate((el, c) => {
      const t = el.shadowRoot!.querySelector<HTMLElement>('[part="tip"]')!
      const arrow = t.querySelector<HTMLElement>('[data-popper-arrow]')!
      const tb = t.getBoundingClientRect()
      const ab = arrow.getBoundingClientRect()
      const cs = getComputedStyle(arrow)
      // clip-path polygon 顶点（百分比）→ 页面坐标
      let verts: number[][] = []
      const m = cs.clipPath && cs.clipPath.match(/polygon\(([^)]+)\)/)
      if (m) {
        verts = m[1]!.split(',').map((v) => {
          const [xs, ys] = v.trim().split(/\s+/)
          const fx = xs!.endsWith('%') ? (parseFloat(xs!) / 100) * ab.width : parseFloat(xs!)
          const fy = ys!.endsWith('%') ? (parseFloat(ys!) / 100) * ab.height : parseFloat(ys!)
          return [ab.left + fx, ab.top + fy]
        })
      }
      // 直角顶点（与另两顶点向量内积为 0）到面板角点的偏差
      const corner: [number, number] = [tb[c.cornerEdges[0]], tb[c.cornerEdges[1]]]
      let rv: number[] | null = null
      let others: number[][] = []
      if (verts.length === 3) {
        for (let i = 0; i < 3; i++) {
          const a = verts[(i + 1) % 3]!
          const b = verts[(i + 2) % 3]!
          const v = verts[i]!
          if (Math.abs((a[0]! - v[0]!) * (b[0]! - v[0]!) + (a[1]! - v[1]!) * (b[1]! - v[1]!)) < 0.01) {
            rv = v
            others = verts.filter((_, j) => j !== i)
          }
        }
      }
      const near = (v: number[], exp: [number, number]) =>
        Math.abs(v[0]! - (rv![0]! + exp[0])) <= 0.5 && Math.abs(v[1]! - (rv![1]! + exp[1])) <= 0.5
      return {
        p: c.p,
        actual: t.getAttribute('data-placement') ?? '',
        transformNone: cs.transform === 'none',
        hasPolygon: verts.length === 3,
        // 直角点与面板角点重合
        rdx: rv ? +(rv[0]! - corner[0]).toFixed(2) : NaN,
        rdy: rv ? +(rv[1]! - corner[1]).toFixed(2) : NaN,
        // 盒贴角：主轴边外悬 + 起止侧边线贴齐
        fdx: +c.flush.map(([ak, tk]) => ab[ak] - tb[tk])[0]!.toFixed(2),
        fdy: +c.flush.map(([ak, tk]) => ab[ak] - tb[tk])[1]!.toFixed(2),
        // 两直角边：一条沿面板边向内 8px（共边）、一条正交外探 8px 尖端（指向锚点侧）
        legsOk:
          rv !== null &&
          ((near(others[0]!, c.edge) && near(others[1]!, c.tip)) ||
            (near(others[0]!, c.tip) && near(others[1]!, c.edge))),
        cornerZero: getComputedStyle(t)[c.cornerProp as 'borderTopLeftRadius'] === '0px',
      }
    }, c)
  const host = page.locator('#tt-arrow-default')
  const results: Array<Awaited<ReturnType<typeof measure>>> = []
  for (const c of cases) {
    // 逐向换向 + 打开：aria-hidden / data-placement / data-arrow-position 均为组件 update() 的同步
    // attribute 写、定位同样是同步写——收敛不依赖任何渲染帧。
    await host.evaluate((el, p) => {
      el.setAttribute('placement', p)
      el.setAttribute('arrow-position', 'merge')
      el.setAttribute('open', '')
    }, c.p)
    // 语义收敛等待（替代旧「rAF×2 + 固定 60ms sleep」）：placement 已生效 + tip 打开 + tip/箭头
    // 矩形连续两次一致（定位落定）。旧等待在 firefox headless 满载下被引擎停帧/长节流时 rAF×2 链
    // 长时间不 resolve（页面内 await 悬挂），单测撞满 120s（flake 登记）；expect.poll 由测试进程
    // timer 驱动、逐轮读页面状态，与页面渲染帧解耦——满载只是多轮询几拍，不再有悬挂点。
    let prevKey: string | null = null
    await expect
      .poll(
        async () => {
          const key = await host.evaluate((el, p) => {
            const t = el.shadowRoot!.querySelector<HTMLElement>('[part="tip"]')!
            const a = t.querySelector<HTMLElement>('[data-popper-arrow]')
            if (!a || t.getAttribute('aria-hidden') !== 'false') return null
            if ((t.getAttribute('data-placement') ?? '') !== p) return null
            const tb = t.getBoundingClientRect()
            const ab = a.getBoundingClientRect()
            return `${p}|${[tb.left, tb.top, tb.width, tb.height, ab.left, ab.top, ab.width, ab.height]
              .map((v) => Math.round(v * 10))
              .join(',')}`
          }, c.p)
          const stable = key !== null && key === prevKey
          prevKey = key
          return stable
        },
        { message: `${c.p} 打开后几何应收敛（aria-hidden=false + data-placement 生效 + tip/箭头矩形两读一致）` },
      )
      .toBe(true)
    results.push(await measure(c))
    // 真级联逐向：先关闭再开下一向（收敛到 aria-hidden=true，替代旧固定 40ms sleep）
    await host.evaluate((el) => el.removeAttribute('open'))
    await expect
      .poll(() =>
        host.evaluate((el) => el.shadowRoot!.querySelector<HTMLElement>('[part="tip"]')!.getAttribute('aria-hidden')),
      )
      .toBe('true')
  }
  // 还原 demo 现场属性
  await host.evaluate((el) => {
    el.removeAttribute('arrow-position')
    el.setAttribute('placement', 'top')
  })
  for (const r of results) {
    expect(r.actual, `${r.p} 中置视口不应翻转`).toBe(r.p)
    expect(r.transformNone, `${r.p} 箭头不旋转（直角三角形态）`).toBe(true)
    expect(r.hasPolygon, `${r.p} clip-path 应裁出三角`).toBe(true)
    expect(Math.abs(r.rdx as number), `${r.p} 三角直角点应与面板角点重合 X`).toBeLessThanOrEqual(0.5)
    expect(Math.abs(r.rdy as number), `${r.p} 三角直角点应与面板角点重合 Y`).toBeLessThanOrEqual(0.5)
    expect(Math.abs(r.fdx as number), `${r.p} 箭头盒应贴角（主轴外悬/侧边贴齐）X`).toBeLessThanOrEqual(0.5)
    expect(Math.abs(r.fdy as number), `${r.p} 箭头盒应贴角（主轴外悬/侧边贴齐）Y`).toBeLessThanOrEqual(0.5)
    expect(r.legsOk, `${r.p} 直角边与面板边共边 + 尖端正交外探 8px 指向锚点侧`).toBe(true)
    expect(r.cornerZero, `${r.p} 对应角 radius 应置零`).toBe(true)
  }
})

// —— 缺陷回归：popover arrow-merge 箭头形态（与 tooltip merge 同款缺陷族）——
// 曾现缺陷：arrow-merge 沿用 8×8 方块 rotate(45deg) 旋转菱形、菱心骑在面板角点上、尖端
// 沿 45° 斜向凸出——不指向锚点，观感「怪」；且旧规则基向前缀匹配 + 半宽 -4px 骑角，
// over-constrained 下 *-end 让位边失效。改为直角三角贴角共边（通用形态）：不旋转
// 方块整悬面板外贴角 + clip-path 裁直角三角——直角顶点贴面板角点，两直角边与面板角两边
// 共线，尖端正交外探 8px 指向锚点侧。popover 面板有 1px 描边：箭头贴角让位 1px（直角
// 顶点压进面板描边带 1px、起止侧边对齐面板边），两条直角边描边（--pop-border）与面板
// 描边带共带续接，斜边不描边。

test('tooltip 窄气泡圆角封顶：空内容 16px 气泡 radius 收到 (16−11.31)/2≈2.34px，箭头底边与直边段齐宽', async ({
  page,
}) => {
  await page.goto('/components/tooltip.html', { waitUntil: 'domcontentloaded' })
  // 几何断言需静止态（tip 宽度用 gBCR 量测）：reduced-motion 关闭入场动画，组件已实现该标准分支
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.waitForFunction(
    () => {
      const h = Array.from(document.querySelectorAll('oas-tooltip')).find((x) => x.textContent?.includes('无内容提示'))
      return h?.shadowRoot != null
    },
    undefined,
    { timeout: 15000 },
  )
  const host = page.locator('oas-tooltip', { hasText: '无内容提示' })
  await host.locator(':scope > oas-button').scrollIntoViewIfNeeded()
  await host.evaluate((el) => el.setAttribute('open', ''))
  // reduced-motion 已关入场动画（组件标准分支）：等打开态就绪即静止态（offset* 不受动画影响，取收敛值）
  await expect(host.locator('[part="tip"]')).toHaveAttribute('aria-hidden', 'false')
  const r = await host.evaluate((el) => {
    const t = el.shadowRoot!.querySelector<HTMLElement>('[part="tip"]')!
    const arrow = t.querySelector<HTMLElement>('[data-popper-arrow]')!
    const tb = t.getBoundingClientRect()
    const ab = arrow.getBoundingClientRect()
    return {
      width: tb.width,
      crossVar: t.style.getPropertyValue('--oas-tip-cross'),
      radius: parseFloat(getComputedStyle(t).borderRadius),
      arrowW: ab.width,
    }
  })
  expect(r.width, '空内容气泡应只有 padding 宽（16px）').toBeCloseTo(16, 0)
  expect(r.crossVar, 'position() 应写入交叉轴布局尺寸').toBe('16px')
  expect(r.radius, `radius 应封顶 2.34px（实测 ${r.radius}）`).toBeCloseTo(2.34, 1)
  expect(r.arrowW).toBeCloseTo(16.97, 1)
  await host.evaluate((el) => el.removeAttribute('open'))
})

// —— dropdown 箭头——
// 面板带指向触发元素的箭头（默认显示）；arrow="false" 隐藏（骨架保留）。

// —— 增强批（2026-09 拍板清单）浏览器回归：滚动关闭 / 外点关闭 / label / follow-cursor / width / 事件来源 ——

test('tooltip 增强-close-on-scroll：容器滚动 → 打开中的 tooltip 关闭（demo 可见反馈）', async ({ page }) => {
  await page.goto('/components/tooltip.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-tooltip[close-on-scroll]')
  const host = page.locator('oas-tooltip[close-on-scroll]')
  await host.evaluate((el) => {
    const tip = el.shadowRoot!.querySelector<HTMLElement>('[part="tip"]')!
    const box = el.closest('.tt-scrollbox')
    ;(el as HTMLElement).setAttribute('open', '')
    if (box) box.scrollTop = 160
    void tip
  })
  await page.waitForFunction(() => !document.querySelector('oas-tooltip[close-on-scroll]')?.hasAttribute('open'))
  // 再滚动一次不抛错、保持关闭（监听已随关闭卸载；close-on-scroll 只关不开，无新状态可等）
  await host.evaluate((el) => {
    const box = el.closest('.tt-scrollbox')
    if (box) box.scrollTop = 10
  })
  const closed = await host.evaluate((el) => !el.hasAttribute('open'))
  expect(closed, '滚动关闭后 tooltip 应保持关闭').toBe(true)
})

test('tooltip 增强-click 外点关闭：document pointerdown（浮层/锚点外）→ 关闭', async ({ page }) => {
  await page.goto('/components/tooltip.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#tt-outside')
  const host = page.locator('#tt-outside')
  // 点击触发打开
  await host.locator(':scope > oas-button').click()
  await page.waitForFunction(() => {
    const t = document.querySelector('#tt-outside')
    return t?.shadowRoot?.querySelector('[part="tip"]')?.getAttribute('aria-hidden') === 'false'
  })
  const statusOpen = await page.evaluate(() => document.querySelector('#tt-outside-status')?.textContent ?? '')
  expect(statusOpen, 'demo 状态 tag 应反馈 open').toContain('open')
  // 外点（document 上 pointerdown，命中浮层与锚点之外）
  await page.evaluate(() => {
    document.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
  })
  await page.waitForFunction(() => !document.querySelector('#tt-outside')?.hasAttribute('open'))
  const statusClosed = await page.evaluate(() => document.querySelector('#tt-outside-status')?.textContent ?? '')
  expect(statusClosed).toContain('closed')
})

test('tooltip 增强-a11y="label"：打开挂 aria-labelledby、关闭还原（宿主 aria-label 不被覆盖）', async ({ page }) => {
  await page.goto('/components/tooltip.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#tt-label')
  const host = page.locator('#tt-label')
  // 打开（labelOpen 按钮走受控）
  await page.evaluate(() => {
    const t = document.querySelector('#tt-label')
    t?.setAttribute('open', '')
  })
  await page.waitForFunction(() => {
    const h = document.querySelector('#tt-label') as HTMLElement | null
    const anchor = h?.querySelector(':scope > *') as HTMLElement | null
    return !!anchor?.getAttribute('aria-labelledby')
  })
  const r = await page.evaluate(() => {
    const h = document.querySelector('#tt-label') as HTMLElement
    const anchor = h.querySelector(':scope > *') as HTMLElement
    return {
      labelledby: anchor.getAttribute('aria-labelledby'),
      describedby: anchor.getAttribute('aria-describedby'),
      ariaLabel: anchor.getAttribute('aria-label'), // 宿主自设，不得被覆盖
      status: document.querySelector('#tt-label-status')?.textContent ?? '',
    }
  })
  expect(r.labelledby, 'label 模式应挂 aria-labelledby').toMatch(/^oas-tooltip-tip-[0-9a-z]+$/)
  expect(r.describedby).toBeNull()
  expect(r.ariaLabel, '宿主 aria-label 不被覆盖').toBe('收藏按钮')
  expect(r.status).toContain('aria: oas-tooltip-tip')
  // 关闭 → aria-labelledby 还原移除
  await page.evaluate(() => {
    const t = document.querySelector('#tt-label')
    t?.removeAttribute('open')
  })
  await page.waitForFunction(() => {
    const h = document.querySelector('#tt-label') as HTMLElement | null
    const anchor = h?.querySelector(':scope > *') as HTMLElement | null
    return !anchor?.hasAttribute('aria-labelledby')
  })
  const ariaLabelAfter = await page.evaluate(() => {
    const h = document.querySelector('#tt-label') as HTMLElement
    const anchor = h.querySelector(':scope > *') as HTMLElement
    return anchor.getAttribute('aria-label')
  })
  expect(ariaLabelAfter).toBe('收藏按钮')
})

test('tooltip 增强-follow-cursor：区域内移动 → 浮层跟随光标（几何随光标变化）', async ({ page }) => {
  await page.goto('/components/tooltip.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#tt-fc')
  const area = page.locator('#tt-fc .tt-area')
  await area.scrollIntoViewIfNeeded()
  // 等滚动静默的真实信号：连续两次 boundingBox 一致（坐标用于后续 mouse.move/pointermove）
  let prevAreaBox: { x: number; y: number } | null = null
  await expect
    .poll(async () => {
      const b = (await area.boundingBox())!
      const stable = prevAreaBox !== null && Math.abs(b.x - prevAreaBox.x) < 0.5 && Math.abs(b.y - prevAreaBox.y) < 0.5
      prevAreaBox = { x: b.x, y: b.y }
      return stable
    })
    .toBe(true)
  const box = (await area.boundingBox())!
  // 悬停进入区域中部 → 打开；随后左右移动 → 浮层 left 跟随变化
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.waitForFunction(() => {
    const t = document.querySelector('#tt-fc')
    const tip = t?.shadowRoot?.querySelector<HTMLElement>('[part="tip"]')
    return tip?.getAttribute('aria-hidden') === 'false' && tip.style.left !== ''
  })
  const left1 = await page.evaluate(() => {
    const t = document.querySelector('#tt-fc')!
    return t.shadowRoot!.querySelector<HTMLElement>('[part="tip"]')!.style.left
  })
  // 向左移动 120px（直接派发 pointermove 驱动 follow-cursor 通道，避免鼠标经过边缘的时序抖动）
  await page.evaluate(
    ({ x, y }) => {
      const area = document.querySelector('#tt-fc .tt-area')!
      area.dispatchEvent(
        new PointerEvent('pointermove', {
          bubbles: true,
          clientX: x,
          clientY: y,
          pointerType: 'mouse',
        }),
      )
    },
    { x: box.x + box.width / 2 - 120, y: box.y + box.height / 2 },
  )
  // follow-cursor 更新按帧节流：轮询到「向左移动 → left 减小」成立（替代固定 120ms，避免 CI 慢时漏更新）
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const t = document.querySelector('#tt-fc')!
          return parseFloat(t.shadowRoot!.querySelector<HTMLElement>('[part="tip"]')!.style.left)
        }),
      { message: '浮层应随光标移动而改变位置' },
    )
    .toBeLessThan(parseFloat(left1))
})

test('tooltip 增强-width="trigger"：浮层宽度与触发按钮同宽', async ({ page }) => {
  await page.goto('/components/tooltip.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-tooltip[width="trigger"]')
  const host = page.locator('oas-tooltip[width="trigger"]')
  await host.locator(':scope > oas-button').scrollIntoViewIfNeeded()
  await host.evaluate((el) => el.setAttribute('open', ''))
  await page.waitForFunction(() => {
    const h = document.querySelector('oas-tooltip[width="trigger"]')
    const tip = h?.shadowRoot?.querySelector<HTMLElement>('[part="tip"]')
    return tip?.getAttribute('aria-hidden') === 'false'
  })
  const r = await host.evaluate((el) => {
    const tip = el.shadowRoot!.querySelector<HTMLElement>('[part="tip"]')!
    const anchor = el.querySelector(':scope > *')!
    return {
      tipW: tip.offsetWidth,
      anchorW: (anchor as HTMLElement).offsetWidth,
      inlineW: tip.style.width,
    }
  })
  // .tip 为 border-box：内联宽（锚点 gBCR 宽，可能小数）与视觉宽一致
  expect(Math.abs(parseFloat(r.inlineW) - r.anchorW), '内联宽度应对齐锚点宽度').toBeLessThanOrEqual(1)
  expect(Math.abs(r.tipW - r.anchorW), '浮层实际宽度 ≈ 触发元素宽度').toBeLessThanOrEqual(1)
})

test('tooltip 无空格长串在 max-width 内断行不溢出（overflow-wrap: anywhere）', async ({ page }) => {
  // 用户实测：ellipsis middle 示例的长路径在 tooltip 内溢出浮层边界——缺 overflow-wrap。
  await page.goto('/components/ellipsis.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-ellipsis')
  const r = await page.evaluate(async () => {
    const el = [...document.querySelectorAll<HTMLElement>('oas-ellipsis')].find((e) =>
      (e.getAttribute('text') ?? '').includes('/'),
    )
    if (!el) return null
    // VitePress 2 的正文列更宽，原 demo 的长路径在部分视口下可能不再溢出；
    // 收窄到固定宽度，确保测试验证的是 tooltip 断行规则而不是页面列宽。
    el.style.maxWidth = '240px'
    // 等 ResizeObserver/布局帧决定溢出并挂载 tooltip
    await new Promise((r2) => setTimeout(r2, 120))
    const tip = el.shadowRoot!.querySelector('oas-tooltip')
    if (!tip) return null
    // 强制打开浮层（hover 等价路径）
    tip.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true, composed: true }))
    await new Promise((r2) => setTimeout(r2, 400))
    const box = tip.shadowRoot!.querySelector('.tip')
    if (!box) return null
    const rect = box.getBoundingClientRect()
    return {
      width: rect.width,
      overflowWrap: getComputedStyle(box).overflowWrap,
      scrollW: (box as HTMLElement).scrollWidth,
    }
  })
  expect(r!.width, '应找到带长路径的 ellipsis 示例与 tooltip').toBe(240)
  expect(r!.overflowWrap).toBe('anywhere')
  expect(r!.scrollW - r!.width, '内容不超出浮层盒').toBeLessThanOrEqual(2)
})

// ================= 三角箭头（显式 width/height token → 真实三角几何） =================
// 历史：非等宽高矩形直接 rotate(45deg) 畸变——22×8 旋转后外接盒 (22+8)/√2≈21.2px 变胖
// 菱形且半对角超默认 offset 压到触发器；8×20+圆角旋转后四顶点偏心、四角逐个变圆成歪斜疙瘩。
// 契约：width=底边宽、height=三角高、底边贴齐面板边、radius 只圆尖端；三角主轴尺寸
// 超过 offset 时面板间距自动抬高（尖端与触发器至少留 2px）。fixture 通道（自建 DOM +
// 真实 dist ESM），锚点 fixed 定位排除滚动/避让干扰；误差量在浏览器侧现算（OS 无关）。

/** 打开 fixture 页里的三角箭头 tooltip（reduced-motion 关入场动画 → 打开即静止态） */
async function openTri(page: import('@playwright/test').Page, id: string): Promise<void> {
  await up(page, `#${id}`)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.hover(`#${id}-btn`)
  await expect(page.locator(`#${id} [part="tip"]`)).toHaveAttribute('aria-hidden', 'false', { timeout: 5000 })
}

/** 单向几何量测（相对量）：盒尺寸 / 变换 / 底边贴边误差 / 间距 / 居中误差 / 尖端间隙 / 相交 */
interface TriGeom {
  placement: string
  shape: string | null
  w: number
  h: number
  transform: string
  clip: string
  baseErr: number
  gap: number
  apexGap: number
  overlap: boolean
  centerErr: number
}

function triMeasureExpr(id: string): string {
  // 传给 page.evaluate 的是字符串：浏览器按原生 JS 解析，不得写任何 TS 语法（! 断言 / 类型标注）
  return `(() => {
    const t = document.querySelector('#${id}').shadowRoot.querySelector('[part="tip"]')
    const arrow = t.querySelector('[data-popper-arrow]')
    const anchor = document.querySelector('#${id}-btn')
    const tb = t.getBoundingClientRect()
    const ab = arrow.getBoundingClientRect()
    const bb = anchor.getBoundingClientRect()
    const p = t.getAttribute('data-placement') || ''
    const vert = p.startsWith('top') || p.startsWith('bottom')
    // 底边贴边误差（底边=靠面板侧的盒缘，与 bottom 系「盒底贴面板顶」同构）：
    // bottom 系底边=盒底 vs 面板顶；top 系盒顶 vs 面板底；
    // left 系（面板在左、箭头朝右，right:-W → 盒左缘=面板右缘）盒左 vs 面板右；
    // right 系（面板在右、箭头朝左，left:-W → 盒右缘=面板左缘）盒右 vs 面板左
    const baseErr = p.startsWith('bottom') ? Math.abs(ab.bottom - tb.top)
      : p.startsWith('top') ? Math.abs(ab.top - tb.bottom)
      : p.startsWith('left') ? Math.abs(ab.left - tb.right)
      : Math.abs(ab.right - tb.left)
    // 面板与触发器的主轴间距（gap 补偿后）
    const gap = p.startsWith('bottom') ? tb.top - bb.bottom
      : p.startsWith('top') ? bb.top - tb.bottom
      : p.startsWith('left') ? bb.left - tb.right
      : tb.left - bb.right
    // 尖端到触发器边缘的正向间隙（bottom 系尖端=盒顶）
    const apexGap = p.startsWith('bottom') ? ab.top - bb.bottom
      : p.startsWith('top') ? bb.top - ab.bottom
      : p.startsWith('left') ? bb.left - ab.right
      : ab.left - bb.right
    return {
      placement: p,
      shape: t.getAttribute('data-arrow-shape'),
      w: ab.width,
      h: ab.height,
      transform: getComputedStyle(arrow).transform,
      clip: getComputedStyle(arrow).clipPath,
      baseErr,
      gap,
      apexGap,
      overlap: !(ab.right <= bb.left || ab.left >= bb.right || ab.bottom <= bb.top || ab.top >= bb.bottom),
      centerErr: vert ? Math.abs((ab.left + ab.right) / 2 - (tb.left + tb.right) / 2)
        : Math.abs((ab.top + ab.bottom) / 2 - (tb.top + tb.bottom) / 2),
    }
  })()`
}

test('tooltip 三角箭头 22×8（bottom）：盒 22×8 不旋转、底边贴面板顶边、尖端距触发器 ≥1.5px 不相交', async ({
  page,
}) => {
  const errors = await gotoFixture(page, {
    waitFor: ['oas-tooltip', 'oas-button'],
    body: `<div style="position:fixed;left:430px;top:340px"><oas-tooltip id="tt-tri-wide" placement="bottom" style="--oas-tooltip-arrow-width:22px;--oas-tooltip-arrow-height:8px"><oas-button id="tt-tri-wide-btn">宽扁</oas-button></oas-tooltip></div>`,
  })
  await openTri(page, 'tt-tri-wide')
  const r = await page.evaluate<TriGeom>(triMeasureExpr('tt-tri-wide'))
  expect(r.placement).toBe('bottom')
  expect(r.shape, '显式设置两 token → 三角形态激活').toBe('triangle')
  expect(r.w, '三角底边宽 = 22（宽扁不再胖菱形畸变）').toBeCloseTo(22, 1)
  expect(r.h, '三角高 = 8').toBeCloseTo(8, 1)
  expect(r.transform, '三角不旋转（rotate(45deg) 是历史畸变根源）').toBe('none')
  expect(r.baseErr, '底边贴齐面板顶边').toBeLessThanOrEqual(0.5)
  expect(r.apexGap, `尖端距触发器 ≥1.5px（实测 ${r.apexGap.toFixed(2)}）`).toBeGreaterThanOrEqual(1.5)
  expect(r.overlap, '箭头不得与触发器相交').toBe(false)
  expect(r.centerErr, '箭头居面板中线').toBeLessThanOrEqual(0.5)
  expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
})

test('tooltip 三角箭头 8×20 + 圆角 3px（bottom）：间距自动抬高 ≥22px 防尖端压按钮、尖端圆角 path、居中不偏心', async ({
  page,
}) => {
  const errors = await gotoFixture(page, {
    waitFor: ['oas-tooltip', 'oas-button'],
    body: `<div style="position:fixed;left:430px;top:340px"><oas-tooltip id="tt-tri-tall" placement="bottom" style="--oas-tooltip-arrow-width:8px;--oas-tooltip-arrow-height:20px;--oas-tooltip-arrow-radius:3px"><oas-button id="tt-tri-tall-btn">窄高</oas-button></oas-tooltip></div>`,
  })
  await openTri(page, 'tt-tri-tall')
  const r = await page.evaluate<TriGeom>(triMeasureExpr('tt-tri-tall'))
  expect(r.shape).toBe('triangle')
  expect(r.w, '盒宽 8（旋转矩形会外接放大到 ~19.8）').toBeCloseTo(8, 1)
  expect(r.h, '盒高 20').toBeCloseTo(20, 1)
  expect(r.transform).toBe('none')
  expect(r.clip.startsWith('path('), 'radius>0 → 尖端圆角像素 path（底边两角直角贴边）').toBe(true)
  expect(r.gap, `面板间距自动抬到 ≥22（max(offset, 高20+2)，实测 ${r.gap.toFixed(2)}）`).toBeGreaterThanOrEqual(21.5)
  expect(r.overlap, '高箭头尖端不得压按钮').toBe(false)
  expect(r.centerErr, '窄箭头水平居中不偏心（旋转矩形会偏心 ~4.24px）').toBeLessThanOrEqual(0.5)
  expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
})

test('tooltip 三角箭头四向 16×10：底边均贴齐对应面板边、主轴间距按向补偿（垂直 ≥12 / 水平 ≥18）', async ({ page }) => {
  const token = '--oas-tooltip-arrow-width:16px;--oas-tooltip-arrow-height:10px'
  const host = (id: string, p: string, x: number, y: number): string =>
    `<div style="position:fixed;left:${x}px;top:${y}px"><oas-tooltip id="${id}" placement="${p}" style="${token}"><oas-button id="${id}-btn">${p}</oas-button></oas-tooltip></div>`
  const errors = await gotoFixture(page, {
    waitFor: ['oas-tooltip', 'oas-button'],
    body:
      host('tt-tri-top', 'top', 220, 430) +
      host('tt-tri-bottom', 'bottom', 520, 250) +
      host('tt-tri-left', 'left', 680, 400) +
      host('tt-tri-right', 'right', 340, 400),
  })
  const verticalMin = 11.5 // gap = max(10, 高10+2) = 12
  const horizontalMin = 17.5 // gap = max(10, 宽16+2) = 18
  for (const [id, gapMin] of [
    ['tt-tri-top', verticalMin],
    ['tt-tri-bottom', verticalMin],
    ['tt-tri-left', horizontalMin],
    ['tt-tri-right', horizontalMin],
  ] as const) {
    await openTri(page, id)
    const r = await page.evaluate<TriGeom>(triMeasureExpr(id))
    expect(r.placement, `${id} 不翻转`).toBe(id.replace('tt-tri-', ''))
    expect(r.shape, `${id} 三角形态`).toBe('triangle')
    expect(r.w, `${id} 底边宽 16`).toBeCloseTo(16, 1)
    expect(r.h, `${id} 三角高 10`).toBeCloseTo(10, 1)
    expect(r.transform, `${id} 不旋转`).toBe('none')
    expect(r.baseErr, `${id} 底边贴齐对应面板边`).toBeLessThanOrEqual(0.5)
    expect(r.gap, `${id} 主轴间距按向补偿 ≥${gapMin + 0.5}（实测 ${r.gap.toFixed(2)}）`).toBeGreaterThanOrEqual(gapMin)
    expect(r.overlap, `${id} 箭头不压触发器`).toBe(false)
  }
  expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
})

test('tooltip 三角箭头 align-offset 32px（bottom-start + 16×10）：三角左缘距面板左缘 32px', async ({ page }) => {
  const errors = await gotoFixture(page, {
    waitFor: ['oas-tooltip', 'oas-button'],
    body: `<div style="position:fixed;left:430px;top:340px"><oas-tooltip id="tt-tri-off" placement="bottom-start" style="--oas-tooltip-arrow-width:16px;--oas-tooltip-arrow-height:10px;--oas-tooltip-arrow-align-offset:32px"><oas-button id="tt-tri-off-btn">offset</oas-button></oas-tooltip></div>`,
  })
  await openTri(page, 'tt-tri-off')
  const r = await page.evaluate<{
    placement: string
    shape: string | null
    w: number
    h: number
    leftInsetErr: number
  }>(`(() => {
    const t = document.querySelector('#tt-tri-off').shadowRoot.querySelector('[part="tip"]')
    const arrow = t.querySelector('[data-popper-arrow]')
    const tb = t.getBoundingClientRect()
    const ab = arrow.getBoundingClientRect()
    return {
      placement: t.getAttribute('data-placement'),
      shape: t.getAttribute('data-arrow-shape'),
      w: ab.width,
      h: ab.height,
      leftInsetErr: Math.abs(ab.left - tb.left - 32),
    }
  })()`)
  expect(r.placement).toBe('bottom-start')
  expect(r.shape).toBe('triangle')
  expect(r.w).toBeCloseTo(16, 1)
  expect(r.h).toBeCloseTo(10, 1)
  expect(r.leftInsetErr, '三角左缘距面板左缘 32px（align-offset 对三角生效）').toBeLessThanOrEqual(0.7)
  expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
})

// 移动端专项 P3 回归：coarse pointer 下 hover 触发降级为 tap 切换（iPhone 触屏仿真）
test.describe('触屏降级（P3，iPhone 仿真）', () => {
  // iPhone 13 触屏仿真（defaultBrowserType 不可在 describe 内 use，逐项展开）
  test.use({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 3,
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 15_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.0 Mobile/15E148 Safari/604.1',
  })

  test('coarse pointer：hover 不打开，点按锚点 tap 切换开/关，外点关闭', async ({ page }) => {
    await page.goto('/components/tooltip.html', { waitUntil: 'domcontentloaded' })
    await up(page, '#tt-coarse-tap')
    const tipState = () =>
      page.evaluate(() =>
        document
          .querySelector('#tt-coarse-tap')
          ?.shadowRoot?.querySelector('[part="tip"]')
          ?.getAttribute('aria-hidden'),
      )
    // 指针悬停（触屏仿真下 tap 会合成 hover）不再打开：hover-delay 150ms 的「不发生」断言
    // 没有任何可等待的 DOM 信号（正常路径不产生任何状态变化），只能限时观察。
    // audit-exception: hover 不打开为否定断言，无可等待信号；250ms = hover-delay 150ms + 100ms 派发余量
    const btn = page.locator('#tt-coarse-tap button')
    await btn.scrollIntoViewIfNeeded()
    const box = (await btn.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.waitForTimeout(250)
    expect(await tipState(), '触屏下 hover 不得打开 tooltip').toBe('true')
    // 点按打开
    await page.tap('#tt-coarse-tap button')
    await page.waitForFunction(
      () =>
        document
          .querySelector('#tt-coarse-tap')
          ?.shadowRoot?.querySelector('[part="tip"]')
          ?.getAttribute('aria-hidden') === 'false',
      { timeout: 5000 },
    )
    // 再点按关闭
    await page.tap('#tt-coarse-tap button')
    await page.waitForFunction(
      () =>
        document
          .querySelector('#tt-coarse-tap')
          ?.shadowRoot?.querySelector('[part="tip"]')
          ?.getAttribute('aria-hidden') === 'true',
      { timeout: 5000 },
    )
    // 再次打开后外点关闭（light dismiss）
    await page.tap('#tt-coarse-tap button')
    await page.waitForFunction(
      () =>
        document
          .querySelector('#tt-coarse-tap')
          ?.shadowRoot?.querySelector('[part="tip"]')
          ?.getAttribute('aria-hidden') === 'false',
      { timeout: 5000 },
    )
    // 外点坐标取视口右缘安全区：面板钳制贴左缘（x=4 起、宽约 170），x=6 仍落在面板上
    //（Chromium 命中菜单项触发选择关、Firefox 命中容器不关——外点语义两引擎不一致，实抓）
    await page.touchscreen.tap(page.viewportSize()!.width - 12, Math.floor(page.viewportSize()!.height / 2))
    await page.waitForFunction(
      () =>
        document
          .querySelector('#tt-coarse-tap')
          ?.shadowRoot?.querySelector('[part="tip"]')
          ?.getAttribute('aria-hidden') === 'true',
      { timeout: 5000 },
    )
  })
})
