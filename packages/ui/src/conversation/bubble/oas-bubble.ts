import { OASElement } from '@oas-ui/core/oas-element'

/** 气泡语义变体（default=中性浅底；ghost 无底无框且放开宽度上限） */
export type BubbleVariant = 'default' | 'secondary' | 'muted' | 'outline' | 'ghost' | 'destructive'

/** 反应条纵向位置：气泡下方（默认）/ 上方 */
export type BubbleReactionsSide = 'top' | 'bottom'
/** 反应条横向对齐；缺省跟随气泡 align（start/end） */
export type BubbleReactionsAlign = 'start' | 'end'
/** 尾巴方向：none（默认）/ auto（跟随 align）/ start / end */
export type BubbleTail = 'none' | 'auto' | 'start' | 'end'

/**
 * 单条表情回应（`reactions` 属性的 JSON 数组元素）。
 * - `emoji`：表情字形（必填；缺失/空串的条目被忽略）
 * - `count`：计数（可选，缺省不显示计数）
 * - `active`：是否已由当前用户选中（可选，缺省 false）
 * - `label`：无障碍可读名称（可选；缺省用 emoji 本身，计数会追加在其后）
 */
export interface BubbleReaction {
  emoji: string
  count?: number
  active?: boolean
  label?: string
}

const STYLE = `
:host {
  display: flex;
  flex-direction: column;
  width: 100%;
  font-family: inherit;
  color: var(--oas-color-text-primary);
}
:host([hidden]) {
  display: none !important;
}
/* 气泡表面：圆角/上限走变量开口，宿主可整链换肤；flex 项默认靠 inline-start（align=end 靠 end），不拉伸 */
.bubble {
  /* 表面底色单源：variant 只覆写此变量，尾巴（伪元素）同源取色，避免两处色值漂移 */
  --_oas-bubble-surface: var(--oas-color-bg-hover);
  align-self: flex-start;
  max-width: var(--oas-bubble-max-width, 80%);
  box-sizing: border-box;
  padding: var(--oas-space-2_5) var(--oas-space-3);
  border-radius: var(--oas-bubble-radius, var(--oas-radius-lg));
  border: 1px solid transparent;
  line-height: 1.6;
  word-break: break-word;
  background: var(--_oas-bubble-surface);
}
/* ghost 无底无框：放开宽度上限（长回答不被 80% 卡住） */
:host([variant="ghost"]) .bubble {
  max-width: none;
}
/* 方向：逻辑布局（inline-start 对齐随 RTL 自动镜像），不写物理边距 */
.bubble {
  margin-inline-start: 0;
}
:host([align="end"]) .bubble {
  align-self: flex-end;
  margin-inline-start: auto;
  margin-inline-end: 0;
}
/* 继承对齐：message-row 等容器经 text-align 落位 slotted 气泡，flex 项不响应 text-align——
   update() 把继承的计算值反射为 data-inherit-end；显式 align 属性由 update() 互斥保证
   （有 align 即清反射），与本规则源序无关 */
:host([data-inherit-end]) .bubble {
  align-self: flex-end;
}
:host([align="end"]) {
  text-align: end;
}
/* 变体：全部语义 token，dark 自动适配（secondary/destructive 用 theme-aware 浅调混色） */
:host([variant="default"]) .bubble {
  --_oas-bubble-surface: var(--oas-color-bg-hover);
}
:host([variant="secondary"]) .bubble {
  --_oas-bubble-surface: color-mix(in srgb, var(--oas-color-primary) 10%, var(--oas-color-bg));
}
:host([variant="muted"]) .bubble {
  --_oas-bubble-surface: transparent;
  color: var(--oas-color-text-secondary);
}
:host([variant="outline"]) .bubble {
  --_oas-bubble-surface: var(--oas-color-bg);
  border-color: var(--oas-color-border-strong);
}
:host([variant="ghost"]) .bubble {
  --_oas-bubble-surface: transparent;
  padding-inline: 0;
  border: none;
}
:host([variant="destructive"]) .bubble {
  --_oas-bubble-surface: color-mix(in srgb, var(--oas-color-danger) 10%, var(--oas-color-bg));
  color: color-mix(in srgb, var(--oas-color-danger) 75%, var(--oas-color-text-primary));
}
/* ---- 尾巴（opt-in，默认无）：底部外角的弧形，指向发送者一侧 -------------------
   实底变体画突出尾巴（radial-gradient 切出，颜色与表面同源，任意底色/暗色均可）；
   outline 无描边断口：退化为底部外角收小圆角；muted / ghost 无表面，不画。
   分组场景由宿主只给「同一发送者连续消息的最后一条」加 tail。 */
.bubble[data-tail-side] {
  position: relative;
}
.bubble[data-tail-side]::after {
  content: "";
  position: absolute;
  inset-block-end: var(--oas-bubble-tail-offset, 0);
  width: calc(var(--oas-bubble-tail-size, 16px) * 0.85);
  height: var(--oas-bubble-tail-size, 16px);
  pointer-events: none;
}
.bubble[data-tail-side="start"]::after {
  inset-inline-start: calc(var(--oas-bubble-tail-size, 16px) * -0.45);
  background: radial-gradient(
    calc(var(--oas-bubble-tail-size, 16px) * 0.45) var(--oas-bubble-tail-size, 16px) at 0 0,
    transparent 96%,
    var(--_oas-bubble-surface) 100%
  );
}
.bubble[data-tail-side="end"]::after {
  inset-inline-end: calc(var(--oas-bubble-tail-size, 16px) * -0.45);
  background: radial-gradient(
    calc(var(--oas-bubble-tail-size, 16px) * 0.45) var(--oas-bubble-tail-size, 16px) at 100% 0,
    transparent 96%,
    var(--_oas-bubble-surface) 100%
  );
}
:host([variant="muted"]) .bubble[data-tail-side]::after,
:host([variant="ghost"]) .bubble[data-tail-side]::after,
:host([variant="outline"]) .bubble[data-tail-side]::after {
  content: none;
}
:host([variant="outline"]) .bubble[data-tail-side="start"] {
  border-end-start-radius: var(--oas-bubble-tail-corner-radius, var(--oas-radius-sm));
}
:host([variant="outline"]) .bubble[data-tail-side="end"] {
  border-end-end-radius: var(--oas-bubble-tail-corner-radius, var(--oas-radius-sm));
}
/* loading：内容与打字点互斥显隐 */
.content {
  display: block;
}
.content[hidden] {
  display: none;
}
.typing {
  display: inline-flex;
  align-items: center;
  gap: var(--oas-space-1_5);
  min-height: 1em;
}
.typing[hidden] {
  display: none;
}
.typing span {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--oas-color-text-secondary);
  animation: bubble-typing 1.2s var(--oas-ease-in-out) infinite;
}
.typing span:nth-child(2) {
  animation-delay: 0.15s;
}
.typing span:nth-child(3) {
  animation-delay: 0.3s;
}
@keyframes bubble-typing {
  0%,
  60%,
  100% {
    opacity: 0.35;
    transform: translateY(0);
  }
  30% {
    opacity: 1;
    transform: translateY(-2px);
  }
}
/* reduced-motion：停动画（全局有停过渡规则，动画单独再保一次） */
@media (prefers-reduced-motion: reduce) {
  .typing span {
    animation: none;
  }
}
/* 反应条：气泡之外的独立一行（side=top 用 order 提到气泡上方） */
.reactions {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--oas-space-1);
  max-width: 100%;
  margin-block-start: var(--oas-space-1);
  align-self: flex-start;
  order: 1;
}
.reactions[hidden] {
  display: none;
}
:host([reactions-side="top"]) .reactions {
  order: -1;
  margin-block-start: 0;
  margin-block-end: var(--oas-space-1);
}
/* 横向对齐：缺省跟随气泡 align（含容器 text-align 继承的 data-inherit-end 反射），reactions-align 显式覆盖 */
:host([align="end"]) .reactions,
:host([data-inherit-end]) .reactions {
  align-self: flex-end;
}
:host([reactions-align="start"]) .reactions {
  align-self: flex-start;
}
:host([reactions-align="end"]) .reactions {
  align-self: flex-end;
}
/* 单条反应：真按钮（键盘可达 + 焦点环），选中态不只靠颜色（aria-pressed 语义 + 描边加粗） */
.reaction {
  display: inline-flex;
  align-items: center;
  gap: var(--oas-space-1);
  padding: 2px var(--oas-space-2);
  border: 1px solid var(--oas-color-border);
  border-radius: var(--oas-radius-full, 999px);
  background: var(--oas-color-bg);
  color: var(--oas-color-text-secondary);
  font: inherit;
  font-size: var(--oas-font-size-xs);
  line-height: 1.6;
  cursor: pointer;
  transition: background var(--oas-transition-fast) var(--oas-ease-out), color var(--oas-transition-fast) var(--oas-ease-out), border-color var(--oas-transition-fast) var(--oas-ease-out);
}
.reaction:hover {
  background: var(--oas-color-bg-hover);
  color: var(--oas-color-text-primary);
}
.reaction:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
.reaction[aria-pressed="true"] {
  border-color: color-mix(in srgb, var(--oas-color-primary) 45%, transparent);
  background: color-mix(in srgb, var(--oas-color-primary) 12%, var(--oas-color-bg));
  color: var(--oas-color-primary-text);
}
.reaction .count {
  font-variant-numeric: tabular-nums;
}
@media (forced-colors: active) {
  /* 强制色下 box-shadow 被 UA 弃用：焦点环回退系统色实线 outline（WCAG 2.4.7） */
  .reaction:focus-visible {
    outline: 1px solid CanvasText;
    box-shadow: none;
  }

`

/**
 * oas-bubble —— 会话消息气泡表面（纯外观容器）。
 *
 * 只负责气泡本身：边框/圆角/背景/最大宽度 + 内容；头像、名字、时间、操作
 * 不属气泡（归 oas-message-row 组合行）。
 *
 * 属性：
 * - `align`：`start`（默认）| `end`——我方/对方左右分侧（逻辑属性，RTL 自动镜像）
 * - `variant`：`default`（默认）| `secondary` | `muted` | `outline` | `ghost` | `destructive`
 * - `loading`：布尔在场——内容替换为三点打字指示（AI「正在输入」场景），宿主反射 aria-busy
 * - `reactions`：表情回应条 JSON 数组（每项 `{ emoji, count?, active?, label? }`；
 *   空数组/非法 JSON 不渲染反应条）
 * - `reactions-side`：`bottom`（默认，气泡下方）| `top`（气泡上方）
 * - `reactions-align`：`start` | `end`——横向对齐覆盖；缺省跟随气泡 `align`
 * - `tail`：`none`（默认，无尾巴）| `auto`（跟随 align：start 侧 / end 侧）| `start` | `end`
 *   ——底部外角小尾巴，指向发送者；实底变体画弧形尾，outline 退化为底部外角收小圆角，
 *   muted / ghost 不画。分组场景只给同发送者连续消息的最后一条加。
 *
 * 插槽：默认（气泡内容）
 *
 * 事件：`oas-reaction`（点击某条反应，detail `{ emoji, count, active, index }`；反应数据仍由宿主拥有）
 *
 * 部件：`bubble` / `content` / `typing` / `reactions` / `reaction`
 */
export class OASBubble extends OASElement {
  static override get observedAttributes(): string[] {
    return ['loading', 'streaming', 'reactions', 'reactions-side', 'reactions-align', 'align', 'tail']
  }

  /** 纯函数：SSR 快照与客户端渲染共用同一份模板，保证两路径结构严格一致 */
  private template(): string {
    // SSR 无法读继承 text-align：auto 先按显式 align 落侧，客户端 update 再按继承值收敛
    const tailSide = this.resolveTailSide(false)
    return `
      <style>${STYLE}</style>
      <div class="bubble" part="bubble"${tailSide ? ` data-tail-side="${tailSide}"` : ''}>
        <div class="content" part="content" hidden><slot></slot></div>
        <div class="typing" part="typing" hidden role="status" aria-label="${this.t('bubble.loading')}"><span aria-hidden="true"></span><span aria-hidden="true"></span><span aria-hidden="true"></span></div>
      </div>
      <div class="reactions" part="reactions" role="group" hidden></div>
    `
  }

  /** 继承对齐下一帧复读的 rAF id（实例级单飞：同帧多次 update 复用同一帧） */
  private alignRaf = 0

  /** 缓存节点引用 + 绑定事件（render 与水合路径共用） */
  private bind(): void {
    // 无交互事件；结构绑定留给 update()
  }

  /** 断开连接：取消未决的对齐复读帧（重连后由 update 重新排，避免残留回调） */
  override disconnectedCallback(): void {
    if (this.alignRaf) {
      cancelAnimationFrame(this.alignRaf)
      this.alignRaf = 0
    }
    super.disconnectedCallback()
  }

  protected override render(): void {
    this.shadow.innerHTML = this.template()
    this.bind()
    this.update()
  }

  /** 真水合：校验 SSR 快照结构（bubble 骨架存在）后直接接管，跳过 shadow 重建 */
  protected override hydrate(): boolean {
    if (!this.shadow.querySelector('[part="bubble"]')) return false
    this.bind()
    return true
  }

  protected override update(): void {
    const loading = this.hasAttr('loading')
    const streaming = this.hasAttr('streaming')
    const content = this.shadow.querySelector<HTMLElement>('[part="content"]')
    const typing = this.shadow.querySelector<HTMLElement>('[part="typing"]')
    if (content) {
      content.hidden = loading
      // 流式追加期间关闭 content 的 live 播报，避免逐 token 打断；终态由外部 status 区播报
      if (streaming) content.setAttribute('aria-live', 'off')
      else content.removeAttribute('aria-live')
    }
    if (typing) {
      typing.hidden = !loading
      typing.setAttribute('aria-label', this.t('bubble.loading'))
    }
    // aria-busy 反射宿主：loading 表示首 token 前，streaming 表示已有内容仍在追加
    if (loading || streaming) this.setAttribute('aria-busy', 'true')
    else this.removeAttribute('aria-busy')
    // 横向对齐继承链：message-row 等容器用 text-align 落位 slotted 气泡（见 oas-message-row .content 注释），
    // flex 项不响应 text-align——把继承的计算值反射为内部属性供选择器消费（显式 align 属性优先，含 align="start"）
    this.syncInheritedAlign()
    // 尾巴方向：auto 跟随有效对齐（显式 align 或容器 text-align 继承反射）
    this.syncTail()
    // 已知边界：容器侧对齐运行时动态切换（如 message-row 的 align 属性变化）不触发本组件 update，
    // 反射值在下次 update 时收敛；组件自身 align/loading/reactions 变化路径均即时
    this.syncReactions()
  }

  /**
   * 反射继承的 text-align。连接时 stylesheet/插槽布局可能尚未就绪（Firefox 下首帧
   * getComputedStyle 会先读到 start，随后才稳定为 end）——除同步读一次外，再在下一帧复读，
   * 避免「计算值已 end 但 data-inherit-end 永不再写」的时序缺口（qa-regression 真布局回归）。
   */
  private syncInheritedAlign(): void {
    this.applyInheritedAlign()
    if (this.getAttribute('align') !== null || this.alignRaf) return
    // 单飞：同一帧内的多次 update 复用同一个 rAF，避免重复 getComputedStyle
    this.alignRaf = requestAnimationFrame(() => {
      this.alignRaf = 0
      this.applyInheritedAlign()
      // 继承值迟到（Firefox 首帧）时尾巴方向同步收敛
      this.syncTail()
    })
  }

  /**
   * 解析尾巴方向：`start` / `end` 显式指定；`auto` 跟随有效对齐（显式 align 优先，
   * 否则读容器 text-align 反射的 data-inherit-end）；`none` / 非法值 → 无尾巴。
   * SSR 首帧（useInherited=false）只按显式 align 解析，客户端 update 再按继承值收敛。
   */
  private resolveTailSide(useInherited: boolean): '' | 'start' | 'end' {
    const raw = this.getAttr('tail', 'none')
    if (raw === 'start' || raw === 'end') return raw
    if (raw !== 'auto') return ''
    const end =
      this.getAttribute('align') === 'end' ||
      (useInherited && this.getAttribute('align') === null && this.hasAttribute('data-inherit-end'))
    return end ? 'end' : 'start'
  }

  /** 把解析后的尾巴方向写到 .bubble（CSS 纯消费；属性变化即时收敛） */
  private syncTail(): void {
    const bubble = this.shadow.querySelector<HTMLElement>('[part="bubble"]')
    if (!bubble) return
    const side = this.resolveTailSide(true)
    if (side) bubble.setAttribute('data-tail-side', side)
    else bubble.removeAttribute('data-tail-side')
  }

  /** 读取继承的 text-align 并反射为 data-inherit-end（显式 align 优先，清历史反射） */
  private applyInheritedAlign(): void {
    if (!this.isConnected) return
    if (this.getAttribute('align') !== null) {
      // 显式 align 在场时清掉历史反射，防 align="start" 被陈旧 data-inherit-end 拉回 end
      this.removeAttribute('data-inherit-end')
      return
    }
    const ta = getComputedStyle(this).textAlign
    this.toggleAttribute('data-inherit-end', ta === 'end' || ta === 'right')
  }

  /**
   * 解析 `reactions` 属性 JSON。非法 JSON / 非数组 / 缺 emoji 的条目一律忽略
   * （展示型容错：不抛错、不渲染坏数据）。
   */
  private parseReactions(): BubbleReaction[] {
    const raw = this.getAttribute('reactions')
    if (!raw) return []
    try {
      const parsed: unknown = JSON.parse(raw)
      if (!Array.isArray(parsed)) return []
      return parsed.filter((r): r is BubbleReaction => {
        if (!r || typeof r !== 'object') return false
        const emoji = (r as { emoji?: unknown }).emoji
        return typeof emoji === 'string' && emoji.trim().length > 0
      })
    } catch {
      return []
    }
  }

  /** 重建反应条（真按钮：键盘可达 + 焦点环 + aria-pressed；内容走 textContent 无注入面） */
  private syncReactions(): void {
    const box = this.shadow.querySelector<HTMLElement>('[part="reactions"]')
    if (!box) return
    const list = this.parseReactions()
    box.hidden = list.length === 0
    box.textContent = ''
    if (list.length === 0) return
    box.setAttribute('aria-label', this.t('bubble.reactions'))
    list.forEach((reaction, index) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'reaction'
      button.setAttribute('part', 'reaction')
      button.setAttribute('aria-pressed', reaction.active ? 'true' : 'false')
      const count = typeof reaction.count === 'number' ? reaction.count : null
      const name = reaction.label ?? reaction.emoji
      button.setAttribute('aria-label', count === null ? name : `${name} ${count}`)
      const emoji = document.createElement('span')
      emoji.setAttribute('aria-hidden', 'true')
      emoji.textContent = reaction.emoji
      button.appendChild(emoji)
      if (count !== null) {
        const badge = document.createElement('span')
        badge.className = 'count'
        badge.textContent = String(count)
        button.appendChild(badge)
      }
      button.addEventListener('click', () => {
        this.emit('reaction', {
          emoji: reaction.emoji,
          count: count ?? 0,
          active: Boolean(reaction.active),
          index,
        })
      })
      box.appendChild(button)
    })
  }
}
