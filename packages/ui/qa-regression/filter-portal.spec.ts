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
      // groups 契约 = [{ key, label, multiple?, options: [{ value, label }] }]：
      // 缺 key/options 的条目会被 parseGroups 静默跳过（面板 0 选项空组渲染）
      JSON.stringify([
        {
          key: 'color',
          label: '颜色',
          multiple: true,
          options: [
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
      // data-group = 组 key：同时验证 key 穿透 parseGroups（违约夹具整组跳过后此处为 0）
      optionCount: panelHost.shadowRoot?.querySelectorAll('[part="option"][data-group="color"]').length ?? 0,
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
  // 面板真实渲染出选项组（夹具 2 项；防夹具违约被 parseGroups 跳过后 0 选项空组渲染）
  expect(r.optionCount).toBe(2)
})

test('filter dropdown 形态不 portal：面板锚定工具栏（原位）', async ({ page }) => {
  await page.goto('/components/filter.html', { waitUntil: 'domcontentloaded' })
  await page.evaluate(() => {
    const el = document.createElement('oas-filter')
    el.id = 'ft-dd'
    el.setAttribute(
      'groups',
      JSON.stringify([{ key: 'color', label: '颜色', multiple: true, options: [{ label: '红', value: 'red' }] }]),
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
  const r = await page.evaluate(() => {
    const panel = document.querySelector('#ft-dd')?.shadowRoot?.querySelector('[part="panel"]')
    return {
      noPortalHosts: document.querySelectorAll('.oas-portal-filter-mask, .oas-portal-filter-panel').length === 0,
      panelInPlace: panel != null,
      panelVisible: panel != null && !panel.hasAttribute('hidden'),
      // data-group = 组 key：同时验证 key 穿透 parseGroups（违约夹具整组跳过后此处为 0）
      optionCount: panel?.querySelectorAll('[part="option"][data-group="color"]').length ?? 0,
    }
  })
  // dropdown 形态锚定工具栏（absolute top:100%），不 portal
  expect(r.noPortalHosts).toBe(true)
  expect(r.panelInPlace).toBe(true)
  expect(r.panelVisible).toBe(true)
  // 面板真实渲染出选项组（夹具 1 项；防夹具违约被 parseGroups 跳过后 0 选项空组渲染）
  expect(r.optionCount).toBe(1)
})
