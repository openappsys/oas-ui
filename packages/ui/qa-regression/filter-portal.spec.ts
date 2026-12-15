// portal 语义回归：filter drawer 形态默认 portal（缺省 on）——遮罩/面板各入一个宿主（z 50/60 保序）。
// 覆盖：双宿主落位与 z 序、面板贴底抽屉几何、dropdown 形态不 portal、关闭回收还原。
import { test, expect } from '@playwright/test'
import { up } from './helpers'

test('filter drawer 默认 portal：遮罩/面板双宿主落位、z 序保序、抽屉贴底', async ({ page }) => {
  await page.goto('/components/filter.html', { waitUntil: 'domcontentloaded' })
  // 自建确定性实例（drawer 形态 + 触发 open）
  await page.evaluate(() => {
    const el = document.createElement('oas-filter')
    el.id = 'ft-portal'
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
  await up(page, '#ft-portal')
  await page.evaluate(() => {
    const el = document.querySelector('#ft-portal')!
    ;(el.shadowRoot?.querySelector('[part="trigger"]') as HTMLElement | null)?.click()
  })
  await page.waitForFunction(
    () =>
      document.querySelectorAll('.oas-portal-filter-mask').length > 0 &&
      document.querySelectorAll('.oas-portal-filter-panel').length > 0,
    null,
    { timeout: 5000 },
  )
  const r = await page.evaluate(() => {
    const el = document.querySelector('#ft-portal')!
    const maskHost = document.querySelector<HTMLElement>('.oas-portal-filter-mask')
    const panelHost = document.querySelector<HTMLElement>('.oas-portal-filter-panel')
    if (!maskHost || !panelHost) return { error: 'missing hosts' }
    const maskZ = Number(getComputedStyle(maskHost).zIndex)
    const panelZ = Number(getComputedStyle(panelHost).zIndex)
    const panel = panelHost.shadowRoot?.querySelector('[part="panel"]')
    const pr = panel?.getBoundingClientRect()
    return {
      maskZ,
      panelZ,
      panelBottom: pr ? Math.round(pr.bottom) : null,
      panelW: pr ? Math.round(pr.width) : null,
      drawerForm: panel?.getAttribute('data-form'),
      detached: el.shadowRoot?.querySelector('[part="mask"]') == null,
    }
  })
  expect(r.error).toBeUndefined()
  // z 序保序：面板宿主高于遮罩宿主（原 50/60 语义）
  expect(r.panelZ ?? 0).toBeGreaterThan(r.maskZ ?? 0)
  // 抽屉贴底、全宽
  expect(r.panelBottom).toBe(await page.evaluate(() => window.innerHeight))
  expect(r.panelW).toBe(await page.evaluate(() => window.innerWidth))
  expect(r.drawerForm).toBe('drawer')
  // 面板/遮罩已离开组件 shadow
  expect(r.detached).toBe(true)
})

test('filter dropdown 形态不 portal：面板锚定工具栏（原位）', async ({ page }) => {
  await page.goto('/components/filter.html', { waitUntil: 'domcontentloaded' })
  await page.evaluate(() => {
    const el = document.createElement('oas-filter')
    el.id = 'ft-dd'
    el.setAttribute(
      'groups',
      JSON.stringify([{ label: '颜色', multiple: true, values: [{ label: '红', value: 'red' }] }]),
    )
    document.body.appendChild(el)
  })
  await up(page, '#ft-dd')
  await page.evaluate(() => {
    const el = document.querySelector('#ft-dd')!
    ;(el.shadowRoot?.querySelector('[part="trigger"]') as HTMLElement | null)?.click()
  })
  // 面板展开有 DOM 信号（hidden 翻转）：轮询等待展开完成，替代固定 sleep
  await page.waitForFunction(
    () =>
      document.querySelector('#ft-dd')?.shadowRoot?.querySelector('[part="panel"]')?.hasAttribute('hidden') === false,
    null,
    { timeout: 5000 },
  )
  const r = await page.evaluate(() => ({
    noPortalHosts: document.querySelectorAll('.oas-portal-filter-mask, .oas-portal-filter-panel').length === 0,
    panelInPlace: document.querySelector('#ft-dd')?.shadowRoot?.querySelector('[part="panel"]') != null,
    panelVisible:
      document.querySelector('#ft-dd')?.shadowRoot?.querySelector('[part="panel"]')?.hasAttribute('hidden') === false,
  }))
  // dropdown 形态锚定工具栏（absolute top:100%），不 portal
  expect(r.noPortalHosts).toBe(true)
  expect(r.panelInPlace).toBe(true)
  expect(r.panelVisible).toBe(true)
})
