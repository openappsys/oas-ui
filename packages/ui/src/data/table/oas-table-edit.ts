import { isImeKeyEvent } from '@oas-ui/core/ime'
import type { ReactiveController } from '@oas-ui/core/oas-element'
import { editPath } from '@oas-ui/icons/icons/edit'
import type { EditOption, TableValidationRule, TableColumn, TableEditCapability } from './oas-table.js'
// 行内交互宿主排除清单 + checkbox 真值判定：双击进编辑判定与行点击共用同一份排除清单，
// checkbox 展示与编辑初值/提交共用同一份 isTruthyCell（单一事实来源，均居零依赖共享叶子；
// 勿从 oas-table.js 值导入——会把宿主核心子图拖进 edit L3 按需链，守卫见 same-origin-guard.test.ts）
import { ROW_INTERACTIVE_EXCLUSION, isTruthyCell } from './oas-table-interactive.js'
// 行键计算（数据层同源工具：row-key 缺失时按行对象缓存 JSON.stringify 回退）
import { rowKeyValue } from './model-core/row-key.js'

/**
 * 校验文案取词函数（与宿主 translateText 同签名）：runValidationRules 的 i18n 注入点
 * （纯函数不直接依赖 i18n 注册表——文案随宿主 locale / config-provider 就近解析）。
 */
export type RuleTextFn = (key: string, params?: Record<string, string | number>) => string

/**
 * 声明式校验求值（rules 纯函数面）：按数组顺序求值，返回首个失败规则的文案
 * （rule.message 优先，缺省走 i18n：required → form.valueMissing、minLength/maxLength/
 * pattern → schemaForm 同名文案）；全部通过返回 undefined。
 *
 * 语义细则：
 * - required：trim 后空串即失败（空白串视为空）；
 * - minLength / maxLength / pattern：空值一律跳过（空值归属 required 管——清空单元格
 *   不该报「格式不对」，与表单校验通行约定一致）；长度判定与 required 同口径用
 * **trim 后的值**（首尾空白不计入长度）；
 * - pattern：RegExp / 字符串两形态（字符串形态让 attribute JSON 列声明通道可用）；
 * RegExp 的 lastIndex 在每次测试前重置（/g 标志的粘滞状态会让连续校验结果漂移）；
 * 非法 pattern 字符串构造失败按**不匹配处理**（ fail-closed：配置缺陷宁可误拦并
 *   告警，不放行——与注释语义一致）并 devWarn 一次性提示；
 * - 求值确定性：不抛错（列配置缺陷不在热路径炸编辑链路）。
 */
export function runValidationRules(
  rules: TableValidationRule[],
  value: string,
  row: Record<string, unknown>,
  t: RuleTextFn,
): string | undefined {
  void row // 行上下文为未来条件规则预留（当前规则词汇不消费；参数位置与 validate 对齐）
  const trimmed = value.trim()
  const empty = trimmed === ''
  for (const rule of rules) {
    if (rule.required && empty) return rule.message || t('form.valueMissing')
    if (empty) continue
    if (rule.minLength !== undefined && trimmed.length < rule.minLength) {
      return rule.message || t('schemaForm.minLength', { min: rule.minLength })
    }
    if (rule.maxLength !== undefined && trimmed.length > rule.maxLength) {
      return rule.message || t('schemaForm.maxLength', { max: rule.maxLength })
    }
    if (rule.pattern !== undefined) {
      let re: RegExp | null = null
      try {
        re = isRegExpValue(rule.pattern) ? rule.pattern : new RegExp(rule.pattern)
      } catch {
        // fail-closed：非法 pattern 构造失败视为不匹配（配置缺陷误拦优于静默放行）；
        // 模块级去重告警一次，可诊断
        re = null
        if (!invalidPatternWarned) {
          invalidPatternWarned = true
          console.warn('[oas-table] rules[].pattern 非法（RegExp 构造失败）：该规则按不匹配处理（fail-closed）')
        }
      }
      if (re) {
        // /g /y 标志的 lastIndex 粘滞状态会让同一 RegExp 连续 test 结果漂移，先归零
        re.lastIndex = 0
        if (!re.test(trimmed)) return rule.message || t('schemaForm.pattern')
      } else {
        return rule.message || t('schemaForm.pattern')
      }
    }
  }
  return undefined
}

/** 非法 pattern 的 dev 告警去重（模块级一次） */
let invalidPatternWarned = false

/** 测试专用：重置非法 pattern 告警去重（复审 M-9：模块级去重会让 warn 断言依赖执行顺序） */
export function resetInvalidPatternWarnDedup(): void {
  invalidPatternWarned = false
}

/** RegExp 判定（cross-realm 安全：iframe/vm 传入的正则 instanceof 失效——复审 M-3） */
function isRegExpValue(v: unknown): v is RegExp {
  return Object.prototype.toString.call(v) === '[object RegExp]'
}

/**
 * 行内编辑能力（edit 能力包）：把「编辑 + 校验 machinery」从 OASTableBase 外置为
 * ReactiveController，经能力注册表（oas-table-capability.js）注入宿主。
 *
 * 与列设置能力（纯行为类，hostUpdated 后扫 DOM 绑事件）不同：编辑与渲染管线深度耦合
 * ——buildRow 的 editable/actions 分支要按编辑态渲染单元格、退出编辑要经 cellNode
 * 重画富内容、EditState 持有 DOM 引用。因此本 controller 同时实现 TableEditCapability
 * 的渲染挂接点（decorateCell / renderActionCell / settleEdit），由宿主在渲染管线中回调；
 * 其余编辑交互（双击/Enter/F2 进编辑、input/select 编辑器、校验、提交/取消）全部内聚在本文件。
 *
 * 宿主能力经 TableEditHost 面访问（与列设置一致：controller 不感知宿主实现细节）。
 */

/** 行内编辑宿主能力面（OASTableBase 公开实现；controller 仅经此访问宿主） */
export interface TableEditHost {
  /** 有效列（column-keys / hidden 过滤后的渲染列，与 buildRow 用同一份） */
  effectiveColumns(): TableColumn[]
  /** 重绘单元格为常规展示内容（尊重 render/cellTemplate 富内容；编辑退出/取消后还原用） */
  paintCell(td: HTMLTableCellElement, col: TableColumn, row: Record<string, unknown>): void
  /** 翻译内置文案（就近 config-provider / locale） */
  translateText(key: string, params?: Record<string, string | number>): string
  /** 派发编辑结果事件（提交/取消/校验拒绝；事件名集中于此，detail 由本 controller 组好） */
  notifyEdit(
    kind: 'edit' | 'edit-cancel' | 'edit-invalid',
    detail: {
      rowIndex: number
      key: string
      column: string
      value: string
      oldValue?: string
      oldRawValue?: unknown
      message?: string
    },
  ): void
  /** 行数据（提交回写时经此取当前全量） */
  readonly data: Array<Record<string, unknown>>
}

/** 行内编辑进行中的单元格状态（同一时刻至多一格在编辑） */
interface EditState {
  /** 绝对数据行号（事件 rowIndex；windowed 为全量绝对行，其余为展示集数据行序，与 oas-cell-click 同口径） */
  displayIndex: number
  /** 行唯一键 */
  key: string
  /** 列 key */
  colKey: string
  /** 行数据引用（非受控提交时回写） */
  row: Record<string, unknown>
  /** 编辑单元格 */
  td: HTMLTableCellElement
  /** 编辑前原值（字符串形态） */
  oldValue: string
  /** 编辑前的原始数据形态（number / boolean / string[] 等在撤销回写时保持类型） */
  oldRawValue: unknown
  /** 编辑器类型：input / select（原生通道）/ component（editComponent 组件通道）/ overlay（浮层组件通道） */
  editor: 'input' | 'select' | 'component' | 'overlay'
  /** component 态的编辑器元素（value 属性语义的任意 WC） */
  componentEl: HTMLElement | null
  /** 浮层多值编辑器（oas-select multiple）：读值/提交走字符串数组形态（空数组为合法值） */
  multiEditor: boolean
  /** multiEditor 的初值快照（未变更判定用；非多值编辑器为 null） */
  oldArray: string[] | null
}

const EDIT_ICON = `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${editPath}</svg>`

/**
 * 浮层类编辑器组件名单（editComponent 第二期 + multi-select 列默认编辑器）。
 * 这些组件的浮层面板挂在自身 shadow 内（select 为 position: fixed 的 .dropdown，仍在
 * 组件 shadowRoot 里），面板内点击会引发「焦点离开编辑器宿主」的 focusout——第一期
 * 通用失焦提交链会把面板内交互误判为离开编辑器（未选完就提交/拆编辑器）。
 * 名单内组件改走 buildOverlayEditor 浮层通道：自动展开、失焦抑制、Esc 双层级；
 * 名单外组件保持第一期通用组件通道。库内新增浮层编辑类组件时同步本名单。
 */
const OVERLAY_EDITOR_TAGS: ReadonlySet<string> = new Set(['oas-select', 'oas-date-picker'])

/** multi-select 列的默认浮层编辑器（第一期逗号分隔 input 通道已退役） */
const MULTI_SELECT_EDITOR_TAG = 'oas-select'

export class TableEditController implements ReactiveController, TableEditCapability {
  readonly decorateOrder = 10
  private hostEl: HTMLElement & TableEditHost
  private editState: EditState | null = null
  /** click 委托绑定的稳定 <table> 节点（重连幂等） */
  private delegatedTable: HTMLTableElement | null = null
  /** 编辑期间挂到表格 shadowRoot 的关联 label 守卫是否在场（幂等拆挂开关） */
  private labelGuardsActive = false
  /** 关联 label 按下的短生命周期失焦豁免标记：mousedown 默认动作先于 click 到达，
   *  一旦漏网（焦点被打到 body），handleEditorBlur 见标记即豁免本次提交 */
  private labelPressGuard = false
  private labelPressGuardTimer: ReturnType<typeof setTimeout> | null = null
  /** 手工双击判定的上一击签名（行 key + 列 key + 时间戳） */
  private lastCellClick: { key: string; col: string; time: number } | null = null
  /**
   * 手工双击判定命中后期望的原生 dblclick 回声（真实输入序列 click→click→dblclick 的第三段）。
   * 无重建场景（checkable 表 / 编辑期可编辑格点击不触发行选中重建）下浏览器照常派发 dblclick，
   * 与手工判定双路命中同一目标格——校验拦截场景双路重入会把 oas-edit-invalid 派发两次
   * （同格重入守卫只去重「进入成功」，被拦截时 editState 未变、守卫不命中）。
   * 标记只吞「紧跟手工判定之后的那一次回声」；用户随后新发起的双击重新走 click 判定、
   * 必然再次置位标记，不受影响。
   */
  private nativeEcho: { key: string; col: string } | null = null
  /**
   * 提交重入守卫：submitEdit 的校验拒绝分支会 focusEditor + notifyEdit——宿主在
   * oas-edit-invalid 监听器里移焦（错误汇总，table.md 明文用法）会让编辑器同步再失焦，
   * 无守卫时形成 submitEdit ↔ focusout 同步递归（实测单次失焦派生 22 次 invalid 直至栈溢出）。
   * handleEditorBlur 开头见守卫即退。
   */
  private submitting = false
  /**
   * 连续校验拒绝去重备忘：同格同值的 submitEdit 拒绝派发只发一次——「失焦被豁免 +
   * 点击通道补提交」（真浏览器焦点落表内容器的常态）会对同一非法值重复走到拒绝分支，
   * 重复派发 oas-edit-invalid 会误导宿主（错误汇总重复计数）。记忆在「进入编辑」与
   * 「提交成功」时清零；值或格变化视为新拒绝、照常派发。
   */
  private lastInvalid: { key: string; col: string; value: string } | null = null

  constructor(host: HTMLElement & TableEditHost) {
    this.hostEl = host
  }

  /** 宿主连接：把 click 委托到稳定的 <table> 容器（手工双击判定） */
  hostConnected(): void {
    this.bindDelegatedClick()
  }

  /** 宿主断开连接：解绑委托 + 清掉进行中编辑对已脱离 DOM 节点的引用（重连后 update 整体重建） */
  hostDisconnected(): void {
    this.delegatedTable?.removeEventListener('click', this.onTableClick)
    this.delegatedTable?.removeEventListener('dblclick', this.onTableDblClick)
    this.delegatedTable = null
    this.lastCellClick = null
    this.nativeEcho = null
    this.teardownOverlayGuards()
    this.teardownLabelGuards()
    this.editState = null
  }

  /**
   * 双击进编辑必须手工判定且委托到稳定容器（原生 dblclick 在此架构下不可靠）：
   * 真实双击的首击触发行选中切换 → update() 同步重建 tbody → 被击 td 脱离文档 →
   * 浏览器判定两次点击目标不同，**dblclick 事件根本不派发**（逐 td 绑定/容器委托都收不到）。
   * 但两次 click 都会冒泡到 update 中存活的 <table> 节点——按「同行同列 + 时间窗」
   * 手工判定双击；命中时目标 td 已被重建（tr 选中处理器先于本委托执行），经 findRow/cellOf
   * 重查活节点再进编辑。判定窗口取 Windows 默认双击间隔 500ms。
   */
  private bindDelegatedClick(): void {
    if (this.delegatedTable) return
    const table = this.hostEl.shadowRoot?.querySelector('table') as HTMLTableElement | null
    if (!table) return
    this.delegatedTable = table
    table.addEventListener('click', this.onTableClick)
    table.addEventListener('dblclick', this.onTableDblClick)
  }

  /**
   * 原生 dblclick 兜底：无重建场景（如 checkable 表首击不触发行选中重建、编辑期可编辑格
   * 点击不让位重建）浏览器正常派发；与手工判定相继命中同一格时经 enterEdit 同格重入守卫
   * 去重，不会重置进行中的编辑器。真实输入序列里 dblclick 是手工判定命中后的回声——
   * 回声标记在场且目标一致时消费并跳过（校验拦截场景双路重入会双派发 oas-edit-invalid）。
   */
  private onTableDblClick = (e: MouseEvent): void => {
    const target = e.target as HTMLElement | null
    if (!target) return
    // 双击落在行内交互宿主（原生控件/库内交互组件/逃生口容器）上不进入编辑：
    // 内嵌 oas-button 等控件会被误判为「双击编辑」（与行点击排除同一清单）
    if (target.closest(ROW_INTERACTIVE_EXCLUSION)) return
    const td = target.closest('td.editable-cell') as HTMLTableCellElement | null
    if (!td) return
    // 原生 dblclick 回声去重：手工双击判定已处置本次双击并留下回声标记（见 nativeEcho）。
    // 标记无条件的、只存活一次——下一个 dblclick 到达即消费，不匹配照常进编辑
    //（合成单发 dblclick / 标记过期的兜底路径不受影响）
    const echo = this.nativeEcho
    this.nativeEcho = null
    if (
      echo &&
      echo.key === (td.closest('tr')?.getAttribute('data-key') ?? '') &&
      echo.col === (td.getAttribute('data-col') ?? '')
    ) {
      return
    }
    this.enterEdit(td)
  }

  /** 委托的 click 处理：排除交互宿主内部；同行同列 500ms 内两击 = 双击进编辑 */
  private onTableClick = (e: MouseEvent): void => {
    const target = e.target as HTMLElement | null
    if (!target) return
    // 与 dblclick 兜底同源：行内交互宿主（含 data-oas-row-click-ignore 逃生口）上的
    // 连点不参与双击判定（否则控件上的快速两击会误判为「双击编辑」进入编辑态）
    if (target.closest(ROW_INTERACTIVE_EXCLUSION)) return
    const td = target.closest('td.editable-cell') as HTMLTableCellElement | null
    if (!td) return
    const sig = {
      key: td.closest('tr')?.getAttribute('data-key') ?? '',
      col: td.getAttribute('data-col') ?? '',
      time: Date.now(),
    }
    const prev = this.lastCellClick
    this.lastCellClick = sig
    if (!prev || prev.key !== sig.key || prev.col !== sig.col || sig.time - prev.time >= 500) {
      return
    }
    // 命中双击：本击已触发选中重建（tr 处理器先行），e.target 的 td 已脱离文档，重查活节点。
    // 留下原生 dblclick 回声标记（真实输入序列中回声必随本次 click 之后到达）
    this.lastCellClick = null
    this.nativeEcho = { key: sig.key, col: sig.col }
    const freshTr = this.findRow(sig.key)
    const freshTd = freshTr ? this.cellOf(freshTr, sig.col) : null
    if (freshTd) this.enterEdit(freshTd)
  }

  // ==================== 渲染挂接点（宿主 buildRow / update 调用） ====================

  /** 可编辑单元格：可聚焦，Enter/F2 进编辑（双击走 <table> 稳定容器的手工判定委托，见
      bindDelegatedClick；编辑器内部按键会冒泡到此，需排除避免提交后被重入编辑） */
  decorateCell(td: HTMLTableCellElement, col: TableColumn): void {
    if (!this.editingEnabled(col)) return
    td.tabIndex = 0
    td.classList.add('editable-cell')
    // 可感知线索：title 提示进入方式 + 铅笔图标（hover/focus-visible 时显现）
    td.title = this.hostEl.translateText('table.editHint')
    this.appendEditAffordance(td)
    td.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.target !== td) return
      if (e.key === 'Enter' || e.key === 'F2') {
        e.preventDefault()
        this.enterEdit(td)
      }
    })
  }

  /** 操作列单元格：非编辑态显示 编辑，编辑态显示 保存/取消 */
  renderActionCell(td: HTMLTableCellElement, tr: HTMLTableRowElement): void {
    const key = tr.getAttribute('data-key') ?? ''
    const isEditing = this.editState?.key === key
    td.textContent = ''
    const save = document.createElement('button')
    save.className = 'action-btn save'
    save.setAttribute('part', 'action-save')
    save.textContent = this.hostEl.translateText('table.save')
    save.addEventListener('click', (e) => {
      e.stopPropagation()
      this.submitEdit()
    })
    const cancel = document.createElement('button')
    cancel.className = 'action-btn danger'
    cancel.setAttribute('part', 'action-cancel')
    cancel.textContent = this.hostEl.translateText('table.cancel')
    cancel.addEventListener('click', (e) => {
      e.stopPropagation()
      this.cancelEdit()
    })
    const edit = document.createElement('button')
    edit.className = 'action-btn'
    edit.setAttribute('part', 'action-edit')
    edit.textContent = this.hostEl.translateText('table.edit')
    edit.addEventListener('click', (e) => {
      e.stopPropagation()
      this.editRow(key)
    })
    // 两态按钮组同槽叠放（inline-grid 同格）：格子宽恒为两组最大值，进/出编辑操作列不宽窄跳变
    const editGroup = document.createElement('span')
    editGroup.className = `action-group${isEditing ? ' group-hidden' : ''}`
    editGroup.appendChild(edit)
    const editingGroup = document.createElement('span')
    editingGroup.className = `action-group${isEditing ? '' : ' group-hidden'}`
    editingGroup.append(save, cancel)
    const stack = document.createElement('span')
    stack.className = 'action-stack'
    stack.append(editGroup, editingGroup)
    td.appendChild(stack)
  }

  /**
   * 外部重渲染（数据/排序/滚动/仅 selected 快路径等任一轮 update）前静默取消进行中的编辑。
   *
   * 完整退出编辑（与 exitEdit 同口径）：移除编辑器 DOM、还原单元格内容、清除
   * td[data-editing] / th[data-editing-col] 标记、刷新操作列。此前只清逻辑态（editState）
   * 不动 DOM——在「不重建行 DOM」的增量快路径（如仅 selected 变化）下会留下三方撕裂：
   * 编辑器在、标记在（api.isEditing 读标记恒 true）、却不响应 Enter/Esc。清编辑是常数
   * 操作（paintCell + 属性/类名清理 + 操作列按钮重画），不触行重建，快路径性能初衷不受影响；
   * 全量重建路径本就整体重建 tbody，paintCell 作用在即将销毁的节点上同样无害。
   */
  settleEdit(): void {
    const st = this.editState
    if (!st) return
    this.exitEdit(st)
  }

  /** 是否有进行中的编辑（宿主行点击判定用：可编辑格点击让位编辑交互，见 buildRow 行点击处理器） */
  hasActiveEdit(): boolean {
    return this.editState !== null
  }

  /**
   * 同屏交互触发的提交路径（checkable 勾选变更）：委托 submitEdit——提交成功（含未变更
   * 静默退出、空值取消）返回 true 且编辑已完整收尾；校验拦截返回 false，编辑态保留
   * （oas-edit-invalid 已派发、焦点已还编辑器）。与 settleEdit（外部重渲染/滚动重建的
   * 静默拆，刻意语义）互补：勾选控件的编辑器失焦因 relatedTarget 在 shadow 内被豁免，
   * 提交由本通道承担（同格同值的连续校验拒绝由 lastInvalid 备忘去重，见该字段）。
   */
  submitActiveEdit(): boolean {
    return this.submitEdit()
  }

  // ==================== 编辑交互 ====================

  /** 表格级 editable 开关 + 列级 editable 双重要求 */
  private editingEnabled(col: TableColumn): boolean {
    return this.hostEl.hasAttribute('editable') && Boolean(col.editable)
  }

  /** 可编辑单元格挂铅笔图标（右上角绝对定位，hover/focus-visible 时显现；aria-hidden 不给读屏噪音） */
  private appendEditAffordance(td: HTMLTableCellElement): void {
    const icon = document.createElement('span')
    icon.className = 'cell-edit-icon'
    icon.setAttribute('aria-hidden', 'true')
    icon.innerHTML = EDIT_ICON
    td.appendChild(icon)
  }

  /** 双击 / Enter / F2 / 操作列按钮 → 进入编辑模式 */
  private enterEdit(td: HTMLTableCellElement): void {
    // 新编辑周期：清拒绝去重备忘（上一格/上一值的拒绝不影响本格的首次拦截派发）
    this.lastInvalid = null
    // 同格重入守卫：本格已在编辑时静默跳过（手工双击判定与原生 dblclick 可能相继命中同一格，
    // 重复进入会销毁进行中的编辑器并重置用户已输入内容）
    if (this.editState?.td === td) return
    // 防御：两次点击之间表格重渲染导致 td 被整体重建（脱离文档）时不再进入编辑，
    // 否则编辑器会创建在游离节点上（不可见但状态被占用）
    if (!td.isConnected) return
    const colKey = td.getAttribute('data-col') ?? ''
    if (!colKey) return
    const col = this.hostEl.effectiveColumns().find((c) => c.key === colKey)
    if (!col || !this.editingEnabled(col)) return
    // 另一格正在编辑：先提交旧格（非受控时可能触发重渲染，需重查 td）；
    // 提交被校验拦截时不切格——留在旧格继续编辑，避免旧格残留孤儿编辑器（复审 I-4）；
    // 焦点交还旧格编辑器（双击/点击已把焦点带到新格 td——复审）
    if (this.editState && this.editState.td !== td) {
      // 提交前捕获旧编辑态：submitEdit 成功即清态，且非受控回写会同步重建 tbody
      const prev = this.editState
      if (!this.submitEdit()) {
        // 提交被校验拦截：切格中止留在旧格。焦点交还由 submitEdit 失败分支的统一
        // focusEditor 承担——在此重复调用会在宿主 edit-invalid 监听器移焦后抢回焦点
        return
      }
      const key = this.rowKeyOf(td)
      let freshTr = this.findRow(key)
      if (!freshTr) {
        // 活节点重查键感知「行键列已编辑」（缺陷 B）：游离 td 上的 data-key 是旧键，重建行
        // 已挂新键。按游离行 data-row-index 回落重查——不排序/不分组/不筛选时提交只改值、
        // 行序不变，重建后同逻辑行同位（buildRow 无条件写入，精确命中）；相比按提交后新键
        // findRow 的回落，此法重名键安全（新键撞其他行时键查首格命中会错行）。
        // ⚠️ 展示序依赖行键列时（按该列排序/分组/筛选）改值会跨位：旧 index 在新展示序里
        // 可能指向另一逻辑行——回落命中后必须校验行键 === 提交后新键（取提交时原地改写的
        // 行对象），不等即维持安全失败（提交已回写，仅不自动切格），绝不错行开编辑器。
        // 游离行 index 缺失的构造 DOM 同样维持「不切格」旧行为。
        const idx = td.closest('tr')?.getAttribute('data-row-index') ?? null
        if (idx !== null) {
          const hit = this.hostEl.shadowRoot?.querySelector<HTMLTableRowElement>(
            `tbody tr[data-row-index="${CSS.escape(idx)}"]`,
          )
          const rowKeyAttr = this.hostEl.getAttribute('row-key') ?? 'key'
          // 行键取值对齐单一事实源 rowKeyValue（键字段 null/undefined 时回落 JSON.stringify——
          // 手拼 prev.row[field] 在 null 键形态下不等真实 data-key，只会保守失败不会错行，但口径不一）
          const committedKey = prev.row ? String(rowKeyValue(prev.row, rowKeyAttr)) : ''
          if (hit && hit.getAttribute('data-key') === committedKey) freshTr = hit
        }
      }
      const freshTd = freshTr ? this.cellOf(freshTr, colKey) : null
      if (!freshTd) return
      td = freshTd
    }
    const tr = td.closest('tr') as HTMLTableRowElement | null
    if (!tr) return
    const key = tr.getAttribute('data-key') ?? ''
    const row = this.findDataRow(key) ?? {}
    // 编辑前原值（字符串形态）：multi-select 数组天然 join 为逗号形态展示
    const oldValue = String(row[colKey] ?? '')
    const rawValue = row[colKey]
    const oldRawValue = Array.isArray(rawValue) ? [...rawValue] : rawValue
    const displayIndex = this.displayIndexOf(tr)
    // 编辑器分派：editComponent 显式指定（浮层名单内走浮层通道，否则通用组件通道）>
    // 列 type 专属编辑器（checkbox 开关 / select 原生通道 / multi-select 浮层多选）>
    // editor 声明（select）> 默认原生 input
    const overlayTag = col.editComponent
      ? OVERLAY_EDITOR_TAGS.has(col.editComponent)
        ? col.editComponent
        : null
      : col.type === 'multi-select'
        ? MULTI_SELECT_EDITOR_TAG
        : null
    const multiOverlay = overlayTag === MULTI_SELECT_EDITOR_TAG && col.type === 'multi-select'
    const multiInitial = multiOverlay ? this.parseMultiInitial(row[colKey]) : null
    let editor: HTMLInputElement | HTMLSelectElement | HTMLElement
    let kind: EditState['editor']
    if (overlayTag) {
      editor = this.buildOverlayEditor(col, key, oldValue, overlayTag, multiInitial)
      kind = 'overlay'
    } else if (col.editComponent) {
      editor = this.buildFormComponentEditor(col, key, oldValue)
      kind = 'component'
    } else if (col.type === 'checkbox') {
      editor = this.buildCheckboxEditor(col, key, oldValue)
      kind = 'component'
    } else if (col.type === 'select' || col.editor === 'select') {
      editor = this.buildSelectEditor(col, key, oldValue)
      kind = 'select'
    } else {
      editor = this.buildInputEditor(col, key, oldValue)
      kind = 'input'
    }
    // 不可见占位：保留原单元格文本的布局贡献（auto 表格布局下列宽/行高与常态逐像素一致），
    // 编辑器绝对定位覆于其上零贡献——进/出编辑不撑列、不挤邻列、不跳行高
    const sizer = document.createElement('span')
    sizer.className = 'cell-editor-sizer'
    sizer.setAttribute('aria-hidden', 'true')
    sizer.textContent = td.textContent ?? ''
    td.textContent = ''
    td.append(sizer, editor)
    td.classList.add('editing')
    td.setAttribute('data-editing', 'true')
    this.headerTh(colKey)?.setAttribute('data-editing-col', 'true')
    this.editState = {
      displayIndex,
      key,
      colKey,
      row,
      td,
      oldValue,
      oldRawValue,
      editor: kind,
      componentEl: kind === 'component' || kind === 'overlay' ? (editor as HTMLElement) : null,
      multiEditor: multiOverlay,
      oldArray: multiInitial,
    }
    // preventScroll：默认聚焦会让浏览器 scrollIntoView 编辑器（行虚拟下产生微 scroll →
    // 滚动重建路径 settleEdit 静默拆掉刚打开的编辑器——双击进编辑 30ms 内即被拆除，实测复现）
    editor.focus({ preventScroll: true })
    if (editor instanceof HTMLInputElement) editor.select()
    // 关联 label 守卫（shadowRoot 级 capture）：编辑期间点击指向编辑器的 label 是
    // 控件的关联激活区域（a11y 通行语义），不得按「外部点击」提交/拆除编辑
    this.setupLabelGuards()
    // 声明式 rules：trigger='change' 的即时校验（值变化即验，错误即时显示/清除）
    this.setupLiveRulesValidation(col, editor)
    // 浮层编辑器：进入编辑自动展开面板 + 挂 document 级守卫（Esc 双层级 / 失焦抑制）
    if (kind === 'overlay') {
      this.openOverlayEditor(editor as HTMLElement)
      this.setupOverlayGuards()
    }
    this.refreshActionCells()
  }

  /**
   * trigger='change' 规则的即时校验挂接（声明式 rules）：监听编辑器的原生 input 事件
   * （composed——oas-input 等组件编辑器内部输入会冒泡到宿主）；select 通道 change 即提交
   * （提交全量校验覆盖，不重复挂接）。视觉反馈与提交通道**同强度**：错误条 +
   * td data-invalid（danger 底色 + 内环）同步增删——change 校验失败也整格红底，修正即
   * 全部清除，不出现「无文案但红底」的自相矛盾态。不派发事件、不写数据——提交通道仍
   * 全量校验（含 blur 触发规则），oas-edit-invalid 只在提交失败时派发。
   * IME 守卫：组词中途（compositionstart→compositionend，或 input.isComposing）不校验
   * ——拼音字母会先落进 value，逐键校验必然误报；compositionend（上屏）后补校验一次。
   */
  private setupLiveRulesValidation(col: TableColumn, editor: HTMLElement): void {
    const rules = col.rules?.filter((r) => r.trigger === 'change')
    if (!rules || rules.length === 0) return
    if (editor instanceof HTMLSelectElement) return
    let composing = false
    const live = (): void => {
      const st = this.editState
      if (!st) return
      const raw = this.readEditorRawValue(st)
      const value = Array.isArray(raw) ? raw.join(',') : raw
      const msg = runValidationRules(rules, value, st.row, (key, params) => this.hostEl.translateText(key, params))
      this.renderEditError(st, msg)
      // data-invalid 与错误条同步增删（与提交通道同视觉：danger 底色 + 内环）
      if (msg) st.td.setAttribute('data-invalid', 'true')
      else st.td.removeAttribute('data-invalid')
    }
    editor.addEventListener('compositionstart', () => {
      composing = true
    })
    editor.addEventListener('compositionend', () => {
      composing = false
      live() // 组词上屏（最终值确定）即补校验一次
    })
    editor.addEventListener('input', (e) => {
      // IME 组合中跳过：双保险（composing 标志 + 事件 isComposing——部分引擎事件先于标志）
      if (composing || isImeKeyEvent(e as InputEvent)) return
      live()
    })
  }

  private buildInputEditor(col: TableColumn, key: string, value: string): HTMLInputElement {
    const input = document.createElement('input')
    input.type = 'text'
    // size=1：input 默认 size=20 的内在宽度（≈170px+）会成为 auto 表格布局下本列的
    // min-content 贡献，进编辑时把整列撑宽、邻列挤窄文字换行、行高联动跳变；
    // size=1 压掉内在贡献，实际宽度由 CSS width:100% 决定（贴合原单元格）
    input.size = 1
    input.className = 'cell-editor'
    input.setAttribute('part', 'cell-editor')
    input.value = value
    input.setAttribute('aria-label', this.hostEl.translateText('table.editCell', { column: col.title, key }))
    input.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault()
        this.submitEdit()
      } else if (e.key === 'Escape') {
        e.preventDefault()
        this.cancelEdit()
      }
    })
    input.addEventListener('click', (e) => e.stopPropagation())
    // focusout（composed）而非 blur：shadow DOM 内部控件失焦时 blur 不跨边界，focusout 可冒泡
    input.addEventListener('focusout', (e: FocusEvent) => this.handleEditorBlur(e))
    return input
  }

  private buildSelectEditor(col: TableColumn, key: string, value: string): HTMLSelectElement {
    const select = document.createElement('select')
    select.className = 'cell-editor'
    select.setAttribute('part', 'cell-editor')
    select.setAttribute('aria-label', this.hostEl.translateText('table.editCell', { column: col.title, key }))
    // 选项来源：显式 editOptions 优先；type=select 列把展示 options 同步为编辑选项（同一份选项语义）
    for (const opt of this.editOptionsOf(col)) {
      const o = document.createElement('option')
      o.value = String(opt.value)
      o.textContent = opt.label
      select.appendChild(o)
    }
    select.value = value
    select.addEventListener('change', (e) => {
      e.stopPropagation()
      this.submitEdit()
    })
    select.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        this.cancelEdit()
      }
    })
    select.addEventListener('click', (e) => e.stopPropagation())
    select.addEventListener('focusout', (e: FocusEvent) => this.handleEditorBlur(e))
    return select
  }

  /**
   * select 通道的编辑选项：显式 editOptions 优先；type=select/multi-select 列回落展示 options
   *（options 与 editOptions 是同一份选项语义的两种声明位置）。
   */
  private editOptionsOf(col: TableColumn): EditOption[] {
    if (Array.isArray(col.editOptions) && col.editOptions.length > 0) return col.editOptions
    if (col.type === 'select' || col.type === 'multi-select') {
      return (col.options ?? []).map((o) => ({ label: o.label, value: o.value }))
    }
    return []
  }

  /**
   * checkbox 类型列的编辑器（editComponent 通道挂 oas-switch，非浮层 ✓）：
   * true-value/false-value 固定 'true'/'false'，读值链（getFormValue → value property →
   * value attribute）在开/关两态均得确定性字符串。
   */
  private buildCheckboxEditor(col: TableColumn, key: string, value: string): HTMLElement {
    const el = document.createElement('oas-switch') as HTMLElement
    el.className = 'cell-editor cell-editor-component'
    el.setAttribute('part', 'cell-editor')
    el.setAttribute('true-value', 'true')
    el.setAttribute('false-value', 'false')
    // 初值判定与展示侧同口径（isTruthyCell 含 'on'——表单序列化真值形态；
    // 漏判会让 'on' 值进编辑显示 off，失焦提交把数据静默翻转为 false——两模型交叉审同抓）
    const checked = isTruthyCell(value)
    el.setAttribute('value', checked ? 'true' : 'false')
    if ('value' in el) (el as unknown as { value?: unknown }).value = checked ? 'true' : 'false'
    el.setAttribute('aria-label', this.hostEl.translateText('table.editCell', { column: col.title, key }))
    const submit = (e: Event): void => {
      e.stopPropagation()
      this.submitEdit()
    }
    el.addEventListener('oas-change', submit)
    el.addEventListener('change', submit)
    el.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        this.cancelEdit()
      } else if (e.key === 'Enter') {
        e.preventDefault()
        this.submitEdit()
      }
    })
    el.addEventListener('click', (e) => e.stopPropagation())
    el.addEventListener('focusout', (e: FocusEvent) => this.handleEditorBlur(e))
    return el
  }

  /**
   * 提交当前编辑（Enter / blur / 操作列保存）：
   * - 空值 → 还原旧值（默认非破坏）并派发 oas-edit-cancel（浮层多值编辑器除外：空数组是合法值）
   * - 值变化且非空 → 非受控模式回写 data 并派发 oas-edit；受控模式仅派发 oas-edit
   * - 值未变 → 静默退出
   */
  /** 提交编辑：返回是否已退出编辑态（校验拦截保持编辑态时返回 false——复审 I-4：切格前置判定） */
  private submitEdit(): boolean {
    const st = this.editState
    if (!st) return true
    const raw = this.readEditorRawValue(st)
    // 多值编辑器（oas-select multiple）以数组为提交语义：事件 detail 仍用逗号 join 字符串形态
    const isMulti = Array.isArray(raw)
    const value = isMulti ? raw.join(',') : raw
    const col = this.hostEl.effectiveColumns().find((c) => c.key === st.colKey)
    // 校验：自定义 validate 优先；其次声明式 rules（按数组顺序首个失败胜出）；
    // type=date 且两者都未自定义时内置 YYYY-MM-DD 形态校验（失败无自定义文案，
    // 保持编辑态 + data-invalid 红框提示）
    let err: string | boolean | undefined
    if (col?.validate) {
      err = col.validate(value, st.row)
    } else if (col?.rules && col.rules.length > 0) {
      err = runValidationRules(col.rules, value, st.row, (key, params) => this.hostEl.translateText(key, params))
    } else if (col?.type === 'date' && value !== '' && value !== st.oldValue && !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      // 内置校验豁免「未改动」：旧值是 ISO/时间戳形态时沿用原串提交不该被拦（否则无法退出编辑态）
      err = false
    }
    const invalid = err === false || (typeof err === 'string' && err.trim() !== '')
    this.renderEditError(st, invalid ? (typeof err === 'string' ? err : undefined) : undefined)
    if (invalid) {
      // 校验失败：保持编辑态、不提交（编辑器仍可编辑重试）；焦点经统一 focus 通道交还编辑器
      st.td.dataset.invalid = 'true'
      // 提交重入窗口：focusEditor 与 notifyEdit 期间任何编辑器 focusout 都不得再进提交链——
      // 宿主在 oas-edit-invalid 监听器里移焦（错误汇总，table.md 明文用法）会让编辑器同步
      // 再失焦，无守卫时形成 submitEdit ↔ focusout 同步递归（实测单次失焦派生 22 次
      // invalid 直至栈溢出）。finally 保证任意退出路径都复位守卫；save/restore 而非裸
      // 置位——防宿主监听器同步再调 submitEdit 时内层 finally 提前复位外层守卫。
      const prev = this.submitting
      this.submitting = true
      try {
        this.focusEditor(st)
        // 校验拒绝事件：宿主可监听做错误汇总/日志/埋点（detail.message 为列 validate 返回文案）。
        // 同格同值的连续拒绝（失焦豁免 + 点击通道补提交的常态组合）只派发一次——lastInvalid
        // 备忘去重；值或格变化视为新拒绝照常派发
        const memoSame =
          this.lastInvalid?.key === st.key && this.lastInvalid?.col === st.colKey && this.lastInvalid?.value === value
        this.lastInvalid = { key: st.key, col: st.colKey, value }
        if (!memoSame) {
          this.hostEl.notifyEdit('edit-invalid', {
            ...this.editDetail(st, value),
            message: typeof err === 'string' ? err : undefined,
          })
        }
      } finally {
        this.submitting = prev
      }
      return false
    }
    // 提交成功：清拒绝备忘（下一次编辑的首次拦截照常派发）
    this.lastInvalid = null
    st.td.removeAttribute('data-invalid')
    this.exitEdit(st)
    // 空值取消仅针对字符串形态：多值编辑器的空数组是合法值（用户清空全部勾选 = 明确置空），照常提交
    if (!isMulti && value === '') {
      this.hostEl.notifyEdit('edit-cancel', this.editDetail(st, st.oldValue))
      this.focusCell(st.key, st.colKey)
      return true
    }
    // checkbox 走语义相等（'on'/'true'/'1' 同真——原始形态与编辑器读值形态不同但语义未变，不得误判为变化改写数据）；
    // 多值走数组全等（顺序敏感：选择顺序变化视为变化，按新顺序回写）
    const unchanged = isMulti
      ? this.multiValuesEqual(raw, st.oldArray ?? [])
      : col?.type === 'checkbox'
        ? isTruthyCell(value) === isTruthyCell(st.oldValue)
        : value === st.oldValue
    if (!unchanged) {
      if (!this.hostEl.hasAttribute('edit-controlled')) {
        st.row[st.colKey] = isMulti ? raw : this.coerceEditValue(st, value)
        this.hostEl.setAttribute('data', JSON.stringify(this.hostEl.data))
      }
      this.hostEl.notifyEdit('edit', this.editDetail(st, value))
    }
    // 焦点还格键感知「行键列已编辑」（缺陷 B 提交半程）：行键列改值提交已同步重建 tbody
    //（非受控），重建行 data-key 已是新键——按提交后的行键值重查；其余列提交不换键、
    // 受控模式未回写（DOM 未重建），读值与旧键一致，两种形态同式成立
    const rowKeyAttr = this.hostEl.getAttribute('row-key') ?? 'key'
    this.focusCell(st.colKey === rowKeyAttr ? rowKeyValue(st.row, rowKeyAttr) : st.key, st.colKey)
    return true
  }

  /** 多选值全等（同长同序同项） */
  private multiValuesEqual(a: string[], b: string[]): boolean {
    return a.length === b.length && a.every((v, i) => v === b[i])
  }

  /** 编辑校验错误展示：写入/清除 td 的 error 消息（重渲染编辑器时保留该错误于单元格内）。
      红底/内环由 td 的 data-invalid 驱动（提交通道在 submitEdit、change 通道在即时校验中
      各自同步）——本函数只管文案条；.edit-invalid 类已删（无样式消费方的死类，视觉单一
      权威 = data-invalid，避免宿主误以为存在第二套状态标记） */
  private renderEditError(st: EditState, message: string | undefined): void {
    let el = st.td.querySelector<HTMLElement>('.edit-error')
    if (message) {
      if (!el) {
        el = document.createElement('span')
        el.className = 'edit-error'
        st.td.appendChild(el)
      }
      el.textContent = message
    } else if (el) {
      el.remove()
    }
  }

  /** 取消当前编辑（Esc / 操作列取消）：还原旧值并派发 oas-edit-cancel */
  private cancelEdit(): void {
    const st = this.editState
    if (!st) return
    const detail = this.editDetail(st, st.oldValue)
    this.exitEdit(st)
    this.hostEl.notifyEdit('edit-cancel', detail)
    this.focusCell(st.key, st.colKey)
  }

  /** 退出编辑态：还原单元格展示、清除高亮、刷新操作列按钮 */
  private exitEdit(st: EditState): void {
    // 先置 null：清 td 会移除聚焦的 input 触发 blur，若 editState 未清空，blur→handleEditorBlur→submitEdit 会把值误提交
    this.teardownOverlayGuards()
    this.teardownLabelGuards()
    this.editState = null
    const col = this.hostEl.effectiveColumns().find((c) => c.key === st.colKey)
    if (col) {
      // 退出编辑后单元格重画走与正常渲染一致的 cellNode（尊重 render/cellTemplate 富内容），而非裸 textContent
      this.hostEl.paintCell(st.td, col, st.row)
      // 可编辑单元格：铅笔图标在进入编辑时随 textContent 清空，退出后恢复
      if (this.editingEnabled(col)) this.appendEditAffordance(st.td)
    } else {
      st.td.textContent = ''
    }
    st.td.classList.remove('editing')
    st.td.removeAttribute('data-editing')
    // 编辑结束即清 invalid 标记：change 通道即时校验可能在取消/Esc 路径前已置位
    // data-invalid——编辑态已退出，红底残留会让「非编辑格」带着失败视觉
    st.td.removeAttribute('data-invalid')
    this.headerTh(st.colKey)?.removeAttribute('data-editing-col')
    this.refreshActionCells()
  }

  private handleEditorBlur(e: FocusEvent): void {
    if (!this.editState) return
    // 提交重入守卫：submitEdit 校验拒绝分支（focusEditor + notifyEdit）进行中到达的
    // focusout 一律忽略——见 submitting 字段注释（宿主移焦 ⇄ 编辑器失焦的同步递归）
    if (this.submitting) return
    // 关联 label 按下引发的漏网失焦豁免（mousedown 默认动作先于 click 到达的兜底路径）：
    // 短生命周期标记，消费一次即失效，绝不吞后续真实外点失焦
    if (this.labelPressGuard) {
      this.labelPressGuard = false
      return
    }
    const related = e.relatedTarget as Node | null
    // 焦点移至组件内部（操作列保存/取消按钮、滚动容器等）时交给按钮 click / 点击通道，
    // 避免双重提交（非可编辑格点击的补提交由 submitActiveEdit 直接承担，同格同值的
    // 连续拒绝由 lastInvalid 去重）
    if (related && this.hostEl.shadowRoot?.contains(related)) return
    if (this.editState.editor === 'overlay') {
      const el = this.editState.componentEl
      // 焦点在浮层编辑器组件自身 shadow 内转移（如进入编辑自动展开时 trigger → 面板网格、
      // trigger → 搜索框）：不是离开编辑器。兼容两种环境——真实浏览器把 relatedTarget retarget
      // 成宿主元素（related === el），happy-dom 保留原始内部节点（el.shadowRoot.contains 命中）
      if (
        el &&
        related &&
        (related === el || (el.contains(related) as boolean) || (el.shadowRoot?.contains(related) ?? false))
      ) {
        return
      }
      // 浮层内指针交互（点选项/滚动条等非焦点元素）引发的焦点转移：见 onDocumentPointerdown
      if (this.pointerInEditor) return
    }
    this.submitEdit()
  }

  /**
   * 编辑器读值（统一入口）：浮层通道区分多值（数组形态）与单值（字符串形态），
   * 其余通道恒为字符串。多值读 value attribute 的 JSON 数组（oas-select multiple 的
   * 受控源即 value 属性）；单值沿用 getFormValue → value attribute 兜底链。
   */
  private readEditorRawValue(st: EditState): string | string[] {
    if (st.editor === 'overlay') {
      const el = st.componentEl ?? st.td.querySelector<HTMLElement>('.cell-editor-component')
      if (!el) return st.multiEditor ? (st.oldArray ?? []) : st.oldValue
      if (st.multiEditor) return this.readOverlayArrayValue(el)
      // 单值浮层组件：getFormValue 优先（库内 form-associated 钩子；仅收字符串形态——
      // 多值/范围形态返回 FormData，落到 value attribute 兜底），value attribute 次之
      const withHook = el as unknown as { getFormValue?: () => unknown }
      if (typeof withHook.getFormValue === 'function') {
        const v = withHook.getFormValue()
        if (typeof v === 'string' && v !== '') return v
      }
      return el.getAttribute('value') ?? st.oldValue
    }
    return this.readEditorValue(st)
  }

  /** 浮层多值编辑器读值：value attribute 的 JSON 数组（非法/非数组回落空数组） */
  private readOverlayArrayValue(el: HTMLElement): string[] {
    try {
      const parsed: unknown = JSON.parse(el.getAttribute('value') ?? '[]')
      return Array.isArray(parsed) ? parsed.map((v) => String(v)) : []
    } catch {
      return []
    }
  }

  /**
   * multi-select 列初值归一为数组：数组原样（String 归一）；字符串按逗号拆分 trim 空段
   *（兼容第一期逗号分隔 input 通道存储的字符串形态数据）；其余（null/undefined 等）空集。
   */
  private parseMultiInitial(raw: unknown): string[] {
    if (Array.isArray(raw)) return raw.map((v) => String(v))
    if (typeof raw === 'string') {
      // 中英逗号兼容（已退役的逗号 input 通道接受中文逗号，历史数据同口径）
      return raw
        .split(/[,，]/)
        .map((s) => s.trim())
        .filter(Boolean)
    }
    return []
  }

  private readEditorValue(st: EditState): string {
    if (st.editor === 'component') {
      // 组件编辑器读值优先级：getFormValue()（库内 form 组件 form-associated 钩子）→
      // value property（宿主自定义 WC 常见形态）→ value attribute 兜底。
      // 库内组件用户输入不回写 attribute，只读 attribute 会拿到初始值（实抓的假绿根因）
      const el = st.componentEl ?? st.td.querySelector<HTMLElement>('.cell-editor-component')
      if (!el) return st.oldValue
      const withHook = el as unknown as { getFormValue?: () => unknown }
      if (typeof withHook.getFormValue === 'function') {
        const v = withHook.getFormValue()
        if (v !== null && v !== undefined) return String(v)
      }
      // 'value' in el 判定真 property（含原型链与 class field）：注入对无 property 元素不建
      // expando（见 buildFormComponentEditor），故此处 in 命中即真 property；无条件读
      // el.value 会把注入期 expando 当初值返回，attribute-only 组件的新值被静默吞掉
      if ('value' in el) {
        const prop = (el as unknown as { value?: unknown }).value
        if (prop !== undefined && prop !== null) return String(prop)
      }
      return el.getAttribute('value') ?? st.oldValue
    }
    if (st.editor === 'select') {
      const sel = st.td.querySelector<HTMLSelectElement>('select.cell-editor')
      return sel ? sel.value : st.oldValue
    }
    const input = st.td.querySelector<HTMLInputElement>('input.cell-editor')
    return input ? input.value : st.oldValue
  }

  /**
   * 组件编辑器（editComponent 通道）：创建对应 WC、注入初值与提交/取消语义。
   * 契约（最小集）：可读当前值（getFormValue() / value property / value attribute 三级兜底）、
   * 提交事件（oas-change 或 change 二者其一）、Esc 取消。
   * 库内 form 组件天然满足（派发 oas-change、值经 getFormValue 可读）；宿主自定义 WC 常以
   * value property + 原生 change 接入。多行编辑器（textarea 内核）Enter 让路换行，提交走失焦。
   */
  private buildFormComponentEditor(col: TableColumn, key: string, value: string): HTMLElement {
    const el = document.createElement(col.editComponent!) as HTMLElement
    el.className = 'cell-editor cell-editor-component'
    el.setAttribute('part', 'cell-editor')
    // 单元格微编辑器显式原位（portal="off"）：通用通道同样成立——面板搬移会破坏
    // 「面板内交互 ≠ 离开编辑器」的失焦抑制前提（editComponent 允许任意库内浮层编辑器：
    // combobox / time-picker / cascader / tree-select / auto-complete / mentions）。
    // 捕获祖先场景的免疫由后续 portal 感知专项处理。
    el.setAttribute('portal', 'off')
    // 初值双注入：attribute（attribute-only 契约组件）+ property（仅当元素真拥有 value
    // property——含原型链与 class field；无条件赋值会给无 property 元素建 expando，读值时
    // expando 先于 attribute 命中，attribute-only 组件的用户新值被静默吞掉——实抓）
    el.setAttribute('value', value)
    if ('value' in el) (el as unknown as { value?: unknown }).value = value
    el.setAttribute('aria-label', this.hostEl.translateText('table.editCell', { column: col.title, key }))
    // 并听 oas-change（库内组件经 core emit 统一 oas- 前缀）与原生 change（宿主自定义 WC 常用）：
    // submitEdit 的 editState 空守卫保证同名双派发时第二次调用幂等
    const submit = (e: Event): void => {
      e.stopPropagation()
      this.submitEdit()
    }
    el.addEventListener('oas-change', submit)
    el.addEventListener('change', submit)
    el.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        this.cancelEdit()
      } else if (e.key === 'Enter') {
        // 多行编辑器（textarea 内核）Enter 让路换行：提交交给失焦（focusout）/change
        const multiline = el instanceof HTMLTextAreaElement || el.shadowRoot?.querySelector('textarea') != null
        if (multiline) return
        e.preventDefault()
        this.submitEdit()
      }
    })
    el.addEventListener('click', (e) => e.stopPropagation())
    // focusout（composed）而非 blur：编辑器为自定义元素时焦点落在 shadow 内部控件上，
    // blur 不跨 shadow 边界，宿主上的 blur 监听永不触发（点击表格外滞留编辑态）
    el.addEventListener('focusout', (e: FocusEvent) => this.handleEditorBlur(e))
    return el
  }

  /**
   * 浮层组件编辑器（editComponent 第二期：oas-select / oas-date-picker；multi-select
   * 类型列的默认编辑器同样走本通道——oas-select multiple）。与非浮层组件通道的差异：
   * - 挂载后自动展开浮层：模拟触发器 click 走组件**非受控**开合通道——不写 open 属性
   *  （open 是受控模式：写人后组件只派 oas-open-change 不自行收合，面板会被钉死）。
   *  组件未注册（宿主笔误/漏 import）时挂载即白板，不展开不告警——对齐第一期通道行为。
   * - 浮层内指针交互不误提交：document 级 pointerdown/mousedown capture 维护「指针在
   *  编辑器子树内」抑制窗口，配合 handleEditorBlur 的失焦抑制（见该处注释）。
   * - Esc 双层级：document 级 keydown capture 先于组件内部 Esc 处理——浮层开着让组件
   *  自关面板（不取消编辑），浮层已关才取消编辑。
   * - 提交语义：单值浮层组件选定即提交（oas-change）；多选浮层组件勾选是中间态不提交，
   *  失焦/外点一次性提交数组（空数组为合法值回写 []）。
   */
  private buildOverlayEditor(
    col: TableColumn,
    key: string,
    value: string,
    tag: string,
    multiInitial: string[] | null,
  ): HTMLElement {
    const el = document.createElement(tag) as HTMLElement
    el.className = 'cell-editor cell-editor-component cell-editor-overlay'
    el.setAttribute('part', 'cell-editor')
    // 单元格微编辑器显式原位（portal="off"）：① 失焦抑制链以「面板在编辑器 shadow 内」为前提
    // （面板内交互 retarget 链断裂会被误判为离开编辑器→未选完即提交）；② 消费方/测试经
    // editor.shadowRoot 读选项列表的契约保持。捕获祖先场景的免疫由后续 portal 感知专项处理。
    el.setAttribute('portal', 'off')
    const multi = tag === MULTI_SELECT_EDITOR_TAG && col.type === 'multi-select'
    if (tag === MULTI_SELECT_EDITOR_TAG) {
      // 选项同步：editOptions 优先，回落列 options（与展示侧同一份选项语义）；
      // value 统一归一字符串——oas-select 的 options 解析只收字符串 value，数字 value 会被过滤丢失
      const opts = this.editOptionsOf(col).map((o) => ({ label: o.label, value: String(o.value) }))
      el.setAttribute('options', JSON.stringify(opts))
      if (multi) {
        // 多选初值为 JSON 数组（oas-select multiple 的 value attribute 契约形态）
        el.setAttribute('multiple', '')
        el.setAttribute('value', JSON.stringify(multiInitial ?? []))
      } else {
        el.setAttribute('value', value)
      }
    } else {
      // date-picker 等 attribute-only 浮层组件：初值走 value attribute
      //（date-picker 值契约为格式化字符串，缺省 yyyy-MM-dd；旧值是时间戳/带时刻形态时
      // 组件解析不出锚点显示为空——属组件解析边界，提交未改动值仍走原串静默退出不丢数据）
      el.setAttribute('value', value)
    }
    el.setAttribute('aria-label', this.hostEl.translateText('table.editCell', { column: col.title, key }))
    if (!multi) {
      // 单值浮层组件：选定即提交（oas-change）；多选不在此提交（勾选是中间态）
      el.addEventListener('oas-change', (e) => {
        e.stopPropagation()
        this.submitEdit()
      })
    }
    // 面板在组件 shadow 内，click 冒泡出宿主会参与表格双击判定/行级手势，统一拦在编辑器层
    el.addEventListener('click', (e) => e.stopPropagation())
    el.addEventListener('focusout', (e: FocusEvent) => this.handleEditorBlur(e))
    return el
  }

  /** 进入编辑自动展开浮层：模拟触发器 click（非受控开合通道）。组件未注册时不动作（白板对齐第一期） */
  private openOverlayEditor(el: HTMLElement): void {
    if (customElements.get(el.tagName.toLowerCase()) === undefined) return
    // 触发器为库内浮层组件的统一内部结构（select 的 button.trigger / date-picker 的 input.trigger）
    el.shadowRoot?.querySelector<HTMLElement>('.trigger')?.click()
  }

  /** 浮层开合态：读触发器 aria-expanded 镜像（两组件的触发器均同步该 aria 状态） */
  private overlayOpen(el: HTMLElement | null): boolean {
    return el?.shadowRoot?.querySelector<HTMLElement>('.trigger')?.getAttribute('aria-expanded') === 'true'
  }

  /** 浮层编辑器 document 级守卫是否在场（幂等拆挂开关） */
  private overlayGuardsActive = false
  /** 最近一次指针按下是否落在浮层编辑器子树内（面板内交互的失焦抑制窗口） */
  private pointerInEditor = false

  /** 挂浮层编辑器守卫（Esc 双层级 + 指针抑制），重复进入先拆旧（幂等） */
  private setupOverlayGuards(): void {
    this.teardownOverlayGuards()
    this.overlayGuardsActive = true
    document.addEventListener('keydown', this.onDocumentKeydown, true)
    document.addEventListener('pointerdown', this.onDocumentPointerdown, true)
    document.addEventListener('mousedown', this.onDocumentPointerdown, true)
    // 窗口失焦（Alt+Tab 切走）解除指针抑制：此后无 pointerdown/keydown 经 document，
    // 陈旧「指针在面板内」会挡住失焦提交（滞留编辑态）
    window.addEventListener('blur', this.onWindowBlur)
  }

  /** 拆浮层编辑器守卫（退出编辑/静默取消/宿主断开三路都必须到达，否则 document 监听泄漏） */
  private teardownOverlayGuards(): void {
    if (!this.overlayGuardsActive) return
    this.overlayGuardsActive = false
    this.pointerInEditor = false
    document.removeEventListener('keydown', this.onDocumentKeydown, true)
    document.removeEventListener('pointerdown', this.onDocumentPointerdown, true)
    document.removeEventListener('mousedown', this.onDocumentPointerdown, true)
    window.removeEventListener('blur', this.onWindowBlur)
  }

  /** 窗口失焦：解除指针抑制窗口（Alt+Tab 场景陈旧状态不挡失焦提交） */
  private onWindowBlur = (): void => {
    this.pointerInEditor = false
  }

  /**
   * document keydown capture：Esc 双层级 + 键盘输入解除指针抑制。
   * capture 先于组件内部 Esc 处理执行——此刻读到的浮层开合态还是「处理前」的真值：
   * 开着 → 直接放行（组件自关面板，同一事件继续传播到组件）；已关 → 本层消费（取消编辑
   * 并 stopPropagation，防组件把 Esc 再当开合手势）。
   */
  private onDocumentKeydown = (e: KeyboardEvent): void => {
    // 任何键盘输入都解除指针抑制窗口：键盘引发的失焦（如 Tab 离开）不得被陈旧的
    // 「指针在面板内」状态挡住（那会滞留编辑态无法用键盘退出）
    this.pointerInEditor = false
    if (e.key !== 'Escape') return
    const st = this.editState
    if (!st || st.editor !== 'overlay') return
    if (this.overlayOpen(st.componentEl)) return
    e.preventDefault()
    e.stopPropagation()
    this.cancelEdit()
  }

  /** document pointerdown/mousedown capture：维护「指针是否落在浮层编辑器子树内」窗口 */
  private onDocumentPointerdown = (e: Event): void => {
    const st = this.editState
    if (!st || st.editor !== 'overlay' || !st.componentEl) return
    // portal 感知：面板默认 portal 到 body 级宿主（data-<tag>-portal 标记），面板内按下时
    // composedPath 含宿主而不含编辑器组件——按「指针仍在编辑器子树」判定
    const portalAttr = 'data-' + st.componentEl.tagName.toLowerCase() + '-portal'
    const path = e.composedPath()
    this.pointerInEditor =
      path.includes(st.componentEl) || path.some((n) => (n as HTMLElement).hasAttribute?.(portalAttr) === true)
  }

  // ==================== 关联 label 守卫（a11y：label 是控件的关联激活区域） ====================
  //
  // 缺陷史：编辑期间点击指向编辑器的 label（form-associated 场景常见——label 与编辑器
  // 同处一个 shadow root，for 命中编辑器 id）会被失焦提交链误判为「外部点击」：label 自身
  // 不可聚焦，按下（mousedown）的默认动作把焦点从编辑器打到 body → 编辑器失焦
  // （relatedTarget 为 null）→ 提交/拆除编辑、焦点丢失、用户输入丢失。
  // 修复：编辑期间在表格 shadowRoot 上挂 capture 监听（退出编辑/宿主断开时拆除）——
  // 按下阶段 cancel 默认动作（阻断焦点转移）+ 立短生命周期豁免标记兜漏网失焦；
  // 点击阶段 cancel 默认激活（焦点由我们显式转发，避免跨 shadow 焦点乱飘）+
  // stopPropagation（label 自身 click 冒泡到表格会触发行点击重渲染 → settleEdit 静默拆编辑器）
  // + 把焦点转发进编辑器内部控件。未关联当前编辑器的 label 与无 label 点击路径语义不变。

  /** label 豁免/转发判定的编辑器目标元素：组件与浮层通道为编辑器宿主，原生通道为 td 内 input/select */
  private editorLabelTarget(st: EditState): HTMLElement | null {
    if (st.componentEl) return st.componentEl
    return st.td.querySelector<HTMLElement>('input.cell-editor, select.cell-editor')
  }

  /**
   * 判定 label 是否关联当前编辑器。主口径 label.control——form-associated 自定义元素在
   * Chromium 的 FACE 语义下 label.control 指向组件宿主；原生 input/select 与 label 同处
   * 一个 tree scope 时同样命中。兜底 htmlFor 与编辑器 id 匹配（无 control 实现的环境
   * 如 happy-dom，及 label 与编辑器同处一个 shadow root 的原生关联）。
   */
  private labelMatchesEditor(label: HTMLLabelElement, st: EditState): boolean {
    const target = this.editorLabelTarget(st)
    if (!target) return false
    const control = (label as HTMLLabelElement & { control?: Element | null }).control
    if (control === target) return true
    const forId = label.getAttribute('for')
    return forId !== null && forId !== '' && forId === target.id
  }

  /** 路径上第一个关联当前编辑器的 label（无则 null） */
  private findAssociatedLabel(e: Event, st: EditState): HTMLLabelElement | null {
    for (const node of e.composedPath()) {
      if (node instanceof HTMLLabelElement && this.labelMatchesEditor(node, st)) return node
    }
    return null
  }

  /** 编辑期间挂关联 label 守卫（shadowRoot 级 capture），重复进入先拆旧（幂等） */
  private setupLabelGuards(): void {
    this.teardownLabelGuards()
    const root = this.hostEl.shadowRoot
    if (!root) return
    this.labelGuardsActive = true
    root.addEventListener('pointerdown', this.onLabelPress, true)
    root.addEventListener('mousedown', this.onLabelPress, true)
    root.addEventListener('click', this.onLabelClick, true)
  }

  /** 拆关联 label 守卫（退出编辑/静默取消/宿主断开三路都必须到达，否则 shadowRoot 监听泄漏） */
  private teardownLabelGuards(): void {
    if (!this.labelGuardsActive) return
    this.labelGuardsActive = false
    const root = this.hostEl.shadowRoot
    if (root) {
      root.removeEventListener('pointerdown', this.onLabelPress, true)
      root.removeEventListener('mousedown', this.onLabelPress, true)
      root.removeEventListener('click', this.onLabelClick, true)
    }
    if (this.labelPressGuardTimer !== null) {
      clearTimeout(this.labelPressGuardTimer)
      this.labelPressGuardTimer = null
    }
    this.labelPressGuard = false
  }

  /**
   * shadowRoot pointerdown/mousedown capture：命中关联 label 时取消默认动作——
   * 按下阶段默认动作会把焦点从编辑器打到 body（label 自身不可聚焦），该失焦先于 click
   * 到达并触发失焦提交；同时立短生命周期豁免标记兜住绕过 cancel 的漏网失焦。
   */
  private onLabelPress = (e: Event): void => {
    const st = this.editState
    if (!st) return
    if (!this.findAssociatedLabel(e, st)) return
    e.preventDefault()
    this.labelPressGuard = true
    if (this.labelPressGuardTimer !== null) clearTimeout(this.labelPressGuardTimer)
    // 0ms 到期：默认动作引发的失焦同步到达（同一次事件任务内），任务结束标记即失效——
    // 绝不跨任务残留，之后真实外点失焦的提交语义零漂移
    this.labelPressGuardTimer = setTimeout(() => {
      this.labelPressGuard = false
      this.labelPressGuardTimer = null
    }, 0)
  }

  /**
   * shadowRoot click capture：关联 label 的激活语义等价于点击编辑器本身——preventDefault
   * 拦掉浏览器原生激活（含 happy-dom 等环境的「label 点击转发控件」默认行为），焦点由我们
   * 显式转发；stopPropagation 拦掉 label 自身 click 冒泡到表格委托（行点击重渲染会静默拆编辑器）。
   */
  private onLabelClick = (e: Event): void => {
    const st = this.editState
    if (!st) return
    if (!this.findAssociatedLabel(e, st)) return
    e.preventDefault()
    e.stopPropagation()
    this.focusEditor(st)
  }

  /**
   * 编辑器焦点交还（编辑态统一 focus 通道）：提交被校验拦截（submitEdit 失败分支、切格
   * 中止）与关联 label 点击三路共用——「找得到编辑器并聚焦」只此一份实现。
   * 组件/浮层通道优先走组件自覆写的 focus()（库内 form 组件经基类统一委托内部控件：
   * input → shadow 内真实 input、select → .trigger）；无覆写的宿主自定义 WC（attribute-only
   * 契约形态）穿透 shadow 找首个可输入控件，无 shadow（light-DOM 契约形态）则查宿主内
   * light DOM 控件兜底；都没有才聚焦宿主本身。
   * 原生通道直接聚焦 td 内编辑器。preventScroll 同 enterEdit（防聚焦滚动微扰触发滚动重建拆编辑）。
   */
  private focusEditor(st: EditState): void {
    if (st.editor === 'component' || st.editor === 'overlay') {
      // componentEl 兜底对齐 readEditorRawValue 口径：宿主框架重渲染可能重建编辑器节点
      // （componentEl 引用失效），td 内按类名重查
      const el = st.componentEl ?? st.td.querySelector<HTMLElement>('.cell-editor-component')
      if (!el) return
      if (el.focus !== HTMLElement.prototype.focus) {
        el.focus({ preventScroll: true })
        return
      }
      // 无 focus 覆写：穿透 shadow 找内部控件；light-DOM 兜底——无 shadow 的
      // attribute-only WC 内部控件直接是宿主子节点（旧 td.querySelector 时代能命中，
      // 收敛时丢失）。两条选择器都排除 input[type="hidden"]（不可聚焦，命中即交还失败）。
      const inner =
        el.shadowRoot?.querySelector<HTMLElement>('input:not([type="hidden"]), textarea, select') ??
        el.querySelector<HTMLElement>('input:not([type="hidden"]), textarea, select')
      if (inner) inner.focus({ preventScroll: true })
      else el.focus({ preventScroll: true })
      return
    }
    st.td.querySelector<HTMLElement>('input.cell-editor, select.cell-editor')?.focus({ preventScroll: true })
  }

  /**
   * 编辑提交值的类型回写：按列 type 归一化——
   * - number/currency：数字（非法输入原样字符串交由展示端空态回落）；
   * - progress：数字夹取 0-100；rate：数字夹取 0-5；
   * - checkbox：布尔；
   * - multi-select 不经此函数（浮层多选通道直接回写字符串数组，逗号拆分通道已退役）；
   * - 其余：现状行为（旧值 number 且新值为有限数字 → 保持 number 类型回写）。
   */
  private coerceEditValue(st: EditState, value: string): string | number | boolean | string[] {
    const col = this.hostEl.effectiveColumns().find((c) => c.key === st.colKey)
    switch (col?.type) {
      case 'number':
      case 'currency': {
        const n = Number(value)
        return Number.isFinite(n) ? n : value
      }
      case 'progress': {
        const n = Number(value)
        return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : value
      }
      case 'rate': {
        const n = Number(value)
        return Number.isFinite(n) ? Math.min(5, Math.max(0, n)) : value
      }
      case 'checkbox':
        return isTruthyCell(value)
      default: {
        // 数字列先例（type 未声明列保持现状）：旧值 number 且新值合法数字 → 数值回写
        const old = st.row[st.colKey]
        if (typeof old === 'number' && value !== '' && Number.isFinite(Number(value))) {
          return Number(value)
        }
        return value
      }
    }
  }

  private editDetail(
    st: EditState,
    value: string,
  ): { rowIndex: number; key: string; column: string; value: string; oldValue: string; oldRawValue: unknown } {
    return {
      rowIndex: st.displayIndex,
      key: st.key,
      column: st.colKey,
      value,
      oldValue: st.oldValue,
      oldRawValue: st.oldRawValue,
    }
  }

  /** 编辑结束后焦点还给单元格（非受控提交已重建，需重查） */
  private focusCell(key: string, colKey: string): void {
    const tr = this.findRow(key)
    const td = tr ? this.cellOf(tr, colKey) : null
    td?.focus()
  }

  /** 操作列按钮：编辑 → 进入该行首个可编辑列编辑模式（column-virtual 下目标列滚出
      列窗口时回退到窗口内首个可编辑列——窗口外 td 不存在，静默无反应对用户是死交互） */
  private editRow(key: string): void {
    // 另一行正在编辑时先提交（非受控可能触发重渲染，随后重查 tr）；
    // 提交被校验拦截时不进入新行（复审 ：继续走 enterEdit 会再 submitEdit 一次，
    // 同一击键重复派发 oas-edit-invalid）
    if (this.editState && !this.submitEdit()) return
    const tr = this.findRow(key)
    if (!tr) return
    for (const col of this.hostEl.effectiveColumns()) {
      if (!col.editable) continue
      const td = this.cellOf(tr, col.key)
      if (td) {
        this.enterEdit(td)
        return
      }
    }
  }

  /** 编辑状态变化后重渲染可见行的操作列（避免整表重建） */
  private refreshActionCells(): void {
    const body = this.hostEl.shadowRoot?.querySelector('tbody')
    if (!body) return
    const actionCol = this.hostEl.effectiveColumns().find((c) => c.actions)
    if (!actionCol) return
    for (const tr of body.querySelectorAll('tr.row')) {
      const td = tr.querySelector(`td[data-col="${CSS.escape(actionCol.key)}"]`)
      if (td) this.renderActionCell(td as HTMLTableCellElement, tr as HTMLTableRowElement)
    }
  }

  // ==================== DOM 映射辅助（编辑持有单元格 DOM 引用，随重渲染重查） ====================

  private headerTh(colKey: string): HTMLElement | null {
    const thead = this.hostEl.shadowRoot?.querySelector('thead')
    if (!thead) return null
    for (const th of thead.querySelectorAll('th[data-key]')) {
      if (th.getAttribute('data-key') === colKey) return th as HTMLElement
    }
    return null
  }

  private findRow(key: string): HTMLTableRowElement | null {
    const body = this.hostEl.shadowRoot?.querySelector('tbody')
    if (!body) return null
    for (const tr of body.querySelectorAll('tr.row')) {
      if (tr.getAttribute('data-key') === key) return tr as HTMLTableRowElement
    }
    return null
  }

  private cellOf(tr: HTMLTableRowElement, colKey: string): HTMLTableCellElement | null {
    // 按 data-col 查询（与 applyRowMerge 同范式）：column-virtual 下 tr 内 td 序列含占位格
    // （colSpan 归并），「索引 = 列索引 + 前置列数」的换算会错位到占位格/错误列
    return tr.querySelector<HTMLTableCellElement>(`td[data-col="${CSS.escape(colKey)}"]`)
  }

  private rowKeyOf(td: HTMLTableCellElement): string {
    const tr = td.closest('tr')
    return tr?.getAttribute('data-key') ?? ''
  }

  private displayIndexOf(tr: HTMLTableRowElement): number {
    // 绝对数据行号走 buildRow 写入的 data-row-index（与 oas-cell-click 的 rowIndex 单一口径）：
    // 虚拟/windowed 下 DOM 内序号是切片窗口内的相对序，直接用会与 cell-click 的绝对行号错位
    const raw = tr.getAttribute('data-row-index')
    if (raw !== null) {
      const n = Number(raw)
      if (Number.isFinite(n)) return n
    }
    // 回落（无 data-row-index 的旧 DOM / 手动构造行）：DOM 内数据行序
    const body = this.hostEl.shadowRoot?.querySelector('tbody')
    if (!body) return -1
    return [...body.querySelectorAll('tr.row')].indexOf(tr)
  }

  /** 按行键在数据树中找行对象（提交时回写用） */
  private findDataRow(
    key: string,
    nodes: Array<Record<string, unknown>> = this.hostEl.data,
  ): Record<string, unknown> | null {
    const rowKey = this.hostEl.getAttribute('row-key') ?? 'key'
    for (const row of nodes) {
      if (rowKeyValue(row, rowKey) === key) return row
      const children = row.children
      if (Array.isArray(children)) {
        const hit = this.findDataRow(key, children as Array<Record<string, unknown>>)
        if (hit) return hit
      }
    }
    return null
  }
}

/** 便捷：构造编辑能力 controller（供能力注册表 / 组装类 addController 用） */
export function createEditController(host: HTMLElement & TableEditHost): TableEditController {
  return new TableEditController(host)
}
