import { registerDefaultMessages } from '@oas-ui/i18n/registry'
// data 域切片：按需链只携带 scheduler 域键，不携带 data 全量聚合片（覆盖性由
// i18n-entry-registration 静态测试与 scripts/i18n/gen-slices.mjs 域映射共同守卫）
import { schedulerMessages } from '@oas-ui/i18n/slices/data/scheduler'
registerDefaultMessages(schedulerMessages)
import { OASScheduler, eventsToIcs } from './oas-scheduler.js'

if (!customElements.get('oas-scheduler')) {
  customElements.define('oas-scheduler', OASScheduler)
}

export { OASScheduler, eventsToIcs }
export type {
  IcsExportOptions,
  SchedulerCreateDetail,
  SchedulerDayClickDetail,
  SchedulerEvent,
  SchedulerEventClickDetail,
  SchedulerEventConflictDetail,
  SchedulerEventsChangeDetail,
  SchedulerRemindDetail,
  SchedulerRepeat,
  SchedulerResource,
  SchedulerView,
} from './oas-scheduler.js'
