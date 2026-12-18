// menubar 子菜单默认 portal 三引擎回归：
// - 玻璃陷阱卡片（transform + overflow:hidden + backdrop-filter）内三级子菜单完整浮出可点；
// - LTR/RTL 右缘回折与底缘上翻并夹取进可视带；
// - 真实鼠标斜向跨级移动不闪关（跨宿主悬停桥）；
// - 外点 / Esc 收起，普通与 top-layer modal 内 Esc 只收菜单不关 modal；
// - 键盘跨级导航与 Tab 循环；checkbox/radio 连续勾选不收起；
// - portal="off"、移动端汉堡对照不退化；全程 console / pageerror 零告警。
import { readFileSync } from 'node:fs'
import { test, expect, type Page } from '@playwright/test'
import { fileURLToPath } from 'node:url'

/** packages/ui/dist/cdn.js：自包含构建产物，独立 fixture 页直接加载 */
const builtCdn = fileURLToPath(new URL('../dist/cdn.js', import.meta.url))
/** packages/theme/index.css：主题 token（fixture 内联保证组件样式正常解析） */
const themeCss = readFileSync(fileURLToPath(new URL('../../theme/index.css', import.meta.url)), 'utf8')

const ITEMS = JSON.stringify([
  {
    label: '文件',
    value: 'file',
    children: [
      { label: '新建', value: 'new', kind: 'action' },
      { label: '打开', value: 'open' },
    ],
  },
  {
    label: '视图',
    value: 'view',
    children: [
      {
        label: '缩放',
        value: 'zoom',
        children: [
          {
            label: '精细',
            value: 'refine',
            children: [
              { label: '放大', value: 'zoom-in', kind: 'action' },
              { label: '缩小', value: 'zoom-out', kind: 'action' },
            ],
          },
        ],
      },
      { label: '重置', value: 'reset' },
    ],
  },
])

/** 独立 fixture 页：加载真实构建产物 + 主题 token，收集全部 console/pageerror */
async function openFixture(page: Page, body: string): Promise<string[]> {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (msg) => {
    if (msg.type() !== 'error' && msg.type() !== 'warning') return
    if (/scroll-linked positioning effect/i.test(msg.text())) return
    errors.push(`${msg.type()}: ${msg.text()}`)
  })
  await page.route('**/__qa_menubar_portal_cdn__/**', (route) =>
    route.fulfill({ path: builtCdn, contentType: 'text/javascript; charset=utf-8' }),
  )
  await page.route('**/__qa_menubar_portal_page__', (route) =>
    route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>${themeCss}
        html, body { margin: 0; padding: 0; }
      </style></head><body>${body}<script type="module">import '/__qa_menubar_portal_cdn__/cdn.js'</script></body></html>`,
    }),
  )
  await page.goto('/__qa_menubar_portal_page__')
  await page.waitForFunction(
    () => customElements.get('oas-menubar') != null && customElements.get('oas-modal') != null,
    null,
    { timeout: 15000 },
  )
  return errors
}

/** 真实鼠标点击（JS 读视口坐标后派发真实鼠标事件，走 hit-test 完整路径） */
async function mouseClickAt(page: Page, read: () => { x: number; y: number } | null): Promise<void> {
  const pt = await page.evaluate(read)
  if (!pt) throw new Error('mouseClickAt: 目标不存在或不可见')
  await page.mouse.click(pt.x, pt.y)
}

async function mouseMoveTo(page: Page, read: () => { x: number; y: number } | null, steps = 8): Promise<void> {
  const pt = await page.evaluate(read)
  if (!pt) throw new Error('mouseMoveTo: 目标不存在或不可见')
  await page.mouse.move(pt.x, pt.y, { steps })
}

/** 跨组件 shadow + 全部 portal 宿主 shadow 找到菜单项并返回其视口中心 */
type RectInfo = { left: number; top: number; right: number; bottom: number; width: number; height: number }

async function itemCenter(page: Page, mbId: string, value: string): Promise<void> {
  const pt = await page.evaluate(
    ({ mbId, value }) => {
      const mb = document.querySelector(`#${mbId}`)
      const roots: Array<ShadowRoot | null> = [mb?.shadowRoot ?? null]
      for (const h of document.querySelectorAll<HTMLElement>('.oas-portal-menubar')) roots.push(h.shadowRoot)
      let hit: HTMLElement | null = null
      for (const root of roots) {
        const el = root?.querySelector<HTMLElement>(`[part="item"][data-value="${value}"]`)
        if (el && el.getBoundingClientRect().width > 0) {
          hit = el
          break
        }
      }
      if (!hit) return null
      const r = hit.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    },
    { mbId, value },
  )
  if (!pt) throw new Error(`itemCenter: 菜单项 ${value} 不存在或不可见`)
  await page.mouse.move(pt.x, pt.y, { steps: 8 })
}

async function clickItem(page: Page, mbId: string, value: string): Promise<void> {
  const pt = await page.evaluate(
    ({ mbId, value }) => {
      const mb = document.querySelector(`#${mbId}`)
      const roots: Array<ShadowRoot | null> = [mb?.shadowRoot ?? null]
      for (const h of document.querySelectorAll<HTMLElement>('.oas-portal-menubar')) roots.push(h.shadowRoot)
      let hit: HTMLElement | null = null
      for (const root of roots) {
        const el = root?.querySelector<HTMLElement>(`[part="item"][data-value="${value}"]`)
        if (el && el.getBoundingClientRect().width > 0) {
          hit = el
          break
        }
      }
      if (!hit) return null
      const r = hit.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    },
    { mbId, value },
  )
  if (!pt) throw new Error(`clickItem: 菜单项 ${value} 不存在或不可见`)
  await page.mouse.click(pt.x, pt.y)
}

async function clickTop(page: Page, mbId: string, value: string): Promise<void> {
  const pt = await page.evaluate(
    ({ mbId, value }) => {
      const el = document
        .querySelector(`#${mbId}`)
        ?.shadowRoot?.querySelector<HTMLElement>(`[part="top-item"][data-value="${value}"]`)
      if (!el) return null
      const r = el.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    },
    { mbId, value },
  )
  if (!pt) throw new Error(`clickTop: 顶级项 ${value} 不存在或不可见`)
  await page.mouse.click(pt.x, pt.y)
}

interface OpenPanel {
  parent: string
  rect: RectInfo
  flipLeft: boolean
  flipRight: boolean
  flipUp: boolean
  flipDown: boolean
}

/** 全部打开子菜单的几何（portal 宿主 shadow + 组件 shadow 双位置，取可见矩形） */
async function openPanels(page: Page): Promise<OpenPanel[]> {
  return page.evaluate(() => {
    const out: OpenPanel[] = []
    const walk = (root: ParentNode): void => {
      for (const el of root.querySelectorAll<HTMLElement>('[part="submenu"].open')) {
        const r = el.getBoundingClientRect()
        if (r.width > 0 && r.height > 0) {
          out.push({
            parent: el.dataset.parent ?? '',
            rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height },
            flipLeft: el.classList.contains('flip-left'),
            flipRight: el.classList.contains('flip-right'),
            flipUp: el.classList.contains('flip-up'),
            flipDown: el.classList.contains('flip-down'),
          })
        }
      }
    }
    const mb = document.querySelector('oas-menubar')
    if (mb?.shadowRoot) walk(mb.shadowRoot)
    for (const h of document.querySelectorAll<HTMLElement>('.oas-portal-menubar')) {
      if (h.shadowRoot) walk(h.shadowRoot)
    }
    return out
  })
}

async function portalHostCount(page: Page): Promise<number> {
  return page.evaluate(() => document.querySelectorAll('.oas-portal-menubar').length)
}

async function waitPanelOpen(page: Page, parent: string): Promise<void> {
  await page.waitForFunction(
    (p) => {
      const hosts = [...document.querySelectorAll<HTMLElement>('.oas-portal-menubar')]
      const roots = [document.querySelector('oas-menubar')?.shadowRoot, ...hosts.map((h) => h.shadowRoot)]
      for (const root of roots) {
        const el = root?.querySelector<HTMLElement>(`[part="submenu"][data-parent="${p}"]`)
        if (el && el.classList.contains('open') && el.getBoundingClientRect().height > 0) return true
      }
      return false
    },
    parent,
    { timeout: 6000 },
  )
  // 等进场动画落定（getAnimations 全静息），避免动画 scale 污染几何量测且顺带跨过 120ms 悬停延迟窗口
  await page.waitForFunction(
    (p) => {
      const hosts = [...document.querySelectorAll<HTMLElement>('.oas-portal-menubar')]
      const roots = [document.querySelector('oas-menubar')?.shadowRoot, ...hosts.map((h) => h.shadowRoot)]
      for (const root of roots) {
        const el = root?.querySelector<HTMLElement>(`[part="submenu"][data-parent="${p}"]`)
        if (el && el.classList.contains('open')) {
          const anims = typeof el.getAnimations === 'function' ? el.getAnimations() : []
          return anims.every((a) => a.playState !== 'running')
        }
      }
      return false
    },
    parent,
    { timeout: 6000 },
  )
}

/** 打开三级子菜单（视图 → 缩放 → 精细） */
async function openThreeLevels(page: Page, mbId = 'mb'): Promise<void> {
  await clickTop(page, mbId, 'view')
  await waitPanelOpen(page, 'view')
  await itemCenter(page, mbId, 'zoom')
  await waitPanelOpen(page, 'zoom')
  await itemCenter(page, mbId, 'refine')
  await waitPanelOpen(page, 'refine')
}

async function deepActive(page: Page): Promise<{ tag: string; value: string | null; part: string | null; id: string }> {
  return page.evaluate(() => {
    let e: Element | null = document.activeElement
    while (e instanceof HTMLElement && e.shadowRoot?.activeElement) e = e.shadowRoot.activeElement
    return {
      tag: e?.localName ?? '',
      value: e?.getAttribute?.('data-value') ?? null,
      part: e?.getAttribute?.('part') ?? null,
      id: e?.id ?? '',
    }
  })
}

test.use({ viewport: { width: 1000, height: 700 } })

test.describe('menubar 默认 portal', () => {
  test('玻璃陷阱卡片内三级子菜单完整浮出卡片外可点（transform + overflow:hidden + backdrop-filter）', async ({
    page,
  }) => {
    const errors = await openFixture(
      page,
      `<div id="card" style="position:absolute;left:80px;top:120px;width:320px;height:90px;overflow:hidden;transform:translateZ(0);backdrop-filter:blur(4px);border-radius:12px;background:rgba(255,255,255,.6);">
        <oas-menubar id="mb" items='${ITEMS}'></oas-menubar>
      </div>`,
    )
    await page.evaluate(() => {
      ;(window as unknown as { __mbSelect: string[] }).__mbSelect = []
      document.querySelector('#mb')!.addEventListener('oas-select', (e) => {
        ;(window as unknown as { __mbSelect: string[] }).__mbSelect.push(String((e as CustomEvent).detail?.value))
      })
    })
    await openThreeLevels(page)
    const hosts = await portalHostCount(page)
    expect(hosts, '三级子菜单各挂一个 body 级 portal 宿主').toBe(3)
    const panels = await openPanels(page)
    expect(panels.length, '三级面板全部展开可见').toBe(3)
    const card = await page.evaluate(() => {
      const r = document.querySelector('#card')!.getBoundingClientRect()
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }
    })
    const level3 = panels.find((p) => p.parent === 'refine')
    if (!level3) throw new Error('第三级面板缺失')
    expect(level3.rect.width, '第三级面板有真实宽度').toBeGreaterThan(40)
    expect(
      level3.rect.right > card.right + 1 || level3.rect.bottom > card.bottom + 1,
      `第三级面板应完整浮出卡片外（panel ${JSON.stringify(level3.rect)} card ${JSON.stringify(card)}）`,
    ).toBe(true)
    // 几何贴合：一级下拉左缘贴触发器左缘、顶缘在触发器下方 4px
    const trig = await page.evaluate(() => {
      const r = document
        .querySelector('#mb')!
        .shadowRoot!.querySelector<HTMLElement>('[part="top-item"][data-value="view"]')!
        .getBoundingClientRect()
      return { left: r.left, bottom: r.bottom }
    })
    const level1 = panels.find((p) => p.parent === 'view')!
    expect(Math.abs(level1.rect.left - trig.left), '一级面板左缘贴合触发器左缘').toBeLessThanOrEqual(2)
    expect(Math.abs(level1.rect.top - (trig.bottom + 4)), '一级面板顶缘在触发器下方 4px').toBeLessThanOrEqual(3)
    // 最深叶子项真实点击命中（未被卡片 overflow 裁剪）；action 选中收起且不因合成 mouseenter 重开
    await clickItem(page, 'mb', 'zoom-in')
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __mbSelect: string[] }).__mbSelect))
      .toEqual(['zoom-in'])
    await expect.poll(() => portalHostCount(page)).toBe(0)
    // 等两个渲染帧让浏览器完成 DOM 还原后的 hover 边界事件处理，确认不被合成 mouseenter 重开
    await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))))
    expect(await portalHostCount(page), '点击收起后保持关闭（不被合成悬停事件重开）').toBe(0)
    expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
  })

  test('真实鼠标斜向跨级移动不闪关（跨宿主悬停桥 120ms 延迟收起 + 进入面板取消）', async ({ page }) => {
    const errors = await openFixture(
      page,
      `<div style="position:fixed;left:120px;top:120px;"><oas-menubar id="mb" items='${ITEMS}'></oas-menubar></div>`,
    )
    await clickTop(page, 'mb', 'view')
    await waitPanelOpen(page, 'view')
    // 记录触发器与一级面板位置：从触发器移出进入面板宿主前先越过一段「空白间隙」并停留 70ms
    //（< 120ms 延迟窗口），随后进入面板项取消定时器
    const trig = await page.evaluate(() => {
      const r = document
        .querySelector('#mb')!
        .shadowRoot!.querySelector<HTMLElement>('[part="top-item"][data-value="view"]')!
        .getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, right: r.right, top: r.top, bottom: r.bottom }
    })
    const zoomCenter = await page.evaluate(() => {
      for (const h of document.querySelectorAll<HTMLElement>('.oas-portal-menubar')) {
        const el = h.shadowRoot?.querySelector<HTMLElement>('[part="item"][data-value="zoom"]')
        if (el && el.getBoundingClientRect().width > 0) {
          const r = el.getBoundingClientRect()
          return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
        }
      }
      return null
    })
    if (!zoomCenter) throw new Error('一级「缩放」项不存在')
    // 真实鼠标从顶级触发器斜向移入一级面板项（离开 bar 触发 120ms 延迟收起，进入面板宿主取消）
    await page.mouse.move(trig.x, trig.y)
    await page.mouse.move(zoomCenter.x, zoomCenter.y, { steps: 10 })
    await waitPanelOpen(page, 'zoom')
    expect(await portalHostCount(page), '斜向移入一级面板后保持打开（120ms 定时器被取消）').toBe(2)
    // 再斜向移动到二级面板项（途中同样可能短暂离开一级面板）
    const refineCenter = await page.evaluate(() => {
      for (const h of document.querySelectorAll<HTMLElement>('.oas-portal-menubar')) {
        const el = h.shadowRoot?.querySelector<HTMLElement>('[part="item"][data-value="refine"]')
        if (el && el.getBoundingClientRect().width > 0) {
          const r = el.getBoundingClientRect()
          return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
        }
      }
      return null
    })
    if (!refineCenter) throw new Error('二级「精细」项不存在')
    await page.mouse.move(refineCenter.x, refineCenter.y, { steps: 12 })
    await waitPanelOpen(page, 'refine')
    expect(await portalHostCount(page), '跨级移动后三级全部保持打开（不闪关）').toBe(3)
    expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
  })

  for (const rtl of [false, true]) {
    test(`${rtl ? 'RTL' : 'LTR'}：贴边触发器子菜单右缘回折 + 底缘上翻并夹取进可视带`, async ({ page }) => {
      const dir = rtl ? ' dir="rtl"' : ''
      const pos = rtl ? 'left:0;bottom:0' : 'right:0;bottom:0'
      const errors = await openFixture(
        page,
        `<div style="position:fixed;${pos}"><oas-menubar id="mb"${dir} items='${ITEMS}'></oas-menubar></div>`,
      )
      await page.evaluate((r) => {
        if (r) document.documentElement.setAttribute('dir', 'rtl')
      }, rtl)
      await openThreeLevels(page)
      const panels = await openPanels(page)
      expect(panels.length).toBe(3)
      const vp = page.viewportSize()!
      for (const p of panels) {
        expect(p.rect.left, `${p.parent} 左缘不越视口`).toBeGreaterThanOrEqual(-1)
        expect(p.rect.right, `${p.parent} 右缘不越视口`).toBeLessThanOrEqual(vp.width + 1)
        expect(p.rect.top, `${p.parent} 顶缘不越视口`).toBeGreaterThanOrEqual(-1)
        expect(p.rect.bottom, `${p.parent} 底缘不越视口`).toBeLessThanOrEqual(vp.height + 1)
      }
      expect(
        panels.some((p) => p.flipUp),
        '贴底触发器应有面板上翻（flip-up）',
      ).toBe(true)
      expect(
        panels.some((p) => p.flipLeft || p.flipRight),
        '贴边触发器应有面板水平回折（flip-left / flip-right）',
      ).toBe(true)
      expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
    })
  }

  test('键盘跨级导航 + Tab 循环（portal 宿主 shadow 内焦点与回焦）', async ({ page }) => {
    const errors = await openFixture(
      page,
      `<div style="margin:40px;"><oas-menubar id="mb" items='${ITEMS}'></oas-menubar></div>`,
    )
    await page.evaluate(() => {
      document
        .querySelector('#mb')!
        .shadowRoot!.querySelector<HTMLElement>('[part="top-item"][data-value="view"]')!
        .focus()
    })
    await page.keyboard.press('ArrowDown')
    await waitPanelOpen(page, 'view')
    expect((await deepActive(page)).value, 'ArrowDown 打开一级并聚焦首项').toBe('zoom')
    await page.keyboard.press('ArrowRight')
    await waitPanelOpen(page, 'zoom')
    expect((await deepActive(page)).value, 'ArrowRight 进入二级').toBe('refine')
    await page.keyboard.press('ArrowRight')
    await waitPanelOpen(page, 'refine')
    expect((await deepActive(page)).value, 'ArrowRight 进入三级').toBe('zoom-in')
    expect(await portalHostCount(page)).toBe(3)
    // Tab 在三级可见项间循环（Portal 宿主持有真实焦点）
    await page.keyboard.press('Tab')
    expect((await deepActive(page)).value, 'Tab 到下一可用项').toBe('zoom-out')
    await page.keyboard.press('Tab')
    expect((await deepActive(page)).value, 'Tab 循环回首项（不落地 BODY）').toBe('zoom-in')
    await page.keyboard.press('Shift+Tab')
    expect((await deepActive(page)).value, 'Shift+Tab 反向循环').toBe('zoom-out')
    // ArrowLeft 逐级返回
    await page.keyboard.press('ArrowLeft')
    expect((await deepActive(page)).value, 'ArrowLeft 回二级').toBe('refine')
    expect(await portalHostCount(page)).toBe(2)
    await page.keyboard.press('ArrowLeft')
    expect((await deepActive(page)).value, 'ArrowLeft 回一级').toBe('zoom')
    expect(await portalHostCount(page)).toBe(1)
    // 一级内 ArrowDown 移到重置
    await page.keyboard.press('ArrowDown')
    expect((await deepActive(page)).value).toBe('reset')
    // Esc 收起并回焦顶级项
    await page.keyboard.press('Escape')
    await expect.poll(() => portalHostCount(page)).toBe(0)
    expect(
      await page.evaluate(() => document.querySelector('#mb')!.shadowRoot!.activeElement?.getAttribute('data-value')),
      'Esc 回焦顶级触发器',
    ).toBe('view')
    expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
  })

  test('checkbox/radio 连续勾选不收起（跨 portal 宿主勾选同步）', async ({ page }) => {
    const items = JSON.stringify([
      {
        label: '视图',
        value: 'view',
        children: [
          { label: '网格', value: 'grid', kind: 'checkbox' },
          { label: '标尺', value: 'ruler', kind: 'checkbox' },
          { label: '模式', value: 'mode', kind: 'radio' },
        ],
      },
    ])
    const errors = await openFixture(
      page,
      `<div style="margin:40px;"><oas-menubar id="mb" items='${items}'></oas-menubar></div>`,
    )
    await clickTop(page, 'mb', 'view')
    await waitPanelOpen(page, 'view')
    expect(await portalHostCount(page)).toBe(1)
    await clickItem(page, 'mb', 'grid')
    await clickItem(page, 'mb', 'ruler')
    expect(await portalHostCount(page), 'checkbox 连续勾选不收起').toBe(1)
    const checked = await page.evaluate(() => {
      const host = document.querySelector<HTMLElement>('.oas-portal-menubar')!
      const attr = (v: string) =>
        host.shadowRoot!.querySelector<HTMLElement>(`[part="item"][data-value="${v}"]`)!.getAttribute('aria-checked')
      return { grid: attr('grid'), ruler: attr('ruler') }
    })
    expect(checked).toEqual({ grid: 'true', ruler: 'true' })
    await clickItem(page, 'mb', 'mode')
    expect(await portalHostCount(page), 'radio 点选不收起').toBe(1)
    expect(
      await page.evaluate(() =>
        document
          .querySelector<HTMLElement>('.oas-portal-menubar')!
          .shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="mode"]')!
          .getAttribute('aria-checked'),
      ),
    ).toBe('true')
    expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
  })

  test('外点收起 + portal="off" 对照：原位驻留、无 portal 宿主', async ({ page }) => {
    const errors = await openFixture(
      page,
      `<div style="margin:40px;">
        <oas-menubar id="mb" items='${ITEMS}'></oas-menubar>
        <oas-menubar id="off" portal="off" items='${ITEMS}'></oas-menubar>
      </div>`,
    )
    // 默认 portal：外点收起
    await clickTop(page, 'mb', 'view')
    await waitPanelOpen(page, 'view')
    expect(await portalHostCount(page)).toBe(1)
    await page.mouse.click(900, 600)
    await expect.poll(() => portalHostCount(page)).toBe(0)
    // portal="off"：原位驻留
    await clickTop(page, 'off', 'view')
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            document
              .querySelector('#off')!
              .shadowRoot!.querySelector<HTMLElement>('[part="submenu"][data-parent="view"]')
              ?.classList.contains('open') ?? false,
        ),
      )
      .toBe(true)
    expect(await portalHostCount(page), 'portal=off 不建 portal 宿主').toBe(0)
    // 原位鼠标移出菜单栏立即收起
    await page.mouse.move(900, 600)
    await expect
      .poll(() =>
        page.evaluate(() => document.querySelector('#off')!.shadowRoot!.querySelector('[part="submenu"].open') == null),
      )
      .toBe(true)
    expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
  })

  test('portal="off" + 显式 append-to 优先：挂入指定容器，移除 append-to 后回退组件 shadow 原位', async ({ page }) => {
    const errors = await openFixture(
      page,
      `<div id="mb-custom-target" style="position:fixed;left:100px;top:100px;width:10px;height:10px;"></div>
       <div style="margin:60px;"><oas-menubar id="mb" portal="off" append-to="#mb-custom-target" items='${ITEMS}'></oas-menubar></div>`,
    )
    await clickTop(page, 'mb', 'view')
    await expect.poll(() => portalHostCount(page)).toBe(1)
    const hostState = await page.evaluate(() => {
      const host = document.querySelector<HTMLElement>('.oas-portal-menubar')
      return {
        parentId: host?.parentElement?.id ?? '',
        open:
          host?.shadowRoot?.querySelector('[part="submenu"][data-parent="view"]')?.classList.contains('open') ?? false,
      }
    })
    expect(hostState, '显式 append-to 优先于 portal="off"，宿主挂入指定容器且面板展开').toEqual({
      parentId: 'mb-custom-target',
      open: true,
    })
    // 移除 append-to（portal 仍 off）→ 回退组件 shadow 原位（仍展开、无宿主）
    await page.evaluate(() => document.querySelector('#mb')!.removeAttribute('append-to'))
    await expect.poll(() => portalHostCount(page)).toBe(0)
    expect(
      await page.evaluate(
        () =>
          document
            .querySelector('#mb')!
            .shadowRoot!.querySelector('[part="submenu"][data-parent="view"]')
            ?.classList.contains('open') ?? false,
      ),
      '移除 append-to 回退原位仍保持展开',
    ).toBe(true)
    expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
  })

  test('移动端汉堡对照：breakpoint 命中原位展开，不建 portal 宿主', async ({ page }) => {
    await page.setViewportSize({ width: 480, height: 700 })
    const errors = await openFixture(
      page,
      `<div style="margin:40px;"><oas-menubar id="mb" breakpoint="600" items='${ITEMS}'></oas-menubar></div>`,
    )
    await page.waitForFunction(() => document.querySelector('#mb')!.classList.contains('oas-menubar--mobile'))
    await mouseClickAt(page, () => {
      const btn = document.querySelector('#mb')!.shadowRoot!.querySelector<HTMLElement>('[part="hamburger"]')!
      const r = btn.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    })
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            document.querySelector('#mb')!.shadowRoot!.querySelector('.hamburger-panel')?.classList.contains('open') ??
            false,
        ),
      )
      .toBe(true)
    // 悬停「视图」父项展开原位子菜单（鼠标移入即展开；再次点击会因已展开而收起）
    await mouseMoveTo(page, () => {
      const el = document
        .querySelector('#mb')!
        .shadowRoot!.querySelector<HTMLElement>('.hamburger-panel [part="item"][data-value="view"]')!
      const r = el.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    })
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            document
              .querySelector('#mb')!
              .shadowRoot!.querySelector('.hamburger-panel [data-parent="view"]')
              ?.classList.contains('open') ?? false,
        ),
      )
      .toBe(true)
    expect(await portalHostCount(page), '移动端汉堡不建 portal 宿主').toBe(0)
    expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
  })
})

/** 等 modal 的 portal 宿主出现且面板过渡到打开静息态 */
async function waitModalOpen(page: Page, topLayer: boolean): Promise<void> {
  await page.waitForFunction(
    ({ topLayer }) => {
      const comp = document.querySelector('#m')
      const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
      )
      if (!host) return false
      const panel = host.shadowRoot?.querySelector('[part="dialog"]') as HTMLElement | null
      if (panel == null) return false
      const anims = typeof panel.getAnimations === 'function' ? panel.getAnimations() : []
      if (anims.some((a) => a.playState === 'running')) return false
      if (topLayer) return (host as HTMLDialogElement).open === true
      return true
    },
    { topLayer },
    { timeout: 8000 },
  )
}

async function waitModalClosed(page: Page): Promise<void> {
  await page.waitForFunction(() => !document.querySelector('#m')?.hasAttribute('visible'), null, { timeout: 8000 })
}

async function modalStillOpen(
  page: Page,
  topLayer: boolean,
): Promise<{ visible: boolean; dialogOpen: boolean | null }> {
  return page.evaluate(
    ({ topLayer }) => {
      const modal = document.querySelector('#m')
      const dialog = [...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === modal,
      )
      return {
        visible: !!modal?.hasAttribute('visible'),
        dialogOpen: topLayer ? (dialog ? (dialog as HTMLDialogElement).open === true : false) : null,
      }
    },
    { topLayer },
  )
}

for (const topLayer of [false, true]) {
  const mode = topLayer ? 'top-layer modal' : '普通 modal'
  test(`${mode} 内 Esc 只收菜单不关 modal（焦点内回焦 / 焦点外不抢焦 / 再按才关 modal）`, async ({ page }) => {
    const errors = await openFixture(
      page,
      `<oas-modal id="m" ${topLayer ? 'top-layer ' : ''}title="menubar Esc 层">
        <div style="padding:12px;">
          <oas-menubar id="mb" items='${ITEMS}'></oas-menubar>
          <button id="other-btn" type="button">模态内其他按钮</button>
        </div>
      </oas-modal>`,
    )
    await page.evaluate(() => document.querySelector('#m')!.setAttribute('visible', ''))
    await waitModalOpen(page, topLayer)

    // 场景 A：焦点在菜单内按 Esc → 只收菜单、回焦顶级项、modal 保持打开
    await clickTop(page, 'mb', 'view')
    await page.waitForFunction(() => document.querySelectorAll('.oas-portal-menubar').length === 1, null, {
      timeout: 6000,
    })
    await page.keyboard.press('ArrowDown')
    await page.waitForFunction(
      () => {
        let e: Element | null = document.activeElement
        while (e instanceof HTMLElement && e.shadowRoot?.activeElement) e = e.shadowRoot.activeElement
        return e?.getAttribute?.('data-value') === 'zoom'
      },
      null,
      { timeout: 6000 },
    )
    await page.keyboard.press('Escape')
    await expect.poll(() => portalHostCount(page)).toBe(0)
    let st = await modalStillOpen(page, topLayer)
    expect(st.visible, '场景 A：modal 保持 visible').toBe(true)
    if (topLayer) expect(st.dialogOpen, '场景 A：top-layer dialog 保持 open').toBe(true)
    expect(
      await page.evaluate(() => document.querySelector('#mb')!.shadowRoot!.activeElement?.getAttribute('data-value')),
      '场景 A：焦点回焦顶级项',
    ).toBe('view')

    // 场景 B：焦点移到 modal 内其他按钮 → Esc 只收菜单、不抢焦、modal 保持打开
    await clickTop(page, 'mb', 'file')
    await page.waitForFunction(() => document.querySelectorAll('.oas-portal-menubar').length === 1, null, {
      timeout: 6000,
    })
    await page.evaluate(() => (document.querySelector('#other-btn') as HTMLElement).focus())
    await page.keyboard.press('Escape')
    await expect.poll(() => portalHostCount(page)).toBe(0)
    st = await modalStillOpen(page, topLayer)
    expect(st.visible, '场景 B：modal 保持 visible').toBe(true)
    if (topLayer) expect(st.dialogOpen, '场景 B：top-layer dialog 保持 open').toBe(true)
    expect((await deepActive(page)).id, '场景 B：焦点在菜单外不抢焦').toBe('other-btn')

    // 菜单关闭后再按 Esc → modal 正常关闭（无幽灵层）
    await page.keyboard.press('Escape')
    await waitModalClosed(page)
    st = await modalStillOpen(page, topLayer)
    expect(st.visible, '菜单关闭后 Esc 关 modal').toBe(false)
    expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
  })
}
