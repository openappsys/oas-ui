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
  await page.waitForFunction(
    () => customElements.get('oas-breadcrumb') != null && customElements.get('oas-modal') != null,
    null,
    {
      timeout: 15000,
    },
  )
}

const HOST_FINDER = `(id, comp = 'breadcrumb') => {
  const owner = document.getElementById(id)
  return [...document.querySelectorAll('.oas-portal-' + comp)].find(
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
      forwardedBgNonEmpty: host.style.getPropertyValue('--oas-color-bg').trim() !== '',
    }
  }, HOST_FINDER)
  expect(dark.bgLum, `暗色下面板底色为暗色（亮度 ${dark.bgLum.toFixed(3)}）`).toBeLessThan(0.25)
  expect(dark.colorLum, `暗色下链接文字为亮色（亮度 ${dark.colorLum.toFixed(3)}）`).toBeGreaterThan(0.6)
  expect(dark.forwardedBgNonEmpty, 'portal 宿主已内联转发 --oas-color-bg 主题变量').toBe(true)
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

test('窄视口（240px / 140px）：长标签菜单 border-box 夹取进 8px 安全边距内且不撑出横向滚动，切 portal="off" 清内联', async ({
  page,
}) => {
  const narrowItems = JSON.stringify([
    { label: '首页', href: '#home' },
    { label: '这是一个非常非常长的折叠菜单项标签用于撑宽面板', href: '#long1' },
    { label: '另一个同样很长很长的折叠子项标签文本内容', href: '#long2' },
    { label: '当前页' },
  ])
  await openFixture(
    page,
    `<div style="padding:12px"><oas-breadcrumb id="bc-narrow" collapsed max-items="2" items='${narrowItems}'></oas-breadcrumb></div>`,
    '__qa_bcp_narrow__',
  )

  for (const width of [240, 140]) {
    await page.setViewportSize({ width, height: 600 })
    const pt = await shadowCenter(page, 'bc-narrow', '.ellipsis-btn')
    await page.mouse.click(pt.x, pt.y)
    await waitPortaled(page, 'bc-narrow', '.ellipsis-dropdown')
    await page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res))))
    const r = await page.evaluate((finder) => {
      const host = (eval(finder) as (i: string) => HTMLElement)('bc-narrow')
      const panel = host.shadowRoot!.querySelector<HTMLElement>('.ellipsis-dropdown')!
      const b = panel.getBoundingClientRect()
      return {
        left: b.left,
        right: b.right,
        vw: window.innerWidth,
        boxSizing: panel.style.boxSizing,
        minWidth: panel.style.minWidth,
        maxWidth: panel.style.maxWidth,
        docScrollW: document.documentElement.scrollWidth,
      }
    }, HOST_FINDER)
    expect(r.left, `视口 ${width}px 下左缘 ≥ 7.5（实测 ${r.left}）`).toBeGreaterThanOrEqual(7.5)
    expect(r.right, `视口 ${width}px 下右缘 ≤ ${width - 7.5}（实测 ${r.right}）`).toBeLessThanOrEqual(width - 7.5)
    expect(r.docScrollW, `视口 ${width}px 下不产生页面横向滚动`).toBeLessThanOrEqual(width)
    expect(r.boxSizing).toBe('border-box')
    expect(r.minWidth).toBe(`${Math.min(140, width - 16)}px`)
    expect(r.maxWidth).toBe(`${Math.min(260, width - 16)}px`)

    // 开态切 portal="off"：portal 写入的盒模型与定位内联全部清零，还原组件 CSS
    await page.evaluate(() => document.getElementById('bc-narrow')!.setAttribute('portal', 'off'))
    const cleared = await page.evaluate(() => {
      const p = document.getElementById('bc-narrow')!.shadowRoot!.querySelector<HTMLElement>('.ellipsis-dropdown')!
      return {
        boxSizing: p.style.boxSizing,
        minWidth: p.style.minWidth,
        maxWidth: p.style.maxWidth,
        position: p.style.position,
        portalHosts: document.querySelectorAll('.oas-portal-breadcrumb').length,
      }
    })
    expect(cleared).toEqual({ boxSizing: '', minWidth: '', maxWidth: '', position: '', portalHosts: 0 })
    await page.evaluate(() => document.getElementById('bc-narrow')!.removeAttribute('portal'))
    // 切回 portal 触发 shadow 重建（旧触发钮销毁焦点落 body）：重新聚焦新触发钮后按 Esc 收起
    await page.evaluate(() =>
      document.getElementById('bc-narrow')!.shadowRoot!.querySelector<HTMLElement>('.ellipsis-btn')!.focus(),
    )
    await page.keyboard.press('Escape')
    await page.waitForFunction(
      (finder) => (eval(finder) as (i: string) => HTMLElement | null)('bc-narrow') === null,
      HOST_FINDER,
    )
  }
  expect(consoleOf(page)).toEqual([])
})

test('模态内折叠菜单 Esc 不连带关 modal 且回焦「…」钮：普通 portal 与 top-layer 双后端', async ({ page }) => {
  await openFixture(
    page,
    `<oas-modal id="m-plain" title="普通模态">
      <oas-breadcrumb id="bc-in-plain" collapsed max-items="2" items='${LONG_ITEMS}'></oas-breadcrumb>
    </oas-modal>
    <oas-modal id="m-tl" top-layer title="顶层模态">
      <oas-breadcrumb id="bc-in-tl" collapsed max-items="2" items='${LONG_ITEMS}'></oas-breadcrumb>
    </oas-modal>`,
    '__qa_bcp_modal_esc__',
  )

  for (const mode of [
    { modalId: 'm-plain', bcId: 'bc-in-plain' },
    { modalId: 'm-tl', bcId: 'bc-in-tl' },
  ]) {
    await page.evaluate((id) => document.getElementById(id)!.setAttribute('visible', ''), mode.modalId)
    await page.waitForFunction(
      ({ modalId, finder }) => {
        const host = (eval(finder) as (i: string, c?: string) => HTMLElement | null)(modalId, 'modal')
        const dialog = host?.shadowRoot?.querySelector<HTMLElement>('[part="dialog"]')
        return !!dialog && dialog.getBoundingClientRect().height > 0
      },
      { modalId: mode.modalId, finder: HOST_FINDER },
      { timeout: 8000 },
    )
    const pt = await shadowCenter(page, mode.bcId, '.ellipsis-btn')
    await page.mouse.click(pt.x, pt.y)
    await waitPortaled(page, mode.bcId, '.ellipsis-dropdown')

    // 聚焦菜单内链接后按 Esc：只关菜单、回焦「…」钮，底层 modal 保持打开
    await page.evaluate(
      ({ bcId, finder }) => {
        const host = (eval(finder) as (i: string) => HTMLElement)(bcId)
        host.shadowRoot!.querySelector<HTMLElement>('.ellipsis-dropdown a')!.focus()
      },
      { bcId: mode.bcId, finder: HOST_FINDER },
    )
    await page.keyboard.press('Escape')
    await page.waitForFunction(
      ({ bcId, finder }) => (eval(finder) as (i: string) => HTMLElement | null)(bcId) === null,
      { bcId: mode.bcId, finder: HOST_FINDER },
    )
    const state = await page.evaluate(
      ({ modalId, bcId, finder }) => {
        const find = eval(finder) as (i: string, c?: string) => HTMLElement | null
        const modal = document.getElementById(modalId)!
        const modalHost = find(modalId, 'modal')!
        const bc = document.getElementById(bcId)!
        return {
          bcHostGone: find(bcId) === null,
          bcExpanded: bc.shadowRoot!.querySelector('.ellipsis-btn')!.getAttribute('aria-expanded'),
          focusBack: bc.shadowRoot!.activeElement === bc.shadowRoot!.querySelector('.ellipsis-btn'),
          modalVisible: modal.hasAttribute('visible'),
          // 普通 portal 宿主为 div；top-layer 宿主为 <dialog>，须保持 open=true 留在顶层
          hostOpen: modalHost.tagName === 'DIALOG' ? (modalHost as HTMLDialogElement).open === true : true,
          breadcrumbHosts: document.querySelectorAll('.oas-portal-breadcrumb').length,
        }
      },
      { ...mode, finder: HOST_FINDER },
    )
    expect(state).toEqual({
      bcHostGone: true,
      bcExpanded: 'false',
      focusBack: true,
      modalVisible: true,
      hostOpen: true,
      breadcrumbHosts: 0,
    })

    // 关闭本组 modal 再测下一组
    await page.evaluate((id) => document.getElementById(id)!.removeAttribute('visible'), mode.modalId)
    await page.waitForFunction(
      ({ modalId, finder }) =>
        (eval(finder) as (i: string, c?: string) => HTMLElement | null)(modalId, 'modal') === null,
      { modalId: mode.modalId, finder: HOST_FINDER },
      { timeout: 8000 },
    )
  }
  expect(consoleOf(page)).toEqual([])
})

test('模态内菜单焦点移至菜单外（顶层链接 / select 触发器）按 Esc：只关菜单不关 modal 且不抢焦', async ({ page }) => {
  const selectOptions = JSON.stringify([
    { label: '苹果', value: 'apple' },
    { label: '香蕉', value: 'banana' },
  ])
  await openFixture(
    page,
    `<oas-modal id="m-out-plain" title="普通模态">
      <oas-breadcrumb id="bc-out-plain" collapsed max-items="4" items='${LONG_ITEMS}'></oas-breadcrumb>
      <oas-select id="sel-out-plain" options='${selectOptions}' placeholder="选择水果"></oas-select>
    </oas-modal>
    <oas-modal id="m-out-tl" top-layer title="顶层模态">
      <oas-breadcrumb id="bc-out-tl" collapsed max-items="4" items='${LONG_ITEMS}'></oas-breadcrumb>
      <oas-select id="sel-out-tl" options='${selectOptions}' placeholder="选择水果"></oas-select>
    </oas-modal>`,
    '__qa_bcp_modal_outside_esc__',
  )

  for (const mode of [
    { modalId: 'm-out-plain', bcId: 'bc-out-plain', selId: 'sel-out-plain' },
    { modalId: 'm-out-tl', bcId: 'bc-out-tl', selId: 'sel-out-tl' },
  ]) {
    await page.evaluate((id) => document.getElementById(id)!.setAttribute('visible', ''), mode.modalId)
    await page.waitForFunction(
      ({ modalId, finder }) => {
        const host = (eval(finder) as (i: string, c?: string) => HTMLElement | null)(modalId, 'modal')
        const dialog = host?.shadowRoot?.querySelector<HTMLElement>('[part="dialog"]')
        return !!dialog && dialog.getBoundingClientRect().height > 0
      },
      { modalId: mode.modalId, finder: HOST_FINDER },
      { timeout: 8000 },
    )

    for (const target of ['topLink', 'selectTrigger'] as const) {
      const pt = await shadowCenter(page, mode.bcId, '.ellipsis-btn')
      await page.mouse.click(pt.x, pt.y)
      await waitPortaled(page, mode.bcId, '.ellipsis-dropdown')

      // 菜单保持打开，焦点移到菜单外（bc 顶层链接或 select 触发器）
      await page.evaluate(
        ({ bcId, selId, target }) => {
          if (target === 'topLink') {
            const links = document.getElementById(bcId)!.shadowRoot!.querySelectorAll<HTMLElement>('a[part="link"]')
            links[links.length - 1]!.focus()
          } else {
            document.getElementById(selId)!.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!.focus()
          }
        },
        { ...mode, target },
      )
      await page.keyboard.press('Escape')
      await page.waitForFunction(
        ({ bcId, finder }) => (eval(finder) as (i: string) => HTMLElement | null)(bcId) === null,
        { bcId: mode.bcId, finder: HOST_FINDER },
      )
      const state = await page.evaluate(
        ({ modalId, bcId, selId, target, finder }) => {
          const find = eval(finder) as (i: string, c?: string) => HTMLElement | null
          const modal = document.getElementById(modalId)!
          const modalHost = find(modalId, 'modal')!
          const bc = document.getElementById(bcId)!
          const ae = bc.shadowRoot!.activeElement ?? document.getElementById(selId)!.shadowRoot!.activeElement
          return {
            bcHostGone: find(bcId) === null,
            bcExpanded: bc.shadowRoot!.querySelector('.ellipsis-btn')!.getAttribute('aria-expanded'),
            focusKept:
              target === 'topLink'
                ? ae === bc.shadowRoot!.querySelector('a[href="#feedback"]')
                : ae === document.getElementById(selId)!.shadowRoot!.querySelector('[part="trigger"]'),
            modalVisible: modal.hasAttribute('visible'),
            hostOpen: modalHost.tagName === 'DIALOG' ? (modalHost as HTMLDialogElement).open === true : true,
            breadcrumbHosts: document.querySelectorAll('.oas-portal-breadcrumb').length,
          }
        },
        { ...mode, target, finder: HOST_FINDER },
      )
      expect(state, `${mode.modalId} ${target} 聚焦时 Esc 只收菜单不关 modal`).toEqual({
        bcHostGone: true,
        bcExpanded: 'false',
        focusKept: true,
        modalVisible: true,
        hostOpen: true,
        breadcrumbHosts: 0,
      })
    }

    await page.evaluate((id) => document.getElementById(id)!.removeAttribute('visible'), mode.modalId)
    await page.waitForFunction(
      ({ modalId, finder }) =>
        (eval(finder) as (i: string, c?: string) => HTMLElement | null)(modalId, 'modal') === null,
      { modalId: mode.modalId, finder: HOST_FINDER },
      { timeout: 8000 },
    )
  }
  expect(consoleOf(page)).toEqual([])
})

test('模态内菜单未收直接关闭或移除 modal：零 .oas-portal-breadcrumb 孤儿宿主，重开不复活', async ({ page }) => {
  await openFixture(
    page,
    `<oas-modal id="m-orphan" title="孤儿宿主回归">
      <oas-breadcrumb id="bc-orphan" collapsed max-items="2" items='${LONG_ITEMS}'></oas-breadcrumb>
    </oas-modal>`,
    '__qa_bcp_modal_orphan__',
  )

  await page.evaluate(() => document.getElementById('m-orphan')!.setAttribute('visible', ''))
  await page.waitForFunction(
    (finder) => {
      const host = (eval(finder) as (i: string, c?: string) => HTMLElement | null)('m-orphan', 'modal')
      const dialog = host?.shadowRoot?.querySelector<HTMLElement>('[part="dialog"]')
      return !!dialog && dialog.getBoundingClientRect().height > 0
    },
    HOST_FINDER,
    { timeout: 8000 },
  )

  // 菜单开着直接关 modal（不收菜单）
  const pt = await shadowCenter(page, 'bc-orphan', '.ellipsis-btn')
  await page.mouse.click(pt.x, pt.y)
  await waitPortaled(page, 'bc-orphan', '.ellipsis-dropdown')
  await page.evaluate(() => document.getElementById('m-orphan')!.removeAttribute('visible'))
  await page.waitForFunction(
    (finder) => (eval(finder) as (i: string, c?: string) => HTMLElement | null)('m-orphan', 'modal') === null,
    HOST_FINDER,
    { timeout: 8000 },
  )
  const afterClose = await page.evaluate(() => ({
    breadcrumbHosts: document.querySelectorAll('.oas-portal-breadcrumb').length,
    expanded: document
      .getElementById('bc-orphan')!
      .shadowRoot!.querySelector('.ellipsis-btn')!
      .getAttribute('aria-expanded'),
    panelOpen: document
      .getElementById('bc-orphan')!
      .shadowRoot!.querySelector('.ellipsis-dropdown')!
      .classList.contains('open'),
  }))
  expect(afterClose).toEqual({ breadcrumbHosts: 0, expanded: 'false', panelOpen: false })

  // 重开 modal：不因残留 openDropdowns 复活菜单宿主
  await page.evaluate(() => document.getElementById('m-orphan')!.setAttribute('visible', ''))
  await page.waitForFunction(
    (finder) => {
      const host = (eval(finder) as (i: string, c?: string) => HTMLElement | null)('m-orphan', 'modal')
      const dialog = host?.shadowRoot?.querySelector<HTMLElement>('[part="dialog"]')
      return !!dialog && dialog.getBoundingClientRect().height > 0
    },
    HOST_FINDER,
    { timeout: 8000 },
  )
  expect(await page.evaluate(() => document.querySelectorAll('.oas-portal-breadcrumb').length)).toBe(0)
  expect(
    await page.evaluate(() =>
      document.getElementById('bc-orphan')!.shadowRoot!.querySelector('.ellipsis-btn')!.getAttribute('aria-expanded'),
    ),
  ).toBe('false')

  // 再次开菜单后直接 remove 整个 modal：同样零孤儿宿主
  const pt2 = await shadowCenter(page, 'bc-orphan', '.ellipsis-btn')
  await page.mouse.click(pt2.x, pt2.y)
  await waitPortaled(page, 'bc-orphan', '.ellipsis-dropdown')
  await page.evaluate(() => document.getElementById('m-orphan')!.remove())
  expect(
    await page.evaluate(() => ({
      breadcrumbHosts: document.querySelectorAll('.oas-portal-breadcrumb').length,
      modalHosts: document.querySelectorAll('.oas-portal-modal').length,
    })),
  ).toEqual({ breadcrumbHosts: 0, modalHosts: 0 })
  expect(consoleOf(page)).toEqual([])
})
