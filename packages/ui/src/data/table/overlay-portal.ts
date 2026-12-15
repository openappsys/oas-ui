import { mountOverlayPortal, type OverlayPortalSession } from '../../shared/overlay-portal.js'
import type { OASTableBase } from './oas-table.js'

/**
 * table 浮层 portal 会话挂载状态机（过滤面板与单元格浮层共用）。
 *
 * 表格的过滤弹层与单元格溢出浮层默认走 portal（fixed 包含块免疫），`portal="off"`
 * 回退原位。本 helper 收敛两者的会话接线：
 * - `el` 为 null 或 `portal="off"`（大小写不敏感）：销毁既有会话并返回 null（回收）；
 * - 同一 portal 宿主仍包含目标节点：复用会话并刷新变量转发（宿主属性/主题可能已变）；
 * - 其余（异宿主或首挂）：销毁旧会话后重新挂载（宿主 shadow 重建后节点易主即走此路）。
 *
 * `OASTableBase` 仅以类型形式引入（portal 开关读取用宿主自身的 `getAttribute`），运行时
 * 零依赖宿主模块，避免双向循环 import。
 */
export function syncTableOverlayPortal(
  host: OASTableBase,
  style: string,
  name: 'table-filter' | 'table-tooltip',
  el: HTMLElement | null,
  existing: OverlayPortalSession | null,
): OverlayPortalSession | null {
  const portalOn = (host.getAttribute('portal') ?? 'on').trim().toLowerCase() !== 'off'
  if (!el || !portalOn) {
    existing?.destroy()
    return null
  }
  if (existing) {
    if (existing.host.shadowRoot?.contains(el)) {
      existing.forwardVars()
      return existing
    }
    existing.destroy()
  }
  return (
    mountOverlayPortal({
      component: name,
      style,
      panel: el,
      owner: host,
      zIndex: 'calc(var(--oas-z-index-base, 0) + 1000)',
      mirrorHostAttrs: ['dir'],
      inheritContext: true,
    }) ?? null
  )
}
