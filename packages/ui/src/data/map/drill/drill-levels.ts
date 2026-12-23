/**
 * map 钻取编排纯函数模块（内部模块，不进公开 API）。
 *
 * 契约：零 DOM、零组件依赖——层级栈条目的构造与回跳索引夹取在 SSR / 单测 / 组件三路径
 * 同一份实现；display-name 解析与 oas-map 的 regionNameOf 同口径（properties.name 非空
 * 字符串优先 → 区域键值），但不引入组件依赖以便纯函数单测直测。
 */
import type { GeoFeatureCollection } from '../map-geometry.js'
import type { MapValues } from '../oas-map.js'

/** 层级栈条目：栈底为根层（key = null），下钻逐级压栈 */
export interface DrillLevel {
  /** 进入该层所点的区域键（根层恒 null） */
  key: string | null
  /** 面包屑显示名（properties.name 优先 → key；根层由组件渲染时实时走 i18n，此字段不存） */
  label: string
  /** 进入该层的 feature.properties 原始引用（loadLevel 实参回放） */
  properties: Record<string, unknown> | null
  /** 该层边界数据（缓存引用，回跳免重复 loadLevel） */
  geojson: GeoFeatureCollection
  /** 该层数值映射（换级时组件重置为 null，宿主按需再注入） */
  values: MapValues | null
}

/**
 * 区域显示名：properties.name 非空字符串优先 → 区域键 → 空串（调用方兜底 i18n）。
 * 与 oas-map 的 regionNameOf 同口径但物理隔离（drill 链不为此拉组件模块）。
 */
export function regionLabelOf(properties: Record<string, unknown> | null, key: string | null): string {
  const name = properties?.name
  if (typeof name === 'string' && name.trim() !== '') return name
  if (key !== null && key !== '') return key
  return ''
}

/** 构造根层条目（栈底）：显示名由组件渲染时实时走 i18n，不入栈条目 */
export function rootLevel(geojson: GeoFeatureCollection, values: MapValues | null): DrillLevel {
  return { key: null, label: '', properties: null, geojson, values }
}

/** 构造下钻层条目：label 从 properties / key 解析，仍为空时回退 rootLabel（面包屑不给空名） */
export function childLevel(
  key: string,
  properties: Record<string, unknown> | null,
  geojson: GeoFeatureCollection,
  values: MapValues | null,
  rootLabel = '',
): DrillLevel {
  const label = regionLabelOf(properties, key) || rootLabel
  return { key, label, properties, geojson, values }
}

/**
 * 面包屑回跳目标索引夹取：合法 [0, depth-1]；非整数 / 非有限 / 越界 → depth-1（上一级）。
 * depth <= 0（无栈）返回 0（调用方在栈空时不消费）。
 */
export function clampJumpIndex(index: number, depth: number): number {
  if (!Number.isInteger(index) || depth <= 0) return Math.max(0, depth - 1)
  return Math.min(depth - 1, Math.max(0, index))
}
