import { registerDefaultMessages } from '@oas-ui/i18n/registry'
// data 域切片（core 域）：小前缀键随 core 域切片按需携带，不携带 data 全量聚合片
// （覆盖性由 i18n-entry-registration 静态测试与 scripts/i18n/gen-slices.mjs 域映射共同守卫）
import { coreMessages } from '@oas-ui/i18n/slices/data/core'
registerDefaultMessages(coreMessages)
import { OASBarrage } from './oas-barrage.js'

if (!customElements.get('oas-barrage')) {
  customElements.define('oas-barrage', OASBarrage)
}

export {
  OASBarrage,
  estimateBarrageWidth,
  resolveBarrageGap,
  resolveBarrageMaxActive,
  resolveBarrageSpeed,
  resolveBarrageTracks,
} from './oas-barrage.js'
export type { BarrageItemDetail, BarrageItemInput, BarrageItemOptions } from './oas-barrage.js'
