/**
 * 电商族注册入口（CDN 按需打包 → dist/cdn/commerce.js）。
 *
 * 基座内联：@oas-ui/i18n + config-provider/app 框架级两件（每族都 import，幂等守卫防重）；theme-editor 按需——仅 framework 族内联，或经 @oas-ui/ui/framework/theme-editor 子路径显式引入。
 * 族内容 = 源码顶层目录「电商组件」全部组件 index.js（import 即注册，与 src/index.ts 的 commerce 段一致）。
 * 纯 import 组装，无执行逻辑；唯一导出 = registry 的 setLocale（与全量入口一致，IIFE 暴露为 OASUI.setLocale）。
 */
import '@oas-ui/icons/register'
import '@oas-ui/i18n/registry'
import '../framework/config-provider/index.js'
import '../framework/app/index.js'
import '../commerce/price/index.js'
import '../commerce/submit-bar/index.js'
import '../commerce/goods-action/index.js'
import '../commerce/coupon/index.js'
import '../commerce/sku/index.js'
import '../commerce/address/index.js'
import '../commerce/invoice/index.js'
import '../commerce/ecard/index.js'
import '../commerce/category/index.js'
import '../commerce/time-select/index.js'
import '../commerce/cart/index.js'
import '../commerce/order-card/index.js'
import '../commerce/product-card/index.js'
import '../commerce/filter/index.js'
import '../commerce/goods-list/index.js'
import '../commerce/search-bar/index.js'
import '../commerce/logistics/index.js'
import '../commerce/order-list/index.js'
import '../commerce/member-card/index.js'

// 唯一透传的 registry API（与全量入口一致）：OASUI.setLocale 切语言；其余 registry API 不进导出面
export { setLocale } from '@oas-ui/i18n/registry'
