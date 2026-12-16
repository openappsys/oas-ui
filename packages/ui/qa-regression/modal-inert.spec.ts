// 复核回归：模态背景 inert 屏蔽（浮层宿主表面适配 ②）。
//
// 固化点（真实 Chromium / Firefox / WebKit）：
// 1. modal append-to="body" 打开：背景容器/按钮/链接设 inert、背景按钮 focus 与真实点击
//    均不可达；modal 内按钮与 portal 出去的 oas-select 下拉仍可交互（下拉宿主晚于 inert
//    施加挂载，不被屏蔽）；Esc 关闭后背景 inert 全部还原
// 2. 嵌套：modal A 内开 drawer B（双 portal）→ B 在顶时 A 宿主被屏蔽、B 可交互；关 B 后
//    A 恢复可交互；打开态带插槽 drawer 直接 remove() 后背景无残留 inert
// 3. inert-background="off" 对照：背景不设 inert、背景按钮可聚焦
// 4. 暗色主题下同场景：inert 生效、遮罩/面板配色正常、全程 console 零告警

import { test, expect } from '@playwright/test'
import { up } from './helpers'
import { fileURLToPath } from 'node:url'

/** packages/ui/dist/cdn.js：自包含构建产物，独立 fixture 页可直接加载（不依赖文档站模块图） */
const builtCdn = fileURLToPath(new URL('../dist/cdn.js', import.meta.url))

type ConsolePage = import('@playwright/test').Page & { __oasConsole: string[] }

test.beforeEach(async ({ page }) => {
  const p = page as ConsolePage
  p.__oasConsole = []
  page.on('console', (msg) => {
    if (msg.type() !== 'error' && msg.type() !== 'warning') return
    if (/_ga_RXS142HBXF|Google Analytics|gtag/.test(msg.text())) return
    // firefox 引擎级 scroll-linked 定位性能提示（非组件缺陷）
    if (/scroll-linked positioning effect/i.test(msg.text())) return
    p.__oasConsole.push(`${msg.type()}: ${msg.text()}`)
  })
})

/** 独立真实页面：路由一条空 HTML（全新 document + custom element registry）再加载真实构建产物 */
async function openIsolatedPage(page: import('@playwright/test').Page, body: string): Promise<void> {
  await page.route('**/__qa_modal_inert_cdn__/**', (route) =>
    route.fulfill({ path: builtCdn, contentType: 'text/javascript' }),
  )
  await page.route('**/__qa_modal_inert_page__', (route) =>
    route.fulfill({
      // 无 charset 的 text/html 会被按 latin1 解码：fixture 里的中文全乱码
      contentType: 'text/html; charset=utf-8',
      body: `<!doctype html><html lang="zh-CN"><head><style>body{margin:0;padding:0}</style></head><body>${body}<script type="module">import '/__qa_modal_inert_cdn__/cdn.js'</script></body></html>`,
    }),
  )
  await page.goto('/__qa_modal_inert_page__')
  await page.waitForFunction(() => customElements.get('oas-modal') != null)
}

/** 等待指定组件的 portal 宿主落位且开合动画进入稳态（面板 data-open + 打开静息态 transform 归 none）。
 * 面板选择器必须精确到 .dialog/.panel——[data-open] 会先命中 mask（其 transform 恒 none，
 * 造成「已稳态」误报，真实面板仍在滑入/缩放途中，后续真实点击随坐标漂移落空） */
async function waitPortalOpen(
  page: import('@playwright/test').Page,
  ownerSel: string,
  portalClass: string,
  timeout = 8000,
): Promise<void> {
  await page.waitForFunction(
    ({ ownerSel, portalClass }) => {
      const owner = document.querySelector(ownerSel)
      const host = [...document.querySelectorAll(portalClass)].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === owner,
      )
      if (!host) return false
      const panel =
        host.shadowRoot?.querySelector('.dialog[data-open], .panel[data-open]') ??
        host.shadowRoot?.querySelector('[part="dialog"][data-open], [part="panel"][data-open]')
      if (!panel) return false
      // 开合动画（缩放/滑入）结束的稳态信号：打开静息态 transform 归 none——
      // 动画进行中 getBoundingClientRect 坐标持续漂移，真实点击会落空
      return panel instanceof HTMLElement && getComputedStyle(panel).transform === 'none'
    },
    { ownerSel, portalClass },
    { timeout },
  )
}

/** 等待指定组件的 portal 宿主回收（关闭/断连还原） */
async function waitPortalGone(
  page: import('@playwright/test').Page,
  ownerSel: string,
  portalClass: string,
  timeout = 8000,
): Promise<void> {
  await page.waitForFunction(
    ({ ownerSel, portalClass }) => {
      const owner = document.querySelector(ownerSel)
      return ![...document.querySelectorAll(portalClass)].some(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === owner,
      )
    },
    { ownerSel, portalClass },
    { timeout },
  )
}

/** hit-ready 轮询：等 elementFromPoint 真实命中目标（或其子元素）再派发——吸收打开动画
 * 结束后合成器 hit-test 数据的引擎级滞后（firefox 实抓：transform 已归 none 但真实点击
 * 仍落空）。轮询用 rAF 步进自旋，不引入 waitForTimeout（审计阈值） */
async function waitHitReady(
  page: import('@playwright/test').Page,
  read: () => Promise<{ rect: { x: number; y: number; w: number; h: number }; hitReady: boolean }>,
  timeout = 8000,
): Promise<void> {
  const deadline = Date.now() + timeout
  for (;;) {
    const probe = await read()
    if (probe.hitReady) return
    if (Date.now() > deadline) throw new Error(`hit-ready 轮询超时：${JSON.stringify(probe.rect)}`)
    await page.evaluate(() => new Promise((res) => requestAnimationFrame(() => res(null))))
  }
}

/** 真实鼠标点击 light DOM 目标（hit-ready 轮询后读视口中心坐标 CDP 派发；不 defocus——浮层链路对 blur 敏感） */
async function clickAt(page: import('@playwright/test').Page, sel: string): Promise<void> {
  await waitHitReady(page, () =>
    page.evaluate((s) => {
      const hitOk = (el2: Element | null, el: HTMLElement): boolean => {
        if (!el2) return false
        if (el2 === el || el.contains(el2)) return true
        // 多层 open shadow 宿主的 UA 命中行为：elementFromPoint 可能返回中层 shadow host
        // 而非最深元素——el2 是 el 的组合祖先（物理/ShadowRoot.host 链上任一节点）即视为
        // 目标可见可点（firefox 对 portal 宿主内控件的实测行为）
        let cur: Node | null = el
        while (cur) {
          if (cur === el2) return true
          cur = cur.parentNode
          if (cur instanceof ShadowRoot) cur = cur.host
        }
        return false
      }
      const el = document.querySelector(s) as HTMLElement
      if (!el) return { rect: { x: 0, y: 0, w: 0, h: 0 }, hitReady: false }
      const r = el.getBoundingClientRect()
      const el2 = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      return {
        rect: { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height },
        hitReady: r.width > 0 && r.height > 0 && hitOk(el2, el),
      }
    }, sel),
  )
  const pt = await page.evaluate((s) => {
    const el = document.querySelector(s) as HTMLElement
    const r = el.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  }, sel)
  await page.mouse.click(pt.x, pt.y)
}

/** 真实鼠标点击 shadow 内目标（select 触发器/选项等），同 clickAt 的 hit-ready 轮询 */
async function clickShadow(page: import('@playwright/test').Page, hostSel: string, innerSel: string): Promise<void> {
  await waitHitReady(page, () =>
    page.evaluate(
      ({ h, i }) => {
        const hitOk = (el2: Element | null, el: HTMLElement): boolean => {
          if (!el2) return false
          if (el2 === el || el.contains(el2)) return true
          // 多层 open shadow 宿主的 UA 命中行为：elementFromPoint 可能返回中层 shadow host
          // 而非最深元素——el2 是 el 的组合祖先（物理/ShadowRoot.host 链上任一节点）即视为
          // 目标可见可点（firefox 对 portal 宿主内控件的实测行为）
          let cur: Node | null = el
          while (cur) {
            if (cur === el2) return true
            cur = cur.parentNode
            if (cur instanceof ShadowRoot) cur = cur.host
          }
          return false
        }
        const host = document.querySelector(h) as HTMLElement & { shadowRoot: ShadowRoot }
        const el = host?.shadowRoot?.querySelector(i) as HTMLElement
        if (!el) return { rect: { x: 0, y: 0, w: 0, h: 0 }, hitReady: false }
        const r = el.getBoundingClientRect()
        const el2 = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
        return {
          rect: { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height },
          hitReady: r.width > 0 && r.height > 0 && hitOk(el2, el),
        }
      },
      { h: hostSel, i: innerSel },
    ),
  )
  const pt = await page.evaluate(
    ({ h, i }) => {
      const host = document.querySelector(h) as HTMLElement & { shadowRoot: ShadowRoot }
      const el = host.shadowRoot.querySelector(i) as HTMLElement
      const r = el.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    },
    { h: hostSel, i: innerSel },
  )
  await page.mouse.click(pt.x, pt.y)
}

/** 背景区 + 富内容 modal fixture：背景按钮/链接为 body 直接子（inert 施加层）+ 弹窗内按钮 + portal 出去的 select */
const MODAL_FIXTURE = `
  <section id="bg-area"><p>背景容器内容</p></section>
  <button id="bg" type="button">背景按钮</button>
  <a id="bg-link" href="#anchor">背景链接</a>
  <oas-modal id="m" append-to="body" title="inert 回归">
    <button id="inner-btn" type="button">弹窗内按钮</button>
    <oas-select id="inner-select" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"}]'></oas-select>
  </oas-modal>
`

test('modal append-to=body：背景 inert、背景按钮不可聚焦不可点、弹窗内与下拉可点、Esc 全还原', async ({ page }) => {
  await openIsolatedPage(page, MODAL_FIXTURE)
  await page.waitForFunction(() => document.getElementById('inner-select')?.shadowRoot != null)
  // 事件计数桩：背景按钮 / 弹窗内按钮 / select 写回
  await page.evaluate(() => {
    const w = window as unknown as Record<string, number>
    w.__bgClicks = 0
    w.__innerClicks = 0
    w.__selChange = 0
    document
      .getElementById('bg')!
      .addEventListener('click', () => (window as unknown as Record<string, number>).__bgClicks!++)
    document
      .getElementById('inner-btn')!
      .addEventListener('click', () => (window as unknown as Record<string, number>).__innerClicks!++)
    document
      .getElementById('inner-select')!
      .addEventListener('oas-change', () => (window as unknown as Record<string, number>).__selChange!++)
  })

  // 打开 modal（portal 落位 body）
  await page.evaluate(() => document.getElementById('m')!.setAttribute('visible', ''))
  await waitPortalOpen(page, '#m', '.oas-portal-modal')

  // 背景 inert：容器/按钮/链接全部屏蔽；portal 宿主（交互面）豁免
  const inert = await page.evaluate(() => ({
    area: document.getElementById('bg-area')!.hasAttribute('inert'),
    bg: document.getElementById('bg')!.hasAttribute('inert'),
    link: document.getElementById('bg-link')!.hasAttribute('inert'),
    host: (document.querySelector('.oas-portal-modal') as HTMLElement).hasAttribute('inert'),
    body: document.body.hasAttribute('inert'),
  }))
  expect(inert.area, '背景容器被屏蔽').toBe(true)
  expect(inert.bg, '背景按钮被屏蔽').toBe(true)
  expect(inert.link, '背景链接被屏蔽').toBe(true)
  expect(inert.host, 'modal portal 宿主豁免').toBe(false)
  expect(inert.body, '防自锁：body 不设 inert').toBe(false)

  // 背景按钮不可聚焦：focus() 在 inert 元素上是 no-op
  const focusBlocked = await page.evaluate(() => {
    const bg = document.getElementById('bg') as HTMLElement
    bg.focus()
    return document.activeElement !== bg
  })
  expect(focusBlocked, '背景按钮 focus() 不生效（inert 阻断）').toBe(true)

  // 背景按钮真实点击不可达：elementFromPoint 命中遮罩通道（inert 节点从 hit-test 移除，
  // 点击会落到其下方的遮罩上——遮罩关闭是 maskClosable 的正确用户语义，故此处只断言
  // 命中通道与计数为 0，「恢复可点」的对照在释放后补做，不真点 inert 元素引发穿透副作用）
  const hitInfo = await page.evaluate(() => {
    const bg = document.getElementById('bg') as HTMLElement
    const r = bg.getBoundingClientRect()
    const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    const host = document.querySelector('.oas-portal-modal')!
    return {
      hit: el === host || host.contains(el) || el === document.getElementById('bg-area'),
      hitText: el?.textContent?.trim().slice(0, 20) ?? '',
    }
  })
  expect(hitInfo.hit, `背景按钮中心被遮罩层截获（实际命中：${hitInfo.hitText}）`).toBe(true)

  // 弹窗内按钮仍可点（真实点击写回计数）
  await clickAt(page, '#inner-btn')
  expect(await page.evaluate(() => (window as unknown as Record<string, number>).__innerClicks), '弹窗内按钮可点').toBe(
    1,
  )

  // modal 内 select 下拉（portal 出去）仍可点：展开 → 选中写回 → 下拉宿主不被屏蔽
  await clickShadow(page, '#inner-select', '[part="trigger"]')
  await page.waitForSelector('.oas-portal-select')
  const selectHostInert = await page.evaluate(() =>
    (document.querySelector('.oas-portal-select') as HTMLElement).hasAttribute('inert'),
  )
  expect(selectHostInert, '下拉 portal 宿主不被屏蔽（晚于 inert 施加挂载）').toBe(false)
  await page.evaluate(() => {
    const opt = (document.querySelector('.oas-portal-select') as HTMLElement).shadowRoot!.querySelector(
      '[part="option"]',
    )!
    opt.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior })
  })
  await clickShadow(page, '.oas-portal-select', '[part="option"]')
  await page.waitForFunction(() => (window as unknown as Record<string, number>).__selChange === 1, undefined, {
    timeout: 5000,
  })

  // Esc 关闭：背景 inert 全部还原（等 portal 回收后断言）
  await page.keyboard.press('Escape')
  await waitPortalGone(page, '#m', '.oas-portal-modal')
  const restored = await page.evaluate(() => ({
    area: document.getElementById('bg-area')!.hasAttribute('inert'),
    bg: document.getElementById('bg')!.hasAttribute('inert'),
    link: document.getElementById('bg-link')!.hasAttribute('inert'),
    m: document.getElementById('m')!.hasAttribute('inert'),
    body: document.body.hasAttribute('inert'),
  }))
  expect(restored.area, '关闭后背景容器还原').toBe(false)
  expect(restored.bg, '关闭后背景按钮还原').toBe(false)
  expect(restored.link, '关闭后背景链接还原').toBe(false)
  expect(restored.m, '关闭后 modal 元素还原').toBe(false)
  expect(restored.body, 'body 保持无 inert').toBe(false)

  // 释放后对照：同一背景按钮恢复真实可点（反证 inert 期间的不可达是屏蔽生效而非事件通道问题）
  await clickAt(page, '#bg')
  expect(
    await page.evaluate(() => (window as unknown as Record<string, number>).__bgClicks),
    '关闭后背景按钮恢复可点（对照）',
  ).toBe(1)

  // 全程 console 零告警
  expect(
    (page as ConsolePage).__oasConsole,
    `console 零告警（实际：${(page as ConsolePage).__oasConsole.join(' | ')}）`,
  ).toEqual([])
})

test('嵌套：modal A 内开 drawer B——B 在顶时 A 被屏蔽、B 可交互；关 B 后 A 恢复；打开态 remove() 无残留', async ({
  page,
}) => {
  await openIsolatedPage(
    page,
    `
    <section id="bg2"><button id="bg2-btn" type="button">背景按钮</button></section>
    <oas-modal id="ma" append-to="body" title="外层">
      <button id="open-drawer" type="button">外层按钮</button>
      <oas-drawer id="db" append-to="body" title="嵌套抽屉" placement="right">
        <button id="drawer-btn" type="button">抽屉内按钮</button>
      </oas-drawer>
    </oas-modal>
  `,
  )
  await page.evaluate(() => {
    const w = window as unknown as Record<string, number>
    w.__bg2Clicks = 0
    w.__drawerBtnClicks = 0
    w.__outerBtnClicks = 0
    document
      .getElementById('bg2-btn')!
      .addEventListener('click', () => (window as unknown as Record<string, number>).__bg2Clicks!++)
    document
      .getElementById('drawer-btn')!
      .addEventListener('click', () => (window as unknown as Record<string, number>).__drawerBtnClicks!++)
    document
      .getElementById('open-drawer')!
      .addEventListener('click', () => (window as unknown as Record<string, number>).__outerBtnClicks!++)
  })

  // 打开 modal A
  await page.evaluate(() => document.getElementById('ma')!.setAttribute('visible', ''))
  await waitPortalOpen(page, '#ma', '.oas-portal-modal')

  // 打开 drawer B（嵌套：B 的宿主晚挂载、新句柄置顶）
  await page.evaluate(() => document.getElementById('db')!.setAttribute('visible', ''))
  await waitPortalOpen(page, '#db', '.oas-portal-drawer')

  const nested = await page.evaluate(() => ({
    bg2: document.getElementById('bg2')!.hasAttribute('inert'),
    hostA: (document.querySelector('.oas-portal-modal') as HTMLElement).hasAttribute('inert'),
    hostB: (document.querySelector('.oas-portal-drawer') as HTMLElement).hasAttribute('inert'),
  }))
  expect(nested.bg2, '背景保持屏蔽').toBe(true)
  expect(nested.hostB, '栈顶抽屉宿主豁免（可交互）').toBe(false)
  expect(nested.hostA, '下层 modal 宿主被栈顶屏蔽').toBe(true)

  // 抽屉内按钮真实可点
  await clickAt(page, '#drawer-btn')
  expect(
    await page.evaluate(() => (window as unknown as Record<string, number>).__drawerBtnClicks),
    '抽屉内按钮可点',
  ).toBe(1)

  // 关 B：A 宿主恢复可交互（外层按钮真实点击写回），背景保持屏蔽
  await page.evaluate(() => document.getElementById('db')!.removeAttribute('visible'))
  await waitPortalGone(page, '#db', '.oas-portal-drawer')
  const afterClose = await page.evaluate(() => ({
    hostA: (document.querySelector('.oas-portal-modal') as HTMLElement).hasAttribute('inert'),
    bg2: document.getElementById('bg2')!.hasAttribute('inert'),
  }))
  expect(afterClose.hostA, '关 B 后 A 宿主恢复可交互').toBe(false)
  expect(afterClose.bg2, 'A 仍在，背景保持屏蔽').toBe(true)
  await clickAt(page, '#open-drawer')
  expect(
    await page.evaluate(() => (window as unknown as Record<string, number>).__outerBtnClicks),
    'A 内按钮恢复可点',
  ).toBe(1)

  // Vue 式直接 remove() 打开态带插槽 drawer：背景不残留 B 的屏蔽，A 豁免不受影响
  await page.evaluate(() => document.getElementById('db')!.setAttribute('visible', ''))
  await waitPortalOpen(page, '#db', '.oas-portal-drawer')
  await page.evaluate(() => document.getElementById('db')!.remove())
  await page.waitForFunction(() => document.getElementById('db') == null)
  await waitPortalGone(page, '#db', '.oas-portal-drawer')
  // slotchange → update 重入（微任务）后断言稳态
  await page.evaluate(async () => {
    await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)))
  })
  const afterRemove = await page.evaluate(() => ({
    hostA: (document.querySelector('.oas-portal-modal') as HTMLElement).hasAttribute('inert'),
    bg2: document.getElementById('bg2')!.hasAttribute('inert'),
    body: document.body.hasAttribute('inert'),
  }))
  expect(afterRemove.hostA, 'remove B 后 A 宿主无残留屏蔽').toBe(false)
  expect(afterRemove.bg2, 'A 仍在，背景屏蔽保持（无重复施加残留）').toBe(true)
  expect(afterRemove.body, 'body 无 inert').toBe(false)

  // 关 A：全部还原
  await page.evaluate(() => document.getElementById('ma')!.removeAttribute('visible'))
  await waitPortalGone(page, '#ma', '.oas-portal-modal')
  const allRestored = await page.evaluate(() => ({
    bg2: document.getElementById('bg2')!.hasAttribute('inert'),
    hostA: document.querySelector('.oas-portal-modal') != null,
  }))
  expect(allRestored.bg2, '全部关闭后背景还原').toBe(false)
  expect(allRestored.hostA, 'portal 宿主已回收').toBe(false)

  expect(
    (page as ConsolePage).__oasConsole,
    `console 零告警（实际：${(page as ConsolePage).__oasConsole.join(' | ')}）`,
  ).toEqual([])
})

test('inert-background="off" 对照：背景不设 inert、背景按钮可聚焦', async ({ page }) => {
  await openIsolatedPage(
    page,
    `
    <section id="bg3"><button id="bg3-btn" type="button">背景按钮</button></section>
    <oas-modal id="m3" append-to="body" inert-background="off" title="off 回退"><p>内容</p></oas-modal>
  `,
  )
  await page.evaluate(() => document.getElementById('m3')!.setAttribute('visible', ''))
  await waitPortalOpen(page, '#m3', '.oas-portal-modal')

  const inert = await page.evaluate(() => ({
    bg: document.getElementById('bg3')!.hasAttribute('inert'),
    host: (document.querySelector('.oas-portal-modal') as HTMLElement).hasAttribute('inert'),
  }))
  expect(inert.bg, 'off 回退：背景不设 inert').toBe(false)
  expect(inert.host, '宿主不受影响').toBe(false)

  // 背景按钮可聚焦（对照组）
  const focusable = await page.evaluate(() => {
    const bg = document.getElementById('bg3-btn') as HTMLElement
    bg.focus()
    return document.activeElement === bg
  })
  expect(focusable, 'off 回退下背景按钮可聚焦').toBe(true)

  // 开态动态切回 on：背景即时屏蔽；再切 off 即时还原
  await page.evaluate(() => document.getElementById('m3')!.removeAttribute('inert-background'))
  await page.waitForFunction(() => document.getElementById('bg3')!.hasAttribute('inert'))
  await page.evaluate(() => document.getElementById('m3')!.setAttribute('inert-background', 'off'))
  await page.waitForFunction(() => !document.getElementById('bg3')!.hasAttribute('inert'))

  await page.keyboard.press('Escape')
  await waitPortalGone(page, '#m3', '.oas-portal-modal')
  expect(
    (page as ConsolePage).__oasConsole,
    `console 零告警（实际：${(page as ConsolePage).__oasConsole.join(' | ')}）`,
  ).toEqual([])
})

test('暗色主题：inert 生效、遮罩/面板配色正常（无视觉回归）', async ({ page }) => {
  // 暗色视觉断言在文档站页面跑：主题 token（--oas-color-overlay 等）由文档站样式表提供，
  // 独立隔离页无 token 背景（var 未解析 → computed 透明），不构成有效的视觉回归信号
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-modal')
  await page.evaluate(() => {
    const bg = document.createElement('button')
    bg.id = 'dark-bg'
    bg.textContent = '暗色背景按钮'
    document.body.appendChild(bg)
    const m = document.createElement('oas-modal')
    m.id = 'm-dark'
    m.setAttribute('append-to', 'body')
    m.setAttribute('title', '暗色 inert')
    m.innerHTML = '<button id="inner-btn-dark" type="button">弹窗内按钮</button>'
    document.body.appendChild(m)
    document.documentElement.classList.add('dark')
  })
  await page.waitForFunction(() => document.getElementById('m-dark')?.shadowRoot != null)
  await page.evaluate(() => {
    const w = window as unknown as Record<string, number>
    w.__innerClicksDark = 0
    document
      .getElementById('inner-btn-dark')!
      .addEventListener('click', () => (window as unknown as Record<string, number>).__innerClicksDark!++)
  })
  await page.evaluate(() => document.getElementById('m-dark')!.setAttribute('visible', ''))
  await waitPortalOpen(page, '#m-dark', '.oas-portal-modal')

  const probe = await page.evaluate(() => {
    const host = document.querySelector('.oas-portal-modal') as HTMLElement
    const root = host.shadowRoot!
    const mask = root.querySelector('[part="mask"]') as HTMLElement
    const panel = root.querySelector('[part="dialog"]') as HTMLElement
    const bg = document.getElementById('dark-bg')!
    return {
      bgInert: bg.hasAttribute('inert'),
      hostInert: host.hasAttribute('inert'),
      maskBg: getComputedStyle(mask).backgroundColor,
      panelBg: getComputedStyle(panel).backgroundColor,
      panelColor: getComputedStyle(panel).color,
    }
  })
  expect(probe.bgInert, '暗色下背景屏蔽生效').toBe(true)
  expect(probe.hostInert, '暗色下宿主豁免').toBe(false)
  expect(probe.maskBg, '暗色遮罩背景非透明').not.toBe('rgba(0, 0, 0, 0)')
  expect(probe.panelBg, '暗色面板背景非透明').not.toBe('rgba(0, 0, 0, 0)')
  expect(probe.panelColor, '暗色面板文字色非透明（可读）').not.toBe('rgba(0, 0, 0, 0)')
  expect(probe.panelColor).not.toBe(probe.panelBg)

  // 暗色下弹窗内按钮仍可点（交互不受主题影响）
  await clickAt(page, '#inner-btn-dark')
  expect(
    await page.evaluate(() => (window as unknown as Record<string, number>).__innerClicksDark),
    '暗色下弹窗内按钮可点',
  ).toBe(1)

  await page.keyboard.press('Escape')
  await waitPortalGone(page, '#m-dark', '.oas-portal-modal')
  expect(await page.evaluate(() => document.getElementById('dark-bg')!.hasAttribute('inert')), '暗色关闭后还原').toBe(
    false,
  )
})

/** 等待 shadow 内指定组件进入打开稳态（data-open + 打开静息态 transform 归 none） */
async function waitShadowStable(
  page: import('@playwright/test').Page,
  hostSel: string,
  compSel: string,
  timeout = 8000,
): Promise<void> {
  await page.waitForFunction(
    ({ hostSel, compSel }) => {
      const host = document.querySelector(hostSel) as HTMLElement & { shadowRoot: ShadowRoot }
      const comp = host.shadowRoot.querySelector(compSel) as HTMLElement & { shadowRoot: ShadowRoot }
      const panel = comp?.shadowRoot?.querySelector('[data-open]')
      return panel instanceof HTMLElement && getComputedStyle(panel).transform === 'none'
    },
    { hostSel, compSel },
    { timeout },
  )
}

/** 真实鼠标点击 shadow 内嵌套组件的 light 目标（x-app > modal > button 两层 shadow），同 clickAt 的 hit-ready 轮询 */
async function clickNested(
  page: import('@playwright/test').Page,
  xAppSel: string,
  compSel: string,
  btnSel: string,
): Promise<void> {
  await waitHitReady(page, () =>
    page.evaluate(
      ({ xAppSel, compSel, btnSel }) => {
        const hitOk = (el2: Element | null, btn: HTMLElement): boolean => {
          if (!el2) return false
          if (el2 === btn || btn.contains(el2)) return true
          let cur: Node | null = btn
          while (cur) {
            if (cur === el2) return true
            cur = cur.parentNode
            if (cur instanceof ShadowRoot) cur = cur.host
          }
          return false
        }
        const xa = document.querySelector(xAppSel) as HTMLElement & { shadowRoot: ShadowRoot }
        const comp = xa?.shadowRoot?.querySelector(compSel) as HTMLElement & { shadowRoot: ShadowRoot }
        const btn = (comp?.querySelector(btnSel) ?? comp?.shadowRoot?.querySelector(btnSel)) as HTMLElement
        if (!btn) return { rect: { x: 0, y: 0, w: 0, h: 0 }, hitReady: false }
        const r = btn.getBoundingClientRect()
        const el2 = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
        return {
          rect: { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height },
          hitReady: r.width > 0 && r.height > 0 && hitOk(el2, btn),
        }
      },
      { xAppSel, compSel, btnSel },
    ),
  )
  const pt = await page.evaluate(
    ({ xAppSel, compSel, btnSel }) => {
      const xa = document.querySelector(xAppSel) as HTMLElement & { shadowRoot: ShadowRoot }
      const comp = xa.shadowRoot.querySelector(compSel) as HTMLElement & { shadowRoot: ShadowRoot }
      const btn = (comp.querySelector(btnSel) ?? comp.shadowRoot?.querySelector(btnSel)) as HTMLElement
      const r = btn.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    },
    { xAppSel, compSel, btnSel },
  )
  await page.mouse.click(pt.x, pt.y)
}

test('shadow 内原位 modal：x-app 与路径豁免、外部与 shadow 内兄弟屏蔽、modal 内按钮可点、关闭还原', async ({
  page,
}) => {
  await openIsolatedPage(
    page,
    `
    <section id="bg-x">背景容器内容</section>
    <button id="bg-x-btn" type="button">背景按钮</button>
    <x-app-inert-e2e id="xa">
      <template shadowrootmode="open">
        <div class="wrap"><oas-modal id="xm" title="shadow 内弹窗"><button id="xm-btn" type="button">shadow 内按钮</button></oas-modal></div>
        <div class="inner-sib">shadow 内兄弟分支</div>
      </template>
    </x-app-inert-e2e>
    <script>
      // define 必须晚于元素解析：先升级的话 constructor 的 attachShadow 会抢先建 shadow，
      // 后续 DSD（shadowrootmode）变成「second declarative shadow root」被丢弃
      class XAppInertE2E extends HTMLElement {
        constructor() {
          super()
          if (!this.shadowRoot) this.attachShadow({ mode: 'open' })
        }
      }
      customElements.define('x-app-inert-e2e', XAppInertE2E)
    </script>
  `,
  )
  // 等 DSD shadow 内的 modal 升级（cdn module 加载后 customElements 接管）
  await page.waitForFunction(
    () =>
      (document.getElementById('xa') as HTMLElement & { shadowRoot: ShadowRoot })?.shadowRoot?.querySelector('#xm')
        ?.shadowRoot != null,
    undefined,
    { timeout: 10000 },
  )
  await page.evaluate(() => {
    const w = window as unknown as Record<string, number>
    w.__xmClicks = 0
    const xa = document.getElementById('xa') as HTMLElement & { shadowRoot: ShadowRoot }
    xa.shadowRoot
      .querySelector('#xm-btn')!
      .addEventListener('click', () => (window as unknown as Record<string, number>).__xmClicks!++)
  })

  // 打开 shadow 内原位 modal（visible 属性触发完整打开链）
  await page.evaluate(() => {
    const xa = document.getElementById('xa') as HTMLElement & { shadowRoot: ShadowRoot }
    xa.shadowRoot.querySelector('#xm')!.setAttribute('visible', '')
  })
  await waitShadowStable(page, '#xa', '#xm')

  const inert = await page.evaluate(() => {
    const xa = document.getElementById('xa') as HTMLElement & { shadowRoot: ShadowRoot }
    const root = xa.shadowRoot
    return {
      xa: xa.hasAttribute('inert'),
      wrap: root.querySelector('.wrap')!.hasAttribute('inert'),
      modal: root.querySelector('#xm')!.hasAttribute('inert'),
      bg: document.getElementById('bg-x')!.hasAttribute('inert'),
      bgBtn: document.getElementById('bg-x-btn')!.hasAttribute('inert'),
      innerSib: root.querySelector('.inner-sib')!.hasAttribute('inert'),
    }
  })
  expect(inert.xa, 'shadow host 不被 inert（跨 shadow 自锁修复）').toBe(false)
  expect(inert.wrap, 'shadow 内路径节点豁免').toBe(false)
  expect(inert.modal, 'modal 自身豁免（可点击可聚焦）').toBe(false)
  expect(inert.bg, 'x-app 外背景容器屏蔽').toBe(true)
  expect(inert.bgBtn, 'x-app 外背景按钮屏蔽').toBe(true)
  expect(inert.innerSib, 'shadow 内路径外兄弟分支屏蔽（组合树钻取）').toBe(true)

  // modal 内按钮真实点击可触发（自锁修复的行为证据）
  await clickNested(page, '#xa', '#xm', '#xm-btn')
  expect(
    await page.evaluate(() => (window as unknown as Record<string, number>).__xmClicks),
    'shadow 内 modal 按钮可点',
  ).toBe(1)

  // 关闭：全部还原
  await page.evaluate(() => {
    const xa = document.getElementById('xa') as HTMLElement & { shadowRoot: ShadowRoot }
    xa.shadowRoot.querySelector('#xm')!.removeAttribute('visible')
  })
  await page.waitForFunction(() => {
    const xa = document.getElementById('xa') as HTMLElement & { shadowRoot: ShadowRoot }
    return xa.shadowRoot.querySelector('#xm')!.hasAttribute('visible') === false
  })
  const restored = await page.evaluate(() => {
    const xa = document.getElementById('xa') as HTMLElement & { shadowRoot: ShadowRoot }
    const root = xa.shadowRoot
    return {
      xa: xa.hasAttribute('inert'),
      bg: document.getElementById('bg-x')!.hasAttribute('inert'),
      innerSib: root.querySelector('.inner-sib')!.hasAttribute('inert'),
    }
  })
  expect(restored.xa, '关闭后宿主还原').toBe(false)
  expect(restored.bg, '关闭后背景还原').toBe(false)
  expect(restored.innerSib, '关闭后 shadow 内兄弟还原').toBe(false)

  expect(
    (page as ConsolePage).__oasConsole,
    `console 零告警（实际：${(page as ConsolePage).__oasConsole.join(' | ')}）`,
  ).toEqual([])
})

test('shadow 内 modal + append-to=body：背景（含 x-app）inert、portal 面板可点', async ({ page }) => {
  await openIsolatedPage(
    page,
    `
    <section id="bg-y">背景容器内容</section>
    <x-app-inert-y id="xa-y">
      <template shadowrootmode="open"><oas-modal id="ym" append-to="body" title="shadow 内 portal"><button id="ym-btn" type="button">portal 按钮可点</button></oas-modal></template>
    </x-app-inert-y>
    <script>
      // define 必须晚于元素解析（同场景 ①：先升级会抢建 shadow、DSD 被丢弃）
      class XAppInertY extends HTMLElement {
        constructor() {
          super()
          if (!this.shadowRoot) this.attachShadow({ mode: 'open' })
        }
      }
      customElements.define('x-app-inert-y', XAppInertY)
    </script>
  `,
  )
  await page.waitForFunction(
    () =>
      (document.getElementById('xa-y') as HTMLElement & { shadowRoot: ShadowRoot })?.shadowRoot?.querySelector('#ym')
        ?.shadowRoot != null,
    undefined,
    { timeout: 10000 },
  )
  await page.evaluate(() => {
    const w = window as unknown as Record<string, number>
    w.__ymClicks = 0
    const xa = document.getElementById('xa-y') as HTMLElement & { shadowRoot: ShadowRoot }
    xa.shadowRoot
      .querySelector('#ym-btn')!
      .addEventListener('click', () => (window as unknown as Record<string, number>).__ymClicks!++)
  })
  await page.evaluate(() => {
    const xa = document.getElementById('xa-y') as HTMLElement & { shadowRoot: ShadowRoot }
    xa.shadowRoot.querySelector('#ym')!.setAttribute('visible', '')
  })
  // portal 宿主按 __overlayPortalOwner === shadow 内组件配对（owner 在 shadow 内，物理链 body 查不到组件——用 owner 元素引用配对）
  await page.waitForFunction(
    () => {
      const xa = document.getElementById('xa-y') as HTMLElement & { shadowRoot: ShadowRoot }
      const comp = xa.shadowRoot.querySelector('#ym')
      return [...document.querySelectorAll('.oas-portal-modal')].some(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
      )
    },
    undefined,
    { timeout: 8000 },
  )
  await page.waitForFunction(
    () => {
      const host = [...document.querySelectorAll('.oas-portal-modal')].find(
        (h) =>
          (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner ===
          (document.getElementById('xa-y') as HTMLElement & { shadowRoot: ShadowRoot }).shadowRoot.querySelector('#ym'),
      )
      const panel = host?.shadowRoot?.querySelector('[data-open]')
      return panel instanceof HTMLElement && getComputedStyle(panel).transform === 'none'
    },
    undefined,
    { timeout: 8000 },
  )

  const inert = await page.evaluate(() => {
    const xa = document.getElementById('xa-y') as HTMLElement & { shadowRoot: ShadowRoot }
    const comp = xa.shadowRoot.querySelector('#ym')
    const host = [...document.querySelectorAll('.oas-portal-modal')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
    )!
    return {
      bg: document.getElementById('bg-y')!.hasAttribute('inert'),
      xa: xa.hasAttribute('inert'),
      host: host.hasAttribute('inert'),
    }
  })
  expect(inert.bg, '背景容器屏蔽').toBe(true)
  expect(inert.xa, 'owner 所在 shadow 宿主被屏蔽（host 在 body 下不豁免 owner 链——嵌套语义）').toBe(true)
  expect(inert.host, 'portal 宿主（交互面）豁免').toBe(false)

  // portal 面板内按钮可点（桥接在宿主 light DOM；hit-ready 轮询后真实点击）
  await waitHitReady(page, () =>
    page.evaluate(() => {
      const hitOk = (el2: Element | null, btn: HTMLElement): boolean => {
        if (!el2) return false
        if (el2 === btn || btn.contains(el2)) return true
        // 多层 open shadow 宿主的 UA 命中行为：elementFromPoint 可能返回中层 shadow host
        // 而非最深元素——el2 是 btn 的组合祖先（物理/ShadowRoot.host 链上任一节点）即视为
        // 目标可见可点（firefox 对 portal 宿主内控件的实测行为）
        let cur: Node | null = btn
        while (cur) {
          if (cur === el2) return true
          cur = cur.parentNode
          if (cur instanceof ShadowRoot) cur = cur.host
        }
        return false
      }
      const xa = document.getElementById('xa-y') as HTMLElement & { shadowRoot: ShadowRoot }
      const comp = xa.shadowRoot.querySelector('#ym')
      const host = [...document.querySelectorAll('.oas-portal-modal')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
      )
      const btn = host?.querySelector('#ym-btn') as HTMLElement
      if (!btn) return { rect: { x: 0, y: 0, w: 0, h: 0 }, hitReady: false }
      const r = btn.getBoundingClientRect()
      const el2 = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      return {
        rect: { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height },
        hitReady: r.width > 0 && r.height > 0 && hitOk(el2, btn),
      }
    }),
  )
  const pt = await page.evaluate(() => {
    const xa = document.getElementById('xa-y') as HTMLElement & { shadowRoot: ShadowRoot }
    const comp = xa.shadowRoot.querySelector('#ym')
    const host = [...document.querySelectorAll('.oas-portal-modal')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
    )!
    const btn = host.querySelector('#ym-btn')!
    const r = btn.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })
  await page.mouse.click(pt.x, pt.y)
  expect(
    await page.evaluate(() => (window as unknown as Record<string, number>).__ymClicks),
    'portal 面板内按钮可点',
  ).toBe(1)

  // 关闭还原
  await page.evaluate(() => {
    const xa = document.getElementById('xa-y') as HTMLElement & { shadowRoot: ShadowRoot }
    xa.shadowRoot.querySelector('#ym')!.removeAttribute('visible')
  })
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-modal').length === 0, undefined, {
    timeout: 8000,
  })
  expect(await page.evaluate(() => document.getElementById('bg-y')!.hasAttribute('inert')), '关闭后背景还原').toBe(
    false,
  )
  expect(
    await page.evaluate(() => (document.getElementById('xa-y') as HTMLElement).hasAttribute('inert')),
    '关闭后 x-app 还原',
  ).toBe(false)

  expect(
    (page as ConsolePage).__oasConsole,
    `console 零告警（实际：${(page as ConsolePage).__oasConsole.join(' | ')}）`,
  ).toEqual([])
})

test('fullscreen 内原位 modal：fs 元素（owner）不被 inert、fs 外背景屏蔽、退出还原', async ({ page }) => {
  await openIsolatedPage(
    page,
    `
    <section id="bg-z"><p>全屏外背景</p></section>
    <button id="fs-btn" type="button">进入全屏</button>
    <oas-modal id="zm" title="全屏内弹窗"><button id="zm-btn" type="button">全屏弹窗按钮</button></oas-modal>
  `,
  )
  // 真实手势内 requestFullscreen（无手势的 API 调用会被浏览器拒绝）
  await page.evaluate(() => {
    document.getElementById('fs-btn')!.addEventListener('click', () => {
      void document.getElementById('zm')!.requestFullscreen?.()
    })
  })
  await clickAt(page, '#fs-btn')
  await page.waitForFunction(() => document.fullscreenElement != null, undefined, { timeout: 8000 }).catch(() => {})
  const fsActive = await page.evaluate(() => document.fullscreenElement != null)
  test.skip(!fsActive, '当前引擎 headless 不支持 Fullscreen API')

  await page.evaluate(() => document.getElementById('zm')!.setAttribute('visible', ''))
  // 原位打开稳态
  await page.waitForFunction(
    () => {
      const comp = document.getElementById('zm') as HTMLElement & { shadowRoot: ShadowRoot }
      const panel = comp.shadowRoot?.querySelector('[data-open]')
      return panel instanceof HTMLElement && getComputedStyle(panel).transform === 'none'
    },
    undefined,
    { timeout: 8000 },
  )

  const inert = await page.evaluate(() => ({
    zm: document.getElementById('zm')!.hasAttribute('inert'),
    html: document.documentElement.hasAttribute('inert'),
    body: document.body.hasAttribute('inert'),
    bg: document.getElementById('bg-z')!.hasAttribute('inert'),
  }))
  expect(inert.zm, 'fs 元素（owner）不被 inert').toBe(false)
  expect(inert.html, '防自锁：html 不设 inert').toBe(false)
  expect(inert.body, '防自锁：body 不设 inert').toBe(false)
  expect(inert.bg, '全屏外背景屏蔽').toBe(true)

  // 全屏弹窗内按钮可点
  await page.evaluate(() => {
    const w = window as unknown as Record<string, number>
    w.__zmClicks = 0
    document
      .getElementById('zm-btn')!
      .addEventListener('click', () => (window as unknown as Record<string, number>).__zmClicks!++)
  })
  await clickAt(page, '#zm-btn')
  expect(
    await page.evaluate(() => (window as unknown as Record<string, number>).__zmClicks),
    '全屏弹窗内按钮可点',
  ).toBe(1)

  // 退出全屏 + 关闭：还原
  await page.evaluate(() => void document.exitFullscreen?.())
  await page.waitForFunction(() => document.fullscreenElement == null, undefined, { timeout: 8000 }).catch(() => {})
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.getElementById('zm')!.hasAttribute('visible'), undefined, {
    timeout: 8000,
  })
  expect(await page.evaluate(() => document.getElementById('bg-z')!.hasAttribute('inert')), '关闭后背景还原').toBe(
    false,
  )

  expect(
    (page as ConsolePage).__oasConsole,
    `console 零告警（实际：${(page as ConsolePage).__oasConsole.join(' | ')}）`,
  ).toEqual([])
})

test('文档站 modal 页：DemoBlock 卡片（oas-card slot 投影）内原位 modal——焦点进入、Tab、背景点击不可穿透、Esc 全还原', async ({
  page,
}) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-modal')
  await page.waitForFunction(
    () => {
      const btn = document.querySelector('.demo-block .demo-block__body oas-button') as
        | (HTMLElement & { shadowRoot: ShadowRoot })
        | null
      return btn?.shadowRoot?.querySelector('[part="button"]') != null && btn.getBoundingClientRect().height > 0
    },
    undefined,
    { timeout: 15000 },
  )

  // 真实鼠标点击第一个 DemoBlock 的「打开对话框」按钮（先滚入视口居中，避开顶部提示条）
  await page.evaluate(() => {
    const btn = document.querySelector('.demo-block .demo-block__body oas-button') as HTMLElement
    btn.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior })
  })
  await page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res(null)))))
  const triggerPt = await page.evaluate(() => {
    const btn = document.querySelector('.demo-block .demo-block__body oas-button') as HTMLElement & {
      shadowRoot: ShadowRoot
    }
    const inner = btn.shadowRoot.querySelector('[part="button"]') as HTMLElement
    const r = inner.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })
  // 真实指针点击（down/up 分离）：WebKit 鼠标点击按钮不自动聚焦且会把已有焦点退回 body，
  // 在 mouseup 触发 click 前把触发按钮设为活动元素，确保「关闭后焦点归还触发按钮」的 opener
  // 语义在三引擎下都可测（事件仍走真实指针命中路径）
  await page.mouse.move(triggerPt.x, triggerPt.y)
  await page.mouse.down()
  await page.evaluate(() => {
    const btn = document.querySelector('.demo-block .demo-block__body oas-button') as HTMLElement & {
      shadowRoot: ShadowRoot
    }
    btn.shadowRoot.querySelector<HTMLElement>('[part="button"]')?.focus()
  })
  await page.mouse.up()

  // 等打开过渡结束（data-open + 静息态 transform 归 none）
  await page.waitForFunction(
    () => {
      const m = document.getElementById('modal-basic') as (HTMLElement & { shadowRoot: ShadowRoot }) | null
      if (!m?.hasAttribute('visible')) return false
      const dialog = m.shadowRoot?.querySelector('.dialog') as HTMLElement | null
      return !!dialog?.hasAttribute('data-open') && getComputedStyle(dialog).transform === 'none'
    },
    undefined,
    { timeout: 8000 },
  )

  const probeActive = () =>
    page.evaluate(() => {
      let ae: Element | null = document.activeElement
      while (ae && ae.shadowRoot && ae.shadowRoot.activeElement) ae = ae.shadowRoot.activeElement
      const modal = document.getElementById('modal-basic') as (HTMLElement & { shadowRoot: ShadowRoot }) | null
      const cancel = modal?.shadowRoot?.querySelector('[part="cancel"]') ?? null
      const ok = modal?.shadowRoot?.querySelector('[part="ok"]') ?? null
      const card = document.querySelector('.demo-block') as (HTMLElement & { shadowRoot: ShadowRoot }) | null
      return {
        documentActive: document.activeElement?.tagName ?? null,
        documentActiveId: document.activeElement?.id ?? '',
        deepTag: ae?.tagName ?? null,
        deepPart: ae?.getAttribute('part') ?? '',
        isCancel: cancel != null && ae === cancel,
        isOk: ok != null && ae === ok,
        cardLinkInert: card?.shadowRoot?.querySelector('.card-link')?.hasAttribute('inert') ?? null,
      }
    })

  // 1. 打开后深焦点链抵达 #modal-basic 的 [part="cancel"]（卡片 shadow 路径不得被 inert）
  const opened = await probeActive()
  expect(opened.cardLinkInert, `oas-card shadow 路径 .card-link 不被 inert（实际态：${JSON.stringify(opened)}）`).toBe(
    false,
  )
  expect(opened.isCancel, `打开后深焦点抵达 #modal-basic 取消按钮（实际态：${JSON.stringify(opened)}）`).toBe(true)

  // 2. 真实 Tab：焦点移至 #modal-basic 的 [part="ok"]（不离开模态）
  await page.keyboard.press('Tab')
  const afterTab = await probeActive()
  expect(afterTab.isOk, `Tab 后焦点移至 #modal-basic 确定按钮（实际态：${JSON.stringify(afterTab)}）`).toBe(true)

  // 3. 真实鼠标点击背景「打开（设置 visible）」按钮中心坐标：#modal-ctrl 不得打开、#modal-basic 仍打开。
  // 遮罩全屏覆盖视口会截获点击：先临时给 .mask 设 pointer-events:none 把点击放行到背景坐标，
  // 并先断言命中链在 inert-background="off" 下确实落在背景按钮子树（证明点击真的发往背景而非
  // 遮罩），再恢复默认 inert-background="on" 断言命中链跳过背景按钮（inert 生效）→ 真实点击不得
  // 激活背景按钮；遮罩 pointer-events 于点击后还原，再走 Esc 关闭。
  await page.evaluate(() => {
    const btns = [...document.querySelectorAll('.demo-block .demo-block__body oas-button')] as HTMLElement[]
    const bgBtn = btns.find((b) => (b.textContent ?? '').includes('打开（设置 visible）'))
    bgBtn?.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior })
  })
  await page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res(null)))))
  const bgPt = await page.evaluate(() => {
    const btns = [...document.querySelectorAll('.demo-block .demo-block__body oas-button')] as HTMLElement[]
    const bgBtn = btns.find((b) => (b.textContent ?? '').includes('打开（设置 visible）'))
    if (!bgBtn) throw new Error('未找到背景「打开（设置 visible）」按钮')
    const inner = (bgBtn.shadowRoot?.querySelector('[part="button"]') as HTMLElement | null) ?? bgBtn
    const r = inner.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })
  const probeBgHit = (x: number, y: number) =>
    page.evaluate(
      ({ x, y }) => {
        const btns = [...document.querySelectorAll('.demo-block .demo-block__body oas-button')] as HTMLElement[]
        const bgBtn = btns.find((b) => (b.textContent ?? '').includes('打开（设置 visible）'))!
        const chain: string[] = []
        let hitBg = false
        let cur: Node | null = document.elementFromPoint(x, y)
        while (cur) {
          if (cur === bgBtn) hitBg = true
          const el = cur instanceof Element ? cur : null
          chain.push(
            el
              ? `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${el.className ? `.${String(el.className)}` : ''}`
              : cur.nodeName,
          )
          cur = cur.parentNode
          if (cur instanceof ShadowRoot) cur = cur.host
        }
        return { hitBg, chain }
      },
      { x, y },
    )
  await page.evaluate(() => {
    const mask = (
      document.getElementById('modal-basic') as HTMLElement & { shadowRoot: ShadowRoot }
    ).shadowRoot.querySelector('.mask') as HTMLElement
    mask.style.pointerEvents = 'none'
    document.getElementById('modal-basic')!.setAttribute('inert-background', 'off')
  })
  await page.waitForFunction(() => {
    const btns = [...document.querySelectorAll('.demo-block .demo-block__body oas-button')] as HTMLElement[]
    const bgBtn = btns.find((b) => (b.textContent ?? '').includes('打开（设置 visible）'))
    return bgBtn != null && bgBtn.closest('[inert]') == null
  })
  const hitOff = await probeBgHit(bgPt.x, bgPt.y)
  expect(
    hitOff.hitBg,
    `inert-background="off" 时命中链落在背景按钮子树（证明点击发往背景而非遮罩；实际链：${hitOff.chain.join(' < ')}）`,
  ).toBe(true)
  await page.evaluate(() => document.getElementById('modal-basic')!.removeAttribute('inert-background'))
  await page.waitForFunction(() => {
    const btns = [...document.querySelectorAll('.demo-block .demo-block__body oas-button')] as HTMLElement[]
    const bgBtn = btns.find((b) => (b.textContent ?? '').includes('打开（设置 visible）'))
    return bgBtn != null && bgBtn.closest('[inert]') != null
  })
  const hitOn = await probeBgHit(bgPt.x, bgPt.y)
  expect(
    hitOn.hitBg,
    `inert-background="on" 时命中链跳过背景按钮（inert 阻断命中；实际链：${hitOn.chain.join(' < ')}）`,
  ).toBe(false)
  // 背景按钮 focus() 阻断断言（对齐同文件 focusBlocked 口径）
  const bgFocusBlocked = await page.evaluate(() => {
    const btns = [...document.querySelectorAll('.demo-block .demo-block__body oas-button')] as HTMLElement[]
    const bgBtn = btns.find((b) => (b.textContent ?? '').includes('打开（设置 visible）'))!
    const inner = bgBtn.shadowRoot?.querySelector('[part="button"]') as HTMLElement | null
    inner?.focus()
    let ae: Element | null = document.activeElement
    while (ae && ae.shadowRoot && ae.shadowRoot.activeElement) ae = ae.shadowRoot.activeElement
    return !(ae === bgBtn || ae === inner || (inner != null && inner.contains(ae)))
  })
  expect(bgFocusBlocked, '背景按钮 focus() 不生效（inert 阻断）').toBe(true)
  await page.mouse.click(bgPt.x, bgPt.y)
  const afterBgClick = await page.evaluate(() => ({
    ctrlVisible: document.getElementById('modal-ctrl')?.hasAttribute('visible') ?? null,
    basicVisible: document.getElementById('modal-basic')?.hasAttribute('visible') ?? null,
  }))
  expect(afterBgClick.ctrlVisible, '背景按钮被 inert 拦截：#modal-ctrl 不得打开').toBe(false)
  expect(afterBgClick.basicVisible, '#modal-basic 仍打开（点击未穿透/误关）').toBe(true)
  await page.evaluate(() => {
    const mask = (
      document.getElementById('modal-basic') as HTMLElement & { shadowRoot: ShadowRoot }
    ).shadowRoot.querySelector('.mask') as HTMLElement
    mask.style.pointerEvents = ''
  })

  // 4. 真实 Escape：关闭、inert 全部还原、焦点归还触发按钮、body 滚动锁还原
  await page.keyboard.press('Escape')
  await page.waitForFunction(
    () => document.getElementById('modal-basic')?.hasAttribute('visible') === false,
    undefined,
    {
      timeout: 8000,
    },
  )
  const afterEsc = await page.evaluate(() => {
    const left: string[] = []
    const walk = (root: Document | ShadowRoot): void => {
      for (const el of root.querySelectorAll('[inert]')) {
        left.push(`${el.tagName.toLowerCase()}${el.className ? `.${String(el.className)}` : ''}`)
      }
      for (const el of root.querySelectorAll('*')) {
        if (el.shadowRoot) walk(el.shadowRoot)
      }
    }
    walk(document)
    const trigger = document.querySelector('.demo-block .demo-block__body oas-button') as
      | (HTMLElement & { shadowRoot: ShadowRoot })
      | null
    let ae: Element | null = document.activeElement
    while (ae && ae.shadowRoot && ae.shadowRoot.activeElement) ae = ae.shadowRoot.activeElement
    const triggerInner = trigger?.shadowRoot?.querySelector('[part="button"]') ?? null
    return {
      lightInert: document.querySelectorAll('[inert]').length,
      shadowInert: left,
      focusOnTrigger: ae === trigger || ae === triggerInner,
      deepTag: ae?.tagName ?? null,
      bodyOverflow: document.body.style.overflow,
    }
  })
  expect(afterEsc.lightInert, 'Esc 后 document 内无残留 inert').toBe(0)
  expect(afterEsc.shadowInert, `Esc 后 shadow 内无残留 inert（实际：${afterEsc.shadowInert.join(', ')}）`).toEqual([])
  expect(afterEsc.focusOnTrigger, `焦点归还触发按钮（实际：${afterEsc.deepTag}）`).toBe(true)
  expect(afterEsc.bodyOverflow, 'body 滚动锁已还原（body.style.overflow 为空）').toBe('')

  expect(
    (page as ConsolePage).__oasConsole,
    `console 零告警（实际：${(page as ConsolePage).__oasConsole.join(' | ')}）`,
  ).toEqual([])
})

test('文档站 modal 页反证：mask 放行且 inert-background="off" 时同一背景点击会打开 #modal-ctrl', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-modal')
  await page.waitForFunction(
    () => {
      const btn = document.querySelector('.demo-block .demo-block__body oas-button') as
        | (HTMLElement & { shadowRoot: ShadowRoot })
        | null
      return btn?.shadowRoot?.querySelector('[part="button"]') != null && btn.getBoundingClientRect().height > 0
    },
    undefined,
    { timeout: 15000 },
  )
  // 打开 #modal-basic：真实鼠标点击首个 DemoBlock「打开对话框」
  await page.evaluate(() => {
    const btn = document.querySelector('.demo-block .demo-block__body oas-button') as HTMLElement
    btn.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior })
  })
  await page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res(null)))))
  const triggerPt = await page.evaluate(() => {
    const btn = document.querySelector('.demo-block .demo-block__body oas-button') as HTMLElement & {
      shadowRoot: ShadowRoot
    }
    const inner = btn.shadowRoot.querySelector('[part="button"]') as HTMLElement
    const r = inner.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })
  await page.mouse.click(triggerPt.x, triggerPt.y)
  await page.waitForFunction(
    () => {
      const m = document.getElementById('modal-basic') as (HTMLElement & { shadowRoot: ShadowRoot }) | null
      if (!m?.hasAttribute('visible')) return false
      const dialog = m.shadowRoot?.querySelector('.dialog') as HTMLElement | null
      return !!dialog?.hasAttribute('data-open') && getComputedStyle(dialog).transform === 'none'
    },
    undefined,
    { timeout: 8000 },
  )
  // 滚动到背景「打开（设置 visible）」按钮并取中心坐标
  await page.evaluate(() => {
    const btns = [...document.querySelectorAll('.demo-block .demo-block__body oas-button')] as HTMLElement[]
    const bgBtn = btns.find((b) => (b.textContent ?? '').includes('打开（设置 visible）'))
    bgBtn?.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior })
  })
  await page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res(null)))))
  const bgPt = await page.evaluate(() => {
    const btns = [...document.querySelectorAll('.demo-block .demo-block__body oas-button')] as HTMLElement[]
    const bgBtn = btns.find((b) => (b.textContent ?? '').includes('打开（设置 visible）'))
    if (!bgBtn) throw new Error('未找到背景「打开（设置 visible）」按钮')
    const inner = (bgBtn.shadowRoot?.querySelector('[part="button"]') as HTMLElement | null) ?? bgBtn
    const r = inner.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })
  // 放行遮罩命中 + 关闭 inert：同一坐标真实点击必须打开 #modal-ctrl（证明命中路径可达背景按钮）
  await page.evaluate(() => {
    const mask = (
      document.getElementById('modal-basic') as HTMLElement & { shadowRoot: ShadowRoot }
    ).shadowRoot.querySelector('.mask') as HTMLElement
    mask.style.pointerEvents = 'none'
    document.getElementById('modal-basic')!.setAttribute('inert-background', 'off')
  })
  await page.waitForFunction(() => {
    const btns = [...document.querySelectorAll('.demo-block .demo-block__body oas-button')] as HTMLElement[]
    const bgBtn = btns.find((b) => (b.textContent ?? '').includes('打开（设置 visible）'))
    return bgBtn != null && bgBtn.closest('[inert]') == null
  })
  await page.mouse.click(bgPt.x, bgPt.y)
  await expect
    .poll(() => page.evaluate(() => document.getElementById('modal-ctrl')?.hasAttribute('visible') ?? null))
    .toBe(true)
  expect(
    (page as ConsolePage).__oasConsole,
    `console 零告警（实际：${(page as ConsolePage).__oasConsole.join(' | ')}）`,
  ).toEqual([])
})

test('模态内已打开的 append-to 浮层（tooltip / select）在另一模态开关重算后仍豁免且可交互，外部浮层仍屏蔽', async ({
  page,
}) => {
  await openIsolatedPage(
    page,
    `
    <button id="bg-fl" type="button">背景按钮</button>
    <oas-tooltip id="tip-out" append-to="body" interactive content="外部提示" open><button type="button">外</button></oas-tooltip>
    <oas-modal id="m-fl" append-to="body" visible title="浮层豁免">
      <oas-tooltip id="tip-in" append-to="body" interactive content="模态内提示" open><button type="button">内</button></oas-tooltip>
      <oas-select id="sel-fl" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"}]'></oas-select>
    </oas-modal>
  `,
  )
  await page.waitForFunction(
    () =>
      document.getElementById('tip-in')?.shadowRoot != null &&
      document.getElementById('tip-out')?.shadowRoot != null &&
      document.getElementById('sel-fl')?.shadowRoot != null,
  )
  await page.waitForSelector('.oas-portal-tooltip')
  await page.evaluate(() => {
    const w = window as unknown as Record<string, number>
    w.__flSelChange = 0
    document
      .getElementById('sel-fl')!
      .addEventListener('oas-change', () => (window as unknown as Record<string, number>).__flSelChange!++)
  })

  await waitPortalOpen(page, '#m-fl', '.oas-portal-modal')
  await clickShadow(page, '#sel-fl', '[part="trigger"]')
  await page.waitForSelector('.oas-portal-select')

  const readHosts = () =>
    page.evaluate(() => {
      const hostOf = (id: string) =>
        [...document.querySelectorAll<HTMLElement>('.oas-portal-tooltip')].find(
          (h) =>
            (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner ===
            document.getElementById(id),
        )!
      const tipInHost = hostOf('tip-in')
      const tipOutHost = hostOf('tip-out')
      const selHost = document.querySelector<HTMLElement>('.oas-portal-select')!
      const tip = tipInHost.shadowRoot!.querySelector<HTMLElement>('[part="tip"]')!
      const r = tip.getBoundingClientRect()
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      return {
        bgInert: document.getElementById('bg-fl')!.hasAttribute('inert'),
        tipInInert: tipInHost.hasAttribute('inert'),
        tipOutInert: tipOutHost.hasAttribute('inert'),
        selInert: selHost.hasAttribute('inert'),
        hitInTip: tipInHost.shadowRoot!.contains(hit!) || tipInHost.contains(hit!),
      }
    })

  // 模态内 tooltip 先于/随模态打开、select 展开后：两者宿主均不被 inert；外部 tooltip 被屏蔽
  const initial = await readHosts()
  expect(initial.bgInert, '背景屏蔽').toBe(true)
  expect(initial.tipInInert, '模态内预开 tooltip 宿主豁免').toBe(false)
  expect(initial.selInert, '模态内展开的 select 宿主豁免').toBe(false)
  expect(initial.tipOutInert, '外部无关 append-to tooltip 仍被屏蔽').toBe(true)
  expect(initial.hitInTip, '模态内 interactive tooltip 可命中').toBe(true)

  // 开/关第二个兄弟模态触发全量重算：栈顶期间下层模态的浮层一并屏蔽；回退后恢复豁免且下拉仍可点选
  await page.evaluate(() => {
    const m2 = document.createElement('oas-modal')
    m2.id = 'm-fl2'
    m2.setAttribute('append-to', 'body')
    m2.setAttribute('visible', '')
    m2.innerHTML = '<p>第二层</p>'
    document.body.appendChild(m2)
  })
  await waitPortalOpen(page, '#m-fl2', '.oas-portal-modal')
  const duringSecond = await readHosts()
  expect(duringSecond.tipInInert, '第二模态在顶时，下层模态的 tooltip 被屏蔽').toBe(true)
  expect(duringSecond.selInert, '第二模态在顶时，下层模态的 select 被屏蔽').toBe(true)

  await page.evaluate(() => document.getElementById('m-fl2')!.removeAttribute('visible'))
  await waitPortalGone(page, '#m-fl2', '.oas-portal-modal')
  const afterSecond = await readHosts()
  expect(afterSecond.bgInert, '回退后背景保持屏蔽').toBe(true)
  expect(afterSecond.tipInInert, '回退后模态内 tooltip 恢复豁免').toBe(false)
  expect(afterSecond.selInert, '回退后模态内 select 恢复豁免').toBe(false)
  expect(afterSecond.tipOutInert, '外部 tooltip 仍屏蔽').toBe(true)
  expect(afterSecond.hitInTip, '回退后模态内 tooltip 恢复可命中').toBe(true)

  await page.evaluate(() => {
    const opt = document.querySelector('.oas-portal-select')!.shadowRoot!.querySelector('[part="option"]')!
    opt.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior })
  })
  await clickShadow(page, '.oas-portal-select', '[part="option"]')
  await page.waitForFunction(() => (window as unknown as Record<string, number>).__flSelChange === 1, undefined, {
    timeout: 5000,
  })

  await page.keyboard.press('Escape')
  await waitPortalGone(page, '#m-fl', '.oas-portal-modal')
  expect(await page.evaluate(() => document.getElementById('bg-fl')!.hasAttribute('inert')), '关闭后背景还原').toBe(
    false,
  )
  expect(
    (page as ConsolePage).__oasConsole,
    `console 零告警（实际：${(page as ConsolePage).__oasConsole.join(' | ')}）`,
  ).toEqual([])
})
