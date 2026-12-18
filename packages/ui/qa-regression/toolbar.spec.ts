// 复核回归：toolbar——历史缺陷固化断言。

import { test, expect } from '@playwright/test'
import { up } from './helpers'

test('toolbar 窄容器子项防收缩：项保持固有宽度、溢出触发「···」、弹层镜像项为 menuitemcheckbox', async ({ page }) => {
  await page.goto('/components/toolbar.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#tb-overflow')
  const r = await page.evaluate(async () => {
    const host = document.querySelector('#tb-overflow')!
    host.scrollIntoView({ block: 'center' })
    await new Promise((res) => setTimeout(res, 500))
    const more = host.shadowRoot!.querySelector<HTMLElement>('.more')
    const kids = [...host.children].filter((k) => !k.hasAttribute('data-collapsed'))
    const collapsed = [...host.children].filter((k) => k.hasAttribute('data-collapsed'))
    // 几何口径：被收纳的项不占位（offsetWidth = 0），且仍展示的项不越过宿主 padding box 右缘
    const hidden = [...host.children].filter((k) => (k as HTMLElement).offsetWidth === 0)
    const hostRect = host.getBoundingClientRect()
    const boxRight = hostRect.left + host.clientLeft + host.clientWidth
    const overflowing = kids.filter((k) => k.getBoundingClientRect().right > boxRight + 1)
    // 注：不能用 host.scrollWidth > clientWidth——「···」弹层打开后绝对定位面板会撑大 scrollWidth
    const noOverflow = overflowing.length === 0
    // 至少一个文本按钮未被压扁（宽度 > 按钮内容合理下限）
    const textBtn = kids.find((k) => (k.textContent || '').trim().length >= 2)
    const minW = textBtn ? textBtn.getBoundingClientRect().width : 0
    let panelRoles: string[] = []
    if (more && !more.hidden) {
      more.click()
      await new Promise((res) => setTimeout(res, 400))
      const panel = host.shadowRoot!.querySelector<HTMLElement>('.more-panel')
      if (panel && !panel.hidden) {
        panelRoles = [...panel.querySelectorAll('[role]')].map((n) => n.getAttribute('role') || '')
      }
    }
    return {
      moreVisible: !!more && !more.hidden,
      total: host.children.length,
      collapsedCount: collapsed.length,
      hiddenCount: hidden.length,
      noOverflow,
      minW: minW | 0,
      panelRoles,
    }
  })
  expect(r.moreVisible, '「···」收纳项应可见').toBe(true)
  // 收纳数不写死（字体度量只影响收纳几个）：不变量是「标了收纳的项都不占位 + 仍展示的项不溢出」，
  // 且弹层镜像项数等于收纳项数（曾现缺陷：收纳判定与渲染不一致 → 项被裁但无「···」）。
  expect(r.collapsedCount, 'collapsedCount = 未占位的子项数（收纳标记与几何一致）').toBe(r.hiddenCount)
  expect(r.noOverflow, '宿主内容区无横向溢出（该收纳的项都被收纳）').toBe(true)
  expect(r.collapsedCount, '应有被收纳项').toBeGreaterThanOrEqual(1)
  expect(r.minW, '未收纳按钮不应被压扁（两字中文按钮固有宽约 24px+，压扁态为 ~13px）').toBeGreaterThan(24)
  expect(r.panelRoles.length, '弹层镜像项数 = 收纳项数').toBe(r.collapsedCount)
  for (const role of r.panelRoles) {
    expect(['menuitem', 'menuitemcheckbox'], '镜像项角色应为 menuitem/menuitemcheckbox').toContain(role)
  }
})

// 移动端专项：coarse pointer 下「···」收纳钮与镜像行最小高度 ≥44px（触控目标抬升）
test('toolbar 移动端：coarse 下「···」钮与镜像行最小高度 ≥44px（--oas-touch-target-min）', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true })
  const page = await ctx.newPage()
  try {
    await page.goto('/components/toolbar.html', { waitUntil: 'domcontentloaded' })
    await up(page, '#tb-overflow')
    const r = await page.evaluate(async () => {
      const host = document.querySelector('#tb-overflow')!
      host.scrollIntoView({ block: 'center' })
      await new Promise((res) => setTimeout(res, 500))
      const root = host.shadowRoot!
      const css = (window as unknown as { __oasShadowStyleText: (root: ShadowRoot) => string }).__oasShadowStyleText(
        root,
      )
      const more = root.querySelector<HTMLElement>('.more')!
      if (more.hidden) return { collapsed: false as const }
      more.click()
      await new Promise((res) => setTimeout(res, 300))
      const mirror = root.querySelector<HTMLElement>('.more-panel [part="mirror-item"]')!
      return {
        collapsed: true as const,
        coarseRule: css.includes('@media (pointer: coarse)') && css.includes('--oas-touch-target-min'),
        moreMin: parseFloat(getComputedStyle(more).minHeight),
        mirrorMin: parseFloat(getComputedStyle(mirror).minHeight),
      }
    })
    expect(r.collapsed, '窄容器 demo 应触发溢出收纳').toBe(true)
    if (r.collapsed) {
      expect(r.coarseRule, '样式表应有 coarse 触摸目标规则').toBe(true)
      expect(r.moreMin, '「···」钮 coarse 下最小高度 ≥44px').toBeGreaterThanOrEqual(44)
      expect(r.mirrorMin, '镜像行 coarse 下最小高度 ≥44px').toBeGreaterThanOrEqual(44)
    }
  } finally {
    await ctx.close()
  }
})

// —— 缺陷回归：icon duotone 显式 data-layer 分层被元素序 fallback 劫持 ——
// 曾现缺陷：[data-layer='primary'/'secondary'] 显式分层规则与「前两个直接子元素」
// fallback 规则特异性相同（0,2,1）且 fallback 声明在后——SVG 按自然绘制序摆放
// （底色层在前、主图形在后）时，primary 层命中 > :nth-child(2) 的 secondary
// fallback，opacity 双双错乱（primary 变 0.4 / swap 两层全 1），双色观感消失。
// 修复：fallback 选择器加 :not([data-layer])——显式分层永远优先，序号兜底只管未标记的 SVG。

// —— 新件回归：oas-scope-bar 过滤药丸行（active 填充 token 化 + 点击/键盘感知反馈） ——
test('scope-bar 单选过滤：点击药丸切换 value/aria-pressed 并可见反馈；active 填充走 primary token', async ({
  page,
}) => {
  await page.goto('/components/toolbar.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#tb-scope')
  const r = await page.evaluate(async () => {
    const host = document.querySelector('#tb-scope') as HTMLElement
    const root = host.shadowRoot!
    const btns = [...root.querySelectorAll<HTMLButtonElement>('button.item')]
    const result = document.getElementById('tb-scope-result')
    const before = result?.textContent || ''
    // 点击第二个药丸（进行中）；第三个（已完成）保持未选中，作为对照
    btns[1]!.click()
    const after = result?.textContent || ''
    const pressed1 = btns[1]!.getAttribute('aria-pressed')
    const pressed0 = btns[0]!.getAttribute('aria-pressed')
    // active 填充带 background 过渡（120ms），需等过渡结束再读计算色，否则读到过渡起点（透明）
    await new Promise((res) => setTimeout(res, 250))
    const selBg = getComputedStyle(btns[1]!).backgroundColor
    const unselBg = getComputedStyle(btns[2]!).backgroundColor
    // token 期望值：color-mix(in srgb, primary 12%, transparent) 在当前主题下的计算色
    const probe = document.createElement('div')
    probe.style.backgroundColor = 'color-mix(in srgb, var(--oas-color-primary) 12%, transparent)'
    document.body.appendChild(probe)
    const expected = getComputedStyle(probe).backgroundColor
    probe.remove()
    return {
      value: host.getAttribute('value'),
      pressed1,
      pressed0,
      before,
      after,
      selBg,
      unselBg,
      expected,
      groupRole: root.querySelector('.group')?.getAttribute('role'),
      groupLabel: root.querySelector('.group')?.getAttribute('aria-label'),
      archivedDisabled: btns[3]?.getAttribute('aria-disabled'),
    }
  })
  expect(r.groupRole, '容器应 role=group').toBe('group')
  expect(r.groupLabel, 'label 属性应落到 aria-label').toBe('按状态筛选')
  expect(r.value, '点击后受控 value 应切换').toBe('active')
  expect(r.pressed1, '点击项 aria-pressed=true').toBe('true')
  expect(r.pressed0, '原选中项 aria-pressed=false').toBe('false')
  expect(r.after, 'demo 反馈块应显示新 scope（可见反馈）').toContain('active')
  expect(r.after, '反馈块文本应发生变化').not.toBe(r.before)
  expect(r.archivedDisabled, 'disabled 药丸 aria-disabled=true').toBe('true')
  expect(r.selBg, 'active 填充应为 color-mix(primary 12%, transparent) 计算色').toBe(r.expected)
  expect(r.selBg, '选中/未选中背景必须可区分').not.toBe(r.unselBg)
  expect(r.unselBg, '未选中药丸背景应为透明').toBe('rgba(0, 0, 0, 0)')
})

test('scope-bar 键盘：方向键在组内移动（单选即选中），Home/End 跳转首末', async ({ page }) => {
  await page.goto('/components/toolbar.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#tb-scope')
  const r = await page.evaluate(() => {
    const host = document.querySelector('#tb-scope') as HTMLElement
    host.setAttribute('value', 'all')
    const root = host.shadowRoot!
    const group = root.querySelector('.group') as HTMLElement
    const btns = [...root.querySelectorAll<HTMLButtonElement>('button.item')]
    btns[0]!.focus()
    group.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    const afterRight = host.getAttribute('value')
    group.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
    const afterEnd = host.getAttribute('value')
    group.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }))
    const afterHome = host.getAttribute('value')
    return { afterRight, afterEnd, afterHome }
  })
  expect(r.afterRight, 'ArrowRight 单选即选中下一项').toBe('active')
  expect(r.afterEnd, 'End 选中末项（跳过 disabled 的已归档）').toBe('done')
  expect(r.afterHome, 'Home 选中首项').toBe('all')
})
