import { defineConfig } from 'vitest/config'
import { resolve } from 'node:path'

// 仅当显式配置 VITEST_MAX_WORKERS 为正数时限制单测并发 worker 数（向下取整，下限 1）；
// 未设或空串（如 GitHub 托管 runner）为 undefined，保持 Vitest 原生默认并发，行为完全不变。
const rawMaxWorkers = Number(process.env.VITEST_MAX_WORKERS)
const maxWorkers =
  Number.isFinite(rawMaxWorkers) && rawMaxWorkers > 0 ? Math.max(1, Math.floor(rawMaxWorkers)) : undefined

export default defineConfig({
  resolve: {
    alias: {
      '@oas-ui/core': resolve(__dirname, 'packages/core/src'),
      '@oas-ui/theme': resolve(__dirname, 'packages/theme/index.css'),
      '@oas-ui/ui': resolve(__dirname, 'packages/ui/src'),
      '@oas-ui/icons': resolve(__dirname, 'packages/icons/src'),
      '@oas-ui/i18n': resolve(__dirname, 'packages/i18n/src'),
      '@oas-ui/ssr': resolve(__dirname, 'packages/ssr/src'),
    },
  },
  test: {
    environment: 'happy-dom',
    setupFiles: ['./vitest.setup.ts'],
    include: ['packages/**/*.test.ts'],
    globals: true,
    maxWorkers,
  },
})
