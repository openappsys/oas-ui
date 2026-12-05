import node from '@astrojs/node'
import { defineConfig } from 'astro/config'

/**
 * Astro 5 + Node standalone adapter：
 * - `output: 'server'`：页面在**请求期**渲染（`renderToString` 每次请求执行，证明 helper 可被
 *   任意 Node 框架按请求调用，而不是构建期一次性快照）；
 * - `@astrojs/node` standalone 入口 = `astro preview` / `node ./dist/server/entry.mjs`，
 *   端口固定 4303，与 next(4301) / nuxt(4302) / 文档站(4173) / dev(5175) 隔离。
 */
export default defineConfig({
  output: 'server',
  adapter: node({ mode: 'standalone' }),
  server: { host: '127.0.0.1', port: 4303 },
  devToolbar: { enabled: false },
})
