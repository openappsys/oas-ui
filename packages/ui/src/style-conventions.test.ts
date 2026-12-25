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

/**
 * 找出「-webkit-line-clamp 与无前缀 line-clamp 在同一规则块内并存」的行号。
 * WebKit 27+ 把标准 line-clamp 按 CSS Overflow 4 简写实现：写在 -webkit-line-clamp
 * 之后会把后者重置为 none（其余引擎视为别名），多行钳制整体失效——只保留
 * -webkit-line-clamp 一种声明（display:-webkit-box + -webkit-box-orient 全引擎一致）。
 */
function findLineClampDualBlocks(text: string): number[] {
  const lines: number[] = []
  const re = /-webkit-line-clamp\s*:/g
  let m: RegExpExecArray | null
  while ((m = re.exec(text)) !== null) {
    // -webkit-line-clamp 只出现在叶子规则块的声明区：向前取最近 {，向后配对到其 }
    const open = text.lastIndexOf('{', m.index)
    if (open === -1) continue
    let depth = 1
    let i = open + 1
    while (i < text.length && depth > 0) {
      if (text[i] === '{') depth++
      else if (text[i] === '}') depth--
      i++
    }
    if (/(^|[^\w-])line-clamp\s*:/.test(text.slice(open, i))) {
      lines.push(text.slice(0, m.index).split('\n').length)
    }
  }
  return lines
}

describe('样式约定：-webkit-line-clamp 规则块内禁止并存无前缀 line-clamp（简写会重置前缀属性）', () => {
  it('全部组件源码无 -webkit-line-clamp 与 line-clamp 并存的规则块', () => {
    const offenders: string[] = []
    for (const file of walk(here)) {
      const text = readFileSync(file, 'utf8')
      for (const line of findLineClampDualBlocks(text)) {
        offenders.push(`${file.slice(here.length + 1)}:${line}`)
      }
    }
    expect(
      offenders,
      'WebKit 27+ 将标准 line-clamp 实现为简写，会重置同块内的 -webkit-line-clamp；请删除无前缀 line-clamp 声明',
    ).toEqual([])
  })

  it('守卫自身有效：识别同块并存，不误报单前缀 / 注释 / 类名 / 变量名', () => {
    expect(findLineClampDualBlocks('.x {\n  -webkit-line-clamp: 2;\n  line-clamp: 2;\n}')).toEqual([2])
    expect(findLineClampDualBlocks('.x { -webkit-line-clamp: 2; line-clamp: 2; }')).toEqual([1])
    expect(findLineClampDualBlocks('.x {\n  -webkit-line-clamp: 2;\n  overflow: hidden;\n}')).toEqual([])
    expect(findLineClampDualBlocks('.x { -webkit-line-clamp: var(--a, 2); }')).toEqual([])
    expect(findLineClampDualBlocks('/* line-clamp 说明：走 -webkit-line-clamp 声明 */')).toEqual([])
    expect(findLineClampDualBlocks('.text.line-clamp { -webkit-line-clamp: 2; }')).toEqual([])
    expect(findLineClampDualBlocks('.x { --oas-line-clamp: 2; -webkit-line-clamp: var(--oas-line-clamp); }')).toEqual(
      [],
    )
  })
})

/**
 * 找出把阴影 token `--oas-focus-ring` 写进 outline 的声明所在行号。
 * --oas-focus-ring 是 box-shadow 简写（`0 0 0 2px ...`），作 outline 值是非法 CSS 会被浏览器整条丢弃；
 * 先剥离块注释（保留换行以维持行号）防止注释举例误报。
 */
function findFocusRingOutlineViolations(text: string): number[] {
  const stripped = text.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '))
  const lines: number[] = []
  for (const m of stripped.matchAll(/outline\s*:\s*[^;{}]*var\(\s*--oas-focus-ring\s*\)/g)) {
    lines.push(stripped.slice(0, m.index).split('\n').length)
  }
  return lines
}

describe('焦点环约定：--oas-focus-ring 为阴影值，禁止写进 outline（非法声明被 UA 丢弃）', () => {
  it('全库源码不得把 --oas-focus-ring 写进 outline（统一用 outline: none + box-shadow 焦点环）', () => {
    const offenders: string[] = []
    for (const file of walk(here)) {
      const text = readFileSync(file, 'utf8')
      for (const line of findFocusRingOutlineViolations(text)) {
        offenders.push(`${file.slice(here.length + 1)}:${line}`)
      }
    }
    expect(
      offenders,
      '--oas-focus-ring 是 box-shadow 简写，写进 outline 会被浏览器整条丢弃（常规模式焦点环不可见）；改用 outline: none + box-shadow（内嵌防裁切用 inset）',
    ).toEqual([])
  })

  it('守卫自身有效：识别两种误写形式、不误报 box-shadow 焦点环与合法 outline', () => {
    expect(findFocusRingOutlineViolations('.x:focus-visible {\n  outline: var(--oas-focus-ring);\n}')).toEqual([2])
    expect(
      findFocusRingOutlineViolations('.x:focus-visible {\n  outline: 2px solid var(--oas-focus-ring);\n}'),
    ).toEqual([2])
    expect(findFocusRingOutlineViolations('.x:focus-visible { box-shadow: var(--oas-focus-ring); }')).toEqual([])
    expect(findFocusRingOutlineViolations('.x { outline: var( --oas-focus-ring ); }')).toEqual([1])
    expect(findFocusRingOutlineViolations('.x:focus-visible { box-shadow: inset var(--oas-focus-ring); }')).toEqual([])
    expect(findFocusRingOutlineViolations('.x:focus-visible { outline: 2px solid var(--oas-color-primary); }')).toEqual(
      [],
    )
    expect(findFocusRingOutlineViolations('/* outline: var(--oas-focus-ring) 反例说明 */\n.x {}')).toEqual([])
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
 * 同时锁定容器口径的落地清单：迁移后不得回退成视口媒体查询（视口口径只在页面骨架语义下正确）。
 */
/**
 * 视口宽度媒体查询的识别正则：`@media` 后允许任意修饰串（`screen and` / `only screen and` /
 * `print and` …）再跟宽度条件。旧写法 `/@media \((min|max)-width:/` 要求左括号紧跟 `@media`，
 * 会被 `@media screen and (min-width: …)` 绕过（守卫失效），故改为 `[^{]*` 吃掉前导修饰。
 */
const VIEWPORT_WIDTH_MEDIA_QUERY = /@media[^{]*\((min|max)-width:/

interface ContainerFileSource {
  path: string
  text: string
}

interface CrossDirContainerEntry {
  name: string
  declareFile: string
  queryFile: string
  reason: string
}

/**
 * 跨目录共享容器显式白名单（同一容器名在 A 组件目录声明、B 组件目录查询）。
 * 同组件目录跨文件（含组件子目录 helper）已由目录聚合自动放行，无需登记；
 * 跨目录共享必须逐条写明声明文件、查询文件与理由，声明/查询消失即报陈旧。
 */
const CROSS_DIR_CONTAINER_PAIRS: CrossDirContainerEntry[] = []

/** 同组件目录口径：`<族>/<组件>/...`（含组件内子目录 helper）归为同一组件目录 */
function containerComponentDir(file: string): string {
  const parts = file.replace(/\\/g, '/').split('/')
  return parts.length >= 3 ? `${parts[0]}/${parts[1]}` : parts.slice(0, -1).join('/')
}

/**
 * 容器名与 @container 同名成对检查（纯函数，供全库守卫与红绿自测共用）：
 * - 声明侧：同组件目录任一文件有同名 `@container <name> (` 即合规（JS 判定容器名跳过）；
 *   跨目录共享须在 CROSS_DIR_CONTAINER_PAIRS 登记对应的声明/查询文件；
 * - 查询侧：同组件目录任一文件有 `container-name: <name>` 即合规，跨目录同样走登记表；
 * - 登记表按「消费制」逐条校验：声明/查询仍存在、理由非空才参与豁免；一条登记对应一对跨目录
 *   声明 ↔ 查询，消费到任一侧豁免即有效（兼容 1 声明 N 查询 / 声明目录已自配对）；两侧均未
 *   消费才报 stale（同目录冗余登记、完全重复登记、声明/查询已删）。
 */
function findContainerPairIssues(
  files: ContainerFileSource[],
  allowlist: CrossDirContainerEntry[] = CROSS_DIR_CONTAINER_PAIRS,
  jsResolved: ReadonlySet<string> = new Set(),
): { issues: string[]; stale: string[] } {
  const declarations: Array<{ file: string; name: string }> = []
  const queries: Array<{ file: string; name: string }> = []
  for (const { path, text } of files) {
    const file = path.replace(/\\/g, '/')
    for (const m of text.matchAll(/container-name:\s*([\w-]+)/g)) {
      // CSS 关键字 none 表示取消容器命名（重置写法），不是容器名
      if (m[1] === 'none') continue
      declarations.push({ file, name: m[1]! })
    }
    for (const m of text.matchAll(/@container\s+([\w-]+)\s*\(/g)) {
      queries.push({ file, name: m[1]! })
    }
  }
  const declarationScopes = new Map<string, Set<string>>()
  const queryScopes = new Map<string, Set<string>>()
  for (const decl of declarations) {
    const scopes = declarationScopes.get(decl.name) ?? new Set<string>()
    scopes.add(containerComponentDir(decl.file))
    declarationScopes.set(decl.name, scopes)
  }
  for (const query of queries) {
    const scopes = queryScopes.get(query.name) ?? new Set<string>()
    scopes.add(containerComponentDir(query.file))
    queryScopes.set(query.name, scopes)
  }
  const hasDecl = (file: string, name: string): boolean =>
    declarations.some((d) => d.file === file.replace(/\\/g, '/') && d.name === name)
  const hasQuery = (file: string, name: string): boolean =>
    queries.some((q) => q.file === file.replace(/\\/g, '/') && q.name === name)

  // 预先校验登记自身有效性：文件与容器名仍存在、理由非空；无效登记者不参与豁免
  const entries = allowlist.map((entry) => {
    const declareFile = entry.declareFile.replace(/\\/g, '/')
    const queryFile = entry.queryFile.replace(/\\/g, '/')
    const declareOk = hasDecl(declareFile, entry.name)
    const queryOk = hasQuery(queryFile, entry.name)
    const hasReason = (entry.reason ?? '').trim() !== ''
    return { entry, declareFile, queryFile, declareOk, queryOk, hasReason, usedByDecl: false, usedByQuery: false }
  })

  const issues: string[] = []
  for (const decl of declarations) {
    if (jsResolved.has(decl.name)) continue
    const scope = containerComponentDir(decl.file)
    if (queryScopes.get(decl.name)?.has(scope)) continue
    const hit = entries.find(
      (e) =>
        e.declareOk &&
        e.queryOk &&
        e.hasReason &&
        e.entry.name === decl.name &&
        e.declareFile === decl.file &&
        e.queryFile !== decl.file,
    )
    if (hit) {
      hit.usedByDecl = true
      continue
    }
    issues.push(
      `${decl.file} 声明了容器 ${decl.name} 但没有同组件目录的 @container ${decl.name} 查询（跨目录共享请登记 CROSS_DIR_CONTAINER_PAIRS）`,
    )
  }
  for (const query of queries) {
    const scope = containerComponentDir(query.file)
    if (declarationScopes.get(query.name)?.has(scope)) continue
    const hit = entries.find(
      (e) =>
        e.declareOk &&
        e.queryOk &&
        e.hasReason &&
        e.entry.name === query.name &&
        e.queryFile === query.file &&
        e.declareFile !== query.file,
    )
    if (hit) {
      hit.usedByQuery = true
      continue
    }
    issues.push(`${query.file} 使用了 @container ${query.name} 但没有同组件目录的 container-name: ${query.name}`)
  }
  const stale: string[] = []
  for (const e of entries) {
    const { entry, declareOk, queryOk, hasReason } = e
    if (!declareOk || !queryOk) {
      stale.push(
        `${entry.name}（${entry.declareFile} ↔ ${entry.queryFile}）登记已陈旧（声明=${declareOk} 查询=${queryOk}）`,
      )
    } else if (!hasReason) {
      stale.push(`${entry.name}（${entry.declareFile} ↔ ${entry.queryFile}）登记缺理由`)
    } else if (!e.usedByDecl && !e.usedByQuery) {
      stale.push(
        `${entry.name}（${entry.declareFile} ↔ ${entry.queryFile}）登记未消费到任何跨目录豁免（同目录冗余或重复登记）`,
      )
    }
  }
  return { issues, stale }
}

describe('容器查询口径（组件内部适配）', () => {
  const PILOTS = [
    { file: 'form/transfer/oas-transfer.ts', name: 'oas-transfer' },
    { file: 'form/upload/oas-upload.ts', name: 'oas-upload' },
    { file: 'commerce/time-select/oas-time-select.ts', name: 'oas-time-select' },
    { file: 'data/card/oas-card.ts', name: 'oas-card' },
    // 第二波：组件内部适配迁移（视口媒体查询 → 容器查询）
    { file: 'layout/masonry/oas-masonry.ts', name: 'oas-masonry' },
    { file: 'commerce/category/oas-category.ts', name: 'oas-category' },
    { file: 'form/matrix/oas-matrix.ts', name: 'oas-matrix' },
    // opt-in 断点口径：`breakpoint-scope="container"` 时命名容器生效
    { file: 'layout/flex/oas-flex.ts', name: 'oas-flex' },
  ]

  /**
   * 例外台账：容器型只对外提供查询挂点、组件内部判定走 JS（无同名 @container）。
   *
   * 成因固定：`@container` 查询的是**祖先**容器，容器自身不可查询自己——响应式值若写在
   * 组件根元素上（`oas-grid` 的 `grid-column` / `columns`），CSS 无法按容器宽度改写，
   * 只能由 JS 观察宿主宽度（`shared/container-breakpoint` 的 `observeInlineSize`）落值。
   * 容器名仍对外暴露，宿主可直接写 `@container oas-grid (...)` 定制自己的后代样式。
   *
   * 新增条目须写明成因；条目对应文件必须仍声明该容器名（防台账陈旧）。
   */
  const JS_RESOLVED_CONTAINERS: Array<{ name: string; file: string }> = [
    { name: 'oas-grid', file: 'layout/grid/oas-grid.ts' },
  ]

  for (const pilot of PILOTS) {
    it(`${pilot.name}：带名容器 + 同名 @container 规则（不依赖视口断点）`, () => {
      const css = readFileSync(join(here, pilot.file), 'utf8')
      expect(css, '需要 inline-size 容器型（组件按宿主容器宽度自适应）').toContain('container-type: inline-size')
      expect(css).toContain(`container-name: ${pilot.name}`)
      expect(css).toContain(`@container ${pilot.name} (`)
    })
  }

  it('JS 判定的对外容器：容器名仍在源码声明（防台账陈旧）', () => {
    for (const entry of JS_RESOLVED_CONTAINERS) {
      const css = readFileSync(join(here, entry.file), 'utf8')
      expect(css, `${entry.file} 应仍声明 ${entry.name} 容器型`).toContain('container-type: inline-size')
      expect(css).toContain(`container-name: ${entry.name}`)
    }
  })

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

  it('第二波迁移组件不再出现视口宽度媒体查询（masonry / category / matrix）', () => {
    const files = ['layout/masonry/oas-masonry.ts', 'commerce/category/oas-category.ts', 'form/matrix/oas-matrix.ts']
    for (const file of files) {
      const css = readFileSync(join(here, file), 'utf8')
      expect(css, `${file} 的组件内部适配应全部按容器口径`).not.toMatch(VIEWPORT_WIDTH_MEDIA_QUERY)
    }
  })

  it('守卫正则自测：带修饰串的 @media 宽度查询同样命中（`screen and (...)` 不能绕过）', () => {
    const caught = [
      '@media (min-width: 640px)',
      '@media (max-width: 480px)',
      '@media screen and (min-width: 640px)',
      '@media only screen and (max-width: 480px)',
      '@media print and (min-width: 40rem)',
    ]
    for (const sample of caught) expect(sample, sample).toMatch(VIEWPORT_WIDTH_MEDIA_QUERY)
    // 非宽度条件与容器查询不误判（容器口径、用户偏好、forced-colors 都是合法写法）
    const ignored = [
      '@media (prefers-reduced-motion: reduce)',
      '@media (forced-colors: active)',
      '@media (prefers-color-scheme: dark)',
      '@container oas-masonry (min-width: 640px)',
      '@supports (display: grid)',
    ]
    for (const sample of ignored) expect(sample, sample).not.toMatch(VIEWPORT_WIDTH_MEDIA_QUERY)
  })

  it('容器型宿主必须有确定宽度（inline-size:100%）：防 flex / grid 父级里被尺寸包含压成 0 宽', () => {
    // 实证：category 首版只加 container-type 未给宽度，文档站 demo 块是 flex 行 → 宿主宽度
    // 退化为内容尺寸（尺寸包含下算 0），类目树被压成竖排单字。容器型节点必须自带定宽声明。
    const files = [
      'layout/masonry/oas-masonry.ts',
      'commerce/category/oas-category.ts',
      'form/matrix/oas-matrix.ts',
      'layout/grid/oas-grid.ts',
      'layout/flex/oas-flex.ts',
    ]
    for (const file of files) {
      const css = readFileSync(join(here, file), 'utf8')
      expect(css, `${file} 的容器型宿主需要 inline-size: 100%`).toContain('inline-size: 100%')
    }
  })

  it('全库约定：container-name 与 @container 同名成对（同组件目录跨文件聚合，防未命名查询与悬空命名）', () => {
    const jsResolved = new Set(JS_RESOLVED_CONTAINERS.map((c) => c.name))
    const files = walk(here).map((file) => ({
      path: file.slice(here.length + 1).replace(/\\/g, '/'),
      text: readFileSync(file, 'utf8'),
    }))
    const { issues, stale } = findContainerPairIssues(files, CROSS_DIR_CONTAINER_PAIRS, jsResolved)
    expect(issues, `容器名与 @container 查询未成对：\n${issues.join('\n')}`).toEqual([])
    expect(stale, 'CROSS_DIR_CONTAINER_PAIRS 存在陈旧或无效登记（容器名/声明文件/查询文件已变更或缺理由）').toEqual([])
  })

  it('守卫自身有效：同组件目录跨文件成对合规、悬空命名仍报、跨目录共享需登记且陈旧登记者报错', () => {
    const mk = (pairs: Record<string, string>) => Object.entries(pairs).map(([path, text]) => ({ path, text }))
    // 单文件成对（现状不回归）
    expect(
      findContainerPairIssues(
        mk({
          'layout/demo/oas-demo.ts':
            '.a { container-name: oas-demo; }\n@container oas-demo (min-width: 640px) { .b {} }',
        }),
      ).issues,
    ).toEqual([])
    // 同组件目录跨文件（含组件子目录 helper）：声明与查询分居两文件仍成对
    expect(
      findContainerPairIssues(
        mk({
          'layout/demo/oas-demo.ts': '.a { container-name: oas-demo; }',
          'layout/demo/style.ts': '@container oas-demo (min-width: 640px) { .b {} }',
        }),
      ).issues,
    ).toEqual([])
    expect(
      findContainerPairIssues(
        mk({
          'data/table/oas-table.ts': '.a { container-name: oas-table; }',
          'data/table/style/base.ts': '@container oas-table (min-width: 640px) { .b {} }',
        }),
      ).issues,
    ).toEqual([])
    // 真正悬空命名仍报
    expect(
      findContainerPairIssues(mk({ 'layout/demo/oas-demo.ts': '.a { container-name: oas-demo; }' })).issues,
    ).toHaveLength(1)
    expect(
      findContainerPairIssues(mk({ 'layout/demo/oas-demo.ts': '@container oas-demo (min-width: 640px) {}' })).issues,
    ).toHaveLength(1)
    // 跨目录共享：未登记报错
    const cross = mk({
      'layout/a/oas-a.ts': '.a { container-name: shared-c; }',
      'layout/b/oas-b.ts': '@container shared-c (min-width: 640px) {}',
    })
    expect(findContainerPairIssues(cross).issues, '跨目录未登记').toHaveLength(2)
    const allow = [
      {
        name: 'shared-c',
        declareFile: 'layout/a/oas-a.ts',
        queryFile: 'layout/b/oas-b.ts',
        reason: '显式跨组件复用共享容器',
      },
    ]
    expect(findContainerPairIssues(cross, allow).issues).toEqual([])
    // 陈旧登记（声明已删）报错
    expect(
      findContainerPairIssues(mk({ 'layout/b/oas-b.ts': '@container shared-c (min-width: 640px) {}' }), allow).stale,
    ).toHaveLength(1)
    expect(
      findContainerPairIssues(mk({ 'layout/a/oas-a.ts': '.a { container-name: shared-c; }' }), allow).stale,
    ).toHaveLength(1)
    // 缺理由报错（空白串 / 空串 / 缺省均不放行无理由豁免）
    for (const badReason of ['  ', '', undefined] as Array<string | undefined>) {
      const noReason = findContainerPairIssues(cross, [{ ...allow[0]!, reason: badReason as string }])
      expect(noReason.issues, `reason=${JSON.stringify(badReason)} 不应豁免`).toHaveLength(2)
      expect(noReason.stale).toHaveLength(1)
    }
    // 片段/文件路径不匹配：声明写在别的文件，登记指向未声明的文件 → 两侧仍报未成对 + 登记报陈旧
    const wrongFile = findContainerPairIssues(
      mk({
        'layout/a/oas-a.ts': '.a { container-name: shared-c; }',
        'layout/a/other.ts': '.x {}',
        'layout/b/oas-b.ts': '@container shared-c (min-width: 640px) {}',
      }),
      [{ ...allow[0]!, declareFile: 'layout/a/other.ts' }],
    )
    expect(wrongFile.issues).toHaveLength(2)
    expect(wrongFile.stale).toHaveLength(1)
    // 一条登记只消费一对跨目录命中：同目录本已成对（无需跨目录豁免）的冗余登记报陈旧
    const redundant = findContainerPairIssues(
      mk({
        'layout/a/oas-a.ts': '.a { container-name: shared-c; }',
        'layout/a/style.ts': '@container shared-c (min-width: 640px) {}',
      }),
      [{ ...allow[0]!, queryFile: 'layout/a/style.ts' }],
    )
    expect(redundant.issues).toEqual([])
    expect(redundant.stale).toHaveLength(1)
    // 重复登记同一对跨目录文件：第二条未消费，报陈旧
    const duplicated = findContainerPairIssues(cross, [allow[0]!, { ...allow[0]! }])
    expect(duplicated.issues).toEqual([])
    expect(duplicated.stale).toHaveLength(1)
    // 1 份声明 → 2 个跨目录查询目录：两条登记均为承重登记（第二条由查询侧消费），0 issue 0 stale
    const oneToMany = findContainerPairIssues(
      mk({
        'layout/a/oas-a.ts': '.a { container-name: shared-c; }',
        'layout/b/oas-b.ts': '@container shared-c (min-width: 640px) {}',
        'layout/c/oas-c.ts': '@container shared-c (min-width: 640px) {}',
      }),
      [allow[0]!, { ...allow[0]!, queryFile: 'layout/c/oas-c.ts', reason: '同一共享容器供第二个跨目录组件查询' }],
    )
    expect(oneToMany.issues).toEqual([])
    expect(oneToMany.stale).toEqual([])
    // 2 份跨目录声明 → 1 个跨目录查询目录（对称扇入）：两条登记均有效，0 issue 0 stale
    const manyToOne = findContainerPairIssues(
      mk({
        'layout/a/oas-a.ts': '.a { container-name: shared-c; }',
        'layout/d/oas-d.ts': '.d { container-name: shared-c; }',
        'layout/b/oas-b.ts': '@container shared-c (min-width: 640px) {}',
      }),
      [allow[0]!, { ...allow[0]!, declareFile: 'layout/d/oas-d.ts', reason: '同一查询组件复用第二个跨目录容器声明' }],
    )
    expect(manyToOne.issues).toEqual([])
    expect(manyToOne.stale).toEqual([])
    // 声明目录自身已同目录自配对，另有他目录跨目录查询：声明侧同目录命中提前 skip，
    // 登记仅由查询侧消费，仍是唯一承重登记（0 issue 0 stale）
    const selfPairedDecl = findContainerPairIssues(
      mk({
        'layout/a/oas-a.ts': '.a { container-name: shared-c; }',
        'layout/a/style.ts': '@container shared-c (min-width: 640px) {}',
        'layout/b/oas-b.ts': '@container shared-c (min-width: 640px) {}',
      }),
      allow,
    )
    expect(selfPairedDecl.issues).toEqual([])
    expect(selfPairedDecl.stale).toEqual([])
    // JS 判定容器（对外暴露无同名查询）仍豁免声明侧
    expect(
      findContainerPairIssues(
        mk({ 'layout/grid/oas-grid.ts': '.a { container-name: oas-grid; }' }),
        [],
        new Set(['oas-grid']),
      ).issues,
    ).toEqual([])
    // 同前缀兄弟目录（form/input 与 form/input-number）不得按 '-' 前缀坍缩为同一组件目录
    expect(
      findContainerPairIssues(
        mk({
          'form/input/oas-input.ts': '.a { container-name: oas-input; }',
          'form/input-number/oas-input-number.ts': '@container oas-input (min-width: 640px) {}',
        }),
      ).issues,
      '同前缀兄弟目录应报悬空',
    ).toHaveLength(2)
  })
})

/**
 * 视口高度单位守卫（移动端工具栏伸缩）。
 *
 * 背景：移动浏览器地址栏 / 底部工具栏伸缩会改变真正可见的高度——`vh` 按「大视口」算，
 * 底部弹层、全屏浮层、抽屉用 `vh` 会在工具栏收起时虚高、露出时被遮住或抖动；`dvh` 跟随
 * 动态视口。回退写法分两种形态，失效时机不同：
 *
 * 1. **字面量**（`90vh` / `calc(100vh - var(...))`）：旧引擎在解析期就丢弃不认识的 dvh 声明，
 *    所以「先 vh、下一行同值 dvh」的双声明能正确回退（顺序不可反）。
 * 2. **`var()` 形式**（`var(--x, 85vh)`）：自定义属性替换发生在计算值阶段，替换结果非法时
 *    声明在 computed-value 阶段失效、属性回到初始值（如 `max-height: none`）——**不会**回退到
 *    上一条声明。所以 dvh 必须写进 `@supports (height: 100dvh)` 块（基础规则保留 vh 值），
 *    且基础 vh 不得写在同一块里。
 *
 * 例外逐条登记「文件 + 归一空白后的精确声明片段 + 理由」（不属「工具栏伸缩会抖」的场景）；
 * 一条豁免只消费一条命中，片段未命中或不再出现命中都报陈旧，禁止退化为整文件豁免。
 */
interface DvhExemption {
  file: string
  /** 精确声明片段（比较前把连续空白归一为单空格，并忽略结尾分号） */
  snippet: string
  reason: string
}

const DVH_EXEMPT: DvhExemption[] = [
  {
    file: 'feedback/notification/notification.ts',
    snippet: 'max-height: 60vh;',
    reason:
      '通知堆叠展开区的列表内上限（非贴底浮层承载面：通知栈贴视口边缘定位，展开项各自封顶不承担可达性锁定；触屏点按展开与 hover 共用同一上限）',
  },
  {
    file: 'layout/sidebar/oas-sidebar.ts',
    snippet: 'max-height: 70vh;',
    reason: '侧栏折叠图标条态的子菜单 flyout（桌面折叠态交互；移动端走抽屉，不渲染该面板）',
  },
  {
    file: 'navigation/command/oas-command.ts',
    snippet: 'max-height: 40vh;',
    reason: '命令面板列表上限（面板不贴底，工具栏伸缩不遮挡内容可达性）',
  },
]

/** 视口高度治理的属性面（height 用于布局锁定，max-height 用于浮层上限） */
const DVH_PROPS = ['height', 'max-height'] as const

/** 片段空白归一：连续空白压成单空格并去首尾空白（声明换行/缩进漂移不影响匹配） */
function normalizeDvhSnippet(snippet: string): string {
  return snippet.replace(/\s+/g, ' ').trim()
}

/** 从命中消息取声明片段（`prop: value → 原因` 的前半段），归一空白并去结尾分号 */
function dvhHitDeclaration(hit: string): string {
  return normalizeDvhSnippet(hit.split(' → ')[0] ?? hit).replace(/;$/, '')
}

/**
 * 消费 snippet 级豁免台账（纯函数，供守卫与自测共用）：
 * - 一条豁免只消费一条命中（同文件同片段重复命中须逐条登记）；
 * - 片段未命中 / 无命中 / 缺理由 → 记入 stale（陈旧或无效豁免）；
 * - 未被消费的命中 → 记入 problems（真实违规）。
 */
function applyDvhExemptions(
  files: Array<{ file: string; hits: string[] }>,
  exemptions: DvhExemption[],
): { problems: string[]; stale: string[] } {
  const remaining = new Map<string, string[]>()
  for (const { file, hits } of files) {
    const key = file.replace(/\\/g, '/')
    if (hits.length > 0) remaining.set(key, [...hits])
  }
  const stale: string[] = []
  for (const exemption of exemptions) {
    const key = exemption.file.replace(/\\/g, '/')
    const list = remaining.get(key)
    const snippet = normalizeDvhSnippet(exemption.snippet ?? '').replace(/;$/, '')
    const valid = snippet !== '' && (exemption.reason ?? '').trim() !== ''
    const index = valid ? (list?.findIndex((hit) => dvhHitDeclaration(hit) === snippet) ?? -1) : -1
    if (index < 0) {
      stale.push(`${key} → ${exemption.snippet ?? ''}`)
      continue
    }
    list!.splice(index, 1)
  }
  const problems: string[] = []
  for (const [file, hits] of remaining) {
    for (const hit of hits) problems.push(`${file} → ${hit}`)
  }
  return { problems, stale }
}

/**
 * 扫描前清洗源码：块注释、// 行注释与单/双引号字符串内容替换为等长空白（保留换行）。
 * - 注释里的 @supports / vh 示例不参与扫描（防误报）；
 * - 字符串内容不当声明值扫描（`content: "90vh"` 不误报）；
 * - 保留引号位置且内容清空，条件里的 `@supports (font-family: "Foo")` 仍能被块头识别。
 */
function stripCommentsAndStringContents(raw: string): string {
  const out: string[] = []
  let i = 0
  const n = raw.length
  while (i < n) {
    const ch = raw[i]!
    const next = raw[i + 1]
    if (ch === '/' && next === '*') {
      out.push(' ', ' ')
      i += 2
      while (i < n && !(raw[i] === '*' && raw[i + 1] === '/')) {
        out.push(raw[i] === '\n' ? '\n' : ' ')
        i++
      }
      if (i < n) {
        out.push(' ', ' ')
        i += 2
      }
      continue
    }
    if (ch === '/' && next === '/' && raw[i - 1] !== ':') {
      while (i < n && raw[i] !== '\n') {
        out.push(' ')
        i++
      }
      continue
    }
    if (ch === '"' || ch === "'") {
      const quote = ch
      out.push(quote)
      i++
      while (i < n) {
        const c = raw[i]!
        if (c === '\\' && i + 1 < n) {
          out.push(' ', raw[i + 1] === '\n' ? '\n' : ' ')
          i += 2
          continue
        }
        if (c === quote) {
          out.push(quote)
          i++
          break
        }
        if (c === '\n') {
          // 未闭合字符串防御：遇换行终止，避免吞掉后续 CSS 模板
          out.push('\n')
          i++
          break
        }
        out.push(' ')
        i++
      }
      continue
    }
    out.push(ch)
    i++
  }
  return out.join('')
}

/**
 * 找出 dvh 回退不成立的位置（纯函数，供守卫与自测共用）：
 * - 字面量 vh：同一规则块内的下一条同属性声明必须是同值 dvh（parse-time 回退链，跨块不成立）；
 * - `var()` 形式 vh：必须在 `@supports (height: 100dvh)` 块内有同属性同值的 dvh 声明，
 *   且基础 vh 声明本身不得位于该块内；
 * - `var()` 形式 dvh：必须位于 `@supports (height: 100dvh)` 块内（否则 computed-value 失效丢上限）；
 * - 任意 `@supports` 块内的字面量 vh：约定块内不写视口高度字面量，避免条件分支与基础回退链脱节。
 */
function findDvhFallbackIssues(rawText: string): string[] {
  const issues: string[] = []
  // 扫描前剥离注释与引号字符串内容：注释可插在声明之间（说明回退链），不参与顺序判定
  const text = stripCommentsAndStringContents(rawText)
  const collectBlockRanges = (header: RegExp): Array<[number, number]> => {
    const ranges: Array<[number, number]> = []
    for (const m of text.matchAll(header)) {
      const open = (m.index ?? 0) + m[0].length - 1
      let depth = 0
      for (let i = open; i < text.length; i++) {
        if (text[i] === '{') depth++
        else if (text[i] === '}') {
          depth--
          if (depth === 0) {
            ranges.push([open, i])
            break
          }
        }
      }
    }
    return ranges
  }
  // @supports (height: 100dvh) 块范围：探测条件只认这一种写法（dvh 门控判定用）
  const supportsRanges = collectBlockRanges(/@supports\s*\(\s*height:\s*100dvh\s*\)\s*\{/g)
  const inSupports = (idx: number): boolean => supportsRanges.some(([s, e]) => idx > s && idx < e)
  // 任意 @supports (...) 块范围：条件内引号字符串内容已清空，块头仍可识别
  const allSupportsRanges = collectBlockRanges(
    /@supports\s+(?:not\s+)?(?:\([^{};]*\)|selector\([^{};]*\))(?:\s*(?:and|or)\s*(?:\([^{};]*\)|selector\([^{};]*\)))*\s*\{/g,
  )
  const inAnySupports = (idx: number): boolean => allSupportsRanges.some(([s, e]) => idx > s && idx < e)
  // 括号深度前缀表 + 「同一规则块」判定：字面量配对只对同一规则块内的相邻声明成立——
  // `.a{max-height:90vh}` 后接 `.b{max-height:90dvh}` 是两条独立规则，旧引擎不会「丢弃第二条、
  // 保留第一条」，配对跨块即回退链不成立（须报错，不能因文档顺序相邻而误判合规）。
  const depths = new Array<number>(text.length + 1).fill(0)
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    depths[i + 1] = depths[i]! + (ch === '{' ? 1 : ch === '}' ? -1 : 0)
  }
  const sameRuleBlock = (from: number, to: number): boolean =>
    depths[from] === depths[to] && !/[{}]/.test(text.slice(from, to))
  const decls: Array<{ prop: string; value: string; index: number }> = []
  for (const m of text.matchAll(/(?<![-\w])(height|max-height):\s*([^;{}\n]+);/g)) {
    decls.push({ prop: m[1]!, value: m[2]!.trim(), index: m.index ?? 0 })
  }
  // 同一位置只记一条原因（避免新旧两条规则对同一声明重复报错）
  const flagged = new Set<number>()
  const report = (index: number, message: string): void => {
    if (flagged.has(index)) return
    flagged.add(index)
    issues.push(message)
  }
  for (const prop of DVH_PROPS) {
    const own = decls.filter((d) => d.prop === prop)
    own.forEach((decl, i) => {
      // 只认含「数字 + vh」的声明；dvh 的 vh 前面是字母 d，不命中
      if (!/[0-9]vh\b/.test(decl.value)) return
      const expected = decl.value.replace(/([0-9])vh\b/g, '$1dvh')
      if (/^var\(/.test(decl.value)) {
        if (inSupports(decl.index)) {
          report(decl.index, `${prop}: ${decl.value} → vh 基础值不能写在 @supports 内（不支持 dvh 的环境拿不到上限）`)
          return
        }
        if (!own.some((d) => d.value === expected && inSupports(d.index))) {
          report(decl.index, `${prop}: ${decl.value} → var() 形式需在 @supports (height: 100dvh) 块内声明 ${expected}`)
        }
        return
      }
      // 字面量（含 calc 内字面量单位）走 parse-time 回退：同一条规则块内的下一条同属性声明必须是同值 dvh
      // （parse-time 回退链不跨块成立，不能借另一规则块/另一选择器的 @supports dvh 放行）
      const next = own[i + 1]
      if (!next || next.value !== expected || !sameRuleBlock(decl.index, next.index)) {
        report(decl.index, `${prop}: ${decl.value} → 期望同一规则块内下一条为 ${prop}: ${expected}`)
      }
    })
    for (const decl of own) {
      if (!/[0-9]dvh\b/.test(decl.value) || !/^var\(/.test(decl.value)) continue
      if (!inSupports(decl.index)) {
        report(decl.index, `${prop}: ${decl.value} → var() 形式的 dvh 必须写在 @supports (height: 100dvh) 内`)
      }
    }
  }
  // 约定 @supports 块内不写视口高度字面量 vh：避免条件分支与基础回退链脱节
  // （条件不命中时整块不生效，块内字面量值缺失；条件命中时也应使用动态视口单位）
  for (const m of text.matchAll(/(?<![-\w])([-\w]+):\s*([^;{}\n]+);/g)) {
    const index = m.index ?? 0
    if (!inAnySupports(index)) continue
    const value = m[2]!.trim()
    if (!/[0-9]vh\b/.test(value)) continue
    report(index, `${m[1]}: ${value} → @supports 块内不得写视口高度字面量 vh（条件分支与基础回退链脱节）`)
  }
  return issues
}

describe('视口高度：vh 回退必须成立（字面量相邻双声明 / var() 形式 @supports 门控）', () => {
  it('全部组件源码遵守两种回退形态（字面量相邻 dvh；var() 形式走 @supports）', () => {
    const files = walk(here).map((file) => ({
      file: file.slice(here.length + 1).replace(/\\/g, '/'),
      hits: findDvhFallbackIssues(readFileSync(file, 'utf8')),
    }))
    const { problems, stale } = applyDvhExemptions(files, DVH_EXEMPT)
    expect(
      problems,
      `视口高度上限的 dvh 回退不成立（移动工具栏伸缩会抖；字面量要求相邻 dvh，var() 形式要求 @supports 块）：\n${problems.join('\n')}`,
    ).toEqual([])
    expect(stale, 'DVH_EXEMPT 存在不再命中/片段不匹配/缺理由的陈旧条目（已补 dvh 就删掉，台账只减不增）').toEqual([])
  })

  it('守卫自身有效：字面量能抓只写 vh / 顺序反写 / 值不一致，不误报合规双声明', () => {
    expect(findDvhFallbackIssues('a { max-height: 90vh; }')).toHaveLength(1)
    expect(findDvhFallbackIssues('a { max-height: 90dvh; max-height: 90vh; }'), '顺序反写（dvh 在前）').toHaveLength(1)
    expect(findDvhFallbackIssues('a { max-height: 90vh; max-height: 80dvh; }'), '值不一致').toHaveLength(1)
    // 合规：注释插在中间不算违规；calc 内只换单位同样成对
    expect(findDvhFallbackIssues('a { max-height: 90vh; /* 回退 */ max-height: 90dvh; }')).toEqual([])
    // 同一规则块内相邻成对放行；跨规则块的「文档顺序相邻」不算 parse-time 回退链（旧引擎不会跨块保留）
    expect(findDvhFallbackIssues('.a { max-height: 90vh; max-height: 90dvh; }'), '同块相邻成对').toEqual([])
    expect(
      findDvhFallbackIssues('.a { max-height: 90vh; }\n.b { max-height: 90dvh; }'),
      '跨规则块配对必须报错',
    ).toHaveLength(1)
    expect(
      findDvhFallbackIssues('@media (min-width: 600px) { .a { max-height: 90vh; } }\n.b { max-height: 90dvh; }'),
      '嵌套块与块外不算同一规则块',
    ).toHaveLength(1)
    expect(
      findDvhFallbackIssues(
        'a { max-height: calc(100vh - var(--oas-space-4)); max-height: calc(100dvh - var(--oas-space-4)); }',
      ),
    ).toEqual([])
    // height 属性同口径（布局锁定高度）
    expect(findDvhFallbackIssues('a { height: 100vh; height: 100dvh; }')).toEqual([])
    expect(findDvhFallbackIssues('a { height: 100vh; }')).toHaveLength(1)
  })

  it('守卫自身有效：var() 形式缺 @supports 报错、写进 @supports 放行、基础值写进块内报错', () => {
    // 旧写法（双声明顺序）对 var() 不成立 → 两条都报：基础 vh 缺 @supports 门控 + 裸 dvh 在块外
    expect(
      findDvhFallbackIssues('a { max-height: var(--x, 85vh); max-height: var(--x, 85dvh); }'),
      'var() 形式的双声明顺序不构成回退',
    ).toHaveLength(2)
    // 合规：基础 vh + @supports 内 dvh
    expect(
      findDvhFallbackIssues(
        'a { max-height: var(--x, 85vh); }\n@supports (height: 100dvh) { a { max-height: var(--x, 85dvh); } }',
      ),
    ).toEqual([])
    // 基础 vh 写进 @supports → 无 dvh 的环境没有上限
    expect(
      findDvhFallbackIssues('@supports (height: 100dvh) { a { max-height: var(--x, 85vh); } }'),
      '基础值不得写在 @supports 内',
    ).toHaveLength(1)
    // var() 形式 dvh 落在 @supports 外 → computed-value 失效丢上限（字面量基座自身合规）
    expect(
      findDvhFallbackIssues('a { max-height: 85vh; max-height: 85dvh; }\nb { max-height: var(--x, 85dvh); }'),
      '@supports 外的 var() dvh 单独报错',
    ).toEqual(['max-height: var(--x, 85dvh) → var() 形式的 dvh 必须写在 @supports (height: 100dvh) 内'])
    // 值不一致不放行（vars 不同）
    expect(
      findDvhFallbackIssues(
        'a { max-height: var(--x, 85vh); }\n@supports (height: 100dvh) { a { max-height: var(--y, 85dvh); } }',
      ),
    ).toHaveLength(1)
  })

  it('守卫自身有效：任意 @supports 块内字面量 vh 报错；字面量回退链不跨块，var() 形式块外基础 + 块内 dvh 放行', () => {
    expect(findDvhFallbackIssues('@supports (height: 100dvh) { .a { max-height: 90vh; } }')).toHaveLength(1)
    expect(findDvhFallbackIssues('@supports (display: grid) { .a { height: 100vh; } }')).toHaveLength(1)
    expect(
      findDvhFallbackIssues('@supports (display: grid) { .a { padding-top: 20vh; } }'),
      '任意属性字面量 vh 同样拦截',
    ).toHaveLength(1)
    expect(
      findDvhFallbackIssues('@supports (height: 100dvh) { .a { max-height: 90vh; max-height: 90dvh; } }'),
      '块内即便配对 dvh，字面量 vh 仍属于 @supports 块内禁止的字面量',
    ).toHaveLength(1)
    // 字面量回退链必须同规则块相邻：跨块（哪怕 @supports 内有同值 dvh）不成立
    expect(
      findDvhFallbackIssues('a { max-height: 90vh; }\n@supports (height: 100dvh) { a { max-height: 90dvh; } }'),
      '同选择器跨块也不算 parse-time 回退链',
    ).toHaveLength(1)
    // 跨选择器：严禁用另一选择器的 @supports 内 dvh 为 .a 的字面量 vh 放行
    expect(
      findDvhFallbackIssues('.a { max-height: 90vh; }\n@supports (height: 100dvh) { .b { max-height: 90dvh; } }'),
      '跨选择器误放行',
    ).toHaveLength(1)
    expect(
      findDvhFallbackIssues(
        'a { max-height: var(--x, 90vh); }\n@supports (height: 100dvh) { a { max-height: var(--x, 90dvh); } }',
      ),
      'var() 形式块外基础 vh + @supports 内 dvh 合规',
    ).toEqual([])
  })

  it('守卫自身有效：注释与引号字符串边界（注释内不误报、条件内引号不屏蔽块、字符串值不误报）', () => {
    expect(findDvhFallbackIssues('// @supports (display: grid) { .a { padding-top: 20vh; } }')).toEqual([])
    expect(findDvhFallbackIssues('/* @supports (display: grid) { .a { padding-top: 20vh; } } */')).toEqual([])
    expect(
      findDvhFallbackIssues('@supports (font-family: "Foo") { .a { padding-top: 20vh; } }'),
      '条件里的引号字符串不应屏蔽 @supports 块识别',
    ).toHaveLength(1)
    expect(
      findDvhFallbackIssues('@supports (display: grid) { .a { content: "90vh"; } }'),
      '字符串值里的 90vh 不是高度声明',
    ).toEqual([])
  })

  it('豁免台账：snippet 级精确匹配、一条只消费一条命中、缺理由/陈旧/未命中均报错', () => {
    const hits = (file: string, list: string[]) => [{ file, hits: list }]
    const exemption = { file: 'a.ts', snippet: 'max-height:   60vh;', reason: '内部上限' }
    // 空白归一后命中
    const ok = applyDvhExemptions(hits('a.ts', ['max-height: 60vh → 期望同一规则块内下一条为 max-height: 60dvh']), [
      exemption,
    ])
    expect(ok.problems).toEqual([])
    expect(ok.stale).toEqual([])
    // 一条豁免只消费一条命中：同文件第二条同声明仍未豁免
    const twice = applyDvhExemptions(
      hits('a.ts', [
        'max-height: 60vh → 期望同一规则块内下一条为 max-height: 60dvh',
        'max-height: 60vh → 期望同一规则块内下一条为 max-height: 60dvh',
      ]),
      [exemption],
    )
    expect(twice.problems).toHaveLength(1)
    expect(twice.stale).toEqual([])
    // 片段不匹配（禁止整文件豁免扩大）
    const mismatch = applyDvhExemptions(
      hits('a.ts', ['max-height: 70vh → 期望同一规则块内下一条为 max-height: 70dvh']),
      [exemption],
    )
    expect(mismatch.problems).toHaveLength(1)
    expect(mismatch.stale).toHaveLength(1)
    // 陈旧豁免（不再命中）
    const stale = applyDvhExemptions([{ file: 'a.ts', hits: [] }], [exemption])
    expect(stale.problems).toEqual([])
    expect(stale.stale).toHaveLength(1)
    // 缺理由不接受
    const noReason = applyDvhExemptions(
      hits('a.ts', ['max-height: 60vh → 期望同一规则块内下一条为 max-height: 60dvh']),
      [{ ...exemption, reason: '   ' }],
    )
    expect(noReason.problems).toHaveLength(1)
    expect(noReason.stale).toHaveLength(1)
  })
})
