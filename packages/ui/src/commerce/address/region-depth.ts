import type { AddressRegion } from './oas-address.js'

/**
 * 区划数据深度（纯函数，独立可测）。
 *
 * 为什么单独抽出来：组件的 `regions` 走 attribute 通道（`JSON.stringify` 序列化），
 * 循环引用在序列化时就会抛错被拦下，所以组件内部的环守卫分支**永远走不到**——
 * 之前它既无测试覆盖、又无法通过公开 API 触发，等于一段没有证明的防御代码。
 * 抽成纯函数后可以直接喂环引用对象验证语义，同时保留组件侧的防御（属性通道将来若
 * 改成直传对象，守卫仍在）。
 *
 * 语义：
 * - **环**：同一分支祖先链上重复出现的节点按「深度 1」处理，并回调 `onCycle`（每层只回调一次）
 * - 返回值是**真实深度**（不截断）——截断与告警由调用方负责
 */
export function regionDepthOf(nodes: readonly AddressRegion[], onCycle?: () => void): number {
  const walk = (list: readonly AddressRegion[], ancestors: Set<AddressRegion>): number => {
    let max = 0
    for (const node of list) {
      if (ancestors.has(node)) {
        // 环边不贡献深度：自引用节点深度记 1（而不是 2），两节点互指记 2
        onCycle?.()
        continue
      }
      ancestors.add(node)
      const child = node.children?.length ? walk(node.children, ancestors) : 0
      ancestors.delete(node)
      max = Math.max(max, 1 + child)
    }
    return max
  }
  return walk(nodes, new Set())
}
