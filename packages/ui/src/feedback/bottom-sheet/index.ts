import { registerDefaultMessages } from '@oas-ui/i18n/registry'
import { feedbackMessages } from '@oas-ui/i18n/slices/feedback'
registerDefaultMessages(feedbackMessages)
import { OASBottomSheet } from './oas-bottom-sheet.js'

if (!customElements.get('oas-bottom-sheet')) {
  customElements.define('oas-bottom-sheet', OASBottomSheet)
}

export { OASBottomSheet }
