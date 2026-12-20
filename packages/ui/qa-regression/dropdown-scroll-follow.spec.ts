// 复核回归：表单下拉族 portal 浮层的滚动/缩放跟随——历史缺陷固化断言。
// 实测缺陷：把 <oas-select> 放进 height:220px; overflow:auto 容器并展开下拉，滚动该容器 80px——
// 触发器 trigBottom 从 132 变为 52，而 portal 下拉 ddTop 停在 140 不动（间距 8px → 88px，完全脱锚）。
// 全库对账：12 个浮层组件（popover/popconfirm/tooltip/hover-card/citation/avatar-group/color-picker/
// date-picker/time-picker/dropdown/tour/table）均已有 window scroll(capture) + resize 跟随；
// 唯独 6 个表单下拉组件（select/auto-complete/combobox/cascader/tree-select/mentions）缺失——
// 本 spec 逐组件固化：展开态滚动容器面板跟随、窗口缩放跟随、关闭后滚动无残留副作用、
// 断连重连后仍跟随。定位引擎按 trigger rect 重算天然幂等，面板内部滚动不抖动。

import { test, expect, type Page } from '@playwright/test'
import { gotoFixture, up } from './helpers'

/** 外层可滚动容器：上占位 100px（组件初始在视口内）+ 组件 + 下撑高 500px（可滚出 ≥70px） */
const SCROLLER = (inner: string) =>
  `<div id="scroller" style="height:200px;overflow:auto"><div style="height:100px"></div>${inner}<div style="height:500px"></div></div>`

/** 关闭用外部点击目标（在 scroller 外，触发各组件外点关闭契约） */
const OUTSIDE_BTN = '<button id="outside" type="button" style="position:fixed;top:0;right:0">外部</button>'

const OPTS = JSON.stringify([
  { value: '1', label: 'Alpha' },
  { value: '2', label: 'Beta' },
  { value: '3', label: 'Gamma' },
])

/** 页面内探针：触发器/开态面板 rect（面板在组件 shadow 内，或 portal 宿主 div.oas-portal-* 的 shadow 内） */
function gapOf(page: Page, sel: string): Promise<{ open: boolean; gapY: number | null }> {
  return page.evaluate((s) => {
    const el = document.querySelector<HTMLElement>(s)
    if (!el?.shadowRoot) return { open: false, gapY: null }
    const trigger = el.shadowRoot.querySelector<HTMLElement>('.trigger, input, textarea')
    if (!trigger) return { open: false, gapY: null }
    const PANEL_SEL = '.dropdown.open, .panel[aria-hidden="false"]'
    let panel = el.shadowRoot.querySelector<HTMLElement>(PANEL_SEL)
    if (!panel) {
      // portal 形态：面板搬进 portal 宿主（div.oas-portal-<component>）的 shadow——遍历文档级宿主
      for (const host of document.querySelectorAll<HTMLElement>('[class*="oas-portal-"]')) {
        const hit = host.shadowRoot?.querySelector<HTMLElement>(PANEL_SEL)
        if (hit) {
          panel = hit
          break
        }
      }
    }
    const t = trigger.getBoundingClientRect()
    const p = panel?.getBoundingClientRect()
    return { open: !!p, gapY: p ? p.top - t.bottom : null }
  }, sel)
}

/** 滚动外层容器并等 2 帧（scroll 事件异步派发 + rAF 节流重定位落盘） */
async function scrollScroller(page: Page, top: number): Promise<void> {
  await page.evaluate((t) => {
    ;(document.querySelector('#scroller') as HTMLElement).scrollTop = t
  }, top)
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))))
}

/** 断连重连（append 循环移除再挂回；render 不重建、onReconnect 恢复绑定） */
async function reconnect(page: Page, sel: string): Promise<void> {
  await page.evaluate((s) => {
    const el = document.querySelector<HTMLElement>(s)!
    const parent = el.parentElement!
    const next = el.nextElementSibling
    el.remove()
    parent.insertBefore(el, next)
  }, sel)
  await page.waitForFunction((s) => document.querySelector(s)?.shadowRoot != null, sel, { timeout: 5000 })
}

/** 共享流程：展开 → 滚动跟随 → resize 跟随 → 关闭后滚动零副作用 → 断连重连仍跟随 */
async function runFollowFlow(
  page: Page,
  sel: string,
  body: string,
  waitFor: string[],
  expand: () => Promise<void>,
  close: () => Promise<void>,
): Promise<string[]> {
  const errors = await gotoFixture(page, { body: SCROLLER(body) + OUTSIDE_BTN, waitFor })
  await up(page, sel)
  await expand()
  // portal 搬移后面板不在组件子树：展开/关闭统一用探针轮询断言
  await expect.poll(() => gapOf(page, sel), { timeout: 5000 }).toMatchObject({ open: true })
  const gap0 = await gapOf(page, sel)
  expect(gap0.open, '展开后面板可见（portal 落位）').toBe(true)
  expect(gap0.gapY, '展开时面板贴合触发器下方（间距有限）').toBeLessThanOrEqual(24)

  // 1) 滚动容器：面板跟随（间距不变，旧实现脱锚 +70px）
  await scrollScroller(page, 70)
  const gap1 = await gapOf(page, sel)
  expect(gap1.open, '滚动后面板仍展开').toBe(true)
  expect(Math.abs((gap1.gapY ?? 0) - (gap0.gapY ?? 0)), '滚动 70px 后间距偏差 ≤2px（脱锚即 +70）').toBeLessThanOrEqual(
    2,
  )

  // 2) 窗口缩放事件：面板仍贴合（派发 resize 驱动重定位——与单测同口径；真实视口变化会
  //    连锁触发翻转/滚动钳制等合法布局行为，gapY 语义不稳，不用于本断言）
  await page.evaluate(() => window.dispatchEvent(new Event('resize')))
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))))
  const gap2 = await gapOf(page, sel)
  expect(gap2.open, '缩放后面板仍展开').toBe(true)
  expect(Math.abs((gap2.gapY ?? 0) - (gap1.gapY ?? 0)), '缩放事件后间距偏差 ≤2px').toBeLessThanOrEqual(2)

  // 3) 关闭后滚动：零残留监听副作用（面板保持关闭、不报错）
  await close()
  await expect.poll(() => gapOf(page, sel), { timeout: 5000 }).toMatchObject({ open: false })
  await scrollScroller(page, 10)
  expect((await gapOf(page, sel)).open, '关闭态滚动无幽灵重开').toBe(false)

  // 4) 断连重连：开态断连（portal 会话销毁）→ 重连恢复绑定 → 再展开再滚动仍跟随
  await reconnect(page, sel)
  await expand()
  await expect.poll(() => gapOf(page, sel), { timeout: 5000 }).toMatchObject({ open: true })
  const gap3 = await gapOf(page, sel)
  await scrollScroller(page, 130)
  const gap4 = await gapOf(page, sel)
  expect(gap4.open, '重连后滚动面板仍展开').toBe(true)
  expect(Math.abs((gap4.gapY ?? 0) - (gap3.gapY ?? 0)), '重连后滚动间距偏差 ≤2px').toBeLessThanOrEqual(2)

  expect(errors, `console/pageerror 零告警：${errors.join(' | ')}`).toEqual([])
  return errors
}

const WAIT_SELECT = ['oas-select']
const WAIT_AC = ['oas-auto-complete']
const WAIT_COMBO = ['oas-combobox']
const WAIT_CASCADER = ['oas-cascader', 'oas-select']
const WAIT_TREE = ['oas-tree-select']
const WAIT_MENTIONS = ['oas-mentions']

test('select：滚动容器内展开面板滚动/缩放跟随，关闭零副作用，断连重连仍跟随', async ({ page }) => {
  await runFollowFlow(
    page,
    '#c-select',
    `<oas-select id="c-select" options='${OPTS}'></oas-select>`,
    WAIT_SELECT,
    async () => {
      await page.locator('#c-select .trigger').click()
    },
    async () => {
      await page.locator('#outside').click()
    },
  )
})

test('auto-complete：滚动容器内展开面板滚动/缩放跟随，关闭零副作用，断连重连仍跟随', async ({ page }) => {
  await runFollowFlow(
    page,
    '#c-ac',
    `<oas-auto-complete id="c-ac" trigger-on-focus options='${OPTS}'></oas-auto-complete>`,
    WAIT_AC,
    async () => {
      await page.locator('#c-ac input').click()
    },
    async () => {
      await page.locator('#outside').click()
    },
  )
})

test('combobox：滚动容器内展开面板滚动/缩放跟随，关闭零副作用，断连重连仍跟随', async ({ page }) => {
  await runFollowFlow(
    page,
    '#c-combo',
    `<oas-combobox id="c-combo" options='${OPTS}'></oas-combobox>`,
    WAIT_COMBO,
    async () => {
      await page.locator('#c-combo input').click()
    },
    async () => {
      await page.locator('#outside').click()
    },
  )
})

test('cascader：滚动容器内展开面板滚动/缩放跟随，关闭零副作用，断连重连仍跟随', async ({ page }) => {
  const TREE = JSON.stringify([{ value: '1', label: 'A', children: [{ value: '1-1', label: 'A-1' }] }])
  await runFollowFlow(
    page,
    '#c-cascader',
    `<oas-cascader id="c-cascader" options='${TREE}'></oas-cascader>`,
    WAIT_CASCADER,
    async () => {
      await page.locator('#c-cascader .trigger').click()
    },
    async () => {
      await page.locator('#outside').click()
    },
  )
})

test('tree-select：滚动容器内展开面板滚动/缩放跟随，关闭零副作用，断连重连仍跟随', async ({ page }) => {
  const TREE = JSON.stringify([{ value: '1', label: 'A', children: [{ value: '1-1', label: 'A-1' }] }])
  await runFollowFlow(
    page,
    '#c-tree',
    `<oas-tree-select id="c-tree" options='${TREE}'></oas-tree-select>`,
    WAIT_TREE,
    async () => {
      await page.locator('#c-tree .trigger').click()
    },
    async () => {
      await page.locator('#outside').click()
    },
  )
})

test('mentions：滚动容器内光标菜单滚动/缩放跟随，关闭零副作用，断连重连仍跟随', async ({ page }) => {
  await runFollowFlow(
    page,
    '#c-mentions',
    `<oas-mentions id="c-mentions" options='${OPTS}'></oas-mentions>`,
    WAIT_MENTIONS,
    async () => {
      await page.locator('#c-mentions textarea').click()
      await page.keyboard.type('@')
    },
    async () => {
      await page.locator('#outside').click()
    },
  )
})
