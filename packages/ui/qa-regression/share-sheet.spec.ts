// 复核回归：share-sheet 打开必须有真焦点与宫格；点击渠道派发 oas-select 后自动关闭；Esc 可退出。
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

test('share-sheet 打开 → 焦点入面板 → 点渠道派发并自动关闭 → Esc 关闭', async ({ page }) => {
  await page.goto('/components/share-sheet.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#ss-demo')

  const demo = page.locator('#ss-demo')
  const output = page.locator('#ss-output')
  await expect(demo).not.toHaveAttribute('open', /.*/)

  await page.click('#ss-open')
  await expect(demo).toHaveAttribute('open', '')
  await expect(demo.locator('button.channel')).toHaveCount(5)
  const focused = await demo.evaluate((el) => {
    const root = (el as HTMLElement).shadowRoot!
    return root.activeElement?.className ?? ''
  })
  expect(focused).toContain('channel')

  await demo.locator('button.channel', { hasText: '邮件' }).click()
  await expect(output).toHaveText(/已选择：邮件/)
  await expect(demo).not.toHaveAttribute('open', /.*/)

  // 再次打开并 Esc
  await page.click('#ss-open')
  await expect(demo).toHaveAttribute('open', '')
  await page.keyboard.press('Escape')
  await expect(demo).not.toHaveAttribute('open', /.*/)
  await expect(output).toHaveText(/面板关闭：esc/)
})
