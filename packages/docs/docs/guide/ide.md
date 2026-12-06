---
description: OAS-UI 组件库的编辑器支持三件套——custom-elements.json（CEM 2.1）、HTMLElementTagNameMap 全量类型增强、编辑器组件片段；主流代码编辑器 / WebStorm / 任意 TS 项目的接入方式与边界。
---

# IDE 支持与编辑器补全

OAS-UI 的编辑器支持走开放标准：构建期从 api-manifest（组件 API 的单一事实源）生成 [Custom Elements Manifest](https://github.com/webcomponents/custom-elements-manifest) 2.1 清单随包发布 + 全量 `HTMLElementTagNameMap` 类型增强，编辑器生态直接消费，不自研 IDE 插件。三件套随 `@oas-ui/ui` 依赖自动生效，无需额外配置步骤。

## 三件套是什么

构建 `@oas-ui/ui` 时自动产出（`custom-elements.json` 在包根、其余在 `dist` 内，均随 npm 包发布）：

- **`custom-elements.json`**（CEM 2.1，包根）：全部组件的 tag 名、属性（含类型与默认值）、事件（`CustomEvent`，detail 进 description）、插槽、公开 property / 方法、CSS 自定义属性（标准 `cssProperties` 字段）。包内 `package.json` 的 `customElements` 字段指向该文件，支持 CEM 的工具按此定位。
- **`tag-names.d.ts`**（`dist/types/` 内，opt-in）：`HTMLElementTagNameMap` 全量增强——TS 代码里 DOM API（`createElement` / `querySelector`）直取组件类、类 property 获得类型检查与补全。默认不并入类型入口（全局 tag 映射与 monorepo src/dist 双声明、用户侧其他 WC 库的全局增强存在冲突面），启用只需一行引用，见下方「类型增强（opt-in）」。
- **`.vscode/oas-ui.code-snippets`**（仓库根）：常用组件的代码片段（见下「编辑器片段」）。

数据源与产物同源：`scripts/ide/generate.mjs` 在 `@oas-ui/ui` build 末尾自动执行，读取 `docs/api-manifest/*.json`（与文档站 API 表同一份数据），CI 以 `--check` 逐字节防漂移——组件 API 变更后重新 build 即同步，不存在「文档与编辑器两套口径」。

## 主流代码编辑器（插件通道：模板补全）

装一个读 CEM 清单的语言服务器插件（如 custom-elements-language-server——开源 LSP，两类主流代码编辑器均可安装），它会读取 `package.json` 的 `customElements` 字段定位 `custom-elements.json`，为 HTML / Vue 模板提供标签与属性补全。插件自动发现失败时再手动把清单路径配给插件设置即可。

> 注意：CEM 清单**不能**直接塞给编辑器的 `html.customData` 设置——那是另一套 custom data 格式（JSON 结构不同），照抄无补全效果；请使用明确支持 CEM 的插件。

### 类型增强通道（DOM API 返回类型）

## 类型增强（opt-in，TS / Vue）

在自己项目的 d.ts（或 tsconfig `files` 引用的声明文件）加一行 `/// <reference types="@oas-ui/ui/tag-names" />` 显式启用——之后 TypeScript 里 `document.createElement('oas-button')`、`querySelector('oas-button')` 直取 `OASButton` 组件类型，类 property（如 `el.value`、`el.focus()`）获得类型检查与补全。**默认不随依赖自动生效**：全局 tag 映射与 monorepo src/dist 双声明、用户侧其他 WC 库的全局增强存在冲突面，显式 opt-in 是 WC 生态通行做法；DOM API 返回类型 + 类 property 类型检查是已实测的边界，模板属性名校验需语言服务器插件（两通道互补）。

**边界**：`HTMLElementTagNameMap` 增强不进 HTML / Vue 模板的属性名校验（模板内属性拼写检查需要语言服务器插件，即上一通道的职责）——两通道互补。

## WebStorm / JetBrains

JetBrains IDE 原生 Web Components 补全走自家的 **web-types** 格式（本包暂未产出 web-types.json）；CEM 清单需装第三方语言服务器插件（如 custom-elements-language-server 的 JetBrains 版）后按上文方式消费。装好 `@oas-ui/ui` 依赖 + 插件即可。

## 编辑器片段（snippets）

仓库根 `.vscode/oas-ui.code-snippets` 提供 13 个常用组件片段（button / input / select / checkbox / switch / rate / date-picker / modal / drawer / tooltip / table / tabs / message），每条含常用属性占位与默认值提示，属性名已对齐各组件 manifest。团队共享该仓库时片段自动可用；个人全局使用可复制到用户 snippets 目录。

## 边界

- **CEM 覆盖范围 = api-manifest 字段**：属性 / 事件 / 插槽 / property / 方法 / CSS 自定义属性（`cssProperties`）。
- **parts 暂不产出**：api-manifest 数据源未含 parts（组件 `part` 暴露清单查各组件文档页；CEM schema 本身有该标准字段，数据到位后可无结构变更接入）。
- **不自研 IDE 插件**（定夺记录）：CEM 开放标准通道已覆盖补全需求，WC 生态无组件库自研 IDE 插件的先例；自研插件的维护成本与生态兼容风险不成比例。
- **DevTools 检查器**（记备选，不做）：组件状态检查器在真实调试痛点出现前不立项。
- **宽度等 CSS 侧定制**不在 CEM 消费范围内逐项展开——见各组件文档页「CSS 变量」节（`cssProperties` 已结构化进清单，可编程消费）。
- **`--check` 防漂移**：CI 中 `node scripts/ide/generate.mjs --check` 对生成产物逐字节比对，并以 `git diff` 锁定清单入库态（改 manifest 后必须提交重新生成的 `custom-elements.json`）；组件 API 变更后本地 `pnpm build`（或单跑生成器）刷新即可。
