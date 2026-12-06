import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import { perceptualContrast, relativeLuminance } from '../theme/oklab'

/**
 * 交互态 axe 审计（静态 a11y.spec.ts 的补集）：静态扫描只看页面默认态——打开的对话框、
 * 展开的下拉、点选后的选中/错误态都不在其扫描对象里（浮层面板要么未渲染、要么 hidden）。
 * 本 spec 逐 demo 触发一次真实点击，再对「点击后的 DOM」跑同一套 axe 规则，把交互态补进门禁。
 *
 * 范围与取舍（都有意为之，不是遗漏）：
 * - 只扫 zh 组件页：en 页渲染的是同一批组件（demo 结构同构、axe 规则与文本语言无关），
 *   全量翻倍只增加时长不增加发现面；guide 页的配方 demo 同理复用组件页覆盖。
 * - 每 demo 只点第一个可用触发器：浮层类 demo 的首个触发器即打开面板；点选类 demo
 *   （switch/checkbox/tabs/rate）任意点击都产生可扫的交互态。cap 6 个 demo 控制时长。
 * - 扫描域 = .demo-block（axe 穿透 open shadow root——浮层面板渲染在组件自身 shadow 内
 *   即被覆盖）+ [data-oas-modal-portal]（append-to 传送门宿主，面板挂在 body 级）
 *   + oas-message / oas-notification（toast 挂载在 body 级 stack，无稳定容器选择器，
 *   按组件标签名纳入）。hover 触发的 tooltip 不在本通道（点击触发面已覆盖高风险形态）。
 * - light/dark 双主题都扫：暗色是另一套 token，交互态（错误/选中/禁用）在暗色下同样看守。
 * - 感知对比度沿用静态 spec 的三档硬闸（<60/<45/<30 零容忍，无 ratchet——交互态没有
 *   「存量基线」可言，首次进闸即要求清零）；serious/critical 违规零容忍，误报节点走
 *   节点级豁免台账（必须实际命中，陈旧即红）。
 */
const PAGES = readdirSync(resolve(import.meta.dirname, '../docs/docs/components'))
  .filter((f) => f.endsWith('.md') && f !== 'index.md')
  .map((f) => `/components/${basename(f, '.md')}.html`)
  .sort()

const UPDATE_BASELINE = process.env.CONTRAST_BASELINE === 'update'
// 每页 demo 扫描上限：首轮 6 时全扫页面仅 24%（review 实抓虚拟 select 缺陷藏在第 34 个
// demo）；cap 12 全扫页面 56%——仍是抽样（100% 全扫时长不可接受），深页漏扫的补偿是
// CHUNKED_DEMO_PAGES：高危页全量扫描 + 按片拆分单测时长（覆盖不变，单测不再撞超时）
const MAX_DEMOS_PER_PAGE = 12
// 分片页 → 片数：覆盖不变（每片各扫一段，合起来 = 全量），只把单测时长按片数均摊。
// select 45 demo 全扫切 3 片（满载单测 6 分钟级被慢机顶穿）；calendar 23 demo 交互态
// 单测在 2 核满载 runner 上以 480s 预算仍触限两次（CI run 2230 分片 2，page.evaluate
// 撞满）——拆片降单片负载，而不是再抬预算
const CHUNKED_DEMO_PAGES = new Map<string, number>([
  ['select.html', 3],
  ['calendar.html', 3],
])

/**
 * 每页「指定锚点」demo 追加扫描（M-缺口5）：cap 抽样按 demo 索引取前 N 个——深页
 * （如 table 77 个 demo）的新增/靠后 demo 永远扫不到，且索引会随 demo 增删漂移。
 * 按组件 id 锚定所在 demo-block（不受索引漂移影响）：登记页追加扫描这些锚点；
 * 锚点失配（demo 删除/改名）计数落盘 info 字段（与 clickFailures 同口径，不硬红）。
 * 锚点可指定 triggerSel + 手势：表格类 demo 的交互在组件 shadow 内（表头排序 / 树形
 * 展开 / 双击编辑），通用 TRIGGER_SELECTOR（body 首个按钮类宿主）命中不了——特化
 * 触发器用穿透 shadow 的 CSS 选择器，让交互态（排序标记 / aria-busy 占位 / 编辑态
 * 错误条）真正进入扫描域。
 */
const EXTRA_ANCHOR_DEMOS: Record<
  string,
  readonly { anchor: string; triggerSel: string; gesture?: 'click' | 'dblclick' }[]
> = {
  // table 三件套 demo（位于第 17/32/40 个 demo，超出 cap 12 抽样窗口）
  'table.html': [
    { anchor: '#table-sorter', triggerSel: 'oas-table thead th[part="header"]' },
    { anchor: '#table-tree-lazy', triggerSel: 'oas-table tbody tr.row button.toggle' },
    { anchor: '#table-edit-rules', triggerSel: 'oas-table td[data-col="code"]', gesture: 'dblclick' },
  ],
}

/** 可点击触发器候选：按钮类（host 无 href 的 oas-button / 原生 button / role=button）
 *  + 浮层宿主类（select/cascader/date/time/tree-select 点击即开面板）
 *  + 开关类（switch/checkbox/radio 点击即产生选中/切换态）
 *  ⚠️ 必须限定在 .demo-block__body 内：DemoBlock 自身的 chrome（header extra 的展开/收起钮、
 *  footer 代码区的复制钮）也是 button——误点会把语法高亮代码区展开进扫描域，语法色对比度
 *  违规逐 demo 累积（实测 code-button 29→69 递增、light/dark 同值），全是测量伪影非组件缺陷 */
const TRIGGER_SELECTOR = [
  'oas-button:not([href]):not([disabled])',
  'button:not([disabled]):not(.demo-block__toggle)',
  '[role="button"]:not([disabled])',
  'oas-select',
  'oas-cascader',
  'oas-date-picker',
  'oas-time-picker',
  'oas-tree-select',
  // combobox/auto-complete 宿主：点击即开下拉（虚拟 demo 的 activedescendant 态由此产生）
  'oas-combobox',
  'oas-auto-complete',
  'oas-switch',
  'oas-checkbox',
  'oas-radio',
].join(',')

// 定时追加/自动播放型 demo 与静态 spec 同清单：goto 前 hook、扫描前冻结（测量确定性）
const TIMER_FROZEN_PAGES = new Set(['log.html', 'carousel.html'])

// ---------- ratio ratchet 的基线：直接复用静态 spec 的 a11y-contrast-baseline.json ----------
// 静态基线的 ratio 是「默认态整页 demos」的计数——交互扫描的默认态节点与它同源，交互新增
// 节点（浮层/选中/错误提示）携带真债务时必然突破基线+容差。key 规则与静态 spec 同构：
// zh 组件页用 basename；暗色在 key 后加 ::dark。容差同静态（carousel 自动轮播态给 6）。
const BASELINE_FILE = resolve(import.meta.dirname, 'a11y-contrast-baseline.json')
const CONTRAST_BASELINE = JSON.parse(readFileSync(BASELINE_FILE, 'utf8')) as {
  pages: Record<string, { ratio?: number }>
}
const CONTRAST_TOLERANCE = 3
// carousel 按新扫描窗口重标（review 实抓：cap 12 后每轮累计节点上升，6 不够）
const PAGE_TOLERANCE: Record<string, number> = { 'carousel.html': 14 }
function ratioBaseline(pagePath: string, theme: 'light' | 'dark'): number {
  const key = basename(pagePath)
  return CONTRAST_BASELINE.pages[theme === 'dark' ? `${key}::dark` : key]?.ratio ?? 0
}

// ---------- 感知对比度评分（与 a11y.spec.ts 同口径：oklab 感知分，三档硬闸） ----------
function hexToRgb(hex: string): [number, number, number] | null {
  const m = hex.trim().match(/^#([0-9a-f]{6})$/i)
  if (!m) return null
  const n = parseInt(m[1]!, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function scoreOf(fg: string, bg: string): number | null {
  const f = hexToRgb(fg)
  const b = hexToRgb(bg)
  if (!f || !b) return null
  return Math.abs(perceptualContrast(relativeLuminance(f), relativeLuminance(b)))
}

interface ContrastSample {
  target: string
  fg: string
  bg: string
  score: number
}

interface AxeNodeLike {
  target: unknown
  any: Array<{ data?: { fgColor?: unknown; bgColor?: unknown } }>
  failureSummary?: string
}
interface AxeRuleLike {
  id: string
  impact: string | null
  help: string
  nodes: AxeNodeLike[]
}
interface AxeResultsLike {
  violations: AxeRuleLike[]
  passes: AxeRuleLike[]
  incomplete: AxeRuleLike[]
}

function flattenTarget(target: unknown): string[] {
  if (Array.isArray(target)) return target.flatMap((v) => flattenTarget(v))
  return [String(target)]
}

/** 从 axe 结果抽取交互态对比度样本与违规数（禁用色豁免与静态 spec 同口径） */
function collectContrast(
  results: AxeResultsLike,
  disabledFg: string,
): {
  samples: ContrastSample[]
  ratio: number
  exempt: number
  skipped: number
} {
  const samples: ContrastSample[] = []
  let ratio = 0
  let exempt = 0
  let skipped = 0
  const exemptEnabled = disabledFg !== '' && disabledFg !== '__missing__'
  const isExempt = (fg: string, bg: string): boolean =>
    exemptEnabled && (fg.toLowerCase() === disabledFg.toLowerCase() || isFadedDisabled(fg, bg, disabledFg))
  for (const rule of [...results.violations, ...results.passes, ...results.incomplete]) {
    if (rule.id !== 'color-contrast') continue
    for (const node of rule.nodes) {
      const d = node.any[0]?.data
      const fg = typeof d?.fgColor === 'string' ? d.fgColor : ''
      const bg = typeof d?.bgColor === 'string' ? d.bgColor : ''
      if (isExempt(fg, bg)) {
        exempt++
        continue
      }
      const s = fg && bg ? scoreOf(fg, bg) : null
      if (s == null) {
        skipped++
        continue
      }
      samples.push({
        target: (Array.isArray(node.target) ? node.target.join(' ') : String(node.target)).slice(0, 160),
        fg,
        bg,
        score: Math.round(s * 100) / 100,
      })
    }
  }
  // ratio 只数 violations（与静态 spec 同口径）——passes/incomplete 里同 id 规则会再次出现，
  // 混数会把 3 条真违规放大成 146（首跑实抓）
  for (const rule of results.violations) {
    if (rule.id !== 'color-contrast') continue
    ratio += rule.nodes.filter((n) => {
      const d = n.any[0]?.data
      const fg = typeof d?.fgColor === 'string' ? d.fgColor : ''
      const bg = typeof d?.bgColor === 'string' ? d.bgColor : ''
      return !isExempt(fg, bg)
    }).length
  }
  return { samples, ratio, exempt, skipped }
}

/** 禁用态文字淡化合成判定（与静态 spec 同口径）：disabled 色按透明度 0.4~1.0 与底色混合可命中即豁免 */
function isFadedDisabled(fg: string, bg: string, disabled: string): boolean {
  const f = hexToRgb(fg)
  const b = hexToRgb(bg)
  const d = hexToRgb(disabled)
  if (!f || !b || !d) return false
  for (let a = 0.4; a <= 1.0001; a += 0.05) {
    const mix = d.map((v, i) => v * a + b[i]! * (1 - a))
    if (f.every((v, i) => Math.abs(v - mix[i]!) <= 2)) return true
  }
  return false
}

/** 读当前主题的禁用文字色原始值（fail-safe：取不到/格式非法返回哨兵，调用方必须红灯） */
async function disabledTextColor(page: Page): Promise<string> {
  return page.evaluate(() => {
    const raw = getComputedStyle(document.documentElement).getPropertyValue('--oas-color-text-disabled').trim()
    const hex = raw.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)
    if (hex) {
      const h = hex[1]!
      const full =
        h.length === 3
          ? h
              .split('')
              .map((c) => c + c)
              .join('')
          : h
      return `#${full.toLowerCase()}`
    }
    const rgb = raw.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/i)
    if (rgb) {
      return `#${rgb
        .slice(1, 4)
        .map((n) => Number(n).toString(16).padStart(2, '0'))
        .join('')}`
    }
    return '__missing__'
  })
}

/** 等 DOM 静止（无变更 250ms，最长 cap）——与静态 spec 同机制 */
async function waitForStableDom(page: Page, capMs = 1500): Promise<void> {
  await page.evaluate(
    (cap) =>
      new Promise<void>((res) => {
        const done = () => {
          observer.disconnect()
          clearTimeout(hard)
          clearTimeout(timer)
          res()
        }
        const observer = new MutationObserver(() => {
          clearTimeout(timer)
          timer = setTimeout(done, 250)
        })
        const hard = setTimeout(done, cap)
        let timer = setTimeout(done, 250)
        observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true })
      }),
    capMs,
  )
}

interface FrozenWindow {
  __oasA11yIntervals?: number[]
}

async function hookTimers(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as FrozenWindow & { setInterval: typeof window.setInterval }
    w.__oasA11yIntervals = []
    const orig = w.setInterval.bind(window)
    w.setInterval = ((fn: TimerHandler, ms?: number, ...args: unknown[]) => {
      const id = orig(fn, ms, ...(args as []))
      w.__oasA11yIntervals!.push(id)
      return id
    }) as typeof w.setInterval
  })
}

async function freezeTimers(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as FrozenWindow
    for (const id of w.__oasA11yIntervals ?? []) clearInterval(id)
    w.__oasA11yIntervals = []
  })
  await waitForStableDom(page)
}

// ---------- 节点级豁免台账（误报白名单：规则保持启用，只剔除证明为误报的指定节点） ----------
interface NodeRuleExemption {
  rule: string
  target: RegExp
  summary: RegExp
  /** 该豁免适用的页面（basename 级正则）：活性断言只在登记页执行，其它页跳过 */
  page: RegExp
  /** 被校验的 IDREF 属性名（缺省 aria-controls；activedescendant 类误报显式指定） */
  attr?: string
  /** 引用方（携带该属性的节点）必须在哪个宿主组件 shadow 内；light DOM 引用方省略 */
  refHostTag?: string
  /** 目标（被引用的 id 节点）必须在哪个宿主组件 shadow 内；light DOM 目标省略 */
  targetHostTag?: string
  /** 豁免节点所属 demo 的稳定标记（light DOM 选择器）：分片页面据此判断本片是否负责活性断言 */
  demoMarker?: string
  reason: string
}
// 三条都是同一类 axe 已知误报：aria-controls 指向另一棵树（跨 shadow/跨树）里的面板 id——
// axe 静态分析不跨树解析 IDREF（与静态 a11y.spec 的 stepper 豁免同源；stepper 在默认态就炸
// 所以静态早已登记，popconfirm/app-bar 面板关闭时 display:none 不进 a11y 树、引用检查被跳过，
// 打开态才暴露——由本 spec 兜住）。真实性校验见 verifyExemptedRefs。
const NODE_EXEMPTIONS: NodeRuleExemption[] = [
  {
    rule: 'aria-valid-attr-value',
    target: /^#oas-stepper-[0-9a-z]+-tab-\d+$/,
    summary: /^Fix all of the following:\s+Invalid ARIA attribute value: aria-controls="([^"]+)"/,
    page: /stepper\.html$/,
    refHostTag: 'oas-stepper',
    reason:
      'stepper tab 的 aria-controls 指向 light DOM 的 oas-stepper-panel，axe 不跨树解析 IDREF（实测目标存在；静态 spec 同款豁免）',
  },
  {
    rule: 'aria-valid-attr-value',
    // axe 的 target 末段可能是完整路径（如 #pc-basic > oas-button[aria-controls="…"][type="danger"]），
    // 锚定 oas-button[aria-controls=…] 形态起点（summary + verifyExemptedRefs 双保险兜放行面）
    target: /(^|\s|>)oas-button\[aria-controls="oas-popconfirm-pop-[0-9a-z]+"/,
    summary: /Invalid ARIA attribute value: aria-controls="(oas-popconfirm-pop-[0-9a-z]+)"/,
    page: /popconfirm\.html$/,
    targetHostTag: 'oas-popconfirm',
    reason:
      'popconfirm 触发器（light DOM 宿主）的 aria-controls 指向 oas-popconfirm shadow 内面板，axe 不跨树解析 IDREF（实测目标存在）',
  },
  {
    rule: 'aria-valid-attr-value',
    target: /^button\[aria-controls="side-drawer"\]$/,
    summary: /Invalid ARIA attribute value: aria-controls="(side-drawer)"/,
    page: /app-bar\.html$/,
    refHostTag: 'oas-app-bar',
    reason:
      'app-bar 菜单钮（shadow 内）的 aria-controls 指向 light DOM 的 oas-drawer#side-drawer，axe 的 shadow 作用域内解析不到跨树 IDREF（实测目标存在）',
  },
  {
    rule: 'aria-valid-attr-value',
    // select 虚拟模式：activedescendant 指向 vlist shadow 内选项行（跨树 IDREF，同 stepper 族）；
    // axe 实测 critical（10k 选项虚拟 demo，cap 外首扫）
    target: /\.trigger/,
    summary: /Invalid ARIA attribute value: aria-activedescendant="([^"]+)"/,
    page: /^select\.html$/,
    attr: 'aria-activedescendant',
    refHostTag: 'oas-select',
    targetHostTag: 'oas-virtual-list',
    // 万级选项虚拟滚动 demo（非 cap 窗口内的深页 demo）：分片扫描时由包含它的那片负责活性断言
    demoMarker: '#select-virtual',
    reason:
      'select 虚拟模式触发器的 aria-activedescendant 指向 oas-virtual-list shadow 内选项行，axe 不跨树解析 IDREF（目标真实存在，选项随键盘流高亮）。AT 跨 shadow 播报为已知缺口（NVDA ㊴ 实测不解析，需求单登记）——豁免仅覆盖 axe 静态误报，不掩盖读屏缺口',
  },
  {
    rule: 'aria-valid-attr-value',
    // combobox 虚拟模式：activedescendant 指向 vlist shadow 内选项行（跨树 IDREF，同 select 族）
    target: /^input/,
    summary: /Invalid ARIA attribute value: aria-activedescendant="([^"]+)"/,
    page: /^combobox\.html$/,
    attr: 'aria-activedescendant',
    refHostTag: 'oas-combobox',
    targetHostTag: 'oas-virtual-list',
    reason:
      'combobox 虚拟模式输入框的 aria-activedescendant 指向 oas-virtual-list shadow 内选项行，axe 不跨树解析 IDREF（目标真实存在，选项随键盘流高亮）。AT 跨 shadow 播报为已知缺口（NVDA ㊴ 实测不解析，需求单登记）——豁免仅覆盖 axe 静态误报，不掩盖读屏缺口',
  },
  {
    rule: 'aria-valid-attr-value',
    // auto-complete 虚拟模式：同 select/combobox 族（终审实抓）
    target: /^input/,
    summary: /Invalid ARIA attribute value: aria-activedescendant="([^"]+)"/,
    page: /^auto-complete\.html$/,
    attr: 'aria-activedescendant',
    refHostTag: 'oas-auto-complete',
    targetHostTag: 'oas-virtual-list',
    reason:
      'auto-complete 虚拟模式输入框的 aria-activedescendant 指向 oas-virtual-list shadow 内选项行，axe 不跨树解析 IDREF（目标真实存在，选项随键盘流高亮）',
  },
]

interface AppliedNodeExemption {
  rule: string
  target: string
  idref: string
  attr: string
  refHostTag?: string
  targetHostTag?: string
  reason: string
}

function splitNodeExemptions(
  violations: AxeRuleLike[],
  exemptions: NodeRuleExemption[],
  pageName: string,
): { violations: AxeRuleLike[]; applied: AppliedNodeExemption[] } {
  const kept: AxeRuleLike[] = []
  const applied: AppliedNodeExemption[] = []
  for (const violation of violations) {
    // 豁免按页登记（page 字段）：匹配也必须按页过滤——否则同形违规（如各组件虚拟模式的
    // activedescendant）会被其它页的条目抢先命中，verify 按错配的宿主树校验必红（实抓）
    const rules = exemptions.filter((e) => e.rule === violation.id && e.page.test(pageName))
    if (rules.length === 0) {
      kept.push(violation)
      continue
    }
    const remaining: AxeNodeLike[] = []
    for (const node of violation.nodes) {
      const target = flattenTarget(node.target).at(-1) ?? ''
      const summary = (node.failureSummary ?? '').trim()
      const match = rules.find((e) => e.target.test(target) && e.summary.test(summary))
      if (!match) {
        remaining.push(node)
        continue
      }
      const idref = match.summary.exec(summary)?.[1] ?? ''
      applied.push({
        rule: violation.id,
        target,
        idref,
        attr: match.attr ?? 'aria-controls',
        refHostTag: match.refHostTag,
        targetHostTag: match.targetHostTag,
        reason: match.reason,
      })
    }
    if (remaining.length > 0) kept.push({ ...violation, nodes: remaining })
  }
  return { violations: kept, applied }
}

/**
 * 豁免真实性校验（防「随便一个 aria-controls 写错也塞进豁免」）：命中的每个引用必须
 * ① 在全 flat tree（document + 递归全部 shadowRoot）里找得到目标；② 引用方节点真的在
 * 期望宿主组件（hostTag）的 shadow 内。任一不满足即判红。
 */
async function verifyExemptedRefs(page: Page, applied: AppliedNodeExemption[]): Promise<string[]> {
  const items = applied.filter((a) => a.rule === 'aria-valid-attr-value')
  if (items.length === 0) return []
  return page.evaluate((entries) => {
    const all: Element[] = []
    const walk = (root: Document | ShadowRoot): void => {
      for (const el of Array.from(root.querySelectorAll('*'))) {
        all.push(el)
        if (el.shadowRoot) walk(el.shadowRoot)
      }
    }
    walk(document)
    const hostOf = (el: Element): string | null => {
      const root = el.getRootNode()
      const host = root && 'host' in root ? (root as ShadowRoot).host : null
      return host?.localName ?? null
    }
    const issues: string[] = []
    const hostChainOf = (el: Element): string[] => {
      const chain: string[] = []
      let node: Node = el.getRootNode()
      while ('host' in node && (node as ShadowRoot).host) {
        const host = (node as ShadowRoot).host
        chain.push(host.localName)
        node = host.getRootNode()
      }
      return chain
    }
    for (const { idref, attr, refHostTag, targetHostTag } of entries) {
      const attrName = attr || 'aria-controls'
      // ① 目标必须真实存在（不得放行真实错误）。多树组件的同 id 行（select 隐藏 listbox
      //    与 vlist 行同 id）按 targetHostTag 树侧优选；未登记 targetHostTag 的目标可能在
      //    light DOM（app-bar/stepper 的面板）——全局查找，不得按 refHostTag 过滤（实抓误伤）
      const candidates = all.filter((el) => el.id === idref)
      const target = targetHostTag ? candidates.find((el) => hostChainOf(el).includes(targetHostTag)) : candidates[0]
      if (!target) {
        issues.push(`${attrName} 目标 #${idref} 在全树不存在（不得放行真实错误）`)
        continue
      }
      if (targetHostTag && !hostChainOf(target).includes(targetHostTag)) {
        issues.push(`#${idref}: 目标不在 ${targetHostTag} shadow 内（登记错配）`)
      }
      // ② 引用方必须存在，且按登记落在期望的树侧（axe target 末段可能是无 id 的 shadow 内
      //    button——按属性值反查引用方）
      const referrers = all.filter((el) => el.getAttribute(attrName) === idref)
      if (referrers.length === 0) {
        issues.push(`找不到 ${attrName}="${idref}" 的引用方节点`)
        continue
      }
      if (refHostTag && !referrers.some((el) => hostOf(el) === refHostTag)) {
        issues.push(`${attrName}="${idref}" 的引用方不在 ${refHostTag} shadow 内（登记错配）`)
      }
    }
    return issues
  }, items)
}

function scan(page: Page) {
  return (
    new AxeBuilder({ page })
      .include('.demo-block')
      .include('[data-oas-modal-portal]')
      .include('oas-message')
      .include('oas-notification')
      // 代码区防御性排除：demo body 的触发器不会展开它（chrome 钮已被排除），但一旦展开
      // （未来结构变化/误点兜底），语法高亮色会以大量低对比节点淹没真实交互态发现——
      // 代码块是文档 chrome 不是组件 UI，其对比度不属于本门禁范畴
      .exclude('.demo-block__code')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze()
  )
}

test.describe('交互态无障碍审计（axe，serious=0 + 感知对比度三档硬闸）', () => {
  // 全 describe 基线 240s：全量 e2e 满载下（与本 spec 同跑的还有静态 a11y/视觉等重页）
  // axe/稳定等待实测逼近 120s（4 页超时实抓）；满载实测 calendar 单跑 100s、gantt 81s、
  // select 179s，2 核 runner 6 并发下是单跑 2~2.5 倍——重页按 3x 余量放宽（calendar 分片后
  // 单片 480s、date-picker/gantt 等重页 480s、全扫页 480s），避免负载抖动把审计拖成红。
  // 满载（同机多 job）下 gantt 360s 档触限两次（evaluate 超 360s/384s+，本地同分片全绿）
  // → gantt/loading-bar/scheduler 与重页同提 480s。
  test.setTimeout(240_000)
  for (const page of PAGES) {
    const chunkName = basename(page)
    // 分片页（CHUNKED_DEMO_PAGES）按登记片数拆分：覆盖不变、单测时长按片数均摊，避免在
    // 2 核满载 runner 上单测撞超时（满载实测 6 分钟级仍被慢机顶穿）
    const chunks = CHUNKED_DEMO_PAGES.get(chunkName) ?? 1
    for (let chunk = 0; chunk < chunks; chunk++) {
      const suffix = chunks > 1 ? `（分片 ${chunk + 1}/${chunks}）` : ''
      test(`交互态无严重违规：${page}${suffix}`, async ({ page: p }) => {
        test.skip(UPDATE_BASELINE, 'CONTRAST_BASELINE=update：仅生成静态基线，跳过交互态断言')
        await p.emulateMedia({ reducedMotion: 'reduce' })
        const name = basename(page)
        if (name === 'table.html') test.setTimeout(240_000)
        // calendar 分片（3 片 × ~8 demo，覆盖 23 demo 全量）：单片负载 = 原 12-demo 单测的 2/3。
        // 单片预算实测依据（L513 口径）：本地单跑实测 63.9/68.2/68.8s/片（3 片并行、chromium），
        // × 3 余量 ≈ 200s——但 run 2230 满载实测 CI/本地 ≥ 5×（12-demo 单测撞满 480s、本地 90s），
        // 按分片后单片负载 CI 投影 ≈ 320s，× 3 余量后封顶到本文件 480s 档（与 gantt 触限提档同口径）
        if (name === 'calendar.html') test.setTimeout(480_000)
        // date-picker 打开态面板逐 demo axe（并行负载下 date-picker 实测 >240s）；本地隔离
        // 单跑实测 39.9s（< 360s），保持整页单测不分片
        if (name === 'date-picker.html') test.setTimeout(480_000)
        // cap 12 后单页交互数翻倍的重页（review 实抓：gantt/loading-bar/scheduler 单跑即 >60s）
        // gantt/loading-bar/scheduler：360s 档在满载（同机多 job 并行）下触限两次
        //（gantt 交互态审计 evaluate 超 360s/384s+，本地同分片全绿）→ 与 date-picker 同提 480s
        if (['gantt.html', 'loading-bar.html', 'scheduler.html'].includes(name)) test.setTimeout(480_000)
        // select（45 demo 全扫分片）与 carousel（12 demo + 定时冻结等待）同样远超 60s
        //（calendar 的单片预算走上方独立行，带实测依据注释）
        if (name === 'select.html' || name === 'carousel.html') test.setTimeout(480_000)
        // 原生对话框/文件选择兜底：demo 点击可能触发（upload 的 filechooser 会阻塞后续交互）
        p.on('dialog', (d) => void d.dismiss().catch(() => {}))
        p.on('filechooser', (fc) => void fc.setFiles([]).catch(() => {}))
        if (TIMER_FROZEN_PAGES.has(name)) await hookTimers(p)
        await p.goto(page, { waitUntil: 'networkidle' })
        await waitForStableDom(p)

        const findings: string[] = []
        const clickFailures: string[] = []
        const anchorMisses: string[] = []
        const appliedTargets = new Map<string, number>()
        // 扫描目标 = 前 N 个 demo（cap 抽样）+ 指定锚点 demo（EXTRA_ANCHOR_DEMOS，按 id 定位、
        // 对索引漂移健壮）。锚点若恰在抽样窗口内会重复扫描一次（时长成本，无正确性影响）
        type ScanTarget = {
          label: string
          demo: ReturnType<Page['locator']>
          triggerSel?: string
          gesture?: 'click' | 'dblclick'
        }
        const targets: ScanTarget[] = []
        const demos = p.locator('.demo-block')
        const totalDemos = await demos.count()
        // 分片（仅 UNLIMITED 页）：每片各扫自己的一段，全量覆盖不变；其它页仍是前 N 个抽样
        const chunkSize = chunks > 1 ? Math.ceil(totalDemos / chunks) : Math.min(totalDemos, MAX_DEMOS_PER_PAGE)
        const startDemo = chunks > 1 ? chunk * chunkSize : 0
        const endDemo = chunks > 1 ? Math.min(totalDemos, startDemo + chunkSize) : chunkSize
        for (let i = startDemo; i < endDemo; i++) {
          targets.push({ label: `demo#${i}`, demo: demos.nth(i) })
        }
        // 锚点只在首片补扫一次（每片都扫会成倍拉长总时长）
        for (const entry of chunk === 0 ? (EXTRA_ANCHOR_DEMOS[name] ?? []) : []) {
          const demo = p
            .locator('.demo-block')
            .filter({ has: p.locator(entry.anchor) })
            .first()
          if ((await demo.count()) === 0) {
            anchorMisses.push(entry.anchor)
            continue
          }
          targets.push({ label: `anchor:${entry.anchor}`, demo, triggerSel: entry.triggerSel, gesture: entry.gesture })
        }
        for (const { label, demo, triggerSel, gesture } of targets) {
          const body = demo.locator('.demo-block__body').first()
          // 锚点特化触发器（穿透 shadow 的选择器）优先；通用抽样仍走 body 首个触发器候选
          const trigger = triggerSel ? demo.locator(triggerSel).first() : body.locator(TRIGGER_SELECTOR).first()
          if (!(await trigger.isVisible().catch(() => false))) continue
          // hostTag 必须在点击前读：chips-input 等 demo 点击后重渲染会替换触发器节点，
          // 点击后 evaluate 会空等附着直至超时（分片实测 180s 挂死）
          const hostTag = await trigger.evaluate((el) => el.tagName.toLowerCase()).catch(() => '')
          // 点击失败不静默吞（review）：计数落盘 info 字段——swipe-cell 这类手势型 demo
          // 的遮挡属测量局限（非 a11y 缺陷），不判红；真缺陷仍由成功点击后的扫描把关
          const clickAction = gesture === 'dblclick' ? trigger.dblclick.bind(trigger) : trigger.click.bind(trigger)
          const clicked = await clickAction({ timeout: 3000 }).then(
            () => true,
            () => false,
          )
          if (!clicked) clickFailures.push(`${label}`)
          // input 型浮层（auto-complete 只在输入时展开）：补一次键入让下拉/过滤态进入扫描域
          if (hostTag === 'oas-auto-complete') {
            await p.keyboard.type('1')
            await waitForStableDom(p)
          }
          await waitForStableDom(p)
          for (const theme of ['light', 'dark'] as const) {
            await p.evaluate((t) => document.documentElement.classList.toggle('dark', t === 'dark'), theme)
            await waitForStableDom(p)
            if (TIMER_FROZEN_PAGES.has(name)) await freezeTimers(p)
            const disabledFg = await disabledTextColor(p)
            expect(disabledFg, `${name} ${label} [${theme}]：主题必须定义 --oas-color-text-disabled`).not.toBe(
              '__missing__',
            )
            const results = (await scan(p)) as unknown as AxeResultsLike
            const { violations, applied } = splitNodeExemptions(results.violations, NODE_EXEMPTIONS, name)
            for (const a of applied)
              appliedTargets.set(`${a.rule}::${a.target}`, (appliedTargets.get(`${a.rule}::${a.target}`) ?? 0) + 1)
            const refIssues = await verifyExemptedRefs(p, applied)
            expect(refIssues, `${name} ${label} [${theme}]：节点级豁免必须对应真实存在的跨树引用`).toEqual([])
            const serious = violations
              .filter((v) => v.id !== 'color-contrast' && ['critical', 'serious'].includes(v.impact ?? ''))
              .map(
                (v) =>
                  `${v.id}（${v.help}）→ ${v.nodes
                    .slice(0, 2)
                    .map((n) => flattenTarget(n.target).at(-1))
                    .join(' | ')}`,
              )
            if (serious.length) findings.push(`${name} ${label} [${theme}] serious: ${serious.join('；')}`)
            const { samples, ratio, skipped, exempt } = collectContrast(results, disabledFg)
            const worst = samples
              .filter((s) => s.score < 60)
              .sort((a, b) => a.score - b.score)
              .slice(0, 3)
              .map((s) => `${s.score}（${s.fg} on ${s.bg}, ${s.target.slice(0, 60)}）`)
              .join('；')
            const below60 = samples.filter((s) => s.score < 60).length
            const below45 = samples.filter((s) => s.score < 45).length
            const below30 = samples.filter((s) => s.score < 30).length
            // ratio 对静态基线 ratchet（同口径：基线 + 每页容差）：默认态节点与静态扫描同源，
            // 交互态新增节点（浮层/选中/错误提示）携带真对比度债务时必然突破基线+容差 → 红
            if (ratio > ratioBaseline(page, theme) + (PAGE_TOLERANCE[name] ?? CONTRAST_TOLERANCE)) {
              const ratioTargets = (results.violations.find((v) => v.id === 'color-contrast')?.nodes ?? [])
                .slice(0, 3)
                .map((n) => flattenTarget(n.target).at(-1))
              findings.push(
                `${name} ${label} [${theme}] axe 比值违规=${ratio} > 基线 ${ratioBaseline(page, theme)}+${PAGE_TOLERANCE[name] ?? CONTRAST_TOLERANCE}（样本：${ratioTargets.join(' | ')}）`,
              )
            }
            if (below60 > 0) findings.push(`${name} ${label} [${theme}] 对比度<60=${below60}（热点：${worst || '无'}）`)
            if (below45 > 0 || below30 > 0) findings.push(`${name} ${label} [${theme}] <45=${below45} <30=${below30}`)
            // skipped/exempt 不设闸：无独立基线可对账（rgba/渐变与禁用色示例在静态基线是 ratchet 存量）
          }
          // 复位：关浮层、去暗色；Escape 关不掉的浮层靠 reload 兜底（状态污染比时长更贵）
          await p.keyboard.press('Escape')
          await p.evaluate(() => document.documentElement.classList.remove('dark'))
          await waitForStableDom(p)
          const stuckDialog = await p
            .locator('[data-oas-modal-portal] [role="dialog"]:visible, .demo-block oas-modal[visible]')
            .first()
            .isVisible()
            .catch(() => false)
          if (stuckDialog) {
            await p.reload({ waitUntil: 'networkidle' })
            await waitForStableDom(p)
          }
        }
        // 台账活性：登记的误报豁免必须在登记页实际命中过（陈旧登记即红，防静默放行其它违规）；
        // page 作用域之外的页面跳过（豁免是按页登记的，stepper 页不欠 popconfirm 的命中）
        for (const e of NODE_EXEMPTIONS) {
          if (!e.page.test(name)) continue
          // 分片页（chunks>1）：豁免节点所属 demo 若不在本片范围，活性断言不适用——
          // 由包含它的那一分片负责，避免「本片没扫到该 demo」被误判成陈旧登记。
          if (chunks > 1 && e.demoMarker) {
            const owner = await p
              .locator(e.demoMarker)
              .first()
              .evaluate((node) => {
                const blk = node.closest('.demo-block')
                return blk ? [...document.querySelectorAll('.demo-block')].indexOf(blk) : -1
              })
              .catch(() => -1)
            if (owner >= 0 && (owner < startDemo || owner >= endDemo)) continue
          }
          const hit = [...appliedTargets.keys()].some(
            (k) => k.startsWith(`${e.rule}::`) && e.target.test(k.split('::').slice(1).join('::')),
          )
          if (process.env.INTERACTIVE_DEBUG === '1')
            console.log(
              `[debug-liveness] ${name} rule=${e.rule} keys=[${[...appliedTargets.keys()].join(' ; ')}] hit=${hit}`,
            )
          expect(hit, `${name}：节点级豁免 ${e.rule} 未实际命中（陈旧登记，须删除或修正）`).toBe(true)
        }
        // 去重：同一缺陷随整页每个交互重复上报（扫描域是整页 demos），去重后再判红
        const uniq = [...new Set(findings)]
        // findings 全量落盘（覆盖写）：失败断言只带前 12 条，完整清单看文件分诊；
        // clickFailures 是测量局限台账（手势型 demo 遮挡），只留账不判红；
        // anchorMisses 硬红（复审 I-3）：锚点是本仓 md 里自己的 id，失配 = demo 删除/改名后
        // 登记表未同步——软处理会让「深页补充扫描」静默失效，恰是本机制要防的漂移
        // 落盘到仓库根 test-results/（= playwright outputDir，每次 run 开始清空）：CI 的
        // upload-artifact 只上传根 test-results/，本台账只用于同次 run 失败后的 artifact
        // 排查，跨 run 不保留是可接受的生命周期口径
        mkdirSync(resolve(import.meta.dirname, '../../test-results'), { recursive: true })
        writeFileSync(
          resolve(
            import.meta.dirname,
            '../../test-results',
            `interactive-findings.${basename(page, '.html')}.${test.info().project.name}.json`,
          ),
          JSON.stringify({ page, count: uniq.length, findings: uniq, clickFailures, anchorMisses }, null, 2),
        )
        expect(
          anchorMisses,
          `锚点失配 ${anchorMisses.length} 处（EXTRA_ANCHOR_DEMOS 登记的 id 已不存在，请同步登记表）\n${anchorMisses.join('\n')}`,
        ).toEqual([])
        expect(uniq, `交互态发现 ${uniq.length} 处（前 12 条）\n${uniq.slice(0, 12).join('\n')}`).toEqual([])
      })
    }
  }
})
