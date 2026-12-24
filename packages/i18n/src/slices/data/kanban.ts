/**
 * data 家族 kanban 域默认文案切片 —— 生成物，勿手改。
 * 重新生成：node scripts/i18n/gen-slices.mjs
 *
 * 事实源：packages/i18n/src/locales/zh-CN.ts（key 顺序与其保持一致）。
 * 域划分映射表（单一真相源）见脚本内 DATA_KEY_DOMAINS；域间互斥，
 * 全部域切片的并集恒等于全量聚合片 slices/data.ts。
 * 纯数据模块（无副作用）：消费方显式 `registerDefaultMessages(kanbanMessages)` 注册。
 */
import type { LocaleMessages } from '../../types.js'

export const kanbanMessages: Partial<LocaleMessages> = {
  'kanban.emptyColumn': '拖拽卡片到此处',
  'kanban.moveCard': '移动卡片',
  'kanban.moveUp': '上移',
  'kanban.moveDown': '下移',
  'kanban.groupEmpty': '（空）',
  'kanban.toggleLane': '展开/收起泳道',
  'kanban.dragColumn': '拖拽调整列顺序',
  'kanban.moveLeft': '列左移',
  'kanban.moveRight': '列右移',
  'kanban.collapse': '收起列',
  'kanban.expand': '展开列',
  'kanban.total': '合计',
}
