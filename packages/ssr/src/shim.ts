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
 * - Window、customElements 注册表与作用域状态挂到 `globalThis[Symbol.for('@oas-ui/ssr/shim-scope/v1')]`
 *   （与 translator / i18n registry 同一跨副本共享惯例）：同进程加载多份 `@oas-ui/ssr`（如打包内联 +
 *   node_modules 各一份）时共用同一 `Window` / `customElements` 注册表与同一份 `{ depth, snapshot }`，
 *   不各建 Window 分裂注册域、不各存模块级计数叠加泄漏。状态结构变更时 bump key 版本号（v1 → v2）。
 * - `ensureShim()` 只读写该共享单例对象，不改 `globalThis` 的具名 DOM 全局；`globalThis` 上的 17 项
 *   具名全局只在活跃渲染作用域（`enterShimScope` → `exitShimScope`）内挂载：共享计数跨各实例
 *   `renderToString` 的全部 `await` 动态装载窗口与随后的同步渲染临界区，在所有实例在途全部归零后
 *   按首次进入前的原始属性描述符逐项恢复（Node 原生 `Event`/`CustomEvent`/`navigator` 复原，
 *   原本没有的 `window`/`document`/`HTMLElement` 删除）。共享计数天然支持非嵌套交错退出（A 先进、
 *   B 后进、A 先出、B 后出：A 退出时计数未归零不恢复，B 最后退出才恢复唯一原生快照）。
 * - 这样宿主 Node 原生 `EventTarget`（如框架请求收尾 `setTimeout` 里的 `new Event('close')`）
 *   在渲染间隙与渲染完成后不会拿到 happy-dom 事件实例而被原生 `dispatchEvent` 拒收；
 *   同时渲染段内 `new CustomEvent` 与 happy-dom `dispatchEvent` 始终同域，不破坏组件渲染假设。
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

export interface Shim {
  /** happy-dom Window（含 document/customElements 等全部全局对象） */
  window: Window
  /** 视为 DOM Document 使用（运行时为 happy-dom 的 document） */
  document: Document
  customElements: CustomElementRegistry
}

interface ShimScopeSharedState {
  /** 跨模块副本共享的 shim 单例（同一 Window 与 customElements 注册表，避免多副本分裂注册域） */
  shim: Shim | null
  /** 跨模块副本共享的在途作用域引用计数 */
  depth: number
  /** 共享计数 0→1 时记录的原始描述符快照，计数 1→0 恢复后清空 */
  snapshot: Array<[string, PropertyDescriptor | undefined]> | null
}

const SCOPE_STATE_KEY = Symbol.for('@oas-ui/ssr/shim-scope/v1')
const globalStore = globalThis as unknown as { [key: symbol]: unknown }
function createScopeState(): ShimScopeSharedState {
  return { shim: null, depth: 0, snapshot: null }
}
// 模块加载时绑定共享对象引用，运行期只改其字段、不替换/删除该 Symbol 槽位（沿用 translator / registry 惯例）
const scopeState: ShimScopeSharedState =
  (globalStore[SCOPE_STATE_KEY] as ShimScopeSharedState | undefined) ?? createScopeState()
if (!globalStore[SCOPE_STATE_KEY]) globalStore[SCOPE_STATE_KEY] = scopeState

/**
 * 获取（必要时创建）DOM shim 单例。幂等，跨模块副本共享同一 Window 与注册表；
 * 不改 `globalThis` 的具名 DOM 全局，需要时由 `enterShimScope()` / `exitShimScope()` 成对挂载与恢复。
 */
export function ensureShim(): Shim {
  if (!scopeState.shim) scopeState.shim = createShim()
  return scopeState.shim
}

/**
 * 进入渲染全局作用域：共享计数首个进入者（0→1）在安装前快照 17 项全局描述符到共享状态，随后安装共享 shim 全局。
 * 跨副本并发/嵌套调用只递增共享计数（计数 > 0 期间全局始终指向同一共享 shim 单例，冷动态 import 求值不被打断）。
 * 若安装失败（如宿主禁止重定义关键全局），回滚本次计数并恢复现场后抛出。
 */
export function enterShimScope(): void {
  if (scopeState.depth === 0) {
    scopeState.snapshot = GLOBALS.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)])
  }
  scopeState.depth += 1
  try {
    installGlobals(ensureShim().window)
  } catch (e) {
    exitShimScope()
    throw e
  }
}

/** 退出渲染全局作用域：共享计数归零时按共享快照恢复原描述符（原不存在的全局删除）；已为 0 时幂等 no-op。 */
export function exitShimScope(): void {
  if (scopeState.depth === 0) return
  scopeState.depth -= 1
  if (scopeState.depth !== 0 || !scopeState.snapshot) return
  const snapshot = scopeState.snapshot
  scopeState.snapshot = null
  for (const [name, desc] of snapshot) {
    try {
      if (desc) Object.defineProperty(globalThis, name, desc)
      else Reflect.deleteProperty(globalThis, name)
    } catch {
      // 单项极端属性恢复失败不阻断其余全局恢复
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

function installGlobals(win: Window): void {
  for (const name of GLOBALS) {
    const value = (win as unknown as Record<string, unknown>)[name]
    if (value === undefined) continue
    try {
      Object.defineProperty(globalThis, name, {
        value,
        writable: true,
        configurable: true,
        enumerable: true,
      })
    } catch {
      // 环境已声明同名全局且不可重定义：尽力赋值，失败由关键全局断言统一报错
      try {
        ;(globalThis as unknown as Record<string, unknown>)[name] = value
      } catch {
        // 忽略
      }
    }
  }
  assertCriticalGlobals(win)
}

/** 关键全局必须真正生效，否则组件会注册到别的 customElements 上导致渲染错乱 */
function assertCriticalGlobals(win: Window): void {
  const g = globalThis as unknown as Record<string, unknown>
  if (g.document !== win.document || g.customElements !== win.customElements) {
    throw new Error(
      `[oas-ui/ssr] DOM shim 安装失败：document/customElements 未指向 happy-dom Window，当前环境不允许覆盖全局`,
    )
  }
}
