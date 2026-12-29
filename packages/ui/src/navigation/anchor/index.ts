import { registerDefaultMessages } from '@oas-ui/i18n/registry'
import { navigationMessages } from '@oas-ui/i18n/slices/navigation'
registerDefaultMessages(navigationMessages)
import { OASAnchor, type AnchorItem, type ScrollBlock } from './oas-anchor.js'
import { OASAnchorItem } from './oas-anchor-item.js'
import { OASAnchorTarget } from './oas-anchor-target.js'

if (!customElements.get('oas-anchor')) {
  customElements.define('oas-anchor', OASAnchor)
}
if (!customElements.get('oas-anchor-target')) {
  customElements.define('oas-anchor-target', OASAnchorTarget)
}
if (!customElements.get('oas-anchor-item')) {
  customElements.define('oas-anchor-item', OASAnchorItem)
}

export { OASAnchor, OASAnchorItem, OASAnchorTarget, type AnchorItem, type ScrollBlock }
