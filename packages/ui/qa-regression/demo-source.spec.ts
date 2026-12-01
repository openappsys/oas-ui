// 复核回归：DemoBlock issue #2 两连修——展示代码与 md 源一致 + 收起态圆角贴合。
//
// 背景一（snippet 漂移）：DemoBlock 旧实现运行时用 bodyEl.innerHTML 重新生成展示代码；
// 组件升级会改写宿主属性（oas-card 吸收 title 后 removeAttribute 防原生 tooltip）→
// 展示代码丢失 title="Project Overview" 等属性，与渲染不符。修复后展示代码来自构建期
// 注入的 source prop（md 插槽原文，见 .vitepress/demo-block-source.ts）。
// 背景二（收起态方角）：.demo-block 有圆角但 overflow: visible（demo 内浮层不能被裁），
// 收起态 body 是最后可见分区、圆角为 0，方角背景顶出卡片圆角边框。修复走状态类
// （demo-block--collapsed 时 body 补下圆角），不能用 overflow:hidden。
// 本 spec 从用户视角锁：
//  - zh/en card 基础块：snippet 保留 oas-card title 属性（issue 实锤案例）；
//  - :script 块：脚本区（registerIconLibrary）与模板区都不受影响；
//  - 收起/展开两态的底角圆角归属正确，且 overflow 保持 visible（浮层生命线）。
import { test, expect } from '@playwright/test'
import { up } from './helpers'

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

test('DemoBlock 圆角：收起态 body 补下圆角贴合卡片；展开态 code 区有下圆角（issue #2 视觉）', async ({ page }) => {
  await page.goto('/components/card.html', { waitUntil: 'domcontentloaded' })
  // 等 oas-card 升级：fallback.css 的 :not(:defined) 退化壳带 overflow:hidden（首屏防裸内容），
  // 升级前评估会撞上 overflow=hidden 的水合竞态（本断言守的是升级后的组件态契约）
  await up(page, 'oas-card')
  const block = page.locator('.demo-block').filter({ has: page.locator('h3:text-is("基础卡片")') })
  await expect(block).toHaveCount(1)
  // 生命线：overflow 必须保持 visible——圆角修复不得走 overflow:hidden（会裁掉 demo 内浮层）。
  // 根元素与 body 都断言：浮层（popover/dropdown）多渲染在 body 内，只守根元素会被 body 加 overflow 绕过
  const overflows = await block.evaluate((el) => ({
    root: getComputedStyle(el).overflow,
    body: getComputedStyle(el.querySelector('.demo-block__body')!).overflow,
  }))
  expect(overflows.root, '.demo-block overflow 必须保持 visible（demo 内浮层生命线）').toBe('visible')
  expect(overflows.body, '.demo-block__body overflow 必须保持 visible（浮层真正所在层）').toBe('visible')
  // 与卡片圆角同源对比（token 调值不误报）：取 block 自身计算圆角做基准
  const blockRadius = await block.evaluate((el) => getComputedStyle(el).borderBottomLeftRadius)
  expect(blockRadius, '基准非零（block 与 body 同时归零的静默通过缺口）').not.toBe('0px')
  // 收起态（默认）：body 是最后可见分区，方角会顶出卡片圆角边框——必须补下圆角
  const collapsed = await block.evaluate((el) => {
    const cs = getComputedStyle(el.querySelector('.demo-block__body')!)
    return { bl: cs.borderBottomLeftRadius, br: cs.borderBottomRightRadius }
  })
  expect(collapsed.bl, '收起态 body 左底角应贴合卡片圆角（与 block 同源）').toBe(blockRadius)
  expect(collapsed.br, '收起态 body 右底角应贴合卡片圆角').toBe(blockRadius)
  // 展开态：code 区是最后可见分区（自带下圆角）；body 回到中间分区、下圆角归零
  await block.locator('.demo-block__toggle').click()
  const expanded = await block.evaluate((el) => {
    const body = getComputedStyle(el.querySelector('.demo-block__body')!)
    const code = getComputedStyle(el.querySelector('.demo-block__code')!)
    return {
      bodyBl: body.borderBottomLeftRadius,
      codeBl: code.borderBottomLeftRadius,
      codeBr: code.borderBottomRightRadius,
    }
  })
  expect(expanded.codeBl, '展开态 code 区左底角应有圆角').toBe(blockRadius)
  expect(expanded.codeBr, '展开态 code 区右底角应有圆角').toBe(blockRadius)
  expect(expanded.bodyBl, '展开态 body 回到中间分区（下圆角归零）').toBe('0px')
})
