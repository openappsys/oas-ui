# 废弃 API 台账

> 生成物：`pnpm deprecations:gen`。禁止手改；改 `docs/deprecations.json` 后重新生成。
> 当前版本：2.7.2。`removeIn` 为空表示长期兼容或尚未排期；非空必须是高于当前版本的 major。
> 唯一例外：`package-export` 面可经用户批准携带 `minorException`（必填非空 approvedBy 与 reason）以「经批准的非 major 提升」移除——正向定义：removeIn 为同 major 且严格高于当前版本的合法 x.y.z（兼容 patch 提升与 minor 提升），单点豁免、不构成先例；组件 API 面（attribute/prop/event/method/css-var/export）不适用，checker 一律拒绝。

| 变更摘要 | 组件/入口 | 面 | 旧写法 | 迁移目标 | 状态 | 移除版本 |
| --- | --- | --- | --- | --- | --- | --- |
| `prefix` → `prefix-text` | `oas-input` | attribute | `prefix` | `prefix-text` | silent-compat | 未定 |
| `suffix` → `suffix-text` | `oas-input` | attribute | `suffix` | `suffix-text` | silent-compat | 未定 |
| `prefix` → `prefix-text` | `oas-input-number` | attribute | `prefix` | `prefix-text` | silent-compat | 未定 |
| `suffix` → `suffix-text` | `oas-input-number` | attribute | `suffix` | `suffix-text` | silent-compat | 未定 |
| `prefix` → `prefix-text` | `oas-tree-select` | attribute | `prefix` | `prefix-text` | silent-compat | 未定 |
| `suffix` → `suffix-text` | `oas-tree-select` | attribute | `suffix` | `suffix-text` | silent-compat | 未定 |
| `prefix` → `prefix-text` | `oas-statistic` | attribute | `prefix` | `prefix-text` | silent-compat | 未定 |
| `suffix` → `suffix-text` | `oas-statistic` | attribute | `suffix` | `suffix-text` | silent-compat | 未定 |
| `prefix` → `prefix-text` | `oas-countdown` | attribute | `prefix` | `prefix-text` | silent-compat | 未定 |
| `suffix` → `suffix-text` | `oas-countdown` | attribute | `suffix` | `suffix-text` | silent-compat | 未定 |
| `prefix` → `trigger` | `oas-mentions` | attribute | `prefix` | `trigger` | silent-compat | 未定 |
| `oas-closed` → `oas-after-close` | `oas-modal` | event | `oas-closed` | `oas-after-close` | announced | 未定 |
| `oas-opened` → `oas-after-open` | `oas-modal` | event | `oas-opened` | `oas-after-open` | announced | 未定 |
| `oas-closed` → `oas-after-close` | `oas-drawer` | event | `oas-closed` | `oas-after-close` | announced | 未定 |
| `oas-opened` → `oas-after-open` | `oas-drawer` | event | `oas-opened` | `oas-after-open` | announced | 未定 |
| `oas-exceed` → `oas-exceed-limit` | `oas-upload` | event | `oas-exceed` | `oas-exceed-limit` | announced | 未定 |
| `oas-after-show` → `oas-after-open` | `oas-backdrop` | event | `oas-after-show` | `oas-after-open` | announced | 未定 |
| `arrow-point-at-center` → 已移除 | `oas-popover` | attribute | `arrow-point-at-center` | — | removed | 未定 |
| `exportFileName` → `export-file-name / exportData(format, { fileName })` | `oas-table` | method | `exportFileName` | `export-file-name / exportData(format, { fileName })` | removed | 未定 |
| `iconRegistry / iconNames (root entry)` → `@oas-ui/icons/registry` | `@oas-ui/icons` | export | `iconRegistry / iconNames (root entry)` | `@oas-ui/icons/registry` | removed | 未定 |
| `--oas-glass-refraction` → 已移除 | `@oas-ui/theme` | css-var | `--oas-glass-refraction` | — | removed | 未定 |
| `@oas-ui/ui/data/table/core` → `@oas-ui/ui/data/table` | `@oas-ui/ui` | package-export | `@oas-ui/ui/data/table/core` | `@oas-ui/ui/data/table` | removed | 2.6.5 |
| `@oas-ui/ui/dist/cdn/<族>.js 隐式附带 theme-editor（任意族包加载即注册）` → `@oas-ui/ui/framework/theme-editor` | `@oas-ui/ui` | package-export | `@oas-ui/ui/dist/cdn/<族>.js 隐式附带 theme-editor（任意族包加载即注册）` | `@oas-ui/ui/framework/theme-editor` | removed | 2.7.3 |
| `@oas-ui/ui/dist/cdn.js 含全部 11 族（含 commerce/workbench/conversation 场景族）` → `@oas-ui/ui/dist/cdn.all.js（全量，v2.7.3 起可用）；通用场景 v2.8.0 起直接用 cdn.js` | `@oas-ui/ui` | package-export | `@oas-ui/ui/dist/cdn.js 含全部 11 族（含 commerce/workbench/conversation 场景族）` | `@oas-ui/ui/dist/cdn.all.js（全量，v2.7.3 起可用）；通用场景 v2.8.0 起直接用 cdn.js` | announced | 2.8.0 |

**经批准的非 major 提升例外**（单点豁免，removeIn 须为同 major 且严格高于当前版本的合法 x.y.z）：

- `@oas-ui/ui/data/table/core` → `@oas-ui/ui/data/table`（removeIn 2.6.5）：默认入口的等价别名（非独立 API 面，re-export 同一构造器），v2.6.4 已随默认入口语义切换预告 v2.6.5 移除；经批准提前一个 minor 移除，属单点例外，不构成任何先例
- `@oas-ui/ui/dist/cdn/<族>.js 隐式附带 theme-editor（任意族包加载即注册）` → `@oas-ui/ui/framework/theme-editor`（removeIn 2.7.3）：旧隐式附带行为已随 theme-editor 降按需批（e8c8a4181）在源码与族包产物中移除，随 v2.7.3 发布生效；此前误记为 announced / 2.7.5 预告，现按实装事实改为 removed / 2.7.3
- `@oas-ui/ui/dist/cdn.js 含全部 11 族（含 commerce/workbench/conversation 场景族）` → `@oas-ui/ui/dist/cdn.all.js（全量，v2.7.3 起可用）；通用场景 v2.8.0 起直接用 cdn.js`（removeIn 2.8.0）：cdn.js 语义翻转（全量→通用）为产品级默认值调整：cdn.all.js 在 2.7.3 先行可用给出完整迁移窗（2.7.3 发布→2.8.0 的整个周期），迁移预告同期发布；综合对 npm @2/^2 引用及下游项目的影响评估，定于 minor 2.8.0 执行
