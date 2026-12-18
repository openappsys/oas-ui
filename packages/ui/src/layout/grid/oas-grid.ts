import { OASElement, getSharedStyleSheet, supportsAdoptedStyleSheets } from '@oas-ui/core/oas-element'
import { createInstanceStyleSheet, updateStyleSheet, writeDynamicStyle } from '@oas-ui/core/styles'
import { devWarn } from '../../shared/dev-warn.js'
import { isSsrRuntime } from '../../shared/ssr-runtime.js'

const STYLE = `
:host {
  display: grid;
  grid-template-columns: repeat(24, 1fr);
  font-family: inherit;
  gap: 0;
}
:host([hidden]) {
  display: none;
}
/* 容器口径（opt-in，breakpoint-scope="container"）：栅格宿主即容器。
   宿主是确定宽度的 block（display:grid + inline-size:100%，宽度由父级给定），container-type 的
   inline-size 尺寸包含不会塌缩内容；inline-size:100% 同时保证被放进 flex / grid 父级时宽度仍由
   父级给定（尺寸包含下内容尺寸贡献为 0——防塌缩第一规）。容器名对外暴露，宿主可直接写
   @container oas-grid (...) 定制自己的后代样式。
   三规（见 /guide/responsive）：只挂定宽 block 节点 / 需要高度查询才用 size /
   内容节点一律不做容器。容器自身无法被 @container 查询，故子项 span 的判定在
   oas-grid-item 里用 ResizeObserver 观察本宿主宽度完成（见该组件 update）。 */
:host([breakpoint-scope='container']) {
  inline-size: 100%;
  container-type: inline-size;
  container-name: oas-grid;
}
/* collapsed-rows 折叠行尾格（展开/收起入口）：占满所在行的剩余列（JS 写 grid-column） */
.collapse-tail {
  display: flex;
  align-items: stretch;
}
.collapse-tail[hidden] {
  display: none;
}
.collapse-tail-btn {
  appearance: none;
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--oas-space-1, 4px);
  width: 100%;
  min-height: var(--oas-control-height-sm, 24px);
  padding: var(--oas-space-1, 4px) var(--oas-space-2, 8px);
  border: 1px dashed var(--oas-color-border-strong, var(--oas-color-border));
  border-radius: var(--oas-radius-sm, 4px);
  background: transparent;
  color: var(--oas-color-text-secondary);
  font-size: var(--oas-font-size-xs, 12px);
  font-family: inherit;
  cursor: pointer;
  transition:
    color var(--oas-transition-fast, 120ms) var(--oas-ease-out, ease-out),
    border-color var(--oas-transition-fast, 120ms) var(--oas-ease-out, ease-out),
    background var(--oas-transition-fast, 120ms) var(--oas-ease-out, ease-out);
}
.collapse-tail-btn:hover {
  color: var(--oas-color-primary);
  border-color: var(--oas-color-primary);
  background: var(--oas-color-bg-hover);
}
.collapse-tail-btn:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}

@media (forced-colors: active) {
  /* 强制色下 box-shadow 被 UA 弃用：焦点环回退系统色实线 outline（WCAG 2.4.7） */
  .collapse-tail-btn:focus-visible {
    outline: 1px solid CanvasText;
    outline-offset: 1px;
    box-shadow: none;
  }
}
`

// justify（justify-items）合法值：start / center / end / stretch
const JUSTIFY_ITEMS = new Set(['start', 'center', 'end', 'stretch'])
// align（align-items）合法值：start / center / end / stretch / baseline
const ALIGN_ITEMS = new Set(['start', 'center', 'end', 'stretch', 'baseline'])

/**
 * 响应式断点常量（移动优先 min-width）。
 * @media 不支持 CSS 变量，故断点宽度为字面量 px。
 * 与 space / oas-grid-item 的断点协议严格一致。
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
  devWarn(`[oas-grid] 非法断点名 "${name}"，已忽略；合法断点：sm=640px / md=768px / lg=1024px / xl=1280px`)
}

const warnedColumnValues = new Set<string>()

/** 非法断点 columns 值：dev 下 console.warn 一次（同值去重），丢弃该断点规则 */
function warnColumnValue(value: string): void {
  if (warnedColumnValues.has(value)) return
  warnedColumnValues.add(value)
  devWarn(`[oas-grid] 断点 columns 值 "${value}" 非法，已丢弃该断点规则；合法值：正整数`)
}

const warnedColumnBases = new Set<string>()

/** 非法 columns 基础值：dev 下 console.warn 一次（同值去重），回落 1 列 */
function warnColumnBase(value: string): void {
  if (warnedColumnBases.has(value)) return
  warnedColumnBases.add(value)
  devWarn(`[oas-grid] columns 基础值 "${value}" 非法，已回落 1 列；合法值：正整数`)
}

const warnedMinChildWidths = new Set<string>()

/** 非法 min-child-width：dev 下 console.warn 一次（同值去重），回落默认列数 */
function warnMinChildWidth(value: string): void {
  if (warnedMinChildWidths.has(value)) return
  warnedMinChildWidths.add(value)
  devWarn(`[oas-grid] min-child-width 应为单个长度值（如 200px 或 180），非法值 "${value}" 已忽略（回落默认列数）`)
}

const warnedBreakpointScopes = new Set<string>()

/** 非法 breakpoint-scope：dev 下 console.warn 一次（同值去重），回落视口口径 */
function warnBreakpointScope(value: string): void {
  if (warnedBreakpointScopes.has(value)) return
  warnedBreakpointScopes.add(value)
  devWarn(`[oas-grid] 非法 breakpoint-scope "${value}"，已回落视口口径；合法值：viewport / container`)
}

/**
 * 断点简写解析：`"3 md:2 sm:1"`（空格分隔：基础值 + 若干 `断点:值`）。
 * 与 space / oas-grid-item 的断点协议严格一致：
 * - 无空格或无冒号视为纯基础值，返回 null（调用方走原内联直写路径，行为不变）；
 * - 首个 token 不含冒号视为基础值，缺省时回落 1 列；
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

/** columns token 归一化：正整数 → 原样字符串；空串/NaN/≤0/小数返回 null */
function resolveColumnCount(value: string): string | null {
  const v = value.trim()
  if (v === '') return null
  if (!/^\d+$/.test(v)) return null
  const n = Number(v)
  return n >= 1 ? String(n) : null
}

/** min-child-width 归一化：纯数字补 px；含空格/冒号（误用断点协议）判非法返回 null */
function resolveMinChildWidth(raw: string): string | null {
  const v = raw.trim()
  if (v === '') return null
  if (/^\d+(\.\d+)?$/.test(v)) return `${v}px`
  // 断点协议（空格/冒号）或明显非单长度 → 判非法（不硬猜）
  if (/\s/.test(v) || v.includes(':')) return null
  return v
}

const warnedJustify = new Set<string>()

/** 非法 justify：dev 下 console.warn 一次（同值去重），回落默认 stretch */
function warnJustifyValue(value: string): void {
  if (warnedJustify.has(value)) return
  warnedJustify.add(value)
  devWarn(`[oas-grid] 非法 justify "${value}"，已回落 stretch；合法值：start/center/end/stretch`)
}

const warnedAlign = new Set<string>()

/** 非法 align：dev 下 console.warn 一次（同值去重），回落默认 stretch */
function warnAlignValue(value: string): void {
  if (warnedAlign.has(value)) return
  warnedAlign.add(value)
  devWarn(`[oas-grid] 非法 align "${value}"，已回落 stretch；合法值：start/center/end/stretch/baseline`)
}

export class OASGrid extends OASElement {
  static override get observedAttributes(): string[] {
    return [
      'gap',
      'cols',
      'columns',
      'min-child-width',
      'justify',
      'align',
      'row-gap',
      'column-gap',
      'collapsed-rows',
      'collapsed',
      'breakpoint-scope',
    ]
  }

  /** 折叠行受控旗标：默认折叠语义已 bootstrap（collapsed 属性由组件写入一次）后不再自动改写 */
  private collapseBootstrapped = false
  private observer: MutationObserver | null = null
  /** 上次生效的断点口径（切换口径时通知子项重算 span） */
  private appliedScope: 'viewport' | 'container' = 'viewport'

  /** 纯函数：SSR 快照与客户端渲染共用同一份模板，保证两路径结构严格一致 */
  private template(): string {
    return `
      <style>${STYLE}</style>
      <style data-oas-grid-breakpoints data-oas-dynamic-style></style>
      <slot></slot>
      <div class="collapse-tail" part="collapse-tail" hidden>
        <button type="button" class="collapse-tail-btn" part="collapse-tail-btn"></button>
      </div>
    `
  }

  /** 缓存节点引用 + 绑定尾格点击 + 子项增删/span 变化观察（render 与水合路径共用） */
  private bind(): void {
    this.shadow.querySelector('.collapse-tail-btn')?.addEventListener('click', () => this.onTailClick())
    // 子项增删（childList）与 span/offset 属性变化（attributes 过滤）→ 重算折叠行布局；
    // 组件自身写回的 hidden/collapsed 不在过滤集内，无回环
    this.observer = new MutationObserver(() => this.syncCollapse())
    this.observer.observe(this, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['span', 'offset'],
    })
    this.onCleanup(() => {
      this.observer?.disconnect()
      this.observer = null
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

  /**
   * gap 归一化：
   * - 单值：保持 `gap` 简写直写（两轴同值，零回归），清理 rowGap/columnGap 残留；
   * - 两值（空格或逗号分隔「行 列」，如 `8 16` / `8,16`）：row-gap/column-gap 分开设置，清理 gap 简写；
   * - 0 个或 ≥3 个值：非法，静默忽略回落默认 0。
   * 纯数字值补 px（浏览器丢弃无单位 CSS 长度——happy-dom 不校验故单测漏检，
   * 与 menu max-height 的 `/^\d+$/ → px` 惯例同款）
   */
  private applyGap(): void {
    const raw = this.getAttr('gap', '0')
    const parts = raw
      .trim()
      .split(/[\s,]+/)
      .filter((s) => s !== '')
    const toLen = (v: string): string => (/^\d+$/.test(v) ? `${v}px` : v)
    if (parts.length === 2) {
      this.style.gap = ''
      this.style.rowGap = toLen(parts[0]!)
      this.style.columnGap = toLen(parts[1]!)
    } else if (parts.length === 1) {
      // 顺序敏感：先清长hand再写简写——反过来「gap=X → rowGap/columnGap=''」会把
      // 刚写入的简写经长hand清空（真实浏览器 CSSOM 行为；happy-dom 不展开简写故单测漏检，
      // 实证：CSR/DSD 两路径 computed column-gap 均掉 0）
      this.style.rowGap = ''
      this.style.columnGap = ''
      this.style.gap = toLen(parts[0]!)
    } else {
      this.style.rowGap = ''
      this.style.columnGap = ''
      this.style.gap = '0'
    }
  }

  /**
   * 行列分离属性（PRD P2）：`row-gap` / `column-gap` 显式覆盖 `gap` 对应轴（独立生效，
   * 未设置的轴保持 gap 解析结果）；纯数字补 px。
   */
  private applyAxisGaps(): void {
    const toLen = (v: string): string => (/^\d+$/.test(v.trim()) ? `${v.trim()}px` : v.trim())
    const row = this.getAttr('row-gap', '').trim()
    const col = this.getAttr('column-gap', '').trim()
    if (row !== '') this.style.rowGap = toLen(row)
    if (col !== '') this.style.columnGap = toLen(col)
  }

  /**
   * justify/align 容器对齐（grid 上下文）：
   * 缺省不设（保持 CSS 默认 stretch 行为）；合法值直写；非法回落 stretch + dev 告警（同值去重）。
   */
  private applyAlignment(): void {
    const justify = this.getAttr('justify', '')
    if (justify !== '') {
      if (JUSTIFY_ITEMS.has(justify)) {
        this.style.justifyItems = justify
      } else {
        warnJustifyValue(justify)
        this.style.justifyItems = 'stretch'
      }
    } else {
      this.style.justifyItems = ''
    }

    const align = this.getAttr('align', '')
    if (align !== '') {
      if (ALIGN_ITEMS.has(align)) {
        this.style.alignItems = align
      } else {
        warnAlignValue(align)
        this.style.alignItems = 'stretch'
      }
    } else {
      this.style.alignItems = ''
    }
  }

  /**
   * 断点口径（opt-in）：`breakpoint-scope="container"` 时本宿主挂 `container-type/name`
   * （见 STYLE），子项 `span` / `offset` 断点改按本宿主宽度判定。
   *
   * 判定本身在 `oas-grid-item`：`@container` 不能查询容器自身，而 span 要写在本宿主
   * 的直接子元素（`oas-grid-item`）的根上，故由子项用 ResizeObserver 观察本宿主宽度。
   * 这里只负责两件事：
   * 1. 非法值 dev 告警并回落视口口径（CSS 属性选择器只认 `container`，非法值天然不匹配）；
   * 2. 口径切换时通知子项重算（`requestUpdate`，鸭子类型调用避免与 grid-item 互相 import）。
   *
   * 口径切换通知只遍历直接子——`oas-grid-item` 必须是 `oas-grid` 的直接子元素
   * （深层包裹时 span 写在外层包裹上，grid 布局本身不成立，组件不代为穿透）。
   */
  private applyBreakpointScope(): void {
    const raw = this.getAttr('breakpoint-scope', '').trim()
    const scope = raw === 'container' ? 'container' : 'viewport'
    if (raw !== '' && raw !== 'container' && raw !== 'viewport') warnBreakpointScope(raw)
    if (scope === this.appliedScope) return
    this.appliedScope = scope
    for (const child of Array.from(this.children)) {
      const candidate = child as { requestUpdate?: () => void }
      if (typeof candidate.requestUpdate === 'function') candidate.requestUpdate()
    }
  }

  /** 客户端断点规则实例级样式表（SSR/不支持环境回退 `<style data-oas-dynamic-style>`） */
  private breakpointSheet: CSSStyleSheet | null = null

  /**
   * columns 断点 @media 规则写入 shadow 样式：
   * - 客户端（非 SSR 且支持 adoptedStyleSheets）：实例级 CSSStyleSheet，排在静态共享 sheet 之后；
   * - SSR 快照与不支持环境：写入 `<style data-oas-dynamic-style>` 的 textContent。
   * 无断点时清空对应内容。
   */
  private syncBreakpointStyle(css: string): void {
    const styleEl = this.shadow.querySelector<HTMLStyleElement>('style[data-oas-grid-breakpoints]')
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
    writeDynamicStyle(this.shadow, 'data-oas-grid-breakpoints', css)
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

  /**
   * columns 列数解析（simple-grid）：
   * - 纯单值：原内联直写 `repeat(n, 1fr)`（零回归）；
   * - 断点简写（如 `"3 md:2 sm:1"`）：宿主 var() 兜底基础列数 + shadow @media 规则覆盖。
   * 返回 @media CSS（无断点时为空串）。
   */
  private applyColumns(columns: string): string {
    const shorthand = parseBreakpointShorthand(columns)
    if (!shorthand) {
      const n = Math.max(1, Number(columns) || 1)
      this.style.gridTemplateColumns = `repeat(${n}, 1fr)`
      return ''
    }

    // 基础列数：缺省/非法回落 1 列
    const rawBase = shorthand.base
    const base = resolveColumnCount(rawBase)
    if (base === null && rawBase !== '') warnColumnBase(rawBase)

    // 断点规则：值非法丢弃 + dev 告警；按 min-width 升序输出（覆盖顺序与断点宽一致，
    // 避免乱序使宽断点被窄断点同匹配覆盖）
    const rules = shorthand.rules
      .filter((r) => {
        if (resolveColumnCount(r.value) !== null) return true
        warnColumnValue(r.value)
        return false
      })
      .sort((a, b) => BREAKPOINT_ORDER.indexOf(a.name) - BREAKPOINT_ORDER.indexOf(b.name))
      .map(
        (r) => `@media (min-width: ${BREAKPOINTS[r.name]}) { :host { --oas-grid-columns: repeat(${r.value}, 1fr) } }`,
      )

    if (rules.length > 0) {
      this.style.gridTemplateColumns = `var(--oas-grid-columns, repeat(${base ?? 1}, 1fr))`
    } else {
      // 全部断点规则被丢弃（非法）→ 退化为纯基础列数直写，不留空 var() 壳
      this.style.gridTemplateColumns = `repeat(${base ?? 1}, 1fr)`
    }
    return rules.join('\n')
  }

  protected override update(): void {
    const columns = this.getAttr('columns', '')
    const minChildWidth = this.getAttr('min-child-width', '')
    const cols = Number(this.getAttr('cols', '24')) || 24
    // 不写内联 display——:host{display:grid} 与 :host([hidden]) 兜底已由样式表覆盖；
    // 内联 display 特异性压过 :host([hidden])，且 hidden 不在 observedAttributes 时
    // 动态加 hidden 会依旧可见（实抓）
    this.applyGap()
    this.applyAxisGaps()
    this.applyAlignment()
    this.applyBreakpointScope()

    let breakpointCss = ''
    if (columns !== '') {
      // simple-grid：columns 优先（与 min-child-width 并存时 columns 胜出）
      breakpointCss = this.applyColumns(columns)
    } else if (minChildWidth !== '') {
      // min-child-width 自适应宫格：auto-fit + minmax，列数随可用宽度流式自算
      const len = resolveMinChildWidth(minChildWidth)
      if (len !== null) {
        this.style.gridTemplateColumns = `repeat(auto-fit, minmax(${len}, 1fr))`
      } else {
        warnMinChildWidth(minChildWidth)
        this.style.gridTemplateColumns = `repeat(${cols}, 1fr)`
      }
    } else {
      this.style.gridTemplateColumns = `repeat(${cols}, 1fr)`
    }
    this.syncBreakpointStyle(breakpointCss)
    this.syncCollapse()
  }

  // ===== collapsed-rows 折叠行（PRD P2） =====

  /** 折叠行参与子项：元素子项（排除 style/script/template） */
  private collapseChildren(): HTMLElement[] {
    return Array.from(this.children).filter(
      (el) => el.tagName !== 'STYLE' && el.tagName !== 'SCRIPT' && el.tagName !== 'TEMPLATE',
    ) as HTMLElement[]
  }

  /** 折叠是否启用：collapsed-rows 有值，且非 columns/min-child-width 自动布局（行模型依赖 span/offset 语义） */
  private collapseEnabled(): boolean {
    if (this.getAttr('collapsed-rows', '').trim() === '') return false
    return this.getAttr('columns', '').trim() === '' && this.getAttr('min-child-width', '').trim() === ''
  }

  /** 单个子项占用的列数：grid-item 按 span/offset（auto 视作整行），普通元素按自动放置 1 格 */
  private childColumns(child: HTMLElement): number {
    if (child.tagName !== 'OAS-GRID-ITEM') return 1
    const raw = (child.getAttribute('span') ?? '').trim()
    const span = raw === '' || raw === 'auto' ? 24 : Math.min(24, Math.max(1, Math.trunc(Number(raw)) || 24))
    const offset = Math.min(24, Math.max(0, Math.trunc(Number(child.getAttribute('offset')) || 0)))
    return Math.min(24, span + offset)
  }

  /** 折叠显示的最大行数（非法回落 1，下限 1） */
  private collapsedRowsValue(): number {
    const n = Math.trunc(Number(this.getAttr('collapsed-rows', '1')))
    return Number.isFinite(n) && n >= 1 ? n : 1
  }

  /**
   * 折叠行布局同步：
   * - 行模型：按 DOM 序累计列位（自动放置的确定性近似），超出 24 列换行；
   * - 受控语义：折叠态写回 `collapsed` 属性——首帧缺省为折叠（写入 collapsed），
   *   之后属性交由宿主/尾格切换，组件不再自动改写（collapseBootstrapped 门闩）；
   * - 尾格：折叠且存在被折叠行时显示「展开」，展开后显示「收起」（可折回）；
   *   grid-column 占所在收支行/末行的剩余列（剩余为 0 时独占整行）。
   */
  private syncCollapse(): void {
    const tail = this.shadow.querySelector<HTMLElement>('.collapse-tail')
    const btn = this.shadow.querySelector<HTMLElement>('.collapse-tail-btn')
    if (!tail || !btn) return
    const children = this.collapseChildren()

    if (!this.collapseEnabled()) {
      // 未启用：全部可见 + 尾格隐藏（解除启用时清理 hidden 残留）
      for (const child of children) {
        if (child.hasAttribute('hidden')) child.removeAttribute('hidden')
      }
      tail.hidden = true
      this.collapseBootstrapped = false
      return
    }

    // 行模型先行：判定是否真有可折叠内容——collapsed-rows >= 总行数时不写 collapsed
    // （写了却全量可见且无收起入口，读 collapsed 的宿主会误判状态）
    const maxRows = this.collapsedRowsValue()
    const rows: number[] = []
    let row = 1
    let pos = 0
    for (const child of children) {
      const need = this.childColumns(child)
      if (pos > 0 && pos + need > 24) {
        row++
        pos = 0
      }
      rows.push(row)
      pos += need
    }
    const totalRows = children.length > 0 ? row : 0

    // 首帧缺省折叠：确有可折叠内容（totalRows > maxRows）才写入 collapsed 属性
    // （受控契约的初始落点，此后不再自动改写）。
    // 门闩只在「确有可折叠内容或宿主已控」时落位——行数不足时提前落闩会把后续动态增项
    // （MutationObserver 增长到超过 collapsed-rows）挡在 bootstrap 外：永不补写 collapsed、
    // 尾格永不出现（九轮 review 实证的八轮修复回归）
    if (!this.collapseBootstrapped) {
      if (totalRows > maxRows || this.hasAttribute('collapsed')) {
        this.collapseBootstrapped = true
        if (totalRows > maxRows && !this.hasAttribute('collapsed')) this.setAttribute('collapsed', '')
      }
    }

    const collapsed = this.hasAttribute('collapsed')

    // 可见行上限：折叠取 maxRows，展开取全部
    const limit = collapsed ? maxRows : totalRows
    let endPos = 0
    children.forEach((child, i) => {
      const visible = (rows[i] ?? 1) <= limit
      if (visible && rows[i] === limit) endPos += this.childColumns(child)
      if (visible === child.hasAttribute('hidden')) {
        // 写回带变更守卫：重复写同一状态不触发任何观察者（防 MutationObserver 回环）
        if (visible) child.removeAttribute('hidden')
        else child.setAttribute('hidden', '')
      }
    })

    // 全量展开本来就是完整形态：无需收起入口（自然态）——先复位闩再算尾格显隐，防陈旧闩滞留
    if (this.collapseEverExpanded && !collapsed && totalRows <= maxRows) {
      this.collapseEverExpanded = false
    }
    // 尾格显隐：折叠且有内容被折叠（或展开过需要折回入口）时可见
    const tailVisible = collapsed ? totalRows > maxRows : this.collapseEverExpanded
    tail.hidden = !tailVisible
    if (tailVisible) {
      // 尾格占末可见行剩余列；剩余为 0（整行排满）时独占整行
      const remaining = 24 - (endPos % 24)
      tail.style.gridColumn = `span ${remaining > 0 ? remaining : 24}`
      btn.textContent = collapsed ? this.t('ellipsis.expand') : this.t('ellipsis.collapse')
      btn.setAttribute('aria-expanded', String(!collapsed))
    }
  }

  /** 用户经尾格展开过（期间需要「收起」折回入口的依据） */
  private collapseEverExpanded = false

  /** 尾格点击：折叠 ↔ 展开切换（受控写回 collapsed 属性 + oas-collapse 事件） */
  private onTailClick(): void {
    if (!this.collapseEnabled()) return
    const collapsed = this.hasAttribute('collapsed')
    if (collapsed) {
      // 旗标先于 attribute 写入：setAttribute 同步触发 update → syncCollapse，
      // 依赖该旗标决定「收起」入口显隐
      this.collapseEverExpanded = true
      this.removeAttribute('collapsed')
    } else {
      this.setAttribute('collapsed', '')
    }
    this.emit('collapse', { collapsed: !collapsed })
  }
}
