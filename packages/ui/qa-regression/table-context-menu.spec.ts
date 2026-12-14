import { expect, test, type Page } from '@playwright/test'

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

// table 单元格上下文菜单协议（`oas-cell-context`）真实浏览器回归。
//
// 覆盖：鼠标右键 payload（真实矩� / 指针 / 原生菜单不被 table 拦截）、键盘 Shift+F10 与
// ContextMenu 键（pointer = null、anchor = 焦点单元格、宿主 preventDefault 抑制按键默认）、
// windowed 占位行（未装载区域）与数据行绝对行号、组合 demo 流（右键打开业务菜单 → 焦点进菜单 →
// Esc 回表格 → 菜单项动作经 oas-select 回显）。
//
// happy-dom 下已由 oas-table-cell-context.test.ts 覆盖机制层；本 spec 验证真实几何/焦点/原生事件。

const COLUMNS = JSON.stringify([
  { key: 'name', title: '姓名' },
  { key: 'age', title: '年龄', align: 'right' },
])
const DATA = JSON.stringify([
  { name: '张三', age: 30 },
  { name: '李四', age: 25 },
  { name: '王五', age: 35 },
])

async function gotoTablePage(page: Page): Promise<void> {
  await page.goto('/components/table.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => customElements.get('oas-table') != null, null, { timeout: 15000 })
  await page.waitForFunction(() => customElements.get('oas-context-menu') != null, null, { timeout: 15000 })
}

function collectConsoleIssues(page: Page): string[] {
  const issues: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error' || (m.type() === 'warning' && m.text().includes('[oas-')))
      issues.push(`${m.type()}: ${m.text()}`)
  })
  page.on('pageerror', (e) => issues.push(`pageerror: ${e.message}`))
  return issues
}

/** 在页面里挂一个测试夹具表格（不接宿主菜单，用于纯协议断言） */
async function mountFixture(page: Page, attrs: Record<string, string> = {}): Promise<void> {
  await page.evaluate(
    ({ columns, data, attrs }) => {
      const el = document.createElement('oas-table')
      el.id = 'ctx-fixture'
      el.setAttribute('columns', columns)
      el.setAttribute('data', data)
      el.setAttribute('row-key', 'name')
      for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value)
      // 钉在视口左上：e2e 用真实鼠标坐标点击（页面很长，文档流里定位会落在视口外）
      el.style.cssText = 'position:fixed;left:0;top:0;width:720px;z-index:60;background:#fff'
      document.body.appendChild(el)
      const w = window as unknown as { __ctx: unknown[] }
      w.__ctx = []
      el.addEventListener('oas-cell-context', (event) => {
        w.__ctx.push((event as CustomEvent).detail)
      })
    },
    { columns: COLUMNS, data: DATA, attrs },
  )
  await page.waitForFunction(
    () =>
      (document.querySelector('#ctx-fixture') as HTMLElement | null)?.shadowRoot?.querySelectorAll('tbody tr.row')
        .length,
  )
}

const readCtx = (page: Page): Promise<Array<Record<string, unknown>>> =>
  page.evaluate(() => (window as unknown as { __ctx: Array<Record<string, unknown>> }).__ctx)

test('鼠标右键：真实几何 payload、bubbles/composed、table 不拦原生菜单', async ({ page }) => {
  const issues = collectConsoleIssues(page)
  await gotoTablePage(page)
  await mountFixture(page)

  // 页面侧记录原生 contextmenu 是否被 preventDefault（table 的边界契约）
  await page.evaluate(() => {
    const w = window as unknown as { __nativePrevented: boolean | null }
    w.__nativePrevented = null
    document.addEventListener(
      'contextmenu',
      (event) => {
        w.__nativePrevented = event.defaultPrevented
      },
      { passive: true },
    )
  })

  const cell = page.locator('#ctx-fixture td[data-col="age"]').nth(1)
  const box = (await cell.boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' })

  await expect.poll(async () => (await readCtx(page)).length).toBe(1)
  const detail = (await readCtx(page))[0] as {
    rowKey: string
    rowIndex: number
    columnId: string
    columnIndex: number
    row: Record<string, unknown>
    anchor: { x: number; y: number; width: number; height: number }
    pointer: { x: number; y: number } | null
    placeholder: boolean
  }
  expect(detail.rowKey).toBe('李四')
  expect(detail.rowIndex).toBe(1)
  expect(detail.columnId).toBe('age')
  expect(detail.columnIndex).toBe(1)
  expect(detail.row).toEqual({ name: '李四', age: 25 })
  expect(detail.placeholder).toBe(false)
  expect(detail.pointer, '鼠标触发应携带指针坐标').toEqual({
    x: expect.any(Number),
    y: expect.any(Number),
  })
  expect(Math.abs(detail.pointer!.x - (box.x + box.width / 2))).toBeLessThan(5)
  expect(Math.abs(detail.pointer!.y - (box.y + box.height / 2))).toBeLessThan(5)
  // anchor 是真实单元格矩形（宽高为正、与 boundingBox 一致）
  expect(detail.anchor.width).toBeGreaterThan(20)
  expect(detail.anchor.height).toBeGreaterThan(10)
  expect(Math.abs(detail.anchor.x - box.x)).toBeLessThan(1.5)
  expect(Math.abs(detail.anchor.y - box.y)).toBeLessThan(1.5)
  // 组合制边界：没有宿主菜单时 table 不 preventDefault，原生右键菜单保留
  expect(
    await page.evaluate(() => (window as unknown as { __nativePrevented: boolean | null }).__nativePrevented),
  ).toBe(false)
  expect(issues).toEqual([])
})

test('键盘 Shift+F10 / ContextMenu：焦点单元格 anchor、pointer = null、宿主接管抑制原生菜单', async ({ page }) => {
  const issues = collectConsoleIssues(page)
  await gotoTablePage(page)
  await mountFixture(page, { 'grid-navigation': '' })

  // 网格导航：焦点先落在单元格上（roving tabindex 的真实路径）
  await page.evaluate(() => {
    const table = document.querySelector('#ctx-fixture') as HTMLElement & { shadowRoot: ShadowRoot }
    const cell = table.shadowRoot.querySelector('tbody tr.row td[data-col="name"]') as HTMLElement
    cell.focus()
  })
  await page.keyboard.press('Shift+F10')
  await expect.poll(async () => (await readCtx(page)).length).toBe(1)
  const shiftF10 = (await readCtx(page))[0] as { pointer: unknown; anchor: { x: number; y: number }; columnId: string }
  expect(shiftF10.pointer, '键盘触发无指针').toBeNull()
  expect(shiftF10.columnId).toBe('name')
  expect(shiftF10.anchor.x).toBeGreaterThanOrEqual(0)

  // ContextMenu 键 + 宿主 preventDefault：表格据此抑制浏览器原生菜单（keydown 冒泡到 document 时已 defaultPrevented）
  await page.evaluate(() => {
    const w = window as unknown as { __keyDefault: boolean | null }
    w.__keyDefault = null
    document.addEventListener('keydown', (event) => {
      if (event.key === 'ContextMenu') w.__keyDefault = event.defaultPrevented
    })
    const table = document.querySelector('#ctx-fixture') as HTMLElement
    table.addEventListener('oas-cell-context', (event) => event.preventDefault())
  })
  await page.keyboard.press('ContextMenu')
  await expect.poll(async () => (await readCtx(page)).length).toBe(2)
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __keyDefault: boolean | null }).__keyDefault))
    .toBe(true)
  expect(issues).toEqual([])
})

test('windowed：占位行 row = null + placeholder，数据行 rowIndex 与 data-row-index 一致', async ({ page }) => {
  const issues = collectConsoleIssues(page)
  await gotoTablePage(page)

  await page.evaluate(
    ({ columns, data }) => {
      const el = document.createElement('oas-table')
      el.id = 'ctx-windowed'
      el.setAttribute('columns', columns)
      el.setAttribute('row-key', 'name')
      el.setAttribute('windowed', '')
      el.setAttribute('total', '1000')
      el.setAttribute('window-start', '40')
      el.setAttribute('height', '320')
      el.setAttribute('row-height', '36')
      el.setAttribute('data', data)
      el.style.cssText = 'position:fixed;left:0;top:0;width:720px;z-index:60;background:#fff'
      document.body.appendChild(el)
      const w = window as unknown as { __ctx: unknown[] }
      w.__ctx = []
      el.addEventListener('oas-cell-context', (event) => {
        w.__ctx.push((event as CustomEvent).detail)
      })
    },
    { columns: COLUMNS, data: DATA },
  )
  // 先等占位结构就绪（此时切片行在视口外、只有 spacer），再滚到切片位置让数据行进入渲染窗口
  await page.waitForFunction(() =>
    (document.querySelector('#ctx-windowed') as HTMLElement | null)?.shadowRoot?.querySelector('tbody tr.spacer'),
  )
  await page.evaluate(() => {
    const el = document.querySelector('#ctx-windowed') as HTMLElement & { shadowRoot: ShadowRoot }
    const wrap = el.shadowRoot.querySelector('.table-scroll') as HTMLElement
    wrap.scrollTop = 40 * 36
    wrap.dispatchEvent(new Event('scroll'))
  })
  await page.waitForFunction(() =>
    (document.querySelector('#ctx-windowed') as HTMLElement | null)?.shadowRoot?.querySelector('tbody tr.row'),
  )

  // 数据行：绝对行号与 data-row-index 同口径
  const rowCell = page.locator('#ctx-windowed tbody tr.row td[data-col="name"]').first()
  const rowBox = (await rowCell.boundingBox())!
  await page.mouse.click(rowBox.x + 5, rowBox.y + rowBox.height / 2, { button: 'right' })
  await expect.poll(async () => (await readCtx(page)).length).toBe(1)
  const dataDetail = (await readCtx(page))[0] as { rowIndex: number; row: unknown; placeholder: boolean }
  const domRowIndex = await page.evaluate(() => {
    const table = document.querySelector('#ctx-windowed') as HTMLElement & { shadowRoot: ShadowRoot }
    return Number(table.shadowRoot.querySelector('tbody tr.row')?.getAttribute('data-row-index'))
  })
  expect(dataDetail.rowIndex, '绝对数据行号（window-start 偏移）').toBe(domRowIndex)
  expect(dataDetail.rowIndex).toBeGreaterThanOrEqual(40)
  expect(dataDetail.row, '数据行应携带原始行对象（DATA 首行）').toEqual({ name: '张三', age: 30 })
  expect(dataDetail.placeholder).toBe(false)

  // 占位行：spacer 在视口外（窗口外留白），用 DOM 派发确定性触发（与 demo-coverage rightclick 同口径）
  await page.evaluate(() => {
    const el = document.querySelector('#ctx-windowed') as HTMLElement & { shadowRoot: ShadowRoot }
    const spacer = el.shadowRoot.querySelectorAll('tbody tr.spacer td')[0] as HTMLElement
    spacer.dispatchEvent(
      new MouseEvent('contextmenu', {
        bubbles: true,
        composed: true,
        cancelable: true,
        clientX: 10,
        clientY: 10,
        button: 2,
      }),
    )
  })
  await expect.poll(async () => (await readCtx(page)).length).toBe(2)
  const placeholderDetail = (await readCtx(page))[1] as { row: unknown; placeholder: boolean; rowKey: unknown }
  expect(placeholderDetail.placeholder).toBe(true)
  expect(placeholderDetail.row).toBeNull()
  expect(placeholderDetail.rowKey).toBeNull()
  expect(issues).toEqual([])
})

test('组合 demo：右键打开 oas-context-menu → 焦点进菜单 → Esc 回表格 → 菜单项动作回显', async ({ page }) => {
  const issues = collectConsoleIssues(page)
  await gotoTablePage(page)

  // Vue onMounted 里的接线可能晚于首帧（WebKit 实测）：先用一次合成右键确认「demo 已接线」，
  // 再进入真实交互流程（侦测本身会打开并复位菜单，不影响后续断言）
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const table = document.querySelector('#table-context') as (HTMLElement & { shadowRoot: ShadowRoot }) | null
          const cell = table?.shadowRoot?.querySelector('tbody tr.row td[data-col="city"]')
          if (!cell) return false
          cell.dispatchEvent(
            new MouseEvent('contextmenu', {
              bubbles: true,
              composed: true,
              cancelable: true,
              button: 2,
              clientX: 5,
              clientY: 5,
            }),
          )
          const menu = document.querySelector('#table-context-menu')
          const open = !!menu?.hasAttribute('open')
          menu?.removeAttribute('open')
          return open
        }),
      { timeout: 20000 },
    )
    .toBe(true)

  const table = page.locator('#table-context')
  const menu = page.locator('#table-context-menu')
  const state = page.locator('#table-context-state')

  // 右键数据格 → 业务菜单打开（demo 组合链路）。引擎差异：WebKit 的鼠标命中测试在长文档里
  // 可能落空（实测 mousedown 目标为 html），真实鼠标路径已由本文件首个用例在固定定位夹具上覆盖；
  // 这里用 DOM 派发确定性触发同一协议（与 demo-coverage 的 rightclick 同口径）。
  await page.evaluate(() => {
    const tableEl = document.querySelector('#table-context') as HTMLElement & { shadowRoot: ShadowRoot }
    const cell = tableEl.shadowRoot.querySelector('tbody tr.row td[data-col="city"]')
    cell?.dispatchEvent(
      new MouseEvent('contextmenu', {
        bubbles: true,
        composed: true,
        cancelable: true,
        button: 2,
        clientX: 40,
        clientY: 40,
      }),
    )
  })
  await expect(menu).toHaveAttribute('open', '')
  await expect(state).toContainText('张三')
  await expect(state).toContainText('city')

  // 焦点归属菜单：菜单内部容器获得焦点（不越权抢表格焦点）
  const focusInMenu = await page.evaluate(() => {
    const menuEl = document.querySelector('#table-context-menu') as HTMLElement & { shadowRoot: ShadowRoot }
    return !!menuEl.shadowRoot.activeElement
  })
  expect(focusInMenu, '打开后焦点进入菜单').toBe(true)

  // Esc → 菜单关闭、焦点回单元格
  await page.keyboard.press('Escape')
  await expect(menu).not.toHaveAttribute('open', '')
  const focusBack = await page.evaluate(() => {
    const tableEl = document.querySelector('#table-context') as HTMLElement & { shadowRoot: ShadowRoot }
    const active = tableEl.shadowRoot.activeElement
    return { tag: active?.tagName ?? '', col: active?.getAttribute('data-col') ?? '' }
  })
  expect(focusBack.tag).toBe('TD')
  expect(focusBack.col).toBe('city')

  // 再次右键 → 点菜单项 → 动作经 oas-select 回显（危险项也能点，仅样式区分）
  await page.evaluate(() => {
    const tableEl = document.querySelector('#table-context') as HTMLElement & { shadowRoot: ShadowRoot }
    const cell = tableEl.shadowRoot.querySelector('tbody tr.row td[data-col="city"]')
    cell?.dispatchEvent(
      new MouseEvent('contextmenu', {
        bubbles: true,
        composed: true,
        cancelable: true,
        button: 2,
        clientX: 40,
        clientY: 40,
      }),
    )
  })
  await expect(menu).toHaveAttribute('open', '')
  await page.locator('#table-context-menu oas-menu li.item').first().click()
  await expect(menu).not.toHaveAttribute('open', '')
  await expect(state).toContainText('已选')
  await expect(state).toContainText('detail')

  expect(issues).toEqual([])
})
