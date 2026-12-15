// manager 右键菜单浮层 portal 语义回归（缺省即 on，实例上显式写出 portal="on" 为语义自明；
// 原位路径由 tabs.spec.ts 的 portal=off patch + 单测 oas-tabs-manager-portal.test.ts 覆盖）：
// - transform 捕获祖先下右键菜单落位 body 级宿主、fixed 坐标定位精确（视口坐标，不被
//   捕获祖先改写包含块）、键盘 ↑/↓ roving 正常、Escape 关闭还原宿主 shadow、宿主回收
//   无孤儿、全程 console 零告警。
import { test, expect } from '@playwright/test'
import { up } from './helpers'

/** 注入带 transform 捕获祖先的 tabs 实例（context-menu；portal 缺省即 on，显式写出为语义自明） */
async function mountCaptured(page: import('@playwright/test').Page): Promise<void> {
  await page.goto('/components/tabs.html', { waitUntil: 'domcontentloaded' })
  await page.evaluate(() => {
    const box = document.createElement('div')
    box.id = 'ctx-portal-capture'
    // transform 建立捕获祖先：原位 fixed 面板的包含块会被改写为本盒（portal 待消解的根源）
    box.style.cssText = 'position: relative; transform: translate(180px, 120px); margin: 24px 0;'
    const el = document.createElement('oas-tabs')
    el.id = 'tabs-ctx-portal'
    el.setAttribute('context-menu', '')
    el.setAttribute('portal', 'on')
    el.innerHTML = `
      <oas-tab-panel label="仪表盘" value="a"><p>内容一</p></oas-tab-panel>
      <oas-tab-panel label="订单" value="b"><p>内容二</p></oas-tab-panel>
      <oas-tab-panel label="商品" value="c"><p>内容三</p></oas-tab-panel>
    `
    box.appendChild(el)
    document.body.appendChild(box)
    // 注入实例贴文档末尾时受最大滚动限制只能停在视口下部（右键会触发视口夹取）——
    // 尾部补一块滚动余量，让标签能滚进视口中部（夹取不触发的确定几何）
    const spacer = document.createElement('div')
    spacer.id = 'ctx-portal-spacer'
    spacer.style.cssText = 'height: 70vh;'
    document.body.appendChild(spacer)
  })
  await up(page, 'oas-tabs#tabs-ctx-portal')
}

/** 真实右键标签（用户级手势），返回点击视口坐标 */
async function rightClickTab(page: import('@playwright/test').Page, value: string): Promise<{ x: number; y: number }> {
  const box = await page.evaluate((v) => {
    const el = document.querySelector('oas-tabs#tabs-ctx-portal')!
    // 注入实例位于页面内容末尾（长页首屏外）：先滚入视口；文档末端滚动余量不足时标签
    // 只能到视口下部（点击会触发视口夹取），再补滚把标签中心送到视口中部（夹取不触发）
    el.scrollIntoView({ block: 'center' })
    const tab = el.shadowRoot!.querySelector<HTMLElement>(`[role="tab"][data-value="${v}"]`)!
    const r = tab.getBoundingClientRect()
    const dy = r.top + r.height / 2 - window.innerHeight / 2
    if (Math.abs(dy) > 40) window.scrollBy(0, dy)
    const r2 = tab.getBoundingClientRect()
    return { x: r2.left + r2.width / 2, y: r2.top + r2.height / 2 }
  }, value)
  await page.mouse.click(box.x, box.y, { button: 'right' })
  return box
}

/**
 * 把注入实例钉到视口右下缘并真实右键末位标签（用户级手势），返回点击视口坐标。
 * fixed 钉位绕开滚动几何：盒贴视口右下角 2px，末位标签随之落到视口下部偏右，
 * 光标坐标必然越过未夹取落点上限（Math.min 分支必经），触发视口夹取的确定几何。
 */
async function rightClickBottomRight(page: import('@playwright/test').Page): Promise<{ x: number; y: number }> {
  const box = await page.evaluate(() => {
    document.getElementById('ctx-portal-capture')!.style.cssText = 'position: fixed; right: 2px; bottom: 2px;'
    const el = document.querySelector('oas-tabs#tabs-ctx-portal')!
    const tabs = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[role="tab"]')]
    const tab = tabs[tabs.length - 1]!
    const r = tab.getBoundingClientRect()
    // 点击点取标签 bbox 右下角内缩 2px：既命中元素（委托判目标需要）又贴近视口右下缘
    return {
      x: Math.min(r.right - 2, window.innerWidth - 2),
      y: Math.min(r.bottom - 2, window.innerHeight - 2),
    }
  })
  await page.mouse.click(box.x, box.y, { button: 'right' })
  return box
}

/** 等待 portal 宿主出现并返回菜单探测结果 */
async function probeMenu(page: import('@playwright/test').Page) {
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-tabs-context-menu').length > 0, null, {
    timeout: 5000,
  })
  return page.evaluate(() => {
    const host = document.querySelector<HTMLElement>('.oas-portal-tabs-context-menu')!
    const menu = host.shadowRoot!.querySelector<HTMLElement>('.ctx-menu')!
    const r = menu.getBoundingClientRect()
    return {
      hostCount: document.querySelectorAll('.oas-portal-tabs-context-menu').length,
      inHostShadow: host.shadowRoot!.contains(menu),
      hidden: menu.hidden,
      left: r.left,
      top: r.top,
      width: r.width,
      height: r.height,
      itemTexts: [...menu.querySelectorAll<HTMLElement>('.ctx-item')].map((i) => i.textContent ?? ''),
      restoredInShadow:
        document.querySelector('oas-tabs#tabs-ctx-portal')!.shadowRoot!.querySelector('.ctx-menu') == null,
    }
  })
}

test('manager 右键菜单 portal="on"：transform 捕获祖先下定位精确 + 键盘 ↑/↓ + Escape 关闭还原 + console 零告警', async ({
  page,
}) => {
  const consoleIssues: string[] = []
  page.on('console', (m) => {
    // Firefox 对滚动联动定位的引擎级性能提示是浏览器噪声（非组件缺陷），
    // 与 workbench / table 等 spec 同口径过滤；其余 warning 仍全部计入
    if (/scroll-linked positioning effect/i.test(m.text())) return
    if (m.type() === 'error' || m.type() === 'warning') consoleIssues.push(`${m.type()}: ${m.text()}`)
  })
  page.on('pageerror', (e) => consoleIssues.push(`pageerror: ${e.message}`))

  await mountCaptured(page)
  const click = await rightClickTab(page, 'b')
  const m = await probeMenu(page)

  // 落位与结构
  expect(m.hostCount, '单个 portal 宿主（body 级）').toBe(1)
  expect(m.inHostShadow, '菜单在宿主 shadow 内').toBe(true)
  expect(m.hidden, '开态').toBe(false)
  expect(m.restoredInShadow, '搬运单元整体迁移（组件 shadow 无开态菜单）').toBe(true)
  expect(m.itemTexts[0], '菜单项文案（新建置顶）').toContain('新建')

  // 定位精确：fixed 坐标 = 光标坐标经视口夹取（4px 边距）。夹取期望由视口几何现算——
  // 被捕获祖先改写包含块时面板会按 transform 平移错位 180/120px，与夹取期望必然偏离，
  // ±2px 断言即区分两种命运
  const vp = await page.evaluate(() => ({ w: window.innerWidth, h: window.innerHeight }))
  const expectedLeft = Math.min(Math.max(click.x, 4), vp.w - m.width - 4)
  const expectedTop = Math.min(Math.max(click.y, 4), vp.h - m.height - 4)
  expect(Math.abs(m.left - expectedLeft), 'left 贴夹取后的光标 x（视口坐标不被捕获祖先改写）').toBeLessThanOrEqual(2)
  expect(Math.abs(m.top - expectedTop), 'top 贴夹取后的光标 y（视口坐标不被捕获祖先改写）').toBeLessThanOrEqual(2)

  // 键盘 roving：打开即聚焦首项，ArrowDown/ArrowUp 在项间移动
  const activeText = () =>
    page.evaluate(() => {
      let e: Element | null = document.activeElement
      while (e && e.shadowRoot && e.shadowRoot.activeElement) e = e.shadowRoot.activeElement
      return e?.textContent ?? ''
    })
  expect(await activeText(), '打开即聚焦首项').toContain('新建')
  await page.keyboard.press('ArrowDown')
  expect(await activeText(), 'ArrowDown 到第二项').toContain('关闭')
  await page.keyboard.press('ArrowUp')
  expect(await activeText(), 'ArrowUp 回首项').toContain('新建')

  // Escape 关闭：宿主回收 + 面板还原组件 shadow（hidden 常驻）
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-tabs-context-menu').length === 0, null, {
    timeout: 5000,
  })
  const restored = await page.evaluate(() => {
    const el = document.querySelector('oas-tabs#tabs-ctx-portal')!
    const menu = el.shadowRoot!.querySelector<HTMLElement>('.ctx-menu')!
    return { inShadow: true, hidden: menu.hasAttribute('hidden') }
  })
  expect(restored.hidden, '还原后隐藏常驻（复用同一节点）').toBe(true)

  // 再开正常（会话重建），随后 console 零告警
  await rightClickTab(page, 'b')
  expect((await probeMenu(page)).hostCount).toBe(1)
  expect(consoleIssues, '全程 console 零 error/warning').toEqual([])
})

test('manager 右键菜单 portal="on"：宿主点击不误关（外点判定含宿主）+ 菜单项操作后还原', async ({ page }) => {
  const consoleIssues: string[] = []
  page.on('console', (m) => {
    // Firefox 对滚动联动定位的引擎级性能提示是浏览器噪声（非组件缺陷），
    // 与 workbench / table 等 spec 同口径过滤；其余 warning 仍全部计入
    if (/scroll-linked positioning effect/i.test(m.text())) return
    if (m.type() === 'error' || m.type() === 'warning') consoleIssues.push(`${m.type()}: ${m.text()}`)
  })
  page.on('pageerror', (e) => consoleIssues.push(`pageerror: ${e.message}`))

  await mountCaptured(page)
  await rightClickTab(page, 'b')
  await probeMenu(page)

  // 点击 portal 宿主 div 本身（composedPath 含宿主、不含面板）不误关
  await page.evaluate(() => {
    document
      .querySelector<HTMLElement>('.oas-portal-tabs-context-menu')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
  })
  const stillOpen = await page.evaluate(
    () =>
      !document
        .querySelector<HTMLElement>('.oas-portal-tabs-context-menu')!
        .shadowRoot!.querySelector<HTMLElement>('.ctx-menu')!.hidden,
  )
  expect(stillOpen, '宿主上的点击不算外点').toBe(true)

  // 菜单项「关闭当前」：派发 oas-close + 菜单自闭合还原宿主 shadow
  const closed = await page.evaluate(async () => {
    const el = document.querySelector('oas-tabs#tabs-ctx-portal')!
    let key: string | null = null
    el.addEventListener('oas-close', (e) => (key = (e as CustomEvent).detail.key))
    const host = document.querySelector<HTMLElement>('.oas-portal-tabs-context-menu')!
    const menu = host.shadowRoot!.querySelector<HTMLElement>('.ctx-menu')!
    ;[...menu.querySelectorAll<HTMLElement>('.ctx-item')][1]!.click()
    await new Promise((r) => requestAnimationFrame(r))
    return {
      key,
      hostGone: document.querySelectorAll('.oas-portal-tabs-context-menu').length === 0,
      restoredHidden: el.shadowRoot!.querySelector<HTMLElement>('.ctx-menu')!.hasAttribute('hidden'),
    }
  })
  expect(closed.key, '关闭当前派发 oas-close{key}').toBe('b')
  expect(closed.hostGone, '会话随关闭拆解（宿主移除）').toBe(true)
  expect(closed.restoredHidden, '面板还原组件 shadow 隐藏常驻').toBe(true)
  expect(consoleIssues, '全程 console 零 error/warning').toEqual([])
})

test('manager 右键菜单 portal="on"：视口右下缘右键触发夹取分支（left/top ≥ 4px 下限、右下缘不溢出）+ console 零告警', async ({
  page,
}) => {
  const consoleIssues: string[] = []
  page.on('console', (m) => {
    // Firefox 对滚动联动定位的引擎级性能提示是浏览器噪声（非组件缺陷），
    // 与 workbench / table 等 spec 同口径过滤；其余 warning 仍全部计入
    if (/scroll-linked positioning effect/i.test(m.text())) return
    if (m.type() === 'error' || m.type() === 'warning') consoleIssues.push(`${m.type()}: ${m.text()}`)
  })
  page.on('pageerror', (e) => consoleIssues.push(`pageerror: ${e.message}`))

  await mountCaptured(page)
  // 既有用例把标签滚到视口正中（夹取不触发）；此处钉到右下缘真实右键，光标贴
  // innerWidth/innerHeight - 2，菜单尺寸远小于到右缘余量 → Math.min 上限分支必经
  const click = await rightClickBottomRight(page)
  const m = await probeMenu(page)
  const vp = await page.evaluate(() => ({ w: window.innerWidth, h: window.innerHeight }))

  // 前哨：点击坐标本身越界，确保走的是夹取分支（否则下方不溢出断言恒真）
  expect(click.x, '光标 x 已越过未夹取落点上限').toBeGreaterThan(vp.w - m.width - 4)
  expect(click.y, '光标 y 已越过未夹取落点上限').toBeGreaterThan(vp.h - m.height - 4)

  expect(m.left, 'left 不小于 4px 视口边距下限').toBeGreaterThanOrEqual(4)
  expect(m.top, 'top 不小于 4px 视口边距下限').toBeGreaterThanOrEqual(4)
  expect(m.left + m.width, '右缘不溢出（4px 边距 + 2px 容差）').toBeLessThanOrEqual(vp.w - 4 + 2)
  expect(m.top + m.height, '下缘不溢出（4px 边距 + 2px 容差）').toBeLessThanOrEqual(vp.h - 4 + 2)
  expect(m.hostCount, '单个 portal 宿主').toBe(1)
  expect(consoleIssues, '全程 console 零 error/warning').toEqual([])
})
