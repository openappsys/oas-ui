// 复核回归：浮层键盘交互与软键盘可视带适配（真实 Chromium / Firefox / WebKit）。
//
// 固化点：
// 1. oas-command：聚焦触发器 → 打开（焦点进搜索框）→ Esc / 移除 open → 焦点归还触发器
//    （关闭边沿先释放背景 inert 再 focus，真实浏览器对 inert 子树 focus 为 no-op）；
//    append-to="body" portal 形态同样归还触发器
// 2. oas-tour：popup 步骤聚焦背景 input → 切 dialog 步骤 → 焦点进入 tour 弹层而非 body；
//    切回 popup 不抢焦、背景恢复可交互；关闭归还最初来源焦点；append-to="body" 首开同口径
// 3. oas-modal / oas-drawer：注入可控 visualViewport（offsetTop/offsetLeft/width/height），
//    modal（默认/居中/全屏）与四向 drawer 面板 + 遮罩落在可视带内、关闭钮命中可达、
//    resize/scroll 动态推移贴合新带；可视带恢复与关闭后内联样式清零、console 零告警
//
// fixture 独立页：路由空 HTML（全新 document + custom element registry）加载真实构建产物
// cdn.js；显式 charset=utf-8（避免 Firefox latin1 解码中文告警），内联主题 token CSS。

import { readFileSync } from 'node:fs'
import { test, expect } from '@playwright/test'
import { fileURLToPath } from 'node:url'
import { up } from './helpers'

const builtCdn = fileURLToPath(new URL('../dist/cdn.js', import.meta.url))
const themeCss = readFileSync(fileURLToPath(new URL('../../theme/index.css', import.meta.url)), 'utf8')

type ConsolePage = import('@playwright/test').Page & { __oasConsole: string[] }
type VvStub = { set: (p: Record<string, number>) => void; fire: (t?: string) => void }
type Band = { left: number; top: number; right: number; bottom: number; width: number; height: number }

test.beforeEach(async ({ page }) => {
  const p = page as ConsolePage
  p.__oasConsole = []
  page.on('console', (msg) => {
    if (msg.type() !== 'error' && msg.type() !== 'warning') return
    if (/_ga_RXS142HBXF|Google Analytics|gtag/.test(msg.text())) return
    p.__oasConsole.push(`${msg.type()}: ${msg.text()}`)
  })
})

const consoleOf = (page: import('@playwright/test').Page): string[] => (page as ConsolePage).__oasConsole

/** 可控 visualViewport：addInitScript 先于页面脚本执行；__oasVv.set 改几何、fire 派发 resize/scroll */
const VV_INIT = `
  const listeners = new Map()
  const viewport = {
    width: 800, height: 380, offsetLeft: 40, offsetTop: 120, scale: 1,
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
      for (const fn of [...(listeners.get(type) ?? [])]) fn(new Event(type))
    },
  }
`

async function openIsolatedPage(
  page: import('@playwright/test').Page,
  body: string,
  opts: { withVv?: boolean; routeKey?: string } = {},
): Promise<void> {
  if (opts.withVv) await page.addInitScript(VV_INIT)
  const key = opts.routeKey ?? '__qa_md_kbd_page__'
  await page.route(`**/__qa_md_kbd_cdn__/**`, (route) =>
    route.fulfill({ path: builtCdn, contentType: 'text/javascript' }),
  )
  await page.route(`**/${key}`, (route) =>
    route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>${themeCss}</style></head><body style="margin:0;padding:0">${body}<script type="module">import '/__qa_md_kbd_cdn__/cdn.js'</script></body></html>`,
    }),
  )
  await page.goto(`/${key}`)
}

const setVv = (page: import('@playwright/test').Page, patch: Record<string, number>, type = 'scroll'): Promise<void> =>
  page.evaluate(
    ({ patch, type }) => {
      const vv = (window as unknown as { __oasVv: VvStub }).__oasVv
      vv.set(patch)
      vv.fire(type)
    },
    { patch, type },
  )

/** 页面内实时读取可视带（布局视口坐标系），作为几何断言的 DOM 现算基准 */
const readBand = (page: import('@playwright/test').Page): Promise<Band> =>
  page.evaluate(() => {
    const vv = window.visualViewport
    const left = vv?.offsetLeft ?? 0
    const top = vv?.offsetTop ?? 0
    const width = vv?.width ?? window.innerWidth
    const height = vv?.height ?? window.innerHeight
    return { left, top, right: left + width, bottom: top + height, width, height }
  })

/** 等原位或 portal 面板进入打开稳态（data-open 且静息 transform 归 none，几何不再漂移） */
async function waitPanelStable(page: import('@playwright/test').Page, id: string, part: string): Promise<void> {
  await page.waitForFunction(
    ({ id, part }) => {
      const owner = document.getElementById(id)
      if (!owner) return false
      const inlinePanel = owner.shadowRoot?.querySelector(`[part="${part}"][data-open]`)
      const portalHost = [...document.querySelectorAll('.oas-portal-modal, .oas-portal-drawer')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === owner,
      )
      const panel = inlinePanel ?? portalHost?.shadowRoot?.querySelector(`[part="${part}"][data-open]`)
      return panel instanceof HTMLElement && getComputedStyle(panel).transform === 'none'
    },
    { id, part },
    { timeout: 8000 },
  )
}

test.describe('oas-command：关闭先释放 inert 再归还焦点', () => {
  const CMD_BODY = `
    <button id="trigger" type="button">打开命令面板</button>
    <oas-command id="cmd" items='[{"label":"新建文件","value":"new"},{"label":"打开文件","value":"open"}]'></oas-command>
    <oas-command id="cmd-portal" append-to="body" items='[{"label":"新建文件","value":"new"}]'></oas-command>
  `

  for (const id of ['cmd', 'cmd-portal']) {
    test(`#${id}：聚焦 #trigger → 打开聚焦搜索框 → Esc / 移除 open 归还 #trigger`, async ({ page }) => {
      await openIsolatedPage(page, CMD_BODY, { routeKey: `__qa_cmd_${id}__` })
      await up(page, `#${id}`)
      await page.evaluate((cid) => {
        const cmd = document.getElementById(cid)!
        document.getElementById('trigger')!.addEventListener('click', () => cmd.setAttribute('open', ''))
      }, id)

      const openerFocused = await page.evaluate(() => {
        const t = document.getElementById('trigger') as HTMLButtonElement
        t.focus()
        return document.activeElement === t
      })
      expect(openerFocused, '打开前来源焦点在 #trigger').toBe(true)
      await page.evaluate(() => (document.getElementById('trigger') as HTMLButtonElement).click())

      // 焦点进入搜索框（原位查组件 shadow；portal 查 portal 宿主 shadow）
      await page.waitForFunction((cid) => {
        const owner = document.getElementById(cid)
        const inlineSearch = owner?.shadowRoot?.activeElement?.getAttribute('part') === 'search'
        const host = [...document.querySelectorAll('.oas-portal-command')].find(
          (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === owner,
        )
        const portalSearch = host?.shadowRoot?.activeElement?.getAttribute('part') === 'search'
        return inlineSearch || portalSearch
      }, id)

      // Esc 关闭：焦点归还 #trigger
      await page.keyboard.press('Escape')
      await page.waitForFunction((cid) => !document.getElementById(cid)!.hasAttribute('open'), id)
      await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe('trigger')

      // 再次打开 → 编程移除 open：焦点同样归还 #trigger
      await page.evaluate(() => (document.getElementById('trigger') as HTMLButtonElement).click())
      await page.waitForFunction((cid) => document.getElementById(cid)!.hasAttribute('open'), id)
      await page.evaluate((cid) => document.getElementById(cid)!.removeAttribute('open'), id)
      await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe('trigger')

      expect(consoleOf(page), 'console 零告警').toEqual([])
    })
  }
})

test.describe('oas-tour：popup → dialog 切步焦点进入弹层', () => {
  const TOUR_STEPS = JSON.stringify([
    { selector: '#step1', title: '气泡步骤', mode: 'popup' },
    { title: '对话框步骤', mode: 'dialog' },
  ])

  for (const portal of [false, true]) {
    test(`append-to=${portal ? 'body' : 'off'}：popup 聚焦背景 input → dialog 焦点入弹层；切回不抢焦；关闭归还来源`, async ({
      page,
    }) => {
      const body = `
        <button id="tour-trigger" type="button">开始引导</button>
        <input id="bg-input" type="text" value="背景输入" />
        <div id="step1" style="height:40px;width:120px">目标一</div>
        <oas-tour id="tour" ${portal ? 'append-to="body"' : ''} steps='${TOUR_STEPS}'></oas-tour>
      `
      await openIsolatedPage(page, body, { routeKey: `__qa_tour_${portal ? 'portal' : 'inline'}__` })
      await up(page, '#tour')

      await page.evaluate(() => {
        const trigger = document.getElementById('tour-trigger') as HTMLButtonElement
        trigger.addEventListener('click', () => document.getElementById('tour')!.setAttribute('open', ''))
        trigger.focus()
        trigger.click()
      })
      await page.waitForFunction(() => {
        const tour = document.getElementById('tour')!
        const host = [...document.querySelectorAll('.oas-portal-tour')].find(
          (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === tour,
        )
        const root = host?.shadowRoot ?? tour.shadowRoot
        return root?.activeElement?.classList.contains('popup') === true
      })

      // popup 步骤背景可交互：聚焦背景 input
      await page.evaluate(() => (document.getElementById('bg-input') as HTMLInputElement).focus())
      expect(await page.evaluate(() => document.activeElement?.id)).toBe('bg-input')

      // 切到 dialog 步骤：背景被 inert，焦点必须进入 tour 弹层而非 body / 背景
      await page.evaluate(() => document.getElementById('tour')!.setAttribute('current', '1'))
      await page.waitForFunction(() => document.getElementById('bg-input')!.hasAttribute('inert'))
      const inDialog = await page.evaluate(() => {
        const tour = document.getElementById('tour')!
        const host = [...document.querySelectorAll('.oas-portal-tour')].find(
          (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === tour,
        )
        const root = host?.shadowRoot ?? tour.shadowRoot
        return {
          onBody: document.activeElement === document.body,
          onBgInput: document.activeElement === document.getElementById('bg-input'),
          inPopup: root?.activeElement?.classList.contains('popup') === true,
        }
      })
      expect(inDialog.onBody, '焦点不滞留 body').toBe(false)
      expect(inDialog.onBgInput, '焦点不停留被屏蔽的背景 input').toBe(false)
      expect(inDialog.inPopup, '焦点进入 tour 弹层').toBe(true)

      // 切回 popup：背景解除 inert，不抢焦（背景 input 可聚焦且保持焦点）
      await page.evaluate(() => document.getElementById('tour')!.setAttribute('current', '0'))
      await page.waitForFunction(() => !document.getElementById('bg-input')!.hasAttribute('inert'))
      await page.evaluate(() => (document.getElementById('bg-input') as HTMLInputElement).focus())
      expect(await page.evaluate(() => document.activeElement?.id), '切回 popup 不抢焦').toBe('bg-input')

      // 再切 dialog → 关闭：焦点归还最初打开前的 #tour-trigger
      await page.evaluate(() => document.getElementById('tour')!.setAttribute('current', '1'))
      await page.waitForFunction(() => document.getElementById('bg-input')!.hasAttribute('inert'))
      await page.evaluate(() => document.getElementById('tour')!.removeAttribute('open'))
      await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe('tour-trigger')

      expect(consoleOf(page), 'console 零告警').toEqual([])
    })
  }
})

test.describe('modal / drawer：visualViewport 软键盘可视带夹取', () => {
  test.use({ viewport: { width: 800, height: 700 } })

  const KBD_BODY = `
    <oas-modal id="m" title="键盘弹窗"><div style="height:600px">长内容</div></oas-modal>
    <oas-modal id="m-centered" centered title="居中弹窗"><div style="height:200px">居中内容</div></oas-modal>
    <oas-modal id="m-fs" fullscreen title="全屏弹窗"><p>全屏内容</p></oas-modal>
    <oas-drawer id="d-left" placement="left" title="左抽屉"><div style="height:600px">内容</div></oas-drawer>
    <oas-drawer id="d-right" placement="right" title="右抽屉"><div style="height:600px">内容</div></oas-drawer>
    <oas-drawer id="d-top" placement="top" title="顶抽屉"><div style="height:600px">内容</div></oas-drawer>
    <oas-drawer id="d-bottom" placement="bottom" title="底抽屉"><div style="height:600px">内容</div></oas-drawer>
  `

  test('modal：默认/居中/全屏落在可视带内，关闭钮命中可点，scroll 推移贴合，恢复与关闭内联清零', async ({ page }) => {
    await openIsolatedPage(page, KBD_BODY, { withVv: true, routeKey: '__qa_modal_vv__' })
    await up(page, '#m')
    const initialBand = await readBand(page)

    // —— 默认 modal ——
    await page.evaluate(() => document.getElementById('m')!.setAttribute('visible', ''))
    await waitPanelStable(page, 'm', 'dialog')
    const defaultGeom = await page.evaluate(() => {
      const host = document.getElementById('m') as HTMLElement & { shadowRoot: ShadowRoot }
      const dialog = host.shadowRoot.querySelector('[part="dialog"]') as HTMLElement
      const close = host.shadowRoot.querySelector('[part="close"]') as HTMLElement
      const r = dialog.getBoundingClientRect()
      const cr = close.getBoundingClientRect()
      const hit = document.elementFromPoint(cr.left + cr.width / 2, cr.top + cr.height / 2)
      return {
        top: r.top,
        bottom: r.bottom,
        closeTop: cr.top,
        closeBottom: cr.bottom,
        closeHit: hit === host || host.contains(hit),
        inlineTop: dialog.style.top,
        inlineMaxHeight: dialog.style.maxHeight,
      }
    })
    expect(defaultGeom.top, 'dialog 不越出可视带顶').toBeGreaterThanOrEqual(initialBand.top)
    expect(defaultGeom.bottom, 'dialog 不越出可视带底（不被键盘遮挡）').toBeLessThanOrEqual(initialBand.bottom)
    expect(defaultGeom.closeTop, '关闭钮在可视带内').toBeGreaterThanOrEqual(initialBand.top)
    expect(defaultGeom.closeBottom, '关闭钮底缘在可视带内').toBeLessThanOrEqual(initialBand.bottom)
    expect(defaultGeom.closeHit, '关闭钮中心命中可达').toBe(true)
    expect(defaultGeom.inlineTop, '压缩态写入了定位内联').not.toBe('')

    // 动态推移：offsetTop 推到 200、height 收到 300 → 可视带 [200, 500]
    await setVv(page, { offsetTop: 200, height: 300 }, 'scroll')
    await expect
      .poll(async () => {
        const band = await readBand(page)
        return page.evaluate((b) => {
          const dialog = document.getElementById('m')!.shadowRoot!.querySelector('[part="dialog"]') as HTMLElement
          const r = dialog.getBoundingClientRect()
          return r.top >= b.top && r.bottom <= b.bottom
        }, band)
      })
      .toBe(true)

    // 恢复布局视口：内联夹取清零
    await setVv(page, { offsetTop: 0, offsetLeft: 0, width: 800, height: 700 }, 'resize')
    await expect
      .poll(() =>
        page.evaluate(() => {
          const dialog = document.getElementById('m')!.shadowRoot!.querySelector('[part="dialog"]') as HTMLElement
          return [dialog.style.top, dialog.style.maxHeight, dialog.style.maxWidth].join('|')
        }),
      )
      .toBe('||')

    // 再次压缩后真实点击关闭钮 → 关闭且内联无残留
    await setVv(page, { offsetTop: 120, height: 380 }, 'scroll')
    await expect
      .poll(() =>
        page.evaluate(() => {
          const dialog = document.getElementById('m')!.shadowRoot!.querySelector('[part="dialog"]') as HTMLElement
          return dialog.style.top !== ''
        }),
      )
      .toBe(true)
    await page.evaluate(() => {
      const close = document.getElementById('m')!.shadowRoot!.querySelector('[part="close"]') as HTMLElement
      close.click()
    })
    await page.waitForFunction(() => !document.getElementById('m')!.hasAttribute('visible'))
    const afterClose = await page.evaluate(() => {
      const dialog = document.getElementById('m')!.shadowRoot!.querySelector('[part="dialog"]') as HTMLElement
      return [dialog.style.top, dialog.style.maxHeight, dialog.style.maxWidth].join('|')
    })
    expect(afterClose, '关闭后无夹取内联残留').toBe('||')

    // —— 居中 modal：在可视带内居中 ——
    await page.evaluate(() => document.getElementById('m-centered')!.setAttribute('visible', ''))
    await waitPanelStable(page, 'm-centered', 'dialog')
    const centeredBand = await readBand(page)
    const centeredGeom = await page.evaluate(() => {
      const dialog = document.getElementById('m-centered')!.shadowRoot!.querySelector('[part="dialog"]') as HTMLElement
      const r = dialog.getBoundingClientRect()
      return { top: r.top, bottom: r.bottom, height: r.height, left: r.left, right: r.right }
    })
    expect(centeredGeom.top).toBeGreaterThanOrEqual(centeredBand.top)
    expect(centeredGeom.bottom).toBeLessThanOrEqual(centeredBand.bottom)
    const expectedCenterOffset = Math.max(0, (centeredBand.height - centeredGeom.height) / 2)
    expect(Math.abs(centeredGeom.top - centeredBand.top - expectedCenterOffset)).toBeLessThanOrEqual(1)
    await page.evaluate(() => document.getElementById('m-centered')!.removeAttribute('visible'))

    // —— 全屏 modal：铺满可视带 ——
    await setVv(page, { offsetTop: 120, height: 380 }, 'scroll')
    await page.evaluate(() => document.getElementById('m-fs')!.setAttribute('visible', ''))
    await waitPanelStable(page, 'm-fs', 'dialog')
    await expect
      .poll(async () => {
        const band = await readBand(page)
        return page.evaluate((b) => {
          const dialog = document.getElementById('m-fs')!.shadowRoot!.querySelector('[part="dialog"]') as HTMLElement
          const r = dialog.getBoundingClientRect()
          return Math.abs(r.top - b.top) <= 1 && Math.abs(r.bottom - b.bottom) <= 1
        }, band)
      })
      .toBe(true)
    await page.evaluate(() => document.getElementById('m-fs')!.removeAttribute('visible'))
    await expect
      .poll(() =>
        page.evaluate(() => {
          const dialog = document.getElementById('m-fs')!.shadowRoot!.querySelector('[part="dialog"]') as HTMLElement
          return [dialog.style.top, dialog.style.left, dialog.style.width, dialog.style.height].join('|')
        }),
      )
      .toBe('|||')

    expect(consoleOf(page), 'console 零告警').toEqual([])
  })

  test('四向 drawer：面板与遮罩落在可视带内、底/侧缘贴带、动态推移贴合、关闭后内联清零', async ({ page }) => {
    await openIsolatedPage(page, KBD_BODY, { withVv: true, routeKey: '__qa_drawer_vv__' })
    await up(page, '#d-left')
    await setVv(page, { offsetTop: 120, offsetLeft: 40, width: 720, height: 380 }, 'resize')

    for (const placement of ['left', 'right', 'top', 'bottom']) {
      const id = `d-${placement}`
      await page.evaluate((did) => document.getElementById(did)!.setAttribute('visible', ''), id)
      await waitPanelStable(page, id, 'panel')
      const band = await readBand(page)

      await expect
        .poll(
          async () =>
            page.evaluate(
              ({ did, p, b }) => {
                const host = document.getElementById(did) as HTMLElement & { shadowRoot: ShadowRoot }
                const panel = host.shadowRoot.querySelector('[part="panel"]') as HTMLElement
                const mask = host.shadowRoot.querySelector('[part="mask"]') as HTMLElement
                const r = panel.getBoundingClientRect()
                const mr = mask.getBoundingClientRect()
                const eps = 1
                const inBand =
                  r.top >= b.top - eps &&
                  r.bottom <= b.bottom + eps &&
                  r.left >= b.left - eps &&
                  r.right <= b.right + eps
                const maskCovers =
                  Math.abs(mr.top - b.top) <= eps &&
                  Math.abs(mr.bottom - b.bottom) <= eps &&
                  Math.abs(mr.left - b.left) <= eps &&
                  Math.abs(mr.right - b.right) <= eps
                const edgePinned =
                  p === 'left' || p === 'right'
                    ? Math.abs(r.top - b.top) <= eps && Math.abs(r.bottom - b.bottom) <= eps
                    : p === 'top'
                      ? Math.abs(r.top - b.top) <= eps
                      : Math.abs(r.bottom - b.bottom) <= eps
                return inBand && maskCovers && edgePinned
              },
              { did: id, p: placement, b: band },
            ),
          `drawer ${placement} 面板与遮罩贴合可视带`,
        )
        .toBe(true)

      // 动态推移：底抽屉验证 scroll 后底缘贴新带底
      if (placement === 'bottom') {
        await setVv(page, { offsetTop: 200, height: 300 }, 'scroll')
        await expect
          .poll(async () => {
            const nextBand = await readBand(page)
            return page.evaluate((b) => {
              const panel = document
                .getElementById('d-bottom')!
                .shadowRoot!.querySelector('[part="panel"]') as HTMLElement
              const r = panel.getBoundingClientRect()
              return Math.abs(r.bottom - b.bottom) <= 1 && r.top >= b.top - 1
            }, nextBand)
          })
          .toBe(true)
        await setVv(page, { offsetTop: 120, height: 380 }, 'scroll')
      }

      // 关闭：面板与遮罩的夹取内联全部清零（纵向声明 width 归 applyDimension 管，保持 ''）
      await page.evaluate((did) => document.getElementById(did)!.removeAttribute('visible'), id)
      await page.waitForFunction((did) => !document.getElementById(did)!.hasAttribute('visible'), id)
      const residue = await page.evaluate((did) => {
        const host = document.getElementById(did) as HTMLElement & { shadowRoot: ShadowRoot }
        const panel = host.shadowRoot.querySelector('[part="panel"]') as HTMLElement
        const mask = host.shadowRoot.querySelector('[part="mask"]') as HTMLElement
        return [
          panel.style.top,
          panel.style.bottom,
          panel.style.left,
          panel.style.right,
          panel.style.maxHeight,
          panel.style.maxWidth,
          mask.style.top,
          mask.style.left,
          mask.style.width,
          mask.style.height,
        ].join('|')
      }, id)
      expect(residue, `${placement} 关闭后无夹取内联残留`).toBe('|||||||||')
    }

    expect(consoleOf(page), 'console 零告警').toEqual([])
  })
})
