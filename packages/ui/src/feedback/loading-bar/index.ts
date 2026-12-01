import { OASLoadingBar } from './oas-loading-bar.js'
import { loadingBar, destroyAll } from './loading-bar.js'
import { registerDefaultMessages } from '@oas-ui/i18n/registry'
import { feedbackMessages } from '@oas-ui/i18n/slices/feedback'
registerDefaultMessages(feedbackMessages)

if (!customElements.get('oas-loading-bar')) {
  customElements.define('oas-loading-bar', OASLoadingBar)
}

export { OASLoadingBar, loadingBar, destroyAll }
