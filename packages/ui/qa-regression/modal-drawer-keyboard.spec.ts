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
// fixture 独立页：直出最小 HTML（全新 document + custom element registry，显式 charset=utf-8
// 避免 Firefox latin1 解码中文告警，内联主题 token CSS），经 importmap 直连 dev watch 实时产物
// packages/ui/dist/index.js（不走 dist/cdn.js——cdn.js 不在 dev watch 覆盖范围，会读到陈旧代码）。

import { test, expect } from '@playwright/test'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { up } from './helpers'

declare global {
  interface Window {
    __ovlHost: (el: Element | null | undefined) => HTMLElement | null
    __ovlRoot: (el: Element | null | undefined) => ShadowRoot | null
    __ovlLight: (el: Element | null | undefined) => Element | null
    __ovlInner: (scope: string, tag: string) => Element | null
  }
}

type ConsolePage = import('@playwright/test').Page & { __oasConsole: string[] }
type VvStub = { set: (p: Record<string, number>) => void; fire: (t?: string) => void }
type Band = { left: number; top: number; right: number; bottom: number; width: number; height: number }

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.__ovlHost = (el) => {
      if (!el) return null
      const comp = el.tagName.toLowerCase().replace(/^oas-/, '')
      const cls = '.oas-portal-' + comp
      // fullscreenElement === owner 时宿主挂在 owner.shadowRoot 直接子级；其余在 document 树
      const inOwnShadow = el.shadowRoot?.querySelector<HTMLElement>(cls)
      if (
        inOwnShadow &&
        (inOwnShadow as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el
      ) {
        return inOwnShadow
      }
      return (
        [...document.querySelectorAll<HTMLElement>(cls)].find(
          (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
        ) ?? null
      )
    }
    window.__ovlRoot = (el) => (el ? (window.__ovlHost(el)?.shadowRoot ?? el.shadowRoot) : null)
    window.__ovlLight = (el) => (el ? (window.__ovlHost(el) ?? el) : null)
  })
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

const KBD_DIST_DIRS: Record<string, string> = {
  __qa_kbd_ui__: fileURLToPath(new URL('../dist/', import.meta.url)),
  __qa_kbd_core__: fileURLToPath(new URL('../../core/dist/', import.meta.url)),
  __qa_kbd_i18n__: fileURLToPath(new URL('../../i18n/dist/', import.meta.url)),
  __qa_kbd_icons__: fileURLToPath(new URL('../../icons/dist/', import.meta.url)),
}

const KBD_IMPORTMAP = JSON.stringify({
  imports: {
    '@oas-ui/ui': '/__qa_kbd_ui__/index.js',
    '@oas-ui/ui/': '/__qa_kbd_ui__/',
    '@oas-ui/core': '/__qa_kbd_core__/index.js',
    '@oas-ui/core/': '/__qa_kbd_core__/',
    '@oas-ui/i18n': '/__qa_kbd_i18n__/index.js',
    '@oas-ui/i18n/': '/__qa_kbd_i18n__/',
    '@oas-ui/icons': '/__qa_kbd_icons__/index.js',
    '@oas-ui/icons/': '/__qa_kbd_icons__/',
  },
})

let kbdThemeCss: string | null = null

/** 独立 fixture 页：可选注入可控 visualViewport（addInitScript 先于页面脚本执行），直出 HTML 后经 importmap 加载 watch 实时 ESM 产物 */
async function openIsolatedPage(
  page: import('@playwright/test').Page,
  body: string,
  opts: { withVv?: boolean; waitFor?: string[] } = {},
): Promise<void> {
  if (opts.withVv) await page.addInitScript(VV_INIT)
  for (const [prefix, dir] of Object.entries(KBD_DIST_DIRS)) {
    const root = resolve(dir)
    await page.route(`**/${prefix}/**`, (route) => {
      const pathname = decodeURIComponent(new URL(route.request().url()).pathname)
      const rel = pathname.split(`/${prefix}/`)[1] ?? ''
      const filePath = [join(root, rel), join(root, `${rel}.js`)].find((p) => {
        const relToRoot = relative(root, p)
        return (
          relToRoot !== '' &&
          !relToRoot.startsWith('..') &&
          !isAbsolute(relToRoot) &&
          existsSync(p) &&
          statSync(p).isFile()
        )
      })
      if (!filePath) {
        return route.fulfill({ status: 404, contentType: 'text/plain', body: `missing: ${prefix}/${rel}` })
      }
      return route.fulfill({ path: filePath, contentType: 'text/javascript; charset=utf-8' })
    })
  }
  kbdThemeCss ??= readFileSync(fileURLToPath(new URL('../../theme/index.css', import.meta.url)), 'utf8')
  const html =
    `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<style>${kbdThemeCss}\nhtml, body { margin: 0; padding: 0; }</style>` +
    `<script type="importmap">${KBD_IMPORTMAP}</script></head><body>${body}` +
    `<script type="module">import '/__qa_kbd_ui__/index.js'; window.__oasFixtureReady = true</script></body></html>`
  await page.route('**/__oas_kbd_page__', (route) =>
    route.fulfill({ contentType: 'text/html; charset=utf-8', body: html }),
  )
  await page.goto('/__oas_kbd_page__', { waitUntil: 'domcontentloaded' })
  const waitFor = opts.waitFor ?? []
  await page.waitForFunction(
    (tags) => {
      if ((window as unknown as { __oasFixtureReady?: boolean }).__oasFixtureReady !== true) return false
      return tags.every((t) => customElements.get(t) != null)
    },
    waitFor,
    { timeout: 15000 },
  )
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

/** 面板 computed transitionDuration 分段（校验慢过渡变量经 portal forwardVars 穿透生效） */
const panelTransitionDurations = (page: import('@playwright/test').Page, id: string, part: string): Promise<string[]> =>
  page.evaluate(
    ({ id, part }) => {
      const el = window.__ovlRoot(document.getElementById(id))!.querySelector(`[part="${part}"]`) as HTMLElement
      return getComputedStyle(el)
        .transitionDuration.split(',')
        .map((s) => s.trim())
    },
    { id, part },
  )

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
      await openIsolatedPage(page, CMD_BODY, { waitFor: ['oas-command'] })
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
        <oas-tour id="tour" ${portal ? 'append-to="body"' : 'portal="off"'} steps='${TOUR_STEPS}'></oas-tour>
      `
      await openIsolatedPage(page, body, { waitFor: ['oas-tour'] })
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
    await openIsolatedPage(page, KBD_BODY, { withVv: true, waitFor: ['oas-modal', 'oas-drawer'] })
    await up(page, '#m')
    const initialBand = await readBand(page)

    // —— 默认 modal ——
    await page.evaluate(() => document.getElementById('m')!.setAttribute('visible', ''))
    await waitPanelStable(page, 'm', 'dialog')
    const defaultGeom = await page.evaluate(() => {
      const comp = document.getElementById('m')!
      const host = window.__ovlHost(comp) ?? comp
      const root = host.shadowRoot as ShadowRoot
      const dialog = root.querySelector('[part="dialog"]') as HTMLElement
      const close = root.querySelector('[part="close"]') as HTMLElement
      const r = dialog.getBoundingClientRect()
      const cr = close.getBoundingClientRect()
      const hit = document.elementFromPoint(cr.left + cr.width / 2, cr.top + cr.height / 2)
      return {
        top: r.top,
        bottom: r.bottom,
        closeTop: cr.top,
        closeBottom: cr.bottom,
        closeHit: hit === host || host.contains(hit) || hit === comp || comp.contains(hit),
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
          const dialog = window.__ovlRoot(document.getElementById('m'))!.querySelector('[part="dialog"]') as HTMLElement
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
          const dialog = window.__ovlRoot(document.getElementById('m'))!.querySelector('[part="dialog"]') as HTMLElement
          return [dialog.style.top, dialog.style.maxHeight, dialog.style.maxWidth].join('|')
        }),
      )
      .toBe('||')

    // 再次压缩后真实点击关闭钮 → 关闭且内联无残留
    await setVv(page, { offsetTop: 120, height: 380 }, 'scroll')
    await expect
      .poll(() =>
        page.evaluate(() => {
          const dialog = window.__ovlRoot(document.getElementById('m'))!.querySelector('[part="dialog"]') as HTMLElement
          return dialog.style.top !== ''
        }),
      )
      .toBe(true)
    await page.evaluate(() => {
      const close = window.__ovlRoot(document.getElementById('m'))!.querySelector('[part="close"]') as HTMLElement
      close.click()
    })
    await page.waitForFunction(() => !document.getElementById('m')!.hasAttribute('visible'))
    await expect
      .poll(() =>
        page.evaluate(() => {
          const dialog = window.__ovlRoot(document.getElementById('m'))!.querySelector('[part="dialog"]') as HTMLElement
          return [dialog.style.top, dialog.style.maxHeight, dialog.style.maxWidth].join('|')
        }),
      )
      .toBe('||')

    // —— 居中 modal：在可视带内居中 ——
    await page.evaluate(() => document.getElementById('m-centered')!.setAttribute('visible', ''))
    await waitPanelStable(page, 'm-centered', 'dialog')
    const centeredBand = await readBand(page)
    const centeredGeom = await page.evaluate(() => {
      const dialog = window
        .__ovlRoot(document.getElementById('m-centered'))!
        .querySelector('[part="dialog"]') as HTMLElement
      const r = dialog.getBoundingClientRect()
      return { top: r.top, bottom: r.bottom, height: r.height, left: r.left, right: r.right }
    })
    expect(centeredGeom.top).toBeGreaterThanOrEqual(centeredBand.top)
    expect(centeredGeom.bottom).toBeLessThanOrEqual(centeredBand.bottom)
    // 防恒真上界：此处可视带为 [120, 500]（高 380），可用高扣除上下 8px 安全边距为 364px。
    // 旧 height:auto 会把短内容拉伸顶满 364px 上限；height:fit-content 下 200px 内容 + header/footer
    // 自然高为 353~356px（三引擎实测），必须严格小于 364px，否则下方居中偏移断言会随拉伸退化。
    expect(centeredGeom.height, '居中短内容不得拉伸撑满可视带可用高').toBeLessThan(centeredBand.height - 16)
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
          const dialog = window
            .__ovlRoot(document.getElementById('m-fs'))!
            .querySelector('[part="dialog"]') as HTMLElement
          const r = dialog.getBoundingClientRect()
          return Math.abs(r.top - b.top) <= 1 && Math.abs(r.bottom - b.bottom) <= 1
        }, band)
      })
      .toBe(true)
    await page.evaluate(() => document.getElementById('m-fs')!.removeAttribute('visible'))
    await expect
      .poll(() =>
        page.evaluate(() => {
          const dialog = window
            .__ovlRoot(document.getElementById('m-fs'))!
            .querySelector('[part="dialog"]') as HTMLElement
          return [dialog.style.top, dialog.style.left, dialog.style.width, dialog.style.height].join('|')
        }),
      )
      .toBe('|||')

    expect(consoleOf(page), 'console 零告警').toEqual([])
  })

  test('四向 drawer：面板与遮罩落在可视带内、底/侧缘贴带、动态推移贴合、关闭后内联清零', async ({ page }) => {
    await openIsolatedPage(page, KBD_BODY, { withVv: true, waitFor: ['oas-modal', 'oas-drawer'] })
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
                const root = window.__ovlRoot(document.getElementById(did))!
                const panel = root.querySelector('[part="panel"]') as HTMLElement
                const mask = root.querySelector('[part="mask"]') as HTMLElement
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

      // 动态推移 + 改高度：底抽屉验证 scroll 与 height 过渡结束后底缘仍贴带底
      if (placement === 'bottom') {
        await setVv(page, { offsetTop: 200, height: 300 }, 'scroll')
        await expect
          .poll(async () => {
            const nextBand = await readBand(page)
            return page.evaluate((b) => {
              const panel = window
                .__ovlRoot(document.getElementById('d-bottom'))!
                .querySelector('[part="panel"]') as HTMLElement
              const r = panel.getBoundingClientRect()
              return Math.abs(r.bottom - b.bottom) <= 1 && r.top >= b.top - 1
            }, nextBand)
          })
          .toBe(true)
        await setVv(page, { offsetTop: 120, height: 380 }, 'scroll')
        await page.evaluate(() => document.getElementById('d-bottom')!.setAttribute('height', '340'))
        await expect
          .poll(async () => {
            const b = await readBand(page)
            return page.evaluate((band) => {
              const panel = window
                .__ovlRoot(document.getElementById('d-bottom'))!
                .querySelector('[part="panel"]') as HTMLElement
              const r = panel.getBoundingClientRect()
              return Math.abs(r.height - 340) <= 1 && Math.abs(r.bottom - band.bottom) <= 1 && r.top >= band.top - 1
            }, b)
          })
          .toBe(true)
      }

      // 关闭：动画结束后面板与遮罩的夹取内联全部清零（纵向声明 width 归 applyDimension 管，保持 ''）
      await page.evaluate((did) => document.getElementById(did)!.removeAttribute('visible'), id)
      await page.waitForFunction((did) => !document.getElementById(did)!.hasAttribute('visible'), id)
      await expect
        .poll(() =>
          page.evaluate((did) => {
            const root = window.__ovlRoot(document.getElementById(did))!
            const panel = root.querySelector('[part="panel"]') as HTMLElement
            const mask = root.querySelector('[part="mask"]') as HTMLElement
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
          }, id),
        )
        .toBe('|||||||||')
    }

    expect(consoleOf(page), 'console 零告警').toEqual([])
  })

  test('modal：压缩态退出 fullscreen 清 height、拖拽两轴夹在可视带内、窄可视带放开 min-width', async ({ page }) => {
    await openIsolatedPage(
      page,
      `${KBD_BODY}<oas-modal id="m-drag" draggable width="320px" title="可拖拽"><div style="height:180px">拖拽内容</div></oas-modal>`,
      { withVv: true, waitFor: ['oas-modal', 'oas-drawer'] },
    )
    await up(page, '#m-fs')
    await setVv(page, { offsetTop: 120, offsetLeft: 40, width: 720, height: 380 }, 'resize')

    // 退出 fullscreen：height 内联不残留
    await page.evaluate(() => document.getElementById('m-fs')!.setAttribute('visible', ''))
    await waitPanelStable(page, 'm-fs', 'dialog')
    await page.evaluate(() => document.getElementById('m-fs')!.removeAttribute('fullscreen'))
    await setVv(page, { offsetTop: 0, offsetLeft: 0, width: 800, height: 700 }, 'resize')
    await expect
      .poll(() =>
        page.evaluate(() => {
          const d = window.__ovlRoot(document.getElementById('m-fs'))!.querySelector('[part="dialog"]') as HTMLElement
          return [d.style.height, d.style.top, d.style.minWidth].join('|')
        }),
      )
      .toBe('||')
    await page.evaluate(() => document.getElementById('m-fs')!.removeAttribute('visible'))

    // 压缩态真实鼠标拖拽 (+300, +300)：面板完整落在可视带 8px 边距内
    await setVv(page, { offsetTop: 120, offsetLeft: 40, width: 720, height: 380 }, 'resize')
    await page.evaluate(() => document.getElementById('m-drag')!.setAttribute('visible', ''))
    await waitPanelStable(page, 'm-drag', 'dialog')
    const dragBand = await readBand(page)
    const startPt = await page.evaluate(() => {
      const header = window.__ovlRoot(document.getElementById('m-drag'))!.querySelector('.header') as HTMLElement
      const r = header.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    })
    await page.mouse.move(startPt.x, startPt.y)
    await page.mouse.down()
    await page.mouse.move(startPt.x + 300, startPt.y + 300, { steps: 4 })
    await page.mouse.up()
    const dragged = await page.evaluate(() => {
      const d = window.__ovlRoot(document.getElementById('m-drag'))!.querySelector('[part="dialog"]') as HTMLElement
      const r = d.getBoundingClientRect()
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }
    })
    expect(dragged.left).toBeGreaterThanOrEqual(dragBand.left + 8 - 1)
    expect(dragged.right).toBeLessThanOrEqual(dragBand.right - 8 + 1)
    expect(dragged.top).toBeGreaterThanOrEqual(dragBand.top + 8 - 1)
    expect(dragged.bottom).toBeLessThanOrEqual(dragBand.bottom - 8 + 1)
    await page.evaluate(() => document.getElementById('m-drag')!.removeAttribute('visible'))

    // 窄可视带 vv.width=300：默认与 centered 均不越出 [8, 292]
    await setVv(page, { offsetTop: 120, offsetLeft: 0, width: 300, height: 380 }, 'resize')
    const narrowBand = await readBand(page)
    for (const id of ['m', 'm-centered']) {
      await page.evaluate((mid) => document.getElementById(mid)!.setAttribute('visible', ''), id)
      await waitPanelStable(page, id, 'dialog')
      const narrow = await page.evaluate((mid) => {
        const d = window.__ovlRoot(document.getElementById(mid))!.querySelector('[part="dialog"]') as HTMLElement
        const r = d.getBoundingClientRect()
        return { left: r.left, right: r.right }
      }, id)
      expect(narrow.left, `${id} 窄带左缘不溢出`).toBeGreaterThanOrEqual(narrowBand.left + 8 - 1)
      expect(narrow.right, `${id} 窄带右缘不溢出`).toBeLessThanOrEqual(narrowBand.right - 8 + 1)
      await page.evaluate((mid) => document.getElementById(mid)!.removeAttribute('visible'), id)
    }
    expect(consoleOf(page), 'console 零告警').toEqual([])
  })

  test('经典滚动条页面（no-scroll-lock）：vv.width 等于 clientWidth 时不误判收缩，position=top 保持 0px', async ({
    page,
  }) => {
    await openIsolatedPage(
      page,
      `<div style="height:2000px">可滚动长页面</div><oas-modal id="m-top" position="top" no-scroll-lock title="顶贴边"><p>内容</p></oas-modal>`,
      { withVv: true, waitFor: ['oas-modal'] },
    )
    await up(page, '#m-top')
    const widths = await page.evaluate(() => {
      // headless Chromium 默认 --hide-scrollbars 不占宽：显式固定 clientWidth = innerWidth - 15，
      // 精确复现经典纵向滚动条下「vv.width === clientWidth < innerWidth」的读数关系
      const clientW = window.innerWidth - 15
      Object.defineProperty(document.documentElement, 'clientWidth', { configurable: true, value: clientW })
      ;(window as unknown as { __oasVv: VvStub }).__oasVv.set({
        width: clientW,
        height: window.innerHeight,
        offsetLeft: 0,
        offsetTop: 0,
      })
      return { innerW: window.innerWidth, clientW }
    })
    expect(widths.innerW, '经典纵向滚动条占用 innerWidth 与 clientWidth 差值').toBeGreaterThan(widths.clientW)

    await page.evaluate(() => document.getElementById('m-top')!.setAttribute('visible', ''))
    await waitPanelStable(page, 'm-top', 'dialog')
    const topState = await page.evaluate(() => {
      const d = window.__ovlRoot(document.getElementById('m-top'))!.querySelector('[part="dialog"]') as HTMLElement
      return {
        inline: [d.style.top, d.style.left, d.style.maxHeight, d.style.maxWidth].join('|'),
        computedTop: getComputedStyle(d).top,
      }
    })
    expect(topState.inline, '滚动条差不触发任何夹取内联').toBe('|||')
    expect(topState.computedTop, 'position=top 保持 CSS 0px').toBe('0px')
    await page.evaluate(() => document.getElementById('m-top')!.removeAttribute('visible'))
    expect(consoleOf(page), 'console 零告警').toEqual([])
  })

  test('关闭动画期间保留可视带夹取（首帧不跳回布局视口），oas-closed 后内联清零', async ({ page }) => {
    // 固定非减弱动画：关闭中间帧采样依赖非 reduce 过渡（防系统「关闭动画」偏好让过渡瞬完）
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await openIsolatedPage(page, KBD_BODY, { withVv: true, waitFor: ['oas-modal', 'oas-drawer'] })
    await up(page, '#m')
    await setVv(page, { offsetTop: 120, offsetLeft: 40, width: 720, height: 380 }, 'resize')
    const band = await readBand(page)

    for (const [id, part] of [
      ['m', 'dialog'],
      ['d-bottom', 'panel'],
    ] as const) {
      await page.evaluate((cid) => {
        const el = document.getElementById(cid)!
        const w = window as unknown as { __closedIds: string[]; __openedIds: string[] }
        w.__closedIds ??= []
        w.__openedIds ??= []
        el.addEventListener('oas-closed', () => w.__closedIds.push(cid), { once: true })
        el.addEventListener('oas-opened', () => w.__openedIds.push(cid), { once: true })
        // 1000ms 慢关闭过渡：两帧 rAF 延迟 240ms 仍处过渡前段（内联锚点必保留、
        // 底抽屉滑出位移仍小于跳回布局视口底的 layoutJump），默认 180ms 采样窗口过窄
        el.style.setProperty('--oas-transition-base', '1000ms')
        el.setAttribute('visible', '')
      }, id)
      await waitPanelStable(page, id, part)
      // 等打开过渡完整结束（全屏 transform 恒 none，须以 oas-opened 为准，防中途反向淡出提前收尾）
      await page.waitForFunction(
        (cid) => (window as unknown as { __openedIds: string[] }).__openedIds.includes(cid),
        id,
      )
      // 慢过渡穿透校验：宿主变量经 portal forwardVars 写进宿主，面板 computed 真吃到 1s
      // （否则 1000ms 是空设，采样仍落在 180ms 默认窗口）
      expect(await panelTransitionDurations(page, id, part), `${id} 面板 computed transition-duration 含 1s`).toContain(
        '1s',
      )
      const before = await page.evaluate(
        ({ cid, p }) => {
          const el = window.__ovlRoot(document.getElementById(cid))!.querySelector(`[part="${p}"]`) as HTMLElement
          const r = el.getBoundingClientRect()
          return {
            top: r.top,
            bottom: r.bottom,
            height: r.height,
            inlineTop: el.style.top,
            inlineBottom: el.style.bottom,
          }
        },
        { cid: id, p: part },
      )

      await page.evaluate((cid) => document.getElementById(cid)!.removeAttribute('visible'), id)
      // 两帧 rAF 采样关闭过渡首段（1000ms 慢过渡下处于前段）：内联锚点仍在，几何仅随关闭动画平滑移动，
      // 不发生「清内联跳回布局视口」的瞬时锚点跳变（缩放/滑出动画本身的位移不属于跳变）
      const during = await page.evaluate(
        async ({ cid, p }) => {
          await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)))
          const el = window.__ovlRoot(document.getElementById(cid))!.querySelector(`[part="${p}"]`) as HTMLElement
          const r = el.getBoundingClientRect()
          // 剥离关闭滑出 transform 的平移分量，得到未变换布局底缘（transform 不改变布局盒）
          const tf = getComputedStyle(el).transform
          const translateY = tf === 'none' ? 0 : new DOMMatrix(tf).f
          const vvTop = window.visualViewport?.offsetTop ?? 0
          const vvHeight = window.visualViewport?.height ?? window.innerHeight
          return {
            top: r.top,
            bottom: r.bottom,
            inlineTop: el.style.top,
            inlineBottom: el.style.bottom,
            untransformedBottom: r.bottom - translateY,
            bandBottom: vvTop + vvHeight,
            layoutJump: window.innerHeight - vvTop - vvHeight,
          }
        },
        { cid: id, p: part },
      )
      expect(during.inlineTop, `${id} 关闭首段 inline top 锚点保留`).toBe(before.inlineTop)
      expect(during.inlineBottom, `${id} 关闭首段 inline bottom 锚点保留`).toBe(before.inlineBottom)
      if (id === 'd-bottom') {
        const slide = during.bottom - before.bottom
        expect(slide, '底抽屉关闭首段仅随滑出动画下移').toBeGreaterThanOrEqual(-1)
        expect(slide, '底抽屉关闭首段未跳回布局视口底').toBeLessThan(during.layoutJump)
        // 几何不变量直证：未变换锚点底缘仍贴合可视带底（而非跳回布局视口底）
        expect(
          Math.abs(during.untransformedBottom - during.bandBottom),
          '底抽屉未变换锚点底缘仍贴合可视带底',
        ).toBeLessThanOrEqual(1)
      } else {
        expect(Math.abs(during.top - before.top), 'modal 关闭首段仅随缩放动画微移、无锚点跳变').toBeLessThan(
          before.height * 0.1,
        )
      }

      await page.waitForFunction(
        (cid) => (window as unknown as { __closedIds: string[] }).__closedIds.includes(cid),
        id,
      )
      const cleared = await page.evaluate(
        ({ cid, p }) => {
          const el = window.__ovlRoot(document.getElementById(cid))!.querySelector(`[part="${p}"]`) as HTMLElement
          return [el.style.top, el.style.bottom, el.style.maxHeight].join('|')
        },
        { cid: id, p: part },
      )
      expect(cleared, `${id} oas-closed 后夹取内联清零`).toBe('||')
    }
    expect(consoleOf(page), 'console 零告警').toEqual([])
  })

  test('oas-tour 嵌在外层组件 shadow 内：off → on 时焦点停留在 next 按钮不被抢回 .popup', async ({ page }) => {
    await openIsolatedPage(page, `<div id="nest"></div>`, { waitFor: ['oas-tour'] })
    await page.waitForFunction(() => customElements.get('oas-tour') != null)
    await page.evaluate(() => {
      const root = document.getElementById('nest')!.attachShadow({ mode: 'open' })
      root.innerHTML =
        '<oas-tour id="nt" inert-background="off" mode="dialog" steps=\'[{"title":"嵌套对话框"}]\'></oas-tour>'
    })
    await page.waitForFunction(
      () =>
        (
          window.__ovlRoot(document.getElementById('nest'))!.querySelector('#nt') as HTMLElement & {
            shadowRoot: ShadowRoot
          }
        ).shadowRoot != null,
    )
    await page.evaluate(() => {
      const nt = window.__ovlRoot(document.getElementById('nest'))!.querySelector('#nt') as HTMLElement & {
        shadowRoot: ShadowRoot
      }
      nt.setAttribute('open', '')
      ;(nt.shadowRoot.querySelector('[part="next"]') as HTMLElement).focus()
    })
    const before = await page.evaluate(() => {
      const nt = window.__ovlRoot(document.getElementById('nest'))!.querySelector('#nt') as HTMLElement & {
        shadowRoot: ShadowRoot
      }
      return nt.shadowRoot.activeElement?.getAttribute('part')
    })
    expect(before).toBe('next')

    await page.evaluate(() => {
      const nt = window.__ovlRoot(document.getElementById('nest'))!.querySelector('#nt') as HTMLElement
      nt.setAttribute('inert-background', 'on')
    })
    const after = await page.evaluate(() => {
      const nt = window.__ovlRoot(document.getElementById('nest'))!.querySelector('#nt') as HTMLElement & {
        shadowRoot: ShadowRoot
      }
      return nt.shadowRoot.activeElement?.getAttribute('part')
    })
    expect(after, '焦点仍在 next 按钮').toBe('next')
    expect(consoleOf(page), 'console 零告警').toEqual([])
  })

  test('oas-tour 嵌在闭合（mode:closed）shadow 宿主内：off → on 时焦点停留在 next 按钮', async ({ page }) => {
    await openIsolatedPage(page, `<div id="nest-closed"></div>`, { waitFor: ['oas-tour'] })
    await page.waitForFunction(() => customElements.get('oas-tour') != null)
    await page.evaluate(() => {
      const root = document.getElementById('nest-closed')!.attachShadow({ mode: 'closed' })
      root.innerHTML =
        '<oas-tour id="ntc" inert-background="off" mode="dialog" steps=\'[{"title":"闭合嵌套对话框"}]\'></oas-tour>'
      const nt = root.querySelector('#ntc') as HTMLElement & { shadowRoot: ShadowRoot }
      ;(window as unknown as { __closedTour: HTMLElement & { shadowRoot: ShadowRoot } }).__closedTour = nt
      nt.setAttribute('open', '')
      ;(nt.shadowRoot.querySelector('[part="next"]') as HTMLElement).focus()
    })
    const readPart = (): Promise<string | null | undefined> =>
      page.evaluate(() =>
        (
          window as unknown as { __closedTour: HTMLElement & { shadowRoot: ShadowRoot } }
        ).__closedTour.shadowRoot.activeElement?.getAttribute('part'),
      )
    expect(await readPart()).toBe('next')

    await page.evaluate(() => {
      ;(window as unknown as { __closedTour: HTMLElement }).__closedTour.setAttribute('inert-background', 'on')
    })
    expect(await readPart(), '闭合 shadow 内焦点仍在 next 按钮不被抢回 .popup').toBe('next')
    expect(consoleOf(page), 'console 零告警').toEqual([])
  })

  test('全屏 modal 与四向 drawer 关闭首帧几何不跳位/不塌缩，oas-closed 后内联清零', async ({ page }) => {
    // 固定非减弱动画：关闭中间帧采样依赖非 reduce 过渡（防系统「关闭动画」偏好让过渡瞬完）
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await openIsolatedPage(page, KBD_BODY, { withVv: true, waitFor: ['oas-modal', 'oas-drawer'] })
    await up(page, '#m-fs')
    await setVv(page, { offsetTop: 120, offsetLeft: 40, width: 720, height: 380 }, 'resize')

    for (const [id, part] of [
      ['m-fs', 'dialog'],
      ['d-left', 'panel'],
      ['d-right', 'panel'],
      ['d-top', 'panel'],
      ['d-bottom', 'panel'],
    ] as const) {
      await page.evaluate((cid) => {
        const el = document.getElementById(cid)!
        const w = window as unknown as { __closedGeoIds: string[]; __openedGeoIds: string[] }
        w.__closedGeoIds ??= []
        w.__openedGeoIds ??= []
        el.addEventListener('oas-closed', () => w.__closedGeoIds.push(cid), { once: true })
        el.addEventListener('oas-opened', () => w.__openedGeoIds.push(cid), { once: true })
        // 1000ms 慢关闭过渡：两帧 rAF 采样落在过渡前段，防高负载下采样时 oas-closed 已清内联导致几何跳变
        el.style.setProperty('--oas-transition-base', '1000ms')
        el.setAttribute('visible', '')
      }, id)
      await waitPanelStable(page, id, part)
      await page.waitForFunction(
        (cid) => (window as unknown as { __openedGeoIds: string[] }).__openedGeoIds.includes(cid),
        id,
      )
      // 慢过渡穿透校验：面板 computed transition-duration 真吃到 1s
      expect(await panelTransitionDurations(page, id, part), `${id} 面板 computed transition-duration 含 1s`).toContain(
        '1s',
      )
      const before = await page.evaluate(
        ({ cid, p }) => {
          const el = window.__ovlRoot(document.getElementById(cid))!.querySelector(`[part="${p}"]`) as HTMLElement
          const r = el.getBoundingClientRect()
          return { left: r.left, top: r.top, width: r.width, height: r.height }
        },
        { cid: id, p: part },
      )

      await page.evaluate((cid) => document.getElementById(cid)!.removeAttribute('visible'), id)
      const during = await page.evaluate(
        async ({ cid, p }) => {
          await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)))
          const el = window.__ovlRoot(document.getElementById(cid))!.querySelector(`[part="${p}"]`) as HTMLElement
          const r = el.getBoundingClientRect()
          return {
            left: r.left,
            top: r.top,
            width: r.width,
            height: r.height,
            inline: [el.style.left, el.style.top, el.style.width, el.style.height].join('|'),
          }
        },
        { cid: id, p: part },
      )
      // 全屏 modal 仅淡出无位移，四向几何均不跳变；drawer 关闭沿滑出方向平移（属正常动画），
      // 断言其 width/height 在关闭首帧不塌缩
      if (id === 'm-fs') {
        expect(Math.abs(during.left - before.left), '全屏 modal 关闭首帧 left 不跳变').toBeLessThanOrEqual(1)
        expect(Math.abs(during.top - before.top), '全屏 modal 关闭首帧 top 不跳变').toBeLessThanOrEqual(1)
      }
      expect(Math.abs(during.width - before.width), `${id} 关闭首帧 width 不塌缩`).toBeLessThanOrEqual(1)
      expect(Math.abs(during.height - before.height), `${id} 关闭首帧 height 不塌缩`).toBeLessThanOrEqual(1)

      await page.waitForFunction(
        (cid) => (window as unknown as { __closedGeoIds: string[] }).__closedGeoIds.includes(cid),
        id,
      )
      const cleared = await page.evaluate(
        ({ cid, p }) => {
          const el = window.__ovlRoot(document.getElementById(cid))!.querySelector(`[part="${p}"]`) as HTMLElement
          return [
            el.style.left,
            el.style.top,
            el.style.width,
            el.style.height,
            el.style.maxWidth,
            el.style.maxHeight,
          ].join('|')
        },
        { cid: id, p: part },
      )
      expect(cleared, `${id} oas-closed 后几何夹取内联清零`).toBe('|||||')
    }
    expect(consoleOf(page), 'console 零告警').toEqual([])
  })
})
