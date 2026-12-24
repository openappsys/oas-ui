import { registerDefaultMessages } from '@oas-ui/i18n/registry'
// data 域切片：本入口键在 core 域，另复用 table.selectAll 全选标签（table 域）——
// 双引 core+table 两域，不携带 data 全量聚合片（覆盖性由 i18n-entry-registration
// 静态测试与 scripts/i18n/gen-slices.mjs 域映射共同守卫）
import { coreMessages } from '@oas-ui/i18n/slices/data/core'
import { tableMessages } from '@oas-ui/i18n/slices/data/table'
registerDefaultMessages(coreMessages)
registerDefaultMessages(tableMessages)
import { OASTree, type TreeNode } from './oas-tree.js'

if (!customElements.get('oas-tree')) {
  customElements.define('oas-tree', OASTree)
}

export { OASTree, type TreeNode }
