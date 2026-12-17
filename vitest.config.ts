import { defineConfig } from 'vitest/config'
import { resolve } from 'node:path'

// CI 下限制单测并发 worker 数（默认 3，由 workflow 显式注入 VITEST_MAX_WORKERS）：
// 自托管 CI 栈外层 cgroup 统一限 12 CPU（嵌套 dockerd 全部 job 共享，os.cpus() 可能仍见宿主机核数），
// 显式限流避免多 job 并发与 e2e / 构建超卖 CPU 触发外层整栈节流；本地非 CI 不设限，保持默认并发。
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
