/**
 * config-provider 上下文机制 —— core 提供"就近读取 + 变更通知"，不依赖 ui 组件。
 *
 * 约定：
 * - 组件用 OASElement.injectValue() / t() 读取注入值，内部委托到这里的查找逻辑
 * - 沿 DOM 祖先链（含跨 Shadow DOM 边界）找最近的 <oas-config-provider>
 * - 组件连接时订阅最近 provider 的变更回调（provider 属性变化 → 重跑 update()），断开时退订
 * - <oas-config-provider> 在属性变化时调用 notifyConfigProviders() 通知包裹的组件刷新
 */
export const CONFIG_PROVIDER_TAG = 'oas-config-provider'

/**
 * 跨 portal 上下文锚点：portal 宿主节点 → 原逻辑祖先（owner）。
 *
 * 浮层 portal（overlay-portal）把面板/slot 内容搬进 body 级宿主后，桥接子组件的物理
 * DOM 链与原 provider 断开——`findConfigProvider` 沿物理父链找不到 provider（全局禁用 /
 * locale / size 注入全部断链），桥接后动态挂载的组件更是连 provider 订阅都挂不上。
 * portal 挂载时把「宿主 → 所属组件元素」登记为锚点，查找时跳回原祖先链继续上溯，
 * 原链上的 provider 查找、变更通知（notifyConfigProviders → update()）全部照常生效。
 */
const contextAnchors = new WeakMap<Node, Node>()

/** 登记跨 portal 上下文锚点：node 的祖先链查找跳到 anchor 继续上溯（portal 挂载时调用） */
export function setConfigContextAnchor(node: Node, anchor: Node): void {
  contextAnchors.set(node, anchor)
}

/** 移除锚点登记（portal 销毁时调用；清除后查找回落物理 DOM 链） */
export function clearConfigContextAnchor(node: Node): void {
  contextAnchors.delete(node)
}

/**
 * 逻辑祖先链上溯的共享迭代：沿 parentNode / ShadowRoot.host 上溯，途经锚点登记节点
 * （如 portal 宿主）跳回原 owner 继续，visited 防环。visit 返回 true 即提前终止（整体返回 true）。
 */
function walkLogicalAncestors(el: Element, visit: (node: Element) => boolean): boolean {
  let node: Node | null = el
  const visited = new Set<Node>()
  while (node) {
    if (visited.has(node)) return false
    visited.add(node)
    if (node instanceof Element) {
      if (visit(node)) return true
      const anchor = contextAnchors.get(node)
      if (anchor) {
        node = anchor
        continue
      }
      node = node.parentNode
      continue
    }
    if (node instanceof ShadowRoot) {
      node = node.host
      continue
    }
    node = node.parentNode
  }
  return false
}

/**
 * 逻辑子树包含判定：el 是否落在 ancestor 的逻辑子树内。
 *
 * 与 `Element.contains` 的差异：物理链经 portal 宿主断链（`modal.contains(桥接select) === false`），
 * 本判定沿锚点跳回原 owner 继续（与 `findConfigProvider` 同一套锚点语义，visited 防环），
 * 跨 shadow / 跨 portal 的「内部子组件」归属判定不失真。层级协调（getActiveOverlayMaxZ 的
 * exclude 排除）用它替换物理 contains，避免「modal 把自己内容里正打开的下拉当外部高层」的
 * 遮罩自抬。
 */
export function isWithinLogicalSubtree(el: Element | null | undefined, ancestor: Element | null | undefined): boolean {
  if (!el || !ancestor) return false
  return walkLogicalAncestors(el, (node) => node === ancestor)
}

/**
 * 逻辑链最近匹配：沿 el 的逻辑祖先链（含自身，含 ShadowRoot.host 跨界、锚点跳转）找第一个
 * `matches(selector)` 的元素，未命中返回 null。`Element.closest` 的逻辑链版本——portal 桥接后
 * `select.closest('oas-modal[visible]')` 物理判定失真（桥接宿主不在 modal 子树），归属判定
 * （如 ignoreWithinVisibleModal）走本函数。
 */
export function closestLogicalOverlay(el: Element | null | undefined, selector: string): Element | null {
  if (!el) return null
  let hit: Element | null = null
  walkLogicalAncestors(el, (node) => {
    if (node.matches(selector)) {
      hit = node
      return true
    }
    return false
  })
  return hit
}

/** 沿祖先链（含 Shadow DOM 宿主、含锚点跳转）找最近的 config-provider，找不到返回 null */
export function findConfigProvider(el: Element): HTMLElement | null {
  let node: Node | null = el.parentNode
  // visited 防环：异常锚点配置（互相指 / 指自身）直接终止返回 null，不挂死
  const visited = new Set<Node>()
  while (node) {
    if (visited.has(node)) return null
    visited.add(node)
    if (node instanceof ShadowRoot) {
      node = node.host
      continue
    }
    if (node instanceof Element) {
      // 内层 provider 优先：桥接内容自带的 <oas-config-provider> 物理上更近，先于锚点命中
      if (node.tagName.toLowerCase() === CONFIG_PROVIDER_TAG) return node as HTMLElement
      const anchor = contextAnchors.get(node)
      if (anchor) {
        node = anchor
        continue
      }
      node = node.parentNode
      continue
    }
    node = node.parentNode
  }
  return null
}

const consumers = new WeakMap<HTMLElement, Set<() => void>>()

/** 订阅最近 config-provider 的变更（provider 属性变化时触发），返回取消订阅函数 */
export function subscribeConfigProvider(provider: HTMLElement, cb: () => void): () => void {
  let set = consumers.get(provider)
  if (!set) {
    set = new Set()
    consumers.set(provider, set)
  }
  set.add(cb)
  return () => {
    set.delete(cb)
    if (set.size === 0) consumers.delete(provider)
  }
}

/** config-provider 属性变化时通知其包裹的已订阅组件 */
export function notifyConfigProviders(provider: HTMLElement): void {
  const set = consumers.get(provider)
  if (!set) return
  for (const cb of [...set]) cb()
}

/**
 * 读取最近 config-provider 的 `config` JSON 中 `[tag][key]` 的注入值。
 *
 * - 沿祖先链（含 Shadow DOM）找最近的 <oas-config-provider>
 * - 解析其 `config` 属性（JSON：`{"oas-button":{"variant":"outlined"}}`）
 * - 返回 `config[tag][key]`；无 provider / 无 config / 无该键 / 非法 JSON 一律 undefined
 * - 解析结果按「provider 元素 + 属性原文」缓存：config 属性未变化时复用（同值去重）
 * - 非法 JSON 的 dev 告警由 config-provider 组件负责，本 helper 只读不告警
 */
export function readConfigValue<T = string>(el: Element, tag: string, key: string): T | undefined {
  const provider = findConfigProvider(el)
  if (!provider) return undefined
  const config = parseProviderConfig(provider)
  if (!config) return undefined
  const entry = config[tag]
  if (entry === null || typeof entry !== 'object') return undefined
  return (entry as Record<string, unknown>)[key] as T
}

/**
 * 就近读取「全局禁用」注入（config-provider 机制），返回元素最终生效的禁用态。
 *
 * 优先级（从高到低）：
 * 1. 元素自身带 `disabled` 属性 → true（显式禁用恒禁，短路）
 * 2. 元素自身带 `disabled-skip` 属性 → false（组件级豁免：注入开启时单个组件保持可用，短路）
 * 3. 最近 config-provider 无 `disabled` 属性 → false（无注入不禁用）
 * 4. 最近 config-provider 的 config JSON 顶层 `disabledExempt` 数组含元素 tag（小写）→ false（整类豁免）
 * 5. 否则 → true（继承全局禁用）
 *
 * 无 provider 时一律返回 false（组件未接入注入时行为不变）。
 * provider 的 disabled/config 变化经 notifyConfigProviders() 通知包裹组件重刷。
 */
export function injectDisabled(el: Element): boolean {
  if (el.hasAttribute('disabled')) return true
  if (el.hasAttribute('disabled-skip')) return false
  const provider = findConfigProvider(el)
  if (!provider) return false
  if (!provider.hasAttribute('disabled')) return false
  const config = parseProviderConfig(provider)
  const exempt = config?.['disabledExempt']
  if (Array.isArray(exempt) && exempt.includes(el.tagName.toLowerCase())) return false
  return true
}

const configCache = new WeakMap<
  HTMLElement,
  { raw: string | null; parsed: Record<string, Record<string, unknown>> | null }
>()

/** 解析 provider 的 config JSON（缓存：属性原文未变化时复用上次解析结果） */
function parseProviderConfig(provider: HTMLElement): Record<string, Record<string, unknown>> | null {
  const raw = provider.getAttribute('config')
  const hit = configCache.get(provider)
  if (hit && hit.raw === raw) return hit.parsed
  let parsed: Record<string, Record<string, unknown>> | null = null
  if (raw != null && raw !== '') {
    try {
      const v = JSON.parse(raw) as unknown
      if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
        parsed = v as Record<string, Record<string, unknown>>
      }
    } catch {
      parsed = null
    }
  }
  configCache.set(provider, { raw, parsed })
  return parsed
}
