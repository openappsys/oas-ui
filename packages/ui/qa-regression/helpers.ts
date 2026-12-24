import { existsSync, readFileSync, statSync } from 'node:fs'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'

// 复核回归共享工具。历次人工复核发现并修复的缺陷，固化为各组件 spec 的断言防止复发。
// 覆盖：选中态可见性、纵向布局、圆角合并、hover 可读性、addon 属性存活、点击不滚动、demo 事件反馈。

// ===== 轻量 e2e fixture 通道 =====
//
// 适用面：自建 DOM / 组件实例、不依赖文档站 demo 的纯交互与边界回归 spec。
// 做法：page.route 在虚拟路径下直出最小 HTML（内联主题 token + 可选 body）+ 经 importmap
// 直连各包 dist 的真实 ESM 产物（routeDistModules 统一路由，见下）。
// 与文档站双轨共存：smoke / dark / visual / console-sweep / demo-coverage / docs-nav / llms / a11y
// 等验证文档站与 demo 本身的 spec 继续走真实文档页，不得迁入本通道。
//
// 为什么直连 ESM dist 而不用 dist/cdn.js：cdn.js 是独立全量 IIFE 构建产物，不在 `pnpm dev`
// 的 vite build --watch 覆盖范围——本地 TDD 时会把陈旧代码送进浏览器（假红/假绿，曾在
// modal-drawer-keyboard 实抓）。ESM dist 与文档站共用同一份 watch 产物，改动即生效；
// 页面 importmap 把 @oas-ui/* 裸导入映射到统一路由前缀，模块图完整性由 404 收集兜底。
// 为什么不改写文档站 HTML：文档站产物是哈希 chunk + 全站运行时，正则改写脆弱；虚拟路由直出
// 最小页面既不改产物，也不依赖构建哈希，且与既有独立 fixture spec 的机制一致（统一收口到这里）。
// 语义等价保障：主题 token 真实注入（亮/暗走 data-theme 属性）、RTL 走 html dir 属性、组件为真实
// 构建产物（shadow DOM / portal / 跨 shadow 焦点 / CSS 变量全部真实工作）、console 与 pageerror
// 由本通道统一收集返回。

// ===== 用例级 console/pageerror 零告警收集器 =====
//
// 分工：页面加载期的全站告警由 console-sweep.spec.ts 覆盖（含白名单）；
// 本收集器补「交互期」闭环——beforeEach 挂监听、afterEach 断言，
// 组件在真实交互里吐 console error/warning 或未捕获异常一律红灯。
// 不做一刀切豁免：仅逐条精确过滤已知无关噪音（正则与注释一一对应）。
/** 交互期收集的无关噪音豁免清单（每条独立注释原因，新增告警一律红灯） */
const SPEC_CONSOLE_IGNORE = [
  // 文档站第三方分析脚本（GA/gtag）：cookie 覆盖与加载提示，与组件行为无关
  /_ga_RXS142HBXF|Google Analytics|gtag/,
  // Firefox 引擎对 fixed/transform 滚动联动的性能提示（文档站页面触发），引擎级提示与组件行为无关
  /scroll-linked positioning effect/i,
  // Firefox 反跟踪启发式：第三方统计脚本（GA/gtag）加载失败/重定向时对 localhost 的
  // 「“localhost” has been classified as a bounce tracker...」提示，与组件行为无关
  /bounce tracker/i,
] as const

/** 判定 console 文本是否属于已登记的无关噪音（GA/gtag、引擎级滚动联动提示等），供各 spec 本地收集器复用同一清单 */
export function isSpecConsoleNoise(text: string): boolean {
  return SPEC_CONSOLE_IGNORE.some((re) => re.test(text))
}

export interface ConsoleAuditPage extends Page {
  /** 本页收集到的 console error/warning 与 pageerror 条目（beforeEach 由 captureConsole 初始化） */
  __oasConsole: string[]
}

/** beforeEach 调用：挂 console + pageerror 收集（error/warning 全收，仅豁免 SPEC_CONSOLE_IGNORE 逐条列明的无关噪音） */
export function captureConsole(page: Page): void {
  const p = page as ConsoleAuditPage
  p.__oasConsole = []
  page.on('pageerror', (e) => p.__oasConsole.push(`pageerror: ${e.message}`))
  page.on('console', (msg) => {
    if (msg.type() !== 'error' && msg.type() !== 'warning') return
    if (isSpecConsoleNoise(msg.text())) return
    p.__oasConsole.push(`${msg.type()}: ${msg.text()}`)
  })
}

/** afterEach 调用：断言本页交互期零 console error/warning、零未捕获异常 */
export function expectConsoleClean(page: Page): void {
  const entries = (page as ConsoleAuditPage).__oasConsole ?? []
  expect(entries, `console/pageerror 零告警（交互期）：\n${[...new Set(entries)].slice(0, 5).join('\n')}`).toEqual([])
}

const FIXTURE_PAGE_URL = '/__oas_fixture_page__'

// ===== dist ESM 直连路由（统一收口） =====
//
// 各包 dist 真实 ESM 目录（按本文件位置解析，从任意 cwd 运行都指向同一份产物）。
// dev watch（pnpm dev 的 vite build --watch）实时更新这份产物——fixture 跑的永远是最新代码，
// 与文档站同一来源；不再依赖不在 watch 覆盖范围、会陈旧的 dist/cdn.js。
const DIST_DIR_BY_PREFIX: Record<string, string> = {
  __qa_dist_ui__: fileURLToPath(new URL('../dist', import.meta.url)),
  __qa_dist_core__: fileURLToPath(new URL('../../core/dist', import.meta.url)),
  __qa_dist_i18n__: fileURLToPath(new URL('../../i18n/dist', import.meta.url)),
  __qa_dist_icons__: fileURLToPath(new URL('../../icons/dist', import.meta.url)),
}

/** 页面 importmap：@oas-ui/* 精确入口 + 前缀映射 → 统一路由前缀（dist ESM 产物的裸导入靠它解析） */
export const DIST_IMPORTMAP = JSON.stringify({
  imports: {
    '@oas-ui/ui': '/__qa_dist_ui__/index.js',
    '@oas-ui/ui/': '/__qa_dist_ui__/',
    '@oas-ui/core': '/__qa_dist_core__/index.js',
    '@oas-ui/core/': '/__qa_dist_core__/',
    '@oas-ui/i18n': '/__qa_dist_i18n__/index.js',
    '@oas-ui/i18n/': '/__qa_dist_i18n__/',
    '@oas-ui/icons': '/__qa_dist_icons__/index.js',
    '@oas-ui/icons/': '/__qa_dist_icons__/',
  },
})

/** packages/theme/index.css：主题 token（fixture 内联，保证组件样式正常解析） */
const themeCssPath = fileURLToPath(new URL('../../theme/index.css', import.meta.url))
let themeCssCache: string | null = null
/** 主题 token CSS 文本（带缓存）：各 fixture 页 head 内联，供组件样式解析亮/暗 token */
export function fixtureThemeCss(): string {
  return (themeCssCache ??= readFileSync(themeCssPath, 'utf8'))
}

/** routeDistModules 的路由句柄：missing 收集 dist 模块 404 明细（防静默超时，失败诊断用） */
export interface DistRoutes {
  /** 路由未命中（404）的请求相对路径（`前缀/子路径` 形式，去重靠调用方） */
  missing: string[]
}

/** 同一 page 只注册一次路由（WeakMap 守卫，重复调用复用同一句柄，路由不叠加） */
const distRoutesByPage = new WeakMap<Page, DistRoutes>()

// 浏览器 ESM 模块图按 URL 字符串键控：同一磁盘文件若同时经无扩展名裸导入（@oas-ui/core/config-context
// → /__qa_dist_core__/config-context）与带 .js 相对导入（./config-context.js → /__qa_dist_core__/config-context.js）
// 加载，会被实例化成两份模块（两份 config-context consumers WeakMap、两份 i18n 注册表），而 Node/Vite
// 按 package.json exports 归一到同一 .js 单例。fulfill 前统一把 4 个前缀的 @oas-ui/* 模块说明符补齐 .js。
// 只匹配行首静态 import / export ... from 与动态 import() 调用，不改注释或字符串文案中的普通文本。
const DIST_STATIC_SPEC_RE =
  /^(\s*(?:import|export)\b[^'"\n]*?\bfrom\s*|\s*import\s*)(["'])(@oas-ui\/(?:ui|core|i18n|icons)\/[^"'\n]+?)\2/gm
const DIST_DYNAMIC_SPEC_RE = /(\bimport\s*\(\s*)(["'])(@oas-ui\/(?:ui|core|i18n|icons)\/[^"'\n]+?)\2/g

function normalizeDistSpecifiers(code: string): string {
  const withJs = (_match: string, head: string, quote: string, spec: string): string =>
    `${head}${quote}${spec.endsWith('.js') ? spec : `${spec}.js`}${quote}`
  return code.replace(DIST_STATIC_SPEC_RE, withJs).replace(DIST_DYNAMIC_SPEC_RE, withJs)
}

/**
 * 为 @oas-ui/{ui,core,i18n,icons} 四包的 dist ESM 产物注册统一 URL 前缀路由
 * （/__qa_dist_{ui,core,i18n,icons}__/ 前缀 → 各包 dist 目录里的真实文件）。
 *
 * 加固（对齐既有各 spec 的最佳写法）：路径 decode；候选含无扩展名自动补 .js
 * （importmap 前缀映射不补扩展名，如 @oas-ui/core/utils → /__qa_dist_core__/utils）；
 * 逐候选过「根目录包含性（relative 非 .. 段且非绝对）+ existsSync + isFile」三道防护
 * （目录名碰撞不得当文件 fulfill——目录路径会让 route.fulfill 抛错、整页模块图炸掉）；
 * 未命中返回 404 并记入 missing，防 importmap 未命中退化为静默超时。
 *
 * 同一 page 重复调用幂等：返回首次注册的同一句柄。可选 transformUi 先对 ui 前缀原始产物做调用方改写
 * （如无 importmap 文档页把无扩展名 @oas-ui/core/<sub> 改写为同源 /__qa_dist_core__/<sub>.js——
 * 须在补 .js 前执行，否则调用方的无扩展名匹配会落空），随后统一跑 normalizeDistSpecifiers 补齐 .js。
 */
export async function routeDistModules(
  page: Page,
  opts: { transformUi?: (code: string) => string } = {},
): Promise<DistRoutes> {
  const existing = distRoutesByPage.get(page)
  if (existing) return existing
  const routes: DistRoutes = { missing: [] }
  distRoutesByPage.set(page, routes)
  for (const [prefix, dir] of Object.entries(DIST_DIR_BY_PREFIX)) {
    const root = resolve(dir)
    const transform = prefix === '__qa_dist_ui__' ? opts.transformUi : undefined
    await page.route(`**/${prefix}/**`, (route) => {
      const pathname = decodeURIComponent(new URL(route.request().url()).pathname)
      const rel = pathname.split(`/${prefix}/`)[1] ?? ''
      const filePath = [rel, rel === '' ? '' : `${rel}.js`]
        .map((r) => join(root, r))
        .find((p) => {
          const relToRoot = relative(root, p)
          return (
            relToRoot !== '' &&
            !relToRoot.startsWith('..') &&
            !isAbsolute(relToRoot) &&
            existsSync(p) &&
            statSync(p).isFile()
          )
        })
      if (!filePath) {
        routes.missing.push(`${prefix}/${rel}`)
        return route.fulfill({ status: 404, contentType: 'text/plain', body: `missing dist file: ${prefix}/${rel}` })
      }
      const raw = readFileSync(filePath, 'utf8')
      const body = normalizeDistSpecifiers(transform ? transform(raw) : raw)
      return route.fulfill({ body, contentType: 'text/javascript; charset=utf-8' })
    })
  }
  return routes
}

export interface FixtureOptions {
  /** 注入页面 body 的初始 HTML（缺省为空，由用例自行动态挂载） */
  body?: string
  /** 文档根主题：设置 html[data-theme]（缺省亮色） */
  theme?: 'light' | 'dark'
  /** 文档根方向：设置 html[dir]（RTL 回归用） */
  dir?: 'ltr' | 'rtl'
  /** 额外 head 样式（追加在主题 token 之后） */
  extraCss?: string
  /** 等待这些自定义元素注册完成（缺省仅等待构建产物加载完成标记） */
  waitFor?: string[]
  /** 额外过滤 console 文本（与共享豁免 isSpecConsoleNoise 取并集，只增不减） */
  ignoreConsole?: RegExp
}

const fixtureHtmlByPage = new WeakMap<Page, string>()
const fixtureErrorsByPage = new WeakMap<Page, string[]>()

function buildFixtureHtml(options: FixtureOptions): string {
  const rootAttrs = [options.dir ? `dir="${options.dir}"` : '', options.theme ? `data-theme="${options.theme}"` : '']
    .filter(Boolean)
    .join(' ')
  const extraCss = options.extraCss ? `<style>${options.extraCss}</style>` : ''
  return `<!doctype html><html lang="zh-CN"${rootAttrs ? ` ${rootAttrs}` : ''}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${fixtureThemeCss()}
html, body { margin: 0; padding: 0; }</style>${extraCss}<script type="importmap">${DIST_IMPORTMAP}</script></head><body>${options.body ?? ''}<script type="module">import '/__qa_dist_ui__/index.js'; window.__oasFixtureReady = true</script></body></html>`
}

/**
 * 导航到轻量 fixture 页面并等待构建产物加载 + 指定组件注册完成。
 * 返回本页 console error/warning 与 pageerror 收集数组（同一 page 多次调用复用同一数组与路由）。
 */
export async function gotoFixture(page: Page, options: FixtureOptions = {}): Promise<string[]> {
  fixtureHtmlByPage.set(page, buildFixtureHtml(options))
  let errors = fixtureErrorsByPage.get(page)
  if (!errors) {
    errors = []
    fixtureErrorsByPage.set(page, errors)
    const ignore = options.ignoreConsole
    page.on('pageerror', (e) => errors!.push(`pageerror: ${e.message}`))
    page.on('console', (msg) => {
      if (msg.type() !== 'error' && msg.type() !== 'warning') return
      const text = msg.text()
      // 共享豁免（SPEC_CONSOLE_IGNORE 单一事实源）+ 自定义 ignoreConsole 取并集：
      // 自定义正则只增不减，不缩小既有共享豁免
      if (isSpecConsoleNoise(text) || ignore?.test(text)) return
      errors!.push(`${msg.type()}: ${text}`)
    })
    // dist ESM 直连（不走 dist/cdn.js：不在 dev watch 覆盖范围、会读到陈旧产物）
    await routeDistModules(page)
    await page.route('**/__oas_fixture_page__', (route) =>
      route.fulfill({
        // 无 charset 的 text/html 会被按 latin1 解码：fixture 里的中文全乱码
        contentType: 'text/html; charset=utf-8',
        body: fixtureHtmlByPage.get(page)!,
      }),
    )
  }
  await page.goto(FIXTURE_PAGE_URL, { waitUntil: 'domcontentloaded' })
  const waitFor = options.waitFor ?? []
  await page.waitForFunction(
    (tags) => {
      if ((window as unknown as { __oasFixtureReady?: boolean }).__oasFixtureReady !== true) return false
      return tags.every((t) => customElements.get(t) != null)
    },
    waitFor,
    { timeout: 15000 },
  )
  return errors
}

// SSR 注水完成信号：Vue 在 hydration（同步过程，事件监听随其挂载）结束后才把 __vue_app__
// 挂到挂载容器上。饱和负载下水合可能晚于交互到达数秒——此刻点击 toggle 会静默丢失
// （Vue 监听器未挂载，事件派发无接收方），code 区永不出现。先等信号再交互。
// interval 轮询与渲染帧解耦：满载下 rAF 会被饿死，rAF 轮询可能整段超时。
// 与 demo-source.spec.ts 内的本地实现同口径（该 spec 先于本助手存在，保持其自持不回流）。
// SSR 注水完成信号：Vue 在 hydration（同步过程，事件监听随其挂载）结束后才把 __vue_app__
// 挂到挂载容器上。饱和负载下水合可能晚于交互到达数秒——此刻点击 toggle 会静默丢失
// （Vue 监听器未挂载，事件派发无接收方），code 区永不出现。先等信号再交互。
// interval 轮询与渲染帧解耦：满载下 rAF 会被饿死，rAF 轮询可能整段超时。
export async function waitForHydration(p: import('@playwright/test').Page): Promise<void> {
  await p.waitForFunction(
    () => {
      const app = document.querySelector('#app') as (HTMLElement & { __vue_app__?: unknown }) | null
      return !!app?.__vue_app__
    },
    undefined,
    { timeout: 15000, polling: 250 },
  )
}

// 等待组件 upgrade 完成：要求「已挂载 + shadowRoot 就绪」，不要求可见。
// 浮层类组件（drawer/modal/tooltip）关闭时宿主盒 0×0，等 visible 会超时——旧实现靠
// 「upgrade 前 light-DOM 内容仍在流里渲染」的竞态窗口侥幸通过（慢 server 掩盖了这一点）。
// polling 用 interval 250ms 与渲染帧解耦：满载下 rAF 会被饿死，rAF 轮询可能整段超时
// （同 demo-source 批 hydration 等待的口径）。
export async function up(p: import('@playwright/test').Page, sel: string, timeout = 15000) {
  await p.waitForSelector(sel, { state: 'attached', timeout })
  await p.waitForFunction((s) => document.querySelector(s)?.shadowRoot != null, sel, {
    timeout,
    polling: 250,
  })
  // 调试读取器：样式静态规则已迁至 adoptedStyleSheets，测试端统一从 <style> + 共享 sheet 读取 CSS 文本
  await p.evaluate(() => {
    const w = window as unknown as { __oasShadowStyleText?: (root: ShadowRoot) => string }
    if (w.__oasShadowStyleText) return
    w.__oasShadowStyleText = (root: ShadowRoot) => {
      const parts: string[] = []
      for (const s of Array.from(root.querySelectorAll('style'))) parts.push(s.textContent ?? '')
      for (const sheet of Array.from(root.adoptedStyleSheets ?? [])) {
        // 优先读共享 sheet 创建时挂载的源文本（__oasCssText）：Firefox / WebKit 的 CSSOM 会把
        // 引擎不认识的属性/伪元素从 cssRules 里剔除（如 -webkit-app-region、-moz-range-track），
        // 序列化文本缺规则会让源码级断言误报；源文本缺失（非共享通道的 sheet）才回退 CSSOM 序列化
        const source = (sheet as CSSStyleSheet & { __oasCssText?: string }).__oasCssText
        if (source != null) {
          parts.push(source)
          continue
        }
        try {
          parts.push(
            Array.from(sheet.cssRules)
              .map((r) => r.cssText)
              .join('\n'),
          )
        } catch {
          // 跨域/不可读 sheet：忽略
        }
      }
      return parts.join('\n')
    }
  })
}

/** 已接入共享 portal（缺省 portal="on"）的组件标签全集 */
export const IN_PLACE_PORTAL_TAGS = [
  'oas-select',
  'oas-dropdown',
  'oas-date-picker',
  'oas-time-picker',
  'oas-tree-select',
  'oas-cascader',
  'oas-combobox',
  'oas-auto-complete',
  'oas-mentions',
  'oas-popconfirm',
  'oas-context-menu',
  'oas-bottom-sheet',
  'oas-curtain',
  'oas-share-sheet',
  'oas-page-loading',
  'oas-backdrop',
  'oas-coupon',
  'oas-filter',
  'oas-avatar-group',
  'oas-chart',
  'oas-kanban',
  'oas-table',
  'oas-popover',
  'oas-tooltip',
  'oas-hover-card',
  'oas-command',
  'oas-tour',
  'oas-modal',
  'oas-drawer',
  'oas-breadcrumb',
  'oas-menubar',
]

/**
 * 遗留流程套件统一锁定原位路径（portal="off"）：
 * 浮层组件 portal 缺省开启后，旧套件的面板驻留组件 shadow 查询/几何断言才成立；
 * 默认 portal 流由各组件 portal 专属回归与 overlay-default-portal.spec.ts 覆盖。
 * 在页面脚本执行前经 document 级 MutationObserver + attachShadow 钩子（穿透 open shadow）
 * 为全部已接线标签（含动态创建实例）打上 portal="off"；显式 append-to 优先级不受影响。
 */
export async function lockInPlacePortal(p: Page): Promise<void> {
  await p.addInitScript((tags) => {
    const patchTree = (root: ParentNode): void => {
      if (root instanceof Element && tags.includes(root.localName)) root.setAttribute('portal', 'off')
      for (const tag of tags) root.querySelectorAll?.(tag).forEach((el) => el.setAttribute('portal', 'off'))
      const nodes: ParentNode[] = [root, ...Array.from(root.querySelectorAll?.('*') ?? [])]
      for (const node of nodes) {
        if (node instanceof Element && node.shadowRoot) {
          patchTree(node.shadowRoot)
          obs.observe(node.shadowRoot, { childList: true, subtree: true })
        }
      }
    }
    const obs = new MutationObserver((muts) => {
      for (const m of muts) {
        for (const n of m.addedNodes) {
          if (n instanceof Element) patchTree(n)
        }
      }
    })
    const origAttach = Element.prototype.attachShadow
    Element.prototype.attachShadow = function (init: ShadowRootInit) {
      const root = origAttach.call(this, init)
      if (init.mode === 'open') {
        obs.observe(root, { childList: true, subtree: true })
        queueMicrotask(() => patchTree(root))
      }
      return root
    }
    obs.observe(document, { childList: true, subtree: true })
    patchTree(document)
  }, IN_PLACE_PORTAL_TAGS)
}

// 等待 window.scrollY 静默 quietMs——页面初始自动滚动（如 default-editing demo 挂载即
// 聚焦 input 的焦点滚动）结束后，页面才处于可交互的稳定位置。
async function settleScroll(p: import('@playwright/test').Page, quietMs = 400): Promise<void> {
  await p.waitForFunction(
    (q) => {
      const w = window as any
      if (w.__sqY !== window.scrollY) {
        w.__sqY = window.scrollY
        w.__sqT = performance.now()
        return false
      }
      return performance.now() - w.__sqT >= q
    },
    quietMs,
    { timeout: 15000, polling: 60 },
  )
}

// 清除页面初始焦点并等滚动静默。
// 背景：demo 页的 default-editing 组件挂载即进编辑态并聚焦其 input；此后任何真实交互
// （点击/聚焦远处元素）都会让它失焦 → submit-on-blur 提交 → focusTrigger 归还焦点
// → 焦点滚动把页面拽回它那里，正在进行的点击/按键随之丢失（事件派发到错误坐标）。
// 主动 blur 触发同一条提交链后等滚动静默，后续交互不再被焦点滚动干扰。
export async function defocus(p: import('@playwright/test').Page): Promise<void> {
  await p.evaluate(() => {
    // shadow DOM 里的焦点元素会以 host 形式出现在 document.activeElement
    const ae = document.activeElement as HTMLElement | null
    const inner =
      ae?.shadowRoot && (ae.shadowRoot.activeElement as HTMLElement | null) != null
        ? (ae.shadowRoot.activeElement as HTMLElement)
        : ae
    inner?.blur()
  })
  await settleScroll(p)
}

// 把目标元素滚进视口中央（JS scrollIntoView，强制布局、位置精确），返回视口中心点坐标。
// 不用 locator 的 boundingBox：页面加载初期 CDP 盒子模型可能滞后于焦点滚动后的真实布局。
async function centerOf(
  p: import('@playwright/test').Page,
  hostSel: string,
  innerSel: string | null,
): Promise<{ x: number; y: number }> {
  await p.evaluate(
    ({ hostSel, innerSel }) => {
      const host = document.querySelector(hostSel)
      const target = innerSel ? host?.shadowRoot?.querySelector(innerSel) : host
      target?.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior })
    },
    { hostSel, innerSel },
  )
  return p.evaluate(
    ({ hostSel, innerSel }) => {
      const host = document.querySelector(hostSel)!
      const target = innerSel ? host.shadowRoot!.querySelector(innerSel)! : host
      const r = target.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    },
    { hostSel, innerSel },
  )
}

// 真实鼠标点击 shadow DOM 内目标：defocus → JS 滚动到位 → CDP Input 派发真实鼠标事件。
// 相比 locator.click：绕开页面加载初期焦点滚动/CDF 盒子错位导致的「滚动到错误位置、
// 事件落到错误坐标」静默丢失问题；仍走完整真实事件路径（hit-test + down/up/click 序列）。
export async function realClick(
  p: import('@playwright/test').Page,
  hostSel: string,
  innerSel: string | null,
): Promise<void> {
  await defocus(p)
  const pt = await centerOf(p, hostSel, innerSel)
  await p.mouse.click(pt.x, pt.y)
}

/** waitForTableMutationQuiet 写在 window 上的观察态（按宿主 id 分槽，多表并存互不覆盖） */
interface TableQuietStore {
  states?: Map<string, { readonly count: number; mo: MutationObserver }>
  seen?: Map<string, { c: number; t: number }>
}

// 等表格 tbody 重建静默 quietMs。
//
// 语义：观察宿主 shadow 内当前 tbody 的 childList，任一重建批次到达即重置计时；连续 quietMs
// 无变更才返回——等的是「重建排空」这个状态，不是固定 sleep。
//
// 用途（实测归因）：oas-table 在挂载/尺寸测量/滚动帧/焦点 reveal 后会异步重建 tbody，
// 动作落在这一波重建里会被随后的重建直接抹掉——WebKit 行内编辑曾稳定复现：dblclick 后
// data-editing 已置 true、input.cell-editor 已挂载，约 26ms 后宿主又一次 tbody 重建
// （失败样本 rebuilds=5 vs 成功 2）把编辑态清空；单次 dblclick 落在即将销毁的 td 上时
// 编辑器则 5s 都不出现。故交互前先等排空，再单次派发动作（不重试、不延长超时）。
export async function waitForTableMutationQuiet(
  p: import('@playwright/test').Page,
  id: string,
  quiet = 500,
): Promise<void> {
  const sel = `#${id}`
  // 门：tbody 已渲染进 shadow（首帧可能还没有；挂载竞态与重建竞态无关，先分开等）
  await p.waitForFunction((s) => !!document.querySelector(s)?.shadowRoot?.querySelector('tbody'), sel, {
    timeout: 15000,
  })
  // 布防：只观察当前 tbody（核心模板里 tbody 容器稳定，重建 = 换子节点）
  await p.evaluate((s) => {
    const w = window as unknown as { __oasTableQuiet?: TableQuietStore }
    const store = (w.__oasTableQuiet ??= {})
    store.states ??= new Map()
    store.seen ??= new Map()
    store.states.get(s)?.mo.disconnect()
    const tbody = document.querySelector(s)!.shadowRoot!.querySelector('tbody')!
    let count = 0
    const mo = new MutationObserver(() => {
      count += 1
    })
    mo.observe(tbody, { childList: true })
    store.states.set(s, {
      get count() {
        return count
      },
      mo,
    })
    store.seen.delete(s)
  }, sel)
  // 静默判定：计数变化（含一次重建里的多批记录）即重置计时；计数单调，轮询漏拍也不会误判
  await p.waitForFunction(
    ({ s, q }) => {
      const store = (window as unknown as { __oasTableQuiet?: TableQuietStore }).__oasTableQuiet
      const state = store?.states?.get(s)
      if (!state) return false
      const seen = (store!.seen ??= new Map())
      const last = seen.get(s)
      if (!last || last.c !== state.count) {
        seen.set(s, { c: state.count, t: performance.now() })
        return false
      }
      return performance.now() - last.t >= q
    },
    { s: sel, q: quiet },
    { timeout: 15000, polling: 100 },
  )
  // 收线：观察器不留在页面上（后续交互/断言不再受其影响）
  await p.evaluate((s) => {
    const store = (window as unknown as { __oasTableQuiet?: TableQuietStore }).__oasTableQuiet
    store?.states?.get(s)?.mo.disconnect()
    store?.states?.delete(s)
    store?.seen?.delete(s)
  }, sel)
}

export interface PanelGeom {
  left: number
  anchorLeft: number
  width: number
  anchorWidth: number
}

// 浮层定位回归：首开→关→再开，返回两次的面板/锚点几何。
// 锁定不变量：面板「撑到锚点宽度」必须发生在定位之前——否则首开用塌缩宽度算 left 会偏（select 实测偏 +74px），
// 再开因上一次内联宽度还在才对齐。Escape/外部点击关闭；关闭失败时回退向 trigger 派发 Escape。
export async function panelGeometryAcrossOpens(
  p: Page,
  tag: string,
  openPanel: (host: Locator) => Promise<void>,
): Promise<{ first: PanelGeom; second: PanelGeom }> {
  const host = p.locator(tag).first()
  const dropOpen = (want: boolean) =>
    p.waitForFunction(
      ({ t, w }) => {
        const d = (document.querySelector(t) as Element | null)?.shadowRoot?.querySelector('[part="dropdown"]')
        return !!d && d.classList.contains('open') === w
      },
      { t: tag, w: want },
      { timeout: 5000 },
    )
  const read = (): Promise<PanelGeom> =>
    host.evaluate((el) => {
      const root = el.shadowRoot!
      const trig = (root.querySelector('[part="trigger"]') ?? root.querySelector('input')) as HTMLElement
      const drop = root.querySelector('[part="dropdown"]') as HTMLElement
      const t = trig.getBoundingClientRect()
      const d = drop.getBoundingClientRect()
      return { left: d.left, anchorLeft: t.left, width: d.width, anchorWidth: t.width }
    })
  const close = async () => {
    await host.evaluate((el) => {
      const trig = (el.shadowRoot!.querySelector('[part="trigger"]') ??
        el.shadowRoot!.querySelector('input')) as HTMLElement
      trig.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
      // 一并 blur：combobox/auto-complete 仅靠 input focus 展开，仍聚焦时再次 click 不会触发 focus 事件
      trig.blur()
    })
    try {
      await dropOpen(false)
    } catch {
      await p.evaluate(() => document.body.dispatchEvent(new MouseEvent('click', { bubbles: true })))
      await dropOpen(false)
    }
  }
  await openPanel(host)
  await dropOpen(true)
  const first = await read()
  await close()
  await openPanel(host)
  await dropOpen(true)
  const second = await read()
  await close()
  return { first, second }
}

export async function visibleSubmenuRects(page: import('@playwright/test').Page): Promise<
  Array<{
    left: number
    right: number
    top: number
    bottom: number
    vw: number
    vh: number
    flipLeft: boolean
  }>
> {
  return page.evaluate(() => {
    const vw = window.innerWidth
    const vh = window.innerHeight
    const out: Array<{
      left: number
      right: number
      top: number
      bottom: number
      vw: number
      vh: number
      flipLeft: boolean
    }> = []
    const walk = (root: Document | ShadowRoot): void => {
      for (const el of root.querySelectorAll('*')) {
        if (el.getAttribute('part') === 'submenu') {
          const b = el.getBoundingClientRect()
          if (b.width > 0 && b.height > 0) {
            out.push({
              left: b.left,
              right: b.right,
              top: b.top,
              bottom: b.bottom,
              vw,
              vh,
              flipLeft: el.classList.contains('flip-left'),
            })
          }
        }
        if (el.shadowRoot) walk(el.shadowRoot)
      }
    }
    walk(document)
    return out
  })
}
