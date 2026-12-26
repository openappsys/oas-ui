import { OASElement } from '@oas-ui/core/oas-element'
// options 数据通道渲染 oas-checkbox 需保证自定义元素已定义（运行时副作用导入）
import './oas-checkbox.js'
import type { OASCheckbox } from './oas-checkbox.js'
import { normalizeChoice } from '../../shared/choice.js'
import { normalizeSize, THREE_SIZES } from '../../shared/size.js'

/** size/status 归一化白名单（与单项侧一致，非法值不下发） */
const VALID_SIZES = THREE_SIZES
const VALID_STATUSES = ['error', 'warning', 'success'] as const

/** 组 options 数据通道的选项模型（与子元素声明式通道等价收敛） */
export interface CheckboxOption {
  label: string
  value: string
  disabled?: boolean
  /** 选项级辅助文本（下发子项 description） */
  description?: string
  /** 标记该项为全选选项（组内自动联动勾选/半选，不参与组 value） */
  checkAll?: boolean
}

const STYLE = `
:host {
  display: block;
  font-family: inherit;
}
:host([hidden]) {
  display: none;
}
fieldset {
  border: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: var(--oas-space-2);
}
legend {
  padding: 0;
  margin-bottom: var(--oas-space-1);
  color: var(--oas-color-text-secondary);
  font-size: var(--oas-font-size-sm);
}
/* ---- direction 横排：flex-wrap 换行，列距放宽到 space-4 ---- */
:host([data-direction='horizontal']) fieldset {
  flex-direction: row;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: var(--oas-space-2) var(--oas-space-4);
}
/* ---- options 数据通道：light 声明式让位（子项渲染进 shadow options 容器） ---- */
.options {
  display: contents;
}
.status {
  display: flex;
  align-items: center;
  gap: var(--oas-space-2);
  color: var(--oas-color-text-secondary);
  font-size: var(--oas-font-size-sm);
}
.status[hidden] {
  display: none;
}
.spinner {
  width: 14px;
  height: 14px;
  flex: none;
  border-radius: 50%;
  border: 2px solid var(--oas-color-border);
  border-top-color: var(--oas-color-primary);
  animation: oas-status-spin 0.8s linear infinite;
}
@keyframes oas-status-spin {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .spinner {
    animation: none;
  }
}
:host([data-options-mode]) .slot-items {
  display: none;
}
`

export class OASCheckboxGroup extends OASElement {
  static override get observedAttributes(): string[] {
    return ['value', 'disabled', 'options', 'loading', 'direction', 'max', 'min', 'size', 'status', 'readonly']
  }

  /**
   * @apiProperty 当前值（多选勾选值数组）：等价既有 parseValue()——解析受控 `value` 属性
   * 的 JSON 数组（组内固定为「选项标识」字符串集合），与 oas-change detail 形态一致。
   */
  get value(): string[] {
    return this.parseValue()
  }

  /**
   * 程序性写值（受控赋值即生效语义）：写受控 `value` 属性（JSON 数组）并强制 collect()
   * 同步各子项勾选态/全选联动，不派发任何事件。同值 `setAttribute` 不触发
   * attributeChangedCallback，显式 collect 保证生效。
   */
  set value(v: string[] | string) {
    let arr: string[]
    if (Array.isArray(v)) arr = v.map((x) => String(x))
    else if (v == null || v === '') arr = []
    else {
      try {
        const parsed: unknown = JSON.parse(v)
        arr = Array.isArray(parsed) ? parsed.map((x) => String(x)) : [String(v)]
      } catch {
        arr = [String(v)]
      }
    }
    this.setAttribute('value', JSON.stringify(arr))
    this.collect()
  }

  private items: OASCheckbox[] = []
  /** 已挂 oas-change / oas-limit-blocked 监听的子项（去重，修复 collect 重复挂监听机制债） */
  private boundItems = new WeakSet<OASCheckbox>()
  /** options 原文缓存（增量渲染比对） */
  private lastOptionsRaw: string | null = null
  /** 焦点在组内（子项间转移不派发 oas-focus/oas-blur） */
  private focusWithin = false

  get options(): CheckboxOption[] {
    return this.parseOptions(this.getAttr('options', ''))
  }
  set options(value: CheckboxOption[] | string) {
    this.setAttribute('options', typeof value === 'string' ? value : JSON.stringify(value))
  }

  /** 纯函数：SSR 快照与客户端渲染共用同一份模板，保证两路径结构严格一致 */
  private template(): string {
    return `
      <style>${STYLE}</style>
      <fieldset part="group">
        <legend part="legend"><slot name="label"></slot></legend>
        <slot class="slot-items" part="items"></slot>
        <div class="status" part="status" role="status" aria-live="polite" hidden></div>
        <div class="options" part="options"></div>
      </fieldset>
    `
  }

  /** 绑定 slotchange + 组级焦点事件 + 初次收集（render 与水合路径共用） */
  private bind(): void {
    const slot = this.shadow.querySelector('slot:not([name])')
    slot?.addEventListener('slotchange', () => this.collect())
    const fieldset = this.shadow.querySelector('fieldset')
    fieldset?.addEventListener('focusin', () => {
      if (this.focusWithin) return
      this.focusWithin = true
      this.emit('focus')
    })
    fieldset?.addEventListener('focusout', (e) => {
      if (!this.focusWithin) return
      if (this.isInternalFocusTarget((e as FocusEvent).relatedTarget)) return
      this.focusWithin = false
      this.emit('blur')
    })
    this.collect()
  }

  protected override render(): void {
    this.shadow.innerHTML = this.template()
    this.bind()
    this.update()
  }

  /** 真水合：校验 SSR 快照结构（fieldset 与默认 slot 存在）后直接接管，跳过 shadow 重建 */
  protected override hydrate(): boolean {
    if (!this.shadow.querySelector('fieldset')) return false
    if (!this.shadow.querySelector('slot:not([name])')) return false
    this.bind()
    return true
  }

  protected override update(): void {
    // direction 镜像（非法值回落 vertical）
    const direction = this.getAttr('direction', 'vertical')
    this.setAttribute('data-direction', direction === 'horizontal' ? 'horizontal' : 'vertical')
    this.syncOptionsMode()
    this.collect()
    this.syncLoading()
  }

  /**
   * loading / 空态承载（`loading` 布尔属性，向后兼容增量）：异步选项加载期间显示 spinner + 文案，
   * 组内无可选项时显示空态；`aria-busy` 同步到 fieldset，读屏可感知加载中。
   *
   * `data-suppress-empty`（容器内部标记，非公开 API）：外层表单容器已用 `part="options-status"`
   * 给出空态提示时抑制组内同一文案，避免双份提示；组独立使用时无该标记，空态照常显示。
   */
  private syncLoading(): void {
    const loading = this.hasAttr('loading')
    const fieldset = this.shadow.querySelector('fieldset')
    fieldset?.toggleAttribute('aria-busy', loading)
    const status = this.shadow.querySelector<HTMLElement>('.status')
    if (!status) return
    const empty = !loading && !this.hasAttribute('data-suppress-empty') && this.items.length === 0
    status.hidden = !loading && !empty
    if (loading) {
      status.textContent = ''
      const spinner = document.createElement('span')
      spinner.className = 'spinner'
      spinner.setAttribute('aria-hidden', 'true')
      const text = document.createElement('span')
      text.textContent = this.t('loading.loading')
      status.appendChild(spinner)
      status.appendChild(text)
      return
    }
    status.textContent = empty ? this.t('empty.noData') : ''
  }

  /** options 数据通道：属性在场时渲染 shadow 子项（原文未变跳过重建）；缺席时清空让位 light 声明式 */
  private syncOptionsMode(): void {
    const raw = this.getAttribute('options')
    if (raw === null) {
      if (this.lastOptionsRaw !== null) {
        this.lastOptionsRaw = null
        const box = this.shadow.querySelector('.options')
        if (box) box.innerHTML = ''
      }
      this.removeAttribute('data-options-mode')
      return
    }
    this.setAttribute('data-options-mode', '')
    if (raw === this.lastOptionsRaw) return
    this.lastOptionsRaw = raw
    const box = this.shadow.querySelector('.options')
    if (!box) return
    box.innerHTML = ''
    for (const opt of this.parseOptions(raw)) {
      const cb = document.createElement('oas-checkbox')
      cb.setAttribute('value', opt.value)
      if (opt.description) cb.setAttribute('description', opt.description)
      if (opt.disabled) cb.setAttribute('disabled', '')
      if (opt.checkAll) cb.setAttribute('check-all', '')
      cb.textContent = opt.label
      box.appendChild(cb)
    }
  }

  /** 收集子项：options 模式取 shadow 容器内，否则取 light DOM */
  private collectItems(): OASCheckbox[] {
    if (this.hasAttribute('options')) {
      return [...this.shadow.querySelectorAll('.options oas-checkbox')] as OASCheckbox[]
    }
    return [...this.querySelectorAll('oas-checkbox')] as OASCheckbox[]
  }

  private collect(): void {
    const values = this.parseValue()
    const groupDisabled = this.hasAttr('disabled')
    const groupReadonly = this.hasAttr('readonly')
    const groupSize = normalizeSize(this.getAttr('size', ''), VALID_SIZES, '')
    const groupStatus = normalizeChoice(this.getAttr('status', ''), '', VALID_STATUSES)
    this.items = this.collectItems()
    for (const cb of this.items) {
      const isAll = cb.hasAttribute('check-all')
      // 全选项勾选态由 syncCheckAll 联动计算，不随组 value 同步
      if (!isAll) cb.toggleAttribute('checked', values.includes(cb.getAttribute('value') ?? ''))
      // 组级下发走 data-group-*（与子项显式属性分立，不互相覆盖）
      cb.toggleAttribute('data-group-disabled', groupDisabled)
      cb.toggleAttribute('data-group-readonly', groupReadonly)
      if (groupSize) cb.setAttribute('data-group-size', groupSize)
      else cb.removeAttribute('data-group-size')
      if (groupStatus) cb.setAttribute('data-group-status', groupStatus)
      else cb.removeAttribute('data-group-status')
      // 方向随属性下发给子项（min/max）：子项点击时回传方向，组据此派发可区分信号
      const blocked = this.limitBlockedFor(cb, values)
      if (blocked) cb.setAttribute('data-limit-blocked', blocked)
      else cb.removeAttribute('data-limit-blocked')
      // 监听只挂一次（WeakSet 去重；移出组的子项由 handleItemChange 的 items 成员守卫兜底）
      if (!this.boundItems.has(cb)) {
        this.boundItems.add(cb)
        cb.addEventListener('oas-change', this.handleItemChange)
        cb.addEventListener('oas-limit-blocked', this.handleLimitBlocked)
      }
    }
    this.syncCheckAll()
  }

  private handleItemChange = (e: Event): void => {
    const cb = e.target as OASCheckbox
    if (!this.items.includes(cb)) return
    if (cb.hasAttribute('check-all')) {
      this.applyCheckAll(cb)
      return
    }
    const value = cb.getAttribute('value') ?? ''
    const current = new Set(this.parseValue())
    if (cb.hasAttribute('checked')) {
      // max 防御回滚（点击路径已被 data-limit-blocked 拦截，此路覆盖键盘/程序直改）
      const max = this.maxLimit()
      if (max !== null && !current.has(value) && current.size >= max) {
        cb.removeAttribute('checked')
        this.reportLimitBlocked(value, 'max')
        return
      }
      current.add(value)
    } else {
      // min 防御回滚（≤min 时已选项不可取消）
      const min = this.minLimit()
      if (min !== null && current.has(value) && current.size <= min) {
        cb.toggleAttribute('checked', true)
        this.reportLimitBlocked(value, 'min')
        return
      }
      current.delete(value)
    }
    const next = [...current]
    this.setAttribute('value', JSON.stringify(next))
    this.emit('change', { value: next })
  }

  /** 子项数量限制拦截转发：子项 oas-limit-blocked → 组级规范化信号（方向可区分；max 另兼容 exceed-limit） */
  private handleLimitBlocked = (e: Event): void => {
    const cb = e.target as OASCheckbox
    if (!this.items.includes(cb)) return
    // 子项内部信号不向外穿透：宿主只收组级信号（否则同名事件从子项与组各发一次）
    e.stopPropagation()
    const limit = cb.getAttribute('data-limit-blocked') === 'min' ? 'min' : 'max'
    this.reportLimitBlocked(cb.getAttribute('value') ?? '', limit)
  }

  /**
   * 数量限制拦截统一出口（点击拦截与防御回滚共用）：
   * - min：只派 oas-limit-blocked（detail: { value, limit: 'min', min }）——不得冒充 max 越界；
   * - max：派 oas-limit-blocked（detail: { value, limit: 'max', max }）+ 既有 oas-exceed-limit 兼容契约。
   */
  private reportLimitBlocked(value: string, limit: 'min' | 'max'): void {
    if (limit === 'min') {
      this.emit('limit-blocked', { value, limit, min: this.minLimit() })
      return
    }
    const max = this.maxLimit()
    this.emit('exceed-limit', { value, max })
    this.emit('limit-blocked', { value, limit, max })
  }

  /** 全选项（check-all）联动：子项全勾 → 勾选；部分 → 半选；无 → 空态（跳过禁用项） */
  private syncCheckAll(): void {
    const values = this.parseValue()
    for (const cb of this.items) {
      if (!cb.hasAttribute('check-all')) continue
      const selectable = this.selectableValues()
      const count = selectable.filter((v) => values.includes(v)).length
      const all = count > 0 && count === selectable.length
      cb.toggleAttribute('checked', all)
      cb.toggleAttribute('indeterminate', count > 0 && !all)
    }
  }

  /** 全选项点击：目标全选（受 max 截断）/ 取消全选；check-all 项自身不参与组 value */
  private applyCheckAll(cb: OASCheckbox): void {
    void cb
    const selectable = this.selectableValues()
    const values = this.parseValue()
    const allSelected = selectable.length > 0 && selectable.every((v) => values.includes(v))
    let next: string[]
    if (allSelected) {
      next = []
    } else {
      const max = this.maxLimit()
      next = max !== null ? selectable.slice(0, max) : selectable
    }
    this.setAttribute('value', JSON.stringify(next))
    const value = [...next]
    this.emit('change', { value })
  }

  /** 可选值集合：非 check-all 且非显式禁用的子项 value（去空） */
  private selectableValues(): string[] {
    return this.items
      .filter((it) => !it.hasAttribute('check-all') && !it.hasAttribute('disabled'))
      .map((it) => it.getAttribute('value') ?? '')
      .filter((v) => v !== '')
  }

  /** 组数量限制：max 达上限未选项拦截 / min 达下限已选项拦截（双向对称，返回方向供子项回传） */
  private limitBlockedFor(cb: OASCheckbox, values: string[]): 'min' | 'max' | null {
    if (cb.hasAttribute('check-all')) return null
    const value = cb.getAttribute('value') ?? ''
    const checked = values.includes(value)
    const max = this.maxLimit()
    if (max !== null && !checked && values.length >= max) return 'max'
    const min = this.minLimit()
    if (min !== null && checked && values.length <= min) return 'min'
    return null
  }

  private maxLimit(): number | null {
    return this.positiveIntAttr('max')
  }

  private minLimit(): number | null {
    return this.positiveIntAttr('min')
  }

  private positiveIntAttr(name: string): number | null {
    const n = Number.parseInt(this.getAttr(name, '').trim(), 10)
    return Number.isNaN(n) || n <= 0 ? null : n
  }

  /** 焦点转移目标是否仍在组内（light 子项 / shadow options 子项 / 其 shadow 内部） */
  private isInternalFocusTarget(related: EventTarget | null): boolean {
    if (!(related instanceof Node)) return false
    const fieldset = this.shadow.querySelector('fieldset')
    if (fieldset?.contains(related) || this.contains(related)) return true
    return this.items.some((it) => it === related || (it.shadowRoot?.contains(related) ?? false))
  }

  private parseValue(): string[] {
    const raw = this.getAttr('value', '[]')
    try {
      const parsed = JSON.parse(raw)
      return Array.isArray(parsed) ? parsed.filter((v) => typeof v === 'string') : []
    } catch {
      return []
    }
  }

  private parseOptions(raw: string): CheckboxOption[] {
    try {
      const parsed = JSON.parse(raw)
      return Array.isArray(parsed)
        ? parsed.filter(
            (o): o is CheckboxOption => !!o && typeof o === 'object' && typeof (o as CheckboxOption).value === 'string',
          )
        : []
    } catch {
      return []
    }
  }
}
