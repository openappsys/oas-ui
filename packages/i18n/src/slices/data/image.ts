/**
 * data 家族 image 域默认文案切片 —— 生成物，勿手改。
 * 重新生成：node scripts/i18n/gen-slices.mjs
 *
 * 事实源：packages/i18n/src/locales/zh-CN.ts（key 顺序与其保持一致）。
 * 域划分映射表（单一真相源）见脚本内 DATA_KEY_DOMAINS；域间互斥，
 * 全部域切片的并集恒等于全量聚合片 slices/data.ts。
 * 纯数据模块（无副作用）：消费方显式 `registerDefaultMessages(imageMessages)` 注册。
 */
import type { LocaleMessages } from '../../types.js'

export const imageMessages: Partial<LocaleMessages> = {
  'image.loading': '加载中…',
  'image.loadFailed': '图片加载失败',
  'image.defaultAlt': '图片',
  'imageGroup.group': '图集',
  'image.preview.close': '关闭预览',
  'image.preview.zoomIn': '放大',
  'image.preview.zoomOut': '缩小',
  'image.preview.rotate': '旋转',
  'image.preview.download': '下载',
  'image.preview.alt': '图片预览',
  'image.preview.flipX': '水平翻转',
  'image.preview.flipY': '垂直翻转',
  'image.preview.prev': '上一张',
  'image.preview.next': '下一张',
  'image.preview.progress': '第 {index} 张，共 {total} 张',
}
