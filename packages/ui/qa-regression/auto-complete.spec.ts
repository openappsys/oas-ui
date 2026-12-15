// 复核回归：auto-complete——历史缺陷固化断言。

import { test, expect } from '@playwright/test'
import { panelGeometryAcrossOpens, up } from './helpers'

// 遗留流程套件：浮层组件 portal 缺省开启后，本套件维持原位路径覆盖（面板驻留组件
// shadow，shadow 作用域查询/几何断言才成立）。默认 portal 流由各组件 portal 专属回归覆盖
// （对齐 select / select-portal 先例）。全部已接线标签统一 patch；动态创建的实例也纳入：
// document 级 MutationObserver 在节点插入瞬间打上 portal="off"。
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

test('auto-complete 浮层定位：首开左缘对齐输入框且与再开一致', async ({ page }) => {
  // 曾现 bug：与 select 同根因——positionDropdown 先用面板固有宽度（未撑开）算 left，
  // 之后才把 style.width 设成输入框宽度 → 首开左缘偏右（实测 +70px），再开才对齐。
  // 不变量：面板左缘 == 输入框左缘，且首开/再开完全一致。
  await page.goto('/components/auto-complete.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-auto-complete')
  const g = await panelGeometryAcrossOpens(page, 'oas-auto-complete', async (host) => {
    await host.locator('input[part="input"]').click()
    await page.keyboard.press('ArrowDown')
  })
  expect(Math.abs(g.first.left - g.first.anchorLeft)).toBeLessThanOrEqual(1)
  expect(Math.abs(g.first.left - g.second.left)).toBeLessThanOrEqual(1)
})

test('auto-complete variant 三形态镜像 + focus/blur 事件可见反馈（PRD P1-18）', async ({ page }) => {
  await page.goto('/components/auto-complete.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-auto-complete')
  // variant：demo 三实例 data-variant 镜像正确
  for (const v of ['outlined', 'filled', 'borderless']) {
    const el = page.locator(`oas-auto-complete[variant="${v}"]`).first()
    await expect(el).toHaveAttribute('data-variant', v)
  }
  // focus/blur：聚焦/失焦后内联反馈更新（用户可见，不只 console）
  const ac = page.locator('#ac-focus-blur')
  await ac.locator('input[part="input"]').click()
  await expect(page.locator('#ac-focus-output')).toContainText('oas-focus')
  await page.locator('h1').first().click()
  await expect(page.locator('#ac-focus-output')).toContainText('oas-blur')
})

// ===== 能力缺口 P2：placement 12 向 + autofocus 转发 =====

test('auto-complete placement（P2）：Vue 下属性存活、展开后 data-placement 反映引擎落位（top-start）', async ({
  page,
}) => {
  await page.goto('/components/auto-complete.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-auto-complete[placement]')
  const ac = page.locator('oas-auto-complete[placement]')
  // 居中滚动：上下空间充足，top-start 不被翻转
  await ac.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await ac.locator('input[part="input"]').click()
  await ac.locator('input[part="input"]').fill('a')
  const r = await page.evaluate(() => {
    const el = document.querySelector('oas-auto-complete[placement]')!
    const drop = el.shadowRoot!.querySelector<HTMLElement>('.dropdown')!
    return {
      attrSurvived: el.getAttribute('placement'),
      open: drop.classList.contains('open'),
      dp: drop.getAttribute('data-placement'),
    }
  })
  expect(r.attrSurvived, 'placement 被 Vue 剥离').toBe('top-start')
  expect(r.open, '输入后面板应展开').toBe(true)
  expect(r.dp, 'data-placement 应反映引擎落位 top-start').toBe('top-start')
})

test('auto-complete autofocus（P2）：demo 按钮重挂载后光标落入内部输入框', async ({ page }) => {
  await page.goto('/components/auto-complete.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#ac-focus-btn')
  await page.locator('#ac-focus-btn').scrollIntoViewIfNeeded()
  await page.locator('#ac-focus-btn').click()
  await page.waitForFunction(
    () => {
      const ac = document.querySelector('#ac-focus-zone oas-auto-complete')
      const input = ac?.shadowRoot?.querySelector('input')
      return input != null && ac!.shadowRoot!.activeElement === input
    },
    undefined,
    { timeout: 5000 },
  )
  const focused = await page.evaluate(() => {
    const ac = document.querySelector('#ac-focus-zone oas-auto-complete')!
    return ac.hasAttribute('autofocus') && ac.shadowRoot!.activeElement === ac.shadowRoot!.querySelector('input')
  })
  expect(focused, 'autofocus 未转发到内部输入框（挂载后未聚焦）').toBe(true)
})

// ===== 能力缺口 ：virtual 虚拟滚动（长列表性能 + 键盘不越界 + 选中回显） =====

test('auto-complete virtual：千级建议窗口渲染 + 键盘导航跟随 + 选中回显走真实链路', async ({ page }) => {
  await page.goto('/components/auto-complete.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#ac-virtual')
  const ac = page.locator('#ac-virtual')
  // e2e 指针先 scrollIntoView
  await ac.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  // 真实链路：真输入触发过滤展开
  await ac.locator('input[part="input"]').click()
  await ac.locator('input[part="input"]').pressSequentially('选项')
  await page.waitForFunction(() => {
    const el = document.querySelector('#ac-virtual')!
    const vl = el.shadowRoot!.querySelector('oas-virtual-list') as HTMLElement
    return !vl.hidden && vl.shadowRoot!.querySelectorAll('[role="option"]').length > 0
  })
  const opened = await ac.evaluate((el) => {
    const vl = el.shadowRoot!.querySelector('oas-virtual-list')!
    const rows = [...vl.shadowRoot!.querySelectorAll<HTMLElement>('[role="option"]')]
    return {
      windowRows: rows.length,
      total: JSON.parse(el.getAttribute('options') ?? '[]').length,
      expanded: el.shadowRoot!.querySelector('input')!.getAttribute('aria-expanded'),
    }
  })
  // 窗口渲染：可见行数远小于 1000（视口 240/36≈7 + buffer 4 → ~15 行），面板不撑爆
  expect(opened.expanded, '输入后面板应展开').toBe('true')
  expect(opened.total).toBe(1000)
  expect(opened.windowRows, '虚拟窗口应远小于全量 1000').toBeLessThan(30)
  // 键盘导航：连续 ↓ 不越界，live region 播报跟随可见项
  for (let i = 0; i < 25; i++) await page.keyboard.press('ArrowDown')
  const keyed = await ac.evaluate((el) => {
    const input = el.shadowRoot!.querySelector('input')!
    const vl = el.shadowRoot!.querySelector('oas-virtual-list')!
    const active = [...vl.shadowRoot!.querySelectorAll<HTMLElement>('[role="option"]')].find((r) =>
      r.classList.contains('active'),
    )
    const vp = vl.shadowRoot!.querySelector<HTMLElement>('.viewport')!
    const vRect = vp.getBoundingClientRect()
    const aRect = active?.getBoundingClientRect()
    return {
      descendant: input.getAttribute('aria-activedescendant'),
      activeIndex: active?.getAttribute('data-index') ?? null,
      liveText: el.shadowRoot!.querySelector('.a11y-live')?.textContent ?? '',
      scrollTop: vp.scrollTop,
      // 高亮行滚入视口（几何关系；行高随字体度量变化，不写死 scrollTop 像素）
      activeVisible: !!aRect && aRect.top >= vRect.top - 1 && aRect.bottom <= vRect.bottom + 1,
    }
  })
  expect(keyed.descendant, '虚拟承载不写跨 vlist shadow 悬空 aria-activedescendant').toBeNull()
  expect(keyed.activeIndex, '连续 25 次 ↓ 后高亮第 25 项').toBe('25')
  expect(keyed.liveText, 'live region 播报跟随第 25 项').toContain('选项 25')
  // 满载 webkit 下滚动事件驱动的窗口重渲染晚于断言到达——轮询至高亮行落入视口
  await expect
    .poll(() =>
      ac.evaluate((el) => {
        const vl = el.shadowRoot!.querySelector('oas-virtual-list')!
        const active = [...vl.shadowRoot!.querySelectorAll<HTMLElement>('[role="option"]')].find((r) =>
          r.classList.contains('active'),
        )
        const vp = vl.shadowRoot!.querySelector<HTMLElement>('.viewport')!
        const vRect = vp.getBoundingClientRect()
        const aRect = active?.getBoundingClientRect()
        return !!aRect && aRect.top >= vRect.top - 1 && aRect.bottom <= vRect.bottom + 1
      }),
    )
    .toBe(true)
  // 窗口重算后高亮行可见（真实浏览器 scroll 事件驱动重渲染）
  await page.waitForFunction(() => {
    const vl = document.querySelector('#ac-virtual')!.shadowRoot!.querySelector('oas-virtual-list')!
    const active = [...vl.shadowRoot!.querySelectorAll<HTMLElement>('[role="option"]')].find((r) =>
      r.classList.contains('active'),
    )
    return active?.getAttribute('data-index') === '25'
  })
  // 选中回显：Enter 选中高亮项 → 输入框文本 + value + 可见反馈（output span）
  await page.keyboard.press('Enter')
  await expect(ac.locator('input[part="input"]')).toHaveValue('选项 25')
  const echoed = await ac.evaluate((el) => ({
    value: el.getAttribute('value'),
    expanded: el.shadowRoot!.querySelector('input')!.getAttribute('aria-expanded'),
  }))
  expect(echoed.value, 'value 属性应为选中项 value').toBe('v25')
  expect(echoed.expanded, '选中后面板收起').toBe('false')
  await expect(page.locator('#ac-virtual-output')).toContainText('"value":"v25"')
})

// 打开态正向 Tab 曾把焦点丢到 body——keydown 无 Tab 分支时，浏览器原生迁移
// 目标落在面板内可聚焦区（vlist 视口等），随后 blur 链路收面板使目标失效，迁移中断焦点
// 落 body。契约：input 上 Tab → 先同步收面板再放行原生顺序导航（不 preventDefault）。
// happy-dom 不实现 Tab 默认迁移，焦点落点必须真实浏览器断言。
// M-6 升级：「非 body」升级为精确落点——宿主后随锚 button，Tab 后 activeElement 必须是锚。
test('auto-complete 打开态 Tab：面板收起且焦点落在面板外下一可聚焦元素（锚 button 精确断言）', async ({ page }) => {
  await page.goto('/components/auto-complete.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-auto-complete')
  const host = page.locator('oas-auto-complete').first()
  await host.locator('input[part="input"]').click()
  await host.locator('input[part="input"]').fill('a')
  await page.waitForFunction(
    () =>
      document.querySelector('oas-auto-complete')!.shadowRoot!.querySelector('.dropdown')!.classList.contains('open'),
    null,
    { timeout: 5000 },
  )
  // 锚点紧贴宿主之后插入：面板收起后（可聚焦视口退出 Tab 序），input 的下一可聚焦
  // 元素即锚，落点与页面其余内容无关
  await page.evaluate(() => {
    const el = document.querySelector('oas-auto-complete')!
    const anchor = document.createElement('button')
    anchor.id = 'auto-complete-tab-anchor'
    anchor.textContent = '下一停靠点'
    el.after(anchor)
  })
  await page.keyboard.press('Tab')
  const r = await page.evaluate(() => {
    const ae = document.activeElement
    const root = document.querySelector('oas-auto-complete')!.shadowRoot!
    return {
      anchorFocused: ae === document.querySelector('#auto-complete-tab-anchor'),
      activeIsBody: ae === document.body || ae === null,
      open: root.querySelector('.dropdown')!.classList.contains('open'),
      expanded: root.querySelector('input')!.getAttribute('aria-expanded'),
    }
  })
  expect(r.open, 'Tab 后面板已收起').toBe(false)
  expect(r.expanded, 'aria-expanded 同步收起').toBe('false')
  expect(r.activeIsBody, '焦点不落 body（掉焦点回归）').toBe(false)
  expect(r.anchorFocused, '焦点精确落在面板外下一可聚焦元素（锚 button）').toBe(true)
})
