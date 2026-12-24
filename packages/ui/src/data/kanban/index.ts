import { registerDefaultMessages } from '@oas-ui/i18n/registry'
// data 域切片：按需链只携带 kanban 域键，不携带 data 全量聚合片（覆盖性由
// i18n-entry-registration 静态测试与 scripts/i18n/gen-slices.mjs 域映射共同守卫）
import { kanbanMessages } from '@oas-ui/i18n/slices/data/kanban'
registerDefaultMessages(kanbanMessages)
import { OASKanban } from './oas-kanban.js'

if (!customElements.get('oas-kanban')) {
  customElements.define('oas-kanban', OASKanban)
}

export { OASKanban }
export type {
  KanbanCard,
  KanbanCardRenderer,
  KanbanChangeDetail,
  KanbanCollapseChangeDetail,
  KanbanColumn,
  KanbanColumnReorderDetail,
} from './oas-kanban.js'
