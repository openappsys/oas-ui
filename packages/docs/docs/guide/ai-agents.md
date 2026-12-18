---
description: 面向 AI / Agent 消费方的官方接入指南：按需读取契约（单页 Markdown 镜像、api-manifest、deprecations.json）、skills/using-oas-ui 安装、宿主接线只读体检脚本，以及常见接线坑。
---

# AI / Agent 接入

面向 AI 编程助手与 Agent 的官方接入指南。目标是用尽量少的上下文读到准确契约，并在接线后机械校验宿主项目是否遗漏主题、组件注册或事件写法。

## 按需读取契约

不要每次抓取整份 `llms-full.txt`。按任务类型选最小语料：

| 要查什么 | 读取入口 | 说明 |
| --- | --- | --- |
| 单组件 API / 用法 / 示例 | `https://oas-ui.dev/components/<name>.md`（英文 `https://oas-ui.dev/en/components/<name>.md`） | 站点每页 Markdown 镜像，构建期原样复制进产物 |
| 结构化属性 / 事件 / 插槽 / CSS 变量 | `https://oas-ui.dev/api-manifest/oas-<name>.json` | 与 API 表格同源；仓库内路径 `docs/api-manifest/oas-<name>.json` |
| 迁移 / 废弃别名 | `https://oas-ui.dev/deprecations.json` | 仓库内路径 `docs/deprecations.json` |
| 全量语料 | `https://oas-ui.dev/llms-full.txt` | 仅在需要跨组件检索时读取 |

站点 `head` 通过 `rel="describedby"` 指向 `/llms.txt`，`/llms.txt` 也按同一优先级列出上述入口。镜像文件只写入构建产物 `dist/`，**不在 `public/`**——避免与 VitePress 的 `.md` 页面模块路由同路径冲突。

## 安装并使用 skill

`skills/using-oas-ui/SKILL.md` 汇总接入契约（注册、事件、主题、i18n、数据组件、SSR）：

```bash
npx skills add openappsys/oas-ui --skill using-oas-ui
```

Skill 的 `## References` 与本节列出同一组按需读取入口。

## 宿主接线只读体检

仓库提供零第三方依赖的只读脚本，检查 HTML、源码目录或构建产物中的接线问题：

```bash
node scripts/doctor/check-host.mjs <目标目录或HTML文件>
node scripts/doctor/check-host.mjs <目标目录或HTML文件> --json
```

通过 pnpm 调用时写 `pnpm run doctor <目标目录或HTML文件>`（避免与 pnpm 内置 `pnpm doctor` 命令混淆），或直接用 `node scripts/doctor/check-host.mjs <目标>`。

退出码：有 FAIL 为 `1`，仅 WARN 或全 PASS 为 `0`，参数或目标错误为 `2`。脚本默认只读，不修改目标文件。

### 检查项

| 级别 | 检查项 | 触发条件 | 修复建议 |
| --- | --- | --- | --- |
| FAIL | `missing-theme` | 使用了 `<oas-*>` 标签，但全部入口/HTML 均未引入 `@oas-ui/theme`（或 `theme/index.css` / CDN 链接） | 在入口 `import '@oas-ui/theme'`，或引入 CDN 样式 |
| FAIL | `unregistered-tag` | 使用了具体 `<oas-*>` 标签，但项目内既无对应子路径注册导入，也无 `@oas-ui/ui` 全量导入 / `cdn.js` | 引入对应 `@oas-ui/ui/<group>/<name>`；子组件豁免由实际源码注册关系推导 |
| FAIL | `internal-dist-import` | 误用 `@oas-ui/ui/dist/...` 内部文件路径导入 | 改用子路径入口（如 `@oas-ui/ui/basic/button`），自动注册 |
| WARN | `hardcoded-color` | 内联 `style` 或 `<style>` 中写死十六进制 / rgb / hsl 色值 | 改用 `var(--oas-*)` 设计 token |
| WARN | `vue-hijack-attr` | `.vue` / HTML 模板使用与 DOM 方法或属性同名的属性（如 `prepend`、`prefix`、`suffix`、`blur`） | 用组件规范属性，或经 ref 赋值 property |
| WARN | `icon-register` | 显式使用 `<oas-icon>` 但未见图标集注册 | 引入一次 `@oas-ui/icons/register` |

`--json` 输出 `{ ok, errors, warnings, findings[] }`，每条 `finding` 包含 `severity / code / file / line / message / suggestion`。

## 废弃 API 迁移检查（dry-run / `--apply`）

仓库提供零第三方依赖的迁移检查脚本，以 `docs/deprecations.json` 台账为唯一依据，扫描目标目录或文件中的 `.html` / `.vue` / `.tsx` / `.jsx` / `.ts` / `.js`（跳过 `node_modules` / `.git` / `dist`），列出废弃 API 命中位置（`文件:行号`）、状态（`silent-compat` / `warned` / `announced` / `removed`）、`removeIn` 版本与迁移建议：

```bash
node scripts/doctor/migrate.mjs <目标目录或文件>
node scripts/doctor/migrate.mjs <目标目录或文件> --json
node scripts/doctor/migrate.mjs <目标目录或文件> --apply
```

通过 pnpm 调用时写 `pnpm run migrate <目标目录或文件> [--apply] [--json]`，或直接用 `node scripts/doctor/migrate.mjs <目标>`。

- **默认 dry-run**：只读扫描，绝不写任何文件；每条命中标记 `auto-fixable`（映射明确、边界清晰的旧事件名 / 旧属性名，可机械替换）或 `manual`（已移除条目、跨条目映射不唯一或无法静态确定上下文的项）。
- **`--apply`**：仅对 `auto-fixable` 项做精确词边界替换（保留缩进、引号风格与绑定前缀），写前校验替换次数与切片原文、写后复检确认自动修复项清零；`manual` 项只报告不改动，重复执行幂等。
- **退出码**：dry-run 存在 `removed` 态命中或未处理的 `manual` 命中为 `1`，其余为 `0`；`--apply` 后仍有 `removed` 残留为 `1`，否则为 `0`；参数、目标或台账错误为 `2`。
- **`--json`**：两种模式均输出 `{ ok, apply, target, summary, findings[], applied, changes[], manualRemaining[] }`；`--apply` 时 `applied` 为已应用替换数、`changes[]` 记录每处改动、`manualRemaining[]` 为仍需人工处理的命中。`--help` 列出全部参数与退出码语义。

## 常见接线坑

- **漏引入 theme**：组件能渲染但无 token，颜色、圆角、间距全部失真；CDN 页面必须同时有 `theme/index.css`。
- **漏注册子路径**：只有 `import '@oas-ui/ui'` 才全量注册；子路径导入只注册对应组件及其实际静态依赖的入口（例如 `@oas-ui/ui/form/select` 同时注册 `oas-select` 与 `oas-option`，`oas-form-item` 需单独引入 `@oas-ui/ui/form/form-item` 或经 `schema-form` 等入口带入）。
- **误用 `dist/` 内部文件**：`oas-*.js` 是纯类定义、不自注册；必须走包 `exports` 的子路径入口。
- **Vue 事件写法**：用 `@oas-click="handler"`；React 19 用全小写 `onoas-click={handler}`；React 17/18 用 `ref` + `addEventListener('oas-click', …)`。
- **属性与 property 混淆**：数组、对象等复杂值在元素升级后用 property 赋值；字符串属性直接写 HTML 属性；不要用 `onClick` / `onOasClick` 监听 `oas-*` 事件。
- **图标按名引用**：`<oas-button icon="check">` 与 `<oas-icon name="close">` 需要 `@oas-ui/icons/register`（或全量 CDN 包、图标 slot）。

## 延伸阅读

- [快速开始](/guide/getting-started)
- [框架接入（React、Vue 等）](/guide/frameworks)
- [集成 FAQ](/guide/faq)
