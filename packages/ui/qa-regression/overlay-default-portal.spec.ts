// 默认 portal 统一回归：popover / tooltip / hover-card / command / tour 未设 append-to 时
// 缺省 portal="on"，在同时带 transform + overflow: hidden + backdrop-filter 的捕获卡片内
// 零配置打开即挂入 body 级 portal 宿主（或所属 top-layer 宿主）。
// 覆盖：真实点击/悬停打开、几何贴合触发器且完整可见可交互、modal 遮罩满视口与焦点陷阱、
// Esc/外点关闭回收宿主并归还焦点、开态动态切 portal="off" 还原、modal[top-layer] 嵌套归属、
// 断连零孤儿宿主与 inert 残留、console 零告警。

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test, expect } from '@playwright/test'

const builtCdn = fileURLToPath(new URL('../dist/cdn.js', import.meta.url))
const themeCss = readFileSync(fileURLToPath(new URL('../../theme/index.css', import.meta.url)), 'utf8')

type ConsolePage = import('@playwright/test').Page & { __oasConsole: string[] }

test.beforeEach(async ({ page }) => {
  const p = page as ConsolePage
  p.__oasConsole = []
  page.on('console', (msg) => {
    if (msg.type() !== 'error' && msg.type() !== 'warning') return
    if (/scroll-linked positioning effect/i.test(msg.text())) return
    p.__oasConsole.push(`${msg.type()}: ${msg.text()}`)
  })
  page.on('pageerror', (err) => p.__oasConsole.push(`pageerror: ${err.message}`))
})

const consoleOf = (page: import('@playwright/test').Page): string[] => (page as ConsolePage).__oasConsole

/** 独立真实页面：加载真实构建产物 cdn.js + 主题 token，内置捕获卡片样式 */
async function openFixture(page: import('@playwright/test').Page, body: string, key: string): Promise<void> {
  await page.route('**/__qa_odp_cdn__/**', (route) =>
    route.fulfill({ path: builtCdn, contentType: 'text/javascript; charset=utf-8' }),
  )
  await page.route(`**/${key}`, (route) =>
    route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>${themeCss}
        html, body { margin: 0; padding: 0; min-height: 100%; }
        .trap-card {
          position: relative;
          transform: translateZ(0);
          overflow: hidden;
          -webkit-backdrop-filter: blur(4px);
          backdrop-filter: blur(4px);
          width: 300px;
          height: 140px;
          margin: 24px;
          padding: 16px;
          box-sizing: border-box;
          border: 1px solid var(--oas-color-border);
          border-radius: var(--oas-radius-md);
          background: var(--oas-color-bg);
        }
        .trap-card .row { display: flex; gap: 8px; align-items: center; margin-bottom: 8px; }
      </style></head><body>${body}<script type="module">import '/__qa_odp_cdn__/cdn.js'</script></body></html>`,
    }),
  )
  await page.goto(`/${key}`)
  await page.waitForFunction(
    () =>
      customElements.get('oas-popover') != null &&
      customElements.get('oas-tooltip') != null &&
      customElements.get('oas-hover-card') != null &&
      customElements.get('oas-command') != null &&
      customElements.get('oas-tour') != null &&
      customElements.get('oas-modal') != null,
    null,
    { timeout: 15000 },
  )
}

/** 页面内按 owner 精确查找 portal 宿主（避免多实例类名相撞） */
const HOST_FINDER = `(id, comp) => {
  const owner = document.getElementById(id)
  return [...document.querySelectorAll('.oas-portal-' + comp)].find(
    (h) => h.__overlayPortalOwner === owner,
  ) ?? null
}`

/** 等指定组件的 portal 宿主挂入文档且面板可见 */
async function waitPortaled(
  page: import('@playwright/test').Page,
  id: string,
  comp: string,
  panelSel: string,
): Promise<void> {
  await page.waitForFunction(
    ({ id, comp, panelSel, finder }) => {
      const find = eval(finder) as (i: string, c: string) => HTMLElement | null
      const host = find(id, comp)
      const panel = host?.shadowRoot?.querySelector<HTMLElement>(panelSel)
      return !!host && !!panel && panel.getBoundingClientRect().width > 0
    },
    { id, comp, panelSel, finder: HOST_FINDER },
    { timeout: 8000 },
  )
}

/** 等指定组件的 portal 宿主完全回收 */
async function waitHostGone(page: import('@playwright/test').Page, id: string, comp: string): Promise<void> {
  await page.waitForFunction(
    ({ id, comp, finder }) => {
      const find = eval(finder) as (i: string, c: string) => HTMLElement | null
      return find(id, comp) === null
    },
    { id, comp, finder: HOST_FINDER },
    { timeout: 8000 },
  )
}

/** 读取真实鼠标点击坐标（元素中心） */
async function centerOf(page: import('@playwright/test').Page, selector: string): Promise<{ x: number; y: number }> {
  const pt = await page.evaluate((sel) => {
    const el = document.querySelector<HTMLElement>(sel)
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  }, selector)
  if (!pt) throw new Error(`点击目标 ${selector} 不存在`)
  return pt
}

test('popover 默认 portal：modal 遮罩满视口、面板贴合可点、Tab 圈禁、Esc 回收宿主并归还焦点', async ({ page }) => {
  await openFixture(
    page,
    `<div class="trap-card">
      <oas-popover id="pop" modal closable title="默认 portal" content="正文内容">
        <button id="pop-btn" type="button">打开气泡</button>
        <button slot="content" id="pop-action" type="button">面板操作</button>
      </oas-popover>
    </div>`,
    '__qa_odp_popover__',
  )
  await page.evaluate(() => {
    const w = window as unknown as { __actionClicks: number }
    w.__actionClicks = 0
    document.getElementById('pop-action')!.addEventListener('click', () => {
      w.__actionClicks++
    })
  })

  const btn = await centerOf(page, '#pop-btn')
  await page.mouse.click(btn.x, btn.y)
  await waitPortaled(page, 'pop', 'popover', '[part="panel"]')

  const state = await page.evaluate((finder) => {
    const find = eval(finder) as (i: string, c: string) => HTMLElement
    const owner = document.getElementById('pop')!
    const host = find('pop', 'popover')
    const root = host.shadowRoot!
    const panel = root.querySelector<HTMLElement>('[part="panel"]')!
    const backdrop = root.querySelector<HTMLElement>('.backdrop')!
    const trigger = document.getElementById('pop-btn')!
    const pr = panel.getBoundingClientRect()
    const br = backdrop.getBoundingClientRect()
    const tr = trigger.getBoundingClientRect()
    return {
      onBody: host.parentNode === document.body,
      panelDetached: !owner.shadowRoot!.contains(panel),
      backdropDetached: !owner.shadowRoot!.contains(backdrop),
      maskFullViewport:
        Math.abs(br.left) <= 1 &&
        Math.abs(br.top) <= 1 &&
        Math.abs(br.width - window.innerWidth) <= 1 &&
        Math.abs(br.height - window.innerHeight) <= 1,
      nearTrigger: Math.abs(pr.top - tr.bottom) <= 24 && pr.bottom > tr.bottom,
      inViewport: pr.left >= 0 && pr.top >= 0 && pr.right <= window.innerWidth && pr.bottom <= window.innerHeight,
      panelZAboveMask: Number(getComputedStyle(panel).zIndex) > Number(getComputedStyle(backdrop).zIndex),
      // popover modal 滚动锁经 window wheel/touchmove/keydown preventDefault 实现（非 overflow:hidden）
      scrollLocked: !window.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true })),
    }
  }, HOST_FINDER)
  expect(state.onBody, '默认宿主挂在 document.body').toBe(true)
  expect(state.panelDetached, '面板移入 portal 宿主').toBe(true)
  expect(state.backdropDetached, 'modal 遮罩随面板迁入 portal 宿主').toBe(true)
  expect(state.maskFullViewport, '遮罩铺满视口不被卡片裁剪').toBe(true)
  expect(state.nearTrigger, '面板贴合触发器下方').toBe(true)
  expect(state.inViewport, '面板完整落在视口内').toBe(true)
  expect(state.panelZAboveMask, '面板层叠高于遮罩').toBe(true)
  expect(state.scrollLocked, 'modal 滚动锁生效').toBe(true)

  // 真实点击桥接进 portal 宿主的面板按钮：命中且不触发外点误关
  const action = await centerOf(page, '#pop-action')
  await page.mouse.click(action.x, action.y)
  expect(await page.evaluate(() => (window as unknown as { __actionClicks: number }).__actionClicks)).toBe(1)
  expect(await page.evaluate(() => document.getElementById('pop')!.hasAttribute('open'))).toBe(true)

  // Tab 焦点圈禁：焦点始终在 portal 面板可达区域内
  await page.keyboard.press('Tab')
  const focusInPanel = await page.evaluate((finder) => {
    const host = (eval(finder) as (i: string, c: string) => HTMLElement)('pop', 'popover')
    const deep = host.shadowRoot!.activeElement ?? host.querySelector(':focus')
    return deep != null
  }, HOST_FINDER)
  expect(focusInPanel, 'Tab 后焦点仍在 portal 面板内').toBe(true)

  await page.keyboard.press('Escape')
  await waitHostGone(page, 'pop', 'popover')
  const afterClose = await page.evaluate(() => ({
    open: document.getElementById('pop')!.hasAttribute('open'),
    restored: !!document.getElementById('pop')!.shadowRoot!.querySelector('[part="panel"]'),
    backdropRestored: !!document.getElementById('pop')!.shadowRoot!.querySelector('.backdrop'),
    focusBack: document.activeElement === document.getElementById('pop-btn'),
    scrollUnlocked: window.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true })),
    anyInert: !!document.querySelector('[inert]'),
  }))
  expect(afterClose).toEqual({
    open: false,
    restored: true,
    backdropRestored: true,
    focusBack: true,
    scrollUnlocked: true,
    anyInert: false,
  })
  expect(consoleOf(page)).toEqual([])
})

test('popover 默认 portal：开态动态切 portal="off" 拆回 shadow、切回 on 重挂、外点关闭回收', async ({ page }) => {
  await openFixture(
    page,
    `<div class="trap-card">
      <oas-popover id="pop-dyn" title="动态切换" content="动态内容">
        <button id="pop-dyn-btn" type="button">切换</button>
      </oas-popover>
    </div>`,
    '__qa_odp_popover_dyn__',
  )
  const btn = await centerOf(page, '#pop-dyn-btn')
  await page.mouse.click(btn.x, btn.y)
  await waitPortaled(page, 'pop-dyn', 'popover', '[part="panel"]')

  await page.evaluate(() => document.getElementById('pop-dyn')!.setAttribute('portal', 'off'))
  await waitHostGone(page, 'pop-dyn', 'popover')
  expect(
    await page.evaluate(
      () => !!document.getElementById('pop-dyn')!.shadowRoot!.querySelector('[part="panel"]'),
      undefined,
    ),
  ).toBe(true)

  await page.evaluate(() => document.getElementById('pop-dyn')!.setAttribute('portal', 'on'))
  await waitPortaled(page, 'pop-dyn', 'popover', '[part="panel"]')

  // 外点（视口右下角空白处）关闭并回收宿主
  const vw = page.viewportSize()!
  await page.mouse.click(vw.width - 12, vw.height - 12)
  await page.waitForFunction(() => !document.getElementById('pop-dyn')!.hasAttribute('open'))
  await waitHostGone(page, 'pop-dyn', 'popover')
  expect(consoleOf(page)).toEqual([])
})

test('tooltip 默认 portal：真实悬停挂 body 宿主、贴合锚点、aria 关联，移出回收；portal="off" 原位对照', async ({
  page,
}) => {
  await openFixture(
    page,
    `<div class="trap-card">
      <oas-tooltip id="tip" content="默认提示内容" open-delay="0" close-delay="0">
        <button id="tip-btn" type="button">悬停提示</button>
      </oas-tooltip>
      <oas-tooltip id="tip-off" portal="off" content="原位提示内容" open-delay="0" close-delay="0">
        <button id="tip-off-btn" type="button">原位提示</button>
      </oas-tooltip>
    </div>`,
    '__qa_odp_tooltip__',
  )
  await page.emulateMedia({ reducedMotion: 'reduce' })

  await page.hover('#tip-btn')
  await waitPortaled(page, 'tip', 'tooltip', '[part="tip"]')
  const r = await page.evaluate((finder) => {
    const owner = document.getElementById('tip')!
    const host = (eval(finder) as (i: string, c: string) => HTMLElement)('tip', 'tooltip')
    const tip = host.shadowRoot!.querySelector<HTMLElement>('[part="tip"]')!
    const btn = document.getElementById('tip-btn')!
    const tr = tip.getBoundingClientRect()
    const br = btn.getBoundingClientRect()
    const placement = tip.getAttribute('data-placement') ?? ''
    // 默认 placement=top：气泡底边贴按钮顶边；bottom 时气泡顶边贴按钮底边
    const gap = placement.startsWith('top') ? br.top - tr.bottom : tr.top - br.bottom
    return {
      placement,
      onBody: host.parentNode === document.body,
      inHost: !owner.shadowRoot!.contains(tip),
      gap,
      centerDelta: Math.abs((tr.left + tr.right) / 2 - (br.left + br.right) / 2),
      inViewport: tr.left >= 0 && tr.top >= 0 && tr.right <= window.innerWidth && tr.bottom <= window.innerHeight,
      describedby: btn.getAttribute('aria-describedby'),
      tipId: tip.id,
      text: tip.textContent ?? '',
    }
  }, HOST_FINDER)
  expect(r.onBody).toBe(true)
  expect(r.inHost).toBe(true)
  expect(['top', 'bottom']).toContain(r.placement)
  expect(r.gap, 'tooltip 与触发器主轴间距贴合（设计 10px）').toBeGreaterThanOrEqual(6)
  expect(r.gap, 'tooltip 与触发器主轴间距贴合（设计 10px）').toBeLessThanOrEqual(14)
  expect(r.centerDelta, 'tooltip 水平居中于锚点').toBeLessThanOrEqual(2)
  expect(r.inViewport, 'tooltip 完整可见').toBe(true)
  expect(r.describedby).toBe(r.tipId)
  expect(r.text).toContain('默认提示内容')

  await page.mouse.move(4, page.viewportSize()!.height - 4)
  await waitHostGone(page, 'tip', 'tooltip')
  expect(await page.evaluate(() => document.getElementById('tip-btn')!.hasAttribute('aria-describedby'))).toBe(false)

  // portal="off" 对照：悬停打开仍驻留组件 shadow，不建 body 宿主
  await page.hover('#tip-off-btn')
  await page.waitForFunction(
    () =>
      document.getElementById('tip-off')!.shadowRoot!.querySelector('[part="tip"]')?.getAttribute('aria-hidden') ===
      'false',
  )
  const offState = await page.evaluate((finder) => {
    const find = eval(finder) as (i: string, c: string) => HTMLElement | null
    return {
      hostCount: find('tip-off', 'tooltip') === null ? 0 : 1,
      inlineVisible:
        document.getElementById('tip-off')!.shadowRoot!.querySelector('[part="tip"]')!.getBoundingClientRect().width >
        0,
    }
  }, HOST_FINDER)
  expect(offState.hostCount).toBe(0)
  expect(offState.inlineVisible).toBe(true)
  await page.mouse.move(4, page.viewportSize()!.height - 4)
  expect(consoleOf(page)).toEqual([])
})

test('hover-card 默认 portal：真实悬停挂 body 宿主、卡内按钮可悬停可点、移出回收', async ({ page }) => {
  await openFixture(
    page,
    `<div class="trap-card">
      <oas-hover-card id="hc" title="悬停卡片" open-delay="0" close-delay="60">
        <button id="hc-btn" type="button">悬停卡片</button>
        <button slot="content" id="hc-action" type="button">卡内操作</button>
      </oas-hover-card>
    </div>`,
    '__qa_odp_hover_card__',
  )
  await page.evaluate(() => {
    const w = window as unknown as { __hcClicks: number }
    w.__hcClicks = 0
    document.getElementById('hc-action')!.addEventListener('click', () => {
      w.__hcClicks++
    })
  })

  await page.hover('#hc-btn')
  await waitPortaled(page, 'hc', 'hover-card', '[part="card"]')
  const r = await page.evaluate((finder) => {
    const host = (eval(finder) as (i: string, c: string) => HTMLElement)('hc', 'hover-card')
    const card = host.shadowRoot!.querySelector<HTMLElement>('[part="card"]')!
    const btn = document.getElementById('hc-btn')!.getBoundingClientRect()
    const cr = card.getBoundingClientRect()
    return {
      onBody: host.parentNode === document.body,
      bridgedAction: !!host.querySelector('#hc-action'),
      nearTrigger: Math.abs(cr.top - btn.bottom) <= 24,
      inViewport: cr.left >= 0 && cr.top >= 0 && cr.right <= window.innerWidth && cr.bottom <= window.innerHeight,
    }
  }, HOST_FINDER)
  expect(r).toEqual({ onBody: true, bridgedAction: true, nearTrigger: true, inViewport: true })

  // 真实移入卡内按钮：卡片保持打开且可点击
  await page.hover('#hc-action')
  const action = await centerOf(page, '#hc-action')
  await page.mouse.click(action.x, action.y)
  expect(await page.evaluate(() => (window as unknown as { __hcClicks: number }).__hcClicks)).toBe(1)
  expect(await page.evaluate(() => document.getElementById('hc')!.hasAttribute('open'))).toBe(true)

  await page.mouse.move(4, page.viewportSize()!.height - 4)
  await page.waitForFunction(() => !document.getElementById('hc')!.hasAttribute('open'))
  await waitHostGone(page, 'hc', 'hover-card')
  expect(consoleOf(page)).toEqual([])
})

test('command 默认 portal：真实点击打开聚焦搜索框、屏蔽背景、键盘选中回收宿主并归还焦点', async ({ page }) => {
  await openFixture(
    page,
    `<div class="trap-card">
      <button id="cmd-btn" type="button">打开命令</button>
      <oas-command id="cmd" hotkey="false"
        items='[{"label":"新建文件","value":"new"},{"label":"打开文件","value":"open"},{"label":"保存文件","value":"save"}]'>
      </oas-command>
    </div>`,
    '__qa_odp_command__',
  )
  await page.evaluate(() => {
    const w = window as unknown as { __cmdSelected: string }
    w.__cmdSelected = ''
    document.getElementById('cmd-btn')!.addEventListener('click', () => {
      document.getElementById('cmd')!.setAttribute('open', '')
    })
    document.getElementById('cmd')!.addEventListener('oas-select', (e) => {
      w.__cmdSelected = (e as CustomEvent<{ value: string }>).detail.value
    })
  })

  // 聚焦触发器后真实 Enter 键激活（WebKit 鼠标按下 button 会将焦点移回 body，键盘激活保留来源焦点）
  await page.locator('#cmd-btn').focus()
  await page.keyboard.press('Enter')
  await waitPortaled(page, 'cmd', 'command', '[part="overlay"]')
  const opened = await page.evaluate((finder) => {
    const host = (eval(finder) as (i: string, c: string) => HTMLElement)('cmd', 'command')
    const search = host.shadowRoot!.querySelector<HTMLInputElement>('[part="search"]')!
    return {
      onBody: host.parentNode === document.body,
      searchFocused: host.shadowRoot!.activeElement === search,
      // portal 形态豁免链只从 body 级宿主向上：含触发器与组件空壳的背景卡片整棵被 inert
      backgroundCardInert: !!document.querySelector('.trap-card')?.hasAttribute('inert'),
      hostExempt: !host.hasAttribute('inert') && !host.closest('[inert]'),
    }
  }, HOST_FINDER)
  expect(opened).toEqual({
    onBody: true,
    searchFocused: true,
    backgroundCardInert: true,
    hostExempt: true,
  })

  // 真实键盘输入过滤 + Enter 选中
  await page.keyboard.type('打开')
  await expect
    .poll(() =>
      page.evaluate((finder) => {
        const host = (eval(finder) as (i: string, c: string) => HTMLElement)('cmd', 'command')
        return [...host.shadowRoot!.querySelectorAll('[part="option"]')].map((o) => o.textContent?.trim())
      }, HOST_FINDER),
    )
    .toEqual(['打开文件'])
  await page.keyboard.press('Enter')
  await waitHostGone(page, 'cmd', 'command')
  await expect
    .poll(() =>
      page.evaluate(() => ({
        selected: (window as unknown as { __cmdSelected: string }).__cmdSelected,
        open: document.getElementById('cmd')!.hasAttribute('open'),
        active: document.activeElement?.id || document.activeElement?.tagName,
        anyInert: !!document.querySelector('[inert]'),
      })),
    )
    .toEqual({ selected: 'open', open: false, active: 'cmd-btn', anyInert: false })

  // 再开按 Esc 关闭同样回收宿主并归还焦点
  await page.locator('#cmd-btn').focus()
  await page.keyboard.press('Enter')
  await waitPortaled(page, 'cmd', 'command', '[part="overlay"]')
  await page.keyboard.press('Escape')
  await waitHostGone(page, 'cmd', 'command')
  await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe('cmd-btn')
  expect(consoleOf(page)).toEqual([])
})

test('tour 默认 portal：真实点击打开挂 body 宿主、高亮孔洞目标可点推进、完成后回收并归还焦点', async ({ page }) => {
  await openFixture(
    page,
    `<div class="trap-card">
      <div class="row"><button id="tour-btn" type="button">开始引导</button></div>
      <button id="tour-target" type="button">高亮目标</button>
      <oas-tour id="tour" target-area-clickable advance-on-click
        steps='[{"selector":"#tour-target","title":"第一步","description":"点击高亮目标推进"},{"selector":"#tour-btn","title":"第二步","description":"点击完成结束"}]'>
      </oas-tour>
    </div>`,
    '__qa_odp_tour__',
  )
  await page.evaluate(() => {
    const w = window as unknown as { __tourFinished: boolean; __targetClicks: number }
    w.__tourFinished = false
    w.__targetClicks = 0
    document.getElementById('tour-btn')!.addEventListener('click', () => {
      document.getElementById('tour')!.setAttribute('open', '')
    })
    document.getElementById('tour-target')!.addEventListener('click', () => {
      w.__targetClicks++
    })
    document.getElementById('tour')!.addEventListener('oas-finish', () => {
      w.__tourFinished = true
    })
  })

  // 聚焦触发器后真实 Enter 键激活（WebKit 鼠标按下 button 会将焦点移回 body，键盘激活保留来源焦点）
  await page.locator('#tour-btn').focus()
  await page.keyboard.press('Enter')
  await waitPortaled(page, 'tour', 'tour', '.popup')
  const opened = await page.evaluate((finder) => {
    const host = (eval(finder) as (i: string, c: string) => HTMLElement)('tour', 'tour')
    const root = host.shadowRoot!
    const popup = root.querySelector<HTMLElement>('.popup')!
    const hl = root.querySelector<HTMLElement>('.highlight')!
    const target = document.getElementById('tour-target')!
    const pr = popup.getBoundingClientRect()
    const hr = hl.getBoundingClientRect()
    const tr = target.getBoundingClientRect()
    const hit = document.elementFromPoint(tr.left + tr.width / 2, tr.top + tr.height / 2)
    return {
      onBody: host.parentNode === document.body,
      dataOpen: host.hasAttribute('data-open'),
      popupNearTarget: Math.abs(pr.bottom - hr.top) <= 24 || Math.abs(hr.bottom - pr.top) <= 24,
      popupInViewport: pr.left >= 0 && pr.top >= 0 && pr.right <= window.innerWidth && pr.bottom <= window.innerHeight,
      holeHitsTarget: hit === target,
    }
  }, HOST_FINDER)
  expect(opened).toEqual({
    onBody: true,
    dataOpen: true,
    popupNearTarget: true,
    popupInViewport: true,
    holeHitsTarget: true,
  })

  // 真实点击高亮孔洞内的目标 → 推进到第二步
  const target = await centerOf(page, '#tour-target')
  await page.mouse.click(target.x, target.y)
  await expect.poll(() => page.evaluate(() => document.getElementById('tour')!.getAttribute('current'))).toBe('1')
  expect(await page.evaluate(() => (window as unknown as { __targetClicks: number }).__targetClicks)).toBe(1)

  // 真实点击「完成」→ 关闭回收宿主并归还焦点
  const nextPt = await page.evaluate((finder) => {
    const host = (eval(finder) as (i: string, c: string) => HTMLElement)('tour', 'tour')
    const r = host.shadowRoot!.querySelector<HTMLElement>('[part="next"]')!.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  }, HOST_FINDER)
  await page.mouse.click(nextPt.x, nextPt.y)
  await page.waitForFunction(() => !document.getElementById('tour')!.hasAttribute('open'))
  await waitHostGone(page, 'tour', 'tour')
  const closed = await page.evaluate(() => ({
    finished: (window as unknown as { __tourFinished: boolean }).__tourFinished,
    focusBack: document.activeElement === document.getElementById('tour-btn'),
    anyInert: !!document.querySelector('[inert]'),
  }))
  expect(closed).toEqual({ finished: true, focusBack: true, anyInert: false })
  expect(consoleOf(page)).toEqual([])
})

test('modal[top-layer] 内嵌 popover / tooltip：默认归入顶层宿主且真实可交互，Esc 逐层退出回收', async ({ page }) => {
  await openFixture(
    page,
    `<oas-modal id="m" top-layer title="顶层模态">
      <div class="row">
        <oas-popover id="m-pop" title="内嵌气泡" content="顶层内气泡正文">
          <button id="m-pop-btn" type="button">内嵌气泡</button>
          <button slot="content" id="m-pop-action" type="button">气泡内按钮</button>
        </oas-popover>
        <oas-tooltip id="m-tip" content="顶层内提示" open-delay="0">
          <button id="m-tip-btn" type="button">内嵌提示</button>
        </oas-tooltip>
      </div>
    </oas-modal>`,
    '__qa_odp_top_layer__',
  )
  await page.evaluate(() => {
    const w = window as unknown as { __mPopClicks: number }
    w.__mPopClicks = 0
    document.getElementById('m-pop-action')!.addEventListener('click', () => {
      w.__mPopClicks++
    })
    document.getElementById('m')!.setAttribute('visible', '')
  })
  await page.waitForFunction(() => {
    const dlg = document.querySelector<HTMLDialogElement>('dialog[data-oas-top-layer-host]')
    return !!dlg?.open
  })

  const popBtn = await centerOf(page, '#m-pop-btn')
  await page.mouse.click(popBtn.x, popBtn.y)
  await waitPortaled(page, 'm-pop', 'popover', '[part="panel"]')
  const popOwner = await page.evaluate((finder) => {
    const host = (eval(finder) as (i: string, c: string) => HTMLElement)('m-pop', 'popover')
    const dlg = document.querySelector('dialog[data-oas-top-layer-host]')
    const panel = host.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!
    const r = panel.getBoundingClientRect()
    return {
      insideTopLayerDialog: host.parentNode === dlg,
      notInert: !host.hasAttribute('inert') && !host.closest('[inert]'),
      visibleInViewport: r.width > 0 && r.top >= 0 && r.bottom <= window.innerHeight,
    }
  }, HOST_FINDER)
  expect(popOwner).toEqual({ insideTopLayerDialog: true, notInert: true, visibleInViewport: true })

  const action = await centerOf(page, '#m-pop-action')
  await page.mouse.click(action.x, action.y)
  expect(await page.evaluate(() => (window as unknown as { __mPopClicks: number }).__mPopClicks)).toBe(1)

  const tipBtn = await centerOf(page, '#m-tip-btn')
  await page.mouse.move(tipBtn.x, tipBtn.y)
  await waitPortaled(page, 'm-tip', 'tooltip', '[part="tip"]')
  expect(
    await page.evaluate((finder) => {
      const host = (eval(finder) as (i: string, c: string) => HTMLElement)('m-tip', 'tooltip')
      return host.parentNode === document.querySelector('dialog[data-oas-top-layer-host]')
    }, HOST_FINDER),
    'tooltip 默认宿主同样归入顶层 dialog',
  ).toBe(true)

  // Esc 逐层退出：先关 tooltip/popover，再关 modal；全部宿主回收
  await page.mouse.move(4, 4)
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.getElementById('m-pop')!.hasAttribute('open'))
  await waitHostGone(page, 'm-pop', 'popover')
  expect(await page.evaluate(() => document.getElementById('m')!.hasAttribute('visible'))).toBe(true)

  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.getElementById('m')!.hasAttribute('visible'))
  await page.waitForFunction(() => !document.querySelector('[data-oas-top-layer-host]'), null, { timeout: 8000 })
  expect(consoleOf(page)).toEqual([])
})

test('默认 portal 打开态直接断连：popover / command / tour 宿主与背景 inert 全部回收零孤儿', async ({ page }) => {
  await openFixture(
    page,
    `<div class="trap-card">
      <oas-popover id="d-pop" modal content="正文"><button type="button">气泡</button></oas-popover>
      <oas-command id="d-cmd" hotkey="false" items='[{"label":"项","value":"a"}]'></oas-command>
      <oas-tour id="d-tour" steps='[{"title":"对话框","mode":"dialog"}]'></oas-tour>
    </div>`,
    '__qa_odp_disconnect__',
  )
  await page.evaluate(() => {
    document.getElementById('d-pop')!.setAttribute('open', '')
    document.getElementById('d-cmd')!.setAttribute('open', '')
    document.getElementById('d-tour')!.setAttribute('open', '')
  })
  await waitPortaled(page, 'd-pop', 'popover', '[part="panel"]')
  await waitPortaled(page, 'd-cmd', 'command', '[part="overlay"]')
  await waitPortaled(page, 'd-tour', 'tour', '.popup')

  await page.evaluate(() => {
    document.getElementById('d-pop')!.remove()
    document.getElementById('d-cmd')!.remove()
    document.getElementById('d-tour')!.remove()
  })
  await page.waitForFunction(
    () =>
      document.querySelectorAll('.oas-portal-popover, .oas-portal-command, .oas-portal-tour').length === 0 &&
      !document.querySelector('[inert]'),
  )
  const scrollUnlocked = await page.evaluate(() =>
    window.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true })),
  )
  expect(scrollUnlocked).toBe(true)
  expect(consoleOf(page)).toEqual([])
})

test('modal 内嵌默认 portal popover：挂载 LIFO 抬升后，修改 content 与切 modal 仍压在模态遮罩之上可命中', async ({
  page,
}) => {
  await openFixture(
    page,
    `<oas-modal id="m-z" title="底层模态">
      <p>模态正文</p>
      <oas-popover id="p-z" title="嵌套气泡" content="初始内容">
        <button id="p-z-btn" type="button">打开嵌套气泡</button>
        <button slot="content" id="p-z-action" type="button">气泡内按钮</button>
      </oas-popover>
    </oas-modal>`,
    '__qa_odp_modal_z__',
  )
  await page.evaluate(() => document.getElementById('m-z')!.setAttribute('visible', ''))
  await waitPortaled(page, 'm-z', 'modal', '[part="dialog"]')

  const btn = await centerOf(page, '#p-z-btn')
  await page.mouse.click(btn.x, btn.y)
  await waitPortaled(page, 'p-z', 'popover', '[part="panel"]')

  const probe = () =>
    page.evaluate((finder) => {
      const find = eval(finder) as (i: string, c: string) => HTMLElement
      const modalHost = find('m-z', 'modal')
      const popHost = find('p-z', 'popover')
      const panel = popHost.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!
      const r = panel.getBoundingClientRect()
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      const modalZ = Number(getComputedStyle(modalHost).zIndex)
      const popZ = Number(getComputedStyle(popHost).zIndex)
      return {
        modalZ,
        popZ,
        aboveModal: Number.isFinite(popZ) && Number.isFinite(modalZ) && popZ > modalZ,
        hitInsidePopover:
          hit != null && (hit === popHost || popHost.contains(hit) || !!popHost.shadowRoot!.contains(hit)),
      }
    }, HOST_FINDER)

  const opened = await probe()
  expect(opened.aboveModal, `挂载后 popover 宿主 z(${opened.popZ}) 应高于 modal 宿主 z(${opened.modalZ})`).toBe(true)
  expect(opened.hitInsidePopover, '面板中心命中 popover 而非模态遮罩').toBe(true)

  // 修改 content 触发复用分支 update：LIFO 抬升不得被名义 calc 覆写抹掉
  await page.evaluate(() => document.getElementById('p-z')!.setAttribute('content', '变更后的内容'))
  await page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res))))
  const afterContent = await probe()
  expect(
    afterContent.aboveModal,
    `改 content 后 popover z(${afterContent.popZ}) 仍高于 modal z(${afterContent.modalZ})`,
  ).toBe(true)
  expect(afterContent.hitInsidePopover, '改 content 后面板中心仍命中 popover').toBe(true)

  // 开态切 modal 再切回：重算层级仍保持 LIFO 在 modal 之上且命中正常
  await page.evaluate(() => document.getElementById('p-z')!.setAttribute('modal', ''))
  const afterModalOn = await probe()
  expect(afterModalOn.aboveModal).toBe(true)
  expect(afterModalOn.hitInsidePopover).toBe(true)
  await page.evaluate(() => document.getElementById('p-z')!.removeAttribute('modal'))
  const afterModalOff = await probe()
  expect(afterModalOff.aboveModal).toBe(true)
  expect(afterModalOff.hitInsidePopover).toBe(true)
  expect(consoleOf(page)).toEqual([])
})

test('modal 焦点陷阱识别子组件默认 portal 宿主：菜单内连续 Tab 经过各项并在合并圈首尾循环，不落地 BODY', async ({
  page,
  browserName,
}) => {
  const items = JSON.stringify([
    { label: '首页', href: '#home' },
    { label: '组件', href: '#comp' },
    { label: '导航', href: '#nav' },
    { label: '数据展示', href: '#data' },
    { label: '当前页' },
  ])
  await openFixture(
    page,
    `<oas-modal id="m-tab" no-close-btn title="普通模态">
      <oas-breadcrumb id="bc-tab" collapsed max-items="3" items='${items}'></oas-breadcrumb>
    </oas-modal>
    <oas-modal id="m-tab-tl" no-close-btn top-layer title="顶层模态">
      <oas-breadcrumb id="bc-tab-tl" collapsed max-items="3" items='${items}'></oas-breadcrumb>
    </oas-modal>
    <oas-modal id="m-tab-off" no-close-btn title="原位对照">
      <oas-breadcrumb id="bc-tab-off" portal="off" collapsed max-items="3" items='${items}'></oas-breadcrumb>
    </oas-modal>`,
    '__qa_odp_modal_tab__',
  )

  const deepFocusInfo = () =>
    page.evaluate(() => {
      let el = document.activeElement as HTMLElement | null
      while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement as HTMLElement
      return {
        isBody: el === document.body || el === null,
        cls: el?.className ?? '',
        part: el?.getAttribute('part') ?? '',
        href: el?.getAttribute('href') ?? '',
        text: el?.textContent?.trim() ?? '',
      }
    })

  /** 显式聚焦 modal 的指定 part 按钮（兼容默认 portal 宿主与组件自身 shadow） */
  const focusModalPart = (modalId: string, part: string) =>
    page.evaluate(
      ({ modalId, part }) => {
        const modal = document.getElementById(modalId)
        if (!modal) throw new Error(`modal 不存在：${modalId}`)
        const find = (root: ShadowRoot | null | undefined) =>
          root?.querySelector<HTMLElement>(`[part="${part}"]`) ?? null
        let target = find(modal.shadowRoot)
        if (!target) {
          const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].find(
            (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === modal,
          ) as (HTMLElement & { shadowRoot: ShadowRoot | null }) | undefined
          target = find(host?.shadowRoot)
        }
        if (!target) throw new Error(`modal ${modalId} 缺少 [part="${part}"]`)
        target.focus()
      },
      { modalId, part },
    )

  for (const mode of [
    { modalId: 'm-tab', bcId: 'bc-tab', topLayer: false },
    { modalId: 'm-tab-tl', bcId: 'bc-tab-tl', topLayer: true },
    { modalId: 'm-tab-off', bcId: 'bc-tab-off', topLayer: false },
  ]) {
    await page.evaluate((id) => document.getElementById(id)!.setAttribute('visible', ''), mode.modalId)
    await page.waitForFunction((id) => {
      const m = document.getElementById(id)!
      const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === m,
      )
      return !!host?.shadowRoot?.querySelector('[part="dialog"]')
    }, mode.modalId)
    const btnPt = await page.evaluate((bcId) => {
      const r = document
        .getElementById(bcId)!
        .shadowRoot!.querySelector<HTMLElement>('.ellipsis-btn')!
        .getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    }, mode.bcId)
    await page.mouse.click(btnPt.x, btnPt.y)
    await page.waitForFunction(
      ({ bcId, topLayer }) => {
        const bc = document.getElementById(bcId)!
        if (bc.hasAttribute('portal') && bc.getAttribute('portal') === 'off') {
          return !!bc.shadowRoot!.querySelector('.ellipsis-dropdown.open')
        }
        const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-breadcrumb')].find(
          (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === bc,
        )
        return (
          !!host?.shadowRoot?.querySelector('.ellipsis-dropdown.open') &&
          (topLayer ? !!host.closest('dialog[open]') : true)
        )
      },
      { bcId: mode.bcId, topLayer: mode.topLayer },
    )

    // 聚焦菜单第 1 项 → 连续 Tab 经过第 2、3 项（不被 modal 陷阱误判逃逸拉回）
    await page.evaluate((bcId) => {
      const bc = document.getElementById(bcId)!
      const host =
        bc.getAttribute('portal') === 'off'
          ? bc.shadowRoot!
          : [...document.querySelectorAll<HTMLElement>('.oas-portal-breadcrumb')].find(
              (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === bc,
            )!.shadowRoot!
      host.querySelectorAll<HTMLElement>('.ellipsis-dropdown a')[0]!.focus()
    }, mode.bcId)

    const inPlace = mode.bcId === 'bc-tab-off'
    if (browserName !== 'webkit') {
      await page.keyboard.press('Tab')
      const s2 = await deepFocusInfo()
      expect(s2.href, `${mode.modalId} 第 1 次 Tab 到第 2 项`).toBe('#nav')
      expect(s2.isBody).toBe(false)

      await page.keyboard.press('Tab')
      const s3 = await deepFocusInfo()
      expect(s3.href, `${mode.modalId} 第 2 次 Tab 到第 3 项`).toBe('#data')
      expect(s3.isBody).toBe(false)
    } else {
      // WebKit 平台惯例「Tab 不遍历 <a href>」（docs/engineering.md §2）：中间项 Tab 不被陷阱误判
      // 逃逸拦截（defaultPrevented=false）；原生 Tab 也不保证跨嵌套 shadow + slot 边界推进焦点，
      // 故不断言具体落点，随后显式聚焦末项/按钮走一致的边界循环契约断言
      await page.evaluate(() => {
        window.addEventListener(
          'keydown',
          (e) => {
            if (e.key === 'Tab')
              (window as unknown as { __odpTabPrevented?: boolean }).__odpTabPrevented = e.defaultPrevented
          },
          { once: true },
        )
      })
      await page.keyboard.press('Tab')
      expect(
        await page.evaluate(() => (window as unknown as { __odpTabPrevented?: boolean }).__odpTabPrevented),
        `${mode.modalId} WebKit 中间菜单项 Tab 不被误判逃逸拦截`,
      ).toBe(false)
      if (inPlace) {
        // WebKit 原生 Tab 不保证跨嵌套 shadow + slot 边界把焦点推到「取消」按钮，此处只断言
        // 组件契约：中间项 Tab 不被劫持（上一断言 defaultPrevented=false）、焦点不落地 BODY
        const sMid = await deepFocusInfo()
        expect(sMid.isBody, `${mode.modalId} WebKit 中间项 Tab 不落地 BODY`).toBe(false)
      }
      await page.evaluate((bcId) => {
        const bc = document.getElementById(bcId)!
        const root =
          bc.getAttribute('portal') === 'off'
            ? bc.shadowRoot!
            : [...document.querySelectorAll<HTMLElement>('.oas-portal-breadcrumb')].find(
                (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === bc,
              )!.shadowRoot!
        root.querySelectorAll<HTMLElement>('.ellipsis-dropdown a')[2]!.focus()
      }, mode.bcId)
    }

    if (!inPlace) {
      // portal 态：菜单末项（合并圈末位）再 Tab → 回合并圈首位（modal 内首个可聚焦链接 #home，非 BODY）
      await page.keyboard.press('Tab')
      await expect.poll(async () => (await deepFocusInfo()).href, { timeout: 3000 }).toBe('#home')
      await expect.poll(async () => (await deepFocusInfo()).isBody, { timeout: 3000 }).toBe(false)

      // 圈首 Shift+Tab：反向回合并圈末位（菜单第 3 项）
      await page.keyboard.press('Shift+Tab')
      await expect.poll(async () => (await deepFocusInfo()).href, { timeout: 3000 }).toBe('#data')
      await expect.poll(async () => (await deepFocusInfo()).isBody, { timeout: 3000 }).toBe(false)
    } else {
      // 原位对照：WebKit 原生 Tab 不遍历 <a href>，且原生 Tab 不保证跨嵌套 shadow + slot 边界
      // 推进焦点（从菜单链接不会可靠落到外层 shadow 的「取消」按钮）；显式聚焦「取消」作为
      // 起点，再验证圈末回绕圈首、圈首反向回绕圈末的确定性契约
      await focusModalPart(mode.modalId, 'cancel')
      await expect.poll(async () => (await deepFocusInfo()).part, { timeout: 3000 }).toBe('cancel')
      await page.keyboard.press('Tab')
      await expect.poll(async () => (await deepFocusInfo()).part, { timeout: 3000 }).toBe('ok')
      await page.keyboard.press('Tab')
      await expect.poll(async () => (await deepFocusInfo()).href, { timeout: 3000 }).toBe('#home')
      await page.keyboard.press('Shift+Tab')
      await expect.poll(async () => (await deepFocusInfo()).part, { timeout: 3000 }).toBe('ok')
    }

    // 菜单第 1 项 Shift+Tab：portal 态回 modal 内圈序前一项（确定按钮）；原位回 … 触发钮
    await page.evaluate((bcId) => {
      const bc = document.getElementById(bcId)!
      const root =
        bc.getAttribute('portal') === 'off'
          ? bc.shadowRoot!
          : [...document.querySelectorAll<HTMLElement>('.oas-portal-breadcrumb')].find(
              (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === bc,
            )!.shadowRoot!
      root.querySelectorAll<HTMLElement>('.ellipsis-dropdown a')[0]!.focus()
    }, mode.bcId)
    await page.keyboard.press('Shift+Tab')
    await expect.poll(async () => (await deepFocusInfo()).isBody, { timeout: 3000 }).toBe(false)
    if (!inPlace) {
      await expect.poll(async () => (await deepFocusInfo()).part, { timeout: 3000 }).toBe('ok')
    } else {
      await expect.poll(async () => (await deepFocusInfo()).cls, { timeout: 3000 }).toContain('ellipsis-btn')
    }

    const modalState = await page.evaluate((id) => {
      const m = document.getElementById(id)! as HTMLElement & { opened: boolean }
      return { visible: m.hasAttribute('visible'), opened: m.opened }
    }, mode.modalId)
    expect(modalState).toEqual({ visible: true, opened: true })

    // 焦点移回菜单内按 Esc：仅收菜单不关 modal，随后关闭 modal 等待宿主全部回收
    await page.evaluate((bcId) => {
      const bc = document.getElementById(bcId)!
      const root =
        bc.getAttribute('portal') === 'off'
          ? bc.shadowRoot!
          : [...document.querySelectorAll<HTMLElement>('.oas-portal-breadcrumb')].find(
              (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === bc,
            )!.shadowRoot!
      root.querySelectorAll<HTMLElement>('.ellipsis-dropdown a')[0]!.focus()
    }, mode.bcId)
    await page.keyboard.press('Escape')
    expect((await deepFocusInfo()).cls).toContain('ellipsis-btn')
    await page.evaluate((id) => document.getElementById(id)!.removeAttribute('visible'), mode.modalId)
    await page.waitForFunction(
      (id) =>
        ![...document.querySelectorAll<HTMLElement>('.oas-portal-modal, .oas-portal-breadcrumb')].some(
          (h) =>
            (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner?.id === id ||
            (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner?.id ===
              `bc-${id.replace('m-', '')}`,
        ),
      mode.modalId,
    )
  }
  expect(consoleOf(page)).toEqual([])
})

test('modal 焦点陷阱让位内层 popover[trap-focus] / [modal]：边界 Tab 在内层循环且 popover 保持打开不误关', async ({
  page,
}) => {
  await openFixture(
    page,
    `<oas-modal id="m-pf" title="普通模态">
      <oas-popover id="pf-pop" trigger="focus" trap-focus>
        <button id="pf-trigger" type="button">聚焦打开</button>
        <button slot="content" id="pf-a" type="button">甲</button>
        <button slot="content" id="pf-b" type="button">乙</button>
      </oas-popover>
    </oas-modal>
    <oas-modal id="m-pf-tl" top-layer title="顶层模态">
      <oas-popover id="pf-pop-tl" trigger="focus" trap-focus>
        <button id="pf-trigger-tl" type="button">聚焦打开</button>
        <button slot="content" id="pf-a-tl" type="button">甲</button>
        <button slot="content" id="pf-b-tl" type="button">乙</button>
      </oas-popover>
    </oas-modal>`,
    '__qa_odp_modal_popover_trap__',
  )

  const deepActiveId = () =>
    page.evaluate(() => {
      let el = document.activeElement as HTMLElement | null
      while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement as HTMLElement
      return el?.id ?? ''
    })

  for (const mode of [
    { modalId: 'm-pf', popId: 'pf-pop', trigId: 'pf-trigger', aId: 'pf-a', bId: 'pf-b' },
    { modalId: 'm-pf-tl', popId: 'pf-pop-tl', trigId: 'pf-trigger-tl', aId: 'pf-a-tl', bId: 'pf-b-tl' },
  ]) {
    await page.evaluate((id) => document.getElementById(id)!.setAttribute('visible', ''), mode.modalId)
    await page.waitForFunction((id) => {
      const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].find(
        (h) =>
          (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === document.getElementById(id),
      )
      return !!host?.shadowRoot?.querySelector('[part="dialog"]')
    }, mode.modalId)

    for (const trigger of ['focus', 'click'] as const) {
      for (const trapMode of ['trap-focus', 'modal'] as const) {
        await page.evaluate(
          ({ popId, trigId, trigger, trapMode }) => {
            const pop = document.getElementById(popId)!
            pop.setAttribute('trigger', trigger)
            pop.toggleAttribute('trap-focus', trapMode === 'trap-focus')
            pop.toggleAttribute('modal', trapMode === 'modal')
            if (trigger === 'focus') document.getElementById(trigId)!.focus()
          },
          { ...mode, trigger, trapMode },
        )
        if (trigger === 'click') {
          await page.evaluate((trigId) => document.getElementById(trigId)!.click(), mode.trigId)
        }
        await page.waitForFunction((popId) => document.getElementById(popId)!.hasAttribute('open'), mode.popId)

        // 末项 Tab → 内层首项，popover 不误关
        await page.evaluate((bId) => document.getElementById(bId)!.focus(), mode.bId)
        await page.keyboard.press('Tab')
        expect(await deepActiveId(), `${mode.modalId} ${trigger}/${trapMode} 末项 Tab 回内层首项`).toBe(mode.aId)
        expect(
          await page.evaluate((popId) => document.getElementById(popId)!.hasAttribute('open'), mode.popId),
          `${mode.modalId} ${trigger}/${trapMode} 末项 Tab 后 popover 保持打开`,
        ).toBe(true)

        // 首项 Shift+Tab → 内层末项，popover 不误关
        await page.keyboard.press('Shift+Tab')
        expect(await deepActiveId(), `${mode.modalId} ${trigger}/${trapMode} 首项 Shift+Tab 回内层末项`).toBe(mode.bId)
        expect(
          await page.evaluate((popId) => document.getElementById(popId)!.hasAttribute('open'), mode.popId),
          `${mode.modalId} ${trigger}/${trapMode} 首项 Shift+Tab 后 popover 保持打开`,
        ).toBe(true)

        if (trigger === 'click') {
          // click 触发：Esc 收 popover 且不连带关 modal
          await page.keyboard.press('Escape')
        } else {
          // focus 触发：焦点移回 modal 关闭钮（focusout 收 popover，不归焦触发器防 focus 重开）
          await page.evaluate((modalId) => {
            const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].find(
              (h) =>
                (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner ===
                document.getElementById(modalId),
            )!
            host.shadowRoot!.querySelector<HTMLElement>('[part="close"]')!.focus()
          }, mode.modalId)
        }
        await page.waitForFunction((popId) => !document.getElementById(popId)!.hasAttribute('open'), mode.popId)
        expect(await page.evaluate((id) => document.getElementById(id)!.hasAttribute('visible'), mode.modalId)).toBe(
          true,
        )
      }
    }

    await page.evaluate((id) => document.getElementById(id)!.removeAttribute('visible'), mode.modalId)
    await page.waitForFunction(
      (id) =>
        ![...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].some(
          (h) =>
            (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner ===
            document.getElementById(id),
        ),
      mode.modalId,
    )
  }
  expect(consoleOf(page)).toEqual([])
})

test('嵌套 modal 被外层默认 portal 搬移重连后：Tab 回绕 / Enter 确认 / Esc 只关内层且反复开关零重复监听', async ({
  page,
}) => {
  await openFixture(
    page,
    `<oas-modal id="m-nest-outer" title="外层模态">
      <oas-modal id="m-nest-inner" confirm-on-enter title="内层模态">
        <div id="nest-inner-box" tabindex="0">非按钮焦点</div>
      </oas-modal>
    </oas-modal>
    <oas-modal id="m-nest-off-outer" portal="off" title="原位外层">
      <oas-modal id="m-nest-off-inner" confirm-on-enter title="原位内层">
        <div id="nest-off-box" tabindex="0">非按钮焦点</div>
      </oas-modal>
    </oas-modal>`,
    '__qa_odp_nested_modal_reconnect__',
  )

  const deepFocus = () =>
    page.evaluate(() => {
      let el = document.activeElement as HTMLElement | null
      while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement as HTMLElement
      return { isBody: el === document.body || el === null, part: el?.getAttribute('part') ?? '', id: el?.id ?? '' }
    })
  const dialogReady = (id: string) => {
    const el = document.getElementById(id)!
    if (!el.hasAttribute('visible')) return false
    const host =
      el.getAttribute('portal') === 'off'
        ? el
        : [...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].find(
            (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
          )
    return !!host?.shadowRoot?.querySelector('[part="dialog"]')
  }
  const waitDialogReady = (id: string) => page.waitForFunction(dialogReady, id)
  const waitClosed = (id: string) =>
    page.waitForFunction((mid) => {
      const el = document.getElementById(mid) as (HTMLElement & { closing?: boolean }) | null
      return !el || (!el.hasAttribute('visible') && !el.closing)
    }, id)

  for (const mode of [
    { outerId: 'm-nest-outer', innerId: 'm-nest-inner', boxId: 'nest-inner-box' },
    { outerId: 'm-nest-off-outer', innerId: 'm-nest-off-inner', boxId: 'nest-off-box' },
  ]) {
    await page.evaluate((id) => {
      const inner = document.getElementById(id === 'm-nest-outer' ? 'm-nest-inner' : 'm-nest-off-inner')!
      ;(window as unknown as { __nestOkCount?: number }).__nestOkCount = 0
      inner.addEventListener('oas-ok', () => {
        ;(window as unknown as { __nestOkCount?: number }).__nestOkCount!++
      })
      document.getElementById(id)!.setAttribute('visible', '')
    }, mode.outerId)
    await waitDialogReady(mode.outerId)

    await page.evaluate((id) => document.getElementById(id)!.setAttribute('visible', ''), mode.innerId)
    await waitDialogReady(mode.innerId)

    // Tab 在 inner 圈末回绕，不掉 BODY
    await page.evaluate((innerId) => {
      const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].find(
        (h) =>
          (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner ===
          document.getElementById(innerId),
      )!
      host.shadowRoot!.querySelector<HTMLElement>('[part="ok"]')!.focus()
    }, mode.innerId)
    await page.keyboard.press('Tab')
    const afterTab = await deepFocus()
    expect(afterTab.isBody, `${mode.innerId} Tab 不落地 BODY`).toBe(false)
    expect(afterTab.part).not.toBe('ok')

    // 非按钮焦点按 Enter：confirm-on-enter 派发 oas-ok 并关闭内层
    await page.evaluate((boxId) => document.getElementById(boxId)!.focus(), mode.boxId)
    await page.keyboard.press('Enter')
    await page.waitForFunction((id) => !document.getElementById(id)!.hasAttribute('visible'), mode.innerId)
    expect(await page.evaluate(() => (window as unknown as { __nestOkCount?: number }).__nestOkCount)).toBe(1)
    expect(await page.evaluate((id) => document.getElementById(id)!.hasAttribute('visible'), mode.outerId)).toBe(true)

    // 反复开关外层 3 次（触发 inner 随外层 portal 拆/建反复断连重连）
    for (let i = 0; i < 3; i++) {
      await page.evaluate((id) => document.getElementById(id)!.removeAttribute('visible'), mode.outerId)
      await waitClosed(mode.outerId)
      await page.evaluate((id) => document.getElementById(id)!.setAttribute('visible', ''), mode.outerId)
      await waitDialogReady(mode.outerId)
    }

    // 重开内层：Enter 恰好再触发一次 oas-ok（无重复监听），再开按 Esc 只关内层
    await page.evaluate((id) => document.getElementById(id)!.setAttribute('visible', ''), mode.innerId)
    await waitDialogReady(mode.innerId)
    await page.evaluate((boxId) => document.getElementById(boxId)!.focus(), mode.boxId)
    await page.keyboard.press('Enter')
    await page.waitForFunction((id) => !document.getElementById(id)!.hasAttribute('visible'), mode.innerId)
    expect(await page.evaluate(() => (window as unknown as { __nestOkCount?: number }).__nestOkCount)).toBe(2)

    await page.evaluate((id) => document.getElementById(id)!.setAttribute('visible', ''), mode.innerId)
    await waitDialogReady(mode.innerId)
    await page.keyboard.press('Escape')
    await page.waitForFunction((id) => !document.getElementById(id)!.hasAttribute('visible'), mode.innerId)
    expect(await page.evaluate((id) => document.getElementById(id)!.hasAttribute('visible'), mode.outerId)).toBe(true)

    await page.evaluate((id) => document.getElementById(id)!.removeAttribute('visible'), mode.outerId)
    await waitClosed(mode.outerId)
  }
  expect(consoleOf(page)).toEqual([])
})

test('modal 关闭边沿级联收起子浮层：breadcrumb / popover / select / tree-select 双模 / tooltip / hover-card 开态直关 modal 零孤儿宿主', async ({
  page,
}) => {
  const items = JSON.stringify([
    { label: '首页', href: '#home' },
    { label: '组件', href: '#comp' },
    { label: '导航', href: '#nav' },
    { label: '当前页' },
  ])
  const options = JSON.stringify([
    { label: '苹果', value: 'apple' },
    { label: '香蕉', value: 'banana' },
  ])
  const treeOptions = JSON.stringify([{ label: '前端', value: 'fe', children: [{ label: '框架', value: 'fw' }] }])
  const modalBody = (p: string) => `
    <oas-breadcrumb id="${p}-bc" collapsed max-items="2" items='${items}'></oas-breadcrumb>
    <oas-popover id="${p}-popover"><button id="${p}-popover-btn" type="button">pop</button><span slot="content">pop 内容</span></oas-popover>
    <oas-select id="${p}-select" options='${options}' placeholder="选择"></oas-select>
    <oas-tree-select id="${p}-tree-select" options='${treeOptions}' placeholder="选择技术栈"></oas-tree-select>
    <oas-tooltip id="${p}-tooltip" content="提示"><button id="${p}-tooltip-btn" type="button">tip</button></oas-tooltip>
    <oas-hover-card id="${p}-hover-card"><button id="${p}-hover-card-btn" type="button">hc</button><span slot="content">hc 内容</span></oas-hover-card>`
  await openFixture(
    page,
    `<oas-modal id="co-plain" title="普通模态">${modalBody('co-plain')}</oas-modal>
     <oas-modal id="co-tl" top-layer title="顶层模态">${modalBody('co-tl')}</oas-modal>
     <oas-modal id="co-off" portal="off" title="原位模态">${modalBody('co-off')}</oas-modal>`,
    '__qa_odp_modal_cascade_close__',
  )

  const dialogReady = (id: string) => {
    const el = document.getElementById(id)!
    if (!el.hasAttribute('visible')) return false
    const host =
      el.getAttribute('portal') === 'off'
        ? el
        : [...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].find(
            (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
          )
    return !!host?.shadowRoot?.querySelector('[part="dialog"]')
  }

  for (const modalId of ['co-plain', 'co-tl', 'co-off']) {
    for (const comp of [
      'breadcrumb',
      'popover',
      'select',
      'tree-select',
      'tree-select-ctrl',
      'tooltip',
      'hover-card',
    ] as const) {
      await page.evaluate((id) => document.getElementById(id)!.setAttribute('visible', ''), modalId)
      await page.waitForFunction(dialogReady, modalId)

      const isTreeSelect = comp === 'tree-select' || comp === 'tree-select-ctrl'
      const hostClass = isTreeSelect ? 'tree-select' : comp
      const ownerId = `${modalId}-${comp === 'breadcrumb' ? 'bc' : isTreeSelect ? 'tree-select' : comp}`
      if (comp === 'tree-select-ctrl') {
        await page.evaluate((id) => {
          const owner = document.getElementById(id)!
          ;(window as unknown as { __tsOpenChange?: number }).__tsOpenChange = 0
          owner.addEventListener('oas-open-change', () => {
            ;(window as unknown as { __tsOpenChange?: number }).__tsOpenChange!++
          })
          owner.setAttribute('open', '')
        }, ownerId)
      } else {
        const pt = await page.evaluate(
          ({ ownerId, comp, isTreeSelect }) => {
            const owner = document.getElementById(ownerId)!
            const trigger =
              comp === 'breadcrumb'
                ? owner.shadowRoot!.querySelector<HTMLElement>('.ellipsis-btn')!
                : comp === 'select' || isTreeSelect
                  ? owner.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!
                  : owner.querySelector<HTMLElement>('button')!
            const r = trigger.getBoundingClientRect()
            return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
          },
          { ownerId, comp, isTreeSelect },
        )
        if (comp === 'tooltip' || comp === 'hover-card') await page.mouse.move(pt.x, pt.y)
        else await page.mouse.click(pt.x, pt.y)
      }

      await page.waitForFunction(
        ({ ownerId, hostClass, comp, isTreeSelect }) => {
          const owner = document.getElementById(ownerId)!
          const opened =
            comp === 'breadcrumb'
              ? owner.shadowRoot!.querySelector('.ellipsis-btn')!.getAttribute('aria-expanded') === 'true'
              : comp === 'select' || isTreeSelect
                ? owner.shadowRoot!.querySelector('[part="trigger"]')!.getAttribute('aria-expanded') === 'true'
                : owner.hasAttribute('open')
          return opened && !!document.querySelector(`.oas-portal-${hostClass}`)
        },
        { ownerId, hostClass, comp, isTreeSelect },
        { timeout: 8000 },
      )

      // 子浮层开着直接关 modal：等关闭动画结束 + 300ms 后零孤儿宿主、零可见浮层、tree-select 零回声事件
      await page.evaluate(
        ({ modalId, isTreeSelect }) => {
          if (isTreeSelect) (window as unknown as { __tsOpenChange?: number }).__tsOpenChange = 0
          document.getElementById(modalId)!.removeAttribute('visible')
        },
        { modalId, isTreeSelect },
      )
      await page.waitForFunction(
        ({ modalId, hostClass }) => {
          const m = document.getElementById(modalId) as HTMLElement & { closing?: boolean }
          return !m.hasAttribute('visible') && !m.closing && !document.querySelector(`.oas-portal-${hostClass}`)
        },
        { modalId, hostClass },
        { timeout: 8000 },
      )
      await page.evaluate(() => new Promise<void>((resolve) => setTimeout(resolve, 300)))
      const residue = await page.evaluate((isTreeSelect) => {
        const hosts = [...document.querySelectorAll<HTMLElement>('body > [class*="oas-portal-"]')]
        return {
          hostCount: hosts.length,
          visiblePanels: hosts.filter((h) => {
            const r = h.getBoundingClientRect()
            return r.width > 0 && r.height > 0 && getComputedStyle(h).display !== 'none'
          }).length,
          tsEvents: isTreeSelect ? ((window as unknown as { __tsOpenChange?: number }).__tsOpenChange ?? -1) : 0,
        }
      }, isTreeSelect)
      expect(residue, `${modalId} 直关 ${comp} 后零孤儿宿主`).toEqual({ hostCount: 0, visiblePanels: 0, tsEvents: 0 })
    }
  }
  expect(consoleOf(page)).toEqual([])
})

test('全屏自动迁移：默认 portal 宿主随 fullscreenchange 迁入/迁出全屏元素且保引用保焦点，显式 append-to 不迁移', async ({
  page,
}) => {
  await openFixture(
    page,
    `<div id="fs-stage" style="position:relative;width:100%;height:60vh;padding:24px;box-sizing:border-box">
      <oas-popover id="fs-pop" title="全屏迁移" content="正文">
        <button id="fs-pop-btn" type="button">全屏气泡</button>
        <button slot="content" id="fs-pop-action" type="button">面板内按钮</button>
      </oas-popover>
      <oas-popover id="fs-pop-exp" append-to="body" title="显式目标" content="不随全屏迁移">
        <button id="fs-pop-exp-btn" type="button">显式气泡</button>
      </oas-popover>
    </div>
    <button id="enter-fs" type="button" style="position:fixed;bottom:8px;right:8px">进入全屏</button>`,
    '__qa_odp_fullscreen__',
  )
  await page.evaluate(() => {
    document.getElementById('enter-fs')!.addEventListener('click', () => {
      void document.getElementById('fs-stage')!.requestFullscreen()
    })
  })

  // 真实点击供 transient activation 进入全屏
  await page.click('#enter-fs')
  await page.waitForFunction(() => document.fullscreenElement === document.getElementById('fs-stage'))

  // 全屏内打开默认 portal popover：宿主自动挂入全屏元素
  await page.click('#fs-pop-btn')
  await waitPortaled(page, 'fs-pop', 'popover', '[part="panel"]')
  await page.evaluate((finder) => {
    const host = (eval(finder) as (i: string, c: string) => HTMLElement)('fs-pop', 'popover')
    const w = window as unknown as { __fsPanelRef: Element | null }
    w.__fsPanelRef = host.shadowRoot!.querySelector('[part="panel"]')
    document.getElementById('fs-pop-action')!.focus()
  }, HOST_FINDER)

  const inFs = await page.evaluate((finder) => {
    const host = (eval(finder) as (i: string, c: string) => HTMLElement)('fs-pop', 'popover')
    const stage = document.getElementById('fs-stage')!
    return {
      hostInStage: host.parentNode === stage,
      panelVisible: host.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!.getBoundingClientRect().width > 0,
      deepFocusId: document.activeElement?.id ?? '',
    }
  }, HOST_FINDER)
  expect(inFs).toEqual({ hostInStage: true, panelVisible: true, deepFocusId: 'fs-pop-action' })

  // 开态退出全屏：宿主无损迁回 body，面板引用不变，焦点不丢
  await page.evaluate(() => document.exitFullscreen())
  await page.waitForFunction(() => document.fullscreenElement === null)
  await expect
    .poll(() =>
      page.evaluate((finder) => {
        const host = (eval(finder) as (i: string, c: string) => HTMLElement)('fs-pop', 'popover')
        const w = window as unknown as { __fsPanelRef: Element | null }
        return {
          hostOnBody: host.parentNode === document.body,
          samePanel: host.shadowRoot!.querySelector('[part="panel"]') === w.__fsPanelRef,
          stillOpen: document.getElementById('fs-pop')!.hasAttribute('open'),
          deepFocusId: document.activeElement?.id ?? '',
        }
      }, HOST_FINDER),
    )
    .toEqual({ hostOnBody: true, samePanel: true, stillOpen: true, deepFocusId: 'fs-pop-action' })

  // 关闭默认 popover 后再进全屏：显式 append-to="body" 对照组不迁入全屏元素
  await page.keyboard.press('Escape')
  await waitHostGone(page, 'fs-pop', 'popover')
  await page.click('#enter-fs')
  await page.waitForFunction(() => document.fullscreenElement === document.getElementById('fs-stage'))
  await page.click('#fs-pop-exp-btn')
  await waitPortaled(page, 'fs-pop-exp', 'popover', '[part="panel"]')
  expect(
    await page.evaluate((finder) => {
      const host = (eval(finder) as (i: string, c: string) => HTMLElement)('fs-pop-exp', 'popover')
      return host.parentNode === document.body
    }, HOST_FINDER),
    '显式 append-to="body" 尊重调用方目标，不被全屏劫持',
  ).toBe(true)
  await page.evaluate(() => document.exitFullscreen())
  await page.waitForFunction(() => document.fullscreenElement === null)
  await page.keyboard.press('Escape')
  await waitHostGone(page, 'fs-pop-exp', 'popover')
  expect(consoleOf(page)).toEqual([])
})

test('portal="off" 对照：hover-card 与 command 原位留在组件 shadow、不建 body 宿主且交互回焦正常', async ({ page }) => {
  await openFixture(
    page,
    `<div style="padding:24px">
      <oas-hover-card id="hc-off" portal="off" open-delay="0" close-delay="100" title="原位卡片">
        <button id="hc-off-btn" type="button">原位悬停卡</button>
        <button slot="content" id="hc-off-action" type="button">卡内操作</button>
      </oas-hover-card>
      <button id="cmd-off-btn" type="button">原位命令</button>
      <oas-command id="cmd-off" portal="off" hotkey="false"
        items='[{"label":"新建文件","value":"new"},{"label":"打开文件","value":"open"}]'></oas-command>
    </div>`,
    '__qa_odp_portal_off__',
  )
  await page.evaluate(() => {
    const w = window as unknown as { __offHcClicks: number; __offCmdSelected: string }
    w.__offHcClicks = 0
    w.__offCmdSelected = ''
    document.getElementById('hc-off-action')!.addEventListener('click', () => {
      w.__offHcClicks++
    })
    document.getElementById('cmd-off-btn')!.addEventListener('click', () => {
      document.getElementById('cmd-off')!.setAttribute('open', '')
    })
    document.getElementById('cmd-off')!.addEventListener('oas-select', (e) => {
      w.__offCmdSelected = (e as CustomEvent<{ value: string }>).detail.value
    })
  })

  // hover-card[portal="off"]：真实悬停打开驻留组件 shadow，卡内可点，移出关闭
  await page.hover('#hc-off-btn')
  await page.waitForFunction(
    () =>
      document.getElementById('hc-off')!.shadowRoot!.querySelector('[part="card"]')?.getAttribute('aria-hidden') ===
      'false',
  )
  const hcOpen = await page.evaluate(() => {
    const owner = document.getElementById('hc-off')!
    const card = owner.shadowRoot!.querySelector<HTMLElement>('[part="card"]')!
    const action = owner.querySelector<HTMLElement>('#hc-off-action')!
    const cr = card.getBoundingClientRect()
    return {
      inlineCard: !!card && cr.width > 0,
      actionInOwner: !!action,
      portalHosts: document.querySelectorAll('.oas-portal-hover-card').length,
    }
  })
  expect(hcOpen).toEqual({ inlineCard: true, actionInOwner: true, portalHosts: 0 })
  await page.hover('#hc-off-action')
  const offAction = await centerOf(page, '#hc-off-action')
  await page.mouse.click(offAction.x, offAction.y)
  expect(await page.evaluate(() => (window as unknown as { __offHcClicks: number }).__offHcClicks)).toBe(1)
  await page.mouse.move(4, page.viewportSize()!.height - 4)
  await page.waitForFunction(() => !document.getElementById('hc-off')!.hasAttribute('open'))

  // command[portal="off"]：打开驻留组件 shadow、聚焦搜索框、背景屏蔽自身豁免，Esc 关闭回焦
  await page.locator('#cmd-off-btn').focus()
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => document.getElementById('cmd-off')!.hasAttribute('open'))
  const cmdOpen = await page.evaluate(() => {
    const owner = document.getElementById('cmd-off')!
    const search = owner.shadowRoot!.querySelector<HTMLInputElement>('[part="search"]')!
    return {
      inlineOverlay: !!owner.shadowRoot!.querySelector('[part="overlay"]'),
      searchFocused: owner.shadowRoot!.activeElement === search,
      selfExempt: !owner.hasAttribute('inert'),
      triggerInert: document.getElementById('cmd-off-btn')!.hasAttribute('inert'),
      portalHosts: document.querySelectorAll('.oas-portal-command').length,
    }
  })
  expect(cmdOpen).toEqual({
    inlineOverlay: true,
    searchFocused: true,
    selfExempt: true,
    triggerInert: true,
    portalHosts: 0,
  })
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.getElementById('cmd-off')!.hasAttribute('open'))
  await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe('cmd-off-btn')
  expect(
    await page.evaluate(
      () =>
        document.querySelectorAll('.oas-portal-hover-card, .oas-portal-command').length === 0 &&
        !document.querySelector('[inert]'),
    ),
  ).toBe(true)
  expect(consoleOf(page)).toEqual([])
})
