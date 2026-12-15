// portal 语义回归：popconfirm 默认 portal（缺省 on）——气泡搬入 body 级宿主。
// 覆盖：宿主存在性、属性内容渲染、命名 slot（title/description/actions）桥接投影、
// 确认关闭后宿主回收面板还原。
import { test, expect } from '@playwright/test'
import { up } from './helpers'

test('popconfirm 默认 portal：气泡落位宿主、属性内容渲染、确认后回收还原', async ({ page }) => {
  await page.goto('/components/popconfirm.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#pc-basic')
  // 打开（demo 触发按钮点击）
  await page.evaluate(() => {
    const el = document.querySelector('#pc-basic')!
    const trig = el.querySelector('oas-button, button') ?? el
    ;(trig as HTMLElement).click()
  })
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-popconfirm').length > 0, null, {
    timeout: 5000,
  })
  const r = await page.evaluate(() => {
    const el = document.querySelector('#pc-basic')!
    const ph = [...document.querySelectorAll('.oas-portal-popconfirm')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner === el,
    )
    if (!ph) return { error: 'no portal host' }
    const bubble = ph.shadowRoot?.querySelector('[part="popover"]')
    const bb = bubble?.getBoundingClientRect()
    return {
      bubbleW: bb ? Math.round(bb.width) : null,
      bubbleH: bb ? Math.round(bb.height) : null,
      text: bubble?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
      detached: el.shadowRoot?.querySelector('[part="popover"]') == null,
    }
  })
  expect(r.error).toBeUndefined()
  expect(r.bubbleW).toBeGreaterThan(100)
  expect(r.bubbleH).toBeGreaterThan(50)
  // 属性内容（title/description 文案）在 portal 气泡内渲染（黑洞回归）
  expect(r.text, 'title 文案渲染进 portal 气泡').toContain('确定删除这条数据吗？')
  expect(r.text, 'description 文案渲染进 portal 气泡').toContain('删除后将无法恢复。')
  expect(r.detached).toBe(true)

  // 确认按钮点击 → 关闭 + 宿主回收 + 面板还原
  await page.evaluate(() => {
    const el = document.querySelector('#pc-basic')!
    const ph = [...document.querySelectorAll('.oas-portal-popconfirm')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner === el,
    )
    ;(ph?.shadowRoot?.querySelector('[part="ok"]') as HTMLElement | null)?.click()
  })
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-popconfirm').length === 0, null, {
    timeout: 5000,
  })
  const restored = await page.evaluate(() => {
    const el = document.querySelector('#pc-basic')!
    return el.shadowRoot?.querySelector('[part="popover"]') != null
  })
  expect(restored).toBe(true)
})

test('popconfirm 默认 portal：命名 slot 子节点桥接进宿主并渲染（icon/title/description/actions）', async ({ page }) => {
  await page.goto('/components/popconfirm.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#pc-basic')
  // 注入一个带命名 slot 子节点的实例并打开
  await page.evaluate(() => {
    const pc = document.createElement('oas-popconfirm')
    pc.id = 'pc-portal-slots'
    pc.setAttribute('open', '')
    const mk = (slot: string, text: string) => {
      const s = document.createElement('span')
      s.slot = slot
      s.textContent = text
      return s
    }
    pc.append(mk('title', '插槽标题'), mk('description', '插槽描述内容'), mk('actions', '插槽操作'))
    document.body.appendChild(pc)
  })
  await up(page, '#pc-portal-slots')
  await page.waitForFunction(
    () => {
      const el = document.querySelector('#pc-portal-slots')
      return [...document.querySelectorAll('.oas-portal-popconfirm')].some(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner === el,
      )
    },
    null,
    { timeout: 5000 },
  )
  const r = await page.evaluate(() => {
    const el = document.querySelector('#pc-portal-slots')!
    const ph = [...document.querySelectorAll('.oas-portal-popconfirm')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner === el,
    )
    if (!ph) return { error: 'no portal host' }
    return {
      bridgedCount: ph.querySelectorAll(':scope > [slot]').length,
      titleIn: ph.textContent?.includes('插槽标题') ?? false,
      descIn: ph.textContent?.includes('插槽描述内容') ?? false,
      actionsIn: ph.textContent?.includes('插槽操作') ?? false,
    }
  })
  expect(r.error).toBeUndefined()
  // 三个命名 slot 子节点全部桥接进宿主 light DOM（黑洞回归：不桥接则气泡内容不可见）
  expect(r.bridgedCount).toBe(3)
  expect(r.titleIn).toBe(true)
  expect(r.descIn).toBe(true)
  expect(r.actionsIn).toBe(true)
})
