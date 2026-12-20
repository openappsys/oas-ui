// 复核回归：sidebar——历史缺陷固化断言。

import { test, expect } from '@playwright/test'

// 浮层组件 portal 缺省开启后面板搬进 body 级宿主，组件内 shadow 作用域查询落空——
// 本套件验证抽屉/flyout/重排等原位行为契约（与挂载位置无关），统一 patch portal=off
// 维持原位路径；portal 默认行为（捕获祖先逃逸/还原/无孤儿）由 sidebar-portal 套件覆盖。
// patch 写法与 cdn-i18n 套件同源：attachShadow hook + 递归穿透 open shadow 边界。
const PORTAL_TAGS = [
  'oas-sidebar',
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
    // createElement 通道（创建完成、未连接时置 portal=off）：覆盖「插入后同一任务内同步
    // openDrawer」的动态元素——MutationObserver 微任务时序追不上。不能走 attachShadow 钩子
    // 置属性（CE 构造器校验「result must not have attributes」会让 createElement 直接抛错）。
    const origCreate = document.createElement.bind(document)
    document.createElement = function (tag: string, opts?: ElementCreationOptions) {
      const el = origCreate(tag, opts)
      if (tags.includes(tag)) el.setAttribute('portal', 'off')
      return el
    }
    obs.observe(document, { childList: true, subtree: true })
    patchTree(document)
  }, PORTAL_TAGS)
})

// —— 缺陷回归：openDrawer/closeDrawer 曾为 private，外部无法以 OASSidebar 类型调用 ——
// 现为公开方法：外部调用等价于点击内置触发按钮 / 遮罩，必须产生真实可见反馈（面板滑入滑出，
// 非只改属性）。此处量 computed visibility 与面板实际 x 坐标（真实视觉），不是只查 drawer-open 属性。
test('sidebar 公开方法：外部调用 openDrawer/closeDrawer 开合移动抽屉（真实视觉反馈）', async ({ page }) => {
  await page.goto('/components/sidebar.html', {
    waitUntil: 'domcontentloaded',
  })
  await page.waitForFunction(() => document.querySelector('#sidebar-drawer')?.shadowRoot != null, undefined, {
    timeout: 15000,
  })
  const r = await page.evaluate(async () => {
    // 外部视角：不触碰 shadow 内部按钮，直接调公开方法（private 时类型层不可达）
    const el = document.getElementById('sidebar-drawer') as HTMLElement & {
      openDrawer: () => void
      closeDrawer: () => void
    }
    const panel = () => el.shadowRoot!.querySelector('.panel') as HTMLElement
    const mask = () => el.shadowRoot!.querySelector('.mask') as HTMLElement
    const settle = async (pred: () => boolean, timeout = 5000) => {
      const t0 = performance.now()
      while (performance.now() - t0 < timeout) {
        if (pred()) return
        await new Promise((res) => requestAnimationFrame(res))
      }
    }
    const snapshot = () => ({
      attr: el.hasAttribute('drawer-open'),
      panelVisibility: getComputedStyle(panel()).visibility,
      panelLeft: Math.round(panel().getBoundingClientRect().left),
      panelWidth: Math.round(panel().getBoundingClientRect().width),
      maskVisibility: getComputedStyle(mask()).visibility,
    })
    await settle(() => getComputedStyle(panel()).visibility === 'hidden')
    const before = snapshot()
    el.openDrawer()
    await settle(() => getComputedStyle(panel()).visibility === 'visible')
    await settle(() => Math.round(panel().getBoundingClientRect().left) === 0)
    const opened = snapshot()
    el.closeDrawer()
    await settle(() => getComputedStyle(panel()).visibility === 'hidden')
    const closed = snapshot()
    return { before, opened, closed }
  })
  // 关闭态：面板真实滑出视口左外（visibility:hidden，x 为负）
  expect(r.before.attr, '初始不应带 drawer-open').toBe(false)
  expect(r.before.panelVisibility, '初始面板应隐藏').toBe('hidden')
  expect(r.before.panelLeft, '初始面板应滑出视口左外').toBeLessThan(0)
  // openDrawer 后：属性置位 + 面板真实可见并停在 x=0（滑入）
  expect(r.opened.attr, 'openDrawer 应置位 drawer-open').toBe(true)
  expect(r.opened.panelVisibility, 'openDrawer 后面板应可见').toBe('visible')
  expect(r.opened.panelWidth, '面板应有真实宽度').toBe(220)
  // 面板左缘贴 0（-0/亚像素引擎差异容差：Firefox 可算出 -0 或 -0.4px）
  expect(Math.abs(r.opened.panelLeft), 'openDrawer 后面板应滑入到 x=0').toBeLessThan(1)
  expect(r.opened.maskVisibility, 'openDrawer 后遮罩应可见').toBe('visible')
  // closeDrawer 后：属性移除 + 面板真实滑出（可见反馈可逆）
  expect(r.closed.attr, 'closeDrawer 应移除 drawer-open').toBe(false)
  expect(r.closed.panelVisibility, 'closeDrawer 后面板应隐藏').toBe('hidden')
  expect(r.closed.panelLeft, 'closeDrawer 后面板应滑出视口左外').toBeLessThan(0)
})

test('sidebar resizable：拖拽 rail 边缘宽度实时跟随并写回 width 属性（内置 rail）', async ({ page }) => {
  await page.goto('/components/sidebar.html', {
    waitUntil: 'domcontentloaded',
  })
  await page.waitForFunction(() => document.querySelector('#sidebar-resizable')?.shadowRoot != null, undefined, {
    timeout: 15000,
  })
  const r = await page.evaluate(async () => {
    const sb = document.querySelector('#sidebar-resizable') as HTMLElement
    sb.scrollIntoView({ block: 'center' })
    await new Promise((res) => setTimeout(res, 300))
    const rail = sb.shadowRoot!.querySelector('[part="rail"]') as HTMLElement
    const rect = rail.getBoundingClientRect()
    const cx = rect.x + rect.width / 2
    const cy = rect.y + rect.height / 2
    const w0 = Math.round(sb.getBoundingClientRect().width)
    rail.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        clientX: cx,
        clientY: cy,
        button: 0,
      }),
    )
    const widths: number[] = []
    for (let i = 1; i <= 3; i++) {
      document.dispatchEvent(
        new PointerEvent('pointermove', {
          bubbles: true,
          clientX: cx + i * 30,
          clientY: cy,
        }),
      )
      await new Promise((res) => setTimeout(res, 60))
      widths.push(Math.round(sb.getBoundingClientRect().width))
    }
    document.dispatchEvent(
      new PointerEvent('pointerup', {
        bubbles: true,
        clientX: cx + 90,
        clientY: cy,
      }),
    )
    await new Promise((res) => setTimeout(res, 200))
    return {
      w0,
      widths,
      widthAttr: sb.getAttribute('width'),
      logText: document.getElementById('sidebar-resize-log')?.textContent ?? '',
      railHidden: rail.hidden,
    }
  })
  expect(r.railHidden, 'resizable 态 rail 应显示').toBe(false)
  expect(r.w0, '初始宽度应为 220（width 属性值）').toBe(220)
  expect(r.widths.length, '拖拽采样应有宽度读数').toBe(3)
  const mono = r.widths.every((w, i) => i === 0 || w > r.widths[i - 1]!)
  expect(mono, '拖拽过程宽度应单调递增').toBe(true)
  expect(r.widths[2], '拖拽后宽度应增大').toBeGreaterThan(r.w0)
  expect(r.widthAttr, '拖拽应写回 width 属性').toBe(`${r.widths[2]}px`)
  expect(r.logText, 'oas-resize 事件应更新 demo 日志').toContain(`${r.widths[2]}px`)
})
// —— 缺陷回归：sidebar 嵌套子菜单 label 缩进对齐（不得与父项齐平/更靠左） ——
// 曾现缺陷：嵌套无图标项 icon 占位被 hidden 折叠，子项 label 与父项 label 齐平甚至偏左
//（实测子 label 比父 label 左 3px），层级错乱。修复：嵌套无图标项保留图标占位（24px），
// 子项 label 缩进父项 label 右侧。本断言真布局测量 label x 坐标。
test('sidebar 嵌套子菜单：无图标子项 label 缩进父项 label 右侧（层级不错乱）', async ({ page }) => {
  await page.goto('/components/sidebar.html', {
    waitUntil: 'domcontentloaded',
  })
  await page.waitForFunction(
    () => document.querySelector('oas-sidebar[active="users"]')?.shadowRoot != null,
    undefined,
    { timeout: 15000 },
  )
  const r = await page.evaluate(() => {
    const sb = document.querySelector('oas-sidebar[active="users"]')!
    const items = [...sb.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"]')]
    const parent = items.find((i) => i.dataset.value === 'biz')!
    const child = items.find((i) => i.dataset.value === 'orders')!
    const parentLabelX = parent.querySelector('.label')!.getBoundingClientRect().left
    const childLabelX = child.querySelector('.label')!.getBoundingClientRect().left
    const childIcon = child.querySelector('.icon') as HTMLElement
    return {
      parentLabelX: Math.round(parentLabelX),
      childLabelX: Math.round(childLabelX),
      indent: Math.round(childLabelX - parentLabelX),
      childIconHidden: childIcon.hidden,
      childIconWidth: Math.round(childIcon.getBoundingClientRect().width),
    }
  })
  expect(r.childIconHidden, '嵌套无图标项图标占位不应隐藏').toBe(false)
  expect(r.childIconWidth, '嵌套图标占位应保留宽度').toBe(18)
  expect(r.indent, '子项 label 应缩进父项 label 右侧（不得齐平/更靠左）').toBe(21)
})
test('sidebar 嵌套头像子项：空图标不占布局，普通无图标子项仍保留缩进', async ({ page }) => {
  await page.goto('/components/sidebar.html', {
    waitUntil: 'domcontentloaded',
  })
  await page.waitForFunction(() => !!customElements.get('oas-sidebar'))
  const r = await page.evaluate(() => {
    const el = document.createElement('oas-sidebar')
    el.setAttribute(
      'items',
      JSON.stringify([
        {
          label: '成员',
          value: 'members',
          icon: 'user',
          children: [
            {
              label: '张伟',
              value: 'u1',
              avatarText: '张',
              avatarColor: '#e11d48',
            },
            { label: '未分配', value: 'unassigned' },
          ],
        },
      ]),
    )
    document.body.appendChild(el)
    const row = (value: string) =>
      el.shadowRoot!.querySelector<HTMLElement>(`[part="submenu"] [data-value="${value}"]`)!
    const avatarRow = row('u1')
    const avatar = avatarRow.querySelector<HTMLElement>('[part="avatar"]')!
    const avatarIcon = avatarRow.querySelector<HTMLElement>('.icon')!
    const label = avatarRow.querySelector<HTMLElement>('.label')!
    const plainIcon = row('unassigned').querySelector<HTMLElement>('.icon')!
    const gap = Number.parseFloat(getComputedStyle(avatarRow).columnGap)
    return {
      avatarIconHidden: avatarIcon.hidden,
      avatarIconDisplay: getComputedStyle(avatarIcon).display,
      avatarIconWidth: avatarIcon.getBoundingClientRect().width,
      avatarToLabel: label.getBoundingClientRect().left - avatar.getBoundingClientRect().right,
      gap,
      plainIconHidden: plainIcon.hidden,
      plainIconWidth: plainIcon.getBoundingClientRect().width,
    }
  })
  expect(r.avatarIconHidden, '嵌套头像子项的空图标应隐藏').toBe(true)
  expect(r.avatarIconDisplay, '隐藏空图标不应参与布局').toBe('none')
  expect(r.avatarIconWidth, '隐藏空图标宽度应为 0').toBe(0)
  expect(r.avatarToLabel, '头像与 label 之间只保留一次行 gap').toBeCloseTo(r.gap, 1)
  expect(r.plainIconHidden, '普通无图标子项仍保留对齐占位').toBe(false)
  expect(r.plainIconWidth, '普通无图标子项缩进占位仍保持 18px').toBe(18)
})

test('sidebar 嵌套父项点击折叠子菜单：hidden 真实隐藏（grid 0fr + visibility 动画机制，真实视觉断言）', async ({
  page,
}) => {
  // 历史根因：.submenu{display:flex} 作者级规则压过 UA [hidden]{display:none}（只改属性不改渲染）；
  // 现行机制：grid-template-rows 0fr/1fr 平滑过渡 + visibility 联动（收起时出渲染树防聚焦）。
  // 本断言量 computed visibility 与高度（真实视觉），不是只查 hidden 属性。
  await page.goto('/components/sidebar.html', {
    waitUntil: 'domcontentloaded',
  })
  await page.waitForFunction(() => document.querySelector('#sidebar-decl')?.shadowRoot != null, undefined, {
    timeout: 15000,
  })
  const r = await page.evaluate(async () => {
    const host = document.getElementById('sidebar-decl') as HTMLElement
    const getBiz = () =>
      [...host.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"]')].find((i) => i.dataset.value === 'biz')!
    const sub = () => host.shadowRoot!.querySelector('[part="submenu"]') as HTMLElement
    const visibility = () => getComputedStyle(sub()).visibility
    const rectH = () => Math.round(sub().getBoundingClientRect().height)
    // 过渡驱动的断言必须轮询到预期态，不能固定 sleep：高并发下 rAF 被拖慢，固定等待内动画未完，
    // 第二次点击会被吞掉（afterReclick 仍 hidden）→ flaky。每步先等 aria-expanded 翻转（同步信号）
    // 再等视觉稳定；点击前重新查询元素，避免组件重渲染后引用失效。
    const settle = async (pred: () => boolean, timeout = 5000) => {
      const t0 = performance.now()
      while (performance.now() - t0 < timeout) {
        if (pred()) return
        await new Promise((res) => requestAnimationFrame(res))
      }
    }
    const before = {
      aria: getBiz().getAttribute('aria-expanded'),
      visibility: visibility(),
      rectH: rectH(),
    }
    getBiz().click()
    await settle(() => getBiz().getAttribute('aria-expanded') === 'false')
    await settle(() => visibility() === 'hidden' && rectH() === 0)
    const afterClick = {
      aria: getBiz().getAttribute('aria-expanded'),
      visibility: visibility(),
      rectH: rectH(),
    }
    getBiz().click()
    await settle(() => getBiz().getAttribute('aria-expanded') === 'true')
    await settle(() => visibility() === 'visible' && Math.abs(rectH() - before.rectH) <= 1)
    const afterReclick = {
      aria: getBiz().getAttribute('aria-expanded'),
      visibility: visibility(),
      rectH: rectH(),
    }
    return { before, afterClick, afterReclick }
  })
  expect(r.before.aria).toBe('true') // 激活子项自动展开
  expect(r.before.visibility).toBe('visible')
  expect(r.afterClick.aria, '点击后 aria-expanded 应收起').toBe('false')
  // grid 0fr + visibility 动画机制（平滑过渡）：收起后 visibility:hidden + 高度 0（真实视觉隐藏且防聚焦）
  expect(r.afterClick.visibility, '点击后子菜单应 visibility:hidden（真实视觉隐藏）').toBe('hidden')
  expect(r.afterClick.rectH, '隐藏后子菜单高度应为 0').toBe(0)
  expect(r.afterReclick.aria, '再点应重新展开').toBe('true')
  expect(r.afterReclick.visibility).toBe('visible')
  expect(
    Math.abs(r.afterReclick.rectH - r.before.rectH),
    '再展开后子菜单高度恢复到初始展开态（字体/取整差异 ±1px）',
  ).toBeLessThanOrEqual(1)
})

// —— 缺陷回归：collapsed × 树形 children 折叠态子菜单完全不可达（下游 templates 被迫扁平化规避）——
// 修复：折叠态父项点击/hover 开 flyout 子菜单（定位引擎锚定 inline-end），叶子项点击派发
// oas-select 并关面板。真实浏览器断言：面板真实几何（rail 右侧 + 视口内）+ 子项标签可见。
test('sidebar 折叠态树形父项点击开 flyout：面板在 rail 右侧视口内 + 子项文字可见 + 子项点击派发 select 关面板', async ({
  page,
}) => {
  await page.goto('/components/sidebar.html', {
    waitUntil: 'domcontentloaded',
  })
  // 找一个含嵌套的 sidebar demo，切到折叠态
  await page.evaluate(async () => {
    const blk = [...document.querySelectorAll('.demo-block')].find((b) => (b.textContent || '').includes('嵌套'))
    blk!.scrollIntoView({ block: 'center' })
    const sb = blk!.querySelector('oas-sidebar')!
    sb.setAttribute('collapsed', '')
    await customElements.whenDefined('oas-sidebar')
  })
  // 折叠 rail 渲染完成的真实信号：rail 上已出现带弹出能力的父项
  await expect
    .poll(() =>
      page.evaluate(() => {
        const sb = [...document.querySelectorAll('oas-sidebar')].find((s) => s.hasAttribute('collapsed'))
        return !!sb?.shadowRoot?.querySelector('[part="item"][aria-haspopup="true"]')
      }),
    )
    .toBe(true)
  // 交互用 Playwright locator（pierce open shadow DOM）+ 可操作性等待：程序化 click 在满负载下
  // 可能与重渲染竞争（点到的节点已被替换 → 打开的是游离 flyout），改用真实指针点击 + 可见性断言
  const sidebar = page.locator('oas-sidebar[collapsed]').first()
  const flyout = sidebar.locator('[part="flyout"]').first()
  await sidebar.locator('[part="item"][aria-haspopup="true"]').first().click()
  // flyout 打开的真实信号：面板可见（hidden 落定，不用固定 dwell）
  await expect(flyout).toBeVisible({ timeout: 10000 })
  const r1 = await page.evaluate(() => {
    const sb = [...document.querySelectorAll('oas-sidebar')].find((s) => s.hasAttribute('collapsed'))!
    const btn = sb.shadowRoot!.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]')!
    const btnR = btn.getBoundingClientRect()
    const flyout = sb.shadowRoot!.querySelector<HTMLElement>('[part="flyout"]')!
    const fR = flyout.getBoundingClientRect()
    const firstChild = flyout.querySelector<HTMLElement>('[part="item"]')!
    return {
      open: !flyout.hidden,
      placement: flyout.dataset.placement,
      // 面板应锚定父项右侧（inline-end）且不越视口
      rightOfRail: fR.left >= btnR.right - 2,
      inViewport: fR.right <= innerWidth + 2 && fR.top >= -2,
      // 子项文字标签必须可见（折叠态 label 隐藏规则不得误伤 flyout）
      childTextVisible:
        firstChild.textContent!.trim().length > 0 &&
        getComputedStyle(firstChild.querySelector('.label')!).display !== 'none',
      // flyout 子项布局不被折叠态 .item 规则压过（特异性 0,5,0 回归：
      // justify-content 应为 flex-start、水平内边距不应为 0）
      childJustify: getComputedStyle(firstChild).justifyContent,
      childPaddingInline: getComputedStyle(firstChild).paddingInlineStart,
      childCount: flyout.querySelectorAll('[part="item"]').length,
    }
  })
  expect(r1.open, '点击父项应打开 flyout').toBe(true)
  expect(r1.placement, 'LTR 下 right-start 锚定').toBe('right-start')
  expect(r1.rightOfRail, '面板应在 rail 右侧').toBe(true)
  expect(r1.inViewport, '面板不越视口').toBe(true)
  expect(r1.childTextVisible, '子项文字标签可见（label 不被折叠态误隐藏）').toBe(true)
  expect(
    r1.childJustify,
    'flyout 子项左对齐（不被折叠态居中规则压过；flex-start / Chromium 159 起 flow-start）',
  ).toMatch(/^(flex|flow)-start$/)
  expect(r1.childPaddingInline, 'flyout 子项水平内边距非零（不被折叠态 padding-inline:0 压过）').not.toBe('0px')
  expect(r1.childCount, 'flyout 内渲染全部子项').toBe(5)

  // 叶子子项点击 → oas-select + 关面板（真实指针点击 + 可见性等待）
  const leafValue = await page.evaluate(() => {
    const sb = [...document.querySelectorAll('oas-sidebar')].find((s) => s.hasAttribute('collapsed'))!
    const fly = sb.shadowRoot!.querySelector<HTMLElement>('[part="flyout"]')!
    return [...fly.querySelectorAll<HTMLElement>('[part="item"]')].find((el) => !el.querySelector('.chevron'))!.dataset
      .value
  })
  await page.evaluate(() => {
    const sb = [...document.querySelectorAll('oas-sidebar')].find((s) => s.hasAttribute('collapsed'))!
    ;(window as unknown as { __oasSelect: unknown }).__oasSelect = null
    sb.addEventListener('oas-select', (e) => {
      ;(window as unknown as { __oasSelect: unknown }).__oasSelect = (e as CustomEvent).detail
    })
  })
  const leaf = flyout
    .locator('[part="item"]')
    .filter({ hasNot: page.locator('.chevron') })
    .first()
  await leaf.click()
  await expect(flyout).toBeHidden({ timeout: 10000 })
  const detail = await page.evaluate(
    () => (window as unknown as { __oasSelect: { value?: string } | null }).__oasSelect,
  )
  expect(detail?.value, '叶子点击派发 oas-select 且值为叶子 value').toBe(leafValue)
})

// —— 缺陷回归（实抓）：hover 打开的 flyout 在指针进入面板后 300ms 被误关 ——
// 根因：btn↔flyout 的定位 gap 穿越触发 block pointerleave（启动 300ms 关闭计时），flyout 自身
// 无 pointerenter 处理器取消计时。真实鼠标轨迹：hover btn 打开 → 移入面板驻留 >400ms → 面板仍开。
test('sidebar flyout hover 链路：hover 父项打开，移入面板驻留不自动关闭', async ({ page }) => {
  await page.goto('/components/sidebar.html', {
    waitUntil: 'domcontentloaded',
  })
  // CI 冷启动/并行下组件包可能晚于 domcontentloaded 注册；先等升级完成再取 shadowRoot
  await page.waitForFunction(
    () => [...document.querySelectorAll('oas-sidebar')].some((s) => !!s.shadowRoot),
    undefined,
    { timeout: 15000 },
  )
  await page.evaluate(() => {
    const blk = [...document.querySelectorAll('.demo-block')].find((b) => (b.textContent || '').includes('嵌套'))!
    blk.scrollIntoView({ block: 'center' })
    blk.querySelector('oas-sidebar')!.setAttribute('collapsed', '')
  })
  // 折叠 rail 渲染完成的真实信号（同上一用例）
  await expect
    .poll(() =>
      page.evaluate(() => {
        const sb = [...document.querySelectorAll('oas-sidebar')].find((s) => s.hasAttribute('collapsed'))
        return !!sb?.shadowRoot?.querySelector('[part="item"][aria-haspopup="true"]')
      }),
    )
    .toBe(true)
  // 滚动静默的真实信号：scrollIntoView 为平滑滚动，连续两次 scrollY 一致后坐标才可用
  // （滚动中途读 rect → 真实指针落到错位处，hover 永不命中）
  let prevFlyoutScrollY: number | null = null
  await expect
    .poll(async () => {
      const y = await page.evaluate(() => window.scrollY)
      const stable = prevFlyoutScrollY !== null && y === prevFlyoutScrollY
      prevFlyoutScrollY = y
      return stable
    })
    .toBe(true)
  // 真实鼠标轨迹：移到父项图标中心（hover 开）
  const target = await page.evaluate(() => {
    const sb = [...document.querySelectorAll('oas-sidebar')].find((s) => s.hasAttribute('collapsed'))!
    const btn = sb.shadowRoot!.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]')!
    const r = btn.getBoundingClientRect()
    return {
      x: r.left + r.width / 2,
      y: r.top + r.height / 2,
      value: btn.dataset.value,
    }
  })
  await page.mouse.move(target.x, target.y)
  // hover 延迟展开完成的真实信号：flyout 打开（FLYOUT_OPEN_DELAY 150ms，即断言条件本身）
  const parentValue = target.value
  if (!parentValue) throw new Error('导航按钮缺少 data-value，无法定位 flyout')
  const flyoutOpen = (val: string) =>
    page.evaluate((v) => {
      const sb = [...document.querySelectorAll('oas-sidebar')].find((s) => s.hasAttribute('collapsed'))!
      return !sb.shadowRoot!.querySelector<HTMLElement>(`[part="flyout"][data-parent="${v}"]`)!.hidden
    }, val)
  await expect.poll(() => flyoutOpen(parentValue), { timeout: 3000 }).toBe(true)
  const opened = await page.evaluate((v) => {
    const sb = [...document.querySelectorAll('oas-sidebar')].find((s) => s.hasAttribute('collapsed'))!
    const flyout = sb.shadowRoot!.querySelector<HTMLElement>(`[part="flyout"][data-parent="${v}"]`)!
    const fR = flyout.getBoundingClientRect()
    return { open: !flyout.hidden, x: fR.left + 20, y: fR.top + 20 }
  }, parentValue)
  expect(opened.open, 'hover 父项应打开 flyout').toBe(true)
  // 移入面板内驻留 420ms（> FLYOUT_CLOSE_DELAY(300)）：面板不应自动关闭
  await page.mouse.move(opened.x, opened.y, { steps: 6 })
  // audit-exception: 「驻留超过 CLOSE_DELAY 后仍开」的被测语义就是时间流逝（300ms 计时不触发关闭），
  // 无 DOM 信号可等；420ms = CLOSE_DELAY 300ms + 120ms 余量
  await page.waitForTimeout(420)
  const stillOpen = await page.evaluate((v) => {
    const sb = [...document.querySelectorAll('oas-sidebar')].find((s) => s.hasAttribute('collapsed'))!
    return !sb.shadowRoot!.querySelector<HTMLElement>(`[part="flyout"][data-parent="${v}"]`)!.hidden
  }, parentValue)
  expect(stillOpen, '指针已在面板内悬停时面板不应自动关闭（hover 链路不得断裂）').toBe(true)
})

// 行首头像：真实布局（18px 圆 / 行序 / 图片可见）+ RTL 自动镜像 + 装饰性不进无障碍树。
test('sidebar 行首头像：首字母圆与图片真实渲染，RTL 镜像，装饰性节点不可见', async ({ page }) => {
  await page.goto('/components/sidebar.html', {
    waitUntil: 'domcontentloaded',
  })
  await page.waitForFunction(() => !!customElements.get('oas-sidebar'))
  const r = await page.evaluate(async () => {
    const el = document.createElement('oas-sidebar')
    el.setAttribute(
      'items',
      JSON.stringify([
        {
          label: '张伟',
          value: 'u1',
          avatarText: '张',
          avatarColor: '#e11d48',
        },
        {
          label: '李娜',
          value: 'u2',
          avatarText: '李',
          avatarColor: '#fef08a',
        },
        { label: '产品组', value: 'g1', avatar: '/favicon.svg' },
        { label: '收件箱', value: 'inbox', icon: 'star' },
      ]),
    )
    el.style.width = '240px'
    document.body.appendChild(el)
    const frame = () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res(null))))
    await frame()
    const row = (v: string) => el.shadowRoot!.querySelector<HTMLElement>(`[data-value="${v}"]`)!
    const avatar = (v: string) => row(v).querySelector<HTMLElement>('[part="avatar"]')
    const rect = (n: Element) => n.getBoundingClientRect()
    const read = () => {
      const img = avatar('g1')!.querySelector('img') as HTMLImageElement
      return {
        circle: {
          w: Math.round(rect(avatar('u1')!).width),
          h: Math.round(rect(avatar('u1')!).height),
        },
        beforeLabel: rect(avatar('u1')!).left < rect(row('u1').querySelector('.label')!).left,
        hidden: avatar('u1')!.getAttribute('aria-hidden'),
        text: avatar('u1')!.textContent,
        imgOk: img.complete && img.naturalWidth > 0,
        noAvatar: avatar('inbox') === null,
        textColorMatchesLabel:
          getComputedStyle(avatar('u2')!).color === getComputedStyle(row('u2').querySelector('.label')!).color,
      }
    }
    if (!(avatar('g1')!.querySelector('img') as HTMLImageElement).complete) await frame()
    const ltr = read()
    el.setAttribute('dir', 'rtl')
    await frame()
    const rtl = {
      beforeLabel: rect(avatar('u1')!).left > rect(row('u1').querySelector('.label')!).left,
    }
    el.remove()
    return { ltr, rtl }
  })
  expect(r.ltr.circle, '头像为 18px 圆').toEqual({ w: 18, h: 18 })
  expect(r.ltr.beforeLabel, '头像在 label 之前（行首）').toBe(true)
  expect(r.ltr.hidden, '装饰性头像不进无障碍树').toBe('true')
  expect(r.ltr.text).toBe('张')
  expect(r.ltr.imgOk, '图片头像加载成功').toBe(true)
  expect(r.ltr.noAvatar, '无头像项不渲染节点').toBe(true)
  expect(r.ltr.textColorMatchesLabel, '首字母色与行文字一致（主题 token，不随宿主色翻转）').toBe(true)
  expect(r.rtl.beforeLabel, 'RTL 下头像镜像到行首（右侧）').toBe(true)
})
// 分组独立高亮：各组互不影响；同组多选数组可 toggle；aria 语义（pressed vs current）正确。
test('sidebar 分组独立高亮：active-by-group 单选/多选、aria-pressed 与 aria-current 分离', async ({ page }) => {
  await page.goto('/components/sidebar.html', {
    waitUntil: 'domcontentloaded',
  })
  await page.waitForFunction(() => !!customElements.get('oas-sidebar'))
  const r = await page.evaluate(async () => {
    type Detail = { value: string; label: string; group?: string }
    const el = document.createElement('oas-sidebar')
    el.setAttribute('active', 'inbox')
    el.setAttribute('active-by-group', JSON.stringify({ 项目: 'p1', 视图: ['v1', 'v2'] }))
    el.setAttribute(
      'items',
      JSON.stringify([
        { label: 'P1', value: 'p1', group: '项目', icon: 'star' },
        { label: 'P2', value: 'p2', group: '项目', icon: 'star' },
        { label: 'V1', value: 'v1', group: '视图', icon: 'star' },
        { label: 'V2', value: 'v2', group: '视图', icon: 'star' },
        { label: 'V3', value: 'v3', group: '视图', icon: 'star' },
        { label: '收件箱', value: 'inbox', icon: 'star' },
      ]),
    )
    document.body.appendChild(el)
    await new Promise((res) => requestAnimationFrame(() => res(null)))
    const root = el.shadowRoot!
    const row = (v: string): HTMLElement => root.querySelector<HTMLElement>(`[data-value="${v}"]`)!
    const snap = () => ({
      active: [...root.querySelectorAll<HTMLElement>('.item.active')].map((b) => b.dataset.value).sort(),
      pressed: [...root.querySelectorAll<HTMLElement>('[aria-pressed]')]
        .map((b) => `${b.dataset.value}:${b.getAttribute('aria-pressed')}`)
        .sort(),
      current: [...root.querySelectorAll<HTMLElement>('[aria-current="page"]')].map((b) => b.dataset.value),
      navPressed: row('inbox').hasAttribute('aria-pressed'),
    })
    const before = snap()
    let detail: Detail | null = null
    el.addEventListener('oas-select', (e) => {
      detail = (e as CustomEvent<Detail>).detail
    })
    row('v3').click()
    const state = JSON.parse(el.getAttribute('active-by-group') ?? '{}') as Record<string, string | string[]>
    const views = state['视图'] as string[]
    state['视图'] = [...views, detail!.value]
    el.setAttribute('active-by-group', JSON.stringify(state))
    const afterAdd = snap()
    state['视图'] = views.filter((v) => v !== 'v3')
    el.setAttribute('active-by-group', JSON.stringify(state))
    const afterRemove = snap()
    el.remove()
    return { before, afterAdd, afterRemove, detail }
  })
  expect(r.before.active).toEqual(['inbox', 'p1', 'v1', 'v2'])
  expect(r.before.pressed).toEqual(['p1:true', 'p2:false', 'v1:true', 'v2:true', 'v3:false'])
  expect(r.before.current).toEqual(['inbox'])
  expect(r.before.navPressed, '导航项不参与分组 toggle').toBe(false)
  expect(r.detail).toEqual({ value: 'v3', label: 'V3', group: '视图' })
  expect(r.afterAdd.active).toContain('v3')
  expect(r.afterRemove.active).not.toContain('v3')
})

// 文档 demo 的宿主配方真实可用：点「时间线」加入「视图」多选，日志同步。
test('sidebar 文档 demo：分组独立高亮 + 同组多选可点，宿主写回状态生效', async ({ page }) => {
  await page.goto('/components/sidebar.html', {
    waitUntil: 'domcontentloaded',
  })
  await page.waitForFunction(() => !!document.getElementById('sidebar-by-group')?.shadowRoot)
  const r = await page.evaluate(async () => {
    const el = document.getElementById('sidebar-by-group')
    if (!el || !el.shadowRoot) return null
    const root = el.shadowRoot
    el.scrollIntoView({ block: 'center' })
    const active = (): string[] =>
      [...root.querySelectorAll<HTMLElement>('.item.active')].map((b) => b.dataset.value ?? '').sort()
    const before = active()
    root.querySelector<HTMLElement>('[data-value="v3"]')!.click()
    await new Promise((res) => requestAnimationFrame(() => res(null)))
    return {
      before,
      after: active(),
      log: document.getElementById('sidebar-by-group-log')?.textContent ?? '',
    }
  })
  expect(r!.before).toEqual(expect.arrayContaining(['p1', 'v1', 'v2', 'doing']))
  expect(r!.after).toContain('v3')
  expect(r!.log).toContain('v3')
})

test('sidebar renderLabel：demo 双行富内容挂载且不反射 attribute', async ({ page }) => {
  await page.goto('/components/sidebar.html', {
    waitUntil: 'domcontentloaded',
  })
  await page.waitForFunction(() => !!document.getElementById('sidebar-render-label')?.shadowRoot, undefined, {
    timeout: 15000,
  })
  const r = await page.evaluate(() => {
    const el = document.getElementById('sidebar-render-label')!
    const root = el.shadowRoot!
    const home = root.querySelector<HTMLElement>('[part="item"][data-value="home"]')!
    const custom = home.querySelector<HTMLElement>('.label.label-custom')
    return {
      hasCustom: !!custom,
      lines: custom?.firstElementChild?.children.length ?? 0,
      text: custom?.textContent ?? '',
      ariaLabel: home.getAttribute('aria-label'),
      reflected: el.hasAttribute('render-label'),
      hostItems: el.getAttribute('items') ?? '',
    }
  })
  expect(r.hasCustom, 'renderLabel 返回 Node 应挂到 label-custom 容器').toBe(true)
  expect(r.lines, '双行内容应保留两个子节点').toBe(2)
  expect(r.text).toContain('3 条未读')
  expect(r.ariaLabel).toBe('工作台')
  expect(r.reflected, '函数通道不反射 attribute').toBe(false)
  expect(r.hostItems).not.toContain('renderLabel')
})

// hide-toggle + 空 header 槽：头部塌陷（不留 24px 死缝）；有 header 内容或移动抽屉打开时保留。
test('sidebar hide-toggle + 空 header：头部塌陷与恢复（真实几何）', async ({ page }) => {
  await page.goto('/components/sidebar.html', {
    waitUntil: 'domcontentloaded',
  })
  await page.waitForFunction(() => !!customElements.get('oas-sidebar'))
  const r = await page.evaluate(async () => {
    const el = document.createElement('oas-sidebar')
    el.setAttribute('hide-toggle', '')
    el.style.width = '220px'
    el.style.height = '320px'
    document.body.appendChild(el)
    const frame = () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res(null))))
    await frame()
    const head = () => el.shadowRoot!.querySelector<HTMLElement>('[part="head"]')!
    const nav = () => el.shadowRoot!.querySelector<HTMLElement>('[part="nav"]')!
    const snap = () => ({
      hidden: head().hidden,
      display: getComputedStyle(head()).display,
      headH: Math.round(head().getBoundingClientRect().height),
      navTop: Math.round(nav().getBoundingClientRect().top - el.getBoundingClientRect().top),
    })
    const empty = snap()
    const header = document.createElement('div')
    header.setAttribute('slot', 'header')
    header.textContent = '工作区'
    header.style.padding = '4px'
    el.appendChild(header)
    await frame()
    const withHeader = snap()
    header.remove()
    await frame()
    const removed = snap()
    el.remove()
    return { empty, withHeader, removed }
  })
  expect(r.empty.hidden, '空 header + hide-toggle：head 塌陷').toBe(true)
  expect(r.empty.display).toBe('none')
  expect(r.empty.headH).toBe(0)
  expect(r.empty.navTop, '导航紧贴面板顶部（无 24px 死缝）').toBe(0)
  expect(r.withHeader.hidden, '有 header 内容：head 保留').toBe(false)
  expect(r.withHeader.headH).toBe(56)
  expect(r.removed.hidden, '移除 header 内容：重新塌陷').toBe(true)
})

// 移动抽屉打开时关闭按钮需要头部容器：hide-toggle + 空 header 也不能塌陷。
test('sidebar hide-toggle + 空 header：移动抽屉打开时头部保留、关闭后收起', async ({ page }) => {
  await page.goto('/components/sidebar.html', {
    waitUntil: 'domcontentloaded',
  })
  await page.waitForFunction(() => !!customElements.get('oas-sidebar'))
  const r = await page.evaluate(async () => {
    const el = document.createElement('oas-sidebar') as HTMLElement & {
      openDrawer: () => void
      closeDrawer: () => void
    }
    el.setAttribute('hide-toggle', '')
    el.setAttribute('mobile-breakpoint', '2000')
    document.body.appendChild(el)
    const frame = () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res(null))))
    await frame()
    const head = () => el.shadowRoot!.querySelector<HTMLElement>('[part="head"]')!
    const close = () => el.shadowRoot!.querySelector<HTMLElement>('[part="close"]')!
    const before = { headHidden: head().hidden, closeHidden: close().hidden }
    el.openDrawer()
    await frame()
    const opened = { headHidden: head().hidden, closeHidden: close().hidden }
    el.closeDrawer()
    await frame()
    const closed = { headHidden: head().hidden, closeHidden: close().hidden }
    el.remove()
    return { before, opened, closed }
  })
  expect(r.before.headHidden, '抽屉关闭：head 塌陷').toBe(true)
  expect(r.opened.closeHidden).toBe(false)
  expect(r.opened.headHidden, '抽屉打开：head 保留以承载关闭按钮').toBe(false)
  expect(r.closed.headHidden).toBe(true)
})

// 折叠态头像：成员行保留、叶子项 tooltip、头像父项走 flyout（子项可达，父项不派 select）
test('sidebar 折叠态头像：成员行保留 + tooltip；头像父项开 flyout 不派父项 select', async ({ page }) => {
  await page.goto('/components/sidebar.html', {
    waitUntil: 'domcontentloaded',
  })
  await page.waitForFunction(() => !!customElements.get('oas-sidebar'))
  const r = await page.evaluate(async () => {
    const el = document.createElement('oas-sidebar')
    el.setAttribute('collapsed', '')
    el.setAttribute(
      'items',
      JSON.stringify([
        {
          label: '张伟',
          value: 'u1',
          avatarText: '张',
          avatarColor: '#e11d48',
        },
        {
          label: '带队人',
          value: 'lead',
          avatarText: '带',
          children: [{ label: '成员', value: 'member' }],
        },
        { label: '纯文字', value: 'plain' },
      ]),
    )
    el.style.width = '240px'
    document.body.appendChild(el)
    await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res(null))))
    const row = (v: string) => el.shadowRoot!.querySelector<HTMLElement>(`[data-value="${v}"]`)!
    const avatar = row('u1').querySelector<HTMLElement>('[part="avatar"]')
    const out = {
      avatarVisible: !row('u1').hidden && !!avatar && Math.round(avatar.getBoundingClientRect().width) === 18,
      plainHidden: row('plain').hidden,
      tooltip: !!el.shadowRoot!.querySelector('oas-tooltip[content="张伟"]'),
    }
    let detail: unknown
    el.addEventListener('oas-select', (e) => (detail = (e as CustomEvent).detail))
    row('lead').click()
    const flyout = el.shadowRoot!.querySelector<HTMLElement>('[part="flyout"]')!
    return {
      ...out,
      flyoutOpen: !!flyout && !flyout.hidden,
      parentDetail: detail,
      childDetail: (() => {
        flyout.querySelector<HTMLElement>('[data-value="member"]')!.click()
        return detail
      })(),
    }
  })
  expect(r.avatarVisible, '折叠态头像行保留且头像 18px').toBe(true)
  expect(r.plainHidden, '无图标无头像行仍隐藏').toBe(true)
  expect(r.tooltip, '折叠态头像叶子项带 label tooltip').toBe(true)
  expect(r.flyoutOpen, '头像父项点击打开 flyout').toBe(true)
  expect(r.parentDetail, '父项不派发 select').toBeUndefined()
  expect(r.childDetail, 'flyout 内子项可选中').toEqual({
    value: 'member',
    label: '成员',
  })
})

// 桌面 RTL：面板必须是流内布局，不能被抽屉用的 translateX(100%) 移出宿主
test('sidebar 桌面 RTL：展开与折叠态面板都在宿主范围内', async ({ page }) => {
  await page.goto('/components/sidebar.html', {
    waitUntil: 'domcontentloaded',
  })
  await page.waitForFunction(() => !!customElements.get('oas-sidebar'))
  const r = await page.evaluate(async () => {
    const el = document.createElement('oas-sidebar')
    el.setAttribute('dir', 'rtl')
    el.setAttribute(
      'items',
      JSON.stringify([
        { label: '张伟', value: 'u1', avatarText: '张' },
        { label: '收件箱', value: 'inbox', icon: 'star' },
      ]),
    )
    el.style.height = '600px'
    document.body.appendChild(el)
    const frame = () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res(null))))
    await frame()
    const panel = el.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!
    const inside = () => {
      const h = el.getBoundingClientRect()
      const p = panel.getBoundingClientRect()
      return {
        inside: p.left >= h.left - 1 && p.right <= h.right + 1 && p.width > 0,
        hostW: Math.round(h.width),
        left: p.left,
        right: p.right,
      }
    }
    const expanded = inside()
    el.setAttribute('collapsed', '')
    await new Promise((res) => setTimeout(res, 400))
    const collapsed = inside()
    el.remove()
    return { expanded, collapsed }
  })
  expect(r.expanded.inside, '桌面 RTL 展开态面板在宿主内').toBe(true)
  expect(r.collapsed.inside, '桌面 RTL 折叠态面板在宿主内').toBe(true)
  expect(r.collapsed.hostW, '折叠态宿主确实收窄（不是被内联宽度撑住）').toBeLessThan(120)
  expect(r.collapsed.hostW).toBeLessThan(r.expanded.hostW)
})

// expand-on-hover：悬停靠 CSS 展开出 label，键盘 focus 不触发展开，必须仍能弹出 tooltip
test('sidebar expand-on-hover：键盘 focus 折叠项仍弹出 label tooltip', async ({ page }) => {
  await page.goto('/components/sidebar.html', {
    waitUntil: 'domcontentloaded',
  })
  await page.waitForFunction(() => !!customElements.get('oas-sidebar'))
  const r = await page.evaluate(async () => {
    const el = document.createElement('oas-sidebar')
    el.setAttribute('collapsed', '')
    el.setAttribute('expand-on-hover', '')
    el.setAttribute(
      'items',
      JSON.stringify([
        { label: '张伟', value: 'u1', avatarText: '张' },
        { label: '收件箱', value: 'inbox', icon: 'star' },
      ]),
    )
    document.body.appendChild(el)
    await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res(null))))
    const row = el.shadowRoot!.querySelector<HTMLElement>('[data-value="u1"]')!
    row.focus()
    await new Promise((res) => setTimeout(res, 400))
    const tip = el.shadowRoot!.querySelector('oas-tooltip[content="张伟"]')
    const out = {
      trigger: tip?.getAttribute('trigger') ?? '',
      open: !!tip?.hasAttribute('open'),
    }
    el.remove()
    return out
  })
  expect(r.trigger, 'expand-on-hover 下 tooltip 只保留 focus 通道').toBe('focus')
  expect(r.open, '键盘 focus 应打开 label tooltip').toBe(true)
})

// ===== 反馈 #5：移动抽屉打开不入焦 / 关闭不回焦 / 无焦点约束 / aria-hidden 吞焦点 =====
test('sidebar 移动抽屉：打开入焦 + role=dialog/aria-modal + Tab 约束 + Esc 关闭回焦触发器', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 })
  await page.goto('/components/sidebar.html', {
    waitUntil: 'domcontentloaded',
  })
  await page.waitForFunction(() => !!customElements.get('oas-sidebar'))
  await page.evaluate(() => {
    document.getElementById('e2e-sidebar-mobile')?.remove()
    const el = document.createElement('oas-sidebar')
    el.id = 'e2e-sidebar-mobile'
    el.style.cssText = 'position: fixed; top: 80px; left: 0; z-index: 2147483000'
    el.setAttribute(
      'items',
      JSON.stringify([
        { label: '收件箱', value: 'inbox', icon: 'star' },
        { label: '设置', value: 'settings', icon: 'star' },
      ]),
    )
    document.body.appendChild(el)
  })
  await page.waitForFunction(() => {
    const el = document.querySelector('oas-sidebar#e2e-sidebar-mobile') as HTMLElement & { shadowRoot: ShadowRoot }
    return el?.dataset.mobile === 'true'
  })

  const host = page.locator('#e2e-sidebar-mobile')
  await host.locator('[part="trigger"]').click()
  await page.waitForFunction(() => {
    const el = document.querySelector('oas-sidebar#e2e-sidebar-mobile') as HTMLElement & { shadowRoot: ShadowRoot }
    return el.shadowRoot.querySelector('.panel')?.getAttribute('role') === 'dialog'
  })

  const opened = await page.evaluate(() => {
    const el = document.querySelector('oas-sidebar#e2e-sidebar-mobile') as HTMLElement & { shadowRoot: ShadowRoot }
    const panel = el.shadowRoot.querySelector('.panel') as HTMLElement
    const active = el.shadowRoot.activeElement as HTMLElement | null
    return {
      role: panel.getAttribute('role'),
      modal: panel.getAttribute('aria-modal'),
      ariaHidden: panel.getAttribute('aria-hidden'),
      focusInside: !!active && panel.contains(active),
    }
  })
  expect(opened.role).toBe('dialog')
  expect(opened.modal).toBe('true')
  expect(opened.ariaHidden, '打开态不得 aria-hidden').toBeNull()
  expect(opened.focusInside, '打开后焦点必须进入抽屉').toBe(true)

  // Tab 约束：连按 Tab 焦点始终留在面板内
  for (let i = 0; i < 8; i++) await page.keyboard.press('Tab')
  const trapped = await page.evaluate(() => {
    const el = document.querySelector('oas-sidebar#e2e-sidebar-mobile') as HTMLElement & { shadowRoot: ShadowRoot }
    const panel = el.shadowRoot.querySelector('.panel') as HTMLElement
    const active = el.shadowRoot.activeElement as HTMLElement | null
    return {
      inPanel: !!active && panel.contains(active),
      activeTag: active?.tagName ?? null,
    }
  })
  expect(trapped.inPanel, 'Tab 不得逃逸出抽屉').toBe(true)

  // Esc 关闭：回焦触发器，面板 aria-hidden 且焦点不在面板内
  await page.keyboard.press('Escape')
  await page.waitForFunction(
    () => !document.querySelector('oas-sidebar#e2e-sidebar-mobile')?.hasAttribute('drawer-open'),
  )
  const closed = await page.evaluate(() => {
    const el = document.querySelector('oas-sidebar#e2e-sidebar-mobile') as HTMLElement & { shadowRoot: ShadowRoot }
    const panel = el.shadowRoot.querySelector('.panel') as HTMLElement
    const trigger = el.shadowRoot.querySelector('[part="trigger"]') as HTMLElement
    return {
      ariaHidden: panel.getAttribute('aria-hidden'),
      role: panel.getAttribute('role'),
      focusOnTrigger: el.shadowRoot.activeElement === trigger,
    }
  })
  expect(closed.ariaHidden).toBe('true')
  expect(closed.role).toBeNull()
  expect(closed.focusOnTrigger, '关闭后焦点回到触发钮').toBe(true)
})

test('sidebar 移动抽屉：slotted footer 输入框之间 Tab / Shift+Tab 顺序正确', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 })
  await page.goto('/components/sidebar.html', {
    waitUntil: 'domcontentloaded',
  })
  await page.waitForFunction(() => !!customElements.get('oas-sidebar'))
  await page.evaluate(() => {
    const el = document.createElement('oas-sidebar') as HTMLElement & {
      openDrawer(): void
    }
    el.id = 'qa-sidebar-slotted-focus'
    el.setAttribute('items', JSON.stringify([{ label: '收件箱', value: 'inbox' }]))
    const first = document.createElement('input')
    first.slot = 'footer'
    first.id = 'qa-sidebar-footer-first'
    first.setAttribute('aria-label', '第一筛选项')
    const second = document.createElement('input')
    second.slot = 'footer'
    second.id = 'qa-sidebar-footer-second'
    second.setAttribute('aria-label', '第二筛选项')
    el.append(first, second)
    document.body.appendChild(el)
    el.openDrawer()
  })
  await page.waitForFunction(() => document.querySelector('#qa-sidebar-slotted-focus')?.hasAttribute('drawer-open'))
  const first = page.locator('#qa-sidebar-footer-first')
  const second = page.locator('#qa-sidebar-footer-second')
  await first.focus()
  await page.keyboard.press('Tab')
  await expect(second).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(first).toBeFocused()
  await page.evaluate(() => document.querySelector('#qa-sidebar-slotted-focus')?.remove())
})

test('sidebar 移动抽屉：复合 slotted 输入组件与同步入焦不被抢回', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 })
  await page.goto('/components/sidebar.html', {
    waitUntil: 'domcontentloaded',
  })
  await page.waitForFunction(() => !!customElements.get('oas-sidebar') && !!customElements.get('oas-input'))
  await page.evaluate(() => {
    const el = document.createElement('oas-sidebar') as HTMLElement & {
      openDrawer(): void
    }
    el.id = 'qa-sidebar-composite-focus'
    el.setAttribute('items', JSON.stringify([{ label: '收件箱', value: 'inbox' }]))
    const custom = document.createElement('oas-input')
    custom.slot = 'footer'
    custom.id = 'qa-sidebar-custom-input'
    const next = document.createElement('input')
    next.slot = 'footer'
    next.id = 'qa-sidebar-custom-next'
    next.setAttribute('aria-label', '下一项')
    el.append(custom, next)
    document.body.appendChild(el)
    el.openDrawer()
    ;(custom.shadowRoot!.querySelector('input') as HTMLInputElement).focus()
  })
  const customInput = page.locator('#qa-sidebar-custom-input').locator('input')
  const next = page.locator('#qa-sidebar-custom-next')
  await expect(customInput).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(next).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(customInput).toBeFocused()
  await page.evaluate(() => document.querySelector('#qa-sidebar-composite-focus')?.remove())
})

// footer 常驻：sticky 在 .panel 滚动容器内钉底；空 footer 不占位；移动抽屉同样生效
test('sidebar footer：桌面滚动全程钉底，空 footer 不占位', async ({ page }) => {
  await page.goto('/components/sidebar.html', {
    waitUntil: 'domcontentloaded',
  })
  await page.waitForFunction(() => !!customElements.get('oas-sidebar'))
  const r = await page.evaluate(async () => {
    const make = (withFooter: boolean) => {
      const el = document.createElement('oas-sidebar')
      el.style.cssText = 'position:fixed;left:20px;top:20px;width:220px;height:400px;z-index:99999'
      el.setAttribute(
        'items',
        JSON.stringify(
          Array.from({ length: 30 }, (_, i) => ({
            label: `菜单 ${i + 1}`,
            value: `m${i + 1}`,
            icon: 'star',
          })),
        ),
      )
      if (withFooter) {
        const footer = document.createElement('div')
        footer.setAttribute('slot', 'footer')
        footer.textContent = '成员筛选'
        footer.style.cssText = 'padding:8px;border-top:1px solid var(--oas-color-border)'
        el.appendChild(footer)
      }
      document.body.appendChild(el)
      return el
    }
    const frame = () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res(null))))
    const el = make(true)
    await frame()
    const panel = el.shadowRoot!.querySelector<HTMLElement>('.panel')!
    const foot = el.shadowRoot!.querySelector<HTMLElement>('[part="foot"]')!
    const read = () => {
      const p = panel.getBoundingClientRect()
      const f = foot.getBoundingClientRect()
      return {
        scrollTop: Math.round(panel.scrollTop),
        visible: f.top < p.bottom && f.bottom > p.top,
        pinned: Math.abs(f.bottom - p.bottom) <= 1,
        inside: f.left >= p.left - 1 && f.right <= p.right + 1,
      }
    }
    const top = read()
    panel.scrollTop = panel.scrollHeight / 2
    await frame()
    const mid = read()
    panel.scrollTop = panel.scrollHeight
    await frame()
    const end = read()
    const empty = make(false)
    await frame()
    const emptyFoot = empty.shadowRoot!.querySelector<HTMLElement>('[part="foot"]')!
    const emptyInfo = {
      hidden: emptyFoot.hidden,
      display: getComputedStyle(emptyFoot).display,
    }
    empty.remove()
    el.remove()
    return { top, mid, end, empty: emptyInfo }
  })
  for (const [pos, v] of Object.entries({
    top: r.top,
    mid: r.mid,
    end: r.end,
  })) {
    expect(v.visible, `${pos}: footer 可见`).toBe(true)
    expect(v.pinned, `${pos}: footer 钉在 panel 底边`).toBe(true)
    expect(v.inside, `${pos}: footer 在 panel 内（移动抽屉同构）`).toBe(true)
  }
  expect(r.empty.hidden, '空 footer 隐藏').toBe(true)
  expect(r.empty.display, '空 footer 不占 display').toBe('none')
})

// —— 键盘重排（Alt+↑/↓）：真实按键逐条移动 + 焦点跟随 + items 回写 + disabled 墙 ——
test('sidebar 键盘重排：真实 Alt+↓ 交换相邻项 + 焦点跟随 + disabled 墙', async ({ page }) => {
  await page.goto('/components/sidebar.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => document.querySelector('#sidebar-kbd-reorder')?.shadowRoot != null, undefined, {
    timeout: 15000,
  })
  // 聚焦第一项（shadow 内按钮）
  await page.evaluate(() => {
    const el = document.querySelector('#sidebar-kbd-reorder')!
    ;(el.shadowRoot!.querySelector('[part="item"]') as HTMLElement).focus()
  })
  await page.keyboard.press('Alt+ArrowDown')
  // 满载 webkit 下会读到 DOM 搬移中途快照（被移项已删未插，received 少一项）——
  // 轮询至重排终态，再断言焦点跟随 / 属性回写 / 状态反馈
  await expect
    .poll(() =>
      page.evaluate(() =>
        [...document.querySelector('#sidebar-kbd-reorder')!.shadowRoot!.querySelectorAll('[part="item"]')].map(
          (b) => (b as HTMLElement).dataset.value,
        ),
      ),
    )
    .toEqual(['data', 'home', 'settings', 'archive'])
  const r = await page.evaluate(() => {
    const el = document.querySelector('#sidebar-kbd-reorder')!
    const activeValue = (el.shadowRoot!.activeElement as HTMLElement | null)?.dataset?.value ?? null
    const itemsAttr = JSON.parse(el.getAttribute('items') || '[]').map((i: { value?: string }) => i.value)
    const status = document.querySelector('#sidebar-kbd-reorder-status')?.textContent ?? ''
    return { activeValue, itemsAttr, status }
  })
  expect(r.activeValue, '焦点跟随被移项（防失焦）').toBe('home')
  expect(r.itemsAttr, 'items 属性回写新序（受控持久化）').toEqual(['data', 'home', 'settings', 'archive'])
  expect(r.status).toContain('home')
  // disabled 墙：「archive」上移（邻居「settings」disabled）零位移
  await page.evaluate(() => {
    const el = document.querySelector('#sidebar-kbd-reorder')!
    const btns = [...el.shadowRoot!.querySelectorAll('[part="item"]')] as HTMLElement[]
    btns.find((b) => b.dataset.value === 'archive')!.focus()
  })
  await page.keyboard.press('Alt+ArrowUp')
  const values2 = await page.evaluate(() =>
    [...document.querySelector('#sidebar-kbd-reorder')!.shadowRoot!.querySelectorAll('[part="item"]')].map(
      (b) => (b as HTMLElement).dataset.value,
    ),
  )
  expect(values2).toEqual(['data', 'home', 'settings', 'archive'])
})

test('sidebar footer：移动抽屉滚动时仍钉底且在抽屉内', async ({ page }) => {
  await page.setViewportSize({ width: 500, height: 700 })
  await page.goto('/components/sidebar.html', {
    waitUntil: 'domcontentloaded',
  })
  await page.waitForFunction(() => !!customElements.get('oas-sidebar'))
  const r = await page.evaluate(async () => {
    const el = document.createElement('oas-sidebar') as HTMLElement & {
      openDrawer(): void
      closeDrawer(): void
    }
    el.setAttribute(
      'items',
      JSON.stringify(
        Array.from({ length: 30 }, (_, i) => ({
          label: `菜单 ${i + 1}`,
          value: `m${i + 1}`,
          icon: 'star',
        })),
      ),
    )
    const footer = document.createElement('div')
    footer.setAttribute('slot', 'footer')
    footer.textContent = '成员筛选'
    footer.style.cssText = 'padding:8px'
    el.appendChild(footer)
    document.body.appendChild(el)
    await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res(null))))
    el.openDrawer()
    await new Promise((res) => setTimeout(res, 300))
    const panel = el.shadowRoot!.querySelector<HTMLElement>('.panel')!
    const foot = el.shadowRoot!.querySelector<HTMLElement>('[part="foot"]')!
    const read = () => {
      const p = panel.getBoundingClientRect()
      const f = foot.getBoundingClientRect()
      return {
        scrollTop: Math.round(panel.scrollTop),
        visible: f.top < p.bottom && f.bottom > p.top,
        pinned: Math.abs(f.bottom - p.bottom) <= 1,
        inside: f.left >= p.left - 1 && f.right <= p.right + 1 && f.top >= p.top - 1,
        mobile: el.hasAttribute('data-mobile'),
        drawerOpen: el.hasAttribute('drawer-open'),
      }
    }
    const top = read()
    panel.scrollTop = panel.scrollHeight / 2
    await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res(null))))
    const mid = read()
    panel.scrollTop = panel.scrollHeight
    await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res(null))))
    const end = read()
    el.closeDrawer()
    el.remove()
    return { top, mid, end }
  })
  expect(r.top.mobile && r.top.drawerOpen, '移动抽屉已打开').toBe(true)
  for (const [pos, v] of Object.entries({
    top: r.top,
    mid: r.mid,
    end: r.end,
  })) {
    expect(v.visible, `${pos}: footer 可见`).toBe(true)
    expect(v.pinned, `${pos}: footer 钉在抽屉底边`).toBe(true)
    expect(v.inside, `${pos}: footer 在抽屉内`).toBe(true)
  }
})

// 移动抽屉活动边缘辨识：覆盖式抽屉在暗色下投影近乎不可见，边缘须走 --oas-color-border 实线分隔；
// border-box 保证 1px 边不撑大 min(220px, 80vw) 外宽；RTL 逻辑属性自动镜像且零横向溢出。
test('sidebar 移动抽屉：亮/暗主题边缘分隔线走 --oas-color-border，宽度不膨胀，RTL 同样生效', async ({ page }) => {
  const errors: string[] = []
  page.on('console', (msg) => {
    if (msg.type() === 'error' || msg.type() === 'warning') errors.push(`${msg.type()}: ${msg.text()}`)
  })
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`))
  await page.setViewportSize({ width: 390, height: 800 })
  await page.goto('/components/sidebar.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => !!customElements.get('oas-sidebar'))

  const probe = (theme: 'light' | 'dark', dir?: 'rtl') =>
    page.evaluate(
      async ({ theme, dir }) => {
        document.documentElement.classList.toggle('dark', theme === 'dark')
        document.getElementById('qa-sidebar-edge')?.remove()
        const el = document.createElement('oas-sidebar') as HTMLElement & {
          openDrawer(): void
          closeDrawer(): void
        }
        el.id = 'qa-sidebar-edge'
        if (dir) el.setAttribute('dir', dir)
        el.setAttribute(
          'items',
          JSON.stringify([
            { label: '收件箱', value: 'inbox', icon: 'star' },
            { label: '设置', value: 'settings', icon: 'star' },
          ]),
        )
        document.body.appendChild(el)
        el.openDrawer()
        await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res(null))))
        const panel = el.shadowRoot!.querySelector<HTMLElement>('.panel')!
        const cs = getComputedStyle(panel)
        const rect = panel.getBoundingClientRect()
        // 探针元素解析 --oas-color-border 真源，与计算后的 borderInlineEndColor 对拍
        const probeEl = document.createElement('span')
        probeEl.style.color = 'var(--oas-color-border)'
        document.body.appendChild(probeEl)
        const resolvedToken = getComputedStyle(probeEl).color
        probeEl.remove()
        const out = {
          borderInlineEndWidth: cs.borderInlineEndWidth,
          borderInlineEndStyle: cs.borderInlineEndStyle,
          borderInlineEndColor: cs.borderInlineEndColor,
          resolvedToken,
          boxSizing: cs.boxSizing,
          panelWidth: rect.width,
          expectedWidth: Math.min(220, window.innerWidth * 0.8),
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
          mobile: el.getAttribute('data-mobile'),
          rtl: el.hasAttribute('data-rtl'),
          open: el.hasAttribute('drawer-open'),
        }
        el.closeDrawer()
        el.remove()
        return out
      },
      { theme, dir },
    )

  const expected = { light: 'rgb(228, 228, 231)', dark: 'rgb(82, 82, 91)' }
  for (const theme of ['light', 'dark'] as const) {
    const r = await probe(theme)
    expect(r.mobile, `${theme}: 应进入移动态`).toBe('true')
    expect(r.open, `${theme}: 抽屉已打开`).toBe(true)
    expect(r.rtl).toBe(false)
    expect(r.borderInlineEndWidth, `${theme}: 抽屉活动边 1px 分隔线`).toBe('1px')
    expect(r.borderInlineEndStyle, `${theme}: 分隔线为实线`).toBe('solid')
    expect(r.resolvedToken, `${theme}: token 真源`).toBe(expected[theme])
    expect(r.borderInlineEndColor, `${theme}: 边色等于 --oas-color-border 解析值`).toBe(expected[theme])
    expect(r.boxSizing, `${theme}: border-box`).toBe('border-box')
    expect(r.panelWidth, `${theme}: 外宽精确等于 min(220px, 80vw) 不膨胀`).toBeCloseTo(r.expectedWidth, 0)
    expect(r.scrollWidth, `${theme}: 零横向溢出`).toBeLessThanOrEqual(r.innerWidth)
  }

  // RTL：逻辑属性自动镜像（border-inline-end 落到视觉左缘），仍 1px 且零横向溢出
  const rtl = await probe('dark', 'rtl')
  expect(rtl.mobile).toBe('true')
  expect(rtl.rtl, 'RTL 态应标记 data-rtl').toBe(true)
  expect(rtl.borderInlineEndWidth, 'RTL 下 border-inline-end 同样生效').toBe('1px')
  expect(rtl.borderInlineEndColor, 'RTL 下边色仍走 token').toBe(expected.dark)
  expect(rtl.boxSizing).toBe('border-box')
  expect(rtl.panelWidth).toBeCloseTo(rtl.expectedWidth, 0)
  expect(rtl.scrollWidth, 'RTL 零横向溢出').toBeLessThanOrEqual(rtl.innerWidth)

  expect(errors, `console/pageerror 应零告警：${errors.join(' | ')}`).toEqual([])
})
