// 显式 prefers-reduced-motion: reduce 回归（modal / drawer）：
// 1. reduce 下打开态 [data-open] 与关闭态 computed transition-duration 均降为 0（drawer 为 0s，
//    modal 与主题层一致的 0.01ms 瞬时档），无运行中的过渡动画
// 2. Esc / 按钮关闭：oas-closed 恰好一次、portal 宿主清零、焦点归还触发器
// 3. 对照 no-preference：开/关过渡真实存在（180ms），关闭动画播完再回收宿主并归还焦点
import { test, expect } from '@playwright/test'
import { fileURLToPath } from 'node:url'
import { isSpecConsoleNoise } from './helpers'

const builtCdn = fileURLToPath(new URL('../dist/cdn.js', import.meta.url))

interface OverlayEventEntry {
  type: string
  hosts: number
}

interface OverlayEventLog {
  modal: OverlayEventEntry[]
  drawer: OverlayEventEntry[]
}

/** 内联主题 token（:root 语义变量；不引入全局 * 规则，确保检验组件 shadow 自身的 reduce 分支） */
const THEME_TOKENS = `
:root {
  color-scheme: light;
  --oas-color-primary: #0b6cff;
  --oas-color-success: #16a34a;
  --oas-color-warning: #d97706;
  --oas-color-danger: #dc2626;
  --oas-color-text-on-primary: #ffffff;
  --oas-color-text-primary: #18181b;
  --oas-color-text-secondary: #6e6e77;
  --oas-color-text-disabled: #a1a1aa;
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
  --oas-transition-fast: 120ms;
  --oas-transition-base: 180ms;
  --oas-ease-out: cubic-bezier(0.2, 0, 0.2, 1);
  --oas-ease-in-out: cubic-bezier(0.4, 0, 0.2, 1);
  --oas-shadow-lg: 0 4px 8px -2px rgba(0, 0, 0, 0.08), 0 16px 32px -8px rgba(0, 0, 0, 0.16);
  --oas-z-overlay: 1040;
  --oas-z-modal: 1050;
  --oas-focus-ring: 0 0 0 2px color-mix(in srgb, var(--oas-color-primary) 30%, transparent);
}
body { margin: 0; padding: 16px; font-family: sans-serif; }
`

const FIXTURE_BODY = `
<button id="open-modal" type="button">打开模态</button>
<button id="open-drawer" type="button">打开抽屉</button>
<oas-modal id="m" title="减少动效模态">
  <p>模态正文</p>
  <input id="m-input" type="text" aria-label="模态输入" />
</oas-modal>
<oas-drawer id="d" title="减少动效抽屉">
  <p>抽屉正文</p>
  <input id="d-input" type="text" aria-label="抽屉输入" />
</oas-drawer>
`

async function openFixture(page: import('@playwright/test').Page): Promise<string[]> {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (msg) => {
    if (msg.type() !== 'error' && msg.type() !== 'warning') return
    if (isSpecConsoleNoise(msg.text())) return
    errors.push(`${msg.type()}: ${msg.text()}`)
  })
  await page.route('**/__qa_reduce_cdn__/**', (route) =>
    route.fulfill({ path: builtCdn, contentType: 'text/javascript; charset=utf-8' }),
  )
  await page.route('**/__qa_reduce_page__', (route) =>
    route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>${THEME_TOKENS}</style></head>
<body>${FIXTURE_BODY}<script type="module">
  import '/__qa_reduce_cdn__/cdn.js'
  const w = window
  w.__events = { modal: [], drawer: [] }
  for (const [key, id] of [['modal', '#m'], ['drawer', '#d']]) {
    const el = document.querySelector(id)
    for (const type of ['oas-open', 'oas-opened', 'oas-close', 'oas-closed']) {
      el.addEventListener(type, () => {
        const comp = key === 'modal' ? 'modal' : 'drawer'
        w.__events[key].push({
          type,
          hosts: document.querySelectorAll('.oas-portal-' + comp).length,
        })
      })
    }
  }
  document.querySelector('#open-modal').addEventListener('click', () => {
    document.querySelector('#m').setAttribute('visible', '')
  })
  document.querySelector('#open-drawer').addEventListener('click', () => {
    document.querySelector('#d').setAttribute('visible', '')
  })
</script></body></html>`,
    }),
  )
  await page.goto('/__qa_reduce_page__')
  await page.waitForFunction(
    () => customElements.get('oas-modal') != null && customElements.get('oas-drawer') != null,
    null,
    { timeout: 15000 },
  )
  return errors
}

/** 解析 CSS transition-duration 列表（兼容 Chromium 把 0.01ms 序列化为 1e-05s） */
function maxDurationMs(raw: string): number {
  if (!raw.trim()) return 0
  let max = 0
  for (const part of raw.split(',')) {
    const p = part.trim()
    const n = Number.parseFloat(p)
    if (!Number.isFinite(n)) return Number.POSITIVE_INFINITY
    const ms = p.endsWith('ms') ? n : n * 1000
    if (ms > max) max = ms
  }
  return max
}

async function readPanelMotion(
  page: import('@playwright/test').Page,
  kind: 'modal' | 'drawer',
): Promise<{
  hostCount: number
  open: boolean
  panelDurations: string
  maskDurations: string
  runningTransitions: number
}> {
  return page.evaluate((compKind) => {
    const part = compKind === 'modal' ? '[part="dialog"]' : '[part="panel"]'
    const host = document.querySelector<HTMLElement>(`.oas-portal-${compKind}`)
    const root = host?.shadowRoot ?? document.querySelector(`oas-${compKind}`)!.shadowRoot!
    const panel = root.querySelector<HTMLElement>(part)!
    const mask = root.querySelector<HTMLElement>('[part="mask"]')!
    const running = panel
      .getAnimations()
      .filter((a) => a.playState === 'running' && (a as CSSTransition).transitionProperty !== 'visibility').length
    return {
      hostCount: document.querySelectorAll(`.oas-portal-${compKind}`).length,
      open: panel.hasAttribute('data-open'),
      panelDurations: getComputedStyle(panel).transitionDuration,
      maskDurations: getComputedStyle(mask).transitionDuration,
      runningTransitions: running,
    }
  }, kind)
}

/** 真实指针点击触发器：WebKit 鼠标点按钮会把已有焦点退回 body，down 后 up 前恢复焦点以保证三引擎 opener 一致 */
async function clickOpener(
  page: import('@playwright/test').Page,
  selector: '#open-modal' | '#open-drawer',
): Promise<void> {
  const pt = await page.evaluate((sel) => {
    const r = document.querySelector(sel)!.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  }, selector)
  await page.mouse.move(pt.x, pt.y)
  await page.mouse.down()
  await page.evaluate((sel) => document.querySelector<HTMLElement>(sel)!.focus(), selector)
  await page.mouse.up()
}

async function waitHostGone(page: import('@playwright/test').Page, kind: 'modal' | 'drawer'): Promise<void> {
  await page.waitForFunction((compKind) => document.querySelectorAll(`.oas-portal-${compKind}`).length === 0, kind, {
    timeout: 5000,
  })
}

async function deepActiveId(page: import('@playwright/test').Page): Promise<string | null> {
  return page.evaluate(() => {
    let a = document.activeElement as Element | null
    while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement
    return a?.id ?? null
  })
}

test('reducedMotion=reduce：modal 打开/关闭无过渡，Esc 与取消按钮关闭均单次 oas-closed、宿主清零、焦点归还', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const errors = await openFixture(page)

  // 关闭态（未打开）：原位 mask/dialog 无过渡
  const initial = await readPanelMotion(page, 'modal')
  expect(initial.hostCount).toBe(0)
  expect(maxDurationMs(initial.panelDurations)).toBeLessThanOrEqual(0.01)
  expect(maxDurationMs(initial.maskDurations)).toBeLessThanOrEqual(0.01)

  // ① Esc 关闭
  await clickOpener(page, '#open-modal')
  await page.waitForSelector('.oas-portal-modal', { state: 'attached' })
  const opened = await readPanelMotion(page, 'modal')
  expect(opened.open).toBe(true)
  expect(
    maxDurationMs(opened.panelDurations),
    `reduce 打开态过渡应为 0（实测 ${opened.panelDurations}）`,
  ).toBeLessThanOrEqual(0.01)
  expect(maxDurationMs(opened.maskDurations)).toBeLessThanOrEqual(0.01)
  expect(opened.runningTransitions, 'reduce 下无运行中的过渡动画').toBe(0)
  // 等打开兜底回调（60ms）派发 oas-opened 再关闭（开动画中关闭按契约不补发 opened）
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { __events: OverlayEventLog }).__events.modal.map((e) => e.type)),
    )
    .toContain('oas-opened')

  await page.keyboard.press('Escape')
  await waitHostGone(page, 'modal')
  let events = await page.evaluate(() => (window as unknown as { __events: OverlayEventLog }).__events.modal)
  expect(events.map((e) => e.type)).toEqual(['oas-open', 'oas-opened', 'oas-close', 'oas-closed'])
  expect(events.find((e) => e.type === 'oas-close')?.hosts, 'oas-close 时宿主仍在（关闭链完整）').toBe(1)
  await expect.poll(() => deepActiveId(page)).toBe('open-modal')

  // ② 取消按钮关闭
  await page.evaluate(() => {
    ;(window as unknown as { __events: { modal: unknown[] } }).__events.modal.length = 0
  })
  await clickOpener(page, '#open-modal')
  await page.waitForSelector('.oas-portal-modal', { state: 'attached' })
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { __events: OverlayEventLog }).__events.modal.map((e) => e.type)),
    )
    .toContain('oas-opened')
  await page.evaluate(() => {
    document.querySelector('.oas-portal-modal')!.shadowRoot!.querySelector<HTMLElement>('[part="cancel"]')!.click()
  })
  await waitHostGone(page, 'modal')
  events = await page.evaluate(() => (window as unknown as { __events: OverlayEventLog }).__events.modal)
  expect(events.map((e) => e.type)).toEqual(['oas-open', 'oas-opened', 'oas-close', 'oas-closed'])
  await expect.poll(() => deepActiveId(page)).toBe('open-modal')
  expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
})

test('reducedMotion=reduce：drawer 开态 [data-open] 与关态 computed transition-duration 均为 0s，关闭单次回收并归还焦点', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const errors = await openFixture(page)

  const initial = await readPanelMotion(page, 'drawer')
  expect(initial.hostCount).toBe(0)
  expect(initial.panelDurations, 'drawer 关闭态 transition-duration 为 0s').toBe('0s')
  expect(initial.maskDurations).toBe('0s')

  // ① Esc 关闭（回归点：旧实现 .mask[data-open]/.panel[data-open] 特异性压过媒体查询，开态仍 0.18s）
  await clickOpener(page, '#open-drawer')
  await page.waitForSelector('.oas-portal-drawer', { state: 'attached' })
  const opened = await readPanelMotion(page, 'drawer')
  expect(opened.open).toBe(true)
  expect(opened.panelDurations, `drawer 打开态 transition-duration 必须为 0s（实测 ${opened.panelDurations}）`).toBe(
    '0s',
  )
  expect(opened.maskDurations, `drawer 遮罩打开态 transition-duration 必须为 0s（实测 ${opened.maskDurations}）`).toBe(
    '0s',
  )
  expect(opened.runningTransitions).toBe(0)
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { __events: OverlayEventLog }).__events.drawer.map((e) => e.type)),
    )
    .toContain('oas-opened')

  await page.keyboard.press('Escape')
  await waitHostGone(page, 'drawer')
  let events = await page.evaluate(() => (window as unknown as { __events: OverlayEventLog }).__events.drawer)
  expect(events.map((e) => e.type)).toEqual(['oas-open', 'oas-opened', 'oas-close', 'oas-closed'])
  await expect.poll(() => deepActiveId(page)).toBe('open-drawer')

  // ② ✕ 按钮关闭
  await page.evaluate(() => {
    ;(window as unknown as { __events: { drawer: unknown[] } }).__events.drawer.length = 0
  })
  await clickOpener(page, '#open-drawer')
  await page.waitForSelector('.oas-portal-drawer', { state: 'attached' })
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { __events: OverlayEventLog }).__events.drawer.map((e) => e.type)),
    )
    .toContain('oas-opened')
  await page.evaluate(() => {
    document.querySelector('.oas-portal-drawer')!.shadowRoot!.querySelector<HTMLElement>('[part="close"]')!.click()
  })
  await waitHostGone(page, 'drawer')
  events = await page.evaluate(() => (window as unknown as { __events: OverlayEventLog }).__events.drawer)
  expect(events.map((e) => e.type)).toEqual(['oas-open', 'oas-opened', 'oas-close', 'oas-closed'])
  await expect.poll(() => deepActiveId(page)).toBe('open-drawer')
  expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
})

test('reducedMotion=reduce：top-layer 后端下 modal / drawer 同样即时开合、单次 closed、焦点归还', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const errors = await openFixture(page)
  await page.evaluate(() => {
    document.querySelector('#m')!.setAttribute('top-layer', '')
    document.querySelector('#d')!.setAttribute('top-layer', '')
  })

  await clickOpener(page, '#open-modal')
  await page.waitForSelector('dialog.oas-portal-modal', { state: 'attached' })
  expect(maxDurationMs((await readPanelMotion(page, 'modal')).panelDurations)).toBeLessThanOrEqual(0.01)
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { __events: OverlayEventLog }).__events.modal.map((e) => e.type)),
    )
    .toContain('oas-opened')
  await page.keyboard.press('Escape')
  await waitHostGone(page, 'modal')
  await expect.poll(() => deepActiveId(page)).toBe('open-modal')

  await clickOpener(page, '#open-drawer')
  await page.waitForSelector('dialog.oas-portal-drawer', { state: 'attached' })
  expect((await readPanelMotion(page, 'drawer')).panelDurations).toBe('0s')
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { __events: OverlayEventLog }).__events.drawer.map((e) => e.type)),
    )
    .toContain('oas-opened')
  await page.keyboard.press('Escape')
  await waitHostGone(page, 'drawer')
  await expect.poll(() => deepActiveId(page)).toBe('open-drawer')

  const counts = await page.evaluate(() => {
    const ev = (window as unknown as { __events: OverlayEventLog }).__events
    return {
      modalClosed: ev.modal.filter((e) => e.type === 'oas-closed').length,
      drawerClosed: ev.drawer.filter((e) => e.type === 'oas-closed').length,
    }
  })
  expect(counts).toEqual({ modalClosed: 1, drawerClosed: 1 })
  expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
})

test('对照 reducedMotion=no-preference：modal / drawer 开/关过渡真实存在（180ms），动画播完再回收宿主', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  const errors = await openFixture(page)

  for (const kind of ['modal', 'drawer'] as const) {
    await clickOpener(page, kind === 'modal' ? '#open-modal' : '#open-drawer')
    await page.waitForSelector(`.oas-portal-${kind}`, { state: 'attached' })
    const opened = await readPanelMotion(page, kind)
    expect(maxDurationMs(opened.panelDurations), `${kind} no-preference 打开态有过渡`).toBeGreaterThanOrEqual(180)
    expect(maxDurationMs(opened.maskDurations)).toBeGreaterThanOrEqual(180)

    // 等打开过渡播完再关闭，确保读到稳定的关闭过渡起点
    await page.waitForFunction(
      (compKind) => {
        const part = compKind === 'modal' ? '[part="dialog"]' : '[part="panel"]'
        const panel = document.querySelector(`.oas-portal-${compKind}`)!.shadowRoot!.querySelector(part)!
        return !panel.getAnimations().some((a) => a.playState === 'running')
      },
      kind,
      { timeout: 5000 },
    )
    await expect
      .poll(() =>
        page.evaluate(
          (compKind) => (window as unknown as { __events: OverlayEventLog }).__events[compKind]!.map((e) => e.type),
          kind,
        ),
      )
      .toContain('oas-opened')
    await page.keyboard.press('Escape')
    await page.waitForFunction(
      (compKind) => !document.querySelector(`oas-${compKind}`)!.hasAttribute('visible'),
      kind,
      { timeout: 5000 },
    )
    const closing = await readPanelMotion(page, kind)
    expect(closing.hostCount, `${kind} 关闭过渡期间宿主保留`).toBe(1)
    expect(maxDurationMs(closing.panelDurations), `${kind} 关闭态仍保留过渡时长以播滑出/淡出`).toBeGreaterThanOrEqual(
      180,
    )
    await waitHostGone(page, kind)
    await expect.poll(() => deepActiveId(page)).toBe(kind === 'modal' ? 'open-modal' : 'open-drawer')
  }

  const events = await page.evaluate(() => (window as unknown as { __events: OverlayEventLog }).__events)
  for (const kind of ['modal', 'drawer'] as const) {
    expect(events[kind].map((e) => e.type)).toEqual(['oas-open', 'oas-opened', 'oas-close', 'oas-closed'])
    expect(
      events[kind].find((e) => e.type === 'oas-closed')?.hosts,
      'oas-closed 在关闭动画播完后派发（随后同步回收宿主）',
    ).toBe(1)
    expect(await page.locator(`.oas-portal-${kind}`).count(), 'oas-closed 返回后宿主已清零').toBe(0)
  }
  expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
})
