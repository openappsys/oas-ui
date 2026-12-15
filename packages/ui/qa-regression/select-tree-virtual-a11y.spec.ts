// 回归：select / tree-select 读屏通道契约对齐（与 combobox / auto-complete 同族同构）——
// 跨 shadow 形态（portal="on" 面板在 body 级宿主 shadow、virtual 选项行在嵌套 oas-virtual-list
// 内层 shadow）一律不写 aria-activedescendant（悬空 IDREF，axe aria-valid-attr-value 口径）；
// 仅「非虚拟 + portal="off"」同树场景保留 IDREF。播报通道防真实读屏双播（焦点朗读与
// live 播报二选一）：searchable 跨 shadow 与非 searchable + portal 走与触发器同树的常驻
// .a11y-live；非 searchable 虚拟原位走 roving 焦点（AT 读焦点元素），不写 live region。
// 另固化：开态切 loading 期间（select 行被清空）不写悬空 IDREF；非虚拟 + portal="on"
// 展开即播报（此前 IDREF 与播报双静默，读屏不知高亮落点）。

import { test, expect, type Page } from '@playwright/test'

const OPTIONS_120 = JSON.stringify(Array.from({ length: 120 }, (_, i) => ({ label: `选项 ${i}`, value: `v${i}` })))
const OPTIONS_3 = JSON.stringify([
  { label: '苹果', value: 'apple' },
  { label: '香蕉', value: 'banana' },
  { label: '橙子', value: 'orange' },
])
const TREE_OPTIONS = JSON.stringify([
  {
    label: '根',
    value: 'root',
    children: Array.from({ length: 120 }, (_, i) => ({ label: `节点 ${i}`, value: `n${i}` })),
  },
])
const TREE_SMALL = JSON.stringify([
  { label: '前端', value: 'fe', children: [{ label: 'React', value: 'react' }] },
  { label: '后端', value: 'be' },
])

type Tag = 'oas-select' | 'oas-tree-select'

/** portal 宿主类名：面板搬移后 dropdown 所在的 body 级宿主（组件级类名前缀） */
function portalHostSel(tag: Tag): string {
  return tag === 'oas-select' ? '.oas-portal-select' : '.oas-portal-tree-select'
}

/** 页面内挂载一个组件实例（fixed 定位避开 navbar/sidebar 与其他实例），等待 upgrade 完成。
 * top 由调用方错开：同页多实例垂直间隔 ≥320px（单实例展开面板约占 280px 高） */
async function mountInstance(
  page: Page,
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

/** 读取组件的 activedescendant / live region / 高亮行 / vlist 滚动状态（portal 感知：
 * portal=on 时面板随 dropdown 搬进 body 级宿主 shadow，行要去宿主里找；live region 恒驻组件自身 shadow） */
function readA11yState(
  page: Page,
  tag: Tag,
  id: string,
): Promise<{
  activedescendant: string | null
  liveText: string | null
  scrollTop: number
  /** vlist viewport 实测高（select 缺省下拉高 240 / tree-select height 属性缺省 288） */
  vh: number
  activeIndex: number
}> {
  return page.evaluate(
    ({ i, hostSel }) => {
      const el = document.querySelector(`#${i}`)!
      const findPanelRoot = (): ParentNode => {
        const own = el.shadowRoot!
        if (own.querySelector('.dropdown')) return own
        for (const h of document.querySelectorAll<HTMLElement>(hostSel)) {
          const owner = (h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner
          if (owner === el) return h.shadowRoot ?? own
        }
        return own
      }
      const root = findPanelRoot()
      const vlist = root.querySelector('oas-virtual-list')
      const vp = vlist?.shadowRoot?.querySelector('.viewport') as HTMLElement | null
      const active =
        root.querySelector('.option.active') ??
        root.querySelector('.node.active') ??
        vlist?.shadowRoot?.querySelector('.option.active') ??
        vlist?.shadowRoot?.querySelector('.node.active')
      return {
        activedescendant: root.querySelector('[part="trigger"]')?.getAttribute('aria-activedescendant') ?? null,
        liveText: el.shadowRoot!.querySelector('.a11y-live')?.textContent ?? null,
        scrollTop: vp ? vp.scrollTop : -1,
        vh: vp ? vp.clientHeight : -1,
        activeIndex: active ? Number(active.getAttribute('data-index')) : -1,
      }
    },
    { i: id, hostSel: portalHostSel(tag) },
  )
}

/** 等待虚拟窗口随滚动重算落定：高亮行（data-index 命中）出现在渲染窗口内。
 * 窗口平移由 vlist 滚动重算（异步 rAF），立即读取会读到旧窗口——断言「最终态」前先轮询落定 */
async function waitForAlignedState(page: Page, tag: Tag, id: string, expectedIndex: number): Promise<void> {
  await page.waitForFunction(
    ({ i, hostSel, idx }) => {
      const el = document.querySelector(`#${i}`)!
      const check = (root: ParentNode): boolean => root.querySelector(`[data-index="${idx}"]`) != null
      const own = el.shadowRoot!.querySelector('oas-virtual-list')
      if (own?.shadowRoot && check(own.shadowRoot)) return true
      for (const h of document.querySelectorAll<HTMLElement>(hostSel)) {
        const owner = (h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner
        if (owner !== el) continue
        const v = h.shadowRoot?.querySelector('oas-virtual-list')
        if (v?.shadowRoot && check(v.shadowRoot)) return true
      }
      return false
    },
    { i: id, hostSel: portalHostSel(tag), idx: expectedIndex },
    { timeout: 5000 },
  )
}

/** 点击 trigger 展开并等 aria-expanded=true（select / tree-select 同构） */
async function openPanel(page: Page, id: string): Promise<void> {
  await page.locator(`#${id} [part="trigger"]`).click()
  await page.waitForFunction(
    (i) =>
      document.querySelector(`#${i}`)!.shadowRoot!.querySelector('[part="trigger"]')!.getAttribute('aria-expanded') ===
      'true',
    id,
    { timeout: 5000 },
  )
}

/** 按键前显式聚焦：WebKit headless 下 button click 后焦点异步生效，紧接着的第一次
 * keydown 可能落在 body（方向键整段丢失）。幂等聚焦对齐事件通道（searchable 的搜索框
 * 由组件展开逻辑聚焦，这里仅对 trigger 通道用例使用）。 */
async function focusPart(page: Page, id: string, part: string): Promise<void> {
  await page.locator(`#${id} [part="${part}"]`).focus()
}

test('select virtual + portal=off（非 searchable）：无悬空 IDREF，live 播报 + 高亮滚动 + Enter 写回；非虚拟对照组同树 IDREF 保留', async ({
  page,
}) => {
  await page.goto('/components/select.html', { waitUntil: 'domcontentloaded' })
  await mountInstance(page, 'oas-select', 'e2e-sel-v-off', { virtual: '', portal: 'off' }, OPTIONS_120, 150)
  await mountInstance(page, 'oas-select', 'e2e-sel-plain', { portal: 'off' }, OPTIONS_3, 480)

  // —— 虚拟 + 原位：展开即把真实焦点移入高亮行（AT 读焦点），不写 live region 防双播 ——
  await openPanel(page, 'e2e-sel-v-off')
  // WebKit 下 click 后焦点异步生效会干扰组件的焦点委托时序：显式聚焦活动行对齐 roving focus
  // 目标态（组件自身行为由单测固化；此后方向键走行内 keydown composed 冒泡通道）
  await page.evaluate((i) => {
    const el = document.querySelector(`#${i}`)!
    const row = el
      .shadowRoot!.querySelector('oas-virtual-list')
      ?.shadowRoot?.querySelector<HTMLElement>('[data-index="0"]')
    row?.focus()
  }, 'e2e-sel-v-off')
  const opened = await readA11yState(page, 'oas-select', 'e2e-sel-v-off')
  expect(opened.activedescendant, '虚拟承载展开即不写跨 vlist 内层 shadow 的悬空 IDREF').toBeNull()
  expect(opened.liveText, '非 searchable 焦点通道承担朗读（AT 读焦点元素），live region 不写').toBe('')
  const focusInRow = await page.evaluate((i) => {
    const el = document.querySelector(`#${i}`)!
    let a: Element | null = document.activeElement
    while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement
    return a instanceof HTMLElement && a.getAttribute('role') === 'option' && a.classList.contains('active')
  }, 'e2e-sel-v-off')
  expect(focusInRow, '展开后真实焦点落在活动选项行（roving focus 跨 shadow）').toBe(true)

  // trigger 连按 ArrowDown（非 searchable 焦点在触发器/活动行通道，每按移动一位）
  for (let k = 0; k < 25; k++) await page.keyboard.press('ArrowDown')
  await waitForAlignedState(page, 'oas-select', 'e2e-sel-v-off', 25)
  const v = await readA11yState(page, 'oas-select', 'e2e-sel-v-off')
  expect(v.activedescendant, '键盘导航后仍不写悬空 IDREF').toBeNull()
  expect(v.liveText, '键盘导航同样走焦点通道，live region 保持不写（防双播）').toBe('')
  expect(v.activeIndex, '前置：高亮行 index').toBe(25)
  expect(v.vh, 'vlist 视口高按缺省下拉高度 240（--oas-select-dropdown-height 缺省）').toBe(240)
  // 精确契约（vlist.scrollToIndex align:auto 贴底对齐，与单测同式）：行高 36（item-height
  // 缺省）× 高亮 index 25 → 行顶 900、行底 936 越出 240 视口 → scrollTop = 行底 − 视口高
  // = 696（maxTop = 120×36 − 240 = 4080 不触钳制；vh 实测先行，公式随 vh 联动不写死）
  expect(v.scrollTop, '滚动跟随贴底对齐：scrollTop = 行底(index×36+36) − 视口高(240)').toBe(25 * 36 + 36 - 240)

  // Enter 写回 value（单选选中收起；非 searchable 焦点通道在活动行上，Enter 走行选中）
  await page.keyboard.press('Enter')
  await expect(page.locator('#e2e-sel-v-off')).toHaveAttribute('value', 'v25')

  // —— 非虚拟对照组（同页 3 项小集合）：activedescendant 正常指向同树选项行 ——
  await openPanel(page, 'e2e-sel-plain')
  await focusPart(page, 'e2e-sel-plain', 'trigger')
  for (let k = 0; k < 2; k++) await page.keyboard.press('ArrowDown')
  const p = await readA11yState(page, 'oas-select', 'e2e-sel-plain')
  expect(p.activedescendant, '非虚拟同树保留 activedescendant（防恒不写的反向回归）').toBe('opt-2')
  const inTree = await page.evaluate((i) => {
    const root = document.querySelector(`#${i}`)!.shadowRoot!
    const ref = root.querySelector('[part="trigger"]')!.getAttribute('aria-activedescendant')!
    return root.querySelector(`#${ref}`) != null
  }, 'e2e-sel-plain')
  expect(inTree, 'IDREF 指向的行与触发器同树（AT 可解析）').toBe(true)
  expect(p.liveText, '原位同树形态不写 live region（activedescendant 已可读，避免重复播报）').toBe('')
})

test('select virtual + portal=off（searchable）：高亮变更不写 IDREF，播报走 live region 且随过滤刷新', async ({
  page,
}) => {
  await page.goto('/components/select.html', { waitUntil: 'domcontentloaded' })
  await mountInstance(
    page,
    'oas-select',
    'e2e-sel-v-search',
    { virtual: '', searchable: '', portal: 'off' },
    OPTIONS_120,
    150,
  )
  await openPanel(page, 'e2e-sel-v-search')
  // 展开后焦点自动进搜索框（WebKit 下 click 后焦点异步生效，显式对齐一次），展开即播报首项
  await focusPart(page, 'e2e-sel-v-search', 'search-input')
  await page.waitForFunction(
    (i) => document.querySelector(`#${i}`)!.shadowRoot!.querySelector('.a11y-live')!.textContent?.includes('选项 0'),
    'e2e-sel-v-search',
    { timeout: 5000 },
  )
  // 方向键从搜索框通道驱动高亮
  for (let k = 0; k < 3; k++) await page.keyboard.press('ArrowDown')
  const v = await readA11yState(page, 'oas-select', 'e2e-sel-v-search')
  expect(v.activedescendant, '虚拟承载（searchable 同规）不写悬空 IDREF').toBeNull()
  expect(v.liveText, '方向键播报跟随').toContain('选项 3')
  // 过滤收缩：高亮停在第 4 项（3 次方向键），播报刷新为过滤子集口径
  //（「选项 9」命中 选项 9 + 90~99 共 11 项，当前高亮「选项 92」= 4 之 11）
  await page.keyboard.insertText('选项 9')
  await page.waitForFunction(
    (i) => document.querySelector(`#${i}`)!.shadowRoot!.querySelector('.a11y-live')!.textContent?.includes('4 之 11'),
    'e2e-sel-v-search',
    { timeout: 5000 },
  )
  const filtered = await readA11yState(page, 'oas-select', 'e2e-sel-v-search')
  expect(filtered.liveText, '过滤收缩后播报刷新（不残留旧口径）').toContain('选项 92')
  expect(filtered.liveText, 'N 之 M 随过滤子集更新').toContain('4 之 11')
  // 追加无匹配词：清空播报防残留
  await page.keyboard.insertText('绝不存在的词')
  await page.waitForFunction(
    (i) => document.querySelector(`#${i}`)!.shadowRoot!.querySelector('.a11y-live')!.textContent === '',
    'e2e-sel-v-search',
    { timeout: 5000 },
  )
})

test('select 非虚拟 + portal=on：展开即播报 + 方向键播报（不写跨树 IDREF）；原位开态切 loading 不写悬空 IDREF', async ({
  page,
}) => {
  await page.goto('/components/select.html', { waitUntil: 'domcontentloaded' })
  await mountInstance(page, 'oas-select', 'e2e-sel-plain-on', { portal: 'on' }, OPTIONS_3, 150)
  await mountInstance(page, 'oas-select', 'e2e-sel-loading', { portal: 'off' }, OPTIONS_3, 480)

  // —— 非虚拟 + portal=on：面板在宿主 shadow，展开即播报（此前无此通道读屏不知高亮落点）——
  await openPanel(page, 'e2e-sel-plain-on')
  await focusPart(page, 'e2e-sel-plain-on', 'trigger')
  const r = await readA11yState(page, 'oas-select', 'e2e-sel-plain-on')
  expect(r.activedescendant, 'portal 态不写跨宿主 shadow 的悬空 IDREF').toBeNull()
  expect(r.liveText, '展开即播报当前高亮项').toContain('苹果')
  await page.keyboard.press('ArrowDown')
  const moved = await readA11yState(page, 'oas-select', 'e2e-sel-plain-on')
  expect(moved.liveText, '方向键播报跟随').toContain('香蕉')
  expect(moved.activedescendant, '方向键后仍不写跨树 IDREF').toBeNull()

  // —— 非虚拟原位开态切 loading：行被清空只渲染占位，IDREF 悬空不写；结束恢复 ——
  await openPanel(page, 'e2e-sel-loading')
  const before = await readA11yState(page, 'oas-select', 'e2e-sel-loading')
  expect(before.activedescendant, '前置：原位展开指向高亮行').toMatch(/^opt-\d+$/)
  await page.evaluate((i) => document.querySelector(`#${i}`)!.setAttribute('loading', ''), 'e2e-sel-loading')
  const loading = await readA11yState(page, 'oas-select', 'e2e-sel-loading')
  expect(loading.activedescendant, 'loading 占位期行被清空，悬空 IDREF 不写').toBeNull()
  await page.evaluate((i) => document.querySelector(`#${i}`)!.removeAttribute('loading'), 'e2e-sel-loading')
  await page.waitForFunction(
    (i) => document.querySelector(`#${i}`)!.shadowRoot!.querySelector('.option') != null,
    'e2e-sel-loading',
    { timeout: 5000 },
  )
  const restored = await readA11yState(page, 'oas-select', 'e2e-sel-loading')
  expect(restored.activedescendant, 'loading 结束重渲染后自动恢复指向').toMatch(/^opt-\d+$/)
})

test('select virtual + portal=on（默认，非 searchable）：焦点委托在行上时开态属性 update 不写 live（防「焦点朗读 + live」双播）', async ({
  page,
}) => {
  await page.goto('/components/select.html', { waitUntil: 'domcontentloaded' })
  await mountInstance(page, 'oas-select', 'e2e-sel-v-on', { virtual: '' }, OPTIONS_120, 150)
  await openPanel(page, 'e2e-sel-v-on')
  // 展开即焦点委托进活动行（portal 下 roving focus 照常生效）：非 searchable 由 AT 读焦点
  // 承担朗读，live region 必须保持空——曾按 portalSession 误判形态，开态任意属性 update
  // （renderListbox 收尾）写入 live 造成「焦点朗读 + live」双播
  await page.waitForFunction(
    (i) => (document.querySelector(`#${i}`) as HTMLElement & { rowFocusActive?: boolean }).rowFocusActive === true,
    'e2e-sel-v-on',
    { timeout: 5000 },
  )
  const opened = await readA11yState(page, 'oas-select', 'e2e-sel-v-on')
  expect(opened.activedescendant, '虚拟承载不写悬空 IDREF').toBeNull()
  expect(opened.liveText, '前置：焦点通道承担朗读，live 保持空').toBe('')
  // 开态任意属性 update（size / value / 异步 options）走 renderListbox 收尾——live 仍须保持空
  await page.evaluate((i) => {
    const el = document.querySelector(`#${i}`) as HTMLElement
    el.setAttribute('size', 'small')
    el.setAttribute('value', 'v3')
    el.setAttribute(
      'options',
      JSON.stringify(Array.from({ length: 120 }, (_, k) => ({ label: `城市 ${k}`, value: `c${k}` }))),
    )
  }, 'e2e-sel-v-on')
  await page.waitForFunction(
    (i) => {
      const el = document.querySelector(`#${i}`)!
      return (el.shadowRoot!.querySelector('.a11y-live')?.textContent ?? '') === ''
    },
    'e2e-sel-v-on',
    { timeout: 5000 },
  )
  const after = await readA11yState(page, 'oas-select', 'e2e-sel-v-on')
  expect(after.liveText, '开态 update 后 live 仍空（写 live 即与焦点朗读双播）').toBe('')
  expect(after.activedescendant, '仍不写悬空 IDREF').toBeNull()
})

test('tree-select 非虚拟 + portal=on（默认）：展开即播报 + 方向键播报（不写跨树 IDREF）', async ({ page }) => {
  await page.goto('/components/tree-select.html', { waitUntil: 'domcontentloaded' })
  await mountInstance(page, 'oas-tree-select', 'e2e-ts-plain-on', { portal: 'on' }, TREE_SMALL, 150)
  await openPanel(page, 'e2e-ts-plain-on')
  await focusPart(page, 'e2e-ts-plain-on', 'trigger')
  const r = await readA11yState(page, 'oas-tree-select', 'e2e-ts-plain-on')
  expect(r.activedescendant, 'portal 态不写跨宿主 shadow 的悬空 IDREF').toBeNull()
  expect(r.liveText, '展开即播报当前高亮项（此前 IDREF 与播报双静默）').toContain('前端')
  await page.keyboard.press('ArrowDown')
  const moved = await readA11yState(page, 'oas-tree-select', 'e2e-ts-plain-on')
  expect(moved.liveText, '方向键播报跟随').toContain('后端')
  expect(moved.activedescendant, '方向键后仍不写跨树 IDREF').toBeNull()
})

test('tree-select virtual + portal=off：无悬空 IDREF + live 播报；非虚拟对照组同树 IDREF 保留', async ({ page }) => {
  await page.goto('/components/tree-select.html', { waitUntil: 'domcontentloaded' })
  await mountInstance(
    page,
    'oas-tree-select',
    'e2e-ts-v-off',
    { virtual: '', portal: 'off', expanded: '["root"]' },
    TREE_OPTIONS,
    150,
  )
  await mountInstance(page, 'oas-tree-select', 'e2e-ts-plain', { portal: 'off' }, TREE_SMALL, 480)

  // —— 虚拟 + 原位：行恒渲染在 vlist 内层 shadow（与 portal 无关），播报走 live region ——
  await openPanel(page, 'e2e-ts-v-off')
  await focusPart(page, 'e2e-ts-v-off', 'trigger')
  await page.waitForFunction(
    (i) => document.querySelector(`#${i}`)!.shadowRoot!.querySelector('.a11y-live')!.textContent?.includes('根'),
    'e2e-ts-v-off',
    { timeout: 5000 },
  )
  // 12 次：高亮到「节点 11」（可见序第 13 项）；scrollActiveIntoView 直写 viewport.scrollTop，
  // 贴底对齐与 vlist.scrollToIndex auto 同式
  for (let k = 0; k < 12; k++) await page.keyboard.press('ArrowDown')
  await waitForAlignedState(page, 'oas-tree-select', 'e2e-ts-v-off', 12)
  const v = await readA11yState(page, 'oas-tree-select', 'e2e-ts-v-off')
  expect(v.activedescendant, '虚拟承载不写跨 vlist 内层 shadow 的悬空 IDREF').toBeNull()
  expect(v.liveText, '方向键播报跟随（可见序：根 → 节点 0…，第 13 项为节点 11）').toContain('节点 11')
  expect(v.activeIndex, '前置：高亮行 index').toBe(12)
  expect(v.vh, 'vlist 视口高按 height 属性缺省 288').toBe(288)
  // 精确契约（scrollActiveIntoView 贴底对齐）：行高 36（item-height 缺省）× 高亮
  // index 12 → 行顶 432、行底 468 越出 288 视口 → scrollTop = 行底 − 视口高 = 180
  expect(v.scrollTop, '滚动跟随贴底对齐：scrollTop = 行底(index×36+36) − 视口高(288)').toBe(12 * 36 + 36 - 288)

  // —— 非虚拟对照组：同树 IDREF 保留 ——
  await openPanel(page, 'e2e-ts-plain')
  await focusPart(page, 'e2e-ts-plain', 'trigger')
  await page.keyboard.press('ArrowDown')
  const p = await readA11yState(page, 'oas-tree-select', 'e2e-ts-plain')
  expect(p.activedescendant, '非虚拟同树保留 activedescendant（防恒不写的反向回归）').toMatch(/^tree-opt-\d+$/)
  const inTree = await page.evaluate((i) => {
    const root = document.querySelector(`#${i}`)!.shadowRoot!
    const ref = root.querySelector('[part="trigger"]')!.getAttribute('aria-activedescendant')!
    return root.querySelector(`#${ref}`) != null
  }, 'e2e-ts-plain')
  expect(inTree, 'IDREF 指向的行与触发器同树').toBe(true)
  expect(p.liveText, '原位同树形态不写 live region').toBe('')
})

test('tree-select 非虚拟 + portal=off + loading：无悬空 IDREF（行引用可解析）', async ({ page }) => {
  await page.goto('/components/tree-select.html', { waitUntil: 'domcontentloaded' })
  await mountInstance(page, 'oas-tree-select', 'e2e-ts-loading', { portal: 'off' }, TREE_SMALL, 150)
  await openPanel(page, 'e2e-ts-loading')
  await focusPart(page, 'e2e-ts-loading', 'trigger')
  const before = await readA11yState(page, 'oas-tree-select', 'e2e-ts-loading')
  expect(before.activedescendant, '前置：原位展开指向高亮节点行').toMatch(/^tree-opt-\d+$/)
  await page.evaluate((i) => document.querySelector(`#${i}`)!.setAttribute('loading', ''), 'e2e-ts-loading')
  await page.waitForFunction(
    (i) => document.querySelector(`#${i}`)!.getAttribute('loading') != null,
    'e2e-ts-loading',
    { timeout: 5000 },
  )
  // tree-select 的 loading 是附加态（spinner 叠加，节点行保留在同树）：IDREF 要么不写、
  // 要么指向同树实际存在的行——不得出现悬空引用
  const dangling = await page.evaluate((i) => {
    const root = document.querySelector(`#${i}`)!.shadowRoot!
    const ref = root.querySelector('[part="trigger"]')!.getAttribute('aria-activedescendant')
    if (ref == null) return false
    return root.querySelector(`#${ref}`) == null
  }, 'e2e-ts-loading')
  expect(dangling, 'loading 态无悬空 IDREF（axe aria-valid-attr-value 口径）').toBe(false)
})
