/**
 * 反馈与浮层 族注册入口（CDN 按需打包产物 dist/cdn/feedback.js）。
 * 基座内联：@oas-ui/i18n + config-provider/app 框架级两件（每族都 import，幂等守卫防重）；theme-editor 按需——仅 framework 族内联，或经 @oas-ui/ui/framework/theme-editor 子路径显式引入。
 * 族内容 = 源码顶层目录「反馈与浮层」全部组件 index.js（import 即注册，与 src/index.ts 的 反馈与浮层 段一致）。
 * 纯 import 组装，无执行逻辑；唯一导出 = registry 的 setLocale（与全量入口一致，IIFE 暴露为 OASUI.setLocale）。
 */
import '@oas-ui/icons/register'
import '@oas-ui/i18n/registry'
import '../framework/config-provider/index.js'
import '../framework/app/index.js'
import '../feedback/message/index.js'
import '../feedback/notification/index.js'
import '../feedback/toast/index.js'
import '../feedback/snackbar/index.js'
import '../feedback/backdrop/index.js'
// 能力包必须先于组件注册（同上：define 同步升级已有元素）
import '../feedback/modal/prompt/index.js'
import '../feedback/modal/index.js'
import '../feedback/confirm/index.js'
import '../feedback/drawer/index.js'
import '../feedback/bottom-sheet/index.js'
import '../feedback/popconfirm/index.js'
import '../feedback/alert/index.js'
import '../feedback/notice-bar/index.js'
import '../feedback/pull-refresh/index.js'
import '../feedback/progress/index.js'
import '../feedback/loading-bar/index.js'
import '../feedback/spin/index.js'
import '../feedback/skeleton/index.js'
import '../feedback/empty/index.js'
import '../feedback/result/index.js'
import '../feedback/tooltip/index.js'
// 能力包必须先于组件注册（同上）
import '../feedback/popover/contextmenu/index.js'
import '../feedback/popover/index.js'
import '../feedback/hover-card/index.js'
import '../feedback/offline/index.js'
import '../feedback/page-loading/index.js'

// 唯一透传的 registry API（与全量入口一致）：OASUI.setLocale 切语言；其余 registry API 不进导出面
export { setLocale } from '@oas-ui/i18n/registry'
