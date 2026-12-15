// 回归固化：弹层嵌在 modal/drawer 内按 Esc 必须逐层退出（一次 Esc 只关最上层）。
//
// 历史缺陷族：
// 1) 内层下拉/浮层本地 Esc 分支只 preventDefault 不 stopPropagation，事件仍冒泡到 document
//    → 底层 modal/drawer 的共享 Esc 层把它当「未处理的 Esc」再关一层（一次 Esc 连关多层）；
// 2) popover 的文档级 Esc 监听按注册顺序排在 modal 的共享层之后 → modal 内打开的 popover
//    永远收不到 Esc（modal 先被关掉，弹层悬空）——现 popover/color-picker 开态即压入共享 Esc 层；
// 3) 内层组件关闭态/组合态（IME）不消费 Esc，把底层 modal 一并吞掉或误关。
// 门禁：第一次 Esc 只关弹层，第二次 Esc 才关 modal/drawer；关闭态不吞 Esc；isComposing 两层都不关。
import { test, expect } from '@playwright/test'
import { up } from './helpers'

const MODAL_ID = 'e2e-esc-layer-modal'
const DRAWER_ID = 'e2e-esc-layer-drawer'

type Page = import('@playwright/test').Page

/** modal/drawer 是否可见（visible 属性同步移除 = 已关闭；表达式串，配合 eval 用） */
const modalOpen = (): string => `!!document.querySelector('oas-modal#${MODAL_ID}[visible]')`
const drawerOpen = (): string => `!!document.querySelector('oas-drawer#${DRAWER_ID}[visible]')`

/** 内层组件 open 属性状态（color-picker/popover，表达式串） */
function innerOpenAttr(scope: string, tag: string): string {
  return `(() => { const el = document.querySelector('${scope} ${tag}'); return el != null && el.hasAttribute('open') })()`
}

const SELECT_SCOPE = `oas-modal#${MODAL_ID}`
const CP_SCOPE = `oas-modal#${MODAL_ID}`
const POPOVER_SCOPE = `oas-modal#${MODAL_ID}`
const DP_SCOPE = `oas-modal#${MODAL_ID}`
const DRAWER_SCOPE = `oas-drawer#${DRAWER_ID}`

const SELECT_OPTIONS = JSON.stringify([
  { label: '苹果', value: 'apple' },
  { label: '香蕉', value: 'banana' },
])

/** 注入一个打开态 modal，内容为指定标签 + 属性（light DOM 默认插槽） */
async function mountModalWith(page: Page, tag: string, attrs: Record<string, string>): Promise<void> {
  await page.evaluate(
    ({ id, tag, attrs }) => {
      document.getElementById(id)?.remove()
      const modal = document.createElement('oas-modal')
      modal.id = id
      modal.setAttribute('title', 'esc-layering')
      modal.setAttribute('visible', '')
      const inner = document.createElement(tag)
      for (const [k, v] of Object.entries(attrs)) inner.setAttribute(k, v)
      if (tag === 'oas-popover') inner.innerHTML = '<button>触发</button>'
      modal.appendChild(inner)
      document.body.appendChild(modal)
    },
    { id: MODAL_ID, tag, attrs },
  )
  await page.waitForFunction(({ id, tag }) => !!document.querySelector(`oas-modal#${id}[visible] ${tag}`), {
    id: MODAL_ID,
    tag,
  })
  await page.waitForFunction(
    ({ id, tag }) => {
      const el = document.querySelector(`oas-modal#${id} ${tag}`)
      return el != null && (el as HTMLElement).shadowRoot != null
    },
    { id: MODAL_ID, tag },
  )
}

/** 注入一个打开态 drawer，内容为指定标签 + 属性 */
async function mountDrawerWith(page: Page, tag: string, attrs: Record<string, string>): Promise<void> {
  await page.evaluate(
    ({ id, tag, attrs }) => {
      document.getElementById(id)?.remove()
      const drawer = document.createElement('oas-drawer')
      drawer.id = id
      drawer.setAttribute('visible', '')
      const inner = document.createElement(tag)
      for (const [k, v] of Object.entries(attrs)) inner.setAttribute(k, v)
      drawer.appendChild(inner)
      document.body.appendChild(drawer)
    },
    { id: DRAWER_ID, tag, attrs },
  )
  await page.waitForFunction(
    ({ id, tag }) => {
      const el = document.querySelector(`oas-drawer#${id} ${tag}`)
      return el != null && (el as HTMLElement).shadowRoot != null
    },
    { id: DRAWER_ID, tag },
  )
}

/** 点击内层组件 trigger（modal/drawer 的 light DOM 插槽内，穿 shadow 查询）；可显式聚焦 */
async function clickInnerTrigger(
  page: Page,
  scope: string,
  tag: string,
  innerSel: string,
  focus = false,
): Promise<void> {
  await page.evaluate(
    ({ scope, tag, innerSel, focus }) => {
      const el = document.querySelector(`${scope} ${tag}`) as HTMLElement
      const t = el.shadowRoot!.querySelector<HTMLElement>(innerSel)!
      t.click()
      if (focus) t.focus()
    },
    { scope, tag, innerSel, focus },
  )
}

/** 等待内层组件 trigger 的 aria-expanded 达到期望值 */
async function waitExpanded(page: Page, scope: string, tag: string, want: string): Promise<void> {
  await page.waitForFunction(
    ({ scope, tag, want }) => {
      const el = document.querySelector(`${scope} ${tag}`) as HTMLElement
      const t = el.shadowRoot!.querySelector('[aria-expanded]')
      return t != null && t.getAttribute('aria-expanded') === want
    },
    { scope, tag, want },
  )
}

/** 读取内层组件 trigger 的 aria-expanded */
async function innerExpanded(page: Page, scope: string, tag: string): Promise<string | null> {
  return page.evaluate(
    ({ scope, tag }) => {
      const el = document.querySelector(`${scope} ${tag}`) as HTMLElement
      const t = el.shadowRoot!.querySelector('[aria-expanded]')
      return t?.getAttribute('aria-expanded') ?? null
    },
    { scope, tag },
  )
}

/** 打开 searchable select（搜索框聚焦由组件完成，跨引擎确定性）并等面板展开 */
async function openSearchableSelect(page: Page, scope: string, tag = 'oas-select'): Promise<void> {
  await clickInnerTrigger(page, scope, tag, 'button[part="trigger"]')
  await waitExpanded(page, scope, tag, 'true')
  await page.waitForFunction(
    ({ scope, tag }) => {
      const el = document.querySelector(`${scope} ${tag}`) as HTMLElement
      const input = el.shadowRoot!.querySelector<HTMLInputElement>('.search-input')
      return input != null && el.shadowRoot!.activeElement === input
    },
    { scope, tag },
  )
}

test('modal 内 searchable select：Esc 逐层退出（先关面板再关 modal）', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-modal')
  await mountModalWith(page, 'oas-select', { searchable: '', portal: 'off', options: SELECT_OPTIONS })
  await openSearchableSelect(page, SELECT_SCOPE)
  expect(await page.evaluate(modalOpen()), '前置：modal 开').toBe(true)

  // 第一次 Esc：只关 select 面板（搜索框聚焦 → 本地通道消费），modal 保持打开
  await page.keyboard.press('Escape')
  expect(await innerExpanded(page, SELECT_SCOPE, 'oas-select'), '第一次 Esc 只关面板').toBe('false')
  expect(await page.evaluate(modalOpen()), 'modal 保持打开').toBe(true)

  // 第二次 Esc：焦点已回落 trigger（面板已关，不吞 Esc）→ modal 关闭
  await page.keyboard.press('Escape')
  await page.waitForFunction((expr) => !eval(expr), modalOpen(), { timeout: 5000 })
})

test('modal 内已收起的 select（焦点在 trigger）：Esc 直接关 modal（关闭态不吞 Esc）', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-modal')
  await mountModalWith(page, 'oas-select', { searchable: '', portal: 'off', options: SELECT_OPTIONS })
  await openSearchableSelect(page, SELECT_SCOPE)
  // trigger 点击收面板，焦点留在 trigger
  await clickInnerTrigger(page, SELECT_SCOPE, 'oas-select', 'button[part="trigger"]', true)
  await waitExpanded(page, SELECT_SCOPE, 'oas-select', 'false')

  await page.keyboard.press('Escape')
  await page.waitForFunction((expr) => !eval(expr), modalOpen(), { timeout: 5000 })
})

test('modal 内 color-picker：Esc 逐层退出（先关色板面板再关 modal）', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-modal')
  await mountModalWith(page, 'oas-color-picker', { value: '#0b6cff' })
  await clickInnerTrigger(page, CP_SCOPE, 'oas-color-picker', 'button[part="trigger"]')
  await page.waitForFunction((expr) => eval(expr) === true, innerOpenAttr(CP_SCOPE, 'oas-color-picker'), {
    timeout: 5000,
  })

  await page.keyboard.press('Escape')
  expect(await page.evaluate((expr) => eval(expr), innerOpenAttr(CP_SCOPE, 'oas-color-picker'))).toBe(false)
  expect(await page.evaluate(modalOpen()), '第一次 Esc 只关 color-picker，modal 保持打开').toBe(true)

  await page.keyboard.press('Escape')
  await page.waitForFunction((expr) => !eval(expr), modalOpen(), { timeout: 5000 })
})

test('modal 内 color-picker 焦点悬空 body（WebKit 点击不聚焦形态）：Esc 只关 color-picker', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-modal')
  // 宿主直接写 open 展开（不点击 → 焦点保持在 body，模拟 WebKit 点击不移动焦点的形态）
  await mountModalWith(page, 'oas-color-picker', { value: '#0b6cff', open: '' })
  await page.waitForFunction((expr) => eval(expr) === true, innerOpenAttr(CP_SCOPE, 'oas-color-picker'), {
    timeout: 5000,
  })
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.())

  await page.keyboard.press('Escape')
  await page.waitForFunction((expr) => eval(expr) === false, innerOpenAttr(CP_SCOPE, 'oas-color-picker'), {
    timeout: 5000,
  })
  expect(await page.evaluate(modalOpen()), 'modal 保持打开').toBe(true)

  await page.keyboard.press('Escape')
  await page.waitForFunction((expr) => !eval(expr), modalOpen(), { timeout: 5000 })
})

test('modal 内 popover：Esc 逐层退出（先关面板再关 modal）', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-modal')
  await mountModalWith(page, 'oas-popover', { title: '浮层', placement: 'bottom' })
  // 点击触发按钮（popover 的默认插槽 button；焦点是否移动不影响——popover Esc 走共享层栈）
  await page.evaluate(
    ({ scope, tag }) => {
      const el = document.querySelector(`${scope} ${tag}`) as HTMLElement
      el.querySelector<HTMLElement>('button')!.click()
    },
    { scope: POPOVER_SCOPE, tag: 'oas-popover' },
  )
  await page.waitForFunction((expr) => eval(expr) === true, innerOpenAttr(POPOVER_SCOPE, 'oas-popover'), {
    timeout: 5000,
  })

  await page.keyboard.press('Escape')
  expect(await page.evaluate((expr) => eval(expr), innerOpenAttr(POPOVER_SCOPE, 'oas-popover'))).toBe(false)
  expect(await page.evaluate(modalOpen()), '第一次 Esc 只关 popover，modal 保持打开').toBe(true)

  await page.keyboard.press('Escape')
  await page.waitForFunction((expr) => !eval(expr), modalOpen(), { timeout: 5000 })
})

test('modal 内 date-picker：Esc 逐层退出（先关日历面板再关 modal）', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-modal')
  await mountModalWith(page, 'oas-date-picker', { portal: 'off' })
  // 点击展开并聚焦输入框（真实键盘 Esc 走 trigger 通道；不依赖点击聚焦的平台行为）
  await clickInnerTrigger(page, DP_SCOPE, 'oas-date-picker', 'input[part="trigger"]', true)
  await waitExpanded(page, DP_SCOPE, 'oas-date-picker', 'true')

  await page.keyboard.press('Escape')
  expect(await innerExpanded(page, DP_SCOPE, 'oas-date-picker'), '第一次 Esc 只关日历面板').toBe('false')
  expect(await page.evaluate(modalOpen()), 'modal 保持打开').toBe(true)

  await page.keyboard.press('Escape')
  await page.waitForFunction((expr) => !eval(expr), modalOpen(), { timeout: 5000 })
})

test('drawer 内 color-picker：Esc 逐层退出', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-modal')
  await mountDrawerWith(page, 'oas-color-picker', { value: '#0b6cff' })
  await clickInnerTrigger(page, DRAWER_SCOPE, 'oas-color-picker', 'button[part="trigger"]')
  await page.waitForFunction((expr) => eval(expr) === true, innerOpenAttr(DRAWER_SCOPE, 'oas-color-picker'), {
    timeout: 5000,
  })

  await page.keyboard.press('Escape')
  await page.waitForFunction((expr) => eval(expr) === false, innerOpenAttr(DRAWER_SCOPE, 'oas-color-picker'), {
    timeout: 5000,
  })
  expect(await page.evaluate(drawerOpen()), 'drawer 保持打开').toBe(true)

  await page.keyboard.press('Escape')
  await page.waitForFunction((expr) => !eval(expr), drawerOpen(), { timeout: 5000 })
})

test('drawer 内 searchable select：Esc 逐层退出', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-modal')
  await mountDrawerWith(page, 'oas-select', { searchable: '', portal: 'off', options: SELECT_OPTIONS })
  await openSearchableSelect(page, DRAWER_SCOPE)

  await page.keyboard.press('Escape')
  expect(await innerExpanded(page, DRAWER_SCOPE, 'oas-select'), '第一次 Esc 只关面板').toBe('false')
  expect(await page.evaluate(drawerOpen()), 'drawer 保持打开').toBe(true)

  await page.keyboard.press('Escape')
  await page.waitForFunction((expr) => !eval(expr), drawerOpen(), { timeout: 5000 })
})

test('isComposing 的 Esc 两层都不关（IME 组合取消组词）', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-modal')
  await mountModalWith(page, 'oas-color-picker', { value: '#0b6cff', open: '' })
  await page.waitForFunction((expr) => eval(expr) === true, innerOpenAttr(CP_SCOPE, 'oas-color-picker'), {
    timeout: 5000,
  })

  // 合成 isComposing keydown（焦点在 body，经 document 冒泡；两层通道都应拒绝消费）
  await page.evaluate(() => {
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true, cancelable: true }),
    )
  })
  expect(await page.evaluate((expr) => eval(expr), innerOpenAttr(CP_SCOPE, 'oas-color-picker'))).toBe(true)
  expect(await page.evaluate(modalOpen()), 'color-picker 与 modal 两层都保持打开').toBe(true)
})
