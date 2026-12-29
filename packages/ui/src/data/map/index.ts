import { registerDefaultMessages } from '@oas-ui/i18n/registry'
// data 域切片：按需链只携带 map 域键，不携带 data 全量聚合片（覆盖性由
// i18n-entry-registration 静态测试与 scripts/i18n/gen-slices.mjs 域映射共同守卫）
import { mapMessages } from '@oas-ui/i18n/slices/data/map'
registerDefaultMessages(mapMessages)
import { OASMap } from './oas-map.js'

if (!customElements.get('oas-map')) {
  customElements.define('oas-map', OASMap)
}

export { OASMap }
export type { MapRegionClickDetail, MapValues, GeoFeatureCollection, MapInsetConfig } from './oas-map.js'
