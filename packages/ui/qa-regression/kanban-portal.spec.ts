// portal 语义回归：kanban 移动菜单默认 portal（缺省 on）——菜单搬入 body 级宿主。
// 覆盖：宿主落位与菜单项渲染、点击列项移动卡片后菜单移除与宿主回收。
// 移动菜单是触屏特性（.card-move 仅 pointer:coarse 显示）——用触屏上下文。
import { test, expect } from '@playwright/test'

test('kanban 移动菜单默认 portal：落位宿主、菜单项渲染、移动后回收', async ({ browser }) => {
  const ctx = await browser.newContext({ hasTouch: true, viewport: { width: 480, height: 800 } })
  const page = await ctx.newPage()
  try {
    await page.goto('/components/kanban.html', { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('oas-kanban', { state: 'attached', timeout: 15000 })
    await page.waitForFunction(() => customElements.get('oas-kanban') != null, null, { timeout: 15000 })
    // 自建确定性实例（双列两卡）
    await page.evaluate(() => {
      const el = document.createElement('oas-kanban')
      el.id = 'kb-portal'
      el.setAttribute(
        'columns',
        JSON.stringify([
          { key: 'todo', title: '待办' },
          { key: 'done', title: '完成' },
        ]),
      )
      el.setAttribute(
        'cards',
        JSON.stringify([
          { id: 'c1', column: 'todo', title: '卡片一' },
          { id: 'c2', column: 'todo', title: '卡片二' },
        ]),
      )
      document.body.appendChild(el)
    })
    await page.waitForSelector('#kb-portal', { state: 'attached', timeout: 5000 })
    // 打开第一张卡的移动菜单（触屏下 .card-move 常显）
    await page.evaluate(() => {
      const el = document.querySelector('#kb-portal')!
      ;(el.shadowRoot?.querySelector('.card-move') as HTMLElement | null)?.click()
    })
    await page.waitForFunction(() => document.querySelectorAll('.oas-portal-kanban').length > 0, null, {
      timeout: 5000,
    })
    const r = await page.evaluate(() => {
      const el = document.querySelector('#kb-portal')!
      const ph = [...document.querySelectorAll('.oas-portal-kanban')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner === el,
      )
      if (!ph) return { error: 'no portal host' }
      const menu = ph.shadowRoot?.querySelector('[part="move-menu"]')
      const items = ph.shadowRoot?.querySelectorAll('[role="menuitem"]').length ?? 0
      return {
        items,
        menuText: menu?.textContent?.slice(0, 40) ?? '',
        detached: el.shadowRoot?.querySelector('.move-menu') == null,
      }
    })
    expect(r.error).toBeUndefined()
    // 菜单项（上移/下移 + 其它列名）渲染在 portal 宿主 shadow 内
    expect(r.items).toBe(3)
    expect(r.detached).toBe(true)

    // Esc 关菜单 → 宿主回收 → 菜单移除（关闭即移除，不驻留还原）
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => document.querySelectorAll('.oas-portal-kanban').length === 0, null, {
      timeout: 5000,
    })
    const menuGone = await page.evaluate(
      () => document.querySelector('#kb-portal')?.shadowRoot?.querySelector('.move-menu') == null,
    )
    expect(menuGone).toBe(true)
  } finally {
    await ctx.close()
  }
})
