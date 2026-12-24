/**
 * data 家族 gantt 域默认文案切片 —— 生成物，勿手改。
 * 重新生成：node scripts/i18n/gen-slices.mjs
 *
 * 事实源：packages/i18n/src/locales/zh-CN.ts（key 顺序与其保持一致）。
 * 域划分映射表（单一真相源）见脚本内 DATA_KEY_DOMAINS；域间互斥，
 * 全部域切片的并集恒等于全量聚合片 slices/data.ts。
 * 纯数据模块（无副作用）：消费方显式 `registerDefaultMessages(ganttMessages)` 注册。
 */
import type { LocaleMessages } from '../../types.js'

export const ganttMessages: Partial<LocaleMessages> = {
  'gantt.empty': '暂无任务',
  'gantt.listLabel': '任务列表',
  'gantt.expand': '展开子任务',
  'gantt.collapse': '收起子任务',
  'gantt.milestone': '里程碑',
  'gantt.taskAria': '{name}：{start} 至 {end}，进度 {progress}%',
  'gantt.milestoneAria': '{name}：{date}，里程碑',
  'gantt.today': '今天',
  'gantt.tooltipProgress': '进度 {progress}%',
  'gantt.tooltipRange': '{start} 至 {end}',
  'gantt.baselineLater': '比基线晚 {count} 天',
  'gantt.floatSummary': '总浮时 {total} 天 · 自由浮时 {free} 天',
  'gantt.deadline': '截止 {date}',
  'gantt.baselineEarlier': '比基线早 {count} 天',
  'gantt.baselineSame': '与基线一致',
  'gantt.rename': '重命名',
  'gantt.linkDelete': '删除依赖',
  'gantt.lagSuffix': '滞后 {count} 天',
  'gantt.leadSuffix': '提前 {count} 天',
  'gantt.addTask': '添加任务',
  'gantt.addChild': '添加子任务',
  'gantt.newTask': '新任务',
  'gantt.effort': '工时',
  'gantt.effortValue': '工时 {value} 天',
  'gantt.selectAll': '全选',
  'gantt.selectAllLoaded': '仅作用于已装载行',
  'gantt.resourceLoad': '资源负荷',
  'gantt.resourceLoadAria': '资源负荷：{count} 个资源，峰值最高 {name} {percent}%',
  'gantt.resourceLoadEmpty': '暂无资源负荷数据',
  'gantt.laneLoadTip': '负荷峰值 {percent}%',
}
