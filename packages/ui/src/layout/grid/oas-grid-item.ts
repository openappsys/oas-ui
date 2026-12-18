import { OASElement, getSharedStyleSheet, supportsAdoptedStyleSheets } from '@oas-ui/core/oas-element'
import { createInstanceStyleSheet, updateStyleSheet, writeDynamicStyle } from '@oas-ui/core/styles'
import { BREAKPOINT_MIN_WIDTH_PX, elementInlineSize, observeInlineSize } from '../../shared/container-breakpoint.js'
import type { BreakpointName, ObserveDisposer } from '../../shared/container-breakpoint.js'
import { devWarn } from '../../shared/dev-warn.js'
import { isSsrRuntime } from '../../shared/ssr-runtime.js'

const STYLE = `
:host {
  display: block;
  font-family: inherit;
  min-width: 0;
}
:host([hidden]) {
  display: none;
}
`

/**
 * 响应式断点常量（移动优先 min-width）。
 * 与 space 的断点协议严格一致：@media 不支持 CSS 变量，故断点宽度为字面量 px。
 */
const BREAKPOINTS: Record<string, string> = {
  sm: '640px',
  md: '768px',
  lg: '1024px',
  xl: '1280px',
}

const BREAKPOINT_ORDER = ['sm', 'md', 'lg', 'xl']

const warnedBreakpoints = new Set<string>()

/** 非法断点名：dev 下 console.warn 一次（同值去重） */
function warnBreakpoint(name: string): void {
  if (warnedBreakpoints.has(name)) return
  warnedBreakpoints.add(name)
  devWarn(`[oas-grid-item] 非法断点名 "${name}"，已忽略；合法断点：sm=640px / md=768px / lg=1024px / xl=1280px`)
}

const warnedSpanValues = new Set<string>()

/** 非法断点 span 值：dev 下 console.warn 一次（同值去重），回落基础 span */
function warnSpanValue(value: string): void {
  if (warnedSpanValues.has(value)) return
  warnedSpanValues.add(value)
  devWarn(`[oas-grid-item] 断点 span 值 "${value}" 非法，已回落基础 span；合法值：正整数或 auto`)
}

const warnedOffsetValues = new Set<string>()

/** 非法断点 offset 值：dev 下 console.warn 一次（同值去重），回落基础 offset */
function warnOffsetValue(value: string): void {
  if (warnedOffsetValues.has(value)) return
  warnedOffsetValues.add(value)
  devWarn(`[oas-grid-item] 断点 offset 值 "${value}" 非法，已回落基础 offset；合法值：数字`)
}

/**
 * 断点简写解析：`"24 md:12 lg:8"`（空格分隔：基础值 + 若干 `断点:值`）。
 * 与 space 的断点协议严格一致：
 * - 无空格或无冒号视为纯基础值，返回 null（调用方走原内联直写路径，行为不变）；
 * - 首个 token 不含冒号视为基础值，缺省时回落（span 24 / offset 0）；
 * - 非法断点名丢弃该规则 + dev 告警（同值去重），合法断点值由调用方归一化。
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
 * span token 归一化：`auto` 或正数 → 原样（含小数，兼容旧行为）；空串/NaN/≤0 返回 null
 * （基础值回落 24 静默，断点值回落基础值并告警）。
 */
function resolveSpanValue(value: string): string | null {
  const v = value.trim()
  if (v === '') return null
  if (v === 'auto') return 'auto'
  const n = Number(v)
  return Number.isFinite(n) && n > 0 ? String(n) : null
}

/**
 * offset token 归一化：有限数字 → 原样（兼容旧行为）；空串/NaN 返回 null
 * （基础值回落 0 静默，断点值回落基础值并告警）。
 */
function resolveOffsetValue(value: string): number | null {
  const v = value.trim()
  if (v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

/**
 * span + offset + 偏移（push/pull）→ grid-column 字符串：
 * - span=auto：`auto`（内容自然宽，不展 span）；与偏移组合按 grid 规范为 `start+1 / auto`；
 * - 其余：净偏移（offset + push - pull）> 0 为 `start+1 / span X`；≤ 0 为 `span X`（自动放置）。
 */
function columnFrom(span: string, offset: number, shift: number): string {
  const start = offset + shift
  if (span === 'auto') {
    return start > 0 ? `${start + 1} / auto` : 'auto'
  }
  return start > 0 ? `${start + 1} / span ${span}` : `span ${span}`
}

/** push/pull 偏移归一化：有限数字原样（含负数），非法回落 0 */
function resolveShiftValue(value: string): number {
  const n = Number(value.trim())
  return Number.isFinite(n) ? n : 0
}

/**
 * 容器口径取值：按当前宽度命中的断点（min-width 级联，宽断点覆盖窄断点）取 span/offset。
 * 未命中任何断点或该断点无规则时回落基础值——与 CSS 层叠下 `@media` 规则的生效语义一致。
 */
function resolveAtWidth(
  perBreakpoint: Map<string, { span: string; offset: number }>,
  baseSpan: string,
  baseOffset: number,
  width: number,
): { span: string; offset: number } {
  let span = baseSpan
  let offset = baseOffset
  for (const name of BREAKPOINT_ORDER) {
    if (width < BREAKPOINT_MIN_WIDTH_PX[name as BreakpointName]) continue
    const rule = perBreakpoint.get(name)
    if (!rule) continue
    span = rule.span
    offset = rule.offset
  }
  return { span, offset }
}

export class OASGridItem extends OASElement {
  static override get observedAttributes(): string[] {
    return ['span', 'offset', 'order', 'flex', 'push', 'pull']
  }

  /** 容器口径下的宿主宽度观察（释放函数；null = 未观察） */
  private gridObserver: ObserveDisposer | null = null
  /** 当前被观察的 grid 宿主（口径切换/换父级时重挂） */
  private observedGrid: Element | null = null

  /** 纯函数：SSR 快照与客户端渲染共用同一份模板，保证两路径结构严格一致 */
  private template(): string {
    return `
      <style>${STYLE}</style>
      <style data-oas-grid-item-breakpoints data-oas-dynamic-style></style>
      <slot></slot>
    `
  }

  /** 缓存节点引用（render 与水合路径共用；grid-item 无事件绑定） */
  private bind(): void {}

  /**
   * 容器口径的宿主宽度观察：宿主宽度变化时重算 span。
   * 同宿主幂等（重复 update 不重挂）；多个 grid-item 共享宿主的同一个 ResizeObserver
   * （见 shared/container-breakpoint）。
   *
   * 清理注册与订阅同点（每次重订阅挂一次；断连后 cleanup 队列清空，重连 update 再挂）——
   * 与 masonry fresh 的观察器生命周期同模式。
   */
  private observeGridWidth(grid: Element | null): void {
    if (this.observedGrid === grid) return
    this.gridObserver?.()
    this.gridObserver = null
    this.observedGrid = grid
    if (!grid) return
    this.gridObserver = observeInlineSize(grid, () => this.update())
    this.onCleanup(() => {
      this.gridObserver?.()
      this.gridObserver = null
      this.observedGrid = null
    })
  }

  protected override render(): void {
    this.shadow.innerHTML = this.template()
    this.bind()
    this.update()
  }

  /** 真水合：校验 SSR 快照结构（默认 slot 存在）后直接接管，跳过 shadow 重建 */
  protected override hydrate(): boolean {
    if (!this.shadow.querySelector('slot')) return false
    this.bind()
    return true
  }

  /** 客户端断点规则实例级样式表（SSR/不支持环境回退 `<style data-oas-dynamic-style>`） */
  private breakpointSheet: CSSStyleSheet | null = null

  /**
   * 断点 @media 规则写入 shadow 样式：
   * - 客户端（非 SSR 且支持 adoptedStyleSheets）：实例级 CSSStyleSheet，排在静态共享 sheet 之后；
   * - SSR 快照与不支持环境：写入 `<style data-oas-dynamic-style>` 的 textContent。
   * 无断点时清空对应内容。
   */
  private syncBreakpointStyle(css: string): void {
    const styleEl = this.shadow.querySelector<HTMLStyleElement>('style[data-oas-grid-item-breakpoints]')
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
    writeDynamicStyle(this.shadow, 'data-oas-grid-item-breakpoints', css)
  }

  /** 静态共享 sheet 在前、实例动态 sheet 在后，保持与模板 `<style>` 声明一致的层叠顺序 */
  private adoptBreakpointSheet(sheet: CSSStyleSheet): boolean {
    const shared = getSharedStyleSheet(STYLE)
    const others = Array.from(this.shadow.adoptedStyleSheets ?? []).filter((s) => s !== sheet && s !== shared)
    try {
      this.shadow.adoptedStyleSheets = shared ? [shared, sheet, ...others] : [...others, sheet]
      return true
    } catch {
      return false
    }
  }

  protected override update(): void {
    // flex 通道：内联直写 CSS flex 简写（grid 布局下该属性按 CSS 规范不被消费、零干扰；
    // 供宿主把子项用于 flex 容器等场景透传，缺省不写内联）
    this.style.flex = this.getAttr('flex', '').trim()

    // auto-layout（父级 oas-grid 为 simple-grid / 自适应宫格）时自动排布，忽略 span/offset/断点：
    // - columns（含断点简写如 `3 md:2`）：按列数等分；
    // - min-child-width：auto-fit 流式自算列数。
    const grid = this.closest('oas-grid')
    const autoLayout =
      (grid?.getAttribute('columns') ?? '') !== '' || (grid?.getAttribute('min-child-width') ?? '') !== ''

    // order 排序：数字直写，非法/缺省回落 0
    const order = Number(this.getAttr('order', '0'))
    this.style.order = Number.isFinite(order) ? String(order) : '0'

    if (autoLayout) {
      this.style.gridColumn = ''
      this.syncBreakpointStyle('')
      this.observeGridWidth(null)
      return
    }

    // push/pull 偏移（PRD P2，对齐 span/offset 语义）：净偏移 = push - pull，
    // 叠加在 offset 之后平移起始线；断点简写不参与（push/pull 仅基础值通道）
    const shift = resolveShiftValue(this.getAttr('push', '0')) - resolveShiftValue(this.getAttr('pull', '0'))

    const spanRaw = this.getAttr('span', '24')
    const offsetRaw = this.getAttr('offset', '0')
    const spanShorthand = parseBreakpointShorthand(spanRaw)
    const offsetShorthand = parseBreakpointShorthand(offsetRaw)

    // 基础值：断点简写缺基础时回落默认（span 24 / offset 0）
    const baseSpan = resolveSpanValue(spanShorthand ? spanShorthand.base || '24' : spanRaw) ?? '24'
    const baseOffset = resolveOffsetValue(offsetShorthand ? offsetShorthand.base || '0' : offsetRaw) ?? 0

    // 并集断点集：span 规则先入（offset 回落基础），offset 规则补齐/覆盖（span 回落基础）
    const perBreakpoint = new Map<string, { span: string; offset: number }>()
    for (const r of spanShorthand?.rules ?? []) {
      const v = resolveSpanValue(r.value)
      if (v === null) {
        warnSpanValue(r.value)
        perBreakpoint.set(r.name, { span: baseSpan, offset: baseOffset })
      } else {
        perBreakpoint.set(r.name, { span: v, offset: baseOffset })
      }
    }
    for (const r of offsetShorthand?.rules ?? []) {
      const v = resolveOffsetValue(r.value)
      const prev = perBreakpoint.get(r.name)
      if (v === null) {
        warnOffsetValue(r.value)
        perBreakpoint.set(r.name, {
          span: prev?.span ?? baseSpan,
          offset: baseOffset,
        })
      } else {
        perBreakpoint.set(r.name, { span: prev?.span ?? baseSpan, offset: v })
      }
    }

    const baseColumn = columnFrom(baseSpan, baseOffset, shift)
    const containerScope = (grid?.getAttribute('breakpoint-scope') ?? '').trim() === 'container'
    const usesBreakpoints = spanShorthand !== null || offsetShorthand !== null

    // 容器口径（opt-in）：断点按所属 grid 宿主的**实际宽度**判定。
    // @container 无法查询容器自身，而 span 要写在本元素（容器直接子元素）的根样式上，
    // 故由本组件观察宿主宽度 + 断点映射（min-width 级联），JS 改写 fallback 值。
    // 宿主宽度未布局（首帧 / SSR）时为 0 → 回落基础值，观察回调后落定。
    let column = baseColumn
    if (usesBreakpoints && containerScope && grid) {
      this.observeGridWidth(grid)
      const resolved = resolveAtWidth(perBreakpoint, baseSpan, baseOffset, elementInlineSize(grid))
      column = columnFrom(resolved.span, resolved.offset, shift)
    } else {
      this.observeGridWidth(null)
    }

    if (usesBreakpoints) {
      // 宿主 var() 外壳两种口径共用：--oas-grid-item-column 可覆盖（默认值 = 当前口径命中值）。
      // 视口口径另有 shadow @media 规则覆盖该变量；容器口径已由 JS 解析，无 CSS 规则。
      this.style.gridColumn = `var(--oas-grid-item-column, ${column})`
      this.syncBreakpointStyle(containerScope ? '' : this.viewportRules(perBreakpoint, shift))
    } else {
      // 纯基础值：原内联直写（零回归）
      this.style.gridColumn = baseColumn
      this.syncBreakpointStyle('')
    }
  }

  /** 视口口径的断点规则：宿主 var() 兜底基础值 + shadow @media 覆盖（space 断点协议同款路径） */
  private viewportRules(perBreakpoint: Map<string, { span: string; offset: number }>, shift: number): string {
    return [...perBreakpoint.entries()]
      .sort((a, b) => BREAKPOINT_ORDER.indexOf(a[0]) - BREAKPOINT_ORDER.indexOf(b[0]))
      .map(
        ([name, { span, offset }]) =>
          `@media (min-width: ${BREAKPOINTS[name]}) { :host { --oas-grid-item-column: ${columnFrom(span, offset, shift)} } }`,
      )
      .join('\n')
  }
}
