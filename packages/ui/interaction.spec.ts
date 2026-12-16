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

// 交互验真（最新构建下运行）：
// 1. modal：✕ / Esc / 遮罩关闭
// 2. drawer：✕ / Esc / 遮罩关闭
// 3. popconfirm：确定/取消关闭气泡（含键盘/脚本激活的合成 click 场景）
// 4. splitter：鼠标拖拽改变 percent
// 5. image：preview 点击派发 oas-preview
async function openReady(page: import('@playwright/test').Page, url: string, ready: string): Promise<void> {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 })
  // 等待自定义元素升级完成（shadowRoot 就绪）——仅等 attached 在并行负载下
  // 会过早（元素已存在但 JS 尚未注册/升级），点击落在未升级元素上事件丢失
  await page.waitForFunction(
    (sel) => {
      const el = document.querySelector(sel)
      return el instanceof HTMLElement && el.shadowRoot !== null
    },
    ready,
    { timeout: 15000 },
  )
}

test.describe('反馈/布局组件交互验真（最新构建）', () => {
  test('modal：基础 demo 点 ✕ / Esc / 遮罩均移除 visible', async ({ page }) => {
    await openReady(page, '/components/modal.html', 'oas-button')
    const modal = page.locator('oas-modal[id="modal-basic"]')
    const openBtn = page.locator('oas-button', { hasText: '打开对话框' }).first()

    // ✕
    await openBtn.click()
    await expect(modal).toHaveAttribute('visible', '')
    await page.locator('.oas-portal-modal [part="close"]').click()
    await expect(modal).not.toHaveAttribute('visible', '')

    // Esc
    await openBtn.click()
    await expect(modal).toHaveAttribute('visible', '')
    await page.keyboard.press('Escape')
    await expect(modal).not.toHaveAttribute('visible', '')

    // 遮罩
    await openBtn.click()
    await expect(modal).toHaveAttribute('visible', '')
    await page.locator('.oas-portal-modal .mask').click({ position: { x: 5, y: 5 } })
    await expect(modal).not.toHaveAttribute('visible', '')
  })

  test('drawer：基础 demo 点 ✕ / Esc / 遮罩均移除 visible', async ({ page }) => {
    await openReady(page, '/components/drawer.html', 'oas-button')
    const drawer = page.locator('oas-drawer[id="drawer-right"]')
    const openBtn = page.locator('oas-button', { hasText: '右侧抽屉' }).first()

    // ✕
    await openBtn.click()
    await expect(drawer).toHaveAttribute('visible', '')
    await page.locator('.oas-portal-drawer [part="close"]').click()
    await expect(drawer).not.toHaveAttribute('visible', '')

    // Esc
    await openBtn.click()
    await expect(drawer).toHaveAttribute('visible', '')
    await page.keyboard.press('Escape')
    await expect(drawer).not.toHaveAttribute('visible', '')

    // 遮罩
    await openBtn.click()
    await expect(drawer).toHaveAttribute('visible', '')
    await page.locator('.oas-portal-drawer .mask').click({ position: { x: 5, y: 5 } })
    await expect(drawer).not.toHaveAttribute('visible', '')
  })

  test('popconfirm：点确定/取消均关闭气泡，键盘 Enter 激活也不误翻转', async ({ page }) => {
    await openReady(page, '/components/popconfirm.html', 'oas-popconfirm')
    const pc = page.locator('oas-popconfirm').first()
    const trigger = pc.locator('oas-button').first()
    const pop = pc.locator('[part="popover"]')

    await trigger.click()
    await expect(pop).toHaveAttribute('aria-hidden', 'false', { timeout: 10000 })
    await pop.locator('[part="ok"]').click()
    await expect(pop).toHaveAttribute('aria-hidden', 'true')
    await expect(pc).not.toHaveAttribute('open', '')

    await trigger.click()
    await expect(pop).toHaveAttribute('aria-hidden', 'false', { timeout: 10000 })
    await pop.locator('[part="cancel"]').click()
    await expect(pop).toHaveAttribute('aria-hidden', 'true')
    await expect(pc).not.toHaveAttribute('open', '')

    // 键盘 Enter 激活 ok（派发合成 click，composed=false）不应误翻转
    await trigger.click()
    await expect(pop).toHaveAttribute('aria-hidden', 'false', { timeout: 10000 })
    await pop.locator('[part="ok"]').focus()
    await page.keyboard.press('Enter')
    await expect(pop).toHaveAttribute('aria-hidden', 'true')
    await expect(pc).not.toHaveAttribute('open', '')
  })

  test('splitter：鼠标拖拽分隔条改变 percent 并更新展示', async ({ page }) => {
    await openReady(page, '/components/splitter.html', 'oas-splitter')
    const splitter = page.locator('oas-splitter[id="splitter-demo"]')
    await expect(splitter).toHaveAttribute('percent', '50')

    const bar = splitter.locator('[part="splitter"]')
    await bar.scrollIntoViewIfNeeded()
    const box = await bar.boundingBox()
    await expect(bar).toBeVisible()
    const cx = box!.x + box!.width / 2
    const cy = box!.y + box!.height / 2
    await page.mouse.move(cx, cy)
    await page.mouse.down()
    await page.mouse.move(cx + 60, cy, { steps: 5 })
    await page.mouse.up()

    const percent = Number(await splitter.getAttribute('percent'))
    expect(percent).toBeGreaterThan(50)
    await expect(page.locator('#splitter-info')).toContainText('左侧占比：')
  })

  test('image：点击 preview 图片派发 oas-preview 并给出提示', async ({ page }) => {
    await openReady(page, '/components/image.html', 'oas-image')
    const logs: string[] = []
    page.on('console', (msg) => {
      if (msg.type() === 'log') logs.push(msg.text())
    })
    const img = page.locator('oas-image[id="image-preview"]')
    await img.locator('.previewable').click()
    await expect.poll(() => logs.some((l) => l.includes('oas-preview'))).toBe(true)
  })
})
