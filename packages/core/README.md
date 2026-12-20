# @oas-ui/core

## <a id="zh"></a> 中文 | [English](#en)

OAS-UI 组件运行时基础包 —— 提供 `OASElement` 组件基类（Shadow DOM 生命周期、属性观察、`oas-*` 事件封装、locale / 配置注入、DSD 水合支持）。`@oas-ui/ui` 中所有组件均继承自该类。

大多数情况不需要直接使用 —— 仅当编写自定义组件或需要底层能力时才引入。

```ts
import { OASElement } from '@oas-ui/core'
```

对体积敏感的场景可按模块子路径导入（barrel 仍是完整公开入口，两者随时可混用）：

```ts
import { OASElement } from '@oas-ui/core/oas-element'
import { OASFormElement } from '@oas-ui/core/form-element'
import { escapeAttr } from '@oas-ui/core/escape'
import { findConfigProvider } from '@oas-ui/core/config-context'
import { setTranslator } from '@oas-ui/core/translator'
// 纯函数/常量入口（后四者零 DOM，Node 可直接导入——SSR/工具链场景免挂浏览器环境）
import { formatByte } from '@oas-ui/core/format-byte'
import { isImeKeyEvent } from '@oas-ui/core/ime'
import { normalizeLocaleTag } from '@oas-ui/core/locale-tag'
import { SSR_SNAPSHOT_VERSION } from '@oas-ui/core/ssr-version'
```

### 提供的能力

- `render()` / `updating()` 生命周期模板
- `observedAttributes` 静态声明 + `attributeChanged` 自动触发更新
- `emit()` 派发 `oas-*` 前缀事件（可选 `bubbles` / `composed`）
- `t()` 国际化文案查询（配合 `@oas-ui/i18n`）
- 主题上下文（`data-theme`）与 DSD 水合衔接
- `formatByte()` 字节量格式化（子路径 `@oas-ui/core/format-byte`，纯函数、零 DOM，Node 可直接导入）

### 字节格式化

```ts
import { formatByte } from '@oas-ui/core/format-byte'

formatByte(1536) // '1.5 KiB'（默认 IEC，1024 进制，1 位小数）
formatByte(1000, { unitSystem: 'si' }) // '1.0 KB'（1000 进制）
formatByte(1536, { locale: 'de-DE' }) // '1,5 KiB'
```

默认 `unitSystem: 'iec'`（`B` / `KiB` / `MiB`…）、`precision: 1`、`locale: 'en-US'`（SSR 与客户端逐字一致；非法或不受支持的 locale 标签统一回落 `en-US`）；`NaN` / `Infinity` / 非数字返回空串。

### 相关包

| 包 | 作用 |
| --- | --- |
| `@oas-ui/ui` | 组件库主包（基于本包构建） |
| `@oas-ui/i18n` | 框架无关 locale registry |

## <a id="en"></a> [中文](#zh) | English

`@oas-ui/core` — the runtime base package of OAS-UI. It provides the `OASElement` base class (Shadow DOM lifecycle, attribute observation, `oas-*` event helpers, locale / config injection, DSD hydration support). Every component in `@oas-ui/ui` extends this class.

You normally don't need to use it directly — only when authoring custom components or needing lower-level capabilities.

```ts
import { OASElement } from '@oas-ui/core'
```

For bundle-size-sensitive setups, import via module subpaths (the barrel remains the full public entry; both styles mix freely):

```ts
import { OASElement } from '@oas-ui/core/oas-element'
import { OASFormElement } from '@oas-ui/core/form-element'
import { escapeAttr } from '@oas-ui/core/escape'
import { findConfigProvider } from '@oas-ui/core/config-context'
import { setTranslator } from '@oas-ui/core/translator'
// Pure function/constant entries (the last four are zero-DOM and importable in Node — SSR/tooling need no browser environment)
import { formatByte } from '@oas-ui/core/format-byte'
import { isImeKeyEvent } from '@oas-ui/core/ime'
import { normalizeLocaleTag } from '@oas-ui/core/locale-tag'
import { SSR_SNAPSHOT_VERSION } from '@oas-ui/core/ssr-version'
```

### What it provides

- `render()` / `updating()` lifecycle templates
- `observedAttributes` static declaration + automatic updates on `attributeChanged`
- `emit()` dispatches `oas-*` prefixed events (optional `bubbles` / `composed`)
- `t()` localized text lookup (with `@oas-ui/i18n`)
- Theme context (`data-theme`) and DSD hydration integration
- `formatByte()` byte-size formatting (subpath `@oas-ui/core/format-byte`; pure function, zero DOM, importable in Node)

### Byte formatting

```ts
import { formatByte } from '@oas-ui/core/format-byte'

formatByte(1536) // '1.5 KiB' (IEC by default, base 1024, one decimal)
formatByte(1000, { unitSystem: 'si' }) // '1.0 KB' (base 1000)
formatByte(1536, { locale: 'de-DE' }) // '1,5 KiB'
```

Defaults: `unitSystem: 'iec'` (`B` / `KiB` / `MiB`…), `precision: 1`, `locale: 'en-US'` (SSR and client output match exactly; invalid or unsupported locale tags fall back to `en-US`). `NaN` / `Infinity` / non-numbers return an empty string.

### Related packages

| Package | Purpose |
| --- | --- |
| `@oas-ui/ui` | Main UI library (built on this package) |
| `@oas-ui/i18n` | Framework-agnostic locale registry |
