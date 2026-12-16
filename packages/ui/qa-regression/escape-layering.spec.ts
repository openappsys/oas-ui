// 回归固化：弹层嵌在 modal/drawer 内按 Esc 必须逐层退出（一次 Esc 只关最上层）。
//
// 历史缺陷族：
// 1) 内层下拉/浮层本地 Esc 分支只 preventDefault 不 stopPropagation，事件仍冒泡到 document
//    → 底层 modal/drawer 的共享 Esc 层把它当「未处理的 Esc」再关一层（一次 Esc 连关多层）；
// 2) popover 的文档级 Esc 监听按注册顺序排在 modal 的共享层之后 → modal 内打开的 popover
//    永远收不到 Esc（modal 先被关掉，弹层悬空）——现 popover/color-picker 开态即压入共享 Esc 层；
// 3) 内层组件关闭态/组合态（IME）不消费 Esc，把底层 modal 一并吞掉或误关。
// 门禁：第一次 Esc 只关弹层，第二次 Esc 才关 modal/drawer；关闭态不吞 Esc；isComposing 两层都不关。
// 4) 嵌套菜单（dropdown/context-menu 内层 oas-menu）：顶层无展开子菜单 / 搜索词为空时纯空操作
//    却无条件 preventDefault 吞掉 Esc → 外层浮层收不到，菜单关不掉（真实焦点在 .menu /
//    .search-input 上按 Esc 必须逐层退出）；
// 5) curtain（aria-modal 模态）shadow/portal 宿主本地拦截 Esc 抢占插槽内 popover 的 Esc 归属权
//    （第一次 Esc 误关 curtain、popover 悬空）——curtain 开态压入共享 Esc 层逐层退出。
import { test, expect } from '@playwright/test'
import { up } from './helpers'

declare global {
  interface Window {
    __ovlHost: (el: Element | null | undefined) => HTMLElement | null
    __ovlRoot: (el: Element | null | undefined) => ShadowRoot | null
    __ovlLight: (el: Element | null | undefined) => Element | null
    __ovlInner: (scope: string, tag: string) => Element | null
  }
}

const MODAL_ID = 'e2e-esc-layer-modal'
const DRAWER_ID = 'e2e-esc-layer-drawer'

type Page = import('@playwright/test').Page

/** modal/drawer 是否可见（visible 属性同步移除 = 已关闭；表达式串，配合 eval 用） */
const modalOpen = (): string => `!!document.querySelector('oas-modal#${MODAL_ID}[visible]')`
const drawerOpen = (): string => `!!document.querySelector('oas-drawer#${DRAWER_ID}[visible]')`

/** 内层组件 open 属性状态（color-picker/popover，表达式串；portal 桥接后按 owner 双位置查询） */
function innerOpenAttr(scope: string, tag: string): string {
  return `(() => { const el = window.__ovlInner('${scope}', '${tag}'); return el != null && el.hasAttribute('open') })()`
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

/** 注入一个打开态 modal，内容为指定标签 + 属性（light DOM 默认插槽）；html 可覆盖默认插槽内容 */
async function mountModalWith(page: Page, tag: string, attrs: Record<string, string>, html?: string): Promise<void> {
  await page.evaluate(
    ({ id, tag, attrs, html }) => {
      document.getElementById(id)?.remove()
      const modal = document.createElement('oas-modal')
      modal.id = id
      modal.setAttribute('title', 'esc-layering')
      modal.setAttribute('visible', '')
      const inner = document.createElement(tag)
      inner.id = 'e2e-esc-inner'
      for (const [k, v] of Object.entries(attrs)) inner.setAttribute(k, v)
      if (html != null) inner.innerHTML = html
      else if (tag === 'oas-popover') inner.innerHTML = '<button>触发</button>'
      modal.appendChild(inner)
      document.body.appendChild(modal)
    },
    { id: MODAL_ID, tag, attrs, html },
  )
  await page.waitForFunction(({ id, tag }) => !!window.__ovlInner(`oas-modal#${id}[visible]`, tag), {
    id: MODAL_ID,
    tag,
  })
  await page.waitForFunction(
    ({ id, tag }) => {
      const el = window.__ovlInner(`oas-modal#${id}`, tag)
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
      inner.id = 'e2e-esc-inner'
      for (const [k, v] of Object.entries(attrs)) inner.setAttribute(k, v)
      drawer.appendChild(inner)
      document.body.appendChild(drawer)
    },
    { id: DRAWER_ID, tag, attrs },
  )
  await page.waitForFunction(
    ({ id, tag }) => {
      const el = window.__ovlInner(`oas-drawer#${id}`, tag)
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
      const el = window.__ovlInner(scope, tag) as HTMLElement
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
      const el = window.__ovlInner(scope, tag) as HTMLElement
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
      const el = window.__ovlInner(scope, tag) as HTMLElement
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
      const el = window.__ovlInner(scope, tag) as HTMLElement
      const input = el.shadowRoot!.querySelector<HTMLInputElement>('.search-input')
      return input != null && el.shadowRoot!.activeElement === input
    },
    { scope, tag },
  )
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.__ovlInner = (scope, tag) => {
      const owner = document.querySelector(scope)
      if (!owner) return null
      const direct = owner.querySelector(tag)
      if (direct) return direct
      const comp = owner.tagName.toLowerCase().replace(/^oas-/, '')
      const host = [...document.querySelectorAll('.oas-portal-' + comp)].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === owner,
      )
      return host ? host.querySelector(tag) : null
    }
    window.__ovlHost = (el) => {
      if (!el) return null
      const comp = el.tagName.toLowerCase().replace(/^oas-/, '')
      const cls = '.oas-portal-' + comp
      // fullscreenElement === owner 时宿主挂在 owner.shadowRoot 直接子级；其余在 document 树
      const inOwnShadow = el.shadowRoot?.querySelector<HTMLElement>(cls)
      if (
        inOwnShadow &&
        (inOwnShadow as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el
      ) {
        return inOwnShadow
      }
      return (
        [...document.querySelectorAll<HTMLElement>(cls)].find(
          (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
        ) ?? null
      )
    }
    window.__ovlRoot = (el) => (el ? (window.__ovlHost(el)?.shadowRoot ?? el.shadowRoot) : null)
    window.__ovlLight = (el) => (el ? (window.__ovlHost(el) ?? el) : null)
  })
})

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
  // modal 打开后宿主直接写 open 展开（不点击 → 焦点保持在 body，模拟 WebKit 点击不移动焦点的形态；
  // 开态展开使 color-picker Esc 层压在已打开的 modal 之上，不依赖初始标记解析先后）
  await mountModalWith(page, 'oas-color-picker', { value: '#0b6cff' })
  await page.evaluate((scope) => {
    window.__ovlInner(scope, 'oas-color-picker')!.setAttribute('open', '')
  }, CP_SCOPE)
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
      const el = window.__ovlInner(scope, tag) as HTMLElement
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

test('modal 内 popover（append-to=body）：开→Esc 关→立即重开→Esc 再关（portal 挂拆往复后 Esc 层栈配平）', async ({
  page,
}) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-modal')
  await mountModalWith(page, 'oas-popover', { title: '浮层', placement: 'bottom', 'append-to': 'body' })
  const openPopover = async (): Promise<void> => {
    await page.evaluate(
      ({ scope, tag }) => {
        const el = window.__ovlInner(scope, tag) as HTMLElement
        el.querySelector<HTMLElement>('button')!.click()
      },
      { scope: POPOVER_SCOPE, tag: 'oas-popover' },
    )
    await page.waitForFunction((expr) => eval(expr) === true, innerOpenAttr(POPOVER_SCOPE, 'oas-popover'), {
      timeout: 5000,
    })
  }
  const escClose = async (): Promise<void> => {
    await page.keyboard.press('Escape')
    await page.waitForFunction((expr) => eval(expr) === false, innerOpenAttr(POPOVER_SCOPE, 'oas-popover'), {
      timeout: 5000,
    })
  }
  // portal 挂载/拆除各跑两轮：wasOpen 与 Esc 层栈按最终 open 态配平（曾失配后重开跳过压层）
  await openPopover()
  await escClose()
  await openPopover()
  await escClose()
  expect(await page.evaluate(modalOpen()), 'popover 往复后 modal 保持打开（Esc 未被吞）').toBe(true)
  await page.waitForFunction(() => document.querySelectorAll('[data-oas-popover-portal]').length === 0, undefined, {
    timeout: 5000,
  })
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

// ===== C1 回归：嵌套 dropdown/context-menu 聚焦内层 oas-menu 按 Esc 关不掉 =====
// 内层菜单顶层无展开子菜单 / 搜索词为空时纯空操作，此前无条件 preventDefault 吞掉事件，
// 冒泡到 document 被 defaultPrevented 拦下，外层 dropdown/context-menu/modal 收不到 Esc。
// 以下用例：真实焦点落进内层 .menu / .search-input，按真实键盘 Esc 逐层退出。

const DROPDOWN_SCOPE = `oas-modal#${MODAL_ID}`
const CTX_SCOPE = `oas-modal#${MODAL_ID}`
const MENU_SCOPE = `oas-modal#${MODAL_ID}`
const CURTAIN_ID = 'e2e-esc-layer-curtain'

const dropdownOpen = (): string => `!!window.__ovlInner('${DROPDOWN_SCOPE}', 'oas-dropdown[open]')`
const curtainOpen = (): string => `!!document.querySelector('oas-curtain#${CURTAIN_ID}[open]')`

/** context-menu 锚点是否已收起（portal="off"，anchor 停在本体 shadow 内；表达式串） */
const ctxClosed = (): string =>
  `(() => { const el = window.__ovlInner('${CTX_SCOPE}', 'oas-context-menu'); const a = el?.shadowRoot?.querySelector('.menu-anchor'); return a == null ? null : a.hasAttribute('hidden') })()`

/** 内层 oas-menu 搜索框当前值（表达式串） */
const menuSearchValue = (): string =>
  `(() => { const el = window.__ovlInner('${MENU_SCOPE}', 'oas-menu'); return el?.shadowRoot?.querySelector('.menu-search-input')?.value ?? null })()`

test('modal 内 dropdown（真实焦点在内层菜单）：Esc 逐层退出', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-modal')
  await mountModalWith(
    page,
    'oas-dropdown',
    {
      items: JSON.stringify([
        { label: '新建', value: 'new' },
        { label: '打开', value: 'open' },
      ]),
    },
    '<button>操作</button>',
  )
  await up(page, '#e2e-esc-inner')
  await page.evaluate((scope) => {
    ;(window.__ovlInner(scope, 'oas-dropdown') as HTMLElement).querySelector<HTMLElement>('button')!.click()
  }, DROPDOWN_SCOPE)
  await page.waitForFunction((expr) => eval(expr) === true, dropdownOpen(), { timeout: 5000 })
  // 真实焦点落进内层菜单（portal 开：anchor 随面板移至 body 级宿主，双位置解析）
  await page.evaluate((scope) => {
    const dd = window.__ovlInner(scope, 'oas-dropdown')!
    const root = dd.shadowRoot!.querySelector('oas-menu')
      ? dd.shadowRoot!
      : document.querySelector('.oas-portal-dropdown')!.shadowRoot!
    ;(root.querySelector('oas-menu')!.shadowRoot!.querySelector('.menu') as HTMLElement).focus()
  }, DROPDOWN_SCOPE)
  expect(await page.evaluate(modalOpen()), '前置：modal 开').toBe(true)

  // 第一次 Esc：焦点在菜单上、无展开子菜单 → 内层零消费，dropdown 共享层关闭菜单，modal 保持
  await page.keyboard.press('Escape')
  expect(await page.evaluate((expr) => eval(expr), dropdownOpen()), '第一次 Esc 只关 dropdown').toBe(false)
  expect(await page.evaluate(modalOpen()), 'modal 保持打开').toBe(true)

  // 第二次 Esc：才关 modal
  await page.keyboard.press('Escape')
  await page.waitForFunction((expr) => !eval(expr), modalOpen(), { timeout: 5000 })
})

test('modal 内 context-menu（真实焦点在内层菜单）：Esc 逐层退出', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-modal')
  await mountModalWith(
    page,
    'oas-context-menu',
    { portal: 'off' },
    '<div tabindex="0" style="width: 80px; height: 32px">目标</div>',
  )
  await up(page, '#e2e-esc-inner')
  // 右键打开（打开即 focusMenu，真实焦点进内层菜单）
  await page.evaluate((scope) => {
    const el = window.__ovlInner(scope, 'oas-context-menu') as HTMLElement
    el.querySelector<HTMLElement>('div')!.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, clientX: 200, clientY: 200 }),
    )
  }, CTX_SCOPE)
  await page.waitForFunction((expr) => eval(expr) === false, ctxClosed(), { timeout: 5000 })
  expect(await page.evaluate(modalOpen()), '前置：modal 开').toBe(true)

  await page.keyboard.press('Escape')
  expect(await page.evaluate((expr) => eval(expr), ctxClosed()), '第一次 Esc 只关 context-menu').toBe(true)
  expect(await page.evaluate(modalOpen()), 'modal 保持打开').toBe(true)

  await page.keyboard.press('Escape')
  await page.waitForFunction((expr) => !eval(expr), modalOpen(), { timeout: 5000 })
})

test('modal 内 searchable menu（真实焦点在搜索框）：Esc 先清词再关 modal', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-modal')
  await mountModalWith(page, 'oas-menu', {
    searchable: '',
    items: JSON.stringify([
      { label: '设置', value: 'settings' },
      { label: '首页', value: 'home' },
    ]),
  })
  await up(page, '#e2e-esc-inner')
  // 真实焦点 + 键入（非空搜索词）
  await page.evaluate((scope) => {
    ;(window.__ovlInner(scope, 'oas-menu')!.shadowRoot!.querySelector('.menu-search-input') as HTMLElement).focus()
  }, MENU_SCOPE)
  await page.keyboard.type('设')
  await page.waitForFunction((expr) => eval(expr) !== '', menuSearchValue(), { timeout: 5000 })
  expect(await page.evaluate(modalOpen()), '前置：modal 开').toBe(true)

  // 第一次 Esc：清空非空搜索词（菜单本地真实消费），modal 保持打开
  await page.keyboard.press('Escape')
  expect(await page.evaluate((expr) => eval(expr), menuSearchValue()), '第一次 Esc 清空搜索词').toBe('')
  expect(await page.evaluate(modalOpen()), 'modal 保持打开').toBe(true)

  // 第二次 Esc：搜索词为空零消费 → modal 层收 Esc 关 modal
  await page.keyboard.press('Escape')
  await page.waitForFunction((expr) => !eval(expr), modalOpen(), { timeout: 5000 })
})

// ===== I2 回归：curtain 本地拦 Esc 抢插槽内 popover 触发器 =====
// curtain 此前在 shadow/portal 宿主上无条件拦截 Esc，插槽内 popover 打开时第一次 Esc
// 误关 curtain、popover 悬空。现 curtain 开态压入共享 Esc 层，逐层退出。
test('curtain 内插槽 popover：Esc 逐层退出（先关 popover 再关 curtain）', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-modal')
  await page.evaluate(
    ({ id }) => {
      document.getElementById(id)?.remove()
      const curtain = document.createElement('oas-curtain')
      curtain.id = id
      curtain.setAttribute('persist', 'false')
      curtain.setAttribute('open', '')
      const pop = document.createElement('oas-popover')
      pop.id = `${id}-pop`
      pop.setAttribute('title', '浮层')
      pop.innerHTML = '<button>触发</button>'
      curtain.appendChild(pop)
      document.body.appendChild(curtain)
    },
    { id: CURTAIN_ID },
  )
  await up(page, `oas-curtain#${CURTAIN_ID}`)
  // 注意：curtain portal 桥接会把 light DOM 插槽内容搬进 body 级宿主（.oas-portal-curtain），
  // 后代查询 `oas-curtain#x oas-popover` 会失效——popover 直接按自身 id 查询。
  // 打开 popover + 聚焦插槽内触发器（模拟真实焦点位；popover Esc 走共享层栈）
  await page.evaluate(
    ({ pid }) => {
      const pop = document.getElementById(pid) as HTMLElement
      pop.querySelector<HTMLElement>('button')!.click()
    },
    { pid: `${CURTAIN_ID}-pop` },
  )
  await page.waitForFunction(
    (pid) => document.getElementById(pid)?.hasAttribute('open') === true,
    `${CURTAIN_ID}-pop`,
    { timeout: 5000 },
  )
  await page.evaluate(
    ({ pid }) => {
      ;(document.getElementById(pid)!.querySelector('button') as HTMLElement).focus()
    },
    { pid: `${CURTAIN_ID}-pop` },
  )
  expect(await page.evaluate(curtainOpen()), '前置：curtain 开').toBe(true)

  // 第一次 Esc：只关 popover，curtain 保持打开
  await page.keyboard.press('Escape')
  expect(
    await page.evaluate((pid) => document.getElementById(pid)?.hasAttribute('open') === true, `${CURTAIN_ID}-pop`),
    '第一次 Esc 只关 popover',
  ).toBe(false)
  expect(await page.evaluate(curtainOpen()), 'curtain 保持打开').toBe(true)

  // 第二次 Esc：才关 curtain
  await page.keyboard.press('Escape')
  await page.waitForFunction((expr) => !eval(expr), curtainOpen(), { timeout: 5000 })
})
