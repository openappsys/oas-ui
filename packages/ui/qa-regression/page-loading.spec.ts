// 复核回归：page-loading 必须真正全屏遮住页面、按 close() 关闭并派发 oas-close（编程关闭可达）。
import { test, expect } from '@playwright/test'
import { up } from './helpers'

// 遗留流程套件：浮层组件 portal 缺省开启后，本套件维持原位路径覆盖（面板驻留组件
// shadow，shadow 作用域查询/几何断言才成立）。默认 portal 流由各组件 portal 专属回归覆盖
// （对齐 select / select-portal 先例）。全部已接线标签统一 patch；动态创建的实例也纳入：
// document 级 MutationObserver 在节点插入瞬间打上 portal="off"。
const PORTAL_TAGS = [
  'oas-select',
  'oas-dropdown',
  'oas-date-picker',
  'oas-time-picker',
  'oas-tree-select',
  'oas-cascader',
  'oas-combobox',
  'oas-auto-complete',
  'oas-mentions',
  'oas-popconfirm',
  'oas-context-menu',
  'oas-bottom-sheet',
  'oas-curtain',
  'oas-share-sheet',
  'oas-page-loading',
  'oas-backdrop',
  'oas-coupon',
  'oas-filter',
  'oas-avatar-group',
  'oas-chart',
  'oas-kanban',
  'oas-table',
]
test.beforeEach(async ({ page }) => {
  await page.addInitScript((tags) => {
    const obs = new MutationObserver((muts) => {
      for (const m of muts) {
        for (const n of m.addedNodes) {
          if (n instanceof Element) patchTree(n)
        }
      }
    })
    // 穿透 open shadow：字段在宿主组件 shadow 内动态创建时（如 schema-form），document 级
    // MutationObserver 够不到 shadow 边界——attachShadow hook + 递归穿透给所有 open shadow 挂观察
    const patchTree = (root: ParentNode) => {
      if (root instanceof Element && tags.includes(root.localName)) root.setAttribute('portal', 'off')
      for (const tag of tags) root.querySelectorAll?.(tag).forEach((el) => el.setAttribute('portal', 'off'))
      const nodes: ParentNode[] = [root, ...Array.from(root.querySelectorAll?.('*') ?? [])]
      for (const node of nodes) {
        if (node instanceof Element && node.shadowRoot) {
          patchTree(node.shadowRoot)
          obs.observe(node.shadowRoot, { childList: true, subtree: true })
        }
      }
    }
    const origAttach = Element.prototype.attachShadow
    Element.prototype.attachShadow = function (init: ShadowRootInit) {
      const root = origAttach.call(this, init)
      if (init.mode === 'open') {
        obs.observe(root, { childList: true, subtree: true })
        queueMicrotask(() => patchTree(root))
      }
      return root
    }
    obs.observe(document, { childList: true, subtree: true })
    patchTree(document)
  }, PORTAL_TAGS)
})

test('page-loading 打开可见全屏遮罩，自动 close() 后消失且派发 oas-close', async ({ page }) => {
  await page.goto('/components/page-loading.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#pl-demo')

  const demo = page.locator('#pl-demo')
  const mask = demo.locator('[part="mask"]')
  await expect(mask).toBeHidden()

  await page.click('#pl-spinner')
  await expect(mask).toBeVisible()
  const covered = await page.evaluate(() => {
    const host = document.querySelector('#pl-demo') as HTMLElement
    const mask = host.shadowRoot!.querySelector('[part="mask"]') as HTMLElement
    const r = mask.getBoundingClientRect()
    return { w: r.width, h: r.height, position: getComputedStyle(mask).position }
  })
  expect(covered.position).toBe('fixed')
  expect(covered.w).toBeGreaterThan(300)
  expect(covered.h).toBeGreaterThan(300)

  await expect.poll(() => demo.getAttribute('open'), { timeout: 6000 }).toBeNull()
  await expect(mask).toBeHidden()
  await expect(page.locator('#pl-output')).toHaveText(/oas-close 已派发/)

  // 进度形态：宽高同步推进后关闭
  await page.click('#pl-progress')
  await expect(mask).toBeVisible()
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const host = document.querySelector('#pl-demo') as HTMLElement
          const bar = host.shadowRoot!.querySelector('[part="bar"]') as HTMLElement
          return parseFloat(bar.style.width) || 0
        }),
      { timeout: 4000 },
    )
    .toBeGreaterThan(1)
  await expect.poll(() => demo.getAttribute('open'), { timeout: 6000 }).toBeNull()
})
