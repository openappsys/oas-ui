/**
 * 框架级 族注册入口（CDN 按需打包产物 dist/cdn/framework.js）。
 * 基座内联：@oas-ui/i18n + config-provider/app 框架级两件（每族都 import，幂等守卫防重）+ theme-editor（仅本族内联；其余族经 @oas-ui/ui/framework/theme-editor 子路径显式引入）。
 * 族内容 = 源码顶层目录「框架级」全部组件 index.js（import 即注册，与 src/index.ts 的 框架级 段一致）。
 * 纯 import 组装，无执行逻辑；唯一导出 = registry 的 setLocale（与全量入口一致，IIFE 暴露为 OASUI.setLocale）。
 */
import '@oas-ui/icons/register'
import '@oas-ui/i18n/registry'
import '../framework/config-provider/index.js'
import '../framework/app/index.js'
import '../framework/theme-editor/index.js'

// 唯一透传的 registry API（与全量入口一致）：OASUI.setLocale 切语言；其余 registry API 不进导出面
export { setLocale } from '@oas-ui/i18n/registry'
