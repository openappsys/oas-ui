// 可视带定位回归：feedback / navigation 浮层（tooltip / dropdown / context-menu /
// navigation-menu / tour）在 visualViewport 偏移（offsetTop > 0，模拟软键盘顶起 / 捏合缩放推移）
// 下定位与翻转夹取贴合可视带 [offsetTop, offsetTop + height]，且真实点击 / 悬停可交互、console 零告警。
//
// 真实三引擎（chromium / firefox / webkit）：自动化无法唤起真键盘 / 缩放，用 addInitScript 注入
// 可控 visualViewport 桩（先于页面任何脚本，组件读到的就是桩）+ resize/scroll 派发；布局视口保持
// 800×700，桩默认 width=800、height=380、offsetTop=120 → 可视带纵向 [120, 500]、横向 [0, 800]。
//
// fixture 独立页：路由一条空 HTML（全新 document + custom element registry）再加载真实构建
// 产物 cdn.js；正文含中文，content-type 必须显式 charset=utf-8（Firefox 对未声明编码的文档
// 按 latin1 解码记 console error）。

import { readFileSync } from 'node:fs'
import { test, expect } from '@playwright/test'
import { fileURLToPath } from 'node:url'

/** packages/ui/dist/cdn.js：自包含构建产物，独立 fixture 页可直接加载（不依赖文档站模块图） */
const builtCdn = fileURLToPath(new URL('../dist/cdn.js', import.meta.url))
/** packages/theme/index.css：主题 token（fixture 内联保证组件样式正常解析） */
const themeCss = readFileSync(fileURLToPath(new URL('../../theme/index.css', import.meta.url)), 'utf8')

declare global {
  interface Window {
    __ovlHost: (el: Element | null | undefined) => HTMLElement | null
    __ovlRoot: (el: Element | null | undefined) => ShadowRoot | null
  }
}

type ConsolePage = import('@playwright/test').Page & { __oasConsole: string[] }
type Vv = { set: (p: Record<string, number>) => void; fire: (t?: string) => void }

test.use({ viewport: { width: 800, height: 700 } })

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.__ovlHost = (el) => {
      if (!el) return null
      const comp = el.tagName.toLowerCase().replace(/^oas-/, '')
      return (
        [...document.querySelectorAll<HTMLElement>('.oas-portal-' + comp)].find(
          (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
        ) ?? null
      )
    }
    window.__ovlRoot = (el) => (el ? (window.__ovlHost(el)?.shadowRoot ?? el.shadowRoot) : null)
  })
  const p = page as ConsolePage
  p.__oasConsole = []
  page.on('console', (msg) => {
    if (msg.type() !== 'error' && msg.type() !== 'warning') return
    p.__oasConsole.push(`${msg.type()}: ${msg.text()}`)
  })
})

/**
 * 可控 visualViewport 注入：addInitScript 在页面任何脚本之前执行，组件读到的就是桩。
 * window.__oasVv.set(patch) 改几何、fire(type) 派发 resize/scroll（组件订阅的两条触发路径）。
 */
const VV_INIT = `
  const listeners = new Map()
  const viewport = {
    width: 800, height: 380, offsetLeft: 0, offsetTop: 120, scale: 1,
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
  window.__oasVv = {
    set(patch) { Object.assign(viewport, patch) },
    fire(type = 'scroll') {
      for (const fn of listeners.get(type) ?? []) fn(new Event(type))
    },
  }
`

/** 独立真实页面：注入 vv 桩 + 路由 fixture（charset=utf-8）+ 加载真实构建产物 */
async function openIsolatedPage(page: import('@playwright/test').Page, body: string): Promise<void> {
  await page.addInitScript(VV_INIT)
  await page.route('**/__qa_band_cdn__/**', (route) =>
    route.fulfill({ path: builtCdn, contentType: 'text/javascript' }),
  )
  await page.route('**/__qa_band_page__', (route) =>
    route.fulfill({
      // 无 charset 的 text/html 按 latin1 解码：fixture 里的中文全乱码（Firefox 记 console error）
      contentType: 'text/html; charset=utf-8',
      body: `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>${themeCss}</style></head><body style="margin:0;padding:0">${body}<script type="module">import '/__qa_band_cdn__/cdn.js'</script></body></html>`,
    }),
  )
  await page.goto('/__qa_band_page__')
  await page.waitForFunction(
    () =>
      customElements.get('oas-tooltip') != null &&
      customElements.get('oas-dropdown') != null &&
      customElements.get('oas-context-menu') != null &&
      customElements.get('oas-navigation-menu') != null &&
      customElements.get('oas-menubar') != null &&
      customElements.get('oas-tour') != null,
  )
}

/** 真实鼠标点击（先读视口坐标再派发真实鼠标事件，走 hit-test 完整路径） */
async function realClick(page: import('@playwright/test').Page, read: () => { x: number; y: number }): Promise<void> {
  const pt = await page.evaluate(read)
  await page.mouse.click(pt.x, pt.y)
}

/** 改 vv 几何并派发事件（默认 scroll = 键盘推移路径） */
const setVv = (page: import('@playwright/test').Page, patch: Record<string, number>, type = 'scroll'): Promise<void> =>
  page.evaluate(
    ({ patch, type }) => {
      ;(window as unknown as { __oasVv: Vv }).__oasVv.set(patch)
      ;(window as unknown as { __oasVv: Vv }).__oasVv.fire(type)
    },
    { patch, type },
  )

const consoleOf = (page: import('@playwright/test').Page): string[] => (page as ConsolePage).__oasConsole

test.describe('可视带内浮层定位与交互', () => {
  const TOOLTIP_BODY = `
    <div style="position:fixed;left:360px;top:12px;">
      <oas-tooltip id="tt" content="提示内容" placement="bottom" open-delay="0">
        <oas-button id="tt-trigger">悬停</oas-button>
      </oas-tooltip>
    </div>
  `

  test('tooltip：offsetTop=120 时气泡夹入可视带 [120, 500]，真实悬停触发且可视带推移后重定位', async ({ page }) => {
    await openIsolatedPage(page, TOOLTIP_BODY)
    await page.waitForFunction(() => document.getElementById('tt')?.shadowRoot != null)
    const pt = await page.evaluate(() => {
      const r = document.getElementById('tt-trigger')!.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    })
    // 真实鼠标悬停触发（触发钮在可视带上方，旧实现按 [0, height] 夹取会落进带外）
    await page.mouse.move(pt.x, pt.y)
    await page.waitForFunction(() => {
      const tip = window.__ovlRoot(document.getElementById('tt'))?.querySelector('[part="tip"]') as HTMLElement | null
      return !!tip && tip.getAttribute('aria-hidden') === 'false'
    })
    const geom = await page.evaluate(() => {
      const tip = window.__ovlRoot(document.getElementById('tt'))!.querySelector('[part="tip"]') as HTMLElement
      const r = tip.getBoundingClientRect()
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }
    })
    expect(geom.top, '气泡不越出可视带顶').toBeGreaterThanOrEqual(120)
    expect(geom.bottom, '气泡不越出可视带底').toBeLessThanOrEqual(500)
    expect(geom.left).toBeGreaterThanOrEqual(0)
    expect(geom.right).toBeLessThanOrEqual(800)

    // 键盘推移：可视带 [120, 500] → [200, 580]，vv scroll 驱动重定位
    await setVv(page, { offsetTop: 200 })
    await expect
      .poll(() =>
        page.evaluate(() => {
          const tip = window.__ovlRoot(document.getElementById('tt'))!.querySelector('[part="tip"]') as HTMLElement
          const r = tip.getBoundingClientRect()
          return r.top >= 200 && r.bottom <= 580
        }),
      )
      .toBe(true)
    expect(consoleOf(page), 'console 零告警').toEqual([])
  })

  const DROPDOWN_BODY = `
    <div style="position:fixed;left:360px;top:12px;">
      <oas-dropdown id="dd" trigger="click" placement="bottom"
        items='[{"label":"编辑","value":"edit"},{"label":"删除","value":"del"}]'>
        <oas-button id="dd-trigger">操作</oas-button>
      </oas-dropdown>
    </div>
  `

  test('dropdown：offsetTop=120 时面板夹入可视带 [120, 500]，真实点击展开并选中', async ({ page }) => {
    await openIsolatedPage(page, DROPDOWN_BODY)
    await page.waitForFunction(() => document.getElementById('dd')?.shadowRoot != null)
    await page.evaluate(() => {
      document.getElementById('dd')!.addEventListener('oas-select', (e) => {
        ;(window as unknown as { __lastSelect?: string }).__lastSelect = (e as CustomEvent).detail.value
      })
    })
    await realClick(page, () => {
      const r = document.getElementById('dd-trigger')!.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    })
    await page.waitForFunction(() => {
      const host = document.querySelector('.oas-portal-dropdown')
      const anchor = (host?.shadowRoot ?? document.getElementById('dd')!.shadowRoot)!.querySelector(
        '.menu-anchor',
      ) as HTMLElement | null
      return !!anchor && !anchor.hidden
    })
    const geom = await page.evaluate(() => {
      const host = document.querySelector('.oas-portal-dropdown')
      const anchor = (host?.shadowRoot ?? document.getElementById('dd')!.shadowRoot)!.querySelector(
        '.menu-anchor',
      ) as HTMLElement
      const r = anchor.getBoundingClientRect()
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }
    })
    expect(geom.top, '下拉不越出可视带顶').toBeGreaterThanOrEqual(120)
    expect(geom.bottom, '下拉不越出可视带底').toBeLessThanOrEqual(500)
    expect(geom.left).toBeGreaterThanOrEqual(0)
    expect(geom.right).toBeLessThanOrEqual(800)

    // 真实点击面板首项 → oas-select 派发且面板收起
    await realClick(page, () => {
      const host = document.querySelector('.oas-portal-dropdown')
      const anchor = (host?.shadowRoot ?? document.getElementById('dd')!.shadowRoot)!.querySelector(
        '.menu-anchor',
      ) as HTMLElement
      const menu = anchor.querySelector('oas-menu') as HTMLElement & { shadowRoot: ShadowRoot }
      const item = menu.shadowRoot.querySelector('[part="item"]') as HTMLElement
      const r = item.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    })
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __lastSelect?: string }).__lastSelect))
      .toBe('edit')
    await expect.poll(() => page.evaluate(() => !document.getElementById('dd')!.hasAttribute('open'))).toBe(true)
    expect(consoleOf(page), 'console 零告警').toEqual([])
  })

  const CONTEXT_BODY = `
    <oas-context-menu id="cm" style="position:fixed;left:40px;top:10px;display:block;"
      items='[{"label":"复制","value":"copy"},{"label":"粘贴","value":"paste"}]'>
      <div id="cm-area" style="width:300px;height:100px;background:#dde;">右键区域</div>
    </oas-context-menu>
  `

  test('context-menu：右键落点在可视带外时菜单夹入带内且选项真实可点', async ({ page }) => {
    await openIsolatedPage(page, CONTEXT_BODY)
    await page.waitForFunction(() => document.getElementById('cm')?.shadowRoot != null)
    await page.evaluate(() => {
      document.getElementById('cm')!.addEventListener('oas-select', (e) => {
        ;(window as unknown as { __lastSelect?: string }).__lastSelect = (e as CustomEvent).detail.value
      })
    })
    // 真实右键：点击区 top 10 + 20 = 30（在可视带顶 120 上方）
    const pt = await page.evaluate(() => {
      const r = document.getElementById('cm-area')!.getBoundingClientRect()
      return { x: r.left + 60, y: r.top + 20 }
    })
    await page.mouse.click(pt.x, pt.y, { button: 'right' })
    await page.waitForFunction(() => {
      const host = document.querySelector('.oas-portal-contextmenu')
      const anchor = (host?.shadowRoot ?? document.getElementById('cm')!.shadowRoot)!.querySelector(
        '.menu-anchor',
      ) as HTMLElement | null
      return !!anchor && !anchor.hidden
    })
    const geom = await page.evaluate(() => {
      const host = document.querySelector('.oas-portal-contextmenu')
      const anchor = (host?.shadowRoot ?? document.getElementById('cm')!.shadowRoot)!.querySelector(
        '.menu-anchor',
      ) as HTMLElement
      const r = anchor.getBoundingClientRect()
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }
    })
    expect(geom.top, '右键菜单不越出可视带顶').toBeGreaterThanOrEqual(120)
    expect(geom.bottom, '右键菜单不越出可视带底').toBeLessThanOrEqual(500)
    expect(geom.left).toBeGreaterThanOrEqual(0)
    expect(geom.right).toBeLessThanOrEqual(800)

    // 真实点击首项 → oas-select 派发且菜单关闭
    await realClick(page, () => {
      const host = document.querySelector('.oas-portal-contextmenu')
      const anchor = (host?.shadowRoot ?? document.getElementById('cm')!.shadowRoot)!.querySelector(
        '.menu-anchor',
      ) as HTMLElement
      const menu = anchor.querySelector('oas-menu') as HTMLElement & { shadowRoot: ShadowRoot }
      const item = menu.shadowRoot.querySelector('[part="item"]') as HTMLElement
      const r = item.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    })
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __lastSelect?: string }).__lastSelect))
      .toBe('copy')
    await expect.poll(() => page.evaluate(() => !document.getElementById('cm')!.hasAttribute('open'))).toBe(true)
    expect(consoleOf(page), 'console 零告警').toEqual([])
  })

  const NAV_BODY = `
    <div style="position:fixed;left:200px;top:400px;">
      <oas-navigation-menu id="nm" delay-duration="0"
        items='[{"value":"products","label":"产品","children":[{"value":"a","label":"子项A"},{"value":"b","label":"子项B"}]}]'></oas-navigation-menu>
    </div>
  `

  test('navigation-menu：offsetTop=120 时面板上翻入可视带 [120, 500]，面板项真实可点', async ({ page }) => {
    await openIsolatedPage(page, NAV_BODY)
    await page.waitForFunction(() => document.getElementById('nm')?.shadowRoot != null)
    await page.evaluate(() => {
      document.getElementById('nm')!.addEventListener('oas-select', (e) => {
        ;(window as unknown as { __lastNav?: string }).__lastNav = (e as CustomEvent).detail.value
      })
    })
    // 真实悬停打开（click 前会先触发 mouseenter 打开，随后 click 反而收起）
    const pt = await page.evaluate(() => {
      const top = document.getElementById('nm')!.shadowRoot!.querySelector('[part="top-item"]') as HTMLElement
      const r = top.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    })
    await page.mouse.move(pt.x, pt.y)
    await page.waitForFunction(() => {
      const host = document.querySelector('.oas-portal-navigation-menu')
      const vp = (host?.shadowRoot ?? document.getElementById('nm')!.shadowRoot)!.querySelector(
        '[part="viewport"]',
      ) as HTMLElement | null
      return !!vp && vp.classList.contains('open')
    })
    const geom = await page.evaluate(() => {
      const host = document.querySelector('.oas-portal-navigation-menu')
      const vp = (host?.shadowRoot ?? document.getElementById('nm')!.shadowRoot)!.querySelector(
        '[part="viewport"]',
      ) as HTMLElement
      const r = vp.getBoundingClientRect()
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }
    })
    expect(geom.top, '导航面板不越出可视带顶').toBeGreaterThanOrEqual(120)
    expect(geom.bottom, '导航面板不越出可视带底').toBeLessThanOrEqual(500)
    expect(geom.left).toBeGreaterThanOrEqual(0)
    expect(geom.right).toBeLessThanOrEqual(800)

    // 真实点击面板首项 → oas-select 派发
    await realClick(page, () => {
      const host = document.querySelector('.oas-portal-navigation-menu')
      const vp = (host?.shadowRoot ?? document.getElementById('nm')!.shadowRoot)!.querySelector(
        '[part="viewport"]',
      ) as HTMLElement
      const link = vp.querySelector('[part="card-link"]') as HTMLElement
      const r = link.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    })
    await expect.poll(() => page.evaluate(() => (window as unknown as { __lastNav?: string }).__lastNav)).toBe('a')
    expect(consoleOf(page), 'console 零告警').toEqual([])
  })

  const MENUBAR_BODY = `
    <div style="position:fixed;left:200px;top:430px;">
      <oas-menubar id="mb"
        items='[{"label":"文件","value":"file","children":[{"label":"新建","value":"new"},{"label":"打开","value":"open"}]}]'></oas-menubar>
    </div>
  `

  test('menubar：offsetTop=120 时子菜单上翻入可视带 [120, 500]，面板项真实可点', async ({ page }) => {
    await openIsolatedPage(page, MENUBAR_BODY)
    await page.waitForFunction(() => document.getElementById('mb')?.shadowRoot != null)
    await page.evaluate(() => {
      document.getElementById('mb')!.addEventListener('oas-select', (e) => {
        ;(window as unknown as { __lastMenu?: string }).__lastMenu = (e as CustomEvent).detail.value
      })
    })
    await realClick(page, () => {
      const top = document.getElementById('mb')!.shadowRoot!.querySelector('[part="top-item"]') as HTMLElement
      const r = top.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    })
    await page.waitForFunction(() => {
      // 缺省 portal=on：子菜单打开后挂入 portal 宿主 shadow（__ovlRoot 统一解析宿主/原位）
      const sub = window
        .__ovlRoot(document.getElementById('mb'))
        ?.querySelector('[part="submenu"]') as HTMLElement | null
      return !!sub && sub.classList.contains('open') && sub.getBoundingClientRect().height > 0
    })
    const geom = await page.evaluate(() => {
      const sub = window.__ovlRoot(document.getElementById('mb'))!.querySelector('[part="submenu"]') as HTMLElement
      const r = sub.getBoundingClientRect()
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }
    })
    expect(geom.top, '子菜单不越出可视带顶').toBeGreaterThanOrEqual(120)
    expect(geom.bottom, '子菜单不越出可视带底').toBeLessThanOrEqual(500)
    expect(geom.left).toBeGreaterThanOrEqual(0)
    expect(geom.right).toBeLessThanOrEqual(800)

    // 真实点击子菜单首项 → oas-select 派发
    await realClick(page, () => {
      const item = window
        .__ovlRoot(document.getElementById('mb'))!
        .querySelector('[part="submenu"] [part="item"]') as HTMLElement
      const r = item.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    })
    await expect.poll(() => page.evaluate(() => (window as unknown as { __lastMenu?: string }).__lastMenu)).toBe('new')
    expect(consoleOf(page), 'console 零告警').toEqual([])
  })

  const TOUR_BODY = `
    <div id="tour-target" style="position:fixed;left:300px;top:200px;width:120px;height:40px;background:#dde;"></div>
    <oas-tour id="tour" placement="top"
      steps='[{"selector":"#tour-target","title":"第一步","description":"引导说明"}]' open></oas-tour>
  `

  test('tour：offsetTop=120 时弹层翻转入可视带 [120, 500]，下一步真实可点完成引导', async ({ page }) => {
    await openIsolatedPage(page, TOUR_BODY)
    await page.waitForFunction(() => {
      const popup = window.__ovlRoot(document.getElementById('tour'))?.querySelector('.popup') as HTMLElement | null
      return !!popup && popup.getBoundingClientRect().height > 0
    })
    await page.evaluate(() => {
      document.getElementById('tour')!.addEventListener('oas-finish', () => {
        ;(window as unknown as { __tourFinished?: boolean }).__tourFinished = true
      })
    })
    const geom = await page.evaluate(() => {
      const popup = window.__ovlRoot(document.getElementById('tour'))!.querySelector('.popup') as HTMLElement
      const r = popup.getBoundingClientRect()
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }
    })
    expect(geom.top, '引导弹层不越出可视带顶').toBeGreaterThanOrEqual(120)
    expect(geom.bottom, '引导弹层不越出可视带底').toBeLessThanOrEqual(500)
    expect(geom.left).toBeGreaterThanOrEqual(0)
    expect(geom.right).toBeLessThanOrEqual(800)

    // 真实点击「下一步」（末步 = 完成）→ oas-finish 派发且 open 移除
    await realClick(page, () => {
      const next = window.__ovlRoot(document.getElementById('tour'))!.querySelector('[part="next"]') as HTMLElement
      const r = next.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    })
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __tourFinished?: boolean }).__tourFinished === true))
      .toBe(true)
    await expect.poll(() => page.evaluate(() => !document.getElementById('tour')!.hasAttribute('open'))).toBe(true)
    expect(consoleOf(page), 'console 零告警').toEqual([])
  })
})
