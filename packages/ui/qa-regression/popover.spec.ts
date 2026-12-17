// 复核回归：popover——历史缺陷固化断言。

import { test, expect } from '@playwright/test'
import { up } from './helpers'

// 遗留流程套件：浮层组件 portal 缺省开启后，本套件维持原位路径覆盖（面板驻留组件
// shadow，shadow 作用域查询/几何断言才成立）。默认 portal 流由各组件 portal 专属回归覆盖
// （对齐 select / select-portal 先例）。全部已接线标签统一 patch；动态创建的实例也纳入：
// document 级 MutationObserver 在节点插入瞬间打上 portal="off"。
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
    // 穿透 open shadow：字段在宿主组件 shadow 内动态创建时（如 schema-form），document 级
    // MutationObserver 够不到 shadow 边界——attachShadow hook + 递归穿透给所有 open shadow 挂观察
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

test('popover 嵌套：父关闭级联关闭子层、Esc 逐层关闭、Vue demo 属性存活', async ({ page }) => {
  await page.goto('/components/popover.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#pop-parent')
  const parent = page.locator('#pop-parent')
  const child = page.locator('#pop-child')
  // 嵌套层级：子 popover 是父的 light DOM 后代，parent.locator('[part=panel]') 会同时匹配
  // 父/子两块面板（pierce 嵌套 shadow），故用 evaluate 精确取各自 shadow 内的面板。
  const panelState = () =>
    page.evaluate(() => {
      const p = document.querySelector('#pop-parent')!.shadowRoot!.querySelector('[part="panel"]')!
      const c = document.querySelector('#pop-child')!.shadowRoot!.querySelector('[part="panel"]')!
      return {
        pAria: p.getAttribute('aria-hidden'),
        cAria: c.getAttribute('aria-hidden'),
      }
    })

  // focus-on-open 属性在 Vue demo 中存活（不被剥离）
  const focusAttr = await parent.evaluate((e) => e.getAttribute('focus-on-open'))
  expect(focusAttr, 'focus-on-open 被 Vue 剥离').toBe('')

  // 同时打开父子 → 子层可见且层级在父之上
  await parent.evaluate((e) => e.setAttribute('open', ''))
  await child.evaluate((e) => e.setAttribute('open', ''))
  await page.waitForFunction(
    () =>
      document.querySelector('#pop-child')?.shadowRoot?.querySelector('[part="panel"]')?.getAttribute('aria-hidden') ===
      'false',
    null,
    { timeout: 5000 },
  )
  let s = await panelState()
  expect(s.pAria).toBe('false')
  expect(s.cAria).toBe('false')
  const z = await page.evaluate(() => {
    const c = document.querySelector('#pop-child')!.shadowRoot!.querySelector('[part="panel"]')!
    const p = document.querySelector('#pop-parent')!.shadowRoot!.querySelector('[part="panel"]')!
    return { child: getComputedStyle(c).zIndex, parent: getComputedStyle(p).zIndex }
  })
  expect(z.child).toBe(z.parent) // 同 token；子层在父的 stacking context 内，视觉上盖在父之上

  // Esc 一次只关最内层（子），父保持打开
  await page.keyboard.press('Escape')
  s = await panelState()
  expect(s.cAria).toBe('true')
  expect(s.pAria).toBe('false')

  // 再次 Esc 关父层
  await page.keyboard.press('Escape')
  s = await panelState()
  expect(s.pAria).toBe('true')

  // 父关闭级联关闭子层
  await parent.evaluate((e) => e.setAttribute('open', ''))
  await child.evaluate((e) => e.setAttribute('open', ''))
  await page.waitForFunction(
    () =>
      document.querySelector('#pop-child')?.shadowRoot?.querySelector('[part="panel"]')?.getAttribute('aria-hidden') ===
      'false',
    null,
    { timeout: 5000 },
  )
  await parent.evaluate((e) => e.removeAttribute('open'))
  s = await panelState()
  expect(s.pAria).toBe('true')
  expect(s.cAria, '父关闭应级联关闭子层').toBe('true')
})

test('popover virtual：virtual-x/virtual-y 定位 + 锚点元素跟随 + oas-open-change 可见反馈', async ({ page }) => {
  await page.goto('/components/popover.html', { waitUntil: 'domcontentloaded' })
  // oas-popover host 零尺寸（inline-block 无内容），waitForSelector 默认等可见会超时 → 等 attached + shadowRoot
  await page.waitForSelector('#pop-point', { state: 'attached', timeout: 15000 })
  await page.waitForFunction((s) => document.querySelector(s)?.shadowRoot != null, '#pop-point', {
    timeout: 15000,
  })
  const point = page.locator('#pop-point')

  // virtual / virtual-x / virtual-y 在 Vue demo 中存活（不被剥离）
  const attrs = await point.evaluate((e) => ({
    virtual: e.getAttribute('virtual'),
    x: e.getAttribute('virtual-x'),
    y: e.getAttribute('virtual-y'),
  }))
  expect(attrs.virtual, 'virtual 被 Vue 剥离').toBe('')
  expect(attrs.x).toBe('160')
  expect(attrs.y).toBe('90')

  // 按坐标打开：placement=right → 面板左缘 = 160 + 8（gap），垂直居中于锚点
  await point.evaluate((e) => {
    ;(window as any).__popOpenCount = 0
    e.addEventListener('oas-open-change', () => {
      ;(window as any).__popOpenCount++
    })
    e.setAttribute('open', '')
  })
  const panel = point.locator('[part="panel"]')
  await expect(panel).toHaveAttribute('aria-hidden', 'false')
  await expect(panel).toHaveAttribute('data-placement', 'right')
  const box = (await panel.boundingBox())!
  expect(Math.abs(box.x - 168)).toBeLessThanOrEqual(2)
  expect(Math.abs(box.y - (90 - box.height / 2))).toBeLessThanOrEqual(2)

  // 宿主写 open 属性静默：不得回派 oas-open-change（受控吸收）。
  // 受控吸收与属性/定位更新同一同步链，若误派发此刻计数已非 0，无需宽限期
  const popOpenCount = await page.evaluate(() => (window as any).__popOpenCount ?? -1)
  expect(popOpenCount, '宿主写 open 属性不得回派 oas-open-change').toBe(0)

  // 外部点击不关闭（虚拟模式生命周期由宿主控制）
  await page.mouse.click(5, 5)
  await expect(panel).toHaveAttribute('aria-hidden', 'false')
  await point.evaluate((e) => e.removeAttribute('open'))

  // 换坐标重新打开：virtual-x/y 更新后 open 应重定位（宿主 mousemove 场景）
  await point.evaluate((e) => e.setAttribute('virtual-x', '700'))
  await point.evaluate((e) => e.setAttribute('virtual-y', '500'))
  await point.evaluate((e) => e.setAttribute('open', ''))
  await expect(panel).toHaveAttribute('aria-hidden', 'false')
  await page.waitForFunction(
    () => {
      const p = document.querySelector('#pop-point')!.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!
      return p.style.left === '708px' // 700 + 8（gap）
    },
    null,
    { timeout: 5000 },
  )
  const box2 = (await panel.boundingBox())!
  expect(Math.abs(box2.x - 708)).toBeLessThanOrEqual(2)
  expect(Math.abs(box2.y - (500 - box2.height / 2))).toBeLessThanOrEqual(2)
  await point.evaluate((e) => e.removeAttribute('open'))

  // 虚拟锚点元素跟随：hover 点位 → 面板锚定该点（placement=top，气泡在点位上方）
  const chart = page.locator('#pop-chart')
  await chart.scrollIntoViewIfNeeded()
  await page.evaluate(() => {
    document.querySelector('#pop-chart')?.scrollIntoView({ block: 'center' })
  })
  // hover 自带 actionability 等待（元素稳定 + 可接收事件），滚动落定无需额外固定等待
  await page.locator('#pop-dot-0').hover()
  const anchorPanel = page.locator('#pop-anchor [part="panel"]')
  await expect(anchorPanel).toHaveAttribute('aria-hidden', 'false', { timeout: 5000 })
  const anchorBox = (await anchorPanel.boundingBox())!
  const dotBox = (await page.locator('#pop-dot-0').boundingBox())!
  // 几何关系：placement=top 时气泡底在点位顶上方，间距 = 组件 offset 主轴缺省值（设计常量，8px）。
  // 断言「间距等于 offset」而不是给一个宽松上界（旧断言在气泡盖住点位时也会通过）。
  const offsetGap = await page.evaluate(() => {
    const el = document.querySelector('#pop-anchor')!
    return Number.parseInt(el.getAttribute('offset') ?? '8', 10)
  })
  const gap = dotBox.y - (anchorBox.y + anchorBox.height)
  expect(Math.abs(gap - offsetGap), `气泡底 ≈ 点位顶（间距 = offset 主轴 ${offsetGap}px）`).toBeLessThanOrEqual(1)
  // 切到点位 1 → 面板跟随
  await page.locator('#pop-dot-1').hover()
  await page.waitForFunction(() => {
    const t = document.querySelector('#pop-anchor')!
    return t.getAttribute('virtual-anchor') === '#pop-dot-1'
  })
})

// —— tree-select P1 补缺：勾选策略（check-strategy）+ 虚拟滚动（virtual）——
// 曾现缺口：多选只有父子级联一种取值模型、无 check-strategy 取值策略（parent 只父级 / child 只叶子）；万级数据下拉无窗口化渲染。
// 本批补：策略对比 demo 值回显、虚拟滚动窗口化渲染 + 滚动窗口平移 + 键盘导航 ARIA。

test('popover.md 虚拟画布：#virt-canvas 有可见宽度且提示文字单行居中（不竖排）', async ({ page }) => {
  await page.goto('/components/popover.html', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#virt-canvas', { timeout: 15000 })
  const r = await page.evaluate(() => {
    const canvas = document.getElementById('virt-canvas')!
    const p = canvas.querySelector('p')!
    const c = canvas.getBoundingClientRect()
    // Range 包围全部文本：单行时 rect 高≈字号、宽≈整句；竖排（每字一行）时 高≈句长×行高、宽≈单字
    const range = document.createRange()
    range.selectNodeContents(p)
    const t = range.getBoundingClientRect()
    return {
      canvasWidth: c.width,
      text: (p.textContent ?? '').trim(),
      textWidth: t.width,
      textHeight: t.height,
    }
  })
  expect(r.canvasWidth, '画布在 flex 容器里不应坍缩为 0').toBeGreaterThan(200)
  expect(r.text).toContain('移动鼠标')
  // 单行（不竖排）：文本包围盒宽度 ≥ 5 个汉字（约 70px）、高度 < 30px（1~2 行）
  expect(r.textWidth, '文字应单行横向排列，而非每字一行竖排').toBeGreaterThan(70)
  expect(r.textHeight).toBeLessThan(30)
})

test('popover 箭头：#pop-point 打开后 .arrow 可见且位于面板左缘居中（placement=right 面板在锚点右侧，尖端朝左指向锚点）', async ({
  page,
}) => {
  await page.goto('/components/popover.html', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#pop-point', { state: 'attached', timeout: 15000 })
  await page.waitForFunction((s) => document.querySelector(s)?.shadowRoot != null, '#pop-point', {
    timeout: 15000,
  })
  const point = page.locator('#pop-point')
  await point.evaluate((e) => e.setAttribute('open', ''))
  const panel = point.locator('[part="panel"]')
  await expect(panel).toHaveAttribute('aria-hidden', 'false')
  await expect(panel).toHaveAttribute('data-placement', 'right')
  const r = await point.evaluate((pop) => {
    const p = pop.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!
    const arrow = p.querySelector<HTMLElement>('[data-popper-arrow]')!
    const pb = p.getBoundingClientRect()
    const ab = arrow.getBoundingClientRect()
    return {
      arrowPart: arrow.getAttribute('part'),
      arrowVisible: ab.width > 0 && ab.height > 0,
      arrowAtLeft: ab.left <= pb.left + 2, // 箭头横跨面板左边（left: -4px → 旋转后更靠左）
      arrowCentered: Math.abs(ab.top + ab.height / 2 - (pb.top + pb.height / 2)) <= 6,
      arrowProtrudes: ab.left < pb.left, // 尖端探出面板外沿指向锚点
    }
  })
  expect(r.arrowPart).toBe('arrow')
  expect(r.arrowVisible, '箭头应真实渲染（宽高 > 0）').toBe(true)
  expect(r.arrowAtLeft, 'right placement 箭头应在面板左缘').toBe(true)
  expect(r.arrowCentered, '箭头应垂直居中指向锚点').toBe(true)
  expect(r.arrowProtrudes, '箭头尖端应探出面板外沿').toBe(true)
  await point.evaluate((e) => e.removeAttribute('open'))
  await page.screenshot({ path: test.info().outputPath('fix-popover-arrow.png') })
})

// —— 缺陷回归：tooltip/popover 箭头能力补齐（arrow 显隐 / arrow-point-at-center / auto-adjust-overflow）——
// 曾现缺口：箭头固定渲染无显隐控制；箭头始终随面板居中，视口边缘避让导致面板偏移后
// 不再指向锚点中心。本次补：arrow="false" 隐藏箭头（元素与 ::part(arrow) 保留）、
// arrow-point-at-center 在面板被 clamp 时仍指向锚点中心。

test('popover arrow-merge 直角三角贴角共边 8 向：直角点贴面板角点（描边带让位 1px）、两直角边共线、尖端正交指向锚点侧、描边仅直角两边（真级联逐向验证）', async ({
  page,
}) => {
  await page.goto('/components/popover.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-popover[arrow-merge]')
  await page.evaluate(() => {
    // 锚点钉视口中央：排除 auto-adjust 翻转/避让对 8 向的干扰
    const host = document.querySelector('oas-popover[arrow-merge]')!
    const btn = host.querySelector('oas-button') as HTMLElement
    btn.style.position = 'fixed'
    btn.style.left = '540px'
    btn.style.top = '340px'
  })
  const results = await page.evaluate(async () => {
    const host = document.querySelector('oas-popover[arrow-merge]')!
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
      await new Promise((res) => setTimeout(res, 60))
      const panel = host.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!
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
      // 描边色与面板描边同源（--pop-border）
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
    expect(r.strokeSameAsPanel, `${r.p} 描边色应与面板描边同源（--pop-border）`).toBe(true)
    expect(r.cornerZero, `${r.p} 对应角 radius 应置零`).toBe(true)
  }
})

// —— 缺陷回归：hover-card collision-boundary 坐标系 ——
// 曾现缺陷：碰撞边界解析只取目标元素 rect 的宽高、丢原点，夹取与翻转按视口 (0,0) 原点系
// 折算——边界位于页面中部时卡片被夹到视口左上角（完全脱离边界容器与锚点）。
// 修复：边界解析保留完整 rect（left/top/right/bottom），fits 判定与夹取均以边界原点计算。
test('popover 12 向箭头对准锚点：demo 4 实例箭头中心落在锚点投影区间内（曾恒居中脱离锚点）', async ({ page }) => {
  await page.goto('/components/popover.html', { waitUntil: 'domcontentloaded' })
  const firstSel = '.demo-block__body oas-popover[placement="bottom-start"]'
  await page.locator(firstSel).first().waitFor({ state: 'attached', timeout: 15000 })
  await page.waitForFunction(
    () =>
      document.querySelectorAll('oas-popover').length > 0 &&
      [...document.querySelectorAll('oas-popover')].every((e) => (e as HTMLElement).shadowRoot != null),
  )
  for (const pl of ['bottom-start', 'bottom-end', 'right-start', 'top-end']) {
    const sel = `.demo-block__body oas-popover[placement="${pl}"]`
    const pop = page.locator(sel).first()
    await pop.scrollIntoViewIfNeeded()
    await pop.click()
    // 等箭头定位落定的真实信号：面板打开且箭头中心已落入锚点投影区间（即断言条件本身）
    await expect
      .poll(() =>
        page.evaluate((s) => {
          const pop = document.querySelector(s)!
          const panel = pop.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!
          const arrow = panel.querySelector<HTMLElement>('[data-popper-arrow]')!
          const anchor = pop.querySelector<HTMLElement>(':scope > *')!
          const ab = arrow.getBoundingClientRect()
          const nb = anchor.getBoundingClientRect()
          const placement = panel.getAttribute('data-placement')!
          const vertical = placement.startsWith('top') || placement.startsWith('bottom')
          const cx = ab.left + ab.width / 2
          const cy = ab.top + ab.height / 2
          return vertical ? cx >= nb.left - 2 && cx <= nb.right + 2 : cy >= nb.top - 2 && cy <= nb.bottom + 2
        }, sel),
      )
      .toBe(true)
    await page.evaluate((s) => document.querySelector(s)!.removeAttribute('open'), sel)
  }
})

test('popover portal 样式保真：append-to 面板 fixed + 有背景边框，滚动跟随锚点（曾 scoped CSS 全失效掉文档流末尾）', async ({
  page,
}) => {
  await page.goto('/components/popover.html', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('oas-popover[append-to="body"]', { timeout: 15000 })
  await page.waitForFunction(() => {
    const e = document.querySelector('oas-popover[append-to="body"]')
    return !!e && (e as HTMLElement).shadowRoot != null
  })
  const sel = 'oas-popover[append-to="body"]'
  const pop = page.locator(sel).first()
  await pop.scrollIntoViewIfNeeded()
  await pop.click()
  // portal 面板几何就绪的真实信号：面板已挂 portal host 且与锚点保持 8px 间距（即 gapOk 断言条件）
  await expect
    .poll(() =>
      page.evaluate(() => {
        const popEl = document.querySelector('oas-popover[append-to="body"]')!
        const host = document.querySelector<HTMLElement>('[data-oas-popover-portal]')
        const panelEl = host?.shadowRoot?.querySelector<HTMLElement>('[part="panel"]')
        const anchor = popEl.querySelector<HTMLElement>(':scope > *')!
        if (!panelEl) return false
        return Math.abs(panelEl.getBoundingClientRect().top - anchor.getBoundingClientRect().bottom - 8) <= 2
      }),
    )
    .toBe(true)
  const r1 = await page.evaluate((s) => {
    const pop = document.querySelector(s)!
    const host = document.querySelector<HTMLElement>('[data-oas-popover-portal]')
    const panel =
      (host?.shadowRoot?.querySelector<HTMLElement>('[part="panel"]') ?? null) ||
      pop.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!
    const cs = getComputedStyle(panel)
    const anchor = pop.querySelector<HTMLElement>(':scope > *')!
    return {
      hostInBody: !!host && document.body.contains(host),
      panelInHostShadow: !!host?.shadowRoot?.contains(panel),
      position: cs.position,
      hasBg: cs.backgroundColor !== 'rgba(0, 0, 0, 0)',
      hasBorder: cs.borderTopWidth !== '0px',
      gapOk: Math.abs(panel.getBoundingClientRect().top - anchor.getBoundingClientRect().bottom - 8) <= 2,
    }
  }, sel)
  expect(r1.hostInBody, 'portal host 应挂在 body').toBe(true)
  expect(r1.panelInHostShadow, '面板应在 portal host 的独立 shadow 内（样式作用域保真）').toBe(true)
  expect(r1.position, '面板应保持 fixed（曾失效为 static）').toBe('fixed')
  expect(r1.hasBg, '面板应有背景色（曾透明）').toBe(true)
  expect(r1.hasBorder, '面板应有边框（曾无边框）').toBe(true)
  expect(r1.gapOk, '面板应在锚点下方 8px').toBe(true)
  // 滚动跟随：面板与锚点视口坐标同步——滚动后轮询至间距重新收敛到 8px（即 r2 断言条件）
  await page.evaluate(() => window.scrollBy(0, 300))
  await expect
    .poll(() =>
      page.evaluate(() => {
        const popEl = document.querySelector('oas-popover[append-to="body"]')!
        const host = document.querySelector<HTMLElement>('[data-oas-popover-portal]')
        const panelEl = host?.shadowRoot?.querySelector<HTMLElement>('[part="panel"]')!
        const anchor = popEl.querySelector<HTMLElement>(':scope > *')!
        return Math.abs(panelEl.getBoundingClientRect().top - anchor.getBoundingClientRect().bottom - 8) <= 2
      }),
    )
    .toBe(true)
  const r2 = await page.evaluate((s) => {
    const pop = document.querySelector(s)!
    const host = document.querySelector<HTMLElement>('[data-oas-popover-portal]')
    const panel = host?.shadowRoot?.querySelector<HTMLElement>('[part="panel"]')!
    const anchor = pop.querySelector<HTMLElement>(':scope > *')!
    return Math.abs(panel.getBoundingClientRect().top - anchor.getBoundingClientRect().bottom - 8) <= 2
  }, sel)
  expect(r2, '滚动后面板应跟随锚点（曾乱飘）').toBe(true)
  await page.evaluate((s) => document.querySelector(s)!.removeAttribute('open'), sel)
})

test('popover closable：右上角 ✕ 按钮真实可见（display 非 none 且有尺寸，曾 CSS 类钩子缺失永不显示）', async ({
  page,
}) => {
  await page.goto('/components/popover.html', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('oas-popover[closable]', { timeout: 15000 })
  await page.waitForFunction(() => {
    const e = document.querySelector('oas-popover[closable]')
    return !!e && (e as HTMLElement).shadowRoot != null
  })
  const sel = 'oas-popover[closable]'
  const pop = page.locator(sel).first()
  await pop.scrollIntoViewIfNeeded()
  await pop.click()
  // 打开态读取的前提信号：面板 aria-hidden=false（关闭态 ✕ 可能合理地 display:none）
  await expect(pop.locator('[part="panel"]')).toHaveAttribute('aria-hidden', 'false')
  const r = await page.evaluate((s) => {
    const pop = document.querySelector(s)!
    const panel = pop.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!
    const btn = panel.querySelector<HTMLElement>('[part="close"]')!
    const cs = getComputedStyle(btn)
    const b = btn.getBoundingClientRect()
    const pb = panel.getBoundingClientRect()
    return {
      display: cs.display,
      visible: b.width > 0 && b.height > 0,
      atTopRight: b.right <= pb.right + 2 && b.top >= pb.top && b.top <= pb.top + 24,
    }
  }, sel)
  expect(r.display, '✕ 应可见（display 非 none，曾规则钩子 .panel.oas-closable 无人挂类）').not.toBe('none')
  expect(r.visible, '✕ 应有渲染尺寸').toBe(true)
  expect(r.atTopRight, '✕ 应位于面板右上角').toBe(true)
  await page.evaluate((s) => document.querySelector(s)!.removeAttribute('open'), sel)
})

test('popover virtual 定点：(160,90) 标记点可见且箭头对准该点（曾无标记、对准哪里不可感知）', async ({ page }) => {
  await page.goto('/components/popover.html', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#pop-point', { state: 'attached', timeout: 15000 })
  await page.waitForFunction(() => {
    const e = document.querySelector('#pop-point')
    return !!e && (e as HTMLElement).shadowRoot != null
  })
  await page.evaluate(() => {
    document.getElementById('pop-point')!.scrollIntoView({ block: 'center' })
    ;(window as unknown as { popPointShow: (x: number, y: number) => void }).popPointShow(160, 90)
  })
  // 等标记与箭头定位落定的真实信号：标记可见且中心落在 (160,90)、箭头垂直中心对准 y=90（即末段断言条件）
  await expect
    .poll(() =>
      page.evaluate(() => {
        const mark = document.getElementById('pop-point-mark')!
        const mb = mark.getBoundingClientRect()
        const cs = getComputedStyle(mark)
        const panel = document.getElementById('pop-point')!.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!
        const arrow = panel.querySelector<HTMLElement>('[data-popper-arrow]')!
        const ab = arrow.getBoundingClientRect()
        return (
          cs.opacity !== '0' &&
          mb.width > 0 &&
          Math.abs(mb.left + mb.width / 2 - 160) <= 1 &&
          Math.abs(mb.top + mb.height / 2 - 90) <= 1 &&
          Math.abs(ab.top + ab.height / 2 - 90) <= 3
        )
      }),
    )
    .toBe(true)
  const r = await page.evaluate(() => {
    const pop = document.getElementById('pop-point')!
    const panel = pop.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!
    const arrow = panel.querySelector<HTMLElement>('[data-popper-arrow]')!
    const mark = document.getElementById('pop-point-mark')!
    const ab = arrow.getBoundingClientRect()
    const mb = mark.getBoundingClientRect()
    const cs = getComputedStyle(mark)
    return {
      markVisible: cs.opacity !== '0' && mb.width > 0,
      markCenter: { x: mb.left + mb.width / 2, y: mb.top + mb.height / 2 },
      arrowCenter: { x: ab.left + ab.width / 2, y: ab.top + ab.height / 2 },
    }
  })
  expect(r.markVisible, '虚拟锚点标记应可见').toBe(true)
  expect(Math.abs(r.markCenter.x - 160), '标记中心应在视口 x=160').toBeLessThanOrEqual(1)
  expect(Math.abs(r.markCenter.y - 90), '标记中心应在视口 y=90').toBeLessThanOrEqual(1)
  // placement=right：箭头垂直中心对准点 y=90
  expect(Math.abs(r.arrowCenter.y - 90), '箭头应对准虚拟锚点坐标点（P6 定夺）').toBeLessThanOrEqual(3)
  await page.evaluate(() => {
    ;(window as unknown as { popPointHide: () => void }).popPointHide()
  })
})

// —— 缺陷回归：navigation-menu 面板箭头跟随触发器 ——
// 曾现缺陷：CSS 引用 var(--arrow-x,24px)/var(--arrow-y,24px) 但 JS 从未写入，
// 箭头永远停在 24px 默认位、不指向打开的触发器。修复后按当前触发器中心写入变量。

// —— 能力增强批次（P1-P25）回归：ARIA 关联 / 触发键幂等 / 开关默认值 / 结构化插槽 ——
// 本批新增能力的机制级断言（Vue demo 属性存活 + 交互反馈）；视觉判定由人工截图复核。

test('popover P1/P2/P6/P11：锚点 ARIA 三时机 + trigger-keys 默认值 + size 档位 + 结构化插槽渲染', async ({ page }) => {
  await page.goto('/components/popover.html', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('oas-popover', { timeout: 15000 })
  await page.waitForFunction(
    () =>
      document.querySelectorAll('oas-popover').length > 0 &&
      [...document.querySelectorAll('oas-popover')].every((e) => (e as HTMLElement).shadowRoot != null),
  )

  // P1：demo 首个实例的触发元素带 aria-haspopup=dialog + aria-expanded 随开合同步
  //（anchor 取原生 :scope > *——playwright locator 的 pierce 语义对 :scope > * 有歧义）
  const first = page.locator('.demo-block__body oas-popover').first()
  await first.scrollIntoViewIfNeeded()
  const anchorAria = () =>
    first.evaluate((e) => {
      const a = e.querySelector(':scope > *') as HTMLElement
      return {
        haspopup: a.getAttribute('aria-haspopup'),
        expanded: a.getAttribute('aria-expanded'),
        controls: a.getAttribute('aria-controls'),
      }
    })
  let aria = await anchorAria()
  expect(aria.haspopup).toBe('dialog')
  expect(aria.expanded).toBe('false')
  await first.evaluate((e) => e.setAttribute('open', ''))
  aria = await anchorAria()
  expect(aria.expanded).toBe('true')
  expect(aria.controls).toMatch(/^oas-popover-panel-[0-9a-z]+$/)
  await first.evaluate((e) => e.removeAttribute('open'))
  aria = await anchorAria()
  expect(aria.expanded).toBe('false')

  // P2：键盘开合 demo——点击打开（幂等守卫下合成 click 单次切换），Enter 键盘路径关闭
  //（oas-button host 无 tabindex，host.focus() 静默失效，故 keydown 直接派发到锚点验证监听路径）
  const kb = page.locator('.demo-block__body oas-popover').filter({ hasText: '聚焦后按 Enter / 空格' }).first()
  await kb.scrollIntoViewIfNeeded()
  await kb.evaluate((e) => (e.querySelector(':scope > *') as HTMLElement).click())
  await expect(kb.locator('[part="panel"]')).toHaveAttribute('aria-hidden', 'false')
  await kb.evaluate((e) => {
    const a = e.querySelector(':scope > *') as HTMLElement
    a.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
  })
  await expect(kb.locator('[part="panel"]'), 'Enter 键盘路径应关闭（trigger-keys 默认值）').toHaveAttribute(
    'aria-hidden',
    'true',
  )

  // P6：size 档位 demo（Vue 下属性存活 + data-size 生效 + 档位间距可感知）
  const sizes = await page.evaluate(() => {
    const small = document.querySelector('oas-popover[size="small"]')!
    const large = document.querySelector('oas-popover[size="large"]')!
    const sp = small.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!
    const lp = large.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!
    small.setAttribute('open', '')
    large.setAttribute('open', '')
    return {
      smallData: sp.getAttribute('data-size'),
      largeData: lp.getAttribute('data-size'),
      smallPad: getComputedStyle(sp).padding,
      largePad: getComputedStyle(lp).padding,
    }
  })
  expect(sizes.smallData).toBe('small')
  expect(sizes.largeData).toBe('large')
  expect(sizes.smallPad).not.toBe(sizes.largePad)
  await page.evaluate(() => {
    document.querySelector('oas-popover[size="small"]')!.removeAttribute('open')
    document.querySelector('oas-popover[size="large"]')!.removeAttribute('open')
  })

  // P11：结构化插槽 demo——header/footer/description 渲染 + aria-describedby 关联
  const structured = page.locator('oas-popover:has([slot="header"])').first()
  await structured.scrollIntoViewIfNeeded()
  await structured.evaluate((e) => e.setAttribute('open', ''))
  const s = await structured.evaluate((e) => {
    const panel = e.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!
    const head = panel.querySelector('[part="head"]')!
    const foot = panel.querySelector<HTMLElement>('[part="foot"]')!
    const desc = panel.querySelector<HTMLElement>('[part="description"]')!
    const headerSlot = panel.querySelector<HTMLSlotElement>('slot[name="header"]')!
    return {
      headerAssigned: headerSlot.assignedNodes().length > 0,
      headVisible: getComputedStyle(head).display !== 'none',
      footVisible: !foot.classList.contains('oas-empty'),
      descVisible: !desc.classList.contains('oas-empty'),
      describedBy: panel.getAttribute('aria-describedby'),
      descId: desc.id,
    }
  })
  expect(s.headerAssigned, 'header 插槽应有分配内容（Vue demo 存活）').toBe(true)
  expect(s.headVisible).toBe(true)
  expect(s.footVisible, 'footer 区应显示（非 oas-empty）').toBe(true)
  expect(s.descVisible, 'description 区应显示（非 oas-empty）').toBe(true)
  expect(s.describedBy).toBe(s.descId)
  await structured.evaluate((e) => e.removeAttribute('open'))
})

test('popover P3/P4/P5/P13/P15：trap-focus 无遮罩 + 关闭开关 + before-close 拦截 + hide-empty 空态', async ({
  page,
}) => {
  await page.goto('/components/popover.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(
    () =>
      document.querySelectorAll('oas-popover').length > 0 &&
      [...document.querySelectorAll('oas-popover')].every((e) => (e as HTMLElement).shadowRoot != null),
    null,
    { timeout: 15000 },
  )

  // P3：trap-focus demo 属性存活 + 打开后无遮罩但焦点在面板内
  const trap = page.locator('oas-popover[trap-focus]').first()
  await trap.scrollIntoViewIfNeeded()
  const trapAttr = await trap.evaluate((e) => e.getAttribute('trap-focus'))
  expect(trapAttr, 'trap-focus 被 Vue 剥离').toBe('')
  await trap.evaluate((e) => (e.querySelector(':scope > *') as HTMLElement).click())
  // 焦点就位的前提信号：面板已打开（focus-on-open 在打开链路同步落焦）
  await expect(trap.locator('[part="panel"]')).toHaveAttribute('aria-hidden', 'false')
  const t = await trap.evaluate((e) => {
    const panel = e.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!
    const backdrop = e.shadowRoot!.querySelector<HTMLElement>('.backdrop')!
    // 页面级 document.activeElement 对 shadow 内焦点 retarget 到 host，判定含 host 自身
    const ae = document.activeElement
    const focusInside = ae === e || e.contains(ae) || panel.contains(ae)
    return {
      backdropShown: backdrop.classList.contains('oas-show'),
      focusInHost: focusInside,
    }
  })
  expect(t.backdropShown, 'trap-focus 不应出现遮罩').toBe(false)
  expect(t.focusInHost, '焦点应在面板内（focus-on-open 协同）').toBe(true)
  await trap.evaluate((e) => e.removeAttribute('open'))

  // P4：close-on-outside=false demo——属性存活 + 外点不关
  const noOutside = page.locator('oas-popover[close-on-outside="false"]').first()
  await noOutside.scrollIntoViewIfNeeded()
  expect(await noOutside.evaluate((e) => e.getAttribute('close-on-outside'))).toBe('false')
  await noOutside.evaluate((e) => e.setAttribute('open', ''))
  // 外点前先等打开态就绪（aria-hidden=false）
  await expect(noOutside.locator('[part="panel"]')).toHaveAttribute('aria-hidden', 'false')
  await page.mouse.click(5, 5)
  await expect(noOutside.locator('[part="panel"]')).toHaveAttribute('aria-hidden', 'false')
  await noOutside.evaluate((e) => e.removeAttribute('open'))

  // P5：拦截关闭 demo——勾选后 ✕ 关不掉、取消勾选可关（可见反馈走 checkbox 状态）
  const guard = page.locator('#pop-guard')
  await guard.scrollIntoViewIfNeeded()
  await guard.evaluate((e) => (e.querySelector(':scope > *') as HTMLElement).click())
  await expect(guard.locator('[part="panel"]')).toHaveAttribute('aria-hidden', 'false')
  await guard.evaluate((e) => {
    const check = e.querySelector('#pop-guard-check') as HTMLElement | null
    check?.setAttribute('checked', '')
  })
  await guard.locator('[part="close"]').click()
  await expect(guard.locator('[part="panel"]'), 'before-close 拦截后 ✕ 不应关闭').toHaveAttribute(
    'aria-hidden',
    'false',
  )
  await guard.evaluate((e) => {
    const check = e.querySelector('#pop-guard-check') as HTMLElement | null
    check?.removeAttribute('checked')
  })
  await guard.locator('[part="close"]').click()
  await expect(guard.locator('[part="panel"]'), '取消拦截后 ✕ 应关闭').toHaveAttribute('aria-hidden', 'true')

  // P13：final-focus demo——关闭后焦点到指定输入框
  const fin = page.locator('oas-popover[final-focus]')
  await fin.scrollIntoViewIfNeeded()
  await fin.evaluate((e) => e.setAttribute('open', ''))
  await fin.locator('[part="close"]').click()
  // 焦点迁移的前提信号：面板已关闭（final-focus 在关闭链路同步落焦）
  await expect(fin.locator('[part="panel"]')).toHaveAttribute('aria-hidden', 'true')
  const focused = await page.evaluate(() => document.activeElement?.id === 'pop-final-input')
  expect(focused, '关闭后焦点应到 final-focus 指定输入框').toBe(true)

  // P15：hide-empty demo——打开态清空 title（吸收生效，关闭态清会被冻结 gate 拦住）→
  // 关闭 → 全空（titleCache 空 + content 空 + 无 slot）→ 点击触发不打开；填回内容恢复打开
  const empty = page.locator('#pop-empty')
  await empty.scrollIntoViewIfNeeded()
  await empty.evaluate((e) => (e.querySelector(':scope > *') as HTMLElement).click())
  await expect(empty.locator('[part="panel"]')).toHaveAttribute('aria-hidden', 'false')
  await empty.evaluate((e) => e.setAttribute('title', ''))
  await empty.evaluate((e) => e.removeAttribute('open'))
  await empty.evaluate((e) => (e.querySelector(':scope > *') as HTMLElement).click())
  // el.click() 同步派发：hide-empty 的放行/拦截判定同步完成，若误挂 open 此刻已可见
  expect(await empty.evaluate((e) => e.hasAttribute('open')), 'hide-empty 空内容时触发路径不应挂 open').toBe(false)
  // 填回内容后正常打开
  await empty.evaluate((e) => e.setAttribute('content', '有内容了'))
  await empty.evaluate((e) => (e.querySelector(':scope > *') as HTMLElement).click())
  await expect(empty.locator('[part="panel"]'), '有内容后应正常打开').toHaveAttribute('aria-hidden', 'false')
  await empty.evaluate((e) => e.removeAttribute('open'))
})

test('popover P20/P21/P22/P25：contextmenu 光标定位 + dismiss-on-select + destroy-on-hide + render-panel', async ({
  page,
}) => {
  await page.goto('/components/popover.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(
    () =>
      document.querySelectorAll('oas-popover').length > 0 &&
      [...document.querySelectorAll('oas-popover')].every((e) => (e as HTMLElement).shadowRoot != null),
    null,
    { timeout: 15000 },
  )

  // P20：contextmenu demo——右键光标处定位（面板左缘 ≈ 光标 x + 8）
  //（用 hasText 过滤到本批新 demo；:scope > * 在 playwright pierce 语义下有歧义，走原生查询）
  const ctx = page.locator('oas-popover[trigger="contextmenu"]').filter({ hasText: '在这一带的任意位置右键' }).first()
  await ctx.scrollIntoViewIfNeeded()
  const anchorBox = await ctx.evaluate((e) => (e.querySelector(':scope > *') as HTMLElement).getBoundingClientRect())
  const cx = Math.round(anchorBox.x + anchorBox.width / 2)
  const cy = Math.round(anchorBox.y + anchorBox.height / 2)
  await page.mouse.click(cx, cy, { button: 'right' })
  await expect(ctx.locator('[part="panel"]')).toHaveAttribute('aria-hidden', 'false')
  const pbox = await ctx.locator('[part="panel"]').boundingBox()
  expect(Math.abs(pbox!.x - (cx + 8)), '面板应定位在右键光标处（placement=right）').toBeLessThanOrEqual(3)
  await ctx.evaluate((e) => e.removeAttribute('open'))

  // P21：dismiss-on-select demo——点面板内选项即关 + 状态 tag 回显
  const dismiss = page.locator('oas-popover[dismiss-on-select]').first()
  await dismiss.scrollIntoViewIfNeeded()
  await dismiss.evaluate((e) => (e.querySelector(':scope > *') as HTMLElement).click())
  await expect(dismiss.locator('[part="panel"]')).toHaveAttribute('aria-hidden', 'false')
  await dismiss.evaluate((e) => {
    // demo 结构：div[slot="content"] 内嵌 oas-button（click 事件 path 含命名 slot 容器）
    const btn = e.querySelector('[slot="content"] oas-button') as HTMLElement | null
    btn?.click()
  })
  await expect(dismiss.locator('[part="panel"]'), 'dismiss-on-select 点选项应关闭').toHaveAttribute(
    'aria-hidden',
    'true',
  )
  await page.waitForFunction(() => document.getElementById('pop-dismiss-status')?.textContent === 'open: false', null, {
    timeout: 5000,
  })

  // P22：destroy-on-hide demo——关闭后 slot 内容脱离分配（hidden），状态 tag 回显
  const destroy = page.locator('#pop-destroy')
  await destroy.scrollIntoViewIfNeeded()
  await destroy.evaluate((e) => (e.querySelector(':scope > *') as HTMLElement).click())
  await expect(destroy.locator('[part="panel"]')).toHaveAttribute('aria-hidden', 'false')
  await destroy.evaluate((e) => e.removeAttribute('open'))
  // 暂存完成的真实信号：slot 名已改写为暂存名（stash 在关闭链路完成）
  await expect
    .poll(() =>
      destroy.evaluate(
        (e) => e.querySelector<HTMLElement>('[slot="oas-popover-stash"]')?.getAttribute('slot') === 'oas-popover-stash',
      ),
    )
    .toBe(true)
  const d = await destroy.evaluate((e) => {
    // stash 后 slot 名改写为暂存名（原 slot 名存 data-oas-popover-stash）
    const inner = e.querySelector<HTMLElement>('[slot="oas-popover-stash"]')!
    const panel = e.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!
    const slot = panel.querySelector('slot[name="content"]') as HTMLSlotElement
    return {
      stashed: inner.getAttribute('slot') === 'oas-popover-stash',
      origKept: inner.dataset.oasPopoverStash === 'content',
      hidden: inner.hidden,
      unassigned: !slot.assignedNodes().includes(inner),
      inHost: e.contains(inner),
    }
  })
  expect(d.stashed, '关闭后 slot 名应改写为暂存名').toBe(true)
  expect(d.origKept, '原 slot 名应存入 data 标记（重开恢复用）').toBe(true)
  expect(d.hidden, '暂存节点应 hidden').toBe(true)
  expect(d.unassigned, '暂存节点应脱离面板分配').toBe(true)
  expect(d.inHost, '宿主 light DOM 节点不删除').toBe(true)
  // 重开恢复挂载
  await destroy.evaluate((e) => (e.querySelector(':scope > *') as HTMLElement).click())
  const d2 = await destroy.evaluate((e) => {
    const inner = e.querySelector<HTMLElement>('div[slot="content"]')!
    return inner.getAttribute('slot') === 'content' && !inner.hidden
  })
  expect(d2, '重开后 slot 名与可见性恢复').toBe(true)
  await destroy.evaluate((e) => e.removeAttribute('open'))

  // P25：render-panel demo——宿主自组按钮打开纯面板、点击宿主内容不切换
  const panel = page.locator('#pop-render-panel')
  await panel.scrollIntoViewIfNeeded()
  expect(await panel.evaluate((e) => e.getAttribute('render-panel'))).toBe('')
  await page.evaluate(() => {
    ;(window as unknown as { popPanelShow: (e: MouseEvent) => void }).popPanelShow({
      clientX: 300,
      clientY: 300,
    } as MouseEvent)
  })
  await expect(panel.locator('[part="panel"]')).toHaveAttribute('aria-hidden', 'false')
  await page.waitForFunction(
    () => document.getElementById('pop-render-status')?.textContent?.startsWith('open: true'),
    null,
    { timeout: 5000 },
  )
  await page.evaluate(() => {
    ;(window as unknown as { popPanelHide: () => void }).popPanelHide()
  })
  await expect(panel.locator('[part="panel"]')).toHaveAttribute('aria-hidden', 'true')
})

test('popover P23 断点响应：placement="bottom md:right" 随视口宽度切换（真浏览器 matchMedia 链路）', async ({
  page,
}) => {
  await page.goto('/components/popover.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-popover')
  const bp = page.locator('oas-popover[placement="bottom md:right"]').first()
  // 断点解析断言须排除碰撞翻转干扰：长页靠后锚点在组件升级/水合与 setViewportSize 跨断点重排时
  // 会被上方内容位移推出视口（WebKit 实抓锚点 top=852 > innerH=800，bottom 空间为负被翻转成 top）。
  // 收敛等待：先等锚点（含触发按钮）升级完成，每帧检查是否居中，偏出视口中部即重新瞬时居中，
  // 直至连续两帧包围盒不变且稳定在视口中部，保证 bottom 有足够空间且后续测量落在静止布局上。
  const centerAnchor = async () => {
    await bp.evaluate(
      (e) =>
        new Promise<void>((resolve, reject) => {
          let last = ''
          let stableFrames = 0
          const timer = setTimeout(() => {
            const r = e.getBoundingClientRect()
            reject(
              new Error(
                `断点锚点未在视口中部稳定居中：top=${Math.round(r.top)} bottom=${Math.round(r.bottom)} innerH=${window.innerHeight}`,
              ),
            )
          }, 15000)
          const tick = () => {
            const trigger = e.querySelector('oas-button')
            const ready = !!e.shadowRoot?.querySelector('[part="panel"]') && (!trigger || !!trigger.shadowRoot)
            const r = e.getBoundingClientRect()
            const cy = r.top + r.height / 2
            const centered =
              r.width > 0 &&
              r.height > 0 &&
              r.top >= 0 &&
              r.bottom <= window.innerHeight &&
              Math.abs(cy - window.innerHeight / 2) <= window.innerHeight * 0.2
            if (!ready || !centered) {
              if (ready) e.scrollIntoView({ block: 'center', behavior: 'instant' })
              last = ''
              stableFrames = 0
            } else {
              const sig = [r.top, r.bottom, r.left, r.right].map((n) => Math.round(n)).join('|')
              stableFrames = sig === last ? stableFrames + 1 : 0
              last = sig
              if (stableFrames >= 2) {
                clearTimeout(timer)
                resolve()
                return
              }
            }
            requestAnimationFrame(tick)
          }
          requestAnimationFrame(tick)
        }),
    )
  }
  await centerAnchor()

  // 宽视口（≥768）：right
  await page.setViewportSize({ width: 1280, height: 800 })
  await centerAnchor()
  await bp.evaluate((e) => e.setAttribute('open', ''))
  await expect(bp.locator('[part="panel"]')).toHaveAttribute('data-placement', 'right')

  // 缩到 <768：matchMedia change → update 重算 → bottom
  await page.setViewportSize({ width: 700, height: 800 })
  await centerAnchor()
  await page.waitForFunction(
    () => {
      const e = document.querySelector('oas-popover[placement="bottom md:right"]')
      return e?.shadowRoot?.querySelector('[part="panel"]')?.getAttribute('data-placement') === 'bottom'
    },
    null,
    { timeout: 5000 },
  )

  // 再放大回 ≥768：right 恢复
  await page.setViewportSize({ width: 1280, height: 800 })
  await centerAnchor()
  await page.waitForFunction(
    () => {
      const e = document.querySelector('oas-popover[placement="bottom md:right"]')
      return e?.shadowRoot?.querySelector('[part="panel"]')?.getAttribute('data-placement') === 'right'
    },
    null,
    { timeout: 5000 },
  )
  await bp.evaluate((e) => e.removeAttribute('open'))
})

// 移动端专项 P3 扩展回归：coarse pointer 下 trigger 含 hover 的 popover 降级为 tap 切换
test.describe('触屏降级（P3 扩展，iPhone 仿真）：popover hover 回落 tap 切换', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 3,
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 15_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.0 Mobile/15E148 Safari/604.1',
  })

  test('coarse：hover 不打开，点按锚点 tap 切换开/关，外点关闭', async ({ page }) => {
    await page.goto('/components/popover.html', { waitUntil: 'domcontentloaded' })
    await up(page, 'oas-popover')
    // 注入 trigger=hover 的独立实例（不依赖既有 demo 锚点）；固定定位避免被页面上其他浮层拦截指针
    await page.evaluate(() => {
      const pop = document.createElement('oas-popover')
      pop.setAttribute('trigger', 'hover')
      pop.setAttribute('title', '触屏降级')
      pop.setAttribute('content', '点按切换，外点关闭')
      pop.setAttribute('placement', 'bottom')
      pop.dataset.e2eCoarse = '1'
      pop.innerHTML = '<button>触屏触发</button>'
      pop.style.cssText = 'position: fixed; top: 200px; left: 20px; z-index: 9999'
      document.body.appendChild(pop)
    })
    const pop = page.locator('oas-popover[data-e2e-coarse]')
    const panelAria = () =>
      pop.evaluate((e) => e.shadowRoot!.querySelector('[part="panel"]')!.getAttribute('aria-hidden'))
    // 注：popover shadow 内还有 close 按钮（close-btn），必须限定 light DOM 直接子元素
    const btn = pop.locator(':scope > button')
    await btn.scrollIntoViewIfNeeded()
    // 指针悬停（触屏仿真下 tap 会合成 hover）不打开：hover-delay 150ms 的「不发生」断言
    // 没有任何可等待的 DOM 信号（正常路径不产生任何状态变化），只能限时观察。
    // audit-exception: hover 不打开为否定断言，无可等待信号；250ms = hover-delay 150ms + 100ms 派发余量
    const box = (await btn.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.waitForTimeout(250)
    expect(await panelAria(), '触屏下 hover 不得打开 popover').toBe('true')
    // 点按打开
    await page.tap('oas-popover[data-e2e-coarse] > button')
    await page.waitForFunction(
      () =>
        document
          .querySelector('oas-popover[data-e2e-coarse]')
          ?.shadowRoot?.querySelector('[part="panel"]')
          ?.getAttribute('aria-hidden') === 'false',
      { timeout: 5000 },
    )
    // 再点按关闭
    await page.tap('oas-popover[data-e2e-coarse] > button')
    await page.waitForFunction(
      () =>
        document
          .querySelector('oas-popover[data-e2e-coarse]')
          ?.shadowRoot?.querySelector('[part="panel"]')
          ?.getAttribute('aria-hidden') === 'true',
      { timeout: 5000 },
    )
    // 再次打开后外点关闭（light dismiss，触屏无 hover-out 语义）
    await page.tap('oas-popover[data-e2e-coarse] > button')
    await page.waitForFunction(
      () =>
        document
          .querySelector('oas-popover[data-e2e-coarse]')
          ?.shadowRoot?.querySelector('[part="panel"]')
          ?.getAttribute('aria-hidden') === 'false',
      { timeout: 5000 },
    )
    await page.touchscreen.tap(6, Math.floor(page.viewportSize()!.height / 2))
    await page.waitForFunction(
      () =>
        document
          .querySelector('oas-popover[data-e2e-coarse]')
          ?.shadowRoot?.querySelector('[part="panel"]')
          ?.getAttribute('aria-hidden') === 'true',
      { timeout: 5000 },
    )
    await page.screenshot({ path: test.info().outputPath('fix-popover-coarse-tap.png') })
  })
})

// 触屏外点关闭通道回归：真机 WebKit 对**非交互目标**（div/文本容器）只派发 pointer 事件、
// 不合成兼容 click —— 只挂 click 的外点关闭在触屏上整体失效。shared/outside-dismiss 的
// pointerup 桥接是这条路径的唯一通道，这里用真实触屏 context 锁住它。
test('触屏外点关闭：面板外 tap 关闭、面板内 tap 不关，且非交互目标上的 pointerup 单独可达', async ({ browser }) => {
  const context = await browser.newContext({ hasTouch: true, viewport: { width: 900, height: 700 } })
  const page = await context.newPage()
  try {
    await page.goto('/components/popover.html', { waitUntil: 'domcontentloaded' })
    await up(page, 'oas-popover')
    // 独立实例 + 显式 trigger="click"：不依赖 demo 的 hover 语义（触屏 coarse 降级在个别引擎的
    // hasTouch 上下文里不翻转 pointer 媒体查询，hover trigger 的 tap 行为因此不可移植）
    await page.evaluate(() => {
      const pop = document.createElement('oas-popover')
      pop.id = 'pop-touch-dismiss'
      pop.setAttribute('trigger', 'click')
      pop.setAttribute('title', '触屏外点')
      pop.setAttribute('content', '面板外 tap 关闭，面板内 tap 不关')
      pop.setAttribute('placement', 'bottom')
      pop.innerHTML = '<button>触屏触发</button>'
      pop.style.cssText = 'position: fixed; top: 200px; left: 20px; z-index: 9999'
      document.body.appendChild(pop)
    })
    const host = page.locator('#pop-touch-dismiss')
    const panelAria = () =>
      page.evaluate(() =>
        document
          .querySelector('#pop-touch-dismiss')!
          .shadowRoot!.querySelector('[part="panel"]')!
          .getAttribute('aria-hidden'),
      )
    const btn = host.locator(':scope > button')
    await btn.scrollIntoViewIfNeeded()
    await btn.tap() // 锚点用 locator tap（可操作性检查），外点用坐标 tap 验证命中测试
    await expect.poll(panelAria, { timeout: 5000 }).toBe('false')

    // 面板内 tap：命中面板自身即不算外点（事件同步处理，tap 解析后即时可读）
    const panelBox = await page.evaluate(() => {
      const panel = document
        .querySelector('#pop-touch-dismiss')!
        .shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!
      const r = panel.getBoundingClientRect()
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
    })
    await page.touchscreen.tap(panelBox.x, panelBox.y)
    expect(await panelAria(), '面板内 tap 不得关闭浮层').toBe('false')

    // 通道锁定：非交互目标（body）上只派发 pointerup（pointerType=touch）——不伴随任何 click——
    // 也必须关闭，证明外点关闭不依赖合成 click
    await page.evaluate(() => {
      const target = document.elementFromPoint(4, 4) ?? document.body
      target.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true, pointerType: 'touch' }))
    })
    await expect.poll(panelAria, { timeout: 5000 }).toBe('true')

    // 桌面鼠标 pointerup 不接管（按下不关、拖动不误关）：再开一次，鼠标 pointerup 后仍开
    await btn.tap()
    await expect.poll(panelAria, { timeout: 5000 }).toBe('false')
    await page.evaluate(() => {
      const target = document.elementFromPoint(4, 4) ?? document.body
      target.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true, pointerType: 'mouse' }))
    })
    expect(await panelAria(), '鼠标 pointerup 不走外点关闭通道').toBe('false')
  } finally {
    await context.close()
  }
})

// ---- 能力缺口 ：same-width ----

test('popover same-width：面板宽度=触发器宽度（Vue demo 属性存活、严格等宽）', async ({ page }) => {
  await page.goto('/components/popover.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#pop-same-width')
  const host = page.locator('#pop-same-width')
  await host.scrollIntoViewIfNeeded()
  // same-width 属性在 Vue demo 中存活（不被剥离）
  await expect(host).toHaveAttribute('same-width', '')
  await host.locator(':scope > oas-button').click()
  await page.waitForFunction(
    () =>
      document
        .querySelector('#pop-same-width')
        ?.shadowRoot?.querySelector('[part="panel"]')
        ?.getAttribute('aria-hidden') === 'false',
    { timeout: 5000 },
  )
  const r = await host.evaluate((el) => {
    const panel = el.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!
    const trigger = el.querySelector<HTMLElement>(':scope > oas-button')!
    return {
      width: panel.style.width,
      minWidth: panel.style.minWidth,
      triggerWidth: trigger.getBoundingClientRect().width,
      panelRectWidth: panel.getBoundingClientRect().width,
    }
  })
  expect(r.width, '内联宽度 = 触发器宽度').toBe(`${Math.round(r.triggerWidth)}px`)
  expect(r.minWidth, 'min-width 内联归零（严格等宽不被默认 min-width 抬杠）').toBe('0px')
  expect(Math.abs(r.panelRectWidth - r.triggerWidth), '渲染矩形严格等宽').toBeLessThanOrEqual(1)
})

test('popover 打开态断开重连：Esc 与外点仍关闭、焦点不被抢（回归：重连后 Esc 层未重压永久失效）', async ({ page }) => {
  await page.goto('/components/popover.html', { waitUntil: 'domcontentloaded' })
  await page.evaluate(() => {
    const outside = document.createElement('button')
    outside.id = 'pop-reconnect-outside'
    outside.textContent = '外部按钮'
    document.body.insertBefore(outside, document.body.firstChild)
    const el = document.createElement('oas-popover')
    el.id = 'pop-reconnect-reg'
    el.setAttribute('title', '重连回归')
    el.innerHTML = '<button id="pop-reconnect-trig">触发</button>'
    document.body.insertBefore(el, document.body.firstChild)
  })
  await up(page, '#pop-reconnect-reg')

  const panelAria = () =>
    page.evaluate(
      () =>
        document
          .querySelector('#pop-reconnect-reg')!
          .shadowRoot!.querySelector('[part="panel"]')!
          .getAttribute('aria-hidden') ?? '',
    )
  const reconnect = () =>
    page.evaluate(() => {
      const el = document.querySelector('#pop-reconnect-reg')!
      el.remove()
      document.body.insertBefore(el, document.body.firstChild)
    })

  // 打开（受控写属性）
  await page.evaluate(() => document.querySelector('#pop-reconnect-reg')!.setAttribute('open', ''))
  await page.waitForFunction(
    () =>
      document
        .querySelector('#pop-reconnect-reg')!
        .shadowRoot!.querySelector('[part="panel"]')!
        .getAttribute('aria-hidden') === 'false',
    null,
    { timeout: 5000 },
  )

  // 断开重连：面板仍打开（不得被重连重置）
  await reconnect()
  expect(await panelAria(), '重连后面板应保持打开').toBe('false')

  // 焦点不被抢：先聚焦外部按钮，再次断开重连 → 焦点仍在外部按钮
  await page.locator('#pop-reconnect-outside').focus()
  await reconnect()
  expect(await page.evaluate(() => document.activeElement?.id ?? ''), '重连不得抢焦').toBe('pop-reconnect-outside')

  // Escape 关闭（真键盘路径：document 级 Esc 栈）
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => document.querySelector('#pop-reconnect-reg')?.hasAttribute('open') === false, null, {
    timeout: 5000,
  })

  // 再开 → 重连 → 外点关闭（外点监听重挂）
  await page.evaluate(() => document.querySelector('#pop-reconnect-reg')!.setAttribute('open', ''))
  await reconnect()
  await page.evaluate(() => document.body.dispatchEvent(new MouseEvent('click', { bubbles: true })))
  await page.waitForFunction(() => document.querySelector('#pop-reconnect-reg')?.hasAttribute('open') === false, null, {
    timeout: 5000,
  })

  // 嵌套双层同时重连（真实浏览器重插子树会为子孙派发 connectedCallback）：Esc 只关子层
  await page.evaluate(() => {
    const parent = document.createElement('oas-popover')
    parent.id = 'pop-reconnect-parent'
    parent.setAttribute('title', '父层')
    parent.innerHTML =
      '<button>父触发</button><oas-popover id="pop-reconnect-child" title="子层"><button>子触发</button></oas-popover>'
    document.body.insertBefore(parent, document.body.firstChild)
  })
  await up(page, '#pop-reconnect-child')
  await page.evaluate(() => {
    document.querySelector('#pop-reconnect-parent')!.setAttribute('open', '')
    document.querySelector('#pop-reconnect-child')!.setAttribute('open', '')
  })
  await page.waitForFunction(
    () =>
      document
        .querySelector('#pop-reconnect-child')!
        .shadowRoot!.querySelector('[part="panel"]')!
        .getAttribute('aria-hidden') === 'false',
    null,
    { timeout: 5000 },
  )
  await page.evaluate(() => {
    const p = document.querySelector('#pop-reconnect-parent')!
    p.remove()
    document.body.insertBefore(p, document.body.firstChild)
  })
  await page.keyboard.press('Escape')
  await page.waitForFunction(
    () => document.querySelector('#pop-reconnect-child')?.hasAttribute('open') === false,
    null,
    { timeout: 5000 },
  )
  expect(
    await page.evaluate(() => document.querySelector('#pop-reconnect-parent')?.hasAttribute('open') ?? false),
    '嵌套重连后一次 Esc 只关子层，父层保持打开',
  ).toBe(true)
})

test('popover portal：锚点 aria-controls 跟随派生面板 id（两个同 content 实例互不悬空）', async ({ page }) => {
  await page.goto('/components/popover.html', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('oas-popover', { timeout: 15000 })
  // 动态挂两个完全同 content 的 portal popover（行级「删除确认」常见形态）：
  // id 由 title/content 派生，两实例同 id（各自 portal host shadow 内解析，作用域隔离）；
  // 回归点：锚点 aria-controls 必须与面板 id 一致（id 策略变更后不得悬空）
  await page.evaluate(() => {
    const host = document.createElement('div')
    host.id = '__qa_portal_pair__'
    document.body.appendChild(host)
    for (const t of ['删除 A', '删除 B']) {
      const el = document.createElement('oas-popover')
      el.setAttribute('append-to', 'body')
      el.setAttribute('title', '删除')
      el.setAttribute('content', '确认删除该行？')
      el.innerHTML = `<button>${t}</button>`
      host.appendChild(el)
    }
  })
  // 受控 open 属性驱动打开（portal 在 update → syncPortal(true) 挂载）
  await page.evaluate(() => {
    document.querySelectorAll('#__qa_portal_pair__ oas-popover').forEach((el) => el.setAttribute('open', ''))
  })
  // portal host 数量由内建自动等待收敛（源码无固定 waitForTimeout——qa:audit 阈值无余量）
  await expect(page.locator('[data-oas-popover-portal]')).toHaveCount(2)
  const r = await page.evaluate(() => {
    const pops = [...document.querySelectorAll<HTMLElement>('#__qa_portal_pair__ oas-popover')]
    const hosts = [...document.querySelectorAll<HTMLElement>('[data-oas-popover-portal]')]
    const panelIds = hosts.map((h) => h.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!.id)
    const controls = pops.map((p) => p.querySelector<HTMLElement>(':scope > *')!.getAttribute('aria-controls'))
    return { panelIds, controls, popCount: pops.length, hostCount: hosts.length }
  })
  expect(r.popCount, '两个 popover 实例').toBe(2)
  expect(r.hostCount, '两个 portal host（各自独立 shadow，id 作用域隔离）').toBe(2)
  expect(r.panelIds[0], '同内容实例面板 id 派生一致（确定性）').toBe(r.panelIds[1])
  for (const c of r.controls) {
    expect(r.panelIds, 'aria-controls 指向真实存在的面板 id').toContain(c)
  }
})

test('popover sticky="off" × close-on-scroll 解耦：同设滚动即关、单设不跟随不重定位、动态切换即时生效', async ({
  page,
}) => {
  await page.goto('/components/popover.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-popover')
  // 绝对定位锚点随页面滚动改变视口坐标（区别于 fixed 锚点），可真实区分「重定位」与「原地不动」
  await page.evaluate(() => {
    document.querySelector('#pop-sticky-decouple')?.remove()
    document.querySelector('#pop-sticky-spacer')?.remove()
    const spacer = document.createElement('div')
    spacer.id = 'pop-sticky-spacer'
    spacer.style.height = '1200px'
    document.body.appendChild(spacer)
    const pop = document.createElement('oas-popover')
    pop.id = 'pop-sticky-decouple'
    pop.setAttribute('portal', 'off')
    pop.setAttribute('trigger', 'click')
    pop.setAttribute('placement', 'bottom')
    pop.setAttribute('sticky', 'off')
    pop.setAttribute('close-on-scroll', '')
    pop.setAttribute('title', '解耦验证')
    pop.setAttribute('content', 'sticky=off 与 close-on-scroll 正交')
    pop.innerHTML = '<button type="button">触发</button>'
    pop.style.cssText = 'position: absolute; top: 400px; left: 40px; z-index: 9999'
    document.body.appendChild(pop)
    const w = window as unknown as { __popScrollClosed: number }
    w.__popScrollClosed = 0
    pop.addEventListener('oas-open-change', (e) => {
      if ((e as CustomEvent<{ open: boolean }>).detail?.open === false) w.__popScrollClosed++
    })
    pop.setAttribute('open', '')
  })
  const pop = page.locator('#pop-sticky-decouple')
  const panel = pop.locator('[part="panel"]')
  const closedCount = () => page.evaluate(() => (window as unknown as { __popScrollClosed: number }).__popScrollClosed)
  const panelTop = () => panel.evaluate((p) => (p as HTMLElement).style.top)
  const settleFrame = () =>
    page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(undefined)))))
  const scrollTo = (y: number) => page.evaluate((top) => window.scrollTo(0, top), y)

  await expect(panel).toHaveAttribute('aria-hidden', 'false')

  // 1) sticky="off" + close-on-scroll：真实滚动页面即关闭并派发关闭事件
  await scrollTo(240)
  await expect.poll(() => pop.evaluate((e) => e.hasAttribute('open')), { timeout: 5000 }).toBe(false)
  await expect(panel).toHaveAttribute('aria-hidden', 'true')
  expect(await closedCount(), 'sticky=off 不得吞掉 close-on-scroll 关闭事件').toBe(1)

  // 2) 动态摘掉 close-on-scroll（仍 sticky="off"）：重开后锚点随滚动移动，面板不关闭也不重定位
  await pop.evaluate((e) => {
    e.removeAttribute('close-on-scroll')
    e.setAttribute('open', '')
  })
  await expect(panel).toHaveAttribute('aria-hidden', 'false')
  const offTop = await panelTop()
  await scrollTo(120)
  await settleFrame()
  expect(await pop.evaluate((e) => e.hasAttribute('open')), '无 close-on-scroll 时滚动不关闭').toBe(true)
  expect(await panelTop(), 'sticky=off 滚动时面板原地不动').toBe(offTop)
  expect(await closedCount()).toBe(1)

  // 3) 开态动态加回 close-on-scroll：立即挂监听，下一次真实滚动即关闭
  await pop.evaluate((e) => e.setAttribute('close-on-scroll', ''))
  await scrollTo(360)
  await expect.poll(() => pop.evaluate((e) => e.hasAttribute('open')), { timeout: 5000 }).toBe(false)
  expect(await closedCount(), '动态加回 close-on-scroll 后滚动立即关闭').toBe(2)

  // 4) 对照：切到 sticky="partial"（无 close-on-scroll）→ 滚动保持打开且跟随重定位
  await pop.evaluate((e) => {
    e.removeAttribute('close-on-scroll')
    e.setAttribute('sticky', 'partial')
    e.setAttribute('open', '')
  })
  await expect(panel).toHaveAttribute('aria-hidden', 'false')
  const partialTop = await panelTop()
  await scrollTo(300)
  await expect.poll(panelTop, { timeout: 5000 }).not.toBe(partialTop)
  expect(await pop.evaluate((e) => e.hasAttribute('open'))).toBe(true)
  expect(await closedCount()).toBe(2)

  await page.evaluate(() => {
    document.querySelector('#pop-sticky-decouple')?.remove()
    document.querySelector('#pop-sticky-spacer')?.remove()
  })
})

test('popover 滚动调度回归：sticky="off" 仅 vv scroll 几何变化不重定位不关闭；排帧后关闭/断连无滞留写入', async ({
  page,
}) => {
  const consoleErrors: string[] = []
  page.on('console', (msg) => {
    if (msg.type() === 'error' || msg.type() === 'warning') consoleErrors.push(`${msg.type()}: ${msg.text()}`)
  })
  page.on('pageerror', (err) => consoleErrors.push(`pageerror: ${err.message}`))

  await page.addInitScript(() => {
    const listeners = new Map<string, Set<() => void>>()
    const viewport = {
      width: 800,
      height: 700,
      offsetLeft: 0,
      offsetTop: 0,
      scale: 1,
      addEventListener(type: string, fn: () => void) {
        let set = listeners.get(type)
        if (!set) listeners.set(type, (set = new Set()))
        set.add(fn)
      },
      removeEventListener(type: string, fn: () => void) {
        listeners.get(type)?.delete(fn)
      },
    }
    Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => viewport })
    ;(window as unknown as { __popVv: (patch: Record<string, number>, type: string) => void }).__popVv = (
      patch,
      type,
    ) => {
      Object.assign(viewport, patch)
      for (const fn of listeners.get(type) ?? []) fn()
    }
  })
  await page.goto('/components/popover.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-popover')

  await page.evaluate(() => {
    document.querySelector('#pop-vv-scroll-guard')?.remove()
    const pop = document.createElement('oas-popover')
    pop.id = 'pop-vv-scroll-guard'
    pop.setAttribute('portal', 'off')
    pop.setAttribute('trigger', 'click')
    pop.setAttribute('placement', 'bottom')
    pop.setAttribute('sticky', 'off')
    pop.setAttribute('close-on-scroll', '')
    pop.setAttribute('title', 'vv 守卫')
    pop.setAttribute('content', 'sticky=off 下仅可视带变化不重定位')
    pop.innerHTML = '<button type="button">触发</button>'
    pop.style.cssText = 'position: fixed; top: 300px; left: 200px; z-index: 9999'
    document.body.appendChild(pop)
    pop.setAttribute('open', '')
  })
  const pop = page.locator('#pop-vv-scroll-guard')
  const panel = pop.locator('[part="panel"]')
  await expect(panel).toHaveAttribute('aria-hidden', 'false')

  // scrollY 不变、仅 vv 几何变化触发 scroll：不重定位、不关闭
  const topBefore = await panel.evaluate((p) => (p as HTMLElement).style.top)
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        ;(window as unknown as { __popVv: (p: Record<string, number>, t: string) => void }).__popVv(
          { offsetTop: 120, height: 480 },
          'scroll',
        )
        requestAnimationFrame(() => requestAnimationFrame(() => resolve(undefined)))
      }),
  )
  expect(await pop.evaluate((e) => e.hasAttribute('open')), 'scrollY 未变不得触发 close-on-scroll').toBe(true)
  expect(await panel.evaluate((p) => (p as HTMLElement).style.top), 'sticky=off 不得因 vv scroll 重定位').toBe(
    topBefore,
  )

  // 排帧后同步关闭 / 断连：滞留帧不得改写面板样式或抛错
  const styles = await page.evaluate(
    () =>
      new Promise<{ afterClose: string | null; afterDisconnect: string | null }>((resolve) => {
        const el = document.querySelector('#pop-vv-scroll-guard')!
        const p = el.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!
        el.setAttribute('sticky', 'partial')
        window.dispatchEvent(new Event('scroll'))
        el.removeAttribute('open')
        const afterClose = p.getAttribute('style')
        window.dispatchEvent(new Event('scroll'))
        el.remove()
        requestAnimationFrame(() =>
          requestAnimationFrame(() => resolve({ afterClose, afterDisconnect: p.getAttribute('style') })),
        )
      }),
  )
  expect(styles.afterDisconnect).toBe(styles.afterClose)
  expect(consoleErrors, 'console 零告警/零异常').toEqual([])
})
