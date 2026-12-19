// 复核回归：time-picker 首次展开「先撑宽再测量/定位」——content-box 面板（padding 8px + border 1px）
// 若在写入内联 width 前测 popupRect，会按固有宽度夹取/对齐 left；随后写入 width 实宽变大，
// 首帧（rAF / ResizeObserver 二次校正之前）右缘即越出视口（RTL 860px 视口实抓右溢 27px）。
//
// 真实三引擎（chromium / firefox / webkit）：独立 fixture 页加载真实构建产物 cdn.js，
// 在点击打开的同一个 JS 任务内同步量取 .dropdown 几何（不依赖二次 rAF），并复核 rAF/RO 落定后、
// 关闭重开后仍贴合视口避让边距 [8, vw - 8]。

import { test, expect } from '@playwright/test'
import { gotoFixture, up } from './helpers'

type ConsolePage = import('@playwright/test').Page & { __oasConsole: string[] }

interface PanelSnapshot {
  open: boolean
  portaled: boolean
  inlineWidth: string
  placement: string | null
  left: number
  right: number
  width: number
  vw: number
}

test.use({ viewport: { width: 860, height: 800 } })

/** 独立真实页面：共享轻量 fixture 通道（内联主题 token + 真实构建产物 + 组件 shadow 就绪） */
async function openIsolatedPage(page: import('@playwright/test').Page, body: string): Promise<void> {
  ;(page as ConsolePage).__oasConsole = await gotoFixture(page, { body, waitFor: ['oas-time-picker'] })
  await up(page, 'oas-time-picker')
}

/**
 * 首次点击打开并在**同一 JS 任务内**同步量取面板几何：
 * 不经过 rAF / ResizeObserver，直接暴露 positionDropdown 首次写入的 left/width 是否越界。
 */
async function openAndReadFirstFrame(page: import('@playwright/test').Page, id: string): Promise<PanelSnapshot> {
  return page.evaluate((hostId) => {
    const el = document.getElementById(hostId)!
    el.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!.click()
    const portalHost = [...document.querySelectorAll<HTMLElement>('.oas-portal-time-picker')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
    )
    const panel = (portalHost?.shadowRoot ?? el.shadowRoot)!.querySelector<HTMLElement>('[part="dropdown"]')!
    const r = panel.getBoundingClientRect()
    return {
      open: panel.classList.contains('open'),
      portaled: !!portalHost,
      inlineWidth: panel.style.width,
      placement: panel.getAttribute('data-placement'),
      left: r.left,
      right: r.right,
      width: r.width,
      vw: window.innerWidth,
    }
  }, id)
}

/** 等两帧（组件 rAF 复位 + RO 回调均落定）后重读面板几何 */
async function readSettled(page: import('@playwright/test').Page, id: string): Promise<PanelSnapshot> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      }),
  )
  return page.evaluate((hostId) => {
    const el = document.getElementById(hostId)!
    const portalHost = [...document.querySelectorAll<HTMLElement>('.oas-portal-time-picker')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
    )
    const panel = (portalHost?.shadowRoot ?? el.shadowRoot)!.querySelector<HTMLElement>('[part="dropdown"]')!
    const r = panel.getBoundingClientRect()
    return {
      open: panel.classList.contains('open'),
      portaled: !!portalHost,
      inlineWidth: panel.style.width,
      placement: panel.getAttribute('data-placement'),
      left: r.left,
      right: r.right,
      width: r.width,
      vw: window.innerWidth,
    }
  }, id)
}

function expectWithinViewport(g: PanelSnapshot, label: string): void {
  expect(g.open, `${label}：面板应处于展开态`).toBe(true)
  expect(g.width, `${label}：面板宽度应达到最小撑宽档位（内容盒 ≥120px）`).toBeGreaterThanOrEqual(120)
  expect(g.right, `${label}：面板右缘 ${g.right} 不得越出视口避让边距 ${g.vw - 8}`).toBeLessThanOrEqual(g.vw - 8 + 1)
  expect(g.left, `${label}：面板左缘 ${g.left} 不得越出视口避让边距 8`).toBeGreaterThanOrEqual(8 - 1)
}

async function closeByEscape(page: import('@playwright/test').Page, id: string): Promise<void> {
  await page.evaluate((hostId) => {
    const el = document.getElementById(hostId)!
    el.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    )
  }, id)
  await page.waitForFunction((hostId) => {
    const el = document.getElementById(hostId)!
    return el.shadowRoot!.querySelector('[part="trigger"]')!.getAttribute('aria-expanded') === 'false'
  }, id)
}

test('time-picker 首开首帧 RTL：默认 portal 下 bottom-end / bottom-start 右缘不越界，rAF 后与重开仍贴合', async ({
  page,
}) => {
  await openIsolatedPage(
    page,
    `<div dir="rtl">
      <oas-time-picker id="tp-rtl-end" value="09:05:30" placement="bottom-end" style="position:fixed;top:40px;right:8px;width:180px"></oas-time-picker>
      <oas-time-picker id="tp-rtl-start" value="09:05:30" placement="bottom-start" style="position:fixed;top:160px;right:8px;width:180px"></oas-time-picker>
    </div>`,
  )

  for (const [id, expectedPlacement] of [
    ['tp-rtl-end', 'bottom-start'],
    ['tp-rtl-start', 'bottom-end'],
  ] as const) {
    const first = await openAndReadFirstFrame(page, id)
    expect(first.portaled, `${id}：缺省应走 portal 承载`).toBe(true)
    expect(first.inlineWidth, `${id}：首开即写入内联宽度`).toBe('180px')
    expect(first.placement, `${id}：RTL 下 start/end 逻辑向镜像`).toBe(expectedPlacement)
    expectWithinViewport(first, `${id} 首开同步帧`)
    // 锚点 right:8px（右缘 852），面板右缘应贴齐 852（容差 1px 亚像素）
    expect(Math.abs(first.right - (first.vw - 8)), `${id}：首开面板右缘应贴齐视口右侧 8px 边距`).toBeLessThanOrEqual(1)

    const settled = await readSettled(page, id)
    expectWithinViewport(settled, `${id} rAF/RO 落定后`)
    expect(Math.abs(settled.left - first.left), `${id}：二次校正不应再大幅横跳`).toBeLessThanOrEqual(1)

    // 关闭后再次展开：首开与重开几何一致且不越界
    await closeByEscape(page, id)
    const reopened = await openAndReadFirstFrame(page, id)
    expectWithinViewport(reopened, `${id} 重开同步帧`)
    expect(Math.abs(reopened.left - first.left), `${id}：重开与首开 left 一致`).toBeLessThanOrEqual(1)
    await closeByEscape(page, id)
  }

  expect(consoleOf(page), 'console 零告警').toEqual([])
})

test('time-picker 首开首帧 LTR 对照：右缘锚点不越右界、窄锚点靠左不越左界；portal=off 同契约', async ({ page }) => {
  await openIsolatedPage(
    page,
    `<div dir="ltr">
      <oas-time-picker id="tp-ltr-right" value="09:05:30" placement="bottom-start" style="position:fixed;top:40px;right:8px;width:180px"></oas-time-picker>
      <oas-time-picker id="tp-ltr-left" value="09:05:30" placement="bottom-end" style="position:fixed;top:160px;left:8px;width:40px"></oas-time-picker>
      <oas-time-picker id="tp-ltr-inline" portal="off" value="09:05:30" placement="bottom-start" style="position:fixed;top:280px;right:8px;width:180px"></oas-time-picker>
    </div>`,
  )

  const right = await openAndReadFirstFrame(page, 'tp-ltr-right')
  expect(right.portaled).toBe(true)
  expectWithinViewport(right, 'LTR 右缘锚点首开同步帧')
  expect(Math.abs(right.right - (right.vw - 8)), 'LTR 右缘锚点面板右缘应贴齐 8px 边距').toBeLessThanOrEqual(1)
  await closeByEscape(page, 'tp-ltr-right')

  const left = await openAndReadFirstFrame(page, 'tp-ltr-left')
  expectWithinViewport(left, 'LTR 左缘窄锚点首开同步帧')
  expect(Math.abs(left.left - 8), '窄锚点 end 对齐超宽时左缘应夹取在 8px').toBeLessThanOrEqual(1)
  await closeByEscape(page, 'tp-ltr-left')

  const inline = await openAndReadFirstFrame(page, 'tp-ltr-inline')
  expect(inline.portaled, 'portal=off 应原位驻留组件 shadow').toBe(false)
  expectWithinViewport(inline, 'portal=off 首开同步帧')
  expect(Math.abs(inline.right - (inline.vw - 8)), 'portal=off 面板右缘同样贴齐 8px 边距').toBeLessThanOrEqual(1)
  await closeByEscape(page, 'tp-ltr-inline')

  expect(consoleOf(page), 'console 零告警').toEqual([])
})

const consoleOf = (page: import('@playwright/test').Page): string[] => (page as ConsolePage).__oasConsole
