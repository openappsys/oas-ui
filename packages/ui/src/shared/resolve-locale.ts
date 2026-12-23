/**
 * resolve-locale —— calendar 系组件生效 locale 的统一收口（DateTimeFormat 探针）。
 *
 * 从 date-grid 拆出：resource/level 等纯日期消费方只依赖日期函数，拆离后
 * 不再连带 element-locale → config-context / locale-tag / i18n registry 基座。
 */

import { resolveElementLocale, type LocaleSupportProbe } from './element-locale.js'

/** 就近读取组件生效 locale：宿主自身 `locale` 属性 > config-provider 注入 > 全局 locale
 *  （resolveElementLocale 统一链：下划线归一 + BCP 47 规范化 + 支持度校验，非法/不支持
 *  标签安全回落，不再原样直传 Intl 抛 RangeError）。支持度探针注入
 *  `Intl.DateTimeFormat.supportedLocalesOf`——calendar 系全部格式化走 DateTimeFormat，
 *  其支持集与 NumberFormat 存在差异（如 lag/za 等仅 DTF/RTF 支持），探针须与构造器同源。
 *  calendar / date-picker / time-picker / gantt / resource / scheduler / number-animation
 *  / statistic 等共享消费（组件自身 `locale` 属性经此统一收口，不得再自行短路直传原始值）。
 *  注：statistic / number-animation 为 NumberFormat 域消费方，沿用同一 DTF 探针系
 *  element-locale 统一链的既有行为（lag/za 等仅 DTF 支持的标签回落默认 locale，不抛错）。 */
const dateTimeFormatProbe: LocaleSupportProbe = (tag) => Intl.DateTimeFormat.supportedLocalesOf([tag]).length > 0

export function resolveLocale(el: Element): string {
  return resolveElementLocale(el, el.getAttribute('locale'), dateTimeFormatProbe)
}
