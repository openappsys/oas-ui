// 下钻编排组合件的内部地图依赖（oas-map 注册）随子路径闭合：单独 import 本入口即完整可用。
// i18n 显式注册（静态完备性门禁要求：本入口闭包命中 map.* key，必须显式注册本族切片，
// 不依赖 ../index.js 的副作用注册——重复注册幂等无害）
import { registerDefaultMessages } from '@oas-ui/i18n/registry'
import { dataMessages } from '@oas-ui/i18n/slices/data'
registerDefaultMessages(dataMessages)
import '../index.js'
import { OASMapDrill } from './oas-map-drill.js'

if (!customElements.get('oas-map-drill')) {
  customElements.define('oas-map-drill', OASMapDrill)
}

export { OASMapDrill }
export type { MapDrillRegionClickDetail, MapLoadLevel } from './oas-map-drill.js'
export type { DrillLevel } from './drill-levels.js'
