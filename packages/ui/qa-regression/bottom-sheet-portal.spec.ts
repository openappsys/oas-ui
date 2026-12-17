// portal 语义回归：bottom-sheet 默认 portal（缺省 on）——面板+遮罩搬入 body 级宿主。
// 覆盖：宿主存在性（owner 反向引用匹配）、贴底全宽、全视口遮罩、插槽内容投影、Esc 关闭回收。
import { test, expect } from '@playwright/test'
import { up } from './helpers'

test('bottom-sheet 默认 portal：打开落位宿主、贴底全宽、遮罩全视口、插槽内容投影', async ({ page }) => {
  await page.goto('/components/bottom-sheet.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-bottom-sheet')
  await page.click('#bs-open')
  await page.waitForFunction(
    () => {
      const el = [...document.querySelectorAll('oas-bottom-sheet')].find(
        (h) => !h.hasAttribute('passive') && h.hasAttribute('open'),
      )
      return el != null
    },
    null,
    { timeout: 5000 },
  )
  const r = await page.evaluate(() => {
    const open = [...document.querySelectorAll('oas-bottom-sheet')].find(
      (h) => !h.hasAttribute('passive') && h.hasAttribute('open'),
    )
    if (!open) return { error: 'no open sheet' }
    const ph = [...document.querySelectorAll('.oas-portal-bottom-sheet')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner === open,
    )
    if (!ph) return { error: 'no portal host' }
    const root = ph.shadowRoot?.querySelector('.overlay-root')
    const sheet = root?.querySelector('[part="sheet"]')
    const backdrop = root?.querySelector('[part="backdrop"]')
    const sb = sheet?.getBoundingClientRect()
    const bb = backdrop?.getBoundingClientRect()
    const slotButtons = ph.querySelectorAll('oas-button, button').length
    return {
      sheetBottom: sb ? Math.round(sb.bottom) : null,
      sheetW: sb ? Math.round(sb.width) : null,
      backdropW: bb ? Math.round(bb.width) : null,
      backdropH: bb ? Math.round(bb.height) : null,
      backdropBg: backdrop ? getComputedStyle(backdrop).backgroundColor : null,
      slotButtons,
    }
  })
  expect(r.error).toBeUndefined()
  // 抽屉贴视口底边、全宽；遮罩全视口且带暗化背景
  expect(r.sheetBottom).toBeGreaterThanOrEqual((await page.evaluate(() => window.innerHeight)) - 2)
  expect(r.sheetW).toBe(await page.evaluate(() => window.innerWidth))
  expect(r.backdropW).toBe(await page.evaluate(() => window.innerWidth))
  expect(r.backdropH).toBe(await page.evaluate(() => window.innerHeight))
  expect(r.backdropBg).not.toBe('rgba(0, 0, 0, 0)')
  // 插槽内容投影进 portal 宿主 light DOM（黑洞回归）：demo bs-basic 槽内 = 收藏/分享/完成 3 枚按钮
  expect(r.slotButtons).toBe(3)
  // 面板已离开组件 shadow（搬运单元整体迁移）
  const detached = await page.evaluate(() => {
    const open = [...document.querySelectorAll('oas-bottom-sheet')].find(
      (h) => !h.hasAttribute('passive') && h.hasAttribute('open'),
    )
    return open?.shadowRoot?.querySelector('.overlay-root') == null
  })
  expect(detached).toBe(true)
})

// 修复回归：open + 默认 portal 打开后动态切 passive——必须拆除 portal 会话归位组件 shadow 原位，
// 面板回落 static（不得滞留在 body 级 portal 宿主内保持 fixed）。
test('bottom-sheet 默认 portal：open 态动态切 passive 拆除 portal 宿主并归位原位（static）', async ({ page }) => {
  await page.goto('/components/bottom-sheet.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-bottom-sheet')
  await page.click('#bs-open')
  await page.waitForFunction(
    () => {
      const el = document.getElementById('bs-basic')
      if (!el?.shadowRoot || !el.hasAttribute('open')) return false
      return [...document.querySelectorAll('.oas-portal-bottom-sheet')].some(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
      )
    },
    null,
    { timeout: 5000 },
  )
  const after = await page.evaluate(() => {
    const el = document.getElementById('bs-basic')!
    el.setAttribute('passive', '')
    const remaining = [...document.querySelectorAll<HTMLElement>('.oas-portal-bottom-sheet')].filter(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
    )
    const overlayRoot = el.shadowRoot!.querySelector<HTMLElement>('.overlay-root')
    const sheet = el.shadowRoot!.querySelector<HTMLElement>('[part="sheet"]')
    const cs = sheet ? getComputedStyle(sheet) : null
    return {
      portalHosts: remaining.length,
      overlayInShadow: overlayRoot != null,
      sheetInShadow: sheet != null,
      position: cs?.position ?? null,
      maxHeight: cs?.maxHeight ?? null,
      transform: sheet?.style.transform ?? null,
      detent: el.getAttribute('data-detent'),
    }
  })
  expect(after.portalHosts, 'portal 宿主已拆除（无孤儿）').toBe(0)
  expect(after.overlayInShadow, 'overlay 归位组件 shadow 原位').toBe(true)
  expect(after.sheetInShadow, 'sheet 回组件 shadow').toBe(true)
  expect(after.position, 'passive 面板归位 static（非 fixed）').toBe('static')
  expect(after.maxHeight, 'passive 面板 max-height: none 生效').toBe('none')
  expect(after.transform, 'passive 不残留内联变换').toBe('')
  expect(after.detent, 'passive 不保留档位镜像').toBeNull()
})

// 修复回归：open + half 档位切 passive 再切回非 passive——重新落位 portal、恢复 half 档位与停驻位移。
test('bottom-sheet 默认 portal：half 档位切 passive 再切回恢复 portal 落位与停驻位移', async ({ page }) => {
  await page.goto('/components/bottom-sheet.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-bottom-sheet')
  await page.evaluate(() => {
    document.getElementById('bs-passive-rt')?.remove()
    const el = document.createElement('oas-bottom-sheet')
    el.id = 'bs-passive-rt'
    el.setAttribute('detents', 'half')
    el.setAttribute('open', '')
    el.innerHTML = '<div style="height:300px">内容</div>'
    document.body.appendChild(el)
  })
  await page.waitForFunction(
    () => {
      const el = document.getElementById('bs-passive-rt')
      if (!el?.shadowRoot || !el.hasAttribute('open')) return false
      return [...document.querySelectorAll('.oas-portal-bottom-sheet')].some(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
      )
    },
    null,
    { timeout: 5000 },
  )
  // 档位切换走真实按键：聚焦 portal 内把手 → Enter → half
  await page.evaluate(() => {
    const el = document.getElementById('bs-passive-rt')!
    const portal = [...document.querySelectorAll<HTMLElement>('.oas-portal-bottom-sheet')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
    )!
    portal.shadowRoot!.querySelector<HTMLElement>('[part="handle"]')!.focus()
  })
  await page.keyboard.press('Enter')
  await page.waitForFunction(
    () => {
      const el = document.getElementById('bs-passive-rt')!
      if (el.getAttribute('data-detent') !== 'half') return false
      const portal = [...document.querySelectorAll<HTMLElement>('.oas-portal-bottom-sheet')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
      )
      const sheet = portal?.shadowRoot?.querySelector<HTMLElement>('[part="sheet"]')
      if (!sheet) return false
      const r = sheet.getBoundingClientRect()
      const offset = Number.parseFloat(/translateY\(([-\d.]+)px\)/.exec(sheet.style.transform)?.[1] ?? 'NaN')
      return Math.abs(offset - r.height / 2) <= 1
    },
    null,
    { timeout: 5000 },
  )

  await page.evaluate(() => document.getElementById('bs-passive-rt')!.setAttribute('passive', ''))
  await page.waitForFunction(
    () => {
      const el = document.getElementById('bs-passive-rt')!
      const stillPortal = [...document.querySelectorAll<HTMLElement>('.oas-portal-bottom-sheet')].some(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
      )
      const sheet = el.shadowRoot!.querySelector<HTMLElement>('[part="sheet"]')
      return (
        !stillPortal && sheet != null && getComputedStyle(sheet).position === 'static' && sheet.style.transform === ''
      )
    },
    null,
    { timeout: 5000 },
  )

  await page.evaluate(() => document.getElementById('bs-passive-rt')!.removeAttribute('passive'))
  await page.waitForFunction(
    () => {
      const el = document.getElementById('bs-passive-rt')!
      const portal = [...document.querySelectorAll<HTMLElement>('.oas-portal-bottom-sheet')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
      )
      if (!portal || el.getAttribute('data-detent') !== 'half') return false
      const sheet = portal.shadowRoot!.querySelector<HTMLElement>('[part="sheet"]')
      if (!sheet) return false
      const r = sheet.getBoundingClientRect()
      const offset = Number.parseFloat(/translateY\(([-\d.]+)px\)/.exec(sheet.style.transform)?.[1] ?? 'NaN')
      return getComputedStyle(sheet).position === 'fixed' && Math.abs(offset - r.height / 2) <= 1
    },
    null,
    { timeout: 5000 },
  )
  const restored = await page.evaluate(() => {
    const el = document.getElementById('bs-passive-rt')!
    const portal = [...document.querySelectorAll<HTMLElement>('.oas-portal-bottom-sheet')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
    )!
    const sheet = portal.shadowRoot!.querySelector<HTMLElement>('[part="sheet"]')!
    const r = sheet.getBoundingClientRect()
    const offset = Number.parseFloat(/translateY\(([-\d.]+)px\)/.exec(sheet.style.transform)?.[1] ?? 'NaN')
    return {
      detent: el.getAttribute('data-detent'),
      height: r.height,
      offset,
      position: getComputedStyle(sheet).position,
      shadowCopy: el.shadowRoot!.querySelector('.overlay-root') != null,
    }
  })
  expect(restored.detent, '档位镜像恢复').toBe('half')
  expect(restored.offset, '半开停驻位移按面板高恢复').toBeCloseTo(restored.height / 2, 0)
  expect(restored.position, '重新落位后恢复 fixed').toBe('fixed')
  expect(restored.shadowCopy, '面板已再次搬入 portal（组件 shadow 不留副本）').toBe(false)
})

test('bottom-sheet 默认 portal：Esc 关闭后宿主回收、面板还原组件 shadow', async ({ page }) => {
  await page.goto('/components/bottom-sheet.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-bottom-sheet')
  await page.click('#bs-open')
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-bottom-sheet').length > 0, null, {
    timeout: 5000,
  })
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-bottom-sheet').length === 0, null, {
    timeout: 5000,
  })
  // 面板还原回组件 shadow（搬运单元归位）
  const restored = await page.evaluate(() => {
    const el = document.querySelector('oas-bottom-sheet:not([passive])')
    return el?.shadowRoot?.querySelector('.overlay-root') != null
  })
  expect(restored).toBe(true)
})
