import { describe, it, expect, beforeAll } from 'vitest'

/**
 * @oas-ui/next 客户端注册引导单测。
 *
 * 断言 `OasRegistry`（"use client"）的副作用导入 `@oas-ui/ui`
 * 在客户端环境完成组件全局注册（customElements.define），组件本身零 DOM、
 * 原样透传 children。真实 App Router 环境由 Next 的 client reference
 * 机制执行，vitest 在 happy-dom 环境等价验证副作用与渲染契约。
 */
describe('@oas-ui/next OasRegistry', () => {
  let OasRegistry: (props: { children?: unknown }) => unknown

  beforeAll(
    async () => {
      // 动态 import：先触发 @oas-ui/ui 副作用注册，再取组件
      const mod = await import('./client.js')
      OasRegistry = mod.OasRegistry as (props: { children?: unknown }) => unknown
    },
    // 该 hook 要重导入整条 @oas-ui/ui 注册链（数百个组件模块），单跑实测 ≈3.9s；
    // 默认 hookTimeout（10s）在全量 `pnpm test` 高负载并行时会被顶到（曾偶发把 suite 拖红）。
    // 取单跑实测的 ~4 倍（15s）：负载敏感但只在真正卡死时才失败，不再拿临界值赌调度。
    15_000,
  )

  it('副作用注册：客户端环境动态导入完成后 oas-* 组件全局注册（customElements.define）', async () => {
    // 守卫式动态导入是异步注册：单次轮询检查全部 tag（串行逐项 poll 的预算会在慢机上
    // 被第一个 tag 吃满，用例以超时而非断言失败结束，且后续 tag 没机会跑）
    const tags = ['oas-button', 'oas-table', 'oas-modal', 'oas-input']
    await expect.poll(() => tags.every((t) => isTagRegistered(t)), { timeout: 12_000, interval: 100 }).toBe(true)
    for (const tag of tags) expect(isTagRegistered(tag)).toBe(true)
  }, 15_000)

  it('组件零 DOM：原样透传 children', () => {
    const children = createChildren()
    expect(OasRegistry({ children })).toBe(children)
  })

  it('无 children 时返回 null（零 DOM）', () => {
    expect(OasRegistry({})).toBeNull()
    expect(OasRegistry(undefined as never)).toBeNull()
  })
})

function createChildren(): unknown {
  // 用普通对象模拟 ReactNode 引用，直接断言「透传同一引用、无包装」
  return { $$typeof: Symbol.for('react.element'), key: null, props: {}, type: 'div' }
}

/**
 * 双注册表兜底：ambient customElements 或共享作用域状态中的 shim.customElements 任一命中即算注册成功，
 * 消除「动态装载期间模块求值落在进程内哪个注册表」的调度偶然性。
 */
function isTagRegistered(tag: string): boolean {
  if (customElements.get(tag) != null) return true
  const scopeState = (globalThis as unknown as Record<symbol, unknown>)[Symbol.for('@oas-ui/ssr/shim-scope/v1')] as
    | { shim?: { customElements?: CustomElementRegistry } | null }
    | undefined
  return scopeState?.shim?.customElements?.get(tag) != null
}
