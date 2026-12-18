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
  // 排除 [type=hidden]：用例宿主可能带尾部隐藏 input（未桥接节点形态），css 引擎穿 shadow
  // 会同时命中 light 的 hidden 与 shadow 的 combobox，严格模式多元素歧义
  await page.locator(`#${id} input:not([type="hidden"])`).click()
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

test('combobox 非虚拟 + portal=on（默认形态）：展开即播报当前项，无关属性 update 不重复补播', async ({ page }) => {
  await page.goto('/components/combobox.html', { waitUntil: 'domcontentloaded' })
  await mountInstance(page, 'oas-combobox', 'e2e-cb-portal-def', {}, OPTIONS_3, 150)
  await page.locator('#e2e-cb-portal-def input').click()
  await page.waitForFunction(
    (i) =>
      document.querySelector(`#${i}`)!.shadowRoot!.querySelector('input')!.getAttribute('aria-expanded') === 'true',
    'e2e-cb-portal-def',
    { timeout: 5000 },
  )
  const read = (): Promise<{ liveText: string | null; ad: string | null }> =>
    page.evaluate((i) => {
      const root = document.querySelector(`#${i}`)!.shadowRoot!
      return {
        liveText: root.querySelector('.a11y-live')?.textContent ?? null,
        ad: root.querySelector('input')!.getAttribute('aria-activedescendant'),
      }
    }, 'e2e-cb-portal-def')
  const s1 = await read()
  expect(s1.liveText, '展开即播报当前高亮项（portal 会话先行，播报不滞留到后续 update）').toBe('苹果，1 之 3')
  expect(s1.ad, 'portal 态不写跨树 IDREF').toBeNull()
  // 无关属性 update（placeholder）不重复补播也不清空播报
  await page.evaluate(
    (i) => document.querySelector(`#${i}`)!.setAttribute('placeholder', '换一个提示'),
    'e2e-cb-portal-def',
  )
  const s2 = await read()
  expect(s2.liveText, '无关 update 后播报保持稳定').toBe('苹果，1 之 3')
})

test('combobox virtual + portal=off：异步 options 收缩后 live region 同步刷新（不残留旧项文案）', async ({ page }) => {
  await page.goto('/components/combobox.html', { waitUntil: 'domcontentloaded' })
  await mountInstance(page, 'oas-combobox', 'e2e-cb-shrink', { virtual: '', portal: 'off' }, OPTIONS_120, 150)
  await driveCombobox(page, 'e2e-cb-shrink', 25)
  const before = await readA11yState(page, 'e2e-cb-shrink')
  expect(before.liveText, '前置：高亮第 26 项已播报').toContain('选项 25')
  // 异步收缩：120 项数据替换为 3 项 → activeIndex 回 0，播报同步刷新（不残留「选项 25」）
  await page.evaluate(({ i, opts }) => document.querySelector(`#${i}`)!.setAttribute('options', opts), {
    i: 'e2e-cb-shrink',
    opts: OPTIONS_3,
  })
  const after = await readA11yState(page, 'e2e-cb-shrink')
  expect(after.liveText, '收缩夹取后播报刷新为新高亮项').toBe('苹果，1 之 3')
})

test('auto-complete virtual + portal=off：开态过滤重置高亮后 live region 同步刷新（不残留旧项文案）', async ({
  page,
}) => {
  await page.goto('/components/auto-complete.html', { waitUntil: 'domcontentloaded' })
  await mountInstance(page, 'oas-auto-complete', 'e2e-ac-filter', { virtual: '', portal: 'off' }, OPTIONS_120, 150)
  await driveAutoComplete(page, 'e2e-ac-filter', 6)
  const before = await readA11yState(page, 'e2e-ac-filter')
  expect(before.liveText, '前置：高亮第 6 项已播报').toBe('选项 5，6 之 120')
  // 输入过滤：匹配「选项 2 + 20~29」共 11 项，activeIndex 重置 0 → 播报跟随新高亮项
  await page.locator('#e2e-ac-filter input').fill('选项 2')
  const after = await readA11yState(page, 'e2e-ac-filter')
  expect(after.liveText, '过滤重置后播报跟随新高亮项，不残留旧文案').toBe('选项 2，1 之 11')
})

test('combobox 非虚拟 portal=off 开态切 loading：activedescendant 移除防悬空，loading 结束恢复', async ({ page }) => {
  await page.goto('/components/combobox.html', { waitUntil: 'domcontentloaded' })
  await mountInstance(page, 'oas-combobox', 'e2e-cb-loading', { portal: 'off' }, OPTIONS_3, 150)
  await driveCombobox(page, 'e2e-cb-loading', 0)
  const s1 = await readA11yState(page, 'e2e-cb-loading')
  expect(s1.activedescendant, '前置：开态正常写 IDREF').toBe('combobox-option-0')
  await page.evaluate((i) => document.querySelector(`#${i}`)!.setAttribute('loading', ''), 'e2e-cb-loading')
  const rowsDuringLoading = await page.evaluate(
    (i) => document.querySelector(`#${i}`)!.shadowRoot!.querySelectorAll('[role="option"]').length,
    'e2e-cb-loading',
  )
  expect(rowsDuringLoading, '前置核实：loading 期选项行已清空（只渲染 role=status 占位）').toBe(0)
  const s2 = await readA11yState(page, 'e2e-cb-loading')
  expect(s2.activedescendant, 'loading 期 IDREF 移除（按数据长度写会指向不存在节点，悬空引用）').toBeNull()
  await page.evaluate((i) => document.querySelector(`#${i}`)!.removeAttribute('loading'), 'e2e-cb-loading')
  const s3 = await readA11yState(page, 'e2e-cb-loading')
  expect(s3.activedescendant, 'loading 结束选项行恢复，IDREF 恢复').toBe('combobox-option-0')
})

test('auto-complete 非虚拟 portal=off 开态切 loading：activedescendant 移除防悬空，loading 结束恢复', async ({
  page,
}) => {
  await page.goto('/components/auto-complete.html', { waitUntil: 'domcontentloaded' })
  await mountInstance(page, 'oas-auto-complete', 'e2e-ac-loading', { portal: 'off' }, OPTIONS_3, 150)
  await driveAutoComplete(page, 'e2e-ac-loading', 1)
  const s1 = await readA11yState(page, 'e2e-ac-loading')
  expect(s1.activedescendant, '前置：开态正常写 IDREF').toBe('opt-0')
  await page.evaluate((i) => document.querySelector(`#${i}`)!.setAttribute('loading', ''), 'e2e-ac-loading')
  const rowsDuringLoading = await page.evaluate(
    (i) => document.querySelector(`#${i}`)!.shadowRoot!.querySelectorAll('[role="option"]').length,
    'e2e-ac-loading',
  )
  expect(rowsDuringLoading, '前置核实：loading 期选项行已清空（只渲染 role=status 占位）').toBe(0)
  const s2 = await readA11yState(page, 'e2e-ac-loading')
  expect(s2.activedescendant, 'loading 期 IDREF 移除（按数据长度写会指向不存在节点，悬空引用）').toBeNull()
  await page.evaluate((i) => document.querySelector(`#${i}`)!.removeAttribute('loading'), 'e2e-ac-loading')
  const s3 = await readA11yState(page, 'e2e-ac-loading')
  expect(s3.activedescendant, 'loading 结束选项行恢复，IDREF 恢复').toBe('opt-0')
})

test('auto-complete virtual：收起清空 live region，收起再展开同一高亮项重新写入播报（MutationObserver 断言真实 DOM 变更）', async ({
  page,
}) => {
  await page.goto('/components/auto-complete.html', { waitUntil: 'domcontentloaded' })
  await mountInstance(page, 'oas-auto-complete', 'e2e-ac-replay', { virtual: '', portal: 'off' }, OPTIONS_120, 150)
  await driveAutoComplete(page, 'e2e-ac-replay', 1)
  const first = await readA11yState(page, 'e2e-ac-replay')
  expect(first.liveText, '前置：展开首播当前高亮项').toBe('选项 0，1 之 120')
  // 浏览器侧挂 MutationObserver：读屏感知的是 live region 的内容变更事件——清空重写后
  // 终态文案相同，只断终态属假绿，必须断言变更真实发生（同文案早退 = 零变更 = 静默）
  await page.evaluate((i) => {
    const el = document.querySelector(`#${i}`)!
    const live = el.shadowRoot!.querySelector('.a11y-live')!
    const w = window as unknown as { __liveChanges: string[] }
    w.__liveChanges = []
    new MutationObserver((muts) => {
      const win = window as unknown as { __liveChanges: string[] }
      for (const m of muts) {
        if (m.type === 'childList' || m.type === 'characterData') win.__liveChanges.push(m.type)
      }
    }).observe(live, { childList: true, characterData: true, subtree: true })
  }, 'e2e-ac-replay')
  // 收起（Esc，开态消费只关下拉）→ 再展开同一高亮项（ArrowDown 重开，activeIndex 落 0）
  await page.keyboard.press('Escape')
  await page.waitForFunction(
    (i) =>
      document.querySelector(`#${i}`)!.shadowRoot!.querySelector('input')!.getAttribute('aria-expanded') === 'false',
    'e2e-ac-replay',
    { timeout: 5000 },
  )
  await page.keyboard.press('ArrowDown')
  await page.waitForFunction(
    (i) =>
      document.querySelector(`#${i}`)!.shadowRoot!.querySelector('input')!.getAttribute('aria-expanded') === 'true',
    'e2e-ac-replay',
    { timeout: 5000 },
  )
  const state = await readA11yState(page, 'e2e-ac-replay')
  expect(state.liveText, '重开后播报文案恢复').toBe('选项 0，1 之 120')
  const changes = await page.evaluate(() => (window as unknown as { __liveChanges: string[] }).__liveChanges)
  expect(changes.length, '收起清空 + 重开重写：live region 有真实 DOM 变更（非同文案早退静默）').toBeGreaterThanOrEqual(
    2,
  )
})

test('auto-complete portal=on：连续命名 slot + 尾部隐藏 input 开关闭合后宿主 light 子节点顺序逐字节复原', async ({
  page,
}) => {
  await page.goto('/components/auto-complete.html', { waitUntil: 'domcontentloaded' })
  await mountInstance(page, 'oas-auto-complete', 'e2e-ac-order', { portal: 'on' }, OPTIONS_3, 150)
  // 连续命名 slot（header/footer）+ 尾部未桥接节点（hidden input，:scope > [slot] 不命中）：
  // 正序还原在「连续桥接节点 + 未桥接尾部」形态曾乱序（[header, footer, hidden] → [hidden, footer, header]）
  const before = await page.evaluate((i) => {
    const el = document.querySelector(`#${i}`)!
    const header = document.createElement('div')
    header.setAttribute('slot', 'header')
    header.textContent = '头部'
    const footer = document.createElement('div')
    footer.setAttribute('slot', 'footer')
    footer.textContent = '尾部'
    const hidden = document.createElement('input')
    hidden.type = 'hidden'
    el.append(header, footer, hidden)
    return Array.from(el.childNodes).map((n) => `${n.nodeName}:${n.textContent ?? ''}`)
  }, 'e2e-ac-order')
  await driveAutoComplete(page, 'e2e-ac-order', 1) // 展开 → portal 挂载 → 桥接 header/footer
  const bridged = await page.evaluate((i) => {
    const el = document.querySelector(`#${i}`) as HTMLElement & { portalSession?: { host: HTMLElement } }
    const host = el.portalSession?.host
    if (!host) return null
    // 桥接后节点已从 el light DOM 移入 host（el.querySelector 查不到）——从 host 侧核实
    return {
      header: host.querySelector('[slot="header"]') != null,
      footer: host.querySelector('[slot="footer"]') != null,
      hidden: host.querySelector('input[type="hidden"]') != null,
    }
  }, 'e2e-ac-order')
  expect(bridged, '前置：header/footer 已桥接、hidden 未桥接').toEqual({ header: true, footer: true, hidden: false })
  await page.keyboard.press('Escape') // 收起 → 拆会话 → 桥接节点按原位次还原
  await page.waitForFunction(
    (i) =>
      document.querySelector(`#${i}`)!.shadowRoot!.querySelector('input')!.getAttribute('aria-expanded') === 'false',
    'e2e-ac-order',
    { timeout: 5000 },
  )
  const after = await page.evaluate(
    (i) => Array.from(document.querySelector(`#${i}`)!.childNodes).map((n) => `${n.nodeName}:${n.textContent ?? ''}`),
    'e2e-ac-order',
  )
  expect(after, '宿主 light 子节点顺序逐字节复原').toEqual(before)
})

test('popover hide-empty + append-to=body + 纯命名 slot 内容：受控展开不挂死、面板正常显示、关闭无孤儿（判空不随桥接翻转）', async ({
  page,
}) => {
  await page.goto('/components/popover.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction((t) => customElements.get(t) != null, 'oas-popover', { timeout: 15000 })
  await page.evaluate(() => {
    const el = document.createElement('oas-popover')
    el.id = 'e2e-pop-hide-empty-portal'
    el.setAttribute('hide-empty', '')
    el.setAttribute('append-to', 'body')
    el.innerHTML = '<button>触发</button>'
    const c = document.createElement('div')
    c.setAttribute('slot', 'content')
    c.textContent = '面板内容'
    el.appendChild(c)
    el.style.cssText = 'position:fixed;top:150px;left:340px;width:280px;z-index:2147483647;'
    document.body.appendChild(el)
  })
  await page.waitForSelector('#e2e-pop-hide-empty-portal', { state: 'attached', timeout: 15000 })
  // 受控强开：判空随桥接翻转的乒乓挂死则本调用永不返回（真实浏览器 slotchange 驱动重入）
  await page.evaluate((i) => document.querySelector(`#${i}`)!.setAttribute('open', ''), 'e2e-pop-hide-empty-portal')
  const opened = await page.evaluate((i) => {
    const el = document.querySelector(`#${i}`)!
    let host: HTMLElement | null = null
    for (const h of document.querySelectorAll<HTMLElement>('[data-oas-popover-portal]')) {
      if ((h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner === el) host = h
    }
    const panel = el.shadowRoot?.querySelector('[part="panel"]') ?? host?.shadowRoot?.querySelector('[part="panel"]')
    return {
      open: el.hasAttribute('open'),
      ariaHidden: panel?.getAttribute('aria-hidden') ?? null,
      bridged: host?.querySelector('[slot="content"]') != null,
    }
  }, 'e2e-pop-hide-empty-portal')
  expect(opened.open, '展开生效').toBe(true)
  expect(opened.ariaHidden, 'hide-empty 有内容：面板正常显示').toBe('false')
  expect(opened.bridged, '命名 slot 已桥接进 portal 宿主').toBe(true)
  await page.evaluate((i) => document.querySelector(`#${i}`)!.removeAttribute('open'), 'e2e-pop-hide-empty-portal')
  await page.waitForFunction(
    (i) => {
      const el = document.querySelector(`#${i}`)!
      for (const h of document.querySelectorAll<HTMLElement>('[data-oas-popover-portal]')) {
        if ((h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner === el) return false
      }
      return el.querySelector('[slot="content"]') != null
    },
    'e2e-pop-hide-empty-portal',
    { timeout: 5000 },
  )
})

test('popover hide-empty + destroy-on-hide + 命名 slot：点击开 → 点击关 → 再点击正常重开', async ({ page }) => {
  await page.goto('/components/popover.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction((t) => customElements.get(t) != null, 'oas-popover', { timeout: 15000 })
  await page.evaluate(() => {
    const el = document.createElement('oas-popover')
    el.id = 'e2e-pop-destroy-reopen'
    el.setAttribute('hide-empty', '')
    el.setAttribute('destroy-on-hide', '')
    el.innerHTML = '<button>触发</button>'
    const c = document.createElement('div')
    c.setAttribute('slot', 'content')
    c.textContent = '面板内容'
    el.appendChild(c)
    el.style.cssText = 'position:fixed;top:150px;left:340px;width:280px;z-index:2147483647;'
    document.body.appendChild(el)
  })
  await page.waitForSelector('#e2e-pop-destroy-reopen', { state: 'attached', timeout: 15000 })
  const trigger = page.locator('#e2e-pop-destroy-reopen > button')
  await trigger.click() // 开
  await page.waitForFunction((i) => document.querySelector(`#${i}`)!.hasAttribute('open'), 'e2e-pop-destroy-reopen', {
    timeout: 5000,
  })
  await trigger.click() // 关（destroy-on-hide 暂存 slot 节点：改名 + hidden）
  await page.waitForFunction((i) => !document.querySelector(`#${i}`)!.hasAttribute('open'), 'e2e-pop-destroy-reopen', {
    timeout: 5000,
  })
  await trigger.click() // 再开：requestOpen 判空须把暂存节点算作内容
  await page.waitForFunction((i) => document.querySelector(`#${i}`)!.hasAttribute('open'), 'e2e-pop-destroy-reopen', {
    timeout: 5000,
  })
  const reopened = await page.evaluate((i) => {
    const el = document.querySelector(`#${i}`)!
    const host = [...document.querySelectorAll<HTMLElement>('[data-oas-popover-portal]')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner === el,
    )
    const panel = el.shadowRoot?.querySelector('[part="panel"]') ?? host?.shadowRoot?.querySelector('[part="panel"]')
    return { ariaHidden: panel?.getAttribute('aria-hidden') ?? null }
  }, 'e2e-pop-destroy-reopen')
  expect(reopened.ariaHidden, '重开后面板正常显示（hide-empty 不拦截暂存内容）').toBe('false')
})

test('popover hide-empty + destroy-on-hide + append-to=body + 命名 slot：关闭后再点击正常重开', async ({ page }) => {
  await page.goto('/components/popover.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction((t) => customElements.get(t) != null, 'oas-popover', { timeout: 15000 })
  await page.evaluate(() => {
    const el = document.createElement('oas-popover')
    el.id = 'e2e-pop-destroy-reopen-portal'
    el.setAttribute('hide-empty', '')
    el.setAttribute('destroy-on-hide', '')
    el.setAttribute('append-to', 'body')
    el.innerHTML = '<button>触发</button>'
    const c = document.createElement('div')
    c.setAttribute('slot', 'content')
    c.textContent = '面板内容'
    el.appendChild(c)
    el.style.cssText = 'position:fixed;top:300px;left:340px;width:280px;z-index:2147483647;'
    document.body.appendChild(el)
  })
  await page.waitForSelector('#e2e-pop-destroy-reopen-portal', { state: 'attached', timeout: 15000 })
  const trigger = page.locator('#e2e-pop-destroy-reopen-portal > button')
  await trigger.click() // 开
  await page.waitForFunction(
    (i) => document.querySelector(`#${i}`)!.hasAttribute('open'),
    'e2e-pop-destroy-reopen-portal',
    { timeout: 5000 },
  )
  await trigger.click() // 关
  await page.waitForFunction(
    (i) => !document.querySelector(`#${i}`)!.hasAttribute('open'),
    'e2e-pop-destroy-reopen-portal',
    { timeout: 5000 },
  )
  // 暂存标记断言：destroyContent 先于 syncPortal(false) 执行时（桥接节点尚在 portal 宿主），
  // 单查宿主 light DOM 的 stashSlots 漏标——stash 查找须覆盖 portal 宿主（搬回宿主时标记随行）
  await page.waitForFunction(
    (i) => {
      const n = document.querySelector(`#${i} [data-oas-popover-stash]`)
      return n != null && (n as HTMLElement).hidden
    },
    'e2e-pop-destroy-reopen-portal',
    { timeout: 5000 },
  )
  await trigger.click() // 再开
  await page.waitForFunction(
    (i) => document.querySelector(`#${i}`)!.hasAttribute('open'),
    'e2e-pop-destroy-reopen-portal',
    { timeout: 5000 },
  )
  const reopened = await page.evaluate((i) => {
    const el = document.querySelector(`#${i}`)!
    let host: HTMLElement | null = null
    for (const h of document.querySelectorAll<HTMLElement>('[data-oas-popover-portal]')) {
      if ((h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner === el) host = h
    }
    const panel = el.shadowRoot?.querySelector('[part="panel"]') ?? host?.shadowRoot?.querySelector('[part="panel"]')
    return { ariaHidden: panel?.getAttribute('aria-hidden') ?? null }
  }, 'e2e-pop-destroy-reopen-portal')
  expect(reopened.ariaHidden, 'append-to 重开后面板正常显示').toBe('false')
})

test('popover hide-empty + <img> 直挂命名 slot：无文本 void 元素视为有内容可打开', async ({ page }) => {
  await page.goto('/components/popover.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction((t) => customElements.get(t) != null, 'oas-popover', { timeout: 15000 })
  await page.evaluate(() => {
    const el = document.createElement('oas-popover')
    el.id = 'e2e-pop-void-content'
    el.setAttribute('hide-empty', '')
    el.innerHTML = '<button>触发</button>'
    const img = document.createElement('img')
    img.setAttribute('slot', 'content')
    img.alt = '内容图'
    el.appendChild(img)
    el.style.cssText = 'position:fixed;top:450px;left:340px;width:280px;z-index:2147483647;'
    document.body.appendChild(el)
  })
  await page.waitForSelector('#e2e-pop-void-content', { state: 'attached', timeout: 15000 })
  await page.locator('#e2e-pop-void-content > button').click()
  await page.waitForFunction((i) => document.querySelector(`#${i}`)!.hasAttribute('open'), 'e2e-pop-void-content', {
    timeout: 5000,
  })
  const state = await page.evaluate((i) => {
    const el = document.querySelector(`#${i}`)!
    const host = [...document.querySelectorAll<HTMLElement>('[data-oas-popover-portal]')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner === el,
    )
    const panel = el.shadowRoot?.querySelector('[part="panel"]') ?? host?.shadowRoot?.querySelector('[part="panel"]')
    return { ariaHidden: panel?.getAttribute('aria-hidden') ?? null }
  }, 'e2e-pop-void-content')
  expect(state.ariaHidden, 'img 直挂命名 slot：面板正常显示（不套 div 也算内容）').toBe('false')
})

test('popover hide-empty + 仅注释节点命名 slot：判空拦截不开（注释/SSR fragment 锚点不是可见内容）', async ({
  page,
}) => {
  await page.goto('/components/popover.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction((t) => customElements.get(t) != null, 'oas-popover', { timeout: 15000 })
  await page.evaluate(() => {
    const el = document.createElement('oas-popover')
    el.id = 'e2e-pop-comment-empty'
    el.setAttribute('hide-empty', '')
    el.innerHTML = '<button>触发</button>'
    const c = document.createElement('div')
    c.setAttribute('slot', 'content')
    // 真实浏览器 SSR 水合形态：占位注释 / Vue fragment 锚点 <!--[--><!--]--> 挂在 slot 节点内
    c.appendChild(document.createComment(' 注释占位 '))
    el.appendChild(c)
    el.style.cssText = 'position:fixed;top:600px;left:340px;width:280px;z-index:2147483647;'
    document.body.appendChild(el)
  })
  await page.waitForSelector('#e2e-pop-comment-empty', { state: 'attached', timeout: 15000 })
  await page.locator('#e2e-pop-comment-empty > button').click()
  const host = page.locator('#e2e-pop-comment-empty')
  // 判空拦截：注释节点不构成可见内容，点击后不出现 open（not 断言自带轮询等待）
  await expect(host, '仅注释 slot 内容：hide-empty 拦截不打开').not.toHaveAttribute('open')
  await expect(host.locator('[part="panel"]'), '面板保持隐藏').toHaveAttribute('aria-hidden', 'true')
})

test('popover hide-empty + <oas-icon> 直挂命名 slot：shadow 自渲染自定义元素视为有内容可打开', async ({ page }) => {
  await page.goto('/components/popover.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction((t) => customElements.get(t) != null, 'oas-popover', { timeout: 15000 })
  await page.waitForFunction(() => customElements.get('oas-icon') != null, undefined, { timeout: 15000 })
  await page.evaluate(() => {
    const el = document.createElement('oas-popover')
    el.id = 'e2e-pop-icon-content'
    el.setAttribute('hide-empty', '')
    el.innerHTML = '<button>触发</button>'
    const icon = document.createElement('oas-icon')
    icon.setAttribute('slot', 'content')
    icon.setAttribute('name', 'info')
    el.appendChild(icon)
    el.style.cssText = 'position:fixed;top:450px;left:340px;width:280px;z-index:2147483647;'
    document.body.appendChild(el)
  })
  await page.waitForSelector('#e2e-pop-icon-content', { state: 'attached', timeout: 15000 })
  await page.locator('#e2e-pop-icon-content > button').click()
  await page.waitForFunction((i) => document.querySelector(`#${i}`)!.hasAttribute('open'), 'e2e-pop-icon-content', {
    timeout: 5000,
  })
  const state = await page.evaluate((i) => {
    const el = document.querySelector(`#${i}`)!
    const host = [...document.querySelectorAll<HTMLElement>('[data-oas-popover-portal]')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner === el,
    )
    const panel = el.shadowRoot?.querySelector('[part="panel"]') ?? host?.shadowRoot?.querySelector('[part="panel"]')
    const icon = el.querySelector('oas-icon') ?? host?.querySelector('oas-icon')
    return { ariaHidden: panel?.getAttribute('aria-hidden') ?? null, iconShadow: icon?.shadowRoot != null }
  }, 'e2e-pop-icon-content')
  expect(state.iconShadow, '前置核实：oas-icon 已升级（SVG 在自身 shadow，light DOM 无子节点）').toBe(true)
  expect(state.ariaHidden, '自定义元素直挂命名 slot：面板正常显示（不再误判为空）').toBe('false')
})
