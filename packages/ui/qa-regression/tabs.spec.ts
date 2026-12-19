// 复核回归：tabs——历史缺陷固化断言。

import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { up } from './helpers'

// 浮层组件 portal 缺省开启后面板搬进 body 级宿主，组件内 shadow 作用域查询落空——本套件
// 断言 shadow 内作用域查询（右键菜单 .ctx-menu 等），统一 patch portal=off 维持原位路径。
// 右键菜单缺省即 on（portal-by-default），本块为生效 patch；portal=on 路径由
// tabs-manager-portal.spec.ts 专测。
const PORTAL_TAGS = ['oas-tabs']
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

test('tabs tab-position=right：tab 内容右对齐（justify-content: flex-end）', async ({ page }) => {
  // 曾现 bug：纵向 right 模式下 .tab 随 tablist 拉伸占满宽，但内容仍左对齐，与 left 模式不镜像。
  await page.goto('/components/tabs.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-tabs[tab-position="right"]')
  const r = await page.evaluate(() => {
    const el = document.querySelector('oas-tabs[tab-position="right"]')!
    const tab = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"]')!
    const cs = getComputedStyle(tab)
    return {
      hostRightClass: el.classList.contains('oas-tabs--right'),
      justifyContent: cs.justifyContent,
    }
  })
  expect(r.hostRightClass).toBe(true)
  expect(r.justifyContent, '末端对齐（Chromium 159 起序列化为 flow-end）').toMatch(/^(flex|flow)-end$/)
})

test('tabs 动态增删：+ 新增默认标签（locale 文案、选中、roving tabindex），× 关闭可见反馈', async ({ page }) => {
  await page.goto('/components/tabs.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-tabs[addable] oas-tab-panel')
  // 现算基线：点击 + 前的标签数 / 面板数（新增 = 基线 + 1）
  const before = await page.evaluate(() => {
    const t = document.querySelector('#tabs-editable')!
    return {
      tabs: t.shadowRoot!.querySelectorAll('[role="tab"][data-value]').length,
      panels: t.querySelectorAll('oas-tab-panel').length,
    }
  })
  const r1 = await page.evaluate(() => {
    const t = document.querySelector('#tabs-editable')!
    const add = t.shadowRoot!.querySelector<HTMLElement>('.tab-add')!
    add.focus() // 模拟真实点击：先聚焦 + 按钮（键盘 Enter / 鼠标按下都会聚焦）
    add.click()
    // 排除 + 占位 tab（role=tab 但无 data-value，axe aria-required-children 需要它是 tab）
    const tabs = [...t.shadowRoot!.querySelectorAll('[role="tab"][data-value]')]
    const selected = tabs.find((b) => b.getAttribute('aria-selected') === 'true')!
    return {
      count: tabs.length,
      selectedText: selected.textContent ?? '',
      selectedTabIndex: selected.getAttribute('tabindex'),
      otherTabIndexes: tabs.filter((b) => b !== selected).map((b) => b.getAttribute('tabindex')),
      panelCount: t.querySelectorAll('oas-tab-panel').length,
      focusOnNew: t.shadowRoot!.activeElement === selected,
    }
  })
  expect(r1.count, '点击 + 新增一个标签（基线 + 1）').toBe(before.tabs + 1)
  expect(r1.panelCount, '面板数 = 标签数（宿主监听 oas-add 追加面板契约）').toBe(r1.count)
  expect(r1.selectedText).toContain('新标签')
  expect(r1.selectedTabIndex).toBe('0')
  expect(r1.otherTabIndexes.every((v) => v === '-1')).toBe(true)
  expect(r1.focusOnNew).toBe(true)

  // 关闭新增的激活标签 → 面板移除 + 切回第一个 + 焦点仍在标签栏
  const r2 = await page.evaluate(() => {
    const t = document.querySelector('#tabs-editable')!
    const key = t.getAttribute('active')!
    const tabs = [...t.shadowRoot!.querySelectorAll('[role="tab"][data-value]')]
    const idx = tabs.findIndex((b) => b.getAttribute('data-value') === key)
    const close = tabs[idx]!.querySelector<HTMLElement>('.tab-close')!
    close.focus // 模拟真实鼠标点击 ×（mousedown 聚焦可聚焦的关闭位）
    close.click()
    const after = [...t.shadowRoot!.querySelectorAll('[role="tab"][data-value]')]
    return {
      panelCount: t.querySelectorAll('oas-tab-panel').length,
      active: t.getAttribute('active'),
      firstSelected: after[0]?.getAttribute('aria-selected'),
      focusInTablist: !!after.find((b) => b === t.shadowRoot!.activeElement),
    }
  })
  expect(r2.panelCount).toBe(2)
  expect(r2.active).toBe('a')
  expect(r2.firstSelected).toBe('true')
  expect(r2.focusInTablist).toBe(true)
})

test('tabs 键盘方向键：焦点随 roving tabindex 移动、aria-selected 同步', async ({ page }) => {
  await page.goto('/components/tabs.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-tabs oas-tab-panel')
  const r = await page.evaluate(() => {
    const t = document.querySelector('oas-tabs')!
    const tablist = t.shadowRoot!.querySelector<HTMLElement>('[role="tablist"]')!
    const first = t.shadowRoot!.querySelector<HTMLElement>('[role="tab"]')!
    first.focus()
    tablist.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    const tabs = [...t.shadowRoot!.querySelectorAll('[role="tab"]')]
    return {
      active: t.getAttribute('active'),
      focusIndex: tabs.indexOf(t.shadowRoot!.activeElement as Element),
      selectedIndex: tabs.findIndex((b) => b.getAttribute('aria-selected') === 'true'),
      tabIndexes: tabs.map((b) => b.getAttribute('tabindex')),
    }
  })
  expect(r.active).toBe('b')
  expect(r.focusIndex).toBe(1)
  expect(r.selectedIndex).toBe(1)
  expect(r.tabIndexes).toEqual(['-1', '0', '-1'])
})

test('tabs 图标标签：icon 属性渲染 SVG，slot="icon" 自定义图标，均对读屏隐藏', async ({ page }) => {
  await page.goto('/components/tabs.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-tabs#tabs-icon oas-tab-panel')
  const r = await page.evaluate(() => {
    const t = document.querySelector('#tabs-icon')!
    const icons = [...t.shadowRoot!.querySelectorAll('.tab-icon')]
    return {
      svgCount: icons.filter((i) => i.querySelector('svg')).length,
      texts: icons.map((i) => i.textContent ?? ''),
      hidden: icons.every((i) => i.getAttribute('aria-hidden') === 'true'),
    }
  })
  expect(r.svgCount).toBe(3) // star / mail / search
  expect(r.texts.join('')).toContain('🚀')
  expect(r.hidden).toBe(true)
})

// —— steps P1 补缺：点状（progress-dot）+ 导航模式（navigation）——
// 曾现缺口：步骤只有序号圆点一种形态，无点状/导航形态；导航模式无内置上一步/下一步。
// 本次补 progress-dot（圆点 + 细连线 + 点击/键盘切换）与 navigation（箭头导航条 + 底部按钮）。

test('tabs 非激活项 hover 有视觉反馈（line 与 card 模式）', async ({ page }) => {
  // 集成反馈固化：曾 .tab 无 hover 规则，悬停毫无反馈（选中项 hover 设计不变，选非激活项断言）
  await page.goto('/components/tabs.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-tabs')
  const tab = page.locator('oas-tabs [role="tab"][aria-selected="false"]').first()
  const before = await tab.evaluate((el) => getComputedStyle(el).backgroundColor)
  await tab.hover()
  // hover 反馈生效的真实信号：背景已偏离静止值（即断言条件本身）
  await expect
    .poll(() => tab.evaluate((el) => getComputedStyle(el).backgroundColor), 'hover 后背景应变化')
    .not.toBe(before)
  const after = await tab.evaluate((el) => getComputedStyle(el).backgroundColor)
  expect(after, 'hover 后背景应变化').not.toBe(before)
})

test('tabs 溢出（滚动/更多）时标签不压缩换行——white-space nowrap + flex-shrink 0（防文字竖排）', async ({ page }) => {
  // 缺陷固化：more/滚动模式下 tab 曾被 flex 压缩致文字逐字竖排（应 nowrap + flex-shrink:0 保持宽度，
  // 溢出交给滚动箭头或「更多」下拉，而非挤压标签）
  await page.goto('/components/tabs.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-tabs')
  // 溢出滚动 demo 与 more demo 的标签都不该换行/压缩
  for (const sel of ['.demo-block oas-tabs:not([more])', '.demo-block oas-tabs[more]']) {
    const result = await page
      .locator(sel)
      .first()
      .evaluate((el) => {
        const tabs = [...(el.shadowRoot?.querySelectorAll('[role="tab"][data-value]') ?? [])]
        const t = tabs.find((x) => (x as HTMLElement).offsetWidth > 0)
        if (!t) return null
        const cs = getComputedStyle(t as HTMLElement)
        return { whiteSpace: cs.whiteSpace, flexShrink: cs.flexShrink }
      })
    if (result) {
      expect(result.whiteSpace, `${sel} 标签应 nowrap`).toBe('nowrap')
      expect(result.flexShrink, `${sel} 标签应不压缩`).toBe('0')
    }
  }
})

test('tabs editable 真实双击进入重命名编辑态（真实 dblclick，非 dispatchEvent）', async ({ page }) => {
  // 缺陷固化：真实双击前两次 click 触发 activate→update 重建 tablist，导致浏览器判定双击目标
  // 已变而不派发 dblclick，重命名永不进入编辑态。修复=activate 重复点击守卫 + dblclick 委托到
  // 稳定的 tablist 容器。此处用 Playwright 真实 dblclick 复现路径（dispatchEvent 无法暴露该 bug）。
  await page.goto('/components/tabs.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#tabs-rename')
  await page.locator('h2:has-text("可编辑重命名")').first().scrollIntoViewIfNeeded()
  const tabA = page.locator('#tabs-rename [role="tab"][data-value="a"]')
  await tabA.dblclick({ force: true })
  // 重命名编辑态就绪的真实信号：.tab-rename-input 出现
  await expect
    .poll(() =>
      page.evaluate(() => !!document.querySelector('#tabs-rename')!.shadowRoot!.querySelector('.tab-rename-input')),
    )
    .toBe(true)
  const hasInput = await page.evaluate(
    () => !!document.querySelector('#tabs-rename')!.shadowRoot!.querySelector('.tab-rename-input'),
  )
  expect(hasInput, '真实双击应进入重命名编辑态').toBe(true)
})

test('tabs editable 编辑态与非编辑态几何一致（编辑框贴合标签宽高，不晃动）', async ({ page }) => {
  // 缺陷固化：编辑框曾因 1px border + padding 比 label 高 1px，撑高 tab 致标签栏轻微晃动；
  // 修复=outline 替代 border（不占位）+ 宽高贴合原 label。此处断言切换前后 tab 高度不变。
  await page.goto('/components/tabs.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#tabs-rename')
  await page.locator('h2:has-text("可编辑重命名")').first().scrollIntoViewIfNeeded()
  const tabA = page.locator('#tabs-rename [role="tab"][data-value="a"]')
  const before = await tabA.evaluate((el) => {
    const label = el.querySelector('.tab-label')!.getBoundingClientRect()
    const tab = el.getBoundingClientRect()
    return { tabTop: tab.top, tabH: tab.height, labelTop: label.top, labelH: label.height }
  })
  await tabA.dblclick({ force: true })
  // 编辑态就绪的真实信号：.tab-rename-input 出现（几何量测前置条件）
  await expect
    .poll(() =>
      page.evaluate(() => !!document.querySelector('#tabs-rename')!.shadowRoot!.querySelector('.tab-rename-input')),
    )
    .toBe(true)
  const after = await tabA.evaluate((el) => {
    const input = el.querySelector('.tab-rename-input')!.getBoundingClientRect()
    const tab = el.getBoundingClientRect()
    return { tabTop: tab.top, tabH: tab.height, inputTop: input.top, inputH: input.height }
  })
  // 关系断言（引擎无关）：编辑态与静态态同高（不撑高），不锁定某一引擎的绝对高度值。
  // 容差理由：WebKit Linux 按整数取整行高/边框盒（本地 Chromium 实测 34.5，CI WebKit 35），
  // 「不撑高」的语义容得下 ≤1px 的取整差。原缺陷（border+padding 多占 1px）由下方更紧的
  // 「编辑框与原标签同高 ≤0.5px」断言继续兜住，不受本容差放宽影响。
  expect(Math.abs(after.tabH - before.tabH), '编辑态不应撑高 tab（±1px 引擎取整差）').toBeLessThanOrEqual(1)
  // 用 tab 内相对偏移比较（禁用视口绝对坐标）：进入编辑 input 聚焦时若 tab 处于视口下缘，
  // 浏览器会自动滚动把它带进视口（tab 整体位移几十像素），视口坐标跨滚动比较必然假失败
  const beforeOffset = before.labelTop - before.tabTop
  const afterOffset = after.inputTop - after.tabTop
  expect(Math.abs(afterOffset - beforeOffset), '编辑框与原标签在 tab 内纵向对齐').toBeLessThanOrEqual(0.5)
  expect(Math.abs(after.inputH - before.labelH), '编辑框与原标签同高').toBeLessThanOrEqual(0.5)
})

test('tabs 选中下划线与文字同主色且为 2px 细线（light/dark，无 border 叠加变粗）', async ({ page }) => {
  // 缺陷固化：①tablist overflow-x:auto 时 overflow-y 连带裁剪，tab border 溢出的激活下划线被裁
  // 导致 dark 下选中下划线丢失主色；②改 box-shadow 后与残留 border 占位叠加变粗。
  // 修复=纯 box-shadow inset 2px 主色（无 border 占位）。断言选中下划线颜色==选中文字颜色、且
  // border-bottom 无占位（宽度 0，粗细仅由 box-shadow 2px 决定）。
  await page.goto('/components/tabs.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-tabs')
  const probe = await page.evaluate(() => {
    const el = document.querySelector('.demo-block oas-tabs')!
    const sel = el.shadowRoot!.querySelector('[role="tab"][aria-selected="true"]') as HTMLElement
    const cs = getComputedStyle(sel)
    // ::after 伪元素承载激活下划线（独立 2px 盒子，渲染精确无 box-shadow 亚像素伪影）
    const after = getComputedStyle(sel, '::after')
    return {
      color: cs.color,
      borderBottomWidth: cs.borderBottomWidth,
      afterBg: after.backgroundColor,
      afterH: after.height,
    }
  })
  // 下划线颜色 == 文字颜色（同主色）；border 无占位（0）；::after 为 2px 均匀色带
  expect(probe.afterBg, '选中下划线（::after）应与文字同主色').toBe(probe.color)
  expect(probe.afterH, '下划线应为 2px').toBe('2px')
  expect(probe.borderBottomWidth, 'border 不应再占位').toBe('0px')
  // card 模式：激活用边框连通（border-bottom bg 色），::after 不叠加主色（否则变粗）
  const cardProbe = await page.evaluate(() => {
    const el = [...document.querySelectorAll('oas-tabs')].find((t) => t.classList.contains('oas-tabs--card'))
    if (!el) return null
    const sel = el.shadowRoot!.querySelector('[role="tab"][aria-selected="true"]') as HTMLElement
    return getComputedStyle(sel, '::after').backgroundColor
  })
  expect(
    cardProbe === null || cardProbe === 'rgba(0, 0, 0, 0)' || cardProbe === 'transparent',
    'card 模式激活 ::after 不应叠加主色（保持边框连通）',
  ).toBe(true)
})

test('tabs more 模式（通用机制）：tab 全渲染不隐藏 + more 下拉列视口外 tab + 点选平滑滚动到可见区', async ({
  page,
}) => {
  // 通用（滚动 + 视口外镜像下拉）：more 不再是 display:none 收缩，而是 tab 全部渲染 +
  // tablist 可滚动，more 下拉列出当前滚动视口之外的 tab 作快捷跳转，点选后平滑滚动到可见区。
  await page.goto('/components/tabs.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-tabs[more]')
  await page.locator('h2:has-text("更多收缩")').first().scrollIntoViewIfNeeded()
  // tab 全部渲染不隐藏（无 display 收缩）
  const noHidden = await page.evaluate(() => {
    const el = document.querySelector('oas-tabs[more]')!
    return [...el.shadowRoot!.querySelectorAll<HTMLElement>('[role="tab"][data-value]')].every(
      (t) => getComputedStyle(t).display !== 'none',
    )
  })
  expect(noHidden, 'more 模式 tab 应全部渲染不隐藏').toBe(true)
  // 打开 more 下拉，列出视口外 tab
  await page.evaluate(() => {
    document.querySelector('oas-tabs[more]')!.shadowRoot!.querySelector<HTMLElement>('.more-btn')!.click()
  })
  // 下拉渲染完成的真实信号：.more-item 已列出（即断言条件本身）
  await expect
    .poll(() =>
      page.evaluate(
        () => (document.querySelector('oas-tabs[more]')!.shadowRoot!.querySelectorAll('.more-item').length ?? 0) > 0,
      ),
    )
    .toBe(true)
  const more = await page.evaluate(() => {
    const el = document.querySelector('oas-tabs[more]')!
    const root = el.shadowRoot!
    const tablist = root.querySelector('.tablist') as HTMLElement
    const listRect = tablist.getBoundingClientRect()
    const viewLeft = listRect.left
    const viewRight = listRect.left + tablist.clientWidth
    const tabs = [...root.querySelectorAll<HTMLElement>('[role="tab"][data-value]')]
    const valueOf = (t: HTMLElement) => t.getAttribute('data-value')
    // 「视口外集合」由组件标记 data-offview 承载；此处再与真实几何交叉自证：
    //  - 被标记的 tab 必须贴到/越过可视区某一边（±2px 边界带吸收亚像素与整数取整）；
    //  - 未标记的 tab 必须完整落在可视区内（同 ±2px 容差）。
    // 不锁固定条数——「塞得下几个 tab」由字体宽度决定（CI 与本地不同，计数本身就是 OS 依变量）。
    const geometryMismatch = tabs
      .filter((t) => {
        const r = t.getBoundingClientRect()
        const clipped = r.left < viewLeft + 2 || r.right > viewRight - 2
        const inside = r.left >= viewLeft - 2 && r.right <= viewRight + 2
        return t.hasAttribute('data-offview') ? !clipped : !inside
      })
      .map(valueOf)
    const marked = tabs.filter((t) => t.hasAttribute('data-offview')).map(valueOf)
    const items = [...root.querySelectorAll<HTMLElement>('.more-item')].map((i) => i.getAttribute('data-value'))
    return { total: tabs.length, marked, items, geometryMismatch }
  })
  expect(more.marked.length, '溢出场景必有视口外 tab（下拉非空的前提）').toBeGreaterThanOrEqual(1)
  expect(more.marked.length, '视口外 tab 数应少于总数（否则不是滚动溢出场景）').toBeLessThan(more.total)
  expect(more.items, 'more 下拉项应与「视口外 tab 集合」精确一致（含顺序）').toEqual(more.marked)
  expect(more.geometryMismatch, '视口外标记应与真实几何一致（边界带 ±2px 容差）').toEqual([])
  // 点选最后一个视口外项 → 平滑滚动到可见 + 激活
  const scrollBefore = await page.evaluate(
    () => document.querySelector('oas-tabs[more]')!.shadowRoot!.querySelector('.tablist')!.scrollLeft,
  )
  await page.evaluate(() => {
    const items = [...document.querySelector('oas-tabs[more]')!.shadowRoot!.querySelectorAll<HTMLElement>('.more-item')]
    items[items.length - 1]?.click()
  })
  // 轮询直至滚动真正越过起点（终态条件即断言目标本身）——不采「连续两次一致」
  // 作为稳定信号：滚动首帧前连续两个 0 会误判稳定（webkit 满负荷实发 scrollLeft 恒 0 假稳定）
  await expect
    .poll(
      async () =>
        page.evaluate(
          () => document.querySelector('oas-tabs[more]')!.shadowRoot!.querySelector('.tablist')!.scrollLeft,
        ),
      { timeout: 15000 },
    )
    .toBeGreaterThan(scrollBefore)
  const result = await page.evaluate(() => {
    const el = document.querySelector('oas-tabs[more]')!
    return {
      active: el.getAttribute('active'),
    }
  })
  expect(result.active, '点选后应激活').toBe('t12')
})

// —— 需求回归：oas-tab-contextmenu（宿主自建右键菜单的原生通道，2026-09-26 下游登记）——
// 右键标签派发可取消事件 { value, index, clientX, clientY, originalEvent }；宿主 preventDefault
// 时内建菜单（context-menu 属性）与浏览器默认菜单全抑止；空白处右键不派发；键盘 Menu/Shift+F10 走按钮中心。
test('tabs oas-tab-contextmenu：右键标签派发 detail 正确 + preventDefault 抑止内建菜单 + 空白不派发 + 键盘路径', async ({
  page,
}) => {
  await page.goto('/components/tabs.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => document.getElementById('tabs-contextmenu')?.shadowRoot != null, undefined, {
    timeout: 15000,
  })
  const r1 = await page.evaluate(() => {
    const el = document.getElementById('tabs-contextmenu')!
    const tab = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="c"]')!
    let detail: Record<string, unknown> | null = null
    el.addEventListener('oas-tab-contextmenu', (e) => (detail = (e as CustomEvent).detail))
    const rect = tab.getBoundingClientRect()
    tab.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: rect.left + 8, clientY: rect.top + 4 }),
    )
    const menu = el.shadowRoot!.querySelector<HTMLElement>('.ctx-menu')
    return {
      detail: detail as {
        value?: string
        index?: number
        clientX?: number
        clientY?: number
        originalEvent?: unknown
      } | null,
      builtinOpened: menu ? !menu.hidden : null,
    }
  })
  expect(r1.detail!.value, 'detail.value = 被右键标签 value').toBe('c')
  expect(r1.detail!.index, 'detail.index = 标签序号').toBe(2)
  expect(typeof r1.detail!.clientX, '坐标透传').toBe('number')
  expect((r1.detail!.originalEvent as { isTrusted: boolean }).isTrusted, 'detail 携带原生事件（测试内合成事件）').toBe(
    false,
  )
  expect(r1.builtinOpened, '不拦截时内建菜单照常打开').toBe(true)

  // 宿主 preventDefault → 内建菜单抑止
  const r2 = await page.evaluate(() => {
    document.body.click() // 先关掉可能打开的内建菜单
    const el = document.getElementById('tabs-contextmenu')!
    el.addEventListener('oas-tab-contextmenu', (e) => (e as CustomEvent).preventDefault(), { once: true })
    const tab = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="b"]')!
    tab.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 100 }))
    const menu = el.shadowRoot!.querySelector<HTMLElement>('.ctx-menu')
    return { builtinOpened: menu ? !menu.hidden : false }
  })
  expect(r2.builtinOpened, '宿主 preventDefault 后内建菜单不应打开').toBe(false)

  // 空白处右键不派发 + 键盘路径
  const r3 = await page.evaluate(() => {
    const el = document.getElementById('tabs-contextmenu')!
    let fired = 0
    el.addEventListener('oas-tab-contextmenu', () => fired++)
    el.shadowRoot!.querySelector('.tablist')!.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, clientX: 5, clientY: 5 }),
    )
    const empty = fired
    let kbDetail: Record<string, unknown> | null = null
    el.addEventListener('oas-tab-contextmenu', (e) => (kbDetail = (e as CustomEvent).detail))
    const tab = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="d"]')!
    tab.focus()
    tab.dispatchEvent(new KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true }))
    return { empty, kb: kbDetail as { value?: string; index?: number } | null }
  })
  expect(r3.empty, '空白处右键不派发').toBe(0)
  expect(r3.kb?.value, '键盘 ContextMenu 键派发（value=d）').toBe('d')
  expect(r3.kb?.index, '键盘 ContextMenu 键派发（index=3）').toBe(3)
})

// —— 需求回归：oas-tab-panel title 悬停提示透传（吸收 pattern，下游 oas-md-ka syncTabTitles 内部约定问题）——
// panel 写 title → 透传 shadow tab 按钮（原生 hover tooltip）+ panel 宿主吸收移除（防 panel 内容区
// 出现原生 tooltip）；改写 title 后按钮跟随更新并再次吸收。
test('tabs title 透传：panel title 进按钮（原生 tooltip）+ panel 吸收 + 改写更新', async ({ page }) => {
  await page.goto('/components/tabs.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => document.getElementById('tabs-contextmenu')?.shadowRoot != null, undefined, {
    timeout: 15000,
  })
  const r = await page.evaluate(async () => {
    const el = document.getElementById('tabs-contextmenu')!
    const btnA = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="a"]')!
    const panelA = el.querySelector<HTMLElement>('oas-tab-panel[value="a"]')!
    const first = {
      btnTitle: btnA.getAttribute('title'),
      panelAbsorbed: !panelA.hasAttribute('title'),
    }
    // 宿主改写 title → 触发 update → 按钮跟随 + 再次吸收（重新查询：tablist 重建会替换旧节点）
    panelA.setAttribute('title', '改写后的提示')
    el.setAttribute('size', 'small')
    await new Promise((res) => setTimeout(res, 50))
    const btnNew = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="a"]')!
    return { ...first, btnTitleNew: btnNew.getAttribute('title'), panelAbsorbedAfter: !panelA.hasAttribute('title') }
  })
  expect(r.btnTitle, '按钮 title = panel title 文本（原生 hover tooltip）').toBe('仪表盘：全链路监控与告警总览')
  expect(r.panelAbsorbed, 'panel 宿主 title 被吸收移除').toBe(true)
  expect(r.btnTitleNew, '改写后按钮 title 更新').toBe('改写后的提示')
  expect(r.panelAbsorbedAfter, '改写后的 title 再次被吸收').toBe(true)
})

test('tabs actions 插槽：操作区固定于滚动区外（nav 内、tablist 兄弟），点击有可见反馈', async ({ page }) => {
  await page.goto('/components/tabs.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-tabs#tabs-actions')
  const r1 = await page.evaluate(() => {
    const t = document.querySelector('oas-tabs#tabs-actions')!
    const box = t.shadowRoot!.querySelector<HTMLElement>('.tabs-actions')!
    const slot = box.querySelector('slot')!
    return {
      hidden: box.hasAttribute('hidden'),
      inNav: box.parentElement!.classList.contains('nav'),
      notInTablist: box.closest('.tablist') === null,
      assigned: slot.assignedElements().length,
      refreshed: t.getAttribute('data-refreshed'),
    }
  })
  expect(r1.hidden).toBe(false)
  expect(r1.inNav).toBe(true)
  expect(r1.notInTablist).toBe(true)
  expect(r1.assigned).toBe(1)
  expect(r1.refreshed).toBeNull()
  // 点击操作区按钮：可见反馈（宿主写回 data-refreshed）
  await page.locator('#tabs-actions-refresh').click()
  const r2 = await page.evaluate(() => document.querySelector('oas-tabs#tabs-actions')!.getAttribute('data-refreshed'))
  expect(r2).toBe('1')
})

// ===== 能力缺口 P2：tabindex 透传（标签钮） =====

test('tabs tabindex 透传：Vue demo 下属性存活、全部标签钮写同值、宿主保留在场', async ({ page }) => {
  await page.goto('/components/tabs.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-tabs[tabindex="-1"]')
  await page.locator('oas-tabs[tabindex="-1"]').scrollIntoViewIfNeeded()
  const r = await page.evaluate(() => {
    const el = document.querySelector('oas-tabs[tabindex="-1"]')!
    const tabs = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[role="tab"][data-value]')]
    return {
      attrSurvived: el.getAttribute('tabindex'),
      allMinus1: tabs.length > 0 && tabs.every((t) => t.getAttribute('tabindex') === '-1'),
      hostKeepsAttr: el.hasAttribute('tabindex'),
    }
  })
  expect(r.attrSurvived, 'tabindex 被 Vue 剥离').toBe('-1')
  expect(r.allMinus1, '标签钮未全部透传 tabindex=-1').toBe(true)
  expect(r.hostKeepsAttr, '透传为非吸收语义：宿主属性应保留在场（移除即恢复 roving）').toBe(true)
})

// items 是 observedAttributes，但此前只按 value 序列判断是否重建：同 value 改 label/badge/icon 时
// attribute 已更新、可视标签仍是旧文案（语言切换实锤）。回归：属性变更必须实时重建可视标签。
test('tabs items attribute 变更（value 不变、label/徽标变）→ 可视标签实时重建且 active 保持', async ({ page }) => {
  await page.goto('/components/tabs.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => !!customElements.get('oas-tabs'))
  const r = await page.evaluate(async () => {
    const el = document.createElement('oas-tabs')
    el.setAttribute(
      'items',
      JSON.stringify([
        { label: '仪表盘', value: 'dash' },
        { label: '设置', value: 'settings', badge: '3' },
      ]),
    )
    el.setAttribute('active', 'dash')
    document.body.appendChild(el)
    const frame = () => new Promise((res) => requestAnimationFrame(() => res(null)))
    await frame()
    const labels = (): Array<string | null> =>
      [...el.shadowRoot!.querySelectorAll('.tab-label')].map((n) => n.textContent)
    const badge = (): string | null =>
      el.shadowRoot!.querySelector('[role="tab"][data-value="settings"] .tab-badge')?.textContent ?? null
    const before = { labels: labels(), badge: badge() }
    el.setAttribute(
      'items',
      JSON.stringify([
        { label: 'Dashboard', value: 'dash' },
        { label: 'Settings', value: 'settings', badge: '9' },
      ]),
    )
    await frame()
    const after = { labels: labels(), badge: badge() }
    const active = el.shadowRoot!.querySelector('[role="tab"][data-value="dash"]')!.getAttribute('aria-selected')
    const attr = el.getAttribute('items') ?? ''
    el.remove()
    return { before, after, active, attr }
  })
  expect(r.before.labels).toEqual(['仪表盘', '设置'])
  expect(r.before.badge).toBe('3')
  expect(r.after.labels, '同 value 改 label 后可视标签必须更新').toEqual(['Dashboard', 'Settings'])
  expect(r.after.badge, '徽标随 items 重建').toBe('9')
  expect(r.active, 'active 按 value 保持').toBe('true')
  expect(r.attr).toContain('Dashboard')
})

// ===== 反馈 #2：trigger="hover" 悬停抢焦点 =====
// 曾现缺陷：activate() 末尾无条件 focus 新标签 → 鼠标悬停（无点击）把键盘用户焦点从
// 当前控件抢到被悬停的标签上。
test('tabs trigger="hover"：悬停切换标签但不抢焦点', async ({ page }) => {
  await page.goto('/components/tabs.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => !!customElements.get('oas-tabs'))
  await page.evaluate(() => {
    document.getElementById('e2e-tabs-hover')?.remove()
    const el = document.createElement('oas-tabs')
    el.id = 'e2e-tabs-hover'
    el.setAttribute('trigger', 'hover')
    // 固定到视口内并置顶：文档站固定侧栏/目录会拦截 body 末尾元素的指针事件
    el.style.cssText = 'position: fixed; top: 140px; left: 50%; transform: translateX(-50%); z-index: 2147483000'
    el.innerHTML = `
      <oas-tab-panel label="A" value="a"><p>内容 A</p></oas-tab-panel>
      <oas-tab-panel label="B" value="b"><p>内容 B</p></oas-tab-panel>
    `
    document.body.appendChild(el)
  })
  const host = page.locator('#e2e-tabs-hover')
  await host.locator('[role="tab"][data-value="a"]').focus()
  await host.locator('[role="tab"][data-value="b"]').hover()
  await page.waitForFunction(() => document.querySelector('oas-tabs#e2e-tabs-hover')?.getAttribute('active') === 'b')
  const r = await page.evaluate(() => {
    const el = document.querySelector('oas-tabs#e2e-tabs-hover')! as HTMLElement & { shadowRoot: ShadowRoot }
    const active = el.shadowRoot.activeElement as HTMLElement | null
    return { active: el.getAttribute('active'), focusedValue: active?.getAttribute('data-value') ?? null }
  })
  expect(r.active, '悬停应切换 active').toBe('b')
  expect(r.focusedValue, '悬停通道不得把焦点抢到新标签').toBe('a')
})

// ===== 反馈 #8：tab ↔ tab-panel 语义链（aria-controls / role=tabpanel / aria-labelledby） =====
test('tabs 语义链：tab aria-controls ↔ panel role=tabpanel/aria-labelledby，axe 无违规', async ({ page }) => {
  await page.goto('/components/tabs.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => !!customElements.get('oas-tabs'))
  await page.evaluate(() => {
    document.getElementById('e2e-tabs-a11y')?.remove()
    const el = document.createElement('oas-tabs')
    el.id = 'e2e-tabs-a11y'
    el.style.cssText = 'position: fixed; top: 140px; left: 50%; transform: translateX(-50%); z-index: 2147483000'
    el.innerHTML = `
      <oas-tab-panel label="概览" value="overview"><p>概览内容</p></oas-tab-panel>
      <oas-tab-panel label="设置" value="settings"><p>设置内容</p></oas-tab-panel>
    `
    el.setAttribute('active', 'overview')
    document.body.appendChild(el)
  })
  await page.waitForFunction(() => {
    const el = document.querySelector('oas-tabs#e2e-tabs-a11y')
    return !!el?.shadowRoot?.querySelector('[role="tab"][data-value="overview"]')
  })

  const r = await page.evaluate(() => {
    const el = document.querySelector('oas-tabs#e2e-tabs-a11y')! as HTMLElement & { shadowRoot: ShadowRoot }
    const tab = el.shadowRoot.querySelector('[role="tab"][data-value="overview"]') as HTMLElement
    const region = el.shadowRoot.querySelector('.panel') as HTMLElement
    const hostPanels = [...el.querySelectorAll('oas-tab-panel')]
    return {
      tabId: tab.id,
      controls: tab.getAttribute('aria-controls'),
      regionId: region.id,
      role: region.getAttribute('role'),
      labelledby: region.getAttribute('aria-labelledby'),
      tabindex: region.getAttribute('tabindex'),
      hostPanels,
      hostPanelCount: hostPanels.length,
      hostPanelRoles: hostPanels.map((p) => p.getAttribute('role')),
      allControls: [...el.shadowRoot.querySelectorAll<HTMLElement>('[role="tab"]')].map((t) =>
        t.getAttribute('aria-controls'),
      ),
    }
  })
  expect(r.tabId, 'tab 必须有稳定 id').not.toBe('')
  expect(r.regionId, 'tabpanel 区域必须有稳定 id').not.toBe('')
  expect(r.controls, 'tab aria-controls 指向同 shadow 根内的 tabpanel 区域').toBe(r.regionId)
  expect(r.role).toBe('tabpanel')
  expect(r.labelledby, 'tabpanel 区域名称指向当前激活 tab').toBe(r.tabId)
  expect(r.tabindex, 'tabpanel 区域可聚焦进入正文').toBe('0')
  expect(r.hostPanelCount).toBe(2)
  expect(
    r.hostPanelRoles.every((role) => role === null),
    '数据载体不重复写 tabpanel 角色',
  ).toBe(true)
  expect(
    r.allControls.every((v) => v === r.regionId),
    '每个 tab 都指向同一 tabpanel 区域（同根 IDREF）',
  ).toBe(true)

  const a11y = await new AxeBuilder({ page })
    .include('#e2e-tabs-a11y')
    // 本用例聚焦标签↔面板语义链；对比度由主题/视觉专项覆盖，且元素覆盖在文档页面上
    // 背景色随主题变化会引入与语义无关的 color-contrast 噪声
    .disableRules(['color-contrast'])
    .analyze()
  expect(
    a11y.violations.map((v) => `${v.id}: ${v.nodes.length}`),
    '语义链不应引入 axe 违规（IDREF 全部在同 shadow 根内解析）',
  ).toEqual([])
})

// ===== 宿主可访问名转发：aria-label → 内部 tablist =====
// 内部 tablist 无可见名称来源，不转发则读屏只播报「标签栏」，同页多组 tabs 无法区分。
test('tabs 宿主 aria-label 转发到内部 tablist、运行时更新生效、axe 无违规', async ({ page }) => {
  await page.goto('/components/tabs.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => !!customElements.get('oas-tabs'))
  await page.evaluate(() => {
    document.getElementById('e2e-tabs-name')?.remove()
    const el = document.createElement('oas-tabs')
    el.id = 'e2e-tabs-name'
    el.setAttribute('aria-label', '账户页标签')
    el.style.cssText = 'position: fixed; top: 140px; left: 50%; transform: translateX(-50%); z-index: 2147483000'
    el.innerHTML = `
      <oas-tab-panel label="概览" value="overview"><p>概览内容</p></oas-tab-panel>
      <oas-tab-panel label="设置" value="settings"><p>设置内容</p></oas-tab-panel>
    `
    el.setAttribute('active', 'overview')
    document.body.appendChild(el)
  })
  await page.waitForFunction(() => {
    const el = document.querySelector('oas-tabs#e2e-tabs-name')
    return !!el?.shadowRoot?.querySelector('[role="tablist"][aria-label]')
  })

  const r = await page.evaluate(() => {
    const el = document.querySelector('oas-tabs#e2e-tabs-name')! as HTMLElement & { shadowRoot: ShadowRoot }
    const tablist = el.shadowRoot.querySelector('[role="tablist"]') as HTMLElement
    const region = el.shadowRoot.querySelector('[role="tabpanel"]') as HTMLElement
    const tab = el.shadowRoot.querySelector('[role="tab"][data-value="overview"]') as HTMLElement
    return {
      inner: tablist.getAttribute('aria-label'),
      host: el.getAttribute('aria-label'),
      controls: tab.getAttribute('aria-controls'),
      labelledby: region.getAttribute('aria-labelledby'),
      tabId: tab.id,
      regionId: region.id,
    }
  })
  expect(r.inner, '宿主 aria-label 应转发到内部 tablist').toBe('账户页标签')
  expect(r.host, '宿主属性保留（Vue 等宿主框架下不剥离）').toBe('账户页标签')
  expect(r.controls, '语义链不受命名转发影响（aria-controls）').toBe(r.regionId)
  expect(r.labelledby, '语义链不受命名转发影响（aria-labelledby）').toBe(r.tabId)

  const updated = await page.evaluate(() => {
    const el = document.querySelector('oas-tabs#e2e-tabs-name')! as HTMLElement & { shadowRoot: ShadowRoot }
    el.setAttribute('aria-label', '设置页标签')
    return (el.shadowRoot.querySelector('[role="tablist"]') as HTMLElement).getAttribute('aria-label')
  })
  expect(updated, '运行时更新 aria-label 即时转发').toBe('设置页标签')

  const a11y = await new AxeBuilder({ page })
    .include('#e2e-tabs-name')
    // 与上方语义链用例同口径：对比度由主题/视觉专项覆盖
    .disableRules(['color-contrast'])
    .analyze()
  expect(
    a11y.violations.map((v) => `${v.id}: ${v.nodes.length}`),
    '宿主命名转发不应引入 axe 违规',
  ).toEqual([])
})

// —— 触屏打开手势免疫的桌面回归：鼠标右键（pointerType=mouse）行为不变 ——
// 触屏长按会在手指未抬起时派发 contextmenu，同一次抬手不得收起刚打开的菜单（单测锁）；
// 桌面鼠标右键没有 pointerup 桥接（pointerType=mouse 已过滤），抬手不收起、左键外点照常收起。
test('tabs 右键菜单：鼠标抬手不收起菜单，左键外点才收起（触屏免疫不影响桌面）', async ({ page }) => {
  await page.goto('/components/tabs.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => document.getElementById('tabs-contextmenu')?.shadowRoot != null, undefined, {
    timeout: 15000,
  })
  const r = await page.evaluate(() => {
    const el = document.getElementById('tabs-contextmenu')!
    const tab = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="b"]')!
    tab.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true, pointerType: 'mouse' }))
    tab.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 320, clientY: 120 }))
    const menu = el.shadowRoot!.querySelector<HTMLElement>('.ctx-menu')!
    const opened = !menu.hidden
    // 同一次鼠标手势抬手：pointerup(mouse) 被外点桥接过滤，菜单保持
    tab.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true, pointerType: 'mouse' }))
    const afterPointerUp = !menu.hidden
    // 左键点外部 → 收起
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    return { opened, afterPointerUp, closedByClick: menu.hidden }
  })
  expect(r.opened, '鼠标右键打开菜单').toBe(true)
  expect(r.afterPointerUp, '鼠标抬手不收起（桌面语义不变）').toBe(true)
  expect(r.closedByClick, '左键外点收起').toBe(true)
})

// ===== 原位复用：切换激活不销毁重建标签钮（WAI-ARIA APG） =====
// 曾现缺陷：update() 每次先 tablist.innerHTML='' 再整排重建 [role=tab] 按钮——点击切换后旧按钮
// isConnected===false，破坏焦点连续性、读屏重复播报整个 tablist、重置 CSS 过渡并增加布局/GC 开销。
// 修复=结构未变时复用节点、原位同步 aria-selected / tabindex。此处用 ElementHandle 持有切换前的
// 真实节点，贯穿真实鼠标点击 + 真实键盘方向键全程断言同一引用保持连接。
test('tabs 切换原位复用：真实点击/键盘切换后按钮节点保持连接，焦点连续、高亮与面板显隐正确', async ({ page }) => {
  await page.goto('/components/tabs.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => !!customElements.get('oas-tabs'))
  await page.evaluate(() => {
    document.getElementById('e2e-tabs-reuse')?.remove()
    const el = document.createElement('oas-tabs')
    el.id = 'e2e-tabs-reuse'
    el.style.cssText = 'position: fixed; top: 140px; left: 50%; transform: translateX(-50%); z-index: 2147483000'
    el.innerHTML = `
      <oas-tab-panel label="甲" value="a"><p>内容甲</p></oas-tab-panel>
      <oas-tab-panel label="乙" value="b"><p>内容乙</p></oas-tab-panel>
      <oas-tab-panel label="丙" value="c"><p>内容丙</p></oas-tab-panel>
    `
    document.body.appendChild(el)
  })
  await page.waitForFunction(() => {
    const el = document.querySelector('oas-tabs#e2e-tabs-reuse')
    return !!el?.shadowRoot?.querySelector('[role="tab"][data-value="c"]')
  })

  // ElementHandle 持有切换前节点：真实鼠标点击前后同一引用（evaluate 非空解引用 + 值断言双重校验）
  const tabB = await page.locator('#e2e-tabs-reuse [role="tab"][data-value="b"]').elementHandle()
  await expect(tabB!.evaluate((el) => el.getAttribute('data-value'))).resolves.toBe('b')
  await tabB!.click()
  await page.waitForFunction(() => document.querySelector('oas-tabs#e2e-tabs-reuse')?.getAttribute('active') === 'b')
  const afterClick = await tabB!.evaluate((el) => ({
    connected: el.isConnected,
    selected: el.getAttribute('aria-selected'),
    tabindex: el.getAttribute('tabindex'),
  }))
  expect(afterClick.connected, '真实点击切换后节点必须保持连接（不销毁重建）').toBe(true)
  expect(afterClick.selected, '同一节点 aria-selected 原位更新').toBe('true')
  expect(afterClick.tabindex, 'roving tabindex 原位同步').toBe('0')

  // 视觉高亮与面板显隐在同一（复用）节点上生效
  const visual = await tabB!.evaluate((el) => {
    const cs = getComputedStyle(el)
    const indicator = getComputedStyle(el, '::after').backgroundColor
    const root = el.getRootNode() as ShadowRoot
    const otherColors = [...root.querySelectorAll<HTMLElement>('[role="tab"][data-value]')]
      .filter((t) => t !== el)
      .map((t) => getComputedStyle(t).color)
    return { color: cs.color, indicator, otherColors }
  })
  expect(visual.indicator, '激活下划线（::after）应着色').not.toBe('rgba(0, 0, 0, 0)')
  expect(
    visual.otherColors.length > 0 && visual.otherColors.every((c) => c !== visual.color),
    '选中项文字色应区别于未选中项（高亮落在复用节点上）',
  ).toBe(true)
  const panels = await page.evaluate(() =>
    [...document.querySelector('oas-tabs#e2e-tabs-reuse')!.querySelectorAll<HTMLElement>('oas-tab-panel')].map(
      (p) => p.hidden,
    ),
  )
  expect(panels, '面板显隐跟随激活项').toEqual([true, false, true])

  // 真实键盘方向键连续切换：焦点连续不丢，tabB 句柄贯穿全程保持连接
  await tabB!.focus()
  await page.keyboard.press('ArrowRight')
  await page.waitForFunction(() => document.querySelector('oas-tabs#e2e-tabs-reuse')?.getAttribute('active') === 'c')
  await page.keyboard.press('ArrowRight')
  await page.waitForFunction(() => document.querySelector('oas-tabs#e2e-tabs-reuse')?.getAttribute('active') === 'a')
  const focusChain = await page.evaluate(() => {
    const el = document.querySelector('oas-tabs#e2e-tabs-reuse')! as HTMLElement & { shadowRoot: ShadowRoot }
    const focused = el.shadowRoot.activeElement as HTMLElement | null
    return {
      connected: !!focused && focused.isConnected,
      value: focused?.getAttribute('data-value') ?? null,
      selected: focused?.getAttribute('aria-selected') ?? null,
      tabindex: focused?.getAttribute('tabindex') ?? null,
    }
  })
  expect(focusChain.connected, '连续方向键后焦点仍在标签栏且节点连接').toBe(true)
  expect(focusChain.value).toBe('a')
  expect(focusChain.selected).toBe('true')
  expect(focusChain.tabindex, '焦点所在项 roving tabindex=0').toBe('0')
  const finalB = await tabB!.evaluate((el) => ({
    connected: el.isConnected,
    selected: el.getAttribute('aria-selected'),
  }))
  expect(finalB.connected, '全程结束后 tabB 句柄仍连接').toBe(true)
  expect(finalB.selected, 'tabB 已原位取消选中').toBe('false')
})

// ===== 反馈补强：trigger="hover" 悬停切换不抢输入框焦点 + 节点保持连接 =====
// 与上方「悬停不抢标签焦点」用例互补：验证键盘焦点在外部输入框时，悬停切换既不抢焦点、
// 也不销毁重建按钮（原位复用）。既有用例保留不删，本条为对齐补强。
test('tabs trigger="hover"：悬停切换不抢输入框焦点且节点保持连接（原位复用）', async ({ page }) => {
  await page.goto('/components/tabs.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => !!customElements.get('oas-tabs'))
  await page.evaluate(() => {
    document.getElementById('e2e-tabs-hover-input')?.remove()
    const wrap = document.createElement('div')
    wrap.id = 'e2e-tabs-hover-input'
    wrap.style.cssText = 'position: fixed; top: 140px; left: 50%; transform: translateX(-50%); z-index: 2147483000'
    const el = document.createElement('oas-tabs')
    el.setAttribute('trigger', 'hover')
    el.innerHTML = `
      <oas-tab-panel label="A" value="a"><p>内容 A</p></oas-tab-panel>
      <oas-tab-panel label="B" value="b"><p>内容 B</p></oas-tab-panel>
    `
    const input = document.createElement('input')
    input.id = 'e2e-tabs-hover-input-field'
    wrap.append(el, input)
    document.body.appendChild(wrap)
  })
  const wrap = page.locator('#e2e-tabs-hover-input')
  // 直接子选择器限定 light DOM 输入框（`input` 会穿透 open shadow 命中组件内 .more-search）
  await wrap.locator('> input').focus()
  await wrap.locator('[role="tab"][data-value="b"]').hover()
  await page.waitForFunction(
    () => document.querySelector('#e2e-tabs-hover-input oas-tabs')?.getAttribute('active') === 'b',
  )
  const r = await page.evaluate(() => {
    const el = document.querySelector('#e2e-tabs-hover-input oas-tabs')! as HTMLElement & { shadowRoot: ShadowRoot }
    const tabB = el.shadowRoot.querySelector('[role="tab"][data-value="b"]') as HTMLElement
    return {
      active: el.getAttribute('active'),
      inputFocused: document.activeElement === document.getElementById('e2e-tabs-hover-input-field'),
      tabBConnected: tabB?.isConnected ?? false,
      tabBSelected: tabB?.getAttribute('aria-selected') ?? null,
    }
  })
  expect(r.active, '悬停应切换 active').toBe('b')
  expect(r.inputFocused, '悬停切换不得抢走输入框焦点').toBe(true)
  expect(r.tabBConnected, '悬停切换后节点保持连接（不销毁重建）').toBe(true)
  expect(r.tabBSelected, '同一节点 aria-selected 原位更新').toBe('true')
})
