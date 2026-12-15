// 回归：虚拟承载态（virtual）面板选项行渲染在嵌套 oas-virtual-list 的内层 shadow——
// 输入框写跨 shadow 的 aria-activedescendant 不被 AT 解析（悬空 IDREF，axe
// aria-valid-attr-value 口径）。虚拟承载态一律不写（与 portal 无关），高亮播报改走
// 常驻 .a11y-live；非虚拟同树保留 activedescendant。另固化：开态 Esc 消费
// （preventDefault + stopPropagation）——嵌在 modal 内时一次 Esc 只关下拉，modal 保持打开。

import { test, expect } from '@playwright/test'

const OPTIONS_120 = JSON.stringify(Array.from({ length: 120 }, (_, i) => ({ label: `选项 ${i}`, value: `v${i}` })))
const OPTIONS_3 = JSON.stringify([
  { label: '苹果', value: 'apple' },
  { label: '香蕉', value: 'banana' },
  { label: '橙子', value: 'orange' },
])

type Tag = 'oas-combobox' | 'oas-auto-complete'

/** 页面内挂载一个组件实例（fixed 定位避开 navbar/sidebar 与其他实例），等待 upgrade 完成。
 * top 由调用方错开：同页多实例垂直间隔 ≥320px（单实例展开面板约占 280px 高） */
async function mountInstance(
  page: import('@playwright/test').Page,
  tag: Tag,
  id: string,
  attrs: Record<string, string>,
  options: string,
  top = 150,
): Promise<void> {
  await page.waitForFunction((t) => customElements.get(t) != null, tag, { timeout: 15000 })
  await page.evaluate(
    ({ tag, id, attrs, options, top }) => {
      document.getElementById(id)?.remove()
      const el = document.createElement(tag)
      el.id = id
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
      el.setAttribute('options', options)
      el.style.cssText = `position:fixed;top:${top}px;left:340px;width:280px;z-index:2147483647;`
      document.body.appendChild(el)
    },
    { tag, id, attrs, options, top },
  )
  await page.waitForSelector(`#${id}`, { state: 'attached', timeout: 15000 })
  await page.waitForFunction((i) => document.querySelector(`#${i}`)?.shadowRoot != null, id, { timeout: 15000 })
}

/** combobox：点击输入框聚焦展开（聚焦即展开语义），连按 N 次 ArrowDown */
async function driveCombobox(page: import('@playwright/test').Page, id: string, downs: number): Promise<void> {
  await page.locator(`#${id} input`).click()
  await page.waitForFunction(
    (i) =>
      document.querySelector(`#${i}`)!.shadowRoot!.querySelector('input')!.getAttribute('aria-expanded') === 'true',
    id,
    { timeout: 5000 },
  )
  for (let k = 0; k < downs; k++) await page.keyboard.press('ArrowDown')
}

/** auto-complete：点击聚焦后首按 ArrowDown 展开（activeIndex 落 0），此后每次移动一位 */
async function driveAutoComplete(page: import('@playwright/test').Page, id: string, downs: number): Promise<void> {
  await page.locator(`#${id} input`).click()
  await page.keyboard.press('ArrowDown')
  await page.waitForFunction(
    (i) =>
      document.querySelector(`#${i}`)!.shadowRoot!.querySelector('input')!.getAttribute('aria-expanded') === 'true',
    id,
    { timeout: 5000 },
  )
  for (let k = 1; k < downs; k++) await page.keyboard.press('ArrowDown')
}

/** 读取组件的 activedescendant / live region / 虚拟视口滚动状态（portal 感知：portal=on 时
 * 面板随 dropdown 搬进 body 级宿主 shadow，vlist 要到宿主里找；live region 恒驻组件自身 shadow） */
function readA11yState(
  page: import('@playwright/test').Page,
  id: string,
): Promise<{
  activedescendant: string | null
  liveText: string | null
  scrollTop: number
  /** vlist viewport 实测高度（缺省下拉高度 240，scrollActiveIntoView 贴底对齐的 vh 项） */
  vh: number
  /** 当前高亮行 data-index（虚拟承载态高亮行在 vlist 内层 shadow） */
  activeIndex: number
}> {
  return page.evaluate((i) => {
    const el = document.querySelector(`#${i}`)!
    const root = el.shadowRoot!
    const findVlist = (): Element | null => {
      const own = root.querySelector('oas-virtual-list')
      if (own) return own
      // portal 宿主（body 级）：按 owner 反向引用匹配本实例（多实例安全，对齐单测 panelRootOf 口径）
      for (const h of document.querySelectorAll<HTMLElement>('.oas-portal-combobox, .oas-portal-auto-complete')) {
        const owner = (h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner
        if (owner !== el) continue
        const v = h.querySelector('oas-virtual-list') ?? h.shadowRoot?.querySelector('oas-virtual-list')
        if (v) return v
      }
      return null
    }
    const vlist = findVlist()
    const vp = vlist?.shadowRoot?.querySelector('.viewport')
    const active = vlist?.shadowRoot?.querySelector('.option.active')
    return {
      activedescendant: root.querySelector('input')!.getAttribute('aria-activedescendant'),
      liveText: root.querySelector('.a11y-live')?.textContent ?? null,
      scrollTop: vp ? (vp as HTMLElement).scrollTop : -1,
      vh: vp ? (vp as HTMLElement).clientHeight : -1,
      activeIndex: active ? Number(active.getAttribute('data-index')) : -1,
    }
  }, id)
}

/** 等待虚拟窗口随滚动重算落定：高亮行（data-index 命中 activeIndex）出现在渲染窗口内。
 * moveActive 的 class 切换只作用于当前窗口已渲染行，窗口平移由 vlist 滚动重算（异步 rAF），
 * 立即读取会读到旧窗口——断言「最终态」契约前先轮询落定 */
async function waitForAlignedState(
  page: import('@playwright/test').Page,
  id: string,
  expectedIndex: number,
): Promise<void> {
  await page.waitForFunction(
    ({ i, idx }) => {
      const el = document.querySelector(`#${i}`)!
      const root = el.shadowRoot!
      const findVlist = (): Element | null => {
        const own = root.querySelector('oas-virtual-list')
        if (own) return own
        for (const h of document.querySelectorAll<HTMLElement>('.oas-portal-combobox, .oas-portal-auto-complete')) {
          const owner = (h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner
          if (owner !== el) continue
          const v = h.querySelector('oas-virtual-list') ?? h.shadowRoot?.querySelector('oas-virtual-list')
          if (v) return v
        }
        return null
      }
      const active = findVlist()?.shadowRoot?.querySelector('.option.active')
      return active?.getAttribute('data-index') === String(idx)
    },
    { i: id, idx: expectedIndex },
    { timeout: 5000 },
  )
}

test('combobox virtual + portal=off：键盘导航不写悬空 activedescendant，live 播报 + 高亮滚进视口 + Enter 写回；非虚拟对照组正常写', async ({
  page,
}) => {
  await page.goto('/components/combobox.html', { waitUntil: 'domcontentloaded' })
  await mountInstance(page, 'oas-combobox', 'e2e-cb-v-off', { virtual: '', portal: 'off' }, OPTIONS_120, 150)
  await mountInstance(page, 'oas-combobox', 'e2e-cb-plain', { portal: 'off' }, OPTIONS_3, 480)

  // —— 虚拟 + 原位：不写悬空 IDREF，播报走 live region ——
  await driveCombobox(page, 'e2e-cb-v-off', 25)
  await waitForAlignedState(page, 'e2e-cb-v-off', 25)
  const v = await readA11yState(page, 'e2e-cb-v-off')
  expect(v.activedescendant, '虚拟承载不写跨 vlist 内层 shadow 的悬空 IDREF').toBeNull()
  expect(v.liveText, '播报含当前高亮项 label（第 26 项）').toContain('选项 25')
  expect(v.liveText, '播报含 N 之 M 口径').toContain('26 之 120')
  // 精确契约（scrollActiveIntoView 贴底对齐算法）：行高 36（item-height 缺省）× 高亮
  // index 25 → 行顶 900、行底 936 越出 240 视口 → scrollTop = 行底 − 视口高 = 696
  //（与单测同式；vh 实测先行，公式随 vh 联动不写死）
  expect(v.activeIndex, '前置：高亮行 index（聚焦展开 index0 + 25 次 ArrowDown）').toBe(25)
  expect(v.vh, 'vlist 视口高按缺省下拉高度 240').toBe(240)
  expect(v.scrollTop, '滚动跟随贴底对齐：scrollTop = 行底(index×36+36) − 视口高(240)').toBe(25 * 36 + 36 - 240)
  // Enter 写回 value（虚拟模式键盘流不回归）
  await page.keyboard.press('Enter')
  await expect(page.locator('#e2e-cb-v-off')).toHaveAttribute('value', 'v25')
  await expect(page.locator('#e2e-cb-v-off input')).toHaveValue('选项 25')

  // —— 非虚拟对照组（同页，3 项小集合）：activedescendant 正常指向同树选项行 ——
  await driveCombobox(page, 'e2e-cb-plain', 2)
  const p = await readA11yState(page, 'e2e-cb-plain')
  expect(p.activedescendant, '非虚拟同树保留 activedescendant（防恒不写的反向回归）').toBe('combobox-option-2')
  const inTree = await page.evaluate((i) => {
    const root = document.querySelector(`#${i}`)!.shadowRoot!
    return root.querySelector(`#${root.querySelector('input')!.getAttribute('aria-activedescendant')}`) != null
  }, 'e2e-cb-plain')
  expect(inTree, 'IDREF 指向的行与输入框同树（AT 可解析）').toBe(true)
})

test('combobox virtual + portal=on：同样不写悬空 IDREF 且 live region 正常播报', async ({ page }) => {
  await page.goto('/components/combobox.html', { waitUntil: 'domcontentloaded' })
  await mountInstance(page, 'oas-combobox', 'e2e-cb-v-on', { virtual: '', portal: 'on' }, OPTIONS_120)
  await driveCombobox(page, 'e2e-cb-v-on', 25)
  await waitForAlignedState(page, 'e2e-cb-v-on', 25)
  const r = await readA11yState(page, 'e2e-cb-v-on')
  expect(r.activedescendant, 'portal 态面板在宿主 shadow，同样不写跨树 IDREF').toBeNull()
  expect(r.liveText, '播报含当前高亮项 label').toContain('选项 25')
  // 精确契约（同 portal=off 组）：贴底对齐 scrollTop = 25×36 + 36 − 240 = 696
  expect(r.activeIndex, '前置：高亮行 index').toBe(25)
  expect(r.vh, 'vlist 视口高按缺省下拉高度 240').toBe(240)
  expect(r.scrollTop, '滚动跟随贴底对齐：scrollTop = 行底(index×36+36) − 视口高(240)').toBe(25 * 36 + 36 - 240)
})

test('auto-complete virtual + portal=off：不写悬空 activedescendant，live 播报 + 滚动跟随 + Enter 写回；非虚拟对照组正常写', async ({
  page,
}) => {
  await page.goto('/components/auto-complete.html', { waitUntil: 'domcontentloaded' })
  await mountInstance(page, 'oas-auto-complete', 'e2e-ac-v-off', { virtual: '', portal: 'off' }, OPTIONS_120, 150)
  await mountInstance(page, 'oas-auto-complete', 'e2e-ac-plain', { portal: 'off' }, OPTIONS_3, 480)

  // —— 虚拟 + 原位 ——（首按展开 activeIndex=0，25 按后为 24）
  await driveAutoComplete(page, 'e2e-ac-v-off', 25)
  await waitForAlignedState(page, 'e2e-ac-v-off', 24)
  const v = await readA11yState(page, 'e2e-ac-v-off')
  expect(v.activedescendant, '虚拟承载不写跨 vlist 内层 shadow 的悬空 IDREF').toBeNull()
  expect(v.liveText, '播报含当前高亮项 label（第 25 项）').toContain('选项 24')
  // 精确契约（scrollActiveIntoView 贴底对齐算法）：首按展开 index0 + 24 次移动 → index 24，
  // 行顶 864、行底 900 越出 240 视口 → scrollTop = 行底 − 视口高 = 660
  expect(v.activeIndex, '前置：高亮行 index（首按展开 index0，25 按后为 24）').toBe(24)
  expect(v.vh, 'vlist 视口高按缺省下拉高度 240').toBe(240)
  expect(v.scrollTop, '滚动跟随贴底对齐：scrollTop = 行底(index×36+36) − 视口高(240)').toBe(24 * 36 + 36 - 240)
  await page.keyboard.press('Enter')
  await expect(page.locator('#e2e-ac-v-off input')).toHaveValue('选项 24')

  // —— 非虚拟对照组（3 项小集合）——
  await driveAutoComplete(page, 'e2e-ac-plain', 3)
  const p = await readA11yState(page, 'e2e-ac-plain')
  expect(p.activedescendant, '非虚拟同树保留 activedescendant').toBe('opt-2')
  const inTree = await page.evaluate((i) => {
    const root = document.querySelector(`#${i}`)!.shadowRoot!
    return root.querySelector(`#${root.querySelector('input')!.getAttribute('aria-activedescendant')}`) != null
  }, 'e2e-ac-plain')
  expect(inTree, 'IDREF 指向的行与输入框同树').toBe(true)
})

test('auto-complete virtual + portal=on：同样不写悬空 IDREF 且 live region 正常播报', async ({ page }) => {
  await page.goto('/components/auto-complete.html', { waitUntil: 'domcontentloaded' })
  await mountInstance(page, 'oas-auto-complete', 'e2e-ac-v-on', { virtual: '', portal: 'on' }, OPTIONS_120)
  await driveAutoComplete(page, 'e2e-ac-v-on', 25)
  await waitForAlignedState(page, 'e2e-ac-v-on', 24)
  const r = await readA11yState(page, 'e2e-ac-v-on')
  expect(r.activedescendant, 'portal 态同样不写跨树 IDREF').toBeNull()
  expect(r.liveText, '播报含当前高亮项 label').toContain('选项 24')
  // 精确契约（同 portal=off 组）：贴底对齐 scrollTop = 24×36 + 36 − 240 = 660
  expect(r.activeIndex, '前置：高亮行 index').toBe(24)
  expect(r.vh, 'vlist 视口高按缺省下拉高度 240').toBe(240)
  expect(r.scrollTop, '滚动跟随贴底对齐：scrollTop = 行底(index×36+36) − 视口高(240)').toBe(24 * 36 + 36 - 240)
})

test('modal 内 auto-complete：第一次 Esc 只关下拉，modal 保持打开（开态 Esc 消费）', async ({ page }) => {
  await page.goto('/components/auto-complete.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => customElements.get('oas-modal') != null)
  await page.evaluate((options) => {
    document.getElementById('e2e-ac-modal')?.remove()
    const modal = document.createElement('oas-modal')
    modal.id = 'e2e-ac-modal'
    modal.setAttribute('visible', '')
    const slot = document.createElement('div')
    slot.id = 'e2e-ac-modal-slot'
    const el = document.createElement('oas-auto-complete')
    el.id = 'e2e-ac-in-modal'
    el.setAttribute('portal', 'off')
    el.setAttribute('options', options)
    slot.appendChild(el)
    modal.appendChild(slot)
    document.body.appendChild(modal)
  }, OPTIONS_120)
  await page.waitForSelector('#e2e-ac-in-modal', { state: 'attached' })
  await page.waitForFunction(() => document.querySelector('#e2e-ac-in-modal')?.shadowRoot != null)

  // 展开（首按 ArrowDown）
  await page.locator('#e2e-ac-in-modal input').click()
  await page.keyboard.press('ArrowDown')
  await page.waitForFunction(
    () =>
      document.querySelector('#e2e-ac-in-modal')!.shadowRoot!.querySelector('input')!.getAttribute('aria-expanded') ===
      'true',
    undefined,
    { timeout: 5000 },
  )
  await expect(page.locator('oas-modal#e2e-ac-modal'), '前置：modal 已打开').toHaveAttribute('visible', '')

  // 第一次 Esc：只关下拉，modal 保持打开
  await page.keyboard.press('Escape')
  await expect(page.locator('#e2e-ac-in-modal input'), '第一次 Esc 只关下拉（aria-expanded=false）').toHaveAttribute(
    'aria-expanded',
    'false',
  )
  await expect(
    page.locator('oas-modal#e2e-ac-modal'),
    'modal 保持打开（开态 Esc 被组件消费，未传到 modal 层）',
  ).toHaveAttribute('visible', '')
})

test('modal 内 combobox：第一次 Esc 只关面板，modal 保持打开（开态 Esc 消费）', async ({ page }) => {
  await page.goto('/components/combobox.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => customElements.get('oas-modal') != null)
  await page.evaluate((options) => {
    document.getElementById('e2e-cb-modal')?.remove()
    const modal = document.createElement('oas-modal')
    modal.id = 'e2e-cb-modal'
    modal.setAttribute('visible', '')
    const slot = document.createElement('div')
    slot.id = 'e2e-cb-modal-slot'
    const el = document.createElement('oas-combobox')
    el.id = 'e2e-cb-in-modal'
    el.setAttribute('portal', 'off')
    el.setAttribute('options', options)
    slot.appendChild(el)
    modal.appendChild(slot)
    document.body.appendChild(modal)
  }, OPTIONS_120)
  await page.waitForSelector('#e2e-cb-in-modal', { state: 'attached' })
  await page.waitForFunction(() => document.querySelector('#e2e-cb-in-modal')?.shadowRoot != null)

  await page.locator('#e2e-cb-in-modal input').click()
  await page.waitForFunction(
    () =>
      document.querySelector('#e2e-cb-in-modal')!.shadowRoot!.querySelector('input')!.getAttribute('aria-expanded') ===
      'true',
    undefined,
    { timeout: 5000 },
  )
  await expect(page.locator('oas-modal#e2e-cb-modal'), '前置：modal 已打开').toHaveAttribute('visible', '')

  // 第一次 Esc：只关面板，modal 保持打开
  await page.keyboard.press('Escape')
  await expect(page.locator('#e2e-cb-in-modal input'), '第一次 Esc 只关面板（aria-expanded=false）').toHaveAttribute(
    'aria-expanded',
    'false',
  )
  await expect(
    page.locator('oas-modal#e2e-cb-modal'),
    'modal 保持打开（开态 Esc 被组件消费，未传到 modal 层）',
  ).toHaveAttribute('visible', '')

  // 第二次 Esc（面板已关、焦点仍在输入框）：关闭态零消费 → 事件冒泡，modal 正常关闭
  //（关闭态若仍 preventDefault，overlay-stack 的 defaultPrevented 早退会把 modal 拦成关不掉）
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('oas-modal#e2e-cb-modal[visible]'), undefined, {
    timeout: 5000,
  })
})
