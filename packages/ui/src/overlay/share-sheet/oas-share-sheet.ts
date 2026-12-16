import { OASElement } from '@oas-ui/core/oas-element'
import { closePath } from '@oas-ui/icons/icons/close'
import { devWarn } from '../../shared/dev-warn.js'
import { subscribeSoftKeyboard } from '../../shared/soft-keyboard.js'
import { mountOverlayPortal, type OverlayPortalSession } from '../../shared/overlay-portal.js'

/**
 * oas-share-sheet —— 分享面板（底部弹出宫格渠道 + 取消/关闭）。
 *
 * 渠道由 `channels` JSON 属性声明（`[{ key, name, icon? }]`）：`icon` 为 `oas-icon`
 * 图标名（内置或宿主注册的图标）；缺省时用渠道名首字符占位。点击渠道派发
 * `oas-select`（detail `{ key, name, channel }`）后自动关闭并派发 `oas-close`。
 *
 * 属性（kebab-case）：
 * - `open`：受控显隐（在场=展开）
 * - `heading`：面板标题；缺省走 i18n `shareSheet.title`
 * - `description`：标题下方描述文案（分享说明等；缺省不渲染）
 * - `cancel-text`：取消按钮文案；缺省走 i18n `shareSheet.cancel`
 * - `channels`：渠道 JSON 数组 `[{ key, name, icon?, description? }]`；`description` 渲染在
 *   渠道名下方的描述小字；非法 JSON 忽略并告警一次
 *
 * property 通道：`channels`（get/set）——与 attribute 同一数据源，赋数组时自动 JSON
 * 序列化反射回属性（框架按 `key in el` 走 property 写入，属性通道不会丢值）。
 *
 * 方法：
 * - `show()`：展开面板（写入 open）
 * - `close(reason = 'api')`：收起面板并派发 `oas-close`
 *
 * 事件（bubbles + composed）：
 * - `oas-select`：点击渠道，detail `{ key, name, channel }`
 * - `oas-close`：关闭，detail `{ reason, key? }`（reason: cancel / close / backdrop / esc / select / api）
 *
 * 无障碍：`role="dialog"` + `aria-modal="true"` + 标题作为可读名称；打开时焦点进入
 * 首个渠道、Tab 在面板内循环、Esc 关闭、关闭后焦点回到打开前的元素。
 *
 * 软键盘感知（对齐 bottom-sheet 口径，无开关属性）：open 期间订阅软键盘内插
 * （`shared/soft-keyboard`，内插含 `offsetTop` 推起量），键盘可见时面板 `max-height`
 * 收紧到 `min(CSS 上限, 可见视口高 - 上下各 8px 安全余量)`（CSS 上限按 computed 解析，
 * 覆盖 `--oas-share-sheet-max-height` 与 80vh/80dvh 规则；无布局环境回退布局视口 80%），
 * 只收紧不放大，键盘收起/遮挡低于阈值即恢复；CSS 的 80vh/80dvh 跟浏览器工具栏不跟键盘，
 * 推挤可视区时不收紧会让头部（标题/关闭钮）被推出可视带顶。关闭 = 完全不订阅、零行为。
 */

const STYLE = `
:host {
  display: contents;
  font-family: inherit;
}
:host([hidden]) {
  display: none;
}
.backdrop {
  position: fixed;
  inset: 0;
  z-index: calc(var(--oas-z-index-base, 0) + var(--oas-z-modal, 1050));
  background: var(--oas-share-sheet-mask, var(--oas-color-overlay));
  opacity: 0;
  pointer-events: none;
  visibility: hidden;
  transition:
    opacity var(--oas-transition-base) var(--oas-ease-out),
    visibility 0s linear var(--oas-transition-base);
}
:host([open]) .backdrop {
  opacity: 1;
  pointer-events: auto;
  visibility: visible;
  transition:
    opacity var(--oas-transition-base) var(--oas-ease-out),
    visibility 0s;
}
.sheet {
  position: fixed;
  inset-inline: 0;
  inset-block-end: 0;
  z-index: calc(var(--oas-z-index-base, 0) + var(--oas-z-modal, 1050) + 1);
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  max-height: var(--oas-share-sheet-max-height, 80vh);
  padding-block-end: env(safe-area-inset-bottom, 0px);
  border-radius: var(--oas-radius-lg) var(--oas-radius-lg) 0 0;
  background: var(--oas-share-sheet-bg, var(--oas-color-bg));
  color: var(--oas-share-sheet-color, var(--oas-color-text-primary));
  box-shadow: 0 -4px 24px color-mix(in srgb, var(--oas-color-overlay) 24%, transparent);
  transform: translateY(100%);
  visibility: hidden;
  transition:
    transform var(--oas-transition-base) var(--oas-ease-out),
    visibility 0s linear var(--oas-transition-base);
}
:host([open]) .sheet {
  transform: translateY(0);
  visibility: visible;
  transition:
    transform var(--oas-transition-base) var(--oas-ease-out),
    visibility 0s;
}
/* dvh 支持时跟随动态视口（移动工具栏伸缩）；不支持的环境保留基础规则的 vh 上限 */
@supports (height: 100dvh) {
  .sheet {
    max-height: var(--oas-share-sheet-max-height, 80dvh);
  }
}
.header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--oas-space-2);
  padding: var(--oas-space-3) var(--oas-space-4) var(--oas-space-1);
}
.heading {
  margin: 0;
  font-size: var(--oas-font-size-md);
  font-weight: 600;
  color: var(--oas-color-text-primary);
}
.desc {
  margin: 0;
  padding: 0 var(--oas-space-4);
  color: var(--oas-color-text-secondary);
  font-size: var(--oas-font-size-sm);
  line-height: 1.5;
}
.desc[hidden] {
  display: none;
}
.close-btn {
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
  background: var(--oas-color-bg-elevated);
  color: var(--oas-color-text-primary);
}
.close-btn:focus-visible {
  outline: 2px solid var(--oas-focus-ring);
  outline-offset: 2px;
}
.close-btn svg {
  display: block;
  width: 1em;
  height: 1em;
}
.grid {
  display: grid;
  grid-template-columns: repeat(var(--oas-share-sheet-columns, 4), minmax(0, 1fr));
  gap: var(--oas-space-3) var(--oas-space-2);
  overflow-y: auto;
  padding: var(--oas-space-3) var(--oas-space-4);
  overscroll-behavior: contain;
}
.channel {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--oas-space-2);
  padding: var(--oas-space-2) var(--oas-space-1);
  border: none;
  border-radius: var(--oas-radius-md);
  background: transparent;
  color: var(--oas-color-text-primary);
  font: inherit;
  font-size: var(--oas-font-size-sm);
  cursor: pointer;
}
.channel:hover {
  background: var(--oas-color-bg-elevated);
}
.channel:focus-visible {
  outline: 2px solid var(--oas-focus-ring);
  outline-offset: -2px;
}
.channel-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border-radius: var(--oas-radius-md);
  background: var(--oas-share-sheet-channel-bg, var(--oas-color-bg-elevated));
  color: var(--oas-share-sheet-channel-color, var(--oas-color-text-primary));
  font-size: var(--oas-font-size-lg);
}
.channel-icon oas-icon {
  font-size: var(--oas-font-size-lg);
}
.channel-name {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  line-height: 1.3;
}
.channel-desc {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--oas-color-text-secondary);
  font-size: var(--oas-font-size-xs);
  line-height: 1.3;
}
.channel-desc[hidden] {
  display: none;
}
.cancel {
  flex-shrink: 0;
  margin-block-start: var(--oas-space-1);
  padding: var(--oas-space-3) var(--oas-space-4);
  border: none;
  border-block-start: 1px solid var(--oas-color-border);
  background: transparent;
  color: var(--oas-color-text-secondary);
  font: inherit;
  font-size: var(--oas-font-size-md);
  cursor: pointer;
}
.cancel:hover {
  color: var(--oas-color-text-primary);
  background: var(--oas-color-bg-elevated);
}
.cancel:focus-visible {
  outline: 2px solid var(--oas-focus-ring);
  outline-offset: -2px;
}
.empty {
  padding: var(--oas-space-5);
  color: var(--oas-color-text-secondary);
  font-size: var(--oas-font-size-sm);
  text-align: center;
}
`

export interface ShareSheetChannel {
  key: string
  name: string
  icon?: string
  /** 渠道描述小字（渲染在渠道名下方；缺省不渲染） */
  description?: string
}

type CloseReason = 'cancel' | 'close' | 'backdrop' | 'esc' | 'select' | 'api'

const FOCUSABLE_RE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'

/**
 * 键盘/捏合缩放推挤可视区时面板上限在可见视口上下各留的安全余量（px）。
 * 口径与 bottom-sheet 的 `KEYBOARD_SAFE_MARGIN` 一致：面板带圆角与上投影，贴边会吃掉视觉留白；
 * 上下各留一份，故有效上限 = 可见视口高 - 2 × 余量。
 */
const SHARE_KEYBOARD_SAFE_MARGIN = 8

const warnedChannels = new Set<string>()

export class OASShareSheet extends OASElement {
  static override get observedAttributes(): string[] {
    return ['open', 'portal', 'heading', 'description', 'cancel-text', 'channels']
  }

  private sheetEl: HTMLElement | null = null
  /** portal 搬运单元：backdrop + sheet 的公共包裹（两者一体移入 portal，防 backdrop 在捕获祖先下被包含块改写） */
  private overlayRoot: HTMLElement | null = null
  /** portal 会话：默认开启——分享面板移入 body 级宿主，规避捕获祖先的 fixed 包含块改写；`portal="off"` 回退原位 */
  private portalSession: OverlayPortalSession | null = null
  private headingEl: HTMLElement | null = null
  private descEl: HTMLElement | null = null
  private gridEl: HTMLElement | null = null
  private cancelEl: HTMLButtonElement | null = null
  private closeEl: HTMLButtonElement | null = null
  /**
   * 解析后的渠道列表。刻意不叫 `channels`：同名实例字段会成为 own property，
   * Vue 的 `'channels' in el` 判定会把静态 attribute 走 property 赋值，随后 update()
   * 又用属性解析结果覆盖字段 → 数组写入被静默丢弃（空态）。读写通道统一走下方访问器。
   */
  private channelList: ShareSheetChannel[] = []
  private lastChannelsRaw: string | null = null
  private wasOpen = false
  private returnFocus: HTMLElement | null = null
  /** 软键盘内插（px，0 = 键盘未生效）：>0 表示面板上限已被可见视口收紧（对齐 bottom-sheet 口径） */
  private keyboardInset = 0
  /** 软键盘订阅清理句柄（open 态持有，关闭/断连退订） */
  private releaseKeyboard: (() => void) | null = null

  private onKeyboardChange = (inset: number, visible: boolean): void => {
    const next = visible ? inset : 0
    if (next === this.keyboardInset) return
    this.keyboardInset = next
    this.syncMaxHeight()
  }

  /** 键盘感知订阅定态（幂等）：open 才持有订阅——订阅即回调一次当前内插（打开时键盘已在也能立刻收紧） */
  private syncKeyboardAware(): void {
    if (!this.hasAttribute('open')) {
      this.releaseKeyboardAware()
      return
    }
    if (this.releaseKeyboard) return
    this.releaseKeyboard = subscribeSoftKeyboard(this.onKeyboardChange)
  }

  /** 退订并清内插（关闭 / 断连都走这里，幂等） */
  private releaseKeyboardAware(): void {
    this.releaseKeyboard?.()
    this.releaseKeyboard = null
    this.keyboardInset = 0
  }

  /** 可见视口高度（px）：优先 visualViewport（键盘/工具栏后的真实可见区），回退布局视口 */
  private visibleHeight(): number {
    const viewport = window.visualViewport
    if (viewport && viewport.height > 0) return viewport.height
    return window.innerHeight
  }

  /**
   * 同步面板 max-height 有效值：键盘/推挤可视区可见（内插 > 0）时收紧到
   * `min(CSS 声明上限, 可见视口高 - 上下各 8px 安全余量)`，恢复时清内联回到 CSS 缺省
   * （80vh/80dvh 规则）。CSS 的 vh/dvh 跟的是浏览器工具栏，软键盘弹出与捏合缩放把可视带
   * 推移时不感知——底部弹出面板的头部（标题/关闭钮）会被推出可视带顶，只能从 JS 侧按内插
   * 收紧；同时只收紧不放宽：宿主 `--oas-share-sheet-max-height` 更小时保持原上限。
   */
  private syncMaxHeight(): void {
    const sheet = this.sheetEl
    if (!sheet) return
    if (this.keyboardInset <= 0) {
      sheet.style.maxHeight = ''
      return
    }
    // 先清内联再量声明上限：computed 读的是 CSS 规则（80vh/80dvh 与宿主变量覆盖），
    // 保留上一轮收紧内联会把旧上限当成声明值，键盘部分收起后无法回弹
    sheet.style.maxHeight = ''
    const limit = Math.max(0, this.visibleHeight() - SHARE_KEYBOARD_SAFE_MARGIN * 2)
    const declared = this.declaredCapPx()
    sheet.style.maxHeight = `${Math.round(declared == null ? limit : Math.min(declared, limit))}px`
  }

  /**
   * 声明的 CSS 上限换算成 px（`null` = 无声明上限，调用侧只用可见带 limit）：
   * - computed 为 `none` / 空串 → `null`（不限制，不能落回 80% 猜测值把面板夹小）；
   * - px → 解析数值；`%` → 按布局视口高折算（fixed 包含块为视口，Chromium 对 `50%` 保留百分比）；
   * - 其余非 px 未解析值（calc/rem 等）：若宿主显式设了 `--oas-share-sheet-max-height` 则
   *   回退 `null`（只按可见带收紧，不猜 0.8 放大）；未设自定义变量时按 CSS 缺省
   *   80vh/80dvh 的布局视口 80% 回退（无布局环境/ happy-dom 不解析 dvh 的兜底）。
   */
  private declaredCapPx(): number | null {
    const sheet = this.sheetEl
    const layout = typeof window !== 'undefined' ? window.innerHeight : 0
    if (sheet && typeof getComputedStyle === 'function') {
      const cs = getComputedStyle(sheet)
      const raw = cs.maxHeight.trim()
      if (raw === '' || raw === 'none') return null
      const px = /^(\d+(?:\.\d+)?)px$/.exec(raw)
      if (px) return Number.parseFloat(px[1]!)
      const pct = /^(\d+(?:\.\d+)?)%$/.exec(raw)
      if (pct) return (layout * Number.parseFloat(pct[1]!)) / 100
      const custom = cs.getPropertyValue?.('--oas-share-sheet-max-height').trim() ?? ''
      return custom !== '' ? null : layout * 0.8
    }
    return layout * 0.8
  }

  private template(): string {
    return `
      <style>${STYLE}</style>
      <div class="overlay-root">
        <div class="backdrop" part="backdrop" aria-hidden="true"></div>
        <div class="sheet" part="sheet" role="dialog" aria-modal="true">
          <div class="header">
            <h2 class="heading" part="heading"></h2>
            <button class="close-btn" part="close" type="button"><svg viewBox="0 0 16 16" aria-hidden="true">${closePath}</svg></button>
          </div>
          <p class="desc" part="description" hidden></p>
          <div class="grid" part="grid" role="group"></div>
          <button class="cancel" part="cancel" type="button"></button>
        </div>
      </div>
    `
  }

  /**
   * 渠道列表（property 通道）：读取当前解析结果；写入数组时序列化为 JSON 反射到
   * `channels` 属性，字符串按属性通道原样写入（非法 JSON 由解析侧告警忽略）。
   * @apiProperty 渠道列表：等价 `channels` 属性的解析结果；赋数组时自动序列化反射
   */
  get channels(): ShareSheetChannel[] {
    return this.resolveChannels()
  }
  set channels(value: ShareSheetChannel[] | string) {
    if (typeof value === 'string') {
      this.setAttribute('channels', value)
      return
    }
    if (!Array.isArray(value)) return
    this.setAttribute('channels', JSON.stringify(value))
  }

  private bind(): void {
    this.overlayRoot = this.shadow.querySelector<HTMLElement>('.overlay-root')
    this.sheetEl = this.shadow.querySelector<HTMLElement>('.sheet')
    this.headingEl = this.shadow.querySelector<HTMLElement>('.heading')
    this.descEl = this.shadow.querySelector<HTMLElement>('.desc')
    this.gridEl = this.shadow.querySelector<HTMLElement>('.grid')
    this.cancelEl = this.shadow.querySelector<HTMLButtonElement>('.cancel')
    this.closeEl = this.shadow.querySelector<HTMLButtonElement>('.close-btn')

    this.shadow.querySelector('.backdrop')?.addEventListener('click', () => this.requestClose('backdrop'))
    this.closeEl?.addEventListener('click', () => this.requestClose('close'))
    this.cancelEl?.addEventListener('click', () => this.requestClose('cancel'))
    this.gridEl?.addEventListener('click', (e) => this.onGridClick(e))
    this.shadow.addEventListener('keydown', (e) => this.onKey(e as KeyboardEvent))
  }

  protected override render(): void {
    this.shadow.innerHTML = this.template()
    this.bind()
    this.update()
  }

  /** 命令式展开（与写入 open 属性等价） */
  show(): void {
    this.setAttribute('open', '')
  }

  /** 命令式收起；reason 透出到 oas-close，便于宿主区分来源 */
  close(reason: CloseReason = 'api'): void {
    this.requestClose(reason)
  }

  private requestClose(reason: CloseReason, key?: string): void {
    if (!this.hasAttribute('open')) return
    this.removeAttribute('open')
    this.emit('close', key === undefined ? { reason } : { reason, key })
  }

  private onGridClick(e: Event): void {
    const target = (e.target as HTMLElement | null)?.closest?.('button.channel') as HTMLButtonElement | null
    if (!target) return
    const index = Number(target.dataset.index)
    const channel = this.channelList[index]
    if (!channel) return
    this.emit('select', { key: channel.key, name: channel.name, channel })
    this.requestClose('select', channel.key)
  }

  private onKey(e: KeyboardEvent): void {
    if (!this.hasAttribute('open')) return
    if (e.key === 'Escape') {
      // IME 组合期的 Esc 用于取消组词，不关闭浮层
      if (e.isComposing) return
      // 开态真实关闭即消费：preventDefault + stopPropagation（事件不再传给底层 modal/drawer）
      e.preventDefault()
      e.stopPropagation()
      this.requestClose('esc')
      return
    }
    if (e.key === 'Tab') this.trapFocus(e)
  }

  private getFocusables(): HTMLElement[] {
    const sheet = this.sheetEl
    if (!sheet) return []
    return [...sheet.querySelectorAll<HTMLElement>(FOCUSABLE_RE)]
  }

  private trapFocus(e: KeyboardEvent): void {
    const focusables = this.getFocusables()
    if (focusables.length === 0) return
    const first = focusables[0]!
    const last = focusables[focusables.length - 1]!
    const root = this.getRootNode()
    const active = root instanceof ShadowRoot ? (root.activeElement as HTMLElement | null) : document.activeElement
    if (e.shiftKey && active === first) {
      e.preventDefault()
      last.focus()
      return
    }
    if (!e.shiftKey && active === last) {
      e.preventDefault()
      first.focus()
    }
  }

  /** 解析 channels JSON：数组、每项 key/name 为非空字符串；非法项跳过（按原始字符串缓存） */
  private resolveChannels(): ShareSheetChannel[] {
    const raw = this.getAttr('channels', '')
    if (raw === this.lastChannelsRaw) return this.channelList
    this.lastChannelsRaw = raw
    this.channelList = this.parseChannels(raw)
    return this.channelList
  }

  private parseChannels(raw: string): ShareSheetChannel[] {
    if (raw.trim() === '') return []
    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      if (!warnedChannels.has(raw)) {
        warnedChannels.add(raw)
        devWarn(
          '[oas-share-sheet] channels 不是合法 JSON 数组，已忽略；示例：[{"key":"copy","name":"复制链接","icon":"copy"}]',
        )
      }
      return []
    }
    if (!Array.isArray(parsed)) {
      if (!warnedChannels.has(raw)) {
        warnedChannels.add(raw)
        devWarn('[oas-share-sheet] channels 必须是数组，已忽略')
      }
      return []
    }
    const out: ShareSheetChannel[] = []
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue
      const value = item as Record<string, unknown>
      const key = typeof value.key === 'string' ? value.key.trim() : ''
      const name = typeof value.name === 'string' ? value.name.trim() : ''
      if (key === '' || name === '') continue
      const icon = typeof value.icon === 'string' && value.icon.trim() !== '' ? value.icon.trim() : undefined
      const description =
        typeof value.description === 'string' && value.description.trim() !== '' ? value.description.trim() : undefined
      out.push({ key, name, ...(icon !== undefined && { icon }), ...(description !== undefined && { description }) })
    }
    return out
  }

  private renderChannels(): void {
    const grid = this.gridEl
    if (!grid) return
    grid.replaceChildren()
    if (this.channelList.length === 0) {
      const empty = document.createElement('div')
      empty.className = 'empty'
      empty.textContent = this.t('shareSheet.empty')
      grid.appendChild(empty)
      return
    }
    this.channelList.forEach((channel, index) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'channel'
      button.setAttribute('part', 'channel')
      button.dataset.index = String(index)
      button.dataset.key = channel.key

      const iconWrap = document.createElement('span')
      iconWrap.className = 'channel-icon'
      iconWrap.setAttribute('aria-hidden', 'true')
      if (channel.icon) {
        const icon = document.createElement('oas-icon')
        icon.setAttribute('name', channel.icon)
        icon.setAttribute('size', '24')
        iconWrap.appendChild(icon)
      } else {
        iconWrap.textContent = channel.name.slice(0, 1)
      }

      const label = document.createElement('span')
      label.className = 'channel-name'
      label.textContent = channel.name

      const desc = document.createElement('span')
      desc.className = 'channel-desc'
      desc.setAttribute('part', 'channel-desc')
      desc.textContent = channel.description ?? ''
      desc.hidden = channel.description == null || channel.description === ''

      button.append(iconWrap, label, desc)
      grid.appendChild(button)
    })
  }

  /** portal 开关 */
  private portalOn(): boolean {
    return this.getAttr('portal', 'on').trim().toLowerCase() !== 'off'
  }
  private syncPortalSession(): void {
    const want = this.hasAttr('open') && this.portalOn()
    if (!want) {
      this.portalSession?.destroy()
      this.portalSession = null
      return
    }
    const moved = this.overlayRoot ?? this.sheetEl
    if (!moved) return
    if (this.portalSession) {
      if (this.portalSession.host.shadowRoot?.contains(moved)) {
        this.portalSession.forwardVars()
        return
      }
      this.portalSession.destroy()
      this.portalSession = null
    }
    const session = mountOverlayPortal({
      component: 'share-sheet',
      style: STYLE,
      panel: moved,
      owner: this,
      zIndex: 'calc(var(--oas-z-index-base, 0) + var(--oas-z-modal, 1050))',
      // open 镜像：STYLE 的 `:host([open]) .sheet` / `:host([open]) .backdrop` 规则在
      // portal shadow 以宿主 div 为 :host——无镜像则抽屉/遮罩显隐失明
      mirrorHostAttrs: ['dir', 'open'],
      inheritContext: true,
    })
    if (!session) return
    this.portalSession = session
    // keydown 通道扩 portal 宿主：shadow 内监听在面板搬移后收不到 Esc/Tab（trap 失效）
    session.host.addEventListener('keydown', (e) => this.onKey(e as KeyboardEvent))
  }
  override disconnectedCallback(): void {
    // open 态断连回收 portal 会话（不留孤儿宿主）+ 退软键盘订阅（不留全局 vv 监听）
    this.portalSession?.destroy()
    this.portalSession = null
    this.releaseKeyboardAware()
    super.disconnectedCallback()
  }

  protected override update(): void {
    const heading = this.getAttr('heading', '').trim() || this.t('shareSheet.title')
    if (this.headingEl) this.headingEl.textContent = heading
    if (this.descEl) {
      const description = this.getAttr('description', '').trim()
      this.descEl.textContent = description
      this.descEl.hidden = description === ''
    }
    if (this.sheetEl) this.sheetEl.setAttribute('aria-label', heading)
    if (this.gridEl) this.gridEl.setAttribute('aria-label', heading)
    if (this.cancelEl) {
      this.cancelEl.textContent = this.getAttr('cancel-text', '').trim() || this.t('shareSheet.cancel')
    }
    if (this.closeEl) this.closeEl.setAttribute('aria-label', this.t('shareSheet.close'))

    this.channelList = this.resolveChannels()
    this.renderChannels()

    const open = this.hasAttribute('open')
    // 键盘感知先于显隐/portal 同步：订阅即回调一次当前内插，键盘已在时上限先收紧再落位
    this.syncKeyboardAware()
    this.syncMaxHeight()
    // 会话同步先行：面板落位 portal 宿主后再移焦（跨 shadow 搬移会丢焦点——
    // 先聚焦后搬移的顺序会把焦点丢到 body，键盘/读屏用户打开即失焦）
    this.syncPortalSession()
    if (open && !this.wasOpen) {
      const active = document.activeElement
      this.returnFocus = active instanceof HTMLElement && active !== this ? active : null
      const first = this.gridEl?.querySelector<HTMLElement>('button.channel')
      ;(first ?? this.closeEl)?.focus()
    } else if (!open && this.wasOpen) {
      const target = this.returnFocus
      this.returnFocus = null
      if (target && target.isConnected) target.focus()
    }
    this.wasOpen = open
  }
}
