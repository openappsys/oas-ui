/**
 * data 家族 resource 域默认文案切片 —— 生成物，勿手改。
 * 重新生成：node scripts/i18n/gen-slices.mjs
 *
 * 事实源：packages/i18n/src/locales/zh-CN.ts（key 顺序与其保持一致）。
 * 域划分映射表（单一真相源）见脚本内 DATA_KEY_DOMAINS；域间互斥，
 * 全部域切片的并集恒等于全量聚合片 slices/data.ts。
 * 纯数据模块（无副作用）：消费方显式 `registerDefaultMessages(resourceMessages)` 注册。
 */
import type { LocaleMessages } from '../../types.js'

export const resourceMessages: Partial<LocaleMessages> = {
  'resource.label': '资源负载',
  'resource.empty': '暂无资源任务',
  'resource.load': '负载直方图',
  'resource.heatLow': '低',
  'resource.heatMid': '中',
  'resource.heatHigh': '高',
  'resource.heatOver': '超载',
  'resource.taskAria': '{name}：{start} 至 {end}，资源 {resource}',
  'resource.loadAria': '{resource}：负载正常',
  'resource.loadOverAria': '{resource}：超载 {count} 档',
  'resource.overBadge': '超载 {count} 档',
  'resource.cost': '成本',
}
