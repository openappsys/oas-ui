/**
 * 排序变换段（纯函数）：排序状态解析 + 类型感知比较器。
 *
 * 与组件 `oas-table.ts` 的 `resolveSorts` / `compareRows` / `codePointCompare` /
 * `columnTypeMap` 单一真相源：组件侧为薄壳（读属性 / 列 → 调用本模块），语义逐字节一致。
 * 零 DOM 依赖。
 */
import { flattenLeaves } from './filter.js'
import type { DataColumn, SortDirection, SortState } from './types.js'

/** `resolveSorts` 的属性输入形态：三个属性字符串原样传入（缺省传空串） */
export interface SortAttrs {
  /** `sort-key` 属性原值 */
  sortKey: string
  /** `sort-order` 属性原值（只认 'asc' / 'desc'，其余视为未排序） */
  sortOrder: string
  /** `multi-sort` 属性原值（JSON 数组 `[ { key, order } ]`；非法值忽略并回落单列） */
  multiSort: string
}

/**
 * 解析当前排序状态：`multi-sort` 在场时优先（JSON 数组，逐项校验 key 为 string、
 * order 为 asc/desc，非法项剔除）；JSON 非法回落单列。无 multi-sort 时回退单列
 * sort-key / sort-order（向后兼容）。返回数组按优先级排序（先比较首个，相等再比较次个）。
 */
export function resolveSorts(attrs: SortAttrs): SortState[] {
  const raw = attrs.multiSort
  if (raw) {
    try {
      const arr = JSON.parse(raw) as Array<{ key: string; order?: SortDirection }>
      const out = (Array.isArray(arr) ? arr : [])
        .filter(
          (s): s is { key: string; order: 'asc' | 'desc' } =>
            !!s && typeof s.key === 'string' && (s.order === 'asc' || s.order === 'desc'),
        )
        .map((s): SortState => ({ key: s.key, order: s.order }))
      return out
    } catch {
      /* 非法 multi-sort 忽略，回退单列 */
    }
  }
  const key = attrs.sortKey
  const order = attrs.sortOrder as SortDirection
  return key && (order === 'asc' || order === 'desc') ? [{ key, order }] : []
}

/** key → 列 type 映射（排序比较器热路径外提：避免每次比较都全树走查叶子列） */
export function columnTypeMap(columns: DataColumn[] | undefined): Map<string, DataColumnTypeOrUndefined> {
  const map = new Map<string, DataColumnTypeOrUndefined>()
  if (!columns) return map
  for (const c of flattenLeaves(columns)) map.set(c.key, c.type)
  return map
}

/** 列级自定义比较器签名（契约定义居 types.ts——ColumnSorter；此处 re-export 保持出口稳定） */
export type { ColumnSorter } from './types.js'
import type { ColumnSorter } from './types.js'

type DataColumnTypeOrUndefined = DataColumn['type']

/**
 * key → 列 sorter 映射（与 columnTypeMap 同款热路径外提；仅收函数形态，
 * 非函数 sorter / 缺列不进映射）。sorter 在场的列由 compareRows 完全接管，
 * 内建类型感知比较器不参与。
 */
export function columnSorterMap(columns: DataColumn[] | undefined): Map<string, ColumnSorter> {
  const map = new Map<string, ColumnSorter>()
  if (!columns) return map
  for (const c of flattenLeaves(columns)) {
    if (typeof c.sorter === 'function') map.set(c.key, c.sorter)
  }
  return map
}

/** 字符串码点确定性比较（不依赖宿主 locale） */
export function codePointCompare(av: unknown, bv: unknown): number {
  const sa = String(av ?? '')
  const sb = String(bv ?? '')
  return sa < sb ? -1 : sa > sb ? 1 : 0
}

/**
 * sorter 抛错告警去重（模块级：同 key 整进程只警告一次；无 DOM 依赖） */
const sorterWarned = new Set<string>()

/** 测试专用：重置 sorter 告警去重（复审 M-9：模块级去重会让 warn 断言依赖执行顺序） */
export function resetColumnSorterWarnDedup(): void {
  sorterWarned.clear()
}

/**
 * 行排序（I3）：带 sorter 抛错整列降级的排序会话——生产路径（buildFlat / 分页排序）
 * 统一经此入口。
 *
 * 语义：无 sorter 列时一次 `sort` 即完成；sorter 列在场的排序若比较器抛错，**抛错列
 * 整列降级为内建类型感知比较器并整体重排序**（逐轮至多 sorterMap.size 轮）。
 * 为什么整体重跑而不是「首次抛错后剩余比较走内建」：sort 抛错前已发生的 sorter 比较
 * 已把部分不等值对按 sorter 序落位，剩余比较切内建会产出「半 sorter 半内建」的混合序
 * ——传递性仍被破坏（实测 b,a,boom,c,d 这类既非码点序也非 sorter 序的输出）；重跑后
 * 降级列的不等值对全部走内建、其余列保持纯 sorter 序，严格弱序成立，跨引擎确定。
 * 等值对的重跑顺序不承诺稳定（拋錯即异常路径，弱序正确性不受影响）。
 */
export function sortRows<T extends Record<string, unknown>>(
  list: T[],
  sorts: SortState[],
  typeMap: Map<string, DataColumnTypeOrUndefined>,
  sorterMap?: Map<string, ColumnSorter>,
): void {
  if (sorts.length === 0) return
  if (!sorterMap || sorterMap.size === 0) {
    // 纯内建路径（无 sorter 列）：零容错开销
    list.sort((a, b) => compareRows(a, b, sorts, typeMap))
    return
  }
  const poisoned = new Set<string>()
  for (;;) {
    let threwKey: string | null = null
    try {
      list.sort((a, b) => {
        for (const { key, order } of sorts) {
          if (!order) continue
          const sorter = poisoned.has(key) ? undefined : sorterMap.get(key)
          let cmp: number
          if (sorter) {
            try {
              cmp = sorter(a, b)
            } catch (err) {
              threwKey = key
              throw err // 传播中断本轮 sort（外层捕获 → 整列降级 → 重跑）
            }
            // Number.isNaN 防御：比较器返回 NaN 会破坏 sort 的序语义，归零视为相等
            if (Number.isNaN(cmp)) cmp = 0
          } else {
            cmp = builtInCompare(a[key], b[key], typeMap.get(key))
          }
          if (cmp !== 0) return order === 'asc' ? cmp : -cmp
        }
        return 0
      })
    } catch (err) {
      // 本轮因 sorter 抛错中断（threwKey 已记录）：整列降级后重跑；
      // 非 sorter 异常（内建比较遇 Symbol/BigInt、脏数据 toString 抛错等）不得吞——
      // 原样外抛（复审 I-2：吞掉会返回半排序数组且无任何告警）
      if (threwKey === null) throw err
    }
    if (threwKey === null) return // 本轮无抛错：排序完成
    poisoned.add(threwKey)
    if (!sorterWarned.has(threwKey)) {
      sorterWarned.add(threwKey)
      console.warn(
        `[oas-table] 列 "${threwKey}" 的 sorter 抛错：该列已整列降级为内建比较器（本轮排序重跑） —`,
        sorterMap.get(threwKey),
      )
    }
  }
}

/**
 * 排序比较器：按 sorts 数组逐级比较，数字按数值、其余按字符串码点确定性比较。
 * type 数值类列（number/currency/progress/rate）无论原始形态按数值序、date 按时间序
 *（解析失败回落码点）；不依赖宿主 locale（localeCompare 无显式 locale 时跨环境排序
 * 结果不同，导致跨环境行为不一致）；语言感知排序（如中文拼音）由列级 `sorter` 自定义
 * 比较器承担——sorter 在场的列**完全接管**（含 multi-sort 次级键），方向（asc/desc）
 * 仍由排序状态控制。
 * sorter 抛错（I3）：本函数为**单对比较**纯函数面——poison 集合（可选）中已降级的列
 * 走内建；新抛错的列写入 poison 并警告一次（同列去重）。生产排序请用 sortRows
 * （整体重跑保证严格弱序）；直接用本函数逐对排序且 sorter 抛错时，混合序风险自负。
 */
export function compareRows(
  a: Record<string, unknown>,
  b: Record<string, unknown>,
  sorts: SortState[],
  typeMap: Map<string, DataColumnTypeOrUndefined>,
  sorterMap?: Map<string, ColumnSorter>,
  poisoned?: Set<string>,
): number {
  for (const { key, order } of sorts) {
    if (!order) continue
    // 已降级列：直接走内建类型感知比较器（poison 不再尝试 sorter）
    const sorter = poisoned?.has(key) ? undefined : sorterMap?.get(key)
    let cmp: number
    if (sorter) {
      try {
        cmp = sorter(a, b)
      } catch {
        poisoned?.add(key)
        cmp = builtInCompare(a[key], b[key], typeMap.get(key))
        if (!sorterWarned.has(key)) {
          sorterWarned.add(key)
          console.warn(`[oas-table] 列 "${key}" 的 sorter 抛错：已降级为内建比较器（排序请走 sortRows） —`, sorter)
        }
      }
      // Number.isNaN 防御：比较器返回 NaN 会破坏 sort 的序语义，归零视为相等
      if (Number.isNaN(cmp)) cmp = 0
    } else {
      cmp = builtInCompare(a[key], b[key], typeMap.get(key))
    }
    if (cmp !== 0) return order === 'asc' ? cmp : -cmp
  }
  return 0
}

/** 内建类型感知单列比较（type 数值/时间/码点；compareRows 的 sorter 降级回退与常规路径共用） */
function builtInCompare(av: unknown, bv: unknown, type: DataColumnTypeOrUndefined | undefined): number {
  if (type === 'number' || type === 'currency' || type === 'progress' || type === 'rate') {
    // 数值类型列：按数值序比较（原始形态为数字或数字字符串）；null/空串/非数字回落码点
    const an = av === null || av === undefined || av === '' ? NaN : Number(av)
    const bn = bv === null || bv === undefined || bv === '' ? NaN : Number(bv)
    return Number.isFinite(an) && Number.isFinite(bn) ? an - bn : codePointCompare(av, bv)
  }
  if (type === 'date') {
    // date 列：时间序（时间戳/ISO 串）；解析失败回落码点
    const ad = av === null || av === undefined || av === '' ? NaN : new Date(av as string | number).getTime()
    const bd = bv === null || bv === undefined || bv === '' ? NaN : new Date(bv as string | number).getTime()
    return Number.isNaN(ad) || Number.isNaN(bd) ? codePointCompare(av, bv) : ad - bd
  }
  if (typeof av === 'number' && typeof bv === 'number') return av - bv
  return codePointCompare(av, bv)
}
