// 轻量 fixture 通道基础设施自测：证明 fixture 页与文档站语义等价——组件注册、shadow 渲染、
// 主题 token（亮/暗）、RTL、浮层 portal 到 body、跨 shadow 焦点、console 零告警全部真实生效。
// 纯组件交互 spec 迁入 fixture 的前提由本文件看守；文档站/demo 验证类 spec 不在此列。
import { test, expect } from '@playwright/test'
import { gotoFixture, up } from './helpers'

const PROBE = `<span id="probe" style="color: var(--oas-color-text-primary); background: var(--oas-color-bg)">探针</span>`

test('fixture 页：组件已注册、shadow 渲染、主题 token 解析且 console 零告警', async ({ page }) => {
  const errors = await gotoFixture(page, {
    waitFor: ['oas-button'],
    body: `<oas-button id="btn">确认</oas-button>${PROBE}`,
  })
  await up(page, 'oas-button')
  const light = await page.evaluate(() => {
    const btn = document.querySelector('oas-button')!
    const inner = btn.shadowRoot!.querySelector<HTMLElement>('[part="button"]')!
    const probe = document.querySelector<HTMLElement>('#probe')!
    return {
      registered: customElements.get('oas-button') != null,
      shadowRendered: btn.shadowRoot!.childElementCount > 0,
      tokenBg: getComputedStyle(document.documentElement).getPropertyValue('--oas-color-bg').trim(),
      probeColor: getComputedStyle(probe).color,
      probeBg: getComputedStyle(probe).backgroundColor,
      innerColor: getComputedStyle(inner).color,
    }
  })
  expect(light.registered, '组件已注册').toBe(true)
  expect(light.shadowRendered, 'shadow 已渲染').toBe(true)
  expect(light.tokenBg, '主题 token 已注入').not.toBe('')
  expect(light.probeColor, 'var() 解析为真实计算色').toMatch(/^rgb/)
  expect(light.probeBg, 'token 背景色解析').toMatch(/^rgb/)
  expect(light.innerColor, 'shadow 内组件消费 token 得到真实颜色').toMatch(/^rgb/)
  expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
})

test('fixture 页：暗色主题与 RTL 方向真实生效', async ({ page }) => {
  const errors = await gotoFixture(page, {
    theme: 'dark',
    dir: 'rtl',
    waitFor: ['oas-button'],
    body: `<oas-button id="btn">确认</oas-button>${PROBE}`,
  })
  await up(page, 'oas-button')
  const dark = await page.evaluate(() => ({
    attr: document.documentElement.getAttribute('data-theme'),
    direction: getComputedStyle(document.documentElement).direction,
    probeBg: getComputedStyle(document.querySelector<HTMLElement>('#probe')!).backgroundColor,
    rootBgToken: getComputedStyle(document.documentElement).getPropertyValue('--oas-color-bg').trim(),
  }))
  expect(dark.attr, 'data-theme="dark" 已挂到文档根').toBe('dark')
  expect(dark.direction, 'html dir="rtl" 使方向计算值生效').toBe('rtl')
  expect(dark.probeBg, '暗色 token 解析为真实计算色').toMatch(/^rgb/)

  // 再走一次亮色实例：暗色 token 值必须与亮色不同（真实命中暗色变体，不是写死亮色值）
  await gotoFixture(page, { waitFor: ['oas-button'], body: `<oas-button id="btn">确认</oas-button>${PROBE}` })
  await up(page, 'oas-button')
  const lightBgToken = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--oas-color-bg').trim(),
  )
  expect(dark.rootBgToken, '暗/亮背景 token 值不同').not.toBe(lightBgToken)
  expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
})

test('fixture 页：浮层 portal 到 body + 跨 shadow 焦点下钻真实生效', async ({ page }) => {
  const errors = await gotoFixture(page, {
    waitFor: ['oas-modal'],
    body: `<oas-modal id="m" visible title="fixture"><oas-button id="inner-btn">确认</oas-button></oas-modal>`,
  })
  await page.waitForFunction(
    () => {
      const modal = document.querySelector('#m')
      return [...document.querySelectorAll('.oas-portal-modal')].some(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === modal,
      )
    },
    null,
    { timeout: 8000 },
  )
  // portal 宿主真实挂在 body（文档级），而非组件内部
  expect(
    await page.evaluate(() => {
      const modal = document.querySelector('#m')
      const host = [...document.querySelectorAll('.oas-portal-modal')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === modal,
      )
      return host?.parentElement === document.body
    }),
    'portal 宿主挂在 document.body',
  ).toBe(true)

  await up(page, '#inner-btn')
  const focusInfo = await page.evaluate(() => {
    const btn = document.querySelector('#inner-btn') as HTMLElement
    const inner = btn.shadowRoot!.querySelector<HTMLElement>('[part="button"]')!
    inner.focus()
    let e: Element | null = document.activeElement
    const chain: string[] = []
    while (e) {
      chain.push(e.localName)
      if (e instanceof HTMLElement && e.shadowRoot?.activeElement) e = e.shadowRoot.activeElement
      else break
    }
    return { chain, focusedPart: (e as HTMLElement | null)?.getAttribute('part') ?? null }
  })
  expect(focusInfo.chain, '跨 shadow activeElement 链经过组件宿主').toContain('oas-button')
  expect(focusInfo.focusedPart, '焦点真实落入 shadow 内按钮').toBe('button')
  expect(errors, `console/pageerror:\n${errors.join('\n')}`).toEqual([])
})
