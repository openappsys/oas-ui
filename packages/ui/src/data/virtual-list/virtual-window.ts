/**
 * 定高虚拟窗口纯数学叶子（零 DOM / 零组件依赖）。
 *
 * 从 oas-virtual-list.ts 逐字迁出 VirtualWindow 与 computeVirtualWindow：table 等自绘虚拟滚动宿主只需窗口
 * 数学，不应因值导入组件模块而在 preserveModules 按需链里连带 OASVirtualList 组件类与样式。
 * oas-virtual-list.ts 原路径转发导出，公开子路径 data/virtual-list 契约不变。
 */
export interface VirtualWindow {
  start: number
  end: number
}

/**
 * 虚拟滚动窗口计算 —— 单一事实源，供 oas-virtual-list / table / tree 复用。
 *
 * 定高模型：scrollTop 决定首可见项，视口高度决定可见项数，buffer 做上下越界预渲染。
 */
export function computeVirtualWindow(
  scrollTop: number,
  viewport: number,
  itemHeight: number,
  count: number,
  buffer = 4,
): VirtualWindow {
  if (!count || count <= 0) return { start: 0, end: 0 }
  const vh = Math.max(0, Number.isFinite(viewport) ? viewport : 0)
  const ih = Math.max(1, Number.isFinite(itemHeight) ? itemHeight : 0)
  const buf = Math.max(0, Number.isFinite(buffer) ? buffer : 0)
  // 夹取 scrollTop 到有效滚动区间，避免窗口越界（start >= end）
  const rawTop = Math.max(0, Number.isFinite(scrollTop) ? scrollTop : 0)
  const top = Math.min(rawTop, Math.max(0, count * ih - vh))
  const start = Math.max(0, Math.floor(top / ih) - buf)
  const end = Math.min(count, Math.ceil((top + vh) / ih) + buf)
  return { start, end }
}
