// 复核回归：DemoBlock 展示代码与 md 源一致（issue #2，构建期 source 注入）。
//
// 背景：DemoBlock 旧实现运行时用 bodyEl.innerHTML 重新生成展示代码；组件升级会改写宿主
// 属性（oas-card 吸收 title 后 removeAttribute 防原生 tooltip）→ 展示代码丢失
// title="Project Overview" 等属性，与渲染不符。修复后展示代码来自构建期注入的
// source prop（md 插槽原文，见 .vitepress/demo-block-source.ts）。
// 本 spec 从用户视角锁「展开查看代码后 snippet 与源码一致」：
//  - zh/en card 基础块：snippet 保留 oas-card title 属性（issue 实锤案例）；
//  - :script 块：脚本区（registerIconLibrary）与模板区都不受影响。
import { test, expect } from '@playwright/test'

test('DemoBlock 展示代码：zh card 基础块 snippet 保留 oas-card title 属性（issue #2）', async ({ page }) => {
  await page.goto('/components/card.html', { waitUntil: 'domcontentloaded' })
  const block = page.locator('.demo-block').filter({ has: page.locator('h3:text-is("基础卡片")') })
  await expect(block).toHaveCount(1)
  // 渲染侧：卡片标题真实可见（组件已升级、title 被吸收入 shadow）
  await expect(block.locator('.demo-block__body')).toContainText('项目概览')
  // 展示侧：snippet 必须保留源码里的 title 属性（升级移除宿主属性不得影响展示）
  await block.locator('.demo-block__toggle').click()
  const code = block.locator('.demo-block__code-body, .demo-block__code > pre')
  await expect(code).toContainText('<oas-card title="项目概览">')
})

test('DemoBlock 展示代码：en card 基础块 snippet 保留 title="Project Overview"（issue #2 实锤案例）', async ({
  page,
}) => {
  await page.goto('/en/components/card.html', { waitUntil: 'domcontentloaded' })
  const block = page.locator('.demo-block').filter({ has: page.locator('h3:text-is("Basic card")') })
  await expect(block).toHaveCount(1)
  await expect(block.locator('.demo-block__body')).toContainText('Project Overview')
  await block.locator('.demo-block__toggle').click()
  const code = block.locator('.demo-block__code-body, .demo-block__code > pre')
  await expect(code).toContainText('<oas-card title="Project Overview">')
})

test('DemoBlock 展示代码：:script 块脚本区与模板区完整（icon CDN 块）', async ({ page }) => {
  await page.goto('/components/icon.html', { waitUntil: 'domcontentloaded' })
  const block = page.locator('.demo-block').filter({ has: page.locator('h3', { hasText: 'CDN 图标库' }) })
  await expect(block).toHaveCount(1)
  await block.locator('.demo-block__toggle').click()
  const code = block.locator('.demo-block__code-body, .demo-block__code > pre')
  // script prop 提供的注册代码在前
  await expect(code).toContainText("registerIconLibrary('lucide'")
  // 模板区（构建期注入的插槽原文）在后
  await expect(code).toContainText('<oas-icon library="lucide" name="heart"')
})
