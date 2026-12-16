/**
 * 模态背景 inert 屏蔽共享设施（内部模块，不经公开入口导出）。
 *
 * 解决的问题：模态浮层（modal / drawer / command / tour dialog 步骤）打开时，背景内容
 * 仅被视觉遮罩盖住——读屏虚拟光标、页内查找（Ctrl+F）、语音控制仍可触达遮罩后的控件；
 * 原生 `<dialog>` 的 ::backdrop + showModal 有平台级 inert 等价物，自绘遮罩没有。
 * 本设施在模态激活期间沿「模态祖先链」对背景兄弟子树施加 `inert` 属性，关闭时精确还原。
 *
 * 语义（登记序栈）：
 * - 活跃模态集合按「首次激活」排序，末位为栈顶；仅首开（入栈）与关闭（出栈）改变栈序，
 *   同模态重复获取（如 portal 宿主挂载/迁移/热拆刷新豁免根）原位更新 `getPortalHost`，不重排栈序；
 *   每次集合或豁免根变化全量重算。
 * - 只豁免**栈顶模态**的可交互扁平树根路径：路径 = 锚点元素（原位形态 = 组件元素；
 *   portal 形态 = portal 宿主——交互面已随面板搬入宿主）及其到 body 的**扁平树**祖先链
 *   （经 `flatParent`：被投影的 light 节点走 assignedSlot，shadow 顶层节点走 host，其余取
 *   物理父节点）；路径上的兄弟分支逐层钻取继续判定，路径外子树整棵设 inert。
 *   **slot 投影规则**：模态位于自定义元素 light DOM、经其 shadow 内 `<slot>` 投影进扁平树时，
 *   其 shadow 外层容器（如 `.card-link > .card > .body > <slot>`）虽在物理 DOM 上不是模态
 *   祖先，但属于扁平树祖先链——整条链收进豁免路径（不设 inert），否则 `<slot>` 外层的 inert
 *   会沿扁平树「shadow 容器 → `<slot>` → 投影 light 节点」传播，把整个模态屏蔽（自锁）。
 *   此时宿主 shadow 内 `<slot>` 之外的独立控件/兄弟分支仍按原规则被设 inert（不过度豁免）；
 *   宿主 light DOM 中不在路径上的兄弟分支同样按原规则处理。
 * - 模态内浮层豁免：栈顶模态交互面内打开的 append-to 浮层（tooltip / select / popover 等）
 *   宿主物理上挂在 body 级容器（与模态宿主为兄弟节点），按逻辑子树（config-context 锚点 +
 *   shadow 跨界）以不动点逐跳收进豁免锚点——「浮层内再开浮层」的多级链同样保持可交互；
 *   不属于栈顶交互面的外部浮层与下层模态的浮层仍被屏蔽。
 * - 嵌套模态：下层模态不在栈顶豁免路径内即被栈顶屏蔽（读屏/查找不触达背景）；栈顶
 *   关闭释放时重算自动回退，豁免路径切换到下一层模态。
 * - 精确还原：本轮施加时记录每个节点的原始状态；还原时原带 `inert` 的节点保持 inert
 *   （不得替宿主移除），本轮新设的移除。未改动的节点一律不触碰。
 * - 防自锁：绝不触碰 document.body / document.documentElement；豁免路径判定保证含栈顶
 *   交互面的祖先链不被设 inert。
 *
 * SSR 安全：模块顶层不触碰 window/document；无 document 或渲染段（isSsrRuntime）时
 * 获取返回空操作句柄、重算直接返回。
 */

import { isWithinLogicalSubtree } from '@oas-ui/core/config-context'
import { getActivePortalHosts } from './overlay-portal.js'
import { isSsrRuntime } from './ssr-runtime.js'

/** 获取选项：消费方注册 portal 宿主读取器（append-to 会话挂载态返回宿主元素） */
export interface ModalInertOptions {
  /**
   * 返回组件当前的 portal 宿主（append-to 挂载态）；原位形态返回 null。
   * 每次重算实时调用——动态挂载/迁移后豁免路径自动跟随，无需重取句柄。
   */
  getPortalHost?: () => HTMLElement | null
}

interface InertEntry {
  /** 模态组件元素（登记身份；原位形态的可交互锚点） */
  modal: HTMLElement
  getPortalHost: () => HTMLElement | null
  /** 条目是否仍在活跃集合（关闭或断连清理后置 false，句柄随之失效） */
  alive: boolean
  /** 获取代次：同模态重复获取原位刷新豁免根时递增，仅最新代句柄可释放该条目 */
  generation: number
}

/** 活跃模态集合：登记序 = 首次激活序，末位为栈顶（同模态刷新豁免根不重排） */
const activeEntries: InertEntry[] = []
/** 本轮已施加 inert 的节点账本（含原始状态；重算前精确还原，只还原本轮登记的节点） */
let applied: Array<{ node: HTMLElement; hadInert: boolean }> = []

/**
 * 栈顶模态的可交互根集合（重算时实时收集，动态反映 portal 会话与 DOM 移动）：
 * - 锚点：portal 宿主已连接时取宿主（交互面随面板搬入宿主，组件壳只是搬走后的空壳）；
 *   否则取组件元素本身（原位形态，面板栖身其 shadow）。锚点子树整体豁免（含内部后代）。
 * - 路径：锚点到 body 的**扁平父链**（`flatParent` 上溯：被投影 light 节点经 assignedSlot
 *   进宿主 shadow、shadow 顶层节点跨界到 host、其余物理 parentNode）——只豁免自身不被 inert
 *   并继续钻取内部兄弟分支（路径节点内部的模态兄弟分支仍要被屏蔽，不得整棵跳过）。
 *   shadow 内锚点（原位模态栖身自定义元素 shadow / fullscreen 形态宿主挂 owner.shadowRoot）
 *   的扁平链覆盖 shadow host 及其外部祖先——不补链则 `contains` 跨 shadow 恒 false，body
 *   层判定会把宿主整棵 inert，连带 shadow 内模态自锁。light 节点经 `<slot>` 投影进宿主
 *   shadow 时，扁平链还会经过 slot 及 shadow 外层容器（卡片 `.card-link > .card > .body`
 *   等形态）——同样收进路径，避免 shadow 容器被误设 inert 后沿扁平树屏蔽投影内容。
 *   portal 形态（宿主在 body 下）扁平链只从宿主向上，不豁免 owner 的祖先链：其原位子树
 *   （嵌套时的下层模态容器）可被栈顶屏蔽——「只豁免栈顶路径」的嵌套语义落点。
 */
interface InertRoots {
  /** 可交互锚点（模态元素或 portal 宿主）：自身及其子树整体豁免 */
  anchors: HTMLElement[]
  /** 豁免路径节点（锚点到 body 的扁平父链，含 slot 及 shadow 外层容器）：只豁免自身，内部继续钻取判定 */
  path: HTMLElement[]
}

function collectRoots(entry: InertEntry): InertRoots {
  const host = entry.getPortalHost()
  const anchor = host && host.isConnected ? host : entry.modal
  const roots: InertRoots = { anchors: [anchor], path: [] }
  // 栈顶模态交互面内打开的 append-to 浮层宿主（与模态宿主同为 body 子级兄弟节点）：
  // 从「模态元素 + 模态宿主」出发按逻辑子树做不动点收敛——每收进一个浮层宿主即作为
  // 下一跳豁免锚点，覆盖跨 shadow / slot 桥接 / 多跳 portal（浮层内再开浮层）且与宿主
  // 登记先后无关。注意只把收进的宿主并入交互锚点，不把已桥接进下层宿主的栈顶组件壳
  // （entry.modal）并入，否则扁平树 contains 会把下层模态宿主误判为豁免路径。
  // 循环上限 = 活跃宿主数：每趟至少新增一个宿主才继续，必然在有限趟内收敛。
  const exemptAnchors = new Set<Element>([entry.modal, anchor])
  const activePortalHosts = getActivePortalHosts()
  const maxPasses = activePortalHosts.size
  for (let pass = 0; pass < maxPasses; pass++) {
    let added = false
    for (const h of activePortalHosts) {
      if (roots.anchors.includes(h) || !h.isConnected) continue
      const owner = (h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner
      if (!owner) continue
      if (![...exemptAnchors].some((a) => isWithinLogicalSubtree(owner, a))) continue
      roots.anchors.push(h)
      exemptAnchors.add(h)
      added = true
    }
    if (!added) break
  }
  let cur: Node | null = flatParent(anchor)
  while (cur && cur !== document.body && cur !== document.documentElement) {
    if (!(cur instanceof HTMLElement)) break
    roots.path.push(cur)
    cur = flatParent(cur)
  }
  return roots
}

/** light 子节点被投影到的 `<slot>`：浏览器原生取 assignedSlot；未实现 assignedSlot 的 DOM 环境
 *  （如 happy-dom）回退扫描宿主 shadowRoot 内 slot.assignedNodes()，两路判定语义一致 */
function assignedSlotOf(node: Element): HTMLSlotElement | null {
  if (node.assignedSlot) return node.assignedSlot
  const parent = node.parentNode
  if (!(parent instanceof HTMLElement) || !parent.shadowRoot) return null
  for (const slot of Array.from(parent.shadowRoot.querySelectorAll('slot'))) {
    if (slot.assignedNodes().includes(node)) return slot
  }
  return null
}

/**
 * 扁平树父节点（组合树上溯）：被 slot 投影的 light 节点 → assignedSlot（投影落点在宿主
 * shadow 内）；shadow 顶层节点（parentNode 为 ShadowRoot）→ host；其余取物理父节点。
 * **不经 config-context 锚点跳转**（同 composedContains 的嵌套语义约束）。
 */
function flatParent(node: Node): Node | null {
  if (node instanceof Element) {
    const slot = assignedSlotOf(node)
    if (slot) return slot
  }
  const parent = node.parentNode
  return parent instanceof ShadowRoot ? parent.host : parent
}

/**
 * 扁平树包含：物理 `contains` 的跨 shadow + slot 投影版——从 node 沿 `flatParent` 上溯
 * （被投影 light 节点经 assignedSlot 进宿主 shadow、shadow 顶层节点跨界到 host），判命中
 * container。**不经 config-context 锚点跳转**：portal 宿主的锚点会把它逻辑挂回 owner 链，
 * 若「包含」判定走锚点，下层模态的宿主容器（栈顶宿主的物理兄弟）会被误判为「包含栈顶锚点」
 * 而豁免——嵌套模态「只豁免栈顶路径」的屏蔽随之失效。
 */
function composedContains(container: HTMLElement, node: HTMLElement): boolean {
  let cur: Node | null = node
  while (cur) {
    if (cur === container) return true
    cur = flatParent(cur)
  }
  return false
}

/**
 * 节点是否在豁免路径上：自身是锚点或路径节点（豁免自身、钻取内部），或扁平树包含
 * 某个锚点/路径节点（含模态祖先链的容器——豁免并继续钻取兄弟分支）。物理 `contains`
 * 跨 shadow / slot 投影恒 false（shadow 内原位模态的宿主链、经 slot 投影模态的 shadow
 * 外层容器都会漏豁免导致自锁），用扁平树包含补齐。
 */
function isExemptPath(node: HTMLElement, roots: InertRoots): boolean {
  return [...roots.anchors, ...roots.path].some((r) => r === node || composedContains(node, r))
}

/** 节点是否落在某个锚点的扁平子树内部（可交互区域内，跳过不设也不再钻取；跨 shadow 覆盖） */
function isInsideRoot(node: HTMLElement, roots: InertRoots): boolean {
  return roots.anchors.some((r) => r !== node && (r.contains(node) || composedContains(r, node)))
}

/** 对一个子树施加 inert 并记录原始状态（原带 inert 的节点只登记不重复写；断连节点跳过不持有） */
function applyNode(node: HTMLElement): void {
  if (!node.isConnected) return
  const hadInert = node.hasAttribute('inert')
  applied.push({ node, hadInert })
  if (!hadInert) node.setAttribute('inert', '')
}

/**
 * 逐层钻取（组合树）：豁免路径节点继续向下检查兄弟分支，其余子树整棵设 inert。
 * 宿主的 shadowRoot 是其内部文档树——同层继续钻取（shadow 内路径外兄弟同样要屏蔽，
 * 不进 shadow 判定会在宿主豁免后漏掉整个 shadow 内的非路径子树）。slot 投影链上的
 * shadow 外层容器（如 `.card-link`）已由扁平父链收进 roots.path，按 isExemptPath 正常
 * 下钻豁免；`<slot>` 之外未收进路径的独立控件仍被整棵施加 inert。
 */
function applyUnder(parent: HTMLElement | ShadowRoot, roots: InertRoots): void {
  for (const child of Array.from(parent.children)) {
    if (!(child instanceof HTMLElement)) continue
    if (isExemptPath(child, roots)) applyUnder(child, roots)
    else if (!isInsideRoot(child, roots)) applyNode(child)
  }
  if (parent instanceof HTMLElement && parent.shadowRoot) applyUnder(parent.shadowRoot, roots)
}

/**
 * 全量重算：先精确还原上一轮账本，再按当前活跃集合（栈顶语义）重新施加。
 * 断连残留兜底：登记模态已不在文档（组件断连兜底未及时释放）时条目视为失效——
 * 防幽灵模态把全页屏蔽成不可交互。
 */
function recompute(): void {
  for (const rec of applied) {
    if (rec.hadInert) {
      // 原带 inert 的节点仅在仍连接时补写保持原状；断连节点不触碰（账本随本轮清空释放引用）
      if (rec.node.isConnected) rec.node.setAttribute('inert', '')
    } else {
      // 本轮由我们加上的 inert 无论断连与否都必须移除——断连节点移除属性安全无副作用，
      // 避免框架摘下→重算→插回后残留 inert（重挂再被 applyNode 误记为原生 inert 而永久屏蔽）
      rec.node.removeAttribute('inert')
    }
  }
  applied = []
  for (let i = activeEntries.length - 1; i >= 0; i--) {
    if (!activeEntries[i]!.modal.isConnected) {
      activeEntries[i]!.alive = false
      activeEntries.splice(i, 1)
    }
  }
  if (activeEntries.length === 0) return
  if (typeof document === 'undefined' || isSsrRuntime()) return
  const body = document.body
  if (!body) return
  const top = activeEntries[activeEntries.length - 1]!
  applyUnder(body, collectRoots(top))
}

/**
 * 获取模态背景 inert 句柄并重算：
 * - 首次获取（新开模态）：入栈尾成为栈顶；
 * - 同模态重复获取（portal 宿主挂载/迁移/热拆刷新豁免根）：原位更新 `getPortalHost`，
 *   栈位不变，代次递增使旧释放句柄失效（旧句柄释放为 no-op，不误删当前登记）。
 * 返回释放函数（幂等，仅当前代可移除条目并重算还原）。组件在关闭/切 off/断连时必须调用，
 * 否则依赖 recompute 的断连残留兜底（下次集合变化时清理）。
 */
export function acquireModalInert(modal: HTMLElement, options?: ModalInertOptions): () => void {
  if (typeof document === 'undefined' || isSsrRuntime()) return () => {}
  const getPortalHost = options?.getPortalHost ?? (() => null)
  let entry = activeEntries.find((e) => e.modal === modal)
  if (entry) {
    entry.getPortalHost = getPortalHost
    entry.generation += 1
  } else {
    entry = { modal, getPortalHost, alive: true, generation: 1 }
    activeEntries.push(entry)
  }
  const current = entry
  const generation = current.generation
  recompute()
  let released = false
  return () => {
    if (released || !current.alive || current.generation !== generation) return
    released = true
    current.alive = false
    const idx = activeEntries.indexOf(current)
    if (idx >= 0) activeEntries.splice(idx, 1)
    recompute()
  }
}
