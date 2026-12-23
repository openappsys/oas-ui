import { OASElement } from '@oas-ui/core/oas-element'
import { parseJsonArray } from '../../shared/json-array.js'
import {
  addMonths,
  buildMonthCells,
  daysInMonth,
  formatToken,
  getWeekStart,
  isSameDay,
  parseISODate,
  startOfDay,
  toISODate,
  weekdayLabels,
} from '../../form/calendar/date-grid.js'
import { resolveLocale } from '../../shared/resolve-locale.js'
import { isRtl } from '../../shared/direction.js'
import { devWarn } from '../../shared/dev-warn.js'
import {
  WINDOW_MARGIN,
  expandWindow,
  parseIsoDayMs,
  rangeCovered,
  readWindowedMode,
  sameWindow as sameWindowRange,
  windowCovered,
  type RangeRequestDetail,
  type WindowRequestDetail,
  type WindowRequestReason,
} from '../../shared/window-data.js'
import { computeVirtualWindow } from '../virtual-list/oas-virtual-list.js'

const STYLE = `
:host {
  display: block;
  font-family: inherit;
  min-width: 0;
}
:host([hidden]) {
  display: none;
}
.calendar {
  border: 1px solid var(--oas-color-border);
  border-radius: var(--oas-radius-md);
  background: var(--oas-color-bg);
  color: var(--oas-color-text-primary);
  overflow: hidden;
}
/* hidden 属性切换视图：组件自身的 display:grid/flex 会覆盖 UA 的 [hidden] 默认，需显式压制 */
.grid[hidden],
.weekdays[hidden],
.timeview[hidden],
.agenda[hidden] {
  display: none !important;
}
.header {
  display: flex;
  align-items: center;
  gap: var(--oas-space-1);
  padding: var(--oas-space-2) var(--oas-space-3);
  border-bottom: 1px solid var(--oas-color-border);
}
.header button {
  appearance: none;
  border: 1px solid var(--oas-color-border);
  background: var(--oas-color-bg);
  color: var(--oas-color-text-primary);
  border-radius: var(--oas-radius-sm);
  height: var(--oas-control-height-sm);
  min-width: var(--oas-control-height-sm);
  padding: 0 var(--oas-space-2);
  font-size: var(--oas-font-size-sm);
  font-family: inherit;
  cursor: pointer;
}
.header button:hover {
  background: var(--oas-color-bg-hover);
  border-color: var(--oas-color-primary);
}
.header .title {
  flex: 1;
  text-align: center;
  font-weight: 600;
  border-color: transparent;
  background: transparent;
  cursor: default;
}
.header .today {
  color: var(--oas-color-primary);
}
.header .views {
  display: inline-flex;
  gap: var(--oas-space-1);
}
.header .views button {
  border-radius: var(--oas-radius-sm);
}
.header .views button.on {
  background: var(--oas-color-primary);
  border-color: var(--oas-color-primary);
  color: var(--oas-color-text-on-primary);
}
.timeview {
  position: relative;
  display: grid;
  grid-template-columns: 48px 1fr;
  overflow-y: auto;
  max-height: 640px;
  /* 虚拟窗口滚动期重建 DOM 会触发 Chrome 滚动锚定放大（同 oas-virtual-list/.tbody 口径） */
  overflow-anchor: none;
}
.band-spacer {
  border-inline-end: 1px solid var(--oas-color-border);
  border-bottom: 1px solid var(--oas-color-border);
}
.band {
  position: relative;
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: 1fr;
}
.band-span-layer {
  position: absolute;
  inset-block-start: 26px;
  inset-inline: 0;
  /* 层高与跨日条同源（条 24 高）——层为绝对定位覆盖层，条高变化不影响格行高 */
  height: 24px;
  pointer-events: none;
  z-index: 2;
}
.band-span {
  position: absolute;
  /* WCAG 2.5.8（审计收口）：跨日条命中高 20 → ≥24（绝对定位覆盖层，条高变化不影响格行高） */
  height: 24px;
  border: 0;
  border-radius: var(--oas-radius-sm);
  background: color-mix(in srgb, var(--chip-color, var(--oas-color-primary)) 22%, var(--oas-color-bg));
  color: var(--oas-color-text-primary);
  font: inherit;
  font-size: var(--oas-font-size-xs);
  padding-inline: var(--oas-space-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: start;
  pointer-events: auto;
  cursor: grab;
}
.band-span.dragging {
  cursor: grabbing;
  opacity: 0.85;
  z-index: 3;
}
.band-span .span-resize {
  position: absolute;
  inset-block: 0;
  inset-inline-end: 0;
  width: 8px;
  cursor: ew-resize;
}
.band-span .span-resize::after {
  content: '';
  position: absolute;
  inset-block: 5px;
  inset-inline-end: 2px;
  width: 2px;
  border-radius: 1px;
  background: var(--chip-color, var(--oas-color-primary));
  opacity: 0.7;
}
.band-col {
  border-inline-end: 1px solid var(--oas-color-border);
  border-bottom: 1px solid var(--oas-color-border);
  min-width: 0;
}
.band-col:last-child {
  border-inline-end: none;
}
.band-col .col-head {
  padding: var(--oas-space-1);
  font-size: var(--oas-font-size-sm);
  color: var(--oas-color-text-secondary-strong);
  text-align: center;
}
.band-col.today .col-head {
  color: var(--oas-color-primary);
  font-weight: 600;
}
.timeview .gutter {
  position: relative;
  border-inline-end: 1px solid var(--oas-color-border);
}
.timeview .gutter span {
  position: absolute;
  inset-inline: 0;
  display: block;
  height: var(--hour-h, 48px);
  padding: 0 var(--oas-space-1);
  font-size: var(--oas-font-size-xs);
  color: var(--oas-color-text-secondary-strong);
  text-align: end;
  transform: translateY(-50%);
}
.tz-secondary {
  display: block;
  color: var(--oas-color-text-secondary);
  background: var(--oas-color-bg);
  font-size: calc(var(--oas-font-size-xs) - 1px);
  font-variant-numeric: tabular-nums;
  line-height: 1.1;
}
.timeview .cols {
  position: relative;
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: 1fr;
}
.timeview .col {
  position: relative;
  border-inline-end: 1px solid var(--oas-color-border);
  background-image: repeating-linear-gradient(
    to bottom,
    transparent 0,
    transparent calc(var(--hour-h, 48px) - 1px),
    var(--oas-color-border) calc(var(--hour-h, 48px) - 1px),
    var(--oas-color-border) var(--hour-h, 48px)
  );
}
.timeview .col:last-child {
  border-inline-end: none;
}
.timeview .allday {
  display: flex;
  flex-wrap: wrap;
  gap: 2px;
  padding: var(--oas-space-1);
  min-height: 26px;
}
.timeview .event {
  position: absolute;
  inset-inline: 4px;
  border: none;
  background: color-mix(in srgb, var(--chip-color, var(--oas-color-primary)) 20%, transparent);
  border-inline-start: 3px solid var(--chip-color, var(--oas-color-primary));
  border-radius: var(--oas-radius-xs);
  color: var(--oas-color-text-primary);
  font-family: inherit;
  font-size: var(--oas-font-size-xs);
  line-height: 1.3;
  padding: 2px var(--oas-space-1);
  text-align: start;
  cursor: grab;
  overflow: hidden;
  text-overflow: ellipsis;
}
.timeview .event:active {
  cursor: grabbing;
}
.timeview .event[draggable='true']:hover {
  background: color-mix(in srgb, var(--chip-color, var(--oas-color-primary)) 30%, transparent);
}
/* 冲突标记（conflict-check）：虚线描边与 hover/选中区分，颜色走 danger token（暗色变体随 token 切换） */
.timeview .event.conflict {
  outline: 2px dashed var(--oas-color-danger);
  outline-offset: 1px;
}
.timeview .event .resize,
.timeview .event .resize-start {
  position: absolute;
  inset-inline: 0;
  height: 7px;
  cursor: ns-resize;
}
.timeview .event .resize {
  bottom: 0;
}
.timeview .event .resize-start {
  top: 0;
}
.timeview .event .resize::after,
.timeview .event .resize-start::after {
  content: '';
  position: absolute;
  inset-inline: 38%;
  height: 2px;
  border-radius: 1px;
  background: currentColor;
  opacity: 0.35;
  pointer-events: none;
}
.timeview .event .resize::after {
  bottom: 2px;
}
.timeview .event .resize-start::after {
  top: 2px;
}
.timeview .event:hover .resize::after,
.timeview .event:hover .resize-start::after,
.timeview .event:focus-within .resize::after,
.timeview .event:focus-within .resize-start::after {
  opacity: 0.7;
}
.timeview .col.drop {
  outline: 2px dashed var(--oas-color-primary);
  outline-offset: -2px;
}
.agenda {
  display: flex;
  flex-direction: column;
  max-height: 640px;
  overflow-y: auto;
}
.agenda > * {
  flex-shrink: 0;
}
.ag-day {
  appearance: none;
  border: none;
  border-bottom: 1px solid var(--oas-color-border);
  background: var(--oas-color-bg-hover);
  color: var(--oas-color-text-primary);
  font-family: inherit;
  font-size: var(--oas-font-size-sm);
  font-weight: 600;
  padding: var(--oas-space-1) var(--oas-space-3);
  text-align: start;
  cursor: pointer;
  position: sticky;
  top: 0;
  z-index: 1;
}
.ag-day.today {
  color: var(--oas-color-primary);
}
.ag-row {
  appearance: none;
  border: none;
  border-bottom: 1px solid var(--oas-color-border);
  border-inline-start: 3px solid var(--chip-color, var(--oas-color-primary));
  background: transparent;
  color: var(--oas-color-text-primary);
  font-family: inherit;
  font-size: var(--oas-font-size-sm);
  padding: var(--oas-space-1_5) var(--oas-space-3);
  text-align: start;
  cursor: pointer;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ag-row:hover {
  background: var(--oas-color-bg-hover);
}
.ag-empty {
  padding: var(--oas-space-4);
  text-align: center;
  color: var(--oas-color-text-secondary-strong);
  font-size: var(--oas-font-size-sm);
}
.weekdays,
.grid {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
}
.weekdays {
  border-bottom: 1px solid var(--oas-color-border);
}
.weekdays span {
  padding: var(--oas-space-1) var(--oas-space-2);
  font-size: var(--oas-font-size-sm);
  color: var(--oas-color-text-secondary-strong);
  text-align: center;
}
.day {
  position: relative;
  /* 网格项自动最小尺寸是 min-content：长 nowrap 芯片会把 repeat(7,1fr) 撑爆成横向溢出、
     末两列（周六/日）被裁。min-width:0 让轨道按 1fr 收缩，芯片自身 overflow:hidden 负责省略。 */
  min-width: 0;
  min-height: 84px;
  padding: var(--oas-space-1);
  border: none;
  border-inline-end: 1px solid var(--oas-color-border);
  border-bottom: 1px solid var(--oas-color-border);
  background: transparent;
  font-family: inherit;
  color: var(--oas-color-text-primary);
  text-align: start;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.day:nth-child(7n) {
  border-inline-end: none;
}
.day:nth-last-child(-n + 7) {
  border-bottom: none;
}
.day:hover:not(.outside) {
  background: var(--oas-color-bg-hover);
}
.num {
  appearance: none;
  border: none;
  background: transparent;
  padding: 0;
  /* WCAG 2.5.8（审计收口）：日期钮命中高 18 → ≥24（min-height + 纵向居中，格高 84
     由 .day 兜底——月视图总高不变，仅格内数字区布局微调） */
  min-height: 24px;
  display: flex;
  align-items: center;
  font-family: inherit;
  font-size: var(--oas-font-size-sm);
  line-height: 1.4;
  color: inherit;
  text-align: start;
  cursor: pointer;
}
.num:focus-visible,
.day:focus-within {
  outline: 2px solid var(--oas-color-primary);
  outline-offset: -2px;
  border-radius: var(--oas-radius-xs);
}
.day.outside:not(.selected):not(.range-start):not(.range-end) {
  /* 非当月日格：内部日期数字按钮可点击（emit day-click），走弱化可读通道而非禁用色
     （禁用色语义修正——可交互元素不占用禁用豁免，secondary on 面板底 ≥4.5 真实达标）。
     预防性排除 .selected/.range-start/.range-end：与 calendar 同口径——若将来给 scheduler
     加选中 / 范围视觉，选中态必须保留自己的实底与反色，不被 outside 弱化通道压掉。
     当前 scheduler 尚无这些状态类，本规则为零行为变更的护栏（命中面不变）。 */
  color: var(--oas-color-text-secondary);
}
.day.today .num {
  color: var(--oas-color-primary);
  font-weight: 600;
}
.chips {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.chip {
  appearance: none;
  border: none;
  background: color-mix(in srgb, var(--chip-color, var(--oas-color-primary)) 14%, transparent);
  border-inline-start: 3px solid var(--chip-color, var(--oas-color-primary));
  border-radius: var(--oas-radius-xs);
  color: var(--oas-color-text-primary);
  font-family: inherit;
  font-size: var(--oas-font-size-xs);
  line-height: 1.3;
  padding: 1px var(--oas-space-1);
  /* WCAG 2.5.8（审计收口）：事件芯片命中高 18 → ≥24（min-height + 纵向居中；代价为
     格内首屏可见事件数略降，「更多」按钮兜底） */
  min-height: 24px;
  display: flex;
  align-items: center;
  text-align: start;
  cursor: pointer;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 100%;
}
.chip:hover {
  background: color-mix(in srgb, var(--chip-color, var(--oas-color-primary)) 26%, transparent);
}
.more {
  appearance: none;
  border: none;
  background: transparent;
  color: var(--oas-color-text-secondary-strong);
  font-family: inherit;
  font-size: var(--oas-font-size-xs);
  padding: 0 var(--oas-space-1);
  /* WCAG 2.5.8（审计收口）：更多按钮命中高 16 → ≥24（同芯片收法） */
  min-height: 24px;
  display: flex;
  align-items: center;
  text-align: start;
  cursor: pointer;
}
.more:hover {
  color: var(--oas-color-primary);
}
.nowline {
  position: absolute;
  inset-inline: 0;
  height: 2px;
  background: var(--oas-color-danger);
  z-index: 3;
  pointer-events: none;
}
.nowline::before {
  content: '';
  position: absolute;
  inset-inline-start: -4px;
  top: -3px;
  width: 8px;
  height: 8px;
  border-radius: var(--oas-radius-full, 999px);
  background: var(--oas-color-danger);
}
.resourceview {
  --res-label-w: 140px;
  overflow: auto;
  /* 同 .timeview：滚动锚定会在窗口重建时放大滚轮增量，禁用 */
  overflow-anchor: none;
  /* 默认限高与 .timeview 一致：宿主未给限高时资源视图自身形成滚动视口，
     否则内容（资源行）直接撑高容器，纵向窗口化永不生效（宿主可用 token 覆盖） */
  max-height: var(--oas-scheduler-resource-max-height, 640px);
  font-size: var(--oas-font-size-sm);
}
.res-head {
  display: grid;
  grid-template-columns: var(--res-label-w) 1fr;
  position: sticky;
  top: 0;
  z-index: 2;
  background: var(--oas-color-bg);
  border-block-end: 1px solid var(--oas-color-border);
}
.res-corner { min-height: 28px; }
.res-axis { position: relative; min-height: 28px; }
.res-tick {
  position: absolute;
  top: 50%;
  transform: translate(-50%, -50%);
  color: var(--oas-color-text-secondary-strong);
  font-size: var(--oas-font-size-xs);
  white-space: nowrap;
}
.res-tick[data-tz]::after {
  content: attr(data-tz);
  position: absolute;
  inset-block-start: 100%;
  inset-inline-start: 50%;
  transform: translateX(-50%);
  color: var(--oas-color-text-secondary);
  font-size: calc(var(--oas-font-size-xs) - 1px);
  font-variant-numeric: tabular-nums;
  line-height: 1.1;
  white-space: nowrap;
}
.res-body { position: relative; }
.res-row {
  display: grid;
  grid-template-columns: var(--res-label-w) 1fr;
  border-block-end: 1px solid var(--oas-color-border);
}
.res-label {
  display: flex;
  align-items: center;
  gap: var(--oas-space-1);
  padding-inline: var(--oas-space-2);
  min-height: 36px;
  border: 0;
  background: transparent;
  color: var(--oas-color-text-primary);
  font: inherit;
  text-align: start;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
}
.res-label::before {
  content: '';
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: var(--oas-radius-full, 999px);
  background: var(--chip-color, var(--oas-color-primary));
}
.res-row.res-group,
.res-week .res-row.res-group {
  grid-template-columns: 1fr;
  background: var(--oas-color-bg-hover);
}
.res-group-label {
  display: flex;
  align-items: center;
  padding-inline: var(--oas-space-2);
  min-height: 36px;
  background: var(--oas-color-bg-hover);
  color: var(--oas-color-text-secondary-strong);
  font-size: var(--oas-font-size-sm);
  font-weight: 600;
}
.res-lane { position: relative; min-height: 36px; }
.res-bar {
  position: absolute;
  top: 6px;
  bottom: 6px;
  border: 0;
  border-radius: var(--oas-radius-sm);
  background: color-mix(in srgb, var(--chip-color, var(--oas-color-primary)) 22%, var(--oas-color-bg));
  color: var(--oas-color-text-primary);
  font: inherit;
  font-size: var(--oas-font-size-xs);
  padding-inline: var(--oas-space-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
}
.res-allDayChip { position: absolute; top: 6px; inset-inline-start: 4px; }
.res-now {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 2px;
  background: var(--oas-color-danger);
  z-index: 3;
  pointer-events: none;
}
.res-week .res-head { grid-template-columns: var(--res-label-w) repeat(7, 1fr); }
.res-dayhead {
  padding: var(--oas-space-1);
  text-align: center;
  color: var(--oas-color-text-secondary-strong);
  font-size: var(--oas-font-size-xs);
}
.res-dayhead.today { color: var(--oas-color-primary); font-weight: 600; }
.res-week .res-row { grid-template-columns: var(--res-label-w) repeat(7, 1fr); }
.res-cell {
  min-height: 36px;
  border-inline-start: 1px solid var(--oas-color-border);
  display: flex;
  flex-direction: column;
  cursor: pointer;
}
.res-cell.today { background: color-mix(in srgb, var(--oas-color-primary) 6%, transparent); }
.res-cell-allday { margin: 2px; }
.res-cell-track { position: relative; }
.chip.spanning,
.res-ev.spanning {
  border-inline-start-width: 3px;
  border-inline-start-style: solid;
  border-inline-start-color: var(--chip-color, var(--oas-color-primary));
}
.res-ev {
  position: absolute;
  inset-inline: 2px;
  border: 0;
  border-radius: var(--oas-radius-sm);
  background: color-mix(in srgb, var(--chip-color, var(--oas-color-primary)) 22%, var(--oas-color-bg));
  color: var(--oas-color-text-primary);
  font: inherit;
  font-size: var(--oas-font-size-xs);
  padding-inline: var(--oas-space-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: start;
  cursor: pointer;
}
.resourceview[data-rtl] { direction: rtl; }
.res-empty {
  padding: var(--oas-space-4);
  text-align: center;
  color: var(--oas-color-text-secondary);
  font-size: var(--oas-font-size-sm);
}
/* ===== 资源时间轴视图（resource-timeline）：行 = 资源，横向连续日轴跨多天，事件 = 跨列横条 ===== */
.res-tl-axis {
  position: relative;
  min-height: 28px;
  border-inline-start: 1px solid var(--oas-color-border);
}
.res-tl-tick {
  position: absolute;
  top: 50%;
  transform: translate(-50%, -50%);
  color: var(--oas-color-text-secondary-strong);
  font-size: var(--oas-font-size-xs);
  white-space: nowrap;
}
.res-tl-tick.today {
  color: var(--oas-color-primary);
  font-weight: 600;
}
.res-tl-row {
  display: grid;
  grid-template-columns: var(--res-label-w) 1fr;
  border-block-end: 1px solid var(--oas-color-border);
}
.res-tl-row.res-group {
  grid-template-columns: 1fr;
  background: var(--oas-color-bg-hover);
}
.res-tl-lane {
  position: relative;
  height: 60px;
  border-inline-start: 1px solid var(--oas-color-border);
  overflow: hidden;
}
.res-tl-today {
  position: absolute;
  top: 0;
  bottom: 0;
  pointer-events: none;
  background: color-mix(in srgb, var(--oas-color-primary) 6%, transparent);
}
.res-tl-bar {
  position: absolute;
  /* WCAG 2.5.8（审计收口）：timeline 资源条命中高 16 → ≥24（绝对定位覆盖层） */
  height: 24px;
  border: 0;
  border-radius: var(--oas-radius-sm);
  background: color-mix(in srgb, var(--chip-color, var(--oas-color-primary)) 22%, var(--oas-color-bg));
  color: var(--oas-color-text-primary);
  font: inherit;
  font-size: var(--oas-font-size-xs);
  padding-inline: var(--oas-space-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: start;
  pointer-events: auto;
  cursor: grab;
}
.res-tl-bar.dragging {
  cursor: grabbing;
  opacity: 0.85;
  z-index: 3;
}
.create-preview {
  position: absolute;
  background: color-mix(in srgb, var(--oas-color-primary) 22%, transparent);
  border: 1px dashed var(--oas-color-primary);
  border-radius: var(--oas-radius-sm);
  pointer-events: none;
  z-index: 4;
}
@media print {
  /* resource-timeline 宿主在 flex 父容器里 shrink-to-fit 到 min-content（实测 182px，
     刻度挤团/条截断）——print 下让宿主长开填满父宽（flex-grow 覆盖 shrink） */
  :host {
    flex: 1 1 auto;
  }
  .calendar {
    border: 0;
    border-radius: 0;
    height: auto !important;
  }
  .views,
  .header > .today,
  .header > [part='prev'],
  .header > [part='next'],
  .span-resize,
  .resize,
  .resize-start,
  .create-preview {
    display: none !important;
  }
  .timeview,
  .resourceview,
  .agenda,
  .res-body,
  .grid {
    max-height: none !important;
    overflow: visible !important;
  }
  .res-row,
  .res-tl-row,
  .event,
  .res-ev,
  .res-tl-bar {
    break-inside: avoid;
  }
  .nowline,
  .res-now {
    display: none !important;
  }
}
/* 高对比模式（forced-colors: active）兜底：当前时刻线（日/周视图 nowline + 起点圆点、
   资源视图 res-now）只凭 danger 底色表达，系统强制 background 后整线消失 →
   1px outline 找回轮廓（不占布局，时刻线几何零漂移） */
@media (forced-colors: active) {
  .nowline,
  .nowline::before,
  .res-now {
    outline: 1px solid;
  }
}
`

/** 日程事件：`{ id?, date: 'YYYY-MM-DD', title, color?, start?, end? }`（start/end 为 'HH:mm' 时刻，week/day 视图按时刻渲染 timed 块，缺省为全天事件） */
export interface SchedulerEvent {
  id?: string
  date: string
  title: string
  color?: string
  start?: string
  end?: string
  /** 全天事件结束日期（含当日；用于跨日全天事件；缺省=单日） */
  endDate?: string
  /** 重复规则（RRULE 子集）：按 freq × interval 从 date 起重复，until/count 截止。
   *  windowed 模式下组件仍展开已装载切片内的 occurrence；跨窗口 occurrence 由宿主展开为独立事件（唯一 id）。 */
  repeat?: SchedulerRepeat
  /** 提前提醒分钟数（组件到点派发 oas-remind） */
  remind?: number
  /** 所属资源 id（资源视图分组；缺省归「未分配」行） */
  resource?: string
}

/** 重复规则（RRULE 子集） */
export interface SchedulerRepeat {
  freq: 'daily' | 'weekly' | 'monthly'
  interval?: number
  until?: string
  /** 发生次数上限（与 until 同时存在时先到者生效） */
  count?: number
  /** weekly 的多 weekday（0=周日…6=周六）；缺省沿用 date 的 weekday */
  byDay?: number[]
  /** 限定月份（1-12） */
  byMonth?: number[]
  /** 限定月内日（1-31） */
  byMonthDay?: number[]
  /** BYSETPOS（如 -1 = 最后一个；月度 + byMonthDay 组合本地生效，其余频率写入 ICS） */
  bySetPos?: number
  /** 排除日期（YYYY-MM-DD，含端；EXDATE） */
  exDates?: string[]
}

/** remind 事件载荷 */
export interface SchedulerRemindDetail {
  id: string
  event: SchedulerEvent
}

/** events-change 事件载荷 */
export interface SchedulerEventsChangeDetail {
  events: SchedulerEvent[]
}

/** event-click 事件载荷 */
export interface SchedulerEventClickDetail {
  id: string
  event: SchedulerEvent
}

/** event-conflict 事件载荷（conflict-check 开启时派发）：conflicts 为与该事件同时段重叠的事件 id 列表（空数组 = 该事件冲突已消解） */
export interface SchedulerEventConflictDetail {
  id: string
  conflicts: string[]
}

/** day-click 事件载荷 */
export interface SchedulerDayClickDetail {
  date: string
  /** 资源视图下点中的资源行 id（其他视图缺省） */
  resource?: string
}

/** view-change 事件载荷 */
export interface SchedulerViewChangeDetail {
  view: SchedulerView
}

/** create 事件载荷（时间格拖拽出时间段；组件不自动建事件，宿主接到后自行 addEvent） */
export interface SchedulerCreateDetail {
  date: string
  start: string
  end: string
  resource?: string
}

/** ICS 导出选项 */
export interface IcsExportOptions {
  /** 日历名称（写入 X-WR-CALNAME） */
  calendarName?: string
  /** DTSTAMP 时间（缺省 new Date()；测试用固定值） */
  now?: Date
  /** 时间输出：floating（默认，浮动本地时间）/ utc（转换后带 Z）/ tzid（TZID + 固定偏移 VTIMEZONE） */
  timeMode?: 'floating' | 'utc' | 'tzid'
  /** IANA 时区（timeMode=utc/tzid 时用于换算；缺省系统本地时区） */
  timezone?: string
  /** 仅导出与 [rangeStart, rangeEnd] 相交的事件（YYYY-MM-DD） */
  rangeStart?: string
  rangeEnd?: string
}

/** 资源（资源视图的行） */
export interface SchedulerResource {
  id: string
  title: string
  color?: string
  /** 资源分组名；同名资源在资源视图中归入同一分组标题行 */
  group?: string
}

export type SchedulerView = 'month' | 'week' | 'day' | 'agenda' | 'resource' | 'resource-week' | 'resource-timeline'

/** windowed 模式下宿主可显式提供的「未分配」资源行 id（无/未知 resource 的事件归入该行） */
const UNASSIGNED_RESOURCE_ID = '__unassigned__'
const GROUP_RESOURCE_PREFIX = '__group__:'

const SCHEDULER_VIEWS: SchedulerView[] = [
  'month',
  'week',
  'day',
  'agenda',
  'resource',
  'resource-week',
  'resource-timeline',
]

/** 时间轴小时行高（px）——纵向时间轴（scheduler 的「时间列」轴）的窗口单位 */
const HOUR_H = 48
/** 小时窗口上下预渲染刻度数（内部常量，不进公开 API） */
const HOUR_BUFFER = 2
/** 资源行高（px）：36px 内容（res-label/res-lane min-height）+ 1px 底边框 */
const RES_ROW_H = 37
/** 资源行窗口上下预渲染行数（内部常量） */
const RES_ROW_BUFFER = 4
/** 资源周视图单元格最小高（px，镜像 CSS .res-cell min-height）——行高模型下界（防极端区间 spacer 少算） */
const RES_CELL_MIN_H = 36
/** 资源时间轴行高（px）：60px 车道（上下 4px 内边距 + 3 层 × 16px 条 + 2px 层间隙）+ 1px 底边框——
 *  定高模型（窗口化/绝对行号/spacer 守恒的事实源，镜像 RES_ROW_H 口径） */
const TL_ROW_H = 61
/** 资源时间轴车道上限：同资源重叠横条最多并排层数，超出裁切（定高 + overflow hidden，同 resource-week windowed 口径） */
const TL_MAX_LANES = 3
/** 资源时间轴轴跨度天数上限（range 托管防御）：超出裁剪 + devWarn 一次（对齐 gantt SNAP_MAX_DAYS 量级） */
const TL_MAX_DAYS = 400

/**
 * 定时事件车道分配：同一天内时间重叠的事件并排显示，避免完全叠印。
 * 半开区间（首尾相接不算重叠）；按开始时间排序后贪心占道，聚簇内统一车道数。
 */
function layoutTimedLanes(
  items: Array<{ ev: { id: string }; s: number; e: number }>,
): Map<string, { lane: number; lanes: number }> {
  const out = new Map<string, { lane: number; lanes: number }>()
  const sorted = [...items].sort((a, b) => a.s - b.s || b.e - a.e || a.ev.id.localeCompare(b.ev.id))
  let laneEnds: number[] = []
  let clusterEnd = Number.NEGATIVE_INFINITY
  let cluster: Array<{ id: string; lane: number }> = []
  const flush = (): void => {
    for (const { id, lane } of cluster) out.set(id, { lane, lanes: laneEnds.length })
    laneEnds = []
    clusterEnd = Number.NEGATIVE_INFINITY
    cluster = []
  }
  for (const it of sorted) {
    if (cluster.length > 0 && it.s >= clusterEnd) flush()
    let lane = laneEnds.findIndex((end) => end <= it.s)
    if (lane < 0) {
      lane = laneEnds.length
      laneEnds.push(it.e)
    } else {
      laneEnds[lane] = it.e
    }
    cluster.push({ id: it.ev.id, lane })
    clusterEnd = Math.max(clusterEnd, it.e)
  }
  flush()
  return out
}

/** 'HH:mm' → 分钟数；非法或越界返回 null（h 0-24、m 0-59，且 24 点仅允许整点） */
function parseTime(s: string | undefined): number | null {
  if (typeof s !== 'string' || !/^\d{1,2}:\d{2}$/.test(s)) return null
  const [h, m] = s.split(':').map(Number)
  if (h === undefined || m === undefined || h > 24 || m > 59 || (h === 24 && m !== 0)) return null
  return h * 60 + m
}

/**
 * 同日定时事件冲突检测（conflict-check 数据源）：按 date 分组，分钟区间半开相交（[s,e)，首尾相接
 * 不算）即互为冲突——与 layoutTimedLanes 车道判据同构。全日历口径（不限当前视图窗口，不按
 * resource 区分）；repeat 不展开 occurrence、跨日定时/全天事件无当日内完整时刻区间，均不参与
 * （边界见组件文档）。end 缺省按 start+60 分钟计（与 eventSegment 缺省口径一致）。
 */
function computeEventConflicts(events: Array<SchedulerEvent & { id: string }>): Map<string, string[]> {
  const byDate = new Map<string, Array<{ id: string; s: number; e: number }>>()
  for (const ev of events) {
    if (ev.repeat) continue
    if (ev.endDate && ev.endDate > ev.date) continue
    const s = parseTime(ev.start)
    if (s === null) continue
    const e = parseTime(ev.end) ?? s + 60
    const bucket = byDate.get(ev.date)
    if (bucket) bucket.push({ id: ev.id, s, e: Math.max(e, s) })
    else byDate.set(ev.date, [{ id: ev.id, s, e: Math.max(e, s) }])
  }
  const out = new Map<string, string[]>()
  for (const items of byDate.values()) {
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i]!
        const b = items[j]!
        if (a.s < b.e && b.s < a.e) {
          const la = out.get(a.id)
          if (la) la.push(b.id)
          else out.set(a.id, [b.id])
          const lb = out.get(b.id)
          if (lb) lb.push(a.id)
          else out.set(b.id, [a.id])
        }
      }
    }
  }
  for (const list of out.values()) list.sort()
  return out
}

/** 冲突快照签名（确定性序列化：id 排序 + 各冲突列表已排序，与键插入序无关） */
function conflictSignature(map: Map<string, string[]>): string {
  return [...map.keys()]
    .sort()
    .map((k) => `${k}:${map.get(k)!.join(',')}`)
    .join('|')
}

function sanitizeEvents(v: unknown): SchedulerEvent[] {
  if (!Array.isArray(v)) return []
  const out: SchedulerEvent[] = []
  for (const item of v) {
    if (typeof item !== 'object' || item === null) continue
    const it = item as Record<string, unknown>
    if (typeof it.date !== 'string' || !parseISODate(it.date)) continue
    if (typeof it.title !== 'string' || it.title === '') continue
    const ev: SchedulerEvent = { date: it.date, title: it.title }
    if (typeof it.id === 'string' && it.id !== '') ev.id = it.id
    if (typeof it.color === 'string' && it.color !== '') ev.color = it.color
    if (typeof it.start === 'string' && it.start !== '' && parseTime(it.start) !== null) ev.start = it.start
    if (typeof it.end === 'string' && it.end !== '' && parseTime(it.end) !== null) ev.end = it.end
    if (typeof it.endDate === 'string' && it.endDate !== '') {
      const startDay = parseISODate(it.date)
      const endDay = parseISODate(it.endDate)
      if (startDay && endDay && endDay.getTime() >= startDay.getTime()) ev.endDate = toISODate(endDay)
    }
    if (typeof it.repeat === 'object' && it.repeat !== null) {
      const r = it.repeat as Record<string, unknown>
      if (r.freq === 'daily' || r.freq === 'weekly' || r.freq === 'monthly') {
        const rep: SchedulerRepeat = { freq: r.freq }
        if (typeof r.interval === 'number' && r.interval >= 1) rep.interval = r.interval
        if (typeof r.until === 'string' && r.until !== '') rep.until = r.until
        if (typeof r.count === 'number' && Number.isInteger(r.count) && r.count >= 1) rep.count = r.count
        if (Array.isArray(r.byDay)) {
          const days = [
            ...new Set(
              r.byDay.filter((n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 6),
            ),
          ]
          if (days.length) rep.byDay = days
        }
        if (Array.isArray(r.byMonth)) {
          const months = [
            ...new Set(
              r.byMonth.filter((n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 12),
            ),
          ]
          if (months.length) rep.byMonth = months
        }
        if (Array.isArray(r.byMonthDay)) {
          const mdays = [
            ...new Set(
              r.byMonthDay.filter(
                (n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 31,
              ),
            ),
          ]
          if (mdays.length) rep.byMonthDay = mdays
        }
        if (typeof r.bySetPos === 'number' && Number.isInteger(r.bySetPos) && r.bySetPos !== 0)
          rep.bySetPos = r.bySetPos
        if (Array.isArray(r.exDates)) {
          const ex = [
            ...new Set(
              r.exDates
                .filter((x): x is string => typeof x === 'string' && !!parseISODate(x))
                .map((x) => toISODate(parseISODate(x)!)),
            ),
          ]
          if (ex.length) rep.exDates = ex
        }
        ev.repeat = rep
      }
    }
    // repeat 与 endDate 不组合：跨日条按原始事件渲染，重复按 occurrence 展开；两者并存会同时被两条路径跳过而隐形
    if (ev.repeat && ev.endDate) delete ev.endDate
    if (typeof it.remind === 'number' && Number.isFinite(it.remind) && it.remind >= 0) ev.remind = it.remind
    if (typeof it.resource === 'string' && it.resource !== '') ev.resource = it.resource
    out.push(ev)
  }
  return out
}

/** 资源清洗：id 与 title 必填、id 去重；非法项丢弃 */
function sanitizeResources(v: unknown): SchedulerResource[] {
  if (!Array.isArray(v)) return []
  const out: SchedulerResource[] = []
  const seen = new Set<string>()
  for (const item of v) {
    if (typeof item !== 'object' || item === null) continue
    const it = item as Record<string, unknown>
    if (typeof it.id !== 'string' || it.id === '' || seen.has(it.id)) continue
    if (typeof it.title !== 'string' || it.title === '') continue
    seen.add(it.id)
    const r: SchedulerResource = { id: it.id, title: it.title }
    if (typeof it.color === 'string' && it.color !== '') r.color = it.color
    if (typeof it.group === 'string' && it.group.trim() !== '') r.group = it.group.trim()
    out.push(r)
  }
  return out
}

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

/** 两个「日历日」相差的天数（取 UTC 年月日归一，跨 DST 恒为整数，不受 23/25 小时日影响） */
function calDayDiff(a: Date, b: Date): number {
  return Math.round(
    (Date.UTC(a.getFullYear(), a.getMonth(), a.getDate()) - Date.UTC(b.getFullYear(), b.getMonth(), b.getDate())) /
      86_400_000,
  )
}

/** 日历加天：按本地年月日构造（毫秒步进在 DST 日会落到前一天 23:00 / 后一天 01:00） */
function addCalendarDays(d: Date, days: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days)
}

/** 以周日为界的周首日（byDay 的 0=周日 与 getDay() 同口径） */
function weekStartSunday(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - d.getDay())
}

/** weekly 的有效 byDay：去重升序（ICS BYDAY 与顺序无关；COUNT 序号按星期顺序计） */
function weeklyByDay(rep: SchedulerRepeat, d0: Date): number[] {
  const raw = rep.byDay?.length ? rep.byDay : [d0.getDay()]
  return [...new Set(raw)].sort((a, b) => a - b)
}

function icsDate(d: Date): string {
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`
}

function icsDateTime(d: Date, minutes: number): string {
  const offset = Math.floor(minutes / 1440)
  const day = offset === 0 ? d : new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset)
  const h = Math.floor((minutes % 1440) / 60)
  const m = minutes % 60
  return `${icsDate(day)}T${pad2(h)}${pad2(m)}00`
}

/** UTC DTSTAMP（ICS 规范要求 UTC） */
/** 时区在给定时刻的 UTC 偏移（分钟，东正西负） */
function tzOffsetMinutes(timeZone: string | undefined, at: Date): number {
  if (!timeZone) return -at.getTimezoneOffset()
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).formatToParts(at)
    const get = (t: string): number => Number(parts.find((p) => p.type === t)?.value ?? 0)
    const asUTC = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'))
    return Math.round((asUTC - at.getTime()) / 60_000)
  } catch {
    return -at.getTimezoneOffset()
  }
}

/** 本地墙钟 → UTC（DST 用两轮偏移校正） */
function wallToUtc(day: Date, minutes: number, timeZone: string | undefined): Date {
  const y = day.getFullYear()
  const mo = day.getMonth()
  const d = day.getDate()
  if (!timeZone) return new Date(y, mo, d, 0, minutes)
  // 墙钟以 UTC 字段构造，再按目标时区偏移换算（避免宿主本地时区二次偏移）
  const wallAsUtc = Date.UTC(y, mo, d, 0, minutes)
  let utc = new Date(wallAsUtc - tzOffsetMinutes(timeZone, new Date(wallAsUtc)) * 60_000)
  utc = new Date(wallAsUtc - tzOffsetMinutes(timeZone, utc) * 60_000)
  return utc
}

function icsUtcStamp(d: Date): string {
  return (
    `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}` +
    `T${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}${pad2(d.getUTCSeconds())}Z`
  )
}

function icsStamp(d: Date): string {
  return (
    `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}` +
    `T${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}${pad2(d.getUTCSeconds())}Z`
  )
}

function icsEscape(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,')
}

/** 75 octet 折行（续行以空格开头；按 UTF-8 字节数计算，避免截断多字节字符） */
function foldIcsLine(line: string): string {
  const enc = new TextEncoder()
  if (enc.encode(line).length <= 75) return line
  const parts: string[] = []
  let chunk = ''
  let bytes = 0
  for (const ch of line) {
    const b = enc.encode(ch).length
    if (bytes + b > 74) {
      parts.push(chunk)
      chunk = ` ${ch}`
      bytes = 1 + b
    } else {
      chunk += ch
      bytes += b
    }
  }
  if (chunk) parts.push(chunk)
  return parts.join('\r\n')
}

/**
 * 导出 iCalendar（ICS，RFC 5545 子集）。纯函数，不修改输入。
 * - 无 start 的事件按全天处理（DTSTART/DTEND 为 VALUE=DATE，结束为次日）。
 * - 有 start 的事件使用**浮动本地时间**（不写 TZID，便于跨客户端；时区锚定由宿主按需转换）。
 * - repeat 映射为 RRULE:FREQ/INTERVAL/UNTIL（until 含当日；不带时区）。
 * - 非法日期事件跳过；输出 CRLF 换行、75 字节折行。
 */
export function eventsToIcs(events: SchedulerEvent[], options: IcsExportOptions = {}): string {
  const stamp = icsStamp(options.now ?? new Date())
  const timeMode = options.timeMode ?? 'floating'
  const tz = timeMode === 'tzid' ? options.timezone : undefined
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//OAS-UI//Scheduler//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ]
  if (options.calendarName) lines.push('X-WR-CALNAME:' + icsEscape(options.calendarName))
  // TZID 模式：固定偏移 VTIMEZONE（标准/夏令时各一条近似观察项；跨 DST 精确转换请用 utc）
  if (tz) {
    const jan = tzOffsetMinutes(tz, new Date(2026, 0, 1))
    const jul = tzOffsetMinutes(tz, new Date(2026, 6, 1))
    const off = (m: number): string => {
      const sign = m >= 0 ? '+' : '-'
      const a = Math.abs(m)
      return sign + pad2(Math.floor(a / 60)) + pad2(a % 60)
    }
    lines.push('BEGIN:VTIMEZONE', 'TZID:' + tz, 'X-LIC-LOCATION:' + tz)
    lines.push(
      'BEGIN:STANDARD',
      'DTSTART:19700101T000000',
      'TZOFFSETFROM:' + off(jan),
      'TZOFFSETTO:' + off(jan),
      'TZNAME:STD',
      'END:STANDARD',
    )
    if (jul !== jan) {
      lines.push(
        'BEGIN:DAYLIGHT',
        'DTSTART:19700601T000000',
        'TZOFFSETFROM:' + off(jan),
        'TZOFFSETTO:' + off(jul),
        'TZNAME:DST',
        'END:DAYLIGHT',
      )
    }
    lines.push('END:VTIMEZONE')
  }
  events.forEach((ev, index) => {
    if (!ev || typeof ev.date !== 'string' || !ev.title) return
    const day = parseISODate(ev.date)
    if (!day) return
    if (options.rangeStart && (ev.endDate ?? ev.date) < options.rangeStart) return
    if (options.rangeEnd && ev.date > options.rangeEnd) return
    const id = String(ev.id ?? 'oas-' + index + '-' + icsDate(day)).replace(/[\r\n]/g, '')
    const startMin = parseTime(ev.start)
    const allDay = startMin === null
    const endMinRaw = parseTime(ev.end)
    const endDate = ev.endDate ? parseISODate(ev.endDate) : null
    const crossDay = !allDay && !!endDate && endDate.getTime() > day.getTime()
    // 跨日定时事件：end 是末日当日的时刻，不做「同日最短 15 分钟」夹取（否则 02:00 被抬成 22:15）
    const timedEnd = allDay
      ? null
      : crossDay
        ? Math.max(endMinRaw ?? startMin!, 0)
        : Math.max(endMinRaw ?? startMin! + 60, startMin! + 15)
    const nextDay = endDate
      ? new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate() + 1)
      : new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1)
    const start = allDay ? icsDate(day) : icsDateTime(day, startMin!)
    const endDay = crossDay && endDate ? endDate : day
    const end = allDay ? icsDate(nextDay) : icsDateTime(endDay, timedEnd!)
    let dtStart: string
    let dtEnd: string
    if (allDay) {
      dtStart = 'DTSTART;VALUE=DATE:' + start
      dtEnd = 'DTEND;VALUE=DATE:' + end
    } else if (timeMode === 'utc') {
      dtStart = 'DTSTART:' + icsUtcStamp(wallToUtc(day, startMin!, options.timezone))
      // 24:00 仍按「次日 00:00」换算；跨日事件的 end 本身就落在 endDate 当日
      const endOffset = Math.floor(timedEnd! / 1440)
      const utcEndDay = new Date(endDay.getFullYear(), endDay.getMonth(), endDay.getDate() + endOffset)
      dtEnd = 'DTEND:' + icsUtcStamp(wallToUtc(utcEndDay, timedEnd! % 1440, options.timezone))
    } else if (timeMode === 'tzid' && tz) {
      dtStart = 'DTSTART;TZID=' + tz + ':' + start
      dtEnd = 'DTEND;TZID=' + tz + ':' + end
    } else {
      dtStart = 'DTSTART:' + start
      dtEnd = 'DTEND:' + end
    }
    lines.push('BEGIN:VEVENT')
    lines.push('UID:' + id + '@oas-ui')
    lines.push('DTSTAMP:' + stamp)
    lines.push(dtStart, dtEnd)
    lines.push('SUMMARY:' + icsEscape(ev.title))
    if (ev.repeat) {
      let rule = 'FREQ=' + ev.repeat.freq.toUpperCase()
      const interval = Math.max(1, Math.floor(ev.repeat.interval ?? 1))
      if (interval > 1) rule += ';INTERVAL=' + interval
      if (ev.repeat.count) rule += ';COUNT=' + Math.floor(ev.repeat.count)
      const byDay = ev.repeat.byDay
      if (ev.repeat.freq === 'weekly' && byDay?.length) {
        const names = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']
        // BYDAY 与顺序无关：统一升序输出，保证同一规则导出稳定
        rule +=
          ';BYDAY=' +
          [...new Set(byDay)]
            .sort((a, b) => a - b)
            .map((d) => names[d])
            .join(',')
      }
      if (ev.repeat.byMonth?.length) rule += ';BYMONTH=' + ev.repeat.byMonth.join(',')
      if (ev.repeat.byMonthDay?.length) rule += ';BYMONTHDAY=' + ev.repeat.byMonthDay.join(',')
      if (ev.repeat.bySetPos) rule += ';BYSETPOS=' + ev.repeat.bySetPos
      const until = ev.repeat.until ? parseISODate(ev.repeat.until) : null
      if (until) {
        if (allDay) rule += ';UNTIL=' + icsDate(until)
        else if (timeMode === 'utc')
          rule += ';UNTIL=' + icsUtcStamp(new Date(until.getFullYear(), until.getMonth(), until.getDate(), 23, 59))
        else rule += ';UNTIL=' + icsDate(until) + 'T235959'
      }
      lines.push('RRULE:' + rule)
      const exDates = (ev.repeat.exDates ?? []).map((x) => parseISODate(x)).filter((d): d is Date => d !== null)
      if (exDates.length) {
        // EXDATE 的值类型必须与 DTSTART 一致：全天用 DATE，定时事件用同款 datetime（含 utc/tzid 变体）
        if (allDay) {
          lines.push('EXDATE;VALUE=DATE:' + exDates.map((d) => icsDate(d)).join(','))
        } else if (timeMode === 'utc') {
          lines.push('EXDATE:' + exDates.map((d) => icsUtcStamp(wallToUtc(d, startMin!, options.timezone))).join(','))
        } else if (timeMode === 'tzid' && tz) {
          lines.push('EXDATE;TZID=' + tz + ':' + exDates.map((d) => icsDateTime(d, startMin!)).join(','))
        } else {
          lines.push('EXDATE:' + exDates.map((d) => icsDateTime(d, startMin!)).join(','))
        }
      }
    }
    if (ev.color) lines.push('X-OAS-COLOR:' + icsEscape(ev.color))
    if (ev.remind !== undefined && ev.remind >= 0) {
      lines.push(
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        `TRIGGER:-PT${Math.floor(ev.remind)}M`,
        'DESCRIPTION:' + icsEscape(ev.title),
        'END:VALARM',
      )
    }
    lines.push('END:VEVENT')
  })
  lines.push('END:VCALENDAR')
  return lines.map(foldIcsLine).join('\r\n') + '\r\n'
}

export class OASScheduler extends OASElement {
  static override get observedAttributes(): string[] {
    return [
      'events',
      'resources',
      'page-show-date',
      'first-day-of-week',
      'locale',
      'view',
      'start-hour',
      'end-hour',
      'timezone',
      'secondary-timezone',
      'show-now',
      // 同日定时事件冲突校验（opt-in 默认关）
      'conflict-check',
      'dir',
      // 服务端资源行窗口协议（resource / resource-week）
      'windowed',
      'total',
      'window-start',
      // 时间范围托管协议（oas-range-request）
      'range-start',
      'range-end',
    ]
  }

  private static readonly VIEW_KEY: Record<SchedulerView, string> = {
    month: 'scheduler.viewMonth',
    week: 'scheduler.viewWeek',
    day: 'scheduler.viewDay',
    agenda: 'scheduler.viewAgenda',
    resource: 'scheduler.viewResource',
    'resource-week': 'scheduler.viewResourceWeek',
    'resource-timeline': 'scheduler.viewResourceTimeline',
  }

  private _events: Array<SchedulerEvent & { id: string }> = []
  private _eventsAttrCache = ''
  private _resources: SchedulerResource[] = []
  private _resourcesAttrCache = ''
  /** 按资源分桶的事件索引：key = 有效 resource id 或 ''（未分配行），桶内保持 _events 原序（update() 时重建） */
  private _eventsByResource = new Map<string, Array<SchedulerEvent & { id: string }>>()
  /** 无有效 resource 归属的事件数（update() 时重建；resourceRows 判定是否追加「未分配」行） */
  private _unassignedCount = 0
  /** 仅内部诊断：资源视图按桶扫描的事件累计数（性能回归断言用，不参与渲染逻辑） */
  private _diagEventScans = 0
  private nowTimer = 0
  private nextId = 1
  private viewDate: Date = startOfDay(new Date())
  /** 服务端资源行窗口（resource / resource-week）；非 windowed 时行为与旧版本一致 */
  private winMode = readWindowedMode(false, 0, 0, 0)
  private lastWindowReq: { start: number; end: number } | null = null
  private lastRangeReq: { startMs: number; endMs: number } | null = null
  private windowReason: WindowRequestReason = 'init'
  private initialWindowAnchored = false
  private printAll = false
  private warnedWindowConfig = false
  private warnedWindowOverflow = false
  private warnedGroupedWindowed = false
  private warnedSecondaryTimezone = false
  private lastPageAnchor = ''
  private lastTz = ''
  private anchorInit = false
  private gridEl: HTMLElement | null = null
  private titleEl: HTMLElement | null = null
  private viewMode: SchedulerView = 'month'
  private lastView = ''
  private dragCtx: {
    id: string
    mode: 'move' | 'resize' | 'resize-start'
    originStart: number
    originEnd: number
    newStart?: string
    newEnd?: string
  } | null = null
  private dropCol: HTMLElement | null = null
  /** 单步撤销快照：仅记录 updateEvent 前的事件数组；重叠事件仍按车道并存渲染（conflict-check
   *  开启时额外加 .conflict 标记并派发 oas-event-conflict，但不阻断写入、不视为非法） */
  private undoBefore: Array<SchedulerEvent & { id: string }> | null = null
  /** conflict-check 下当前冲突事件 id 集（update 重算；renderTimedEvent 据此加 .conflict 标记） */
  private conflictIds: Set<string> = new Set()
  /** oas-event-conflict 幂等签名（上次派发的冲突快照 Map；null = 从未派发/已重置）——
   *  同一快照不重复派发；关闭时重置，重新开启按新快照重发首帧（同 gantt oas-resource-conflict 口径） */
  private lastConflictMap: Map<string, string[]> | null = null
  private createCtx: {
    mode: 'v' | 'h'
    iso: string
    resource?: string
    anchor: number
    cur: number
    track: HTMLElement
  } | null = null
  private previewEl: HTMLElement | null = null
  /** scroll 合帧句柄（时间轴/资源视图共用；组件卸载取消未决帧） */
  private scrollRaf = 0
  /** 上次资源行窗口：scroll 合帧后窗口未变则跳过重建 */
  private lastRowWin: { start: number; end: number } | null = null
  /** 上次小时窗口：同上 */
  private lastHourWin: { start: number; end: number } | null = null
  /** scroll 监听绑定标记（bind 全生命周期只跑一次；断连清理后复位以便重连重绑） */
  private scrollBound = false
  private onCreateEsc = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' && this.createCtx) {
      this.createCtx = null
      document.removeEventListener('keydown', this.onCreateEsc)
      this.clearCreatePreview()
    }
  }

  /**
   * @apiProperty 日程事件（公开读/写通道）：读为数组拷贝（含自动分配的 id）；写为程序性赋值
   * （序列化进受控 `events` 属性并重渲染、派发 oas-events-change）。
   */
  get events(): SchedulerEvent[] {
    return this._events.map((e) => ({ ...e, repeat: e.repeat ? { ...e.repeat } : undefined }))
  }
  set events(v: SchedulerEvent[]) {
    const next = this.normalizeWithIds(sanitizeEvents(parseJsonArray<SchedulerEvent>(v as unknown)))
    // 受控宿主常把 oas-events-change 的 events 原样写回：按清洗后语义判等，避免键序差异清掉撤销快照
    if (!this.sameEvents(next)) this.undoBefore = null
    this._events = next
    this._eventsAttrCache = JSON.stringify(this._events)
    this.setAttribute('events', this._eventsAttrCache)
    this.update()
    this.emitEventsChange()
  }

  /**
   * @apiProperty 资源列表（资源视图的行）：读为数组拷贝；写序列化进受控 `resources` 属性并重渲染。
   */
  get resources(): SchedulerResource[] {
    return this._resources.map((r) => ({ ...r }))
  }
  set resources(v: SchedulerResource[]) {
    this._resources = sanitizeResources(parseJsonArray<SchedulerResource>(v as unknown))
    this._resourcesAttrCache = JSON.stringify(this._resources)
    this.setAttribute('resources', this._resourcesAttrCache)
    this.update()
  }

  /** 导出当前事件的 ICS 字符串（纯函数 eventsToIcs 的实例便捷通道；不触发重渲染） */
  exportIcs(options?: IcsExportOptions): string {
    return eventsToIcs(this._events, options)
  }

  /** 下载当前事件的 ICS 文件（浏览器环境；返回生成的 ICS 字符串便于测试/宿主复用） */
  downloadIcs(filename = 'oas-events.ics', options?: IcsExportOptions): string {
    const ics = this.exportIcs(options)
    if (typeof document !== 'undefined' && typeof URL !== 'undefined' && typeof Blob !== 'undefined') {
      const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }))
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      a.rel = 'noopener'
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 0)
    }
    return ics
  }

  /** 新增事件：返回分配到的 id */
  addEvent(ev: SchedulerEvent): string {
    if (!this.validDateRange(ev.date, ev.endDate)) return ''
    const [item] = this.normalizeWithIds(sanitizeEvents([ev]), true)
    if (!item || !this.validDateRange(item.date, item.endDate) || !this.validTimeRange(item)) return ''
    this._events = [...this._events, item]
    this.undoBefore = null
    this.syncEventsAttr()
    this.emitEventsChange()
    return item.id
  }

  /**
   * @apiProperty 是否有可撤销的单步事件变更（只读；配合 undo()）
   */
  get canUndo(): boolean {
    return this.undoBefore !== null
  }

  /** 同日定时事件必须 end > start；跨日事件由 endDate 表达，允许 end 早于 start */
  private validTimeRange(ev: SchedulerEvent): boolean {
    if (!ev.start || !ev.end) return true
    const start = parseTime(ev.start)
    const end = parseTime(ev.end)
    if (start === null || end === null) return true
    if (ev.endDate && ev.endDate !== ev.date) return true
    return end > start
  }

  /** endDate 合法且不早于 date */
  private validDateRange(date: string | undefined, endDate: string | undefined): boolean {
    if (endDate === undefined || endDate === '') return true
    const end = parseISODate(endDate)
    if (!end) return false
    const start = typeof date === 'string' ? parseISODate(date) : null
    return !start || end >= start
  }

  /** patch 不能把 endDate 写成非法日期，也不能让 date 落到既有 endDate 之后 */
  private validDatePatch(base: SchedulerEvent, patch: Partial<SchedulerEvent>): boolean {
    const date = typeof patch.date === 'string' ? patch.date : base.date
    const endDate = 'endDate' in patch ? patch.endDate : base.endDate
    return this.validDateRange(date, endDate)
  }

  /** 按 id 更新事件（浅合并 patch 后走 sanitize 清洗；找不到或时间区间非法返回 false） */
  updateEvent(id: string, patch: Partial<SchedulerEvent>): boolean {
    const idx = this._events.findIndex((e) => e.id === id)
    if (idx < 0) return false
    if (!this.validDatePatch(this._events[idx]!, patch)) return false
    const merged = { ...this._events[idx]!, ...patch, id }
    const [clean] = sanitizeEvents([merged])
    if (!clean) return false
    ;(clean as SchedulerEvent & { id: string }).id = id
    // 只有改到时间字段才重校验区间：已载入的非法旧数据不能冻结标题等无关更新
    const touchesTime = 'start' in patch || 'end' in patch || 'endDate' in patch || 'date' in patch
    if (touchesTime && !this.validTimeRange(clean)) return false
    this.undoBefore = this._events.map((item) => ({ ...item }))
    this._events = [
      ...this._events.slice(0, idx),
      clean as SchedulerEvent & { id: string },
      ...this._events.slice(idx + 1),
    ]
    this.syncEventsAttr()
    this.emitEventsChange()
    return true
  }

  /** 撤销最近一次 updateEvent（单步）；无可撤销变更时返回 false */
  undo(): boolean {
    if (!this.undoBefore) return false
    this._events = this.undoBefore
    this.undoBefore = null
    this.syncEventsAttr()
    this.emitEventsChange()
    return true
  }

  /** 按 id 删除事件；找不到返回 false */
  removeEvent(id: string): boolean {
    const idx = this._events.findIndex((e) => e.id === id)
    if (idx < 0) return false
    this._events = [...this._events.slice(0, idx), ...this._events.slice(idx + 1)]
    this.undoBefore = null
    this.syncEventsAttr()
    this.emitEventsChange()
    return true
  }

  /** 语义判等：两边都走清洗+id 归一，忽略宿主回写带来的键序/undefined 差异 */
  private sameEvents(next: Array<SchedulerEvent & { id: string }>): boolean {
    const current = this.normalizeWithIds(sanitizeEvents(this._events))
    return JSON.stringify(next) === JSON.stringify(current)
  }

  /**
   * id 归一化（避让集与重复判定分离）：
   * - 显式 id：本批首次出现且不撞（respectExisting 时的）存量 → 保留；本批重复或撞存量 → 自动避让
   * - 自动 id：避让「存量 + 本批全部显式 id + 已分配 id」
   */
  private normalizeWithIds(v: SchedulerEvent[], respectExisting = false): Array<SchedulerEvent & { id: string }> {
    const avoid = new Set<string>()
    if (respectExisting) for (const e of this._events) avoid.add(e.id)
    for (const e of v) {
      if (e.id && e.id !== '') avoid.add(e.id)
    }
    const seen = new Set<string>()
    return v.map((e) => {
      let id: string
      if (e.id && e.id !== '' && !seen.has(e.id) && (!respectExisting || !this._events.some((x) => x.id === e.id))) {
        id = e.id
      } else {
        id = this.allocId(avoid)
      }
      seen.add(id)
      avoid.add(id)
      return { ...e, id }
    })
  }

  private allocId(used?: Set<string>): string {
    const taken = used ?? new Set(this._events.map((e) => e.id))
    let id = `ev${this.nextId++}`
    while (taken.has(id)) id = `ev${this.nextId++}`
    return id
  }

  private syncEventsAttr(): void {
    this._eventsAttrCache = JSON.stringify(this._events)
    this.setAttribute('events', this._eventsAttrCache)
    this.update()
  }

  private emitEventsChange(): void {
    this.emit('events-change', { events: this.events } satisfies SchedulerEventsChangeDetail)
  }

  private syncEvents(): void {
    const raw = this.getAttr('events', '')
    if (raw === this._eventsAttrCache) return
    this._eventsAttrCache = raw
    let parsed: unknown
    try {
      parsed = raw === '' ? [] : JSON.parse(raw)
    } catch {
      parsed = []
    }
    const next = this.normalizeWithIds(sanitizeEvents(parsed))
    // 受控回写与当前数据相同：不清撤销快照
    if (!this.sameEvents(next)) this.undoBefore = null
    this._events = next
  }

  private syncResources(): void {
    const raw = this.getAttr('resources', '')
    if (raw === this._resourcesAttrCache) return
    this._resourcesAttrCache = raw
    let parsed: unknown
    try {
      parsed = raw === '' ? [] : JSON.parse(raw)
    } catch {
      parsed = []
    }
    this._resources = sanitizeResources(parsed)
  }

  /** 重建资源索引：事件顺序保持 _events 原序；resource 缺失或不在显式资源集 → '' 桶（未分配行）。
   *  _events/_resources 的全部变更路径（setter/attribute 同步/CRUD）都经过 update()，此处一次性建索引；
   *  资源视图渲染与滚动帧按索引取数（O(窗口行 × 该行事件数)），不再每可见行全量扫描事件 */
  private rebuildResourceIndex(): void {
    const ids = new Set<string>()
    for (const r of this._resources) ids.add(r.id)
    const byResource = new Map<string, Array<SchedulerEvent & { id: string }>>()
    let unassigned = 0
    const hasUnassignedRow = ids.has(UNASSIGNED_RESOURCE_ID)
    for (const e of this._events) {
      const key = e.resource && ids.has(e.resource) ? e.resource : hasUnassignedRow ? UNASSIGNED_RESOURCE_ID : ''
      if (key === '') unassigned++
      let bucket = byResource.get(key)
      if (!bucket) {
        bucket = []
        byResource.set(key, bucket)
      }
      bucket.push(e)
    }
    this._eventsByResource = byResource
    this._unassignedCount = unassigned
  }

  /** 生效 locale：宿主自身 `locale` 属性 > config-provider 注入 > 全局（resolveLocale 统一链，
   *  下划线归一 + DateTimeFormat 支持度校验，非法标签安全回落，不再非空短路直传原始值） */
  private effectiveLocale(): string {
    return resolveLocale(this)
  }

  private effectiveWeekStart(): number {
    const raw = this.getAttr('first-day-of-week', '')
    if (/^[0-6]$/.test(raw)) return Number(raw)
    return getWeekStart(this.effectiveLocale())
  }

  /** 时间轴起始小时（方法名避开 start-hour 属性的 camelCase（startHour）——同名会被宿主
   *  property 赋值遮蔽原型方法，day/week 视图渲染内部调用即抛 TypeError） */
  private startHourValue(): number {
    const h = Math.floor(Number(this.getAttr('start-hour', '8')))
    return Number.isFinite(h) && h >= 0 && h <= 23 ? h : 8
  }

  /** 时间轴结束小时（方法名避开 end-hour 属性的 camelCase，同上） */
  private endHourValue(): number {
    const h = Math.floor(Number(this.getAttr('end-hour', '20')))
    const valid = Number.isFinite(h) && h <= 24 ? h : 20
    // 非法区间（end <= start）钳到 start+1，防时间轴负高度塌陷
    return Math.max(valid, this.startHourValue() + 1)
  }

  /** 时区（IANA，如 'Asia/Shanghai'；空串 = 本地） */
  private timezoneName(): string {
    const tz = this.getAttr('timezone', '')
    if (!tz) return ''
    try {
      new Intl.DateTimeFormat('en', { timeZone: tz })
      return tz
    } catch {
      return ''
    }
  }

  /** 副时区（时间刻度第二行标签）；非法/与主时区相同则隐藏 */
  private secondaryTimezoneName(): string {
    const tz = this.getAttr('secondary-timezone', '').trim()
    if (!tz || tz === this.timezoneName()) return ''
    try {
      new Intl.DateTimeFormat('en', { timeZone: tz })
      return tz
    } catch {
      if (!this.warnedSecondaryTimezone) {
        this.warnedSecondaryTimezone = true
        devWarn(`[oas-scheduler] secondary-timezone "${tz}" 非法，已忽略`)
      }
      return ''
    }
  }

  private secondaryTimeLabel(date: Date): string {
    const tz = this.secondaryTimezoneName()
    if (!tz) return ''
    try {
      return new Intl.DateTimeFormat('en-GB', {
        timeZone: tz,
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }).format(date)
    } catch {
      return ''
    }
  }

  /** 时区感知的日期格式化（设了 timezone 走 Intl timeZone，否则本地 formatToken） */
  private fmtTz(d: Date, token: string): string {
    // 面板日期已是「目标时区日历日」（page-show-date 直用 / todayTz 归一），直接本地格式化
    return formatToken(d, token, this.effectiveLocale())
  }

  /** 时区感知的「今天」（按目标时区的年月日取本地零点） */
  private todayTz(): Date {
    const tz = this.timezoneName()
    if (!tz) return startOfDay(new Date())
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date())
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0)
    return new Date(get('year'), get('month') - 1, get('day'))
  }

  private setView(v: SchedulerView): void {
    this.viewMode = v
    this.setAttribute('view', v)
    this.emit('view-change', { view: v } satisfies SchedulerViewChangeDetail)
    this.renderCurrentView()
  }

  private renderCurrentView(): void {
    const monthParts = this.shadow.querySelectorAll<HTMLElement>('[part="weekdays"], [part="grid"]')
    const timeview = this.shadow.querySelector<HTMLElement>('[part="timeview"]')
    const agenda = this.shadow.querySelector<HTMLElement>('[part="agenda"]')
    const resEl = this.shadow.querySelector<HTMLElement>('[part="resource"]')
    const isTime = this.viewMode === 'week' || this.viewMode === 'day'
    const isAgenda = this.viewMode === 'agenda'
    const isResource =
      this.viewMode === 'resource' || this.viewMode === 'resource-week' || this.viewMode === 'resource-timeline'
    for (const p of monthParts) p.hidden = isTime || isAgenda || isResource
    if (timeview) timeview.hidden = !isTime
    if (agenda) agenda.hidden = !isAgenda
    if (resEl) resEl.hidden = !isResource
    this.stopNowTimer()
    if (isTime) {
      this.renderTimeView()
      this.startNowTimer()
    } else if (isAgenda) this.renderAgenda()
    else if (isResource) {
      this.renderResource()
      // 资源单日视图（今天）有 now 线，需每分钟刷新位置；resource-week / resource-timeline 无 now 线不启动定时器
      if (this.viewMode === 'resource') this.startNowTimer()
    } else {
      this.renderWeekdays()
      this.renderMonth()
    }
    // 可滚动容器键盘可达（axe: scrollable-region-focusable）：仅内容真实溢出时补 tabindex，
    // 不可滚动时不加（避免多出空 Tab 停靠点）。隐藏视图（切走后仍留在 DOM）恒移除
    this.syncScrollFocusable(timeview)
    this.syncScrollFocusable(resEl)
    this.requestRangeIfNeeded()
  }

  /** 滚动容器键盘可达性同步：真实溢出才 tabindex=0，否则移除（无空 Tab 停靠点） */
  private syncScrollFocusable(el: HTMLElement | null): void {
    if (!el) return
    const overflow = !el.hidden && (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1)
    if (overflow) el.setAttribute('tabindex', '0')
    else el.removeAttribute('tabindex')
  }

  private template(): string {
    return `
      <style>${STYLE}</style>
      <div class="calendar" part="calendar">
        <div class="header" part="header">
          <button type="button" class="prev" part="prev"></button>
          <button type="button" class="next" part="next"></button>
          <div class="title" part="title" aria-live="polite"></div>
          <button type="button" class="today" part="today"></button>
          <span class="views" part="views">
            <button type="button" data-view="month"></button>
            <button type="button" data-view="week"></button>
            <button type="button" data-view="day"></button>
            <button type="button" data-view="agenda"></button>
            <button type="button" data-view="resource"></button>
            <button type="button" data-view="resource-week"></button>
            <button type="button" data-view="resource-timeline"></button>
          </span>
        </div>
        <div class="weekdays" part="weekdays"></div>
        <div class="grid" part="grid" role="group"></div>
        <div class="timeview" part="timeview" hidden></div>
        <div class="resourceview" part="resource" hidden></div>
        <div class="agenda" part="agenda" hidden></div>
      </div>
    `
  }

  private bind(): void {
    this.gridEl = this.shadow.querySelector<HTMLElement>('[part="grid"]')
    this.titleEl = this.shadow.querySelector<HTMLElement>('[part="title"]')
    this.shadow.querySelector<HTMLElement>('[part="prev"]')?.addEventListener('click', () => this.navigate(-1))
    this.shadow.querySelector<HTMLElement>('[part="next"]')?.addEventListener('click', () => this.navigate(1))
    this.shadow.querySelector<HTMLElement>('[part="today"]')?.addEventListener('click', () => {
      this.viewDate = this.todayTz()
      this.renderCurrentView()
    })
    for (const btn of this.shadow.querySelectorAll<HTMLButtonElement>('[part="views"] button')) {
      btn.addEventListener('click', () => {
        const v = btn.dataset.view as SchedulerView
        if (v && v !== this.viewMode) this.setView(v)
      })
    }
    this.bindScrollWindows()
    this.bindPrintListeners()
  }

  /** 打印监听幂等绑定（重连时只补监听，不重跑 bind 里的匿名按钮监听） */
  private printBound = false
  private bindPrintListeners(): void {
    if (this.printBound) return
    this.printBound = true
    window.addEventListener('beforeprint', this.onBeforePrint)
    window.addEventListener('afterprint', this.onAfterPrint)
    this.onCleanup(() => {
      window.removeEventListener('beforeprint', this.onBeforePrint)
      window.removeEventListener('afterprint', this.onAfterPrint)
      this.printBound = false
    })
  }

  /** 打印前临时关闭行/小时虚拟化，打印完整视图；afterprint 恢复窗口渲染 */
  private onBeforePrint = (): void => {
    this.printAll = true
    this.renderCurrentView()
  }

  private onAfterPrint = (): void => {
    this.printAll = false
    this.renderCurrentView()
  }

  protected override render(): void {
    this.shadow.innerHTML = this.template()
    this.bind()
    this.update()
  }

  protected override hydrate(): boolean {
    if (!this.shadow.querySelector('[part="header"]')) return false
    if (!this.shadow.querySelector('[part="grid"]')) return false
    this.bind()
    return true
  }

  /** 冲突校验开关（opt-in 缺省关；显式 "false" 视作关，同 show-now 口径） */
  private conflictCheckOn(): boolean {
    return this.hasAttr('conflict-check') && this.getAttr('conflict-check', '') !== 'false'
  }

  /**
   * 冲突快照重算 + oas-event-conflict 派发（conflict-check opt-in）：
   * - 同一快照不重复派发（签名比较）；数据变化重算后签名变化才发
   * - 派发口径逐 id：本帧有冲突的 id 带 conflicts 列表；上一帧有冲突、本帧已消解的 id 发空数组
   *   （宿主据此逐事件增/清标记）；全部消解时即全部收到空数组
   * - **先提交状态（lastConflictMap/conflictIds）再派发**（同 gantt oas-resource-conflict 先例）：
   *   宿主在事件回调里同步写数据（updateEvent 自动消解用法）触发内层 update 时，内层以本帧
   *   状态为上一帧基线重算，外层剩余派发检测到快照已被内层取代即作废，避免陈旧列表迟到、
   *   旧快照覆盖新状态导致渲染残留与重复派发
   * - 关闭不派发任何事件且重置签名——重新开启时按新快照重发首帧（同 gantt oas-resource-conflict 口径）
   */
  private emitConflicts(): void {
    if (!this.conflictCheckOn()) {
      this.lastConflictMap = null
      this.conflictIds = new Set()
      return
    }
    const next = computeEventConflicts(this._events)
    const nextSig = conflictSignature(next)
    const prevSig = this.lastConflictMap === null ? null : conflictSignature(this.lastConflictMap)
    if (nextSig === prevSig) return
    const ids = new Set<string>([...(this.lastConflictMap?.keys() ?? []), ...next.keys()])
    this.lastConflictMap = next
    this.conflictIds = new Set(next.keys())
    for (const id of ids) {
      // 派发中途快照被内层重算取代（宿主回调内写数据）→ 本帧余下派发作废
      if (this.lastConflictMap !== next) return
      this.emit('event-conflict', { id, conflicts: [...(next.get(id) ?? [])] } satisfies SchedulerEventConflictDetail)
    }
  }

  protected override update(): void {
    this.syncEvents()
    this.syncResources()
    this.winMode = readWindowedMode(
      this.hasAttr('windowed'),
      Number(this.getAttr('total', '')),
      Number(this.getAttr('window-start', '0')),
      this._resources.length,
    )
    if (!this.winMode.windowed) {
      this.lastWindowReq = null
      this.initialWindowAnchored = false
    } else {
      this.windowReason = this.lastWindowReq ? 'data' : 'init'
      const totalRaw = Number(this.getAttr('total', ''))
      const startRaw = Number(this.getAttr('window-start', '0'))
      if (
        (!Number.isFinite(totalRaw) || totalRaw <= 0 || !Number.isFinite(startRaw) || startRaw < 0) &&
        !this.warnedWindowConfig
      ) {
        this.warnedWindowConfig = true
        devWarn('[oas-scheduler] windowed 需要合法 total（正数）与 window-start（非负数），当前配置已回落本地全量模式')
      }
      const overflow = this.winMode.windowStart + this._resources.length - this.winMode.total
      if (overflow > 0 && !this.warnedWindowOverflow) {
        this.warnedWindowOverflow = true
        devWarn(
          `[oas-scheduler] windowed 切片越界 ${overflow} 行（window-start + resources.length > total），越界行已裁剪`,
        )
      }
    }
    this.rebuildResourceIndex()
    this.scheduleReminders()
    // view 属性同步（受控宿主驱动才发 oas-view-change；属性首次吸收不派发）
    const viewAttr = (this.getAttr('view', 'month') as SchedulerView) || 'month'
    if (viewAttr !== this.lastView) {
      const first = this.lastView === ''
      this.lastView = viewAttr
      if (!first && viewAttr !== this.viewMode)
        this.emit('view-change', { view: viewAttr } satisfies SchedulerViewChangeDetail)
      this.viewMode = SCHEDULER_VIEWS.includes(viewAttr) ? viewAttr : 'month'
    }
    // 面板月锚点：page-show-date 变化时重锚定（受控），未变不打断浏览。
    // page-show-date 视为「目标时区的日历日」直接使用（不换算；防偏西时区差一天/整月）
    const rawPage = this.getAttr('page-show-date', '')
    if (rawPage !== this.lastPageAnchor) {
      this.lastPageAnchor = rawPage
      if (rawPage) {
        const p = parseISODate(rawPage)
        // 月视图锚到当月 1 号；周/日视图锚到当天（更贴合「展示包含该日的区间」预期）
        if (p) this.viewDate = this.viewMode === 'month' ? new Date(p.getFullYear(), p.getMonth(), 1) : startOfDay(p)
      }
    }
    // timezone 变化或首次（无受控锚点）：锚到目标时区的今天
    const tz = this.timezoneName()
    if (tz !== this.lastTz || !this.anchorInit) {
      this.lastTz = tz
      this.anchorInit = true
      if (!rawPage) this.viewDate = this.todayTz()
    }

    const todayBtn = this.shadow.querySelector<HTMLElement>('[part="today"]')
    if (todayBtn) todayBtn.textContent = this.t('scheduler.today')
    for (const btn of this.shadow.querySelectorAll<HTMLButtonElement>('[part="views"] button')) {
      const active = btn.dataset.view === this.viewMode
      btn.classList.toggle('on', active)
      btn.setAttribute('aria-pressed', String(active))
      const v = btn.dataset.view as SchedulerView
      btn.textContent = this.t(OASScheduler.VIEW_KEY[v] ?? 'scheduler.viewMonth')
    }
    const prev = this.shadow.querySelector<HTMLElement>('[part="prev"]')
    const next = this.shadow.querySelector<HTMLElement>('[part="next"]')
    if (prev) {
      prev.textContent = '‹'
      prev.setAttribute('aria-label', this.t('scheduler.prev'))
    }
    if (next) {
      next.textContent = '›'
      next.setAttribute('aria-label', this.t('scheduler.next'))
    }
    // 冲突重算 + 事件派发在视图渲染前：renderTimedEvent 渲染时刻块时查 conflictIds 加标记
    this.emitConflicts()
    this.renderCurrentView()
  }

  private navigate(delta: number): void {
    // 逐日/逐周推进用日历运算：毫秒步进在 DST 日会落到前一天 23:00（翻页原地不动）
    if (this.viewMode === 'month') this.viewDate = addMonths(this.viewDate, delta)
    else if (this.viewMode === 'week' || this.viewMode === 'resource-week')
      this.viewDate = addCalendarDays(this.viewDate, delta * 7)
    else if (this.viewMode === 'agenda') this.viewDate = addCalendarDays(this.viewDate, delta * 28)
    else if (this.viewMode === 'resource-timeline')
      this.viewDate = addCalendarDays(this.viewDate, delta * Math.max(this.timelineAxisDays().length, 1))
    else this.viewDate = addCalendarDays(this.viewDate, delta)
    this.renderCurrentView()
  }

  /** 日程（agenda）视图：从锚点起 28 天按日分组的时序清单（重复事件已展开） */
  private renderAgenda(): void {
    const el = this.shadow.querySelector<HTMLElement>('[part="agenda"]')
    if (!el) return
    const start = this.viewDate
    const today = this.todayTz()
    const locale = this.effectiveLocale()
    if (this.titleEl) {
      const end = addCalendarDays(start, 27)
      this.titleEl.textContent = `${this.fmtTz(start, 'yyyy-MM-dd')} ~ ${this.fmtTz(end, 'MM-dd')}`
    }
    el.innerHTML = ''
    let any = false
    for (let i = 0; i < 28; i++) {
      const d = addCalendarDays(start, i)
      const iso = toISODate(d)
      const evs = this.eventsOn(iso)
      if (evs.length === 0) continue
      any = true
      const day = document.createElement('button')
      day.type = 'button'
      day.className = 'ag-day'
      if (isSameDay(d, today)) day.classList.add('today')
      day.textContent = `${this.fmtTz(d, 'MM-dd')} ${weekdayLabels(locale, this.effectiveWeekStart())[(d.getDay() - this.effectiveWeekStart() + 7) % 7] ?? ''}`
      day.addEventListener('click', () => {
        this.emit('day-click', { date: iso } satisfies SchedulerDayClickDetail)
      })
      el.appendChild(day)
      for (const ev of evs) {
        const row = document.createElement('button')
        row.type = 'button'
        row.className = 'ag-row'
        if (ev.color) row.style.setProperty('--chip-color', ev.color)
        const time = ev.start ? `${ev.start}${ev.end ? `–${ev.end}` : ''}` : this.t('scheduler.allDay')
        row.textContent = `${time} ${ev.title}`
        row.addEventListener('click', () => {
          this.emit('event-click', { id: ev.id, event: { ...ev } } satisfies SchedulerEventClickDetail)
        })
        el.appendChild(row)
      }
    }
    if (!any) {
      const empty = document.createElement('div')
      empty.className = 'ag-empty'
      empty.textContent = this.t('scheduler.noEvents')
      el.appendChild(empty)
    }
  }
  private renderWeekdays(): void {
    const el = this.shadow.querySelector<HTMLElement>('[part="weekdays"]')
    if (!el) return
    const labels = weekdayLabels(this.effectiveLocale(), this.effectiveWeekStart())
    el.innerHTML = labels.map((l) => `<span>${l}</span>`).join('')
  }

  private eventsOn(iso: string): Array<SchedulerEvent & { id: string }> {
    return this._events.filter((e) => this.eventOnDate(e, iso))
  }

  /** 事件是否在 iso 出现：repeat 走规则；无 repeat 支持 date..endDate 跨日 */
  private eventOnDate(ev: SchedulerEvent, iso: string): boolean {
    if (ev.repeat) return this.isOccurrence(ev, iso)
    if (ev.endDate) return iso >= ev.date && iso <= ev.endDate
    return ev.date === iso
  }

  /** 跨日事件在 iso 的时段：返回 null = 全天；定时事件按起止日拆成多段（首日到 24:00、末日从 00:00） */
  private eventSegment(ev: SchedulerEvent, iso: string): { start: number; end: number } | null {
    const s = parseTime(ev.start)
    if (s === null) return null
    const rawEnd = parseTime(ev.end) ?? s + 60
    // endDate 与 date 同日（或缺失）按当日时段处理
    if (!ev.endDate || ev.endDate <= ev.date) return { start: s, end: Math.max(rawEnd, s + 15) }
    // 跨日定时事件：首日段到 24:00（end 是末日时刻，不能用于首日；否则 22:00–02:00 会被压成 15 分钟）
    if (iso === ev.date) return { start: s, end: 1440 }
    if (iso === ev.endDate) return { start: 0, end: Math.max(rawEnd, 15) }
    return { start: 0, end: 1440 }
  }

  /** 某日历日作为发生日的序号（1 起）；不是发生日返回 null。
   *  weekly 的 byDay 先去重排序：序号 = 已过整周的槽位数 + 本周槽位 − date 之前的槽位（DTSTART 之前不计，
   *  否则锚点不在本周首槽时 COUNT 会把锚点前的星期也计入，展开次数与 ICS 不一致） */
  private occurrenceOrdinal(ev: SchedulerEvent, d: Date): number | null {
    const rep = ev.repeat
    if (!rep) return null
    const d0 = parseISODate(ev.date)
    if (!d0) return null
    const dayDiff = calDayDiff(d, d0)
    if (dayDiff < 0) return null
    if (rep.byMonth?.length && !rep.byMonth.includes(d.getMonth() + 1)) return null
    const interval = Math.max(rep.interval ?? 1, 1)
    if (rep.freq === 'daily') {
      if (dayDiff % interval !== 0) return null
      return dayDiff / interval + 1
    }
    if (rep.freq === 'weekly') {
      const byDay = weeklyByDay(rep, d0)
      if (!byDay.includes(d.getDay())) return null
      const weekIndex = calDayDiff(weekStartSunday(d), weekStartSunday(d0)) / 7
      if (weekIndex % interval !== 0) return null
      const skipped = byDay.filter((day) => day < d0.getDay()).length
      // 首周 date 之前的槽位不属于发生集（且后续每周同样扣掉这次偏移，槽位总数才与 COUNT 一致）
      return (weekIndex / interval) * byDay.length + byDay.indexOf(d.getDay()) + 1 - skipped
    }
    const monthDiff = d.getFullYear() * 12 + d.getMonth() - (d0.getFullYear() * 12 + d0.getMonth())
    let dayOk = rep.byMonthDay?.length ? rep.byMonthDay.includes(d.getDate()) : d.getDate() === d0.getDate()
    if (dayOk && rep.bySetPos && rep.byMonthDay?.length) {
      const candidates = rep.byMonthDay
        .map((day) => new Date(d.getFullYear(), d.getMonth(), day))
        .filter((candidate) => candidate.getMonth() === d.getMonth())
        .sort((a, b) => a.getDate() - b.getDate())
      const index = rep.bySetPos > 0 ? rep.bySetPos - 1 : candidates.length + rep.bySetPos
      dayOk = candidates[index]?.getDate() === d.getDate()
    }
    if (!dayOk || monthDiff % interval !== 0) return null
    return monthDiff / interval + 1
  }

  /** iso 是否该重复事件的某个发生日（RRULE 子集：daily/weekly 按间隔、monthly 按同日；
   *  weekly 可带 byDay，count 限制发生次数） */
  private isOccurrence(ev: SchedulerEvent, iso: string): boolean {
    const rep = ev.repeat
    if (!rep) return false
    const d = parseISODate(iso)
    if (!d) return false
    const until = rep.until ? parseISODate(rep.until) : null
    if (until && calDayDiff(d, until) > 0) return false
    if (rep.exDates?.includes(iso)) return false
    const ordinal = this.occurrenceOrdinal(ev, d)
    if (ordinal === null) return false
    return rep.count === undefined || ordinal <= rep.count
  }

  /** 提醒调度：每个带 remind 的事件在「下一发生日的 start - remind 分钟」到点派发 oas-remind。
   *  setTimeout delay 超 2^31-1（≈24.85 天）会被浏览器钳为 0 立即误触发——分段重排直到真正到点 */
  private remindTimers = new Map<string, number>()

  private scheduleReminders(): void {
    for (const t of this.remindTimers.values()) clearTimeout(t)
    this.remindTimers.clear()
    const MAX_DELAY = 2_147_483_647
    for (const ev of this._events) {
      if (ev.remind === undefined || ev.remind < 0) continue
      const at = this.remindAt(ev)
      if (at === null) continue
      const id = ev.id
      const arm = (): void => {
        const remaining = at - Date.now()
        if (remaining <= 0) return
        this.remindTimers.set(
          id,
          window.setTimeout(
            () => {
              if (Date.now() < at) {
                arm()
                return
              }
              this.remindTimers.delete(id)
              this.emit('remind', { id, event: { ...ev } } satisfies SchedulerRemindDetail)
            },
            Math.min(remaining, MAX_DELAY),
          ),
        )
      }
      arm()
    }
  }

  /** 发生日 d 的提醒时刻：发生日本地零点 + start − remind（日历合成，跨 DST 不漂 1 小时） */
  private remindTimeOn(d: Date, start: number, remind: number): number {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, start - remind).getTime()
  }

  /** 下一发生日的提醒时刻（repeat 事件取今天起最近的发生日；无 repeat 用 date 本身；过期返回 null） */
  private remindAt(ev: SchedulerEvent): number | null {
    const start = parseTime(ev.start) ?? 0
    const remind = ev.remind!
    if (!ev.repeat) {
      const d = parseISODate(ev.date)
      if (!d) return null
      const at = this.remindTimeOn(d, start, remind)
      return at > Date.now() ? at : null
    }
    let d = this.nextOccurrence(ev)
    if (!d) return null
    let at = this.remindTimeOn(d, start, remind)
    if (at <= Date.now()) {
      // 今日发生日的提醒时刻已过（页面在提醒点后挂载）→ 取下一个发生日
      d = this.nextOccurrence(ev, addCalendarDays(d, 1))
      if (!d) return null
      at = this.remindTimeOn(d, start, remind)
    }
    return at > Date.now() ? at : null
  }

  /** repeat 事件从 from（默认今天）起的下一个发生日：遵守 byDay/interval/until/count 并跳过 EXDATE */
  private nextOccurrence(ev: SchedulerEvent, from?: Date): Date | null {
    const rep = ev.repeat
    if (!rep) return null
    const d0 = parseISODate(ev.date)
    if (!d0) return null
    const interval = Math.max(rep.interval ?? 1, 1)
    const base = startOfDay(from ?? new Date())
    const startDay = calDayDiff(base, d0) > 0 ? base : d0
    const until = rep.until ? parseISODate(rep.until) : null
    const hit = (d: Date): boolean => {
      if (until && calDayDiff(d, until) > 0) return false
      if (rep.exDates?.includes(toISODate(d))) return false
      const ordinal = this.occurrenceOrdinal(ev, d)
      return ordinal !== null && (rep.count === undefined || ordinal <= rep.count)
    }
    if (rep.freq === 'daily') {
      const offset = Math.max(0, Math.ceil(calDayDiff(startDay, d0) / interval) * interval)
      for (let step = offset, guard = 0; guard < 400; step += interval, guard++) {
        const d = addCalendarDays(d0, step)
        if (until && calDayDiff(d, until) > 0) return null
        if (hit(d)) return d
      }
      return null
    }
    if (rep.freq === 'weekly') {
      // 按「周 × byDay 槽位」推进：byDay 多日提醒不会漏掉本周后半个槽位
      const byDay = weeklyByDay(rep, d0)
      const ws0 = weekStartSunday(d0)
      const weekGap = Math.floor(calDayDiff(weekStartSunday(startDay), ws0) / 7)
      let weekIndex = Math.max(0, Math.ceil(weekGap / interval) * interval)
      for (let guard = 0; guard < 520; weekIndex += interval, guard++) {
        for (const day of byDay) {
          const d = addCalendarDays(ws0, weekIndex * 7 + day)
          if (calDayDiff(d, startDay) < 0) continue
          if (until && calDayDiff(d, until) > 0) return null
          if (hit(d)) return d
        }
      }
      return null
    }
    // monthly：按锚定日（或 byMonthDay 候选日）逐月推进，跳过无该日的短月
    const firstMonth = d0.getFullYear() * 12 + d0.getMonth()
    const baseMonth = startDay.getFullYear() * 12 + startDay.getMonth()
    const gap = Math.max(0, baseMonth - firstMonth)
    let monthIndex = firstMonth + Math.ceil(gap / interval) * interval
    for (let guard = 0; guard < 240; monthIndex += interval, guard++) {
      const first = new Date(Math.floor(monthIndex / 12), monthIndex % 12, 1)
      const anchorDays = rep.byMonthDay?.length ? [...rep.byMonthDay].sort((a, b) => a - b) : [d0.getDate()]
      let candidates = anchorDays
        .filter((day) => day <= daysInMonth(first))
        .map((day) => new Date(first.getFullYear(), first.getMonth(), day))
      if (rep.bySetPos && candidates.length) {
        const index = rep.bySetPos > 0 ? rep.bySetPos - 1 : candidates.length + rep.bySetPos
        candidates = candidates[index] ? [candidates[index]!] : []
      }
      for (const d of candidates) {
        if (calDayDiff(d, startDay) < 0) continue
        if (until && calDayDiff(d, until) > 0) return null
        if (hit(d)) return d
      }
    }
    return null
  }

  override disconnectedCallback(): void {
    for (const t of this.remindTimers.values()) clearTimeout(t)
    this.remindTimers.clear()
    this.stopNowTimer()
    super.disconnectedCallback()
  }

  /** 断开重连：scroll 监听已被 onCleanup 移除，重绑恢复滚动窗口刷新（幂等，bindScrollWindows 自守卫） */
  protected override onReconnect(): void {
    this.bindScrollWindows()
    this.bindPrintListeners()
  }

  private renderMonth(): void {
    const grid = this.gridEl
    if (!grid) return
    const locale = this.effectiveLocale()
    const weekStart = this.effectiveWeekStart()
    const today = this.todayTz()
    const anchor = this.viewDate
    if (this.titleEl) {
      this.titleEl.textContent = this.fmtTz(anchor, 'yyyy-MM')
    }
    grid.innerHTML = ''
    const cells = buildMonthCells(anchor, locale, weekStart)
    for (const cell of cells) {
      const dayEl = document.createElement('div')
      dayEl.className = 'day'
      dayEl.dataset.date = toISODate(cell.date)
      if (!isSameMonthSafe(cell.date, anchor)) dayEl.classList.add('outside')
      if (isSameDay(cell.date, today)) dayEl.classList.add('today')

      const iso = dayEl.dataset.date!
      // 日格本体为普通容器（防按钮嵌套）；日期数字是独立按钮，与事件芯片为兄弟而非嵌套
      const num = document.createElement('button')
      num.type = 'button'
      num.className = 'num'
      num.textContent = String(cell.date.getDate())
      num.setAttribute('aria-label', iso)
      num.addEventListener('click', () => {
        this.emit('day-click', { date: iso } satisfies SchedulerDayClickDetail)
      })
      dayEl.appendChild(num)

      const evs = this.eventsOn(iso)
      if (evs.length > 0) {
        const chips = document.createElement('span')
        chips.className = 'chips'
        for (const ev of evs.slice(0, 2)) chips.appendChild(this.renderChip(ev))
        if (evs.length > 2) {
          const more = document.createElement('button')
          more.type = 'button'
          more.className = 'more'

          more.textContent = this.t('scheduler.more', { count: evs.length - 2 })
          more.addEventListener('click', (e) => {
            e.stopPropagation()
            this.emit('day-click', { date: iso } satisfies SchedulerDayClickDetail)
          })
          chips.appendChild(more)
        }
        dayEl.appendChild(chips)
      }

      dayEl.addEventListener('click', (e) => {
        if (e.target === dayEl) this.emit('day-click', { date: iso } satisfies SchedulerDayClickDetail)
      })
      grid.appendChild(dayEl)
    }
  }

  private renderChip(ev: SchedulerEvent & { id: string }): HTMLButtonElement {
    const chip = document.createElement('button')
    chip.type = 'button'
    chip.className = ev.endDate ? 'chip spanning' : 'chip'
    chip.dataset.id = ev.id
    chip.textContent = ev.title
    if (ev.color) chip.style.setProperty('--chip-color', ev.color)
    chip.addEventListener('click', (e) => {
      e.stopPropagation()
      this.emit('event-click', { id: ev.id, event: { ...ev } } satisfies SchedulerEventClickDetail)
    })
    return chip
  }

  /** 当前周（按 first-day-of-week 对齐）的起始日 */
  private weekStartOf(d: Date): Date {
    const ws = this.effectiveWeekStart()
    const diff = (d.getDay() - ws + 7) % 7
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() - diff)
  }

  /** 重建前的焦点标识：shadow.activeElement 的 data-id（事件条/芯片统一携带）；非事件元素返回 null。
   *  窗口重建整体换 DOM，没有键控复用，按 id 回焦保持焦点连续性（同 kanban focusId 先例） */
  private focusedId(): string | null {
    const active = this.shadow.activeElement as HTMLElement | null
    return active?.getAttribute('data-id') ?? null
  }

  /** 重建后按 id 回焦；preventScroll 防回焦二次滚动干扰当前滚动位置 */
  private restoreFocus(id: string | null): void {
    if (!id) return
    for (const el of this.shadow.querySelectorAll<HTMLElement>('[data-id]')) {
      if (el.getAttribute('data-id') === id) {
        el.focus({ preventScroll: true })
        return
      }
    }
  }

  /** 周/日时间轴视图：左侧时刻表 + 每列一天，事件按 start/end 绝对定位；无 start 归全天行。
   *  时间轴（纵向小时轴）窗口化：刻度与事件块只渲染可视小时 ±buffer，gutter/track 总高守恒 */
  private renderTimeView(): void {
    const tv = this.shadow.querySelector<HTMLElement>('[part="timeview"]')
    if (!tv) return
    // 焦点保持：重建前记录焦点事件条 id，重建尾按 id 回焦（防窗口平移重建丢焦点）
    const focusId = this.focusedId()
    const hourH = HOUR_H
    const startH = this.startHourValue()
    const endH = this.endHourValue()
    const hours = endH - startH
    // 时间轴窗口：可视小时 ±buffer；视口不可测（happy-dom/SSR）回落全量
    const win = this.hourWindow()
    this.lastHourWin = win
    const locale = this.effectiveLocale()
    const today = this.todayTz()
    const days: Date[] = []
    if (this.viewMode === 'week') {
      const ws = this.weekStartOf(this.viewDate)
      for (let i = 0; i < 7; i++) days.push(new Date(ws.getFullYear(), ws.getMonth(), ws.getDate() + i))
    } else {
      days.push(this.viewDate)
    }
    if (this.titleEl) {
      if (this.viewMode === 'week') {
        const end = days[6]!
        this.titleEl.textContent = `${this.fmtTz(days[0]!, 'yyyy-MM-dd')} ~ ${this.fmtTz(end, 'MM-dd')}`
      } else {
        this.titleEl.textContent = this.fmtTz(days[0]!, 'yyyy-MM-dd')
      }
    }
    tv.innerHTML = ''
    tv.style.setProperty('--hour-h', `${hourH}px`)

    // band 行（列头 + 全天行）与 gutter 对齐：头部信息整体上移到独立带，gutter 与 track 从同一水平线起排，
    // 避免 col-head/allday 把 track 下推导致时刻刻度错位
    const spacer = document.createElement('div')
    spacer.className = 'band-spacer'
    tv.appendChild(spacer)

    const band = document.createElement('div')
    band.className = 'band'
    tv.appendChild(band)

    const gutter = document.createElement('div')
    gutter.className = 'gutter'
    // 容器总高守恒：gutter 高度保持 全部小时 × 行高（滚动范围不随窗口缩水）
    gutter.style.height = `${hours * hourH}px`
    for (let i = win.start; i < win.end; i++) {
      const span = document.createElement('span')
      span.textContent = `${String(startH + i).padStart(2, '0')}:00`
      span.style.top = `${i * hourH}px`
      const secondary = this.secondaryTimeLabel(
        new Date(days[0]!.getFullYear(), days[0]!.getMonth(), days[0]!.getDate(), startH + i),
      )
      if (secondary) {
        const small = document.createElement('small')
        small.className = 'tz-secondary'
        small.textContent = secondary
        span.appendChild(small)
      }
      gutter.appendChild(span)
    }
    tv.appendChild(gutter)

    const cols = document.createElement('div')
    cols.className = 'cols'
    for (const d of days) {
      const iso = toISODate(d)
      const bandCol = document.createElement('div')
      bandCol.className = 'band-col'
      bandCol.dataset.date = iso
      if (isSameDay(d, today)) bandCol.classList.add('today')
      const head = document.createElement('div')
      head.className = 'col-head'
      head.textContent = this.fmtTz(d, 'MM-dd')
      bandCol.appendChild(head)

      const allDay = document.createElement('div')
      allDay.className = 'allday'
      const timed: Array<{ ev: SchedulerEvent & { id: string }; s: number; e: number }> = []
      for (const ev of this.eventsOn(iso)) {
        const seg = this.eventSegment(ev, iso)
        if (!seg) {
          // 跨日全天事件改由 band 上的连续长条统一渲染（不再逐日重复芯片）
          if (!ev.endDate) allDay.appendChild(this.renderChip(ev))
        } else if (!(ev.start && ev.endDate && ev.endDate > ev.date)) {
          // 跨日定时事件改由 band 连续条统一渲染，避免首日/末日重复块
          timed.push({ ev, s: seg.start, e: seg.end })
        }
      }
      bandCol.appendChild(allDay)
      band.appendChild(bandCol)

      const col = document.createElement('div')
      col.className = 'col'
      col.dataset.date = iso
      if (isSameDay(d, today)) col.classList.add('today')

      const track = document.createElement('div')
      track.className = 'track'
      track.style.position = 'relative'
      track.style.height = `${(endH - startH) * hourH}px`
      // 事件块按小时窗口 y 相交裁剪：与窗口无交集的跳过；跨窗长事件几何不变（track 仍全高）
      const winStartMin = (startH + win.start) * 60
      const winEndMin = (startH + win.end) * 60
      // 车道分配只统计与整个日视图时段（start-hour..end-hour）相交的事件：
      // 完全落在时段外的事件不渲染，也不能占车道（否则可见事件会被挤成半宽、旁边留空道）。
      // 用日范围而非滚动窗口，保证滚动时车道数稳定。窗口内渲染仍在下方单独裁剪。
      const laneMap = layoutTimedLanes(timed.filter(({ s, e }) => e > startH * 60 && s < endH * 60))
      for (const { ev, s, e } of timed) {
        if (e <= winStartMin || s >= winEndMin) continue
        track.appendChild(this.renderTimedEvent(ev, s, e, startH, endH, hourH, laneMap.get(ev.id)))
      }
      if (isSameDay(d, today) && this.getAttr('show-now', 'true') !== 'false') {
        const now = this.nowMinutes()
        if (now !== null && now >= startH * 60 && now <= endH * 60) {
          const line = document.createElement('div')
          line.className = 'nowline'
          line.style.top = `${((now - startH * 60) / 60) * hourH}px`
          track.appendChild(line)
        }
      }
      track.addEventListener('dragover', (e) => {
        if (!this.dragCtx) return
        e.preventDefault()
        this.setDropCol(col)
      })
      track.addEventListener('dragleave', () => {
        if (this.dropCol === col) this.setDropCol(null)
      })
      track.addEventListener('drop', (e) => {
        e.preventDefault()
        this.onTrackDrop(col, iso, e as DragEvent)
      })
      track.addEventListener('pointerdown', (e) => this.onTrackPointerDown(track, iso, e as PointerEvent))
      track.addEventListener('pointermove', (e) => this.onTrackPointerMove(track, iso, e))
      track.addEventListener('pointerup', () => this.onTrackPointerUp())
      track.addEventListener('pointercancel', () => {
        const previewing = this.dragCtx?.mode === 'resize' || this.dragCtx?.mode === 'resize-start'
        this.dragCtx = null
        this.createCtx = null
        document.removeEventListener('keydown', this.onCreateEsc)
        this.clearCreatePreview()
        this.setDropCol(null)
        // 取消缩放时恢复指针移动阶段改过的 top/height 预览
        if (previewing) this.update()
      })
      col.appendChild(track)
      cols.appendChild(col)
    }
    // 跨日全天事件：在 band 上画一条连续长条（替代逐日芯片）
    const spanLayer = document.createElement('div')
    spanLayer.className = 'band-span-layer'
    const firstIso = toISODate(days[0]!)
    const lastIso = toISODate(days[days.length - 1]!)
    // 跨日条按占用列区间贪心分配行，重叠的条上下分层，避免末日手柄被上层条盖住
    const spanRows: number[] = []
    for (const ev of this._events) {
      if (!ev.endDate || ev.repeat) continue
      const start = ev.date < firstIso ? firstIso : ev.date
      const end = ev.endDate > lastIso ? lastIso : ev.endDate
      if (start > lastIso || end < firstIso) continue
      const startIdx = days.findIndex((d) => toISODate(d) >= start)
      let endIdx = days.findIndex((d) => toISODate(d) > end)
      if (endIdx < 0) endIdx = days.length
      if (startIdx < 0 || endIdx <= startIdx) continue
      const row = spanRows.findIndex((end) => end <= startIdx)
      if (row < 0) spanRows.push(endIdx)
      else spanRows[row] = endIdx
      const lane = row < 0 ? spanRows.length - 1 : row
      const bar = document.createElement('button')
      bar.type = 'button'
      bar.className = ev.start ? 'band-span timed-span' : 'band-span'
      bar.dataset.id = ev.id
      if (ev.start) bar.dataset.timed = ''
      const timeText = ev.start ? `${ev.start}${ev.end ? `–${ev.end}` : ''}` : ''
      bar.textContent = timeText ? `${timeText} ${ev.title}` : ev.title
      if (ev.color) bar.style.setProperty('--chip-color', ev.color)
      bar.style.insetInlineStart = `${(startIdx / days.length) * 100}%`
      bar.style.width = `${((endIdx - startIdx) / days.length) * 100}%`
      bar.style.top = `${lane * 22}px`
      this.attachSpanBarInteractions(bar, ev, () => band.clientWidth / days.length)
      spanLayer.appendChild(bar)
    }
    if (spanLayer.childElementCount > 0) {
      const bandTop = band.getBoundingClientRect().top
      const heads = [...band.querySelectorAll<HTMLElement>('.band-col .col-head')]
      const allDays = [...band.querySelectorAll<HTMLElement>('.band-col .allday')]
      const hasChips = allDays.some((el) => el.childElementCount > 0)
      const anchor = hasChips ? allDays : heads
      const contentTop =
        anchor.length > 0 ? Math.max(...anchor.map((el) => el.getBoundingClientRect().bottom)) - bandTop + 2 : 26
      spanLayer.style.top = `${Math.max(26, Math.round(contentTop))}px`
      spanLayer.style.height = `${spanRows.length * 22}px`
      band.style.minHeight = `${Math.max(26, Math.round(contentTop)) + spanRows.length * 22 + 2}px`
      band.appendChild(spanLayer)
    }
    tv.appendChild(cols)
    this.restoreFocus(focusId)
  }

  /** 跨日连续条整体平移（指针拖拽/键盘共用；按整天吸附） */
  private shiftSpanByDays(ev: SchedulerEvent & { id: string }, delta: number): void {
    if (delta === 0) return
    const current = this._events.find((item) => item.id === ev.id) ?? ev
    if (!current.endDate) return
    const shift = (iso: string): string => {
      const d = parseISODate(iso)!
      return toISODate(new Date(d.getFullYear(), d.getMonth(), d.getDate() + delta))
    }
    const nextDate = shift(current.date)
    // 键盘可连续平移：移出当前周/日/时间轴时视图跟随，避免条卸载后焦点丢失
    const next = parseISODate(nextDate)!
    if (this.viewMode === 'week') {
      const weekStart = this.weekStartOf(this.viewDate)
      const weekEnd = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + 6)
      if (next < weekStart || next > weekEnd) this.viewDate = startOfDay(next)
    } else if (this.viewMode === 'day') {
      if (nextDate !== toISODate(this.viewDate)) this.viewDate = startOfDay(next)
    } else if (this.viewMode === 'resource-timeline') {
      const days = this.timelineAxisDays()
      const first = days[0]
      const last = days[days.length - 1]
      if (first && last && (next < first || next > last)) this.viewDate = startOfDay(next)
    }
    this.updateEvent(current.id, { date: nextDate, endDate: shift(current.endDate) })
  }

  /** 跨日条终点缩放：只改 endDate，保持 date/start/end；定时跨日至少保留 2 天 */
  private resizeSpanEndByDays(ev: SchedulerEvent & { id: string }, delta: number): void {
    if (delta === 0) return
    const current = this._events.find((item) => item.id === ev.id) ?? ev
    if (!current.endDate) return
    const start = parseISODate(current.date)
    const end = parseISODate(current.endDate)
    if (!start || !end) return
    const next = new Date(end.getFullYear(), end.getMonth(), end.getDate() + delta)
    const timedSpan = Boolean(current.start)
    const minEnd = new Date(start.getFullYear(), start.getMonth(), start.getDate() + (timedSpan ? 1 : 0))
    if (next < minEnd) return
    const nextEnd = toISODate(next)
    this.followSpanEnd(nextEnd)
    // 全天条缩到单日时清空 endDate，回到常规全天芯片；定时条最少保留次日端点
    this.updateEvent(current.id, { endDate: !timedSpan && nextEnd === current.date ? undefined : nextEnd })
  }

  /** 终点缩到可视范围之前时跟随视图，避免条卸载后键盘焦点丢到 body */
  private followSpanEnd(iso: string): void {
    const d = parseISODate(iso)
    if (!d) return
    if (this.viewMode === 'week') {
      const weekStart = this.weekStartOf(this.viewDate)
      if (d < weekStart) this.viewDate = startOfDay(d)
    } else if (this.viewMode === 'day' && iso < toISODate(this.viewDate)) {
      this.viewDate = startOfDay(d)
    } else if (this.viewMode === 'resource-timeline') {
      const days = this.timelineAxisDays()
      if (days.length > 0 && d < days[0]!) this.viewDate = startOfDay(d)
    }
  }

  /**
   * 跨日连续条共用交互（week 视图 band-span 与 resource-timeline 横条同一套）：
   * 点击派发 event-click；键盘 ←/→ 整天平移、Alt+←/→ 缩放终点（RTL 按视觉方向镜像）；
   * 末端手柄指针拖拽只改 endDate；条整体指针拖拽按列宽吸附平移。colW() 在事件期读取
   * 当前视图列宽（px），两个视图各自的列宽来源不同。
   */
  private attachSpanBarInteractions(bar: HTMLElement, ev: SchedulerEvent & { id: string }, colW: () => number): void {
    bar.addEventListener('click', (e) => {
      e.stopPropagation()
      this.emit('event-click', { id: ev.id, event: { ...ev } } satisfies SchedulerEventClickDetail)
    })
    bar.setAttribute('aria-keyshortcuts', 'ArrowLeft ArrowRight Alt+ArrowLeft Alt+ArrowRight')
    bar.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
      e.preventDefault()
      e.stopPropagation()
      const dir = isRtl(this) ? -1 : 1
      const step = e.key === 'ArrowRight' ? dir : -dir
      if (e.altKey) this.resizeSpanEndByDays(ev, step)
      else this.shiftSpanByDays(ev, step)
    })
    // 终点拖拽手柄：只改 endDate，不移动 date；Alt+方向键提供等价键盘路径
    const endHandle = document.createElement('span')
    endHandle.className = 'span-resize'
    endHandle.setAttribute('aria-hidden', 'true')
    endHandle.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return
      e.stopPropagation()
      e.preventDefault()
      const startX = e.clientX
      const w = colW()
      if (!(w > 0)) return
      const baseWidth = bar.getBoundingClientRect().width
      let delta = 0
      endHandle.setPointerCapture(e.pointerId)
      bar.classList.add('dragging')
      const move = (me: PointerEvent): void => {
        if (me.pointerId !== e.pointerId) return
        delta = Math.round((me.clientX - startX) / w) * (isRtl(this) ? -1 : 1)
        bar.style.width = `${Math.max(w, baseWidth + delta * w)}px`
      }
      const cleanup = (): void => {
        endHandle.removeEventListener('pointermove', move)
        endHandle.removeEventListener('pointerup', finish)
        endHandle.removeEventListener('pointercancel', cancel)
        bar.classList.remove('dragging')
        bar.style.width = ''
      }
      const finish = (): void => {
        cleanup()
        if (delta !== 0) this.resizeSpanEndByDays(ev, delta)
      }
      const cancel = (): void => cleanup()
      endHandle.addEventListener('pointermove', move)
      endHandle.addEventListener('pointerup', finish)
      endHandle.addEventListener('pointercancel', cancel)
    })
    bar.appendChild(endHandle)
    // 跨日连续条拖拽整体平移（按列宽吸附到天）
    let dragX: number | null = null
    let lastDelta = 0
    bar.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return
      dragX = e.clientX
      lastDelta = 0
      bar.setPointerCapture(e.pointerId)
      bar.classList.add('dragging')
    })
    bar.addEventListener('pointermove', (e) => {
      if (dragX === null) return
      const w = colW()
      if (!(w > 0)) return
      lastDelta = Math.round((e.clientX - dragX) / w) * (isRtl(this) ? -1 : 1)
      bar.style.transform = `translateX(${lastDelta * w}px)`
    })
    const finish = (): void => {
      if (dragX === null) return
      dragX = null
      bar.classList.remove('dragging')
      bar.style.transform = ''
      if (lastDelta !== 0) {
        this.shiftSpanByDays(ev, lastDelta)
      }
    }
    bar.addEventListener('pointerup', finish)
    bar.addEventListener('pointercancel', () => {
      dragX = null
      bar.classList.remove('dragging')
      bar.style.transform = ''
    })
  }

  private setDropCol(col: HTMLElement | null): void {
    this.dropCol?.classList.remove('drop')
    this.dropCol = col
    col?.classList.add('drop')
  }

  /** 时刻块整天平移（键盘 ←/→，RTL 镜像；与跨日条 shiftSpanByDays 同语义）：改 date（带 endDate
   *  的单日定时块两者一起平移），移出当前周/日时视图跟随，避免块卸载后焦点丢失 */
  private shiftTimedByDays(ev: SchedulerEvent & { id: string }, delta: number): void {
    if (delta === 0) return
    const current = this._events.find((item) => item.id === ev.id) ?? ev
    const shift = (iso: string): string => {
      const d = parseISODate(iso)!
      return toISODate(new Date(d.getFullYear(), d.getMonth(), d.getDate() + delta))
    }
    const nextDate = shift(current.date)
    const next = parseISODate(nextDate)!
    if (this.viewMode === 'week') {
      const weekStart = this.weekStartOf(this.viewDate)
      const weekEnd = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + 6)
      if (next < weekStart || next > weekEnd) this.viewDate = startOfDay(next)
    } else if (this.viewMode === 'day') {
      if (nextDate !== toISODate(this.viewDate)) this.viewDate = startOfDay(next)
    }
    this.updateEvent(
      current.id,
      current.endDate ? { date: nextDate, endDate: shift(current.endDate) } : { date: nextDate },
    )
  }

  /** 时刻块终点缩放（键盘 Alt+←/→）：±15 分钟步进、吸附口径与缩放手柄一致（15 分钟栅格 round），
   *  不越过 start（≥ start+15 分钟）、24:00 钳制；零位移不回写（不产生空撤销快照/事件） */
  private resizeTimedEndBy(ev: SchedulerEvent & { id: string }, step: number): void {
    if (step === 0) return
    const current = this._events.find((item) => item.id === ev.id) ?? ev
    const s = parseTime(current.start)
    if (s === null) return
    const e = parseTime(current.end) ?? s + 60
    const minEnd = Math.min(24 * 60, Math.ceil((s + 15) / 15) * 15)
    const next = Math.max(minEnd, Math.min(Math.round(e / 15) * 15 + step * 15, 24 * 60))
    if (next === e) return
    this.updateEvent(current.id, {
      end: `${String(Math.floor(next / 60)).padStart(2, '0')}:${String(next % 60).padStart(2, '0')}`,
    })
  }

  private renderTimedEvent(
    ev: SchedulerEvent & { id: string },
    s: number,
    e: number,
    startH: number,
    endH: number,
    hourH: number,
    lane?: { lane: number; lanes: number },
  ): HTMLButtonElement {
    const el = document.createElement('button')
    el.type = 'button'
    el.className = 'event'
    el.dataset.id = ev.id
    el.draggable = true
    el.textContent = ev.title
    if (ev.color) el.style.setProperty('--chip-color', ev.color)
    // 冲突标记（conflict-check 重算的 conflictIds）：虚线 danger 描边 + 原生 tooltip 可读名
    if (this.conflictIds.has(ev.id)) {
      el.classList.add('conflict')
      el.title = this.t('scheduler.conflict')
    }
    // 键盘可达：←/→ 整天改 date（RTL 镜像，语义同跨日条）；Alt+←/→ 缩放 end（±15 分钟）
    el.setAttribute('aria-keyshortcuts', 'ArrowLeft ArrowRight Alt+ArrowLeft Alt+ArrowRight')
    el.addEventListener('keydown', (evt) => {
      if (evt.key !== 'ArrowLeft' && evt.key !== 'ArrowRight') return
      evt.preventDefault()
      evt.stopPropagation()
      const dir = isRtl(this) ? -1 : 1
      const step = evt.key === 'ArrowRight' ? dir : -dir
      if (evt.altKey) this.resizeTimedEndBy(ev, step)
      else this.shiftTimedByDays(ev, step)
    })
    // 几何按日视图时段 [start-hour, end-hour] 夹取：早到/晚走的事件不能越出 track 盖住表头或下方
    const dayStart = startH * 60
    const dayEnd = endH * 60
    const totalH = (endH - startH) * hourH
    const vs = Math.min(Math.max(s, dayStart), dayEnd)
    const ve = Math.min(Math.max(e, vs), dayEnd)
    const top = ((vs - dayStart) / 60) * hourH
    const rawH = ((ve - vs) / 60) * hourH
    // 保留 16px 可读下限，但不能超过轨道剩余高度（贴底事件不再向下溢出）
    const height = Math.min(Math.max(rawH, 16), Math.max(totalH - top, 0))
    el.style.top = `${top}px`
    el.style.height = `${height}px`
    if (lane && lane.lanes > 1) {
      // 重叠事件按车道并排（逻辑属性，RTL 下从右往左排）；保留 4px 列内边距 + 2px 车道间隙
      const gap = 2
      const avail = `(100% - 8px - ${(lane.lanes - 1) * gap}px)`
      el.style.boxSizing = 'border-box'
      el.style.insetInlineStart = `calc(4px + ${lane.lane} * (${avail} / ${lane.lanes} + ${gap}px))`
      el.style.insetInlineEnd = 'auto'
      el.style.width = `calc(${avail} / ${lane.lanes})`
    }
    el.addEventListener('click', (evt) => {
      evt.stopPropagation()
      this.emit('event-click', { id: ev.id, event: { ...ev } } satisfies SchedulerEventClickDetail)
    })
    el.addEventListener('dragstart', (evt) => {
      this.dragCtx = { id: ev.id, mode: 'move', originStart: s, originEnd: e }
      evt.dataTransfer?.setData('text/plain', ev.id)
      if (evt.dataTransfer) evt.dataTransfer.effectAllowed = 'move'
    })
    el.addEventListener('dragend', () => {
      this.dragCtx = null
      this.setDropCol(null)
    })
    // 顶缘缩放手柄：pointer 拖拽改 start；底缘改 end
    const startGrip = document.createElement('span')
    startGrip.className = 'resize-start'
    startGrip.addEventListener('pointerdown', (evt) => {
      evt.stopPropagation()
      evt.preventDefault()
      this.dragCtx = { id: ev.id, mode: 'resize-start', originStart: s, originEnd: e }
      ;(evt.currentTarget as HTMLElement).setPointerCapture(evt.pointerId)
    })
    const grip = document.createElement('span')
    grip.className = 'resize'
    grip.addEventListener('pointerdown', (evt) => {
      evt.stopPropagation()
      evt.preventDefault()
      this.dragCtx = { id: ev.id, mode: 'resize', originStart: s, originEnd: e }
      ;(evt.currentTarget as HTMLElement).setPointerCapture(evt.pointerId)
      // 记在 track 的 pointermove/up 上结算（手柄本身即目标，捕获后事件流同样落在其祖先 track）
    })
    // 矮块（15–25 分钟或贴底裁剪）不叠顶缘手柄，给中部保留可拖拽/点击区域
    if (height >= 24) el.appendChild(startGrip)
    el.appendChild(grip)
    return el
  }

  /** 拖拽移动落定：按落点列与纵向位置改 date + start（保持时长——先按时长约束落点，避免 23:30 截断） */
  private onTrackDrop(col: HTMLElement, iso: string, e: DragEvent): void {
    const ctx = this.dragCtx
    this.dragCtx = null
    this.setDropCol(null)
    if (!ctx || ctx.mode !== 'move') return
    const ev = this._events.find((x) => x.id === ctx.id)
    if (!ev) return
    const hourH = 48
    const track = col.querySelector<HTMLElement>('.track')
    const rect = track?.getBoundingClientRect()
    const startH = this.startHourValue()
    const duration = ctx.originEnd - ctx.originStart
    let minutes = startH * 60 + (rect ? ((e.clientY - rect.top) / hourH) * 60 : 0)
    minutes = Math.round(minutes / 30) * 30
    // 先按时长约束落点：start+duration 不得超过 24:00（保时长优先于落点精度）
    minutes = Math.max(0, Math.min(minutes, 24 * 60 - duration))
    const endMin = minutes + duration
    const start = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
    const end = `${String(Math.floor(endMin / 60)).padStart(2, '0')}:${String(endMin % 60).padStart(2, '0')}`
    this.updateEvent(ctx.id, { date: iso, start, end })
  }

  /** 缩放进行：只更新被拖块的视觉高度（不重建 DOM），把新 end 记在 dragCtx，pointerup 才一次性回写+派发 */
  private onTrackPointerMove(track: HTMLElement, _iso: string, e: PointerEvent): void {
    if (this.createCtx) {
      const cur = this.createCtx.mode === 'v' ? this.minuteFromY(track, e.clientY) : this.minuteFromX(track, e.clientX)
      this.renderCreatePreview(cur)
      return
    }
    const ctx = this.dragCtx
    if (!ctx || (ctx.mode !== 'resize' && ctx.mode !== 'resize-start')) return
    const hourH = 48
    const rect = track.getBoundingClientRect()
    const startH = this.startHourValue()
    const block = track.querySelector<HTMLElement>(`.event[data-id="${ctx.id}"]`)
    if (ctx.mode === 'resize-start') {
      let start = startH * 60 + ((e.clientY - rect.top) / hourH) * 60
      start = Math.round(start / 15) * 15
      const maxStart = Math.floor((ctx.originEnd - 15) / 15) * 15
      start = Math.max(startH * 60, Math.min(start, maxStart))
      ctx.newStart = `${String(Math.floor(start / 60)).padStart(2, '0')}:${String(start % 60).padStart(2, '0')}`
      if (block) {
        block.style.top = `${((start - startH * 60) / 60) * hourH}px`
        block.style.height = `${Math.max(((ctx.originEnd - start) / 60) * hourH, 16)}px`
      }
      return
    }
    let end = startH * 60 + ((e.clientY - rect.top) / hourH) * 60
    end = Math.round(end / 15) * 15
    const minEnd = Math.min(24 * 60, Math.ceil((ctx.originStart + 15) / 15) * 15)
    end = Math.max(minEnd, Math.min(end, 24 * 60))
    ctx.newEnd = `${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`
    if (block) block.style.height = `${Math.max(((end - ctx.originStart) / 60) * hourH, 16)}px`
  }

  /** 缩放落定：一次性回写 end（update → 单次重建）并派发 oas-events-change */
  private onTrackPointerUp(): void {
    if (this.finishCreate()) return
    const ctx = this.dragCtx
    this.dragCtx = null
    if (!ctx) return
    const current = this._events.find((item) => item.id === ctx.id)
    if (ctx.mode === 'resize-start' && ctx.newStart) {
      if (current?.start !== ctx.newStart) this.updateEvent(ctx.id, { start: ctx.newStart })
      return
    }
    if (ctx.mode === 'resize' && ctx.newEnd && current?.end !== ctx.newEnd) {
      this.updateEvent(ctx.id, { end: ctx.newEnd })
    }
  }

  /** 当前时刻分钟数（时区感知；无时区走本地） */
  private nowMinutes(): number | null {
    const tz = this.timezoneName()
    if (!tz) {
      const d = new Date()
      return d.getHours() * 60 + d.getMinutes()
    }
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(new Date())
    const get = (t: string): number => Number(parts.find((p) => p.type === t)?.value ?? 0)
    return get('hour') * 60 + get('minute')
  }

  /** 由纵向坐标换算分钟数（15 分钟吸附，夹在 start-hour ~ end-hour） */
  private minuteFromY(track: HTMLElement, clientY: number): number {
    const hourH = 48
    const rect = track.getBoundingClientRect()
    const lo = this.startHourValue() * 60
    let m = this.startHourValue() * 60 + ((clientY - rect.top) / hourH) * 60
    m = Math.round(m / 15) * 15
    return Math.max(lo, Math.min(m, this.endHourValue() * 60))
  }

  /** 由横向坐标换算分钟数（资源单日视图；RTL 从 inline-start 边量起） */
  private minuteFromX(lane: HTMLElement, clientX: number): number {
    const rect = lane.getBoundingClientRect()
    const lo = this.startHourValue() * 60
    const span = (this.endHourValue() - this.startHourValue()) * 60
    const rel = isRtl(this) ? rect.right - clientX : clientX - rect.left
    let m = lo + (rect.width > 0 ? rel / rect.width : 0) * span
    m = Math.round(m / 15) * 15
    return Math.max(lo, Math.min(m, this.endHourValue() * 60))
  }

  private fmtMin(m: number): string {
    return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
  }

  /** 时间格空白处按下：起一个拖拽创建手势（点事件条不触发） */
  private onTrackPointerDown(track: HTMLElement, iso: string, e: PointerEvent): void {
    if (e.button !== 0) return
    if ((e.target as HTMLElement).closest('.event, .res-bar, .chip')) return
    const anchor = this.minuteFromY(track, e.clientY)
    this.createCtx = { mode: 'v', iso, anchor, cur: anchor, track }
    this.previewEl = null
    track.setPointerCapture(e.pointerId)
    document.addEventListener('keydown', this.onCreateEsc)
    this.renderCreatePreview(anchor)
  }

  /** 资源行空白处按下：横向拖拽创建 */
  private onLanePointerDown(lane: HTMLElement, iso: string, resource: string, e: PointerEvent): void {
    if (e.button !== 0) return
    if ((e.target as HTMLElement).closest('.event, .res-bar, .chip')) return
    const anchor = this.minuteFromX(lane, e.clientX)
    this.createCtx = { mode: 'h', iso, resource, anchor, cur: anchor, track: lane }
    this.previewEl = null
    lane.setPointerCapture(e.pointerId)
    document.addEventListener('keydown', this.onCreateEsc)
    this.renderCreatePreview(anchor)
  }

  private renderCreatePreview(cur: number): void {
    const ctx = this.createCtx
    if (!ctx) return
    ctx.cur = cur
    if (!this.previewEl) {
      const el = document.createElement('div')
      el.className = 'create-preview'
      ctx.track.appendChild(el)
      this.previewEl = el
    }
    const a = Math.min(ctx.anchor, cur)
    const b = Math.max(ctx.anchor, cur)
    if (ctx.mode === 'v') {
      const hourH = 48
      this.previewEl.style.top = `${((a - this.startHourValue() * 60) / 60) * hourH}px`
      this.previewEl.style.height = `${Math.max(((b - a) / 60) * hourH, 4)}px`
    } else {
      const span = (this.endHourValue() - this.startHourValue()) * 60
      this.previewEl.style.insetInlineStart = `${((a - this.startHourValue() * 60) / span) * 100}%`
      this.previewEl.style.width = `${Math.max(((b - a) / span) * 100, 0.5)}%`
    }
  }

  private clearCreatePreview(): void {
    this.previewEl?.remove()
    this.previewEl = null
  }

  /** 结束拖拽创建：>=15 分钟派发 oas-create，否则视作点击派发 oas-day-click；返回是否有手势 */
  private finishCreate(): boolean {
    const ctx = this.createCtx
    if (!ctx) return false
    this.createCtx = null
    document.removeEventListener('keydown', this.onCreateEsc)
    this.clearCreatePreview()
    const a = Math.min(ctx.anchor, ctx.cur)
    const b = Math.max(ctx.anchor, ctx.cur)
    if (b - a >= 15) {
      this.emit('create', {
        date: ctx.iso,
        start: this.fmtMin(a),
        end: this.fmtMin(b),
        resource: ctx.resource,
      } satisfies SchedulerCreateDetail)
    } else {
      this.emit('day-click', { date: ctx.iso, resource: ctx.resource } satisfies SchedulerDayClickDetail)
    }
    return true
  }

  private startNowTimer(): void {
    if (this.nowTimer || this.getAttr('show-now', 'true') === 'false') return
    this.nowTimer = window.setInterval(() => {
      // 拖拽/创建手势进行中不整视重建（与 refreshScrollWindows 同守卫：重建会拆掉
      // pointer capture 的 track/lane，手势中断；跨分钟边界尤其容易撞上）
      if (!this.isConnected || this.dragCtx || this.createCtx) return
      this.renderCurrentView()
    }, 60_000)
  }

  private stopNowTimer(): void {
    if (this.nowTimer) {
      window.clearInterval(this.nowTimer)
      this.nowTimer = 0
    }
  }

  /** 资源视图：resource = 单日横向时间轴；resource-week = 周 × 资源；resource-timeline = 资源 × 连续日轴 */
  private renderResource(): void {
    if (this.viewMode === 'resource') this.renderResourceDay()
    else if (this.viewMode === 'resource-week') this.renderResourceWeek()
    else this.renderResourceTimeline()
  }

  /** 资源行：显式 resources；无则单行「未分配」。事件带未知 resource 时补一行「未分配」（按索引计数 O(1) 判定）。
   *  windowed 模式只持有宿主给的资源切片，不自行追加「未分配」（全量归属由宿主负责）。 */
  private resourceRows(): SchedulerResource[] {
    const rows: SchedulerResource[] = this._resources.map((r) => ({ ...r }))
    if (this.winMode.windowed) {
      if (!this.warnedGroupedWindowed && rows.some((r) => r.group)) {
        this.warnedGroupedWindowed = true
        devWarn(
          '[oas-scheduler] windowed 资源切片不自动生成分组标题行（切片行号需由宿主负责）；请由宿主在切片中显式提供分组行',
        )
      }
      return rows
    }
    if (rows.length === 0) return [{ id: '', title: this.t('scheduler.unassigned') }]
    const grouped: SchedulerResource[] = []
    const seen = new Set<string>()
    for (const row of rows) {
      if (row.group) {
        if (!seen.has(row.group)) {
          seen.add(row.group)
          grouped.push({ id: `${GROUP_RESOURCE_PREFIX}${row.group}`, title: row.group, group: row.group })
        }
      }
      grouped.push(row)
    }
    if (this._unassignedCount > 0) grouped.push({ id: '', title: this.t('scheduler.unassigned') })
    return grouped
  }

  private eventsOnResource(iso: string, resourceId: string): Array<SchedulerEvent & { id: string }> {
    // 桶在 update() 建索引时已按归行规则（有效 resource 或未分配）筛好，这里只做该行的日期过滤
    const bucket = this._eventsByResource.get(resourceId)
    if (!bucket) return []
    this._diagEventScans += bucket.length // 仅内部诊断
    return bucket.filter((e) => this.eventOnDate(e, iso))
  }

  /** 单日资源视图：行 = 资源，横向 = 小时；事件按 start/end 渲染为横条，全天事件排行首 */
  private renderResourceDay(): void {
    const el = this.shadow.querySelector<HTMLElement>('[part="resource"]')
    if (!el) return
    // 焦点保持：重建前记录焦点事件条 id，重建尾按 id 回焦（防行窗口平移重建丢焦点）
    const focusId = this.focusedId()
    const day = this.viewDate
    const iso = toISODate(day)
    if (this.titleEl) this.titleEl.textContent = this.fmtTz(day, 'yyyy-MM-dd')
    // 行窗口必须在清空内容前计算：innerHTML 清空后读 scrollTop 会强制同步布局，
    // scrollHeight 塌陷（只剩 sticky 表头）把 scrollTop 钳回 0，窗口永远算回首屏、滚动不平移。
    // 同 renderTimeView「先算窗口再清 DOM」的顺序。
    const rows = this.resourceRows()
    const rowH = RES_ROW_H
    const totalRows = this.winMode.windowed ? this.winMode.total : rows.length
    const rowBase = this.winMode.windowed ? Math.min(this.winMode.windowStart, totalRows) : 0
    // 行窗口：可视行 ±buffer；视口不可测回落全量
    const win = this.rowWindow(rows.length, rowH)
    this.lastRowWin = win
    el.innerHTML = ''
    el.className = 'resourceview res-day'
    el.toggleAttribute('data-rtl', isRtl(this))

    const startH = this.startHourValue()
    const endH = this.endHourValue()
    const hours = endH - startH
    const today = this.todayTz()
    const showNow = this.getAttr('show-now', 'true') !== 'false'
    const now = this.nowMinutes()

    const head = document.createElement('div')
    head.className = 'res-head'
    const corner = document.createElement('div')
    corner.className = 'res-corner'
    head.appendChild(corner)
    const axis = document.createElement('div')
    axis.className = 'res-axis'
    for (let h = startH; h < endH; h++) {
      const tick = document.createElement('span')
      tick.className = 'res-tick'
      tick.style.insetInlineStart = `${((h - startH) / hours) * 100}%`
      tick.textContent = `${String(h).padStart(2, '0')}:00`
      const secondary = this.secondaryTimeLabel(new Date(day.getFullYear(), day.getMonth(), day.getDate(), h))
      if (secondary) tick.dataset.tz = secondary
      axis.appendChild(tick)
    }
    head.appendChild(axis)
    el.appendChild(head)

    const body = document.createElement('div')
    body.className = 'res-body'
    body.setAttribute('role', 'grid')
    body.setAttribute('aria-rowcount', String(totalRows))
    // 行窗口 spacer：窗口外行以等高占位撑起总高（滚动范围守恒；aria-hidden 不进可访问树）
    const padTop = document.createElement('div')
    padTop.className = 'res-pad-top'
    padTop.setAttribute('aria-hidden', 'true')
    padTop.style.height = `${this.printAll && this.winMode.windowed ? 0 : (rowBase + win.start) * rowH}px`
    body.appendChild(padTop)
    for (let i = win.start; i < win.end; i++) {
      if (rowBase + i >= totalRows) break
      const r = rows[i]!
      const row = document.createElement('div')
      row.className = 'res-row'
      row.dataset.resource = r.id
      row.setAttribute('role', 'row')
      row.setAttribute('aria-rowindex', String(rowBase + i + 1))
      if (r.id.startsWith(GROUP_RESOURCE_PREFIX)) {
        row.classList.add('res-group')
        row.style.height = `${rowH}px`
        const groupLabel = document.createElement('div')
        groupLabel.className = 'res-group-label'
        groupLabel.setAttribute('role', 'rowheader')
        groupLabel.textContent = r.title
        row.appendChild(groupLabel)
        body.appendChild(row)
        continue
      }
      const label = document.createElement('button')
      label.type = 'button'
      label.className = 'res-label'
      label.setAttribute('role', 'rowheader')
      label.textContent = r.title
      if (r.color) label.style.setProperty('--chip-color', r.color)
      label.addEventListener('click', () => {
        this.emit('day-click', { date: iso, resource: r.id } satisfies SchedulerDayClickDetail)
      })
      row.appendChild(label)

      const lane = document.createElement('div')
      lane.className = 'res-lane'
      lane.dataset.resource = r.id
      lane.setAttribute('role', 'gridcell')
      lane.addEventListener('pointerdown', (e) => this.onLanePointerDown(lane, iso, r.id, e as PointerEvent))
      lane.addEventListener('pointermove', (e) => this.onTrackPointerMove(lane, iso, e as PointerEvent))
      lane.addEventListener('pointerup', () => this.onTrackPointerUp())
      lane.addEventListener('pointercancel', () => {
        this.createCtx = null
        document.removeEventListener('keydown', this.onCreateEsc)
        this.clearCreatePreview()
      })
      for (const ev of this.eventsOnResource(iso, r.id)) {
        const seg = this.eventSegment(ev, iso)
        if (!seg) {
          const chip = this.renderChip(ev)
          chip.classList.add('res-allDayChip')
          lane.appendChild(chip)
        } else {
          lane.appendChild(this.renderResourceBar(ev, seg.start, seg.end, startH, endH))
        }
      }
      if (showNow && isSameDay(day, today) && now !== null && now >= startH * 60 && now <= endH * 60) {
        const line = document.createElement('div')
        line.className = 'res-now'
        line.style.insetInlineStart = `${((now - startH * 60) / (hours * 60)) * 100}%`
        lane.appendChild(line)
      }
      row.appendChild(lane)
      body.appendChild(row)
    }
    const padBottom = document.createElement('div')
    padBottom.className = 'res-pad-bottom'
    padBottom.setAttribute('aria-hidden', 'true')
    padBottom.style.height = `${this.printAll && this.winMode.windowed ? 0 : Math.max(0, totalRows - rowBase - win.end) * rowH}px`
    body.appendChild(padBottom)
    el.appendChild(body)
    if (rows.length === 0 && this.winMode.windowed) {
      const empty = document.createElement('div')
      empty.className = 'res-empty'
      empty.setAttribute('role', 'status')
      empty.textContent = this.t('scheduler.loading')
      el.appendChild(empty)
    }
    this.anchorWindowedScroll(rowBase, rowH)
    this.requestResourceWindow()
    this.restoreFocus(focusId)
  }

  /** 周 × 资源视图：行 = 资源，列 = 本周 7 天；每格纵向按时刻排布定时事件，无 start 的置格顶全天区 */
  private renderResourceWeek(): void {
    const el = this.shadow.querySelector<HTMLElement>('[part="resource"]')
    if (!el) return
    // 焦点保持：重建前记录焦点事件条 id，重建尾按 id 回焦（防行窗口平移重建丢焦点）
    const focusId = this.focusedId()
    const ws = this.weekStartOf(this.viewDate)
    const days: Date[] = []
    for (let i = 0; i < 7; i++) days.push(new Date(ws.getFullYear(), ws.getMonth(), ws.getDate() + i))
    if (this.titleEl)
      this.titleEl.textContent = `${this.fmtTz(days[0]!, 'yyyy-MM-dd')} ~ ${this.fmtTz(days[6]!, 'MM-dd')}`
    // 行窗口必须在清空内容前计算（同 renderResourceDay：清 DOM 后读 scrollTop 会被钳回 0）
    const rows = this.resourceRows()
    const totalRows = this.winMode.windowed ? this.winMode.total : rows.length
    const rowBase = this.winMode.windowed ? Math.min(this.winMode.windowStart, totalRows) : 0
    const startH = this.startHourValue()
    const endH = this.endHourValue()
    const hourH = 24
    // 周×资源行高（定高模型，resRowH 单一事实源）：max(轨道高, 单元格 min-height) + 1px 边框——
    // 极端 start/end-hour 使轨道高 < 36px 时按实际行高兜底，spacer 不少算；全天芯片堆叠会使
    // 实际行高上浮，误差由行窗口 buffer 吸收
    const rowH = this.resRowH()
    // 行窗口：可视行 ±buffer；视口不可测回落全量
    const win = this.rowWindow(rows.length, rowH)
    this.lastRowWin = win
    el.innerHTML = ''
    el.className = 'resourceview res-week'
    el.toggleAttribute('data-rtl', isRtl(this))
    const today = this.todayTz()

    const head = document.createElement('div')
    head.className = 'res-head'
    const corner = document.createElement('div')
    corner.className = 'res-corner'
    head.appendChild(corner)
    for (const d of days) {
      const cell = document.createElement('div')
      cell.className = 'res-dayhead'
      if (isSameDay(d, today)) cell.classList.add('today')
      cell.textContent = this.fmtTz(d, 'MM-dd')
      head.appendChild(cell)
    }
    el.appendChild(head)

    const body = document.createElement('div')
    body.className = 'res-body'
    body.setAttribute('role', 'grid')
    body.setAttribute('aria-rowcount', String(totalRows))
    const padTop = document.createElement('div')
    padTop.className = 'res-pad-top'
    padTop.setAttribute('aria-hidden', 'true')
    padTop.style.height = `${this.printAll && this.winMode.windowed ? 0 : (rowBase + win.start) * rowH}px`
    body.appendChild(padTop)
    for (let i = win.start; i < win.end; i++) {
      if (rowBase + i >= totalRows) break
      const r = rows[i]!
      const row = document.createElement('div')
      row.className = 'res-row'
      row.dataset.resource = r.id
      row.setAttribute('role', 'row')
      row.setAttribute('aria-rowindex', String(rowBase + i + 1))
      if (r.id.startsWith(GROUP_RESOURCE_PREFIX)) {
        row.classList.add('res-group')
        row.style.height = `${rowH}px`
        const groupLabel = document.createElement('div')
        groupLabel.className = 'res-group-label'
        groupLabel.setAttribute('role', 'rowheader')
        groupLabel.textContent = r.title
        row.appendChild(groupLabel)
        body.appendChild(row)
        continue
      }
      if (this.winMode.windowed) {
        // windowed 的绝对行号/像素映射依赖定高：固定行高并裁切溢出，避免全天芯片堆叠改变实际行高
        row.style.height = `${rowH}px`
        row.style.overflow = 'hidden'
      }
      const label = document.createElement('div')
      label.className = 'res-label'
      label.setAttribute('role', 'rowheader')
      label.textContent = r.title
      if (r.color) label.style.setProperty('--chip-color', r.color)
      row.appendChild(label)
      for (const d of days) {
        const dIso = toISODate(d)
        const cell = document.createElement('div')
        cell.className = 'res-cell'
        cell.dataset.date = dIso
        cell.dataset.resource = r.id
        cell.setAttribute('role', 'gridcell')
        if (isSameDay(d, today)) cell.classList.add('today')
        const track = document.createElement('div')
        track.className = 'res-cell-track'
        track.style.height = `${(endH - startH) * hourH}px`
        for (const ev of this.eventsOnResource(dIso, r.id)) {
          const seg = this.eventSegment(ev, dIso)
          if (!seg) {
            const chip = document.createElement('button')
            chip.type = 'button'
            chip.className = ev.endDate ? 'chip res-cell-allday spanning' : 'chip res-cell-allday'
            chip.dataset.id = ev.id
            chip.textContent = ev.title
            if (ev.color) chip.style.setProperty('--chip-color', ev.color)
            chip.addEventListener('click', (e) => {
              e.stopPropagation()
              this.emit('event-click', { id: ev.id, event: { ...ev } } satisfies SchedulerEventClickDetail)
            })
            cell.appendChild(chip)
          } else {
            const block = document.createElement('button')
            block.type = 'button'
            block.className = ev.endDate ? 'res-ev spanning' : 'res-ev'
            block.dataset.id = ev.id
            block.textContent = ev.title
            if (ev.color) block.style.setProperty('--chip-color', ev.color)
            // 与 week/day 同款夹取：早于 start-hour / 晚于 end-hour 的段钳进轨道，且高度不越出轨道剩余空间
            const dayStart = startH * 60
            const dayEnd = endH * 60
            const vs = Math.min(Math.max(seg.start, dayStart), dayEnd)
            const ve = Math.min(Math.max(seg.end, vs), dayEnd)
            const top = ((vs - dayStart) / 60) * hourH
            const trackH = (endH - startH) * hourH
            const height = Math.min(Math.max(((ve - vs) / 60) * hourH, 12), Math.max(trackH - top, 0))
            block.style.top = `${top}px`
            block.style.height = `${height}px`
            block.addEventListener('click', (e) => {
              e.stopPropagation()
              this.emit('event-click', { id: ev.id, event: { ...ev } } satisfies SchedulerEventClickDetail)
            })
            track.appendChild(block)
          }
        }
        cell.appendChild(track)
        cell.addEventListener('click', (e) => {
          if (e.target === cell)
            this.emit('day-click', { date: dIso, resource: r.id } satisfies SchedulerDayClickDetail)
        })
        row.appendChild(cell)
      }
      body.appendChild(row)
    }
    const padBottom = document.createElement('div')
    padBottom.className = 'res-pad-bottom'
    padBottom.setAttribute('aria-hidden', 'true')
    padBottom.style.height = `${this.printAll && this.winMode.windowed ? 0 : Math.max(0, totalRows - rowBase - win.end) * rowH}px`
    body.appendChild(padBottom)
    el.appendChild(body)
    this.anchorWindowedScroll(rowBase, rowH)
    this.requestResourceWindow()
    this.restoreFocus(focusId)
  }

  /** 资源时间轴轴跨度：range-start/range-end 托管 → 宿主跨度（半开 [startMs,endMs) 逐日展开）；
   *  未托管 → 当前周（first-day-of-week 对齐的 7 天）。跨度超 TL_MAX_DAYS 裁剪 + devWarn 一次。 */
  private tlDaysWarned = false
  private timelineAxisDays(): Date[] {
    const range = this.hostRangeMs()
    if (range) {
      const days: Date[] = []
      for (let ms = range.startMs; ms < range.endMs; ) {
        const d = new Date(ms)
        days.push(d)
        ms = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime()
      }
      if (days.length > TL_MAX_DAYS) {
        if (!this.tlDaysWarned) {
          this.tlDaysWarned = true
          devWarn(`[oas-scheduler] 资源时间轴跨度 ${days.length} 天超上限 ${TL_MAX_DAYS}，已裁剪`)
        }
        days.length = TL_MAX_DAYS
      }
      if (days.length > 0) return days
    }
    const ws = this.weekStartOf(this.viewDate)
    const days: Date[] = []
    for (let i = 0; i < 7; i++) days.push(new Date(ws.getFullYear(), ws.getMonth(), ws.getDate() + i))
    return days
  }

  /** 某资源行在轴内的横条段：非 repeat 事件按 date..endDate 与轴求交（含端 → 列区间 [s,e]，跨轴夹取）；
   *  repeat 事件无 endDate 语义 → 轴内逐 occurrence 画单日条（与「repeat 不与 endDate 组合」口径一致）。
   *  半开贪心分层（同 band-span spanRows），同资源重叠最多 TL_MAX_LANES 层，超出裁切（定高模型）。 */
  private timelineBarsOfRow(
    resourceId: string,
    days: Date[],
  ): Array<{ ev: SchedulerEvent & { id: string }; s: number; e: number; lane: number }> {
    const bucket = this._eventsByResource.get(resourceId)
    if (!bucket || days.length === 0) return []
    this._diagEventScans += bucket.length // 仅内部诊断
    const firstDay = days[0]!
    const lastIso = toISODate(days[days.length - 1]!)
    const firstIso = toISODate(firstDay)
    type Seg = { ev: SchedulerEvent & { id: string }; s: number; e: number }
    const segs: Seg[] = []
    for (const ev of bucket) {
      if (ev.repeat) {
        for (let i = 0; i < days.length; i++) {
          if (this.isOccurrence(ev, toISODate(days[i]!))) segs.push({ ev, s: i, e: i })
        }
        continue
      }
      const rawStart = ev.date < firstIso ? firstIso : ev.date
      const rawEnd = (ev.endDate ?? ev.date) > lastIso ? lastIso : (ev.endDate ?? ev.date)
      if (rawStart > lastIso || rawEnd < firstIso) continue
      const s = Math.max(0, calDayDiff(parseISODate(rawStart)!, firstDay))
      const e = Math.min(days.length - 1, calDayDiff(parseISODate(rawEnd)!, firstDay))
      if (e < s) continue
      segs.push({ ev, s, e })
    }
    segs.sort((a, b) => a.s - b.s || b.e - a.e || a.ev.id.localeCompare(b.ev.id))
    const laneEnds: number[] = []
    const out: Array<{ ev: SchedulerEvent & { id: string }; s: number; e: number; lane: number }> = []
    for (const seg of segs) {
      let lane = laneEnds.findIndex((end) => end <= seg.s)
      if (lane < 0) {
        if (laneEnds.length >= TL_MAX_LANES) continue
        lane = laneEnds.length
        laneEnds.push(seg.e + 1)
      } else {
        laneEnds[lane] = seg.e + 1
      }
      out.push({ ...seg, lane })
    }
    return out
  }

  /** 资源时间轴横条：按列区间百分比定位（RTL 走 inset-inline-start 逻辑属性自动镜像）；
   *  文本对齐 band-span（定时条带 start–end 标签）；交互共用 attachSpanBarInteractions。 */
  private renderTimelineBar(
    ev: SchedulerEvent & { id: string },
    s: number,
    e: number,
    lane: number,
    dayTotal: number,
    colW: () => number,
  ): HTMLButtonElement {
    const bar = document.createElement('button')
    bar.type = 'button'
    bar.className = 'res-tl-bar'
    bar.dataset.id = ev.id
    const timeText = ev.start ? `${ev.start}${ev.end ? `–${ev.end}` : ''}` : ''
    bar.textContent = timeText ? `${timeText} ${ev.title}` : ev.title
    if (ev.color) bar.style.setProperty('--chip-color', ev.color)
    bar.style.insetInlineStart = `${(s / dayTotal) * 100}%`
    bar.style.width = `${((e - s + 1) / dayTotal) * 100}%`
    bar.style.top = `${4 + lane * 18}px`
    this.attachSpanBarInteractions(bar, ev, colW)
    return bar
  }

  /** 资源时间轴视图：行 = 资源，横向 = 连续日轴（range 托管跨度或当前周）；事件画跨列连续横条，
   *  resource-week 里断成两截的跨日事件在此连续成一条（band-span 同款拖拽/缩放/键盘交互）。 */
  private renderResourceTimeline(): void {
    const el = this.shadow.querySelector<HTMLElement>('[part="resource"]')
    if (!el) return
    // 焦点保持：重建前记录焦点事件条 id，重建尾按 id 回焦（同行窗口平移重建口径）
    const focusId = this.focusedId()
    const days = this.timelineAxisDays()
    const dayTotal = days.length
    const firstIso = dayTotal > 0 ? toISODate(days[0]!) : ''
    if (this.titleEl && dayTotal > 0) {
      this.titleEl.textContent = `${this.fmtTz(days[0]!, 'yyyy-MM-dd')} ~ ${this.fmtTz(days[dayTotal - 1]!, 'MM-dd')}`
    }
    // 行窗口必须在清空内容前计算（同 renderResourceDay：清 DOM 后读 scrollTop 会被钳回 0）
    const rows = this.resourceRows()
    const rowH = TL_ROW_H
    const totalRows = this.winMode.windowed ? this.winMode.total : rows.length
    const rowBase = this.winMode.windowed ? Math.min(this.winMode.windowStart, totalRows) : 0
    const win = this.rowWindow(rows.length, rowH)
    this.lastRowWin = win
    el.innerHTML = ''
    el.className = 'resourceview res-tl'
    el.toggleAttribute('data-rtl', isRtl(this))
    const today = this.todayTz()
    const todayIdx = dayTotal > 0 ? days.findIndex((d) => isSameDay(d, today)) : -1

    const head = document.createElement('div')
    head.className = 'res-head'
    const corner = document.createElement('div')
    corner.className = 'res-corner'
    head.appendChild(corner)
    const axis = document.createElement('div')
    axis.className = 'res-tl-axis'
    for (let i = 0; i < dayTotal; i++) {
      const tick = document.createElement('span')
      tick.className = 'res-tl-tick'
      if (isSameDay(days[i]!, today)) tick.classList.add('today')
      tick.textContent = this.fmtTz(days[i]!, 'MM-dd')
      tick.style.insetInlineStart = `${((i + 0.5) / dayTotal) * 100}%`
      axis.appendChild(tick)
    }
    head.appendChild(axis)
    el.appendChild(head)

    const body = document.createElement('div')
    body.className = 'res-body'
    body.setAttribute('role', 'grid')
    body.setAttribute('aria-rowcount', String(totalRows))
    // 行窗口 spacer：窗口外行以等高占位撑起总高（滚动范围守恒；aria-hidden 不进可访问树）
    const padTop = document.createElement('div')
    padTop.className = 'res-pad-top'
    padTop.setAttribute('aria-hidden', 'true')
    padTop.style.height = `${this.printAll && this.winMode.windowed ? 0 : (rowBase + win.start) * rowH}px`
    body.appendChild(padTop)
    for (let i = win.start; i < win.end; i++) {
      if (rowBase + i >= totalRows) break
      const r = rows[i]!
      const row = document.createElement('div')
      row.className = 'res-row res-tl-row'
      row.dataset.resource = r.id
      row.setAttribute('role', 'row')
      row.setAttribute('aria-rowindex', String(rowBase + i + 1))
      if (r.id.startsWith(GROUP_RESOURCE_PREFIX)) {
        row.classList.add('res-group')
        row.style.height = `${rowH}px`
        const groupLabel = document.createElement('div')
        groupLabel.className = 'res-group-label'
        groupLabel.setAttribute('role', 'rowheader')
        groupLabel.textContent = r.title
        row.appendChild(groupLabel)
        body.appendChild(row)
        continue
      }
      if (this.winMode.windowed) {
        // windowed 的绝对行号/像素映射依赖定高：固定行高并裁切溢出（同 renderResourceWeek 口径）
        row.style.height = `${rowH}px`
        row.style.overflow = 'hidden'
      }
      const label = document.createElement('button')
      label.type = 'button'
      label.className = 'res-label'
      label.setAttribute('role', 'rowheader')
      label.textContent = r.title
      if (r.color) label.style.setProperty('--chip-color', r.color)
      label.addEventListener('click', () => {
        if (firstIso) this.emit('day-click', { date: firstIso, resource: r.id } satisfies SchedulerDayClickDetail)
      })
      row.appendChild(label)

      const lane = document.createElement('div')
      lane.className = 'res-tl-lane'
      lane.dataset.resource = r.id
      lane.setAttribute('role', 'gridcell')
      if (todayIdx >= 0) {
        const todayCol = document.createElement('span')
        todayCol.className = 'res-tl-today'
        todayCol.style.insetInlineStart = `${(todayIdx / dayTotal) * 100}%`
        todayCol.style.width = `${(1 / dayTotal) * 100}%`
        lane.appendChild(todayCol)
      }
      for (const seg of this.timelineBarsOfRow(r.id, days)) {
        lane.appendChild(
          this.renderTimelineBar(seg.ev, seg.s, seg.e, seg.lane, dayTotal, () => axis.clientWidth / dayTotal),
        )
      }
      // 行内空白点击：按落点列定位日期（RTL 镜像；无布局环境回落轴首日）
      lane.addEventListener('click', (e) => {
        if ((e.target as HTMLElement).closest('.res-tl-bar')) return
        const rect = lane.getBoundingClientRect()
        const rel = isRtl(this) ? rect.right - e.clientX : e.clientX - rect.left
        const idx = rect.width > 0 ? Math.min(dayTotal - 1, Math.max(0, Math.floor((rel / rect.width) * dayTotal))) : 0
        if (firstIso)
          this.emit('day-click', { date: toISODate(days[idx]!), resource: r.id } satisfies SchedulerDayClickDetail)
      })
      row.appendChild(lane)
      body.appendChild(row)
    }
    const padBottom = document.createElement('div')
    padBottom.className = 'res-pad-bottom'
    padBottom.setAttribute('aria-hidden', 'true')
    padBottom.style.height = `${this.printAll && this.winMode.windowed ? 0 : Math.max(0, totalRows - rowBase - win.end) * rowH}px`
    body.appendChild(padBottom)
    el.appendChild(body)
    if (rows.length === 0 && this.winMode.windowed) {
      const empty = document.createElement('div')
      empty.className = 'res-empty'
      empty.setAttribute('role', 'status')
      empty.textContent = this.t('scheduler.loading')
      el.appendChild(empty)
    }
    this.anchorWindowedScroll(rowBase, rowH)
    this.requestResourceWindow()
    this.restoreFocus(focusId)
  }

  /** 资源行内的横向事件条（按 start/end 百分比定位） */
  private renderResourceBar(
    ev: SchedulerEvent & { id: string },
    s: number,
    e: number,
    startH: number,
    endH: number,
  ): HTMLElement {
    const bar = document.createElement('button')
    bar.type = 'button'
    bar.className = 'res-bar'
    bar.dataset.id = ev.id
    bar.textContent = ev.title
    if (ev.color) bar.style.setProperty('--chip-color', ev.color)
    const span = endH * 60 - startH * 60
    bar.style.insetInlineStart = `${((s - startH * 60) / span) * 100}%`
    bar.style.width = `${Math.max(((e - s) / span) * 100, 2)}%`
    bar.addEventListener('click', (evt) => {
      evt.stopPropagation()
      this.emit('event-click', { id: ev.id, event: { ...ev } } satisfies SchedulerEventClickDetail)
    })
    return bar
  }

  /** 绑定滚动容器（timeview/resourceview）scroll → rAF 合帧窗口刷新（bind 全生命周期只跑一次） */
  private bindScrollWindows(): void {
    if (this.scrollBound) return
    this.scrollBound = true
    const onScroll = (): void => {
      this.windowReason = 'scroll'
      this.scheduleWindowRefresh()
    }
    const tv = this.shadow.querySelector<HTMLElement>('[part="timeview"]')
    const res = this.shadow.querySelector<HTMLElement>('[part="resource"]')
    tv?.addEventListener('scroll', onScroll, { passive: true })
    res?.addEventListener('scroll', onScroll, { passive: true })
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            this.windowReason = 'resize'
            this.scheduleWindowRefresh()
          })
        : null
    if (ro) {
      if (tv) ro.observe(tv)
      if (res) ro.observe(res)
    }
    this.onCleanup(() => {
      tv?.removeEventListener('scroll', onScroll)
      res?.removeEventListener('scroll', onScroll)
      ro?.disconnect()
      if (this.scrollRaf) cancelAnimationFrame(this.scrollRaf)
      this.scrollRaf = 0
      this.scrollBound = false
    })
  }

  /** 滚动合帧：同帧多次 scroll 只重算一次窗口 */
  private scheduleWindowRefresh(): void {
    if (this.scrollRaf) return
    this.scrollRaf = requestAnimationFrame(() => {
      this.scrollRaf = 0
      this.refreshScrollWindows()
    })
  }

  /** 滚动后的窗口刷新；窗口未变跳过重建（滚动期 DOM 稳定，不闪抖动）。
   *  拖拽/创建手势进行中不重建：重建会销毁持有 pointer capture 的 track/lane 使手势中断，
   *  落定路径 updateEvent/finishCreate 自身会触发重渲染 */
  private refreshScrollWindows(): void {
    if (this.dragCtx || this.createCtx) return
    const isTime = this.viewMode === 'week' || this.viewMode === 'day'
    const isResource =
      this.viewMode === 'resource' || this.viewMode === 'resource-week' || this.viewMode === 'resource-timeline'
    if (isTime) {
      const win = this.hourWindow()
      if (this.sameWindow(win, this.lastHourWin)) return
      this.lastHourWin = win
      this.renderTimeView()
    } else if (isResource) {
      const rows = this.resourceRows()
      const win = this.rowWindow(rows.length, this.resRowH())
      // windowed 下即使局部窗口不变，绝对滚动窗口也可能移出已装载切片；先请求再判重
      this.requestResourceWindow()
      if (this.sameWindow(win, this.lastRowWin)) return
      this.lastRowWin = win
      this.renderResource()
    }
  }

  private sameWindow(a: { start: number; end: number }, b: { start: number; end: number } | null): boolean {
    return b !== null && a.start === b.start && a.end === b.end
  }

  /** 视口高度可测（>10px）返回之；不可测（happy-dom/SSR 无布局）返回 null → 回落全量（gantt 先例口径） */
  private measurableH(el: HTMLElement | null): number | null {
    const h = el?.clientHeight ?? 0
    return Number.isFinite(h) && h > 10 ? h : null
  }

  /** 时间轴小时窗口（纵向时间轴即 scheduler 的「时间列」轴）：可视小时 ±buffer。
   *  scrollTop 原点扣除 band（列头 + 全天行）行高：gutter/track 从 band 之后起排，
   *  全天事件多时 band 可观变高，不扣会让窗口整体错位（顶部刻度/事件被裁） */
  private hourWindow(): { start: number; end: number } {
    const tv = this.shadow.querySelector<HTMLElement>('[part="timeview"]')
    const vh = this.measurableH(tv)
    const hours = this.endHourValue() - this.startHourValue()
    if (this.printAll || !tv || vh === null) return { start: 0, end: hours }
    return computeVirtualWindow(tv.scrollTop - this.bandRowH(), vh, HOUR_H, hours, HOUR_BUFFER)
  }

  /** band 行高（滚动内容顶部到 gutter/track 起点的偏移）：spacer 与 band 同处 grid 首行，
   *  行高取两者实高大者（等于 gutter.offsetTop）；量不到（happy-dom/SSR 无布局，rect 高 0）回落 0 */
  private bandRowH(): number {
    const tv = this.shadow.querySelector<HTMLElement>('[part="timeview"]')
    if (!tv) return 0
    let h = 0
    for (const sel of ['.band-spacer', '.band'] as const) {
      const rect = tv.querySelector<HTMLElement>(sel)?.getBoundingClientRect()
      if (rect && Number.isFinite(rect.height) && rect.height > h) h = rect.height
    }
    return h
  }

  /** 资源行窗口：可视行 ±buffer；视口不可测回落全量。
   *  windowed 下 scrollTop 是**全量绝对行号**，先按 total 算绝对窗口，再与已装载切片求交；
   *  空交集退化为一点（防 spacer 总高虚增）。 */
  private rowWindow(count: number, rowH: number): { start: number; end: number } {
    const res = this.shadow.querySelector<HTMLElement>('[part="resource"]')
    const vh = this.measurableH(res)
    if (this.printAll || !res || vh === null) return { start: 0, end: count }
    if (this.winMode.windowed) {
      const startTop = this.winMode.windowStart * rowH
      const endTop = (this.winMode.windowStart + this._resources.length) * rowH
      // 首帧滚动位置尚未锚定到切片：先渲染整个切片，随后 anchorWindowedScroll 只做一次校正。
      if (!this.initialWindowAnchored && (res.scrollTop < startTop || res.scrollTop >= endTop)) {
        return { start: 0, end: count }
      }
      const abs = computeVirtualWindow(res.scrollTop, vh, rowH, this.winMode.total, RES_ROW_BUFFER)
      const start = Math.max(0, Math.min(count, abs.start - this.winMode.windowStart))
      const end = Math.max(start, Math.min(count, abs.end - this.winMode.windowStart))
      return { start, end }
    }
    return computeVirtualWindow(res.scrollTop, vh, rowH, count, RES_ROW_BUFFER)
  }

  /** windowed 首屏锚定：仅当滚动位置落在已装载切片之外时对齐切片首行；
   *  宿主按请求回填（切片覆盖当前视口）时不动用户滚动位置，避免“请求→回填→再上移”风暴。 */
  private anchorWindowedScroll(rowBase: number, rowH: number): void {
    if (!this.winMode.windowed || this.printAll || this.initialWindowAnchored) return
    this.initialWindowAnchored = true
    const res = this.shadow.querySelector<HTMLElement>('[part="resource"]')
    if (!res) return
    const startTop = rowBase * rowH
    const endTop = (rowBase + this._resources.length) * rowH
    if (res.scrollTop < startTop || res.scrollTop >= endTop) res.scrollTop = startTop
  }

  /** 宿主托管时间范围（range-start/range-end，ISO 日期，end 含端）→ 半开 [startMs,endMs) */
  private hostRangeMs(): { startMs: number; endMs: number } | null {
    const start = parseIsoDayMs(this.getAttr('range-start', ''))
    const end = parseIsoDayMs(this.getAttr('range-end', ''))
    if (start === null || end === null || end < start) return null
    const d = new Date(end)
    return { startMs: start, endMs: new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime() }
  }

  /** 当前视图实际可见的日期范围（含端日期转半开区间） */
  private visibleRangeMs(): { startMs: number; endMs: number } | null {
    const nextDay = (date: Date): number => new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime()
    if (this.viewMode === 'month') {
      const cells = buildMonthCells(this.viewDate, this.effectiveLocale(), this.effectiveWeekStart())
      if (cells.length === 0) return null
      return { startMs: startOfDay(cells[0]!.date).getTime(), endMs: nextDay(cells[cells.length - 1]!.date) }
    }
    if (this.viewMode === 'week' || this.viewMode === 'resource-week') {
      const weekStart = this.weekStartOf(this.viewDate)
      return {
        startMs: startOfDay(weekStart).getTime(),
        endMs: new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + 7).getTime(),
      }
    }
    if (this.viewMode === 'resource-timeline') {
      const days = this.timelineAxisDays()
      if (days.length === 0) return null
      const last = days[days.length - 1]!
      return {
        startMs: startOfDay(days[0]!).getTime(),
        endMs: new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1).getTime(),
      }
    }
    if (this.viewMode === 'agenda') {
      return {
        startMs: startOfDay(this.viewDate).getTime(),
        endMs: new Date(this.viewDate.getFullYear(), this.viewDate.getMonth(), this.viewDate.getDate() + 28).getTime(),
      }
    }
    return { startMs: startOfDay(this.viewDate).getTime(), endMs: nextDay(this.viewDate) }
  }

  /**
   * 宿主提供 range-start/range-end 时托管时间范围：当前视图可见范围未被覆盖时派发
   * `oas-range-request`（detail `{ startMs, endMs, reason }`），同范围去重；无 range 时零行为。
   */
  private requestRangeIfNeeded(): void {
    const axis = this.hostRangeMs()
    if (!axis) {
      this.lastRangeReq = null
      return
    }
    const need = this.visibleRangeMs()
    if (!need) return
    if (rangeCovered(need, axis)) {
      this.lastRangeReq = null
      return
    }
    if (this.lastRangeReq && this.lastRangeReq.startMs === need.startMs && this.lastRangeReq.endMs === need.endMs)
      return
    const reason: WindowRequestReason = this.lastRangeReq ? 'data' : 'init'
    this.lastRangeReq = { ...need }
    this.emit('range-request', { ...need, reason } satisfies RangeRequestDetail)
  }

  /** windowed：绝对可视窗口未覆盖已装载切片时派发 oas-window-request（同区间去重）。
   *  视口不可测（隐藏容器/SSR）时不请求，防「请求 margin → 装载 → 更大 margin」发散。 */
  private requestResourceWindow(): void {
    if (!this.winMode.windowed || !this.isConnected || this.printAll) return
    const res = this.shadow.querySelector<HTMLElement>('[part="resource"]')
    const vh = this.measurableH(res)
    if (!res || vh === null) return
    const abs = computeVirtualWindow(res.scrollTop, vh, this.resRowH(), this.winMode.total, RES_ROW_BUFFER)
    const need = expandWindow(abs.start, abs.end, this.winMode.total, WINDOW_MARGIN)
    if (windowCovered(need, this.winMode.loaded)) {
      this.lastWindowReq = null
      return
    }
    if (sameWindowRange(need, this.lastWindowReq)) return
    this.lastWindowReq = need
    // OASElement.emit 会自动加 oas- 前缀
    this.emit('window-request', {
      start: need.start,
      end: need.end,
      reason: this.windowReason,
    } satisfies WindowRequestDetail)
  }

  /** 资源行高（定高模型，同 gantt 行虚拟先例）：单日行 37px；周×资源行 = max(轨道高, 单元格 min-height) + 1px 边框
   *  （min-height 下界：极端 start/end-hour 使轨道高低于单元格 min-height 时，spacer 按实际行高计，总高守恒） */
  private resRowH(): number {
    if (this.viewMode === 'resource-week')
      return Math.max((this.endHourValue() - this.startHourValue()) * 24, RES_CELL_MIN_H) + 1
    if (this.viewMode === 'resource-timeline') return TL_ROW_H
    return RES_ROW_H
  }
}

function isSameMonthSafe(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth()
}
