import { OASElement, getSharedStyleSheet, supportsAdoptedStyleSheets } from '@oas-ui/core/oas-element'
import { createInstanceStyleSheet, updateStyleSheet, writeDynamicStyle } from '@oas-ui/core/styles'
import { BREAKPOINT_MIN_WIDTH_PX, elementInlineSize, observeInlineSize } from '../../shared/container-breakpoint.js'
import type { BreakpointName, ObserveDisposer } from '../../shared/container-breakpoint.js'
import { normalizeSizeStrict, ALL_SIZES } from '../../shared/size.js'
import { devWarn } from '../../shared/dev-warn.js'
import { isSsrRuntime } from '../../shared/ssr-runtime.js'

export type SpaceDirection = 'horizontal' | 'vertical'
/** gap 尺寸：`sm`/`md`/`lg` 为 `small`/`medium`/`large` 的等价别名，亦支持数字（px） */
export type SpaceSize = 'xs' | 'small' | 'medium' | 'large' | 'xl' | 'sm' | 'md' | 'lg' | number
export type SpaceAlign = 'start' | 'center' | 'end' | 'baseline' | 'stretch'
export type SpaceJustify = 'start' | 'center' | 'end' | 'space-between' | 'space-around' | 'space-evenly'

/** named 档位 → 间距 token（size 语义是间距 gap 而非控件高度）；sm/md/lg 别名经 shared/size 归一为全称 */
const SIZE_TOKEN_MAP: Record<string, string> = {
  xs: 'var(--oas-space-1)',
  small: 'var(--oas-space-2)',
  medium: 'var(--oas-space-3)',
  large: 'var(--oas-space-5)',
  xl: 'var(--oas-space-6)',
}

const warnedSizes = new Set<string>()

/**
 * 响应式断点常量（移动优先 min-width）。
 * @media 不支持 CSS 变量，故断点宽度为字面量 px。
 */
const BREAKPOINTS: Record<string, string> = {
  sm: '640px',
  md: '768px',
  lg: '1024px',
  xl: '1280px',
}

const warnedBreakpoints = new Set<string>()

/** 非法断点名：dev 下 console.warn 一次（同值去重） */
function warnBreakpoint(name: string): void {
  if (warnedBreakpoints.has(name)) return
  warnedBreakpoints.add(name)
  devWarn(`[oas-space] 非法断点名 "${name}"，已忽略；合法断点：sm=640px / md=768px / lg=1024px / xl=1280px`)
}

const warnedDirectionValues = new Set<string>()

/** 非法断点 direction 值：dev 下 console.warn 一次（同值去重） */
function warnDirectionValue(value: string): void {
  if (warnedDirectionValues.has(value)) return
  warnedDirectionValues.add(value)
  devWarn(`[oas-space] 断点 direction 值 "${value}" 非法，已回落基础方向；合法值：horizontal/vertical`)
}

/**
 * 断点简写解析：`"column md:row"`（空格分隔：基础值 + 若干 `断点:值`）。
 * - 无空格或无冒号视为纯基础值，返回 null（调用方走原内联直写路径，行为不变）；
 * - 首个 token 不含冒号视为基础值，缺省时回落（方向 horizontal / 间距 medium）；
 * - 非法断点名丢弃该规则 + dev 告警（同值去重），合法断点值不做值校验（由调用方归一化）。
 */
function parseBreakpointShorthand(raw: string): { base: string; rules: Array<{ name: string; value: string }> } | null {
  if (!raw.includes(' ')) return null
  const tokens = raw.trim().split(/\s+/)
  if (!tokens.some((t) => t.includes(':'))) return null
  let base = ''
  if (!tokens[0]!.includes(':')) {
    base = tokens.shift()!
  }
  const rules: Array<{ name: string; value: string }> = []
  for (const token of tokens) {
    const idx = token.indexOf(':')
    const name = token.slice(0, idx)
    const value = token.slice(idx + 1)
    if (!BREAKPOINTS[name]) {
      warnBreakpoint(name)
      continue
    }
    rules.push({ name, value })
  }
  return { base, rules }
}

/**
 * direction 值 → flex 方向。支持两种词表：属性值（horizontal/vertical）与
 * flex 值（row/column，断点简写示例 `"column md:row"` 即用此词表）。
 * 其余视为非法返回空串。
 */
function directionToFlex(value: string): string {
  if (value === 'vertical' || value === 'column') return 'column'
  if (value === 'horizontal' || value === 'row') return 'row'
  return ''
}

/**
 * direction 断点值归一化：水平/垂直（或 row/column）→ flex 方向（reverse 叠加）；
 * 非法值回落基础方向 + dev 告警（同值去重）。
 */
function resolveDirectionValue(value: string, base: string, reverse: boolean): string {
  const dir = directionToFlex(value)
  if (!dir) {
    warnDirectionValue(value)
    return reverse ? `${base}-reverse` : base
  }
  return reverse ? `${dir}-reverse` : dir
}

/**
 * 非法 size 归一化：回落 medium 并在 dev 下 console.warn 一次（同值去重；数字/数字字符串原样转 px）。
 * named 档位（xs/small/medium/large/xl，sm/md/lg 为等价别名）经 shared/size 归一后映射间距 token；
 * 归一化不吞数字分支：数字字符串（如 "12"）不是合法档位（isValid=false）走 px 转换。
 */
function normalizeSpaceSize(raw: string): string {
  const { value, isValid } = normalizeSizeStrict(raw, ALL_SIZES, 'medium')
  if (isValid) return SIZE_TOKEN_MAP[value]!
  const num = Number(raw)
  if (!Number.isNaN(num)) return `${num}px`
  if (!warnedSizes.has(raw)) {
    warnedSizes.add(raw)
    devWarn(`[oas-space] 非法 size "${raw}"，已回落 medium；合法值：xs/small/medium/large/xl 或数字 px`)
  }
  return SIZE_TOKEN_MAP.medium!
}

/** size 数组归一化（逗号分隔）：返回 [横向, 纵向]；单值两轴同值 */
function normalizeSpaceSizePair(raw: string): [string, string] {
  const parts = raw.split(',').map((s) => s.trim())
  const main = normalizeSpaceSize(parts[0] ?? '')
  const cross = parts.length > 1 ? normalizeSpaceSize(parts[1]!) : main
  return [main, cross]
}

const ALIGN_MAP: Record<string, string> = {
  start: 'flex-start',
  center: 'center',
  end: 'flex-end',
  baseline: 'baseline',
  stretch: 'stretch',
}

const BREAKPOINT_ORDER: string[] = ['sm', 'md', 'lg', 'xl']

const warnedBreakpointScopes = new Set<string>()

/** 非法 breakpoint-scope：dev 下 console.warn 一次（同值去重），回落视口口径 */
function warnBreakpointScope(value: string): void {
  if (warnedBreakpointScopes.has(value)) return
  warnedBreakpointScopes.add(value)
  devWarn(`[oas-space] 非法 breakpoint-scope "${value}"，已回落视口口径；合法值：viewport / container`)
}

const JUSTIFY_MAP: Record<string, string> = {
  start: 'flex-start',
  center: 'center',
  end: 'flex-end',
  'space-between': 'space-between',
  'space-around': 'space-around',
  'space-evenly': 'space-evenly',
}

/** 映射值比对键：`方向|列距,行距`（容器口径自反馈减振用；无断点简写的一侧为空串） */
function mappingKey(dir: string | null, gap: [string, string] | null): string {
  return `${dir ?? ''}|${gap ? `${gap[0]},${gap[1]}` : ''}`
}

/** 分隔符样式：分隔元素（字符串注入 span / 自定义 slot 元素）语义色次要、不参与缩放 */
const SEPARATOR_STYLE = `
/* 宿主 display 走 :host 规则而非内联——宿主想行内嵌入时一行 style="display:inline-flex"
   即可覆盖（宿主内联 > :host 规则），不被 update 冲掉 */
:host {
  display: flex;
}
:host([hidden]) {
  display: none;
}
::slotted(.oas-space-separator) {
  display: inline-flex;
  align-items: center;
  flex: none;
  color: var(--oas-color-text-secondary);
  font-size: var(--oas-font-size-md);
}
`

export class OASSpace extends OASElement {
  static override get observedAttributes(): string[] {
    return [
      'direction',
      'size',
      'wrap',
      'align',
      'separator',
      'justify',
      'reverse',
      'fill',
      'fill-ratio',
      'breakpoint-scope',
    ]
  }

  /** 容器口径下的自身宽度观察（释放函数；null = 未观察） */
  private widthObserver: ObserveDisposer | null = null
  /** 上次落地的容器口径映射值（`映射值比对键`；同值跳过 update，自反馈减振） */
  private lastContainerMapping = ''

  /** 断点口径：`breakpoint-scope="container"` = 按自身宽度判定；缺省/非法回落视口口径 */
  private containerScope(): boolean {
    const raw = this.getAttr('breakpoint-scope', '').trim()
    if (raw === '') return false
    if (raw === 'container') return true
    if (raw !== 'viewport') warnBreakpointScope(raw)
    return false
  }

  /**
   * 断点规则在当前宽度下的命中值（容器口径，min-width 级联：宽断点覆盖窄断点）；
   * 无命中/该断点无规则返回 null（调用方回落基础值）。
   */
  private ruleAtWidth<T>(rules: Array<{ name: string; value: string }>, resolve: (value: string) => T): T | null {
    const width = elementInlineSize(this)
    let hit: T | null = null
    for (const name of BREAKPOINT_ORDER) {
      if (width < BREAKPOINT_MIN_WIDTH_PX[name as BreakpointName]) continue
      const rule = rules.find((r) => r.name === name)
      if (!rule) continue
      hit = resolve(rule.value)
    }
    return hit
  }

  /**
   * 容器口径的映射结果（方向 / 两轴间距），按当前自身宽度（content box，与 `@container` 同口径）
   * 命中 min-width 级联断点；无断点简写的一侧返回 null（该侧不随宽度变，不参与比对）。
   * update 与观察回调共用：回调里先比映射值，同值跳过 update（自反馈减振，见 syncContainerWatcher）。
   */
  private containerMapping(): { direction: string | null; gap: [string, string] | null } {
    const direction = this.getAttr('direction', 'horizontal')
    const size = this.getAttr('size', 'medium')
    const reverse = this.hasAttr('reverse')

    let mappedDirection: string | null = null
    const dirShorthand = parseBreakpointShorthand(direction)
    if (dirShorthand) {
      const baseRaw = directionToFlex(dirShorthand.base || 'horizontal') || 'row'
      const base = reverse ? `${baseRaw}-reverse` : baseRaw
      mappedDirection = this.ruleAtWidth(dirShorthand.rules, (v) => resolveDirectionValue(v, baseRaw, reverse)) ?? base
    }

    let mappedGap: [string, string] | null = null
    const sizeShorthand = parseBreakpointShorthand(size)
    if (sizeShorthand) {
      const [baseX, baseY] = normalizeSpaceSizePair(sizeShorthand.base || 'medium')
      mappedGap = this.ruleAtWidth(sizeShorthand.rules, (v) => normalizeSpaceSizePair(v)) ?? [baseX, baseY]
    }

    return { direction: mappedDirection, gap: mappedGap }
  }

  /**
   * 宿主宽度观察（仅容器口径 + 存在断点简写时挂）：
   * 响应式值写在**宿主自身**（flex-direction / gap 内联样式），`@container` 无法查询容器
   * 自身，故只能观察自身宽度后由 JS 改值。
   *
   * 减振：自身宽度变化 → 改方向 / 间距 → 内容宽变化 → 再次触发观察（自观察 + 尺寸自反馈
   * 是机制固有的，见 space.md「容器口径必须给确定宽度」警告）。回调里先按新宽度算映射值，
   * 与本轮已落地的值一致就跳过 update，不做无谓的样式重写（masonry「命中列数不变即跳过
   * 重排」同款）。
   */
  private syncContainerWatcher(active: boolean): void {
    if (!active) {
      this.widthObserver?.()
      this.widthObserver = null
      this.lastContainerMapping = ''
      return
    }
    if (this.widthObserver) return
    this.widthObserver = observeInlineSize(this, () => {
      const mapping = this.containerMapping()
      if (mappingKey(mapping.direction, mapping.gap) === this.lastContainerMapping) return
      this.update()
    })
    this.onCleanup(() => {
      this.widthObserver?.()
      this.widthObserver = null
    })
  }

  /**
   * 纯函数：SSR 快照与客户端渲染共用同一份模板。
   * - 默认 slot 透传子项；宿主内联布局样式由 update 增量写（SSR 渲染器同步落定）。
   * - 命名 slot="separator" 仅声明插槽 API（自定义分隔元素由 update 剥离 slot 标记后
   *   留在原位参与布局，避免投影到单一槽位破坏「子项间」位置）。
   */
  private template(): string {
    return `
      <style>${SEPARATOR_STYLE}</style>
      <style data-oas-space-breakpoints data-oas-dynamic-style></style>
      <slot name="separator" hidden></slot>
      <slot></slot>
    `
  }

  protected override render(): void {
    this.shadow.innerHTML = this.template()
  }

  /** 真水合：slot 骨架存在即接管（无事件绑定，update 写宿主内联样式） */
  protected override hydrate(): boolean {
    return this.shadow.querySelector('slot') !== null
  }

  protected override update(): void {
    const direction = this.getAttr('direction', 'horizontal') as SpaceDirection
    const size = this.getAttr('size', 'medium')
    const wrap = this.hasAttr('wrap')
    const align = this.getAttr('align', '')
    const reverse = this.hasAttr('reverse')
    const justify = this.getAttr('justify', '')

    // display 走 shadow :host 规则（见 SEPARATOR_STYLE 注释），update 不碰——
    // 宿主可一行 style="display:inline-flex" 覆盖为行内嵌入

    // 断点口径：缺省视口（shadow @media 规则）；container = 按自身宽度判定（JS，见下方）
    const containerScope = this.containerScope()
    // 容器口径映射（方向 / 两轴间距）只算一次：写入与观察回调共用同一份判定（减振比对基准）
    const mapping = containerScope ? this.containerMapping() : null

    // direction：断点简写 → 宿主 var() 兜底基础值 + shadow 规则；纯基础值保持原内联直写
    const dirShorthand = parseBreakpointShorthand(direction)
    const dirBaseRaw = directionToFlex(dirShorthand ? dirShorthand.base || 'horizontal' : direction) || 'row'
    const dirBase = reverse ? `${dirBaseRaw}-reverse` : dirBaseRaw
    let directionCss = ''
    if (dirShorthand) {
      if (containerScope) {
        this.style.flexDirection = `var(--oas-space-direction, ${mapping?.direction ?? dirBase})`
      } else {
        this.style.flexDirection = `var(--oas-space-direction, ${dirBase})`
        directionCss = dirShorthand.rules
          .map((r) => {
            const v = resolveDirectionValue(r.value, dirBaseRaw, reverse)
            return `@media (min-width: ${BREAKPOINTS[r.name]}) { :host { --oas-space-direction: ${v} } }`
          })
          .join('\n')
      }
    } else {
      this.style.flexDirection = dirBase
    }

    // size：断点简写 → var() 兜底 + shadow 规则；纯基础值保持原内联直写（含逗号 pair）
    const sizeShorthand = parseBreakpointShorthand(size)
    let sizeCss = ''
    if (sizeShorthand) {
      const [baseX, baseY] = normalizeSpaceSizePair(sizeShorthand.base || 'medium')
      if (containerScope) {
        const hit = mapping?.gap ?? [baseX, baseY]
        this.style.columnGap = `var(--oas-space-column-gap, ${hit[0]})`
        this.style.rowGap = `var(--oas-space-row-gap, ${hit[1]})`
      } else {
        this.style.columnGap = `var(--oas-space-column-gap, ${baseX})`
        this.style.rowGap = `var(--oas-space-row-gap, ${baseY})`
        sizeCss = sizeShorthand.rules
          .map((r) => {
            const [x, y] = normalizeSpaceSizePair(r.value)
            return `@media (min-width: ${BREAKPOINTS[r.name]}) { :host { --oas-space-column-gap: ${x}; --oas-space-row-gap: ${y} } }`
          })
          .join('\n')
      }
    } else {
      const [gapX, gapY] = normalizeSpaceSizePair(size)
      this.style.columnGap = gapX
      this.style.rowGap = gapY
    }

    this.style.flexWrap = wrap ? 'wrap' : 'nowrap'
    this.style.alignItems = align ? (ALIGN_MAP[align] ?? align) : ''
    this.style.justifyContent = justify ? (JUSTIFY_MAP[justify] ?? justify) : ''

    // 记录本轮落地的容器口径映射值：观察回调据此判断「映射值未变 → 跳过 update」
    this.lastContainerMapping = mapping ? mappingKey(mapping.direction, mapping.gap) : ''

    this.syncBreakpointStyle(directionCss, sizeCss)
    this.syncContainerWatcher(containerScope && (dirShorthand !== null || sizeShorthand !== null))
    this.syncSeparators()
    this.syncFill()
  }

  /** 客户端断点规则实例级样式表（SSR/不支持环境回退 `<style data-oas-dynamic-style>`） */
  private breakpointSheet: CSSStyleSheet | null = null

  /**
   * 断点 @media 规则写入 shadow 样式：
   * - 客户端（非 SSR 且支持 adoptedStyleSheets）：实例级 CSSStyleSheet，排在静态共享 sheet 之后，
   *   保持「基础样式在前、断点覆盖在后」的原始层叠顺序；
   * - SSR 快照与不支持环境：写入 `<style data-oas-dynamic-style>` 的 textContent，
   *   供 renderToString 序列化 shadowRoot.innerHTML 同步产出。
   * 无断点时清空对应内容。
   */
  private syncBreakpointStyle(directionCss: string, sizeCss: string): void {
    const css = [directionCss, sizeCss].filter(Boolean).join('\n')
    const styleEl = this.shadow.querySelector<HTMLStyleElement>('style[data-oas-space-breakpoints]')
    if (!isSsrRuntime() && supportsAdoptedStyleSheets()) {
      const sheet = this.breakpointSheet ?? createInstanceStyleSheet(css)
      if (sheet) {
        this.breakpointSheet = sheet
        if (updateStyleSheet(sheet, css) && this.adoptBreakpointSheet(sheet)) {
          styleEl?.remove()
          return
        }
        this.breakpointSheet = null
      }
    }
    writeDynamicStyle(this.shadow, 'data-oas-space-breakpoints', css)
  }

  /** 静态共享 sheet 在前、实例动态 sheet 在后，保持与模板 `<style>` 声明一致的层叠顺序 */
  private adoptBreakpointSheet(sheet: CSSStyleSheet): boolean {
    const shared = getSharedStyleSheet(SEPARATOR_STYLE)
    const others = Array.from(this.shadow.adoptedStyleSheets ?? []).filter((s) => s !== sheet && s !== shared)
    try {
      this.shadow.adoptedStyleSheets = shared ? [shared, sheet, ...others] : [...others, sheet]
      return true
    } catch {
      return false
    }
  }

  /**
   * 分隔符同步（幂等）：
   * - 先清理上次注入的字符串分隔 span；
   * - 自定义分隔（slot="separator" 子项，SSR 快照/首次渲染可能已剥离 slot 标记，按类识别）
   *   去 slot 标记 + 加类后留在原位参与布局；
   * - 无自定义且 separator 非空时，在相邻子项间注入字符串 span（间隔数 = 项数 - 1）。
   */
  private syncSeparators(): void {
    for (const s of this.querySelectorAll<HTMLElement>(':scope > [data-oas-space-sep]')) {
      s.remove()
    }

    const customSeps: Element[] = []
    for (const el of Array.from(this.children)) {
      if (el.getAttribute('slot') === 'separator') {
        el.removeAttribute('slot')
        el.classList.add('oas-space-separator')
        customSeps.push(el)
      } else if (el.classList.contains('oas-space-separator') && !el.hasAttribute('data-oas-space-sep')) {
        customSeps.push(el)
      }
    }

    const separator = this.getAttr('separator', '')
    if (separator === '' || customSeps.length > 0) return

    const items = Array.from(this.children).filter((el) => !el.classList.contains('oas-space-separator'))
    for (let i = 0; i < items.length - 1; i++) {
      const span = document.createElement('span')
      span.className = 'oas-space-separator'
      span.setAttribute('data-oas-space-sep', '')
      span.setAttribute('aria-hidden', 'true')
      span.textContent = separator
      items[i]!.after(span)
    }
  }

  /**
   * fill 子项填满：给每个非分隔子项写 flex-grow（1 份 = fill-ratio 100），
   * 容器级 fill-ratio 作为缺省比例、子项自身 fill-ratio 优先；fill 移除时清空。
   */
  private syncFill(): void {
    const fill = this.hasAttr('fill')
    const defaultRatio = this.getAttr('fill-ratio', '')
    for (const el of Array.from(this.children)) {
      if (el.classList.contains('oas-space-separator')) continue
      const item = el as HTMLElement
      if (fill) {
        const raw = el.getAttribute('fill-ratio') ?? defaultRatio
        const n = Number(raw)
        const grow = Number.isFinite(n) && n > 0 ? n / 100 : 1
        item.style.flex = `${grow} 1 0%`
      } else {
        item.style.flex = ''
      }
    }
  }
}
