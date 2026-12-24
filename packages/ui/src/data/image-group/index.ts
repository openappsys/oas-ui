import { registerDefaultMessages } from '@oas-ui/i18n/registry'
// data 域切片：按需链只携带 image 域键，不携带 data 全量聚合片（覆盖性由
// i18n-entry-registration 静态测试与 scripts/i18n/gen-slices.mjs 域映射共同守卫）
import { imageMessages } from '@oas-ui/i18n/slices/data/image'
registerDefaultMessages(imageMessages)
import '../image/index.js'
import { OASImageGroup } from './oas-image-group.js'

if (!customElements.get('oas-image-group')) {
  customElements.define('oas-image-group', OASImageGroup)
}

export { OASImageGroup }
