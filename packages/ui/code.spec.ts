import { test, expect } from '@playwright/test'
import { readdirSync } from 'node:fs'
import { resolve, basename } from 'node:path'

// 组件总览页（index.md）是纯目录导航、不含 demo 块（预期行为），
// 示例代码检查只面向 demo 页，故收 PAGES 时跳过它。
const PAGES = readdirSync(resolve(import.meta.dirname, '../docs/docs/components'))
  .filter((f) => f.endsWith('.md'))
  .filter((f) => f !== 'index.md')
  .map((f) => `/components/${basename(f, '.md')}.html`)

// 文件内 test 并行：每页 1 test 曾串行共享 1 个 worker；各 test 独立 page，无共享状态
test.describe.configure({ mode: 'parallel' })

for (const page of PAGES) {
  test(`示例代码展示：${page}`, async ({ page: p }) => {
    // networkidle：等 Vue 水合完成——DemoBlock 三期起代码区 v-if 收起，展开依赖 toggle 的
    // Vue 点击处理器；domcontentloaded 时水合未完成，点击空发（旧 v-show 时代码常在 DOM，
    // 测试从未真正依赖 toggle 生效——三期后该竞态显形，editable 页实抓）
    await p.goto(page, { waitUntil: 'networkidle' })
    await p.waitForSelector('.demo-block', { state: 'attached' })
    const blocks = p.locator('.demo-block')
    const count = await blocks.count()
    for (let i = 0; i < count; i++) {
      const block = blocks.nth(i)
      // 展开重试：水合边界上偶发首次点击未生效（aria-expanded 不翻转），重试到展开为止
      await expect(async () => {
        await block.locator('.demo-block__toggle').click()
        await expect(block.locator('.demo-block__toggle')).toHaveAttribute('aria-expanded', 'true', {
          timeout: 1000,
        })
      }).toPass({ timeout: 15_000 })
      // 代码块异步渲染：先 fallback（`.demo-block__code > pre`），Shiki 高亮完成后换成
      // `.demo-block__code-body`（template+script 两段、各含 <code>）。用「二选一状态」的容器定位，
      // 避免命中多个 code 触发 strict mode——快 server 下高亮更快完成，旧的 `.demo-block__code code`
      // 会同时匹配 fallback 与高亮两处/多段而挂（曾误报为空）。
      const code = block.locator('.demo-block__code-body, .demo-block__code > pre')
      await expect(code, `${page} 第 ${i + 1} 个 DemoBlock 示例代码为空`).not.toBeEmpty()
      // 图标墙块源码只有 <div id="icon-wall">，oas-icon 由 onMounted 动态 import 生成
      // （纯 SVG 画廊），故按内容精准豁免（曾用序号豁免，demo 块增减后序号漂移误伤）；
      // 不放宽整页断言——其余所有 demo 块仍必须含 oas-* 标签。
      const blockHtml = await block.locator('.demo-block__body').innerHTML()
      const isIconWallBlock = blockHtml.includes('id="icon-wall"')
      if (!isIconWallBlock) {
        // 代码里应包含至少一个 oas- 组件标签
        await expect(code, `${page} 第 ${i + 1} 个 DemoBlock 无组件标签`).toContainText(/oas-[a-z-]+/)
      }
    }
  })
}
