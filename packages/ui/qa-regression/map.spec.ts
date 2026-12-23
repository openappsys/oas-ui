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
