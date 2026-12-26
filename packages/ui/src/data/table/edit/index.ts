import { registerDefaultMessages } from '@oas-ui/i18n/registry'
// data 域切片：按需链只携带 table 域键，不携带 data 全量聚合片（覆盖性由
// i18n-entry-registration 静态测试与 scripts/i18n/gen-slices.mjs 域映射共同守卫）
import { tableMessages } from '@oas-ui/i18n/slices/data/table'
registerDefaultMessages(tableMessages)
import { registerTableCapability } from '../oas-table-capability.js'
import { TableEditController, createEditController, type TableEditHost } from '../oas-table-edit.js'
// type='checkbox' 列的编辑器走 oas-switch（editComponent 组件通道）——副作用注册随能力包
// 闭合：未引全量入口的消费者（core + edit 子路径）声明 checkbox 编辑时编辑器可正常升级，
// 否则挂载永不升级的白板元素（无 shadow 不可交互的死编辑态，交叉审实抓）
import '../../../form/switch/index.js'
// type='multi-select' 列的默认编辑器走 oas-select multiple（浮层组件通道）——同理随能力包
// 闭合注册；oas-date-picker 仅经显式 editComponent 声明使用，与 oas-input 同惯例不预注册
import '../../../form/select/index.js'
/**
 * table 编辑能力包入口（ESM 子路径 `@oas-ui/ui/data/table/edit`）。
 *
 * import 即注册：本模块求值即把编辑能力 controller 工厂写入 table 能力注册表，
 * 后续构造的 <oas-table>（OASTableBase 遍历注册表注入）自动获得行内编辑能力。
 *
 * 自 v2.6.4 起默认入口（data/table/index）**不含**本能力：使用 `editable`/`actions`
 * 时需显式 import 本模块（否则配置静默失效并 dev 告警一次，见 oas-table.ts 的 warnEditNotImported）。
 * 全量入口（@oas-ui/ui）与 CDN 数据族包显式包含本能力；旧别名 `data/table/core` 已于
 * v2.6.5 移除（见 docs/deprecations.md），迁移路径统一为默认入口 `data/table`。
 */
/** 幂等注册编辑能力；`@oas-ui/ui` 全量入口显式调用，保证打包时不被 tree-shaking 丢弃 */
export function registerTableEditCapability(): void {
  registerTableCapability('edit', (host) => createEditController(host as HTMLElement & TableEditHost))
}

registerTableEditCapability()

export { TableEditController, createEditController }
export type { TableEditHost }
export type { TableColumn, EditOption } from '../oas-table.js'
export type { TableEditCapability } from '../oas-table.js'
