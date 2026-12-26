# Astro fixture

> 仓库内的**生产构建 + 真实浏览器验收 fixture**，不是任何 npm 包的一部分：不在根 `pnpm-workspace.yaml`
> （`packages/*`）中，不会被根 `pnpm install` / `pnpm build` 安装或构建，也不进入包 `files` 清单。

Astro 5（`output: 'server'` + `@astrojs/node` standalone）的 .astro 页面，在 **frontmatter 里按请求**
调用 `@oas-ui/ssr` 的 `renderToString`，把 Declarative Shadow DOM 字符串用 `set:html` 原样注入 HTML；
客户端只有一个模块脚本（polyfill → 语言包 → `@oas-ui/ui` 注册），组件 upgrade 时复用解析期 shadow root。

## 安装 / 构建 / 启动

通过 `link:` 消费主仓构建产物，先构建主仓：

```bash
# 仓库根
pnpm install --frozen-lockfile
pnpm build

# Astro fixture
cd packages/ssr/fixtures/astro
pnpm install --frozen-lockfile
pnpm build
pnpm start                       # astro preview → http://127.0.0.1:4303/?locale=zh-CN
```

## e2e

由根 `playwright.ssr.config.ts` 的 `astro` project 收集（Chromium，端口 4303）：

```bash
# 仓库根
SSR_FIXTURE=astro pnpm test:e2e:ssr --project=astro
```

覆盖：冷/热混合 locale 请求（zh-CN / en-US / ar，逐请求独立、互不串扰）、禁 JS 下 DSD 快照可见、
升级时复用同一 ShadowRoot 且 SSR 指纹被消费（不重建、不重复注入样式表）、`oas-tool-call`
点击交互每次恰好一次 `oas-toggle`、console error/warning 与 pageerror 为零。

## 与 next / nuxt fixture 的差异

- 页面由 Astro 编译期组件（`.astro`）声明，HTML 由 Astro 的 SSR 管线输出；`set:html` 只做一次性
  字符串注入，**不存在** Vue `v-html` 那样的客户端 innerHTML 重设，因此 DSD 在水合后原样保留。
- 主题 token 走 `@oas-ui/theme` 的 CSS 入口（Astro 的 CSS 管线注入 `<head>`），不手抄 CSS。
- `@oas-ui/ssr` 与 Astro 服务端同进程运行，渲染窗口内的 DOM shim 在请求间完全恢复（计数作用域、
  无残留），不影响 Astro 的请求处理
  （与 nuxt 不同，无需 worker 隔离；Nuxt 的 `history is not defined` 事故来自 Vue SSR 对 shim 的误判）。

## 注意

- `astro preview` 只服务 `dist/` 里的预构建产物，启动时不会重新打包。修改主仓 `@oas-ui/*`
  （尤其 `@oas-ui/ui` / `@oas-ui/ssr`）后必须重跑本目录 `pnpm build`，否则 e2e 会跑在旧客户端 bundle 上：
  旧产物不具备当前水合语义（例如未把 SSR 快照的静态 `<style>` 置换为共享 `adoptedStyleSheets`），
  会让「水合复用 DSD shadow root」用例误红。
- 本地（`CI` 未设置）`playwright.ssr.config.ts` 默认复用 4303 上已存在的服务；若端口上是陈旧构建，
  e2e 会对着旧产物跑，先杀掉端口进程再重跑。CI 下 `reuseExistingServer: false`。
