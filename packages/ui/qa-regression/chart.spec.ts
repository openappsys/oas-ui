// 复核回归：chart——渲染产出与 aria、空态、数据通道重绘固化断言。
// SVG 图表只断言「渲染产出与数据通道」可控的部分（节点结构/数量/显隐），不做像素级视觉断言。

import { test, expect } from '@playwright/test'
import { up } from './helpers'

// 遗留流程套件：chart 自定义 tooltip portal 缺省开启后，本套件维持原位路径覆盖
// （浮层驻留组件 shadow，tooltip-柱体几何对照断言才成立）。portal 流由 chart-portal.spec.ts 覆盖。
// 动态创建的实例也纳入：document 级 MutationObserver 在节点插入瞬间打上 portal="off"。
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const patch = (root: ParentNode) => {
      root.querySelectorAll?.('oas-chart').forEach((el) => el.setAttribute('portal', 'off'))
    }
    const obs = new MutationObserver((muts) => {
      for (const m of muts) {
        for (const n of m.addedNodes) {
          if (n instanceof Element && n.localName === 'oas-chart') n.setAttribute('portal', 'off')
          if (n instanceof Element) patch(n)
        }
      }
    })
    obs.observe(document, { childList: true, subtree: true })
    patch(document)
  })
})

test('chart 渲染产出与 aria：图形节点随类型渲染、role=img 可命名；空数据空态占位可见', async ({ page }) => {
  await page.goto('/components/chart.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-chart')
  const r = await page.evaluate(() => {
    const svgOf = (el: Element) => el.shadowRoot!.querySelector('svg')!
    const line = document.querySelector('oas-chart[type="line"]')!
    const bar = document.querySelector('oas-chart[type="bar"]')!
    const empty = document.querySelector('oas-chart[data="[]"]')!
    return {
      wrapperRole: line.shadowRoot!.querySelector('[part="wrapper"]')!.getAttribute('role'),
      lineAria: line.shadowRoot!.querySelector('[part="wrapper"]')!.getAttribute('aria-label') ?? '',
      linePaths: svgOf(line).querySelectorAll('.line-path').length,
      lineDots: svgOf(line).querySelectorAll('circle.dot').length,
      barCount: svgOf(bar).querySelectorAll('rect.bar').length,
      barCats: svgOf(bar).querySelectorAll('text.axis-label').length,
      emptyVisible: !empty.shadowRoot!.querySelector<HTMLElement>('[part="empty"]')!.hidden,
      emptyText: empty.shadowRoot!.querySelector('[part="empty"]')!.textContent ?? '',
      emptySvgHidden: svgOf(empty).hasAttribute('hidden'),
    }
  })
  expect(r.wrapperRole, '图表整体 role=img（可命名区域）').toBe('img')
  expect(r.lineAria, '缺省 aria-label 按 locale 生成（非空）').toBe('折线图')
  expect(r.linePaths, '折线图渲染系列 path').toBe(1)
  expect(r.lineDots, '单系列 5 个数据点渲染 5 个 dot').toBe(5)
  expect(r.barCount, '柱状图柱数 = 分类轴标签数（单系列一柱一标签）').toBe(r.barCats)
  expect(r.emptyVisible, '空数据空态占位可见（不报错）').toBe(true)
  expect(r.emptyText, '空态文案非空').toBe('暂无数据')
  expect(r.emptySvgHidden, '空态下图形 svg 隐藏').toBe(true)
})

test('chart 数据通道：attribute 改数据重绘（点数变化）；property 赋多系列 → 图例出现（getter 契约）', async ({
  page,
}) => {
  await page.goto('/components/chart.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-chart')
  const lineSel = 'oas-chart[type="line"]'
  const dots = () =>
    page.evaluate(
      () => document.querySelector('oas-chart[type="line"]')!.shadowRoot!.querySelectorAll('circle.dot').length,
    )
  expect(await dots(), '初始 5 个数据点').toBe(5)

  // attribute 通道：改 JSON 数据 → 重绘（5 点 → 3 点）
  await page.evaluate(() => {
    document
      .querySelector('oas-chart[type="line"]')!
      .setAttribute('data', '[{"label":"a","value":1},{"label":"b","value":2},{"label":"c","value":3}]')
  })
  await expect.poll(dots, '数据变更后重绘为 3 个数据点').toBe(3)

  // property 通道：对象多系列 → 图例渲染；chart setter 只写内部状态（不反射 attribute）
  const seriesLen = await page.evaluate(() => {
    const el = document.querySelector('oas-chart[type="line"]')! as HTMLElement & {
      data: { labels: string[]; series: Array<{ name: string; data: number[] }> }
    }
    el.data = {
      labels: ['x', 'y'],
      series: [
        { name: 'S1', data: [1, 2] },
        { name: 'S2', data: [2, 4] },
      ],
    }
    return el.data.series.length
  })
  expect(seriesLen, 'getter 返回最近一次赋值的解析结果').toBe(2)
  await expect
    .poll(() =>
      page.evaluate(() => {
        const legend = document
          .querySelector('oas-chart[type="line"]')!
          .shadowRoot!.querySelector<HTMLElement>('[part="legend"]')!
        return { hidden: legend.hidden, items: legend.querySelectorAll('.legend-item').length }
      }),
    )
    .toEqual({ hidden: false, items: 2 })
})

// 四类新图型（radar / polar-area / combo / 双轴）渲染产出固化：
// 页面 bar 型 demo 顺序 [柱状图, 组合图, 双轴组合图]，按索引取后两个
test('chart 四类新图型：radar 径向网格与顶点 / polar-area 等角扇区 / combo 柱线混排 / 双轴右轴与轴名', async ({
  page,
}) => {
  await page.goto('/components/chart.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-chart')
  const r = await page.evaluate(() => {
    const svgOf = (el: Element) => el.shadowRoot!.querySelector('svg')!
    const radar = document.querySelector('oas-chart[type="radar"]')!
    const polar = document.querySelector('oas-chart[type="polar-area"]')!
    const bars = document.querySelectorAll('oas-chart[type="bar"]')
    const combo = bars[1]!
    const dual = bars[2]!
    return {
      radarRings: svgOf(radar).querySelectorAll('polygon.grid-ring').length,
      radarAxes: svgOf(radar).querySelectorAll('line.radar-axis').length,
      radarDots: svgOf(radar).querySelectorAll('circle.dot').length,
      radarLegendVisible: !radar.shadowRoot!.querySelector<HTMLElement>('[part="legend"]')!.hidden,
      polarSlices: svgOf(polar).querySelectorAll('.slice').length,
      polarRings: svgOf(polar).querySelectorAll('circle.grid-ring').length,
      comboBars: svgOf(combo).querySelectorAll('rect.bar').length,
      comboLines: svgOf(combo).querySelectorAll('.line-path').length,
      dualRightTicks: [...svgOf(dual).querySelectorAll('text.axis-text')].filter(
        (t) => t.getAttribute('text-anchor') === 'start',
      ).length,
      dualNames: [...svgOf(dual).querySelectorAll('text.axis-name')].map((t) => t.textContent),
    }
  })
  expect(r.radarRings, 'radar 4 层同心多边形网格').toBe(4)
  expect(r.radarAxes, 'radar 维度轴线 = 维度数（5）').toBe(5)
  expect(r.radarDots, 'radar 顶点 = 5 维 × 2 系列').toBe(10)
  expect(r.radarLegendVisible, 'radar 多系列图例复用').toBe(true)
  expect(r.polarSlices, 'polar-area 扇区 = 分类数（4）').toBe(4)
  expect(r.polarRings, 'polar-area 3 层同心参考圈').toBe(3)
  expect(r.comboBars, 'combo 柱系列 4 柱').toBe(4)
  expect(r.comboLines, 'combo 线系列 1 条折线').toBe(1)
  expect(r.dualRightTicks, '双轴右轴 5 个刻度（anchor=start 贴右缘）').toBe(5)
  expect(r.dualNames, '双轴轴名按 yAxis.name 渲染').toEqual(['销量', '增速'])
})

// RTL 不破：SVG 几何与书写方向正交，dir=rtl 下节点产出不变；
// 且 svg 内文字 direction 钉死 ltr——图表文字 anchor 全按几何方位给出，
// 若跟随宿主 direction:rtl，text-anchor start/end 视觉语义翻转（刻度压进绘图区、轴名裁出 viewBox）
test('chart 新图型 RTL：dir=rtl 下 radar/polar-area/combo 渲染产出与 LTR 一致，且文字方向保持 ltr', async ({
  page,
}) => {
  await page.goto('/components/chart.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-chart')
  const count = () =>
    page.evaluate(() => {
      const svgOf = (el: Element) => el.shadowRoot!.querySelector('svg')!
      return {
        radar: svgOf(document.querySelector('oas-chart[type="radar"]')!).children.length,
        polar: svgOf(document.querySelector('oas-chart[type="polar-area"]')!).children.length,
        combo: svgOf(document.querySelectorAll('oas-chart[type="bar"]')[1]!).children.length,
      }
    })
  const before = await count()
  await page.evaluate(() => {
    document.documentElement.setAttribute('dir', 'rtl')
  })
  expect(await count(), 'RTL 下三类图型 svg 子节点数不变').toEqual(before)
  const direction = await page.evaluate(() => {
    const svg = document.querySelector('oas-chart[type="line"]')!.shadowRoot!.querySelector('svg')!
    const text = svg.querySelector('text')
    return {
      svg: getComputedStyle(svg).direction,
      text: text ? getComputedStyle(text).direction : null,
    }
  })
  expect(direction.svg, 'chart svg direction 钉死 ltr（不随宿主翻转）').toBe('ltr')
  expect(direction.text, 'svg 内文字继承 ltr（text-anchor 几何语义不翻转）').toBe('ltr')
  await page.evaluate(() => {
    document.documentElement.removeAttribute('dir')
  })
})

// 缺陷回归（review 定向）：仅声明 options.yAxis 双项但无任何系列 yAxisIndex:1 绑定时，
// 不渲染未绑定右轴（无右刻度、无轴名、网格右缘单轴）——此前渲染 5 个 0 刻度的假轴。
test('chart 双轴：声明 yAxis 但无系列绑定时按单轴渲染（不渲染假右轴）', async ({ page }) => {
  await page.goto('/components/chart.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-chart')
  const r = await page.evaluate(() => {
    const el = document.createElement('oas-chart')
    el.setAttribute('type', 'bar')
    el.setAttribute('options', '{"yAxis":[{"name":"销量"},{"name":"增长率"}]}')
    el.setAttribute(
      'data',
      JSON.stringify({
        labels: ['a', 'b'],
        series: [
          { name: 'A', data: [50, 100] },
          { name: 'B', data: [20, 30] }, // 无 yAxisIndex 绑定
        ],
      }),
    )
    document.body.appendChild(el)
    const svg = el.shadowRoot!.querySelector('svg')!
    const res = {
      rightTicks: [...svg.querySelectorAll('text.axis-text')].filter((t) => t.getAttribute('text-anchor') === 'start')
        .length,
      axisNames: svg.querySelectorAll('text.axis-name').length,
      gridEdge: [...svg.querySelectorAll('line.axis-line')].map((l) => l.getAttribute('x2')),
    }
    el.remove()
    return res
  })
  expect(r.rightTicks, '无绑定系列：无右轴刻度').toBe(0)
  expect(r.axisNames, '无绑定系列：不渲染轴名（含声明的 name）').toBe(0)
  expect(
    r.gridEdge.every((x) => x === '508'),
    '网格右缘走单轴 padR（508），非双轴 478',
  ).toBe(true)
})

// 缺陷回归（happy-dom 测不了文字布局，用真实 getBBox）：
// ① radar 顶轴维度名与最大刻度值同处顶点，此前两者文字框相交（重叠区约 7×6px）；
// ② combo 文档承诺层序固定 bar→area→line，但 overlay 曾按声明顺序渲染——线先声明会被面积层盖住。
test('chart radar 顶点标签不压刻度值；combo 层序恒为 bar→area→line（与声明顺序无关）', async ({ page }) => {
  await page.goto('/components/chart.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-chart')
  const r = await page.evaluate(() => {
    const radar = document.querySelector('oas-chart[type="radar"]')!
    const svg = radar.shadowRoot!.querySelector('svg')!
    const bb = (t: Element) => {
      const b = (t as SVGGraphicsElement).getBBox()
      return { x: b.x, y: b.y, w: b.width, h: b.height }
    }
    const ticks = [...svg.querySelectorAll('text.axis-text')].map(bb)
    const dims = [...svg.querySelectorAll('text.axis-label')].map(bb)
    let collide = false
    for (const d of dims) {
      for (const t of ticks) {
        const ox = Math.min(d.x + d.w, t.x + t.w) - Math.max(d.x, t.x)
        const oy = Math.min(d.y + d.h, t.y + t.h) - Math.max(d.y, t.y)
        if (ox > 0 && oy > 0) collide = true
      }
    }

    // combo：line 先声明、area 后声明，DOM 层序仍须 area 在 line 之前
    const el = document.createElement('oas-chart')
    el.setAttribute('type', 'bar')
    el.setAttribute(
      'data',
      JSON.stringify({
        labels: ['a', 'b'],
        series: [
          { name: 'L', data: [5, 10], type: 'line' },
          { name: 'A', data: [20, 30], type: 'area' },
          { name: 'B', data: [50, 100] },
        ],
      }),
    )
    document.body.appendChild(el)
    const esvg = el.shadowRoot!.querySelector('svg')!
    const before = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
    const order = {
      barBeforeArea: before(esvg.querySelector('rect.bar')!, esvg.querySelector('.area-path')!),
      areaBeforeLine: before(esvg.querySelector('.area-path')!, esvg.querySelector('.line-path')!),
    }
    el.remove()
    return { radarCollide: collide, ...order }
  })
  expect(r.radarCollide, 'radar 维度名与刻度值文字框无重叠').toBe(false)
  expect(r.barBeforeArea, 'combo bar 层在 area 层之前').toBe(true)
  expect(r.areaBeforeLine, 'combo area 层在 line 层之前（线盖面）').toBe(true)
})

// 安全回归：options.colors 来自宿主，注入 SVG 前必须转义（此前直接拼进 style/stop-color，
// 恶意值可引号逃逸注入事件属性——hover 即执行——或额外 SVG 节点）。
test('chart options.colors 恶意值不逃逸属性：不注入事件属性/额外节点', async ({ page }) => {
  await page.goto('/components/chart.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-chart')
  const r = await page.evaluate(() => {
    const make = (type: string, options: string, data: string): Element => {
      const el = document.createElement('oas-chart')
      el.setAttribute('type', type)
      el.setAttribute('options', options)
      el.setAttribute('data', data)
      document.body.appendChild(el)
      return el
    }
    const evt = make(
      'line',
      JSON.stringify({ colors: ['red" onmouseover="globalThis.__pwned=1'] }),
      JSON.stringify([{ label: 'a', value: 1 }]),
    )
    const lineEvt = [...evt.shadowRoot!.querySelectorAll('path')].some((p) => p.hasAttribute('onmouseover'))
    evt.remove()

    const node = make(
      'polar-area',
      JSON.stringify({ colors: ['blue"><circle r="999"'] }),
      JSON.stringify({ labels: ['a'], series: [{ name: 'S', data: [5] }] }),
    )
    const injectedNode = [...node.shadowRoot!.querySelectorAll('circle')].some((c) => c.getAttribute('r') === '999')
    node.remove()

    const stop = make(
      'area',
      JSON.stringify({ gradient: true, colors: ['red"/>"><rect width="999"'] }),
      JSON.stringify({ labels: ['a'], series: [{ name: 'S', data: [1] }] }),
    )
    const injectedRect = [...stop.shadowRoot!.querySelectorAll('rect')].some((x) => x.getAttribute('width') === '999')
    stop.remove()

    return { lineEvt, injectedNode, injectedRect }
  })
  expect(r.lineEvt, 'style 不得被引号逃逸注入事件属性').toBe(false)
  expect(r.injectedNode, '颜色值不得闭合属性注入额外节点').toBe(false)
  expect(r.injectedRect, 'gradient stop-color 不得被逃逸注入节点').toBe(false)
})

// 密集分类：缺省水平抽稀；xLabelRotate 斜排/竖排并用真实布局（getBoundingClientRect）证明不叠字。
test('chart 密集 x 轴标签：缺省抽稀、xLabelRotate 旋转后真实包围盒仍无重叠且不越出绘图卡片', async ({ page }) => {
  await page.goto('/components/chart.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-chart')
  const r = await page.evaluate(() => {
    const labels = Array.from({ length: 36 }, (_, i) => `09-${String(i + 1).padStart(2, '0')}`)
    const data = JSON.stringify({ labels, series: [{ name: 'S', data: labels.map((_, i) => i) }] })
    const measure = (options: string) => {
      const el = document.createElement('oas-chart')
      el.setAttribute('type', 'line')
      el.setAttribute('options', options)
      el.setAttribute('data', data)
      document.body.appendChild(el)
      const svg = el.shadowRoot!.querySelector('svg')!
      const texts = [...svg.querySelectorAll('text.axis-label')] as SVGTextElement[]
      const rects = texts.map((t) => t.getBoundingClientRect())
      // 相邻标签的真实屏幕矩形是否相交（旋转后为斜/竖包围盒）
      let overlaps = 0
      for (let i = 1; i < rects.length; i++) {
        const a = rects[i - 1]!
        const b = rects[i]!
        if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5)
          overlaps++
      }
      const svgBox = svg.getBoundingClientRect()
      const glyphBox = [
        Math.min(...texts.map((t) => t.getBoundingClientRect().left)),
        Math.max(...texts.map((t) => t.getBoundingClientRect().right)),
      ]
      const rotated = texts.filter((t) => (t.getAttribute('transform') ?? '').startsWith('rotate(')).length
      const info = { rendered: texts.length, overlaps, rotated, firstSlot: texts.length > 0 }
      el.remove()
      return { ...info, svgLeft: svgBox.left, svgRight: svgBox.right, glyphBox }
    }
    return { flat: measure('{}'), rot45: measure('{"xLabelRotate":45}'), rot90: measure('{"xLabelRotate":90}') }
  })

  expect(r.flat.rendered, '缺省抽稀（36 → 少量）').toBeLessThan(36)
  expect(r.flat.overlaps, '缺省水平标签不重叠').toBe(0)
  expect(r.flat.rotated, '缺省不旋转').toBe(0)
  expect(r.rot45.rotated, '45° 全部标签带 rotate 变换').toBe(r.rot45.rendered)
  expect(r.rot90.rotated, '90° 全部标签带 rotate 变换').toBe(r.rot90.rendered)
  expect(r.rot45.overlaps, '45° 斜排不叠字').toBe(0)
  expect(r.rot90.overlaps, '90° 竖排不叠字').toBe(0)
  expect(r.rot90.rendered, '90° 竖排能容纳更多标签（逐日可读优于缺省）').toBeGreaterThan(r.flat.rendered)
  // 旋转后文字不得越出图表卡片（svg 左右界）
  for (const [name, m] of Object.entries(r)) {
    expect(m.glyphBox[0]!, `${name} 左不越界`).toBeGreaterThanOrEqual(m.svgLeft - 2)
    expect(m.glyphBox[1]!, `${name} 右不越界`).toBeLessThanOrEqual(m.svgRight + 2)
  }
})

// 柱状/组合/堆叠走 middle 锚点：端点只在真正越出 viewBox 时内对齐；混合宽度长标签必须仍参与渲染
test('chart 柱状图与混合宽度标签：真实包围盒不叠字、不越界、不过度抽稀、长标签不丢', async ({ page }) => {
  await page.goto('/components/chart.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-chart')
  const r = await page.evaluate(() => {
    const measure = (type: string, labels: string[]) => {
      const data = JSON.stringify({ labels, series: [{ name: 'S', data: labels.map((_, i) => i) }] })
      const el = document.createElement('oas-chart')
      el.setAttribute('type', type)
      el.setAttribute('data', data)
      document.body.appendChild(el)
      const svg = el.shadowRoot!.querySelector('svg')!
      const texts = [...svg.querySelectorAll('text.axis-label')] as SVGTextElement[]
      const rects = texts.map((t) => t.getBoundingClientRect())
      let overlaps = 0
      for (let i = 1; i < rects.length; i++) {
        const a = rects[i - 1]!
        const b = rects[i]!
        if (a.left < b.right - 0.5 && b.left < a.right - 0.5) overlaps++
      }
      const svgBox = svg.getBoundingClientRect()
      const bars = [...svg.querySelectorAll('rect.bar')].map(
        (b) => Number(b.getAttribute('x')) + Number(b.getAttribute('width')) / 2,
      )
      let maxCenterDelta = 0
      let matched = 0
      for (const t of texts) {
        const m = /^09-(\d+)$/.exec(t.textContent ?? '')
        if (!m) continue
        const center = bars[Number(m[1]) - 1]
        if (center != null) {
          matched++
          maxCenterDelta = Math.max(maxCenterDelta, Math.abs(Number(t.getAttribute('x')) - center))
        }
      }
      const out = {
        rendered: texts.length,
        overlaps,
        matched,
        hasLong: texts.some((t) => t.textContent === 'September 2026'),
        maxCenterDelta,
        firstStyle: texts[0]?.getAttribute('style') ?? '',
        leftInside: Math.min(...rects.map((x) => x.left)) >= svgBox.left - 2,
        rightInside: Math.max(...rects.map((x) => x.right)) <= svgBox.right + 2,
      }
      el.remove()
      return out
    }
    const barLabels = Array.from({ length: 20 }, (_, i) => `09-${String(i + 1).padStart(2, '0')}`)
    const barWide = Array.from({ length: 20 }, () => 'MMMM')
    const mixed = Array.from({ length: 36 }, (_, i) => String(i + 1))
    mixed[0] = 'September 2026'
    return { bar: measure('bar', barLabels), barWide: measure('bar', barWide), mixed: measure('line', mixed) }
  })

  expect(r.bar.rendered, '柱状图仍按宽度抽稀').toBeLessThan(20)
  expect(r.bar.rendered, '柱状图不因端点避让被过度剔除').toBeGreaterThanOrEqual(5)
  expect(r.bar.matched, '单系列柱标签与柱一一匹配（该断言只适用于单系列）').toBeGreaterThanOrEqual(5)
  expect(r.bar.overlaps, '柱状图标签不叠字').toBe(0)
  expect(r.bar.firstStyle, '未越出 viewBox 的柱标签保持居中（不压到相邻柱）').toBe('')
  expect(r.bar.maxCenterDelta, '柱标签 x 与对应柱中心对齐（防止被推离柱）').toBeLessThanOrEqual(1)
  expect(r.bar.leftInside, '柱状图首标签不越出绘图卡片').toBe(true)
  expect(r.bar.rightInside, '柱状图末标签不越出绘图卡片').toBe(true)
  expect(r.barWide.rendered, '宽字形标签不能被全部抽掉（否则空集断言恒真）').toBe(7)
  expect(r.barWide.overlaps, '宽拉丁字形（MMMM）不因估算偏低叠字').toBe(0)
  expect(r.barWide.leftInside && r.barWide.rightInside, '宽字形标签不越出绘图卡片').toBe(true)
  expect(r.mixed.hasLong, '首端长标签必须渲染（不能被静默丢掉）').toBe(true)
  expect(r.mixed.overlaps, '混合宽度不叠字').toBe(0)
  expect(r.mixed.rendered, '混合宽度不因长标签全部消失').toBeGreaterThanOrEqual(5)
})

// Task 8A：小数 / 科学计数刻度的真实文字包围盒不得越出 viewBox（左轴、右轴、radar 三处留白），
// 且 dark / RTL 下刻度几何不变（颜色 token 与方向不参与坐标计算）。
test('chart 小数/科学计数刻度：真实 getBBox 不越出 viewBox（左轴/右轴/radar），dark/RTL 零告警', async ({ page }) => {
  const consoleNoise: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') consoleNoise.push(`${m.type()}: ${m.text()}`)
  })
  page.on('pageerror', (e) => consoleNoise.push(`pageerror: ${e.message}`))

  await page.goto('/components/chart.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-chart')
  const r = await page.evaluate(async () => {
    await document.fonts.ready
    const cases = [
      {
        name: 'decimal',
        type: 'line',
        data: JSON.stringify([
          { label: 'a', value: 0.0025 },
          { label: 'b', value: 0.01 },
        ]),
      },
      {
        name: 'scientific',
        type: 'line',
        data: JSON.stringify([
          { label: 'a', value: 2.5e8 },
          { label: 'b', value: 1e9 },
        ]),
      },
      {
        name: 'tiny',
        type: 'line',
        data: JSON.stringify([
          { label: 'a', value: 1e-5 },
          { label: 'b', value: 4e-5 },
        ]),
      },
      {
        name: 'dual',
        type: 'bar',
        options: '{"yAxis":[{"name":"L"},{"name":"R"}]}',
        data: JSON.stringify({
          labels: ['a'],
          series: [
            { name: 'A', data: [0.2] },
            { name: 'B', data: [0.01], yAxisIndex: 1 },
          ],
        }),
      },
      {
        name: 'radar',
        type: 'radar',
        options: '{"max":0.01}',
        data: JSON.stringify({ labels: ['甲', '乙', '丙'], series: [{ name: 'S', data: [0.005, 0.008, 0.003] }] }),
      },
    ] as const

    const measure = (c: (typeof cases)[number]) => {
      const el = document.createElement('oas-chart')
      el.setAttribute('type', c.type)
      if ('options' in c) el.setAttribute('options', c.options)
      el.setAttribute('data', c.data)
      document.body.appendChild(el)
      const svg = el.shadowRoot!.querySelector('svg')!
      const texts = [...svg.querySelectorAll('text.axis-text')] as SVGTextElement[]
      const boxes = texts.map((t) => {
        const b = t.getBBox()
        return { text: t.textContent ?? '', x: b.x, y: b.y, w: b.width, h: b.height }
      })
      const outside = boxes
        .filter((b) => b.x < -0.5 || b.x + b.w > 520.5 || b.y < -0.5 || b.y + b.h > 280.5)
        .map((b) => `${b.text}@${b.x.toFixed(1)},${b.y.toFixed(1)}+${b.w.toFixed(1)}x${b.h.toFixed(1)}`)
      el.remove()
      return {
        name: c.name,
        labels: boxes.map((b) => b.text),
        left: texts.filter((t) => t.getAttribute('text-anchor') === 'end').map((t) => t.textContent ?? ''),
        right: texts.filter((t) => t.getAttribute('text-anchor') === 'start').map((t) => t.textContent ?? ''),
        boxes: boxes.map((b) => `${b.text}|${b.x.toFixed(2)}|${b.y.toFixed(2)}`),
        outside,
      }
    }

    const light = cases.map(measure)
    document.documentElement.classList.add('dark')
    const dark = cases.map(measure)
    document.documentElement.classList.remove('dark')
    document.documentElement.setAttribute('dir', 'rtl')
    const rtl = cases.map(measure)
    document.documentElement.removeAttribute('dir')
    return { light, dark, rtl }
  })

  expect(
    r.light.map((m) => m.outside),
    '五类刻度文字包围盒全部在 520×280 viewBox 内',
  ).toEqual([[], [], [], [], []])
  const measureOf = (name: string) => r.light.find((m) => m.name === name)!
  expect(measureOf('decimal').left, '小数刻度 0.0025 档').toEqual(['0', '0.0025', '0.005', '0.0075', '0.01'])
  expect(measureOf('scientific').left, '大步长科学计数（≥1e6 档）').toEqual(['0', '2.5E8', '5E8', '7.5E8', '1E9'])
  expect(measureOf('tiny').left, '极小小步长科学计数（<1e-4 档）').toEqual(['0', '1E-5', '2E-5', '3E-5', '4E-5'])
  expect(measureOf('dual').left, '双轴左轴小数刻度').toEqual(['0', '0.05', '0.1', '0.15', '0.2'])
  expect(measureOf('dual').right, '双轴右轴小数刻度').toEqual(['0', '0.0025', '0.005', '0.0075', '0.01'])
  // radar 刻度沿顶轴标注（x = cx + 5，anchor=start），故落在 right 分组
  expect(measureOf('radar').right, 'radar 小数刻度').toEqual(['0.0025', '0.005', '0.0075', '0.01'])
  expect(
    r.dark.map((m) => m.boxes),
    'dark 主题下刻度几何与 light 相同',
  ).toEqual(r.light.map((m) => m.boxes))
  expect(
    r.rtl.map((m) => m.boxes),
    'dir=rtl 下刻度几何与 light 相同（图表坐标与书写方向正交）',
  ).toEqual(r.light.map((m) => m.boxes))
  expect(consoleNoise, '刻度渲染零 console 告警/错误').toEqual([])
})

// 回归：provider 可注入未校验 locale（下划线原始值 zh_CN / 自定义名 / 非 ASCII），
// 直传 Intl.NumberFormat 会抛 RangeError；此前异常从 Chart.update 冒出导致整图空白。
// 现生效 locale 走统一解析链（shared/element-locale：zh_CN 归一为 zh-CN 后生效；自定义名
// / 非 ASCII 安全回落），formatTick 另有第二道防线。真实浏览器下必须仍渲染刻度且零 pageerror。
test('chart 未校验 provider locale（下划线原始值 / 自定义名 / 非 ASCII）：仍渲染刻度且零 pageerror', async ({
  page,
}) => {
  const pageErrors: string[] = []
  page.on('pageerror', (e) => pageErrors.push(e.message))
  await page.goto('/components/chart.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-chart')
  const r = await page.evaluate(() => {
    const make = (locale: string) => {
      const provider = document.createElement('oas-config-provider')
      provider.setAttribute('locale', locale)
      document.body.appendChild(provider)
      const el = document.createElement('oas-chart')
      el.setAttribute('type', 'bar')
      el.setAttribute('data', JSON.stringify([{ label: 'a', value: 0.2 }]))
      provider.appendChild(el)
      const svg = el.shadowRoot!.querySelector('svg')!
      const labels = [...svg.querySelectorAll('text.axis-text')].map((t) => t.textContent ?? '')
      const bars = svg.querySelectorAll('rect.bar').length
      provider.remove()
      return { labels, bars }
    }
    return { zhCn: make('zh_CN'), custom: make('custom-locale'), nonAscii: make('中文-locale') }
  })
  for (const [name, chart] of Object.entries(r)) {
    expect(chart.bars, `${name} 仍渲染柱体`).toBe(1)
    expect(chart.labels, `${name} 仍有 5 个刻度`).toHaveLength(5)
    expect(
      chart.labels.some((l) => /0[.,]05/.test(l)),
      `${name} 刻度回落/归一后仍可读：${chart.labels.join('|')}`,
    ).toBe(true)
  }
  expect(pageErrors, '未校验 locale 不冒泡为 pageerror').toEqual([])
})

// RTL 回归：抽稀（步长/落点）、柱组居中、xLabelRotate 旋转三处都必须是纯几何，不随宿主书写方向变化；
// svg direction 钉死 ltr 后 text-anchor start/end 语义不翻转（旋转标签的 start 锚点在 RTL 下不得变成 end）。
test('chart 密集标签/旋转/柱组居中：dir=rtl 与 ltr 逐项几何相同，锚点与文字方向不翻转', async ({ page }) => {
  await page.goto('/components/chart.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-chart')
  const r = await page.evaluate(() => {
    const labels = Array.from({ length: 36 }, (_, i) => `09-${String(i + 1).padStart(2, '0')}`)
    const data = JSON.stringify({ labels, series: [{ name: 'S', data: labels.map((_, i) => i) }] })
    const snap = (rtl: boolean, options: string, type = 'line') => {
      const el = document.createElement('oas-chart')
      if (rtl) el.setAttribute('dir', 'rtl')
      el.setAttribute('type', type)
      el.setAttribute('options', options)
      el.setAttribute('data', data)
      document.body.appendChild(el)
      const svg = el.shadowRoot!.querySelector('svg')!
      const texts = [...svg.querySelectorAll('text.axis-label')] as SVGTextElement[]
      const out = {
        labels: texts.map((t) => `${t.getAttribute('x')}|${t.getAttribute('y')}|${t.getAttribute('transform') ?? ''}`),
        anchors: texts.map((t) => getComputedStyle(t).textAnchor),
        dirs: texts.map((t) => getComputedStyle(t).direction),
        bars: [...svg.querySelectorAll('rect.bar')].map((b) => `${b.getAttribute('x')}|${b.getAttribute('width')}`),
        grid: [...svg.querySelectorAll('line.axis-line')].map(
          (l) => `${l.getAttribute('x1')},${l.getAttribute('y1')},${l.getAttribute('x2')},${l.getAttribute('y2')}`,
        ),
      }
      el.remove()
      return out
    }
    return {
      thinLtr: snap(false, '{}'),
      thinRtl: snap(true, '{}'),
      rotLtr: snap(false, '{"xLabelRotate":90}'),
      rotRtl: snap(true, '{"xLabelRotate":90}'),
      barLtr: snap(false, '{}', 'bar'),
      barRtl: snap(true, '{}', 'bar'),
    }
  })

  expect(r.thinRtl.labels, 'RTL 抽稀标签落点与 LTR 相同').toEqual(r.thinLtr.labels)
  expect(r.thinRtl.grid, 'RTL 网格与 LTR 相同').toEqual(r.thinLtr.grid)
  expect(r.rotRtl.labels, 'RTL 竖排标签几何（含 rotate 变换）与 LTR 相同').toEqual(r.rotLtr.labels)
  expect(r.barRtl.bars, 'RTL 柱组居中与 LTR 相同').toEqual(r.barLtr.bars)
  expect(r.rotRtl.labels.length, 'RTL 下旋转标签数量与 LTR 相同（抽稀步长不受书写方向影响）').toBe(
    r.rotLtr.labels.length,
  )
  expect(new Set(r.rotRtl.dirs), 'svg 内文字方向恒 ltr').toEqual(new Set(['ltr']))
  expect(new Set(r.rotRtl.anchors), '旋转标签锚点恒 start（RTL 下不翻成 end）').toEqual(new Set(['start']))
  expect(r.thinRtl.anchors, '水平标签锚点分配逐项与 LTR 一致（RTL 不翻转）').toEqual(r.thinLtr.anchors)
  // 端点只在越出 viewBox 时内对齐：末标签 end；首标签未越界保持 middle
  expect(r.thinLtr.anchors[0], '首标签未越出 viewBox → middle').toBe('middle')
  expect(r.thinLtr.anchors[r.thinLtr.anchors.length - 1], '末标签越出 viewBox → end').toBe('end')
  expect(new Set(r.thinLtr.anchors), '水平标签锚点仅 middle/end').toEqual(new Set(['middle', 'end']))
})

// 横向条形图（horizontal-bar）：数值轴在底部（竖网格线 + 刻度文字在轴下方）、分类标签贴左缘右对齐、
// 条从绘图区左缘向右按值增长。happy-dom 无排版，此处用真实 getBBox 核对分类标签是否越界/压进绘图区；
// dark / RTL 下几何必须与 light 相同（颜色 token 与书写方向都不参与坐标计算）。
test('chart 横向条形图：真实 getBBox 分类标签贴左缘不越界、网格竖向、条向右增长，dark/RTL 零告警', async ({ page }) => {
  const consoleNoise: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') consoleNoise.push(`${m.type()}: ${m.text()}`)
  })
  page.on('pageerror', (e) => consoleNoise.push(`pageerror: ${e.message}`))

  await page.goto('/components/chart.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-chart')

  const r = await page.evaluate(async () => {
    await document.fonts.ready
    const labels = ['北京', '上海', '广州', '深圳', '杭州']
    const data = JSON.stringify(labels.map((label, i) => ({ label, value: (i + 1) * 20 })))

    const measure = () => {
      const el = document.createElement('oas-chart')
      el.setAttribute('type', 'horizontal-bar')
      el.setAttribute('data', data)
      document.body.appendChild(el)
      const svg = el.shadowRoot!.querySelector('svg')!
      const bars = [...svg.querySelectorAll('rect.bar')] as SVGRectElement[]
      const lines = [...svg.querySelectorAll('line.axis-line')] as SVGLineElement[]
      const cats = [...svg.querySelectorAll('.category-label')] as SVGTextElement[]
      const ticks = [...svg.querySelectorAll('text.axis-text')] as SVGTextElement[]
      const firstGridX = Number(lines[0]!.getAttribute('x1'))
      const axisY = Number(lines[0]!.getAttribute('y2'))
      const boxOf = (t: SVGTextElement) => {
        const b = t.getBBox()
        return { x: b.x, y: b.y, w: b.width, h: b.height }
      }
      const out = {
        barCount: bars.length,
        barXs: bars.map((b) => Number(b.getAttribute('x'))),
        widths: bars.map((b) => Number(b.getAttribute('width'))),
        verticalLines: lines.every((l) => l.getAttribute('x1') === l.getAttribute('x2')),
        tickAnchors: ticks.map((t) => getComputedStyle(t).textAnchor),
        ticksBelowAxis: ticks.every((t) => boxOf(t).y >= axisY),
        catAnchors: cats.map((c) => getComputedStyle(c).textAnchor),
        catLabels: cats.map((c) => c.textContent ?? ''),
        catRight: Math.max(...cats.map((c) => boxOf(c).x + boxOf(c).w)),
        catLeft: Math.min(...cats.map((c) => boxOf(c).x)),
        firstGridX,
        barLeft: Number(bars[0]!.getAttribute('x')),
        boxes: [...cats, ...ticks].map((t) => {
          const b = boxOf(t)
          return `${t.textContent}|${b.x.toFixed(2)}|${b.y.toFixed(2)}|${b.w.toFixed(2)}`
        }),
        outside: [...cats, ...ticks]
          .filter((t) => {
            const b = boxOf(t)
            return b.x < -0.5 || b.x + b.w > 520.5 || b.y < -0.5 || b.y + b.h > 280.5
          })
          .map((t) => t.textContent ?? ''),
      }
      el.remove()
      return out
    }

    const light = measure()
    document.documentElement.classList.add('dark')
    const dark = measure()
    document.documentElement.classList.remove('dark')
    document.documentElement.setAttribute('dir', 'rtl')
    const rtl = measure()
    document.documentElement.removeAttribute('dir')
    return { light, dark, rtl }
  })

  expect(r.light.barCount, '横向条数量 = 分类标签数（一标签一条）').toBe(r.light.catLabels.length)
  expect(new Set(r.light.barXs).size, '所有条共享绘图区左缘起点（向右增长）').toBe(1)
  expect(r.light.barLeft, '条起点 = 首条竖网格线（绘图区左缘）').toBeCloseTo(r.light.firstGridX, 0)
  expect(r.light.widths[1]! / r.light.widths[0]!, '条宽按值线性（40 : 20 = 2）').toBeCloseTo(2, 1)
  expect(r.light.verticalLines, '网格线为竖向（数值轴在底部）').toBe(true)
  expect(r.light.ticksBelowAxis, '底部刻度文字整体落在轴基线下方（未被裁切）').toBe(true)
  expect(new Set(r.light.tickAnchors), '底部刻度文字居中于网格线').toEqual(new Set(['middle']))
  expect(new Set(r.light.catAnchors), '分类标签右对齐（贴绘图区左缘）').toEqual(new Set(['end']))
  expect(r.light.catLabels, '分类标签逐项渲染').toEqual(['北京', '上海', '广州', '深圳', '杭州'])
  expect(r.light.catRight, '分类标签右缘不压进绘图区').toBeLessThanOrEqual(r.light.firstGridX - 0.5)
  expect(r.light.catLeft, '分类标签不越出 viewBox 左界').toBeGreaterThanOrEqual(-0.5)
  expect(r.light.outside, '分类标签与刻度文字包围盒全部在 520×280 viewBox 内').toEqual([])
  expect(r.dark.boxes, 'dark 主题下几何与 light 相同').toEqual(r.light.boxes)
  expect(r.rtl.boxes, 'dir=rtl 下几何与 light 相同（RTL 不镜像）').toEqual(r.light.boxes)
  expect(consoleNoise, '横向条渲染零 console 告警/错误').toEqual([])
})

// opt-in 自定义浮层：默认零浮层节点；开启后真实 hover 可见、tooltipFormatter 文案生效、
// pointerout 隐藏；oas-chart-tooltip 被 preventDefault 接管时不显示内置浮层（宿主自行呈现）。
test('chart tooltip（opt-in）：默认零浮层节点；真实 hover 可见与 formatter 文案；preventDefault 接管抑制默认浮层', async ({
  page,
}) => {
  await page.goto('/components/chart.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-chart')

  const presence = await page.evaluate(() => {
    const plain = document.querySelector('oas-chart[type="line"]')!
    const demo = document.getElementById('chart-tip-format')
    const takeover = document.getElementById('chart-tip-takeover')
    return {
      plainHasOverlay: !!plain.shadowRoot!.querySelector('[part="tooltip"]'),
      hasDemo: !!demo,
      demoOverlay: !!demo?.shadowRoot?.querySelector('[part="tooltip"]'),
      takeoverOverlay: !!takeover?.shadowRoot?.querySelector('[part="tooltip"]'),
    }
  })
  expect(presence.plainHasOverlay, '默认（tooltip 未开启）shadow 内零浮层节点').toBe(false)
  expect(presence.hasDemo, '文档页存在 tooltip demo 块').toBe(true)
  expect(presence.demoOverlay, 'options.tooltip 开启后建单例浮层').toBe(true)
  expect(presence.takeoverOverlay, '接管 demo 同样开启浮层（默认隐藏）').toBe(true)

  // 滚到 demo 中央后取柱体中心（分两步：先滚动，再量真实位置）
  await page.evaluate(() => {
    const bar = document.getElementById('chart-tip-format')!.shadowRoot!.querySelector('rect.bar') as SVGRectElement
    bar.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior })
  })
  await page.mouse.move(1, 1)
  const barPoint = await page.evaluate(() => {
    const r = (
      document.getElementById('chart-tip-format')!.shadowRoot!.querySelector('rect.bar') as SVGRectElement
    ).getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })
  await page.mouse.move(barPoint.x, barPoint.y)

  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const tip = document
            .getElementById('chart-tip-format')!
            .shadowRoot!.querySelector('[part="tooltip"]') as HTMLElement
          const r = tip.getBoundingClientRect()
          return { visible: tip.getAttribute('data-visible'), text: tip.textContent ?? '', w: r.width, h: r.height }
        }),
      { timeout: 5000 },
    )
    .toMatchObject({ visible: 'true' })

  const shown = await page.evaluate(() => {
    const tip = document
      .getElementById('chart-tip-format')!
      .shadowRoot!.querySelector('[part="tooltip"]') as HTMLElement
    const r = tip.getBoundingClientRect()
    // 用文本排版矩形做基准：浮层尺寸必须能容纳自身文本（DOM 现算，非校准常数）
    const range = document.createRange()
    range.selectNodeContents(tip)
    const tr = range.getBoundingClientRect()
    range.detach()
    return { text: tip.textContent ?? '', w: r.width, h: r.height, textW: tr.width, textH: tr.height }
  })
  expect(shown.w, '真实 hover 后浮层宽度容纳自身文本（不是 0×0 塌缩）').toBeGreaterThanOrEqual(shown.textW)
  expect(shown.h, '真实 hover 后浮层高度容纳自身文本').toBeGreaterThanOrEqual(shown.textH)
  expect(shown.text, 'tooltipFormatter（property 通道）文案生效').toContain('｜')
  expect(shown.text, 'formatter 自定义文案进浮层').toContain('万元')

  // 移开鼠标 → 浮层隐藏
  await page.mouse.move(1, 1)
  await expect
    .poll(
      () =>
        page.evaluate(() =>
          document
            .getElementById('chart-tip-format')!
            .shadowRoot!.querySelector('[part="tooltip"]')!
            .getAttribute('data-visible'),
        ),
      { timeout: 5000 },
    )
    .toBe('false')

  // 接管 demo：preventDefault → 内置浮层不显示，宿主文案回写
  await page.evaluate(() => {
    const bar = document.getElementById('chart-tip-takeover')!.shadowRoot!.querySelector('rect.bar') as SVGRectElement
    bar.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior })
  })
  const takeoverPoint = await page.evaluate(() => {
    const r = (
      document.getElementById('chart-tip-takeover')!.shadowRoot!.querySelector('rect.bar') as SVGRectElement
    ).getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })
  await page.mouse.move(takeoverPoint.x, takeoverPoint.y)
  await expect
    .poll(() => page.evaluate(() => document.getElementById('chart-tip-log')?.textContent ?? ''), { timeout: 5000 })
    .toContain('已接管')
  const takeover = await page.evaluate(() => ({
    visible: document
      .getElementById('chart-tip-takeover')!
      .shadowRoot!.querySelector('[part="tooltip"]')!
      .getAttribute('data-visible'),
    log: document.getElementById('chart-tip-log')?.textContent ?? '',
  }))
  expect(takeover.visible, 'preventDefault 接管后不显示内置浮层').toBe('false')
  expect(takeover.log, '接管读数非空（detail 有 label/value）').toMatch(/= \d+/)
})

// 回归：常驻数据标签 / gauge 仪表盘 / funnel 漏斗（文档页 demo 实测，桌面默认工程）
// 机制在单测锁定（几何坐标/抽稀/夹取），此处固化「文档页真实渲染产出」的回归面。

test('chart 常驻数据标签：label demo 渲染 data-label 文本节点，默认图表零标签（零漂移面）', async ({ page }) => {
  await page.goto('/components/chart.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-chart')
  const r = await page.evaluate(() => {
    const line = document.getElementById('chart-label-line')
    const lineLabels = line?.shadowRoot?.querySelectorAll('text.data-label')
    const plainLine = document.querySelector('oas-chart[type="line"]:not([id])')
    const plainLabels = plainLine?.shadowRoot?.querySelectorAll('text.data-label')
    return {
      demoExists: !!line,
      labelCount: lineLabels ? lineLabels.length : 0,
      firstText: lineLabels?.item(0)?.textContent ?? '',
      plainLabelCount: plainLabels ? plainLabels.length : 0,
      gaugeOrFunnelOnPlain: !!plainLine?.shadowRoot?.querySelector('.gauge-track, .funnel-layer'),
    }
  })
  expect(r.demoExists, '文档页存在 label 开关 demo').toBe(true)
  expect(r.labelCount, '折线 label 开启后渲染数据标签').toBe(5)
  expect(r.firstText, '标签文案为千分位数值').toBe('1,200')
  expect(r.plainLabelCount, '未开 label 的默认图表零标签节点').toBe(0)
  expect(r.gaugeOrFunnelOnPlain, '默认图表无 gauge/funnel 节点').toBe(false)
})

test('chart gauge 仪表盘：轨道/数值弧/指针/轴心/5 档刻度齐全，aria 拼接标题', async ({ page }) => {
  await page.goto('/components/chart.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-chart')
  const r = await page.evaluate(() => {
    const el = document.getElementById('chart-gauge')
    const svg = el?.shadowRoot?.querySelector('svg')
    const wrapper = el?.shadowRoot?.querySelector('[part="wrapper"]')
    const arc = svg?.querySelector('path.gauge-arc')
    return {
      track: svg?.querySelectorAll('path.gauge-track').length ?? 0,
      arc: arc ? 1 : 0,
      needle: svg?.querySelectorAll('polygon.gauge-needle').length ?? 0,
      hub: svg?.querySelectorAll('circle.gauge-hub').length ?? 0,
      ticks: svg?.querySelectorAll('line.gauge-tick').length ?? 0,
      tickTexts: svg
        ? [...svg.querySelectorAll('text.axis-text')].map((t) => t.textContent).filter((s) => s !== '达成率')
        : [],
      aria: wrapper?.getAttribute('aria-label') ?? '',
      valueText: svg?.querySelector('text.gauge-value')?.textContent ?? '',
      arcTitle: arc?.querySelector('title')?.textContent ?? '',
      datumAttrs: arc?.hasAttribute('data-chart-datum') === true,
    }
  })
  expect(r.track, '轨道弧存在').toBe(1)
  expect(r.arc, '数值弧存在').toBe(1)
  expect(r.needle, '指针存在').toBe(1)
  expect(r.hub, '轴心存在').toBe(1)
  expect(r.ticks, '4 等分 5 档刻度线').toBe(5)
  expect(r.tickTexts, '刻度值 0..100').toEqual(['0', '25', '50', '75', '100'])
  expect(r.aria, '缺省 aria 走 i18n 并拼接标题').toBe('仪表盘: 达成率')
  expect(r.valueText, '弧心数值千分位格式化').toBe('67.92')
  expect(r.arcTitle, '数值弧原生 title（标题: 值）').toBe('达成率: 67.92')
  expect(r.datumAttrs, 'options.tooltip 开启时弧带 datum 元数据').toBe(true)
})

test('chart gauge 指针形态 options.needle：pointer 首点为针尖在外，缺省摆锤首点为轴心', async ({ page }) => {
  await page.goto('/components/chart.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-chart')
  const r = await page.evaluate(() => {
    const make = (needle = 'pointer') => {
      const el = document.createElement('oas-chart')
      el.setAttribute('type', 'gauge')
      el.setAttribute('data', '[{"label":"达成率","value":67.92}]')
      if (needle) el.setAttribute('options', JSON.stringify({ needle }))
      document.body.appendChild(el)
      const pts = el.shadowRoot?.querySelector('polygon.gauge-needle')?.getAttribute('points') ?? ''
      el.remove()
      return (pts.split(' ')[0] ?? '0,0').split(',').map(Number)
    }
    return { pointer: make('pointer'), pendulum: make('') }
  })
  const [pointerX, pointerY] = r.pointer as [number, number]
  expect(pointerX, 'pointer 首点 x = 针尖（340.1，贴刻度带）').toBeCloseTo(340.1, 1)
  expect(pointerY, 'pointer 首点 y = 针尖（97.1）').toBeCloseTo(97.1, 1)
  expect(Math.hypot(pointerX - 260, pointerY - 224), '针尖距圆心 ≈ 150').toBeCloseTo(150, 0)
  expect(r.pendulum[0], '缺省摆锤首点 x = 轴心').toBe(260)
  expect(r.pendulum[1], '缺省摆锤首点 y = 轴心').toBe(224)
})

test('chart gauge 分块刻度带 options.segments：5 块替代连续轨道（块间 4° 间隙）', async ({ page }) => {
  await page.goto('/components/chart.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-chart')
  const r = await page.evaluate(() => {
    const el = document.createElement('oas-chart')
    el.setAttribute('type', 'gauge')
    el.setAttribute(
      'options',
      JSON.stringify({ segments: 5, bandColors: ['#e7f5ff', '#a5d8ff', '#748ffc', '#4dabf7', '#1971c2'] }),
    )
    el.setAttribute('data', '[{"label":"招聘进度","value":25}]')
    document.body.appendChild(el)
    const svg = el.shadowRoot?.querySelector('svg')
    const out = {
      bands: svg ? svg.querySelectorAll('path.gauge-band').length : 0,
      tracks: svg ? svg.querySelectorAll('path.gauge-track').length : 0,
      arc: svg ? svg.querySelectorAll('path.gauge-arc').length : 0,
      firstBandStyle: svg ? (svg.querySelectorAll('path.gauge-band')[0]?.getAttribute('style') ?? '') : '',
    }
    el.remove()
    return out
  })
  expect(r.bands, '5 块分带').toBe(5)
  expect(r.tracks, '连续轨道被分带替代').toBe(0)
  expect(r.arc, '数值弧仍连续覆盖').toBe(1)
  expect(r.firstBandStyle, '块 0 带量程色阶首色').toContain('#e7f5ff')
  const arcD = await page.evaluate(() => {
    const el = document.createElement('oas-chart')
    el.setAttribute('type', 'gauge')
    el.setAttribute('options', JSON.stringify({ segments: 5 }))
    el.setAttribute('data', '[{"label":"招聘进度","value":25}]')
    document.body.appendChild(el)
    const d = el.shadowRoot?.querySelector('path.gauge-arc')?.getAttribute('d') ?? ''
    const cls = el.shadowRoot?.querySelector('path.gauge-arc')?.getAttribute('class') ?? ''
    el.remove()
    return { d, cls }
  })
  expect(arcD.d.startsWith('M 92.4'), '分块模式数值弧起点随带区内缩（176°，非 92.0 贴死）').toBe(true)
  expect(arcD.cls, '分块模式数值弧带 banded 平头修饰类').toContain('banded')
})

test('chart funnel 漏斗：7 层梯形衔接、title 与 datum 元数据带首阶段转化率', async ({ page }) => {
  await page.goto('/components/chart.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-chart')
  const r = await page.evaluate(() => {
    const el = document.getElementById('chart-funnel')
    const svg = el?.shadowRoot?.querySelector('svg')
    const layers = svg ? [...svg.querySelectorAll('path.funnel-layer')] : []
    return {
      layers: layers.length,
      firstTitle: layers[0]?.querySelector('title')?.textContent ?? '',
      lastTitle: layers[layers.length - 1]?.querySelector('title')?.textContent ?? '',
      allDatum: layers.length > 0 && layers.every((p) => p.hasAttribute('data-chart-datum')),
      percents: layers.map((p) => p.getAttribute('data-tip-percent')),
      labels: svg?.querySelectorAll('text.data-label').length ?? 0,
    }
  })
  expect(r.layers, '7 级招聘漏斗渲染 7 层').toBe(7)
  expect(r.firstTitle, '首阶段 title（转化率 100%）').toBe('简历投递: 1200 (100%)')
  expect(r.lastTitle, '末阶段 title（相对首阶段 5%）').toBe('入职: 64 (5%)')
  expect(r.allDatum, '每层带 datum 元数据（hover 浮层可用）').toBe(true)
  expect(r.percents[0], '首阶段 percent = 100').toBe('100')
  expect(r.labels, '常驻标签逐阶段显示').toBe(7)
})

test('chart 饼图标签象限回归：动态创建 pie（label 开启），标签 y 与扇区中角 sin 符号一致（屏幕角非镜像）', async ({
  page,
}) => {
  await page.goto('/components/chart.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-chart')
  const r = await page.evaluate(() => {
    const el = document.createElement('oas-chart')
    el.setAttribute('type', 'pie')
    el.setAttribute('options', '{"label":true}')
    el.setAttribute('data', '[{"label":"a","value":40},{"label":"b","value":35},{"label":"c","value":25}]')
    document.body.appendChild(el)
    const svg = el.shadowRoot ? el.shadowRoot.querySelector('svg') : null
    const labels = svg ? [...svg.querySelectorAll('text.data-label')] : []
    const out = labels.map((t) => ({
      x: Number(t.getAttribute('x')),
      yText: Number(t.getAttribute('y')) - 4,
      anchor: t.getAttribute('text-anchor'),
    }))
    el.remove()
    return out
  })
  // 40/35/25 → mid 屏幕角 -18°（右上）/ 117°（左下）/ 225°（左上）；r+10 = 126 外推
  expect(r.length, '三个扇区标签').toBe(3)
  expect(r[0]!.yText, 'S1（-18°）在中线上方').toBeLessThan(140)
  expect(r[1]!.yText, 'S2（117°）在中线下方').toBeGreaterThan(140)
  expect(r[2]!.yText, 'S3（225°）在中线上方').toBeLessThan(140)
  expect(Math.abs(r[0]!.yText - 140 + 38.9), 'S1 外推半径差 < 1px').toBeLessThan(1)
  expect(Math.abs(r[1]!.yText - 140 - 112.3), 'S2 外推半径差 < 1px').toBeLessThan(1)
  expect(Math.abs(r[2]!.yText - 140 + 89.1), 'S3 外推半径差 < 1px').toBeLessThan(1)
  expect(r[0]!.anchor, 'S1 右半区 start').toBe('start')
  expect(r[1]!.anchor, 'S2 左半区 end').toBe('end')
  expect(r[2]!.anchor, 'S3 左半区 end').toBe('end')
})
