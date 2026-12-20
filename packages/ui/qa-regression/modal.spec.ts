// 复核回归：modal——历史缺陷固化断言。

import { test, expect } from '@playwright/test'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { up } from './helpers'

declare global {
  interface Window {
    __ovlHost: (el: Element | null | undefined) => HTMLElement | null
    __ovlRoot: (el: Element | null | undefined) => ShadowRoot | null
    __ovlLight: (el: Element | null | undefined) => Element | null
    __ovlInner: (scope: string, tag: string) => Element | null
  }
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

test('modal fullscreen：铺满视口、无圆角、width 被忽略、Esc/遮罩关闭照常', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-modal[fullscreen]')
  await page.evaluate(() => {
    document.querySelector('#modal-fullscreen')?.setAttribute('visible', '')
  })
  await page.waitForFunction(
    () =>
      window.__ovlRoot(document.querySelector('#modal-fullscreen'))?.querySelector('.dialog[data-fullscreen]') != null,
    null,
    { timeout: 5000 },
  )
  const r = await page.evaluate(() => {
    const el = document.querySelector('#modal-fullscreen')!
    const dialog = window.__ovlRoot(el)!.querySelector<HTMLElement>('.dialog')!
    const d = dialog.getBoundingClientRect()
    return {
      left: d.left,
      top: d.top,
      right: d.right,
      bottom: d.bottom,
      vw: window.innerWidth,
      vh: window.innerHeight,
      radius: getComputedStyle(dialog).borderRadius,
      inlineWidth: dialog.style.width,
      ariaModal: dialog.getAttribute('aria-modal'),
      ariaHidden: dialog.getAttribute('aria-hidden'),
    }
  })
  expect(r.left).toBeLessThanOrEqual(1)
  expect(r.top).toBeLessThanOrEqual(1)
  expect(r.right).toBeGreaterThanOrEqual(r.vw - 1)
  expect(r.bottom).toBeGreaterThanOrEqual(r.vh - 1)
  expect(r.radius).toBe('0px') // 无圆角
  expect(r.inlineWidth).toBe('') // width 属性被忽略
  expect(r.ariaModal).toBe('true')
  expect(r.ariaHidden).toBe('false')
  // Esc 关闭照常
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('#modal-fullscreen')?.hasAttribute('visible'), null, {
    timeout: 5000,
  })
})

test('modal 命令式确认 loading：确定进入 loading、1.5s 后自动关闭并弹出成功 message', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-button')
  await page.waitForFunction(() => typeof (window as any).message !== 'undefined', null, {
    timeout: 10000,
  })
  // 注意：openConfirmLoading 返回 confirm 的 Promise（settle 于确定/取消），
  // 用块语句包裹避免 page.evaluate 等待该 Promise
  await page.evaluate(() => {
    ;(window as any).openConfirmLoading()
  })
  await page.waitForFunction(() => document.querySelector('oas-modal[visible]') != null, null, {
    timeout: 5000,
  })
  // 点击确定 → 对话框保持打开并进入 loading（OK 禁用 + aria-busy + spinner 可见）
  await page.evaluate(() => {
    const m = document.querySelector('oas-modal[visible]')!
    ;(window.__ovlRoot(m)!.querySelector('[part="ok"]') as HTMLElement).click()
  })
  await page.waitForFunction(
    () => {
      const m = document.querySelector('oas-modal[visible]')
      const ok = window.__ovlRoot(m)?.querySelector<HTMLButtonElement>('[part="ok"]')
      const spinner = window.__ovlRoot(m)?.querySelector('[part="ok"] .spinner')
      return (
        ok != null &&
        ok.disabled &&
        ok.getAttribute('aria-busy') === 'true' &&
        spinner != null &&
        !spinner.hasAttribute('hidden')
      )
    },
    null,
    { timeout: 5000 },
  )
  // onOk resolve（1.5s）后自动关闭并弹成功 message
  await page.waitForFunction(
    () => document.querySelector('oas-modal[visible]') == null && document.querySelectorAll('oas-message').length > 0,
    null,
    { timeout: 8000 },
  )
})

test('modal 视口高度保护：dialog 限高 + body 可滚动（小窗口内容不溢出）', async ({ page }) => {
  // 集成反馈固化：曾只限宽不限高，窗口比 modal 矮时标题/关闭钮被裁出视口够不到
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-modal')
  // 打开第一个基础 modal
  await page
    .locator('oas-button', { hasText: /基础|打开/ })
    .first()
    .click()
  await page.waitForFunction(() => {
    const m = document.querySelector('oas-modal[visible]')
    return window.__ovlRoot(m)?.querySelector('[part="dialog"]') != null
  })
  const r = await page.evaluate(() => {
    const m = document.querySelector('oas-modal[visible]')!
    const dialog = window.__ovlRoot(m)!.querySelector('[part="dialog"]') as HTMLElement
    const body = window.__ovlRoot(m)!.querySelector('[part="body"]') as HTMLElement
    return {
      maxHeight: getComputedStyle(dialog).maxHeight,
      display: getComputedStyle(dialog).display,
      overflowY: getComputedStyle(body).overflowY,
    }
  })
  expect(r.maxHeight).not.toBe('none')
  expect(r.display).toBe('flex')
  expect(r.overflowY).toBe('auto')
})

// 缺陷固化：默认 portal 态下命令式 update({ content }) 曾用组件壳 querySelector('p') 定位正文，
// 桥接后正文段落已在 portal 宿主 light DOM，查询返回 null → 更新静默丢弃。
test('modal 命令式 update({ content }) 默认 portal 更新可见正文（confirm/prompt/options），无 console 告警', async ({
  page,
}) => {
  const consoleMsgs: string[] = []
  page.on('console', (m) => {
    if (m.type() !== 'error' && m.type() !== 'warning') return
    if (/_ga_RXS142HBXF|Google Analytics|gtag/.test(m.text())) return
    if (/scroll-linked positioning effect/i.test(m.text())) return
    consoleMsgs.push(`${m.type()}: ${m.text()}`)
  })
  page.on('pageerror', (e) => consoleMsgs.push(e.message))
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-button')
  await page.waitForFunction(() => typeof (window as any).modal !== 'undefined', null, { timeout: 10000 })

  const checkFlow = async (key: string, open: string, selector: string): Promise<void> => {
    await page.evaluate(
      ({ key, open }) => {
        ;(window as any)[key] = (window as any).modal[open]({ title: '更新检查', content: '旧正文' })
      },
      { key, open },
    )
    await page.waitForFunction(
      (sel) => {
        const m = document.querySelector(sel)
        const light = window.__ovlLight(m)
        return light?.querySelector('p')?.textContent === '旧正文'
      },
      selector,
      { timeout: 5000 },
    )
    await page.evaluate((key) => {
      ;(window as any)[key].update({ content: '新正文' })
    }, key)
    await page.waitForFunction(
      (sel) => {
        const m = document.querySelector(sel)
        const light = window.__ovlLight(m)
        return light?.querySelector('p')?.textContent === '新正文'
      },
      selector,
      { timeout: 5000 },
    )
    const visibleText = await page.evaluate((sel) => {
      const m = document.querySelector(sel)
      return window.__ovlLight(m)?.querySelector('p')?.textContent ?? ''
    }, selector)
    expect(visibleText, `${open} 正文可见更新`).toBe('新正文')
    await page.evaluate((key) => {
      ;(window as any)[key].close()
    }, key)
    await page.waitForFunction(
      (sel) => document.querySelector(sel) == null || !document.querySelector(sel)?.hasAttribute('visible'),
      selector,
      { timeout: 5000 },
    )
  }

  await checkFlow('__hConfirm', 'confirm', 'oas-modal[visible]')
  await checkFlow('__hPrompt', 'prompt', 'oas-modal[visible]')
  await checkFlow('__hOptions', 'options', 'oas-modal[visible]')

  expect(consoleMsgs, '命令式打开与更新不得产生 console 告警').toEqual([])
})

// —— 一期能力回归（prompt / before-close / 滚动锁 / footer 插槽 / append-to / 关闭来源）——

test('modal prompt：校验失败保持打开 + 错误可见，修正后可提交成功', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-button')
  await page.waitForFunction(() => typeof (window as any).openPromptValidated !== 'undefined', null, {
    timeout: 10000,
  })
  await page.evaluate(() => {
    ;(window as any).openPromptValidated()
  })
  await page.waitForFunction(
    () => window.__ovlLight(document.querySelector('oas-modal[visible]'))?.querySelector('input') != null,
    null,
    {
      timeout: 5000,
    },
  )
  // 输入过短 → 确定 → 校验失败：对话框保持打开、错误文案可见（role=alert）
  await page.evaluate(() => {
    const m = document.querySelector('oas-modal[visible]')!
    const input = window.__ovlLight(m)!.querySelector('input')!
    input.value = 'ab'
    ;(window.__ovlRoot(m)!.querySelector('[part="ok"]') as HTMLElement).click()
  })
  await page.waitForFunction(() => {
    const m = document.querySelector('oas-modal[visible]')
    const err = window.__ovlLight(m)?.querySelector('.oas-modal-prompt-error') as HTMLElement | null
    return err != null && !err.hidden && (err.textContent ?? '').length > 0
  })
  const keptOpen = await page.evaluate(() => document.querySelector('oas-modal[visible]') != null)
  expect(keptOpen).toBe(true)
  // 修正输入 → 错误清除 → 再次确定 → 成功关闭
  await page.evaluate(() => {
    const m = document.querySelector('oas-modal[visible]')!
    const input = window.__ovlLight(m)!.querySelector('input')!
    input.value = 'valid-name'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    ;(window.__ovlRoot(m)!.querySelector('[part="ok"]') as HTMLElement).click()
  })
  await page.waitForFunction(() => document.querySelector('oas-modal[visible]') == null, null, {
    timeout: 5000,
  })
})

test('modal before-close：取消类关闭被拦截（visible 保持 + 警告消息可见）', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-button')
  await page.waitForFunction(() => typeof (window as any).message !== 'undefined', null, {
    timeout: 10000,
  })
  await page.evaluate(() => {
    document.querySelector('#modal-guard')?.setAttribute('visible', '')
  })
  await page.waitForFunction(() => document.querySelector('#modal-guard[visible]') != null)
  // Esc 关闭被拦截：仍可见 + 右上角出现警告消息
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => document.querySelectorAll('oas-message').length > 0, null, {
    timeout: 5000,
  })
  const stillVisible = await page.evaluate(() => document.querySelector('#modal-guard')?.hasAttribute('visible'))
  expect(stillVisible).toBe(true)
})

test('modal 滚动锁：打开锁 body overflow、关闭还原', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-modal')
  await page.evaluate(() => {
    document.querySelector('#modal-scroll')?.setAttribute('visible', '')
  })
  await page.waitForFunction(() => document.querySelector('#modal-scroll[visible]') != null)
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden')
  await page.evaluate(() => {
    document.querySelector('#modal-scroll')?.removeAttribute('visible')
  })
  await page.waitForFunction(() => !document.querySelector('#modal-scroll')?.hasAttribute('visible'))
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('')
})

test('modal footer 插槽：有内容时内置确定/取消按钮隐藏', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-modal')
  await page.evaluate(() => {
    document.querySelector('#modal-footer')?.setAttribute('visible', '')
  })
  await page.waitForFunction(() => {
    const m = document.querySelector('#modal-footer')
    const actions = window.__ovlRoot(m)?.querySelector<HTMLElement>('[part="footer-actions"]')
    return actions != null && actions.hidden
  })
})

test('modal append-to：dialog/mask 挂载到 portal host（body 级容器）', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-modal')
  await page.evaluate(() => {
    document.querySelector('#modal-portal')?.setAttribute('visible', '')
  })
  await page.waitForFunction(() => document.querySelector('[data-oas-modal-portal]') != null, null, { timeout: 5000 })
  const r = await page.evaluate(() => {
    const portal = document.querySelector('[data-oas-modal-portal]')
    return {
      dialogInPortal: window.__ovlRoot(portal)?.querySelector('.dialog') != null,
      maskInPortal: window.__ovlRoot(portal)?.querySelector('.mask') != null,
    }
  })
  expect(r.dialogInPortal).toBe(true)
  expect(r.maskInPortal).toBe(true)
})

test('modal 关闭来源：oas-close 带 source/action，demo 右上角有反馈消息', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-button')
  await page.waitForFunction(() => typeof (window as any).message !== 'undefined', null, {
    timeout: 10000,
  })
  await page.evaluate(() => {
    document.querySelector('#modal-source')?.setAttribute('visible', '')
  })
  await page.waitForFunction(() => document.querySelector('#modal-source[visible]') != null)
  // 点 ✕ → oas-close(source=close-btn, action=close) → 消息出现且含来源
  await page.evaluate(() => {
    const m = document.querySelector('#modal-source')!
    ;(window.__ovlRoot(m)!.querySelector('[part="close"]') as HTMLElement).click()
  })
  await page.waitForFunction(
    () =>
      document.querySelectorAll('oas-message').length > 0 &&
      !document.querySelector('#modal-source')?.hasAttribute('visible'),
    null,
    { timeout: 5000 },
  )
  const msgText = await page.evaluate(() => {
    const msgs = document.querySelectorAll('oas-message')
    return msgs[msgs.length - 1]?.shadowRoot?.textContent ?? ''
  })
  expect(msgText).toContain('close-btn')
})

// ===== 二期能力回归（P3 动画事件 / P8 no-mask / P16 钳制 / P18 trigger / P19 断点尺寸 /
//       P21 confirm-on-enter / P23 shake / P27 close-icon / P34 options） =====

/** 给页面注入「读最后一条 oas-message 文本」助手（waitForFunction 无法引用 Node 作用域函数） */
async function exposeMessageReader(page: import('@playwright/test').Page): Promise<void> {
  await page.evaluate(() => {
    ;(window as any).lastMsgText = () => {
      const msgs = document.querySelectorAll('oas-message')
      return msgs[msgs.length - 1]?.shadowRoot?.textContent ?? ''
    }
  })
}

test('modal 开合动画：oas-after-open / oas-after-close 在动画结束后派发（右上角消息可见）', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-modal')
  await page.waitForFunction(() => typeof (window as any).message !== 'undefined', null, {
    timeout: 10000,
  })
  await exposeMessageReader(page)
  await page.evaluate(() => {
    document.querySelector('#modal-anim')?.setAttribute('visible', '')
  })
  // oas-after-open：动画结束后才出现
  await page.waitForFunction(
    () =>
      document.querySelectorAll('oas-message').length > 0 && (window as any).lastMsgText().includes('oas-after-open'),
    null,
    { timeout: 5000 },
  )
  // Esc 关闭 → oas-after-close（动画结束后派发）
  await page.keyboard.press('Escape')
  await page.waitForFunction(
    () =>
      document.querySelectorAll('oas-message').length > 0 && (window as any).lastMsgText().includes('oas-after-close'),
    null,
    { timeout: 5000 },
  )
  expect(await page.evaluate(() => !document.querySelector('#modal-anim')?.hasAttribute('visible'))).toBe(true)
})

test('modal 声明式 trigger：点击绑定元素自动 setAttribute visible（受控模型不变）', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-button')
  await page.locator('#modal-trigger-btn').click()
  await page.waitForFunction(() => document.querySelector('#modal-triggered[visible]') != null, null, {
    timeout: 5000,
  })
})

test('modal no-mask 非模态：遮罩隐藏 + 打开不抢焦点（页面其余部分可交互）', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-button')
  await page.locator('oas-button', { hasText: '非模态' }).click()
  await page.waitForFunction(() => document.querySelector('#modal-nonmask[visible]') != null)
  const r = await page.evaluate(() => {
    const m = document.querySelector('#modal-nonmask')!
    const mask = window.__ovlRoot(m)!.querySelector<HTMLElement>('.mask')
    const dialog = window.__ovlRoot(m)!.querySelector<HTMLElement>('.dialog')
    const shadowActive = window.__ovlRoot(m)!.activeElement as HTMLElement | null
    return {
      maskHidden: mask?.hidden === true || mask == null,
      activeTag: (document.activeElement as HTMLElement | null)?.tagName ?? '',
      focusInDialog: !!(shadowActive && dialog?.contains(shadowActive)),
    }
  })
  expect(r.maskHidden).toBe(true)
  // 打开不抢焦点（引擎无关口径）：WebKit 点击按钮不把焦点给按钮（焦点留在 body），Chromium 会
  // 聚焦被点按钮——两种都算「焦点留在触发侧」。不变量是：焦点不进入对话框、不被 modal 吸收。
  expect(r.focusInDialog, '非模态打开不得把焦点移入对话框').toBe(false)
  expect(['BODY', 'OAS-BUTTON'], '焦点留在触发侧（WebKit 不聚焦按钮时仍在 body）').toContain(r.activeTag)
})

test('modal size 预设：sm=400px / lg=720px（内联宽度生效）', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-button')
  await page.evaluate(() => {
    document.querySelector('#modal-size-sm')?.setAttribute('visible', '')
    document.querySelector('#modal-size-lg')?.setAttribute('visible', '')
  })
  await page.waitForFunction(() => document.querySelector('#modal-size-sm[visible]') != null)
  const widths = await page.evaluate(() => {
    const sm = document.querySelector('#modal-size-sm')!
    const lg = document.querySelector('#modal-size-lg')!
    return {
      sm: (window.__ovlRoot(sm)!.querySelector('.dialog') as HTMLElement).style.width,
      lg: (window.__ovlRoot(lg)!.querySelector('.dialog') as HTMLElement).style.width,
    }
  })
  expect(widths.sm).toBe('400px')
  expect(widths.lg).toBe('720px')
})

test('modal fullscreen-breakpoint：视口窄于阈值自动全屏、拉宽自动还原', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-button')
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.evaluate(() => {
    document.querySelector('#modal-bp')?.setAttribute('visible', '')
  })
  await page.waitForFunction(() => document.querySelector('#modal-bp[visible]') != null)
  // 宽视口：常规对话框
  const wide = await page.evaluate(() => {
    const m = document.querySelector('#modal-bp')!
    const d = window.__ovlRoot(m)!.querySelector<HTMLElement>('.dialog')!
    return { fs: d.hasAttribute('data-fullscreen'), w: d.style.width }
  })
  expect(wide.fs).toBe(false)
  expect(wide.w).toBe('640px')
  // 收窄视口（低于 800 阈值）→ 自动全屏 + 忽略内联宽度
  await page.setViewportSize({ width: 700, height: 900 })
  await page.waitForFunction(() => {
    const m = document.querySelector('#modal-bp')
    return window.__ovlRoot(m)?.querySelector('.dialog[data-fullscreen]') != null
  })
  // 拉宽还原
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.waitForFunction(() => {
    const m = document.querySelector('#modal-bp')
    return window.__ovlRoot(m)?.querySelector('.dialog[data-fullscreen]') == null
  })
})

test('modal shake 防误关：取消类关闭被拦截时抖动 + 对话框保持打开（可见反馈）', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-button')
  await page.waitForFunction(() => typeof (window as any).message !== 'undefined', null, {
    timeout: 10000,
  })
  await exposeMessageReader(page)
  await page.evaluate(() => {
    document.querySelector('#modal-shake')?.setAttribute('visible', '')
  })
  await page.waitForFunction(() => document.querySelector('#modal-shake[visible]') != null)
  // 同一 evaluate 内点击取消并立即读 shake class（CSS 动画结束后 class 移除，避免竞态）
  const r = await page.evaluate(() => {
    const m = document.querySelector('#modal-shake')!
    ;(window.__ovlRoot(m)!.querySelector('[part="cancel"]') as HTMLElement).click()
    const dialog = window.__ovlRoot(m)!.querySelector<HTMLElement>('.dialog')!
    return {
      shaking: dialog.classList.contains('oas-shake'),
      visible: m.hasAttribute('visible'),
    }
  })
  expect(r.visible).toBe(true)
  expect(r.shaking).toBe(true)
  // 拦截提示消息可见
  await page.waitForFunction(
    () => document.querySelectorAll('oas-message').length > 0 && (window as any).lastMsgText().includes('不可关闭'),
    null,
    { timeout: 5000 },
  )
})

test('modal confirm-on-enter：内容区回车触发确定（消息反馈 + 关闭）', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-button')
  await page.waitForFunction(() => typeof (window as any).message !== 'undefined', null, {
    timeout: 10000,
  })
  await exposeMessageReader(page)
  await page.evaluate(() => {
    document.querySelector('#modal-enter')?.setAttribute('visible', '')
  })
  await page.waitForFunction(() => document.querySelector('#modal-enter[visible]') != null)
  // 点击正文空白区让焦点离开按钮 → Enter = 确定
  await page.locator('.oas-portal-modal p').click()
  await page.keyboard.press('Enter')
  await page.waitForFunction(
    () =>
      !document.querySelector('#modal-enter')?.hasAttribute('visible') &&
      document.querySelectorAll('oas-message').length > 0 &&
      (window as any).lastMsgText().includes('回车确认成功'),
    null,
    { timeout: 5000 },
  )
})

test('modal close-icon 插槽：slot 内容分配进关闭按钮（默认 ✕ 可被覆盖）', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-button')
  await page.evaluate(() => {
    document.querySelector('#modal-closeicon')?.setAttribute('visible', '')
  })
  await page.waitForFunction(() => document.querySelector('#modal-closeicon[visible]') != null)
  const r = await page.evaluate(() => {
    const m = document.querySelector('#modal-closeicon')!
    const slot = window.__ovlRoot(m)!.querySelector('slot[name="close-icon"]') as HTMLSlotElement
    const assigned = slot?.assignedNodes() ?? []
    return {
      assigned: assigned.length,
      text: (assigned[0] as HTMLElement | null)?.textContent ?? '',
    }
  })
  expect(r.assigned).toBe(1)
  expect(r.text).toContain('✕')
})

test('modal options radio：打开选择框默认选中中档，确定后消息回显选中值', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-button')
  await page.waitForFunction(() => typeof (window as any).openOptionsRadio !== 'undefined', null, {
    timeout: 10000,
  })
  await exposeMessageReader(page)
  await page.evaluate(() => {
    ;(window as any).openOptionsRadio()
  })
  await page.waitForFunction(() => {
    const m = document.querySelector('oas-modal[visible]')
    return m != null && window.__ovlLight(m)!.querySelectorAll('.oas-modal-opt-input').length === 4
  })
  // 切到「高」再确定 → 消息含 high
  await page.evaluate(() => {
    const m = document.querySelector('oas-modal[visible]')!
    const inputs = [...window.__ovlLight(m)!.querySelectorAll('.oas-modal-opt-input')] as HTMLInputElement[]
    inputs[2]!.click()
    ;(window.__ovlRoot(m)!.querySelector('[part="ok"]') as HTMLElement).click()
  })
  await page.waitForFunction(
    () => document.querySelectorAll('oas-message').length > 0 && (window as any).lastMsgText().includes('high'),
    null,
    { timeout: 5000 },
  )
  // options 对话框在关闭动画结束后卸载
  await page.waitForFunction(() => document.querySelector('oas-modal[visible]') == null, null, {
    timeout: 5000,
  })
})

test('modal 拖拽钳制：大幅拖出视口后对话框仍完整留在视口内（可找回）', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-button')
  await page.evaluate(() => {
    document.querySelector('#modal-clamp')?.setAttribute('visible', '')
  })
  await page.waitForFunction(() => document.querySelector('#modal-clamp[visible]') != null)
  const box = await page.evaluate(() => {
    const m = document.querySelector('#modal-clamp')!
    const header = window.__ovlRoot(m)!.querySelector('.header')!
    const d = header.getBoundingClientRect()
    return { x: d.x + d.width / 2, y: d.y + d.height / 2 }
  })
  await page.mouse.move(box.x, box.y)
  await page.mouse.down()
  await page.mouse.move(box.x + 3000, box.y + 2000, { steps: 8 })
  await page.mouse.up()
  const rect = await page.evaluate(() => {
    const m = document.querySelector('#modal-clamp')!
    const d = window.__ovlRoot(m)!.querySelector<HTMLElement>('.dialog')!.getBoundingClientRect()
    return {
      left: d.left,
      top: d.top,
      right: d.right,
      bottom: d.bottom,
      vw: innerWidth,
      vh: innerHeight,
    }
  })
  expect(rect.left).toBeGreaterThanOrEqual(0)
  expect(rect.top).toBeGreaterThanOrEqual(0)
  expect(rect.right).toBeLessThanOrEqual(rect.vw + 1)
  expect(rect.bottom).toBeLessThanOrEqual(rect.vh + 1)
})

test('modal no-footer 底角圆角（overflow hidden 裁切回归：body 直角背景不得盖掉 dialog 下圆角）', async ({ page }) => {
  // 曾漏检：.dialog 有 border-radius 无 overflow hidden，no-footer 时 body 直角背景盖住下圆角（用户截图报缺陷）
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#modal-nofooter', {
    state: 'attached',
    timeout: 15000,
  })
  await up(page, '#modal-nofooter')
  await page.evaluate(() => document.querySelector('#modal-nofooter')?.setAttribute('visible', ''))
  await page.waitForFunction(
    () => {
      const m = document.querySelector('#modal-nofooter')
      const d = window.__ovlRoot(m)?.querySelector<HTMLElement>('.dialog')
      return d?.hasAttribute('data-open') === true
    },
    null,
    { timeout: 5000 },
  )
  const r = await page.evaluate(() => {
    const m = document.querySelector('#modal-nofooter')!
    const dialog = window.__ovlRoot(m)!.querySelector('.dialog')!
    const cs = getComputedStyle(dialog)
    const dr = dialog.getBoundingClientRect()
    return {
      overflow: cs.overflow,
      radius: cs.borderTopLeftRadius + '/' + cs.borderBottomLeftRadius,
      noHScroll: document.documentElement.scrollWidth <= window.innerWidth,
    }
  })
  expect(r.overflow, 'dialog 必须 overflow hidden 裁切子背景（否则 body 直角盖掉下圆角）').toBe('hidden')
  expect(r.radius, '四角应为圆角（radius-lg）').not.toMatch(/^0px/)
  expect(r.noHScroll, '不得撑出横向滚动条').toBe(true)
})

test('modal 对话框内点击不透传遮罩：document 根委托可达、dialog 内点击不误关、遮罩本体可关、visible 回写', async ({
  page,
}) => {
  // 曾现风险：dialog 上 stopPropagation 阻断 document 级根事件委托（React 等宿主收不到
  // 对话框内原生 click）；关闭后宿主 visible attribute 是否同步移除
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-modal')
  await page.evaluate(() => {
    document.querySelector('#modal-ctrl')?.setAttribute('visible', '')
  })
  await page.waitForFunction(() => document.querySelector('#modal-ctrl[visible]') != null, null, {
    timeout: 5000,
  })
  // 挂 document 级原生 click 委托（根事件委托宿主等价物）
  await page.evaluate(() => {
    ;(window as any).__docClicks = 0
    ;(window as any).__onDocClick = () => (window as any).__docClicks++
    document.addEventListener('click', (window as any).__onDocClick)
  })
  try {
    // 点 dialog body 空白：document 委托收到且不误关
    await page.evaluate(() => {
      const d = window.__ovlRoot(document.querySelector('#modal-ctrl'))!.querySelector<HTMLElement>('[part="body"]')!
      d.click()
    })
    await page.waitForFunction(() => (window as any).__docClicks >= 1, null, {
      timeout: 5000,
    })
    const stillOpen = await page.evaluate(() => document.querySelector('#modal-ctrl')?.hasAttribute('visible'))
    expect(stillOpen, '点对话框空白不得触发遮罩关闭').toBe(true)
    // 点 ✕：委托同样收到，关闭路径照常 + visible 回写
    await page.evaluate(() => {
      const x = window.__ovlRoot(document.querySelector('#modal-ctrl'))!.querySelector<HTMLElement>('[part="close"]')!
      x.click()
    })
    await page.waitForFunction(() => !document.querySelector('#modal-ctrl')?.hasAttribute('visible'), null, {
      timeout: 5000,
    })
    // 遮罩本体点击仍能关闭（重开后点 mask）
    await page.evaluate(() => {
      document.querySelector('#modal-ctrl')?.setAttribute('visible', '')
    })
    await page.waitForFunction(() => document.querySelector('#modal-ctrl[visible]') != null, null, {
      timeout: 5000,
    })
    await page.evaluate(() => {
      const m = document.querySelector('#modal-ctrl')!
      ;(window.__ovlRoot(m)!.querySelector('.mask') as HTMLElement).click()
    })
    await page.waitForFunction(() => !document.querySelector('#modal-ctrl')?.hasAttribute('visible'), null, {
      timeout: 5000,
    })
    const clicks = await page.evaluate(() => (window as any).__docClicks)
    expect(clicks, 'dialog 内每次点击都应冒泡到 document 委托').toBeGreaterThanOrEqual(2)
  } finally {
    await page.evaluate(() => {
      document.removeEventListener('click', (window as any).__onDocClick)
    })
  }
})

test('modal z-index：显式层级覆盖默认档位、对话框比遮罩高 1、Esc 逐层关（PRD P1-15）', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#modal-layer-base')
  await page.evaluate(() => {
    document.querySelector('#modal-layer-base')?.setAttribute('visible', '')
  })
  await page.waitForFunction(
    () => window.__ovlRoot(document.querySelector('#modal-layer-base'))?.querySelector('.dialog[data-open]') != null,
    null,
    { timeout: 5000 },
  )
  await page.evaluate(() => {
    document.querySelector('#modal-layer-top')?.setAttribute('visible', '')
  })
  await page.waitForFunction(
    () => window.__ovlRoot(document.querySelector('#modal-layer-top'))?.querySelector('.dialog[data-open]') != null,
    null,
    { timeout: 5000 },
  )
  const zs = await page.evaluate(() => {
    const z = (sel: string) => {
      const el = document.querySelector(sel)
      return {
        mask: window.__ovlRoot(el)?.querySelector<HTMLElement>('.mask')?.style.zIndex ?? '',
        dialog: window.__ovlRoot(el)?.querySelector<HTMLElement>('.dialog')?.style.zIndex ?? '',
      }
    }
    return { base: z('#modal-layer-base'), top: z('#modal-layer-top') }
  })
  // base 走默认 modal 档位 token；top 显式 3000（两者都叠加 --oas-z-index-base，dialog 恒高 1）
  expect(zs.base.mask).toContain('var(--oas-z-modal, 1050)')
  expect(zs.base.dialog).toContain('+ var(--oas-z-modal, 1050) + 1')
  expect(zs.top.mask).toContain('+ 3000)')
  expect(zs.top.dialog).toContain('+ 3000 + 1')
  // Esc 关最上层
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('#modal-layer-top')?.hasAttribute('visible'), null, {
    timeout: 5000,
  })
  expect(await page.evaluate(() => document.querySelector('#modal-layer-base')?.hasAttribute('visible'))).toBe(true)
})

// —— PRD ：maximizable（标题栏最大化/还原按钮，最大化等同 fullscreen 语义） ——
test('modal maximizable：最大化/还原切换 data-fullscreen + oas-maximize 事件（PRD）', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#modal-max')
  await page.evaluate(() => {
    document.querySelector('#modal-max')!.scrollIntoView({ block: 'center' })
    document.querySelector('#modal-max')!.setAttribute('visible', '')
  })
  await page.waitForFunction(
    () => window.__ovlRoot(document.querySelector('#modal-max'))?.querySelector('.dialog[data-open]') != null,
    null,
    { timeout: 5000 },
  )
  const r = await page.evaluate(async () => {
    const el = document.querySelector('#modal-max')! as HTMLElement & {
      shadowRoot: ShadowRoot
    }
    const dialog = window.__ovlRoot(el)!.querySelector('.dialog')! as HTMLElement
    const btn = window.__ovlRoot(el)!.querySelector('[part="maximize"]')! as HTMLButtonElement
    const events: boolean[] = []
    el.addEventListener('oas-maximize', (e) => events.push((e as CustomEvent).detail.maximized))
    const labelBefore = btn.getAttribute('aria-label')
    btn.click()
    await new Promise((res) => setTimeout(res, 120))
    const afterMax = {
      fullscreen: dialog.hasAttribute('data-fullscreen'),
      width: dialog.style.width,
      label: btn.getAttribute('aria-label'),
    }
    btn.click()
    await new Promise((res) => setTimeout(res, 120))
    const afterRestore = {
      fullscreen: dialog.hasAttribute('data-fullscreen'),
      label: btn.getAttribute('aria-label'),
    }
    return { hidden: btn.hidden, labelBefore, afterMax, afterRestore, events }
  })
  const isMaximizeLabel = (s: string | null) => s === 'Maximize' || s === '最大化'
  expect(r.hidden, 'maximizable 下最大化按钮应可见').toBe(false)
  expect(isMaximizeLabel(r.labelBefore), '初始无障碍名为最大化（i18n key 或组件兜底）').toBe(true)
  expect(r.afterMax.fullscreen, '最大化后 data-fullscreen 置位（等同 fullscreen 语义）').toBe(true)
  expect(r.afterMax.width, '最大化后内联宽度清除').toBe('')
  expect(r.afterRestore.fullscreen, '还原后 data-fullscreen 移除').toBe(false)
  expect(r.afterMax.label === r.labelBefore, '最大化后无障碍名应切换为还原').toBe(false)
  expect(r.events, '两次切换各派发一次 oas-maximize（true/false）').toEqual([true, false])
})

// —— media 媒体区插槽 + sticky-footer 页脚吸底（三期） ——

test('modal media 插槽：有内容时媒体区显示、slot 分配且真实占位', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#modal-media')
  await page.evaluate(() => document.querySelector('#modal-media')?.setAttribute('visible', ''))
  await page.waitForFunction(
    () =>
      window.__ovlRoot(document.querySelector('#modal-media'))?.querySelector('[part="media"]:not([hidden])') != null,
    null,
    { timeout: 5000 },
  )
  const r = await page.evaluate(() => {
    const m = document.querySelector('#modal-media')!
    const media = window.__ovlRoot(m)!.querySelector<HTMLElement>('[part="media"]')!
    const slot = window.__ovlRoot(m)!.querySelector<HTMLSlotElement>('slot[name="media"]')!
    const svg = window.__ovlLight(m)!.querySelector('svg[slot="media"]')
    return {
      hidden: media.hidden,
      assigned: slot.assignedNodes().length,
      hasMedia: svg != null,
      mediaHeight: media.getBoundingClientRect().height,
    }
  })
  expect(r.hidden).toBe(false)
  expect(r.assigned).toBe(1)
  expect(r.hasMedia).toBe(true)
  // 媒体区由 slot 内容撑高，Firefox 字体行高比 Chromium 高约 2px（实测 61–64）
  expect(r.mediaHeight, '媒体区真实占位（有内容可见）').toBeGreaterThanOrEqual(60)
  expect(r.mediaHeight, '媒体区占位不应超过内容高度区间').toBeLessThanOrEqual(66)
})

test('modal sticky-footer：正文限高内滚动 + 页脚吸底贴近对话框底边', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#modal-sticky')
  await page.evaluate(() => document.querySelector('#modal-sticky')?.setAttribute('visible', ''))
  await page.waitForFunction(
    () => window.__ovlRoot(document.querySelector('#modal-sticky'))?.querySelector('.dialog[data-open]') != null,
    null,
    { timeout: 5000 },
  )
  const r = await page.evaluate(() => {
    const m = document.querySelector('#modal-sticky')!
    const dialog = window.__ovlRoot(m)!.querySelector<HTMLElement>('.dialog')!
    const body = window.__ovlRoot(m)!.querySelector<HTMLElement>('[part="body"]')!
    const footer = window.__ovlRoot(m)!.querySelector<HTMLElement>('[part="footer"]')!
    const dr = dialog.getBoundingClientRect()
    const fr = footer.getBoundingClientRect()
    return {
      bodyOverflowY: getComputedStyle(body).overflowY,
      bodyScrolls: body.scrollHeight > body.clientHeight + 1,
      bodyMaxHeight: getComputedStyle(body).maxHeight,
      footerHeight: fr.height,
      footerToDialogBottom: Math.abs(fr.bottom - dr.bottom),
    }
  })
  expect(r.bodyOverflowY).toBe('auto')
  expect(r.bodyScrolls, '正文区在限高内可滚动').toBe(true)
  expect(r.bodyMaxHeight, '正文限高生效（非 none）').not.toBe('none')
  // 页脚高度含按钮行高，Firefox 字体行高偏高（实测 62.4–64.9）
  expect(r.footerHeight).toBeGreaterThanOrEqual(61)
  expect(r.footerHeight).toBeLessThanOrEqual(66)
  expect(r.footerToDialogBottom, '页脚吸底贴近对话框底边（不随正文滚走）').toBeLessThanOrEqual(2)
})

// title 双通道消费契约（React 19 property 通道事实来源：frameworks 指南「全局属性与 property 通道」节）：
// ① property 赋值（React `title={...}` 实际路径）经反射型 IDL 同步成 attribute → 组件消费；
// ② setAttribute 通道同效；③ 组件渲染进标题栏后**移除 attribute**（防原生 tooltip），
// 因此 DOM 无残留是正常行为——判生效看标题栏渲染。三形态固化，防回归。
test('modal title：property/setAttribute/插入前赋值三通道均消费（attribute 即删，标题栏渲染）', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => !!document.querySelector('oas-modal')?.shadowRoot)
  const r = await page.evaluate(async () => {
    await customElements.whenDefined('oas-modal')
    const read = (m: HTMLElement) => ({
      attr: m.getAttribute('title'),
      bar: m.shadowRoot?.querySelector<HTMLElement>('.title, [part="title"]')?.textContent ?? null,
    })
    // ① 已连接后 property 赋值（React 19 对 title 的路径：el.title = v → 反射 attribute → 消费）
    const a = document.createElement('oas-modal')
    document.body.appendChild(a)
    a.title = '属性通道'
    const afterProp = read(a)
    // ② attribute 通道
    a.setAttribute('title', 'attribute 通道')
    const afterAttr = read(a)
    // ③ 插入前赋值（React 渲染：props 先于 DOM 插入设置）
    const b = document.createElement('oas-modal')
    b.title = '插入前赋值'
    document.body.appendChild(b)
    const beforeInsert = read(b)
    a.remove()
    b.remove()
    return { afterProp, afterAttr, beforeInsert }
  })
  expect(r.afterProp.bar, 'property 赋值 → 标题栏消费').toBe('属性通道')
  expect(r.afterProp.attr, '消费后 attribute 即删（防原生 tooltip）').toBeNull()
  expect(r.afterAttr.bar, 'setAttribute → 标题栏消费').toBe('attribute 通道')
  expect(r.afterAttr.attr, '消费后 attribute 即删').toBeNull()
  expect(r.beforeInsert.bar, '插入前 property 赋值 → 连接时消费').toBe('插入前赋值')
  expect(r.beforeInsert.attr, '消费后 attribute 即删').toBeNull()
})

// 缺陷固化（NVDA 实抓）：从 oas-button 打开 modal 时 previousFocus 是不可聚焦的宿主，
// 旧还原逻辑 host.focus() 是 no-op → 关闭后焦点丢到 body；修复后应退化到 shadow 内首个可聚焦控件
test('modal：从 oas-button 打开并关闭后，焦点回到该按钮（宿主经 shadow 内控件还原）', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-modal')
  const r = await page.evaluate(async () => {
    const modal = document.querySelector('oas-modal')!
    const opener = modal.previousElementSibling as HTMLElement
    const inner = opener.shadowRoot!.querySelector('button')!
    inner.focus()
    const focusedTag = document.activeElement?.tagName ?? null
    modal.setAttribute('visible', '')
    await new Promise((res) => setTimeout(res, 600))
    const insideTag = document.activeElement?.tagName ?? null
    const insideIsPortal = document.activeElement?.classList?.contains('oas-portal-modal') ?? false
    window.__ovlRoot(modal)!.querySelector<HTMLElement>('.close-btn')!.click()
    await new Promise((res) => setTimeout(res, 600))
    return {
      openerTag: opener.tagName,
      focusedTag,
      insideTag,
      insideIsPortal,
      afterCloseTag: document.activeElement?.tagName ?? null,
      visible: modal.hasAttribute('visible'),
    }
  })
  expect(r.openerTag, 'basic demo 的打开按钮紧邻 modal').toBe('OAS-BUTTON')
  expect(r.focusedTag, '聚焦 shadow 内按钮后 activeElement 落宿主').toBe('OAS-BUTTON')
  expect(r.insideTag === 'OAS-MODAL' || r.insideIsPortal, `打开后焦点入对话框（实际 ${r.insideTag}）`).toBe(true)
  expect(r.visible, '关闭后 visible 移除').toBe(false)
  expect(r.afterCloseTag, '关闭后焦点回到打开按钮宿主（不丢到 body）').toBe('OAS-BUTTON')
})

// ===== 面板外缘描边（暗色辨识度）回归 =====
// 直连 dev watch 实时产物 packages/ui/dist/feedback/modal/index.js（importmap 映射各包 dist），
// 不读 dist/cdn.js 或 docs 预构建 chunk，确保样式断言跑在最新组件产物上。
const MODAL_DIST_DIRS: Record<string, string> = {
  __qa_modal_border_ui__: fileURLToPath(new URL('../dist/', import.meta.url)),
  __qa_modal_border_core__: fileURLToPath(new URL('../../core/dist/', import.meta.url)),
  __qa_modal_border_i18n__: fileURLToPath(new URL('../../i18n/dist/', import.meta.url)),
  __qa_modal_border_icons__: fileURLToPath(new URL('../../icons/dist/', import.meta.url)),
}

const MODAL_BORDER_IMPORTMAP = JSON.stringify({
  imports: {
    '@oas-ui/ui': '/__qa_modal_border_ui__/index.js',
    '@oas-ui/ui/': '/__qa_modal_border_ui__/',
    '@oas-ui/core': '/__qa_modal_border_core__/index.js',
    '@oas-ui/core/': '/__qa_modal_border_core__/',
    '@oas-ui/i18n': '/__qa_modal_border_i18n__/index.js',
    '@oas-ui/i18n/': '/__qa_modal_border_i18n__/',
    '@oas-ui/icons': '/__qa_modal_border_icons__/index.js',
    '@oas-ui/icons/': '/__qa_modal_border_icons__/',
  },
})

async function openModalLiveFixture(
  page: import('@playwright/test').Page,
  body: string,
  readySel: string,
): Promise<string[]> {
  const issues: string[] = []
  page.on('console', (m) => {
    if (m.type() !== 'error' && m.type() !== 'warning') return
    if (/_ga_RXS142HBXF|Google Analytics|gtag/.test(m.text())) return
    if (/scroll-linked positioning effect/i.test(m.text())) return
    issues.push(`${m.type()}: ${m.text()}`)
  })
  page.on('pageerror', (e) => issues.push(`pageerror: ${e.message}`))

  for (const [prefix, dir] of Object.entries(MODAL_DIST_DIRS)) {
    const root = resolve(dir)
    await page.route(`**/${prefix}/**`, (route) => {
      const pathname = decodeURIComponent(new URL(route.request().url()).pathname)
      const rel = pathname.split(`/${prefix}/`)[1] ?? ''
      const filePath = [join(root, rel), join(root, `${rel}.js`)].find((p) => {
        const relToRoot = relative(root, p)
        return (
          relToRoot !== '' &&
          !relToRoot.startsWith('..') &&
          !isAbsolute(relToRoot) &&
          existsSync(p) &&
          statSync(p).isFile()
        )
      })
      if (!filePath) {
        return route.fulfill({ status: 404, contentType: 'text/plain', body: `missing: ${prefix}/${rel}` })
      }
      return route.fulfill({ path: filePath, contentType: 'text/javascript; charset=utf-8' })
    })
  }

  const themeCss = readFileSync(fileURLToPath(new URL('../../theme/index.css', import.meta.url)), 'utf8')
  const html =
    `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<style>${themeCss}\nhtml, body { margin: 0; padding: 0; }</style>` +
    `<script type="importmap">${MODAL_BORDER_IMPORTMAP}</script>` +
    `</head><body>${body}` +
    `<script type="module">` +
    `import '/__qa_modal_border_ui__/feedback/modal/index.js';` +
    `import '/__qa_modal_border_ui__/basic/button/index.js';` +
    `window.__oasModalBorderReady = true` +
    `</script></body></html>`
  await page.route('**/__oas_modal_border__', (route) =>
    route.fulfill({ contentType: 'text/html; charset=utf-8', body: html }),
  )
  await page.goto('/__oas_modal_border__', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(
    (sel) =>
      (window as unknown as { __oasModalBorderReady?: boolean }).__oasModalBorderReady === true &&
      window.__ovlRoot(document.querySelector(sel))?.querySelector('.dialog[data-open]') != null,
    readySel,
    { timeout: 15000 },
  )
  // 打开缩放动画落定（静息 transform: none）后再量测几何，避免过渡插值干扰
  await page.waitForFunction(
    (sel) => {
      const d = window.__ovlRoot(document.querySelector(sel))?.querySelector<HTMLElement>('.dialog[data-open]')
      return d != null && getComputedStyle(d).transform === 'none'
    },
    readySel,
    { timeout: 5000 },
  )
  return issues
}

function openModalBorderFixture(page: import('@playwright/test').Page): Promise<string[]> {
  return openModalLiveFixture(
    page,
    `<oas-modal id="m-border" visible title="列设置确认"><p>隐藏「价格」列？</p></oas-modal>`,
    '#m-border',
  )
}

test('modal 面板描边：亮/暗主题 1px token 描边 + border-box 外宽 520 不膨胀，全屏零边框零横向溢出，Esc 回收', async ({
  page,
}) => {
  const issues = await openModalBorderFixture(page)

  const readPanel = () =>
    page.evaluate(() => {
      const m = document.querySelector('#m-border')!
      const root = window.__ovlRoot(m)!
      const dialog = root.querySelector<HTMLElement>('.dialog')!
      const header = root.querySelector<HTMLElement>('.header')!
      const footer = root.querySelector<HTMLElement>('.footer')!
      const cs = getComputedStyle(dialog)
      const r = dialog.getBoundingClientRect()
      const probe = document.createElement('div')
      probe.style.color = 'var(--oas-color-border)'
      document.body.appendChild(probe)
      const expectedColor = getComputedStyle(probe).color
      probe.remove()
      return {
        boxSizing: cs.boxSizing,
        borderTopWidth: cs.borderTopWidth,
        borderTopStyle: cs.borderTopStyle,
        borderTopColor: cs.borderTopColor,
        rawToken: getComputedStyle(document.documentElement)
          .getPropertyValue('--oas-color-border')
          .trim()
          .toLowerCase(),
        expectedColor,
        width: r.width,
        height: r.height,
        headerBorderBottom: getComputedStyle(header).borderBottomWidth,
        footerBorderTop: getComputedStyle(footer).borderTopWidth,
        innerNoHOverflow: dialog.scrollWidth <= dialog.clientWidth,
        vw: window.innerWidth,
        vh: window.innerHeight,
        scrollW: document.documentElement.scrollWidth,
      }
    })

  // 浅色：1px solid 描边（--oas-color-border = #e4e4e7），外宽精确 520px，头/尾分隔线完整
  const light = await readPanel()
  expect(light.boxSizing).toBe('border-box')
  expect(light.borderTopWidth).toBe('1px')
  expect(light.borderTopStyle).toBe('solid')
  expect(light.rawToken).toBe('#e4e4e7')
  expect(light.borderTopColor).toBe(light.expectedColor)
  expect(light.borderTopColor).toBe('rgb(228, 228, 231)')
  expect(light.width).toBe(520)
  expect(light.headerBorderBottom).toBe('1px')
  expect(light.footerBorderTop).toBe('1px')
  expect(light.innerNoHOverflow).toBe(true)

  // 切暗色：portal 宿主转发变量随主题刷新，描边解析为暗色 token #52525b
  await page.evaluate(() => document.documentElement.classList.add('dark'))
  await expect.poll(async () => (await readPanel()).borderTopColor, { timeout: 5000 }).toBe('rgb(82, 82, 91)')
  const dark = await readPanel()
  expect(dark.rawToken).toBe('#52525b')
  expect(dark.borderTopColor).toBe(dark.expectedColor)
  expect(dark.width).toBe(520)

  // 暗色全屏：border 归 0、铺满视口、零横向溢出
  await page.evaluate(() => document.querySelector('#m-border')!.setAttribute('fullscreen', ''))
  await page.waitForFunction(
    () => window.__ovlRoot(document.querySelector('#m-border'))?.querySelector('.dialog[data-fullscreen]') != null,
    null,
    { timeout: 5000 },
  )
  const fsDark = await readPanel()
  expect(fsDark.borderTopWidth).toBe('0px')
  expect(fsDark.width).toBe(fsDark.vw)
  expect(fsDark.height).toBe(fsDark.vh)
  expect(fsDark.scrollW).toBe(fsDark.vw)

  // 退出全屏并还原浅色：恢复 1px 描边与 520px 外宽
  await page.evaluate(() => {
    document.documentElement.classList.remove('dark')
    document.querySelector('#m-border')!.removeAttribute('fullscreen')
  })
  await page.waitForFunction(
    () => {
      const d = window.__ovlRoot(document.querySelector('#m-border'))?.querySelector<HTMLElement>('.dialog')
      return d != null && !d.hasAttribute('data-fullscreen') && getComputedStyle(d).borderTopWidth === '1px'
    },
    null,
    { timeout: 5000 },
  )
  const restored = await readPanel()
  expect(restored.borderTopWidth).toBe('1px')
  expect(restored.borderTopColor).toBe('rgb(228, 228, 231)')
  expect(restored.width).toBe(520)

  // 浅色全屏同样零横向溢出
  await page.evaluate(() => document.querySelector('#m-border')!.setAttribute('fullscreen', ''))
  await page.waitForFunction(
    () => window.__ovlRoot(document.querySelector('#m-border'))?.querySelector('.dialog[data-fullscreen]') != null,
    null,
    { timeout: 5000 },
  )
  const fsLight = await readPanel()
  expect(fsLight.borderTopWidth).toBe('0px')
  expect(fsLight.width).toBe(fsLight.vw)
  expect(fsLight.height).toBe(fsLight.vh)
  expect(fsLight.scrollW).toBe(fsLight.vw)

  // Esc 关闭并回收默认 portal 宿主
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('#m-border')?.hasAttribute('visible'), null, {
    timeout: 5000,
  })
  await page.waitForFunction(() => document.querySelector('.oas-portal-modal') == null, null, { timeout: 5000 })
  expect(issues, `console/pageerror 零告警（实得 ${JSON.stringify(issues)}）`).toEqual([])
})

test('modal centered：短内容保持自然高并精确居中，超高内容受 max-height 封顶不越界', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const issues = await openModalLiveFixture(
    page,
    `<oas-modal id="m-centered" centered visible title="删除确认"><p style="margin:0">确定删除该列吗？</p></oas-modal>`,
    '#m-centered',
  )

  const readGeom = () =>
    page.evaluate(() => {
      const m = document.querySelector('#m-centered')!
      const root = window.__ovlRoot(m)!
      const dialog = root.querySelector<HTMLElement>('.dialog')!
      const body = root.querySelector<HTMLElement>('[part="body"]')!
      const r = dialog.getBoundingClientRect()
      return {
        top: r.top,
        bottom: r.bottom,
        height: r.height,
        centerY: (r.top + r.bottom) / 2,
        viewportCenterY: window.innerHeight / 2,
        inlineHeight: dialog.style.height,
        centeredAttr: dialog.hasAttribute('data-centered'),
        bodyScrolls: body.scrollHeight > body.clientHeight + 1,
      }
    })

  // 短内容：高度由内容决定（<300px，而非被 inset:0 + height:auto 拉伸至 90vh=720px），且垂直精确居中
  const shortBox = await readGeom()
  expect(shortBox.centeredAttr).toBe(true)
  expect(shortBox.inlineHeight).toBe('')
  expect(shortBox.height, '短内容居中对话框不得拉伸填满视口').toBeLessThan(300)
  expect(shortBox.height).toBeGreaterThan(100)
  expect(Math.abs(shortBox.centerY - shortBox.viewportCenterY)).toBeLessThanOrEqual(2)

  // 注入 1200px 超高内容：被 max-height（90dvh = 720px）封顶，仍居中且不越出视口，正文内部滚动
  await page.evaluate(() => {
    const m = document.querySelector('#m-centered')!
    m.innerHTML = '<div style="height:1200px">超高内容</div>'
  })
  await expect.poll(async () => (await readGeom()).bodyScrolls, { timeout: 5000 }).toBe(true)
  const tallBox = await readGeom()
  expect(tallBox.height).toBeLessThanOrEqual(800 * 0.9 + 1)
  expect(tallBox.height).toBeGreaterThan(600)
  expect(tallBox.top).toBeGreaterThanOrEqual(0)
  expect(tallBox.bottom).toBeLessThanOrEqual(800)
  expect(Math.abs(tallBox.centerY - tallBox.viewportCenterY)).toBeLessThanOrEqual(2)

  // 移除 centered：回落默认 top:100px 布局（无内联 height 残留）
  await page.evaluate(() => document.querySelector('#m-centered')!.removeAttribute('centered'))
  await page.waitForFunction(
    () =>
      window
        .__ovlRoot(document.querySelector('#m-centered'))
        ?.querySelector('.dialog')
        ?.hasAttribute('data-centered') === false,
    null,
    { timeout: 5000 },
  )
  const uncentered = await readGeom()
  expect(uncentered.centeredAttr).toBe(false)
  expect(uncentered.inlineHeight).toBe('')
  expect(uncentered.top).toBe(100)

  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('#m-centered')?.hasAttribute('visible'), null, {
    timeout: 5000,
  })
  await page.waitForFunction(() => document.querySelector('.oas-portal-modal') == null, null, { timeout: 5000 })
  expect(issues, `console/pageerror 零告警（实得 ${JSON.stringify(issues)}）`).toEqual([])
})

test('modal footer 插槽：包裹容器与多直接子项按钮均有 8px 间距，点击提交派发 oas-click 并关闭', async ({ page }) => {
  const issues = await openModalLiveFixture(
    page,
    `<oas-modal id="m-footer" visible title="提交确认">` +
      `<p>确认提交当前任务？</p>` +
      `<span slot="footer"><oas-button id="btn-cancel">取消</oas-button><oas-button id="btn-submit" type="primary">提交任务</oas-button></span>` +
      `</oas-modal>` +
      `<oas-modal id="m-footer-direct" title="直接子项">` +
      `<p>直接子项按钮</p>` +
      `<oas-button slot="footer" id="btn-prev">上一步</oas-button>` +
      `<oas-button slot="footer" id="btn-next" type="primary">下一步</oas-button>` +
      `</oas-modal>`,
    '#m-footer',
  )
  await page.waitForFunction(
    () => document.querySelector('#btn-submit')?.shadowRoot?.querySelector('button') != null,
    null,
    { timeout: 5000 },
  )

  const wrapped = await page.evaluate(() => {
    const wrap = document.querySelector<HTMLElement>('span[slot="footer"]')!
    const r1 = document.querySelector('#btn-cancel')!.getBoundingClientRect()
    const r2 = document.querySelector('#btn-submit')!.getBoundingClientRect()
    const m = document.querySelector('#m-footer')!
    const actions = window.__ovlRoot(m)!.querySelector<HTMLElement>('[part="footer-actions"]')!
    return {
      wrapDisplay: getComputedStyle(wrap).display,
      wrapGap: getComputedStyle(wrap).columnGap,
      gapPx: r2.left - r1.right,
      builtinHidden: actions.hidden,
    }
  })
  // <slot> 为 display:contents 时包裹 span 是 .footer 的 flex 项，按 CSS Display §2.7 块化规则
  // inline-flex 的计算值被块化为 flex（与内置 .footer-actions 同为 inline-flex → computed flex）
  expect(['flex', 'inline-flex'], '包裹容器计算 display 应为 flex/inline-flex').toContain(wrapped.wrapDisplay)
  expect(wrapped.wrapGap).toBe('8px')
  expect(wrapped.gapPx, '包裹容器内两个按钮间距应为 8px（亚像素容差 ≥7px）').toBeGreaterThanOrEqual(7)
  expect(wrapped.builtinHidden, '使用 footer 插槽时内置按钮组隐藏').toBe(true)

  // 真实点击「提交任务」→ oas-click 冒泡到 modal，宿主关闭弹窗
  await page.evaluate(() => {
    ;(window as unknown as { __submitClicks: number }).__submitClicks = 0
    const m = document.querySelector('#m-footer')!
    m.addEventListener('oas-click', (e) => {
      if ((e.target as HTMLElement).id === 'btn-submit') {
        ;(window as unknown as { __submitClicks: number }).__submitClicks++
        m.removeAttribute('visible')
      }
    })
  })
  await page.locator('#btn-submit').click()
  await page.waitForFunction(() => !document.querySelector('#m-footer')?.hasAttribute('visible'), null, {
    timeout: 5000,
  })
  expect(await page.evaluate(() => (window as unknown as { __submitClicks: number }).__submitClicks)).toBe(1)
  await page.waitForFunction(() => document.querySelector('.oas-portal-modal') == null, null, { timeout: 5000 })

  // 多个直接 <oas-button slot="footer"> 子项：由 .footer 的 flex gap 分隔
  await page.evaluate(() => document.querySelector('#m-footer-direct')!.setAttribute('visible', ''))
  await page.waitForFunction(
    () => {
      const d = window
        .__ovlRoot(document.querySelector('#m-footer-direct'))
        ?.querySelector<HTMLElement>('.dialog[data-open]')
      return d != null && getComputedStyle(d).transform === 'none'
    },
    null,
    { timeout: 5000 },
  )
  const directGap = await page.evaluate(() => {
    const r1 = document.querySelector('#btn-prev')!.getBoundingClientRect()
    const r2 = document.querySelector('#btn-next')!.getBoundingClientRect()
    return r2.left - r1.right
  })
  expect(directGap, '多个直接 slot=footer 按钮间距应 ≥7px').toBeGreaterThanOrEqual(7)

  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('#m-footer-direct')?.hasAttribute('visible'), null, {
    timeout: 5000,
  })
  await page.waitForFunction(() => document.querySelector('.oas-portal-modal') == null, null, { timeout: 5000 })
  expect(issues, `console/pageerror 零告警（实得 ${JSON.stringify(issues)}）`).toEqual([])
})

// ===== 拖拽残留回归：拖拽 → 关闭 → 再打开，定位必须回归 CSS 居中（I-1 固化） =====
// onDrag 写入的 margin:0 / right:auto / inset:auto 若不随关闭收尾清零，重开后内联
// right:auto + margin:0 压过 inset-inline:0 + margin-inline:auto 水平居中（钉死左缘），
// centered 下 margin:0 还压掉垂直居中。断言：拖拽真实移动 ≥60px → 关闭 → 重开 →
// 水平（centered 含垂直）中心与视口中心偏差 ≤2px，拖拽内联（margin/right/inset）为空。
test('modal draggable：拖拽 → 关闭 → 再打开后定位回归居中，拖拽内联零残留', async ({ page }) => {
  const issues = await openModalLiveFixture(
    page,
    `<oas-modal id="m-drag" draggable visible title="拖拽回归"><p style="margin:0">拖拽内容</p></oas-modal>` +
      `<oas-modal id="m-drag-centered" draggable centered title="拖拽居中回归"><p style="margin:0">居中内容</p></oas-modal>`,
    '#m-drag',
  )

  const dialogGeom = (id: string) =>
    page.evaluate((mid) => {
      const d = window.__ovlRoot(document.querySelector(mid))!.querySelector<HTMLElement>('.dialog')!
      const r = d.getBoundingClientRect()
      return {
        left: r.left,
        top: r.top,
        centerX: (r.left + r.right) / 2,
        centerY: (r.top + r.bottom) / 2,
        margin: d.style.margin,
        right: d.style.right,
        inset: d.style.inset,
        inlineLeft: d.style.left,
      }
    }, id)

  const waitStable = (id: string) =>
    page.waitForFunction(
      (mid) => {
        const d = window.__ovlRoot(document.querySelector(mid))?.querySelector<HTMLElement>('.dialog[data-open]')
        return d != null && getComputedStyle(d).transform === 'none'
      },
      id,
      { timeout: 5000 },
    )

  /** 真实鼠标拖拽标题栏（移动 dx/dy），返回拖后中心 */
  const dragHeader = async (id: string, dx: number, dy: number) => {
    const header = await page.evaluate((mid) => {
      const h = window.__ovlRoot(document.querySelector(mid))!.querySelector<HTMLElement>('.header')!
      const r = h.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    }, id)
    const before = await dialogGeom(id)
    await page.mouse.move(header.x, header.y)
    await page.mouse.down()
    await page.mouse.move(header.x + dx, header.y + dy, { steps: 6 })
    await page.mouse.up()
    return { before, after: await dialogGeom(id) }
  }

  // —— 普通 draggable：拖拽移动 → Esc 关闭 → 重开 → 水平回中 ——
  const d1 = await dragHeader('#m-drag', 90, 50)
  expect(
    Math.hypot(d1.after.centerX - d1.before.centerX, d1.after.centerY - d1.before.centerY),
    '拖拽应真实移动对话框 ≥60px（夹具有效性）',
  ).toBeGreaterThanOrEqual(60)
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('#m-drag')?.hasAttribute('visible'), null, {
    timeout: 5000,
  })
  await page.waitForFunction(() => document.querySelector('.oas-portal-modal') == null, null, { timeout: 5000 })
  await page.evaluate(() => document.querySelector('#m-drag')!.setAttribute('visible', ''))
  await waitStable('#m-drag')
  const reopened = await dialogGeom('#m-drag')
  expect(
    Math.abs(reopened.centerX - (await page.evaluate(() => window.innerWidth / 2))),
    '重开后水平中心应回归视口中轴（偏差 ≤2px）',
  ).toBeLessThanOrEqual(2)
  expect(reopened.margin, '重开后拖拽 margin 内联应为空').toBe('')
  expect(reopened.right, '重开后拖拽 right 内联应为空').toBe('')
  expect(reopened.inset, '重开后拖拽 inset 内联应为空').toBe('')

  // 关闭普通实例，避免两实例叠遮罩
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => document.querySelector('.oas-portal-modal') == null, null, { timeout: 5000 })

  // —— draggable + centered：拖拽移动 → Esc 关闭 → 重开 → 水平+垂直双回中 ——
  await page.evaluate(() => document.querySelector('#m-drag-centered')!.setAttribute('visible', ''))
  await waitStable('#m-drag-centered')
  const d2 = await dragHeader('#m-drag-centered', 80, -60)
  expect(
    Math.hypot(d2.after.centerX - d2.before.centerX, d2.after.centerY - d2.before.centerY),
    '居中实例拖拽应真实移动 ≥60px（夹具有效性）',
  ).toBeGreaterThanOrEqual(60)
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('#m-drag-centered')?.hasAttribute('visible'), null, {
    timeout: 5000,
  })
  await page.waitForFunction(() => document.querySelector('.oas-portal-modal') == null, null, { timeout: 5000 })
  await page.evaluate(() => document.querySelector('#m-drag-centered')!.setAttribute('visible', ''))
  await waitStable('#m-drag-centered')
  const reopenedC = await dialogGeom('#m-drag-centered')
  expect(
    Math.abs(reopenedC.centerX - (await page.evaluate(() => window.innerWidth / 2))),
    '居中实例重开后水平中心偏差 ≤2px',
  ).toBeLessThanOrEqual(2)
  expect(
    Math.abs(reopenedC.centerY - (await page.evaluate(() => window.innerHeight / 2))),
    '居中实例重开后垂直中心偏差 ≤2px（margin:0 残留会压掉垂直居中）',
  ).toBeLessThanOrEqual(2)
  expect(reopenedC.margin).toBe('')
  expect(reopenedC.right).toBe('')
  expect(reopenedC.inset).toBe('')

  await page.keyboard.press('Escape')
  await page.waitForFunction(() => document.querySelector('.oas-portal-modal') == null, null, { timeout: 5000 })
  expect(issues, `console/pageerror 零告警（实得 ${JSON.stringify(issues)}）`).toEqual([])
})
