// 复核回归：浮层 Fullscreen 适配 + @media print portal 浮层隐藏（PRD 浮层宿主表面适配①④）。
//
// 固化点（真实 Chromium / Firefox / WebKit）：
// 1. 全屏 stage 内打开 select：portal 宿主自动挂入全屏元素（挂 body 会被全屏渲染屏蔽，
//    面板整只不可见）；选项 elementFromPoint 命中下拉内容、真实点击写回 value
// 2. 打开态直接退出全屏：fullscreenchange 共享监听把宿主无损迁回 body（面板引用不变、
//    下拉保持开态、交互流不中断）；退出后再开宿主回归 body（无全屏回落默认）
// 3. print 媒体：打开态 select / tooltip（append-to）的 `.oas-portal-*` 宿主 computed
//    display none（不删 DOM、不派发关闭）；切回 screen 恢复可见且开态不变
// 4. 全程 console 零告警

import { test, expect } from '@playwright/test'
import { fileURLToPath } from 'node:url'

/** packages/ui/dist/cdn.js：自包含构建产物，独立 fixture 页可直接加载（不依赖文档站模块图） */
const builtCdn = fileURLToPath(new URL('../dist/cdn.js', import.meta.url))

type ConsolePage = import('@playwright/test').Page & { __oasConsole: string[] }

const STAGE_HTML = `
<div id="stage" style="position:relative;width:100%;height:55vh;padding:24px;box-sizing:border-box">
  <oas-select id="fs-select" portal="on" placeholder="选择一项"
    options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"},{"label":"橙子","value":"orange"}]'></oas-select>
  <oas-tooltip id="fs-tip" content="打印隐藏提示" append-to="body" open style="margin-left:220px">悬停目标</oas-tooltip>
</div>
<button id="enter-fs" type="button" style="position:fixed;bottom:8px;right:8px">进入全屏</button>
`

/** 独立真实页面：路由一条空 HTML（全新 document + custom element registry）再加载真实构建产物 */
async function openFixture(page: import('@playwright/test').Page): Promise<void> {
  await page.route('**/__qa_fs_cdn__/**', (route) => route.fulfill({ path: builtCdn, contentType: 'text/javascript' }))
  await page.route('**/__qa_fs_page__', (route) =>
    route.fulfill({
      // 无 charset 的 text/html 会被按 latin1 解码：fixture 里的中文（选项 label 等）全乱码
      contentType: 'text/html; charset=utf-8',
      body: `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"></head>
<body style="margin:0;padding:0">${STAGE_HTML}
<script type="module">
  import '/__qa_fs_cdn__/cdn.js'
  document.getElementById('enter-fs').addEventListener('click', () => {
    document.getElementById('stage').requestFullscreen().catch(() => {})
  })
</script></body></html>`,
    }),
  )
  await page.goto('/__qa_fs_page__')
  await page.waitForFunction(
    () => customElements.get('oas-select') != null && customElements.get('oas-tooltip') != null,
  )
}

/** 读组件 shadow 内目标视口中心点（真实鼠标点击用；不 defocus——浮层链路对 blur 敏感） */
async function shadowCenter(page: import('@playwright/test').Page, hostSel: string, innerSel: string) {
  return page.evaluate(
    ({ hostSel, innerSel }) => {
      const host = document.querySelector(hostSel) as HTMLElement & { shadowRoot: ShadowRoot }
      const el = host.shadowRoot.querySelector(innerSel) as HTMLElement
      const r = el.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    },
    { hostSel, innerSel },
  )
}

test.beforeEach(async ({ page }) => {
  const p = page as ConsolePage
  p.__oasConsole = []
  page.on('console', (msg) => {
    if (msg.type() !== 'error' && msg.type() !== 'warning') return
    if (/_ga_RXS142HBXF|Google Analytics|gtag/.test(msg.text())) return
    p.__oasConsole.push(`${msg.type()}: ${msg.text()}`)
  })
})

test('全屏内 select 下拉挂入全屏元素：可见可点、开态退出无损迁回 body、再开回归 body', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 })
  await openFixture(page)
  await page.waitForFunction(() => document.getElementById('fs-select')?.shadowRoot != null)

  // 进入全屏：真实点击供 transient activation（无手势 requestFullscreen 会被引擎拒绝）
  await page.click('#enter-fs')
  await page.waitForFunction(() => document.fullscreenElement === document.getElementById('stage'))

  // 全屏内打开下拉：portal 宿主挂入全屏元素（挂 body 会被全屏渲染屏蔽、面板不可见）
  const trig = await shadowCenter(page, '#fs-select', '[part="trigger"]')
  await page.mouse.click(trig.x, trig.y)
  await page.waitForSelector('.oas-portal-select', { state: 'attached' })
  const inFs = await page.evaluate(
    () => document.querySelector<HTMLElement>('.oas-portal-select')!.parentElement === document.getElementById('stage'),
  )
  expect(inFs, 'portal 宿主挂载点 = 全屏元素').toBe(true)

  // 命中：选项中心 elementFromPoint 命中下拉内容（全屏外内容不参与 hit-test）
  const optCenter = await page.evaluate(() => {
    const host = document.querySelector<HTMLElement>('.oas-portal-select')!
    const opt = host.shadowRoot!.querySelector<HTMLElement>('[part="option"]')!
    const r = opt.getBoundingClientRect()
    const cx = r.left + r.width / 2
    const cy = r.top + r.height / 2
    const el = document.elementFromPoint(cx, cy)
    return {
      cx,
      cy,
      // elementFromPoint 对 open shadow 内部命中会 retarget 到宿主（el === host 即命中宿主子树；
      // 明确落在宿主后代/shadow 内也计命中）
      inside: el != null && (el === host || host.contains(el) || host.shadowRoot!.contains(el)),
      text: el?.textContent?.trim() ?? '',
      hit: el ? `${el.tagName}.${(el as HTMLElement).className}` : 'null',
      optRect: { left: r.left, top: r.top, w: r.width, h: r.height },
      hostRect: host.getBoundingClientRect().toJSON(),
      vw: innerWidth,
      vh: innerHeight,
      fsEl: document.fullscreenElement?.tagName ?? null,
    }
  })
  expect(
    optCenter.inside,
    `选项中心命中下拉内容（实际命中：${optCenter.hit} ${optCenter.text} @${JSON.stringify(optCenter.optRect)} ` +
      `vw=${optCenter.vw} vh=${optCenter.vh} fs=${optCenter.fsEl} hostRect=${JSON.stringify(optCenter.hostRect)}）`,
  ).toBe(true)

  // 开态直接退出全屏：fullscreenchange 共享监听把宿主无损迁回 body（下拉保持开态）
  await page.evaluate(() => document.exitFullscreen())
  await page.waitForFunction(() => document.fullscreenElement == null)
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const host = document.querySelector<HTMLElement>('.oas-portal-select')
          return {
            parentIsBody: host?.parentElement === document.body,
            panelInHost: host?.shadowRoot?.querySelector('.dropdown') != null,
          }
        }),
      { message: '退出全屏后宿主迁回 body 且面板仍在宿主 shadow（会话未销毁重建）' },
    )
    .toEqual({ parentIsBody: true, panelInHost: true })

  // 迁移态交互流不中断：真实点击选项写回 value、下拉收起
  const opt = await shadowCenter(page, '.oas-portal-select', '[part="option"]')
  await page.mouse.click(opt.x, opt.y)
  await expect
    .poll(() => page.evaluate(() => document.getElementById('fs-select')!.getAttribute('value')), {
      message: '迁移后选项点击写回 value',
    })
    .toBe('apple')
  await page.waitForSelector('.oas-portal-select', { state: 'detached' })

  // 无全屏再开：宿主回归 body 默认挂载点
  const trig2 = await shadowCenter(page, '#fs-select', '[part="trigger"]')
  await page.mouse.click(trig2.x, trig2.y)
  await page.waitForSelector('.oas-portal-select', { state: 'attached' })
  const backToBody = await page.evaluate(
    () => document.querySelector<HTMLElement>('.oas-portal-select')!.parentElement === document.body,
  )
  expect(backToBody, '退出全屏后再开：宿主回归 body').toBe(true)
  expect((page as ConsolePage).__oasConsole, 'console 零告警').toEqual([])
})

test('print 媒体：打开态 portal 宿主隐藏、切回 screen 恢复且开态不变', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 })
  await openFixture(page)
  await page.waitForFunction(() => document.getElementById('fs-select')?.shadowRoot != null)
  // tooltip append-to + open 即挂宿主；select 真实点击打开
  await page.waitForSelector('.oas-portal-tooltip', { state: 'attached' })
  const trig = await shadowCenter(page, '#fs-select', '[part="trigger"]')
  await page.mouse.click(trig.x, trig.y)
  await page.waitForSelector('.oas-portal-select', { state: 'attached' })

  // 切打印媒体：两个打开态浮层宿主整体隐藏
  await page.emulateMedia({ media: 'print' })
  const printed = await page.evaluate(() => {
    const display = (sel: string) => getComputedStyle(document.querySelector(sel)!).display
    return {
      select: display('.oas-portal-select'),
      tooltip: display('.oas-portal-tooltip'),
      selectConnected: document.querySelector('.oas-portal-select')?.isConnected ?? false,
      tooltipConnected: document.querySelector('.oas-portal-tooltip')?.isConnected ?? false,
    }
  })
  expect(printed.select, '打印媒体下拉宿主 display none').toBe('none')
  expect(printed.tooltip, '打印媒体 tooltip 宿主 display none').toBe('none')
  expect(printed.selectConnected, '打印隐藏不删 DOM').toBe(true)
  expect(printed.tooltipConnected, '打印隐藏不删 DOM').toBe(true)

  // 切回屏幕媒体：恢复可见、开态不变（不派发关闭、会话仍在）
  await page.emulateMedia({ media: 'screen' })
  const restored = await page.evaluate(() => {
    const host = document.querySelector<HTMLElement>('.oas-portal-select')!
    const trigger = (
      document.getElementById('fs-select') as HTMLElement & { shadowRoot: ShadowRoot }
    ).shadowRoot.querySelector('[part="trigger"]') as HTMLElement
    return {
      select: getComputedStyle(host).display,
      tooltip: getComputedStyle(document.querySelector('.oas-portal-tooltip')!).display,
      panelInHost: host.shadowRoot?.querySelector('.dropdown') != null,
      selectOpen: trigger.getAttribute('aria-expanded'),
      tipOpen: document.getElementById('fs-tip')!.hasAttribute('open'),
    }
  })
  expect(restored.select, '屏幕媒体下拉宿主恢复可见').not.toBe('none')
  expect(restored.tooltip, '屏幕媒体 tooltip 宿主恢复可见').not.toBe('none')
  expect(restored.panelInHost, '下拉面板仍在 portal 宿主（会话未拆）').toBe(true)
  expect(restored.selectOpen, 'select 开态不变').toBe('true')
  expect(restored.tipOpen, 'tooltip 开态不变').toBe(true)
  expect((page as ConsolePage).__oasConsole, 'console 零告警').toEqual([])
})
