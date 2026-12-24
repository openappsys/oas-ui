// i18n data 域切片迁移的用户可见 zh 文案回归锁（域切片收口批）：
// data 族 28 个组件入口已从聚合片 `@oas-ui/i18n/slices/data` 迁到各自域切片
// `@oas-ui/i18n/slices/data/<domain>`（map/chart/table/resource/scheduler/jsonViewer/
// diffViewer/kanban/image 直迁专属域；小前缀组件迁 core 域；tree 双引 core+table——
// 全选标签复用 table.selectAll）。机制面由 i18n-entry-registration（覆盖判据 +
// 聚合壳回退锁）与 i18n data-domains（域边界/并集）静态测试守卫。
// 本文件只锁「键 → zh 文案解析」通道本身：demo 页经 @oas-ui/ui 全量入口注册全量切片，
// 单入口注册缺失在本锁不可见（全量注册会掩盖），该回归由 i18n-entry-registration
// 静态判据负责；本锁能暴露的是键丢失/改名/文案缺失/翻译管线破坏——这些在全量
// 入口下同样出现 raw key（如 table.selectAll），断言即红。
import { test, expect, type Page } from '@playwright/test'
import { up } from './helpers'

/** 等待某 id 元素完成 upgrade（customElements 已定义且 shadow 就绪） */
async function upgrade(page: Page, sel: string): Promise<void> {
  await up(page, sel)
}

test('tree 勾选全选标签：「全选」（table.selectAll 经 tree 入口 core+table 双域切片解析，不回退 raw key）', async ({
  page,
}) => {
  await page.goto('/components/tree.html', { waitUntil: 'domcontentloaded' })
  // tree-check-all demo：checkable + check-all 且未自定义 check-all-label → 默认标签走 t('table.selectAll')
  await upgrade(page, '#tree-check-all')
  const label = await page.evaluate(() => {
    const el = document.querySelector('#tree-check-all') as HTMLElement & { shadowRoot: ShadowRoot }
    const row = el.shadowRoot?.querySelector<HTMLElement>('.check-all')
    const text = row?.querySelector<HTMLElement>('.check-all-label')?.textContent ?? ''
    return { text, hidden: row?.hidden ?? true }
  })
  expect(label.hidden, 'check-all 行应在 checkable+check-all 下可见').toBe(false)
  expect(label.text, '全选行默认标签应为 zh「全选」（table.selectAll）').toBe('全选')
  expect(label.text, '不得回退 raw key').not.toMatch(/table\.selectAll/)
})

test('map 无数据区域 title：zh「暂无数据」（map.noData 域切片解析）', async ({ page }) => {
  await page.goto('/components/map.html', { waitUntil: 'domcontentloaded' })
  // map-nodata demo：数据为空的区域 title 携带 map.noData 文案
  await page.waitForFunction(
    () => {
      const el = document.getElementById('map-nodata') as (HTMLElement & { shadowRoot: ShadowRoot }) | null
      return !!el?.shadowRoot && el.shadowRoot.querySelectorAll('path.region').length > 0
    },
    null,
    { timeout: 20_000 },
  )
  const title = await page.evaluate(() => {
    const el = document.getElementById('map-nodata') as HTMLElement & { shadowRoot: ShadowRoot }
    return el.shadowRoot?.querySelector('path.region title')?.textContent ?? ''
  })
  expect(title, '无数据区域 title 应含 zh「暂无数据」（map.noData）').toContain('暂无数据')
  expect(title, '不得回退 raw key').not.toMatch(/map\.noData/)
})

test('scheduler 工具栏：今天按钮 zh「今天」（scheduler.today 域切片解析）', async ({ page }) => {
  await page.goto('/components/scheduler.html', { waitUntil: 'domcontentloaded' })
  await upgrade(page, '#scheduler-basic')
  const texts = await page.evaluate(() => {
    const el = document.querySelector('#scheduler-basic') as HTMLElement & { shadowRoot: ShadowRoot }
    return [...(el.shadowRoot?.querySelectorAll('button') ?? [])].map((b) => b.textContent ?? '')
  })
  expect(texts, '工具栏应有「今天」按钮（scheduler.today）').toContain('今天')
  expect(texts.join('|'), '不得回退 raw key').not.toMatch(/scheduler\.today/)
})

test('diff-viewer 并排列头 zh「修改前/修改后」（默认标签，动态注入免受 demo 自定义 label 影响）+ 空态 zh「暂无可对比内容」', async ({
  page,
}) => {
  await page.goto('/components/diff-viewer.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-diff-viewer')
  // dv-split demo 自定义了 old-label/new-label：动态注入无自定义标签的 split 实例锁默认 zh 文案
  await page.evaluate(() => {
    const el = document.createElement('oas-diff-viewer')
    el.id = 'qa-dv-split-default'
    el.setAttribute('mode', 'split')
    el.setAttribute('old-text', 'alpha\nbeta')
    el.setAttribute('new-text', 'alpha\ngamma')
    el.setAttribute('height', '160')
    document.body.appendChild(el)
  })
  const r = await page.evaluate(() => {
    const textOf = (id: string) => {
      const el = document.getElementById(id) as HTMLElement & { shadowRoot: ShadowRoot }
      return el.shadowRoot?.textContent ?? ''
    }
    return { split: textOf('qa-dv-split-default'), empty: textOf('dv-empty') }
  })
  expect(r.split, '并排视图列头应为 zh「修改前」').toContain('修改前')
  expect(r.split, '并排视图列头应为 zh「修改后」').toContain('修改后')
  expect(r.split, '不得回退 raw key').not.toMatch(/diffViewer\./)
  expect(r.empty, '空态应为 zh「暂无可对比内容」（diffViewer.empty）').toContain('暂无可对比内容')
  expect(r.empty, '不得回退 raw key').not.toMatch(/diffViewer\./)
})

test('json-viewer 工具栏：搜索框 placeholder zh「搜索 JSON」+ 展开按钮 zh「全部展开」（jsonViewer 域切片解析）', async ({
  page,
}) => {
  await page.goto('/components/json-viewer.html', { waitUntil: 'domcontentloaded' })
  await upgrade(page, '#jv-basic')
  const r = await page.evaluate(() => {
    const el = document.querySelector('#jv-basic') as HTMLElement & { shadowRoot: ShadowRoot }
    const search = el.shadowRoot?.querySelector<HTMLInputElement>('[part="search"]')
    const expand = el.shadowRoot?.querySelector<HTMLElement>('[part="expand-all"]')
    return { placeholder: search?.placeholder ?? '', expand: expand?.textContent ?? '' }
  })
  expect(r.placeholder, '搜索框 placeholder 应为 zh「搜索 JSON」').toBe('搜索 JSON')
  expect(r.expand, '展开按钮应为 zh「全部展开」').toBe('全部展开')
})

test('kanban 空列默认占位 zh「拖拽卡片到此处」（kanban.emptyColumn 域切片解析，动态注入免受 demo 自定义文案影响）', async ({
  page,
}) => {
  await page.goto('/components/kanban.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-kanban')
  // demo 均带自定义 empty-column-text：动态注入一个无自定义文案的空列实例锁默认 zh 文案
  await page.evaluate(() => {
    const el = document.createElement('oas-kanban')
    el.id = 'qa-kanban-empty-col'
    el.setAttribute('columns', '[{"key":"open","title":"待办"},{"key":"ship","title":"已交付"}]')
    el.setAttribute('cards', '[{"id":"k1","column":"open","title":"卡片A"}]')
    document.body.appendChild(el)
  })
  const text = await page.evaluate(() => {
    const el = document.getElementById('qa-kanban-empty-col') as HTMLElement & { shadowRoot: ShadowRoot }
    return el.shadowRoot?.textContent ?? ''
  })
  expect(text, '空列应显示默认占位 zh「拖拽卡片到此处」（kanban.emptyColumn）').toContain('拖拽卡片到此处')
  expect(text, '不得回退 raw key').not.toMatch(/kanban\.emptyColumn/)
})

test('resource 空数据空态 zh「暂无资源任务」（resource.empty 域切片解析，动态注入空实例）', async ({ page }) => {
  await page.goto('/components/resource.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-resource')
  await page.evaluate(() => {
    const el = document.createElement('oas-resource')
    el.id = 'qa-resource-empty'
    el.setAttribute('tasks', '[]')
    document.body.appendChild(el)
  })
  await expect
    .poll(() =>
      page.evaluate(() => {
        const el = document.getElementById('qa-resource-empty') as HTMLElement & { shadowRoot: ShadowRoot }
        return el.shadowRoot?.textContent ?? ''
      }),
    )
    .toContain('暂无资源任务')
})
