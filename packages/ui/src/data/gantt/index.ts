import { registerDefaultMessages } from '@oas-ui/i18n/registry'
// data 域切片：按需链只携带 gantt/resource 域键，不携带 data 全量聚合片（覆盖性由
// i18n-entry-registration 静态测试与 scripts/i18n/gen-slices.mjs 域映射共同守卫）
import { ganttMessages } from '@oas-ui/i18n/slices/data/gantt'
registerDefaultMessages(ganttMessages)
import { OASGantt, computeVariance } from './oas-gantt.js'

if (!customElements.get('oas-gantt')) {
  customElements.define('oas-gantt', OASGantt)
}

export { OASGantt, computeVariance }
export { computeResourceConflicts } from './oas-gantt.js'
export type {
  GanttTask,
  GanttResource,
  GanttBaseline,
  GanttBaselineVariance,
  GanttDependency,
  GanttScale,
  GanttTaskClickDetail,
  GanttTaskChangeDetail,
  GanttProgressChangeDetail,
  GanttTasksChangeDetail,
  GanttExpandChangeDetail,
  GanttHistoryChangeDetail,
  GanttScaleChangeDetail,
  GanttTaskRenderDetail,
  GanttReparentDetail,
  GanttDependenciesChangeDetail,
  GanttSelectionChangeDetail,
  GanttTaskAddDetail,
  GanttRescheduleDetail,
  GanttResourceConflict,
  GanttResourceConflictDetail,
} from './oas-gantt.js'
