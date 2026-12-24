import { registerDefaultMessages } from '@oas-ui/i18n/registry'
// data 域切片：按需链只携带 resource 域键，不携带 data 全量聚合片（覆盖性由
// i18n-entry-registration 静态测试与 scripts/i18n/gen-slices.mjs 域映射共同守卫）
import { resourceMessages } from '@oas-ui/i18n/slices/data/resource'
registerDefaultMessages(resourceMessages)
import { OASResource } from './oas-resource.js'

if (!customElements.get('oas-resource')) {
  customElements.define('oas-resource', OASResource)
}

export { OASResource }
export { levelResources } from './oas-resource.js'
export {
  exportResourceCalendars,
  importResourceCalendars,
  computeUtilization,
  suggestAssignments,
  buildSkillMatrix,
} from './resource-utils.js'
export type {
  ResourceCalendarFile,
  ResourceCalendarEntry,
  UtilizationOptions,
  UtilizationPeriod,
  ResourceUtilization,
  UtilizationReport,
  SkillMatrix,
  AssignmentSuggestion,
} from './resource-utils.js'
export type {
  ResourceItem,
  ResourceTask,
  ResourceScale,
  ResourceTaskClickDetail,
  ResourceTasksChangeDetail,
  ResourceOverloadEntry,
  ResourceOverloadDetail,
  LevelResourcesOptions,
} from './oas-resource.js'
