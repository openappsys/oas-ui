// @vitest-environment node
import { describe, it, expect, vi, afterEach } from 'vitest'
import { renderToString } from './index.js'
import { ensureShim } from './shim.js'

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
 * 2. 在途 `renderToString` 归零后，17 个注入项的原始属性描述符逐项精确恢复（原生 Event/CustomEvent/
 *    navigator 复原，Node 原生没有的 window/document/HTMLElement 恢复为未定义）；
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

  it('裸 Node 起始无 window/document/HTMLElement，渲染后 17 项全局描述符恢复且原生 EventTarget 派发不抛', async () => {
    expect(Object.getOwnPropertyDescriptor(globalThis, 'HTMLElement')).toBeUndefined()
    expect(Object.getOwnPropertyDescriptor(globalThis, 'window')).toBeUndefined()
    expect(Object.getOwnPropertyDescriptor(globalThis, 'document')).toBeUndefined()
    const nativeEvent = globalThis.Event
    const before = snapshotDescriptors()

    const html = await renderToString('oas-button', { type: 'primary' }, '提交', { locale: 'zh-CN' })
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('提交')

    expectDescriptorsRestored(before)
    expect(globalThis.Event).toBe(nativeEvent)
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
    const seen: Array<{ docIsShim: boolean; eventIsShim: boolean; winIsShim: boolean }> = []
    const spy = vi.spyOn(shim.document, 'createElement').mockImplementation(((tagName: string, options?: unknown) => {
      seen.push({
        docIsShim: (globalThis as { document?: unknown }).document === shim.document,
        eventIsShim: (globalThis.Event as unknown) === (shim.window.Event as unknown),
        winIsShim: (globalThis as { window?: unknown }).window === shim.window,
      })
      return (originalCreateElement as (t: string, o?: unknown) => HTMLElement)(tagName, options)
    }) as typeof shim.document.createElement)

    const html = await renderToString('oas-tag', { closable: 'true' }, '标签', { locale: 'zh-CN' })
    expect(html).toContain('标签')
    expect(seen.length).toBeGreaterThan(0)
    expect(seen.every((s) => s.docIsShim && s.eventIsShim && s.winIsShim)).toBe(true)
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

  afterEach(() => {
    // 测试隔离兜底：即便 RED 断言中途抛错，也把 17 项全局与共享计数恢复干净，不串后续用例
    for (const name of SHIM_GLOBAL_NAMES) Reflect.deleteProperty(globalThis, name)
    const st = (globalThis as unknown as Record<symbol, { depth?: number; snapshot?: unknown } | undefined>)[
      Symbol.for('@oas-ui/ssr/shim-scope/v1')
    ]
    if (st) {
      st.depth = 0
      st.snapshot = null
    }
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
