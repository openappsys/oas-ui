import { OASElement } from '@oas-ui/core/oas-element'
import { downloadPath } from '@oas-ui/icons/icons/download'
import { resolveDirection, isRtl } from '../../shared/direction.js'
import { addOutsideDismiss, removeOutsideDismiss } from '../../shared/outside-dismiss.js'
import { normalizeSizeStrict, THREE_SIZES } from '../../shared/size.js'
import { computeVirtualWindow } from '../virtual-list/oas-virtual-list.js'
import { HeightCache, computeDynamicWindow } from '../virtual-list/dynamic-height.js'
import {
  locateAnchor,
  restoreAnchor,
  planScrollCompensation,
  scrollWriteMoved,
  type RowAnchor,
} from './row-geometry.js'
import { computePosition, getViewportRect } from '../../overlay/floating/index.js'
import { registeredTableCapabilities, onTableCapabilityRegistered, hasTableCapability } from './oas-table-capability.js'
// 行内交互宿主排除清单（行点击/双击编辑共用的单一事实来源，含维护纪律注释）
import { ROW_INTERACTIVE_EXCLUSION } from './oas-table-interactive.js'
import { syncTableCaption } from './caption.js'
// 导出：CSV / Excel 纯序列化 + 下载通道（与渲染解耦，见 oas-table-export.ts）
import {
  downloadText,
  matrixToTsv,
  parseExportFormats,
  sanitizeFileName,
  toCSV,
  toExcelXml,
  EXPORT_EXT,
  type ExportFormat,
} from './oas-table-export.js'
import { devWarn } from '../../shared/dev-warn.js'
import { createCellFormatResolver, datePartInTimezone, type CellFormatContext } from '../../shared/timezone-date.js'
// slot 模板双形态克隆（静态 HTML 在 template.content；Vue 等 CSR 直插元素 childNodes）
import { cloneSlotContent } from '../../shared/slot-template.js'
// 行键计算（数据层工具，row-key 缺失时按行对象缓存 JSON.stringify 回退，见模块注释）
import { rowKeyValue } from './model-core/row-key.js'
// server 行模型（row-model="server"）请求协议：类型 + 纯函数（原因推导 / 同值去重签名）
import {
  infiniteHasMore,
  infiniteNearBottom,
  isDuplicateAppend,
  parseMaxLoadedRows,
  rowsRequestPlan,
  rowsRequestSignature,
  type RowsRequestDetail,
  type RowsRequestReason,
  type RowsRequestState,
} from './row-model.js'
// 行模型数据层（headless 纯函数，`@oas-ui/ui/data/table/model` 公开面与组件同源消费
// 的实现本体 `model-core/`——resourceLoad/level 同款「入口壳 + 实现分离」口径）：
// 过滤/排序/分页切片/分组展平/可见集全部变换段 + 行模型类型（SortState/FlatRow）
import {
  parseFilterValues,
  matchesFilters,
  resolveSorts,
  computeDisplayRoots as computeDisplayRootsModel,
  buildFlat as buildFlatModel,
  visibleFlat as visibleFlatModel,
  partitionServerGroupRows,
  groupAggregateValue,
  normalizePageSize,
  normalizeCurrent,
  pageCountOf,
  type ColumnSorter,
  type SortState,
  type FlatRow,
} from './model-core/index.js'
// 服务端行窗口协议（windowed 模式）：与宿主交换行区间的共享契约（类型 + 纯工具），
// 数据密集型组件统一口径（table / gantt / resource / kanban / scheduler 同源）
import {
  ROW_WINDOW_EVENT,
  WINDOW_MARGIN,
  expandWindow,
  mapVisualWindowToData,
  mapVisualWindowToDataDynamic,
  readWindowedMode,
  sameWindow,
  windowCovered,
  type WindowRequestReason,
} from '../../shared/window-data.js'
import { STYLE } from './style/index.js'
import { syncTableOverlayPortal } from './overlay-portal.js'
import type { OverlayPortalSession } from '../../shared/overlay-portal.js'

/**
 * 仅内部诊断计数（非公开 API，禁止进入任何公开入口/文档）：渲染热路径开销计数器，
 * 供性能回归测试以「差值」断言缓存复用是否生效（如：仅切换 selected 不得触发
 * 全量扁平化/汇总重算）。模块级共享（同模块所有实例累计）。
 */
export const tableRenderDiagnostics = {
  /** buildFlat 全量扁平化执行次数（缓存命中不计） */
  flatBuilds: 0,
  /** computeSummary 汇总计算执行次数（缓存命中不计） */
  summaryComputes: 0,
  /** visibleFlat 展示集重建次数（签名缓存命中不计； 滚动帧缓存复用断言用） */
  visibleBuilds: 0,
}

export type TableHeaderAlign = 'follow' | 'left' | 'center' | 'right' | 'default'

/** RegExp 判定（cross-realm 安全：iframe/vm 传入的正则 instanceof 失效——复审 M-3） */
function isRegExpValue(v: unknown): v is RegExp {
  return Object.prototype.toString.call(v) === '[object RegExp]'
}

/**
 * 列定义是否含不可 JSON 序列化的字段：render/filterMatch/validate/sorter 函数、
 * template 节点、rules[].pattern RegExp——**多级表头子列递归检查**（children 里的函数
 * 同样会被 JSON.stringify 静默丢弃，漏检即声明通道静默失效）。
 */
function columnsHaveNonSerializable(cols: TableColumn[]): boolean {
  return cols.some((c) => {
    if (!c) return false
    if (
      typeof c.render === 'function' ||
      typeof c.editor === 'function' ||
      typeof c.filterMatch === 'function' ||
      typeof c.validate === 'function' ||
      typeof c.sorter === 'function' ||
      c.cellTemplate ||
      c.headerTemplate ||
      c.rules?.some((r) => isRegExpValue(r?.pattern))
    ) {
      return true
    }
    return Array.isArray(c.children) && c.children.length > 0 && columnsHaveNonSerializable(c.children)
  })
}

/** 列定义（含多级表头子列）是否误把 sorter 写成字符串（函数名）——devWarn 用（复审 M-7） */
function columnsHaveStringSorter(cols: TableColumn[]): boolean {
  return cols.some(
    (c) =>
      !!c &&
      (typeof (c as { sorter?: unknown }).sorter === 'string' ||
        (Array.isArray(c.children) && columnsHaveStringSorter(c.children))),
  )
}

/**
 * 声明式校验规则（列 `rules` 数组的单项）：纯配置对象——不含函数字段，
 * property 与 attribute JSON 双通道皆可表达（与 validate 函数通道互补）。
 * 求值顺序 = 数组顺序，首个失败规则胜出；`message` 缺省走 i18n 文案
 * （required → form.valueMissing，minLength/maxLength/pattern → schemaForm 同名文案）。
 */
export interface TableValidationRule {
  /** 必填：空值（空白串亦视为空）拦截 */
  required?: boolean
  /** 最小长度（含边界：等于限值通过）；空值跳过 */
  minLength?: number
  /** 最大长度（含边界：等于限值通过）；空值跳过 */
  maxLength?: number
  /** 正则形态（字符串形态可经 attribute JSON 声明；正则对象走 property 通道）；空值跳过 */
  pattern?: string | RegExp
  /** 校验失败文案（缺省走 i18n：required → form.valueMissing，其余 → schemaForm 同名文案） */
  message?: string
  /**
   * 触发时机：'blur'（缺省）= 失焦/提交时校验（与既有提交校验同通道）；
   * 'change' = 编辑器值变化时即时校验（错误即时显示/清除，不阻断输入、不派发事件）。
   */
  trigger?: 'blur' | 'change'
}

export interface TableColumn {
  key: string
  title: string
  /** 列默认隐藏（配合表格级 column-keys 设置复原；渲染时不显示该列） */
  hidden?: boolean
  sortable?: boolean
  /**
   * 列级自定义比较器（整行签名 `(a, b) => number`，property 函数通道——attribute JSON
   * 无法携带函数）：在场时**完全接管**该列的排序比较（内建类型感知比较器不参与，
   * multi-sort 中该列作主键/次级键同样生效）；排序方向（asc/desc）仍由表头点击状态控制。
   * 适用于语言感知排序（如拼音）等内建码点/数值/时间序覆盖不了的场景。比较器应确定性
   * 且不抛错——抛错时该列在本轮排序**整列降级**为内建类型感知比较器（逐次回落会
   * 破坏传递性）并警告一次（同列去重），排序整体不中断；
   * server/windowed 模式本地排序不执行，sorter 自然不生效（行序由服务端负责）。
   */
  sorter?: ColumnSorter
  width?: string
  align?: 'left' | 'center' | 'right'
  /**
   * 表头对齐：follow（跟随列，默认）/ left / center / right / default（浏览器默认）。
   * 未设置时沿用表格级 header-align；per-column 优先。
   */
  headerAlign?: TableHeaderAlign
  /** 固定列：'left' | 'right'（配合 sticky 定位实现横向滚动时固定） */
  fixed?: 'left' | 'right'
  /** 单元格渲染钩子：返回字符串（按 `data-*` 值或富内容标记渲染）或一个 Node/HTMLElement（tag/avatar/badge 等） */
  render?: (row: Record<string, unknown>) => string | Node
  /** 单元格模板（声明式，替代 render 的函数：子元素 `<template>` 或 columns property 传入）。
      克隆模板并用 `{{row.字段}}` 插值水合成每格内容；函数型 render 优先于模板 */
  cellTemplate?: HTMLTemplateElement
  /** 自定义列头模板（声明式）：克隆模板内容作为 th 内容（静态，不随行插值）；子元素用
      `<template data-role="header">` 表达，替代纯文本 title */
  headerTemplate?: HTMLTemplateElement
  /** 行内编辑校验：提交前校验，返回非空字符串=错误文案 / false=校验失败（用默认文案），
      true / '' / undefined=通过。校验失败保持编辑态不提交。与 rules 并存时 validate 优先 */
  validate?: (value: string, row: Record<string, unknown>) => string | boolean | undefined
  /**
   * 行内编辑声明式校验规则（见 TableValidationRule）：提交前按数组顺序求值（首个失败
   * 胜出）；trigger: 'change' 的规则在编辑器值变化时即时校验。validate 函数在场时优先
   * 于 rules；两者都缺席时 date 列内置形态校验维持不变。纯配置对象——attribute JSON
   * 列声明通道同样可用（pattern 用字符串形态）。
   */
  rules?: TableValidationRule[]
  /** 合计：'sum' | 'avg' | 'count'（列级简单配置；复杂配置走表格级 summary 属性） */
  summary?: 'sum' | 'avg' | 'count'
  /**
   * server 分组聚合列：组行在该列渲染宿主提供的聚合值（组行 `aggregates` 以列 key 为键；
   * 聚合由宿主计算，组件不做本地聚合）。仅 row-model="server" + group-by 的分组行
   * 按列布局形态消费；client 本地分组与合计行不消费此字段。
   */
  aggregate?: boolean
  /** 行内编辑：该列可编辑（配合表格级 `editable` 属性开关） */
  editable?: boolean
  /** 编辑器类型：input（默认）/ select（配 editOptions） */
  editor?: 'input' | 'select'
  /**
   * 组件编辑器：库内/宿主任意 value 语义的 Web Components tag 名（如 `oas-input` / `oas-textarea`）。
   * 设置后优先于 `editor`（原生 input/select 通道）。最小契约：值可读（`getFormValue()` →
   * value property → value attribute 三级兜底）+ 提交事件（`oas-change` 或原生 `change` 其一）+
   * Esc 取消；多行编辑器（textarea 内核）Enter 让路换行。库内 form 组件天然满足；
   * 浮层类组件（`oas-select` / `oas-date-picker`）自动走浮层编辑器通道（自动展开面板、
   * 面板内交互不误提交、Esc 先关面板再取消编辑、外点提交当前值）。
   * 注意：横向滚动触发列窗口变化时整表重渲染，进行中的编辑会被静默取消（不派 oas-edit-cancel）。
   */
  editComponent?: string
  /** select 编辑器的选项 */
  editOptions?: EditOption[]
  /** 操作列：渲染 编辑/保存/取消 按钮（依赖表格级 `editable` 属性） */
  actions?: boolean
  /** 序号列：该列单元格渲染行序号（从 1 递增，按当前可见行展示位置计——非数据行下标，排序/过滤后重排），不取数据字段值 */
  serialNumber?: boolean
  /** 省略号：单元格内容超出列宽时单行截断并以省略号显示（配合 title 悬停查看全文） */
  ellipsis?: boolean
  /** 多行换行三态：true=允许长文本换行（虚拟滚动下覆盖默认单行截断，行高仍受 row-height 限制）；
      false=强制单行省略号截断（不加 title，悬停提示是 ellipsis 的专有行为）；缺省=非虚拟自然换行、
      虚拟滚动默认单行截断（保定高几何） */
  wrap?: boolean
  /** 多级表头：子列（有 children 的列是组表头，不渲染数据单元格，按子列 colspan 合并；数据/排序/显隐/拖拽作用于叶子列） */
  children?: TableColumn[]
  /** 可过滤：表头显示过滤触发器（配合表格级 filter-values 过滤行） */
  filterable?: boolean
  /** 过滤选项列表（缺省时由数据列唯一值推导） */
  filters?: Array<{ label: string; value: string | number }>
  /** 自定义过滤匹配器：返回该行是否命中过滤值；缺省按字符串严格相等 */
  filterMatch?: (cell: unknown, filterValue: string | number) => boolean
  /** 合并单元格：连续相同显示值的行在该列合并为一个 rowspan 单元格（非虚拟模式生效，虚拟滚动时忽略；
      与表格级 spanMethod property 按列独立并存——被显式 span 覆盖而缺格的行会断开本列的连续分组） */
  merge?: boolean
  /** 列字段类型（作用于默认展示渲染与默认编辑器；render/cellTemplate 自定义渲染在场时优先于 type） */
  type?: TableColumnType
  /** currency 类型列的货币符号（缺省 ¥） */
  currency?: string
  /** select / multi-select 类型列的展示选项（color 缺省走 token 默认色；select 类型自动同步给
      既有 select 编辑器通道作为选项） */
  options?: TableSelectOption[]
}

/** 列字段类型（type 字段合法值；text 为缺省纯文本行为） */
export type TableColumnType =
  'text' | 'number' | 'currency' | 'select' | 'multi-select' | 'date' | 'checkbox' | 'link' | 'progress' | 'rate'

/** select / multi-select 类型的展示选项 */
export interface TableSelectOption {
  value: string | number
  label: string
  /** 徽章色（CSS 颜色值 / CSS 变量；缺省走 token 默认色） */
  color?: string
}

/** 行内编辑 select 选项 */
export interface EditOption {
  label: string
  value: string | number
}

/** oas-edit / oas-edit-cancel / oas-edit-invalid 事件 detail 契约 */
export interface TableEditDetail {
  rowIndex: number
  key: string
  column: string
  value: string
  /** 提交前的旧值（oas-edit 为提交前值；oas-edit-cancel 为原值，取消时与 value 相同） */
  oldValue?: string
  /** 编辑前的原始数据形态（保留 number / boolean / string[] 等类型，供撤销精确回写） */
  oldRawValue?: unknown
  /** 仅 oas-edit-invalid：校验失败消息（列 validate 返回的字符串；boolean false 无消息为 undefined） */
  message?: string
}

/**
 * 行内编辑能力（edit 能力包 controller）在宿主渲染/更新管线上的挂接点。
 *
 * 核心（OASTableBase）不实现任何编辑逻辑，仅保留渲染挂接：能力包经能力注册表
 * （oas-table-capability.js）注入后，buildRow 的 editable/actions 分支委托给
 * 本接口方法；未注入能力时编辑相关 UI 静默缺失并在 dev 下告警一次。
 */
export interface TableCellDecorator {
  decorateCell(td: HTMLTableCellElement, col: TableColumn, row: Record<string, unknown>, rowIndex: number): void
  /** 装饰顺序：数字小的先执行（edit=10 / format=20 / range=30） */
  decorateOrder?: number
}

export interface TableEditCapability {
  /** 可编辑列单元格装饰：焦点可达 + 铅笔图标 + 进入编辑交互（Enter/F2/双击）；
      仅当表格级 editable 与列级 editable 都开启时生效 */
  decorateCell(td: HTMLTableCellElement, col: TableColumn): void
  /** 操作列（col.actions）单元格渲染：编辑/保存/取消按钮 */
  renderActionCell(td: HTMLTableCellElement, tr: HTMLTableRowElement): void
  /** 任何外部重渲染（data/排序/滚动等整体重建，含仅选择变化的增量快路径）前完整退出编辑：
      移除编辑器 DOM、还原单元格内容、清 data-editing 标记、刷新操作列；
      不派发 edit/cancel 事件 */
  settleEdit(): void
  /** 是否有进行中的单元格编辑。行点击处理器据此让位：编辑期间可编辑格上的点击移交编辑
      交互处置（双击 = 提交旧格→切格/拦截），不切换选中、不触发 update——否则本轮 update
      的 settleEdit 会先于双击判定静默拆掉编辑（真实鼠标双击切格绕过校验拦截的根因） */
  hasActiveEdit(): boolean
  /** 同屏交互触发的提交路径（checkable 勾选变更 / 非可编辑格点击）：两者引发的编辑器
      失焦因 relatedTarget 落在组件 shadow 内被豁免、不会先行提交——提交由本通道承担，
      语义与失焦/切格相同：提交成功（含未变更静默退出、空值取消）返回 true 且编辑
      已完整收尾；校验拦截返回 false，编辑态保留（oas-edit-invalid 已派发、焦点已还编辑器），
      调用方据此还原勾选视觉并中止本次勾选/冻结选中手势。同格同值的连续拒绝由 lastInvalid
      备忘去重（不重复派发）；与 settleEdit（外部重渲染/滚动的静默拆，刻意语义）互补 */
  submitActiveEdit(): boolean
}

/**
 * 逐行动态行高几何提供者（`row-auto-height` 属性 + `@oas-ui/ui/data/table/auto-height`
 * 注册能力后生效）。坐标口径 = 展示序行下标（expand/group 条目计入，与渲染窗口同口径）。
 * 核心只通过本接口消费几何：窗口计算 / 行顶偏移 / 行高 / 总高——实现侧维护测量与前缀和。
 */
export interface TableAutoHeightCapability {
  /** 渲染前配置展示集行数与预估行高（行数变 = 高度表重置重测；同值调用幂等廉价） */
  configure(count: number, estimated: number): void
  /** 行 i 实测回填（ResizeObserver 通道）；返回 true = 前缀和变化、需要 tbody 重建 + 锚定补偿 */
  measure(i: number, h: number): boolean
  /** 行顶偏移前缀数组（长度 count+1，只读视图；调用前已增量重算） */
  offsets(): number[]
  offsetOf(i: number): number
  heightAt(i: number): number
  total(): number
  /** 可视窗口：首可见行 = 行底严格越过 scrollTop 的行（与 computeDynamicWindow 同口径） */
  window(scrollTop: number, viewport: number): { start: number; end: number }
  /** 每次 tbody 重建后调用（动态模式）：观测新渲染的行、回收旧观察（L3 的 RO 生命周期钩子） */
  afterRender?(body: HTMLElement): void
  /** 展示结构失效（排序/过滤/翻页/同数量数据替换/模式切换：行数不变但行身份已变）：
      清实测高回退预估——HeightCache 只在行数变化时自清，结构变化须显式失效 */
  invalidate?(): void
}

/** 结构级渲染钩子集合（structuralRenderers property 通道）：接管表头行/表头单元格/正文行/
    正文单元格/空态/loading 行/分页器七个结构槽的「包裹/增强/替换」。钩子在某元素**默认装配
    完成后**调用——默认内容、事件与能力装饰（edit/format/range 装饰链在内层）已全部就位，
    宿主可包 wrapper、加 class、挂监听，或清空 el 后全自定义（替换模式自担 a11y：不得移除
    role/tabindex）。各槽 ctx 携带 api 操作面（选中/编辑态查询、展开切换、跳页，见
    TableStructuralApi）。
    元素随窗口化滚动重建：监听随元素销毁，跨元素状态宿主自管；每轮渲染现读 property，无闭包缓存。
    需 import `@oas-ui/ui/data/table/structural-render` 注册能力后生效（默认 table 链零增量） */
export interface TableStructuralRenderers {
  /** 正文数据行（tbody tr）：默认装配（勾选/拖拽/展开/单元格/行事件）完成后调用 */
  bodyRow?: (ctx: TableStructuralBodyRowCtx) => void
  /** 正文数据单元格（td）：默认内容与装饰链完成后调用（装饰在内、结构在外） */
  bodyCell?: (ctx: TableStructuralBodyCellCtx) => void
  /** 表头行（thead tr，扁平/多级表头每一行都调用） */
  headerRow?: (ctx: TableStructuralHeaderRowCtx) => void
  /** 表头叶子单元格（th；多级表头仅叶子列，组列不进 v1） */
  headerCell?: (ctx: TableStructuralHeaderCellCtx) => void
  /** 空态容器 td：默认内容（插槽 / empty-text / 内置文案）装配后调用；仅空态出口调用
      （windowed 未装载不属空态，不调）。清空 el 后全自定义 */
  empty?: (ctx: TableStructuralEmptyCtx) => void
  /** loading 行 tr：默认行结构装配后调用；仅 loading 早退出口调用（宿主 loading 属性
      或 server 行模型在途态）。清空 el 后改行结构/内容（colSpan 全宽 td 语义自担） */
  loading?: (ctx: TableStructuralLoadingCtx) => void
  /** 分页器：默认 oas-pagination 装配后调用；分页未开启不调用。全量渲染出口统一调用
      （含 loading/empty 早退路径——分页器与行数据无关），虚拟滚动帧不重调 */
  pagination?: (ctx: TableStructuralPaginationCtx) => void
}

/** 正文行结构槽上下文：rowIndex 与 tr[data-row-index] 同口径（windowed 为绝对数据行号；
    infinite 为累计装载坐标——淘汰只缩缓冲、不使保留行重新编号） */
export interface TableStructuralBodyRowCtx {
  el: HTMLTableRowElement
  row: Record<string, unknown>
  rowIndex: number
  api: TableStructuralApi
}

export interface TableStructuralBodyCellCtx {
  el: HTMLTableCellElement
  row: Record<string, unknown>
  /** 与 data-row-index 同口径（windowed 为绝对数据行号；infinite 为累计装载坐标，
      淘汰后保留行不重新编号） */
  rowIndex: number
  column: TableColumn
  api: TableStructuralApi
}

export interface TableStructuralHeaderRowCtx {
  el: HTMLTableRowElement
  api: TableStructuralApi
}

export interface TableStructuralHeaderCellCtx {
  el: HTMLTableCellElement
  column: TableColumn
  api: TableStructuralApi
}

/**
 * 结构槽 ctx 操作 API（七槽 ctx.api 共享面）：只读状态查询 + 受控操作。
 * 全部走组件既有公开/受控通道——属性读（selected / expanded / 编辑 DOM 标记）、
 * 属性写（expanded / current）与既有事件（oas-expand），不暴露任何内部私有状态。
 * 函数引用随每轮 ctx 新建（闭包只持组件实例，无跨轮状态）；读到的选择/编辑态恒为
 * 调用时刻的最新值（不依赖构建期快照——选择局部补丁等不重跑钩子的路径下依然准确）。
 */
export interface TableStructuralApi {
  /** 行选择态查询：rowKey 是否在当前 selected 属性集合中。
      空串恒 false（选择键集合不含空项）；未开启勾选按属性集合原样判定（无 selected 属性 = 全 false） */
  isSelected(rowKey: string): boolean
  /** 行内编辑态查询：该行当前是否有单元格处于编辑；columnKey 缺省 = 限行不限列，
      给定 = 限行限列。编辑能力未注册 / 无进行中编辑恒 false。
      读渲染 DOM 的编辑标记（td[data-editing] + tr[data-key] + td[data-col]），与
      enterEdit/exitEdit/paintCell 同步维护，编辑被取消后回落 false
      （不依赖行重建——增量快路径同样回落） */
  isEditing(rowKey: string, columnKey?: string): boolean
  /** 树行展开/折叠切换：读当前 expanded 属性集合取反后经既有 toggleExpand 通道写回
      （写 expanded 属性 + 派发 oas-expand + 触发重渲染）。visual-proto / windowed 树形
      模式下与内置展开钮同口径：只派 oas-expand 上报意图，本地不写 expanded（由宿主回写）。
      空串 rowKey 为 no-op（不写属性、不派事件）；rowKey 不在当前数据中时照常写属性
      （无渲染效果，与手工写属性等价） */
  toggleExpand(rowKey: string): void
}

/** 分页器槽扩展 API：gotoPage 与内置分页器 oas-change 写回同一通道 */
export interface TableStructuralPaginationApi extends TableStructuralApi {
  /** 跳页：写 current 属性（与内置分页器 oas-change 处理器同通道）。
      入参按整数截断（Math.trunc）；非有限数（NaN / ±Infinity）no-op；
      与 current 属性同值时跳过写（避免无谓重渲染）；
      不做本地钳制——超页由下一轮渲染的既有钳制写回归位到末页，下限由读侧归一化
      （normalizeCurrent）兜底为第 1 页（属性值可能保留原样，行为以渲染页为准）。
      server 行模型下与内置翻页同语义：current 变更触发宿主重新取数。
      仅分页器槽 ctx 提供本方法（分页未开启时分页器槽不调，本 API 不会出现在其他槽） */
  gotoPage(page: number): void
}

/** 空态结构槽上下文：el = 空态容器 td（默认内容已装配——slot="empty" 插槽 /
    empty-text 属性 / 内置文案三者按既有优先级就位；清空 el 后全自定义，自担 a11y） */
export interface TableStructuralEmptyCtx {
  el: HTMLElement
  api: TableStructuralApi
}

/** loading 行结构槽上下文：el = loading 行 tr（默认装配：part="loading-row" +
    全宽 td + 旋转指示 + 文案）；text = 默认文案（translateText('table.loading') 同源，
    宿主自渲染时可复用）。只在 loading 早退出口调用（宿主 loading 属性或 server 在途态） */
export interface TableStructuralLoadingCtx {
  el: HTMLTableRowElement
  text: string
  api: TableStructuralApi
}

/** 分页器结构槽上下文：el = 默认装配的分页器元素（oas-pagination；清空后全自定义，
    可经 el.parentElement 触达容器）。current/total/pageSize 为本轮渲染的分页元数据，
    pageCount 按 total/pageSize 既有口径计算（至少 1）。分页未开启不调用 */
export interface TableStructuralPaginationCtx {
  el: HTMLElement
  current: number
  pageCount: number
  total: number
  pageSize: number
  api: TableStructuralPaginationApi
}

export type SortOrder = '' | 'asc' | 'desc'

// 排序状态类型从数据层（data/table/model）解析：单一真相源（headless 公开面与组件同形）。
// 此处 re-export 保持既有 `import { type SortState } from '…/oas-table.js'` 的消费路径不变。
export type { SortState }

/** 密度档位：与控件 size 体系同词（small/medium/large），默认 medium */
export type TableSize = 'small' | 'medium' | 'large'

/** 行 class 钩子（rowClass property）：(row, index) => string，多值空格分隔。
    class 挂到数据行 tr 并暴露为 ::part token（tr 与该行各单元格同步），宿主页面 CSS 可穿透
    Shadow DOM 定制行级样式（行禁用灰化 / 超标警色等状态行场景）。仅 property 函数通道 */
export type TableRowClass = (row: Record<string, unknown>, index: number) => string

/**
 * 行展开谓词（rowExpandable property）：(row, index) => boolean，返回 false 的行不渲染
 * 行尾展开钮（行体/选中流不受影响）。仅 property 函数通道（函数不可序列化，
 * 不进 observedAttributes / SSR 快照）
 */
export type TableRowExpandable = (row: Record<string, unknown>, index: number) => boolean

/**
 * 受控合并函数（spanMethod property）：逐格返回 [rowspan, colspan] 或 {rowspan, colspan}。
 * - rowIndex 按当前渲染数据行序（0 起，不含 expand 内容行），columnIndex 按有效列顺序；
 * - rowspan/colspan 任一为 0：本格视为「被覆盖」不渲染（由函数声明覆盖关系）；
 * - 缺省 / 非对象返回值：本格常规渲染（等价 [1,1]）；
 * - 与列级 merge 自动合并并存（按列独立生效：被显式 span 覆盖而缺格的行会断开该列 merge
 *   的连续分组，天然不冲突）；虚拟滚动模式下忽略（与 merge 同级的定高限制）。
 * 仅 property 函数通道
 */
export type TableSpanMethod = (
  row: Record<string, unknown>,
  column: TableColumn,
  rowIndex: number,
  columnIndex: number,
) => [number, number] | { rowspan: number; colspan: number } | void

/** 非法 size 告警：回落 medium 并在 dev 下 console.warn 一次（同值去重，同控件惯例）；
    sm/md/lg 别名由 shared/size 静默映射，不告警 */
const warnedSizes = new Set<string>()

/** merge 列 td 的原始显示值快照：buildRow 内结构钩子改写 td 内容**之前**登记（WeakMap 不留 DOM 属性），
    applyRowMerge 的同值分组判定以此为准——宿主把合并列渲染成图标/加包裹后 textContent 已不可信 */
const MERGE_VALUE = new WeakMap<HTMLTableCellElement, string>()
function warnInvalidSize(raw: string): void {
  if (warnedSizes.has(raw)) return
  warnedSizes.add(raw)
  devWarn(`[oas-table] 非法 size "${raw}"，已回落 medium；合法值：small/medium/large`)
}

/** 编辑能力未注入的告警文案（默认入口 data/table 与 core 别名消费者会触发；全量入口已内含能力） */
const EDIT_CAPABILITY_HINT =
  '[oas-table] 行内编辑能力未注入：检测到 editable/editor/actions 配置但能力缺失，相关配置已静默失效。自 v2.6.4 起默认入口 @oas-ui/ui/data/table 不再内含编辑，请显式 import "@oas-ui/ui/data/table/edit"（import 即注册）；全量入口 @oas-ui/ui 已包含该能力。'

/** 行拖拽 + 虚拟滚动不兼容的告警文案（虚拟模式仅渲染窗口行，拖拽重排的 from/to 语义不可靠） */
const ROW_DRAG_VIRTUAL_HINT =
  '[oas-table] row-draggable 与虚拟滚动（height）不兼容：虚拟模式仅渲染可见窗口行，拖拽重排索引无稳定语义，已忽略 row-draggable（拖拽手柄列不渲染）。请去掉 height（或改用分页/max-height）后重试。'

/** 拖拽/虚拟告警去重（同控件「同值告警整页一次」惯例） */
const warnedRowDragVirtual = new Set<string>()

function warnRowDragVirtual(): void {
  if (warnedRowDragVirtual.has(ROW_DRAG_VIRTUAL_HINT)) return
  warnedRowDragVirtual.add(ROW_DRAG_VIRTUAL_HINT)
  devWarn(ROW_DRAG_VIRTUAL_HINT)
}

/** 编辑能力告警去重（同值去重，同控件惯例） */
const warnedEditCapability = new Set<string>()

/** dev 告警：editable/actions 配置但编辑能力未注入（页面级仅告警一次） */
function warnEditNotImported(): void {
  if (warnedEditCapability.has(EDIT_CAPABILITY_HINT)) return
  warnedEditCapability.add(EDIT_CAPABILITY_HINT)
  devWarn(EDIT_CAPABILITY_HINT)
}

/** windowed 树形懒装载：平铺切片行的 depth 元数据 → 渲染层级（非有限/负数/越界回落 0；上限 32 防畸形撑破） */
function rowTreeDepth(row: Record<string, unknown>): number {
  const d = row['depth']
  if (typeof d !== 'number' || !Number.isFinite(d) || d <= 0) return 0
  return Math.min(Math.floor(d), 32)
}

/**
 * windowed 模式下跨全量本地操作不执行的告警文案（实例级去重一次）。
 * windowed 下组件只持有已装载切片，排序/筛选/分组/分页/树形展开/合计等
 * 「跨全量」操作在部分数据上执行会得到错误结果——本地一律跳过，宿主监听
 * 对应 oas-* 事件（oas-sort-change / oas-filter-change / oas-page-change…）自行处理全量数据。
 */
const WINDOWED_OPS_HINT =
  '[oas-table] windowed 模式下排序/筛选/分组/分页/树形展开由宿主负责，组件本地不执行（这些操作在部分数据上会得到错误结果，已跳过本地执行；宿主监听对应 oas-* 事件自行处理全量数据）'

/**
 * windowed 模式下 merge 列 / span-method 被跳过的告警文案（实例级去重一次）。
 * 组件只持有已装载切片，rowspan 可能跨切片边界；windowed 虚拟渲染的占位 tr 会与
 * 跨界的合并单元格相互腐蚀（占位行被误当数据格参与合并、合并格盖住占位高度）——
 * 故 windowed 下一律跳过本地合并，合并语义由宿主负责（提供已合并数据或关闭 windowed）。
 */
const WINDOWED_SPAN_HINT =
  '[oas-table] windowed 模式下 merge 列 / span-method 由宿主负责（跨切片边界的合并会与占位行相互腐蚀）：已跳过本地合并，需要合并请关闭 windowed 或由宿主提供已合并的数据'

/**
 * 本地虚拟模式下 merge 列 / span-method 被跳过的告警文案（实例级去重一次）。
 * 与 windowed 同因（窗口占位与跨行合并相互腐蚀，见 WINDOWED_SPAN_HINT），属既有边界——
 * 修复「虚拟静默 vs windowed 告警」的旧账不一致：配置在场即显式提示，不渲染任何变化。
 */
const VIRTUAL_SPAN_HINT =
  '[oas-table] 虚拟滚动模式下 merge 列 / span-method 不生效（窗口占位与跨行合并相互腐蚀，与 windowed 同因）：已跳过本地合并，需要合并请关闭虚拟滚动（不设 height 属性）'

/** row-auto-height 属性在场但 auto-height 能力未注册的告警文案（实例级去重一次）。
 *  对齐 EDIT_CAPABILITY 先例：opt-in 请求了未注册的能力——静默按定高渲染有欺骗性。 */
const AUTO_HEIGHT_CAPABILITY_HINT =
  '[oas-table] 检测到 row-auto-height 属性，但 @oas-ui/ui/data/table/auto-height 能力未注册（未 import）：动态行高未生效，按定高渲染。import 该子路径一次即可激活'

/**
 * 可选视觉协议（visual-total / visual-start）配置无效/不完整的告警文案（实例级去重一次）。
 * 两属性必须同时有效才启用（缺失一个 / 非法值 / visual-total 小于数据 total 均视为无效），
 * 整体回落当前数据窗口模型——不部分生效，防宿主误以为视觉坐标已被组件采纳。
 */
const VISUAL_PROTOCOL_HINT =
  '[oas-table] 视觉协议未生效（已整体回落当前窗口模型）：visual-total / visual-start 须同时有效——visual-total 为有限正整数（截断取整）且不小于数据 total，visual-start 为 [0, visual-total] 内的整数'

/**
 * 视觉协议生效后本地展开被接管为宿主通道的告警文案（实例级去重一次）。
 * 协议下视觉坐标由宿主权威维护，本地 toggle 不再改写 expanded——只派发 oas-expand
 * 供宿主回写 expanded / data / visual 属性（组件不发明全量展开状态）。
 */
const VISUAL_EXPAND_HINT =
  '[oas-table] 视觉协议生效：展开由宿主控制——本地 toggle 不修改 expanded，已派发 oas-expand 供宿主回写 expanded / data / visual 属性'

/**
 * windowed 树形懒装载契约下展开交互的告警文案（实例级去重一次）。
 * 切片行带 hasChildren: true 元数据即树形模式：子孙数据由宿主懒装载回填（平铺切片 + depth 元数据），
 * 本地 toggle 不改 expanded——只派发 oas-expand，宿主回写 expanded / data / total 后属性变更驱动重渲染。
 */
const WINDOWED_TREE_EXPAND_HINT =
  '[oas-table] windowed 树形懒装载：展开由宿主控制——本地 toggle 不修改 expanded，已派发 oas-expand；宿主回填子孙（平铺切片 + depth 元数据）并更新 total / expanded 后组件按拍平行序渲染'

/**
 * 视觉协议窗口越界告警文案（visual-start + display 条目数 > visual-total；实例级去重一次）。
 * 界外条目由视觉窗口裁掉不渲染（渲染 count=visual-total），宿主须扩充 visual-total
 * 或回填更小的切片——曾完全静默会让宿主误以为切片全部可见。
 */
const VISUAL_OVERFLOW_HINT =
  '[oas-table] 视觉窗口越界（visual-start + 已装载条目数 > visual-total）：界外条目不在渲染窗口内，请宿主扩充 visual-total 或回填更小的切片'

/**
 * server 行模型（row-model="server"）前提不满足的告警文案（实例级去重一次）。
 * 生效前提 = `total` 属性在场（外部分页形态：data 为宿主切好的当前页切片）；
 * 前提不满足时按 client 行为执行（本地过滤/排序/切片照常），不部分生效。
 */
const SERVER_PREMISE_HINT =
  '[oas-table] row-model="server" 需要 total 属性在场（外部分页形态：data 为当前页切片、宿主监听 oas-rows-request 取数回填）——前提不满足，已按 client 行为执行'

/**
 * server 行模型与 windowed 同开的互斥告警文案（实例级去重一次）。
 * 两者都是「数据不全在前端」的宿主托管形态，协议互斥：windowed 优先，row-model 被忽略。
 */
const SERVER_WINDOWED_HINT =
  '[oas-table] row-model="server" 与 windowed 同开：windowed 优先，row-model 已忽略（两协议互斥，请二选一）'

/**
 * ==================== server 行模型能力闸门总表（与 windowed 同型判定） ====================
 *
 * | 能力              | server 模式语义                                                     | 生效点 |
 * |-------------------|---------------------------------------------------------------------|--------|
 * | 导出              | 仅当前页切片 + devWarn 一次（不阻断，防静默部分导出）；全量导出经宿主取数后调 exportRows | exportData / exportRows |
 * | 打印              | 仅当前页切片 + devWarn 一次（不阻断）                                | update × printModeOn |
 * | 合计 scope=all    | 禁用 + devWarn（全量口径未知；宿主提供 summary-values 时放行——按宿主全量合计渲染；scope=page 页内合计照常） | buildSummaryConfigs |
 * | 分组 group-by     | 宿主分组协议：请求 detail.groupBy + 宿主返回分组行（kind='group'）按序渲染；本地分组变换不执行；折叠在当前页行内本地过滤 | groupByEffective / serverGroupBy / flatWithCache |
 * | 行拖拽            | 禁用 + devWarn（行序语义服务端持有）                                  | rowDragEnabled |
 * | 列拖拽            | 支持（契约：列序是展示态，与服务端行序无关）——写回 column-keys + 派 oas-column-order，与 client 同语义 | setColumnOrder（无闸门） |
 * | merge/span-method | 禁用 + devWarn（与 windowed 同口径跳过本地合并）                      | update / buildRow useSpan |
 * | 填充柄/区域选择   | 页内相对行号语义（data-row-index 为页内 0 起序）——文档声明批落地      | range 能力 |
 * | 过滤面板候选值    | 来自当前页数据（页内语义，面板照常打开）——文档声明批落地              | openFilterPanel / filterOptions |
 * | 历史（撤销）      | 仅记录本地操作，翻页即失效——文档声明批落地                           | range/edit 能力内部 |
 * | 编辑              | 页内编辑仅本地、翻页回填即丢失（v1 无服务端编辑回写契约）——文档声明批落地 | edit 能力 |
 * | 虚拟滚动 × server | 可叠加（无闸门）：页大小是请求单位，页内渲染走既有虚拟化（与分页 × 虚拟同口径）；不拼接跨页数据，滚动/渲染边界始终是当前页（windowed 才是像素驱动混合模型） | 渲染层 |
 */

/** server 行模型能力闸门：导出仅当前页切片的告警文案（实例级去重一次；全量导出走 exportRows 配方） */
const SERVER_EXPORT_PAGE_HINT =
  '[oas-table] server 行模型下导出按钮仅包含当前页切片（全量数据在服务端，组件只持有当前页）：需要导出全量请由宿主取回全量数据后调 exportRows(rows)'

/** server 行模型能力闸门：打印仅当前页切片的告警文案（实例级去重一次；与 windowed 打印守卫同口径） */
const SERVER_PRINT_HINT =
  '[oas-table] server 行模型下打印仅输出当前页切片（全量数据在服务端，客户端无从渲染全量）：需要全量打印请由宿主在服务端生成打印视图'

/** server 行模型能力闸门：合计 summary-scope=all 禁用的告警文案（实例级去重一次） */
const SERVER_SUMMARY_ALL_HINT =
  '[oas-table] server 行模型下 summary-scope="all" 不生效（全量口径未知，对当前页切片聚合会得到错误的「全量合计」）：页内合计可用 summary-scope="page"'

/**
 * server 分组协议：无效组行（kind:'group' 但 groupKey 非字符串且非空值——数值/布尔/对象等；
 * 空串/null/undefined 是合法空值组，不告警）降级为数据行的告警文案（实例级去重一次）。
 * 降级不丢数据（旧行为剔除会静默丢行）；同时提示 kind 为协议保留字段——宿主数据若以 kind
 * 承载业务字段建议改列名。
 */
const SERVER_GROUP_INVALID_HINT =
  '[oas-table] server 分组协议：部分行 kind="group" 但 groupKey 非法（须为字符串，空串 / null / undefined 为空值组属合法），已按数据行渲染（数据不丢）。kind 为分组协议保留字段——宿主数据若以 kind 承载业务字段，建议改用其他列名'

/** server 行模型能力闸门：行拖拽禁用的告警文案（实例级去重一次） */
const SERVER_ROW_DRAG_HINT =
  '[oas-table] server 行模型下 row-draggable 不生效（行顺序语义由服务端持有，本地重排无法回写全量序）：请关闭 row-draggable'

/** server 行模型：晚到失败（requestId 不匹配在途序号）被静默丢弃的告警文案（实例级去重一次）。
 *  丢弃是正确行为（防旧失败覆盖新轮次），但完全无声会让宿主排查「为什么我的 reportRowsError
 *  没生效」无从下手——一次性提示序号守卫的存在，不刷屏 */
const SERVER_LATE_FAILURE_HINT =
  '[oas-table] reportRowsError 的 requestId 与当前在途请求序号不符，已按晚到旧失败静默丢弃（请核对 oas-rows-request detail.requestId 后回传同一序号）'

/** server 行模型：同序号重复失败上报被幂等静默丢弃的告警文案（实例级去重一次）。
 *  每个 requestId 只应上报一次失败（同序号重复上报一律丢弃；成功回填不占用序号——
 *  回填后同号首错仍生效，兜底回填 + 迟到失败须可感知）——静默是正确行为，一次性提示
 *  守卫存在，便于宿主排查「为什么第二次上报没生效」 */
const SERVER_DUPLICATE_FAILURE_HINT =
  '[oas-table] reportRowsError 的 requestId 已上报过失败，重复上报按幂等静默丢弃（每个 requestId 只应上报一次失败；确需重试请走 refreshRows 触发新请求）'

/** server 行模型能力闸门：merge 列 / span-method 跳过的告警文案（实例级去重一次；与 windowed 同口径） */
const SERVER_SPAN_HINT =
  '[oas-table] server 行模型下 merge 列 / span-method 不生效（当前页切片跨界合并语义不确定，与 windowed 同口径跳过本地合并）'

/**
 * ==================== infinite（无限滚动 + cursor 分页）能力闸门总表 ====================
 *
 * infinite 是「服务端取数」形态（与 row-model="server" 同族，游标分页变体）：滚动触底时经
 * `oas-rows-request`（reason='load-more'）向宿主要下一块，宿主经 appendRows 回填。能力闸门
 * 与 server 模式同口径逐项声明（判定源 rowsGatedOn = serverOn || infiniteOn，互斥形态各告警一次）：
 *
 * | 能力              | infinite 模式语义                                              | 生效点 |
 * |-------------------|----------------------------------------------------------------|--------|
 * | 导出              | 仅已装载数据 + devWarn 一次；全量导出经宿主取数后调 exportRows       | exportData / exportRows |
 * | 打印              | 仅已装载数据 + devWarn 一次                                     | update × printModeOn |
 * | 合计 scope=all    | 禁用 + devWarn（全量口径未知；宿主提供 summary-values 时放行）；scope=page 对已装载数据合计照常 | buildSummaryConfigs |
 * | 分组 group-by     | 禁用 + devWarn（已装载数据上分组是错误结果；server 分组协议仅限 row-model="server" 形态） | groupByEffective |
 * | 行拖拽            | 禁用 + devWarn（装载顺序语义由服务端游标持有）                   | rowDragEnabled |
 * | 列拖拽            | 支持（契约：列序是展示态）——与 client 同语义，无闸门        | setColumnOrder（无闸门） |
 * | merge/span-method | 禁用 + devWarn（已装载缓冲跨界合并语义不确定，同 server 口径）    | update / buildRow useSpan |
 * | 填充柄/区域选择   | 已装载行累计装载坐标（data-row-index 为装载序累计值，淘汰不重新编号）——文档声明 | range 能力 |
 * | 过滤面板候选值    | 来自已装载数据（面板照常打开）——文档声明                         | openFilterPanel |
 * | 历史（撤销）      | 仅记录本地操作，重置装载（排序/过滤/refresh）即失效——文档声明    | range/edit 能力内部 |
 * | 编辑              | 已装载行编辑仅本地、重置装载回填即丢失——文档声明                 | edit 能力 |
 * | 虚拟滚动 × infinite | 可叠加（无闸门）：已装载缓冲整体走既有虚拟化窗口切片            | 渲染层 |
 */

/** infinite 与 pagination 同开的互斥告警文案（实例级去重一次）：分页是既有取数语义，pagination 优先 */
const INFINITE_PAGINATION_HINT =
  '[oas-table] infinite 与 pagination 同开：pagination 优先，infinite 已忽略（两取数协议互斥，请二选一）'

/** infinite 与 windowed 同开的互斥告警文案（实例级去重一次）：windowed 优先（既有互斥先例） */
const INFINITE_WINDOWED_HINT =
  '[oas-table] infinite 与 windowed 同开：windowed 优先，infinite 已忽略（两协议互斥，请二选一）'

/** infinite 能力闸门：导出仅已装载数据的告警文案（实例级去重一次；全量导出走 exportRows 配方） */
const INFINITE_EXPORT_HINT =
  '[oas-table] infinite 模式下导出按钮仅包含已装载数据（未装载行组件无从渲染）：需要导出全量请由宿主取回全量数据后调 exportRows(rows)'

/** infinite 能力闸门：打印仅已装载数据的告警文案（实例级去重一次；与 server 打印守卫同口径） */
const INFINITE_PRINT_HINT =
  '[oas-table] infinite 模式下打印仅输出已装载数据（未装载行客户端无从渲染）：需要全量打印请由宿主在服务端生成打印视图'

/** infinite 能力闸门：合计 summary-scope=all 禁用的告警文案（实例级去重一次） */
const INFINITE_SUMMARY_ALL_HINT =
  '[oas-table] infinite 模式下 summary-scope="all" 不生效（全量口径未知，对已装载数据聚合会得到错误的「全量合计」）：已装载数据合计可用 summary-scope="page"'

/** infinite 能力闸门：分组禁用的告警文案（实例级去重一次） */
const INFINITE_GROUP_HINT =
  '[oas-table] infinite 模式下 group-by 不生效（分组视图是本地全量语义，对已装载数据分组是错误结果）：请关闭 group-by'

/** infinite 能力闸门：行拖拽禁用的告警文案（实例级去重一次） */
const INFINITE_ROW_DRAG_HINT =
  '[oas-table] infinite 模式下 row-draggable 不生效（行顺序语义由服务端游标持有，本地重排无法回写）：请关闭 row-draggable'

/** infinite 能力闸门：merge 列 / span-method 跳过的告警文案（实例级去重一次；与 server 同口径） */
const INFINITE_SPAN_HINT =
  '[oas-table] infinite 模式下 merge 列 / span-method 不生效（已装载缓冲跨界合并语义不确定，与 server 行模型同口径跳过本地合并）'

/** infinite：非生效形态调用 appendRows 的可诊断提示（实例级去重一次；静默 no-op 不阻断） */
const INFINITE_APPEND_INACTIVE_HINT =
  '[oas-table] appendRows 仅在 infinite 模式生效（当前未开启或与 pagination/windowed 互斥未生效）：本次调用已忽略'

/** infinite：appendRows 携带晚到 requestId（与当前在途序号不符）被静默丢弃的可诊断提示（实例级去重一次） */
const INFINITE_LATE_APPEND_HINT =
  '[oas-table] appendRows 的 requestId 与当前在途请求序号不符，已按晚到旧响应静默丢弃（请核对 oas-rows-request detail.requestId 后回传同一序号）'

/** infinite：appendRows 同 requestId 重复回填被幂等忽略的可诊断提示（实例级去重一次） */
const INFINITE_DUPLICATE_APPEND_HINT =
  '[oas-table] appendRows 的 requestId 已消费过，重复回填按幂等静默丢弃（每个 requestId 只应回填一次；确需重试请走 refreshRows 触发新请求）'

/** infinite：max-loaded-rows 非法（非正整数）的一次性可诊断提示文案（按无上界处理，现状行为） */
const MAX_LOADED_ROWS_INVALID_HINT =
  '[oas-table] max-loaded-rows 须为正整数（已装载缓冲的行数上界），当前值无法解析——已忽略（缓冲无上界，缺省行为）'

/** server / infinite 能力闸门：summary-values 非法（非 JSON 对象）的一次性可诊断提示文案 */
const SUMMARY_VALUES_INVALID_HINT =
  '[oas-table] summary-values 须为 JSON 对象（列 key → 合计值，数值/字符串），当前值无法解析——已按未提供处理：server / infinite 形态下 summary-scope="all" 仍禁用（页内合计可用 summary-scope="page"，或提供合法 summary-values 渲染宿主全量合计）'

/** server 行模型失败条图标（原创内联 SVG：感叹圆环，danger 语义随 currentColor 着色） */
const ROWS_ERROR_ICON =
  '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false"><circle cx="8" cy="8" r="6.2" stroke="currentColor" stroke-width="1.4"/><path d="M8 4.8v3.6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="8" cy="11.2" r="0.9" fill="currentColor"/></svg>'

/** 编译期一致性：emit 用的字面量 `'window-request'`（拼 `oas-` 前缀）须与共享契约常量一致 */
const _ROW_WINDOW_EVENT_CHECK: typeof ROW_WINDOW_EVENT = 'oas-window-request'
void _ROW_WINDOW_EVENT_CHECK

/** 合计类型：求和 / 平均 / 计数 */
export type SummaryType = 'sum' | 'avg' | 'count'

export interface SummaryConfig {
  key: string
  type: SummaryType
  /** 合计行首列展示的标签（不配置时用默认文案） */
  label?: string
}

interface ColumnOffset {
  fixed: 'left' | 'right'
  left?: number
  right?: number
}

const CHECK_CELL_WIDTH = 40
const EXPAND_CELL_WIDTH = 40
/** 主动滚动写入的守卫帧数：滚动帧清空/重建后的浏览器内部位移（焦点 reveal、滚动锚定、
    内容收缩钳制）在 1~2 帧内到达，3 帧后交还给正常滚动处理 */
const SCROLL_INTENT_FRAMES = 3
/** 行拖拽手柄列宽度（px；固定列 sticky 偏移的占位，与手写 CSS 宽度同步） */
const DRAG_CELL_WIDTH = 40
const FILTER_ICON =
  '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h12M4.5 6.5h7M6.5 10h3"/></svg>'

/** 导出按钮图标（内置 download 通路，保持组件 chrome 图标单一来源） */
const EXPORT_ICON = `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${downloadPath}</svg>`

/** 行拖拽手柄图标（原创内联 SVG：2×3 圆点抓握纹，组件专属语义美术） */
const DRAG_HANDLE_ICON =
  '<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><g fill="currentColor"><circle cx="6" cy="4" r="1.2"/><circle cx="10" cy="4" r="1.2"/><circle cx="6" cy="8" r="1.2"/><circle cx="10" cy="8" r="1.2"/><circle cx="6" cy="12" r="1.2"/><circle cx="10" cy="12" r="1.2"/></g></svg>'

/** 行重排上移/下移按钮图标（原创内联 SVG，与列重排钮同风格） */
const ROW_MOVE_UP_ICON =
  '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M4 10 L8 5.5 L12 10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'
const ROW_MOVE_DOWN_ICON =
  '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M4 6 L8 10.5 L12 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'

/**
 * 新文案 key 的临时兜底（本批不改 i18n 包）：`t()` 未注册该 key 时回落英文。
 * i18n 注册对应 key（table.exportCsv / table.exportExcel / table.rowDragHandle）后自动走翻译，
 * 兜底分支即失效——不引入第二套文案体系。
 */
function tableText(
  host: { translateText(key: string, params?: Record<string, string | number>): string },
  key: string,
  fallback: string,
): string {
  const v = host.translateText(key)
  return !v || v === key ? fallback : v
}

/**
 * 插件宿主 API（`.plugins` 实例注入的唯一能力面）：全部薄委托到组件既有公开/受控通道，
 * **不暴露宿主元素与 shadow root**——插件无法绕开公开契约直接读写内部 DOM。
 *
 * 仲裁契约：
 * - 事件以 `defaultPrevented` 为准：`emit` 返回 false 即被否决，插件不得复活该事件；
 * - 官方能力 > 插件：插件名与能力名同名会被拒绝 setup；插件对渲染的影响只发生在
 *   `columns[].render`（内容阶段），能力装饰链（edit=10 / format=20 / range=30）在其后执行，
 *   插件不能覆盖或移除能力装饰。
 */
export interface TablePluginHostApi {
  /** 订阅组件事件（同 addEventListener 语义），返回退订函数 */
  on(
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: AddEventListenerOptions | boolean,
  ): () => void
  /** 退订（等价于调用 on 返回的退订函数） */
  off(type: string, listener: EventListenerOrEventListenerObject, options?: EventListenerOptions | boolean): void
  /** 以组件通道派发 `oas-${name}`（bubbles + composed）；返回 false 表示被 preventDefault */
  emit(name: string, detail?: unknown, options?: { cancelable?: boolean }): boolean
  /** 公开 props 读写：写走组件既有通道（property 赋值 / attribute 反射），行为与宿主直接写一致 */
  props: TablePluginProps
  /** 请求一次全量重渲染（插件改了自有状态后调用；写 props 本身已触发渲染，无需重复调） */
  requestUpdate(): void
  /** 行键（按当前 `row-key` 口径） */
  rowKey(row: Record<string, unknown>): string
  /** 按行键取行（windowed / infinite 只含已装载切片） */
  rowByKey(key: string): Record<string, unknown> | undefined
  /** 滚动到指定行（virtual / windowed 生效，其余形态返回 false） */
  scrollToRow(key: string): boolean
  /** 展示集只读快照（行键 → 绝对数据行号 / 扁平序） */
  getDisplaySnapshot(): TableDisplaySnapshot | null
  /** 翻译内置文案（就近 config-provider / locale） */
  translateText(key: string, params?: Record<string, string | number>): string
  /** 写官方能力选项（如 format / range 规则；能力未 import 时静默无效） */
  setCapabilityOptions(name: string, options: unknown): void
  /** 注册插件清理回调（插件被移除 / 表格断开时逆序执行；可在异步回调里调用） */
  onCleanup(fn: () => void): void
}

/**
 * `.plugins` 暴露的公开 props：组件已文档化的宿主可写旋钮（property 通道 + attribute 反射状态）。
 * 能力专属通道（structuralRenderers / capabilityOptions）不在其中——能力 > 插件，
 * 官方能力经 `setCapabilityOptions` 配置。
 */
export interface TablePluginProps {
  data: Array<Record<string, unknown>> | string
  columns: TableColumn[] | string
  columnKeys: string[] | string
  rowClass: TableRowClass | null
  rowExpandable: TableRowExpandable | null
  spanMethod: TableSpanMethod | null
  /** `sort-key` attribute（当前受控排序键） */
  sortKey: string
  /** `sort-order` attribute（asc / desc / 空） */
  sortOrder: string
  /** `multi-sort` attribute（JSON 数组字符串） */
  multiSort: string
  /** `filter-values` attribute（JSON 对象字符串） */
  filterValues: string
}

/** table 插件（`.plugins` 实例注入；property 通道，无 attribute 映射） */
export interface TablePlugin {
  /** 唯一名；与官方能力名（auto-height / edit / format / range / structural-render）同名即拒绝 setup */
  name: string
  /** 挂载时调用；可返回清理函数。setup 抛错 = 该插件隔离失效（不重试），其余插件继续 */
  setup(api: TablePluginHostApi): void | (() => void)
}

/**
 * `oas-cell-context` detail：单元格上下文菜单请求（组合制——table 只派发事件，菜单由宿主用
 * `oas-contextmenu` + `oas-menu` 组合渲染；不内置菜单项）。
 *
 * 触发面：表体右键（鼠标）与 Shift+F10 / ContextMenu 键（键盘，焦点须在网格单元格上）。
 * 鼠标触发时 table **不调用 preventDefault**：未挂宿主菜单时浏览器原生右键菜单照常保留；
 * 键盘触发时宿主在事件上 `preventDefault()` 即抑制浏览器原生菜单（避免双菜单）。
 */
export interface TableCellContextDetail {
  /** 行键（`row-key` 口径）；占位行 = null */
  rowKey: string | null
  /** 绝对数据行号（与 `oas-cell-click` 的 rowIndex 同口径）；占位行 = null */
  rowIndex: number | null
  /** 可见列序号（`effectiveColumns()` 口径）；占位行 / 无列 = null */
  columnIndex: number | null
  /** 列 key；占位行 / 无列 = null */
  columnId: string | null
  /** 触发所在单元格（占位行为覆盖该行的 spacer 格；键盘触发为焦点单元格） */
  cell: HTMLElement | null
  /** 原始行数据对象；占位行 = null */
  row: Record<string, unknown> | null
  /** 单元格矩形（viewport 坐标，可直接喂给 contextmenu 定位） */
  anchor: { x: number; y: number; width: number; height: number }
  /** 指针坐标（仅鼠标触发；键盘触发 = null） */
  pointer: { x: number; y: number } | null
  /** windowed 未装载切片 / 虚拟滚动窗口外留白：该位置没有渲染中的行（row = null） */
  placeholder: boolean
}

/** 与官方能力同名的插件名保留集合（能力 > 插件：同名拒绝 setup） */
const RESERVED_PLUGIN_NAMES = new Set(['auto-height', 'edit', 'format', 'range', 'structural-render'])
/** 插件生命周期记录：已 setup 的插件各一条（顺序 = setup 顺序，cleanup 逆序执行） */
interface PluginRecord {
  name: string
  /** setup 返回的清理函数 */
  cleanup: (() => void) | null
  /** 插件经 api.onCleanup 注册的回调（LIFO） */
  cleanups: Array<() => void>
  /** setup 抛错后置位：保留记录占位，不自动重试 */
  failed: boolean
}

export class OASTableBase extends OASElement {
  static override get observedAttributes(): string[] {
    return [
      'columns',
      'data',
      'sort-key',
      'sort-order',
      'multi-sort',
      'row-key',
      'checkable',
      'selected',
      'empty-text',
      'loading',
      'height',
      'row-height',
      'row-auto-height',
      'stripe',
      'bordered',
      'expanded',
      'summary',
      'editable',
      'edit-controlled',
      'sticky-rows',
      'size',
      'column-keys',
      'pagination',
      'page-size',
      'current',
      // 外部数据分页总行数（服务端分页）：与 pagination/current/page-size 配合，见 externalTotal()。
      // windowed 模式下语义为「全量行数」（行窗口计算与分页器都按它推导），见 window-data.ts 契约
      'total',
      // 服务端行窗口模式开关（配合 total / window-start）：data 只承载已装载切片，
      // 可视窗口请求经 oas-window-request 与宿主交换，见 window-data.ts 契约
      'windowed',
      // windowed：data[0] 在全量中的绝对行下标
      'window-start',
      // server 行模型（配合 total 外部分页形态）：本地过滤/排序整体跳过（服务端已按当前
      // 排序/过滤条件返回当前页切片），翻页/排序/过滤经 oas-rows-request 与宿主交换。
      // 生效前提见 serverOn()；与 windowed 同开时 windowed 优先（互斥告警一次）
      'row-model',
      // 无限滚动 + cursor 分页（服务端取数形态，与 row-model 取值正交）：滚动触底经
      // oas-rows-request（reason='load-more'，detail.cursor 回传游标）向宿主要下一块，
      // 宿主经 appendRows 回填（空数组 = 到底信号）。与 pagination 同开 pagination 优先、
      // 与 windowed 同开 windowed 优先（均互斥告警一次）；total 可选（未知总数场景
      // totalKnown=false，到底以宿主空块信号为准）。生效判定与能力闸门见 infiniteOn() / rowsGatedOn()
      'infinite',
      // infinite 缓冲上界（可选）：合法正整数 N = 已装载缓冲的行数上界——追加超界时
      // 淘汰最旧行（保留最近 N 行），滚动锚定相应回拉；缺省/非法 = 无上界（现状行为，
      // 非法值一次性 devWarn）。detail.start/hasMore 用累计装载数（淘汰不影响游标链与到底判定）
      'max-loaded-rows',
      // 可选视觉协议（须同时有效才启用）：visual-total=全量视觉行数（数据行 + 行内嵌展开内容行，
      // ≥ 数据 total）；visual-start=当前 data[0] 的视觉行号。生效后渲染 flow 从 visual-start×行高起、
      // 渲染 count=visual-total，展开由宿主完全控制（本地 toggle 只发 oas-expand）
      'visual-total',
      'visual-start',
      'filter-values',
      'summary-scope',
      // server / infinite 形态的全表合计值（JSON 对象：列 key → 宿主计算好的合计值）——
      // summary-scope="all" 在场且本属性提供合法对象时，合计行按宿主值渲染（不再禁用）；
      // 未提供/非法时行为 = 现状（scope=all 禁用 + devWarn 一次）。client 形态忽略本属性
      'summary-values',
      'show-header',
      'table-layout',
      'hover',
      'indent-size',
      'max-height',
      'exportable',
      'export-format',
      'export-file-name',
      'grid-navigation',
      'row-draggable',
      // 横向虚拟滚动（列窗口）：建议全列显式 width；多级表头 / span-method / 非两端固定列布局不兼容（告警降级）
      'column-virtual',
      // 分组视图：按字段值分节渲染（分节头参与行虚拟滚动；与 merge 列 / span-method 互斥——告警降级）
      'group-by',
      // 表头对齐：follow（跟随列，默认）/ left / center / right / default（浏览器默认）；列级 headerAlign 优先
      'header-align',
      // 单元格溢出提示：纯文本格溢出时 hover 显示全文（表格级单例浮层；"false" 关闭）
      'cell-tooltip',
      // 拖拽填充柄开关（区域选择激活区右下角的菱形角标；"false" 关闭——渲染与拖拽均停用）。
      // 读取与消费在 range 能力（data/table/range，未 import 该能力时本属性无任何效果）
      'fill-handle',
      // 宿主 aria-label：命名内部 table（caption 通道独立提供——见 caption.ts/syncHostAriaLabel）
      'aria-label',
      // 表题：字符串属性（slot name="caption" 优先，属性作文本兜底）——程序化表题通道（WCAG 1.3.1）
      'caption',
      // 分批渲染（时间切片）：合法正整数 N 时每帧最多渲染 N 行——首帧前 N 行同步落位，
      // 其余行经 rAF 逐帧追加直至完整。缺省/0/非法 = 现有全量同步渲染（零行为漂移）；
      // 虚拟滚动（height）下不适用（虚拟即窗口渲染）——同开告警一次并忽略
      'render-chunk',
      // 过滤面板/单元格浮层挂载：portal（缺省 on，off 回退原位）
      'portal',
      // type 列数值格式化的生效 locale（自身 > provider > 全局，非法标签安全回落；详见 shared/element-locale）
      'locale',
      // date 列时区（IANA 名）：缺省 = 本地时区零破坏；显式设置跨时区确定（SSR 水合一致）；非法回退 + devWarn 一次
      'timezone',
      'dir', // 全局约定属性（不进 API 表）：运行时切方向即时重判定（data-rtl 镜像展开钮）
    ]
  }

  private _columns: TableColumn[] = []
  /** 列定义经 property 赋值且含函数（render/editors）时置真——跳过 attribute 重解析（序列化会丢函数） */
  private _columnsFromProperty = false
  /** column-keys：受控显示列集合（按此顺序渲染；空=全部列）。显隐与顺序由宿主控制（列设置面板/持久化宿主负责） */
  private _columnKeys: string[] = []
  /** 子元素声明式通道观察器（light DOM 的 <oas-table-column> 增删/属性变化 → 重解析列） */
  private childColumnsObserver: MutationObserver | null = null
  private _data: Array<Record<string, unknown>> = []
  private scrollRaf = 0
  /** 程序写入引发的 scroll 回波吞位：布防「写入代次」（-1 = 未布防）。
      旧布尔守卫（ignoreNextScroll）只认「下一个 scroll 事件」、不分来源——帧尾恢复布防后若
      回波尚未触发就来了单发主动写入（如 Ctrl+Home 越界导航的 writeScrollPosition），主动写入
      引发的唯一 scroll 事件被陈旧守卫吞掉：handleScroll 首行 return、tbody 永不重建、键盘导航
      的 pendingFocus 永不落地（连续滚动流因事件多次触发能自愈，单发程序滚动死锁——真实浏览器
      插桩定案）。改为按写入代次吞：只吞「布防代次 === 当前写入代次」的下一个事件；主动写入
      （writeScrollPosition）显式清布防并 bump 代次，陈旧守卫双重失效。
      「吞自身写入回波」的钳制自愈语义（帧尾恢复/意图守卫写回引发的弹回顶）保留不变。 */
  private swallowScrollSeq = -1
  /** 主动滚动写入代次：键盘导航 / 程序化滚动 / 帧尾恢复每写一次 +1。帧尾恢复只在代次未变时
      回写（同帧「先滚动、后按 Ctrl+End」时，更新的写入优先于帧首保存的旧值） */
  private scrollWriteSeq = 0
  /** 真实滚动意图代次（滚轮 / 触摸拖动 / 滚动条拖动 / 键盘滚动每发生一次 +1）：分批渲染的末帧
      滚动位恢复据此让位——用户在分批期间真的滚动过的位置优先，旧值不回写（writeScrollPosition
      代次只覆盖程序化写入，覆盖不到原生滚动；普通按压/点击不改变滚动位，不计入——见
      noteUserScrollGesture / noteScrollbarDrag） */
  private userScrollSeq = 0
  /** 主动写入的滚动意图位（位置 + 代次 + 剩余守卫帧）：见 guardScrollIntent */
  private scrollIntent: { top: number; left: number; seq: number; frames: number } | null = null
  /** 意图守卫的帧推进句柄 */
  private scrollIntentRaf = 0
  /** 最近一次渲染保存的（清空/重建前的）滚动位与当时的写入代次——「落回旧位置」判定基准 */
  private savedScroll: { top: number; left: number; seq: number } | null = null
  private wrap: HTMLElement | null = null
  /** column-virtual：非固定列（middle 段）的列宽前缀缓存（复用 virtual-list 的 HeightCache，横向换轴复用） */
  private colWidthCache: HeightCache | null = null
  /** 列宽缓存归属的内容签名（key+width 序列；segments 每 update 新引用但内容常不变——
      按签名失效避免滚动帧 update 时反复重建，列宽定义变化（setColumnWidth）仍即时生效） */
  private colWidthCacheFor = ''
  /** column-virtual：当前列窗口（middle 段内的 [start, end)） */
  private colWin: { start: number; end: number } = { start: 0, end: 0 }
  /** column-virtual：容器尺寸观察（视口宽变化 → 可见列数变化 → 重算列窗口） */
  private colResizeObs: ResizeObserver | null = null
  private colResizeRaf = 0
  /** column-virtual：叶子列三段分组缓存（update 时刷新；null = 未启用/已降级） */
  private _colSegments: {
    left: TableColumn[]
    middle: TableColumn[]
    right: TableColumn[]
  } | null = null
  /** column-virtual：列窗口变化的告警去重（多级表头 / spanMethod / 固定列布局不符） */
  private colVirtualWarned = new Set<string>()
  /** 是否可展开行（任一数据行存在非空 expand 字段） */
  private _expandable = false
  /** 行内编辑能力 controller（经能力注册表注入；无则编辑相关渲染挂接跳过 + dev 告警） */
  private editCap: TableEditCapability | null = null
  /** 动态行高几何提供者（'auto-height' 能力注入；row-auto-height 属性在场且非 windowed 时消费） */
  private autoHeightCap: TableAutoHeightCapability | null = null
  /** 上次渲染态的锚点缓存（身份+行内偏移 + 捕获时的 scrollTop/写入序）：
      测量在两次渲染之间就已改动前缀和，同步时必须用「测量前几何」捕获的锚点——
      渲染时顺手缓存，scrollTop/写入序未变则直接复用（见 requestAutoHeightSync） */
  private autoAnchor: { anchor: RowAnchor; scrollTop: number; seq: number } | null = null
  /** 动态行高最近渲染窗口大小（gridPageStep 的「一页」口径；渲染时刷新） */
  private autoLastWindow = 0
  /** 动态行高展示结构签名（排序/过滤/翻页/数据替换/模式切换检测——行数不变时 HeightCache
      不会自清，旧实测高按旧下标驻留会错高；签名变化显式 invalidate） */
  private autoHeightSig = ''
  /** 测量同步触发的 update 标记：此时焦点回锚禁用 scrollIntoView（防每帧测量把视口/页面拉回焦点格） */
  private autoSyncUpdate = false
  /** 测量同步的补偿目标位：渲染前不可达时由 update 以它作为窗口锚（渲染后由帧尾恢复写入） */
  private autoSyncTarget: number | null = null
  /** 渲染期虚拟视口快照：清空 tbody 会让滚动容器瞬时塌缩（只剩表头高），渲染中读 clientHeight
      会算出过小的行窗口（只渲染 buffer 行、下方整片留白）——每轮在清空**之前**捕获 */
  private renderViewportSnap = 0
  /** structural-render 能力控制器（注册型 L3；未 import 时恒 null，渲染挂接点判空跳过零开销） */
  private structuralCap: TableStructuralRenderers | null = null
  /** 结构槽异常守卫的去重台账：同槽同错只 devWarn 一次（key = slot + 错误文本） */
  private warnedStructuralErrors = new Set<string>()
  /** 按 decorateOrder 排序的单元格装饰链（edit / format / range 等能力） */
  private cellDecorators: TableCellDecorator[] = []
  /** 通用能力选项（Pro 能力通过 setCapabilityOptions 注入规则/配置，触发重渲染） */
  private capabilityOptions = new Map<string, unknown>()
  /** `.plugins` 实例注入（property 通道；插件对象含函数，不可 JSON 化，故无 attribute 映射） */
  private _plugins: TablePlugin[] = []
  /** 已 setup 插件记录（顺序 = setup 顺序；cleanup 逆序） */
  private pluginRecords: PluginRecord[] = []
  /** 已渲染数据行 → 原始行对象（oas-cell-context 取 row 用；随 DOM 回收，不常驻数据副本） */
  private rowByTr = new WeakMap<HTMLTableRowElement, Record<string, unknown>>()
  /** 插件相关 devWarn 去重（setup / cleanup / 重名 / 同名能力 / 非法项） */
  private pluginWarned = new Set<string>()
  /** 已注入能力名（attachCapabilities 幂等去重） */
  private attachedCaps = new Set<string>()
  /** 能力晚加入订阅的退订函数（connected 期订阅、disconnected 退订防泄漏） */
  private unsubCaps: (() => void) | undefined = undefined
  /** 合计缓存：scope=all 时全量 flat 的缓存（data/筛选/排序未变时复用，避免选中/翻页等非数据变化的重渲染重复全量 walk+sort） */
  private summaryFlatCache: { key: string; flat: FlatRow[] } | null = null
  /** 扁平化缓存：flat 输入签名（data/sort/filter/group/expanded/分页切片/列类型轮廓）→ 结果。
      仅选择变化时复用，免 O(总量) 的 walk+sort 重跑（增量渲染优化的核心缓存） */
  private flatCache: { key: string; flat: FlatRow[] } | null = null
  /** 展示集缓存：visibleFlat 结果 + 数据行序前缀 + 数据行数，按 flatCacheSignature
      同键缓存——虚拟滚动帧只做窗口切片，不再每帧重跑 O(总量) 的过滤切片 / 可见性过滤 /
      序号扫描（update 全量渲染与滚动帧共用同一缓存与键） */
  private visibleCache: {
    key: string
    display: FlatRow[]
    ordinals: number[]
    logicalRows: number
    /** range 首次请求时惰性构建；默认 table 不为 Pro 能力额外分配索引 */
    metadata?: TableDisplaySnapshot
  } | null = null
  /** 汇总值缓存：scope + flat 来源键 + 配置签名 → computeSummary 结果。
      数据/筛选/分组未变、仅选择变化时不重算（选择不参与 sum/avg/count 聚合） */
  private summaryValuesCache: { key: string; values: Map<string, string> } | null = null
  /** 上一次渲染（全量或局部补丁）落定的渲染签名与 selected 快照：update 的快路径判定依据
      （签名一致 = 渲染输入零变化；仅 selection 不同 = 走选择局部补丁，不重建整表） */
  private renderState: { sig: string; selection: string } | null = null
  /** 非属性通道变更（property 赋值 / 内部状态 / 窗口重算）→ 下一轮 update 强制全量渲染 */
  private forceFullRender = false
  /** data 属性脏标记：attributeChangedCallback 在属性边界判定值变更时置位（renderSignature
      已排除 data——十万行场景 data 属性值达 24.3M 码元（堆驻留 ≈48.6 MB）级，进签名会让每次 update 付出全量
      读取+拼接+比较）。粘性置位：只在 update 全量渲染出口清除——待渲染变更未落定前
      同值重写不清除（宁可多渲，不可漏渲）。 */
  private dataDirty = false
  /** 上次 data 属性值常驻引用：属性边界脏判定的比较基准。JS 字符串 === 语义：
      同引用 O(1) 短路；不同引用做原生内容比较——内容不等时首异字符即止，同内容
      不同引用（宿主每次 JSON.stringify 重灌）是 O(n) 全量比较（24.3M 码元约 1-3ms，
      仍远低于旧全量重渲），同样判等不误报脏。 */
  private dataAttrRef: string | null = null
  /** 非属性通道版本号：columns/rowClass/rowExpandable/spanMethod 等 property 赋值与
      collapsedGroups 等内部状态变化时递增（进渲染签名，保证补丁路径不吞这些变更） */
  private propChannelVersion = 0
  /** 列过滤弹层：当前打开的面板元素与其列 key（同一时刻至多一个） */
  private filterPanel: HTMLElement | null = null
  private filterPanelKey: string | null = null
  /** 过滤面板 portal 会话（默认 on；`portal="off"` 回退原位） */
  private filterSession: OverlayPortalSession | null = null
  /** 行 class 钩子（property 函数通道；不进 observedAttributes——函数不可序列化，SSR 快照安全，文档注明） */
  private _rowClass: TableRowClass | null = null
  /** 行展开谓词（property 函数通道；不进 observedAttributes，同 rowClass 理由） */
  private _rowExpandable: TableRowExpandable | null = null
  /** 受控合并函数（property 函数通道；虚拟滚动下忽略） */
  private _spanMethod: TableSpanMethod | null = null
  /** span-method 本轮渲染的占用表：「数据行序:列序」→ 被更早的显式 span 覆盖（本格不渲染 td） */
  private _spanCovered = new Set<string>()
  /** 导出数据行（当前可见数据集：过滤 + 排序 + 分页切片后的数据行对象，按展示顺序）。
      虚拟滚动取完整展示集合（窗口只是视口，不是数据集边界） */
  private _exportRows: Array<Record<string, unknown>> = []
  /** 网格导航：最近聚焦的单元格坐标（Tab 进容器后方向键从该处继续；无则从首格进入） */
  private gridPos: { row: number; col: number } | null = null
  /** windowed 切片重渲染的焦点回锚：聚焦行的**绝对行键**（row-key 值，缺失回落绝对
      行号）与矩阵列号。update / 滚动帧清空 tbody 会连带拆掉聚焦单元格，宿主回填切片后
      焦点曾静默丢失；重渲染后按锚找回同一逻辑行（行不在新窗口内则放弃，不回退切片首行） */
  private focusAnchor: { key: string; absRow: number; col: number } | null = null
  /** 行拖拽：拖拽源行 key（不依赖 dataTransfer——部分环境 DragEvent 不带 dataTransfer） */
  private dragRowKey = ''
  /** 行拖拽：最近一次 dragover 计算的落点（目标行 key + 插前/插后） */
  private dragDrop: { key: string; pos: 'before' | 'after' } | null = null
  /** 分组视图：已折叠组的键集合（内部语义；数据/属性变化时保留已折叠组） */
  private collapsedGroups = new Set<string>()
  /** 当前生效的 group-by 属性值（变化时清空折叠残留） */
  private _groupByAttrCache = ''
  /** 分组视图互斥告警去重（group-by × merge 列 / span-method） */
  private groupWarned = new Set<string>()
  /** 单元格溢出提示浮层（表格级单例；shadow 重建后经 isConnected 检查惰性重建） */
  private cellTooltipEl: HTMLElement | null = null
  /** 单元格浮层 portal 会话（默认 on；`portal="off"` 回退原位） */
  private cellTooltipSession: OverlayPortalSession | null = null

  /** windowed 模式解析缓存（parse 时刷新）：windowed/total/windowStart/loaded 区间 */
  private _winMode: ReturnType<typeof readWindowedMode> = readWindowedMode(false, 0, 0, 0)
  /** windowed × 树形懒装载：切片行带 hasChildren 元数据即生效（parse 期判定；展开由宿主控制） */
  private _winTree = false
  /** windowed：最近一次派发的期望区间（同 need 去重；被覆盖后重置允许再派；含视觉字段时一并比较） */
  private winReq: { start: number; end: number; visualStart?: number; visualEnd?: number } | null = null
  /** windowed：首帧 init 请求是否已派发（之后 data/total/window-start 变更走 data 原因） */
  private winInitDone = false
  /** windowed 跨全量本地操作告警去重（实例级，同 group-by/column-virtual 的 warnOnce 先例） */
  private winOpsWarned = false
  /** windowed × merge/span-method 禁用告警去重（实例级一次） */
  private winSpanWarned = false
  /** 本地虚拟 × merge/span-method 禁用告警去重（实例级一次；对齐 windowed 先例补的旧账） */
  private virtualSpanWarned = false
  /** row-auto-height 能力未注册告警去重（实例级一次） */
  private autoHeightCapWarned = false
  /** windowed 切片越界（window-start + data.length > total）告警去重（实例级一次） */
  private winSliceWarned = false
  /** 可选视觉协议解析结果（parse 时刷新；null = 未生效，回落当前数据窗口模型）：
      视觉总量用于渲染 count/contentH；start 为当前切片 data[0] 的视觉行号（flow 基准） */
  private _visualProto: { total: number; start: number } | null = null
  /** 视觉协议配置无效/不完整告警去重（实例级一次） */
  private visualProtoWarned = false
  /** 视觉协议窗口越界告警去重（实例级一次） */
  private visualOverflowWarned = false
  /** 视觉协议下本地展开接管为宿主通道的告警去重（实例级一次） */
  private visualExpandWarned = false
  /** attribute/JSON 列声明误传 sorter 函数名字符串的告警去重（实例级一次） */
  private attrSorterStringWarned = false
  /** 子元素通道 <oas-table-column sorter> attribute 误用的告警去重（实例级一次） */
  private childSorterAttrWarned = false
  /** windowed 树形懒装载「展开由宿主控制」告警去重 */
  private winTreeExpandWarned = false
  /** windowed × print「仅输出已装载切片」守卫告警去重（实例级一次） */
  private windowedPrintWarned = false
  /** server 行模型前提不满足（缺 total）告警去重（实例级一次） */
  private serverPremiseWarned = false
  /** server 行模型 × windowed 同开互斥告警去重（实例级一次） */
  private serverWindowedWarned = false
  /** server 行模型能力闸门告警去重（导出/打印/合计/分组/行拖拽/merge-span，各实例级一次） */
  private serverExportWarned = false
  private serverPrintWarned = false
  private serverSummaryWarned = false
  /** summary-values 非法 JSON 的一次性可诊断提示 flag（实例级去重） */
  private summaryValuesInvalidWarned = false
  /** server 分组协议：无效组行（groupKey 校验失败）剔除降级的告警去重（实例级一次） */
  private serverGroupInvalidWarned = false
  private serverRowDragWarned = false

  /** 晚到旧失败（requestId 不匹配）的一次性可诊断提示 flag（实例级去重） */
  private serverLateFailureWarned = false
  private serverSpanWarned = false
  /** server 行模型：请求序号计数器（单调递增；事件 requestId 与 reportRowsError 校验共用） */
  private rowsRequestId = 0
  /** server 行模型：最近一次派发的请求状态（同值去重键 + 原因推导基准；null = 尚未派发过） */
  private lastRowsRequestState: RowsRequestState | null = null
  /** server 行模型：请求在途（内建 loading 视觉；宿主写 data/total 或 reportRowsError 生效时清除） */
  private serverLoading = false
  /** server 行模型：失败条可见（reportRowsError 生效时置位；成功回填清除） */
  private serverError = false
  /**
   * server 行模型：已上报过失败的请求序号（仅失败上报登记；成功回填不占用序号——
   * 回填后同号首错仍生效，「超时兜底回填 + 迟到失败」须可感知可重试）。
   * 同序号重复 reportRowsError 按幂等静默丢弃。-1 = 尚无任何登记。
   * rowsRequestId 单调递增永不复位——本登记依赖该不变量保证陈旧登记不与新请求撞号。
   */
  private reportedRowsRequestId = -1
  /** 同序号重复失败上报的一次性可诊断提示 flag（实例级去重） */
  private serverDuplicateFailureWarned = false
  // ==================== infinite（无限滚动 + cursor 分页）状态 ====================
  /** 已装载行缓冲（渲染数据源）：data 属性写 = 替换（重置缓冲）；appendRows = 追加 */
  private infiniteRows: Array<Record<string, unknown>> = []
  /** 累计装载行数：自上次重置起宿主经 appendRows/data 替换交付的总行数——淘汰只缩缓冲
   *  不减计数：detail.start（游标链定位）与 hasMore 判定（装满 total）以累计口径参与，淘汰不影响 */
  private infiniteLoadedCount = 0
  /** 组件内记录的游标：appendRows(options.cursor) 原样记录，load-more 请求 detail.cursor 回传（undefined = 尚无游标） */
  private infiniteCursor: string | undefined = undefined
  /** 宿主「到底」信号：appendRows 回传空数组（rows.length === 0）置位，重置装载（排序/过滤/refresh/data 替换）清位 */
  private infiniteHostEnded = false
  /** data 属性写（替换语义）待同步标志：渲染路径把 _data 同步进缓冲（ACC 时点 _data 可能尚未解析完） */
  private infiniteBufferStale = true
  /** 已消费的请求序号（appendRows 携带 requestId 的幂等登记；-1 = 尚无登记） */
  private consumedInfiniteRequestId = -1
  /** 触底检测的 rAF 句柄（滚动高频事件的节流；与 scrollRaf 渲染帧独立） */
  private infiniteLoadMoreRaf = 0
  /** render-chunk 分批渲染的 rAF 句柄（0 = 无在途分批帧） */
  private renderChunkRaf = 0
  /** 分批渲染首帧标记（每轮分批开始时重置）：首帧 sticky 语义必须落位（scrollPadding 首写） */
  private renderChunkStarted = false
  /**
   * 分批渲染的滚动位恢复目标（{ top, left, seq, userSeq }）：分批期间内容不足，实时 scrollTop
   * 会被钳到可达上界——连续渲染（排序写 sort-key / sort-order 两轮、以及宿主在批次间
   * 再写属性）若从实时值重新起读会丢掉用户原位置。首轮记录目标，后续渲染在「期间无更新的主动
   * 写入 / 无用户手势滚动」时继承，末帧落位后清空（不残留给后续无关渲染）。
   */
  private chunkScrollTarget: { top: number; left: number; seq: number; userSeq: number } | null = null
  /** 分批渲染代次：新一轮全量渲染 / 断连时 +1——陈旧 rAF 帧比对代次自我作废（rAF 句柄取消之外的双保险） */
  private renderChunkGen = 0
  /** render-chunk × 虚拟滚动（height）同开的一次性告警 flag（虚拟即窗口渲染，分批不适用——忽略并告警） */
  private renderChunkVirtualWarned = false
  /** infinite × pagination 互斥告警去重（实例级一次） */
  private infinitePaginationWarned = false
  /** infinite × windowed 互斥告警去重（实例级一次） */
  private infiniteWindowedWarned = false
  /** infinite 能力闸门告警去重（导出/打印/合计/分组/行拖拽/merge-span，各实例级一次） */
  private infiniteExportWarned = false
  private infinitePrintWarned = false
  private infiniteSummaryWarned = false
  private infiniteGroupWarned = false
  private infiniteRowDragWarned = false
  private infiniteSpanWarned = false
  /** span-method × 树形懒加载占位行不兼容的 devWarn 去重（复审 Important-2） */
  private lazySpanWarned = false
  /** infinite 非生效形态 appendRows / 晚到 / 重复回填的一次性可诊断提示 flag（实例级去重） */
  private infiniteAppendInactiveWarned = false
  private infiniteLateAppendWarned = false
  private infiniteDuplicateAppendWarned = false
  /** max-loaded-rows 非法值的一次性可诊断提示 flag（实例级去重） */
  private maxBufferRowsWarned = false
  /** 打印媒体查询（connectedCallback 捕获；null = 环境不支持 / 已断开） */
  private printMql: MediaQueryList | null = null
  /** 当前是否处于 print 媒体（打印/打印预览）：窗口外行不在 DOM、CSS 无法唤回，此态下行/列窗口恒全量 */
  private printModeOn(): boolean {
    return this.printMql?.matches ?? false
  }
  /** print 媒体切换 → 重渲染（进入：全量；退出：恢复窗口渲染） */
  private readonly onPrintMediaChange = (): void => {
    this.markRenderDirty()
    this.runUpdateAndNotify()
  }
  /** 当前展示集的数据行总数（aria-rowcount 口径；windowed 走 total 全量）。render 时刷新 */
  private _logicalRowCount = 0

  /**
   * 能力注入：构造时快照已注册能力 + connected 期订阅晚加入（注册可能晚于元素构造——
   * 入口求值顺序、打包器重排、按需「先组件后能力」、动态 import 等场景）。
   * 未 import 的能力不注入（其渲染挂接点由 editCap 判空跳过）。
   */
  constructor() {
    super()
    this.attachCapabilities()
  }

  override connectedCallback(): void {
    // 订阅晚加入 + catch-up 需在 super 首渲染前完成：表格行内的编辑装饰（editable-cell）
    // 在 update 重建行时应用——宿主在能力注册后才连接时，先 attach 再渲染即首帧就带装饰；
    // 已连接后再注册则走订阅通知即时 attach（之后任一次重建行即补齐）
    this.unsubCaps = onTableCapabilityRegistered(() => this.attachCapabilities())
    this.attachCapabilities()
    // 打印媒体感知（print 视图）：虚拟滚动/windowed 的窗口外行不在 DOM、CSS 无法唤回，
    // 必须组件在 print 媒体下自行全量渲染（见 rowWindow / columnWindowSequence 的 print 分支）。
    // matchMedia('print') 在进入打印/打印预览时触发 change → 重渲染全量，退出后恢复窗口渲染。
    if (typeof window.matchMedia === 'function') {
      try {
        this.printMql = window.matchMedia('print')
        this.printMql.addEventListener('change', this.onPrintMediaChange)
        this.onCleanup(() => {
          this.printMql?.removeEventListener('change', this.onPrintMediaChange)
          this.printMql = null
        })
      } catch {
        // matchMedia 不可用的环境（非浏览器宿主）：打印感知关闭，行为与旧版一致
        this.printMql = null
      }
    }
    // 升级前赋值的兜底：自定义元素定义前写入的 expando 是实例自有属性，会遮蔽原型访问器
    // （own property 优先于 prototype accessor）——这里把它迁回访问器，避免「早赋值静默丢失」。
    // 迁移后 delete 自有属性，后续读写一律走 setter 的 diff 逻辑。
    const ownPlugins = Object.getOwnPropertyDescriptor(this, 'plugins')
    if (ownPlugins && 'value' in ownPlugins) {
      delete (this as unknown as { plugins?: TablePlugin[] }).plugins
      this.plugins = ownPlugins.value as TablePlugin[]
    }
    // 插件：首渲染前 setup（其 props 写入 / columns[].render 装饰进首帧）；重连时上一轮已在断开时
    // 全量 cleanup，这里重新 setup（契约：断开全量 cleanup、重连重 setup）。无插件时零开销。
    this.syncPlugins()
    super.connectedCallback()
  }

  override disconnectedCallback(): void {
    // 插件全量 cleanup（逆序；先于既有断开复位与控制器断开，插件此时仍可读 DOM）
    this.cleanupPlugins()
    this.unsubCaps?.()
    this.unsubCaps = undefined
    // 主动滚动写入的意图状态随断开复位：重连后不继承上一次连接的保存位/代次/回波吞位
    this.savedScroll = null
    this.scrollWriteSeq = 0
    this.userScrollSeq = 0
    this.swallowScrollSeq = -1
    // 分批渲染的滚动位继承目标同样不跨连接遗留（重连后的渲染从实时位置起算）
    this.chunkScrollTarget = null
    super.disconnectedCallback()
  }

  /**
   * 结构槽异常守卫：宿主钩子抛错只跳过该槽（表格渲染继续，不白屏），同槽同错 devWarn 一次；
   * 宿主修复钩子后下一轮渲染自动恢复（无需清台账也可——新错误文本会再告警一次）。
   */
  private runStructuralSlot(slot: string, run: () => void): void {
    try {
      run()
    } catch (err) {
      const msg = String(err)
      const key = `${slot}:${msg}`
      if (!this.warnedStructuralErrors.has(key)) {
        this.warnedStructuralErrors.add(key)
        devWarn(`[oas-table] structural ${slot} 钩子抛错已跳过（表格渲染继续）：${msg}`)
      }
    }
  }

  /** 数据行结构槽统一出口：行挂入 tbody 后调用（宿主钩子里 parentElement 可用） */
  private structuralBodyRow(tr: HTMLTableRowElement, row: Record<string, unknown>, rowIndex: number): void {
    this.runStructuralSlot('bodyRow', () =>
      this.structuralCap?.bodyRow?.({ el: tr, row, rowIndex, api: this.structuralApi() }),
    )
  }

  /**
   * 结构槽 ctx 操作 API（TableStructuralApi 实现）：只读状态查询 + 受控操作，全部走
   * 组件既有公开/受控通道——selected/expanded 属性读、编辑 DOM 标记读、expanded/current
   * 属性写与既有事件，不直接改内部私有状态。每次 ctx 组装新建（ctx 仅在钩子在场时构造，
   * 默认链零增量）；箭头函数保 this。
   */
  private structuralApi(): TableStructuralApi {
    return {
      isSelected: (rowKey) => {
        if (rowKey === '') return false
        return this.getAttr('selected', '').split(',').filter(Boolean).includes(rowKey)
      },
      isEditing: (rowKey, columnKey) => {
        if (rowKey === '') return false
        // 编辑态读渲染 DOM 的标记（td[data-editing] 由 edit 能力 enter/exit 同步维护），
        // 不触达 edit controller 私有 editState；行 key 用 tr[data-key]、列 key 用 td[data-col]
        const td = this.shadow.querySelector('td[data-editing="true"]')
        if (!td) return false
        if ((td.closest('tr')?.getAttribute('data-key') ?? '') !== rowKey) return false
        return columnKey === undefined || (td.getAttribute('data-col') ?? '') === columnKey
      },
      toggleExpand: (rowKey) => {
        if (rowKey === '') return
        const set = new Set(this.getAttr('expanded', '').split(',').filter(Boolean))
        this.toggleExpand(rowKey, !set.has(rowKey))
      },
    }
  }

  /** 分页器槽扩展 API：gotoPage 走 current 属性写回（与内置分页器 oas-change 处理器同通道；
      钳制由既有渲染逻辑负责，这里不做本地钳制），边界口径见 TableStructuralPaginationApi */
  private structuralPaginationApi(): TableStructuralPaginationApi {
    return {
      ...this.structuralApi(),
      gotoPage: (page) => {
        // 页码语义为整数：入参按整数截断（gotoPage(2.5) → 第 2 页），否则小数直写 current
        // 会产生「第 2.5 页」的窗口错位（读侧 normalizeCurrent 不拦小数）。截断后仍非有限数
        //（NaN / ±Infinity）保持 no-op
        const target = Math.trunc(page)
        if (!Number.isFinite(target)) return
        if (String(target) === this.getAttr('current', '1')) return
        this.setAttribute('current', String(target))
      },
    }
  }

  /** 幂等注入：按 name 去重，已注入的能力不重复 addController */
  private attachCapabilities(): void {
    let attached = false
    for (const { name, factory } of registeredTableCapabilities()) {
      if (this.attachedCaps.has(name)) continue
      this.attachedCaps.add(name)
      const controller = factory(this)
      this.addController(controller)
      if (name === 'edit') this.editCap = controller as unknown as TableEditCapability
      if (name === 'structural-render') this.structuralCap = controller as unknown as TableStructuralRenderers
      if (name === 'auto-height') this.autoHeightCap = controller as unknown as TableAutoHeightCapability
      const decorator = controller as unknown as TableCellDecorator
      if (typeof decorator.decorateCell === 'function') {
        this.cellDecorators.push(decorator)
        this.cellDecorators.sort((a, b) => (a.decorateOrder ?? 100) - (b.decorateOrder ?? 100))
      }
      attached = true
    }
    // 晚注册能力：已渲染的表格立即重建一次，让新能力的单元格装饰（如 editable-cell）生效
    if (attached && this.hasRendered) {
      this.markRenderDirty()
      this.runUpdateAndNotify()
    }
  }

  /**
   * Pro 能力通用选项入口：如 `table.setCapabilityOptions('format', rules)`。
   * 写入后标记重渲染，装饰链按新配置重刷。
   */
  setCapabilityOptions(name: string, options: unknown): void {
    this.capabilityOptions.set(name, options)
    this.markRenderDirty()
    this.runUpdateAndNotify()
  }

  getCapabilityOptions<T = unknown>(name: string): T | undefined {
    return this.capabilityOptions.get(name) as T | undefined
  }

  /**
   * data/columns 同时支持 attribute 与 property 赋值：
   * Vue/React 模板渲染时 `data`/`columns` 命中实例属性（class 字段），宿主框架会走 property
   * 赋值而非 setAttribute（此前 SPA 导航下表格无数据的根因）。setter 统一反射到 attribute，
   * 经 attributeChangedCallback 走既有 parse/update 链路，保持单一数据源。
   */
  get columns(): TableColumn[] {
    return this._columns
  }
  set columns(value: TableColumn[] | string) {
    if (typeof value === 'string') {
      this._columnsFromProperty = false
      this.setAttribute('columns', value)
      return
    }
    if (Array.isArray(value)) {
      // attribute JSON 通道误传函数名字符串（sorter: 'byLength'）：JSON 能序列化字符串但
      // 比较器只认函数 → 静默无效。devWarn 一次性提示走 property 函数通道
      if (!this.attrSorterStringWarned && columnsHaveStringSorter(value)) {
        this.attrSorterStringWarned = true
        devWarn(
          '[oas-table] 列定义 sorter 为字符串（函数名）：sorter 是 property 函数通道（(a, b) => number），attribute JSON 无法携带函数——该列将回落内建比较器',
        )
      }
      if (columnsHaveNonSerializable(value)) {
        // 列定义含函数/模板节点/RegExp 规则（render/filterMatch/validate/sorter/cellTemplate/
        // headerTemplate/rules[].pattern，含多级表头子列递归——漏检即静默丢函数）：
        // JSON 序列化会丢 → 直接存内存并标记，跳过 attribute 重解析
        this._columns = value.filter((c) => c && typeof c.key === 'string')
        this._columnsFromProperty = true
        this.markRenderDirty()
        this.runUpdateAndNotify()
        return
      }
    }
    this._columnsFromProperty = false
    this.setAttribute('columns', typeof value === 'string' ? value : JSON.stringify(value))
  }
  /** column-keys：受控显示列集合（按此顺序渲染；空 = 全部列）。property / attribute 双通道 */
  get columnKeys(): string[] {
    return this._columnKeys
  }
  set columnKeys(value: string[] | string) {
    if (typeof value === 'string') {
      this.setAttribute('column-keys', value)
      return
    }
    this._columnKeys = Array.isArray(value) ? value.filter((k) => typeof k === 'string') : []
    this.markRenderDirty()
    this.runUpdateAndNotify()
  }
  get data(): Array<Record<string, unknown>> {
    return this._data
  }
  set data(value: Array<Record<string, unknown>> | string) {
    this.setAttribute('data', typeof value === 'string' ? value : JSON.stringify(value))
  }

  /**
   * 插件列表（实例注入的唯一形态；**property 通道，无 attribute 映射**——插件对象含函数，
   * 不可 JSON 化）。语义契约：
   * - 未连接时赋值延到 connected 首渲染前 setup（装饰进首帧）；已连接即时生效；
   * - 替换按 name diff：移除 → cleanup、新增 → setup、其余保持不变（新增按数组顺序 setup）；
   * - 重名 devWarn 保留首个；插件名与官方能力同名拒绝 setup（能力 > 插件）；
   * - setup 抛错单插件隔离且不重试（其余插件继续）；cleanup 逆序执行、抛错吞掉并 devWarn 一次；
   * - 断开连接全量 cleanup、重连重新 setup；插件对象跨实例共享时禁持实例状态（用 createPlugin 工厂）。
   * - 空数组 / 未设置 = 运行时零开销（宿主 API 懒构造，无插件时不产生任何对象）。
   *
   * 读通道返回**副本**：修改请整体赋值（就地 push/splice 不会触发 diff，是静默无效的写法）。
   *
   * @apiProperty 插件列表：`[{ name, setup(api) → cleanup? }]`（实例注入；插件对象含函数，无 attribute 映射）
   */
  get plugins(): TablePlugin[] {
    return [...this._plugins]
  }
  set plugins(value: TablePlugin[]) {
    // 运行时宽容 null / undefined（JS 宿主「清空插件」写法）：非法项过滤 + 告警一次
    const list: TablePlugin[] = Array.isArray(value) ? value : []
    const valid: TablePlugin[] = []
    let invalid = 0
    for (const candidate of list) {
      if (candidate && typeof candidate.name === 'string' && candidate.name && typeof candidate.setup === 'function') {
        valid.push(candidate)
      } else invalid++
    }
    if (invalid > 0) {
      this.warnOnce(this.pluginWarned, 'invalid', 'plugins 非法项已忽略（缺 name 或 setup）')
    }
    this._plugins = valid
    this.syncPlugins()
  }

  /** 行 class 钩子（property 函数通道）：(row, index) => string，多值空格分隔。
      函数不可序列化：不进 observedAttributes / SSR 快照（文档注明）；非函数赋值静默忽略 */
  get rowClass(): TableRowClass | null {
    return this._rowClass
  }
  set rowClass(fn: TableRowClass | null) {
    this._rowClass = typeof fn === 'function' ? fn : null
    this.markRenderDirty()
    this.runUpdateAndNotify()
  }

  private _structuralRenderers: TableStructuralRenderers | null = null

  /** 结构级渲染钩子（property 通道）：表头行/表头单元格/正文行/正文单元格四槽的结构接管。
      需 import `@oas-ui/ui/data/table/structural-render` 注册能力后回调才会真正执行——但赋值**随时有效**：
      setter 存值 + 能力晚注册后自动生效（controller 每轮现读 property）；非函数槽位静默忽略。
      函数不可序列化：不进 observedAttributes / SSR 快照 */
  get structuralRenderers(): TableStructuralRenderers | null {
    return this._structuralRenderers
  }
  set structuralRenderers(v: TableStructuralRenderers | null) {
    if (v === null || typeof v !== 'object') {
      this._structuralRenderers = null
    } else {
      const pick = <T>(fn: unknown): T | undefined => (typeof fn === 'function' ? (fn as T) : undefined)
      this._structuralRenderers = {
        bodyRow: pick<(ctx: TableStructuralBodyRowCtx) => void>(v.bodyRow),
        bodyCell: pick<(ctx: TableStructuralBodyCellCtx) => void>(v.bodyCell),
        headerRow: pick<(ctx: TableStructuralHeaderRowCtx) => void>(v.headerRow),
        headerCell: pick<(ctx: TableStructuralHeaderCellCtx) => void>(v.headerCell),
        empty: pick<(ctx: TableStructuralEmptyCtx) => void>(v.empty),
        loading: pick<(ctx: TableStructuralLoadingCtx) => void>(v.loading),
        pagination: pick<(ctx: TableStructuralPaginationCtx) => void>(v.pagination),
      }
    }
    this.markRenderDirty()
    this.runUpdateAndNotify()
  }

  /** 行展开谓词（property 函数通道）：(row, index) => boolean，false 的行不渲染行尾展开钮 */
  get rowExpandable(): TableRowExpandable | null {
    return this._rowExpandable
  }
  set rowExpandable(fn: TableRowExpandable | null) {
    this._rowExpandable = typeof fn === 'function' ? fn : null
    this.markRenderDirty()
    this.runUpdateAndNotify()
  }

  /** 受控合并函数（property 函数通道）：(row, column, rowIndex, columnIndex) =>
      [rowspan, colspan] | {rowspan, colspan} | void；语义见 TableSpanMethod 注释 */
  get spanMethod(): TableSpanMethod | null {
    return this._spanMethod
  }
  set spanMethod(fn: TableSpanMethod | null) {
    this._spanMethod = typeof fn === 'function' ? fn : null
    this.markRenderDirty()
    this.runUpdateAndNotify()
  }

  /**
   * 属性变更入口：`data` 的变更脏判定下沉到属性边界（与上次属性值做 JS 字符串相等比较，
   * 见 dataAttrRef）——值不同（含 removeAttribute 的 null）⇒ dataDirty 置位，由 update
   * 快路径按标记回落全量渲染；值相同 ⇒ 不置脏，渲染签名（已排除 data）判定为 no-op。
   * 其余属性同值写入无渲染差异，照常走签名判定。
   */
  override attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null): void {
    if (name === 'aria-label' && this.hasRendered) {
      // 可访问名不参与渲染：轻量直写，跳过 update（否则增量快路径会 settleEdit，取消进行中的单元格编辑）
      this.syncHostAriaLabel()
      return
    }
    if (name === 'caption' && this.hasRendered) {
      // 表题不参与渲染：轻量直写（同 aria-label 通道——不整表重建、不打断编辑）
      syncTableCaption(this)
      return
    }
    if (name === 'portal') {
      // portal 动态切档直写通道（与 aria-label / caption 同级早退，先于 update）：portal 只决定
      // 浮层挂载位、不是渲染输入（已排除渲染签名）。此前经 super → update：渲染签名一致命中
      // 快路径 settleEdit——开态切档会静默取消进行中的单元格编辑并丢未提交值。已开过滤面板
      // 立即重归位（on → body 级宿主 / off → 还原组件 shadow，保持打开并重定位）；单元格浮层
      // 会话回收还原 shadow（隐藏，下次 hover 按新档挂载）。同值写不重同步（CE 同值写同样
      // 触发本回调，此时复用路径的刷新无意义）。
      if (this.hasRendered && oldValue !== newValue) {
        this.resyncFilterPanelHome()
        this.hideCellTooltip()
      }
      return
    }
    if (name === 'data' && newValue !== this.dataAttrRef) {
      // data 真变更（含空值/removeAttribute 的 null）：置脏并更新常驻引用。同值重写不进
      // 此分支——渲染输入零变化，update 快路径 no-op 即可（data 属性值可达 24.3M 码元级，
      // 曾对同值重写显式 markRenderDirty 强制全量渲染：宿主轮询重灌同值数据时每次交互
      // 都付出 O(总量) 重建，已随签名排除 data 一并移除该语义）。粘性标志：待渲染变更
      // 未落定（update 全量出口未清）前，后续同值写不清除，防吞前一次变更。
      this.dataAttrRef = newValue
      this.dataDirty = true
      // infinite 生效形态下 data **真变更** = 替换语义（重置装载缓冲）——置待同步标志，
      // 渲染路径在 computeDisplayRoots 的 infinite 分支把 _data 同步进缓冲（ACC 时点不直接
      // 读 _data）。必须与置脏同门（仅值真变更时置位）：快路径 no-op 不消费该标志，若同值
      // 写也置位，会残留到下一次无关属性触发的全量渲染才消费——appendRows 已装载行被
      // 延迟静默清掉（DOM 与缓冲分裂，实测 A→appendRows→同值写→appendRows 后 B/C 丢失）
      if (this.infiniteFormActive()) this.infiniteBufferStale = true
    }
    // server 行模型 / infinite：宿主响应回填通道（data/total 属性写）→ 清在途 loading 与失败条。
    // 属性写无请求身份——本方法只负责「有响应到达」这一事实，晚到丢弃职责在宿主侧
    //（helper 经 requestId 校验后才回写；裸宿主自行比对事件 requestId，或经 appendRows
    // 的 options.requestId 透传由组件幂等收敛）。
    // 复位/清态分流按「生效形态迁移」判定（serverFormActive / infiniteFormActive 均为属性
    // 即时读数——不能用 serverRowsActive()：其 windowed 判定读 parse 缓存 _winMode，本写刚
    // 引发的属性变化不在缓存里，ACC 时点是陈旧的）：
    // - 保持生效形态（含同值写——CE 同值写同样触发本回调，oldValue === newValue）：不清态
    //   不复位。曾把同值 row-model 写误判为形态切换清掉请求状态签名 → 同值去重失效 →
    //   每次同值写重派一个 init 请求；错误条也曾被同值 row-model 写静默清掉。
    // - 从生效形态离开（row-model 切走 / total 移除 / windowed 互斥接管 / infinite 关闭或
    //   被 pagination 互斥接管）：三态复位（在途 loading、失败条、请求状态签名）+ infinite
    //   装载缓冲复位，回切时以 init 重新发起。
    //   触发集含 windowed：server 在途加 windowed 曾无人清 serverLoading（loading 骨架
    //   残留）；移除 windowed 回 server 曾因去重签名未复位吞掉重入 init（永久旧切片）。
    //   触发集含 infinite/pagination：infinite 生效性随两者在场性翻转（互斥接管/退出），
    //   残留缓冲会让 client 渲染出旧装载行、去重签名残留会吞掉回切后的 init。
    if (
      this.hasRendered &&
      (name === 'data' ||
        name === 'total' ||
        name === 'row-model' ||
        name === 'windowed' ||
        name === 'infinite' ||
        name === 'pagination')
    ) {
      const formActive = this.serverFormActive() || this.infiniteFormActive()
      if (formActive && (name === 'data' || name === 'total')) {
        // infinite 装载缓冲的「待同步」置位已挪至上方 data 值真变更分支（与置脏同门）：
        // 此处只保留 loading/失败条清态——同值回填「有响应到达」的事实处理不依赖值变化，
        // 但缓冲替换必须依赖（同值写不清缓冲，见上方分支注释）
        if (this.serverLoading || this.serverError) {
          this.serverLoading = false
          this.serverError = false
          // 同值写入不进渲染签名（增量快路径按签名判定为 no-op）——清态后必须显式标脏
          // 强制全量渲染，否则 loading 行/失败条卡在屏上（实测：同值 total 回填错误条不消失）。
          // 仅在确有态变化时标脏：轮询型宿主每次同值写 total（无态变化）不再全量渲染 +
          // 作废 flat/visible 缓存 + 打断进行中编辑（markRenderDirty 会递增 propChannelVersion
          // 强制下一次 update 回落全量渲染路径）
          this.markRenderDirty()
        }
        // 成功回填不登记 reportedRowsRequestId：幂等登记语义收窄为「已上报过失败的序号」
        // （reportRowsError 失败侧登记）。 曾在此登记成功回填序号，让首个真实失败被静默
        // 吞掉（请求在途 + 宿主同值写 total + reportRowsError 同号 → 零派发、错误条不亮）；
        // 定策裁决：「超时兜底回填 + 迟到失败」场景错误条让用户知道数据可能不可靠（可重试），
        // 比静默更符合失败反馈语义——同号重复上报的幂等收敛仍由失败侧登记承担。
      } else if (
        !formActive &&
        (this.serverLoading || this.serverError || this.lastRowsRequestState !== null || this.infiniteRows.length > 0)
      ) {
        // 从生效形态离开：三态复位（在途 loading、失败条、请求状态签名）+ infinite 装载
        // 缓冲复位——残留会让 client 渲染出 server/infinite 的 loading 行/错误条/旧装载行；
        // 请求状态不清则切回时同值去重吞掉本应重新发起的 init 请求。lastRowsRequestState
        // 仅在此处清零（成功回填不清——回填是响应，不动同值去重签名）。
        this.serverLoading = false
        this.serverError = false
        this.lastRowsRequestState = null
        this.infiniteRows = []
        this.infiniteLoadedCount = 0
        this.infiniteCursor = undefined
        this.infiniteHostEnded = false
        this.infiniteBufferStale = false
        this.markRenderDirty()
      }
    }
    super.attributeChangedCallback(name, oldValue, newValue)
  }

  /** 行选择模式：单选档 = checkable="radio"（裸 checkable 为多选，向后兼容） */
  private selectionSingle(): boolean {
    return this.getAttr('checkable', '') === 'radio'
  }

  /** 纯函数：SSR 快照与客户端渲染共用同一份模板，保证两路径结构严格一致 */
  private template(): string {
    return `
      <style>${STYLE}</style>
      <div class="table-toolbar" part="toolbar"></div>
      <div class="rows-error" part="rows-error" role="alert" hidden>
        <span class="rows-error-icon" aria-hidden="true">${ROWS_ERROR_ICON}</span>
        <span class="rows-error-text"></span>
        <button type="button" class="rows-error-retry" part="rows-error-retry"></button>
      </div>
      <div class="table-scroll" part="scroll" tabindex="0">
        <table part="table">
          <caption part="caption" class="table-caption" hidden>
            <slot name="caption"></slot>
          </caption>
          <thead part="head"></thead>
          <tbody part="body"></tbody>
        </table>
      </div>
      <div class="pagination" part="pagination"></div>
    `
  }

  /** 解析表头对齐：列级优先，其次表格级 header-align，默认跟随列 */
  private resolveHeaderAlign(col: TableColumn): TableHeaderAlign {
    const raw = (col.headerAlign ?? this.getAttr('header-align', 'follow')).trim().toLowerCase()
    return raw === 'left' || raw === 'center' || raw === 'right' || raw === 'default' ? raw : 'follow'
  }

  /** 表头单元格填充：标题 + 可排队列排序箭头/序号 + 可过滤列过滤触发器（扁平与多行叶子共用） */
  private fillHeaderCell(th: HTMLElement, col: TableColumn): void {
    const mode = this.resolveHeaderAlign(col)
    if (mode === 'default') {
      th.classList.add('align-default')
    } else {
      const align =
        mode === 'follow' ? (col.align ?? (col.type === 'number' || col.type === 'currency' ? 'right' : 'left')) : mode
      th.classList.add(`align-${align}`)
    }
    if (col.sortable) {
      th.classList.add('sortable')
      const sorts = this.resolveSorts()
      const idx = sorts.findIndex((s) => s.key === col.key)
      const state = idx >= 0 ? sorts[idx] : undefined
      th.setAttribute('data-order', state?.order ?? '')
      // 排序键盘可达（WCAG 2.1.1 / 4.1.2）：aria-sort 随排序态三态同步，读屏播报排序方向
      th.setAttribute(
        'aria-sort',
        state?.order === 'asc' ? 'ascending' : state?.order === 'desc' ? 'descending' : 'none',
      )
      if (state && sorts.length > 1) th.setAttribute('data-sort-index', String(idx + 1))
      else th.removeAttribute('data-sort-index')
      // 排序控件用原生 button（天然可聚焦 + Enter/Space 激活）：标题文本/自定义列头模板 +
      // 多列序号 + 字形都进按钮，字形 aria-hidden（读屏不再把列名播成「姓名 ↑」）。
      // click 冒泡复用 thead 既有委托（onTheadSortClick → sortBy）——单一实现零行为漂移。
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'sort-btn'
      // 可拖拽：HTML5 DnD 的 mousedown 落在按钮（交互控件）上不会向 draggable 祖先（th）
      // 发起拖拽——按钮自身标 draggable 后标题文字仍可起手拖列（dragstart target=按钮
      // 冒泡到 thead 委托，closest('th[data-key]') 照常解析）；无拖动的单击照常触发排序
      btn.setAttribute('draggable', 'true')
      if (col.headerTemplate) {
        // 自定义列头：克隆模板内容作为排序按钮内容（静态，不随行插值；双形态克隆兼容 CSR 直插）
        btn.appendChild(cloneSlotContent(col.headerTemplate))
      } else {
        btn.textContent = col.title
      }
      if (state && sorts.length > 1) {
        const b = document.createElement('span')
        b.className = 'sort-index'
        // 多列序号保留可读（排序优先级信息），只藏方向字形
        b.textContent = String(idx + 1)
        btn.appendChild(b)
      }
      const arrow = state?.order === 'asc' ? '↑' : state?.order === 'desc' ? '↓' : '↕'
      const icon = document.createElement('span')
      icon.className = 'sort-icon'
      icon.setAttribute('aria-hidden', 'true')
      icon.textContent = arrow
      btn.appendChild(icon)
      th.appendChild(btn)
    } else if (col.headerTemplate) {
      // 不可排序的自定义列头：克隆模板内容直接铺进 th（静态，不随行插值；双形态克隆兼容 CSR 直插）
      th.appendChild(cloneSlotContent(col.headerTemplate))
    } else {
      th.textContent = col.title
    }
    if (col.filterable) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'filter-btn'
      btn.setAttribute('aria-label', this.t('table.filter'))
      this.fillFilterIcon(btn)
      btn.addEventListener('click', (e) => {
        e.stopPropagation()
        this.openFilterPanel(col, btn)
      })
      th.appendChild(btn)
    }
  }

  /** 过滤触发按钮图标：template[slot="filter-icon"] / 元素 [slot="filter-icon"] 克隆优先，
   *  缺省回落内置过滤 SVG（与 empty 插槽同思路的 light DOM 取用） */
  private fillFilterIcon(btn: HTMLButtonElement): void {
    const tpl = this.querySelector('template[slot="filter-icon"]')
    if (tpl instanceof HTMLTemplateElement) {
      btn.appendChild(cloneSlotContent(tpl))
      return
    }
    const custom = this.querySelector('[slot="filter-icon"]')
    if (custom) {
      btn.appendChild(custom.cloneNode(true))
      return
    }
    btn.innerHTML = FILTER_ICON
  }

  /** 全选表头单元格（checkable 多选档）；rowSpan>1 用于多级表头首行盖到底部。
      单选档（single=true）无全选语义：渲染空白列头维持与数据行选择列的对齐 */
  private buildCheckAllTh(
    layout: { offsets: Map<string, ColumnOffset>; hasFixed: boolean },
    flat: FlatRow[],
    rowKey: string,
    selected: string[],
    rowSpan: number,
    single = false,
  ): HTMLElement {
    const th = document.createElement('th')
    th.className = 'check-cell'
    th.style.width = '40px'
    th.rowSpan = rowSpan
    if (layout.hasFixed) {
      th.setAttribute('data-fixed', 'left')
      th.style.left = `${this.rowDragEnabled() ? DRAG_CELL_WIDTH : 0}px`
    }
    if (single) return th
    const selectAll = document.createElement('input')
    selectAll.type = 'checkbox'
    selectAll.setAttribute('aria-label', this.t('table.selectAll'))
    selectAll.checked = flat.length > 0 && flat.every((f) => selected.includes(rowKeyValue(f.row, rowKey)))
    selectAll.addEventListener('change', () => {
      const keys = flat.map((f) => rowKeyValue(f.row, rowKey))
      this.setAttribute('selected', selectAll.checked ? keys.join(',') : '')
      this.emit('check', { keys: selectAll.checked ? keys : [] })
      this.runUpdateAndNotify()
    })
    th.appendChild(selectAll)
    return th
  }

  /** 表头排序委托（类字段引用——bind() 幂等重入时 addEventListener 规范去重，不重复挂）。
   *  排序按钮的键盘激活（Enter/Space 的原生 click）与 th 直点同走此单一实现，零行为漂移。 */
  private onTheadSortClick = (e: Event): void => {
    const target = e.target as HTMLElement
    const th = target.closest('th.sortable')
    if (!th) return
    // 焦点保持：排序同步重渲染会 head.innerHTML='' 重建整个 thead，聚焦中的排序按钮被拆掉——
    // 键盘用户 Tab 进按钮按 Enter 排序后焦点会掉到 body（键盘流断链）。先记下聚焦按钮，
    // sortBy 同步重渲染完成后按列 key 重查新按钮归还；鼠标点 th（无可聚焦元素）零影响。
    const focusBtn = target.closest('button.sort-btn')
    const hadFocus = focusBtn !== null && this.shadow.activeElement === focusBtn
    const key = (th as HTMLElement).getAttribute('data-key') ?? ''
    this.sortBy(key, (e as MouseEvent).shiftKey)
    if (!hadFocus) return
    const freshTh = [...this.shadow.querySelectorAll<HTMLElement>('th.sortable[data-key]')].find(
      (el) => el.getAttribute('data-key') === key,
    )
    freshTh?.querySelector<HTMLElement>('button.sort-btn')?.focus({ preventScroll: true })
  }

  /** server 失败条重试按钮 click（类字段引用——bind 重入幂等去重，与 onTheadSortClick 同纪律） */
  private onRowsErrorRetryClick = (): void => {
    this.refreshRows()
  }

  /** 断开重连重绑（core onReconnect 钩子）：bind() 幂等重入——委托监听同引用去重、
      ResizeObserver 复用实例重 observe、cleanup 断开已清空故重新注册 */
  protected override onReconnect(): void {
    this.bind()
  }

  /** 缓存节点引用 + 绑定事件 + 注册清理（render 与水合路径共用） */
  private bind(): void {
    this.wrap = this.shadow.querySelector('.table-scroll')
    this.ensureChildColumnsObserver()
    this.shadow.querySelector('thead')?.addEventListener('click', this.onTheadSortClick)
    // 表题插槽内容变化（宿主加/删/改 slot="caption" 子节点）→ 同步 caption 可见性与文本
    this.shadow
      .querySelector<HTMLSlotElement>('[part="caption"] slot')
      ?.addEventListener('slotchange', this.onCaptionSlotChange)
    this.wrap?.addEventListener('scroll', this.handleScroll, { passive: true })
    // 用户手势取消主动写入守卫（滚轮 / 触摸 / 按下滚动条 / 键盘滚动永远优先于组件写入）
    this.wrap?.addEventListener('wheel', this.cancelScrollIntent, { passive: true })
    this.wrap?.addEventListener('touchstart', this.cancelScrollIntent, { passive: true })
    this.wrap?.addEventListener('pointerdown', this.cancelScrollIntent, { passive: true })
    // 真实滚动意图代次（分批渲染末帧恢复据此让位）：只认会产生滚动的输入——滚轮 / 触摸拖动 /
    // 滚动条拖动（target === wrap）；pointerdown / touchstart 的「按压即取消守卫」语义见上方，
    // 但普通按压/点击不改变滚动位，不计入（否则分批期间点一下行就让末帧放弃恢复）
    this.wrap?.addEventListener('wheel', this.noteUserScrollGesture, { passive: true })
    this.wrap?.addEventListener('touchmove', this.noteUserScrollGesture, { passive: true })
    this.wrap?.addEventListener('pointerdown', this.noteScrollbarDrag, { passive: true })
    // 键盘滚动取消（须先于下方网格导航注册：导航写入后布的新意图不被清掉）
    this.wrap?.addEventListener('keydown', this.cancelScrollIntentOnKey)
    // column-virtual：容器尺寸变化（视口宽 → 可见列数）重算列窗口；windowed：视口高变化
    // → 可见行数变化重算行窗口（与 scroll 同一 rAF 节流口径，回调统一走 onWrapResize）
    if (typeof ResizeObserver !== 'undefined' && this.wrap) {
      this.colResizeObs ??= new ResizeObserver(() => {
        if (this.colResizeRaf) return
        this.colResizeRaf = requestAnimationFrame(() => {
          this.colResizeRaf = 0
          this.onWrapResize()
        })
      })
      this.colResizeObs.observe(this.wrap)
    }
    // 网格导航：keydown 委托到滚动容器（方向键漫游 / Home-End / PageUp-Down / 空格·回车激活）
    this.wrap?.addEventListener('keydown', this.handleGridKeydown)
    // 单元格上下文菜单协议（组合制）：右键委托到滚动容器（重渲染只换 tr）；键盘两键同容器
    // （焦点在网格单元格或停在容器时按 gridPos 取格）。table 不 preventDefault 鼠标右键。
    this.wrap?.addEventListener('contextmenu', this.onBodyContextMenu)
    this.wrap?.addEventListener('keydown', this.onCellContextKey)
    // 行拖拽：drag 事件委托到 tbody（重渲染只换 tr，tbody 容器稳定）
    const tbody = this.shadow.querySelector('tbody')
    tbody?.addEventListener('dragstart', this.handleRowDragStart)
    tbody?.addEventListener('dragover', this.handleRowDragOver)
    tbody?.addEventListener('dragleave', this.handleRowDragLeave)
    tbody?.addEventListener('drop', this.handleRowDrop)
    tbody?.addEventListener('dragend', this.handleRowDragEnd)
    // 键盘重排模式：keydown 委托到 tbody（手柄 rebuilt 随行，容器稳定；与 drag 同一委托层）
    tbody?.addEventListener('keydown', this.handleRowReorderKeydown)
    // 会话 focusout 兜底（指针/程序聚焦离场即收尾，防模式标记常驻与静默重排）
    tbody?.addEventListener('focusout', this.handleRowReorderFocusout)
    // R8 roving 停靠点跟随：焦点落在任一手柄即收归为唯一 Tab 停靠（其余 -1）
    tbody?.addEventListener('focusin', this.handleHandleFocusin)
    // 单元格溢出提示：mouseover/mouseout 委托到滚动容器（表格级单例浮层复用定位，不为每格建实例）
    this.wrap?.addEventListener('mouseover', this.handleCellMouseOver)
    this.wrap?.addEventListener('mouseout', this.handleCellMouseOut)
    // server 行模型失败条重试按钮（模板级持久节点，bind 重入幂等：具名 handler 同引用
    // 去重 + onCleanup 摘除；click → refreshRows 强刷。匿名箭头会在 onReconnect 重跑
    // bind 时线性叠加监听，单击重试触发多次请求）
    this.shadow.querySelector('.rows-error-retry')?.addEventListener('click', this.onRowsErrorRetryClick)
    // 页面级/外层容器滚动时同步隐藏浮层（scroll 不冒泡，document capture 捕获——浮层滞留原位 实抓）
    document.addEventListener('scroll', this.handleDocumentScrollForTooltip, true)
    this.onCleanup(() => {
      this.wrap?.removeEventListener('scroll', this.handleScroll)
      this.wrap?.removeEventListener('wheel', this.cancelScrollIntent)
      this.wrap?.removeEventListener('touchstart', this.cancelScrollIntent)
      this.wrap?.removeEventListener('pointerdown', this.cancelScrollIntent)
      this.wrap?.removeEventListener('wheel', this.noteUserScrollGesture)
      this.wrap?.removeEventListener('touchmove', this.noteUserScrollGesture)
      this.wrap?.removeEventListener('pointerdown', this.noteScrollbarDrag)
      this.wrap?.removeEventListener('keydown', this.cancelScrollIntentOnKey)
      this.scrollIntent = null
      if (this.scrollIntentRaf) {
        cancelAnimationFrame(this.scrollIntentRaf)
        this.scrollIntentRaf = 0
      }
      document.removeEventListener('scroll', this.handleDocumentScrollForTooltip, true)
      // filter panel 的 document 关闭监听兜底摘（一次性注册——bind 重入（onReconnect）也不累积闭包）
      this.unbindFilterPanelClose()
      this.colResizeObs?.disconnect()
      if (this.colResizeRaf) {
        cancelAnimationFrame(this.colResizeRaf)
        this.colResizeRaf = 0
      }
      this.wrap?.removeEventListener('keydown', this.handleGridKeydown)
      this.wrap?.removeEventListener('contextmenu', this.onBodyContextMenu)
      this.wrap?.removeEventListener('keydown', this.onCellContextKey)
      tbody?.removeEventListener('dragstart', this.handleRowDragStart)
      tbody?.removeEventListener('dragover', this.handleRowDragOver)
      tbody?.removeEventListener('dragleave', this.handleRowDragLeave)
      tbody?.removeEventListener('drop', this.handleRowDrop)
      tbody?.removeEventListener('dragend', this.handleRowDragEnd)
      // 键盘重排会话随断连清理（挂起的 rAF 焦点归还一并作废）
      tbody?.removeEventListener('keydown', this.handleRowReorderKeydown)
      tbody?.removeEventListener('focusout', this.handleRowReorderFocusout)
      tbody?.removeEventListener('focusin', this.handleHandleFocusin)
      this.clearKbReorderMarks()
      this.wrap?.removeEventListener('mouseover', this.handleCellMouseOver)
      this.wrap?.removeEventListener('mouseout', this.handleCellMouseOut)
      // server 失败条重试按钮监听随 cleanup 摘（重连由 onReconnect→bind 重挂）
      this.shadow.querySelector('.rows-error-retry')?.removeEventListener('click', this.onRowsErrorRetryClick)
      // 表题槽监听同批摘除（重连 bind 重挂）
      this.shadow
        .querySelector<HTMLSlotElement>('[part="caption"] slot')
        ?.removeEventListener('slotchange', this.onCaptionSlotChange)
      if (this.scrollRaf) cancelAnimationFrame(this.scrollRaf)
      this.scrollRaf = 0
      // infinite 触底检测的 rAF 同批清理（断连后不再派发 load-more）
      if (this.infiniteLoadMoreRaf) cancelAnimationFrame(this.infiniteLoadMoreRaf)
      this.infiniteLoadMoreRaf = 0
      // 分批渲染（render-chunk）的 rAF 同批清理：断连后不再追加行；代次 bump 使漏网陈旧帧自我作废
      if (this.renderChunkRaf) cancelAnimationFrame(this.renderChunkRaf)
      this.renderChunkRaf = 0
      this.renderChunkGen++
      this.closeFilterPanel()
      this.destroyCellTooltip()
    })
  }

  protected override render(): void {
    this.shadow.innerHTML = this.template()
    this.bind()
    this.runUpdateAndNotify()
    // 首渲染后同步表题（caption 属性在 appendChild 前设置时 attributeChangedCallback 早退）
    syncTableCaption(this)
  }

  /** 真水合：校验 SSR 快照结构（关键节点存在）后直接接管，跳过 shadow 重建 */
  protected override hydrate(): boolean {
    if (!this.shadow.querySelector('.table-scroll')) return false
    if (!this.shadow.querySelector('thead') || !this.shadow.querySelector('tbody')) return false
    this.bind()
    // 水合接管后同步表题（SSR 快照的 caption 元素已由模板渲染）
    syncTableCaption(this)
    return true
  }

  // ==================== 增量渲染：快路径（选择局部补丁 / 零变化 no-op） ====================

  /** 非属性通道变更标记：下一轮 update 强制全量渲染（property 赋值/内部状态/窗口重算共用） */
  private markRenderDirty(): void {
    this.forceFullRender = true
    this.propChannelVersion++
  }

  /**
   * 渲染环境签名：内置文案快照。core 的 locale/config 订阅回调直调 update() 绕过属性通道，
   * 快路径若只比对属性会吞掉文案刷新——把组件用到的全部 i18n key 快照进签名，
   * locale / config-provider 变化必然改变签名 → 回落全量渲染。
   */
  private renderEnvSignature(): string {
    return [
      this.t('table.empty'),
      this.t('table.loading'),
      this.t('table.selectAll'),
      this.t('table.selectRow', { key: '_' }),
      this.t('table.expand'),
      this.t('table.summary'),
      this.t('table.filter'),
      this.t('table.clear'),
      this.t('table.groupEmpty'),
      this.t('table.editCell', { column: '_', key: '_' }),
      this.t('table.editHint'),
      this.t('table.edit'),
      this.t('table.cancel'),
      this.t('table.loadFailed'),
      this.t('table.retry'),
      this.t('table.noMoreData'),
      tableText(this, 'table.exportCsv', 'Export CSV'),
      tableText(this, 'table.exportExcel', 'Export Excel'),
      tableText(this, 'table.rowDragHandle', 'Drag to reorder'),
    ].join('\u0001')
  }

  /**
   * 渲染签名：除 `selected` / `aria-label` / `data` / `portal` 外的全部观察属性值 + 环境文案 + 非属性通道版本。
   * 与上次渲染一致 ⇒ 渲染输入零变化（no-op）或仅选择变化（局部补丁）；
   * 任意其他属性 / 文案 / property 通道变化 ⇒ 签名失配 ⇒ 全量渲染。
   * `aria-label` 只命名内部 table（syncHostAriaLabel），不改变任何渲染输入——进签名会导致
   * 仅改名称就整表重建（丢焦点/滚动位置），故排除（与 selected 同理）。
   * `data` 单独经属性边界脏判定追踪（attributeChangedCallback → dataDirty，十万行场景
   * 属性值达 24.3M 码元级——进签名会让每次 update 都付出全量 getAttribute 读取 + 拼接 + 与常驻
   * 签名比较，实测单次交互 9.7ms@1× / 79.4ms@8×；签名内副本（≈48.6 MB）随之消除，属性值副本按设计常驻）。
   * `portal` 只切换浮层挂载位（attributeChangedCallback 直写早退通道重同步开态会话，见
   * resyncFilterPanelHome），不改变任何渲染输入——进签名会让每次切档白付整表重建。
   */
  private renderSignature(): string {
    const parts: string[] = []
    for (const name of (this.constructor as typeof OASTableBase).observedAttributes) {
      if (name === 'selected' || name === 'aria-label' || name === 'data' || name === 'portal') continue
      // 布尔属性「缺席」与「空值」必须区分（setAttribute('x','') 是有效变更，不得与缺席同签名）
      const v = this.getAttribute(name)
      parts.push(v === null ? '\u0000' : `\u0001${v}`)
    }
    parts.push(this.renderEnvSignature())
    // 生效 locale（resolveCellFormat 链解析值）进签名：provider / 全局 locale 切到「译文相同」
    // 的语言（如 de ↔ de-CH）时环境文案不变，快路径若不含此项会吞掉数字格式刷新
    parts.push(this.resolveCellFormat().locale)
    parts.push(String(this.propChannelVersion))
    return parts.join('\u0002')
  }

  /**
   * buildFlat 输入签名（扁平化缓存键）：数据 + 排序 + 过滤 + 分组 + 展开 + 分页切片 + 列类型轮廓
   * + 非属性通道版本号（propChannelVersion）。
   *
   * 只含影响扁平行集的输入——`selected` 等纯视觉属性不进键（选择变化必须命中缓存）。
   * propChannelVersion 必须入键：列定义经 **property** 通道赋值（filterMatch / render 等
   * 函数字段无法 JSON 序列化，只走内存）时可换掉过滤语义而 `key:type` 轮廓不变——只比对
   * `key:type` 会命中旧 flat，静默渲染陈旧数据（实测：换 filterMatch 后期望 ['c'] 实得 ['b']）。
   * 属性通道变更（含仅 selected）不 bump 该版本号，故快路径收益不受影响。
   */
  private flatCacheSignature(groupBy: string): string {
    const colSig = this._columns.map((c) => `${c.key}:${c.type ?? ''}`).join(',')
    return [
      // 行模型标志位（client 'F' / windowed 'W' / server 'S' / infinite 'I'）：模式切换
      //（row-model / infinite 写回）在 total 等其余键值不变时也必须使行集缓存失效——各形态
      // 的行集语义不同（本地过滤/排序跳过与否、数据源是 data 还是装载缓冲），跨模式命中
      // 旧缓存会渲染错误的行集/行序（实测：server 回填切片切 client 后仍显示 server 原样序，
      // 本地排序不生效）
      this.windowedOn() ? 'W' : this.infiniteActive() ? 'I' : this.serverRowsActive() ? 'S' : 'F',
      this.getAttr('data', ''),
      this.getAttr('sort-key', ''),
      this.getAttr('sort-order', ''),
      this.getAttr('multi-sort', ''),
      this.getAttr('row-key', ''),
      this.getAttr('filter-values', ''),
      groupBy,
      // server 分组键（宿主分组协议）：group-by 在场时改变 flat 构建方式（透传分区 vs 本地
      // 分组展平），须独立于本地分组键入键（切换 group-by 时缓存失效）。非 server 分组态恒空
      this.serverGroupBy(),
      this.getAttr('expanded', ''),
      this.hasAttr('pagination') ? '1' : '',
      this.getAttr('page-size', ''),
      this.getAttr('current', ''),
      this.getAttr('total', ''),
      this.getAttr('window-start', ''),
      colSig,
      String(this.propChannelVersion),
    ].join('\u0003')
  }

  /**
   * 扁平化（带缓存）：输入签名未变时复用上次结果，不重跑 O(总量) 的 buildFlat。
   * 窗口化（windowed）走 buildWindowedFlat（切片级开销），同样入缓存统一口径。
   */
  private flatWithCache(
    sorts: SortState[],
    rowKey: string,
    roots: Array<Record<string, unknown>>,
    groupBy: string,
  ): FlatRow[] {
    const key = this.flatCacheSignature(groupBy)
    if (this.flatCache && this.flatCache.key === key) return this.flatCache.flat
    // server 分组协议：宿主分组行透传分区（不在组件内本地分组/排序——宿主顺序权威）；
    // windowed 与本地分组走既有通道（零行为漂移）
    const flat = this.windowedOn()
      ? this.buildWindowedFlat()
      : this.serverGroupBy()
        ? this.buildServerGroupFlat(roots)
        : this.buildFlat(sorts, rowKey, roots, groupBy)
    this.flatCache = { key, flat }
    return flat
  }

  /**
   * server 分组分区的壳层薄壳：调数据层 partitionServerGroupRows（单一真相源），
   * 空值组文案（i18n `table.groupEmpty`，与本地分组同一份）注入数据层；无效组行
   * （kind:'group' 但 groupKey 非字符串且非空值，已降级按数据行渲染）一次性 devWarn
   * （变换本体不做 DOM/告警副作用）。
   */
  private buildServerGroupFlat(roots: Array<Record<string, unknown>>): FlatRow[] {
    // 仅内部诊断：热路径计数（与本地分组 flatBuilds 同口径）
    tableRenderDiagnostics.flatBuilds++
    const r = partitionServerGroupRows(roots, {
      emptyGroupLabel: tableText(this, 'table.groupEmpty', '(empty)'),
    })
    if (r.invalidGroupRows > 0 && !this.serverGroupInvalidWarned) {
      this.serverGroupInvalidWarned = true
      devWarn(`${SERVER_GROUP_INVALID_HINT}（${r.invalidGroupRows} 行）`)
    }
    return r.flat
  }

  /** 数据行序前缀扫描（不含 expand/group 行；渲染窗口 rowIndex / ARIA 口径共用一次扫描结果） */
  private computeOrdinals(display: FlatRow[]): { ordinals: number[]; logicalRows: number } {
    const ordinals: number[] = new Array(display.length)
    let ord = 0
    for (let i = 0; i < display.length; i++) {
      ordinals[i] = ord
      if (display[i]!.kind === 'data') ord++
    }
    return { ordinals, logicalRows: ord }
  }

  /** 展示集结构元数据：行键 → 数据行序 / 扁平滚动序；只在 visibleFlat 重建时计算一次 */
  private computeDisplayMetadata(display: FlatRow[], rowKey: string, ordinals: number[]): TableDisplaySnapshot {
    const rowIndexByKey = new Map<string, number>()
    const flatIndexByKey = new Map<string, number>()
    const keysByIndex: string[] = []
    const keys: string[] = []
    // 行号坐标起点：windowed = 切片绝对行号；infinite = 累计装载偏移（淘汰不重新编号）
    const offset = this.dataRowStartIndex()
    for (let index = 0; index < display.length; index++) {
      const flat = display[index]!
      if (flat.kind !== 'data') continue
      const key = rowKeyValue(flat.row, rowKey)
      const absolute = ordinals[index]! + offset
      if (!rowIndexByKey.has(key)) rowIndexByKey.set(key, absolute)
      if (!flatIndexByKey.has(key)) flatIndexByKey.set(key, this.windowedOn() ? absolute : index)
      if (keysByIndex[absolute] === undefined) keysByIndex[absolute] = key
      keys.push(key)
    }
    return { fingerprint: keys.join('\u0001'), rowIndexByKey, flatIndexByKey, flatCount: display.length, keysByIndex }
  }

  /**
   * 展示集重建（诊断计数点）：visibleFlat + 序号前缀 + 数据行数一次算齐并落缓存。
   * update 全量渲染与滚动帧（displayWithCache 未命中时）都经此入口，visibleBuilds
   * 语义 = 「visibleFlat 全量执行次数（签名缓存命中不计）」。
   */
  private computeVisible(
    sorts: SortState[],
    rowKey: string,
    roots: Array<Record<string, unknown>>,
    groupBy: string,
    expanded: Set<string>,
  ): { display: FlatRow[]; ordinals: number[]; logicalRows: number } {
    tableRenderDiagnostics.visibleBuilds++
    const flat = this.flatWithCache(sorts, rowKey, roots, groupBy)
    const display = this.visibleFlat(flat, expanded, rowKey)
    return { display, ...this.computeOrdinals(display) }
  }

  /**
   * 展示集（带缓存）：签名（数据/排序/筛选/分组/展开/分页/列，同 flatCacheSignature）一致
   * 时直接复用上次结果——虚拟滚动帧只做窗口切片，不重跑 O(总量) 的过滤切片 / 可见性过滤 /
   * 序号扫描（此前每个滚动帧全量重算）。签名在 computeDisplayRoots 可能钳制 current
   * 之后重取，保证缓存键与钳制后的属性基准一致。
   */
  private displayWithCache(
    sorts: SortState[],
    rowKey: string,
    groupBy: string,
    expanded: Set<string>,
  ): { display: FlatRow[]; ordinals: number[]; logicalRows: number } {
    if (this.visibleCache && this.visibleCache.key === this.flatCacheSignature(groupBy)) {
      return this.visibleCache
    }
    const { roots } = this.computeDisplayRoots()
    const vis = this.computeVisible(sorts, rowKey, roots, groupBy, expanded)
    this.visibleCache = { key: this.flatCacheSignature(groupBy), ...vis }
    return this.visibleCache
  }

  /** 全量渲染完成后落定渲染状态（快路径判定的基准）。三个渲染出口（loading/empty/常规）都要调用 */
  private settleRenderState(): void {
    this.renderState = { sig: this.renderSignature(), selection: this.getAttr('selected', '') }
  }

  /**
   * 选择局部补丁：只同步受影响行的 `data-selected` / 复选框态与表头全选态，
   * 不重建整表——行节点身份保持（编辑器/焦点/滚动位置天然不丢），O(渲染行数) 而非 O(总量)。
   * 仅当渲染签名一致（除 selected 外的输入零变化）时由 update() 调用。
   */
  private patchSelection(nextAttr: string): void {
    const state = this.renderState
    if (!state) return
    const prevSet = new Set(state.selection.split(',').filter(Boolean))
    const nextSet = new Set(nextAttr.split(',').filter(Boolean))
    state.selection = nextAttr
    const body = this.shadow.querySelector('tbody')
    if (body) {
      for (const tr of body.querySelectorAll<HTMLTableRowElement>('tr[data-key]')) {
        const key = tr.getAttribute('data-key') ?? ''
        const now = nextSet.has(key)
        if (prevSet.has(key) === now) continue
        tr.setAttribute('data-selected', String(now))
        const box = tr.querySelector<HTMLInputElement>('.check-cell input')
        if (box) box.checked = now
      }
    }
    this.syncHeaderSelectAll(nextSet)
  }

  /** 表头全选态同步（多选档；与 buildCheckAllTh 同一口径：按当前 flat 判定） */
  private syncHeaderSelectAll(next: Set<string>): void {
    if (!this.hasAttr('checkable') || this.selectionSingle()) return
    const input = this.shadow.querySelector<HTMLInputElement>('thead input[type="checkbox"]')
    if (!input) return
    const flat = this.flatCache?.flat ?? []
    const rowKey = this.getAttr('row-key', 'key')
    input.checked = flat.length > 0 && flat.every((f) => next.has(rowKeyValue(f.row, rowKey)))
  }

  /** 宿主 aria-label → 内部 table 可访问名（grid 语义与原生 table 均支持命名）。
      表题请用 caption 属性 / caption 插槽（见 caption.ts）——caption 提供结构化的程序化
      表题（HTML-AAM 优先于 aria-label 作为 accessible name 来源）；aria-label 作显式覆盖兜底。
      缺省不写（不伪造内置文案）。只写 table，表头/单元格 role 链不受影响。 */
  private syncHostAriaLabel(): void {
    const table = this.shadow.querySelector('table')
    if (!table) return
    const label = this.getAttribute('aria-label')?.trim()
    if (label) table.setAttribute('aria-label', label)
    else table.removeAttribute('aria-label')
  }

  /** 表题槽内容变化 → 同步 caption 可见性（bind 时的具名监听，断连重绑幂等） */
  private onCaptionSlotChange = (): void => {
    syncTableCaption(this)
  }

  protected override update(): void {
    // RTL 判定钩子（置于 wrap 早退之前：首渲染前的 dir 写入也随首帧落盘；dir 变化经 observedAttributes 再入 update）
    this.toggleAttribute('data-rtl', isRtl(this))
    // 首渲染 / 水合前防护：核心节点引用（wrap 等）在 bind() 之前尚未缓存——插件 setup 在首渲染前写
    // property、或宿主在 append 前赋值 property 时，保留待渲染意图交由后续 update 落地（首帧仍全量）。
    if (!this.wrap) {
      this.forceFullRender = true
      return
    }
    // 可访问名独立于渲染输入：必须在增量快路径之前同步（否则仅改 aria-label 会被快路径吞掉）。
    this.syncHostAriaLabel()
    // 表题同步走独立通道（attributeChangedCallback('caption') + 首渲染一次）——不挂在 update
    // 高频路径：syncTableCaption 有 shadow DOM 写入（slot fallback），高频繁写会与渲染管线互相驱动
    // 增量渲染快路径：渲染签名一致（除 selected / aria-label 外的输入零变化）时免 O(总量) 扁平化/
    // 汇总重算与整表 DOM 重建——仅 selected 变化走行级局部补丁，完全无变化直接 no-op。
    // 万级数据下「切换选择」从 O(总量) 扁平化 + 全表重建降为 O(渲染行数) 补丁。
    const selectedAttr = this.getAttr('selected', '')
    // data 变更不进渲染签名（renderSignature 排除，见该处注释）：签名一致但 dataDirty
    // 时同样回落全量重渲（快路径条件含 !this.dataDirty）；全量渲染出口统一清除标记，
    // 防止下一轮 update 误判全量。宁可多渲，不可漏渲。
    if (
      !this.forceFullRender &&
      !this.dataDirty &&
      this.renderState &&
      this.renderSignature() === this.renderState.sig
    ) {
      this.hideCellTooltip()
      // 与全量渲染同语义：任一轮 update 都完整退出进行中的编辑（settleEdit：移除编辑器/
      // 还原单元格内容/清 data-editing 标记/刷新操作列），不触行重建
      this.editCap?.settleEdit()
      if (this.renderState.selection !== selectedAttr) this.patchSelection(selectedAttr)
      return
    }
    this.forceFullRender = false
    this.dataDirty = false
    // 新一轮全量渲染：作废在途分批渲染代次（rAF 句柄取消 + 代次 bump 双保险）——
    // tbody 即将被稳定清空，陈旧分批帧不得再往旧 tbody 追加行
    this.cancelRenderChunk()
    // 单元格溢出提示浮层：重渲染（滚动/数据变化/排序等）时先隐藏（无孤儿浮层）
    this.hideCellTooltip()
    // 外部重渲染（data/sort/selected 等变化）时先静默取消进行中的编辑（委托 edit 能力），
    // 防止编辑 DOM 被整体重建静默销毁
    this.editCap?.settleEdit()
    this.parse()
    // 密度档位归一化：仅触发非法值告警副作用；档位视觉纯 CSS（:host([size]) 选择器），
    // 非法值不匹配任何档位选择器 → 自然回落 medium 默认
    const sizeRaw = this.getAttr('size', 'medium')
    if (!normalizeSizeStrict(sizeRaw, THREE_SIZES, 'medium').isValid) warnInvalidSize(sizeRaw)
    // 编辑能力未 import 但检测到 editable/actions 配置 → dev 告警（同值去重）
    this.warnEditCapability()
    const head = this.shadow.querySelector('thead')
    const body = this.shadow.querySelector('tbody')
    if (!head || !body) return
    // 导出工具栏（与行数据无关，loading/empty 也要在场）
    this.renderToolbar()
    // 行拖拽与虚拟滚动不兼容：虚拟模式仅渲染窗口行，静默降级并 dev 告警一次
    if (this.hasAttr('row-draggable') && this.isVirtual()) warnRowDragVirtual()
    // render-chunk 与虚拟滚动同开：虚拟即窗口渲染，分批不适用——告警一次并忽略
    if (this.isVirtual() && this.renderChunkSize() > 0 && !this.renderChunkVirtualWarned) {
      this.renderChunkVirtualWarned = true
      devWarn('[oas-table] render-chunk 与 height（虚拟滚动）同开：虚拟滚动本身即窗口渲染，render-chunk 已忽略')
    }

    const rowKey = this.getAttr('row-key', 'key')
    const selected = this.getAttr('selected', '').split(',').filter(Boolean)
    const expanded = new Set(this.getAttr('expanded', '').split(',').filter(Boolean))

    // 过滤 + 分页切片统一走 computeDisplayRoots（虚拟滚动重建路径同源——孪生路径曾
    // 直取 this._data，过滤行复活、分页失效，交叉审运行时复现）
    const { roots, fullRoots, current, pageSize, total, paginationOn } = this.computeDisplayRoots()

    const sorts = this.renderSorts()
    // 分组视图：group-by 在场且无互斥形态时生效（判定统一走 groupByEffective，
    // 与虚拟滚动重建路径同源，防孪生路径漂移）；windowed 下分组不本地执行（groupByEffective 返回 ''）
    const groupBy = this.windowedOn() ? '' : this.groupByEffective()
    // 扁平化（带输入签名缓存）：选择等非 flat 输入变化时复用上次结果，不重跑 O(总量) walk+sort；
    // windowed：flat 直接取已装载切片（不排序/不分组/不递归 children），见 buildWindowedFlat。
    // flat 先行构建入缓存（表头全选态 / summary-scope=page 仍直接消费 flat），
    // 展示集（visibleFlat + 序号前缀）再落签名缓存：滚动帧经 displayWithCache 命中复用
    const flat = this.flatWithCache(sorts, rowKey, roots, groupBy)
    const vis = this.computeVisible(sorts, rowKey, roots, groupBy, expanded)
    const display = vis.display
    this.visibleCache = { key: this.flatCacheSignature(groupBy), ...vis }
    // aria-rowcount 的展示集口径（数据行数，不含 expand/group 行）；windowed 另按 total 全量
    this._logicalRowCount = vis.logicalRows
    // 导出数据集 = 当前展示的数据行（过滤 + 排序 + 分页切片后；虚拟模式取完整展示集合）
    this._exportRows = display.filter((f) => f.kind === 'data').map((f) => f.row)
    const summaryConfigs = this.buildSummaryConfigs()
    // 合计范围：all（默认）= 分页切片前的完整筛选结果总计；page = 当前页小计（原行为）。
    // 非法值回落默认 all（与表意一致）。
    const summaryScopePage = this.getAttr('summary-scope', 'all') === 'page'
    // server / infinite 形态 scope=all 且宿主提供 summary-values → 宿主全量合计值权威，
    // 跳过本地全量扁平化与聚合（对切片/已装载数据聚合是错误结果——这正是原禁用闸门的理由）
    const hostSummaryAll = !summaryScopePage && this.rowsGatedOn() ? this.parseSummaryValues() : null
    // scope=all 的全量 flat 缓存：data/筛选/排序未变时复用，避免选中/翻页/hover 等非数据变化的渲染
    // 重复对全量集合做 walk+sort（虚拟滚动大数据量下这是可见开销）。
    let summaryFlat: FlatRow[]
    if (hostSummaryAll) {
      summaryFlat = []
    } else if (this.windowedOn()) {
      // windowed：合计已禁用（buildSummaryConfigs 返回空）——不做全量扁平化与缓存
      summaryFlat = []
    } else if (summaryScopePage) {
      summaryFlat = flat
    } else if (summaryConfigs.length === 0) {
      // 无任何合计配置：scope=all 的全量扁平化纯浪费（其结果只被合计行消费）——跳过，
      // 不做 O(总量) walk+sort（此前无 summary 的表每次全量渲染都白跑一遍全量扁平化）
      summaryFlat = []
    } else {
      // scope=all 合计是顺序无关聚合（sum/avg/count 不依赖排序），cacheKey 不含 sorts（排序变化不该失效重算）；
      // 但须含 propChannelVersion：property 通道换列定义（filterMatch 等函数字段）会改变过滤命中集，
      // 而 data/filter-values 属性不变——不含版本号会复用陈旧全量 flat 与陈旧汇总值（同 flatCacheSignature）
      const cacheKey = `${this.getAttr('data', '')}||${this.getAttr('filter-values', '')}||${this.propChannelVersion}`
      if (this.summaryFlatCache && this.summaryFlatCache.key === cacheKey) {
        summaryFlat = this.summaryFlatCache.flat
      } else {
        // scope=all 合计是顺序无关的聚合（sum/avg/count 不依赖排序），传空 sorts 跳过排序——只走 O(n) 扁平化
        summaryFlat = this.buildFlat([], rowKey, fullRoots)
        this.summaryFlatCache = { key: cacheKey, flat: summaryFlat }
      }
    }
    // 汇总值缓存：数据/筛选/分组/分页切片未变（flat 来源键一致）且聚合配置未变时复用 computeSummary
    // 结果——选择不参与 sum/avg/count 聚合，仅切换 selected 不重算（scope=all/page 同理）。
    // 宿主 summary-values 通道不经聚合缓存——宿主值属性变化经渲染签名天然失效，直接装配。
    const configsSig = summaryConfigs.map((c) => `${c.key}:${c.type}:${c.label ?? ''}`).join(',')
    let summaryValues: Map<string, string> | null = null
    if (summaryConfigs.length > 0 && (hostSummaryAll || summaryFlat.length > 0)) {
      if (hostSummaryAll) {
        summaryValues = new Map(Object.entries(hostSummaryAll).map(([k, v]) => [k, String(v)]))
      } else {
        const flatSourceKey = summaryScopePage
          ? this.flatCacheSignature(groupBy)
          : `${this.getAttr('data', '')}\u0001${this.getAttr('filter-values', '')}\u0001${this.propChannelVersion}`
        const valuesKey = `${summaryScopePage ? 'page' : 'all'}\u0001${flatSourceKey}\u0001${configsSig}`
        if (this.summaryValuesCache && this.summaryValuesCache.key === valuesKey) {
          summaryValues = this.summaryValuesCache.values
        } else {
          summaryValues = this.computeSummary(summaryConfigs, summaryFlat)
          this.summaryValuesCache = { key: valuesKey, values: summaryValues }
        }
      }
    }

    // 合计行装配数据：条件与下方消费点同口径（同步渲染与分批渲染末帧共用一份，防孪生条件漂移）。
    // 宿主合计值通道不要求 summaryFlat 非空（宿主值权威，数据行为空也可渲染合计行）。
    const summaryRowData =
      summaryConfigs.length > 0 && summaryValues && (hostSummaryAll || summaryFlat.length > 0)
        ? { configs: summaryConfigs, values: summaryValues }
        : null
    const layout = this.computeLayout()
    const virtual = this.isVirtual()
    // 横向虚拟（column-virtual）：列窗口同步 + 不兼容形态降级判定。
    // 窗口在本轮渲染前刷新到最新（scroll 事件驱动 syncColumnWindow 后经此消费）。
    // 暂不兼容：合计行（summary 的跨列合计格与列窗口错位）——降级为普通渲染；
    // server 分组与列虚拟兼容（组行走同一窗口序列，见 buildGroupRow）。
    let colVirtual = false
    if (this.columnVirtualOn() && !this.windowedOn() && summaryConfigs.length === 0) {
      const segs = this.splitColSegments(this.effectiveColumns())
      if (segs) {
        colVirtual = true
        this._colSegments = segs
        this.syncColumnWindow(segs)
      } else {
        this._colSegments = null
        this.warnOnce(
          this.colVirtualWarned,
          'fixed-layout',
          'column-virtual 要求固定列仅出现在两端（left 段 → 非固定段 → right 段）：当前列序穿插，已降级为普通渲染',
        )
      }
    } else {
      this._colSegments = null
      if (this.windowedOn() && this.hasAttr('column-virtual')) {
        this.warnOnce(
          this.colVirtualWarned,
          'windowed',
          'column-virtual 与 windowed 暂不兼容：已降级为普通渲染（column-virtual 已忽略）',
        )
      }
      if (this.columnVirtualOn() && summaryConfigs.length > 0) {
        this.warnOnce(this.colVirtualWarned, 'summary', '合计行（summary）与 column-virtual 暂不兼容：已降级为普通渲染')
      }
    }
    // windowed：跨全量本地操作的配置在场 → dev 告警一次（行为上的跳过已在上游完成）。
    // 嵌套 children 在 windowed 下不拍平（切片即平铺契约）——无论是否带 hasChildren 元数据，
    // 冗余的 children 数组都不会渲染，一律告警提示（不豁免）。
    if (this.windowedOn()) {
      if (
        this.hasAttr('pagination') ||
        this.getAttr('group-by', '') ||
        this.getAttr('filter-values', '') ||
        this._data.some((r) => Array.isArray(r.children) && r.children.length > 0)
      ) {
        this.warnWindowedOpsOnce()
      }
      // 按可视行窗口按需请求（首帧 init / 数据变更后 data；覆盖时静默重置，同 need 去重）。
      // 须在 loading/empty 早退分支之前派发，防止宿主等待初始窗口时组件静默不请求；
      // display 直传与渲染路径共用同一份展示集（abs/flow 记账与窗口投影同源）。
      // 测量同步的延迟补偿位（autoSyncTarget）优先：此刻 live scrollTop 还是旧位，
      // 按它算期望区间会让宿主装载错的片段（随后补偿落位又要重请求一帧）。
      this.requestWindowIfNeeded(this.winInitDone ? 'data' : 'init', display, this.autoSyncTarget ?? undefined)
      this.winInitDone = true
      // merge 列 / span-method 在 windowed 下跳过（跨切片合并与占位行相互腐蚀）——配置在场告警一次
      if (this._spanMethod !== null || this.effectiveColumns().some((c) => c.merge)) {
        this.warnWindowedSpanOnce()
      }
      // 切片越界（window-start + 已装载行数 > total）：宿主给的切片超出全量范围时曾完全静默，
      // 宿主会误以为切片全部生效——显式提示一次（对齐 resource 同款契约，不改变渲染行为）。
      this.warnWindowedSliceOnce()
    }
    // 本地虚拟 × merge 列 / span-method：跳过合并与 windowed 同因（占位行与跨界合并相互腐蚀）——
    // 对齐 windowed 告警先例补旧账（曾完全静默）；仅提示，渲染路径零变化
    if (virtual && !this.windowedOn() && (this._spanMethod !== null || this.effectiveColumns().some((c) => c.merge))) {
      this.warnVirtualSpanOnce()
    }
    // server 行模型 / infinite × print 守卫（与 windowed 同口径）：打印输出仅已装载数据——显式提示一次
    if (this.printModeOn() && this.rowsGatedOn() && !this.serverPrintWarned && !this.infinitePrintWarned) {
      if (this.infiniteOn()) {
        this.infinitePrintWarned = true
        devWarn(INFINITE_PRINT_HINT)
      } else {
        this.serverPrintWarned = true
        devWarn(SERVER_PRINT_HINT)
      }
    }
    // row-auto-height：能力未注册 → 显式提示（opt-in 请求不静默忽略）
    this.warnAutoHeightConfigOnce()
    // server 行模型：状态驱动的取数请求（首载/翻页/排序/过滤）——须在 loading/empty 早退
    // 分支之前派发（复刻 windowed 先例顺序：否则空数据首载静默不发请求）
    // ⚠ 页码重置嵌套重入依赖「此处之前无早退」：syncServerRows 内排序/过滤触发的
    // setAttribute('current','1') 会同步驱动一次嵌套 update，由嵌套这次以新口径派发请求——
    // 若在此调用点之前新增任何早退 return，嵌套重入链断裂，server 请求会被静默丢弃（改动需复核）
    this.syncServerRows()
    // infinite：请求接线（init/sort/filter/paginate 重置装载；与 serverOn 互斥——两判定
    // 各自早退，同一调用点双接线不双派）
    this.syncInfiniteRows()
    // server 行模型失败条同步：必须在 syncServerRows 之后——同一次更新内新派发的请求会
    // 清掉 serverError（翻页/排序/过滤新请求在途），挪序前错误条要等下一次渲染才隐藏
    //（实测：失败态翻页短暂「错误条 + loading 行」共存一帧）。所有渲染出口都覆盖：
    // loading/empty 早退分支（本方法之后）与常规路径都经过此处
    this.syncRowsErrorBar()
    // table-layout：fixed/auto 透传 table 元素（列宽定宽场景配 fixed；缺省/非法不写——浏览器 auto 基线）
    const tableLayout = this.getAttr('table-layout', '')
    const tableEl = this.shadow.querySelector('table')
    if (tableEl) {
      if (tableLayout === 'fixed' || tableLayout === 'auto') tableEl.style.tableLayout = tableLayout
      else tableEl.style.removeProperty('table-layout')
    }
    // column-virtual：colgroup 逐列声明宽（前置列 + 全部叶子列 + 展开列）——
    // 必须配 table-layout:fixed（auto 布局会把 col 宽当「建议」忽略，总宽塌缩无法横向滚动）
    if (colVirtual && tableEl) {
      tableEl.style.tableLayout = 'fixed'
      tableEl.querySelector('colgroup')?.remove()
      const cg = document.createElement('colgroup')
      if (this.rowDragEnabled()) {
        const c = document.createElement('col')
        c.style.width = `${DRAG_CELL_WIDTH}px`
        cg.appendChild(c)
      }
      if (this.hasAttr('checkable')) {
        const c = document.createElement('col')
        c.style.width = `${CHECK_CELL_WIDTH}px`
        cg.appendChild(c)
      }
      for (const col of this.effectiveColumns()) {
        const c = document.createElement('col')
        c.style.width = `${columnWidth(col)}px`
        cg.appendChild(c)
      }
      if (this._expandable) {
        const c = document.createElement('col')
        c.style.width = `${EXPAND_CELL_WIDTH}px`
        cg.appendChild(c)
      }
      tableEl.insertBefore(cg, tableEl.firstChild)
    }
    if (virtual) {
      this.wrap!.setAttribute('data-virtual', 'true')
      this.wrap!.style.maxHeight = `${this.tableHeight()}px`
    } else {
      this.wrap!.removeAttribute('data-virtual')
      // max-height：表体限高滚动（数字落 px，CSS 值原样透传；表头吸顶由 th sticky top:0 常规规则承担）。
      // 虚拟 height 优先——虚拟模式限高自管（height 即容器高），max-height 不参与
      const maxHeight = this.getAttr('max-height', '')
      if (maxHeight !== '') {
        this.wrap!.style.maxHeight = /^\d+$/.test(maxHeight) ? `${maxHeight}px` : maxHeight
      } else {
        this.wrap!.style.maxHeight = ''
      }
    }

    // windowed 重渲染前捕获焦点锚点（下方清空 tbody 会连带拆掉聚焦单元格）
    this.captureWindowedFocusAnchor()
    const seqAtSave = this.scrollWriteSeq
    // 测量同步的补偿位在渲染前不可达时（前缀和已变、DOM 仍是旧几何）由补偿计划传入：
    // 以它作为本轮窗口锚（渲染出正确行），帧尾 restoreScrollPosition 再写到真实位置
    const st = this.autoSyncTarget ?? (this.wrap ? this.wrap.scrollTop : 0)
    this.saveScrollPosition(st, this.wrap ? this.wrap.scrollLeft : 0)
    // 动态行高视口在清空任何内容**之前**捕获（清空 tbody/thead 会让容器瞬时塌缩到表头高）
    if (this.autoHeightOn()) this.renderViewportSnap = this.dynamicViewport()
    head.innerHTML = ''
    // 稳定清空：防清空瞬间 scrollTop 被钳回 0（弹跳 scroll 事件会把 windowed 回填 ping 回起点）
    this.stableClearBody(body)
    this.renderPagination(paginationOn, total, pageSize, current)

    const checkable = this.hasAttr('checkable')
    const single = this.selectionSingle()
    // show-header：表头显隐开关（默认 true 现状；false 时 thead 不渲染表头行，
    // 列配置仍作用于数据行对齐；固定列 / 多级表头 / 虚拟滚动各形态统一走此开关）
    const showHeader = this.getAttr('show-header', 'true') !== 'false'
    if (showHeader && this.headerDepth() > 1) {
      // 多级表头：按列树深渲染多行（组列 colspan 合并、叶子列 rowspan 盖到底部）
      const depth = this.headerDepth()
      for (let r = 0; r < depth; r++) {
        const row = document.createElement('tr')
        if (r === 0 && this.rowDragEnabled()) row.appendChild(this.buildDragTh(layout, depth))
        if (r === 0 && checkable) row.appendChild(this.buildCheckAllTh(layout, flat, rowKey, selected, depth, single))
        for (const cell of this.buildHeaderGrid()) {
          if (cell.level !== r) continue
          const th = document.createElement('th')
          th.setAttribute('part', 'header')
          th.rowSpan = cell.rowspan
          th.colSpan = cell.colspan
          if (cell.isLeaf) {
            th.setAttribute('data-key', cell.col.key)
            this.applyColumnOffset(th, cell.col, layout)
            this.fillHeaderCell(th, cell.col)
            if (cell.col.width) th.style.width = cell.col.width
          } else {
            th.classList.add('header-group')
            th.textContent = cell.col.title
          }
          row.appendChild(th)
          // 表头叶子单元格结构槽（组列不进 v1）：append 后调用——宿主钩子里 parentElement 可用
          if (cell.isLeaf) {
            this.runStructuralSlot('headerCell', () =>
              this.structuralCap?.headerCell?.({ el: th, column: cell.col, api: this.structuralApi() }),
            )
          }
        }
        if (r === 0 && this._expandable) {
          const th = document.createElement('th')
          th.className = 'expand-toggle-cell'
          th.rowSpan = depth
          row.appendChild(th)
        }
        head.appendChild(row)
        // 表头行结构槽：多级表头每一行都调用（append 后）
        this.runStructuralSlot('headerRow', () =>
          this.structuralCap?.headerRow?.({ el: row, api: this.structuralApi() }),
        )
      }
    } else if (showHeader) {
      // 扁平表头（单行，向后兼容）；column-virtual 时走窗口序列（占位 colSpan 归并窗口外列）
      const tr = document.createElement('tr')
      if (this.rowDragEnabled()) tr.appendChild(this.buildDragTh(layout, 1))
      if (checkable) tr.appendChild(this.buildCheckAllTh(layout, flat, rowKey, selected, 1, single))
      for (const item of this.columnWindowSequence()) {
        if (!item.col) {
          const ph = document.createElement('th')
          ph.colSpan = item.span
          ph.className = 'col-virtual-placeholder'
          tr.appendChild(ph)
          continue
        }
        const col = item.col
        const th = document.createElement('th')
        th.setAttribute('part', 'header')
        th.setAttribute('data-key', col.key)
        this.applyColumnOffset(th, col, layout)
        this.fillHeaderCell(th, col)
        if (col.width) th.style.width = col.width
        tr.appendChild(th)
        // 表头叶子单元格结构槽：append 后调用（宿主钩子里 parentElement 可用）
        this.runStructuralSlot('headerCell', () =>
          this.structuralCap?.headerCell?.({ el: th, column: col, api: this.structuralApi() }),
        )
      }
      if (this._expandable) {
        const th = document.createElement('th')
        th.className = 'expand-toggle-cell'
        tr.appendChild(th)
      }
      head.appendChild(tr)
      this.runStructuralSlot('headerRow', () => this.structuralCap?.headerRow?.({ el: tr, api: this.structuralApi() }))
    }

    // infinite 已装载行在途追加：全表 loading 让位给底部状态行（首载/装载为空时仍走全表 loading）
    const infiniteFooterLoading = this.infiniteOn() && this.serverLoading && this.infiniteRows.length > 0
    if (this.hasAttr('loading') || (this.serverLoading && !infiniteFooterLoading)) {
      // 稳定清空的垫高在早退出口必须移除——否则空态/loading 下方残留旧表高的大块空白
      body.style.minHeight = ''
      const loadingTr = document.createElement('tr')
      loadingTr.setAttribute('part', 'loading-row')
      const loadingTd = document.createElement('td')
      loadingTd.colSpan = this.columnCount()
      loadingTd.className = 'loading'
      const spin = document.createElement('span')
      spin.className = 'spin'
      const loadingText = this.t('table.loading')
      loadingTd.append(spin, document.createTextNode(loadingText))
      loadingTr.appendChild(loadingTd)
      body.appendChild(loadingTr)
      // loading 行结构槽：默认行结构装配后调用（宿主可改行结构/内容；未注册零调用零漂移）
      this.runStructuralSlot('loading', () =>
        this.structuralCap?.loading?.({ el: loadingTr, text: loadingText, api: this.structuralApi() }),
      )
      this.applyGridSemantics()
      this.applyRowAriaSemantics()
      this.settleRenderState()
      return
    }

    // windowed：display 为空只说明「可视区间尚未装载」（total>0，全量意义上数据存在）——
    // 渲染全量占位而非空态文案（空态文案会在宿主尚未回填时误导用户）
    if (display.length === 0 && !this.windowedOn()) {
      // 稳定清空的垫高在早退出口必须移除（同 loading 分支）
      body.style.minHeight = ''
      const emptyTr = document.createElement('tr')
      const emptyTd = document.createElement('td')
      emptyTd.colSpan = this.columnCount()
      emptyTd.className = 'empty'
      // 空态富内容插槽（slot="empty"）优先于 empty-text / 内置文案
      const slotContent = this.emptySlotContent()
      if (slotContent) emptyTd.appendChild(slotContent)
      else emptyTd.textContent = this.getAttr('empty-text', this.t('table.empty'))
      emptyTr.appendChild(emptyTd)
      body.appendChild(emptyTr)
      // 空态结构槽：默认内容装配后调用（宿主可清空 el 全自定义；未注册零调用零漂移）
      this.runStructuralSlot('empty', () => this.structuralCap?.empty?.({ el: emptyTd, api: this.structuralApi() }))
      this.applyGridSemantics()
      this.applyRowAriaSemantics()
      this.settleRenderState()
      return
    }

    if (virtual) {
      if (this.windowedOn()) {
        // windowed：行虚拟窗口在全量（total）上计算，已装载切片按绝对行号铺位（未装载区域占位留白）
        this.renderWindowedBody(body, display, rowKey, selected, expanded, layout, st)
      } else {
        this.renderVirtualBody(body, display, rowKey, selected, expanded, layout, st)
      }
    } else {
      // span-method 占用表按渲染轮重置（显式 span 的跨行/跨列覆盖关系仅本轮有效）
      this._spanCovered.clear()
      let chunk = this.renderChunkSize()
      // print 媒体旁路：打印/打印预览是单次快照，分批渲染只落首帧 chunk 行——打印可能缺行。
      // print 下强制全量同步渲染（与行/列窗口「print 恒全量」同口径，见 printModeOn），
      // 进入时 matchMedia change 触发的重渲染已先经 update 头部 cancelRenderChunk 作废在途代次；
      // 退出 print（screen）后本旁路自然失效，回到 render-chunk 分批配置。
      if (this.printModeOn()) chunk = 0
      if (chunk > 0 && typeof requestAnimationFrame === 'function') {
        // 分批渲染（时间切片）：首帧 chunk 行同步落位，其余行经 rAF 逐帧追加直至完整。
        // 合计行 / infinite 底部状态行 / merge 列归并随末帧落位（merge 需要完整连续行序列）。
        // 环境无 rAF（SSR 快照类场景）时不分批，一轮铺完——与全量同步渲染同结果。
        // 滚动位目标：优先继承上一轮未落位的目标（连续渲染——排序写 sort-key /
        // sort-order 两轮：首轮把 tbody 清空后实时 scrollTop 已被钳到可达上界，次轮从实时值
        // 起读会丢掉用户原位置）。继承条件：期间无更新的主动写入、无用户手势滚动，且实时位只
        // 应是「被钳制向下」（clamp 只会让 scrollTop 变小；实时位更大 = 期间另有外部写入，
        // 继承目标已失效）。
        const carried = this.chunkScrollTarget
        const carryValid =
          carried !== null &&
          carried.seq === this.scrollWriteSeq &&
          carried.userSeq === this.userScrollSeq &&
          st <= carried.top
        const chunkTarget = carryValid
          ? carried
          : { top: st, left: this.wrap ? this.wrap.scrollLeft : 0, seq: seqAtSave, userSeq: this.userScrollSeq }
        this.chunkScrollTarget = chunkTarget
        this.renderChunkedBody(body, display, rowKey, layout, chunk, summaryRowData, chunkTarget)
        if (this.renderChunkRaf !== 0) {
          // 分批进行中：首帧语义立即落位——grid/aria/sticky（aria-rowcount 首帧
          // 即写全量，读屏行数与最终一致）+ 焦点恢复 + 渲染状态落定（分批期间 selected
          // 变化仍走行级补丁快路径）。稳定清空的垫高保留到末帧（首帧只铺 chunk 行），
          // 合计/底部行、merge 归并与滚动位恢复随末帧落位（见 renderChunkedBody 的 finish /
          // 末帧 restoreScroll）。首帧不写滚动位：此时可达上界只到 chunk 行高，
          // 写回保存位只会被钳到中部——正确位置等末帧内容完整后一次落位。
          this.applyGridSemantics()
          this.applyRowAriaSemantics()
          this.applyStickyRows()
          this.restoreWindowedFocusAnchor(this.autoSyncUpdate)
          this.settleRenderState()
          return
        }
        // display 行数 ≤ chunk：一轮铺完（merge 归并已落位），落入下方统一尾程
      } else {
        const rowInfos: { tr: HTMLTableRowElement; kind: string }[] = []
        // windowed：事件 rowIndex / 条纹等按绝对行号（windowStart 起）；infinite：累计装载坐标
        //（淘汰不重新编号）；其余从 0 起——与展示集快照 / ARIA 同一坐标
        let dataIndex = this.dataRowStartIndex()
        for (let i = 0; i < display.length; i++) {
          const f = display[i]!
          const tr =
            f.kind === 'expand'
              ? this.buildExpandRow(f)
              : f.kind === 'group'
                ? this.buildGroupRow(f, layout)
                : this.buildRow(f, i, rowKey, selected, expanded, layout, dataIndex)
          if (f.kind === 'data') {
            const idx = dataIndex
            dataIndex++
            rowInfos.push({ tr, kind: f.kind })
            body.appendChild(tr)
            // 数据行结构槽：行挂入 tbody 后调用（宿主钩子里 parentElement 可用）
            this.structuralBodyRow(tr, f.row, idx)
            // 树形懒加载占位行（client × hasChildren 待装载；windowed 宿主通道守卫在方法内）。
            // 占位行以 kind='lazy' 进 rowInfos——merge 归并组在占位行处 flush（复审 Important-2：
            // 不进 rowInfos 时 rowspan 会盖住占位行、后续行 td 被 remove 导致列错位）
            const lazyTr = this.maybeAppendLazyRow(body, f, expanded, rowKey)
            if (lazyTr) rowInfos.push({ tr: lazyTr, kind: 'lazy' })
          } else {
            rowInfos.push({ tr, kind: f.kind })
            body.appendChild(tr)
          }
        }
        // 合并单元格：对 merge 列后处理连续相同值行（虚拟模式不合并；windowed/server 行模型
        // 与 infinite 已装载数据同样跳过——跨界 rowspan 语义不确定，见 WINDOWED_SPAN_HINT /
        // SERVER_SPAN_HINT / INFINITE_SPAN_HINT）
        this.applyMergePostProcess(rowInfos)
      }
    }

    if (summaryRowData) {
      body.appendChild(this.buildSummaryRow(summaryRowData.configs, summaryRowData.values, layout))
    }
    // infinite 底部状态行（在途 loading /「已到底」提示）：追加在已装载行（及合计行）之后
    this.appendInfiniteFooterRow(body, this.columnCount())
    // 稳定清空的垫高完成使命（渲染已铺满），移除以免干扰后续布局
    body.style.minHeight = ''
    // 网格导航语义与 tabindex（须在行渲染后应用：editable 单元格的 tabindex=0 在此收归 -1，
    // 保证「表格单停靠点 + 方向键漫游」；重渲染后角色/tabindex 随新 DOM 重建）
    this.applyGridSemantics()
    // roving：非 grid 形态手柄收敛为单一 Tab 停靠点（重渲染重建手柄后重收敛）
    this.applyHandleRovingTabindex()
    // aria-rowcount / aria-rowindex（windowed 全量口径；与行渲染后的绝对数据行号同步）
    this.applyRowAriaSemantics()
    // 吸顶行：为前 N 行写入 data-sticky 与 top 偏移（依赖已铺好的表头/行测量高度）
    this.applyStickyRows()
    // windowed 切片重渲染后按锚点恢复焦点（行仍在窗口内才恢复，不回退切片首行）；
    // 非滚动帧（宿主回填 update）路径：保留 focus + scrollIntoView，保证锚行可见。
    // 测量同步触发的 update 用滚动帧口径（preventScroll）：scrollIntoView 会把视口/页面
    // 拉回焦点格，与刚恢复的锚定 scrollTop 互相打架（二轮交叉审 I-4）
    this.restoreWindowedFocusAnchor(this.autoSyncUpdate)
    // innerHTML 清空曾触发浏览器把 scrollTop 钳回 0；内容（含占位）已铺满后恢复原滚动位置
    // 帧内若有更新的主动写入（键盘导航 / 程序化滚动），新写入优先——旧值不回写。
    // 分批渲染留下的继承目标（未落位的滚动位）优先：连续渲染可能已把实时位置钳制
    //（如分批中途数据变少改走全量同步，或上一轮分批被取消），实时值不再代表用户位置。
    const carriedScroll = this.chunkScrollTarget
    const carryUsable =
      carriedScroll !== null &&
      carriedScroll.seq === this.scrollWriteSeq &&
      carriedScroll.userSeq === this.userScrollSeq &&
      st <= carriedScroll.top
    if (this.wrap) {
      if (carryUsable) this.restoreScrollPosition(carriedScroll.seq, carriedScroll.top, carriedScroll.left)
      else this.restoreScrollPosition(seqAtSave, st, this.wrap.scrollLeft)
    }
    this.chunkScrollTarget = null
    // 全量渲染完成：落定渲染状态（此后仅 selected 变化可走局部补丁快路径）
    this.settleRenderState()
  }

  /**
   * 外部数据分页总行数（`total` 属性，服务端分页场景）：带合法非负数字时生效——`data` 视为
   * 宿主已切好的当前页数据，组件不再内部分页切片，总数直通分页器（页数按 total/pageSize 推导，
   * 越界 current 同样钳制写回）。排序/列过滤仍作用于当前页数据（服务端排序/过滤由宿主监听
   * oas-sort-change / oas-filter-change 自行处理）。返回 null = 未启用外部总数（内部切片模式）：
   * 属性缺席、空串、非数字或负数一律回落。
   */
  private externalTotal(): number | null {
    const raw = this.getAttr('total', '').trim()
    if (raw === '') return null
    const n = Number(raw)
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null
  }

  /**
   * 过滤 + 分页切片（update 与虚拟滚动重建共用——孪生路径必须同口径）：
   * 顶层行先过滤（filter-values），分页开启时先全局排序再切片当前页。
   * 返回分页元数据（renderPagination 用）与分页前完整集合（summary-scope=all 用）。
   * 薄壳：读属性 → 调数据层纯函数（`data/table/model`，与 headless 公开面同一实现）。
   * 副作用（current 超页钳制的 setAttribute 写回）留在壳层——纯函数只返回 clamped 建议值。
   */
  private computeDisplayRoots(): {
    roots: Array<Record<string, unknown>>
    fullRoots: Array<Record<string, unknown>>
    current: number
    pageSize: number
    total: number
    paginationOn: boolean
  } {
    // server 行模型判定：windowed 在场时也必须先跑一次（互斥告警在此出口；生效分支见下）
    const serverRows = this.getAttr('row-model', '') === 'server' ? this.serverOn() : false
    // windowed：data 即宿主切好的绝对行窗口切片——本地过滤/排序/分页切片一律不执行
    if (this.windowedOn()) return this.computeDisplayRootsWindowed()
    // infinite：渲染数据 = 已装载缓冲（宿主经 data 替换写 / appendRows 追加维护）——
    // 本地过滤/排序/分页切片整体跳过（取数责任在宿主游标链，与 server 同为「全有或全无」）。
    // data 替换写（ACC 置 bufferStale）在此同步进缓冲：重置缓冲后 cursor/到底信号一并清位。
    if (this.infiniteOn()) {
      if (this.infiniteBufferStale) {
        this.infiniteRows = [...this._data]
        // data 替换 = 重新装载：累计计数随缓冲重置（上界裁剪按新缓冲内容执行）
        this.infiniteLoadedCount = this.infiniteRows.length
        this.infiniteCursor = undefined
        this.infiniteHostEnded = false
        this.infiniteBufferStale = false
        this.trimInfiniteBuffer(false)
      }
      return {
        roots: this.infiniteRows,
        fullRoots: this.infiniteRows,
        current: 1,
        pageSize: Math.max(1, this.infiniteRows.length),
        total: this.infiniteRows.length,
        paginationOn: false,
      }
    }
    const result = computeDisplayRootsModel({
      data: this._data,
      columns: this._columns,
      filterValues: this.parseFilterValues(),
      sorts: this.resolveSorts(),
      pagination: this.hasAttr('pagination')
        ? {
            current: this.getAttr('current', '1'),
            pageSize: this.getAttr('page-size', '10'),
            // 外部总数（服务端分页）：total 属性在场时 data 已是当前页切片（null = 内部切片模式）
            total: this.externalTotal() ?? undefined,
          }
        : null,
      serverModel: serverRows,
    })
    // 超页钳制写回（setAttribute 同步触发嵌套 update——与原内联实现同时序：均在外层本轮
    // DOM 渲染之前、且嵌套读到的已是新值）
    if (result.clamped) this.setAttribute('current', String(result.clampedCurrent))
    return {
      // 组件消费口径：roots = 当前页切片；fullRoots = 过滤后全量（未切片）
      roots: result.pageRows,
      fullRoots: result.fullRoots,
      current: result.clampedCurrent,
      pageSize: result.pageSize,
      total: result.total,
      paginationOn: result.paginationOn,
    }
  }

  /**
   * windowed 模式的展示根集：data 原样透传为根集——本地过滤/排序/分页切片一律不执行
   * （在部分数据上执行会得到错误结果，由宿主监听事件自行处理全量数据）。
   * total（全量行数）直通分页器：pagination UI 保留为宿主服务端分页的控制条
   * （翻页派发 oas-page-change，宿主回填新窗口切片），仅做 current 越界钳制写回。
   * 保留在壳层（windowed 切片语义不进纯函数），页尺寸/页码归一化与页数推导复用 model 工具。
   */
  private computeDisplayRootsWindowed(): {
    roots: Array<Record<string, unknown>>
    fullRoots: Array<Record<string, unknown>>
    current: number
    pageSize: number
    total: number
    paginationOn: boolean
  } {
    const paginationOn = this.hasAttr('pagination')
    const pageSize = normalizePageSize(this.getAttr('page-size', '10'))
    let current = normalizeCurrent(this.getAttr('current', '1'))
    const total = this._winMode.total
    if (paginationOn) {
      const pageCount = pageCountOf(total, pageSize)
      if (current > pageCount) {
        current = pageCount
        this.setAttribute('current', String(current))
      }
    }
    return { roots: this._data, fullRoots: this._data, current, pageSize, total, paginationOn }
  }

  /** 分页器挂载：开启分页时在 .pagination 容器放入 oas-pagination（复用现有分页组件），
      翻页/改页大小 → 写回 current/page-size 并派发 page-change（宿主可接服务端分页） */
  private renderPagination(enabled: boolean, total: number, pageSize: number, current: number): void {
    const holder = this.shadow.querySelector('.pagination')
    if (!holder) return
    holder.innerHTML = ''
    if (!enabled) return
    const p = document.createElement('oas-pagination')
    p.setAttribute('total', String(total))
    p.setAttribute('page-size', String(pageSize))
    p.setAttribute('current', String(current))
    p.addEventListener('oas-change', (e) => {
      const d = (e as CustomEvent).detail
      const page = typeof d?.page === 'number' ? d.page : current
      const size = typeof d?.pageSize === 'number' ? d.pageSize : pageSize
      if (size !== pageSize) this.setAttribute('page-size', String(size))
      if (page !== current) this.setAttribute('current', String(page))
      this.emit('page-change', { page, pageSize: size })
    })
    holder.appendChild(p)
    // 分页器结构槽：默认分页器装配后调用（宿主可替换/增强；未注册零调用零漂移）。
    // pageCount 与内置钳制同口径（pageCountOf，至少 1）
    this.runStructuralSlot('pagination', () =>
      this.structuralCap?.pagination?.({
        el: p,
        current,
        pageCount: pageCountOf(total, pageSize),
        total,
        pageSize,
        api: this.structuralPaginationApi(),
      }),
    )
  }

  /** 渲染一行数据（非虚拟模式逐行调用；虚拟模式仅窗口内行调用）。
      dataIndex 为数据行序（span-method 的 rowIndex，不含 expand 内容行） */
  private buildRow(
    flat: FlatRow,
    index: number,
    rowKey: string,
    selected: string[],
    expanded: Set<string>,
    layout: { offsets: Map<string, ColumnOffset>; hasFixed: boolean },
    dataIndex = 0,
  ): HTMLTableRowElement {
    const row = flat.row
    const tr = document.createElement('tr')
    tr.className = 'row'
    tr.setAttribute('part', 'row')
    const key = rowKeyValue(row, rowKey)
    tr.setAttribute('data-selected', String(selected.includes(key)))
    tr.setAttribute('data-key', key)
    // 树形懒加载父行已展开且 children 未装载（虚拟模式渲染路径不注入占位行——窗口
    // 几何契约不动），ARIA 层补 aria-busy 让 AT 感知「等待子节点」；非虚拟模式占位行
    // 自身携带 aria-busy，父行标注同语义不冲突。判据与 lazyPendingOf 单点同源
    //（复审 I-1：children 已回填的「保留 hasChildren」合法形态不得永久 busy）
    if (expanded.has(key) && this.isLazyPendingRow(row) && !this.windowedOn()) {
      tr.setAttribute('aria-busy', 'true')
    }
    // 上下文菜单协议：tr → 原始行对象（windowed / infinite 只含渲染中的行，占位行没有条目）
    this.rowByTr.set(tr, row)
    // 绝对数据行号（windowed 为全量绝对行；其余为当前展示集数据行序，0 起，不含 expand/group 行）：
    // oas-cell-click / oas-edit 的 rowIndex 与 ARIA aria-rowindex 共用此单一口径（防两事件坐标系错位）
    tr.setAttribute('data-row-index', String(dataIndex))
    if (this.hasAttr('stripe')) {
      tr.setAttribute('data-stripe', index % 2 === 1 ? 'odd' : 'even')
    }
    // 行 class 钩子：class 挂 tr，并暴露为 ::part token（tr 与该行单元格同步），
    // 宿主页面 CSS 可穿透 Shadow DOM 定制行级样式
    let rowTokens: string[] = []
    if (this._rowClass) {
      const cls = this._rowClass(row, index)
      if (cls) {
        rowTokens = cls.split(/\s+/).filter((t) => /^[A-Za-z_][\w-]*$/.test(t))
        if (rowTokens.length > 0) {
          tr.classList.add(...rowTokens)
          tr.setAttribute('part', `row ${rowTokens.join(' ')}`)
        }
      }
    }
    if (this.rowDragEnabled()) {
      // 行拖拽手柄列（最左；固定列时 left 恒 0，勾选列顺延其宽度）
      const td = document.createElement('td')
      td.className = 'row-drag-cell'
      if (layout.hasFixed) {
        td.setAttribute('data-fixed', 'left')
        td.style.left = '0px'
      }
      td.appendChild(this.buildDragHandle())
      tr.appendChild(td)
    }

    if (this.hasAttr('checkable')) {
      const single = this.selectionSingle()
      const td = document.createElement('td')
      td.className = 'check-cell'
      if (layout.hasFixed) {
        td.setAttribute('data-fixed', 'left')
        td.style.left = `${this.rowDragEnabled() ? DRAG_CELL_WIDTH : 0}px`
      }
      const box = document.createElement('input')
      box.type = single ? 'radio' : 'checkbox'
      box.setAttribute('aria-label', this.t('table.selectRow', { key }))
      box.checked = selected.includes(key)
      if (single) {
        // 单选档：全部走受控写回——点未选行选中、再点已选行取消（原生 radio 点已选项不会自动取消）；
        // 互斥与取消由点选处理器内同步、确定地写全部 radio 的 checked 表达（选中行 true、其余 false）。
        // 不拦截默认激活、不依赖浏览器取消还原：真实浏览器在 click 监听器全部跑完后执行取消还原
        //（会把监听器内写入的 checked 抹回点击前值），且微任务在各监听器之间即冲刷——「监听器内写 +
        // 微任务重断言」压不住还原时序（真实浏览器实抓）；happy-dom 的还原时序又与之不同。
        // 监听器内同步写终态是两环境唯一共同确定的时序。当前选中集实时读属性（不依赖构建期闭包）：
        // 选择局部补丁不重建行，闭包会过期——补丁路径下连点/跨行切换仍按最新选中集计算
        box.addEventListener('click', (e) => {
          // 编辑进行中：先按失焦同语义提交——提交成功继续单选；校验拦截 = 留编辑态 +
          // oas-edit-invalid，preventDefault 拦下 click 默认激活并中止（真实浏览器在监听器
          // 全部跑完后才执行激活，监听器内写 checked 会被激活时序覆盖——与下方「监听器内
          // 同步写终态」同一时序教训；happy-dom 同样尊重 click 的 preventDefault）
          if (this.editCap?.hasActiveEdit() && !this.editCap.submitActiveEdit()) {
            e.preventDefault()
            return
          }
          const current = this.getAttr('selected', '').split(',').filter(Boolean)
          const next = current.includes(key) ? [] : [key]
          this.setAttribute('selected', next.join(','))
          // 同步写终态：本行与其余行一次写齐（不等 update 补丁、不依赖浏览器激活/还原）
          const want = new Set(next)
          for (const radio of this.shadow.querySelectorAll<HTMLInputElement>('.check-cell input[type="radio"]')) {
            radio.checked = want.has(radio.closest('tr')?.getAttribute('data-key') ?? '')
          }
          this.emit('check', { keys: next })
          this.runUpdateAndNotify()
        })
      } else {
        box.addEventListener('change', (e) => {
          e.stopPropagation()
          // 编辑进行中：先按失焦同语义提交（勾选点击引发的编辑器失焦因 relatedTarget 在
          // shadow 内被豁免，提交由本通道承担）——提交成功继续勾选；校验拦截 = 留编辑态 +
          // oas-edit-invalid，还原勾选视觉（原生激活已翻转 checked）并中止，不写 selected、
          // 不触发 update 管线的 settleEdit（合法/非法已输内容均不静默丢弃）
          if (this.editCap?.hasActiveEdit() && !this.editCap.submitActiveEdit()) {
            box.checked = !box.checked
            return
          }
          const next = new Set(this.getAttr('selected', '').split(',').filter(Boolean))
          if (box.checked) next.add(key)
          else next.delete(key)
          this.setAttribute('selected', [...next].join(','))
          this.emit('check', { keys: [...next] })
          this.runUpdateAndNotify()
        })
      }
      td.addEventListener('click', (e) => {
        // WCAG 2.5.8 （审计登记项）：原生 checkbox/radio 视觉 13×13 <24——命中口径为
        // 「整格委托」：点格内空白等效点击选择框（td 高=行高 ≥24、宽 40，有效命中达标）。
        // e.target 已是选择框时走原生流程不重复触发；空白点击合成 click 复用上述既有监听
        // （单选受控写回 / 多选 change 契约零变化）
        if (e.target !== td) return
        box.click()
      })
      td.appendChild(box)
      tr.appendChild(td)
    }
    tr.addEventListener('click', (e) => {
      if (this.hasAttr('checkable')) return
      // 交互宿主（原生控件 / ARIA 交互角色 / 库内交互组件 / data-oas-row-click-ignore 逃生口）
      // 内的点击不触发行选中+重渲染——否则点单元格内嵌 popconfirm 会触发 update() 全量重建 body，
      // 把刚打开的 popconfirm 销毁成默认关闭；自定义组件宿主自身无 role 属性须点名排除
      // （同一清单也约束双击进编辑路径，见 oas-table-interactive.js 的单一事实来源注释）
      const el = e.target as HTMLElement | null
      if (el && el.closest(ROW_INTERACTIVE_EXCLUSION)) return
      // 编辑进行中：本格点击移交编辑交互处置、中止行选中（不写 selected → update 管线的
      // settleEdit 无从拆编辑），不区分可编辑/非可编辑格——
      // · 可编辑格：移交双击进编辑的手工判定（双击 = 提交旧格→切格/拦截；单击 = 不动
      //   编辑态）。含编辑格自身：双击正在编辑的格不得经选中重建拆掉自己的编辑器。
      // · 非可编辑格：点击即按失焦同语义提交（真实浏览器焦点落表内滚动容器——relatedTarget
      //   在 shadow 内，失焦被豁免，提交由点击通道承担；「焦点落 body 由失焦链先行处置」
      //   的前提经真浏览器实测不成立：focusout 豁免 → invalid 零派发）。提交后本次选中手势
      //   冻结（不 toggle、不派 oas-row-click）——编辑期点击的语义归属是「结束编辑」而非
      //   「换选中行」；行选中保持在进入编辑前的状态。同格同值的重复拒绝由 edit-cap 的
      //   lastInvalid 备忘去重（失焦豁免 + 点击补提交对同一非法值只派发一次），外点失焦
      //   场景 editState 已清、hasActiveEdit 为假走不到这里——不重复派发。
      if (this.editCap?.hasActiveEdit()) {
        // 可编辑格：移交双击进编辑的手工判定（双击 = 提交旧格→切格/拦截；单击 = 不动
        // 编辑态）。含编辑格自身：双击正在编辑的格不得经选中重建拆掉自己的编辑器。
        if (el?.closest('td.editable-cell')) return
        // 非可编辑格：点击即按失焦同语义提交——真实浏览器焦点落表内滚动容器（relatedTarget
        // 在 shadow 内），失焦被豁免，提交由点击通道承担（「焦点落 body 由失焦链先行处置」
        // 的前提经真浏览器实测不成立：focusout 豁免 → invalid 零派发）。提交后本次选中手势
        // 冻结（不 toggle、不派 oas-row-click）——编辑期点击的语义归属是「结束编辑」而非
        // 「换选中行」；行选中保持在进入编辑前的状态。失焦链已处置的场景（焦点出组件）
        // editState 已清走不到这里，不存在二次派发。
        this.editCap.submitActiveEdit()
        return
      }
      // 当前选中集实时读属性（不依赖构建期闭包）：选择局部补丁不重建行，闭包会过期——
      // 补丁路径下连点不同行仍按最新选中集累积切换（全量重建路径二者等价）
      const next = new Set(this.getAttr('selected', '').split(',').filter(Boolean))
      if (next.has(key)) next.delete(key)
      else next.add(key)
      this.setAttribute('selected', [...next].join(','))
      this.emit('row-click', { row, key })
      this.runUpdateAndNotify()
    })
    const children = row.children
    // windowed：嵌套 children 属跨全量操作（子行可能不在已装载切片内）→ legacy 忽略不渲染展开钮；
    // windowed × 树形懒装载（切片行带 hasChildren 元数据）：按元数据渲染展开钮，展开交互由宿主控制；
    // client 树形懒加载：行带 hasChildren: true 且 children 未装载 → 同样渲染展开钮
    //（点击展开派发 oas-expand（detail.lazy: true）+ 渲染加载占位行，宿主取数回填 children）
    const hasChildren = this.windowedOn()
      ? row['hasChildren'] === true
      : (Array.isArray(children) && children.length > 0) || row['hasChildren'] === true
    const effCols = this.effectiveColumns()
    // 受控合并（span-method）仅在非虚拟、非 windowed 模式生效：
    // 虚拟模式受定高限制；windowed 下切片边界会与占位行相互腐蚀（见 WINDOWED_SPAN_HINT）
    const useSpan =
      !this.isVirtual() && !this.windowedOn() && !this.serverOn() && !this.infiniteOn() && this._spanMethod !== null
    // 列序列：column-virtual 时 = [左占位 colSpan][窗口列…][右占位 colSpan]（占位项 col=null）；
    // 非 column-virtual = 全列（span 1），行为与旧版完全一致
    const colSeq = this.columnWindowSequence()
    let dataColSeq = 0
    for (let seqIdx = 0; seqIdx < colSeq.length; seqIdx++) {
      const item = colSeq[seqIdx]!
      const col = item.col
      if (!col) {
        // 横向虚拟：窗口外占位格（colSpan 归并，宽度由 colgroup 对应列求和）
        const ph = document.createElement('td')
        ph.colSpan = item.span
        ph.className = 'col-virtual-placeholder'
        tr.appendChild(ph)
        continue
      }
      const colIdx = dataColSeq
      dataColSeq++
      if (useSpan && this._spanCovered.has(`${dataIndex}:${colIdx}`)) continue
      let span: { rowspan: number; colspan: number } | null = null
      if (useSpan) {
        const n = normalizeSpan(this._spanMethod!(row, col, dataIndex, colIdx))
        if (n.rowspan < 1 || n.colspan < 1) continue // 函数声明本格被覆盖 → 不渲染
        if (n.rowspan > 1 || n.colspan > 1) span = n
      }
      const td = document.createElement('td')
      if (rowTokens.length > 0) td.setAttribute('part', `cell ${rowTokens.join(' ')}`)
      if (span) {
        td.rowSpan = span.rowspan
        td.colSpan = Math.min(span.colspan, effCols.length - colIdx)
        // 登记被本格覆盖的格：rowspan 向下延伸 + colspan 向右延伸（本行右邻先行跳过）
        for (let r = dataIndex + 1; r < dataIndex + span.rowspan; r++) {
          for (let c = colIdx; c < colIdx + td.colSpan; c++) this._spanCovered.add(`${r}:${c}`)
        }
        for (let c = colIdx + 1; c < colIdx + td.colSpan; c++) this._spanCovered.add(`${dataIndex}:${c}`)
      }
      this.applyColumnOffset(td, col, layout)
      // 列对齐：显式 align 优先；number/currency 类型默认右对齐（数值列惯例）
      const align = col.align ?? (col.type === 'number' || col.type === 'currency' ? 'right' : undefined)
      if (align) td.className = `align-${align}`
      td.setAttribute('data-col', col.key)
      if (colIdx === 0) {
        // 树形：按层级缩进（indent-size 属性控制每级 px，缺省 24=现状；非法/负值回落默认；
        // 逻辑属性 padding-inline-start，RTL 书写方向正确镜像）
        if (hasChildren || flat.depth > 0) {
          td.style.paddingInlineStart = `${16 + flat.depth * this.indentSizePx()}px`
        }
        // 树形：父行展开/收起按钮
        if (hasChildren) {
          const btn = document.createElement('button')
          btn.className = `toggle${expanded.has(key) ? ' open' : ''}`
          btn.setAttribute('aria-label', this.t('table.expand'))
          btn.setAttribute('aria-expanded', String(expanded.has(key)))
          btn.textContent = '›'
          btn.addEventListener('click', (e) => {
            e.stopPropagation()
            this.toggleExpand(key, !expanded.has(key))
          })
          td.appendChild(btn)
        }
      }
      if (col.actions) {
        // 操作列渲染委托 edit 能力（无 controller 时单元格留空：未 import 编辑能力，actions 静默失效）
        this.editCap?.renderActionCell(td, tr)
      } else if (col.serialNumber) {
        // 序号列（从 1 递增，不受排序/隐藏列影响——按当前可见行当前位置计）
        td.textContent = String(index + 1)
      } else {
        // cellNode 优先渲染返回的 Node/元素（tag/avatar/badge 等富内容），否则纯文本
        const node = this.cellNode(col, row)
        if (node) td.appendChild(node)
      }
      if (col.ellipsis) {
        td.classList.add('cell-ellipsis')
        td.title = this.cellText(col, row)
      }
      // wrap 三态列定义：true=显式换行（cell-wrap）；false=单行截断（复用 cell-ellipsis 纯视觉，
      // 不加 title——悬停提示是 ellipsis 列专有行为）；缺省=不加任何 class（非虚拟渲染零变化，
      // 虚拟模式走 CSS 默认截断规则）
      if (col.wrap === true) {
        td.classList.add('cell-wrap')
        // 虚拟模式下内联定高：display:block 化（见 cell-wrap 规则注释）后 height 才真正钳制
        // 行高，值随 row-height 同源（换行内容超出部分被裁，滚动几何不被撑破）——
        // 但 row-auto-height 模式下恰恰要让内容驱动行高（RO 测量回填的前提），定高豁免
        if (this.wrap?.getAttribute('data-virtual') === 'true' && !this.autoHeightOn()) {
          td.style.height = `${this.rowHeightPx()}px`
        }
      } else if (col.wrap === false) {
        td.classList.add('cell-ellipsis')
      }
      // 单元格装饰链（edit=10 / format=20 / range=30 等按 decorateOrder 排序）：
      // 能力内部自行判定是否命中；未 import 对应能力时链为空，零开销
      tr.appendChild(td)
      for (const decorator of this.cellDecorators) decorator.decorateCell(td, col, row, index)
      // 合并列：在结构钩子改写 td 内容**之前**登记原始显示值——applyRowMerge 的同值判定以此为准
      //（宿主把合并列渲染成图标/包裹文字时 textContent 已不可信，避免静默错合并）
      if (col.merge) MERGE_VALUE.set(td, this.cellText(col, row))
      // 结构槽在最外层（装饰在内、结构在外）：默认内容 + 能力装饰就位后交给宿主包裹/增强
      this.runStructuralSlot('bodyCell', () =>
        this.structuralCap?.bodyCell?.({ el: td, row, rowIndex: dataIndex, column: col, api: this.structuralApi() }),
      )
    }
    if (this._expandable) {
      // 可展开行：行尾展开/收起按钮。rowExpandable 谓词（property 函数通道）返回 false 的行
      // 不渲染展开钮（占位单元格保留，与列对齐不破坏）
      const td = document.createElement('td')
      td.className = 'expand-toggle-cell'
      const expandable = this._rowExpandable === null || this._rowExpandable(row, dataIndex) !== false
      if (expandable && typeof row.expand === 'string' && row.expand.length > 0) {
        const btn = document.createElement('button')
        btn.className = `toggle${expanded.has(key) ? ' open' : ''}`
        btn.setAttribute('aria-label', this.t('table.expand'))
        btn.setAttribute('aria-expanded', String(expanded.has(key)))
        btn.textContent = '›'
        btn.addEventListener('click', (e) => {
          e.stopPropagation()
          // 行内嵌 expand 行占切片内独立视觉槽位（windowed 已支持本地展开）——
          // 不受 _winTree 宿主控制通道影响（该通道只接管树形 toggle）
          this.toggleExpand(key, !expanded.has(key), { embedded: true })
        })
        td.appendChild(btn)
      }
      tr.appendChild(td)
    }
    // 单元格点击 / 行双击（行级手势沿用交互宿主排除清单——按钮/链接/表单控件内不派发，
    // 与 oas-row-click / 双击编辑同一纪律来源）。委托到 tr：命中 td[data-col] 才算数据格
    // （勾选列/行尾展开列无 data-col 不派发）；展开钮点击自带 stopPropagation 不误触。
    tr.addEventListener('click', (e) => {
      const target = e.target as HTMLElement | null
      if (!target) return
      const td = target.closest('td[data-col]')
      if (!td || !tr.contains(td)) return
      if (target.closest(ROW_INTERACTIVE_EXCLUSION)) return
      const column = td.getAttribute('data-col') ?? ''
      const columnIndex = effCols.findIndex((c) => c.key === column)
      if (columnIndex < 0) return
      this.emit('cell-click', { row, column, value: row[column], rowIndex: dataIndex, columnIndex })
    })
    tr.addEventListener('dblclick', (e) => {
      const target = e.target as HTMLElement | null
      if (target && target.closest(ROW_INTERACTIVE_EXCLUSION)) return
      this.emit('row-dblclick', { row, rowIndex: dataIndex })
    })
    if (this.rowDragEnabled()) {
      // 行重排单指针替代（WCAG 2.5.7）：行尾浮出的上移/下移按钮（hover 显形、触屏常显）。
      // 挂到最后一个数据 td 内（td 定位上下文安全——tr{position:relative}+absolute 子元素
      // 会触发 Chromium 表格行布局死循环/渲染毒化，真浏览器实测页面挂起）；
      // tabindex=-1——键盘通道走 Alt+↑/↓（不膨胀 Tab 序）；点击派发同契约 oas-row-reorder
      const hostTd = tr.lastElementChild as HTMLElement | null
      if (hostTd && hostTd.tagName === 'TD') {
        hostTd.classList.add('row-move-host')
        hostTd.appendChild(this.buildRowMoveButtons(key))
      }
    }
    return tr
  }

  // ==================== 单元格上下文菜单协议（oas-cell-context） ====================

  /** 元素 viewport 矩形（宿主可直接拿去算 contextmenu 定位） */
  private rectOf(el: HTMLElement): { x: number; y: number; width: number; height: number } {
    const rect = el.getBoundingClientRect()
    return { x: rect.left, y: rect.top, width: rect.width, height: rect.height }
  }

  /**
   * 右键委托（滚动容器级，重渲染只换 tr）：命中数据行单元格 → 派发 `oas-cell-context`；
   * 命中占位行 → 占位派发（row = null）。**不调用 preventDefault**——无宿主菜单时保留浏览器
   * 原生右键菜单；组行 / 展开行 / 表头不属于单元格上下文（不派发，原生菜单照常）。
   */
  private onBodyContextMenu = (e: MouseEvent): void => {
    // 键盘触发的合成 contextmenu（Shift+F10 / ContextMenu 键，button=0）：按键路径已派发，这里不重复
    if (e.button !== 2) return
    const td = (e.target as HTMLElement | null)?.closest?.('td') as HTMLTableCellElement | null
    const tr = td?.closest('tr') as HTMLTableRowElement | null
    if (!td || !tr) return
    const pointer = { x: e.clientX, y: e.clientY }
    if (tr.classList.contains('row') && td.hasAttribute('data-col')) this.dispatchCellContext(td, tr, pointer)
    else if (tr.classList.contains('spacer')) this.dispatchPlaceholderContext(td, pointer)
  }

  /**
   * 键盘上下文菜单请求：Shift+F10 / ContextMenu 键。焦点须在网格单元格（grid-navigation 的
   * roving tabindex）上；焦点停在容器时按 gridPos 取上一活动格。宿主在事件上 `preventDefault()`
   * 即抑制浏览器原生菜单（避免双菜单）；未接管则不拦截按键默认行为。
   */
  private onCellContextKey = (e: KeyboardEvent): void => {
    if (e.key !== 'ContextMenu' && !(e.key === 'F10' && e.shiftKey)) return
    const active = this.shadow.activeElement as HTMLElement | null
    let cell = active && active.tagName === 'TD' ? (active as HTMLTableCellElement) : null
    if (!cell && this.hasAttr('grid-navigation') && this.gridPos) {
      cell = this.gridCellAt(this.gridPos.row, this.gridPos.col)
    }
    if (!cell || !cell.hasAttribute('data-col')) return
    const tr = cell.closest('tr') as HTMLTableRowElement | null
    if (!tr) return
    if (!this.dispatchCellContext(cell, tr, null)) e.preventDefault()
  }

  /** 数据行单元格的上下文 detail 组装与派发（返回 dispatchEvent 结果：false = 宿主 preventDefault） */
  private dispatchCellContext(
    cell: HTMLTableCellElement,
    tr: HTMLTableRowElement,
    pointer: { x: number; y: number } | null,
  ): boolean {
    const columnId = cell.getAttribute('data-col')
    const columnIndex = columnId === null ? -1 : this.effectiveColumns().findIndex((col) => col.key === columnId)
    const rawIndex = tr.getAttribute('data-row-index')
    const rowKey = tr.getAttribute('data-key')
    const rowIndex = rawIndex !== null && Number.isFinite(Number(rawIndex)) ? Number(rawIndex) : null
    const row = this.rowByTr.get(tr) ?? null
    const anchor = this.rectOf(cell)
    return this.emit(
      'cell-context',
      { rowKey, rowIndex, columnIndex, columnId, cell, row, anchor, pointer, placeholder: false },
      { cancelable: true },
    )
  }

  /** 占位行（windowed 未装载切片 / 虚拟滚动窗口外留白）的上下文 detail：该位置没有渲染中的行 */
  private dispatchPlaceholderContext(cell: HTMLTableCellElement, pointer: { x: number; y: number } | null): boolean {
    const anchor = this.rectOf(cell)
    return this.emit(
      'cell-context',
      {
        rowKey: null,
        rowIndex: null,
        columnIndex: null,
        columnId: null,
        cell,
        row: null,
        anchor,
        pointer,
        placeholder: true,
      },
      { cancelable: true },
    )
  }

  /** 树形缩进每级 px（indent-size 属性；缺省/非法/负值回落 24=历史现状） */
  private indentSizePx(): number {
    const n = Number(this.getAttr('indent-size', '24'))
    return Number.isFinite(n) && n >= 0 ? n : 24
  }

  /** 合并单元格：对 merge 列后处理连续相同显示值的行，首行 rowspan 覆盖、后续行删除该列 td。
      仅合并连续 data 行（expand 内容行插入则断开分组）。按 data-col 属性按 key 查询 td，
      对其它列已删除的 td 免疫（不依赖列位置索引，避免跨列删除导致的索引漂移）。 */
  /**
   * render-chunk 生效判定：合法正整数行数返回该值，否则 0（= 缺省全量同步渲染，零行为漂移）。
   * 缺席 / 空串 / 0 / 负数 / 非数字一律回落全量；正小数向下取整。
   */
  private renderChunkSize(): number {
    const raw = this.getAttr('render-chunk', '').trim()
    if (raw === '') return 0
    const n = Number(raw)
    if (!Number.isFinite(n) || n <= 0) return 0
    return Math.floor(n)
  }

  /** 作废在途分批渲染（新一轮全量渲染 / 断连时调用）：rAF 句柄取消 + 代次 bump 双保险 */
  private cancelRenderChunk(): void {
    this.renderChunkGen++
    if (this.renderChunkRaf) {
      cancelAnimationFrame(this.renderChunkRaf)
      this.renderChunkRaf = 0
    }
  }

  /**
   * merge 列 / span-method 的后处理：全量同步渲染与分批渲染（末帧）共用同口径——
   * gated 形态（windowed/server/infinite 已装载）只告警跳过（跨界 rowspan 语义不确定），
   * 本地全量渲染对 merge 列连续相同值归并（applyRowMerge 需完整连续行序列，
   * 分批渲染只在末帧、全部行入列后调用一次）。
   */
  private applyMergePostProcess(rowInfos: { tr: HTMLTableRowElement; kind: string }[]): void {
    if (this.rowsGatedOn()) {
      if (this._spanMethod !== null || this.effectiveColumns().some((c) => c.merge)) {
        if (this.infiniteOn()) {
          if (!this.infiniteSpanWarned) {
            this.infiniteSpanWarned = true
            devWarn(INFINITE_SPAN_HINT)
          }
        } else if (!this.serverSpanWarned) {
          this.serverSpanWarned = true
          devWarn(SERVER_SPAN_HINT)
        }
      }
    } else if (!this.windowedOn()) {
      this.applyRowMerge(rowInfos)
    }
  }

  /**
   * 分批渲染（render-chunk 时间切片）：首帧同步渲染前 chunk 行，剩余行经 rAF 每帧追加 chunk 行
   * 直至完整。追加只在尾部——滚动位置 / 选择 / 行内编辑不受分批影响；新一轮全量渲染（update
   * 进入时已 cancelRenderChunk）或断连时旧代次作废（句柄取消 + 代次比对，陈旧帧不再追加）。
   * 分组 / 树形 / 展开行随 display 行序列切段（结构槽逐行调用，与全量渲染同口径）。
   * 每批按当时的 selected / expanded 属性快照构建行——分批期间变更选择 / 展开，后续批次按
   * 新值落位（已渲染行走行级补丁快路径，二者不打架）。merge 列归并随末帧一次性后处理
   * （applyMergePostProcess 需要完整连续行序列）；合计行 / infinite 底部状态行亦随末帧落位。
   * 一轮铺完（display 行数 ≤ chunk）时不排 rAF：merge 归并在内部落位（行序列已完整），
   * 合计 / 底部行交调用方统一尾程——与全量同步渲染逐字节一致。
   */
  private renderChunkedBody(
    body: HTMLElement,
    display: FlatRow[],
    rowKey: string,
    layout: { offsets: Map<string, ColumnOffset>; hasFixed: boolean },
    chunk: number,
    summaryRow: { configs: SummaryConfig[]; values: Map<string, string> } | null,
    scroll: { seq: number; userSeq: number; top: number; left: number } | null,
  ): void {
    const gen = this.renderChunkGen
    this.renderChunkStarted = false
    const rowInfos: { tr: HTMLTableRowElement; kind: string }[] = []
    // windowed：事件 rowIndex / 条纹等按绝对行号（windowStart 起）；infinite：累计装载坐标
    //（淘汰不重新编号）——与全量同步路径 / 展示集快照 / ARIA 同口径
    let dataIndex = this.dataRowStartIndex()
    let cursor = 0
    const renderBatch = (): boolean => {
      // 每批读取当时的 selected / expanded 快照：分批期间的变更对后续批次即时生效
      const selectedNow = this.getAttr('selected', '').split(',').filter(Boolean)
      const expandedNow = new Set(this.getAttr('expanded', '').split(',').filter(Boolean))
      const end = Math.min(cursor + chunk, display.length)
      for (let i = cursor; i < end; i++) {
        const f = display[i]!
        const tr =
          f.kind === 'expand'
            ? this.buildExpandRow(f)
            : f.kind === 'group'
              ? this.buildGroupRow(f, layout)
              : this.buildRow(f, i, rowKey, selectedNow, expandedNow, layout, dataIndex)
        if (f.kind === 'data') {
          const idx = dataIndex
          dataIndex++
          rowInfos.push({ tr, kind: f.kind })
          body.appendChild(tr)
          // 数据行结构槽：行挂入 tbody 后调用（宿主钩子里 parentElement 可用；与全量渲染同口径）
          this.structuralBodyRow(tr, f.row, idx)
          // 树形懒加载占位行（分批路径与全量同步路径同口径；windowed 守卫在方法内）；
          // kind='lazy' 进 rowInfos——merge 归并组在占位行处 flush（复审 Important-2）
          const lazyTr = this.maybeAppendLazyRow(body, f, expandedNow, rowKey)
          if (lazyTr) rowInfos.push({ tr: lazyTr, kind: 'lazy' })
        } else {
          rowInfos.push({ tr, kind: f.kind })
          body.appendChild(tr)
        }
      }
      cursor = end
      return cursor >= display.length
    }
    const finish = (): void => {
      // merge 列归并末帧一次性后处理（gated/windowed 告警口径同全量路径）；
      // 合计行 / infinite 底部状态行追加在全部数据行之后（与全量渲染同序）。
      // 仅异步末帧走此出口——一轮铺完（display ≤ chunk）由调用方的统一尾程落位，防双份。
      this.applyMergePostProcess(rowInfos)
      if (summaryRow) body.appendChild(this.buildSummaryRow(summaryRow.configs, summaryRow.values, layout))
      this.appendInfiniteFooterRow(body, this.columnCount())
      // 内容已完整：移除稳定清空的垫高（此后不再需要撑高）
      body.style.minHeight = ''
    }
    /**
     * 末帧滚动位恢复（语义全部落位之后调用，与全量同步路径尾程同次序——语义应用期间
     * 焦点/tabindex 落位可能触发浏览器内部位移，先写会被覆盖）。代次守卫双通道：
     * 分批期间若有更新的主动写入（键盘导航 / 程序化写入）或真实用户手势滚动，用户位优先、
     * 旧值不回写；数据变少时浏览器对越界目标的合法钳制照常接受。
     * 目标对象即 chunkScrollTarget（继承位）：落位即清空，不把目标残留给后续无关渲染。
     */
    const restoreScroll = (): void => {
      if (!scroll) return
      if (this.chunkScrollTarget === scroll) this.chunkScrollTarget = null
      if (!this.wrap || scroll.userSeq !== this.userScrollSeq) return
      this.restoreScrollPosition(scroll.seq, scroll.top, scroll.left)
    }
    if (renderBatch()) {
      // 一轮铺完：只落位 merge 归并（行序列已完整），合计/底部行交调用方统一尾程（防双份）；
      // 滚动位同样交调用方尾程（含继承目标优先口径），此处不写
      this.applyMergePostProcess(rowInfos)
      return
    }
    const step = (): void => {
      if (gen !== this.renderChunkGen) return // 代次作废（新一轮渲染 / 断连）：陈旧帧不再追加
      this.renderChunkRaf = 0
      let first = false
      if (!this.renderChunkStarted) {
        this.renderChunkStarted = true
        first = true
      }
      const done = renderBatch()
      // 末帧先落合计/底部行并拆垫高（DOM 完整后语义才落位，与全量同步路径同次序）
      if (done) finish()
      // 新追加行的 grid / aria / sticky 语义逐帧落位（aria-rowcount 首帧已写全量，此处补行序号）。
      // 仅 sticky 测量按需跳帧：applyStickyRows 内含 offsetHeight 强制布局测量，而表头高在
      // 分批追行期间不变 → scrollPadding 无需逐帧重测重写（首帧落位 + 末帧复核 + sticky-rows>0
      // 时新增 sticky 行仍需逐帧）
      this.applyGridSemantics()
      this.applyHandleRovingTabindex()
      this.applyRowAriaSemantics()
      if (first || done || this.stickyRowCount() > 0) this.applyStickyRows()
      if (done) restoreScroll()
      else this.renderChunkRaf = requestAnimationFrame(step)
    }
    this.renderChunkRaf = requestAnimationFrame(step)
  }

  private applyRowMerge(rows: { tr: HTMLTableRowElement; kind: string }[]): void {
    for (const col of this.effectiveColumns()) {
      if (!col.merge) continue
      let group: { td: HTMLTableCellElement; value: string }[] = []
      const flush = () => {
        if (group.length > 1) {
          group[0]!.td.rowSpan = group.length
          for (let i = 1; i < group.length; i++) group[i]!.td.remove()
        }
        group = []
      }
      for (const { tr, kind } of rows) {
        if (kind !== 'data') {
          flush()
          continue
        }
        const td = tr.querySelector<HTMLTableCellElement>(`td[data-col="${col.key}"]`)
        if (!td) {
          flush()
          continue
        }
        const value = MERGE_VALUE.get(td) ?? td.textContent ?? ''
        if (group.length > 0 && group[0]!.value === value) {
          group.push({ td, value })
        } else {
          flush()
          group = [{ td, value }]
        }
      }
      flush()
    }
  }

  /** 渲染可展开行的内容行（整行 colspan 展示自定义内容） */
  private buildExpandRow(flat: FlatRow): HTMLTableRowElement {
    const tr = document.createElement('tr')
    tr.className = 'expand-row'
    tr.setAttribute('part', 'expand-row')
    const td = document.createElement('td')
    td.colSpan = this.columnCount()
    td.innerHTML = flat.expandContent ?? ''
    // 虚拟滚动定高模型：展开行同样强制 row-height——td 高度是内容驱动的，
    // 仅 overflow:hidden 截不住（行仍被撑高），须 display:block + 显式高度才真正截断。
    // 展开富内容请用非虚拟模式（与 merge 同级的虚拟模式限制，文档已写明）。
    if (this.wrap?.getAttribute('data-virtual') === 'true') {
      td.style.display = 'block'
      td.style.height = `${this.rowHeightPx()}px`
      td.style.overflow = 'hidden'
    }
    tr.appendChild(td)
    return tr
  }

  /** 空态富内容插槽：light DOM 中 slot="empty" 的子元素（<template> 克隆 content，其余克隆元素本身）。
      优先于 empty-text / 内置文案；插槽子元素增删由 MutationObserver 感知触发重渲染 */
  private emptySlotContent(): Node | null {
    const tpl = this.querySelector('template[slot="empty"]')
    if (tpl) return cloneSlotContent(tpl as HTMLTemplateElement)
    const el = this.querySelector('[slot="empty"]')
    if (el) return el.cloneNode(true)
    return null
  }

  /** 虚拟滚动：占位行 + 可见窗口行（数据/展开内容/分节头行均参与窗口）。
      `dataOrdinal` 为展示集的数据行序前缀（签名缓存复用，滚动帧不再逐帧重扫） */
  /**
   * infinite 底部状态行：追加在已装载行之后（tbody 末尾）——
   * - 在途（serverLoading）：loading 行（复用全表 loading 的视觉结构与 `part="loading-row"`
   *   与结构槽 `loading`，宿主接管协议一致）；
   * - 「已到底」（hasMore=false 且已装载 > 0）：静态提示行（i18n `table.noMoreData`，
   *   `part="no-more-row"`，宿主可经 part 定制样式）。
   * 非生效形态 / 未装载行时不渲染任何节点（首载全表 loading、空态由既有分支承担）。
   */
  private appendInfiniteFooterRow(body: HTMLElement, colSpan: number): void {
    if (!this.infiniteOn() || this.infiniteRows.length === 0) return
    if (this.serverLoading) {
      const loadingTr = document.createElement('tr')
      loadingTr.setAttribute('part', 'loading-row')
      const loadingTd = document.createElement('td')
      loadingTd.colSpan = colSpan
      loadingTd.className = 'loading'
      const spin = document.createElement('span')
      spin.className = 'spin'
      const loadingText = this.t('table.loading')
      loadingTd.append(spin, document.createTextNode(loadingText))
      loadingTr.appendChild(loadingTd)
      body.appendChild(loadingTr)
      // loading 行结构槽：与全表 loading 行同一槽位（宿主接管协议一致；未注册零调用）
      this.runStructuralSlot('loading', () =>
        this.structuralCap?.loading?.({ el: loadingTr, text: loadingText, api: this.structuralApi() }),
      )
      return
    }
    if (!this.infiniteHasMoreNow()) {
      const tr = document.createElement('tr')
      tr.setAttribute('part', 'no-more-row')
      const td = document.createElement('td')
      td.colSpan = colSpan
      td.className = 'no-more'
      td.textContent = this.t('table.noMoreData')
      tr.appendChild(td)
      body.appendChild(tr)
    }
  }

  private renderVirtualBody(
    body: HTMLElement,
    display: FlatRow[],
    rowKey: string,
    selected: string[],
    expanded: Set<string>,
    layout: { offsets: Map<string, ColumnOffset>; hasFixed: boolean },
    scrollTop = this.wrap ? this.wrap.scrollTop : 0,
    dataOrdinal?: number[],
  ): void {
    // row-auto-height：渲染前配置展示集行数与预估行高（同值幂等；行数变化由能力侧重置重测）。
    // 展示结构签名（flatCacheSignature 覆盖 data/排序/过滤/分页/展开）：行数不变的结构变化
    //（排序/同数量数据替换/模式切换）HeightCache 不会自清——签名变化显式 invalidate，
    // 清实测高回退预估 + 锚定兜底（错高驻留的根治，二轮交叉审 I-3/M-4）
    if (this.autoHeightOn() && this.autoHeightCap) {
      // 展示结构签名（行数不变的结构变化——排序/同数量数据替换/模式切换——HeightCache 不会
      // 自清，签名变化须显式 invalidate；二轮交叉审 I-3/M-4）。用 flatCacheSignature 但剥除
      // 末位 propChannelVersion——它在 markRenderDirty 时递增（属性赋值/内部状态/窗口重算），
      // 不剥则任何内部重渲染都会误清实测高。与字段序耦合：flatCacheSignature 变更时需同步此处。
      // 残余漏面（property 换 render 等行内容变化而签名不变）与 windowed 折衷同型：更高内容
      // RO 即时修正，更矮靠收缩轮询逐帧放行收敛
      const raw = this.flatCacheSignature(this.groupByEffective())
      const sig = `V:${raw.slice(0, raw.lastIndexOf(String.fromCharCode(3)))}`
      if (sig !== this.autoHeightSig) {
        this.autoHeightSig = sig
        this.autoHeightCap.invalidate?.()
      }
      this.autoHeightCap.configure(display.length, this.rowHeightPx())
      // 渲染态锚点缓存：此刻前缀和是「测量前几何」，正是同步补偿要参照的用户视角
      this.autoAnchor = {
        anchor: locateAnchor(this.autoHeightCap.offsets(), scrollTop),
        scrollTop,
        seq: this.scrollWriteSeq,
      }
    }
    const win = this.rowWindow(scrollTop, this.tableHeight(), display.length)
    if (this.autoHeightOn()) this.autoLastWindow = Math.max(1, win.end - win.start)
    const colSpan = this.columnCount()
    // 动态行高模式下给渲染行打点展示序下标（measure 回填映射用；data-row-index 是数据行号，
    // expand/group 条目使其与展示序不一致——不能用）——仅动态模式打点，定红线路径零变化
    const stampDisplayIdx = this.autoHeightOn()
    // 数据行序前缀（不含 expand/group 行）：虚拟窗口行的 rowIndex（cell-click / edit / ARIA）
    // 须与全量展示集同口径。缓存未携带时（外部直调兜底）就地补扫一次
    const ordinals = dataOrdinal ?? this.computeOrdinals(display).ordinals
    // infinite 已装载行：行号 = 缓冲内数据行序 + 累计淘汰偏移（淘汰不重新编号；非 infinite 恒 0）
    const rowBase = this.infiniteRowOffset()
    const rowOrdinal = (i: number): number => ordinals[i]! + rowBase
    // 吸顶行恒渲染在列表顶部（视口外的吸顶行也从窗口中排除，避免重复渲染）
    const sticky = this.stickyRowCount()
    const stickyEnd = Math.min(sticky, display.length)
    let windowStart = win.start
    if (stickyEnd > 0) {
      for (let i = 0; i < stickyEnd; i++) {
        const f = display[i]!
        const tr = this.buildVirtualRow(f, i, rowKey, selected, expanded, layout, rowOrdinal(i))
        tr.style.height = `${this.rowHeightAt(i)}px`
        if (stampDisplayIdx && f.kind === 'data') tr.dataset.oasDisplayIdx = String(i)
        body.appendChild(tr)
        if (f.kind === 'data') this.structuralBodyRow(tr, f.row, rowOrdinal(i))
      }
      windowStart = Math.max(win.start, stickyEnd)
    }

    const topSpacer = document.createElement('tr')
    topSpacer.className = 'spacer'
    const topTd = document.createElement('td')
    topTd.colSpan = colSpan
    topTd.style.height = `${this.rowTopOffset(windowStart) - this.rowTopOffset(stickyEnd)}px`
    topSpacer.appendChild(topTd)
    body.appendChild(topSpacer)

    for (let i = windowStart; i < win.end; i++) {
      const f = display[i]!
      const tr = this.buildVirtualRow(f, i, rowKey, selected, expanded, layout, rowOrdinal(i))
      tr.style.height = `${this.rowHeightAt(i)}px`
      if (stampDisplayIdx && f.kind === 'data') tr.dataset.oasDisplayIdx = String(i)
      body.appendChild(tr)
      if (f.kind === 'data') this.structuralBodyRow(tr, f.row, rowOrdinal(i))
    }

    const bottomSpacer = document.createElement('tr')
    bottomSpacer.className = 'spacer'
    const bottomTd = document.createElement('td')
    bottomTd.colSpan = colSpan
    bottomTd.style.height = `${this.rowTopOffset(display.length) - this.rowTopOffset(win.end)}px`
    bottomSpacer.appendChild(bottomTd)
    body.appendChild(bottomSpacer)
    // infinite 底部状态行：虚拟窗口切片后追加（在途 loading /「已到底」提示；
    // infinite 与 windowed 互斥——本函数只会在 infinite 或 client 形态被调用）
    this.appendInfiniteFooterRow(body, colSpan)
    // 动态行高：tbody 重建完成通知能力（重新观测渲染行——滚动帧整帧重建，观察须随帧刷新）
    if (stampDisplayIdx && this.autoHeightCap?.afterRender) this.autoHeightCap.afterRender(body)
  }

  /** 虚拟窗口行的统一分派：数据行 / 展开内容行 / 分节头行 */
  private buildVirtualRow(
    f: FlatRow,
    i: number,
    rowKey: string,
    selected: string[],
    expanded: Set<string>,
    layout: { offsets: Map<string, ColumnOffset>; hasFixed: boolean },
    dataIndex: number,
  ): HTMLTableRowElement {
    if (f.kind === 'expand') return this.buildExpandRow(f)
    if (f.kind === 'group') return this.buildGroupRow(f, layout)
    return this.buildRow(f, i, rowKey, selected, expanded, layout, dataIndex)
  }

  /**
   * windowed 的扁平行集：已装载切片的数据行（保持宿主给定的窗口顺序）。
   * 不排序、不分组、不递归 children——本地跨全量操作一律不执行
   * （树形子行可能不在切片内，渲染会给出错误结果）；行内嵌 expand 内容行
   * 由 visibleFlat 照常追加（行内嵌内容自包含，非跨全量操作）。
   */
  private buildWindowedFlat(): FlatRow[] {
    // 树形懒装载契约：仅树形模式（_winTree）映射行 depth 元数据——非树形 windowed 宿主的
    // 行数据即使自带 depth 字段（如地层/埋深）也保持零变化（无缩进），契约外字段不生效
    return this._data.map(
      (row): FlatRow => ({
        row,
        depth: this._winTree ? rowTreeDepth(row) : 0,
        kind: 'data' as const,
      }),
    )
  }

  /**
   * windowed 的 abs/flow 记账（渲染与请求**共用同一映射**）：
   * - abs 仅数据行递增（dataIndex / 绝对数据行号，事件与 ARIA 口径不变）；
   * - flowY 为视觉 flow 坐标——expand 内容行是独立定高 <tr>，在 DOM flow 中实际多占
   *   一行高，故每个 display 条目（含 expand）都递增一行高。expand 条目的 abs 记为
   *   「下一数据行」的绝对行号（属主 = abs - 1），供请求映射回连属主数据行。
   * - 视觉总行数：协议生效 = `visual-total`；未生效 = 数据 total + 当前切片合法 expand 数
   *   （未装载区域是否展开不可知，不发明全量展开状态推导）。
   * 越界切片守卫（对齐「越界行不渲染」契约）：首个 abs >= total 的数据行起整段截断——
   * 若不截断，越界行自己的已展开 expand 会抬高视觉行数，把越界行重新渲染出来。
   */
  private windowedFlowItems(display: FlatRow[]): {
    items: Array<{ f: FlatRow; kind: FlatRow['kind']; abs: number; flowY: number; v: number }>
    /** 渲染 count / contentH / 请求可视窗口共用的视觉总行数 */
    visualTotal: number
  } {
    const ih = this.rowHeightPx()
    const proto = this._visualProto
    const cap = this.autoHeightCap
    const dynamic = this.autoHeightOn()
    // 越界切片守卫下的合法 expand 计数（与下方主循环同一截断口径：旧实现按截断后 items 计，
    // 保持逐值等价——越界数据行的 expand 不计入 visualTotal）
    let legalExpands = 0
    {
      let scanAbs = this._winMode.windowStart
      for (const f of display) {
        if (f.kind === 'data' && scanAbs >= this._winMode.total) break
        if (f.kind === 'expand') legalExpands++
        else scanAbs++
      }
    }
    const visualTotal = proto ? proto.total : this._winMode.total + legalExpands
    // row-auto-height（windowed 混合模型）：前缀和按绝对视觉条目下标记账——切片内行可实测
    //（RO 回填到绝对下标）、切片外行与未装载区保持 row-height 预估（估计与真值拼接）。
    // visualTotal 变化触发 HeightCache 重置重测（一次全量回退估计 + 锚定兜底，可接受）
    if (dynamic && cap) {
      // 展示结构签名：切片位移（window-start / 切片长度）**不进签名**——实测高按绝对视觉下标
      // 记账，跨切片累积有效（回访已测窗口仍准）；把切片位移当结构变化会清空全部实测高，
      // 滚动条总高塌陷 + 锚定行错位（实测 window-start 0→100 后锚定行 49→75）。
      // 保留数据集身份项：数据总行数（行身份整体变化）+ 视觉协议总行数 + 列几何（列宽/换行
      // 决定行高）；行数变化由 configure 自清。宿主同位换内容属契约外边缘：更高内容 RO 即时
      // 修正、更矮靠收缩轮询逐帧放行收敛。
      const sig = `W:${this._winMode.total}:${proto ? proto.total : ''}:${this.autoHeightColsSig()}`
      if (sig !== this.autoHeightSig) {
        this.autoHeightSig = sig
        cap.invalidate?.()
      }
      cap.configure(visualTotal, ih)
    }
    const items: Array<{ f: FlatRow; kind: FlatRow['kind']; abs: number; flowY: number; v: number }> = []
    let abs = this._winMode.windowStart
    // flow 基准：协议生效从 visual-start×行高 起（切片前已有展开的宿主场景）；
    // 未生效从 window-start×行高 起（切片前无展开的简化模型）。动态模式取前缀和——
    // 基准以下未装载条目恒为预估（ih×n），与旧公式逐值等价
    const base = proto ? proto.start : this._winMode.windowStart
    let v = base
    let flowY = dynamic && cap ? cap.offsetOf(base) : base * ih
    for (const f of display) {
      if (f.kind === 'data' && abs >= this._winMode.total) break
      // kind 平铺在条目上：请求映射按 kind 区分 data/expand 投影，与渲染共用同一份条目；
      // v = 绝对视觉条目下标（测量回填键与锚定几何键）
      items.push({ f, kind: f.kind, abs, flowY, v })
      if (f.kind === 'data') abs++
      flowY += dynamic && cap ? this.winItemHeight(cap, f.kind, v) : ih
      v++
    }
    return { items, visualTotal }
  }

  /** windowed 条目渲染高：expand 行维持定高（auto-height 只作用数据行）；数据行动态取缓存/预估 */
  private winItemHeight(cap: TableAutoHeightCapability, kind: string, v: number): number {
    return kind === 'expand' ? this.rowHeightPx() : cap.heightAt(v)
  }

  /**
   * windowed 行渲染：可视窗口在视觉坐标系上计算（协议生效 = visual-total；未生效 =
   * total + 当前切片 expand 数——上界与 contentH 一致，末行 expand 不被窗口上界裁掉），
   * 已装载切片按绝对数据行号铺位（flow 坐标按上方 windowedFlowItems 记账），窗口外/
   * 未装载区域用 spacer 占位——宿主按 oas-window-request 回填后经 update 重渲染补齐。
   *
   * 双坐标记账：abs 仅数据行递增（data-row-index / 事件 rowIndex / ARIA 口径不变）；
   * flowY 为视觉 flow 坐标（culling / firstY / lastFlowEnd / spacer 一律按 flowY：若按
   * abs 记账，expand 会与下一数据行共享槽位，后续行错位、tbody 总高随滚动裁剪漂移）。
   * 协议生效时 flow 从 visual-start×行高 起、渲染 count=visual-total；未生效时与旧公式
   * 逐值等价（由既有无协议用例保持）。
   */
  private renderWindowedBody(
    body: HTMLElement,
    display: FlatRow[],
    rowKey: string,
    selected: string[],
    expanded: Set<string>,
    layout: { offsets: Map<string, ColumnOffset>; hasFixed: boolean },
    scrollTop: number,
  ): void {
    // windowed × print 守卫：全量数据在服务端、客户端只有已装载切片——「打印全量」无从谈起，
    // 输出 = 已装载切片（所见即所装载），显式提示一次（不改渲染行为；需全量打印请宿主预装载
    // 全部切片或关闭 windowed）。守卫放渲染入口：初始挂载即在 print 媒体下的路径同样覆盖。
    if (this.printModeOn()) {
      if (!this.windowedPrintWarned) {
        this.windowedPrintWarned = true
        devWarn(
          '[oas-table] windowed 模式下打印仅输出已装载切片（全量数据在服务端，客户端无从渲染全量）：需要全量打印请让宿主预装载全部切片或关闭 windowed',
        )
      }
    }
    const ih = this.rowHeightPx()
    const colSpan = this.columnCount()
    const { items, visualTotal } = this.windowedFlowItems(display)
    // 视觉协议越界（visual-start + display 条目数 > visual-total）：渲染 count=visual-total，
    // winBottom ≤ visual-total×行高，界外条目天然不在渲染窗口内（视觉窗口负责裁掉）——
    // 曾完全静默会让宿主误以为切片全部可见，显式提示一次（不改渲染行为）。
    const proto = this._visualProto
    if (proto && proto.start + display.length > proto.total) this.warnVisualOverflowOnce()
    const cap = this.autoHeightCap
    const dynamic = this.autoHeightOn()
    // row-auto-height：窗口走前缀和二分（像素边界取 offsetOf）；定高路径逐字节不变。
    // 注意 winBottom 不能用「最后命中条目底」——新切片回填后条目位移、命中集先于窗口重算，
    // 会差出一个可视区导致期望区间超发一屏（回填雪崩）；窗口末条目底（offsetOf(win.end)）
    // 与窗口数学同源，任意滚动位/新切片都稳定。
    // print 媒体：窗口展开到已装载切片全量（windowed × print 守卫口径——打印输出 = 已装载
    // 切片的每一行；items 只含已装载条目，窗口放大不渲染未装载区域，不发明全量数据）。
    // contentH 前置（不依赖窗口；print 全量窗口的 winBottom 引用）。
    const contentH = dynamic && cap ? cap.total() : visualTotal * ih
    const printFull = this.printModeOn()
    const win = printFull
      ? { start: 0, end: visualTotal }
      : dynamic && cap
        ? cap.window(scrollTop, this.viewportForRender())
        : computeVirtualWindow(scrollTop, this.tableHeight(), ih, visualTotal)
    const winTop = printFull ? 0 : dynamic && cap ? cap.offsetOf(win.start) : win.start * ih
    const winBottom = printFull ? contentH : dynamic && cap ? cap.offsetOf(win.end) : win.end * ih
    if (dynamic) this.autoLastWindow = Math.max(1, win.end - win.start)
    // 渲染态锚点缓存（测量前几何）——requestAutoHeightSync 的锚定补偿用，与本地虚拟同机制
    if (dynamic && cap) {
      this.autoAnchor = { anchor: locateAnchor(cap.offsets(), scrollTop), scrollTop, seq: this.scrollWriteSeq }
    }
    // 先扫描出可视区间内的待渲染条目（topSpacer 高度依赖首个命中条目的 flow 坐标，须先算好再按
    // 「topSpacer → 行 → bottomSpacer」的顺序追加，保证 DOM 顺序与视觉 flow 一致）。
    // windowed 只知道当前切片内容行，未装载区域是否展开不可知（不发明全量展开状态推导）。
    // 无 expand 且无协议时与旧公式逐值等价。
    const rendered: {
      tr: HTMLTableRowElement
      row: Record<string, unknown>
      abs: number
      kind: string
    }[] = []
    let firstY = -1
    let lastFlowEnd = 0
    for (const item of items) {
      const y = item.flowY
      const h = dynamic && cap ? this.winItemHeight(cap, item.kind, item.v) : ih
      if (y + h <= winTop || y >= winBottom) continue
      if (firstY < 0) firstY = y
      const tr =
        item.f.kind === 'expand'
          ? this.buildExpandRow(item.f)
          : this.buildRow(item.f, item.abs, rowKey, selected, expanded, layout, item.abs)
      tr.style.height = `${h}px`
      // 只给数据行打测量下标：expand/group 行维持定高（winItemHeight 对 expand 恒返回
      // row-height——若被打点，RO 会把富内容真实高写进缓存，前缀和与 flowY 记账两套
      // 坐标互相污染：滚动条虚长空白 / 末行漏渲染（二轮交叉审实抓）
      if (dynamic && item.f.kind === 'data') tr.dataset.oasDisplayIdx = String(item.v)
      rendered.push({ tr, row: item.f.row, abs: item.abs, kind: item.f.kind })
      lastFlowEnd = y + h
    }
    const topHeight = firstY >= 0 ? firstY : Math.min(winTop, contentH)
    // 底 spacer = 内容总高 − 窗口末条目底（与窗口数学同源）；渲染命中可能滞后于新切片窗口
    //（条目位移先于命中集合重算），用 lastFlowEnd 会差出一截导致可视区留白/期望区间超发
    const bottomHeight =
      dynamic && cap ? Math.max(0, contentH - winBottom) : Math.max(0, contentH - Math.max(lastFlowEnd, topHeight))
    const topSpacer = document.createElement('tr')
    topSpacer.className = 'spacer'
    const topTd = document.createElement('td')
    topTd.colSpan = colSpan
    topTd.style.height = `${topHeight}px`
    topSpacer.appendChild(topTd)
    body.appendChild(topSpacer)
    for (const { tr, row, abs, kind } of rendered) {
      body.appendChild(tr)
      // 结构槽只作用于数据行：windowed 切片的行内嵌 expand 内容行同样不进钩子
      //（expand 行的 abs 记为下一数据行行号，rowIndex/row 会错配——负面清单契约一致）
      if (kind === 'data') this.structuralBodyRow(tr, row, abs)
    }
    const bottomSpacer = document.createElement('tr')
    bottomSpacer.className = 'spacer'
    const bottomTd = document.createElement('td')
    bottomTd.colSpan = colSpan
    bottomTd.style.height = `${bottomHeight}px`
    bottomSpacer.appendChild(bottomTd)
    body.appendChild(bottomSpacer)
    // 动态行高：tbody 重建完成通知能力重新观测渲染行（与本地虚拟同机制）
    if (dynamic && cap?.afterRender) cap.afterRender(body)
  }

  /** 为 th/td 写入固定列 sticky 偏移（left/right） */
  private applyColumnOffset(
    cell: HTMLElement,
    col: TableColumn,
    layout: { offsets: Map<string, ColumnOffset>; hasFixed: boolean },
  ): void {
    const off = layout.offsets.get(col.key)
    if (!off) return
    cell.setAttribute('data-fixed', off.fixed)
    if (off.fixed === 'left') cell.style.left = `${off.left ?? 0}px`
    else cell.style.right = `${off.right ?? 0}px`
  }

  /** 扁平化列树：深度优先收集叶子列（无 children）。组列只承载标题，不产出数据单元格 */
  private flattenLeaves(cols: TableColumn[]): TableColumn[] {
    const out: TableColumn[] = []
    for (const c of cols) {
      if (c.children && c.children.length > 0) out.push(...this.flattenLeaves(c.children))
      else out.push(c)
    }
    return out
  }

  /** 有效列：按 column-keys（受控显示集合+顺序）过滤排序；无 column-keys 时回落全部叶子列（向后兼容）。
      再剔除 TableColumn.hidden 标记的列。column-keys 仅约束渲染的列，不改变数据模型。
      列树先扁平为叶子列，数据/排序/显隐/拖拽均作用于叶子列。
      （公开：能力 controller（编辑）与渲染共用同一份有效列视图） */
  effectiveColumns(): TableColumn[] {
    let cols = this.flattenLeaves(this._columns)
    if (this._columnKeys.length > 0) {
      const order = new Map(this._columnKeys.map((k, i) => [k, i]))
      cols = cols.filter((c) => order.has(c.key)).sort((a, b) => (order.get(a.key) ?? 0) - (order.get(b.key) ?? 0))
    }
    return cols.filter((c) => c.hidden !== true)
  }

  /** 当前全部列定义（含组列；表格基础 API，能力 controller / 宿主可读） */
  getColumns(): TableColumn[] {
    return this._columns
  }

  /** 展示集只读快照：供 range 等能力按行键解析绝对数据行号（windowed 含窗口偏移、infinite 含累计装载偏移，缓冲淘汰不重编号）与缓冲内扁平滚动位置；map 复用缓存，调用方不得修改 */
  getDisplaySnapshot(): TableDisplaySnapshot | null {
    const cache = this.visibleCache
    if (!cache) return null
    cache.metadata ??= this.computeDisplayMetadata(cache.display, this.getAttr('row-key', 'key'), cache.ordinals)
    return cache.metadata
  }

  /** 翻译内置文案（就近 config-provider / locale；能力 controller 与外部自定义模板经此取词）。
      命名避开 DOM 保留属性 translate（HTMLElement.translate 为布尔） */
  translateText(key: string, params?: Record<string, string | number>): string {
    return this.t(key, params)
  }

  /** 重绘单元格为常规展示内容：清空后按 cellNode 挂载（尊重 render/cellTemplate 富内容）。
      编辑退出/取消后还原单元格用；与 buildRow 的常规渲染路径一致（含结构槽重跑——
      编辑期间 td 被清空、宿主结构装饰被销毁，恢复默认内容后必须重跑 bodyCell 钩子，
      否则提交未变更/取消路径下结构装饰持久丢失）。 */
  paintCell(td: HTMLTableCellElement, col: TableColumn, row: Record<string, unknown>): void {
    td.textContent = ''
    const node = this.cellNode(col, row)
    if (node) td.appendChild(node)
    const rowIndex = Number(td.closest('tr')?.getAttribute('data-row-index') ?? 0)
    this.runStructuralSlot('bodyCell', () =>
      this.structuralCap?.bodyCell?.({ el: td, row, rowIndex, column: col, api: this.structuralApi() }),
    )
  }

  /** 滚动到指定行（virtual / windowed 视口生效，其余形态返回 false）。
      virtual 非 windowed 仅支持扁平数据——嵌套树拍平坐标不在本方法口径。
      亦是 windowed 树形收起锚定的宿主配方底座：宿主在回填数据后调它复位视口；
      锚定滚动会正常走 scroll 通道（可能派发 reason='scroll' 的 oas-window-request，
      与滚动驱动的窗口回填同语义）。 */
  scrollToRow(key: string): boolean {
    if (!this.wrap || (!this.isVirtual() && !this.windowedOn())) return false
    const rowKey = this.getAttr('row-key', 'key')
    const idx = this._data.findIndex((r) => String(rowKeyValue(r, rowKey)) === String(key))
    if (idx < 0) return false
    const abs = this.windowedOn() ? this._winMode.windowStart + idx : idx
    // 动态行高：行顶 = 前缀和查询。windowed 下 abs 是数据行号，前缀按键是视觉条目下标——
    // 经 windowedFlowItems 找到该数据行所在条目取其视觉下标（定高路径 rowTopOffset 等价）
    let top: number
    if (this.windowedOn() && this.autoHeightOn() && this.autoHeightCap) {
      const { items } = this.windowedFlowItems(this.windowedDisplay())
      const hit = items.find((it) => it.kind === 'data' && it.abs === abs)
      if (!hit) return false
      top = this.autoHeightCap.offsetOf(hit.v)
    } else {
      top = this.rowTopOffset(abs)
    }
    // 有布局环境按 scrollHeight 上界夹取；无布局（happy-dom scrollHeight=0）直写——
    // 真实浏览器的 scrollTop setter 本就会自行钳制，双环境语义一致。
    // 锚定写 scrollTop 前先清「程序写滚动」回波吞位：同 update 周期内 restoreScrollPosition
    // 可能已布防（收起钳制场景），不清则本次滚动引发的 window 请求被吞、
    // 锚定视口边缘的 margin 行无人回填（第二轮交叉审实抓）
    this.swallowScrollSeq = -1
    const max = this.wrap.scrollHeight - this.wrap.clientHeight
    this.wrap.scrollTop = max > 0 ? Math.min(top, max) : top
    return true
  }

  /** 派发编辑结果事件（提交 / 取消 / 校验拒绝；detail 由 edit 能力组好）。事件名在此以字面量书写，供 api 扫描静态识别事件清单；未 import 编辑能力时不会有任何调用 */
  notifyEdit(kind: 'edit' | 'edit-cancel' | 'edit-invalid', detail: TableEditDetail): void {
    if (kind === 'edit') this.emit('edit', detail)
    else if (kind === 'edit-cancel') this.emit('edit-cancel', detail)
    else this.emit('edit-invalid', detail)
  }

  /** 更新列显示顺序（写回 column-keys 并重渲染；派发 oas-column-order，宿主可做持久化）。
   *  契约：列序是展示态（与服务端行序无关）——server 行模型 / infinite 下一律放行，
   *  与 client 同语义（无闸门、无告警）；仅行拖拽（行顺序）保持禁用 */
  setColumnOrder(keys: string[]): void {
    const leaves = this.flattenLeaves(this._columns)
    const valid = keys.filter((k) => leaves.some((c) => c.key === k))
    if (valid.length === 0) return
    this.setAttribute('column-keys', JSON.stringify(valid))
    this.emit('column-order', { keys: valid })
  }

  /** 更新指定列宽（写回 columns 对应列 width 并重渲染；派发 oas-column-resize）。property 列定义含函数时改内存 */
  setColumnWidth(key: string, width: number): void {
    const update = (cols: TableColumn[]): TableColumn[] =>
      cols.map((c) =>
        c.children && c.children.length > 0
          ? { ...c, children: update(c.children) }
          : c.key === key
            ? { ...c, width: `${width}px` }
            : c,
      )
    if (this._columnsFromProperty) {
      this._columns = update(this._columns)
      this.markRenderDirty()
      this.runUpdateAndNotify()
      this.emit('column-resize', { key, width })
      return
    }
    // 子元素声明通道且列定义带模板（cellTemplate/headerTemplate 为 DOM 节点）：JSON 回写会把模板
    // 序列化成 {}（重解析后 *.content 为 undefined → 渲染抛错整表崩——实抓）。模板本就来自声明源，
    // 回写改为改子元素的 width attribute：MutationObserver 重解析时模板仍在（回写目标改变，
    // 与文档「宿主持久化可用」契约不冲突——文档从未承诺 resize 回写 columns attribute）。
    if (!this.hasAttribute('columns') && this.hasTemplateColumns(this._columns)) {
      const el = this.findChildColumnEl(this, key)
      if (el) {
        el.setAttribute('width', `${width}px`)
        this.markRenderDirty()
        this.runUpdateAndNotify()
      } else {
        // 声明源找不到（不应发生）：仅改内存不回写——宁可丢持久化也不能崩表
        this._columns = update(this._columns)
        this.markRenderDirty()
        this.runUpdateAndNotify()
      }
      this.emit('column-resize', { key, width })
      return
    }
    this._columnsFromProperty = false
    this.setAttribute('columns', JSON.stringify(update(this._columns)))
    this.emit('column-resize', { key, width })
  }

  /** 列定义（递归含嵌套子列）是否带 DOM 模板字段（cellTemplate/headerTemplate） */
  private hasTemplateColumns(cols: TableColumn[]): boolean {
    return cols.some(
      (c) => c.cellTemplate || c.headerTemplate || (c.children ? this.hasTemplateColumns(c.children) : false),
    )
  }

  /** 按 key 递归查找子元素声明源（key/data-key 双通道，与 childToColumn 读取口径一致） */
  private findChildColumnEl(root: Element, key: string): Element | null {
    for (const child of Array.from(root.children)) {
      if (child.tagName !== 'OAS-TABLE-COLUMN') continue
      if ((child.getAttribute('key') ?? child.getAttribute('data-key') ?? '') === key) return child
      const found = this.findChildColumnEl(child, key)
      if (found) return found
    }
    return null
  }

  /** 计算各列 sticky 偏移（左侧从左累加、右侧从右累加） */
  private computeLayout(): { offsets: Map<string, ColumnOffset>; hasFixed: boolean } {
    const offsets = new Map<string, ColumnOffset>()
    const cols = this.effectiveColumns()
    const hasFixed = cols.some((c) => c.fixed)
    let leftAccum = 0
    // 左侧前置列：行拖拽手柄列（最左）→ 勾选列（顺延）
    if (hasFixed) {
      leftAccum = (this.rowDragEnabled() ? DRAG_CELL_WIDTH : 0) + (this.hasAttr('checkable') ? CHECK_CELL_WIDTH : 0)
    }
    for (const col of cols) {
      if (col.fixed === 'left') {
        offsets.set(col.key, { fixed: 'left', left: leftAccum })
        leftAccum += columnWidth(col)
      }
    }
    let rightAccum = this._expandable ? EXPAND_CELL_WIDTH : 0
    for (let i = cols.length - 1; i >= 0; i--) {
      const col = cols[i]!
      if (col.fixed === 'right') {
        offsets.set(col.key, { fixed: 'right', right: rightAccum })
        rightAccum += columnWidth(col)
      }
    }
    return { offsets, hasFixed }
  }

  /** 该列（含后代）可见叶子数：隐藏叶子不计；组列 = 各子列可见叶子之和（组列自身无数据单元格） */
  private leafCount(col: TableColumn): number {
    if (col.children && col.children.length > 0) {
      return col.children.reduce((sum, c) => sum + this.leafCount(c), 0)
    }
    return col.hidden ? 0 : 1
  }

  /** 多级表头树深：最深层叶子所在层级（无列=0），只统计存在可见叶子的组层 */
  private headerDepth(): number {
    const walk = (cols: TableColumn[]): number => {
      let max = 1
      for (const c of cols) {
        if (c.children && c.children.length > 0 && this.leafCount(c) > 0) {
          max = Math.max(max, 1 + walk(c.children))
        }
      }
      return cols.length ? max : 0
    }
    return walk(this._columns)
  }

  /** 生成多级表头网格：rows[r] 为第 r 行需渲染的表头单元格（含 rowspan/colspan/是否叶子）。
      有 children 的组列一行渲染（colspan=可见叶子数）；叶子列落位到树深、rowspan 盖到底部（表头多行时数据对齐）。
      列树经 orderedHeaderTree 重排：column-keys 受控时叶头顺序与数据列（effectiveColumns）一致。 */
  private buildHeaderGrid(): {
    col: TableColumn
    level: number
    rowspan: number
    colspan: number
    isLeaf: boolean
  }[] {
    const depth = this.headerDepth()
    const rows: {
      col: TableColumn
      level: number
      rowspan: number
      colspan: number
      isLeaf: boolean
    }[][] = Array.from({ length: depth }, () => [])
    const fill = (cols: TableColumn[], level: number): void => {
      for (const col of cols) {
        const count = this.leafCount(col)
        if (count === 0) continue
        if (col.children && col.children.length > 0) {
          rows[level]!.push({ col, level, rowspan: 1, colspan: count, isLeaf: false })
          fill(col.children, level + 1)
        } else {
          rows[level]!.push({ col, level, rowspan: depth - level, colspan: 1, isLeaf: true })
        }
      }
    }
    fill(this.orderedHeaderTree(), 0)
    return rows.flat()
  }

  /**
   * 多级表头渲染用的列树：column-keys 受控时按有效叶子顺序重组（连续同祖先链的叶子并入原组），
   * 保证组头/叶头的落位顺序与数据列（effectiveColumns，column-keys 过滤+排序）严格一致——
   * 否则列拖拽重排（写回 column-keys）后表头叶列与数据列顺序脱节。
   * 组头取原组列定义（标题/样式不变）；跨组交错的 key 按数据列顺序切分为多段（各段并入其原组）。
   * 无 column-keys 时返回原列树（行为不变）。
   */
  private orderedHeaderTree(): TableColumn[] {
    if (this._columnKeys.length === 0) return this._columns
    const leaves = this.effectiveColumns()
    // 每个叶子在原列树中的祖先链（顶层组 → 直接父）
    const chainOf = new Map<string, TableColumn[]>()
    const walk = (cols: TableColumn[], chain: TableColumn[]): void => {
      for (const c of cols) {
        if (c.children && c.children.length > 0) walk(c.children, [...chain, c])
        else chainOf.set(c.key, chain)
      }
    }
    walk(this._columns, [])
    type Node = { col: TableColumn } | { group: TableColumn; children: Node[] }
    const root: Node[] = []
    const mergeInto = (siblings: Node[], chain: TableColumn[], leaf: TableColumn): void => {
      const [head, ...rest] = chain
      if (!head) {
        siblings.push({ col: leaf })
        return
      }
      const last = siblings[siblings.length - 1]
      if (!last || !('group' in last) || last.group !== head) {
        siblings.push({ group: head, children: [] })
      }
      mergeInto((siblings[siblings.length - 1] as { group: TableColumn; children: Node[] }).children, rest, leaf)
    }
    for (const leaf of leaves) mergeInto(root, chainOf.get(leaf.key) ?? [], leaf)
    const materialize = (nodes: Node[]): TableColumn[] =>
      nodes.map((n) => ('group' in n ? { ...n.group, children: materialize(n.children) } : n.col))
    return materialize(root)
  }

  /**
   * 过滤状态：filter-values 属性 JSON `{ [colKey]: value }`；空/缺省 = 无过滤。
   * 智能跳过空值（'' / null），避免误过滤。
   * 薄壳：读属性 → 调数据层纯函数（`data/table/model`，与 headless 公开面同一实现）。
   */
  private parseFilterValues(): Record<string, string | number> {
    return parseFilterValues(this.getAttr('filter-values', ''))
  }

  /** 该行是否命中所有过滤条件（薄壳：列定义取自组件 → 调数据层纯函数） */
  private matchesFilters(row: Record<string, unknown>, filterValues: Record<string, string | number>): boolean {
    return matchesFilters(row, filterValues, this._columns)
  }

  /** 该列过滤选项：列级 filters 优先，否则取该列数据唯一非空值 */
  private filterOptions(col: TableColumn): Array<{ label: string; value: string | number }> {
    if (col.filters && col.filters.length > 0) return col.filters
    const seen = new Map<unknown, string>()
    for (const row of this._data) {
      const v = row[col.key]
      if (v === '' || v === null || v === undefined) continue
      if (!seen.has(v)) seen.set(v, String(v))
    }
    return [...seen].map(([value, label]) => ({ label, value: value as string | number }))
  }

  /** 打开某列的过滤弹层（fixed 定位到触发按钮附近）；已打开则关闭 */
  private openFilterPanel(col: TableColumn, trigger: HTMLElement): void {
    // windowed：过滤面板的选项/命中结果由本地数据推导（部分数据 → 错误结果）——
    // 不打开面板，宿主监听 oas-filter-change 自行实现全量过滤
    if (this.windowedOn()) {
      this.warnWindowedOpsOnce()
      return
    }
    if (this.filterPanelKey === col.key) {
      this.closeFilterPanel()
      return
    }
    this.closeFilterPanel()
    this.filterPanelKey = col.key
    const values = this.parseFilterValues()
    const current = values[col.key]
    const panel = document.createElement('div')
    panel.className = 'filter-panel'
    panel.setAttribute('role', 'listbox')
    panel.setAttribute('aria-label', `${this.t('table.filter')} ${col.title}`)
    const title = document.createElement('div')
    title.className = 'filter-title'
    title.textContent = col.title
    panel.appendChild(title)
    if (current !== undefined) {
      const clear = document.createElement('button')
      clear.type = 'button'
      clear.className = 'filter-clear'
      clear.textContent = this.t('table.clear')
      clear.addEventListener('click', () => this.applyFilter(col.key, ''))
      panel.appendChild(clear)
    }
    for (const opt of this.filterOptions(col)) {
      const item = document.createElement('button')
      item.type = 'button'
      item.className = 'filter-option'
      item.setAttribute('role', 'option')
      item.setAttribute('aria-selected', String(String(opt.value) === String(current)))
      item.textContent = opt.label
      item.addEventListener('click', () => this.applyFilter(col.key, opt.value))
      panel.appendChild(item)
    }
    this.filterPanel = panel
    // 先挂 DOM（fixed 定位不占布局）再定位：面板尺寸量取依赖真实渲染盒子；
    // portal 态先落位宿主（量取发生在宿主内，fixed 坐标语义不变）
    this.shadowRoot?.appendChild(panel)
    this.filterSession = syncTableOverlayPortal(this, this.portalOn(), STYLE, 'table-filter', panel, this.filterSession)
    this.positionFilterPanel(panel, trigger)
    this.bindFilterPanelClose()
  }

  /** 关闭并清理过滤弹层（document 监听随面板生命周期摘除） */
  private closeFilterPanel(): void {
    this.unbindFilterPanelClose()
    this.filterSession = syncTableOverlayPortal(this, this.portalOn(), STYLE, 'table-filter', null, this.filterSession)
    this.filterPanel?.remove()
    this.filterPanel = null
    this.filterPanelKey = null
  }

  /** portal 切档重同步：已开过滤面板重归位（on → portal 宿主 / off → 组件 shadow，保持打开）
      并按触发按钮重定位（fixed 坐标跨宿主不变，重定位兜底宿主切换后的度量漂移）；
      触发列已不在场（thead 重建/列移除）则直接关闭回收 */
  private resyncFilterPanelHome(): void {
    if (!this.filterPanel) return
    this.filterSession = syncTableOverlayPortal(
      this,
      this.portalOn(),
      STYLE,
      'table-filter',
      this.filterPanel,
      this.filterSession,
    )
    const th = [...(this.shadowRoot?.querySelectorAll<HTMLElement>('th[data-key]') ?? [])].find(
      (n) => n.getAttribute('data-key') === this.filterPanelKey,
    )
    const trigger = th?.querySelector<HTMLElement>('.filter-btn')
    if (trigger) this.positionFilterPanel(this.filterPanel, trigger)
    else this.closeFilterPanel()
  }

  /** 写入过滤值并重渲染（'' 表示清除该列过滤）；派发 oas-filter-change */
  private applyFilter(key: string, value: string | number): void {
    const values = { ...this.parseFilterValues() }
    if (value === '' || value === null || value === undefined) delete values[key]
    else values[key] = typeof value === 'number' ? value : String(value)
    this.closeFilterPanel() // hide first (panel无 filter 容差依赖)，再写回触重渲染
    this.setAttribute('filter-values', Object.keys(values).length > 0 ? JSON.stringify(values) : '')
    this.emit('filter-change', { filters: values })
  }

  /** 过滤面板定位走共享 floating 引擎：bottom-start 锚定 + 空间不足翻转 + 视口夹取（含 visualViewport） */
  private positionFilterPanel(panel: HTMLElement, trigger: HTMLElement): void {
    const rect = trigger.getBoundingClientRect()
    const pRect = panel.getBoundingClientRect()
    const pos = computePosition(rect, pRect, 'bottom-start', getViewportRect(), 6, true, {
      direction: resolveDirection(this),
    })
    panel.style.left = `${pos.left}px`
    panel.style.top = `${pos.top}px`
  }

  /** 点击面板外 / Escape 关闭过滤面板——document 监听跟面板生命周期走
      （开面板挂、关面板摘；组件断开时 onCleanup 兜底摘，不再靠监听器自摘残留） */
  private filterPanelCloseBound = false

  private bindFilterPanelClose(): void {
    if (this.filterPanelCloseBound) return
    this.filterPanelCloseBound = true
    addOutsideDismiss(this.onFilterDocClick)
    document.addEventListener('keydown', this.onFilterKey)
  }

  private unbindFilterPanelClose(): void {
    if (!this.filterPanelCloseBound) return
    this.filterPanelCloseBound = false
    removeOutsideDismiss(this.onFilterDocClick)
    document.removeEventListener('keydown', this.onFilterKey)
  }

  private onFilterDocClick = (e: Event): void => {
    if (!this.filterPanel) return
    // composedPath 判定（retarget 安全）：portal 态面板在宿主 shadow 内，e.target 已 retarget
    // 到宿主 div，contains 恒 false → 点面板内非选项区被误判外点即关
    if (e.composedPath().includes(this.filterPanel) || e.composedPath().includes(this)) return
    this.closeFilterPanel()
  }

  private onFilterKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape' || !this.filterPanel) return
    this.closeFilterPanel()
  }

  // ==================== 单元格溢出提示（cell-tooltip：表格级单例浮层） ====================

  /** 过滤面板/单元格浮层 portal 开关：缺省 on，`portal="off"`（大小写不敏感）回退原位。
      读取点保留在类体内——API 扫描器据此提取 portal 属性类型/默认值，勿外置 */
  private portalOn(): boolean {
    return this.getAttr('portal', 'on').trim().toLowerCase() !== 'off'
  }

  /** cell-tooltip 是否开启（默认开；cell-tooltip="false" 关闭） */
  private cellTooltipOn(): boolean {
    return this.getAttr('cell-tooltip', 'true') !== 'false'
  }

  /**
   * 溢出提示候选格判定：纯文本格（无元素子节点、非空文本）+ 无原生 title（ellipsis 列已有
   * 原生提示，豁免避免双重提示）+ 实际溢出（scrollWidth > clientWidth）。
   * happy-dom 等无排版环境两值恒 0 不触发——机制测试以实例属性 mock 判定输入。
   */
  private cellTooltipCandidate(td: HTMLTableCellElement): boolean {
    if (td.querySelector('*')) return false
    if (td.getAttribute('title')) return false
    const text = td.textContent ?? ''
    if (!text.trim()) return false
    return td.scrollWidth > td.clientWidth
  }

  /** 取（或惰性重建）单例浮层：render 重建 shadow 后旧节点脱离文档，按 isConnected 检查重建 */
  private ensureCellTooltip(): HTMLElement {
    if (!this.cellTooltipEl || !this.cellTooltipEl.isConnected) {
      const el = document.createElement('div')
      el.className = 'cell-tooltip'
      el.setAttribute('part', 'cell-tooltip')
      el.setAttribute('role', 'tooltip')
      this.shadowRoot?.appendChild(el)
      this.cellTooltipEl = el
    }
    return this.cellTooltipEl
  }

  /** 显示浮层：全文 + bottom-start 锚定单元格 + 视口夹取（与过滤面板同源的 floating 引擎） */
  private showCellTooltip(td: HTMLTableCellElement): void {
    const el = this.ensureCellTooltip()
    el.textContent = td.textContent ?? ''
    el.setAttribute('data-visible', 'true')
    // 浮层落位 portal 宿主后再定位（fixed 坐标在宿主内语义不变）
    this.cellTooltipSession = syncTableOverlayPortal(
      this,
      this.portalOn(),
      STYLE,
      'table-tooltip',
      el,
      this.cellTooltipSession,
    )
    const rect = td.getBoundingClientRect()
    const pRect = el.getBoundingClientRect()
    const pos = computePosition(rect, pRect, 'bottom-start', getViewportRect(), 6, true, {
      direction: resolveDirection(this),
    })
    el.style.left = `${pos.left}px`
    el.style.top = `${pos.top}px`
  }

  /** 隐藏浮层（拆 portal 会话还原面板；单例节点保留复用） */
  private hideCellTooltip(): void {
    this.cellTooltipEl?.setAttribute('data-visible', 'false')
    this.cellTooltipSession = syncTableOverlayPortal(
      this,
      this.portalOn(),
      STYLE,
      'table-tooltip',
      null,
      this.cellTooltipSession,
    )
  }

  /** 销毁浮层节点（断开连接清理用） */
  private destroyCellTooltip(): void {
    this.cellTooltipSession = syncTableOverlayPortal(
      this,
      this.portalOn(),
      STYLE,
      'table-tooltip',
      null,
      this.cellTooltipSession,
    )
    this.cellTooltipEl?.remove()
    this.cellTooltipEl = null
  }

  /** mouseover 委托：命中溢出纯文本格显示全文浮层，其余一律隐藏 */
  private handleCellMouseOver = (e: MouseEvent): void => {
    if (!this.cellTooltipOn()) return
    const target = e.target as HTMLElement | null
    const td = target?.closest?.('td[data-col]') as HTMLTableCellElement | null
    if (td && this.wrap?.contains(td) && this.cellTooltipCandidate(td)) {
      this.showCellTooltip(td)
    } else {
      this.hideCellTooltip()
    }
  }

  /** mouseout 委托：离开数据格即隐藏（浮层 pointer-events:none 不会自遮挡） */
  private handleCellMouseOut = (e: MouseEvent): void => {
    const target = e.target as HTMLElement | null
    if (target?.closest?.('td[data-col]')) this.hideCellTooltip()
  }

  /** 页面级/外层容器滚动时隐藏浮层（wrap 自身滚动走 handleScroll 同路径，这里捕其余滚动源） */
  private handleDocumentScrollForTooltip = (): void => {
    this.hideCellTooltip()
  }

  /**
   * 解析当前排序状态：无 multi-sort 时回退单列 sort-key/sort-order（向后兼容）。
   * 返回数组按优先级排序（先比较首个，相等再比较次个）。
   * 薄壳：读属性 → 调数据层纯函数（`data/table/model-core`，与 headless 公开面同一实现）。
   * sort-order 的 `as SortOrder` 标注是 API manifest 类型推断的依据（api:scan 按
   * `as XxxType` 强转识别属性类型），不可省略。
   */
  private resolveSorts(): SortState[] {
    return resolveSorts({
      sortKey: this.getAttr('sort-key', ''),
      sortOrder: this.getAttr('sort-order', '') as SortOrder,
      multiSort: this.getAttr('multi-sort', ''),
    })
  }

  /** key → 列 type 映射已迁至数据层（data/table/model，columnTypeMap 纯函数）——排序比较器
   *  热路径外提的原始动机与实现说明见该模块（避免 sort 每次比较都全树走查叶子列） */

  /**
   * 排序比较器：已迁至数据层（data/table/model，compareRows / codePointCompare 纯函数）。
   * 比较语义（数值类型列按数值序、date 按时间序、其余码点序，不依赖宿主 locale）以该模块为单一真相源。
   */

  /**
   * 构建扁平行列表（含树形 children 递归）。排序在各层级兄弟间独立进行，不破坏父子结构；
   * 返回的 flat 是完整列表（树形含隐藏子行），visibleFlat 再做可见性过滤。
   * roots 传入时只遍历这些顶层行（供分页切片用），否则遍历 this._data。
   * groupBy 传入字段 key 时按该字段值分节：分节头行（kind='group'）前置于组内行，
   * 组间按字段值首次出现序、组内独立排序（sorts 作用于组内）；空值行归入「（空）」组（i18n）。
   * 薄壳：诊断计数与 i18n 文案留在壳层，变换本体调数据层纯函数
   * （`data/table/model`，与 headless 公开面同一实现）。
   */
  private buildFlat(
    sorts: SortState[],
    rowKey: string,
    roots: Array<Record<string, unknown>> = this._data,
    groupBy = '',
  ): FlatRow[] {
    // 仅内部诊断：热路径计数（性能回归测试断言缓存复用）
    tableRenderDiagnostics.flatBuilds++
    return buildFlatModel(roots, this._columns, {
      sorts,
      rowKey,
      groupBy,
      groupEmptyLabel: tableText(this, 'table.groupEmpty', '(empty)'),
    })
  }

  /**
   * 可见行列表：树形数据按 expanded（父行 key）过滤；可展开行的内容行紧随数据行。
   * 父行有 children 时优先展示子树（不叠加 expand 内容行）。
   * 分组模式下跟踪当前组折叠态（collapsedGroups 内部语义）：折叠组只保留分节头行。
   * 薄壳：折叠集合取自组件状态 → 调数据层纯函数。
   */
  private visibleFlat(flat: FlatRow[], expanded: Set<string>, rowKey: string): FlatRow[] {
    return visibleFlatModel(flat, expanded, rowKey, this.collapsedGroups)
  }

  /** 展开/收起某行（树形子行或可展开内容行共用），派发 oas-expand。
      opts.embedded = 行内嵌 expand 行（切片内独立视觉槽位）：windowed 已支持本地展开，
      不受 _winTree 宿主控制通道影响（该通道只接管树形 toggle）。
      detail 恒写字面量（scan 发布 manifest 的是调用点文本，不发布内部变量名）。 */
  private toggleExpand(key: string, expanded: boolean, opts?: { embedded?: boolean }): void {
    // 行懒加载标识（树形懒加载）：hasChildren 元数据在场且 children 未装载 →
    // detail.lazy = true（宿主据此按需取数回填 children）；已装载行事件不带该字段
    const lazy = this.lazyPendingOf(key)
    // 宿主控制展开的两条通道（视觉协议 / windowed 树形懒装载）：
    // 视觉协议——视觉坐标由宿主权威维护；windowed 树形——子孙懒装载由宿主回填（hasChildren 契约）。
    // 两者本地均不改 expanded，只上报意图 + devWarn 一次（宿主监听 oas-expand 回写
    // expanded / data [/ visual] 属性，属性变更驱动重渲染；组件不发明全量展开状态推导）。
    if (this._visualProto) {
      if (!this.visualExpandWarned) {
        this.visualExpandWarned = true
        devWarn(VISUAL_EXPAND_HINT)
      }
      this.emitExpand(key, expanded, lazy)
      return
    }
    if (this._winTree && !opts?.embedded) {
      if (!this.winTreeExpandWarned) {
        this.winTreeExpandWarned = true
        devWarn(WINDOWED_TREE_EXPAND_HINT)
      }
      this.emitExpand(key, expanded, lazy)
      return
    }
    const set = new Set(this.getAttr('expanded', '').split(',').filter(Boolean))
    if (expanded) set.add(key)
    else set.delete(key)
    this.setAttribute('expanded', [...set].join(','))
    this.emitExpand(key, expanded, lazy)
    this.runUpdateAndNotify()
  }

  /** oas-expand 派发（detail 字面量单点收口）：manifest 发布的 detail 形状来自这里的
      字面量调用点，两个变体 = 常规行 / 懒加载行（lazy: true 待装载标识）。 */
  private emitExpand(key: string, expanded: boolean, lazy: boolean): void {
    if (lazy) {
      this.emit('expand', { key, expanded, lazy: true })
    } else {
      this.emit('expand', { key, expanded })
    }
  }

  /**
   * 行懒加载待装载判定（oas-expand detail.lazy 的来源）：行带 hasChildren: true 元数据
   * 且 children 数组未装载（缺省/空）→ 待装载。children 已回填（非空数组）即视为已装载，
   * 该行按普通树形渲染、事件不再带 lazy。
   */
  private lazyPendingOf(key: string): boolean {
    const row = this.findDataRowByKey(key)
    return row ? this.isLazyPendingRow(row) : false
  }

  /** 懒加载待装载单点判据：hasChildren 元数据在场且 children 数组未装载（缺省/空） */
  private isLazyPendingRow(row: Record<string, unknown>): boolean {
    if (row['hasChildren'] !== true) return false
    const children = row.children
    return !(Array.isArray(children) && children.length > 0)
  }

  /**
   * 树形懒加载占位行（client 形态专属；windowed 走宿主通道不渲染本地占位）：
   * 懒加载父行已展开且 children 未装载时，紧随父行渲染加载占位行（与全表 loading
   * 同视觉语言：spin + `table.loading` 文案），aria-busy 上报等待态；宿主回填 children
   * 后重渲染即被真实子行替换。缩进随子层级（父行 depth + 1，逻辑属性 RTL 正确镜像）。
   */
  private maybeAppendLazyRow(
    body: HTMLElement,
    f: FlatRow,
    expanded: ReadonlySet<string>,
    rowKey: string,
  ): HTMLTableRowElement | null {
    // 守卫：windowed × hasChildren 是宿主控制通道（懒装载由宿主回填平铺切片），
    // 本地不渲染占位行——与既有 windowed 树形契约一致
    if (this.windowedOn() || this._winTree) return null
    // 待装载判据与 buildRow 的 aria-busy / lazyPendingOf 单点同源（复审）
    if (!this.isLazyPendingRow(f.row)) return null
    if (!expanded.has(rowKeyValue(f.row, rowKey))) return null
    // span-method 的宿主 rowspan 以数据行坐标系声明，占位行不在坐标系内——渲染占位行会
    // 腐蚀跨行合并（复审 Important-2 实测：后续行 td 被 remove、列错位）。与 windowed 同口径：
    // 不渲染本地占位行（父行 aria-busy 仍上报等待态），devWarn 一次告知
    if (this._spanMethod !== null) {
      if (!this.lazySpanWarned) {
        this.lazySpanWarned = true
        devWarn(
          '[oas-table] span-method 与树形懒加载占位行不兼容：已展开待装载父行仅保留 aria-busy 等待态，不渲染本地占位行（宿主回填 children 后子行正常渲染）',
        )
      }
      return null
    }
    const tr = document.createElement('tr')
    tr.setAttribute('part', 'lazy-row')
    tr.className = 'lazy-row'
    tr.setAttribute('aria-busy', 'true')
    const td = document.createElement('td')
    td.colSpan = this.columnCount()
    td.className = 'lazy-loading'
    td.style.paddingInlineStart = `${16 + (f.depth + 1) * this.indentSizePx()}px`
    const spin = document.createElement('span')
    spin.className = 'spin'
    td.append(spin, document.createTextNode(this.t('table.loading')))
    tr.appendChild(td)
    body.appendChild(tr)
    return tr
  }

  /** 折叠/展开某分组（group-by 内部语义，状态保留于 collapsedGroups；数据/属性变化不重置） */
  private toggleGroup(groupKey: string, collapsed: boolean): void {
    if (collapsed) this.collapsedGroups.add(groupKey)
    else this.collapsedGroups.delete(groupKey)
    this.markRenderDirty()
    this.runUpdateAndNotify()
  }

  /**
   * 渲染分节头行。两种形态：
   * - 全宽形态（既有）：整行 colSpan 全宽，折叠箭头 + 字段值 + 组内计数（本地分组恒走此形态）；
   * - 按列形态（server 分组协议）：**表级判定**——server 分组生效且列定义存在 aggregate
   *   配置列时，组行一律按叶子列逐格渲染（同表组行形态统一，不随单行 aggregates 有无
   *   漂移；组行无 aggregates 时聚合格留空）。格子几何与数据行同构：label 区覆盖
   *   「前导附加列（行拖拽手柄 + 勾选列，渲染在数据列之前）+ 首个聚合列之前的叶子列」，
   *   其后叶子列逐格渲染（聚合列显示宿主值、无值留空，data-col + part 与数据行同口径
   *   ——固定列 sticky 复用数据行 applyColumnOffset 逐格吸附）。label 区含固定列时拆格
   *   （增量 D）：固定区 label 格（附加列 + 连续 fixed-left 前缀）sticky left:0 承载折叠
   *   钮/组名/计数，续格逐格空渲染——跨列格 sticky 被引擎钳制在行盒内（深滚随滚淡出、
   *   组名被裁），拆格后吸附宽度不含非固定列，深滚组名保持可见；无 fixed-left 前缀且
   *   hasFixed 附加列在场时附加列做空占位吸附格、组名放非固定续格（不挤进勾选/拖拽宽度），
   *   尾部展开列补
   *   占位格（组行无展开交互）。修复此前 labelSpan = columnCount() - leaves.length 把
   *   尾部展开列计入 label 跨度导致的整行右移一列、聚合值落到展开列下方。
   * labelSpan=0 退化（首个叶子即聚合列且无 checkable/rowDrag）：无独立 label 空间——
   * 不渲染 label 格（Math.max(1,0) 强凑 colSpan=1 会让 ΣcolSpan 比总列数多 1，行宽
   * 不闭合），label 内容并入首个聚合格（聚合格从第 0 列开始，行宽闭合；折叠交互/
   * 组标签可见性不回退；该退化格不写列对齐——右对齐会把折叠钮挤到格尾，label 主
   * 功能优先）。
   * depth 缩进：层级分组（server 组行 depth>0）label 格按树形同款公式缩进（逻辑属性
   * padding-inline-start，RTL 正确）；depth=0（本地分组恒 0）不写内联 padding——既有视觉零漂移。
   * 计数节点：groupCount 非有限数（协议缺省 / NaN / 负数在数据层已归一）不创建——文档
   * 承诺「缺省不显示计数」；本地分组组行恒有值，零漂移。
   */
  private buildGroupRow(
    flat: FlatRow,
    layout: { offsets: Map<string, ColumnOffset>; hasFixed: boolean },
  ): HTMLTableRowElement {
    const tr = document.createElement('tr')
    tr.className = 'group-header'
    tr.setAttribute('part', 'group-row')
    tr.setAttribute('data-group', flat.groupKey ?? '')
    const collapsed = this.collapsedGroups.has(flat.groupKey ?? '')
    const gk = flat.groupKey ?? ''
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = `toggle${collapsed ? '' : ' open'}`
    btn.setAttribute('aria-label', this.t('table.expand'))
    btn.setAttribute('aria-expanded', String(!collapsed))
    btn.textContent = '›'
    btn.addEventListener('click', (e) => {
      e.stopPropagation()
      this.toggleGroup(gk, !collapsed)
    })
    const label = document.createElement('span')
    label.textContent = flat.groupLabel ?? ''
    let count: HTMLSpanElement | null = null
    if (typeof flat.groupCount === 'number' && Number.isFinite(flat.groupCount)) {
      count = document.createElement('span')
      count.className = 'group-count'
      count.textContent = String(flat.groupCount)
    }
    const leaves = this.flattenLeaves(this.effectiveColumns())
    // 按列形态判定（表级）：server 分组协议在场 + 列定义存在 aggregate 配置列（值可缺
    // ——缺值格子留空）；client 本地分组不生效（组行恒全宽，零漂移）
    const hasAgg = this.serverGroupBy() !== '' && leaves.some((c) => c.aggregate)
    const td = document.createElement('td')
    // indent 参数化：label 内容可能并入首个聚合格（labelSpan=0 退化，见下），缩进目标随承载格走
    const indent = (target: HTMLElement): void => {
      if (flat.depth > 0) target.style.paddingInlineStart = `${16 + flat.depth * this.indentSizePx()}px`
    }
    if (hasAgg) {
      // 按列形态：label 跨度 = 前导附加列（行拖拽/勾选，在数据列之前）+ 首个 aggregate
      // 配置列之前的叶子列；其后叶子列逐格渲染（聚合列有值渲染值、无值留空格——组行
      // 格子结构在同一表内稳定，不随数据值漂移），尾部展开列补占位格
      const leadingAux = (this.rowDragEnabled() ? 1 : 0) + (this.hasAttr('checkable') ? 1 : 0)
      const firstAgg = leaves.findIndex((c) => c.aggregate)
      // 组行与数据行同源消费列窗口序列（column-virtual 生效时序列为 [固定段][占位][窗口列]
      // [占位][固定段]；非列虚拟/print 全列展开时 = 全列 span=1，与既有逐列渲染逐字节等价）。
      // label 只吸收序列前段「当前可见且位于首个聚合列之前」的连续列——遇占位格即停
      // （label 不覆盖窗口外区域），窗口滚动切换时随 current 可见集重算，不跨窗口错位；
      // ΣcolSpan 恒 = 前导附加列 + 全列（与数据行同构闭合）
      const seq = this.columnWindowSequence()
      const leafIndex = new Map(leaves.map((c, idx) => [c, idx]))
      // 固定区分区（增量 D 拆格）：label 覆盖区 [0, firstAgg) 内存在 fixed-left 叶子、或
      // hasFixed 时存在前导附加列 → 单一跨列 label 格拆为「固定区 label 格 + 续格逐格」：
      // 固定区 = 前导附加列 + 叶子序连续 fixed-left 前缀（sticky left:0 整格吸附，承载折叠
      // 钮/组名/计数）；续格 = 剩余叶子逐格渲染（空内容；散置的 fixed-left 叶子经
      // applyColumnOffset 逐格吸附，与数据行全区间同步）——跨列格 sticky 被引擎钳制在行盒
      // 内（scrollLeft 超「行宽 − label 宽」后随滚淡出、组名被裁），拆格后吸附宽度不再含
      // 非固定列，深滚组名保持可见。无固定区时保持单一非吸附 label 格（client/既有零漂移）
      let fixedPrefix = 0
      while (fixedPrefix < firstAgg && leaves[fixedPrefix]!.fixed === 'left') fixedPrefix++
      const splitLabel =
        leaves.slice(0, Math.max(firstAgg, 0)).some((c) => c.fixed === 'left') || (layout.hasFixed && leadingAux > 0)
      let i = 0
      // labelSpan=0 退化防御（首个可见列即聚合列且无独立 label 空间）：不渲染 label 格
      // （此前 Math.max(1, 0) 强凑 colSpan=1 会让 ΣcolSpan 比总列数多 1，行宽不闭合），
      // label 内容（折叠钮 + 组标签 + 计数 + depth 缩进）并入其后首个真实列格：行宽闭合、
      // 折叠交互/组标签可见性不回退；占位格不承载 label（窗口外区域不可见）
      let labelPending = false
      if (!splitLabel) {
        // 单格形态（零漂移路径）：label 吸收序列前段「当前可见且位于首个聚合列之前」的
        // 连续列——遇占位格即止（label 不覆盖窗口外区域），ΣcolSpan 恒 = 附加列 + 全列
        let labelSpan = leadingAux
        for (; i < seq.length; i++) {
          const col = seq[i]!.col
          if (!col) break // 窗口外占位格：label 止于窗口边界
          if ((leafIndex.get(col) ?? 0) >= firstAgg) break
          labelSpan++
        }
        if (labelSpan === 0) labelPending = true
        else {
          td.colSpan = labelSpan
          indent(td)
          td.append(btn, label)
          if (count) td.append(count)
          tr.appendChild(td)
        }
      } else {
        // 前导附加列：hasFixed 时与数据行附加列同口径吸附。fixedPrefix>0 时并入固定区
        // label 格（格左缘即吸附位，钮/组名仍在行最左——与既有组行视觉一致）；=0 时独立
        // 空占位吸附格——组名不挤进只有勾选/拖拽宽度的格子（组名放其后非固定续格）
        if (fixedPrefix === 0 && layout.hasFixed && leadingAux > 0) {
          const auxTd = document.createElement('td')
          auxTd.colSpan = leadingAux
          auxTd.setAttribute('data-fixed', 'left')
          auxTd.style.left = '0px'
          tr.appendChild(auxTd)
        }
        if (fixedPrefix > 0) {
          // 固定区 label 格：附加列 + 窗口序列前段 leafIndex < fixedPrefix 的连续列
          //（fixed-left 前缀恒在窗口前导固定段，整段消费；遇占位即止）
          let fixedCells = 0
          for (; i < seq.length; i++) {
            const col = seq[i]!.col
            if (!col) break
            if ((leafIndex.get(col) ?? 0) >= fixedPrefix) break
            fixedCells++
          }
          td.colSpan = leadingAux + fixedCells
          indent(td)
          td.setAttribute('data-fixed', 'left')
          td.style.left = '0px'
          td.append(btn, label)
          if (count) td.append(count)
          tr.appendChild(td)
          // 其后剩余叶子（含续格区非固定列/散置 fixed-left/聚合列）走下方统一逐格循环
        } else {
          // 组名承载格（无 fixed-left 前缀）：消费「首个聚合列之前」的连续非固定叶子，
          // 遇 fixed 叶子即止——散置 fixed 叶子留给下方统一逐格循环（applyColumnOffset
          // 逐格吸附，与数据行同步）；首叶子非 fixed（fp=0 定义）故 span ≥ 1
          let span = 0
          for (; i < seq.length; i++) {
            const col = seq[i]!.col
            if (!col) break
            if ((leafIndex.get(col) ?? 0) >= firstAgg || col.fixed) break
            span++
          }
          if (span === 0) labelPending = true
          else {
            td.colSpan = span
            indent(td)
            td.append(btn, label)
            if (count) td.append(count)
            tr.appendChild(td)
          }
        }
      }
      for (; i < seq.length; i++) {
        const item = seq[i]!
        const cell = document.createElement('td')
        if (!item.col) {
          // 横向虚拟窗口外占位格：与数据行同源（colSpan 归并 + 同类名），不承载 label/聚合值
          cell.colSpan = item.span
          cell.className = 'col-virtual-placeholder'
        } else {
          const col = item.col
          // 与数据行同口径：data-col + part=cell（固定列 sticky / 宿主选择器命中）
          cell.setAttribute('data-col', col.key)
          cell.setAttribute('part', 'cell')
          // 固定列吸附：复用数据行 sticky 实现（offsets 同源，含右侧 fixed）
          this.applyColumnOffset(cell, col, layout)
          const merged = labelPending
          if (merged) {
            labelPending = false
            indent(cell)
            cell.append(btn, label)
            if (count) cell.append(count)
          }
          const v = col.aggregate ? groupAggregateValue(flat.aggregates, col) : null
          if (v !== null) {
            // append 而非 textContent：退化承载格已有子节点，textContent 会覆盖
            cell.append(v)
            const align = col.align ?? (col.type === 'number' || col.type === 'currency' ? 'right' : undefined)
            // 退化承载格不写列对齐：右对齐会把折叠钮/组标签挤到格尾（label 不可读）——
            // 数值对齐惯例让位于该退化格的 label 主功能（罕见配置，文档标注）
            if (align && !merged) cell.className = `align-${align}`
          }
        }
        tr.appendChild(cell)
      }
      if (labelPending) {
        // 极端几何兜底（窗口内零真实列、序列只剩占位格——数据行同样只剩占位格）：
        // label 落到首个占位格保证组信息不丢；正常窗口（≥1 可见列）不会走到这里
        const firstCell = tr.querySelector('td')
        if (firstCell) {
          indent(firstCell)
          firstCell.append(btn, label)
          if (count) firstCell.append(count)
        }
      }
      if (this._expandable) {
        // 尾部展开列占位格（类名与数据行同款——格结构/边框对齐）
        const tail = document.createElement('td')
        tail.className = 'expand-toggle-cell'
        tr.appendChild(tail)
      }
      return tr
    }
    // 全宽形态（既有视觉零漂移）
    td.colSpan = this.columnCount()
    indent(td)
    td.append(btn, label)
    if (count) td.append(count)
    tr.appendChild(td)
    return tr
  }

  /** group-by 生效判定（本地分组键）：属性在场 + 无互斥形态（merge 列 / span-method /
      row-draggable）。互斥时告警一次并返回 ''（降级普通渲染）。update 与虚拟滚动重建共用
      同一判定（防孪生路径漂移）。
      server 行模型分流：group-by 在场 = 宿主分组协议（返回分组键供请求 detail 与渲染分流；
      本地分组变换不执行——flatWithCache 按 serverGroupBy() 分流）；infinite 下分组仍禁用
      （对已装载数据分组是错误结果，devWarn 一次）。 */
  private groupByEffective(): string {
    // 分组字段变化：清空旧组键的折叠残留（旧组键在新分组下无意义；windowed/infinite
    // 无分组态下清理同样无害）。client 与 server 分组协议共用
    const groupByAttr = this.getAttr('group-by', '')
    if (this._groupByAttrCache !== groupByAttr) {
      this._groupByAttrCache = groupByAttr
      this.collapsedGroups.clear()
    }
    // windowed：分组在部分数据上是错误结果 → 不生效（配置在场告警一次）
    if (this.windowedOn()) {
      if (groupByAttr) this.warnWindowedOpsOnce()
      return ''
    }
    if (this.rowsGatedOn()) {
      if (!groupByAttr) return ''
      if (this.infiniteOn()) {
        if (!this.infiniteGroupWarned) {
          this.infiniteGroupWarned = true
          devWarn(INFINITE_GROUP_HINT)
        }
        return ''
      }
      // server 生效（rowsGatedOn 且非 infinite → serverOn）：宿主分组协议放行
      return groupByAttr
    }
    const groupBy = groupByAttr
    if (!groupBy) return ''
    const hasMerge = this.flattenLeaves(this._columns).some((c) => c.merge)
    if (hasMerge || this._spanMethod) {
      this.warnOnce(
        this.groupWarned,
        'merge-span',
        'group-by 与 merge 列 / span-method 不兼容（分节头会破坏合并语义）：已降级为普通渲染（group-by 已忽略）',
      )
      return ''
    }
    if (this.rowDragEnabled()) {
      // 分组后展示序 ≠ 宿主 data 原始数组序，oas-row-reorder 的 from/to 应用到宿主 splice 会得到错误结果。
      // 用 rowDragEnabled() 而非 hasAttr：虚拟滚动下拖拽本就禁用（另有告警），此时分组安全，无谓降级是语义误导
      this.warnOnce(
        this.groupWarned,
        'row-draggable',
        'group-by 与 row-draggable 不兼容（分组后展示序与原始数组序不一致，行重排索引会错位）：已降级为普通渲染（group-by 已忽略）',
      )
      return ''
    }
    return groupBy
  }

  /** 表格告警去重：同 kind 只提示一次，统一 `[oas-table]` 前缀 */
  private warnOnce(seen: Set<string>, kind: string, message: string): void {
    if (seen.has(kind)) return
    seen.add(kind)
    devWarn(`[oas-table] ${message}`)
  }

  /**
   * server 分组协议判定（无副作用、高频安全）：`row-model="server"` 生效且 `group-by`
   * 在场 → 返回分组键（宿主分组模式）；否则 ''（server 无 group-by 零变化 / 非 server
   * 形态走本地分组或禁用通道）。生效判定复用 serverRowsActive()（无告警副作用版本）。
   * 消费点：请求状态快照（detail.groupBy + 同值签名）、flatWithCache 渲染分流、
   * flatCacheSignature 缓存键。
   */
  private serverGroupBy(): string {
    if (!this.serverRowsActive()) return ''
    return this.getAttr('group-by', '')
  }

  /** windowed 跨全量本地操作告警（实例级去重一次） */
  private warnWindowedOpsOnce(): void {
    if (this.winOpsWarned) return
    this.winOpsWarned = true
    devWarn(WINDOWED_OPS_HINT)
  }

  /** windowed 下 merge 列 / span-method 跳过告警（实例级去重一次） */
  private warnWindowedSpanOnce(): void {
    if (this.winSpanWarned) return
    this.winSpanWarned = true
    devWarn(WINDOWED_SPAN_HINT)
  }

  /** 本地虚拟下 merge 列 / span-method 跳过告警（实例级去重一次） */
  private warnVirtualSpanOnce(): void {
    if (this.virtualSpanWarned) return
    this.virtualSpanWarned = true
    devWarn(VIRTUAL_SPAN_HINT)
  }

  /** row-auto-height 能力未注册告警（实例级去重一次） */
  private warnAutoHeightConfigOnce(): void {
    if (this.hasAttr('row-auto-height') && this.autoHeightCap === null && !this.autoHeightCapWarned) {
      this.autoHeightCapWarned = true
      devWarn(AUTO_HEIGHT_CAPABILITY_HINT)
    }
  }

  /**
   * windowed 切片越界告警（window-start + 已装载行数 > total；实例级去重一次，对齐 resource 口径）。
   * 仅提示不改行为：虚拟路径按 total 夹取（越界行不进渲染窗口），非虚拟路径以「已装载行即视口内容」
   * 为准照常渲染——两条路径下都是宿主切片给多了，须让宿主知道。
   * 注：devWarn 属 dev-only 通道，生产构建被摇掉——不可作为运行时契约依赖。
   */
  private warnWindowedSliceOnce(): void {
    if (this.winSliceWarned) return
    const mode = this._winMode
    const overflow = mode.loaded.end - mode.total
    if (overflow <= 0) return
    this.winSliceWarned = true
    devWarn(
      `[oas-table] windowed 切片超出全量范围（window-start ${mode.windowStart} + 装载 ${this._data.length} 行 > total ${mode.total}），越界 ${overflow} 行不在窗口内（虚拟路径按 total 夹取不渲染；非虚拟路径按已装载切片照常渲染）`,
    )
  }

  /** 视觉协议配置无效/不完整告警（实例级去重一次；回落判定在 readVisualProtocol） */
  private warnVisualProtocolOnce(): void {
    if (this.visualProtoWarned) return
    this.visualProtoWarned = true
    devWarn(VISUAL_PROTOCOL_HINT)
  }

  /** 视觉协议窗口越界告警（visual-start + display 条目数 > visual-total；实例级去重一次） */
  private warnVisualOverflowOnce(): void {
    if (this.visualOverflowWarned) return
    this.visualOverflowWarned = true
    devWarn(VISUAL_OVERFLOW_HINT)
  }

  /** 总列数（行拖拽手柄列 + 勾选列 + 数据列 + 可展开行尾列） */
  private columnCount(): number {
    return (
      this.effectiveColumns().length +
      (this.rowDragEnabled() ? 1 : 0) +
      (this.hasAttr('checkable') ? 1 : 0) +
      (this._expandable ? 1 : 0)
    )
  }

  /** 汇总合计配置：表格级 summary 属性（JSON 数组）+ 列级 summary 字段 */
  private buildSummaryConfigs(): SummaryConfig[] {
    // windowed：合计是对全量的聚合，部分数据上做是错误结果 → 禁用（配置在场告警一次）
    if (this.windowedOn()) {
      if (this.getAttr('summary', '') || this.effectiveColumns().some((c) => isSummaryType(c.summary))) {
        this.warnWindowedOpsOnce()
      }
      return []
    }
    // server 行模型 / infinite：scope=all 的全量合计是对切片/已装载数据的错误聚合 → 禁用
    // （告警一次）；scope=page 是切片内小计的显式声明（对当前数据聚合恰好正确），照常生效。
    // 宿主经 summary-values 提供全量合计值（宿主口径权威）→ 禁用闸门放行，合计行按
    // 宿主值渲染（列布局与本地合计行一致、无值列留空）；未提供/非法时行为 = 现状（禁用）。
    if (this.rowsGatedOn() && this.getAttr('summary-scope', 'all') !== 'page') {
      if (this.getAttr('summary', '') || this.effectiveColumns().some((c) => isSummaryType(c.summary))) {
        if (this.parseSummaryValues() === null) {
          if (this.infiniteOn()) {
            if (!this.infiniteSummaryWarned) {
              this.infiniteSummaryWarned = true
              devWarn(INFINITE_SUMMARY_ALL_HINT)
            }
          } else if (!this.serverSummaryWarned) {
            this.serverSummaryWarned = true
            devWarn(SERVER_SUMMARY_ALL_HINT)
          }
          return []
        }
      }
    }
    const configs: SummaryConfig[] = []
    const raw = this.getAttr('summary', '')
    if (raw) {
      try {
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (item && typeof item.key === 'string' && isSummaryType(item.type)) {
              configs.push({
                key: item.key,
                type: item.type,
                label: typeof item.label === 'string' && item.label ? item.label : undefined,
              })
            }
          }
        }
      } catch {
        /* 非法 JSON 忽略，回退列级配置 */
      }
    }
    for (const col of this.effectiveColumns()) {
      if (isSummaryType(col.summary) && !configs.some((c) => c.key === col.key)) {
        configs.push({ key: col.key, type: col.summary })
      }
    }
    return configs
  }

  /**
   * 解析 summary-values 属性（server / infinite 形态的全表合计值）：JSON 对象
   * （列 key → 宿主计算好的合计值，数值/字符串原样字符串化；其他形态的值忽略降级）。
   * 缺席 → null；非法（非 JSON / 非对象）→ null + 一次性 devWarn（视同未提供——
   * scope=all 保持现状禁用）。client 形态不消费本属性（本地聚合权威，零漂移）。
   */
  private parseSummaryValues(): Record<string, number | string> | null {
    const raw = this.getAttribute('summary-values')
    if (raw === null) return null
    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      parsed = undefined
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      if (!this.summaryValuesInvalidWarned) {
        this.summaryValuesInvalidWarned = true
        devWarn(SUMMARY_VALUES_INVALID_HINT)
      }
      return null
    }
    const out: Record<string, number | string> = {}
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'number' && Number.isFinite(v)) out[k] = v
      else if (typeof v === 'string') out[k] = v
      // 布尔/对象/数组/null 等形态忽略（合计格留空——不渲染 [object Object] 事故值）
    }
    return out
  }

  /** 按类型计算各列聚合值（对完整扁平行计算，树形含隐藏子行，结果不随展开状态漂移） */
  private computeSummary(configs: SummaryConfig[], flat: FlatRow[]): Map<string, string> {
    // 仅内部诊断：热路径计数（性能回归测试断言缓存复用）
    tableRenderDiagnostics.summaryComputes++
    const values = new Map<string, string>()
    for (const cfg of configs) {
      let sum = 0
      let cnt = 0
      for (const f of flat) {
        const v = f.row[cfg.key]
        if (cfg.type === 'count') {
          if (v !== undefined && v !== null && v !== '') cnt++
          continue
        }
        const n = typeof v === 'number' ? v : Number(v)
        if (Number.isFinite(n)) {
          sum += n
          cnt++
        }
      }
      if (cfg.type === 'sum') values.set(cfg.key, String(sum))
      else if (cfg.type === 'avg') values.set(cfg.key, String(cnt ? Math.round((sum / cnt) * 100) / 100 : 0))
      else values.set(cfg.key, String(cnt))
    }
    return values
  }

  /** 渲染合计行（表尾，紧随全部数据行之后）。values 为预计算的聚合值（summaryValuesCache 通道） */
  private buildSummaryRow(
    configs: SummaryConfig[],
    values: Map<string, string>,
    layout: { offsets: Map<string, ColumnOffset>; hasFixed: boolean },
  ): HTMLTableRowElement {
    const tr = document.createElement('tr')
    tr.className = 'summary'
    tr.setAttribute('part', 'summary-row')
    const label = configs.find((c) => c.label)?.label ?? this.t('table.summary')
    let labelPlaced = false
    if (this.rowDragEnabled()) {
      const td = document.createElement('td')
      td.className = 'row-drag-cell'
      if (layout.hasFixed) {
        td.setAttribute('data-fixed', 'left')
        td.style.left = '0px'
      }
      tr.appendChild(td)
    }
    if (this.hasAttr('checkable')) {
      const td = document.createElement('td')
      td.className = 'check-cell'
      tr.appendChild(td)
    }
    for (const col of this.effectiveColumns()) {
      const td = document.createElement('td')
      this.applyColumnOffset(td, col, layout)
      if (col.align) td.className = `align-${col.align}`
      const cfg = configs.find((c) => c.key === col.key)
      if (cfg) {
        td.textContent = values.get(cfg.key) ?? ''
      } else if (!labelPlaced) {
        // 首列（无聚合配置的列）放标签，其余空格
        td.textContent = label
        labelPlaced = true
      }
      tr.appendChild(td)
    }
    if (this._expandable) {
      const td = document.createElement('td')
      td.className = 'expand-toggle-cell'
      tr.appendChild(td)
    }
    return tr
  }

  // ==================== 导出（exportable：CSV / Excel 客户端生成） ====================

  /** 当前导出格式集合（export-format 逗号串；缺省/全非法回落 ['csv']） */
  private exportFormats(): ExportFormat[] {
    return parseExportFormats(this.getAttr('export-format', 'csv'))
  }

  /** 导出文件名（去扩展名；净化路径分隔符与文件系统保留字符）。内部方法不作为公开 API——
   *  原公开名 exportFileName 与 `export-file-name` 属性的 camelCase property 桥接同名冲突。 */
  private generateExportFileName(): string {
    return sanitizeFileName(this.getAttr('export-file-name', 'export'))
  }

  /**
   * 导出矩阵：表头（列 title / headerTemplate 文本）+ 当前展示集数据行（windowed / infinite 下为已装载切片）。
   * - 数据范围 = 当前展示的数据行（过滤 + 排序 + 分页切片后；虚拟滚动取完整展示集合）；
   * - 字段映射按列 key 取单元格展示文本（select 编辑器输出 label、serialNumber 输出行号；
   *   render 返回字符串时优先，Node/模板富内容回退原文）；
   * - `actions` 列（纯操作按钮）不导出。
   */
  exportMatrix(): { headers: string[]; rows: string[][] } {
    return this.buildExportMatrix(this._exportRows)
  }

  /** 导出矩阵装配（exportMatrix / exportRows 共用的单一真相源）：列取当前有效列
   *  （与页面导出口径一致：`actions` 列剔除，表头取 title / headerTemplate 文本），
   *  行集由调用方传入；serialNumber 列输出传入集内行序（1 起） */
  private buildExportMatrix(rows: Array<Record<string, unknown>>): { headers: string[]; rows: string[][] } {
    const cols = this.effectiveColumns().filter((c) => !c.actions)
    const headers = cols.map((c) => {
      if (c.headerTemplate) {
        // 双形态克隆：CSR 直插形态下 content 为空，按实际子节点取源
        const frag = cloneSlotContent(c.headerTemplate)
        const text = frag.textContent?.trim() ?? ''
        return text !== '' ? text : c.title
      }
      return c.title ?? ''
    })
    const body = rows.map((row, i) => cols.map((col) => (col.serialNumber ? String(i + 1) : this.cellText(col, row))))
    return { headers, rows: body }
  }

  /**
   * 导出宿主传入的数据集（server / infinite 模式导出全量通道）：
   * 宿主经 `oas-rows-request` 自行取回全量数据后调用——列取当前有效列（与页面导出口径一致），
   * 行集 = 传入 `rows`（行序 = 数组序），与「导出当前展示集」（exportData）互不干扰。
   * - `format` 缺省 `'csv'`；`'excel'` 走 SpreadsheetML 下载；`'clipboard'` 生成 TSV 写系统剪贴板
   *   （剪贴板不可用时静默降级——仍返回文本由宿主自行处理，不抛错）；
   * - csv / excel 触发下载并派发 `oas-export`（detail `{ format, fileName, rowCount }`）；
   *   clipboard 无文件名（detail `fileName` 为空串）；
   * - 不经 server / infinite 的「仅已装载」闸门——数据由宿主负责取全。
   */
  exportRows(
    rows: Array<Record<string, unknown>>,
    options: { format?: 'csv' | 'excel' | 'clipboard'; filename?: string } = {},
  ): string {
    const format = options.format ?? 'csv'
    const { headers, rows: body } = this.buildExportMatrix(rows)
    if (format === 'clipboard') {
      const content = matrixToTsv(headers, body)
      try {
        navigator.clipboard?.writeText(content)?.catch(() => {})
      } catch {
        /* 剪贴板 API 不可用（非安全上下文/未授权）：静默降级，返回文本由宿主自行处理 */
      }
      const fileName = ''
      this.emit('export', { format, fileName, rowCount: rows.length })
      return content
    }
    const fileName = `${sanitizeFileName(options.filename ?? this.generateExportFileName())}.${EXPORT_EXT[format]}`
    const content = format === 'excel' ? toExcelXml(headers, body) : toCSV(headers, body, { bom: true })
    downloadText(content, fileName, format)
    this.emit('export', { format, fileName, rowCount: rows.length })
    return content
  }

  /**
   * 导出并触发下载：生成内容 → Blob 下载 → 派发 `oas-export`
   * （detail `{ format, fileName, rowCount }`）→ 返回生成文本（便于宿主自行落盘/断言）。
   * 即使未开启 `exportable`（无工具栏）也可编程式调用。
   */
  exportData(format: ExportFormat = this.exportFormats()[0]!, options: { fileName?: string } = {}): string {
    // server 行模型 / infinite：导出仅已装载数据（不阻断——显式 devWarn 一次，防静默部分导出）
    if (this.rowsGatedOn()) {
      if (this.infiniteOn()) {
        if (!this.infiniteExportWarned) {
          this.infiniteExportWarned = true
          devWarn(INFINITE_EXPORT_HINT)
        }
      } else if (!this.serverExportWarned) {
        this.serverExportWarned = true
        devWarn(SERVER_EXPORT_PAGE_HINT)
      }
    }
    const { headers, rows } = this.exportMatrix()
    const fileName = `${sanitizeFileName(options.fileName ?? this.generateExportFileName())}.${EXPORT_EXT[format]}`
    const content = format === 'excel' ? toExcelXml(headers, rows) : toCSV(headers, rows, { bom: true })
    downloadText(content, fileName, format)
    this.emit('export', { format, fileName, rowCount: rows.length })
    return content
  }

  /** 渲染导出工具栏（exportable 时按 export-format 出按钮；未开启清空工具栏）。
   *  按「格式 + 可访问名称」签名幂等重建：集合/文案（locale 切换）未变时复用现有按钮，
   *  不打断键盘焦点。 */
  private renderToolbar(): void {
    const holder = this.shadow.querySelector('.table-toolbar')
    if (!holder) return
    const entries = (this.hasAttr('exportable') ? this.exportFormats() : []).map((format) => ({
      format,
      label: tableText(
        this,
        format === 'excel' ? 'table.exportExcel' : 'table.exportCsv',
        format === 'excel' ? 'Export Excel' : 'Export CSV',
      ),
    }))
    const signature = entries.map((e) => `${e.format}:${e.label}`).join(',')
    if (holder.getAttribute('data-formats') === signature) return
    holder.replaceChildren()
    holder.setAttribute('data-formats', signature)
    for (const { format, label } of entries) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = `export-btn export-${format}`
      btn.setAttribute('part', `export-${format}`)
      btn.setAttribute('data-format', format)
      btn.setAttribute('aria-label', label)
      btn.innerHTML = `${EXPORT_ICON}<span>${format === 'excel' ? 'Excel' : 'CSV'}</span>`
      btn.addEventListener('click', (e) => {
        e.stopPropagation()
        this.exportData(format)
      })
      holder.appendChild(btn)
    }
  }

  // ==================== 行拖拽排序（row-draggable） ====================
  // 指针通道：手柄 HTML5 DnD（dragstart → dragover → drop）；键盘通道（R8）：手柄聚焦
  // Enter 进入重排模式 + ↑/↓ 逐次移动（见下方小节）；网格导航形态：Alt+↑/↓。
  // 三者同一事件契约 oas-row-reorder { from, to, row }（组件不改 data，宿主回写）。

  /** 行拖拽是否生效（虚拟滚动下禁用：窗口行序无稳定 from/to 语义；
   *  server 行模型 / infinite 禁用：装载顺序语义由服务端持有，本地重排无法回写全量序——告警一次） */
  private rowDragEnabled(): boolean {
    if (this.hasAttr('row-draggable') && this.rowsGatedOn()) {
      if (this.infiniteOn()) {
        if (!this.infiniteRowDragWarned) {
          this.infiniteRowDragWarned = true
          devWarn(INFINITE_ROW_DRAG_HINT)
        }
      } else if (!this.serverRowDragWarned) {
        this.serverRowDragWarned = true
        devWarn(SERVER_ROW_DRAG_HINT)
      }
      return false
    }
    return this.hasAttr('row-draggable') && !this.isVirtual()
  }

  /** 拖拽手柄：draggable 的抓手元素（仅手柄发起拖拽，避免与文本选择/行点击抢手势）。
   *  roving 单停靠点：非 grid 形态同一时刻只有一个手柄 tabindex=0（创建默认 0，渲染尾
   *  applyHandleRovingTabindex 收敛为「焦点所在手柄，缺省首行」），承载键盘重排模式
   * （WCAG 2.5.7/2.1.1）；grid-navigation 形态由 applyGridSemantics 收归 -1
   *  （数据区单停靠点不被破坏，该形态行重排走 Alt+↑/↓——见 handleGridKeydown）。 */
  private buildDragHandle(): HTMLElement {
    const handle = document.createElement('span')
    handle.className = 'row-drag-handle'
    handle.setAttribute('part', 'drag-handle')
    handle.setAttribute('role', 'button')
    handle.setAttribute('tabindex', '0')
    handle.setAttribute('draggable', 'true')
    handle.setAttribute('aria-label', tableText(this, 'table.rowDragHandle', 'Drag to reorder'))
    handle.innerHTML = DRAG_HANDLE_ICON
    return handle
  }

  /** 行重排单指针替代（WCAG 2.5.7）：行尾浮出的上移/下移按钮（hover 显形、触屏常显）。
      tabindex=-1——键盘通道走 Alt+↑/↓（不膨胀 Tab 序）；点击每次移动一格，派发同契约
      oas-row-reorder { from, to, row }（越界不派发；windowed 越界走宿主回填通道）。 */
  private buildRowMoveButtons(key: string): HTMLElement {
    const group = document.createElement('div')
    group.className = 'row-move-group'
    group.setAttribute('part', 'row-move-group')
    for (const up of [true, false]) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = `row-move ${up ? 'up' : 'down'}`
      btn.setAttribute('part', `row-move-${up ? 'up' : 'down'}`)
      btn.setAttribute('tabindex', '-1')
      btn.setAttribute('aria-label', this.t(up ? 'dynamicInput.moveUp' : 'dynamicInput.moveDown'))
      btn.innerHTML = up ? ROW_MOVE_UP_ICON : ROW_MOVE_DOWN_ICON
      btn.addEventListener('click', (e) => {
        e.stopPropagation()
        const rows = this.dragRows()
        const tr = btn.closest('tr.row') as HTMLTableRowElement | null
        const index = tr ? rows.indexOf(tr) : -1
        if (tr === null || index < 0) return
        const to = up ? index - 1 : index + 1
        if (to < 0 || to >= rows.length) {
          // windowed：切片末端越界 → 请求宿主回填邻近行（与键盘通道同口径）
          if (this.windowedOn()) this.requestWindowForRow(this.absRowIndexOf(tr) + (up ? -1 : 1))
          return
        }
        const rowKey = tr.getAttribute('data-key') ?? key
        const row = this.findDataRowByKey(rowKey) ?? {}
        this.emit('row-reorder', { from: index, to, row })
      })
      group.appendChild(btn)
    }
    return group
  }

  /** 拖拽手柄列的表头单元格（占位，含固定列 sticky 偏移） */
  private buildDragTh(layout: { offsets: Map<string, ColumnOffset>; hasFixed: boolean }, rowSpan: number): HTMLElement {
    const th = document.createElement('th')
    th.className = 'row-drag-cell'
    th.setAttribute('part', 'drag-header')
    th.style.width = `${DRAG_CELL_WIDTH}px`
    th.rowSpan = rowSpan
    if (layout.hasFixed) {
      th.setAttribute('data-fixed', 'left')
      th.style.left = '0px'
    }
    return th
  }

  /** 当前渲染的数据行（tr.row），按展示顺序 */
  private dragRows(): HTMLTableRowElement[] {
    const body = this.shadow.querySelector('tbody')
    return body ? ([...body.querySelectorAll('tr.row')] as HTMLTableRowElement[]) : []
  }

  /** 找到行对象（按 row-key；与 buildRow 的 key 计算一致，含树形子行） */
  private findDataRowByKey(key: string): Record<string, unknown> | null {
    const rowKey = this.getAttr('row-key', 'key')
    const walk = (nodes: Array<Record<string, unknown>>): Record<string, unknown> | null => {
      for (const row of nodes) {
        if (rowKeyValue(row, rowKey) === key) return row
        const children = row.children
        if (Array.isArray(children)) {
          const hit = walk(children as Array<Record<string, unknown>>)
          if (hit) return hit
        }
      }
      return null
    }
    return walk(this._data)
  }

  private handleRowDragStart = (e: DragEvent): void => {
    if (!this.rowDragEnabled()) return
    // 指针拖拽打断键盘重排会话（互斥手势：键盘会话标记/挂起焦点迁移一并作废）
    this.clearKbReorderMarks()
    const target = e.target as HTMLElement | null
    const handle = target?.closest?.('.row-drag-handle') as HTMLElement | null
    // 仅手柄发起拖拽：其它区域（文本选择/行点击）不进入拖拽
    if (!handle) return
    const tr = handle.closest('tr')
    this.dragRowKey = tr?.getAttribute('data-key') ?? ''
    this.dragDrop = null
    tr?.classList.add('drag-source')
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move'
      e.dataTransfer.setData('text/plain', this.dragRowKey)
    }
  }

  private handleRowDragOver = (e: DragEvent): void => {
    if (!this.dragRowKey) return
    e.preventDefault()
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
    const target = e.target as HTMLElement | null
    const tr = target?.closest?.('tr.row') as HTMLTableRowElement | null
    if (!tr || tr.getAttribute('data-key') === this.dragRowKey) {
      this.clearDropMarks()
      this.dragDrop = null
      return
    }
    const rect = tr.getBoundingClientRect()
    const pos: 'before' | 'after' = e.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
    this.setDropMark(tr, pos)
  }

  private handleRowDragLeave = (e: DragEvent): void => {
    if (!this.dragRowKey) return
    const tr = (e.target as HTMLElement | null)?.closest?.('tr.row')
    if (tr) tr.classList.remove('drop-before', 'drop-after')
  }

  private handleRowDrop = (e: DragEvent): void => {
    if (!this.dragRowKey) return
    e.preventDefault()
    const fromKey = this.dragRowKey
    const drop = this.dragDrop
    this.clearAllDragMarks()
    this.dragRowKey = ''
    this.dragDrop = null
    if (!drop) return
    const keys = this.dragRows().map((tr) => tr.getAttribute('data-key') ?? '')
    const from = keys.indexOf(fromKey)
    const target = keys.indexOf(drop.key)
    if (from < 0 || target < 0 || from === target) return
    // to = 拖拽行在「移除后数组」中的插入位：宿主 `const [m]=arr.splice(from,1); arr.splice(to,0,m)` 即可复现
    const rest = keys.filter((_, i) => i !== from)
    const restTarget = rest.indexOf(drop.key)
    const to = drop.pos === 'before' ? restTarget : restTarget + 1
    const row = this.findDataRowByKey(fromKey) ?? {}
    this.emit('row-reorder', { from, to, row })
  }

  private handleRowDragEnd = (): void => {
    this.clearAllDragMarks()
    this.dragRowKey = ''
    this.dragDrop = null
  }

  private setDropMark(tr: HTMLTableRowElement, pos: 'before' | 'after'): void {
    this.clearDropMarks()
    this.dragDrop = { key: tr.getAttribute('data-key') ?? '', pos }
    tr.classList.add(pos === 'before' ? 'drop-before' : 'drop-after')
  }

  private clearDropMarks(): void {
    const body = this.shadow.querySelector('tbody')
    if (!body) return
    for (const tr of body.querySelectorAll('tr')) tr.classList.remove('drop-before', 'drop-after')
  }

  /** 拖拽终了清全部标记（含源行淡化）；dragover 期间只清落点标记（clearDropMarks）——
      源行淡化必须贯穿拖拽全程（否则指针一移动淡化即消失，drag-source 形同虚设） */
  private clearAllDragMarks(): void {
    this.clearDropMarks()
    const body = this.shadow.querySelector('tbody')
    if (!body) return
    for (const tr of body.querySelectorAll('tr.drag-source')) tr.classList.remove('drag-source')
  }

  /** 键盘重排（网格导航内的 Alt+↑/↓，无鼠标路径的行排序）：派发同契约 oas-row-reorder */
  private handleGridReorder(up: boolean): void {
    const rows = this.dragRows()
    const active = this.shadow.activeElement as HTMLElement | null
    const tr = active?.closest?.('tr.row') as HTMLTableRowElement | null
    const index = tr ? rows.indexOf(tr) : -1
    if (tr === null || index < 0) return
    const key = tr.getAttribute('data-key') ?? ''
    const to = up ? index - 1 : index + 1
    if (to < 0 || to >= rows.length) {
      // windowed：切片末端越界 → 把邻近绝对行请求给宿主（回填后可达），不静默无响应
      if (this.windowedOn()) {
        this.requestWindowForRow(this.absRowIndexOf(tr) + (up ? -1 : 1))
      }
      return
    }
    const row = this.findDataRowByKey(key) ?? {}
    this.emit('row-reorder', { from: index, to, row })
  }

  // ==================== 行拖拽键盘重排模式（手柄聚焦通道） ====================

  /**
   * 键盘重排会话（WCAG 2.5.7 / 2.1.1 拖拽替代）：焦点在拖拽手柄上（非 grid 形态 roving
   * 唯一 Tab 停靠点可 Tab 到，↑/↓ 未进会话时在手柄间移焦）→ Enter/Space 进入重排模式
   * （data-kb-reorder 标记 + aria-label 切换为模式指引）→ ↑/↓ 与相邻行交换（复用
   * handleGridReorder——activeElement 即手柄
   * 所在行，每次派发同契约 oas-row-reorder，与网格导航 Alt+↑/↓ 同语义）→ Enter/Esc/Tab
   * 结束。每次移动即时提交（组件事件驱动不改 data，已执行的移动不回退），宿主回写 data
   * 触发重渲染后由 rAF 把焦点/会话标记迁回被移动行的新手柄（模式连续可用）。
   * grid-navigation 下手柄收归 -1 不可 Tab，本通道天然不与网格漫游冲突（手柄聚焦时
   * 网格键让位——与「编辑态/嵌入控件让位」同一让位原则）；该形态行重排走 Alt+↑/↓。
   */
  private kbReorderKey: string | null = null
  private kbReorderFocusRaf = 0
  /** 归还挂起标记：↑/↓ 派发**之前**置位——宿主「同步属性回写」（setAttribute 直接触发同步重渲染）
   *  会移除被聚焦手柄并同步派发 focusout（Chromium 实证），而归还 rAF 此刻尚未登记；没有本标记时
   *  focusout 兜底的判定帧会先于归还帧执行（判定时焦点已掉 body → 误清会话 → 连按一次即死） */
  private kbReorderRefocusPending = false

  private handleRowReorderKeydown = (e: KeyboardEvent): void => {
    if (!this.rowDragEnabled()) return
    const handle = (e.target as HTMLElement | null)?.closest?.('.row-drag-handle') as HTMLElement | null
    if (!handle) return
    const key = handle.closest('tr.row')?.getAttribute('data-key') ?? ''
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      e.stopPropagation()
      if (this.kbReorderKey !== null && this.kbReorderKey === key) this.clearKbReorderMarks()
      else this.enterKbReorder(handle, key)
      return
    }
    // roving 移焦（未进入重排会话）：↑/↓ 在手柄间移动停靠点，边界夹取不环绕。
    // grid 形态手柄 -1 不参与——方向键继续让位网格漫游；会话中（kbReorderKey === key）
    // 不走此分支，↑/↓ 保持重排语义。不 stopPropagation：让位滚动容器上的键盘滚动
    // 取消守卫（用户键盘意图优先于在途组件滚动写入，与网格形态方向键同口径）。
    if (
      (e.key === 'ArrowUp' || e.key === 'ArrowDown') &&
      this.kbReorderKey === null &&
      !this.hasAttr('grid-navigation')
    ) {
      e.preventDefault()
      this.moveHandleFocus(handle, e.key === 'ArrowUp' ? -1 : 1)
      return
    }
    if (this.kbReorderKey === null || this.kbReorderKey !== key) return
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      e.stopPropagation()
      // 归还意图先于 emit 登记：同步回写宿主会在 emit 内同步重渲染并派发 focusout，
      // 此时归还 rAF 尚未挂起——没有前置标记时 focusout 兜底会误清会话（连按一次即死）
      this.kbReorderRefocusPending = true
      this.handleGridReorder(e.key === 'ArrowUp')
      // 派发可能触发宿主同步回写 + 重渲染（旧手柄随节点销毁失焦）：rAF 迁移焦点与会话标记
      this.scheduleKbReorderRefocus(key)
      return
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      // 会话态消费 Esc：阻断冒泡，防 dialog/popover 等外层浮层的 Esc 关闭被连带触发
      e.stopPropagation()
      this.clearKbReorderMarks()
      return
    }
    // Tab 离场即收尾（不 preventDefault：Tab 语义照常）
    if (e.key === 'Tab') this.clearKbReorderMarks()
  }

  private enterKbReorder(handle: HTMLElement, key: string): void {
    this.clearKbReorderMarks()
    this.kbReorderKey = key
    handle.setAttribute('data-kb-reorder', '')
    handle.setAttribute(
      'aria-label',
      tableText(
        this,
        'table.rowReorderKeyboard',
        'Keyboard reordering: press ArrowUp/ArrowDown to move, Enter or Escape to finish',
      ),
    )
  }

  /** 清会话与全部模式标记（Enter 再按 / Esc / Tab / 指针拖拽打断 / 断连清理共用） */
  private clearKbReorderMarks(): void {
    this.kbReorderKey = null
    this.kbReorderRefocusPending = false
    if (this.kbReorderFocusRaf) {
      cancelAnimationFrame(this.kbReorderFocusRaf)
      this.kbReorderFocusRaf = 0
    }
    for (const el of this.shadow.querySelectorAll('.row-drag-handle[data-kb-reorder]')) {
      el.removeAttribute('data-kb-reorder')
      el.setAttribute('aria-label', tableText(this, 'table.rowDragHandle', 'Drag to reorder'))
    }
  }

  /** 焦点归还：重渲染重建 tr 后把手柄焦点与会话标记迁回被移动行（rAF 重试等渲染落地，
   *  覆盖同步回写与宿主延迟回写两种时序；找不到目标行（行被删）时静默收尾） */
  private scheduleKbReorderRefocus(key: string): void {
    if (this.kbReorderFocusRaf) cancelAnimationFrame(this.kbReorderFocusRaf)
    let tries = 0
    const tick = (): void => {
      this.kbReorderFocusRaf = 0
      if (this.kbReorderKey !== key || !this.isConnected) return
      // data-key 只做属性比对（querySelectorAll+find 仓库惯例），不拼进选择器——
      // 宿主数据含 `"`/`\` 时选择器注入会抛 SyntaxError
      const tr = [...this.shadow.querySelectorAll<HTMLTableRowElement>('tr.row')].find(
        (el) => el.getAttribute('data-key') === key,
      )
      const fresh =
        tr?.querySelector<HTMLElement>('.row-drag-handle') ??
        this.shadow.querySelector<HTMLElement>('.row-drag-handle[data-kb-reorder]')
      if (fresh) {
        fresh.setAttribute('data-kb-reorder', '')
        fresh.setAttribute(
          'aria-label',
          tableText(
            this,
            'table.rowReorderKeyboard',
            'Keyboard reordering: press ArrowUp/ArrowDown to move, Enter or Escape to finish',
          ),
        )
        fresh.focus({ preventScroll: true })
        this.kbReorderRefocusPending = false
        return
      }
      if (++tries < 10) {
        this.kbReorderFocusRaf = requestAnimationFrame(tick)
      } else {
        // 归还放弃（行被删/形态切换）：会话必须同步收尾——残留会话会让后续 ↑/↓
        // 在无可见模式、无播报的情况下静默重排
        this.kbReorderRefocusPending = false
        this.clearKbReorderMarks()
      }
    }
    this.kbReorderFocusRaf = requestAnimationFrame(tick)
  }

  /** focusout 兜底：指针点别处/程序聚焦他处离开手柄即收尾（Tab keydown 分支只覆盖键盘离场）。
   *  不立即清——重渲染销毁旧手柄也会触发 focusout（焦点暂掉 body），用「下一帧焦点仍不在
   *  手柄内才清」的延迟判定。归还挂起（kbReorderFocusRaf 在途 或 ↑/↓ 已按下、归还意图已前置
   *  登记）时直接让路：同步回写宿主在 emit 内移除焦点手柄派发的 focusout，此刻归还 rAF 还
   *  没挂上——判定帧先跑会误清会话（连按一次即死），由归还路径接管收尾 */
  private handleRowReorderFocusout = (): void => {
    if (this.kbReorderKey === null || this.kbReorderFocusRaf || this.kbReorderRefocusPending) return
    requestAnimationFrame(() => {
      if (this.kbReorderKey === null) return
      const active = this.shadow.activeElement as Element | null
      if (active?.closest?.('.row-drag-handle')) return
      this.clearKbReorderMarks()
    })
  }

  // ==================== 手柄 roving Tab 停靠（非 grid 形态单停靠点） ====================

  /**
   * roving 参与条件（单点判定，收敛/跟随两处共用）：row-draggable 在场且非
   * grid-navigation 形态——grid 形态手柄由 applyGridSemantics 收归 -1，roving 不参与。
   */
  private handleRovingActive(): boolean {
    return this.hasAttr('row-draggable') && !this.hasAttr('grid-navigation')
  }

  /**
   * 行拖拽手柄 roving tabindex：非 grid 形态同一时刻只有一个手柄可 Tab（初始首行，
   * 焦点移动后跟随；其余 -1 不进 Tab 序）——大表键盘穿行成本 O(n)→O(1)。
   * grid-navigation 形态不参与（手柄由 applyGridSemantics 收归 -1，重排走 Alt+↑/↓）。
   * 重渲染重建手柄后由渲染尾同步收敛：activeElement 在手柄上则跟随，否则回落首行；
   * 会话 rAF 焦点迁移（scheduleKbReorderRefocus）显式 focus() 不依赖 tabindex，
   * focusin 随后把停靠点跟到被移动行——两条时序天然衔接。
   * windowed 切片重渲染同规则（切片重建后回落首行，与焦点随切片丢失的现状一致）。
   */
  private applyHandleRovingTabindex(): void {
    if (!this.handleRovingActive()) return
    const handles = [...this.shadow.querySelectorAll<HTMLElement>('.row-drag-handle')]
    if (handles.length === 0) return
    const active = this.shadow.activeElement as HTMLElement | null
    const anchor = (active && handles.find((h) => h === active || h.contains(active))) || handles[0]!
    for (const h of handles) h.setAttribute('tabindex', h === anchor ? '0' : '-1')
  }

  /** focusin 跟随：焦点落在任一手柄（Tab / ↑/↓ 移焦 / 指针点击）→ 该手柄成为唯一停靠点 */
  private handleHandleFocusin = (e: FocusEvent): void => {
    if (!this.handleRovingActive()) return
    const handle = (e.target as HTMLElement | null)?.closest?.('.row-drag-handle') as HTMLElement | null
    if (!handle) return
    for (const h of this.shadow.querySelectorAll<HTMLElement>('.row-drag-handle')) {
      h.setAttribute('tabindex', h === handle ? '0' : '-1')
    }
  }

  /** 手柄间移焦（roving ↑/↓，未进入重排会话时）：dir=-1 上移 / 1 下移，首末行夹取不环绕 */
  private moveHandleFocus(handle: HTMLElement, dir: -1 | 1): void {
    const handles = [...this.shadow.querySelectorAll<HTMLElement>('.row-drag-handle')]
    const i = handles.indexOf(handle)
    if (i < 0) return
    const next = handles[Math.min(handles.length - 1, Math.max(0, i + dir))]
    // 默认滚动行为保留：焦点行随移焦滚入视口（大表 ↑/↓ 巡行的可见性反馈）
    next?.focus()
  }

  // ==================== 网格导航（grid-navigation） ====================

  /**
   * 网格语义与 Tab 序管理：
   * - table → role=grid、th → columnheader、行 → row、td → gridcell；
   * - 单停靠点：滚动容器保持 tabindex=0，单元格与行内交互控件收归 tabindex=-1
   *   （方向键漫游 + Enter/Space 激活；editable 单元格自身的 tabindex=0 在此收归）；
   * - 关闭时清空角色/tabindex（重渲染重建 DOM，天然无残留）。
   */
  private applyGridSemantics(): void {
    const table = this.shadow.querySelector('table') as HTMLTableElement | null
    if (!table) return
    if (!this.hasAttr('grid-navigation')) {
      table.removeAttribute('role')
      if (this.gridPos !== null) this.gridPos = null
      return
    }
    table.setAttribute('role', 'grid')
    for (const th of this.shadow.querySelectorAll('thead th')) {
      th.setAttribute('role', 'columnheader')
      // 表头占位 th（column-virtual 窗口外列的 colSpan 归并）同款补 aria-colspan（与 tbody 一致）
      if (th.classList.contains('col-virtual-placeholder') && (th as HTMLTableCellElement).colSpan > 1) {
        th.setAttribute('aria-colspan', String((th as HTMLTableCellElement).colSpan))
      }
    }
    for (const tr of this.shadow.querySelectorAll('tbody tr.row')) tr.setAttribute('role', 'row')
    for (const td of this.shadow.querySelectorAll<HTMLTableCellElement>('tbody tr.row td')) {
      td.setAttribute('role', 'gridcell')
      // 占位格（column-virtual 窗口外列的 colSpan 归并）：ARIA 补 aria-colspan，读屏按合并列数播报
      if (td.classList.contains('col-virtual-placeholder') && td.colSpan > 1) {
        td.setAttribute('aria-colspan', String(td.colSpan))
      }
      td.tabIndex = -1
      // 行内交互控件收归 -1（沿用网格单停靠点惯例）：方向键移动单元格焦点，Enter/Space 激活控件
      for (const el of td.querySelectorAll<HTMLElement>('button, a, input, select, textarea, [tabindex]')) {
        el.tabIndex = -1
      }
    }
  }

  /**
   * 行 ARIA 序号（windowed a11y 补口）：
   * - `aria-rowcount` = 逻辑数据行总数：windowed 为 `total`（全量），其余为当前展示集的数据行数；
   * - 每个数据行 `aria-rowindex` = 绝对数据行号 + 1（1 基，与 oas-cell-click / oas-edit 的 rowIndex 同口径）。
   * 虚拟/windowed 下仅渲染窗口内的行带序号，读屏据此播报「第 x 行 / 共 N 行」，
   * 不受渲染窗口切片影响。始终应用（非 grid-navigation 下亦有效——table 隐式 role 同样吃这两个属性）。
   * server 行模型对齐 windowed 全量口径：rowcount 用外部 `total`，rowindex 加页偏移
   * `(current-1)*pageSize`（`data-row-index` 保持页内 0 起序——range/编辑能力的页内相对
   * 行号语义不受影响，仅 ARIA 播报走全量坐标系）。
   */
  private applyRowAriaSemantics(): void {
    const table = this.shadow.querySelector('table') as HTMLTableElement | null
    if (!table) return
    // infinite：rowcount 用已知 total（未知时省略不写——读屏不作总数播报，避免误导）；
    // 在途装载 aria-busy 同步（读屏感知追加进行中）；rowindex = 装载序 + 1（装载顺序即绝对顺序）
    if (this.infiniteOn()) {
      const total = this.externalTotal()
      if (total !== null) table.setAttribute('aria-rowcount', String(total))
      else table.removeAttribute('aria-rowcount')
      if (this.serverLoading) table.setAttribute('aria-busy', 'true')
      else table.removeAttribute('aria-busy')
      for (const tr of this.dragRows()) {
        const abs = this.absRowIndexOf(tr)
        if (abs >= 0) tr.setAttribute('aria-rowindex', String(abs + 1))
        else tr.removeAttribute('aria-rowindex')
      }
      return
    }
    const serverOn = this.serverRowsActive()
    const serverOffset = serverOn
      ? (Math.max(1, Number(this.getAttr('current', '1')) || 1) - 1) *
        Math.max(1, Number(this.getAttr('page-size', '10')) || 10)
      : 0
    const total =
      serverOn && this.externalTotal() !== null
        ? this.externalTotal()!
        : this.windowedOn()
          ? this._winMode.total
          : this._logicalRowCount
    table.setAttribute('aria-rowcount', String(total))
    for (const tr of this.dragRows()) {
      const abs = this.absRowIndexOf(tr)
      if (abs >= 0) tr.setAttribute('aria-rowindex', String(abs + serverOffset + 1))
      else tr.removeAttribute('aria-rowindex')
    }
  }

  /** 行的绝对数据行号（读 buildRow 写入的 data-row-index）；缺失时回落当前渲染序 */
  private absRowIndexOf(tr: HTMLTableRowElement | null): number {
    if (!tr) return -1
    const raw = tr.getAttribute('data-row-index')
    if (raw !== null) {
      const n = Number(raw)
      if (Number.isFinite(n)) return n
    }
    return this.dragRows().indexOf(tr)
  }

  /**
   * windowed 与本地虚拟重渲染前的焦点锚点捕获：update / 滚动帧清空 tbody 会连带拆掉聚焦单元格，
   * 宿主回填切片（window-start / data 变化）后焦点曾静默丢失。记录聚焦行的**绝对行键**
   * （row-key 值，缺失回落绝对行号）与矩阵列号。仅捕获网格单元格焦点（TD）——行内编辑器 /
   * 控件焦点不在捕获范围（其取消语义由 settleEdit / 既有渲染管线承担）。
   */
  private captureWindowedFocusAnchor(): void {
    this.focusAnchor = null
    if (!this.windowedOn() && !this.isVirtual()) return
    const focused = this.shadow.activeElement as HTMLElement | null
    if (!focused || focused.tagName !== 'TD') return
    const tr = focused.closest('tr.row') as HTMLTableRowElement | null
    const body = this.shadow.querySelector('tbody')
    if (!tr || !body || !body.contains(tr)) return
    // 列号与 gridMatrix 同口径（过滤 column-virtual 占位格），回锚后方向键漫游不错位
    const col = [...tr.querySelectorAll('td')]
      .filter((td) => !td.classList.contains('col-virtual-placeholder'))
      .indexOf(focused as HTMLTableCellElement)
    if (col < 0) return
    this.focusAnchor = { key: tr.getAttribute('data-key') ?? '', absRow: this.absRowIndexOf(tr), col }
  }

  /**
   * windowed 重渲染后的焦点回锚：锚行仍在新渲染窗口内 → 恢复单元格焦点并把 gridPos
   * 重映射到新渲染矩阵坐标（绝对行号 → 矩阵行号，Tab 再进容器 / 方向键续接不跳行）；
   * 锚行已不在窗口内（宿主回填的切片不含该行）→ 不强行聚焦——焦点跳到别的行（如切片首行）
   * 比焦点丢失更误导，直接放弃锚点。
   *
   * @param scrollFrame 是否为滚动帧路径（handleScroll 内的 tbody 重建）。滚动帧下：
   * - `focus({ preventScroll: true })` 回锚且**不调用** scrollCellIntoView——用户正在滚动，
   *   回锚若触发浏览器滚动会把横向 scrollLeft 每帧拉回锚格（I-1 复审缺陷：横向滚动恒回 0），
   *   纵向由调用方既有的 scrollTop 恢复承担；横向 scrollLeft 同样由调用方保存/恢复；
   * - update 路径（宿主回填切片）保留原有行为：focus() + scrollCellIntoView，
   *   保证宿主回填后锚行可见。
   * 锚点格仍是当前焦点时不再回锚（避免无谓 focus 触发浏览器滚动）。
   */
  private restoreWindowedFocusAnchor(scrollFrame: boolean): void {
    const anchor = this.focusAnchor
    this.focusAnchor = null
    if (!anchor) return
    const rows = this.dragRows()
    // 行定位优先按 row-key 值（数据语义稳定，排序/换窗后仍成立）；无 row-key 命中回落绝对行号
    let row = anchor.key !== '' ? rows.findIndex((tr) => tr.getAttribute('data-key') === anchor.key) : -1
    if (row < 0) row = rows.findIndex((tr) => this.absRowIndexOf(tr) === anchor.absRow)
    if (row < 0) return
    const td = this.gridCellAt(row, anchor.col)
    if (!td) return
    // 非 grid-navigation 的普通 TD 默认不可聚焦；保留 -1 作为程序聚焦入口（不增加 Tab 停靠点）
    if (!td.hasAttribute('tabindex')) td.tabIndex = -1
    try {
      if (this.shadow.activeElement !== td) {
        // range 等能力可识别系统恢复聚焦，避免把它当用户导航而重置多格选区
        td.setAttribute('data-oas-focus-restore', '')
        if (scrollFrame) {
          td.focus({ preventScroll: true })
        } else {
          // preventScroll：隐式滚动交给下面的显式 scrollCellIntoView——焦点 reveal 若由浏览器
          // 延迟补上，会与随后的主动滚动写入竞争（同帧竞态：导航位被 reveal 拉回）
          td.focus({ preventScroll: true })
          this.scrollCellIntoView(td)
        }
      }
    } finally {
      td.removeAttribute('data-oas-focus-restore')
    }
    if (this.hasAttr('grid-navigation')) this.gridPos = { row, col: anchor.col }
  }

  /** 可导航单元格矩阵：当前渲染的数据行 × 该行 td 列表（column-virtual 占位格不入矩阵——
      空白合并格不作键盘停靠点，方向键跨过它直达窗口列） */
  private gridMatrix(): HTMLTableCellElement[][] {
    return this.dragRows().map((tr) =>
      [...tr.querySelectorAll<HTMLTableCellElement>('td')].filter(
        (td) => !td.classList.contains('col-virtual-placeholder'),
      ),
    )
  }

  private gridCellAt(row: number, col: number): HTMLTableCellElement | null {
    const matrix = this.gridMatrix()
    if (row < 0 || row >= matrix.length) return null
    const cells = matrix[row]!
    if (cells.length === 0) return null
    return cells[Math.max(0, Math.min(col, cells.length - 1))] ?? null
  }

  /** 网格键盘导航：方向键漫游 / Home-End / PageUp-Down / Enter·Space 激活 / Alt+↑↓ 行重排 */
  private handleGridKeydown = (e: KeyboardEvent): void => {
    if (!this.hasAttr('grid-navigation')) return
    const target = e.target as HTMLElement | null
    const key = e.key
    const navKeys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown']
    const activate = key === 'Enter' || key === ' ' || key === 'Spacebar'
    if (!navKeys.includes(key) && !activate) return
    // 编辑态/嵌入控件让位：方向键交给输入框、按钮、链接等自管
    if (target && target.closest('input, select, textarea, button, a')) return
    // 嵌入的自定义交互组件（oas-input 等）焦点会以宿主元素出现在 shadow.activeElement：
    // 聚焦元素既非网格容器也非单元格时一律让位（用「实际聚焦元素」判定，而非 selector
    // 排除清单——排除清单承载的是行级手势语义，网格键盘让位按焦点落点判定更精确）
    const focused = this.shadow.activeElement as HTMLElement | null
    if (focused && focused !== this.wrap && focused.tagName !== 'TD') return
    if (e.altKey && !e.ctrlKey && !e.metaKey && (key === 'ArrowUp' || key === 'ArrowDown')) {
      if (this.rowDragEnabled()) {
        e.preventDefault()
        this.handleGridReorder(key === 'ArrowUp')
      }
      return
    }
    if (e.altKey || e.metaKey) return
    const matrix = this.gridMatrix()
    if (matrix.length === 0) return
    // 当前单元格：焦点在行内 td 上用之；焦点在容器（Tab 进入）时从上次/首格进入
    let cur: { row: number; col: number } | null = null
    const active = this.shadow.activeElement as HTMLElement | null
    const curTd = active?.closest?.('td') as HTMLTableCellElement | null
    if (curTd) {
      const tr = curTd.closest('tr')!
      const rows = this.dragRows()
      const row = rows.indexOf(tr as HTMLTableRowElement)
      // 列索引必须与 gridMatrix 同口径（过滤占位格）：占位格左侧/右侧格子的
      // 全 td 索引与矩阵索引不一致，混用会让 ArrowLeft/Right 错位或原地不动
      const col = [...tr.querySelectorAll('td')]
        .filter((td) => !td.classList.contains('col-virtual-placeholder'))
        .indexOf(curTd)
      if (row >= 0 && col >= 0) cur = { row, col }
    }
    const start = cur ?? {
      row: this.gridPos ? Math.min(this.gridPos.row, matrix.length - 1) : 0,
      col: this.gridPos?.col ?? 0,
    }

    if (activate) {
      if (!cur) {
        e.preventDefault()
        this.focusGridCell(start.row, start.col)
        return
      }
      const td = this.gridCellAt(cur.row, cur.col)
      // 只激活非编辑器控件（编辑器的 Enter 由编辑能力接管，避免重复处理撑开编辑态）
      const control = td?.querySelector<HTMLElement>(
        'button, a[href], input:not(.cell-editor), select:not(.cell-editor)',
      )
      if (control) {
        e.preventDefault()
        control.click()
        // 控件点击可能触发多次同步重渲染（setAttribute + 显式 runUpdateAndNotify）：点击后按坐标
        // 重查活节点并归还单元格焦点，保证「激活后仍停在原格」（展开/勾选后键盘可继续漫游）
        const fresh = this.gridCellAt(cur.row, cur.col)
        if (fresh) {
          // preventScroll：滚动交给下面的 scrollCellIntoView，浏览器延迟补的 reveal 不参与竞争
          fresh.focus({ preventScroll: true })
          this.gridPos = cur
          this.scrollCellIntoView(fresh)
        }
      }
      return
    }

    // 焦点在容器（Tab 进入）而非单元格：首击只把焦点落到入口单元格，不移动
    if (!cur) {
      e.preventDefault()
      this.focusGridCell(start.row, start.col)
      return
    }

    const next = this.resolveGridMove(key, cur, matrix, e.ctrlKey)
    if (!next) {
      // 已渲染行矩阵末端越界：windowed 下把目标绝对行附近区间请求给宿主回填（回填后可达），
      // 不静默。非 windowed 维持原行为（虚拟滚动窗口边界同款限制，不在本次范围）。
      if (this.windowedOn()) {
        const curTr = this.dragRows()[cur.row] ?? null
        const curAbs = this.absRowIndexOf(curTr)
        const delta =
          key === 'ArrowUp' || key === 'ArrowLeft' ? -1 : key === 'ArrowDown' || key === 'ArrowRight' ? 1 : 0
        if (delta !== 0) this.requestWindowForRow(curAbs + delta)
      }
      return
    }
    e.preventDefault()
    this.focusGridCell(next.row, next.col)
  }

  /** 计算方向键目标坐标（含行内/跨行换行、Home/End、PageUp/Down、Ctrl+Home/End） */
  private resolveGridMove(
    key: string,
    cur: { row: number; col: number },
    matrix: HTMLTableCellElement[][],
    ctrl: boolean,
  ): { row: number; col: number } | null {
    const lastRow = matrix.length - 1
    const rowLen = (r: number): number => matrix[r]?.length ?? 0
    switch (key) {
      case 'ArrowRight': {
        if (cur.col < rowLen(cur.row) - 1) return { row: cur.row, col: cur.col + 1 }
        if (cur.row < lastRow) return { row: cur.row + 1, col: 0 }
        return null
      }
      case 'ArrowLeft': {
        if (cur.col > 0) return { row: cur.row, col: cur.col - 1 }
        if (cur.row > 0) return { row: cur.row - 1, col: Math.max(0, rowLen(cur.row - 1) - 1) }
        return null
      }
      case 'ArrowDown':
        return cur.row < lastRow ? { row: cur.row + 1, col: Math.min(cur.col, rowLen(cur.row + 1) - 1) } : null
      case 'ArrowUp':
        return cur.row > 0 ? { row: cur.row - 1, col: Math.min(cur.col, rowLen(cur.row - 1) - 1) } : null
      case 'Home':
        return ctrl ? { row: 0, col: 0 } : { row: cur.row, col: 0 }
      case 'End':
        return ctrl
          ? { row: lastRow, col: Math.max(0, rowLen(lastRow) - 1) }
          : { row: cur.row, col: Math.max(0, rowLen(cur.row) - 1) }
      case 'PageDown':
        return { row: Math.min(lastRow, cur.row + this.gridPageStep()), col: cur.col }
      case 'PageUp':
        return { row: Math.max(0, cur.row - this.gridPageStep()), col: cur.col }
      default:
        return null
    }
  }

  /** PageUp/Down 步进：分页时为一页行数；动态行高取最近渲染窗口大小（变高下「一页」= 当前可见行数）；
      否则为可视区行数（虚拟 height / 实时容器高） */
  private gridPageStep(): number {
    if (this.hasAttr('pagination')) return Math.max(1, Number(this.getAttr('page-size', '10')) || 10)
    if (this.autoHeightOn() && this.autoLastWindow > 0) return this.autoLastWindow
    const viewport = this.wrap?.clientHeight || (this.isVirtual() ? this.tableHeight() : 0)
    if (viewport <= 0) return 1
    return Math.max(1, Math.floor(viewport / this.rowHeightPx()))
  }

  // ==================== row-auto-height：逐行动态行高几何接缝 ====================
  // 定高路径全部走原 computeVirtualWindow / rowHeightPx 口径，逐字节不变（零变化红线）；
  // 动态路径只在 autoHeightOn() 为真时切换，几何由注册能力（HeightCache 前缀和）提供。

  /** 动态行高是否生效：属性在场 + 能力已注册 + 虚拟（本地或 windowed——windowed 走混合模型：
      切片内行实测、切片外行按 row-height 预估，前缀和 = 估计与真值拼接） */
  private autoHeightOn(): boolean {
    return this.hasAttr('row-auto-height') && this.autoHeightCap !== null && this.isVirtual()
  }

  /** 动态路径视口高：真实 clientHeight（tableHeight 不含横滚条、会被 sticky 表头覆盖——定高路径保持零变化）。
      隐藏态（display:none / 尚未布局）clientHeight=0：按 0 算窗口只剩 buffer 行，回落 height 属性给出
      合理首帧；可见后由容器尺寸回调（onWrapResize）按真实高重算。 */
  private dynamicViewport(): number {
    const h = this.wrap?.clientHeight ?? 0
    return h > 0 ? h : this.tableHeight()
  }

  /** 渲染用动态视口：优先本轮清空前的快照（清空 tbody 后 live clientHeight 只剩表头高，不可信） */
  private viewportForRender(): number {
    return this.renderViewportSnap > 0 ? this.renderViewportSnap : this.dynamicViewport()
  }

  /** 可视行窗口：定高走共享 computeVirtualWindow；动态走能力的前缀和二分。
   *  print 媒体恒全量（打印视图）：虚拟窗口外的行不在 DOM、CSS 无法唤回——本地虚拟的数据
   *  全量在客户端，print 下窗口展开为 [0, count)，spacer 自然归零（windowed 数据在服务端，
   *  只有已装载切片可打印，见 renderWindowedBody 的守卫）。 */
  private rowWindow(scrollTop: number, viewport: number, count: number): { start: number; end: number } {
    if (this.printModeOn()) return { start: 0, end: count }
    const cap = this.autoHeightCap
    if (this.autoHeightOn() && cap) return cap.window(scrollTop, this.viewportForRender())
    return computeVirtualWindow(scrollTop, viewport, this.rowHeightPx(), count)
  }

  /** 行 i 顶偏移（spacer 高度用）：定高 i×rowH；动态前缀和查询 */
  private rowTopOffset(i: number): number {
    const cap = this.autoHeightCap
    if (this.autoHeightOn() && cap) return cap.offsetOf(i)
    return i * this.rowHeightPx()
  }

  /** 行 i 渲染高（tr 内联定高）：定高 rowHeightPx；动态取缓存/预估值（tr 高在表格布局里是
      min 语义——只增不减，内容变矮须由能力侧先复位重测，见 auto-height 模块） */
  private rowHeightAt(i: number): number {
    const cap = this.autoHeightCap
    if (this.autoHeightOn() && cap) return cap.heightAt(i)
    return this.rowHeightPx()
  }

  /** 动态行高的列几何签名：列宽 / 换行 / 列类型变化会改变行内容高度（实测高须失效重测） */
  private autoHeightColsSig(): string {
    return this.flattenLeaves(this._columns)
      .map((c) => `${c.key}:${c.type ?? ''}:${c.width ?? ''}:${c.wrap === true ? 'w' : ''}`)
      .join(',')
  }

  /**
   * auto-height 能力回调：测量回填改变前缀和后，身份锚定 + 常规 update 渲染。
   * 不自管 tbody 重建——自管路径与滚动帧/焦点的保存恢复机制重叠，正是 scrollTop 钳制与
   * 弹跳事件的温床（windowed 回填被 ping 回起点的雪崩实抓）；先写权威滚动位（清吞滚动守卫），
   * update 头部捕获的即是权威位，走 battle-tested 的保存/恢复闭环。编辑中的行本轮跳过
   *（缓存已更新，编辑结束后的下一次同步自然带上）。
   */
  requestAutoHeightSync(): void {
    const cap = this.autoHeightCap
    const body = this.shadow.querySelector('tbody')
    if (!cap || !this.wrap || !body || !this.autoHeightOn()) return
    if (body.querySelector('td.editing')) return
    // 锚点来源：渲染态缓存（scrollTop/写入序未变 = 用户视角未动，且缓存捕获于测量前几何）；
    // 否则现场捕获——此刻几何即上次渲染态（测量已应用的重绘会把缓存刷新到新渲染态）
    const stored = this.autoAnchor
    const anchor =
      stored && stored.scrollTop === this.wrap.scrollTop && stored.seq === this.scrollWriteSeq
        ? stored.anchor
        : locateAnchor(cap.offsets(), this.wrap.scrollTop)
    const top = restoreAnchor(cap.offsets(), anchor)
    // 补偿写必须发生在渲染之后：此刻前缀和已变、DOM 仍是旧几何，直接写会被浏览器按旧内容高
    // 钳制（钳制位被 update 当权威位 → 补偿永久丢失、视口整段跳；写未真实位移还布防吞位 →
    // 吞掉下一条真实 scroll）。目标在当前可达范围内才预写（省一帧）；不可达时把目标位交给
    // update 当窗口锚，帧尾 restoreScrollPosition 在内容铺满后写入。
    const maxTop = Math.max(0, (this.wrap.scrollHeight || 0) - (this.wrap.clientHeight || 0))
    const plan = planScrollCompensation(this.wrap.scrollTop, top, maxTop)
    this.autoSyncTarget = plan.needed && !plan.preRender ? plan.top : null
    if (plan.needed && plan.preRender) {
      const before = this.wrap.scrollTop
      this.wrap.scrollTop = plan.top
      // 仅真实位移才布防：未落位（被钳制）时不得吞下一条真实 scroll 事件
      if (scrollWriteMoved(before, this.wrap.scrollTop)) this.armScrollSwallow()
    }
    // 标记 update 由测量同步触发：焦点回锚禁用 scrollIntoView——否则每帧测量都可能把
    // 视口/页面滚回焦点格（sync-via-update 与 update 焦点恢复路径的相互作用，二轮审 I-4）
    this.autoSyncUpdate = true
    try {
      this.markRenderDirty()
      this.runUpdateAndNotify()
    } finally {
      this.autoSyncUpdate = false
      this.autoSyncTarget = null
    }
  }

  /** 聚焦网格单元格：直接 focus + 滚入视口 + 记忆坐标（Tab 再次进入续用） */
  private focusGridCell(row: number, col: number): void {
    const td = this.gridCellAt(row, col)
    if (!td) return
    // preventScroll：显式 scrollCellIntoView 才算滚动意图（隐式 reveal 会与主动写入竞争）
    td.focus({ preventScroll: true })
    this.gridPos = { row, col }
    this.scrollCellIntoView(td)
  }

  private scrollCellIntoView(td: HTMLTableCellElement): void {
    if (typeof td.scrollIntoView === 'function') {
      try {
        td.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      } catch {
        /* 老环境不支持参数对象：忽略（焦点仍已移动） */
      }
    }
  }

  // ==================== 工具栏等公共辅助 ====================

  private isVirtual(): boolean {
    return this.getAttr('height', '') !== ''
  }

  /** windowed 模式是否生效（parse 后的缓存判定：windowed 属性在场且 total 为合法正数） */
  private windowedOn(): boolean {
    return this._winMode.windowed
  }

  // ==================== server 行模型（row-model="server"） ====================

  /**
   * server 行模型纯属性判定（无告警、无副作用）：`row-model="server"` 且 total 在场
   * 且不与 windowed 冲突——生效结论与 serverOn() 一致，但可在高频路径（缓存键/签名/ARIA
   * 口径）安全调用：不烧一次性告警 flag，也不依赖 serverOn() 内联的前提/互斥告警副作用
   *（告警 flag 每实例仅一次，被高频判定提前消耗会让真正的告警场景失声）。
   */
  private serverRowsActive(): boolean {
    return (
      this.getAttr('row-model', '') === 'server' &&
      !this.windowedOn() &&
      !this.infiniteActive() &&
      this.externalTotal() !== null
    )
  }

  /**
   * server 行模型生效形态的即时判定（attributeChangedCallback 专用）：与 serverRowsActive()
   * 同口径，但 windowed 生效性改用属性即时读数——serverRowsActive() 的 windowedOn() 读
   * parse 缓存 _winMode，本写刚引发的 windowed 增删不在缓存里（ACC 时点缓存陈旧），
   * 会把「windowed 接管/退出」误判成形态未变。生效口径同 readWindowedMode：windowed 在场
   * 且 total > 0 才接管（total=0 / 非法 → windowed 不生效，server 不让位）。
   * infinite 生效时让位（同 serverOn()）：infinite 是同族取数形态且 total 前提放宽，
   * row-model="server" + infinite 同开时协议走 infinite。
   */
  private serverFormActive(): boolean {
    if (this.getAttr('row-model', '') !== 'server') return false
    if (this.infiniteFormActive()) return false
    const total = this.externalTotal()
    if (total === null) return false
    if (this.hasAttr('windowed') && total > 0) return false
    return true
  }

  /** 前提复核微任务窗口 flag（同一 tick 多次 serverOn 判定合并为一次复核） */
  private serverPremiseCheckQueued = false

  /**
   * 前提告警延后复核（queueMicrotask 合并窗口）：框架宿主逐 prop 赋值（先 row-model 后
   * total 的同 tick 两写）会制造「瞬时前提空窗」——同步判定立即告警属误报。渲染路径的
   * 同步生效判定（serverOn 返回 false、按 client 行为执行）不动，仅告警延后：微任务时
   * 前提已满足则静默；仍不满足才落一次性告警（serverPremiseWarned「每实例最多一次」
   * 语义不变）。
   */
  private scheduleServerPremiseCheck(): void {
    if (this.serverPremiseCheckQueued) return
    this.serverPremiseCheckQueued = true
    queueMicrotask(() => {
      this.serverPremiseCheckQueued = false
      // 挂载即移除（框架 churn）：已断连元素不再落告警——告警对象是「接入中的宿主」，
      // 卸载后复核既无诊断价值也制造噪音
      if (!this.isConnected) return
      if (this.serverPremiseWarned) return
      if (this.getAttr('row-model', '') !== 'server') return
      // infinite 生效时 total 前提放宽（未知总数场景 totalKnown=false）：不落「缺 total」误报
      if (this.infiniteActive()) return
      if (this.windowedOn()) return
      if (this.externalTotal() !== null) return
      this.serverPremiseWarned = true
      devWarn(SERVER_PREMISE_HINT)
    })
  }

  /**
   * server 行模型是否生效（判定点内联前提/互斥告警，同 columnVirtualOn 的先例）：
   * - `row-model="server"` 且 `total` 属性在场（外部分页形态）才生效；
   * - 前提不满足 → 按 client 行为执行（返回 false，零行为变化）；告警经微任务复核后
   *   落一次（延后判定规避框架宿主逐 prop 赋值的瞬时前提空窗误报，见 scheduleServerPremiseCheck）；
   * - 与 windowed 同开 → windowed 优先（返回 false）+ 互斥 devWarn 一次。
   * 告警为实例级去重一次（devWarn 属 dev-only 通道，不可作运行时契约依赖）。
   */
  private serverOn(): boolean {
    if (this.getAttr('row-model', '') !== 'server') return false
    // infinite 生效时让位：infinite 自身即「服务端取数」形态（游标分页变体）且 total 前提
    // 放宽——row-model="server" + infinite 同开时协议走 infinite（cursor/load-more），
    // server 的区间分页协议不参与（闸门矩阵由 rowsGatedOn 统一覆盖，见 infiniteOn()）
    if (this.infiniteActive()) return false
    if (this.windowedOn()) {
      if (!this.serverWindowedWarned) {
        this.serverWindowedWarned = true
        devWarn(SERVER_WINDOWED_HINT)
      }
      return false
    }
    if (this.externalTotal() === null) {
      // 告警延后到微任务复核（同 tick 内宿主可能补写 total；判定本身同步返回 false 不变）
      this.scheduleServerPremiseCheck()
      return false
    }
    return true
  }

  // ==================== infinite（无限滚动 + cursor 分页）判定组 ====================

  /**
   * infinite 生效的即时纯判定（无告警、无副作用，高频路径安全）：`infinite` 属性在场
   * 且不与 pagination / windowed 冲突。与 pagination 同开 pagination 优先（既有分页语义）；
   * 与 windowed 同开 windowed 优先（既有互斥先例）——互斥结论与 infiniteOn() 一致，
   * 供 serverOn / serverRowsActive / applyRowAriaSemantics 等让位点复用（不烧一次性告警 flag）。
   * windowed 生效性读 parse 缓存（_winMode）——ACC 即时时点请改用 infiniteFormActive()。
   */
  private infiniteActive(): boolean {
    return this.hasAttr('infinite') && !this.hasAttr('pagination') && !this.windowedOn()
  }

  /**
   * infinite 生效形态的即时判定（attributeChangedCallback 专用）：与 infiniteActive() 同口径，
   * 但 windowed 生效性改用属性即时读数（windowed 在场且 total > 0 才接管——ACC 时点
   * parse 缓存陈旧，本写刚引发的 windowed 增删不在缓存里）。infinite 生效时 total 可选
   * （未知总数场景合法），故 total 不参与本判定。
   */
  private infiniteFormActive(): boolean {
    return (
      this.hasAttr('infinite') &&
      !this.hasAttr('pagination') &&
      !(this.hasAttr('windowed') && (this.externalTotal() ?? 0) > 0)
    )
  }

  /**
   * infinite 是否生效（判定点内联互斥告警，同 serverOn 先例）：
   * - `infinite` 属性在场且无冲突形态才生效；total 不是前提（未知总数场景 totalKnown=false，
   *   到底以宿主 appendRows 空块信号为准）；
   * - 与 pagination 同开 → pagination 优先（返回 false）+ 互斥 devWarn 一次；
   * - 与 windowed 同开 → windowed 优先（返回 false）+ 互斥 devWarn 一次。
   * 告警为实例级去重一次（devWarn 属 dev-only 通道，不可作运行时契约依赖）。
   */
  private infiniteOn(): boolean {
    if (!this.hasAttr('infinite')) return false
    if (this.hasAttr('pagination')) {
      if (!this.infinitePaginationWarned) {
        this.infinitePaginationWarned = true
        devWarn(INFINITE_PAGINATION_HINT)
      }
      return false
    }
    if (this.windowedOn()) {
      if (!this.infiniteWindowedWarned) {
        this.infiniteWindowedWarned = true
        devWarn(INFINITE_WINDOWED_HINT)
      }
      return false
    }
    return true
  }

  /**
   * 外部取数形态（server 行模型或 infinite）——能力闸门的统一判定源。两形态互斥
   * （infinite 生效时 serverOn() 让位返回 false），生效结论唯一；闸门点据此逐项声明
   * （导出/打印/合计/行拖拽/merge，文案按 infiniteOn() 分流；列序无闸门）。分组在两形态
   * 分流：server 形态 = 宿主分组协议（groupByEffective 放行分组键）；infinite = 禁用
   * + devWarn（对已装载数据分组是错误结果）。
   */
  private rowsGatedOn(): boolean {
    return this.serverOn() || this.infiniteOn()
  }

  /** infinite 到底（hasMore）判定：宿主空块信号优先；totalKnown 时按累计装载数装满 total 亦到底（淘汰不影响——纯函数复用） */
  private infiniteHasMoreNow(): boolean {
    const total = this.externalTotal()
    return infiniteHasMore({
      hostEnded: this.infiniteHostEnded,
      totalKnown: total !== null,
      total: total ?? 0,
      loaded: this.infiniteLoadedCount,
    })
  }

  /**
   * 渲染管线的排序输入（update 全量 / 滚动帧共用）：windowed、server 行模型与 infinite
   * 不执行本地排序（排序职责在服务端/宿主，已装载数据已按当前排序条件就绪），恒空数组——
   * 排序状态本身（sort-key/sort-order/multi-sort）仍是受控属性，表头指示器照常显示
   * （infinite 下排序变更另触发重置装载 + 首块重请求，见 syncInfiniteRows）。
   */
  private renderSorts(): SortState[] {
    return this.windowedOn() || this.serverOn() || this.infiniteOn() ? [] : this.resolveSorts()
  }

  /** server 行模型：当前请求状态快照（分页 + 排序 + 过滤 + 分组键，同值去重与原因推导的输入） */
  private rowsRequestState(): RowsRequestState {
    const pageSize = Math.max(1, Number(this.getAttr('page-size', '10')) || 10)
    const current = Math.max(1, Number(this.getAttr('current', '1')) || 1)
    // resolveSorts 的返回保证每项 order ∈ {asc, desc}（构造处已过滤）——类型收窄保持事实
    const sortModel = this.resolveSorts()
      .filter((s): s is SortState & { order: 'asc' | 'desc' } => s.order === 'asc' || s.order === 'desc')
      .map((s) => ({ key: s.key, order: s.order }))
    return { current, pageSize, sortModel, filterValues: this.parseFilterValues(), groupBy: this.serverGroupBy() }
  }

  /**
   * 派发 `oas-rows-request`（server 行模型与 infinite 的唯一出口）：先记后派（监听器同步
   * 回填时去重状态已就位，同 windowed 先例），requestId 递增、在途 loading 置位、旧失败条
   * 清除。本方法不做同值去重——去重判定在 syncServerRows / syncInfiniteRows；refreshRows
   * 绕过路径直接调本方法。
   *
   * 去重快照与读取侧必须同口径（否则签名永不匹配 → 每次 update 都推得请求 → 宿主回填
   * 触发 update → 再派发 → 无界请求循环）：server 形态存 raw state（syncServerRows 以
   * rowsRequestState() 比对）；infinite 形态存归一化 state（current=1，与 syncInfiniteRows
   * 的 infiniteRequestState() 同构）——current 概念在 infinite 下不适用（不写入、不参与
   * 签名是文档契约），挂载带 current="3" 时若存 raw 则两侧口径漂移、每轮回填都续发 paginate。
   * 刷新读侧口径的路径（syncInfiniteRows / probeInfiniteLoadMore / refreshRows）全部经本
   * 方法写快照，口径单点收敛于此。
   *
   * detail 按形态分流：
   * - server：start/end = 当前页半开区间，totalKnown 恒 true（生效前提即 total 在场）；
   *   group-by 在场时 detail.groupBy 携带当前分组键（宿主分组协议——宿主返回分组行）；
   * - infinite：start/end = 累计已装载行数（区间语义不适用，无固定终点；启用上界后淘汰只缩
   *   缓冲不减计数——游标链连续不受 max-loaded-rows 影响），totalKnown 随 total
   *   属性在场性（未知总数场景 false），detail.cursor 回传组件记录的游标（无游标时省略键）。
   */
  private dispatchRowsRequest(reason: RowsRequestReason): void {
    const infinite = this.infiniteOn()
    const state = infinite ? this.infiniteRequestState() : this.rowsRequestState()
    this.rowsRequestId++
    this.lastRowsRequestState = state
    this.serverLoading = true
    this.serverError = false
    const start = infinite ? this.infiniteLoadedCount : (state.current - 1) * state.pageSize
    const detail: RowsRequestDetail = {
      requestId: this.rowsRequestId,
      start,
      end: infinite ? start : start + state.pageSize,
      sortModel: state.sortModel,
      filterValues: state.filterValues,
      reason,
      totalKnown: infinite ? this.externalTotal() !== null : true,
    }
    if (infinite && this.infiniteCursor !== undefined) detail.cursor = this.infiniteCursor
    // server 分组协议：group-by 在场时 detail 携带当前分组键（宿主据此返回分组行）；
    // 无 group-by 时不设键（server 无分组零变化）。infinite 形态分组禁用，state.groupBy 恒空
    if (!infinite && state.groupBy) detail.groupBy = state.groupBy
    this.emit('rows-request', detail)
  }

  /**
   * server 行模型请求接线（update 渲染路径统一入口）：按当前状态与上次请求状态的
   * 差异推导原因——init（首载）/ paginate（current 或 page-size 变更）/ sort / filter，
   * 全同值静默。页码重置规则：排序/过滤/页大小变更先 current 置 1 再派（setAttribute
   * 同步驱动嵌套 update，由嵌套的本次调用以原原因派发，事件状态已是「新口径首页」）；
   * 纯翻页不重置。data 属性写不进状态签名——回填是响应不是新请求（防请求循环）。
   */
  private syncServerRows(): void {
    if (!this.serverOn()) return
    const state = this.rowsRequestState()
    const plan = rowsRequestPlan(this.lastRowsRequestState, state)
    if (plan.reason === null) return
    if (plan.resetPage && state.current !== 1) {
      this.setAttribute('current', '1')
      return
    }
    this.dispatchRowsRequest(plan.reason)
  }

  /**
   * infinite 装载缓冲重置：清已装载行、游标与「到底」信号（hasMore 回到「有更多」）。
   * 排序/过滤/页大小变更（syncInfiniteRows 的 resetPage 分支）、refreshRows 与 data 属性
   * 替换写（渲染路径 bufferStale 同步）共用。rowsRequestId 不复位（单调递增不复位是
   * 宿主晚到守卫的不变量）；consumedInfiniteRequestId 不清——已消费序号的幂等登记
   * 依赖单调性天然不会与新请求撞号。
   */
  private resetInfiniteBuffer(): void {
    this.infiniteRows = []
    this.infiniteLoadedCount = 0
    this.infiniteCursor = undefined
    this.infiniteHostEnded = false
  }

  /**
   * 缓冲上界（max-loaded-rows 属性）——合法正整数 N 生效，缺省/非法无上界（现状）。
   * 属性在场但非法时一次性 devWarn（可诊断），按无上界处理。
   */
  private maxBufferRows(): number | null {
    const raw = this.getAttribute('max-loaded-rows')
    if (raw === null) return null
    const n = parseMaxLoadedRows(raw)
    if (n === null && !this.maxBufferRowsWarned) {
      this.maxBufferRowsWarned = true
      devWarn(MAX_LOADED_ROWS_INVALID_HINT)
    }
    return n
  }

  /**
   * 缓冲上界裁剪——缓冲超长时淘汰最旧行（保留最近 N 行），渲染窗口随缓冲收敛。
   * `anchor` 为真时同步回拉滚动位（淘汰把内容上移，视口回拉淘汰行数 × 行高——当前视口
   * 行不跳；不足一行高钳到 0 不为负）——data 替换的渲染路径不做锚定（内容整体重置，
   * 锚定由后续追加承担）。累计装载数不减：detail.start / hasMore 的游标链与到底判定
   * 与淘汰无关（见 infiniteLoadedCount 注释）。
   */
  private trimInfiniteBuffer(anchor: boolean): void {
    const max = this.maxBufferRows()
    if (max === null) return
    const overflow = this.infiniteRows.length - max
    if (overflow <= 0) return
    // 回拉量须在 splice 之前取（行偏移按淘汰前索引计，动态行高走能力前缀和同口径）
    const shift = anchor && this.wrap ? Math.min(this.wrap.scrollTop, this.rowTopOffset(overflow)) : 0
    this.infiniteRows.splice(0, overflow)
    if (shift > 0) this.writeScrollPosition(this.wrap!.scrollTop - shift)
  }

  /** infinite 的请求状态快照：与 server 同构，current 恒 1（infinite 无页码概念——current 属性写入不参与签名，不触发请求） */
  private infiniteRequestState(): RowsRequestState {
    return { ...this.rowsRequestState(), current: 1 }
  }

  /**
   * infinite 已装载行的累计装载坐标偏移 = 累计装载数 - 缓冲行数（钳 >= 0，即已淘汰行数）。
   * 淘汰只缩缓冲、不减累计计数：保留行的 `data-row-index` / 事件与结构槽 rowIndex /
   * `aria-rowindex`（以及展示集快照的 rowIndexByKey / keysByIndex）统一用累计装载坐标，
   * 淘汰不使保留行重新编号。非 infinite 恒 0（本地全量 / windowed 各自口径不变）；
   * data 替换、排序/过滤/refresh 重置缓冲时累计计数与缓冲同步清零 → 偏移归零。
   */
  private infiniteRowOffset(): number {
    if (!this.infiniteOn()) return 0
    return Math.max(0, this.infiniteLoadedCount - this.infiniteRows.length)
  }

  /**
   * 数据行号起点（全量同步 / 分批渲染的非虚拟循环共用；虚拟渲染经 computeOrdinals +
   * infiniteRowOffset 同口径）：windowed = 切片绝对行号，infinite = 累计装载偏移，
   * 其余形态从 0 起。
   */
  private dataRowStartIndex(): number {
    if (this.windowedOn()) return this._winMode.windowStart
    return this.infiniteRowOffset()
  }

  /**
   * infinite 请求接线（update 渲染路径统一入口）：与 syncServerRows 同一原因推导纯函数
   * （init 首载 / paginate=页大小变更 / sort / filter，全同值静默）。排序/过滤/页大小变更
   * 先重置装载缓冲（清 cursor/已装载/到底信号）再派首块请求；首次进入（lastRowsRequestState
   * 为 null）派 init 不重置（缓冲可能含宿主预填 data——init 响应由宿主决定是否覆盖）。
   * current 概念在 infinite 下不适用（不写入、不重置）；data 属性写不进状态签名——
   * 回填/替换是响应不是新请求（防请求循环）。
   */
  private syncInfiniteRows(): void {
    if (!this.infiniteOn()) return
    const state = this.infiniteRequestState()
    const plan = rowsRequestPlan(this.lastRowsRequestState, state)
    if (plan.reason === null) return
    if (plan.resetPage) this.resetInfiniteBuffer()
    this.dispatchRowsRequest(plan.reason)
  }

  /**
   * 滚动触底触发（infinite 专属）：滚动位置接近底部（距底不足 max(200px, 视口高 × 1.5)）
   * 且非在途（serverLoading 守卫）、且 hasMore（totalKnown 时装载满 total 短路；未知总数
   * 时以宿主空块信号为准）→ 派发 reason='load-more' 请求下一块。rAF 节流（滚动高频事件），
   * 独立于 scrollRaf 渲染帧句柄；派发后 loading 置位即在途守卫生效，重复触底不重发。
   */
  private probeInfiniteLoadMore(): void {
    if (!this.infiniteOn() || this.serverLoading || !this.infiniteHasMoreNow()) return
    if (!this.wrap) return
    if (this.infiniteLoadMoreRaf) return
    this.infiniteLoadMoreRaf = requestAnimationFrame(() => {
      this.infiniteLoadMoreRaf = 0
      const w = this.wrap
      // 回调时点状态复核（派发前置守卫全部重查——rAF 与状态写入间无同步保证）
      if (!w || !this.infiniteOn() || this.serverLoading || !this.infiniteHasMoreNow()) return
      if (!infiniteNearBottom({ scrollTop: w.scrollTop, clientHeight: w.clientHeight, scrollHeight: w.scrollHeight }))
        return
      this.dispatchRowsRequest('load-more')
      // 非属性通道状态变化（loading 置位）→ 强制全量渲染，底部 loading 行立即可见
      this.markRenderDirty()
      this.runUpdateAndNotify()
    })
  }

  /**
   * 追加已装载行（infinite 公开回填通道；与 `data` 属性的替换语义区分）：
   * - `rows` 追加进装载缓冲（保持宿主给定的块内顺序）；**空数组 = 「没有更多」到底信号**
   *   （total 未知场景宿主以此声明数据耗尽，组件记录后停止触底触发并显示「已到底」提示行）；
   * - `options.cursor` 记录为当前游标，下次 load-more 请求经 detail.cursor 原样回传；
   * - `options.total` 提供时同步 total 属性（aria-rowcount / hasMore 判定随之更新）；
   * - `options.requestId` 可选透传（宿主从 oas-rows-request detail 取）：提供时组件做
   *   序号守卫——与当前在途序号不符按晚到旧响应静默丢弃（devWarn 一次）；同序号重复
   *   回填按幂等静默忽略（devWarn 一次）。不提供时为自由通道（无请求身份，不做晚到/
   *   重复判定——预填/手动补充场景合法，请求序号校验由宿主自行承担）。
   * 非 infinite 生效形态调用：静默 no-op + 实例级一次性 devWarn（可诊断）。
   */
  appendRows(
    rows: Array<Record<string, unknown>>,
    options?: { cursor?: string; total?: number; requestId?: number },
  ): void {
    if (!this.infiniteOn()) {
      if (!this.infiniteAppendInactiveWarned) {
        this.infiniteAppendInactiveWarned = true
        devWarn(INFINITE_APPEND_INACTIVE_HINT)
      }
      return
    }
    const requestId = options?.requestId
    if (typeof requestId === 'number') {
      if (requestId !== this.rowsRequestId) {
        if (!this.infiniteLateAppendWarned) {
          this.infiniteLateAppendWarned = true
          devWarn(INFINITE_LATE_APPEND_HINT)
        }
        return
      }
      if (isDuplicateAppend(this.consumedInfiniteRequestId, requestId)) {
        if (!this.infiniteDuplicateAppendWarned) {
          this.infiniteDuplicateAppendWarned = true
          devWarn(INFINITE_DUPLICATE_APPEND_HINT)
        }
        return
      }
      // 消费登记（仅带 requestId 的通道登记——自由通道无请求身份，不做幂等语义）
      this.consumedInfiniteRequestId = requestId
    }
    const list = Array.isArray(rows) ? rows : []
    if (list.length > 0) {
      this.infiniteRows.push(...list)
      this.infiniteLoadedCount += list.length
      // 上界在场时淘汰最旧行（保留最近 N 行）+ 滚动锚定——渲染窗口与已装载集合收敛
      this.trimInfiniteBuffer(true)
    } else this.infiniteHostEnded = true
    // 回填即响应到达：清在途 loading 与失败条（server 形态经 ACC 属性写清态，本方法通道
    // 自清——loading 行/错误条随本轮 markRenderDirty 的全量渲染立即收敛）
    this.serverLoading = false
    this.serverError = false
    if (typeof options?.cursor === 'string') this.infiniteCursor = options.cursor
    if (options?.total != null && this.getAttribute('total') !== String(options.total)) {
      this.setAttribute('total', String(options.total))
    }
    // 非属性通道状态变化（装载缓冲追加/到底信号）→ 强制全量渲染（增量快路径不感知内部缓冲）
    this.markRenderDirty()
    this.runUpdateAndNotify()
    // 追加后视口仍在触底阈值内 → 主动续派下一块（复用 probeInfiniteLoadMore 的 rAF 节流与
    // 全套派发前置守卫：infinite 生效 / 非在途 / hasMore / 近底复核）。通行做法：块高
    // 小于「视口 + 阈值」时追加完成视口仍在底部附近，等用户再滚才会触发——渲染链路布防的
    // 回波吞位会把下一次真实滚动吞掉一拍，表现为「连续滚到底卡一次」；追加后主动续触发
    // 让视口持续在阈值内时自动续加载，直到离开阈值或宿主回空块（到底信号 hasMore 翻转，
    // probe 内守卫天然不派）。此刻 runUpdateAndNotify 已完成全量渲染，scrollHeight 是追加
    // 后的真实值，rAF 回调读到的几何即新布局态。
    this.probeInfiniteLoadMore()
  }

  /**
   * 失败条同步（update 全量渲染统一出口调用，loading/empty 早退路径同样覆盖）：
   * 可见性随 serverError 翻转；文案/按钮随 locale 刷新（renderEnvSignature 已含两个 key，
   * locale 切换必回落全量渲染走到这里）。幂等：节点为模板级持久节点，只改内容与 hidden。
   */
  private syncRowsErrorBar(): void {
    const bar = this.shadow.querySelector('.rows-error')
    if (!bar) return
    if (this.serverError) {
      bar.removeAttribute('hidden')
      const text = bar.querySelector('.rows-error-text')
      if (text) text.textContent = this.t('table.loadFailed')
      const retry = bar.querySelector('.rows-error-retry')
      if (retry) retry.textContent = this.t('table.retry')
    } else {
      bar.setAttribute('hidden', '')
    }
  }

  /**
   * 宿主失败通知通道（server 行模型）：requestId === 当前在途请求序号才生效——
   * 派发 `oas-rows-error`（detail 原样转发）+ 清在途 loading + 显示内建失败条
   * （role="alert"，重试按钮调 refreshRows()）。不设 serverLoading 前置门槛：成功回填
   * / 超时兜底回填已清 loading 后，同序号失败仍须生效（错误反馈不能因「无在途 loading」
   * 被吞）。晚到旧失败（序号不符）静默丢弃 + 实例级一次性 devWarn（可诊断性）。
   * 非生效形态静默 no-op（serverRowsActive 判定：client 模式无请求序号天然不匹配；
   * windowed 互斥 / total 缺失的离开形态下晚到失败同样不得在 client 渲染下点亮 server
   * 错误条——曾因只查 row-model 属性字面值，requestId:0 撞初始序号点亮了 client 页面）。
   * 同序号幂等收敛：每个 requestId 只应上报一次失败——重复上报一律静默丢弃（成功回填
   * 不登记序号，回填后同号首错仍生效），一次性 devWarn 可诊断。
   * rowsRequestId 单调递增不复位（宿主晚到守卫依赖单调性）。
   */
  reportRowsError(detail: { requestId: number; reason?: string; error?: unknown }): void {
    // serverRowsActive() 读 parse 缓存（_winMode）——成立前提是属性写经
    // attributeChangedCallback 同步驱动 update，宿主在事件监听/promise 回调上报时缓存已新；
    // 勿挪进 ACC 类同步路径（本写刚引发的 windowed 增删不在缓存里，ACC 时点是陈旧的）。
    // infinite 生效形态同样接受失败上报（同族取数形态共用失败通道；infiniteActive 为纯判定）
    if (!this.serverRowsActive() && !this.infiniteActive()) return
    if (detail?.requestId !== this.rowsRequestId) {
      if (!this.serverLateFailureWarned) {
        this.serverLateFailureWarned = true
        devWarn(SERVER_LATE_FAILURE_HINT)
      }
      return
    }
    if (this.reportedRowsRequestId === detail.requestId) {
      if (!this.serverDuplicateFailureWarned) {
        this.serverDuplicateFailureWarned = true
        devWarn(SERVER_DUPLICATE_FAILURE_HINT)
      }
      return
    }
    this.reportedRowsRequestId = detail.requestId
    this.serverLoading = false
    this.serverError = true
    this.emit('rows-error', { requestId: detail.requestId, reason: detail.reason, error: detail.error })
    // 非属性通道状态变化（loading/失败条）→ 强制全量渲染（跳过增量快路径）
    this.markRenderDirty()
    this.runUpdateAndNotify()
  }

  /**
   * 强制重发当前状态请求（server 行模型与 infinite）：reason='refresh'，绕过同值去重签名。
   * `{ purge: true }` 预留清缓存语义——组件侧无缓存（缓存层在 helper），等价 refresh
   * （参数仅收下不分支）。infinite 形态下 refresh = 重置装载缓冲（清 cursor/已装载/到底
   * 信号，hasMore 复位）+ 重发首块请求。client 模式 no-op（无取数协议可刷）。
   */
  refreshRows(options?: { purge?: boolean }): void {
    void options // 无组件内缓存：purge 等价 refresh（参数收下不分支，前向兼容预留）
    if (this.serverOn()) {
      this.dispatchRowsRequest('refresh')
    } else if (this.infiniteOn()) {
      this.resetInfiniteBuffer()
      this.dispatchRowsRequest('refresh')
    } else {
      return
    }
    // 非属性通道状态变化（loading 置位）→ 强制全量渲染，loading 行立即可见
    this.markRenderDirty()
    this.runUpdateAndNotify()
  }

  /**
   * column-virtual 声明生效判定：属性在场 + 无不兼容形态（多级表头 / span-method →
   * 告警一次并降级为普通渲染）。server 分组不在降级清单：组行与数据行同源消费
   * columnWindowSequence()（label 跨度按窗口内当前可见列重算、占位格不承载 label），
   * 几何逐格闭合——分组与列虚拟双生效（见 buildGroupRow 的窗口化组行口径）。
   */
  private columnVirtualOn(): boolean {
    if (!this.hasAttr('column-virtual')) return false
    if (this.headerDepth() > 1) {
      this.warnOnce(
        this.colVirtualWarned,
        'multi-header',
        '多级表头与 column-virtual 不兼容：已降级为普通渲染（column-virtual 已忽略）',
      )
      return false
    }
    if (this._spanMethod) {
      this.warnOnce(
        this.colVirtualWarned,
        'span-method',
        'span-method 与 column-virtual 不兼容（列窗口会破坏跨列合并）：已降级为普通渲染',
      )
      return false
    }
    return true
  }

  /**
   * 叶子列三段分组（column-virtual 的布局约定）：[fixed=left 段] [非固定段（列窗口作用域）] [fixed=right 段]。
   * 顺序不符（left 出现在 middle/right 之后、right 出现在 left/middle 之前等穿插布局）返回 null → 告警降级。
   */
  private splitColSegments(
    cols: TableColumn[],
  ): { left: TableColumn[]; middle: TableColumn[]; right: TableColumn[] } | null {
    const left: TableColumn[] = []
    const middle: TableColumn[] = []
    const right: TableColumn[] = []
    let phase = 0 // 0=left 1=middle 2=right
    for (const c of cols) {
      if (c.fixed === 'left') {
        if (phase >= 1) return null
        left.push(c)
      } else if (c.fixed === 'right') {
        phase = 2
        right.push(c)
      } else {
        if (phase === 2) return null
        phase = Math.max(phase, 1)
        middle.push(c)
      }
    }
    return { left, middle, right }
  }

  /**
   * column-virtual 列窗口同步：scrollLeft / 视口宽 / 列宽变化时重算 middle 段窗口；
   * 窗口变化时返回 true（由调用方触发重渲染）。rAF 由 scroll/resize handler 节流。
   * 列宽缓存按 middle 段列签名失效（key:width 逐列拼接比对，列宽定义变化必然重测）。
   */
  private syncColumnWindow(segments: { left: TableColumn[]; middle: TableColumn[]; right: TableColumn[] }): boolean {
    const w = this.wrap
    if (!w) return false
    const n = segments.middle.length
    const sig = segments.middle.map((c) => `${c.key}:${c.width ?? ''}`).join('|')
    if (!this.colWidthCache || this.colWidthCacheFor !== sig) {
      this.colWidthCache = new HeightCache()
      this.colWidthCache.configure(n, 100)
      for (let i = 0; i < n; i++) this.colWidthCache.measure(i, columnWidth(segments.middle[i]!))
      this.colWidthCacheFor = sig
    }
    const prefix: number[] = [0]
    for (let i = 0; i < n; i++) prefix.push((prefix[i] ?? 0) + this.colWidthCache.heightAt(i))
    // middle 段内容坐标换算：前置列（drag/check）+ left 固定段占据前缀宽 P，
    // 视口起点 scrollLeft 对应 middle 内容坐标 scrollLeft - P（不扣会窗口偏右、固定列右侧露空洞）
    const leading =
      (this.rowDragEnabled() ? DRAG_CELL_WIDTH : 0) +
      (this.hasAttr('checkable') ? CHECK_CELL_WIDTH : 0) +
      segments.left.reduce((acc, c) => acc + columnWidth(c), 0)
    // RTL 下规范实现 scrollLeft 为负值（Chrome/Firefox/Safari 现代版一致），取绝对值 = 从初始端滚出距离
    const start = Math.max(0, Math.abs(w.scrollLeft) - leading)
    const win = computeDynamicWindow(prefix, n, start, w.clientWidth, 2)
    if (win.start === this.colWin.start && win.end === this.colWin.end) return false
    this.colWin = win
    return true
  }

  /**
   * column-virtual 行/表头的单元格序列：[left 固定段] [左占位 colSpan] [middle 窗口列] [右占位 colSpan] [right 固定段]。
   * 非 column-virtual（_colSegments 为 null）返回全列 span=1（与旧版渲染完全等价）。
   * 占位项 col=null（渲染为无内容 td/th，colSpan 归并窗口外列；宽度由 colgroup 对应列求和）。
   */
  private columnWindowSequence(): Array<{ span: number; col: TableColumn | null }> {
    const segs = this._colSegments
    if (!segs) return this.effectiveColumns().map((col) => ({ span: 1, col }))
    // print 媒体恒全列（打印视图）：窗口外列是 colSpan 占位格、打印会缺列——与行窗口同口径展开
    if (this.printModeOn()) {
      return [...segs.left, ...segs.middle, ...segs.right].map((col) => ({ span: 1, col }))
    }
    const seq: Array<{ span: number; col: TableColumn | null }> = segs.left.map((col) => ({ span: 1, col }))
    const start = Math.min(Math.max(0, this.colWin.start), segs.middle.length)
    const end = Math.min(Math.max(start, this.colWin.end), segs.middle.length)
    if (start > 0) seq.push({ span: start, col: null })
    for (const col of segs.middle.slice(start, end)) seq.push({ span: 1, col })
    const rightN = segs.middle.length - end
    if (rightN > 0) seq.push({ span: rightN, col: null })
    seq.push(...segs.right.map((col) => ({ span: 1, col })))
    return seq
  }

  private tableHeight(): number {
    return Number(this.getAttr('height', '320')) || 320
  }

  /** 行高（方法名避开 row-height 属性的 camelCase rowHeight，防 property 赋值
   *  el.rowHeight=40 遮蔽原型方法，对齐 gantt 的 rowHeightPx 惯例） */
  private rowHeightPx(): number {
    return Number(this.getAttr('row-height', '40')) || 40
  }

  private sortBy(key: string, multi: boolean): void {
    // windowed：本地排序不执行（渲染路径在 windowed 下 sorts 恒空，行序不变）——
    // 排序状态写回与 oas-sort-change 照常派发，宿主做服务端排序后回填新窗口切片
    if (this.windowedOn()) this.warnWindowedOpsOnce()
    // 普通点击：整表重置为仅该列排序（asc→desc→清空）；shift 点击：多列累积/切换/移除该列
    const sorts = multi ? this.resolveSorts() : []
    const idx = sorts.findIndex((s) => s.key === key)
    if (!multi) {
      const existed = this.resolveSorts().find((s) => s.key === key)
      const nextOrder = !existed ? 'asc' : existed.order === 'asc' ? 'desc' : ''
      this.applySorts(nextOrder ? [{ key, order: nextOrder }] : [])
      this.emit('sort-change', { key, order: nextOrder })
      return
    }
    // 多列：点击已排序列 → 切换 asc↔desc 或移除；点击未排序列 → 追加到队尾（asc）
    if (idx >= 0) {
      const cur = sorts[idx]!
      if (cur.order === 'asc') sorts.splice(idx, 1, { key, order: 'desc' })
      else if (cur.order === 'desc') sorts.splice(idx, 1)
      else sorts.splice(idx, 1, { key, order: 'asc' })
    } else {
      sorts.push({ key, order: 'asc' })
    }
    this.applySorts(sorts)
    this.emit('sort-change', { key, order: sorts.find((s) => s.key === key)?.order ?? '' })
  }

  /** 统一写回排序状态：多列写 multi-sort，单列保留 sort-key/sort-order（向后兼容） */
  private applySorts(sorts: SortState[]): void {
    const active = sorts.filter((s) => s && s.order)
    if (active.length >= 2) {
      this.setAttribute('multi-sort', JSON.stringify(active.map((s) => ({ key: s.key, order: s.order }))))
      this.removeAttribute('sort-key')
      this.removeAttribute('sort-order')
    } else if (active.length === 1) {
      const only = active[0]!
      this.removeAttribute('multi-sort')
      this.setAttribute('sort-key', only.key)
      this.setAttribute('sort-order', only.order!)
    } else {
      this.removeAttribute('multi-sort')
      this.removeAttribute('sort-key')
      this.removeAttribute('sort-order')
    }
  }

  // ==================== 主动滚动写入：意图记账 / 守卫 / 帧尾恢复 ====================

  /**
   * 主动写回容器滚动位置（键盘导航 / 程序化滚动 / 帧尾恢复的统一入口）。
   *
   * 记一笔写入代次 + 意图位，供两条同帧竞态路径判定：
   * 1. 帧尾恢复（`handleScroll` 的 rAF 与 `update`）——代次在帧内变过说明已有更新的
   *    主动写入，不得再用帧首保存的旧值回写（「先滚动、后立刻按 Ctrl+End」曾被拉回原位置）；
   * 2. 意图守卫（`guardScrollIntent`）——写入后若干帧内，浏览器内部的非用户位移
   *    （滚动帧清空 tbody 后的焦点 reveal、滚动锚定、内容收缩钳制）可能把位置落回旧值，
   *    命中则写回意图位，键盘导航不被「回滚」。
   *
   * @internal 兼作 range 能力（键盘越界导航）的写入入口
   */
  writeScrollPosition(top: number, left?: number): void {
    const wrap = this.wrap
    if (!wrap) return
    // 主动写入是权威位：清掉既有回波吞位。帧尾恢复/意图守卫布防的吞位若因回波尚未触发而
    // 残留，不清则主动写入引发的唯一 scroll 事件被吞——tbody 不按新位重建、键盘导航死锁。
    // 写入随后 bump 代次，陈旧布防即使不清也会因代次比对失效；显式清是语义表达 + 双保险
    this.swallowScrollSeq = -1
    const targetLeft = left ?? wrap.scrollLeft
    this.scrollWriteSeq += 1
    this.armScrollIntent(top, targetLeft)
    wrap.scrollTop = top
    wrap.scrollLeft = targetLeft
  }

  /** 记录渲染保存前的滚动位与当时的写入代次：守卫据此区分「浏览器落回旧位置」与宿主另写的其它位置 */
  private saveScrollPosition(top: number, left: number): void {
    this.savedScroll = { top, left, seq: this.scrollWriteSeq }
  }

  /**
   * 帧尾恢复滚动位：代次在帧内变过（键盘导航 / 程序化滚动已写入新位置）时放弃旧值——
   * 主动写永远优先于恢复值，避免同帧写入被旧位置覆盖。
   */
  private restoreScrollPosition(seqAtSave: number, top: number, left: number): void {
    const wrap = this.wrap
    if (!wrap) return
    if (this.scrollWriteSeq !== seqAtSave) return
    if (wrap.scrollTop === top && wrap.scrollLeft === left) return
    const beforeTop = wrap.scrollTop
    const beforeLeft = wrap.scrollLeft
    // 统一入口写回（bump 代次 + 布意图位），写回**之后**布防——吞的是「本次写回代次」
    // 引发的 scroll 回波（清空 tbody 后钳制回 0 的自愈写回，弹回顶语义不变）。取舍：
    // 不用「不 bump 序的直写+布防」——直写绕过统一入口会丢意图位与代次记账，且让
    // 「主动写入清陈旧布防」出现绕行路径；代次布防让本吞位在回波未触发就来了更新的
    // 主动写入时自动失效（writeScrollPosition 显式清 + 代次比对），不会再吞掉
    // Ctrl+Home 等单发主动滚动的唯一 scroll 事件（导航死锁根因）。
    this.writeScrollPosition(top, left)
    // 写入可能被内容高度钳制（实际未位移，如目标超出当前可达上界）：没有回波可吞，
    // 不得布防——否则残留吞位会吞掉下一条真实 scroll 事件（键盘导航/窗口请求随之丢帧）
    if (scrollWriteMoved(beforeTop, wrap.scrollTop) || scrollWriteMoved(beforeLeft, wrap.scrollLeft)) {
      this.armScrollSwallow()
    }
  }

  /** 布防意图：写入位在 SCROLL_INTENT_FRAMES 帧内是权威位（用户手势立即解除） */
  private armScrollIntent(top: number, left: number): void {
    this.scrollIntent = { top, left, seq: this.scrollWriteSeq, frames: SCROLL_INTENT_FRAMES }
    if (this.scrollIntentRaf) return
    const tick = (): void => {
      this.scrollIntentRaf = 0
      const intent = this.scrollIntent
      if (!intent) return
      intent.frames -= 1
      if (intent.frames <= 0) {
        this.scrollIntent = null
        return
      }
      this.scrollIntentRaf = requestAnimationFrame(tick)
    }
    this.scrollIntentRaf = requestAnimationFrame(tick)
  }

  /**
   * 布防回波吞位：吞掉「当前写入代次」写入引发的下一个 scroll 事件。
   * 必须在写入落位**之后**调用（布防值 = 引发回波的写入代次；writeScrollPosition 内含
   * 清布防，写入前布防会被它自己清掉）。布防后代次再 bump（更新的主动写入）即自动失效——
   * handleScroll 只吞同代次事件，陈旧吞位不会跨写入存活。
   */
  private armScrollSwallow(): void {
    this.swallowScrollSeq = this.scrollWriteSeq
  }

  /** 用户手势（滚轮 / 触摸 / 按下滚动条）取消意图守卫与回波吞位：用户滚动永远优先于组件写入。
      键盘滚动路径（cancelScrollIntentOnKey）同款清理吞位——键盘滚动同为真实用户输入（同源豁免）。 */
  private cancelScrollIntent = (): void => {
    this.scrollIntent = null
    // 同步清回波吞位：吞位是异步回波守卫，只应吞「无用户意图的程序写入回波」（渲染链路
    // 写回 scrollTop 引发的下一个 scroll 事件）。用户手势到来 = 真实输入已开始，其后的
    // scroll 事件是用户的真实滚动，吞掉会丢一拍——tbody 不按新位重建、infinite 触底检测
    // 被跳过（连续滚到底「卡一次」的根因）。清吞位后若程序写入回波仍到来，按普通滚动处理：
    // 虚拟窗口按当前位幂等重建（同位无视觉变化）、probeInfiniteLoadMore 按浏览器报告位
    // 判定（手势后的报告位即用户真实位）——无锚定竞争副作用（意图守卫已被本手势摘除，
    // 回波不会被再次写回拦截）。
    this.swallowScrollSeq = -1
  }

  /** 键盘滚动（Arrow/Page/Home/End）取消意图守卫与回波吞位：焦点在滚动容器/单元格时按键滚动优先于组件写入。
      键盘滚动同为真实用户输入，与 pointer 手势同源豁免（清理语义同 cancelScrollIntent）——焦点在
      滚动容器时的原生键盘滚动（无导航写入布防）其后 scroll 事件是用户真实滚动，吞掉会丢一拍。
      注册在网格导航之前——导航自身的写入随后布新的意图，不会被本监听反向清掉。 */
  private cancelScrollIntentOnKey = (e: KeyboardEvent): void => {
    const k = e.key
    if (k.startsWith('Arrow') || k === 'PageUp' || k === 'PageDown' || k === 'Home' || k === 'End') {
      this.scrollIntent = null
      // 键盘滚动同为真实滚动意图：计入真实滚动代次（分批渲染末帧恢复让位）
      this.userScrollSeq += 1
      this.swallowScrollSeq = -1
    }
  }

  /**
   * 真实滚动意图代次 +1（分批渲染末帧恢复据此让位）：只有**会产生滚动位变化**的真实输入才计入。
   *
   * 与 `cancelScrollIntent` 的语义分开：后者绑 pointerdown / touchstart / wheel，是「主动写入守卫
   * 让位于用户手势」的取消语义，按压即成立（按下滚动条、按下行、触屏 tap 都要摘守卫）；
   * 但按压 / 点击本身不改变滚动位——若把它也算作「用户滚动」，分批期间点一下行/单元格/勾选框
   * 就会让末帧放弃恢复保存位，原滚动丢失缺陷在这类交互下复发。故本方法只绑 wheel /
   * touchmove / 滚动条拖动（见 noteScrollbarDrag），键盘滚动在 cancelScrollIntentOnKey 内计入。
   */
  private noteUserScrollGesture = (): void => {
    this.userScrollSeq += 1
  }

  /**
   * 拖动滚动条：pointerdown 命中的目标必须是滚动容器自身（`e.target === wrap`）才算滚动意图。
   * 依据：原生滚动条不属于 DOM 树，浏览器把滚动条上的按压派给拥有滚动条的元素（即 wrap）；
   * 而按下行 / 单元格 / 勾选框时 pointerdown 从子元素冒泡上来，target 仍是该子元素。因此
   * 「target === wrap」可把滚动条拖动与普通点击区分开（内容区按下不改变滚动位，不计入）。
   */
  private noteScrollbarDrag = (e: Event): void => {
    if (e.target === this.wrap) this.userScrollSeq += 1
  }

  /**
   * 意图守卫：组件刚写下的滚动位在若干帧内是权威值。
   *
   * 滚动帧清空 tbody 会连带拆掉聚焦单元格，浏览器会在随后的一两帧里把「聚焦元素 reveal」
   * 的位移补上（WebKit 实测：Ctrl+Home 写入 0 之后位置又被挪回末行 3966）；滚动锚定与
   * 内容收缩钳制同属这类非用户位移。它们落回的是**本帧保存的旧位置**附近——只有这种位移
   * 让位于主动写入；宿主另行写入的其它位置照常接受（不误伤程序化滚动）。
   */
  private guardScrollIntent(): void {
    const wrap = this.wrap
    const intent = this.scrollIntent
    const saved = this.savedScroll
    if (!wrap || !intent || !saved) return
    // 意图不比本帧保存的更新：没有同帧竞态，按普通滚动处理
    if (intent.seq <= saved.seq) return
    const top = wrap.scrollTop
    const left = wrap.scrollLeft
    // 意图已生效（浏览器报告的就是写入位）：不必拦
    if (Math.abs(top - intent.top) <= 1 && Math.abs(left - intent.left) <= 1) return
    // 落回本帧保存的旧位置：浏览器内部位移（焦点 reveal / 滚动锚定 / 内容收缩钳制）在
    // WebKit 实测可落在保存位 ±1 行内（Ctrl+Home 3960→末行 3966；Ctrl+End 0→区块内 26），
    // 故容差保留一行高。**用户滚动不会走到这里**：滚轮 / 触摸 / 按下 / 键盘（Arrow/Page/Home/End）
    // 都先经 cancelScrollIntent 摘掉意图（bind 里注册），40px 的原生键盘滚动因此不会被吞。
    const nearSaved = Math.abs(top - saved.top) <= this.rowHeightPx() && Math.abs(left - saved.left) <= 1
    this.scrollIntent = null
    if (!nearSaved) return
    // 落回旧位置：写回主动写入位，并吞掉这次位移触发的 scroll 事件（窗口按意图位重建）。
    // 直写不 bump 代次：布防的是当前写入代次（意图位布防时的代次）——此后若有更新的
    // 主动写入（bump 代次），本吞位同样陈旧失效，不吞新写入的事件
    wrap.scrollTop = intent.top
    wrap.scrollLeft = intent.left
    this.armScrollSwallow()
  }

  private handleScroll = (): void => {
    if (this.swallowScrollSeq >= 0) {
      const armed = this.swallowScrollSeq
      this.swallowScrollSeq = -1
      // 只吞「布防代次」自身写入引发的回波。布防后若有更新的主动写入（writeScrollPosition
      // 已清布防并 bump 代次），本次 scroll 事件按新写入位正常处理——tbody 按新位重建、
      // 键盘导航的 pendingFocus 落地（旧布尔守卫不分代次吞事件，曾致单发导航死锁）
      if (this.scrollWriteSeq === armed) return
    }
    // 同帧竞态：浏览器内部位移（焦点 reveal / 锚定）落回旧位置时让位于主动写入
    this.guardScrollIntent()
    // infinite 触底检测：必须在既有分支之前——非虚拟（无 height）infinite 不走后续
    // rAF 渲染路径，此处的独立检测是滚动触发的唯一入口；生效/在途/hasMore 守卫见方法内
    this.probeInfiniteLoadMore()
    // 滚动即隐藏溢出提示浮层（锚定格可能滚出视口，无孤儿浮层）
    this.hideCellTooltip()
    // 横向虚拟（column-virtual）：非行虚拟时也要按 scrollLeft 重算列窗口。
    // 用 _colSegments 在场判定（update 时已完成兼容形态判定），scroll 热路径不做全树走查
    if (this._colSegments && !this.isVirtual() && this.wrap) {
      if (this.scrollRaf) return
      this.scrollRaf = requestAnimationFrame(() => {
        this.scrollRaf = 0
        const segs = this._colSegments
        if (!segs) return
        if (this.syncColumnWindow(segs)) {
          this.markRenderDirty()
          this.update()
        }
      })
      return
    }
    if (!this.isVirtual() || !this.wrap) return
    if (this.scrollRaf) return
    this.scrollRaf = requestAnimationFrame(() => {
      this.scrollRaf = 0
      const body = this.shadow.querySelector('tbody')
      const head = this.shadow.querySelector('thead')
      if (!body || !head) return
      // 双开（行虚拟 × column-virtual）：横向滚动先同步列窗口——窗口变化时走整表更新
      //（含 thead 窗口序列重建；只重建 tbody 会让表头滞留旧窗口列、与表体错位）。
      // 纵向滚动帧窗口不变，仍走下方轻量 tbody 重建
      if (this._colSegments && this.syncColumnWindow(this._colSegments)) {
        this.markRenderDirty()
        this.update()
        return
      }
      const st = this.wrap!.scrollTop
      // I-1：横向滚动位置同样帧前保存——清空 tbody + 回锚 focus 曾把 scrollLeft 拉回锚格处
      const sl = this.wrap!.scrollLeft
      this.saveScrollPosition(st, sl)
      const rowKey = this.getAttr('row-key', 'key')
      const selected = this.getAttr('selected', '').split(',').filter(Boolean)
      const expanded = new Set(this.getAttr('expanded', '').split(',').filter(Boolean))
      // 滚动帧的数据口径与 update 完全一致（统一走 groupByEffective + 展示集缓存——
      // 孪生路径曾漏接互斥判定与过滤/分页切片：过滤行复活、分页失效，交叉审运行时复现）。
      // 展示集（visibleFlat + 序号前缀 + 行数）按签名缓存复用，滚动帧只做窗口切片，
      // 不再每帧重跑 O(总量) 的过滤切片 / 可见性过滤 / 序号扫描（visibleBuilds 诊断锁定）
      const groupBy = this.groupByEffective()
      const vis = this.displayWithCache(this.renderSorts(), rowKey, groupBy, expanded)
      let display = vis.display
      this._logicalRowCount = vis.logicalRows
      if (this.windowedOn()) {
        // windowed：可视窗口变化按需请求（reason=scroll）——必须在清空 tbody **之前**派发：
        // ① 清空后浏览器把 scrollTop 瞬时钳回 0（内容短于视口），此刻重读会算错期望区间
        //   （曾致 windowed 滚动回填在真实浏览器静默失效；st 帧头权威位一并直传）；
        // ② 宿主监听里常同步回填（嵌套 update）：此刻 live scrollTop 仍是权威位、嵌套渲染不歪；
        // ③ 请求后重取展示集（缓存按签名失效），帧尾用新切片渲染，不过期
        this.requestWindowIfNeeded('scroll', display, st)
        const fresh = this.displayWithCache(this.resolveSorts(), rowKey, this.groupByEffective(), expanded)
        this._logicalRowCount = fresh.logicalRows
        display = fresh.display
      }
      // windowed 重渲染前捕获焦点锚点（清空 tbody 会连带拆掉聚焦单元格）
      this.captureWindowedFocusAnchor()
      // 滚动窗口重渲染前静默取消进行中的编辑（委托 edit 能力）
      this.editCap?.settleEdit()
      // 写入代次在清空**前**重新捕获：windowed 请求可能触发宿主同步回填（嵌套 update 自有的
      // 保存/恢复会 bump 代次）——用旧代次会让帧尾恢复被「新写入优先」跳过、scrollTop 滞留
      // 钳制位 0，随后的补偿帧在 0 位重算期望区间把切片 ping 回起点（回填雪崩）
      const seqAtSave = this.scrollWriteSeq
      // 动态行高视口在清空任何内容**之前**捕获（清空 tbody 会让容器瞬时塌缩到表头高，
      // 渲染期读 clientHeight 会算出过小窗口——只渲染 buffer 行）
      if (this.autoHeightOn()) this.renderViewportSnap = this.dynamicViewport()
      // 稳定清空：防清空瞬间 scrollTop 被钳回 0（钳制曾把 windowed 回填 ping 回起点——雪崩）
      this.stableClearBody(body)
      if (this.windowedOn()) {
        this.renderWindowedBody(body, display, rowKey, selected, expanded, this.computeLayout(), st)
      } else {
        this.renderVirtualBody(body, display, rowKey, selected, expanded, this.computeLayout(), st, vis.ordinals)
      }
      body.style.minHeight = ''
      this.applyGridSemantics()
      this.applyHandleRovingTabindex()
      this.applyRowAriaSemantics()
      this.applyStickyRows()
      // windowed 重渲染后按锚点恢复焦点（行仍在窗口内才恢复）；滚动帧路径用
      // preventScroll 回锚且不 scrollIntoView（I-1：否则横向滚动每帧被拉回锚格）
      this.restoreWindowedFocusAnchor(true)
      // 清空曾把 scrollTop 钳回 0、回锚 focus 曾改写 scrollLeft：内容铺满后一并恢复
      //（窗口按 st 算，纵向视觉不跳；横向停在用户滚到的位置，不被锚点拉回）
      // 帧内若有更新的主动写入（键盘导航 / 程序化滚动），新写入优先——旧值不回写
      this.restoreScrollPosition(seqAtSave, st, sl)
      // windowed：滚动事件 detail 的窗口按全量行数计（绝对行下标；与 oas-window-request 同坐标系）；
      // 动态行高（windowed/本地）走前缀和几何——windowed 动态口径为视觉条目（含 expand，与
      // 请求映射的 visualStart/visualEnd 同坐标系）；定高路径逐字节不变
      const win = this.windowedOn()
        ? this.autoHeightOn() && this.autoHeightCap
          ? this.autoHeightCap.window(st, this.dynamicViewport())
          : computeVirtualWindow(st, this.tableHeight(), this.rowHeightPx(), this._winMode.total)
        : this.rowWindow(st, this.tableHeight(), display.length)
      this.emit('scroll', { scrollTop: st, start: win.start, end: win.end })
    })
  }

  // ==================== windowed：服务端行窗口协议（oas-window-request） ====================

  /**
   * windowed 展示集（请求映射用）：与渲染路径同源（displayWithCache 缓存复用，通常命中）——
   * windowed 下本地排序/分组恒关，expanded 直读属性。
   */
  private windowedDisplay(): FlatRow[] {
    const expanded = new Set(this.getAttr('expanded', '').split(',').filter(Boolean))
    return this.displayWithCache([], this.getAttr('row-key', 'key'), '', expanded).display
  }

  /**
   * 期望区间 + 可视窗口的视觉坐标（渲染与请求共用 abs/flow 记账）：
   * - 可视窗口按视觉总行数计算（协议生效 = visual-total；未生效 = 数据 total + 当前切片
   *   expand 数——与渲染窗口同源，防「渲染窗口与请求区间坐标系不一致」漂移）；
   * - 切片内存在 expand 条目（或视觉协议生效）时，期望区间由 `mapVisualWindowToData` 把
   *   可视窗口按 flow 相交条目投影回数据坐标（覆盖真实可见数据行及其 expand 属主行，
   *   不再按均匀 data 网格猜测）；无 expand 且无协议时保持旧公式（逐值等价，既有用例不变）。
   * `mapped` 标记映射路径是否生效——生效时派发的 detail 附带 visualStart/visualEnd。
   */
  private windowedRequestNeed(
    scrollTop: number,
    display: FlatRow[],
  ): { start: number; end: number; visualStart: number; visualEnd: number; mapped: boolean } {
    const mode = this._winMode
    const ih = this.rowHeightPx()
    const { items, visualTotal } = this.windowedFlowItems(display)
    const cap = this.autoHeightCap
    const dynamic = this.autoHeightOn()
    // row-auto-height：可视窗口走前缀和二分；映射按真实像素相交（mapVisualWindowToDataDynamic）
    const vis =
      dynamic && cap
        ? cap.window(scrollTop, this.dynamicViewport())
        : computeVirtualWindow(scrollTop, this.tableHeight(), ih, visualTotal)
    const mapped = this._visualProto !== null || items.some((it) => it.kind === 'expand')
    const need = mapped
      ? dynamic && cap
        ? mapVisualWindowToDataDynamic(
            vis,
            cap.offsetOf(vis.start),
            cap.offsetOf(vis.end),
            items,
            (it) => this.winItemHeight(cap, it.kind, (it as unknown as { v: number }).v),
            mode.total,
            WINDOW_MARGIN,
          )
        : mapVisualWindowToData(vis, items, ih, mode.total, WINDOW_MARGIN)
      : expandWindow(vis.start, vis.end, mode.total, WINDOW_MARGIN)
    return { start: need.start, end: need.end, visualStart: vis.start, visualEnd: vis.end, mapped }
  }

  /**
   * 按可视行窗口计算期望区间并按需派发 `oas-window-request`（detail `{ start, end, reason }`，
   * 半开、绝对行下标；映射路径另附 `visualStart` / `visualEnd` 可视窗口视觉坐标）。
   * 去重语义：同一期望区间（含视觉字段）不重复派发；期望区间被已装载区间覆盖时
   * 重置去重状态（之后覆盖情况变化可对同一区间再派）。
   * 非虚拟（无 height）windowed：全部已装载行即视口内容，没有滚动进入未装载区的通道——
   * 不外扩请求（否则「请求 margin → 装载 → 更大 margin」发散），初始装载由宿主自理。
   */
  private requestWindowIfNeeded(reason: WindowRequestReason, display?: FlatRow[], scrollTop?: number): void {
    const mode = this._winMode
    if (!mode.windowed || !this.isVirtual()) return
    // scrollTop 显式传入优先：滚动帧在 request 之前会清空 tbody，浏览器随内容短于视口把
    // scrollTop 瞬时钳回 0——此刻重读容器得到 0，期望区间算回装载区、回填静默失效
    //（windowed 滚动回填的真实浏览器缺陷，happy-dom 无布局不钳制故单测不可见）
    const st = scrollTop ?? this.wrap?.scrollTop ?? 0
    const need = this.windowedRequestNeed(st, display ?? this.windowedDisplay())
    if (windowCovered(need, mode.loaded)) {
      this.winReq = null
      return
    }
    const req: { start: number; end: number; visualStart?: number; visualEnd?: number } = {
      start: need.start,
      end: need.end,
    }
    if (need.mapped) {
      req.visualStart = need.visualStart
      req.visualEnd = need.visualEnd
    }
    if (sameWindow(req, this.winReq)) return
    // 先记后派：监听器同步回填时去重状态已就位（winReq 含视觉字段，供同窗口去重比较）
    this.winReq = req
    if (need.mapped) {
      this.emit('window-request', {
        start: need.start,
        end: need.end,
        reason,
        visualStart: need.visualStart,
        visualEnd: need.visualEnd,
      })
    } else {
      this.emit('window-request', { start: need.start, end: need.end, reason })
    }
  }

  /**
   * 键盘导航越界（渲染矩阵末端 / 切片边界）：以「目标绝对行」为中心算出期望区间并派发
   * `oas-window-request`（reason=scroll，与滚动同语义：键盘导航隐含滚动意图），使宿主回填后
   * 该行可达；越界不得静默。去重与覆盖判定与 requestWindowIfNeeded 同源（共享 winReq）。
   * 目标 abs 仍决定数据 need；visualStart/visualEnd 按当前可视窗口补齐（映射路径附带）。
   * 非 windowed / 目标越出 [0,total) / 期望区间已被装载覆盖 → 不派发（返回 false）。
   */
  private requestWindowForRow(absRow: number): boolean {
    const mode = this._winMode
    if (!mode.windowed) return false
    if (absRow < 0 || absRow >= mode.total) return false
    const need = expandWindow(absRow, absRow + 1, mode.total, WINDOW_MARGIN)
    if (windowCovered(need, mode.loaded)) return false
    const vis = this.windowedRequestNeed(this.wrap?.scrollTop ?? 0, this.windowedDisplay())
    const req: { start: number; end: number; visualStart?: number; visualEnd?: number } = {
      start: need.start,
      end: need.end,
    }
    if (vis.mapped) {
      req.visualStart = vis.visualStart
      req.visualEnd = vis.visualEnd
    }
    if (sameWindow(req, this.winReq)) return true
    this.winReq = req
    if (vis.mapped) {
      this.emit('window-request', {
        start: need.start,
        end: need.end,
        reason: 'scroll',
        visualStart: vis.visualStart,
        visualEnd: vis.visualEnd,
      })
    } else {
      this.emit('window-request', { start: need.start, end: need.end, reason: 'scroll' })
    }
    return true
  }

  /**
   * 滚动容器尺寸变化（ResizeObserver 路径，rAF 节流后到达）：
   * - column-virtual 在场：列窗口同步（原行为）；
   * - windowed：视口尺寸变化 → 可见行数变化 → 按需请求（reason=resize）+ 重渲染；
   * - 本地虚拟 × row-auto-height：可见行数由容器高决定（隐藏态 0 高 → 可见后必须重算窗口，
   *   否则只渲染 buffer 行、下方整片留白）。定高路径窗口只依赖 scrollTop/height 档，无需重渲染。
   */
  private onWrapResize = (): void => {
    const segs = this._colSegments
    if (segs && this.syncColumnWindow(segs)) {
      this.markRenderDirty()
      this.update()
      return
    }
    if (this.windowedOn()) {
      this.requestWindowIfNeeded('resize')
      this.markRenderDirty()
      this.update()
      return
    }
    if (this.autoHeightOn()) {
      this.markRenderDirty()
      this.update()
      return
    }
    // 普通表（无列/行窗口、非动态行高）：容器隐藏→可见等尺寸变化不触发重渲染，这里补一次
    // 吸顶 scroll-padding 重测——隐藏期间测量 0 跳写，恢复可见后在此补写（SC 2.4.11）。
    // 窗口类形态上方分支已随 update() 重渲染走 applyStickyRows → syncStickyScrollPad，不重复。
    this.syncStickyScrollPad()
  }

  // ==================== 单元格展示辅助（core 渲染；编辑能力退出时也经 paintCell 复用 cellNode） ====================

  /** 稳定清空 tbody：先垫住当前高度再清空——滚动容器在内容瞬间短于视口时会把 scrollTop
      钳回 0，钳制生成的弹跳 scroll 事件在 windowed 下会把宿主回填 ping 回起点（回填雪崩）；
      tbody 的 min-height 在表格布局里即最小高度语义，渲染完成后由调用方移除。
      读 offsetHeight 强制布局是安全的：调用点内容必定铺满（清空之前） */
  private stableClearBody(body: HTMLElement): void {
    const h = body.offsetHeight
    if (h > 0) body.style.minHeight = `${h}px`
    body.innerHTML = ''
  }

  private readonly resolveCellFormat = createCellFormatResolver(this)

  /** 单元格展示文本（select 列按选项 label 展示；type 列取类型化文本形态；render 函数优先） */
  private cellText(col: TableColumn, row: Record<string, unknown>): string {
    if (col.actions) return ''
    const raw = row[col.key]
    if (col.editor === 'select' && Array.isArray(col.editOptions) && col.editOptions.length > 0) {
      const opt = col.editOptions.find((o) => String(o.value) === String(raw ?? ''))
      if (opt) return opt.label
    }
    if (col.render) {
      // summary/合计等文本路径：render 可能返回 Node/元素（cellNode 用之），此处只取字符串或回退原文
      const rendered = col.render(row)
      return typeof rendered === 'string' ? rendered : String(raw ?? '')
    }
    if (col.type && col.type !== 'text') return typeCellText(col, raw, this.resolveCellFormat())
    return String(raw ?? '')
  }

  /** 单元格渲染：render 返回 Node/元素则直接挂载（富内容），否则文本节点；type 列（无自定义渲染/模板时）走类型化默认渲染 */
  private cellNode(col: TableColumn, row: Record<string, unknown>): Node | null {
    if (col.actions) return null
    const raw = row[col.key]
    // select 编辑器：非编辑态展示 label（editOptions 映射），与 cellText 一致
    if (col.editor === 'select' && Array.isArray(col.editOptions) && col.editOptions.length > 0) {
      const opt = col.editOptions.find((o) => String(o.value) === String(raw ?? ''))
      return document.createTextNode(opt ? opt.label : String(raw ?? ''))
    }
    if (col.render) {
      const rendered = col.render(row)
      return rendered == null
        ? document.createTextNode(String(raw ?? ''))
        : typeof rendered === 'string'
          ? document.createTextNode(rendered)
          : rendered
    }
    if (col.cellTemplate) {
      return hydrateRowTemplate(col.cellTemplate, row)
    }
    // 列字段类型默认渲染（render/cellTemplate 自定义渲染优先于 type）
    if (col.type && col.type !== 'text') {
      const node = buildTypeCellNode(col, raw, this.resolveCellFormat())
      if (node) return node
    }
    return document.createTextNode(String(raw ?? ''))
  }

  /** 编辑能力未注入但检测到编辑相关配置时 dev 告警（同值去重，提示纯核消费者显式 import 编辑能力包或换回主路径） */
  private warnEditCapability(): void {
    if (this.editCap) return
    const needsEdit =
      this.hasAttr('editable') ||
      this.hasAttr('edit-controlled') ||
      this.flattenLeaves(this._columns).some((c) => c.editable || c.actions)
    if (needsEdit) warnEditNotImported()
  }

  // ==================== 吸顶行 ====================

  private stickyRowCount(): number {
    const n = Number(this.getAttr('sticky-rows', ''))
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0
  }

  /**
   * 为前 N 行写入 data-sticky 与逐行 top 偏移。
   * top 基准 = 表头高度（表头本身已 sticky top:0），逐行累加行高；
   * happy-dom 无排版测量（offsetHeight 为 0），真实偏移由浏览器排版决定。
   */
  /**
   * 吸顶表头 scroll-padding 同步（WCAG 2.4.11 焦点不被遮挡）：
   * - 值写 CSS 自定义属性 --oas-table-sticky-scroll-pad，由 shade CSS 的
   *   `.table-scroll { scroll-padding-block-start: var(…) }` 消费——不走内联
   *   scroll-padding：内联样式会盖宿主 ::part(scroll) 的同名覆盖（内联 > 外层 part 规则）；
   *   变量通道下宿主可直接 `::part(scroll) { scroll-padding-block-start: … }` 优先接管；
   * - show-header 关闭（thead 不铺表头行；thead 元素本身恒在）→ 清变量回缺省 0，
   *   旧表头高度不残留；
   * - 测量 ≤0（容器 display:none / 无排版环境）：不写——0 会盖掉已写入的有效值；
   *   尺寸恢复由 onWrapResize（ResizeObserver 路径）重测补写。
   */
  private syncStickyScrollPad(): void {
    const scroller = this.shadow.querySelector<HTMLElement>('.table-scroll')
    if (!scroller) return
    // 表头有效性看「thead 里有 th」（show-header=false 只是不铺行，thead 空壳仍在）；
    // 高度仍测 thead 整体（多级表头多行累加）
    const stickyHead = this.shadow.querySelector('thead')
    if (!stickyHead || !stickyHead.querySelector('th')) {
      scroller.style.setProperty('--oas-table-sticky-scroll-pad', '')
      return
    }
    const h = stickyHead.offsetHeight
    if (h <= 0) return
    scroller.style.setProperty('--oas-table-sticky-scroll-pad', `${h}px`)
  }

  private applyStickyRows(): void {
    // WCAG 2.4.11 焦点不被遮挡（Minimum）：表头 sticky top:0 吸顶，键盘 Tab/网格导航把行滚入
    // 视口时浏览器按 scroll-padding 预留吸顶表头高度，焦点行不再被表头盖住。
    // 表头高度依赖排版测量（happy-dom 为 0 → 不写入），随本函数在全部渲染路径同步。
    this.syncStickyScrollPad()
    const count = this.stickyRowCount()
    if (count === 0) return
    const body = this.shadow.querySelector('tbody')
    const thead = this.shadow.querySelector('thead')
    if (!body || !thead) return
    let top = thead.offsetHeight
    let remaining = count
    for (const tr of body.querySelectorAll('tr')) {
      if (remaining <= 0) break
      if (!tr.classList.contains('row') && !tr.classList.contains('expand-row')) continue
      tr.setAttribute('data-sticky', 'true')
      const h = tr.offsetHeight
      for (const td of tr.querySelectorAll('td')) td.style.top = `${top}px`
      top += h
      remaining--
    }
  }

  /** 列来源解析：columns attribute（显式声明）优先；未声明时回落 <oas-table-column> 子元素声明式通道 */
  private resolveColumns(): TableColumn[] {
    const raw = this.getAttr('columns', '')
    if (raw) {
      try {
        const cols = JSON.parse(raw)
        return Array.isArray(cols) ? cols.filter((c) => c && typeof c.key === 'string') : []
      } catch {
        return []
      }
    }
    return this.parseChildColumns()
  }

  /** 解析 light DOM 的 <oas-table-column> 数据载体为 TableColumn[]（递归嵌套子列 → children/多级表头） */
  private parseChildColumns(): TableColumn[] {
    const cols: TableColumn[] = []
    for (const child of Array.from(this.children)) {
      if (child.tagName === 'OAS-TABLE-COLUMN') cols.push(this.childToColumn(child))
    }
    return cols
  }

  /** 单个 <oas-table-column> → TableColumn（属性对齐字段，默认插槽文本为 title 兜底，嵌套子列递归） */
  private childToColumn(el: Element): TableColumn {
    // key 双通道：`key` 直读 + `data-key` 兜底——`key` 是 Vue 模板保留字（vnode key），
    // 在 Vue 宿主（含文档站）里会被剥离不到 DOM，声明式通道在 Vue 下必须用 data-key
    const col: TableColumn = {
      key: el.getAttribute('key') ?? el.getAttribute('data-key') ?? '',
      title: this.childColumnTitle(el),
    }
    if (el.hasAttribute('sortable')) col.sortable = true
    if (el.hasAttribute('hidden')) col.hidden = true
    if (el.hasAttribute('filterable')) col.filterable = true
    if (el.hasAttribute('merge')) col.merge = true
    if (el.hasAttribute('editable')) col.editable = true
    if (el.hasAttribute('actions')) col.actions = true
    if (el.hasAttribute('serial-number')) col.serialNumber = true
    if (el.hasAttribute('ellipsis')) col.ellipsis = true
    const width = el.getAttribute('width')
    if (width) col.width = width
    const align = el.getAttribute('align')
    if (align) col.align = align as TableColumn['align']
    const headerAlign = el.getAttribute('header-align')
    if (headerAlign) col.headerAlign = headerAlign as TableHeaderAlign
    const fixed = el.getAttribute('fixed')
    if (fixed) col.fixed = fixed as TableColumn['fixed']
    const editor = el.getAttribute('editor')
    if (editor) col.editor = editor as TableColumn['editor']
    // 列字段类型通道（type/currency/options 对齐 TableColumn 字段）
    const colType = el.getAttribute('type')
    if (colType) col.type = colType as TableColumn['type']
    const currency = el.getAttribute('currency')
    if (currency) col.currency = currency
    const options = el.getAttribute('options')
    if (options) {
      try {
        const parsed = JSON.parse(options)
        if (Array.isArray(parsed)) col.options = parsed
      } catch {
        /* 非法 options 忽略 */
      }
    }
    const summary = el.getAttribute('summary')
    if (summary) col.summary = summary as TableColumn['summary']
    const filters = el.getAttribute('filters')
    if (filters) {
      try {
        const parsed = JSON.parse(filters)
        if (Array.isArray(parsed)) col.filters = parsed
      } catch {
        /* 非法 filters 忽略 */
      }
    }
    // 声明式校验规则：纯配置对象，attribute JSON 可表达（pattern 用字符串形态；
    // RegExp 只能走 property 通道—— 的 fail-closed 语义在规则求值处生效）
    const rulesRaw = el.getAttribute('rules')
    if (rulesRaw) {
      try {
        const parsed: unknown = JSON.parse(rulesRaw)
        if (Array.isArray(parsed)) col.rules = parsed as TableValidationRule[]
      } catch {
        /* 非法 rules JSON 忽略 */
      }
    }
    // sorter 是函数通道（(a, b) => number）——子元素 attribute 无法携带函数；误传字符串
    // （如 sorter="byLength"）静默无效，devWarn 一次性提示走 columns property 通道（同款）
    if (el.hasAttribute('sorter') && !this.childSorterAttrWarned) {
      this.childSorterAttrWarned = true
      devWarn(
        '[oas-table] <oas-table-column sorter="...">：sorter 是 property 函数通道（(a, b) => number），attribute 无法携带函数——请改用 columns property 赋值',
      )
    }
    const kids: TableColumn[] = []
    for (const c of Array.from(el.children)) {
      if (c.tagName === 'OAS-TABLE-COLUMN') kids.push(this.childToColumn(c))
    }
    if (kids.length > 0) col.children = kids
    // 单元格模板（cellTemplate）：普通 <template>（无 data-role="header"）
    const cellTpl = el.querySelector<HTMLTemplateElement>('template:not([data-role="header"])')
    if (cellTpl) col.cellTemplate = cellTpl
    // 自定义列头模板（headerTemplate）：<template data-role="header">
    const headerTpl = el.querySelector<HTMLTemplateElement>('template[data-role="header"]')
    if (headerTpl) col.headerTemplate = headerTpl
    return col
  }

  /** 列标题：title 属性优先，否则默认插槽文本（trim） */
  private childColumnTitle(el: Element): string {
    const title = el.getAttribute('title')
    if (title) return title
    let text = ''
    for (const node of el.childNodes) text += node.textContent ?? ''
    return text.trim()
  }

  /** 子元素声明式通道观察器：light DOM <oas-table-column> 增删/属性/文本变化 → 重解析列 */
  private ensureChildColumnsObserver(): void {
    if (this.childColumnsObserver) return
    // light DOM 变更不在渲染签名内（签名只快照宿主自身属性）——先强制全量再更新，
    // 防止增量快路径把子元素列声明 / empty / filter-icon 插槽变更吞成 no-op
    const observer = new MutationObserver(() => {
      this.markRenderDirty()
      this.runUpdateAndNotify()
    })
    observer.observe(this, {
      childList: true,
      subtree: true,
      attributes: true,
      characterData: true,
      attributeFilter: [
        'key',
        'data-key',
        'title',
        'sortable',
        'width',
        'align',
        'header-align',
        'fixed',
        'hidden',
        'serial-number',
        'ellipsis',
        'merge',
        'filterable',
        'filters',
        'rules',
        'summary',
        'editable',
        'editor',
        'type',
        'currency',
        'options',
        'actions',
        'slot',
        'data-role',
      ],
    })
    this.childColumnsObserver = observer
    this.onCleanup(() => {
      observer.disconnect()
      this.childColumnsObserver = null
    })
  }

  private parse(): void {
    // 列定义经 property 赋值且含函数时，内存 `_columns` 已是权威（attribute JSON 无函数），跳过重解析
    if (!this._columnsFromProperty) {
      this._columns = this.resolveColumns()
    }
    try {
      const keys = JSON.parse(this.getAttr('column-keys', '[]'))
      this._columnKeys = Array.isArray(keys) ? keys.filter((k) => typeof k === 'string') : []
    } catch {
      this._columnKeys = []
    }
    try {
      const rows = JSON.parse(this.getAttr('data', '[]'))
      this._data = Array.isArray(rows) ? rows.filter((r) => r && typeof r === 'object') : []
    } catch {
      this._data = []
    }
    // 任一（含嵌套 children）数据行存在非空 expand 字段 → 展示行尾展开列
    this._expandable = this._data.some((r) => rowHasExpand(r))
    // windowed 模式解析：windowed 属性在场且 total 为合法正数才生效
    //（total 为 0 / 非法 → 回落普通模式，行为不变）；退出 windowed 时重置首帧 init 标记
    this._winMode = readWindowedMode(
      this.hasAttr('windowed'),
      Number(this.getAttr('total', '')),
      Number(this.getAttr('window-start', '0')),
      this._data.length,
    )
    if (!this._winMode.windowed) this.winInitDone = false
    // windowed × 树形懒装载契约（2026-11-04 设计稿）：切片行带 hasChildren: true 元数据即树形模式——
    // 展开由宿主控制（toggle 只派发 oas-expand），子孙经宿主回填平铺切片；行号口径 = 拍平数据行序。
    // 仅认 hasChildren 字段（嵌套 children 数组在 windowed 下维持 legacy 忽略语义，不触发本模式）
    this._winTree = this._winMode.windowed && this._data.some((r) => r['hasChildren'] === true)
    // 可选视觉协议解析（windowed 之上叠加；缺失/非法/只有其一 → devWarn 一次并整体回落）
    this._visualProto = this.readVisualProtocol()
  }

  /**
   * 可选视觉协议（visual-total / visual-start）解析：两属性**同时有效**才启用——
   * - `visual-total`：全量视觉行数（数据行 + 行内嵌展开内容行），有限、截断取整、>0，
   *   且不得小于数据 total；
   * - `visual-start`：当前切片 data[0] 的视觉行号，有限、截断取整、∈ [0, visual-total]。
   * 仅 windowed 生效（视觉坐标只作用于 windowed 渲染/请求）；两属性都缺席 → 静默不启用
   * （既有宿主零打扰）；有任一属性在场但不满足上式 → devWarn 一次并整体回落当前模型
   * （不部分生效，防宿主误以为视觉坐标已被采纳）。
   */
  private readVisualProtocol(): { total: number; start: number } | null {
    if (!this._winMode.windowed) return null
    const hasTotal = this.hasAttr('visual-total')
    const hasStart = this.hasAttr('visual-start')
    if (!hasTotal && !hasStart) return null
    const totalRaw = Number(this.getAttr('visual-total', ''))
    const startRaw = Number(this.getAttr('visual-start', ''))
    const total = Number.isFinite(totalRaw) ? Math.trunc(totalRaw) : Number.NaN
    const start = Number.isFinite(startRaw) ? Math.trunc(startRaw) : Number.NaN
    const valid =
      hasTotal &&
      hasStart &&
      Number.isFinite(total) &&
      total > 0 &&
      total >= this._winMode.total &&
      Number.isFinite(start) &&
      start >= 0 &&
      start <= total
    if (!valid) {
      this.warnVisualProtocolOnce()
      return null
    }
    return { total, start }
  }

  // ==================== 插件机制（.plugins 实例注入） ====================

  /**
   * `.plugins` 同步入口：先按 name diff 移除（逆序 cleanup），再按数组顺序 setup 新增项。
   * 未连接时只做登记（connected 首渲染前接管）；无插件时立即返回（零开销）。
   */
  private syncPlugins(): void {
    if (!this._plugins.length && !this.pluginRecords.length) return
    // 移除：当前在册但新列表已不含（逆序执行：后 setup 的先清理）
    if (this.pluginRecords.length > 0) {
      const desired = new Set(this._plugins.map((plugin) => plugin.name))
      for (let i = this.pluginRecords.length - 1; i >= 0; i--) {
        const record = this.pluginRecords[i]!
        if (desired.has(record.name)) continue
        this.runPluginCleanup(record)
        this.pluginRecords.splice(i, 1)
      }
    }
    if (!this.isConnected) return
    const seen = new Set<string>()
    for (const plugin of this._plugins) {
      if (seen.has(plugin.name)) {
        this.warnOnce(this.pluginWarned, `duplicate:${plugin.name}`, `plugins 重名「${plugin.name}」已忽略（保留首个）`)
        continue
      }
      seen.add(plugin.name)
      // 已在册（含 setup 失败的占位记录：按契约不重试）
      if (this.pluginRecords.some((record) => record.name === plugin.name)) continue
      if (RESERVED_PLUGIN_NAMES.has(plugin.name) || hasTableCapability(plugin.name)) {
        this.warnOnce(
          this.pluginWarned,
          `reserved:${plugin.name}`,
          `插件名「${plugin.name}」与官方能力同名，已拒绝 setup（能力 > 插件）`,
        )
        continue
      }
      const record: PluginRecord = { name: plugin.name, cleanup: null, cleanups: [], failed: false }
      // 先登记再 setup：setup 内部同步注册的 onCleanup 需要落在本条记录上
      this.pluginRecords.push(record)
      try {
        const returned = plugin.setup(this.buildPluginApi(record))
        if (typeof returned === 'function') record.cleanup = returned
      } catch (error) {
        record.failed = true
        this.warnOnce(
          this.pluginWarned,
          `setup:${plugin.name}`,
          `插件「${plugin.name}」setup 抛错（已隔离，不重试）：${String(error)}`,
        )
      }
    }
  }

  /** 断开连接：逆序全量 cleanup（重连时由 connectedCallback 重新 setup） */
  private cleanupPlugins(): void {
    for (let i = this.pluginRecords.length - 1; i >= 0; i--) this.runPluginCleanup(this.pluginRecords[i]!)
    this.pluginRecords.length = 0
  }

  /**
   * 单个插件的清理：先执行 `api.onCleanup` 注册的回调（LIFO——后注册的依赖先释放），
   * 再执行 setup 返回的清理函数。任一抛错吞掉并 devWarn 一次，不影响其余插件。
   */
  private runPluginCleanup(record: PluginRecord): void {
    for (let i = record.cleanups.length - 1; i >= 0; i--) this.runPluginStep(record, record.cleanups[i]!)
    record.cleanups.length = 0
    const cleanup = record.cleanup
    record.cleanup = null
    if (cleanup) this.runPluginStep(record, cleanup)
  }

  private runPluginStep(record: PluginRecord, step: () => void): void {
    try {
      step()
    } catch (error) {
      this.warnOnce(
        this.pluginWarned,
        `cleanup:${record.name}:${String(error)}`,
        `插件「${record.name}」cleanup 抛错（已吞掉）：${String(error)}`,
      )
    }
  }

  /** 每个插件一份宿主 API（onCleanup 绑定到该插件记录）；无插件时不构造任何对象 */
  private buildPluginApi(record: PluginRecord): TablePluginHostApi {
    const host = this
    const attr = (name: string): string => host.getAttr(name, '')
    const writeAttr = (name: string, value: string): void => host.setAttribute(name, String(value))
    return {
      on: (type, listener, options) => {
        host.addEventListener(type, listener, options)
        return () => host.removeEventListener(type, listener, options)
      },
      off: (type, listener, options) => host.removeEventListener(type, listener, options),
      // 组件通道：短名自动补 oas-（与组件内部 emit 同一出口）；on/off 仍是原生 DOM 语义
      emit: (name, detail, options) => host.emit(name.startsWith('oas-') ? name.slice(4) : name, detail, options),
      props: {
        get data() {
          return host.data
        },
        set data(value) {
          host.data = value
        },
        get columns() {
          return host.columns
        },
        set columns(value) {
          host.columns = value
        },
        get columnKeys() {
          return host.columnKeys
        },
        set columnKeys(value) {
          host.columnKeys = value
        },
        get rowClass() {
          return host.rowClass
        },
        set rowClass(value) {
          host.rowClass = value
        },
        get rowExpandable() {
          return host.rowExpandable
        },
        set rowExpandable(value) {
          host.rowExpandable = value
        },
        get spanMethod() {
          return host.spanMethod
        },
        set spanMethod(value) {
          host.spanMethod = value
        },
        get sortKey() {
          return attr('sort-key')
        },
        set sortKey(value) {
          writeAttr('sort-key', value)
        },
        get sortOrder() {
          return attr('sort-order')
        },
        set sortOrder(value) {
          writeAttr('sort-order', value)
        },
        get multiSort() {
          return attr('multi-sort')
        },
        set multiSort(value) {
          writeAttr('multi-sort', value)
        },
        get filterValues() {
          return attr('filter-values')
        },
        set filterValues(value) {
          writeAttr('filter-values', value)
        },
      },
      requestUpdate: () => {
        host.markRenderDirty()
        host.requestUpdate()
      },
      rowKey: (row) => String(rowKeyValue(row, attr('row-key') || 'key')),
      rowByKey: (key) => host._data.find((row) => String(rowKeyValue(row, attr('row-key') || 'key')) === String(key)),
      scrollToRow: (key) => host.scrollToRow(key),
      getDisplaySnapshot: () => host.getDisplaySnapshot(),
      translateText: (key, params) => host.translateText(key, params),
      setCapabilityOptions: (name, options) => host.setCapabilityOptions(name, options),
      onCleanup: (fn) => {
        if (typeof fn === 'function') record.cleanups.push(fn)
      },
    }
  }
}

/** 解析列宽（px 数字）；固定列未声明宽度时按 100px 兜底（非正值同兜底——0/负宽会腐蚀 colgroup 与窗口前缀和） */
function columnWidth(col: TableColumn): number {
  if (col.width) {
    const n = parseFloat(col.width)
    if (Number.isFinite(n) && n > 0) return n
  }
  return 100
}

/** 归一化 span-method 返回值：[r, c] 元组或 {rowspan, colspan} 对象。
    非法分量（NaN/缺省）按 1 处理；rowspan/colspan 为 0 保留给「本格被覆盖不渲染」语义 */
function normalizeSpan(v: [number, number] | { rowspan: number; colspan: number } | void): {
  rowspan: number
  colspan: number
} {
  const num = (x: unknown): number => {
    const n = Number(x)
    return Number.isFinite(n) ? n : 1
  }
  if (Array.isArray(v)) return { rowspan: num(v[0]), colspan: num(v[1]) }
  if (v && typeof v === 'object') return { rowspan: num(v.rowspan), colspan: num(v.colspan) }
  return { rowspan: 1, colspan: 1 }
}

/**
 * 克隆 `<template>` 内容并用当前行数据水合：把文本节点与元素属性里的 `{{row.字段}}`
 * 替换为该行对应值（缺省空串）。返回值是水合后的 DocumentFragment（可 appendChild 进 td）。
 */
function hydrateRowTemplate(template: HTMLTemplateElement, row: Record<string, unknown>): DocumentFragment {
  // 双形态克隆：声明通道（light DOM <template>）在 CSR 直插形态下 content 为空，按实际子节点取源
  const frag = cloneSlotContent(template)
  const bind = (node: Node): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent ?? ''
      node.textContent = text.replace(/\{\{\s*row\.(\w+)\s*\}\}/g, (_, k: string) => String(row[k] ?? ''))
      return
    }
    if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as Element
      for (const attr of [...el.attributes]) {
        el.setAttribute(
          attr.name,
          attr.value.replace(/\{\{\s*row\.(\w+)\s*\}\}/g, (_, k: string) => String(row[k] ?? '')),
        )
      }
      for (const child of [...el.childNodes]) bind(child)
    }
  }
  for (const node of [...frag.childNodes]) bind(node)
  return frag
}

/** 行（含嵌套 children）是否存在非空 expand 内容 */
function rowHasExpand(row: Record<string, unknown>): boolean {
  if (typeof row.expand === 'string' && row.expand.length > 0) return true
  const children = row.children
  if (Array.isArray(children)) {
    return children.some((c) => c && typeof c === 'object' && rowHasExpand(c as Record<string, unknown>))
  }
  return false
}

/** 是否为合法合计类型 */
function isSummaryType(v: unknown): v is SummaryType {
  return v === 'sum' || v === 'avg' || v === 'count'
}

// ==================== 列字段类型（type）默认渲染辅助（纯函数） ====================

/** 数值类列的展示文本：千分位（number/currency 共用，按生效 locale）；非有限数字返回 null（调用方回落原样文本） */
function numericCellText(raw: unknown, locale: string): string | null {
  if (raw === null || raw === undefined || raw === '') return null
  const n = Number(raw)
  if (!Number.isFinite(n)) return null
  return n.toLocaleString(locale)
}

/** date 列展示文本：时间戳/ISO 串 → YYYY-MM-DD（timezone 显性化，缺省本地时区）；无法解析回落原样文本 */
function dateCellText(raw: unknown, timezone: string | null): string {
  if (raw === null || raw === undefined || raw === '') return String(raw ?? '')
  // date-only 零补位 ISO 串直接返回：字符串序即时间序；new Date() 会按 UTC 午夜解析、
  // 本地 getters 在负偏移时区偏一天（实测 2026-03-05 → 2026-03-04）。任意 timezone 下同样直通
  if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw
  const d = raw instanceof Date ? raw : new Date(raw as string | number)
  if (Number.isNaN(d.getTime())) return String(raw)
  return datePartInTimezone(d, timezone)
}

/** checkbox 列值归一化（布尔/数字/字符串形态统一判定勾选态） */
export function isTruthyCell(raw: unknown): boolean {
  return raw === true || raw === 1 || raw === 'true' || raw === '1' || raw === 'on'
}

/** 0-100 夹取（progress 展示/提交共用） */
function clampPercent(n: number): number {
  return Math.min(100, Math.max(0, n))
}

/** 0-5 夹取（rate 展示/提交共用） */
function clampRate(n: number): number {
  return Math.min(5, Math.max(0, n))
}

/** type 列的文本形态（导出 CSV/Excel 与 ellipsis title 用，与展示文案一致） */
function typeCellText(col: TableColumn, raw: unknown, fmt: CellFormatContext): string {
  switch (col.type) {
    case 'number':
      return numericCellText(raw, fmt.locale) ?? String(raw ?? '')
    case 'currency': {
      if (raw === null || raw === undefined || raw === '') return ''
      const text = numericCellText(raw, fmt.locale)
      return text ? `${col.currency ?? '¥'}${text}` : String(raw)
    }
    case 'select':
      return selectOptionOf(col, raw)?.label ?? String(raw ?? '')
    case 'multi-select':
      return Array.isArray(raw)
        ? raw.map((v) => selectOptionOf(col, v)?.label ?? String(v ?? '')).join(',')
        : String(raw ?? '')
    case 'date':
      return dateCellText(raw, fmt.timezone)
    case 'checkbox':
      return isTruthyCell(raw) ? '✓' : '—'
    case 'link':
    case 'progress':
    case 'rate':
    default:
      return String(raw ?? '')
  }
}

/** select/multi-select 选项查找（找不到返回 undefined → 调用方回落原值文本） */
function selectOptionOf(col: TableColumn, raw: unknown): TableSelectOption | undefined {
  return (col.options ?? []).find((o) => String(o.value) === String(raw ?? ''))
}

/** type 列的默认渲染节点（badge/进度条/星级/链接/勾选态等；无类型专属节点返回 null → 调用方回落纯文本） */
function buildTypeCellNode(col: TableColumn, raw: unknown, fmt: CellFormatContext): Node | null {
  switch (col.type) {
    case 'number': {
      const text = numericCellText(raw, fmt.locale)
      return text === null ? document.createTextNode(String(raw ?? '')) : document.createTextNode(text)
    }
    case 'currency': {
      const text = numericCellText(raw, fmt.locale)
      return text === null
        ? document.createTextNode(String(raw ?? ''))
        : document.createTextNode(`${col.currency ?? '¥'}${text}`)
    }
    case 'select': {
      if (raw === null || raw === undefined || raw === '') return document.createTextNode('')
      const opt = selectOptionOf(col, raw)
      if (!opt) return document.createTextNode(String(raw))
      return buildBadgeNode(opt.label, opt.color)
    }
    case 'multi-select': {
      if (!Array.isArray(raw)) return document.createTextNode(String(raw ?? ''))
      if (raw.length === 0) return document.createTextNode('')
      const group = document.createElement('span')
      group.className = 'type-badge-group'
      for (const v of raw) {
        const opt = selectOptionOf(col, v)
        group.appendChild(buildBadgeNode(opt ? opt.label : String(v ?? ''), opt?.color))
      }
      return group
    }
    case 'date': {
      // 包裹 span 防连字符处折行（YYYY-MM-DD 在窄列下断成两行视觉碎裂）
      const span = document.createElement('span')
      span.className = 'type-date'
      span.textContent = dateCellText(raw, fmt.timezone)
      return span
    }
    case 'checkbox': {
      const mark = document.createElement('span')
      mark.className = isTruthyCell(raw) ? 'type-check-on' : 'type-check-off'
      mark.textContent = isTruthyCell(raw) ? '✓' : '—'
      return mark
    }
    case 'link': {
      const href = String(raw ?? '')
      if (!href) return document.createTextNode('')
      // 协议白名单（防数据驱动的 javascript: XSS——renderCard 防注入先例的同口径）：
      // 仅放行 http(s): / mailto: / 相对路径，其余回落纯文本展示
      if (!/^(https?:|mailto:|\/|\.|#)/i.test(href)) return document.createTextNode(href)
      const a = document.createElement('a')
      a.className = 'type-link'
      a.href = href
      a.target = '_blank'
      a.rel = 'noopener noreferrer'
      a.textContent = href
      return a
    }
    case 'progress': {
      const n = Number(raw)
      if (raw === null || raw === undefined || raw === '' || !Number.isFinite(n)) {
        return document.createTextNode(String(raw ?? ''))
      }
      const pct = clampPercent(n)
      const track = document.createElement('div')
      track.className = 'type-progress'
      track.setAttribute('role', 'progressbar')
      track.setAttribute('aria-valuemin', '0')
      track.setAttribute('aria-valuemax', '100')
      track.setAttribute('aria-valuenow', String(pct))
      // axe aria-progressbar-name：role=progressbar 必须有可访问名称（列名缺省/空串回退 key）
      track.setAttribute('aria-label', `${col.title || col.key} ${pct}%`)
      const fill = document.createElement('div')
      fill.className = 'type-progress-fill'
      fill.style.width = `${pct}%`
      track.appendChild(fill)
      return track
    }
    case 'rate': {
      const n = Number(raw)
      if (raw === null || raw === undefined || raw === '' || !Number.isFinite(n)) {
        return document.createTextNode(String(raw ?? ''))
      }
      const filled = Math.floor(clampRate(n))
      const span = document.createElement('span')
      span.className = 'type-rate'
      span.setAttribute('aria-label', `${filled}/5`)
      const on = document.createElement('span')
      on.className = 'type-rate-on'
      on.textContent = '★'.repeat(filled)
      const off = document.createElement('span')
      off.className = 'type-rate-off'
      off.textContent = '☆'.repeat(5 - filled)
      span.append(on, off)
      return span
    }
    default:
      return null
  }
}

/** 徽章节点：color 注入 CSS 变量（--_badge-color 主色 / --_badge-bg 同色低透明底），缺省走 token 默认色 */
function buildBadgeNode(label: string, color?: string): HTMLElement {
  const badge = document.createElement('span')
  badge.className = 'type-badge'
  badge.textContent = label
  if (color) {
    // 文字色不可直接用主色（主色 on 12% 浅底对比度不达标——a11y 感知门禁实抓 50.66<60）：
    // 混入主题主文字色（light 混近黑加深 / dark 混近白提亮），双主题自适应（tag 的 *-text 变体同款思路）。
    // 注意 token 名是 --oas-color-text-primary（裸 --oas-color-text 不存在——var 未命中会静默走 fallback）
    badge.style.setProperty('--_badge-fg', `color-mix(in srgb, ${color} 72%, var(--oas-color-text-primary))`)
    badge.style.setProperty('--_badge-bg', `color-mix(in srgb, ${color} 12%, transparent)`)
    badge.style.setProperty('--_badge-border', `color-mix(in srgb, ${color} 40%, transparent)`)
  }
  return badge
}

/** 展示集只读快照（windowed 下索引为全量绝对行号；map 复用缓存，调用方不得修改） */
export interface TableDisplaySnapshot {
  fingerprint: string
  rowIndexByKey: ReadonlyMap<string, number>
  flatIndexByKey: ReadonlyMap<string, number>
  flatCount: number
  keysByIndex: readonly string[]
}

// 扁平行类型（树形/可展开行/分节头统一渲染单位）已迁至数据层（data/table/model）：
// 本模块经顶部 import type 引用，与 headless 公开面同一类型定义。
