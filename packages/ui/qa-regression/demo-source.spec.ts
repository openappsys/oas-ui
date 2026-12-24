// 复核回归：DemoBlock 两连修——展示代码与 md 源一致 + 收起态圆角贴合。
//
// 背景一（snippet 漂移）：DemoBlock 旧实现运行时用 bodyEl.innerHTML 重新生成展示代码；
// 组件升级会改写宿主属性（oas-card 吸收 title 后 removeAttribute 防原生 tooltip）→
// 展示代码丢失 title="Project Overview" 等属性，与渲染不符。修复后展示代码来自构建期
// 注入的 source prop（md 插槽原文，见 .vitepress/demo-block-source.ts）。
// 背景二（收起态方角）：.demo-block 有圆角但 overflow: visible（demo 内浮层不能被裁），
// 收起态 body 是最后可见分区、圆角为 0，方角背景顶出卡片圆角边框。修复走状态类
// （demo-block--collapsed 时 body 补下圆角），不能用 overflow:hidden。
// 本 spec 从用户视角锁：
//  - zh/en card 基础块：snippet 保留 oas-card title 属性（实锤案例）；
//  - :script 块：脚本区（registerIconLibrary）与模板区都不受影响；
//  - 收起/展开两态的底角圆角归属正确，且 overflow 保持 visible（浮层生命线）。
import { test, expect, type Locator, type Page } from '@playwright/test'
import { up } from './helpers'

// SSR 注水完成信号：Vue 在 hydration（同步过程，事件监听随其挂载）结束后才把 __vue_app__
// 挂到挂载容器上。饱和负载下水合可能晚于交互到达数秒——此刻点击 toggle 会静默丢失
// （Vue 监听器未挂载，事件派发无接收方），code 区永不出现。先等信号再交互。
// interval 轮询与渲染帧解耦：满载下 rAF 会被饿死，rAF 轮询可能整段超时。
async function waitForHydration(page: Page): Promise<void> {
  await page.waitForFunction(
    () => {
      const app = document.querySelector('#app') as (HTMLElement & { __vue_app__?: unknown }) | null
      return !!app?.__vue_app__
    },
    undefined,
    { timeout: 15000, polling: 250 },
  )
}

// 折叠钮走 host 级 click 派发（不依赖命中测试坐标）。压测实证：满载 firefox 下点击
// 派发瞬间目标可因 oas-card 批量升级/滚动锚定持续位移（aim 点与目标相差 ~450px，事件
// 落在卡片壳上导致静默丢失）——本 spec 守的是「展示代码内容」契约，点击接线走同一
// Vue 监听通道即可（与 barrage item-click 用例同口径）。
async function expandBlock(block: Locator): Promise<void> {
  await block.locator('.demo-block__toggle').dispatchEvent('click')
}

test('DemoBlock 展示代码：zh card 基础块 snippet 保留 oas-card title 属性', async ({ page }) => {
  await page.goto('/components/card.html', { waitUntil: 'domcontentloaded' })
  const block = page.locator('.demo-block').filter({ has: page.locator('h3:text-is("基础卡片")') })
  await expect(block).toHaveCount(1)
  await waitForHydration(page)
  // 渲染侧：卡片标题真实可见（组件已升级、title 被吸收入 shadow）
  await expect(block.locator('.demo-block__body')).toContainText('项目概览')
  // 展示侧：snippet 必须保留源码里的 title 属性（升级移除宿主属性不得影响展示）
  await expandBlock(block)
  const code = block.locator('.demo-block__code')
  await expect(code).toContainText('<oas-card title="项目概览">')
})

test('DemoBlock 展示代码：en card 基础块 snippet 保留 title="Project Overview"（实锤案例）', async ({ page }) => {
  await page.goto('/en/components/card.html', { waitUntil: 'domcontentloaded' })
  const block = page.locator('.demo-block').filter({ has: page.locator('h3:text-is("Basic card")') })
  await expect(block).toHaveCount(1)
  await waitForHydration(page)
  await expect(block.locator('.demo-block__body')).toContainText('Project Overview')
  await expandBlock(block)
  const code = block.locator('.demo-block__code')
  await expect(code).toContainText('<oas-card title="Project Overview">')
})

test('DemoBlock 展示代码：:script 块脚本区与模板区完整（icon CDN 块）', async ({ page }) => {
  await page.goto('/components/icon.html', { waitUntil: 'domcontentloaded' })
  const block = page.locator('.demo-block').filter({ has: page.locator('h3', { hasText: 'CDN 图标库' }) })
  await expect(block).toHaveCount(1)
  await waitForHydration(page)
  await expandBlock(block)
  const code = block.locator('.demo-block__code')
  // script prop 提供的注册代码在前
  await expect(code).toContainText("registerIconLibrary('lucide'")
  // 模板区（构建期注入的插槽原文）在后
  await expect(code).toContainText('<oas-icon library="lucide" name="heart"')
})

test('DemoBlock 圆角：收起态 body 补下圆角贴合卡片；展开态 code 区有下圆角（视觉）', async ({ page }) => {
  await page.goto('/components/card.html', { waitUntil: 'domcontentloaded' })
  // 等 oas-card 升级：fallback.css 的 :not(:defined) 退化壳带 overflow:hidden（首屏防裸内容），
  // 升级前评估会撞上 overflow=hidden 的水合竞态（本断言守的是升级后的组件态契约）
  await up(page, 'oas-card')
  const block = page.locator('.demo-block').filter({ has: page.locator('h3:text-is("基础卡片")') })
  await expect(block).toHaveCount(1)
  await waitForHydration(page)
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
  await expandBlock(block)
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
