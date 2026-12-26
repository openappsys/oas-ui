import { OASElement } from '@oas-ui/core/oas-element'
import { bindCoarseTap, clickIgnorable } from '../../shared/coarse-tap.js'
import { addOutsideDismiss, removeOutsideDismiss } from '../../shared/outside-dismiss.js'
import { mountOverlayPortal, type OverlayPortalSession } from '../../shared/overlay-portal.js'
import { resolveDirection } from '../../shared/direction.js'
import { cssVarPx } from '../../shared/css-var.js'
import { normalizeSizeStrict, ALL_SIZES } from '../../shared/size.js'
import { measureMaxTextWidth } from '../../shared/measure-text.js'
import { pushEscapeLayer } from '../../shared/overlay-stack.js'
import { chevronDownPath } from '@oas-ui/icons/icons/chevron-down'
import { computePosition, getViewportRect, type Placement } from '../../overlay/floating/index.js'
import '../menu/index.js' // 副作用：确保 oas-menu 已注册
import { OASMenuItem } from '../menu/index.js'
import type { OASMenu } from '../menu/index.js'
import type { MenuItem, MenuItemKind } from '../menu/index.js'
import { devWarn } from '../../shared/dev-warn.js'

/** 浮层与触发元素的默认间隙（offset 属性缺省值，与 computePosition 的 GAP 一致） */
const GAP = 8
/** 箭头中心到面板圆角边的最短距离（箭头默认 12px 菱形） */
const ARROW_PAD = 8 /** 开合动画时长（ms）：入场/退场 keyframes 与 JS 退场隐藏延时共用，改这里需同步下方 CSS 的 `animation` 时长 */
const ANIM_MS = 150
/** hover 触发开/合防抖延时缺省值（ms）：无延时 hover 会闪开闪关 */
const HOVER_DELAY = 150
const HOVER_HIDE_DELAY = 100

/** 12 向 placement 的主轴基向（跨轴对齐后缀 -start/-end 由 position() 另行应用） */
type PlacementBase = 'top' | 'bottom' | 'left' | 'right'
/** 交叉轴对齐后缀：''=居中，start/end=面板边贴合锚点边 */
type Align = '' | 'start' | 'end'

/** shadow 内当前焦点元素（happy-dom 在无焦点记录时 activeElement 会抛错，包一层兜底） */
function activeInShadow(root: ShadowRoot | null | undefined): HTMLElement | null {
  if (!root) return null
  try {
    return root.activeElement as HTMLElement | null
  } catch {
    return null
  }
}

const STYLE = `
:host {
  display: inline-block;
  font-family: inherit;
}
:host([hidden]) {
  display: none;
}
/* 整体禁用：视觉降饱和（ui-spec §2.3 disabled 状态约定）+ 交互由 JS 全部拦截 */
:host([disabled]) {
  opacity: 0.6;
  cursor: not-allowed;
}
:host([disabled]) .arrow-btn {
  cursor: not-allowed;
}
/* 拆分按钮组合：主按钮（默认 slot）+ 箭头按钮并排；非 split 时容器塌陷、箭头隐藏 */
.split-group {
  display: inline-flex;
  align-items: stretch;
}
:host(:not([split])) .split-group {
  display: contents;
}
:host(:not([split])) .arrow-btn {
  display: none;
}
.arrow-btn {
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--oas-color-border);
  border-inline-start: none; /* 接缝侧（与主按钮相邻侧）去边，外缘保持完整描边 */
  border-start-start-radius: 0;
  border-end-start-radius: 0;
  border-start-end-radius: var(--oas-radius-md);
  border-end-end-radius: var(--oas-radius-md);
  background: var(--oas-color-bg);
  color: var(--oas-color-text-primary);
  margin-inline-start: -1px; /* 覆盖主按钮接缝侧边框，接缝成一条线 */
  padding: 0 var(--oas-space-2);
  cursor: pointer;
  transition: background var(--oas-transition-fast) var(--oas-ease-out),
    border-color var(--oas-transition-fast) var(--oas-ease-out);
}
.arrow-btn:hover:not(:disabled) {
  background: var(--oas-color-bg-hover);
}
.arrow-btn:active:not(:disabled) {
  background: var(--oas-color-bg-hover);
}
.arrow-btn:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
.arrow-btn svg {
  display: block;
  width: 1em;
  height: 1em;
}
.menu-anchor {
  position: fixed;
  z-index: calc(var(--oas-z-index-base, 0) + var(--oas-z-dropdown, 1000));
}
.menu-anchor[hidden] {
  display: none;
}
/* 开合动画：入场/退场 fade+scale。动画放在内层 oas-menu 上、且 menu-anchor 自身不参与 transform，
   保证定位计算读到的面板矩形不受缩放动画影响；transform-origin 由 JS 按 placement 写入
   --oas-origin-x/y（自定义属性继承到内层 oas-menu），决定「从哪条边向外展开」。 */
.menu-anchor oas-menu {
  transform-origin: var(--oas-origin-x, center) var(--oas-origin-y, center);
}
/* 磨砂玻璃接线（容器级 surface）：视觉面是内层 oas-menu 本体（menu-anchor 仅定位壳，
   无背景接 blur 无意义），ring 叠加在其视觉边框上；变量缺省时零影响 */
.menu-anchor oas-menu {
  -webkit-backdrop-filter: var(--oas-glass-blur, none);
  backdrop-filter: var(--oas-glass-blur, none);
  outline: 1px solid var(--oas-glass-ring, transparent);
  outline-offset: -1px;
}
.menu-anchor:not([hidden]) oas-menu {
  animation: oas-drop-in ${ANIM_MS}ms var(--oas-ease-out);
}
.menu-anchor.oas-closing oas-menu {
  animation: oas-drop-out ${ANIM_MS}ms var(--oas-ease-in-out);
}
/* 箭头与面板同节奏开合（仅透明度）：动画只挂 oas-menu 时，箭头是兄弟节点无动画——
   打开瞬间箭头先显（描边线先亮后融）、关闭时箭头原地留守慢一拍消失。
   补与面板同时长的 fade，只动 opacity 不碰 rotate(45deg)，两端时序对齐 */
.menu-anchor:not([hidden]) .arrow {
  animation: oas-drop-arrow-in ${ANIM_MS}ms var(--oas-ease-out);
}
.menu-anchor.oas-closing .arrow {
  animation: oas-drop-arrow-out ${ANIM_MS}ms var(--oas-ease-in-out);
}
@keyframes oas-drop-in {
  from {
    opacity: 0;
    transform: scale(0.96);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}
@keyframes oas-drop-out {
  from {
    opacity: 1;
    transform: scale(1);
  }
  to {
    opacity: 0;
    transform: scale(0.96);
  }
}
/* 箭头开合（仅透明度，与面板 fade 同步；不掺 transform 防覆盖 rotate(45deg)） */
@keyframes oas-drop-arrow-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}
@keyframes oas-drop-arrow-out {
  from {
    opacity: 1;
  }
  to {
    opacity: 0;
  }
}
/* 减少动效偏好：禁用开合动画（退场时 JS 检测到 reduce 直接隐藏，不等动画时长） */
@media (prefers-reduced-motion: reduce) {
  .menu-anchor oas-menu,
  .menu-anchor .arrow {
    animation: none;
  }
}
/* 箭头：12px 菱形旋转 45°，底色与菜单面板同色；按 data-placement 基向落在面板对应边上，尖端指向触发元素。
   旋转后原 border-top/right/bottom/left 依次对应菱形右上/右下/左下/左上边，
   取「汇于尖端」的两条外露边带边框色，与 oas-menu 的 1px 描边无缝衔接。
   交叉轴默认对准触发器中心投影：由 JS 按投影计算内联 --arrow-x/y（含面板安全边距夹取，
   视口避让偏移后仍指向触发器）；与面板居中重合时不写内联值，回落 var(--arrow-x/y) 的
   calc(50% - 箭头尺寸/2) 居中兜底。
   12 向 placement 使 data-placement 带 -start/-end 后缀，落边规则用属性前缀匹配（^=）。 */
.arrow {
  position: absolute;
  width: var(--oas-dropdown-arrow-width, 12px);
  height: var(--oas-dropdown-arrow-height, 12px);
  border-radius: var(--oas-dropdown-arrow-radius, 0);
  box-sizing: border-box;
  background: var(--oas-color-bg);
  transform: rotate(45deg);
  pointer-events: none;
}
/* placement 基向=bottom：面板在触发元素下方 → 箭头悬面板顶边、尖朝上 → 外露边=右上(border-top)+左上(border-left) */
.menu-anchor[data-placement^='bottom'] .arrow {
  top: calc(var(--oas-dropdown-arrow-height, 12px) / -2);
  left: var(--arrow-x, calc(50% - var(--oas-dropdown-arrow-width, 12px) / 2));
  border-top: 1px solid var(--oas-color-border);
  border-left: 1px solid var(--oas-color-border);
}
/* placement 基向=top：面板在触发元素上方 → 箭头悬面板底边、尖朝下 → 外露边=右下(border-right)+左下(border-bottom) */
.menu-anchor[data-placement^='top'] .arrow {
  bottom: calc(var(--oas-dropdown-arrow-height, 12px) / -2);
  left: var(--arrow-x, calc(50% - var(--oas-dropdown-arrow-width, 12px) / 2));
  border-right: 1px solid var(--oas-color-border);
  border-bottom: 1px solid var(--oas-color-border);
}
/* placement 基向=left：面板在触发元素左侧 → 箭头悬面板右边、尖朝右 → 外露边=右上(border-top)+右下(border-right) */
.menu-anchor[data-placement^='left'] .arrow {
  right: calc(var(--oas-dropdown-arrow-width, 12px) / -2);
  top: var(--arrow-y, calc(50% - var(--oas-dropdown-arrow-height, 12px) / 2));
  border-top: 1px solid var(--oas-color-border);
  border-right: 1px solid var(--oas-color-border);
}
/* placement 基向=right：面板在触发元素右侧 → 箭头悬面板左边、尖朝左 → 外露边=左上(border-left)+左下(border-bottom) */
.menu-anchor[data-placement^='right'] .arrow {
  left: calc(var(--oas-dropdown-arrow-width, 12px) / -2);
  top: var(--arrow-y, calc(50% - var(--oas-dropdown-arrow-height, 12px) / 2));
  border-left: 1px solid var(--oas-color-border);
  border-bottom: 1px solid var(--oas-color-border);
}

@media (forced-colors: active) {
  /* 强制色下 box-shadow 被 UA 弃用：焦点环回退系统色实线 outline（WCAG 2.4.7） */
  .arrow-btn:focus-visible {
    outline: 1px solid CanvasText;
    outline-offset: 1px;
    box-shadow: none;
  }
}
`

/** 非法 size 告警：归一化回落 medium 后转发；dev 下 console.warn 一次（同值去重，同 tabs/button 惯例） */
const warnedSizes = new Set<string>()
function warnInvalidSize(raw: string): void {
  if (warnedSizes.has(raw)) return
  warnedSizes.add(raw)
  devWarn(`[oas-dropdown] 非法 size "${raw}"，已回落 medium；合法值：xs/small/medium/large/xl`)
}

export class OASDropdown extends OASElement {
  static override get observedAttributes(): string[] {
    return [
      'open',
      'items',
      'value',
      'placement',
      'split',
      'arrow',
      'arrow-point-at-center',
      'auto-adjust-overflow',
      'trigger',
      'hover-delay',
      'hover-hide-delay',
      'disabled',
      'hide-on-click',
      'close-on-scroll',
      'offset',
      'portal',
      // 触发器透传：size（五档，归一化）/ type（button 类型词汇，原样转发）
      'size',
      'type',
      // 面板限高滚动：转发内层 oas-menu 的 max-height 通道
      'max-height',
      // 触发器预留最宽选项宽（opt-in）：切换选中值时触发器尺寸不抖动
      'reserve-width',
    ]
  }

  private itemsList: MenuItem[] = []
  private menuEl: OASMenu | null = null
  private anchorEl: HTMLElement | null = null
  private unbindCoarseTap: (() => void) | null = null
  /** 子元素通道观察器：light DOM 里 oas-dropdown-item/group/divider 增删或属性/文本变化 → 重解析渲染 */
  private childObserver: MutationObserver | null = null
  private anchor: Element | null = null
  private arrowBtn: HTMLButtonElement | null = null
  private arrowEl: HTMLElement | null = null
  /** 上一次 update() 的 open 状态：区分「打开瞬间」与关闭后的属性微调（决定退场动画是否播放） */
  private wasOpen = false
  /** 上次 open 状态（null = 未初始化，首帧不派发 oas-open-change，同 tooltip/popover） */
  private prevOpen: boolean | null = null
  /** hover 开/合防抖计时器 */
  private hoverShowTimer: ReturnType<typeof setTimeout> | null = null
  private hoverHideTimer: ReturnType<typeof setTimeout> | null = null
  /** 退场动画结束后的隐藏延时计时器 */
  private closeAnimTimer: ReturnType<typeof setTimeout> | null = null
  /** 滚动/尺寸变化重定位监听是否已挂 */
  private scrollFollow = false
  private scrollRaf = 0
  /** 鼠标按下标记：click+focus 共存时区分「鼠标点击聚焦」与「键盘/程序化聚焦」 */
  private mouseDown = false
  /** 触发器透传记账：size / type 是否由本组件当前转发（移除宿主属性时只清除自己写的） */
  private appliedTriggerSize = false
  private appliedTriggerType = false
  /** reserve-width 记账：触发器被接管前的 inline min-width（清除时恢复，不吞宿主样式） */
  private appliedReserve = false
  private reservePrevMinWidth: string | null = null
  /** 共享 Esc 层释放句柄（open 期间压栈） */
  private releaseEscapeLayer: (() => void) | null = null
  /** aria-expanded 上次写入值（区分「本组件所有」与「宿主显式」——后者不覆盖） */
  private ariaExpandedWritten: string | null = null
  /** 内层菜单可访问名记账（值不变不触发 menu 重渲染） */
  private menuLabelWritten: string | null = null
  private menuLabelledbyWritten: string | null = null
  /** 本次打开是否来自 hover 通道（hover 展开不得移动焦点） */
  private openedByHover = false
  /** 关闭后抑制合成 mouseenter 重开，直至指针离开悬停区或用户明确点击触发器 */
  private hoverSuppress = false
  /** 本次打开是否应把焦点移入菜单（click/键盘/focus 触发；程序化 setAttribute 不移焦） */
  private focusOnOpen = false
  /** portal 会话：默认开启——anchor 壳移入 body 级宿主，规避捕获祖先的 fixed 包含块改写；`portal="off"` 回退原位 */
  private portalSession: OverlayPortalSession | null = null
  /** 程序化归还焦点中：focus 触发模式下回焦会再次触发 focusin，必须抑制重开 */
  private restoringFocus = false
  /** 内部 writeOpenAttr 写入进行中：attributeChangedCallback 不得把本次变化误判为宿主受控写入 */
  private internalOpenWrite = false
  /** 本次 update 由宿主直接写 open 属性触发：受控回声明知状态，不回派 oas-open-change */
  private openFromHost = false

  /** 纯函数：SSR 快照与客户端渲染共用同一份模板，保证两路径结构严格一致 */
  private template(): string {
    const chevron = chevronDownPath
    return `
      <style>${STYLE}</style>
      <div class="split-group" part="split-group">
        <slot></slot>
        <button class="arrow-btn" part="split-arrow" type="button" aria-haspopup="menu" aria-expanded="false">
          <svg viewBox="0 0 16 16" width="1em" height="1em" aria-hidden="true" focusable="false">${chevron}</svg>
        </button>
      </div>
      <div class="menu-anchor" part="menu" hidden>
        <span class="arrow" part="arrow" data-popper-arrow aria-hidden="true"></span>
        <oas-menu tabindex="-1"></oas-menu>
      </div>
    `
  }

  /** 缓存节点引用 + 绑定事件 + 注册清理（render 与水合路径共用） */
  private bind(): void {
    this.anchorEl = this.shadow.querySelector('.menu-anchor')
    this.menuEl = this.shadow.querySelector('oas-menu')
    this.anchor = this.querySelector(':scope > *') ?? this
    this.arrowBtn = this.shadow.querySelector<HTMLButtonElement>('.arrow-btn')
    this.arrowEl = this.shadow.querySelector('.arrow')

    // 点击触发：trigger 含 click 时生效；触屏降级（P3）：coarse 且 trigger 含 hover 时
    // 点击通道接管 tap 切换（hover 通道已停用）。运行时改 trigger 走同一监听，处理内按当前属性 gate
    const handleTap = (e: Event): void => {
      if (!this.isTapToggleEnabled()) return
      if (this.hasAttr('split') && !this.tapToggleOnCoarse()) {
        // 下拉按钮模式：主按钮只派发动作事件，不开菜单；箭头按钮负责开合。
        // 触屏降级除外：hover 语义覆盖整个触发区，点按主按钮与箭头一致切换菜单
        this.emit('action', { originalEvent: e })
      } else {
        this.focusOnOpen = true
        this.toggle()
      }
    }
    // coarse 降级 tap 判定走 pointerup（Gecko 对 slot 裸文本节点的触屏命中会静默丢整串
    // touch/compat 事件致 click 不到——移动仿真实证）；compat click 去重忽略
    this.unbindCoarseTap?.()
    this.unbindCoarseTap = null
    if (this.anchor) this.unbindCoarseTap = bindCoarseTap(this.anchor, () => handleTap({} as Event))
    this.anchor?.addEventListener('click', (e: Event) => {
      if (this.anchor && clickIgnorable(this.anchor, e)) return
      handleTap(e)
    })
    this.arrowBtn?.addEventListener('click', (e: MouseEvent) => {
      e.stopPropagation()
      if (!this.isTapToggleEnabled()) return
      this.focusOnOpen = true
      this.toggle()
    })
    // hover 触发：悬停宿主（含触发元素）开、移出宿主/浮层面板关；面板入/出也监听，
    // 使悬停区域 = 宿主 + 面板（跨 8px 间隙移动不闪关）
    this.addEventListener('mouseenter', this.onHoverEnter)
    this.addEventListener('mouseleave', this.onHoverLeave)
    this.anchorEl?.addEventListener('mouseenter', this.onPanelEnter)
    this.anchorEl?.addEventListener('mouseleave', this.onPanelLeave)
    // focus 触发：聚焦开、失焦（焦点移出宿主/面板）关
    this.addEventListener('mousedown', () => {
      this.mouseDown = true
    })
    this.addEventListener('mouseup', () => {
      this.mouseDown = false
    })
    this.addEventListener('focusin', this.onFocusIn)
    this.addEventListener('focusout', this.onFocusOut)
    this.onCleanup(() => {
      this.unbindCoarseTap?.()
      this.unbindCoarseTap = null
    })
    this.onCleanup(() => {
      this.releaseEscapeLayer?.()
      this.releaseEscapeLayer = null
    })
    this.onCleanup(() => removeOutsideDismiss(this.handleOutside))
    // 滚动/尺寸变化重定位监听（scroll 用 capture 捕获嵌套容器滚动，同 tooltip 的 virtual 跟随）
    this.onCleanup(() => {
      window.removeEventListener('scroll', this.onScroll, { capture: true })
      window.removeEventListener('resize', this.onScroll)
      window.visualViewport?.removeEventListener?.('resize', this.onVisualViewportChange)
      window.visualViewport?.removeEventListener?.('scroll', this.onVisualViewportChange)
    })
    // 计时器统一清理（hover 防抖 + 退场隐藏延时），断开连接无孤儿
    this.onCleanup(() => {
      if (this.hoverShowTimer) clearTimeout(this.hoverShowTimer)
      if (this.hoverHideTimer) clearTimeout(this.hoverHideTimer)
      if (this.closeAnimTimer) clearTimeout(this.closeAnimTimer)
    })
    // 内层 oas-menu 的选中事件转发为 dropdown 的 oas-select 并关闭（多级子菜单叶子项同样走这里）。
    // value 契约（menu select 时的三种形态，转发器按分支区分）：
    // - action 项（detail.kind==='action'，含 selectable=false 整单动作化）：menu 不写回 value，
    //   转发器也不写宿主 value（否则污染 radio 选中态，重开回显误标），只转发 select（detail 保持
    //   { value } 契约，value 缺省时为 undefined）并按 hide-on-click 决定关闭；
    // - checkbox 项：menu 已写回 JSON 数组串（勾选集）→ 原样同步 menu.value 到宿主；
    // - radio/普通项：menu 已写回裸串或 JSON 对象串（分组作用域）→ 原样同步。
    //   不用 detail.value 重写宿主：那是叶子单项裸串，会把数组/对象形态拍平，update 回灌 menu 后
    //   JSON.parse 失败 → 勾选集/分组选中态清空（hide-on-click=false 时勾选即点即消）。
    this.menuEl?.addEventListener('oas-select', (e: Event) => {
      const detail = (e as CustomEvent).detail as { value?: string; kind?: string; checked?: boolean }
      const closeOnClick = this.getAttr('hide-on-click', 'true') !== 'false'
      if (detail?.kind === 'action') {
        this.emit('select', { value: detail.value })
        if (closeOnClick) this.writeOpenAttr(false)
        return
      }
      // 选中项（非 action 无 value 的防御形态恢复旧 no-op：不写回不派发不关闭）
      if (detail.value === undefined) return
      // 同步 menu 已按形态写回的 value（select 事件派发前 menu 属性已更新，同步可读）
      const menuValue = this.menuEl?.getAttribute('value')
      if (menuValue == null) return // ?. 链在 menuEl 缺失时为 undefined：防御性兜底（select 分支必已写回）
      this.setAttribute('value', menuValue)
      this.emit('select', { value: detail.value })
      if (closeOnClick) this.writeOpenAttr(false)
    })
  }

  protected override render(): void {
    this.shadow.innerHTML = this.template()
    this.bind()
    this.update()
  }

  /** 真水合：校验 SSR 快照结构（menu-anchor 存在）后直接接管，跳过 shadow 重建 */
  protected override hydrate(): boolean {
    if (!this.shadow.querySelector('.menu-anchor')) return false
    this.bind()
    return true
  }

  /**
   * 断开连接时幂等复位（监听已由首次 onCleanup 摘除；重连后 update 重挂的监听
   * 在二次断开时不再有 cleanup 兜底，必须在组件自身再摘一次）。
   */
  override disconnectedCallback(): void {
    // open 态断连回收 portal 会话（不留孤儿宿主）
    this.portalSession?.destroy()
    this.portalSession = null
    // Esc 层在基类 cleanup 一次性执行后不会重挂——断开时主动释放，重连后由 update/open 边沿重压
    this.releaseEscapeLayer?.()
    this.releaseEscapeLayer = null
    // 打开态断开：重置边沿标记，重连后 update() 重新走打开路径（重压 Esc 层与外点/滚动监听）
    this.wasOpen = false
    this.detachGlobalListeners()
    // 挂起的 hover/退场 timer 可能在断开后触发并重新挂监听：断开即清空
    if (this.hoverShowTimer) clearTimeout(this.hoverShowTimer)
    if (this.hoverHideTimer) clearTimeout(this.hoverHideTimer)
    if (this.closeAnimTimer) clearTimeout(this.closeAnimTimer)
    this.hoverShowTimer = null
    this.hoverHideTimer = null
    this.closeAnimTimer = null
    super.disconnectedCallback()
  }

  /** 幂等摘除 document/window 全局监听（onCleanup 与 disconnectedCallback 共用，重复调用无副作用） */
  private detachGlobalListeners(): void {
    removeOutsideDismiss(this.handleOutside)
    this.syncScrollFollow(false)
    if (this.scrollRaf) {
      if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(this.scrollRaf)
      this.scrollRaf = 0
    }
  }

  /**
   * 受控 open 回声抑制：宿主直接写 open 属性时，状态变化由宿主发起（host 已知），
   * 本次 update 不回派 oas-open-change，避免受控双向绑定回环；内部交互（点击/外点/Esc/
   * 选中/滚动关闭）经 writeOpenAttr 写入，标记后照常派发。
   */
  override attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null): void {
    if (name === 'open' && oldValue !== newValue && this.hasRendered && !this.internalOpenWrite) {
      this.openFromHost = true
    }
    super.attributeChangedCallback(name, oldValue, newValue)
  }

  /**
   * size / type 透传：触发器为直系子级 oas-button 时同步到其对应属性（视觉/语义由
   * button 表达——size 五档归一化转发；type 用 button 的类型词汇原样转发）。
   * 未设置的维度不改写触发器（保留 slotted 按钮自身属性）；已转发过的维度在宿主属性
   * 移除后一并清除。触发器非 oas-button 时静默失效。
   */
  private syncTriggerProps(): void {
    const trigger = this.querySelector<HTMLElement>(':scope > oas-button')
    if (!trigger) return
    const sizeRaw = this.getAttr('size', '')
    if (sizeRaw) {
      const { value, isValid } = normalizeSizeStrict(sizeRaw, ALL_SIZES, 'medium')
      if (!isValid) warnInvalidSize(sizeRaw)
      trigger.setAttribute('size', value)
    } else if (trigger.getAttribute('size') !== null && this.appliedTriggerSize) {
      // 曾由本组件转发、宿主属性已移除 → 清除（不碰触发器自身原有属性）
      trigger.removeAttribute('size')
    }
    this.appliedTriggerSize = sizeRaw !== ''
    const type = this.getAttr('type', '')
    if (type) trigger.setAttribute('type', type)
    else if (trigger.getAttribute('type') !== null && this.appliedTriggerType) trigger.removeAttribute('type')
    this.appliedTriggerType = type !== ''
  }

  // ===== reserve-width：触发器预留最宽选项（切值不抖） =====

  /**
   * 测最宽选项 label 文本宽，锁触发器 min-width（opt-in `reserve-width`）。
   * 文本量测走 shared 三级降级（canvas → 离屏 span → 估算），内容变化（items 属性 /
   * 子元素观察器）经 update 自动重测。清除时恢复触发器被接管前的 inline min-width
   * （不吞宿主样式；接管期间宿主不宜再手写触发器 inline min-width）。
   * 量测为近似值（默认字体余量经 --oas-dropdown-reserve-pad 开口调整），目标是
   * 「切换不抖」而非像素级排版。
   */
  private syncReserveWidth(): void {
    const trigger = this.querySelector<HTMLElement>(':scope > *')
    if (!trigger) return
    if (!this.hasAttr('reserve-width')) {
      if (this.appliedReserve) {
        trigger.style.minWidth = this.reservePrevMinWidth ?? ''
        this.appliedReserve = false
        this.reservePrevMinWidth = null
      }
      return
    }
    const labels = this.reserveLabels()
    const pad = cssVarPx(this, '--oas-dropdown-reserve-pad', 40)
    // 用触发器实际计算字体量测（标签最终在触发器字体下呈现；字体族缺失由 measure-text 补 sans-serif）
    const font =
      typeof getComputedStyle === 'function'
        ? (() => {
            const cs = getComputedStyle(trigger)
            return { fontSize: cs.fontSize, fontFamily: cs.fontFamily }
          })()
        : undefined
    const w = measureMaxTextWidth(labels, font) + pad
    if (w <= pad) {
      // 无可计量测文本（空菜单）：清掉接管值，触发器回归自身尺寸
      if (this.appliedReserve) {
        trigger.style.minWidth = this.reservePrevMinWidth ?? ''
        this.appliedReserve = false
        this.reservePrevMinWidth = null
      }
      return
    }
    if (!this.appliedReserve) {
      this.reservePrevMinWidth = trigger.style.minWidth || ''
      this.appliedReserve = true
    }
    trigger.style.minWidth = `${Math.ceil(w)}px`
  }

  /** 参与预留量测的 label 集合：顶层叶子项 + 分组平铺子项（divider 无文本）；子菜单 children 不算（不影响触发器宽） */
  private reserveLabels(): string[] {
    const out: string[] = []
    const walk = (items: MenuItem[]): void => {
      for (const it of items) {
        if (it.type === 'divider') continue
        if (it.label) out.push(it.label)
        if (it.type === 'group') walk(it.children ?? [])
      }
    }
    walk(this.itemsList)
    return out
  }

  private toggle(): void {
    // 点击已明确表达开合意图：作废尚未触发的悬停待开定时器（防迟到定时器重开/污染打开来源）
    this.clearHoverShow()
    this.hoverSuppress = false
    // hover 已展开时吸收紧随的 click 切换回声（悬停展开后点击不反手关掉）；纯 click / 纯 hover 零影响
    if (this.hasAttr('open') && this.openedByHover && this.hasTrigger('click')) {
      this.openedByHover = false
      return
    }
    this.openedByHover = false
    this.writeOpenAttr(!this.hasAttr('open'))
  }

  /**
   * 内部 open 写入唯一入口：标记来源后写宿主属性，attributeChangedCallback 据此区分
   * 「受控回声」与「用户交互」；同值不写（无状态迁移，避免无谓 update）。
   */
  private writeOpenAttr(open: boolean): void {
    if (open === this.hasAttr('open')) return
    this.internalOpenWrite = true
    try {
      if (open) this.setAttribute('open', '')
      else this.removeAttribute('open')
    } finally {
      this.internalOpenWrite = false
    }
  }

  /** portal 开关：缺省开启；`portal="off"`（大小写不敏感）回退原位 */
  private portalOn(): boolean {
    return this.getAttr('portal', 'on').trim().toLowerCase() !== 'off'
  }

  /** portal 会话同步：开启且非 off → anchor 壳移入宿主（定位坐标不变）；关闭/off → 拆会话还原 */
  private syncPortalSession(): void {
    const want = this.hasAttr('open') && this.portalOn()
    if (!want) {
      this.portalSession?.destroy()
      this.portalSession = null
      return
    }
    if (!this.anchorEl) return
    if (this.portalSession) {
      if (this.portalSession.host.shadowRoot?.contains(this.anchorEl)) {
        this.portalSession.forwardVars()
        return
      }
      this.portalSession.destroy()
      this.portalSession = null
    }
    const session = mountOverlayPortal({
      component: 'dropdown',
      style: STYLE,
      panel: this.anchorEl,
      owner: this,
      zIndex: 'calc(var(--oas-z-index-base, 0) + var(--oas-z-dropdown, 1000))',
      // dir 属性镜像：方向性通道预留（当前样式无 :dir() 消费者；与 oas-context-menu 同契约）；继承排版上下文（computed direction/font/color）
      mirrorHostAttrs: ['dir'],
      inheritContext: true,
    })
    if (!session) return
    this.portalSession = session
    // focusout 通道扩 portal 宿主：面板搬移后焦点离开面板的事件不再冒泡到组件元素——
    // 宿主上补挂同款监听（onFocusOut 已是宿主感知版，relatedTarget 留宿主内则忽略）
    session.host.addEventListener('focusout', this.onFocusOut)
  }

  private handleOutside = (e: MouseEvent): void => {
    if (!this.hasAttr('open')) return
    const path = e.composedPath()
    const inPortal = this.portalSession ? path.includes(this.portalSession.host) : false
    if (!path.includes(this) && !inPortal && !path.some((n) => n instanceof Node && this.shadow.contains(n))) {
      this.writeOpenAttr(false)
    }
  }

  // —— trigger 触发方式 ——

  /** trigger 触发方式列表：'click'/'hover'/'focus' 空格分隔多选（如 "click hover"），默认 click */
  private triggerList(): string[] {
    return this.getAttr('trigger', 'click').split(/\s+/).filter(Boolean)
  }

  private hasTrigger(t: 'click' | 'hover' | 'focus'): boolean {
    return this.triggerList().includes(t)
  }

  /** 触屏检测（pointer: coarse），与 tooltip / hover-card / popover 同一模式 */
  private isCoarsePointer(): boolean {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
    return window.matchMedia('(pointer: coarse)').matches
  }

  /**
   * 触屏降级（P3）：coarse pointer 且 trigger 含 hover。触屏 tap 会合成 mouseenter/focusin
   * 与 click 连发——hover/focus 通道在 coarse 下停用（改 tap 切换：点按开、再点按/外点关，
   * 外点关闭走打开即挂的 document click 监听）；fine pointer 行为完全不变。
   */
  private tapToggleOnCoarse(): boolean {
    return this.isCoarsePointer() && this.hasTrigger('hover')
  }

  /** click/tap 通道触发 gate：trigger 含 click（或触屏降级 tap 切换接管）且未 disabled。
      与下方 hover / focus gate 一样把 disabled 前置；操作数均为纯读取，布尔结果与原判定一致 */
  private isTapToggleEnabled(): boolean {
    if (this.hasAttr('disabled')) return false
    if (this.hasTrigger('click')) return true
    return this.tapToggleOnCoarse()
  }

  /** hover 通道触发 gate：trigger 含 hover 且未 disabled */
  private isHoverTriggerEnabled(): boolean {
    if (this.hasAttr('disabled')) return false
    return this.hasTrigger('hover')
  }

  /** focus 通道触发 gate：trigger 含 focus 且未 disabled */
  private isFocusTriggerEnabled(): boolean {
    if (this.hasAttr('disabled')) return false
    return this.hasTrigger('focus')
  }

  private onHoverEnter = (): void => {
    if (this.tapToggleOnCoarse()) return // 触屏降级：coarse 下 hover 展开停用（tap 切换接管）
    if (!this.isHoverTriggerEnabled()) return
    if (this.hoverSuppress) return
    this.clearHoverHide()
    this.hoverShowTimer = setTimeout(
      () => {
        this.hoverShowTimer = null
        // 菜单已被其他通道打开（如 click 先到）：不覆写打开来源、不重复 setOpen
        if (this.hasAttr('open')) return
        this.openedByHover = true
        this.setOpen(true)
      },
      this.hoverDelayMs('hover-delay', HOVER_DELAY),
    )
  }

  private onHoverLeave = (e: MouseEvent): void => {
    // 指针离开宿主即清除鼠标按下标记（mousedown 后拖拽到组件外释放不会残留，避免误判后续键盘聚焦）
    this.mouseDown = false
    if (!this.isHoverTriggerEnabled()) return
    // 触屏降级：tap 合成的 mouseleave 不得关掉刚 tap 展开的菜单（关闭走 tap/外点）
    if (this.tapToggleOnCoarse()) return
    // 指针移到浮层面板（shadow 内）或宿主 light DOM 内不关：悬停区域 = 宿主 + 面板
    if (this.hoverTargetInside(e.relatedTarget)) return
    this.hoverSuppress = false
    this.clearHoverShow()
    this.hoverHideTimer = setTimeout(() => this.setOpen(false), this.hoverDelayMs('hover-hide-delay', HOVER_HIDE_DELAY))
  }

  private onPanelEnter = (): void => {
    if (!this.hasTrigger('hover')) return
    if (this.tapToggleOnCoarse()) return // 触屏降级：无 hover 语义
    this.clearHoverHide()
  }

  private onPanelLeave = (e: MouseEvent): void => {
    if (!this.hasTrigger('hover')) return
    // 触屏降级：tap 合成的 mouseleave 不得关掉刚 tap 展开的菜单
    if (this.tapToggleOnCoarse()) return
    if (this.hoverTargetInside(e.relatedTarget)) return
    this.hoverSuppress = false
    this.hoverHideTimer = setTimeout(() => this.setOpen(false), this.hoverDelayMs('hover-hide-delay', HOVER_HIDE_DELAY))
  }

  /** 指针/焦点移到的目标是否仍在「宿主 + 浮层面板」区域内（跨 shadow 时 relatedTarget 已 retarget 到 shadow host） */
  private hoverTargetInside(rel: EventTarget | null): boolean {
    // portal 态：面板/宿主子树按「组件内」判定（focus/hover 通道不得因面板搬移自闭合）
    const host = this.portalSession?.host
    return (
      !!rel &&
      rel instanceof Node &&
      (this.contains(rel) || this.shadow.contains(rel) || (host != null && (host === rel || host.contains(rel))))
    )
  }

  private onFocusIn = (): void => {
    if (this.restoringFocus) return
    if (this.tapToggleOnCoarse()) return // 触屏降级：tap 会 focusin+click 连发，展开统一走 tap 切换
    if (!this.isFocusTriggerEnabled()) return
    // click+focus 共存：鼠标点击聚焦已由 click 触发接管（随后会 toggle），focusin 只响应键盘/程序化聚焦
    if (this.hasTrigger('click') && this.mouseDown) {
      this.mouseDown = false
      return
    }
    this.focusOnOpen = true
    this.setOpen(true)
  }

  private onFocusOut = (e: FocusEvent): void => {
    this.mouseDown = false
    if (!this.isFocusTriggerEnabled()) return
    // 触屏降级：焦点迁移不关闭（tap 展开的菜单的关闭走 tap/外点）
    if (this.tapToggleOnCoarse()) return
    if (this.hoverTargetInside(e.relatedTarget)) return
    this.setOpen(false)
  }

  /** hover 防抖延时：属性缺省用内置默认（hover-delay 150 / hover-hide-delay 100） */
  private hoverDelayMs(attr: 'hover-delay' | 'hover-hide-delay', fallback: number): number {
    const n = Number.parseInt(this.getAttr(attr, ''), 10)
    return Number.isFinite(n) && n >= 0 ? n : fallback
  }

  private clearHoverShow(): void {
    if (this.hoverShowTimer) {
      clearTimeout(this.hoverShowTimer)
      this.hoverShowTimer = null
    }
  }

  private clearHoverHide(): void {
    if (this.hoverHideTimer) {
      clearTimeout(this.hoverHideTimer)
      this.hoverHideTimer = null
    }
  }

  /** open 状态写入（hover/focus 触发入口；click/Esc/外部点击/选中直接改属性，更新统一派发事件） */
  private setOpen(open: boolean): void {
    this.writeOpenAttr(open)
  }

  /**
   * 非 split 触发器语义同步：aria-haspopup=menu + aria-expanded 跟随 open。
   * 宿主显式设置的同名属性不覆盖——aria-expanded 只在「当前值仍是本组件上次写入值」时更新。
   */
  private syncTriggerAria(open: boolean): void {
    const trigger = this.anchor as HTMLElement | null
    if (!trigger || this.hasAttr('split')) return
    if (!trigger.hasAttribute('aria-haspopup')) trigger.setAttribute('aria-haspopup', 'menu')
    const current = trigger.getAttribute('aria-expanded')
    if (current === null || current === this.ariaExpandedWritten) {
      const next = String(open)
      trigger.setAttribute('aria-expanded', next)
      this.ariaExpandedWritten = next
    }
  }

  /** 压入共享 Esc 层：关闭并把焦点还给触发器（若焦点在菜单内），消费后不再穿透下层 */
  private armEscapeLayer(): void {
    if (this.releaseEscapeLayer) return
    this.releaseEscapeLayer = pushEscapeLayer({
      name: 'dropdown',
      active: () => this.hasAttr('open'),
      handle: () => {
        const menu = this.menuEl as (OASMenu & { shadowRoot?: ShadowRoot | null }) | null
        const focusInMenu = !!activeInShadow(menu?.shadowRoot) || activeInShadow(this.shadow) === menu
        this.writeOpenAttr(false)
        if (focusInMenu) this.focusTrigger()
        return true
      },
    })
  }

  /**
   * 触发器可访问名：宿主显式 aria-label > 可见文本。数据载体元素
   * （oas-dropdown-item/group/divider）不是触发器——其文本是菜单项标签，不作菜单名来源。
   */
  private triggerAccessibleName(): string {
    const trigger = this.anchor
    if (!trigger || trigger === (this as unknown as Element)) return ''
    const tag = trigger.tagName
    if (tag === 'OAS-DROPDOWN-ITEM' || tag === 'OAS-DROPDOWN-GROUP' || tag === 'OAS-DROPDOWN-DIVIDER') return ''
    const explicit = (trigger.getAttribute('aria-label') ?? '').trim()
    if (explicit !== '') return explicit
    return (trigger.textContent ?? '').trim()
  }

  /**
   * 内层菜单可访问名（APG menu button 惯例：菜单由触发按钮或宿主显式标签命名）。
   * oas-menu 自身的缺省回退名是导航菜单语境（locale「导航」），dropdown 是动作菜单，
   * 不接管会让读屏把每个下拉菜单都读成「导航」——在此显式接管，优先级：
   * 宿主 aria-label > 触发器可访问名 > locale 缺省（dropdown.openMenu，与拆分箭头按钮
   * 同一 locale 串）；宿主 aria-labelledby 一并转发（menu 的 syncA11y 走活引用 +
   * 文本快照混合通道，引用有效时引用文本胜出）。aria-label / aria-labelledby 不在
   * menu 的 observedAttributes——写入后调 requestUpdate() 强制其 syncA11y 重算；
   * 值不变不重渲染（记账避免无谓 renderItems 全量重建）。
   */
  private syncMenuA11yName(): void {
    if (!this.menuEl) return
    const hostLabel = (this.getAttribute('aria-label') ?? '').trim()
    const triggerName = this.triggerAccessibleName()
    const name = hostLabel !== '' ? hostLabel : triggerName !== '' ? triggerName : this.t('dropdown.openMenu')
    if (name !== this.menuLabelWritten) {
      this.menuEl.setAttribute('aria-label', name)
      this.menuEl.requestUpdate()
      this.menuLabelWritten = name
    }
    const labelledby = this.getAttribute('aria-labelledby')
    if (labelledby !== this.menuLabelledbyWritten) {
      if (labelledby != null && labelledby !== '') this.menuEl.setAttribute('aria-labelledby', labelledby)
      else this.menuEl.removeAttribute('aria-labelledby')
      this.menuEl.requestUpdate()
      this.menuLabelledbyWritten = labelledby
    }
  }

  /**
   * 聚焦内层菜单容器：菜单键盘导航监听在 shadow 内的 `.menu` ul 上，只聚焦 oas-menu 宿主
   * 无法把键盘事件送进其 shadow 树（ArrowDown 不会高亮）。ul 自带 role=menu + tabindex=0。
   */
  private focusMenu(): void {
    const menu = this.menuEl as (OASMenu & { shadowRoot?: ShadowRoot | null }) | null
    if (!menu) return
    const list = menu.shadowRoot?.querySelector<HTMLElement>('.menu') ?? null
    ;(list ?? menu).focus({ preventScroll: true })
  }

  /** 焦点还给触发器：原生可聚焦元素直接用；自定义元素（oas-button 等）穿透到其 shadow 内按钮 */
  private focusTrigger(): void {
    const trigger = this.anchor as HTMLElement | null
    if (!trigger || !trigger.isConnected) return
    const native = trigger.matches('button, [href], input, select, textarea, [tabindex]')
      ? trigger
      : (trigger.shadowRoot?.querySelector<HTMLElement>('button, [href], input, select, textarea, [tabindex]') ??
        trigger.querySelector<HTMLElement>('button, [href], [tabindex]'))
    // focus 触发模式下回焦会同步触发 focusin → 不抑制会把刚关闭的菜单重新打开
    this.restoringFocus = true
    try {
      ;(native ?? trigger).focus({ preventScroll: true })
    } finally {
      this.restoringFocus = false
    }
  }

  protected override update(): void {
    // 子元素通道观察器（重连后重建；items 属性显式时子元素被忽略，观察器空转无副作用）
    this.ensureChildObserver()
    // 双通道：items 属性显式设置时数据驱动优先；否则解析子元素收敛到同一 items 模型渲染
    if (this.hasAttribute('items')) this.parseItems()
    else this.parseChildItems()
    // size / type 透传到触发器（oas-button）
    this.syncTriggerProps()
    // reserve-width：触发器预留最宽选项宽（切值不抖）；items/子元素变化随 update 重测
    this.syncReserveWidth()
    const open = this.hasAttr('open')
    this.syncTriggerAria(open)
    if (!this.menuEl || !this.anchorEl) {
      // 未走到状态迁移比较点也必须复位，避免残留标记吞掉下一次合法事件
      this.openFromHost = false
      return
    }
    // 内层菜单可访问名（动作菜单不得回落导航文案；须在 items 下发前就位）
    this.syncMenuA11yName()
    // max-height 面板限高：转发内层 oas-menu 既有通道（数字补 px → CSS 变量 → .menu 限高滚动）
    const maxHeight = this.getAttr('max-height', '')
    if (maxHeight) this.menuEl.setAttribute('max-height', maxHeight)
    else this.menuEl.removeAttribute('max-height')
    // 拆分箭头按钮的可访问性：haspopup=menu + expanded 随 open 同步 + locale 可访问名称 + disabled 跟随
    if (this.arrowBtn) {
      this.arrowBtn.setAttribute('aria-expanded', String(open))
      this.arrowBtn.setAttribute('aria-label', this.t('dropdown.openMenu'))
      this.arrowBtn.disabled = this.hasAttr('disabled')
    }
    // 整体禁用：宿主 aria-disabled 同步（视觉降饱和走 CSS :host([disabled])）
    this.setAttribute('aria-disabled', String(this.hasAttr('disabled')))
    // 箭头显隐（arrow 默认显示，arrow="false" 隐藏）；骨架保留保证 DSD 快照/水合结构一致
    if (this.arrowEl) {
      this.arrowEl.toggleAttribute('hidden', this.getAttr('arrow', 'true') === 'false')
    }
    // open 状态迁移 → oas-open-change（click/hover/focus 触发都会走到这里；宿主受控写入不回派）
    if (this.prevOpen !== null && this.prevOpen !== open && !this.openFromHost) {
      this.emit('open-change', { open })
    }
    this.prevOpen = open
    this.openFromHost = false
    if (open) {
      this.hoverSuppress = false
      // 含 leading 克隆节点的项无法 JSON 序列化：走 menu 的 items property 对象通道；纯数据仍走 JSON attribute
      if (this.itemsList.some((i) => i.leading && i.leading.length > 0)) {
        ;(this.menuEl as OASMenu).items = this.itemsList
      } else {
        ;(this.menuEl as OASMenu).items = null
        this.menuEl.setAttribute('items', JSON.stringify(this.itemsList))
      }
      this.menuEl.setAttribute('value', this.getAttr('value', ''))
      this.anchorEl.hidden = false
      this.anchorEl.classList.remove('oas-closing')
      addOutsideDismiss(this.handleOutside)
      this.position()
      this.syncPortalSession()
      this.syncScrollFollow(true)
      // 打开瞬间：压入共享 Esc 层（后进先出，避免一次 Esc 连带关闭其他浮层）
      if (!this.wasOpen) {
        this.armEscapeLayer()
        // 键盘/点击打开时焦点进入菜单容器（hover 展开与程序化 setAttribute 不动焦点）
        if (this.focusOnOpen && !this.openedByHover) this.focusMenu()
      }
    } else {
      // 关闭前若焦点还在菜单内，先还给触发器：菜单随即 hidden，焦点不能丢到 body
      const menu = this.menuEl as (OASMenu & { shadowRoot?: ShadowRoot | null }) | null
      const focusInMenu = !!activeInShadow(menu?.shadowRoot) || activeInShadow(this.shadow) === menu
      if (focusInMenu) this.focusTrigger()
      this.releaseEscapeLayer?.()
      this.releaseEscapeLayer = null
      this.openedByHover = false
      this.focusOnOpen = false
      if (this.wasOpen) {
        // 真实由开到关：抑制面板收起引发的合成 mouseenter 重开
        this.hoverSuppress = true
        this.playClose()
      } else {
        this.anchorEl.hidden = true
      }
      removeOutsideDismiss(this.handleOutside)
      this.syncScrollFollow(false)
      // 收起内层菜单残留的级联展开态，避免重开时子菜单直接可见；
      // SSR/Node 渲染环境无 MouseEvent，跳过（SSR 快照本就是关闭态）
      if (typeof MouseEvent !== 'undefined') {
        this.menuEl.shadowRoot?.querySelector('.menu')?.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }))
      }
    }
    this.syncPortalSession()
    this.wasOpen = open
  }

  /**
   * 退场动画：挂 oas-closing 类播放反向 fade/scale，动画时长后落 hidden。
   * 期间若被重开（open 属性回来），open 分支已移除 oas-closing，到点定时器检查后放弃隐藏。
   * 用户偏好减少动效（prefers-reduced-motion）时直接隐藏，不等动画时长。
   */
  private playClose(): void {
    const panel = this.anchorEl
    if (!panel) return
    const reduceMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduceMotion) {
      panel.hidden = true
      return
    }
    panel.classList.add('oas-closing')
    if (this.closeAnimTimer) clearTimeout(this.closeAnimTimer)
    this.closeAnimTimer = setTimeout(() => {
      this.closeAnimTimer = null
      // 退场期间被重开：open 分支已移除 oas-closing 并取消隐藏，这里只兜底
      if (this.hasAttr('open')) return
      panel.classList.remove('oas-closing')
      panel.hidden = true
    }, ANIM_MS)
  }

  /**
   * 面板定位：默认 computePosition（空间不足沿主轴翻转 + 视口边缘避让）；
   * auto-adjust-overflow=false 时严格按请求 placement 计算，不翻转不避让（面板可越出视口，
   * autoAdjustOverflow 同语义）。12 向 placement = 「基向 + 交叉轴对齐后缀」，`-start/-end`
   * 是**逻辑**语义（书写方向起点/终点侧）：完整 placement 交给定位引擎，由引擎按 direction
   * 镜像对齐与主轴并返回实际 placement（RTL 下 bottom-start 落成右缘对齐、报 bottom-end）。
   * 翻转保留对齐后缀（bottom-start→top-start）。data-placement 写**引擎返回值**（与 date-picker
   * 同口径）——曾用入参回写，RTL 下报 bottom-start 而实际落位不对齐，口径与引擎不符。
   */
  private position(): void {
    if (!this.anchorEl || !this.anchor) return
    const anchorRect = this.anchor.getBoundingClientRect()
    const panelRect = this.anchorEl.getBoundingClientRect()
    const { base, align } = this.parsePlacement(this.getAttr('placement', 'bottom'))
    const offset = this.parseOffset()
    const autoAdjust = this.getAttr('auto-adjust-overflow', 'true') !== 'false'
    const viewport = getViewportRect()
    const direction = resolveDirection(this)
    const requested = (align ? `${base}-${align}` : base) as Placement

    let top: number
    let left: number
    let actual: Placement
    if (autoAdjust) {
      const r = computePosition(anchorRect, panelRect, requested, viewport, offset, true, { direction })
      top = r.top
      left = r.left
      actual = r.placement
    } else {
      const anchorCenterX = anchorRect.left + anchorRect.width / 2
      const anchorCenterY = anchorRect.top + anchorRect.height / 2
      const raw: Record<PlacementBase, { top: number; left: number }> = {
        top: {
          top: anchorRect.top - panelRect.height - offset,
          left: anchorCenterX - panelRect.width / 2,
        },
        bottom: {
          top: anchorRect.bottom + offset,
          left: anchorCenterX - panelRect.width / 2,
        },
        left: {
          left: anchorRect.left - panelRect.width - offset,
          top: anchorCenterY - panelRect.height / 2,
        },
        right: {
          left: anchorRect.right + offset,
          top: anchorCenterY - panelRect.height / 2,
        },
      }
      const p = raw[base]
      top = p.top
      left = p.left
      actual = requested
    }

    // auto-adjust-overflow=false 分支不经过引擎，-start/-end 的交叉轴对齐在此按书写方向补上
    // （start = 书写起点侧：LTR 左缘贴合、RTL 右缘贴合；竖直轴对齐与书写方向无关）
    if (!autoAdjust && align) {
      const startSide = direction === 'rtl' ? align === 'end' : align === 'start'
      if (base === 'top' || base === 'bottom') {
        left = startSide ? anchorRect.left : anchorRect.right - panelRect.width
      } else {
        top = startSide ? anchorRect.top : anchorRect.bottom - panelRect.height
      }
    }

    this.anchorEl.style.top = `${top}px`
    this.anchorEl.style.left = `${left}px`
    this.anchorEl.setAttribute('data-placement', actual)
    this.setAnimOrigin(actual)
    this.positionArrow()
  }

  /** 解析 12 向 placement 为基向 + 对齐后缀；非法值回退 bottom */
  private parsePlacement(raw: string): { base: PlacementBase; align: Align } {
    const m = /^(top|bottom|left|right)(?:-(start|end))?$/.exec(raw.trim())
    if (!m) return { base: 'bottom', align: '' }
    return { base: m[1] as PlacementBase, align: (m[2] ?? '') as Align }
  }

  /** offset 偏移（px）：面板与触发器的间距，缺省 8（与 computePosition 的 GAP 一致） */
  private parseOffset(): number {
    const n = Number.parseInt(this.getAttr('offset', String(GAP)), 10)
    return Number.isFinite(n) && n >= 0 ? n : GAP
  }

  /**
   * 开合动画原点（transform-origin）随 placement 感知方向：
   * 主轴方向决定「从哪条边向外展开」（bottom 系列从顶边、top 系列从底边、left 系列从右边、right 系列从左边），
   * -start/-end 把交叉轴原点贴到对齐边，未对齐时居中。写入 --oas-origin-x/y，内层 oas-menu 通过继承消费。
   */
  private setAnimOrigin(placement: string): void {
    const base = placement.startsWith('top')
      ? 'top'
      : placement.startsWith('bottom')
        ? 'bottom'
        : placement.startsWith('left')
          ? 'left'
          : 'right'
    const align: Align = placement.endsWith('-start') ? 'start' : placement.endsWith('-end') ? 'end' : ''
    const cross = (s: string, e: string): string => (align === 'start' ? s : align === 'end' ? e : 'center')
    const originX = base === 'top' || base === 'bottom' ? cross('left', 'right') : base === 'left' ? 'right' : 'left'
    const originY = base === 'left' || base === 'right' ? cross('top', 'bottom') : base === 'top' ? 'bottom' : 'top'
    this.anchorEl?.style.setProperty('--oas-origin-x', originX)
    this.anchorEl?.style.setProperty('--oas-origin-y', originY)
  }

  /**
   * 箭头定位：箭头始终对准触发器（anchor）中心在面板交叉轴上的投影，并按面板安全边距（ARROW_PAD）夹取；
   * 面板被视口避让偏移或 -start/-end 对齐后仍指向触发器。计算偏移与 CSS 居中兜底重合时不写内联样式。
   * arrow-point-at-center 为兼容保留属性（设与不设行为一致）。12 向 placement 按 data-placement 基向判断交叉轴。
   */
  private positionArrow(): void {
    if (!this.arrowEl || !this.anchorEl || !this.anchor) return
    const show = this.getAttr('arrow', 'true') !== 'false'
    if (!show) {
      this.arrowEl.style.removeProperty('--arrow-x')
      this.arrowEl.style.removeProperty('--arrow-y')
      return
    }
    const anchorRect = this.anchor.getBoundingClientRect()
    const panelRect = this.anchorEl.getBoundingClientRect()
    const placement = this.anchorEl.getAttribute('data-placement') ?? ''
    const clamp = (v: number, max: number): number => Math.max(ARROW_PAD, Math.min(v, max))
    // 箭头宽高走 token（与 CSS 同一真源）：宿主改形状时居中判断与 clamp 边界同步跟随
    const arrowW = cssVarPx(this, '--oas-dropdown-arrow-width', 12)
    const arrowH = cssVarPx(this, '--oas-dropdown-arrow-height', 12)
    if (placement.startsWith('top') || placement.startsWith('bottom')) {
      const center = anchorRect.left + anchorRect.width / 2
      const x = clamp(center - panelRect.left - arrowW / 2, panelRect.width - ARROW_PAD - arrowW)
      const cssCenterOffset = panelRect.width / 2 - arrowW / 2
      if (Math.abs(x - cssCenterOffset) <= 0.5) {
        this.arrowEl.style.removeProperty('--arrow-x')
        this.arrowEl.style.removeProperty('--arrow-y')
        return
      }
      this.arrowEl.style.setProperty('--arrow-x', `${x}px`)
      this.arrowEl.style.removeProperty('--arrow-y')
    } else {
      const center = anchorRect.top + anchorRect.height / 2
      const y = clamp(center - panelRect.top - arrowH / 2, panelRect.height - ARROW_PAD - arrowH)
      const cssCenterOffset = panelRect.height / 2 - arrowH / 2
      if (Math.abs(y - cssCenterOffset) <= 0.5) {
        this.arrowEl.style.removeProperty('--arrow-x')
        this.arrowEl.style.removeProperty('--arrow-y')
        return
      }
      this.arrowEl.style.setProperty('--arrow-y', `${y}px`)
      this.arrowEl.style.removeProperty('--arrow-x')
    }
  }

  /**
   * 滚动/窗口尺寸变化时重定位：打开期间监听 scroll（capture 捕获嵌套容器滚动）与 resize，
   * rAF 节流；close-on-scroll 属性存在时改为滚动即关闭（fixed 定位与页面脱节时的兜底）。
   * 监听随 open 增减，断开连接由 onCleanup 移除 + disconnectedCallback 复位标记。
   */
  private syncScrollFollow(open: boolean): void {
    if (typeof window === 'undefined') return
    if (open && !this.scrollFollow) {
      this.scrollFollow = true
      window.addEventListener('scroll', this.onScroll, {
        capture: true,
        passive: true,
      })
      window.addEventListener('resize', this.onScroll)
      // visualViewport 双事件：软键盘/捏合缩放推移可视带时窗口 scroll/resize 往往不触发
      window.visualViewport?.addEventListener?.('resize', this.onVisualViewportChange)
      window.visualViewport?.addEventListener?.('scroll', this.onVisualViewportChange)
    } else if (!open && this.scrollFollow) {
      this.scrollFollow = false
      window.removeEventListener('scroll', this.onScroll, { capture: true })
      window.removeEventListener('resize', this.onScroll)
      window.visualViewport?.removeEventListener?.('resize', this.onVisualViewportChange)
      window.visualViewport?.removeEventListener?.('scroll', this.onVisualViewportChange)
    }
  }

  /** 可视带推移只重定位：不触发 close-on-scroll（那是页面滚动语义，可视带推移不是滚动） */
  private onVisualViewportChange = (): void => {
    const reposition = (): void => {
      if (this.anchorEl && this.hasAttr('open')) this.position()
    }
    if (typeof requestAnimationFrame === 'function') {
      cancelAnimationFrame(this.scrollRaf)
      this.scrollRaf = requestAnimationFrame(reposition)
    } else {
      reposition()
    }
  }

  private onScroll = (): void => {
    if (typeof requestAnimationFrame === 'function') {
      cancelAnimationFrame(this.scrollRaf)
      this.scrollRaf = requestAnimationFrame(() => this.onScrollTick())
    } else {
      this.onScrollTick()
    }
  }

  private onScrollTick(): void {
    if (!this.anchorEl || !this.hasAttr('open')) return
    if (this.hasAttr('close-on-scroll')) {
      this.writeOpenAttr(false)
    } else {
      this.position()
    }
  }

  private parseItems(): void {
    try {
      const parsed = JSON.parse(this.getAttr('items', '[]'))
      this.itemsList = Array.isArray(parsed)
        ? parsed.filter((i): i is MenuItem => i && typeof i.value === 'string')
        : []
    } catch {
      this.itemsList = []
    }
  }

  // ===== 子元素声明式通道 =====

  /**
   * 子元素通道解析层：把 light DOM 的 `<oas-dropdown-item>` / `<oas-dropdown-group>` /
   * `<oas-dropdown-divider>` 收敛为内部 items 模型（与 parseItems 单一渲染路径）。
   * 触发按钮等非载体元素不在识别清单里，天然被忽略（不会误当菜单项）。
   */
  private parseChildItems(): void {
    this.itemsList = this.parseChildLevel(this.children)
  }

  /** 解析一层子元素为 MenuItem[]（仅识别数据载体元素，其余 light DOM 内容忽略） */
  private parseChildLevel(elements: HTMLCollection | Element[]): MenuItem[] {
    const items: MenuItem[] = []
    for (const child of Array.from(elements)) {
      if (child.tagName === 'OAS-DROPDOWN-ITEM') {
        items.push(this.childToMenuItem(child))
      } else if (child.tagName === 'OAS-DROPDOWN-GROUP') {
        items.push(this.childToGroup(child))
      } else if (child.tagName === 'OAS-DROPDOWN-DIVIDER') {
        items.push({ type: 'divider' })
      }
    }
    return items
  }

  /** 单个 <oas-dropdown-item> → MenuItem（默认插槽文本为 label，属性对齐 items 字段；嵌套子元素递归为 children） */
  private childToMenuItem(el: Element): MenuItem {
    const item: MenuItem = { label: this.childLabel(el) }
    const value = el.getAttribute('value')
    if (value) item.value = value
    if (el.hasAttribute('disabled')) item.disabled = true
    if (el.hasAttribute('loading')) item.loading = true
    const icon = el.getAttribute('icon')
    if (icon) item.icon = icon
    const kind = el.getAttribute('kind')
    if (kind) item.kind = kind as MenuItemKind
    if (el.hasAttribute('danger')) item.danger = true
    const href = el.getAttribute('href')
    if (href) item.href = href
    const target = el.getAttribute('target')
    if (target) item.target = target
    const rel = el.getAttribute('rel')
    if (rel) item.rel = rel
    const leading = OASMenuItem.extractLeadingFrom(el)
    if (leading.length > 0) item.leading = leading
    const children = this.parseChildLevel(el.children)
    if (children.length > 0) item.children = children
    return item
  }

  /** 单个 <oas-dropdown-group> → 分组项（label/value 属性 + 子元素平铺 children） */
  private childToGroup(el: Element): MenuItem {
    const item: MenuItem = {
      type: 'group',
      label: el.getAttribute('label') ?? '',
    }
    const value = el.getAttribute('value')
    if (value) item.value = value
    const children = this.parseChildLevel(el.children)
    if (children.length > 0) item.children = children
    return item
  }

  /** 默认插槽 label 文本：跳过嵌套数据载体元素（其文本属于子菜单而非 label）
   *  与前置媒体节点（判定工具挂数据载体类，宿主类内不留插槽标记字面量） */
  private childLabel(el: Element): string {
    let text = ''
    for (const node of el.childNodes) {
      if (node instanceof Element) {
        const tag = node.tagName
        if (tag === 'OAS-DROPDOWN-ITEM' || tag === 'OAS-DROPDOWN-GROUP' || tag === 'OAS-DROPDOWN-DIVIDER') {
          continue
        }
        if (OASMenuItem.isLeadingNode(node)) continue
      }
      text += node.textContent ?? ''
    }
    return text.trim()
  }

  /**
   * 子元素通道观察器：只监听 light DOM 子元素（数据载体增删/属性/文本变化 → 重解析）。
   * 组件自身动作不写 light DOM，无需自引用守卫。
   */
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
      attributeFilter: [
        'value',
        'disabled',
        'loading',
        'icon',
        'kind',
        'danger',
        'href',
        'target',
        'rel',
        'label',
        'slot',
      ],
    })
    this.childObserver = observer
    this.onCleanup(() => {
      observer.disconnect()
      this.childObserver = null
    })
  }
}
