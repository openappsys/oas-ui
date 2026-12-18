// breadcrumb 折叠「…」与项级下拉菜单默认 portal 回归：
// transform + overflow: hidden + backdrop-filter 圆角卡片内零配置打开即挂 body 级宿主、
// 完整可见不被裁剪、几何贴合触发器、点选派发 oas-select 并收起回焦、Esc 回焦、
// 视口边缘翻转夹取、滚动跟随不漂移、portal="off" 原位对照、console 零告警。

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test, expect } from '@playwright/test'

const builtCdn = fileURLToPath(new URL('../dist/cdn.js', import.meta.url))
const themeCss = readFileSync(fileURLToPath(new URL('../../theme/index.css', import.meta.url)), 'utf8')

type ConsolePage = import('@playwright/test').Page & { __oasConsole: string[] }

test.beforeEach(async ({ page }) => {
  const p = page as ConsolePage
  p.__oasConsole = []
  page.on('console', (msg) => {
    if (msg.type() !== 'error' && msg.type() !== 'warning') return
    if (/scroll-linked positioning effect/i.test(msg.text())) return
    p.__oasConsole.push(`${msg.type()}: ${msg.text()}`)
  })
  page.on('pageerror', (err) => p.__oasConsole.push(`pageerror: ${err.message}`))
})

const consoleOf = (page: import('@playwright/test').Page): string[] => (page as ConsolePage).__oasConsole

const LONG_ITEMS = JSON.stringify([
  { label: '首页', href: '#home' },
  { label: '组件', href: '#comp' },
  { label: '导航', href: '#nav' },
  { label: '数据展示', href: '#data' },
  { label: '反馈', href: '#feedback' },
  { label: '面包屑', href: '#current' },
])

const DROPDOWN_ITEMS = JSON.stringify([
  { label: '首页', href: '#home' },
  {
    label: '更多操作',
    dropdown: [
      { label: '子项一', href: '#sub1' },
      { label: '子项二', href: '#sub2' },
    ],
  },
  { label: '当前页' },
])

async function openFixture(page: import('@playwright/test').Page, body: string, key: string): Promise<void> {
  await page.route('**/__qa_bcp_cdn__/**', (route) =>
    route.fulfill({ path: builtCdn, contentType: 'text/javascript; charset=utf-8' }),
  )
  await page.route(`**/${key}`, (route) =>
    route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>${themeCss}
        html, body { margin: 0; padding: 0; min-height: 100%; }
        .trap-card {
          position: relative;
          transform: translateZ(0);
          overflow: hidden;
          -webkit-backdrop-filter: blur(4px);
          backdrop-filter: blur(4px);
          width: 340px;
          height: 120px;
          margin: 24px;
          padding: 14px 16px;
          box-sizing: border-box;
          border: 1px solid var(--oas-color-border);
          border-radius: var(--oas-radius-lg);
          background: var(--oas-color-bg);
        }
        .trap-card oas-breadcrumb { margin-bottom: 10px; }
      </style></head><body>${body}<script type="module">import '/__qa_bcp_cdn__/cdn.js'</script></body></html>`,
    }),
  )
  await page.goto(`/${key}`)
  await page.waitForFunction(() => customElements.get('oas-breadcrumb') != null, null, { timeout: 15000 })
}

const HOST_FINDER = `(id) => {
  const owner = document.getElementById(id)
  return [...document.querySelectorAll('.oas-portal-breadcrumb')].find(
    (h) => h.__overlayPortalOwner === owner,
  ) ?? null
}`

async function shadowCenter(
  page: import('@playwright/test').Page,
  hostId: string,
  innerSel: string,
): Promise<{ x: number; y: number }> {
  const pt = await page.evaluate(
    ({ hostId, innerSel }) => {
      const el = document.getElementById(hostId)?.shadowRoot?.querySelector<HTMLElement>(innerSel)
      if (!el) return null
      const r = el.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    },
    { hostId, innerSel },
  )
  if (!pt) throw new Error(`未找到触发器 #${hostId} ${innerSel}`)
  return pt
}

async function waitPortaled(page: import('@playwright/test').Page, id: string, panelSel: string): Promise<void> {
  await page.waitForFunction(
    ({ id, panelSel, finder }) => {
      const host = (eval(finder) as (i: string) => HTMLElement | null)(id)
      const panel = host?.shadowRoot?.querySelector<HTMLElement>(panelSel)
      return !!panel && panel.classList.contains('open') && panel.getBoundingClientRect().height > 0
    },
    { id, panelSel, finder: HOST_FINDER },
    { timeout: 8000 },
  )
}

test('陷阱卡片内零配置打开「…」与项级下拉：挂 body 宿主逃逸裁剪、贴合触发器、点选回焦、暗色可读', async ({ page }) => {
  await openFixture(
    page,
    `<div class="trap-card" id="card">
      <oas-breadcrumb id="bc-ellipsis" collapsed max-items="3" items='${LONG_ITEMS}'></oas-breadcrumb>
      <oas-breadcrumb id="bc-item" items='${DROPDOWN_ITEMS}'></oas-breadcrumb>
    </div>`,
    '__qa_bcp_trap__',
  )
  await page.evaluate(() => {
    const w = window as unknown as { __bcSelects: string[] }
    w.__bcSelects = []
    for (const id of ['bc-ellipsis', 'bc-item']) {
      document.getElementById(id)!.addEventListener('oas-select', (e) => {
        w.__bcSelects.push((e as CustomEvent<{ value: string }>).detail.value)
      })
    }
  })

  // —— 「…」折叠菜单：真实点击打开 ——
  const ellBtn = await shadowCenter(page, 'bc-ellipsis', '.ellipsis-btn')
  await page.mouse.click(ellBtn.x, ellBtn.y)
  await waitPortaled(page, 'bc-ellipsis', '.ellipsis-dropdown')

  const ellState = await page.evaluate((finder) => {
    const host = (eval(finder) as (i: string) => HTMLElement)('bc-ellipsis')
    const owner = document.getElementById('bc-ellipsis')!
    const card = document.getElementById('card')!
    const panel = host.shadowRoot!.querySelector<HTMLElement>('.ellipsis-dropdown')!
    const btn = owner.shadowRoot!.querySelector<HTMLElement>('.ellipsis-btn')!
    const pr = panel.getBoundingClientRect()
    const br = btn.getBoundingClientRect()
    const cr = card.getBoundingClientRect()
    const links = [...panel.querySelectorAll<HTMLAnchorElement>('a')]
    const last = links[links.length - 1]!
    const lr = last.getBoundingClientRect()
    // 从 portal 宿主 shadow 内做命中测试：直接命中内部 <a>（被外层卡片裁剪时返回 null 或其他元素）
    const hit = host.shadowRoot!.elementFromPoint(lr.left + lr.width / 2, lr.top + lr.height / 2)
    return {
      onBody: host.parentNode === document.body && !card.contains(host),
      escapedShadow: !owner.shadowRoot!.contains(panel),
      topGap: Math.round((pr.top - br.bottom) * 10) / 10,
      leftDelta: Math.round((pr.left - br.left) * 10) / 10,
      escapesCardClip: pr.bottom > cr.bottom,
      lastLinkHit: hit === last,
      lastHref: last.getAttribute('href'),
    }
  }, HOST_FINDER)
  expect(ellState.onBody, '菜单挂 body 级宿主，逃逸 transform/overflow 卡片').toBe(true)
  expect(ellState.escapedShadow).toBe(true)
  expect(Math.abs(ellState.topGap - 4), `面板顶缘距触发器 4px（实测 ${ellState.topGap}）`).toBeLessThanOrEqual(1.5)
  expect(Math.abs(ellState.leftDelta), `LTR 面板左缘对齐触发器（实测偏差 ${ellState.leftDelta}）`).toBeLessThanOrEqual(
    1.5,
  )
  expect(ellState.escapesCardClip, '菜单纵向超出卡片下缘且未被裁剪').toBe(true)
  expect(ellState.lastLinkHit, '末项链接中心真实命中可点').toBe(true)

  // 暗色主题：portal 面板背景与文字色随 token 切换且对比可读（等共享主题监听微任务重跑 forwardVars）
  await page.evaluate(() => {
    document.documentElement.classList.add('dark')
    return new Promise((res) => setTimeout(res, 0))
  })
  const dark = await page.evaluate((finder) => {
    const host = (eval(finder) as (i: string) => HTMLElement)('bc-ellipsis')
    const panel = host.shadowRoot!.querySelector<HTMLElement>('.ellipsis-dropdown')!
    const link = panel.querySelector<HTMLElement>('a')!
    const bg = getComputedStyle(panel).backgroundColor
    const color = getComputedStyle(link).color
    const lum = (rgb: string): number => {
      const m = rgb.match(/[\d.]+/g)!.map(Number)
      return (0.2126 * m[0]! + 0.7152 * m[1]! + 0.0722 * m[2]!) / 255
    }
    return {
      bgLum: lum(bg),
      colorLum: lum(color),
      forwardedBg: host.style.getPropertyValue('--oas-color-bg') !== '' || bg !== 'rgba(0, 0, 0, 0)',
    }
  }, HOST_FINDER)
  expect(dark.bgLum, `暗色下面板底色为暗色（亮度 ${dark.bgLum.toFixed(3)}）`).toBeLessThan(0.25)
  expect(dark.colorLum, `暗色下链接文字为亮色（亮度 ${dark.colorLum.toFixed(3)}）`).toBeGreaterThan(0.6)
  await page.evaluate(() => document.documentElement.classList.remove('dark'))

  // 真实点击末项 → oas-select + 收起 + 宿主回收 + 回焦「…」钮
  const lastPt = await page.evaluate((finder) => {
    const host = (eval(finder) as (i: string) => HTMLElement)('bc-ellipsis')
    const links = host.shadowRoot!.querySelectorAll<HTMLElement>('.ellipsis-dropdown a')
    const r = links[links.length - 1]!.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  }, HOST_FINDER)
  await page.mouse.click(lastPt.x, lastPt.y)
  await page.waitForFunction(
    (finder) => (eval(finder) as (i: string) => HTMLElement | null)('bc-ellipsis') === null,
    HOST_FINDER,
  )
  const afterSelect = await page.evaluate(() => ({
    selects: (window as unknown as { __bcSelects: string[] }).__bcSelects,
    focusIsEllipsisBtn: document.activeElement === document.getElementById('bc-ellipsis'),
    expanded: document
      .getElementById('bc-ellipsis')!
      .shadowRoot!.querySelector('.ellipsis-btn')!
      .getAttribute('aria-expanded'),
  }))
  expect(afterSelect.selects).toEqual(['#feedback'])
  expect(afterSelect.focusIsEllipsisBtn, '点选收起后焦点归还「…」触发钮').toBe(true)
  expect(afterSelect.expanded).toBe('false')

  // —— 项级 dropdown：真实点击打开 → 菜单内 Esc 关闭回焦 ——
  const ddBtn = await shadowCenter(page, 'bc-item', '.dropdown-trigger')
  await page.mouse.click(ddBtn.x, ddBtn.y)
  await waitPortaled(page, 'bc-item', '.item-dropdown')
  const ddVisible = await page.evaluate((finder) => {
    const host = (eval(finder) as (i: string) => HTMLElement)('bc-item')
    const panel = host.shadowRoot!.querySelector<HTMLElement>('.item-dropdown')!
    const r = panel.getBoundingClientRect()
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + 12)
    return {
      onBody: host.parentNode === document.body,
      hitInside: hit === host || host.contains(hit) || !!host.shadowRoot!.contains(hit),
    }
  }, HOST_FINDER)
  expect(ddVisible).toEqual({ onBody: true, hitInside: true })

  await page.evaluate((finder) => {
    const host = (eval(finder) as (i: string) => HTMLElement)('bc-item')
    host.shadowRoot!.querySelector<HTMLElement>('.item-dropdown a')!.focus()
  }, HOST_FINDER)
  await page.keyboard.press('Escape')
  await page.waitForFunction(
    (finder) => (eval(finder) as (i: string) => HTMLElement | null)('bc-item') === null,
    HOST_FINDER,
  )
  expect(
    await page.evaluate(() => document.activeElement === document.getElementById('bc-item')),
    '项级菜单内 Esc 后焦点归还项触发器',
  ).toBe(true)
  expect(consoleOf(page)).toEqual([])
})

test('视口右缘/底缘：水平回折与垂直翻转并夹取进可视带安全边距内', async ({ page }) => {
  await openFixture(
    page,
    `<oas-breadcrumb id="bc-edge" collapsed max-items="2" style="position:fixed;right:10px;bottom:10px" items='${LONG_ITEMS}'></oas-breadcrumb>`,
    '__qa_bcp_edge__',
  )
  const pt = await shadowCenter(page, 'bc-edge', '.ellipsis-btn')
  await page.mouse.click(pt.x, pt.y)
  await waitPortaled(page, 'bc-edge', '.ellipsis-dropdown')
  const r = await page.evaluate((finder) => {
    const host = (eval(finder) as (i: string) => HTMLElement)('bc-edge')
    const panel = host.shadowRoot!.querySelector<HTMLElement>('.ellipsis-dropdown')!
    const b = panel.getBoundingClientRect()
    return {
      left: b.left,
      right: b.right,
      top: b.top,
      bottom: b.bottom,
      vw: window.innerWidth,
      vh: window.innerHeight,
      flipRight: panel.classList.contains('flip-right'),
      flipDown: panel.classList.contains('flip-down'),
      position: getComputedStyle(panel).position,
    }
  }, HOST_FINDER)
  expect(r.position).toBe('fixed')
  expect(r.flipRight, '右缘溢出回折').toBe(true)
  expect(r.flipDown, '底缘溢出上翻').toBe(true)
  expect(r.left).toBeGreaterThanOrEqual(7)
  expect(r.right).toBeLessThanOrEqual(r.vw - 7)
  expect(r.top).toBeGreaterThanOrEqual(7)
  expect(r.bottom).toBeLessThanOrEqual(r.vh - 7)
  expect(consoleOf(page)).toEqual([])
})

test('嵌套滚动容器与页面滚动：开态 rAF 跟随触发器不漂移，关闭后摘除监听', async ({ page }) => {
  await openFixture(
    page,
    `<div id="scroller" style="height:180px;overflow-y:auto;margin:20px;border:1px solid #888">
      <div style="padding-top:50px">
        <oas-breadcrumb id="bc-scroll" collapsed max-items="2" items='${LONG_ITEMS}'></oas-breadcrumb>
      </div>
      <div style="height:600px"></div>
    </div>
    <div style="height:1200px"></div>`,
    '__qa_bcp_scroll__',
  )
  const pt = await shadowCenter(page, 'bc-scroll', '.ellipsis-btn')
  await page.mouse.click(pt.x, pt.y)
  await waitPortaled(page, 'bc-scroll', '.ellipsis-dropdown')

  const readDelta = () =>
    page.evaluate((finder) => {
      const host = (eval(finder) as (i: string) => HTMLElement)('bc-scroll')
      const panel = host.shadowRoot!.querySelector<HTMLElement>('.ellipsis-dropdown')!.getBoundingClientRect()
      const btn = document
        .getElementById('bc-scroll')!
        .shadowRoot!.querySelector<HTMLElement>('.ellipsis-btn')!
        .getBoundingClientRect()
      return { dy: Math.round((panel.top - btn.bottom) * 10) / 10, dx: Math.round((panel.left - btn.left) * 10) / 10 }
    }, HOST_FINDER)

  const before = await readDelta()
  expect(Math.abs(before.dy - 4)).toBeLessThanOrEqual(1.5)
  expect(Math.abs(before.dx)).toBeLessThanOrEqual(1.5)

  // 嵌套容器滚动 40px：面板跟随触发器同步上移，间距保持 4px
  await page.evaluate(() => {
    document.getElementById('scroller')!.scrollTop = 40
  })
  await page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res))))
  const afterInner = await readDelta()
  expect(Math.abs(afterInner.dy - 4), `容器滚动后仍贴合触发器（dy=${afterInner.dy}）`).toBeLessThanOrEqual(1.5)
  expect(Math.abs(afterInner.dx)).toBeLessThanOrEqual(1.5)

  // 页面滚动 30px：同样跟随不漂移
  await page.evaluate(() => window.scrollBy(0, 30))
  await page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res))))
  const afterPage = await readDelta()
  expect(Math.abs(afterPage.dy - 4), `页面滚动后仍贴合触发器（dy=${afterPage.dy}）`).toBeLessThanOrEqual(1.5)
  expect(Math.abs(afterPage.dx)).toBeLessThanOrEqual(1.5)

  // 聚焦触发器后按 Esc（WebKit 鼠标点击 button 不默认聚焦）
  await page.evaluate(() =>
    document.getElementById('bc-scroll')!.shadowRoot!.querySelector<HTMLElement>('.ellipsis-btn')!.focus(),
  )
  await page.keyboard.press('Escape')
  await page.waitForFunction(
    (finder) => (eval(finder) as (i: string) => HTMLElement | null)('bc-scroll') === null,
    HOST_FINDER,
  )
  expect(consoleOf(page)).toEqual([])
})

test('portal="off" 对照：面板驻留组件 shadow（absolute），不建 body 宿主，交互与回焦正常', async ({ page }) => {
  await openFixture(
    page,
    `<div style="padding:24px">
      <oas-breadcrumb id="bc-off" portal="off" collapsed max-items="2" items='${LONG_ITEMS}'></oas-breadcrumb>
    </div>`,
    '__qa_bcp_off__',
  )
  await page.evaluate(() => {
    const w = window as unknown as { __offSelects: string[] }
    w.__offSelects = []
    document.getElementById('bc-off')!.addEventListener('oas-select', (e) => {
      w.__offSelects.push((e as CustomEvent<{ value: string }>).detail.value)
    })
  })
  const pt = await shadowCenter(page, 'bc-off', '.ellipsis-btn')
  await page.mouse.click(pt.x, pt.y)
  await page.waitForFunction(() =>
    document.getElementById('bc-off')!.shadowRoot!.querySelector('.ellipsis-dropdown')?.classList.contains('open'),
  )
  const r = await page.evaluate(() => {
    const sr = document.getElementById('bc-off')!.shadowRoot!
    const panel = sr.querySelector<HTMLElement>('.ellipsis-dropdown')!
    const link = panel.querySelector<HTMLElement>('a')!
    const lr = link.getBoundingClientRect()
    const hit = sr.elementFromPoint(lr.left + lr.width / 2, lr.top + lr.height / 2)
    return {
      position: getComputedStyle(panel).position,
      portalHosts: document.querySelectorAll('.oas-portal-breadcrumb').length,
      hitLink: hit === link,
      href: link.getAttribute('href'),
    }
  })
  expect(r.position).toBe('absolute')
  expect(r.portalHosts).toBe(0)
  expect(r.hitLink).toBe(true)

  await page.evaluate(() =>
    document.getElementById('bc-off')!.shadowRoot!.querySelector<HTMLElement>('.ellipsis-dropdown a')!.focus(),
  )
  await page.keyboard.press('Escape')
  expect(
    await page.evaluate(() => ({
      open: document
        .getElementById('bc-off')!
        .shadowRoot!.querySelector('.ellipsis-dropdown')!
        .classList.contains('open'),
      focusBack: document.activeElement === document.getElementById('bc-off'),
    })),
  ).toEqual({ open: false, focusBack: true })
  expect(consoleOf(page)).toEqual([])
})
