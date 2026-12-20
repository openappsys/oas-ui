// 回归：bottom-sheet / share-sheet 软键盘收紧上限的声明值解析（shared/sheet-max-height）。
//
// 真实三引擎（chromium / firefox / webkit）独立 fixture 页：
// - `--oas-*-max-height: 50%`：computed 保留 % 的引擎按布局视口折算，不回退 80%/85% 放大；
// - `--oas-*-max-height: none`：无声明上限，只按可见带收紧，不落回比例猜测值把面板夹小；
// - `--oas-*-max-height: calc(50% - 50px)` / `clamp(...)`：同 shadow 瞬时探针借浏览器原生求值，
//   测完即删；部分收起再回弹时不把上一轮收紧内联误当声明值。
//
// fixture 正文含中文，content-type 显式声明 charset=utf-8（避免 Firefox 按 latin1 解码记 console error）。

import { fileURLToPath } from 'node:url'
import { test, expect, type Page } from '@playwright/test'
import { gotoFixture } from './helpers'

const builtSheetMaxHeight = fileURLToPath(new URL('../dist/shared/sheet-max-height.js', import.meta.url))
const builtSsrRuntime = fileURLToPath(new URL('../dist/shared/ssr-runtime.js', import.meta.url))

/** 与组件 KEYBOARD_SAFE_MARGIN 对齐：可见视口上下各留 8px */
const SAFE_MARGIN = 8
const CHANNELS_16 = JSON.stringify(Array.from({ length: 16 }, (_, i) => ({ key: `c${i}`, name: `渠道${i + 1}` })))

type SheetComponent = 'bottom-sheet' | 'share-sheet'
type ConsolePage = Page & { __oasConsole: string[] }
type VvHandle = { set: (patch: Record<string, number>) => void; fire: (type?: string) => void }

interface PanelSnapshot {
  inline: string
  computed: number
  height: number
  top: number
  background: string
  probes: number
  borderTopWidth: string
  zeroCap: boolean
}

const VV_INIT = `
  const listeners = new Map()
  const viewport = {
    width: window.innerWidth, height: window.innerHeight, offsetLeft: 0, offsetTop: 0, scale: 1,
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
    fire(type = 'resize') {
      for (const fn of listeners.get(type) ?? []) fn(new Event(type))
    },
  }
`

test.beforeEach(async ({ page }) => {
  const p = page as ConsolePage
  p.__oasConsole = []
  page.on('console', (msg) => {
    if (msg.type() !== 'error' && msg.type() !== 'warning') return
    p.__oasConsole.push(`${msg.type()}: ${msg.text()}`)
  })
})

const consoleOf = (page: Page): string[] => (page as ConsolePage).__oasConsole

async function openFixture(page: Page): Promise<void> {
  await page.addInitScript(VV_INIT)
  // 探针契约用例直接动态 import 共享模块（相对依赖 ./ssr-runtime.js 同前缀命中）
  await page.route('**/__qa_sheet_cap_mod__/sheet-max-height.js', (route) =>
    route.fulfill({ path: builtSheetMaxHeight, contentType: 'text/javascript' }),
  )
  await page.route('**/__qa_sheet_cap_mod__/ssr-runtime.js', (route) =>
    route.fulfill({ path: builtSsrRuntime, contentType: 'text/javascript' }),
  )
  await gotoFixture(page, { waitFor: ['oas-bottom-sheet', 'oas-share-sheet'] })
}

const setViewport = (page: Page, patch: Record<string, number>, type = 'resize'): Promise<void> =>
  page.evaluate(
    ({ patch, type }) => {
      const vv = (window as unknown as { __oasVv: VvHandle }).__oasVv
      vv.set(patch)
      vv.fire(type)
    },
    { patch, type },
  )

async function mountSheet(
  page: Page,
  options: {
    component: SheetComponent
    id: string
    cap: string
    dark?: boolean
    portalOff?: boolean
    containerId?: string
  },
): Promise<void> {
  const { component, id, cap, dark = false, portalOff = false, containerId } = options
  await page.evaluate(
    ({ component, id, cap, dark, portalOff, containerId, channels }) => {
      // 同组件前序用例先关闭移除，避免多 portal 宿主并存
      for (const old of document.querySelectorAll(`oas-${component}`)) old.remove()
      document.documentElement.classList.toggle('dark', dark)
      const el = document.createElement(`oas-${component}`)
      el.id = id
      el.style.setProperty(`--oas-${component}-max-height`, cap)
      if (portalOff) el.setAttribute('portal', 'off')
      if (component === 'share-sheet') {
        el.setAttribute('channels', channels)
      } else {
        el.innerHTML = '<div style="height:900px">表单内容</div>'
      }
      el.addEventListener('oas-close', () => el.removeAttribute('open'))
      el.setAttribute('open', '')
      const container = (containerId && document.getElementById(containerId)) || document.body
      container.appendChild(el)
    },
    { component, id, cap, dark, portalOff, containerId, channels: CHANNELS_16 },
  )
  await page.waitForFunction(
    ({ id, component }) => {
      const host = document.getElementById(id) as (HTMLElement & { __overlayPortalOwner?: HTMLElement }) | null
      if (!host?.hasAttribute('open')) return false
      const portal = [
        ...document.querySelectorAll<HTMLElement & { __overlayPortalOwner?: HTMLElement }>(`.oas-portal-${component}`),
      ].find((h) => h.__overlayPortalOwner === host)
      const root = portal?.shadowRoot ?? host.shadowRoot
      return root?.querySelector('.sheet, [part="sheet"]') != null
    },
    { id, component },
  )
}

async function readPanel(page: Page, id: string, component: SheetComponent): Promise<PanelSnapshot> {
  return page.evaluate(
    ({ id, component }) => {
      const host = document.getElementById(id) as (HTMLElement & { __overlayPortalOwner?: HTMLElement }) | null
      const portal = [
        ...document.querySelectorAll<HTMLElement & { __overlayPortalOwner?: HTMLElement }>(`.oas-portal-${component}`),
      ].find((h) => h.__overlayPortalOwner === host)
      const root = portal?.shadowRoot ?? host?.shadowRoot ?? null
      const sheet = root?.querySelector<HTMLElement>('.sheet, [part="sheet"]') ?? null
      if (!root || !sheet) {
        return {
          inline: 'pending',
          computed: Number.NaN,
          height: 0,
          top: 0,
          background: '',
          probes: -1,
          borderTopWidth: '',
          zeroCap: false,
        }
      }
      const rect = sheet.getBoundingClientRect()
      return {
        inline: sheet.style.maxHeight,
        computed: Number.parseFloat(getComputedStyle(sheet).maxHeight),
        height: rect.height,
        top: rect.top,
        background: getComputedStyle(sheet).backgroundColor,
        probes: root.querySelectorAll('[data-oas-sheet-probe]').length,
        borderTopWidth: getComputedStyle(sheet).borderTopWidth,
        zeroCap: sheet.hasAttribute('data-zero-cap'),
      }
    },
    { id, component },
  )
}

const CAP_CASES: Array<{ label: string; cap: string; declared: (vh: number) => number | null }> = [
  { label: '50%', cap: '50%', declared: (vh) => Math.round(vh * 0.5) },
  { label: 'none', cap: 'none', declared: () => null },
  { label: 'calc(50% - 50px)', cap: 'calc(50% - 50px)', declared: (vh) => Math.round(vh * 0.5 - 50) },
]

for (const component of ['bottom-sheet', 'share-sheet'] as const) {
  test.describe(`${component} 声明上限解析`, () => {
    test.use({ viewport: { width: 390, height: 800 } })

    test('50% / none / calc(50% - 50px)：键盘收紧取 min(声明值, 可见带-16)，部分回弹不卡死、收起清内联', async ({
      page,
    }) => {
      await openFixture(page)
      const vh = await page.evaluate(() => window.innerHeight)
      const bandTop = 120
      const bandHeight = vh - 320 // 内插 320 ≥ 120 判为键盘可见
      const limit = bandHeight - SAFE_MARGIN * 2
      const smallBand = vh - 500
      const smallLimit = smallBand - SAFE_MARGIN * 2

      for (const item of CAP_CASES) {
        const id = `${component}-${item.label.replace(/[^a-z0-9]/gi, '')}`
        await mountSheet(page, { component, id, cap: item.cap })
        const before = await readPanel(page, id, component)
        expect(before.inline, `${item.label} 无键盘时不写内联`).toBe('')

        const declared = item.declared(vh)
        const expectedPx = Math.round(declared == null ? limit : Math.min(declared, limit))

        await setViewport(page, { offsetTop: bandTop, height: bandHeight })
        await expect
          .poll(async () => (await readPanel(page, id, component)).inline, {
            message: `${item.label} 键盘态上限应为 min(声明值, ${limit})`,
          })
          .toBe(`${expectedPx}px`)

        const capped = await readPanel(page, id, component)
        expect(Math.abs(capped.computed - expectedPx), `${item.label} computed 上限`).toBeLessThanOrEqual(1)
        expect(capped.height, `${item.label} 面板实测高度不超限`).toBeLessThanOrEqual(expectedPx + 1)
        expect(capped.top, `${item.label} 面板顶（把手/头部）在可视带内`).toBeGreaterThanOrEqual(bandTop)
        expect(capped.probes, `${item.label} 探针用完即删`).toBe(0)

        // 键盘继续撑高：上限进一步收紧到 smallLimit
        await setViewport(page, { offsetTop: bandTop, height: smallBand }, 'scroll')
        await expect.poll(async () => (await readPanel(page, id, component)).inline).toBe(`${smallLimit}px`)

        // 键盘部分收起：回弹到声明上限与可见带的较小者（不得卡在 smallLimit）
        await setViewport(page, { offsetTop: bandTop, height: bandHeight }, 'scroll')
        await expect.poll(async () => (await readPanel(page, id, component)).inline).toBe(`${expectedPx}px`)

        // 键盘收起：恢复清内联回到 CSS 规则
        await setViewport(page, { offsetTop: 0, height: vh })
        await expect.poll(async () => (await readPanel(page, id, component)).inline).toBe('')
      }
      expect(consoleOf(page), 'console 零告警').toEqual([])
    })

    test('clamp(200px, 60%, 500px)：浏览器原生求值 60% 视口高，不放大也不回退比例猜测值', async ({ page }) => {
      await openFixture(page)
      const vh = await page.evaluate(() => window.innerHeight)
      const id = `${component}-clamp`
      await mountSheet(page, { component, id, cap: 'clamp(200px, 60%, 500px)' })

      // 内插 120 触发键盘感知：可见带 = vh - 120，limit = vh - 136（大于 60% 视口高，不应把 60% 放大）
      const bandHeight = vh - 120
      const limit = bandHeight - SAFE_MARGIN * 2
      const expectedPx = Math.round(Math.min(Math.max(200, Math.min(vh * 0.6, 500)), limit))
      await setViewport(page, { offsetTop: 0, height: bandHeight })
      await expect.poll(async () => (await readPanel(page, id, component)).inline).toBe(`${expectedPx}px`)

      const snap = await readPanel(page, id, component)
      expect(snap.probes).toBe(0)
      await setViewport(page, { offsetTop: 0, height: vh })
      await expect.poll(async () => (await readPanel(page, id, component)).inline).toBe('')
      expect(consoleOf(page), 'console 零告警').toEqual([])
    })

    test('transform: scale(0.8) 舞台 + portal="off"：% 按真实包含块求值，calc 回写布局 px 不被二次缩放', async ({
      page,
    }) => {
      const vh = 1000
      const scale = 0.8
      const stageHeight = 500
      await page.setViewportSize({ width: 800, height: vh })
      await openFixture(page)
      const bandTop = 120
      const bandHeight = 480 // 内插 400 ≥ 120；可见带 limit = 464 > 舞台内声明上限
      const limit = bandHeight - SAFE_MARGIN * 2

      await page.evaluate(
        ({ stageHeight, scale }) => {
          document.getElementById('scaled-stage')?.remove()
          const stage = document.createElement('div')
          stage.id = 'scaled-stage'
          stage.style.cssText = `width: 600px; height: ${stageHeight}px; transform: scale(${scale}); transform-origin: top left; position: relative;`
          document.body.appendChild(stage)
        },
        { stageHeight, scale },
      )

      const cases = [
        // transform 祖先即 fixed 包含块（高 500）：50% = 250（而非视口 1000 的 500）
        { label: 'pct', cap: '50%', declared: stageHeight * 0.5 },
        // 布局上限 199.5 → 内联 200px（视觉高 160）；若误读缩放后 rect 159.6 会回写成 160px 再被缩一次
        { label: 'calc-frac', cap: 'calc(50% - 50.5px)', declared: stageHeight * 0.5 - 50.5 },
      ]
      for (const item of cases) {
        const id = `${component}-scaled-${item.label}`
        await mountSheet(page, { component, id, cap: item.cap, portalOff: true, containerId: 'scaled-stage' })
        const expectedPx = Math.round(Math.min(item.declared, limit))

        await setViewport(page, { offsetTop: bandTop, height: bandHeight })
        await expect.poll(async () => (await readPanel(page, id, component)).inline).toBe(`${expectedPx}px`)

        const snap = await readPanel(page, id, component)
        expect(Math.abs(snap.computed - expectedPx), `${item.cap} 内联回写保持布局 px`).toBeLessThanOrEqual(1)
        expect(Math.abs(snap.height - expectedPx * scale), `${item.cap} 视觉高度只经舞台缩放一次`).toBeLessThanOrEqual(
          1,
        )
        expect(snap.probes).toBe(0)

        await setViewport(page, { offsetTop: 0, height: vh })
        await expect.poll(async () => (await readPanel(page, id, component)).inline).toBe('')
      }
      expect(consoleOf(page), 'console 零告警').toEqual([])
    })

    test('0px / min(0px, 50%) / 小包含块 calc(50% - 1000px)：键盘态精确收紧到 0，不回退视口或比例放大', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 800, height: 2400 })
      await openFixture(page)
      const vh = await page.evaluate(() => window.innerHeight)
      const bandTop = 120
      const bandHeight = 480 // 可见带 limit = 464，远大于 0
      const stageHeight = 400 // 小包含块：50% = 200 < 1000 → 真实夹取为 0；若误按视口 2400 直解则得 200

      await page.evaluate((height) => {
        document.getElementById('tiny-stage')?.remove()
        const stage = document.createElement('div')
        stage.id = 'tiny-stage'
        stage.style.cssText = `width: 600px; height: ${height}px; transform: scale(1); position: relative;`
        document.body.appendChild(stage)
      }, stageHeight)

      const cases = [
        { label: 'zero-px', cap: '0px', portalOff: false, containerId: undefined },
        { label: 'min-zero', cap: 'min(0px, 50%)', portalOff: false, containerId: undefined },
        {
          label: 'tiny-calc',
          cap: 'calc(50% - 1000px)',
          portalOff: true,
          containerId: 'tiny-stage',
        },
      ]
      for (const item of cases) {
        const id = `${component}-${item.label}`
        await mountSheet(page, {
          component,
          id,
          cap: item.cap,
          portalOff: item.portalOff,
          containerId: item.containerId,
        })

        await setViewport(page, { offsetTop: bandTop, height: bandHeight })
        await expect
          .poll(async () => (await readPanel(page, id, component)).inline, {
            message: `${item.cap} 夹取为 0 时内联上限应为 0px`,
          })
          .toBe('0px')

        const snap = await readPanel(page, id, component)
        expect(snap.computed, `${item.cap} computed 上限为 0`).toBe(0)
        expect(snap.height, `${item.cap} 面板实测高度为 0`).toBe(0)
        expect(snap.probes, `${item.cap} 探针用完即删`).toBe(0)
        if (component === 'bottom-sheet') {
          expect(snap.borderTopWidth, `${item.cap} 0 上限时顶缘描边收起，不留 1px 横线`).toBe('0px')
          expect(snap.zeroCap, `${item.cap} 0 上限时标记 data-zero-cap`).toBe(true)
        }

        await setViewport(page, { offsetTop: 0, height: vh })
        await expect.poll(async () => (await readPanel(page, id, component)).inline).toBe('')
        if (component === 'bottom-sheet') {
          // 经观察属性 max-height 恢复 >0 上限（内联 300px 覆盖宿主 0 上限变量），描边即还原
          await page.evaluate((id) => {
            document.getElementById(id)!.setAttribute('max-height', '300px')
          }, id)
          await expect
            .poll(async () => {
              const s = await readPanel(page, id, component)
              return `${s.inline}|${s.borderTopWidth}|${s.zeroCap}`
            })
            .toBe('300px|1px|false')
        }
      }
      expect(consoleOf(page), 'console 零告警').toEqual([])
    })

    test('暗色：50% / none / calc(50% - 50px) 收紧口径一致、面板底色为暗色 token', async ({ page }) => {
      await openFixture(page)
      const vh = await page.evaluate(() => window.innerHeight)
      const bandTop = 120
      const bandHeight = vh - 320
      const limit = bandHeight - SAFE_MARGIN * 2

      for (const item of CAP_CASES) {
        const id = `${component}-dark-${item.label.replace(/[^a-z0-9]/gi, '')}`
        await mountSheet(page, { component, id, cap: item.cap, dark: true })
        const declared = item.declared(vh)
        const expectedPx = Math.round(declared == null ? limit : Math.min(declared, limit))

        await setViewport(page, { offsetTop: bandTop, height: bandHeight })
        await expect.poll(async () => (await readPanel(page, id, component)).inline).toBe(`${expectedPx}px`)

        const snap = await readPanel(page, id, component)
        expect(snap.background, `${item.label} 暗色面板底色`).toBe('rgb(24, 24, 27)')
        expect(snap.top, `${item.label} 暗色面板顶在可视带内`).toBeGreaterThanOrEqual(bandTop)
        expect(snap.probes).toBe(0)
      }
      expect(consoleOf(page), 'console 零告警').toEqual([])
    })
  })
}

test('探针精确夹取契约：0px / 小包含块 calc(50% - 1000px) 返回 0，超大 calc 不被哨兵误杀，未夹取 % 安全回退', async ({
  page,
}) => {
  await page.setViewportSize({ width: 800, height: 2400 })
  await openFixture(page)

  const result = await page.evaluate(async () => {
    const moduleUrl = '/__qa_sheet_cap_mod__/sheet-max-height.js'
    const { resolveSheetMaxHeightPx } = (await import(moduleUrl)) as {
      resolveSheetMaxHeightPx: (sheet: HTMLElement, cssVarName: string, fallbackRatio: number) => number | null
    }
    const cssVar = '--oas-probe-contract-max-height'
    const host = document.createElement('div')
    const sheet = document.createElement('div')
    sheet.style.cssText = 'position: fixed;'
    host.appendChild(sheet)
    document.body.appendChild(host)

    const read = (raw: string, withCustomVar = true): number | null => {
      sheet.style.maxHeight = raw
      if (withCustomVar) sheet.style.setProperty(cssVar, raw)
      else sheet.style.removeProperty(cssVar)
      return resolveSheetMaxHeightPx(sheet, cssVar, 0.8)
    }

    const stage = document.createElement('div')
    stage.style.cssText = 'width: 600px; height: 400px; transform: scale(1); position: relative;'
    document.body.appendChild(stage)
    const stageSheet = document.createElement('div')
    stageSheet.style.cssText = 'position: fixed; max-height: calc(50% - 1000px);'
    stageSheet.style.setProperty(cssVar, 'calc(50% - 1000px)')
    stage.appendChild(stageSheet)
    const tinyStageCalc = resolveSheetMaxHeightPx(stageSheet, cssVar, 0.8)
    const tinyStageProbes = stage.querySelectorAll('[data-oas-sheet-probe]').length
    stage.remove()

    // 模拟不定高包含块：浏览器对探针 computed max-height 返回 none（即便残留布局读数也不得采信）
    const realGcs = window.getComputedStyle.bind(window)
    let simulatedNone: number | null = null
    let simulatedNoneComplex: number | null = null
    let simulated120k: number | null = null
    let probeMaxOverride: string | null = null
    const gcsSpy = (target: Element, pseudo?: string | null): CSSStyleDeclaration => {
      const cs = realGcs(target, pseudo ?? undefined)
      if (target instanceof HTMLElement && target.hasAttribute('data-oas-sheet-probe')) {
        return new Proxy(cs, {
          get(t, prop, receiver) {
            if (prop === 'maxHeight') return probeMaxOverride ?? 'none'
            if (prop === 'height') return '100000px'
            return Reflect.get(t, prop, receiver)
          },
        })
      }
      return cs
    }
    window.getComputedStyle = gcsSpy as typeof window.getComputedStyle
    try {
      simulatedNone = read('50%')
      simulatedNoneComplex = read('clamp(200px, 50%, 500px)')
      // 模拟将 max-height 解析为纯 px 的引擎：探针满高停留在 100000px，声明 120000px 应返回 120000 而非截断值
      probeMaxOverride = '120000px'
      simulated120k = read('calc(50% + 118800px)')
    } finally {
      window.getComputedStyle = realGcs
    }

    const out = {
      vh: window.innerHeight,
      zeroPx: read('0px'),
      calcNegative: read('calc(50% - 1000px)'),
      minZero: read('min(0px, 50%)'),
      tinyStageCalc,
      tinyStageProbes,
      // vh = 2400：calc(100vh + 97600px) = 100000px，computed max-height 解析为纯 px 100000px
      hugeExact: read('calc(100vh + 97600px)'),
      huge120k: read('calc(100vh + 117600px)'),
      // 含 % 的 min() 使 computed max-height 保留表达式且无法直解，真实布局满高 100000px 照返
      hugeExpr: read('min(calc(50% + 98800px), 100000px)'),
      hugeNoVar: read('calc(100vh + 97600px)', false),
      simulatedNone,
      simulatedNoneComplex,
      simulated120k,
      probesLeft: host.querySelectorAll('[data-oas-sheet-probe]').length,
    }
    host.remove()
    return out
  })

  expect(result.zeroPx).toBe(0)
  expect(result.calcNegative, '同一 2400px 视口下 body 直挂 fixed 包含块为视口：50% - 1000px = 200').toBe(200)
  expect(result.minZero).toBe(0)
  expect(result.tinyStageCalc, '400px 包含块下 calc(50% - 1000px) 必须为 0，不得按视口 2400 放大为 200').toBe(0)
  expect(result.tinyStageProbes).toBe(0)
  expect(result.hugeExact, '100000px 真实夹取不被期望高度哨兵误杀').toBe(100000)
  expect(result.huge120k, '120000px 真实上限返回 120000').toBe(120000)
  expect(result.hugeExpr, '保留表达式的 100000px 上限不被期望高度哨兵误杀').toBe(100000)
  expect(result.hugeNoVar, '未设自定义变量时同样返回 100000 而非 2400*0.8').toBe(100000)
  expect(result.simulatedNone, 'computed max-height 为 none 时纯 % 走视口回退').toBe((result.vh * 50) / 100)
  expect(result.simulatedNoneComplex, 'computed max-height 为 none 时复杂表达式回退 null 不放大').toBeNull()
  expect(result.simulated120k, 'computed max-height 解析为 120000px 时返回精确解析值而非探针满高 100000').toBe(120000)
  expect(result.probesLeft).toBe(0)
  expect(consoleOf(page), 'console 零告警').toEqual([])
})
