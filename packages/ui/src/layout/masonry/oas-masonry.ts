import { OASElement, getSharedStyleSheet, supportsAdoptedStyleSheets } from '@oas-ui/core/oas-element'
import { createInstanceStyleSheet, updateStyleSheet, writeDynamicStyle } from '@oas-ui/core/styles'
import { BREAKPOINT_MIN_WIDTH_PX, elementInlineSize, observeInlineSize } from '../../shared/container-breakpoint.js'
import type { BreakpointName, ObserveDisposer } from '../../shared/container-breakpoint.js'
import { devWarn } from '../../shared/dev-warn.js'
import { isSsrRuntime } from '../../shared/ssr-runtime.js'

const DEFAULT_COLUMNS = 4
const DEFAULT_GAP = 8

/**
 * items 数据驱动通道的单项（最小集，跟随库内 items 惯例；无 html 字段先例故只做 text）：
 * - `text`：纯文本内容（textContent 安全渲染）
 * - `height`：子项最小高度提示（px），写入渲染项 min-height
 * - `column`：指定列（1-based），与子元素 `column` 属性共用同一套重排逻辑
 */
export interface MasonryItem {
  text?: string
  /** 子项最小高度提示（px）：写入渲染项 min-height */
  height?: number
  /** 指定列（1-based）：与子元素 column 属性同一套重排逻辑，非法值忽略 + dev 告警 */
  column?: number | string
}

const warnedItemsJson = new Set<string>()

/** 非法 items JSON（含非数组）：dev 下 console.warn 一次（同值去重），回落 slot 子元素通道 */
function warnItemsJson(raw: string): void {
  if (warnedItemsJson.has(raw)) return
  warnedItemsJson.add(raw)
  devWarn('[oas-masonry] items 属性非法 JSON，已回落 slot 子元素通道')
}

const STYLE = `
:host {
  display: block;
  font-family: inherit;
  color: var(--oas-color-text-primary);
  /* 容器口径：列数断点按本组件**宿主宽度**判定（组件内部适配，非页面骨架）。
     宿主是确定宽度的 block（display:block + inline-size:100%，宽度由父级给定），
     inline-size 尺寸包含不塌缩内容；inline-size:100% 同时保证被放进 flex / grid 父级时
     宽度仍由父级给定，而不是退化为内容尺寸（尺寸包含下会被算成 0——防塌缩第一规）。
     带名查询防多层嵌套误命中最近的匿名容器。
     容器自身无法被 @container 查询，故断点规则写在 shadow 内的 .masonry 上（见 applyColumns），
     钉列/顺序重排所需的当前列数由 JS 观察宿主宽度得到（见 syncColumnWatcher）。 */
  inline-size: 100%;
  container-type: inline-size;
  container-name: oas-masonry;
}
:host([hidden]) {
  display: none;
}
.masonry {
  column-count: 1;
  column-gap: var(--oas-space-2);
}
/* 子项不断列（break-inside: avoid）；inline-block + 100% 是列式布局下让 break-inside 生效的通用兜底 */
/* margin-bottom 走 CSS 变量开口：gap 两值语法（行距）经 --oas-masonry-item-gap 覆盖，默认回落 --oas-space-2 */
.masonry ::slotted(*) {
  display: inline-block;
  width: 100%;
  break-inside: avoid;
  margin-bottom: var(--oas-masonry-item-gap, var(--oas-space-2));
}
/* items 数据驱动渲染项：与 slot 通道子项同款不断列 + 行距行为（行距变量同样生效）；
   卡片视觉对齐库内 card token（bg/border/radius-lg/padding） */
.masonry-item {
  display: inline-block;
  width: 100%;
  box-sizing: border-box;
  break-inside: avoid;
  margin-bottom: var(--oas-masonry-item-gap, var(--oas-space-2));
  padding: var(--oas-space-4);
  border: 1px solid var(--oas-color-border);
  border-radius: var(--oas-radius-lg);
  background: var(--oas-color-bg);
  color: var(--oas-color-text-primary);
  font-size: var(--oas-font-size-md);
  line-height: 1.5;
}
`

/**
 * 响应式断点常量（移动优先 min-width）。
 * 与 space/flex/grid 的断点协议严格一致：@media 不支持 CSS 变量，故断点宽度为字面量 px。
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
  devWarn(`[oas-masonry] 非法断点名 "${name}"，已忽略；合法断点：sm=640px / md=768px / lg=1024px / xl=1280px`)
}

const warnedBreakpointColumnValues = new Set<string>()

/** 非法断点列数值：dev 下 console.warn 一次（同值去重），回落基础列数 */
function warnBreakpointColumnValue(value: string): void {
  if (warnedBreakpointColumnValues.has(value)) return
  warnedBreakpointColumnValues.add(value)
  devWarn(`[oas-masonry] 断点列数值 "${value}" 非法，已回落基础列数；合法值：正整数`)
}

const warnedColumnValues = new Set<string>()

/** 非法 column 指定列值：dev 下 console.warn 一次（同值去重），忽略该子项（不重排） */
function warnColumnValue(value: string): void {
  if (warnedColumnValues.has(value)) return
  warnedColumnValues.add(value)
  devWarn(`[oas-masonry] 子项 column 值 "${value}" 非法，已忽略；合法值：1 ~ 当前列数的整数`)
}

/**
 * 断点简写解析：`"1 md:2 lg:4"`（空格分隔：基础值 + 若干 `断点:值`）。
 * 与 space/flex/grid 的断点协议严格一致：
 * - 无空格或无冒号视为纯基础值，返回 null（调用方走原内联直写路径，行为不变）；
 * - 首个 token 不含冒号视为基础值，缺省时回落默认列数；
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

/** 列数 token 归一：正整数才合法；空串/NaN/小数/0/负数返回 null */
function resolveColumnsValue(value: string): number | null {
  const v = value.trim()
  if (v === '') return null
  const n = Number(v)
  return Number.isInteger(n) && n >= 1 ? n : null
}

/** 间距值归一：Number 可解析的非负有限值 → `${n}px`；其余（含带单位/负数/NaN）返回 null */
function resolveGapValue(value: string): string | null {
  const v = value.trim()
  if (v === '') return null
  const n = Number(v)
  if (!Number.isFinite(n) || n < 0) return null
  return `${n}px`
}

/** 基础列数：断点简写缺省基础值回落默认列数；非法（非正整数）静默回落 1 */
function resolveBaseColumns(shorthand: ReturnType<typeof parseBreakpointShorthand>, raw: string): number {
  return resolveColumnsValue(shorthand ? shorthand.base || String(DEFAULT_COLUMNS) : raw) ?? 1
}

/**
 * oas-masonry —— 瀑布流容器（CSS columns 实现）。
 *
 * 属性（kebab-case）：
 * - `columns`：列数（默认 4）；支持断点简写（如 `1 md:2 lg:4`，断点表同 space/flex/grid）；
 *   非正整数/非数字回退 1
 * - `gap`：间距（px，默认 8）。单值=列距；两值「行 列」（如 `8 16`）行距走子项
 *   margin-bottom、列距走 column-gap；纯数字补 px；非法值回退默认
 * - `fresh`：持续监听子项尺寸变化（ResizeObserver），变化时触发一次 update 提供重算机会。
 *   CSS columns 下尺寸变化浏览器本就自动重排，fresh 是语义对齐 + 未来切换 JS 实现的钩子
 * - `sequential`：顺序瀑布流——按原始顺序逐列轮转填充（第 i 项落第 `i % 列数 + 1` 列），
 *   而非默认的高度均衡优先；与子项 `column` 指定列互斥（sequential 生效时忽略 column）；
 *   断点列数变化时按当前生效列数重算（属性变更或 fresh 触发 update 时生效）
 * - `items`：数据驱动通道，JSON 数组 `[{text, height?, column?}]`（也可 property 赋数组）。
 *   显式非空时优先于 slot 子元素（slot 子元素忽略）；缺省/空数组/非法 JSON 回落 slot 通道
 *   （非法 JSON dev 告警，同值去重）。`text` 纯文本安全渲染；`height` 最小高度（px）写入
 *   渲染项 min-height；`column` 指定列与子元素 `column` 属性同一套重排逻辑。
 *   渲染项在 shadow `.masonry` 容器内（CSS columns 直接生效），响应式列数/两值 gap/fresh
 *   同样作用于渲染项；每项 `part="masonry-item"` 供宿主 ::part 定制
 *
 * 子元素属性：
 * - `column`：指定子项所属列（1-based，超出当前列数/非整数忽略 + dev 告警）。
 *   实现为按列重排 DOM（把指定项物理移动到目标列头部区域使其落入目标列），
 *   断点列数变化时按当前视口生效列数重算。
 *
 * 子项经默认 slot 投影，`break-inside: avoid` 保证单个子项不被列拆分。
 */
export class OASMasonry extends OASElement {
  static override get observedAttributes(): string[] {
    return ['columns', 'gap', 'fresh', 'items', 'sequential']
  }

  private rootEl: HTMLElement | null = null
  /** fresh 开启时的 ResizeObserver（监听子项尺寸变化触发 update） */
  private freshObserver: ResizeObserver | null = null
  /** items 通道当前解析结果（property getter 返回；Vue/React property 赋值经 setter 反射到 attribute） */
  private _items: MasonryItem[] = []
  /** 上次 items 原始串（渲染重建守卫：items 未变时跳过 DOM 重建，fresh RO 触发的 update 免无谓销毁） */
  private lastItemsRaw: string | null = null
  /** sequential 原始序缓存（重排幂等基准；非 sequential 态清空，重新开启时重新捕获） */
  private sequentialOrigin: Element[] | null = null
  /** 容器口径宿主宽度观察（仅断点简写时挂；命中列数变化才重排） */
  private columnWatcher: ObserveDisposer | null = null
  /** 上次生效的列数（宽度观察回调据此判断是否需要重跑 DOM 重排） */
  private lastResolvedColumns = ''

  /** property 通道：setter 反射到 attribute 统一解析链路（与 menu/sidebar/command 的 items 惯例一致） */
  get items(): MasonryItem[] {
    return this._items
  }
  set items(value: MasonryItem[] | string) {
    this.setAttribute('items', typeof value === 'string' ? value : JSON.stringify(value))
  }

  /** 纯函数：SSR 快照与客户端渲染共用同一份模板，保证两路径结构严格一致 */
  private template(): string {
    return `
      <style>${STYLE}</style>
      <style data-oas-masonry-breakpoints data-oas-dynamic-style></style>
      <div class="masonry" part="masonry"><slot></slot></div>
    `
  }

  /** 缓存节点引用（render 与水合路径共用；masonry 无事件，仅缓存根节点） */
  private bind(): void {
    this.rootEl = this.shadow.querySelector('.masonry')
  }

  protected override render(): void {
    this.shadow.innerHTML = this.template()
    this.bind()
    this.update()
  }

  /** 真水合：校验 SSR 快照结构（masonry 容器存在）后直接接管，跳过 shadow 重建 */
  protected override hydrate(): boolean {
    if (!this.shadow.querySelector('.masonry')) return false
    this.bind()
    return true
  }

  protected override update(): void {
    if (!this.rootEl) return
    this.applyColumns()
    this.applyGap()
    // items 数据驱动：显式非空优先（slot 子元素忽略）；缺省/空/非法回落 slot 通道
    const itemEls = this.syncItems()
    const elements = itemEls.length > 0 ? itemEls : Array.from(this.children)
    const container: ParentNode = itemEls.length > 0 ? this.rootEl! : this
    if (this.hasAttr('sequential')) {
      this.applySequentialOrder(elements, container)
    } else {
      this.sequentialOrigin = null
      this.applyPinnedColumns(elements, container)
    }
    this.syncFresh()
    this.syncColumnWatcher()
  }

  /** 客户端断点规则实例级样式表（SSR/不支持环境回退 `<style data-oas-dynamic-style>`） */
  private breakpointSheet: CSSStyleSheet | null = null

  /**
   * 容器口径断点规则写入 shadow 样式：
   * - 客户端（非 SSR 且支持 adoptedStyleSheets）：实例级 CSSStyleSheet，排在静态共享 sheet 之后；
   * - SSR 快照与不支持环境：写入 `<style data-oas-dynamic-style>` 的 textContent。
   * 无断点时清空对应内容。
   */
  private syncBreakpointStyle(css: string): void {
    const styleEl = this.shadow.querySelector<HTMLStyleElement>('style[data-oas-masonry-breakpoints]')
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
    writeDynamicStyle(this.shadow, 'data-oas-masonry-breakpoints', css)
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
   * 列数同步：
   * - 无断点简写：内联直写基础列数（零回归）；
   * - 断点简写：宿主 var() 兜底基础值 + shadow `@container oas-masonry` 规则注入。
   *
   * 容器口径（行为变化，v 未发布）：断点按本组件宿主宽度判定，不再按视口——
   * 组件被嵌入窄栏时列数跟随实际可用宽度。规则挂在 `.masonry` 上而非 `:host`：
   * `@container` 查询的是祖先容器，容器自身不可查询自己。
   * 变量分两层：`--oas-masonry-columns`（宿主可覆盖的公开通道）优先，
   * `--oas-masonry-columns-cq`（容器口径命中值）兜底——宿主改写公开通道时容器规则不夺权。
   * JS 侧当前列数按同一条链读取（见 renderedColumns / effectiveColumns），钉列与顺序重排
   * 跟随实际渲染列数，不与 CSS 错列。
   */
  private applyColumns(): void {
    const raw = this.getAttr('columns', String(DEFAULT_COLUMNS))
    const shorthand = parseBreakpointShorthand(raw)
    const base = resolveBaseColumns(shorthand, raw)
    if (!shorthand) {
      this.rootEl!.style.columnCount = String(base)
      this.syncBreakpointStyle('')
      return
    }
    this.rootEl!.style.columnCount = `var(--oas-masonry-columns, var(--oas-masonry-columns-cq, ${base}))`
    const css = [...shorthand.rules]
      .sort((a, b) => BREAKPOINT_ORDER.indexOf(a.name) - BREAKPOINT_ORDER.indexOf(b.name))
      .map((r) => {
        const v = resolveColumnsValue(r.value)
        if (v === null) {
          warnBreakpointColumnValue(r.value)
          return `@container oas-masonry (min-width: ${BREAKPOINTS[r.name]}) { .masonry { --oas-masonry-columns-cq: ${base} } }`
        }
        return `@container oas-masonry (min-width: ${BREAKPOINTS[r.name]}) { .masonry { --oas-masonry-columns-cq: ${v} } }`
      })
      .join('\n')
    this.syncBreakpointStyle(css)
  }

  /**
   * 实际渲染列数（CSS 是唯一真相的取值链）：
   * `.masonry` 的 `column-count` 写成 `var(--oas-masonry-columns, var(--oas-masonry-columns-cq, 基础值))`，
   * 故按同一链取：
   * 1. 公开覆盖通道 `--oas-masonry-columns`（宿主 CSS 覆盖，CSS 侧最优先——覆盖后列数恒定，
   *    不随断点变）；
   * 2. 容器查询命中值 `--oas-masonry-columns-cq`（`@container oas-masonry` 规则写入 `.masonry`）；
   * 3. 都读不到返回 null（容器查询未命中 / 首帧 / 环境不解析容器查询），调用方回落断点计算。
   *
   * 为什么不直接读 computed `column-count`：无容器查询支持的环境（happy-dom / 旧引擎）会把
   * `var()` 链解析成最内层基础值——读到的是基础值而不是断点命中列数，当权威会在命中时倒退。
   * 这两条自定义属性通道在真实引擎里与 computed `column-count` 同值，且在无容器查询环境
   * 能正确回落断点计算。覆盖通道优先读 `.masonry`（CSS 里就是它生效），读不到再回读宿主
   * （部分环境不模拟自定义属性跨 shadow 继承，宿主内联覆盖会漏读）。
   */
  private renderedColumns(): number | null {
    if (typeof getComputedStyle !== 'function') return null
    const read = (target: Element, name: string): number | null => {
      const raw = getComputedStyle(target).getPropertyValue(name).trim()
      if (!/^\d+$/.test(raw)) return null
      const n = Number.parseInt(raw, 10)
      return n >= 1 ? n : null
    }
    if (this.rootEl) {
      const override = read(this.rootEl, '--oas-masonry-columns')
      if (override !== null) return override
      const hit = read(this.rootEl, '--oas-masonry-columns-cq')
      if (hit !== null) return hit
    }
    return read(this, '--oas-masonry-columns')
  }

  /**
   * 当前生效列数（容器口径）：以**实际渲染列数**为权威（见 renderedColumns），读不到时按宿主
   * 实际宽度（content box，与 `@container` 同口径）命中 min-width 断点取最大命中值
   * （级联语义：宽断点覆盖窄断点），无命中/无该断点规则回落基础列数。
   * 断点简写时由 syncColumnWatcher 观察宿主宽度，命中列数变化才重跑钉列/顺序重排。
   */
  private effectiveColumns(raw: string, base: number): number {
    const shorthand = parseBreakpointShorthand(raw)
    if (!shorthand) return base
    // 权威来源：CSS 端实际渲染的列数（宿主覆盖公开通道时列数恒定，JS 必须跟随，否则钉列错列）
    const rendered = this.renderedColumns()
    if (rendered !== null) return rendered
    const width = elementInlineSize(this)
    let current = base
    for (const name of BREAKPOINT_ORDER) {
      if (width < BREAKPOINT_MIN_WIDTH_PX[name as BreakpointName]) continue
      const rule = shorthand.rules.find((r) => r.name === name)
      if (rule) current = resolveColumnsValue(rule.value) ?? base
    }
    return current
  }

  /**
   * 宿主宽度观察（仅断点简写时挂）：CSS 侧列数切换由 `@container` 规则即时完成，
   * JS 侧只关心「命中列数是否变化」——变了才 update() 重跑钉列（column 指定列）与
   * sequential 轮转的 DOM 重排，避免宿主高度变化（内容撑高/图片晚到）引发的无谓重排。
   */
  private syncColumnWatcher(): void {
    const raw = this.getAttr('columns', String(DEFAULT_COLUMNS))
    const shorthand = parseBreakpointShorthand(raw)
    if (!shorthand) {
      this.releaseColumnWatcher()
      this.lastResolvedColumns = ''
      return
    }
    const resolved = String(this.effectiveColumns(raw, resolveBaseColumns(shorthand, raw)))
    this.lastResolvedColumns = resolved
    if (this.columnWatcher) return
    this.columnWatcher = observeInlineSize(this, () => {
      const rawNow = this.getAttr('columns', String(DEFAULT_COLUMNS))
      const nowShorthand = parseBreakpointShorthand(rawNow)
      if (!nowShorthand) return
      const next = String(this.effectiveColumns(rawNow, resolveBaseColumns(nowShorthand, rawNow)))
      if (next === this.lastResolvedColumns) return
      this.update()
    })
    this.onCleanup(() => {
      this.columnWatcher?.()
      this.columnWatcher = null
    })
  }

  /** 释放宿主宽度观察（断点简写被移除时；断开连接走 onCleanup） */
  private releaseColumnWatcher(): void {
    this.columnWatcher?.()
    this.columnWatcher = null
  }

  /**
   * 间距同步：
   * - 单值：仅列距 column-gap（零回归），行距变量清空回落默认；
   * - 两值「行 列」（如 `8 16`）：行距经 --oas-masonry-item-gap 落到子项 margin-bottom，
   *   列距写 column-gap；
   * - 0 个 / ≥3 个 token 非法：回落默认（静默，兼容既有 normalizeGap 行为）。
   * 纯数字补 px（浏览器丢弃无单位 CSS 长度，与 grid applyGap 同款修复）。
   */
  private applyGap(): void {
    const raw = this.getAttr('gap', String(DEFAULT_GAP))
    const parts = raw
      .trim()
      .split(/\s+/)
      .filter((s) => s !== '')
    if (parts.length === 2) {
      this.rootEl!.style.columnGap = resolveGapValue(parts[1]!) ?? `${DEFAULT_GAP}px`
      this.rootEl!.style.setProperty('--oas-masonry-item-gap', resolveGapValue(parts[0]!) ?? `${DEFAULT_GAP}px`)
    } else if (parts.length === 1) {
      this.rootEl!.style.columnGap = resolveGapValue(parts[0]!) ?? `${DEFAULT_GAP}px`
      this.rootEl!.style.removeProperty('--oas-masonry-item-gap')
    } else {
      this.rootEl!.style.columnGap = `${DEFAULT_GAP}px`
      this.rootEl!.style.removeProperty('--oas-masonry-item-gap')
    }
  }

  /**
   * items 解析：JSON 数组 → MasonryItem[]；无 items 属性 / 空数组 / 非法 JSON（含非数组）
   * 返回 null（回落 slot 子元素通道，非法 JSON dev 告警同值去重）。
   * 项校验对齐库内 items 惯例（sidebar parseEntry）：非对象项忽略、字段类型不符忽略。
   */
  private parseItems(): MasonryItem[] | null {
    const raw = this.getAttr('items', '')
    if (raw === '') return null
    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      warnItemsJson(raw)
      return null
    }
    if (!Array.isArray(parsed)) {
      warnItemsJson(raw)
      return null
    }
    if (parsed.length === 0) return null
    const items: MasonryItem[] = []
    for (const entry of parsed) {
      if (!entry || typeof entry !== 'object') continue
      const e = entry as Record<string, unknown>
      const item: MasonryItem = {}
      if (typeof e.text === 'string') item.text = e.text
      // height：正数 / 数字字符串 → min-height px（纯数字补 px 库内惯例）
      if (typeof e.height === 'number' && Number.isFinite(e.height) && e.height > 0) {
        item.height = e.height
      } else if (typeof e.height === 'string' && /^\d+(\.\d+)?$/.test(e.height.trim())) {
        item.height = Number(e.height)
      }
      // column：数字 / 字符串原样透传（重排逻辑统一校验 + dev 告警）
      if (typeof e.column === 'number' && Number.isFinite(e.column)) item.column = e.column
      else if (typeof e.column === 'string') item.column = e.column
      items.push(item)
    }
    return items
  }

  /**
   * items 数据驱动渲染：items 显式非空时把数据项渲染进 shadow `.masonry`
   * （CSS columns 直接生效），slot 子元素忽略（slot 隐藏、light DOM 保留不破坏宿主引用）。
   * items 缺省/空/非法回落 slot 通道（slot 显示、清掉上次渲染项，零回归）。
   *
   * 渲染重建守卫：items 原始串未变时跳过重建（幂等；fresh RO 触发的 update 不无谓销毁重建）。
   * 返回 items 模式下的渲染项元素列表（slot 模式返回空数组）。
   */
  private syncItems(): Element[] {
    const raw = this.getAttr('items', '')
    const items = this.parseItems()
    // 回写解析结果：property getter 契约（文档承诺可回读），attribute 与 property 两条赋值路径都覆盖
    this._items = items ?? []
    const slot = this.shadow.querySelector('slot')
    const rendered = [...this.rootEl!.querySelectorAll('.masonry-item')]
    // items 未变（fresh RO 等触发的重复 update）：沿用现有渲染项，跳过重建
    if (raw === this.lastItemsRaw) {
      if (rendered.length > 0) return rendered
      if (slot) slot.hidden = false
      return []
    }
    this.lastItemsRaw = raw
    for (const el of rendered) el.remove()
    if (!items) {
      if (slot) slot.hidden = false
      return []
    }
    if (slot) slot.hidden = true
    const els: Element[] = []
    for (const item of items) {
      const el = document.createElement('div')
      el.className = 'masonry-item'
      el.setAttribute('part', 'masonry-item')
      if (item.text) el.textContent = item.text // textContent 安全渲染（库内 items 无 html 字段先例）
      if (item.height != null) el.style.minHeight = `${item.height}px`
      if (item.column != null) el.setAttribute('column', String(item.column))
      this.rootEl!.appendChild(el)
      els.push(el)
    }
    return els
  }

  /**
   * column 指定列：带 `column`（1-based）的元素按列重排 DOM——CSS columns 按流序填列，
   * 把指定项物理移动到目标列头部区域即落入目标列。items 通道与 slot 子元素通道共用同一套。
   *
   * elements：候选元素列表（同容器内）；container：重排落点容器
   * （slot 通道为宿主 light DOM，items 通道为 shadow `.masonry`）。
   *
   * 简化实现（与断点共存）：每次 update 按「当前视口生效列数」重算，目标列区域均分流序
   * （每列 ceil(总项数/列数) 个槽位，对应 CSS columns 均衡填充）；非法值
   * （非整数/≤0/超出列数）忽略 + dev 告警（同值去重）。重排幂等：同一输入产出同一顺序。
   */
  private applyPinnedColumns(elements: Element[], container: ParentNode): void {
    const children = elements
    if (!children.some((c) => c.hasAttribute('column'))) return

    const raw = this.getAttr('columns', String(DEFAULT_COLUMNS))
    const shorthand = parseBreakpointShorthand(raw)
    const base = resolveBaseColumns(shorthand, raw)
    const current = this.effectiveColumns(raw, base)

    const total = children.length
    const perColumn = Math.max(1, Math.ceil(total / current))
    const slots: Array<Element | null> = new Array(total).fill(null)
    // 合法固定列的子元素集合（非法值归入填充池，保持流序，不因重排被挤到末尾）
    const pinnedSet = new Set<Element>()

    // 1) 带 column 的子元素放到目标列头部区域（同列多项按原相对顺序占位）
    for (const el of children) {
      if (!el.hasAttribute('column')) continue
      const rawCol = el.getAttribute('column')!
      const col = Number(rawCol)
      if (!Number.isInteger(col) || col < 1 || col > current) {
        warnColumnValue(rawCol)
        continue
      }
      pinnedSet.add(el)
      const start = (col - 1) * perColumn
      const end = Math.min(col * perColumn, total)
      let placed = false
      for (let p = start; p < end; p++) {
        if (!slots[p]) {
          slots[p] = el
          placed = true
          break
        }
      }
      if (!placed) {
        // 目标列区满（同列多项多于每列容量）：顺延到其后第一个空位
        for (let p = end; p < total; p++) {
          if (!slots[p]) {
            slots[p] = el
            placed = true
            break
          }
        }
      }
      if (!placed) slots.push(el)
    }

    // 2) 其余子元素（含 column 非法值者）按原顺序填剩余空位
    const unpinned = children.filter((c) => !pinnedSet.has(c))
    let u = 0
    for (let p = 0; p < slots.length; p++) {
      if (!slots[p]) slots[p] = unpinned[u++]!
    }
    while (u < unpinned.length) slots.push(unpinned[u++]!)

    // 3) 按新顺序移动 DOM（appendChild 移动既有子节点，幂等稳定）
    const fragment = document.createDocumentFragment()
    for (const el of slots) {
      if (el) fragment.appendChild(el)
    }
    container.appendChild(fragment)
  }

  /**
   * sequential 顺序瀑布流（PRD）：按原始顺序逐列轮转填充（第 i 项落第`i % 列数 + 1` 列），
   * 而非默认的高度均衡优先——阅读顺序跨列推进（1→列1、2→列2、…、列满回到列1）。
   *
   * 实现：把每项按轮转目标列分组，列内保持原相对顺序，拼接成新 DOM 序再物理移动
   * （CSS columns 按流序填列，等高项下均衡分配与新序一一对应；与 column 指定列同一套
   * DOM 重排机制）。重排**幂等**：始终基于 `sequentialOrigin` 原始序缓存计算——
   * 物理重排后 DOM 序已轮转，若按当前 DOM 序重算会二次旋转（挂载期 update 可能跑多次）。
   *
   * 与 `column` 指定列为互斥模式：sequential 生效时忽略子项/项数据的 column 指定
   * （全量轮转语义更可预测，不叠加两套排序规则）。断点列数变化时按当前生效列数重算
   * （同 column 指定列：属性变更或 fresh 触发 update 时生效）。
   * items 通道与 slot 子元素通道共用（elements 同 applyPinnedColumns 入参约定）；
   * 移除 sequential 后停止重排，DOM 保持既有重排结果（与 column 指定列行为一致）。
   */
  private applySequentialOrder(elements: Element[], container: ParentNode): void {
    const total = elements.length
    if (total === 0) return
    // 原始序缓存：首次捕获当前序；此后剔除已移除项、末尾追加新增项（保持其余原始相对顺序）
    if (!this.sequentialOrigin) {
      this.sequentialOrigin = [...elements]
    } else {
      const known = new Set(this.sequentialOrigin)
      const current = new Set(elements)
      this.sequentialOrigin = this.sequentialOrigin.filter((el) => current.has(el))
      for (const el of elements) {
        if (!known.has(el)) this.sequentialOrigin.push(el)
      }
    }
    const raw = this.getAttr('columns', String(DEFAULT_COLUMNS))
    const shorthand = parseBreakpointShorthand(raw)
    const base = resolveBaseColumns(shorthand, raw)
    const cols = Math.max(1, this.effectiveColumns(raw, base))
    // 按轮转目标列分组（列内保持原始相对顺序），再按列拼接为新 DOM 序
    const byColumn: Element[][] = Array.from({ length: cols }, () => [])
    this.sequentialOrigin.forEach((el, i) => {
      byColumn[i % cols]!.push(el)
    })
    const fragment = document.createDocumentFragment()
    for (const group of byColumn) {
      for (const el of group) fragment.appendChild(el)
    }
    container.appendChild(fragment)
  }

  /**
   * fresh 语义：存在该属性时用 ResizeObserver 持续监听子项尺寸变化
   * （图片晚到高度变化等），尺寸变化时触发一次 update 提供「重算机会」。
   * CSS columns 实现下尺寸变化浏览器本就自动重排，故 update 内无额外 JS 重排逻辑——
   * fresh 是语义对齐 + 未来切换 JS 实现的钩子。断开连接时自动清理观察器。
   * items 通道监听渲染项（.masonry-item）；slot 通道监听 light DOM 子项。
   */
  private syncFresh(): void {
    const want = this.hasAttr('fresh')
    if (!want) {
      this.freshObserver?.disconnect()
      this.freshObserver = null
      return
    }
    if (!this.freshObserver) {
      if (typeof ResizeObserver === 'undefined') return
      this.freshObserver = new ResizeObserver(() => this.update())
      this.onCleanup(() => {
        this.freshObserver?.disconnect()
        this.freshObserver = null
      })
    }
    // 每次 update 重建观察目标（覆盖新增/移除子项；observe 已观察元素幂等无害）
    this.freshObserver.disconnect()
    const rendered = this.rootEl ? [...this.rootEl.querySelectorAll('.masonry-item')] : []
    const targets = rendered.length > 0 ? rendered : Array.from(this.children)
    for (const target of targets) {
      this.freshObserver.observe(target)
    }
  }
}
