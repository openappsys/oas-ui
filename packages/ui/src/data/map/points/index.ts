// 气泡标注层：自身零组件依赖（目标地图经 map property 松耦合传入，localName 判定），
// 类型引用仅 import type（构建期擦除），不把 map 本体拉进本链
import { OASMapPoints } from './oas-map-points.js'

if (!customElements.get('oas-map-points')) {
  customElements.define('oas-map-points', OASMapPoints)
}

export { OASMapPoints }
export type { MapPoint } from './points-radius.js'
export type { MapRenderDetail, OASMap } from '../oas-map.js'
