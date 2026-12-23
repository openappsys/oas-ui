import { registerDefaultMessages } from '@oas-ui/i18n/registry'
import { dataMessages } from '@oas-ui/i18n/slices/data'
registerDefaultMessages(dataMessages)
import { OASMap } from './oas-map.js'

if (!customElements.get('oas-map')) {
  customElements.define('oas-map', OASMap)
}

export { OASMap }
export type { MapRegionClickDetail, MapValues } from './oas-map.js'
