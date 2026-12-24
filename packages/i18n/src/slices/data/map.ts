/**
 * data 家族 map 域默认文案切片 —— 生成物，勿手改。
 * 重新生成：node scripts/i18n/gen-slices.mjs
 *
 * 事实源：packages/i18n/src/locales/zh-CN.ts（key 顺序与其保持一致）。
 * 域划分映射表（单一真相源）见脚本内 DATA_KEY_DOMAINS；域间互斥，
 * 全部域切片的并集恒等于全量聚合片 slices/data.ts。
 * 纯数据模块（无副作用）：消费方显式 `registerDefaultMessages(mapMessages)` 注册。
 */
import type { LocaleMessages } from '../../types.js'

export const mapMessages: Partial<LocaleMessages> = {
  'map.ariaLabel': '数据地图',
  'map.noData': '暂无数据',
  'map.drillNav': '层级导航',
  'map.drillRoot': '全部',
  'map.drillBack': '返回上一级',
}
