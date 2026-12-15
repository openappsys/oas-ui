// portal 语义回归：table 过滤面板/单元格浮层默认 portal（缺省 on）——各自搬入 body 级宿主。
// 覆盖：过滤面板落位与候选项渲染、点选后回收还原；单元格浮层 hover 落位与移出回收。
import { test, expect } from '@playwright/test'
import { up } from './helpers'

test('table 过滤面板默认 portal：落位宿主、候选渲染、选中后回收', async ({ page }) => {
  await page.goto('/components/table.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => customElements.get('oas-table') != null, null, { timeout: 15000 })
  // 自建确定性实例（name 列可过滤）
  await page.evaluate(() => {
    const el = document.createElement('oas-table')
    el.id = 'tb-portal'
    el.setAttribute(
      'columns',
      JSON.stringify([
        { key: 'name', title: '名称', filterable: true },
        { key: 'age', title: '年龄' },
      ]),
    )
    el.setAttribute(
      'data',
      JSON.stringify([
        { name: '甲', age: 1 },
        { name: '乙', age: 2 },
      ]),
    )
    document.body.appendChild(el)
  })
  await up(page, '#tb-portal')
  // 打开 name 列过滤面板
  await page.evaluate(() => {
    const el = document.querySelector('#tb-portal')!
    ;(el.shadowRoot?.querySelector('th[data-key="name"] .filter-btn') as HTMLElement | null)?.click()
  })
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-table-filter').length > 0, null, {
    timeout: 5000,
  })
  const r = await page.evaluate(() => {
    const el = document.querySelector('#tb-portal')!
    const ph = [...document.querySelectorAll('.oas-portal-table-filter')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner === el,
    )
    if (!ph) return { error: 'no filter portal host' }
    const panel = ph.shadowRoot?.querySelector('.filter-panel')
    const pr = panel?.getBoundingClientRect()
    const options = ph.shadowRoot?.querySelectorAll('.filter-option').length ?? 0
    return {
      panelRect: pr ? { w: Math.round(pr.width), h: Math.round(pr.height) } : null,
      options,
      detached: el.shadowRoot?.querySelector('.filter-panel') == null,
    }
  })
  expect(r.error).toBeUndefined()
  expect(r.options).toBe(2)
  expect(r.panelRect?.w).toBeGreaterThan(50)
  expect(r.detached).toBe(true)

  // 点选一个候选 → 过滤生效 + 面板关闭 → 宿主回收
  await page.evaluate(() => {
    const el = document.querySelector('#tb-portal')!
    const ph = [...document.querySelectorAll('.oas-portal-table-filter')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner === el,
    )
    ;(ph?.shadowRoot?.querySelector('.filter-option') as HTMLElement | null)?.click()
  })
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-table-filter').length === 0, null, {
    timeout: 5000,
  })
  // 过滤生效：数据行只剩 1 行
  const rows = await page.evaluate(
    () => document.querySelector('#tb-portal')?.shadowRoot?.querySelectorAll('tbody tr').length ?? 0,
  )
  expect(rows).toBe(1)
})

test('table 单元格浮层默认 portal：溢出 hover 落位宿主、移出回收', async ({ page }) => {
  await page.goto('/components/table.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => customElements.get('oas-table') != null, null, { timeout: 15000 })
  // 自建实例。cell-tooltip 的触发域=虚拟滚动表格（虚拟下 td 默认单行截断→横向溢出；
  // 非虚拟自然换行不溢出；ellipsis 列走原生 title 通道被候选判定豁免）
  await page.evaluate(() => {
    const el = document.createElement('oas-table')
    el.id = 'tb-tip'
    el.style.cssText = 'position:fixed;top:20px;left:20px;width:300px;z-index:99999'
    el.setAttribute('height', '200')
    el.setAttribute('table-layout', 'fixed')
    el.setAttribute('columns', JSON.stringify([{ key: 'name', title: '名称', width: 80 }]))
    el.setAttribute('data', JSON.stringify([{ name: '很长很长的文本内容会溢出单元格宽度触发全文浮层' }]))
    document.body.appendChild(el)
  })
  await up(page, '#tb-tip')
  const cell = page.locator('#tb-tip tbody td[data-col]').first()
  await cell.hover()
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-table-tooltip').length > 0, null, {
    timeout: 5000,
  })
  const shown = await page.evaluate(() => {
    const el = document.querySelector('#tb-tip')!
    const ph = [...document.querySelectorAll('.oas-portal-table-tooltip')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner === el,
    )
    if (!ph) return { error: 'no tooltip portal host' }
    const tip = ph.shadowRoot?.querySelector('[part="cell-tooltip"]')
    return {
      visible: tip?.getAttribute('data-visible') === 'true',
      text: tip?.textContent?.slice(0, 20) ?? '',
      detached: el.shadowRoot?.querySelector('[part="cell-tooltip"]') == null,
    }
  })
  expect(shown.error).toBeUndefined()
  expect(shown.visible).toBe(true)
  // 浮层全文 = 单元格溢出文本（截前 20 字符仍含完整前缀）
  expect(shown.text).toContain('很长很长的文本内容')
  expect(shown.detached).toBe(true)

  // 鼠标移出 → 隐藏 + 宿主回收 + 节点还原
  await page.mouse.move(5, 5)
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-table-tooltip').length === 0, null, {
    timeout: 5000,
  })
  const restored = await page.evaluate(
    () => document.querySelector('#tb-tip')?.shadowRoot?.querySelector('[part="cell-tooltip"]') != null,
  )
  expect(restored).toBe(true)
})
