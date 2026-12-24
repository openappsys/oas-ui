/**
 * data 家族 table 域默认文案切片 —— 生成物，勿手改。
 * 重新生成：node scripts/i18n/gen-slices.mjs
 *
 * 事实源：packages/i18n/src/locales/zh-CN.ts（key 顺序与其保持一致）。
 * 域划分映射表（单一真相源）见脚本内 DATA_KEY_DOMAINS；域间互斥，
 * 全部域切片的并集恒等于全量聚合片 slices/data.ts。
 * 纯数据模块（无副作用）：消费方显式 `registerDefaultMessages(tableMessages)` 注册。
 */
import type { LocaleMessages } from '../../types.js'

export const tableMessages: Partial<LocaleMessages> = {
  'table.selectAll': '全选',
  'table.exportCsv': '导出 CSV',
  'table.exportExcel': '导出 Excel',
  'table.rowDragHandle': '拖拽排序',
  'table.rowReorderKeyboard': '键盘重排：按 ↑/↓ 移动行，Enter 或 Esc 结束',
  'table.loading': '加载中…',
  'table.empty': '暂无数据',
  'table.selectRow': '选择行 {key}',
  'table.rangeSelection': '已选 {rows} 行 {cols} 列',
  'table.fillHandle': '填充柄',
  'table.expand': '展开/收起',
  'table.summary': '合计',
  'table.edit': '编辑',
  'table.save': '保存',
  'table.cancel': '取消',
  'table.editCell': '编辑 {column}（行 {key}）',
  'table.editHint': '双击编辑',
  'table.filter': '筛选',
  'table.clear': '清除',
  'table.groupEmpty': '（空）',
  'table.loadFailed': '加载失败',
  'table.retry': '重试',
  'table.noMoreData': '没有更多数据了',
  'dynamicInput.moveUp': '上移',
  'dynamicInput.moveDown': '下移',
}
