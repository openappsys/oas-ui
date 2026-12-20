// 原生 top-layer 后端回归（opt-in）：modal / drawer 的 `top-layer` 开关在支持
// `HTMLDialogElement.showModal` 的环境以 `<dialog data-oas-top-layer-host>` 顶层宿主渲染。
// 覆盖：包含块陷阱卡片内仍进 top layer（压过高 z 兄弟）、嵌套 select 归属 dialog 且可点写回、
// Esc 逐层退出（先收下拉再关模态）与关闭动画后宿主回收/焦点归还、drawer 四向开合、
// 开态动态切后端（dialog ⇄ div portal）、不支持环境回退 portal 且无报错。
import { test, expect } from '@playwright/test'
import { fileURLToPath } from 'node:url'
import { isSpecConsoleNoise } from './helpers'

/** packages/ui/dist/cdn.js：自包含构建产物，独立 fixture 页直接加载 */
const builtCdn = fileURLToPath(new URL('../dist/cdn.js', import.meta.url))

/** 独立真实页面：路由空 HTML（charset=utf-8）+ 模块脚本加载构建产物 */
async function openFixture(page: import('@playwright/test').Page, body: string, init?: () => void): Promise<string[]> {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (msg) => {
    if (msg.type() !== 'error' && msg.type() !== 'warning') return
    // 引擎级无关提示（与组件行为无关）过滤
    if (isSpecConsoleNoise(msg.text())) return
    errors.push(`${msg.type()}: ${msg.text()}`)
  })
  if (init) await page.addInitScript(init)
  await page.route('**/__qa_top_layer_cdn__/**', (route) =>
    route.fulfill({ path: builtCdn, contentType: 'text/javascript; charset=utf-8' }),
  )
  await page.route('**/__qa_top_layer_page__', (route) =>
    route.fulfill({
      // 无 charset 的 text/html 会被按 latin1 解码：fixture 里的中文全乱码
      contentType: 'text/html; charset=utf-8',
      body: `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>
        body { margin: 0; padding: 0 }
        .trap-card {
          position: relative; z-index: 1; transform: scale(0.95); overflow: hidden;
          height: 180px; margin: 12px; border: 1px solid #888;
        }
      </style></head><body>${body}<script type="module">import '/__qa_top_layer_cdn__/cdn.js'</script></body></html>`,
    }),
  )
  await page.goto('/__qa_top_layer_page__')
  await page.waitForFunction(
    () => customElements.get('oas-modal') != null && customElements.get('oas-drawer') != null,
    null,
    { timeout: 15000 },
  )
  return errors
}

/** 等组件的 portal 宿主出现且面板过渡到打开静息态（transform none） */
async function waitOpen(
  page: import('@playwright/test').Page,
  selector: string,
  portalClass: string,
  panelPart: string,
): Promise<void> {
  await page.waitForFunction(
    ({ selector, portalClass, panelPart }) => {
      const comp = document.querySelector(selector)
      const host = [...document.querySelectorAll<HTMLElement>(portalClass)].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
      )
      if (!host) return false
      const panel = host.shadowRoot?.querySelector(panelPart) as HTMLElement | null
      if (panel == null) return false
      // 过渡动画在跑时不算稳态（Firefox 在过渡首帧可能先报 none 再回到过渡矩阵）
      const anims = typeof panel.getAnimations === 'function' ? panel.getAnimations() : []
      if (anims.some((a) => a.playState === 'running')) return false
      return getComputedStyle(panel).transform === 'none'
    },
    { selector, portalClass, panelPart },
    { timeout: 8000 },
  )
}

/** 等 portal 宿主回收（关闭动画播完 + 会话销毁） */
async function waitClosed(page: import('@playwright/test').Page, selector: string, portalClass: string): Promise<void> {
  await page.waitForFunction(
    ({ selector, portalClass }) => {
      const comp = document.querySelector(selector)
      return ![...document.querySelectorAll<HTMLElement>(portalClass)].some(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
      )
    },
    { selector, portalClass },
    { timeout: 8000 },
  )
}

test('modal top-layer：陷阱卡片内仍进 top layer（宿主 dialog、遮罩满屏、压过高 z 兄弟）', async ({ page }) => {
  const errors = await openFixture(
    page,
    `<div class="trap-card" id="card">
      <button id="under-btn" type="button">卡片内容</button>
      <oas-modal id="m" top-layer title="顶层模态"><p>顶层内容</p><button id="m-btn" type="button">模态按钮</button></oas-modal>
    </div>`,
  )
  await page.evaluate(() => document.querySelector('#m')!.setAttribute('visible', ''))
  await waitOpen(page, '#m', '.oas-portal-modal', '[part="dialog"]')
  const r = await page.evaluate(async () => {
    await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)))
    const comp = document.querySelector('#m')!
    const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
    )!
    const root = host.shadowRoot!
    const mask = root.querySelector<HTMLElement>('[part="mask"]')!
    const panel = root.querySelector<HTMLElement>('[part="dialog"]')!
    const mr = mask.getBoundingClientRect()
    const pr = panel.getBoundingClientRect()
    // 插入最高可能的 z-index 兄弟（top-layer 之外的一切都应被它盖住，除非模态在 top layer）
    const high = document.createElement('div')
    high.id = 'high-z-sibling'
    high.style.cssText =
      'position: fixed; inset: 0; z-index: 2147483647; background: transparent; pointer-events: auto;'
    document.body.appendChild(high)
    const vw = window.innerWidth
    const vh = window.innerHeight
    const cornerHit = document.elementFromPoint(8, vh - 8)
    const centerHit = document.elementFromPoint(pr.left + pr.width / 2, pr.top + pr.height / 2)
    const hitInHost = (el: Element | null): boolean =>
      el != null && (el === host || el === mask || (host.contains(el) && !high.contains(el)) || el === high)
    const cs = getComputedStyle(host)
    return {
      tag: host.tagName,
      topLayerAttr: host.hasAttribute('data-oas-top-layer-host'),
      portalAttr: host.hasAttribute('data-oas-modal-portal'),
      open: (host as HTMLDialogElement).open === true,
      maskW: Math.round(mr.width),
      maskH: Math.round(mr.height),
      maskX: Math.round(mr.left),
      maskY: Math.round(mr.top),
      panelInView: pr.width > 100 && pr.height > 60 && pr.left >= 0 && pr.top >= 0 && pr.bottom <= vh + 1,
      position: cs.position,
      background: cs.backgroundColor,
      cornerIsHigh: cornerHit === high,
      centerIsHigh: centerHit === high,
      cornerHitInHost: hitInHost(cornerHit),
      centerHitInHost: hitInHost(centerHit),
      highCount: document.querySelectorAll('#high-z-sibling').length,
    }
  })
  expect(r.tag, '宿主为原生 dialog').toBe('DIALOG')
  expect(r.topLayerAttr).toBe(true)
  expect(r.portalAttr, '既有 portal 标记保持').toBe(true)
  expect(r.open, 'showModal 后 open').toBe(true)
  expect(r.position).toBe('fixed')
  expect(r.background, '宿主背景透明（视觉遮罩由内部 .mask 承载）').not.toBe('rgb(255, 255, 255)')
  expect(r.maskX).toBeLessThanOrEqual(1)
  expect(r.maskY).toBeLessThanOrEqual(1)
  expect(r.maskW).toBe(await page.evaluate(() => window.innerWidth))
  expect(r.maskH).toBe(await page.evaluate(() => window.innerHeight))
  expect(r.panelInView, '面板完整可见且在视口内').toBe(true)
  expect(r.cornerIsHigh, '高 z 兄弟未盖住顶层模态遮罩').toBe(false)
  expect(r.centerIsHigh, '高 z 兄弟未盖住顶层模态面板').toBe(false)
  expect(r.cornerHitInHost, '视口角落命中顶层宿主内遮罩').toBe(true)
  expect(r.centerHitInHost, '面板中心命中顶层宿主内面板').toBe(true)

  // 关闭：关闭动画播完后 dialog 宿主移除
  await page.evaluate(() => document.querySelector('#m')!.removeAttribute('visible'))
  await waitClosed(page, '#m', '.oas-portal-modal')
  const after = await page.evaluate(() => ({
    dialogs: document.querySelectorAll('dialog[data-oas-modal-portal]').length,
    restored: document.querySelector('#m')!.shadowRoot!.querySelector('.dialog') != null,
  }))
  expect(after.dialogs, '关闭后 dialog 宿主移除').toBe(0)
  expect(after.restored, '面板还原组件 shadow').toBe(true)
  expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
})

test('modal top-layer：嵌套 select 下拉归属 dialog 内并可真实点击写回', async ({ page }) => {
  const errors = await openFixture(
    page,
    `<div class="trap-card">
      <oas-modal id="m" top-layer title="嵌套下拉">
        <oas-select id="sel" placeholder="请选择">
          <oas-option value="a">选项甲</oas-option>
          <oas-option value="b">选项乙</oas-option>
        </oas-select>
      </oas-modal>
    </div>`,
  )
  await page.waitForFunction(() => customElements.get('oas-select') != null, null, { timeout: 15000 })
  await page.evaluate(() => {
    const sel = document.querySelector('#sel') as HTMLElement
    ;(window as unknown as { __selChanges: string[] }).__selChanges = []
    sel.addEventListener('oas-change', (e) => {
      ;(window as unknown as { __selChanges: string[] }).__selChanges.push(
        String((e as CustomEvent).detail?.value ?? ''),
      )
    })
  })
  await page.evaluate(() => document.querySelector('#m')!.setAttribute('visible', ''))
  await waitOpen(page, '#m', '.oas-portal-modal', '[part="dialog"]')
  // 真实点击 trigger 打开下拉
  const triggerPt = await page.evaluate(() => {
    const sel = document.querySelector('#sel')!
    const trigger = sel.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!
    const r = trigger.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })
  await page.mouse.click(triggerPt.x, triggerPt.y)
  await page.waitForFunction(
    () => {
      const host = document.querySelector<HTMLElement>('.oas-portal-select')
      const item = host?.shadowRoot?.querySelector('[part="option"]')
      return item != null && item.getBoundingClientRect().height > 0
    },
    null,
    { timeout: 8000 },
  )
  const placement = await page.evaluate(async () => {
    await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)))
    const modal = document.querySelector('#m')!
    const dialog = [...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === modal,
    )!
    const select = document.querySelector<HTMLElement>('#sel')!
    const selectHost = document.querySelector<HTMLElement>('.oas-portal-select')!
    const items = [...selectHost.shadowRoot!.querySelectorAll<HTMLElement>('[part="option"]')]
    const target = items.find((el) => (el.textContent ?? '').includes('选项乙')) ?? items[items.length - 1]!
    const ir = target.getBoundingClientRect()
    const hit = document.elementFromPoint(ir.left + ir.width / 2, ir.top + ir.height / 2)
    return {
      dialogTag: dialog.tagName,
      nestedInDialog: dialog.contains(selectHost),
      selectHostInBodyChild: selectHost.parentElement === dialog,
      selectHostInert: selectHost.closest('[inert]') != null,
      optionHit: hit === selectHost || target.contains(hit) || selectHost.shadowRoot!.contains(hit),
      optionPt: { x: ir.left + ir.width / 2, y: ir.top + ir.height / 2 },
      optionCount: items.length,
      selectId: select.id,
    }
  })
  expect(placement.dialogTag).toBe('DIALOG')
  expect(placement.nestedInDialog, '下拉宿主位于该 dialog 内（不被原生模态 inert 屏蔽）').toBe(true)
  expect(placement.selectHostInBodyChild, '下拉宿主挂入 dialog light DOM').toBe(true)
  expect(placement.selectHostInert).toBe(false)
  expect(placement.optionHit, '下拉选项可被 elementFromPoint 命中').toBe(true)
  expect(placement.optionCount).toBe(2)
  // 真实鼠标点击「选项乙」→ 写回值并派发 oas-change
  await page.mouse.click(placement.optionPt.x, placement.optionPt.y)
  await page.waitForFunction(
    () => {
      const sel = document.querySelector('#sel') as HTMLElement & { value?: unknown }
      return sel.value === 'b'
    },
    null,
    { timeout: 5000 },
  )
  const changes = await page.evaluate(() => (window as unknown as { __selChanges: string[] }).__selChanges)
  expect(changes, '点击选项真实写回并派发 oas-change').toContain('b')
  await page.evaluate(() => document.querySelector('#m')!.removeAttribute('visible'))
  await waitClosed(page, '#m', '.oas-portal-modal')
  expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
})

test('modal top-layer：Esc 逐层退出（先收下拉再关模态），动画后宿主移除、焦点归还触发器', async ({ page }) => {
  const errors = await openFixture(
    page,
    `<button id="opener" type="button">打开模态</button>
    <div class="trap-card">
      <oas-modal id="m" top-layer title="Esc 逐层">
        <oas-select id="esc-sel" placeholder="请选择">
          <oas-option value="a">选项甲</oas-option>
          <oas-option value="b">选项乙</oas-option>
        </oas-select>
      </oas-modal>
    </div>`,
  )
  await page.waitForFunction(() => customElements.get('oas-select') != null, null, { timeout: 15000 })
  await page.evaluate(() => {
    const events: Array<{ type: string; source?: string; hostPresent?: boolean }> = []
    ;(window as unknown as { __modalEvents: typeof events }).__modalEvents = events
    const modal = document.querySelector('#m')!
    modal.addEventListener('oas-close', (e) => {
      events.push({
        type: 'close',
        source: String((e as CustomEvent).detail?.source ?? ''),
        hostPresent: document.querySelector('dialog[data-oas-modal-portal]') != null,
      })
    })
    modal.addEventListener('oas-closed', () => events.push({ type: 'closed' }))
    ;(document.querySelector('#opener') as HTMLElement).focus()
  })
  await page.evaluate(() => document.querySelector('#m')!.setAttribute('visible', ''))
  await waitOpen(page, '#m', '.oas-portal-modal', '[part="dialog"]')
  // 打开嵌套 select 下拉（第一层）
  const triggerPt = await page.evaluate(() => {
    const sel = document.querySelector('#esc-sel')!
    const trigger = sel.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!
    const r = trigger.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })
  await page.mouse.click(triggerPt.x, triggerPt.y)
  await page.waitForFunction(() => document.querySelector('.oas-portal-select') != null, null, { timeout: 8000 })
  // 键盘路径需焦点在触发器上（WebKit 鼠标点按钮不自动聚焦按钮）
  await page.evaluate(() => {
    const sel = document.querySelector('#esc-sel')!
    sel.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')?.focus()
  })
  // 第一次 Esc：只收下拉，模态保持打开
  await page.keyboard.press('Escape')
  await page.waitForFunction(
    () => {
      const host = document.querySelector<HTMLElement>('.oas-portal-select')
      const item = host?.shadowRoot?.querySelector('[part="option"]') as HTMLElement | null
      return (
        host == null ||
        item == null ||
        item.getBoundingClientRect().height === 0 ||
        getComputedStyle(host).display === 'none'
      )
    },
    null,
    { timeout: 5000 },
  )
  const mid = await page.evaluate(() => {
    const modal = document.querySelector('#m')!
    const dialog = [...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === modal,
    )
    return {
      modalVisible: modal.hasAttribute('visible'),
      dialogOpen: dialog != null && (dialog as HTMLDialogElement).open === true,
      closeCount: (window as unknown as { __modalEvents: Array<{ type: string }> }).__modalEvents.filter(
        (e) => e.type === 'close',
      ).length,
    }
  })
  expect(mid.modalVisible, '第一次 Esc 只关内层下拉，模态仍可见').toBe(true)
  expect(mid.dialogOpen, 'dialog 仍在顶层打开').toBe(true)
  expect(mid.closeCount, '模态尚未派发 oas-close').toBe(0)
  // 第二次 Esc：关闭模态（经既有 Esc 层栈，保留关闭动画与事件链）
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('#m')!.hasAttribute('visible'), null, { timeout: 5000 })
  await waitClosed(page, '#m', '.oas-portal-modal')
  const events = await page.evaluate(
    () =>
      (window as unknown as { __modalEvents: Array<{ type: string; source?: string; hostPresent?: boolean }> })
        .__modalEvents,
  )
  expect(events.filter((e) => e.type === 'close').length, '一次 Esc 只关一层（不双关）').toBe(1)
  expect(events.find((e) => e.type === 'close')?.source).toBe('esc')
  expect(events.find((e) => e.type === 'close')?.hostPresent, 'oas-close 时关闭动画仍在播（dialog 仍在）').toBe(true)
  expect(events.filter((e) => e.type === 'closed').length).toBe(1)
  await page.waitForFunction(() => document.activeElement === document.querySelector('#opener'), null, {
    timeout: 5000,
  })
  expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
})

test('drawer top-layer：四向滑入/滑出正常且宿主为 dialog', async ({ page }) => {
  const errors = await openFixture(page, `<div class="trap-card" id="drawer-card"></div>`)
  const vw = await page.evaluate(() => window.innerWidth)
  const vh = await page.evaluate(() => window.innerHeight)
  for (const placement of ['left', 'right', 'top', 'bottom'] as const) {
    await page.evaluate((p) => {
      const card = document.querySelector('#drawer-card')!
      card.innerHTML = ''
      const d = document.createElement('oas-drawer')
      d.id = 'd'
      d.setAttribute('top-layer', '')
      d.setAttribute('visible', '')
      d.setAttribute('placement', p)
      d.setAttribute('title', '顶层抽屉')
      d.innerHTML = '<p>抽屉内容</p>'
      card.appendChild(d)
    }, placement)
    await waitOpen(page, '#d', '.oas-portal-drawer', '[part="panel"]')
    const info = await page.evaluate(async () => {
      await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)))
      const comp = document.querySelector('#d')!
      const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-drawer')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
      )!
      const panel = host.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!
      const pr = panel.getBoundingClientRect()
      return {
        tag: host.tagName,
        topLayer: host.hasAttribute('data-oas-top-layer-host'),
        open: (host as HTMLDialogElement).open === true,
        placement: panel.getAttribute('data-placement'),
        left: pr.left,
        top: pr.top,
        right: pr.right,
        bottom: pr.bottom,
        width: pr.width,
        height: pr.height,
        transform: getComputedStyle(panel).transform,
      }
    })
    expect(info.tag, `${placement}: 宿主 dialog`).toBe('DIALOG')
    expect(info.topLayer, `${placement}: top-layer 标记`).toBe(true)
    expect(info.open).toBe(true)
    expect(info.placement).toBe(placement)
    expect(info.transform, `${placement}: 滑入后静息态`).toBe('none')
    expect(info.width).toBeGreaterThan(50)
    expect(info.height).toBeGreaterThan(50)
    if (placement === 'left') expect(info.left).toBeLessThanOrEqual(1)
    if (placement === 'right') expect(Math.abs(info.right - vw)).toBeLessThanOrEqual(1)
    if (placement === 'top') expect(info.top).toBeLessThanOrEqual(1)
    if (placement === 'bottom') expect(Math.abs(info.bottom - vh)).toBeLessThanOrEqual(1)
    // 滑出：关闭动画播完宿主移除
    await page.evaluate(() => document.querySelector('#d')!.removeAttribute('visible'))
    await waitClosed(page, '#d', '.oas-portal-drawer')
    const gone = await page.evaluate(() => document.querySelectorAll('dialog[data-oas-drawer-portal]').length)
    expect(gone, `${placement}: 关闭后 dialog 宿主移除`).toBe(0)
  }
  expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
})

test('drawer top-layer：开态动态关/开 top-layer 后端热切换（dialog ⇄ div portal）', async ({ page }) => {
  const errors = await openFixture(
    page,
    `<div class="trap-card"><oas-drawer id="d" top-layer visible placement="right" title="切换后端"><p>内容</p></oas-drawer></div>`,
  )
  await waitOpen(page, '#d', '.oas-portal-drawer', '[part="panel"]')
  const read = () =>
    page.evaluate(() => {
      const comp = document.querySelector('#d')!
      const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-drawer')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
      )!
      return {
        tag: host.tagName,
        topLayer: host.hasAttribute('data-oas-top-layer-host'),
        hasPanel: host.shadowRoot?.querySelector('[part="panel"]') != null,
        open: (host as HTMLDialogElement).open === true,
        visible: comp.hasAttribute('visible'),
      }
    })
  expect(await read()).toMatchObject({ tag: 'DIALOG', topLayer: true, hasPanel: true, open: true, visible: true })
  await page.evaluate(() => document.querySelector('#d')!.removeAttribute('top-layer'))
  await waitOpen(page, '#d', '.oas-portal-drawer', '[part="panel"]')
  expect(await read(), '关 top-layer 回退 div portal').toMatchObject({
    tag: 'DIV',
    topLayer: false,
    hasPanel: true,
    visible: true,
  })
  await page.evaluate(() => document.querySelector('#d')!.setAttribute('top-layer', ''))
  await waitOpen(page, '#d', '.oas-portal-drawer', '[part="panel"]')
  expect(await read(), '再开 top-layer 切回 dialog').toMatchObject({
    tag: 'DIALOG',
    topLayer: true,
    hasPanel: true,
    open: true,
    visible: true,
  })
  await page.evaluate(() => document.querySelector('#d')!.removeAttribute('visible'))
  await waitClosed(page, '#d', '.oas-portal-drawer')
  expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
})

test('不支持 showModal 的环境：top-layer 自动回退 div portal，遮罩满屏且无报错', async ({ page }) => {
  const errors = await openFixture(
    page,
    `<div class="trap-card">
      <button id="bg-btn" type="button">背景按钮</button>
      <oas-modal id="m" top-layer visible title="回退"><p>回退内容</p></oas-modal>
    </div>`,
    () => {
      // 删除 showModal 特性：模拟不支持原生 dialog top-layer 的环境
      Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value: undefined })
    },
  )
  await waitOpen(page, '#m', '.oas-portal-modal', '[part="dialog"]')
  const info = await page.evaluate(async () => {
    await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)))
    const modal = document.querySelector('#m')!
    const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === modal,
    )!
    const mask = host.shadowRoot!.querySelector<HTMLElement>('[part="mask"]')!
    const mr = mask.getBoundingClientRect()
    return {
      tag: host.tagName,
      topLayer: host.hasAttribute('data-oas-top-layer-host'),
      portal: host.hasAttribute('data-oas-modal-portal'),
      maskW: Math.round(mr.width),
      maskH: Math.round(mr.height),
      bgInert: document.querySelector('#bg-btn')!.closest('[inert]') != null,
    }
  })
  expect(info.tag, '回退 div portal').toBe('DIV')
  expect(info.topLayer).toBe(false)
  expect(info.portal).toBe(true)
  expect(info.maskW).toBe(await page.evaluate(() => window.innerWidth))
  expect(info.maskH).toBe(await page.evaluate(() => window.innerHeight))
  expect(info.bgInert, '回退后手动 inert 正常生效').toBe(true)
  await page.evaluate(() => document.querySelector('#m')!.removeAttribute('visible'))
  await waitClosed(page, '#m', '.oas-portal-modal')
  expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
})

test('no-mask + top-layer modal：popover 进顶层不 inert 背景、不抢焦，背景真实可点聚焦，嵌套下拉归属 popover，Esc/✕ 回收', async ({
  page,
}) => {
  const errors = await openFixture(
    page,
    `<button id="bg-btn" type="button">背景按钮</button>
     <input id="bg-input" type="text" aria-label="背景输入" />
     <div class="trap-card">
       <oas-modal id="m" top-layer no-mask title="非模态顶层">
         <p>非模态内容</p>
         <oas-select id="sel" placeholder="请选择">
           <oas-option value="a">选项甲</oas-option>
           <oas-option value="b">选项乙</oas-option>
         </oas-select>
       </oas-modal>
     </div>`,
  )
  await page.waitForFunction(() => customElements.get('oas-select') != null, null, { timeout: 15000 })
  await page.evaluate(() => {
    ;(window as unknown as { __bgClicks: number }).__bgClicks = 0
    document.querySelector('#bg-btn')!.addEventListener('click', () => {
      ;(window as unknown as { __bgClicks: number }).__bgClicks++
    })
    ;(document.querySelector('#bg-btn') as HTMLElement).focus()
    document.querySelector('#m')!.setAttribute('visible', '')
  })
  await waitOpen(page, '#m', '.oas-portal-modal', '[part="dialog"]')
  const info = await page.evaluate(() => {
    const comp = document.querySelector('#m')!
    const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
    )!
    const mask = host.shadowRoot!.querySelector<HTMLElement>('[part="mask"]')!
    const panel = host.shadowRoot!.querySelector<HTMLElement>('[part="dialog"]')!
    const bg = document.querySelector<HTMLElement>('#bg-btn')!
    const bgRect = bg.getBoundingClientRect()
    const inputRect = document.querySelector<HTMLElement>('#bg-input')!.getBoundingClientRect()
    return {
      popoverOpen: host.matches(':popover-open'),
      topLayerAttr: host.hasAttribute('data-oas-top-layer-host'),
      maskHidden: mask.hidden,
      maskDisplay: getComputedStyle(mask).display,
      ariaModal: panel.getAttribute('aria-modal'),
      activeIsBg: document.activeElement === bg,
      bgInert: bg.closest('[inert]') != null,
      bgPt: { x: bgRect.left + bgRect.width / 2, y: bgRect.top + bgRect.height / 2 },
      inputPt: { x: inputRect.left + inputRect.width / 2, y: inputRect.top + inputRect.height / 2 },
      backdropBg: getComputedStyle(host, '::backdrop').backgroundColor,
    }
  })
  expect(info.popoverOpen, 'no-mask top-layer 宿主以 :popover-open 进入顶层').toBe(true)
  expect(info.topLayerAttr).toBe(true)
  expect(info.maskHidden, 'no-mask 遮罩不渲染').toBe(true)
  expect(info.maskDisplay).toBe('none')
  expect(info.ariaModal).toBe('false')
  expect(info.activeIsBg, '非模态打开不抢背景焦点').toBe(true)
  expect(info.bgInert, '背景无原生/手动 inert').toBe(false)
  expect(info.backdropBg, 'popover 背板透明').toBe('rgba(0, 0, 0, 0)')

  // 真实鼠标点击背景按钮：可命中并触发 click，模态保持打开（WebKit 鼠标点 button 原生不聚焦，另用 input 验聚焦）
  await page.mouse.click(info.bgPt.x, info.bgPt.y)
  const afterBgClick = await page.evaluate(() => ({
    clicks: (window as unknown as { __bgClicks: number }).__bgClicks,
    focusOutsideHost: document.activeElement !== document.querySelector('.oas-portal-modal'),
    stillOpen: document.querySelector('#m')!.hasAttribute('visible'),
  }))
  expect(afterBgClick).toEqual({ clicks: 1, focusOutsideHost: true, stillOpen: true })

  // 真实鼠标点击背景输入框：三引擎一致可聚焦（背景未被原生模态 inert）
  await page.mouse.click(info.inputPt.x, info.inputPt.y)
  expect(
    await page.evaluate(() => ({
      activeIsInput: document.activeElement === document.querySelector('#bg-input'),
      stillOpen: document.querySelector('#m')!.hasAttribute('visible'),
    })),
  ).toEqual({ activeIsInput: true, stillOpen: true })

  // 嵌套 select 下拉挂进 popover 宿主（同处顶层，不被 popover 面板盖住）
  const selPt = await page.evaluate(() => {
    const r = document
      .querySelector('#sel')!
      .shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!
      .getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })
  await page.mouse.click(selPt.x, selPt.y)
  await page.waitForFunction(
    () => document.querySelector('.oas-portal-select')?.shadowRoot?.querySelector('[part="option"]') != null,
    null,
    { timeout: 8000 },
  )
  const nested = await page.evaluate(() => {
    const popHost = document.querySelector<HTMLElement>('.oas-portal-modal')!
    const selHost = document.querySelector<HTMLElement>('.oas-portal-select')!
    const opt = [...selHost.shadowRoot!.querySelectorAll<HTMLElement>('[part="option"]')].find((el) =>
      (el.textContent ?? '').includes('选项乙'),
    )!
    const r = opt.getBoundingClientRect()
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    return {
      insidePopover: popHost.contains(selHost) && selHost.parentElement === popHost,
      optionHit: hit === selHost || opt.contains(hit) || selHost.shadowRoot!.contains(hit),
      pt: { x: r.left + r.width / 2, y: r.top + r.height / 2 },
    }
  })
  expect(nested.insidePopover, '嵌套下拉挂入非模态 popover 宿主').toBe(true)
  expect(nested.optionHit, '嵌套下拉选项真实可命中').toBe(true)
  await page.mouse.click(nested.pt.x, nested.pt.y)
  await page.waitForFunction(() => (document.querySelector('#sel') as HTMLElement & { value?: unknown }).value === 'b')

  // Esc 关闭：宿主回收、遮罩还原组件 shadow
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('#m')!.hasAttribute('visible'))
  await waitClosed(page, '#m', '.oas-portal-modal')
  expect(await page.evaluate(() => document.querySelectorAll('.oas-portal-modal').length)).toBe(0)

  // ✕ 关闭同样回收
  await page.evaluate(() => document.querySelector('#m')!.setAttribute('visible', ''))
  await waitOpen(page, '#m', '.oas-portal-modal', '[part="dialog"]')
  const closePt = await page.evaluate(() => {
    const r = document
      .querySelector('.oas-portal-modal')!
      .shadowRoot!.querySelector<HTMLElement>('[part="close"]')!
      .getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })
  await page.mouse.click(closePt.x, closePt.y)
  await page.waitForFunction(() => !document.querySelector('#m')!.hasAttribute('visible'))
  await waitClosed(page, '#m', '.oas-portal-modal')
  expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
})

test('no-mask + top-layer drawer：popover 进顶层不 inert 背景、不抢焦，背景可点聚焦，Esc/✕ 关闭回收', async ({
  page,
}) => {
  const errors = await openFixture(
    page,
    `<button id="bg-btn" type="button">背景按钮</button>
     <input id="bg-input" type="text" aria-label="背景输入" />
     <div class="trap-card">
       <oas-drawer id="d" top-layer no-mask no-mask-close title="非模态抽屉"><p>抽屉内容</p></oas-drawer>
     </div>`,
  )
  await page.evaluate(() => {
    ;(window as unknown as { __bgClicks: number }).__bgClicks = 0
    document.querySelector('#bg-btn')!.addEventListener('click', () => {
      ;(window as unknown as { __bgClicks: number }).__bgClicks++
    })
    ;(document.querySelector('#bg-btn') as HTMLElement).focus()
    document.querySelector('#d')!.setAttribute('visible', '')
  })
  await waitOpen(page, '#d', '.oas-portal-drawer', '[part="panel"]')
  const info = await page.evaluate(() => {
    const host = document.querySelector<HTMLElement>('.oas-portal-drawer')!
    const mask = host.shadowRoot!.querySelector<HTMLElement>('[part="mask"]')!
    const panel = host.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!
    const bg = document.querySelector<HTMLElement>('#bg-btn')!
    const r = bg.getBoundingClientRect()
    const ir = document.querySelector<HTMLElement>('#bg-input')!.getBoundingClientRect()
    return {
      popoverOpen: host.matches(':popover-open'),
      maskHidden: mask.hidden,
      maskDisplay: getComputedStyle(mask).display,
      ariaModal: panel.getAttribute('aria-modal'),
      activeIsBg: document.activeElement === bg,
      bgInert: bg.closest('[inert]') != null,
      bgPt: { x: r.left + r.width / 2, y: r.top + r.height / 2 },
      inputPt: { x: ir.left + ir.width / 2, y: ir.top + ir.height / 2 },
    }
  })
  expect(info).toMatchObject({
    popoverOpen: true,
    maskHidden: true,
    maskDisplay: 'none',
    ariaModal: 'false',
    activeIsBg: true,
    bgInert: false,
  })
  await page.mouse.click(info.bgPt.x, info.bgPt.y)
  expect(
    await page.evaluate(() => ({
      clicks: (window as unknown as { __bgClicks: number }).__bgClicks,
      focusOutsideHost: document.activeElement !== document.querySelector('.oas-portal-drawer'),
      stillOpen: document.querySelector('#d')!.hasAttribute('visible'),
    })),
  ).toEqual({ clicks: 1, focusOutsideHost: true, stillOpen: true })
  await page.mouse.click(info.inputPt.x, info.inputPt.y)
  expect(
    await page.evaluate(() => ({
      activeIsInput: document.activeElement === document.querySelector('#bg-input'),
      stillOpen: document.querySelector('#d')!.hasAttribute('visible'),
    })),
  ).toEqual({ activeIsInput: true, stillOpen: true })

  // Esc 关闭回收
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('#d')!.hasAttribute('visible'))
  await waitClosed(page, '#d', '.oas-portal-drawer')

  // ✕ 关闭回收
  await page.evaluate(() => document.querySelector('#d')!.setAttribute('visible', ''))
  await waitOpen(page, '#d', '.oas-portal-drawer', '[part="panel"]')
  const closePt = await page.evaluate(() => {
    const r = document
      .querySelector('.oas-portal-drawer')!
      .shadowRoot!.querySelector<HTMLElement>('[part="close"]')!
      .getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })
  await page.mouse.click(closePt.x, closePt.y)
  await page.waitForFunction(() => !document.querySelector('#d')!.hasAttribute('visible'))
  await waitClosed(page, '#d', '.oas-portal-drawer')
  expect(await page.evaluate(() => document.querySelectorAll('.oas-portal-drawer').length)).toBe(0)
  expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
})

test('no-mask + top-layer drawer：未设 no-mask-close 时点背景以 source=mask 关闭且背景收到点击；设 no-mask-close 则不关闭', async ({
  page,
}) => {
  const errors = await openFixture(
    page,
    `<button id="bg-btn" type="button">背景按钮</button>
     <div class="trap-card">
       <oas-drawer id="d" top-layer no-mask placement="right" title="点外关闭"><p>抽屉内容</p></oas-drawer>
     </div>`,
  )
  await page.evaluate(() => {
    const w = window as unknown as { __bgClicks: number; __drawerCloseSources: string[] }
    w.__bgClicks = 0
    w.__drawerCloseSources = []
    document.querySelector('#bg-btn')!.addEventListener('click', () => {
      w.__bgClicks++
    })
    document.querySelector('#d')!.addEventListener('oas-close', (e) => {
      w.__drawerCloseSources.push(String((e as CustomEvent<{ source?: string }>).detail?.source ?? ''))
    })
    ;(document.querySelector('#bg-btn') as HTMLElement).focus()
    document.querySelector('#d')!.setAttribute('visible', '')
  })
  await waitOpen(page, '#d', '.oas-portal-drawer', '[part="panel"]')
  const bgPt = await page.evaluate(() => {
    const host = document.querySelector<HTMLElement>('.oas-portal-drawer')!
    const r = document.querySelector<HTMLElement>('#bg-btn')!.getBoundingClientRect()
    return { popoverOpen: host.matches(':popover-open'), x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })
  expect(bgPt.popoverOpen).toBe(true)

  // 未设 no-mask-close：真实点击页面背景按钮 → drawer 以 source='mask' 关闭，背景按钮收到 click
  await page.mouse.click(bgPt.x, bgPt.y)
  await page.waitForFunction(() => !document.querySelector('#d')!.hasAttribute('visible'), null, { timeout: 5000 })
  await waitClosed(page, '#d', '.oas-portal-drawer')
  const afterMaskClick = await page.evaluate(() => {
    const w = window as unknown as { __bgClicks: number; __drawerCloseSources: string[] }
    return { clicks: w.__bgClicks, sources: w.__drawerCloseSources }
  })
  expect(afterMaskClick, '点背景以 mask 源关闭一次且背景按钮收到点击').toEqual({ clicks: 1, sources: ['mask'] })

  // 对照：设 no-mask-close 后重开，点背景不关闭（背景仍可点）
  await page.evaluate(() => {
    const d = document.querySelector('#d')!
    d.setAttribute('no-mask-close', '')
    d.setAttribute('visible', '')
  })
  await waitOpen(page, '#d', '.oas-portal-drawer', '[part="panel"]')
  await page.mouse.click(bgPt.x, bgPt.y)
  // pointerdown（点外关闭判定）先于 click：背景 click 到达即证明本次点外未触发关闭
  await page.waitForFunction(() => (window as unknown as { __bgClicks: number }).__bgClicks === 2)
  const afterGuardClick = await page.evaluate(() => {
    const w = window as unknown as { __bgClicks: number; __drawerCloseSources: string[] }
    return {
      clicks: w.__bgClicks,
      sources: w.__drawerCloseSources,
      stillOpen: document.querySelector('#d')!.hasAttribute('visible'),
      hostPresent: document.querySelector('.oas-portal-drawer') != null,
    }
  })
  expect(afterGuardClick, 'no-mask-close 禁止点外关闭，背景按钮仍正常收到点击').toEqual({
    clicks: 2,
    sources: ['mask'],
    stillOpen: true,
    hostPresent: true,
  })

  await page.evaluate(() => document.querySelector('#d')!.removeAttribute('visible'))
  await waitClosed(page, '#d', '.oas-portal-drawer')
  expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
})

test('多层嵌套 top-layer modal A → modal B：B 内 select 归 B、A 内 select 归 A，Esc 逐层退出', async ({ page }) => {
  const errors = await openFixture(
    page,
    `<button id="opener" type="button">打开 A</button>
     <oas-modal id="ma" top-layer title="外层 A">
       <oas-select id="sel-a" placeholder="A 下拉">
         <oas-option value="a1">A 选项</oas-option>
       </oas-select>
       <oas-modal id="mb" top-layer title="内层 B">
         <oas-select id="sel-b" placeholder="B 下拉">
           <oas-option value="b1">B 选项</oas-option>
         </oas-select>
       </oas-modal>
     </oas-modal>`,
  )
  await page.waitForFunction(() => customElements.get('oas-select') != null, null, { timeout: 15000 })
  await page.evaluate(() => {
    ;(document.querySelector('#opener') as HTMLElement).focus()
    document.querySelector('#ma')!.setAttribute('visible', '')
  })
  await waitOpen(page, '#ma', '.oas-portal-modal', '[part="dialog"]')
  await page.evaluate(() => document.querySelector('#mb')!.setAttribute('visible', ''))
  await waitOpen(page, '#mb', '.oas-portal-modal', '[part="dialog"]')

  const hosts = await page.evaluate(() => {
    const compA = document.querySelector('#ma')!
    const compB = document.querySelector('#mb')!
    const hostA = [...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === compA,
    )!
    const hostB = [...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === compB,
    )!
    return { nested: hostA.contains(hostB) }
  })
  expect(hosts.nested, 'B 的顶层宿主位于 A 内').toBe(true)

  const openSelectAndReadOwner = async (
    modalId: string,
    selId: string,
  ): Promise<{ parentIsOwnerDialog: boolean; hit: boolean }> => {
    const pt = await page.evaluate((id) => {
      const r = document
        .querySelector(id)!
        .shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!
        .getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    }, selId)
    await page.mouse.click(pt.x, pt.y)
    await page.waitForFunction(
      () => document.querySelector('.oas-portal-select')?.shadowRoot?.querySelector('[part="option"]') != null,
      null,
      { timeout: 8000 },
    )
    return page.evaluate((ownerId) => {
      // 插槽桥接后 select 物理祖先已是 portal 宿主，按 __overlayPortalOwner 配对所属模态的顶层宿主
      const comp = document.querySelector(ownerId)!
      const ownerDialog = [...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === comp,
      )!
      const selHost = document.querySelector<HTMLElement>('.oas-portal-select')!
      const opt = selHost.shadowRoot!.querySelector<HTMLElement>('[part="option"]')!
      const r = opt.getBoundingClientRect()
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      return {
        parentIsOwnerDialog: selHost.parentElement === ownerDialog,
        hit: hit === selHost || opt.contains(hit) || selHost.shadowRoot!.contains(hit),
      }
    }, modalId)
  }

  // 键盘路径需焦点在下拉触发器上（WebKit 鼠标点按钮不自动聚焦按钮）
  const focusTrigger = (selId: string): Promise<void> =>
    page.evaluate((id) => {
      document.querySelector(id)!.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')?.focus()
    }, selId)

  expect(await openSelectAndReadOwner('#mb', '#sel-b'), 'B 内 select 挂入 B 的 dialog').toEqual({
    parentIsOwnerDialog: true,
    hit: true,
  })
  // Esc 收 B 的下拉 → 再 Esc 关 B
  await focusTrigger('#sel-b')
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => document.querySelector('.oas-portal-select') == null, null, { timeout: 8000 })
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('#mb')!.hasAttribute('visible'), null, { timeout: 8000 })
  await waitClosed(page, '#mb', '.oas-portal-modal')
  expect(await page.evaluate(() => document.querySelector('#ma')!.hasAttribute('visible')), 'B 关闭后 A 仍打开').toBe(
    true,
  )

  expect(await openSelectAndReadOwner('#ma', '#sel-a'), 'A 内 select 挂入 A 的 dialog').toEqual({
    parentIsOwnerDialog: true,
    hit: true,
  })
  await focusTrigger('#sel-a')
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => document.querySelector('.oas-portal-select') == null, null, { timeout: 8000 })
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('#ma')!.hasAttribute('visible'), null, { timeout: 8000 })
  await waitClosed(page, '#ma', '.oas-portal-modal')
  await page.waitForFunction(() => document.activeElement === document.querySelector('#opener'), null, {
    timeout: 8000,
  })
  expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
})
