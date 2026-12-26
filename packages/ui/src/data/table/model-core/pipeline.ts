/**
 * 行模型管道入口（computeRowModel）实现叶子。
 *
 * 从 model-core/index.ts 逐字迁出：index.ts 作为 vite 入口若持有本地函数体，任何只为 computeRowModel
 * 而来的消费者都会把整份 index.js 桶（19 名 re-export 样板）一并拉进按需链（data/table/model）。
 * 实现独立为纯叶子后，index.ts 只保留再导出，rolldown 将消费者 import 直达各实现叶子。
 * 本模块只依赖同目录 ./xxx.js 纯函数模块，零 DOM / 零副作用 / 零外部依赖。
 */
import { buildFlat } from './group.js'
import { computeDisplayRoots } from './paginate.js'
import { visibleFlat } from './visible.js'
import type { RowModelInput, RowModelResult } from './types.js'

/** 模块级只读空集合（expanded / collapsedGroups 缺省值） */
const EMPTY_SET: ReadonlySet<string> = new Set()

/**
 * 行模型管道入口：过滤 → 排序 → 分页切片 → 分组 → 展平 → 可见集，一次算齐全部派生值。
 *
 * - `serverModel: true`：本地过滤与本地排序整体跳过（服务端已按当前条件返回当前页
 *   切片，data 原样透传）；分页切片仍由调用方输入描述（外部分页口径）。
 * - `pagination.total` 在场 = 外部分页口径：data 即当前页切片，只排序不切片，
 *   total 直通输出；缺省 = 内部切片模式。
 * - 纯函数：不改写入参（data / filters / sorters 等均不被修改），无 DOM 副作用；
 *   超页钳制只产出 `clampedCurrent` / `clamped` 建议值。
 */
export function computeRowModel<T extends Record<string, unknown>>(input: RowModelInput<T>): RowModelResult<T> {
  const serverModel = input.serverModel === true
  // server「全有或全无」：排序/过滤输入整体作废（与组件 renderSorts / 过滤跳过同口径）
  const sorts = serverModel ? [] : (input.sorters ?? [])
  const filters = serverModel ? {} : (input.filters ?? {})
  const rowKey = input.rowKey ?? 'key'
  const groupBy = input.grouping?.by ?? ''
  const display = computeDisplayRoots<T>({
    data: input.data,
    columns: input.columns,
    filterValues: filters,
    sorts,
    pagination: input.pagination ?? null,
    serverModel,
  })
  const flat = buildFlat(display.pageRows as Array<Record<string, unknown>>, input.columns, {
    sorts,
    rowKey,
    groupBy,
    groupEmptyLabel: input.groupEmptyLabel,
  })
  const visible = visibleFlat(flat, input.expanded ?? EMPTY_SET, rowKey, input.collapsedGroups ?? EMPTY_SET)
  return {
    roots: display.roots,
    fullRoots: display.fullRoots,
    pageRows: display.pageRows,
    total: display.total,
    pageSize: display.pageSize,
    pageCount: display.pageCount,
    clampedCurrent: display.clampedCurrent,
    clamped: display.clamped,
    flat,
    visible,
  }
}
