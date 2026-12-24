/**
 * data 家族 diffViewer 域默认文案切片 —— 生成物，勿手改。
 * 重新生成：node scripts/i18n/gen-slices.mjs
 *
 * 事实源：packages/i18n/src/locales/zh-CN.ts（key 顺序与其保持一致）。
 * 域划分映射表（单一真相源）见脚本内 DATA_KEY_DOMAINS；域间互斥，
 * 全部域切片的并集恒等于全量聚合片 slices/data.ts。
 * 纯数据模块（无副作用）：消费方显式 `registerDefaultMessages(diffViewerMessages)` 注册。
 */
import type { LocaleMessages } from '../../types.js'

export const diffViewerMessages: Partial<LocaleMessages> = {
  'diffViewer.hunks': '{count} 处差异',
  'diffViewer.expandFold': '展开 {count} 行未修改',
  'diffViewer.expandAll': '展开全部',
  'diffViewer.collapseAll': '收起未修改',
  'diffViewer.identical': '两侧内容相同',
  'diffViewer.empty': '暂无可对比内容',
  'diffViewer.degraded': '差异过大，已按整块替换显示',
  'diffViewer.table': '差异对比',
  'diffViewer.addedLine': '新增行 {n}',
  'diffViewer.removedLine': '删除行 {n}',
  'diffViewer.before': '修改前',
  'diffViewer.after': '修改后',
}
