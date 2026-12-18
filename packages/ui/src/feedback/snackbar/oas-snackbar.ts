import { isImeKeyEvent } from '@oas-ui/core/ime'
import { OASElement } from '@oas-ui/core/oas-element'
import { hasActiveEscapeLayer } from '../../shared/overlay-stack.js'

const STYLE = `
:host {
  display: block;
  font-family: inherit;
}
:host([hidden]) {
  display: none;
}
.box {
  position: fixed;
  left: 50%;
  transform: translate(-50%, 0);
  z-index: calc(var(--oas-z-index-base, 0) + var(--oas-z-message, 1060));
  display: flex;
  align-items: center;
  gap: var(--oas-space-3);
  padding: var(--oas-space-2) var(--oas-space-4);
  border-radius: var(--oas-radius-md);
  background: var(--oas-color-bg-elevated);
  /* 磨砂玻璃接线（容器级 surface）：变量缺省时零影响 */
  -webkit-backdrop-filter: var(--oas-glass-blur, none);
  backdrop-filter: var(--oas-glass-blur, none);
  outline: 1px solid var(--oas-glass-ring, transparent);
  outline-offset: -1px;
  /* 阴影走 token（md 档）：暗色下 token 变体确保悬浮层次可感知（此前裸 0.16 在暗底近乎不可见） */
  box-shadow: var(--oas-shadow-md);
  font-size: var(--oas-font-size-md);
  color: var(--oas-color-text-primary);
  transition:
    transform var(--oas-transition-base) var(--oas-ease-out),
    opacity var(--oas-transition-base) var(--oas-ease-out),
    visibility var(--oas-transition-base) var(--oas-ease-out);
  pointer-events: auto;
  max-width: calc(100vw - var(--oas-space-6));
}




/* bottom 为默认方向（未设 direction 时也贴底部，避免 fixed 无垂直定位跑到文档底部） */
:host(:not([direction='top'])) .box {
  bottom: calc(var(--snackbar-offset, 24px) + var(--snackbar-stack-shift, 0px));
}
:host([direction='top']) .box {
  top: calc(var(--snackbar-offset, 24px) + var(--snackbar-stack-shift, 0px));
}
/* open 视觉态由内部类驱动（而非 open 属性）：排队/合并等「属性在而视觉未开」的场景可独立控制 */
/* 关闭态 visibility:hidden：可聚焦内容（slot 关闭钮等）移出 Tab 序与可访问树——aria-hidden 的盒子不得含可聚焦元素（axe: aria-hidden-focus） */
:host(:not(.oas-open)) .box {
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
}
:host(:not([direction='top']):not(.oas-open)) .box {
  transform: translate(-50%, var(--oas-space-5));
}
:host([direction='top']:not(.oas-open)) .box {
  transform: translate(-50%, calc(-1 * var(--oas-space-5)));
}
.message {
  flex: 1;
  min-width: 0;
  line-height: 1.5;
}
/* slotted 链接走组件 token（可操作文本承诺）：宿主站链接色（如文档站暗色 --vp-c-brand-1
   #a8b1ff）压本件 elevated 底（dark #3f3f46）感知分 53.6 <60，交互态无障碍门禁实抓。
   级联规则：文档级普通声明胜出 shadow 内 ::slotted 普通声明，必须 !important 才能真正接管
   （对齐 container slotted margin 的既有先例）；暗色达标值由 --oas-color-primary 主题变体
   自动给出（dark #9ecdff 压 #3f3f46 感知分 64.1 / light #0b6cff 压白底 70.7）。
   宿主可用 --oas-snackbar-link-color 整体覆写。 */
::slotted(a[href]) {
  color: var(--oas-snackbar-link-color, var(--oas-color-primary)) !important;
}
.action-btn {
  flex-shrink: 0;
  border: none;
  background: none;
  padding: var(--oas-space-1) var(--oas-space-2);
  border-radius: var(--oas-radius-sm);
  font-size: var(--oas-font-size-sm);
  font-weight: 600;
  color: var(--oas-color-primary);
  cursor: pointer;
  font-family: inherit;
}
.action-btn:hover {
  background: var(--oas-color-bg-hover);
}
.action-btn:focus-visible,
.close-btn:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
.close-btn {
  flex-shrink: 0;
  border: none;
  background: none;
  padding: 0 var(--oas-space-1);
  border-radius: var(--oas-radius-sm);
  font-size: var(--oas-font-size-sm);
  line-height: 1.4;
  color: var(--oas-color-text-secondary);
  cursor: pointer;
  font-family: inherit;
}
.close-btn:hover {
  background: var(--oas-color-bg-hover);
  color: var(--oas-color-text-primary);
}
/* 同内容合并计数徽标 */
.count {
  flex-shrink: 0;
  padding: 0 var(--oas-space-2);
  border-radius: var(--oas-radius-xl);
  background: var(--oas-color-bg-hover);
  color: var(--oas-color-text-secondary);
  font-size: var(--oas-font-size-sm);
  line-height: 1.6;
  font-variant-numeric: tabular-nums;
}
/* 计时进度条（JS 记账驱动 scaleX，暂停即冻结） */
.progress {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 2px;
  border-bottom-left-radius: var(--oas-radius-md);
  border-bottom-right-radius: var(--oas-radius-md);
  background: var(--oas-color-primary);
  opacity: 0.45;
  transform-origin: 0 50%;
}
/* 滑动关闭：拦截纵向触摸滚动冲突 */
:host([swipe]) .box {
  touch-action: none;
}

@media (forced-colors: active) {
  /* 强制色下 box-shadow 被 UA 弃用：焦点环回退系统色实线 outline（WCAG 2.4.7） */
  .action-btn:focus-visible, .close-btn:focus-visible {
    outline: 1px solid CanvasText;
    outline-offset: 1px;
    box-shadow: none;
  }
}
`

/** oas-close 事件 detail.reason：关闭途径语义分离（P6） */
export type SnackbarCloseReason =
  | 'timeout' // duration 到期
  | 'escape' // Escape 键关闭
  | 'close' // 关闭按钮点击
  | 'swipe' // 滑动关闭
  | 'evict' // 堆叠超限被挤下
  | 'group' // 同内容合并（自身不展示，并入既有条目）

export interface SnackbarCloseDetail {
  reason: SnackbarCloseReason
}

type SnackbarDirection = 'top' | 'bottom'

/** 堆叠上限：每个方向最多同时 3 条在屏，超出时最老的一条收到 oas-close（reason=evict） */
const OPEN_MAX = 3
/** 滑动关闭位移阈值（px） */
const SWIPE_THRESHOLD = 48
/** 栈内条目间距（--oas-space-2 的镜像值，避免读 computed style） */
const STACK_GAP = 8

const DIRECTIONS: SnackbarDirection[] = ['top', 'bottom']

/** 每个方向的在屏列表（数组序 = 打开顺序，末位最新） */
const openLists: Record<SnackbarDirection, OASSnackbar[]> = { top: [], bottom: [] }
/** 每个方向的排队等待列表（queue 模式，栈满时 FIFO 补位） */
const waitQueues: Record<SnackbarDirection, OASSnackbar[]> = { top: [], bottom: [] }
/** 全局打开序号（跨方向比较「最老」用） */
let seqCounter = 0
/** document 级 Escape 监听按在屏数量装/卸（零泄漏） */
let escapeAttached = false

function directionOf(el: OASSnackbar): SnackbarDirection {
  return el.getAttribute('direction') === 'top' ? 'top' : 'bottom'
}

function removeFromArray<T>(arr: T[], item: T): void {
  const i = arr.indexOf(item)
  if (i >= 0) arr.splice(i, 1)
}

export class OASSnackbar extends OASElement {
  static override get observedAttributes(): string[] {
    return [
      'open',
      'message',
      'action-text',
      'duration',
      'direction',
      'offset',
      'closable',
      'group',
      'queue',
      'progress',
      'swipe',
      'no-pause',
    ]
  }

  /** 全局打开序号（「最老」比较用） */
  private openSeq = 0
  /** 视觉/生命周期已激活（排队、合并场景下为 false） */
  private opened = false
  /** 排队等待中（open 属性在、等待栈空位） */
  private waiting = false
  /** 当前登记进的方向列表（null = 未登记） */
  private listedDir: SnackbarDirection | null = null
  /** message 变更侦测（计数重置依据） */
  private lastMessage: string | null = null
  /** 默认插槽是否有真实内容（有则覆盖 message 属性文本，且不参与合并） */
  private slotFilled = false

  // 计时记账（P4：暂停按剩余时长续走，不重置满时长）
  private timer: ReturnType<typeof setTimeout> | null = null
  private total = 0
  private remaining = 0
  private startedAt = 0
  private pauseSources = new Set<'hover' | 'focus' | 'hidden'>()

  // 同内容合并计数（P15）
  private groupCount = 1

  // 滑动关闭状态（P12）
  private swipeStartY: number | null = null
  private swipeDy = 0
  private swipeMoved = false

  private readonly onVisibility = (): void => {
    if (document.hidden) this.pauseFor('hidden')
    else this.resumeFor('hidden')
  }

  /** 页面隐藏暂停监听是否已挂（render 首连 + onReconnect 双入口的幂等守卫） */
  private visibilityBound = false

  /**
   * 页面隐藏暂停（P17/S6）：连接期间常驻监听，opened 时才生效。
   * 摘除走两条路：cleanupFns（首次断连）+ disconnectedCallback 显式收口（其后每次断连
   * ——基类跑完 cleanupFns 即清空数组而 render 仅首连一次，重连不重挂则暂停静默失效、
   * 二次起断连无人摘则监听常驻泄漏）；重连经 onReconnect 重挂。
   * 对齐 popover bindLifecycle 先例（守卫同一连接周期只挂一次，重连重进不叠）。
   */
  private bindVisibilityPause(): void {
    if (this.visibilityBound) return
    this.visibilityBound = true
    document.addEventListener('visibilitychange', this.onVisibility)
    this.onCleanup(() => this.unbindVisibilityPause())
  }

  /** 摘除页面隐藏暂停监听并复位守卫（幂等：守卫已复位时 no-op） */
  private unbindVisibilityPause(): void {
    if (!this.visibilityBound) return
    this.visibilityBound = false
    document.removeEventListener('visibilitychange', this.onVisibility)
  }

  // ---------- 模块级栈管理（静态方法：同类实例私有互访） ----------

  /**
   * 栈位重排（P1）：每个方向的在屏条目按打开顺序纵向排列不重叠。
   * 公式（两方向同构）：第 i 条的位移 = 比它新的条目（视觉上更靠屏幕边缘一侧）高度之和 + 间距。
   * 通过 --snackbar-stack-shift 写到宿主，由 .box 的 bottom/top calc() 消费。
   */
  private static relayout(): void {
    for (const dir of DIRECTIONS) {
      const list = openLists[dir]
      const heights = list.map((el) => el.boxEl()?.getBoundingClientRect().height ?? 0)
      list.forEach((el, i) => {
        let shift = 0
        for (let j = i + 1; j < list.length; j++) shift += heights[j]! + STACK_GAP
        el.style.setProperty('--snackbar-stack-shift', `${shift}px`)
      })
    }
  }

  /**
   * Escape 语义（对齐无障碍惯例）：
   * - 焦点在 snackbar 内 → 宿主本地 keydown 分支消费（onLocalEscapeKey，只关该条，
   *   preventDefault + stopPropagation 不穿透底层浮层）；
   * - 焦点在外且无活跃浮层 → 关全局最老一条（既有契约不变）；
   * - 焦点在外但有活跃模态/弹层 → 零消费放行，Esc 交给共享层栈逐层关闭弹层/modal，
   *   后台 snackbar 不抢关（否则本监听抢先 preventDefault 后，层栈监听见
   *   defaultPrevented 早退，modal 内打开的弹层与 modal 全部收不到 Esc）。
   */
  private static onEscapeKey(e: KeyboardEvent): void {
    if (e.key !== 'Escape' || e.defaultPrevented || isImeKeyEvent(e)) return
    // 无归属兜底：页面有活跃模态/弹层时零消费放行（Esc 优先服务浮层逐层退出）
    if (hasActiveEscapeLayer()) return
    const heads = [openLists.bottom[0], openLists.top[0]].filter(Boolean) as OASSnackbar[]
    if (!heads.length) return
    const target = heads.reduce((a, b) => (a.openSeq <= b.openSeq ? a : b))
    e.preventDefault()
    e.stopPropagation()
    target.dismiss('escape')
  }

  /**
   * 焦点在 snackbar 内（含 shadow 内按钮与 slotted 内容）的 Esc 本地消费：挂在宿主
   * keydown 冒泡阶段，命中即消费（preventDefault + stopPropagation）并只关当前条。
   * 事件冒泡到 document 之前已归属本条，与共享层栈 document 监听的注册先后彻底解耦
   * （此前「composedPath 查归属」走 document 冒泡监听，反向时序下——modal 层先注册、
   * snackbar 后开/全关重开——层栈监听先执行，误关 modal 并 stopImmediatePropagation
   * 吞掉本次 Esc，焦点所在的 snackbar 反而收不到）。
   */
  private readonly onLocalEscapeKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape' || e.defaultPrevented || isImeKeyEvent(e)) return
    if (!this.opened) return
    e.preventDefault()
    e.stopPropagation()
    this.dismiss('escape')
  }

  /** 在屏总数归零时卸载 document 级 Escape 监听 */
  private static syncEscapeListener(): void {
    const total = openLists.top.length + openLists.bottom.length
    if (total > 0 && !escapeAttached) {
      document.addEventListener('keydown', OASSnackbar.onEscapeKey)
      escapeAttached = true
    } else if (total === 0 && escapeAttached) {
      document.removeEventListener('keydown', OASSnackbar.onEscapeKey)
      escapeAttached = false
    }
  }

  /** 栈内非最新条目 inert（仅最新一条可 Tab，防 tab 陷阱；P16） */
  private static updateFocusability(): void {
    for (const dir of DIRECTIONS) {
      const list = openLists[dir]
      list.forEach((el, i) => {
        const b = el.boxEl()
        if (!b) return
        if (i === list.length - 1) b.removeAttribute('inert')
        else b.setAttribute('inert', '')
      })
    }
  }

  /** 列表变动后的统一收口：Esc 监听装/卸 + 焦点可达性 + 栈位重排 */
  private static afterListChange(): void {
    OASSnackbar.syncEscapeListener()
    OASSnackbar.updateFocusability()
    OASSnackbar.relayout()
  }

  /** 超限挤掉最老（queue 模式在入队前已拦截，不会走到这里） */
  private static evictOverflow(direction: SnackbarDirection): void {
    while (openLists[direction].length > OPEN_MAX) {
      openLists[direction][0]?.dismiss('evict')
    }
  }

  /** 空位补位：按 FIFO 依次展示排队元素（宿主已移除 open 的跳过） */
  private static drainQueue(direction: SnackbarDirection): void {
    while (openLists[direction].length < OPEN_MAX && waitQueues[direction].length > 0) {
      const next = waitQueues[direction].shift()!
      if (!next.isConnected || !next.hasAttribute('open')) continue
      next.waiting = false
      next.startOpen()
    }
  }

  // ---------- 生命周期 ----------

  protected override render(): void {
    this.shadow.innerHTML = `
      <style>${STYLE}</style>
      <div class="box" part="box" role="status" aria-live="polite" aria-atomic="true" aria-hidden="true">
        <span class="message" part="message"><slot><span class="message-text" part="message-text"></span></slot></span>
        <span class="count" part="count" hidden></span>
        <button class="action-btn" part="action" type="button" hidden></button>
        <button class="close-btn" part="close" type="button" aria-label hidden>✕</button>
        <div class="progress" part="progress" aria-hidden="true" hidden></div>
      </div>
    `
    const box = this.boxEl()
    if (!box) return
    // hover 暂停挂宿主（不挂 box）：shadow 重建会换掉 box 节点，挂 box 时指针悬停中
    // 重建后旧节点监听从文档消失、新节点不再触发 enter——暂停静默失效（计时恢复提前关闭）。
    // 宿主节点跨重建存活，enter/leave 语义不变（focus 暂停挂在宿主 focusin/focusout，覆盖内部按钮获焦）
    this.addEventListener('pointerenter', () => this.pauseFor('hover'))
    this.addEventListener('pointerleave', () => this.resumeFor('hover'))
    this.addEventListener('focusin', () => this.pauseFor('focus'))
    this.addEventListener('focusout', () => this.resumeFor('focus'))
    // Esc 本地消费（焦点在 snackbar 内只关当前条）：冒泡到 document 前消费，
    // 与共享层栈 document 监听的注册先后解耦。
    // 宿主自身监听不进 onCleanup（对齐上方 pointerenter/focusin 先例）：监听随宿主节点
    // 存活与 GC，不持任何外部引用；render() 基类仅首连执行一次，重连走 onReconnect
    // （本组件未覆写）不重跑 render()——若在此经 onCleanup 摘除，断连重连
    // （re-parent / KeepAlive 摘挂）后 cleanupFns 已清空且无人重绑，本地 Esc 消费永久丢失。
    this.addEventListener('keydown', this.onLocalEscapeKey)
    // 操作按钮（P14 精神：多动作场景由插槽自理，内置只保留单 action 便捷通道）
    this.shadow.querySelector<HTMLButtonElement>('[part="action"]')?.addEventListener('click', () => {
      if (this.swipeMoved) return
      this.emit('action')
    })
    // 关闭按钮（P2）
    this.shadow.querySelector<HTMLButtonElement>('[part="close"]')?.addEventListener('click', () => {
      if (this.swipeMoved) return
      this.dismiss('close')
    })
    // 默认插槽（P3）：有真实内容时覆盖 message 属性文本
    this.shadow.querySelector<HTMLSlotElement>('slot')?.addEventListener('slotchange', () => {
      this.syncSlotFilled()
      this.syncContent()
    })
    // 页面隐藏暂停（P17/S6）：连接期间常驻监听，opened 时才生效（断连摘除、重连经 onReconnect 重挂）
    this.bindVisibilityPause()
    // 滑动关闭（P12）
    box.addEventListener('pointerdown', (e) => this.onSwipeStart(e as PointerEvent))
    box.addEventListener('pointermove', (e) => this.onSwipeMove(e as PointerEvent))
    box.addEventListener('pointerup', () => this.onSwipeEnd())
    box.addEventListener('pointercancel', () => this.onSwipeCancel())

    this.onCleanup(() => {
      this.clearTimer()
      const dir = this.listedDir
      this.waiting = false
      this.opened = false
      this.swipeStartY = null
      for (const d of DIRECTIONS) {
        removeFromArray(waitQueues[d], this)
        removeFromArray(openLists[d], this)
      }
      this.listedDir = null
      // 断开即硬复位视觉态（重连后由 open 属性重新驱动）
      this.classList.remove('oas-open')
      if (dir != null) {
        OASSnackbar.afterListChange()
        OASSnackbar.drainQueue(dir)
      }
    })
  }

  /** 宿主外部触发的受控下屏：仅派发 oas-close，宿主负责移除 open（堆叠超限挤下与 Escape 关闭不经此方法，直接 dismiss） */
  requestDismiss(): void {
    this.dismiss('evict')
  }

  override disconnectedCallback(): void {
    // 宿主直接摘除 DOM（v-if / unmount / re-parent）时的登记收口不能依赖基类 cleanupFns：
    // 基类只在首次 disconnect 跑一次 cleanupFns 随即清空数组，而 render() 仅首连执行一次、
    // 清理函数无人重注册——重连后再摘挂（KeepAlive / re-parent / 同实例反复显隐）时，
    // 二次起的 disconnect 零清理：在屏条目幽灵残留 openLists（document 级 Esc 兜底按
    // openSeq 选中幽灵并消费按键、计时器续走、全局监听常驻），排队条目残留 waitQueues。
    // 这里每次断连都直接幂等收口（先于 super：置空的登记态让 cleanupFns 里的旧清理变 no-op）。
    if (this.waiting) {
      // 排队等待中被摘：出队（对齐 handleCloseIntent 的等待出队；出队不产生空位，无需补位）
      this.waiting = false
      removeFromArray(waitQueues[directionOf(this)], this)
    } else if (this.opened) {
      // 在屏中被摘：受控下屏收口（停计时、移出 openLists、退场视觉、末条自动卸载全局
      // Esc 监听、补位排队）。external 不派发 oas-close，对齐「宿主移除 open/DOM 不派发
      // 事件」的既有契约（handleCloseIntent 同口径）。
      this.teardown('external')
    }
    // 页面隐藏暂停监听显式摘除 + 守卫复位（先于 super：自摘不依赖 cleanupFns，二次起断连
    // 也收口；cleanupFns 里的兜底摘除以守卫幂等，super 跑到时已 no-op）
    this.unbindVisibilityPause()
    super.disconnectedCallback()
  }

  /** 断开重连（append / re-parent / KeepAlive 摘挂）：重挂页面隐藏暂停监听（首断已随收口摘除） */
  protected override onReconnect(): void {
    this.bindVisibilityPause()
  }

  protected override update(): void {
    if (!this.boxEl()) return
    const open = this.hasAttr('open')
    if (open && !this.opened && !this.waiting) {
      this.handleOpenIntent()
    } else if (!open && (this.opened || this.waiting)) {
      this.handleCloseIntent()
    }
    this.syncContent()
    this.syncPlacement()
    this.syncProgressVisibility()
  }

  /** 打开意图：先看同内容合并（P15），再看栈满排队/挤掉（P1/P10），最后常规打开 */
  private handleOpenIntent(): void {
    const dir = directionOf(this)
    const group = this.getAttr('group', '')
    if (group && !this.slotFilled) {
      const message = this.getAttr('message', '')
      const candidates = [...openLists[dir], ...waitQueues[dir]]
      const target = candidates.find(
        (o) => o !== this && o.getAttr('group', '') === group && !o.slotFilled && o.getAttr('message', '') === message,
      )
      if (target) {
        target.absorbGroupHit()
        // 合并握手：本次展示请求并入既有条目，宿主收到 close（reason=group）后清理 open
        const reason: SnackbarCloseReason = 'group'
        this.emit('close', { reason })
        return
      }
    }
    if (openLists[dir].length >= OPEN_MAX && this.hasAttr('queue')) {
      this.waiting = true
      waitQueues[dir].push(this)
      return
    }
    this.startOpen()
  }

  /** 关闭意图（宿主移除 open 属性）：不发事件（外部发起），排队中则出队 */
  private handleCloseIntent(): void {
    if (this.waiting) {
      this.waiting = false
      removeFromArray(waitQueues[directionOf(this)], this)
      return
    }
    if (!this.opened) return
    this.teardown('external')
  }

  /** 常规打开：登记栈位 + 入场视觉 + 计时 + 派发 oas-open */
  private startOpen(): void {
    const dir = directionOf(this)
    this.opened = true
    this.openSeq = ++seqCounter
    this.groupCount = 1
    this.listedDir = dir
    openLists[dir].push(this)
    OASSnackbar.evictOverflow(dir)
    OASSnackbar.afterListChange()
    this.enterVisual()
    this.startLifecycle()
    this.emit('open')
  }

  /** 入场视觉：清滑动残留 → 强制回流（让浏览器先计算关闭态样式）→ 加 open 类驱动过渡 */
  private enterVisual(): void {
    this.classList.remove('oas-open')
    const b = this.boxEl()
    if (b) {
      b.style.transform = ''
      b.style.opacity = ''
    }
    void this.offsetWidth
    this.classList.add('oas-open')
    b?.setAttribute('aria-hidden', 'false')
  }

  /** 退场视觉：摘 open 类，过渡淡出（fixed 元素不占布局，无需折叠收尾） */
  private exitVisual(): void {
    this.classList.remove('oas-open')
    this.boxEl()?.setAttribute('aria-hidden', 'true')
  }

  /** 统一下屏收口：external（宿主移除 open）不派发事件；其余派发 close(reason) 后补位排队 */
  private teardown(reason: SnackbarCloseReason | 'external'): void {
    this.opened = false
    this.stopLifecycle()
    const dir = this.listedDir ?? directionOf(this)
    if (this.listedDir) {
      removeFromArray(openLists[this.listedDir], this)
      this.listedDir = null
    }
    this.exitVisual()
    OASSnackbar.afterListChange()
    if (reason !== 'external') this.emit('close', { reason })
    OASSnackbar.drainQueue(dir)
  }

  /** 内部/交互关闭路径（timeout/escape/close/swipe/evict） */
  private dismiss(reason: SnackbarCloseReason): void {
    if (!this.opened) return
    this.teardown(reason)
  }

  /** 同内容合并命中：既有条目计数 +1、计时重置 */
  private absorbGroupHit(): void {
    this.groupCount = Math.max(1, this.groupCount) + 1
    const count = this.countEl()
    if (count) {
      count.hidden = this.groupCount <= 1
      count.textContent = `×${this.groupCount}`
    }
    if (this.opened) this.startLifecycle()
  }

  // ---------- 计时记账（P4/P13） ----------

  /** 计时生命周期：满时长起跳，暂停按剩余续走 */
  private startLifecycle(): void {
    this.pauseSources.clear()
    const duration = Number(this.getAttr('duration', '4000'))
    this.total = Number.isFinite(duration) && duration > 0 ? duration : 0
    this.remaining = this.total
    this.runTimer()
  }

  private stopLifecycle(): void {
    this.clearTimer()
    this.startedAt = 0
    this.pauseSources.clear()
  }

  private runTimer(): void {
    this.clearTimer()
    this.progressRun()
    if (this.remaining > 0) {
      this.timer = setTimeout(() => this.dismiss('timeout'), this.remaining)
      this.startedAt = Date.now()
    }
  }

  private pauseFor(src: 'hover' | 'focus' | 'hidden'): void {
    if (!this.opened || this.hasAttr('no-pause')) return
    if (this.pauseSources.has(src)) return
    const first = this.pauseSources.size === 0
    this.pauseSources.add(src)
    if (first && this.timer) {
      this.remaining = Math.max(0, this.remaining - (Date.now() - this.startedAt))
      this.clearTimer()
      this.startedAt = 0
      this.progressFreeze()
    }
  }

  private resumeFor(src: 'hover' | 'focus' | 'hidden'): void {
    if (!this.pauseSources.delete(src)) return
    if (this.pauseSources.size === 0 && this.opened) this.runTimer()
  }

  private clearTimer(): void {
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
  }

  // ---------- 计时进度（P13） ----------

  /** 进度条：JS 记账驱动 scaleX，起跳走满时长线性动画 */
  private progressRun(): void {
    const bar = this.progressEl()
    if (!bar) return
    if (!this.progressEnabled()) {
      bar.hidden = true
      return
    }
    bar.hidden = false
    const fraction = this.total > 0 ? this.remaining / this.total : 1
    bar.style.transition = 'none'
    bar.style.transform = `scaleX(${fraction})`
    void bar.offsetWidth
    if (this.remaining > 0) {
      bar.style.transition = `transform ${this.remaining}ms linear`
      bar.style.transform = 'scaleX(0)'
    }
  }

  private progressFreeze(): void {
    const bar = this.progressEl()
    if (!bar || !this.progressEnabled()) return
    bar.style.transition = 'none'
    bar.style.transform = `scaleX(${this.total > 0 ? this.remaining / this.total : 1})`
  }

  private progressEnabled(): boolean {
    return this.opened && this.hasAttr('progress') && this.total > 0
  }

  private syncProgressVisibility(): void {
    const bar = this.progressEl()
    if (bar) bar.hidden = !this.progressEnabled()
  }

  // ---------- 滑动关闭（P12） ----------

  private onSwipeStart(e: PointerEvent): void {
    if (!this.opened || !this.hasAttr('swipe')) return
    if (e.button !== undefined && e.button !== 0) return
    this.swipeStartY = e.clientY
    this.swipeDy = 0
    this.swipeMoved = false
    const target = e.target as HTMLElement | null
    try {
      target?.setPointerCapture?.(e.pointerId)
    } catch {
      // 指针捕获失败不阻断拖拽判定
    }
  }

  private onSwipeMove(e: PointerEvent): void {
    if (this.swipeStartY == null) return
    this.swipeDy = e.clientY - this.swipeStartY
    if (Math.abs(this.swipeDy) > 6) this.swipeMoved = true
    this.boxEl()!.style.transform = `translate(-50%, ${this.swipeDy}px)`
  }

  private onSwipeEnd(): void {
    if (this.swipeStartY == null) return
    const dy = this.swipeDy
    this.swipeStartY = null
    this.swipeDy = 0
    const b = this.boxEl()
    if (Math.abs(dy) >= SWIPE_THRESHOLD) {
      // 顺势抛出：内联位移接管退出过渡（淡出在原位移处完成）
      if (b) b.style.transform = `translate(-50%, ${dy * 5}px)`
      this.dismiss('swipe')
    } else if (b) {
      b.style.transform = ''
    }
    // click 在 pointerup 后派发，微任务后复位抑制标记
    setTimeout(() => {
      this.swipeMoved = false
    }, 0)
  }

  private onSwipeCancel(): void {
    if (this.swipeStartY == null) return
    this.swipeStartY = null
    this.swipeDy = 0
    const b = this.boxEl()
    if (b) b.style.transform = ''
    setTimeout(() => {
      this.swipeMoved = false
    }, 0)
  }

  // ---------- 属性增量同步 ----------

  private syncSlotFilled(): void {
    const slot = this.shadow.querySelector<HTMLSlotElement>('slot')
    if (!slot) return
    this.slotFilled = slot
      .assignedNodes()
      .some((n) => n.nodeType === Node.ELEMENT_NODE || (n.textContent ?? '').trim() !== '')
  }

  private syncContent(): void {
    const b = this.boxEl()
    if (!b) return
    const message = this.getAttr('message', '')
    if (this.lastMessage == null) this.lastMessage = message
    else if (this.lastMessage !== message) {
      // message 变更：合并计数重置（同组换文案视作新内容）
      this.lastMessage = message
      this.groupCount = 1
    }
    this.syncSlotFilled()
    const fallback = this.shadow.querySelector<HTMLElement>('.message-text')
    if (fallback) {
      fallback.textContent = message
      fallback.hidden = this.slotFilled
    }
    const hasAction = this.getAttr('action-text', '') !== ''
    const actionBtn = this.shadow.querySelector<HTMLButtonElement>('[part="action"]')
    if (actionBtn) {
      actionBtn.hidden = !hasAction
      actionBtn.textContent = this.getAttr('action-text', '')
    }
    const closeBtn = this.shadow.querySelector<HTMLButtonElement>('[part="close"]')
    if (closeBtn) {
      closeBtn.hidden = !this.hasAttr('closable')
      closeBtn.setAttribute('aria-label', this.t('snackbar.close'))
    }
    const count = this.countEl()
    if (count) {
      count.hidden = this.groupCount <= 1
      count.textContent = `×${this.groupCount}`
    }
    b.setAttribute('aria-hidden', String(!this.opened))
  }

  /** 栈位同步：offset 应用（逐元素独立）、打开中换向迁移列表 */
  private syncPlacement(): void {
    const n = Number(this.getAttr('offset', '24'))
    const offset = Number.isFinite(n) && n >= 0 ? n : 24
    this.style.setProperty('--snackbar-offset', `${offset}px`)
    if (!this.opened) return
    const dir = directionOf(this)
    // 打开中换向：迁移列表并重排
    if (this.listedDir && this.listedDir !== dir) {
      removeFromArray(openLists[this.listedDir], this)
      this.listedDir = dir
      openLists[dir].push(this)
      OASSnackbar.afterListChange()
    }
  }

  private boxEl(): HTMLElement | null {
    return this.shadow.querySelector<HTMLElement>('[part="box"]')
  }

  private countEl(): HTMLElement | null {
    return this.shadow.querySelector<HTMLElement>('[part="count"]')
  }

  private progressEl(): HTMLElement | null {
    return this.shadow.querySelector<HTMLElement>('[part="progress"]')
  }
}
