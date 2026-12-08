import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { appendFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import { perceptualContrast, relativeLuminance } from '../theme/oklab'

// 自动收集全部 demo 页（与 smoke/console-sweep 同机制）：新组件默认进 axe 审计。
// EXCLUDE_PAGES = a11y 专项批次债务台账（页 → 违规类型 + 设计冲突说明），修复一页出一页；当前为空：
// 设计级冲突已全部收口——可点/可选容器不再挂缺省交互角色（card/list），折叠按钮移出 separator（splitter），
// 图形语义落到 <svg> 自身（qrcode），跨 shadow 的 ID 引用改走节点级豁免（stepper，规则本身保持启用）。
const EXCLUDE_PAGES = new Set<string>([])

// 页面级规则豁免：仅用于「工具静态分析够不到、且有等价断言兜底」的单页误报。当前为空——
// 历史 stepper 的整规则豁免（aria-valid-attr-value）已收窄为下方节点级豁免：axe 没有 per-node
// disable，故保持规则启用、在断言层只剔除「同一条误报的指定节点」，其余违规照常判红。
// 新增页面级豁免必须确认旁泄风险可接受且有等价兜底，禁止当过闸逃生舱用。
const PAGE_RULE_EXEMPTIONS: Record<string, string[]> = {}

/**
 * 节点级豁免：只放行「指定规则 × 指定节点选择器 × 指定失败摘要」的违规节点，规则本身保持启用。
 * 命中后还必须通过 `idref: true` 的页面级真实性校验（见 verifyExemptedAriaControls）——
 * 证明这条误报确实是跨 shadow 的 stepper tab→panel 引用，而不是把任意非法 aria-controls 一并放行。
 * 等价强度兜底仍在 qa-regression/stepper.spec.ts：全量 aria-* 取值合法性 + aria-controls 目标存在性。
 */
interface NodeRuleExemption {
  rule: string
  /** axe node.target 末段（跨 shadow 时为 shadow 内选择器）必须匹配 */
  target: RegExp
  /** failureSummary 必须精确匹配；`idref: true` 时第 1 个捕获组须为被引用的 ID */
  summary: RegExp
  /** 命中后校验：引用方必须是 stepper shadow 内的 role=tab，目标必须是另一棵树里的 role=tabpanel */
  idref?: boolean
  reason: string
}

const PAGE_NODE_EXEMPTIONS: Record<string, NodeRuleExemption[]> = {
  'stepper.html': [
    {
      rule: 'aria-valid-attr-value',
      // tab 由 oas-stepper 在 shadow 内生成（id 形如 oas-stepper-<base36 哈希>-tab-<i>，
      // 哈希来自 steps 身份属性派生的 stable id）。
      // ⚠️ 若 uid 生成格式变更，必须同步本正则；applied>0 断言会让陈旧豁免立刻变红（不会静默漏豁免）。
      target: /^#oas-stepper-[0-9a-z]+-tab-\d+$/,
      // 仅「aria-controls 取值无效」这一条；同节点其它 ARIA 属性非法不会命中
      summary: /^Fix all of the following:\s+Invalid ARIA attribute value: aria-controls="([^"]+)"$/,
      idref: true,
      reason:
        'tab 的 aria-controls 指向 light DOM 的 oas-stepper-panel，axe 静态分析不跨 shadow 验证 IDREF（实测目标存在）',
    },
  ],
}
const PAGES = [
  ...['components', 'en/components'].flatMap((dir) =>
    readdirSync(resolve(import.meta.dirname, '../docs/docs', dir))
      .filter((f) => f.endsWith('.md') && f !== 'index.md')
      .map((f) => `${basename(f, '.md')}.html`)
      .filter((html) => !EXCLUDE_PAGES.has(html))
      .sort()
      .map((html) => `/${dir}/${html}`),
  ),
  // guide 页全量纳入（zh + en 同构，readdirSync 自动收集——新 guide 页默认进 axe 审计，与组件页同机制）：
  // guide 正文就是用户可达的产品文档（安装/主题/配方/FAQ），只扫组件页不扫 guide 是覆盖缺口。
  // 两者是不同目录源：en/guide 与 zh/guide 逐文件同构（同标签同名），违规面与修法完全一致，
  // 纳入成本仅扫描时长，防止「只修中文漏英文」。
  ...['guide', 'en/guide'].flatMap((dir) =>
    readdirSync(resolve(import.meta.dirname, '../docs/docs', dir))
      .filter((f) => f.endsWith('.md') && f !== 'index.md')
      .map((f) => `${basename(f, '.md')}.html`)
      .filter((html) => !EXCLUDE_PAGES.has(html))
      .sort()
      .map((html) => `/${dir}/${html}`),
  ),
]

/**
 * 页面扫描区域：组件页只扫 demo 区（正文为 VitePress 主题产物，不在组件审计范围）；
 * guide 页扫 `.vp-doc` 页面主体——guide 的「内容」就是正文本身（标题/段落/链接/行内 code/
 * 围栏代码块/表格/DemoBlock 配方 demo 全覆盖），缺它 axe 就扫不到任何东西（多数 guide 页没有
 * .demo-block，include 区域为空 = 假绿）。`.vp-doc` 之外是导航/侧栏/页脚等全站共享 chrome，
 * 不属于单页内容，不在逐页扫描范围。
 */
function scopeFor(page: string): string {
  return page.includes('/guide/') ? '.vp-doc' : '.demo-block'
}

/**
 * 基线 / 容差表 key：zh 组件页沿用历史 basename（如 `stepper.html`，既有基线不动）；en 组件页
 * （`/en/components/x.html`）与 zh 同名——必须带 `en/` 前缀消歧（`en/x.html`）。guide 页 zh
 * （`/guide/x.html`）与 en（`/en/guide/x.html`）同理必须带目录段，否则基线登记相互覆盖、
 * totals 与逐页求和脱节（实测：en 覆盖 zh 后 mismatch = zh 各页计数，生成自校验直接红灯）。
 */
function baselineKey(page: string): string {
  const base = basename(page)
  if (page.includes('/guide/')) return page.startsWith('/en/') ? `en/${base}` : `guide/${base}`
  return page.startsWith('/en/') ? `en/${base}` : base
}

// ---------- 页覆盖校验：数据驱动（生成时扫描快照 + 当前扫描域双向对账，不硬编码任何实测页数） ----------
/**
 * 扫描域：当前 docs 里全部页面经 baselineKey 归一化后的键集合。
 * 基线文件用 `scannedPages` 记录**生成时**的扫描快照，并对快照里每个页给出明确交代——要么有计数
 * 条目（light/dark 各一条），要么登记进 `zeroPages`（两项全零、无需 ratchet 的页）。这一对一的账本
 * 才是「防意外丢页」的根据：只数条目会随债务清零而缩水（修好的页自然不再登记），无法区分
 * 「修好了」与「生成漏了」。
 *
 * 为什么用快照而不是直接对当前扫描域做全量相等：docs 新增页是常态（readdirSync 自动收集），
 * 新页按零基线参与门禁即可，不该强制每次新页都重跑 8 分钟基线；而 docs 删页/改名必须重生成
 * （快照里的页已不在当前扫描域 → 判红），避免残留条目静默吃掉覆盖。
 */
const SCANNED_PAGE_KEYS = [...new Set(PAGES.map(baselineKey))].sort()

/**
 * 基线页覆盖校验（结构性，与数值无关）：
 * ① `scannedPages` / `zeroPages` 必须是字符串数组、无重复（旧格式缺失即判红，迫使按新格式重生成）；
 * ② 快照里的页必须仍在当前扫描域内——docs 删页/改名后残留即判红；
 * ③ pages ∪ zeroPages 必须恰好覆盖快照——生成漏页/同页两处登记判红；
 * ④ 条目键不得落在快照外（基线不得比生成时的扫描多页）；
 * ⑤ 条目数不得超过「当前扫描页数 × 2 主题」——重复写入/键冲突会让一页覆盖另一页。
 * 当前扫描域里比快照新出现的页不在此校验范围（按零基线参与逐页 ratchet）。
 */
function pageCoverageIssues(baseline: {
  pages?: Record<string, unknown>
  zeroPages?: unknown
  scannedPages?: unknown
}): string[] {
  const current = new Set(SCANNED_PAGE_KEYS)
  const issues: string[] = []
  const keys = Object.keys(baseline.pages ?? {})
  const registered = new Set(keys.map((k) => k.replace(/::dark$/, '')))
  const zero = baseline.zeroPages
  const scanned = baseline.scannedPages
  if (!Array.isArray(zero) || !zero.every((p) => typeof p === 'string')) {
    issues.push('基线缺少 zeroPages 登记（无法证明逐页覆盖；运行 CONTRAST_BASELINE=update 重新生成）')
  }
  if (!Array.isArray(scanned) || !scanned.every((p) => typeof p === 'string')) {
    issues.push('基线缺少 scannedPages 快照（无法证明逐页覆盖；运行 CONTRAST_BASELINE=update 重新生成）')
    return issues
  }
  const snapshot = new Set(scanned as string[])
  if (snapshot.size !== scanned.length) issues.push('scannedPages 含重复项')
  const stale = [...snapshot].filter((p) => !current.has(p))
  if (stale.length) {
    issues.push(`scannedPages 含当前扫描域外的页（docs 已删/改名，需重新生成）：${stale.slice(0, 8).join('、')}`)
  }
  if (Array.isArray(zero)) {
    const zeroSet = new Set(zero as string[])
    if (zeroSet.size !== zero.length) issues.push('zeroPages 含重复项')
    const both = [...zeroSet].filter((p) => registered.has(p))
    if (both.length) issues.push(`页同时登记为有计数与零基线：${both.slice(0, 8).join('、')}`)
    const outside = [...new Set([...registered, ...zeroSet])].filter((p) => !snapshot.has(p))
    if (outside.length) issues.push(`基线登记了 scannedPages 快照外的页：${outside.slice(0, 8).join('、')}`)
    const missing = [...snapshot].filter((p) => !registered.has(p) && !zeroSet.has(p))
    if (missing.length) {
      issues.push(
        `快照页未登记（有计数或零基线必须二选一，防意外丢页）：${missing.slice(0, 8).join('、')}${
          missing.length > 8 ? ` 等 ${missing.length} 页` : ''
        }`,
      )
    }
  }
  if (keys.length > current.size * 2) {
    issues.push(`基线条目数 ${keys.length} 超过扫描页数 × 2 上界 ${current.size * 2}（键冲突/重复登记）`)
  }
  return issues
}

// ---------- 感知对比度：度量函数（公式真源 packages/theme/oklab.ts，与派生规则/守卫同源） ----------
// 量级 0-100+，带符号：正值=深字浅底，负值=浅字深底；门禁按绝对值分档（30 / 45 / 60）。
// ⚠️ 公式（亮度系数 / 近黑软截断 / 幂次与系数）只在 theme/oklab.ts 维护一份，本 spec 直接 import；
// 此处仅保留「非纯色（rgba/渐变）→ null 跳过」的本地容错解析，不再复制任何公式常数。
function hexToRgb(hex: string): [number, number, number] | null {
  const m = hex.trim().match(/^#([0-9a-f]{6})$/i)
  if (!m) return null
  const n = parseInt(m[1]!, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
/** 感知对比度绝对值；入参非纯色（如 rgba/渐变）返回 null 由调用方跳过 */
function scoreOf(fg: string, bg: string): number | null {
  const f = hexToRgb(fg)
  const b = hexToRgb(bg)
  if (!f || !b) return null
  return Math.abs(perceptualContrast(relativeLuminance(f), relativeLuminance(b)))
}

// ---------- 感知对比度：ratchet 门禁（只许降不许升，修一处降一处） ----------
// 基线进 git（先例：scripts/perf 的性能基线）：逐页记录分档节点数与 axe 比值违规数。
// 存量债务分类（禁用态示例 / 软色 tag / 真实误用）与烧债计划记在 PRD；基线随修复逐项下调。
// 容差：骨架/加载/虚拟列表等动态 demo 的节点数有 ±3 波动（并行 worker 下更明显）——
// 门禁目标是拦「新增整块低对比文字」这类数量级回归，故按页给 3 的绝对容差；超容差即判回归。
const CONTRAST_TOLERANCE = 3
// 逐页容差覆盖：轮播这类「自动切换态」的组件，可见文字节点随当前 slide 变化（比值违规 1↔5 波动），
// 属同一组件的动态态而非新增债务；给足容差，其余页面仍按上面的严格容差。
const PAGE_TOLERANCE: Record<string, number> = { 'carousel.html': 6 }
// 定时追加型 demo 的冻结清单：log 的「贴底自动滚动」流用 setInterval(1.2s) 持续追加行，
// DOM 永不静止——axe 扫描跨 interval 边界的时点不同，可见 rgba 节点数实测 139↔179 漂移，
// 任何 ratchet 都会被时序误伤。对这类页在扫描前冻结定时器（goto 前 hook setInterval 记录句柄，
// waitForStableDom 后全部 clear），扫描对象定格为「已渲染内容」：计数稳定，且 <60 硬闸
// 与 ratio/exempt ratchet 对该页仍全部生效（不是豁免，只是把测量变成确定性的）。
// 定时追加/自动播放型 demo（log 定时追加、carousel autoplay）在 axe 扫描中途会变（内容/过渡态），
// goto 前 hook setInterval、静止后冻结，保证扫描对象与对比度实测的确定性。
const TIMER_FROZEN_PAGES = new Set(['log.html', 'carousel.html'])
const BASELINE_FILE = resolve(import.meta.dirname, 'a11y-contrast-baseline.json')
const UPDATE_BASELINE = process.env.CONTRAST_BASELINE === 'update'
// 基线模式显式提示：误在全量门禁/CI 携带该环境变量时，逐页断言全部 skipped（报告可见），而非静默全绿
if (UPDATE_BASELINE) {
  console.warn(
    '⚠️ [a11y.spec] CONTRAST_BASELINE=update：本次运行仅生成对比度基线，全部逐页 a11y 断言将显式跳过（skipped）——门禁/CI 严禁携带该环境变量',
  )
}
const LEVELS = [30, 45, 60] as const
const ZERO_COUNTS: PageCounts = { below30: 0, below45: 0, below60: 0, ratio: 0, exempt: 0, skipped: 0 }

// ---------- 无法评分（skipped）基线：双环境口径（本地 / CI） ----------
// skipped = 「文字压在渐变/半透明/复杂底」这类 axe 给不出纯色 fg/bg 的节点。它的数量取决于
// **文本排版**（换行点、行数、文字块重叠）——排版由 OS 字体决定（Windows Segoe UI vs Ubuntu
// DejaVu/Noto），同一提交两侧实测系统性偏离（实测 guide/ssr 本地 43 vs CI 60，en/ssr 46 vs 63）。
// 绝对量只能同 OS 比：故 skipped 存双值 `{ local, ci }`，按 `process.env.CI` 选边
// （GitHub Actions 恒为 'true'；本地跑即取 local 侧）。
// ci 侧 = CI 实测 Received + 4 余量：留出 Ubuntu 字体版本微漂的余量，不按单次采样卡死
// （采集口径与逐页数值见基线文件；余量写在数值里，不在运行时再加一层）。
//
// 防绕闸语义不变：ratchet 只放行「跨 OS 的排版差」，仍拦「把纯色文字改成 rgba/渐变」这类
// 绕闸——那是整块文字节点一次性变成不可评分，数量级跳变远超上述余量；且 <60 硬闸、
// ratio/exempt 两项 ratchet 对两侧同样生效（它们不受排版影响，仍是单值）。
// 交叉校验：若某页 CI 实测反而低于本地，取 max(本地, CI) 作为 ci 侧（基线永远取两侧较大值，
// 保证两侧都不误红），见基线条目结构自检用例。
const SKIP_ENVS = ['local', 'ci'] as const
type SkipEnv = (typeof SKIP_ENVS)[number]
/** 运行环境对应的基线边：CI 取 ci 侧，其余取 local 侧 */
const A11Y_ENV: SkipEnv = process.env.CI ? 'ci' : 'local'

interface ContrastSample {
  page: string
  target: string
  fg: string
  bg: string
  ratio: number
  score: number
}
interface PageCounts {
  below30: number
  below45: number
  below60: number
  ratio: number
  exempt: number
  skipped: number
}
/** 双环境计数字段（skipped 专用；其余五项与 OS 无关，保持单值） */
interface EnvCounts {
  local: number
  ci: number
}
/** 基线文件里的逐页条目：skipped 是双环境对象 */
type BaselineCounts = Omit<PageCounts, 'skipped'> & { skipped: EnvCounts }
interface AxeNodeLike {
  target: unknown
  any: Array<{ data?: Record<string, unknown> }>
}
interface AxeRuleLike {
  id: string
  nodes: AxeNodeLike[]
}
interface AxeResultsLike {
  passes: AxeRuleLike[]
  violations: AxeRuleLike[]
  incomplete: AxeRuleLike[]
}

function loadBaseline(): {
  pages: Record<string, BaselineCounts>
  zeroPages?: string[]
  scannedPages?: string[]
  totals: Record<string, number | EnvCounts>
} {
  try {
    return JSON.parse(readFileSync(BASELINE_FILE, 'utf8')) as unknown as {
      pages: Record<string, BaselineCounts>
      zeroPages?: string[]
      scannedPages?: string[]
      totals: Record<string, number | EnvCounts>
    }
  } catch {
    return { pages: {}, totals: {} }
  }
}

/**
 * 取指定环境的 skipped 基线值。
 * 兼容旧格式（纯数字）：两侧同值——迁移期不会静默变 0（变 0 等于放开 ratchet）。
 */
function pickSkip(skipped: number | EnvCounts | undefined, env: SkipEnv): number {
  if (skipped == null) return 0
  if (typeof skipped === 'number') return skipped
  return skipped[env] ?? 0
}

/** 当前环境下的 skipped 基线（断言用） */
function skipBaseline(counts: BaselineCounts | PageCounts | undefined): number {
  return pickSkip(counts?.skipped, A11Y_ENV)
}

// ---------- 基线 totals 求和不变量 ----------
// totals 五项单值计数（below30/45/60、ratio、exempt）+ skipped 双环境两侧都必须等于逐页（pages）求和：
// 防手改 totals 与逐页脱节、防基线残留已删页面的陈旧条目（陈旧页会让求和偏离 totals 即红）。
// 两侧都校验（不只校验当前运行环境那侧）：本地跑不会掩盖 ci 侧的手改错误。
// `sampled` 不按同一规则：它是含 ≥60 分样本的总采样数，pages 条目本就不记录 sampled。
const TOTAL_KEYS = ['below30', 'below45', 'below60', 'ratio', 'exempt'] as const

function totalsMismatch(baseline: {
  totals: Record<string, unknown>
  pages: Record<string, Record<string, unknown>>
}): string[] {
  const sum: Record<string, number> = Object.fromEntries(TOTAL_KEYS.map((k) => [k, 0]))
  for (const env of SKIP_ENVS) sum[`skipped.${env}`] = 0
  for (const counts of Object.values(baseline.pages ?? {})) {
    for (const k of TOTAL_KEYS) sum[k]! += Number(counts[k] ?? 0)
    for (const env of SKIP_ENVS)
      sum[`skipped.${env}`]! += pickSkip(counts.skipped as number | EnvCounts | undefined, env)
  }
  const issues = TOTAL_KEYS.filter((k) => (baseline.totals?.[k] ?? 0) !== sum[k]).map(
    (k) => `${k}: totals=${baseline.totals?.[k] ?? 0} vs pages 求和=${sum[k]}`,
  )
  const skipTotals = baseline.totals?.skipped
  if (typeof skipTotals !== 'object' || skipTotals === null) {
    issues.push(
      `skipped: totals 必须是 {local, ci} 双环境对象（当前=${JSON.stringify(skipTotals)}），` +
        '否则 CI 侧口径失去校验',
    )
  } else {
    for (const env of SKIP_ENVS) {
      const t = (skipTotals as EnvCounts)[env]
      if (t !== sum[`skipped.${env}`]) issues.push(`skipped.${env}: totals=${t} vs pages 求和=${sum[`skipped.${env}`]}`)
    }
  }
  return issues
}

/** 禁用色 token 取不到/格式不合法时的哨兵：调用方必须红灯，禁止静默当「无豁免」或「全豁免」 */
const DISABLED_COLOR_MISSING = '__missing__'

/**
 * 读当前主题下 `--oas-color-text-disabled` 的**原始值**并归一化成 #rrggbb——禁用态文字按 WCAG 豁免，不进门禁。
 * fail-safe：旧实现用 probe + getComputedStyle 取「计算色」，token 未定义时拿到的是继承色（非空值），
 * 会把正文色及其被背景冲淡的所有档误当禁用态豁免（豁免面静默扩大）；且 `color(srgb …)` 这类序列化
 * 会被 `\d+` 抓取拼成垃圾 hex。现直接读自定义属性原始值并严格校验格式（3/6 位 hex 或 rgb()/rgba()）：
 * 合法→归一化 #rrggbb；不合法/取不到→返回哨兵，由每页断言显式红灯（失败时绝不静默放大豁免）。
 */
async function disabledTextColor(page: Page): Promise<string> {
  return page.evaluate((missing) => {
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
    return missing
  }, DISABLED_COLOR_MISSING)
}

/** 禁用文字常再叠 opacity 淡化（如 0.6 行级透明）：把 disabled 色与底色的合成档一并认作豁免 */
function isFadedDisabled(fg: string, bg: string, disabled: string): boolean {
  if (disabled === '' || disabled === DISABLED_COLOR_MISSING) return false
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

/** 从 axe 结果抽取每节点的文字/背景实测色 → 感知分（passes/violations/incomplete 三处都要取） */
function collectContrast(
  pageName: string,
  results: AxeResultsLike,
  disabledFg = '',
): { samples: ContrastSample[]; counts: PageCounts } {
  const samples: ContrastSample[] = []
  let ratio = 0
  let exempt = 0
  let skipped = 0
  // 哨兵值（token 缺失）绝不参与豁免判定——豁免只在拿到合法禁用色时生效
  const exemptEnabled = disabledFg !== '' && disabledFg !== DISABLED_COLOR_MISSING
  for (const rule of [...results.violations, ...results.passes, ...results.incomplete]) {
    if (rule.id !== 'color-contrast') continue
    for (const node of rule.nodes) {
      const d = node.any[0]?.data
      const fg = typeof d?.fgColor === 'string' ? d.fgColor : ''
      const bg = typeof d?.bgColor === 'string' ? d.bgColor : ''
      if (exemptEnabled && (fg.toLowerCase() === disabledFg || isFadedDisabled(fg, bg, disabledFg))) {
        exempt++
        continue
      }
      const s = fg && bg ? scoreOf(fg, bg) : null
      if (s == null) {
        // 非纯色 fg/bg（rgba/渐变等）无法评分：计入 skipped 进基线 ratchet，防止「改成 rgba/渐变」绕闸
        skipped++
        continue
      }
      samples.push({
        page: pageName,
        target: (Array.isArray(node.target) ? node.target.join(' ') : String(node.target)).slice(0, 160),
        fg,
        bg,
        ratio: Math.round((typeof d?.contrastRatio === 'number' ? d.contrastRatio : 0) * 100) / 100,
        score: Math.round(s * 100) / 100,
      })
    }
  }
  for (const rule of results.violations) {
    if (rule.id === 'color-contrast') {
      ratio += rule.nodes.filter((n) => {
        const d = n.any[0]?.data
        const fg = typeof d?.fgColor === 'string' ? d.fgColor : ''
        const bg = typeof d?.bgColor === 'string' ? d.bgColor : ''
        if (!exemptEnabled) return true
        return !(fg.toLowerCase() === disabledFg || isFadedDisabled(fg, bg, disabledFg))
      }).length
    }
  }
  const counts: PageCounts = {
    below30: samples.filter((s) => s.score < 30).length,
    below45: samples.filter((s) => s.score < 45).length,
    below60: samples.filter((s) => s.score < 60).length,
    ratio,
    exempt,
    skipped,
  }
  return { samples, counts }
}

function runAxe(page: Page, exemptions: string[] = [], scope = '.demo-block') {
  return new AxeBuilder({ page })
    .include(scope)
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .disableRules(exemptions)
    .analyze()
}

// ---------- 节点级豁免（替代整规则豁免）：只剔除指定误报节点，规则保持启用 ----------
interface AxeViolationNode {
  target: unknown
  failureSummary?: string
  html?: string
}
interface AxeViolation {
  id: string
  impact: string | null
  help: string
  nodes: AxeViolationNode[]
}
interface AppliedNodeExemption {
  rule: string
  target: string
  targetId: string
  reason: string
  idref?: string
}

/** axe 的 target 可能是嵌套数组（跨 shadow：[[hostSelector, shadowSelector]]），展平取末段 */
function flattenTarget(target: unknown): string[] {
  if (Array.isArray(target)) return target.flatMap((v) => flattenTarget(v))
  return [String(target)]
}

function splitNodeExemptions(
  violations: AxeViolation[],
  exemptions: NodeRuleExemption[],
): { violations: AxeViolation[]; applied: AppliedNodeExemption[] } {
  const kept: AxeViolation[] = []
  const applied: AppliedNodeExemption[] = []
  for (const violation of violations) {
    const rules = exemptions.filter((e) => e.rule === violation.id)
    if (rules.length === 0) {
      kept.push(violation)
      continue
    }
    const remaining: AxeViolationNode[] = []
    for (const node of violation.nodes) {
      const target = flattenTarget(node.target).at(-1) ?? ''
      const summary = (node.failureSummary ?? '').trim()
      const match = rules.find((e) => e.target.test(target) && e.summary.test(summary))
      if (!match) {
        remaining.push(node)
        continue
      }
      const idref = match.idref ? match.summary.exec(summary)?.[1] : undefined
      applied.push({
        rule: violation.id,
        target,
        targetId: target.replace(/^#/, ''),
        reason: match.reason,
        idref,
      })
    }
    // 同一规则下未命中的节点保留（节点级剔除，不是整条违规放行）
    if (remaining.length > 0) kept.push({ ...violation, nodes: remaining })
  }
  return { violations: kept, applied }
}

/**
 * 节点级豁免的真实性校验：命中的每个 aria-controls 引用都必须能在 flat tree（含全部 shadow root）里
 * 找到目标，且满足「stepper shadow 内的 role=tab → 另一棵树的 role=tabpanel」这一具体跨 shadow 形态。
 * 任何一项不满足即判红——防止把「页面里随便一个 aria-controls 写错」也塞进豁免。
 */
async function verifyExemptedAriaControls(page: Page, applied: AppliedNodeExemption[]): Promise<string[]> {
  const items = applied
    .filter((a) => a.rule === 'aria-valid-attr-value')
    .map((a) => ({ idref: a.idref ?? '', targetId: a.targetId, reason: a.reason }))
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
    const byId = new Map<string, Element>()
    for (const el of all) if (el.id) byId.set(el.id, el)
    const issues: string[] = []
    for (const { idref, targetId } of entries) {
      if (!idref) {
        issues.push(`#${targetId}: 豁免摘要缺少 aria-controls 目标 ID`)
        continue
      }
      const panel = byId.get(idref)
      if (!panel) {
        issues.push(`#${targetId}: aria-controls 目标 #${idref} 不存在（不得放行真实错误）`)
        continue
      }
      const tab = all.find((el) => el.id === targetId)
      if (!tab) {
        issues.push(`#${targetId}: 豁免节点不存在`)
        continue
      }
      if (tab.getAttribute('role') !== 'tab') issues.push(`#${targetId}: 豁免节点不是 role=tab`)
      if (tab.getAttribute('aria-controls') !== idref) issues.push(`#${targetId}: aria-controls 与失败摘要不一致`)
      if (panel.getAttribute('role') !== 'tabpanel') issues.push(`#${idref}: 目标不是 role=tabpanel`)
      if (tab.getRootNode() === panel.getRootNode()) {
        issues.push(`#${targetId}: 引用方与目标同根（不是跨 shadow 误报，应修真实引用）`)
      }
      const tree = tab.getRootNode()
      const host = 'host' in tree ? (tree as ShadowRoot).host : null
      if (!host || host.localName !== 'oas-stepper') issues.push(`#${targetId}: 引用方不在 oas-stepper shadow 内`)
    }
    return issues
  }, items)
}

/** 等 DOM 静止（无变更 250ms，最长 cap）后再审计：虚拟列表/骨架/异步渲染在渲染中途测到的节点数会漂移 */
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

/** 定时冻结：goto 前调用——hook setInterval 记录句柄，供 freezeTimers 在扫描前统一清除 */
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

/** 定时冻结：waitForStableDom 后调用——清除页面全部 interval 并再等一次静止（消化最后一次追加） */
async function freezeTimers(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as FrozenWindow
    for (const id of w.__oasA11yIntervals ?? []) clearInterval(id)
    w.__oasA11yIntervals = []
  })
  await waitForStableDom(page)
}

// 落盘目录：违规明细（无严重违规时为空）与感知对比度烧债清单。
// 与 interactive-a11y 同口径落仓库根 test-results/（= playwright outputDir，每次 run 开始
// 清空；CI upload-artifact 只传根目录）。Date.now() 文件名保留：同 run 多页并发写各写
// 各的文件安全，跨 run 清空由 outputDir 承担。
const RESULT_DIR = resolve(import.meta.dirname, '../../test-results')
mkdirSync(RESULT_DIR, { recursive: true })
const NODES_FILE = resolve(RESULT_DIR, `a11y-nodes.${Date.now()}.jsonl`)
const CONTRAST_FILE = resolve(RESULT_DIR, `contrast-nodes.${Date.now()}.jsonl`)

test.describe('无障碍审计（axe，零严重违规）', () => {
  for (const page of PAGES) {
    test(`无严重违规：${page}`, async ({ page: p }) => {
      // 基线模式显式 skip（报告里可见大量 skipped），取代旧的「continue 跳过断言」——误带环境变量不再静默全绿
      test.skip(UPDATE_BASELINE, 'CONTRAST_BASELINE=update：仅生成基线，跳过逐页断言')
      // 关动画：动态 demo（自动播放/轮播/加载）在动画中途测得的文字/背景会漂移，先固定到静止态
      await p.emulateMedia({ reducedMotion: 'reduce' })
      const name = basename(page)
      // table 页含 400 行分批渲染 demo（静止后仍是大 DOM）：axe 扫描在并行负载下可能超出默认 60s，留足余量
      if (name === 'table.html') test.setTimeout(180_000)
      // 定时追加型 demo：goto 前 hook、静止后冻结（保证 axe 扫描对象确定性，见 TIMER_FROZEN_PAGES 注释）
      if (TIMER_FROZEN_PAGES.has(name)) await hookTimers(p)
      await p.goto(page, { waitUntil: 'networkidle' })
      await waitForStableDom(p)
      if (TIMER_FROZEN_PAGES.has(name)) await freezeTimers(p)
      const exemptions = PAGE_RULE_EXEMPTIONS[name] ?? []
      const nodeExemptions = PAGE_NODE_EXEMPTIONS[name] ?? []
      // 防绕过守卫：color-contrast 必须始终参与扫描（感知对比度门禁依赖它提供 fg/bg 实测色），
      // 任何页面都不允许把它列进豁免（页面级 / 节点级都不得豁免）
      expect(exemptions, 'color-contrast 不得进页面级规则豁免').not.toContain('color-contrast')
      expect(
        nodeExemptions.map((e) => e.rule),
        'color-contrast 不得进节点级豁免',
      ).not.toContain('color-contrast')
      const baseline = loadBaseline().pages
      const pageKey = baselineKey(page)
      const tol = PAGE_TOLERANCE[name] ?? CONTRAST_TOLERANCE

      // light / dark 双主题都过门禁：暗色是另一套 token，必须同等看守（不放行「抽查」）
      for (const theme of ['light', 'dark'] as const) {
        if (theme === 'dark') {
          await p.evaluate(() => document.documentElement.classList.add('dark'))
          await waitForStableDom(p)
        }
        const results = (await runAxe(p, exemptions, scopeFor(page))) as unknown as AxeResultsLike

        // 节点级豁免：规则保持启用，只剔除已证明为工具误报的指定节点；其余违规照常判红
        const split = splitNodeExemptions(results.violations as unknown as AxeViolation[], nodeExemptions)
        if (nodeExemptions.length > 0) {
          expect(
            split.applied.length,
            `${pageKey} [${theme}]：节点级豁免必须实际命中（陈旧豁免会静默放行其它违规，须同步删除）`,
          ).toBe(1)
          const exemptionIssues = await verifyExemptedAriaControls(p, split.applied)
          expect(exemptionIssues, `${pageKey} [${theme}]：节点级豁免必须对应真实的跨 shadow 引用`).toEqual([])
        }

        // 语义/键盘/ARIA 断言（两主题都查）
        const serious = split.violations
          .filter((v) => v.id !== 'color-contrast' && ['critical', 'serious'].includes(v.impact ?? ''))
          .map((v) => `${v.id}: ${v.help}`)
        if (serious.length) {
          const detail = split.violations
            .filter((v) => v.id !== 'color-contrast')
            .map((v) => ({
              id: v.id,
              help: (v as unknown as { help: string }).help,
              nodes: v.nodes.map((n) => ({
                target: n.target,
                html: ((n as unknown as { html?: string }).html ?? '').slice(0, 300),
                fix: ((n as unknown as { failureSummary?: string }).failureSummary ?? '').slice(0, 400),
              })),
            }))
          appendFileSync(NODES_FILE, JSON.stringify({ page, theme, violations: detail }) + '\n')
        }
        expect(serious, `${pageKey} [${theme}]`).toEqual([])

        // 感知对比度：硬闸 <60 零容忍 + 比值法 ratchet
        const disabledFg = await disabledTextColor(p)
        expect(
          disabledFg,
          `${pageKey} [${theme}]：主题必须定义 --oas-color-text-disabled（禁用态豁免依赖它）`,
        ).not.toBe(DISABLED_COLOR_MISSING)
        const { samples, counts } = collectContrast(name, results, disabledFg)
        for (const s of samples.filter((v) => v.score < 60)) {
          appendFileSync(CONTRAST_FILE, JSON.stringify({ ...s, theme }) + '\n')
        }
        const b = baseline[theme === 'dark' ? `${pageKey}::dark` : pageKey] ?? ZERO_COUNTS
        const worst = samples
          .filter((s) => s.score < 60)
          .sort((a, b2) => a.score - b2.score)
          .slice(0, 5)
          .map((s) => `${s.score}（${s.fg} on ${s.bg}, ${s.target.slice(0, 60)}）`)
          .join('；')
        expect(
          counts.below60,
          `${pageKey} [${theme}]：感知对比度 <60 的节点不得存在（当前热点：${worst || '无'}）`,
        ).toBe(0)
        // 更严的两档独立断言：逻辑上被 <60 蕴含，但显式写上防止将来把硬闸改成「≤基线」
        // 时把 30/45 两档静默放行（它们此前只进基线、从不断言）
        expect(counts.below45, `${pageKey} [${theme}]：感知对比度 <45 的节点不得存在`).toBe(0)
        expect(counts.below30, `${pageKey} [${theme}]：感知对比度 <30 的节点不得存在`).toBe(0)
        expect(counts.ratio, `${pageKey} [${theme}]：axe 比值违规数不得高于基线`).toBeLessThanOrEqual(b.ratio + tol)
        // 豁免/无法评分数同走 ratchet：防止「把低对比文字刷成禁用色」或「改成 rgba/渐变」绕过硬闸
        expect(
          counts.exempt,
          `${pageKey} [${theme}]：禁用态豁免节点数不得高于基线（防刷禁用色绕闸）`,
        ).toBeLessThanOrEqual(b.exempt + tol)
        expect(
          counts.skipped,
          `${pageKey} [${theme}]：无法评分节点数不得高于基线（防改 rgba/渐变绕闸；基线口径 ${A11Y_ENV}）`,
        ).toBeLessThanOrEqual(skipBaseline(b) + tol)
      }
    })
  }
})

// 门禁自检：证明采集器真的能抓到低对比文本（否则门禁可能「静默全绿」）
test('感知对比度门禁自检：注入低对比文本能被捕获且指标分档正确', async ({ page: p }) => {
  await p.goto(PAGES[0]!, { waitUntil: 'networkidle' })
  await p.evaluate(() => {
    const block = document.querySelector('.demo-block')
    const el = document.createElement('p')
    el.id = 'contrast-canary'
    el.textContent = '低对比自检'
    el.style.cssText = 'color:#f4f4f5;background:#ffffff;margin:0'
    block?.appendChild(el)
  })
  const results = (await new AxeBuilder({ page: p })
    .include('.demo-block')
    .withRules(['color-contrast'])
    .analyze()) as unknown as AxeResultsLike
  const { samples } = collectContrast('canary', results)
  const hit = samples.find((s) => s.target.includes('contrast-canary'))
  expect(hit!.target, '采集器应捕获注入的低对比节点').toBe('#contrast-canary')
  expect(hit!.score, '注入节点感知分应低于 30 档').toBeLessThan(30)
  // 指标函数本身的分档与极性
  expect(scoreOf('#f4f4f5', '#ffffff')!, '浅字浅底应判定为低分').toBeLessThan(30)
  expect(scoreOf('#18181b', '#ffffff')!, '深字浅底应判定为高分').toBeGreaterThan(75)
  expect(scoreOf('#ffffff', '#18181b')!, '浅字深底应为高绝对值').toBeGreaterThan(75)
})

// 节点级豁免自检：证明 stepper 的 ARIA 豁免只放行「跨 shadow 的 aria-controls 引用」这一种误报，
// 同页其它非法 ARIA 取值仍会被 axe 抓到（整规则豁免会让它们一并漏检——这是本用例存在的理由）。
test('节点级豁免自检：stepper 页注入其它非法 ARIA 取值必须被 axe 抓到（整规则豁免会漏检）', async ({ page: p }) => {
  await p.goto('/components/stepper.html', { waitUntil: 'networkidle' })
  await waitForStableDom(p)
  await p.evaluate(() => {
    const block = document.querySelector('.demo-block')
    const canary = document.createElement('div')
    canary.id = 'aria-valid-canary'
    canary.setAttribute('role', 'checkbox')
    canary.setAttribute('aria-checked', 'maybe') // 非法 token：合法值只有 true/false/mixed
    canary.textContent = '非法 ARIA 取值自检'
    block?.appendChild(canary)
  })
  const results = (await runAxe(p, PAGE_RULE_EXEMPTIONS['stepper.html'] ?? [])) as unknown as AxeResultsLike
  const exemptions = PAGE_NODE_EXEMPTIONS['stepper.html'] ?? []
  const split = splitNodeExemptions(results.violations as unknown as AxeViolation[], exemptions)
  const canary = split.violations
    .filter((v) => v.id === 'aria-valid-attr-value')
    .flatMap((v) => v.nodes)
    .find((n) => JSON.stringify(n.target).includes('aria-valid-canary'))
  expect(canary!.target, '规则必须保持启用：页级整规则豁免会让 aria-checked="maybe" 这类非法值静默漏检').toEqual([
    '#aria-valid-canary',
  ])
  expect(
    split.applied.some((a) => a.targetId.includes('aria-valid-canary')),
    '其它节点的非法 ARIA 值不得落进 stepper 的节点级豁免',
  ).toBe(false)

  // 反证二：同形状（tab + aria-controls）但目标不存在时，真实性校验必须拒绝放行
  await p.evaluate(() => {
    const tablist = document.querySelector('oas-stepper')!.shadowRoot!.querySelector('.tablist')!
    const fake = document.createElement('button')
    fake.id = 'oas-stepper-999-tab-9'
    fake.setAttribute('role', 'tab')
    fake.setAttribute('aria-controls', 'definitely-missing-panel')
    tablist.appendChild(fake)
  })
  const fakeResults = (await runAxe(p)) as unknown as AxeResultsLike
  const fakeSplit = splitNodeExemptions(fakeResults.violations as unknown as AxeViolation[], exemptions)
  const fakeIssues = await verifyExemptedAriaControls(p, fakeSplit.applied)
  expect(
    fakeIssues.some((issue) => issue.includes('definitely-missing-panel')),
    '同形状但目标不存在的 aria-controls 必须被真实性校验拒绝，不得被豁免吞掉',
  ).toBe(true)
})

// 基线生成（显式执行）：CONTRAST_BASELINE=update 单 worker 跑本用例，逐页实测后重写基线文件
test('生成对比度基线（CONTRAST_BASELINE=update --workers=1 -g 生成对比度基线）', async ({ page: p }) => {
  test.skip(!UPDATE_BASELINE, '仅在显式更新基线时运行')
  test.setTimeout(30 * 60_000)
  // 生成也要产出双环境结构：local 侧 = 本次实测；ci 侧 = max(本次实测, 旧基线 ci 侧)。
  // ci 侧只能在 CI 机上测（排版由 OS 字体决定），本地重生成**不得下调**它——下调等于把
  // CI 口径退回本地值，跨 OS 误红立刻复发；要下调 ci 侧须在 CI 上以 CONTRAST_BASELINE=update 跑。
  const prevPages = loadBaseline().pages
  const pages: Record<string, BaselineCounts> = {}
  const zeroPages = new Set<string>()
  const totals = { sampled: 0, below30: 0, below45: 0, below60: 0, ratio: 0, exempt: 0, skipped: { local: 0, ci: 0 } }
  const pairHistogram = new Map<string, number>()
  const ciRaised: string[] = []
  for (const page of PAGES) {
    await p.emulateMedia({ reducedMotion: 'reduce' })
    const key0 = basename(page)
    const pageKey = baselineKey(page)
    let registered = false
    // 与正常审计路径同机制：冻结定时追加型 demo，保证基线与门禁两侧测量一致
    if (TIMER_FROZEN_PAGES.has(key0)) await hookTimers(p)
    await p.goto(page, { waitUntil: 'networkidle' })
    await waitForStableDom(p)
    if (TIMER_FROZEN_PAGES.has(key0)) await freezeTimers(p)
    for (const theme of ['light', 'dark'] as const) {
      if (theme === 'dark') {
        await p.evaluate(() => document.documentElement.classList.add('dark'))
        await waitForStableDom(p)
      }
      // 守卫：scope 区域为空时 axe 只会抛「No elements found for include」谜语——先自检并报出页面名
      const scopeCount = await p.evaluate((s) => document.querySelectorAll(s).length, scopeFor(page))
      // 用 throw 而不是「计数 > 0」的弱断言：后者会被 qa:audit 计入弱断言增量（该审计按源码文本匹配，注释里也别写这个模式）
      if (scopeCount === 0) {
        throw new Error(`${pageKey} [${theme}]：${scopeFor(page)} 区域为空（页面 404 / 构建产物缺失？）`)
      }
      const results = (await runAxe(p, PAGE_RULE_EXEMPTIONS[key0] ?? [], scopeFor(page))) as unknown as AxeResultsLike
      const disabledFg = await disabledTextColor(p)
      expect(disabledFg, `${pageKey} [${theme}]：主题必须定义 --oas-color-text-disabled（禁用态豁免依赖它）`).not.toBe(
        DISABLED_COLOR_MISSING,
      )
      const { samples, counts } = collectContrast(key0, results, disabledFg)
      const key = theme === 'dark' ? `${pageKey}::dark` : pageKey
      totals.sampled += samples.length
      totals.below30 += counts.below30
      totals.below45 += counts.below45
      totals.below60 += counts.below60
      totals.ratio += counts.ratio
      totals.exempt += counts.exempt
      totals.skipped.local += counts.skipped
      for (const s of samples.filter((v) => v.score < 60)) {
        const pairKey = `${s.fg} on ${s.bg}`
        pairHistogram.set(pairKey, (pairHistogram.get(pairKey) ?? 0) + 1)
        appendFileSync(CONTRAST_FILE, JSON.stringify({ ...s, theme }) + '\n')
      }
      // 任一字段非零即登记进基线（含 exempt/skipped）：只记 ratio 会让「豁免多但无比值违规」的页
      // 落到 ZERO_COUNTS，存量豁免直接误红或 ratchet 失效
      if (counts.below60 > 0 || counts.ratio > 0 || counts.exempt > 0 || counts.skipped > 0) {
        const prevCi = pickSkip(prevPages[key]?.skipped, 'ci')
        const ci = Math.max(counts.skipped, prevCi)
        if (counts.skipped > prevCi) ciRaised.push(key)
        totals.skipped.ci += ci
        pages[key] = { ...counts, skipped: { local: counts.skipped, ci } }
        registered = true
      }
    }
    // 逐页账本：光/暗两主题都没有任何计数 → 登记为零基线（页覆盖校验据此证明「没有丢页」）
    if (!registered) zeroPages.add(pageKey)
  }
  if (ciRaised.length > 0) {
    console.warn(
      `⚠️ [a11y.spec] 以下页的 skipped.ci 被本次本地实测抬高（旧 ci 侧更低）：${ciRaised.join('、')}。` +
        '本地无法测 CI 排版，需在 CI 上以 CONTRAST_BASELINE=update 重测才能回落。',
    )
  }
  const pairs = [...pairHistogram.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 40)
    .map(([pair, n]) => ({ pair, n }))
  const out = {
    note: '感知对比度 ratchet 基线（只许降不许升）：逐页记录 <30/<45/<60 档节点数、axe 比值违规数、禁用态豁免数（exempt）与无法评分数（skipped，非纯色 fg/bg，双环境 {local, ci}：CI 取 ci 侧、本地取 local 侧）。scannedPages 是本次生成时的扫描页快照，pages ∪ zeroPages 必须恰好覆盖它（zeroPages = 两项全零的页）；当前 docs 新增页按零基线参与门禁，删页/改名须重生成。更新方式见 a11y.spec.ts 顶部说明。',
    totals,
    topPairs: pairs,
    pages,
    zeroPages: [...zeroPages].sort(),
    scannedPages: SCANNED_PAGE_KEYS,
  }
  writeFileSync(BASELINE_FILE, `${JSON.stringify(out, null, 2)}\n`)
  // 生成后立刻自检（结构性保证，防生成逻辑漂移）：
  // ① totals 与逐页求和严格一致；② 快照页全部被 pages/zeroPages 覆盖（页数不硬编码）。
  const written = JSON.parse(readFileSync(BASELINE_FILE, 'utf8'))
  const mismatch = totalsMismatch(written)
  expect(mismatch, `新生成的基线 totals 与 pages 求和不一致：${mismatch.join('；')}`).toEqual([])
  const coverage = pageCoverageIssues(written)
  expect(coverage, `新生成的基线页覆盖不完整（生成漏页/键冲突）：${coverage.join('；')}`).toEqual([])
})

// ---------- totals 求和不变量门禁 ----------
// 门禁本体：已提交基线的五项单值计数 + skipped 双环境两侧都必须等于逐页求和。手改 totals /
// 基线残留已删页面的陈旧条目 / 生成逻辑漂移都会让两侧脱节，这里显式红灯而不是静默放行。
test('a11y 基线结构与自洽：扫描快照逐页覆盖（pages ∪ zeroPages）+ totals 等于逐页求和', () => {
  const baseline = loadBaseline()
  // ① 页覆盖：以生成时扫描快照为真源——快照页不得漏登记、条目不得落在快照外，
  // 快照本身必须仍在当前扫描域内；条目数上界 = 当前扫描页数 × 2 主题。不硬编码任何历史页数常数。
  const coverage = pageCoverageIssues(baseline)
  expect(
    coverage,
    `基线页覆盖与扫描快照不一致（防生成漏页 / docs 删页后残留条目）：${coverage.join('；')}。` +
      '修复：CONTRAST_BASELINE=update --workers=1 重新生成。',
  ).toEqual([])
  // ② 自洽：totals 五项单值 + skipped 双环境等于逐页求和（防手改 totals / 生成逻辑漂移）
  const mismatch = totalsMismatch(baseline)
  expect(
    mismatch,
    `基线 totals 与 pages 求和不一致（防手改 totals / 残留已删页面的陈旧条目）：${mismatch.join('；')}。` +
      '修复：CONTRAST_BASELINE=update 重新生成，或手工把 totals 改回与逐页一致。',
  ).toEqual([])
})

// 双环境口径自检：结构（每条 skipped 都是 {local, ci}）+ 取值（CI 选 ci 侧、本地选 local 侧）+
// 兜底（旧格式纯数字两侧同值，不会静默变 0 放开 ratchet）。
test('a11y 双环境基线口径自检：skipped 必须是 {local, ci}，CI 取 ci 侧、本地取 local 侧', () => {
  const baseline = loadBaseline()
  // ① 结构：全部条目迁移成双环境对象。混用数字会让 CI 侧静默退回本地值 → 跨 OS 误红复发。
  const malformed = Object.entries(baseline.pages)
    .filter(([, c]) => {
      const s = c.skipped as unknown
      return typeof s !== 'object' || s === null || !SKIP_ENVS.every((env) => Number.isFinite((s as EnvCounts)[env]))
    })
    .map(([k]) => k)
  expect(malformed, '基线每条 skipped 必须是 {local, ci} 双环境对象').toEqual([])
  // ② 单调性：ci 侧不得低于 local 侧。跨 OS 采集缺失时按 max(本地, CI) 兜底——反向即说明
  // 采集把某一侧写成了另一侧、或漏了余量，让 CI 口径比本地还紧（会误红）。
  const inverted = Object.entries(baseline.pages)
    .filter(([, c]) => (c.skipped as EnvCounts).ci < (c.skipped as EnvCounts).local)
    .map(([k]) => k)
  expect(inverted, 'skipped.ci 不得低于 skipped.local（基线取两侧较大值）').toEqual([])
  // ③ 口径选择：两侧互不串味
  expect(pickSkip({ local: 3, ci: 11 }, 'ci'), 'CI 环境必须取 ci 侧').toBe(11)
  expect(pickSkip({ local: 3, ci: 11 }, 'local'), '本地环境必须取 local 侧').toBe(3)
  // ④ 旧格式兜底：纯数字两侧同值；缺省为 0（未登记页），不会因结构迁移变 undefined/NaN
  expect(pickSkip(7, 'ci')).toBe(7)
  expect(pickSkip(7, 'local')).toBe(7)
  expect(pickSkip(undefined, 'local')).toBe(0)
})

// 反证自测：篡改 totals 必须被上面的不变量判红——证明门禁真的会咬人，不是恒真检查。
test('a11y 基线不变量自检：篡改 totals 必须被判红（checker 反证）', () => {
  const baseline = loadBaseline()
  // ① 抬高 totals.below60 → 求和校验必须发现
  const inflated = {
    ...baseline,
    totals: { ...baseline.totals, below60: ((baseline.totals.below60 as number) ?? 0) + 7 },
  }
  const m1 = totalsMismatch(inflated)
  expect(
    m1.some((m) => m.startsWith('below60:')),
    '抬高 totals.below60 必须产生 below60 不一致',
  ).toBe(true)
  // ② 删除一个有计数的页（模拟残留清理后忘了同步 totals）→ 求和变小必须被发现
  //    选样不能锁定 ratio>0：存量清零后全站 ratio=0 是达标态，改选任一非零计数字段（exempt 优先），
  //    全零页删除后求和不变、无法触发不一致，不构成有效选样
  const withCount = Object.entries(baseline.pages).find(
    ([, c]) => (c.ratio ?? 0) > 0 || (c.exempt ?? 0) > 0 || (c.below30 ?? 0) > 0,
  )
  expect(withCount !== undefined, '基线里应存在非零计数页（否则本反证选样失效）').toBe(true)
  const removed: Record<string, BaselineCounts> = { ...baseline.pages }
  delete removed[withCount![0]!]
  const m2 = totalsMismatch({ totals: baseline.totals, pages: removed })
  // 删页产生的不一致条数 = 该页非零计数字段数（checker 对每个非零键各报一条）：
  // 从基线现算预期条数（数据派生，随基线演化），qa:audit 弱断言守卫不判弱
  const removedCounts = baseline.pages[withCount![0]!]
  const nonzeroKeys =
    (['below30', 'below45', 'below60', 'ratio', 'exempt'] as const).filter((k) => (removedCounts?.[k] ?? 0) > 0)
      .length + (['local', 'ci'] as const).filter((env) => (removedCounts?.skipped?.[env] ?? 0) > 0).length
  expect(m2.length, `删除有计数的页后 totals 不再等于求和：${nonzeroKeys} 个非零键应各产生一条不一致，必须报红`).toBe(
    nonzeroKeys,
  )
  // ③ 只改 ci 侧 → 本地跑也必须报（两侧都校验，不在本地掩盖 ci 侧手改）
  const ciDrift = {
    ...baseline,
    totals: {
      ...baseline.totals,
      skipped: {
        local: (baseline.totals.skipped as EnvCounts).local,
        ci: (baseline.totals.skipped as EnvCounts).ci + 5,
      },
    },
  }
  expect(
    totalsMismatch(ciDrift).some((m) => m.startsWith('skipped.ci:')),
    '手改 totals.skipped.ci 必须在本地口径也判红',
  ).toBe(true)
  // ④ totals.skipped 退回单值数字（结构退化）必须判红
  const flat = { ...baseline, totals: { ...baseline.totals, skipped: 3730 } }
  expect(
    totalsMismatch(flat).some((m) => m.startsWith('skipped:')),
    'totals.skipped 必须是双环境对象',
  ).toBe(true)
  // ⑤ 快照外的孤儿页键 → 判红（docs 删页/改名后未重生成）
  const orphan = {
    ...baseline,
    pages: { ...baseline.pages, 'ghost-page.html': { ...ZERO_COUNTS, skipped: { local: 0, ci: 0 } } },
  }
  expect(
    pageCoverageIssues(orphan).some((m) => m.includes('ghost-page.html')),
    '快照外的页键必须被判红',
  ).toBe(true)
  // ⑥ 删掉某个零基线页的登记 → 该快照页失联，必须判红（防意外丢页）
  const zeroPage = baseline.zeroPages?.[0] ?? ''
  expect(zeroPage, '基线应登记至少一个零基线页（否则本反证选样失效）').toMatch(/\.html$/)
  const droppedZero = { ...baseline, zeroPages: baseline.zeroPages!.filter((p) => p !== zeroPage) }
  expect(
    pageCoverageIssues(droppedZero).some((m) => m.startsWith('快照页未登记')),
    '快照页既无计数条目又不在 zeroPages 时必须判红',
  ).toBe(true)
  // ⑦ 同一页同时出现在 pages 与 zeroPages → 判红（账本重复）
  const doubleBooked = {
    ...baseline,
    pages: { ...baseline.pages, [zeroPage!]: { ...ZERO_COUNTS, skipped: { local: 0, ci: 0 } } },
  }
  expect(
    pageCoverageIssues(doubleBooked).some((m) => m.includes('同时登记为有计数与零基线')),
    '同一页不得同时登记为有计数与零基线',
  ).toBe(true)
  // ⑧ 缺 zeroPages（旧格式/手写基线）→ 判红（无法证明逐页覆盖）
  expect(
    pageCoverageIssues({ pages: baseline.pages }).some((m) => m.includes('缺少 zeroPages')),
    '缺 zeroPages 的基线必须判红，迫使按新格式重生成',
  ).toBe(true)
  // ⑨ 条目数超过「扫描页数 × 2 主题」→ 判红（键冲突/重复写入）
  const overflow = Object.fromEntries(
    Array.from({ length: SCANNED_PAGE_KEYS.length * 2 + 1 }, (_, i) => [`overflow-${i}.html`, {}]),
  )
  expect(
    pageCoverageIssues({ pages: overflow, zeroPages: [], scannedPages: SCANNED_PAGE_KEYS }).some((m) =>
      m.includes('超过扫描页数 × 2 上界'),
    ),
    '条目数上界必须生效',
  ).toBe(true)
  // ⑩ 快照里有、当前扫描域已没有（docs 删页/改名）→ 判红，迫使重生成
  expect(
    pageCoverageIssues({ ...baseline, scannedPages: [...baseline.scannedPages!, 'deleted-page.html'] }).some((m) =>
      m.includes('当前扫描域外的页'),
    ),
    '快照残留已删页必须判红',
  ).toBe(true)
  // ⑪ 当前扫描域新增页（快照里没有）→ 允许零基线，不强制重跑 update（readdirSync 自动收集语义）
  const omit = SCANNED_PAGE_KEYS[0]!
  const pagesSansOmit = Object.fromEntries(
    Object.entries(baseline.pages).filter(([k]) => k.replace(/::dark$/, '') !== omit),
  )
  const newerPageBaseline = {
    ...baseline,
    pages: pagesSansOmit,
    zeroPages: baseline.zeroPages!.filter((p) => p !== omit),
    scannedPages: baseline.scannedPages!.filter((p) => p !== omit),
  }
  expect(pageCoverageIssues(newerPageBaseline), '当前扫描域新增页应允许零基线（新增 docs 页不强制重跑基线）').toEqual(
    [],
  )
})
