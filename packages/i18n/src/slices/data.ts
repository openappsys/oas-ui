/**
 * data 家族默认文案切片（全量聚合）—— 生成物，勿手改。
 * 重新生成：node scripts/i18n/gen-slices.mjs
 *
 * 事实源：packages/i18n/src/locales/zh-CN.ts。本文件是 slices/data/<domain>.ts
 * 各域切片（core/gantt/table/chart/map/resource/scheduler/jsonViewer/diffViewer/
 * kanban/image）的聚合 re-export（键集 = 各域并集），仅 @oas-ui/i18n 根入口
 * 与测试消费：data 族组件入口已全量迁各自域切片，CDN 族包/全量链经组件入口
 * 域切片自注册，组件全量 import 图不含本文件（仅向后兼容零破坏保留）。
 * 纯数据模块（无副作用）：消费方显式 `registerDefaultMessages(dataMessages)` 注册。
 */
import type { LocaleMessages } from '../types.js'
import { coreMessages } from './data/core.js'
import { ganttMessages } from './data/gantt.js'
import { tableMessages } from './data/table.js'
import { chartMessages } from './data/chart.js'
import { mapMessages } from './data/map.js'
import { resourceMessages } from './data/resource.js'
import { schedulerMessages } from './data/scheduler.js'
import { jsonViewerMessages } from './data/jsonViewer.js'
import { diffViewerMessages } from './data/diffViewer.js'
import { kanbanMessages } from './data/kanban.js'
import { imageMessages } from './data/image.js'

export const dataMessages: Partial<LocaleMessages> = {
  ...coreMessages,
  ...ganttMessages,
  ...tableMessages,
  ...chartMessages,
  ...mapMessages,
  ...resourceMessages,
  ...schedulerMessages,
  ...jsonViewerMessages,
  ...diffViewerMessages,
  ...kanbanMessages,
  ...imageMessages,
}
