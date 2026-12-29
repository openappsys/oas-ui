import { OASElement } from '@oas-ui/core/oas-element'
import { onMeasurable, type MeasureDisposer } from '../../shared/measure-when-visible.js'
import { normalizeSize, THREE_SIZES } from '../../shared/size.js'
import { isSafeUrl, safeUrl } from '../../shared/safe-url.js'

export interface AnchorItem {
  href: string
  title: string
  /** 多级锚点：子项层级缩进展示，与父项同样参与滚动高亮 */
  children?: AnchorItem[]
  /** 锚点项 target（如 `_blank`）：设置后不拦截默认行为，交由浏览器打开 */
  target?: string
  /** 项级点击落点偏移覆盖（px），优先于全局 target-offset */
  targetOffset?: number
}

const STYLE = `
:host {
  display: block;
  font-family: inherit;
}
:host([hidden]) {
  display: none;
}
nav {
  position: relative;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: var(--oas-space-1);
}
/* 横向模式 */
nav.horizontal {
  flex-direction: row;
  flex-wrap: wrap;
}
/* 锚点栏自身内部滚动（internal-scrollable） */
nav.internal-scrollable {
  max-height: 100%;
  overflow-y: auto;
}
.list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: var(--oas-space-1);
  min-width: 0;
}
nav.horizontal .list {
  flex-direction: row;
  flex-wrap: wrap;
}
.anchor-item {
  display: block;
}
/* 横向模式下子级与父级同排继续 */
nav.horizontal .anchor-item,
nav.horizontal .anchor-children {
  display: inline-flex;
}
.anchor-children {
  margin: var(--oas-space-1) 0 0 var(--oas-space-3);
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: var(--oas-space-1);
}
nav.horizontal .anchor-children {
  margin: 0;
  flex-direction: row;
}
[part='link'] {
  display: block;
  padding: var(--oas-space-1) var(--oas-space-2);
  /* 链接行首侧内距公开变量：缺省随 size 档位回退 8px / 8px / 12px（与原先逐像素一致）；设置后只调整
     靠轨道/行首一侧内距以改变文字与轨道的间距，不改变行尾侧内距；逻辑属性在 RTL 下自动作用于行首侧 */
  padding-inline-start: var(--oas-anchor-link-padding-inline-start, var(--oas-space-2));
  border-radius: var(--oas-radius-sm);
  text-decoration: none;
  font-size: var(--oas-font-size-sm);
  color: var(--oas-color-text-secondary);
  cursor: pointer;
  transition: color var(--oas-transition-fast, 0.15s) ease, background var(--oas-transition-fast, 0.15s) ease;
  outline: none;
}
[part='link']:hover {
  color: var(--oas-color-primary);
  background: var(--oas-color-bg-hover);
}
[part='link']:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
[part='link'][aria-current='true'] {
  /* 文字安全档：primary 原色压 tint/白底 3.97-4.15 不足 4.5（axe 比值法） */
  color: var(--oas-color-primary-text);
  font-weight: 500;
}
/* 轨道（rail）：default 变体左侧竖线 / 横向模式顶部横线。
   上下内距走公开变量（缺省回退原值，不配置时外观逐像素不变）：标题插槽纳入
   轨道范围后，消费者可把内距收为 0 使轨道从标题行顶贯通到最后一条目录 */
nav::before {
  content: '';
  position: absolute;
  top: var(--oas-anchor-rail-inset-top, var(--oas-space-1));
  bottom: var(--oas-anchor-rail-inset-bottom, var(--oas-space-1));
  left: 0;
  width: 2px;
  border-radius: 1px;
  background: var(--oas-color-border);
  pointer-events: none;
}
nav.horizontal::before {
  top: 0;
  left: var(--oas-space-1);
  right: var(--oas-space-1);
  bottom: auto;
  width: auto;
  height: 2px;
}
/* 移动墨水条：default 竖条 / underline 底部下划线（JS 定位） */
.ink {
  position: absolute;
  left: 0;
  top: 0;
  width: 2px;
  height: 0;
  border-radius: 1px;
  background: var(--oas-color-primary);
  pointer-events: none;
  transition: top var(--oas-transition-fast, 0.15s) ease, height var(--oas-transition-fast, 0.15s) ease,
    left var(--oas-transition-fast, 0.15s) ease, width var(--oas-transition-fast, 0.15s) ease;
}
/* underline / lineless / block：隐藏轨道 */
nav.variant-underline::before,
nav.variant-lineless::before,
nav.variant-block::before {
  display: none;
}
/* lineless / block：隐藏墨水条 */
nav.variant-lineless .ink,
nav.variant-block .ink {
  display: none;
}
/* lineless：仅颜色/背景区分当前项 */
nav.variant-lineless [part='link'][aria-current='true'] {
  background: var(--oas-color-bg-hover);
  color: var(--oas-color-primary-text);
}
/* block：当前项块状背景 */
nav.variant-block [part='link'][aria-current='true'] {
  background: color-mix(in srgb, var(--oas-color-primary) 12%, transparent);
  color: var(--oas-color-primary-text);
}
/* size 档位 */
nav.size-small [part='link'] {
  font-size: var(--oas-font-size-xs);
  padding: calc(var(--oas-space-1) / 2) var(--oas-space-2);
  padding-inline-start: var(--oas-anchor-link-padding-inline-start, var(--oas-space-2));
}
nav.size-large [part='link'] {
  font-size: var(--oas-font-size-md);
  padding: var(--oas-space-2) var(--oas-space-3);
  /* large 档行首缺省回退 12px（--oas-space-3），其余同基础规则说明 */
  padding-inline-start: var(--oas-anchor-link-padding-inline-start, var(--oas-space-3));
}
/* 标题插槽容器：无内容时 hidden 零占位（flex 布局下显式补回 display:none 确保
   hidden 生效）；样式由消费者经插槽内容自带，组件保持中性不注入字体/间距 */
.heading {
  min-width: 0;
}
.heading[hidden] {
  display: none;
}
/* 横向模式：标题独占一行排在横排目录上方，不挤压横向条目 */
nav.horizontal .heading {
  flex-basis: 100%;
}
/* ===== 移动端触摸目标：coarse pointer 下链接行最小高度抬到 --oas-touch-target-min（默认 44px） ===== */
@media (pointer: coarse) {
  [part='link'] {
    min-height: var(--oas-touch-target-min, 44px);
    display: flex;
    align-items: center;
  }
}
@media (forced-colors: active) {
  /* 强制色下 box-shadow 被 UA 弃用：焦点环回退系统色实线 outline（WCAG 2.4.7）。
     注：基规则里的焦点环是 box-shadow；强制色下它被 UA 丢弃，故此处给出实线 outline 兜底 */
  [part='link']:focus-visible {
    outline: 1px solid CanvasText;
    outline-offset: 2px;
    box-shadow: none;
  }
}
`

/** 滚动落点对齐方式 */
/** `block` 属性滚动落点对齐方式 */
export type ScrollBlock = 'start' | 'center' | 'end' | 'nearest'

export class OASAnchor extends OASElement {
  static override get observedAttributes(): string[] {
    return [
      'items',
      'active',
      'offset',
      'scroll-container',
      'aria-label',
      'target-offset',
      'direction',
      'affix',
      'affix-offset',
      'bounds',
      'block',
      'hash',
      'replace',
      'duration',
      'size',
      'variant',
      'internal-scrollable',
      'animation',
      'get-current-anchor',
    ]
  }

  private _items: AnchorItem[] = []

  /** 子元素通道观察器：light DOM 里 oas-anchor-item 增删或属性/文本变化 → 重渲染 */
  private childObserver: MutationObserver | null = null

  /** Vue/React 会把 items 识别为实例属性走 property 赋值；setter 反射到 attribute 统一解析链路 */
  get items(): AnchorItem[] {
    return this._items
  }
  set items(value: AnchorItem[] | string) {
    this.setAttribute('items', typeof value === 'string' ? value : JSON.stringify(value))
  }

  /** 滚动容器元素引用（property 通道）；attribute 走 CSS 选择器/id 解析 */
  get scrollContainer(): HTMLElement | string | null {
    return this._containerEl ?? (this.getAttr('scroll-container', '') || null)
  }
  set scrollContainer(value: HTMLElement | string | null) {
    if (value instanceof HTMLElement) {
      this._containerEl = value
      this.update()
    } else if (typeof value === 'string') {
      this._containerEl = null
      this.setAttribute('scroll-container', value)
    } else {
      this._containerEl = null
      this.update()
    }
  }

  /** 自定义高亮策略：接收滚动算出的候选 href，返回实际应高亮 href（ getCurrentAnchor 语义） */
  public getCurrentAnchor: ((activeHref: string) => string) | null = null

  private _containerEl: HTMLElement | null = null
  private itemsFingerprint = ''
  private flatItems: AnchorItem[] = []
  private flatTargets: Array<{ href: string; el: Element }> = []
  private activeHref = ''
  private spyRoot: Window | HTMLElement | null = null
  private scrollRafId = 0
  /** 滚动/尺寸监听的计算 rAF 句柄（每帧最多计算一次） */
  private scrollComputeRafId = 0
  /** 程序化平滑滚动进行中（动画期间 spy 不抢占高亮） */
  private animating = false
  /** 落点保持：停稳后的实际滚动位置；用户未滚离容差内高亮保持在目标项 */
  private hold: { root: Window | HTMLElement; y: number } | null = null
  /** 墨水条尺寸自愈链路（零尺寸守卫 + 宿主 0→非 0 / 连接后一次性 rAF 复测） */
  private inkMeasurer: MeasureDisposer | null = null

  /** 当前已绑定 slotchange 的标题插槽引用（换新 slot 节点才重绑，防重复监听） */
  private headingSlot: HTMLSlotElement | null = null

  /** 纯函数：SSR 快照与客户端渲染共用同一份模板，保证两路径结构严格一致 */
  private template(): string {
    return `
      <style>${STYLE}</style>
      <nav part="nav" class="nav">
        <div part="ink" class="ink" aria-hidden="true"></div>
        <div part="heading" class="heading" hidden><slot name="heading"></slot></div>
        <ul part="list" class="list"></ul>
      </nav>
    `
  }

  protected override render(): void {
    this.shadow.innerHTML = this.template()
    this.update()
  }

  /** 真水合：校验 SSR 快照结构（nav 与 heading 容器都在）后直接接管，跳过 shadow 重建；
   *  预置 items 指纹（含子元素通道的稳定序列化），使 update 跳过列表重建，保留快照中的链接节点（无闪动）。
   *  页面拿着不含 .heading 的旧快照配新 JS 时返回 false，走 render() 全量重建避免引用不到节点 */
  protected override hydrate(): boolean {
    if (!this.shadow.querySelector('nav')) return false
    if (!this.shadow.querySelector('.heading')) return false
    this.itemsFingerprint = this.computeFingerprint()
    return true
  }

  /** 断连清理：停动画、清落点保持、摘 spy 监听（每次断开都执行，不依赖一次性 onCleanup） */
  override disconnectedCallback(): void {
    this.stopScroll()
    this.detachSpy()
    super.disconnectedCallback()
  }

  protected override update(): void {
    const nav = this.shadow.querySelector<HTMLElement>('.nav')
    if (!nav) return
    // 导航 aria-label locale 驱动（setLocale 切换自动重刷）
    nav.setAttribute('aria-label', this.getAttribute('aria-label')?.trim() || this.t('anchor.nav'))
    // 子元素通道：items 属性未显式设置时监听 light DOM 子元素变化（重连后重建观察器）
    this.ensureChildObserver()
    // 双通道指纹：items 属性显式设置时取属性原串，否则用子元素解析结果的稳定序列化
    const fingerprint = this.computeFingerprint()
    if (fingerprint !== this.itemsFingerprint) {
      this.itemsFingerprint = fingerprint
      this.parseItems()
      this.rebuildList()
    } else if (this.flatItems.length === 0) {
      // 水合路径：列表节点来自 SSR 快照，不重建 DOM，仅恢复解析数据与点击绑定
      this.parseItems()
      this.bindExistingList()
    }
    this.syncModifiers(nav)
    this.syncHeadingSlot()
    this.applyActive()
    this.attachSpy()
    this.applyAffix()
  }

  /**
   * 标题插槽同步（首连 / 水合 / 重连 / 属性变化各路径都经 update() 收敛到这里）：
   * 投影内容含元素节点或非空白文本 → 显示容器，否则 hidden 零占位。
   * slotchange 监听按 slot 节点引用守卫幂等绑定（render 重建产生新 slot 才重绑；
   * 节点随 shadow 销毁、无全局泄漏），light DOM 变化另有子元素通道 MutationObserver
   * 双保险收敛到 update()。
   */
  private syncHeadingSlot(): void {
    const slot = this.shadow.querySelector<HTMLSlotElement>('slot[name="heading"]')
    const heading = this.shadow.querySelector<HTMLElement>('.heading')
    if (!slot || !heading) return
    if (this.headingSlot !== slot) {
      this.headingSlot = slot
      slot.addEventListener('slotchange', () => this.syncHeadingSlot())
    }
    const hasContent = slot
      .assignedNodes({ flatten: true })
      .some((node) => node.nodeType === 1 || (node.textContent?.trim() ?? '') !== '')
    heading.hidden = !hasContent
  }

  /** 双通道指纹：items 属性显式设置时数据驱动优先；否则子元素通道稳定序列化（避免每次 update 重建） */
  private computeFingerprint(): string {
    return this.hasAttribute('items') ? this.getAttr('items', '[]') : this.childFingerprint()
  }

  private childFingerprint(): string {
    return JSON.stringify(this.parseChildItems())
  }

  private syncModifiers(nav: HTMLElement): void {
    const direction = this.getAttr('direction', 'vertical')
    const variant = this.getAttr('variant', 'default')
    const size = normalizeSize(this.getAttr('size', 'medium'), THREE_SIZES, 'medium')
    nav.classList.toggle('horizontal', direction === 'horizontal')
    nav.classList.toggle('variant-underline', variant === 'underline')
    nav.classList.toggle('variant-lineless', variant === 'lineless')
    nav.classList.toggle('variant-block', variant === 'block')
    nav.classList.toggle('size-small', size === 'small')
    nav.classList.toggle('size-large', size === 'large')
    nav.classList.toggle('internal-scrollable', this.hasAttr('internal-scrollable'))
  }

  /** 受控 active（attribute 为唯一事实源）：外部设置/清除立即生效（清落点保持并停动画，立即接管） */
  private applyActive(): void {
    const active = this.getAttr('active', '')
    // 内部写入均先改 activeHref 再 setAttribute，值不等说明是外部改写/清除
    if (active !== this.activeHref) this.stopScroll()
    this.activeHref = active
    this.renderActive()
  }

  private attachSpy(): void {
    const root: Window | HTMLElement = this.resolveContainer().containerEl ?? window
    if (this.spyRoot !== root) {
      this.detachSpy()
      root.addEventListener('scroll', this.handleScroll, { passive: true })
      // 容器/视口宽度变化 → 高亮与墨水条可能过期（横向 ink 错位），resize 重算（rAF 节流）
      window.addEventListener('resize', this.handleResize, { passive: true })
      this.spyRoot = root
    }
    this.collectTargets()
  }

  private detachSpy(): void {
    if (this.spyRoot) {
      this.spyRoot.removeEventListener('scroll', this.handleScroll)
      this.spyRoot = null
    }
    window.removeEventListener('resize', this.handleResize)
    if (this.scrollComputeRafId) {
      cancelAnimationFrame(this.scrollComputeRafId)
      this.scrollComputeRafId = 0
    }
  }

  /** 滚动容器解析：property 元素引用 > scroll-container 选择器 > 视口 */
  private resolveContainer(): { containerEl: HTMLElement | null } {
    if (this._containerEl instanceof HTMLElement) return { containerEl: this._containerEl }
    const sel = this.getAttr('scroll-container', '').trim()
    if (!sel) return { containerEl: null }
    let el: HTMLElement | null = null
    try {
      el = document.querySelector(sel)
    } catch {
      el = null
    }
    if (!el) el = document.getElementById(sel.replace(/^#/, ''))
    return { containerEl: el as HTMLElement | null }
  }

  private collectTargets(): void {
    this.flatTargets = []
    for (const item of this.flatItems) {
      if (!item.href.startsWith('#')) continue
      const el = document.querySelector(item.href)
      if (el) this.flatTargets.push({ href: item.href, el })
    }
  }

  /** 滚动监听：rAF 节流——每帧最多计算一次（长文档高频滚动不重复同步计算） */
  private handleScroll = (): void => {
    // 程序化平滑滚动进行中：不抢占高亮（避免中途位置写回 active 触发 update 干扰动画）
    if (this.animating) return
    // 落点保持：仍在落点容差内保持目标高亮；用户滚离后交还正常 scroll-spy
    if (this.hold && Math.abs(this.currentScrollTop(this.hold.root) - this.hold.y) <= 2) return
    this.hold = null
    // 目标可能晚于挂载出现（动态渲染），滚动时补采一次
    if (this.flatTargets.length === 0) this.collectTargets()
    if (this.flatTargets.length === 0) return
    this.scheduleCompute()
  }

  /** 窗口/容器尺寸变化：布局改变后高亮与墨水条可能过期，重算（rAF 节流） */
  private handleResize = (): void => {
    this.scheduleCompute(true)
  }

  /** 统一计算入口：rAF 合并同帧多次触发；forceInk 时当前项不变也重定位墨水条 */
  private scheduleCompute(forceInk = false): void {
    if (this.scrollComputeRafId) return
    this.scrollComputeRafId = requestAnimationFrame(() => {
      this.scrollComputeRafId = 0
      this.computeAndApply(forceInk)
    })
  }

  private computeAndApply(forceInk: boolean): void {
    // 动画期间/落点保持期间拦截已排队的重算（resize 等仅刷新墨水条）
    if (this.animating || this.hold) {
      if (forceInk) this.positionInk()
      return
    }
    const next = this.computeCurrent()
    if (next !== this.activeHref) {
      this.setActive(next)
      return
    }
    if (forceInk) this.positionInk()
  }

  /** 共用高亮写入：先同步内部值再反射 active 属性（setAttribute 同步触发 update → applyActive →
   *  renderActive 完成 DOM/墨水条重绘），派发 oas-change */
  private setActive(href: string): void {
    const prev = this.activeHref
    this.activeHref = href
    this.setAttribute('active', href)
    this.emit('change', { href, prevHref: prev })
  }

  /** 当前高亮判定：最后一个顶越检测线（containerTop + offset + bounds）的章节；
   *  无目标过线时回退首项；get-current-anchor 可自定义策略 */
  private computeCurrent(): string {
    // 无目标（未挂载/目标缺失）时保持当前高亮，供 resize 等路径安全返回
    if (this.flatTargets.length === 0) return this.activeHref
    const offset = Number(this.getAttr('offset', '0')) || 0
    const bounds = Number(this.getAttr('bounds', '5')) || 0
    const { containerEl } = this.resolveContainer()
    const containerTop = containerEl ? containerEl.getBoundingClientRect().top : 0
    const line = containerTop + offset + bounds
    let current = ''
    for (const t of this.flatTargets) {
      if (t.el.getBoundingClientRect().top <= line) current = t.href
    }
    if (!current) current = this.flatTargets[0]!.href
    const custom = this.resolveGetCurrentAnchor()?.(current)
    if (typeof custom === 'string' && custom) current = custom
    return current
  }

  /** get-current-anchor 双通道：property 函数 > attribute 指定的全局函数名（HTML 场景） */
  private resolveGetCurrentAnchor(): ((activeHref: string) => string) | null {
    if (typeof this.getCurrentAnchor === 'function') return this.getCurrentAnchor
    const name = this.getAttr('get-current-anchor', '').trim()
    if (!name) return null
    const fn = (window as unknown as Record<string, unknown>)[name]
    return typeof fn === 'function' ? (fn as (activeHref: string) => string) : null
  }

  private handleLinkClick = (item: AnchorItem, e: MouseEvent): void => {
    // 用户点击事件独立派发（与滚动联动的 oas-change 分离），detail 带完整 item
    this.emit('click', { href: item.href, item })
    // item 级 target（如 _blank）：交给浏览器默认行为（新窗口等），不拦截、不滚动、不发 change
    if (item.target) return
    e.preventDefault()
    this.setActive(item.href)
    if (this.getAttr('hash', 'true') !== 'false') this.updateHash(item.href)
    this.scrollToTarget(item.href, item.targetOffset)
  }

  private updateHash(href: string): void {
    if (!href.startsWith('#')) return
    try {
      const url = new URL(window.location.href)
      url.hash = href.slice(1)
      if (this.hasAttr('replace')) window.history.replaceState(null, '', url.href)
      else window.history.pushState(null, '', url.href)
    } catch {
      // history/URL 不可用（如受限环境）时静默忽略
    }
  }

  /** 点击定位：目标内容顶 - 落点偏移（target-offset，item 级 targetOffset 优先，回退 offset） */
  private scrollToTarget(href: string, itemOffset?: number): void {
    if (!href.startsWith('#')) return
    // 新定位取代旧动画，并清掉落点保持
    this.stopScroll()
    const target = document.querySelector(href)
    if (!target) return
    const { containerEl } = this.resolveContainer()
    const root: Window | HTMLElement = containerEl ?? window
    const rect = target.getBoundingClientRect()
    const block = this.getAttr('block', 'start') as ScrollBlock
    const viewTop = containerEl?.getBoundingClientRect().top ?? 0
    const viewHeight = containerEl?.clientHeight ?? (window.innerHeight || document.documentElement.clientHeight || 0)
    const relTop = rect.top - viewTop
    const contentTop = relTop + this.currentScrollTop(root)
    const endY = contentTop - viewHeight + rect.height
    let y: number
    // block=nearest：最小滚动量语义——目标已完全可见则不滚动；
    // 目标在上方对齐顶部、在下方对齐底部（不套用落点偏移，偏移只属于 start）
    if (block === 'nearest') {
      if (relTop >= 0 && relTop + rect.height <= viewHeight) return
      y = relTop < 0 ? Math.max(0, contentTop) : endY
    } else if (block === 'center') y = contentTop - (viewHeight - rect.height) / 2
    else if (block === 'end') y = endY
    else {
      const targetOffset = this.getAttr('target-offset', '')
      const offset = itemOffset ?? (Number(targetOffset) || Number(this.getAttr('offset', '0')) || 0)
      // 未显式配置 target-offset / item 级偏移时，尊重目标 CSS scroll-margin-top（与原生锚点一致）
      const margin =
        itemOffset === undefined && !targetOffset ? parseFloat(getComputedStyle(target).scrollMarginTop) || 0 : 0
      y = contentTop - Math.max(offset, margin)
    }
    this.smoothScrollTo(root, y, href)
  }

  /**
   * 程序化定位（exposes scrollTo 语义）；滚动触发的高亮联动/事件由 scroll spy 自然接管。
   * 与宿主原生 Element.scrollTo 兼容：字符串按锚点 href 定位，数字/对象透传原生滚动。
   */
  public override scrollTo(x?: string | ScrollToOptions | number, y?: number): void {
    if (typeof x === 'string') this.scrollToTarget(x)
    else if (typeof x === 'number') window.scrollTo(x, y ?? 0)
    else if (x) window.scrollTo(x)
  }

  /** 用户滚轮/触摸主动打断：停动画、清落点保持、交还 scroll spy 立即按视口计算高亮 */
  private interruptScroll = (): void => {
    this.stopScroll()
    this.scheduleCompute()
  }

  /** 停止程序滚动动画、清落点保持并移除打断监听 */
  private stopScroll(): void {
    cancelAnimationFrame(this.scrollRafId)
    this.scrollRafId = 0
    for (const type of ['wheel', 'touchstart']) window.removeEventListener(type, this.interruptScroll)
    this.animating = false
    this.hold = null
  }

  private smoothScrollTo(root: Window | HTMLElement, y: number, href: string): void {
    const duration = Number(this.getAttr('duration', '300'))
    const startY = this.currentScrollTop(root)
    const distance = y - startY
    const smooth =
      this.getAttr('animation', 'true') !== 'false' &&
      duration > 0 &&
      !window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    // 到位收尾：停动画、按实际落点记录保持；非点击路径（如公共 scrollTo）补发一次高亮变更
    const finish = (): void => {
      this.stopScroll()
      this.hold = { root, y: this.currentScrollTop(root) }
      if (this.activeHref !== href) this.setActive(href)
    }
    if (!smooth || Math.abs(distance) < 1) {
      this.setScrollTop(root, y)
      finish()
      return
    }
    // 起点时刻以调用时为准（rAF 回调节点不可作基准：降频/仿真环境下时间戳可能不前进）
    const startTime = performance.now()
    const ease = (t: number): number => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2)
    this.animating = true
    for (const type of ['wheel', 'touchstart']) {
      window.addEventListener(type, this.interruptScroll, { passive: true })
    }
    const step = (now: number): void => {
      const p = Math.min(1, Math.max(0, (now - startTime) / duration))
      this.setScrollTop(root, Math.round(startY + distance * ease(p)))
      if (p < 1) this.scrollRafId = requestAnimationFrame(step)
      else finish()
    }
    this.scrollRafId = requestAnimationFrame(step)
  }

  private currentScrollTop(root: Window | HTMLElement): number {
    return root === window ? window.scrollY : (root as HTMLElement).scrollTop
  }

  private setScrollTop(root: Window | HTMLElement, y: number): void {
    // 显式 instant 绕开页面/容器 CSS scroll-behavior:smooth（避免与 rAF 逐帧插值互相重启）
    const el = root as HTMLElement
    const left = root === window ? window.scrollX : el.scrollLeft
    if (el.scrollTo) el.scrollTo({ top: y, left, behavior: 'instant' })
    else el.scrollTop = y
  }

  /** affix 吸附：sticky 定位 + affix-offset（容器/视口滚动皆适用） */
  private applyAffix(): void {
    if (this.hasAttr('affix')) {
      const offset = Number(this.getAttr('affix-offset', '0')) || 0
      this.style.position = 'sticky'
      this.style.top = `${offset}px`
      this.style.zIndex = 'var(--oas-z-sticky, 1020)'
    } else {
      this.style.position = ''
      this.style.top = ''
      this.style.zIndex = ''
    }
  }

  private renderActive(): void {
    const links = this.shadow.querySelectorAll('[part="link"]')
    for (const link of links) {
      const href = link.getAttribute('href')
      link.setAttribute('aria-current', String(href === this.activeHref))
    }
    this.positionInk()
  }

  /**
   * 建立墨水条尺寸自愈链路（幂等；断连清理后由下次「不可测」判定重建）。
   * 锚点栏挂在 hidden/0 尺寸容器时 offsetWidth/offsetHeight 量到 0，容器转可见且期间
   * 无 resize/scroll/active 变更则没有复测触发点 → 指示永久留空；此处交共享助手在
   * 宿主尺寸 0→非 0（或连接后一次性 rAF）时复测。收敛时复位句柄，便于再次武装。
   */
  private ensureInkMeasurer(): void {
    if (this.inkMeasurer) return
    let disposed = false
    const dispose = onMeasurable(this, () => this.positionInk(), {
      onSettle: () => {
        if (!disposed && this.inkMeasurer === dispose) this.inkMeasurer = null
      },
    })
    this.inkMeasurer = dispose
    this.onCleanup(() => {
      disposed = true
      dispose()
      if (this.inkMeasurer === dispose) this.inkMeasurer = null
    })
  }

  /** 墨水条定位：default 竖条贴左（top/height 随动）；underline 与横向模式为底部横条（left/width 随动）。
   *  零尺寸守卫：未布局（容器 hidden/0 尺寸）量到 0 不写入（保留上一次有效值），交自愈助手复测。
   *  @returns 本次是否已写入有效尺寸（供自愈助手判定收敛） */
  private positionInk(): boolean {
    const ink = this.shadow.querySelector<HTMLElement>('.ink')
    if (!ink) return false
    const variant = this.getAttr('variant', 'default')
    if (variant === 'lineless' || variant === 'block') {
      ink.style.display = 'none'
      return true
    }
    let active: HTMLElement | null = null
    for (const link of this.shadow.querySelectorAll<HTMLElement>('[part="link"]')) {
      if (link.getAttribute('href') === this.activeHref) {
        active = link
        break
      }
    }
    if (!active) {
      ink.style.display = 'none'
      return true
    }
    ink.style.display = ''
    const horizontal = this.getAttr('direction', 'vertical') === 'horizontal'
    const underline = variant === 'underline'
    const { offsetLeft, offsetTop, offsetWidth, offsetHeight } = active
    // 竖条只需高度；横条（underline/横向）需宽高皆可用
    const measurable = horizontal || underline ? offsetWidth > 0 && offsetHeight > 0 : offsetHeight > 0
    if (!measurable) {
      this.ensureInkMeasurer()
      return false
    }
    if (horizontal || underline) {
      ink.style.left = `${offsetLeft}px`
      ink.style.width = `${offsetWidth}px`
      ink.style.top = `${offsetTop + offsetHeight}px`
      ink.style.height = '2px'
    } else {
      ink.style.left = '0'
      ink.style.width = '2px'
      ink.style.top = `${offsetTop}px`
      ink.style.height = `${offsetHeight}px`
    }
    return true
  }

  private parseItems(): void {
    if (this.hasAttribute('items')) {
      try {
        const parsed = JSON.parse(this.getAttr('items', '[]'))
        this._items = Array.isArray(parsed) ? parsed.filter((i): i is AnchorItem => this.isValidItem(i)) : []
      } catch {
        this._items = []
      }
    } else {
      // 子元素通道：items 属性未显式设置时收敛子元素到同一 _items 模型
      this._items = this.parseChildItems()
    }
  }

  // ===== 子元素声明式通道 =====

  /** 子元素通道解析层：把 light DOM 的 `<oas-anchor-item>` 收敛为内部 items 模型（单一渲染路径） */
  private parseChildItems(): AnchorItem[] {
    return this.collectAnchorItems(this)
  }

  /** 递归收集容器内的锚点项载体（宿主 / 项元素通用）：直接子 oas-anchor-item 递归为 children。
   *  只认 OAS-ANCHOR-ITEM 标签——slot="heading" 等其它子节点（标题、装饰元素）天然不会
   *  被误收进锚点项模型，标题插槽与列表数据通道天然隔离 */
  private collectAnchorItems(container: Element): AnchorItem[] {
    const items: AnchorItem[] = []
    for (const child of Array.from(container.children)) {
      if (child.tagName !== 'OAS-ANCHOR-ITEM') continue
      const rawHref = child.getAttribute('href')
      if (rawHref !== null && rawHref !== '' && !isSafeUrl(rawHref)) continue
      items.push(this.childToItem(child))
    }
    return items
  }

  /** 单个子元素 → 内部 item（默认插槽文本为 title，属性对齐 AnchorItem 字段） */
  private childToItem(el: Element): AnchorItem {
    const item: AnchorItem = {
      href: safeUrl(el.getAttribute('href') ?? ''),
      title: this.childTitle(el),
    }
    const target = el.getAttribute('target')
    if (target) item.target = target
    const offset = el.getAttribute('target-offset')
    if (offset) {
      const n = Number.parseFloat(offset)
      if (Number.isFinite(n)) item.targetOffset = n
    }
    const nested = this.collectAnchorItems(el)
    if (nested.length > 0) item.children = nested
    return item
  }

  /** 默认插槽 title 文本：排除嵌套 oas-anchor-item 数据载体 */
  private childTitle(el: Element): string {
    let text = ''
    for (const node of el.childNodes) {
      if (node instanceof Element && node.tagName === 'OAS-ANCHOR-ITEM') continue
      text += node.textContent ?? ''
    }
    return text.trim()
  }

  /** 子元素通道观察器：只监听 light DOM 子元素；宿主自身的 active 等属性变化不在此列（走 attributeChanged 正常链路） */
  private ensureChildObserver(): void {
    if (this.childObserver) return
    const observer = new MutationObserver(() => {
      this.update()
    })
    observer.observe(this, {
      childList: true,
      subtree: true,
      attributes: true,
      characterData: true,
      attributeFilter: ['href', 'target', 'target-offset', 'slot'],
    })
    this.childObserver = observer
    this.onCleanup(() => {
      observer.disconnect()
      this.childObserver = null
    })
  }

  private isValidItem(i: unknown): i is AnchorItem {
    if (!i || typeof i !== 'object') return false
    const o = i as Record<string, unknown>
    if (typeof o.href !== 'string' || typeof o.title !== 'string') return false
    if (o.href !== '' && !isSafeUrl(o.href)) return false
    if (o.children !== undefined) {
      if (!Array.isArray(o.children) || !o.children.every((c) => this.isValidItem(c))) return false
    }
    return true
  }

  private rebuildList(): void {
    const list = this.shadow.querySelector<HTMLElement>('.list')
    if (!list) return
    list.innerHTML = ''
    this.flatItems = []
    for (const item of this._items) this.buildItem(list, item, 1)
  }

  private buildItem(container: HTMLElement, item: AnchorItem, level: number): void {
    const li = document.createElement('li')
    li.className = 'anchor-item'
    li.dataset.level = String(level)
    const a = document.createElement('a')
    a.setAttribute('part', 'link')
    a.href = item.href
    a.textContent = item.title
    a.setAttribute('aria-current', 'false')
    if (item.target) {
      a.target = item.target
      a.rel = 'noopener noreferrer'
    }
    // item 元数据落 data-*（水合接管时从快照节点恢复点击绑定与落点偏移）
    if (item.targetOffset !== undefined) a.dataset.targetOffset = String(item.targetOffset)
    a.addEventListener('click', (e: MouseEvent) => this.handleLinkClick(item, e))
    li.appendChild(a)
    this.flatItems.push(item)
    container.appendChild(li)
    if (item.children && item.children.length > 0) {
      const sub = document.createElement('ul')
      sub.className = 'anchor-children'
      li.appendChild(sub)
      for (const child of item.children) this.buildItem(sub, child, level + 1)
    }
  }

  /** 水合接管：遍历 SSR 快照中的既有列表节点，恢复 flatItems 并绑定点击（不重建 DOM） */
  private bindExistingList(): void {
    const list = this.shadow.querySelector<HTMLElement>('.list')
    if (!list) return
    this.flatItems = []
    const walk = (root: HTMLElement): void => {
      for (const li of Array.from(root.children)) {
        const liEl = li as HTMLElement
        const a = Array.from(liEl.children).find((c) => c.getAttribute('part') === 'link') as
          | HTMLAnchorElement
          | undefined
        if (!a) continue
        const item: AnchorItem = {
          href: a.getAttribute('href') ?? '',
          title: a.textContent ?? '',
        }
        const target = a.getAttribute('target')
        if (target) item.target = target
        const to = a.dataset.targetOffset
        if (to !== undefined) item.targetOffset = Number(to)
        a.addEventListener('click', (e: MouseEvent) => this.handleLinkClick(item, e))
        this.flatItems.push(item)
        const sub = Array.from(liEl.children).find((c) => (c as HTMLElement).classList.contains('anchor-children')) as
          | HTMLElement
          | undefined
        if (sub) walk(sub)
      }
    }
    walk(list)
  }
}
