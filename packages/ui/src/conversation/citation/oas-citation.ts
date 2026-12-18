import { isImeKeyEvent } from '@oas-ui/core/ime'
import { OASElement } from '@oas-ui/core/oas-element'
import { computePosition, getViewportRect } from '../../overlay/floating/index.js'
import { isRtl } from '../../shared/direction.js'
import { parseJsonArray } from '../../shared/json-array.js'
import { mountOverlayPortal, type OverlayPortalSession } from '../../shared/overlay-portal.js'
import { pushEscapeLayer } from '../../shared/overlay-stack.js'
import { registerOverlayLayer } from '../../shared/overlay-z.js'
import { safeUrl } from '../../shared/safe-url.js'
import { isSsrRuntime } from '../../shared/ssr-runtime.js'

export type CitationVariant = 'number' | 'label'

/** 单条出处数据（外置契约，由宿主注入） */
export interface CitationSource {
  title: string
  url?: string
  description?: string
  icon?: string
  domain?: string
}

export interface CitationClickDetail {
  number: number | string
  source: CitationSource
  sources: CitationSource[]
  originalEvent: Event | null
}

export interface CitationOpenChangeDetail {
  open: boolean
}

/** 悬停打开延迟（ms） */
const OPEN_DELAY = 150
/** 悬停关闭延迟（ms） */
const CLOSE_DELAY = 150
/** 跨 portal 宿主悬停桥时长（ms）：指针离开触发器后留给移入卡片的时间窗 */
const HOVER_BRIDGE_MS = 120
/** 卡片与触发器的间距（px） */
const GAP = 8
/** 视口夹取边距（px） */
const COLLISION_PADDING = 4

/** 受控常量图标（内置链接/文档图标，原始 svg，不涉及宿主数据） */
const LINK_ICON_SVG = `<svg class="icon-svg icon-svg-link" viewBox="0 0 16 16" width="16" height="16" fill="none" aria-hidden="true"><path d="M6.4 9.6a2.7 2.7 0 0 0 3.8 0l2.1-2.1a2.7 2.7 0 1 0-3.8-3.8L7.4 4.8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M9.6 6.4a2.7 2.7 0 0 0-3.8 0L3.7 8.5a2.7 2.7 0 0 0 3.8 3.8l1.1-1.1" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>`
const DOC_ICON_SVG = `<svg class="icon-svg icon-svg-doc" viewBox="0 0 16 16" width="16" height="16" fill="none" aria-hidden="true"><path d="M4 2.5h5l3 3v8H4z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M9 2.5v3h3" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M6 8.5h4M6 11h3" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>`

const STYLE = `
:host {
  display: inline-flex;
  align-items: center;
  /* 默认即 number 变体（上标数字角标）：省略 variant 或非法值同样呈上标样式 */
  vertical-align: super;
  font-size: var(--oas-citation-number-size);
  line-height: 0;
  font-family: inherit;
  /* 公开定制变量（宿主可在 :host / 祖先覆盖） */
  --oas-citation-color: var(--oas-color-primary-text);
  --oas-citation-bg: color-mix(in srgb, var(--oas-color-primary) 10%, transparent);
  --oas-citation-border: var(--oas-color-border);
  --oas-citation-radius: var(--oas-radius-full, 999px);
  --oas-citation-number-size: 0.75em;
  --oas-citation-label-max-width: 14em;
  --oas-citation-card-width: 320px;
}
:host([hidden]) {
  display: none !important;
}
/* label 变体：回到基线字号与行高（由 data-variant 归一值驱动，非法/空白值不误入） */
:host([data-variant="label"]) {
  vertical-align: baseline;
  font-size: inherit;
  line-height: normal;
}
.root {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  min-width: 0;
}
.trigger {
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: var(--oas-space-1);
  margin: 0;
  padding: 0 var(--oas-space-1);
  border: 1px solid transparent;
  border-radius: var(--oas-citation-radius);
  background: transparent;
  color: var(--oas-citation-color);
  font: inherit;
  line-height: 1.4;
  cursor: pointer;
  max-width: 100%;
  min-width: 0;
  transition:
    background-color var(--oas-transition-fast, 120ms) var(--oas-ease-out),
    border-color var(--oas-transition-fast, 120ms) var(--oas-ease-out);
}
.trigger:hover {
  background: var(--oas-color-bg-hover);
}
.trigger:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
.trigger:disabled {
  cursor: not-allowed;
}
/* number 角标：小号圆角胶囊 */
.number {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 1.45em;
  padding-inline: 0.3em;
  border: 1px solid var(--oas-citation-border);
  border-radius: var(--oas-citation-radius);
  background: var(--oas-citation-bg);
  color: var(--oas-citation-color);
  font-size: 1em;
  line-height: 1.5;
  font-variant-numeric: tabular-nums;
}
.icon,
.label {
  display: none;
}
:host([data-variant="label"]) .number {
  display: none;
}
:host([data-variant="label"]) .icon {
  display: inline-flex;
  align-items: center;
  flex: none;
  color: inherit;
  line-height: 1;
}
:host([data-variant="label"]) .label {
  display: inline-flex;
  align-items: center;
  min-width: 0;
  max-width: var(--oas-citation-label-max-width);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
:host([data-variant="label"]) .trigger {
  padding-inline: var(--oas-space-2);
  border-color: var(--oas-citation-border);
  background: var(--oas-color-bg);
  color: var(--oas-color-text-primary);
  font-size: var(--oas-font-size-sm);
  line-height: 1.6;
}
:host([disabled]) .trigger,
:host([disabled]) .trigger:hover {
  background: transparent;
  color: var(--oas-color-text-disabled);
  cursor: not-allowed;
}
:host([disabled]) .number {
  background: transparent;
  border-color: var(--oas-color-border);
  color: var(--oas-color-text-disabled);
}
:host([data-empty]) .trigger,
:host([data-empty]) .trigger:hover {
  background: transparent;
  color: var(--oas-color-text-secondary);
  cursor: not-allowed;
}
:host([data-empty]) .trigger {
  border-color: var(--oas-color-border);
  border-style: dashed;
}
:host([data-empty]) .number {
  background: transparent;
  border-color: var(--oas-color-border);
  border-style: dashed;
  color: var(--oas-color-text-secondary);
}
.icon-fallback {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.15em;
  height: 1.15em;
}
.icon-img {
  display: block;
  width: 1.15em;
  height: 1.15em;
  border-radius: var(--oas-radius-xs, 2px);
  object-fit: cover;
}
.icon-svg {
  display: block;
  width: 1.15em;
  height: 1.15em;
}
[hidden] {
  display: none !important;
}
.label-text {
  display: inline-block;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  vertical-align: bottom;
}
.label ::slotted(*) {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* 出处预览卡：fixed + portal（默认挂 body 级宿主） */
.card {
  position: fixed;
  z-index: calc(var(--oas-z-index-base, 0) + var(--oas-z-tooltip, 1080));
  box-sizing: border-box;
  width: var(--oas-citation-card-width);
  max-width: calc(100vw - 16px);
  /* 多出处/矮视口：卡片高度上限（CSS 兜底；JS position() 按实际可用空间动态写入 max-height） */
  max-height: calc(100vh - 16px);
  max-height: calc(100dvh - 16px);
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: var(--oas-space-3);
  border: 1px solid var(--oas-citation-border);
  border-radius: var(--oas-radius-md);
  background: var(--oas-color-bg-elevated);
  box-shadow: var(--oas-shadow-md);
  color: var(--oas-color-text-primary);
  font-size: var(--oas-font-size-sm);
  line-height: 1.5;
  pointer-events: auto;
  -webkit-backdrop-filter: var(--oas-glass-blur, none);
  backdrop-filter: var(--oas-glass-blur, none);
  animation: oas-citation-in 150ms var(--oas-ease-out);
}
.card[aria-hidden="true"] {
  display: none;
}
.card:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
@keyframes oas-citation-in {
  from {
    opacity: 0;
    transform: translateY(-4px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
.desc-slot {
  margin-block-end: var(--oas-space-2);
  color: var(--oas-color-text-secondary);
}
.desc-slot[hidden] {
  display: none;
}
.body-slot {
  margin-block-start: var(--oas-space-2);
  color: var(--oas-color-text-primary);
}
.body-slot[hidden] {
  display: none;
}
.sources {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--oas-space-2_5);
}
.sources:empty {
  display: none;
}
.source {
  display: flex;
  align-items: flex-start;
  gap: var(--oas-space-2);
  min-width: 0;
}
.source-icon {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.75em;
  height: 1.75em;
  border-radius: var(--oas-radius-sm);
  background: var(--oas-color-bg-hover);
  color: var(--oas-color-text-secondary);
  overflow: hidden;
}
.source-icon img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.source-icon svg {
  display: block;
  width: 1em;
  height: 1em;
}
.source-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--oas-space-1);
}
.source-title {
  display: block;
  font-weight: 600;
  color: var(--oas-color-text-primary);
  overflow-wrap: anywhere;
}
.source-link {
  color: var(--oas-color-primary-text);
  text-decoration: none;
  border-radius: var(--oas-radius-xs, 2px);
}
.source-link:hover {
  text-decoration: underline;
}
.source-link:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
.source-text {
  color: var(--oas-color-text-primary);
}
.source-domain {
  color: var(--oas-color-text-secondary);
  font-size: var(--oas-font-size-xs);
  overflow-wrap: anywhere;
}
.source-desc {
  margin: 0;
  color: var(--oas-color-text-secondary);
  font-size: var(--oas-font-size-xs);
  overflow-wrap: anywhere;
}
@media (prefers-reduced-motion: reduce) {
  .card {
    animation: none;
  }
  .trigger {
    transition: none;
  }
}
@media (forced-colors: active) {
  .trigger,
  .card,
  .number,
  .source-icon {
    border: 1px solid;
  }
  .number,
  .source-icon {
    outline: 1px solid;
  }
  /* 高对比下 box-shadow 焦点环被 UA 清空：改实线 outline 保焦点可见（WCAG 2.4.7） */
  .trigger:focus-visible,
  .source-link:focus-visible,
  .card:focus-visible {
    outline: 1px solid CanvasText;
    outline-offset: 1px;
    box-shadow: none;
  }
}
`

/** 规范化单条出处：title 必填，其余字段仅接受非空字符串 */
function normalizeSource(raw: unknown): CitationSource | null {
  if (typeof raw !== 'object' || raw === null) return null
  const record = raw as Record<string, unknown>
  const title = typeof record.title === 'string' ? record.title.trim() : ''
  if (!title) return null
  const out: CitationSource = { title }
  for (const key of ['url', 'description', 'icon', 'domain'] as const) {
    const value = record[key]
    if (typeof value === 'string' && value.trim() !== '') out[key] = value.trim()
  }
  return out
}

function normalizeSources(raw: unknown): CitationSource[] {
  const out: CitationSource[] = []
  for (const item of parseJsonArray<unknown>(raw)) {
    const normalized = normalizeSource(item)
    if (normalized) out.push(normalized)
  }
  return out
}

/** 跨 shadow 深层包含判定：沿 parentNode + ShadowRoot.host 上溯（同 overlay-portal 的 containsDeep） */
function containsDeep(root: Node | null | undefined, node: Node | null | undefined): boolean {
  if (!root || !node) return false
  let n: Node | null = node
  while (n) {
    if (n === root) return true
    if (n instanceof ShadowRoot) {
      n = n.host
      continue
    }
    n = n.parentNode
  }
  return false
}

/**
 * oas-citation —— 行内引用标注（AI 回答 / 技术文章出处标注与预览卡）。
 *
 * 属性：
 * - `variant`：`number`（默认，上标数字角标）| `label`（来源图标 + 标题紧凑胶囊）
 * - `number`：显示序号（number | string）；缺省按 `sources` 数量兜底（空态显示占位符）
 * - `source`：单来源（property / JSON attribute，`{ title, url?, description?, icon?, domain? }`）
 * - `sources`：多来源数组（property / JSON attribute）；非空时优先于 `source`
 * - `open`：受控/非受控双模（预览卡开合）；宿主直接写属性静默吸收不回派
 * - `portal`：`on`（默认）| `off`——与全库浮层契约一致；`append-to` 显式目标优先
 * - `disabled`：禁用触发（不可点、aria-disabled、不打开）
 *
 * 事件：`oas-click`（detail: { number, source, sources, originalEvent }）、
 * `oas-open-change`（detail: { open }，仅内部交互开合派发）
 *
 * 插槽：`icon`、`title`（触发器）、`description`、默认（预览卡自定义内容）
 *
 * 部件：`host` / `trigger` / `number` / `icon` / `label` / `card` / `source` / `source-title` / `source-link`
 */
export class OASCitation extends OASElement {
  static override get observedAttributes(): string[] {
    return ['variant', 'number', 'source', 'sources', 'open', 'portal', 'append-to', 'disabled']
  }

  private triggerEl: HTMLButtonElement | null = null
  private card: HTMLElement | null = null
  private numberEl: HTMLElement | null = null
  private labelTextEl: HTMLElement | null = null
  private iconImg: HTMLImageElement | null = null
  private iconSvgLink: Element | null = null
  private iconSvgDoc: Element | null = null
  private sourcesEl: HTMLElement | null = null
  private descWrap: HTMLElement | null = null
  private bodyWrap: HTMLElement | null = null
  private descSlot: HTMLSlotElement | null = null
  private bodySlot: HTMLSlotElement | null = null

  /** 已渲染的出处数据指纹（变化才重建卡片列表） */
  private sourcesKey = ''
  /** 首个来源（图标降级刷新用） */
  private firstSource: CitationSource | null = null
  /** 当前生效的图标地址与失败标记 */
  private currentIconUrl = ''
  private iconFailed = false

  /** 上次 open 状态（null = 未初始化，首帧不派发 oas-open-change） */
  private prevOpen: boolean | null = null
  /** 内部写 open 属性期间置位（attributeChangedCallback 不标记宿主来源） */
  private internalOpenWrite = false
  /** 本次 open 变化来自宿主直接写属性（静默吸收，不回派） */
  private openFromHost = false
  /** update 执行中：跳过属性回调的嵌套 update（外层继续同步最新属性） */
  private updating = false

  private showTimer: ReturnType<typeof setTimeout> | null = null
  private hideTimer: ReturnType<typeof setTimeout> | null = null
  /** 指针按下触发的焦点不打开预览（避免真实点击先开后关） */
  private pointerDownOnTrigger = false
  /** 卡片内指针按下标记（点击卡内不可聚焦文字导致的焦点落空不误关） */
  private cardPointerDown = false
  private lastCardPointerAt = 0
  /** Esc 关闭回焦触发器期间抑制 focus 重新打开 */
  private suppressFocusOpen = false

  /** 共享 portal 会话（STYLE 注入 + 变量转发 + 主题联动 + slot 桥接） */
  private portalSession: OverlayPortalSession | null = null
  private portalExplicitTarget: HTMLElement | null = null
  private portalSyncing = false
  private slotBridgeObserver: MutationObserver | null = null
  private releaseOverlayLayer: (() => void) | null = null

  /** title 插槽分配节点文本观察器（纯文本动态更新刷新可访问名） */
  private titleObserver: MutationObserver | null = null

  /** 共享 Esc 层释放句柄 */
  private releaseEscape: (() => void) | null = null
  /** 外点 pointerdown 监听是否已挂 */
  private outsideBound = false
  /** 滚动/缩放重定位监听是否在跑 */
  private scrollWatchOn = false
  private scrollRaf = 0

  /** 单来源（property 通道，读取规范化属性值） */
  get source(): CitationSource | null {
    const raw = this.getAttr('source', '').trim()
    if (!raw) return null
    try {
      return normalizeSource(JSON.parse(raw))
    } catch {
      return null
    }
  }

  set source(value: CitationSource | null | undefined) {
    if (value === null || value === undefined) {
      this.removeAttribute('source')
      return
    }
    try {
      const json = JSON.stringify(value)
      // JSON.stringify 对含 toJSON 返回 undefined 的值返回 undefined：不得写成字符串 "undefined"
      if (typeof json === 'string') this.setAttribute('source', json)
    } catch {
      // 无法序列化时忽略：保持原值，不打断宿主
    }
  }

  /** 多来源（property 通道，读取规范化属性值） */
  get sources(): CitationSource[] {
    return normalizeSources(this.getAttr('sources', ''))
  }

  set sources(value: CitationSource[] | null | undefined) {
    if (value === null || value === undefined) {
      this.removeAttribute('sources')
      return
    }
    try {
      const json = JSON.stringify(Array.isArray(value) ? value : [])
      if (typeof json === 'string') this.setAttribute('sources', json)
    } catch {
      // 同上
    }
  }

  /** 显式显示序号（number | string）；未设置返回 null（显示按来源数量兜底） */
  get number(): number | string | null {
    const raw = this.getAttr('number', '').trim()
    if (raw === '') return null
    const numeric = Number(raw)
    return Number.isFinite(numeric) && String(numeric) === raw ? numeric : raw
  }

  set number(value: number | string | null | undefined) {
    if (value === null || value === undefined || value === '') {
      this.removeAttribute('number')
      return
    }
    this.setAttribute('number', String(value))
  }

  /** 预览卡开合（受控/非受控双模；property 写入视同宿主写属性，静默吸收） */
  get open(): boolean {
    return this.hasAttribute('open')
  }

  set open(value: boolean) {
    if (value) this.setAttribute('open', '')
    else this.removeAttribute('open')
  }

  /** 纯函数：SSR 快照与客户端渲染共用同一份模板，保证两路径结构严格一致 */
  private template(): string {
    return `
      <style>${STYLE}</style>
      <span class="root" part="host">
        <button class="trigger" part="trigger" type="button" aria-haspopup="dialog" aria-expanded="false">
          <span class="number" part="number" aria-hidden="true"></span>
          <span class="icon" part="icon" aria-hidden="true">
            <slot name="icon">
              <span class="icon-fallback">
                <img class="icon-img" alt="" decoding="async" hidden />
                ${LINK_ICON_SVG}
                ${DOC_ICON_SVG}
              </span>
            </slot>
          </span>
          <span class="label" part="label">
            <slot name="title"><span class="label-text"></span></slot>
          </span>
        </button>
      </span>
      <div class="card" part="card" role="dialog" aria-hidden="true" tabindex="-1">
        <div class="desc-slot" hidden><slot name="description"></slot></div>
        <ul class="sources"></ul>
        <div class="body-slot" hidden><slot></slot></div>
      </div>
    `
  }

  protected override render(): void {
    this.shadow.innerHTML = this.template()
    this.bind()
    this.update()
  }

  /** 真水合：校验 SSR 快照关键结构后直接接管，跳过 shadow 重建 */
  protected override hydrate(): boolean {
    if (
      !this.shadow.querySelector('[part="trigger"]') ||
      !this.shadow.querySelector('[part="card"]') ||
      !this.shadow.querySelector('.sources') ||
      !this.shadow.querySelector('[part="number"]') ||
      !this.shadow.querySelector('.label-text')
    ) {
      return false
    }
    this.bind()
    return true
  }

  protected override onReconnect(): void {
    // 断连清理已摘除全局监听与清理回调；重连重新登记并恢复交互（shadow 节点保留）
    this.bind()
  }

  override disconnectedCallback(): void {
    this.teardownSession()
    super.disconnectedCallback()
  }

  override attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null): void {
    if (name === 'open' && oldValue !== newValue && this.hasRendered && !this.internalOpenWrite) {
      this.openFromHost = true
    }
    if (this.updating) return
    super.attributeChangedCallback(name, oldValue, newValue)
  }

  /** 内部 open 属性写入：置位 internalOpenWrite，attributeChangedCallback 不标记宿主来源 */
  private writeOpenAttr(open: boolean): void {
    this.internalOpenWrite = true
    try {
      if (open) this.setAttribute('open', '')
      else this.removeAttribute('open')
    } finally {
      this.internalOpenWrite = false
    }
  }

  private bind(): void {
    this.triggerEl = this.shadow.querySelector<HTMLButtonElement>('[part="trigger"]')
    this.card = this.shadow.querySelector<HTMLElement>('[part="card"]')
    this.numberEl = this.shadow.querySelector<HTMLElement>('[part="number"]')
    this.labelTextEl = this.shadow.querySelector<HTMLElement>('.label-text')
    this.iconImg = this.shadow.querySelector<HTMLImageElement>('.icon-img')
    this.iconSvgLink = this.shadow.querySelector<Element>('.icon-svg-link')
    this.iconSvgDoc = this.shadow.querySelector<Element>('.icon-svg-doc')
    this.sourcesEl = this.shadow.querySelector<HTMLElement>('.sources')
    this.descWrap = this.shadow.querySelector<HTMLElement>('.desc-slot')
    this.bodyWrap = this.shadow.querySelector<HTMLElement>('.body-slot')
    this.descSlot = this.shadow.querySelector<HTMLSlotElement>('slot[name="description"]')
    this.bodySlot = this.shadow.querySelector<HTMLSlotElement>('slot:not([name])')

    const trigger = this.triggerEl
    if (trigger) {
      trigger.addEventListener('click', this.onTriggerClick)
      trigger.addEventListener('mouseenter', this.onTriggerEnter)
      trigger.addEventListener('mouseleave', this.onTriggerLeave)
      trigger.addEventListener('focus', this.onTriggerFocus)
      trigger.addEventListener('focusout', this.onTriggerFocusOut)
      trigger.addEventListener('pointerdown', this.onTriggerPointerDown)
      trigger.addEventListener('keydown', this.onTriggerKeyDown)
    }
    const card = this.card
    if (card) {
      card.addEventListener('mouseenter', this.onCardEnter)
      card.addEventListener('mouseleave', this.onCardLeave)
      card.addEventListener('focusout', this.onCardFocusOut)
      card.addEventListener('pointerdown', this.onCardPointerDown)
    }
    this.iconImg?.addEventListener('error', this.onTriggerIconError)
    for (const slot of this.shadow.querySelectorAll('slot')) {
      slot.addEventListener('slotchange', this.onSlotChange)
    }
    this.observeTitleSlot()
    this.onCleanup(() => this.teardownSession())
  }

  /** 观察 title 插槽已分配节点：纯文本 characterData 变化不派发 slotchange，需轻量观察刷新可访问名 */
  private observeTitleSlot(): void {
    this.titleObserver?.disconnect()
    if (typeof MutationObserver !== 'function') return
    const slot = this.shadow.querySelector<HTMLSlotElement>('slot[name="title"]')
    if (!slot) return
    const nodes = slot.assignedNodes()
    if (nodes.length === 0) return
    if (!this.titleObserver) {
      this.titleObserver = new MutationObserver(() => {
        this.refreshTriggerAccessibleName()
      })
    }
    for (const node of nodes) {
      try {
        this.titleObserver.observe(node, { childList: true, subtree: true, characterData: true })
      } catch {
        // 非 Node 目标/环境不支持时静默忽略
      }
    }
  }

  /** 断连/重绑兜底销毁：会话、全局监听、计时器、Esc 层全部回收（幂等） */
  private teardownSession(): void {
    if (this.showTimer) {
      clearTimeout(this.showTimer)
      this.showTimer = null
    }
    if (this.hideTimer) {
      clearTimeout(this.hideTimer)
      this.hideTimer = null
    }
    this.releaseEscape?.()
    this.releaseEscape = null
    this.syncOutside(false)
    this.stopScrollWatch()
    this.destroyPortal()
    this.titleObserver?.disconnect()
    this.titleObserver = null
    this.pointerDownOnTrigger = false
  }

  /** 生效出处列表：`sources` 非空优先，否则回退单 `source` */
  private currentSources(): CitationSource[] {
    const list = this.sources
    if (list.length > 0) return list
    const single = this.source
    return single ? [single] : []
  }

  /** 生效序号：显式 `number` 优先，缺省按来源数量兜底 */
  private effectiveNumber(sources: CitationSource[]): number | string {
    const explicit = this.number
    if (explicit !== null && explicit !== '') return explicit
    return sources.length
  }

  private isCoarsePointer(): boolean {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
    try {
      return window.matchMedia('(pointer: coarse)').matches
    } catch {
      return false
    }
  }

  /** 归一 variant：仅精确 label 走胶囊形态；缺省/非法/空白值一律回落 number */
  private normalizedVariant(): CitationVariant {
    return this.getAttr('variant', 'number').trim() === 'label' ? 'label' : 'number'
  }

  /** label 变体下 title 插槽的可见文本（Label in Name：可访问名跟随可见标题） */
  private slotTitleText(): string {
    const slot = this.shadow.querySelector<HTMLSlotElement>('slot[name="title"]')
    if (!slot) return ''
    return slot
      .assignedNodes()
      .map((node) => (node.textContent ?? '').trim())
      .filter((text) => text !== '')
      .join(' ')
      .trim()
  }

  /** 刷新触发器可访问名：label 变体优先 title 插槽可见文本，空则回退数据首条标题 */
  private refreshTriggerAccessibleName(): void {
    const trigger = this.triggerEl
    if (!trigger) return
    const sources = this.currentSources()
    const hasSources = sources.length > 0
    const first = sources[0] ?? null
    const numberValue = this.effectiveNumber(sources)
    const slotted = this.normalizedVariant() === 'label' ? this.slotTitleText() : ''
    const title = slotted || (first?.title ?? '')
    const label = hasSources
      ? sources.length > 1
        ? this.t('citation.triggerMulti', {
            number: String(numberValue),
            title,
            count: sources.length,
          })
        : this.t('citation.trigger', { number: String(numberValue), title })
      : this.t('citation.empty')
    trigger.setAttribute('aria-label', label)
  }

  // —— 更新 ——

  protected override update(): void {
    if (!this.triggerEl || !this.card) return
    this.updating = true
    let openTransition: boolean | null = null
    try {
      const sources = this.currentSources()
      const hasSources = sources.length > 0
      const disabled = this.hasAttr('disabled')
      // 禁用/空态下宿主残余的 open 静默收起（不回派 open-change）
      if ((disabled || !hasSources) && this.hasAttr('open')) this.removeAttribute('open')
      const open = this.hasAttr('open') && hasSources && !disabled
      const numberValue = this.effectiveNumber(sources)
      const variant = this.normalizedVariant()
      // 样式按归一变体驱动（缺省/非法值归一为 number，data-variant 同步给 CSS 消费）
      if (this.dataset.variant !== variant) this.dataset.variant = variant

      this.syncTrigger(sources, hasSources, disabled, numberValue)
      this.syncCard(sources, hasSources, numberValue)
      this.syncSlotWrappers()

      const trigger = this.triggerEl
      const triggerDisabled = disabled || !hasSources
      trigger.disabled = triggerDisabled
      // ui-spec §2.3：仅禁用态设 aria-disabled="true"，启用态移除（原生 button 无需 aria-disabled="false"）
      if (triggerDisabled) trigger.setAttribute('aria-disabled', 'true')
      else trigger.removeAttribute('aria-disabled')
      trigger.setAttribute('aria-expanded', String(open))
      this.toggleAttribute('data-empty', !hasSources)
      this.card.setAttribute('aria-hidden', String(!open))

      if (this.prevOpen !== null && this.prevOpen !== open) {
        if (!this.openFromHost) openTransition = open
      }
      this.openFromHost = false
      this.prevOpen = open

      if (open) {
        this.syncPortal()
        this.position()
        this.syncEscape(true)
        this.syncOutside(true)
        this.syncScrollWatch(true)
      } else {
        this.destroyPortal()
        this.syncEscape(false)
        this.syncOutside(false)
        this.syncScrollWatch(false)
        this.cancelPending()
      }
    } finally {
      this.updating = false
    }
    if (openTransition !== null) this.emit('open-change', { open: openTransition })
  }

  private syncTrigger(
    sources: CitationSource[],
    hasSources: boolean,
    disabled: boolean,
    numberValue: number | string,
  ): void {
    const trigger = this.triggerEl!
    const first = sources[0] ?? null
    this.firstSource = first
    if (this.numberEl) this.numberEl.textContent = hasSources ? String(numberValue) : '?'
    if (this.labelTextEl) this.labelTextEl.textContent = hasSources ? (first?.title ?? '') : this.t('citation.empty')

    const iconUrl = first ? safeUrl(first.icon) : ''
    if (iconUrl !== this.currentIconUrl) {
      this.currentIconUrl = iconUrl
      this.iconFailed = false
      if (this.iconImg) {
        if (iconUrl) this.iconImg.setAttribute('src', iconUrl)
        else this.iconImg.removeAttribute('src')
      }
    }
    this.refreshIconDisplay()
    this.refreshTriggerAccessibleName()
    trigger.setAttribute('aria-expanded', String(this.hasAttr('open') && !disabled && hasSources))
  }

  /** 刷新触发器图标显隐：img 优先（加载失败回退），无图按是否有安全 URL 选链接/文档图标 */
  private refreshIconDisplay(): void {
    const first = this.firstSource
    const iconUrl = first ? safeUrl(first.icon) : ''
    const linkUrl = first ? safeUrl(first.url) : ''
    const showImg = iconUrl !== '' && !this.iconFailed && iconUrl === this.currentIconUrl
    this.setHidden(this.iconImg, !showImg)
    this.setHidden(this.iconSvgLink, showImg || linkUrl === '')
    this.setHidden(this.iconSvgDoc, showImg || linkUrl !== '')
  }

  private setHidden(el: Element | null, hidden: boolean): void {
    if (!el) return
    if (hidden) el.setAttribute('hidden', '')
    else el.removeAttribute('hidden')
  }

  private syncCard(sources: CitationSource[], hasSources: boolean, numberValue: number | string): void {
    const card = this.card!
    const first = sources[0] ?? null
    const cardLabel = hasSources
      ? sources.length > 1
        ? this.t('citation.cardLabelMulti', {
            title: first!.title,
            count: sources.length,
          })
        : this.t('citation.cardLabel', { title: first!.title })
      : this.t('citation.empty')
    card.setAttribute('aria-label', cardLabel)
    void numberValue
    this.syncSourceList(sources)
  }

  private syncSourceList(sources: CitationSource[]): void {
    const ul = this.sourcesEl
    if (!ul) return
    const key = JSON.stringify(sources)
    if (key === this.sourcesKey && ul.childElementCount === sources.length) return
    this.sourcesKey = key
    ul.textContent = ''
    for (const source of sources) ul.appendChild(this.buildSourceItem(source))
  }

  private buildSourceItem(source: CitationSource): HTMLElement {
    const li = document.createElement('li')
    li.className = 'source'
    li.setAttribute('part', 'source')

    const iconWrap = document.createElement('span')
    iconWrap.className = 'source-icon'
    iconWrap.setAttribute('aria-hidden', 'true')
    iconWrap.appendChild(this.buildSourceIcon(source))
    li.appendChild(iconWrap)

    const main = document.createElement('div')
    main.className = 'source-main'

    const titleWrap = document.createElement('div')
    titleWrap.className = 'source-title'
    titleWrap.setAttribute('part', 'source-title')
    const href = safeUrl(source.url)
    if (href) {
      const link = document.createElement('a')
      link.className = 'source-link'
      link.setAttribute('part', 'source-link')
      link.setAttribute('href', href)
      link.setAttribute('target', '_blank')
      link.setAttribute('rel', 'noopener noreferrer')
      link.textContent = source.title
      titleWrap.appendChild(link)
    } else {
      const text = document.createElement('span')
      text.className = 'source-text'
      text.textContent = source.title
      titleWrap.appendChild(text)
    }
    main.appendChild(titleWrap)

    const domain = this.resolveDomain(source)
    if (domain) {
      const domainEl = document.createElement('span')
      domainEl.className = 'source-domain'
      domainEl.textContent = domain
      main.appendChild(domainEl)
    }
    if (source.description) {
      const desc = document.createElement('p')
      desc.className = 'source-desc'
      desc.textContent = source.description
      main.appendChild(desc)
    }
    li.appendChild(main)
    return li
  }

  private buildSourceIcon(source: CitationSource): HTMLElement {
    const url = safeUrl(source.icon)
    const hasLink = safeUrl(source.url) !== ''
    const fallback = (): HTMLElement => {
      const wrap = document.createElement('span')
      wrap.innerHTML = hasLink ? LINK_ICON_SVG : DOC_ICON_SVG
      return wrap
    }
    if (!url) return fallback()
    const img = document.createElement('img')
    img.alt = ''
    img.decoding = 'async'
    img.setAttribute('src', url)
    img.addEventListener('error', () => {
      if (img.parentNode) img.replaceWith(fallback())
    })
    return img
  }

  private resolveDomain(source: CitationSource): string {
    const explicit = source.domain?.trim()
    if (explicit) return explicit
    const url = safeUrl(source.url)
    if (!url) return ''
    try {
      const parsed = new URL(url)
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return parsed.hostname
    } catch {
      // 相对地址等无法解析：不展示域名
    }
    return ''
  }

  private slotHasContent(slot: HTMLSlotElement | null): boolean {
    if (!slot) return false
    return slot.assignedNodes().some((node) => {
      if (node.nodeType === Node.ELEMENT_NODE) return true
      if (node.nodeType === Node.TEXT_NODE) return (node.textContent ?? '').trim() !== ''
      return false
    })
  }

  private syncSlotWrappers(): void {
    this.setHidden(this.descWrap, !this.slotHasContent(this.descSlot))
    this.setHidden(this.bodyWrap, !this.slotHasContent(this.bodySlot))
  }

  // —— 交互 ——

  private cancelPending(): void {
    if (this.showTimer) {
      clearTimeout(this.showTimer)
      this.showTimer = null
    }
    if (this.hideTimer) {
      clearTimeout(this.hideTimer)
      this.hideTimer = null
    }
  }

  private scheduleHide(ms: number): void {
    if (this.hideTimer) clearTimeout(this.hideTimer)
    this.hideTimer = setTimeout(() => {
      this.hideTimer = null
      if (this.hasAttr('open')) this.writeOpenAttr(false)
    }, ms)
  }

  private onTriggerPointerDown = (): void => {
    this.pointerDownOnTrigger = true
  }

  private onTriggerFocus = (): void => {
    const fromPointer = this.pointerDownOnTrigger
    this.pointerDownOnTrigger = false
    if (fromPointer || this.suppressFocusOpen) return
    if (this.isCoarsePointer()) return
    if (this.hasAttr('disabled') || this.hasAttribute('data-empty')) return
    if (this.hasAttr('open')) return
    this.cancelPending()
    this.writeOpenAttr(true)
  }

  private onTriggerEnter = (): void => {
    if (this.isCoarsePointer()) return
    if (this.hasAttr('disabled') || this.hasAttribute('data-empty')) {
      this.cancelPending()
      return
    }
    this.cancelPending()
    if (this.hasAttr('open')) return
    if (this.showTimer) return
    this.showTimer = setTimeout(() => {
      this.showTimer = null
      if (this.hasAttr('disabled') || this.hasAttribute('data-empty') || this.hasAttr('open')) return
      this.writeOpenAttr(true)
    }, OPEN_DELAY)
  }

  private onTriggerLeave = (): void => {
    this.pointerDownOnTrigger = false
    if (this.isCoarsePointer()) return
    if (this.showTimer) {
      clearTimeout(this.showTimer)
      this.showTimer = null
    }
    if (this.hasAttr('open')) {
      // 跨 portal 宿主时用 120ms 悬停桥：留给指针从触发器移入卡片的时间窗
      this.scheduleHide(this.portalSession ? HOVER_BRIDGE_MS : CLOSE_DELAY)
    }
  }

  private onCardEnter = (): void => {
    if (this.isCoarsePointer()) return
    if (this.hideTimer) {
      clearTimeout(this.hideTimer)
      this.hideTimer = null
    }
    if (this.showTimer) {
      clearTimeout(this.showTimer)
      this.showTimer = null
    }
  }

  private onCardLeave = (): void => {
    if (this.isCoarsePointer()) return
    if (this.showTimer) {
      clearTimeout(this.showTimer)
      this.showTimer = null
    }
    if (this.hasAttr('open')) this.scheduleHide(CLOSE_DELAY)
  }

  private onTriggerClick = (e: MouseEvent): void => {
    this.pointerDownOnTrigger = false
    if (this.hasAttr('disabled')) return
    const sources = this.currentSources()
    if (sources.length === 0) return
    const first = sources[0]!
    this.cancelPending()
    const before = this.hasAttr('open')
    this.emit('click', {
      number: this.effectiveNumber(sources),
      source: { ...first },
      sources: sources.map((source) => ({ ...source })),
      originalEvent: e,
    } satisfies CitationClickDetail)
    // 宿主在 oas-click 内改写 open 时不覆盖宿主意图；仅宿主未改动时按内部交互取反
    if (this.hasAttr('open') === before) this.writeOpenAttr(!before)
  }

  /** 展开态显式入卡：触发键入卡聚焦首个来源链接（无链接聚焦 tabindex=-1 卡片），保留预览不抢焦 */
  private onTriggerKeyDown = (e: KeyboardEvent): void => {
    if (e.defaultPrevented || isImeKeyEvent(e)) return
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (!this.hasAttr('open')) return
    if (e.key !== 'ArrowDown' && e.key !== 'Enter' && e.key !== ' ') return
    if (!this.card) return
    const link = this.card.querySelector<HTMLElement>('a[part="source-link"]')
    const target = link ?? this.card
    e.preventDefault()
    target.focus()
  }

  private isNodeInCardOrTrigger(target: EventTarget | null): boolean {
    if (!(target instanceof Node)) return false
    if (target === this || this.contains(target)) return true
    if (this.shadow.contains(target) || containsDeep(this, target)) return true
    if (this.card && (this.card.contains(target) || containsDeep(this.card, target))) return true
    const host = this.portalSession?.host
    if (
      host &&
      (host === target || host.contains(target) || !!host.shadowRoot?.contains(target) || containsDeep(host, target))
    ) {
      return true
    }
    return false
  }

  private onCardPointerDown = (e: PointerEvent): void => {
    this.cardPointerDown = true
    // 触屏/笔的焦点变化可能发生在 pointerup（兼容鼠标事件）之后：保留短时间窗兜底；
    // 鼠标事件中焦点变化先于 pointerup，靠 cardPointerDown 标记即可，pointerup 即清（不误抑制后续 Tab）
    this.lastCardPointerAt = e.pointerType === 'touch' || e.pointerType === 'pen' ? Date.now() : 0
  }

  private onAnyPointerUp = (): void => {
    this.cardPointerDown = false
  }

  /**
   * 焦点离开判定：relatedTarget 指向组件内（卡内链接 / 触发器 / portal 宿主）保持打开；
   * 指向明确的外部控件立即收起；relatedTarget 为空或根节点（点击卡内不可聚焦文字/空白区、
   * 或 Tab 落到浏览器 chrome）时延迟一微任务，按真实深焦点 + 卡内指针标记判定——
   * 点击卡内文字可选中/复制不误关，真正焦点离开组件（含之后 Tab 移出）仍收起。
   */
  private handleFocusOut(e: FocusEvent): void {
    if (this.suppressFocusOpen || !this.hasAttr('open')) return
    // 触屏统一走 tap 切换 / 外点 / Esc 关闭，焦点变化不关闭
    if (this.isCoarsePointer()) return
    const rt = e.relatedTarget
    if (this.isNodeInCardOrTrigger(rt)) return
    const root = typeof document !== 'undefined' ? document.documentElement : null
    const fellToRoot = rt === null || rt === document.body || rt === root
    if (!fellToRoot) {
      this.writeOpenAttr(false)
      return
    }
    // 卡内指针交互（含刚触发的 pointerdown）导致的焦点暂时落空：不误关
    if (this.cardPointerDown || (this.lastCardPointerAt > 0 && Date.now() - this.lastCardPointerAt < 400)) return
    queueMicrotask(() => {
      if (!this.isConnected || !this.hasAttr('open')) return
      if (this.isFocusInComponent()) return
      this.writeOpenAttr(false)
    })
  }

  private onTriggerFocusOut = (e: FocusEvent): void => {
    this.handleFocusOut(e)
  }

  private onCardFocusOut = (e: FocusEvent): void => {
    this.handleFocusOut(e)
  }

  private onHostFocusOut = (e: FocusEvent): void => {
    this.handleFocusOut(e)
  }

  /** 键盘焦点进入组件之外的控件（含点击卡内文字后焦点落空再 Tab 移出）即收起 */
  private onDocFocusIn = (e: FocusEvent): void => {
    if (!this.hasAttr('open') || this.suppressFocusOpen) return
    const root = typeof document !== 'undefined' ? document.documentElement : null
    const target = e.target
    if (target === document.body || target === root) return
    if (target instanceof Node && this.isNodeInCardOrTrigger(target)) return
    const deep = this.deepActiveElement()
    if (deep && this.isNodeInCardOrTrigger(deep)) return
    this.writeOpenAttr(false)
  }

  private onTriggerIconError = (): void => {
    const img = this.iconImg
    if (!img || img.hasAttribute('hidden')) return
    if (img.getAttribute('src') !== this.currentIconUrl) return
    this.iconFailed = true
    this.refreshIconDisplay()
  }

  private onSlotChange = (): void => {
    this.observeTitleSlot()
    this.syncSlotWrappers()
    this.refreshTriggerAccessibleName()
    if (this.hasAttr('open')) this.position()
  }

  // —— Esc 层 / 外点 ——

  private syncEscape(open: boolean): void {
    // 仅连接态压栈：断连后的属性写入只走释放分支，不压幽灵 Esc 层
    const engage = open && this.isConnected
    if (engage && !this.releaseEscape) {
      if (isSsrRuntime()) return
      this.releaseEscape = pushEscapeLayer({
        name: 'oas-citation',
        active: () => this.hasAttr('open'),
        handle: () => this.handleEscape(),
      })
    } else if (!engage && this.releaseEscape) {
      this.releaseEscape()
      this.releaseEscape = null
    }
  }

  private handleEscape(): boolean {
    if (!this.hasAttr('open')) return false
    const focusInCard = this.isFocusInCard()
    this.suppressFocusOpen = true
    try {
      this.writeOpenAttr(false)
      if (focusInCard) this.triggerEl?.focus()
    } finally {
      this.suppressFocusOpen = false
    }
    return true
  }

  private deepActiveElement(): Element | null {
    let active: Element | null = typeof document !== 'undefined' ? document.activeElement : null
    while (active && active.shadowRoot && active.shadowRoot.activeElement) {
      active = active.shadowRoot.activeElement
    }
    return active
  }

  /** 焦点是否位于卡片插槽（description / 默认插槽）的 slotted 内容子树（含其嵌套 shadow） */
  private isInCardSlots(node: Node): boolean {
    const assigned = [...(this.descSlot?.assignedNodes() ?? []), ...(this.bodySlot?.assignedNodes() ?? [])]
    return assigned.some((assignedNode) => assignedNode === node || containsDeep(assignedNode, node))
  }

  private isFocusInCard(): boolean {
    const active = this.deepActiveElement()
    if (!active) return false
    if (this.card && (this.card.contains(active) || containsDeep(this.card, active))) return true
    if (this.isInCardSlots(active)) return true
    const host = this.portalSession?.host
    if (
      host &&
      (host === active || host.contains(active) || !!host.shadowRoot?.contains(active) || containsDeep(host, active))
    ) {
      return true
    }
    return false
  }

  /** 真实深焦点是否仍在组件（触发器 / 卡片 / portal 宿主，含 shadow 内部） */
  private isFocusInComponent(): boolean {
    const active = this.deepActiveElement()
    if (!active) return false
    if (active === this || active === this.triggerEl) return true
    if (this.shadow.contains(active) || containsDeep(this, active)) return true
    if (this.card && (this.card.contains(active) || containsDeep(this.card, active))) return true
    const host = this.portalSession?.host
    if (
      host &&
      (host === active || host.contains(active) || !!host.shadowRoot?.contains(active) || containsDeep(host, active))
    ) {
      return true
    }
    return false
  }

  private syncOutside(open: boolean): void {
    if (typeof document === 'undefined' || isSsrRuntime()) return
    // 仅连接态挂 document 监听：断连后的属性写入只走释放分支，不留全局监听
    const engage = open && this.isConnected
    if (engage && !this.outsideBound) {
      this.outsideBound = true
      document.addEventListener('pointerdown', this.onDocPointerDown, true)
      document.addEventListener('pointerup', this.onAnyPointerUp, true)
      document.addEventListener('pointercancel', this.onAnyPointerUp, true)
      document.addEventListener('focusin', this.onDocFocusIn, true)
    } else if (!engage && this.outsideBound) {
      this.outsideBound = false
      document.removeEventListener('pointerdown', this.onDocPointerDown, true)
      document.removeEventListener('pointerup', this.onAnyPointerUp, true)
      document.removeEventListener('pointercancel', this.onAnyPointerUp, true)
      document.removeEventListener('focusin', this.onDocFocusIn, true)
      this.cardPointerDown = false
    }
  }

  private onDocPointerDown = (e: Event): void => {
    if (!this.hasAttr('open')) return
    const path = e.composedPath()
    if (path.includes(this)) return
    if (this.card && path.includes(this.card)) return
    const host = this.portalSession?.host
    if (host && path.includes(host)) return
    // composedPath 在某些环境不含 shadow 内节点时兜底按节点包含判定
    const target = e.target
    if (target instanceof Node && this.isNodeInCardOrTrigger(target)) return
    this.writeOpenAttr(false)
  }

  // —— portal ——

  private portalOn(): boolean {
    return this.getAttr('portal', 'on').trim().toLowerCase() !== 'off'
  }

  private syncPortal(): void {
    const sel = this.getAttr('append-to', '').trim()
    const hasExplicitTarget = sel !== ''
    let explicitTarget: HTMLElement | null = null
    if (hasExplicitTarget) {
      if (sel === 'body') explicitTarget = document.body
      else {
        try {
          explicitTarget = document.querySelector(sel) as HTMLElement | null
        } catch {
          explicitTarget = null
        }
      }
    }
    if (
      !this.card ||
      !this.hasAttr('open') ||
      (hasExplicitTarget ? !explicitTarget : !this.portalOn() || this.getRootNode() !== document)
    ) {
      this.destroyPortal()
      return
    }
    if (this.portalSyncing) return
    const reusable =
      this.portalSession &&
      (explicitTarget
        ? this.portalExplicitTarget === explicitTarget && this.portalSession.host.parentNode === explicitTarget
        : this.portalExplicitTarget === null)
    if (reusable) {
      this.portalSession!.forwardVars()
      this.portalSession!.bridgeSlots()
      return
    }
    this.destroyPortal()
    this.portalSyncing = true
    try {
      const session = mountOverlayPortal({
        component: 'citation',
        style: STYLE,
        panel: this.card,
        owner: this,
        ...(explicitTarget ? { target: explicitTarget } : {}),
        zIndex: 'calc(var(--oas-z-index-base, 0) + var(--oas-z-tooltip, 1080))',
        // 仅直接子级 description 与默认插槽元素（排除嵌套同名 slot 与直接子级 script/style）
        slotSelector: ':scope > [slot="description"], :scope > :not([slot]):not(script):not(style)',
        inheritContext: true,
        onHostMutation: () => this.update(),
      })
      if (!session) return
      this.portalSession = session
      this.portalExplicitTarget = explicitTarget
      this.releaseOverlayLayer = registerOverlayLayer(session.host, this)
      session.host.addEventListener('focusout', this.onHostFocusOut)
      if (typeof MutationObserver === 'function' && !this.slotBridgeObserver) {
        this.slotBridgeObserver = new MutationObserver((records) => {
          if (!this.portalSession || this.portalSyncing) return
          // 桥接搬出只产生 removedNodes；仅宿主侧新增子节点时补桥接（不直接 update：
          // 桥接入宿主 light DOM 后由 onHostMutation 统一触发唯一一次 update）
          if (!records.some((record) => record.addedNodes.length > 0)) return
          this.portalSession.bridgeSlots()
        })
        this.slotBridgeObserver.observe(this, { childList: true })
      }
    } finally {
      this.portalSyncing = false
    }
  }

  private destroyPortal(): void {
    this.slotBridgeObserver?.disconnect()
    this.slotBridgeObserver = null
    this.releaseOverlayLayer?.()
    this.releaseOverlayLayer = null
    if (this.portalSession) {
      this.portalSession.host.removeEventListener('focusout', this.onHostFocusOut)
      this.portalSession.destroy()
      this.portalSession = null
    }
    this.portalExplicitTarget = null
  }

  // —— 定位（可视带夹取） ——

  private position(): void {
    if (!this.card || !this.triggerEl) return
    const card = this.card
    const anchorRect = this.triggerEl.getBoundingClientRect()
    const viewport = getViewportRect()
    const maxTotal = Math.max(0, viewport.height - COLLISION_PADDING * 2)
    // 先按视口总高上限测自然高度，避免超长内容把翻转判定带偏
    card.style.maxHeight = `${Math.floor(maxTotal)}px`
    const measure = (): DOMRect => {
      const raw = card.getBoundingClientRect()
      return {
        left: raw.left,
        top: raw.top,
        right: raw.right,
        bottom: raw.bottom,
        width: card.offsetWidth || raw.width,
        height: card.offsetHeight || raw.height,
      } as DOMRect
    }
    const direction: 'ltr' | 'rtl' = isRtl(this) ? 'rtl' : 'ltr'
    const options = { collisionPadding: COLLISION_PADDING, direction }
    const first = computePosition(anchorRect, measure(), 'bottom', viewport, GAP, true, options)
    // 按实际落位侧计算可用高度（扣除上下夹取边距与锚点间距），动态写入 max-height 形成卡内滚动
    const available = first.placement.startsWith('top')
      ? anchorRect.top - GAP - (viewport.offsetTop + COLLISION_PADDING)
      : first.placement.startsWith('bottom')
        ? viewport.offsetTop + viewport.height - anchorRect.bottom - GAP - COLLISION_PADDING
        : maxTotal
    const bounded = Math.max(0, Math.min(maxTotal, available))
    card.style.maxHeight = `${Math.floor(bounded)}px`
    const result = computePosition(anchorRect, measure(), first.placement, viewport, GAP, true, options)
    card.style.top = `${result.top}px`
    card.style.left = `${result.left}px`
    card.setAttribute('data-placement', result.placement)
  }

  // —— 滚动/缩放开态重定位 ——

  private syncScrollWatch(on: boolean): void {
    if (typeof window === 'undefined' || isSsrRuntime()) return
    const track = on && this.isConnected
    if (track && !this.scrollWatchOn) {
      this.scrollWatchOn = true
      window.addEventListener('scroll', this.onViewportScroll, { capture: true, passive: true })
      window.addEventListener('resize', this.onViewportScroll)
      window.visualViewport?.addEventListener?.('resize', this.onViewportScroll)
      window.visualViewport?.addEventListener?.('scroll', this.onViewportScroll)
    } else if (!track && this.scrollWatchOn) {
      this.stopScrollWatch()
    }
  }

  private stopScrollWatch(): void {
    if (!this.scrollWatchOn) return
    this.scrollWatchOn = false
    cancelAnimationFrame(this.scrollRaf)
    window.removeEventListener('scroll', this.onViewportScroll, { capture: true })
    window.removeEventListener('resize', this.onViewportScroll)
    window.visualViewport?.removeEventListener?.('resize', this.onViewportScroll)
    window.visualViewport?.removeEventListener?.('scroll', this.onViewportScroll)
  }

  private onViewportScroll = (): void => {
    cancelAnimationFrame(this.scrollRaf)
    this.scrollRaf = requestAnimationFrame(() => {
      if (this.hasAttr('open')) this.position()
    })
  }
}
