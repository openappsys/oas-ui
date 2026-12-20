/**
 * portal 事件溯源与桥接归属判定（零依赖叶子模块）。
 *
 * 职责收敛：桥接事件回传后，组件因历史断链在 `session.host` 与组件元素双挂同款回调——宿主处
 * 收到「已截断转发的原事件」（克隆沿 owner 逻辑链回传 owner 侧处理）应跳过，否则同一交互的
 * 回调双跑（如否决型 `before-close` 场景双发）。判定依据是「事件源是否落在桥接子树内」，与
 * 监听注册先后顺序完全无关（打开时插槽后置、运行中动态追加均正确）。
 *
 * 零 import、顶层零 DOM 访问、SSR 安全：本模块只承载状态与纯判定，宿主/宿主影子容器映射、
 * 桥接根登记、克隆溯源均由 `mountOverlayPortal` 生命周期对称登记/清理。
 *
 * 嵌套克隆溯源写入时**压平到根原事件**（`trackClone` 内部经 `getPortalOriginalEvent` 归一），
 * 任意深度嵌套 `getPortalOriginalEvent(cloneN) === 根原事件 C0`（O(1) 读取，无需递归）。
 */

/** 各会话实际搬入宿主 light DOM 的桥接根节点（来源归属判定的命中账本） */
const activeBridgedRoots = new WeakSet<Node>()

/** 宿主 → 实际承载 shadow 的元素（普通 div 形态二者相同；top-layer dialog 回退时为 surface） */
const hostToShadowHost = new WeakMap<HTMLElement, HTMLElement>()

/** 克隆 → 触发它的根原事件（嵌套转发写入时压平，O(1) 溯源） */
const portalOriginals = new WeakMap<Event, Event>()

/** 登记/解除桥接根节点（bridgeSlots 实际搬入与 destroy 还原时对称调用）@internal */
export function registerBridgedRoot(node: Node): void {
  activeBridgedRoots.add(node)
}

export function unregisterBridgedRoot(node: Node): void {
  activeBridgedRoots.delete(node)
}

/** 登记/解除 宿主 → 承载元素 映射（宿主构建与销毁/重建时对称调用）@internal */
export function registerHostPair(host: HTMLElement, shadowHost: HTMLElement): void {
  hostToShadowHost.set(host, shadowHost)
}

export function unregisterHostPair(host: HTMLElement): void {
  hostToShadowHost.delete(host)
}

/** 登记克隆溯源（写入时压平到根原事件）@internal */
export function trackClone(clone: Event, original: Event): void {
  portalOriginals.set(clone, getPortalOriginalEvent(original))
}

/**
 * 克隆溯源：返回触发该克隆的根原事件（非克隆、或原事件自身传入时返回自身）。
 * 供同一同步派发链内按「根原事件 + handler」去重（外点捕获等场景）。
 */
export function getPortalOriginalEvent(e: Event): Event {
  return portalOriginals.get(e) ?? e
}

/**
 * 事件源是否落在 `host` 的桥接子树内（宿主双绑定守卫的顺序无关判定）。
 *
 * 判定流程：
 * - 宿主处读取 `e.target`：面板/浮层内部控件（位于 `shadowHost.shadowRoot` 内）跨 shadow
 *   边界到达 `host` 时，`e.target` 已被引擎重定向为 `shadowHost`（普通 div 即 `host`）——
 *   这类事件与宿主自身事件不属于桥接子树，直接放行（返回 false）。
 * - 否则从 `target` 沿影子感知 parentNode（ShadowRoot 跳 host）上溯，至 `host` / `shadowHost`
 *   为止：途经任一桥接根（或自身）即返回 true。覆盖三类来源：① 裸 light 子树事件；② 桥接
 *   自定义元素 shadow 内部原生事件（happy-dom 无重定向时 target 为最内层源节点，经影子感知
 *   上溯命中桥接元素）；③ 嵌套 portal 内层克隆（`composedPath()` 在 shadowHost 前的前缀节点
 *   命中桥接根）。
 * - 上溯严格止步于 `host` / `shadowHost`，不会跨出本 portal 误判其他 portal 的节点。
 */
export function isPortalBridgedEvent(host: HTMLElement, e: Event): boolean {
  const shadowHost = hostToShadowHost.get(host)
  if (!shadowHost) return false
  const t = e.target as Node | null
  if (!t || t === host || t === shadowHost) return false
  let n: Node | null = t
  while (n && n !== host && n !== shadowHost) {
    if (activeBridgedRoots.has(n)) return true
    n = n.parentNode ?? (n instanceof ShadowRoot ? n.host : null)
  }
  // 嵌套克隆兜底：克隆的语义路径在 shadowHost 前的前缀节点命中桥接根（target 可能已被上层
  // 转发覆写为更上层的事件源，物理上溯不再穿过本层桥接根）
  const path = e.composedPath()
  const cut = path.indexOf(shadowHost)
  if (cut > 0) {
    for (let i = 0; i < cut; i++) {
      const p = path[i]
      if (p instanceof Node && activeBridgedRoots.has(p)) return true
    }
  }
  return false
}
