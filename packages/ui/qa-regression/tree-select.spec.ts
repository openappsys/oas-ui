// 复核回归：tree-select——历史缺陷固化断言。

import { test, expect } from '@playwright/test'
import { panelGeometryAcrossOpens, up } from './helpers'

// 遗留流程套件：面板 portal 缺省开启后，本套件维持原位路径覆盖
// （面板驻留组件 shadow，shadow 作用域查询才成立）。portal 流由 portal-regression.spec.ts
// 与各组件 portal 专属回归覆盖（对齐 select / select-portal 先例）。
// 单组件穿透 patch：document 层 MutationObserver 不跨 shadow 边界——attachShadow hook
// + 递归穿透所有 open shadow 且观察，open shadow 内动态创建的实例同样打上 portal="off"。
const PORTAL_TAGS = ['oas-tree-select']
test.beforeEach(async ({ page }) => {
  await page.addInitScript((tags) => {
    const obs = new MutationObserver((muts) => {
      for (const m of muts) {
        for (const n of m.addedNodes) {
          if (n instanceof Element) patchTree(n)
        }
      }
    })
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

test('tree-select check-strategy：parent/child 勾选父级后值按策略过滤并可见回显', async ({ page }) => {
  await page.goto('/components/tree-select.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#ts-strategy-parent')
  // parent：勾选根节点「前端」→ value 只含 fe
  await page.locator('#ts-strategy-parent [part="trigger"]').click()
  await page.locator('#ts-strategy-parent [role="treeitem"]').first().click()
  await page.waitForFunction(
    () => document.querySelector('#ts-strategy-parent')?.getAttribute('value') === '["fe"]',
    null,
    { timeout: 5000 },
  )
  // 可见反馈：输出 span 回显选中值
  expect(await page.locator('#ts-out-parent').textContent()).toBe('[fe]')
  // 关闭 parent 下拉，避免其浮层遮挡下方 child 触发器
  await page.locator('#ts-strategy-parent [part="trigger"]').press('Escape')
  // child：勾选根节点「前端」→ value 只含叶子
  await page.locator('#ts-strategy-child [part="trigger"]').click()
  await page.locator('#ts-strategy-child [role="treeitem"]').first().click()
  await page.waitForFunction(
    () => {
      const v = document.querySelector('#ts-strategy-child')?.getAttribute('value')
      // demo 数据中 框架 的子节点顺序为 Vue 在前 React 在后
      return v === '["vue","react","css"]'
    },
    null,
    { timeout: 5000 },
  )
  expect(await page.locator('#ts-out-child').textContent()).toBe('[vue, react, css]')
})

test('tree-select virtual：万级节点窗口化渲染、滚动窗口平移、行 ARIA 保持', async ({ page }) => {
  await page.goto('/components/tree-select.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#ts-virtual')
  // 等注入的万级数据就绪（onMounted 经 options 属性通道写入）
  await page.waitForFunction(
    () => document.querySelector('#ts-virtual')?.getAttribute('options')?.includes('"m-99-99"'),
    null,
    { timeout: 10000 },
  )
  await page.locator('#ts-virtual [part="trigger"]').click()
  await page.waitForFunction(
    () => {
      const el = document.querySelector('#ts-virtual')!
      return (
        el.shadowRoot!.querySelector('oas-virtual-list')!.shadowRoot!.querySelectorAll('[role="treeitem"]').length > 0
      )
    },
    null,
    { timeout: 5000 },
  )
  const info = await page.evaluate(() => {
    const el = document.querySelector('#ts-virtual')!
    const vlist = el.shadowRoot!.querySelector('oas-virtual-list')!
    const rows = [...vlist.shadowRoot!.querySelectorAll('[role="treeitem"]')]
    const vp = vlist.shadowRoot!.querySelector('.viewport')!
    return {
      rendered: rows.length,
      first: rows[0]?.getAttribute('data-index'),
      itemsRole: vlist.getAttribute('items-role'),
      itemRole: vlist.getAttribute('item-role'),
      ariaLevel: rows[0]?.getAttribute('aria-level'),
      viewportTabindex: vp.getAttribute('tabindex'),
    }
  })
  expect(info.rendered).toBeLessThanOrEqual(20) // 万级只渲染窗口 + buffer
  expect(info.first).toBe('0')
  expect(info.itemsRole).toBe('tree')
  expect(info.itemRole).toBe('presentation')
  expect(info.ariaLevel).toBe('1')
  expect(info.viewportTabindex).toBeNull // 键盘焦点保持在 trigger（combobox 键盘流）

  // 全部展开 → 可见节点 10100（100 部门 + 10000 成员），窗口化渲染仍受限
  await page.evaluate(() => {
    const depts = Array.from({ length: 100 }, (_, i) => `dept-${i}`)
    document.querySelector('#ts-virtual')!.setAttribute('expanded', JSON.stringify(depts))
  })
  await page.waitForFunction(
    () => {
      const el = document.querySelector('#ts-virtual')!
      const inner = el
        .shadowRoot!.querySelector('oas-virtual-list')!
        .shadowRoot!.querySelector('.inner') as HTMLElement | null
      return !!inner && inner.style.height !== '' && Number.parseInt(inner.style.height, 10) > 100000
    },
    null,
    { timeout: 5000 },
  )

  // 滚动到 5000 行附近 → 窗口平移（真实浏览器 scroll 驱动 vlist 重算）
  const after = await page.evaluate(
    () =>
      new Promise<{
        first: string | null | undefined
        count: number
        win: number
        buf: number
      }>((resolve) => {
        const el = document.querySelector('#ts-virtual')!
        const vlist = el.shadowRoot!.querySelector('oas-virtual-list')!
        const vp = vlist.shadowRoot!.querySelector('.viewport')!
        vp.scrollTop = 5000 * 36
        vp.dispatchEvent(new Event('scroll'))
        requestAnimationFrame(() => {
          const rows = [...vlist.shadowRoot!.querySelectorAll('[role="treeitem"]')]
          resolve({
            first: rows[0]?.getAttribute('data-index'),
            count: rows.length,
            // 现算期望源：满窗行数（height/item-height）+ 上下缓冲（buffer 缺省 4，镜像组件 bufferSize 口径）
            win: Math.ceil(Number(el.getAttribute('height')) / Number(el.getAttribute('item-height'))),
            buf: Number(vlist.getAttribute('buffer') ?? 4) || 4,
          })
        })
      }),
  )
  expect(after.first).toBe('4996')
  // 中部窗口渲染行 = 满窗 + 上下缓冲（scrollTop 距两端均有余量，缓冲完整）
  expect(after.count, '渲染行 = 满窗 + 上下缓冲').toBe(after.win + 2 * after.buf)
})

test('tree-select virtual：键盘导航高亮滚动进视口且播报跟随（activedescendant 跨 vlist 内层 shadow 悬空不写）', async ({
  page,
}) => {
  await page.goto('/components/tree-select.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#ts-virtual')
  await page.waitForFunction(
    () => document.querySelector('#ts-virtual')?.getAttribute('options')?.includes('"m-99-99"'),
    null,
    { timeout: 10000 },
  )
  // 现算期望源：按当前 expanded 集合扁平化 options，取第 31 项（index 30）label 与可见总数
  const expected = await page.evaluate(() => {
    const el = document.querySelector('#ts-virtual')!
    const opts = JSON.parse(el.getAttribute('options') || '[]') as Array<{
      label: string
      value: string
      children?: Array<{ label: string; value: string }>
    }>
    const expanded = JSON.parse(el.getAttribute('expanded') || '[]') as string[]
    const flat: string[] = []
    const walk = (nodes: typeof opts): void => {
      for (const n of nodes) {
        flat.push(n.label)
        if (n.children && expanded.includes(n.value)) walk(n.children)
      }
    }
    walk(opts)
    return { label: flat[30]!, total: flat.length }
  })
  const btn = page.locator('#ts-virtual [part="trigger"]')
  await btn.click()
  for (let i = 0; i < 30; i++) await btn.press('ArrowDown')
  // 虚拟承载态（行在嵌套 vlist shadow 内）一律不写悬空 activedescendant——
  // 高亮播报改走常驻 .a11y-live（与 trigger 同树，AT 必达）
  const live = await page.evaluate(() => {
    const el = document.querySelector('#ts-virtual')!
    return {
      activedescendant: el.shadowRoot!.querySelector('[part="trigger"]')!.getAttribute('aria-activedescendant'),
      liveText: el.shadowRoot!.querySelector('.a11y-live')?.textContent ?? null,
    }
  })
  expect(live.activedescendant, '虚拟承载不写跨 vlist 内层 shadow 的悬空 IDREF').toBeNull()
  expect(live.liveText, '高亮播报非空（live region 有内容）').toBeTruthy()
  expect(live.liveText, '播报含第 31 项 label（现算期望）').toContain(expected.label)
  // 高亮项滚动进视口（viewport scrollTop > 0）
  const scrolled = await page.evaluate(() => {
    const el = document.querySelector('#ts-virtual')!
    const vp = el.shadowRoot!.querySelector('oas-virtual-list')!.shadowRoot!.querySelector('.viewport')!
    return vp.scrollTop
  })
  expect(scrolled).toBe(828)
  // Enter 勾选高亮行 → value 写回（trigger 显示成员标签，可见反馈）
  await btn.press('Enter')
  await page.waitForFunction(
    () => document.querySelector('#ts-virtual')?.getAttribute('value')?.includes('m-0-29'),
    null,
    { timeout: 5000 },
  )
})

// 非虚拟（行与 trigger 同树）：activedescendant 仍正常跟随——IDREF 可解析，播报不走 live region
// （防虚拟承载态契约变更时误伤非虚拟路径回归）
test('tree-select 非虚拟：键盘导航 aria-activedescendant 正常跟随且 IDREF 指向同树行', async ({ page }) => {
  await page.goto('/components/tree-select.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#ts-strategy-parent')
  const btn = page.locator('#ts-strategy-parent [part="trigger"]')
  await btn.click()
  await page.waitForFunction(() => {
    const el = document.querySelector('#ts-strategy-parent')!
    return !!el.shadowRoot!.querySelector('[role="treeitem"]')
  })
  const initial = await btn.getAttribute('aria-activedescendant')
  expect(initial, '非虚拟展开即写 activedescendant（IDREF 同树可解析）').toMatch(/^tree-opt-\d+$/)
  await btn.press('ArrowDown')
  const next = await btn.getAttribute('aria-activedescendant')
  expect(next, 'ArrowDown 后 activedescendant 跟随').toMatch(/^tree-opt-\d+$/)
  expect(Number(next!.slice('tree-opt-'.length)), '高亮行位次 +1').toBe(Number(initial!.slice('tree-opt-'.length)) + 1)
  const rowExists = await page.evaluate(
    (id) => !!document.querySelector('#ts-strategy-parent')!.shadowRoot!.querySelector(`[id="${id}"]`),
    next,
  )
  expect(rowExists, 'IDREF 指向的行与 trigger 同树（可被 AT 解析）').toBe(true)
  // 收尾：关闭面板（避免浮层影响后续用例）
  await btn.press('Escape')
})

// —— 缺陷 10：popover 画布文字竖排 + tree 自定义节点文字被压没 + tooltip/popover 无箭头 ——
// 曾现 bug1：popover.md 虚拟画布 #virt-canvas 无 in-flow 子元素，在 DemoBlock 的 flex 容器里
//           宽度坍缩到 0，画布内提示 <p>（flex center）在 0 宽下每字一行竖排。
// 曾现 bug2：tree .label 是 min-width:0 + overflow:hidden 的 flex 子项，dev/SSR 下被压缩到 0 宽，
//           自定义节点文字（glyph 可见文字没有）完全不可见。
// 曾现 bug3：tooltip/popover 完全没有箭头元素（grep arrow 零结果），用户期望小箭头指向锚点。

// 移动端专项：bottom-sheet 底部抽屉承载（data-mobile-sheet 标记 + sheet open + dropdown 静态化 + oas-close 同步收起）
test('tree-select 移动端：底部抽屉贴视口底展开 + 搜索/树面板可用 + 点遮罩同步收起', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true })
  const page = await ctx.newPage()
  try {
    await page.goto('/components/tree-select.html', { waitUntil: 'domcontentloaded' })
    await up(page, 'oas-tree-select')
    const host = page.locator('oas-tree-select').first()
    // 移动形态判定（matchMedia + 首次布局）在满负载下可能晚于首帧，轮询到形态标记落地
    await expect(host).toHaveAttribute('data-mobile-sheet', '', { timeout: 10000 })
    await host.locator('[part="trigger"]').click()
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const root = document.querySelector('oas-tree-select')!.shadowRoot!
            return root.querySelector('[part="dropdown"]')!.classList.contains('open')
          }),
        { timeout: 10000, message: '底部抽屉展开（dropdown.open）' },
      )
      .toBe(true)
    // 等底部抽屉升起动画落定（transform 收敛、面板贴视口底）后再量几何，避免量到动画中途
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const root = document.querySelector('oas-tree-select')!.shadowRoot!
            const sheet = root.querySelector('oas-bottom-sheet') as HTMLElement
            const panel = sheet.shadowRoot!.querySelector('.sheet') as HTMLElement
            return Math.abs(panel.getBoundingClientRect().bottom - window.innerHeight)
          }),
        { timeout: 10000, message: '抽屉升起动画收敛（面板贴视口底 ≤1px）' },
      )
      .toBeLessThanOrEqual(1)
    const info = await host.evaluate((el) => {
      const root = el.shadowRoot!
      const sheet = root.querySelector('oas-bottom-sheet')!
      const sheetRoot = sheet.shadowRoot!
      const panel = sheetRoot.querySelector<HTMLElement>('.sheet')!
      const backdrop = sheetRoot.querySelector<HTMLElement>('.backdrop')!
      const dropdown = root.querySelector<HTMLElement>('[part="dropdown"]')!
      const pr = panel.getBoundingClientRect()
      return {
        sheetOpen: sheet.hasAttribute('open'),
        sheetPassive: sheet.hasAttribute('passive'),
        dropdownPosition: getComputedStyle(dropdown).position,
        panelBottom: pr.bottom,
        panelLeft: pr.left,
        panelRight: pr.right,
        vw: window.innerWidth,
        vh: window.innerHeight,
        backdropOpacity: Number(getComputedStyle(backdrop).opacity),
        treeitems: dropdown.querySelectorAll('[role="treeitem"]').length,
      }
    })
    expect(info.sheetOpen, '移动端展开时 sheet 应带 open').toBe(true)
    expect(info.sheetPassive, '移动端 sheet 应去 passive 变容器').toBe(false)
    expect(info.dropdownPosition, '移动端 dropdown 应静态化').toBe('static')
    expect(Math.abs(info.panelBottom - info.vh), '抽屉面板应贴视口底（≤1px 亚像素容差）').toBeLessThanOrEqual(1)
    expect(info.panelLeft, '抽屉面板应左贴视口').toBe(0)
    expect(Math.abs(info.panelRight - info.vw), '抽屉面板应右贴视口（≤1px 亚像素容差）').toBeLessThanOrEqual(1)
    expect(info.backdropOpacity, '遮罩应可见').toBeGreaterThan(0.5)
    expect(info.treeitems, '抽屉内树面板应可交互（有节点）').toBe(2)
    // oas-close 同步收起：点遮罩
    await host.evaluate((el) => {
      const sheet = el.shadowRoot!.querySelector('oas-bottom-sheet')!
      sheet.shadowRoot!.querySelector<HTMLElement>('.backdrop')!.click()
    })
    await expect
      .poll(() => host.evaluate((el) => el.shadowRoot!.querySelector('oas-bottom-sheet')!.hasAttribute('open')))
      .toBe(false)
  } finally {
    await ctx.close()
  }
})

test('tree-select 浮层定位：首开左缘对齐 trigger 且与再开一致', async ({ page }) => {
  // 曾现 bug：与 select 同根因——先按面板固有宽度算 left，后设 style.width 撑到 trigger 宽度，
  // 首开左缘偏右（实测 +83px），再开才对齐。不变量：左缘对齐且首开/再开一致。
  await page.goto('/components/tree-select.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-tree-select')
  const g = await panelGeometryAcrossOpens(page, 'oas-tree-select', async (host) => {
    await host.locator('[part="trigger"]').click()
  })
  expect(Math.abs(g.first.left - g.first.anchorLeft)).toBeLessThanOrEqual(1)
  expect(Math.abs(g.first.left - g.second.left)).toBeLessThanOrEqual(1)
})

// ---- 能力缺口 P2：input-value / label-in-value / suffix-icon ----

test('tree-select suffix-icon 模板替换默认 chevron', async ({ page }) => {
  await page.goto('/components/tree-select.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#ts-suffix-icon')
  const r = await page.evaluate(() => {
    const el = document.querySelector('#ts-suffix-icon')!
    const trigger = el.shadowRoot!.querySelector('[part="trigger"]')!
    const box = trigger.querySelector<HTMLElement>('.suffix-icon')!
    return {
      chevronHidden: trigger.querySelector('.chevron')!.hasAttribute('hidden'),
      iconVisible: !box.hidden,
      iconHtml: box.innerHTML,
    }
  })
  expect(r.chevronHidden, '默认箭头隐藏（hidden attribute）').toBe(true)
  expect(r.iconVisible, '自定义图标容器可见').toBe(true)
  expect(r.iconHtml).toContain('▾')
})

test('tree-select label-in-value：选中后 value 携 { value, label } 对象，demo 反馈回显', async ({ page }) => {
  await page.goto('/components/tree-select.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#ts-liv-single')
  const host = page.locator('#ts-liv-single')
  // e2e 指针先 scrollIntoView
  await host.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await host.locator('[part="trigger"]').click()
  await page.waitForFunction(() => {
    const el = document.querySelector('#ts-liv-single')!
    return !!el.shadowRoot!.querySelector('.node')
  })
  // 子项「Vue」在折叠的父节点下——先展开「前端」（点 toggle 箭头，没有则点节点行）
  await host.evaluate((el) => {
    const parent = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.node')].find((n) =>
      n.textContent?.includes('前端'),
    )!
    const toggle = parent.querySelector<HTMLElement>('.toggle, [class*="toggle"], .arrow, [class*="arrow"], .chevron')
    ;(toggle ?? parent).click()
  })
  await page.waitForFunction(() => {
    const el = document.querySelector('#ts-liv-single')!
    return [...el.shadowRoot!.querySelectorAll('.node')].some((n) => n.textContent?.includes('Vue'))
  })
  await host.evaluate((el) => {
    const node = [...el.shadowRoot!.querySelectorAll('.node')].find((n) => n.textContent?.includes('Vue'))
    ;(node as HTMLElement).click()
  })
  await page.waitForFunction(() => {
    const el = document.querySelector('#ts-liv-single')!
    try {
      const v = JSON.parse(el.getAttribute('value') || '')
      return v && typeof v === 'object' && v.value === 'vue' && v.label === 'Vue'
    } catch {
      return false
    }
  })
  const out = await page.evaluate(() => document.getElementById('ts-liv-out')?.textContent ?? '')
  expect(out, 'demo 输出回显对象值').toContain('Vue(vue)')
})

// 展开态 trigger 上 Tab 曾无处理——面板保持打开（焦点跳出组件后面板悬空）。
// 契约：trigger 上 Tab 先收面板再放行原生顺序导航（不 preventDefault），焦点落面板外下一可聚焦元素。
// 三引擎口径差异：chromium/firefox 点击 trigger 即聚焦（平台惯例），Tab 由组件内
// trigger 通道收面板；WebKit/Safari 点击按钮不移动焦点（macOS 平台惯例，焦点留在
// body）→ 组件内通道收不到该 keydown，收面板由 document 级 keydown 兜底负责
// （机制回归见 keyboard-safari-fallback.spec.ts），Tab 后焦点移交由浏览器原生顺序
// 导航决定——WebKit 断言口径为「面板收起 + 焦点不落 body / 不卡组件内部死角」。
test('tree-select 展开态 trigger 上 Tab：面板收起且焦点落面板外锚 button（不落 body）', async ({ page }) => {
  await page.goto('/components/tree-select.html', { waitUntil: 'domcontentloaded' })
  await page.evaluate(() => {
    const fixture = document.createElement('div')
    fixture.id = 'ts-tab-fixture'
    fixture.style.cssText =
      'position:fixed;top:8px;left:8px;z-index:99999;background:var(--oas-color-bg,#fff);padding:4px;'
    const el = document.createElement('oas-tree-select')
    el.id = 'ts-tab-target'
    el.setAttribute(
      'options',
      JSON.stringify([
        { label: '前端', value: 'fe', children: [{ label: 'Vue', value: 'vue' }] },
        { label: '后端', value: 'be', children: [{ label: 'Node', value: 'node' }] },
      ]),
    )
    const after = document.createElement('button')
    after.id = 'ts-tab-anchor'
    after.textContent = '下一停靠点'
    fixture.append(el, after)
    document.body.appendChild(fixture)
  })
  await up(page, '#ts-tab-fixture oas-tree-select')
  const host = page.locator('#ts-tab-fixture oas-tree-select')
  await host.locator('[part="trigger"]').click({ force: true })
  await page.waitForFunction(
    () =>
      document
        .querySelector('#ts-tab-fixture oas-tree-select')!
        .shadowRoot!.querySelector('.dropdown')!
        .classList.contains('open'),
    null,
    { timeout: 5000 },
  )
  await page.keyboard.press('Tab')
  const r = await page.evaluate(() => {
    const ae = document.activeElement
    const root = document.querySelector('#ts-tab-fixture oas-tree-select')!.shadowRoot!
    return {
      anchorFocused: ae === document.querySelector('#ts-tab-anchor'),
      activeIsBody: ae === document.body || ae === null,
      // 焦点落 shadow 内节点（trigger 自身/面板内）时 activeElement 会 retarget 为宿主元素
      insideComponent: ae === document.querySelector('#ts-tab-fixture oas-tree-select'),
      open: root.querySelector('.dropdown')!.classList.contains('open'),
      expanded: root.querySelector('[part="trigger"]')!.getAttribute('aria-expanded'),
    }
  })
  expect(r.open, 'Tab 后面板已收起').toBe(false)
  expect(r.expanded, 'aria-expanded 同步收起').toBe('false')
  if (test.info().project.name === 'webkit') {
    // WebKit 真实语义：点击 trigger 不聚焦（平台惯例，实测打开态 activeElement 为 body）
    // 时面板收起由 document 级兜底完成，焦点走向由浏览器原生 Tab 行为决定——不得落
    // body / 卡回组件内部（trigger 自身或面板内节点，经宿主 retarget 体现）。实测
    // Playwright WebKit 从 body 起原生 Tab 移交到文档顺序下一可聚焦元素 = 夹具锚
    // button；CI Linux WebKit 点击会聚焦 trigger（走组件内通道），两种形态终点一致。
    expect(r.activeIsBody, '焦点不落 body（掉焦点回归）').toBe(false)
    expect(r.insideComponent, '焦点不卡组件内部（trigger 自身/面板内节点）').toBe(false)
    expect(r.anchorFocused, '浏览器移交焦点时落到下一可聚焦元素（夹具锚 button）').toBe(true)
  } else {
    expect(r.activeIsBody, '焦点不落 body（掉焦点回归）').toBe(false)
    expect(r.anchorFocused, '焦点落在面板外下一可聚焦元素（夹具锚 button）').toBe(true)
  }
})

// filterable 展开态焦点在搜索框上，Tab 曾无处理——搜索框随面板 display:none 隐藏，
// 浏览器以隐藏内节点为起点算 Tab 目标落 body，面板悬着。契约：搜索框上 Tab 先收面板 + 还焦
// trigger（不 preventDefault），顺序导航从 trigger 起算落面板外。
test('tree-select filterable 搜索框上 Tab：面板收起 + 焦点还 trigger 后顺序导航落锚 button', async ({ page }) => {
  await page.goto('/components/tree-select.html', { waitUntil: 'domcontentloaded' })
  await page.evaluate(() => {
    const fixture = document.createElement('div')
    fixture.id = 'ts-search-tab-fixture'
    fixture.style.cssText =
      'position:fixed;top:8px;left:8px;z-index:99999;background:var(--oas-color-bg,#fff);padding:4px;'
    const el = document.createElement('oas-tree-select')
    el.id = 'ts-search-tab-target'
    el.setAttribute('filterable', '')
    el.setAttribute(
      'options',
      JSON.stringify([{ label: '前端', value: 'fe', children: [{ label: 'Vue', value: 'vue' }] }]),
    )
    const after = document.createElement('button')
    after.id = 'ts-search-tab-anchor'
    after.textContent = '下一停靠点'
    fixture.append(el, after)
    document.body.appendChild(fixture)
  })
  await up(page, '#ts-search-tab-fixture oas-tree-select')
  const host = page.locator('#ts-search-tab-fixture oas-tree-select')
  await host.locator('[part="trigger"]').click({ force: true })
  await page.waitForFunction(
    () =>
      document
        .querySelector('#ts-search-tab-fixture oas-tree-select')!
        .shadowRoot!.querySelector('.dropdown')!
        .classList.contains('open'),
    null,
    { timeout: 5000 },
  )
  const searchIn = await page.evaluate(() => {
    const root = document.querySelector('#ts-search-tab-fixture oas-tree-select')!.shadowRoot!
    let n = document.activeElement
    while (n && n.shadowRoot && n.shadowRoot.activeElement) n = n.shadowRoot.activeElement
    return n === root.querySelector('.search-input')
  })
  expect(searchIn, '展开后焦点在搜索框').toBe(true)
  await page.keyboard.press('Tab')
  const r = await page.evaluate(() => {
    const ae = document.activeElement
    const root = document.querySelector('#ts-search-tab-fixture oas-tree-select')!.shadowRoot!
    return {
      anchorFocused: ae === document.querySelector('#ts-search-tab-anchor'),
      activeIsBody: ae === document.body || ae === null,
      open: root.querySelector('.dropdown')!.classList.contains('open'),
    }
  })
  expect(r.open, 'Tab 后面板已收起').toBe(false)
  expect(r.activeIsBody, '焦点不落 body（掉焦点回归）').toBe(false)
  expect(r.anchorFocused, '焦点落在面板外下一可聚焦元素（夹具锚 button）').toBe(true)
})
