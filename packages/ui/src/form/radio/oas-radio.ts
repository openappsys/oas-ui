import { OASFormElement } from '@oas-ui/core/form-element'
import { stableHash36 } from '../../shared/stable-id.js'
import { cloneSlotContent } from '../../shared/slot-template.js'
import { normalizeChoice } from '../../shared/choice.js'

/** size 尺寸档（与 checkbox 同批对齐：圆点 14/16/18px + 字号联动） */
const VALID_SIZES = ['small', 'medium', 'large'] as const
/** status 校验态：success / warning / error（error 联动 aria-invalid） */
const VALID_STATUSES = ['error', 'warning', 'success'] as const
/** variant 形态：default 常规 / card 卡片（整块可点 + 选中描边） */
const VALID_VARIANTS = ['default', 'card'] as const

/** 枚举归一化：合法值原样返回，空/非法值静默回落默认（非法值不告警，保持输出干净） */

const STYLE = `
:host {
  display: inline-block;
  font-family: inherit;
  /* 尺寸档内部变量（data-size 镜像切换；不占公开 API，外部请用 size 属性） */
  --_box: 16px;
  --_font: var(--oas-font-size-md);
}
:host([hidden]) {
  display: none;
}
:host([data-size='small']) {
  --_box: 14px;
  --_font: var(--oas-font-size-sm);
}
:host([data-size='large']) {
  --_box: 18px;
  --_font: var(--oas-font-size-lg);
}
label {
  display: inline-flex;
  align-items: flex-start;
  gap: var(--oas-space-2);
  cursor: pointer;
  font-size: var(--_font);
  line-height: 1.5;
  color: var(--oas-color-text-primary);
}
/* 圆点框与首行文本基线对齐（行高 1.5em 与框高的差值半分） */
.box {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--_box);
  height: var(--_box);
  flex-shrink: 0;
  margin-block-start: calc((1.5em - var(--_box)) / 2);
}
input {
  width: var(--_box);
  height: var(--_box);
  accent-color: var(--oas-color-primary);
  cursor: pointer;
  margin: 0;
}
input:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
/* 自定义指示器模式：原生 input 视觉隐藏（保留聚焦/点击语义），图标层接管显示；
   未选态给默认空心圆轮廓（宿主可 ::part(box) 覆写），选中态显示插槽图标 */
:host([data-custom-checked-icon]) .box input {
  position: absolute;
  inset: 0;
  opacity: 0;
}
:host([data-custom-checked-icon]) .box {
  border: 1px solid var(--oas-color-border-strong);
  border-radius: 50%;
  box-sizing: border-box;
}
:host([data-custom-checked-icon][data-status='success']) .box {
  border-color: var(--oas-color-success);
}
:host([data-custom-checked-icon][data-status='warning']) .box {
  border-color: var(--oas-color-warning);
}
:host([data-custom-checked-icon][data-status='error']) .box {
  border-color: var(--oas-color-danger);
}
:host([data-custom-checked-icon][disabled]) .box,
:host([data-custom-checked-icon][data-disabled]) .box,
:host([data-custom-checked-icon][data-group-disabled]) .box {
  border-color: var(--oas-color-border);
}
.indicator {
  display: none;
  position: absolute;
  inset: 0;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}
:host([data-custom-checked-icon][checked]) .indicator-checked {
  display: inline-flex;
}
/* 自定义指示器模式下焦点环上移到 .box（input opacity:0 连带自身 ring 不可见） */
:host([data-custom-checked-icon][data-focus-visible]) .box {
  border-radius: 50%;
  box-shadow: var(--oas-focus-ring);
}
.content {
  min-width: 0;
}
.description {
  display: block;
  font-size: var(--oas-font-size-sm);
  line-height: 1.5;
  color: var(--oas-color-text-secondary);
}
.desc-text {
  display: block;
}
.desc-text[hidden],
.description[hidden] {
  display: none;
}
/* 卡片形态：描述落在 6% 主色淡底上——text-secondary 边缘不达标，卡片内改用 secondary-strong（同 switch/checkbox） */
:host([data-variant='card']) .description {
  color: var(--oas-color-text-secondary-strong);
}
/* ---- label 位置：start 时文本在框的 start 侧（row-reverse 在 RTL 下自动镜像） ---- */
:host([label-position='start']) label {
  flex-direction: row-reverse;
}
/* ---- 禁用三来源（自身 / provider 注入镜像 / 组下发） ---- */
:host([disabled]) label,
:host([data-disabled]) label,
:host([data-group-disabled]) label {
  cursor: not-allowed;
  color: var(--oas-color-text-disabled);
}
:host([disabled]) input,
:host([data-disabled]) input,
:host([data-group-disabled]) input {
  cursor: not-allowed;
}
/* ---- 只读：可聚焦、不切换 ---- */
:host([readonly]) label,
:host([data-group-readonly]) label {
  cursor: default;
}
/* ---- status 校验态：圆点着色（自定义指示器模式下由宿主图标自带色） ---- */
:host([data-status='success']) input {
  accent-color: var(--oas-color-success);
}
:host([data-status='warning']) input {
  accent-color: var(--oas-color-warning);
}
:host([data-status='error']) input {
  accent-color: var(--oas-color-danger);
}
/* ---- 卡片形态：整块可点 + 选中描边 ---- */
:host([data-variant='card']) label {
  display: flex;
  padding: var(--oas-space-3) var(--oas-space-4);
  border: 1px solid var(--oas-color-border);
  border-radius: var(--oas-radius-md);
  background: var(--oas-color-bg);
  transition: border-color var(--oas-transition-fast) var(--oas-ease-out),
    background var(--oas-transition-fast) var(--oas-ease-out);
}
:host([data-variant='card']) label:hover {
  border-color: var(--oas-color-primary);
}
:host([data-variant='card'][checked]) label {
  border-color: var(--oas-color-primary);
  background: color-mix(in srgb, var(--oas-color-primary) 6%, var(--oas-color-bg));
}
:host([data-variant='card'][disabled]) label,
:host([data-variant='card'][data-disabled]) label,
:host([data-variant='card'][data-group-disabled]) label {
  cursor: not-allowed;
  border-color: var(--oas-color-border);
  background: var(--oas-color-bg-disabled);
}
:host([data-variant='card'][data-status='success']) label {
  border-color: var(--oas-color-success);
}
:host([data-variant='card'][data-status='warning']) label {
  border-color: var(--oas-color-warning);
}
:host([data-variant='card'][data-status='error']) label,
:host([data-variant='card'][aria-invalid='true']) label {
  border-color: var(--oas-color-danger);
}

@media (forced-colors: active) {
  /* 强制色下 box-shadow 被 UA 弃用：焦点环回退系统色实线 outline（WCAG 2.4.7） */
  input:focus-visible {
    outline: 1px solid CanvasText;
    outline-offset: 1px;
    box-shadow: none;
  }
}
`

/** label for/input id 关联：确定性计数器（SSR 快照可重复，浏览器多实例不冲突） */
export class OASRadio extends OASFormElement {
  /** 原生表单集成（label for / FormData / reset / fieldset disabled）；沿静态原型链已可继承，显式声明便于阅读与检索 */
  static override formAssociated = true

  static override get observedAttributes(): string[] {
    return [
      'checked',
      'disabled',
      'value',
      'name',
      'required',
      'disabled-skip',
      'size',
      'status',
      'readonly',
      'variant',
      'description',
      // 组下发通道（data-group-* 由 oas-radio-group 写入）
      'data-group-size',
      'data-group-disabled',
      'data-group-readonly',
      'data-group-status',
    ]
  }

  private input: HTMLInputElement | null = null
  private labelEl: HTMLLabelElement | null = null
  private inputId = ''
  /** 初始 checked 基线（form.reset 恢复目标）：初始渲染/受控写入跟随 checked 属性刷新 */
  private initialChecked = false
  /** 用户交互脏标记（对齐原生 dirty checkedness）：置位后基线冻结，reset 恢复基线并清脏 */
  private checkedDirty = false
  /** aria-invalid 由 status=error 设置的所有权标志（清理时只移除自己设置的，不动宿主自设值） */
  private invalidByStatus = false

  /** 纯函数：SSR 快照与客户端渲染共用同一份模板，保证两路径结构严格一致 */
  private template(): string {
    return `
      <style>${STYLE}</style>
      <label part="label">
        <span class="box" part="box">
          <input part="radio" type="radio" />
          <span class="indicator indicator-checked" part="indicator-checked" aria-hidden="true"><slot name="checked-icon"></slot></span>
        </span>
        <span class="content" part="content">
          <slot></slot>
          <span class="description" part="description" hidden>
            <span class="desc-text" hidden></span><slot name="description"></slot>
          </span>
        </span>
      </label>
    `
  }

  /** 缓存节点引用 + 绑定 change/拦截/焦点事件 + 分配确定性 id（render 与水合路径共用） */
  private bind(): void {
    this.input = this.shadow.querySelector('input')
    this.labelEl = this.shadow.querySelector('label')
    // input id 由 value/name 身份派生（FNV-1a base36）：SSR 快照逐字节确定；懒派生一次实例内不变
    if (!this.inputId) {
      this.inputId = `oas-radio-${stableHash36(`${this.getAttr('value', '')}\u0000${this.getAttr('name', '')}`)}`
    }

    // 宿主点击 = 激活控件：外部 label 的合成 click（composedPath 起点 = 宿主）与宿主直接点击同路径，
    // 未选中时转发为内层原生 click（选中 + change 走既有处理器）；已选中不取消（原生 radio 行为）。
    this.addEventListener('click', (e) => {
      if (e.defaultPrevented || this.injectDisabled() || this.isReadonly()) return
      if (e.composedPath()[0] !== this) return
      if (!this.hasAttr('checked')) this.input?.click()
    })

    this.input?.addEventListener('change', () => {
      const checked = this.input!.checked
      // 用户交互置脏：冻结 reset 基线（对齐原生「用户交互不改 defaultChecked」）
      this.checkedDirty = true
      this.toggleAttribute('checked', checked)
      // 原生 radio 的同名互斥只在同一 shadow root 内生效；每个 oas-radio 的 input 位于各自 shadow，
      // 需在 host 层（light DOM）按 name 全文档互斥，避免同名 radio 同时选中
      if (checked) this.excludeSameName()
      this.emit('change', { checked, value: this.getAttr('value', '') })
      // 值变化点：同步原生表单数据与校验链（互斥清除的其他项经 checked 属性移除 → update() 各自同步）
      this.syncFormValue()
      this.syncValidity()
    })
    // 只读拦截：click 阻止默认行为即可阻止选中（键盘 Space 同路径）
    this.input?.addEventListener('click', (e) => {
      if (this.isReadonly()) e.preventDefault()
    })
    // 焦点事件直通 + focus-visible 镜像（自定义指示器模式下 ring 上移到 .box）
    this.input?.addEventListener('focus', () => {
      this.emit('focus')
      this.syncFocusVisible()
    })
    this.input?.addEventListener('blur', () => {
      this.emit('blur')
      this.removeAttribute('data-focus-visible')
    })
    for (const name of ['checked-icon', 'description']) {
      this.shadow.querySelector(`slot[name="${name}"]`)?.addEventListener('slotchange', () => {
        this.syncNamedSlots()
      })
    }
  }

  protected override render(): void {
    this.shadow.innerHTML = this.template()
    this.bind()
    this.update()
  }

  /** 真水合：校验 SSR 快照结构（原生 radio input 存在）后直接接管，跳过 shadow 重建 */
  protected override hydrate(): boolean {
    if (!this.shadow.querySelector('input[type="radio"]')) return false
    this.bind()
    return true
  }

  protected override update(): void {
    const input = this.input
    if (!input) return
    const checked = this.hasAttr('checked')
    // form.reset 恢复基线：初始渲染/受控写入（非用户交互的属性变化）跟随 checked 属性刷新；
    // 用户交互置脏后基线冻结
    if (!this.checkedDirty) this.initialChecked = checked
    // disabled 就近读取全局禁用注入（组件显式 disabled > 豁免 > provider 注入 > 组下发）
    const disabled = this.injectDisabled() || this.hasAttr('data-group-disabled')
    const name = this.getAttr('name', '')
    const readonly = this.isReadonly()

    // 镜像最终禁用态到宿主 data-disabled（供 :host([data-disabled]) 样式消费，覆盖注入场景）
    this.toggleAttribute('data-disabled', disabled)

    // 尺寸档：单项显式 size > 组下发 > config-provider 密度注入 > medium
    this.setAttribute('data-size', this.resolveSize())

    // 校验态：单项显式 status > 组下发；error 联动 aria-invalid（所有权标志防误清宿主自设值）
    const status = normalizeChoice(
      this.getAttr('status', '') || this.getAttr('data-group-status', ''),
      '',
      VALID_STATUSES,
    )
    if (status) this.setAttribute('data-status', status)
    else this.removeAttribute('data-status')
    if (status === 'error') {
      if (!this.hasAttribute('aria-invalid')) this.invalidByStatus = true
      this.setAttribute('aria-invalid', 'true')
    } else if (this.invalidByStatus) {
      this.invalidByStatus = false
      this.removeAttribute('aria-invalid')
    }

    // 形态镜像（default/card）
    this.setAttribute('data-variant', normalizeChoice(this.getAttr('variant', ''), 'default', VALID_VARIANTS))

    input.checked = checked
    input.disabled = disabled
    input.name = name
    input.setAttribute('aria-checked', String(checked))
    // readonly（点击不选中、可聚焦）：input[type=radio] 不支持 aria-readonly（axe 判 aria-allowed-attr），
    // 以 aria-disabled 传达不可操作语义（视觉常态不变，样式由 :host([readonly]) 负责）
    if (readonly) input.setAttribute('aria-disabled', 'true')
    else input.removeAttribute('aria-disabled')

    input.id = this.inputId
    if (this.labelEl) this.labelEl.setAttribute('for', this.inputId)

    // 原生表单数据与校验链同步（form-associated；无 name 浏览器自动不提交）
    this.syncFormValue()
    this.syncValidity()

    this.syncNamedSlots()
  }

  /**
   * @apiProperty 当前值（公开读通道，对齐原生 `radio.value`）：提交值语义——value 属性原串，缺省回落 'on'
   * （选中时与 getFormValue() 的提交值一致）。选中态走 checked 属性/property 通道，与原生
   * radio 的 value / checked 分立一致：未选中同样返回提交值（FormData 提交与否由 checked 决定）。
   */
  get value(): string {
    return this.getAttr('value', '') || 'on'
  }

  /**
   * 程序性写值（对齐原生 `radio.value = x`）：写受控 `value` 属性并 update() 强制同步
   * （FormData / 校验链经 syncFormValue 按新提交值刷新；同值 `setAttribute` 不触发
   * attributeChangedCallback，显式 update 保证赋值在任何情况下都生效）。不派发任何事件。
   */
  set value(v: string | null) {
    this.setAttribute('value', v == null ? '' : String(v))
    if (this.hasRendered) this.update()
  }

  /** 组托管判定：collect() 打标的组内子项（FormData 由 oas-radio-group 唯一提交，子项不出 entry）。
   *  零属性 DOM 祖先兜底——collect 打标前的窗口期（SSR 快照不带标记 / 挂载瞬间）也不误以
   *  独立 radio 身份提交：light DOM 子项走 closest，options 通道渲染在组 shadow 内的子项走 shadow host */
  private isGroupManaged(): boolean {
    if (this.hasAttribute('data-group-managed')) return true
    if (this.closest('oas-radio-group') !== null) return true
    const root = this.getRootNode()
    return root instanceof ShadowRoot && root.host?.tagName === 'OAS-RADIO-GROUP'
  }

  /**
   * 表单值快照：选中才提交（value 属性为提交值，缺省 'on' 与原生一致）；未选中提交 null。
   * 组托管子项恒返回 null——组内互斥 name 由 oas-radio-group 统一下发，若子项照常提交会与
   * 组 value 重复出 entry（oas-radio-group-N=值 泄漏进 new FormData(form)）；独立使用
   * （不在组内、无托管标记）保持原有提交语义不变。
   */
  protected override getFormValue(): string | null {
    if (this.isGroupManaged()) return null
    if (!this.hasAttr('checked')) return null
    return this.getAttr('value', '') || 'on'
  }

  /** 表单 reset：组托管子项早退——恢复权归组（组的 resetFormValue 恢复 value 基线后经
      collect 下发选中态），子项若再恢复自身 initialChecked 会与组基线打架（form.reset
      逐元素回调顺序不保证）。独立子项照常恢复自身初始 checked。 */
  protected override resetFormValue(): void {
    if (this.isGroupManaged()) return
    // 恢复初始基线并清脏（与原生 reset 同步清除 dirty checkedness 一致）
    this.checkedDirty = false
    this.toggleAttribute('checked', this.initialChecked)
    if (!this.input) return
    this.input.checked = this.initialChecked
    this.input.setAttribute('aria-checked', String(this.input.checked))
  }

  /** 必填未满足：required 且未选中 */
  private requiredUnchecked(): boolean {
    if (!this.hasAttr('required')) return false
    return !this.hasAttr('checked')
  }

  /** 原生校验链同步：required 且未选中 → valueMissing（flag 为 true 时 message 按 Chromium 契约必须非空） */
  private syncValidity(): void {
    if (this.requiredUnchecked()) {
      this.setValidity({ valueMissing: true }, this.t('form.valueMissing'))
    } else {
      this.setValidity({})
    }
  }

  /** 只读判定：单项显式 readonly > 组下发（可聚焦、不切换，与 disabled 表单语义分立） */
  private isReadonly(): boolean {
    if (this.hasAttr('readonly')) return true
    return this.hasAttr('data-group-readonly')
  }

  /** 尺寸档解析链：单项显式 > 组下发 > provider 注入 > medium（非法值静默回落 medium） */
  private resolveSize(): string {
    const own = this.getAttribute('size')
    if (own != null && own !== '') return normalizeChoice(own, 'medium', VALID_SIZES)
    const group = this.getAttribute('data-group-size')
    if (group != null && group !== '') return normalizeChoice(group, 'medium', VALID_SIZES)
    return normalizeChoice(this.injectValue('size', 'medium'), 'medium', VALID_SIZES)
  }

  /**
   * 具名插槽同步：自定义指示器镜像 + description 显隐。
   * 约束：组件永不写 slot 的子树（含 fallback）——Chromium 中 slot 子树变更会再派发该 slot 的
   * slotchange，若由 slotchange 回调触发写入会形成微任务泵死循环（主线程饿死）；
   * 属性文本写入独立的 .desc-text 节点，与 slot 分发并列互斥显示。
   */
  private syncNamedSlots(): void {
    const hasSlotContent = (name: string): boolean => {
      const slot = this.shadow.querySelector<HTMLSlotElement>(`slot[name="${name}"]`)
      return (slot?.assignedElements().length ?? 0) > 0
    }
    this.syncIndicatorTpl('checked-icon', '.indicator-checked')
    this.toggleAttribute('data-custom-checked-icon', hasSlotContent('checked-icon'))

    const descWrap = this.shadow.querySelector<HTMLElement>('.description')
    if (!descWrap) return
    const hasDescSlot = hasSlotContent('description')
    const descText = this.getAttr('description', '')
    // 属性文本写 .desc-text（非 slot 子树）；有 slot 分发时让位隐藏
    const descTextEl = descWrap.querySelector<HTMLElement>('.desc-text')
    if (descTextEl) {
      if (descTextEl.textContent !== descText) descTextEl.textContent = descText
      descTextEl.hidden = hasDescSlot || descText === ''
    }
    descWrap.hidden = !hasDescSlot && descText === ''
  }

  /** template[slot] 指示器通道：template 分发进 slot 无视觉（内容 inert），克隆展开进指示器容器。
   *  克隆走共享工具：兼容静态 HTML（content）与框架 CSR 直插（元素 childNodes）双形态。 */
  private syncIndicatorTpl(slotName: string, indicatorSelector: string): void {
    const indicator = this.shadow.querySelector<HTMLElement>(indicatorSelector)
    if (!indicator) return
    indicator.querySelector('.indicator-tpl')?.remove()
    const tpl = this.querySelector(`template[slot="${slotName}"]`)
    if (!(tpl instanceof HTMLTemplateElement)) return
    const holder = document.createElement('span')
    holder.className = 'indicator-tpl'
    holder.appendChild(cloneSlotContent(tpl))
    indicator.appendChild(holder)
  }

  /** focus-visible 镜像（matches 查询在不支持的环境静默回落 false） */
  private syncFocusVisible(): void {
    let visible = false
    try {
      visible = this.input?.matches(':focus-visible') === true
    } catch {
      visible = false
    }
    this.toggleAttribute('data-focus-visible', visible)
  }

  /**
   * 同名 radio 互斥：本项选中时，清掉文档内所有同 name（非空）的其他 oas-radio。
   * oas-radio-group 会给子项统一分配唯一的组内 name，因此这里按 name 匹配天然兼容
   * 组内互斥逻辑，不会跨组误伤。
   */
  private excludeSameName(): void {
    const name = this.getAttr('name', '')
    if (name === '') return
    for (const other of document.querySelectorAll('oas-radio')) {
      if (other === this) continue
      if (other.getAttribute('name') !== name) continue
      // 互斥清除视同交互影响：目标置脏冻结其 reset 基线（保留初始书写态），
      // 否则其基线会被本次清除刷新为「未选中」，reset 无法恢复默认选中项
      ;(other as OASRadio).checkedDirty = true
      other.removeAttribute('checked')
      const input = other.shadowRoot?.querySelector('input')
      if (input) input.checked = false
    }
  }
}
