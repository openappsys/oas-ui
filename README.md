**中文** | [English](README.en.md)

# OAS-UI

框架无关的 Web Components UI 组件库——一套组件，到处运行，无框架依赖，适配原生 HTML / React / Vue / 等。

TypeScript 全量类型 · tree-shakable · light/dark/high-contrast 三主题 · SSR + DSD · 框架无关 i18n · MIT OR Apache-2.0 双许可

## 真实数字

| 指标 | 数值 |
| --- | --- |
| 组件数（组件目录口径，与 `stats.json` 同源） | 195 |
| CDN 全量包（gzip，`cdn.js` / `cdn.all.js` 当前同档） | 926.3 KB |
| 按钮链（gzip） | 22.8 KB |
| 测试用例（单测 + e2e，声明计数口径） | 19409 |
| 语言包 | 内置 16 种：zh-CN / zh-Hant / en / ja / ko / de / fr / es / pt-BR / ru / ar / hi / th / uk / he / fa（ar、he、fa 为 RTL；pt 为 pt-BR 兼容别名） |
| 当前版本 | v2.7.3 |

> 全量 IIFE 单文件在浏览器实测注册 256 个自定义元素（另有 11 族分包；195 为 `src/<族>/<组件>` 组件目录计数口径）。数字随发布刷新，明细见 `packages/docs/docs/.vitepress/generated/stats.json`。

## 特性亮点

- **CDN 双形态（v2.7.3 起）**：`dist/cdn.all.js` 固定全量 11 族；当前 `dist/cdn.js` 与 `cdn.all.js` 行为等价，**v2.8.0 起 `cdn.js` 将切换为通用集**（全量 − `commerce` / `workbench` / `conversation`）。使用 `@2` 浮动 URL 且需要全量或场景族的页面应提前改用 `cdn.all.js`。
- **`oas-sidenav` 站点导航链接树**：Light DOM 增强型组件（无 Shadow DOM），服务端用 `@oas-ui/ui/navigation/sidenav/render` 纯渲染出口直出无 JS 可用的链接树，客户端原位接管折叠与当前页高亮；与 `oas-sidebar`（应用外壳抽屉/flyout 容器）分工明确。
- **`oas-map` 数据地图**：零依赖纯 SVG 分区着色地图（GeoJSON 与数值全部宿主注入），支持连续色阶 / `bins` 分级 / `insets` 插图小窗；钻取编排、气泡层、投影选项、TopoJSON 解码走独立子路径。
- **SSR + DSD 与 Light DOM 双路径**：`@oas-ui/ssr` 提供 **207 个 tag** 的 DSD 白名单与真水合（`data-oas-ssr-v` 版本闸门），其余 **51 项已定态**（C 类 50 项 + `oas-sidenav` enhancement 独立 SSR 形态 1 项）；渲染全局采用计数作用域，宿主已有 DOM 环境时走收养模式不替换既有注册表。
- **浮层默认 portal 与容器查询**：浮层组件默认 `portal="on"`（`portal="off"` 回退原位），内置全屏挂载迁移、模态背景 `inert`、软键盘可视带定位与打印适配；组件内部窄容器适配走命名容器查询。

## 快速开始

### CDN（零构建）

固定全量单文件（推荐，跨 v2.8.0 语义不变）：

```html
<link rel="stylesheet" href="https://unpkg.com/@oas-ui/theme@2/index.css" />
<script src="https://unpkg.com/@oas-ui/ui@2/dist/cdn.all.js"></script>

<oas-button type="primary">主要按钮</oas-button>
<oas-input placeholder="输入"></oas-input>
```

当前 v2.7.3 中 `dist/cdn.js` 与 `dist/cdn.all.js` 均为全量 11 族；v2.8.0 起 `cdn.js` 切为通用集。只用通用组件可继续引 `cdn.js`；需要 `commerce` / `workbench` / `conversation` 且想用 `cdn.js` 的用户，按迁移台账组合 `cdn.js` + 对应 `dist/cdn/<族>.js`。详见[快速开始指南](https://oas-ui.dev/guide/getting-started)。

按需（ESM，单组件 tree-shakable）：

```html
<script type="module">
  import 'https://esm.sh/@oas-ui/ui@2/basic/button'
</script>
```

### 包管理

```bash
pnpm add @oas-ui/ui @oas-ui/theme
```

```ts
import '@oas-ui/theme'
import '@oas-ui/ui'
```

按需引入（只打包用到的组件）：

```ts
import '@oas-ui/theme'
import '@oas-ui/ui/basic/button'
```

### 框架桥接（可选加分项）

Web Components 本身与任何框架互操作；以下官方插件补齐 SSR 与开发体验：

```bash
pnpm add @oas-ui/nuxt   # Nuxt 3/4 module：isCustomElement + theme 注入 + SSR helper
pnpm add @oas-ui/next   # Next.js：RSC OasComponent + OasRegistry 客户端注册（Next 16 SSR 预渲染安全，无需 useEffect 变通写法，见 packages/next/README.md）
```

## 文档 & 模版

完整组件文档与 demo：[oas-ui.dev](https://oas-ui.dev)。

> 官方示例模板（多套可直接复用的后台 / 中后台场景）：[oas-ui-templates.com](https://oas-ui-templates.com)。

SSR / DSD 指南见文档站 [SSR 页](https://oas-ui.dev/guide/ssr)与 `@oas-ui/ssr` 包。

> SSR 验收 fixture（`packages/ssr/fixtures/{next,nuxt,astro}`）只用于仓库内的生产构建与真实浏览器验收：独立安装/构建，**不随任何 npm 包分发**，也不参与根 workspace 的全量安装与构建。

AI agent 使用入口：

- 安装消费型 skill：`npx skills add openappsys/oas-ui --skill using-oas-ui`
- Skill 源文件：`skills/using-oas-ui/SKILL.md`
- 机器可读文档：`https://oas-ui.dev/llms.txt`、`https://oas-ui.dev/llms-full.txt`

## 包结构

| 包 | 说明 |
| --- | --- |
| `packages/core` | `OASElement` 基类、公共基础设施 |
| `packages/theme` | CSS 变量设计 token（light/dark），单源 index.css |
| `packages/i18n` | 框架无关 locale registry，语言包 tree-shakable |
| `packages/icons` | 内联 SVG 图标集（可 tree-shake，无图标字体） |
| `packages/ui` | 195 个组件目录（组件目录口径，与 stats.json 同源；11 个源码组件族：basic / commerce / conversation / data / feedback / form / framework / layout / navigation / overlay / workbench；文档站按 13 个语义分组呈现，文档分组按用户心智划分、与源码族独立演化） |
| `packages/ssr` | DSD 快照渲染器 + Node-safe 入口 + 真水合 |
| `packages/nuxt` | Nuxt 3/4 集成插件 |
| `packages/next` | Next.js（RSC）集成插件 |
| `packages/docs` | Vitepress 文档站（中英双语） |

## 质量门禁（每个版本发布前必过）

1. `pnpm test` 全绿（单测 + 行为测试）
2. `pnpm typecheck` 零错误
3. `pnpm build` 成功（含 d.ts）
4. `pnpm test:e2e` 通过（Playwright：chromium 全量 + firefox 抽样；交互/视觉/axe 无障碍/console 扫描）
5. 性能基准不退化（CI 体积/耗时预算，`scripts/perf` 可复现）

## 开发

```bash
pnpm install
pnpm test        # 测试
pnpm typecheck   # 类型
pnpm build       # 构建（含 d.ts）
pnpm dev         # 文档站开发（组件源码改动自动生效）
```

## 产品档案

| 文档 | 说明 |
| --- | --- |
| `docs/vision.md` | 愿景：定位、目标、设计原则 |
| `docs/ROADMAP.md` | 版本路线图 |
| `docs/PRD.md` | 各版本详细需求与验收标准 |
| `docs/architecture.md` | 技术架构与选型 |
| `docs/ui-spec.md` | 视觉规范（token/字号/间距/色彩习惯） |
| `docs/engineering.md` | 工程规范（TDD/测试/发布/部署） |

## 许可

[MIT OR Apache-2.0](LICENSE) 双许可发布。
