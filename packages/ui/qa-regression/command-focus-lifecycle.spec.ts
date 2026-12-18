// 复核回归：command 焦点生命周期——开态热拆 append-to 与 inline 断连重连（KeepAlive / StrictMode）
// 补焦搜索框，且非破坏保留搜索词 / 多选 / 子页状态、不重发 open-change。

import { test, expect } from '@playwright/test'
import { up } from './helpers'

const PAGE = '/components/command.html'
const PAGE_ITEMS = JSON.stringify([
  {
    label: '更改主题',
    value: 'theme',
    page: [
      { label: '浅色', value: 'light' },
      { label: '深色', value: 'dark' },
      { label: '跟随系统', value: 'system' },
    ],
  },
  { label: '打开设置', value: 'settings' },
])

async function visibleOptionLabels(page: import('@playwright/test').Page, scope: 'portal' | string) {
  const root = scope === 'portal' ? '[data-oas-command-portal]' : scope
  return page.locator(`${root} .option .option-label`).allTextContents()
}

test('command 开态热拆 append-to="body"：焦点回搜索框，搜索词与子页状态保留', async ({ page }) => {
  await page.goto(PAGE, { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-command')
  await page.evaluate((items) => {
    document.querySelector('#cmd-hot-detach')?.remove()
    const el = document.createElement('oas-command')
    el.id = 'cmd-hot-detach'
    el.setAttribute('hotkey', 'false')
    el.setAttribute('append-to', 'body')
    el.setAttribute('items', items)
    document.body.appendChild(el)
    el.setAttribute('open', '')
  }, PAGE_ITEMS)

  const portalInput = page.locator('[data-oas-command-portal] input.search')
  await expect(portalInput).toBeFocused()
  // 真实键盘进入「更改主题」子页并过滤出「浅色」
  await portalInput.press('Enter')
  await portalInput.fill('浅')
  await expect.poll(() => visibleOptionLabels(page, 'portal')).toEqual(['浅色'])

  // 移除 append-to 先迁入默认 body 宿主（仍 portal 且焦点不丢），再切 portal="off" 热拆回组件 shadow
  await page.evaluate(() => document.querySelector('#cmd-hot-detach')!.removeAttribute('append-to'))
  await expect(page.locator('[data-oas-command-portal]')).toHaveCount(1)
  await expect(page.locator('[data-oas-command-portal] input.search'), '迁往默认宿主后焦点保持在搜索框').toBeFocused()
  await expect.poll(() => visibleOptionLabels(page, 'portal')).toEqual(['浅色'])
  await page.evaluate(() => document.querySelector('#cmd-hot-detach')!.setAttribute('portal', 'off'))
  await expect(page.locator('[data-oas-command-portal]')).toHaveCount(0)

  const inlineInput = page.locator('#cmd-hot-detach input.search')
  await expect(inlineInput, '热拆 append-to 后焦点应回到搜索框').toBeFocused()
  await expect(inlineInput, '热拆不得清空搜索词').toHaveValue('浅')
  expect(await visibleOptionLabels(page, '#cmd-hot-detach'), '热拆不得重置子页').toEqual(['浅色'])
  await expect(page.locator('#cmd-hot-detach .crumbs')).toContainText('更改主题')

  await page.evaluate(() => document.querySelector('#cmd-hot-detach')?.remove())
})

test('command inline 开态断连重连：焦点回搜索框，搜索词/多选/子页保留且 open-change 不重发', async ({ page }) => {
  await page.goto(PAGE, { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-command')
  await page.evaluate((items) => {
    document.querySelector('#cmd-reconnect-page')?.remove()
    const el = document.createElement('oas-command')
    el.id = 'cmd-reconnect-page'
    el.setAttribute('hotkey', 'false')
    el.setAttribute('portal', 'off')
    el.setAttribute('items', items)
    document.body.appendChild(el)
    const w = window as unknown as { __cmdReconnectOpenEvents: boolean[] }
    w.__cmdReconnectOpenEvents = []
    el.addEventListener('oas-open-change', (e) => {
      w.__cmdReconnectOpenEvents.push((e as CustomEvent<{ open: boolean }>).detail.open)
    })
    el.setAttribute('open', '')
  }, PAGE_ITEMS)

  const inlineInput = page.locator('#cmd-reconnect-page input.search')
  await expect(inlineInput).toBeFocused()
  await inlineInput.press('Enter')
  await inlineInput.fill('浅')
  await expect.poll(() => visibleOptionLabels(page, '#cmd-reconnect-page')).toEqual(['浅色'])

  // 同步摘挂（KeepAlive / StrictMode 同拍断连重连）
  await page.evaluate(() => {
    const el = document.querySelector('#cmd-reconnect-page')!
    el.remove()
    document.body.appendChild(el)
  })

  await expect(inlineInput, '断连重连后焦点应补回搜索框').toBeFocused()
  await expect(inlineInput, '断连重连不得清空搜索词').toHaveValue('浅')
  expect(await visibleOptionLabels(page, '#cmd-reconnect-page'), '断连重连不得重置子页').toEqual(['浅色'])
  await expect(page.locator('#cmd-reconnect-page .crumbs')).toContainText('更改主题')
  expect(
    await page.evaluate(() => (window as unknown as { __cmdReconnectOpenEvents: boolean[] }).__cmdReconnectOpenEvents),
    '重连不重跑 onOpen，不重发 open-change',
  ).toEqual([true])

  // 多选模式：勾选首项 + 输入过滤词后摘挂，勾选与搜索词均保留
  await page.evaluate(() => {
    document.querySelector('#cmd-reconnect-page')?.remove()
    const el = document.createElement('oas-command')
    el.id = 'cmd-reconnect-multi'
    el.setAttribute('hotkey', 'false')
    el.setAttribute('portal', 'off')
    el.setAttribute('multiple', '')
    el.setAttribute(
      'items',
      JSON.stringify([
        { label: '新建文件', value: 'new-file' },
        { label: '打开文件', value: 'open-file' },
        { label: '保存文件', value: 'save' },
      ]),
    )
    document.body.appendChild(el)
    const w = window as unknown as { __cmdMultiOpenEvents: boolean[] }
    w.__cmdMultiOpenEvents = []
    el.addEventListener('oas-open-change', (e) => {
      w.__cmdMultiOpenEvents.push((e as CustomEvent<{ open: boolean }>).detail.open)
    })
    el.setAttribute('open', '')
  })
  const multiInput = page.locator('#cmd-reconnect-multi input.search')
  await expect(multiInput).toBeFocused()
  await multiInput.press('Enter')
  await multiInput.fill('文件')
  await expect(page.locator('#cmd-reconnect-multi [part="confirm"]')).toContainText('1')
  await page.evaluate(() => {
    const el = document.querySelector('#cmd-reconnect-multi')!
    el.remove()
    document.body.appendChild(el)
  })
  await expect(multiInput, '多选模式重连后焦点应补回搜索框').toBeFocused()
  await expect(multiInput).toHaveValue('文件')
  await expect(page.locator('#cmd-reconnect-multi [part="confirm"]'), '重连不得清空多选勾选').toContainText('1')
  expect(
    await page.evaluate(() => (window as unknown as { __cmdMultiOpenEvents: boolean[] }).__cmdMultiOpenEvents),
  ).toEqual([true])

  await page.evaluate(() => document.querySelector('#cmd-reconnect-multi')?.remove())
})

test('command 热拆 append-to 与断连重连全流程 console 零告警', async ({ page }) => {
  const errors: string[] = []
  page.on('console', (msg) => {
    if (msg.type() !== 'error' && msg.type() !== 'warning') return
    // 白名单：production preview 下 GA4 cookie 过期属性覆盖告警属 benign（与 console-sweep 同口径）
    if (/_ga_RXS142HBXF|Google Analytics|gtag/.test(msg.text())) return
    errors.push(`${msg.type()}: ${msg.text()}`)
  })
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`))

  await page.goto(PAGE, { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-command')
  await page.evaluate((items) => {
    const el = document.createElement('oas-command')
    el.id = 'cmd-console-check'
    el.setAttribute('hotkey', 'false')
    el.setAttribute('append-to', 'body')
    el.setAttribute('items', items)
    document.body.appendChild(el)
    el.setAttribute('open', '')
  }, PAGE_ITEMS)
  const portalInput = page.locator('[data-oas-command-portal] input.search')
  await expect(portalInput).toBeFocused()
  await portalInput.press('Enter')
  await portalInput.fill('浅')
  await page.evaluate(() => {
    const el = document.querySelector('#cmd-console-check')!
    el.removeAttribute('append-to')
    el.setAttribute('portal', 'off')
  })
  const inlineInput = page.locator('#cmd-console-check input.search')
  await expect(inlineInput).toBeFocused()
  await page.evaluate(() => {
    const el = document.querySelector('#cmd-console-check')!
    el.remove()
    document.body.appendChild(el)
  })
  await expect(inlineInput).toBeFocused()
  await page.evaluate(() => document.querySelector('#cmd-console-check')?.remove())
  await page.evaluate(() => document.fonts.ready)
  expect(errors, `console 应零告警，实际：${errors.join(' | ')}`).toEqual([])
})
