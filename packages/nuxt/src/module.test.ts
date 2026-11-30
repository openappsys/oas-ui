import { describe, it, expect, vi, beforeEach } from 'vitest'

/**
 * @oas-ui/nuxt module 单测。
 *
 * 不要求真跑 Nuxt 全量构建（仓库未装 nuxt，@nuxt/kit 为 peerDeps，消费者侧提供）；
 * 断言维度：module 定义存在、vite 钩子把 isCustomElement 注入、theme CSS 注入、
 * SSR helper 经 addServerImports 注册（server-only，不进客户端 bundle）、
 * 客户端注册插件模板（.client 后缀、全量入口副作用导入）、纯函数合并语义。
 */

// 先 mock @nuxt/kit（hoisted），再动态 import module.js，保证 defineNuxtModule/addServerImports/
// addPluginTemplate/addImports 被拦截。
// defineModuleCalls 用普通数组记录 defineNuxtModule 的调用实参：Vitest 5 在「模块求值（收集）」
// 与「用例执行」之间会重置 vi.fn 的调用记录（实测模块求值时 calls=1、用例内读回 0），
// 数组数据不受该重置影响，断言口径不变（module 恰经 defineNuxtModule 定义一次）。
const { addImportsMock, addServerImportsMock, addPluginTemplateMock, defineNuxtModuleMock, defineModuleCalls } =
  vi.hoisted(() => {
    const defineModuleCalls: unknown[] = []
    return {
      addImportsMock: vi.fn(),
      addServerImportsMock: vi.fn(),
      addPluginTemplateMock: vi.fn(),
      defineModuleCalls,
      defineNuxtModuleMock: vi.fn((def: unknown) => {
        defineModuleCalls.push(def)
        return def
      }),
    }
  })

vi.mock('@nuxt/kit', () => ({
  defineNuxtModule: defineNuxtModuleMock,
  addImports: addImportsMock,
  addServerImports: addServerImportsMock,
  addPluginTemplate: addPluginTemplateMock,
}))

const {
  default: nuxtModuleRaw,
  isOasElement,
  mergeIsCustomElement,
  resolveThemeEntry,
  oasAutoImports,
  oasClientPluginTemplate,
  setupOasModule,
} = await import('./module.js')

/**
 * 运行时 mock 的 defineNuxtModule 直接把定义对象原样返回（不做 NuxtModule 包装），
 * 而类型层面 import 到的是 NuxtModule 包装类型（vi.mock 只改运行时不改类型），
 * 故对 default 导出按「定义对象」形态投射后再断言。
 */
interface ModuleDefShape {
  meta: { name: string; configKey?: string }
  defaults: Record<string, unknown>
  setup: (options: unknown, nuxt: unknown) => void
}
const nuxtModule = nuxtModuleRaw as unknown as ModuleDefShape

function createFakeNuxt() {
  const hooks = new Map<string, Array<(config: unknown) => void>>()
  const options: { css: string[]; vue?: { compilerOptions?: { isCustomElement?: unknown } } } = { css: [] }
  return {
    options,
    hook: vi.fn((name: string, fn: (config: unknown) => void) => {
      hooks.set(name, [...(hooks.get(name) ?? []), fn])
    }),
    hooks,
  }
}

describe('@oas-ui/nuxt module 定义', () => {
  beforeEach(() => {
    // 只清 setup 内会新增的调用；defineNuxtModule 的模块装载期调用记录
    // 由 defineModuleCalls 数组保存（vi.fn 的 mock.calls 会被 Vitest 重置，见文件头注释）
    addImportsMock.mockClear()
    addServerImportsMock.mockClear()
    addPluginTemplateMock.mockClear()
  })

  it('module 经 defineNuxtModule 定义：meta.name / configKey / setup 就位', () => {
    // 断言经 defineNuxtModule 定义（恰一次）
    expect(defineModuleCalls).toHaveLength(1)
    expect(defineModuleCalls[0]).toBe(nuxtModule)
    expect(nuxtModule.meta?.name).toBe('@oas-ui/nuxt')
    expect(nuxtModule.meta?.configKey).toBe('oasUi')
    expect(typeof nuxtModule.setup).toBe('function')
    // defaults：theme 默认注入、autoImports 默认开启、clientRegister 默认开启
    expect(nuxtModule.defaults).toMatchObject({ theme: true, autoImports: true, clientRegister: true })
  })

  it('isOasElement：oas-* 前缀识别', () => {
    expect(isOasElement('oas-button')).toBe(true)
    expect(isOasElement('oas-table')).toBe(true)
    expect(isOasElement('button')).toBe(false)
    expect(isOasElement('o-button')).toBe(false)
    expect(isOasElement('')).toBe(false)
  })

  it('mergeIsCustomElement：oas-* 恒 true，其余委托既有配置', () => {
    const fn = mergeIsCustomElement((tag: string) => tag === 'x-widget')
    expect(fn('oas-button')).toBe(true)
    expect(fn('x-widget')).toBe(true)
    expect(fn('div')).toBe(false)

    // RegExp 形态
    const re = mergeIsCustomElement(/^my-/)
    expect(re('oas-tag')).toBe(true)
    expect(re('my-box')).toBe(true)
    expect(re('div')).toBe(false)

    // 布尔 true 形态：非 oas-* 一律 true（既有配置即全量自定义元素）
    const bool = mergeIsCustomElement(true)
    expect(bool('anything')).toBe(true)
    expect(bool('oas-tag')).toBe(true)

    // 无既有配置：仅 oas-* 命中
    const none = mergeIsCustomElement(undefined)
    expect(none('oas-button')).toBe(true)
    expect(none('div')).toBe(false)
  })

  it('resolveThemeEntry：默认 true → @oas-ui/theme；字符串 → 自定义入口；false → 不注入', () => {
    expect(resolveThemeEntry(true)).toBe('@oas-ui/theme')
    expect(resolveThemeEntry(undefined)).toBe('@oas-ui/theme')
    expect(resolveThemeEntry('~/assets/oas.css')).toBe('~/assets/oas.css')
    expect(resolveThemeEntry(false)).toBeNull()
  })

  it('oasAutoImports：renderOasToString / useOasRender 指向 @oas-ui/nuxt/ssr', () => {
    expect(oasAutoImports()).toEqual([
      { name: 'renderOasToString', from: '@oas-ui/nuxt/ssr' },
      { name: 'useOasRender', from: '@oas-ui/nuxt/ssr' },
    ])
  })

  it('setup：theme CSS 注入 nuxt.options.css（去重）', () => {
    const fake = createFakeNuxt()
    setupOasModule({ theme: true, autoImports: false }, fake)
    expect(fake.options.css).toEqual(['@oas-ui/theme'])

    // 二次注入去重（已有同入口不再 push）
    setupOasModule({ theme: true, autoImports: false }, fake)
    expect(fake.options.css).toEqual(['@oas-ui/theme'])

    // theme: false 不注入
    const off = createFakeNuxt()
    setupOasModule({ theme: false, autoImports: false }, off)
    expect(off.options.css).toEqual([])

    // 自定义 CSS 入口
    const custom = createFakeNuxt()
    setupOasModule({ theme: '~/assets/oas.css', autoImports: false }, custom)
    expect(custom.options.css).toEqual(['~/assets/oas.css'])
  })

  it('setup：直接写 Nuxt 4 的 vue.compilerOptions.isCustomElement（vite hook 之外的真实生效路径）', () => {
    const fake = createFakeNuxt()
    setupOasModule({ theme: false, autoImports: false }, fake)
    const isCustomElement = fake.options.vue?.compilerOptions?.isCustomElement as (tag: string) => boolean
    expect(typeof isCustomElement).toBe('function')
    expect(isCustomElement('oas-button')).toBe(true)
    expect(isCustomElement('oas-form-item')).toBe(true)
    expect(isCustomElement('div')).toBe(false)

    // 既有配置（函数形态）保留
    const withExisting = createFakeNuxt()
    withExisting.options.vue = { compilerOptions: { isCustomElement: (t: string) => t === 'x-widget' } }
    setupOasModule({ theme: false, autoImports: false }, withExisting)
    const merged = withExisting.options.vue!.compilerOptions!.isCustomElement as (tag: string) => boolean
    expect(merged('x-widget')).toBe(true)
    expect(merged('oas-tag')).toBe(true)
    expect(merged('span')).toBe(false)
  })

  it('setup：注册 vite:extendConfig 钩子，钩子内把 isCustomElement 注入 vue compilerOptions', async () => {
    const fake = createFakeNuxt()
    setupOasModule({ theme: true, autoImports: false }, fake)
    expect(fake.hook).toHaveBeenCalledWith('vite:extendConfig', expect.any(Function))

    const viteHook = fake.hooks.get('vite:extendConfig')![0]!
    const config: { vue?: { compilerOptions?: Record<string, unknown> } } = {
      vue: { compilerOptions: {} },
    }
    viteHook(config)

    const isCustomElement = config.vue!.compilerOptions!.isCustomElement as (tag: string) => boolean
    expect(isCustomElement('oas-button')).toBe(true)
    expect(isCustomElement('oas-form-item')).toBe(true)
    expect(isCustomElement('div')).toBe(false)

    // 既有 isCustomElement 函数被保留
    const config2: { vue?: { compilerOptions?: Record<string, unknown> } } = {
      vue: { compilerOptions: { isCustomElement: (t: string) => t === 'x-widget' } },
    }
    viteHook(config2)
    const merged = config2.vue!.compilerOptions!.isCustomElement as (tag: string) => boolean
    expect(merged('x-widget')).toBe(true)
    expect(merged('oas-table')).toBe(true)
    expect(merged('span')).toBe(false)

    // config.vue 缺省时由钩子补齐
    const config3: { vue?: { compilerOptions?: Record<string, unknown> } } = {}
    viteHook(config3)
    expect(config3.vue).toBeDefined()
    const merged3 = config3.vue!.compilerOptions!.isCustomElement as (tag: string) => boolean
    expect(merged3('oas-empty')).toBe(true)
  })

  it('setup：SSR helper 经 addServerImports 注册为 server-only（autoImports 默认开）', () => {
    const fake = createFakeNuxt()
    setupOasModule({}, fake)
    expect(addServerImportsMock).toHaveBeenCalledWith({
      name: 'renderOasToString',
      from: '@oas-ui/nuxt/ssr',
    })
    expect(addServerImportsMock).toHaveBeenCalledWith({
      name: 'useOasRender',
      from: '@oas-ui/nuxt/ssr',
    })
    // 回归红线：SSR helper 绝不能再走 universal addImports——@oas-ui/ssr + happy-dom
    // 会被打进客户端 bundle（实测 5.54MB），页面 setup 调用即浏览器崩溃（issue #2 复核）
    expect(addImportsMock).not.toHaveBeenCalled()
  })

  it('setup：autoImports: false 不注册 server imports', () => {
    const fake = createFakeNuxt()
    setupOasModule({ autoImports: false }, fake)
    expect(addServerImportsMock).not.toHaveBeenCalled()
    expect(addImportsMock).not.toHaveBeenCalled()
  })

  it('oasClientPluginTemplate：.client 后缀文件名 + 全量入口副作用导入 + 显式 defineNuxtPlugin', () => {
    const tpl = oasClientPluginTemplate()
    // .client 后缀是 Nuxt 的 client-only 插件约定（服务端永不求值，Node 无 DOM 不崩）
    expect(tpl.filename).toMatch(/\.client\.mjs$/)
    const contents = tpl.getContents()
    expect(contents).toContain("import { defineNuxtPlugin } from '#app'")
    expect(contents).toContain("await import('@oas-ui/ui')")
    // 模板注释必须写明全量注册取舍与关闭出口（tree-shaking 口径）
    expect(contents).toContain('clientRegister')
  })

  it('setup：客户端注册插件默认注入（addPluginTemplate），clientRegister: false 关闭', () => {
    const fake = createFakeNuxt()
    setupOasModule({}, fake)
    expect(addPluginTemplateMock).toHaveBeenCalledTimes(1)
    const arg = addPluginTemplateMock.mock.calls[0]![0] as { filename: string; getContents: () => string }
    expect(arg.filename).toMatch(/\.client\.mjs$/)
    expect(arg.getContents()).toContain("await import('@oas-ui/ui')")

    addPluginTemplateMock.mockClear()
    const off = createFakeNuxt()
    setupOasModule({ clientRegister: false }, off)
    expect(addPluginTemplateMock).not.toHaveBeenCalled()
  })
})
