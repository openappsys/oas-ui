// W1 回归：table 排序键盘可达（WCAG 2.1.1 / 4.1.2，A 级）。
// 修复前：排序只挂 thead click 委托（鼠标），th 无 tabindex/aria-sort，键盘用户无法排序也读不到排序方向。
// 修复后：可排序 th 内置原生 button.sort-btn（Enter/Space 原生激活），th aria-sort 三态同步，
// 同步重渲染（thead 整体重建）后焦点归还新按钮。
// 机制层断言（button 存在/冒泡复用委托/焦点归还）由 oas-table-sort-keyboard.test.ts（happy-dom）覆盖；
// 本文件锁真实浏览器引擎行为：真实 keyboard.press('Tab'/'Enter'/'Space') 的默认激活合成、
// Tab 停靠语义（grid-navigation 收编 td 控件但表头按钮仍在 Tab 序内）。

import { expect, test, type Page } from '@playwright/test'
import { up, waitForTableMutationQuiet } from './helpers'

/** 程序化建表（columns 经 property 通道——函数字段无法序列化的既有口径） */
async function buildTable(page: Page, id: string, extraAttrs: Record<string, string> = {}): Promise<void> {
  await page.evaluate(
    ({ id, extraAttrs }) => {
      const el = document.createElement('oas-table')
      el.id = id
      el.setAttribute('row-key', 'name')
      for (const [k, v] of Object.entries(extraAttrs)) el.setAttribute(k, v)
      el.setAttribute(
        'data',
        JSON.stringify([
          { name: '王五', age: 35, city: '深圳' },
          { name: '张三', age: 30, city: '北京' },
          { name: '李四', age: 25, city: '上海' },
        ]),
      )
      ;(el as unknown as { columns: unknown }).columns = [
        { key: 'name', title: '姓名', sortable: true },
        { key: 'age', title: '年龄', sortable: true },
        { key: 'city', title: '城市' },
      ]
      document.body.appendChild(el)
    },
    { id, extraAttrs },
  )
  await waitForTableMutationQuiet(page, id)
}

/** 焦点 / 排序态探针：shadow.activeElement 需穿透 host 取内部元素（焦点在 shadow 内时 document 只见 host） */
async function probe(
  page: Page,
  id: string,
): Promise<{
  activeDesc: string | null
  isSortBtn: boolean
  ariaSort: string | null
  sortKey: string | null
  sortOrder: string | null
}> {
  return page.evaluate((sel) => {
    const host = document.querySelector(sel) as HTMLElement & { shadowRoot: ShadowRoot }
    const active = host.shadowRoot.activeElement as HTMLElement | null
    const th = host.shadowRoot.querySelector<HTMLElement>('th[data-key="name"]')
    return {
      activeDesc: active ? `${active.tagName.toLowerCase()}.${active.className}` : null,
      isSortBtn: active?.classList.contains('sort-btn') === true,
      ariaSort: th?.getAttribute('aria-sort') ?? null,
      sortKey: host.getAttribute('sort-key'),
      sortOrder: host.getAttribute('sort-order'),
    }
  }, `#${id}`)
}

/** 从滚动容器出发：真实 Tab 一步应落在首个可排序表头按钮（Tab 停靠语义） */
async function tabIntoSortButton(page: Page, id: string): Promise<void> {
  await page.evaluate((sel) => {
    const host = document.querySelector(sel) as HTMLElement & { shadowRoot: ShadowRoot }
    host.shadowRoot.querySelector<HTMLElement>('.table-scroll')!.focus()
  }, `#${id}`)
  await page.keyboard.press('Tab')
}

test.describe('table 排序键盘可达（W1）', () => {
  test('真实 Tab 进排序按钮 + Enter/Space 三态排序 + aria-sort 同步 + 焦点保持', async ({ page }) => {
    await page.goto('/components/table.html', { waitUntil: 'load' })
    await up(page, 'oas-table')
    await buildTable(page, 'qa-kb-sort')

    // Tab 停靠：滚动容器 → 首个可排序表头按钮（姓名列）
    await tabIntoSortButton(page, 'qa-kb-sort')
    let r = await probe(page, 'qa-kb-sort')
    expect(r.isSortBtn, 'Tab 一步落在表头排序按钮').toBe(true)

    // Enter 激活：升序 + aria-sort=ascending + 焦点保持在重渲染出的新按钮（同步重建表头不掉焦）
    await page.keyboard.press('Enter')
    r = await probe(page, 'qa-kb-sort')
    expect(r.sortKey, 'Enter 排序写回 sort-key').toBe('name')
    expect(r.sortOrder).toBe('asc')
    expect(r.ariaSort, 'th aria-sort 同步 ascending').toBe('ascending')
    expect(r.isSortBtn, '同步重渲染后焦点归还新按钮').toBe(true)

    // Space 激活（同一天然按钮激活通道）：降序
    await page.keyboard.press(' ')
    r = await probe(page, 'qa-kb-sort')
    expect(r.sortOrder).toBe('desc')
    expect(r.ariaSort).toBe('descending')
    expect(r.isSortBtn).toBe(true)

    // 第三击清空：aria-sort 归 none
    await page.keyboard.press('Enter')
    r = await probe(page, 'qa-kb-sort')
    expect(r.sortKey, '三击清空排序').toBeNull()
    expect(r.ariaSort).toBe('none')
    expect(r.isSortBtn).toBe(true)
  })

  test('grid-navigation 下表头排序按钮仍在 Tab 序内（td 控件收编不影响 thead）', async ({ page }) => {
    await page.goto('/components/table.html', { waitUntil: 'load' })
    await up(page, 'oas-table')
    await buildTable(page, 'qa-kb-sort-grid', { 'grid-navigation': '' })

    // grid 语义已应用：th role=columnheader
    const thRole = await page.evaluate((sel) => {
      const host = document.querySelector(sel) as HTMLElement & { shadowRoot: ShadowRoot }
      return host.shadowRoot.querySelector('th[data-key="name"]')?.getAttribute('role') ?? null
    }, '#qa-kb-sort-grid')
    expect(thRole, 'grid-navigation 下 th 带 columnheader 角色').toBe('columnheader')

    await tabIntoSortButton(page, 'qa-kb-sort-grid')
    let r = await probe(page, 'qa-kb-sort-grid')
    expect(r.isSortBtn, 'grid 模式 Tab 仍可达表头排序按钮').toBe(true)

    // grid keydown 对 button 让位（不劫持 Enter）→ 原生激活走排序
    await page.keyboard.press('Enter')
    r = await probe(page, 'qa-kb-sort-grid')
    expect(r.sortKey).toBe('name')
    expect(r.sortOrder).toBe('asc')
    expect(r.ariaSort).toBe('ascending')
    expect(r.isSortBtn, 'grid 模式排序后焦点同样保持').toBe(true)
  })

  test('鼠标路径回归对照：点击排序按钮/表头仍排序（委托单一实现零漂移）', async ({ page }) => {
    await page.goto('/components/table.html', { waitUntil: 'load' })
    await up(page, 'oas-table')
    await buildTable(page, 'qa-mouse-sort')

    // 点排序按钮（冒泡 → thead 委托）
    await page.locator('#qa-mouse-sort').evaluate((el) => {
      const btn = (el as HTMLElement & { shadowRoot: ShadowRoot }).shadowRoot.querySelector<HTMLElement>(
        'th[data-key="age"] button.sort-btn',
      )!
      btn.click()
    })
    await page.waitForFunction(
      (sel) => document.querySelector(sel)?.getAttribute('sort-key') === 'age',
      '#qa-mouse-sort',
    )
    // 点 th 非按钮区域（委托 th 直点既有路径）
    await page.locator('#qa-mouse-sort').evaluate((el) => {
      const th = (el as HTMLElement & { shadowRoot: ShadowRoot }).shadowRoot.querySelector<HTMLElement>(
        'th[data-key="age"]',
      )!
      th.click()
    })
    await page.waitForFunction(
      (sel) => document.querySelector(sel)?.getAttribute('sort-order') === 'desc',
      '#qa-mouse-sort',
    )
  })
})
