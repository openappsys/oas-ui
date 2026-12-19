// 复核回归：visualViewport offset（offsetLeft/offsetTop）参与浮层定位夹取与软键盘让位。
//
// 真实三引擎（chromium / firefox / webkit）：捏合缩放与 iOS 软键盘会把可视视口在布局视口内
// 推移（offsetTop / offsetLeft > 0），布局视口坐标系下的定位与夹取必须按可视带
// [offsetTop, offsetTop + height] 界定。自动化无法唤起真键盘/缩放，用 addInitScript 注入
// 可控 visualViewport 桩（先于页面任何脚本，组件读到的就是桩）+ resize/scroll 派发：
// 1. popover / select：offsetTop=120、height=380（布局 700）下面板完整落在可视矩形 [120, 500]
//    内且真实点击可达；offsetTop 动态推起（键盘）后重定位仍贴合新可视带
// 2. 移动端视口：bottom-sheet / share-sheet 在 offsetTop > 0 时上限收紧、面板顶（把手/关闭钮）
//    落在可视带内可点，backdrop/关闭钮真点击可关闭
// 3. 暗色下视觉无回归（面板底色解析为暗色 token 值）、console 零告警
//
// fixture 独立页：路由一条空 HTML（全新 document + custom element registry）再加载真实构建
// 产物 cdn.js；正文含中文，content-type 必须显式 charset=utf-8（Firefox 对未声明编码的文档
// 按 latin1 解码记 console error）。主题 token CSS 内联进 fixture（暗色走 html.dark）。

import { test, expect } from '@playwright/test'
import { gotoFixture } from './helpers'

declare global {
  interface Window {
    __ovlHost: (el: Element | null | undefined) => HTMLElement | null
    __ovlRoot: (el: Element | null | undefined) => ShadowRoot | null
  }
}

type ConsolePage = import('@playwright/test').Page & { __oasConsole: string[] }
type Vv = { set: (p: Record<string, number>) => void; fire: (t?: string) => void }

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

/** 独立真实页面：注入 vv 桩 + 共享轻量 fixture 通道（主题 token + 真实构建产物 + 组件注册等待） */
async function openIsolatedPage(page: import('@playwright/test').Page, body: string): Promise<void> {
  await page.addInitScript(VV_INIT)
  ;(page as ConsolePage).__oasConsole = await gotoFixture(page, { body, waitFor: ['oas-popover', 'oas-select'] })
}

/** 真实鼠标点击（先读视口坐标再派发真实鼠标事件，走 hit-test 完整路径） */
async function realClick(page: import('@playwright/test').Page, read: () => { x: number; y: number }): Promise<void> {
  const pt = await page.evaluate(read)
  await page.mouse.click(pt.x, pt.y)
}

/** 改 vv 几何并派发事件（默认 scroll = iOS 键盘推移路径） */
const setVv = (page: import('@playwright/test').Page, patch: Record<string, number>, type = 'scroll'): Promise<void> =>
  page.evaluate(
    ({ patch, type }) => {
      ;(window as unknown as { __oasVv: Vv }).__oasVv.set(patch)
      ;(window as unknown as { __oasVv: Vv }).__oasVv.fire(type)
    },
    { patch, type },
  )

const consoleOf = (page: import('@playwright/test').Page): string[] => (page as ConsolePage).__oasConsole

/** 面板完整落在纵向可视带 [top, bottom] 内（几何单点读取，配布尔 poll 使用） */
const panelWithinBand = (page: import('@playwright/test').Page): Promise<boolean> =>
  page.evaluate(() => {
    const panel = window.__ovlRoot(document.getElementById('pp'))?.querySelector('[part="panel"]') as HTMLElement | null
    if (!panel) return false
    const r = panel.getBoundingClientRect()
    return r.top >= 120 && r.bottom <= 500 && panel.getAttribute('data-placement') === 'bottom'
  })

/** 下拉完整落在纵向可视带 [120, 500] 内 */
const dropdownWithinBand = (page: import('@playwright/test').Page, top: number, bottom: number): Promise<boolean> =>
  page.evaluate(
    ({ top, bottom }) => {
      const host = document.querySelector<HTMLElement>('.oas-portal-select')
      const d = host?.shadowRoot?.querySelector('[part="dropdown"]') as HTMLElement | null
      if (!d) return false
      const r = d.getBoundingClientRect()
      return r.top >= top && r.bottom <= bottom
    },
    { top, bottom },
  )

const POPOVER_BODY = `
  <div style="position:fixed;left:380px;top:10px;">
    <oas-popover id="pp" title="面板标题" content="面板内容" placement="bottom" closable>
      <oas-button id="pp-trigger">打开</oas-button>
    </oas-popover>
  </div>
`

async function openPopover(page: import('@playwright/test').Page): Promise<void> {
  await page.waitForFunction(() => document.getElementById('pp')?.shadowRoot != null)
  await realClick(page, () => {
    const r = document.getElementById('pp-trigger')!.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })
  await page.waitForFunction(() => document.getElementById('pp')!.hasAttribute('open'))
  await expect.poll(() => panelWithinBand(page)).toBe(true)
}

test.describe('popover：面板落在可视带内且可点', () => {
  test.use({ viewport: { width: 800, height: 700 } })

  test('offsetTop=120、height=380：面板完整落在 [120, 500] 内且关闭钮可点', async ({ page }) => {
    await openIsolatedPage(page, POPOVER_BODY)
    await openPopover(page)

    // 面板完整落在可视带 [120, 500] 内（旧实现按 [0, vv.height=380] 夹取 → top≈58 带外）
    const geom = await page.evaluate(() => {
      const panel = window.__ovlRoot(document.getElementById('pp'))!.querySelector('[part="panel"]') as HTMLElement
      const r = panel.getBoundingClientRect()
      return { top: r.top, bottom: r.bottom, placement: panel.getAttribute('data-placement') }
    })
    expect(geom.placement).toBe('bottom')
    expect(geom.top, '面板不越出可视带顶').toBeGreaterThanOrEqual(120)
    expect(geom.bottom, '面板不越出可视带底').toBeLessThanOrEqual(500)

    // 关闭钮在带内且命中测试可达（closable 的 ✕ 在面板头部；shadow 内容命中 retarget 到组件宿主）
    const closeHit = await page.evaluate(() => {
      const owner = document.getElementById('pp')!
      const portalHost = window.__ovlHost(owner)
      const host = portalHost ?? owner
      const panel = window.__ovlRoot(owner)!.querySelector('[part="panel"]') as HTMLElement
      const close = panel.querySelector('[part="close"]') as HTMLElement
      const r = close.getBoundingClientRect()
      const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      // 命中 shadow host（组件或 portal 宿主）自身 = 点在面板 shadow 内容上；命中面板内元素同样成立
      const inside = el != null && (el === host || (host.contains(el) && window.__ovlRoot(owner)!.contains(panel)))
      return {
        top: r.top,
        bottom: r.bottom,
        inside,
      }
    })
    expect(closeHit.top, '关闭钮在可视带内').toBeGreaterThanOrEqual(120)
    expect(closeHit.bottom).toBeLessThanOrEqual(500)
    expect(closeHit.inside, '关闭钮中心 elementFromPoint 命中面板（可点）').toBe(true)

    // 可点：真实点击面板内关闭钮 → 面板关闭（可见反馈，非 console）
    await realClick(page, () => {
      const panel = window.__ovlRoot(document.getElementById('pp'))!.querySelector('[part="panel"]') as HTMLElement
      const close = panel.querySelector('[part="close"]') as HTMLElement
      const r = close.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    })
    await expect.poll(() => page.evaluate(() => !document.getElementById('pp')!.hasAttribute('open'))).toBe(true)
    expect(consoleOf(page), 'console 零告警').toEqual([])
  })

  test('offsetTop 动态推起（键盘）：vv scroll 后重定位贴合新可视带 [200, 580]', async ({ page }) => {
    await openIsolatedPage(page, POPOVER_BODY)
    await openPopover(page)
    const before = await page.evaluate(() => {
      const panel = window.__ovlRoot(document.getElementById('pp'))!.querySelector('[part="panel"]') as HTMLElement
      const r = panel.getBoundingClientRect()
      return { top: r.top, bottom: r.bottom }
    })
    expect(before.top).toBeGreaterThanOrEqual(120)
    expect(before.bottom).toBeLessThanOrEqual(500)

    // 键盘推起：可视带 [120, 500] → [200, 580]，派发 vv scroll（iOS 键盘推移路径）
    await setVv(page, { offsetTop: 200 })
    await expect
      .poll(async () => {
        const g = await page.evaluate(() => {
          const panel = window.__ovlRoot(document.getElementById('pp'))!.querySelector('[part="panel"]') as HTMLElement
          const r = panel.getBoundingClientRect()
          return { top: r.top, bottom: r.bottom }
        })
        return g.top >= 200 && g.bottom <= 580
      })
      .toBe(true)
    expect(consoleOf(page), 'console 零告警').toEqual([])
  })

  test('offsetLeft=40：面板水平方向落在可视带 [40, 800] 内', async ({ page }) => {
    await openIsolatedPage(page, POPOVER_BODY)
    // 捏合缩放横向推移：可视带水平 [40, 800]（width=760、offsetLeft=40）
    await setVv(page, { width: 760, offsetLeft: 40 }, 'resize')
    await openPopover(page)
    await expect
      .poll(() =>
        page.evaluate(() => {
          const panel = window.__ovlRoot(document.getElementById('pp'))!.querySelector('[part="panel"]') as HTMLElement
          const r = panel.getBoundingClientRect()
          return r.left >= 40 && r.right <= 800
        }),
      )
      .toBe(true)
    expect(consoleOf(page), 'console 零告警').toEqual([])
  })

  test('scale=2 捏合放大 + 双轴推移：带外锚点的面板夹回 [120, 520] × [80, 430] 且关闭钮真实可点', async ({ page }) => {
    // 布局视口 800×700；scale=2 时可视带 400×350 推移到 x:[120, 520]、y:[80, 430]
    // 锚点放在可视带右下方之外（left:500, top:450）
    await openIsolatedPage(
      page,
      `
        <div style="position:fixed;left:500px;top:450px;">
          <oas-popover id="pp" title="面板标题" content="面板内容" placement="bottom-start" closable>
            <oas-button id="pp-trigger">打开</oas-button>
          </oas-popover>
        </div>
      `,
    )
    await setVv(page, { width: 400, height: 350, offsetLeft: 120, offsetTop: 80, scale: 2 }, 'resize')
    await page.waitForFunction(() => document.getElementById('pp')?.shadowRoot != null)
    await realClick(page, () => {
      const r = document.getElementById('pp-trigger')!.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    })
    await page.waitForFunction(() => document.getElementById('pp')!.hasAttribute('open'))
    // 精确几何判别（防「忽略 offset 按 [0,400]×[0,350] 夹取」回归仍落入 [120,520]×[80,430] 的假绿）：
    // - 锚点 fixed(500, 450)（按钮高 32 → bottom=482），面板 bottom-start 下方放不下 → 上翻 top-start；
    // - 实测面板约 234×83：左缘夹到 520 - 234 - 4 = 282（单测 200×120 面板对应 316），
    //   顶缘夹到 430 - 83 - 4 = 343（单测 120 高面板对应 306）；
    // - 跨引擎不变量：右缘 = offLeft + width - padding = 120 + 400 - 4 = 516，
    //   底缘 = offTop + height - padding = 80 + 350 - 4 = 426；
    // - 若忽略 offset：面板会落在 [162,396]×[263,346]——虽仍落入可视带，但 left/top/right/bottom
    //   分别偏差 120px / 80px / 120px / 80px，精确断言必红。
    await expect
      .poll(() =>
        page.evaluate(() => {
          const panel = window.__ovlRoot(document.getElementById('pp'))!.querySelector('[part="panel"]') as HTMLElement
          const r = panel.getBoundingClientRect()
          return (
            panel.getAttribute('data-placement') === 'top-start' &&
            Math.abs(r.right - 516) <= 1 &&
            Math.abs(r.bottom - 426) <= 1
          )
        }),
      )
      .toBe(true)
    const exactGeom = await page.evaluate(() => {
      const panel = window.__ovlRoot(document.getElementById('pp'))!.querySelector('[part="panel"]') as HTMLElement
      const r = panel.getBoundingClientRect()
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }
    })
    expect(exactGeom.right, '面板右缘夹到可视带右内边距 516').toBeCloseTo(516, 0)
    expect(exactGeom.bottom, '面板底缘夹到可视带底内边距 426').toBeCloseTo(426, 0)
    expect(Math.abs(exactGeom.left - 282), '面板左缘 ≈ 282（±2px 吸收跨引擎字体宽度差）').toBeLessThanOrEqual(2)
    expect(Math.abs(exactGeom.top - 343), '面板顶缘 ≈ 343（±2px 吸收跨引擎字体高度差）').toBeLessThanOrEqual(2)

    // 关闭钮落在双轴可视带内、命中测试可达且真实点击关闭
    const closeHit = await page.evaluate(() => {
      const owner = document.getElementById('pp')!
      const host = window.__ovlHost(owner) ?? owner
      const close = window.__ovlRoot(owner)!.querySelector('[part="close"]') as HTMLElement
      const r = close.getBoundingClientRect()
      const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      return {
        left: r.left,
        right: r.right,
        top: r.top,
        bottom: r.bottom,
        inside: el != null && (el === host || host.contains(el)),
      }
    })
    expect(closeHit.left).toBeGreaterThanOrEqual(120)
    expect(closeHit.right).toBeLessThanOrEqual(520)
    expect(closeHit.top).toBeGreaterThanOrEqual(80)
    expect(closeHit.bottom).toBeLessThanOrEqual(430)
    expect(closeHit.inside, '关闭钮中心命中面板（可点）').toBe(true)

    await realClick(page, () => {
      const panel = window.__ovlRoot(document.getElementById('pp'))!.querySelector('[part="panel"]') as HTMLElement
      const r = (panel.querySelector('[part="close"]') as HTMLElement).getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    })
    await expect.poll(() => page.evaluate(() => !document.getElementById('pp')!.hasAttribute('open'))).toBe(true)
    expect(consoleOf(page), 'console 零告警').toEqual([])
  })
})

test.describe('popover：可视带快照分流（仅高度收缩 / 推起后真实滚动）', () => {
  test.use({ viewport: { width: 800, height: 700 } })

  const POPOVER_HEIGHT_BODY = `
    <div style="position:fixed;left:380px;top:390px;">
      <oas-popover id="pp" title="面板标题" content="面板内容" placement="bottom" close-on-scroll>
        <oas-button id="pp-trigger">打开</oas-button>
      </oas-popover>
    </div>
  `

  const POPOVER_CLOSE_SCROLL_BODY = `
    <div style="position:fixed;left:380px;top:10px;">
      <oas-popover id="pp" title="面板标题" content="面板内容" placement="bottom" close-on-scroll>
        <oas-button id="pp-trigger">打开</oas-button>
      </oas-popover>
    </div>
    <div style="height:3000px"></div>
  `

  const panelGeom = (
    page: import('@playwright/test').Page,
  ): Promise<{ top: number; bottom: number; placement: string }> =>
    page.evaluate(() => {
      const panel = window.__ovlRoot(document.getElementById('pp'))!.querySelector('[part="panel"]') as HTMLElement
      const r = panel.getBoundingClientRect()
      return { top: r.top, bottom: r.bottom, placement: panel.getAttribute('data-placement') ?? '' }
    })

  test('仅 vv.height 收缩（offsetTop=0，resize）：面板翻转移入新可视带且不触发 close-on-scroll', async ({ page }) => {
    await openIsolatedPage(page, POPOVER_HEIGHT_BODY)
    await setVv(page, { width: 800, height: 700, offsetLeft: 0, offsetTop: 0 }, 'resize')
    await page.waitForFunction(() => document.getElementById('pp')?.shadowRoot != null)
    await realClick(page, () => {
      const r = document.getElementById('pp-trigger')!.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    })
    await page.waitForFunction(() => document.getElementById('pp')!.hasAttribute('open'))
    await expect.poll(async () => (await panelGeom(page)).placement).toBe('bottom')

    // 键盘仅缩小可视高度（offsetTop 恒 0、scrollY 不变，走 vv resize 通道）
    await setVv(page, { height: 420, offsetTop: 0 }, 'resize')
    await expect
      .poll(async () => {
        const g = await panelGeom(page)
        return g.placement === 'top' && g.top >= 0 && g.bottom <= 420
      })
      .toBe(true)
    await expect.poll(() => page.evaluate(() => document.getElementById('pp')!.hasAttribute('open'))).toBe(true)
    expect(consoleOf(page), 'console 零告警').toEqual([])
  })

  test('vv offsetTop 推起后真实页面滚动：close-on-scroll 仍正常关闭', async ({ page }) => {
    await openIsolatedPage(page, POPOVER_CLOSE_SCROLL_BODY)
    await openPopover(page)
    // 键盘推起可视带 [120, 500] → [200, 580]（scrollY 不变）：不关闭、重定位贴合新带
    await setVv(page, { offsetTop: 200 })
    await expect
      .poll(async () => {
        const g = await panelGeom(page)
        return g.top >= 200 && g.bottom <= 580
      })
      .toBe(true)
    await expect.poll(() => page.evaluate(() => document.getElementById('pp')!.hasAttribute('open'))).toBe(true)

    // 用户真实滚动页面（scrollY 0 → 300）：close-on-scroll 必须恢复生效
    await page.evaluate(() => window.scrollTo(0, 300))
    await expect.poll(() => page.evaluate(() => !document.getElementById('pp')!.hasAttribute('open'))).toBe(true)
    expect(consoleOf(page), 'console 零告警').toEqual([])
  })
})

test.describe('popover：窗口拉高致 scrollY 被动回夹不误触 close-on-scroll', () => {
  test.use({ viewport: { width: 800, height: 500 } })

  const POPOVER_RESIZE_BODY = `
    <div style="position:fixed;left:380px;top:10px;">
      <oas-popover id="pp" title="面板标题" content="面板内容" placement="bottom" close-on-scroll>
        <oas-button id="pp-trigger">打开</oas-button>
      </oas-popover>
    </div>
    <div style="height:800px"></div>
  `

  test('close-on-scroll：窗口拉高被动回夹 scrollY 保持打开；随后真实滚动仍关闭', async ({ page }) => {
    await openIsolatedPage(page, POPOVER_RESIZE_BODY)
    // 视口 800×500、页面高 800：scrollTo(0,400) 实际停 300
    await page.evaluate(() => window.scrollTo(0, 400))
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(300)
    await openPopover(page)

    // 窗口拉高到 800×700 → 浏览器被动把 scrollY 夹到 100（触发 resize + scroll）
    await page.setViewportSize({ width: 800, height: 700 })
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(100)
    await page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res(null)))))
    await expect.poll(() => page.evaluate(() => document.getElementById('pp')!.hasAttribute('open'))).toBe(true)

    // 真实滚动（scrollY 100 → 0，>1px）：close-on-scroll 正常关闭
    await page.evaluate(() => window.scrollTo(0, 0))
    await expect.poll(() => page.evaluate(() => !document.getElementById('pp')!.hasAttribute('open'))).toBe(true)
    expect(consoleOf(page), 'console 零告警').toEqual([])
  })
})

test.describe('select：下拉落在可视带内且可点', () => {
  test.use({ viewport: { width: 800, height: 700 } })

  const SELECT_BODY = `
    <div style="position:fixed;left:200px;top:20px;width:300px;">
      <oas-select id="sel" placeholder="选择一项"
        options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"},{"label":"橙子","value":"orange"}]'></oas-select>
    </div>
  `

  async function openDropdown(page: import('@playwright/test').Page): Promise<void> {
    await page.waitForFunction(() => document.getElementById('sel')?.shadowRoot != null)
    await realClick(page, () => {
      const el = document.getElementById('sel') as HTMLElement & { shadowRoot: ShadowRoot }
      const trig = el.shadowRoot.querySelector('button[part="trigger"]') as HTMLElement
      const r = trig.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    })
    await page.waitForSelector('.oas-portal-select')
    await page.waitForFunction(() => {
      const host = document.querySelector<HTMLElement>('.oas-portal-select')!
      const d = host.shadowRoot?.querySelector('[part="dropdown"]') as HTMLElement | null
      return !!d && d.classList.contains('open')
    })
  }

  test('offsetTop=120、height=380：下拉完整落在 [120, 500] 内且点选写回', async ({ page }) => {
    await openIsolatedPage(page, SELECT_BODY)
    await openDropdown(page)

    // 下拉完整落在可视带 [120, 500] 内（旧实现按 [0, 380] 夹取 → top≈64 带外）
    await expect.poll(() => dropdownWithinBand(page, 120, 500)).toBe(true)

    // 可点：真实点击首个选项 → 选中值写回（可见反馈）
    await realClick(page, () => {
      const host = document.querySelector<HTMLElement>('.oas-portal-select')!
      const opt = host.shadowRoot!.querySelector('[part="option"]') as HTMLElement
      const r = opt.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    })
    await expect.poll(() => page.evaluate(() => document.getElementById('sel')!.getAttribute('value'))).toBe('apple')
    expect(consoleOf(page), 'console 零告警').toEqual([])
  })

  test('offsetTop 动态推起（键盘）：vv scroll 后下拉贴合新可视带 [200, 580]', async ({ page }) => {
    await openIsolatedPage(page, SELECT_BODY)
    await openDropdown(page)
    await setVv(page, { offsetTop: 200 })
    await expect.poll(() => dropdownWithinBand(page, 200, 580)).toBe(true)
    expect(consoleOf(page), 'console 零告警').toEqual([])
  })
})

const CHANNELS_12 = JSON.stringify(Array.from({ length: 12 }, (_, i) => ({ key: `c${i}`, name: `渠道${i + 1}` })))

/** 挂一个 12 渠道 share-sheet 并展开（内容高于键盘态上限，收紧可见） */
async function mountShareSheet(page: import('@playwright/test').Page, id: string): Promise<void> {
  await page.waitForFunction(() => customElements.get('oas-share-sheet') != null)
  await page.evaluate(
    ({ id, json }) => {
      document.getElementById('ss-host')?.remove()
      const el = document.createElement('oas-share-sheet')
      el.id = id
      el.setAttribute('channels', json)
      ;(window as unknown as { __oasClosed: string[] }).__oasClosed = []
      el.addEventListener('oas-close', (e) => {
        ;(window as unknown as { __oasClosed: string[] }).__oasClosed.push((e as CustomEvent).detail?.reason ?? '')
      })
      el.setAttribute('open', '')
      document.body.appendChild(el)
    },
    { id, json: CHANNELS_12 },
  )
  await page.waitForFunction(
    (sid) => document.getElementById(sid)?.shadowRoot != null && document.getElementById(sid)!.hasAttribute('open'),
    id,
  )
}

/** 面板内联上限读取：默认 portal 开启时面板被搬进 body 级宿主（`oas-portal-<component>`）shadow，
 *  关闭/portal=off 时在组件自身 shadow——两处都查。元素不跨 evaluate 边界（不可序列化），
 *  判断在页面内完成、只回原始值。无面板返回 'pending'（poll 继续等）。 */
const sheetCapInline = (page: import('@playwright/test').Page, id: string, component: string): Promise<string> =>
  page.evaluate(
    ({ id, component }) => {
      const read = (root: ShadowRoot | null): HTMLElement | null =>
        (root?.querySelector('.sheet, [part="sheet"]') as HTMLElement | null) ?? null
      const host = document.getElementById(id) as (HTMLElement & { shadowRoot?: ShadowRoot }) | null
      const portal = document.querySelector<HTMLElement>(`.oas-portal-${component}`)
      const sheet = read(portal?.shadowRoot ?? null) ?? read(host?.shadowRoot ?? null)
      return sheet ? sheet.style.maxHeight : 'pending'
    },
    { id, component },
  )

/** 上限收紧判定：内联上限 = 364（vv 高 380 - 上下各 8px 余量）且面板顶落在可视带顶之下 */
const sheetCappedInline = (page: import('@playwright/test').Page, id: string, component: string): Promise<boolean> =>
  page.evaluate(
    ({ id, component }) => {
      const read = (root: ShadowRoot | null): HTMLElement | null =>
        (root?.querySelector('.sheet, [part="sheet"]') as HTMLElement | null) ?? null
      const host = document.getElementById(id) as (HTMLElement & { shadowRoot?: ShadowRoot }) | null
      const portal = document.querySelector<HTMLElement>(`.oas-portal-${component}`)
      const sheet = read(portal?.shadowRoot ?? null) ?? read(host?.shadowRoot ?? null)
      if (!sheet) return false
      return sheet.style.maxHeight === '364px' && sheet.getBoundingClientRect().top >= 120
    },
    { id, component },
  )

test.describe('移动端视口：bottom-sheet / share-sheet 软键盘让位', () => {
  test.use({ viewport: { width: 390, height: 700 } })

  test('bottom-sheet：offsetTop>0 时上限收紧、把手在可视带内、backdrop 可点关闭', async ({ page }) => {
    await openIsolatedPage(page, `<div id="bs-host"></div>`)
    await page.waitForFunction(() => customElements.get('oas-bottom-sheet') != null)
    // 挂一个内容 600px 的抽屉（高于键盘态上限 364，收紧可见）
    await page.evaluate(() => {
      document.getElementById('bs-host')?.remove()
      const el = document.createElement('oas-bottom-sheet')
      el.id = 'bs'
      el.innerHTML = '<div style="height:600px">表单内容</div>'
      el.addEventListener('oas-close', () => el.removeAttribute('open'))
      el.setAttribute('open', '')
      document.body.appendChild(el)
    })
    await page.waitForFunction(
      () => document.getElementById('bs')?.shadowRoot != null && document.getElementById('bs')!.hasAttribute('open'),
    )

    // 上限收紧：vv 高 380 - 上下各 8px 余量 = 364（内插 700-120-380=200 ≥ 120 键盘可见）
    await expect.poll(() => sheetCappedInline(page, 'bs', 'bottom-sheet')).toBe(true)

    // 把手（面板顶）在可视带内且命中测试可达（shadow 内容命中 retarget 到 portal 宿主/组件宿主）
    const handleHit = await page.evaluate(() => {
      const portal = document.querySelector<HTMLElement>('.oas-portal-bottom-sheet')
      const root = portal?.shadowRoot ?? document.getElementById('bs')!.shadowRoot
      const handle = root!.querySelector('[part="handle"]') as HTMLElement
      const r = handle.getBoundingClientRect()
      const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      // 命中 portal 宿主 div（shadow retarget）或 portal shadow 内元素都算命中
      const inside = el != null && (el === portal || (portal?.shadowRoot?.contains(el) ?? false))
      return { top: r.top, bottom: r.bottom, inside }
    })
    expect(handleHit.top, '把手在可视带内').toBeGreaterThanOrEqual(120)
    expect(handleHit.bottom).toBeLessThanOrEqual(500)
    expect(handleHit.inside, '把手中心 elementFromPoint 命中面板（可点）').toBe(true)

    // 动态：offsetTop 推到 280（真实遮挡 40 < 120 阈值）→ 上限恢复 CSS 缺省
    await setVv(page, { offsetTop: 280 })
    await expect.poll(() => sheetCapInline(page, 'bs', 'bottom-sheet')).toBe('')

    // 关闭：真实点击面板顶上方的 backdrop（上限恢复后面板自然高 ~660，顶部 backdrop 条很窄，
    // 固定点会落进面板——按面板实测几何取其上方 12px）→ oas-close 派发、open 移除
    await realClick(page, () => {
      const portal = document.querySelector<HTMLElement>('.oas-portal-bottom-sheet')
      const root = portal?.shadowRoot ?? document.getElementById('bs')!.shadowRoot
      const sheet = root!.querySelector('[part="sheet"]') as HTMLElement
      const top = sheet.getBoundingClientRect().top
      return { x: 195, y: Math.max(top - 12, 4) }
    })
    await expect.poll(() => page.evaluate(() => !document.getElementById('bs')!.hasAttribute('open'))).toBe(true)
    expect(consoleOf(page), 'console 零告警').toEqual([])
  })

  test('share-sheet：offsetTop>0 时上限收紧、头部关闭钮在可视带内可点', async ({ page }) => {
    await openIsolatedPage(page, `<div id="ss-host"></div>`)
    await mountShareSheet(page, 'ss')

    // 上限收紧 364：12 渠道宫格高于上限 → 面板顶（含头部关闭钮）落在可视带 [120, 500] 内
    await expect.poll(() => sheetCappedInline(page, 'ss', 'share-sheet')).toBe(true)

    const closeHit = await page.evaluate(() => {
      const portal = document.querySelector<HTMLElement>('.oas-portal-share-sheet')
      const root = portal?.shadowRoot ?? document.getElementById('ss')!.shadowRoot
      const close = root!.querySelector('.close-btn') as HTMLElement
      const r = close.getBoundingClientRect()
      const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      const inside = el != null && (el === portal || (portal?.shadowRoot?.contains(el) ?? false))
      return { top: r.top, bottom: r.bottom, inside }
    })
    expect(closeHit.top, '关闭钮在可视带内').toBeGreaterThanOrEqual(120)
    expect(closeHit.bottom).toBeLessThanOrEqual(500)
    expect(closeHit.inside, '关闭钮中心 elementFromPoint 命中（可点）').toBe(true)

    // 真实点击关闭钮 → oas-close(reason=close) 派发、open 移除
    await realClick(page, () => {
      const portal = document.querySelector<HTMLElement>('.oas-portal-share-sheet')
      const root = portal?.shadowRoot ?? document.getElementById('ss')!.shadowRoot
      const close = root!.querySelector('.close-btn') as HTMLElement
      const r = close.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    })
    await expect
      .poll(() =>
        page.evaluate(() => {
          const w = window as unknown as { __oasClosed?: string[] }
          return !document.getElementById('ss')!.hasAttribute('open') && (w.__oasClosed?.includes('close') ?? false)
        }),
      )
      .toBe(true)
    expect(consoleOf(page), 'console 零告警').toEqual([])
  })

  test('share-sheet：--oas-share-sheet-max-height: 50% 上限不放大（50% 视口 350px < 可见带 364px）', async ({
    page,
  }) => {
    await openIsolatedPage(page, `<div id="ss-host"></div>`)
    await page.evaluate(() => document.documentElement.style.setProperty('--oas-share-sheet-max-height', '50%'))
    await mountShareSheet(page, 'ss-50')
    await expect.poll(() => sheetCapInline(page, 'ss-50', 'share-sheet')).toBe('350px')
    expect(consoleOf(page), 'console 零告警').toEqual([])
  })

  test('暗色 + offsetTop>0：share-sheet 面板底色解析为暗色 token、几何与亮态同口径', async ({ page }) => {
    await openIsolatedPage(page, `<div id="ss-host"></div>`)
    await page.evaluate(() => document.documentElement.classList.add('dark'))
    await mountShareSheet(page, 'ss-dark')

    const dark = await page.evaluate(() => {
      const portal = document.querySelector<HTMLElement>('.oas-portal-share-sheet')
      const root = portal?.shadowRoot ?? document.getElementById('ss-dark')!.shadowRoot
      const sheet = root!.querySelector('.sheet') as HTMLElement
      return {
        cap: sheet.style.maxHeight,
        bg: getComputedStyle(sheet).backgroundColor,
        color: getComputedStyle(sheet).color,
        top: sheet.getBoundingClientRect().top,
      }
    })
    expect(dark.cap, '暗色下上限收紧同口径').toBe('364px')
    expect(dark.top, '面板顶在可视带内').toBeGreaterThanOrEqual(120)
    // 暗色 token：--oas-color-bg = #18181b；文字 --oas-color-text-primary = #fafafa
    // （视觉无回归：真暗色而非亮色/透明——token 链路在暗色下成立）
    expect(dark.bg, '面板底色解析为暗色 token').toBe('rgb(24, 24, 27)')
    expect(dark.color, '面板文字色解析为暗色 token').toBe('rgb(250, 250, 250)')
    expect(consoleOf(page), 'console 零告警').toEqual([])
  })
})
