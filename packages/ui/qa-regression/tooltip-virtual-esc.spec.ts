// 回归固化：virtual 受控 tooltip（open 完全由外部控制）开态不压共享 Esc 层、不进模块兜底栈。
//
// 缺陷背景：virtual+open 曾随开态压入共享 Esc 层并登记模块栈，但 handle→setOpen 对 virtual
// 早退（open 受控、组件无权关闭）——Esc 被本层消费（preventDefault + stopImmediatePropagation）
// 却关不掉 tooltip，底层 modal 层收不到 Esc，一次 Esc 什么都关不掉（死锁）。
// 修复后 virtual 模式不参与 Esc 层与模块栈；开态动态增删 virtual 时挂摘同步。
import { test, expect } from '@playwright/test'
import { up } from './helpers'

const TIP_ID = 'e2e-virtual-esc-tip'
const MODAL_ID = 'e2e-virtual-esc-modal'

const modalOpen = (): string => `!!document.querySelector('oas-modal#${MODAL_ID}[visible]')`
const tipOpen = (): string => `!!document.querySelector('#${TIP_ID}[open]')`

test('modal 内 virtual 受控 tooltip：Esc 关 modal，受控 tooltip 不被误关', async ({ page }) => {
  await page.goto('/components/tooltip.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(
    () => customElements.get('oas-modal') != null && customElements.get('oas-tooltip') != null,
    null,
    { timeout: 15000 },
  )
  await page.evaluate(
    ({ mid, tid }) => {
      const modal = document.createElement('oas-modal')
      modal.id = mid
      modal.setAttribute('title', 'virtual-esc')
      modal.setAttribute('visible', '')
      const tip = document.createElement('oas-tooltip')
      tip.id = tid
      tip.setAttribute('virtual', '')
      tip.setAttribute('virtual-x', '300')
      tip.setAttribute('virtual-y', '300')
      tip.setAttribute('open', '')
      tip.setAttribute('content', '受控浮层')
      modal.appendChild(tip)
      document.body.appendChild(modal)
    },
    { mid: MODAL_ID, tid: TIP_ID },
  )
  await up(page, `#${TIP_ID}`)
  expect(await page.evaluate((expr) => eval(expr), modalOpen()), '前置：modal 开').toBe(true)
  expect(await page.evaluate((expr) => eval(expr), tipOpen()), '前置：受控 tooltip 开').toBe(true)

  await page.keyboard.press('Escape')
  // modal 正常收到 Esc 并关闭（缺陷形态：tooltip 层消费 Esc 关不掉自己，modal 永不开）
  await page.waitForFunction((expr) => !eval(expr), modalOpen(), { timeout: 5000 })
  expect(await page.evaluate((expr) => eval(expr), tipOpen()), '受控 open 不被 Esc 误关').toBe(true)
})

test('virtual 受控 tooltip 不消费 Esc（宿主级文档监听可正常收到）', async ({ page }) => {
  await page.goto('/components/tooltip.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => customElements.get('oas-tooltip') != null, null, { timeout: 15000 })
  await page.evaluate(
    ({ tid }) => {
      const w = window as unknown as { __escProbe?: { fired: boolean; prevented: boolean | null } }
      w.__escProbe = { fired: false, prevented: null }
      // 宿主级"modal"模拟：文档监听收 Esc 关自己（不消费）——事件可达性与 defaultPrevented
      // 语义都从这里观测；tooltip 幽灵层消费时 stopImmediatePropagation 会阻断本监听
      document.addEventListener('keydown', (e: KeyboardEvent) => {
        if (e.key !== 'Escape') return
        w.__escProbe = { fired: true, prevented: e.defaultPrevented }
      })
      const tip = document.createElement('oas-tooltip')
      tip.id = tid
      tip.setAttribute('virtual', '')
      tip.setAttribute('virtual-x', '120')
      tip.setAttribute('virtual-y', '120')
      tip.setAttribute('open', '')
      tip.setAttribute('content', '受控浮层')
      document.body.appendChild(tip)
    },
    { tid: TIP_ID },
  )
  await up(page, `#${TIP_ID}`)
  expect(await page.evaluate((expr) => eval(expr), tipOpen()), '前置：受控 tooltip 开').toBe(true)
  await page.evaluate(() => {
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, composed: true }),
    )
  })
  const probe = await page.evaluate(
    () => (window as unknown as { __escProbe?: { fired: boolean; prevented: boolean | null } }).__escProbe,
  )
  expect(probe?.fired, '宿主级监听收到 Esc').toBe(true)
  expect(probe?.prevented, 'virtual tooltip 不消费 Esc（defaultPrevented=false）').toBe(false)
  expect(await page.evaluate((expr) => eval(expr), tipOpen()), '受控 open 不被误关').toBe(true)
})
