import { registerDefaultMessages } from '@oas-ui/i18n/registry'
import { formMessages } from '@oas-ui/i18n/slices/form'
registerDefaultMessages(formMessages)
import { OASInput } from './oas-input.js'

if (!customElements.get('oas-input')) {
  customElements.define('oas-input', OASInput)
}

export { OASInput }
// `formatter="credit-card"` 预设的纯函数（无 DOM/无副作用）：品牌识别、分组格式化、Luhn 校验。
// 宿主可用它们与 oas-form 的 validator 组合（组件内不内置校验系统）或做自己的展示。
export { CARD_BRANDS, detectCardBrand, formatCardNumber, luhnCheck } from './credit-card.js'
export type { CardBrand } from './credit-card.js'
