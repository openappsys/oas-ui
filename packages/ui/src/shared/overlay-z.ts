/**
 * 显式浮层层级注册表。
 *
 * 背景：浮层层级协调（shared/overlay-portal 的 getActiveOverlayMaxZ）此前只能统计两类层——
 * portal 宿主（mountOverlayPortal 记账）与可见 modal/drawer 的固定选择器扫描。原生 shadow
 * 内自持 fixed 层的组件（如 floating-panel 的 frame）与不走共享 portal 设施的自建 append-to
 * 宿主不入账：这类层内打开的下拉（select 等 portal 浮层）会被面板盖住——层级协调看不见它们。
 *
 * 本注册表提供第三条入账通道：浮层组件在打开/置前时显式登记自己的层级根元素（portal 宿主
 * 或 fixed 浮层根），关闭/断连/会话销毁时注销。查询零 DOM 全树扫描（无 querySelectorAll），
 * 嵌套 shadow 内的组件同样可登记（owner/el 的 closest 沿宿主链上溯，modal 归属判定跨树可达）。
 *
 * 值语义：登记只存元素引用，z-index 在查询时按 computed 实时解析——置前/落回等层级翻转
 * 无需额外通知，重新注册（重注册即刷新 owner 归属）仅用于明确的生命周期节点。
 */

import { closestLogicalOverlay, isWithinLogicalSubtree } from '@oas-ui/core/config-context'

interface OverlayLayerEntry {
  /** 层级根元素：portal 宿主或 fixed 浮层根 */
  el: HTMLElement
  /** 所属组件元素（层级归属判定 / exclude / modal 归属判定用；可空） */
  owner: HTMLElement | null
  /** 登记代次：同元素重注册递增，注销句柄仅能删除自己登记的那一代（防旧句柄误删新登记） */
  gen: number
}

/** 活跃浮层层登记（模块级账本；注销即移除，无过期条目） */
const layers = new Set<OverlayLayerEntry>()

/** 可见 modal 归属选择器：与 overlay-portal 的层级协调同口径（modal 是最高档） */
const VISIBLE_MODAL_SELECTOR = 'oas-modal[visible]'

/** 注册一个活跃浮层层元素（portal 宿主或 fixed 浮层根），返回幂等注销函数 */
export function registerOverlayLayer(el: HTMLElement, owner?: HTMLElement): () => void {
  // 同一元素重复注册：复用既有条目并刷新 owner 归属（重注册即刷新），代次递增——
  // 旧注销句柄失效（只能删除自己登记的那一代），重注册后的清理职责移交新句柄
  let entry: OverlayLayerEntry | null = null
  for (const existing of layers) {
    if (existing.el === el) {
      entry = existing
      break
    }
  }
  let myGen: number
  if (entry) {
    entry.owner = owner ?? null
    entry.gen += 1
    myGen = entry.gen
  } else {
    entry = { el, owner: owner ?? null, gen: 1 }
    myGen = 1
    layers.add(entry)
  }
  const registered = entry
  let released = false
  return () => {
    if (released) return
    released = true
    // 仅当前代可删除：旧代句柄对重注册后的新登记零作用（幂等 no-op 不误删）
    if (registered.gen === myGen) layers.delete(registered)
  }
}

/**
 * 查询已注册活跃层的最大数值 z-index。
 *
 * - z-index 按各层 computed 实时解析（整数）；NaN/非有限跳过，全不可解析返回 NaN
 *   （调用方按「无可比层」处理，回落确定性档位公式）。
 * - exclude：调用方组件元素——`el` 或 `owner` 落在其**逻辑子树**内（物理父链 + portal
 *   宿主锚点跳回 owner + shadow 宿主跨界，见 core 的 isWithinLogicalSubtree）的登记层
 *   跳过（不抬高自己，也不盖住自己内容里——含经桥接出去的——正打开的浮层）。
 * - ignoreWithinVisibleModal：`el` 或 `owner` 沿**逻辑祖先链**命中 `oas-modal[visible]`
 *   的登记层跳过（drawer 等低档浮层不得被 modal 档位反向抬升，与 overlay-portal 同口径）。
 * - SSR 渲染段 / 无 computed 能力：返回 NaN。
 */
export function getRegisteredOverlayMaxZ(exclude?: Element, options?: { ignoreWithinVisibleModal?: boolean }): number {
  if (typeof document === 'undefined' || typeof getComputedStyle !== 'function') return NaN
  // SSR 渲染段同样按 NaN 处理：渲染 shim 提供 document 但标记 __OAS_SSR__，不应触碰其 DOM
  if (typeof window !== 'undefined' && (window as Window & { __OAS_SSR__?: boolean }).__OAS_SSR__ === true) {
    return NaN
  }
  let maxZ = NaN
  for (const { el, owner } of layers) {
    // exclude / modal 归属走逻辑子树（物理父链 + portal 宿主锚点跳回 owner + shadow 宿主跨界）：
    // portal 桥接断物理链后，`contains`/`closest` 把「modal 自己内容里（经桥接）打开的浮层」
    // 误判为外部高层——modal 自抬盖住自己内容（遮罩自抬缺陷）。逻辑链判定两类场景都归真。
    if (exclude != null && (isWithinLogicalSubtree(el, exclude) || isWithinLogicalSubtree(owner, exclude))) {
      continue
    }
    if (options?.ignoreWithinVisibleModal) {
      if (closestLogicalOverlay(owner, VISIBLE_MODAL_SELECTOR) != null) continue
      if (closestLogicalOverlay(el, VISIBLE_MODAL_SELECTOR) != null) continue
    }
    const z = Number.parseInt(getComputedStyle(el).zIndex, 10)
    if (Number.isFinite(z) && (Number.isNaN(maxZ) || z > maxZ)) maxZ = z
  }
  return maxZ
}

/**
 * 解析浮层挂载目标：未激活或未指定选择器返回 null；'body' 返回 document.body；
 * 其余按选择器查询（未命中/非法选择器静默返回 null；SSR 返回 null）。
 *
 * modal / drawer 的 append-to 通道共用此函数（二者曾各自内联同一段
 * `!sel || !active` + `'body' → body` + `querySelector` 协议，孪生判定收敛到单一真源）：
 * `active` 传显隐属性判定（modal/drawer 为 `hasAttr('visible')`），未激活即不解析——
 * 与「关闭态不落 portal 宿主、缺省原位」的浮层家族约定一致。
 */
export function resolveOverlayPortalTarget(appendTo: string, active: boolean): HTMLElement | null {
  if (!active) return null
  const sel = appendTo.trim()
  if (!sel) return null
  if (typeof document === 'undefined') return null
  if (sel === 'body') return document.body
  try {
    return document.querySelector(sel) as HTMLElement | null
  } catch {
    return null
  }
}
