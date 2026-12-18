// 复核回归：hover-card——历史缺陷固化断言。

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test, expect } from '@playwright/test'
import { lockInPlacePortal, up } from './helpers'

const builtCdn = fileURLToPath(new URL('../dist/cdn.js', import.meta.url))
const themeCss = readFileSync(fileURLToPath(new URL('../../theme/index.css', import.meta.url)), 'utf8')

// 遗留几何/箭头套件锁定原位路径；默认 portal 路径由文件末尾独立用例覆盖
test.describe('原位路径（portal="off"）', () => {
  test.beforeEach(async ({ page }) => {
    await lockInPlacePortal(page)
  })

  test('hover-card collision-boundary：边界在页面中部时卡片被夹取在边界容器 rect 内（真实几何断言）', async ({
    page,
  }) => {
    await page.goto('/components/hover-card.html', { waitUntil: 'domcontentloaded' })
    await up(page, 'oas-hover-card[collision-boundary]')
    const r = await page.evaluate(async () => {
      const host = document.querySelector('oas-hover-card[collision-boundary]')!
      ;(host.firstElementChild as HTMLElement).dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
      await new Promise((res) => setTimeout(res, 500))
      const card = host.shadowRoot!.querySelector('.card') as HTMLElement
      const box = document.querySelector('#hc-cb-box') as HTMLElement
      const c = card.getBoundingClientRect()
      const b = box.getBoundingClientRect()
      return {
        open: card.getAttribute('aria-hidden') === 'false',
        card: { l: c.left, t: c.top, r: c.right, b: c.bottom },
        box: { l: b.left, t: b.top, r: b.right, b: b.bottom },
      }
    })
    expect(r.open).toBe(true)
    // 卡片完整落在边界容器 rect 内（允许 0.5px 亚像素误差）
    expect(r.card.l).toBeGreaterThanOrEqual(r.box.l - 0.5)
    expect(r.card.r).toBeLessThanOrEqual(r.box.r + 0.5)
    expect(r.card.t).toBeGreaterThanOrEqual(r.box.t - 0.5)
    expect(r.card.b).toBeLessThanOrEqual(r.box.b + 0.5)
  })

  // —— 缺陷回归：hover-card arrow-merge 箭头形态（与 tooltip/popover merge 同款缺陷族）——
  // 曾现缺陷：arrow-merge 沿用 8×8 方块 rotate(45deg) 旋转菱形、菱心骑在面板角点上、尖端
  // 沿 45° 斜向凸出——不指向锚点，观感「怪」；且旧规则基向前缀 + 后缀匹配 + 半宽 -4px 骑角，
  // 后缀让位边与居中 calc 同设 left/top 时 over-constrained，*-end 让位边被忽略、箭头
  // 留在居中位贴不上角。改为直角三角贴角共边（通用形态，同 popover 描边续接方案）：
  // 不旋转方块整悬面板外贴角 + clip-path 裁直角三角——直角顶点贴面板角点，两直角边与面板
  // 角两边共线，尖端正交外探 8px 指向锚点侧。面板有 1px 描边：箭头贴角让位 1px（直角顶点
  // 压进面板描边带 1px、起止侧边对齐面板边），两条直角边描边与面板描边带共带续接，斜边不描边。

  test('hover-card arrow-merge 直角三角贴角共边 8 向：直角点贴面板角点（描边带让位 1px）、两直角边共线、尖端正交指向锚点侧、描边仅直角两边（真级联逐向验证）', async ({
    page,
  }) => {
    await page.goto('/components/hover-card.html', { waitUntil: 'domcontentloaded' })
    await up(page, 'oas-hover-card[arrow-merge]')
    await page.evaluate(() => {
      // 锚点钉视口中央：排除 auto-adjust 翻转/避让对 8 向的干扰
      const host = document.querySelector('oas-hover-card[arrow-merge]')!
      const btn = host.querySelector('oas-button') as HTMLElement
      btn.style.position = 'fixed'
      btn.style.left = '540px'
      btn.style.top = '340px'
    })
    const results = await page.evaluate(async () => {
      const host = document.querySelector('oas-hover-card[arrow-merge]')!
      // 每向几何契约（面板有 1px 描边，箭头贴角让位 1px）：
      // cornerEdges 面板角点（panel rect 边）；vDelta 直角顶点相对角点位移（主轴压进描边带
      // 1px、起止侧贴齐 0）；edge 贴边腿顶点相对直角点位移（沿面板边 8px，与真实边段共线）；
      // tip 尖端相对直角点位移（正交外探 8px 指向锚点侧）；legs 直角两边的描边（其余边 0）；
      // cornerProp 应置零的角 radius
      const cases: Array<{
        p: string
        cornerEdges: ['left' | 'right', 'top' | 'bottom']
        vDelta: [number, number]
        edge: [number, number]
        tip: [number, number]
        legs: [string, string]
        cornerProp: string
      }> = [
        {
          p: 'bottom-start',
          cornerEdges: ['left', 'top'],
          vDelta: [0, 1],
          edge: [8, 0],
          tip: [0, -8],
          legs: ['borderLeftWidth', 'borderBottomWidth'],
          cornerProp: 'borderTopLeftRadius',
        },
        {
          p: 'bottom-end',
          cornerEdges: ['right', 'top'],
          vDelta: [0, 1],
          edge: [-8, 0],
          tip: [0, -8],
          legs: ['borderRightWidth', 'borderBottomWidth'],
          cornerProp: 'borderTopRightRadius',
        },
        {
          p: 'top-start',
          cornerEdges: ['left', 'bottom'],
          vDelta: [0, -1],
          edge: [8, 0],
          tip: [0, 8],
          legs: ['borderLeftWidth', 'borderTopWidth'],
          cornerProp: 'borderBottomLeftRadius',
        },
        {
          p: 'top-end',
          cornerEdges: ['right', 'bottom'],
          vDelta: [0, -1],
          edge: [-8, 0],
          tip: [0, 8],
          legs: ['borderRightWidth', 'borderTopWidth'],
          cornerProp: 'borderBottomRightRadius',
        },
        {
          p: 'left-start',
          cornerEdges: ['right', 'top'],
          vDelta: [-1, 0],
          edge: [0, 8],
          tip: [8, 0],
          legs: ['borderTopWidth', 'borderLeftWidth'],
          cornerProp: 'borderTopRightRadius',
        },
        {
          p: 'left-end',
          cornerEdges: ['right', 'bottom'],
          vDelta: [-1, 0],
          edge: [0, -8],
          tip: [8, 0],
          legs: ['borderBottomWidth', 'borderLeftWidth'],
          cornerProp: 'borderBottomRightRadius',
        },
        {
          p: 'right-start',
          cornerEdges: ['left', 'top'],
          vDelta: [1, 0],
          edge: [0, 8],
          tip: [-8, 0],
          legs: ['borderTopWidth', 'borderRightWidth'],
          cornerProp: 'borderTopLeftRadius',
        },
        {
          p: 'right-end',
          cornerEdges: ['left', 'bottom'],
          vDelta: [1, 0],
          edge: [0, -8],
          tip: [-8, 0],
          legs: ['borderBottomWidth', 'borderRightWidth'],
          cornerProp: 'borderBottomLeftRadius',
        },
      ]
      const out: Array<Record<string, string | number | boolean>> = []
      for (const c of cases) {
        host.setAttribute('placement', c.p)
        host.setAttribute('open', '')
        await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)))
        // hover-card 入场动画 150ms 直接作用在 .card 上（transform: scale），transform-origin
        // 恰为 merge 角点（scale 不变点）但盒与面板 rect 仍被缩放污染——等动画播完取静止态
        await new Promise((res) => setTimeout(res, 220))
        const panel = host.shadowRoot!.querySelector<HTMLElement>('[part="card"]')!
        const arrow = panel.querySelector<HTMLElement>('[data-popper-arrow]')!
        const tb = panel.getBoundingClientRect()
        const ab = arrow.getBoundingClientRect()
        const cs = getComputedStyle(arrow)
        // clip-path polygon 顶点（百分比）→ 页面坐标
        let verts: number[][] = []
        const m = cs.clipPath && cs.clipPath.match(/polygon\(([^)]+)\)/)
        if (m) {
          verts = m[1]!.split(',').map((v) => {
            const [xs, ys] = v.trim().split(/\s+/)
            const fx = xs!.endsWith('%') ? (parseFloat(xs!) / 100) * ab.width : parseFloat(xs!)
            const fy = ys!.endsWith('%') ? (parseFloat(ys!) / 100) * ab.height : parseFloat(ys!)
            return [ab.left + fx, ab.top + fy]
          })
        }
        // 直角顶点（与另两顶点向量内积为 0）
        const corner: [number, number] = [tb[c.cornerEdges[0]], tb[c.cornerEdges[1]]]
        let rv: number[] | null = null
        let others: number[][] = []
        if (verts.length === 3) {
          for (let i = 0; i < 3; i++) {
            const a = verts[(i + 1) % 3]!
            const b = verts[(i + 2) % 3]!
            const v = verts[i]!
            if (Math.abs((a[0]! - v[0]!) * (b[0]! - v[0]!) + (a[1]! - v[1]!) * (b[1]! - v[1]!)) < 0.01) {
              rv = v
              others = verts.filter((_, j) => j !== i)
            }
          }
        }
        const near = (v: number[], exp: [number, number]) =>
          Math.abs(v[0]! - (rv![0]! + exp[0])) <= 0.5 && Math.abs(v[1]! - (rv![1]! + exp[1])) <= 0.5
        // 描边：仅外露直角边 1px；贴面板的融合边无描边（斜边走渐变，非 border）
        const widths: Record<string, string> = {
          borderTopWidth: cs.borderTopWidth,
          borderRightWidth: cs.borderRightWidth,
          borderBottomWidth: cs.borderBottomWidth,
          borderLeftWidth: cs.borderLeftWidth,
        }
        const legsOnly = widths[c.legs[0]!] === '1px' && widths[c.legs[1]!] === '0px'
        const othersZero = Object.entries(widths)
          .filter(([k]) => !c.legs.includes(k))
          .every(([, w]) => w === '0px')
        // 描边色与面板描边同源（--oas-color-border）
        const legColor = cs[c.legs[0]!.replace('Width', 'Color') as 'borderTopColor']
        out.push({
          p: c.p,
          actual: panel.getAttribute('data-placement') ?? '',
          transformNone: cs.transform === 'none',
          hasPolygon: verts.length === 3,
          boxW: +ab.width.toFixed(2),
          boxH: +ab.height.toFixed(2),
          // 直角点贴面板角点（主轴压进描边带 1px、起止侧贴齐 0）
          rdx: rv ? +(rv[0]! - corner[0]).toFixed(2) : NaN,
          rdy: rv ? +(rv[1]! - corner[1]).toFixed(2) : NaN,
          vdx: +c.vDelta[0],
          vdy: +c.vDelta[1],
          // 两直角边：一条沿面板边向内 8px（共边）、一条正交外探 8px 尖端（指向锚点侧）
          legsOk:
            rv !== null &&
            ((near(others[0]!, c.edge) && near(others[1]!, c.tip)) ||
              (near(others[0]!, c.tip) && near(others[1]!, c.edge))),
          legsOnly,
          othersZero,
          strokeSameAsPanel: legColor === getComputedStyle(panel).borderTopColor,
          cornerZero: getComputedStyle(panel)[c.cornerProp as 'borderTopLeftRadius'] === '0px',
        })
        host.removeAttribute('open')
        await new Promise((res) => setTimeout(res, 40))
      }
      // 还原 demo 现场属性
      host.setAttribute('placement', 'bottom-start')
      return out
    })
    for (const r of results) {
      expect(r.actual, `${r.p} 中置视口不应翻转`).toBe(r.p)
      expect(r.transformNone, `${r.p} 箭头不旋转（直角三角形态）`).toBe(true)
      expect(r.hasPolygon, `${r.p} clip-path 应裁出三角`).toBe(true)
      expect(r.boxW, `${r.p} 箭头盒应为 8px 宽（不旋转）`).toBeCloseTo(8, 1)
      expect(r.boxH, `${r.p} 箭头盒应为 8px 高（不旋转）`).toBeCloseTo(8, 1)
      expect(r.rdx, `${r.p} 直角点相对面板角点 X 应为 ${r.vdx}（描边带让位）`).toBeCloseTo(r.vdx as number, 1)
      expect(r.rdy, `${r.p} 直角点相对面板角点 Y 应为 ${r.vdy}（描边带让位）`).toBeCloseTo(r.vdy as number, 1)
      expect(r.legsOk, `${r.p} 直角边与面板边共边 + 尖端正交外探 8px 指向锚点侧`).toBe(true)
      expect(r.legsOnly, `${r.p} 外露直角边描边 1px、贴面板融合边无描边`).toBe(true)
      expect(r.othersZero, `${r.p} 斜边与其余边不得有描边`).toBe(true)
      expect(r.strokeSameAsPanel, `${r.p} 描边色应与面板描边同源（--oas-color-border）`).toBe(true)
      expect(r.cornerZero, `${r.p} 对应角 radius 应置零`).toBe(true)
    }
  })

  test('hover-card 浮层可悬停：触发器 → 卡片跨间隙移动不闪关', async ({ page }) => {
    await page.goto('/components/hover-card.html', { waitUntil: 'domcontentloaded' })
    const sel = 'oas-hover-card:has([slot="content"])'
    await up(page, sel)
    // demo 块可能在首屏下方，先把触发器滚进视口（视口外元素收不到指针事件）
    await page.evaluate((s) => {
      document.querySelector(s)?.querySelector('oas-button')?.scrollIntoView({ block: 'center' })
    }, sel)
    // 滚动静默的真实信号：连续两次 scrollY 一致（smooth 滚动结束后指针坐标才可用）
    let prevHcSY: number | null = null
    await expect
      .poll(async () => {
        const y = await page.evaluate(() => window.scrollY)
        const stable = prevHcSY !== null && y === prevHcSY
        prevHcSY = y
        return stable
      })
      .toBe(true)
    const trigger = await page.evaluate((s) => {
      const host = document.querySelector(s) as HTMLElement
      const el = host.querySelector('oas-button') as HTMLElement
      const r = el.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    }, sel)
    // hover 触发器 → 卡片打开（open-delay 300ms）
    await page.mouse.move(trigger.x, trigger.y)
    await page.waitForFunction(
      (s) => {
        const host = document.querySelector(s) as HTMLElement
        return host?.shadowRoot?.querySelector('[part="card"]')?.getAttribute('aria-hidden') === 'false'
      },
      sel,
      { timeout: 5000 },
    )
    // 读取已打开的卡片区域，指针移入卡片 → 等过 close-delay → 仍打开（不闪关）
    const card = await page.evaluate((s) => {
      const host = document.querySelector(s) as HTMLElement
      const el = host?.shadowRoot?.querySelector('[part="card"]') as HTMLElement
      const r = el.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    }, sel)
    await page.mouse.move(card.x, card.y)
    // audit-exception: 「驻留超过 close-delay 仍开」的被测语义就是时间流逝（close-delay 计时到期不关闭），
    // 无 DOM 信号可等；600ms = open/close-delay 量级 + 余量
    await page.waitForTimeout(600)
    const stillOpen = await page.evaluate((s) => {
      const host = document.querySelector(s) as HTMLElement
      return host?.shadowRoot?.querySelector('[part="card"]')?.getAttribute('aria-hidden') === 'false'
    }, sel)
    expect(stillOpen, '移入卡片后应保持打开（不闪关）').toBe(true)
  })

  // 移动端专项 P3 回归：coarse pointer 下 hover 降级为 tap 切换（iPhone 触屏仿真）
  test.describe('触屏降级（P3，iPhone 仿真）', () => {
    // iPhone 13 触屏仿真（defaultBrowserType 不可在 describe 内 use，逐项展开）
    test.use({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 3,
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 15_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.0 Mobile/15E148 Safari/604.1',
    })

    test('coarse pointer：hover 不打开，点按锚点 tap 切换开/关，外点关闭', async ({ page }) => {
      await page.goto('/components/hover-card.html', { waitUntil: 'domcontentloaded' })
      await up(page, '#hc-coarse-tap')
      const cardState = () =>
        page.evaluate(() =>
          document
            .querySelector('#hc-coarse-tap')
            ?.shadowRoot?.querySelector('[part="card"]')
            ?.getAttribute('aria-hidden'),
        )
      // 悬停（触屏合成事件）不打开：hover-delay 的「不发生」断言，无可等待的 DOM 信号。
      // audit-exception: 否定断言，250ms = hover-delay 150ms + 100ms 派发余量
      const btn = page.locator('#hc-coarse-tap oas-button')
      await btn.scrollIntoViewIfNeeded()
      const box = (await btn.boundingBox())!
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      await page.waitForTimeout(250)
      expect(await cardState(), '触屏下 hover 不得打开 hover-card').toBe('true')
      // 点按打开
      await page.tap('#hc-coarse-tap oas-button')
      await page.waitForFunction(
        () =>
          document
            .querySelector('#hc-coarse-tap')
            ?.shadowRoot?.querySelector('[part="card"]')
            ?.getAttribute('aria-hidden') === 'false',
        { timeout: 5000 },
      )
      // 再点按关闭
      await page.tap('#hc-coarse-tap oas-button')
      await page.waitForFunction(
        () =>
          document
            .querySelector('#hc-coarse-tap')
            ?.shadowRoot?.querySelector('[part="card"]')
            ?.getAttribute('aria-hidden') === 'true',
        { timeout: 5000 },
      )
      // 再次打开后外点关闭
      await page.tap('#hc-coarse-tap oas-button')
      await page.waitForFunction(
        () =>
          document
            .querySelector('#hc-coarse-tap')
            ?.shadowRoot?.querySelector('[part="card"]')
            ?.getAttribute('aria-hidden') === 'false',
        { timeout: 5000 },
      )
      // 外点坐标取视口右缘安全区：面板钳制贴左缘（x=4 起、宽约 170），x=6 仍落在面板上
      //（Chromium 命中菜单项触发选择关、Firefox 命中容器不关——外点语义两引擎不一致，实抓）
      await page.touchscreen.tap(page.viewportSize()!.width - 12, Math.floor(page.viewportSize()!.height / 2))
      await page.waitForFunction(
        () =>
          document
            .querySelector('#hc-coarse-tap')
            ?.shadowRoot?.querySelector('[part="card"]')
            ?.getAttribute('aria-hidden') === 'true',
        { timeout: 5000 },
      )
    })
  })

  // 移动端专项 P4：碰撞边界按 visualViewport（软键盘/浏览器 UI 可视区）——锚点贴可视区底时向上翻转不裁切
  test('hover-card 移动端：浮层不越出 visualViewport（真实几何断言）', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true })
    const page = await ctx.newPage()
    await lockInPlacePortal(page)
    try {
      await page.goto('/components/hover-card.html', { waitUntil: 'domcontentloaded' })
      await up(page, 'oas-hover-card')
      const host = page.locator('oas-hover-card').first()
      // 把锚点滚到贴近可视区底部（下方空间不足 → 碰撞边界应据 visualViewport 向上翻转）
      // 用 touchscreen.tap 按坐标点，避免 locator.tap 自动滚动把锚点移离底部
      const pt = await host.evaluate((el) => {
        const vh = window.visualViewport?.height ?? window.innerHeight
        window.scrollBy(0, el.getBoundingClientRect().bottom - vh + 40)
        const a = el.getBoundingClientRect()
        return { x: a.left + a.width / 2, y: a.top + a.height / 2 }
      })
      await page.touchscreen.tap(pt.x, pt.y)
      await page.waitForFunction(
        () =>
          document
            .querySelector('oas-hover-card')
            ?.shadowRoot?.querySelector('[part="card"]')
            ?.getAttribute('aria-hidden') === 'false',
        null,
        { timeout: 5000 },
      )
      const r = await host.evaluate((el) => {
        const card = el.shadowRoot!.querySelector<HTMLElement>('[part="card"]')!
        const b = card.getBoundingClientRect()
        const vv = window.visualViewport
        return { top: b.top, bottom: b.bottom, vh: vv ? vv.height : window.innerHeight }
      })
      expect(r.bottom, `浮层底缘 ${Math.round(r.bottom)} 越出可视区 ${Math.round(r.vh)}`).toBeLessThanOrEqual(r.vh + 1)
      expect(r.top, `浮层顶缘 ${Math.round(r.top)} 越出可视区`).toBeGreaterThanOrEqual(-1)
    } finally {
      await ctx.close()
    }
  })
})

test('默认 portal：collision-boundary 在 transform + overflow:hidden 边界内夹取且卡片挂 body 宿主', async ({
  page,
}) => {
  await page.route('**/__qa_hc_cb_cdn__/**', (route) =>
    route.fulfill({ path: builtCdn, contentType: 'text/javascript; charset=utf-8' }),
  )
  await page.route('**/__qa_hc_cb_page__', (route) =>
    route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>${themeCss}</style></head><body>
        <div id="hc-portal-cb-box" style="position:fixed;left:220px;top:180px;width:360px;height:220px;transform:translateZ(0);overflow:hidden;border:1px solid #888">
          <oas-hover-card id="hc-portal-cb" collision-boundary="#hc-portal-cb-box" open-delay="0" close-delay="100" title="边界夹取" content="默认 portal 下卡片仍受边界容器约束">
            <button id="hc-portal-cb-btn" type="button" style="position:absolute;left:24px;top:170px">底部锚点</button>
          </oas-hover-card>
        </div>
        <script type="module">import '/__qa_hc_cb_cdn__/cdn.js'</script>
      </body></html>`,
    }),
  )
  await page.goto('/__qa_hc_cb_page__')
  await page.waitForFunction(() => customElements.get('oas-hover-card') != null)
  await page.emulateMedia({ reducedMotion: 'reduce' })

  await page.hover('#hc-portal-cb-btn')
  await page.waitForFunction(() => {
    const owner = document.getElementById('hc-portal-cb')
    const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-hover-card')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === owner,
    )
    return host?.shadowRoot?.querySelector('[part="card"]')?.getAttribute('aria-hidden') === 'false'
  })

  const r = await page.evaluate(() => {
    const owner = document.getElementById('hc-portal-cb')!
    const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-hover-card')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === owner,
    )!
    const card = host.shadowRoot!.querySelector<HTMLElement>('[part="card"]')!
    const box = document.getElementById('hc-portal-cb-box')!
    const c = card.getBoundingClientRect()
    const b = box.getBoundingClientRect()
    return {
      onBody: host.parentNode === document.body && !box.contains(host),
      cardInOwnerShadow: !!owner.shadowRoot!.querySelector('[part="card"]'),
      card: { l: c.left, t: c.top, r: c.right, b: c.bottom },
      box: { l: b.left, t: b.top, r: b.right, b: b.bottom },
    }
  })
  expect(r.onBody, '默认 portal 卡片挂 body 宿主，不被 overflow:hidden 边界裁剪').toBe(true)
  expect(r.cardInOwnerShadow, '卡片已迁出组件 shadow').toBe(false)
  expect(r.card.l).toBeGreaterThanOrEqual(r.box.l - 0.5)
  expect(r.card.r).toBeLessThanOrEqual(r.box.r + 0.5)
  expect(r.card.t).toBeGreaterThanOrEqual(r.box.t - 0.5)
  expect(r.card.b).toBeLessThanOrEqual(r.box.b + 0.5)
})
