/**
 * 源码级样式/图标约定守卫（vitest，随 pnpm test 全量跑）。
 *
 * 背景一：`:host(...)` 之后链 `:not(...)` 的写法（如 `:host(:hover):not([data-readonly])`）在
 * Chromium 下**整条规则不匹配**——样式静默失效、单测/typecheck 都抓不到，肉眼也容易漏
 * （实测 slider 的纵向拇指 hover 放大因此从未生效）。正确写法是把 `:not` 放进 `:host()` 参数内：
 * `:host(:hover:not([data-readonly]))`（实测可匹配）。
 *
 * 背景二：内联 chevron 图标的 path 被写坏（`M4 6 L8 10 L12 6 L4 12`，标准 V 形后多一段回折线）
 * → 图标渲染成乱纹；visual.spec 只截图不做基线比对，故一路带病发布到 2.5.4。这里锁定
 * 「所有 class="chevron" 的 path 必须是规范 V 形」。
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import {
  ADJACENT_PRESET_PAIRS,
  PRESET_NAMES,
  SEMANTIC_TEXT_NAMES,
  TEXT_ELEVATED_MIN_SCORE,
  TEXT_MAX_HUE_DRIFT,
  TEXT_MIN_DISTANCE,
  TEXT_MIN_SCORE,
  contrastScore,
  hexToOklch,
  hueDiff,
  okDistance,
  parseElevatedBg,
  parsePresetTokens,
  parseSemanticTokens,
  semanticAnchorHue,
  textBgChecks,
  textBgs,
  type SemanticTokens,
} from '../../theme/oklab'
import { chevronDownPath } from '../../icons/src/icons/chevron-down'

const here = dirname(fileURLToPath(import.meta.url))

function walk(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walk(p))
    else if (entry.isFile() && entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')) out.push(p)
  }
  return out
}

/**
 * 找出「:host(...) 的右括号之后紧跟 :not(」的链式写法所在行号。
 * 用括号配对精确定位 :host(...) 的结束位置，因此不会误报参数内的合法写法
 * （如 `:host([data-clear-on='hover']:not(:hover))`）。
 */
function findChainedHostNotLines(text: string): number[] {
  const lines: number[] = []
  const re = /:host\(/g
  let m: RegExpExecArray | null
  while ((m = re.exec(text)) !== null) {
    let depth = 1
    let i = m.index + m[0].length
    while (i < text.length && depth > 0) {
      const c = text[i]
      if (c === '(') depth++
      else if (c === ')') depth--
      i++
    }
    if (text.startsWith(':not(', i)) {
      lines.push(text.slice(0, m.index).split('\n').length)
    }
  }
  return lines
}

describe('样式约定：不得使用 :host(...) 后链 :not(...)（Chromium 下整条规则静默失效）', () => {
  it('全部组件源码无链式 :host(...):not(...) 写法', () => {
    const offenders: string[] = []
    for (const file of walk(here)) {
      const text = readFileSync(file, 'utf8')
      for (const line of findChainedHostNotLines(text)) {
        offenders.push(`${file.slice(here.length + 1)}:${line}`)
      }
    }
    expect(
      offenders,
      '链式 :host(...):not(...) 在 Chromium 下不匹配，请改写为 :host(...:not(...))（参数内写法）',
    ).toEqual([])
  })

  it('守卫自身有效：能识别链式写法、不误报参数内写法', () => {
    expect(findChainedHostNotLines(':host(:hover):not([data-readonly]) .thumb { }')).toEqual([1])
    expect(findChainedHostNotLines(':host([data-clear-on="hover"]:not(:hover):not(:focus-within)) .x { }')).toEqual([])
    expect(findChainedHostNotLines(':host(:hover:not([data-readonly])) .thumb { }')).toEqual([])
  })
})

/** 规范 chevron V 形（与 @oas-ui/icons 的 chevron-down 一致） */
const CANONICAL_CHEVRON = 'M4 6 L8 10 L12 6'

/** 找出 class="chevron" 但 path 非规范 V 形的内联图标（返回违规的 d 值）。
 * 必须锚定 `<path` 元素再取 d——否则 svg 改为消费 icons 包 path（无内联 d=）时，
 * 惰性匹配会跨过元素边界把后续节点的 id="…" 误抓成 d 值（select 迁移时的实测教训）。 */
function findNonCanonicalChevrons(text: string): string[] {
  const bad: string[] = []
  for (const m of text.matchAll(/class="chevron"[\s\S]{0,200}?<path[^>]*?d="([^"]+)"/g)) {
    if (m[1] !== CANONICAL_CHEVRON) bad.push(m[1]!)
  }
  return bad
}

describe('内联图标约定：class="chevron" 的 path 必须是规范 V 形', () => {
  it('icons 包 chevronDownPath 几何即规范 V 形（几何唯一来源：select/invoice 消费它，漂移即红灯）', () => {
    expect(chevronDownPath).toContain(`d="${CANONICAL_CHEVRON}"`)
    // 渲染属性必须自带（invoice 的 select-wrap 场景依赖 stroke=currentColor 走主题色）
    expect(chevronDownPath).toContain('stroke="currentColor"')
  })

  it('全部组件源码的内联 chevron 路径一致（曾写坏为 M4 6 L8 10 L12 6 L4 12 → 图标乱纹）', () => {
    const offenders: string[] = []
    let checked = 0
    for (const file of walk(here)) {
      const raw = readFileSync(file, 'utf8')
      checked += [...raw.matchAll(/class="chevron"[\s\S]{0,200}?<path[^>]*?d="([^"]+)"/g)].length
      for (const d of findNonCanonicalChevrons(raw)) {
        offenders.push(`${file.slice(here.length + 1)}: d="${d}"（应为 "${CANONICAL_CHEVRON}"）`)
      }
    }
    // 扫描到的内联 chevron 数量（新增内联 chevron 时同步更新；用于防「正则失效扫不到任何文件」）。
    // select / invoice 已改消费 icons 包 chevronDownPath（几何唯一来源，见上方断言），不在此计数。
    expect(checked, '内联 chevron 扫描命中数').toBe(5)
    expect(offenders, '内联 chevron 路径与规范 V 形不一致，图标会画歪').toEqual([])
  })

  it('守卫自身有效：能识别坏 path、不误报规范 path', () => {
    const wrap = (d: string): string => `<svg class="chevron" viewBox="0 0 16 16"><path d="${d}"/></svg>`
    expect(findNonCanonicalChevrons(wrap('M4 6 L8 10 L12 6 L4 12'))).toEqual(['M4 6 L8 10 L12 6 L4 12'])
    expect(findNonCanonicalChevrons(wrap(CANONICAL_CHEVRON))).toEqual([])
  })
})

// ---------- theme 预设 -text 档：派生规则守卫（锁色相 + 对比度 + 相邻色距） ----------
// 背景：light 的 gold-text 曾手调成 #6a4c00 只为拉开与 orange 的 RGB 距离，结果 lime↔green
// 只剩 ΔE 3.9、geekblue↔blue 仅 5.1——没有可复算规则，下次再动又会重演。本组守卫把
// docs/ui-spec.md §1.2 的派生规则锁死（阈值常量与离线复算工具同源：packages/theme/oklab.ts）：
//   1. 目标底（light #ffffff/#f5f5f5、dark #18181b/#1d1d20）感知分 ≥ TEXT_MIN_SCORE；
//   2. `-text` 在主题 `--oas-color-bg-elevated` 上感知分 ≥ TEXT_ELEVATED_MIN_SCORE（硬闸 60）——
//      bg-elevated（dark #3f3f46）是 snackbar/toolbar/app-bar/sidebar/segmented/descriptions 等
//      正式表面，真实可达；它不作求解目标，只作约束；
//   3. `-text` 相对本色的色相漂移 ≤ TEXT_MAX_HUE_DRIFT（"gold 不许变成红"）；
//   4. 相邻易混组 ΔE_OK ≥ TEXT_MIN_DISTANCE。
// 复算：node scripts/theme/derive-presets.mjs（含违例清单与推导表）
const THEME_CSS = readFileSync(join(here, '../../theme/index.css'), 'utf8')
const TOKENS = parsePresetTokens(THEME_CSS)
const ELEVATED = parseElevatedBg(THEME_CSS)
const THEME_MODES = ['light', 'dark'] as const

type ThemeMode = (typeof THEME_MODES)[number]

/** 目标底感知分不达标的预设（返回违规明细，空数组 = 通过） */
function contrastViolations(mode: ThemeMode, tokens = TOKENS[mode]): string[] {
  const bgs = textBgs(mode)
  return PRESET_NAMES.filter((name) => bgs.some((bg) => contrastScore(tokens.text[name], bg) < TEXT_MIN_SCORE)).map(
    (name) =>
      `${mode} ${name}-text ${tokens.text[name]}：目标底感知分 ${bgs
        .map((bg) => `${bg}=${contrastScore(tokens.text[name], bg).toFixed(1)}`)
        .join(' / ')} < ${TEXT_MIN_SCORE}`,
  )
}

/** 在主题 bg-elevated 上低于硬闸的预设（空数组 = 通过；light 的 bg-elevated 即白底，被目标底覆盖） */
function elevatedViolations(mode: ThemeMode, tokens = TOKENS[mode]): string[] {
  const bg = ELEVATED[mode]
  return PRESET_NAMES.filter((name) => contrastScore(tokens.text[name], bg) < TEXT_ELEVATED_MIN_SCORE).map(
    (name) =>
      `${mode} ${name}-text ${tokens.text[name]}：bg-elevated(${bg}) 感知分 ${contrastScore(tokens.text[name], bg).toFixed(1)} < ${TEXT_ELEVATED_MIN_SCORE}`,
  )
}

/** 色相漂移超限的预设（空数组 = 通过） */
function hueDriftViolations(mode: ThemeMode, tokens = TOKENS[mode]): string[] {
  return PRESET_NAMES.filter(
    (name) => hueDiff(hexToOklch(tokens.base[name]).h, hexToOklch(tokens.text[name]).h) > TEXT_MAX_HUE_DRIFT,
  ).map((name) => {
    const drift = hueDiff(hexToOklch(tokens.base[name]).h, hexToOklch(tokens.text[name]).h)
    return `${mode} ${name}-text ${tokens.text[name]}：色相漂移 ${drift.toFixed(1)}° > ${TEXT_MAX_HUE_DRIFT}°（本色 ${tokens.base[name]}）`
  })
}

/** 相邻易混组色距不足的预设对（空数组 = 通过） */
function distanceViolations(mode: ThemeMode, tokens = TOKENS[mode]): string[] {
  return ADJACENT_PRESET_PAIRS.filter(
    ([a, b]) => okDistance(hexToOklch(tokens.text[a]), hexToOklch(tokens.text[b])) < TEXT_MIN_DISTANCE,
  ).map(([a, b]) => {
    const d = okDistance(hexToOklch(tokens.text[a]), hexToOklch(tokens.text[b]))
    return `${mode} ${a}-text ${tokens.text[a]} ↔ ${b}-text ${tokens.text[b]}：ΔE ${d.toFixed(1)} < ${TEXT_MIN_DISTANCE}`
  })
}

/** 覆盖若干 `-text` 值后的 token 副本（供守卫自检注入历史缺陷） */
function withText(mode: ThemeMode, overrides: Partial<Record<string, string>>) {
  return { base: TOKENS[mode].base, text: { ...TOKENS[mode].text, ...overrides } }
}

describe('theme 预设 -text 档：目标底感知分 ≥65（light 白底/灰卡底、dark 页底/软底）', () => {
  for (const mode of THEME_MODES) {
    it(`${mode}：全部预设 -text 目标底达标`, () => {
      expect(contrastViolations(mode), '预设 -text 目标底感知分不达标，文字不可读').toEqual([])
    })
  }

  it('守卫自身有效：能识别低对比注入、不误报当前值', () => {
    const injected = withText('light', { gold: '#ffd666' })
    expect(contrastViolations('light', injected)).toHaveLength(1)
    expect(contrastViolations('light')).toEqual([])
  })
})

describe('theme 预设 -text 档：bg-elevated 感知分 ≥60 硬闸（dark #3f3f46 为真实可达表面）', () => {
  for (const mode of THEME_MODES) {
    it(`${mode}：全部预设 -text 在 bg-elevated 上达标`, () => {
      expect(
        elevatedViolations(mode),
        '预设 -text 落在 bg-elevated（snackbar/toolbar/app-bar/sidebar 等正式表面）上低于硬闸，文字不可读',
      ).toEqual([])
    })
  }

  it('守卫自身有效：能捕获「目标底达标、仅 bg-elevated 不达标」的注入、不误报当前值', () => {
    // #ffaa43 在 dark 页底/软底上 65.6/65.0（目标底 ≥65 达标），却在 bg-elevated #3f3f46 上仅 57.1
    // ——证明本断言独立于目标底断言，不是重复覆盖
    const injected = withText('dark', { orange: '#ffaa43' })
    expect(contrastViolations('dark', injected), '该注入值目标底仍达标（是断言独立性的前提）').toEqual([])
    expect(elevatedViolations('dark', injected)).toHaveLength(1)
    expect(elevatedViolations('dark')).toEqual([])
    expect(elevatedViolations('light')).toEqual([])
  })
})

describe('theme 预设 -text 档：锁色相（漂移 ≤ 12°）', () => {
  for (const mode of THEME_MODES) {
    it(`${mode}：全部预设 -text 保持本色相`, () => {
      expect(hueDriftViolations(mode), '预设 -text 色相漂移超限（会把金字调成红字这类事故）').toEqual([])
    })
  }

  it('守卫自身有效：gold 调成 red 能被捕获、当前值不误报', () => {
    expect(hueDriftViolations('light', withText('light', { gold: '#da1e28' })).length, '仅 gold 越界').toBe(1)
    // 本色相跨度远大于阈值：gold(76°) → red(26°) 这种"改色相"必被拦
    expect(hueDiff(hexToOklch('#faad14').h, hexToOklch('#f5222d').h)).toBeGreaterThan(TEXT_MAX_HUE_DRIFT)
    expect(hueDriftViolations('light')).toEqual([])
  })
})

describe('theme 预设 -text 档：相邻易混组 ΔE_OK ≥ 8（gold↔orange / lime↔green / cyan↔blue / geekblue↔blue）', () => {
  for (const mode of THEME_MODES) {
    it(`${mode}：全部相邻组色距达标`, () => {
      expect(distanceViolations(mode), '相邻预设 -text 撞色不可辨，请按 ui-spec §1.2 规则重跑派生工具').toEqual([])
    })
  }

  it('守卫自身有效：能捕获历史撞色（lime/green 3.9、geekblue/blue 5.1）、不误报当前值', () => {
    expect(distanceViolations('light', withText('light', { green: '#357f11' }))).not.toEqual([])
    expect(distanceViolations('light', withText('light', { geekblue: '#2f54eb' }))).not.toEqual([])
    expect(distanceViolations('dark', withText('dark', { geekblue: '#b3c4fb', blue: '#b8d6ff' }))).not.toEqual([])
    // 历史缺陷的确低于下限（该组对若被"改回去"必然 RED）
    expect(okDistance(hexToOklch('#357f11'), hexToOklch('#5a7a0a'))).toBeLessThan(TEXT_MIN_DISTANCE)
    expect(okDistance(hexToOklch('#b3c4fb'), hexToOklch('#b8d6ff'))).toBeLessThan(TEXT_MIN_DISTANCE)
  })
})

// ---------- theme 语义 -text 档：并入与预设同一套派生规则（不再靠「≥60 双底口径」口头约定） ----------
// 语义色 -text 的 info 曾长期卡在 bg-elevated 硬闸边缘（#22d3ee 在 dark #3f3f46 上 59.96 < 60，
// 文档记为存量欠账 57.9）。这里把 success/warning/danger/info 全部纳入：目标底 ≥65、bg-elevated ≥60、
// 锁色相 ≤12°。info 无色板本色，锚点取双主题现有色相中值（INFO_TEXT_HUE_ANCHOR）。
const SEMANTIC = parseSemanticTokens(THEME_CSS)

/** 语义 -text 违规明细（空数组 = 通过） */
function semanticViolations(mode: ThemeMode, tokens: SemanticTokens = SEMANTIC[mode]): string[] {
  const checks = textBgChecks(mode, ELEVATED[mode])
  const out: string[] = []
  for (const name of SEMANTIC_TEXT_NAMES) {
    const hex = tokens.text[name]
    for (const c of checks) {
      const score = contrastScore(hex, c.bg)
      if (score >= c.min) continue
      const label = c.min === TEXT_ELEVATED_MIN_SCORE && c.bg === ELEVATED[mode] ? `bg-elevated(${c.bg})` : c.bg
      out.push(`${mode} ${name}-text ${hex}：${label} 感知分 ${score.toFixed(1)} < ${c.min}`)
    }
    const drift = hueDiff(semanticAnchorHue(tokens, name), hexToOklch(hex).h)
    if (drift > TEXT_MAX_HUE_DRIFT) {
      out.push(`${mode} ${name}-text ${hex}：色相漂移 ${drift.toFixed(1)}° > ${TEXT_MAX_HUE_DRIFT}°`)
    }
  }
  return out
}

function withSemantic(
  mode: ThemeMode,
  overrides: Partial<Record<(typeof SEMANTIC_TEXT_NAMES)[number], string>>,
): SemanticTokens {
  return { base: SEMANTIC[mode].base, text: { ...SEMANTIC[mode].text, ...overrides } }
}

describe('theme 语义 -text 档：与预设同一派生规则（双底 ≥65 / bg-elevated ≥60 / 锁色相 ≤12°）', () => {
  for (const mode of THEME_MODES) {
    it(`${mode}：全部语义 -text 目标底与 bg-elevated 达标`, () => {
      expect(
        semanticViolations(mode),
        '语义 -text 不达标（文字承载面不可读）：按 ui-spec §1.2 规则重新取亮度档，禁止手调绕过',
      ).toEqual([])
    })
  }

  it('守卫自身有效：注入低对比语义值被捕获、当前值不误报', () => {
    expect(semanticViolations('light', withSemantic('light', { warning: '#ffd666' }))).not.toEqual([])
    expect(semanticViolations('light')).toEqual([])
  })

  it('bg-elevated 约束独立：历史 info-text #22d3ee 双底达标、仅 elevated 底不达标（证明非重复覆盖）', () => {
    const debt = semanticViolations('dark', withSemantic('dark', { info: '#22d3ee' }))
    expect(debt.some((v) => v.startsWith('dark info-text') && v.includes('bg-elevated'))).toBe(true)
    expect(
      debt.some((v) => v.startsWith('dark info-text') && v.includes('色相漂移')),
      '该历史值仍满足锁色相',
    ).toBe(false)
  })
})

/**
 * 背景三：`:host { display: ... }` 是 shadow 作者样式，来源与特异性都压过 UA 的
 * `[hidden] { display: none }`——凡 :host 设了 display 的组件，缺 `:host([hidden])` 兜底
 * 就会「宿主写 hidden 仍可见」。2.5.6 曾按报障收口 8 处；2026-09-24 CDN 全量实测仍有
 * 66 组件同病（含 button/icon/tag/input 等高频件，templates 仓字段报告吻合），全量补齐
 * 后立此守卫防新组件再漏。
 */
describe('源码级守卫：:host 设 display 必须带 :host([hidden]) 兜底', () => {
  it('凡含 :host display 规则的样式字面量，必须同时存在 :host([hidden]) 兜底（否则宿主写 hidden 失效）；按字面量粒度检查——单文件多组件（如 anchor.ts 的 AnchorTarget）不漏', () => {
    const files = walk(here).filter((f) => /oas-[^/\\]+\.ts$/.test(f))
    const missing = files.filter((f) => {
      const s = readFileSync(f, 'utf8')
      // 逐样式字面量检查：文件级检查会漏「单文件多 shadow root」的组件（各自独立的 :host 规则）
      const literals = [...s.matchAll(/`[^`]*:host\s*\{[^`]*`/g)].map((m) => m[0])
      return literals.some((lit) => /:host\s*\{[^}]*\bdisplay:\s/.test(lit) && !lit.includes(':host([hidden])'))
    })
    const rel = missing.map((f) => f.slice(here.length + 1))
    expect(rel, `以下 ${rel.length} 个组件缺 :host([hidden]) 兜底（宿主写 hidden 失效）`).toEqual([])
  })
})

/**
 * 容器查询口径守卫（组件内部适配）：容器型必须带名、查询必须同名成对——
 * - 未命名查询会命中「最近的匿名容器」，多层嵌套时误命中（父组件容器接管子组件判定）；
 * - 有 container-name 却无 @container、或有 @container 却无同名容器，都是静默失效的写法。
 * 同时锁定首批试点：迁移后不得回退成视口媒体查询（视口口径只在页面骨架语义下正确）。
 */
describe('容器查询口径（组件内部适配）', () => {
  const PILOTS = [
    { file: 'form/transfer/oas-transfer.ts', name: 'oas-transfer' },
    { file: 'form/upload/oas-upload.ts', name: 'oas-upload' },
    { file: 'commerce/time-select/oas-time-select.ts', name: 'oas-time-select' },
    { file: 'data/card/oas-card.ts', name: 'oas-card' },
  ]

  for (const pilot of PILOTS) {
    it(`${pilot.name}：带名容器 + 同名 @container 规则（不依赖视口断点）`, () => {
      const css = readFileSync(join(here, pilot.file), 'utf8')
      expect(css, '需要 inline-size 容器型（组件按宿主容器宽度自适应）').toContain('container-type: inline-size')
      expect(css).toContain(`container-name: ${pilot.name}`)
      expect(css).toContain(`@container ${pilot.name} (`)
    })
  }

  it('迁移后不残留视口断点的内部适配（transfer 480 / upload 400·340 / time-select 480）', () => {
    const cases: Array<[string, string[]]> = [
      ['form/transfer/oas-transfer.ts', ['480']],
      ['form/upload/oas-upload.ts', ['400', '340']],
      ['commerce/time-select/oas-time-select.ts', ['480']],
    ]
    for (const [file, widths] of cases) {
      const css = readFileSync(join(here, file), 'utf8')
      for (const w of widths) {
        expect(css, `${file} 不应再有 @media (max-width: ${w}px) 的内部适配`).not.toContain(
          `@media (max-width: ${w}px)`,
        )
      }
    }
  })

  it('全库约定：container-name 与 @container 同名成对（防未命名查询与悬空命名）', () => {
    for (const file of walk(here).filter((f) => /oas-[^/\\]+\.ts$/.test(f))) {
      const text = readFileSync(file, 'utf8')
      const rel = file.slice(here.length + 1)
      for (const m of text.matchAll(/container-name:\s*([\w-]+)/g)) {
        expect(text, `${rel} 声明了容器 ${m[1]} 但没有 @container ${m[1]} 查询`).toContain(`@container ${m[1]} (`)
      }
      for (const m of text.matchAll(/@container\s+([\w-]+)\s*\(/g)) {
        expect(text, `${rel} 使用了 @container ${m[1]} 但没有同名 container-name`).toContain(`container-name: ${m[1]}`)
      }
    }
  })
})

/**
 * 视口高度单位守卫（移动端工具栏伸缩）。
 *
 * 背景：移动浏览器地址栏 / 底部工具栏伸缩会改变真正可见的高度——`vh` 按「大视口」算，
 * 底部弹层、全屏浮层、抽屉用 `vh` 会在工具栏收起时虚高、露出时被遮住或抖动；`dvh` 跟随
 * 动态视口。渐进增强的写法是**双声明**：先 `vh`（旧引擎的确定回退），再同值 `dvh`
 * （新旧引擎都可解析时后者覆盖）。顺序不可反——反了旧引擎会停在无法解析的 dvh 上、丢掉
 * 高度上限；只写 dvh 则旧引擎完全没有上限。
 *
 * 本守卫按「属性值」粒度检查：凡 `max-height` 含 `vh` 的声明，下一条声明必须是同值 `dvh`。
 * 例外逐文件登记并写理由（不属「工具栏伸缩会抖」的场景）；豁免若不再命中会报陈旧，防台账腐化。
 */
const DVH_EXEMPT: Record<string, string> = {
  'feedback/notification/notification.ts': '通知堆叠仅 hover 展开（桌面指针专属交互，移动端布局不依赖该上限）',
  'layout/sidebar/oas-sidebar.ts': '侧栏折叠态 flyout（桌面 rail 交互，非移动承载面）',
  'navigation/command/oas-command.ts': '命令面板列表上限（面板不贴底，工具栏伸缩不遮挡内容可达性）',
}

/** 找出「含 vh 的 max-height 声明」后面不是同值 dvh 的位置（纯函数，供守卫与自测共用） */
function findMissingDvhPairs(rawText: string): string[] {
  const problems: string[] = []
  // 去注释：注释可插在双声明之间（说明回退链），不参与顺序判定
  const text = rawText.replace(/\/\*[\s\S]*?\*\//g, '')
  const decls = [...text.matchAll(/max-height:\s*([^;\n}]+);/g)].map((m) => m[1]!.trim())
  decls.forEach((decl, i) => {
    // 只认含「数字 + vh」的声明；dvh 的 vh 前面是字母 d，不命中
    if (!/[0-9]vh\b/.test(decl)) return
    const expected = decl.replace(/([0-9])vh\b/g, '$1dvh')
    if (decls[i + 1] !== expected) problems.push(`max-height: ${decl} → 期望下一条为 max-height: ${expected}`)
  })
  return problems
}

describe('视口高度：max-height 的 vh 必须紧跟同值 dvh 双声明', () => {
  it('全部组件源码遵守「vh 在前、dvh 在后」的回退链', () => {
    const problems: string[] = []
    const exemptHits = new Set<string>()
    for (const file of walk(here)) {
      const rel = file.slice(here.length + 1).replace(/\\/g, '/')
      const hits = findMissingDvhPairs(readFileSync(file, 'utf8'))
      if (hits.length === 0) continue
      if (DVH_EXEMPT[rel]) {
        exemptHits.add(rel)
        continue
      }
      problems.push(...hits.map((h) => `${rel} → ${h}`))
    }
    expect(
      problems,
      `视口高度上限缺 dvh 双声明（移动工具栏伸缩会抖；顺序必须 vh 在前）：\n${problems.join('\n')}`,
    ).toEqual([])
    expect(
      Object.keys(DVH_EXEMPT).filter((rel) => !exemptHits.has(rel)),
      'DVH_EXEMPT 存在不再命中的陈旧条目（已补 dvh 就删掉，台账只减不增）',
    ).toEqual([])
  })

  it('守卫自身有效：能抓只写 vh / 顺序反写 / 值不一致，不误报合规双声明', () => {
    expect(findMissingDvhPairs('a { max-height: 90vh; }')).toHaveLength(1)
    expect(findMissingDvhPairs('a { max-height: 90dvh; max-height: 90vh; }'), '顺序反写（dvh 在前）').toHaveLength(1)
    expect(findMissingDvhPairs('a { max-height: 90vh; max-height: 80dvh; }'), '值不一致').toHaveLength(1)
    // 合规：注释插在中间不算违规；calc(var()) 内只换单位同样成对
    expect(findMissingDvhPairs('a { max-height: 90vh; /* 回退 */ max-height: 90dvh; }')).toEqual([])
    expect(
      findMissingDvhPairs(
        'a { max-height: calc(100vh - var(--oas-space-4)); max-height: calc(100dvh - var(--oas-space-4)); }',
      ),
    ).toEqual([])
    expect(findMissingDvhPairs('a { max-height: var(--x, 85vh); max-height: var(--x, 85dvh); }')).toEqual([])
  })
})
