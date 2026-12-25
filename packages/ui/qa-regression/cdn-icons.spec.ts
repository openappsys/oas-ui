// CDN bundle（全量 + 族包）内置图标集注册回归锁：
// 全量 `import '@oas-ui/ui'` 与各 CDN 族包都应注册内置图标集（开箱即用）。
// 曾发生：@oas-ui/icons/register 的副作用导入被 treeshake 摇掉 → CDN 内置图名静默空白。
import { test, expect } from '@playwright/test'
import { join } from 'node:path'

const CHECK_PATH = 'M3.5 8.5' // check 图标特征子串（内置集特征）

async function assertBuiltInRenders(page: import('@playwright/test').Page, bundle: string) {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.setContent(`<!doctype html><html><body style="margin:0">
    <oas-icon id="i" name="check"></oas-icon>
    <oas-button id="b" icon="check">按钮</oas-button>
  </body></html>`)
  await page.addScriptTag({ path: join(process.cwd(), bundle), type: 'module' })
  // upgrade + SVG 注入完成的真实信号：icon/btn shadow 内 svg 已包含目标 path（即断言条件本身）
  await expect
    .poll(
      () =>
        page.evaluate((n) => {
          const icon = document.querySelector('#i') as HTMLElement & { shadowRoot: ShadowRoot }
          const btn = document.querySelector('#b') as HTMLElement & { shadowRoot: ShadowRoot }
          const iconSvg = icon.shadowRoot?.querySelector('svg')?.innerHTML ?? ''
          const btnSvg = btn.shadowRoot?.querySelector('svg')?.innerHTML ?? ''
          return iconSvg.includes(n) && btnSvg.includes(n)
        }, CHECK_PATH),
      { timeout: 5000 },
    )
    .toBe(true)
  const r = await page.evaluate((needle) => {
    const icon = document.querySelector('#i') as HTMLElement & { shadowRoot: ShadowRoot }
    const btn = document.querySelector('#b') as HTMLElement & { shadowRoot: ShadowRoot }
    const iconSvg = icon.shadowRoot?.querySelector('svg')?.innerHTML ?? ''
    const btnSvg = btn.shadowRoot?.querySelector('svg')?.innerHTML ?? ''
    return { iconHas: iconSvg.includes(needle), btnHas: btnSvg.includes(needle) }
  }, CHECK_PATH)
  expect(errors, `${bundle} 不应有页面错误`).toEqual([])
  expect(r.iconHas, `${bundle}：<oas-icon name="check"> 应渲染内置图标`).toBe(true)
  expect(r.btnHas, `${bundle}：<oas-button icon="check"> 应渲染内置图标`).toBe(true)
}

test('CDN 全量包（cdn.js）注册内置图标集', async ({ page }) => {
  await assertBuiltInRenders(page, 'packages/ui/dist/cdn.js')
})

test('CDN 族包（cdn/basic.js）注册内置图标集', async ({ page }) => {
  await assertBuiltInRenders(page, 'packages/ui/dist/cdn/basic.js')
})

test('CDN 固定全量包（cdn.all.js）可加载且注册全量（11 族跨族抽样）', async ({ page }) => {
  // CDN 双形态：cdn.all.js 固定为全量 11 族单文件（v2.7.3 起与 cdn.js 同全量语义；v2.8.0 起 cdn.js 切通用集后仍全量）。
  // 轻量回归锁（不重复全量逐一探针）：零错误加载 + OASUI.setLocale 在 + 11 族各 1 代表标签注册 + 真渲染。
  const sampleTags = [
    'oas-button', // basic
    'oas-grid', // layout
    'oas-input', // form
    'oas-alert', // feedback
    'oas-share-sheet', // overlay
    'oas-tabs', // navigation
    'oas-table', // data
    'oas-bubble', // conversation
    'oas-price', // commerce
    'oas-titlebar', // workbench
    'oas-config-provider', // framework
  ]
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.setContent(`<!doctype html><html><body style="margin:0">
    <oas-button id="btn" type="primary">全量</oas-button>
  </body></html>`)
  await page.addScriptTag({ path: join(process.cwd(), 'packages/ui/dist/cdn.all.js') })

  const r = await page.evaluate((tags) => {
    const w = window as unknown as { OASUI?: { setLocale?: unknown } }
    return {
      missing: tags.filter((tag) => typeof customElements.get(tag) !== 'function'),
      setLocaleType: typeof w.OASUI?.setLocale,
    }
  }, sampleTags)

  await expect
    .poll(() =>
      page.evaluate(() => {
        const btn = document.querySelector('#btn') as HTMLElement & { shadowRoot: ShadowRoot | null }
        // oas-button 文案在 light DOM 经 <slot> 分发（shadowRoot.textContent 不含 slot 文本），
        // 渲染完成判据 = shadow 内原生 <button> 已挂载 + 宿主可分发文本就位。
        return (btn.shadowRoot?.querySelector('button') ?? null) !== null && (btn.textContent ?? '').includes('全量')
      }),
    )
    .toBe(true)

  expect(errors, `cdn.all.js 不应有页面错误：${errors.join('; ')}`).toEqual([])
  expect(r.missing, `cdn.all.js 11 族抽样标签均应注册（缺失：${r.missing.join(', ')}）`).toEqual([])
  expect(r.setLocaleType).toBe('function')
})
