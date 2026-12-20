// portal 程序终复核修复回归：五类 Critical 缺陷的固化断言。
// 覆盖：非受控开合 portal 落位（曾为死代码）/ 受控面板内交互不误判外点 / filter drawer 连选不关 /
// 高层级浮层内嵌下拉可点（层级协调）/ open 态移除元素不留孤儿宿主。
import { test, expect } from '@playwright/test'
import { gotoFixture, up } from './helpers'

declare global {
  interface Window {
    __ovlHost: (el: Element | null | undefined) => HTMLElement | null
    __ovlRoot: (el: Element | null | undefined) => ShadowRoot | null
    __ovlLight: (el: Element | null | undefined) => Element | null
    __ovlInner: (scope: string, tag: string) => Element | null
  }
}

async function defined(page: import('@playwright/test').Page, tag: string) {
  await page.waitForFunction((t) => customElements.get(t) != null, tag, { timeout: 15000 })
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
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

test('下拉族非受控开合：点击触发器即 portal 落位（死代码回归）', async ({ page }) => {
  await page.goto('/components/select.html', { waitUntil: 'domcontentloaded' })
  await defined(page, 'oas-select')
  await defined(page, 'oas-date-picker')
  // select 非受控：点击触发器展开
  const sel = page.locator('oas-select').first()
  await sel.locator('.trigger').click()
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-select').length > 0, null, { timeout: 5000 })
  await page.keyboard.press('Escape')

  // date-picker 非受控（同 tab 页自建实例）
  await page.evaluate(() => {
    const el = document.createElement('oas-date-picker')
    el.id = 'dp-nc'
    document.body.appendChild(el)
  })
  await up(page, '#dp-nc')
  await page.evaluate(() => {
    const el = document.querySelector('#dp-nc')!
    ;(el.shadowRoot?.querySelector('.trigger') as HTMLElement | null)?.click()
  })
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-date-picker').length > 0, null, {
    timeout: 5000,
  })
})

test('date-picker 受控：面板内点击日期不误判外点（外点判定扩宿主回归）', async ({ page }) => {
  await page.goto('/components/date-picker.html', { waitUntil: 'domcontentloaded' })
  await defined(page, 'oas-date-picker')
  await page.evaluate(() => {
    const el = document.createElement('oas-date-picker')
    el.id = 'dp-ctl'
    el.setAttribute('open', '')
    document.body.appendChild(el)
    const changes: string[] = []
    el.addEventListener('oas-open-change', (e) => changes.push(String((e as CustomEvent).detail?.open)))
    ;(window as unknown as { __dpChanges: string[] }).__dpChanges = changes
  })
  await up(page, '#dp-ctl')
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-date-picker').length > 0, null, {
    timeout: 5000,
  })
  // 面板内点击「非关闭区域」（面板标题栏）：外点误判回归——点日期是合法关闭语义，不作此断言
  await page.evaluate(() => {
    const ph = document.querySelector('.oas-portal-date-picker')!
    const heading = ph.shadowRoot?.querySelector('[class*="head"], [part*="head"], .panel-title, .panel')!
    const target = (heading?.firstElementChild as HTMLElement) ?? (heading as HTMLElement)
    target.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
  })
  // 负向计时断言：面板内交互若被误判外点会在此窗口内派发 open-change(false)——
  // 时间流逝即被测语义，无 DOM 信号可等，时间窗在 evaluate 内表达
  await page.evaluate(() => new Promise<void>((r) => setTimeout(r, 300)))
  const r = await page.evaluate(() => ({
    changes: (window as unknown as { __dpChanges: string[] }).__dpChanges,
    stillOpen: !!document.querySelector('.oas-portal-date-picker'),
  }))
  // 面板内交互不得派发 open-change(false)（误判外点即关的回归）
  expect(r.changes.filter((c) => c === 'false')).toHaveLength(0)
  expect(r.stillOpen).toBe(true)
})

test('filter drawer：面板内连选保持展开（外点扩宿主回归）', async ({ page }) => {
  await page.goto('/components/filter.html', { waitUntil: 'domcontentloaded' })
  await defined(page, 'oas-filter')
  await page.evaluate(() => {
    const el = document.createElement('oas-filter')
    el.id = 'ft-drawer-portal'
    el.setAttribute('panel', 'drawer')
    el.setAttribute(
      'groups',
      // groups 契约 = [{ key, label, multiple?, options: [{ value, label }] }]：
      // 缺 key/options 的条目会被 parseGroups 跳过（面板无选项、点选成空操作）
      JSON.stringify([
        {
          key: 'color',
          label: '颜色',
          multiple: true,
          options: [
            { label: '红', value: 'red' },
            { label: '蓝', value: 'blue' },
          ],
        },
      ]),
    )
    document.body.appendChild(el)
  })
  await up(page, '#ft-drawer-portal')
  await page.evaluate(() => {
    const el = document.querySelector('#ft-drawer-portal')!
    ;(el.shadowRoot?.querySelector('[part="trigger"]') as HTMLElement | null)?.click()
  })
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-filter-panel').length > 0, null, {
    timeout: 5000,
  })
  // 连续点选两个选项（曾：点第一项抽屉即关）
  for (let i = 0; i < 2; i++) {
    await page.evaluate((idx) => {
      const el = document.querySelector('#ft-drawer-portal')!
      const ph = [...document.querySelectorAll('.oas-portal-filter-panel')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner === el,
      )
      const opt = ph?.shadowRoot?.querySelectorAll('[role="checkbox"], [part="option"]')[idx] as HTMLElement | null
      opt?.click()
    }, i)
    // 点选生效有 DOM 信号（aria-checked 翻转）：轮询到选中落地再验抽屉未关，替代固定 sleep
    await expect
      .poll(
        () =>
          page.evaluate((idx) => {
            const el = document.querySelector('#ft-drawer-portal')!
            const ph = [...document.querySelectorAll('.oas-portal-filter-panel')].find(
              (h) => (h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner === el,
            )
            return (
              ph?.shadowRoot
                ?.querySelectorAll('[role="checkbox"], [part="option"]')
                [idx]?.getAttribute('aria-checked') ?? null
            )
          }, i),
        '第 ' + (i + 1) + ' 次点选生效',
      )
      .toBe('true')
    const stillOpen = await page.evaluate(() => document.querySelectorAll('.oas-portal-filter-panel').length > 0)
    expect(stillOpen, '第 ' + (i + 1) + ' 次点选后抽屉应保持展开').toBe(true)
  }
})

test('bottom-sheet 内嵌 select：层级协调后下拉可见可点（层级协调回归）', async ({ page }) => {
  await page.goto('/components/bottom-sheet.html', { waitUntil: 'domcontentloaded' })
  await defined(page, 'oas-bottom-sheet')
  await defined(page, 'oas-select')
  // 自建打开的 bottom-sheet，内嵌一个 select
  await page.evaluate(() => {
    const sheet = document.createElement('oas-bottom-sheet')
    sheet.id = 'bs-nested'
    sheet.setAttribute('open', '')
    sheet.innerHTML = '<div style="padding:16px"><oas-select id="sel-nested"></oas-select></div>'
    document.body.appendChild(sheet)
  })
  await up(page, '#bs-nested')
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-bottom-sheet').length > 0, null, {
    timeout: 5000,
  })
  // 注入 select 选项（升级后再注，避免创建时序问题）
  await page.evaluate(() => {
    const sel = document.querySelector('#sel-nested')!
    sel.setAttribute(
      'options',
      JSON.stringify([
        { label: '选项甲', value: 'jia' },
        { label: '选项乙', value: 'yi' },
      ]),
    )
  })
  // 展开 select（面板应 portal 且 z 高于 sheet 宿主）
  await page.evaluate(() => {
    const sel = document.querySelector('#sel-nested')!
    ;(sel.shadowRoot?.querySelector('.trigger') as HTMLElement | null)?.click()
  })
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-select').length > 0, null, { timeout: 5000 })
  const r = await page.evaluate(() => {
    const sheetZ = Number(getComputedStyle(document.querySelector('.oas-portal-bottom-sheet')!).zIndex)
    const selZ = Number(getComputedStyle(document.querySelector('.oas-portal-select')!).zIndex)
    return { sheetZ, selZ }
  })
  // select 宿主 z 高于 sheet 宿主（层级协调回归：曾 1000 < 1040 被遮罩压住）
  expect(r.selZ).toBeGreaterThan(r.sheetZ)
  // 真实点击选项 → 值生效（可点性回归）：值写回有 DOM 信号，轮询等待（首选项 = 选项甲/jia）
  await page.evaluate(() => {
    const ph = document.querySelector('.oas-portal-select')!
    ;(ph.shadowRoot?.querySelector('[role="option"], .option') as HTMLElement | null)?.click()
  })
  await expect
    .poll(() => page.evaluate(() => document.querySelector('#sel-nested')!.getAttribute('value')), '点选后值写回宿主')
    .toBe('jia')
})

test('open 态移除元素：无孤儿 portal 宿主（断连回收回归）', async ({ page }) => {
  await page.goto('/components/select.html', { waitUntil: 'domcontentloaded' })
  await defined(page, 'oas-select')
  await page.evaluate(() => {
    const el = document.createElement('oas-select')
    el.id = 'sel-orphan'
    el.setAttribute('open', '')
    document.body.appendChild(el)
  })
  await up(page, '#sel-orphan')
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-select').length > 0, null, { timeout: 5000 })
  // open 态直接移除元素（路由切换 / v-if 场景）
  await page.evaluate(() => document.querySelector('#sel-orphan')!.remove())
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-select').length === 0, null, {
    timeout: 5000,
  })
})
test('modal 内嵌 select：层级账本纳入非 portal 浮层（responsive 指南承诺场景回归）', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await defined(page, 'oas-modal')
  await defined(page, 'oas-select')
  await page.evaluate(() => {
    const modal = document.createElement('oas-modal')
    modal.id = 'modal-nested'
    modal.setAttribute('visible', '')
    modal.setAttribute('title', '内嵌下拉')
    modal.innerHTML =
      '<div style="padding:16px"><oas-select id="sel-in-modal"></oas-select></div><div slot="footer"></div>'
    // 先配好 options 再连接：连接即同步桥接进 portal 宿主，连接后 modal.querySelector 查不到子节点
    const sel = modal.querySelector('oas-select')!
    sel.setAttribute(
      'options',
      JSON.stringify([
        { label: '选项甲', value: 'jia' },
        { label: '选项乙', value: 'yi' },
      ]),
    )
    document.body.appendChild(modal)
  })
  await up(page, '#modal-nested')
  await page.evaluate(() => {
    const sel = document.querySelector('#sel-in-modal')!
    ;(sel.shadowRoot?.querySelector('.trigger') as HTMLElement | null)?.click()
  })
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-select').length > 0, null, { timeout: 5000 })
  // 层级：select 宿主高于 modal 遮罩/面板（曾 1000 < 1050/1051 被压住不可见不可点）
  const r = await page.evaluate(() => {
    const selHost = document.querySelector('.oas-portal-select')!
    const selZ = Number(getComputedStyle(selHost).zIndex)
    const mask = window.__ovlRoot(document.querySelector('oas-modal[visible]'))?.querySelector('.mask')
    const maskZ = mask ? Number(getComputedStyle(mask).zIndex) : null
    // 点击选项 → 值生效（可点性）
    const opt = selHost.shadowRoot?.querySelector('[role="option"], .option') as HTMLElement | null
    opt?.click()
    return { selZ, maskZ }
  })
  expect(r.maskZ !== null && Number.isFinite(r.maskZ), 'modal 遮罩计算层级可读取（portal 宿主内）').toBe(true)
  expect(r.selZ).toBeGreaterThan(r.maskZ!)
  // 真实点击选项 → 值写回宿主（可点性回归）：值写回有 DOM 信号，轮询等待（首选项 = 选项甲/jia）
  await expect
    .poll(() => page.evaluate(() => document.querySelector('#sel-in-modal')!.getAttribute('value')), '点选后值写回宿主')
    .toBe('jia')
})
test('context-menu open 态移除元素：无孤儿菜单宿主（断连回收回归）', async ({ page }) => {
  await page.goto('/components/context-menu.html', { waitUntil: 'domcontentloaded' })
  await defined(page, 'oas-context-menu')
  await page.evaluate(() => {
    const el = document.createElement('oas-context-menu') as HTMLElement & {
      show?: (x: number, y: number) => void
    }
    el.id = 'cm-orphan'
    el.setAttribute(
      'items',
      JSON.stringify([
        { label: '动作一', value: 'a' },
        { label: '动作二', value: 'b' },
      ]),
    )
    document.body.appendChild(el)
    const b = el.getBoundingClientRect()
    el.show?.(b.x + 10, b.y + 10)
  })
  await up(page, '#cm-orphan')
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-contextmenu').length > 0, null, {
    timeout: 5000,
  })
  // open 态直接移除元素（曾：菜单永久孤儿驻留，Esc/外点均无效）
  await page.evaluate(() => document.querySelector('#cm-orphan')!.remove())
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-contextmenu').length === 0, null, {
    timeout: 5000,
  })
})

test('table 过滤面板：点面板内非选项区（标题）保持展开（composedPath 判定回归）', async ({ page }) => {
  await page.goto('/components/table.html', { waitUntil: 'domcontentloaded' })
  await defined(page, 'oas-table')
  await page.evaluate(() => {
    const el = document.createElement('oas-table')
    el.id = 'tb-title'
    el.setAttribute('columns', JSON.stringify([{ key: 'name', title: '名称', filterable: true }]))
    el.setAttribute('data', JSON.stringify([{ name: '甲' }]))
    document.body.appendChild(el)
  })
  await up(page, '#tb-title')
  await page.evaluate(() => {
    const el = document.querySelector('#tb-title')!
    ;(el.shadowRoot?.querySelector('th[data-key="name"] .filter-btn') as HTMLElement | null)?.click()
  })
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-table-filter').length > 0, null, {
    timeout: 5000,
  })
  // 点面板标题区（非选项）：曾 contains 判定在 portal 态恒 false → 一点即关
  await page.evaluate(() => {
    const el = document.querySelector('#tb-title')!
    const ph = [...document.querySelectorAll('.oas-portal-table-filter')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner === el,
    )
    ;(ph?.shadowRoot?.querySelector('.filter-title') as HTMLElement | null)?.click()
  })
  // 负向计时断言：点非选项区若被误判外点会在此窗口内关闭面板——时间流逝即被测语义，
  // 无 DOM 信号可等，时间窗在 evaluate 内表达
  await page.evaluate(() => new Promise<void>((r) => setTimeout(r, 300)))
  const stillOpen = await page.evaluate(() => document.querySelectorAll('.oas-portal-table-filter').length > 0)
  expect(stillOpen, '点面板标题区不得关闭').toBe(true)
})

test('date-picker document 级 Tab 兜底：焦点在 body 时 Tab 收面板（同通道回归）', async ({ page }) => {
  await page.goto('/components/date-picker.html', { waitUntil: 'domcontentloaded' })
  await defined(page, 'oas-date-picker')
  // 非受控流：点击触发器展开（受控 open 直写时组件按契约只派发 oas-open-change 不擅自关闭，
  // Tab 兜底无法断言「收面板」——受控宿主契约由受控通道测试覆盖）
  await page.evaluate(() => {
    const el = document.createElement('oas-date-picker')
    el.id = 'dp-tab'
    document.body.appendChild(el)
  })
  await up(page, '#dp-tab')
  await page.evaluate(() => {
    const el = document.querySelector('#dp-tab')!
    ;(el.shadowRoot?.querySelector('.trigger') as HTMLElement | null)?.click()
  })
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-date-picker').length > 0, null, {
    timeout: 5000,
  })
  // 焦点落 body（Safari 点击不聚焦形态）→ document 级 Tab 兜底通道应收面板（曾无此通道悬空不收）。
  // 直接派发 document keydown：确定性命中 handleDocTabKey 通道（真实 Tab 的焦点迁移跨引擎时序不稳）
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.evaluate(() =>
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, composed: true })),
  )
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-date-picker').length === 0, null, {
    timeout: 5000,
  })
})

test('popconfirm focus 触发：Tab 迁出关闭且焦点不弹回触发器（focusout 通道回归）', async ({ page }) => {
  await page.goto('/components/popconfirm.html', { waitUntil: 'domcontentloaded' })
  await defined(page, 'oas-popconfirm')
  await page.evaluate(() => {
    const el = document.createElement('oas-popconfirm')
    el.id = 'pc-focus'
    el.setAttribute('trigger', 'focus')
    el.setAttribute('title', '确认操作')
    el.innerHTML = '<button id="pc-focus-trig">触发</button>'
    document.body.appendChild(el)
    // 焦点迁移目标（Tab 的下一站）
    const after = document.createElement('button')
    after.id = 'pc-after'
    after.textContent = '下一站'
    document.body.appendChild(after)
  })
  await up(page, '#pc-focus')
  await page.evaluate(() => (document.querySelector('#pc-focus-trig') as HTMLElement).focus())
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-popconfirm').length > 0, null, {
    timeout: 5000,
  })
  // 焦点迁出面板 → focusout 通道关闭；焦点自然落到迁移目标（不弹回触发器）。
  // 程序化焦点迁移（真实 Tab 的落点跨引擎不稳，语义等价：focusout + relatedTarget 在宿主外）
  await page.evaluate(() => (document.querySelector('#pc-after') as HTMLElement).focus())
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-popconfirm').length === 0, null, {
    timeout: 5000,
  })
  const focusId = await page.evaluate(() => document.activeElement?.id ?? '')
  expect(focusId, '焦点应自然前进（不弹回触发器）').toBe('pc-after')
})

test('tree-select 开态断连重连：portal 重建 + 外点恢复（重连对称回归）', async ({ page }) => {
  await page.goto('/components/tree-select.html', { waitUntil: 'domcontentloaded' })
  await defined(page, 'oas-tree-select')
  await page.evaluate(() => {
    const el = document.createElement('oas-tree-select')
    el.id = 'ts-reconn'
    el.setAttribute(
      'options',
      JSON.stringify([{ label: '节点一', value: 'n1', children: [{ label: '子节点', value: 'n1-1' }] }]),
    )
    document.body.appendChild(el)
  })
  await up(page, '#ts-reconn')
  // 非受控展开（点击触发器）
  await page.evaluate(() => {
    const el = document.querySelector('#ts-reconn')!
    ;(el.shadowRoot?.querySelector('[part="trigger"]') as HTMLElement | null)?.click()
  })
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-tree-select').length > 0, null, {
    timeout: 5000,
  })
  // open 态断连再重连（曾：portal 不重建 + 外点监听永久失效）
  await page.evaluate(() => {
    const el = document.querySelector('#ts-reconn')!
    el.remove()
    document.body.appendChild(el)
  })
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-tree-select').length > 0, null, {
    timeout: 5000,
  })
  // 外点点击 → 面板收起（外点监听恢复回归）
  await page.evaluate(() => document.body.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true })))
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-tree-select').length === 0, null, {
    timeout: 5000,
  })
})
test('context-menu 默认 portal：右键打开、菜单内焦点、关闭回焦触发源（焦点回原位回归）', async ({ page }) => {
  await page.goto('/components/context-menu.html', { waitUntil: 'domcontentloaded' })
  await defined(page, 'oas-context-menu')
  // 组件设计：右键自身插槽内容打开 + 记录触发源（rememberTrigger 只认组件内目标）
  await page.evaluate(() => {
    const el = document.createElement('oas-context-menu')
    el.id = 'cm-portal-def'
    el.setAttribute(
      'items',
      JSON.stringify([
        { label: '动作一', value: 'a' },
        { label: '动作二', value: 'b' },
      ]),
    )
    el.innerHTML = '<button id="cm-rightclick-target" style="padding:12px">右键目标</button>'
    document.body.appendChild(el)
  })
  await up(page, '#cm-portal-def')
  await page.evaluate(() => {
    const el = document.querySelector('#cm-portal-def')!
    const btn = el.querySelector('#cm-rightclick-target') as HTMLElement
    btn.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 40 }))
  })
  // 菜单打开（portal 无关断言：宿主存在或锚显隐二选一，规避环境差异）
  await page.waitForFunction(
    () => {
      const el = document.querySelector('#cm-portal-def')
      if (!el) return false
      const anchor = el.shadowRoot?.querySelector('.menu-anchor')
      const portalOpen = document.querySelectorAll('.oas-portal-contextmenu').length > 0
      return portalOpen || (anchor != null && !anchor.hasAttribute('hidden'))
    },
    null,
    { timeout: 5000 },
  )
  // 打开焦点断言：portal 宿主 shadow 内 oas-menu 持焦 + 方向键产生活动项
  // （曾：打开即丢焦点到 body 且用例未断言焦点——C 级回归全绿漏检）
  const focusOk = await page.evaluate(() => {
    const el = document.querySelector('#cm-portal-def')!
    const ph = [...document.querySelectorAll('.oas-portal-contextmenu')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner === el,
    )
    const menuRoot = ph?.shadowRoot?.querySelector('oas-menu')
    const innerFocused = menuRoot ? menuRoot.shadowRoot?.activeElement != null : false
    return { innerFocused, portal: !!ph }
  })
  expect(focusOk.portal, '菜单已落位 portal 宿主').toBe(true)
  expect(focusOk.innerFocused, '焦点在菜单内（不丢 body）').toBe(true)
  await page.keyboard.press('ArrowDown')
  const activeItem = await page.evaluate(() => {
    const el = document.querySelector('#cm-portal-def')!
    const ph = [...document.querySelectorAll('.oas-portal-contextmenu')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner === el,
    )
    return ph?.shadowRoot?.querySelector('oas-menu')?.shadowRoot?.querySelector('[part="item"].active, .active') != null
  })
  expect(activeItem, '方向键导航产生活动项（键盘可达）').toBe(true)
  // 关闭走 el.close()（宿主公开 API，经 update 关闭分支的焦点回还判定；Esc 层 handler 亦调 close() 进同分支，其额外 target.focus() 与分支回焦双保险）
  await page.evaluate(() => (document.querySelector('#cm-portal-def') as unknown as { close: () => void }).close())
  await page.waitForFunction(
    () => {
      const el = document.querySelector('#cm-portal-def')
      const anchor = el?.shadowRoot?.querySelector('.menu-anchor')
      const portalGone = document.querySelectorAll('.oas-portal-contextmenu').length === 0
      return portalGone && (anchor == null || anchor.hasAttribute('hidden'))
    },
    null,
    { timeout: 5000 },
  )
  const focusId = await page.evaluate(() => document.activeElement?.id ?? '')
  expect(focusId, '关闭后焦点回触发源（不丢 body）').toBe('cm-rightclick-target')
})

// portal 桥接事件回传回归：slotSelector 命中的 light 子节点物理搬进 portal 宿主后，其冒泡
// 事件（原生 click 与本库 oas-change）经转发回传 owner 与框架根容器——宿主委托与根容器委托
// 均可达、各恰 1 次（曾为断链：宿主与 #root 委托同时失联）。console 零告警。
test('modal 桥接插槽事件回传：click 与 oas-change 到达 modal 与外层容器各恰 1 次', async ({ page }) => {
  const errors = await gotoFixture(page, { waitFor: ['oas-modal', 'oas-checkbox'] })
  await page.evaluate(() => {
    const root = document.createElement('div')
    root.id = 'app-root'
    const modal = document.createElement('oas-modal')
    modal.setAttribute('visible', '')
    const cb = document.createElement('oas-checkbox')
    cb.setAttribute('value', 'price')
    cb.textContent = '价格'
    const btn = document.createElement('button')
    btn.id = 'slot-btn'
    btn.type = 'button'
    btn.textContent = '插槽按钮'
    modal.append(cb, btn)
    root.appendChild(modal)
    document.body.appendChild(root)
    // composedPath / target / currentTarget 在监听内读取（传播中读取拿原事件源语义）
    const seen = { modal: [] as string[], root: [] as string[] }
    ;(window as unknown as { __slotEvents: unknown }).__slotEvents = seen
    const tagOf = (el: EventTarget | null) =>
      el instanceof Element ? el.tagName.toLowerCase() : el != null ? String(el) : 'null'
    modal.addEventListener('oas-change', (e) => {
      const src = tagOf(e.composedPath()[0] as EventTarget | null)
      seen.modal.push(`oas-change:${src}|target=${tagOf(e.target)}|cur=${tagOf(e.currentTarget)}`)
    })
    modal.addEventListener('click', (e) => {
      const src = tagOf(e.composedPath()[0] as EventTarget | null)
      seen.modal.push(`click:${src}|target=${tagOf(e.target)}|cur=${tagOf(e.currentTarget)}`)
    })
    root.addEventListener('oas-change', (e) => {
      seen.root.push(`oas-change|target=${tagOf(e.target)}|cur=${tagOf(e.currentTarget)}`)
    })
    root.addEventListener('click', (e) => {
      seen.root.push(`click|target=${tagOf(e.target)}|cur=${tagOf(e.currentTarget)}`)
    })
  })
  await up(page, 'oas-checkbox')
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-modal').length > 0, null, {
    timeout: 5000,
  })
  const bridged = await page.evaluate(() => {
    const modal = document.querySelector('oas-modal')
    const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === modal,
    )
    // checkbox 已被桥接搬进 body 级宿主（物理脱离 modal 子树）——必须从 document 查
    const cb = document.querySelector('oas-checkbox')
    return { bridged: !!host && !!cb && host.contains(cb) }
  })
  expect(bridged.bridged, 'checkbox 已桥接进 portal 宿主（断链修复前提）').toBe(true)

  // 动作一：点击 checkbox 内部 input → oas-change 与原生 click 到达 modal 与外层容器各恰 1 次
  await page.evaluate(() => {
    const cb = document.querySelector('oas-checkbox')!
    cb.shadowRoot!.querySelector('input')!.click()
  })
  await page.waitForFunction(() => {
    const seen = (window as unknown as { __slotEvents?: { modal: string[]; root: string[] } }).__slotEvents
    return (
      !!seen && seen.modal.some((x) => x.startsWith('oas-change')) && seen.root.some((x) => x.startsWith('oas-change|'))
    )
  })
  const afterCb = await page.evaluate(() => {
    const seen = (window as unknown as { __slotEvents: { modal: string[]; root: string[] } }).__slotEvents
    return JSON.parse(JSON.stringify(seen)) as { modal: string[]; root: string[] }
  })
  expect(afterCb.modal.filter((x) => x.startsWith('oas-change')).length, 'modal 收 oas-change 恰 1 次').toBe(1)
  expect(
    afterCb.modal.some((x) => x.startsWith('oas-change:oas-checkbox')),
    '事件原源为 checkbox（composedPath 保留）',
  ).toBe(true)
  expect(afterCb.modal, 'modal 监听内 target 为桥接子组件、currentTarget 为 modal').toContain(
    'oas-change:oas-checkbox|target=oas-checkbox|cur=oas-modal',
  )
  expect(afterCb.root.filter((x) => x.startsWith('oas-change')).length, '外层容器收 oas-change 恰 1 次').toBe(1)
  expect(afterCb.root, '外层容器监听内 target 为桥接子组件、currentTarget 为容器').toContain(
    'oas-change|target=oas-checkbox|cur=div',
  )
  // 插槽内 input 的原生 click（跨 checkbox shadow 边界）同样到达 modal 与 #root 各 1 次。
  // 真实引擎（三引擎一致实测）：composedPath()[0] 为最内层源节点 input，target 为引擎跨
  // shadow 重定向后的桥接子组件 checkbox，currentTarget 为监听所在元素
  expect(afterCb.modal.filter((x) => x.startsWith('click:')).length, 'modal 收原生 click 恰 1 次').toBe(1)
  expect(afterCb.modal, '原生 click 源为 input、target 为 checkbox（引擎重定向）').toContain(
    'click:input|target=oas-checkbox|cur=oas-modal',
  )
  expect(afterCb.root.filter((x) => x.startsWith('click')).length, '外层容器收原生 click 恰 1 次').toBe(1)
  expect(afterCb.root, '外层容器原生 click target 为 checkbox').toContain('click|target=oas-checkbox|cur=div')

  // 动作二：点击插槽内普通 button → click 到达 modal 与外层容器各恰 1 次
  await page.evaluate(() => {
    const seen = (window as unknown as { __slotEvents: { modal: string[]; root: string[] } }).__slotEvents
    seen.modal.length = 0
    seen.root.length = 0
    ;(document.querySelector('#slot-btn') as HTMLElement).click()
  })
  await page.waitForFunction(() => {
    const seen = (window as unknown as { __slotEvents?: { modal: string[]; root: string[] } }).__slotEvents
    return !!seen && seen.modal.length > 0 && seen.root.length > 0
  })
  const afterBtn = await page.evaluate(() => {
    const seen = (window as unknown as { __slotEvents: { modal: string[]; root: string[] } }).__slotEvents
    return JSON.parse(JSON.stringify(seen)) as { modal: string[]; root: string[] }
  })
  expect(
    afterBtn.modal.filter((x) => x === 'click:button|target=button|cur=oas-modal').length,
    'modal 收 click 恰 1 次（target 为插槽按钮）',
  ).toBe(1)
  expect(
    afterBtn.root.filter((x) => x === 'click|target=button|cur=div').length,
    '外层容器收 click 恰 1 次（target 为插槽按钮）',
  ).toBe(1)
  expect(errors, 'console/pageerror 零告警').toEqual([])
})

// 桥接事件回传后 popover 的宿主/owner 双绑定经转发溯源去重——否决 before-close 时单次插槽
// 点击只派发 1 次（曾双发：宿主原事件路径与 owner 克隆路径各处理一次）
test('popover 桥接插槽 dismiss-on-select + 否决 before-close：单次点击只派发 1 次', async ({ page }) => {
  const errors = await gotoFixture(page, { waitFor: ['oas-popover'] })
  await page.evaluate(() => {
    const el = document.createElement('oas-popover')
    el.setAttribute('append-to', 'body')
    el.setAttribute('dismiss-on-select', '')
    el.innerHTML =
      '<button>触发</button><div slot="content"><button id="e2e-dedup-slot-btn" type="button">插槽按钮</button></div>'
    document.body.appendChild(el)
    ;(window as unknown as { __dedupBeforeClose: number }).__dedupBeforeClose = 0
    el.addEventListener('oas-before-close', (e) => {
      const w = window as unknown as { __dedupBeforeClose: number }
      w.__dedupBeforeClose = (w.__dedupBeforeClose ?? 0) + 1
      e.preventDefault() // 否决：open 保持，第二次触发即双发实锤
    })
    el.setAttribute('open', '')
  })
  await up(page, 'oas-popover')
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-popover').length > 0, null, {
    timeout: 5000,
  })
  const bridged = await page.evaluate(() => {
    const el = document.querySelector('oas-popover')
    const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-popover')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
    )
    const btn = document.getElementById('e2e-dedup-slot-btn')
    return { bridged: !!host && !!btn && host.contains(btn) }
  })
  expect(bridged.bridged, '插槽按钮已桥接进 portal 宿主').toBe(true)
  await page.evaluate(() => document.getElementById('e2e-dedup-slot-btn')!.click())
  await page.waitForFunction(() => (window as unknown as { __dedupBeforeClose: number }).__dedupBeforeClose > 0)
  const count = await page.evaluate(() => (window as unknown as { __dedupBeforeClose: number }).__dedupBeforeClose)
  expect(count, '否决态下单次插槽点击 before-close 恰 1 次（宿主/owner 双绑定去重）').toBe(1)
  const open = await page.evaluate(() => document.querySelector('oas-popover')!.hasAttribute('open'))
  expect(open, 'before-close 被否决：面板保持打开').toBe(true)
  expect(errors, 'console/pageerror 零告警').toEqual([])
})

// 宿主守卫顺序无关回归：打开时插槽后置（0 桥接、转发器未挂），运行中动态追加插槽后点击——
// 宿主监听按桥接归属判定跳过原事件路径（与监听注册顺序无关），否决态下恰派发 1 次
test('popover 动态追加插槽 + 否决 before-close：单次点击只派发 1 次', async ({ page }) => {
  const errors = await gotoFixture(page, { waitFor: ['oas-popover'] })
  await page.evaluate(() => {
    const el = document.createElement('oas-popover')
    el.setAttribute('append-to', 'body')
    el.setAttribute('dismiss-on-select', '')
    el.innerHTML = '<button>触发</button>'
    document.body.appendChild(el)
    ;(window as unknown as { __dynBeforeClose: number }).__dynBeforeClose = 0
    el.addEventListener('oas-before-close', (e) => {
      const w = window as unknown as { __dynBeforeClose: number }
      w.__dynBeforeClose = (w.__dynBeforeClose ?? 0) + 1
      e.preventDefault()
    })
    el.setAttribute('open', '')
  })
  await up(page, 'oas-popover')
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-popover').length > 0, null, {
    timeout: 5000,
  })
  const beforeCount = await page.evaluate(() => {
    const el = document.querySelector('oas-popover')
    const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-popover')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
    )
    return host?.querySelector('[slot="content"]') == null
  })
  expect(beforeCount, '打开时无命名插槽（顺序无关回归前提）').toBe(true)
  await page.evaluate(() => {
    const el = document.querySelector('oas-popover')!
    const content = document.createElement('div')
    content.setAttribute('slot', 'content')
    content.innerHTML = '<button id="e2e-dyn-slot-btn" type="button">动态插槽按钮</button>'
    el.appendChild(content)
  })
  await page.waitForFunction(
    () => {
      const el = document.querySelector('oas-popover')
      const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-popover')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
      )
      return !!host?.contains(document.getElementById('e2e-dyn-slot-btn'))
    },
    null,
    { timeout: 5000 },
  )
  await page.evaluate(() => document.getElementById('e2e-dyn-slot-btn')!.click())
  await page.waitForFunction(() => (window as unknown as { __dynBeforeClose: number }).__dynBeforeClose > 0)
  const count = await page.evaluate(() => (window as unknown as { __dynBeforeClose: number }).__dynBeforeClose)
  expect(count, '否决态下动态插槽点击 before-close 恰 1 次').toBe(1)
  expect(errors, 'console/pageerror 零告警').toEqual([])
})

// WebKit 焦点陷阱回归：桥接插槽内 Tab keydown 不经克隆重派发（WebKit 引擎会在重派发中同步
// 提交原生焦点导航导致焦点落到 BODY），modal 循环 Tab / Shift+Tab 焦点始终在面板与插槽内容
// 之间回绕、绝不落地 BODY
test('modal 桥接插槽循环 Tab / Shift+Tab：焦点绝不落地 BODY', async ({ page }) => {
  const errors = await gotoFixture(page, { waitFor: ['oas-modal'] })
  await page.evaluate(() => {
    const root = document.createElement('div')
    root.id = 'app-root'
    const modal = document.createElement('oas-modal')
    modal.setAttribute('visible', '')
    const slotBtn = document.createElement('button')
    slotBtn.id = 'e2e-tab-slot-btn'
    slotBtn.type = 'button'
    slotBtn.textContent = '插槽按钮'
    const closeBtn = document.createElement('button')
    closeBtn.id = 'e2e-tab-close'
    closeBtn.type = 'button'
    closeBtn.textContent = '关闭'
    closeBtn.addEventListener('click', () => modal.removeAttribute('visible'))
    modal.append(slotBtn, closeBtn)
    root.appendChild(modal)
    document.body.appendChild(root)
  })
  await up(page, 'oas-modal')
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-modal').length > 0, null, {
    timeout: 5000,
  })
  const focusInTree = (): Promise<string> =>
    page.evaluate(() => {
      const active = document.activeElement
      if (active === document.body) return 'BODY'
      const modal = document.querySelector('oas-modal')
      const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === modal,
      )
      const inside = active instanceof Node && ((host?.contains(active) || modal?.contains(active)) ?? false)
      return inside
        ? `inside:${(active as Element).id || (active as Element).tagName.toLowerCase()}`
        : `outside:${(active as Element)?.id ?? active?.tagName}`
    })
  for (let i = 0; i < 6; i++) await page.keyboard.press('Tab')
  expect(await focusInTree(), '循环 Tab 6 次：焦点不落地 BODY').not.toBe('BODY')
  for (let i = 0; i < 6; i++) await page.keyboard.press('Shift+Tab')
  expect(await focusInTree(), '循环 Shift+Tab 6 次：焦点不落地 BODY').not.toBe('BODY')
  expect(errors, 'console/pageerror 零告警').toEqual([])
})
