// 复核回归：icon——历史缺陷固化断言。

import { test, expect } from '@playwright/test'
import { up } from './helpers'

test('icon slot 内联 SVG：源 svg 不渲染（slot display:none）且表现属性随克隆保留', async ({ page }) => {
  // 曾现 bug1：宿主全局 reset（img/svg{display:block}）跨树压过 shadow 普通 ::slotted 规则，
  //           源 svg 黑色副本外露（duotone demo 一个图标渲染成两个）。修复：slot{display:none}。
  // 曾现 bug2：克隆只拷 viewBox，fill/stroke 丢失 → 描边 svg 变实心块/不可见；
  //           且组件 svg{fill:currentColor} 优先级高于 fill 表现属性。修复：属性全量复制 + 兜底改 :not([fill])。
  await page.goto('/components/icon.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-icon[duotone]')
  const r = await page.evaluate(() => {
    const duo = document.querySelector('oas-icon[duotone]')!
    const lightSvg = duo.querySelector(':scope > svg')!
    const duoRect = lightSvg.getBoundingClientRect()
    // slot 内联 SVG demo（描边 plus）：宿主 svg 应带 stroke/fill 属性且图形可见
    const slotIcon = [...document.querySelectorAll('oas-icon')].find(
      (el) => el.querySelector(':scope > svg')?.getAttribute('stroke') === 'currentColor',
    )!
    const hostSvg = slotIcon.shadowRoot!.querySelector('svg')!
    const hostBox = hostSvg.getBoundingClientRect()
    return {
      srcHidden: duoRect.width === 0 && duoRect.height === 0,
      hostHeight: Math.round(duo.getBoundingClientRect().height),
      strokeKept: hostSvg.getAttribute('stroke'),
      fillKept: hostSvg.getAttribute('fill'),
      rendered: hostBox.width > 0 && hostBox.height > 0,
    }
  })
  expect(r.srcHidden, '源 svg 不应渲染（黑色副本回归）').toBe(true)
  expect(r.hostHeight, '宿主高度应等于图标尺寸（32），不被源 svg 撑高').toBe(32)
  expect(r.strokeKept, 'stroke 表现属性应随克隆保留').toBe('currentColor')
  expect(r.fillKept, 'fill 表现属性应随克隆保留').toBe('none')
  expect(r.rendered).toBe(true)
})

test('icon 宿主 inline-flex：tag 内图标与文字中心线对齐（行高支撑偏心回归）', async ({ page }) => {
  // 曾现 bug：oas-icon 宿主默认 inline，内部 svg 被继承 line-height 撑出基线支撑，
  // 图标视觉中心比文字中心高 2px（tag icon 属性标签里肉眼可见不在一条线）。
  // 修复：:host display: inline-flex 收缩包裹 svg。锁定「svg 中心 == 文字中心」。
  await page.goto('/components/tag.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-tag[icon]')
  const r = await page.evaluate(() => {
    const tag = document.querySelector('oas-tag[icon]')!
    const root = tag.shadowRoot!
    const iconHost = root.querySelector('.icon oas-icon')!
    const svg = iconHost.shadowRoot!.querySelector('svg')!
    const content = root.querySelector('.content')!
    const cy = (el: Element) => {
      const b = el.getBoundingClientRect()
      return b.top + b.height / 2
    }
    return {
      diff: Math.abs(cy(svg) - cy(content)),
      hostDisplay: getComputedStyle(iconHost).display,
    }
  })
  expect(r.hostDisplay).toBe('flex') // flex 容器内块化后的计算值
  expect(r.diff, '图标与文字中心线偏差应 ≤1px').toBeLessThanOrEqual(1)
})

test('icon duotone：显式 data-layer 分层的透明度不被元素序 fallback 覆盖（真实 computed 断言）', async ({ page }) => {
  await page.goto('/components/icon.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-icon[duotone]')
  const r = await page.evaluate(() => {
    const icons = [...document.querySelectorAll('oas-icon[duotone]')]
    return icons.map((el) => {
      const svg = el.shadowRoot!.querySelector('svg')!
      const layers = [...svg.querySelectorAll('path')].map((pt) => ({
        layer: pt.getAttribute('data-layer'),
        opacity: getComputedStyle(pt).opacity,
      }))
      return { swap: svg.getAttribute('data-swap'), layers }
    })
  })
  // 非 swap 图标：primary=1 / secondary=0.4（demo SVG 绘制序 secondary 在前）
  const normal = r.find((x) => !x.swap)
  const normalPrimary = normal?.layers.find((l) => l.layer === 'primary')
  const normalSecondary = normal?.layers.find((l) => l.layer === 'secondary')
  expect(normalPrimary?.opacity, 'primary 层应为全实（opacity 1）').toBe('1')
  expect(normalSecondary?.opacity, 'secondary 层应为半透明（opacity 0.4）').toBe('0.4')
  // swap 图标：两层透明度互换（primary=0.4 / secondary=1）
  const swapped = r.find((x) => x.swap)
  const swapPrimary = swapped?.layers.find((l) => l.layer === 'primary')
  const swapSecondary = swapped?.layers.find((l) => l.layer === 'secondary')
  expect(swapPrimary?.opacity, 'swap 后 primary 层应为 0.4').toBe('0.4')
  expect(swapSecondary?.opacity, 'swap 后 secondary 层应为 1').toBe('1')
})

test('icon iconfont-url：项目脚本注入 + 别名前缀解析，内联渲染 symbol 内容（真实可见）', async ({ page }) => {
  await page.goto('/components/icon.html', { waitUntil: 'domcontentloaded' })
  // demo 在 onMounted 注册别名前缀并挂 iconfont-url，脚本加载完成后自动刷新使用方
  await page.waitForFunction(
    () => {
      const el = document.querySelector('oas-icon[data-iconfont-demo]')
      return !!el?.shadowRoot?.querySelector('path')
    },
    undefined,
    { timeout: 15000 },
  )
  const r = await page.evaluate(() => {
    const els = [...document.querySelectorAll('oas-icon[data-iconfont-demo]')] as HTMLElement[]
    els[0]!.scrollIntoView({ block: 'center' })
    return {
      // name="i-star" 经别名前缀 i- → icon- 找到 symbol#icon-star 并内联克隆
      paths: els.map((e) => e.shadowRoot!.querySelector('path')!.getAttribute('d') ?? ''),
      viewBoxes: els.map((e) => e.shadowRoot!.querySelector('svg')!.getAttribute('viewBox')),
      // shadow DOM 里 use#fragment 跨树不渲染，故断言内联路径的真实几何宽高 > 0
      bboxW: els.map((e) => {
        try {
          return e.shadowRoot!.querySelector('svg')!.getBBox().width
        } catch {
          return -1
        }
      }),
      // 脚本按 URL 去重：三个 demo 图标共享同一个 script
      scriptCount: document.querySelectorAll('script[data-oas-iconfont]').length,
    }
  })
  expect(r.paths[0]).toContain('M512 64')
  expect(r.paths[1]).toContain('M512 928')
  expect(r.paths[2]).toContain('M416 736')
  expect(r.viewBoxes).toEqual(['0 0 1024 1024', '0 0 1024 1024', '0 0 1024 1024'])
  expect(Math.min(...r.bboxW), '内联 symbol 应有真实几何（跨树 use 会渲染为 0 宽）').toBe(704)
  expect(r.scriptCount).toBe(1)
})

// —— 缺陷回归：menubar show-arrow 的 side-top 缺 align 定位分支，箭头错位 ——
// 曾现缺陷：show-arrow 只给 side-bottom 配了 align-start/center/end 的 left/right 定位，
// side-top 缺三档（只有通用 bottom/rotate 规则）——position:absolute 无 left/right 时停在
// 面板内容起始位（左缘附近），而面板右对齐触发器时箭头偏左、不指向触发器右端。
// 修复：side-top 补 align-start/center/end 三档（与 side-bottom 对称）。

// —— 内置图标增补回归：主题切换三件套 sun/moon/monitor ——
// 固化点：registry 三枚新名 → 运行时 → <oas-icon> 渲染全链路（svg 真实几何非空、name 回读），
// 以及文档站图标墙（从 iconNames 动态生成）自动纳入三枚新图标。
test('icon 内置主题三件套（sun/moon/monitor）：渲染 SVG 且图形几何非空、name 回读、图标墙纳入', async ({ page }) => {
  await page.goto('/components/icon.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-icon[name="check"]')
  // 图标墙由页面异步脚本（await import registry/ui 后）填充，显式等待首批单元渲染，避免快路径读到空墙
  await page.waitForSelector('#icon-wall .icon-name', { timeout: 15000 })
  // 动态挂载三枚 oas-icon（与宿主手写标签同一路径：name → lookupIcon → 内联 SVG）
  await page.evaluate(() => {
    const host = document.createElement('div')
    host.id = 'icon-trio-probe'
    host.style.cssText = 'display:flex;gap:8px'
    for (const name of ['sun', 'moon', 'monitor']) {
      const el = document.createElement('oas-icon')
      el.setAttribute('name', name)
      el.setAttribute('size', '24')
      host.appendChild(el)
    }
    document.body.appendChild(host)
  })
  await page.waitForFunction(() => {
    const host = document.querySelector('#icon-trio-probe')
    if (!host) return false
    return [...host.querySelectorAll('oas-icon')].every((el) => el.shadowRoot?.querySelector('svg path, svg circle'))
  })
  const r = await page.evaluate(() => {
    const trio = [...document.querySelectorAll('#icon-trio-probe oas-icon')] as HTMLElement[]
    return {
      items: trio.map((el) => {
        const svg = el.shadowRoot!.querySelector('svg')!
        const shape = svg.querySelector('path, circle')!
        const box = svg.getBBox()
        return {
          name: el.getAttribute('name'),
          dOrCx: shape.getAttribute('d') ?? shape.getAttribute('cx'),
          hasStroke: svg.innerHTML.includes('currentColor'),
          geoW: box.width,
          geoH: box.height,
        }
      }),
      // 图标墙由 iconNames 动态生成：三枚新名应出现在墙内
      wallNames: [...document.querySelectorAll('#icon-wall .icon-name')].map((n) => n.textContent),
      // moon 几何回归：月牙斜置 40°，对称轴由 y=8 绕 (8,8) 旋至方向 u=(cos40°, sin40°)；
      // 沿该倾斜对称轴（点 = (8,8) + t·u）采样 getPointAtLength 求交点投影 t，验证内弧内凹且斜置姿态正确
      moonCrossings: (() => {
        const moonIcon = trio.find((el) => el.getAttribute('name') === 'moon')!
        const path = moonIcon.shadowRoot!.querySelector('path') as SVGPathElement
        const len = path.getTotalLength()
        const rad = (40 * Math.PI) / 180
        const ux = Math.cos(rad)
        const uy = Math.sin(rad)
        const ts: number[] = []
        let prevT = 0
        let prevS = 0
        for (let i = 0; i <= 800; i++) {
          const p = path.getPointAtLength((len * i) / 800)
          const t = (p.x - 8) * ux + (p.y - 8) * uy
          const s = -(p.x - 8) * uy + (p.y - 8) * ux
          // 半开区间符号判定避免采样点恰落在倾斜轴上时相邻两段重复计数
          if (i > 0 && ((prevS < 0 && s >= 0) || (prevS > 0 && s <= 0)) && prevS !== s) {
            ts.push(prevT + ((t - prevT) * -prevS) / (s - prevS))
          }
          prevT = t
          prevS = s
        }
        return ts.sort((a, b) => a - b)
      })(),
    }
  })
  for (const item of r.items) {
    expect(item.name).toMatch(/^(sun|moon|monitor)$/)
    expect(item.dOrCx).toMatch(/\S/)
    expect(item.hasStroke, `${item.name} 应走 currentColor 描边`).toBe(true)
    // getBBox 返回 16×16 viewBox 用户坐标（不含描边）：sun 13.2×13.2、moon 斜置后约 12.4×12.7、monitor 12×11.3，
    // 既非空渲染/缩成一点，也不顶满整个画布
    expect(item.geoW).toBeGreaterThan(9)
    expect(item.geoW).toBeLessThan(15)
    expect(item.geoH).toBeGreaterThan(10)
    expect(item.geoH).toBeLessThan(15)
  }
  expect(r.items.map((i) => i.name)).toEqual(['sun', 'moon', 'monitor'])
  // 月牙沿 40° 倾斜对称轴恰两个交点：外缘 t≈-5.90、内凹缘 t≈-2.00，沿轴厚度 ≈3.9（与未斜置 y=8 中线同值，旋转保距）；
  // 圆环（过心 4 交点或直径厚度 12.8）、外凸透镜（厚度 >13）及未斜置/错角度（外/内缘投影偏离）均必红
  expect(r.moonCrossings.length).toBe(2)
  const [tOuter, tInner] = r.moonCrossings
  expect(tOuter!).toBeGreaterThan(-5.94)
  expect(tOuter!).toBeLessThan(-5.86)
  expect(tInner!).toBeGreaterThan(-2.04)
  expect(tInner!).toBeLessThan(-1.96)
  const moonThickness = tInner! - tOuter!
  expect(moonThickness).toBeGreaterThan(3)
  expect(moonThickness).toBeLessThan(4.5)
  for (const name of ['sun', 'moon', 'monitor']) {
    expect(r.wallNames, `图标墙应纳入 ${name}`).toContain(name)
  }
})

test('icon 异步注册多通道（自定义/library sprite/iconfont）全部真实渲染且真缺失空态兜底', async ({ page }) => {
  // 回归：onMounted 异步 import() 后才 registerIcon / registerIconLibrary / 补挂 iconfont-url 时，
  // 首帧 name 查不到内联表属正常晚注册（dev 下曾因此误报未解析告警）；渲染通道最终必须全部就位。
  // 真缺失 name 保持空态兜底，不影响已渲染图标。
  // 注：「未解析」提示为 dev-only（生产 preview 中 devWarn 静态剔除，不在此验 console 告警）——
  // 真缺失恰告警一次由 icon-hint.test.ts 假时钟单测 + dev 页面探针双重锁定。
  for (const url of ['/components/icon.html', '/en/components/icon.html']) {
    await page.goto(url, { waitUntil: 'domcontentloaded' })
    await expect
      .poll(
        async () =>
          page.evaluate(() => {
            const drawn = (el: Element | null) =>
              !!el?.shadowRoot?.querySelector('path, circle, rect, line, polyline, polygon, use')
            const wall = [...(document.querySelector('#icon-wall')?.querySelectorAll('oas-icon') ?? [])]
            const libIcon = document.querySelector('oas-icon[library="demo-weight"][name="demo-icon"]')
            const libDrawn =
              !!libIcon?.shadowRoot?.querySelector('path, circle, rect, use') &&
              !!libIcon.shadowRoot.querySelector('path')
            return {
              wallTotal: wall.length,
              wallDrawn: wall.filter(drawn).length,
              customDrawn: drawn(document.querySelector('oas-icon[name="custom-star"]')),
              spriteDrawn: drawn(document.querySelector('oas-icon[name="sprite-star"]')),
              iconfontDrawn: drawn(document.querySelector('oas-icon[data-iconfont-demo]')),
              libDrawn,
            }
          }),
        { timeout: 15000 },
      )
      .toMatchObject({
        customDrawn: true,
        spriteDrawn: true,
        iconfontDrawn: true,
        libDrawn: true,
      })

    const r = await page.evaluate(() => {
      const wall = [...document.querySelector('#icon-wall')!.querySelectorAll('oas-icon')]
      const drawn = (el: Element) => !!el.shadowRoot?.querySelector('path, circle, rect, line, polyline, polygon, use')
      const missing = document.createElement('oas-icon')
      missing.setAttribute('name', 'definitely-missing-xyz-e2e')
      document.body.appendChild(missing)
      const svg = missing.shadowRoot?.querySelector('svg') ?? null
      const res = {
        wallTotal: wall.length,
        wallDrawn: wall.filter(drawn).length,
        missingHasSvg: svg !== null,
        missingChildCount: svg ? svg.childElementCount : -1,
      }
      missing.remove()
      return res
    })
    expect(r.wallTotal).toBeGreaterThan(10)
    expect(r.wallDrawn).toBe(r.wallTotal)
    expect(r.missingHasSvg).toBe(true)
    expect(r.missingChildCount).toBe(0)
  }
})
