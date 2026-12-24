import { registerDefaultMessages } from '@oas-ui/i18n/registry'
// data 域切片：按需链只携带 jsonViewer 域键，不携带 data 全量聚合片（覆盖性由
// i18n-entry-registration 静态测试与 scripts/i18n/gen-slices.mjs 域映射共同守卫）
import { jsonViewerMessages } from '@oas-ui/i18n/slices/data/jsonViewer'
registerDefaultMessages(jsonViewerMessages)
import { OASJsonViewer } from './oas-json-viewer.js'
import {
  buildJsonTree,
  collectAncestorPaths,
  encodeJsonPath,
  flattenVisible,
  parseJsonPath,
  searchJson,
  serializeJson,
  serializeValue,
} from './json-model.js'
import type { JsonKind, JsonNode, JsonRow, JsonValue } from './json-model.js'

if (!customElements.get('oas-json-viewer')) {
  customElements.define('oas-json-viewer', OASJsonViewer)
}

export {
  OASJsonViewer,
  buildJsonTree,
  collectAncestorPaths,
  encodeJsonPath,
  flattenVisible,
  parseJsonPath,
  searchJson,
  serializeJson,
  serializeValue,
}
export type { JsonKind, JsonNode, JsonRow, JsonValue }
export type {
  JsonViewerToggleDetail,
  JsonViewerExpandedChangeDetail,
  JsonViewerSearchChangeDetail,
  JsonViewerParseErrorDetail,
  JsonViewerCopyDetail,
} from './oas-json-viewer.js'
