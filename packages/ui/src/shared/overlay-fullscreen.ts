import { isWithinLogicalSubtree } from '@oas-ui/core/config-context'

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
 * - 显式 target（`append-to` / 自定义容器）尊重调用方，不做全屏劫持。
 * - 动态迁移：`fullscreenchange` 时对「未显式传 target」的活跃会话按新全屏状态无损迁移
 *   （`session.retarget` 移动宿主、不销毁会话），共享监听见 overlay-portal.ts。
 *
 * SSR 安全：模块顶层不触碰 window/document；读取全部经由参数与 `instanceof` 守卫，
 * 无 Fullscreen API 能力的环境（happy-dom / 旧引擎）按无全屏处理，回落 body。
 */

/**
 * 读当前全屏元素：标准 `fullscreenElement`，Safari 旧版经 `webkitFullscreenElement` 兜底。
 * 全屏元素也可能是 SVG（`SVGSVGElement` 不在 HTMLElement 链上）——仅接受 HTMLElement，
 * SVG 全屏时按无全屏处理（返回 null，调用方回落 body，不在 SVG 内挂 portal 宿主）。
 */
export function getFullscreenElement(doc?: Document): HTMLElement | null {
  const d = doc ?? (typeof document !== 'undefined' ? document : undefined)
  if (!d) return null
  const raw: Element | null | undefined =
    d.fullscreenElement ?? (d as Document & { webkitFullscreenElement?: Element | null }).webkitFullscreenElement
  return raw instanceof HTMLElement ? raw : null
}

/**
 * portal 缺省挂载目标：owner 在全屏元素逻辑子树内 → 全屏元素（浮层跟随全屏可见）；
 * 否则 `document.body`（含 owner 在全屏子树外——挂入 fs 会在退出全屏后产生页外幽灵浮层）。
 * `doc` 供测试/多文档环境注入；缺省取 owner 所在 document。
 */
export function resolveDefaultPortalTarget(owner: HTMLElement, doc?: Document): HTMLElement {
  const d = doc ?? owner.ownerDocument
  if (!d) return owner
  const fs = getFullscreenElement(d)
  if (fs && fs !== d.body && isWithinLogicalSubtree(owner, fs)) return fs
  return d.body
}
