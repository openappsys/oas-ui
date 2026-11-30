/**
 * @oas-ui/nuxt —— Nuxt 3/4 module。
 *
 * `modules: ['@oas-ui/nuxt']` 引入后自动完成四件事：
 *
 * 1. **Vue isCustomElement**：setup 阶段写入 `nuxt.options.vue.compilerOptions.isCustomElement`
 *    （Nuxt 4 实际读取的位置），并保留 `vite:extendConfig` 钩子兼容早期 Nuxt 3；
 *    `oas-*` 前缀与既有配置合并（支持函数/RegExp/布尔），Vue 不再把 `oas-*`
 *    当组件解析、不再告警；
 * 2. **theme CSS 注入**：`@oas-ui/theme` 自动追加到 `nuxt.options.css`（DSD 快照
 *    引用的 `--oas-*` token 定义在 theme 的 `:root`，页面必须引入否则 token 回落透明）。
 *    可用 `oasUi: { theme: false }` 关闭，或传自定义 CSS 入口替换；
 * 3. **SSR helper 自动导入（server-only）**：`renderOasToString` / `useOasRender`（来自
 *    `@oas-ui/nuxt/ssr`）经 `addServerImports` 注册——只在 Nitro 上下文（server/api、
 *    server routes/middleware/utils）可自动导入，不进客户端 bundle（@oas-ui/ssr 依赖
 *    happy-dom，进客户端即崩溃；issue #2 复核：此前用 universal `addImports`，页面 setup
 *    调用会把 5.54MB 渲染器打进客户端）。Vue 页面与 server components 不在覆盖范围
 *    （实测 Nuxt 4：页面 bundle 不注入 server imports）——这些位置用显式
 *    `import { renderOasToString } from '@oas-ui/nuxt/ssr'`；
 * 4. **客户端组件注册**：经 `addPluginTemplate` 注入 `.client` 插件，客户端自动
 *    `import('@oas-ui/ui')` 完成全量注册（对齐 `@oas-ui/next` 的 OasRegistry 语义）——
 *    模板直写 `<oas-*>` 的页面 upgrade 后由组件接管交互。可用
 *    `oasUi: { clientRegister: false }` 关闭后自写插件按需注册。
 *
 * SSR（DSD 快照）的可用接法见文档站「SSR 边界策略」Nuxt 节：v-html 承载 DSD 与 Vue
 * 水合本质冲突（不可行），可行路径是 Nitro 原样 HTML 路由或纯 CSR 模板直写。
 */
import { addPluginTemplate, addServerImports, defineNuxtModule } from '@nuxt/kit'
import type { NuxtModule } from '@nuxt/schema'

export interface ModuleOptions {
  /**
   * 是否自动注入 `@oas-ui/theme` 的全局 CSS（默认 `true`）。
   * 传字符串时视为自定义 CSS 入口；传 `false` 关闭自动注入。
   */
  theme?: boolean | string
  /** 是否注册 `renderOasToString` / `useOasRender` 的 server-only 自动导入（默认 `true`） */
  autoImports?: boolean
  /**
   * 是否注入客户端注册插件（默认 `true`）：客户端自动 `import('@oas-ui/ui')`
   * 完成全量组件注册。需要按需注册（tree-shaking 口径自控）时设 `false`
   * 并自写 `.client` 插件按需 import 组件子路径。
   */
  clientRegister?: boolean
}

/** 最小 vite vue 配置切片（compilerOptions.isCustomElement 允许函数/RegExp/布尔），避免依赖 Nuxt/Vite 类型版本 */
interface ViteVueOptionsLike {
  compilerOptions?: { isCustomElement?: unknown }
}
interface ViteConfigLike {
  vue?: ViteVueOptionsLike
}

/** 供测试复用的最小 Nuxt 切片 */
export interface NuxtLike {
  options: { css: string[]; vue?: ViteVueOptionsLike }
  hook: (name: string, fn: (config: unknown) => void) => void
}

/** `oas-*` 自定义元素判定：Vue 对这类 tag 一律按原生自定义元素处理 */
export function isOasElement(tag: string): boolean {
  return typeof tag === 'string' && tag.startsWith('oas-')
}

/**
 * 合并 isCustomElement：`oas-*` 恒为 true，其余委托给既有配置
 * （函数 / RegExp / true），空则一律 false（保留 Vue 默认行为）。
 */
export function mergeIsCustomElement(existing: unknown): (tag: string) => boolean {
  return (tag: string) => {
    if (isOasElement(tag)) return true
    if (typeof existing === 'function') return (existing as (tag: string) => boolean)(tag)
    if (existing instanceof RegExp) return existing.test(tag)
    return existing === true
  }
}

/** 把 isCustomElement 配置写进 vite 的 vue compilerOptions（就地修改 config） */
export function applyVueIsCustomElement(config: unknown): void {
  const viteConfig = config as ViteConfigLike
  const vue = viteConfig.vue ?? (viteConfig.vue = {})
  const compilerOptions = (vue.compilerOptions ??= {}) as { isCustomElement?: unknown }
  compilerOptions.isCustomElement = mergeIsCustomElement(compilerOptions.isCustomElement)
}

/**
 * 把 isCustomElement 写进 Nuxt 的 `vue.compilerOptions`（Nuxt 4 实际读取的配置位置）。
 *
 * Nuxt 4 构建期用 `vuePlugin(nuxtResolvedConfig.vue)` 创建插件，模块必须在 setup 阶段
 * 直接写 `nuxt.options.vue.compilerOptions`；仅靠 `vite:extendConfig` 修改 config.vue
 * 在 Nuxt 4 实测不生效（模板里的 `oas-*` 被当作未解析组件，SSR 输出只剩注释占位）。
 * 两条路径都保留：Nuxt 3 早期版本仍走 vite hook。
 */
export function applyNuxtVueIsCustomElement(options: { vue?: ViteVueOptionsLike }): void {
  const vue = options.vue ?? (options.vue = {})
  const compilerOptions = (vue.compilerOptions ??= {}) as { isCustomElement?: unknown }
  compilerOptions.isCustomElement = mergeIsCustomElement(compilerOptions.isCustomElement)
}

/** theme 选项 → 实际注入的 CSS 入口（仅 false 显式关闭 → 不注入；undefined 视为默认开） */
export function resolveThemeEntry(theme: boolean | string | undefined): string | null {
  if (theme === false) return null
  return typeof theme === 'string' ? theme : '@oas-ui/theme'
}

/** SSR helper 自动导入清单（模块 setup 与测试共用同一数据源）——经 addServerImports 注册为 server-only */
export function oasAutoImports(): Array<{ name: string; from: string }> {
  return [
    { name: 'renderOasToString', from: '@oas-ui/nuxt/ssr' },
    { name: 'useOasRender', from: '@oas-ui/nuxt/ssr' },
  ]
}

/**
 * 客户端注册插件模板（独立导出便于单测直接驱动）。
 *
 * 文件名 `.client` 后缀是 Nuxt 的 client-only 插件约定：只在客户端 bundle 装载，
 * 服务端永不求值（Node 无 DOM，求值 `@oas-ui/ui` 的 `class extends HTMLElement` 会崩）。
 * 插件在应用挂载前 await 完成注册——DSD 快照水合时组件已就位，不闪动、不二次渲染。
 *
 * 取舍（tree-shaking 口径）：全量入口副作用导入把组件库打成一个异步 chunk 一次注册，
 * 换「模板直写 `<oas-*>` 零配置」；需要按需注册的使用者设 `clientRegister: false`
 * 并自写 `.client` 插件按组件子路径 import（全量 chunk 即不再产生）。
 */
export function oasClientPluginTemplate(): { filename: string; getContents: () => string } {
  return {
    filename: 'oas-ui-register.client.mjs',
    getContents: () => `// 由 @oas-ui/nuxt 生成：客户端注册全部 oas-* 组件（全量入口副作用导入，应用挂载前完成）。
// 需要按需注册时设 oasUi: { clientRegister: false } 并自写 .client 插件按组件子路径 import。
import { defineNuxtPlugin } from '#app'

export default defineNuxtPlugin(async () => {
  await import('@oas-ui/ui')
})
`,
  }
}

/**
 * module 安装逻辑（独立函数便于单测直接驱动；defaults 由 defineNuxtModule 合并）。
 */
export function setupOasModule(options: ModuleOptions, nuxt: NuxtLike): void {
  if (options.autoImports !== false) {
    // server-only 注册：@oas-ui/ssr 依赖 happy-dom，universal addImports 会把它打进
    // 客户端 bundle（issue #2 复核：5.54MB、页面 setup 调用即浏览器崩溃）
    for (const imp of oasAutoImports()) addServerImports(imp)
  }

  if (options.clientRegister !== false) {
    addPluginTemplate(oasClientPluginTemplate())
  }

  const themeEntry = resolveThemeEntry(options.theme)
  if (themeEntry && !nuxt.options.css.includes(themeEntry)) {
    nuxt.options.css.push(themeEntry)
  }

  // Nuxt 4 真正读取的配置位置（setup 阶段即生效）；vite hook 保留给早期 Nuxt 3
  applyNuxtVueIsCustomElement(nuxt.options)

  nuxt.hook('vite:extendConfig', (config) => {
    applyVueIsCustomElement(config)
  })
}

const oasNuxtModule: NuxtModule<ModuleOptions> = defineNuxtModule<ModuleOptions>({
  meta: {
    name: '@oas-ui/nuxt',
    configKey: 'oasUi',
    compatibility: { nuxt: '>=3.0.0' },
  },
  defaults: {
    theme: true,
    autoImports: true,
    clientRegister: true,
  },
  setup(options, nuxt) {
    setupOasModule(options, nuxt as unknown as NuxtLike)
  },
})

export default oasNuxtModule
