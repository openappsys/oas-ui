// 复核回归：color-picker——一期增强缺陷固化断言。
// 覆盖：右缘窄容器触发面板不再撑横向滚动/被祖先裁切（FD3 复现场景）、
// 触发器贴近视口底部时面板向上翻转完整落位（下缘不足上弹）、
// 真实浏览器 slot 触发器点击穿透、alpha 滑杆 8 位 hex 回写、
// clearable 清除链路（oas-clear + 空态占位 + demo 可见反馈）、
// hex 输入非法红框不生效、readonly 拒开、受控 open 双向 oas-open-change、
// Vue demo 属性存活。

import { test, expect } from '@playwright/test'
import { up } from './helpers'

// color-picker 浮层缺省 portal（面板搬入 body 级宿主，shadow 内原位查询失效）。本文件是
// 既有原位行为基线验证（fixed 接口/翻转/夹取与面板挂载位置无关），统一 patch portal=off
// 维持原位路径（patch 块与 cdn-i18n.spec.ts 同源；portal 专项见 color-picker-portal.spec.ts）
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
  'oas-color-picker',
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
    // 穿透 open shadow（组件内部动态创建，如 schema-form）：document 层
    // MutationObserver 不跨 shadow 边界 → attachShadow hook + 递归穿透所有 open shadow 且观察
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

test('color-picker 右缘触发：面板 fixed 视口内、不撑横向滚动条、不被 overflow 祖先裁切', async ({ page }) => {
  await page.goto('/components/color-picker.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#cp-edge')

  const noHScroll = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)
  expect(await noHScroll(), '打开前页面不应有横向滚动').toBe(true)

  await page.evaluate(() => {
    const el = document.querySelector('#cp-edge')!
    const trigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLElement
    trigger.click()
  })
  await page.waitForFunction(
    () =>
      document.querySelector('#cp-edge')?.shadowRoot?.querySelector('[part="panel"]')?.classList.contains('open') ===
      true,
    null,
    { timeout: 5000 },
  )

  const geom = await page.evaluate(() => {
    const el = document.querySelector('#cp-edge')!
    const panel = el.shadowRoot!.querySelector('[part="panel"]')!
    const r = panel.getBoundingClientRect()
    return {
      placement: panel.getAttribute('data-placement'),
      left: r.left,
      right: r.right,
      width: r.width,
      vw: window.innerWidth,
      panelDisplay: getComputedStyle(panel as Element).display,
      // 面板挂在 trigger 所在 shadow 内、position: fixed（不在 overflow:hidden 祖先的流内）
      clippedByAncestor: r.width <= 0,
    }
  })
  expect(geom.clippedByAncestor).toBe(false)
  expect(geom.panelDisplay).toBe('block')
  expect(geom.width).toBeGreaterThan(200)
  expect(geom.right).toBeLessThanOrEqual(geom.vw)
  expect(await noHScroll(), '面板打开后页面仍不应有横向滚动（FD3 回归）').toBe(true)
})

test('color-picker 触发器贴近视口底部：面板向上翻转完整落位（下缘不足上弹）', async ({ page }) => {
  await page.goto('/components/color-picker.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#cp-2d')

  // 滚动使触发器贴近视口底边：下方剩余空间不足以容纳面板 → 应沿主轴向上翻转
  await page.evaluate(() => {
    const el = document.querySelector('#cp-2d')!
    const trig = el.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!
    trig.scrollIntoView({ block: 'end' })
    const r = trig.getBoundingClientRect()
    const delta = r.bottom - (window.innerHeight - 40)
    if (Math.abs(delta) > 1) window.scrollBy(0, delta)
  })
  const before = await page.evaluate(() => {
    const el = document.querySelector('#cp-2d')!
    const trig = el.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!
    const r = trig.getBoundingClientRect()
    return { bottom: r.bottom, vh: window.innerHeight }
  })
  expect(before.vh - before.bottom, '触发器应贴近视口底部（下方剩余 < 80px）').toBeLessThan(80)

  await page.evaluate(() => {
    const el = document.querySelector('#cp-2d')!
    el.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!.click()
  })
  await page.waitForFunction(
    () =>
      document.querySelector('#cp-2d')?.shadowRoot?.querySelector('[part="panel"]')?.classList.contains('open') ===
      true,
    null,
    { timeout: 5000 },
  )
  const geom = await page.evaluate(() => {
    const el = document.querySelector('#cp-2d')!
    const panel = el.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!
    const trig = el.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!
    const pr = panel.getBoundingClientRect()
    const tr = trig.getBoundingClientRect()
    return {
      placement: panel.getAttribute('data-placement'),
      panelTop: pr.top,
      panelBottom: pr.bottom,
      triggerTop: tr.top,
      vh: window.innerHeight,
    }
  })
  expect(geom.placement, '下缘不足应翻转上弹（data-placement=top）').toBe('top')
  expect(geom.panelTop, '面板顶不应越出视口').toBeGreaterThanOrEqual(0)
  expect(geom.panelBottom, '面板应完整在视口内').toBeLessThanOrEqual(geom.vh)
  expect(geom.panelBottom, '上弹后面板应位于触发器上方').toBeLessThanOrEqual(geom.triggerTop)
})

test('color-picker 真实浏览器：slot 自定义触发器点击沿 slot 冒泡打开面板', async ({ page }) => {
  await page.goto('/components/color-picker.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#cp-slot')

  const custom = page.locator('#cp-slot span[slot="trigger"]')
  await expect(custom).toHaveCount(1)
  await custom.click()
  await page.waitForFunction(() => document.querySelector('#cp-slot')?.hasAttribute('open') === true, null, {
    timeout: 5000,
  })
  expect(await page.evaluate(() => document.querySelector('#cp-slot')?.hasAttribute('open'))).toBe(true)
})

test('color-picker alpha 滑杆拖动：值回写 8 位 hex，触发器文本同步（show-alpha demo）', async ({ page }) => {
  await page.goto('/components/color-picker.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#cp-alpha')

  await page.evaluate(() => {
    const el = document.querySelector('#cp-alpha')!
    ;(el.shadowRoot!.querySelector('[part="trigger"]') as HTMLElement).click()
  })
  await page.waitForFunction(
    () =>
      document.querySelector('#cp-alpha')?.shadowRoot?.querySelector('[part="panel"]')?.classList.contains('open') ===
      true,
    null,
    { timeout: 5000 },
  )
  await page.evaluate(() => {
    const el = document.querySelector('#cp-alpha')!
    const alpha = el.shadowRoot!.querySelector('.alpha') as HTMLInputElement
    alpha.value = '25'
    alpha.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await page.waitForFunction(() => document.querySelector('#cp-alpha')?.getAttribute('value') === '#0b6cff40', null, {
    timeout: 5000,
  })
  const text = await page.evaluate(() =>
    document.querySelector('#cp-alpha')?.shadowRoot?.querySelector('.hex-text')?.textContent?.trim(),
  )
  expect(text).toBe('#0b6cff40')
})

test('color-picker clearable：oas-clear + 空态占位 + demo 可见反馈', async ({ page }) => {
  await page.goto('/components/color-picker.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#cp-clear')

  await page.evaluate(() => {
    const el = document.querySelector('#cp-clear')!
    ;(el.shadowRoot!.querySelector('[part="trigger"]') as HTMLElement).click()
  })
  await page.waitForFunction(
    () =>
      document.querySelector('#cp-clear')?.shadowRoot?.querySelector('[part="panel"]')?.classList.contains('open') ===
      true,
    null,
    { timeout: 5000 },
  )
  await page.evaluate(() => {
    const el = document.querySelector('#cp-clear')!
    ;(el.shadowRoot!.querySelector('[part="clear"]') as HTMLElement).click()
  })
  await page.waitForFunction(() => document.querySelector('#cp-clear')?.hasAttribute('value') === false, null, {
    timeout: 5000,
  })
  const state = await page.evaluate(() => {
    const el = document.querySelector('#cp-clear')!
    const text = el.shadowRoot!.querySelector('.hex-text')!
    return {
      placeholder: text.classList.contains('placeholder'),
      feedback: document.querySelector('#cp-clear-output')?.textContent ?? '',
      clearStillInDom: el.shadowRoot!.querySelector('[part="clear"]')?.hasAttribute('hidden') === true,
    }
  })
  expect(state.placeholder, '清空后触发文本应为「未选择」占位态').toBe(true)
  expect(state.feedback).toContain('oas-clear')
  expect(state.feedback).toContain('#16a34a')
  expect(state.clearStillInDom, '空值时 clear 按钮应隐藏').toBe(true)
})

test('color-picker hex 输入：非法值红框不生效，合法值提交并派发', async ({ page }) => {
  await page.goto('/components/color-picker.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#cp-event')

  await page.evaluate(() => {
    const el = document.querySelector('#cp-event')!
    ;(el.shadowRoot!.querySelector('[part="trigger"]') as HTMLElement).click()
  })
  await page.waitForFunction(
    () =>
      document.querySelector('#cp-event')?.shadowRoot?.querySelector('[part="panel"]')?.classList.contains('open') ===
      true,
    null,
    { timeout: 5000 },
  )

  // 非法：红框 + aria-invalid，组件值不变
  await page.evaluate(() => {
    const el = document.querySelector('#cp-event')!
    const input = el.shadowRoot!.querySelector('[part="hex-input"]') as HTMLInputElement
    input.value = 'zzz'
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  const invalid = await page.evaluate(() => {
    const el = document.querySelector('#cp-event')!
    const input = el.shadowRoot!.querySelector('[part="hex-input"]')!
    return {
      invalidClass: input.classList.contains('invalid'),
      ariaInvalid: input.getAttribute('aria-invalid'),
      value: el.getAttribute('value'),
    }
  })
  expect(invalid.invalidClass).toBe(true)
  expect(invalid.ariaInvalid).toBe('true')
  expect(invalid.value).toBe('#0b6cff')

  // 合法：提交 + demo 事件反馈可见
  await page.evaluate(() => {
    const el = document.querySelector('#cp-event')!
    const input = el.shadowRoot!.querySelector('[part="hex-input"]') as HTMLInputElement
    input.value = '#336699'
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await page.waitForFunction(() => document.querySelector('#cp-event')?.getAttribute('value') === '#336699', null, {
    timeout: 5000,
  })
  const ok = await page.evaluate(() => {
    const el = document.querySelector('#cp-event')!
    const input = el.shadowRoot!.querySelector('[part="hex-input"]')!
    return {
      invalidClass: input.classList.contains('invalid'),
      feedback: document.querySelector('#cp-output')?.textContent ?? '',
    }
  })
  expect(ok.invalidClass).toBe(false)
  expect(ok.feedback).toBe('oas-change: #336699')
})

test('color-picker 受控 open：外部按钮开/关静默、内部交互派发；readonly 拒开', async ({ page }) => {
  await page.goto('/components/color-picker.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#cp-ctrl')
  await up(page, '#cp-readonly')

  // 独立计数器（不依赖 demo 文案，避免被静默提示覆盖导致恒真）
  await page.evaluate(() => {
    ;(window as any).__cpOpenCount = 0
    document.querySelector('#cp-ctrl')!.addEventListener('oas-open-change', () => {
      ;(window as any).__cpOpenCount++
    })
    ;(document.querySelector('#cp-open-btn') as HTMLElement).click()
  })
  await page.waitForFunction(() => document.querySelector('#cp-ctrl')?.hasAttribute('open') === true, null, {
    timeout: 5000,
  })
  // 外部写属性为同步吸收：若误派发此刻已入列，立即读取
  expect(await page.evaluate(() => (window as any).__cpOpenCount), '宿主外部写 open 不回派事件').toBe(0)

  // 受控态下内部交互（点击触发器请求关闭）仍派发事件
  await page.evaluate(() => {
    const el = document.querySelector('#cp-ctrl')!
    ;(el.shadowRoot!.querySelector('[part="trigger"]') as HTMLElement).click()
  })
  await page.waitForFunction(
    () => (document.querySelector('#cp-ctrl-output')?.textContent ?? '').includes('oas-open-change: false'),
    null,
    { timeout: 5000 },
  )
  expect(await page.evaluate(() => (window as any).__cpOpenCount), '内部交互仍派发一次').toBe(1)

  await page.evaluate(() => {
    ;(document.querySelector('#cp-close-btn') as HTMLElement).click()
  })
  await page.waitForFunction(() => document.querySelector('#cp-ctrl')?.hasAttribute('open') === false, null, {
    timeout: 5000,
  })
  expect(await page.evaluate(() => (window as any).__cpOpenCount), '外部关闭静默，不新增事件').toBe(1)

  // readonly：点击不打开、无 open 属性
  await page.evaluate(() => {
    const el = document.querySelector('#cp-readonly')!
    ;(el.shadowRoot!.querySelector('[part="trigger"]') as HTMLElement).click()
  })
  // readonly 点击守卫为同步处理器：立即读取
  const readonlyState = await page.evaluate(() => {
    const el = document.querySelector('#cp-readonly')!
    return {
      open: el.hasAttribute('open'),
      size: document.querySelector('#cp-ctrl')?.getAttribute('size') ?? null,
    }
  })
  expect(readonlyState.open).toBe(false)
})

test('color-picker Vue demo 属性存活：size / show-alpha / uppercase / preset-columns 未被剥离', async ({ page }) => {
  await page.goto('/components/color-picker.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#cp-upper')
  const attrs = await page.evaluate(() => {
    const pick = (id: string) => {
      const el = document.querySelector(id)!
      return [...el.attributes].map((a) => a.name)
    }
    return {
      upper: pick('#cp-upper'),
      alpha: pick('#cp-alpha'),
      format: pick('#cp-format'),
      presets: pick('#cp-presets'),
      clear: pick('#cp-clear'),
    }
  })
  expect(attrs.upper).toContain('uppercase')
  expect(attrs.upper).toContain('value')
  expect(attrs.alpha).toContain('show-alpha')
  expect(attrs.format).toContain('color-format')
  expect(attrs.presets).toContain('preset-columns')
  expect(attrs.presets).toContain('preset-rows')
  expect(attrs.presets).toContain('preset')
  expect(attrs.clear).toContain('clearable')
  // 值未被 Vue 处理丢语义：hex 文本按 uppercase 大写渲染
  const upperText = await page.evaluate(() =>
    document.querySelector('#cp-upper')?.shadowRoot?.querySelector('.hex-text')?.textContent?.trim(),
  )
  expect(upperText).toBe('#0B6CFF')
})

// ---------- 二期：2D 色域 / 渐变 / inline ----------

test('color-picker 二期 2D 色域：打开面板出现 .sv2d/.hue，方向键改色 + demo 反馈', async ({ page }) => {
  await page.goto('/components/color-picker.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#cp-2d')

  await page.evaluate(() => {
    const el = document.querySelector('#cp-2d')!
    ;(el.shadowRoot!.querySelector('[part="trigger"]') as HTMLElement).click()
  })
  await page.waitForFunction(
    () =>
      document.querySelector('#cp-2d')?.shadowRoot?.querySelector('[part="panel"]')?.classList.contains('open') ===
      true,
    null,
    { timeout: 5000 },
  )

  const dom = await page.evaluate(() => {
    const root = document.querySelector('#cp-2d')!.shadowRoot!
    const sv = root.querySelector('.sv2d')!
    const hue = root.querySelector('.hue')!
    return {
      hasSv: !!sv,
      hasHue: !!hue,
      role: sv.getAttribute('role'),
      valuetext: sv.getAttribute('aria-valuetext'),
      noOldTrack: !root.querySelector('input.hue, input.sat, input.val'),
    }
  })
  expect(dom.hasSv, '2D 色域区应存在').toBe(true)
  expect(dom.hasHue, 'hue 竖条应存在').toBe(true)
  expect(dom.role).toBe('slider')
  expect(dom.valuetext).toContain('%')
  expect(dom.noOldTrack, 'H/S/V 三滑轨应被移除').toBe(true)

  // 2D 色域方向键 → oas-change + demo 可见反馈
  await page.evaluate(() => {
    const root = document.querySelector('#cp-2d')!.shadowRoot!
    root
      .querySelector<HTMLElement>('.sv2d')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
  })
  await page.waitForFunction(
    () => (document.querySelector('#cp-2d-output')?.textContent ?? '').startsWith('oas-change:'),
    null,
    { timeout: 5000 },
  )
  const feedback = await page.evaluate(() => document.querySelector('#cp-2d-output')?.textContent)
  expect(feedback).toContain('#')
})

test('color-picker 二期渐变：mode=gradient 面板出现渐变轴，多 stop 操作写回 linear-gradient', async ({ page }) => {
  await page.goto('/components/color-picker.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#cp-grad')

  // 渐变编辑轴 + 2D/hue 同时存在（共用面板）
  const hasAxis = await page.evaluate(
    () => !!document.querySelector('#cp-grad')?.shadowRoot?.querySelector('.grad-track'),
  )
  expect(hasAxis).toBe(true)

  await page.evaluate(() => {
    const el = document.querySelector('#cp-grad')!
    ;(el.shadowRoot!.querySelector('[part="trigger"]') as HTMLElement).click()
  })
  await page.waitForFunction(
    () =>
      document.querySelector('#cp-grad')?.shadowRoot?.querySelector('[part="panel"]')?.classList.contains('open') ===
      true,
    null,
    { timeout: 5000 },
  )

  const before = await page.evaluate(() => {
    const root = document.querySelector('#cp-grad')!.shadowRoot!
    const stops = root.querySelectorAll('.grad-stop')
    return {
      count: stops.length,
      value: document.querySelector('#cp-grad')!.getAttribute('value'),
    }
  })
  expect(before.count).toBe(2)
  expect(before.value).toContain('linear-gradient(90deg, #0b6cff 0%, #16a34a 100%)')

  // 点「+」新增 stop → 序列化更新 + demo 反馈
  await page.evaluate(() => {
    const root = document.querySelector('#cp-grad')!.shadowRoot!
    ;(root.querySelector('[part="grad-add"]') as HTMLElement).click()
  })
  await page.waitForFunction(
    () => document.querySelector('#cp-grad-output')?.textContent?.includes('linear-gradient'),
    null,
    { timeout: 5000 },
  )
  const after = await page.evaluate(() => {
    const root = document.querySelector('#cp-grad')!.shadowRoot!
    return {
      count: root.querySelectorAll('.grad-stop').length,
      output: document.querySelector('#cp-grad-output')?.textContent ?? '',
    }
  })
  expect(after.count, '新增 stop 后手柄数 = 原有数 + 1（「+」按钮真实生效）').toBe(before.count + 1)
  expect(after.output).toContain('linear-gradient(90deg, #0b6cff 0%')
})

test('color-picker 二期 inline：面板就地渲染，无 trigger 弹层，RGB 编辑生效', async ({ page }) => {
  await page.goto('/components/color-picker.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#cp-inline')

  const state = await page.evaluate(() => {
    const el = document.querySelector('#cp-inline')!
    const root = el.shadowRoot!
    return {
      inline: el.hasAttribute('inline'),
      panelOpen: root.querySelector('[part="panel"]')?.classList.contains('open') === true,
      trigger: root.querySelector('[part="trigger"]'),
      sv: !!root.querySelector('.sv2d'),
    }
  })
  expect(state.inline).toBe(true)
  expect(state.panelOpen, 'inline 面板应常显（open class 常驻）').toBe(true)
  expect(state.sv, 'inline 也应含 2D 色域').toBe(true)

  // inline RGB 编辑即时生效并派发（#9333ea 的 g=51 → 0 → #9300ea）
  await page.evaluate(() => {
    const root = document.querySelector('#cp-inline')!.shadowRoot!
    const g = root.querySelector<HTMLInputElement>('.g')!
    g.value = '0'
    g.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await page.waitForFunction(() => document.querySelector('#cp-inline')?.getAttribute('value') === '#9300ea', null, {
    timeout: 5000,
  })
  const out = await page.evaluate(() => document.querySelector('#cp-inline-output')?.textContent)
  expect(out).toContain('#9300ea')
})

test('color-picker 二期属性存活：mode / inline 未被 Vue 剥离', async ({ page }) => {
  await page.goto('/components/color-picker.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#cp-grad')
  await up(page, '#cp-inline')
  const attrs = await page.evaluate(() => {
    const names = (id: string) => [...(document.querySelector(id)?.attributes ?? [])].map((a) => a.name)
    return {
      grad: names('#cp-grad'),
      inline: names('#cp-inline'),
    }
  })
  expect(attrs.grad).toContain('mode')
  expect(attrs.grad).toContain('value')
  expect(attrs.inline).toContain('inline')
})

// ---- ：recent 最近使用色条 + recent-key 持久化 ----

test('color-picker recent：选中色入栈并在面板底部可回选', async ({ page }) => {
  await page.goto('/components/color-picker.html', {
    waitUntil: 'domcontentloaded',
  })
  await page.evaluate(() => localStorage.removeItem('oas-demo-recent'))
  await up(page, '#cp-recent')
  const el = page.locator('#cp-recent')
  await el.scrollIntoViewIfNeeded()
  await el.evaluate((node) => (node.shadowRoot!.querySelector('[part="trigger"]') as HTMLElement).click())
  await page.waitForFunction(
    () =>
      document.querySelector('#cp-recent')?.shadowRoot?.querySelector('[part="panel"]')?.classList.contains('open') ===
      true,
    null,
    { timeout: 5000 },
  )
  await el.evaluate((node) => {
    const preset = node.shadowRoot!.querySelectorAll<HTMLButtonElement>('.preset')
    preset[1]!.click()
  })
  const r = await el.evaluate((node) => {
    const root = node.shadowRoot!
    const sw = [...root.querySelectorAll<HTMLButtonElement>('.recent-swatch')]
    return {
      hidden: root.querySelector<HTMLElement>('.recent')!.hidden,
      count: sw.length,
      first: sw[0]?.getAttribute('aria-label') ?? null,
    }
  })
  expect(r.hidden).toBe(false)
  expect(r.count).toBe(1)
  expect(r.first).toBe('#16a34a')
})

test('color-picker recent-key：localStorage 持久化最近使用色', async ({ page }) => {
  await page.goto('/components/color-picker.html', {
    waitUntil: 'domcontentloaded',
  })
  await page.evaluate(() => localStorage.removeItem('oas-demo-recent'))
  await up(page, '#cp-recent-store')
  const el = page.locator('#cp-recent-store')
  await el.scrollIntoViewIfNeeded()
  await el.evaluate((node) => (node.shadowRoot!.querySelector('[part="trigger"]') as HTMLElement).click())
  await page.waitForFunction(
    () =>
      document
        .querySelector('#cp-recent-store')
        ?.shadowRoot?.querySelector('[part="panel"]')
        ?.classList.contains('open') === true,
    null,
    { timeout: 5000 },
  )
  await el.evaluate((node) => {
    const preset = node.shadowRoot!.querySelectorAll<HTMLButtonElement>('.preset')
    preset[0]!.click()
  })
  const stored = await page.evaluate(() => localStorage.getItem('oas-demo-recent'))
  expect(stored ?? '').toContain('0b6cff')
})

test('color-picker 未连接写 value 不崩（React 19 属性先写时序回归锁）', async ({ page }) => {
  // React 19 宿主在元素已升级、未连接时设置 property；setter 直调 update() 曾读未渲染
  // 内部件（syncControls 的 .r/.g/.b 非空断言）抛 TypeError 中断宿主整树。
  // 等价时序在浏览器固化：createElement → set value → appendChild，全程不得有 pageerror。
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto('/components/color-picker.html', {
    waitUntil: 'domcontentloaded',
  })
  // 不能按固定 600ms 猜 docs 的动态 import 已完成：Firefox CI 慢加载下元素尚未注册，
  // `el.value = ...` 会写成 own property 而不是 setter，append 后 attribute 仍为空。
  await page.waitForFunction(() => customElements.get('oas-color-picker') != null, null, { timeout: 15000 })
  const r = await page.evaluate(async () => {
    const el = document.createElement('oas-color-picker') as HTMLElement & {
      value: string
    }
    el.value = '#ff0000'
    document.body.appendChild(el)
    await new Promise((res) => setTimeout(res, 300))
    const trigger = el.shadowRoot!.querySelector('[part="trigger"]')!
    const text = trigger.textContent ?? ''
    el.remove()
    return { attr: el.getAttribute('value'), text }
  })
  expect(errors, '未连接写 value 不得产生 pageerror').toEqual([])
  expect(r.attr).toBe('#ff0000')
  expect(r.text, '连接后触发器显示新值').toContain('ff0000')
})

// —— 触屏外点关闭（hasTouch 真实触摸）：取色面板 ——
// 迁移回归：外点关闭统一走 shared/outside-dismiss。面板内 tap 不得关闭、hue 区可调；
// 面板外非交互区 tap（WebKit 只派发 pointer 事件）必须关闭面板。
test('color-picker 触屏：面板内 hue tap 不关且可调，外部非交互区 tap 关面板', async ({ browser }) => {
  const ctx = await browser.newContext({
    hasTouch: true,
    viewport: { width: 1280, height: 800 },
  })
  const page = await ctx.newPage()
  try {
    await page.goto('/components/color-picker.html', {
      waitUntil: 'domcontentloaded',
    })
    await up(page, '#cp-2d')
    // 本用例自建 context（hasTouch），beforeEach 的 portal=off patch init script 不生效：
    // 打开前显式关 portal，维持面板原位断言口径（portal 专项见 color-picker-portal.spec.ts）
    await page.evaluate(() => {
      document.querySelector('#cp-2d')!.setAttribute('portal', 'off')
      const el = document.querySelector('#cp-2d')!
      el.scrollIntoView({ block: 'center' })
      // 外部非交互区：纯 div（无 click 语义）
      const blank = document.createElement('div')
      blank.id = 'qa-cp-blank'
      blank.style.cssText = 'position:fixed;right:8px;bottom:8px;width:160px;height:80px;z-index:9999;'
      document.body.appendChild(blank)
    })
    await page.evaluate(() => {
      ;(document.querySelector('#cp-2d')!.shadowRoot!.querySelector('[part="trigger"]') as HTMLElement).click()
    })
    await page.waitForFunction(
      () =>
        document.querySelector('#cp-2d')?.shadowRoot?.querySelector('[part="panel"]')?.classList.contains('open') ===
        true,
      null,
      { timeout: 5000 },
    )
    const before = await page.evaluate(() => document.querySelector('#cp-2d-output')?.textContent ?? '')
    const huePoint = await page.evaluate(() => {
      const hue = document.querySelector('#cp-2d')!.shadowRoot!.querySelector<HTMLElement>('.hue')!
      const r = hue.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height * 0.8 }
    })
    // 面板内 hue tap：面板保持打开且颜色改变（有可见反馈）
    await page.touchscreen.tap(huePoint.x, huePoint.y)
    const inside = await page.evaluate(() => ({
      open: document.querySelector('#cp-2d')!.shadowRoot!.querySelector('[part="panel"]')!.classList.contains('open'),
      feedback: document.querySelector('#cp-2d-output')?.textContent ?? '',
    }))
    expect(inside.open, '面板内 hue tap 不关').toBe(true)
    expect(inside.feedback, 'hue tap 改变颜色（demo 可见反馈）').not.toBe(before)
    // 面板外非交互区 tap：关闭（pointerup 通道）
    const blankPoint = await page.evaluate(() => {
      const r = document.querySelector('#qa-cp-blank')!.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    })
    await page.touchscreen.tap(blankPoint.x, blankPoint.y)
    await page.waitForFunction(
      () =>
        document.querySelector('#cp-2d')?.shadowRoot?.querySelector('[part="panel"]')?.classList.contains('open') ===
        false,
      null,
      { timeout: 5000 },
    )
  } finally {
    await ctx.close()
  }
})

// Phase 1 实测记录（本族 Tab 契约经实测定性为「不套收面板契约」，本用例固化不可丢失的无障碍能力）：
// color-picker 面板 role=dialog，RGB 数字/hex 输入与渐变/色域滑杆是键盘选色的主通道，
// 现设计「trigger 上 Tab 进入面板控件」（文档键盘表明示「面板内输入框聚焦时 Esc 关闭」）。
// 面板无 Tab 替代路径——若统一「Tab 收面板」契约将令整个面板键盘不可达（明显破坏设计），
// 本用例失败即提示勿裸改；定夺结论落地时同步改写。
test('color-picker 面板键盘通道在位：trigger Tab 入面板控件、输入框聚焦 Esc 关闭', async ({ page }) => {
  await page.goto('/components/color-picker.html', { waitUntil: 'domcontentloaded' })
  await page.evaluate(() => {
    const fixture = document.createElement('div')
    fixture.id = 'cp-kbd-fixture'
    fixture.style.cssText =
      'position:fixed;top:8px;left:8px;z-index:99999;background:var(--oas-color-bg,#fff);padding:4px;'
    const el = document.createElement('oas-color-picker')
    el.id = 'cp-kbd-target'
    el.setAttribute('value', '#0b6cff')
    fixture.append(el)
    document.body.appendChild(fixture)
  })
  await up(page, '#cp-kbd-fixture oas-color-picker')
  const host = page.locator('#cp-kbd-fixture oas-color-picker')
  await host.locator('[part="trigger"]').click({ force: true })
  await page.waitForFunction(
    () =>
      document
        .querySelector('#cp-kbd-fixture oas-color-picker')!
        .shadowRoot!.querySelector('[part="panel"]')!
        .classList.contains('open'),
    null,
    { timeout: 5000 },
  )
  // 当前设计：trigger 上 Tab 进入面板（预设色块在前），面板保持打开
  await page.keyboard.press('Tab')
  const afterTab = await page.evaluate(() => {
    const root = document.querySelector('#cp-kbd-fixture oas-color-picker')!.shadowRoot!
    let n = document.activeElement
    while (n && n.shadowRoot && n.shadowRoot.activeElement) n = n.shadowRoot.activeElement
    return {
      part: n?.getAttribute('part') ?? '',
      open: root.querySelector('[part="panel"]')!.classList.contains('open'),
    }
  })
  expect(afterTab.part, 'Tab 落在面板内预设色块（面板键盘可达）').toBe('preset')
  expect(afterTab.open, '当前设计：Tab 入面板不收面板').toBe(true)
  // hex 输入可聚焦 + Esc 关闭（面板内 Esc 通道，真实键盘）
  await host.locator('[part="hex-input"]').focus()
  await host.locator('[part="hex-input"]').press('Escape')
  const escResult = await page.evaluate(() =>
    document
      .querySelector('#cp-kbd-fixture oas-color-picker')!
      .shadowRoot!.querySelector('[part="panel"]')!
      .classList.contains('open'),
  )
  expect(escResult, '面板内输入框 Esc 关闭面板').toBe(false)
})
