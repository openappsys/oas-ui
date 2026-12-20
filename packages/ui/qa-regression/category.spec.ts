// commerce category 用户视角回归：双栏联动与商品位选择反馈。

import { test, expect } from '@playwright/test'
import { up } from './helpers'

test('category 左类右品联动：点击子类更新高亮、宫格与页面反馈', async ({ page }) => {
  await page.goto('/components/category.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-category#category-event-demo')

  await page.evaluate(() => {
    const el = document.querySelector('oas-category#category-event-demo')!
    const node = el.shadowRoot!.querySelector<HTMLElement>('.node[data-key="phone"]')!
    node.click()
  })
  const linked = await page.evaluate(() => {
    const el = document.querySelector('oas-category#category-event-demo')!
    const root = el.shadowRoot!
    return {
      active: el.getAttribute('active-key'),
      selected: root.querySelector('.node[data-key="phone"]')!.getAttribute('aria-selected'),
      tiles: [...root.querySelectorAll<HTMLElement>('.tile')].map((t) => t.textContent),
      feedback: document.getElementById('category-event-info')!.textContent,
    }
  })
  expect(linked.active).toBe('phone')
  expect(linked.selected).toBe('true')
  expect(linked.tiles).toEqual(['苹果', '安卓'])
  expect(linked.feedback).toContain('digital / phone')
})

test('category 商品位点击：页面反馈显示商品名', async ({ page }) => {
  await page.goto('/components/category.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-category#category-event-demo')

  await page.evaluate(() => {
    const el = document.querySelector('oas-category#category-event-demo')!
    const tile = el.shadowRoot!.querySelector<HTMLElement>('.tile[data-key="audio"]')!
    tile.click()
    el.shadowRoot!.querySelector<HTMLElement>('.tile[data-key="p1"]')!.click()
  })
  const feedback = await page.evaluate(() => document.getElementById('category-event-info')!.textContent)
  expect(feedback).toContain('蓝牙耳机')
})

// 修复回归：面板/树重建后焦点曾被丢弃（focus 落回 body，键盘用户直接断链）
test('category 面板与树重建后焦点保留（返回 / 宫格进入 / 树激活）', async ({ page }) => {
  await page.goto('/components/category.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-category#category-event-demo')

  const afterTile = await page.evaluate(() => {
    const el = document.querySelector('oas-category#category-event-demo')!
    const tile = el.shadowRoot!.querySelector<HTMLElement>('.tile[data-key="phone"]')!
    tile.focus()
    tile.click()
    return {
      active: el.getAttribute('active-key'),
      focusedIsBack: (el.shadowRoot!.activeElement as HTMLElement | null)?.classList.contains('back') ?? false,
    }
  })
  expect(afterTile.active).toBe('phone')
  expect(afterTile.focusedIsBack, '进入子类后焦点应落在返回钮（不能丢到 body）').toBe(true)

  const afterBack = await page.evaluate(() => {
    const el = document.querySelector('oas-category#category-event-demo')!
    const back = el.shadowRoot!.querySelector<HTMLButtonElement>('.back')!
    back.focus()
    back.click()
    const focused = el.shadowRoot!.activeElement as HTMLElement | null
    return {
      active: el.getAttribute('active-key'),
      key: focused?.dataset.key ?? '',
      isBack: focused?.classList.contains('back') ?? false,
    }
  })
  expect(afterBack.active).toBe('digital')
  expect(afterBack.key, '上级没有返回钮时焦点回到左侧树当前项').toBe('digital')
  expect(afterBack.isBack).toBe(false)
})

// RTL 回归：展开箭头硬编码 '›' + rotate(90deg) 时未镜像，方向暗示与阅读方向相反。
// 现实现：装饰字形隔离（direction:ltr + unicode-bidi:isolate 阻断 UA 双向自动镜像），
// RTL 折叠态由 CSS 水平镜像 scaleX(-1) 指向左侧——不再 rotate(180deg)（与 UA 镜像叠加双重翻转）
test('category RTL：折叠箭头镜像（LTR 指右 / RTL 指左）', async ({ page }) => {
  await page.goto('/components/category.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-category#category-demo')

  type Matrix2D = [number, number, number, number, number, number]
  interface ChevronState {
    m: Matrix2D | null
    running: boolean
    durationMs: number
    /** 有效书写方向：RTL 下必须为 'ltr'（字形隔离后由 CSS 水平翻转，防退回 rotate(180deg) 双重翻转） */
    direction: string
  }
  await page.evaluate(() => {
    const el = document.querySelector('oas-category#category-demo')!
    const w = window as unknown as { __readChevron?: () => unknown }
    w.__readChevron = () => {
      const node = el.shadowRoot!.querySelector<HTMLElement>('.node[aria-expanded="false"] .chevron')
      if (!node) return null
      const cs = getComputedStyle(node)
      const running = node.getAnimations().some((a) => a.playState === 'running' || a.pending)
      const toMs = (v: string): number => {
        const n = Number.parseFloat(v)
        if (!Number.isFinite(n) || n <= 0) return 0
        return v.trim().endsWith('ms') ? n : n * 1000
      }
      const durations = cs.transitionDuration.split(',').map(toMs)
      const delays = cs.transitionDelay.split(',').map(toMs)
      const durationMs = Math.max(0, ...durations.map((d, i) => d + (delays[i] ?? delays[0] ?? 0)))
      if (cs.transform === 'none') return { m: [1, 0, 0, 1, 0, 0], running, durationMs, direction: cs.direction }
      const matrixBody = /^matrix\(([^)]+)\)$/.exec(cs.transform)?.[1]
      const parts = matrixBody?.split(',').map((s) => Number.parseFloat(s.trim()))
      const m = parts && parts.length === 6 && parts.every((n) => Number.isFinite(n)) ? parts : null
      return { m, running, durationMs, direction: cs.direction }
    }
  })
  const readChevron = () =>
    page.evaluate(() => (window as unknown as { __readChevron: () => ChevronState | null }).__readChevron())

  // 等 transform 收敛且静息后对矩阵 6 个分量做精确几何判定（浮点舍入容差 1e-3）。
  // requireTransition=true 时（节点持久存在、仅切 dir 触发镜像过渡）：优先以「观测到 running
  // 后静息」为准；若首次采样往返晚于过渡时长（错过 running），则以「已过完整过渡窗口 +
  // 连续 2 次采样稳定到位」兜底收敛，既防起步前暴露的目标态提前放行，又杜绝死等。
  const EPS = 1e-3
  const waitSettledMatrix = async (target: 'identity' | 'flipped', requireTransition: boolean): Promise<Matrix2D> => {
    const pollStart = Date.now()
    let sawRunning = false
    let stableCount = 0
    await expect
      .poll(
        async () => {
          const s = await readChevron()
          if (!s?.m) {
            stableCount = 0
            return false
          }
          if (s.running) sawRunning = true
          const [a, b, c, d, e, f] = s.m
          const angleMatch =
            target === 'identity'
              ? Math.abs(a - 1) <= EPS && Math.abs(d - 1) <= EPS
              : // RTL 折叠态：水平镜像 scaleX(-1)（a=-1, d=+1）——d=-1 是 rotate(180deg) 双重翻转旧实现
                Math.abs(a + 1) <= EPS && Math.abs(d - 1) <= EPS && s.direction === 'ltr'
          const zeroOffDiag = Math.abs(b) <= EPS && Math.abs(c) <= EPS && Math.abs(e) <= EPS && Math.abs(f) <= EPS
          if (!angleMatch || !zeroOffDiag || s.running) {
            stableCount = 0
            return false
          }
          stableCount++
          if (!requireTransition || sawRunning || s.durationMs <= 0) return true
          return Date.now() - pollStart >= s.durationMs && stableCount >= 2
        },
        { timeout: 3000, intervals: [16, 50, 100, 100] },
      )
      .toBe(true)
    return (await readChevron())!.m!
  }

  // 先确保存在折叠态节点（收起第一个根类目）。注意：折叠会触发 renderTree 重建 DOM，
  // 新建 chevron 首帧即目标态（无过渡），轮询到单位矩阵且静息即可。
  await page.evaluate(() => {
    const el = document.querySelector('oas-category#category-demo')!
    el.shadowRoot!.querySelector<HTMLElement>('.node[aria-expanded="true"]')!.click()
  })
  const ltr = await waitSettledMatrix('identity', false)
  // dir 不在 observedAttributes 内：切 dir 不重建树，同一 chevron 节点发生 0° → scaleX(-1) 水平镜像过渡
  await page.evaluate(() => {
    const el = document.querySelector('oas-category#category-demo')!
    el.setAttribute('dir', 'rtl')
  })
  const rtl = await waitSettledMatrix('flipped', true)
  expect(Math.abs(ltr[0] - 1), 'LTR 折叠箭头应无旋转（指向右侧）').toBeLessThanOrEqual(EPS)
  expect(Math.abs(ltr[3] - 1), 'LTR 折叠箭头纵向分量应为 1').toBeLessThanOrEqual(EPS)
  expect(Math.max(Math.abs(ltr[1]), Math.abs(ltr[2])), 'LTR 折叠箭头不应有斜切/旋转分量').toBeLessThanOrEqual(EPS)
  expect(Math.abs(rtl[0] + 1), 'RTL 折叠箭头应水平镜像 scaleX(-1)（指向左侧）').toBeLessThanOrEqual(EPS)
  expect(
    Math.abs(rtl[3] - 1),
    'RTL 折叠箭头纵向分量应为 +1（d=-1 即 rotate(180deg) 双重翻转旧实现）',
  ).toBeLessThanOrEqual(EPS)
  expect(Math.max(Math.abs(rtl[1]), Math.abs(rtl[2])), 'RTL 折叠箭头不应有斜切/残余旋转分量').toBeLessThanOrEqual(EPS)
})
