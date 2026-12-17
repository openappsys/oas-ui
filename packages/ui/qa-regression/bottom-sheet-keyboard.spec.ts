// 软键盘让位回归：oas-bottom-sheet 在 iOS offset 型 visualViewport（键盘弹出 + 页面被推起）下，
// 贴底面板经 --oas-keyboard-inset 抬回可视带底，且与拖拽 transform 正交合成。
// 覆盖：键盘弹出/收起、横竖屏切换、拖拽中键盘弹出（不跳变、落定后应用）、关闭后 inset 归零。

import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { up } from './helpers'

// 键盘可见时上下各留的安全余量（与组件 KEYBOARD_SAFE_MARGIN 对齐）
const SAFE_MARGIN = 8

declare global {
  interface Window {
    __oasKbd: {
      set(patch: { inset?: number; offsetTop?: number; type?: 'resize' | 'scroll' }): void
      rotate(inset: number, offsetTop?: number): void
    }
    __bsSheet: (id: string) => HTMLElement | null
  }
}

test.beforeEach(async ({ page }) => {
  // visualViewport 桩：真实软键盘无法在自动化里唤起；innerHeight 保持布局视口，
  // vv.height = innerHeight - offsetTop - inset（iOS offset 型：键盘高度 + 可视带被推起）。
  await page.addInitScript(() => {
    const listeners = new Map<string, Set<EventListener>>()
    const state = { inset: 0, offsetTop: 0 }
    const viewport = {
      width: window.innerWidth,
      height: window.innerHeight,
      offsetTop: 0,
      offsetLeft: 0,
      scale: 1,
      addEventListener(type: string, fn: EventListener) {
        let set = listeners.get(type)
        if (!set) listeners.set(type, (set = new Set()))
        set.add(fn)
      },
      removeEventListener(type: string, fn: EventListener) {
        listeners.get(type)?.delete(fn)
      },
    }
    const sync = () => {
      viewport.width = window.innerWidth
      viewport.height = Math.max(0, window.innerHeight - state.offsetTop - state.inset)
      viewport.offsetTop = state.offsetTop
    }
    const emit = (type: 'resize' | 'scroll') => {
      for (const fn of [...(listeners.get(type) ?? [])]) fn(new Event(type))
    }
    Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => viewport })
    ;(window as any).__oasKbd = {
      set(patch: { inset?: number; offsetTop?: number; type?: 'resize' | 'scroll' }) {
        state.inset = patch.inset ?? 0
        state.offsetTop = patch.offsetTop ?? 0
        sync()
        emit(patch.type ?? 'resize')
      },
      rotate(inset: number, offsetTop = 0) {
        state.inset = inset
        state.offsetTop = offsetTop
        sync()
        emit('resize')
        // 真实旋转同时派发窗口 resize：同步补齐一次（setViewportSize 触发的首个 resize 事件
        // 早于本桩几何更新，浏览器真实时序中几何已先于事件更新）
        window.dispatchEvent(new Event('resize'))
      },
    }
    // 面板可能在组件 shadow（portal=off）或 portal 宿主 shadow（默认 portal）内
    ;(window as any).__bsSheet = (id: string) => {
      const el = document.getElementById(id)
      if (!el) return null
      const inline = el.shadowRoot?.querySelector<HTMLElement>('[part="sheet"]')
      if (inline) return inline
      const portal = [
        ...document.querySelectorAll<HTMLElement & { __overlayPortalOwner?: Element }>('.oas-portal-bottom-sheet'),
      ].find((h) => h.__overlayPortalOwner === el)
      return portal?.shadowRoot?.querySelector<HTMLElement>('[part="sheet"]') ?? null
    }
  })
})

const gotoSheet = async (page: Page): Promise<void> => {
  await page.goto('/components/bottom-sheet.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-bottom-sheet')
}

/** 挂一个带长内容的抽屉（内容 600px，键盘态上限收紧后可见压缩） */
async function mountSheet(page: Page, id: string): Promise<void> {
  await page.evaluate((sid) => {
    document.getElementById(sid)?.remove()
    const el = document.createElement('oas-bottom-sheet')
    el.id = sid
    el.innerHTML = `<div style="height:600px">内容</div><input id="${sid}-field" type="text">`
    el.addEventListener('oas-close', () => el.removeAttribute('open'))
    el.setAttribute('open', '')
    document.body.appendChild(el)
  }, id)
  await page.waitForFunction(
    (sid) => {
      const el = document.getElementById(sid) as HTMLElement | null
      return el?.shadowRoot != null && el.hasAttribute('open') && (window as any).__bsSheet(sid) != null
    },
    id,
    { timeout: 5000 },
  )
}

interface SheetSnap {
  top: number
  bottom: number
  height: number
  insetVar: string
  maxHeight: string
  transform: string
  vvTop: number
  vvBottom: number
  innerHeight: number
}

async function snapshot(page: Page, id: string): Promise<SheetSnap> {
  return page.evaluate((sid) => {
    const sheet = window.__bsSheet(sid)!
    const r = sheet.getBoundingClientRect()
    const vv = window.visualViewport!
    return {
      top: r.top,
      bottom: r.bottom,
      height: r.height,
      insetVar: sheet.style.getPropertyValue('--oas-keyboard-inset'),
      maxHeight: sheet.style.maxHeight,
      transform: sheet.style.transform,
      vvTop: vv.offsetTop,
      vvBottom: vv.offsetTop + vv.height,
      innerHeight: window.innerHeight,
    }
  }, id)
}

test.describe('bottom-sheet 软键盘底部让位（iOS offset 型视口）', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('键盘弹出：面板底缘抬到可视带底、上限收紧；收起后归零复位', async ({ page }) => {
    await gotoSheet(page)
    await mountSheet(page, 'bs-kbd')
    const before = await snapshot(page, 'bs-kbd')
    expect(before.insetVar, '无键盘时不写底部让位变量').toBe('')
    expect(before.bottom, '初始贴布局视口底').toBeGreaterThanOrEqual(before.innerHeight - 2)

    // iOS 键盘弹出 + 页面被推起：布局视口 844、offsetTop 120、可视带高 424（内插 300）
    await page.evaluate(() => window.__oasKbd.set({ inset: 300, offsetTop: 120, type: 'resize' }))
    await expect
      .poll(async () => {
        const snap = await snapshot(page, 'bs-kbd')
        return snap.insetVar === '300px' && snap.maxHeight === `${424 - SAFE_MARGIN * 2}px`
      })
      .toBe(true)
    const during = await snapshot(page, 'bs-kbd')
    expect(during.bottom, '面板底缘对齐可视带底（不被键盘遮挡）').toBeCloseTo(during.vvBottom, 1)
    expect(during.bottom, '底部让位 = 布局视口底 - 可视带底').toBeCloseTo(during.innerHeight - 300, 1)
    expect(during.top, '面板顶不越出可视带顶').toBeGreaterThanOrEqual(during.vvTop - 1)
    expect(during.height, '上限收紧后面板高度不超过可见带').toBeLessThanOrEqual(424 - SAFE_MARGIN * 2 + 1)

    // 收起： inset 归零、上限恢复、面板回到贴布局视口底
    await page.evaluate(() => window.__oasKbd.set({ inset: 0, offsetTop: 0, type: 'resize' }))
    await expect
      .poll(async () => {
        const snap = await snapshot(page, 'bs-kbd')
        return snap.insetVar === '' && snap.maxHeight === '' && Math.abs(snap.bottom - snap.innerHeight) <= 2
      })
      .toBe(true)
  })

  test('横竖屏切换：上限与底部让位按新视口重算（可视带始终贴合）', async ({ page }) => {
    await gotoSheet(page)
    await mountSheet(page, 'bs-kbd-rotate')
    await page.evaluate(() => window.__oasKbd.set({ inset: 300, offsetTop: 0, type: 'resize' }))
    await expect.poll(async () => (await snapshot(page, 'bs-kbd-rotate')).insetVar).toBe('300px')

    // 旋转到横屏 844×390：键盘高度 200、offsetTop 10 → 内插 = 390 - 10 - 180 = 200
    await page.setViewportSize({ width: 844, height: 390 })
    await page.evaluate(() => window.__oasKbd.rotate(200, 10))
    await expect
      .poll(async () => {
        const snap = await snapshot(page, 'bs-kbd-rotate')
        return snap.insetVar === '200px' && snap.maxHeight === `${180 - SAFE_MARGIN * 2}px`
      })
      .toBe(true)
    const landscape = await snapshot(page, 'bs-kbd-rotate')
    expect(landscape.bottom, '横屏面板底缘仍贴合可视带底').toBeCloseTo(landscape.vvBottom, 1)
    expect(landscape.top, '横屏面板顶不越出可视带顶').toBeGreaterThanOrEqual(landscape.vvTop - 1)

    // 转回竖屏 390×844（内插保持 200）：同一内插、可视带变高 → 上限随新视口重算
    await page.setViewportSize({ width: 390, height: 844 })
    await page.evaluate(() => window.__oasKbd.rotate(200, 0))
    await expect
      .poll(async () => {
        const snap = await snapshot(page, 'bs-kbd-rotate')
        return snap.insetVar === '200px' && snap.maxHeight === `${(844 - 200 - SAFE_MARGIN * 2) / 1}px`
      })
      .toBe(true)
    const portrait = await snapshot(page, 'bs-kbd-rotate')
    expect(portrait.bottom, '转回竖屏底缘贴合可视带底').toBeCloseTo(portrait.vvBottom, 1)
  })

  test('拖拽中键盘弹出：跟手位移不跳变，落定后应用底部让位与上限', async ({ page }) => {
    await gotoSheet(page)
    await mountSheet(page, 'bs-kbd-drag')
    // 慢速下拉 50px（未过半）：拖拽进行中（受控时间戳驱动速度窗口）
    await page.evaluate(() => {
      const sheet = window.__bsSheet('bs-kbd-drag')!
      const handle = sheet.querySelector<HTMLElement>('[part="handle"]')!
      const pe = (type: string, y: number, ts: number): PointerEvent => {
        const ev = new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          composed: true,
          button: 0,
          pointerId: 9,
          clientX: 100,
          clientY: y,
        })
        Object.defineProperty(ev, 'timeStamp', { value: ts })
        return ev
      }
      ;(window as any).__bsPe = pe
      handle.dispatchEvent(pe('pointerdown', 400, 0))
      document.dispatchEvent(pe('pointermove', 450, 1000))
    })
    let snap = await snapshot(page, 'bs-kbd-drag')
    expect(snap.transform, '拖拽跟手位移').toBe('translateY(50px)')

    // 拖拽中键盘弹出：几何让位延后，不打断跟手位移
    await page.evaluate(() => window.__oasKbd.set({ inset: 300, offsetTop: 120, type: 'resize' }))
    snap = await snapshot(page, 'bs-kbd-drag')
    expect(snap.transform, '拖拽中位移不被键盘变化打断').toBe('translateY(50px)')
    expect(snap.insetVar, '拖拽中不写底部让位').toBe('')
    expect(snap.maxHeight, '拖拽中不收紧上限').toBe('')

    // 松手落定（回弹全开）后应用键盘几何
    await page.evaluate(() => {
      const pe = (window as any).__bsPe as (type: string, y: number, ts: number) => PointerEvent
      document.dispatchEvent(pe('pointerup', 450, 2000))
    })
    await expect
      .poll(async () => {
        const next = await snapshot(page, 'bs-kbd-drag')
        // 回弹过渡结束后几何落定：底缘贴合可视带底
        return (
          next.transform === '' &&
          next.insetVar === '300px' &&
          next.maxHeight === `${424 - SAFE_MARGIN * 2}px` &&
          Math.abs(next.bottom - next.vvBottom) <= 1
        )
      })
      .toBe(true)
  })

  test('键盘态切 passive：清内联上限（computed max-height=none）并拆除 portal 归位原位', async ({ page }) => {
    await gotoSheet(page)
    await mountSheet(page, 'bs-kbd-passive')
    await page.evaluate(() => window.__oasKbd.set({ inset: 300, offsetTop: 120, type: 'resize' }))
    await expect
      .poll(async () => {
        const snap = await snapshot(page, 'bs-kbd-passive')
        return snap.insetVar === '300px' && snap.maxHeight === `${424 - SAFE_MARGIN * 2}px`
      })
      .toBe(true)
    const passive = await page.evaluate(() => {
      const el = document.getElementById('bs-kbd-passive')!
      el.setAttribute('passive', '')
      const portalHosts = [...document.querySelectorAll<HTMLElement>('.oas-portal-bottom-sheet')].filter(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
      )
      const sheet = el.shadowRoot!.querySelector<HTMLElement>('[part="sheet"]')!
      const cs = getComputedStyle(sheet)
      return {
        portalCount: portalHosts.length,
        position: cs.position,
        computedMaxHeight: cs.maxHeight,
        inlineMaxHeight: sheet.style.maxHeight,
        insetVar: sheet.style.getPropertyValue('--oas-keyboard-inset'),
        transform: sheet.style.transform,
      }
    })
    expect(passive.portalCount, 'portal 宿主已拆除（无孤儿）').toBe(0)
    expect(passive.position, '归位原位 static').toBe('static')
    expect(passive.computedMaxHeight, 'computed 不受旧键盘 px 限制').toBe('none')
    expect(passive.inlineMaxHeight, '清掉键盘夹取写入的内联上限').toBe('')
    expect(passive.insetVar, '清键盘让位变量').toBe('')
    expect(passive.transform, 'passive 不残留内联变换').toBe('')
  })

  test('关闭后底部让位归零；键盘仍在时重新打开重新应用', async ({ page }) => {
    await gotoSheet(page)
    await mountSheet(page, 'bs-kbd-close')
    await page.evaluate(() => window.__oasKbd.set({ inset: 300, offsetTop: 120, type: 'resize' }))
    await expect.poll(async () => (await snapshot(page, 'bs-kbd-close')).insetVar).toBe('300px')

    await page.evaluate(() => document.getElementById('bs-kbd-close')!.removeAttribute('open'))
    await expect
      .poll(async () => {
        const snap = await snapshot(page, 'bs-kbd-close')
        return snap.insetVar === '' && snap.maxHeight === ''
      })
      .toBe(true)

    // 键盘仍可见时再打开：订阅即回调当前内插，让位重新生效
    await page.evaluate(() => document.getElementById('bs-kbd-close')!.setAttribute('open', ''))
    await expect.poll(async () => (await snapshot(page, 'bs-kbd-close')).insetVar).toBe('300px')
  })
})
