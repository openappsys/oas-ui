import { isImeKeyEvent } from '@oas-ui/core/ime'
import { OASElement } from '@oas-ui/core/oas-element'
import { onMeasurable, type MeasureDisposer } from '../../shared/measure-when-visible.js'
import { cloneSlotContent } from '../../shared/slot-template.js'
import { normalizeChoice } from '../../shared/choice.js'
import { normalizeSize, THREE_SIZES } from '../../shared/size.js'

/** size 尺寸档（对齐 oas-input：small/medium/large，控高走 --oas-control-height-* token） */
const VALID_SIZES = THREE_SIZES
/** status 校验态：success / warning / error */
const VALID_STATUSES = ['error', 'warning', 'success'] as const
/** 触发方式：text 点文本进编辑 / icon 尾部铅笔按钮进编辑（防误触）/ dblclick 双击进编辑（单击选中文本不误触，Enter/Space 聚焦时进编辑为键盘逃生） */
const VALID_TRIGGERS = ['text', 'icon', 'dblclick'] as const

/** 判定编辑字段是否多行（tagName 判定——SSR DOM 环境无 HTMLTextAreaElement 全局，instanceof 会 ReferenceError） */
function isTextarea(el: HTMLInputElement | HTMLTextAreaElement): el is HTMLTextAreaElement {
  return el.tagName === 'TEXTAREA'
}

/** 枚举归一化：合法值原样返回，空/非法值静默回落默认（非法值不告警，保持输出干净） */

const STYLE = `
 :host {
  display: inline-block;
  position: relative;
  font-family: inherit;
  /* 尺寸档内部控高/字号变量（data-size 镜像切换；不占公开 API，外部请用 size 属性） */
  --_ch: var(--oas-control-height-md);
  --_fs: var(--oas-font-size-md);
}
:host([hidden]) {
  display: none;
}
:host([data-size='small']) {
  --_ch: var(--oas-control-height-sm);
  --_fs: var(--oas-font-size-sm);
}
:host([data-size='large']) {
  --_ch: var(--oas-control-height-lg);
  --_fs: var(--oas-font-size-lg);
}
.display {
  display: inline-flex;
  align-items: center;
  gap: var(--oas-space-1);
  min-width: 60px;
  min-height: var(--_ch);
  box-sizing: border-box;
  padding: 2px var(--oas-space-1);
  border: 1px solid transparent;
  border-radius: var(--oas-radius-sm);
  cursor: pointer;
  color: var(--oas-color-text-primary);
  font-size: var(--_fs);
}
.display:hover {
  background: var(--oas-color-bg-hover);
  border-color: var(--oas-color-border);
}
.display:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
.display.placeholder {
  color: var(--oas-color-text-secondary);
}
/* multiline 展示态保留换行（长行仍正常软换行）；单行模式保持默认 normal */
:host([multiline]) .display,
:host([multiline]) .display [data-display-value] {
  white-space: pre-line;
}
/* 自定义展示模板（template[slot="display"]）渲染容器 */
.display-custom {
  display: inline-flex;
  align-items: center;
  gap: var(--oas-space-1);
  min-width: 0;
}
/* icon 触发：文本区纯展示（不可点），铅笔按钮承载交互 */
:host([data-trigger='icon']) .display {
  cursor: default;
}
:host([data-trigger='icon']) .display:hover {
  background: transparent;
  border-color: transparent;
}
:host([disabled]) .display {
  cursor: not-allowed;
  color: var(--oas-color-text-disabled);
}
:host([disabled]) .display:hover {
  background: transparent;
  border-color: transparent;
}
/* readonly：可读不可编辑，光标默认、无 hover 反馈（与 disabled 的降饱和分立） */
:host([readonly]) .display {
  cursor: default;
}
:host([readonly]) .display:hover {
  background: transparent;
  border-color: transparent;
}
.trigger-icon {
  appearance: none;
  border: none;
  background: transparent;
  cursor: pointer;
  padding: 2px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--oas-color-text-secondary);
  border-radius: var(--oas-radius-sm);
  flex: none;
}
.trigger-icon:hover:not(:disabled) {
  color: var(--oas-color-primary);
  background: var(--oas-color-bg-hover);
}
.trigger-icon:disabled {
  cursor: not-allowed;
  color: var(--oas-color-text-disabled);
}
.trigger-icon:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
.trigger-icon[hidden] {
  display: none;
}
.display[hidden] {
  display: none;
}
.edit {
  display: inline-flex;
  align-items: flex-start;
  gap: var(--oas-space-1);
}
.edit[hidden] {
  display: none;
}
/* 宽度测量镜像：与 field 同字体度量（size 档字号），绝对定位不占布局；
   happy-dom 无布局（测量为 0）时 syncFieldWidth 退化为 ch 估算 */
.mirror {
  position: absolute;
  inset-block-start: 0;
  inset-inline-start: 0;
  visibility: hidden;
  white-space: pre;
  pointer-events: none;
  font-size: var(--_fs);
  font-family: inherit;
}
:is(input, textarea) {
  appearance: none;
  outline: none;
  box-sizing: border-box;
  height: var(--_ch);
  padding: 0 var(--oas-space-1);
  /* 原地无缝：与正文同底，默认透明边框/背景（占位 1px 防切换跳动），聚焦才显形——
     对齐主流 Typography-editable 惯例（编辑框不是浮起的表单框） */
  border: 1px solid transparent;
  border-radius: var(--oas-radius-sm);
  background: transparent;
  color: var(--oas-color-text-primary);
  font-size: var(--_fs);
  font-family: inherit;
  min-width: 2ch;
  width: 8ch;
  transition: border-color var(--oas-transition-fast) var(--oas-ease-out),
    background var(--oas-transition-fast) var(--oas-ease-out),
    box-shadow var(--oas-transition-fast) var(--oas-ease-out);
}
:is(input, textarea):hover {
  background: var(--oas-color-bg-hover);
}
:is(input, textarea):focus {
  border-color: var(--oas-color-primary);
  background: var(--oas-color-bg);
  box-shadow: var(--oas-focus-ring);
}
textarea {
  height: auto;
  min-height: var(--_ch);
  padding-block: calc((var(--_ch) - var(--oas-font-size-md) * 1.4) / 2);
  resize: none;
  overflow: hidden;
  line-height: 1.4;
  display: block;
}
:is(input, textarea):focus {
  outline: none;
  border-color: var(--oas-color-primary);
  box-shadow: var(--oas-focus-ring);
}
:is(input, textarea):disabled {
  cursor: not-allowed;
  background: var(--oas-color-bg-disabled);
  color: var(--oas-color-text-disabled);
}
/* ---- status 校验态：编辑框边框着色 + 展示态文本辅助色 ---- */
:host([data-status='success']) :is(input, textarea) {
  border-color: var(--oas-color-success);
}
:host([data-status='success']) :is(input, textarea):focus {
  border-color: var(--oas-color-success);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--oas-color-success) 30%, transparent);
}
:host([data-status='success']) .display {
  color: var(--oas-color-success-text);
}
:host([data-status='warning']) :is(input, textarea) {
  border-color: var(--oas-color-warning);
}
:host([data-status='warning']) :is(input, textarea):focus {
  border-color: var(--oas-color-warning);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--oas-color-warning) 30%, transparent);
}
:host([data-status='warning']) .display {
  color: var(--oas-color-warning-text);
}
:host([data-status='error']) :is(input, textarea) {
  border-color: var(--oas-color-danger);
}
:host([data-status='error']) :is(input, textarea):focus {
  border-color: var(--oas-color-danger);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--oas-color-danger) 30%, transparent);
}
:host([data-status='error']) .display {
  color: var(--oas-color-danger-text);
}
.action {
  appearance: none;
  border: none;
  background: transparent;
  cursor: pointer;
  width: var(--oas-control-height-md);
  height: var(--oas-control-height-md);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--oas-radius-md);
  color: var(--oas-color-text-secondary);
  flex: none;
}
.action:hover:not(:disabled) {
  background: var(--oas-color-bg-hover);
  color: var(--oas-color-text-primary);
}
.action:disabled {
  cursor: not-allowed;
  color: var(--oas-color-text-disabled);
}
.action:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
.action.ok:hover:not(:disabled) {
  color: var(--oas-color-primary);
}
.action.cancel:hover:not(:disabled) {
  color: var(--oas-color-danger);
}

@media (forced-colors: active) {
  /* 强制色下 box-shadow 被 UA 弃用：焦点环回退系统色实线 outline（WCAG 2.4.7） */
  .display:focus-visible,
  .trigger-icon:focus-visible,
  :is(input, textarea):focus,
  .action:focus-visible {
    outline: 1px solid CanvasText;
    outline-offset: 1px;
    box-shadow: none;
  }
}
`

const OK_ICON = `
<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
  <path d="M3 8.5 L6.5 12 L13 4.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`

const CANCEL_ICON = `
<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
  <path d="M4 4 L12 12 M12 4 L4 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
</svg>`

const PENCIL_ICON = `<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false"><path d="M3.5 12.5 L4 10.3 L10.6 3.7 L12.3 5.4 L5.7 12 Z M11.3 3 L13 4.7" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`

export class OASEditable extends OASElement {
  static override get observedAttributes(): string[] {
    return [
      'value',
      'placeholder',
      'disabled',
      'submit-on-enter',
      'maxlength',
      'submit-on-blur',
      'editing',
      'default-editing',
      'readonly',
      'status',
      'size',
      'multiline',
      'trigger',
      'allow-empty',
    ]
  }

  /**
   * @apiProperty 当前值：编辑中读内部输入框实时文本，非编辑态读受控 `value` 属性
   * （提交口径与 oas-change 一致）。
   */
  get value(): string {
    return this.editingState && this.fieldEl ? this.fieldEl.value : this.getAttr('value', '')
  }

  /**
   * 程序性写值（受控赋值即生效语义）：写受控 `value` 属性并强制回写内部输入框 + update
   * 刷新展示态，不派发任何事件。同值 `setAttribute` 不触发 attributeChangedCallback，
   * 显式回写/update 保证生效。
   */
  set value(v: string) {
    const next = v == null ? '' : String(v)
    this.setAttribute('value', next)
    if (this.fieldEl) this.fieldEl.value = next
    if (this.hasRendered) this.update()
  }

  private displayEl: HTMLElement | null = null
  private editEl: HTMLElement | null = null
  private fieldEl: HTMLInputElement | HTMLTextAreaElement | null = null
  private pencilEl: HTMLButtonElement | null = null
  private editingState = false
  /** default-editing 仅首次消费（退出后不因属性在场而重复进入） */
  private defaultEditingApplied = false
  /** light DOM 观察器：template[slot="display"/"ok-icon"/"cancel-icon"] 增删 → 重刷展示态 */
  private childObserver: MutationObserver | null = null
  /** template[slot=display] 内容观察器（content 与元素自身 childNodes 双形态；dev 渲染时序下内容迟到需单独观察） */
  private displayTplObserver: MutationObserver | null = null
  /** 当前已挂观察器的 display 模板元素（换模板时重挂） */
  private displayTplEl: HTMLTemplateElement | null = null
  /** 多行高尺寸自愈链路（零尺寸守卫 + 宿主 0→非 0 复测；清理走 onCleanup） */
  private measurer: MeasureDisposer | null = null

  /** 纯函数：SSR 快照与客户端渲染共用同一份模板，保证两路径结构严格一致（快照为展示态） */
  private template(): string {
    return `
      <style>${STYLE}</style>
      <span class="display" part="display" role="button" tabindex="0">
        <button class="trigger-icon" part="trigger-icon" type="button" hidden></button>
      </span>
      <span class="edit" part="edit" hidden>
        <input part="field" />
        <button class="action ok" part="ok" type="button"></button>
        <button class="action cancel" part="cancel" type="button"></button>
      </span>
      <span class="mirror" aria-hidden="true"></span>
    `
  }

  /** 缓存节点引用 + 绑定进入编辑/提交/取消事件（render 与水合路径共用；field 监听在 ensureField） */
  private bind(): void {
    this.displayEl = this.shadow.querySelector('.display')
    this.editEl = this.shadow.querySelector('.edit')
    this.pencilEl = this.shadow.querySelector('.trigger-icon')

    this.displayEl?.addEventListener('click', () => this.handleDisplayActivate('click'))
    this.displayEl?.addEventListener('dblclick', () => this.handleDisplayActivate('dblclick'))
    this.displayEl?.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        this.handleDisplayActivate('key')
      }
    })
    this.pencilEl?.addEventListener('click', () => this.enterEdit())
    this.pencilEl?.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        this.enterEdit()
      }
    })
    const okBtn = this.shadow.querySelector<HTMLButtonElement>('.ok')
    const cancelBtn = this.shadow.querySelector<HTMLButtonElement>('.cancel')
    okBtn?.addEventListener('click', () => this.submit())
    cancelBtn?.addEventListener('click', () => this.cancel())

    // 展示态/按钮图标模板增删 → 重刷（模板在 light DOM，内容渲染时克隆）
    if (!this.childObserver) {
      const observer = new MutationObserver(() => this.update())
      observer.observe(this, { childList: true, subtree: true })
      this.childObserver = observer
      this.onCleanup(() => {
        observer.disconnect()
        this.childObserver = null
      })
    }
  }

  protected override render(): void {
    this.shadow.innerHTML = this.template()
    this.bind()
    this.update()
  }

  /** 真水合：校验 SSR 快照结构（display 与编辑态容器存在）后直接接管，跳过 shadow 重建 */
  protected override hydrate(): boolean {
    if (!this.shadow.querySelector('.display')) return false
    if (!this.shadow.querySelector('.edit')) return false
    this.bind()
    return true
  }

  /**
   * 建立多行高尺寸自愈链路（幂等；断连清理后由下次「不可测」判定重建，兼容重新挂载）。
   * 复用共享助手：宿主尺寸 0→非 0 触发复测 + 连接后一次性 rAF；测到有效高即收敛。
   * 收敛时复位句柄，使元素再次进入不可测（再次隐藏后布局变化）时能重新武装。
   */
  private ensureMeasurer(): void {
    if (this.measurer) return
    let disposed = false
    const dispose = onMeasurable(this, () => this.autoResize(), {
      onSettle: () => {
        if (!disposed && this.measurer === dispose) this.measurer = null
      },
    })
    this.measurer = dispose
    this.onCleanup(() => {
      disposed = true
      dispose()
      if (this.measurer === dispose) this.measurer = null
    })
  }

  protected override update(): void {
    if (!this.displayEl || !this.editEl) return
    // 编辑字段先就位（default-editing / editing 受控的进入路径依赖 fieldEl）
    this.ensureField()
    // default-editing：挂载即编辑（仅首次）
    if (!this.defaultEditingApplied && this.hasAttr('default-editing')) {
      this.defaultEditingApplied = true
      this.enterEdit()
    }
    // editing 受控同步：宿主加属性进入；移除属性走取消路径退出（非破坏）
    const wantEditing = this.hasAttr('editing')
    if (wantEditing && !this.editingState) this.enterEdit()
    else if (!wantEditing && this.editingState) this.exitControlled()

    this.syncDisplay()
    this.syncMirror()
    // 编辑中外部改 value/size → 宽度跟随（内部输入走 field input 事件）
    if (this.editingState) this.syncFieldWidth()
  }

  /** 编辑字段确保：multiline 切 textarea、单行切 input（替换时重挂监听） */
  private ensureField(): void {
    const editEl = this.editEl
    if (!editEl) return
    const wantTextarea = this.hasAttr('multiline')
    const current =
      this.fieldEl ?? (editEl.querySelector('input, textarea') as HTMLInputElement | HTMLTextAreaElement | null)
    const isTextarea = current?.tagName === 'TEXTAREA'
    if (current && ((wantTextarea && isTextarea) || (!wantTextarea && !isTextarea))) {
      if (this.fieldEl === current) return
      // 采纳模板/快照里的 input，挂监听（一次性）
      this.bindField(current)
      return
    }
    current?.remove()
    const field = wantTextarea ? document.createElement('textarea') : document.createElement('input')
    this.bindField(field)
    editEl.insertBefore(field, editEl.firstChild)
  }

  private bindField(field: HTMLInputElement | HTMLTextAreaElement): void {
    field.setAttribute('part', 'field')
    field.addEventListener('keydown', (e) => this.onFieldKeydown(e as KeyboardEvent))
    field.addEventListener('blur', (e) => this.handleBlur(e as FocusEvent))
    if (isTextarea(field)) {
      field.rows = 1
      field.addEventListener('input', () => this.autoResize())
    }
    field.addEventListener('input', () => this.syncFieldWidth())
    this.fieldEl = field
    if (this.editingState) {
      field.value = this.getAttr('value', '')
      field.focus()
    }
  }

  /** 多行自适应高：最小 1 行随内容长高。
   *  零尺寸守卫：未布局（容器 hidden/首帧早于布局）时 scrollHeight 为 0——不写入尺寸
   *  （还原上一次有效内联高，无则走 CSS 自然高），只标记待测并确保自愈链路就绪；
   *  宿主拿到真实尺寸后由共享助手的 ResizeObserver（0→非 0）或连接后一次性 rAF 补测。
   *  @returns 本次是否测到有效高（供自愈助手判定收敛） */
  private autoResize(): boolean {
    const field = this.fieldEl
    if (!field || !isTextarea(field)) return true // 非多行：无需测量，视为已收敛
    const prev = field.style.height
    field.style.height = 'auto'
    const h = field.scrollHeight
    if (!Number.isFinite(h) || h <= 0) {
      field.style.height = prev
      this.ensureMeasurer()
      return false
    }
    field.style.height = `${h}px`
    return true
  }

  /** 展示态内容：template[slot=display] 克隆 + data-display-value/placeholder 绑定，缺省纯文本 */
  private syncDisplay(): void {
    const displayEl = this.displayEl
    if (!displayEl) return
    const value = this.getAttr('value', '')
    const placeholder = this.getAttr('placeholder', '')
    const pencil = this.pencilEl
    // 清旧内容（保留铅笔按钮）
    for (const child of [...displayEl.childNodes]) {
      if (child !== pencil) child.remove()
    }
    const tpl = this.querySelector<HTMLTemplateElement>('template[slot="display"]')
    // 宿主 childObserver 观察不到模板内容（静态形态内容在 DocumentFragment、CSR 形态是 template
    // 元素自身的子节点插入）——dev 下框架客户端渲染「先建空 template 再填内容」的时序里，
    // 首帧克隆到空气后不会自动补渲染，这里对模板（content + 元素自身）挂观察器补齐（同一模板只挂一次）
    if (tpl) this.observeDisplayTpl(tpl)
    if (tpl instanceof HTMLTemplateElement) {
      const holder = document.createElement('span')
      holder.className = 'display-custom'
      // 双形态克隆：静态 HTML 取 template.content，框架 CSR 直插取元素 childNodes
      holder.appendChild(cloneSlotContent(tpl))
      const bindValue = holder.querySelector('[data-display-value]')
      if (bindValue) bindValue.textContent = value
      const bindPlaceholder = holder.querySelector('[data-display-placeholder]')
      if (bindPlaceholder) bindPlaceholder.textContent = placeholder
      // 克隆仍为空（模板内容未到达）→ 回落纯文本，避免展示态空白；内容到达后经观察器补渲染
      if (holder.childNodes.length) {
        displayEl.insertBefore(holder, pencil)
        displayEl.classList.toggle('placeholder', false)
        return
      }
    }
    displayEl.insertBefore(document.createTextNode(value !== '' ? value : placeholder), pencil)
    displayEl.classList.toggle('placeholder', value === '')
  }

  /**
   * 模板内容迟到填充观察（dev 渲染时序：空 template 先挂、内容后到）。
   * 两形态同时观察：静态 HTML 内容落在 `tpl.content`（DocumentFragment），框架 CSR 直插
   * 落在 template 元素自身 childNodes；一个 observer 可 observe 多个目标，disconnect 统一断开。
   */
  private observeDisplayTpl(tpl: HTMLTemplateElement): void {
    if (this.displayTplEl === tpl) return
    this.displayTplEl = tpl
    this.displayTplObserver?.disconnect()
    this.displayTplObserver = new MutationObserver(() => this.update())
    this.displayTplObserver.observe(tpl.content, { childList: true })
    this.displayTplObserver.observe(tpl, { childList: true })
    this.onCleanup(() => {
      this.displayTplObserver?.disconnect()
      this.displayTplObserver = null
      this.displayTplEl = null
    })
  }

  /** 宿主态镜像（size/status/readonly/trigger）+ field/按钮属性同步 */
  private syncMirror(): void {
    const displayEl = this.displayEl
    const fieldEl = this.fieldEl
    if (!displayEl || !fieldEl) return
    const disabled = this.hasAttr('disabled')
    const readonly = this.hasAttr('readonly')

    const size = normalizeSize(this.injectValue('size', 'medium'), VALID_SIZES, 'medium')
    this.setAttribute('data-size', size)
    const status = normalizeChoice(this.getAttr('status', ''), '', VALID_STATUSES)
    if (status) this.setAttribute('data-status', status)
    else this.removeAttribute('data-status')
    const trigger = normalizeChoice(this.getAttr('trigger', ''), 'text', VALID_TRIGGERS)
    this.setAttribute('data-trigger', trigger)

    // 非 readonly ⇒ 无 aria-readonly（先清后设：role=button / role 移除路径都不允许残留，
    // 否则宿主动态移除 readonly 后 aria-allowed-attr 违规复发）
    displayEl.removeAttribute('aria-readonly')
    if (trigger === 'icon') {
      displayEl.removeAttribute('role')
      displayEl.removeAttribute('tabindex')
    } else if (readonly) {
      // 只读展示态本质是只读文本域：role=textbox + aria-readonly 才是合法语义（role=button 不允许 aria-readonly）
      displayEl.setAttribute('role', 'textbox')
      displayEl.setAttribute('aria-readonly', 'true')
      displayEl.tabIndex = 0
    } else {
      displayEl.setAttribute('role', 'button')
      displayEl.tabIndex = disabled ? -1 : 0
    }
    displayEl.setAttribute('aria-label', this.t('editable.edit'))
    displayEl.setAttribute('aria-disabled', String(disabled))

    if (this.pencilEl) {
      this.pencilEl.innerHTML = PENCIL_ICON
      this.pencilEl.setAttribute('aria-label', this.t('editable.edit'))
      this.pencilEl.disabled = disabled || readonly
      this.pencilEl.hidden = trigger !== 'icon'
    }

    fieldEl.placeholder = this.getAttr('placeholder', '')
    ;(fieldEl as HTMLInputElement).disabled = disabled
    const ml = this.getAttr('maxlength', '')
    if (ml !== '') fieldEl.maxLength = Number(ml)
    else fieldEl.removeAttribute('maxlength')
    fieldEl.setAttribute('aria-label', this.t('editable.edit'))
    if (status === 'error') fieldEl.setAttribute('aria-invalid', 'true')
    else fieldEl.removeAttribute('aria-invalid')
    if (isTextarea(fieldEl) && this.editingState) this.autoResize()

    const okBtn = this.shadow.querySelector<HTMLButtonElement>('.ok')
    const cancelBtn = this.shadow.querySelector<HTMLButtonElement>('.cancel')
    if (okBtn) {
      okBtn.disabled = disabled
      okBtn.setAttribute('aria-label', this.t('editable.submit'))
      this.fillActionIcon(okBtn, 'ok-icon', OK_ICON)
    }
    if (cancelBtn) {
      cancelBtn.disabled = disabled
      cancelBtn.setAttribute('aria-label', this.t('editable.cancel'))
      this.fillActionIcon(cancelBtn, 'cancel-icon', CANCEL_ICON)
    }
  }

  /** 确认/取消按钮图标：template[slot] 克隆优先（双形态克隆），缺省回落内置 SVG */
  private fillActionIcon(btn: HTMLButtonElement, slotName: string, fallback: string): void {
    const tpl = this.querySelector<HTMLTemplateElement>(`template[slot="${slotName}"]`)
    if (tpl instanceof HTMLTemplateElement) {
      btn.innerHTML = ''
      btn.appendChild(cloneSlotContent(tpl))
    } else if (!btn.innerHTML) {
      btn.innerHTML = fallback
    }
  }

  private submitOnEnterEnabled(): boolean {
    return this.getAttr('submit-on-enter', 'true') !== 'false'
  }

  private submitOnBlurEnabled(): boolean {
    return this.getAttr('submit-on-blur', 'true') !== 'false'
  }

  /** 展示态激活：按 trigger 与事件类型分流——
      text：click / Enter / Space 进编辑
      icon：文本区纯展示（交互在铅笔按钮），此处不触发
      dblclick：dblclick 进编辑（click 不触发，防与选中文本冲突）；Enter / Space（聚焦时）进编辑为键盘逃生 */
  private handleDisplayActivate(evt: 'click' | 'dblclick' | 'key'): void {
    const trigger = normalizeChoice(this.getAttr('trigger', ''), 'text', VALID_TRIGGERS)
    if (trigger === 'icon') return
    const activatorMatch =
      (trigger === 'text' && (evt === 'click' || evt === 'key')) ||
      (trigger === 'dblclick' && (evt === 'dblclick' || evt === 'key'))
    if (!activatorMatch) return
    this.enterEdit()
  }

  /** 冻结判定：disabled / readonly 均禁止进入编辑态 */
  private isFrozen(): boolean {
    if (this.hasAttr('disabled')) return true
    return this.hasAttr('readonly')
  }

  private enterEdit(): void {
    if (this.isFrozen()) return
    if (this.editingState) return
    const fieldEl = this.fieldEl
    if (!fieldEl) return
    this.editingState = true
    if (this.displayEl) this.displayEl.hidden = true
    if (this.editEl) this.editEl.hidden = false
    fieldEl.value = this.getAttr('value', '')
    this.setAttribute('editing', '')
    this.emit('editing', { editing: true })
    this.syncFieldWidth()
    fieldEl.focus()
    fieldEl.select()
    if (isTextarea(fieldEl)) this.autoResize()
  }

  /** 编辑框宽度自适应：镜像 span 按同字体度量测文本宽（happy-dom 无布局退化为 ch 估算），
   *  对齐主流 Typography-editable「输入框贴着内容长」的原地观感 */
  private syncFieldWidth(): void {
    const field = this.fieldEl
    if (!field) return
    const text = field.value || field.placeholder || ''
    const mirror = this.shadow.querySelector<HTMLElement>('.mirror')
    let widthPx = 0
    if (mirror) {
      mirror.textContent = text.replace(/ /g, '\u00a0') || '\u200b'
      widthPx = mirror.getBoundingClientRect().width
    }
    // 内容宽 + 左右内边距（space-1×2=8）+ 左右边框（1px×2=2）共 +10；测量不可用时按字符数估（ch 随字体）
    field.style.width = widthPx > 0 ? `${Math.ceil(widthPx) + 10}px` : `${[...text].length + 2}ch`
  }

  private exitEdit(): void {
    this.editingState = false
    if (this.editEl) this.editEl.hidden = true
    if (this.displayEl) this.displayEl.hidden = false
    this.removeAttribute('editing')
    this.emit('editing', { editing: false })
  }

  /** 受控退出（宿主移除 editing 属性）：统一走取消路径（非破坏）；焦点留在宿主当前目标，不抢回触发器 */
  private exitControlled(): void {
    this.cancel(false)
  }

  /** 提交编辑：键盘/按钮发起归还焦点；blur 发起（fromBlur）不抢焦点（对齐 chips-input commitEdit） */
  private submit(fromBlur = false): void {
    if (!this.editingState) return
    const oldValue = this.getAttr('value', '')
    const next = this.fieldEl?.value ?? ''
    this.exitEdit()
    if (next === '' && !this.hasAttr('allow-empty')) {
      // 默认非破坏：空值提交还原旧值并派发 oas-cancel
      this.emit('cancel', { value: oldValue })
      if (!fromBlur) this.focusTrigger()
      return
    }
    if (next !== oldValue) {
      this.setAttribute('value', next)
      this.emit('change', { value: next })
    }
    if (!fromBlur) this.focusTrigger()
  }

  private cancel(moveFocus = true): void {
    if (!this.editingState) return
    this.exitEdit()
    this.emit('cancel', { value: this.getAttr('value', '') })
    if (moveFocus) this.focusTrigger()
  }

  /** 提交/取消后焦点归还触发元素（icon 模式还铅笔按钮，text 模式还展示区） */
  private focusTrigger(): void {
    const trigger = normalizeChoice(this.getAttr('trigger', ''), 'text', VALID_TRIGGERS)
    if (trigger === 'icon' && this.pencilEl) this.pencilEl.focus()
    else this.displayEl?.focus()
  }

  private onFieldKeydown(e: KeyboardEvent): void {
    // IME 组合态防护：选词确认的 Enter 不触发提交
    if (isImeKeyEvent(e)) return
    if (this.hasAttr('multiline')) {
      // 多行：Enter 换行（不拦截）、Ctrl/⌘+Enter 提交、Esc 取消
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault()
        this.submit()
      } else if (e.key === 'Escape') {
        e.preventDefault()
        this.cancel()
      }
      return
    }
    if (e.key === 'Enter') {
      if (this.submitOnEnterEnabled()) {
        e.preventDefault()
        this.submit()
      }
    } else if (e.key === 'Escape') {
      e.preventDefault()
      this.cancel()
    }
  }

  private handleBlur(e: FocusEvent): void {
    if (!this.editingState) return
    const related = e.relatedTarget as Node | null
    // 焦点移到自身内部的确认/取消/铅笔按钮时交给按钮 click，避免双重提交
    if (related && this.shadow.contains(related)) return
    // submit-on-blur=false：blur 不提交也不退出（必须显式点确认/取消按钮）
    if (this.submitOnBlurEnabled()) this.submit(true)
  }
}
