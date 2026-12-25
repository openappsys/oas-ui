import { OASElement } from '@oas-ui/core/oas-element'
import { closePath } from '@oas-ui/icons/icons/close'
import { mountOverlayPortal, type OverlayPortalSession } from '../../shared/overlay-portal.js'
import { pushEscapeLayer } from '../../shared/overlay-stack.js'

/**
 * oas-curtain —— 幕帘（进入后一次性全屏浮层）。
 *
 * 首次挂载时读取本地记忆：未关闭过则自动展开；用户关闭后写入记忆，后续进入不再弹出。
 * 宿主也可直接用 `open` 属性控制显隐（受控通道优先于自动判定）。
 *
 * 属性（kebab-case）：
 * - `open`：受控显隐（在场=展开；宿主写入时静默，不派发事件）
 * - `storage-key`：本地记忆键（默认 `oas-curtain`）；同一 key 多个实例共享「已关闭」状态
 * - `persist`：值布尔，缺省/任意非 `"false"` 值 = 记住关闭；`"false"` = 不写本地记忆、每次进入都弹
 * - `heading`：标题；缺省为空（用默认插槽承载自定义内容）
 * - `mask-closable`：布尔，存在时点击内容区外的遮罩可关闭（默认只能点关闭按钮 / Esc）
 *
 * 方法：
 * - `show()`：强制展开（不清理本地记忆）
 * - `close(reason = 'api')`：关闭并写入本地记忆（persist 生效时），派发 `oas-close`
 * - `reset()`：清除本地记忆（下次进入重新弹出；不改变当前显隐）
 *
 * 事件（bubbles + composed）：
 * - `oas-close`：关闭，detail `{ reason }`（button / esc / backdrop / api）
 *
 * 无障碍：`role="dialog"` + `aria-modal="true"` + 标题或 i18n 兜底可读名称；
 * 打开时焦点进入关闭按钮、Tab 在面板内循环、Esc 经共享 Esc 层栈逐层退出
 * （插槽内 popover 等浮层先收、curtain 保持；IME 组合态不关）、关闭后焦点回到原处。
 */

const STYLE = `
:host {
  display: block;
  font-family: inherit;
}
:host([hidden]) {
  display: none;
}
:host(:not([open])) {
  display: none;
}
.curtain {
  position: fixed;
  inset: 0;
  z-index: calc(var(--oas-z-index-base, 0) + var(--oas-z-modal, 1050) + 2);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--oas-space-4);
  background: var(--oas-curtain-bg, var(--oas-color-bg));
  color: var(--oas-curtain-color, var(--oas-color-text-primary));
  overflow-y: auto;
  animation: oas-curtain-in var(--oas-curtain-duration, var(--oas-transition-base)) var(--oas-ease-out) both;
}
@keyframes oas-curtain-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}
.panel {
  position: relative;
  box-sizing: border-box;
  width: 100%;
  max-width: var(--oas-curtain-max-width, 420px);
  padding: var(--oas-space-6) var(--oas-space-4) var(--oas-space-4);
  border-radius: var(--oas-radius-lg);
  background: var(--oas-curtain-panel-bg, var(--oas-color-bg-elevated));
  color: var(--oas-curtain-color, var(--oas-color-text-primary));
  box-shadow: 0 8px 32px color-mix(in srgb, var(--oas-color-overlay) 28%, transparent);
}
.heading {
  margin: 0 0 var(--oas-space-3);
  font-size: var(--oas-font-size-lg);
  font-weight: 600;
  color: var(--oas-curtain-color, var(--oas-color-text-primary));
}
.heading[hidden] {
  display: none;
}
.body {
  color: var(--oas-curtain-color, var(--oas-color-text-primary));
  font-size: var(--oas-font-size-md);
  line-height: 1.6;
}
.close-btn {
  position: absolute;
  inset-block-start: var(--oas-space-2);
  inset-inline-end: var(--oas-space-2);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: var(--oas-space-1);
  border: none;
  border-radius: var(--oas-radius-sm);
  background: transparent;
  color: var(--oas-color-text-secondary);
  cursor: pointer;
}
.close-btn:hover {
  background: var(--oas-color-bg);
  color: var(--oas-color-text-primary);
}
.close-btn:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
.close-btn svg {
  display: block;
  width: 1em;
  height: 1em;
}
@media (prefers-reduced-motion: reduce) {
  .curtain {
    animation: none;
  }
}
@media (forced-colors: active) {
  /* 强制色下 box-shadow 被 UA 弃用：焦点环回退系统色实线 outline（WCAG 2.4.7） */
  .close-btn:focus-visible {
    outline: 1px solid CanvasText;
    box-shadow: none;
  }

`

type CloseReason = 'button' | 'esc' | 'backdrop' | 'api'

const FOCUSABLE_RE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'

// 模块级打开序登记：active 判「栈顶可见 curtain」——多层帷幕同开时 Esc 只关最上层
// （与共享 Esc 层栈 LIFO 一致，断连重连乱序再压栈的场景兜底）。
const openCurtains: OASCurtain[] = []

export class OASCurtain extends OASElement {
  static override get observedAttributes(): string[] {
    return ['open', 'portal', 'storage-key', 'persist', 'auto', 'heading', 'mask-closable']
  }

  private curtainEl: HTMLElement | null = null
  /** portal 会话：默认开启——帷幕移入 body 级宿主，规避捕获祖先的 fixed 包含块改写；`portal="off"` 回退原位 */
  private portalSession: OverlayPortalSession | null = null
  private panelEl: HTMLElement | null = null
  private headingEl: HTMLElement | null = null
  private closeEl: HTMLButtonElement | null = null
  private evaluated = false
  private wasOpen = false
  private returnFocus: HTMLElement | null = null
  /** 共享 Esc 层释放句柄（开态压栈 / 关态与断连释放；幂等） */
  private releaseEscapeLayer: (() => void) | null = null

  private template(): string {
    return `
      <style>${STYLE}</style>
      <div class="curtain" part="curtain">
        <div class="panel" part="panel" role="dialog" aria-modal="true">
          <button class="close-btn" part="close" type="button"><svg viewBox="0 0 16 16" aria-hidden="true">${closePath}</svg></button>
          <h2 class="heading" part="heading" hidden></h2>
          <div class="body" part="body"><slot></slot></div>
        </div>
      </div>
    `
  }

  private bind(): void {
    this.curtainEl = this.shadow.querySelector<HTMLElement>('.curtain')
    this.panelEl = this.shadow.querySelector<HTMLElement>('.panel')
    this.headingEl = this.shadow.querySelector<HTMLElement>('.heading')
    this.closeEl = this.shadow.querySelector<HTMLButtonElement>('.close-btn')
    this.closeEl?.addEventListener('click', () => this.requestClose('button'))
    this.curtainEl?.addEventListener('click', (e) => {
      if (!this.hasAttribute('mask-closable')) return
      const target = e.target as Node | null
      if (target && this.panelEl && this.panelEl.contains(target)) return
      this.requestClose('backdrop')
    })
    this.shadow.addEventListener('keydown', (e) => this.onKey(e as KeyboardEvent))
  }

  protected override render(): void {
    this.shadow.innerHTML = this.template()
    this.bind()
    this.update()
  }

  /** 本地记忆键（空值回落默认键） */
  private resolveStorageKey(): string {
    return this.getAttr('storage-key', '').trim() || 'oas-curtain'
  }

  /** persist 值布尔：缺省为真，"false" 为关 */
  private shouldPersist(): boolean {
    if (!this.hasAttribute('persist')) return true
    return this.getAttr('persist', '') !== 'false'
  }

  private wasDismissed(): boolean {
    if (!this.shouldPersist()) return false
    try {
      return window.localStorage.getItem(this.resolveStorageKey()) === '1'
    } catch {
      return false
    }
  }

  private rememberDismissed(): void {
    if (!this.shouldPersist()) return
    try {
      window.localStorage.setItem(this.resolveStorageKey(), '1')
    } catch {
      // 隐私模式 / 禁用存储：忽略持久化失败，不影响本次关闭
    }
  }

  /** 首次挂载自动判定（本地记忆未关闭则展开）；之后的开关完全由 open 属性驱动 */
  private evaluateAutoOpen(): void {
    if (this.evaluated) return
    this.evaluated = true
    if (this.hasAttribute('open')) return
    if (this.getAttr('auto', '') === 'false') return
    if (this.wasDismissed()) return
    this.setAttribute('open', '')
  }

  /** 命令式展开（不清理本地记忆） */
  show(): void {
    this.setAttribute('open', '')
  }

  /** 命令式关闭：写本地记忆并派发 oas-close */
  close(reason: CloseReason = 'api'): void {
    this.requestClose(reason)
  }

  /** 清除本地记忆（下次进入重新弹出）；不改变当前显隐 */
  reset(): void {
    try {
      window.localStorage.removeItem(this.resolveStorageKey())
    } catch {
      // 同 rememberDismissed：存储不可用不影响当前状态
    }
  }

  private requestClose(reason: CloseReason): void {
    if (!this.hasAttribute('open')) return
    this.removeAttribute('open')
    this.rememberDismissed()
    this.emit('close', { reason })
  }

  /**
   * 本地 keydown 只负责 Tab 焦点陷阱；Esc 不在本地拦截——curtain 是 role=dialog
   * aria-modal 模态浮层，Esc 归属权走共享 Esc 层栈逐层退出（开态压栈，见 armEscapeLayer）：
   * 焦点落在插槽内组件（如 popover 触发器）时，第一次 Esc 先关最上层弹层、curtain 保持，
   * 第二次 Esc 才关 curtain；IME 组合态由层栈守卫不关。此前 shadow 本地无条件拦截会
   * 吞掉插槽内组件的 Esc（误关 curtain、弹层悬空）。
   */
  private onKey(e: KeyboardEvent): void {
    if (!this.hasAttribute('open')) return
    if (e.key === 'Tab') this.trapFocus(e)
  }

  /**
   * 压入共享 Esc 层（update 打开瞬间调用；幂等）。断连态（isConnected=false）不压——
   * attributeChangedCallback 在断连后仍会跑 update，压入幽灵层会吞掉后续 Esc。
   *
   * 层栈（shared/overlay-stack）是文档级 Esc 唯一收口点、LIFO 顺序：curtain 开态压栈后，
   * 晚于 curtain 打开的浮层（插槽内 popover 等）先于本层收到 Esc；curtain 无 veto
   * （active 已判开态，requestClose 必真实关闭），消费后不穿透底层。
   */
  private armEscapeLayer(): void {
    if (this.releaseEscapeLayer) return
    if (!this.isConnected) return
    if (!openCurtains.includes(this)) openCurtains.push(this)
    this.releaseEscapeLayer = pushEscapeLayer({
      name: 'curtain',
      active: () => this.hasAttribute('open') && openCurtains[openCurtains.length - 1] === this,
      handle: () => {
        this.requestClose('esc')
        return true
      },
    })
  }

  /** 释放共享 Esc 层（幂等；同步移出打开序登记，便于重开后重新压栈到栈顶） */
  private disarmEscapeLayer(): void {
    this.releaseEscapeLayer?.()
    this.releaseEscapeLayer = null
    const i = openCurtains.indexOf(this)
    if (i >= 0) openCurtains.splice(i, 1)
  }

  /**
   * 可聚焦元素（Tab 循环域）：shadow 面板内（关闭按钮等）+ 扁平化的默认插槽内容。
   * 插槽里的链接/按钮在 light DOM，`panel.querySelectorAll` 看不到——只查 shadow 时
   * Tab 会被死死锁在关闭按钮上，宿主编排的弹窗内容键盘不可达。
   * 顺序即扁平树顺序：关闭按钮在面板最前，插槽内容随后。
   */
  private getFocusables(): HTMLElement[] {
    const panel = this.panelEl
    if (!panel) return []
    // 三处查询：面板内部 + portal 宿主 light（桥接态插槽）；portal 态不查宿主 light——
    // 未桥接的迟到节点不渲染也不可聚焦，混入会污染 Tab 循环域端点
    return [
      ...panel.querySelectorAll<HTMLElement>(FOCUSABLE_RE),
      ...(this.portalSession
        ? [...this.portalSession.host.querySelectorAll<HTMLElement>(FOCUSABLE_RE)]
        : [...this.querySelectorAll<HTMLElement>(FOCUSABLE_RE)]),
    ]
  }

  /** 当前焦点元素：优先 shadow 内部（聚焦在 shadow 内时 document.activeElement 会重定向为宿主） */
  private activeElement(): HTMLElement | null {
    const inner = this.shadow.activeElement
    if (inner instanceof HTMLElement) return inner
    const portalInner = this.portalSession?.host.shadowRoot?.activeElement
    if (portalInner instanceof HTMLElement) return portalInner
    const outer = document.activeElement
    return outer instanceof HTMLElement ? outer : null
  }

  private trapFocus(e: KeyboardEvent): void {
    const focusables = this.getFocusables()
    if (focusables.length === 0) return
    const first = focusables[0]!
    const last = focusables[focusables.length - 1]!
    const active = this.activeElement()
    if (e.shiftKey && (active === first || active === this)) {
      e.preventDefault()
      last.focus()
      return
    }
    if (!e.shiftKey && active === last) {
      e.preventDefault()
      first.focus()
    }
  }

  /** portal 开关：缺省开启；`portal="off"`（大小写不敏感）回退原位 */
  private portalOn(): boolean {
    return this.getAttr('portal', 'on').trim().toLowerCase() !== 'off'
  }

  /** portal 会话同步（open → 帷幕移入宿主；收起/off → 拆会话还原） */
  private syncPortalSession(): void {
    const want = this.hasAttr('open') && this.portalOn()
    if (!want) {
      this.portalSession?.destroy()
      this.portalSession = null
      return
    }
    if (!this.curtainEl) return
    if (this.portalSession) {
      if (this.portalSession.host.shadowRoot?.contains(this.curtainEl)) {
        this.portalSession.forwardVars()
        // open 期间宿主侧新增的插槽内容补桥接（幂等：已桥接节点原地不动）
        this.portalSession.bridgeSlots()
        return
      }
      this.portalSession.destroy()
      this.portalSession = null
    }
    const session = mountOverlayPortal({
      component: 'curtain',
      style: STYLE,
      panel: this.curtainEl,
      owner: this,
      zIndex: 'calc(var(--oas-z-index-base, 0) + var(--oas-z-modal, 1050) + 2)',
      // open/hidden 镜像：STYLE 的 `:host(:not([open]))` / `:host([hidden])` 在 portal shadow
      // 以宿主 div 为 :host——无镜像则宿主被 display:none，帷幕整体不可见
      mirrorHostAttrs: ['dir', 'open', 'hidden'],
      // 默认 slot 桥接：面板搬移后 slot 投影宿主 light 内容（不桥接则帷幕内容黑洞）
      slotSelector: ':scope > *',
      inheritContext: true,
    })
    if (!session) return
    this.portalSession = session
    // keydown 通道扩 portal 宿主：shadow 内监听在面板搬移后收不到 Tab（trap 失效）；
    // Esc 不走本地通道（共享 Esc 层栈收口，见 onKey/armEscapeLayer 注释）
    session.host.addEventListener('keydown', (e) => this.onKey(e as KeyboardEvent))
  }

  /** 面板内后代查询（双位置） */
  private panelQuery<T extends Element = Element>(selector: string): T | null {
    return (
      this.shadow.querySelector<T>(selector) ?? this.portalSession?.host.shadowRoot?.querySelector<T>(selector) ?? null
    )
  }

  override disconnectedCallback(): void {
    // open 态断连回收 portal 会话与 Esc 层（不留孤儿宿主/幽灵层）
    this.portalSession?.destroy()
    this.portalSession = null
    this.disarmEscapeLayer()
    super.disconnectedCallback()
  }

  /**
   * 断开重连：打开态补压 Esc 层——update() 的开关迁移分支被 wasOpen=true 跳过，
   * 不补则重连后 Esc 永久失效（armEscapeLayer 幂等，已压栈时为空操作）。
   */
  protected override onReconnect(): void {
    if (this.hasAttribute('open')) this.armEscapeLayer()
  }

  protected override update(): void {
    this.evaluateAutoOpen()

    const heading = this.getAttr('heading', '').trim()
    if (this.headingEl) {
      this.headingEl.textContent = heading
      this.headingEl.hidden = heading === ''
    }
    if (this.panelEl) this.panelEl.setAttribute('aria-label', heading || this.t('curtain.label'))
    if (this.closeEl) this.closeEl.setAttribute('aria-label', this.t('curtain.close'))

    const open = this.hasAttribute('open')
    // 会话同步先行：聚焦动作必须在面板落位之后（跨 shadow 搬移会丢焦点）
    this.syncPortalSession()
    if (open && !this.wasOpen) {
      const active = document.activeElement
      this.returnFocus = active instanceof HTMLElement && active !== this ? active : null
      this.closeEl?.focus()
      // 开态压入共享 Esc 层（Esc 逐层退出的归属权，见 armEscapeLayer 注释）
      this.armEscapeLayer()
    } else if (!open && this.wasOpen) {
      // 关态先释放 Esc 层再回焦（层栈不再响应 Esc）
      this.disarmEscapeLayer()
      const target = this.returnFocus
      this.returnFocus = null
      if (target && target.isConnected) target.focus()
    }
    this.wasOpen = open
  }
}
