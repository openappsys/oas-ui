// portal 语义回归：table 过滤面板/单元格浮层默认 portal（缺省 on）——各自搬入 body 级宿主。
// 覆盖：过滤面板落位与候选项渲染、点选后回收还原；单元格浮层 hover 落位与移出回收；
// 开态动态切档（on ↔ off）双向重归位与大小写不敏感。
import { test, expect } from '@playwright/test'
import { up, waitForTableMutationQuiet } from './helpers'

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

// 开态切 portal 直写通道回归：此前 portal 变更落 update 快路径（portal 不进渲染签名）命中
// settleEdit——切档静默取消进行中的单元格编辑并丢未提交值。现 portal 与 aria-label/caption
// 同级早退直写（重同步过滤面板会话 + 回收单元格浮层），编辑态零感知。
test('table 开态切 portal 不取消进行中的单元格编辑（未提交值不丢、零误派事件）', async ({ page }) => {
  await page.goto('/components/table.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => customElements.get('oas-table') != null, null, { timeout: 15000 })
  await page.evaluate(() => {
    const el = document.createElement('oas-table')
    el.id = 'tb-portal-edit'
    el.setAttribute('editable', '')
    el.setAttribute('row-key', 'name')
    el.setAttribute(
      'columns',
      JSON.stringify([
        { key: 'name', title: '名称', editable: true },
        { key: 'age', title: '年龄' },
      ]),
    )
    el.setAttribute('data', JSON.stringify([{ name: '甲', age: 1 }]))
    document.body.appendChild(el)
  })
  await up(page, '#tb-portal-edit')
  // 等编辑装饰就绪 + tbody 重建静默（WebKit 重建风暴竞态，见 helpers 注），再单次直派 dblclick
  await page.waitForFunction(
    () => {
      const td = document.querySelector('#tb-portal-edit')!.shadowRoot!.querySelector('tbody td')
      return !!td && td.classList.contains('editable-cell')
    },
    null,
    { timeout: 15000 },
  )
  await waitForTableMutationQuiet(page, 'tb-portal-edit')
  await page.evaluate(() => {
    const el = document.querySelector('#tb-portal-edit')!
    ;(el.shadowRoot!.querySelector('tbody td') as HTMLElement).dispatchEvent(
      new MouseEvent('dblclick', { bubbles: true, composed: true }),
    )
  })
  await page.waitForFunction(
    () => !!document.querySelector('#tb-portal-edit')!.shadowRoot!.querySelector('input.cell-editor'),
    null,
    { timeout: 5000 },
  )
  // 布防误派事件探针 + 键入未提交值
  await page.evaluate(() => {
    const w = window as unknown as { __portalEditEvents?: { edit: number; cancel: number } }
    w.__portalEditEvents = { edit: 0, cancel: 0 }
    const el = document.querySelector('#tb-portal-edit')!
    el.addEventListener('oas-edit', () => (w.__portalEditEvents!.edit += 1))
    el.addEventListener('oas-edit-cancel', () => (w.__portalEditEvents!.cancel += 1))
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('input.cell-editor')!
    input.value = '未提交值'
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }))
  })

  // on → off：编辑器在、未提交值在、编辑态标记在
  await page.evaluate(() => document.querySelector('#tb-portal-edit')!.setAttribute('portal', 'OFF'))
  const offState = await page.evaluate(() => {
    const el = document.querySelector('#tb-portal-edit')!
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('input.cell-editor')
    return {
      editor: !!input,
      value: input?.value ?? null,
      editing: !!el.shadowRoot!.querySelector('td[data-editing="true"]'),
    }
  })
  expect(offState.editor, 'off 切档编辑器仍在').toBe(true)
  expect(offState.value, 'off 切档未提交值不丢').toBe('未提交值')
  expect(offState.editing, 'off 切档编辑态标记保持').toBe(true)

  // off → on：同样零感知
  await page.evaluate(() => document.querySelector('#tb-portal-edit')!.setAttribute('portal', 'on'))
  const onState = await page.evaluate(() => {
    const el = document.querySelector('#tb-portal-edit')!
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('input.cell-editor')
    return { editor: !!input, value: input?.value ?? null }
  })
  expect(onState.editor, 'on 切档编辑器仍在').toBe(true)
  expect(onState.value, 'on 切档未提交值不丢').toBe('未提交值')

  const events = await page.evaluate(
    () => (window as unknown as { __portalEditEvents?: { edit: number; cancel: number } }).__portalEditEvents,
  )
  expect(events?.cancel, '零误派 oas-edit-cancel（静默拆即丢值）').toBe(0)
  expect(events?.edit, '零误派 oas-edit（切档不是提交）').toBe(0)

  // 切档后编辑交互仍完整可用：Esc 取消照常还原
  await page.evaluate(() => {
    const el = document.querySelector('#tb-portal-edit')!
    ;(el.shadowRoot!.querySelector('input.cell-editor') as HTMLElement).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }),
    )
  })
  await page.waitForFunction(
    () => !document.querySelector('#tb-portal-edit')!.shadowRoot!.querySelector('input.cell-editor'),
    null,
    { timeout: 5000 },
  )
  const cellText = await page.evaluate(
    () => document.querySelector('#tb-portal-edit')!.shadowRoot!.querySelector('tbody td')!.textContent,
  )
  expect(cellText, 'Esc 取消还原为旧值').toBe('甲')
})
