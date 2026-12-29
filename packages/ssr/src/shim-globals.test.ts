// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { Window as HappyWindow } from 'happy-dom'
import { renderToString } from './index.js'
import { ensureShim, enterShimScope, exitShimScope } from './shim.js'

/**
 * 渲染全局作用域隔离回归（Next 服务端 `CloseController` 噪音根因）：
 * 根因：shim 曾把 happy-dom 的 `Event` 等永久写到 `globalThis`，宿主原生 `EventTarget`
 * 在随后的 0ms `setTimeout`（Next `finally { setTimeout(() => closeController.dispatchClose(), 0) }`）
 * 里执行 `target.dispatchEvent(new Event('close'))` 时，`new Event` 读到 happy-dom 事件实例，
 * 原生 EventTarget 按原生 Event 校验失败抛 `ERR_INVALID_ARG_TYPE`（uncaughtException 刷屏）。
 *
 * 契约：
 * 1. 渲染（含冷装载与并发在途窗口）期间 shim 全局完整就位（组件 `new CustomEvent` 与
 *    happy-dom `dispatchEvent` 同域，`class extends HTMLElement` 与注册表同域）；
 * 2. 在途 `renderToString` 归零后，18 个注入项的原始属性描述符逐项精确恢复（原生 Event/CustomEvent/
 *    EventTarget/navigator 复原，Node 原生没有的 window/document/HTMLElement 恢复为未定义）；
 * 3. 恢复后原生 EventTarget 用 `new Event('close')` 派发零异常；渲染产物与并发 locale 语义不变。
 */
const SHIM_GLOBAL_NAMES = [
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
  'EventTarget',
  'MutationObserver',
  'navigator',
  'getComputedStyle',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'ResizeObserver',
] as const

function snapshotDescriptors(): Map<string, PropertyDescriptor | undefined> {
  return new Map(SHIM_GLOBAL_NAMES.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]))
}

function expectDescriptorsRestored(before: Map<string, PropertyDescriptor | undefined>): void {
  for (const [name, desc] of before) {
    expect(Object.getOwnPropertyDescriptor(globalThis, name), `globalThis.${name} 描述符应与渲染前一致`).toEqual(desc)
  }
}

describe('@oas-ui/ssr shim 全局作用域隔离（裸 Node）', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('裸 Node 起始无 window/document/HTMLElement，渲染后 18 项全局描述符恢复且原生 EventTarget 派发不抛', async () => {
    expect(Object.getOwnPropertyDescriptor(globalThis, 'HTMLElement')).toBeUndefined()
    expect(Object.getOwnPropertyDescriptor(globalThis, 'window')).toBeUndefined()
    expect(Object.getOwnPropertyDescriptor(globalThis, 'document')).toBeUndefined()
    const nativeEvent = globalThis.Event
    const nativeEventTarget = globalThis.EventTarget
    const before = snapshotDescriptors()

    const html = await renderToString('oas-button', { type: 'primary' }, '提交', { locale: 'zh-CN' })
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('提交')

    expectDescriptorsRestored(before)
    expect(globalThis.Event).toBe(nativeEvent)
    expect(globalThis.EventTarget).toBe(nativeEventTarget)
    expect((globalThis as { window?: unknown }).window).toBeUndefined()
    expect((globalThis as { document?: unknown }).document).toBeUndefined()
    expect((globalThis as { HTMLElement?: unknown }).HTMLElement).toBeUndefined()

    // 复刻 Next CloseController：构造期捕获原生 EventTarget，延迟宏任务里派发全局 new Event('close')
    const target = new EventTarget()
    let seenType = ''
    target.addEventListener('close', (e) => {
      seenType = `${e.type}:${e instanceof nativeEvent}`
    })
    await new Promise<void>((resolve, reject) => {
      setTimeout(() => {
        try {
          target.dispatchEvent(new Event('close'))
          resolve()
        } catch (err) {
          reject(err as Error)
        }
      }, 0)
    })
    expect(seenType).toBe('close:true')

    // 稳态热渲染同样恢复
    await renderToString('oas-button', { type: 'primary' }, '再次提交', { locale: 'zh-CN' })
    expectDescriptorsRestored(before)
    await new Promise((r) => setTimeout(r, 20))
    expectDescriptorsRestored(before)
  })

  it('渲染临界区内 globalThis 指向 shim 域（CustomEvent 与 happy-dom dispatchEvent 同域可用）', async () => {
    // 先预热一次拿到 shim 单例（不依赖全局副作用），再在第二次渲染里 spy 校验临界区内部全局
    await renderToString('oas-tag', {}, '预热')
    const shim = ensureShim()
    const before = snapshotDescriptors()
    const originalCreateElement = shim.document.createElement.bind(shim.document)
    const seen: Array<{
      docIsShim: boolean
      eventIsShim: boolean
      eventTargetIsShim: boolean
      winIsShim: boolean
    }> = []
    const spy = vi.spyOn(shim.document, 'createElement').mockImplementation(((tagName: string, options?: unknown) => {
      seen.push({
        docIsShim: (globalThis as { document?: unknown }).document === shim.document,
        eventIsShim: (globalThis.Event as unknown) === (shim.window.Event as unknown),
        eventTargetIsShim: (globalThis.EventTarget as unknown) === (shim.window.EventTarget as unknown),
        winIsShim: (globalThis as { window?: unknown }).window === shim.window,
      })
      return (originalCreateElement as (t: string, o?: unknown) => HTMLElement)(tagName, options)
    }) as typeof shim.document.createElement)

    const html = await renderToString('oas-tag', { closable: 'true' }, '标签', { locale: 'zh-CN' })
    expect(html).toContain('标签')
    expect(seen.length).toBeGreaterThan(0)
    expect(seen.every((s) => s.docIsShim && s.eventIsShim && s.eventTargetIsShim && s.winIsShim)).toBe(true)
    spy.mockRestore()
    expectDescriptorsRestored(before)
  })

  it('并发在途窗口保护：一批冷装载/混合 locale 渲染未全部落定前不提前恢复全局，全部完成后精确恢复且无残留 DOM', async () => {
    const before = snapshotDescriptors()
    const locales = ['zh-CN', 'en'] as const
    // 覆盖本文件此前未渲染过的 tag（冷动态 import 窗口与其它请求的热路径交错）
    const tags = ['oas-empty', 'oas-alert', 'oas-badge', 'oas-switch', 'oas-rate', 'oas-progress'] as const
    const results = await Promise.all(
      Array.from({ length: 18 }, (_, i) => {
        const tag = tags[i % tags.length]!
        const locale = locales[i % 2]!
        return renderToString(tag, { 'data-req': `r-${i}` }, '正文', { locale }).then((html) => ({ html, tag, i }))
      }),
    )
    for (const { html, tag, i } of results) {
      expect(html, `${tag} r-${i} 应正常渲染 DSD 快照`).toContain(`data-req="r-${i}"`)
      expect(html).toContain('<template shadowrootmode="open">')
      expect(html).not.toContain('<oas-config-provider')
    }
    expectDescriptorsRestored(before)
    const shim = ensureShim()
    expect(shim.document.body.childElementCount, '并发渲染后 shim document 不应残留临时节点').toBe(0)

    // 异常路径（非白名单抛错 / 渲染中抛错）同样不泄漏全局
    await expect(renderToString('oas-not-exist-tag' as never)).rejects.toThrow()
    expectDescriptorsRestored(before)
  })
})

describe('@oas-ui/ssr shim 全局作用域跨模块实例共享（防双实例叠加泄漏）', () => {
  interface ShimModuleLike {
    ensureShim: () => { window: { Event: unknown }; document: Document; customElements: CustomElementRegistry }
    enterShimScope: () => void
    exitShimScope: () => void
  }

  async function loadTwoInstances(): Promise<[ShimModuleLike, ShimModuleLike]> {
    vi.resetModules()
    const m1 = (await import('./shim.js')) as ShimModuleLike
    vi.resetModules()
    const m2 = (await import('./shim.js')) as ShimModuleLike
    // 确证是两份独立求值的模块实例（不同函数对象），而非同一模块缓存引用
    expect(m1.enterShimScope).not.toBe(m2.enterShimScope)
    expect(m1.exitShimScope).not.toBe(m2.exitShimScope)
    return [m1, m2]
  }

  const describeBaseline = snapshotDescriptors()
  const describeMarkerDesc = Object.getOwnPropertyDescriptor(globalThis, '__OAS_SSR__')

  afterEach(() => {
    // 测试隔离兜底：即便 RED 断言中途抛错，也把 18 项全局（含原生 Event/EventTarget/navigator）与共享计数恢复干净
    const st = (globalThis as unknown as Record<symbol, { depth?: number; snapshot?: unknown } | undefined>)[
      Symbol.for('@oas-ui/ssr/shim-scope/v1')
    ]
    if (st) {
      while ((st.depth ?? 0) > 0) exitShimScope()
      st.depth = 0
      st.snapshot = null
    }
    for (const [name, desc] of describeBaseline) {
      if (desc) Object.defineProperty(globalThis, name, desc)
      else Reflect.deleteProperty(globalThis, name)
    }
    if (describeMarkerDesc) Object.defineProperty(globalThis, '__OAS_SSR__', describeMarkerDesc)
    else Reflect.deleteProperty(globalThis, '__OAS_SSR__')
  })

  it('非嵌套交错 enter A → enter B → exit A → exit B：共享同一 shim 域与计数，B 在途不误恢复、B 最后退出精确还原原生快照', async () => {
    const before = snapshotDescriptors()
    const nativeEvent = globalThis.Event
    const [m1, m2] = await loadTwoInstances()

    m1.enterShimScope()
    const docWhileA = (globalThis as unknown as { document?: Document }).document
    expect(docWhileA, 'A 进入后 globalThis.document 应为 shim document').toBeDefined()

    m2.enterShimScope()
    const docWhileB = (globalThis as unknown as { document?: Document }).document
    expect(globalThis.Event, 'B 进入后全局 Event 应属于同一 shim 域').toBe(m1.ensureShim().window.Event)

    // A 先退出（非嵌套交错退出）：B 仍在途，全局必须保持 B 所见的同一 shim 域不被提前恢复
    m1.exitShimScope()
    expect((globalThis as unknown as { document?: Document }).document, 'B 仍在途，A 退出不得提前恢复原生全局').toBe(
      docWhileB,
    )
    expect(globalThis.Event, 'B 仍在途，Event 仍应为 shim Event 而非原生 Event').not.toBe(nativeEvent)

    // B 最后退出：共享计数 1→0，精确恢复最初原生快照（不得恢复成 A 的 shim 全局而泄漏）
    m2.exitShimScope()
    expectDescriptorsRestored(before)
    expect(globalThis.Event).toBe(nativeEvent)
    expect((globalThis as unknown as { document?: Document }).document).toBeUndefined()
    expect((globalThis as unknown as { window?: unknown }).window).toBeUndefined()

    // 两实例的 shim 单例本身是同一对象（同一 Window 与 customElements 注册表，不会分裂注册域）
    expect(m1.ensureShim()).toBe(m2.ensureShim())
    expect(m1.ensureShim().window).toBe(m2.ensureShim().window)
  })

  it('跨实例多次进出计数守恒、下溢幂等，且与渲染器内部第三份 shim 模块嵌套时状态一致', async () => {
    const before = snapshotDescriptors()
    const [m1, m2] = await loadTwoInstances()

    m1.enterShimScope()
    const sharedDoc = (globalThis as unknown as { document?: Document }).document
    m2.enterShimScope()
    m2.enterShimScope()
    m2.exitShimScope()
    m2.exitShimScope() // 仅实例 B 自己退出完；共享计数仍剩 A 的 1 次
    expect(
      (globalThis as unknown as { document?: Document }).document,
      'B 的两次进出都退出后 A 仍在途，全局不得恢复',
    ).toBe(sharedDoc)

    // 与渲染器自身静态引用的 shim 实例嵌套：renderToString 内部再进出作用域，全局仍属同一 shim 域
    const html = await renderToString('oas-divider', {}, '嵌套分隔线', { locale: 'zh-CN' })
    expect(html).toContain('<template shadowrootmode="open">')
    expect((globalThis as unknown as { document?: Document }).document).toBe(sharedDoc)

    m1.exitShimScope() // 共享计数归零
    expectDescriptorsRestored(before)

    // 归零后多余 exit 下溢保护：不改写已恢复的原生全局，后续新一轮进出仍正常
    m1.exitShimScope()
    m2.exitShimScope()
    expectDescriptorsRestored(before)
    m2.enterShimScope()
    expect((globalThis as unknown as { document?: Document }).document).toBe(sharedDoc)
    m2.exitShimScope()
    expectDescriptorsRestored(before)
    expect(ensureShim()).toBe(m1.ensureShim())
  })
})

describe('@oas-ui/ssr shim 全局作用域：宿主已有 DOM 环境收养模式', () => {
  interface ScopeStateLike {
    depth: number
    snapshot: Array<[string, PropertyDescriptor | undefined]> | null
    markerSnapshot?: unknown
    shim: { window: unknown; document: Document; customElements: CustomElementRegistry } | null
  }

  const scopeKey = Symbol.for('@oas-ui/ssr/shim-scope/v1')
  const getState = () =>
    (globalThis as unknown as Record<symbol, ScopeStateLike | undefined>)[scopeKey] as ScopeStateLike | undefined

  let before: Map<string, PropertyDescriptor | undefined>
  let beforeMarkerDesc: PropertyDescriptor | undefined
  let createdWindows: HappyWindow[]

  function readGlobal(name: string): unknown {
    return (globalThis as unknown as Record<string, unknown>)[name]
  }

  function defineOnGlobal(name: string, value: unknown): void {
    Object.defineProperty(globalThis, name, {
      value,
      writable: true,
      configurable: true,
      enumerable: true,
    })
  }

  /** 把 winA 的 DOM 全局挂到 globalThis，模拟宿主已有 happy-dom 环境（vitest 风格 window===globalThis 或原生 Window 风格） */
  function mountAmbientWindow(win: HappyWindow, mode: 'raw-window' | 'vitest-global'): void {
    defineOnGlobal('window', mode === 'vitest-global' ? globalThis : win)
    for (const name of SHIM_GLOBAL_NAMES) {
      if (name === 'window') continue
      const value = (win as unknown as Record<string, unknown>)[name]
      if (value === undefined) continue
      defineOnGlobal(name, value)
    }
    if (mode === 'vitest-global') {
      Object.defineProperty(win.document, 'defaultView', {
        get: () => globalThis,
        enumerable: true,
        configurable: true,
      })
    }
  }

  beforeEach(() => {
    before = snapshotDescriptors()
    beforeMarkerDesc = Object.getOwnPropertyDescriptor(globalThis, '__OAS_SSR__')
    createdWindows = []
    const st = getState()
    expect(st?.depth ?? 0, '前置：进入用例前共享作用域计数应为 0').toBe(0)
  })

  afterEach(() => {
    const st = getState()
    while (st && st.depth > 0) exitShimScope()
    for (const [name, desc] of before) {
      if (desc) Object.defineProperty(globalThis, name, desc)
      else Reflect.deleteProperty(globalThis, name)
    }
    if (beforeMarkerDesc) Object.defineProperty(globalThis, '__OAS_SSR__', beforeMarkerDesc)
    else Reflect.deleteProperty(globalThis, '__OAS_SSR__')
    if (st) {
      st.snapshot = null
      st.markerSnapshot = null
      st.shim = null
    }
    for (const win of createdWindows) {
      ;(win as unknown as { happyDOM?: { cancelAsync?: () => void } }).happyDOM?.cancelAsync?.()
    }
    expectDescriptorsRestored(before)
  })

  function makeWindow(): HappyWindow {
    const win = new HappyWindow({ url: 'http://localhost/' })
    createdWindows.push(win)
    return win
  }

  it('vitest 风格宿主 happy-dom：进入作用域不替换既有全局，shim 收养宿主 window/document/customElements，退出精确恢复原描述符', () => {
    const winA = makeWindow()
    mountAmbientWindow(winA, 'vitest-global')
    defineOnGlobal('__OAS_SSR__', false)
    const ambientBefore = snapshotDescriptors()
    const ambientMarkerDesc = Object.getOwnPropertyDescriptor(globalThis, '__OAS_SSR__')
    const ambientCustomElements = readGlobal('customElements')

    enterShimScope()
    try {
      expect(readGlobal('window'), 'window 已存在，收养模式不得替换').toBe(globalThis)
      expect(readGlobal('document'), 'document 已存在，收养模式不得替换').toBe(winA.document)
      expect(readGlobal('customElements'), 'customElements 已存在，注册表身份不得改变').toBe(ambientCustomElements)
      expect(readGlobal('customElements')).toBe(winA.customElements)
      expect(readGlobal('HTMLElement')).toBe(winA.HTMLElement)
      expect(readGlobal('Event')).toBe(winA.Event)
      expect(readGlobal('CustomEvent')).toBe(winA.CustomEvent)
      expect(readGlobal('EventTarget'), '宿主已有同源 EventTarget 时不得替换').toBe(winA.EventTarget)

      const shim = ensureShim()
      expect(shim.document, 'shim.document 应收养宿主 document').toBe(winA.document)
      expect(shim.customElements, 'shim.customElements 应收养宿主注册表').toBe(winA.customElements)
      expect(shim.window, 'shim.window 应与宿主 window 一致').toBe(readGlobal('window'))
      expect((readGlobal('window') as Window & { __OAS_SSR__?: boolean }).__OAS_SSR__).toBe(true)
    } finally {
      exitShimScope()
    }

    expectDescriptorsRestored(ambientBefore)
    expect(Object.getOwnPropertyDescriptor(globalThis, '__OAS_SSR__')).toEqual(ambientMarkerDesc)
    expect(readGlobal('__OAS_SSR__')).toBe(false)
  })

  it('两个不同 Window 实例交叠：SSR 在途作用域内宿主客户端异步模块求值仍注册进原注册表，组件升级同域不分裂', async () => {
    const winA = makeWindow() // 宿主客户端 ambient Window
    const winB = makeWindow() // 另一个无关 Window（自建/其他作用域对照）
    expect(winA.customElements).not.toBe(winB.customElements)

    // 预占一个仅存在于宿主注册表、与稍后 SSR 渲染无关的 tag
    class PreExisting extends winA.HTMLElement {}
    winA.customElements.define('x-pre-existing', PreExisting)

    // 在挂载宿主 DOM 全局前预热自建 shim（确保进程内确有另一个自建 Window 注册表存在，不是空对照）
    const ownedShim = ensureShim()
    expect(ownedShim.customElements).not.toBe(winA.customElements)
    mountAmbientWindow(winA, 'raw-window')
    const ambientBefore = snapshotDescriptors()

    let releaseClient!: () => void
    const clientGate = new Promise<void>((resolve) => {
      releaseClient = resolve
    })
    // 模拟 client.test.ts 在途 `import('@oas-ui/ui')`：先 await，待 SSR 作用域在途后才求值类并注册
    const inflightClientModule = (async () => {
      await clientGate
      const Ctor = class extends globalThis.HTMLElement {}
      globalThis.customElements.define('x-inflight-client', Ctor)
      return Ctor
    })()

    enterShimScope()
    try {
      expect(readGlobal('window')).toBe(winA)
      expect(readGlobal('document')).toBe(winA.document)
      expect(readGlobal('customElements'), '在途窗口内全局 customElements 不得被换成另一个 Window 的注册表').toBe(
        winA.customElements,
      )
      expect(readGlobal('customElements')).not.toBe(ownedShim.customElements)
      expect(ensureShim().customElements, 'shim.customElements 必须与宿主注册表统一').toBe(winA.customElements)
      expect(ensureShim().document).toBe(winA.document)

      releaseClient()
      const ClientComp = await inflightClientModule
      expect(winA.customElements.get('x-inflight-client'), '宿主注册表必须直接拿到在途注册的组件').toBe(ClientComp)
      expect(ensureShim().customElements.get('x-inflight-client')).toBe(ClientComp)
      expect(ownedShim.customElements.get('x-inflight-client'), '组件注册不得劈进自建 shim 注册表').toBeUndefined()

      // SSR 侧经收养后的 document/customElements 定义并实例化组件，与客户端同域可升级
      const SsrComp = class extends globalThis.HTMLElement {}
      ensureShim().customElements.define('x-inflight-ssr', SsrComp)
      const el = ensureShim().document.createElement('x-inflight-ssr')
      expect(el).toBeInstanceOf(SsrComp)
      expect(el).toBeInstanceOf(winA.HTMLElement)
      expect(winA.customElements.get('x-pre-existing')).toBe(PreExisting)
    } finally {
      releaseClient()
      exitShimScope()
    }

    const ClientCompAfter = winA.customElements.get('x-inflight-client')
    expect(ClientCompAfter, '作用域退出后组件仍留在宿主原注册表，未困在被丢弃的 shim 注册表').toBeDefined()
    expect(winB.customElements.get('x-inflight-client')).toBeUndefined()
    expectDescriptorsRestored(ambientBefore)
  })

  it('半成品环境防混装：仅有 document 缺少 customElements/window/HTMLElement 时走收养路径，从同一 realm 补齐且只恢复安装项', () => {
    const winA = makeWindow()
    expect(Object.getOwnPropertyDescriptor(globalThis, 'customElements')).toBeUndefined()
    expect(Object.getOwnPropertyDescriptor(globalThis, 'window')).toBeUndefined()
    expect(Object.getOwnPropertyDescriptor(globalThis, 'HTMLElement')).toBeUndefined()

    // 只放 document（不放入 window/customElements/HTMLElement）：怪异半成品态不得触发整窗自建替换 document
    defineOnGlobal('document', winA.document)
    const beforeDocDesc = Object.getOwnPropertyDescriptor(globalThis, 'document')
    const nativeEventDesc = Object.getOwnPropertyDescriptor(globalThis, 'Event')

    enterShimScope()
    try {
      expect(readGlobal('document'), '已存在的 document 不得被自建 shim document 替换').toBe(winA.document)
      expect(readGlobal('customElements'), '缺失的 customElements 应从 document 所属 Window 补齐').toBe(
        winA.customElements,
      )
      expect(readGlobal('HTMLElement')).toBe(winA.HTMLElement)
      expect(ensureShim().document).toBe(winA.document)
      expect(ensureShim().customElements).toBe(winA.customElements)

      const HalfComp = class extends globalThis.HTMLElement {}
      globalThis.customElements.define('x-half-baked', HalfComp)
      const el = globalThis.document.createElement('x-half-baked')
      expect(el).toBeInstanceOf(HalfComp)
      expect(winA.customElements.get('x-half-baked')).toBe(HalfComp)
    } finally {
      exitShimScope()
    }

    expect(Object.getOwnPropertyDescriptor(globalThis, 'document'), '未安装过的 document 不应被恢复逻辑改动').toEqual(
      beforeDocDesc,
    )
    expect(readGlobal('document')).toBe(winA.document)
    expect(
      Object.getOwnPropertyDescriptor(globalThis, 'customElements'),
      '本次安装过的 customElements 退出后应恢复缺失',
    ).toBeUndefined()
    expect(Object.getOwnPropertyDescriptor(globalThis, 'window')).toBeUndefined()
    expect(Object.getOwnPropertyDescriptor(globalThis, 'HTMLElement')).toBeUndefined()
    expect(Object.getOwnPropertyDescriptor(globalThis, 'Event')).toEqual(nativeEventDesc)
  })

  it('收养模式 EventTarget：宿主已有原生 EventTarget（与 winA 不同源）时不替换，退出恢复原描述符', () => {
    const winA = makeWindow()
    mountAmbientWindow(winA, 'vitest-global')
    const nativeEventTargetDesc = before.get('EventTarget')
    expect(nativeEventTargetDesc).toBeDefined()

    Object.defineProperty(globalThis, 'EventTarget', nativeEventTargetDesc!)
    const withNativeEtBefore = snapshotDescriptors()
    enterShimScope()
    try {
      expect(readGlobal('EventTarget'), '宿主已有的 EventTarget 身份在收养模式下不得改变').toBe(
        nativeEventTargetDesc!.value,
      )
      expect(ensureShim().document, 'shim 仍收养宿主 document').toBe(winA.document)
    } finally {
      exitShimScope()
    }
    expectDescriptorsRestored(withNativeEtBefore)
  })

  it('收养模式 EventTarget：独立宿主 Window 挂载下缺失 EventTarget 时从该宿主 Window 补齐，退出恢复为未定义', () => {
    const winA = makeWindow()
    mountAmbientWindow(winA, 'raw-window')
    expect(Reflect.deleteProperty(globalThis, 'EventTarget')).toBe(true)
    const missingEtBefore = snapshotDescriptors()

    enterShimScope()
    try {
      expect(readGlobal('EventTarget'), '缺失的 EventTarget 应从宿主 Window 同域补齐').toBe(winA.EventTarget)
    } finally {
      exitShimScope()
    }
    expectDescriptorsRestored(missingEtBefore)
    expect(Object.getOwnPropertyDescriptor(globalThis, 'EventTarget')).toBeUndefined()
  })

  it('收养模式下跨副本共享计数交错退出：B 未退出前不提前恢复全局与 __OAS_SSR__ 标记', async () => {
    const winA = makeWindow()
    mountAmbientWindow(winA, 'vitest-global')
    const ambientBefore = snapshotDescriptors()
    const ambientMarkerDesc = Object.getOwnPropertyDescriptor(globalThis, '__OAS_SSR__')

    vi.resetModules()
    const m1 = (await import('./shim.js')) as unknown as {
      enterShimScope: () => void
      exitShimScope: () => void
    }
    vi.resetModules()
    const m2 = (await import('./shim.js')) as unknown as {
      enterShimScope: () => void
      exitShimScope: () => void
    }

    m1.enterShimScope()
    m2.enterShimScope()
    try {
      expect((readGlobal('window') as Window & { __OAS_SSR__?: boolean }).__OAS_SSR__).toBe(true)
      m1.exitShimScope()
      expect(readGlobal('customElements'), 'A 先退出但 B 仍在途：全局注册表保持收养态').toBe(winA.customElements)
      expect((readGlobal('window') as Window & { __OAS_SSR__?: boolean }).__OAS_SSR__).toBe(true)
      m2.exitShimScope()
    } finally {
      while ((getState()?.depth ?? 0) > 0) exitShimScope()
    }

    expectDescriptorsRestored(ambientBefore)
    expect(Object.getOwnPropertyDescriptor(globalThis, '__OAS_SSR__')).toEqual(ambientMarkerDesc)
  })
})
