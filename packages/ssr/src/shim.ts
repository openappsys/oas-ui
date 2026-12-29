/**
 * 最小 DOM shim —— 基于 happy-dom Window 为组件求值与渲染提供全局环境。
 *
 * 为什么需要 shim：
 * - 组件类声明（class X extends OASElement extends HTMLElement）在模块求值时就需要
 *   全局 `HTMLElement`；目录 index.ts 的 `customElements.define(...)` 需要全局
 *   `customElements`。因此必须先装 shim 再 import 组件模块（renderToString 内部保证顺序）。
 * - happy-dom 是仓库已有测试栈，零新运行时依赖类型，覆盖组件渲染所需的 DOM API 面。
 *
 * 单例与全局生命周期分离（跨模块实例共享）：
 * - Window、customElements 注册表与作用域状态挂到 `globalThis[Symbol.for('@oas-ui/ssr/shim-scope/v1')]`，
 *   同进程加载多份 `@oas-ui/ssr` 时共享同一份 `{ depth, snapshot, shim }` 状态。
 *   共享 Symbol 槽位保持 v1 不变（外部只读取其 `shim` 字段）；`ownedShim` / `markerSnapshot`
 *   作为可选扩展字段读写，旧结构状态对象在首次使用时懒补齐，无需 bump 版本。
 * - 两种作用域模式（共享计数 0→1 时判定一次，计数 > 0 期间保持不变）：
 *   1. 自建模式（`window`/`document`/`customElements`/`HTMLElement` 全部缺失的裸 Node SSR）：
 *      复用进程内自建 happy-dom `Window` 单例，把 17 项全局安装到 `globalThis`（含覆盖 Node 原生
 *      `Event`/`CustomEvent`/`navigator` 保证同域），计数归零后按快照精确恢复原描述符。
 *   2. 收养模式（任一 DOM 关键项已存在的宿主环境，如 vitest happy-dom、jsdom 或半成品 DOM 环境）：
 *      **不替换宿主已存在的全局**（customElements 注册表身份不变，在途客户端动态 import 与
 *      SSR 装载始终注册进同一注册表，不被拆进两个 Window 注册表），`shim.window/document/customElements`
 *      收养为宿主当前对象；仅补齐缺失项，且一律取自宿主所属同一 Window（绝不混入自建 Window 造成半替换）。
 *      快照只记录本次真正安装过的项，退出时逐项恢复；`window.__OAS_SSR__` 在作用域内临时置 true
 *      供组件识别 SSR 运行段，退出时按原描述符恢复，宿主在作用域外无 SSR 标记残留。
 * - `ensureShim()` 只返回当前应使用的 shim 引用（在途作用域内返回活跃 `shim`；作用域外按当前宿主
 *   DOM 全局解析收养视图，无宿主 DOM 时返回自建单例），本身不改 `globalThis` 的具名 DOM 全局。
 */
import { Window } from 'happy-dom'

/**
 * 需要装到 globalThis 的最小全局集。
 * - 组件类求值：HTMLElement、customElements
 * - 组件 render()/update() 实例执行：document、ShadowRoot 相关、CustomEvent/Event、MutationObserver
 * - config-context 的 instanceof 判定：Node、Element、ShadowRoot
 * - tree → virtual-list 依赖图：HTMLTemplateElement（slot item 模板判定）
 * - 实例期可选的浏览器 API（happy-dom 均有）：navigator、getComputedStyle、requestAnimationFrame、
 *   cancelAnimationFrame、ResizeObserver
 */
// 注意：当前清单未含 EventTarget（17 项）。裸 Node 自建模式下全局 EventTarget.prototype.addEventListener
// 仍为 Node 原生品牌校验方法，而元素属 happy-dom；若组件在渲染段从全局 EventTarget.prototype 取方法（如
// oas-button patchEventListener）并作用于 happy-dom 元素，会抛 ERR_INVALID_THIS。补齐 EventTarget 属待修代码项，
// 本注释如实记录当前边界，不代表该缺口为有意设计。
const GLOBALS = [
  'window',
  'document',
  'customElements',
  'HTMLElement',
  'HTMLTemplateElement',
  'Node',
  'Element',
  'ShadowRoot',
  'DocumentFragment',
  'CustomEvent',
  'Event',
  'MutationObserver',
  'navigator',
  'getComputedStyle',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'ResizeObserver',
] as const

/**
 * 判断走自建还是收养路径的 DOM 关键项：裸 Node 下这四项全缺（原生 `Event`/`CustomEvent`/`navigator`
 * 存在不算宿主 DOM 环境），只要任一存在即按收养处理，避免「只有 document」被整窗自建覆盖成混合域。
 */
const CORE_DOM_GLOBALS = ['window', 'document', 'customElements', 'HTMLElement'] as const
const SSR_MARKER = '__OAS_SSR__'

export interface Shim {
  /**
   * 当前渲染所用 window：自建模式为 happy-dom `Window`；收养模式为宿主 `window`
   * （vitest happy-dom 下宿主 `window === globalThis`，其属性经 getter 代理到同一 happy-dom Window，
   * 渲染器只读取其 `XMLSerializer` 等属性，不依赖 `instanceof Window` 判定）。
   */
  window: Window
  /** 当前渲染所用 Document（与宿主 globalThis.document 一致或自建 Window 的 document） */
  document: Document
  customElements: CustomElementRegistry
}

interface ShimScopeSharedState {
  /** 当前活跃（或在途作用域刚使用的）shim 对象 */
  shim: Shim | null
  /** 跨模块副本共享的在途作用域引用计数 */
  depth: number
  /** 本次作用域真正安装过的全局原始描述符快照，计数归零恢复后清空 */
  snapshot: Array<[string, PropertyDescriptor | undefined]> | null
  /** 自建 happy-dom Window 缓存单例（与收养宿主环境隔离，裸 Node 多次进出复用同一实例） */
  ownedShim?: Shim | null
  /** 收养模式下临时写入宿主 window 的 __OAS_SSR__ 原描述符 */
  markerSnapshot?: { target: object; desc: PropertyDescriptor | undefined } | null
}

const SCOPE_STATE_KEY = Symbol.for('@oas-ui/ssr/shim-scope/v1')
const globalStore = globalThis as unknown as { [key: symbol]: unknown }
function createScopeState(): ShimScopeSharedState {
  return { shim: null, depth: 0, snapshot: null, ownedShim: null, markerSnapshot: null }
}
// 模块加载时绑定共享对象引用，运行期只改其字段、不替换/删除该 Symbol 槽位（沿用 translator / registry 惯例）
const scopeState: ShimScopeSharedState =
  (globalStore[SCOPE_STATE_KEY] as ShimScopeSharedState | undefined) ?? createScopeState()
if (!globalStore[SCOPE_STATE_KEY]) globalStore[SCOPE_STATE_KEY] = scopeState

function isObjectLike(value: unknown): value is object {
  return (typeof value === 'object' && value !== null) || typeof value === 'function'
}

function readProp(target: object, name: string): unknown {
  try {
    return (target as Record<string, unknown>)[name]
  } catch {
    return undefined
  }
}

function readGlobal(name: string): unknown {
  return readProp(globalThis, name)
}

function isWindowLike(value: unknown): value is object {
  return (
    isObjectLike(value) &&
    (isObjectLike(readProp(value, 'document')) || isObjectLike(readProp(value, 'customElements')))
  )
}

function hasAmbientDomRealm(): boolean {
  return CORE_DOM_GLOBALS.some((name) => isObjectLike(readGlobal(name)))
}

function ensureOwnedShim(): Shim {
  if (!scopeState.ownedShim) scopeState.ownedShim = createShim()
  return scopeState.ownedShim
}

/**
 * 计算收养模式的目标引用（纯读取，不写全局）：
 * - 已存在的 document / customElements 优先作为收养对象，缺失的由同一来源 Window 补齐；
 * - targetWin 取 document 所属 window（优先 globalThis.window 若其 document 与 targetDoc 一致，否则 document.defaultView），
 *   保证 `targetWin.document === targetDoc`。
 */
function computeAdoptionTargets(): {
  sourceWindow: object | undefined
  targetWin: object | undefined
  targetDoc: object | undefined
  targetCe: object | undefined
} {
  const existingWin = readGlobal('window')
  const existingDoc = readGlobal('document')
  const existingCe = readGlobal('customElements')
  const docDefaultView = isObjectLike(existingDoc) ? readProp(existingDoc, 'defaultView') : undefined

  const existingWinObj = isObjectLike(existingWin) ? existingWin : undefined
  const docViewObj = isObjectLike(docDefaultView) ? docDefaultView : undefined
  const candidates = [existingWinObj, docViewObj].filter(isWindowLike)

  const sourceWindow =
    candidates.find(
      (w) =>
        (!existingDoc || readProp(w, 'document') === existingDoc) &&
        (!existingCe || readProp(w, 'customElements') === existingCe),
    ) ??
    candidates.find((w) => !existingDoc || readProp(w, 'document') === existingDoc) ??
    candidates[0]

  const sourceDoc = sourceWindow ? readProp(sourceWindow, 'document') : undefined
  const sourceCe = sourceWindow ? readProp(sourceWindow, 'customElements') : undefined
  const targetDoc =
    (isObjectLike(existingDoc) ? existingDoc : undefined) ?? (isObjectLike(sourceDoc) ? sourceDoc : undefined)
  const targetCe =
    (isObjectLike(existingCe) ? existingCe : undefined) ?? (isObjectLike(sourceCe) ? sourceCe : undefined)
  const targetWin =
    [existingWinObj, docViewObj, sourceWindow].find(
      (w): w is object => isWindowLike(w) && (!targetDoc || readProp(w, 'document') === targetDoc),
    ) ?? sourceWindow

  return { sourceWindow, targetWin, targetDoc, targetCe }
}

/**
 * 获取当前应使用的 DOM shim 引用，不修改 `globalThis` 的具名 DOM 全局。
 * - 在途作用域内（depth > 0）：返回进入作用域时已确定并共享的活跃 shim；
 * - 作用域外：任一 DOM 关键全局存在且 computeAdoptionTargets 可解析出完整目标三元组（缺失项可由宿主 Window
 *   补齐）时返回其收养视图（随宿主环境切换重新解析，不持有旧测试环境残留 document/customElements）；
 *   否则返回（必要时创建）自建 Window 单例。
 */
export function ensureShim(): Shim {
  if (scopeState.depth > 0 && scopeState.shim) return scopeState.shim
  if (hasAmbientDomRealm()) {
    const { targetWin, targetDoc, targetCe } = computeAdoptionTargets()
    if (targetWin && targetDoc && targetCe) {
      const cur = scopeState.shim
      if (cur && cur.window === targetWin && cur.document === targetDoc && cur.customElements === targetCe) return cur
      const adopted: Shim = {
        window: targetWin as unknown as Window,
        document: targetDoc as unknown as Document,
        customElements: targetCe as unknown as CustomElementRegistry,
      }
      scopeState.shim = adopted
      return adopted
    }
  }
  const owned = ensureOwnedShim()
  scopeState.shim = owned
  return owned
}

/**
 * 进入渲染全局作用域：共享计数 0→1 时按当前环境判定自建或收养模式并记录安装项快照，
 * 计数 > 0 期间仅递增计数、不重复改动全局（保证在途冷动态 import 求值不被打断）。
 * 非嵌套交错退出在计数 1→0 时才统一恢复快照。安装抛错时回滚本次计数并恢复已装项后抛出。
 */
export function enterShimScope(): void {
  if (scopeState.depth === 0) {
    scopeState.snapshot = []
    scopeState.markerSnapshot = null
  }
  scopeState.depth += 1
  if (scopeState.depth !== 1) return
  try {
    if (hasAmbientDomRealm()) {
      installAdoptedGlobals()
    } else {
      const shim = ensureOwnedShim()
      scopeState.shim = shim
      installGlobals(shim.window, false)
      assertCriticalGlobals(shim)
    }
  } catch (e) {
    exitShimScope()
    throw e
  }
}

/** 退出渲染全局作用域：共享计数归零时按快照恢复本次实际安装过的项并还原 __OAS_SSR__ 标记；已为 0 时幂等 no-op。 */
export function exitShimScope(): void {
  if (scopeState.depth === 0) return
  scopeState.depth -= 1
  if (scopeState.depth !== 0) return
  const snapshot = scopeState.snapshot
  const markerSnapshot = scopeState.markerSnapshot ?? null
  scopeState.snapshot = null
  scopeState.markerSnapshot = null
  if (snapshot) {
    for (const [name, desc] of snapshot) {
      try {
        if (desc) Object.defineProperty(globalThis, name, desc)
        else Reflect.deleteProperty(globalThis, name)
      } catch {
        // 单项极端属性恢复失败不阻断其余全局恢复
      }
    }
  }
  if (markerSnapshot) {
    try {
      if (markerSnapshot.desc) Object.defineProperty(markerSnapshot.target, SSR_MARKER, markerSnapshot.desc)
      else Reflect.deleteProperty(markerSnapshot.target, SSR_MARKER)
    } catch {
      // 标记恢复失败不阻断退出流程
    }
  }
}

function createShim(): Shim {
  const win = new Window({ url: 'http://localhost/' })
  // SSR 渲染环境标记：测量型组件（affix 等）在渲染端不做吸顶预判（无法得知真实布局，
  // 快照恒为未校正态），浏览器端水合后 rAF 按真实布局校正
  ;(win as unknown as Record<string, unknown>).__OAS_SSR__ = true
  return {
    window: win,
    // happy-dom 自带类型与其类实现存在差异，这里按 DOM 契约收窄类型
    document: win.document as unknown as Document,
    customElements: win.customElements as unknown as CustomElementRegistry,
  }
}

function defineValue(target: object, name: string, value: unknown): void {
  try {
    Object.defineProperty(target, name, {
      value,
      writable: true,
      configurable: true,
      enumerable: true,
    })
  } catch {
    // 环境已声明同名全局且不可重定义：尽力赋值，失败由关键全局断言统一报错
    try {
      ;(target as Record<string, unknown>)[name] = value
    } catch {
      // 忽略
    }
  }
}

/**
 * 安装全局并逐项登记真实安装的描述符到共享快照。
 * - `onlyMissing=false`（自建模式）：安装全部 17 项（含覆盖 Node 原生 Event/CustomEvent/navigator）；
 * - `onlyMissing=true`（收养模式）：已存在对象/函数的全局跳过不替换，仅补齐缺失项。
 */
function installGlobals(win: object, onlyMissing: boolean, fallbackWindow?: object): void {
  for (const name of GLOBALS) {
    if (onlyMissing && isObjectLike(readGlobal(name)) && (name !== 'window' || isWindowLike(readGlobal(name)))) continue
    const value = name === 'window' && fallbackWindow ? fallbackWindow : readProp(win, name)
    if (value === undefined) continue
    scopeState.snapshot?.push([name, Object.getOwnPropertyDescriptor(globalThis, name)])
    defineValue(globalThis, name, value)
  }
}

function installAdoptedGlobals(): void {
  const { sourceWindow, targetWin, targetDoc, targetCe } = computeAdoptionTargets()
  if (sourceWindow) installGlobals(sourceWindow, true, targetWin)

  const shimDoc = (isObjectLike(readGlobal('document')) ? readGlobal('document') : targetDoc) as Document
  const shimCe = (
    isObjectLike(readGlobal('customElements')) ? readGlobal('customElements') : targetCe
  ) as CustomElementRegistry
  const shimWin = (isObjectLike(readGlobal('window')) ? readGlobal('window') : targetWin) as unknown as Window
  scopeState.shim = { window: shimWin, document: shimDoc, customElements: shimCe }

  // 组件经全局 window.__OAS_SSR__ 判定 SSR 运行段；收养模式下宿主 window 不被替换，故临时置位并在退出时还原
  if (isObjectLike(shimWin)) {
    scopeState.markerSnapshot = {
      target: shimWin as object,
      desc: Object.getOwnPropertyDescriptor(shimWin as object, SSR_MARKER),
    }
    defineValue(shimWin as object, SSR_MARKER, true)
  }

  assertCriticalGlobals(scopeState.shim)
}

/** 关键全局必须真正生效，且 shim 与 globalThis 一致，否则组件会注册到别的 customElements 或建在别的 document 上 */
function assertCriticalGlobals(shim: Pick<Shim, 'document' | 'customElements'>): void {
  const g = globalThis as unknown as Record<string, unknown>
  if (!g.document || !g.customElements || g.document !== shim.document || g.customElements !== shim.customElements) {
    throw new Error(
      `[oas-ui/ssr] DOM shim 安装失败：document/customElements 未指向当前 shim 域，当前环境不允许覆盖全局`,
    )
  }
}
