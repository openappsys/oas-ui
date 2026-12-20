// 浮层进出全屏宿主保持与深焦点恢复回归（modal / drawer，普通 portal 与 top-layer 后端）：
// 1. 真实 Fullscreen API 往返：进入全屏宿主迁入全屏子树、退出全屏迁回 body——全程同一宿主引用
//    （不 destroy + 重建），焦点回到原内层控件
// 2. Firefox 退出全屏事件序确定性仿真：focusin(宿主/body) → fullscreenElement 翻转 → resize →
//    fullscreenchange——resize 触发的 update()/ensurePortal() 不得抢在 retarget 前销毁会话
import { test, expect } from '@playwright/test'
import { fileURLToPath } from 'node:url'
import { isSpecConsoleNoise } from './helpers'

const builtCdn = fileURLToPath(new URL('../dist/cdn.js', import.meta.url))

const THEME_TOKENS = `
:root {
  color-scheme: light;
  --oas-color-primary: #0b6cff;
  --oas-color-text-on-primary: #ffffff;
  --oas-color-text-primary: #18181b;
  --oas-color-text-secondary: #6e6e77;
  --oas-color-border: #e4e4e7;
  --oas-color-border-strong: #d4d4d8;
  --oas-color-bg: #ffffff;
  --oas-color-overlay: rgba(0, 0, 0, 0.5);
  --oas-font-size-sm: 13px;
  --oas-font-size-md: 14px;
  --oas-font-size-lg: 16px;
  --oas-space-1: 4px;
  --oas-space-2: 8px;
  --oas-space-3: 12px;
  --oas-space-4: 16px;
  --oas-radius-sm: 4px;
  --oas-radius-md: 6px;
  --oas-radius-lg: 10px;
  --oas-control-height-md: 32px;
  --oas-transition-base: 180ms;
  --oas-ease-out: cubic-bezier(0.2, 0, 0.2, 1);
  --oas-shadow-lg: 0 4px 8px -2px rgba(0, 0, 0, 0.08), 0 16px 32px -8px rgba(0, 0, 0, 0.16);
  --oas-z-overlay: 1040;
  --oas-z-modal: 1050;
  --oas-focus-ring: 0 0 0 2px color-mix(in srgb, var(--oas-color-primary) 30%, transparent);
}
body { margin: 0; padding: 16px; font-family: sans-serif; }
#stage { padding: 12px; background: var(--oas-color-bg); }
`

const FIXTURE_BODY = `
<div id="stage">
  <button id="enter-fs" type="button">舞台进入全屏</button>
  <oas-modal id="m" title="全屏模态">
    <input id="m-input" type="text" aria-label="模态输入" />
    <button id="m-enter-stage" type="button">模态内进舞台全屏</button>
    <button id="m-enter-self" type="button">模态自身全屏</button>
    <button id="exit-fs" type="button">退出全屏</button>
  </oas-modal>
  <oas-drawer id="d" title="全屏抽屉">
    <input id="d-input" type="text" aria-label="抽屉输入" />
    <button id="d-enter-stage" type="button">抽屉内进舞台全屏</button>
    <button id="d-enter-self" type="button">抽屉自身全屏</button>
    <button id="d-exit-fs" type="button">抽屉退出全屏</button>
  </oas-drawer>
</div>
`

type PortalKind = 'modal' | 'drawer'

async function openFixture(page: import('@playwright/test').Page): Promise<string[]> {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (msg) => {
    if (msg.type() !== 'error' && msg.type() !== 'warning') return
    if (isSpecConsoleNoise(msg.text())) return
    errors.push(`${msg.type()}: ${msg.text()}`)
  })
  await page.route('**/__qa_fs_focus_cdn__/**', (route) =>
    route.fulfill({ path: builtCdn, contentType: 'text/javascript; charset=utf-8' }),
  )
  await page.route('**/__qa_fs_focus_page__', (route) =>
    route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>${THEME_TOKENS}</style></head>
<body>${FIXTURE_BODY}<script type="module">
  import '/__qa_fs_focus_cdn__/cdn.js'
  const stage = document.getElementById('stage')
  const m = document.getElementById('m')
  const d = document.getElementById('d')
  const bind = (id, fn) => document.getElementById(id).addEventListener('click', (e) => {
    e.currentTarget.focus()
    fn()
  })
  bind('enter-fs', () => stage.requestFullscreen().catch(() => {}))
  bind('m-enter-stage', () => stage.requestFullscreen().catch(() => {}))
  bind('m-enter-self', () => m.requestFullscreen().catch(() => {}))
  bind('d-enter-stage', () => stage.requestFullscreen().catch(() => {}))
  bind('d-enter-self', () => d.requestFullscreen().catch(() => {}))
  bind('exit-fs', () => document.exitFullscreen().catch(() => {}))
  bind('d-exit-fs', () => document.exitFullscreen().catch(() => {}))
</script></body></html>`,
    }),
  )
  await page.goto('/__qa_fs_focus_page__')
  await page.waitForFunction(
    () => customElements.get('oas-modal') != null && customElements.get('oas-drawer') != null,
    null,
    { timeout: 15000 },
  )
  return errors
}

async function findHost(page: import('@playwright/test').Page, kind: PortalKind, id: string): Promise<boolean> {
  return page.evaluate(
    ({ compKind, compId }) => {
      const comp = document.getElementById(compId)!
      const inShadow = comp.shadowRoot?.querySelector<HTMLElement>(`.oas-portal-${compKind}`)
      const host =
        inShadow ??
        [...document.querySelectorAll<HTMLElement>(`.oas-portal-${compKind}`)].find(
          (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
        )
      if (!host) return false
      const w = window as unknown as { __hosts?: Record<string, Element> }
      w.__hosts ??= {}
      const prev = w.__hosts[compId]
      if (!prev) {
        w.__hosts[compId] = host
        return true
      }
      return prev === host && host.isConnected
    },
    { compKind: kind, compId: id },
  )
}

async function hostParentInfo(
  page: import('@playwright/test').Page,
  kind: PortalKind,
  id: string,
): Promise<{ inBody: boolean; inStage: boolean; inOwnShadow: boolean; sameRef: boolean }> {
  return page.evaluate(
    ({ compKind, compId }) => {
      const comp = document.getElementById(compId)!
      const inShadow = comp.shadowRoot?.querySelector<HTMLElement>(`.oas-portal-${compKind}`)
      const host =
        inShadow ??
        [...document.querySelectorAll<HTMLElement>(`.oas-portal-${compKind}`)].find(
          (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
        )!
      const w = window as unknown as { __hosts?: Record<string, Element> }
      return {
        inBody: host.parentElement === document.body,
        inStage: host.parentElement?.id === 'stage',
        inOwnShadow: host.parentNode === comp.shadowRoot,
        sameRef: w.__hosts?.[compId] === host,
      }
    },
    { compKind: kind, compId: id },
  )
}

async function deepActiveId(page: import('@playwright/test').Page): Promise<string | null> {
  return page.evaluate(() => {
    let a = document.activeElement as Element | null
    while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement
    return a?.id ?? null
  })
}

async function openOverlay(page: import('@playwright/test').Page, kind: PortalKind, topLayer: boolean): Promise<void> {
  const id = kind === 'modal' ? '#m' : '#d'
  await page.evaluate(
    ({ sel, tl }) => {
      const el = document.querySelector(sel)!
      if (tl) el.setAttribute('top-layer', '')
      el.setAttribute('visible', '')
    },
    { sel: id, tl: topLayer },
  )
  await page.waitForSelector(`.oas-portal-${kind}`, { state: 'attached' })
  await page.waitForFunction(
    (compKind) => {
      const panel = document
        .querySelector(`.oas-portal-${compKind}`)!
        .shadowRoot!.querySelector(compKind === 'modal' ? '[part="dialog"]' : '[part="panel"]')!
      return !panel.getAnimations().some((a) => a.playState === 'running')
    },
    kind,
    { timeout: 5000 },
  )
  expect(await findHost(page, kind, id.slice(1)), '首次记录宿主引用').toBe(true)
}

async function closeOverlay(page: import('@playwright/test').Page, kind: PortalKind): Promise<void> {
  await page.keyboard.press('Escape')
  await page.waitForFunction((compKind) => document.querySelectorAll(`.oas-portal-${compKind}`).length === 0, kind, {
    timeout: 5000,
  })
  await page.evaluate(
    ({ compId }) => {
      const w = window as unknown as { __hosts?: Record<string, Element> }
      if (w.__hosts) delete w.__hosts[compId]
    },
    { compId: kind === 'modal' ? 'm' : 'd' },
  )
}

test('真实全屏往返：modal / drawer（普通 portal 与 top-layer）进出全屏宿主引用不变，退出后焦点回到内层控件', async ({
  page,
  browserName,
}) => {
  const errors = await openFixture(page)
  const supported = await page.evaluate(() => {
    const el = document.getElementById('stage')!
    return typeof el.requestFullscreen === 'function' && typeof document.exitFullscreen === 'function'
  })
  test.skip(!supported, `${browserName} headless 无 Fullscreen API`)

  for (const kind of ['modal', 'drawer'] as const) {
    for (const topLayer of [false, true]) {
      const label = `${kind}${topLayer ? '(top-layer)' : '(portal)'}`
      const enterStage = kind === 'modal' ? '#m-enter-stage' : '#d-enter-stage'
      const enterSelf = kind === 'modal' ? '#m-enter-self' : '#d-enter-self'
      const exitBtn = kind === 'modal' ? '#exit-fs' : '#d-exit-fs'
      const inputId = kind === 'modal' ? 'm-input' : 'd-input'
      const compId = kind === 'modal' ? 'm' : 'd'

      await openOverlay(page, kind, topLayer)
      // 先聚焦内层输入框，再点「进入舞台全屏」（点击处理器会把焦点移到该按钮）
      await page.evaluate(
        ({ compKind, input }) => {
          document.querySelector(`.oas-portal-${compKind}`)!.querySelector<HTMLElement>(`#${input}`)!.focus()
        },
        { compKind: kind, input: inputId },
      )
      expect(await deepActiveId(page)).toBe(inputId)

      // ① 进入外层 stage 全屏 → 退出全屏
      await page.click(enterStage)
      await page.waitForFunction(() => document.fullscreenElement?.id === 'stage', null, { timeout: 5000 })
      await expect.poll(() => hostParentInfo(page, kind, compId)).toMatchObject({ inStage: true, sameRef: true })
      expect(await deepActiveId(page), `${label} 进入全屏后焦点在触发钮`).toBe(enterStage.slice(1))

      await page.click(exitBtn)
      await page.waitForFunction(() => document.fullscreenElement == null, null, { timeout: 5000 })
      await expect
        .poll(() => hostParentInfo(page, kind, compId), { message: `${label} 退出全屏后宿主迁回 body 且引用不变` })
        .toMatchObject({ inBody: true, sameRef: true })
      await expect
        .poll(() => deepActiveId(page), { message: `${label} 退出全屏后焦点回到退出按钮而非裸宿主` })
        .toBe(exitBtn.slice(1))

      // ② 组件自身为 fullscreenElement（宿主挂 owner.shadowRoot）→ 退出全屏
      await page.click(enterSelf)
      await page.waitForFunction((id) => document.fullscreenElement?.id === id, compId, { timeout: 5000 })
      await expect.poll(() => hostParentInfo(page, kind, compId)).toMatchObject({ inOwnShadow: true, sameRef: true })

      await page.click(exitBtn)
      await page.waitForFunction(() => document.fullscreenElement == null, null, { timeout: 5000 })
      await expect
        .poll(() => hostParentInfo(page, kind, compId), {
          message: `${label} fs===owner 退出后宿主迁回 body 且引用不变`,
        })
        .toMatchObject({ inBody: true, sameRef: true })
      await expect.poll(() => deepActiveId(page)).toBe(exitBtn.slice(1))

      await closeOverlay(page, kind)
    }
  }
  expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
})

test('Firefox 事件序仿真（focusin → fullscreenElement 翻转 → resize → fullscreenchange）：进出全屏不重建宿主且恢复深焦点', async ({
  page,
}) => {
  await page.addInitScript(() => {
    let mockFs: Element | null = null
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => mockFs })
    ;(window as unknown as { __setMockFs: (el: Element | null) => void }).__setMockFs = (el) => {
      mockFs = el
    }
  })
  const errors = await openFixture(page)

  for (const kind of ['modal', 'drawer'] as const) {
    for (const topLayer of [false, true]) {
      const compId = kind === 'modal' ? 'm' : 'd'
      const inputId = kind === 'modal' ? 'm-input' : 'd-input'
      const partSel = kind === 'modal' ? '[part="dialog"]' : '[part="panel"]'
      await openOverlay(page, kind, topLayer)

      const result = await page.evaluate(
        async ({ compKind, id, input, part }) => {
          const w = window as unknown as {
            __setMockFs: (el: Element | null) => void
            __hosts?: Record<string, Element>
          }
          const comp = document.getElementById(id)!
          const stage = document.getElementById('stage')!
          const getHost = (): HTMLElement =>
            (comp.shadowRoot?.querySelector<HTMLElement>(`.oas-portal-${compKind}`) ??
              [...document.querySelectorAll<HTMLElement>(`.oas-portal-${compKind}`)].find(
                (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
              ))!
          const deepActive = (): Element | null => {
            let a = document.activeElement
            while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement
            return a
          }
          const host = getHost()
          const inputEl = host.querySelector<HTMLElement>(`#${input}`)!
          inputEl.focus()

          // 进入全屏：fullscreenElement 先翻转，resize 先于 fullscreenchange
          w.__setMockFs(stage)
          window.dispatchEvent(new Event('resize'))
          const sameAfterEnterResize = getHost() === host
          document.dispatchEvent(new Event('fullscreenchange'))
          const inStage = host.parentElement === stage

          // 退出全屏（Firefox 实测序）：引擎 focusing steps 把焦点移交宿主/文档 → fullscreenElement
          // 已翻转 → resize（含 visualViewport resize 与组件 update）→ 最后才派发 fullscreenchange
          inputEl.focus()
          const engineTarget =
            compKind === 'modal' || compKind === 'drawer'
              ? host.tagName === 'DIALOG'
                ? host
                : document.body
              : document.body
          if (engineTarget instanceof HTMLElement) {
            if (engineTarget === document.body) document.body.focus()
            else {
              engineTarget.setAttribute('tabindex', '-1')
              engineTarget.focus()
            }
            engineTarget.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: true }))
          }
          w.__setMockFs(null)
          window.dispatchEvent(new Event('resize'))
          window.visualViewport?.dispatchEvent(new Event('resize'))
          ;(comp as HTMLElement & { requestUpdate: () => void }).requestUpdate()
          const sameDuringRace = getHost() === host && host.isConnected
          const parentBeforeChange = host.parentNode === stage

          document.dispatchEvent(new Event('fullscreenchange'))
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
          return {
            sameAfterEnterResize,
            inStage,
            sameDuringRace,
            parentBeforeChange,
            sameAfterExit: getHost() === host,
            backInBody: host.parentElement === document.body,
            activeId: deepActive()?.id ?? null,
            activeTag: deepActive()?.tagName ?? null,
            dialogOpen: host.tagName === 'DIALOG' ? (host as HTMLDialogElement).open : null,
            panelStillInHost: host.shadowRoot?.querySelector(part) != null,
          }
        },
        { compKind: kind, id: compId, input: inputId, part: partSel },
      )

      expect(result, `${kind} topLayer=${topLayer}`).toMatchObject({
        sameAfterEnterResize: true,
        inStage: true,
        sameDuringRace: true,
        parentBeforeChange: true,
        sameAfterExit: true,
        backInBody: true,
        activeId: inputId,
        panelStillInHost: true,
      })
      await closeOverlay(page, kind)
    }
  }
  expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
})
