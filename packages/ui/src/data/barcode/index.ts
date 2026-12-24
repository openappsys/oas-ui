import { registerDefaultMessages } from '@oas-ui/i18n/registry'
// data 域切片（core 域）：小前缀键随 core 域切片按需携带，不携带 data 全量聚合片
// （覆盖性由 i18n-entry-registration 静态测试与 scripts/i18n/gen-slices.mjs 域映射共同守卫）
import { coreMessages } from '@oas-ui/i18n/slices/data/core'
registerDefaultMessages(coreMessages)
import { OASBarcode } from './oas-barcode.js'

if (!customElements.get('oas-barcode')) {
  customElements.define('oas-barcode', OASBarcode)
}

export { OASBarcode }
export { encodeBarcode, gs1CheckDigit, BarcodeEncodeError, BARCODE_FORMATS } from './encoders.js'
export type { BarcodeFormat, InvalidReason, EncodeResult, TextSegment } from './encoders.js'
