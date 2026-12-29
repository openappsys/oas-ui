import { configDefaults, defineConfig } from 'vitest/config'
import { resolve } from 'node:path'

// 仅当显式配置 VITEST_MAX_WORKERS 为正数时限制单测并发 worker 数（向下取整，下限 1）；
// 未设或空串（如 GitHub 托管 runner）为 undefined，保持 Vitest 原生默认并发，行为完全不变。
const rawMaxWorkers = Number(process.env.VITEST_MAX_WORKERS)
const maxWorkers =
  Number.isFinite(rawMaxWorkers) && rawMaxWorkers > 0 ? Math.max(1, Math.floor(rawMaxWorkers)) : undefined

/**
 * 单测环境分流（test.projects）：
 *
 * - `node` 项目：只收**经实测验证**不依赖 DOM 全局的纯逻辑测试（纯算法/模型/源码扫描/SSR 渲染），
 *   使用 node 环境，省去每个测试文件创建 happy-dom 环境的开销；
 * - `dom` 项目：其余全部测试（默认走 happy-dom）。**新增测试默认落 dom**，零配置安全——
 *   除非明确加入下面的 node 白名单，否则不会在 node 下运行，避免隐式依赖 DOM 的测试崩溃或假绿。
 *
 * 白名单收录口径（逐文件静态检查 import 闭包 + 全量实跑验证）：
 * - 测试文件与其静态 import 闭包不触及 DOM 全局（document / window / HTMLElement / customElements 等）；
 * - 已带 `// @vitest-environment node` 标注的文件一并归入 node 项目，环境语义保持不变；
 * - 含 DOM 分支（如 `typeof document !== 'undefined'`）的测试即使通过也不收（避免少覆盖的假绿）。
 */
const nodeOnlyTests = [
  // core：纯字符串/格式化/语言标签/翻译器
  'packages/core/src/escape.test.ts',
  'packages/core/src/format-byte.test.ts',
  'packages/core/src/locale-tag.test.ts',
  'packages/core/src/translator.test.ts',
  // docs：脚本/文档源码扫描
  'packages/docs/demo-block-source.test.ts',
  'packages/docs/head-theme-script.test.ts',
  'packages/docs/md-import-check.test.ts',
  'packages/docs/sidebar-order.test.ts',
  // i18n：语料完整性/注册表/域切片边界
  'packages/i18n/src/locales/completeness.test.ts',
  'packages/i18n/src/registry.test.ts',
  'packages/i18n/src/slices/completeness.test.ts',
  'packages/i18n/src/slices/data-domains.test.ts',
  // icons：图标表/运行时注册（模块本身 DOM 无关）
  'packages/icons/src/index.test.ts',
  'packages/icons/src/runtime.test.ts',
  // theme：CSS 源文本检查
  'packages/theme/color-scheme.test.ts',
  'packages/theme/fallback.test.ts',
  'packages/theme/tailwind-bridge.test.ts',
  'packages/theme/theme-completeness.test.ts',
  // ui：纯模型/纯算法/源码扫描
  'packages/ui/src/commerce/goods-list/paged/paged.test.ts',
  'packages/ui/src/data/barcode/encoders.test.ts',
  'packages/ui/src/data/chart/ticks.test.ts',
  'packages/ui/src/data/diff-viewer/diff-model.test.ts',
  'packages/ui/src/data/json-viewer/json-model.test.ts',
  'packages/ui/src/data/qrcode/qr-vectors.test.ts',
  'packages/ui/src/data/qrcode/qr.test.ts',
  'packages/ui/src/data/qrcode/shapes.test.ts',
  'packages/ui/src/data/relative-time/relative-time.test.ts',
  'packages/ui/src/data/table/advanced/server-rows-cache.test.ts',
  'packages/ui/src/data/table/core-removed.test.ts',
  'packages/ui/src/data/table/import/index.test.ts',
  'packages/ui/src/data/table/model/index.test.ts',
  'packages/ui/src/data/table/model-core/model-core.test.ts',
  'packages/ui/src/data/table/model-core/same-origin-guard.test.ts',
  'packages/ui/src/data/table/model-core/server-group.test.ts',
  'packages/ui/src/data/table/pivot/pivot.test.ts',
  'packages/ui/src/data/table/pro-ssr.test.ts',
  'packages/ui/src/data/table/query/query.test.ts',
  'packages/ui/src/data/table/range/fill-series.test.ts',
  'packages/ui/src/data/table/row-geometry.test.ts',
  'packages/ui/src/data/table/row-model.test.ts',
  'packages/ui/src/data/table/value-format/value-format.test.ts',
  'packages/ui/src/families/families.test.ts',
  'packages/ui/src/form/color-picker/color.test.ts',
  'packages/ui/src/form/input/credit-card.test.ts',
  'packages/ui/src/form/questionnaire/when-engine.test.ts',
  'packages/ui/src/form/schema-form/compiler/compile.test.ts',
  'packages/ui/src/form/schema-form/compiler/expr.test.ts',
  'packages/ui/src/form/schema-form/compiler/path.test.ts',
  'packages/ui/src/form/schema-form/compiler/reactions.test.ts',
  'packages/ui/src/form/schema-form/compiler/refs.test.ts',
  'packages/ui/src/form/schema-form/compiler/validate.test.ts',
  'packages/ui/src/form/schema-form/compiler/widgets.test.ts',
  'packages/ui/src/form/shared/virtual-rows.test.ts',
  'packages/ui/src/i18n-entry-registration.test.ts',
  // sidenav 纯渲染内核（@vitest-environment node 标注 + import 闭包零 DOM，双保险入 node 白名单）
  'packages/ui/src/navigation/sidenav/docs-demo.test.ts',
  'packages/ui/src/navigation/sidenav/render.test.ts',
  'packages/ui/src/shared/choice.test.ts',
  'packages/ui/src/shared/dev-warn.test.ts',
  'packages/ui/src/shared/docs-icon-names.test.ts',
  'packages/ui/src/shared/flip-up.test.ts',
  'packages/ui/src/shared/icon-optin.test.ts',
  'packages/ui/src/shared/json-array.test.ts',
  'packages/ui/src/shared/listbox.test.ts',
  'packages/ui/src/shared/safe-url.test.ts',
  'packages/ui/src/shared/scrub.test.ts',
  'packages/ui/src/shared/size.test.ts',
  'packages/ui/src/shared/stable-id.test.ts',
  'packages/ui/src/shared/strip-css-comments.test.ts',
  'packages/ui/src/shared/window-data.test.ts',
  'packages/ui/src/skin-presets.test.ts',
  'packages/ui/src/ssr-exports.test.ts',
  'packages/ui/src/style-conventions.test.ts',
  'packages/ui/src/workbench/floating-panel/geometry.test.ts',
  'packages/ui/src/workbench/floating-panel/panel-stack.test.ts',
  'packages/ui/qa-regression/conventions.test.ts',
  // 适配层与 SSR 包：Node 侧纯逻辑测试
  'packages/next/src/client.ssr.test.ts',
  'packages/ssr/src/dev-warn-production.test.ts',
  'packages/ssr/src/locale-bootstrap-after.test.ts',
  'packages/ssr/src/locale-bootstrap-before.test.ts',
  'packages/ssr/src/shim-globals.test.ts',
  'packages/ssr/src/slot-trigger-node.test.ts',
]

export default defineConfig({
  resolve: {
    alias: {
      '@oas-ui/core': resolve(import.meta.dirname, 'packages/core/src'),
      '@oas-ui/theme': resolve(import.meta.dirname, 'packages/theme/index.css'),
      '@oas-ui/ui': resolve(import.meta.dirname, 'packages/ui/src'),
      '@oas-ui/icons': resolve(import.meta.dirname, 'packages/icons/src'),
      '@oas-ui/i18n': resolve(import.meta.dirname, 'packages/i18n/src'),
      '@oas-ui/ssr': resolve(import.meta.dirname, 'packages/ssr/src'),
    },
  },
  test: {
    globals: true,
    maxWorkers,
    projects: [
      {
        test: {
          name: 'node',
          environment: 'node',
          setupFiles: ['./vitest.setup.node.ts'],
          include: nodeOnlyTests,
        },
      },
      {
        test: {
          name: 'dom',
          environment: 'happy-dom',
          setupFiles: ['./vitest.setup.ts'],
          include: ['packages/**/*.test.ts'],
          exclude: [...configDefaults.exclude, ...nodeOnlyTests],
        },
      },
    ],
  },
})
