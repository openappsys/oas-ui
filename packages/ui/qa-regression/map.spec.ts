// 回归固化：map 数据地图——Chromium shadow root 内 viewBox 变换命中测试错位（引擎缺陷）的
// px 直出修复回归。真引擎里点击 / 悬停必须能解析到具体省份 path（含 0.9px 级的最小 bbox
// 省级区域），
// 且连续 / bins / 无数据三块 demo 的点击链路全部可用。
//
// 口径：真实命中（page.mouse 落 bbox 中心），不用 dispatchEvent 伪造 target——
// 本回归的价值就在「引擎把 target 解析成谁」。

import { test, expect, type Page } from '@playwright/test'
import { up } from './helpers'

const PAGE = '/components/map.html'

/** 等待某 demo 的省界渲染完成（fetch 数据注入 + path 生成） */
async function waitMapRendered(page: Page, id: string): Promise<void> {
  await page.waitForFunction(
    (mapId) => {
      const el = document.getElementById(mapId) as (HTMLElement & { shadowRoot: ShadowRoot }) | null
      if (!el?.shadowRoot) return false
      return el.shadowRoot.querySelectorAll('path.region').length > 0
    },
    id,
    { timeout: 20_000 },
  )
}

interface RegionRect {
  key: string
  x: number
  y: number
  width: number
  height: number
}

/** 收集某 demo 全部区域的 key 与视口 bbox（key 从子 <title> 文本提取） */
async function collectRegions(page: Page, id: string): Promise<RegionRect[]> {
  return page.evaluate((mapId) => {
    const el = document.getElementById(mapId) as HTMLElement & { shadowRoot: ShadowRoot }
    const out: RegionRect[] = []
    for (const path of Array.from(el.shadowRoot.querySelectorAll<SVGPathElement>('path.region'))) {
      const raw = path.querySelector('title')?.textContent ?? ''
      // title 形如「四川省 36」（区域名 + 数值或无数据文案）：
      // 先剥无数据文案（中英页），再取首段即区域名（区划数据 name 无空格）
      const key = (
        raw
          .replace(/(暂无数据|No data)/g, '')
          .trim()
          .split(' ')[0] ?? ''
      ).trim()
      const r = path.getBoundingClientRect()
      out.push({ key, x: r.x, y: r.y, width: r.width, height: r.height })
    }
    return out
  }, id)
}

/** 真实点击某 demo 的指定区域（bbox 中心），返回 oas-region-click detail */
async function clickRegion(page: Page, id: string, key: string): Promise<Record<string, unknown> | null> {
  await page.evaluate((mapId: string) => {
    const el = document.getElementById(mapId) as HTMLElement & { shadowRoot: ShadowRoot }
    const w = window as unknown as Record<string, unknown[]>
    w.__mapClicks = w.__mapClicks ?? []
    const holder = w.__mapClicks as Array<{ id: string; detail: Record<string, unknown> }>
    el.addEventListener('oas-region-click', (e) => {
      const d = (e as CustomEvent).detail as Record<string, unknown>
      holder.push({ id: mapId, detail: { key: d.key, value: d.value } })
    })
    // 滚动进视口，保证 bbox 中心在视口内（page.mouse 只能点视口坐标）
    el.scrollIntoView({ block: 'center' })
  }, id)
  const regions = await collectRegions(page, id)
  const target = regions.find((r) => r.key === key)
  expect(target?.key, `${id} 中应存在区域「${key}」`).toBe(key)
  // 小 bbox 区域：bbox 中心即区域内部（面积≈bbox）；大区域 bbox 中心可能落邻省
  // （凹形），但本回归选点省份为近似凸形——中心即自身。点击前重取一次 bbox（滚动后坐标已变）。
  const fresh = (await collectRegions(page, id)).find((r) => r.key === key)!
  const cx = fresh.x + fresh.width / 2
  const cy = fresh.y + fresh.height / 2
  await page.mouse.move(cx, cy)
  await page.mouse.click(cx, cy)
  return page.evaluate(
    ([mapId]) =>
      (
        (window as unknown as Record<string, unknown[]>).__mapClicks as Array<{
          id: string
          detail: Record<string, unknown>
        } | null>
      )
        .filter((c) => c && c.id === mapId)
        .at(-1)?.detail ?? null,
    [id],
  )
}

test.describe('map px 直出命中回归（Chromium shadow + svg）', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(PAGE, { waitUntil: 'domcontentloaded' })
    await up(page, 'oas-map')
  })

  test('① 点击青海省中心 → detail.key === 青海省（引擎命中解析到真实省份 path）', async ({ page }) => {
    await waitMapRendered(page, 'map-continuous')
    const detail = await clickRegion(page, 'map-continuous', '青海省')
    expect(detail?.key, '点击应派发 oas-region-click').toBe('青海省')
    expect(detail!['key'], '命中解析必须落到青海省（引擎 bug 下 target 是 svg 根 / 错误区域）').toBe('青海省')
    expect(detail!['value'], '青海省在演示数据中有值').toBe(12)
  })

  test('② 点击最小 bbox 省级区域 → key 精确匹配（小区域命中回归）', async ({ page }) => {
    await waitMapRendered(page, 'map-continuous')
    // 程序化选最小 bbox 的省级区域（回归意义：小 bbox 命中不失效）。
    // 相对量词：bbox 宽 / svg 渲染宽 < 2%——容器宽变化不误红，绝对 px 阈值会漂
    const renderWidth = await page.evaluate(() => {
      const c = document.getElementById('map-continuous') as HTMLElement & { shadowRoot: ShadowRoot }
      return Number(c.shadowRoot.querySelector('svg')!.getAttribute('width'))
    })
    const regions = await collectRegions(page, 'map-continuous')
    const smallest = regions.reduce((a, b) => (b.width < a.width ? b : a))
    // 存在性由本断言承担（非弱断言：key 为剥文案解析结果，空串 = 区域数据缺失会真红；
    // 列表为空时 reduce 自身抛错，不会静默假绿）
    expect(smallest.key, '全国 GeoJSON 含全部省级区域').not.toBe('')
    expect(
      smallest.width / renderWidth,
      `最小 bbox 区域宽（${smallest.width}px / svg ${renderWidth}px）应 < 2%（极小区域量级）`,
    ).toBeLessThan(0.02)
    const detail = await clickRegion(page, 'map-continuous', smallest.key)
    expect(detail?.key, '点击应派发 oas-region-click').toBe(smallest.key)
    expect(detail!['key']).toBe(smallest.key)
  })

  test('③ 悬停省份 → 高亮变化（computed stroke/stroke-width 前后对比，CSS :hover 原生通道恢复）', async ({ page }) => {
    await waitMapRendered(page, 'map-continuous')
    const el = page.evaluate(() => {
      const c = document.getElementById('map-continuous') as HTMLElement & { shadowRoot: ShadowRoot }
      c.scrollIntoView({ block: 'center' })
      return null
    })
    void el
    const regions = await collectRegions(page, 'map-continuous')
    const qinghai = regions.find((r) => r.key === '青海省')!
    const cx = qinghai.x + qinghai.width / 2
    const cy = qinghai.y + qinghai.height / 2
    const readStroke = () =>
      page.evaluate(
        ({ mapId, px, py }: { mapId: string; px: number; py: number }) => {
          const c = document.getElementById(mapId) as HTMLElement & { shadowRoot: ShadowRoot }
          const target = c.shadowRoot.elementFromPoint(px, py) as SVGPathElement | null
          if (!target || !target.classList.contains('region')) {
            return { hit: false, dataKey: '', stroke: '', width: '' }
          }
          const cs = getComputedStyle(target)
          return { hit: true, dataKey: target.getAttribute('data-key') ?? '', stroke: cs.stroke, width: cs.strokeWidth }
        },
        { mapId: 'map-continuous', px: cx, py: cy },
      )
    const before = await readStroke()
    expect(before.hit, '悬停前 elementFromPoint 应命中 .region path（px 直出后原生命中恢复）').toBe(true)
    await page.mouse.move(cx, cy)
    await page.waitForFunction(() => true) // 一帧，让 :hover 生效
    const after = await readStroke()
    expect(after.hit).toBe(true)
    // target 特异性：悬停前后命中的必须是同一路径（防止「变化」来自命中漂移而非 hover 样式）
    expect(after.dataKey, '悬停前后应命中同一路径').toBe(before.dataKey)
    expect(
      `${after.stroke}|${after.width}`,
      `悬停后描边应变粗变主色（前: ${before.stroke}|${before.width}，后: ${after.stroke}|${after.width}）`,
    ).not.toBe(`${before.stroke}|${before.width}`)
  })

  test('④ 三块 demo（连续 / bins / 无数据）点击各回归一次（全部落到正确省份）', async ({ page }) => {
    // 选点口径：bbox 中心必须落在目标省内部——甘肃/内蒙古等狭长或环抱形省份的 bbox 中心
    // 地理上落在邻省（实测甘肃中心点在青海），选矩形度高的省（吉林 / 云南 / 山西）
    for (const [id, key] of [
      ['map-continuous', '四川省'],
      ['map-bins', '云南省'],
      ['map-nodata', '吉林省'],
    ] as const) {
      await waitMapRendered(page, id)
      const detail = await clickRegion(page, id, key)
      expect(detail?.key, `${id} 点击应派发 oas-region-click`).toBe(key)
      expect(detail!['key'], `${id} 命中应解析到 ${key}`).toBe(key)
    }
  })
})

// —— 二批（钻取编排 / 气泡标注层）真浏览器回归 ——
// drill 是两层 shadow（map-drill → shadow → oas-map → shadow → path.region），
// 断言口径与一批相同：真实命中（page.mouse），不 dispatchEvent 伪造。

interface DrillRegion {
  key: string
  x: number
  y: number
  width: number
  height: number
}

/** 收集 drill 内部地图全部区域的 key 与视口 bbox（穿透两层 shadow） */
async function collectDrillRegions(page: Page): Promise<DrillRegion[]> {
  return page.evaluate(() => {
    const drill = document.getElementById('map-drill') as (HTMLElement & { shadowRoot: ShadowRoot }) | null
    const inner = drill?.shadowRoot?.querySelector('oas-map') as (HTMLElement & { shadowRoot: ShadowRoot }) | null
    const out: DrillRegion[] = []
    for (const path of Array.from(inner?.shadowRoot?.querySelectorAll<SVGPathElement>('path.region') ?? [])) {
      const raw = path.querySelector('title')?.textContent ?? ''
      const key = (
        raw
          .replace(/(暂无数据|No data)/g, '')
          .trim()
          .split(' ')[0] ?? ''
      ).trim()
      const r = path.getBoundingClientRect()
      out.push({ key, x: r.x, y: r.y, width: r.width, height: r.height })
    }
    return out
  })
}

test.describe('map 二批：钻取编排 + 气泡标注层', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(PAGE, { waitUntil: 'domcontentloaded' })
    await up(page, 'oas-map-drill')
    await up(page, 'oas-map-points')
  })

  test('⑤ 钻取：真点广东省 → loadLevel 换级 + 面包屑出现 → 点「全部」回跳恢复省级底图', async ({ page }) => {
    // 等 demo 注入完成（fetch china-simplified.json + whenDefined 初始化 → 省级 path 渲染）
    await page.waitForFunction(
      () => {
        const drill = document.getElementById('map-drill') as (HTMLElement & { shadowRoot: ShadowRoot }) | null
        const inner = drill?.shadowRoot?.querySelector('oas-map') as (HTMLElement & { shadowRoot: ShadowRoot }) | null
        return (inner?.shadowRoot?.querySelectorAll('path.region').length ?? 0) > 30
      },
      undefined,
      { timeout: 20_000 },
    )
    // 面包屑初始隐藏（根层）
    const crumbHiddenAtRoot = await page.evaluate(() => {
      const drill = document.getElementById('map-drill') as HTMLElement & { shadowRoot: ShadowRoot }
      return (drill.shadowRoot.querySelector('.breadcrumb') as HTMLElement)!.hidden
    })
    expect(crumbHiddenAtRoot, '根层面包屑应隐藏').toBe(true)

    // 真点广东省（bbox 中心；省级区域 bbox 中心近似凸形，落在自身内部）
    await page.evaluate(() => {
      const drill = document.getElementById('map-drill') as HTMLElement & { shadowRoot: ShadowRoot }
      drill.scrollIntoView({ block: 'center' })
    })
    const regions = await collectDrillRegions(page)
    const guangdong = regions.find((r) => r.key === '广东省')
    expect(guangdong?.key, '省级底图应含广东省').toBe('广东省')
    const cx = guangdong!.x + guangdong!.width / 2
    const cy = guangdong!.y + guangdong!.height / 2
    await page.mouse.click(cx, cy)

    // 换级：loadLevel（真 fetch 市级数据）→ 面包屑出现，当前层 = 广东省
    await page.waitForFunction(
      () => {
        const drill = document.getElementById('map-drill') as HTMLElement & { shadowRoot: ShadowRoot }
        const current = drill.shadowRoot.querySelector('.crumb-current')
        return (
          !(drill.shadowRoot.querySelector('.breadcrumb') as HTMLElement)!.hidden && current?.textContent === '广东省'
        )
      },
      undefined,
      { timeout: 20_000 },
    )
    // 市级底图渲染（21 地级市 path）+ 宿主注入市级 values
    await page.waitForFunction(
      () => {
        const drill = document.getElementById('map-drill') as (HTMLElement & { shadowRoot: ShadowRoot }) | null
        const inner = drill?.shadowRoot?.querySelector('oas-map') as (HTMLElement & { shadowRoot: ShadowRoot }) | null
        const count = inner?.shadowRoot?.querySelectorAll('path.region').length ?? 0
        return count > 5 && count < 30
      },
      undefined,
      { timeout: 20_000 },
    )
    const crumbs = await page.evaluate(() => {
      const drill = document.getElementById('map-drill') as HTMLElement & { shadowRoot: ShadowRoot }
      return {
        buttons: Array.from(drill.shadowRoot.querySelectorAll('.crumb-btn')).map((b) => b.textContent),
        backHidden: (drill.shadowRoot.querySelector('.back') as HTMLElement)!.hidden,
      }
    })
    expect(crumbs.buttons, '面包屑应含根层「全部」可点回跳').toContain('全部')
    expect(crumbs.backHidden, '返回上一级按钮应可见').toBe(false)

    // 回跳根层：点面包屑「全部」→ 省级底图恢复 + 面包屑隐藏
    await page.evaluate(() => {
      const drill = document.getElementById('map-drill') as HTMLElement & { shadowRoot: ShadowRoot }
      const btn = Array.from(drill.shadowRoot.querySelectorAll('.crumb-btn')).find((b) => b.textContent === '全部')
      ;(btn as HTMLButtonElement).click()
    })
    await page.waitForFunction(
      () => {
        const drill = document.getElementById('map-drill') as (HTMLElement & { shadowRoot: ShadowRoot }) | null
        const inner = drill?.shadowRoot?.querySelector('oas-map') as (HTMLElement & { shadowRoot: ShadowRoot }) | null
        return (
          (drill!.shadowRoot.querySelector('.breadcrumb') as HTMLElement)!.hidden &&
          (inner?.shadowRoot?.querySelectorAll('path.region').length ?? 0) > 30
        )
      },
      undefined,
      { timeout: 20_000 },
    )
  })

  test('⑤b 钻取 re-dispatch：宿主收到一次 oas-region-click 且 detail.level 正确（无双收回声）', async ({ page }) => {
    await page.waitForFunction(
      () => {
        const drill = document.getElementById('map-drill') as (HTMLElement & { shadowRoot: ShadowRoot }) | null
        const inner = drill?.shadowRoot?.querySelector('oas-map') as (HTMLElement & { shadowRoot: ShadowRoot }) | null
        return (inner?.shadowRoot?.querySelectorAll('path.region').length ?? 0) > 30
      },
      undefined,
      { timeout: 20_000 },
    )
    // 宿主侧监听（drill 边界）；demo 的 onoas 绑定不计——用独立计数器验证「恰好一次」
    await page.evaluate(() => {
      const drill = document.getElementById('map-drill') as HTMLElement & { shadowRoot: ShadowRoot }
      drill.scrollIntoView({ block: 'center' })
      const w = window as unknown as { __drillClicks?: Array<Record<string, unknown>> }
      w.__drillClicks = []
      drill.addEventListener('oas-region-click', (e) => {
        const d = (e as CustomEvent).detail as Record<string, unknown>
        w.__drillClicks!.push({ key: d.key, level: d.level })
      })
    })
    const regions = await collectDrillRegions(page)
    const guangdong = regions.find((r) => r.key === '广东省')!
    await page.mouse.click(guangdong.x + guangdong.width / 2, guangdong.y + guangdong.height / 2)
    await page.waitForFunction(
      () => {
        const w = window as unknown as { __drillClicks?: Array<Record<string, unknown>> }
        return (w.__drillClicks?.length ?? 0) >= 1
      },
      undefined,
      { timeout: 20_000 },
    )
    const clicks = await page.evaluate(
      () => (window as unknown as { __drillClicks: Array<Record<string, unknown>> }).__drillClicks,
    )
    // 恰好一次（内部地图 composed 事件被 drill 拦截，不造成双收）；level = 新层级 1
    expect(clicks.length, '宿主应恰好收到一次 oas-region-click（无双收回声）').toBe(1)
    expect(clicks[0]!['key']).toBe('广东省')
    expect(clicks[0]!['level'], '下钻成功后 level = 新层级索引 1').toBe(1)
  })

  test('⑥ 气泡层：城市气泡渲染 + 定位在底图帧内 + 覆盖层不挡地图（穿透命中区域）', async ({ page }) => {
    // 等 demo 注入（fetch + whenDefined → 10 个城市气泡）
    await page.waitForFunction(
      () => {
        const layer = document.getElementById('map-points') as (HTMLElement & { shadowRoot: ShadowRoot }) | null
        return (layer?.shadowRoot?.querySelectorAll('.bubble').length ?? 0) === 10
      },
      undefined,
      { timeout: 20_000 },
    )
    // 气泡几何：全部落在底图 bbox 内；尺寸内联（width/height 正值）
    const geo = await page.evaluate(() => {
      const layer = document.getElementById('map-points') as HTMLElement & { shadowRoot: ShadowRoot }
      const base = document.getElementById('map-points-base') as HTMLElement & { shadowRoot: ShadowRoot }
      const svg = base.shadowRoot.querySelector('svg')!
      const svgRect = svg.getBoundingClientRect()
      const bubbles = Array.from(layer.shadowRoot.querySelectorAll<HTMLElement>('.bubble'))
      // 尺寸断言读内联 style（布局值）：getBoundingClientRect 是视觉盒，会含入场动画
      // transform scale 的瞬时值（首轮实抓 0.6 起步帧量到 10.9px）
      const rects = bubbles.map((b) => {
        const r = b.getBoundingClientRect()
        return {
          left: r.x,
          top: r.y,
          right: r.x + r.width,
          bottom: r.y + r.height,
          size: Number.parseFloat(b.style.width),
        }
      })
      return {
        svg: { x: svgRect.x, y: svgRect.y, w: svgRect.width, h: svgRect.height },
        rects,
        hostPointerEvents: getComputedStyle(layer).pointerEvents,
      }
    })
    expect(geo.rects.length).toBe(10)
    for (const r of geo.rects) {
      expect(r.left, '气泡应落在底图帧内（左界）').toBeGreaterThanOrEqual(geo.svg.x - 1)
      expect(r.top, '气泡应落在底图帧内（上界）').toBeGreaterThanOrEqual(geo.svg.y - 1)
      expect(r.right, '气泡应落在底图帧内（右界）').toBeLessThanOrEqual(geo.svg.x + geo.svg.w + 1)
      expect(r.bottom, '气泡应落在底图帧内（下界）').toBeLessThanOrEqual(geo.svg.y + geo.svg.h + 1)
      // 半径线性映射区间 [6,18]px → 尺寸（直径 2r）必落在 [12,36]（强断言替代弱断言）
      expect(r.size, '气泡尺寸应在半径区间两倍 [12,36] 内').toBeGreaterThanOrEqual(12)
      expect(r.size, '气泡尺寸应在半径区间两倍 [12,36] 内').toBeLessThanOrEqual(36)
    }
    // 覆盖层 pointer-events: none（宿主层）——交互穿透到地图
    expect(geo.hostPointerEvents, '覆盖层宿主应不拦截指针').toBe('none')

    // 穿透验证：用底图公共 project() 把「无城市气泡的内陆点」（青海腹地 96.5°E, 35°N，
    // 一批点击回归已验证该区域可靠）投影为 svg px → 换算视口坐标做探针——
    // document.elementFromPoint 应直接命中底图元素（覆盖层 pointer-events:none 不参与
    // 命中即穿透的直接证据）、base.shadowRoot.elementFromPoint 应命中 .region path。
    // 前置滚动进视口（探针坐标是视口坐标，页外命中恒 null——首轮三引擎实抓）；
    // document.elementFromPoint 对 shadow 内元素返回宿主（oas-map）。
    const probe = await page.evaluate(() => {
      const base = document.getElementById('map-points-base') as (HTMLElement & { shadowRoot: ShadowRoot }) | null
      const layerHost = document.getElementById('map-points') as HTMLElement | null
      const svg = base?.shadowRoot?.querySelector('svg')
      if (!base || !layerHost || !svg) return { found: false, hitHost: '', inBaseRegion: false }
      svg.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior })
      const pt = (
        base as unknown as { project: (lon: number, lat: number) => { x: number; y: number } | null }
      ).project(96.5, 35)
      if (!pt) return { found: false, hitHost: '', inBaseRegion: false }
      const svgRect = svg.getBoundingClientRect()
      const cx = svgRect.x + pt.x
      const cy = svgRect.y + pt.y
      const hitDoc = document.elementFromPoint(cx, cy)
      const hitBase = base.shadowRoot.elementFromPoint(cx, cy)
      return {
        found: true,
        // 命中者必须不是覆盖层宿主（oas-map-points / 其内部）——穿透的直接证据
        hitHost: hitDoc === layerHost ? 'layer-host' : (hitDoc?.localName ?? ''),
        inBaseRegion: hitBase != null && hitBase.classList.contains('region'),
      }
    })
    expect(probe.found, '底图应有已渲染帧可投影（project 公共方法）').toBe(true)
    expect(probe.hitHost, '探针点不得命中覆盖层（应穿透到底图 oas-map）').toBe('oas-map')
    expect(probe.inBaseRegion, '探针点应穿透命中底图区域 path').toBe(true)
  })
})

// —— 三批（投影选项 / TopoJSON 输入）真浏览器回归 ——
// 两个新子路径的 demo 链路：fetch 真数据 → topoToGeo 解码 → 注入渲染（170+ 国家面）；
// projection 属性切换走真实开关交互（oas-segmented 点击 → oas-change → 属性 → 重绘）。

test.describe('map 三批：投影切换 + TopoJSON 输入', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(PAGE, { waitUntil: 'domcontentloaded' })
    await up(page, 'oas-map')
    await up(page, 'oas-segmented')
  })

  /** 等待某 demo 地图渲染出足量区域 path，返回 path 总数与首条 d（几何完整性由调用方断言） */
  async function waitRegionCount(page: Page, id: string, min: number): Promise<{ count: number; firstD: string }> {
    await page.waitForFunction(
      ({ mapId, minCount }) => {
        const el = document.getElementById(mapId) as (HTMLElement & { shadowRoot: ShadowRoot }) | null
        return (el?.shadowRoot?.querySelectorAll('path.region').length ?? 0) >= minCount
      },
      { mapId: id, minCount: min },
      { timeout: 30_000 },
    )
    return page.evaluate((mapId) => {
      const el = document.getElementById(mapId) as HTMLElement & { shadowRoot: ShadowRoot }
      const paths = Array.from(el.shadowRoot.querySelectorAll<SVGPathElement>('path.region'))
      return { count: paths.length, firstD: paths[0]?.getAttribute('d') ?? '' }
    }, id)
  }

  test('⑦ topojson demo：fetch world-110m → topoToGeo → 注入渲染 176 国家面 + values 着色（真数据全链路）', async ({
    page,
  }) => {
    // countries-110m 共 176 个面要素（147 Polygon + 29 MultiPolygon；中国要素为完整区划口径），
    // 逐 feature 一条 path；values 注入后 27 国 data-has-value（着色链路结构断言）。
    // 176 计数绑定本仓 fixture 版本（world-atlas countries-110m 重编码版：完整区划并环 +
    // 反子午线拆环 + 南极底边收口，见 docs/docs/public/demo/world-110m.json 生成管线）；
    // 更换 / 重生成 fixture 时必须同步复核此计数与相邻断言口径。
    const { count, firstD } = await waitRegionCount(page, 'map-topo', 170)
    expect(count, 'countries-110m 全部面要素应逐 feature 渲染为 path').toBe(176)
    expect(firstD, 'path 必须携带真实几何（非空 d）').toMatch(/^M [\d.-]+ [\d.-]+/)
    // 几何完整性：每条 path d 非空且以 M 开头、含闭合指令 Z（环未撕开）
    const bad = await page.evaluate((mapId) => {
      const el = document.getElementById(mapId) as HTMLElement & { shadowRoot: ShadowRoot }
      return Array.from(el.shadowRoot.querySelectorAll<SVGPathElement>('path.region')).filter(
        (p) => !(p.getAttribute('d') ?? '').startsWith('M ') || !(p.getAttribute('d') ?? '').includes(' Z'),
      ).length
    }, 'map-topo')
    expect(bad, '全部 path 应具备完整闭合几何（M 开头 + Z 闭合）').toBe(0)
    // 属性透传：区域 title 承载国家名（properties 透传链路真实生效）
    const titles = await page.evaluate((mapId) => {
      const el = document.getElementById(mapId) as HTMLElement & { shadowRoot: ShadowRoot }
      return Array.from(el.shadowRoot.querySelectorAll('path.region > title'))
        .map((t) => t.textContent ?? '')
        .filter((t) => t.trim() !== '')
    }, 'map-topo')
    expect(titles.length, '全部区域应有非空 title（国家名）').toBe(176)
    // —— values 着色链路（demo onMounted 注入 worldValues）——
    const { hasValue, chinaHasValue, independentKey } = await page.evaluate((mapId) => {
      const el = document.getElementById(mapId) as HTMLElement & { shadowRoot: ShadowRoot }
      const regions = Array.from(el.shadowRoot.querySelectorAll<SVGPathElement>('path.region'))
      return {
        hasValue: regions.filter((r) => r.hasAttribute('data-has-value')).length,
        chinaHasValue:
          regions.find((r) => r.getAttribute('data-key') === 'China')?.hasAttribute('data-has-value') ?? false,
        independentKey: regions.some((r) => r.getAttribute('data-key') === 'Taiwan'),
      }
    }, 'map-topo')
    expect(
      hasValue,
      'demo 注入 worldValues 后应至少 27 国 data-has-value（键名失配会让全部灰底）',
    ).toBeGreaterThanOrEqual(27)
    expect(chinaHasValue, 'China 应着色（properties.name 直配）').toBe(true)
    expect(independentKey, '完整区划口径：不得存在独立 data-key="Taiwan" 要素').toBe(false)
    // —— 并环校验：中国 path 子路径数 ≥ 3（本岛 + 海南 + 岛内环）+ 岛内点的几何命中 ——
    const islandHit = await page.evaluate((mapId) => {
      const el = document.getElementById(mapId) as HTMLElement & {
        shadowRoot: ShadowRoot
        project: (lon: number, lat: number) => { x: number; y: number } | null
      }
      const chinaD = el.shadowRoot.querySelector<SVGPathElement>('path[data-key="China"]')?.getAttribute('d') ?? ''
      const subpaths = (chinaD.match(/M /g) ?? []).length
      const chinaPath = el.shadowRoot.querySelector<SVGPathElement>('path[data-key="China"]')!
      // 坐标直出 px（无 viewBox 变换）：svg 用户坐标 = px 坐标，isPointInFill 直接几何判定
      // （跨引擎一致，无视口 / 滚动 / elementFromPoint 的 shadow 重定向问题）
      const inside = (lon: number, lat: number): boolean => {
        const px = el.project(lon, lat)
        return px ? chinaPath.isPointInFill(new DOMPoint(px.x, px.y)) : false
      }
      return {
        subpaths,
        // 岛内点（110m 粗化环的内部稳定点，已在 fixture 环上数值验证）必须命中 China path
        hit: inside(121.45, 23.6),
        // 负对照：海峡水域点（110m 大陆海岸线以西之外）不得命中（防整帧填充退化）
        strait: inside(119.5, 24.5),
      }
    }, 'map-topo')
    expect(islandHit.subpaths, 'China path 应含 ≥3 个子路径（本岛 + 海南 + 岛内环）').toBeGreaterThanOrEqual(3)
    expect(islandHit.hit, '岛内点应几何命中 China path（并环的真实渲染证据）').toBe(true)
    expect(islandHit.strait, '海峡水域点不得命中（防整帧填充退化）').toBe(false)
    // —— 低纬环带并入 China（完整区划口径，中国要素含本岛+海南+岛内环+低纬环）：
    // JD 源 10 环中 8 环全落 <20°N（数据层 10 环完整性由 fixture 管线校验）+
    // 最南环带内点（~3.5°N，JD 最南环实测内点）几何命中 + 南缘纬度实测 ≈3.4°N ——
    const scaHit = await page.evaluate((mapId) => {
      const el = document.getElementById(mapId) as HTMLElement & {
        shadowRoot: ShadowRoot
        project: (lon: number, lat: number) => { x: number; y: number } | null
      }
      const chinaPath = el.shadowRoot.querySelector<SVGPathElement>('path[data-key="China"]')!
      const chinaD = chinaPath.getAttribute('d') ?? ''
      const inside = (lon: number, lat: number): boolean => {
        const px = el.project(lon, lat)
        return px ? chinaPath.isPointInFill(new DOMPoint(px.x, px.y)) : false
      }
      // 20°N 以南子路径：全部点 y > y(20°N)（投影 y 向下增大，纬度越低 y 越大）。
      // JD 源 10 环中 8 环全落 <20°N，其中 2 个是 2 独立点零面积退化环（中沙/垂直线环），
      // 被 topoToGeo / 渲染层既有容错丢弃（与 world-simplified 版渲染口径一致）→ 稳定可断言 6 个
      const y20 = el.project(110, 20)!.y
      const south20 = chinaD.split(/(?=M )/).filter((seg) => {
        const ys = Array.from(seg.matchAll(/([-\d.]+) ([-\d.]+)/g)).map((m) => Number(m[2]))
        return ys.length > 0 && ys.every((y) => y > y20)
      }).length
      // 南缘纬度实测：China 全点最大 y（最南）→ 投影纬度单调，二分反解该 y 对应纬度
      let maxY = -Infinity
      for (const m of chinaD.matchAll(/([-\d.]+) ([-\d.]+)/g)) maxY = Math.max(maxY, Number(m[2]))
      let lo = 0
      let hi = 20
      for (let i = 0; i < 40; i++) {
        const mid = (lo + hi) / 2
        if (el.project(112.3, mid)!.y > maxY) lo = mid
        else hi = mid
      }
      return { south20, southLat: (lo + hi) / 2, sca: inside(112.2, 3.5), scaWater: inside(112.3, 8) }
    }, 'map-topo')
    expect(
      scaHit.south20,
      'China 应含 ≥6 个整体位于 20°N 以南的子路径（有效低纬环：8 环 <20°N − 2 个零面积退化环被容错丢弃）',
    ).toBeGreaterThanOrEqual(6)
    expect(scaHit.sca, '最南环带内点（~3.5°N）应几何命中 China path（低纬环带并入的真实渲染证据）').toBe(true)
    expect(scaHit.scaWater, '开阔水域点（无环覆盖）不得命中（防整帧填充退化）').toBe(false)
    expect(
      scaHit.southLat,
      `China path 南缘纬度应 ≈3.4°N（最南环带，实测 ${scaHit.southLat.toFixed(2)}°N）`,
    ).toBeGreaterThan(3.2)
    expect(scaHit.southLat, 'China path 南缘纬度不得越过 3.2°N（量化精度护栏）').toBeLessThan(3.6)
    // —— 渲染帧防护：全 path 坐标必须在 svg 帧内（解码越界即视觉越界）——
    const frameBad = await page.evaluate((mapId) => {
      const el = document.getElementById(mapId) as HTMLElement & { shadowRoot: ShadowRoot }
      const svg = el.shadowRoot.querySelector('svg')!
      const w = Number(svg.getAttribute('width'))
      const h = Number(svg.getAttribute('height'))
      let bad = 0
      for (const p of Array.from(el.shadowRoot.querySelectorAll<SVGPathElement>('path.region'))) {
        for (const m of (p.getAttribute('d') ?? '').matchAll(/([-\d.]+) ([-\d.]+)/g)) {
          const x = Number(m[1])
          const y = Number(m[2])
          if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > w || y < 0 || y > h) bad++
        }
      }
      return bad
    }, 'map-topo')
    expect(frameBad, '全部 path 坐标应落在投影帧内').toBe(0)
  })

  test('⑨ 中国要素置顶绘制：低纬环带真实 hover 命中 China（置顶后环带压邻国灰块的绘制顺序）', async ({ page }) => {
    // 绘制/命中顺序 = GeoJSON 要素顺序（SVG 后绘制盖先绘制、elementFromPoint 取最上层）。
    // 邻国（Malaysia/Philippines/Brunei 等）排前时其灰块在像素级紧贴并盖住低纬环条带边缘，
    // 用户实抓「hover 中国框不到低纬环带」。fixture 管线把 China 要素置顶（最后绘制 = 压邻国之上）
    // 后，此回归守住两件事：① 两份世界 fixture 的 China path 都是 .region 末位（结构断言）；
    // ② 低纬环带代表点真实 hover（page.mouse）命中 China 且 :hover 高亮生效（感知断言）。
    await waitRegionCount(page, 'map-topo', 170)

    // ① 结构断言：TopoJSON 世界图（map-topo）与 GeoJSON 世界图（map-world）的 China path 都是末位
    const order = await page.evaluate(() => {
      const read = (id: string) => {
        const el = document.getElementById(id) as (HTMLElement & { shadowRoot: ShadowRoot }) | null
        const paths = Array.from(el?.shadowRoot?.querySelectorAll<SVGPathElement>('path.region') ?? [])
        return { total: paths.length, lastKey: paths.at(-1)?.getAttribute('data-key') ?? '' }
      }
      return { topo: read('map-topo'), world: read('map-world') }
    })
    expect(order.topo.lastKey, 'map-topo（TopoJSON 110m）China 应为末位 path（最后绘制压邻国）').toBe('China')
    expect(order.world.lastKey, 'map-world（GeoJSON simplified）China 应为末位 path（最后绘制压邻国）').toBe('China')

    // ② 感知断言：低纬环带代表点真实 hover → 命中 China + :hover 高亮描边
    //    （先滚进视口：elementFromPoint 对视口外坐标恒 null。Firefox 的 instant scrollIntoView
    //    异步生效——必须等 scrollY 静默，否则下面算的视口坐标对应滚动前位置，hover 落空）
    await page.evaluate(() => {
      document.getElementById('map-topo')?.scrollIntoView({ block: 'center', behavior: 'instant' })
    })
    await page.waitForFunction(
      () => {
        const w = window as unknown as { __oasScY?: number; __oasScT?: number }
        if (w.__oasScY !== window.scrollY) {
          w.__oasScY = window.scrollY
          w.__oasScT = performance.now()
          return false
        }
        return performance.now() - (w.__oasScT ?? 0) >= 300
      },
      undefined,
      { timeout: 15000, polling: 60 },
    )
    //    选点（fixture 环带内点，几何归属已由诊断脚本逐点验证）：
    //    - 最南环带 112.2,3.5（中国要素最南端，China path fill+stroke 内，紧贴 Malaysia 灰块）：
    //      命中归属断言全引擎；:hover 高亮断言仅 chromium——firefox 合成 mousemove 的像素对齐
    //      在 1px 级细环带处会落到环带外（实测 813.65→814 出界，无任何元素建立 hover），
    //      属引擎几何精度限制，不影响命中归属（elementFromPoint 小数坐标仍命中 China）
    //    - 东北段线环内点 118.78,11.4（近 Philippines 巴拉望灰块的段线环带内）：全引擎
    // 引擎名（project 名 = 引擎名）：最南环带的高亮断言仅 chromium 执行（见选点注释）
    const engine = test.info().project.name
    const hits: Array<{ name: string; lon: number; lat: number; cx: number; cy: number; hoverCheck: boolean }> | null =
      await page.evaluate(() => {
        const el = document.getElementById('map-topo') as (HTMLElement & { shadowRoot: ShadowRoot }) | null
        if (!el?.shadowRoot) return null
        const svg = el.shadowRoot.querySelector('svg')!
        const r = svg.getBoundingClientRect()
        const project = (
          el as unknown as { project: (lon: number, lat: number) => { x: number; y: number } | null }
        ).project.bind(el)
        return [
          { name: '最南环带', lon: 112.2, lat: 3.5, hoverCheck: false },
          { name: '东北段线环', lon: 118.78, lat: 11.4, hoverCheck: true },
        ].map((pt) => {
          const px = project(pt.lon, pt.lat)!
          // move 坐标取整（与 firefox 合成事件的像素对齐行为一致，跨引擎可复现）
          return { ...pt, cx: Math.round(r.x + px.x), cy: Math.round(r.y + px.y) }
        })
      })
    expect(hits, 'map-topo 应已渲染且两个代表点都投影成功').toEqual([
      expect.objectContaining({ name: '最南环带', lon: 112.2, lat: 3.5 }),
      expect.objectContaining({ name: '东北段线环', lon: 118.78, lat: 11.4 }),
    ])
    // 基线：鼠标移出地图（视口左上角）后读 China path 静态描边——
    // `.region:hover` 只作用于被悬停的那个 path，China 未被悬停时 computed 不受其他区域 hover 影响
    await page.mouse.move(2, 2)
    await page.waitForFunction(() => true)
    const baseline = await page.evaluate(() => {
      const el = document.getElementById('map-topo') as HTMLElement & { shadowRoot: ShadowRoot }
      const china = el.shadowRoot.querySelector<SVGPathElement>('path[data-key="China"]')!
      const cs = getComputedStyle(china)
      return { stroke: cs.stroke, width: cs.strokeWidth }
    })
    for (const pt of hits!) {
      // steps 插值移动：firefox 的 Juggler 对无 steps 的瞬移在 shadow SVG 细环带上可能不更新 hover
      await page.mouse.move(pt.cx, pt.cy, { steps: 4 })
      const doHoverAssert = engine !== 'firefox' || pt.hoverCheck
      if (doHoverAssert) {
        // :hover computed 的刷新在合成 mouse.move 后是异步的（Firefox 晚一个 refresh tick）——
        // 用真实时间轮询（rAF 轮询会与 firefox 的 hover 样式刷新竞争导致假超时）
        await page.waitForFunction(
          () => {
            const el = document.getElementById('map-topo') as (HTMLElement & { shadowRoot: ShadowRoot }) | null
            const china = el?.shadowRoot?.querySelector<SVGPathElement>('path[data-key="China"]')
            return china != null && getComputedStyle(china).strokeWidth === '1.5px'
          },
          undefined,
          { timeout: 5000, polling: 100 },
        )
      }
      const state = await page.evaluate(({ lon, lat, cx, cy }) => {
        const el = document.getElementById('map-topo') as HTMLElement & { shadowRoot: ShadowRoot }
        const svg = el.shadowRoot.querySelector('svg')!
        const r = svg.getBoundingClientRect()
        const p = (
          el as unknown as { project: (lon: number, lat: number) => { x: number; y: number } | null }
        ).project.call(el, lon, lat)!
        const sx = r.x + p.x
        const sy = r.y + p.y
        // 视口坐标一致性护栏（防滚动漂移把 hover 点挪出环带）
        const drift = Math.abs(cx - sx) + Math.abs(cy - sy)
        const hit = el.shadowRoot.elementFromPoint(sx, sy) as SVGPathElement | null
        const cs = hit ? getComputedStyle(hit) : null
        return {
          drift,
          hitKey: hit?.getAttribute('data-key') ?? '',
          isRegion: hit?.classList.contains('region') ?? false,
          stroke: cs?.stroke ?? '',
          strokeWidth: cs?.strokeWidth ?? '',
        }
      }, pt)
      expect(state.drift, `${pt.name} 探针坐标应与 hover 坐标一致（滚动漂移 < 2px）`).toBeLessThan(2)
      expect(
        state.hitKey,
        `${pt.name}（${pt.lon},${pt.lat}）真实 hover 应命中 China（中国要素置顶后低纬环带压邻国灰块之上）`,
      ).toBe('China')
      expect(state.isRegion, `${pt.name} 命中元素应为 .region path`).toBe(true)
      if (doHoverAssert) {
        // 高亮生效（跨引擎口径对齐既有③：悬停后该 path 描边变粗——静态 1px → hover 1.5px 主色）
        expect(
          `${state.stroke}|${state.strokeWidth}`,
          `${pt.name} hover 后命中的 China path 描边应加粗（${baseline.stroke}|${baseline.width} → ${state.stroke}|${state.strokeWidth}）`,
        ).not.toBe(`${baseline.stroke}|${baseline.width}`)
        expect(state.strokeWidth, `${pt.name} hover 描边应为加粗 1.5px`).toBe('1.5px')
      }
    }
  })

  test('⑦b 反色带防护：全页 oas-map 无「横贯全宽的水平弦」子路径（反子午线环的视觉指纹）', async ({ page }) => {
    // 反子午线跨线环在本组件（坐标直出 px、无球面裁剪）渲染成横贯全图的水平色带：
    // 俄罗斯主环 ±180 跳变 → 北纬色带；斐济环闭合跳变 → 赤道附近细横线。
    // 断言所有地图的 path 子路径都不含此类水平长弦（南极洲底边贴帧底缘，按 y > 88% 帧高豁免）。
    const offenders = await page.evaluate(() => {
      const out: string[] = []
      for (const el of Array.from(document.querySelectorAll<HTMLElement>('oas-map'))) {
        const svg = el.shadowRoot?.querySelector('svg')
        if (!svg || !svg.getAttribute('width')) continue
        const w = Number(svg.getAttribute('width'))
        const h = Number(svg.getAttribute('height'))
        for (const p of Array.from(el.shadowRoot!.querySelectorAll<SVGPathElement>('path.region'))) {
          const key = p.getAttribute('data-key') ?? p.querySelector('title')?.textContent ?? '?'
          const d = p.getAttribute('d') ?? ''
          // 逐子路径取点（M/L 命令对），检查水平长弦
          for (const seg of d.split(/(?=M )/)) {
            const pts = Array.from(seg.matchAll(/([-\d.]+) ([-\d.]+)/g)).map(
              (m) => [Number(m[1]), Number(m[2])] as const,
            )
            for (let i = 1; i < pts.length; i++) {
              const dx = Math.abs(pts[i]![0] - pts[i - 1]![0])
              const dy = Math.abs(pts[i]![1] - pts[i - 1]![1])
              const yMid = (pts[i]![1] + pts[i - 1]![1]) / 2
              if (dx > w * 0.85 && dy < h * 0.03 && yMid < h * 0.88) {
                out.push(`${el.id} ${key}: 水平弦 dx=${dx.toFixed(0)} y=${yMid.toFixed(0)}`)
              }
            }
          }
        }
      }
      return out
    })
    expect(offenders, `存在横贯全宽的水平弦（反子午线环渲染症状）：\n${offenders.join('\n')}`).toEqual([])
  })

  test('⑧ 投影切换：真实点击 segmented 开关 → projection 属性 → 即时重绘（帧确定不同）', async ({ page }) => {
    // 初始 natural-earth 帧（demo 缺省 + segmented 初始同值）
    const ne = await waitRegionCount(page, 'map-projection', 170)
    const neState = await page.evaluate((mapId) => {
      const el = document.getElementById(mapId) as (HTMLElement & { shadowRoot: ShadowRoot }) | null
      const svg = el?.shadowRoot?.querySelector('svg')
      return {
        projection: el?.getAttribute('projection'),
        height: svg?.getAttribute('height') ?? '',
      }
    }, 'map-projection')
    expect(neState.projection, 'demo 缺省应落在 natural-earth 帧').toBe('natural-earth')

    // 真实点击开关的墨卡托项（label 内 radio，Playwright 选择器穿透 shadow）
    const item = page.locator('#map-projection-switch [part="item"][data-value="mercator"]')
    await item.scrollIntoViewIfNeeded()
    await item.click()

    // oas-change → projection="mercator" → 重绘：帧高确定变化（墨卡托高纬拉伸 → 世界帧更高）
    await page.waitForFunction(
      (mapId) => document.getElementById(mapId)?.getAttribute('projection') === 'mercator',
      'map-projection',
      { timeout: 15_000 },
    )
    const mercState = await page.evaluate((mapId) => {
      const el = document.getElementById(mapId) as (HTMLElement & { shadowRoot: ShadowRoot }) | null
      const svg = el?.shadowRoot?.querySelector('svg')
      const first = el?.shadowRoot?.querySelector('path.region')
      return { height: svg?.getAttribute('height') ?? '', firstD: first?.getAttribute('d') ?? '' }
    }, 'map-projection')
    expect(mercState.height, '切墨卡托后帧高必须变化（高纬拉伸 → 世界帧更高）').not.toBe(neState.height)
    expect(Number(mercState.height), '墨卡托世界帧应高于 natural-earth 帧（高纬拉伸的确定性差异）').toBeGreaterThan(
      Number(neState.height),
    )
    expect(mercState.firstD, '重绘后 path 坐标必须更新').not.toBe(ne.firstD)
  })
})

// —— inset 批（插图小窗）真浏览器回归 ——
// 印刷地图 inset 惯例：主图旁小窗独立放大渲染指定经纬度区域。本回归守住：
// ① 小窗真渲染（窗容器 / 独立投影帧 svg / 区域外要素不渲染 / 缺省宽与角位）；
// ② 主图虚线指示框恰一条且几何非退化；
// ③ 小窗内区域**真实命中**（page.mouse 落点）派发 oas-region-click 且 detail 附
//    inset: true 与 insetIndex —— 地图组件铁律：真点击断言，不 dispatchEvent 伪造。

test.describe('map inset 批：插图小窗', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(PAGE, { waitUntil: 'domcontentloaded' })
    await up(page, 'oas-map')
  })

  test('⑩ 小窗渲染 + 主图指示框 + 窗内区域真点（detail.inset=true + insetIndex=0 + key 命中）', async ({ page }) => {
    // ① 等 demo 注入（fetch world-simplified + whenDefined → 小窗内出现区域 path）
    await page.waitForFunction(
      () => {
        const el = document.getElementById('map-inset') as (HTMLElement & { shadowRoot: ShadowRoot }) | null
        return (el?.shadowRoot?.querySelectorAll('.inset-svg path.region').length ?? 0) > 0
      },
      undefined,
      { timeout: 30_000 },
    )

    // ② 结构断言：主图指示框恰 1 条（窗序号 0、几何与主图投影帧逐值一致）；缺省宽 = 主图
    //    渲染宽 30%、缺省角位右下、标签按配置渲染、窗帧高按区域宽高比独立重算
    const structure = await page.evaluate(() => {
      const el = document.getElementById('map-inset') as
        | (HTMLElement & {
            shadowRoot: ShadowRoot
            project: (lon: number, lat: number) => { x: number; y: number } | null
          })
        | null
      if (!el?.shadowRoot) return null
      const mainSvg = el.shadowRoot.querySelector('svg.map')!
      const rects = Array.from(el.shadowRoot.querySelectorAll('svg.map rect.inset-indicator'))
      const insetSvg = el.shadowRoot.querySelector('svg.inset-svg')!
      const windowEl = el.shadowRoot.querySelector<HTMLElement>('.insets .inset')!
      // 现算同帧期望：区域四角经组件公共 project()（与主图渲染同帧同精度）
      const REGION = { lonMin: 106, latMin: 2, lonMax: 122, latMax: 24 }
      const corners = [
        el.project(REGION.lonMin, REGION.latMin)!,
        el.project(REGION.lonMax, REGION.latMin)!,
        el.project(REGION.lonMax, REGION.latMax)!,
        el.project(REGION.lonMin, REGION.latMax)!,
      ]
      const xs = corners.map((c) => c.x)
      const ys = corners.map((c) => c.y)
      const minX = Math.min(...xs)
      const minY = Math.min(...ys)
      // 窗帧高独立重算（墨卡托定义 + 4% 留白，与组件实现解耦的精确期望）
      const mercY = (latDeg: number): number => Math.log(Math.tan(Math.PI / 4 + (latDeg * Math.PI) / 360))
      const lonSpan = ((REGION.lonMax - REGION.lonMin) * Math.PI) / 180
      const latSpan = mercY(REGION.latMax) - mercY(REGION.latMin)
      const padRad = Math.max(lonSpan, latSpan) * 0.04
      const insetWidth = Number(insetSvg.getAttribute('width'))
      return {
        indicators: rects.map((r) => ({
          index: r.getAttribute('data-inset-index'),
          x: r.getAttribute('x'),
          y: r.getAttribute('y'),
          w: r.getAttribute('width'),
          h: r.getAttribute('height'),
        })),
        expectIndicator: {
          x: minX.toFixed(2),
          y: minY.toFixed(2),
          w: (Math.max(...xs) - minX).toFixed(2),
          h: (Math.max(...ys) - minY).toFixed(2),
        },
        mainWidth: Number(mainSvg.getAttribute('width')),
        insetWidth,
        expectedInsetHeight: Math.round(((latSpan + padRad * 2) * insetWidth) / (lonSpan + padRad * 2)),
        insetHeight: Number(insetSvg.getAttribute('height')),
        windowClass: windowEl.className,
        label: windowEl.querySelector('.inset-label')?.textContent ?? '',
        insetRegionCount: el.shadowRoot.querySelectorAll('.inset-svg path.region').length,
      }
    })
    expect(structure !== null, 'map-inset 应已渲染（svg / 小窗骨架齐全）').toBe(true)
    expect(structure!.indicators.length, '主图应有恰一条 inset 指示框（单窗配置）').toBe(1)
    expect(structure!.indicators[0]!.index, '指示框窗序号应为 0').toBe('0')
    // 指示框几何与主图投影帧逐值一致（同帧同精度，非退化由现算期望的正值承担）
    expect(structure!.indicators[0]!.x, '指示框 x 应与同帧现算一致').toBe(structure!.expectIndicator.x)
    expect(structure!.indicators[0]!.y, '指示框 y 应与同帧现算一致').toBe(structure!.expectIndicator.y)
    expect(structure!.indicators[0]!.w, '指示框宽应与同帧现算一致').toBe(structure!.expectIndicator.w)
    expect(structure!.indicators[0]!.h, '指示框高应与同帧现算一致').toBe(structure!.expectIndicator.h)
    expect(
      structure!.insetWidth,
      `窗内容宽应为主图渲染宽 30%（${structure!.insetWidth} vs round(${structure!.mainWidth}×0.3)）`,
    ).toBe(Math.round(structure!.mainWidth * 0.3))
    expect(structure!.insetHeight, '窗帧高应按区域宽高比推导（独立重算精确值）').toBe(structure!.expectedInsetHeight)
    expect(structure!.windowClass, '缺省角位应为右下（pos-bottom-right）').toContain('pos-bottom-right')
    expect(structure!.label, '窗标签应按配置渲染').toContain('南部放大')
    // 区域外要素不渲染：世界 176 国远多于窗内要素数（低纬环带窗只保留 bbox 相交要素）
    expect(structure!.insetRegionCount, '小窗只渲染 bbox 与区域相交的要素（远少于全量 176）').toBeLessThan(60)

    // ③ 滚进视口并等滚动静默（探针 / mouse 坐标都是视口坐标；同 ⑨ 的滚动静默口径——
    //    Firefox 的 instant scrollIntoView 异步生效，必须等 scrollY 稳定 ≥300ms）
    await page.evaluate(() => {
      document.getElementById('map-inset')?.scrollIntoView({ block: 'center', behavior: 'instant' })
    })
    await page.waitForFunction(
      () => {
        const w = window as unknown as { __oasScY?: number; __oasScT?: number }
        if (w.__oasScY !== window.scrollY) {
          w.__oasScY = window.scrollY
          w.__oasScT = performance.now()
          return false
        }
        return performance.now() - (w.__oasScT ?? 0) >= 300
      },
      undefined,
      { timeout: 15_000, polling: 60 },
    )

    // ④ 网格探针：小窗可视区内用 shadow elementFromPoint 真实命中语义找中国要素落点。
    //    坐标一律取整且内缩 2px（避开窗缘 / 标签条）——firefox / webkit 的合成 mouse 事件
    //    把坐标量化到整数像素，小数探针点（易落在海岸线边缘像素）在 chromium 可命中而
    //    其余引擎点击即脱靶（实测三引擎差异）；整数点命中即点击点命中，跨引擎口径一致。
    const probe = await page.evaluate(() => {
      const el = document.getElementById('map-inset') as (HTMLElement & { shadowRoot: ShadowRoot }) | null
      if (!el?.shadowRoot) return { found: false, x: 0, y: 0, hits: 0 }
      const insetSvg = el.shadowRoot.querySelector('svg.inset-svg')
      if (!insetSvg) return { found: false, x: 0, y: 0, hits: 0 }
      const r = insetSvg.getBoundingClientRect()
      // 命中判定：窗内中国要素（data-inset=0 + data-key=China）
      const hitChina = (x: number, y: number): boolean => {
        const hit = el.shadowRoot.elementFromPoint(x, y)
        return (
          hit != null &&
          hit.classList.contains('region') &&
          hit.getAttribute('data-inset') === '0' &&
          hit.getAttribute('data-key') === 'China'
        )
      }
      let fallback: { x: number; y: number } | null = null
      const startX = Math.ceil(r.x) + 2
      const startY = Math.ceil(r.y) + 2
      const endX = Math.floor(r.x + r.width) - 2
      const endY = Math.floor(r.y + r.height) - 2
      for (let y = startY; y <= endY; y += 4) {
        for (let x = startX; x <= endX; x += 4) {
          if (!hitChina(x, y)) continue
          // 深内点优先：十字 4 邻域全命中 → 点击坐标 1–2px 漂移不脱靶（边缘命中点点击易飘出）
          if (hitChina(x - 1, y) && hitChina(x + 1, y) && hitChina(x, y - 1) && hitChina(x, y + 1)) {
            return { found: true, x, y, hits: 1 }
          }
          fallback ??= { x, y }
        }
      }
      return fallback ? { found: true, x: fallback.x, y: fallback.y, hits: 1 } : { found: false, x: 0, y: 0, hits: 0 }
    })
    expect(probe.found, `小窗可视区内应能真实命中中国要素（命中格点数 ${probe.hits}）`).toBe(true)

    // ⑤ 宿主侧监听 + 真实点击（steps 插值移动：firefox 合成事件在 shadow SVG 上对无
    //    steps 的瞬移可能不刷新命中，同 ⑨ 的实践）→ detail.inset / insetIndex / key 断言
    await page.evaluate(() => {
      const el = document.getElementById('map-inset') as HTMLElement & { shadowRoot: ShadowRoot }
      const w = window as unknown as { __insetClicks?: Array<Record<string, unknown>> }
      w.__insetClicks = []
      el.addEventListener('oas-region-click', (e) => {
        const d = (e as CustomEvent).detail as Record<string, unknown>
        w.__insetClicks!.push({ key: d.key, inset: d.inset, insetIndex: d.insetIndex })
      })
    })
    await page.mouse.move(probe.x, probe.y, { steps: 4 })
    await page.mouse.click(probe.x, probe.y)
    await page.waitForFunction(
      () => {
        const w = window as unknown as { __insetClicks?: Array<Record<string, unknown>> }
        return (w.__insetClicks?.length ?? 0) >= 1
      },
      undefined,
      { timeout: 10_000 },
    )
    const clicks = await page.evaluate(
      () => (window as unknown as { __insetClicks: Array<Record<string, unknown>> }).__insetClicks,
    )
    expect(clicks.length, '真点应派发恰好一次 oas-region-click').toBe(1)
    expect(clicks[0]!['key'], '小窗内命中应解析到中国要素（detail.key）').toBe('China')
    expect(clicks[0]!['inset'], '小窗点击 detail 应附 inset: true').toBe(true)
    expect(clicks[0]!['insetIndex'], '小窗点击 detail 应附窗序号 insetIndex=0').toBe(0)
  })

  test('⑪ inset 缺省宽随容器宽度变化经 RO 跟随新主图宽（前后比值不变量，禁绝对量跨时序）', async ({ page }) => {
    await page.waitForFunction(
      () => {
        const el = document.getElementById('map-inset') as (HTMLElement & { shadowRoot: ShadowRoot }) | null
        return (el?.shadowRoot?.querySelectorAll('.inset-svg path.region').length ?? 0) > 0
      },
      undefined,
      { timeout: 30_000 },
    )

    interface InsetMeasure {
      mainW: number
      insetW: number
      insetCssW: number
    }
    const measure = (): Promise<InsetMeasure> =>
      page.evaluate((): InsetMeasure => {
        const el = document.getElementById('map-inset')!
        const shadow = el.shadowRoot!
        const mainW = Number(shadow.querySelector('svg.map')!.getAttribute('width'))
        const win = shadow.querySelector<HTMLElement>('.insets .inset')!
        const insetSvg = shadow.querySelector('svg.inset-svg')!
        return {
          mainW,
          insetW: Number(insetSvg.getAttribute('width')),
          insetCssW: parseFloat(getComputedStyle(win).width),
        }
      })

    const before = await measure()
    expect(before.mainW >= 200, '初始主图帧宽应为有效布局宽').toBe(true)
    expect(before.insetW, '初始缺省 inset 宽应为主图渲染宽 30%').toBe(Math.round(before.mainW * 0.3))

    // 改宿主宽度触发 ResizeObserver（observe 宿主本身）→ rAF 合并 update() 重算投影帧
    await page.evaluate(() => {
      const el = document.getElementById('map-inset')!
      const curW = el.getBoundingClientRect().width
      const nextW = Math.max(260, Math.round(curW * 0.62))
      el.style.setProperty('max-width', 'none', 'important')
      el.style.setProperty('width', `${nextW}px`, 'important')
    })
    await expect.poll(async () => (await measure()).mainW, { timeout: 10_000 }).not.toBe(before.mainW)
    const after = await measure()

    expect(after.mainW !== before.mainW, 'resize 后主图渲染宽应已改变').toBe(true)
    expect(after.insetW !== before.insetW, 'resize 后缺省 inset 宽应跟随主图改变').toBe(true)
    expect(after.insetW, '跟随后的 inset 宽仍应为新主图宽的 30%').toBe(Math.round(after.mainW * 0.3))
    // 前后比值不变量：insetW/mainW 前后比例一致、缩放比之比 ≈ 1（不比跨时序绝对 px）
    expect(after.insetW / after.mainW).toBeCloseTo(before.insetW / before.mainW, 2)
    expect(after.insetW / before.insetW / (after.mainW / before.mainW)).toBeCloseTo(1, 2)
    expect(after.insetCssW, '.inset 宿主计算宽与 inset 帧宽一致').toBeCloseTo(after.insetW, 1)
  })
})
