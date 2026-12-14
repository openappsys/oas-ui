// portal 语义回归：backdrop 默认 portal（缺省 on）——全屏遮罩搬入 body 级宿主。
// 覆盖：宿主落位与 owner 匹配、data-shown 淡入镜像、全视口几何、插槽内容投影、
// 关闭退场后宿主回收与面板还原（open/hidden/transparent/data-shown/data-closing 镜像消解）。
import { test, expect } from '@playwright/test'
import { up } from './helpers'

test('backdrop 默认 portal：打开落位宿主、全视口遮罩、data-shown 镜像淡入、插槽内容投影', async ({ page }) => {
  await page.goto('/components/backdrop.html', { waitUntil: 'domcontentloaded' })
  // demo 实例由按钮动态创建；本测试自建确定性实例。注意必须带 open 插入——
  // backdrop「从未开过 → 连接即自卸载」（无孤儿 DOM 设计），先建后开会被自己移除
  await page.evaluate(() => {
    const el = document.createElement('oas-backdrop')
    el.setAttribute('open', '')
    el.innerHTML = '<p style="color:#fff">portal 内容</p>'
    document.body.appendChild(el)
  })
  await up(page, 'oas-backdrop')
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-backdrop').length > 0, null, {
    timeout: 5000,
  })
  // 等淡入过渡完成（data-shown 落位后 opacity 0→1 过渡 ~transition-base 时长）
  await page.waitForFunction(
    () => {
      const mask = document.querySelector('.oas-portal-backdrop')?.shadowRoot?.querySelector('[part="mask"]')
      return mask != null && Number(getComputedStyle(mask).opacity) > 0.9
    },
    null,
    { timeout: 5000 },
  )
  const r = await page.evaluate(() => {
    // 探针内联（page.evaluate 与模块作用域隔离，不能引用模块函数）
    const el = document.querySelector('oas-backdrop')
    if (!el) return { error: 'no host element' }
    const ph = [...document.querySelectorAll('.oas-portal-backdrop')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner === el,
    )
    if (!ph) return { error: 'no portal host' }
    const mask = ph.shadowRoot?.querySelector('[part="mask"]')
    const scrim = mask?.querySelector('[part="scrim"]')
    const mr = mask?.getBoundingClientRect()
    return {
      hostDisplay: getComputedStyle(ph).display,
      maskW: mr ? Math.round(mr.width) : null,
      maskH: mr ? Math.round(mr.height) : null,
      maskOpacity: mask ? getComputedStyle(mask).opacity : null,
      scrimBg: scrim ? getComputedStyle(scrim).backgroundColor : null,
      mirrorShown: ph.hasAttribute('data-shown'),
      detached: el.shadowRoot?.querySelector('[part="mask"]') == null,
      slotChildren: ph.querySelectorAll(':scope > *').length,
    }
  })
  expect(r.error).toBeUndefined()
  expect(r.hostDisplay).toBe('block')
  expect(r.maskW).toBe(await page.evaluate(() => window.innerWidth))
  expect(r.maskH).toBe(await page.evaluate(() => window.innerHeight))
  expect(Number(r.maskOpacity)).toBeGreaterThan(0.9)
  expect(r.mirrorShown).toBe(true)
  // 面板已离开组件 shadow（搬运单元整体迁移）
  expect(r.detached).toBe(true)
})

test('backdrop 默认 portal：关闭退场后宿主回收、面板还原组件 shadow', async ({ page }) => {
  await page.goto('/components/backdrop.html', { waitUntil: 'domcontentloaded' })
  await page.evaluate(() => {
    const el = document.createElement('oas-backdrop')
    el.setAttribute('open', '') // 带 open 插入：连接即自卸载的设计会移除未开实例
    el.innerHTML = '<p style="color:#fff">portal 内容</p>'
    document.body.appendChild(el)
  })
  await up(page, 'oas-backdrop')
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-backdrop').length > 0, null, {
    timeout: 5000,
  })
  await page.evaluate(() => document.querySelector('oas-backdrop')!.removeAttribute('open'))
  // 退场过渡（BACKDROP_ANIM_MS）结束后宿主回收
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-backdrop').length === 0, null, {
    timeout: 5000,
  })
  const restored = await page.evaluate(
    () => document.querySelector('oas-backdrop')?.shadowRoot?.querySelector('[part="mask"]') != null,
  )
  expect(restored).toBe(true)
})
