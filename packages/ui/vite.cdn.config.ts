import { defineConfig } from 'vite'
import { resolve } from 'node:path'
import { stripStyleComments, foldStyleComments } from './scripts/strip-css-comments.ts'

/**
 * CDN IIFE bundle 构建（多入口，按需打包族）：
 * - 无 OAS_CDN_ENTRY：全量入口 src/index.ts 一次构建双产物 → dist/cdn.js + dist/cdn.all.js
 *   （两者同入口、同 IIFE 格式、同 minify 与同 sourcemap 口径，组件注册全集语义等价；
 *   cdn.all.js 为 v2.7.3 起新增的固定全量入口，cdn.js 本期语义不变）
 * - OAS_CDN_ENTRY=<族名>：族入口 src/families/<族>.ts → dist/cdn/<族>.js（基座内联 + 该族组件）
 *   （逐族单独构建——IIFE 不支持多入口共享 chunk；@oas-ui/core/i18n/icons 全内联，零外部依赖）
 * - 与主构建（preserveModules ESM）互不干扰：单独配置文件 + emptyOutDir:false
 * - 浏览器直连 unpkg 可用，普通 <script> 标签即可（IIFE 自执行注册，无需 type=module）
 *
 * 构建驱动：packages/ui/package.json `build` 内两段——`vite build --config vite.cdn.config.ts`
 * （无 OAS_CDN_ENTRY）一次产全量双产物 cdn.js + cdn.all.js，`build:cdn`
 * （node scripts/build-cdn.mjs）循环 11 族（带 OAS_CDN_ENTRY）产 dist/cdn/<族>.js。
 */

const FAMILIES = [
  'basic',
  'layout',
  'form',
  'feedback',
  'navigation',
  'data',
  'conversation',
  'workbench',
  'commerce',
  'framework',
  'overlay',
]

export default defineConfig(() => {
  const family = (process.env.OAS_CDN_ENTRY ?? '').trim()
  const isFamily = FAMILIES.includes(family)
  const entry = isFamily
    ? resolve(import.meta.dirname, `src/families/${family}.ts`)
    : resolve(import.meta.dirname, 'src/index.ts')
  const fileName = isFamily ? `cdn/${family}.js` : 'cdn.js'

  return {
    plugins: [
      {
        name: 'oas-strip-style-comments',
        enforce: 'pre',
        transform(code, id) {
          if (!/[\\/]packages[\\/]ui[\\/]src[\\/].*\.ts$/.test(id)) return null
          const out = foldStyleComments(stripStyleComments(code))
          return out === code ? null : { code: out, map: null }
        },
      },
    ],
    resolve: {
      // 数组形式保证匹配顺序：更具体的子路径必须先于包名映射（对象形式的匹配顺序不保证先长后短）
      alias: [
        // 内联工作区包源码而非其 dist，CDN 构建自包含、不依赖其他包先构建
        // 更具体的子路径必须先于包名映射（字符串 alias 是前缀匹配，否则会拼成 index.ts/<子路径>）
        // core 全部公开子路径逐条列出；新增 core exports 时同步补这里（守卫见 scripts/check-exports.mjs 只查 exports，不查这里）
        {
          find: '@oas-ui/core/format-byte',
          replacement: resolve(import.meta.dirname, '../core/src/format-byte.ts'),
        },
        {
          find: '@oas-ui/core/oas-element',
          replacement: resolve(import.meta.dirname, '../core/src/oas-element.ts'),
        },
        {
          find: '@oas-ui/core/form-element',
          replacement: resolve(import.meta.dirname, '../core/src/form-element.ts'),
        },
        {
          find: '@oas-ui/core/escape',
          replacement: resolve(import.meta.dirname, '../core/src/escape.ts'),
        },
        {
          find: '@oas-ui/core/ime',
          replacement: resolve(import.meta.dirname, '../core/src/ime.ts'),
        },
        {
          find: '@oas-ui/core/styles',
          replacement: resolve(import.meta.dirname, '../core/src/styles.ts'),
        },
        {
          find: '@oas-ui/core/style-tools',
          replacement: resolve(import.meta.dirname, '../core/src/style-tools.ts'),
        },
        {
          find: '@oas-ui/core/config-context',
          replacement: resolve(import.meta.dirname, '../core/src/config-context.ts'),
        },
        {
          find: '@oas-ui/core/translator',
          replacement: resolve(import.meta.dirname, '../core/src/translator.ts'),
        },
        {
          find: '@oas-ui/core/locale-tag',
          replacement: resolve(import.meta.dirname, '../core/src/locale-tag.ts'),
        },
        { find: '@oas-ui/core', replacement: resolve(import.meta.dirname, '../core/src/index.ts') },
        {
          find: /^@oas-ui\/i18n\/registry$/,
          replacement: resolve(import.meta.dirname, '../i18n/src/registry.ts'),
        },
        {
          find: /^@oas-ui\/i18n\/slices\/(.+)$/,
          replacement: resolve(import.meta.dirname, '../i18n/src/slices/$1.ts'),
        },
        { find: '@oas-ui/i18n', replacement: resolve(import.meta.dirname, '../i18n/src/index.ts') },
        { find: '@oas-ui/icons/register', replacement: resolve(import.meta.dirname, '../icons/src/register.ts') },
        { find: '@oas-ui/icons/runtime', replacement: resolve(import.meta.dirname, '../icons/src/runtime.ts') },
        { find: '@oas-ui/icons/registry', replacement: resolve(import.meta.dirname, '../icons/src/registry.ts') },
        // 正则 + $1 捕获：字符串前缀 alias 在 rolldown 下可能被更短的包名先匹配，正则语义无歧义
        {
          find: /^@oas-ui\/icons\/icons\/(.*)$/,
          replacement: `${resolve(import.meta.dirname, '../icons/src/icons').replaceAll('\\', '/')}/$1`,
        },
        { find: '@oas-ui/icons', replacement: resolve(import.meta.dirname, '../icons/src/index.ts') },
      ],
    },
    build: {
      lib: {
        entry,
        name: 'OASUI',
        // 全量双产物走下方 rolldownOptions.output 数组（lib.formats 在 output 为数组时会被 Vite 忽略并告警，
        // 故仅族包单输出保留 lib.formats/fileName 原路径）；两处 output 的 format/name/minify/sourcemap 与 lib 默认解析一致。
        ...(isFamily ? { formats: ['iife'] as 'iife'[], fileName: () => fileName } : {}),
      },
      // 全量一次构建同时产出 cdn.js（既有全量语义不变）与 cdn.all.js（固定全量 11 族）；
      // 族包模式不带 rolldownOptions.output，仍只产 dist/cdn/<族>.js。
      ...(isFamily
        ? {}
        : {
            rolldownOptions: {
              output: [
                { format: 'iife' as const, name: 'OASUI', entryFileNames: 'cdn.js' },
                { format: 'iife' as const, name: 'OASUI', entryFileNames: 'cdn.all.js' },
              ],
            },
          }),
      // IIFE 单入口本身不产 chunk；Vite 8 已默认 codeSplitting:false，
      // 旧的 output.inlineDynamicImports 会被忽略并告警，故不再显式设置。
      outDir: 'dist',
      // 不清空 dist：主构建的 preserveModules ESM 输出保留在同一目录
      emptyOutDir: false,
      sourcemap: true,
    },
  }
})
