// portal 语义回归：upload 预览/裁剪浮层默认 portal（缺省 on）——各自搬入 body 级宿主。
// 覆盖：预览浮层落位与全视口几何、关闭回收还原；裁剪对话框同口径。
// 注意：demo 组件动态 import 注册——创建实例前必须等 customElements 定义就绪。
import { test, expect } from '@playwright/test'
import { up } from './helpers'

// 1×1 红色 PNG
const RED_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

test('upload 预览浮层默认 portal：落位宿主、全视口、关闭回收还原', async ({ page }) => {
  await page.goto('/components/upload.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => customElements.get('oas-upload') != null, null, { timeout: 15000 })
  // 回显记录经 storage-key 恢复通道注入（value 属性通道不存在）
  await page.evaluate((png) => {
    localStorage.setItem(
      'up-portal-key',
      JSON.stringify({
        v: 1,
        files: [{ name: '红图.png', size: 100, type: 'image/png', status: 'done', url: png }],
      }),
    )
    const el = document.createElement('oas-upload')
    el.id = 'up-portal'
    el.setAttribute('list-type', 'list')
    el.setAttribute('storage-key', 'up-portal-key')
    document.body.appendChild(el)
  }, RED_PNG)
  await up(page, '#up-portal')

  // 打开预览（list 行文件名按钮）
  await page.evaluate(() => {
    const el = document.querySelector('#up-portal')!
    ;(el.shadowRoot?.querySelector('.name-btn') as HTMLElement | null)?.click()
  })
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-upload-preview').length > 0, null, {
    timeout: 5000,
  })
  const r = await page.evaluate(() => {
    const el = document.querySelector('#up-portal')!
    const ph = [...document.querySelectorAll('.oas-portal-upload-preview')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner === el,
    )
    if (!ph) return { error: 'no preview portal host' }
    const mask = ph.shadowRoot?.querySelector('[part="preview"]')
    const mr = mask?.getBoundingClientRect()
    return {
      maskW: mr ? Math.round(mr.width) : null,
      maskH: mr ? Math.round(mr.height) : null,
      detached: el.shadowRoot?.querySelector('[part="preview"]') == null,
    }
  })
  expect(r.error).toBeUndefined()
  expect(r.maskW).toBe(await page.evaluate(() => window.innerWidth))
  expect(r.maskH).toBe(await page.evaluate(() => window.innerHeight))
  expect(r.detached).toBe(true)

  // Esc 关闭 → 宿主回收 → 面板还原
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-upload-preview').length === 0, null, {
    timeout: 5000,
  })
  const restored = await page.evaluate(
    () => document.querySelector('#up-portal')?.shadowRoot?.querySelector('[part="preview"]') != null,
  )
  expect(restored).toBe(true)
})

test('upload 裁剪对话框默认 portal：落位宿主、关闭回收还原', async ({ page }) => {
  await page.goto('/components/upload.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => customElements.get('oas-upload') != null, null, { timeout: 15000 })
  await page.evaluate((png) => {
    const el = document.createElement('oas-upload')
    el.id = 'up-crop'
    el.setAttribute('list-type', 'picture-card')
    el.setAttribute('crop', '')
    el.setAttribute('accept', 'image/png')
    document.body.appendChild(el)
    // DataTransfer 模拟选文件走 crop 通道
    const dt = new DataTransfer()
    const bin = atob(png.split(',')[1]!)
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    dt.items.add(new File([bytes], 'a.png', { type: 'image/png' }))
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('input.file-input')!
    input.files = dt.files
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }, RED_PNG)
  await up(page, '#up-crop')
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-upload-crop').length > 0, null, {
    timeout: 8000,
  })
  const r = await page.evaluate(() => {
    const el = document.querySelector('#up-crop')!
    const ph = [...document.querySelectorAll('.oas-portal-upload-crop')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner === el,
    )
    if (!ph) return { error: 'no crop portal host' }
    const mask = ph.shadowRoot?.querySelector('[part="crop"]')
    const mr = mask?.getBoundingClientRect()
    return {
      maskW: mr ? Math.round(mr.width) : null,
      maskH: mr ? Math.round(mr.height) : null,
      detached: el.shadowRoot?.querySelector('[part="crop"]') == null,
    }
  })
  expect(r.error).toBeUndefined()
  expect(r.maskW).toBe(await page.evaluate(() => window.innerWidth))
  expect(r.maskH).toBe(await page.evaluate(() => window.innerHeight))
  expect(r.detached).toBe(true)

  // Esc 关闭 → 宿主回收 → 面板还原
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-upload-crop').length === 0, null, {
    timeout: 5000,
  })
  const restored = await page.evaluate(
    () => document.querySelector('#up-crop')?.shadowRoot?.querySelector('[part="crop"]') != null,
  )
  expect(restored).toBe(true)
})
