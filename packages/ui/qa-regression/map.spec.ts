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
