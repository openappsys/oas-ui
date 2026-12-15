// 浮层层级共享设施回归：多 modal 栈深与层叠穿透 / slot 桥接裸文本还原 / 文档级 ::part 可达。
// 对应 shared/overlay-portal.ts 的层级账本（getActiveOverlayMaxZ）与全量桥接（:scope > *）。
import { test, expect } from '@playwright/test'

async function defined(page: import('@playwright/test').Page, tag: string) {
  await page.waitForFunction((t) => customElements.get(t) != null, tag, { timeout: 15000 })
}

test('多 modal 同开：后开 modal B 的遮罩/对话框计算层级均高于先开浮层遗留的下拉宿主（穿透回归）', async ({ page }) => {
  const pageErrors: string[] = []
  page.on('pageerror', (e) => pageErrors.push(String(e)))
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await defined(page, 'oas-modal')
  await defined(page, 'oas-select')
  // modal A 内嵌 select，A 先开
  await page.evaluate(() => {
    const a = document.createElement('oas-modal')
    a.id = 'layer-a'
    a.innerHTML = '<oas-select id="layer-select"></oas-select>'
    document.body.appendChild(a)
    a.setAttribute('visible', '')
  })
  await page.waitForFunction(
    () => document.querySelector('#layer-a')?.shadowRoot?.querySelector('.dialog[data-open]') != null,
    null,
    { timeout: 10000 },
  )
  // 展开 A 内的 select：portal 宿主经层级账本抬到 A 的 dialog 之上
  await page.evaluate(() => {
    const sel = document.querySelector('#layer-select') as HTMLElement & { shadowRoot: ShadowRoot }
    ;(sel.shadowRoot.querySelector('.trigger') as HTMLElement).click()
  })
  await page.waitForSelector('.oas-portal-select', { state: 'attached', timeout: 10000 })
  // 后开 modal B
  await page.evaluate(() => {
    const b = document.createElement('oas-modal')
    b.id = 'layer-b'
    b.innerHTML = '<p>后开弹层</p>'
    document.body.appendChild(b)
    b.setAttribute('visible', '')
  })
  await page.waitForFunction(
    () => document.querySelector('#layer-b')?.shadowRoot?.querySelector('.dialog[data-open]') != null,
    null,
    { timeout: 10000 },
  )
  const zs = await page.evaluate(() => {
    const zOf = (el: Element | null | undefined): number =>
      el ? Number.parseFloat(getComputedStyle(el).zIndex) : Number.NaN
    const a = document.querySelector('#layer-a')!
    const b = document.querySelector('#layer-b')!
    return {
      aMask: zOf(a.shadowRoot!.querySelector('.mask')),
      aDialog: zOf(a.shadowRoot!.querySelector('.dialog')),
      host: zOf(document.querySelector('.oas-portal-select')),
      bMask: zOf(b.shadowRoot!.querySelector('.mask')),
      bDialog: zOf(b.shadowRoot!.querySelector('.dialog')),
    }
  })
  // 前置：A 的下拉宿主确被抬到 A 的 dialog 之上（账本抬升生效，复现穿透前提）
  expect(zs.host).toBeGreaterThan(zs.aDialog)
  // 修复点：B 的 mask/dialog 计算层级均高于下拉宿主（B 不被 A 的下拉穿透）
  expect(zs.bMask, 'B 的遮罩盖住 A 遗留的下拉宿主').toBeGreaterThan(zs.host)
  expect(zs.bDialog, 'B 的对话框盖住 A 遗留的下拉宿主').toBeGreaterThan(zs.host)
  expect(zs.bDialog).toBeGreaterThan(zs.aDialog)
  // B 层内次序保持：dialog 高于自身 mask
  expect(zs.bDialog).toBeGreaterThan(zs.bMask)
  // 视觉核对：B 的对话框完整盖在 A 与其下拉之上（截图供人工复核）。
  // 等开合动画 settle（data-open 在过渡开始即置位，立即截图会拍到半透明中间态，
  // A 的遮罩下内容会透过 B 的半透明对话框造成「穿透」假象）：确定性等待 B 子树全部
  // 过渡 playState === 'finished'（mask/dialog 的 opacity/transform，180ms 档；
  // transition=none 无动画时空数组直接过）
  await page.waitForFunction(
    () =>
      document
        .querySelector('#layer-b')
        ?.getAnimations({ subtree: true })
        .every((a) => a.playState === 'finished'),
    null,
    { timeout: 10000 },
  )
  await page.screenshot({ path: test.info().outputPath('overlay-layering-modal-above-dropdown.png') })
  // Esc 逐层关：栈顶 B 先关，A 与其下拉保持
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('#layer-b')?.hasAttribute('visible'), null, {
    timeout: 10000,
  })
  expect(await page.evaluate(() => document.querySelector('#layer-a')?.hasAttribute('visible'))).toBe(true)
  expect(await page.evaluate(() => !!document.querySelector('.oas-portal-select'))).toBe(true)
  // 再 Esc 关 A（modal Esc 层归栈顶 modal；select 的 Esc 走触发器 keydown、与 modal 层无关）
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('#layer-a')?.hasAttribute('visible'), null, {
    timeout: 10000,
  })
  // 收尾：焦点进 select 触发器（面板搬移后监听随节点保留）→ Esc 关下拉、portal 宿主回收
  await page.evaluate(() => {
    const sel = document.querySelector('#layer-select') as HTMLElement & { shadowRoot: ShadowRoot }
    ;(sel.shadowRoot.querySelector('.trigger') as HTMLElement).focus()
  })
  await page.keyboard.press('Escape')
  await page.waitForSelector('.oas-portal-select', { state: 'detached', timeout: 10000 })
  expect(pageErrors, '页面无未捕获异常').toEqual([])
})

test('bottom-sheet 默认 slot 混入裸文本：portal 态顺序完整可见，关闭后 light DOM 逐字节复原', async ({ page }) => {
  await page.goto('/components/bottom-sheet.html', { waitUntil: 'domcontentloaded' })
  await defined(page, 'oas-bottom-sheet')
  await page.evaluate(() => {
    const el = document.createElement('oas-bottom-sheet')
    el.id = 'bs-bridge'
    const span = document.createElement('strong')
    span.textContent = '加粗元素'
    el.append('前导裸文本', span, '尾部裸文本')
    document.body.appendChild(el)
    el.setAttribute('open', '')
  })
  await page.waitForSelector('.oas-portal-bottom-sheet', { state: 'attached', timeout: 10000 })
  const bridged = await page.evaluate(() => {
    const host = document.querySelector('.oas-portal-bottom-sheet')!
    return {
      count: host.childNodes.length,
      text: host.textContent,
      firstIsText: host.firstChild?.nodeType === Node.TEXT_NODE,
      spanText: host.querySelector('strong')?.textContent ?? '',
    }
  })
  expect(bridged.count, '文本节点与元素全部桥接（旧实现只搬 Element 丢裸文本）').toBe(3)
  expect(bridged.firstIsText, '裸文本节点照常投影').toBe(true)
  expect(bridged.text).toBe('前导裸文本加粗元素尾部裸文本')
  expect(bridged.spanText).toBe('加粗元素')
  // 桥接内容在 portal 态有真实渲染盒（slot 投影生效，非黑洞）：Range 至少一个渲染盒；
  // 14 个汉字整段的行高/行宽取正文可读下界（远低于实测行盒，留足跨环境余量）
  const rendered = await page.evaluate(() => {
    const host = document.querySelector('.oas-portal-bottom-sheet')!
    const range = document.createRange()
    range.selectNodeContents(host)
    return {
      rects: range.getClientRects().length,
      w: range.getBoundingClientRect().width,
      h: range.getBoundingClientRect().height,
    }
  })
  expect(rendered.rects, '桥接文本至少一个渲染盒（真实可见，非黑洞）').toBeGreaterThanOrEqual(1)
  expect(rendered.h, '桥接文本行高达正文可读下界').toBeGreaterThanOrEqual(12)
  expect(rendered.w, '桥接文本整行字宽排开全部文字').toBeGreaterThanOrEqual(60)
  // 等开合动画 settle 再截图（避免拍到半透明/滑入中间态干扰人工复核）：
  // 确定性等待宿主子树全部过渡 playState === 'finished'（无动画/transition=none 时为空数组直接过）
  await page.waitForFunction(
    () =>
      document
        .querySelector('.oas-portal-bottom-sheet')
        ?.getAnimations({ subtree: true })
        .every((a) => a.playState === 'finished'),
    null,
    { timeout: 10000 },
  )
  await page.screenshot({ path: test.info().outputPath('overlay-layering-sheet-bridge.png') })
  // 关闭还原：light DOM 子节点序列逐字节复原（含裸文本与原始相对位次）
  await page.evaluate(() => document.querySelector('#bs-bridge')!.removeAttribute('open'))
  await page.waitForSelector('.oas-portal-bottom-sheet', { state: 'detached', timeout: 10000 })
  const restored = await page.evaluate(() =>
    Array.from(document.querySelector('#bs-bridge')!.childNodes).map((n) => ({
      type: n.nodeType,
      text: n.textContent ?? '',
    })),
  )
  // 逐字节复原断言在 Node 作用域执行（Node 全局不存在），nodeType 用字面量：3=TEXT_NODE、1=ELEMENT_NODE
  expect(restored).toEqual([
    { type: 3, text: '前导裸文本' },
    { type: 1, text: '加粗元素' },
    { type: 3, text: '尾部裸文本' },
  ])
})

test('.oas-portal-select::part(dropdown) 文档级样式真实命中（part 在宿主 shadow 内原生可达）', async ({ page }) => {
  await page.goto('/components/select.html', { waitUntil: 'domcontentloaded' })
  await defined(page, 'oas-select')
  // 文档作用域注入：宿主（light DOM 元素）级 ::part 直接命中宿主 shadow 内面板 part
  await page.addStyleTag({
    content: '.oas-portal-select::part(dropdown) { background-color: rgb(255, 0, 8) !important; }',
  })
  await page.locator('oas-select').first().locator('.trigger').click()
  await page.waitForSelector('.oas-portal-select', { state: 'attached', timeout: 10000 })
  const bg = await page.evaluate(() => {
    const host = document.querySelector('.oas-portal-select')!
    const dropdown = host.shadowRoot!.querySelector('[part="dropdown"]')!
    return getComputedStyle(dropdown).backgroundColor
  })
  expect(bg, '文档级 .oas-portal-select::part(dropdown) 规则命中面板（无需 exportparts）').toBe('rgb(255, 0, 8)')
})

test('drawer 双层同开：后开层遮罩/面板计算层级均高于先开层（相邻层不同值撞车回归）', async ({ page }) => {
  await page.goto('/components/drawer.html', { waitUntil: 'domcontentloaded' })
  await defined(page, 'oas-drawer')
  await page.evaluate(() => {
    const low = document.createElement('oas-drawer')
    low.id = 'drawer-low'
    low.innerHTML = '<p>下层</p>'
    document.body.appendChild(low)
    low.setAttribute('visible', '')
  })
  await page.waitForFunction(
    () => document.querySelector('#drawer-low')?.shadowRoot?.querySelector('[part="panel"][data-open]') != null,
    null,
    { timeout: 10000 },
  )
  await page.evaluate(() => {
    const high = document.createElement('oas-drawer')
    high.id = 'drawer-high'
    high.innerHTML = '<p>上层</p>'
    document.body.appendChild(high)
    high.setAttribute('visible', '')
  })
  await page.waitForFunction(
    () => document.querySelector('#drawer-high')?.shadowRoot?.querySelector('[part="panel"][data-open]') != null,
    null,
    { timeout: 10000 },
  )
  const zs = await page.evaluate(() => {
    const zOf = (el: Element | null | undefined): number =>
      el ? Number.parseFloat(getComputedStyle(el).zIndex) : Number.NaN
    const low = document.querySelector('#drawer-low')!
    const high = document.querySelector('#drawer-high')!
    return {
      lowMask: zOf(low.shadowRoot!.querySelector('.mask')),
      lowPanel: zOf(low.shadowRoot!.querySelector('[part="panel"]')),
      highMask: zOf(high.shadowRoot!.querySelector('.mask')),
      highPanel: zOf(high.shadowRoot!.querySelector('[part="panel"]')),
    }
  })
  // 修复点：旧偏移下 lowPanel 与 highMask 同值（1041）、下拉宿主与新 panel 也会撞车
  expect(zs.highMask, '后开层遮罩严格高于先开层面板（不再同值）').toBeGreaterThan(zs.lowPanel)
  expect(zs.highPanel, '后开层面板严格高于自身遮罩').toBeGreaterThan(zs.highMask)
  // Esc 逐层关：后开的上层先关
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('#drawer-high')?.hasAttribute('visible'), null, {
    timeout: 10000,
  })
  expect(await page.evaluate(() => document.querySelector('#drawer-low')?.hasAttribute('visible'))).toBe(true)
})
