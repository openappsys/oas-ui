/**
 * 基础 族注册入口（CDN 按需打包产物 dist/cdn/basic.js）。
 * 基座内联：@oas-ui/i18n + config-provider/app 框架级两件（每族都 import，幂等守卫防重）；theme-editor 按需——仅 framework 族内联，或经 @oas-ui/ui/framework/theme-editor 子路径显式引入。
 * 族内容 = 源码顶层目录「基础」全部组件 index.js（import 即注册，与 src/index.ts 的 基础 段一致）。
 * 纯 import 组装，无执行逻辑；唯一导出 = registry 的 setLocale（与全量入口一致，IIFE 暴露为 OASUI.setLocale）。
 */
import '@oas-ui/icons/register'
import '@oas-ui/i18n/registry'
import '../framework/config-provider/index.js'
import '../framework/app/index.js'
import '../basic/button/index.js'
import '../basic/icon/index.js'
import '../basic/tag/index.js'
import '../basic/badge/index.js'
import '../basic/space/index.js'
import '../basic/divider/index.js'
import '../basic/link/index.js'
import '../basic/typography/index.js'
import '../basic/button-group/index.js'
import '../basic/label/index.js'
import '../basic/kbd/index.js'
import '../basic/visually-hidden/index.js'

// 唯一透传的 registry API（与全量入口一致）：OASUI.setLocale 切语言；其余 registry API 不进导出面
export { setLocale } from '@oas-ui/i18n/registry'
