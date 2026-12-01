// 复核回归：speed-dial——浏览器级固化断言。
// 事件契约为 oas-open（detail: { open, reason }）与 oas-select（detail: { index, label }）。
// 覆盖：点主钮展开/收起（aria-expanded + .dial.open + 动作可见性 + demo 反馈文本 #sd-out）、
// 点动作项派发 oas-select 并自动收起、Esc 收起回焦主钮、点击外部收起（reason: outside）、
// 展开自动聚焦首项 + 方向键 roving 导航。
// 注意：子动作为级联浮现动画（每项 delay = index × 30ms），可见性断言前等待过渡完成。

import { test, expect } from '@playwright/test'
import { up } from './helpers'

const PAGE = '/components/speed-dial.html'

interface OpenLog {
  open: boolean
  reason: string
}

test('speed-dial 点击主钮展开/收起：aria-expanded + .dial.open + 动作可见 + oas-open(toggle) + 反馈文本', async ({
  page,
}) => {
  await page.goto(PAGE, { waitUntil: 'domcontentloaded' })
  await up(page, '#sd-event')
  // demo 宿主挂事件监听的真实信号：#sd-out（与 oas-open 监听同一 Vue 模板 patch 挂载）
  await expect(page.locator('#sd-out')).toBeAttached()

  // 点击主钮展开（挂监听记录 oas-open detail）
  await page.evaluate(() => {
    const el = document.querySelector('#sd-event') as HTMLElement & { __opens?: OpenLog[] }
    el.__opens = []
    el.addEventListener('oas-open', (e) => (el.__opens as OpenLog[]).push((e as CustomEvent).detail as OpenLog))
    el.shadowRoot!.querySelector<HTMLElement>('[part="fab"]')!.click()
  })
  // 等级联动画的真实信号：全部子动作有布局尺寸（transform 塌缩释放）且首个 opacity 过渡到 1
  await expect
    .poll(() =>
      page.evaluate(() => {
        const el = document.querySelector('#sd-event')!
        const actions = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="action"]')]
        return (
          el.hasAttribute('open') &&
          actions.every((a) => {
            const r = a.getBoundingClientRect()
            return r.width > 0 && r.height > 0
          }) &&
          getComputedStyle(actions[0]!).opacity === '1'
        )
      }),
    )
    .toBe(true)
  const opened = await page.evaluate(() => {
    const el = document.querySelector('#sd-event') as HTMLElement & { __opens?: OpenLog[] }
    const fab = el.shadowRoot!.querySelector<HTMLElement>('[part="fab"]')!
    const dial = el.shadowRoot!.querySelector<HTMLElement>('.dial')!
    const actions = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="action"]')]
    return {
      open: el.hasAttribute('open'),
      ariaExpanded: fab.getAttribute('aria-expanded'),
      dialOpen: dial.classList.contains('open'),
      actionCount: actions.length,
      // 现算期望源：demo actions 配置（子动作数 = 配置数）
      actionCfg: JSON.parse(el.getAttribute('actions') ?? '[]').length,
      actionsVisible: actions.every((a) => {
        const r = a.getBoundingClientRect()
        return r.width > 0 && r.height > 0
      }),
      firstOpacity: getComputedStyle(actions[0]!).opacity,
      opens: el.__opens,
      out: document.querySelector('#sd-out')!.textContent,
    }
  })
  expect(opened.open, '点击主钮后宿主应带 open 属性').toBe(true)
  expect(opened.ariaExpanded, 'aria-expanded 应同步为 true').toBe('true')
  expect(opened.dialOpen, '.dial 应带 open 类（展开布局）').toBe(true)
  expect(opened.actionCount, '子动作数 = demo actions 配置数').toBe(opened.actionCfg)
  expect(opened.actionsVisible, '展开后子动作应全部可见（有布局尺寸）').toBe(true)
  expect(opened.firstOpacity, '级联动画完成后首个子动作应完全不透明').toBe('1')
  expect(opened.opens, '应派发 oas-open { open: true, reason: "toggle" }').toEqual([{ open: true, reason: 'toggle' }])
  expect(opened.out, '#sd-out 应显示展开反馈').toContain('open: true')

  // 再点主钮收起
  await page.evaluate(() => {
    const el = document.querySelector('#sd-event')!
    el.shadowRoot!.querySelector<HTMLElement>('[part="fab"]')!.click()
  })
  // 等收起过渡的真实信号：宿主 open 已移除且首个子动作 opacity 过渡回 0
  await expect
    .poll(() =>
      page.evaluate(() => {
        const el = document.querySelector('#sd-event')!
        const first = el.shadowRoot!.querySelector<HTMLElement>('[part="action"]')!
        return !el.hasAttribute('open') && getComputedStyle(first).opacity === '0'
      }),
    )
    .toBe(true)
  const closed = await page.evaluate(() => {
    const el = document.querySelector('#sd-event') as HTMLElement & { __opens?: OpenLog[] }
    const fab = el.shadowRoot!.querySelector<HTMLElement>('[part="fab"]')!
    const dial = el.shadowRoot!.querySelector<HTMLElement>('.dial')!
    const first = el.shadowRoot!.querySelector<HTMLElement>('[part="action"]')!
    return {
      open: el.hasAttribute('open'),
      ariaExpanded: fab.getAttribute('aria-expanded'),
      dialOpen: dial.classList.contains('open'),
      firstOpacity: getComputedStyle(first).opacity,
      opens: el.__opens,
    }
  })
  expect(closed.open, '再点主钮应收起').toBe(false)
  expect(closed.ariaExpanded).toBe('false')
  expect(closed.dialOpen).toBe(false)
  expect(closed.firstOpacity, '收起后子动作应透明（同步消失）').toBe('0')
  expect(closed.opens, '收起应派发 oas-open { open: false, reason: "toggle" }').toEqual([
    { open: true, reason: 'toggle' },
    { open: false, reason: 'toggle' },
  ])
})

test('speed-dial 点击动作项：派发 oas-select { index, label } 并自动收起 + 反馈文本', async ({ page }) => {
  await page.goto(PAGE, { waitUntil: 'domcontentloaded' })
  await up(page, '#sd-event')
  // demo 宿主挂事件监听的真实信号：#sd-out（与监听同一 Vue 模板 patch 挂载）
  await expect(page.locator('#sd-out')).toBeAttached()
  await page.evaluate(() => {
    const el = document.querySelector('#sd-event') as HTMLElement & { __selects?: unknown[] }
    el.__selects = []
    el.addEventListener('oas-select', (e) => (el.__selects as unknown[]).push((e as CustomEvent).detail))
    // 先展开
    el.shadowRoot!.querySelector<HTMLElement>('[part="fab"]')!.click()
  })
  // 等级联动画完成再点动作项：首个子动作 opacity 过渡到 1
  await expect
    .poll(() =>
      page.evaluate(() => {
        const el = document.querySelector('#sd-event')!
        const a0 = el.shadowRoot!.querySelector<HTMLElement>('[part="action"]')!
        return el.hasAttribute('open') && getComputedStyle(a0).opacity === '1'
      }),
    )
    .toBe(true)
  // 点击第一个动作项「复制」
  await page.evaluate(() => {
    const el = document.querySelector('#sd-event')!
    el.shadowRoot!.querySelectorAll<HTMLElement>('[part="action"]')[0]!.click()
  })
  // 等自动收起的真实信号：宿主 open 属性移除（select → 自动收起 → oas-open(false) 同步链完成）
  await expect.poll(() => page.evaluate(() => !document.querySelector('#sd-event')!.hasAttribute('open'))).toBe(true)
  const r = await page.evaluate(() => {
    const el = document.querySelector('#sd-event') as HTMLElement & { __selects?: unknown[] }
    return {
      open: el.hasAttribute('open'),
      dialOpen: el.shadowRoot!.querySelector<HTMLElement>('.dial')!.classList.contains('open'),
      fabAria: el.shadowRoot!.querySelector<HTMLElement>('[part="fab"]')!.getAttribute('aria-expanded'),
      selects: el.__selects,
      out: document.querySelector('#sd-out')!.textContent,
    }
  })
  expect(r.selects, '应派发 oas-select { index: 0, label: "复制" }').toEqual([{ index: 0, label: '复制' }])
  expect(r.open, '选择动作后应自动收起').toBe(false)
  expect(r.dialOpen).toBe(false)
  expect(r.fabAria, '收起后 aria-expanded 应回落 false').toBe('false')
  // demo #sd-out 同时监听 oas-open 与 oas-select 且显示最后一条：select 后组件自动收起
  // 随即派发 oas-open(false, reason: "select") 覆盖显示——oas-select 的派发已由 selects 断言覆盖
  expect(r.out, '#sd-out 应显示事件反馈（自动收起的 oas-open 为最后一条）').toContain(
    'oas-open: { open: false, reason: "select" }',
  )
})

test('speed-dial Esc 收起并回焦主按钮（reason: escape）', async ({ page }) => {
  await page.goto(PAGE, { waitUntil: 'domcontentloaded' })
  await up(page, '#sd-event')
  await page.locator('h1').first().scrollIntoViewIfNeeded()
  // 真实点击主钮展开（焦点落在主钮）
  await page.locator('#sd-event [part="fab"]').click()
  // 展开为同步属性切换：等宿主带上 open 属性
  await expect(page.locator('#sd-event')).toHaveAttribute('open')
  const before = await page.evaluate(() => document.querySelector('#sd-event')!.hasAttribute('open'))
  expect(before, '点击主钮应展开').toBe(true)
  // Esc 收起
  await page.keyboard.press('Escape')
  // 收起为同步属性切换：等宿主 open 属性移除（焦点回移与反馈文本在同一同步链内完成）
  await expect(page.locator('#sd-event')).not.toHaveAttribute('open')
  const after = await page.evaluate(() => {
    const el = document.querySelector('#sd-event')!
    return {
      open: el.hasAttribute('open'),
      focusOnFab: el.shadowRoot!.activeElement === el.shadowRoot!.querySelector('[part="fab"]'),
      out: document.querySelector('#sd-out')!.textContent,
    }
  })
  expect(after.open, 'Esc 应收起').toBe(false)
  expect(after.focusOnFab, 'Esc 后焦点应回到主按钮').toBe(true)
  expect(after.out, '#sd-out 应显示 escape 来源反馈').toContain('escape')
})

test('speed-dial 点击外部收起（reason: outside），点击组件内部不收起', async ({ page }) => {
  await page.goto(PAGE, { waitUntil: 'domcontentloaded' })
  await up(page, '#sd-event')
  // demo 宿主挂事件监听的真实信号：#sd-out（与监听同一 Vue 模板 patch 挂载）
  await expect(page.locator('#sd-out')).toBeAttached()
  // 展开
  await page.evaluate(() => {
    document.querySelector('#sd-event')!.shadowRoot!.querySelector<HTMLElement>('[part="fab"]')!.click()
  })
  // 展开为同步属性切换：等宿主带上 open 属性
  await expect(page.locator('#sd-event')).toHaveAttribute('open')
  // 点击组件内部（.dial 容器）：不收起
  await page.evaluate(() => {
    document
      .querySelector('#sd-event')!
      .shadowRoot!.querySelector<HTMLElement>('.dial')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
  })
  expect(
    await page.evaluate(() => document.querySelector('#sd-event')!.hasAttribute('open')),
    '点击组件内部不应收起',
  ).toBe(true)
  // 点击外部（body）：收起
  await page.evaluate(() => {
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
  })
  // 外部点击收起为同步属性切换：等宿主 open 属性移除（反馈文本在同一同步链内更新）
  await expect(page.locator('#sd-event')).not.toHaveAttribute('open')
  const after = await page.evaluate(() => ({
    open: document.querySelector('#sd-event')!.hasAttribute('open'),
    out: document.querySelector('#sd-out')!.textContent,
  }))
  expect(after.open, '点击外部应收起').toBe(false)
  expect(after.out, '#sd-out 应显示 outside 来源反馈').toContain('outside')
})

test('speed-dial 键盘导航：展开自动聚焦首项，ArrowDown/ArrowUp 循环移动', async ({ page }) => {
  await page.goto(PAGE, { waitUntil: 'domcontentloaded' })
  await up(page, '#sd-event')
  // 真实点击主钮展开 → 组件意图为自动聚焦首个子动作
  await page.locator('#sd-event [part="fab"]').click()
  // 等自动聚焦的真实信号：焦点已落首项且其 visibility 为 visible（展开向无过渡延迟）
  await expect
    .poll(() =>
      page.evaluate(() => {
        const el = document.querySelector('#sd-event')!
        const root = el.shadowRoot!
        const a0 = root.querySelector('[part="action"]') as HTMLElement
        return root.activeElement === a0 && getComputedStyle(a0).visibility === 'visible'
      }),
    )
    .toBe(true)
  const focusState = await page.evaluate(() => {
    const el = document.querySelector('#sd-event')!
    const root = el.shadowRoot!
    const actions = [...root.querySelectorAll('[part="action"]')]
    const fab = root.querySelector('[part="fab"]')
    const a0 = actions[0] as HTMLElement
    return {
      focusOnFab: root.activeElement === fab,
      focusOnFirstAction: root.activeElement === a0,
      firstVisible: getComputedStyle(a0).visibility === 'visible',
    }
  })
  // 展开自动聚焦：visibility 展开向无过渡延迟（回归修复），T0 即可聚焦首项
  expect(focusState.focusOnFirstAction, '展开后焦点应自动落在首个子动作（键盘可达）').toBe(true)
  expect(focusState.firstVisible, '展开过渡完成后首个子动作应可见').toBe(true)
  const first = await page.evaluate(() => {
    const el = document.querySelector('#sd-event')!
    const actions = [...el.shadowRoot!.querySelectorAll('[part="action"]')]
    return { focusIndex: actions.indexOf(el.shadowRoot!.activeElement as Element) }
  })
  expect(first.focusIndex, '键盘导航起点应为首项').toBe(0)
  await page.keyboard.press('ArrowDown')
  const second = await page.evaluate(() => {
    const el = document.querySelector('#sd-event')!
    const actions = [...el.shadowRoot!.querySelectorAll('[part="action"]')]
    return { focusIndex: actions.indexOf(el.shadowRoot!.activeElement as Element), open: el.hasAttribute('open') }
  })
  expect(second.focusIndex, 'ArrowDown 应移到第二个子动作').toBe(1)
  expect(second.open, '方向键仅移动焦点，不收起').toBe(true)
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowUp')
  const wrapped = await page.evaluate(() => {
    const el = document.querySelector('#sd-event')!
    const actions = [...el.shadowRoot!.querySelectorAll('[part="action"]')]
    return actions.indexOf(el.shadowRoot!.activeElement as Element)
  })
  expect(wrapped, 'ArrowUp 越首应循环到末项').toBe(2)
})

test('speed-dial RTL：收起态不可见面板不制造横向可滚动溢出（幽灵滚动根治），展开态不受塌缩影响', async ({ page }) => {
  // RTL 全量审计实抓：visibility:hidden 的收起面板按规范仍占布局，固定角标 FAB 在 RTL 下
  // 面板向 inline-start 翻出视口外 → documentElement.scrollWidth 虚增（幽灵横向滚动）。
  // 修法：收起态 transform 塌缩 scale(0) + origin 靠 FAB 侧 → 零面积盒不贡献溢出。
  await page.goto(PAGE, { waitUntil: 'domcontentloaded' })
  await up(page, '#sd-event')
  // rtl + 文档站壳层中性化（壳层物理定位弹层与本断言无关，且会污染 scrollWidth 基线）
  await page.evaluate(() => {
    document.documentElement.setAttribute('dir', 'rtl')
    const s = document.createElement('style')
    s.textContent =
      '.VPNavBar .menu,.VPNavBarMenu{display:none!important}.VPNavBar,.VPSidebar,.VPLocalNav,.VPPageNav,.VPDocAside,.VPDocFooter,.VPFooter{direction:ltr!important}'
    document.head.appendChild(s)
  })
  // rtl 属性与样式注入同步生效；后续 evaluate 内部自带 double-rAF + whenDefined，布局刷新有真实信号
  const r = await page.evaluate(async () => {
    await customElements.whenDefined('oas-speed-dial')
    const el = document.createElement('oas-speed-dial')
    el.setAttribute('direction', 'up')
    // 带标签宽面板（最坏情形：面板远宽于 FAB，inline 方向翻出视口）
    el.setAttribute(
      'actions',
      JSON.stringify([{ label: '复制链接地址' }, { label: '移动到项目' }, { label: '删除并归档' }]),
    )
    el.style.position = 'fixed'
    el.style.insetInlineEnd = '16px'
    el.style.bottom = '16px'
    document.body.append(el)
    await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)))
    const de = document.documentElement
    const swClosed = de.scrollWidth
    el.shadowRoot!.querySelector<HTMLElement>('[part="fab"]')!.click()
    await new Promise((res) => setTimeout(res, 500))
    const actions = el.shadowRoot!.querySelector<HTMLElement>('.actions')!
    const openState = {
      visible: getComputedStyle(actions).visibility,
      // 注意：边缘锚定 FAB 的展开面板夹取（collision）是独立特性缺口，不在本回归范围
      panelWidth: Math.round(actions.getBoundingClientRect().width),
    }
    el.shadowRoot!.querySelector<HTMLElement>('[part="fab"]')!.click()
    await new Promise((res) => setTimeout(res, 500))
    return { swClosed, openState, swAfterClose: de.scrollWidth, cw: de.clientWidth }
  })
  expect(r.swClosed, '收起态（不可见面板）不应制造横向可滚动溢出').toBeLessThanOrEqual(r.cw + 2)
  expect(r.openState.visible, '展开后面板可见').toBe('visible')
  expect(r.openState.panelWidth, '展开面板有布局尺寸（塌缩不伤展开态）').toBe(104)
  expect(r.swAfterClose, '收起后同样无横向溢出').toBeLessThanOrEqual(r.cw + 2)
})
