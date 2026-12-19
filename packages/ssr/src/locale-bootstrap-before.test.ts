// @vitest-environment node
import { describe, it, expect } from 'vitest'

/**
 * 自定义 locale 的前置条件（独立模块 / 独立进程）。
 *
 * 历史契约（core barrel 时代）：`@oas-ui/i18n` 主入口静态 import `@oas-ui/core` barrel，
 * barrel 求值 `class OASElement extends HTMLElement`——没有 shim 的裸 Node 进程抛
 * `HTMLElement is not defined`，宿主必须先完成一次 renderToString（渲染器安装 shim）
 * 再 `registerLocale()`。
 *
 * core 子路径导入批（2026-11-03）解除该耦合：i18n 主入口只静态 import
 * `@oas-ui/core/translator`（纯状态模块，零 DOM 顶层访问），裸 Node 可直接 import 与
 * 注册 locale。这放宽了前置条件：原「未 bootstrap 先注册必失败」从硬约束变为可用路径。
 * 成功路径见 `locale-bootstrap-after.test.ts`；core barrel 入口行为未变——直接 import
 * `@oas-ui/core` 在裸 Node 仍因基类求值失败（见末条断言）。
 */
describe('@oas-ui/ssr 自定义 locale 前置条件（未 bootstrap）', () => {
  it('裸 Node 环境没有 DOM 全局', () => {
    expect((globalThis as { HTMLElement?: unknown }).HTMLElement).toBeUndefined()
  })

  it('裸 Node 可直接 import @oas-ui/i18n（i18n 只依赖 core/translator 子路径，不拖 DOM 基类）', async () => {
    const i18n = (await import('@oas-ui/i18n')) as unknown as Record<string, unknown>
    expect(typeof i18n.registerLocale).toBe('function')
    expect(typeof i18n.setLocale).toBe('function')
  })

  it('core barrel 入口在裸 Node 仍因 HTMLElement 求值失败（基类契约未变）', async () => {
    await expect(import('@oas-ui/core')).rejects.toThrow(/HTMLElement is not defined/)
  })

  it('裸 Node 未装 shim 时可动态 import 渲染器读取 SSR_SNAPSHOT_VERSION（零 DOM 副作用）', async () => {
    // 前置：本进程确无 DOM 全局（shim 未安装）
    expect((globalThis as { HTMLElement?: unknown }).HTMLElement).toBeUndefined()
    // 渲染器主入口顶层只有纯数据导入（i18n 语言包 / 图标集注册 / shim 函数定义 / core 版本常量），
    // 动态 import 求值即成功且不安装 DOM shim——宿主在裸 Node 构造 SSR 片段缓存键时
    // 可直接读取导出常量，无需先触发一次渲染
    const ssr = (await import('./index.js')) as unknown as Record<string, unknown>
    expect(typeof ssr.SSR_SNAPSHOT_VERSION).toBe('string')
    expect((ssr.SSR_SNAPSHOT_VERSION as string).length).toBeGreaterThan(0)
    // 读取该常量零副作用：HTMLElement 全局仍未被注入（shim 未被触发）
    expect((globalThis as { HTMLElement?: unknown }).HTMLElement).toBeUndefined()
  })

  it('裸 Node 可直接 import @oas-ui/core/ssr-version（版本常量单一真相源，零 DOM 依赖）', async () => {
    // 前置：本进程确无 DOM 全局（shim 未安装）
    expect((globalThis as { HTMLElement?: unknown }).HTMLElement).toBeUndefined()
    // 单一真相源子路径是纯常量模块：不依赖 core barrel（barrel 求值 HTMLElement 基类会失败）、
    // 不安装 DOM shim——裸 Node 下直接求值成功，供宿主在无 DOM 进程构造缓存键
    const version = (await import('@oas-ui/core/ssr-version')) as unknown as Record<string, unknown>
    expect(typeof version.SSR_SNAPSHOT_VERSION).toBe('string')
    expect((version.SSR_SNAPSHOT_VERSION as string).length).toBeGreaterThan(0)
    // 零副作用：HTMLElement 全局仍未被注入（shim 未被触发）
    expect((globalThis as { HTMLElement?: unknown }).HTMLElement).toBeUndefined()
    // 与渲染器导出常量同源相等（同进程内两路 import 指向同一模块实例）
    const ssr = (await import('./index.js')) as unknown as Record<string, unknown>
    expect(ssr.SSR_SNAPSHOT_VERSION).toBe(version.SSR_SNAPSHOT_VERSION)
  })
})
