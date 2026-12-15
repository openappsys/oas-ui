// portal 语义回归：table 过滤面板/单元格浮层默认 portal（缺省 on）——各自搬入 body 级宿主。
// 覆盖：过滤面板落位与候选项渲染、点选后回收还原；单元格浮层 hover 落位与移出回收；
// 开态动态切档（on ↔ off）双向重归位与大小写不敏感。
import { test, expect } from '@playwright/test'
import { up } from './helpers'

/** 页面内按 owner 元素匹配自己的 portal 宿主（类名会撞，owner 反向引用为准） */
const FIND_HOST_FN = `
  (tag, owner) => [...document.querySelectorAll('.oas-portal-' + tag)].find(
    (h) => h.__overlayPortalOwner === owner,
  )
`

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

test('table 过滤面板开态动态切 portal：off 还原组件 shadow 保持打开 / on 重挂宿主（大小写不敏感）', async ({
  page,
}) => {
  await page.goto('/components/table.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => customElements.get('oas-table') != null, null, { timeout: 15000 })
  await page.evaluate(() => {
    const el = document.createElement('oas-table')
    el.id = 'tb-portal-switch'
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
  await up(page, '#tb-portal-switch')
  // 打开 name 列过滤面板（默认 portal=on → 面板在 body 级宿主）
  await page.evaluate(() => {
    const el = document.querySelector('#tb-portal-switch')!
    ;(el.shadowRoot?.querySelector('th[data-key="name"] .filter-btn') as HTMLElement | null)?.click()
  })
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-table-filter').length > 0, null, {
    timeout: 5000,
  })

  // on → off：面板立即还原回组件 shadow 且保持打开、定位在视口内
  await page.evaluate(() => document.querySelector('#tb-portal-switch')!.setAttribute('portal', 'off'))
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-table-filter').length === 0, null, {
    timeout: 5000,
  })
  const offState = await page.evaluate(() => {
    const el = document.querySelector('#tb-portal-switch')!
    const panel = el.shadowRoot?.querySelector('.filter-panel')
    const rect = panel?.getBoundingClientRect()
    return {
      open: panel != null,
      options: el.shadowRoot?.querySelectorAll('.filter-option').length ?? 0,
      positioned: rect != null && rect.width > 50 && rect.top >= 0 && rect.bottom <= window.innerHeight,
    }
  })
  expect(offState.open, 'off 后面板还原回组件 shadow 且未关闭').toBe(true)
  expect(offState.options, '面板候选仍在（保持打开）').toBe(2)
  expect(offState.positioned, '面板定位仍在视口内').toBe(true)

  // off → on：面板重新挂入 body 级宿主（保持打开）
  await page.evaluate(() => document.querySelector('#tb-portal-switch')!.setAttribute('portal', 'on'))
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-table-filter').length > 0, null, {
    timeout: 5000,
  })
  const onState = await page.evaluate<{ detached: boolean; options: number }>(`
    (() => {
      const el = document.querySelector('#tb-portal-switch')
      const ph = ${FIND_HOST_FN}
      const host = ph ? ph('table-filter', el) : null
      return {
        detached: el.shadowRoot?.querySelector('.filter-panel') == null,
        options: host?.shadowRoot?.querySelectorAll('.filter-option').length ?? 0,
      }
    })()
  `)
  expect(onState.detached, 'on 后面板重新挂入宿主').toBe(true)
  expect(onState.options, '面板候选随迁（保持打开）').toBe(2)

  // 大小写不敏感：'OFF' 与 'off' 同口径
  await page.evaluate(() => document.querySelector('#tb-portal-switch')!.setAttribute('portal', 'OFF'))
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-table-filter').length === 0, null, {
    timeout: 5000,
  })
  const upperState = await page.evaluate(
    () => document.querySelector('#tb-portal-switch')!.shadowRoot?.querySelector('.filter-panel') != null,
  )
  expect(upperState, "'OFF' 同样还原回组件 shadow").toBe(true)
})

test('table 单元格浮层开态动态切 portal：off 回收宿主还原节点 / on 重挂宿主', async ({ page }) => {
  await page.goto('/components/table.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => customElements.get('oas-table') != null, null, { timeout: 15000 })
  await page.evaluate(() => {
    const el = document.createElement('oas-table')
    el.id = 'tb-tip-switch'
    el.style.cssText = 'position:fixed;top:20px;left:20px;width:300px;z-index:99999'
    el.setAttribute('height', '200')
    el.setAttribute('table-layout', 'fixed')
    el.setAttribute('columns', JSON.stringify([{ key: 'name', title: '名称', width: 80 }]))
    el.setAttribute('data', JSON.stringify([{ name: '很长很长的文本内容会溢出单元格宽度触发全文浮层' }]))
    document.body.appendChild(el)
  })
  await up(page, '#tb-tip-switch')
  const cell = page.locator('#tb-tip-switch tbody td[data-col]').first()
  await cell.hover()
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-table-tooltip').length > 0, null, {
    timeout: 5000,
  })

  // on → off：宿主回收、浮层节点还原回组件 shadow（属性触发的 update 收敛隐藏——无孤儿浮层不变量）
  await page.evaluate(() => document.querySelector('#tb-tip-switch')!.setAttribute('portal', 'off'))
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-table-tooltip').length === 0, null, {
    timeout: 5000,
  })
  const offState = await page.evaluate(() => {
    const el = document.querySelector('#tb-tip-switch')!
    const tip = el.shadowRoot?.querySelector('[part="cell-tooltip"]')
    return { restored: tip != null, visible: tip?.getAttribute('data-visible') }
  })
  expect(offState.restored, 'off 后浮层节点还原回组件 shadow').toBe(true)
  expect(offState.visible, 'update 收敛隐藏（既有无孤儿浮层不变量）').toBe('false')

  // off → on + 重新 hover：浮层按新档重新挂入 body 级宿主
  await page.mouse.move(5, 5)
  await page.evaluate(() => document.querySelector('#tb-tip-switch')!.setAttribute('portal', 'on'))
  await cell.hover()
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-table-tooltip').length > 0, null, {
    timeout: 5000,
  })
  const onState = await page.evaluate<{ detached: boolean; visible: boolean }>(`
    (() => {
      const el = document.querySelector('#tb-tip-switch')
      const ph = ${FIND_HOST_FN}
      const host = ph ? ph('table-tooltip', el) : null
      const tip = host?.shadowRoot?.querySelector('[part="cell-tooltip"]')
      return {
        detached: el.shadowRoot?.querySelector('[part="cell-tooltip"]') == null,
        visible: tip?.getAttribute('data-visible') === 'true',
      }
    })()
  `)
  expect(onState.detached, 'on 后浮层重新挂入宿主').toBe(true)
  expect(onState.visible, '重新 hover 显示全文').toBe(true)
})
