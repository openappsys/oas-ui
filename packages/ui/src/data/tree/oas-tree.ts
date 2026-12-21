import { OASElement } from '@oas-ui/core/oas-element'
import { isImeKeyEvent } from '@oas-ui/core/ime'
import { isRtl } from '../../shared/direction.js'
import { normalizeSizeStrict, ALL_SIZES } from '../../shared/size.js'
// 注册 oas-virtual-list（OASVirtualList 仅作类型用，需裸 import 保住注册副作用）
import '../virtual-list/index.js'
import { computeVirtualWindow } from '../virtual-list/oas-virtual-list.js'
import type { OASVirtualList } from '../virtual-list/index.js'
// 服务端行窗口协议（windowed 模式）：与宿主交换根节点区间的共享契约（类型 + 纯工具），
// 与 oas-table 同源（tree 是层级数据，窗口只对根节点切片，见类注释）
import {
  ROW_WINDOW_EVENT,
  WINDOW_MARGIN,
  expandWindow,
  readWindowedMode,
  sameWindow,
  windowCovered,
  type WindowRequestReason,
} from '../../shared/window-data.js'
// 共享树内核：flatten/字段归一 + 勾选级联 + 懒加载状态机 + 模板克隆（与 oas-tree-select 同一实现）
import {
  resolveFieldNames,
  defaultFields,
  flattenModel,
  releaseLoading,
  expandableNode,
  loadPendingNode,
  closureFromValues,
  applyCheckStrategy,
  flipChecked,
  halfByDescendant,
  cloneSlotContent,
} from './shared/index.js'
import type { ResolvedFields, TreeAccessors, TreeModel, FlatRow, CheckStrategy } from './shared/index.js'
import { devWarn } from '../../shared/dev-warn.js'

/** 编译期一致性：emit 用的字面量 `'window-request'`（拼 `oas-` 前缀）须与共享契约常量一致 */
const _ROW_WINDOW_EVENT_CHECK: typeof ROW_WINDOW_EVENT = 'oas-window-request'
void _ROW_WINDOW_EVENT_CHECK

export interface TreeNode {
  key: string
  label: string
  children?: TreeNode[]
  disabled?: boolean
  /** 懒加载：显式叶子（无可加载子节点，不显示展开箭头） */
  isLeaf?: boolean
  /** 懒加载：已加载完成标记（children 已就绪或确认无子节点） */
  loaded?: boolean
  /** 节点级禁选：点击/键盘不选中，但展开/勾选不受影响 */
  selectable?: boolean
  /** 节点级禁勾选：勾选框禁用，级联跳过（整树 disabled 见组件级 disabled 属性） */
  disableCheckbox?: boolean
  /** 节点级禁重命名：can-rename 总开关下细粒度排除（缺省可重命名） */
  renamable?: boolean
}

const FOLDER_ICON_SVG =
  '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M2.5 4.5 C2.5 3.95 2.95 3.5 3.5 3.5 H6.5 L8 5 H12.5 C13.05 5 13.5 5.45 13.5 6 V11 C13.5 11.55 13.05 12 12.5 12 H3.5 C2.95 12 2.5 11.55 2.5 11 Z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg>'
const FOLDER_OPEN_ICON_SVG =
  '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M2.5 4.5 C2.5 3.95 2.95 3.5 3.5 3.5 H6.5 L8 5 H12.5 C13.05 5 13.5 5.45 13.5 6 V11 C13.5 11.55 13.05 12 12.5 12 H3.5 C2.95 12 2.5 11.55 2.5 11 Z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><path d="M4.5 11.5 L5.5 7 H13.5 L12.5 11.5 Z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg>'
const FILE_ICON_SVG =
  '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M4 2 H8.5 L12 5.5 V13 C12 13.55 11.55 14 11 14 H4 C3.45 14 3 13.55 3 13 V3 C3 2.45 3.45 2 4 2 Z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><path d="M8.5 2 V5.5 H12" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg>'

/** 行级样式（树自身 shadow 与注入 vlist shadow 两处共用；颜色一律走 CSS 变量 token） */
const ROW_STYLE = `
.row {
  position: relative;
  display: flex;
  align-items: center;
  gap: var(--oas-space-1);
  padding: var(--oas-space-1) var(--oas-space-2);
  border-radius: var(--oas-radius-sm);
  cursor: default;
  box-sizing: border-box;
}
/* size 五档：字号 + 行内边距联动（host data-size 经归一化写入，medium=缺省档即上面基线，无覆盖规则；
   别名 sm/md/lg 归一化为全称，选择器只认全称）。选择器用 :host() 形态——非虚拟路径 host 是
   oas-tree 自身、虚拟路径 host 是注入了本样式的 oas-virtual-list，两处 data-size 同步 */
:host([data-size='xs']) .row {
  font-size: var(--oas-font-size-xs);
  padding: var(--oas-space-1) var(--oas-space-1);
}
:host([data-size='small']) .row {
  font-size: var(--oas-font-size-sm);
  padding: var(--oas-space-1) var(--oas-space-1_5);
}
:host([data-size='large']) .row {
  font-size: var(--oas-font-size-lg);
  padding: var(--oas-space-1_5) var(--oas-space-2_5);
}
:host([data-size='xl']) .row {
  font-size: var(--oas-font-size-xl);
  padding: var(--oas-space-2) var(--oas-space-3);
}
/* block-node：整行块级选中/hover 区——行高加大一档（选中/hover 色带本就整行覆盖，
   此档给触达密集场景更大的行块）。两条选择器同 tree-lines 惯例：.tree.block-node 命中
   非虚拟路径（类挂 .tree 容器），:host(.block-node) 命中虚拟路径（类挂 vlist 宿主） */
.tree.block-node .row {
  padding-block: var(--oas-space-2);
}
:host(.block-node) .row {
  padding-block: var(--oas-space-2);
}
.row:hover {
  background: var(--oas-color-bg-hover);
}
.row[data-selected='true'] {
  /* 选中行底色：组件私有变量（角色化命名），primary 10% 混 transparent；
     不引用 --oas-color-primary-soft——该全局 token 不存在（定义即误导），配方就地私有定义 */
  --_oas-row-selected-bg: color-mix(in srgb, var(--oas-color-primary) 10%, transparent);
  background: var(--_oas-row-selected-bg);
  color: var(--oas-color-primary-text);
}
.row:focus-visible {
  outline: 2px solid var(--oas-color-primary);
  outline-offset: -2px;
}
.row[data-disabled='true'] {
  opacity: 0.6;
}
.tree.disabled .row,
:host(.disabled) .row {
  pointer-events: none;
  opacity: 0.55;
}
.row[data-disabled='true'] .label {
  /* 禁用态文字走 token 档（对齐全局禁用豁免；硬编码/非 token 灰不达标） */
  color: var(--oas-color-text-disabled);
}
.row.dragging {
  opacity: 0.5;
}
.row.drop-inner {
  background: var(
    --oas-tree-drop-inner-bg,
    color-mix(in srgb, var(--oas-color-primary) 12%, transparent)
  );
}
.row.drop-before::before,
.row.drop-after::after {
  content: '';
  position: absolute;
  left: var(--oas-space-1);
  right: var(--oas-space-1);
  height: var(--oas-tree-drop-line-thickness, 2px);
  background: var(--oas-tree-drop-line-color, var(--oas-color-primary));
}
.row.drop-before::before {
  top: 0;
}
.row.drop-after::after {
  bottom: 0;
}
.indent {
  width: 20px;
  flex: none;
  align-self: stretch;
}
.tree.tree-lines .indent,
:host(.tree-lines) .indent {
  border-inline-start: 1px solid var(--oas-color-border);
}
.toggle {
  width: 20px;
  height: 20px;
  border: none;
  background: none;
  cursor: pointer;
  font-size: var(--oas-font-size-xs);
  color: var(--oas-color-text-secondary);
  padding: 0;
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  /* 装饰字形方向确定性：› 是 Bidi Mirroring 字符（RTL 下 UA 自动镜像为 ‹），不隔离则
     CSS scaleX(-1) 双重翻转回朝右；隔离后字形恒为 ›，朝向全权交给下方 transform 规则 */
  direction: ltr;
  unicode-bidi: isolate;
}
.toggle.leaf {
  visibility: hidden;
}
/* WCAG 2.5.8 目标尺寸（Minimum）：展开钮 20×20 → 命中区全指针 ≥24×24——基础 ::before 2px 外扩
   （视觉图标不变；相邻缩进/文字非指针目标，无命中歧义），下方 coarse 块按后写覆盖抬到 44px。
   该块随 ROW_STYLE 双路注入（树自身 shadow + vlist shadow），命中区两处一致 */
.toggle {
  position: relative;
}
.toggle::before {
  content: '';
  position: absolute;
  inset: -2px;
}
@media (pointer: coarse) {
  .toggle {
    position: relative;
  }
  .toggle::before {
    content: '';
    position: absolute;
    inset: -12px;
  }
}
.toggle.open {
  transform: rotate(90deg);
}
/* RTL 镜像：收起箭头指向随书写方向翻转；展开态旋转后向下，两侧视觉一致 */
:host([data-rtl]) .toggle {
  transform: scaleX(-1);
}
:host([data-rtl]) .toggle.open {
  transform: scaleX(-1) rotate(90deg);
}
.toggle-spinner {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  flex-shrink: 0;
}
.toggle-spinner::before {
  content: '';
  width: 12px;
  height: 12px;
  border: 2px solid var(--oas-color-border);
  border-top-color: var(--oas-color-primary);
  border-radius: 50%;
  animation: oas-tree-spin 0.8s linear infinite;
}
@keyframes oas-tree-spin {
  to {
    transform: rotate(360deg);
  }
}
.check {
  accent-color: var(--oas-color-primary);
  margin: 0;
  flex-shrink: 0;
}
/* WCAG 2.5.8 目标尺寸（审计）：原生 checkbox 13×13 → 命中区 ≥24×24（inset -6px =
   25×25）。热区挂 label（原生 input 不渲染伪元素），点击经委托直调勾选状态通道；
   stopPropagation 保证热区点击不连带行选中/展开（命中区内外圈行为一致） */
.check-wrap {
  position: relative;
  display: inline-flex;
  flex-shrink: 0;
  cursor: pointer;
}
.check-wrap::before {
  content: '';
  position: absolute;
  inset: -6px;
  /* 提层保证热区命中归属 check-wrap：checkbox 右缘紧邻节点文字（后绘制兄弟会盖住
     外扩热区——命中归属文字=点击勾选失效） */
  z-index: 1;
}
/* disabled 节点勾选框不可点：不显示手型指针（可发现性诚实） */
.check-wrap:has(input:disabled) {
  cursor: default;
}
.node-icon {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  color: var(--oas-color-text-secondary);
}
.node-icon svg {
  width: 16px;
  height: 16px;
  display: block;
}
.label {
  user-select: none;
  /* 防压扁：label 占用行内剩余宽度且保证最小可见宽度，避免被 flex 压缩到 0 宽后文字/省略号全不可见 */
  flex: 1 1 auto;
  min-width: var(--oas-control-height-sm, 24px);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.label mark {
  /* 搜索命中高亮：组件私有变量（角色化命名），primary 18% 混 transparent；
     不引用 --oas-color-primary-soft——该全局 token 不存在（定义即误导），配方就地私有定义 */
  --_oas-match-highlight-bg: color-mix(in srgb, var(--oas-color-primary) 18%, transparent);
  background: var(--_oas-match-highlight-bg);
  color: inherit;
  border-radius: 2px;
}
/* 内联重命名：编辑态输入框占满 label 区，替换文本显示 */
.label.renaming {
  overflow: visible;
  cursor: text;
}
.rename-input {
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
  font: inherit;
  color: inherit;
  background: var(--oas-color-bg);
  border: 1px solid var(--oas-color-primary);
  border-radius: var(--oas-radius-sm);
  padding: 0 var(--oas-space-1);
  margin: 0;
  outline: none;
  user-select: text;
}
/* motion 行过渡钩子：入场/离场类 + 虚拟行淡入降级（reduced-motion 停用） */
.oas-row-enter,
.oas-row-leave {
  overflow: hidden;
}
.oas-row-fade {
  animation: oas-tree-row-fade var(--oas-transition-base, 180ms) var(--oas-ease-out, cubic-bezier(0.2, 0, 0.2, 1));
}
@keyframes oas-tree-row-fade {
  from {
    opacity: 0;
    transform: translateY(-3px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  .oas-row-fade {
    animation: none;
  }
}
@media (forced-colors: active) {
  /* 行内重命名输入框：基规则压掉 UA outline，强制色下无其他焦点线索 */
  .rename-input:focus {
    outline: 1px solid CanvasText;
    outline-offset: 1px;
    box-shadow: none;
  }
}
`

const STYLE = `
:host {
  display: block;
  font-family: inherit;
  color: var(--oas-color-text-primary);
  font-size: var(--oas-font-size-md);
}
:host([hidden]) {
  display: none;
}
.tree {
  outline: none;
}
.tree.drop-inner {
  outline: 2px dashed var(--oas-color-primary);
  outline-offset: -2px;
  border-radius: var(--oas-radius-md);
}
.tree:focus-visible {
  outline: 2px solid var(--oas-color-primary);
  outline-offset: -2px;
}
.empty {
  padding: var(--oas-space-4);
  text-align: center;
  color: var(--oas-color-text-secondary);
  font-size: var(--oas-font-size-sm);
}
.empty[hidden] {
  display: none;
}
/* ===== check-all：顶部整树全选项行（三态 indeterminate） ===== */
.check-all {
  display: flex;
  align-items: center;
  gap: var(--oas-space-2);
  padding: var(--oas-space-1) var(--oas-space-2);
  border-bottom: 1px solid var(--oas-color-border);
  margin-bottom: var(--oas-space-1);
}
.check-all[hidden] {
  display: none;
}
.check-all.disabled {
  opacity: 0.55;
}
.check-all-check {
  accent-color: var(--oas-color-primary);
  margin: 0;
  flex-shrink: 0;
}
.check-all-label {
  font-size: var(--oas-font-size-sm);
  color: var(--oas-color-text-secondary);
  user-select: none;
}
${ROW_STYLE}
`

/**
 * 虚拟路径行样式：行渲染在 oas-virtual-list 的 shadow 内，tree 自身样式够不到；
 * ::part() 后不支持链后代选择器（浏览器静默丢规则），故注入 vlist 的 shadow root。
 * tree-lines / disabled 类挂在 vlist 宿主上，经 :host(.xxx) 生效。
 */
const VIRTUAL_ROW_STYLE = `
[part="item"] {
  display: flex;
  align-items: center;
}
[part="item"] .row {
  flex: 1;
  height: 100%;
}
:host(.tree-lines) .indent {
  border-inline-start: 1px solid var(--oas-color-border);
}
${ROW_STYLE}
`

/**
 * 数字 key 归一（数据/状态两通道同一口径）：有限数字 String() 转字符串 key——
 * expanded/checked/selected 属性通道早已数字 String()（parseIdList，v2.5 数字 key 缺陷修复），
 * 节点访问器 idOf 此前却对数字返回 ''，数字 key 节点渲染后无法被选中/勾选/展开匹配；
 * 字符串原样返回，其余回落空串（调用方按无效值处理）。
 */
function normalizeKeyValue(v: unknown): string {
  if (typeof v === 'string') return v
  if (typeof v === 'number' && Number.isFinite(v)) return String(v)
  return ''
}

/** 虚拟滚动缺省行高（px）：`--oas-tree-row-height` token 开口，缺省/非法回落 32 */
function defaultRowHeight(el: HTMLElement): number {
  try {
    const raw = getComputedStyle(el).getPropertyValue('--oas-tree-row-height').trim()
    if (raw !== '') {
      // 只认「数值 + 可选 px」：rem/em/% 等无法直接参与像素窗口计算，按非法回落
      const m = /^([\d.]+)(?:px)?$/i.exec(raw)
      if (m) {
        const n = Number.parseFloat(m[1]!)
        if (Number.isFinite(n) && n > 0) return n
      }
    }
  } catch {
    /* 不解析自定义属性的环境（部分测试环境）→ 回落 32 */
  }
  return 32
}

/** 非法 item-height 告警去重（同值一次，同 size 惯例） */
const warnedItemHeights = new Set<string>()

/** 按字段别名构造共享访问器（TreeNode 经 record 索引读取原始数据） */
function makeTreeAccessors(fields: ResolvedFields): TreeAccessors<TreeNode> {
  const read = (n: TreeNode): Record<string, unknown> => n as unknown as Record<string, unknown>
  return {
    idOf: (n) => normalizeKeyValue(read(n)[fields.idField]),
    labelOf: (n) => {
      const v = read(n)[fields.labelField]
      return typeof v === 'string' ? v : ''
    },
    childrenOf: (n) => {
      const v = read(n)[fields.childrenField]
      return Array.isArray(v) ? (v as TreeNode[]) : undefined
    },
    disabledOf: (n) => read(n)[fields.disabledField] === true,
    isLeafOf: (n) => read(n)[fields.isLeafField] === true,
    loadedOf: (n) => read(n)[fields.loadedField] === true,
    // 级联跳过判定：disabled 或 disableCheckbox（勾选框禁用语义与整节点禁用一致不进级联）
    inertOf: (n) => read(n)[fields.disabledField] === true || read(n).disableCheckbox === true,
  }
}

/** JSON 数组属性解析（expanded / checked / selected-multiple 统一形态） */
function parseIdList(raw: string): string[] {
  if (raw === '') return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    // 数字 key 归一化为字符串（v2.5.0 曾以 typeof string 过滤静默丢弃数字 key，属缺陷）；
    // 空串/无值项在归一化后滤除
    return parsed.map((v) => String(v)).filter((v) => v !== '' && v !== 'undefined' && v !== 'null')
  } catch {
    // 解析失败（典型：v2.5 前的旧版逗号串）——按空集合回落 + dev 告警一次（同值去重）给迁移指引
    if (!invalidIdListWarned.has(raw)) {
      invalidIdListWarned.add(raw)
      devWarn(
        `[oas-tree] expanded/checked/selected 只接受 JSON 字符串数组（自 v2.5 起旧版逗号串已废弃）。收到："${raw}"，已按空集合处理；迁移写法：expanded='["k1","k2"]'`,
      )
    }
    return []
  }
}
/** 非法 ID 列表的 dev 告警同值去重集合 */
const invalidIdListWarned = new Set<string>()

/** 非法 size 告警：回落 medium 并在 dev 下 console.warn 一次（同值去重，同 table 惯例） */
const warnedTreeSizes = new Set<string>()
function warnInvalidTreeSize(raw: string): void {
  if (warnedTreeSizes.has(raw)) return
  warnedTreeSizes.add(raw)
  devWarn(`[oas-tree] 非法 size "${raw}"，已回落 medium；合法值：xs/small/medium/large/xl（sm/md/lg 别名等价）`)
}

/**
 * oas-tree —— 树形控件，支持大数据量虚拟化与键盘/勾选/过滤等完整交互。
 *
 * 状态约定（自 v2.5 起破坏性变更，与 oas-tree-select 对齐）：
 * - `expanded` / `checked` / multiple 态 `selected` 一律 JSON 字符串数组（旧版逗号串已废弃）；
 * - `checkable` 勾选为级联模型：父勾 → 可勾选子级全勾，子级全勾 → 父级收敛，
 *   半选回显（input.indeterminate），`check-strictly` 解耦，`check-strategy` 控制导出值；
 * - 字段别名 `field-names`（key/label/children/disabled/isLeaf/loaded）在数据入口归一化。
 *
 * 虚拟化（客户端，可选）：`virtual` 布尔属性开启（视口 `height` 缺省 360），行高 `item-height`
 * （缺省 32，`row-height` 为旧名，均可用 `--oas-tree-row-height` token 覆盖缺省）；开启后经内嵌
 * oas-virtual-list 仅渲染可见窗口行，展开/收起与数据变更时窗口重算且保持滚动位置。
 *
 * `height="fill"`（容器自适应）：组件量**父容器内容盒**（clientHeight − 上下 padding，再扣树自身
 * padding 与 check-all 行高）作为视口高，并用内建 ResizeObserver 跟随容器尺寸变化。只写内部视口高、
 * 不写回 `height` 属性——宿主不要再手工把容器 px 同步进 height（那会形成测量→写属性→再测量的
 * 生长循环，且漏减 padding 时会有固定错位）。父容器须是尺寸确定的容器（固定高 / flex / grid 拉伸）。
 *
 * windowed（服务端根节点窗口协议，可选）：`windowed` + `total`（全量根节点数）+
 * `window-start`（`data[0]` 的绝对根下标）三属性齐全（total 为正数）时生效。
 * tree 是层级数据，窗口只对**根节点**切片：`data` 仅承载 `[window-start, window-start + data.length)`
 * 的根节点，子节点随根完整携带（懒加载行为不变）。组件把「已装载切片展平后的可视行窗口」反推成
 * 可见根区间，前后各扩 WINDOW_MARGIN 个根节点；未被已装载根区间覆盖时派发 `oas-window-request`
 * （detail `{ start, end, reason }`，半开、绝对根下标），同一期望区间不重复派发、被覆盖后复位。
 * 非 windowed 模式行为完全不变。详见 shared/window-data.ts 契约。
 */
export class OASTree extends OASElement {
  static override get observedAttributes(): string[] {
    return [
      'data',
      'selected',
      'multiple',
      'checked',
      'checkable',
      'check-strategy',
      'check-strictly',
      'expanded',
      'default-expand-all',
      'accordion',
      'auto-expand-parent',
      'expand-trigger',
      'filter',
      'filter-highlight',
      'field-names',
      'tree-lines',
      // 客户端虚拟滚动开关（布尔）：与 height / item-height 配合，缺省视口高 360、行高 32；
      // 历史用法「仅设 height」仍开启虚拟化（向后兼容）
      'virtual',
      // 虚拟滚动视口高度：像素值，或 'fill'（量父容器内容盒、随容器尺寸自适应）
      'height',
      // 虚拟滚动行高（px，默认 32，可用 --oas-tree-row-height token 覆盖缺省）
      'item-height',
      // 虚拟滚动行高旧名：等同 item-height（两者同时在场时 item-height 优先）
      'row-height',
      'lazy',
      'draggable',
      'directory',
      'disabled',
      'empty',
      'can-rename',
      'motion',
      'size',
      'block-node',
      'selectable',
      // check-all：顶部整树全选项行（三态 indeterminate）；check-all-label 覆盖缺省文案
      'check-all',
      'check-all-label',
      // windowed：服务端根节点窗口模式开关（配合 total / window-start）。data 只承载根节点切片，
      // 期望根窗口请求经 oas-window-request 与宿主交换，见 shared/window-data.ts 契约
      'windowed',
      // windowed：全量根节点数（根级 aria-setsize 亦用此全量口径）
      'total',
      // windowed：data[0] 在全量根节点中的绝对根下标
      'window-start',
      // dir：全局约定属性（不进 API 表），运行时切方向即时重判定
      'dir',
    ]
  }

  /**
   * @apiProperty 懒加载回调：展开未加载节点时收到 `{ key }`，宿主回填子节点后重设 data。
   * 返回 Promise 且 reject 时：自动清 loading、回滚 expanded、派发 oas-load-error，
   * 节点恢复可点击重试（低成本失败重试）。
   */
  load?: (payload: { key: string }) => void | Promise<unknown>

  /** 自定义过滤函数：(label, node) => boolean；缺省按 label 包含关键词（大小写不敏感） */
  filterNode?: (label: string, node: TreeNode) => boolean

  /** 拖拽落点守卫：(payload) => boolean，false 拒绝该落点（dragover/drop 均生效） */
  allowDrop?: (payload: { dragKey: string; dropKey: string; position: 'before' | 'after' | 'inner' }) => boolean

  /** 拖拽源守卫：(node) => boolean，false 该节点不可拖拽 */
  allowDrag?: (node: TreeNode) => boolean

  private _data: TreeNode[] = []
  private fields: ResolvedFields = defaultFields('key')
  private acc: TreeAccessors<TreeNode> = makeTreeAccessors(defaultFields('key'))
  private model: TreeModel<TreeNode> = flattenModel([], makeTreeAccessors(defaultFields('key')))
  private visible: FlatRow<TreeNode>[] = []
  private vlist: OASVirtualList | null = null
  /** 正在懒加载的节点 key 集合 */
  private loading = new Set<string>()
  /** 当前正在拖拽的节点 key */
  private dragKey: string | null = null
  /** 最近一次成功 drop 的源 key（drop 先于 dragend，dragend 靠它放行派发 node-dragend） */
  private lastDropKey: string | null = null
  /** roving tabindex：当前键盘焦点的可见行 key */
  private rovingKey: string | null = null
  /** 焦点是否在树内（重渲染后恢复焦点用） */
  private focusInside = false
  /** expanded 属性写回守卫（auto-expand-parent 归一化防递归） */
  private syncingExpanded = false
  /** id → 父 id（auto-expand-parent / 键盘回父级用，update 时重建） */
  private parentIndex = new Map<string, string>()

  // ---------- windowed：服务端根节点窗口协议 ----------

  /** windowed 模式解析缓存（update 时刷新）：windowed/total/windowStart/loaded 区间 */
  private winMode: ReturnType<typeof readWindowedMode> = readWindowedMode(false, 0, 0, 0)
  /** windowed：最近一次派发的期望区间（同 need 去重；被覆盖后重置允许再派，同 table 惯例） */
  private winReq: { start: number; end: number } | null = null
  /** windowed：首帧 init 请求是否已派发（之后 data/total/window-start 变更走 data 原因） */
  private winInitDone = false
  /** windowed：vlist 最近一次上报的 scrollTop（可见行窗口反推的滚动输入；初始 0） */
  private lastScrollTop = 0
  /** windowed：视口尺寸变化监听（reason=resize；ResizeObserver 缺失环境静默跳过） */
  private windowResizeObserver: ResizeObserver | null = null
  /** 可见行 → 切片内根序映射（DFS 前序归属；windowed 反推根区间用，update 时重建） */
  private visibleRootIndex: number[] = []
  /**
   * 虚拟路径行渲染的批量上下文（每次 update 计算一次）：窗口内每行共享 checked/expanded/selected，
   * 避免逐行重算（级联闭包是 O(全量节点)，万级数据下逐行重算会让滚动窗口重建变慢）。
   */
  private virtualRenderCtx: { checked: Set<string>; expanded: Set<string>; selected: string[] } | null = null
  /** token 缺省行高缓存（update 起始失效；滚动帧内不重复读 computed style，避免样式重算抖动） */
  private rowHeightToken = 0

  // ---------- height="fill"：容器自适应视口高 ----------

  /** 最近一次量到的可用视口高（px；0 = 尚未量到，回落 360） */
  private fillHeight = 0
  /** 上一轮是否为 fill 模式（退出 fill 时复位测量值与观察器） */
  private fillMode = false
  /** 父容器尺寸观察器（fill 模式唯一驱动源） */
  private fillObserver: ResizeObserver | null = null
  /** 当前观察的容器（re-parent 后重建观察器用） */
  private fillObservedEl: Element | null = null
  /** 每节点 aria-setsize/posinset 元数据（根用全量口径、子用同级已装载数；update 时重建） */
  private ariaMeta = new Map<string, { setsize: number; posinset: number }>()
  /** Shift 范围选择的锚点 key（多选下最近一次普通/Ctrl 点选；外部清空 selected 后失效自动回退） */
  private selectionAnchor: string | null = null

  // ---------- windowed 复审修复：禁用告警去重 + 回填滚动锚定 ----------

  /** windowed：本地过滤禁用告警去重（实例级一次；同 table windowed 跨全量本地操作禁用惯例） */
  private windowedFilterWarned = false
  /** windowed：check-all 禁用告警去重（实例级一次） */
  private windowedCheckAllWarned = false
  /** windowed：切片越 total（aria-posinset 越界夹取）告警去重（实例级一次；对齐 table/resource） */
  private windowedSliceWarned = false
  /** windowed：回填批次滚动锚定（捕获一次、微任务应用；见 captureWindowAnchor/applyWindowAnchor） */
  private winAnchor: { key: string; absRoot: number; oldWs: number; scrollTop: number } | null = null
  /** windowed：锚定微任务在途标记（先 data 后 window-start 的批量回填只保留批次前锚点） */
  private winAnchorQueued = false
  /** windowed：上一轮窗口签名（ws:切片根数）；变化才捕获锚点（同值重设不抖动） */
  private prevWinSig: string | null = null

  // ---------- 内联重命名状态 ----------

  /** 进行中的重命名（key + 进入编辑前的旧 label + 编辑草稿值；组件不写数据，由宿主受控） */
  private rename: { key: string; oldLabel: string; value: string } | null = null
  /** update 重建后需要把焦点送回编辑输入框（开始编辑/外部重建保住输入焦点） */
  private renameFocusPending = false
  /** 手工双击判定的上一击签名（双击进编辑在行重建架构下原生 dblclick 不可靠，对齐 table 同源做法） */
  private lastLabelClick: { key: string; time: number } | null = null
  /** 双击第二击进入编辑后抑制随后的行点击选中（防 multiple 下再点取消选中） */
  private suppressRowSelect = false

  // ---------- motion 展开/收起过渡状态 ----------

  /** motion 离场动画进行中（防过渡窗口（动画时长 ms + 40ms 缓冲，默认 ≈220ms）内重复收起/连点抖动） */
  private motionCollapsing = false
  /** motion 收起落库延迟定时器（onCleanup 清理） */
  private motionCollapseTimer = 0

  get data(): TreeNode[] {
    return this._data
  }
  set data(value: TreeNode[] | string) {
    this.setAttribute('data', typeof value === 'string' ? value : JSON.stringify(value))
  }

  // ---------- 模板 / 绑定（render 与水合共用） ----------

  private template(): string {
    return `
      <style>${STYLE}</style>
      <!-- label 包裹：点击文字等效点击全选框（2.5.8 命中委托 + 文案可点性配套） -->
      <label class="check-all" part="check-all" hidden>
        <input type="checkbox" class="check-all-check" part="check-all-check" />
        <span class="check-all-label" part="check-all-label"></span>
      </label>
      <div class="tree" part="tree" role="tree" tabindex="-1"></div>
      <oas-virtual-list part="virtual" hidden></oas-virtual-list>
      <div class="empty" part="empty" hidden></div>
    `
  }

  private bind(): void {
    this.vlist = this.shadow.querySelector<OASVirtualList>('oas-virtual-list')
    // 行自带 roving tabindex：经公共契约关闭 vlist 视口聚焦（tree 不做 Tab 停靠点），
    // 取代直查 vlist shadow 内部 .viewport 移除 tabindex 的耦合写法
    if (this.vlist) this.vlist.viewportFocusable = false
    // 行样式注入 vlist 的 shadow（其 render 已在 innerHTML 插入时同步完成，后追加不会被覆盖）
    const vlistRoot = this.vlist?.shadowRoot
    if (vlistRoot && !vlistRoot.querySelector('style[data-oas-tree-rows]')) {
      const style = document.createElement('style')
      style.setAttribute('data-oas-tree-rows', '')
      style.textContent = VIRTUAL_ROW_STYLE
      vlistRoot.appendChild(style)
    }
    this.vlist?.addEventListener('oas-item', ((
      e: CustomEvent<{ index: number; item: FlatRow<TreeNode>; element: HTMLElement }>,
    ) => {
      const detail = e.detail
      if (detail && detail.item && detail.element) {
        // 虚拟路径共享本批次 checked/expanded/selected（见 virtualRenderCtx）
        this.renderRow(detail.item, detail.element, this.virtualRenderCtx ?? undefined)
      }
    }) as EventListener)
    // windowed：vlist 滚动上报（rAF 节流）→ 记 scrollTop 并反推可见根区间按需请求（reason=scroll）
    this.vlist?.addEventListener('oas-scroll', ((e: CustomEvent<{ scrollTop: number; start: number; end: number }>) => {
      const detail = e.detail
      if (!detail || !Number.isFinite(detail.scrollTop)) return
      this.lastScrollTop = detail.scrollTop
      // 滚动 rAF 里的窗口重建会销毁焦点行 DOM（vlist 不感知宿主行焦点）——焦点在树内且
      // roving 行仍在窗口内时补回，否则键盘链路静默断链（慢机上聚焦 buffer 行触发的居中
      // 滚动先于下一次按键完成重建，End 打到 body 实抓）。preventScroll 防补焦点再触发
      // 居中滚动 → 重建回环。
      this.restoreRovingFocus()
      this.requestWindowIfNeeded('scroll')
    }) as EventListener)
    // 根容器拖放：拖到空白处视为移入根（dropKey 为空字符串、position 'inner'）
    const wrap = this.shadow.querySelector<HTMLElement>('.tree')
    if (wrap) {
      wrap.addEventListener('dragover', (e: Event) => {
        if (!this.dragKey) return
        const target = e.target as HTMLElement
        if (target.closest('[part="row"]')) return
        e.preventDefault()
        const dt = (e as DragEvent).dataTransfer
        if (dt) dt.dropEffect = 'move'
        wrap.classList.add('drop-inner')
        this.emit('node-dragover', { dragKey: this.dragKey, dropKey: '', position: 'inner' })
      })
      wrap.addEventListener('dragleave', (e: Event) => {
        // 行内 dragleave 冒泡上来时由行处理器派发（此处只管空白区），防重复事件
        if ((e.target as HTMLElement).closest('[part="row"]')) return
        wrap.classList.remove('drop-inner')
        if (this.dragKey) this.emit('node-dragleave', { dragKey: this.dragKey, dropKey: '', position: 'inner' })
      })
      wrap.addEventListener('drop', (e: Event) => {
        const target = e.target as HTMLElement
        if (target.closest('[part="row"]')) return
        e.preventDefault()
        wrap.classList.remove('drop-inner')
        if (this.dragKey) {
          if (this.guardDrop({ dragKey: this.dragKey, dropKey: '', position: 'inner' })) {
            this.emit('node-drop', {
              dragKey: this.dragKey,
              dropKey: '',
              position: 'inner',
            })
          }
          this.lastDropKey = this.dragKey
          this.dragKey = null
        }
      })
    }
    this.addEventListener('focusin', this.onTreeFocusIn)
    this.addEventListener('focusout', this.onTreeFocusOut)
    // check-all：顶部全选框切换整树勾选（checkbox 在模板内，重连后 bind 重绑）
    const checkAllBox = this.shadow.querySelector<HTMLInputElement>('.check-all-check')
    checkAllBox?.addEventListener('change', () => this.setAllChecked(checkAllBox.checked))
    // 双击进重命名：capture 相位先于行点击处理器判定（首击选中重建行 → 原生 dblclick 不可靠）
    this.addEventListener('click', this.onRenameClickCapture, true)
    this.onCleanup(() => {
      if (this.motionCollapseTimer) {
        clearTimeout(this.motionCollapseTimer)
        this.motionCollapseTimer = 0
      }
    })
  }

  protected override render(): void {
    this.shadow.innerHTML = this.template()
    this.bind()
    this.update()
  }

  protected override hydrate(): boolean {
    if (!this.shadow.querySelector('.tree')) return false
    if (!this.shadow.querySelector('oas-virtual-list')) return false
    this.bind()
    return true
  }

  /** expanded 外部注入深层 key 时按 auto-expand-parent 自动补全祖先（写回归一化） */
  override attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null): void {
    if (name === 'expanded' && this.hasAttr('auto-expand-parent') && !this.syncingExpanded) {
      this.syncingExpanded = true
      try {
        const merged = this.addAncestors(new Set(parseIdList(newValue ?? '')))
        const mergedJson = JSON.stringify([...merged])
        if (mergedJson !== (newValue ?? '')) {
          this.setAttribute('expanded', mergedJson)
          return // 归一再入 attributeChangedCallback（super 只跑一次）
        }
      } finally {
        this.syncingExpanded = false
      }
    }
    super.attributeChangedCallback(name, oldValue, newValue)
  }

  // ---------- 数据 / 字段解析 ----------

  private parseFieldNames(): void {
    const raw = this.getAttr('field-names', '')
    this.fields = resolveFieldNames(raw, 'key', 'key', true)
    this.acc = makeTreeAccessors(this.fields)
  }

  private parseData(): void {
    try {
      const parsed = JSON.parse(this.getAttr('data', '[]'))
      this._data = Array.isArray(parsed) ? parsed.filter((n) => n && typeof n === 'object') : []
    } catch {
      this._data = []
    }
  }

  private rebuildParentIndex(): void {
    this.parentIndex.clear()
    const walk = (list: TreeNode[], parentId?: string): void => {
      for (const node of list) {
        const id = this.acc.idOf(node)
        if (parentId !== undefined) this.parentIndex.set(id, parentId)
        const kids = this.acc.childrenOf(node)
        if (kids?.length) walk(kids, id)
      }
    }
    walk(this._data)
  }

  // ---------- 状态读取 ----------

  private isTreeDisabled(): boolean {
    return this.injectDisabled()
  }

  // ---------- 虚拟滚动（客户端）----------

  /**
   * 虚拟滚动开关：`virtual` 布尔属性显式开启；历史用法「仅设 height」同样开启（向后兼容，
   * 避免既有宿主因新属性缺席而退回全量渲染）。
   */
  private virtualEnabled(): boolean {
    return this.hasAttr('virtual') || this.getAttr('height', '') !== ''
  }

  /** `height="fill"`：视口高由父容器内容盒决定（容器自适应），不写回属性 */
  private heightIsFill(): boolean {
    return this.getAttr('height', '').trim().toLowerCase() === 'fill'
  }

  /**
   * 虚拟视口高度（px）：
   * - `height="fill"`：最近一次量到的父容器内容盒高度（量不到时缺省 360）；
   * - 其余：height 为合法正数时用之，否则缺省 360。
   */
  private viewportHeight(): number {
    if (this.heightIsFill()) return this.fillHeight > 0 ? this.fillHeight : 360
    const n = Number.parseFloat(this.getAttr('height', '360'))
    return Number.isFinite(n) && n > 0 ? n : 360
  }

  // ---------- height="fill"：容器自适应视口高 ----------

  /**
   * 元素内容盒高度（px）：clientHeight − 上下 padding（clientHeight 已排除 border 与滚动条）。
   * 量不到（未布局 / 隐藏 / 无 getComputedStyle 环境）返回 0。
   */
  private contentBoxHeight(el: Element): number {
    const ch = (el as HTMLElement).clientHeight
    if (!(ch > 0)) return 0
    return Math.max(0, ch - this.verticalPadding(el))
  }

  /**
   * 量填充高：**父容器**内容盒 − 树自身上下 padding − check-all 行高。
   *
   * 三处扣减各有来由：
   * - 父容器 padding：容器 clientHeight 含 padding，不减就会把树撑出容器（宿主手工同步
   *   height 属性时的 8px 错位即此因）；
   * - 树自身 padding：内部视口落在树的内容盒里；
   * - check-all 行：它和视口共用容器高度，不扣会把树顶出容器底部。
   */
  private measureFillHeight(): number {
    const container = this.parentElement ?? this
    const outer = this.contentBoxHeight(container)
    if (!(outer > 0)) return 0
    const ownPad = container === this ? 0 : this.verticalPadding(this)
    const checkAll = this.shadow.querySelector<HTMLElement>('.check-all')
    const checkAllH = checkAll && !checkAll.hidden ? checkAll.offsetHeight || 0 : 0
    const h = outer - ownPad - checkAllH
    return h > 0 ? Math.floor(h) : 0
  }

  /** 元素上下 padding 之和（px，量不到 0） */
  private verticalPadding(el: Element): number {
    try {
      const cs = getComputedStyle(el)
      const top = Number.parseFloat(cs.paddingTop)
      const bottom = Number.parseFloat(cs.paddingBottom)
      return (Number.isFinite(top) ? top : 0) + (Number.isFinite(bottom) ? bottom : 0)
    } catch {
      return 0
    }
  }

  /**
   * 每轮 update 同步填充高 + 观察器（幂等）：
   * 只在 `height="fill"` 时测量；退出 fill 复位测量值与观察器（回到数字/缺省口径）。
   */
  private syncFillHeight(): void {
    if (!this.heightIsFill()) {
      if (this.fillMode) {
        this.fillMode = false
        this.fillHeight = 0
        this.disconnectFillObserver()
      }
      return
    }
    this.fillMode = true
    const measured = this.measureFillHeight()
    if (measured > 0) this.fillHeight = measured
    this.syncFillObserver()
  }

  /**
   * 观察父容器尺寸变化（fill 模式唯一驱动源）：目标未变则复用现有观察器（幂等，断开重连安全），
   * 目标变化（re-parent）则重建。ResizeObserver 缺失的环境静默跳过（保持 update 时的量值）。
   */
  private syncFillObserver(): void {
    if (typeof ResizeObserver === 'undefined') return
    const target = this.parentElement ?? this
    if (this.fillObserver && this.fillObservedEl === target) return
    this.disconnectFillObserver()
    const ro = new ResizeObserver(this.onFillResize)
    ro.observe(target)
    this.fillObserver = ro
    this.fillObservedEl = target
    this.onCleanup(() => {
      ro.disconnect()
      if (this.fillObserver === ro) {
        this.fillObserver = null
        this.fillObservedEl = null
      }
    })
  }

  private disconnectFillObserver(): void {
    this.fillObserver?.disconnect()
    this.fillObserver = null
    this.fillObservedEl = null
  }

  /**
   * 容器尺寸变化 → 重算视口高。
   *
   * 防反馈循环（两重）：
   * ① 只写内部视口高，不改 height 属性——宿主读属性再测量也拿不到 px；
   * ② 与已应用值相同（亚像素抖动 < 0.5px）直接跳过——自身写入引发的回声不进入重算。
   */
  private onFillResize = (): void => {
    if (!this.isConnected || !this.heightIsFill()) return
    const next = this.measureFillHeight()
    if (!(next > 0)) return
    if (Math.abs(next - this.fillHeight) < 0.5) return
    this.fillHeight = next
    this.update()
  }

  /**
   * 虚拟行高（px）：`item-height`（新名，优先）→ `row-height`（旧名）→ `--oas-tree-row-height`
   * token → 32；显式值非法时告警一次并回落 32（与 vlist 定高模型共用同一数值，防窗口与行高错位）。
   */
  private resolveItemHeight(): number {
    const raw = this.getAttr('item-height', '') || this.getAttr('row-height', '')
    if (raw !== '') {
      const n = Number.parseFloat(raw)
      if (Number.isFinite(n) && n > 0) return n
      if (!warnedItemHeights.has(raw)) {
        warnedItemHeights.add(raw)
        devWarn(`[oas-tree] 非法 item-height "${raw}"，已回落 32；合法值：正数像素值（如 32）`)
      }
      return 32
    }
    return this.rowHeightTokenValue()
  }

  /** token 缺省行高（带缓存，见 rowHeightToken） */
  private rowHeightTokenValue(): number {
    if (this.rowHeightToken > 0) return this.rowHeightToken
    this.rowHeightToken = defaultRowHeight(this)
    return this.rowHeightToken
  }

  private filtering(): boolean {
    // windowed：本地过滤禁用（组件只持有已装载切片，切片上过滤结果会错漏）——filter 属性
    // 忽略不应用（dev 告警一次见 update），全量过滤由宿主负责（对齐 table 同口径）
    return !this.winMode.windowed && this.getAttr('filter', '').trim() !== ''
  }

  private matchesQuery(node: TreeNode): boolean {
    const term = this.getAttr('filter', '').trim()
    const label = this.acc.labelOf(node)
    const userFilter = typeof this.filterNode === 'function' ? this.filterNode : null
    if (userFilter) return !!userFilter(label, node)
    return label.toLowerCase().includes(term.toLowerCase())
  }

  /** 当前展开集合：expanded 属性（JSON 数组）→ 缺省回落 default-expand-all 全展开 */
  private expandedSet(): Set<string> {
    const raw = this.getAttr('expanded', '')
    if (raw !== '') return new Set(parseIdList(raw))
    if (this.hasAttr('default-expand-all')) {
      const set = new Set<string>()
      for (const row of this.model.rows) {
        if (this.acc.childrenOf(row.node)?.length) set.add(this.acc.idOf(row.node))
      }
      return set
    }
    return new Set()
  }

  private checkStrictlyOn(): boolean {
    return this.hasAttr('check-strictly')
  }

  private checkStrategyValue(): CheckStrategy {
    const s = this.getAttr('check-strategy', 'all')
    return s === 'parent' || s === 'child' ? s : 'all'
  }

  /**
   * 当前勾选集合（checked 闭包展开：父勾选 = 子树全选、子全选 = 父半选）。
   *
   * 非 checkable 树 early-exit 返回空集：勾选态只驱动复选框视觉与级联（renderRow 的 box.checked /
   * box.indeterminate、toggleCheckByKey、check-all），非勾选树没有消费者；而闭包展开要全树 walk
   * （O(全量)），10k 节点非勾选树首帧与每次 update 都会白付这份成本。
   */
  private internalChecked(): Set<string> {
    if (!this.hasAttr('checkable')) return new Set()
    if (this.checkStrictlyOn()) return new Set(parseIdList(this.getAttr('checked', '')))
    return closureFromValues({ model: this.model, acc: this.acc }, parseIdList(this.getAttr('checked', '')))
  }

  private currentSelected(): string[] {
    if (!this.hasAttr('multiple')) {
      const raw = this.getAttr('selected', '')
      return raw === '' ? [] : [raw]
    }
    return parseIdList(this.getAttr('selected', ''))
  }

  /** 可见行：过滤态 = 命中 + 祖先 + 命中子树；常态 = 根 + 展开节点的直接子级 */
  private visibleRows(): FlatRow<TreeNode>[] {
    if (this.filtering()) return this.filterVisibleRows()
    const expanded = this.expandedSet()
    return this.model.rows.filter((row) => row.parent === undefined || expanded.has(row.parent))
  }

  /**
   * 宽松过滤：命中节点 + 其全部祖先（路径上下文）+ 其全部后代（命中即含子树）可见；
   * 过滤态不依赖 expanded（自动展开显示命中路径），与 tree-select 面板搜索同语义。
   */
  private filterVisibleRows(): FlatRow<TreeNode>[] {
    const match = (node: TreeNode): boolean => this.matchesQuery(node)
    const visible = new Set<string>()
    const mark = (list: TreeNode[]): boolean => {
      let any = false
      for (const node of list) {
        const id = this.acc.idOf(node)
        if (visible.has(id)) continue // 已被祖先命中展开的子树整体可见
        const self = match(node)
        const kids = this.acc.childrenOf(node) ?? []
        const sub = kids.length ? mark(kids) : false
        if (self || sub) {
          visible.add(id)
          any = true
          if (self) {
            // 命中含全部后代：整个子树可见
            const addAll = (l: TreeNode[]): void => {
              for (const k of l) {
                visible.add(this.acc.idOf(k))
                addAll(this.acc.childrenOf(k) ?? [])
              }
            }
            addAll(kids)
          }
        }
      }
      return any
    }
    mark(this._data)
    return this.model.rows.filter((row) => visible.has(this.acc.idOf(row.node)))
  }

  /** auto-expand-parent：为集合内每个 key 补全祖先链 */
  private addAncestors(set: Set<string>): Set<string> {
    const out = new Set(set)
    for (const id of [...set]) {
      let cur = this.parentIndex.get(id)
      let guard = 0
      while (cur !== undefined && guard <= this.model.rows.length + 1) {
        out.add(cur)
        cur = this.parentIndex.get(cur)
        guard++
      }
    }
    return out
  }

  private isExpandableNode(node: TreeNode): boolean {
    return expandableNode(node, this.acc, this.hasAttr('lazy'))
  }

  private nodeDisabled(node: TreeNode): boolean {
    return this.acc.disabledOf(node)
  }

  private nodeSelectable(node: TreeNode): boolean {
    if (this.acc.disabledOf(node)) return false
    const raw = node as unknown as Record<string, unknown>
    return raw.selectable !== false
  }

  private nodeCheckable(node: TreeNode): boolean {
    if (this.acc.disabledOf(node)) return false
    const raw = node as unknown as Record<string, unknown>
    return raw.disableCheckbox !== true
  }

  /** 整树点选开关（selectable 属性，默认开=现状；"false" 关闭行点选/键盘选中，展开与勾选不受影响） */
  private treeSelectable(): boolean {
    return this.getAttr('selectable', 'true') !== 'false'
  }

  // ---------- update / 渲染入口 ----------

  protected override update(): void {
    // 每轮 update 重新读取行高 token（主题切换/宿主变量变更后收敛），滚动帧内走缓存
    this.rowHeightToken = 0
    // RTL 判定（data-rtl 供 CSS 镜像展开箭头；dir 属性变化经 observedAttributes 再入 update）
    this.toggleAttribute('data-rtl', isRtl(this))
    this.parseFieldNames()
    this.parseData()
    // windowed 模式解析：windowed 属性在场且 total 为合法正数才生效
    //（total 为 0 / 非法 → 回落普通模式，行为不变）；退出 windowed 时重置首帧 init 标记
    const prevMode = this.winMode
    this.winMode = readWindowedMode(
      this.hasAttr('windowed'),
      Number(this.getAttr('total', '')),
      Number(this.getAttr('window-start', '0')),
      this._data.length,
    )
    if (!this.winMode.windowed) this.winInitDone = false
    // windowed：本地过滤禁用（filtering() 已按 windowed 短路）→ 配置在场 dev 告警一次
    if (this.winMode.windowed && this.getAttr('filter', '').trim() !== '' && !this.windowedFilterWarned) {
      this.windowedFilterWarned = true
      devWarn(
        '[oas-tree] windowed 模式下本地过滤不执行（filter 只作用于已装载切片，结果会错漏）：已忽略 filter，全量过滤由宿主负责（自行过滤后回填 data）',
      )
    }
    // windowed × 虚拟：切片/窗口变更批次的滚动锚定捕获（微任务应用，见 captureWindowAnchor）
    this.captureWindowAnchor(prevMode)
    this.model = flattenModel(this._data, this.acc)
    releaseLoading(this.model, this.acc, this.loading)
    this.rebuildParentIndex()
    // auto-expand-parent 归一化：覆盖「首渲染前 expanded 已预置深层 key」的通道
    if (this.hasAttr('auto-expand-parent') && !this.syncingExpanded) {
      const raw = this.getAttr('expanded', '')
      if (raw !== '') {
        const merged = this.addAncestors(new Set(parseIdList(raw)))
        const mergedJson = JSON.stringify([...merged])
        if (mergedJson !== raw) {
          this.syncingExpanded = true
          try {
            this.setAttribute('expanded', mergedJson)
          } finally {
            this.syncingExpanded = false
          }
          return // 归一化写回经 attributeChangedCallback 再入 update
        }
      }
    }
    this.visible = this.visibleRows()
    this.buildVisibleRootIndex()
    // aria 元数据基于本轮可见集构建（过滤态按可见集计数，须在 visible 就绪后执行）
    this.buildAriaMeta()
    this.syncCheckAll()
    // height="fill"：量父容器内容盒（须在 syncCheckAll 之后——check-all 行高要从可用高度里扣；
    // 视口高在下方写 vlist height 时消费）
    this.syncFillHeight()
    // 编辑行从可见集消失（数据/过滤变化）→ 静默退出编辑，防悬挂草稿态
    if (this.rename && !this.visible.some((r) => this.acc.idOf(r.node) === this.rename!.key)) {
      this.rename = null
      this.renameFocusPending = false
    }
    const virtual = this.virtualEnabled()
    const wrap = this.shadow.querySelector<HTMLElement>('.tree')
    const emptyEl = this.shadow.querySelector<HTMLElement>('.empty')
    if (!wrap || !emptyEl) return

    // size 五档归一化（别名映射 + 非法回落告警）→ host data-size（:host() 选择器双路径消费）
    const sizeRaw = this.getAttr('size', 'medium')
    const normalized = normalizeSizeStrict(sizeRaw, ALL_SIZES, 'medium')
    if (!normalized.isValid) warnInvalidTreeSize(sizeRaw)
    this.setAttribute('data-size', normalized.value)
    // block-node：类挂 .tree 容器（非虚拟）与 vlist 宿主（虚拟），同 tree-lines 惯例
    const blockNode = this.hasAttr('block-node')
    wrap.classList.toggle('block-node', blockNode)

    wrap.hidden = virtual
    wrap.classList.toggle('tree-lines', this.hasAttr('tree-lines'))
    wrap.classList.toggle('disabled', this.isTreeDisabled())
    wrap.classList.toggle('motion', this.hasAttr('motion'))

    if (this.visible.length === 0) {
      this.virtualRenderCtx = null
      if (this.vlist) this.vlist.hidden = true
      wrap.innerHTML = ''
      emptyEl.hidden = false
      this.fillEmpty(emptyEl)
      this.vlist?.classList.toggle('disabled', this.isTreeDisabled())
      this.vlist?.classList.toggle('motion', this.hasAttr('motion'))
      this.vlist?.classList.toggle('block-node', blockNode)
      this.vlist?.setAttribute('data-size', normalized.value)
      // windowed：空可见集若非过滤所致（切片未装载/空切片），按需请求初始窗口
      if (!this.filtering()) this.syncWindowRequest()
      return
    }
    emptyEl.hidden = true

    if (virtual && this.vlist) {
      wrap.hidden = true
      this.vlist.hidden = false
      this.vlist.classList.toggle('tree-lines', this.hasAttr('tree-lines'))
      this.vlist.classList.toggle('disabled', this.isTreeDisabled())
      this.vlist.classList.toggle('motion', this.hasAttr('motion'))
      this.vlist.classList.toggle('block-node', blockNode)
      this.vlist.setAttribute('data-size', normalized.value)
      this.vlist.setAttribute('items-role', 'tree')
      this.vlist.setAttribute('item-role', 'presentation')
      this.vlist.setAttribute('aria-label', this.t('tree.select'))
      this.vlist.setAttribute('height', String(this.viewportHeight()))
      this.vlist.setAttribute('item-height', String(this.resolveItemHeight()))
      // 行渲染上下文一次算好（checked 级联闭包 O(全量)，逐行重算会在滚动重建窗口时变成 O(窗口×全量)）
      this.virtualRenderCtx = {
        checked: this.internalChecked(),
        expanded: this.expandedSet(),
        selected: this.currentSelected(),
      }
      this.vlist.items = this.visible
      this.syncVirtualTreeAria(true)
      this.syncRoving()
      this.syncRenameFocus()
      this.syncWindowRequest()
      return
    }
    this.virtualRenderCtx = null
    if (this.vlist) {
      this.vlist.hidden = true
      this.vlist.removeAttribute('items-role')
      this.vlist.removeAttribute('item-role')
      this.vlist.removeAttribute('aria-label')
      this.syncVirtualTreeAria(false)
    }
    wrap.innerHTML = ''
    const checked = this.internalChecked()
    const expanded = this.expandedSet()
    if (this.hasAttr('multiple') || this.hasAttr('checkable')) {
      wrap.setAttribute('aria-multiselectable', 'true')
    } else {
      wrap.removeAttribute('aria-multiselectable')
    }
    for (const flat of this.visible) {
      this.renderRow(flat, wrap, { checked, expanded })
    }
    this.syncRoving()
    this.syncRenameFocus()
    this.syncWindowRequest()
  }

  // ==================== windowed：服务端根节点窗口协议（oas-window-request） ====================

  /**
   * 行级 ARIA 元数据（aria-setsize / aria-posinset，renderRow 消费）：
   * - 根节点全量口径：windowed 下 setsize=total、posinset=windowStart+切片内根序+1（绝对根序）；
   *   非 windowed setsize=根节点总数、posinset=根序；
   * - 过滤态（非 windowed；windowed 下本地过滤已禁用）基于**可见集**（命中 + 祖先 + 命中子树）
   *   计数——读屏不把全量当展示集（根 setsize=可见根数/posinset=可见根序，子级同级可见口径）；
   * - 子节点用同级已装载兄弟数（windowed 只保证根级绝对口径，文档约定口径）。
   * 同 key 重复时后写覆盖前写（与 model.byId 的同 key 覆盖行为一致）。
   * windowed 切片越 total（windowStart + 装载根数 > total）时绝对 posinset 会超过 setsize=total，
   * 夹到 [1, total] 并 devWarn 一次（渲染行为不变，仅修正读屏元数据；对齐 table/resource 口径）。
   */
  private buildAriaMeta(): void {
    this.ariaMeta.clear()
    if (this.filtering()) {
      // 过滤态：可见集计数（visibleRows 已是「命中 + 祖先 + 命中子树」口径）
      const vis = new Set(this.visible.map((r) => this.acc.idOf(r.node)))
      const visibleRoots = this._data.filter((n) => vis.has(this.acc.idOf(n)))
      const rootSetsize = visibleRoots.length
      visibleRoots.forEach((node, i) => {
        this.ariaMeta.set(this.acc.idOf(node), { setsize: rootSetsize, posinset: i + 1 })
        const walk = (list: TreeNode[]): void => {
          const sibs = list.filter((c) => vis.has(this.acc.idOf(c)))
          sibs.forEach((child, j) => {
            this.ariaMeta.set(this.acc.idOf(child), { setsize: sibs.length, posinset: j + 1 })
            const kids = this.acc.childrenOf(child)
            if (kids?.length) walk(kids)
          })
        }
        const kids = this.acc.childrenOf(node)
        if (kids?.length) walk(kids)
      })
      return
    }
    const windowed = this.winMode.windowed
    const setsize = windowed ? this.winMode.total : this._data.length
    const rootOffset = windowed ? this.winMode.windowStart : 0
    this._data.forEach((node, i) => {
      let posinset = rootOffset + i + 1
      if (posinset > setsize) {
        posinset = setsize
        if (!this.windowedSliceWarned) {
          this.windowedSliceWarned = true
          devWarn(
            `[oas-tree] windowed 切片超出全量范围（window-start ${this.winMode.windowStart} + 装载 ${this._data.length} 根 > total ${this.winMode.total}），越界根的 aria-posinset 已夹到 total`,
          )
        }
      }
      this.ariaMeta.set(this.acc.idOf(node), { setsize, posinset })
      const walk = (list: TreeNode[]): void => {
        list.forEach((child, j) => {
          this.ariaMeta.set(this.acc.idOf(child), { setsize: list.length, posinset: j + 1 })
          const kids = this.acc.childrenOf(child)
          if (kids?.length) walk(kids)
        })
      }
      const kids = this.acc.childrenOf(node)
      if (kids?.length) walk(kids)
    })
  }

  /** 可见行 → 切片内根序映射：DFS 前序里 depth=0 即进入新根；根行后随子行都归属该根 */
  private buildVisibleRootIndex(): void {
    this.visibleRootIndex = new Array(this.visible.length)
    let cur = -1
    for (let i = 0; i < this.visible.length; i++) {
      const row = this.visible[i]!
      if (row.depth === 0) cur++
      this.visibleRootIndex[i] = cur
    }
  }

  /**
   * windowed × 虚拟：切片/窗口变更批次的滚动锚定捕获（回归）。
   * vlist 的 scrollTop 是**切片本地坐标**——window-start 变化的回填若不补偿，会把视口跳到
   * 错误的绝对根（实测扩窗回填后首行 k111→k103）。宿主回填是「先 data 后 window-start」
   * 两次 setAttribute（两次 update），本方法在首轮 update 捕获**批次前**的视口锚点一次
   * （在途锚定的后续 update 不重复捕获），微任务（批次同步属性全部落定后）应用：
   * ① 视口首行 key 在新切片中的新本地序 → scrollToIndex 滚回视口顶部；
   * ② key 丢失（宿主换数据）→ 按锚点绝对根序找该根首行滚回；
   * ③ 根也不在切片内 → 按 (oldWs-newWs)×行高 兜底位移（夹到有效滚动区间）。
   * 视口在切片顶（scrollTop 0）时不锚定：此时「视口顶 = 已装载切片首行」，回填后保持
   * 切片顶语义正确（init 回填链即在切片顶收敛），锚定反而会用陈旧绝对根拉跑收敛。
   */
  private captureWindowAnchor(prevMode: ReturnType<typeof readWindowedMode>): void {
    const mode = this.winMode
    const virtual = this.virtualEnabled()
    if (!mode.windowed || !prevMode.windowed || !virtual) {
      this.prevWinSig = null
      return
    }
    const sig = `${mode.windowStart}:${this._data.length}`
    if (sig === this.prevWinSig) return
    this.prevWinSig = sig
    if (this.winAnchorQueued) return
    if (this.lastScrollTop <= 0) return
    if (this.visible.length === 0 || this.visibleRootIndex.length === 0) return
    const ih = this.resolveItemHeight()
    const top = Math.min(Math.max(0, Math.floor(this.lastScrollTop / ih)), this.visible.length - 1)
    this.winAnchor = {
      key: this.acc.idOf(this.visible[top]!.node),
      absRoot: prevMode.windowStart + (this.visibleRootIndex[top] ?? 0),
      oldWs: prevMode.windowStart,
      scrollTop: this.lastScrollTop,
    }
    this.winAnchorQueued = true
    queueMicrotask(() => {
      this.winAnchorQueued = false
      const anchor = this.winAnchor
      this.winAnchor = null
      if (anchor) this.applyWindowAnchor(anchor)
    })
  }

  /** 应用滚动锚定（回填批次落定后）：优先同 key → 绝对根序 → ws 位移兜底，见 captureWindowAnchor */
  private applyWindowAnchor(a: { key: string; absRoot: number; oldWs: number; scrollTop: number }): void {
    const vlist = this.vlist
    if (!vlist || vlist.hidden || !this.isConnected) return
    if (!this.winMode.windowed || !this.virtualEnabled()) return
    if (this.visible.length === 0 || this.visibleRootIndex.length === 0) return
    // ① 同 key 锚定：视口首行仍在切片内 → 新本地序滚回视口顶部
    const keyIdx = this.visibleKeys().indexOf(a.key)
    if (keyIdx >= 0) {
      vlist.scrollToIndex(keyIdx, { align: 'start' })
      return
    }
    // ② 绝对根锚定：key 丢失（宿主换数据）但锚点根仍在切片内 → 该根首行滚回顶部
    const localRoot = a.absRoot - this.winMode.windowStart
    if (localRoot >= 0 && localRoot < this.visibleRootIndex.length) {
      const rowIdx = this.visibleRootIndex.indexOf(localRoot)
      if (rowIdx >= 0) {
        vlist.scrollToIndex(rowIdx, { align: 'start' })
        return
      }
    }
    // ③ 兜底：按窗口位移 × 行高补偿（内容随 ws 前移而相对上移，scrollTop 反向补），夹到有效区间
    const ih = this.resolveItemHeight()
    const target = a.scrollTop + (a.oldWs - this.winMode.windowStart) * ih
    const rowIdx = Math.min(this.visible.length - 1, Math.max(0, Math.round(target / ih)))
    vlist.scrollToIndex(rowIdx, { align: 'start' })
  }

  /**
   * 虚拟路径 role=tree 容器（vlist .items，经 items-role 透传）的 aria-multiselectable
   * 与非虚拟 .tree 容器同口径同步（multiple/checkable 支持多选时置 true）。
   * 注：vlist 属性/items 变更同步 update，设置 items 后查询 shadow 内容器即已就位。
   */
  private syncVirtualTreeAria(virtual: boolean): void {
    const itemsEl = this.vlist?.shadowRoot?.querySelector<HTMLElement>('.items')
    if (!itemsEl) return
    if (virtual && (this.hasAttr('multiple') || this.hasAttr('checkable'))) {
      itemsEl.setAttribute('aria-multiselectable', 'true')
    } else {
      itemsEl.removeAttribute('aria-multiselectable')
    }
  }

  /** windowed：本轮渲染后的按需请求（首帧 reason=init，之后 data/total/window-start 变更走 data） */
  private syncWindowRequest(): void {
    if (!this.winMode.windowed) return
    this.requestWindowIfNeeded(this.winInitDone ? 'data' : 'init')
    this.winInitDone = true
    this.setupWindowResize()
  }

  /**
   * 按可视行窗口反推期望根区间并按需派发 `oas-window-request`（detail `{ start, end, reason }`，
   * 半开、绝对根下标）。与 oas-table 同一套去重语义：同一期望区间不重复派发；期望区间被已装载
   * 区间覆盖时重置去重状态（之后覆盖情况变化可对同一区间再派）。
   * 非虚拟（无 height）windowed：全部已装载行即视口内容，没有滚动进入未装载区的通道——
   * 不外扩请求（否则「请求 margin → 装载 → 更大 margin」发散），初始装载由宿主自理。
   */
  private requestWindowIfNeeded(reason: WindowRequestReason): void {
    const mode = this.winMode
    if (!mode.windowed) return
    if (!this.virtualEnabled()) return
    const need = this.expectedRootWindow(this.visibleRowWindow())
    if (windowCovered(need, mode.loaded)) {
      this.winReq = null
      return
    }
    if (sameWindow(need, this.winReq)) return
    // 先记后派：监听器同步回填时去重状态已就位
    this.winReq = { start: need.start, end: need.end }
    this.emit('window-request', { start: need.start, end: need.end, reason })
  }

  /** 可见行窗口（相对已装载切片展平后的 visible 行序）：按 vlist 同款定高模型自算（同 buffer 默认） */
  private visibleRowWindow(): { start: number; end: number } {
    const vh = this.viewportHeight()
    const ih = this.resolveItemHeight()
    return computeVirtualWindow(this.lastScrollTop, vh, ih, this.visible.length)
  }

  /**
   * 由可见行窗口反推期望根区间：可见行按 DFS 归属到根（visibleRootIndex）得可见根区间，
   * 前后各扩 WINDOW_MARGIN 个**根节点**、夹到 [0, total)。可见集为空（切片未装载，首帧 init）
   * 时无从反推可视根，改按「视口容量」估算根数（见 estimateViewportCapacity），
   * init 一次请求即覆盖「一屏 + buffer + margin」，宿主一次回填即可满足。
   */
  private expectedRootWindow(rowWin: { start: number; end: number }): { start: number; end: number } {
    const mode = this.winMode
    let rootFrom: number
    let rootTo: number // 切片内根序，半开
    if (this.visible.length === 0 || this.visibleRootIndex.length === 0) {
      rootFrom = 0
      rootTo = this.estimateViewportCapacity()
    } else {
      const s = Math.min(Math.max(0, rowWin.start), this.visible.length - 1)
      const e = Math.min(Math.max(rowWin.end, s + 1), this.visible.length)
      rootFrom = this.visibleRootIndex[s] ?? 0
      rootTo = (this.visibleRootIndex[e - 1] ?? 0) + 1
    }
    return expandWindow(mode.windowStart + rootFrom, mode.windowStart + rootTo, mode.total, WINDOW_MARGIN)
  }

  /**
   * 空切片（首帧未装载）时的估算可见根容量：ceil(视口高/行高) + vlist 上下预渲染 buffer。
   * buffer 与 oas-virtual-list 的 `buffer` 属性默认值 4 同源（树未覆写该属性，见其 bufferSize）；
   * 若 vlist 默认值调整需同步此处，保证 init 请求量与首帧实际渲染窗口一致。
   */
  private estimateViewportCapacity(): number {
    const vh = this.viewportHeight()
    const ih = this.resolveItemHeight()
    return Math.ceil(vh / ih) + 4
  }

  /** windowed：视口尺寸变化 → 可见行数变化 → 按需请求（reason=resize）；observer 只挂一次 */
  private setupWindowResize(): void {
    if (this.windowResizeObserver || !this.winMode.windowed || !this.virtualEnabled()) return
    if (typeof ResizeObserver === 'undefined') return
    const target = this.vlist
    if (!target) return
    const ro = new ResizeObserver(() => {
      if (!this.isConnected) return
      this.requestWindowIfNeeded('resize')
    })
    ro.observe(target)
    this.windowResizeObserver = ro
    this.onCleanup(() => {
      ro.disconnect()
      this.windowResizeObserver = null
    })
  }

  // ---------- 行渲染（虚拟/非虚拟共用） ----------

  private renderRow(
    flat: FlatRow<TreeNode>,
    container: HTMLElement,
    ctx?: { checked: Set<string>; expanded: Set<string>; selected?: string[] },
  ): void {
    const { node, depth } = flat
    const id = this.acc.idOf(node)
    const selected = ctx?.selected ?? this.currentSelected()
    const isSelected = selected.includes(id)
    const checkable = this.hasAttr('checkable')
    const expanded = ctx?.expanded ?? this.expandedSet()
    const checked = ctx?.checked ?? this.internalChecked()
    const isChecked = checked.has(id)
    const isHalf =
      checkable &&
      !isChecked &&
      !this.checkStrictlyOn() &&
      halfByDescendant({ model: this.model, acc: this.acc }, checked, id)
    const disabled = this.nodeDisabled(node) || this.isTreeDisabled()

    const row = document.createElement('div')
    row.className = 'row'
    row.setAttribute('part', 'row')
    row.setAttribute('role', 'treeitem')
    row.setAttribute('aria-level', String(depth + 1))
    // aria-setsize / aria-posinset：根节点用全量口径（windowed=total + 绝对根序；
    // 非 windowed=根节点总数 + 根序），子节点用同级已装载兄弟数（update 时预构建）
    const meta = this.ariaMeta.get(id)
    if (meta) {
      row.setAttribute('aria-setsize', String(meta.setsize))
      row.setAttribute('aria-posinset', String(meta.posinset))
    }
    row.setAttribute('data-key', id)
    row.setAttribute('data-disabled', String(this.nodeDisabled(node)))
    // 禁用语义（节点级 disabled + 整树 disabled 传导）：aria-disabled 仅在禁用时在场，
    // 启用态移除、不置 "false"（与 tag / list-item / toolbar 口径一致；data-disabled 只是
    // 视觉选择器，读屏不可感知——视觉禁用必须同步给辅助技术）
    if (disabled) row.setAttribute('aria-disabled', 'true')
    else row.removeAttribute('aria-disabled')
    row.setAttribute('data-selected', String(isSelected))
    // 选择态 ARIA 与 data-selected 同步（role=treeitem 上 aria-selected 合法）
    row.setAttribute('aria-selected', String(isSelected))
    row.tabIndex = -1

    // 缩进占位（tree-lines 时渲染为引导竖线；占位恒在保证行结构稳定）
    for (let i = 0; i < depth; i++) {
      const indent = document.createElement('span')
      indent.className = 'indent'
      indent.setAttribute('aria-hidden', 'true')
      row.appendChild(indent)
    }

    if (this.isExpandableNode(node)) {
      if (this.loading.has(id)) {
        const spinner = document.createElement('span')
        spinner.className = 'toggle-spinner'
        spinner.setAttribute('part', 'spinner')
        spinner.setAttribute('aria-label', this.t('tree.loading'))
        this.fillToggleLoading(spinner)
        row.appendChild(spinner)
      } else {
        const toggle = document.createElement('button')
        toggle.className = `toggle${expanded.has(id) ? ' open' : ''}`
        toggle.setAttribute('part', 'toggle')
        toggle.setAttribute('aria-label', this.t('tree.expand'))
        toggle.setAttribute('aria-expanded', String(expanded.has(id)))
        toggle.setAttribute('tabindex', '-1')
        this.fillToggle(toggle)
        toggle.addEventListener('click', (e: MouseEvent) => {
          e.stopPropagation()
          this.toggleExpansion(node)
        })
        row.appendChild(toggle)
      }
    } else {
      const toggle = document.createElement('button')
      toggle.className = 'toggle leaf'
      toggle.setAttribute('aria-hidden', 'true')
      toggle.setAttribute('tabindex', '-1')
      row.appendChild(toggle)
    }

    if (this.hasAttr('directory')) this.appendNodeIcon(row, node, expanded)
    if (checkable) {
      // WCAG 2.5.8 （审计登记项）：原生 checkbox 13×13 <24，且原生 input 不渲染伪元素
      // （::before 热区手法对 input 无效）——label 包裹：伪元素热区挂 label（可渲染），
      // 点击经 label 原生转发激活 input（click/change 监听与 stopPropagation 语义完整复用，
      // 不误触发行选中）
      const wrap = document.createElement('label')
      wrap.className = 'check-wrap'
      const box = document.createElement('input')
      box.type = 'checkbox'
      box.className = 'check'
      box.setAttribute('aria-label', this.t('tree.select', { label: this.acc.labelOf(node) }))
      box.checked = isChecked
      // 半选回显：indeterminate 为真时浏览器画横线
      box.indeterminate = isHalf
      box.disabled = !this.nodeCheckable(node) || disabled
      box.tabIndex = -1
      // 阻止复选框点击冒泡到行：既避免误触发行选中，也避免行内 update()
      // 重建 DOM 打断浏览器对复选框的原生激活（toggle + change）
      box.addEventListener('click', (e: MouseEvent) => {
        e.stopPropagation()
      })
      // 委托去重窗：wrap 热区委托已切换勾选后的短窗内，吞掉 label 默认激活转发引发的
      // 重复 change（引擎实现差异——转发可能无视 preventDefault），防双重翻转互相抵消
      // （label 默认激活在事件流完成后再次激活 input，与委托切换叠加为净零——双实证）
      let wrapToggledAt = 0
      box.addEventListener('change', () => {
        if (Date.now() - wrapToggledAt < 100) {
          wrapToggledAt = 0
          return
        }
        this.toggleCheckByKey(id)
      })
      // 热区委托：点 label 热区（::before 外扩区域，target=wrap）直接走勾选状态变更通道
      // （toggleCheckByKey 与 input change 同一逻辑入口）。preventDefault 阻断 label 默认
      // 激活转发（转发会再次激活 input，与委托双重翻转互相抵消——Chromium/happy-dom 双实证）；
      // stopPropagation 阻断冒泡到行——热区外圈点击的语义是「勾选」，不得连带行选中/展开
      // （同一命中区内外圈勾选+内圈勾选，行为必须一致）
      wrap.addEventListener('click', (e: MouseEvent) => {
        if (e.target !== wrap) return
        e.preventDefault()
        e.stopPropagation()
        wrapToggledAt = Date.now()
        this.toggleCheckByKey(id)
      })
      wrap.appendChild(box)
      row.appendChild(wrap)
    }

    const renaming = this.rename?.key === id
    const label = document.createElement('span')
    label.className = renaming ? 'label renaming' : 'label'
    if (renaming) {
      label.appendChild(this.buildRenameInput(node))
    } else {
      this.fillNodeLabel(label, node)
    }
    row.appendChild(label)

    row.addEventListener('click', (e) => {
      this.handleRowClick(node, e)
    })
    // 行级 keydown：roving 方向键/展开/勾选（无需跨 shadow 冒泡，虚拟/非虚拟一致可达）
    row.addEventListener('keydown', this.onTreeKeydown)
    if (this.hasAttr('draggable')) this.bindDrag(row, node)
    container.appendChild(row)
    this.emit('node-render', {
      node,
      element: label,
      level: depth + 1,
      expanded: expanded.has(id),
      selected: isSelected,
      checked: checkable ? isChecked : false,
    })
  }

  // ---------- 交互（点选 / 勾选 / 展开） ----------

  private handleRowClick(node: TreeNode, modifiers?: Pick<MouseEvent, 'shiftKey' | 'ctrlKey' | 'metaKey'>): void {
    // 双击进重命名的第二击：capture 相位已进入编辑，抑制本次行点击选中（防 multiple 反选）
    if (this.suppressRowSelect) {
      this.suppressRowSelect = false
      return
    }
    if (this.isTreeDisabled() || this.nodeDisabled(node)) return
    const id = this.acc.idOf(node)
    // 点选（节点级 selectable 排除 + 整树 selectable 开关；勾选树同样可点选，与 oas-tree-select 语义一致）
    if (this.treeSelectable() && this.nodeSelectable(node)) {
      if (this.hasAttr('multiple')) {
        const selected = this.currentSelected()
        if (modifiers?.shiftKey) {
          // Shift：按可见扁平顺序从锚点范围选择；Ctrl/⌘+Shift 并入现有选择，纯 Shift 替换
          if (!this.selectionAnchor) {
            const visibleKeys = new Set(this.visible.map(({ node }) => this.acc.idOf(node)))
            this.selectionAnchor = [...selected].reverse().find((key) => visibleKeys.has(key)) ?? id
          }
          const range = this.selectionRange(id)
          const next = modifiers.ctrlKey || modifiers.metaKey ? [...new Set([...selected, ...range])] : range
          // Ctrl+Shift 并入后按可见顺序归一，保证 selectedIds 顺序稳定
          if (modifiers.ctrlKey || modifiers.metaKey) {
            const rank = new Map(this.visible.map((row, i) => [this.acc.idOf(row.node), i]))
            next.sort((a, b) => (rank.get(a) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b) ?? Number.MAX_SAFE_INTEGER))
          }
          this.setAttribute('selected', JSON.stringify(next))
          this.emit('select', { key: id, selected: next.includes(id), selectedIds: next })
        } else {
          const idx = selected.indexOf(id)
          if (idx >= 0) {
            selected.splice(idx, 1)
            this.setAttribute('selected', JSON.stringify(selected))
            this.emit('select', { key: id, selected: false, selectedIds: selected })
          } else {
            selected.push(id)
            this.setAttribute('selected', JSON.stringify(selected))
            this.emit('select', { key: id, selected: true, selectedIds: selected })
          }
          this.selectionAnchor = id
        }
      } else {
        this.setAttribute('selected', id)
        this.selectionAnchor = id
        this.emit('select', { key: id, selected: true, selectedIds: [id] })
      }
    }
    // expand-trigger='node'：点击节点同时展开/收起（对勾选树同样生效）
    if (this.getAttr('expand-trigger', 'toggle') === 'node') {
      this.toggleExpansion(node)
    }
  }

  /** Shift+↑/↓：移动 roving 焦点并把锚点范围扩到当前行；Ctrl/⌘+Shift 为并入 */
  private extendSelectionByKeyboard(cur: number, dir: 1 | -1, keys: string[], add: boolean): void {
    if (!this.treeSelectable()) return
    const from = keys[cur]!
    if (!this.selectionAnchor) this.selectionAnchor = from
    this.navTo(cur, dir, keys)
    const to = this.rovingKey
    if (!to || to === from) return
    const range = this.selectionRange(to)
    const next = add ? this.orderByVisible([...this.currentSelected(), ...range]) : range
    this.setAttribute('selected', JSON.stringify(next))
    this.emit('select', { key: to, selected: next.includes(to), selectedIds: next })
  }

  /** 按当前可见行顺序归一选中集合（Ctrl+Shift 并入后仍保持稳定顺序） */
  private orderByVisible(ids: string[]): string[] {
    const rank = new Map(this.visible.map((row, i) => [this.acc.idOf(row.node), i]))
    return [...new Set(ids)].sort(
      (a, b) => (rank.get(a) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b) ?? Number.MAX_SAFE_INTEGER),
    )
  }
  /** Shift 范围选择：按当前可见行（过滤/折叠后）中可选中节点的顺序取闭区间 */
  private selectionRange(toId: string): string[] {
    const selectable = this.visible
      .filter(({ node }) => this.nodeSelectable(node) && !this.nodeDisabled(node))
      .map(({ node }) => this.acc.idOf(node))
    const to = selectable.indexOf(toId)
    if (to < 0) return []
    const anchor =
      (this.selectionAnchor && selectable.includes(this.selectionAnchor) ? this.selectionAnchor : undefined) ??
      [...this.currentSelected()].reverse().find((id) => selectable.includes(id)) ??
      toId
    const from = selectable.indexOf(anchor)
    if (from < 0) return [toId]
    const [lo, hi] = from <= to ? [from, to] : [to, from]
    return selectable.slice(lo, hi + 1)
  }

  private toggleCheckByKey(id: string): void {
    if (this.isTreeDisabled()) return
    const node = this.model.byId.get(id)
    if (!node || !this.nodeCheckable(node)) return
    const ctx = { model: this.model, acc: this.acc }
    const checked = this.internalChecked()
    flipChecked(ctx, checked, id, this.checkStrictlyOn())
    const values = applyCheckStrategy(
      ctx,
      checked,
      this.checkStrictlyOn() ? 'all' : this.checkStrategyValue(),
      parseIdList(this.getAttr('checked', '')),
    )
    this.setAttribute('checked', JSON.stringify(values))
    // 翻转后该节点自身在闭包集合中的最终态（级联下勾选父/子均收敛，直接读集合成员）
    this.emit('check', { key: id, checked: checked.has(id) })
  }

  // ---------- check-all（整树全选/取消，三态 indeterminate） ----------

  /** 可勾选节点 key 集合（排除 disabled / disableCheckbox 的 inert 节点） */
  private checkableKeys(): string[] {
    const out: string[] = []
    // 过滤态下全选只覆盖可见（匹配 + 祖先 + 命中子树）节点——把被过滤隐藏的节点选上是反直觉的
    // （复用 filterVisibleRows 的渲染同口径判定）；非过滤态全选 = 全部可勾选节点（含折叠未展开，标准语义）
    const rows = this.filtering() ? this.filterVisibleRows() : this.model.rows
    for (const row of rows) {
      if (this.nodeCheckable(row.node)) out.push(this.acc.idOf(row.node))
    }
    return out
  }

  /** 顶部全选项行状态同步：显隐 / 文案 / 三态（checked / indeterminate）/ 禁用 */
  private syncCheckAll(): void {
    const row = this.shadow.querySelector<HTMLElement>('.check-all')
    if (!row) return
    // windowed：全选只覆盖已装载切片（非全量语义，结果会错漏）→ 禁用顶部全选项并告警一次；
    // 全选由宿主在全量数据上处理（不产生错误的本地全选结果）
    if (
      this.winMode.windowed &&
      this.hasAttr('check-all') &&
      this.hasAttr('checkable') &&
      !this.windowedCheckAllWarned
    ) {
      this.windowedCheckAllWarned = true
      devWarn(
        '[oas-tree] windowed 模式下 check-all 只覆盖已装载切片（全选结果会错漏），已禁用顶部全选项；全选由宿主在全量数据上处理',
      )
    }
    const on = this.hasAttr('check-all') && this.hasAttr('checkable') && !this.winMode.windowed
    row.hidden = !on
    if (!on) return
    const box = row.querySelector<HTMLInputElement>('.check-all-check')
    const label = row.querySelector<HTMLElement>('.check-all-label')
    if (!box || !label) return
    const text = this.getAttr('check-all-label', '') || this.t('table.selectAll')
    label.textContent = text
    box.setAttribute('aria-label', text)
    const keys = this.checkableKeys()
    const checked = this.internalChecked()
    const all = keys.length > 0 && keys.every((k) => checked.has(k))
    const some = keys.some((k) => checked.has(k))
    box.checked = all
    box.indeterminate = some && !all
    const disabled = this.isTreeDisabled() || keys.length === 0
    box.disabled = disabled
    row.classList.toggle('disabled', disabled)
  }

  /** 整树全选/取消：全选=全部可勾选节点进闭包；取消=清空（保留树外受控值） */
  private setAllChecked(on: boolean): void {
    if (this.isTreeDisabled()) return
    const ctx = { model: this.model, acc: this.acc }
    const checked = on ? closureFromValues(ctx, this.checkableKeys()) : new Set<string>()
    const controlled = parseIdList(this.getAttr('checked', ''))
    const values = applyCheckStrategy(
      ctx,
      checked,
      this.checkStrictlyOn() ? 'all' : this.checkStrategyValue(),
      controlled,
    )
    this.setAttribute('checked', JSON.stringify(values))
    this.emit('check-all', { checked: on, values })
  }

  /** 展开/收起切换（toggle 按钮、expand-trigger='node'、键盘 →/← 共用入口） */
  private toggleExpansion(node: TreeNode): void {
    if (this.isTreeDisabled() || this.nodeDisabled(node)) return
    const id = this.acc.idOf(node)
    if (this.loading.has(id)) return
    if (!this.isExpandableNode(node)) return
    const exp = this.expandedSet()
    if (exp.has(id)) {
      // oas-expand：展开/收起时派发（toggle 按钮、expand-trigger='node'、键盘共用入口）；
      // node 为该数据节点快照（浅拷贝）
      this.emit('expand', { key: id, expanded: false, node: { ...node } })
      // motion 开：先离场动画再落库（收起延迟 ~过渡时长，动画期间防重复触发）
      this.collapseWithMotion(exp, node)
    } else {
      this.emit('expand', { key: id, expanded: true, node: { ...node } })
      this.expandNode(exp, node)
    }
  }

  private expandNode(exp: Set<string>, node: TreeNode): void {
    const id = this.acc.idOf(node)
    exp.add(id)
    if (this.hasAttr('accordion')) {
      // 手风琴：收起同父展开中的兄弟（及其子树）
      const parentId = this.model.rows.find((r) => this.acc.idOf(r.node) === id)?.parent
      for (const row of this.model.rows) {
        if (row.parent === parentId && this.acc.idOf(row.node) !== id) {
          this.collapseNode(exp, this.acc.idOf(row.node))
        }
      }
    }
    // 先写 expanded（loading 态依赖展开集合展示），再触发懒加载；
    // 失败重试路径会再次改写 expanded 回滚
    this.commitExpanded(exp)
    // motion 开：对刚落库新增的子树行播放入场过渡（懒加载等子节点尚未就绪时无行可播）
    if (this.hasAttr('motion')) {
      const keys = this.subtreeVisibleKeys(id)
      if (keys.length) this.animateRowsIn(keys)
    }
    if (loadPendingNode(node, this.acc, this.hasAttr('lazy'))) this.triggerLoad(node)
  }

  private collapseNode(exp: Set<string>, id: string): void {
    exp.delete(id)
    // 收起子树：移除 id 全部后代 key（防止 auto-expand-parent 归一化把已收起的祖先补回来）
    const node = this.model.byId.get(id)
    if (node) {
      const drop = (list?: TreeNode[]): void => {
        for (const n of list ?? []) {
          exp.delete(this.acc.idOf(n))
          drop(this.acc.childrenOf(n))
        }
      }
      drop(this.acc.childrenOf(node))
    }
    this.commitExpanded(exp)
  }

  private commitExpanded(set: Set<string>): void {
    this.setAttribute('expanded', JSON.stringify([...set]))
  }

  /** 懒加载：loading 入集 + 派发 oas-load + 调 el.load；Promise reject → 失败回滚 */
  private triggerLoad(node: TreeNode): void {
    const id = this.acc.idOf(node)
    if (this.loading.has(id)) return
    this.loading.add(id)
    this.emit('load', { key: id })
    let ret: unknown
    try {
      ret = this.load?.({ key: id })
    } catch (error) {
      this.loadFailed(node, error)
      return
    }
    // 立即刷新：expanded 写回与 loading 入集分属两次 update，补一次渲染让 spinner 落位
    this.update()
    if (ret && typeof (ret as PromiseLike<unknown>).then === 'function') {
      ;(ret as PromiseLike<unknown>).then(
        () => undefined,
        (error: unknown) => this.loadFailed(node, error),
      )
    }
  }

  private loadFailed(node: TreeNode, error: unknown): void {
    const id = this.acc.idOf(node)
    this.loading.delete(id)
    const exp = this.expandedSet()
    exp.delete(id)
    this.commitExpanded(exp)
    this.emit('load-error', {
      key: id,
      error: error instanceof Error ? error.message : String(error),
    })
  }

  // ---------- 节点重命名（can-rename：双击 label / F2 进入内联编辑） ----------

  /** can-rename 总开关判定：全局开启 can-rename 且整树未禁用 */
  private renamingAllowed(): boolean {
    if (!this.hasAttr('can-rename')) return false
    return !this.isTreeDisabled()
  }

  /** can-rename 总开关 + 节点可重命名判定（节点级 disabled / renamable:false 排除） */
  private nodeRenamable(node: TreeNode): boolean {
    if (!this.renamingAllowed()) return false
    if (this.acc.disabledOf(node)) return false
    const raw = node as unknown as Record<string, unknown>
    return raw.renamable !== false
  }

  /**
   * 进入内联编辑。数据由宿主受控：组件只把用户输入记在草稿态，
   * 提交仅派发 oas-node-rename，不改数据模型（宿主不更新则保持旧值）。
   */
  private startRename(key: string): void {
    if (!this.renamingAllowed()) return
    const node = this.model.byId.get(key)
    if (!node || !this.nodeRenamable(node)) return
    if (this.rename) {
      if (this.rename.key === key) return
      this.commitRename(false) // 换行编辑前先提交旧行（与 blur 语义一致）
    }
    const label = this.acc.labelOf(node)
    this.rename = { key, oldLabel: label, value: label }
    this.renameFocusPending = true
    this.update()
  }

  /** 提交：空值/未变静默退出；变化后派发 oas-node-rename { key, label, oldLabel } */
  private commitRename(restoreFocus: boolean): void {
    const state = this.rename
    if (!state) return
    this.rename = null
    this.renameFocusPending = false
    const { key, oldLabel } = state
    const label = state.value
    // 非破坏默认：清空输入按未提交还原（不派发）
    const changed = label.trim() !== '' && label !== oldLabel
    if (changed) this.emit('node-rename', { key, label, oldLabel })
    if (restoreFocus) {
      // Enter 提交：整树重建恢复模板/自定义节点视觉（node-render 随行重发），焦点回行
      this.update()
      this.focusRowByKey(key)
    } else {
      // blur 提交：就地换回数据 label（不重建以免吞掉本次点击对目标行的选中）
      this.restoreRowDisplay(key)
    }
  }

  /** Esc 取消：还原显示、不派发事件；整树重建恢复模板视觉后焦点回行 */
  private cancelRename(): void {
    const state = this.rename
    if (!state) return
    this.rename = null
    this.renameFocusPending = false
    this.update()
    this.focusRowByKey(state.key)
  }

  /** 退出编辑：把该行 label 换回数据展示文本（就地替换，不做整树重建以免吞掉后续点击） */
  private restoreRowDisplay(key: string): void {
    const row = this.rowElByKey(key)
    if (!row) return
    const label = row.querySelector<HTMLElement>('.label')
    if (!label || !label.querySelector('.rename-input')) return
    const node = this.model.byId.get(key)
    if (!node) return
    label.classList.remove('renaming')
    label.textContent = ''
    this.fillNodeLabel(label, node)
  }

  /** 构造编辑输入框（Enter 提交 / Esc 取消 / blur 提交；键盘归 input，不干扰 roving） */
  private buildRenameInput(node: TreeNode): HTMLInputElement {
    const input = document.createElement('input')
    input.type = 'text'
    input.className = 'rename-input'
    input.setAttribute('part', 'rename-input')
    input.value = this.rename?.value ?? this.acc.labelOf(node)
    input.setAttribute('aria-label', this.acc.labelOf(node))
    input.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        // IME 组合态确认候选不提交重命名、不 preventDefault
        if (isImeKeyEvent(e)) return
        e.preventDefault()
        e.stopPropagation()
        if (this.rename) this.rename.value = input.value
        this.commitRename(true)
      } else if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        this.cancelRename()
      }
    })
    input.addEventListener('input', () => {
      if (this.rename) this.rename.value = input.value
    })
    // 输入框内点击不触发整行选中/双击判定
    input.addEventListener('click', (e: MouseEvent) => e.stopPropagation())
    input.addEventListener('blur', () => {
      // 重建导致输入框脱离文档的 blur 不算用户失焦：编辑态跨重建保持（草稿在 rename 态）
      if (input.isConnected) {
        if (this.rename) this.rename.value = input.value
        this.commitRename(false)
      }
    })
    return input
  }

  /** update 重建后把焦点送回编辑输入框（一次性；行不可见时放弃避免后续偷焦点） */
  private syncRenameFocus(): void {
    if (!this.rename || !this.renameFocusPending) return
    this.renameFocusPending = false
    for (const row of this.allRows()) {
      if (row.getAttribute('data-key') !== this.rename.key) continue
      const input = row.querySelector<HTMLInputElement>('.rename-input')
      if (input) {
        input.focus()
        input.select()
      }
      return
    }
  }

  /** 双击进编辑判定（capture 相位）：label 区同 key 500ms 内两击 = 双击 */
  private onRenameClickCapture = (e: Event): void => {
    if (!this.hasAttr('can-rename') || this.isTreeDisabled() || this.rename) return
    // 宿主级监听下 e.target 会被 shadow 边界重定向成宿主自身；行内元素走 composedPath 定位
    let label: Element | null = null
    let row: Element | null = null
    for (const node of e.composedPath()) {
      if (!(node instanceof Element)) continue
      if (!row && node.getAttribute('part') === 'row') row = node
      if (!label && node.classList.contains('label')) label = node
      if (row && label) break
    }
    if (!label || label.querySelector('.rename-input')) return
    const key = row?.getAttribute('data-key')
    if (!key) return
    const node = this.model.byId.get(key)
    if (!node || !this.nodeRenamable(node)) {
      this.lastLabelClick = null
      return
    }
    const now = Date.now()
    const prev = this.lastLabelClick
    this.lastLabelClick = { key, time: now }
    if (!prev || prev.key !== key || now - prev.time >= 500) return
    // 双击命中：进入编辑并抑制本击的行选中
    this.lastLabelClick = null
    this.suppressRowSelect = true
    this.startRename(key)
  }

  // ---------- motion 展开/收起过渡（高度过渡动画；虚拟模式入场降级 fade、收起即时） ----------

  /** motion 生效判定：属性开启且用户未声明减少动效 */
  private motionEnabled(): boolean {
    if (!this.hasAttr('motion')) return false
    try {
      if (
        typeof globalThis.matchMedia === 'function' &&
        globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches
      ) {
        return false
      }
    } catch {
      /* 无 matchMedia 环境视为不减少动效 */
    }
    return true
  }

  /** 读取过渡时长（--oas-transition-base，可被主题覆盖；解析 '180ms' / '0.18s'，兜底 180ms） */
  private motionMs(): number {
    try {
      const raw = getComputedStyle(this).getPropertyValue('--oas-transition-base').trim()
      const m = /^([\d.]+)\s*(ms|s)$/i.exec(raw)
      if (m) return m[2]!.toLowerCase() === 's' ? Number(m[1]) * 1000 : Number(m[1])
    } catch {
      /* happy-dom 等环境不解析 var */
    }
    return 180
  }

  /** 该节点当前可见的后代 key（DFS 行内按 parentIndex 上溯判定） */
  private subtreeVisibleKeys(id: string): string[] {
    const out: string[] = []
    for (const row of this.visible) {
      const rid = this.acc.idOf(row.node)
      if (rid === id) continue
      let cur = this.parentIndex.get(rid)
      while (cur !== undefined) {
        if (cur === id) {
          out.push(rid)
          break
        }
        cur = this.parentIndex.get(cur)
      }
    }
    return out
  }

  /** 展开落库后播放入场过渡：常规模式行高 0→自然（max-height 过渡），虚拟模式 fade 降级 */
  private animateRowsIn(keys: string[]): void {
    if (!this.motionEnabled()) return
    const virtual = this.virtualEnabled()
    for (const key of keys) {
      const row = this.rowElByKey(key)
      if (!row) continue
      if (virtual) {
        row.classList.add('oas-row-fade')
        continue
      }
      const height = row.getBoundingClientRect().height
      if (!(height > 0)) {
        // 0 高（未布局/测试环境）降级 fade 钩子
        row.classList.add('oas-row-enter')
        continue
      }
      row.classList.add('oas-row-enter')
      row.style.overflow = 'hidden'
      row.style.maxHeight = '0px'
      row.style.opacity = '0'
      void row.offsetHeight // 强制 reflow 固化起点
      const ms = this.motionMs()
      row.style.transition = `max-height ${ms}ms var(--oas-ease-out), opacity ${ms}ms var(--oas-ease-out)`
      row.style.maxHeight = `${height}px`
      row.style.opacity = '1'
      // 过渡结束后清掉行内样式与钩子类（重建会自然清掉，这里兜底防残留）
      const clean = (): void => {
        row.classList.remove('oas-row-enter')
        row.style.maxHeight = ''
        row.style.opacity = ''
        row.style.transition = ''
        row.style.overflow = ''
      }
      row.addEventListener('transitionend', clean, { once: true })
      window.setTimeout(clean, ms + 80)
    }
  }

  /** 收起离场：子行高度 → 0（max-height 过渡），结束后真正落库收起 */
  private animateRowsOut(rows: HTMLElement[], done: () => void): void {
    const virtual = this.virtualEnabled()
    if (virtual || rows.length === 0) {
      done()
      return
    }
    let hasMotion = false
    for (const row of rows) {
      row.classList.add('oas-row-leave')
      const height = row.getBoundingClientRect().height
      if (!(height > 0)) continue
      hasMotion = true
      row.style.overflow = 'hidden'
      row.style.maxHeight = `${height}px`
      row.style.opacity = '1'
    }
    const ms = this.motionMs()
    if (hasMotion) {
      void rows[0]!.offsetHeight // 固化起始 max-height（auto → 定值需先落一次）
      for (const row of rows) {
        if (!row.style.maxHeight) continue
        row.style.transition = `max-height ${ms}ms var(--oas-ease-in-out), opacity ${ms}ms var(--oas-ease-out)`
        row.style.maxHeight = '0px'
        row.style.opacity = '0'
      }
    }
    // 0 高（未布局/测试环境）也走异步落库，保证「先离场再收起」的两阶段时序一致
    this.motionCollapseTimer = window.setTimeout(() => {
      this.motionCollapseTimer = 0
      // 动画期间组件被移除：放弃落库、复位动画态（重连后仍按 expanded 原状渲染）
      if (!this.isConnected) {
        this.motionCollapsing = false
        return
      }
      done()
    }, ms + 40)
  }

  /** 行收起入口：motion 下先播离场再落库，非 motion 直接收起 */
  private collapseWithMotion(exp: Set<string>, node: TreeNode): void {
    const id = this.acc.idOf(node)
    if (!this.motionEnabled() || this.motionCollapsing) {
      this.collapseNode(exp, id)
      return
    }
    const rows = this.subtreeVisibleKeys(id)
      .map((key) => this.rowElByKey(key))
      .filter((r): r is HTMLElement => r !== null)
    if (rows.length === 0) {
      this.collapseNode(exp, id)
      return
    }
    this.motionCollapsing = true
    this.animateRowsOut(rows, () => {
      this.motionCollapsing = false
      this.collapseNode(this.expandedSet(), id)
    })
  }

  // ---------- 命令式方法（展开控制 + 滚动；数据仍归宿主受控） ----------

  /** 全部展开：展开所有已有 children 的节点（懒加载未加载节点不触发加载） */
  expandAll(): void {
    const exp = this.expandedSet()
    for (const row of this.model.rows) {
      const node = row.node
      if (this.acc.childrenOf(node)?.length && !this.loading.has(this.acc.idOf(node))) {
        exp.add(this.acc.idOf(node))
      }
    }
    this.commitExpanded(exp)
  }

  /** 全部收起 */
  collapseAll(): void {
    this.commitExpanded(new Set())
  }

  /** 展开指定 key 集合 */
  expand(keys: string[]): void {
    const exp = this.expandedSet()
    for (const key of keys) exp.add(key)
    if (this.hasAttr('auto-expand-parent')) {
      this.commitExpanded(this.addAncestors(exp))
    } else {
      this.commitExpanded(exp)
    }
  }

  /** 收起指定 key 集合（连同子树） */
  collapse(keys: string[]): void {
    const exp = this.expandedSet()
    for (const key of keys) this.collapseNode(exp, key)
    this.commitExpanded(exp)
  }

  /**
   * 滚动到节点。默认展开其祖先链后定位；options.expand=false 时不改展开状态（需节点本身可见）。
   * 虚拟模式滚 vlist 视口；非虚拟用 scrollIntoView（nearest 不滚动已可见祖先）。
   * 注：与 HTMLElement.scrollTo 同名的签名必须兼容基类重载，数值/ScrollToOptions 调用回退原生行为。
   */
  override scrollTo(target?: string | number | ScrollToOptions, optionsOrY?: number | { expand?: boolean }): void {
    if (target === undefined) {
      super.scrollTo()
      return
    }
    if (typeof target === 'number') {
      super.scrollTo(target, typeof optionsOrY === 'number' ? optionsOrY : 0)
      return
    }
    if (typeof target === 'object') {
      super.scrollTo(target)
      return
    }
    const key = target
    const options = optionsOrY as { expand?: boolean } | undefined
    const node = this.model.byId.get(key)
    if (!node) return
    const needExpand = options?.expand !== false
    if (needExpand) {
      const exp = this.expandedSet()
      exp.add(key)
      this.commitExpanded(this.addAncestors(exp))
    }
    // expanded 写回触发 update（同步重建）后再定位
    queueMicrotask(() => {
      const vis = this.visibleRows()
      const idx = vis.findIndex((r) => this.acc.idOf(r.node) === key)
      if (idx < 0) return
      const virtual = this.virtualEnabled()
      if (virtual && this.vlist) {
        // 最小滚动定位（align auto：已可见不动），不直查 vlist 内部 DOM
        this.vlist.scrollToIndex(idx, { align: 'auto' })
        return
      }
      const row = this.rowElByKey(key)
      row?.scrollIntoView({ block: 'nearest' })
    })
  }

  override focus(options?: FocusOptions): void {
    const key = this.rovingKey ?? this.visibleKeys()[0]
    if (key) {
      this.rovingKey = key
      this.focusRowByKey(key, options)
    } else {
      this.shadow.querySelector<HTMLElement>('.tree')?.focus(options)
    }
  }

  // ---------- 键盘 roving（APG tree：↑↓ 移动、→ 展开/进首子、← 收起/回父、Home/End、Space 勾选、Enter 激活、F2 重命名） ----------

  private visibleKeys(): string[] {
    return this.visible.map((r) => this.acc.idOf(r.node))
  }

  private onTreeFocusIn = (e: FocusEvent): void => {
    const row = this.rowFromEvent(e)
    if (row) {
      this.focusInside = true
      this.rovingKey = row.getAttribute('data-key')
      this.applyRovingTabIndex()
    }
  }

  private onTreeFocusOut = (): void => {
    // 焦点可能在本轮 update 重建后短暂悬空，统一到下一帧判定
    queueMicrotask(() => {
      // 组件已断连（宿主整树移除）：焦点判定无意义，且部分环境（happy-dom）下
      // 断连后读 shadow.activeElement 会抛——直接置 false 收场
      if (!this.isConnected) {
        this.focusInside = false
        return
      }
      this.focusInside = this.containsActiveRow()
    })
  }

  private containsActiveRow(): boolean {
    const active = this.shadow.activeElement ?? document.activeElement
    if (!active) return false
    return active instanceof Element && !!active.closest('[part="row"]')
  }

  /** 当前 DOM 焦点（穿嵌套 shadow 走到最内层实焦点；vlist 内行焦点不宿主重定向），无焦点回落 body */
  private deepActiveElement(): Element | null {
    // happy-dom 无焦点节点时读 shadow.activeElement 会抛，与 vlist.shadowActiveElement 同口径兜底
    let active: Element | null
    try {
      active = this.shadow.activeElement ?? document.activeElement
    } catch {
      return null
    }
    while (active instanceof HTMLElement && active.shadowRoot?.activeElement) {
      active = active.shadowRoot.activeElement
    }
    return active
  }

  /**
   * oas-scroll（滚动 rAF 窗口重建）后补回 roving 行的 DOM 焦点。
   *
   * vlist 的 renderWindow 重建会移除窗口内旧行——若被移除的行正持有焦点，焦点掉 body，
   * 键盘导航静默断链（快机上重建排在下一次按键之后被 renderSig 跳过，慢机上先到，故只在
   * 慢机暴露）。补回条件：焦点在树内（focusOut 微任务尚未判定掉，掉焦正是本轮重建所致）
   * 且 roving 行仍在重建后的窗口内（滚出窗口的内容无从落焦，不强拉）。
   * 重命名编辑中走 syncRenameFocus 归还行内输入框（编辑态优先于行焦点）。
   */
  private restoreRovingFocus(): void {
    if (!this.focusInside || this.rovingKey === null) return
    const active = this.deepActiveElement()
    if (active instanceof Element && active.isConnected && active.closest('[part="row"]')) return
    if (this.rename && this.rename.key === this.rovingKey) {
      this.renameFocusPending = true
      this.syncRenameFocus()
      return
    }
    this.rowElByKey(this.rovingKey)?.focus({ preventScroll: true })
  }

  private rowFromEvent(e: Event): HTMLElement | null {
    const path = e.composedPath()
    for (const node of path) {
      if (node instanceof Element && node.getAttribute?.('part') === 'row') return node as HTMLElement
    }
    return null
  }

  private onTreeKeydown = (e: KeyboardEvent): void => {
    if (this.isTreeDisabled()) return
    const target = e.target
    if (!(target instanceof Element)) return
    // 原生控件自理（checkbox/toggle 已在行内但 tabindex=-1，双保险防双触发）
    if (target.closest('button, input, a')) return
    // 事件源即行：直接采纳为 roving 目标（不依赖 focusin 时序）
    const row = this.rowFromEvent(e)
    if (row?.getAttribute('data-key')) {
      this.rovingKey = row.getAttribute('data-key')
    }
    const keys = this.visibleKeys()
    if (keys.length === 0) return
    const key = e.key
    const idx = keys.indexOf(this.rovingKey ?? '')
    const cur = idx >= 0 ? idx : 0

    if (key === 'ArrowDown' || key === 'ArrowUp') {
      e.preventDefault()
      const dir = key === 'ArrowDown' ? 1 : -1
      if (this.hasAttr('multiple') && e.shiftKey) {
        this.extendSelectionByKeyboard(cur, dir, keys, e.ctrlKey || e.metaKey)
      } else {
        this.navTo(cur, dir, keys)
      }
      this.requestWindowForEdge(dir === 1)
    } else if (key === (isRtl(this) ? 'ArrowLeft' : 'ArrowRight')) {
      // 展开/深入键：RTL 镜像（展开箭头视觉朝向随书写方向翻转）
      e.preventDefault()
      const id = keys[cur]!
      const node = this.model.byId.get(id)
      if (!node) return
      if (this.isExpandableNode(node) && !this.expandedSet().has(id)) {
        this.toggleExpansion(node)
      } else {
        this.navTo(cur, 1, keys)
      }
    } else if (key === (isRtl(this) ? 'ArrowRight' : 'ArrowLeft')) {
      // 收起/回父键：RTL 镜像
      e.preventDefault()
      const id = keys[cur]!
      const node = this.model.byId.get(id)
      if (!node) return
      if (this.expandedSet().has(id)) {
        this.toggleExpansion(node)
      } else {
        const parentId = this.parentIndex.get(id)
        if (parentId !== undefined) this.focusRowByKey(parentId)
      }
    } else if (key === 'Home') {
      e.preventDefault()
      this.navTo(-1, 1, keys)
      this.requestWindowForEdge(false)
    } else if (key === 'End') {
      e.preventDefault()
      this.navTo(keys.length, -1, keys)
      this.requestWindowForEdge(true)
    } else if (key === ' ') {
      e.preventDefault()
      const id = keys[cur]!
      const node = this.model.byId.get(id)
      if (!node) return
      if (this.hasAttr('checkable') && this.nodeCheckable(node)) {
        this.toggleCheckByKey(id)
      } else {
        this.handleRowClick(node)
      }
    } else if (key === 'Enter') {
      e.preventDefault()
      const id = keys[cur]!
      const node = this.model.byId.get(id)
      if (node) this.handleRowClick(node)
    } else if (key === 'F2') {
      // 行内重命名（与双击 label 同入口；can-rename 关闭/节点不可重命名时 no-op）
      e.preventDefault()
      const id = keys[cur]!
      if (id) this.startRename(id)
    }
  }

  /** 方向导航：从当前行的下一行起跳过不可聚焦行（disabled），到达可见边界后停止 */
  private navTo(from: number, dir: 1 | -1, keys: string[]): void {
    const len = keys.length
    let i = from + dir
    while (i >= 0 && i < len) {
      const node = this.model.byId.get(keys[i]!)
      if (node && !this.nodeDisabled(node)) break
      i += dir
    }
    if (i < 0 || i >= len) return
    this.focusRowByKey(keys[i]!)
  }

  /**
   * windowed：键盘导航落在切片边缘行（末行 ↓/End、首行 ↑/Home）时请求相邻根区间
   * （need 覆盖目标根 ± WINDOW_MARGIN，reason=scroll，对齐 gantt/table 口径）——
   * 越出已装载切片不得静默无响应。目标越全量边界、need 已被装载或在途请求覆盖、
   * 同 need 去重时零行为。非虚拟 windowed 同样生效（键盘是显式进入未装载区的通道，
   * need 定界 + 去重，无「请求 margin → 更大 margin」发散）。
   */
  private requestWindowForEdge(forward: boolean): void {
    const mode = this.winMode
    if (!mode.windowed) return
    if (this.rovingKey === null) return
    const keys = this.visibleKeys()
    if (keys.length === 0) return
    const atEdge = forward ? keys[keys.length - 1] === this.rovingKey : keys[0] === this.rovingKey
    if (!atEdge) return
    const target = forward ? mode.loaded.end : mode.windowStart - 1
    if (target < 0 || target >= mode.total) return
    const need = expandWindow(target, target + 1, mode.total, WINDOW_MARGIN)
    if (windowCovered(need, mode.loaded)) return
    // 已有在途请求覆盖目标 → 不重派（宿主回填后即可达，非静默）
    const pending = this.winReq
    if (pending !== null && pending.start <= need.start && need.end <= pending.end) return
    if (sameWindow(need, this.winReq)) return
    // 先记后派：监听器同步回填时去重状态已就位
    this.winReq = { start: need.start, end: need.end }
    this.emit('window-request', { start: need.start, end: need.end, reason: 'scroll' })
  }

  private applyRovingTabIndex(): void {
    const key = this.rovingKey
    for (const row of this.allRows()) {
      row.tabIndex = row.getAttribute('data-key') === key ? 0 : -1
    }
  }

  /** 重渲染后同步 roving：确保 rovingKey 在可见集内、tabindex 只落在它身上，焦点仍在树内则补回 */
  private syncRoving(): void {
    const keys = this.visibleKeys()
    if (keys.length === 0) {
      this.rovingKey = null
      return
    }
    if (!this.rovingKey || !keys.includes(this.rovingKey)) {
      this.rovingKey =
        keys.find((k) => {
          const node = this.model.byId.get(k)
          return node && !this.nodeDisabled(node)
        }) ??
        keys[0] ??
        null
    }
    this.applyRovingTabIndex()
    if (this.focusInside && this.rovingKey) {
      this.rowElByKey(this.rovingKey)?.focus()
    }
  }

  private focusRowByKey(key: string, options?: FocusOptions): void {
    this.rovingKey = key
    this.focusInside = true
    this.applyRovingTabIndex()
    const row = this.rowElByKey(key)
    if (row) {
      row.focus(options)
      return
    }
    // 虚拟模式目标行未渲染（越出窗口）→ 最小滚动进视口后聚焦。定高模型下 scrollToIndex
    // 同步重建窗口（目标行此刻已在 DOM），立即聚焦并补落 roving tabindex——不再等下一帧，
    // 避免「等帧期间焦点悬空 / 被后续窗口重建清掉」。动态行高等延迟渲染路径留 rAF 兜底。
    const keys = this.visibleKeys()
    const idx = keys.indexOf(key)
    if (idx < 0 || !this.vlist || this.vlist.hidden) return
    this.vlist.scrollToIndex(idx, { align: 'auto' })
    const rendered = this.rowElByKey(key)
    if (rendered) {
      // 新渲染的行由 renderRow 统一给 tabindex=-1，roving 需在渲染后重落一次
      this.applyRovingTabIndex()
      rendered.focus(options)
      return
    }
    requestAnimationFrame(() => {
      this.applyRovingTabIndex()
      this.rowElByKey(key)?.focus(options)
    })
  }

  // ---------- 行查询 ----------

  private allRows(): HTMLElement[] {
    const out: HTMLElement[] = [...this.shadow.querySelectorAll<HTMLElement>('[part="row"]')]
    const root = this.vlist?.shadowRoot
    if (root) out.push(...root.querySelectorAll<HTMLElement>('[part="row"]'))
    return out
  }

  private rowElByKey(key: string): HTMLElement | null {
    // 遍历行集而非 data-key 属性选择器：key 可能含特殊字符，且 CSS.escape 非全环境可用
    for (const row of this.allRows()) {
      if (row.getAttribute('data-key') === key) return row
    }
    return null
  }

  // ---------- 空态 ----------

  private fillEmpty(container: HTMLElement): void {
    const tpl = this.querySelector('template[slot="empty"]')
    if (tpl instanceof HTMLTemplateElement) {
      container.innerHTML = ''
      container.appendChild(cloneSlotContent(tpl))
      return
    }
    const custom = this.getAttr('empty', '')
    container.textContent = custom || (this.filtering() ? this.t('select.noMatch') : this.t('treeSelect.empty'))
  }

  // ---------- 部件填充（template 骨架克隆） ----------

  private fillToggle(toggle: HTMLButtonElement): void {
    const tpl = this.querySelector('template[slot="toggle"]')
    if (tpl instanceof HTMLTemplateElement) {
      toggle.appendChild(cloneSlotContent(tpl))
    } else {
      toggle.textContent = '›'
    }
  }

  private fillToggleLoading(spinner: HTMLElement): void {
    const tpl = this.querySelector('template[slot="toggle-loading"]')
    if (tpl instanceof HTMLTemplateElement) {
      spinner.appendChild(cloneSlotContent(tpl))
    }
  }

  /** label 渲染：template 克隆优先；默认文本在 filter-highlight 下把命中片段包 <mark> */
  private fillNodeLabel(labelEl: HTMLElement, node: TreeNode): void {
    const tpl = this.querySelector('template[slot="node"]')
    if (tpl instanceof HTMLTemplateElement) {
      labelEl.appendChild(cloneSlotContent(tpl))
      const binder = labelEl.querySelector('[data-node-label]')
      if (binder) binder.textContent = this.acc.labelOf(node)
      return
    }
    const text = this.acc.labelOf(node)
    if (this.filtering() && this.hasAttr('filter-highlight')) {
      this.fillHighlighted(labelEl, text, this.getAttr('filter', '').trim())
    } else {
      labelEl.textContent = text
    }
  }

  /** 把 label 中关键词命中片段包进 <mark>（大小写不敏感、全部命中） */
  private fillHighlighted(el: HTMLElement, text: string, term: string): void {
    const lower = text.toLowerCase()
    const needle = term.toLowerCase()
    if (!needle) {
      el.textContent = text
      return
    }
    let cursor = 0
    let index = lower.indexOf(needle, cursor)
    while (index >= 0) {
      if (index > cursor) el.appendChild(document.createTextNode(text.slice(cursor, index)))
      const mark = document.createElement('mark')
      mark.textContent = text.slice(index, index + needle.length)
      el.appendChild(mark)
      cursor = index + needle.length
      index = lower.indexOf(needle, cursor)
    }
    if (cursor < text.length) el.appendChild(document.createTextNode(text.slice(cursor)))
  }

  private appendNodeIcon(row: HTMLElement, node: TreeNode, expanded: Set<string>): void {
    const icon = document.createElement('span')
    icon.className = 'node-icon'
    icon.setAttribute('part', 'node-icon')
    icon.setAttribute('aria-hidden', 'true')
    const kind = this.isExpandableNode(node) ? (expanded.has(this.acc.idOf(node)) ? 'folder-open' : 'folder') : 'file'
    icon.setAttribute('data-kind', kind)
    icon.innerHTML = kind === 'file' ? FILE_ICON_SVG : kind === 'folder' ? FOLDER_ICON_SVG : FOLDER_OPEN_ICON_SVG
    row.appendChild(icon)
  }

  // ---------- 拖拽（HTML5 DnD + allowDrop/allowDrag 守卫） ----------

  private bindDrag(row: HTMLElement, node: TreeNode): void {
    if (this.nodeDisabled(node)) return
    const id = this.acc.idOf(node)
    const sourceAllowed = typeof this.allowDrag !== 'function' || this.allowDrag(node) !== false
    row.draggable = sourceAllowed
    if (sourceAllowed) {
      row.addEventListener('dragstart', ((e: DragEvent) => {
        this.dragKey = id
        row.classList.add('dragging')
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'move'
          e.dataTransfer.setData('text/plain', id)
        }
        this.emit('node-dragstart', { dragKey: id })
      }) as EventListener)
    }
    row.addEventListener('dragend', (() => {
      // drop 先于 dragend（HTML5 顺序）：drop 已清 dragKey——用 lastDropKey 放行「拖放完成后的 dragend」
      if (this.dragKey !== id && this.lastDropKey !== id) return
      this.dragKey = null
      this.lastDropKey = null
      row.classList.remove('dragging')
      this.clearDropMarkers()
      this.emit('node-dragend', { dragKey: id })
    }) as EventListener)
    row.addEventListener('dragover', ((e: DragEvent) => {
      if (!this.dragKey || this.dragKey === id || this.nodeDisabled(node)) return
      const pos = this.dropPosition(row, e, node)
      if (!this.guardDrop({ dragKey: this.dragKey, dropKey: id, position: pos })) {
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'none'
        this.clearDropMarkers()
        return
      }
      e.preventDefault()
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
      this.clearDropMarkers()
      row.classList.add(pos === 'before' ? 'drop-before' : pos === 'after' ? 'drop-after' : 'drop-inner')
      this.emit('node-dragover', { dragKey: this.dragKey, dropKey: id, position: pos })
    }) as EventListener)
    row.addEventListener('dragleave', ((e: DragEvent) => {
      row.classList.remove('drop-before', 'drop-after', 'drop-inner')
      if (this.dragKey) {
        this.emit('node-dragleave', { dragKey: this.dragKey, dropKey: id, position: this.dropPosition(row, e, node) })
      }
    }) as EventListener)
    row.addEventListener('drop', ((e: DragEvent) => {
      e.preventDefault()
      e.stopPropagation()
      this.clearDropMarkers()
      const dragKey = this.dragKey
      if (!dragKey || dragKey === id || this.nodeDisabled(node)) return
      const position = this.dropPosition(row, e, node)
      if (this.guardDrop({ dragKey, dropKey: id, position })) {
        this.emit('node-drop', { dragKey, dropKey: id, position })
      }
      this.lastDropKey = dragKey
      this.dragKey = null
    }) as EventListener)
  }

  /** 判断 key 是否为 ancestorKey 的后代（沿 parentIndex 父链上溯，带步数上限防御异常含环数据死循环） */
  private isDescendantOf(ancestorKey: string, key: string): boolean {
    let cur = this.parentIndex.get(key)
    let guard = 0
    const maxSteps = this.parentIndex.size + 1
    while (cur !== undefined && guard <= maxSteps) {
      if (cur === ancestorKey) return true
      cur = this.parentIndex.get(cur)
      guard++
    }
    return false
  }

  private guardDrop(payload: { dragKey: string; dropKey: string; position: 'before' | 'after' | 'inner' }): boolean {
    // 内置硬守卫：禁止拖到自身或后代节点（树结构不允许成环，宿主 allowDrop 只能进一步收紧；根落点 '' 放行）
    if (
      payload.dropKey !== '' &&
      (payload.dragKey === payload.dropKey || this.isDescendantOf(payload.dragKey, payload.dropKey))
    ) {
      return false
    }
    if (typeof this.allowDrop !== 'function') return true
    return this.allowDrop(payload) !== false
  }

  private dropPosition(row: HTMLElement, e: DragEvent, node: TreeNode): 'before' | 'after' | 'inner' {
    const rect = row.getBoundingClientRect()
    const ratio = rect.height ? (e.clientY - rect.top) / rect.height : 0.5
    if (ratio < 0.25) return 'before'
    if (ratio > 0.75) return 'after'
    if (this.isExpandableNode(node)) return 'inner'
    return ratio < 0.5 ? 'before' : 'after'
  }

  private clearDropMarkers(): void {
    this.shadow.querySelector<HTMLElement>('.tree')?.classList.remove('drop-inner')
    for (const el of this.allRows()) {
      el.classList.remove('drop-before', 'drop-after', 'drop-inner')
    }
  }
}
