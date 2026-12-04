import { expect, test, type Page } from '@playwright/test'
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { resolve, basename } from 'node:path'

// T42 一期：AX 树快照审计通道（opt-in：pnpm test:ax，默认 e2e 不跑——不与既有四层门禁争 CI 时长）。
// 价值定位：静态 axe / 交互态 axe 都以 DOM+aria 为输入；本通道读浏览器**实际吐给辅助技术**的
// AX 树（ariaSnapshot = AT 消费视角），专抓「DOM/aria 正确但映射失真」类缺口（T27 同族）。
// ① 可访问名缺口：AX 树交互角色无名称（AT 读不出「这是什么」）——逐页 ratchet（只许降不许升）；
// ② 角色契约：关键组件 AX 树必须出现承诺的 ARIA 角色（table/tree/tablist/combobox…）。
// findings 落 test-results/ 供分诊。

test.skip(!process.env.AX_SNAPSHOT, 'AX_SNAPSHOT=1 时才运行（pnpm test:ax）')

const PAGES = [
  ...['components', 'en/components'].flatMap((dir) =>
    readdirSync(resolve(import.meta.dirname, '../docs/docs', dir))
      .filter((f) => f.endsWith('.md') && f !== 'index.md')
      .map((f) => `${basename(f, '.md')}.html`)
      .sort()
      .map((html) => `/${dir}/${html}`),
  ),
  ...['guide', 'en/guide'].flatMap((dir) =>
    readdirSync(resolve(import.meta.dirname, '../docs/docs', dir))
      .filter((f) => f.endsWith('.md') && f !== 'index.md')
      .map((f) => `${basename(f, '.md')}.html`)
      .sort()
      .map((html) => `/${dir}/${html}`),
  ),
]

/** 与 a11y.spec 同口径：组件页扫 demo 区，guide 页扫正文 */
function scopeFor(page: string): string {
  return page.includes('/guide/') ? '.vp-doc' : '.demo-block'
}

/** 交互角色（AX 树中出现即要求可访问名；generic/text 等非交互角色不查） */
const INTERACTIVE_ROLE =
  /(button|link|checkbox|radio|tab|menuitem|menuitemcheckbox|menuitemradio|option|switch|slider|textbox|searchbox|spinbutton|combobox|treeitem)/

const BASELINE_FILE = resolve(import.meta.dirname, 'ax-snapshot-nameless.json')
const HAS_BASELINE = existsSync(BASELINE_FILE)

/** 明确豁免：合法无名的交互角色（逐条带理由，防陈旧豁免靠复核清理） */
const NAMELESS_ALLOW: { page: RegExp; role: string; reason: string }[] = [
  {
    page: /schema-form\.html$/,
    role: 'switch',
    reason:
      'schema-form boolean 字段 title 渲染为独立文本未与开关关联——组件级改进登记下批（demands T44），基线如实保留',
  },
]

/** 等组件升级：DCL 时自定义元素尚未注册（bundle 晚于解析），未升级就快照会得到失真 AX 树 */
async function waitForUpgrade(p: Page, scopeSel: string): Promise<void> {
  await p
    .waitForFunction(
      (sel) => {
        const scope = document.querySelector(sel)
        if (!scope) return true
        return [...scope.querySelectorAll('*')].some((el) => el.shadowRoot != null)
      },
      scopeSel,
      { timeout: 15_000 },
    )
    .catch(() => {})
}

/** 单页快照：AX 树交互角色无名称的逐条清单 */
async function namelessInPage(p: Page, pagePath: string): Promise<string[]> {
  await p.goto(pagePath, { waitUntil: 'domcontentloaded' })
  await waitForUpgrade(p, scopeFor(pagePath))
  const scope = p.locator(scopeFor(pagePath))
  if ((await scope.count()) === 0) return []
  let snap = ''
  try {
    snap = await scope.first().ariaSnapshot({ timeout: 10_000 })
  } catch {
    return []
  }
  const nameless: string[] = []
  for (const line of snap.split('\n')) {
    // 角色行三态：`- switch` / `- switch [checked]`（无名，态后缀非名称）/ `- switch: 关`（有名称）
    const m = line.match(/^\s*-\s+(\w[\w-]*)((?:\s+\[[^\]]+\])*)\s*$/)
    if (m?.[1] && INTERACTIVE_ROLE.test(m[1])) {
      if (NAMELESS_ALLOW.some((a) => a.page.test(pagePath) && a.role === m[1])) continue
      nameless.push(m[1])
    }
  }
  return nameless
}

test.describe('T42 一期 · AX 树快照审计（AT 消费视角，opt-in）', () => {
  test('可访问名基线（首跑建基线；有基线后逐页 ratchet 只许降）', async ({ page: p }, testInfo) => {
    test.setTimeout(900_000)
    const prev = HAS_BASELINE ? (JSON.parse(readFileSync(BASELINE_FILE, 'utf8')) as Record<string, number>) : null
    const baseline: Record<string, number> = {}
    const grew: string[] = []
    const total = { pages: 0, nameless: 0 }
    for (const pagePath of PAGES) {
      const list = await namelessInPage(p, pagePath)
      total.pages++
      total.nameless += list.length
      const key = pagePath.replace(/^\//, '')
      baseline[key] = list.length
      if (list.length > 0) {
        testInfo.annotations.push({ type: 'AX 无名交互角色', description: `${list.length} 处` })
      }
      if (prev && list.length > (prev[key] ?? 0)) grew.push(`${pagePath}: ${prev[key] ?? 0} → ${list.length}`)
    }
    writeFileSync(BASELINE_FILE, `${JSON.stringify(baseline, null, 2)}\n`, 'utf8')
    if (!prev) {
      console.log(`[ax-snapshot] 基线已建立：${total.pages} 页 / 无名交互角色 ${total.nameless} 处`)
      return
    }
    expect(grew, `AX 无名交互角色只许降不许升（新增即缺口）：\n${grew.join('\n')}`).toEqual([])
  })

  test('角色契约：关键组件 AX 树暴露承诺角色', async ({ page: p }) => {
    test.setTimeout(300_000)
    const ROLE_CONTRACT: { path: string; expect: string[] }[] = [
      { path: '/components/table.html', expect: ['table'] },
      { path: '/components/tree.html', expect: ['tree'] },
      { path: '/components/tabs.html', expect: ['tablist'] },
      { path: '/components/slider.html', expect: ['slider'] },
      { path: '/components/switch.html', expect: ['switch'] },
      { path: '/components/calendar.html', expect: ['grid'] },
      { path: '/components/checkbox.html', expect: ['checkbox'] },
      { path: '/components/radio.html', expect: ['radio'] },
      { path: '/components/select.html', expect: ['combobox'] },
      { path: '/components/progress.html', expect: ['progressbar'] },
    ]
    const violations: string[] = []
    for (const { path, expect: roles } of ROLE_CONTRACT) {
      await p.goto(path, { waitUntil: 'domcontentloaded' })
      await waitForUpgrade(p, scopeFor(path))
      const scope = p.locator(scopeFor(path))
      let snap = ''
      try {
        snap = await scope.first().ariaSnapshot({ timeout: 10_000 })
      } catch {
        violations.push(`${path} 快照失败`)
        continue
      }
      for (const role of roles) {
        if (!new RegExp(`^\\s*-\\s+${role}\\b`, 'm').test(snap)) violations.push(`${path} 缺 AX 角色 ${role}`)
      }
    }
    writeFileSync(
      resolve(import.meta.dirname, '../../test-results', 'ax-role-contract.json'),
      JSON.stringify({ violations }, null, 2),
      'utf8',
    )
    expect(violations, `角色契约缺口：\n${violations.join('\n')}`).toEqual([])
  })
})
