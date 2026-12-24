/**
 * data 家族默认文案切片（全量聚合）—— 生成物，勿手改。
 * 重新生成：node scripts/i18n/gen-slices.mjs
 *
 * 事实源：packages/i18n/src/locales/zh-CN.ts。本文件是 slices/data/<domain>.ts
 * 五个域切片（core/gantt/table/chart/map）的聚合 re-export（键集 = 各域并集），
 * 供未迁移消费方与 CDN 全量链零破坏使用；gantt/table 主入口已改引各自域切片。
 * 纯数据模块（无副作用）：消费方显式 `registerDefaultMessages(dataMessages)` 注册。
 */
import type { LocaleMessages } from '../types.js'
import { coreMessages } from './data/core.js'
import { ganttMessages } from './data/gantt.js'
import { tableMessages } from './data/table.js'
import { chartMessages } from './data/chart.js'
import { mapMessages } from './data/map.js'

export const dataMessages: Partial<LocaleMessages> = {
  ...coreMessages,
  ...ganttMessages,
  ...tableMessages,
  ...chartMessages,
  ...mapMessages,
}
