// portal 语义回归：chart 自定义 tooltip（options.tooltip）默认 portal（缺省 on）——
// 浮层搬入 body 级宿主；pointerout 隐藏后回收还原。自建确定性实例（demo 页懒渲染不可依赖）。
// 独立 fixture 页（gotoFixture）：文档站 demo 页新增内容后页面变高，VitePress 目录平滑滚动
// 会触发 chart 的 document 捕获 scroll 监听把 hover 刚显示的浮层收掉（与生产无关的时序竞态）
import { test, expect } from '@playwright/test'
import { gotoFixture, up } from './helpers'

test('chart tooltip 默认 portal：hover 落位宿主、移出回收还原', async ({ page }) => {
  const errors = await gotoFixture(page, { waitFor: ['oas-chart'] })
  await page.evaluate(() => {
    const el = document.createElement('oas-chart')
    el.id = 'chart-portal'
    el.setAttribute('type', 'bar')
    el.setAttribute('options', '{"tooltip":true}')
    el.setAttribute('data', '{"labels":["一季度","二季度","三季度"],"series":[{"name":"销售额","data":[120,200,90]}]}')
    document.body.appendChild(el)
  })
  await up(page, '#chart-portal')
  // 真实鼠标悬停第一个数据图元（pointerover 委托按 [data-chart-datum] 命中 → 浮层显示 + portal）。
  // 先滚到位：组件「滚动即收浮层」，hover 引发的滚动会在挂载后立刻隐藏（时序竞态）
  const bar = page.locator('#chart-portal svg [data-chart-datum]').first()
  await bar.scrollIntoViewIfNeeded()
  // 等两帧让 scrollIntoView 的滚动副作用落地（组件「滚动即收浮层」，迟到的 scroll 事件会把
  // hover 刚显示的浮层立即隐藏——时序竞态），替代固定 waitForTimeout
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      }),
  )
  await bar.hover()
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-chart').length > 0, null, { timeout: 5000 })
  const shown = await page.evaluate(() => {
    const el = document.querySelector('#chart-portal')!
    const ph = [...document.querySelectorAll('.oas-portal-chart')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner === el,
    )
    if (!ph) return { error: 'no tooltip portal host' }
    const tip = ph.shadowRoot?.querySelector('[part="tooltip"]')
    return {
      visible: tip?.getAttribute('data-visible') === 'true',
      text: tip?.textContent?.slice(0, 30) ?? '',
      detached: el.shadowRoot?.querySelector('[part="tooltip"]') == null,
    }
  })
  expect(shown.error).toBeUndefined()
  expect(shown.visible).toBe(true)
  // 默认浮层文案 = `系列名 · 分类: 值`（首个数据图元 = 销售额/一季度/120）
  expect(shown.text).toBe('销售额 · 一季度: 120')
  // 浮层已离开组件 shadow（宿主 shadow 内渲染）
  expect(shown.detached).toBe(true)

  // 移出数据图元 → pointerout → 隐藏 + 宿主回收 + 节点还原
  await page.mouse.move(5, 5)
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-chart').length === 0, null, { timeout: 5000 })
  const restored = await page.evaluate(
    () => document.querySelector('#chart-portal')?.shadowRoot?.querySelector('[part="tooltip"]') != null,
  )
  expect(restored).toBe(true)
  expect(errors, 'console/pageerror 零告警').toEqual([])
})
