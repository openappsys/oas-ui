import { closestLogicalOverlay, isWithinLogicalSubtree } from '@oas-ui/core/config-context'

/** 顶层宿主标记选择器（与 overlay-portal 的 `data-oas-top-layer-host` 约定一致） */
const TOP_LAYER_HOST_SELECTOR = '[data-oas-top-layer-host]'

/**
 * 嵌套浮层归属：owner 位于某个打开的顶层宿主（`<dialog data-oas-top-layer-host>` 或
 * `<div popover="manual" data-oas-top-layer-host>`）逻辑子树内时，优先返回该宿主元素——
 * 原生 `showModal()` 会把顶层外的普通 body 节点整体 inert，嵌套下拉/tooltip/popover
 * 若仍挂 body 将被浏览器原生屏蔽（不可见不可点）。打开态真源：dialog 看 `open`，
 * 非模态 popover 看 `:popover-open`。沿逻辑祖先链（含 ShadowRoot.host 与 portal 锚点跳转）
 * 取最近的打开顶层宿主。
 */
function topLayerPortalTarget(owner: HTMLElement): HTMLElement | null {
  const host = closestLogicalOverlay(owner, TOP_LAYER_HOST_SELECTOR)
  if (!host) return null
  const dialog = host as HTMLDialogElement
  if (typeof dialog.open === 'boolean') {
    if (!dialog.open) return null
  } else if (host.getAttribute('popover') === 'manual') {
    try {
      if (!host.matches(':popover-open')) return null
    } catch {
      // 选择器引擎不支持该伪类时按打开态处理（happy-dom 回退）
    }
  }
  return host as HTMLElement
}

/**
 * 浮层 Fullscreen 适配（portal 挂载目标的全屏感知）。
 *
 * 背景：portal-by-default 把面板挂进 body 级宿主，而浏览器全屏（Fullscreen API）只渲染
 * 全屏元素子树——全屏期间子树外的内容全部不可见。owner 在全屏子树内时，挂到 body 的浮层
 * 直接「消失」（宿主被渲染屏蔽）；owner 在子树外时，浏览器本就屏蔽 owner（浮层同样不可见），
 * 但若仍挂入全屏元素，退出全屏后会得到「页外幽灵浮层」突然盖住页面内容。
 *
 * 适配口径（PRD 浮层宿主表面适配①）：
 * - 仅当 owner 在全屏元素**逻辑子树**内（`isWithinLogicalSubtree`，跨 ShadowRoot.host 与
 *   portal 锚点链判定不失真）才挂入全屏元素；否则回落 `document.body`。
 * - 全屏元素即 owner 自身（`fs === owner`）时挂 owner 自身 shadow：挂 owner light DOM 会被
 *   「无默认 slot 的自定义元素 shadow」整个吞掉不渲染，且 `:scope > *` 桥接会把宿主自身
 *   也命中（`host.appendChild(host)` 抛 DOMException）；owner 无 shadowRoot 时才回落 owner。
 * - 显式 target（`append-to` / 自定义容器）尊重调用方，不做全屏劫持。
 * - 动态迁移：`fullscreenchange` 时对「未显式传 target」的活跃会话按新全屏状态无损迁移
 *   （`session.retarget` 移动宿主、不销毁会话），共享监听见 overlay-portal.ts。
 *
 * SSR 安全：模块顶层不触碰 window/document；读取全部经由参数与守卫判定，
 * 无 Fullscreen API 能力的环境（happy-dom / 旧引擎）按无全屏处理，回落 body。
 */

/**
 * 读当前全屏元素：标准 `fullscreenElement`，Safari 旧版经 `webkitFullscreenElement` 兜底。
 *
 * 元素判定按所属 realm：iframe 场景传入的 doc 其元素来自别的 realm，全局
 * `instanceof HTMLElement` 对跨 realm 元素恒 false（误判为无全屏）——优先用
 * `doc.defaultView.HTMLElement` 判定，既兼容跨 realm 又排除 SVG（SVGSVGElement 不在
 * HTMLElement 链上，SVG 全屏时按无全屏处理，不在 SVG 内挂 portal 宿主）。无
 * defaultView 的极端环境（SSR shim / 裸 Node 桩）退回 nodeType + DOM 接口结构判定。
 */
export function getFullscreenElement(doc?: Document): HTMLElement | null {
  const d = doc ?? (typeof document !== 'undefined' ? document : undefined)
  if (!d) return null
  const raw: Element | null | undefined =
    d.fullscreenElement ?? (d as Document & { webkitFullscreenElement?: Element | null }).webkitFullscreenElement
  if (raw == null) return null
  const realmHTMLElement = d.defaultView?.HTMLElement
  if (realmHTMLElement) return raw instanceof realmHTMLElement ? raw : null
  return raw.nodeType === 1 && typeof (raw as Element).getBoundingClientRect === 'function'
    ? (raw as HTMLElement)
    : null
}

/**
 * portal 缺省挂载目标：owner 在全屏元素逻辑子树内 → 全屏元素（浮层跟随全屏可见）；
 * 全屏元素即 owner 自身 → owner.shadowRoot（无 shadowRoot 的普通元素回落 owner 自身，
 * 见上「适配口径」）；否则 `document.body`（含 owner 在全屏子树外——挂入 fs 会在退出全屏后
 * 产生页外幽灵浮层）。返回 ShadowRoot 时宿主 `parentElement` 为 null、`parentNode` 为该
 * ShadowRoot。`doc` 供测试/多文档环境注入；缺省取 owner 所在 document。
 */
export function resolveDefaultPortalTarget(owner: HTMLElement, doc?: Document): HTMLElement | ShadowRoot {
  const d = doc ?? owner.ownerDocument
  if (!d) return owner
  // 顶层宿主归属优先于全屏：dialog 即使在全屏元素子树内也在 top layer，挂回全屏元素
  // 会落到 dialog 外被原生模态 inert 屏蔽
  const topLayer = topLayerPortalTarget(owner)
  if (topLayer) return topLayer
  const fs = getFullscreenElement(d)
  if (fs && fs !== d.body && isWithinLogicalSubtree(owner, fs)) {
    if (fs === owner) return owner.shadowRoot ?? owner
    return fs
  }
  return d.body
}
