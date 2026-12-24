import { registerDefaultMessages } from '@oas-ui/i18n/registry'
// data 域切片（core 域）：小前缀键随 core 域切片按需携带，不携带 data 全量聚合片
// （覆盖性由 i18n-entry-registration 静态测试与 scripts/i18n/gen-slices.mjs 域映射共同守卫）
import { coreMessages } from '@oas-ui/i18n/slices/data/core'
registerDefaultMessages(coreMessages)
import '../virtual-list/index.js' // 副作用：确保 oas-virtual-list 已注册（height 虚拟模式内嵌）
import { OASList } from './oas-list.js'
import { OASListItem } from './oas-list-item.js'

if (!customElements.get('oas-list')) {
  customElements.define('oas-list', OASList)
}
if (!customElements.get('oas-list-item')) {
  customElements.define('oas-list-item', OASListItem)
}

export { OASList, OASListItem }
