import { registerDefaultMessages } from '@oas-ui/i18n/registry'
import { conversationMessages } from '@oas-ui/i18n/slices/conversation'
registerDefaultMessages(conversationMessages)
import { OASCitation } from './oas-citation.js'

if (!customElements.get('oas-citation')) {
  customElements.define('oas-citation', OASCitation)
}

export { OASCitation }
export type {
  CitationClickDetail,
  CitationOpenChangeDetail,
  CitationSource,
  CitationVariant,
} from './oas-citation.js'
