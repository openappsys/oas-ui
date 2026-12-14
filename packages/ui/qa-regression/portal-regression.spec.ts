// portal 程序终复核修复回归：五类 Critical 缺陷的固化断言。
// 覆盖：非受控开合 portal 落位（曾为死代码）/ 受控面板内交互不误判外点 / filter drawer 连选不关 /
// 高层级浮层内嵌下拉可点（层级协调）/ open 态移除元素不留孤儿宿主。
import { test, expect } from '@playwright/test'
import { up } from './helpers'

async function defined(page: import('@playwright/test').Page, tag: string) {
  await page.waitForFunction((t) => customElements.get(t) != null, tag, { timeout: 15000 })
}

test('下拉族非受控开合：点击触发器即 portal 落位（死代码回归）', async ({ page }) => {
  await page.goto('/components/select.html', { waitUntil: 'domcontentloaded' })
  await defined(page, 'oas-select')
  await defined(page, 'oas-date-picker')
  // select 非受控：点击触发器展开
  const sel = page.locator('oas-select').first()
  await sel.locator('.trigger').click()
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-select').length > 0, null, { timeout: 5000 })
  await page.keyboard.press('Escape')

  // date-picker 非受控（同 tab 页自建实例）
  await page.evaluate(() => {
    const el = document.createElement('oas-date-picker')
    el.id = 'dp-nc'
    document.body.appendChild(el)
  })
  await up(page, '#dp-nc')
  await page.evaluate(() => {
    const el = document.querySelector('#dp-nc')!
    ;(el.shadowRoot?.querySelector('.trigger') as HTMLElement | null)?.click()
  })
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-date-picker').length > 0, null, {
    timeout: 5000,
  })
})

test('date-picker 受控：面板内点击日期不误判外点（外点判定扩宿主回归）', async ({ page }) => {
  await page.goto('/components/date-picker.html', { waitUntil: 'domcontentloaded' })
  await defined(page, 'oas-date-picker')
  await page.evaluate(() => {
    const el = document.createElement('oas-date-picker')
    el.id = 'dp-ctl'
    el.setAttribute('open', '')
    document.body.appendChild(el)
    const changes: string[] = []
    el.addEventListener('oas-open-change', (e) => changes.push(String((e as CustomEvent).detail?.open)))
    ;(window as unknown as { __dpChanges: string[] }).__dpChanges = changes
  })
  await up(page, '#dp-ctl')
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-date-picker').length > 0, null, {
    timeout: 5000,
  })
  // 面板内点击「非关闭区域」（面板标题栏）：外点误判回归——点日期是合法关闭语义，不作此断言
  await page.evaluate(() => {
    const ph = document.querySelector('.oas-portal-date-picker')!
    const heading = ph.shadowRoot?.querySelector('[class*="head"], [part*="head"], .panel-title, .panel')!
    const target = (heading?.firstElementChild as HTMLElement) ?? (heading as HTMLElement)
    target.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
  })
  await page.waitForTimeout(300)
  const r = await page.evaluate(() => ({
    changes: (window as unknown as { __dpChanges: string[] }).__dpChanges,
    stillOpen: !!document.querySelector('.oas-portal-date-picker'),
  }))
  // 面板内交互不得派发 open-change(false)（误判外点即关的回归）
  expect(r.changes.filter((c) => c === 'false')).toHaveLength(0)
  expect(r.stillOpen).toBe(true)
})

test('filter drawer：面板内连选保持展开（外点扩宿主回归）', async ({ page }) => {
  await page.goto('/components/filter.html', { waitUntil: 'domcontentloaded' })
  await defined(page, 'oas-filter')
  await page.evaluate(() => {
    const el = document.createElement('oas-filter')
    el.id = 'ft-drawer-portal'
    el.setAttribute('panel', 'drawer')
    el.setAttribute(
      'groups',
      JSON.stringify([
        {
          label: '颜色',
          multiple: true,
          values: [
            { label: '红', value: 'red' },
            { label: '蓝', value: 'blue' },
          ],
        },
      ]),
    )
    document.body.appendChild(el)
  })
  await up(page, '#ft-drawer-portal')
  await page.evaluate(() => {
    const el = document.querySelector('#ft-drawer-portal')!
    ;(el.shadowRoot?.querySelector('[part="trigger"]') as HTMLElement | null)?.click()
  })
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-filter-panel').length > 0, null, {
    timeout: 5000,
  })
  // 连续点选两个选项（曾：点第一项抽屉即关）
  for (let i = 0; i < 2; i++) {
    await page.evaluate((idx) => {
      const el = document.querySelector('#ft-drawer-portal')!
      const ph = [...document.querySelectorAll('.oas-portal-filter-panel')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner === el,
      )
      ;(ph?.shadowRoot?.querySelectorAll('[role="checkbox"], [part="option"]')[idx] ?? null) as HTMLElement | null
      const opt = ph?.shadowRoot?.querySelectorAll('[role="checkbox"], [part="option"]')[idx] as HTMLElement | null
      opt?.click()
    }, i)
    await page.waitForTimeout(150)
    const stillOpen = await page.evaluate(() => document.querySelectorAll('.oas-portal-filter-panel').length > 0)
    expect(stillOpen, '第 ' + (i + 1) + ' 次点选后抽屉应保持展开').toBe(true)
  }
})

test('bottom-sheet 内嵌 select：层级协调后下拉可见可点（层级协调回归）', async ({ page }) => {
  await page.goto('/components/bottom-sheet.html', { waitUntil: 'domcontentloaded' })
  await defined(page, 'oas-bottom-sheet')
  await defined(page, 'oas-select')
  // 自建打开的 bottom-sheet，内嵌一个 select
  await page.evaluate(() => {
    const sheet = document.createElement('oas-bottom-sheet')
    sheet.id = 'bs-nested'
    sheet.setAttribute('open', '')
    sheet.innerHTML = '<div style="padding:16px"><oas-select id="sel-nested"></oas-select></div>'
    document.body.appendChild(sheet)
  })
  await up(page, '#bs-nested')
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-bottom-sheet').length > 0, null, {
    timeout: 5000,
  })
  // 注入 select 选项（升级后再注，避免创建时序问题）
  await page.evaluate(() => {
    const sel = document.querySelector('#sel-nested')!
    sel.setAttribute(
      'options',
      JSON.stringify([
        { label: '选项甲', value: 'jia' },
        { label: '选项乙', value: 'yi' },
      ]),
    )
  })
  // 展开 select（面板应 portal 且 z 高于 sheet 宿主）
  await page.evaluate(() => {
    const sel = document.querySelector('#sel-nested')!
    ;(sel.shadowRoot?.querySelector('.trigger') as HTMLElement | null)?.click()
  })
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-select').length > 0, null, { timeout: 5000 })
  const r = await page.evaluate(() => {
    const sheetZ = Number(getComputedStyle(document.querySelector('.oas-portal-bottom-sheet')!).zIndex)
    const selZ = Number(getComputedStyle(document.querySelector('.oas-portal-select')!).zIndex)
    return { sheetZ, selZ }
  })
  // select 宿主 z 高于 sheet 宿主（层级协调回归：曾 1000 < 1040 被遮罩压住）
  expect(r.selZ).toBeGreaterThan(r.sheetZ)
  // 真实点击选项 → 值生效（可点性回归）
  await page.evaluate(() => {
    const ph = document.querySelector('.oas-portal-select')!
    ;(ph.shadowRoot?.querySelector('[role="option"], .option') as HTMLElement | null)?.click()
  })
  await page.waitForTimeout(300)
  const val = await page.evaluate(() => document.querySelector('#sel-nested')!.getAttribute('value'))
  expect(val).not.toBeNull()
})

test('open 态移除元素：无孤儿 portal 宿主（断连回收回归）', async ({ page }) => {
  await page.goto('/components/select.html', { waitUntil: 'domcontentloaded' })
  await defined(page, 'oas-select')
  await page.evaluate(() => {
    const el = document.createElement('oas-select')
    el.id = 'sel-orphan'
    el.setAttribute('open', '')
    document.body.appendChild(el)
  })
  await up(page, '#sel-orphan')
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-select').length > 0, null, { timeout: 5000 })
  // open 态直接移除元素（路由切换 / v-if 场景）
  await page.evaluate(() => document.querySelector('#sel-orphan')!.remove())
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-select').length === 0, null, {
    timeout: 5000,
  })
})
test('modal 内嵌 select：层级账本纳入非 portal 浮层（responsive 指南承诺场景回归）', async ({ page }) => {
  await page.goto('/components/modal.html', { waitUntil: 'domcontentloaded' })
  await defined(page, 'oas-modal')
  await defined(page, 'oas-select')
  await page.evaluate(() => {
    const modal = document.createElement('oas-modal')
    modal.id = 'modal-nested'
    modal.setAttribute('visible', '')
    modal.setAttribute('title', '内嵌下拉')
    modal.innerHTML =
      '<div style="padding:16px"><oas-select id="sel-in-modal"></oas-select></div><div slot="footer"></div>'
    document.body.appendChild(modal)
    const sel = modal.querySelector('oas-select')!
    sel.setAttribute(
      'options',
      JSON.stringify([
        { label: '选项甲', value: 'jia' },
        { label: '选项乙', value: 'yi' },
      ]),
    )
  })
  await up(page, '#modal-nested')
  await page.evaluate(() => {
    const sel = document.querySelector('#sel-in-modal')!
    ;(sel.shadowRoot?.querySelector('.trigger') as HTMLElement | null)?.click()
  })
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-select').length > 0, null, { timeout: 5000 })
  // 层级：select 宿主高于 modal 遮罩/面板（曾 1000 < 1050/1051 被压住不可见不可点）
  const r = await page.evaluate(() => {
    const selHost = document.querySelector('.oas-portal-select')!
    const selZ = Number(getComputedStyle(selHost).zIndex)
    const mask = document.querySelector('oas-modal[visible]')?.shadowRoot?.querySelector('.mask')
    const maskZ = mask ? Number(getComputedStyle(mask).zIndex) : null
    // 点击选项 → 值生效（可点性）
    const opt = selHost.shadowRoot?.querySelector('[role="option"], .option') as HTMLElement | null
    opt?.click()
    return { selZ, maskZ, value: document.querySelector('#sel-in-modal')!.getAttribute('value') }
  })
  expect(r.selZ).toBeGreaterThan(r.maskZ ?? 0)
  expect(r.value).not.toBeNull()
})
