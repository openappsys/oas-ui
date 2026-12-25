// 回归：oas-dropdown 箭头默认跟随触发器中心投影（面板边缘安全夹取）。
// 覆盖：bottom-end 窄按钮 + 宽菜单默认指向按钮而非宽面板正中（浅/暗截图留档）、
// 视口右缘 shift 夹取后仍跟住按钮中心、普通居中 bottom、arrow="false" 隐藏、RTL bottom-start 右缘对齐。
// 默认 portal（开启）路径：面板与箭头在打开时位于 body 级 portal 宿主 shadow 内，统一穿透 open shadow 查找。

import { test, expect, type Page, type TestInfo } from '@playwright/test'
import { join } from 'node:path'
import { gotoFixture } from './helpers'

// 关闭入场/退场动画，消除动画期采样抖动；菜单位置另由间隔 250ms 连续两次矩形采样一致确认
test.use({ reducedMotion: 'reduce' })

interface ArrowGeometry {
  panelFound: boolean
  open: boolean
  placement: string
  arrowHidden: boolean
  arrowVisible: boolean
  buttonCenterX: number
  arrowCenterX: number
  panelCenterX: number
  panelRightEdge: number
  viewportWidth: number
}

/** 菜单打开、字体加载完成、唯一可见面板且面板/箭头矩形按 250ms 间隔连续两次采样一致后返回 */
async function waitMenuSettled(page: Page, ddId: string): Promise<void> {
  await page.waitForFunction(
    (id) => {
      const host = document.getElementById(id)
      if (!host || !host.hasAttribute('open')) return false
      if (document.fonts && document.fonts.status !== 'loaded') return false
      const findVisiblePanels = (root: ParentNode): HTMLElement[] => {
        const out: HTMLElement[] = []
        for (const el of Array.from(root.querySelectorAll<HTMLElement>('.menu-anchor'))) {
          if (!el.hidden && el.getBoundingClientRect().width > 0) out.push(el)
        }
        for (const el of Array.from(root.querySelectorAll('*'))) {
          if (el.shadowRoot) out.push(...findVisiblePanels(el.shadowRoot))
        }
        return out
      }
      const panels = findVisiblePanels(document)
      if (panels.length !== 1) return false
      const panel = panels[0]
      if (!panel || !panel.getAttribute('data-placement')) return false
      const arrow = panel.querySelector<HTMLElement>('.arrow[data-popper-arrow]')
      if (!arrow) return false
      const pr = panel.getBoundingClientRect()
      const ar = arrow.getBoundingClientRect()
      if (pr.width <= 0 || pr.height <= 0) return false
      const w = window as unknown as { __ddArrowSettleById?: Record<string, string> }
      const map = (w.__ddArrowSettleById ??= {})
      const sig = `${panel.getAttribute('data-placement')}|${pr.left.toFixed(2)},${pr.top.toFixed(2)},${pr.width.toFixed(2)},${pr.height.toFixed(2)}|${ar.left.toFixed(2)},${ar.width.toFixed(2)}`
      const prev = map[id]
      map[id] = sig
      return prev === sig
    },
    ddId,
    { polling: 250, timeout: 10000 },
  )
}

/** 读取触发按钮中心、箭头中心、面板中心的当前几何关系（坐标在浏览器内现算，断言只比较差值与相对关系） */
async function readArrowGeometry(page: Page, ddId: string): Promise<ArrowGeometry> {
  return page.evaluate((id) => {
    const host = document.getElementById(id)
    const btn = host?.querySelector<HTMLElement>(':scope > button') ?? null
    const findVisiblePanels = (root: ParentNode): HTMLElement[] => {
      const out: HTMLElement[] = []
      for (const el of Array.from(root.querySelectorAll<HTMLElement>('.menu-anchor'))) {
        if (!el.hidden && el.getBoundingClientRect().width > 0) out.push(el)
      }
      for (const el of Array.from(root.querySelectorAll('*'))) {
        if (el.shadowRoot) out.push(...findVisiblePanels(el.shadowRoot))
      }
      return out
    }
    const panels = findVisiblePanels(document)
    const panel = panels.length === 1 ? (panels[0] ?? null) : null
    const arrow = panel?.querySelector<HTMLElement>('.arrow[data-popper-arrow]') ?? null
    if (!host || !btn || !panel || !arrow) {
      return {
        panelFound: false,
        open: host?.hasAttribute('open') ?? false,
        placement: '',
        arrowHidden: false,
        arrowVisible: false,
        buttonCenterX: 0,
        arrowCenterX: 0,
        panelCenterX: 0,
        panelRightEdge: 0,
        viewportWidth: window.innerWidth,
      }
    }
    const br = btn.getBoundingClientRect()
    const pr = panel.getBoundingClientRect()
    const ar = arrow.getBoundingClientRect()
    const cs = getComputedStyle(arrow)
    const hidden = arrow.hasAttribute('hidden')
    return {
      panelFound: true,
      open: host.hasAttribute('open'),
      placement: panel.getAttribute('data-placement') ?? '',
      arrowHidden: hidden,
      arrowVisible: !hidden && cs.display !== 'none' && cs.visibility !== 'hidden' && ar.width > 0 && ar.height > 0,
      buttonCenterX: br.left + br.width / 2,
      arrowCenterX: ar.left + ar.width / 2,
      panelCenterX: pr.left + pr.width / 2,
      panelRightEdge: pr.right,
      viewportWidth: window.innerWidth,
    }
  }, ddId)
}

function shotPath(name: string, testInfo: TestInfo): string {
  const dir = process.env.ARROW_SHOT_DIR
  return dir ? join(dir, name) : testInfo.outputPath(name)
}

const WIDE_ITEMS =
  '<oas-dropdown-item value="a">编辑当前项目的基础配置与权限</oas-dropdown-item>' +
  '<oas-dropdown-item value="b">复制一份完整配置到其他工作区</oas-dropdown-item>' +
  '<oas-dropdown-item value="c">导出全部历史操作记录为文件</oas-dropdown-item>'

const NARROW_BOTTOM_END_BODY =
  '<div style="position:fixed; left:420px; top:160px">' +
  '<oas-dropdown id="dd-arrow-track" placement="bottom-end">' +
  '<button id="dd-arrow-track-btn" type="button" style="width:48px;height:32px;padding:0">示例</button>' +
  WIDE_ITEMS +
  '</oas-dropdown></div>'

test('bottom-end 窄按钮 + 宽菜单（浅色）：默认箭头指向按钮中心而非宽面板正中', async ({ page }, testInfo) => {
  const errors = await gotoFixture(page, {
    body: NARROW_BOTTOM_END_BODY,
    theme: 'light',
    waitFor: ['oas-dropdown', 'oas-dropdown-item'],
  })
  await page.locator('#dd-arrow-track-btn').click()
  await waitMenuSettled(page, 'dd-arrow-track')
  const g = await readArrowGeometry(page, 'dd-arrow-track')
  expect(g.panelFound).toBe(true)
  expect(g.open).toBe(true)
  expect(g.placement).toBe('bottom-end')
  expect(g.arrowVisible).toBe(true)
  expect(Math.abs(g.arrowCenterX - g.buttonCenterX)).toBeLessThanOrEqual(2)
  // 防恒真：宽面板中心与按钮中心相距很远，箭头中心必须明显偏离面板中心
  expect(Math.abs(g.arrowCenterX - g.panelCenterX)).toBeGreaterThan(10)
  await page.screenshot({ path: shotPath('dropdown-arrow-bottom-end-light.png', testInfo) })
  expect(errors, `console/pageerror 告警：${errors.join(' | ')}`).toEqual([])
})

test('bottom-end 窄按钮 + 宽菜单（暗色）：默认箭头指向按钮中心而非宽面板正中', async ({ page }, testInfo) => {
  const errors = await gotoFixture(page, {
    body: NARROW_BOTTOM_END_BODY,
    theme: 'dark',
    waitFor: ['oas-dropdown', 'oas-dropdown-item'],
  })
  await page.locator('#dd-arrow-track-btn').click()
  await waitMenuSettled(page, 'dd-arrow-track')
  const g = await readArrowGeometry(page, 'dd-arrow-track')
  expect(g.panelFound).toBe(true)
  expect(g.open).toBe(true)
  expect(g.placement).toBe('bottom-end')
  expect(g.arrowVisible).toBe(true)
  expect(Math.abs(g.arrowCenterX - g.buttonCenterX)).toBeLessThanOrEqual(2)
  expect(Math.abs(g.arrowCenterX - g.panelCenterX)).toBeGreaterThan(10)
  await page.screenshot({ path: shotPath('dropdown-arrow-bottom-end-dark.png', testInfo) })
  expect(errors, `console/pageerror 告警：${errors.join(' | ')}`).toEqual([])
})

test('视口右缘居中 placement="bottom" 被碰撞避让左移后：默认箭头仍指向按钮中心且面板留在视口内', async ({ page }) => {
  // 按钮宽 48px、右缘贴视口右缘 → 按钮中心距视口右缘 24px；宽菜单被左移避让后面板中心偏离按钮中心
  const body =
    '<div style="position:fixed; left:calc(100vw - 48px); top:160px">' +
    '<oas-dropdown id="dd-arrow-shift" placement="bottom">' +
    '<button id="dd-arrow-shift-btn" type="button" style="width:48px;height:32px;padding:0">菜单</button>' +
    WIDE_ITEMS +
    '</oas-dropdown></div>'
  const errors = await gotoFixture(page, {
    body,
    theme: 'light',
    waitFor: ['oas-dropdown', 'oas-dropdown-item'],
  })
  await page.locator('#dd-arrow-shift-btn').click()
  await waitMenuSettled(page, 'dd-arrow-shift')
  const g = await readArrowGeometry(page, 'dd-arrow-shift')
  expect(g.panelFound).toBe(true)
  expect(g.open).toBe(true)
  expect(g.placement).toBe('bottom')
  expect(g.arrowVisible).toBe(true)
  expect(g.panelRightEdge).toBeLessThanOrEqual(g.viewportWidth)
  expect(Math.abs(g.arrowCenterX - g.panelCenterX)).toBeGreaterThan(10)
  expect(Math.abs(g.arrowCenterX - g.buttonCenterX)).toBeLessThanOrEqual(2)
  expect(errors, `console/pageerror 告警：${errors.join(' | ')}`).toEqual([])
})

test('普通居中 placement="bottom"：默认箭头与按钮中心、面板中心重合', async ({ page }) => {
  const body =
    '<div style="position:fixed; left:400px; top:200px">' +
    '<oas-dropdown id="dd-arrow-center" placement="bottom">' +
    '<button id="dd-arrow-center-btn" type="button" style="width:48px;height:32px;padding:0">示例</button>' +
    WIDE_ITEMS +
    '</oas-dropdown></div>'
  const errors = await gotoFixture(page, {
    body,
    theme: 'light',
    waitFor: ['oas-dropdown', 'oas-dropdown-item'],
  })
  await page.locator('#dd-arrow-center-btn').click()
  await waitMenuSettled(page, 'dd-arrow-center')
  const g = await readArrowGeometry(page, 'dd-arrow-center')
  expect(g.panelFound).toBe(true)
  expect(g.open).toBe(true)
  expect(g.placement).toBe('bottom')
  expect(g.arrowVisible).toBe(true)
  expect(Math.abs(g.arrowCenterX - g.buttonCenterX)).toBeLessThanOrEqual(2)
  expect(Math.abs(g.panelCenterX - g.buttonCenterX)).toBeLessThanOrEqual(2)
  expect(errors, `console/pageerror 告警：${errors.join(' | ')}`).toEqual([])
})

test('arrow="false"：菜单正常展开但箭头隐藏不可见', async ({ page }) => {
  const body =
    '<div style="position:fixed; left:400px; top:200px">' +
    '<oas-dropdown id="dd-arrow-none" placement="bottom" arrow="false">' +
    '<button id="dd-arrow-none-btn" type="button" style="width:48px;height:32px;padding:0">示例</button>' +
    WIDE_ITEMS +
    '</oas-dropdown></div>'
  const errors = await gotoFixture(page, {
    body,
    theme: 'light',
    waitFor: ['oas-dropdown', 'oas-dropdown-item'],
  })
  await page.locator('#dd-arrow-none-btn').click()
  await waitMenuSettled(page, 'dd-arrow-none')
  const g = await readArrowGeometry(page, 'dd-arrow-none')
  expect(g.panelFound).toBe(true)
  expect(g.open).toBe(true)
  expect(g.arrowHidden).toBe(true)
  expect(g.arrowVisible).toBe(false)
  expect(errors, `console/pageerror 告警：${errors.join(' | ')}`).toEqual([])
})

test('RTL（dir="rtl"）下 placement="bottom-start"：右缘对齐宽面板，默认箭头仍指向按钮中心', async ({ page }) => {
  const body =
    '<div style="position:fixed; left:400px; top:160px">' +
    '<oas-dropdown id="dd-arrow-rtl" placement="bottom-start">' +
    '<button id="dd-arrow-rtl-btn" type="button" style="width:48px;height:32px;padding:0">示例</button>' +
    WIDE_ITEMS +
    '</oas-dropdown></div>'
  const errors = await gotoFixture(page, {
    body,
    theme: 'light',
    dir: 'rtl',
    waitFor: ['oas-dropdown', 'oas-dropdown-item'],
  })
  await page.locator('#dd-arrow-rtl-btn').click()
  await waitMenuSettled(page, 'dd-arrow-rtl')
  const g = await readArrowGeometry(page, 'dd-arrow-rtl')
  expect(g.panelFound).toBe(true)
  expect(g.open).toBe(true)
  // RTL 下逻辑起点在右侧：bottom-start 镜像为右缘对齐（data-placement 报 bottom-end）
  expect(g.placement).toBe('bottom-end')
  expect(g.arrowVisible).toBe(true)
  expect(Math.abs(g.arrowCenterX - g.panelCenterX)).toBeGreaterThan(10)
  expect(Math.abs(g.arrowCenterX - g.buttonCenterX)).toBeLessThanOrEqual(2)
  expect(errors, `console/pageerror 告警：${errors.join(' | ')}`).toEqual([])
})
