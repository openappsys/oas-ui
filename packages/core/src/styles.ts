/**
 * Shadow DOM 共享样式表公开门面（@oas-ui/core/styles）。
 * 热路径设施从 oas-element.js 转发；非热路径工具从 style-tools.js 转发。
 */
export { supportsAdoptedStyleSheets, getSharedStyleSheet, adoptSharedStyle } from './oas-element.js'
export { createInstanceStyleSheet, updateStyleSheet, readShadowStyleText } from './style-tools.js'
