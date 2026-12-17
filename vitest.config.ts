import { defineConfig } from 'vitest/config'
import { resolve } from 'node:path'

// CI 下限制单测并发 worker 数（默认 3，可用 VITEST_MAX_WORKERS 覆盖）：
// 12 核自托管 runner 多 job 并发时避免与 e2e / 构建超卖 CPU；本地非 CI 不设限，保持默认并发。
const rawMaxWorkers = Number(process.env.VITEST_MAX_WORKERS || 3)
const ciMaxWorkers = process.env.CI
  ? Number.isInteger(rawMaxWorkers) && rawMaxWorkers > 0
    ? rawMaxWorkers
    : 3
  : undefined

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
    ...(ciMaxWorkers !== undefined ? { maxWorkers: ciMaxWorkers } : {}),
  },
})
