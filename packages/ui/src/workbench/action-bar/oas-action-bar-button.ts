import { OASElement } from '@oas-ui/core/oas-element'
import { isRtl } from '../../shared/direction.js'

/** 11 预设色名（color 协议词表，解析为 --oas-preset-* token） */
const PRESET_NAMES = [
  'magenta',
  'red',
  'volcano',
  'orange',
  'gold',
  'lime',
  'green',
  'cyan',
  'blue',
  'geekblue',
  'purple',
] as const

const STYLE = `
:host {
  display: inline-flex;
  font-family: inherit;
  box-sizing: border-box;
}
:host([hidden]) {
  display: none;
}
.btn {
  appearance: none;
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--oas-space-1);
  min-width: var(--oas-action-bar-button-min-width, 32px);
  height: var(--oas-action-bar-button-height, 32px);
  padding: 0 var(--oas-space-2);
  border: none;
  border-radius: var(--oas-radius-md);
  background: var(--oas-action-bar-button-bg, color-mix(in srgb, var(--oas-color-on-ink) 10%, transparent));
  color: inherit;
  font: inherit;
  font-size: var(--oas-font-size-sm);
  white-space: nowrap;
  cursor: pointer;
}
.btn:hover {
  background: var(--oas-action-bar-button-hover-bg, color-mix(in srgb, var(--oas-color-on-ink) 16%, transparent));
}
.btn:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
/* 按压变暗（对齐 transport 惯例：active 即刻反馈） */
.btn:active {
  background: var(--oas-action-bar-button-active-bg, color-mix(in srgb, var(--oas-color-ink-deep) 52%, transparent));
}
.btn[disabled] {
  cursor: not-allowed;
  opacity: 0.6;
}
/* 选中态：高亮底色（active-tint 优先，缺省主色）；plain 模式只着色不填充。
   data-active 挂在宿主（:host），非内部 .btn——选择器必须用 :host([data-active]) 才能命中
   （把属性选择器写进内部按钮元素的写法永远不匹配，是选中态无视觉的经典翻车点，qa-regression 已固化）。 */
:host([data-active]) .btn {
  background: var(--oas-action-bar-active-tint, var(--oas-color-primary));
  color: var(--oas-action-bar-active-text, var(--oas-color-text-on-primary));
}
:host([data-active]) .btn:active {
  background: var(--oas-action-bar-active-tint, var(--oas-color-primary-active, var(--oas-color-primary)));
}
:host([data-plain]) .btn {
  background: transparent;
}
:host([data-plain]) .btn:hover {
  background: var(--oas-action-bar-button-hover-bg, color-mix(in srgb, var(--oas-color-on-ink) 16%, transparent));
}
/* plain 选中态文字：tint 不能直接当文字色——宿主经 color 协议给入的任意色值无对比度契约
   （录音红压 charcoal 墨底感知分 28.01 <30，交互态无障碍门禁实抓；数值证据见下方 API 注释）。
   改走「tint 掺表体前景」的文字安全档派生：30% tint + 70% currentColor（color 属性内的
   currentColor = 继承前景——charcoal/dark 表体为 on-ink 近白，light 表体为 text-primary 深字，
   同一条 color-mix 双表体都成立），解析值感知分 ≥60（单测以 theme/oklab 同源公式复算）。
   宿主仍可用 --oas-action-bar-active-text 显式接管选中文字色（恢复全责通道，不经派生）。
   注意不写 background——plain 基础态已透明，此处若置 transparent 会以后到顺序压掉 hover
   淡底（选中钮悬停无反馈，review 实抓）。 */
:host([data-plain][data-active]) .btn {
  color: var(
    --oas-action-bar-active-text,
    color-mix(in srgb, var(--oas-action-bar-active-tint, var(--oas-color-primary)) 30%, currentColor)
  );
  font-weight: 600;
}
/* plain 选中态按压：沿用按压反馈惯例改 tint 淡实底（原 :host([data-active]) .btn:active
   命中纯 tint 实底，上面的派生浅字压纯 tint 底不可读）；淡底（tint 18% 掺透明）近原表面，
   派生文字压其上仍达标（解析值感知分 ≥60，单测以 theme/oklab 同源公式复算）。 */
:host([data-plain][data-active]) .btn:active {
  background: color-mix(in srgb, var(--oas-action-bar-active-tint, var(--oas-color-primary)) 18%, transparent);
}
/* light 表体下的按钮/井底色：操作栏在 light 主题段下发深色淡底变量（见 oas-action-bar），
   此处保持 on-ink 兜底——宿主给 --oas-action-bar-button-bg 可整体覆写 */

@media (forced-colors: active) {
  /* 强制色下 box-shadow 被 UA 弃用：焦点环回退系统色实线 outline（WCAG 2.4.7） */
  .btn:focus-visible {
    outline: 1px solid CanvasText;
    outline-offset: 1px;
    box-shadow: none;
  }
}
`

/**
 * oas-action-bar-button —— 操作栏命令按钮（原生 button 承载，键盘可达）。
 *
 * 属性（kebab-case）：
 * - `value`：命令标识（oas-action detail 携带）
 * - `active`：布尔，选中态（受控显示——宿主监听 oas-action 回写；组件不自切）
 * - `active-tint`：选中高亮色——11 预设名解析为 `--oas-preset-*`，任意 CSS 色值原样注入
 *   （如录音红 `#e11d48`）。选中文字不直接沿用 tint（宿主色值无对比度契约）：`plain` 选中态
 *   文字走 `--oas-action-bar-active-text`（缺省 = tint 30% 掺表体前景的文字安全档派生，
 *   保证压表体表面感知对比度 ≥60）；非 plain 选中态为实底 tint + `--oas-action-bar-active-text`
 *   接管通道（缺省 on-primary——该 token 是主题值：亮表体白/暗表体近黑，只对「浅色 tint」
 *   成立；宿主给深色 tint 且运行在暗色表体时 on-primary 压 tint 感知分仅 32.1（<60 硬闸），
 *   必须以 `--oas-action-bar-active-text` 显式接管（如 `#ffffff`，压 #e11d48 = 76.0）。
 *   对比度派生数值（theme/oklab 同源公式复算）：录音红 #e11d48 压墨底 #26262b 仅 28.01；
 *   派生文字 charcoal/dark 表体 #f3b8c5（30% tint + 70% on-ink #fafafa）压 #26262b 69.9 /
 *   压 #18181b 71.9；light 表体 #541a29（掺 text-primary #18181b）压白底 99.4；按压淡底
 *   （tint 18% 掺透明）合成后 charcoal #482430 上 67.9 / dark #3c1923 上 70.1。
 * - `plain`：布尔，组内无填充（选中只着色不加底）
 * - `disabled`：原生禁用透传
 *
 * 事件：`oas-action`（detail `{ value, active }`——active 为点击时刻状态，bubbles + composed）。
 */
export class OASActionBarButton extends OASElement {
  static override get observedAttributes(): string[] {
    return ['value', 'active', 'active-tint', 'plain', 'disabled', 'dir']
  }

  /** 纯函数：SSR 快照与客户端渲染共用同一份模板，保证两路径结构严格一致 */
  private template(): string {
    return `
      <style>${STYLE}</style>
      <button class="btn" part="button" type="button"><slot></slot></button>
    `
  }

  /** 缓存节点引用 + 绑定事件（render 与水合路径共用） */
  private bind(): void {
    this.shadow.querySelector('[part="button"]')?.addEventListener('click', () => {
      this.emit('action', { value: this.getAttr('value', ''), active: this.hasAttr('active') })
    })
  }

  protected override render(): void {
    this.shadow.innerHTML = this.template()
    this.bind()
    this.update()
  }

  /** 真水合：校验 SSR 快照结构（button 部件存在）后直接接管，跳过 shadow 重建 */
  protected override hydrate(): boolean {
    if (!this.shadow.querySelector('[part="button"]')) return false
    this.bind()
    return true
  }

  protected override update(): void {
    this.toggleAttribute('data-rtl', isRtl(this))
    // 选中态/无填充钩子（CSS 按属性选择器切态）
    this.toggleAttribute('data-active', this.hasAttr('active'))
    this.toggleAttribute('data-plain', this.hasAttr('plain'))
    const btn = this.shadow.querySelector<HTMLButtonElement>('[part="button"]')
    if (btn) {
      // disabled 透传原生（禁点、禁聚焦）+ aria-disabled 同步
      const disabled = this.injectDisabled()
      btn.disabled = disabled
      if (disabled) btn.setAttribute('aria-disabled', 'true')
      else btn.removeAttribute('aria-disabled')
    }
    // active-tint：预设名 → preset token；任意色值原样注入；空值撤除
    const tint = this.getAttr('active-tint', '').trim()
    if (tint === '') this.style.removeProperty('--oas-action-bar-active-tint')
    else if ((PRESET_NAMES as readonly string[]).includes(tint)) {
      this.style.setProperty('--oas-action-bar-active-tint', `var(--oas-preset-${tint})`)
    } else {
      this.style.setProperty('--oas-action-bar-active-tint', tint)
    }
  }
}
