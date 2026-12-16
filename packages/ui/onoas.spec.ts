import { test, expect } from '@playwright/test'

// 交互/协议验真套件：浮层组件 portal 缺省开启后面板搬进 body 级宿主，组件内 shadow 作用域
// 的 locator（如 oas-popconfirm [part="popover"]）会落空。本套件验证的是交互语义与 onoas
// 协议（与挂载位置无关），统一 patch portal=off 维持原位路径；portal 流由 portal-regression
// 与各组件 portal 专属回归覆盖（对齐遗留流程套件先例）。动态创建实例同纳入。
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

async function openReady(page: import('@playwright/test').Page, url: string, selector: string): Promise<void> {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 })
  // 自定义元素注册/升级是异步的（并行负载下可能远超 1s）：等到目标组件 shadowRoot
  // 就绪再交互，否则点击会落在未升级元素上、事件丢失
  await page.waitForFunction(
    (sel) => {
      const el = document.querySelector(sel)
      return el instanceof HTMLElement && el.shadowRoot !== null
    },
    selector,
    { timeout: 15000 },
  )
}

test('onoas-* 属性绑定 CustomEvent（modal 事件反馈 demo）', async ({ page }) => {
  await openReady(page, '/components/modal.html', 'oas-modal[id="modal-event"]')
  // 点击「事件反馈」demo 的打开按钮（modal 页 demo 块已增多，不按索引取按钮）
  const openBtn = page.locator('oas-button', { hasText: '打开并监听事件' })
  await openBtn.click()
  const dialog = page.locator('oas-modal[id="modal-event"]')
  await expect(dialog).toHaveAttribute('visible', '')
  // 点确定 → onoas-ok → closeModal + message.success
  await page.locator('.oas-portal-modal button').filter({ hasText: '确定' }).click()
  await expect(dialog).not.toHaveAttribute('visible', '')
  // message 已弹出
  await expect(page.locator('[data-oas-message], oas-message, .oas-message').first()).toBeVisible()
})

test('popconfirm onoas-ok 触发（气泡确认）', async ({ page }) => {
  await openReady(page, '/components/popconfirm.html', 'oas-popconfirm')
  const trigger = page.locator('oas-popconfirm').first().locator('oas-button').first()
  await trigger.click()
  const pop = page.locator('oas-popconfirm').first().locator('[part="popover"]')
  await expect(pop).toHaveAttribute('aria-hidden', 'false', { timeout: 10000 })
  await pop.locator('[part="ok"]').click()
  await expect(pop).toHaveAttribute('aria-hidden', 'true')
})
