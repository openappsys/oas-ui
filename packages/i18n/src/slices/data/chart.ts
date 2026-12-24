/**
 * data 家族 chart 域默认文案切片 —— 生成物，勿手改。
 * 重新生成：node scripts/i18n/gen-slices.mjs
 *
 * 事实源：packages/i18n/src/locales/zh-CN.ts（key 顺序与其保持一致）。
 * 域划分映射表（单一真相源）见脚本内 DATA_KEY_DOMAINS；域间互斥，
 * 全部域切片的并集恒等于全量聚合片 slices/data.ts。
 * 纯数据模块（无副作用）：消费方显式 `registerDefaultMessages(chartMessages)` 注册。
 */
import type { LocaleMessages } from '../../types.js'

export const chartMessages: Partial<LocaleMessages> = {
  'chart.line': '折线图',
  'chart.bar': '柱状图',
  'chart.pie': '饼图',
  'chart.area': '面积图',
  'chart.donut': '环形图',
  'chart.stacked-bar': '堆叠柱状图',
  'chart.radar': '雷达图',
  'chart.polar-area': '极坐标面积图',
  'chart.horizontal-bar': '横向条形图',
  'chart.gauge': '仪表盘',
  'chart.funnel': '漏斗图',
  'chart.empty': '暂无数据',
}
