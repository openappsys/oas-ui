// 复核回归：badge bookmark 侧挂（ribbon-direction=left/right）× ribbon-anchor 组合契约。
// 修复前实机勘察（chromium 全 16 组 + RTL 抽样）：侧挂几何被通用锚点规则顶掉——
// 贴边 inset 失效（right:0 → 8px 浮空）、四向 inset 同时非 auto 悬在卡内、inset 0/0 横贯带身；
// direction=down 的 8 锚点不受影响。本 spec 把契约固化为几何断言防止复发：
// 契约见 docs/components/badge.md「缎带方向 × 锚点组合」与组件内 SIDE_MOUNT_ANCHORS。

import { test, expect, type Page } from '@playwright/test'
import { up } from './helpers'

const ANCHORS = ['top', 'right', 'bottom', 'left', 'top-left', 'top-right', 'bottom-left', 'bottom-right'] as const
type Anchor = (typeof ANCHORS)[number]

/** 契约表（镜像组件 SIDE_MOUNT_ANCHORS）：direction=left 物理贴右缘 → 同侧 right 系折算纵向 */
const SIDE_MAP: Record<'left' | 'right', Partial<Record<Anchor, 'top' | 'center' | 'bottom'>>> = {
  left: { right: 'center', 'top-right': 'top', 'bottom-right': 'bottom' },
  right: { left: 'center', 'top-left': 'top', 'bottom-left': 'bottom' },
}

/** 侧挂×anchor 契约的全部组合与矛盾回落组（与单测矩阵同源） */
const SIDE_COMBOS: Array<{ d: 'left' | 'right'; a: Anchor }> = (['left', 'right'] as const).flatMap((d) =>
  ANCHORS.map((a) => ({ d, a })),
)

interface Geom {
  host: { w: number; h: number }
  ribbon: { x: number; y: number; w: number; h: number; right: number; bottom: number }
  text: { l: number; r: number; t: number; b: number } | null
  anchorClasses: string[]
  directionClass: string
  verticalClass: string
  warnings?: string[]
}

/** 在页面上挂一组 bookmark 缎带 fixture 并量测几何（host 相对坐标，浮点截断） */
async function measure(page: Page, combos: string[], rtl = false): Promise<Record<string, Geom>> {
  return page.evaluate(
    ({ combos, rtl, anchors }) => {
      const root = document.getElementById('ribbon-contract-fixtures')!
      root.innerHTML = ''
      if (rtl) root.setAttribute('dir', 'rtl')
      else root.removeAttribute('dir')
      const out: Record<string, Geom> = {}
      const near = (v: number, digits = 2) => Number(v.toFixed(digits))
      for (const label of combos) {
        // label 形如 "down+top-right" / "left" / "left+top-left+vertical:top"
        const [d, a, v] = label.split('+')
        const host = document.createElement('oas-badge')
        host.dataset.label = label
        host.setAttribute('ribbon', '')
        host.setAttribute('text', 'NEW')
        host.setAttribute('ribbon-form', 'bookmark')
        host.setAttribute('ribbon-direction', d!)
        if (a) host.setAttribute('ribbon-anchor', a)
        if (v?.startsWith('vertical:')) host.setAttribute('ribbon-vertical', v.slice(9))
        const card = document.createElement('div')
        card.className = 'fixture-card'
        host.appendChild(card)
        root.appendChild(host)
      }
      for (const label of combos) {
        const host = root.querySelector(`oas-badge[data-label="${label}"]`)!
        const rb = host.shadowRoot!.querySelector<HTMLElement>('.ribbon')!
        const tr = rb.querySelector<HTMLElement>('.ribbon-text')
        const hr = host.getBoundingClientRect()
        const rr = rb.getBoundingClientRect()
        const trr = tr?.getBoundingClientRect()
        out[label] = {
          host: { w: near(hr.width), h: near(hr.height) },
          ribbon: {
            x: near(rr.left - hr.left),
            y: near(rr.top - hr.top),
            w: near(rr.width),
            h: near(rr.height),
            right: near(rr.right - hr.right),
            bottom: near(rr.bottom - hr.bottom),
          },
          text: trr
            ? {
                l: near(trr.left - rr.left),
                r: near(rr.right - trr.right),
                t: near(trr.top - rr.top),
                b: near(rr.bottom - trr.bottom),
              }
            : null,
          anchorClasses: anchors.filter((x) => rb.classList.contains(`anchor-${x}`)).map((x) => `anchor-${x}`),
          directionClass: ['down', 'left', 'right'].find((x) => rb.classList.contains(`direction-${x}`)) ?? '',
          verticalClass: ['top', 'bottom'].find((x) => rb.classList.contains(`vertical-${x}`)) ?? '',
        }
      }
      return out
    },
    { combos, rtl, anchors: ANCHORS },
  )
}

/** 建量测容器（多次复用，固定位）；等组件升级完成 */
async function setup(page: Page): Promise<void> {
  await page.goto('/components/badge.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-badge[ribbon] oas-card')
  await page.evaluate(() => {
    if (document.getElementById('ribbon-contract-fixtures')) return
    const root = document.createElement('div')
    root.id = 'ribbon-contract-fixtures'
    root.style.cssText =
      'position:absolute;left:16px;top:16px;width:960px;display:flex;flex-wrap:wrap;gap:24px;z-index:9;'
    document.body.appendChild(root)
    const style = document.createElement('style')
    style.textContent =
      '.fixture-card{width:180px;height:110px;border:1px solid var(--oas-color-border);background:var(--oas-color-bg-elevated);}'
    document.head.appendChild(style)
  })
}

test('bookmark 侧挂 × anchor：同侧锚点折算纵向贴顶/居中/贴底，矛盾组合回落方向默认位', async ({ page }) => {
  await setup(page)
  const labels = SIDE_COMBOS.map((c) => `${c.d}+${c.a}`)
  const g = await measure(page, labels)
  for (const { d, a } of SIDE_COMBOS) {
    const m = g[`${d}+${a}`]!
    const mapped = SIDE_MAP[d]![a] // 同侧折算值；undefined = 矛盾回落
    const mountRight = d === 'left' // left 贴右缘 / right 贴左缘（物理，RTL 不翻转）
    // 高度恒 32px（一行文字侧挂条，杜绝 over-constrained 拉伸）
    expect(m.ribbon.h, `${d}+${a} 高度`).toBe(32)
    // 锚点类不落 DOM（侧挂时 anchor 语义被折算/忽略）
    expect(m.anchorClasses, `${d}+${a} 无 anchor 类`).toEqual([])
    expect(m.directionClass, `${d}+${a} 方向类`).toBe(d)
    // 挂载侧物理贴边（flush 0px）
    if (mountRight) expect(m.ribbon.right, `${d}+${a} 贴右缘`).toBe(0)
    else expect(m.ribbon.x, `${d}+${a} 贴左缘`).toBe(0)
    // 纵向：同侧折算贴顶/贴底/居中；矛盾回落居中（方向默认位）
    const vert = mapped ?? 'center'
    if (vert === 'top') expect(m.ribbon.y, `${d}+${a} 贴顶`).toBe(0)
    else if (vert === 'bottom') expect(m.ribbon.bottom, `${d}+${a} 贴底`).toBe(0)
    else expect(Math.abs(m.ribbon.y - (m.host.h - 32) / 2), `${d}+${a} 垂直居中`).toBeLessThanOrEqual(1)
    // 文字不被燕尾尖角裁切：避让 12px 尖角区（left 尖角在左端 / right 镜像）
    if (d === 'left') expect(m.text!.l, `${d}+${a} 文字让开左端尖角`).toBeGreaterThanOrEqual(11)
    else expect(m.text!.r, `${d}+${a} 文字让开右端尖角`).toBeGreaterThanOrEqual(11)
  }
  // 矛盾回落时 ribbon-vertical 兼容行为照旧（不被 anchor 误清）
  const gv = await measure(page, ['left+top-left+vertical:top'])
  expect(gv['left+top-left+vertical:top']!.verticalClass).toBe('top')
  expect(gv['left+top-left+vertical:top']!.ribbon.y).toBe(0)
})

test('bookmark direction=down：8 锚点行为零回归（anchor 类写入 + 角/边中几何不变）', async ({ page }) => {
  await setup(page)
  const labels = ANCHORS.map((a) => `down+${a}`)
  const g = await measure(page, labels)
  for (const a of ANCHORS) {
    const m = g[`down+${a}`]!
    // anchor 类照旧写入、方向类不写（down 不写标记）、高度恒 56
    expect(m.anchorClasses, `down+${a}`).toEqual([`anchor-${a}`])
    expect(m.directionClass).toBe('')
    expect(m.ribbon.h, `down+${a} 高度`).toBe(56)
    // 角锚点：8px 预置贴角（var(--oas-space-2)），translate 合成为 0
    const corner = a.includes('-')
    if (corner) {
      const topSide = a.startsWith('top')
      const leftSide = a.endsWith('left')
      if (topSide) expect(m.ribbon.y, `down+${a} 贴角上`).toBe(8)
      else expect(m.ribbon.bottom, `down+${a} 贴角下`).toBe(-8)
      if (leftSide) expect(m.ribbon.x, `down+${a} 贴角左`).toBe(8)
      else expect(m.ribbon.right, `down+${a} 贴角右`).toBe(-8)
    } else {
      // 边中锚点：top/bottom 横向居中（inset 0/0 + margin auto + fit-content），
      // left/right 贴对应边 8px（inset-inline-*: var(--oas-space-2)）；
      // 纵向统一 8px 预置（top/bottom）或 50% 命中（left/right）+ 半高 translate（-50%，56px 半高 28px）合成
      if (a === 'top' || a === 'bottom') {
        const mid = m.ribbon.x + m.ribbon.w / 2
        expect(Math.abs(mid - m.host.w / 2), `down+${a} 边中横向居中`).toBeLessThanOrEqual(1)
        if (a === 'top') expect(m.ribbon.y, 'down+top translate 合成').toBeCloseTo(-20, 1)
        else expect(m.ribbon.bottom, 'down+bottom translate 合成').toBeCloseTo(-36, 1)
      } else if (a === 'left') {
        expect(m.ribbon.x, 'down+left 贴左缘 8px').toBeCloseTo(8, 1)
        expect(m.ribbon.y, 'down+left 垂直居中').toBeCloseTo(m.host.h / 2 - 28, 1)
      } else {
        expect(m.ribbon.right, 'down+right 贴右缘 8px').toBeCloseTo(-8, 1)
        expect(m.ribbon.y, 'down+right 垂直居中').toBeCloseTo(m.host.h / 2 - 28, 1)
      }
    }
    // 文字落在实体带身内（顶边垂挂 40px 宽、V 缺口在底端 28%）
    expect(m.text!.t).toBeGreaterThanOrEqual(2)
    expect(m.text!.l).toBeGreaterThanOrEqual(3)
  }
})

test('RTL：侧挂物理方向不翻转（left 仍贴右缘 / right 仍贴左缘），契约映射不变', async ({ page }) => {
  await setup(page)
  const labels = ['left', 'right', 'left+top-right', 'right+top-left', 'left+top-left']
  const g = await measure(page, labels, true)
  const base = await measure(page, labels)
  for (const label of labels) {
    const r = g[label]!
    const l = base[label]!
    // RTL 与 LTR 几何完全一致（物理方向语义，host 相对坐标不翻转）
    expect(r.ribbon, `RTL ${label} 几何不变`).toEqual(l.ribbon)
    expect(r.directionClass).toBe(l.directionClass)
  }
  // 显式复核两个代表组合的物理贴边
  expect(g['left']!.ribbon.right).toBe(0)
  expect(g['right']!.ribbon.x).toBe(0)
})

test('dark 主题：契约组合几何与 light 一致（token 切换不影响定位）', async ({ page }) => {
  await setup(page)
  const labels = ['left', 'left+top-right', 'left+top-left', 'right+bottom-left', 'down+top-right']
  const light = await measure(page, labels)
  // 记录 light 下卡片背景（证明后续 dark 真的切了 token）
  const lightCardBg = await page.evaluate(
    () => getComputedStyle(document.querySelector('.fixture-card')!).backgroundColor,
  )
  await page.evaluate(() => document.documentElement.classList.add('dark'))
  const darkCardBg = await page.evaluate(
    () => getComputedStyle(document.querySelector('.fixture-card')!).backgroundColor,
  )
  expect(darkCardBg, 'dark token 已生效').not.toBe(lightCardBg)
  const dark = await measure(page, labels)
  for (const label of labels) {
    expect(dark[label]!.ribbon, `dark ${label} 几何与 light 一致`).toEqual(light[label]!.ribbon)
  }
  await page.screenshot({ path: 'test-results/badge-anchor-direction-dark.png', fullPage: false })
  await page.evaluate(() => document.documentElement.classList.remove('dark'))
})
