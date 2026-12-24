import { registerDefaultMessages } from '@oas-ui/i18n/registry'
// data 域切片：按需链只携带 diffViewer 域键，不携带 data 全量聚合片（覆盖性由
// i18n-entry-registration 静态测试与 scripts/i18n/gen-slices.mjs 域映射共同守卫）
import { diffViewerMessages } from '@oas-ui/i18n/slices/data/diffViewer'
registerDefaultMessages(diffViewerMessages)
import { OASDiffViewer } from './oas-diff-viewer.js'
import {
  buildDiffRows,
  buildSplitRows,
  diffLines,
  inlineSegments,
  layoutRows,
  layoutSplitRows,
  splitLines,
} from './diff-model.js'
import type {
  DiffFoldRow,
  DiffHunk,
  DiffLayout,
  DiffLine,
  DiffLineRow,
  DiffOp,
  DiffSegment,
  DiffStats,
  SplitLayout,
  SplitLineRow,
  SplitRow,
} from './diff-model.js'

if (!customElements.get('oas-diff-viewer')) {
  customElements.define('oas-diff-viewer', OASDiffViewer)
}

export {
  OASDiffViewer,
  buildDiffRows,
  buildSplitRows,
  diffLines,
  inlineSegments,
  layoutRows,
  layoutSplitRows,
  splitLines,
}
export type {
  DiffFoldRow,
  DiffHunk,
  DiffLayout,
  DiffLine,
  DiffLineRow,
  DiffOp,
  DiffSegment,
  DiffStats,
  SplitLayout,
  SplitLineRow,
  SplitRow,
}
export type { DiffViewerChangeDetail, DiffViewerHunkToggleDetail } from './oas-diff-viewer.js'
