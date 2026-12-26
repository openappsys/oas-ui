import { isImeKeyEvent } from '@oas-ui/core/ime'
import { OASFormElement } from '@oas-ui/core/form-element'
// 注册 oas-virtual-list（OASVirtualList 仅作类型用，需裸 import 保住注册副作用）
import '../../data/virtual-list/index.js'
import type { OASVirtualList } from '../../data/virtual-list/index.js'
// 注册 oas-bottom-sheet（移动端底部抽屉承载件，需裸 import 保住注册副作用）
import '../../feedback/bottom-sheet/index.js'
import type { OASBottomSheet } from '../../feedback/bottom-sheet/index.js'
import { watchMobileSheetMode } from '../../shared/mobile-sheet.js'
import { addOutsideDismiss, removeOutsideDismiss } from '../../shared/outside-dismiss.js'
import { mountOverlayPortal, type OverlayPortalSession } from '../../shared/overlay-portal.js'
import { computePosition, getViewportRect } from '../../overlay/floating/index.js'
import { resolveDirection, isRtl } from '../../shared/direction.js'
import { TOUCH_TARGET_CSS } from '../../shared/touch-target.js'
import { normalizeSize, THREE_SIZES } from '../../shared/size.js'
import { isVirtualListCarrying } from '../../shared/virtual-list.js'
// 共享树内核：flatten/字段归一 + 勾选级联 + 懒加载状态机 + 模板克隆（与 oas-tree 同一实现）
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
  labelPath,
  cloneSlotContent,
} from '../../data/tree/shared/index.js'
import type { ResolvedFields, TreeAccessors, TreeModel, CheckContext } from '../../data/tree/shared/index.js'

export interface TreeOption {
  label: string
  value: string
  children?: TreeOption[]
  disabled?: boolean
  /** 懒加载：显式叶子（无可加载子节点，不显示展开箭头） */
  isLeaf?: boolean
  /** 懒加载：已加载完成标记（children 已就绪或确认无子节点） */
  loaded?: boolean
}

/** 勾选策略：all=父级+子级全进值；parent=只保留父级（子级全选时以父级为代表）；child=只保留叶子 */
type CheckStrategy = 'all' | 'parent' | 'child'

/**
 * 数字 id 归一（options/value 两通道同一口径）：有限数字 String() 转字符串值，
 * 与 parseValuePairs 的 value 通道承诺一致（树数据 id 常为后端数字主键）；
 * 字符串原样返回，其余（undefined/null/对象等）回落空串（调用方按无效值丢弃/不匹配）。
 */
function normalizeIdValue(v: unknown): string {
  if (typeof v === 'string') return v
  if (typeof v === 'number' && Number.isFinite(v)) return String(v)
  return ''
}

const VALID_SIZES = THREE_SIZES
const VALID_STATUSES = ['error', 'warning', 'success'] as const

/** property 通道归一后的值对：label 仅在 label-in-value 对象形态下携带（树外值回显用） */
interface ValuePair {
  value: string
  label?: string
}

/**
 * value property 归一（框架把静态 JSON attribute 写成 property 的 SPA 场景）：
 * - 字符串先按 JSON 解析（`'["js"]'` → 数组、`'{"value":"js","label":"JS"}'` → 对象）；
 *   解析失败按纯字符串单值处理（不抛），空串 → 空数组；
 * - 数组按项提升（字符串 / 数字 / `{ value, label }` 对象），保留 label——直接 `[String(v)]`
 *   会把整串 JSON 当单值并双重编码，只提升 value 又会丢树外对象的 label；
 * - 数字 ID 兜底：树数据 id 常为数字（组件值通道统一为字符串），数字项与对象数字 value
 *   经 String() 归一后才能与树内节点值匹配选中态。
 */
function parseValuePairs(v: unknown): ValuePair[] {
  const lift = (x: unknown): ValuePair | null => {
    if (typeof x === 'string') return { value: x }
    if (typeof x === 'number' && Number.isFinite(x)) return { value: String(x) }
    if (x && typeof x === 'object') {
      const rec = x as Record<string, unknown>
      if (typeof rec.value === 'string') {
        return { value: rec.value, label: typeof rec.label === 'string' ? rec.label : undefined }
      }
      if (typeof rec.value === 'number' && Number.isFinite(rec.value)) {
        return { value: String(rec.value), label: typeof rec.label === 'string' ? rec.label : undefined }
      }
    }
    return null
  }
  let raw: unknown = v
  if (typeof raw === 'string') {
    const s = raw.trim()
    if (s === '') return []
    if (s.startsWith('[') || s.startsWith('{')) {
      try {
        raw = JSON.parse(s)
      } catch {
        /* 非法 JSON：按单值处理（不抛） */
      }
    }
  }
  if (raw == null || raw === '') return []
  if (Array.isArray(raw)) return raw.map(lift).filter((x): x is ValuePair => x !== null)
  const single = lift(raw)
  return single === null ? [] : [single]
}

/**
 * 节点行样式（非虚拟渲染在 tree-select 自身 shadow；虚拟模式需注入 vlist shadow，两处共用）。
 * 颜色/间距一律走 CSS 变量 token（light+dark 由主题切换自动适配）。
 */
const NODE_STYLE = `
.node {
  display: flex;
  align-items: center;
  gap: var(--oas-space-1);
  padding: var(--oas-space-1) var(--oas-space-2);
  border-radius: var(--oas-radius-sm);
  cursor: pointer;
  font-size: var(--oas-font-size-md);
  color: var(--oas-color-text-primary);
}
.node:hover {
  background: var(--oas-color-bg-hover);
}
.node.active {
  background: color-mix(in srgb, var(--oas-color-primary) 12%, transparent);
}
.node[aria-disabled='true'] {
  cursor: not-allowed;
  opacity: 0.5;
}
.indent {
  width: 18px;
  flex: none;
  align-self: stretch;
}
.tree-lines .indent {
  border-inline-start: 1px solid var(--oas-color-border);
}
.toggle {
  appearance: none;
  border: none;
  background: transparent;
  padding: 0;
  width: 16px;
  height: 16px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  color: var(--oas-color-text-secondary);
  font-size: var(--oas-font-size-xs);
  transition: transform var(--oas-transition-fast) var(--oas-ease-out);
  flex: none;
  position: relative;
  /* 装饰字形方向确定性：› 是 Bidi Mirroring 字符（RTL 下 UA 自动镜像为 ‹），不隔离则
     CSS scaleX(-1) 双重翻转回朝右；隔离后字形恒为 ›，朝向全权交给下方 transform 规则 */
  direction: ltr;
  unicode-bidi: isolate;
}
/* WCAG 2.5.8 目标尺寸（Minimum）：节点展开钮 16×16 → 命中区全指针 ≥24×24（::before 透明热区，
   相邻节点缩进非目标，无命中歧义） */
.toggle::before {
  content: '';
  position: absolute;
  inset: 50% auto auto 50%;
  width: 24px;
  height: 24px;
  transform: translate(-50%, -50%);
}
.toggle.open {
  transform: rotate(90deg);
}
/* RTL 层级前进方向朝左：折叠态朝左（镜像 › 朝向）；展开态镜像 + 旋转组合保持朝下（oas-tree 同款）。
   NODE_STYLE 双路注入面板 shadow 与 vlist shadow——两处宿主都不是组件元素，:host([data-rtl])
   不命中：节点渲染时按组件实例 isRtl 打元素级 data-rtl 标记，后代选择器两处 shadow 内均生效 */
.toggle[data-rtl] {
  transform: scaleX(-1);
}
.toggle[data-rtl].open {
  transform: scaleX(-1) rotate(90deg);
}
.toggle.leaf {
  visibility: hidden;
}
.toggle-spinner {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  flex: none;
}
.toggle-spinner::before {
  content: '';
  width: 12px;
  height: 12px;
  border: 2px solid var(--oas-color-border);
  border-top-color: var(--oas-color-primary);
  border-radius: 50%;
  animation: oas-tree-select-spin 0.8s linear infinite;
}
@keyframes oas-tree-select-spin {
  to {
    transform: rotate(360deg);
  }
}
.check {
  width: 16px;
  height: 16px;
  border: 1px solid var(--oas-color-border);
  border-radius: 3px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  color: var(--oas-color-text-on-primary);
  font-size: var(--oas-font-size-xs);
}
.check.checked {
  background: var(--oas-color-primary);
  border-color: var(--oas-color-primary);
}
.check.half {
  background: var(--oas-color-primary);
  border-color: var(--oas-color-primary);
  opacity: 0.6;
}
.label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* 降低动态：懒加载节点转圈停用，静态圆环仍表达加载中
   （本样式为节点树共享，普通与虚拟行两处注入都带上此降级） */
@media (prefers-reduced-motion: reduce) {
  .toggle-spinner::before {
    animation: none;
  }
}
`

const STYLE = `
:host {
  display: inline-block;
  font-family: inherit;
  width: 240px;
}
:host([hidden]) {
  display: none;
}
.wrapper {
  position: relative;
}
.trigger {
  appearance: none;
  box-sizing: border-box;
  width: 100%;
  min-height: var(--oas-control-height-md);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--oas-space-2);
  padding: 0 var(--oas-space-3);
  border: 1px solid var(--oas-color-border);
  border-radius: var(--oas-radius-md);
  background: var(--oas-color-bg);
  color: var(--oas-color-text-primary);
  font-size: var(--oas-font-size-md);
  font-family: inherit;
  cursor: pointer;
  transition: border-color var(--oas-transition-fast) var(--oas-ease-out),
    box-shadow var(--oas-transition-fast) var(--oas-ease-out);
}
.trigger:hover {
  border-color: var(--oas-color-primary);
}
.trigger:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
.trigger[aria-expanded='true'] {
  border-color: var(--oas-color-primary);
}
:host([aria-invalid='true']) .trigger {
  border-color: var(--oas-color-danger);
}
:host([aria-invalid='true']) .trigger[aria-expanded='true'] {
  border-color: var(--oas-color-danger);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--oas-color-danger) 30%, transparent);
}
:host([aria-invalid='true']) .trigger:focus-visible {
  border-color: var(--oas-color-danger);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--oas-color-danger) 30%, transparent);
}
:host([data-status='error']) .trigger {
  border-color: var(--oas-color-danger);
}
:host([data-status='warning']) .trigger {
  border-color: var(--oas-color-warning);
}
:host([data-status='success']) .trigger {
  border-color: var(--oas-color-success);
}
.trigger[disabled] {
  cursor: not-allowed;
  background: var(--oas-color-bg-disabled);
  color: var(--oas-color-text-disabled);
}
/* ---- size 尺寸档位（默认 medium 走基础样式；高度对齐 --oas-control-height-* token） ---- */
:host([data-size='small']) .trigger {
  min-height: var(--oas-control-height-sm);
  font-size: var(--oas-font-size-sm);
}
:host([data-size='large']) .trigger {
  min-height: var(--oas-control-height-lg);
  font-size: var(--oas-font-size-lg);
}
/* 清除按钮/箭头首行对齐随尺寸档位联动（12px 图标垂直居中于首行） */
:host([data-size='small']) .clear-btn {
  margin-top: calc((var(--oas-control-height-sm) - 12px) / 2);
}
:host([data-size='small']) .chevron {
  margin-top: calc((var(--oas-control-height-sm) - 12px) / 2);
}
:host([data-size='large']) .clear-btn {
  margin-top: calc((var(--oas-control-height-lg) - 12px) / 2);
}
:host([data-size='large']) .chevron {
  margin-top: calc((var(--oas-control-height-lg) - 12px) / 2);
}
.prefix,
.suffix {
  display: inline-flex;
  align-items: center;
  color: var(--oas-color-text-secondary);
  flex: none;
}
.prefix[hidden],
.suffix[hidden] {
  display: none;
}
.value {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--oas-space-1);
  min-width: 0;
  flex: 1;
  text-align: start;
}
.placeholder {
  color: var(--oas-color-text-secondary);
}
.chip {
  display: inline-flex;
  align-items: center;
  box-sizing: border-box;
  height: 20px;
  flex-shrink: 0;
  max-width: 100%;
  gap: var(--oas-space-1);
  background: var(--oas-color-bg-hover);
  border-radius: var(--oas-radius-sm);
  padding: 0 var(--oas-space-1);
  font-size: var(--oas-font-size-xs);
  color: var(--oas-color-text-primary);
}
.chip > span:first-child {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}
.chip[hidden] {
  display: none;
}
.chip button {
  appearance: none;
  border: none;
  background: transparent;
  cursor: pointer;
  padding: 0 2px;
  color: var(--oas-color-text-secondary);
  font-size: 1em;
  line-height: 1;
  position: relative;
}
/* WCAG 2.5.8 目标尺寸（Minimum）：chip 移除 × 11×12 → 命中区全指针 ≥24×24（::before 透明热区） */
.chip button::before {
  content: '';
  position: absolute;
  inset: 50% auto auto 50%;
  width: 24px;
  height: 24px;
  transform: translate(-50%, -50%);
}
.chip-plus {
  color: var(--oas-color-text-secondary);
}
.clear-btn {
  appearance: none;
  border: none;
  background: transparent;
  cursor: pointer;
  padding: 0 2px;
  margin: 0;
  color: var(--oas-color-text-secondary);
  font-size: 1em;
  line-height: 1;
  display: inline-flex;
  align-items: center;
  border-radius: var(--oas-radius-sm);
  flex-shrink: 0;
  position: relative;
  /* 多行标签时清除按钮固定首行对齐，不随触发器长高漂浮（与 .chevron 一致） */
  align-self: flex-start;
  margin-top: calc((var(--oas-control-height-md) - 12px) / 2);
}
/* WCAG 2.5.8 目标尺寸（Minimum）：清除钮 16×12 → 命中区全指针 ≥24×24（::before 透明热区） */
.clear-btn::before {
  content: '';
  position: absolute;
  inset: 50% auto auto 50%;
  width: 24px;
  height: 24px;
  transform: translate(-50%, -50%);
}
.clear-btn:hover {
  color: var(--oas-color-text-primary);
}
.clear-btn:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
.clear-btn[hidden] {
  display: none;
}
.clear-btn svg {
  width: 12px;
  height: 12px;
  display: block;
}
.chevron {
  transition: transform var(--oas-transition-fast) var(--oas-ease-out);
  flex: none;
  /* 多行标签时箭头固定首行对齐，不随触发器长高漂浮 */
  align-self: flex-start;
  margin-top: calc((var(--oas-control-height-md) - 12px) / 2);
}
.trigger[aria-expanded='true'] .chevron {
  transform: rotate(180deg);
}
/* 自定义后缀图标（template[slot="suffix-icon"]）：对齐 .chevron 的首行对齐与展开旋转样式（随尺寸档联动） */
.suffix-icon {
  display: inline-flex;
  align-items: center;
  color: var(--oas-color-text-secondary);
  flex: none;
  transition: transform var(--oas-transition-fast) var(--oas-ease-out);
  align-self: flex-start;
  margin-top: calc((var(--oas-control-height-md) - 12px) / 2);
}
:host([data-size='small']) .suffix-icon {
  margin-top: calc((var(--oas-control-height-sm) - 12px) / 2);
}
:host([data-size='large']) .suffix-icon {
  margin-top: calc((var(--oas-control-height-lg) - 12px) / 2);
}
.suffix-icon[hidden] {
  display: none;
}
.chevron[hidden] {
  display: none;
}
.trigger[aria-expanded='true'] .suffix-icon {
  transform: rotate(180deg);
}
.dropdown {
  /* fixed + computePosition 锚定 trigger 下方：逃出祖先 overflow 容器（模态滚动 body 等），
     不再为该容器贡献溢出逼出滚动条（与 select/combobox 同思路） */
  position: fixed;
  z-index: calc(var(--oas-z-index-base, 0) + var(--oas-z-dropdown, 1000));
  background: var(--oas-color-bg);
  border: 1px solid var(--oas-color-border);
  border-radius: var(--oas-radius-md);
  box-shadow: var(--oas-shadow-md);
  /* 磨砂玻璃接线（容器级 surface）：变量缺省时零影响 */
  -webkit-backdrop-filter: var(--oas-glass-blur, none);
  backdrop-filter: var(--oas-glass-blur, none);
  outline: 1px solid var(--oas-glass-ring, transparent);
  outline-offset: -1px;
  padding: var(--oas-space-1);
  display: none;
}
.dropdown.open {
  display: block;
}
/* 移动形态（data-mobile-sheet）：bottom-sheet 底部抽屉承载，dropdown 变静态内嵌内容
   （容器/手势/安全区由 oas-bottom-sheet 统一承载，dropdown 不再 fixed 锚定；
   搜索框 + 树面板在抽屉内容区内纵向滚动） */
:host([data-mobile-sheet]) .dropdown {
  position: static;
  z-index: auto;
  border: none;
  box-shadow: none;
  border-radius: 0;
  padding: 0 var(--oas-space-1) var(--oas-space-1);
  width: auto !important;
  top: auto !important;
  left: auto !important;
}
:host([data-mobile-sheet]) .tree {
  max-height: none;
}
.panel-header,
.panel-footer {
  padding: var(--oas-space-1) var(--oas-space-2);
  color: var(--oas-color-text-secondary);
  font-size: var(--oas-font-size-sm);
}
.panel-header[hidden] {
  display: none;
}
.panel-footer[hidden] {
  display: none;
}
.search-input {
  box-sizing: border-box;
  width: 100%;
  height: var(--oas-control-height-sm);
  margin-bottom: var(--oas-space-1);
  padding: 0 var(--oas-space-2);
  border: 1px solid var(--oas-color-border);
  border-radius: var(--oas-radius-sm);
  font-size: var(--oas-font-size-md);
  font-family: inherit;
  background: var(--oas-color-bg);
  color: var(--oas-color-text-primary);
}
.search-input:focus {
  outline: none;
  border-color: var(--oas-color-primary);
  box-shadow: var(--oas-focus-ring);
}
.tree {
  max-height: 288px;
  overflow-y: auto;
}
.tree[hidden] {
  display: none;
}
.empty {
  padding: var(--oas-space-3);
  text-align: center;
  color: var(--oas-color-text-secondary);
  font-size: var(--oas-font-size-sm);
}
.empty[hidden] {
  display: none;
}
.loading {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: color-mix(in srgb, var(--oas-color-bg) 70%, transparent);
  border-radius: var(--oas-radius-md);
}
.loading[hidden] {
  display: none;
}
.loading-spinner {
  width: 20px;
  height: 20px;
  display: inline-block;
  border: 2px solid var(--oas-color-border);
  border-top-color: var(--oas-color-primary);
  border-radius: 50%;
  animation: oas-tree-select-spin 0.8s linear infinite;
}
.vlist {
  display: block;
}
.vlist[hidden] {
  display: none;
}
/* 虚拟模式活动项播报器：与触发器同树的常驻 live region（视觉隐藏但读屏可达，
   不用 display:none——那会把 live region 一并隐藏） */
.a11y-live {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  clip-path: inset(50%);
  white-space: nowrap;
  border: 0;
}
${NODE_STYLE}
/* 触摸目标抬升：coarse pointer 下树节点行最小高度 ≥44px（token 开口可调）。
   只进 tree-select 自身 shadow——虚拟模式行高由 vlist 布局数学固定，不在 vlist 注入 */
${TOUCH_TARGET_CSS}

@media (forced-colors: active) {
  /* 强制色下 box-shadow 被 UA 弃用：焦点环回退系统色实线 outline（WCAG 2.4.7） */
  .trigger:focus-visible,
  .clear-btn:focus-visible,
  .search-input:focus {
    outline: 1px solid CanvasText;
    outline-offset: 1px;
    box-shadow: none;
  }
}
/* 降低动态：面板加载转圈停用，静态圆环仍表达加载中 */
@media (prefers-reduced-motion: reduce) {
  .loading-spinner {
    animation: none;
  }
}
`

/**
 * 虚拟模式注入 oas-virtual-list 的 shadow：节点行占满 item、整行可高亮；
 * 行内元素样式（node/toggle/check/label）需整体复制——vlist shadow 内够不到 tree-select 自身样式。
 * tree-lines 类挂在 vlist 宿主上，经 :host(.tree-lines) 生效。
 */
const VIRTUAL_ROW_STYLE = `
[part="item"] {
  display: flex;
  align-items: center;
}
[part="item"] .node {
  flex: 1;
  height: 100%;
  box-sizing: border-box;
}
:host(.tree-lines) .indent {
  border-inline-start: 1px solid var(--oas-color-border);
}
${NODE_STYLE}
`

interface FlatNode {
  option: TreeOption
  depth: number
  parent?: TreeOption
}

/** 按字段别名构造共享访问器（TreeOption 经 record 索引读取原始数据） */
function defaultAccessors(fields: ResolvedFields): TreeAccessors<TreeOption> {
  const read = (o: TreeOption): Record<string, unknown> => o as unknown as Record<string, unknown>
  return {
    // 数字 id String() 归一（与 value 通道一致）：树内节点值才能匹配 parseValuePairs 归一后的数字选中值
    idOf: (o) => normalizeIdValue(read(o)[fields.idField]),
    labelOf: (o) => {
      const v = read(o)[fields.labelField]
      return typeof v === 'string' ? v : ''
    },
    childrenOf: (o) => {
      const v = read(o)[fields.childrenField]
      return Array.isArray(v) ? (v as TreeOption[]) : undefined
    },
    disabledOf: (o) => read(o)[fields.disabledField] === true,
    isLeafOf: (o) => read(o)[fields.isLeafField] === true,
    loadedOf: (o) => read(o)[fields.loadedField] === true,
    inertOf: (o) => read(o)[fields.disabledField] === true,
  }
}

export class OASTreeSelect extends OASFormElement {
  /** 原生表单集成（label for / FormData / reset / fieldset disabled）；沿静态原型链已可继承，显式声明便于阅读与检索 */
  static override formAssociated = true

  static override get observedAttributes(): string[] {
    return [
      'value',
      'placeholder',
      'options',
      'disabled',
      'multiple',
      'expanded',
      'check-strategy',
      'check-strictly',
      'virtual',
      'height',
      'item-height',
      'disabled-skip',
      'filterable',
      'reserve-keyword',
      'lazy',
      'clearable',
      'size',
      'status',
      'field-names',
      'max-tag-count',
      'max',
      'open',
      'portal',
      'default-expand-all',
      'tree-lines',
      'loading',
      'empty',
      'cache-data',
      'show-path',
      'separator',
      'expand-trigger',
      'prefix-text',
      'suffix-text',
      // 能力缺口 P2：filterable 输入值受控 / value 携 { value, label } 对象
      'input-value',
      'label-in-value',
      // 表单关联通道：required 驱动原生校验链（valueMissing）；name 变化需重同步多选 FormData 的 entry key
      'required',
      'name',
      // dir：全局约定属性（不进 API 表），运行时切方向即时重判定（节点展开钮镜像；开态 update 经 renderTree 重建节点）
      'dir',
    ]
  }

  /** 懒加载回调：展开未加载节点时触发 `{ value }`，宿主回填子节点后重设 options 属性（对齐 oas-tree 的 el.load） */
  load?: (payload: { value: string }) => void

  /** 自定义过滤函数：(label, option) => boolean；缺省按 label 包含关键词（大小写不敏感） */
  filter?: (label: string, option: TreeOption) => boolean

  /** 与 cascader/select/combobox 同型的数值属性读取器（空值/非法回落 null） */
  private intAttr(name: string): number | null {
    const raw = this.getAttr(name, '').trim()
    if (raw === '') return null
    const n = Number.parseInt(raw, 10)
    return Number.isNaN(n) ? null : n
  }

  private triggerEl: HTMLButtonElement | null = null
  private dropdown: HTMLElement | null = null
  /** portal 会话：默认开启——面板移入 body 级宿主，规避捕获祖先的 fixed 包含块改写；`portal="off"` 回退原位 */
  private portalSession: OverlayPortalSession | null = null
  private treeWrap: HTMLElement | null = null
  private vlist: OASVirtualList | null = null
  /** 初始选中基线（form.reset 恢复目标）：初始渲染/受控写入跟随 value 属性刷新 */
  private initialValue: string[] = []
  /** 用户交互脏标记（选择/移除/清空置位）：置位后基线冻结，reset 恢复基线并清脏 */
  private valueDirty = false
  /** 移动端底部抽屉承载件（oas-bottom-sheet；PC 形态 passive 透传） */
  private sheetEl: OASBottomSheet | null = null
  private _options: TreeOption[] = []
  private optionsAttr = ''
  /** 键盘导航高亮：visibleFlat() 的索引 */
  private activeIndex = 0
  /** 常驻 live region（虚拟模式活动项播报；水合快照可能不带，bind 时兜底创建） */
  private announcerEl: HTMLElement | null = null
  /** 展开播报周期标记：每展开周期只播报一次（异步数据晚到补播计入同周期），关闭重置 */
  private openAnnounced = false
  /** 播报代次：每次播报/面板关闭都递增，作废在途的同文案写回微任务（防旧文案覆盖新文案、关闭后幽灵播报） */
  private announceSeq = 0
  /** 搜索关键词（面板顶部搜索框；仅 filterable 时生效） */
  private searchQuery = ''
  /** 懒加载中节点集合（value） */
  private loadingSet = new Set<string>()
  /** cache-data 解析结果：value → label（树外/未加载值的回显兜底） */
  private cacheLabels = new Map<string, string>()
  /** 字段别名归一（共享内核 resolveFieldNames，'value' 语义标识、不覆盖 isLeaf/loaded） */
  private fields: ResolvedFields = defaultFields('value')
  /** 按字段别名构造的节点访问器（每次字段变化重建） */
  private acc: TreeAccessors<TreeOption> = defaultAccessors(defaultFields('value'))
  /** 共享内核扁平模型（rows/byId/parentById），update 时重建 */
  private model: TreeModel<TreeOption> = flattenModel([], defaultAccessors(defaultFields('value')))

  /** Vue/React 会把 options 识别为实例属性走 property 赋值；setter 反射到 attribute 统一解析链路 */
  get options(): TreeOption[] {
    return this._options
  }
  set options(value: TreeOption[] | string) {
    this.setAttribute('options', typeof value === 'string' ? value : JSON.stringify(value))
  }

  override connectedCallback(): void {
    super.connectedCallback()
    // 升级前被赋过 options（SSR/onMounted 与模块加载的时序竞争），自有属性遮蔽原型
    // setter → parseOptions 读 attribute 为空 → 不渲染。回收到 setter 通道。
    if (Object.prototype.hasOwnProperty.call(this, 'options') && Array.isArray(this.options)) {
      const own = this.options
      delete (this as unknown as Record<string, unknown>).options
      this.options = own
    }
  }

  private openState = false
  private flat: FlatNode[] = []
  /** value → 原始 option 映射（共享模型 byId 别名），勾选闭包/未知值判定用 O(1) 查找 */
  private valueMap = new Map<string, TreeOption>()

  /** 纯函数：SSR 快照与客户端渲染共用同一份模板，保证两路径结构严格一致 */
  private template(): string {
    return `
      <style>${STYLE}</style>
      <div class="wrapper" part="wrapper">
        <button class="trigger" part="trigger" type="button" role="combobox"
          aria-haspopup="tree" aria-expanded="false" aria-controls="ts-tree">
          <span class="prefix" part="prefix" hidden></span>
          <span class="value" part="value"></span>
          <span class="clear-btn" part="clear" role="button" tabindex="0" hidden aria-label="">
            <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
              <path d="M4 4 L12 12 M12 4 L4 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
            </svg>
          </span>
          <span class="suffix" part="suffix" hidden></span>
          <svg class="chevron" width="12" height="12" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
            <path d="M4 6 L8 10 L12 6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
          <span class="suffix-icon" part="suffix-icon" hidden></span>
        </button>
        <oas-bottom-sheet part="sheet" passive>
          <div class="dropdown" part="dropdown">
            <div class="panel-header" part="panel-header" hidden></div>
            <input class="search-input" part="search-input" type="text" hidden />
            <div class="tree" part="tree" role="tree" id="ts-tree"></div>
            <oas-virtual-list class="vlist" part="virtual-list" hidden></oas-virtual-list>
            <div class="empty" part="empty" hidden></div>
            <div class="loading" part="loading" hidden>
              <span class="loading-spinner" role="status"></span>
            </div>
            <div class="panel-footer" part="panel-footer" hidden></div>
          </div>
        </oas-bottom-sheet>
      </div>
      <div class="a11y-live" role="status" aria-live="polite" aria-atomic="true"></div>
    `
  }

  /** 缓存节点引用 + 绑定触发器/搜索框/虚拟列表事件 + 注入虚拟行样式（render 与水合路径共用） */
  private bind(): void {
    this.triggerEl = this.shadow.querySelector('.trigger')
    this.dropdown = this.shadow.querySelector('.dropdown')
    this.treeWrap = this.shadow.querySelector('.tree')
    this.vlist = this.shadow.querySelector<OASVirtualList>('oas-virtual-list')
    // 播报通道：live region 必须先于内容变化就位（连接后才写入才播报），水合快照缺省时兜底创建
    this.ensureAnnouncer()
    // 移动端底部抽屉承载件：oas-close（下滑/backdrop/Esc）→ 同步收起
    this.sheetEl = this.shadow.querySelector<OASBottomSheet>('oas-bottom-sheet')
    this.sheetEl?.addEventListener('oas-close', () => this.setOpen(false))

    this.triggerEl?.addEventListener('click', () => this.toggle())
    this.triggerEl?.addEventListener('keydown', (e: KeyboardEvent) => this.handleTriggerKey(e))
    this.shadow.querySelector<HTMLInputElement>('.search-input')?.addEventListener('input', (e) => {
      this.searchQuery = (e.target as HTMLInputElement).value
      this.activeIndex = 0
      // 高亮定位到首个命中节点（祖先行只是过滤上下文，不应抢 Enter）
      const hit = this.visibleFlat().findIndex((item) => this.matchesQuery(item.option))
      if (hit >= 0) this.activeIndex = hit
      // input-value 受控镜像：用户输入写回属性（DOM 为真相，宿主可监听/读取）；
      // 属性变化经 update 重渲染，值未变化时这里兜底刷一次树（播报刷新同步兜，口径对齐 update）
      if (this.getAttribute('input-value') !== this.searchQuery) this.setAttribute('input-value', this.searchQuery)
      else {
        this.renderTree()
        this.syncOpenAnnouncement()
      }
      this.emit('search', { value: this.searchQuery })
      this.emit('input-value-change', { value: this.searchQuery })
    })
    this.shadow
      .querySelector<HTMLInputElement>('.search-input')
      ?.addEventListener('keydown', (e: KeyboardEvent) => this.handleSearchKey(e))
    // 面板容器级 Tab 通道：焦点在面板内可聚焦元素（可展开节点的 .toggle button、virtual 模式
    // vlist 视口 tabindex=0、header/footer 插槽内容）上 Tab 时面板会悬空——统一在 dropdown 层
    // 收面板还焦 trigger（搜索框自有 Tab 流，见 handleSearchKey，此处早退不重复处理）
    this.dropdown?.addEventListener('keydown', (e: KeyboardEvent) => this.handleDropdownKey(e))
    this.shadow.querySelector<HTMLButtonElement>('.clear-btn')?.addEventListener('click', (e) => {
      e.stopPropagation()
      this.clearValue()
    })
    // 清空钮在 Tab 序内（role=button 无原生键盘激活），Enter/Space 显式清空；不冒泡成 trigger 展开
    this.shadow.querySelector<HTMLElement>('.clear-btn')?.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key !== 'Enter' && e.key !== ' ') return
      e.preventDefault()
      e.stopPropagation()
      this.clearValue()
      // 清空后按钮隐藏（焦点目标消失）——把焦点交还 trigger，键盘用户不丢位置
      this.triggerEl?.focus()
    })
    // 虚拟滚动：复用 oas-virtual-list 的窗口计算，把每个可见项渲染为节点行
    this.vlist?.addEventListener('oas-item', ((
      e: CustomEvent<{ index: number; item: FlatNode; element: HTMLElement }>,
    ) => {
      const detail = e.detail
      if (detail && detail.item && detail.element) {
        this.createNodeRow(detail.item, detail.index, detail.element)
      }
    }) as EventListener)
    this.onCleanup(() => removeOutsideDismiss(this.handleOutsideClick))
    this.onCleanup(() => document.removeEventListener('keydown', this.handleDocTabKey, true))
    // 视口/指针形态变化（缩放/横竖屏/设备仿真）时重判定移动/PC 形态（不强刷）
    this.onCleanup(watchMobileSheetMode(() => this.resyncMobileMode()))
    // 视口 resize / 祖先滚动重定位（对齐 date-picker 先例）：capture 捕获滚动以覆盖任何可滚动祖先
    window.addEventListener('resize', this.repositionOnViewportChange)
    this.onCleanup(() => window.removeEventListener('resize', this.repositionOnViewportChange))
    window.addEventListener('scroll', this.repositionOnViewportChange, { capture: true, passive: true })
    this.onCleanup(() => window.removeEventListener('scroll', this.repositionOnViewportChange, { capture: true }))
  }

  protected override render(): void {
    this.shadow.innerHTML = this.template()
    this.bind()
    this.update()
  }

  /** 真水合：校验 SSR 快照结构（trigger/dropdown/tree/virtual-list/bottom-sheet 存在）后直接接管，跳过 shadow 重建 */
  protected override hydrate(): boolean {
    if (!this.shadow.querySelector('.trigger')) return false
    if (!this.shadow.querySelector('.dropdown')) return false
    if (!this.shadow.querySelector('.tree')) return false
    if (!this.shadow.querySelector('oas-virtual-list')) return false
    if (!this.shadow.querySelector('oas-bottom-sheet')) return false
    this.bind()
    return true
  }

  /** 宿主（React 19 / Vue 绑定）按 `key in el` 对 `prefix`/`suffix` 走 property 写入；`Element.prefix` 是只读 getter，
   *  不遮蔽会崩掉宿主（React 下整棵树白屏）；`suffix` 无 DOM 对应，仅为对称与 property 通道一并遮蔽。用 defineProperty
   *  在原型上遮蔽并反射到规范属性 `prefix-text`/`suffix-text`，使 `prefix`/`suffix` 在 attribute 与 property 两条通道都可用。
   *  （不用 TS 访问器 override：遮蔽 getter-only 基类成员会触发 TS4113/4114 死锁。） */
  static {
    for (const [name, attr] of [
      ['prefix', 'prefix-text'],
      ['suffix', 'suffix-text'],
    ] as const) {
      Object.defineProperty(this.prototype, name, {
        configurable: true,
        get(this: OASTreeSelect): string {
          return this.getAttribute(attr) ?? ''
        },
        set(this: OASTreeSelect, value: string | null): void {
          if (value == null) this.removeAttribute(attr)
          else this.setAttribute(attr, value)
        },
      })
    }
  }

  override disconnectedCallback(): void {
    // open 态断连回收 portal 会话（不留孤儿宿主）
    this.portalSession?.destroy()
    this.portalSession = null
    // onReconnect 重挂的外点/Tab 兜底监听无 cleanup 登记位（重连 → 再断连净泄漏）——幂等摘除
    removeOutsideDismiss(this.handleOutsideClick)
    document.removeEventListener('keydown', this.handleDocTabKey, true)
    // 视口跟随摘除 + 在途 rAF 取消（幽灵全局监听族防线）
    this.releaseViewportFollow()
    super.disconnectedCallback()
  }

  protected override update(): void {
    // 移动形态同步：coarse pointer（触屏）或窄视口（<768px）→ bottom-sheet 底部抽屉承载
    this.syncMobileMode()
    this.normalizeLegacyAlias('prefix-text', 'prefix')
    this.normalizeLegacyAlias('suffix-text', 'suffix')
    this.parseFieldNames()
    this.parseOptions()
    this.parseCache()
    // input-value 受控同步（先于渲染，预设过滤词参与过滤）
    this.syncInputValue()
    // label-in-value 预设对象 label 兜底（树外值回显）
    this.parseValueLabels()
    this.model = flattenModel(this._options, this.acc)
    releaseLoading(this.model, this.acc, this.loadingSet)
    this.flat = this.model.rows.map(
      (r): FlatNode => ({
        option: r.node,
        depth: r.depth,
        parent: r.parent !== undefined ? this.model.byId.get(r.parent) : undefined,
      }),
    )
    this.valueMap = this.model.byId
    this.syncHostState()
    this.syncOpenControl()
    this.syncPanelChrome()
    this.syncTrigger()
    // 下拉展开时同步刷新节点（勾选态/展开态/虚拟窗口）
    if (this.openState) {
      this.renderTree()
      // 展开态属性/数据变化（异步选项晚于展开到达 loading→数据 等）：按「本展开周期已播报」
      // 标记补播一次——展开瞬间 vis 空时未置位，数据到达后在这里补上（每周期只播一次）
      if (!this.openAnnounced && this.announceActiveInVirtual()) this.openAnnounced = true
      // 过滤收缩 / 勾选重渲染导致高亮项口径变化时的播报刷新（含清空防残留）；
      // 口径未变时同文案跳过，不与上面的补播标记相互触发
      this.syncOpenAnnouncement()
    }

    // form.reset 恢复基线：初始渲染/受控写入（非用户交互的属性变化）跟随 value 属性刷新；
    // 用户交互置脏后基线冻结
    if (!this.valueDirty) this.initialValue = this.currentValues()
    // 原生表单数据 + 校验链同步（form-associated；无 name 浏览器自动不提交）
    this.syncFormValue()
    this.syncValidity()
  }

  /**
   * @apiProperty 当前值（公开读通道）：等价既有 getFormValue() 语义的当前值——单选为选中值字符串
   * （无选中 → 空串），多选为选中值字符串数组；label-in-value 对象形态提升为纯值，
   * 与 FormData 提交口径一致（label 展示通道不受影响）。
   */
  get value(): string | string[] {
    const values = this.currentValues()
    return this.hasAttr('multiple') ? values : (values[0] ?? '')
  }

  /**
   * 程序性写值（受控赋值即生效语义）：走组件既有 serializeValues 序列化（label-in-value
   * 保持 { value, label } 契约形态）写受控 `value` 属性，空值移除属性（与内部清空路径一致）；
   * update() 强制应用（同值 `setAttribute` 不触发 attributeChangedCallback，trigger 回显/
   * chips/面板勾选全量重刷）。单选传数组取首项、多选传单值包装为单项数组（不强猜语义）。
   * 不派发任何事件、不动 valueDirty（受控写入跟随刷新 reset 基线，用户交互置脏后基线
   * 冻结的既有语义不变）。
   */
  set value(v: string | string[] | null) {
    // 字符串/数组统一归一对（SPA 下静态 `value` JSON attribute 会被写成 property 字符串）：
    // - 单选：字符串即值；JSON 对象形态解析后取 value，label 保留供对象序列化；
    //   数组取首项（不强猜语义）。
    // - 多选：JSON 数组解析；对象项保留 { value, label } 对（树外对象 label 能回显）。
    const pairs = parseValuePairs(v)
    const values = pairs.map((p) => p.value)
    if (values.length === 0) this.removeAttribute('value')
    else this.setAttribute('value', this.serializeValues(values, pairs))
    if (this.hasRendered) this.update()
  }

  /**
   * 表单值快照（form-associated）：
   * - 单选：选中节点值字符串（无选中 → null，FormData 不含此项）
   * - 多选：原生「同名多条」语义——含多条同名 entry 的 FormData（key 取 name 属性；无选中 → null）
   */
  protected override getFormValue(): string | FormData | null {
    const values = this.currentValues()
    if (values.length === 0) return null
    if (!this.hasAttr('multiple')) return values[0]!
    const fd = new FormData()
    const key = this.getAttr('name', '')
    for (const v of values) fd.append(key, v)
    return fd
  }

  /** 必填未满足：required 且当前无任何选中值 */
  private requiredMissing(): boolean {
    if (!this.hasAttr('required')) return false
    return this.currentValues().length === 0
  }

  /** 原生校验链同步：required 且无选中 → valueMissing（flag 为 true 时 message 按 Chromium 契约必须非空） */
  private syncValidity(): void {
    if (this.requiredMissing()) {
      this.setValidity({ valueMissing: true }, this.t('form.valueMissing'))
    } else {
      this.setValidity({})
    }
  }

  /** 表单 reset：恢复初始选中基线（清脏 + 按基线恢复 value 属性，label-in-value 同形序列化），不派发事件（与原生 reset 一致） */
  protected override resetFormValue(): void {
    this.valueDirty = false
    if (this.hasAttr('multiple')) {
      this.setAttribute('value', this.serializeValues(this.initialValue))
    } else if (this.initialValue.length === 0) {
      this.removeAttribute('value')
    } else {
      this.setAttribute('value', this.serializeValues(this.initialValue))
    }
    this.syncTrigger()
    this.renderTree()
    this.syncFormValue()
    this.syncValidity()
  }

  /** shadow 内真实表单控件：触发器 button（无显式 tabindex 属性，基类默认选择器匹配不到，必须覆盖） */
  protected override get innerControl(): HTMLElement | null {
    return this.triggerEl
  }

  // ---------- 字段别名 / 数据解析 ----------

  private parseFieldNames(): void {
    const raw = this.getAttr('field-names', '')
    const next = resolveFieldNames(raw, 'value', 'value', false)
    if (
      next.idField !== this.fields.idField ||
      next.labelField !== this.fields.labelField ||
      next.childrenField !== this.fields.childrenField ||
      next.disabledField !== this.fields.disabledField
    ) {
      this.optionsAttr = '' // 字段映射变化 → 强制重解析 options（沿用既有行为）
    }
    this.fields = next
    this.acc = defaultAccessors(next)
  }

  private parseOptions(): void {
    const raw = this.getAttr('options', '[]')
    if (raw === this.optionsAttr) return
    this.optionsAttr = raw
    try {
      const parsed = JSON.parse(raw)
      const valueField = this.fields.idField
      // 节点值有效性：字符串或有限数字（数字 id 经 idOf String() 归一参与选中/级联，
      // 与 value 通道口径一致；此前 typeof !== 'string' 会把数字 id 节点整体丢弃）
      this._options = Array.isArray(parsed)
        ? parsed.filter((o) => {
            if (!o || typeof o !== 'object') return false
            const v = (o as unknown as Record<string, unknown>)[valueField]
            return typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v))
          })
        : []
    } catch {
      this._options = []
    }
  }

  private parseCache(): void {
    this.cacheLabels.clear()
    try {
      const parsed = JSON.parse(this.getAttr('cache-data', '[]'))
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && typeof item.value === 'string' && typeof item.label === 'string') {
            this.cacheLabels.set(item.value, item.label)
          }
        }
      }
    } catch {
      // 非法 JSON 静默忽略（缓存是兜底能力）
    }
  }

  /** 共享内核上下文（扁平模型 + 访问器） */
  private checkCtx(): CheckContext<TreeOption> {
    return { model: this.model, acc: this.acc }
  }

  // ---------- 语义字段读取（经 field-names 别名，委托共享访问器） ----------

  private labelOf(option: TreeOption): string {
    return this.acc.labelOf(option)
  }

  private valueKeyOf(option: TreeOption): string {
    return this.acc.idOf(option)
  }

  private childrenOf(option: TreeOption): TreeOption[] | undefined {
    return this.acc.childrenOf(option)
  }

  private disabledOf(option: TreeOption): boolean {
    return this.acc.disabledOf(option)
  }

  // ---------- 宿主状态映射（size / status） ----------

  private syncHostState(): void {
    const size = normalizeSize(this.getAttr('size', 'medium'), VALID_SIZES, 'medium')
    if (size !== 'medium') {
      this.setAttribute('data-size', size)
    } else {
      this.removeAttribute('data-size')
    }
    const status = this.getAttr('status', '')
    if (VALID_STATUSES.includes(status as (typeof VALID_STATUSES)[number])) {
      this.setAttribute('data-status', status)
    } else {
      this.removeAttribute('data-status')
    }
  }

  // ---------- 开合（受控 open / oas-open-change） ----------

  /** 受控展开（property 通道反射 attribute，宿主框架 :open 绑定可达）；getter 返回当前生效展开态 */
  get open(): boolean {
    return this.openState
  }
  set open(value: boolean | string) {
    // 对齐 select 的静默写入口：置 false / 'false' 收起——受控态移除 open 属性；非受控态
    // （无 open 属性）removeAttribute 不触发回调，直接清 openState 并刷新树与下拉（均不回派 open-change）
    const on = value !== false && value !== 'false' && value != null
    if (on) {
      this.setAttribute('open', '')
    } else {
      this.removeAttribute('open')
      if (this.openState) {
        this.openState = false
        this.renderTree()
        this.syncDropdown()
      }
    }
  }

  /** 受控判定：open 属性存在即受控（值为 'false' 表示受控关闭），缺省为非受控 */
  private setOpen(next: boolean): void {
    if (this.hasAttribute('open')) {
      const current = this.getAttr('open', '') !== 'false'
      if (current !== next) this.emit('open-change', { open: next })
      return
    }
    if (this.openState === next) return
    this.openState = next
    this.emit('open-change', { open: next })
    this.renderTree()
    this.syncDropdown()
  }

  /** 受控模式：open 属性变化驱动内部开合态 */
  /** 重连重同步：非受控开态断连（onCleanup 摘掉了外点/Tab/形态监听并销毁会话）后重挂，
   *  update 的 syncOpenControl 无 open 属性早退——resyncMobileMode 统一恢复外点/Tab/
   *  形态监听与 portal（对齐 filter 的 onReconnect 先例）；形态断点观察器幂等重挂。
   *  视口跟随监听同样在 cleanup 摘除后重挂（类字段引用 + 规范去重，重挂不叠） */
  protected override onReconnect(): void {
    this.resyncMobileMode()
    this.onCleanup(watchMobileSheetMode(() => this.resyncMobileMode()))
    window.addEventListener('resize', this.repositionOnViewportChange)
    this.onCleanup(() => window.removeEventListener('resize', this.repositionOnViewportChange))
    window.addEventListener('scroll', this.repositionOnViewportChange, { capture: true, passive: true })
    this.onCleanup(() => window.removeEventListener('scroll', this.repositionOnViewportChange, { capture: true }))
  }

  private syncOpenControl(): void {
    if (!this.hasAttribute('open')) return
    const target = this.getAttr('open', '') !== 'false'
    if (target === this.openState) return
    this.openState = target
    this.renderTree()
    this.syncDropdown()
  }

  private toggle(): void {
    if (this.injectDisabled()) return
    this.setOpen(!this.openState)
  }

  /** portal 开关：缺省开启；`portal="off"`（大小写不敏感）回退原位 */
  private portalOn(): boolean {
    return this.getAttr('portal', 'on').trim().toLowerCase() !== 'off'
  }

  /** portal 会话同步（桌面展开且非 off → 面板移入宿主；移动形态/off/收起 → 拆会话还原） */
  private syncPortalSession(): void {
    // 非受控开合（setOpen）只写内部开态不反射 open 属性——want 须读 openState，
    // 否则默认用法下 portal 永不挂载（死代码）
    const want = this.openState && !this.isMobileSheet() && this.portalOn()
    if (!want) {
      this.portalSession?.destroy()
      this.portalSession = null
      return
    }
    if (!this.dropdown) return
    if (this.portalSession) {
      if (this.portalSession.host.shadowRoot?.contains(this.dropdown)) {
        this.portalSession.forwardVars()
        return
      }
      this.portalSession.destroy()
      this.portalSession = null
    }
    this.portalSession = mountOverlayPortal({
      component: 'tree-select',
      style: STYLE,
      panel: this.dropdown,
      owner: this,
      zIndex: 'calc(var(--oas-z-index-base, 0) + var(--oas-z-dropdown, 1000))',
      mirrorHostAttrs: ['data-size', 'data-status', 'data-mobile-sheet', 'dir'],
      inheritContext: true,
    })
  }

  /** 面板内后代查询（双位置） */
  private panelQuery<T extends Element = Element>(selector: string): T | null {
    return (
      this.shadow.querySelector<T>(selector) ?? this.portalSession?.host.shadowRoot?.querySelector<T>(selector) ?? null
    )
  }

  private syncDropdown(): void {
    if (!this.dropdown || !this.triggerEl) return
    this.dropdown.classList.toggle('open', this.openState)
    this.triggerEl.setAttribute('aria-expanded', String(this.openState))
    this.syncPortalSession()
    const searchInput = this.panelQuery<HTMLInputElement>('.search-input')
    if (searchInput) {
      if (this.openState && this.hasAttr('filterable')) {
        searchInput.focus()
      } else if (!this.openState && this.searchQuery) {
        // 关闭面板时清空搜索词（下次打开回到全量树）
        this.searchQuery = ''
        searchInput.value = ''
      }
    }
    if (this.openState) {
      addOutsideDismiss(this.handleOutsideClick)
      // Safari/WebKit 键盘可达兜底（document 级 capture，面板开着时挂、关闭时摘）：
      // 点击 trigger 不移动焦点（Safari/WebKit 平台惯例），面板打开后焦点仍在 body——
      // trigger/面板 keydown 通道全部收不到，Tab 后面板悬空不收。capture 才能在 document
      // 层先看到 body 上的 keydown。
      document.addEventListener('keydown', this.handleDocTabKey, true)
      // 移动形态：bottom-sheet 承载容器（设置 open 展开底部抽屉）；PC 形态：computePosition 锚定 trigger
      if (this.isMobileSheet()) {
        this.sheetEl?.setAttribute('open', '')
      } else {
        this.sheetEl?.removeAttribute('open')
        this.positionDropdown()
      }
      const vis = this.visibleFlat()
      const values = this.currentValues()
      let idx = 0
      if (values.length) {
        const found = vis.findIndex((v) => values.includes(this.valueKeyOf(v.option)))
        if (found >= 0) idx = found
      }
      this.activeIndex = Math.min(idx, Math.max(0, vis.length - 1))
      this.scrollActiveIntoView()
      this.syncActive()
      // 虚拟模式展开即播报当前高亮项——activedescendant 跨 vlist 内层 shadow 不被 AT 解析，
      // 不在此走通道的话展开后只知道「有列表」，不知道落在哪一项。异步选项晚于展开到达
      // （loading→数据）时本分支播不出（vis 空），由 update 的 renderTree 后补播一次
      // （每展开周期只播一次；过滤/勾选等重渲染不重复播报）
      if (!this.openAnnounced && this.announceActiveInVirtual()) this.openAnnounced = true
    } else {
      this.sheetEl?.removeAttribute('open')
      removeOutsideDismiss(this.handleOutsideClick)
      this.syncPortalSession()
      // 兜底监听随面板关闭摘除（与外点关闭完全同生命周期）
      document.removeEventListener('keydown', this.handleDocTabKey, true)
      this.syncAriaActiveDescendant()
      // 播报周期随面板关闭结束：下次展开重新计数
      this.openAnnounced = false
      // 作废在途播报写回微任务 + 同步清空播报器：面板已关，任何写回都是幽灵播报
      this.announceSeq++
      if (this.announcerEl) this.announcerEl.textContent = ''
    }
  }

  /** 移动形态判定：触屏（coarse pointer）或窄视口（<768px）→ 面板由 bottom-sheet 底部抽屉承载 */
  private isMobileSheet(): boolean {
    if (typeof window === 'undefined') return false
    if (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches) return true
    return window.innerWidth < 768
  }

  /** 移动形态同步：移动端 bottom-sheet 去 passive 变容器、宿主打 data-mobile-sheet（dropdown 静态化）；PC 恢复 passive */
  private syncMobileMode(): void {
    const mobile = this.isMobileSheet()
    this.toggleAttribute('data-mobile-sheet', mobile)
    this.sheetEl?.toggleAttribute('passive', !mobile)
  }

  /** 移动/PC 形态切换时重同步：重判定形态 + 展开态重排承载方式（syncDropdown 的 PC 分支自带 positionDropdown） */
  private resyncMobileMode(): void {
    this.syncMobileMode()
    this.syncDropdown()
  }

  /** fixed 定位：锚定 trigger 下方，空间不足自动翻转避让，宽度对齐 trigger、左缘对齐（bottom-start） */
  /**
   * 视口 resize / 祖先滚动重定位（rAF 节流：滚动事件高频，直调会每帧强制同步布局）。
   * capture 捕获以覆盖任何可滚动祖先——portal 面板 fixed 定位不随 overflow 容器滚动，
   * 祖先容器滚动时按触发器新 rect 重算否则脱锚（对齐 date-picker 同名先例）。
   * 类字段引用：addEventListener 规范去重 + onReconnect 幂等重挂。仅展开态有意义
   * （positionDropdown 无内置移动形态早退，这里与 syncDropdown 同口径带 isMobileSheet 守卫）。
   */
  private followRaf: number | null = null
  private repositionOnViewportChange = (): void => {
    if (this.followRaf != null) cancelAnimationFrame(this.followRaf)
    this.followRaf = requestAnimationFrame(() => {
      this.followRaf = null
      if (this.openState && !this.isMobileSheet()) this.positionDropdown()
    })
  }

  /** 摘除视口跟随并清挂起重定位（断连统一收尾，幂等） */
  private releaseViewportFollow(): void {
    window.removeEventListener('resize', this.repositionOnViewportChange)
    window.removeEventListener('scroll', this.repositionOnViewportChange, { capture: true })
    if (this.followRaf != null) {
      cancelAnimationFrame(this.followRaf)
      this.followRaf = null
    }
  }

  private positionDropdown(): void {
    if (!this.dropdown || !this.triggerEl) return
    const anchorRect = this.triggerEl.getBoundingClientRect()
    // 先撑宽再测量/定位：dropdown 为 auto 宽度，撑宽前测会按固有宽度算 left → 首次展开偏右。
    this.dropdown.style.width = `${anchorRect.width}px`
    const panelRect = this.dropdown.getBoundingClientRect()
    const { top, left } = computePosition(anchorRect, panelRect, 'bottom-start', getViewportRect(), 8, true, {
      direction: resolveDirection(this),
    })
    this.dropdown.style.top = `${top}px`
    this.dropdown.style.left = `${left}px`
  }

  private handleOutsideClick = (e: MouseEvent): void => {
    const path = e.composedPath()
    // 面板 portal 到 body 级宿主后，面板/宿主在 path 中但不在 this 与 shadow 内——按「组件内」判定
    const inPortal = this.portalSession
      ? path.includes(this.portalSession.host) || path.includes(this.dropdown!)
      : false
    if (!path.includes(this) && !inPortal && !path.some((n) => n instanceof Node && this.shadow.contains(n))) {
      this.setOpen(false)
      return
    }
    this.syncDropdown()
  }

  /**
   * document 级 Tab / Esc 兜底（capture，仅展开态挂载、关闭即摘）：
   * - Tab = 焦点在组件外时收面板并放行导航（Safari 点击不聚焦的降级形态）；
   * - Esc = WebKit 点击未聚焦（焦点落 body）时消费并关闭还焦，焦点在组件内交本地
   *   通道处置（不双通道重复关闭）；capture 阶段消费，阻断穿透到底层 modal/drawer；
   *   IME 组合期 Esc 交还输入法（对齐本地 Esc 分支）；受控 open 时只派发指令，
   *   面板收起依赖宿主响应 oas-open-change（Esc 已消费，veto 对齐 drawer/popover 先例）。
   */
  private handleDocTabKey = (e: KeyboardEvent): void => {
    // Esc capture 补听（WebKit/Safari 平台惯例：鼠标点击 <button> 不移动焦点——展开后焦点
    // 仍在 body，本地 trigger/面板 keydown 通道收不到，与本函数 Tab 补听同源）。焦点在组件
    // 外且面板仍开只可能来自点击自身 trigger（外点已被 outside-dismiss 收面板）：capture
    // 阶段消费（防穿透关掉底层 modal）+ 关闭 + 焦点归还 trigger（对齐本地 Esc 路径）。
    // 焦点在组件内交本地通道处置。IME 组合期 Esc 用于取消组词，不关不消费。
    if (e.key === 'Escape') {
      if (isImeKeyEvent(e)) return
      if (e.defaultPrevented) return
      const path = e.composedPath()
      if (path.includes(this) || (this.portalSession && path.includes(this.portalSession.host))) return
      if (!this.openState) return
      // 仅接管「焦点悬空在 body/documentElement」的 WebKit 点击未聚焦形态；
      // 焦点已被上层浮层/其他可聚焦元素接管（如后开的 modal B）时放行，交由 overlay-stack / 宿主处理
      const active = document.activeElement
      if (active && active !== document.body && active !== document.documentElement) return
      e.preventDefault()
      e.stopPropagation()
      this.setOpen(false)
      this.triggerEl?.focus()
      return
    }
    if (e.key !== 'Tab') return
    // 修饰键组合（切标签页等）非「离开面板」意图，不收面板
    if (e.altKey || e.ctrlKey || e.metaKey) return
    // 判定用 composedPath（而非 e.target + contains）：嵌套 shadow 场景 target 会 retarget
    // 到外层宿主导致误判「组件外」，与 handleOutsideClick 同款写法
    // portal 态：面板/宿主在 path 中但不在 this 内——按「组件内」判定（搜索框/展开箭头在宿主侧）
    const path = e.composedPath()
    if (path.includes(this) || (this.portalSession && path.includes(this.portalSession.host))) return
    this.setOpen(false)
  }

  /** trigger 键盘：Esc 关闭；关闭态 Enter/Space/↑/↓ 展开、Backspace 删尾；展开态 ↑/↓ 移动、Enter/Space 选中、→/← 展开/收起 */
  private handleTriggerKey(e: KeyboardEvent): void {
    if (this.injectDisabled()) return
    // 展开态 Tab（trigger 本体/清空钮/chip 上同规）：先收面板再放行（不 preventDefault）——
    // 浏览器在默认行为里计算 Tab 目标时面板区已不可见，原生顺序导航落到面板外下一可聚焦元素
    // （Shift+Tab 反向同理）。内嵌按钮的早退豁免只适用于 Enter/Space 触发原生按钮行为，Tab 必须先走
    // 收面板。受控 open 时 setOpen 只派发事件，面板收起依赖宿主响应 oas-open-change（与 Esc/外点同口径）。
    // 关闭态无面板可收，不派发事件（幂等放行）。
    if (e.key === 'Tab') {
      if (this.openState) this.setOpen(false)
      return
    }
    // 焦点在 trigger 内嵌按钮（清空/chip 移除）时不响应，交给按钮原生行为
    if ((e.target as Element).closest('.clear-btn, .chip button')) return
    if (e.key === 'Escape') {
      // 开态才消费：真实收起面板（preventDefault + stopPropagation，事件不再传给底层
      // modal/drawer）；关闭态不吞 Esc、不派发事件（Esc 继续传给底层浮层）
      if (!this.openState) return
      e.preventDefault()
      e.stopPropagation()
      this.setOpen(false)
      return
    }
    if (!this.openState) {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        this.setOpen(true)
      } else if (e.key === 'Backspace' && this.hasAttr('multiple') && this.currentValues().length > 0) {
        e.preventDefault()
        this.removeLastValue()
      }
      return
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      this.moveActive(1)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      this.moveActive(-1)
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      this.selectActive()
    } else if (e.key === 'ArrowRight') {
      e.preventDefault()
      this.expandActive()
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      this.collapseActive()
    }
  }

  /** 搜索框键盘：↑/↓ 移动、Enter 选中、Esc 关闭并还焦 trigger、Tab 收面板还焦 trigger */
  private handleSearchKey(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      // IME 组合期的 Esc 用于取消组词，不关面板不还焦（对齐下方 Tab 分支与 cascader 先例）
      if (isImeKeyEvent(e)) return
      // 开态才消费（真实收起即 preventDefault + stopPropagation，不传给底层 modal/drawer）；
      // 关闭态不吞 Esc
      if (!this.openState) return
      e.preventDefault()
      e.stopPropagation()
      this.setOpen(false)
      this.triggerEl?.focus()
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      this.moveActive(1)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      this.moveActive(-1)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      this.selectActive()
    } else if (e.key === 'Tab') {
      // 展开态 Tab：先收面板 + 焦点还 trigger，不 preventDefault——搜索框随面板 display:none
      // 隐藏，不把焦点还回 trigger，浏览器会以 display:none 内节点为起点算 Tab 目标而落 body；
      // 还焦后浏览器从 trigger 起算下一可聚焦元素（Shift+Tab 反向同理）。IME 组合期交还输入法。
      if (!isImeKeyEvent(e)) {
        this.setOpen(false)
        this.triggerEl?.focus()
      }
    }
  }

  /** 面板容器键盘：焦点在面板内可聚焦元素（展开按钮 / virtual 视口 / header-footer 插槽内容）上 Tab 时收面板还焦 trigger */
  private handleDropdownKey(e: KeyboardEvent): void {
    if (this.injectDisabled()) return
    // 搜索框自有键盘流（见 handleSearchKey），不在此重复处理
    if (e.target === this.panelQuery('.search-input')) return
    if (e.key !== 'Tab') return
    // 展开态 Tab：先收面板 + 焦点还 trigger，不 preventDefault——面板随 display:none 隐藏，
    // 不还焦则浏览器以隐藏内节点为起点算 Tab 目标会落 body；还焦后顺序导航从 trigger 继续
    // （Shift+Tab 反向同理）。受控 open 时 setOpen 只派发事件，面板收起由宿主仲裁
    // （与 Esc/外点同口径）；关闭态无面板可收，setOpen(false) 幂等不派发。
    this.setOpen(false)
    this.triggerEl?.focus()
  }

  // ---------- 可见列表（展开 / 过滤） ----------

  /** 过滤是否生效：filterable 且有关键词（或自定义函数要求全量重算） */
  private filtering(): boolean {
    return this.hasAttr('filterable') && this.searchQuery.trim() !== ''
  }

  /** 单节点是否命中搜索：el.filter 自定义函数优先，缺省按 label 包含关键词（大小写不敏感） */
  private matchesQuery(option: TreeOption): boolean {
    const userFilter = typeof this.filter === 'function' ? this.filter : null
    if (userFilter) return !!userFilter(this.labelOf(option), option)
    return this.labelOf(option).toLowerCase().includes(this.searchQuery.trim().toLowerCase())
  }

  /** 当前下拉可见节点：过滤态走宽松匹配（命中含祖先与全部后代）；常态为根 + 展开节点直接子级 */
  private visibleFlat(): FlatNode[] {
    if (this.filtering()) return this.filterVisible()
    const expanded = this.getExpandedNodes()
    return this.flat.filter((item) => item.depth === 0 || expanded.has(this.valueKeyOf(item.parent!)))
  }

  /**
   * 宽松过滤：命中节点 + 其全部祖先（路径上下文）+ 其全部后代（命中即含子树）可见；
   * 过滤态不依赖 expanded（自动展开显示命中路径）。
   */
  private filterVisible(): FlatNode[] {
    const match = (option: TreeOption): boolean => this.matchesQuery(option)
    const visible = new Set<string>()
    const mark = (list: TreeOption[]): boolean => {
      let any = false
      for (const option of list) {
        const value = this.valueKeyOf(option)
        if (visible.has(value)) continue // 已被祖先命中展开的子树整体可见
        const self = match(option)
        const kids = this.childrenOf(option) ?? []
        const sub = kids.length ? mark(kids) : false
        if (self || sub) {
          visible.add(value)
          any = true
          if (self) {
            // 命中含全部后代：整个子树可见
            const addAll = (l: TreeOption[]): void => {
              for (const k of l) {
                const kv = this.valueKeyOf(k)
                visible.add(kv)
                addAll(this.childrenOf(k) ?? [])
              }
            }
            addAll(kids)
          }
        }
      }
      return any
    }
    mark(this._options)
    return this.flat.filter((item) => visible.has(this.valueKeyOf(item.option)))
  }

  private moveActive(dir: 1 | -1): void {
    const n = this.visibleFlat().length
    if (n === 0) return
    this.activeIndex = (this.activeIndex + dir + n) % n
    this.scrollActiveIntoView()
    this.syncActive()
    // 虚拟模式 activedescendant 跨 vlist 内层 shadow 不被 AT 解析——焦点留在触发器，
    // 活动项文本改走 live region 播报（非虚拟时 virtualListActive 守卫直接跳过）
    this.announceActiveInVirtual()
  }

  private selectActive(): void {
    const item = this.visibleFlat()[this.activeIndex]
    if (!item || this.disabledOf(item.option)) return
    if (this.hasAttr('multiple')) {
      this.toggleCheck(item.option)
    } else {
      this.commit([this.valueKeyOf(item.option)])
    }
  }

  private expandActive(): void {
    const item = this.visibleFlat()[this.activeIndex]
    if (!item || !this.isExpandable(item.option)) return
    const set = this.getExpandedNodes()
    if (set.has(this.valueKeyOf(item.option))) return
    this.expandNode(item.option, set)
  }

  private collapseActive(): void {
    const item = this.visibleFlat()[this.activeIndex]
    if (!item) return
    const set = this.getExpandedNodes()
    if (!set.has(this.valueKeyOf(item.option))) return
    set.delete(this.valueKeyOf(item.option))
    this.setExpandedNodes(set)
    this.renderTree()
  }

  // ---------- 展开集合（expanded 受控 / default-expand-all） ----------

  private getExpandedNodes(): Set<string> {
    const raw = this.getAttr('expanded', '')
    if (raw !== '') {
      try {
        const parsed = JSON.parse(raw)
        return new Set(Array.isArray(parsed) ? parsed.filter((v) => typeof v === 'string') : [])
      } catch {
        return new Set()
      }
    }
    // 非受控初值：default-expand-all 展开全部有子节点的节点（首次内部切换后 expanded 属性接管）
    if (this.hasAttr('default-expand-all')) {
      const set = new Set<string>()
      for (const item of this.flat) {
        if (this.childrenOf(item.option)?.length) set.add(this.valueKeyOf(item.option))
      }
      return set
    }
    return new Set()
  }

  private setExpandedNodes(set: Set<string>): void {
    this.setAttribute('expanded', JSON.stringify([...set]))
  }

  /** 展开某节点（写入 expanded 集合 + 懒加载触发 + 重渲染） */
  private expandNode(option: TreeOption, set?: Set<string>): void {
    const next = set ?? this.getExpandedNodes()
    next.add(this.valueKeyOf(option))
    this.tryLazyLoad(option)
    this.setExpandedNodes(next)
    this.renderTree()
  }

  /**
   * 是否可展开。常规模式仅 children 非空；懒加载模式下未加载节点
   * （无 children、非 isLeaf、未标记 loaded）也可展开，展开触发加载（共享内核判定）。
   */
  private isExpandable(option: TreeOption): boolean {
    return expandableNode(option, this.acc, this.hasAttr('lazy'))
  }

  /** 懒加载：展开未加载节点时派发 oas-load 并调用 el.load，宿主回填 options 后 spinner 消失 */
  private tryLazyLoad(option: TreeOption): void {
    if (!loadPendingNode(option, this.acc, this.hasAttr('lazy'))) return
    const value = this.valueKeyOf(option)
    if (this.loadingSet.has(value)) return
    this.loadingSet.add(value)
    this.emit('load', { value })
    this.load?.({ value })
  }

  // ---------- 取值 ----------

  /** label-in-value：value 携 { value, label } 对象（单选对象 / 多选对象数组），oas-change detail 同形 */
  private labelInValueOn(): boolean {
    return this.hasAttr('label-in-value')
  }

  /**
   * 当前选中值（内部统一为字符串数组）：label-in-value 时兼容对象形态
   * （{ value, label } → 提升 value），纯字符串形态照旧——两种形态混写均安全。
   * 数字值（含对象数字 value）String() 归一，与 parseValuePairs 写通道同口径：
   * attribute 直写 `[42]` 与 property 写入 `[42]` 落到同一字符串值。
   */
  private currentValues(): string[] {
    const lift = (v: unknown): string | null => {
      if (typeof v === 'string') return v
      if (typeof v === 'number' && Number.isFinite(v)) return String(v)
      if (v && typeof v === 'object') {
        const value = (v as Record<string, unknown>).value
        if (typeof value === 'string') return value
        if (typeof value === 'number' && Number.isFinite(value)) return String(value)
      }
      return null
    }
    if (!this.hasAttr('multiple')) {
      const raw = this.getAttr('value', '')
      if (raw === '') return []
      if (this.labelInValueOn()) {
        try {
          const lifted = lift(JSON.parse(raw))
          if (lifted !== null) return [lifted]
        } catch {
          // 非 JSON 对象 → 按纯字符串值回落
        }
      }
      return [raw]
    }
    try {
      const parsed: unknown = JSON.parse(this.getAttr('value', '[]'))
      if (!Array.isArray(parsed)) return []
      return parsed.map(lift).filter((v): v is string => v !== null)
    } catch {
      return []
    }
  }

  /**
   * value 属性序列化：label-in-value 时携 { value, label }，否则字符串（单选）/ 字符串数组（多选）。
   * label 取值优先级：树内节点用节点 label（show-path 同口径）；树外值用调用方提供的 label
   * 兜底（property 通道对象形态），最后回落 cache-data / 既有 value 对象 label。
   */
  private serializeValues(values: string[], sources?: ValuePair[]): string {
    if (this.labelInValueOn()) {
      const paired = values.map((v, i) => ({
        value: v,
        label: this.valueMap.has(v) ? this.displayLabelOf(v) : (sources?.[i]?.label ?? this.displayLabelOf(v)),
      }))
      return this.hasAttr('multiple') ? JSON.stringify(paired) : JSON.stringify(paired[0] ?? '')
    }
    return this.hasAttr('multiple') ? JSON.stringify(values) : (values[0] ?? '')
  }

  /** oas-change detail 的 value：与 value 属性同形（label-in-value 携 { value, label } 对象） */
  private changeValueOf(values: string[]): unknown {
    if (!this.labelInValueOn()) {
      return this.hasAttr('multiple') ? values : (values[0] ?? '')
    }
    const paired = values.map((v) => ({ value: v, label: this.displayLabelOf(v) }))
    return this.hasAttr('multiple') ? paired : (paired[0] ?? '')
  }

  /** label-in-value 预设对象的 label 兜底表（树外值回显；displayLabelOf 消费） */
  private valueLabels = new Map<string, string>()

  private parseValueLabels(): void {
    this.valueLabels.clear()
    if (!this.labelInValueOn()) return
    try {
      const raw = this.getAttr('value', '')
      if (raw === '') return
      const parsed: unknown = JSON.parse(raw)
      const items = this.hasAttr('multiple') ? (Array.isArray(parsed) ? parsed : []) : [parsed]
      for (const it of items) {
        if (it && typeof it === 'object') {
          const rec = it as Record<string, unknown>
          if (typeof rec.value === 'string' && typeof rec.label === 'string') {
            this.valueLabels.set(rec.value, rec.label)
          }
        }
      }
    } catch {
      // 非法 JSON 静默忽略（回显兜底是可选能力）
    }
  }

  /**
   * input-value 受控同步（filterable 搜索框）：属性在场即为真相源——预设/外部更新
   * 同步进搜索框与过滤词并重过滤；属性缺席走非受控内部状态。
   */
  private syncInputValue(): void {
    if (!this.hasAttribute('input-value')) return
    const v = this.getAttr('input-value', '')
    if (v === this.searchQuery) return
    this.searchQuery = v
    const search = this.panelQuery<HTMLInputElement>('.search-input')
    if (search && search.value !== v) search.value = v
  }

  private checkStrategyValue(): CheckStrategy {
    const s = this.getAttr('check-strategy', 'all')
    return s === 'parent' || s === 'child' ? s : 'all'
  }

  private checkStrictlyOn(): boolean {
    return this.hasAttr('check-strictly')
  }

  /** 多选上限（<=0 不限） */
  private maxLimit(): number {
    const n = Number.parseInt(this.getAttr('max', ''), 10)
    return Number.isNaN(n) || n <= 0 ? 0 : n
  }

  /** 是否已达多选上限（按内部勾选集合大小计——级联收敛不改变勾选数量语义） */
  private maxReached(): boolean {
    const max = this.maxLimit()
    return max > 0 && this.internalChecked().size >= max
  }

  // ---------- 勾选模型（级联 / check-strictly 解联，共享内核实现） ----------

  /**
   * 内部完整勾选集合（策略无关，驱动复选框展示）：
   * - check-strictly：勾选不级联，集合即受控 value 本身；
   * - 级联模式：closureFromValues 从受控 value 做级联闭包（含自底向上收敛），见共享内核。
   */
  private internalChecked(): Set<string> {
    if (this.checkStrictlyOn()) return new Set(this.currentValues())
    return closureFromValues(this.checkCtx(), this.currentValues())
  }

  /**
   * 切换某节点勾选：级联模式节点 + 全部后代翻转随后归一化；strictly 仅翻转自身。超上限时拦截。
   * 翻转与策略导出均委托共享内核（flipChecked / applyCheckStrategy）。
   */
  private toggleCheck(option: TreeOption): boolean {
    if (this.disabledOf(option)) return false
    const ctx = this.checkCtx()
    const checked = this.internalChecked()
    const value = this.valueKeyOf(option)
    const willCheck = !checked.has(value)
    if (willCheck && this.maxReached()) return false
    flipChecked(ctx, checked, value, this.checkStrictlyOn())
    const values = applyCheckStrategy(
      ctx,
      checked,
      this.checkStrictlyOn() ? 'all' : this.checkStrategyValue(),
      this.currentValues(),
    )
    const max = this.maxLimit()
    if (max > 0 && checked.size > max) return false
    this.commitValues(values)
    return true
  }

  /** 直接从值数组移除一项（chip ✕ / Backspace）：树内值走反勾选（级联收敛），树外值直接删 */
  private removeValue(value: string): void {
    const node = this.findNode(value)
    if (node && this.internalChecked().has(value)) {
      this.toggleCheck(node)
      return
    }
    const values = this.currentValues().filter((v) => v !== value)
    this.commitValues(values)
  }

  private removeLastValue(): void {
    const values = this.currentValues()
    const last = values[values.length - 1]
    if (last !== undefined) this.removeValue(last)
  }

  /** 提交对外值：写 value 属性（label-in-value 携对象）+ 派发 oas-change（detail 同形，带 labels）+ 刷新回显与树 */
  private commitValues(values: string[]): void {
    // 用户选择/移除置脏：冻结 reset 基线（须在 setAttribute 之前，防止 update 把基线刷成新值）
    this.valueDirty = true
    const labels = values.map((v) => this.displayLabelOf(v))
    if (this.hasAttr('multiple')) {
      this.setAttribute('value', this.serializeValues(values))
      this.emit('change', { value: this.changeValueOf(values), labels })
    } else {
      this.setAttribute('value', this.serializeValues(values))
      this.emit('change', { value: this.changeValueOf(values), labels })
      this.setOpen(false)
    }
    // filterable 默认选中后清空搜索词（reserve-keyword 保留）；input-value 受控镜像一并清空
    if (this.hasAttr('filterable') && !this.hasAttr('reserve-keyword')) {
      this.searchQuery = ''
      const search = this.panelQuery<HTMLInputElement>('.search-input')
      if (search) search.value = ''
      if (this.getAttribute('input-value') !== '') this.setAttribute('input-value', '')
    }
    this.syncTrigger()
    this.renderTree()
  }

  /** 单选提交（保留既有 commit 语义） */
  private commit(values: string[]): void {
    this.commitValues(values)
    this.triggerEl?.focus()
  }

  /** clearable：清空 value 并派发 oas-clear + oas-change */
  private clearValue(): void {
    if (this.injectDisabled()) return
    // 用户清空置脏：reset 应恢复清空前的基线（对齐原生「用户交互不改默认值」）
    this.valueDirty = true
    const prev = this.currentValues()
    if (this.hasAttr('multiple')) {
      this.setAttribute('value', '[]')
      this.emit('clear', { value: [...prev] })
      this.emit('change', { value: [], labels: [] })
    } else {
      this.setAttribute('value', '')
      this.emit('clear', { value: prev[0] ?? '' })
      this.emit('change', { value: '', labels: [] })
    }
    this.syncTrigger()
    this.renderTree()
    this.triggerEl?.focus()
  }

  // ---------- 渲染 ----------

  /** 面板静态部件同步（搜索框/头尾插槽/空态/loading/前后缀），update 与开合共用 */
  private syncPanelChrome(): void {
    const dropdown = this.dropdown
    if (!dropdown) return
    const search = dropdown.querySelector<HTMLInputElement>('.search-input')
    if (search) {
      search.hidden = !this.hasAttr('filterable')
      search.setAttribute('aria-label', this.t('select.search'))
      search.setAttribute('placeholder', this.t('select.search'))
    }
    this.fillSlotContainer('.panel-header', 'header')
    this.fillSlotContainer('.panel-footer', 'footer')
    const loading = dropdown.querySelector<HTMLElement>('.loading')
    if (loading) {
      loading.hidden = !this.hasAttr('loading')
      const spinner = loading.querySelector('.loading-spinner')
      spinner?.setAttribute('aria-label', this.t('tree.loading'))
    }
    // 前后缀：模板插槽优先，缺省回落属性文本（prefix-text/suffix-text）；两者皆无则隐藏
    this.fillAffix('.prefix', 'prefix', this.getAttr('prefix-text', ''))
    this.fillAffix('.suffix', 'suffix', this.getAttr('suffix-text', ''))
    // 自定义后缀图标：template[slot="suffix-icon"] 替换默认 chevron（svg 无 hidden IDL，走 attribute）
    const iconBox = this.triggerEl?.querySelector<HTMLElement>('.suffix-icon')
    const chevron = this.triggerEl?.querySelector('.chevron')
    if (iconBox && chevron) {
      const tpl = this.querySelector('template[slot="suffix-icon"]')
      if (tpl instanceof HTMLTemplateElement) {
        iconBox.innerHTML = ''
        iconBox.appendChild(this.slotTemplateFragment(tpl))
        iconBox.hidden = false
        chevron.setAttribute('hidden', '')
      } else {
        iconBox.innerHTML = ''
        iconBox.hidden = true
        chevron.removeAttribute('hidden')
      }
    }
  }

  /** 面板头/尾插槽容器：有 template[slot] 则克隆填充并显示，否则隐藏 */
  private fillSlotContainer(selector: string, slot: string): void {
    const container = this.dropdown?.querySelector<HTMLElement>(selector)
    if (!container) return
    const tpl = this.querySelector(`template[slot="${slot}"]`)
    if (tpl instanceof HTMLTemplateElement) {
      container.innerHTML = ''
      container.appendChild(this.slotTemplateFragment(tpl))
      container.hidden = false
    } else {
      container.hidden = true
    }
  }

  /** 触发器前后缀：template[slot=prefix|suffix] 克隆优先，缺省回落属性文本 */
  private fillAffix(selector: string, slot: string, text: string): void {
    const el = this.triggerEl?.querySelector<HTMLElement>(selector)
    if (!el) return
    const tpl = this.querySelector(`template[slot="${slot}"]`)
    if (tpl instanceof HTMLTemplateElement) {
      el.innerHTML = ''
      el.appendChild(this.slotTemplateFragment(tpl))
      el.hidden = false
    } else if (text) {
      el.textContent = text
      el.hidden = false
    } else {
      el.textContent = ''
      el.hidden = true
    }
  }

  /**
   * 克隆 slot 骨架模板内容（静态 content 与 Vue CSR 直插双形态，共享内核实现）。
   */
  private slotTemplateFragment(tpl: HTMLTemplateElement): DocumentFragment {
    return cloneSlotContent(tpl)
  }

  private renderTree(): void {
    const dropdown = this.dropdown
    const treeWrap = this.treeWrap
    if (!dropdown || !treeWrap) return
    const emptyEl = dropdown.querySelector<HTMLElement>('.empty')

    const vis = this.visibleFlat()
    this.activeIndex = Math.min(this.activeIndex, Math.max(0, vis.length - 1))
    const lines = this.hasAttr('tree-lines')
    dropdown.classList.toggle('tree-lines', lines)
    this.vlist?.classList.toggle('tree-lines', lines)

    if (vis.length === 0) {
      if (this.vlist) this.vlist.hidden = true
      treeWrap.hidden = true
      treeWrap.innerHTML = ''
      if (emptyEl) {
        emptyEl.hidden = false
        this.fillEmpty(emptyEl)
      }
      this.syncAriaActiveDescendant()
      return
    }
    if (emptyEl) emptyEl.hidden = true

    // 虚拟滚动：大数据量时复用 oas-virtual-list 仅渲染可见窗口（键盘/ARIA 保持在 vlist 之上）
    if (this.hasAttr('virtual') && this.vlist) {
      treeWrap.hidden = true
      this.setupVirtualList(vis)
      return
    }

    if (this.vlist) this.vlist.hidden = true
    treeWrap.hidden = false
    treeWrap.innerHTML = ''
    const checked = this.internalChecked()
    const expanded = this.getExpandedNodes()
    if (this.hasAttr('multiple')) {
      treeWrap.setAttribute('aria-multiselectable', 'true')
    } else {
      treeWrap.removeAttribute('aria-multiselectable')
    }
    for (let i = 0; i < vis.length; i++) {
      this.createNodeRow(vis[i]!, i, treeWrap, { checked, expanded })
    }
    this.syncActive()
  }

  /** 空态填充：template[slot=empty] > empty 属性文案 > 内置 i18n（过滤无匹配/无数据分别给文案） */
  private fillEmpty(emptyEl: HTMLElement): void {
    const tpl = this.querySelector('template[slot="empty"]')
    if (tpl instanceof HTMLTemplateElement) {
      emptyEl.innerHTML = ''
      emptyEl.appendChild(this.slotTemplateFragment(tpl))
      return
    }
    const custom = this.getAttr('empty', '')
    emptyEl.textContent = custom || (this.filtering() ? this.t('select.noMatch') : this.t('treeSelect.empty'))
  }

  /** 虚拟模式：切到 vlist 渲染（窗口化）并喂入可见节点 */
  private setupVirtualList(vis: FlatNode[]): void {
    const vlist = this.vlist
    if (!vlist) return
    vlist.hidden = false
    // 行样式注入 vlist shadow（虚拟行在 vlist shadow 内，tree-select 自身样式够不到）
    const vlistRoot = vlist.shadowRoot
    if (vlistRoot && !vlistRoot.querySelector('style[data-oas-tree-select-rows]')) {
      const style = document.createElement('style')
      style.setAttribute('data-oas-tree-select-rows', '')
      style.textContent = VIRTUAL_ROW_STYLE
      vlistRoot.appendChild(style)
    }
    // 视口保持默认可 Tab 聚焦：此前的 removeAttribute 实际不生效（vlist items setter 同步
    // update → syncViewportFocusable 立即加回，select 同款观察项）——且滚动区可聚焦本就是
    // axe scrollable-region-focusable 的正确语义，删掉这行无效代码、订正注释
    vlist.setAttribute('items-role', 'tree')
    vlist.setAttribute('item-role', 'presentation')
    vlist.setAttribute('height', this.getAttr('height', '288'))
    vlist.setAttribute('item-height', this.getAttr('item-height', '36'))
    vlist.items = vis
    this.syncActive()
  }

  private virtualItemHeight(): number {
    const n = Number.parseInt(this.getAttr('item-height', '36'), 10)
    return Number.isNaN(n) || n <= 0 ? 36 : n
  }

  /** 构建一个节点行（缩进线 + 展开按钮/懒加载 spinner + 可选复选框 + 标签），非虚拟与虚拟两路共用 */
  private createNodeRow(
    item: FlatNode,
    index: number,
    container: HTMLElement,
    ctx?: { checked: Set<string>; expanded: Set<string> },
  ): void {
    const { option, depth } = item
    const kids = this.childrenOf(option)
    const hasChildren = !!kids?.length || this.isExpandable(option)
    const expanded = ctx?.expanded ?? this.getExpandedNodes()
    const value = this.valueKeyOf(option)
    const row = document.createElement('div')
    row.className = 'node'
    row.setAttribute('part', 'node')
    row.setAttribute('role', 'treeitem')
    row.setAttribute('aria-level', String(depth + 1))
    row.setAttribute('aria-disabled', String(this.disabledOf(option) ?? false))
    row.setAttribute('data-index', String(index))
    row.id = `tree-opt-${index}` // aria-activedescendant 锚点（shadow 内 id 作用域隔离，无宿主冲突）
    row.style.paddingInlineStart = '8px'
    if (index === this.activeIndex) row.classList.add('active')

    const multiple = this.hasAttr('multiple')
    const checked = ctx?.checked ?? this.internalChecked()
    const isChecked = checked.has(value)
    // 达多选上限后：未勾选行视觉禁用且不可再勾选（已勾选可取消）
    const maxed = multiple && !isChecked && this.maxReached()
    if (maxed) row.setAttribute('aria-disabled', 'true')
    if (multiple) {
      row.setAttribute('aria-selected', String(isChecked))
    } else {
      row.setAttribute('aria-selected', String(this.currentValues().includes(value)))
    }

    // 缩进占位（tree-lines 时渲染为引导竖线，深度即层级）
    for (let i = 0; i < depth; i++) {
      const indent = document.createElement('span')
      indent.className = 'indent'
      indent.setAttribute('aria-hidden', 'true')
      row.appendChild(indent)
    }

    // 展开按钮：懒加载中显示 spinner；可展开节点为可点 button；叶子隐藏占位
    if (this.loadingSet.has(value)) {
      const spinner = document.createElement('span')
      spinner.className = 'toggle-spinner'
      spinner.setAttribute('part', 'spinner')
      spinner.setAttribute('aria-label', this.t('tree.loading'))
      row.appendChild(spinner)
    } else {
      const toggle = document.createElement('button')
      toggle.className = `toggle${hasChildren ? '' : ' leaf'}${expanded.has(value) ? ' open' : ''}`
      toggle.setAttribute('part', 'toggle')
      // RTL 元素级镜像标记：NODE_STYLE 双路注入面板 shadow 与 vlist shadow，:host([data-rtl])
      // 不命中组件宿主——按组件实例 isRtl 打标，两处 shadow 内的 .toggle[data-rtl] 规则据此生效
      toggle.toggleAttribute('data-rtl', isRtl(this))
      if (hasChildren) {
        toggle.setAttribute('aria-label', this.t('tree.expand'))
        toggle.setAttribute('aria-expanded', String(expanded.has(value)))
        toggle.addEventListener('click', (e: MouseEvent) => {
          e.stopPropagation()
          const set = this.getExpandedNodes()
          if (set.has(value)) {
            set.delete(value)
            this.setExpandedNodes(set)
          } else {
            this.expandNode(option, set)
            return
          }
          this.renderTree()
        })
      } else {
        toggle.setAttribute('aria-hidden', 'true')
        toggle.setAttribute('tabindex', '-1')
      }
      toggle.textContent = '›'
      row.appendChild(toggle)
    }

    if (multiple) {
      const check = document.createElement('span')
      check.className = 'check'
      const isHalf = !isChecked && !this.checkStrictlyOn() && halfByDescendant(this.checkCtx(), checked, value)
      check.classList.toggle('checked', isChecked)
      check.classList.toggle('half', isHalf)
      check.textContent = isChecked ? '✓' : isHalf ? '—' : ''
      check.setAttribute('aria-hidden', 'true')
      row.appendChild(check)
      row.addEventListener('click', () => {
        if (this.disabledOf(option) || maxed) return
        this.toggleCheck(option)
        this.afterRowActivated(option, expanded)
      })
    } else {
      row.addEventListener('click', () => {
        if (this.disabledOf(option)) return
        this.commit([value])
        this.afterRowActivated(option, expanded)
      })
    }

    // 标签：template[slot=node] 克隆 + [data-node-label] 绑定，随后派发 oas-node-render 供宿主改写
    const label = document.createElement('span')
    label.className = 'label'
    this.fillNodeLabel(label, option)
    row.appendChild(label)
    container.appendChild(row)
    this.emit('node-render', {
      node: option,
      element: label,
      level: depth + 1,
      expanded: expanded.has(value),
      selected: multiple ? isChecked : this.currentValues().includes(value),
      checked: multiple ? isChecked : false,
    })
  }

  /** expand-trigger='node'：点击父级标签同时展开（选中行为不变） */
  private afterRowActivated(option: TreeOption, expanded: Set<string>): void {
    if (this.getAttr('expand-trigger', 'toggle') !== 'node') return
    if (!this.isExpandable(option)) return
    const value = this.valueKeyOf(option)
    if (expanded.has(value)) return
    this.expandNode(option, expanded)
  }

  /** 节点 label 渲染：template[slot="node"] 克隆 + [data-node-label] 绑定，缺省回落纯文本 */
  private fillNodeLabel(labelEl: HTMLElement, option: TreeOption): void {
    const tpl = this.querySelector('template[slot="node"]')
    if (tpl instanceof HTMLTemplateElement) {
      labelEl.appendChild(this.slotTemplateFragment(tpl))
      const binder = labelEl.querySelector('[data-node-label]')
      if (binder) binder.textContent = this.labelOf(option)
    } else {
      labelEl.textContent = this.labelOf(option)
    }
  }

  private findNode(value: string): TreeOption | undefined {
    return this.valueMap.get(value)
  }

  // ---------- 回显（label / 路径 / cache-data / chip） ----------

  /** 展示 label：树内节点 → show-path 拼路径或自身 label；树外值 → cache-data / label-in-value 预设对象兜底或原文 */
  private displayLabelOf(value: string): string {
    const node = this.valueMap.get(value)
    if (!node) return this.cacheLabels.get(value) ?? this.valueLabels.get(value) ?? value
    if (this.hasAttr('show-path')) return this.pathOf(node)
    return this.labelOf(node)
  }

  /** 节点完整路径（根到自身 label 链，separator 拼接；共享内核 labelPath） */
  private pathOf(node: TreeOption): string {
    return labelPath(this.checkCtx(), this.valueKeyOf(node)).join(this.getAttr('separator', ' / '))
  }

  private syncTrigger(): void {
    if (!this.triggerEl) return
    const placeholder = this.getAttr('placeholder', this.t('treeSelect.placeholder'))
    const valueEl = this.triggerEl.querySelector<HTMLElement>('.value')!
    const values = this.currentValues()
    const disabled = this.injectDisabled()
    this.triggerEl.disabled = disabled

    // 清空按钮：clearable && 有值 && 未禁用 时显示
    const clearBtn = this.shadow.querySelector<HTMLButtonElement>('.clear-btn')
    if (clearBtn) {
      clearBtn.hidden = !(this.hasAttr('clearable') && !disabled && values.length > 0)
      clearBtn.setAttribute('aria-label', this.t('input.clear'))
    }

    if (values.length === 0) {
      valueEl.innerHTML = ''
      const ph = document.createElement('span')
      ph.className = 'placeholder'
      ph.textContent = placeholder
      valueEl.appendChild(ph)
      // aria-label 随展示文案变化：空值 = placeholder，有值 = 当前选中标签（AT 可读名称 + 当前值）
      this.triggerEl.setAttribute('aria-label', placeholder)
      return
    }

    const labels = values.map((v) => this.displayLabelOf(v))

    if (this.hasAttr('multiple')) {
      valueEl.innerHTML = ''
      // max-tag-count：仅显式设置时按数量折叠；未设置时 chip 默认换行展示
      const raw = this.hasAttr('max-tag-count') ? this.intAttr('max-tag-count') : null
      const limit = raw !== null && raw >= 0 ? raw : Number.POSITIVE_INFINITY
      const shown = values.slice(0, limit)
      for (const v of shown) {
        const label = this.displayLabelOf(v)
        const chip = document.createElement('span')
        chip.className = 'chip'
        const labelEl = document.createElement('span')
        labelEl.textContent = label
        const rm = document.createElement('button')
        rm.setAttribute('aria-label', this.t('select.remove', { label }))
        rm.textContent = '×'
        rm.addEventListener('click', (e: MouseEvent) => {
          e.stopPropagation()
          this.removeValue(v)
        })
        chip.append(labelEl, rm)
        valueEl.appendChild(chip)
      }
      // 折叠计数 chip：仅在显式设置 max-tag-count 且有折叠时插入
      if (shown.length < values.length) {
        const plus = document.createElement('span')
        plus.className = 'chip chip-plus'
        plus.textContent = `+${values.length - shown.length}`
        plus.setAttribute('title', labels.slice(shown.length).join(this.t('treeSelect.join')))
        valueEl.appendChild(plus)
      }
      this.triggerEl.setAttribute('aria-label', labels.join(this.t('treeSelect.join')))
    } else {
      const text = labels[0] ?? values[0] ?? ''
      valueEl.textContent = text
      this.triggerEl.setAttribute('aria-label', text)
    }
  }

  // ---------- 键盘高亮增量同步（不重建 DOM） ----------

  /** 虚拟滚动：让 activeIndex 所在项进入视口（设置 scrollTop，vlist 随 scroll 重算窗口）；非虚拟滚 tree 容器 */
  private scrollActiveIntoView(): void {
    const vis = this.visibleFlat()
    if (this.activeIndex < 0 || this.activeIndex >= vis.length) return
    if (this.hasAttr('virtual') && this.vlist && !this.vlist.hidden) {
      const vp = this.vlist.shadowRoot?.querySelector<HTMLElement>('.viewport')
      if (!vp) return
      const ih = this.virtualItemHeight()
      const vh = Number(this.getAttr('height', '288')) || 288
      const top = this.activeIndex * ih
      const cur = vp.scrollTop
      if (top < cur) vp.scrollTop = Math.max(0, top)
      else if (top + ih > cur + vh) vp.scrollTop = Math.max(0, top + ih - vh)
      return
    }
    const wrap = this.treeWrap
    if (!wrap) return
    const row = wrap.querySelector<HTMLElement>(`[data-index="${this.activeIndex}"]`)
    if (!row) return
    const vh = wrap.clientHeight || 288
    const top = row.offsetTop
    if (top < wrap.scrollTop) wrap.scrollTop = top
    else if (top + row.offsetHeight > wrap.scrollTop + vh) {
      wrap.scrollTop = top + row.offsetHeight - vh
    }
  }

  /** 高亮 class + aria-activedescendant 增量同步（虚拟滚动下窗口随 scroll 重算后行内 class 由 createNodeRow 落定） */
  private syncActive(): void {
    const idx = this.activeIndex
    for (const row of this.renderedRows()) {
      const i = Number(row.getAttribute('data-index'))
      row.classList.toggle('active', i === idx)
    }
    this.syncAriaActiveDescendant()
  }

  /** 已渲染的节点行：非虚拟在 tree 容器、虚拟在 vlist shadow（open shadow 可跨根查询） */
  private renderedRows(): HTMLElement[] {
    const out: HTMLElement[] = []
    const wrap = this.shadow.querySelector('.tree')
    if (wrap) out.push(...wrap.querySelectorAll<HTMLElement>('.node[data-index]'))
    const vroot = this.vlist?.shadowRoot
    if (vroot) out.push(...vroot.querySelectorAll<HTMLElement>('.node[data-index]'))
    return out
  }

  // ===== 虚拟模式活动项读屏通道（vlist 内层 shadow 跨树，activedescendant 不被 AT 解析 → live region） =====

  /** 虚拟列表是否正在承载可见节点（loading/空态/非虚拟时 vlist 隐藏，同树 tree 容器可读） */
  private virtualListActive(): boolean {
    // 非受控开合不反射 open 属性——开态读内部 openState（与 combobox 读 attribute 口径不同源），
    // 开态来源作为参数传给共享判定，谓词本体单一实现
    return isVirtualListCarrying(this.openState, this.hasAttr('virtual'), this.vlist)
  }

  private announceActiveInVirtual(): boolean {
    // portal 态面板与触发器异树——activedescendant IDREF 跨 shadow 断链，任何形态都改走
    // live region 播报（原位态维持旧行为：仅虚拟承载需要）——对齐 select/combobox 同名门槛。
    // 无实际节点行（loading 占位 / 空数据 / 过滤无匹配）时守卫直接跳过，不播不存在的内容
    if (!this.virtualListActive() && !this.portalSession) return false
    const vis = this.visibleFlat()
    const item = vis[this.activeIndex]
    if (!item) return false
    this.writeAnnouncement(
      this.t('option.announce', { label: this.labelOf(item.option), index: this.activeIndex + 1, total: vis.length }),
    )
    return true
  }

  /**
   * 开态播报刷新：展开/过滤收缩 / 异步选项晚到导致当前高亮项口径变化时，同步刷新 live region
   * （残留旧项文案会让读屏用户听到已不存在的节点）；列表清空时清空播报防残留。仅在 live region
   * 播报通道（虚拟承载 / portal）生效——原位非虚拟走 activedescendant 同树可读；live 已有文案时
   * 也进入（清空场景需走到写入）。高亮项口径未变（文案相同）时跳过，避免无关属性 update 引发
   * 重复播报（与 update 补播的「每展开周期只播一次」标记互不干扰）。
   */
  private syncOpenAnnouncement(): void {
    if (!this.openState) return
    const live = this.ensureAnnouncer()
    if (!this.virtualListActive() && !this.portalSession && live.textContent === '') return
    const vis = this.visibleFlat()
    const item = vis[this.activeIndex]
    const next = item
      ? this.t('option.announce', {
          label: this.labelOf(item.option),
          index: this.activeIndex + 1,
          total: vis.length,
        })
      : ''
    if (live.textContent === next) return
    this.writeAnnouncement(next)
  }

  /**
   * 写 live region：整段文本替换（aria-atomic）——连按方向键时每项都是一次内容变化，
   * AT 可打断重读；同文案重复先清空再下一拍写入，保证「变化」真实发生。
   * 写回微任务带代次守卫：期间发生更新播报或面板关闭（代次递增）即作废，
   * 防旧文案在「更新文案之后 / 面板关闭之后」写回（旧微任务覆盖新文案 / 幽灵播报）。
   */
  private writeAnnouncement(text: string): void {
    const live = this.ensureAnnouncer()
    const seq = ++this.announceSeq
    if (live.textContent === text) {
      live.textContent = ''
      queueMicrotask(() => {
        if (seq !== this.announceSeq || !this.openState) return
        live.textContent = text
      })
      return
    }
    live.textContent = text
  }

  /** 常驻播报器：bind 时先就位（连接后写入才播报），水合快照缺此节点时补建 */
  private ensureAnnouncer(): HTMLElement {
    if (this.announcerEl?.isConnected) return this.announcerEl
    const existing = this.shadow.querySelector<HTMLElement>('.a11y-live')
    if (existing) {
      this.announcerEl = existing
      return existing
    }
    const live = document.createElement('div')
    live.className = 'a11y-live'
    live.setAttribute('role', 'status')
    live.setAttribute('aria-live', 'polite')
    live.setAttribute('aria-atomic', 'true')
    this.shadow.appendChild(live)
    this.announcerEl = live
    return live
  }

  /** combobox 的 aria-activedescendant 指向高亮行（仅展开时） */
  private syncAriaActiveDescendant(): void {
    if (!this.triggerEl) return
    // portal 态不写 activedescendant：节点行被搬入 body 级宿主，跨 shadow IDREF 不被 AT 解析
    // （悬空引用，axe aria-valid-attr-value 实抓）——对齐 auto-complete/select/combobox 模式。
    // 虚拟承载同理且与 portal 无关：行恒渲染在嵌套 oas-virtual-list 的内层 shadow，即便
    // portal="off" 原位路径 IDREF 也跨树不可解析——高亮播报统一走 live region（announceActiveInVirtual）
    if (!this.openState || this.portalSession || this.virtualListActive() || this.visibleFlat().length === 0) {
      this.triggerEl.removeAttribute('aria-activedescendant')
      return
    }
    this.triggerEl.setAttribute('aria-activedescendant', `tree-opt-${this.activeIndex}`)
  }

  /** label 点击聚焦委托：把焦点交给 shadow 内 trigger（配合 oas-form-item 的 label 点击代理） */
  override focus(options?: FocusOptions): void {
    this.shadow.querySelector<HTMLButtonElement>('.trigger')?.focus(options)
  }
}

// 声明合并：为运行期用 defineProperty 遮蔽定义的 prefix/suffix 兼容属性补类型
export interface OASTreeSelect {
  /** 前缀兼容属性（遮蔽只读 Element.prefix，映射到规范属性 prefix-text） */
  prefix: string
  /** 后缀兼容属性（无 DOM 对应，为对称与 property 通道一并遮蔽，映射到规范属性 suffix-text） */
  suffix: string
}
