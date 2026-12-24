/**
 * data 家族 scheduler 域默认文案切片 —— 生成物，勿手改。
 * 重新生成：node scripts/i18n/gen-slices.mjs
 *
 * 事实源：packages/i18n/src/locales/zh-CN.ts（key 顺序与其保持一致）。
 * 域划分映射表（单一真相源）见脚本内 DATA_KEY_DOMAINS；域间互斥，
 * 全部域切片的并集恒等于全量聚合片 slices/data.ts。
 * 纯数据模块（无副作用）：消费方显式 `registerDefaultMessages(schedulerMessages)` 注册。
 */
import type { LocaleMessages } from '../../types.js'

export const schedulerMessages: Partial<LocaleMessages> = {
  'scheduler.prev': '上一页',
  'scheduler.next': '下一页',
  'scheduler.today': '今天',
  'scheduler.more': '+{count} 条',
  'scheduler.viewMonth': '月',
  'scheduler.viewWeek': '周',
  'scheduler.viewDay': '日',
  'scheduler.viewAgenda': '日程',
  'scheduler.viewResource': '资源',
  'scheduler.viewResourceWeek': '资源周',
  'scheduler.viewResourceTimeline': '资源时间轴',
  'scheduler.unassigned': '未分配',
  'scheduler.allDay': '全天',
  'scheduler.noEvents': '此区间无日程',
  'scheduler.loading': '正在加载资源…',
  'scheduler.conflict': '时间冲突',
}
