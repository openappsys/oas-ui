import type { ReactiveController } from '@oas-ui/core/oas-element'
import type { TableColumn } from './oas-table.js'

/**
 * 列设置能力（行为类）——通过 ReactiveController 注入宿主（OASTableBase）。
 *
 * 提供四类列级交互：
 * 1. 列拖拽重排：表头 th 可拖拽，dragstart/dragover/drop 委托到 thead，重排后调宿主 setColumnOrder；
 * 2. 触屏列重排（HTML5 DnD 触屏不可用）：为每个列头注入上移/下移按钮（coarse 显示；
 *    fine 隐身保留 Tab 序、键盘聚焦显形——桌面键盘替代通道，见 features 同名媒体块），
 *    点击与相邻可见列交换顺序，经宿主 setColumnOrder 写回；
 * 3. 列宽调整：表头 th 右缘 resize 热区（CSS ::after + JS 坐标判定），pointerdown/move 拖拽
 *    调宽后调宿主 setColumnWidth；coarse 下热区抬到 44px 触控目标；
 * 4. 键盘调宽（WCAG 2.5.7 替代通道）：列头控件聚焦态 Ctrl+←/→ 以 16px 步进调宽。
 *
 * 只做交互与状态流转，不碰渲染结构——列显隐（column-keys/hidden）由核心 effectiveColumns 承载。
 * 宿主仅需暴露 setColumnOrder/setColumnWidth（基础列操作 API），能力通过它们写回并触发重渲染。
 */
export interface TableColumnSettingsHost {
  getColumns(): TableColumn[]
  effectiveColumns(): TableColumn[]
  setColumnOrder(keys: string[]): void
  setColumnWidth(key: string, width: number): void
  translateText(key: string, params?: Record<string, string | number>): string
  /** 宿主关闭/重渲染时需解绑的清理（默认无） */
  /* 无显式接口，绑定清理走控制器内部 */
}

/** 列宽调整的拖拽半径（热区宽度 px，fine pointer） */
const RESIZE_ZONE = 8
/** 列宽最小（px） */
const MIN_WIDTH = 40

/** 键盘调宽步长（px）：列头控件聚焦态 Ctrl+←/→ 每按一次的增量（WCAG 2.5.7 列宽拖拽替代通道，审计） */
const RESIZE_STEP = 16

/** 触屏（coarse）列宽拖拽热区：44px 触控目标（--oas-touch-target-min 同值） */
const RESIZE_ZONE_COARSE = 44

/** 上移/下移按钮图标（原创内联 SVG，与 dynamic-input 排序按钮同风格；单行无空白文本节点防污染 th.textContent） */
const MOVE_UP_ICON =
  '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M4 10 L8 5.5 L12 10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'
const MOVE_DOWN_ICON =
  '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M4 6 L8 10.5 L12 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'

export class TableColumnSettingsController implements ReactiveController {
  private hostEl: HTMLElement & TableColumnSettingsHost
  private thead: HTMLElement | null = null
  /** 当前列宽拖拽状态 */
  private resizeState: { key: string; startX: number; startWidth: number } | null = null

  constructor(host: HTMLElement & TableColumnSettingsHost) {
    this.hostEl = host
  }

  hostConnected(): void {
    this.bind()
  }

  hostDisconnected(): void {
    this.unbind()
  }

  /** 宿主每次更新后：为全部列头（th[data-key]）设置 draggable（列头重渲染后重新生效），并同步触屏重排按钮 */
  hostUpdated(): void {
    const thead = this.hostEl.shadowRoot?.querySelector('thead')
    if (!thead) return
    const ths = [...thead.querySelectorAll<HTMLElement>('th[data-key]')]
    for (const th of ths) {
      th.setAttribute('draggable', 'true')
    }
    this.syncMoveButtons(ths)
  }

  private bind(): void {
    this.thead = this.hostEl.shadowRoot?.querySelector('thead') ?? null
    if (!this.thead) return
    this.thead.addEventListener('dragstart', this.onDragStart)
    this.thead.addEventListener('dragover', this.onDragOver)
    this.thead.addEventListener('drop', this.onDrop)
    this.thead.addEventListener('dragend', this.onDragEnd)
    this.thead.addEventListener('pointerdown', this.onPointerDown)
    this.thead.addEventListener('pointermove', this.onPointerMove)
    this.thead.addEventListener('pointerup', this.onPointerUp)
    // 触摸列宽拖拽被系统手势抢占（pointercancel）/捕获丢失（lostpointercapture）时收尾：
    // 宽度中间值已由 onPointerMove 实时落盘，cancel 收尾只清拖拽态（不重复提交）
    this.thead.addEventListener('pointercancel', this.onPointerCancel)
    this.thead.addEventListener('lostpointercapture', this.onPointerCancel)
    this.thead.addEventListener('keydown', this.onTheadKeydown)
    // 双击列缘 → 内容自适应列宽（2.5.7 单指针非拖拽替代）
    this.thead.addEventListener('dblclick', this.onTheadDblClick)
    this.hostUpdated()
  }

  private unbind(): void {
    if (!this.thead) return
    this.thead.removeEventListener('dragstart', this.onDragStart)
    this.thead.removeEventListener('dragover', this.onDragOver)
    this.thead.removeEventListener('drop', this.onDrop)
    this.thead.removeEventListener('dragend', this.onDragEnd)
    this.thead.removeEventListener('pointerdown', this.onPointerDown)
    this.thead.removeEventListener('pointermove', this.onPointerMove)
    this.thead.removeEventListener('pointerup', this.onPointerUp)
    this.thead.removeEventListener('pointercancel', this.onPointerCancel)
    this.thead.removeEventListener('lostpointercapture', this.onPointerCancel)
    this.thead.removeEventListener('keydown', this.onTheadKeydown)
    this.thead.removeEventListener('dblclick', this.onTheadDblClick)
    if (this.resizeRefocusRaf) {
      cancelAnimationFrame(this.resizeRefocusRaf)
      this.resizeRefocusRaf = 0
    }
    this.thead = null
    this.resizeState = null
  }

  /** 拖拽中的列 key（拖动源） */
  private dragKey = ''
  /** 最近一次 dragover 计算的落点（目标列 + 插前/插后），drop 时据此重排 */
  private lastDrop: { key: string; pos: 'before' | 'after' } | null = null

  private onDragStart = (e: DragEvent): void => {
    const th = (e.target as HTMLElement).closest<HTMLElement>('th[data-key]')
    if (!th) return
    this.dragKey = th.dataset.key ?? ''
    this.lastDrop = null
    th.classList.add('drag-source')
    e.dataTransfer?.setData('text/plain', this.dragKey)
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
  }

  private onDragOver = (e: DragEvent): void => {
    if (!this.dragKey) return
    e.preventDefault()
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
    // 按指针落在目标列左/右半区决定「插前 / 插后」，落点宽容、可预测
    const hit = (e.target as HTMLElement).closest<HTMLElement>('th[data-key]')
    const target = hit ? this.splitTarget(hit, e.clientX) : this.nearestTarget(e.clientX)
    this.setDropTarget(target)
  }

  private onDrop = (e: DragEvent): void => {
    if (!this.dragKey) return
    e.preventDefault()
    const drop = this.lastDrop
    const fromKey = this.dragKey
    this.clearDragMarks()
    this.dragKey = ''
    if (!drop || drop.key === fromKey) return
    const keys = this.hostEl.getColumns().map((c) => c.key)
    this.hostEl.setColumnOrder(applyColumnReorder(keys, fromKey, drop.key, drop.pos))
  }

  private onDragEnd = (): void => {
    this.clearDragMarks()
    this.dragKey = ''
    this.lastDrop = null
  }

  /** 目标列按指针在左/右半区 → 插前/插后 */
  private splitTarget(th: HTMLElement, clientX: number): { key: string; pos: 'before' | 'after' } {
    const rect = th.getBoundingClientRect()
    return {
      key: th.dataset.key ?? '',
      pos: clientX < rect.left + rect.width / 2 ? 'before' : 'after',
    }
  }

  /** 指针不在任何列头上时，就近取目标列头并定插前/插后 */
  private nearestTarget(clientX: number): { key: string; pos: 'before' | 'after' } | null {
    const ths = [...(this.thead?.querySelectorAll<HTMLElement>('th[data-key]') ?? [])]
    if (ths.length === 0) return null
    let best: HTMLElement = ths[0]!
    let bestDist = Infinity
    for (const th of ths) {
      const rect = th.getBoundingClientRect()
      const dist = clientX < rect.left ? rect.left - clientX : clientX > rect.right ? clientX - rect.right : 0
      if (dist < bestDist) {
        bestDist = dist
        best = th
      }
    }
    return this.splitTarget(best, clientX)
  }

  /** 标记落点目标列（插前/插后高亮线），并清除上次标记 */
  private setDropTarget(target: { key: string; pos: 'before' | 'after' } | null): void {
    if (!this.thead) return
    for (const th of this.thead.querySelectorAll<HTMLElement>('th[data-key]')) {
      th.classList.remove('drop-before', 'drop-after')
    }
    this.lastDrop = target
    if (!target) return
    const th = this.thByKey(target.key)
    th?.classList.add(target.pos === 'before' ? 'drop-before' : 'drop-after')
  }

  /** data-key 属性比对取列头（querySelectorAll+find 仓库惯例）：key 源自宿主 columns 数据，
   *  拼进选择器在含 `"` / `\` 时抛 SyntaxError——与 scheduleColRefocus 同款防护 */
  private thByKey(key: string): HTMLElement | null {
    return (
      [...(this.thead?.querySelectorAll<HTMLElement>('th[data-key]') ?? [])].find(
        (el) => el.getAttribute('data-key') === key,
      ) ?? null
    )
  }

  /** 清空拖拽视觉标记 */
  private clearDragMarks(): void {
    if (!this.thead) return
    for (const th of this.thead.querySelectorAll<HTMLElement>('th[data-key]')) {
      th.classList.remove('drag-source', 'drop-before', 'drop-after')
    }
  }

  /* ---------------- 触屏列重排按钮（HTML5 DnD 触屏不可用的替代路径） ---------------- */

  /** 为每个列头确保上移/下移按钮存在并同步禁用态（th 重渲染后由 hostUpdated 重建）。
   *  可用性只由边界位决定（契约：列序是展示态，server / infinite 一律放行，
   *  无能力闸门——历史上存在过写回拦截 + 按钮禁用的闸门组合，已移除） */
  private syncMoveButtons(ths: HTMLElement[]): void {
    const leaves = this.hostEl.effectiveColumns().map((c) => c.key)
    for (const th of ths) {
      if (!th.querySelector('.col-move')) {
        th.appendChild(this.buildMoveButton('up'))
        th.appendChild(this.buildMoveButton('down'))
      }
      const idx = leaves.indexOf(th.dataset.key ?? '')
      const up = th.querySelector<HTMLButtonElement>('.col-move.up')
      const down = th.querySelector<HTMLButtonElement>('.col-move.down')
      if (up) up.disabled = idx <= 0
      if (down) down.disabled = idx < 0 || idx >= leaves.length - 1
    }
  }

  private buildMoveButton(dir: 'up' | 'down'): HTMLButtonElement {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = `col-move ${dir}`
    btn.setAttribute('part', `col-move-${dir}`)
    // 复用通用上移/下移文案 key（dynamic-input 已定义同语义词条，避免重复造词）
    btn.setAttribute(
      'aria-label',
      this.hostEl.translateText(dir === 'up' ? 'dynamicInput.moveUp' : 'dynamicInput.moveDown'),
    )
    btn.innerHTML = dir === 'up' ? MOVE_UP_ICON : MOVE_DOWN_ICON
    btn.addEventListener('click', (e) => {
      e.stopPropagation() // 不冒泡到 thead 的排序 click
      const th = btn.closest('th')
      const key = th?.getAttribute('data-key') ?? ''
      this.moveColumn(key, dir === 'up' ? -1 : 1)
      // 写回触发全量渲染（thead 重建、按钮节点更换）：rAF 归还焦点到同列新钮，
      // 连续 Enter 重排不断（与 Ctrl+←/→ 调宽同通道）
      this.scheduleColRefocus(btn, key)
    })
    return btn
  }

  /** 与相邻可见列交换顺序（dir=-1 上移 / 1 下移），写回宿主 setColumnOrder 触发重渲染 */
  private moveColumn(key: string, dir: -1 | 1): void {
    const leaves = this.hostEl.effectiveColumns().map((c) => c.key)
    const i = leaves.indexOf(key)
    const j = i + dir
    if (i < 0 || j < 0 || j >= leaves.length) return
    const next = [...leaves]
    next[i] = leaves[j]!
    next[j] = leaves[i]!
    this.hostEl.setColumnOrder(next)
  }

  /** 判断事件目标是否落在列头右缘 resize 热区内（fine 8px / coarse 44px，见 resizeZone()） */
  private inResizeZone(e: PointerEvent | MouseEvent): HTMLElement | null {
    const target = e.target as HTMLElement | null
    // 触屏重排按钮在列头右缘命中区内：点按钮走重排，不进入列宽拖拽
    if (target?.closest('.col-move')) return null
    const th = target?.closest<HTMLElement>('th[data-key]') ?? null
    if (!th) return null
    const rect = th.getBoundingClientRect()
    // 命中 th 右缘 resize 热区内
    return e.clientX >= rect.right - this.resizeZone() && e.clientX <= rect.right ? th : null
  }

  /** 列宽拖拽热区宽度：fine 8px；触屏（coarse）抬到 44px 触控目标（CSS 手柄宽度同步加宽） */
  private resizeZone(): number {
    return typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
      ? RESIZE_ZONE_COARSE
      : RESIZE_ZONE
  }

  private onPointerDown = (e: PointerEvent): void => {
    const th = this.inResizeZone(e)
    if (!th) return
    e.preventDefault()
    const width = this.parseWidth(th)
    this.resizeState = { key: th.dataset.key ?? '', startX: e.clientX, startWidth: width }
    this.hostEl.setAttribute('data-col-resizing', '')
    th.setPointerCapture?.(e.pointerId)
  }

  /** 双击列缘（resize 热区）→ 按内容自适应列宽（WCAG 2.5.7 单指针非拖拽替代）。
      采样口径：该列全部已渲染数据行的 scrollWidth 与表头 scrollWidth 取最大（虚拟/窗口模式
      只覆盖已渲染行，文档说明）；结果夹取 [MIN_WIDTH, 800]，走 setColumnWidth 同契约。 */
  private onTheadDblClick = (e: MouseEvent): void => {
    const th = this.inResizeZone(e)
    if (!th) return
    e.preventDefault()
    const key = th.dataset.key ?? ''
    if (!key) return
    this.autoFitColumn(key, th)
  }

  private autoFitColumn(key: string, th: HTMLElement): void {
    // th.cellIndex 与数据行 td 同位序（aux 列——行拖拽/勾选——在 thead 与 tbody 同位置）
    const cellIndex = (th as HTMLTableCellElement).cellIndex
    let maxW = th.scrollWidth
    const body = this.hostEl.shadowRoot?.querySelector('tbody')
    for (const tr of body?.querySelectorAll<HTMLTableRowElement>('tr.row') ?? []) {
      const td = tr.children[cellIndex] as HTMLElement | undefined
      if (td) maxW = Math.max(maxW, td.scrollWidth)
    }
    const width = Math.min(800, Math.max(MIN_WIDTH, Math.ceil(maxW) + 2))
    this.hostEl.setColumnWidth(key, width)
  }

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.resizeState) return
    const delta = e.clientX - this.resizeState.startX
    const next = Math.max(MIN_WIDTH, this.resizeState.startWidth + delta)
    const th = this.thByKey(this.resizeState.key)
    if (th) th.style.width = `${next}px`
  }

  private onPointerUp = (_e: PointerEvent): void => {
    if (!this.resizeState) return
    const { key } = this.resizeState
    const th = this.thByKey(key)
    const width = th ? this.parseWidth(th) : 0
    this.resizeState = null
    this.hostEl.removeAttribute('data-col-resizing')
    if (width > 0) this.hostEl.setColumnWidth(key, width)
  }

  /** pointercancel / lostpointercapture 收尾：宽度中间值已由 move 实时落盘，只清拖拽态 */
  private onPointerCancel = (): void => {
    if (!this.resizeState) return
    this.resizeState = null
    this.hostEl.removeAttribute('data-col-resizing')
  }

  private parseWidth(th: HTMLElement): number {
    // 优先列显式 width / style；未显式设置（自适应列）时取实际渲染宽度，保证拖拽以真实宽度为基准
    const w = th.style.width || th.getAttribute('width') || ''
    const n = parseFloat(w)
    if (Number.isFinite(n) && n > 0) return n
    return th.getBoundingClientRect().width
  }

  /**
   * 键盘调宽（WCAG 2.5.7 拖拽替代通道，审计）：焦点落在列头任一控件（重排钮 / 排序钮）
   * 上时 Ctrl+←/→ 以 16px 步进调宽（下限 MIN_WIDTH，与指针拖拽同口径），走 setColumnWidth
   * 同一契约通道（写回 columns + 派发 oas-column-resize）。物理方向（→ 加宽 / ← 收窄）与
   * 指针拖拽一致（resize 热区固定在列右缘，RTL 下宽度是尺寸语义不随方向翻转）。
   * 无 Ctrl 修饰一律放行（排序钮方向键等既有语义不受影响）；stopPropagation 防止
   * 滚动容器级 keydown（滚动意图取消等）误消费。
   */
  private onTheadKeydown = (e: KeyboardEvent): void => {
    if (!e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    // 只接管列头自有控件（重排钮/排序钮）——th 内宿主模板内容（headerTemplate 铺进 th 的
    // 输入框等）不是调宽锚点，Ctrl+←/→ 必须放行给模板自身的光标/快捷键语义
    const trigger = (e.target as HTMLElement | null)?.closest?.<HTMLElement>('.col-move, .sort-btn')
    if (!trigger) return
    const th = trigger.closest<HTMLElement>('th[data-key]')
    if (!th) return
    const key = th.dataset.key ?? ''
    if (!key) return
    e.preventDefault()
    e.stopPropagation()
    const delta = e.key === 'ArrowRight' ? RESIZE_STEP : -RESIZE_STEP
    const width = Math.max(MIN_WIDTH, Math.round(this.parseWidth(th)) + delta)
    this.hostEl.setColumnWidth(key, width)
    this.scheduleColRefocus(trigger as HTMLElement, key)
  }

  /**
   * 列头控件焦点归还（重排/调宽共用）：setColumnOrder/setColumnWidth 写回 columns 触发
   * thead 重渲染，触发控件节点被重建、焦点丢失——不归还的话连续操作（逐列重排/持续调宽）
   * 第二次起就断，键盘替代通道形同虚设。与行重排焦点归还同模式（rAF 重试等渲染落地，
   * 找不到目标列时静默收尾）。
   */
  private resizeRefocusRaf = 0

  private scheduleColRefocus(trigger: HTMLElement, key: string): void {
    if (this.resizeRefocusRaf) cancelAnimationFrame(this.resizeRefocusRaf)
    // 首选同向钮，但重排/调宽后它可能变 disabled（列移到首/尾、宽度到下限）——focus() 对
    // disabled 是静默 no-op、焦点掉 body（二次操作即断）。退化链：同向 → 同 th 任意可用
    // col-move → 排序钮 → 表格滚动容器（焦点有处可落，不静默消失）
    const cls = [...trigger.classList].filter(Boolean)
    const primary = cls.length
      ? `${trigger.tagName.toLowerCase()}.${cls.map((c) => (typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(c) : c)).join('.')}`
      : trigger.tagName.toLowerCase()
    const tick = (): void => {
      this.resizeRefocusRaf = 0
      // data-key 属性比对（querySelectorAll+find 仓库惯例）——key 来自宿主 columns 数据，
      // 拼进选择器在含 `"`/`\` 时抛 SyntaxError
      const th = this.thByKey(key)
      const candidates = [
        th?.querySelector<HTMLElement>(primary),
        th?.querySelector<HTMLElement>('.col-move:not(:disabled)'),
        th?.querySelector<HTMLElement>('.sort-btn:not(:disabled)'),
      ]
      const fresh = candidates.find((x) => x != null && !(x as HTMLButtonElement | HTMLInputElement).disabled)
      if (fresh) {
        fresh.focus({ preventScroll: true })
        return
      }
      this.hostEl.shadowRoot?.querySelector<HTMLElement>('.table-scroll')?.focus({ preventScroll: true })
    }
    this.resizeRefocusRaf = requestAnimationFrame(tick)
  }
}

/** 便捷：构造列设置 controller（供组装类 addController 用） */
export function createColumnSettingsController(
  host: HTMLElement & TableColumnSettingsHost,
): TableColumnSettingsController {
  return new TableColumnSettingsController(host)
}

/** 计算列拖拽重排后的列顺序：把 fromKey 移到 toKey 之前/之后（pos），返回新 keys 数组。
    纯函数便于单测锁定重排逻辑；toKey 不存在时兜底插到最前/最后。 */
export function applyColumnReorder(keys: string[], fromKey: string, toKey: string, pos: 'before' | 'after'): string[] {
  const rest = keys.filter((k) => k !== fromKey)
  const idx = rest.indexOf(toKey)
  if (pos === 'before') rest.splice(idx < 0 ? 0 : idx, 0, fromKey)
  else rest.splice(idx < 0 ? rest.length : idx + 1, 0, fromKey)
  return rest
}

/** 列设置能力可读的列类型（透传导出，便于调用方类型引用） */
export type { TableColumn }
