import { OASElement } from '@oas-ui/core/oas-element'
import { lookupIcon } from '@oas-ui/icons/runtime'
import { checkCirclePath } from '@oas-ui/icons/icons/check-circle'
import { closePath } from '@oas-ui/icons/icons/close'
import { errorPath } from '@oas-ui/icons/icons/error'
import { infoPath } from '@oas-ui/icons/icons/info'
import { warningPath } from '@oas-ui/icons/icons/warning'
import { safeUrl } from '../../shared/safe-url.js'
import { isSsrRuntime } from '../../shared/ssr-runtime.js'
import { normalizeSizeStrict } from '../../shared/size.js'
import { devWarn } from '../../shared/dev-warn.js'

/**
 * oas-notice-bar —— 通告栏（feedback 族，移动原生形态批）。
 *
 * 页面顶部/区块内的通告条：图标 + 文本（超长可横向滚动）+ 多条纵向轮播 + 可关闭 + action。
 *
 * 属性（kebab-case）：
 * - `type`：`info`（默认，主色系）/ `success` / `warning` / `error`；底色/图标色走语义
 *   token（`--oas-color-*` / `*-text` 档），暗色主题随 token 自动适配；非法值回落 info
 * - `icon`：图标名（lookupIcon 查表）；缺省按 type 取默认图标（info/success/warning/error）；
 *   `icon="none"` 不显示图标；非法名回落 type 默认；slot="icon" 富内容优先
 * - `closable`：布尔，显示关闭按钮（aria-label 走 i18n `noticeBar.closeAriaLabel`）
 * - `scrollable`：布尔，单条内容超长时横向走马灯——内嵌 `<oas-marquee>` 组合复用其滚动
 *   引擎（无缝循环 / auto-fill / RTL / reduced-motion 降级均由 marquee 承担），不复制其代码。
 *   实现说明：marquee 的克隆引擎读取自身 light DOM 子节点克隆，嵌套 slot 投影无法被克隆
 *   （克隆 `<slot>` 在 light DOM 不分配、渲染为空），因此本组件把宿主内容**深克隆物化**为
 *   marquee 的 light DOM 源份（隐藏 probe `<slot>` 充当 slotchange 探针）。局限：克隆份处于
 *   本组件 shadow 内，页面样式表的 class 选择器不作用于滚动副本（行内 style 保留）——
 *   滚动内容建议用纯文本或行内样式；cloneNode 不复制事件监听——副本内交互元素可见但不可交互。
 *   SSR 快照不物化 marquee（渲染器只序列化宿主 light DOM，物化份会被当普通内容直出成两遍）：
 *   快照走 probe 的单份插槽投影，升级后 update 切到 marquee 并重新物化。
 * - `items`：JSON 字符串数组——多条通告纵向轮播（淡出 → 换文本 → 淡入，间隔 `interval`
 *   毫秒，默认 4000，非法回退默认）；`prefers-reduced-motion` 下不自动轮播（静态显示第一条）；
 *   非法 JSON / 非数组 / 空数组回退默认插槽单条内容；items 优先于默认插槽；仅插槽单条模式下
 *   `scrollable` 生效（items 纵向轮播优先）
 * - `interval`：轮播间隔毫秒数，默认 4000，非法/非正数回退默认
 * - `action-text`：action 文字；缺省无 action 区
 * - `href`：在场时 action 渲染为 `<a>`（原生导航），缺省渲染为 `<button>`（点击派发
 *   `oas-action-click`）；运行时增删 href 切换形态
 * - `open`：恢复开关（可恢复关闭语义，与 alert 一致）：组件关闭后宿主设置 open 即恢复显示；
 *   组件自身关闭流程末尾会自移除 open，因此 open 在场 = 强制可见
 * - `variant`：`tint`（默认，10% 浅底）/ `solid`（语义色实心底 + on-color 文字/图标/动作/关闭色，
 *   四档 type 各自取 `--oas-color-text-on-*` token，暗色主题自动适配）；非法值回落 tint（dev 告警一次）
 * - `size`：`md`（默认）/ `sm`（slim 紧凑：padding 收紧、字号降一档、关闭钮/动作钮同步缩小，
 *   走马灯与 items 轮播模式同样生效）；`medium` / `small` 全称别名等价接受（ui-spec 词表互认）；
 *   非法值回落 md（dev 告警一次）
 * - `link`：布尔，整条链接模式——与 `href` 联用时整条通告成为链接（role=link + tabindex=0，
 *   任意位置点击或键盘 Enter 触发导航，焦点环落在整条 bar；导航语义经隐藏原生 `<a>` 承载，
 *   `target` 属性透传）；关闭钮排除在链接激活外（stopPropagation + preventDefault，点 ✕ 只关闭不
 *   跳转）；侧边 action 区在 link 模式隐藏（整条即动作）；`scrollable` / `items` 与 link 同场时
 *   轮播/滚动内容仍整条可点。无 `href`（含被 safeUrl 过滤）时 `link` 无效并按普通通告渲染
 *   （dev 告警一次）；`href` 在场但 `link` 缺席时维持既有 action 语义不变
 * - `target`：仅 link 模式生效，透传到隐藏锚点（原生锚点打开目标语义，如 `_blank`；
 *   `target="_blank"` 的 noopener 由浏览器按 HTML 规范隐式保证）
 *
 * 插槽：
 * - 默认插槽：单条通告内容（items 缺省时）
 * - `icon`：图标插槽，覆盖默认/自定义图标
 *
 * 事件（bubbles + composed）：
 * - `oas-close`：点击关闭按钮后派发，随后组件自隐藏（hidden + 退场过渡；reduced-motion
 *   跳过过渡）；宿主设 `open` 可恢复
 * - `oas-action-click`：action 为 button 形态（无 href）点击时派发
 *
 * a11y：容器 `role="region"` + aria-label（i18n `noticeBar.regionLabel`）；关闭按钮
 * aria-label（i18n）；图标 aria-hidden；自动轮播时内容区 `aria-live="off"`（不打扰读屏），
 * 静态态（单条/reduced-motion）为 `polite`。SSR 段拿不到 `prefers-reduced-motion`（Node 无 MQL），
 * 多条 items 的快照恒为 `aria-live="off"`，升级后按真实偏好收敛（reduced-motion 下不自动轮播 → polite）。
 */

export type NoticeBarType = 'info' | 'success' | 'warning' | 'error'
export type NoticeBarVariant = 'tint' | 'solid'

/** 语义 type → 内置图标 path 常量（精确导入，不拉全量注册表；与 alert 的语义图标映射一致） */
const SEMANTIC_ICONS: Record<NoticeBarType, string> = {
  info: infoPath,
  success: checkCirclePath,
  warning: warningPath,
  error: errorPath,
}

const VALID_TYPES: readonly NoticeBarType[] = ['info', 'success', 'warning', 'error']

const VALID_VARIANTS: readonly NoticeBarVariant[] = ['tint', 'solid']
const warnedVariants = new Set<string>()

/** 非法 variant 归一化：回落 tint 并在 dev 下 console.warn 一次（同值去重，与 alert 同口径） */
function resolveVariant(raw: string): NoticeBarVariant {
  // 缺省（无属性，getAttr 回 ''）是默认路径不是非法值——静默回落，不得告警
  //（曾把 '' 当非法值 devWarn，全站缺省 notice-bar 升级即刷 console，CI ssr-dsd 零告警门禁实抓）
  if (raw === '') return 'tint'
  if ((VALID_VARIANTS as readonly string[]).includes(raw)) return raw as NoticeBarVariant
  if (!warnedVariants.has(raw)) {
    warnedVariants.add(raw)
    devWarn(`[oas-notice-bar] 非法 variant "${raw}"，已回落 tint；合法值：tint/solid`)
  }
  return 'tint'
}

/**
 * size 档：内部规范全称 small/medium（对外拼写 `sm` / `md`，全称别名等价接受——
 * ui-spec §2.1 词表互认）；非法值回落 medium（dev 告警一次，同值去重）
 */
const NOTICE_BAR_SIZES = ['small', 'medium'] as const
type NoticeBarSize = (typeof NOTICE_BAR_SIZES)[number]
const warnedSizes = new Set<string>()

function resolveSize(raw: string): NoticeBarSize {
  // 缺省（无属性，getAttr 回 ''）是默认路径不是非法值——静默回落，不得告警（同 resolveVariant 的教训）
  if (raw === '') return 'medium'
  const { value, isValid } = normalizeSizeStrict(raw, NOTICE_BAR_SIZES, 'medium')
  if (!isValid && !warnedSizes.has(raw)) {
    warnedSizes.add(raw)
    devWarn(`[oas-notice-bar] 非法 size "${raw}"，已回落 md；合法值：md/sm（等价接受 medium/small）`)
  }
  return value
}

/** link 缺 href 告警去重（每实例一次） */
const warnedLinkNoHref = new WeakSet<object>()
function warnLinkWithoutHref(el: object): void {
  if (warnedLinkNoHref.has(el)) return
  warnedLinkNoHref.add(el)
  devWarn('[oas-notice-bar] link 需要与 href 联用才生效；缺少 href（或被安全过滤），已按普通通告渲染')
}

/** 默认轮播间隔（毫秒）；interval 非法/非正数时回退 */
const DEFAULT_INTERVAL_MS = 4000

/** 关闭退场过渡时长（毫秒），与 alert 一致 */
const CLOSE_ANIM_MS = 200

/** 轮播淡出时长（毫秒）：淡出 → 换文本 → 淡入 */
const FADE_MS = 200

/** interval 归一：非法/非正数回退默认 4000 */
function resolveIntervalMs(raw: string): number {
  const n = Number(raw)
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_INTERVAL_MS
  return n
}

/** prefers-reduced-motion 探测（happy-dom 等环境可能缺失 matchMedia） */
function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
}

const STYLE = `
:host {
  display: block;
  font-family: inherit;
}
/* 关闭态：host hidden 会被作者级 display 规则覆盖，需显式补回（关闭后真正隐藏）；
   退场过渡期间（[hidden][data-closing]）保持可见播放淡出，过渡结束移除 data-closing 即落隐藏 */
:host([hidden]) {
  display: none !important;
}
:host([hidden][data-closing]) {
  /* 页面级 Preflight（如 VitePress 2）会对 [hidden] 加 display:none !important；
     退场期间必须由组件更具体的宿主规则重新显示，否则淡出动画被瞬间跳过。 */
  display: block !important;
}
.bar {
  /* 语义色变量（type 驱动）：底色/描边用 --nb-accent，文字用 --nb-text（亮暗主题各自的可读档），
     实心底文字用 --nb-on（--oas-color-text-on-* token，亮白/暗深随主题自适应） */
  --nb-accent: var(--oas-color-primary);
  --nb-text: var(--oas-color-primary-text);
  --nb-on: var(--oas-color-text-on-primary);
  display: flex;
  align-items: center;
  gap: var(--oas-space-2);
  padding: var(--oas-space-2) var(--oas-space-3);
  border-radius: var(--oas-radius-md);
  background: color-mix(in srgb, var(--nb-accent) 10%, transparent);
  /* 浅底文字掺深安全档（-text 档按实底校准，10% 浅底下 WCAG 比值差 0.05~0.5——
     与 tag/code 同款 deep-mix 机制，明暗主题由 token 自适应） */
  color: color-mix(in srgb, var(--nb-text) var(--oas-deep-mix, 72%), var(--oas-deep-sink, black));
  font-size: var(--oas-font-size-sm);
  line-height: 1.5;
  /* 关闭退场过渡：淡出 + 轻微上移（prefers-reduced-motion 停用） */
  transition:
    opacity var(--oas-transition-base) var(--oas-ease-out),
    transform var(--oas-transition-base) var(--oas-ease-out);
}
.bar[data-type='success'] {
  --nb-accent: var(--oas-color-success);
  /* solid 实底档：success/warning 基色对白字 3.18-3.29 不足 4.5（axe 比值法）——
     与 button 实底同配方掺 text-primary 压深（dark 掺 text-primary 自动变亮 + 深字达标） */
  --nb-accent-solid: color-mix(in srgb, var(--oas-color-success) 80%, var(--oas-color-text-primary));
  --nb-text: var(--oas-color-success-text);
  --nb-on: var(--oas-color-text-on-success);
}
.bar[data-type='warning'] {
  --nb-accent: var(--oas-color-warning);
  --nb-accent-solid: color-mix(in srgb, var(--oas-color-warning) 78%, var(--oas-color-text-primary));
  --nb-text: var(--oas-color-warning-text);
  --nb-on: var(--oas-color-text-on-warning);
}
.bar[data-type='error'] {
  --nb-accent: var(--oas-color-danger);
  --nb-text: var(--oas-color-danger-text);
  --nb-on: var(--oas-color-text-on-danger);
}
/* solid 实心变体：语义色实心底 + on-color 反白（四档 type 各自取 on token，暗色自适应）；
   图标/action/关闭钮在实心底统一走 on 色，关闭钮 hover 用 on 色薄雾替代浅底 hover token */
.bar[data-variant='solid'] {
  background: var(--nb-accent-solid, var(--nb-accent));
  color: var(--nb-on);
}
.bar[data-variant='solid'] .icon {
  color: var(--nb-on);
}
.bar[data-variant='solid'] .action {
  color: var(--nb-on);
}
.bar[data-variant='solid'] .action:hover {
  opacity: 1;
}
.bar[data-variant='solid'] .close-btn {
  color: var(--nb-on);
}
.bar[data-variant='solid'] .close-btn:hover {
  background: color-mix(in srgb, var(--nb-on) 16%, transparent);
  color: var(--nb-on);
}
/* slim 密度档（size=sm）：padding 收紧 + 字号降一档；图标/关闭钮/动作随字号继承同步缩小，
   走马灯（font-size inherit）与 items 轮播（行高继承）同样生效 */
.bar[data-size='small'] {
  padding: var(--oas-space-1) var(--oas-space-2);
  font-size: var(--oas-font-size-xs);
}
.bar[data-size='small'] .icon {
  font-size: var(--oas-font-size-sm);
}
/* 整条链接模式（link + href）：bar 即链接，鼠标手型；焦点环落在整条 bar——
   双层环（bg 色隔缝 + accent 色）保证在实心/tint 底与页面底上都可见 */
.bar[data-link] {
  cursor: pointer;
}
.bar[data-link]:focus-visible {
  outline: none;
  box-shadow:
    0 0 0 1px var(--oas-color-bg),
    0 0 0 3px var(--nb-accent);
}
/* 退场过渡进行中：淡出 + 上移 + 不可交互（prefers-reduced-motion 下直接落定无过渡） */
:host([data-closing]) .bar {
  opacity: 0;
  transform: translateY(-4px);
  pointer-events: none;
}
@media (prefers-reduced-motion: reduce) {
  .bar {
    transition: none;
  }
  .item-text {
    transition: none;
  }
}
.icon {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: var(--oas-font-size-md);
  line-height: 1;
  color: var(--nb-accent);
}
.icon[hidden] {
  display: none;
}
.icon svg {
  width: 1em;
  height: 1em;
  fill: currentColor;
}
.content {
  flex: 1;
  min-width: 0;
}
/* probe：非滚动模式下承载默认插槽投影；滚动模式下隐藏（仅作 slotchange 探针，
   内容经物化克隆进内嵌 marquee 展示） */
.probe {
  min-width: 0;
}
.probe[hidden] {
  display: none;
}
/* items 纵向轮播 */
.carousel {
  position: relative;
  min-width: 0;
}
.carousel[hidden] {
  display: none;
}
.item-text {
  display: block;
  opacity: 1;
  transition: opacity var(--oas-transition-base) var(--oas-ease-out);
}
.item-text.fading {
  opacity: 0;
}
/* 内嵌走马灯：颜色/字号继承通告栏语义色（覆盖 marquee 自身 :host 的默认文字色，
   外层树规则优先于内层 :host 规则） */
.scroll {
  color: inherit;
  font-size: inherit;
}
.scroll[hidden] {
  display: none;
}
.action {
  flex-shrink: 0;
  border: none;
  background: none;
  padding: 0;
  font-family: inherit;
  font-size: inherit;
  line-height: inherit;
  font-weight: 500;
  /* action 文字同走掺深安全档（浅底下 raw 主色 3.97 不达 4.5，见 .bar 注释） */
  color: color-mix(in srgb, var(--nb-text) var(--oas-deep-mix, 72%), var(--oas-deep-sink, black));
  cursor: pointer;
  text-decoration: none;
  border-radius: var(--oas-radius-sm);
  white-space: nowrap;
}
.action:hover {
  opacity: 0.8;
  text-decoration: underline;
}
.action:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
.action[hidden] {
  display: none;
}
.close-btn {
  flex-shrink: 0;
  cursor: pointer;
  border: none;
  background: none;
  padding: var(--oas-space-1);
  border-radius: var(--oas-radius-sm);
  /* 随 bar 字号继承（md=sm 档 13px 等值；size=sm 时自动降一档，关闭钮同步缩小） */
  font-size: inherit;
  line-height: 1;
  color: var(--oas-color-text-secondary);
  font-family: inherit;
}
.close-btn:hover {
  background: var(--oas-color-bg-hover);
  color: var(--oas-color-text-primary);
}
.close-btn:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
.close-btn[hidden] {
  display: none;
}
.close-btn svg {
  width: 1em;
  height: 1em;
  display: block;
  fill: currentColor;
}

@media (forced-colors: active) {
  /* 强制色下 box-shadow 被 UA 弃用：焦点环回退系统色实线 outline（WCAG 2.4.7） */
  .bar[data-link]:focus-visible,
  .action:focus-visible,
  .close-btn:focus-visible {
    outline: 1px solid CanvasText;
    outline-offset: 1px;
    box-shadow: none;
  }
}
`

/** 插槽是否有真实内容（元素节点或非空白文本）——slot 覆盖默认图标的判空依据 */
function hasSlotContent(slot: HTMLSlotElement): boolean {
  return slot.assignedNodes().some((n) => n.nodeType === Node.ELEMENT_NODE || (n.textContent ?? '').trim() !== '')
}

export class OASNoticeBar extends OASElement {
  static override get observedAttributes(): string[] {
    return [
      'type',
      'icon',
      'closable',
      'scrollable',
      'items',
      'interval',
      'action-text',
      'href',
      'open',
      'variant',
      'size',
      'link',
      'target',
    ]
  }

  private barEl: HTMLElement | null = null
  private iconEl: HTMLElement | null = null
  private iconFallback: HTMLElement | null = null
  private probeEl: HTMLElement | null = null
  private carouselEl: HTMLElement | null = null
  private itemTextEl: HTMLElement | null = null
  private scrollEl: HTMLElement | null = null
  private actionLinkEl: HTMLAnchorElement | null = null
  private actionBtnEl: HTMLButtonElement | null = null
  private closeBtnEl: HTMLButtonElement | null = null
  /** link 模式的隐藏导航锚点：bar 的 click/Enter 经 programmatic click 委托原生导航语义（含 target） */
  private linkAnchorEl: HTMLAnchorElement | null = null

  /** 关闭状态机：closing = 退场过渡进行中（防重入）；closed = 已关闭（open 恢复通道复位） */
  private closing = false
  private closed = false
  private closeTimer: ReturnType<typeof setTimeout> | null = null

  /** 轮播状态：当前条目索引 + 计时器 + 淡出换文本计时器 */
  private itemIndex = 0
  private carTimer: ReturnType<typeof setInterval> | null = null
  private fadeTimer: ReturnType<typeof setTimeout> | null = null
  /** 轮播运行条件指纹：条件（模式/条数/间隔/reduced-motion/hidden/连接态）变化才重启计时器 */
  private lastCarKey = ''
  /** 上一帧 items 属性原值：变更时复位索引到第一条 */
  private lastItemsRaw: string | null = null
  /** 上一帧写入的条目文本：相同不重写（不与淡入淡出过渡打架） */
  private lastTextSet = ''
  /** 上一帧渲染的图标完整标记（`<svg>` 包裹 path）：相同不重写 innerHTML */
  private lastIconContent = ''
  /** 上一帧物化进 marquee 的宿主内容指纹：相同不重建 */
  private lastScrollSig = ''
  /**
   * cleanup 登记幂等标记。基类 disconnectedCallback 执行后会清空 cleanupFns，
   * 重连必须重新登记（否则重连后新开的计时器在二次断开时无人清理 → 孤儿）。
   */
  private cleanupRegistered = false

  /** 纯函数：SSR 快照与客户端渲染共用同一份模板，保证两路径结构严格一致 */
  private template(): string {
    return `
      <style>${STYLE}</style>
      <div class="bar" part="bar" role="region">
        <span class="icon" part="icon" aria-hidden="true" hidden><slot name="icon"><span class="icon-default"></span></slot></span>
        <div class="content" part="content">
          <div class="probe" hidden><slot></slot></div>
          <div class="carousel" part="carousel" aria-live="polite" hidden><span class="item-text"></span></div>
          <oas-marquee class="scroll" part="marquee" hidden></oas-marquee>
        </div>
        <a class="action" part="action" hidden></a>
        <button class="action" part="action" type="button" hidden></button>
        <button class="close-btn" part="close" type="button" hidden aria-label=""><svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">${closePath}</svg></button>
      </div>
      <!-- link 模式导航锚点：置于 .bar 之外，其 programmatic click 冒泡不穿过 bar（防 onBarClick 自激循环） -->
      <a class="link-anchor" hidden></a>
    `
  }

  /** 缓存节点引用 + 绑定事件（render / hydrate / 重连共用；具名 handler 保证重入不双绑） */
  private bind(): void {
    this.barEl = this.shadow.querySelector<HTMLElement>('[part="bar"]')
    this.iconEl = this.shadow.querySelector<HTMLElement>('[part="icon"]')
    this.iconFallback = this.shadow.querySelector<HTMLElement>('.icon-default')
    this.probeEl = this.shadow.querySelector<HTMLElement>('.probe')
    this.carouselEl = this.shadow.querySelector<HTMLElement>('[part="carousel"]')
    this.itemTextEl = this.shadow.querySelector<HTMLElement>('.item-text')
    this.scrollEl = this.shadow.querySelector<HTMLElement>('oas-marquee')
    this.actionLinkEl = this.shadow.querySelector<HTMLAnchorElement>('a.action')
    this.actionBtnEl = this.shadow.querySelector<HTMLButtonElement>('button.action')
    this.closeBtnEl = this.shadow.querySelector<HTMLButtonElement>('[part="close"]')
    this.linkAnchorEl = this.shadow.querySelector<HTMLAnchorElement>('.link-anchor')

    this.actionBtnEl?.addEventListener('click', this.onActionClick)
    this.closeBtnEl?.addEventListener('click', this.onCloseClick)
    // link 模式：整条 bar 的点击 / 键盘 Enter 触发导航（handler 内部按 data-link 在场判定）
    this.barEl?.addEventListener('click', this.onBarClick)
    this.barEl?.addEventListener('keydown', this.onBarKeyDown)
    // 默认插槽：内容增减时重刷（scrollable 模式下据此物化进 marquee；同时影响 probe 显隐）。
    // 注意选择器带 .probe 前缀——shadow 里 icon 具名 slot 在前，裸 querySelector('slot') 会抓错
    this.shadow.querySelector('.probe slot')?.addEventListener('slotchange', this.onSlotChange)
    // icon 插槽：内容增减切换默认图标显隐
    this.shadow.querySelector('slot[name="icon"]')?.addEventListener('slotchange', this.onSlotChange)

    this.ensureCleanup()
  }

  private onActionClick = (): void => {
    this.emit('action-click')
  }

  private onCloseClick = (e: MouseEvent): void => {
    // link 模式：关闭钮排除在整条链接激活外——阻断冒泡（bar 的 click 不再触发导航）与默认行为；
    // 非 link 模式不拦截，保持既有冒泡语义
    if (this.barEl?.hasAttribute('data-link')) {
      e.preventDefault()
      e.stopPropagation()
    }
    this.close()
  }

  private onBarClick = (): void => {
    if (!this.barEl?.hasAttribute('data-link')) return
    this.activateLink()
  }

  private onBarKeyDown = (e: KeyboardEvent): void => {
    if (!this.barEl?.hasAttribute('data-link')) return
    // 原生链接语义：Enter 激活，Space 不激活
    if (e.key !== 'Enter') return
    e.preventDefault()
    this.activateLink()
  }

  /** link 激活：programmatic click 隐藏锚点，导航/打开目标语义完全交给原生 `<a>` */
  private activateLink(): void {
    this.linkAnchorEl?.click()
  }

  private onSlotChange = (): void => {
    this.update()
  }

  /**
   * 登记断开清理（幂等）：拆「具名 handler 幂等绑定」与「幂等 cleanup 注册」——
   * 重连时 bind() 会被再调用，但 cleanupFns 已被基类清空，必须重新登记才能真正生效。
   */
  private ensureCleanup(): void {
    if (this.cleanupRegistered) return
    this.cleanupRegistered = true
    this.onCleanup(() => {
      this.cleanupRegistered = false
      if (this.closeTimer) {
        clearTimeout(this.closeTimer)
        this.closeTimer = null
      }
      this.stopCarousel()
      if (this.fadeTimer) {
        clearTimeout(this.fadeTimer)
        this.fadeTimer = null
      }
    })
  }

  protected override render(): void {
    this.shadow.innerHTML = this.template()
    this.bind()
  }

  /**
   * 真水合：校验 SSR 快照的关键子结构后直接接管，跳过 shadow 重建。
   *
   * 判定要覆盖「结构可用」而不只是顶层容器：bar 命中但 content/carousel/marquee/action 双形态缺失时，
   * bind() 会拿到一堆空引用、update() 静默失效（通告栏空白且不可关），必须回退 render。
   * 快照版本闸门由基类 tryHydrate() 统一负责（data-oas-ssr-v 严格相等）。
   */
  protected override hydrate(): boolean {
    const bar = this.shadow.querySelector('[part="bar"]')
    const content = this.shadow.querySelector('[part="content"]')
    const carousel = this.shadow.querySelector('[part="carousel"]')
    const marquee = this.shadow.querySelector('oas-marquee')
    const probe = this.shadow.querySelector('.probe')
    const itemText = this.shadow.querySelector('.item-text')
    const actions = this.shadow.querySelectorAll('[part="action"]')
    const close = this.shadow.querySelector('[part="close"]')
    const linkAnchor = this.shadow.querySelector('.link-anchor')
    if (
      !bar ||
      !content ||
      !carousel ||
      !marquee ||
      !probe ||
      !itemText ||
      actions.length !== 2 ||
      !close ||
      !linkAnchor
    ) {
      return false
    }
    this.bind()
    // 恢复快照已渲染内容的内部缓存：update 不得重写图标 innerHTML / 条目文本 / marquee 物化内容
    this.lastItemsRaw = this.getAttr('items')
    this.lastTextSet = this.itemTextEl?.textContent ?? ''
    this.lastIconContent = this.iconFallback?.innerHTML ?? ''
    // SSR 段不物化 marquee（正文走 probe 的单份 slot 投影，否则渲染器会把宿主 light DOM 的克隆份
    // 一并序列化 → 禁 JS 时正文出现两遍）。这里必须清空物化指纹，保证升级后首次 update
    // 在 scrollMode 下重新物化——只做前面一半会得到空白通告栏。
    this.lastScrollSig = this.isScrollMode() ? '' : this.scrollSignature()
    return true
  }

  /** 当前是否滚动模式（items 优先；scrollable 仅在插槽单条模式生效） */
  private isScrollMode(): boolean {
    return this.parseItems().length === 0 && this.hasAttr('scrollable')
  }

  protected override onReconnect(): void {
    // 断开时 bind 挂的 shadow 内监听随节点保留（addEventListener 同 handler 去重，不会双绑），
    // 但 onCleanup 登记已被基类清空 → 必须重入 bind() 重新登记清理，否则重连后新开的
    // 轮播计时器在二次断开时成孤儿。
    this.bind()
    // 轮播计时器在断开时已被 onCleanup 清理；复位指纹使重连后的 update 重启计时器
    // （连接前后 isConnected 均为 true，指纹不含差异，必须显式复位）
    this.lastCarKey = ''
    // 退场过渡中被摘挂：closeTimer 已清理但 closing 仍为 true，重连后必须落定，
    // 否则再次 close() 会被 closing 守卫永久拦截、data-closing 残留。
    if (this.closing && this.closeTimer === null) this.finalizeClose()
  }

  protected override update(): void {
    const bar = this.barEl
    if (!bar) return

    // open 恢复通道：宿主设 open = 强制可见（打断退场 / 复位已关闭态）
    if (this.hasAttr('open')) {
      if (this.closeTimer) {
        clearTimeout(this.closeTimer)
        this.closeTimer = null
      }
      this.closing = false
      this.removeAttribute('data-closing')
      this.closed = false
      this.hidden = false
    }

    // type：非法值回落 info（不告警，通告栏类型即配色语义，回落即可）
    const rawType = this.getAttr('type', 'info')
    const type = ((VALID_TYPES as readonly string[]).includes(rawType) ? rawType : 'info') as NoticeBarType
    bar.setAttribute('data-type', type)

    // variant：tint（默认）/ solid 实心；非法值回落 tint（dev 告警一次）
    bar.setAttribute('data-variant', resolveVariant(this.getAttr('variant')))
    // size：md（默认）/ sm slim；sm/md 别名与全称等价；非法值回落 md（dev 告警一次）
    bar.setAttribute('data-size', resolveSize(this.getAttr('size')))

    // items 解析与模式判定：items 优先于默认插槽；scrollable 仅作用于插槽单条模式
    const items = this.parseItems()
    const itemsMode = items.length > 0
    const scrollMode = !itemsMode && this.hasAttr('scrollable')

    // items 属性变更：复位到第一条
    const rawItems = this.getAttr('items')
    if (rawItems !== this.lastItemsRaw) {
      this.lastItemsRaw = rawItems
      this.itemIndex = 0
      this.lastTextSet = ''
    }

    // 三通道显隐：probe（插槽投影）/ carousel（items 轮播）/ marquee（scrollable 走马灯）。
    // SSR 段特例：渲染器只序列化宿主 light DOM（shadow 内嵌套元素的 light DOM 会被原样快照，
    // 但不会递归给内嵌 oas-marquee 附 DSD），若此刻物化 marquee，禁 JS 快照会把「源份 + 克隆份」
    // 一起当普通内容渲染——正文出现两遍、bar 高度翻倍、overflow 裁剪失效。
    // 故 SSR 段保持 probe 投影（正文单份）与空 marquee；升级后 update 再切回 marquee 并物化。
    const ssr = isSsrRuntime()
    if (this.probeEl) this.probeEl.hidden = itemsMode || (scrollMode && !ssr)
    if (this.carouselEl) this.carouselEl.hidden = !itemsMode
    if (this.scrollEl) this.scrollEl.hidden = !scrollMode || ssr

    // items 条目文本（索引越界钳制；相同文本不重写，不与淡入淡出过渡打架）
    if (itemsMode && this.itemTextEl) {
      this.itemIndex = Math.min(this.itemIndex, items.length - 1)
      const text = items[this.itemIndex] ?? ''
      if (text !== this.lastTextSet) {
        this.itemTextEl.textContent = text
        this.lastTextSet = text
      }
    }

    // 轮播计时器：条件指纹变化才重启（reduced-motion / 单条 / 关闭态 / 断开连接均不自动轮播）
    this.syncCarousel(itemsMode, items.length)

    // scrollable：宿主内容物化进内嵌 marquee（slotchange 与属性变化共用此通道）。
    // SSR 段不物化（见上方三通道注释）：快照必须维持 probe 单份投影。
    if (scrollMode && !ssr) this.syncScrollContent()

    // 图标：slot 富内容优先；icon="none" 隐藏；icon 属性名优先于 type 默认（非法名回落）
    if (this.iconEl) {
      const iconSlot = this.iconEl.querySelector<HTMLSlotElement>('slot[name="icon"]')
      const hasCustom = iconSlot ? hasSlotContent(iconSlot) : false
      const iconAttr = this.getAttr('icon')
      const none = iconAttr === 'none'
      this.iconEl.hidden = none
      if (this.iconFallback) {
        this.iconFallback.hidden = hasCustom
        if (!hasCustom && !none) {
          // icon 属性（动态名）走 lookupIcon（自定义注册优先、内置集兜底）；无有效名回落语义 path 常量
          const iconContent = (iconAttr !== '' ? lookupIcon(iconAttr) : undefined) ?? SEMANTIC_ICONS[type]
          // 比较完整标记（而非仅 path）：水合恢复 lastIconContent=快照 innerHTML 后同值不重写
          const markup = `<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">${iconContent}</svg>`
          if (markup !== this.lastIconContent) {
            this.lastIconContent = markup
            this.iconFallback.innerHTML = markup
          }
        }
      }
    }

    // action：action-text 缺省无 action；href 在场渲染 <a>（原生导航），缺省 <button>（oas-action-click）。
    // link（整条链接）模式：action 区整体隐藏（整条即动作）
    const actionText = this.getAttr('action-text')
    const hasAction = actionText !== ''
    const href = safeUrl(this.getAttr('href', ''))
    const actionIsLink = href !== ''
    const linkRequested = this.hasAttr('link')
    // link 需与 href 联用（safeUrl 过滤后的空 href 视同缺失）：无效时 dev 告警一次并按普通通告渲染
    const barLink = linkRequested && actionIsLink
    if (linkRequested && !actionIsLink) warnLinkWithoutHref(this)
    if (this.actionLinkEl) {
      this.actionLinkEl.hidden = !hasAction || !actionIsLink || barLink
      if (actionIsLink && !barLink) {
        this.actionLinkEl.textContent = actionText
        this.actionLinkEl.setAttribute('href', href)
      }
    }
    if (this.actionBtnEl) {
      this.actionBtnEl.hidden = !hasAction || actionIsLink || barLink
      if (!actionIsLink) this.actionBtnEl.textContent = actionText
    }

    // link 整条链接：bar role=link + tabindex=0，隐藏锚点承载 href/target（导航语义原生承担）；
    // 退出链接模式时 role 复原 region、锚点清空（运行时增删 link/href 均可切换）
    const anchor = this.linkAnchorEl
    if (barLink) {
      bar.setAttribute('data-link', '')
      bar.setAttribute('role', 'link')
      bar.setAttribute('tabindex', '0')
      if (anchor) {
        anchor.setAttribute('href', href)
        const target = this.getAttr('target').trim()
        if (target) anchor.setAttribute('target', target)
        else anchor.removeAttribute('target')
      }
    } else {
      bar.removeAttribute('data-link')
      bar.setAttribute('role', 'region')
      bar.removeAttribute('tabindex')
      if (anchor) {
        anchor.removeAttribute('href')
        anchor.removeAttribute('target')
      }
    }

    // 关闭按钮显隐 + aria-label（i18n；locale 切换由基类重刷 update 覆盖）
    if (this.closeBtnEl) {
      this.closeBtnEl.hidden = !this.hasAttr('closable')
      this.closeBtnEl.setAttribute('aria-label', this.t('noticeBar.closeAriaLabel'))
    }
    // link 模式下 bar 即链接：可读名称取通告文本（插槽正文 → items 当前条目 → region 兜底），
    // 其余场景维持 region 标签
    bar.setAttribute('aria-label', barLink ? this.linkLabel() : this.t('noticeBar.regionLabel'))
  }

  /** link 模式的链接可读名称：宿主插槽文本优先，items 轮播取当前条目，最后回落 region 标签 */
  private linkLabel(): string {
    const own = (this.textContent ?? '').trim()
    if (own) return own
    const current = (this.itemTextEl?.textContent ?? '').trim()
    if (current) return current
    return this.t('noticeBar.regionLabel')
  }

  /** items 解析：JSON 数组（过滤非字符串项）；非法/非数组/空 → 空数组（回退插槽内容） */
  private parseItems(): string[] {
    const raw = this.getAttr('items').trim()
    if (raw === '') return []
    try {
      const parsed: unknown = JSON.parse(raw)
      if (!Array.isArray(parsed)) return []
      return parsed.filter((v): v is string => typeof v === 'string')
    } catch {
      return []
    }
  }

  /**
   * 轮播计时器同步：运行条件指纹（模式/条数/间隔原值/reduced-motion/hidden/连接态）变化
   * 才停启——断开连接清理计时器后重连，指纹因 isConnected 翻转而变化，轮播自动恢复。
   * aria-live：自动播放 off（不打扰读屏），静态态 polite。
   */
  private syncCarousel(itemsMode: boolean, count: number): void {
    const reduced = prefersReducedMotion()
    // aria-live 只取决于「是否会自动轮播」的确定性条件（不含连接态/SSR），快照与升级首帧一致；
    // 真实计时器仅在浏览器且连接时启动（SSR 渲染段不留下计时器副作用）。
    const auto = itemsMode && count > 1 && !reduced && !this.hidden
    const run = auto && this.isConnected && !isSsrRuntime()
    this.carouselEl?.setAttribute('aria-live', auto ? 'off' : 'polite')
    const key = `${run}|${count}|${this.getAttr('interval')}|${reduced}`
    if (key === this.lastCarKey) return
    this.lastCarKey = key
    this.stopCarousel()
    if (run) {
      this.carTimer = setInterval(() => this.advance(), resolveIntervalMs(this.getAttr('interval')))
    }
  }

  private stopCarousel(): void {
    if (this.carTimer) {
      clearInterval(this.carTimer)
      this.carTimer = null
    }
  }

  /** 推进到下一条：淡出 → 换文本 → 淡入（reduced-motion 不会进入本路径——计时器未启动） */
  private advance(): void {
    const items = this.parseItems()
    if (items.length <= 1 || !this.itemTextEl) return
    this.itemIndex = (this.itemIndex + 1) % items.length
    const textEl = this.itemTextEl
    // 上一轮换文本尚未落定（interval < FADE_MS 的极端配置）：先取消旧换文本，避免乱序竞写
    if (this.fadeTimer) {
      clearTimeout(this.fadeTimer)
      this.fadeTimer = null
    }
    // interval < FADE_MS 的极端配置：淡出永远等不到落定（每次 tick 都重挂）——
    // 跳过淡出直接换文（review 实抓 interval=100 永不换文）。
    // 注意：itemIndex 在 advance() 入口已推进——不得二次自增（双步跳/回原点）；
    // lastTextSet 必须同步（跳过了正常写入路径的同步点）
    if (resolveIntervalMs(this.getAttr('interval', '')) < FADE_MS) {
      const next = this.parseItems()
      if (next.length === 0) return
      this.itemIndex = this.itemIndex % next.length
      this.lastTextSet = next[this.itemIndex]!
      textEl.textContent = this.lastTextSet
      return
    }
    textEl.classList.add('fading')
    this.fadeTimer = setTimeout(() => {
      this.fadeTimer = null
      // 换文本时重读 items：等待期间属性可能已变更（按当前列表钳制索引）
      const next = this.parseItems()
      if (next.length === 0) return
      this.itemIndex = Math.min(this.itemIndex, next.length - 1)
      const text = next[this.itemIndex] ?? ''
      textEl.textContent = text
      this.lastTextSet = text
      textEl.classList.remove('fading')
    }, FADE_MS)
  }

  /**
   * scrollable 内容物化：把宿主 light-DOM 内容深克隆为内嵌 marquee 的源份。
   * marquee 的克隆引擎读取自身 light DOM 子节点克隆——嵌套 slot 投影无法被克隆
   * （克隆 `<slot>` 在 light DOM 不分配、渲染为空），故走物化通道；marquee 自身的
   * 无缝循环/auto-fill/RTL/reduced-motion 降级机制全部原样复用。清空重填会连带清掉
   * marquee 自建的克隆份，其内部 slotchange/ResizeObserver 会按新内容重建，无需干预。
   * 指纹相同不重建（属性频繁变化不抖动）。
   */
  private syncScrollContent(): void {
    const mq = this.scrollEl
    if (!mq) return
    const nodes = this.scrollContentNodes()
    const sig = this.scrollSignature()
    if (sig === this.lastScrollSig) return
    this.lastScrollSig = sig
    mq.textContent = ''
    for (const n of nodes) mq.appendChild(n.cloneNode(true))
  }

  /** 参与 marquee 物化的宿主节点：默认插槽内容（具名 slot 内容与纯空白文本除外） */
  private scrollContentNodes(): Node[] {
    return Array.from(this.childNodes).filter((n) => {
      // 元素：带 slot 属性的是具名插槽内容（如 icon），不进滚动内容
      if (n.nodeType === 1) return !(n as Element).hasAttribute('slot')
      // 文本：纯空白节点跳过
      return (n.textContent ?? '').trim() !== ''
    })
  }

  /** marquee 物化内容指纹（水合时从快照恢复，属性变化只重估不重建同内容） */
  private scrollSignature(): string {
    return this.scrollContentNodes()
      .map((n) => (n.nodeType === 1 ? (n as Element).outerHTML : n.textContent))
      .join('\u0002')
  }

  /**
   * 关闭流程：派发 oas-close → 同步落 hidden → 退场过渡（[hidden][data-closing] 保持
   * 可见播放淡出）→ 过渡结束落最终态（closed；自移除 open，宿主重设 open 可恢复）。
   * prefers-reduced-motion 跳过过渡直接落定。
   */
  private close(): void {
    if (this.closed || this.closing) return
    this.closing = true
    this.emit('close')
    this.hidden = true
    this.setAttribute('data-closing', '')
    if (prefersReducedMotion()) {
      this.finalizeClose()
      return
    }
    this.closeTimer = setTimeout(() => this.finalizeClose(), CLOSE_ANIM_MS)
  }

  /** 退场最终态：移除过渡标记 → 置 closed → 自移除 open → 重刷（停轮播计时器） */
  private finalizeClose(): void {
    this.closing = false
    this.removeAttribute('data-closing')
    if (this.closeTimer) {
      clearTimeout(this.closeTimer)
      this.closeTimer = null
    }
    this.closed = true
    this.hidden = true
    this.removeAttribute('open')
    this.update()
  }
}
