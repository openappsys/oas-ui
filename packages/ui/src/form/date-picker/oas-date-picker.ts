import { isImeKeyEvent } from '@oas-ui/core/ime'
import { escapeHtml } from '@oas-ui/core/escape'
import { OASFormElement } from '@oas-ui/core/form-element'
import {
  startOfDay,
  toISODate,
  parseISODate,
  addMonths,
  addYears,
  formatYear,
  formatYearMonth,
  formatToken,
  findDayButton,
  setRovingTab,
  getWeekStart,
  isoWeek,
} from '../calendar/date-grid.js'
import { resolveLocale } from '../../shared/resolve-locale.js'
import {
  formatWeekValue,
  parseWeekValue,
  movePickerGridDate,
  renderPickerMonthGrid,
  isoWeekYear,
} from './picker-grid.js'
import { resolveTimezone, wallClockIn } from './timezone.js'
import { computePosition, getViewportRect, type Placement, type Viewport } from '../../overlay/floating/index.js'
import { resolveDirection, isRtl } from '../../shared/direction.js'
// 注册 oas-bottom-sheet（移动端底部抽屉承载件，需裸 import 保住注册副作用）
import '../../feedback/bottom-sheet/index.js'
import type { OASBottomSheet } from '../../feedback/bottom-sheet/index.js'
import { watchMobileSheetMode } from '../../shared/mobile-sheet.js'
import { mountOverlayPortal, type OverlayPortalSession } from '../../shared/overlay-portal.js'
import { addOutsideDismiss, removeOutsideDismiss } from '../../shared/outside-dismiss.js'
import { devWarn } from '../../shared/dev-warn.js'
// slot 模板双形态克隆（静态 HTML 在 template.content；Vue 等 CSR 直插元素 childNodes）
import { cloneSlotContent } from '../../shared/slot-template.js'
import { normalizeChoice } from '../../shared/choice.js'
import { normalizeSize, THREE_SIZES } from '../../shared/size.js'

type PickerType =
  | 'date'
  | 'daterange'
  | 'month'
  | 'monthrange'
  | 'year'
  | 'yearrange'
  | 'datetime'
  | 'datetimerange'
  | 'week'
  | 'quarter'
type SubPanel = 'days' | 'months'

/** placement 合法取值：12 向（四基向 × start/end 交叉轴对齐） */
const VALID_PLACEMENTS: readonly Placement[] = [
  'top',
  'top-start',
  'top-end',
  'bottom',
  'bottom-start',
  'bottom-end',
  'left',
  'left-start',
  'left-end',
  'right',
  'right-start',
  'right-end',
]

const VALID_TYPES: readonly PickerType[] = [
  'date',
  'daterange',
  'month',
  'monthrange',
  'year',
  'yearrange',
  'datetime',
  'datetimerange',
  'week',
  'quarter',
]

const RANGE_TYPES: ReadonlySet<PickerType> = new Set(['daterange', 'datetimerange', 'monthrange', 'yearrange'])

const VALID_SIZES = THREE_SIZES
const VALID_STATUSES = ['error', 'warning', 'success'] as const

/**
 * 面板 id：combobox 的 `aria-controls` 目标（展开态必填，axe aria-required-attr）。
 * 常量即可——id 在 shadow 根内作用域隔离；面板容器常驻 DOM（只被 class 收起），引用不悬空。
 */
const PANEL_ID = 'oas-date-picker-panel'

function pad(v: number): string {
  return String(v).padStart(2, '0')
}

/** 快捷预设项：value 为静态值（date 为 ISO 字符串，daterange 为 [start, end]），getValue 动态计算 */
interface ShortcutItem {
  label: string
  value?: string | [string, string]
  getValue?: () => Date | [Date, Date]
}

const DEFAULT_FORMAT: Record<string, string> = {
  date: 'yyyy-MM-dd',
  month: 'yyyy-MM',
  datetime: 'yyyy-MM-dd HH:mm:ss',
  daterange: 'yyyy-MM-dd',
  datetimerange: 'yyyy-MM-dd HH:mm:ss',
}

const STYLE = `
 :host {
  display: inline-block;
  position: relative;
  font-family: inherit;
  width: 220px;
  /* 尺寸档内部控高变量（data-size 镜像切换；不占公开 API，外部请用 size 属性） */
  --_ch: var(--oas-control-height-md);
  /* 非范围面板的收窄宽度（月/年/季面板与日网格统一 240；内部变量，不占公开 API） */
  --_dp-narrow-w: 240px;
}
:host([hidden]) {
  display: none;
}
:host([data-size='small']) {
  --_ch: var(--oas-control-height-sm);
}
:host([data-size='large']) {
  --_ch: var(--oas-control-height-lg);
}
.trigger {
  appearance: none;
  box-sizing: border-box;
  width: 100%;
  min-height: var(--_ch);
  padding-block: 0;
  padding-inline-start: var(--oas-space-3);
  padding-inline-end: var(--oas-space-8, 40px);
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
/* ---- size 尺寸档：字号/padding 联动（默认 medium 走基础样式） ---- */
:host([data-size='small']) .trigger {
  font-size: var(--oas-font-size-sm);
  padding-inline-start: var(--oas-space-2);
}
:host([data-size='large']) .trigger {
  font-size: var(--oas-font-size-lg);
  padding-inline-start: var(--oas-space-4);
}
.trigger:hover:not(:disabled) {
  border-color: var(--oas-color-primary);
}
.trigger:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
.trigger[aria-expanded='true'] {
  border-color: var(--oas-color-primary);
}
.trigger:disabled {
  cursor: not-allowed;
  background: var(--oas-color-bg-disabled);
  color: var(--oas-color-text-disabled);
}
.trigger::placeholder {
  color: var(--oas-color-text-secondary);
}
/* readonly：可聚焦可浏览面板，光标不指示可编辑 */
.trigger[readonly] {
  cursor: default;
}
/* ---- status 校验态：success / warning / error（error 兼容宿主 aria-invalid 通道） ---- */
:host([data-status='success']) .trigger {
  border-color: var(--oas-color-success);
}
:host([data-status='success']) .trigger:focus-visible {
  border-color: var(--oas-color-success);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--oas-color-success) 30%, transparent);
}
:host([data-status='success']) .trigger[aria-expanded='true'] {
  border-color: var(--oas-color-success);
}
:host([data-status='warning']) .trigger {
  border-color: var(--oas-color-warning);
}
:host([data-status='warning']) .trigger:focus-visible {
  border-color: var(--oas-color-warning);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--oas-color-warning) 30%, transparent);
}
:host([data-status='warning']) .trigger[aria-expanded='true'] {
  border-color: var(--oas-color-warning);
}
:host([data-status='error']) .trigger {
  border-color: var(--oas-color-danger);
}
:host([data-status='error']) .trigger:focus-visible {
  border-color: var(--oas-color-danger);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--oas-color-danger) 30%, transparent);
}
:host([data-status='error']) .trigger[aria-expanded='true'] {
  border-color: var(--oas-color-danger);
}
:host([aria-invalid='true']) .trigger {
  border-color: var(--oas-color-danger);
}
:host([aria-invalid='true']) .trigger:focus-visible {
  border-color: var(--oas-color-danger);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--oas-color-danger) 30%, transparent);
}
.chevron {
  position: absolute;
  inset-inline-end: var(--oas-space-3);
  top: 50%;
  transform: translateY(-50%);
  color: var(--oas-color-text-secondary);
  pointer-events: none;
  transition: transform var(--oas-transition-fast) var(--oas-ease-out);
}
.trigger[aria-expanded='true'] ~ .chevron,
:host([data-open]) .chevron {
  transform: translateY(-50%) rotate(180deg);
}
.clear-btn {
  position: absolute;
  inset-inline-end: var(--oas-space-7, 30px);
  top: 50%;
  transform: translateY(-50%);
  appearance: none;
  border: none;
  background: transparent;
  padding: 2px;
  margin: 0;
  cursor: pointer;
  color: var(--oas-color-text-secondary);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--oas-radius-sm);
  z-index: 2;
}
/* WCAG 2.5.8 目标尺寸（Minimum）：清除钮 16×16 → 命中区全指针 ≥24×24（::before 透明热区） */
.clear-btn::before {
  content: '';
  position: absolute;
  left: 50%;
  top: 50%;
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
[part='dropdown'] {
  /* fixed + computePosition 锚定 trigger：逃出祖先 overflow 容器（窄工具栏/模态滚动容器），
     不再被裁剪；空间不足自动翻转/右对齐/视口夹取（与 select/combobox 同定位契约） */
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
  padding: var(--oas-space-3);
  display: none;
}
[part='dropdown'].open {
  display: block;
}
/* 移动形态（data-mobile-sheet）：bottom-sheet 底部抽屉承载，dropdown 静态化内嵌
   （容器/手势/安全区由 oas-bottom-sheet 统一承载，不再 fixed 锚定；
   双月/时间区等大面板在抽屉内容区内滚动） */
:host([data-mobile-sheet]) [part='dropdown'] {
  position: static;
  z-index: auto;
  border: none;
  box-shadow: none;
  border-radius: 0;
  padding: var(--oas-space-2);
  top: auto !important;
  left: auto !important;
  max-height: none;
}
/* 双月范围面板收窄：取消 480px 最小宽防窄屏横向溢出，网格在窄屏自然压缩 */
:host([data-mobile-sheet]) [part='panel'].range-panel {
  min-width: 0;
}
/* 单月面板：在抽屉里水平居中 + 加宽到触摸友好（日格对齐触摸目标；窄屏充满、宽屏不稀疏） */
:host([data-mobile-sheet]) [part='panel']:not(.range-panel):not(.shortcuts-left) {
  width: min(100%, 360px);
  margin-inline: auto;
}
/* 范围双月：窄屏堆叠成单列纵向滚动（双列日格太小点不准；移动端范围选择通行形态） */
:host([data-mobile-sheet]) [part='panel'] .range-grids {
  flex-direction: column;
  gap: var(--oas-space-3);
}
:host([data-mobile-sheet]) [part='panel'] .range-grid {
  flex: none;
  width: 100%;
}
:host([data-mobile-sheet]) [part='panel'] .range-grid + .range-grid {
  padding-inline-start: 0;
  border-inline-start: none;
  border-top: 1px solid var(--oas-color-border);
  padding-top: var(--oas-space-3);
}
/* 日格触控目标抬升：移动形态（抽屉内）日格最小尺寸对齐触摸目标 token
   （--oas-touch-target-min，theme 默认 44px；字号同步升档保持触屏可读），
   PC 基础高度不受影响；抽屉内容区 overflow-y 滚动承载加高后的网格 */
:host([data-mobile-sheet]) [part='grid'] .day {
  min-height: var(--oas-touch-target-min, 44px);
  min-width: var(--oas-touch-target-min, 44px);
  font-size: var(--oas-font-size-md);
}
[part='panel'] {
  min-width: 240px;
}
/* 非范围面板收窄到与日网格同宽：月/年网格的 fr 轨道在 shrink-to-fit 容器里会塌缩到内容宽、
   把面板撑宽并在右侧留大片空白（实测 month 面板 378→240 后右侧空白归零）。 */
[part='panel']:not(.range-panel) {
  width: var(--_dp-narrow-w);
}
[part='panel'].range-panel {
  min-width: 480px;
}
/* 范围面板两栏均分（原先按内容宽排布，右侧留白） */
[part='panel'] .range-grid {
  flex: 1;
  min-width: 0;
}
[part='panel'] .panel-body {
  min-width: 0;
}
[part='panel'] .header {
  display: flex;
  align-items: center;
  gap: var(--oas-space-1);
  margin-bottom: var(--oas-space-2);
}
[part='panel'] .header button,
[part='panel'] .header .title {
  appearance: none;
  border: none;
  background: transparent;
  font-family: inherit;
  color: var(--oas-color-text-primary);
  border-radius: var(--oas-radius-sm);
  font-size: var(--oas-font-size-md);
  height: var(--oas-control-height-md);
  min-width: var(--oas-control-height-md);
  padding: 0 var(--oas-space-1);
}
[part='panel'] .header button {
  cursor: pointer;
}
[part='panel'] .header button:hover:not(:disabled) {
  background: var(--oas-color-bg-hover);
}
[part='panel'] .header button:focus-visible {
  outline: 2px solid var(--oas-color-primary);
  outline-offset: -2px;
}
[part='panel'] .header button:disabled {
  color: var(--oas-color-text-disabled);
  cursor: not-allowed;
}
[part='panel'] .title {
  flex: 1;
  text-align: center;
  font-weight: 500;
  white-space: nowrap;
}
/* ---- caption 下拉（caption-layout=dropdown：标题位换月/年两个 select，dob 远年快速跳转） ---- */
[part='panel'] .caption {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--oas-space-1);
}
[part='panel'] .caption-select {
  /* 保留原生 select 外观（UA 下拉箭头做可下拉指示），仅去除边框/底色融入面板头 */
  border: none;
  background: transparent;
  font-family: inherit;
  color: var(--oas-color-text-primary);
  border-radius: var(--oas-radius-sm);
  font-size: var(--oas-font-size-md);
  font-weight: 500;
  height: var(--oas-control-height-md);
  max-width: 96px;
  padding: 0 var(--oas-space-1);
  cursor: pointer;
}
[part='panel'] .caption-select:hover:not(:disabled) {
  background: var(--oas-color-bg-hover);
}
[part='panel'] .caption-select:focus-visible {
  outline: 2px solid var(--oas-color-primary);
  outline-offset: -2px;
}
[part='grid'] .weekdays,
[part='grid'] .week {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
}
[part='grid'].has-week-number .weekdays,
[part='grid'].has-week-number .week {
  grid-template-columns: 1.4fr repeat(7, 1fr);
}
[part='grid'] .weekday,
[part='grid'] .week-number {
  display: flex;
  align-items: center;
  justify-content: center;
  height: var(--oas-control-height-md);
  font-size: var(--oas-font-size-xs);
  color: var(--oas-color-text-secondary);
}
[part='grid'] .day {
  appearance: none;
  border: none;
  background: transparent;
  position: relative;
  width: 100%;
  height: var(--oas-control-height-md);
  border-radius: var(--oas-radius-sm);
  font-size: var(--oas-font-size-sm);
  font-family: inherit;
  color: var(--oas-color-text-primary);
  cursor: pointer;
}
/* 自定义单元格标记点：宿主经 oas-cell-render 追加 <span class="cell-dot"> 即可获得可见标记 */
[part='grid'] .day .cell-dot {
  position: absolute;
  bottom: 2px;
  left: 50%;
  transform: translateX(-50%);
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--oas-color-danger);
}
[part='grid'] .day:hover:not(.disabled) {
  background: var(--oas-color-bg-hover);
}
[part='grid'] .day:focus-visible {
  outline: 2px solid var(--oas-color-primary);
  outline-offset: -2px;
}
[part='grid'] .day.today {
  box-shadow: inset 0 0 0 1px var(--oas-color-primary);
}
[part='grid'] .day.selected {
  background: var(--oas-color-primary);
  color: var(--oas-color-bg);
}
[part='grid'] .day.selected:hover {
  background: var(--oas-color-primary-hover);
}
[part='grid'] .day.disabled {
  color: var(--oas-color-text-disabled);
  cursor: not-allowed;
}
[part='grid'] .day.outside {
  color: var(--oas-color-text-disabled);
}
[part='grid'] .day.range-start,
[part='grid'] .day.range-end {
  background: var(--oas-color-primary);
  color: var(--oas-color-bg);
  border-radius: var(--oas-radius-sm);
}
[part='grid'] .day.in-range {
  background: color-mix(in srgb, var(--oas-color-primary) 18%, transparent);
  border-radius: 0;
}
[part='grid'] .day.disabled.selected {
  background: var(--oas-color-bg-disabled);
  color: var(--oas-color-text-disabled);
  box-shadow: none;
}
[part='panel'] .months,
[part='panel'] .years {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: var(--oas-space-1);
}
/* 非范围时显式等于面板宽：网格宽度确定后 fr 轨道才会均分；否则轨道塌缩到内容宽、右侧留白 */
[part='panel']:not(.range-panel):not(.shortcuts-left) .months,
[part='panel']:not(.range-panel):not(.shortcuts-left) .years {
  width: var(--_dp-narrow-w);
}
[part='panel'] .quarters {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: var(--oas-space-1);
}
[part='panel'] .month-cell,
[part='panel'] .year-cell,
[part='panel'] .quarter-cell {
  appearance: none;
  border: none;
  background: transparent;
  height: var(--oas-control-height-lg);
  border-radius: var(--oas-radius-sm);
  font-size: var(--oas-font-size-sm);
  font-family: inherit;
  color: var(--oas-color-text-primary);
  cursor: pointer;
}
[part='panel'] .month-cell:hover:not(.disabled),
[part='panel'] .year-cell:hover:not(.disabled),
[part='panel'] .quarter-cell:hover:not(.disabled) {
  background: var(--oas-color-bg-hover);
}
[part='panel'] .month-cell:focus-visible,
[part='panel'] .year-cell:focus-visible,
[part='panel'] .quarter-cell:focus-visible {
  outline: 2px solid var(--oas-color-primary);
  outline-offset: -2px;
}
[part='panel'] .month-cell.selected,
[part='panel'] .year-cell.selected,
[part='panel'] .quarter-cell.selected {
  background: var(--oas-color-primary);
  color: var(--oas-color-bg);
}
[part='panel'] .month-cell.disabled,
[part='panel'] .year-cell.disabled,
[part='panel'] .quarter-cell.disabled {
  color: var(--oas-color-text-disabled);
  cursor: not-allowed;
}
[part='panel'] .month-cell.range-start,
[part='panel'] .month-cell.range-end,
[part='panel'] .year-cell.range-start,
[part='panel'] .year-cell.range-end {
  background: var(--oas-color-primary);
  color: var(--oas-color-bg);
}
[part='panel'] .month-cell.in-range,
[part='panel'] .year-cell.in-range {
  background: color-mix(in srgb, var(--oas-color-primary) 18%, transparent);
}
[part='panel'] .range-grids {
  display: flex;
  gap: var(--oas-space-4);
}
[part='panel'] .range-grid + .range-grid {
  border-inline-start: 1px solid var(--oas-color-border);
  padding-inline-start: var(--oas-space-4);
}
[part='panel'] .time-section {
  display: flex;
  gap: var(--oas-space-1);
  margin-top: var(--oas-space-3);
  padding-top: var(--oas-space-2);
  border-top: 1px solid var(--oas-color-border);
}
[part='panel'] .time-sections {
  display: flex;
  gap: var(--oas-space-4);
  margin-top: var(--oas-space-3);
  padding-top: var(--oas-space-2);
  border-top: 1px solid var(--oas-color-border);
}
[part='panel'] .time-sections .time-section {
  flex: 1;
  margin: 0;
  padding: 0;
  border: none;
}
.time-col {
  flex: 1;
  max-height: 140px;
  overflow-y: auto;
}
.time-option {
  appearance: none;
  display: block;
  width: 100%;
  border: none;
  background: transparent;
  padding: var(--oas-space-1) 0;
  text-align: center;
  font-size: var(--oas-font-size-md);
  font-family: inherit;
  color: var(--oas-color-text-primary);
  cursor: pointer;
  border-radius: var(--oas-radius-sm);
}
.time-option:hover {
  background: var(--oas-color-bg-hover);
}
.time-option.selected {
  background: var(--oas-color-primary);
  color: var(--oas-color-bg);
}
[part='panel'] .footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: var(--oas-space-2);
  padding-top: var(--oas-space-2);
  border-top: 1px solid var(--oas-color-border);
}
[part='panel'] .footer button {
  appearance: none;
  border: none;
  background: transparent;
  font-family: inherit;
  font-size: var(--oas-font-size-sm);
  cursor: pointer;
  color: var(--oas-color-primary);
  border-radius: var(--oas-radius-sm);
  padding: var(--oas-space-1) var(--oas-space-2);
}
[part='panel'] .footer button:hover {
  background: var(--oas-color-bg-hover);
  color: var(--oas-color-primary-hover);
}
[part='panel'] .footer .confirm {
  background: var(--oas-color-primary);
  color: var(--oas-color-bg);
}
[part='panel'] .footer .confirm:hover {
  background: var(--oas-color-primary-hover);
  color: var(--oas-color-bg);
}
[part='panel'] .shortcuts {
  display: flex;
  flex-wrap: wrap;
  gap: var(--oas-space-1);
  margin-bottom: var(--oas-space-2);
  padding-bottom: var(--oas-space-2);
  border-bottom: 1px solid var(--oas-color-border);
}
[part='panel'] .shortcut {
  appearance: none;
  border: 1px solid var(--oas-color-border);
  background: var(--oas-color-bg);
  font-family: inherit;
  font-size: var(--oas-font-size-sm);
  color: var(--oas-color-text-secondary);
  border-radius: var(--oas-radius-sm);
  padding: var(--oas-space-1) var(--oas-space-2);
  cursor: pointer;
  transition: color var(--oas-transition-fast) var(--oas-ease-out),
    border-color var(--oas-transition-fast) var(--oas-ease-out),
    background var(--oas-transition-fast) var(--oas-ease-out);
}
[part='panel'] .shortcut:hover:not(:disabled) {
  border-color: var(--oas-color-primary);
  color: var(--oas-color-primary);
}
/* 范围预设端点命中 min/max/disabled-date：置灰不可点（跟随 disabled 属性渲染；token 链带暗色变体） */
[part='panel'] .shortcut:disabled {
  color: var(--oas-color-text-disabled);
  border-color: var(--oas-color-border);
  background: var(--oas-color-bg-disabled);
  cursor: not-allowed;
}
[part='panel'] .shortcut:focus-visible {
  outline: 2px solid var(--oas-color-primary);
  outline-offset: -2px;
}
/* ---- shortcuts-position=left：预设改侧栏（纵向，分隔线换到行内末），面板横向布局 ---- */
.panel.shortcuts-left {
  display: flex;
  gap: var(--oas-space-3);
  align-items: stretch;
}
.panel.shortcuts-left .shortcuts {
  flex-direction: column;
  align-items: stretch;
  flex-wrap: nowrap;
  min-width: 96px;
  margin: 0;
  padding-block: 0;
  padding-inline-end: var(--oas-space-3);
  border-bottom: none;
  border-inline-end: 1px solid var(--oas-color-border);
}
.panel.shortcuts-left .panel-body {
  flex: 1;
}
/* ---- prefix-icon / suffix-icon 插槽（触发器内绝对定位；装饰位 pointer-events:none，
     点击穿透到 trigger 开面板）；定位一律逻辑属性（RTL 镜像自动跟随） ---- */
.affix-icon {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--oas-color-text-secondary);
  pointer-events: none;
  z-index: 1;
}
.affix-icon.prefix-icon {
  inset-inline-start: var(--oas-space-3);
}
.affix-icon.suffix-icon {
  inset-inline-end: var(--oas-space-8, 40px);
}
.affix-icon[hidden] {
  display: none;
}
/* 分发图标后 trigger 文本让位（源序置于 size 档规则之后，同特异性下后者生效） */
.picker .trigger.has-prefix {
  padding-inline-start: var(--oas-space-8, 40px);
}
.picker .trigger.has-suffix {
  padding-inline-end: calc(var(--oas-space-8, 40px) + var(--oas-space-4));
}

@media (forced-colors: active) {
  /* 强制色下 box-shadow 被 UA 弃用：焦点环回退系统色实线 outline（WCAG 2.4.7） */
  .trigger:focus-visible,
  .clear-btn:focus-visible {
    outline: 1px solid CanvasText;
    outline-offset: 1px;
    box-shadow: none;
  }
}
`

interface RangeState {
  start: Date | null
  end: Date | null
}

interface TimeParts {
  h: number
  m: number
  s: number
}

export class OASDatePicker extends OASFormElement {
  /** 原生表单集成（label for / FormData / reset / fieldset disabled）；沿静态原型链已可继承，显式声明便于阅读与检索 */
  static override formAssociated = true

  static override get observedAttributes(): string[] {
    return [
      'value',
      'format',
      'type',
      'min',
      'max',
      'disabled',
      'placeholder',
      'multiple',
      'placement',
      'disabled-skip',
      'clearable',
      'separator',
      'default-time',
      'size',
      'status',
      'readonly',
      'open',
      'portal',
      'unlink-panels',
      'default-value',
      'shortcuts-position',
      // 范围快捷区间预设（声明式 JSON 通道，opt-in；仅范围类型生效，见 rangePresetItems）
      'ranges',
      'show-week-number',
      'first-day-of-week',
      // 面板标题形态：buttons（默认，标题按钮切月面板）/ dropdown（月/年下拉快速跳转，dob 场景）
      'caption-layout',
      // 时区锚点：「今天」锚点、面板当天高亮、快捷预设时刻解析按指定 IANA 时区（缺省 local）
      'timezone',
      // 表单关联通道：required 驱动原生校验链（valueMissing）；name 变化需重同步范围/多选 FormData 的 entry key
      'name',
      'required',
    ]
  }

  private triggerEl: HTMLInputElement | null = null
  private dropdown: HTMLElement | null = null
  /** portal 会话：默认开启——面板移入 body 级宿主，规避捕获祖先的 fixed 包含块改写；`portal="off"` 回退原位 */
  private portalSession: OverlayPortalSession | null = null
  private panel: HTMLElement | null = null
  /** 移动端底部抽屉承载件（oas-bottom-sheet；PC 形态 passive 透传） */
  private sheetEl: OASBottomSheet | null = null
  private openState = false
  /** 展开态下面板是否已完成 open() 式状态初始化（防止 update 重入 boot） */
  private viewDate: Date = startOfDay(new Date())
  /** unlink-panels 时第二面板独立锚（linked 模式恒由 viewDate 派生） */
  private viewDate2: Date = startOfDay(new Date())
  private focusDate: Date | null = null
  private subPanel: SubPanel = 'days'
  private pendingDate: Date | null = null
  private time: TimeParts = { h: 0, m: 0, s: 0 }
  private time2: TimeParts = { h: 0, m: 0, s: 0 }
  private range: RangeState = { start: null, end: null }
  private previewEnd: Date | null = null
  private _shortcuts: ShortcutItem[] | null = null
  private _disabledDate: ((d: Date) => boolean) | null = null
  /** ranges 属性解析缓存键：属性串 + 端点类型（type 运行时切换后按新精度重解析） */
  private rangesCacheKey: string | null = null
  /** ranges 解析结果（undefined = 当前键尚未解析；null = 属性非法或清洗后为空，回落既有预设通道） */
  private rangesCache: ShortcutItem[] | null | undefined = undefined
  /** ranges 非法告警去重（实例级，只提示一次防 update 刷屏） */
  private rangesWarned = false
  /** 非法 placement 仅告警一次（滚动/resize 重定位不重复刷屏） */
  private placementWarned = false
  /** 非法 timezone 仅告警一次 */
  private timezoneWarned = false
  /** 手输中标记：update 不回写 input.value 打断输入 */
  private typing = false
  /** 焦点在组件内（trigger/面板网格任一）：内部转移不派发 oas-focus/oas-blur */
  private focusWithin = false
  /** aria-invalid 由 status=error 设置的所有权标志（清理时只移除自己设置的） */
  private invalidByStatus = false
  /** 初始值基线（form.reset 恢复目标）：初始渲染/受控写入跟随 value 属性刷新（存原始串；范围/多选为 JSON 串，无值为 null） */
  private initialValue: string | null = null
  /** 用户交互脏标记（对齐原生 dirty 语义）：置位后基线冻结，reset 恢复基线并清脏 */
  private valueDirty = false

  /** @apiProperty 快捷预设数组（对象数组无法用 attribute 表达，赋值即重渲面板） */
  get shortcuts(): ShortcutItem[] | null {
    return this._shortcuts
  }

  set shortcuts(items: ShortcutItem[] | null) {
    this._shortcuts = items
    if (this.isConnected) this.update()
  }

  /** @apiProperty 禁用日期回调（回调无法用 attribute 表达；置 null 恢复全部可选） */
  get disabledDate(): ((d: Date) => boolean) | null {
    return this._disabledDate
  }

  set disabledDate(fn: ((d: Date) => boolean) | null) {
    this._disabledDate = fn
    if (this.isConnected) this.update()
  }

  /**
   * 受控 open：属性即真相——在场=展开、移除=收起。宿主手势只派发
   * oas-open-change 通知宿主，由宿主决定是否增删属性，组件不强制写回；
   * 宿主自己写属性吸收状态时不回派事件（host 已知，避免双向绑定回环）。
   */
  override attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null): void {
    if (name === 'open' && oldValue !== newValue && this.hasRendered) {
      if (newValue !== null && !this.openState) {
        this.bootPanel(false)
      } else if (newValue === null && this.openState) {
        this.closeSync()
      }
    }
    super.attributeChangedCallback(name, oldValue, newValue)
  }

  private get pickerType(): PickerType {
    const t = this.getAttr('type', 'date')
    return (VALID_TYPES as readonly string[]).includes(t) ? (t as PickerType) : 'date'
  }

  private isRangeType(): boolean {
    return RANGE_TYPES.has(this.pickerType)
  }

  /** 范围手输的端点类型：range 的日期/时间/月/年精度分别复用单值解析 */
  private rangeEndpointType(): PickerType {
    switch (this.pickerType) {
      case 'datetimerange':
        return 'datetime'
      case 'monthrange':
        return 'month'
      case 'yearrange':
        return 'year'
      default:
        return 'date'
    }
  }

  /** multiple 仅在 date 类型下生效（daterange 忽略，走范围语义） */
  private isMultiple(): boolean {
    return this.hasAttr('multiple') && this.pickerType === 'date'
  }

  /** 手输通道开放形态：单值 + 范围（multiple 仍是只读回显） */
  private isEditableType(): boolean {
    return !this.isMultiple()
  }

  private currentFormat(): string {
    return this.getAttr('format', '') || (DEFAULT_FORMAT[this.pickerType] ?? 'yyyy-MM-dd')
  }

  /** 生效周起始：first-day-of-week 覆写（0-6）> locale 推导 */
  private effectiveWeekStart(): number {
    const raw = this.getAttr('first-day-of-week', '')
    if (/^[0-6]$/.test(raw)) return Number(raw)
    return getWeekStart(resolveLocale(this))
  }

  /** 生效时区（IANA 名）；缺省返回 null（宿主本地），非法回落本地并仅告警一次 */
  private effectiveTimezone(): string | null {
    const raw = this.getAttr('timezone', '')
    if (!raw.trim()) return null
    const tz = resolveTimezone(raw)
    if (!tz && !this.timezoneWarned) {
      this.timezoneWarned = true
      devWarn(`[oas-date-picker] 非法 timezone "${raw}"，已回落宿主本地时区`)
    }
    return tz
  }

  /** 生效时区下的「今天」墙钟（本地 Date 装载目标时区分量），供锚点/当天高亮/快捷预设使用 */
  private nowInZone(): Date {
    return wallClockIn(this.effectiveTimezone())
  }

  /** 纯函数：SSR 快照与客户端渲染共用同一份模板，保证两路径结构严格一致（快照不含弹出面板内容） */
  private template(): string {
    return `
      <style>${STYLE}</style>
      <div class="picker" part="picker">
        <span class="affix-icon prefix-icon" part="prefix-icon" hidden><slot name="prefix-icon"></slot></span>
        <input class="trigger" part="trigger" type="text" role="combobox"
          aria-haspopup="dialog" aria-expanded="false" aria-controls="${PANEL_ID}" autocomplete="off" spellcheck="false" />
        <button class="clear-btn" part="clear" type="button" hidden aria-label="">
          <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
            <path d="M4 4 L12 12 M12 4 L4 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
          </svg>
        </button>
        <svg class="chevron" width="12" height="12" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
          <path d="M4 6 L8 10 L12 6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
        <span class="affix-icon suffix-icon" part="suffix-icon" hidden><slot name="suffix-icon"></slot></span>
        <oas-bottom-sheet part="sheet" passive portal="off">
          <div class="dropdown" part="dropdown">
            <div class="panel" part="panel" id="${PANEL_ID}"></div>
          </div>
        </oas-bottom-sheet>
      </div>
    `
  }

  /** 缓存节点引用 + 绑定触发器/面板/外部点击事件（render 与水合路径共用） */
  /**
   * 视口 resize / 祖先滚动重定位（类字段引用：addEventListener 规范去重 + onReconnect 幂等重挂）。
   * 仅展开态有意义（收起时 positionDropdown 无操作）；capture 捕获滚动以覆盖任何可滚动祖先。
   */
  private repositionOnViewportChange = (): void => {
    if (this.openState) this.positionDropdown()
  }

  /** 断开重连重绑（core onReconnect 钩子）：window resize/scroll 监听 cleanup 摘除后恢复
      （类字段引用，重挂不叠）；展开态下缩放/滚动面板跟随重定位不失效 */
  protected override onReconnect(): void {
    window.addEventListener('resize', this.repositionOnViewportChange)
    this.onCleanup(() => window.removeEventListener('resize', this.repositionOnViewportChange))
    window.addEventListener('scroll', this.repositionOnViewportChange, true)
    this.onCleanup(() => window.removeEventListener('scroll', this.repositionOnViewportChange, true))
    // 重连补挂 visualViewport 跟随并登记清理（cleanup 已在断连时清空，下次断连据此摘除）
    window.visualViewport?.addEventListener('resize', this.repositionOnViewportChange)
    this.onCleanup(() => window.visualViewport?.removeEventListener('resize', this.repositionOnViewportChange))
    window.visualViewport?.addEventListener('scroll', this.repositionOnViewportChange)
    this.onCleanup(() => window.visualViewport?.removeEventListener('scroll', this.repositionOnViewportChange))
    // watchMobileSheetMode 重挂（bind 注册一次、cleanup dispose、update 路径不重挂——
    // 重连后移动断点切换失效（交叉审漏挂实抓）；onCleanup 注册幂等（dispose 重复调用无害）
    this.onCleanup(watchMobileSheetMode(() => this.resyncMobileMode()))
    // 开态断连重连：onCleanup 摘掉了外点/Tab 兜底并销毁 portal 会话，openState 仍为 true 时
    // update 只走 renderPanel(false) 不重走 syncDropdown——这里显式恢复（外点/Tab/portal 重建）
    if (this.openState) this.syncDropdown()
  }

  private bind(): void {
    this.triggerEl = this.shadow.querySelector<HTMLInputElement>('[part="trigger"]')
    this.dropdown = this.shadow.querySelector<HTMLElement>('[part="dropdown"]')
    this.panel = this.shadow.querySelector<HTMLElement>('[part="panel"]')
    // 面板可达性锚点（幂等补齐）：水合接管旧快照时模板不重建，id/aria-controls 由这里兜底
    this.panel?.setAttribute('id', PANEL_ID)
    this.triggerEl?.setAttribute('aria-controls', PANEL_ID)
    // 移动端底部抽屉承载件：oas-close（下滑/backdrop/Esc）→ 同步收起
    this.sheetEl = this.shadow.querySelector<OASBottomSheet>('oas-bottom-sheet')
    this.sheetEl?.addEventListener('oas-close', () => this.requestOpen(false))
    this.triggerEl?.addEventListener('click', () => this.toggle())
    this.triggerEl?.addEventListener('keydown', (e) => this.handleTriggerKey(e as KeyboardEvent))
    // 手输通道：键入置 typing 标记（update 不回写显示），失焦解析合法提交 / 非法回退
    this.triggerEl?.addEventListener('input', () => {
      this.typing = true
    })
    this.triggerEl?.addEventListener('blur', () => this.commitTyped())
    // 清除钮：阻止默认失焦（避免先触发 blur 提交）再清空
    const clearBtn = this.shadow.querySelector<HTMLButtonElement>('[part="clear"]')
    clearBtn?.addEventListener('mousedown', (e) => e.preventDefault())
    // 键盘激活标记：Enter/Space 触发 click 前先置位，清空后把焦点交还 trigger（鼠标路径不抢焦点，避免移动端弹键盘）
    let clearViaKeyboard = false
    clearBtn?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') clearViaKeyboard = true
    })
    clearBtn?.addEventListener('click', (e) => {
      e.stopPropagation()
      const viaKeyboard = clearViaKeyboard
      clearViaKeyboard = false
      this.clearValue()
      if (viaKeyboard) this.triggerEl?.focus()
    })
    // 面板内点击永不触发「外部点击关闭」：面板交互会重渲 DOM，
    // happy-dom 中已分离节点 composedPath 不完整，需显式阻断冒泡
    this.dropdown?.addEventListener('click', (e) => e.stopPropagation())
    // prefix-icon / suffix-icon 插槽：分发内容增删时同步 affix 显隐与 trigger 让位
    for (const name of ['prefix-icon', 'suffix-icon'] as const) {
      this.shadow
        .querySelector<HTMLSlotElement>(`slot[name="${name}"]`)
        ?.addEventListener('slotchange', () => this.syncAffixes())
    }
    this.dropdown?.addEventListener('keydown', (e) => {
      const ke = e as KeyboardEvent
      if (ke.key === 'Escape' && this.openState) {
        // IME 组合中的 Esc 用于取消组词，不收起面板
        if (isImeKeyEvent(ke)) return
        // 开态真实收起即消费：preventDefault + stopPropagation（事件不再传给底层 modal/drawer）
        ke.preventDefault()
        ke.stopPropagation()
        this.revertInput()
        this.requestOpen(false)
        // 焦点还到触发器（对照 select/cascader 同款）：不还焦则以 display:none 内节点
        // 为起点算 Tab 目标会落 body，且 AT 焦点丢失（与 trigger 上 Esc 分支同口径补齐）
        this.triggerEl?.focus()
      }
    })
    // 焦点事件：组件整体获得/失去焦点派发 oas-focus / oas-blur
    //（trigger ↔ 面板网格的组件内转移不误报，离开组件才 blur）
    const wrapper = this.shadow.querySelector<HTMLElement>('.picker')
    wrapper?.addEventListener('focusin', () => {
      if (this.focusWithin) return
      this.focusWithin = true
      this.emit('focus')
    })
    wrapper?.addEventListener('focusout', (e) => {
      if (!this.focusWithin) return
      const related = (e as FocusEvent).relatedTarget
      if (related instanceof Node && wrapper.contains(related)) return
      this.focusWithin = false
      this.emit('blur')
    })
    this.onCleanup(() => {
      removeOutsideDismiss(this.handleOutsideClick)
      document.removeEventListener('keydown', this.handleDocTabKey, true)
    })
    // 视口 resize / 祖先滚动时重定位（仅展开态有意义）；capture 捕获滚动以覆盖任何可滚动祖先
    window.addEventListener('resize', this.repositionOnViewportChange)
    this.onCleanup(() => window.removeEventListener('resize', this.repositionOnViewportChange))
    window.addEventListener('scroll', this.repositionOnViewportChange, true)
    this.onCleanup(() => window.removeEventListener('scroll', this.repositionOnViewportChange, true))
    // visualViewport 双事件：软键盘/捏合缩放推移可视带（offsetTop/height 变）时窗口 scroll/resize 不触发，面板据此重定位
    window.visualViewport?.addEventListener('resize', this.repositionOnViewportChange)
    this.onCleanup(() => window.visualViewport?.removeEventListener('resize', this.repositionOnViewportChange))
    window.visualViewport?.addEventListener('scroll', this.repositionOnViewportChange)
    this.onCleanup(() => window.visualViewport?.removeEventListener('scroll', this.repositionOnViewportChange))
    // 视口/指针形态变化（窗口缩放、横竖屏、设备仿真切换）时重判定移动/PC 形态——
    // 否则形态冻结在上次 update 的结果（PC↔mobile 切换不重判定、强刷才对）
    this.onCleanup(watchMobileSheetMode(() => this.resyncMobileMode()))
  }

  protected override render(): void {
    this.shadow.innerHTML = this.template()
    this.bind()
    this.update()
  }

  /** 真水合：校验 SSR 快照结构（trigger/dropdown/panel/bottom-sheet 存在）后直接接管，跳过 shadow 重建 */
  protected override hydrate(): boolean {
    if (!this.shadow.querySelector('[part="trigger"]')) return false
    if (!this.shadow.querySelector('[part="dropdown"]')) return false
    if (!this.shadow.querySelector('[part="panel"]')) return false
    const sheet = this.shadow.querySelector('oas-bottom-sheet')
    if (!sheet) return false
    // M-3 加固：旧版 @oas-ui/ssr 预生成的快照内嵌 sheet 无 portal="off"（旧模板形态）——
    // 新 runtime 接管会把移动承载件 portal 化（slot 桥接把 dropdown 物理搬出 shadow）。
    // 不符即回退全量 render（SSR/SSG 随包升级重生成，一次性成本）
    if (sheet.getAttribute('portal') !== 'off') return false
    this.bind()
    return true
  }

  override disconnectedCallback(): void {
    // open 态断连回收 portal 会话（不留孤儿宿主）
    this.portalSession?.destroy()
    this.portalSession = null
    // onReconnect 重挂的外点/Tab 兜底监听无 cleanup 登记位（重连 → 再断连净泄漏）——幂等摘除
    removeOutsideDismiss(this.handleOutsideClick)
    document.removeEventListener('keydown', this.handleDocTabKey, true)
    super.disconnectedCallback()
  }

  protected override update(): void {
    // 移动形态同步：coarse pointer（触屏）或窄视口（<768px）→ bottom-sheet 底部抽屉承载
    this.syncMobileMode()
    this.syncSizeStatus()
    this.syncTrigger()
    this.syncAffixes()
    // 初始 open 属性（upgrade 前的属性通知被基类吞掉）：挂载即展开，不抢焦点
    if (this.shouldBootOpen()) this.bootPanel(false)
    if (this.openState) this.renderPanel(false)
    // form.reset 基线：初始渲染/受控写入（非用户交互的属性变化）跟随 value 属性刷新；
    // 用户交互置脏后基线冻结（与原生 dirty checkedness 同思路）
    if (!this.valueDirty) this.initialValue = this.getAttribute('value')
    // 原生表单数据 + 校验链同步（form-associated；无 name 浏览器自动不提交）
    this.syncFormValue()
    this.syncValidity()
  }

  /** 受控 open 属性已声明但内部尚未展开：挂载/更新时需要补一次开面板 */
  private shouldBootOpen(): boolean {
    if (!this.hasAttribute('open')) return false
    return !this.openState
  }

  // ---- 开合（受控 open / oas-open-change） ----

  private toggle(): void {
    if (this.injectDisabled()) return
    this.requestOpen(!this.openState)
  }

  /** 展开/收起请求统一入口：受控（open 属性在场）只派发事件；非受控直接应用并派发 */
  private requestOpen(next: boolean): void {
    if (this.hasAttribute('open')) {
      this.emit('open-change', { open: next })
      return
    }
    if (next) {
      if (this.openState) return
      this.bootPanel(true)
      this.emit('open-change', { open: true })
      return
    }
    if (!this.openState) return
    this.closeSync()
    this.emit('open-change', { open: false })
  }

  /** 展开态初始化：按类型锚定视图/范围/时间，渲染面板（焦点进网格仅手势展开时） */
  private bootPanel(focusNow: boolean): void {
    const t = this.pickerType
    const today = startOfDay(this.nowInZone())
    const multi = this.isMultiple()
    const sel = multi ? (this.selectedAnchorArray().at(-1) ?? null) : this.parseValueAnchor(this.getAttr('value', ''))
    this.subPanel = 'days'
    this.focusDate = sel ?? null
    const def = this.parseValueAnchor(this.getAttr('default-value', ''))
    if (this.isRangeType()) {
      const r = this.parseRange()
      this.range = r
      this.previewEnd = null
      const anchor = r.start ?? def ?? today
      this.viewDate = this.monthAnchor(anchor)
      // 每次展开重置第二栏为第一栏的下一单元（unlink 模式下后续导航再独立）
      this.viewDate2 = this.nextUnit(this.viewDate)
      if (t === 'datetimerange') {
        // 值端点已带时刻 → 面板跟随；缺时间部分/空值 → 补 default-time（缺省惯例 00:00:00/23:59:59）。
        // 注意 parseRange 对端点做 startOfDay 归一，此处须用 parseISODate 直读端点时刻
        const [dStart, dEnd] = this.defaultTimeRange()
        const endpoints = this.rawRangeEndpoints()
        const hasTime = (s: string | undefined): boolean => !!s && /[T ]\d{1,2}:\d{2}/.test(s)
        const endpointOf = (idx: 0 | 1): Date | null => parseISODate(endpoints?.[idx] ?? '')
        const startD = endpointOf(0)
        const endD = endpointOf(1)
        this.time = hasTime(endpoints?.[0]) && startD ? this.timeOf(startD) : dStart
        this.time2 = hasTime(endpoints?.[1]) && endD ? this.timeOf(endD) : dEnd
      }
    } else {
      this.viewDate = this.monthAnchor(sel ?? def ?? today)
      if (t === 'year' || t === 'yearrange') {
        // 年网格页锚对齐到年代起始（12 年页）
        this.viewDate = this.yearPageStart(this.viewDate)
      }
      if (t === 'datetime') {
        this.pendingDate = sel
        this.time = this.timeOf(parseISODate(this.getAttr('value', '')))
      }
    }
    this.openState = true
    this.syncDropdown()
    this.renderPanel(focusNow)
  }

  private closeSync(): void {
    this.openState = false
    this.typing = false
    this.syncDropdown()
    this.syncTrigger()
  }

  /** portal 开关：缺省开启；`portal="off"`（大小写不敏感）回退原位 */
  private portalOn(): boolean {
    return this.getAttr('portal', 'on').trim().toLowerCase() !== 'off'
  }

  /**
   * portal 会话同步：桌面展开且非 off → 面板移入 body 级宿主（fixed 视口坐标系不变，
   * positionDropdown 坐标照用）；移动形态（bottom-sheet 静态承载）、off、收起 → 拆会话还原。
   * 调用顺序在开合分支最前（面板先进入最终宿主，后续焦点/定位都落在最终位置）。
   */
  private syncPortalSession(): void {
    // 非受控开合（bootPanel/requestOpen）只写内部开态不反射 open 属性——want 须读 openState，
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
      component: 'date-picker',
      style: STYLE,
      panel: this.dropdown,
      owner: this,
      zIndex: 'calc(var(--oas-z-index-base, 0) + var(--oas-z-dropdown, 1000))',
      mirrorHostAttrs: ['data-size', 'data-status', 'data-mobile-sheet', 'dir'],
      inheritContext: true,
    })
  }

  /** 面板内后代查询（双位置）：面板 portal 后运行期重查询先查 shadow、落空查 portal 宿主 */
  private panelQuery<T extends Element = Element>(selector: string): T | null {
    return (
      this.shadow.querySelector<T>(selector) ?? this.portalSession?.host.shadowRoot?.querySelector<T>(selector) ?? null
    )
  }

  private syncDropdown(): void {
    if (!this.dropdown || !this.triggerEl) return
    this.dropdown.classList.toggle('open', this.openState)
    this.triggerEl.setAttribute('aria-expanded', String(this.openState))
    if (this.openState) {
      this.syncPortalSession()
      addOutsideDismiss(this.handleOutsideClick)
      // Safari/WebKit 键盘可达兜底（document 级 capture，面板开着时挂、关闭时摘）：
      // 「面板开 + 焦点在 body」形态（Safari 点击不聚焦/程序化开面板）下 Tab 后面板悬空不收；
      // 只兜事件源在组件外/宿主外的形态，组件内 Tab 交由既有通道处置（对齐 time-picker 同款通道）
      document.addEventListener('keydown', this.handleDocTabKey, true)
      // 移动形态：bottom-sheet 承载容器（设置 open 展开底部抽屉）；PC 形态：移除 open 回落自身 fixed 定位
      if (this.isMobileSheet()) {
        this.sheetEl?.setAttribute('open', '')
      } else {
        this.sheetEl?.removeAttribute('open')
      }
    } else {
      this.sheetEl?.removeAttribute('open')
      removeOutsideDismiss(this.handleOutsideClick)
      // 兜底监听随面板关闭摘除（与外点关闭完全同生命周期）
      document.removeEventListener('keydown', this.handleDocTabKey, true)
      this.syncPortalSession()
    }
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
    // Esc capture 补听（WebKit/Safari 平台惯例：鼠标点击 <input> 不移动焦点——展开后焦点
    // 仍在 body，本地 trigger/面板 keydown 通道收不到，与本函数 Tab 补听同源）。焦点在组件
    // 外且面板仍开只可能来自点击自身 trigger（外点已被 outside-dismiss 收面板）：capture
    // 阶段消费（防穿透关掉底层 modal）+ 关闭 + 焦点归还 trigger（对齐本地 Esc 路径）。
    // 焦点在组件内/自身面板内交本地通道处置。IME 组合期 Esc 用于取消组词，不关不消费。
    // 受控 open 时 requestOpen 只派发事件（Esc 已消费，对齐 veto 先例）。
    if (e.key === 'Escape') {
      if (isImeKeyEvent(e)) return
      if (e.defaultPrevented) return
      const path = e.composedPath()
      const inPortal = this.portalSession
        ? path.includes(this.portalSession.host) || path.includes(this.dropdown!)
        : false
      if (path.includes(this) || inPortal) return
      if (!this.openState) return
      // 仅接管「焦点悬空在 body/documentElement」的 WebKit 点击未聚焦形态；
      // 焦点已被上层浮层/其他可聚焦元素接管（如后开的 modal B）时放行，交由 overlay-stack / 宿主处理
      const active = document.activeElement
      if (active && active !== document.body && active !== document.documentElement) return
      e.preventDefault()
      e.stopPropagation()
      this.requestOpen(false)
      this.triggerEl?.focus()
      return
    }
    if (e.key !== 'Tab') return
    if (e.altKey || e.ctrlKey || e.metaKey) return
    const path = e.composedPath()
    const inPortal = this.portalSession
      ? path.includes(this.portalSession.host) || path.includes(this.dropdown!)
      : false
    if (path.includes(this) || inPortal) return
    this.requestOpen(false)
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

  /** 移动/PC 形态切换时重同步：重判定形态 + 展开态重排承载方式（sheet open ↔ fixed 定位） */
  private resyncMobileMode(): void {
    this.syncMobileMode()
    this.syncDropdown()
    if (this.openState) this.positionDropdown() // PC 形态重定位（移动形态内早退）
  }

  // ---- 值格式化 / 解析（按 type） ----

  /** 面板锚定的月初（month/quarter/year 类型只用到年月分量） */
  private monthAnchor(d: Date): Date {
    return new Date(d.getFullYear(), d.getMonth(), 1)
  }

  private timeOf(d: Date | null): TimeParts {
    return d ? { h: d.getHours(), m: d.getMinutes(), s: d.getSeconds() } : { h: 0, m: 0, s: 0 }
  }

  /**
   * default-time 解析（datetimerange 范围起止默认时刻）：单个 "HH:mm[:ss]" 起止同值；
   * JSON 数组 `["HH:mm[:ss]","HH:mm[:ss]"]` 分设起止。非法/缺省回落内置惯例
   * `00:00:00` / `23:59:59`（整天区间惯例，与快捷预设一致）。
   */
  private defaultTimeRange(): [TimeParts, TimeParts] {
    const fallback: [TimeParts, TimeParts] = [
      { h: 0, m: 0, s: 0 },
      { h: 23, m: 59, s: 59 },
    ]
    const raw = this.getAttr('default-time', '').trim()
    if (!raw) return fallback
    const one = (s: string): TimeParts | null => {
      const m = /^(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?$/.exec(s.trim())
      if (!m) return null
      const p = { h: Number(m[1]), m: Number(m[2]), s: Number(m[3] ?? 0) }
      return p.h > 23 || p.m > 59 || p.s > 59 ? null : p
    }
    if (!raw.startsWith('[')) {
      const p = one(raw)
      return p ? [p, { ...p }] : fallback
    }
    try {
      const arr = JSON.parse(raw) as unknown
      if (Array.isArray(arr) && arr.length === 2) {
        const s = one(String(arr[0] ?? ''))
        const e = one(String(arr[1] ?? ''))
        if (s && e) return [s, e]
      }
    } catch {
      /* 非法 JSON 走惯例回落 */
    }
    return fallback
  }

  /** 范围端点原串（value JSON 数组两端）；空值/非数组返回 null（default-time 补齐判定用） */
  private rawRangeEndpoints(): [string, string] | null {
    const raw = this.getAttr('value', '')
    if (!raw) return null
    try {
      const arr = JSON.parse(raw) as unknown
      if (Array.isArray(arr) && arr.length === 2) return [String(arr[0] ?? ''), String(arr[1] ?? '')]
    } catch {
      /* 非法 JSON */
    }
    return null
  }

  private partsToString(p: TimeParts): string {
    return `${pad(p.h)}:${pad(p.m)}:${pad(p.s)}`
  }

  /** 提交值格式（value attribute 契约） */
  private formatAnchor(d: Date): string {
    const t = this.pickerType
    if (t === 'week') return formatWeekValue(d)
    if (t === 'quarter') return `${d.getFullYear()}-Q${Math.floor(d.getMonth() / 3) + 1}`
    if (t === 'year' || t === 'yearrange') return String(d.getFullYear())
    if (t === 'month' || t === 'monthrange') return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`
    if (t === 'datetime') return `${toISODate(d)}T${this.partsToString(this.time)}`
    if (t === 'datetimerange') return `${toISODate(d)}T${this.partsToString(this.time)}`
    return toISODate(d)
  }

  /** 显示格式（trigger 输入框文本，受 format 属性影响） */
  private formatDisplay(d: Date): string {
    const t = this.pickerType
    if (t === 'week') return formatWeekValue(d)
    if (t === 'quarter') return `${d.getFullYear()}-Q${Math.floor(d.getMonth() / 3) + 1}`
    if (t === 'year' || t === 'yearrange') return String(d.getFullYear())
    return formatToken(d, this.currentFormat(), resolveLocale(this))
  }

  /** value attribute → 单值锚定 Date（按类型），非法返回 null */
  private parseValueAnchor(raw: string): Date | null {
    if (!raw) return null
    const t = this.pickerType
    if (t === 'year' || t === 'yearrange') {
      return /^\d{4}$/.test(raw) ? new Date(Number(raw), 0, 1) : null
    }
    if (t === 'week') return parseWeekValue(raw)
    if (t === 'quarter') {
      const m = /^(\d{4})-Q([1-4])$/.exec(raw)
      return m ? new Date(Number(m[1]), (Number(m[2]) - 1) * 3, 1) : null
    }
    const d = parseISODate(raw)
    if (!d) return null
    if (t === 'month' || t === 'monthrange') return new Date(d.getFullYear(), d.getMonth(), 1)
    return startOfDay(d)
  }

  /** value attribute → 范围端点锚定（JSON 数组），非法为空态 */
  private parseRange(): RangeState {
    const raw = this.getAttr('value', '')
    if (!raw) return { start: null, end: null }
    try {
      const arr = JSON.parse(raw)
      if (Array.isArray(arr) && arr.length === 2) {
        const t = this.pickerType
        const one = (s: unknown): Date | null => {
          const str = String(s ?? '')
          if (t === 'yearrange') return /^\d{4}$/.test(str) ? new Date(Number(str), 0, 1) : null
          const d = parseISODate(str)
          if (!d) return null
          if (t === 'monthrange') return new Date(d.getFullYear(), d.getMonth(), 1)
          return startOfDay(d)
        }
        return { start: one(arr[0]), end: one(arr[1]) }
      }
    } catch {
      /* 非法 JSON 走空态 */
    }
    return { start: null, end: null }
  }

  /** 全部选中日期（multiple 时为 JSON 数组展开；其余类型返回单个或空） */
  private selectedAnchorArray(): Date[] {
    const raw = this.getAttr('value', '')
    if (!raw) return []
    if (this.isMultiple()) {
      try {
        const arr = JSON.parse(raw)
        if (Array.isArray(arr)) {
          return arr
            .map((s) => parseISODate(String(s)))
            .filter((d): d is Date => !!d)
            .map(startOfDay)
        }
      } catch {
        /* 非 JSON 数组走单值兜底 */
      }
      // 单值兜底：非 multiple 初始值切到 multiple 时不丢已选日期
      const d = parseISODate(raw)
      if (d) return [startOfDay(d)]
      return []
    }
    const d = this.parseValueAnchor(raw)
    return d ? [d] : []
  }

  /**
   * 手输解析（宽松分隔符）：date（yyyy-MM-dd / yyyy/M/d / yyyyMMdd）、month（yyyy-MM /
   * yyyy年M月 / yyyyMM）、year（yyyy）、week（yyyy-Wnn）、quarter（yyyy-Qn）、
   * datetime（日期 + 空格或 T + H:mm[:ss]）。非法返回 null。
   */
  private parseInputValue(text: string, type: PickerType = this.pickerType): Date | null {
    const t = type
    const s = text.trim()
    if (!s) return null
    const valid = (y: number, mo: number, d: number): Date | null => {
      const dt = new Date(y, mo - 1, d)
      if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null
      return dt
    }
    if (t === 'year') {
      return /^\d{4}$/.test(s) ? new Date(Number(s), 0, 1) : null
    }
    if (t === 'week') return parseWeekValue(s)
    if (t === 'quarter') {
      const m = /^(\d{4})\s*[- ]?\s*[Qq]?\s*([1-4])$/.exec(s)
      return m ? new Date(Number(m[1]), (Number(m[2]) - 1) * 3, 1) : null
    }
    if (t === 'month') {
      const body = s.replace(/\D+$/, '')
      const m8 = /^(\d{4})(\d{2})$/.exec(body)
      if (m8) return valid(Number(m8[1]), Number(m8[2]), 1) ? new Date(Number(m8[1]), Number(m8[2]) - 1, 1) : null
      const m = /^(\d{4})\D?(\d{1,2})$/.exec(body)
      if (!m) return null
      const d = valid(Number(m[1]), Number(m[2]), 1)
      return d ? new Date(d.getFullYear(), d.getMonth(), 1) : null
    }
    // date / datetime：日期段 + 可选时间段
    const dm = s.split(/[T\s]+/)
    const datePart = dm[0] ?? ''
    let y = 0
    let mo = 1
    let dy = 1
    const d8 = /^(\d{4})(\d{2})(\d{2})$/.exec(datePart)
    if (d8) {
      y = Number(d8[1])
      mo = Number(d8[2])
      dy = Number(d8[3])
    } else {
      const m = /^(\d{4})\D(\d{1,2})\D(\d{1,2})\D?$/.exec(datePart)
      if (!m) return null
      y = Number(m[1])
      mo = Number(m[2])
      dy = Number(m[3])
    }
    const base = valid(y, mo, dy)
    if (!base) return null
    // datetime 容忍纯日期键入（时刻 00:00:00）；date 收到日期 + 时刻也按日期精度截断
    if (t === 'date' || dm.length < 2) return startOfDay(base)
    const tm = /^(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?$/.exec(dm[1] ?? '')
    if (!tm) return null
    const h = Number(tm[1])
    const mi = Number(tm[2])
    const se = Number(tm[3] ?? 0)
    if (h > 23 || mi > 59 || se > 59) return null
    base.setHours(h, mi, se, 0)
    return base
  }

  /**
   * 范围手输解析：按 separator（或常见 `~` / `～` / `—` / `至` / `to`）拆成两端，
   * 分别按范围端点类型解析；起止倒置自动交换提交，越界、disabledDate、任一端解析失败
   * 返回 null（整体回退，不污染另一端）。两端编辑在同一输入框内原子提交——
   * 「各自可编辑、解析失败不互相污染」由单输入原子性达成。
   * datetimerange 只键入日期时用 default-time 补齐时刻（与面板提交一致）。
   */
  private parseRangeInputValue(text: string): [Date, Date] | null {
    const sep = this.getAttr('separator', '') || ' ~ '
    const candidates = [sep, sep.trim(), ' ~ ', '~', '～', '—', '–', '至', 'to']
      .map((s) => s.trim())
      .filter((s) => s.length > 0 && s !== '-')
    let parts: [string, string] | null = null
    for (const candidate of candidates) {
      const idx = text.indexOf(candidate)
      if (idx > 0 && idx + candidate.length < text.length) {
        parts = [text.slice(0, idx), text.slice(idx + candidate.length)]
        break
      }
    }
    if (!parts) return null
    const type = this.rangeEndpointType()
    const defaults = this.defaultTimeRange()
    const one = (s: string, idx: 0 | 1): Date | null => {
      const d = this.parseInputValue(s, type)
      if (!d) return null
      if (type === 'datetime' && !/[T\s]\d{1,2}:\d{2}/.test(s)) {
        const p = defaults[idx]
        d.setHours(p.h, p.m, p.s, 0)
      }
      return this.isAcceptableDate(d) ? d : null
    }
    const start = one(parts[0], 0)
    const end = one(parts[1], 1)
    if (!start || !end) return null
    // 起止倒置自动交换（与 ranges/property 预设端点对调同口径；同刻边界原样通过，不算倒置）
    if (start.getTime() > end.getTime()) return [end, start]
    return [start, end]
  }

  /** 键入候选是否可提交：min/max（日精度）与 disabledDate 联合校验 */
  private isAcceptableDate(d: Date): boolean {
    const min = parseISODate(this.getAttr('min', ''))
    const max = parseISODate(this.getAttr('max', ''))
    const day = startOfDay(d)
    if (min && day < startOfDay(min)) return false
    if (max && day > startOfDay(max)) return false
    if (this._disabledDate && this._disabledDate(d)) return false
    return true
  }

  // ---- 触发器（输入框化 + 手输通道） ----

  /** 清除钮可见性：clearable 在场 + 非 disabled/readonly + 有值（affix 同步与 syncTrigger 共用单一事实源） */
  private clearButtonVisible(): boolean {
    return (
      this.hasAttr('clearable') &&
      !this.injectDisabled() &&
      !this.hasAttr('readonly') &&
      this.getAttr('value', '') !== ''
    )
  }

  private syncTrigger(): void {
    const i = this.triggerEl
    if (!i) return
    const disabled = this.injectDisabled()
    const readonly = this.hasAttr('readonly')
    i.disabled = disabled
    i.readOnly = disabled || readonly || !this.isEditableType()
    const placeholder = this.getAttr('placeholder', this.t('datePicker.placeholder'))
    i.placeholder = placeholder
    // 内建命名回退（placeholder，缺省 = locale 的 datePicker.placeholder）：走基类通道，
    // 外部 <label for> 已转发名称时让位（value property 赋值 / locale 切换都直调 update()）
    this.setFallbackInnerLabel(placeholder)
    if (!this.typing) i.value = this.displayText()
    const clearBtn = this.shadow.querySelector<HTMLElement>('[part="clear"]')
    if (clearBtn) {
      clearBtn.setAttribute('aria-label', this.t('input.clear'))
      clearBtn.hidden = !this.clearButtonVisible()
    }
  }

  /**
   * prefix-icon / suffix-icon 插槽同步：分发内容时显示 affix 并给 trigger 文本让位；
   * clearable 清除钮可见时后缀图标让位隐藏（同一端位区，动作钮优先），清空后恢复。
   */
  private syncAffixes(): void {
    const slotOf = (name: 'prefix-icon' | 'suffix-icon'): HTMLSlotElement | null =>
      this.shadow.querySelector<HTMLSlotElement>(`slot[name="${name}"]`)
    const assigned = (slot: HTMLSlotElement | null): boolean =>
      !!slot &&
      slot.assignedNodes().some((n) => n.nodeType === Node.ELEMENT_NODE || (n.textContent ?? '').trim() !== '')
    const hasPrefix = assigned(slotOf('prefix-icon'))
    const hasSuffix = assigned(slotOf('suffix-icon'))
    const prefix = this.shadow.querySelector<HTMLElement>('.prefix-icon')
    const suffix = this.shadow.querySelector<HTMLElement>('.suffix-icon')
    if (prefix) prefix.hidden = !hasPrefix
    if (suffix) suffix.hidden = !hasSuffix || this.clearButtonVisible()
    this.triggerEl?.classList.toggle('has-prefix', hasPrefix)
    this.triggerEl?.classList.toggle('has-suffix', hasSuffix)
  }

  /** trigger 显示文本（空值为空串，占位交给 placeholder） */
  private displayText(): string {
    const raw = this.getAttr('value', '')
    if (!raw) return ''
    if (this.isRangeType()) {
      const endpoints = this.rawRangeEndpoints()
      if (!endpoints) return ''
      const type = this.rangeEndpointType()
      const start = this.parseInputValue(endpoints[0], type)
      const end = this.parseInputValue(endpoints[1], type)
      if (!start || !end) return ''
      const sep = this.getAttr('separator', '') || ' ~ '
      return `${this.formatRangeEndpoint(start)}${sep}${this.formatRangeEndpoint(end)}`
    }
    if (this.isMultiple()) {
      const dates = this.selectedAnchorArray()
      if (!dates.length) return ''
      return dates.map((d) => this.formatDisplay(d)).join(this.t('datePicker.join'))
    }
    const anchor = this.parseValueAnchor(raw)
    if (!anchor) return ''
    const t = this.pickerType
    if (t === 'datetime') {
      const full = parseISODate(raw)
      return full ? formatToken(full, this.currentFormat(), resolveLocale(this)) : ''
    }
    return this.formatDisplay(anchor)
  }

  /** 手输提交：合法且可接受 → 写值派发 oas-change；非法/为空 → 回退原显示（非破坏） */
  private commitTyped(): void {
    const i = this.triggerEl
    if (!i || !this.typing) return
    this.typing = false
    if (!this.isEditableType() || this.hasAttr('readonly') || this.injectDisabled()) {
      i.value = this.displayText()
      return
    }
    const text = i.value.trim()
    if (text === '') {
      i.value = this.displayText()
      return
    }
    if (this.isRangeType()) {
      const pair = this.parseRangeInputValue(text)
      if (pair) {
        const endpoints = pair.map((d) => this.formatRangeEndpoint(d))
        const value = JSON.stringify(endpoints)
        if (value !== this.getAttr('value', '')) {
          this.valueDirty = true // 用户交互置脏：冻结 reset 基线
          this.setAttribute('value', value)
          this.emit('change', { value: endpoints })
          return
        }
      }
      i.value = this.displayText()
      return
    }
    const d = this.parseInputValue(text)
    if (d && this.isAcceptableDate(d)) {
      const value = this.formatCommitValue(d)
      if (value !== this.getAttr('value', '')) {
        this.valueDirty = true // 用户交互置脏：冻结 reset 基线
        this.setAttribute('value', value)
        this.emit('change', { value })
        return
      }
    }
    i.value = this.displayText()
  }

  /** 手输提交值：datetime 直接取键入时刻（面板 this.time 是打开面板时的旧状态） */
  private formatCommitValue(d: Date): string {
    if (this.pickerType === 'datetime') {
      return `${toISODate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
    }
    return this.formatAnchor(d)
  }

  /** Esc/取消：丢弃未提交键入，回退当前值显示 */
  private revertInput(): void {
    this.typing = false
    const i = this.triggerEl
    if (i) i.value = this.displayText()
  }

  /** clearable：清空值并派发 oas-clear（detail 为清空前的值）+ oas-change（空值）；readonly 拦截 */
  private clearValue(): void {
    if (this.isFrozen()) return
    const prev = this.getAttr('value', '')
    if (prev === '') return
    let prevDetail: string | string[] = prev
    if (this.isRangeType() || this.isMultiple()) {
      try {
        const arr = JSON.parse(prev)
        if (Array.isArray(arr)) prevDetail = arr.map(String)
      } catch {
        /* 保持原串 */
      }
    }
    // 用户交互置脏：清空后的空值不回写 reset 基线（与原生「用户清空不改善通初始值」一致）
    this.valueDirty = true
    this.removeAttribute('value')
    this.emit('clear', { value: prevDetail })
    this.emit('change', { value: '' })
    this.syncTrigger()
    this.triggerEl?.focus()
  }

  private handleTriggerKey(e: KeyboardEvent): void {
    if (this.injectDisabled()) return
    if (e.key === 'Enter' || e.key === 'ArrowDown') {
      e.preventDefault()
      this.commitTyped()
      if (!this.openState) this.requestOpen(true)
    } else if (e.key === 'Escape' && this.openState) {
      // IME 组合中的 Esc 用于取消组词，不收起面板
      if (isImeKeyEvent(e)) return
      // 开态真实收起即消费：preventDefault + stopPropagation（事件不再传给底层 modal/drawer）
      e.preventDefault()
      e.stopPropagation()
      this.revertInput()
      this.requestOpen(false)
    }
  }

  private handleOutsideClick = (e: MouseEvent): void => {
    const path = e.composedPath()
    // 面板 portal 到 body 级宿主后，面板/宿主在 path 中但不在 this 与 shadow 内——按「组件内」判定
    const inPortal = this.portalSession
      ? path.includes(this.portalSession.host) || path.includes(this.dropdown!)
      : false
    if (!path.includes(this) && !inPortal && !path.some((n) => n instanceof Node && this.shadow.contains(n))) {
      this.revertInput()
      this.requestOpen(false)
    }
  }

  /** placement 解析：12 向（默认 bottom-start）；非法值回落 bottom-start + console.warn（仅告警一次） */
  private resolvePlacement(): Placement {
    const raw = this.getAttr('placement', 'bottom-start')
    if ((VALID_PLACEMENTS as readonly string[]).includes(raw)) return raw as Placement
    if (!this.placementWarned) {
      this.placementWarned = true
      devWarn(
        `[oas-date-picker] 非法 placement "${raw}"，已回落 bottom-start（支持 12 向：top/bottom/left/right × start/end）`,
      )
    }
    return 'bottom-start'
  }

  /**
   * 交叉轴对齐自动调整：宽面板（range 双月 480px）在 LTR start 对齐下贴视口右缘会右溢出 →
   * 翻转 end（面板右缘对齐触发器右缘，保持视觉连接）；反之左溢出时 end → start。
   * RTL 下 start/end 的物理对齐语义镜像（start = 右缘对齐，end = 左缘对齐），溢出判定随方向对调。
   * 调整后仍不足交给 computePosition 的视口夹取兜底。
   */
  private adjustCrossAlignment(
    anchor: DOMRect,
    popup: DOMRect,
    viewport: Viewport,
    padding: number,
    placement: Placement,
    direction: 'ltr' | 'rtl',
  ): Placement {
    const main = placement.split('-')[0] as string
    // left/right 系列交叉轴是垂直向，溢出交给引擎垂直夹取
    if (main !== 'top' && main !== 'bottom') return placement
    // 可视带水平区间为 [offsetLeft, offsetLeft + width]（offset 缺省 0 即布局视口）
    const offLeft = viewport.offsetLeft ?? 0
    const bandRight = offLeft + viewport.width
    // 对齐语义随书写方向翻转（与 computePosition 的 direction 镜像一致）：
    // LTR：start = 面板左缘对齐触发器左缘（右溢出翻 end），end = 右缘对齐（左溢出翻 start）；
    // RTL：start = 面板右缘对齐触发器右缘（左溢出翻 end），end = 左缘对齐（右溢出翻 start）。
    const rtl = direction === 'rtl'
    if (placement.endsWith('-start')) {
      const overflow = rtl
        ? anchor.right - popup.width < offLeft + padding
        : anchor.left + popup.width > bandRight - padding
      if (overflow) return `${main}-end` as Placement
    }
    if (placement.endsWith('-end')) {
      const overflow = rtl
        ? anchor.left + popup.width > bandRight - padding
        : anchor.right - popup.width < offLeft + padding
      if (overflow) return `${main}-start` as Placement
    }
    return placement
  }

  /**
   * fixed 定位：锚定 trigger，面板尺寸落定后计算（碰撞翻转/右对齐/视口夹取），
   * 结果写入 style.top/left 与 data-placement（真实浏览器像素级断言钩子）
   */
  private positionDropdown(): void {
    if (this.isMobileSheet()) return // 移动形态由 bottom-sheet 承载，跳过 fixed 锚定
    if (!this.dropdown || !this.triggerEl) return
    const anchorRect = this.triggerEl.getBoundingClientRect()
    const popupRect = this.dropdown.getBoundingClientRect()
    const viewport = getViewportRect()
    const padding = 8 // 视口夹取边距：range 双月面板 480px 宽，避让余量更足
    const direction = resolveDirection(this)
    const placement = this.adjustCrossAlignment(
      anchorRect,
      popupRect,
      viewport,
      padding,
      this.resolvePlacement(),
      direction,
    )
    const {
      top,
      left,
      placement: actual,
    } = computePosition(
      anchorRect,
      popupRect,
      placement,
      viewport,
      4, // 保持既有「触发器下方 4px」视觉间距
      true,
      { collisionPadding: padding, direction },
    )
    this.dropdown.style.top = `${top}px`
    this.dropdown.style.left = `${left}px`
    this.dropdown.setAttribute('data-placement', actual)
  }

  // ---- 面板渲染 ----

  private renderPanel(focusNow: boolean): void {
    const panel = this.panel
    if (!panel) return
    const t = this.pickerType
    if (t === 'month') {
      panel.classList.remove('range-panel')
      this.renderMonthPanel(panel)
    } else if (t === 'quarter') {
      panel.classList.remove('range-panel')
      this.renderQuarterPanel(panel)
    } else if (t === 'year') {
      panel.classList.remove('range-panel')
      this.renderYearPanel(panel)
    } else if (this.isRangeType()) {
      panel.classList.add('range-panel')
      this.renderRangePanel(panel, focusNow)
    } else {
      panel.classList.remove('range-panel')
      this.renderDatePanel(panel, focusNow)
    }
    // 面板内容落定后重定位：首开（尺寸可测）/换月/切子面板/外部改值重渲均覆盖
    if (this.openState) this.positionDropdown()
  }

  /** 面板骨架：预设栏（位置感知）+ 主体容器；返回主体节点供各面板填充 */
  private panelSkeleton(panel: HTMLElement): HTMLElement {
    const left = this.getAttr('shortcuts-position', 'bottom') === 'left'
    panel.classList.toggle('shortcuts-left', left && this.shortcutItems().length > 0)
    panel.innerHTML = `${this.shortcutsMarkup()}<div class="panel-body"></div>`
    this.bindShortcuts(panel)
    return panel.querySelector<HTMLElement>('.panel-body')!
  }

  private renderDatePanel(panel: HTMLElement, focusNow: boolean): void {
    const locale = resolveLocale(this)
    const t = this.pickerType
    const body = this.panelSkeleton(panel)
    // dropdown 模式无「标题切月面板」入口：buttons 模式在途切换（open 态改属性）可能残留
    // months 子面板，与 caption 下拉并存且 prev/next aria-label 错位——进面板先归位日网格
    const dropdownCaption = this.isDropdownCaption()
    if (dropdownCaption) this.subPanel = 'days'
    const yearNav = this.subPanel === 'months'
    body.innerHTML = `
      <div class="header">
        <button type="button" class="nav" part="prev"
          aria-label="${yearNav ? this.t('calendar.prevYear') : this.t('calendar.prevMonth')}">‹</button>
        ${
          dropdownCaption
            ? `<span class="caption" part="caption"><select class="caption-select" part="caption-month" aria-label="${this.t('datePicker.selectMonth')}"></select><select class="caption-select" part="caption-year" aria-label="${this.t('datePicker.selectYear')}"></select></span>`
            : '<button type="button" class="title" part="title"></button>'
        }
        <button type="button" class="nav" part="next"
          aria-label="${yearNav ? this.t('calendar.nextYear') : this.t('calendar.nextMonth')}">›</button>
      </div>
      <div class="grid" part="grid"${this.subPanel === 'months' ? '' : ' role="grid"'}></div>
      ${t === 'datetime' ? '<div class="time-section" part="time-section"></div>' : ''}
      <div class="footer">
        <button type="button" class="today" part="today">${this.t('calendar.today')}</button>
        ${t === 'datetime' ? `<button type="button" class="confirm" part="confirm">${this.t('datePicker.confirm')}</button>` : ''}
      </div>
    `
    const grid = body.querySelector<HTMLElement>('[part="grid"]')!
    const title = body.querySelector<HTMLElement>('[part="title"]')
    if (dropdownCaption) {
      this.buildDropdownCaption(body)
    } else {
      title!.textContent =
        this.subPanel === 'months' ? formatYear(this.viewDate, locale) : formatYearMonth(this.viewDate, locale)
    }

    if (this.subPanel === 'months') {
      // 切月子面板：.months 单元格无 role=row 子节点——容器不得挂 role=grid
      // （aria-required-children；与单栏 month 面板/range 月档的既有写法对齐，review 实抓）
      this.buildMonthCells(grid, this.viewDate.getFullYear(), {
        onPick: (m) => {
          this.viewDate = new Date(this.viewDate.getFullYear(), m, 1)
          this.subPanel = 'days'
          this.renderPanel(false)
        },
      })
    } else {
      this.renderDaysGrid(grid, focusNow)
    }
    if (t === 'datetime') this.renderTimeSection()

    const prev = body.querySelector<HTMLButtonElement>('[part="prev"]')!
    const next = body.querySelector<HTMLButtonElement>('[part="next"]')!
    prev.disabled = !this.canStepDays(this.viewDate, -1)
    next.disabled = !this.canStepDays(this.viewDate, 1)
    prev.addEventListener('click', () => this.stepView(-1))
    next.addEventListener('click', () => this.stepView(1))
    title?.addEventListener('click', () => {
      this.subPanel = this.subPanel === 'days' ? 'months' : 'days'
      this.renderPanel(false)
    })
    body.querySelector<HTMLElement>('[part="today"]')?.addEventListener('click', () => this.pickToday())
    body.querySelector<HTMLElement>('[part="confirm"]')?.addEventListener('click', () => this.confirmDateTime())
    grid.addEventListener('keydown', (e) => this.handleGridKey(e as KeyboardEvent, grid, 0))
  }

  /** caption-layout=dropdown 仅对日网格单值面板生效（date/datetime/week）；其余类型回落标题按钮 */
  private isDropdownCaption(): boolean {
    const t = this.pickerType
    if (t === 'daterange' || t === 'datetimerange' || t === 'monthrange' || t === 'yearrange') return false
    if (t === 'month' || t === 'quarter' || t === 'year') return false
    return this.getAttr('caption-layout', '') === 'dropdown'
  }

  /**
   * 月/年下拉 caption（dob 出生日期场景的远年快速跳转）：
   * - 月下拉 12 项（locale 月名），年下拉窗口 [今年-100, 今年+10]，min/max 在场时收缩到边界年、
   *   界外月整月 disabled（与月步进导航同口径）；
   * - 选择仅做面板导航（viewDate 切换重渲网格），不改 value、不派发 oas-change；
   * - zh 系 locale 年前月后（标题顺序随语言习惯），其余月前年后；
   * - 面板全量重建会丢弃旧 select，change 后焦点回落到新下拉，键盘连续跳转不断链。
   */
  private buildDropdownCaption(body: HTMLElement): void {
    const locale = resolveLocale(this)
    const monthSel = body.querySelector<HTMLSelectElement>('[part="caption-month"]')!
    const yearSel = body.querySelector<HTMLSelectElement>('[part="caption-year"]')!
    const caption = body.querySelector<HTMLElement>('.caption')!
    if (locale.toLowerCase().startsWith('zh')) caption.insertBefore(yearSel, monthSel)

    const viewYear = this.viewDate.getFullYear()
    const viewMonth = this.viewDate.getMonth()
    const min = parseISODate(this.getAttr('min', ''))
    const max = parseISODate(this.getAttr('max', ''))
    const thisYear = this.nowInZone().getFullYear()
    const minYear = min ? min.getFullYear() : thisYear - 100
    const maxYear = max ? max.getFullYear() : thisYear + 10
    const lo = Math.min(minYear, viewYear)
    const hi = Math.max(maxYear, viewYear)

    for (let y = lo; y <= hi; y++) {
      const opt = document.createElement('option')
      opt.value = String(y)
      opt.textContent = String(y)
      if ((min && y < min.getFullYear()) || (max && y > max.getFullYear())) opt.disabled = true
      yearSel.appendChild(opt)
      // 先插入再置选中：元素未挂入 select 时设置 selected 在部分实现（happy-dom）下会被丢弃
      if (y === viewYear) opt.selected = true
    }
    for (let m = 0; m < 12; m++) {
      const opt = document.createElement('option')
      opt.value = String(m)
      const mStart = new Date(viewYear, m, 1)
      const mEnd = new Date(viewYear, m + 1, 0)
      opt.textContent = new Intl.DateTimeFormat(locale, { month: 'short' }).format(mStart)
      // 与月步进导航同口径：整月落在 [min, max] 外则禁选
      if ((min && mEnd < startOfDay(min)) || (max && mStart > startOfDay(max))) opt.disabled = true
      monthSel.appendChild(opt)
      if (m === viewMonth) opt.selected = true
    }

    const jump = (year: number, month: number, refocusPart: string): void => {
      this.viewDate = new Date(year, month, 1)
      this.renderPanel(false)
      // 面板重建产生新 select，焦点回落保持键盘连续跳转
      this.panel?.querySelector<HTMLSelectElement>(`[part="${refocusPart}"]`)?.focus()
    }
    monthSel.addEventListener('change', () =>
      jump(this.viewDate.getFullYear(), Number(monthSel.value), 'caption-month'),
    )
    yearSel.addEventListener('change', () => jump(Number(yearSel.value), this.viewDate.getMonth(), 'caption-year'))
  }

  private renderDaysGrid(grid: HTMLElement, focusNow: boolean): void {
    const t = this.pickerType
    const multi = this.isMultiple()
    const selectedList = multi ? this.selectedAnchorArray() : []
    const selected =
      t === 'datetime' ? this.pendingDate : multi ? selectedList : this.parseValueAnchor(this.getAttr('value', ''))
    let focus: Date
    if (this.focusDate) focus = this.focusDate
    else if (multi && selectedList.length) focus = selectedList[selectedList.length - 1]!
    else if (selected instanceof Date) focus = selected
    else focus = startOfDay(this.nowInZone())
    const showWeekNumber = this.hasAttr('show-week-number') || t === 'week'
    grid.classList.toggle('has-week-number', showWeekNumber)
    renderPickerMonthGrid(grid, {
      viewDate: this.viewDate,
      locale: resolveLocale(this),
      weekStart: this.effectiveWeekStart(),
      selected,
      today: this.nowInZone(),
      min: parseISODate(this.getAttr('min', '')),
      max: parseISODate(this.getAttr('max', '')),
      disabledDate: this._disabledDate ?? undefined,
      showWeekNumber,
      selectedWeek:
        t === 'week'
          ? (() => {
              const anchor = this.parseValueAnchor(this.getAttr('value', ''))
              return anchor ? { year: isoWeekYear(anchor), week: isoWeek(anchor) } : null
            })()
          : null,
      onSelect: (d) => this.selectDay(d),
    })
    this.fillCells(grid)
    setRovingTab(grid, focus)
    if (focusNow) {
      const cell = findDayButton(grid, focus)
      cell?.focus()
    }
  }

  private renderTimeSection(): void {
    const section = this.panel?.querySelector<HTMLElement>('[part="time-section"]')
    if (!section) return
    this.buildTimeColumns(section, this.time)
  }

  /** 时间三列（datetime 单区 / datetimerange 起止区共用） */
  private buildTimeColumns(section: HTMLElement, parts: TimeParts): void {
    section.innerHTML = ''
    // 列名（时/分/秒）走 time-picker 同一批 i18n unitLabel——role=listbox 无名触
    // axe aria-input-field-name（serious，交互态门禁 datetime/datetimerange 实抓）
    const unitLabels: Record<'h' | 'm' | 's', string> = {
      h: this.t('timePicker.hour'),
      m: this.t('timePicker.minute'),
      s: this.t('timePicker.second'),
    }
    for (const unit of ['h', 'm', 's'] as const) {
      const col = document.createElement('div')
      col.className = 'time-col'
      col.setAttribute('data-unit', unit)
      col.setAttribute('role', 'listbox')
      col.setAttribute('aria-label', unitLabels[unit])
      const count = unit === 'h' ? 24 : 60
      for (let v = 0; v < count; v++) {
        const btn = document.createElement('button')
        btn.type = 'button'
        btn.className = 'time-option'
        btn.setAttribute('data-value', String(v))
        btn.setAttribute('role', 'option')
        btn.textContent = pad(v)
        if (parts[unit] === v) btn.classList.add('selected')
        btn.addEventListener('click', () => {
          parts[unit] = v
          this.renderPanel(false)
        })
        col.appendChild(btn)
      }
      section.appendChild(col)
    }
  }

  private renderMonthPanel(panel: HTMLElement): void {
    const locale = resolveLocale(this)
    const body = this.panelSkeleton(panel)
    const year = this.viewDate.getFullYear()
    const selected = this.parseValueAnchor(this.getAttr('value', ''))
    body.innerHTML = `
      <div class="header">
        <button type="button" class="nav" part="prev" aria-label="${this.t('calendar.prevYear')}">‹</button>
        <span class="title" part="title"></span>
        <button type="button" class="nav" part="next" aria-label="${this.t('calendar.nextYear')}">›</button>
      </div>
      <div class="months"></div>
    `
    body.querySelector<HTMLElement>('[part="title"]')!.textContent = formatYear(this.viewDate, locale)
    const wrap = body.querySelector<HTMLElement>('.months')!
    this.buildMonthCells(wrap, year, {
      selectedMonth: selected?.getFullYear() === year ? selected.getMonth() : -1,
      onPick: (m) => {
        if (this.hasAttr('readonly')) return
        const value = `${year}-${pad(m + 1)}`
        this.valueDirty = true // 用户交互置脏：冻结 reset 基线
        this.setAttribute('value', value)
        this.emit('change', { value })
        this.requestOpen(false)
      },
    })
    const prev = body.querySelector<HTMLButtonElement>('[part="prev"]')!
    const next = body.querySelector<HTMLButtonElement>('[part="next"]')!
    prev.disabled = !this.canStepYears(year, -1)
    next.disabled = !this.canStepYears(year, 1)
    prev.addEventListener('click', () => {
      this.viewDate = addYears(this.viewDate, -1)
      this.renderPanel(false)
    })
    next.addEventListener('click', () => {
      this.viewDate = addYears(this.viewDate, 1)
      this.renderPanel(false)
    })
  }

  private renderQuarterPanel(panel: HTMLElement): void {
    const locale = resolveLocale(this)
    const body = this.panelSkeleton(panel)
    const year = this.viewDate.getFullYear()
    const selected = this.parseValueAnchor(this.getAttr('value', ''))
    const selectedQuarter = selected?.getFullYear() === year ? Math.floor(selected.getMonth() / 3) : -1
    body.innerHTML = `
      <div class="header">
        <button type="button" class="nav" part="prev" aria-label="${this.t('calendar.prevYear')}">‹</button>
        <span class="title" part="title"></span>
        <button type="button" class="nav" part="next" aria-label="${this.t('calendar.nextYear')}">›</button>
      </div>
      <div class="quarters"></div>
    `
    body.querySelector<HTMLElement>('[part="title"]')!.textContent = formatYear(this.viewDate, locale)
    const wrap = body.querySelector<HTMLElement>('.quarters')!
    const min = parseISODate(this.getAttr('min', ''))
    const max = parseISODate(this.getAttr('max', ''))
    for (let q = 0; q < 4; q++) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'quarter-cell'
      btn.setAttribute('part', 'quarter-cell')
      btn.setAttribute('data-quarter', `${year}-Q${q + 1}`)
      btn.textContent = `Q${q + 1}`
      const qStart = new Date(year, q * 3, 1)
      const qEnd = new Date(year, q * 3 + 3, 0)
      const disabled = (min != null && qEnd < startOfDay(min)) || (max != null && qStart > startOfDay(max))
      if (disabled) btn.classList.add('disabled')
      if (q === selectedQuarter) btn.classList.add('selected')
      btn.setAttribute('aria-label', formatYearMonth(qStart, locale))
      btn.setAttribute('aria-disabled', String(disabled))
      btn.addEventListener('click', () => {
        if (disabled || this.hasAttr('readonly')) return
        const value = `${year}-Q${q + 1}`
        this.valueDirty = true // 用户交互置脏：冻结 reset 基线
        this.setAttribute('value', value)
        this.emit('change', { value })
        this.requestOpen(false)
      })
      wrap.appendChild(btn)
    }
    const prev = body.querySelector<HTMLButtonElement>('[part="prev"]')!
    const next = body.querySelector<HTMLButtonElement>('[part="next"]')!
    prev.disabled = !this.canStepYears(year, -1)
    next.disabled = !this.canStepYears(year, 1)
    prev.addEventListener('click', () => {
      this.viewDate = addYears(this.viewDate, -1)
      this.renderPanel(false)
    })
    next.addEventListener('click', () => {
      this.viewDate = addYears(this.viewDate, 1)
      this.renderPanel(false)
    })
  }

  private renderYearPanel(panel: HTMLElement): void {
    const body = this.panelSkeleton(panel)
    // viewDate 即页锚（boot/翻页均保持 12 年页对齐）
    const start = this.viewDate.getFullYear()
    const selected = this.parseValueAnchor(this.getAttr('value', ''))
    body.innerHTML = `
      <div class="header">
        <button type="button" class="nav" part="prev" aria-label="${this.t('calendar.prevYear')}">‹</button>
        <span class="title" part="title"></span>
        <button type="button" class="nav" part="next" aria-label="${this.t('calendar.nextYear')}">›</button>
      </div>
      <div class="years"></div>
    `
    body.querySelector<HTMLElement>('[part="title"]')!.textContent = `${start}-${start + 11}`
    const wrap = body.querySelector<HTMLElement>('.years')!
    this.buildYearCells(wrap, start, {
      selectedYear: selected?.getFullYear() ?? -1,
      minYear: parseISODate(this.getAttr('min', ''))?.getFullYear() ?? null,
      maxYear: parseISODate(this.getAttr('max', ''))?.getFullYear() ?? null,
      onPick: (y) => {
        if (this.hasAttr('readonly')) return
        const value = String(y)
        this.valueDirty = true // 用户交互置脏：冻结 reset 基线
        this.setAttribute('value', value)
        this.emit('change', { value })
        this.requestOpen(false)
      },
    })
    const prev = body.querySelector<HTMLButtonElement>('[part="prev"]')!
    const next = body.querySelector<HTMLButtonElement>('[part="next"]')!
    prev.disabled = !this.canStepDecade(start, -1)
    next.disabled = !this.canStepDecade(start, 1)
    prev.addEventListener('click', () => {
      this.viewDate = addYears(this.viewDate, -12)
      this.renderPanel(false)
    })
    next.addEventListener('click', () => {
      this.viewDate = addYears(this.viewDate, 12)
      this.renderPanel(false)
    })
  }

  /** 范围面板（daterange / datetimerange / monthrange / yearrange）：双栏各自带导航头 */
  private renderRangePanel(panel: HTMLElement, focusNow: boolean): void {
    const locale = resolveLocale(this)
    const t = this.pickerType
    const body = this.panelSkeleton(panel)
    const unit: 'day' | 'month' | 'year' = t === 'monthrange' ? 'month' : t === 'yearrange' ? 'year' : 'day'
    const viewA = this.viewDate
    const viewB = this.rangeSecondView()
    // 导航可访问名与单栏面板同一批文案：日档翻月，月/年档翻年（模板里直接写死，双栏曾漏写
    // 成空名 + 空字形 → 用户看到空按钮，axe 报 button-name）
    const prevLabel = unit === 'day' ? this.t('calendar.prevMonth') : this.t('calendar.prevYear')
    const nextLabel = unit === 'day' ? this.t('calendar.nextMonth') : this.t('calendar.nextYear')
    // grid 角色只给日档：日网格由 renderPickerMonthGrid 产出 role=row/gridcell 结构；
    // 月/年档单元格是 .months/.years 包装（无 row 子节点），挂 role=grid 会被 axe 判
    // aria-required-children（serious）——与单栏 month/year 面板的写法保持一致
    const gridRole = unit === 'day' ? ' role="grid"' : ''
    body.innerHTML = `
      <div class="range-grids">
        <div class="range-grid">
          <div class="header">
            <button type="button" class="nav" part="prev" aria-label="${prevLabel}">‹</button>
            <span class="title" part="title"></span>
            <button type="button" class="nav" part="next" aria-label="${nextLabel}">›</button>
          </div>
          <div class="grid" part="grid"${gridRole} data-month="0"></div>
        </div>
        <div class="range-grid">
          <div class="header">
            <button type="button" class="nav" part="prev" aria-label="${prevLabel}">‹</button>
            <span class="title" part="title"></span>
            <button type="button" class="nav" part="next" aria-label="${nextLabel}">›</button>
          </div>
          <div class="grid" part="grid"${gridRole} data-month="1"></div>
        </div>
      </div>
      ${t === 'datetimerange' ? '<div class="time-sections"><div class="time-section" data-side="start" part="time-section"></div><div class="time-section" data-side="end" part="time-section"></div></div>' : ''}
      ${t === 'datetimerange' ? `<div class="footer"><span></span><button type="button" class="confirm" part="confirm">${this.t('datePicker.confirm')}</button></div>` : ''}
    `
    const gridsEls = [...body.querySelectorAll<HTMLElement>('[part="grid"]')]
    const titles = [...body.querySelectorAll<HTMLElement>('.range-grid .title')]
    const range = { start: this.range.start, end: this.range.end ?? this.previewEnd }

    const titleOf = (view: Date): string => {
      if (unit === 'day') return formatYearMonth(view, locale)
      if (unit === 'month') return formatYear(view, locale)
      const y = view.getFullYear()
      const s = y - (y % 10)
      return `${s}-${s + 11}`
    }
    titles[0]!.textContent = titleOf(viewA)
    titles[1]!.textContent = titleOf(viewB)

    const renderOne = (grid: HTMLElement, view: Date): void => {
      if (unit === 'day') {
        renderPickerMonthGrid(grid, {
          viewDate: view,
          locale,
          weekStart: this.effectiveWeekStart(),
          today: this.nowInZone(),
          min: parseISODate(this.getAttr('min', '')),
          max: parseISODate(this.getAttr('max', '')),
          disabledDate: this._disabledDate ?? undefined,
          showWeekNumber: this.hasAttr('show-week-number'),
          range,
          onSelect: (d) => this.selectRangeAnchor(startOfDay(d)),
          onCellHover: (d) => this.hoverRangeAnchor(startOfDay(d)),
        })
        this.fillCells(grid)
        grid.classList.toggle('has-week-number', this.hasAttr('show-week-number'))
      } else if (unit === 'month') {
        this.buildMonthCells(grid, view.getFullYear(), {
          range,
          min: parseISODate(this.getAttr('min', '')),
          max: parseISODate(this.getAttr('max', '')),
          onPick: (m) => this.selectRangeAnchor(new Date(view.getFullYear(), m, 1)),
          onHover: (m) => this.hoverRangeAnchor(new Date(view.getFullYear(), m, 1)),
        })
      } else {
        const y = view.getFullYear()
        const s = y - (y % 10)
        this.buildYearCells(grid, s, {
          range,
          minYear: parseISODate(this.getAttr('min', ''))?.getFullYear() ?? null,
          maxYear: parseISODate(this.getAttr('max', ''))?.getFullYear() ?? null,
          onPick: (yy) => this.selectRangeAnchor(new Date(yy, 0, 1)),
          onHover: (yy) => this.hoverRangeAnchor(new Date(yy, 0, 1)),
        })
      }
    }
    renderOne(gridsEls[0]!, viewA)
    renderOne(gridsEls[1]!, viewB)

    if (t === 'datetimerange') {
      const sections = body.querySelectorAll<HTMLElement>('[part="time-section"]')
      if (sections[0]) this.buildTimeColumns(sections[0], this.time)
      if (sections[1]) this.buildTimeColumns(sections[1], this.time2)
    }

    const focus = this.focusDate ?? this.range.start ?? startOfDay(this.nowInZone())
    if (unit === 'day') {
      const targetGrid = findDayButton(gridsEls[0]!, focus) ? gridsEls[0]! : gridsEls[1]!
      setRovingTab(targetGrid, focus)
      if (focusNow) findDayButton(targetGrid, focus)?.focus()
    }
    gridsEls.forEach((grid, idx) => {
      grid.addEventListener('keydown', (e) => this.handleGridKey(e as KeyboardEvent, grid, idx))
    })

    // 导航：linked 模式双栏同翻；unlink-panels 各自独立
    const navBtns = [
      ...body.querySelectorAll<HTMLButtonElement>('.range-grid [part="prev"], .range-grid [part="next"]'),
    ]
    const canStepOf = (idx: number, dir: 1 | -1): boolean => {
      const view = idx === 0 ? viewA : viewB
      if (unit === 'day') return this.canStepDays(view, dir)
      if (unit === 'month') return this.canStepYears(view.getFullYear(), dir)
      return this.canStepDecade(view.getFullYear() - (view.getFullYear() % 10), dir)
    }
    navBtns.forEach((btn) => {
      const grid = btn.closest('.range-grid') as HTMLElement
      const idx = grid.querySelector<HTMLElement>('[part="grid"]')?.getAttribute('data-month') === '1' ? 1 : 0
      const dir: 1 | -1 = btn.getAttribute('part') === 'next' ? 1 : -1
      btn.disabled = !canStepOf(idx, dir)
      btn.addEventListener('click', () => this.stepRangeView(idx, dir))
    })

    body.querySelector<HTMLElement>('[part="confirm"]')?.addEventListener('click', () => this.confirmDateTimeRange())
  }

  /** 12 格年单元格构建（year 面板 + yearrange 双栏共用） */
  private buildYearCells(
    container: HTMLElement,
    startYear: number,
    opts: {
      selectedYear?: number
      range?: { start: Date | null; end: Date | null } | null
      minYear?: number | null
      maxYear?: number | null
      onPick: (y: number) => void
      onHover?: (y: number) => void
    },
  ): void {
    container.innerHTML = ''
    const wrap = document.createElement('div')
    wrap.className = 'years'
    const range = opts.range ?? null
    const sameY = (a: Date, y: number): boolean => a.getFullYear() === y
    for (let i = 0; i < 12; i++) {
      const y = startYear + i
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'year-cell'
      btn.setAttribute('part', 'year-cell')
      btn.setAttribute('data-year', String(y))
      btn.textContent = String(y)
      const disabled = (opts.minYear != null && y < opts.minYear) || (opts.maxYear != null && y > opts.maxYear)
      if (disabled) btn.classList.add('disabled')
      if (opts.selectedYear === y) btn.classList.add('selected')
      if (range) {
        if (range.start && sameY(range.start, y)) btn.classList.add('range-start')
        if (range.end && sameY(range.end, y)) btn.classList.add('range-end')
        if (range.start && range.end && y > range.start.getFullYear() && y < range.end.getFullYear()) {
          btn.classList.add('in-range')
        }
      }
      btn.setAttribute('aria-label', String(y))
      btn.setAttribute('aria-disabled', String(disabled))
      btn.addEventListener('click', () => {
        if (disabled) return
        opts.onPick(y)
      })
      if (opts.onHover) btn.addEventListener('mouseenter', () => opts.onHover?.(y))
      wrap.appendChild(btn)
    }
    container.appendChild(wrap)
  }

  /** 12 格月单元格构建（month 面板 / date 面板子面板 / monthrange 双栏共用） */
  private buildMonthCells(
    container: HTMLElement,
    year: number,
    opts: {
      selectedMonth?: number
      range?: { start: Date | null; end: Date | null } | null
      min?: Date | null
      max?: Date | null
      disabledDate?: (d: Date) => boolean
      onPick: (m: number) => void
      onHover?: (m: number) => void
    },
  ): void {
    const locale = resolveLocale(this)
    container.innerHTML = ''
    const wrap = document.createElement('div')
    wrap.className = 'months'
    const range = opts.range ?? null
    const min = opts.min ? startOfDay(opts.min) : null
    const max = opts.max ? startOfDay(opts.max) : null
    for (let m = 0; m < 12; m++) {
      const mStart = new Date(year, m, 1)
      const mEnd = new Date(year, m + 1, 0)
      const disabled =
        (min != null && mEnd < min) || (max != null && mStart > max) || (opts.disabledDate?.(mStart) ?? false)
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'month-cell'
      btn.setAttribute('part', 'month-cell')
      btn.setAttribute('data-month', `${year}-${pad(m + 1)}`)
      btn.textContent = new Intl.DateTimeFormat(locale, { month: 'short' }).format(mStart)
      btn.setAttribute('aria-label', formatYearMonth(mStart, locale))
      if (disabled) btn.classList.add('disabled')
      if (opts.selectedMonth === m) btn.classList.add('selected')
      if (range) {
        const sameM = (a: Date): boolean => a.getFullYear() === year && a.getMonth() === m
        if (range.start && sameM(range.start)) btn.classList.add('range-start')
        if (range.end && sameM(range.end)) btn.classList.add('range-end')
        if (range.start && range.end && mStart > range.start && mStart < range.end) {
          btn.classList.add('in-range')
        }
      }
      btn.setAttribute('aria-disabled', String(disabled))
      btn.addEventListener('click', () => {
        if (disabled) return
        opts.onPick(m)
      })
      if (opts.onHover) btn.addEventListener('mouseenter', () => opts.onHover?.(m))
      wrap.appendChild(btn)
    }
    container.appendChild(wrap)
  }

  /**
   * 自定义单元格渲染（对齐 oas-calendar 的 cell 双通道）：
   * 1. `template[slot="cell"]` 克隆到每个日单元格，`[data-cell-date]` 节点自动绑定日期数字；
   * 2. 每个单元格派发 `oas-cell-render`，detail `{ date, element }`。
   * 每次网格重建都会执行并重派发，宿主监听须幂等。
   */
  private fillCells(grid: HTMLElement): void {
    const tpl = this.querySelector<HTMLTemplateElement>('template[slot="cell"]')
    // 模板可能为空：宿主写了 <template slot="cell"> 但内容被上层编译器吞掉（Vue 在 dev 下会吞），
    // 此时不要清空日格，保留组件写入的日期数字，避免整月数字消失。
    // 双形态判定：静态 HTML / SSR 快照在 template.content；框架 CSR 直插落在元素自身 childNodes
    // （与 oas-calendar 同构，见 shared/slot-template.ts）。
    const hasTpl = !!tpl && (tpl.content.childNodes.length > 0 || tpl.childNodes.length > 0)
    for (const btn of grid.querySelectorAll<HTMLButtonElement>('.day')) {
      const date = parseISODate(btn.dataset.date ?? '')
      if (!date) continue
      if (hasTpl) {
        btn.textContent = ''
        // 双形态克隆：静态 HTML 取 template.content，框架 CSR 直插取元素 childNodes
        btn.appendChild(cloneSlotContent(tpl!))
        const binder = btn.querySelector<HTMLElement>('[data-cell-date]')
        if (binder) binder.textContent = String(date.getDate())
      }
      this.emit('cell-render', { date, element: btn })
    }
  }

  // ---- 导航（含 min/max 边界置灰 / unlink-panels） ----

  /** unlink 时第二栏独立锚；linked 恒由 viewDate 派生下一单元 */
  private rangeSecondView(): Date {
    if (this.hasAttr('unlink-panels')) return this.viewDate2
    return this.nextUnit(this.viewDate)
  }

  /** 当前类型下「下一单元」视图（day=+1 月，month=+1 年，year=+12 年页） */
  private nextUnit(view: Date): Date {
    const t = this.pickerType
    if (t === 'monthrange') return addYears(view, 1)
    if (t === 'yearrange') return addYears(view, 12)
    return addMonths(view, 1)
  }

  /** 年网格页锚（年代起始年，如 2024 → 2020；boot 时对齐，翻页按 12 年整页平移） */
  private yearPageStart(view: Date): Date {
    const y = view.getFullYear()
    return new Date(y - (y % 10), 0, 1)
  }

  /** linked 模式把第二栏锚点同步为 viewDate 的下一单元；unlink 只保证不早于第一栏 */
  private syncLinkedSecond(): void {
    if (this.hasAttr('unlink-panels')) {
      if (this.viewDate2 <= this.viewDate) this.viewDate2 = this.nextUnit(this.viewDate)
      return
    }
    this.viewDate2 = this.nextUnit(this.viewDate)
  }

  private stepView(dir: 1 | -1): void {
    if (this.subPanel === 'months') this.viewDate = addYears(this.viewDate, dir)
    else this.viewDate = addMonths(this.viewDate, dir)
    this.syncLinkedSecond()
    this.renderPanel(false)
  }

  private stepRangeView(gridIndex: number, dir: 1 | -1): void {
    const t = this.pickerType
    const step = (view: Date): Date => {
      if (t === 'monthrange') return addYears(view, dir)
      if (t === 'yearrange') return addYears(view, dir * 12)
      return addMonths(view, dir)
    }
    if (this.hasAttr('unlink-panels')) {
      if (gridIndex === 0) this.viewDate = step(this.viewDate)
      else this.viewDate2 = step(this.viewDate2)
    } else {
      this.viewDate = step(this.viewDate)
      this.syncLinkedSecond()
    }
    this.renderPanel(false)
  }

  private canStepDays(view: Date, dir: 1 | -1): boolean {
    const min = parseISODate(this.getAttr('min', ''))
    const max = parseISODate(this.getAttr('max', ''))
    if (dir < 0) {
      if (!min) return true
      const prevEnd = new Date(view.getFullYear(), view.getMonth(), 0)
      return !(prevEnd < startOfDay(min))
    }
    if (!max) return true
    const nextStart = new Date(view.getFullYear(), view.getMonth() + 1, 1)
    return !(nextStart > startOfDay(max))
  }

  private canStepYears(year: number, dir: 1 | -1): boolean {
    const min = parseISODate(this.getAttr('min', ''))
    const max = parseISODate(this.getAttr('max', ''))
    if (dir < 0) {
      if (!min) return true
      return !(new Date(year - 1, 11, 31) < startOfDay(min))
    }
    if (!max) return true
    return !(new Date(year + 1, 0, 1) > startOfDay(max))
  }

  private canStepDecade(startYear: number, dir: 1 | -1): boolean {
    const min = parseISODate(this.getAttr('min', ''))?.getFullYear() ?? null
    const max = parseISODate(this.getAttr('max', ''))?.getFullYear() ?? null
    if (dir < 0) {
      if (min == null) return true
      return startYear - 1 >= min
    }
    if (max == null) return true
    return startYear + 12 <= max
  }

  // ---- 交互 ----

  /**
   * 生效的快捷预设：范围类型下 `ranges` 属性（声明式通道）优先，其次用户 property，
   * 未设置时用内置默认（label 走 locale）。非范围类型不消费 ranges（区间预设对单值无意义）。
   */
  private shortcutItems(): ShortcutItem[] {
    if (this.isRangeType()) {
      const presets = this.rangePresetItems()
      if (presets) return presets
    }
    return this._shortcuts ?? this.defaultShortcuts()
  }

  /**
   * ranges 属性（声明式范围快捷预设，opt-in）：JSON 数组 `[{ label, start, end }]`。
   * - 非法 JSON / 非数组 → 整体忽略（回落既有预设通道）并 devWarn 一次；
   * - 项级清洗：非对象 / label 非非空串 / start、end 按范围端点类型解析失败 → 丢弃该项（其余保留）；
   *   丢弃计数汇总 devWarn 一次（update 高频重入，不逐项刷屏）；
   * - 起止倒置自动交换（与手输 / property 预设同口径）；
   * - 端点命中 min/max/disabled-date 的项**不在此清洗**：保留渲染但按钮置灰不可点
   *   （用户能看到「为什么这个预设不可用」，与网格可选性同口径，见 shortcutsMarkup）；
   * - label 为纯字符串（库内无 i18n 键前缀约定，不做键展开）。
   * 解析结果按「端点类型 + 属性串」缓存：日期为闭包捕获的解析产物（静态语义），同串不重复解析；
   * 缓存键并入端点类型——`type` 运行时切换（daterange ↔ monthrange 等）后按新精度重解析，
   * 否则旧类型的解析结果会让新类型下的预设整批解析失败/消失。
   */
  private rangePresetItems(): ShortcutItem[] | null {
    const raw = this.getAttr('ranges', '')
    if (raw.trim() === '') return null
    const cacheKey = `${this.rangeEndpointType()}|${raw}`
    if (this.rangesCacheKey === cacheKey && this.rangesCache !== undefined) return this.rangesCache
    this.rangesCacheKey = cacheKey
    this.rangesCache = this.parseRangePresets(raw)
    return this.rangesCache
  }

  /** ranges 属性解析与清洗（实现体，调用方保证已缓存键控） */
  private parseRangePresets(raw: string): ShortcutItem[] | null {
    let arr: unknown
    try {
      arr = JSON.parse(raw)
    } catch {
      arr = null
    }
    if (!Array.isArray(arr)) {
      this.warnRangesOnce('[oas-date-picker] ranges 属性非法（应为 [{ label, start, end }] JSON 数组），已忽略')
      return null
    }
    const type = this.rangeEndpointType()
    const out: ShortcutItem[] = []
    let dropped = 0
    for (const item of arr) {
      if (typeof item !== 'object' || item === null) {
        dropped++
        continue
      }
      const rec = item as Record<string, unknown>
      const label = rec.label
      if (typeof label !== 'string' || label.trim() === '') {
        dropped++
        continue
      }
      const start = this.parseInputValue(String(rec.start ?? ''), type)
      const end = this.parseInputValue(String(rec.end ?? ''), type)
      if (!start || !end) {
        dropped++
        continue
      }
      const [s, e] = start.getTime() <= end.getTime() ? [start, end] : [end, start]
      // 走 getValue 通道携带 Date 对：formatWithType 的字符串形态对 yearrange（裸 yyyy）无法被
      // resolveShortcutEndpoints 的 parseISODate 回读，Date 通道全类型无损
      out.push({ label, getValue: () => [s, e] as [Date, Date] })
    }
    if (dropped > 0) {
      this.warnRangesOnce(
        `[oas-date-picker] ranges 属性含 ${dropped} 个非法项（缺 label 或 start/end 不可解析），已丢弃`,
      )
    }
    return out.length > 0 ? out : null
  }

  /** ranges 告警去重（实例级一次） */
  private warnRangesOnce(message: string): void {
    if (this.rangesWarned) return
    this.rangesWarned = true
    devWarn(message)
  }

  private defaultShortcuts(): ShortcutItem[] {
    const t = this.pickerType
    if (t === 'daterange' || t === 'datetimerange') {
      return [
        { label: this.t('datePicker.shortcutToday'), getValue: () => this.todayRange() },
        { label: this.t('datePicker.shortcutThisWeek'), getValue: () => this.weekRange() },
        { label: this.t('datePicker.shortcutThisMonth'), getValue: () => this.monthRange() },
        { label: this.t('datePicker.shortcutThisYear'), getValue: () => this.yearRange() },
      ]
    }
    if (t === 'date') {
      return [{ label: this.t('datePicker.shortcutToday'), getValue: () => this.nowInZone() }]
    }
    if (t === 'datetime') {
      return [{ label: this.t('datePicker.shortcutToday'), getValue: () => this.nowInZone() }]
    }
    if (t === 'month') {
      return [
        {
          label: this.t('datePicker.shortcutThisMonth'),
          getValue: () => {
            const n = this.nowInZone()
            return new Date(n.getFullYear(), n.getMonth(), 1)
          },
        },
      ]
    }
    if (t === 'monthrange') {
      return [
        {
          label: this.t('datePicker.shortcutThisMonth'),
          getValue: () => {
            const n = this.nowInZone()
            const m = new Date(n.getFullYear(), n.getMonth(), 1)
            return [m, m] as [Date, Date]
          },
        },
      ]
    }
    if (t === 'year') {
      return [
        {
          label: this.t('datePicker.shortcutThisYear'),
          getValue: () => {
            const n = this.nowInZone()
            return new Date(n.getFullYear(), 0, 1)
          },
        },
      ]
    }
    if (t === 'yearrange') {
      return [
        {
          label: this.t('datePicker.shortcutThisYear'),
          getValue: () => {
            const n = this.nowInZone()
            const y = new Date(n.getFullYear(), 0, 1)
            return [y, y] as [Date, Date]
          },
        },
      ]
    }
    if (t === 'week') {
      return [{ label: this.t('datePicker.shortcutThisWeek'), getValue: () => this.weekRange()[0] }]
    }
    return []
  }

  private shortcutsMarkup(): string {
    const items = this.shortcutItems()
    if (!items.length) return ''
    // 范围类型：端点命中 min/max/disabled-date 的预设渲染为禁用置灰（与网格可选性同口径，
    // 用户能看到「预设存在但当前不可用」）；单值类型维持原样（默认零变化）
    const grey = this.isRangeType()
    const labels = items
      .map((it, i) => {
        const disabled = grey && this.resolveShortcutRange(it) === null
        return `<button type="button" class="shortcut" part="shortcut" data-index="${i}"${
          disabled ? ' disabled aria-disabled="true"' : ''
        }>${escapeHtml(it.label)}</button>`
      })
      .join('')
    return `<div class="shortcuts" part="shortcuts">${labels}</div>`
  }

  private bindShortcuts(panel: HTMLElement): void {
    const items = this.shortcutItems()
    for (const btn of panel.querySelectorAll<HTMLElement>('.shortcut')) {
      const idx = Number(btn.dataset.index)
      btn.addEventListener('click', () => {
        const item = items[idx]
        if (item) this.applyShortcut(item)
      })
    }
  }

  private applyShortcut(item: ShortcutItem): void {
    if (this.hasAttr('readonly')) return
    const t = this.pickerType
    if (this.isRangeType()) {
      const r = this.resolveShortcutRange(item)
      if (!r) return
      this.valueDirty = true // 用户交互置脏：冻结 reset 基线
      this.range = { start: r.start, end: r.end }
      let value: string | [string, string]
      if (t === 'datetimerange') {
        // 快捷预设不携带时刻：按 default-time 补齐（未设置时为内置惯例 00:00:00 / 23:59:59）
        const [dStart, dEnd] = this.defaultTimeRange()
        const s = `${toISODate(r.start)}T${this.partsToString(dStart)}`
        const e = `${toISODate(r.end)}T${this.partsToString(dEnd)}`
        value = [s, e]
      } else {
        const prevType = this.pickerType
        value = [this.formatWithType(r.start, prevType), this.formatWithType(r.end, prevType)]
      }
      this.setAttribute('value', JSON.stringify(value))
      this.emit('change', { value })
      this.requestOpen(false)
      return
    }
    const d = this.resolveShortcutDate(item)
    if (!d) return
    const value = this.formatAnchor(d)
    this.valueDirty = true // 用户交互置脏：冻结 reset 基线
    this.setAttribute('value', value)
    this.emit('change', { value })
    this.requestOpen(false)
  }

  /** 范围端点值格式（shortcut/calendar-change 共用，不带时间分量） */
  private formatWithType(d: Date, t: PickerType): string {
    if (t === 'monthrange') return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`
    if (t === 'yearrange') return String(d.getFullYear())
    return toISODate(d)
  }

  /** 解析单值快捷预设，命中禁用日期返回 null（不应用） */
  private resolveShortcutDate(item: ShortcutItem): Date | null {
    let d: Date | null = null
    if (item.getValue) {
      const v = item.getValue()
      d = Array.isArray(v) ? v[0] : v
    } else if (typeof item.value === 'string') {
      d = parseISODate(item.value)
    }
    if (!d) return null
    const s = startOfDay(d)
    if (this._disabledDate && this._disabledDate(s)) return null
    return s
  }

  /** 解析范围预设端点（getValue 或静态 value 对；倒置自动交换），不校验可选性 */
  private resolveShortcutEndpoints(item: ShortcutItem): { start: Date; end: Date } | null {
    let start: Date | null = null
    let end: Date | null = null
    if (item.getValue) {
      const v = item.getValue()
      if (Array.isArray(v) && v.length === 2) {
        start = startOfDay(v[0])
        end = startOfDay(v[1])
      }
    } else if (Array.isArray(item.value) && item.value.length === 2) {
      start = parseISODate(item.value[0])
      end = parseISODate(item.value[1])
    }
    if (!start || !end) return null
    if (end < start) {
      const tmp = start
      start = end
      end = tmp
    }
    return { start, end }
  }

  /**
   * 解析范围快捷预设：端点解析失败返回 null；端点不可选（min/max/disabled-date 任一端命中，
   * 与网格 isAcceptableDate 同口径）返回 null（不应用）。渲染置灰与点击拦截共用本判定（单一事实源）。
   */
  private resolveShortcutRange(item: ShortcutItem): { start: Date; end: Date } | null {
    const r = this.resolveShortcutEndpoints(item)
    if (!r) return null
    return this.isAcceptableDate(r.start) && this.isAcceptableDate(r.end) ? r : null
  }

  private todayRange(): [Date, Date] {
    const t = startOfDay(this.nowInZone())
    return [t, t]
  }

  private weekRange(): [Date, Date] {
    const ws = getWeekStart(resolveLocale(this))
    const today = this.nowInZone()
    const diff = (today.getDay() + 7 - ws) % 7
    const start = new Date(today)
    start.setDate(today.getDate() - diff)
    const end = new Date(start)
    end.setDate(start.getDate() + 6)
    return [startOfDay(start), startOfDay(end)]
  }

  private monthRange(): [Date, Date] {
    const today = this.nowInZone()
    return [new Date(today.getFullYear(), today.getMonth(), 1), startOfDay(today)]
  }

  private yearRange(): [Date, Date] {
    const today = this.nowInZone()
    return [new Date(today.getFullYear(), 0, 1), startOfDay(today)]
  }

  private pickToday(): void {
    if (this.hasAttr('readonly')) return
    const t = this.pickerType
    const today = startOfDay(this.nowInZone())
    if (t === 'datetime') {
      this.pendingDate = today
      this.viewDate = today
      this.renderPanel(false)
    } else {
      this.selectDay(today)
    }
  }

  private selectDay(d: Date): void {
    if (this.hasAttr('readonly')) return
    this.focusDate = startOfDay(d)
    const t = this.pickerType
    if (t === 'datetime') {
      this.pendingDate = startOfDay(d)
      this.renderPanel(false)
      return
    }
    if (this.isMultiple()) {
      const iso = toISODate(d)
      const before = this.selectedAnchorArray()
      const list = before.filter((x) => toISODate(x) !== iso)
      if (list.length === before.length) list.push(startOfDay(d))
      const values = list.map(toISODate)
      this.valueDirty = true // 用户交互置脏：冻结 reset 基线
      this.setAttribute('value', JSON.stringify(values))
      this.emit('change', { value: values })
      // 保持面板打开，支持连续点选（setAttribute 触发 update 重渲染高亮）
      return
    }
    const value = this.formatAnchor(d)
    this.valueDirty = true // 用户交互置脏：冻结 reset 基线
    this.setAttribute('value', value)
    this.emit('change', { value })
    this.requestOpen(false)
  }

  private confirmDateTime(): void {
    if (this.hasAttr('readonly') || !this.pendingDate) return
    const value = `${toISODate(this.pendingDate)}T${this.partsToString(this.time)}`
    this.valueDirty = true // 用户交互置脏：冻结 reset 基线
    this.setAttribute('value', value)
    this.emit('change', { value })
    this.emit('confirm', { value })
    this.requestOpen(false)
  }

  private confirmDateTimeRange(): void {
    if (this.hasAttr('readonly') || !this.range.start || !this.range.end) return
    const s = `${toISODate(this.range.start)}T${this.partsToString(this.time)}`
    const e = `${toISODate(this.range.end)}T${this.partsToString(this.time2)}`
    const value = [s, e]
    this.valueDirty = true // 用户交互置脏：冻结 reset 基线
    this.setAttribute('value', JSON.stringify(value))
    this.emit('change', { value })
    // detail 除 value 数组外同时携带命名 start/end（宿主免解数组；与 value 两端同串）
    this.emit('confirm', { value, start: s, end: e })
    this.requestOpen(false)
  }

  /** 范围端点落选（daterange/datetimerange/monthrange/yearrange 共用），每次落选派发 oas-calendar-change */
  private selectRangeAnchor(d: Date): void {
    if (this.hasAttr('readonly')) return
    this.focusDate = d
    this.previewEnd = null
    const emitCalendar = (): void => {
      const t = this.pickerType
      this.emit('calendar-change', {
        value: [
          this.formatWithType(this.range.start as Date, t),
          this.range.end ? this.formatWithType(this.range.end, t) : null,
        ],
      })
    }
    if (!this.range.start || this.range.end) {
      this.range = { start: d, end: null }
    } else if (d < this.range.start) {
      this.range = { start: d, end: null }
    } else {
      this.range = { ...this.range, end: d }
      emitCalendar()
      if (this.pickerType === 'datetimerange') {
        this.renderPanel(false)
        return
      }
      this.commitRange()
      return
    }
    emitCalendar()
    this.renderPanel(false)
  }

  private hoverRangeAnchor(d: Date): void {
    if (!this.range.start || this.range.end) return
    if (!this.previewEnd || this.previewEnd.getTime() !== d.getTime()) {
      this.previewEnd = d
      if (this.panel) this.renderPanel(false)
    }
  }

  private commitRange(): void {
    if (!this.range.start || !this.range.end) return
    const value = [
      this.formatWithType(this.range.start, this.pickerType),
      this.formatWithType(this.range.end, this.pickerType),
    ]
    this.valueDirty = true // 用户交互置脏：冻结 reset 基线
    this.setAttribute('value', JSON.stringify(value))
    this.emit('change', { value })
    this.requestOpen(false)
  }

  private gridContainingDate(d: Date): HTMLElement | null {
    for (const g of this.panel?.querySelectorAll<HTMLElement>('.grid') ?? []) {
      if (findDayButton(g, d)) return g
    }
    return null
  }

  /** 键盘目标日期不在当前网格时平移视图（单值跟随目标月；范围保持双栏连续） */
  private shiftViewToDate(next: Date, gridIndex: number): void {
    if (!this.isRangeType()) {
      this.viewDate = new Date(next.getFullYear(), next.getMonth(), 1)
      this.syncLinkedSecond()
      return
    }
    const target = new Date(next.getFullYear(), next.getMonth(), 1)
    if (this.hasAttr('unlink-panels')) {
      if (gridIndex === 0) this.viewDate = target
      else this.viewDate2 = target
    } else {
      this.viewDate = gridIndex === 0 ? target : addMonths(target, -1)
      this.syncLinkedSecond()
    }
  }

  private handleGridKey(e: KeyboardEvent, grid: HTMLElement, gridIndex: number): void {
    if (this.subPanel === 'months') return
    const t = this.pickerType
    const anchor =
      t === 'datetime' ? this.pendingDate : (this.focusDate ?? this.parseValueAnchor(this.getAttr('value', '')))
    const focus = anchor ?? startOfDay(this.nowInZone())
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      findDayButton(grid, focus)?.click()
      return
    }
    const next = movePickerGridDate(focus, e.key, this.effectiveWeekStart(), e.shiftKey, isRtl(this))
    if (!next) return
    if (!this.isAcceptableDate(next)) return
    e.preventDefault()
    this.focusDate = next
    if (!findDayButton(grid, next)) this.shiftViewToDate(next, gridIndex)
    this.renderPanel(false)
    const g = this.gridContainingDate(next) ?? grid
    findDayButton(g, next)?.focus()
  }

  /** size/status 镜像到宿主 data-*（供 :host([data-*]) 样式消费），error 联动 aria-invalid */
  private syncSizeStatus(): void {
    const size = normalizeSize(this.injectValue('size', 'medium'), VALID_SIZES, 'medium')
    this.setAttribute('data-size', size)
    const status = normalizeChoice(this.getAttr('status', ''), '', VALID_STATUSES)
    if (status) this.setAttribute('data-status', status)
    else this.removeAttribute('data-status')
    if (status === 'error') {
      if (!this.hasAttribute('aria-invalid')) this.invalidByStatus = true
      this.setAttribute('aria-invalid', 'true')
    } else if (this.invalidByStatus) {
      this.invalidByStatus = false
      this.removeAttribute('aria-invalid')
    }
  }

  /**
   * @apiProperty 当前值（公开读通道）：等价既有 getFormValue() 语义的当前值，形态与 oas-change detail 一致——
   * 单值为 value 属性原串（空 / 解析不出 → 空串，与 FormData「不含此项」对齐）；
   * multiple 为选中日期 ISO 数组（selectedAnchorArray 语义，含单值形态兜底）；
   * range 为 JSON 数组解析后的字符串数组（非法 JSON → 空数组）。
   */
  get value(): string | string[] {
    const raw = this.getAttr('value', '')
    if (raw === '') return ''
    if (this.isMultiple()) {
      return this.selectedAnchorArray().map((d) => toISODate(d))
    }
    if (this.isRangeType()) {
      try {
        const arr: unknown = JSON.parse(raw)
        if (Array.isArray(arr)) return arr.map(String)
      } catch {
        /* 非法 JSON → 空数组 */
      }
      return []
    }
    return this.parseValueAnchor(raw) ? raw : ''
  }

  /**
   * 程序性写值（受控赋值即生效语义）：数组写 JSON 序列化受控 `value` 属性，空值移除属性
   * （与内部清空路径一致，保持「空值 = 属性缺席」的 reset 基线形态）；update() 强制应用
   * （同值 `setAttribute` 不触发 attributeChangedCallback），展开态再 bootPanel 重锚面板内部
   * range/多选高亮与视图（update 只按旧内部状态重渲染，不够）。不派发任何事件、不动
   * valueDirty（受控写入跟随刷新 reset 基线，用户交互置脏后基线冻结的既有语义不变）。
   */
  set value(v: string | string[] | null) {
    if (Array.isArray(v)) {
      this.setAttribute('value', JSON.stringify(v.map(String)))
    } else {
      const next = v == null ? '' : String(v)
      if (next === '') this.removeAttribute('value')
      else this.setAttribute('value', next)
    }
    if (this.hasRendered) this.update()
    // 展开态重锚（resetFormValue 同款路径）：面板内部 range/多选/视图按新值重建
    if (this.openState) this.bootPanel(false)
  }

  // ---- 原生表单集成（form-associated） ----

  /**
   * 表单值快照（form-associated）：
   * - 单值：value 属性原串（组件提交值契约格式；空 / 解析不出 → null，FormData 不含此项）
   * - multiple（date 多选）：原生「同名多条」语义——每条选中日期一条 entry（key 取 name 属性；无选中 → null）
   * - 范围：双端点两条 entry，key 为 `name-start` / `name-end`；两侧皆空 → null；
   *   只选一半 → 两侧都写（空的一侧写空串）
   */
  protected override getFormValue(): string | FormData | null {
    const raw = this.getAttr('value', '')
    if (raw === '') return null
    if (this.isRangeType()) {
      const r = this.parseRange()
      if (!r.start && !r.end) return null
      const name = this.getAttr('name', '')
      const fd = new FormData()
      fd.append(`${name}-start`, r.start ? this.formatRangeEndpoint(r.start) : '')
      fd.append(`${name}-end`, r.end ? this.formatRangeEndpoint(r.end) : '')
      return fd
    }
    if (this.isMultiple()) {
      const dates = this.selectedAnchorArray()
      if (!dates.length) return null
      const name = this.getAttr('name', '')
      const fd = new FormData()
      for (const d of dates) fd.append(name, toISODate(d))
      return fd
    }
    return this.parseValueAnchor(raw) ? raw : null
  }

  /** 范围端点表单值格式（照 value 契约：datetimerange 带时刻，其余端点无时间分量） */
  private formatRangeEndpoint(d: Date): string {
    if (this.pickerType === 'datetimerange') {
      return `${toISODate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
    }
    return this.formatWithType(d, this.pickerType)
  }

  /** 冻结判定：父级注入禁用或自身只读（清空/删除等写操作统一拦截） */
  private isFrozen(): boolean {
    if (this.injectDisabled()) return true
    return this.hasAttr('readonly')
  }

  /** 原生校验链同步：required 且空值（单值无选中 / 范围两侧皆空）→ valueMissing（message 按 Chromium 契约非空） */
  private syncValidity(): void {
    if (this.requiredMissing()) {
      this.setValidity({ valueMissing: true }, this.t('form.valueMissing'))
    } else {
      this.setValidity({})
    }
  }

  /** 必填缺失判定：未声明 required 即不缺失，否则空值（null）才算缺失 */
  private requiredMissing(): boolean {
    if (!this.hasAttr('required')) return false
    return this.getFormValue() === null
  }

  /** 表单 reset：恢复初始值基线（清脏 + 按基线恢复 value 属性），不派发事件（与原生 reset 一致） */
  protected override resetFormValue(): void {
    this.valueDirty = false
    if (this.initialValue === null) this.removeAttribute('value')
    else this.setAttribute('value', this.initialValue)
    this.syncTrigger()
    // 展开态下面板选中态/范围内部状态按恢复后的值重锚（bootPanel 会重解析 range/视图/时间）
    if (this.openState) this.bootPanel(false)
    this.syncFormValue()
    this.syncValidity()
  }

  /**
   * shadow 内真实焦点目标：trigger 输入框。显式覆盖防未来模板重排后误中其他可聚焦元素（清空钮在 Tab 序内）
   */
  protected override get innerControl(): HTMLElement | null {
    return this.triggerEl
  }
}
