/**
 * data 家族 jsonViewer 域默认文案切片 —— 生成物，勿手改。
 * 重新生成：node scripts/i18n/gen-slices.mjs
 *
 * 事实源：packages/i18n/src/locales/zh-CN.ts（key 顺序与其保持一致）。
 * 域划分映射表（单一真相源）见脚本内 DATA_KEY_DOMAINS；域间互斥，
 * 全部域切片的并集恒等于全量聚合片 slices/data.ts。
 * 纯数据模块（无副作用）：消费方显式 `registerDefaultMessages(jsonViewerMessages)` 注册。
 */
import type { LocaleMessages } from '../../types.js'

export const jsonViewerMessages: Partial<LocaleMessages> = {
  'jsonViewer.search': '搜索 JSON',
  'jsonViewer.prev': '上一个匹配',
  'jsonViewer.next': '下一个匹配',
  'jsonViewer.expandAll': '全部展开',
  'jsonViewer.collapseAll': '全部收起',
  'jsonViewer.copyPath': '复制路径',
  'jsonViewer.copyValue': '复制值',
  'jsonViewer.copyJson': '复制 JSON',
  'jsonViewer.copied': '已复制',
  'jsonViewer.copyFailed': '复制失败',
  'jsonViewer.empty': '无数据',
  'jsonViewer.parseError': 'JSON 解析失败',
  'jsonViewer.tooDeep': '嵌套层级过深，无法渲染；请先裁剪数据或改用宿主侧解析',
  'jsonViewer.matches': '{current}/{total}',
  'jsonViewer.noMatches': '无匹配',
  'jsonViewer.tree': 'JSON 树',
}
