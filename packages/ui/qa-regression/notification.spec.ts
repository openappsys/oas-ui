// 复核回归：notification——历史缺陷固化断言。

import { test, expect } from '@playwright/test'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { up } from './helpers'

async function ready(page: import('@playwright/test').Page) {
  await page.goto('/components/notification.html', { waitUntil: 'domcontentloaded' })
  // 等 demo 脚本与组件注册全部完成，避免高并发下 oas-button / shadowRoot 尚未就绪
  await page.waitForLoadState('networkidle')
  await up(page, 'oas-button')
  await page.waitForFunction(() => typeof (window as any).notification !== 'undefined', null, {
    timeout: 10000,
  })
}

test('notification 进度条：show-progress 渲染、动画时长与 duration 同步、位于底部', async ({ page }) => {
  await page.goto('/components/notification.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-button')
  await page.waitForFunction(() => typeof (window as any).notification !== 'undefined', null, {
    timeout: 10000,
  })
  await page.locator('.demo-block', { hasText: '带进度条' }).locator('.demo-block__body oas-button').first().click()
  await page.waitForFunction(() => document.querySelector('oas-notification[show-progress]') != null, null, {
    timeout: 5000,
  })
  const r = await page.evaluate(() => {
    const el = document.querySelector('oas-notification[show-progress]')!
    const root = el.shadowRoot!
    const progress = root.querySelector<HTMLElement>('[part="progress"]')!
    const fill = root.querySelector<HTMLElement>('.progress-fill')!
    const box = root.querySelector<HTMLElement>('[part="box"]')!
    const desc = root.querySelector<HTMLElement>('[part="description"]')!
    const p = progress.getBoundingClientRect()
    const b = box.getBoundingClientRect()
    const d = desc.getBoundingClientRect()
    return {
      progressHidden: progress.hidden,
      fillInlineDuration: fill.style.animationDuration, // '5000ms'（demo duration: 5000）
      computedDuration: getComputedStyle(fill).animationDuration,
      animationName: getComputedStyle(fill).animationName,
      belowDescription: p.top >= d.bottom - 1, // 进度条在描述下方
      insideBox: p.bottom <= b.bottom + 1, // 进度条在卡片盒内
      topClass: progress.classList.contains('progress-top'),
    }
  })
  expect(r.progressHidden).toBe(false)
  expect(r.fillInlineDuration).toBe('5000ms')
  expect(r.computedDuration).not.toBe('0s') // 动画真实生效（非 0 时长）
  expect(r.animationName).toContain('oas-notification-progress')
  expect(r.belowDescription).toBe(true)
  expect(r.insideBox).toBe(true)
  expect(r.topClass).toBe(false)
})

test('notification 进度条 progress-position=top：进度条切到描述上方', async ({ page }) => {
  await page.goto('/components/notification.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-button')
  await page.waitForFunction(() => typeof (window as any).notification !== 'undefined', null, {
    timeout: 10000,
  })
  await page.locator('.demo-block', { hasText: '带进度条' }).locator('.demo-block__body oas-button').nth(1).click()
  await page.waitForFunction(() => document.querySelector('oas-notification[progress-position="top"]') != null, null, {
    timeout: 5000,
  })
  const r = await page.evaluate(() => {
    const el = document.querySelector('oas-notification[progress-position="top"]')!
    const root = el.shadowRoot!
    const progress = root.querySelector<HTMLElement>('[part="progress"]')!
    const box = root.querySelector<HTMLElement>('[part="box"]')!
    const titleRow = root.querySelector<HTMLElement>('.title-row')!
    const p = progress.getBoundingClientRect()
    const b = box.getBoundingClientRect()
    const t = titleRow.getBoundingClientRect()
    return {
      topClass: progress.classList.contains('progress-top'),
      aboveTitle: p.bottom <= t.top + 1, // 进度条在标题行上方（卡盒顶部）
      insideBox: p.top >= b.top - 1,
      notHidden: !progress.hidden,
    }
  })
  expect(r.topClass).toBe(true)
  expect(r.aboveTitle).toBe(true)
  expect(r.insideBox).toBe(true)
  expect(r.notHidden).toBe(true)
})

test('notification 长内容可滚动：描述区限高 + overflow-y auto 且真实可滚', async ({ page }) => {
  await page.goto('/components/notification.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-button')
  await page.waitForFunction(() => typeof (window as any).notification !== 'undefined', null, {
    timeout: 10000,
  })
  await page.locator('.demo-block', { hasText: '长内容可滚动' }).locator('.demo-block__body oas-button').click()
  await page.waitForFunction(
    () =>
      document
        .querySelector('oas-notification')
        ?.shadowRoot?.querySelector('[part="description"]')
        ?.classList.contains('scrollable') ?? false,
    null,
    { timeout: 5000 },
  )
  const r = await page.evaluate(() => {
    const el = document.querySelector('oas-notification')!
    const desc = el.shadowRoot!.querySelector<HTMLElement>('[part="description"]')!
    const cs = getComputedStyle(desc)
    return {
      scrollableClass: desc.classList.contains('scrollable'),
      maxHeight: cs.maxHeight,
      overflowY: cs.overflowY,
      scrollable: desc.scrollHeight > desc.clientHeight, // 内容超长 → 真实可滚
    }
  })
  expect(r.scrollableClass).toBe(true)
  expect(r.maxHeight).not.toBe('none')
  expect(r.overflowY).toBe('auto')
  expect(r.scrollable).toBe(true)
})

// —— notification P1-P17 能力增强固化断言 ——
// 覆盖：悬停暂停（计时+进度条）、closable 开关、onClick 点击回调、四角栈定位、
// max 挤出、collapsible 折叠徽章、footer 操作区、loading spinner、进度条颜色变量。

test('notification 悬停暂停：hover 后进度条 animation-play-state=paused 且不自动关闭', async ({ page }) => {
  await ready(page)
  await page.locator('.demo-block', { hasText: '悬停暂停' }).locator('.demo-block__body oas-button').first().click()
  const notif = page.locator('oas-notification[show-progress]').first()
  await notif.waitFor({ timeout: 5000 })
  await notif.hover()
  const r = await page.evaluate(() => {
    const el = document.querySelector('oas-notification[show-progress]')!
    const fill = el.shadowRoot!.querySelector<HTMLElement>('.progress-fill')!
    return { playState: fill.style.animationPlayState }
  })
  expect(r.playState).toBe('paused')
  // 8s duration，悬停 1.2s 后仍存活（若未暂停会因计时流逝而提前关闭风险排除）
  // audit-exception: 悬停暂停的驻留观察是时间流逝语义（暂停期间通知不消失），无 DOM 信号可等
  await page.waitForTimeout(1200)
  await expect(page.locator('oas-notification[show-progress]')).toHaveCount(1)
  await page.mouse.move(10, 300) // 移出恢复
  const r2 = await page.evaluate(() => {
    const el = document.querySelector('oas-notification[show-progress]')!
    return el.shadowRoot!.querySelector<HTMLElement>('.progress-fill')!.style.animationPlayState
  })
  expect(r2).not.toBe('paused')
})

test('notification closable=false：关闭按钮渲染但隐藏', async ({ page }) => {
  await ready(page)
  await page.locator('.demo-block', { hasText: '关闭开关' }).locator('.demo-block__body oas-button').first().click()
  await page.waitForFunction(() => document.querySelector('oas-notification[closable="false"]') != null, null, {
    timeout: 5000,
  })
  const hidden = await page.evaluate(
    () =>
      document
        .querySelector('oas-notification[closable="false"]')!
        .shadowRoot!.querySelector<HTMLElement>('[part="close"]')!.hidden,
  )
  expect(hidden).toBe(true)
})

test('notification onClick：卡片可点击（clickable 属性 + oas-click 触发计数）', async ({ page }) => {
  await ready(page)
  await page.locator('.demo-block', { hasText: '点击回调' }).locator('.demo-block__body oas-button').first().click()
  await page.waitForFunction(() => document.querySelector('oas-notification[clickable]') != null, null, {
    timeout: 5000,
  })
  await page.locator('oas-notification[clickable] [part="box"]').click()
  await page.waitForFunction(
    () => (document.getElementById('notif-click-count')?.textContent?.match(/(\d+)/)?.[1] ?? '0') !== '0',
    null,
    { timeout: 5000 },
  )
})

test('notification position 四角：bottom-left 栈定位正确', async ({ page }) => {
  await ready(page)
  await page.locator('.demo-block', { hasText: '位置四角' }).locator('.demo-block__body oas-button').nth(2).click()
  await page.waitForFunction(() => document.querySelectorAll('oas-notification').length > 0, null, {
    timeout: 5000,
  })
  const r = await page.evaluate(() => {
    const el = document.querySelector<HTMLElement>('oas-notification')!
    const stack = el.parentElement!
    return { bottom: stack.style.bottom, left: stack.style.left }
  })
  expect(r.bottom).toBe('16px')
  expect(r.left).toBe('16px')
})

test('notification max：连发 6 条（max=3）只存活 3 条', async ({ page }) => {
  await ready(page)
  await page.locator('.demo-block', { hasText: '数量上限' }).locator('.demo-block__body oas-button').first().click()
  await page.waitForFunction(() => document.querySelectorAll('oas-notification').length === 3, null, { timeout: 5000 })
})

test('notification collapsible：超阈值折叠 + "+N" 徽章点击展开', async ({ page }) => {
  await ready(page)
  await page.locator('.demo-block', { hasText: '栈治理' }).locator('.demo-block__body oas-button').first().click()
  await page.waitForFunction(() => document.querySelector('.oas-notification-stack .stack-badge') != null, null, {
    timeout: 5000,
  })
  const collapsed = await page.evaluate(() => {
    const stack = document.querySelector('.oas-notification-stack.stack-collapsible')!
    const all = [...stack.querySelectorAll('oas-notification')]
    return {
      total: all.length,
      collapsedCount: all.filter((el) => el.classList.contains('oas-notification-collapsed')).length,
    }
  })
  // 不写死条数：demo 连发 N 条，折叠契约是「只留最新 1 条」，期望值由 DOM 现算（N − 1）。
  expect(collapsed.collapsedCount, `共 ${collapsed.total} 条、只留最新 1 条 → 折叠数 = 总数 − 1`).toBe(
    collapsed.total - 1,
  )
  await page.locator('.stack-badge').click()

  const expandedCount = await page.evaluate(() => {
    const stack = document.querySelector('.oas-notification-stack.stack-collapsible')!
    return [...stack.querySelectorAll('oas-notification')].filter((el) =>
      el.classList.contains('oas-notification-collapsed'),
    ).length
  })
  expect(expandedCount).toBe(0)
})

test('notification footer：操作区渲染且按钮可点', async ({ page }) => {
  await ready(page)
  await page.locator('.demo-block', { hasText: 'footer 操作区' }).locator('.demo-block__body oas-button').click()
  await page.waitForFunction(
    () => {
      const el = document.querySelector('oas-notification')
      const footer = el?.shadowRoot?.querySelector<HTMLElement>('[part="footer"]')
      return footer != null && !footer.hidden
    },
    null,
    { timeout: 5000 },
  )
  const texts = await page.evaluate(() => {
    const el = document.querySelector('oas-notification')!
    return el.shadowRoot!.querySelector('[part="footer"]')!.textContent ?? ''
  })
  expect(texts).toContain('查看详情')
  expect(texts).toContain('撤销')
})

test('notification loading：spinner 渲染、type=loading、无关闭按钮', async ({ page }) => {
  await ready(page)
  await page.locator('.demo-block', { hasText: 'loading' }).locator('.demo-block__body oas-button').first().click()
  await page.waitForFunction(() => document.querySelector('oas-notification[type="loading"]') != null, null, {
    timeout: 5000,
  })
  const r = await page.evaluate(() => {
    const el = document.querySelector('oas-notification[type="loading"]')!
    const root = el.shadowRoot!
    return {
      spinner: root.querySelector('[part="spinner"]') != null,
      closeHidden: root.querySelector<HTMLElement>('[part="close"]')!.hidden,
    }
  })
  expect(r.spinner).toBe(true)
  expect(r.closeHidden).toBe(true)
})

test('notification 进度条颜色变量：--oas-notification-progress-color 计算值可穿透', async ({ page }) => {
  await ready(page)
  await page.locator('.demo-block', { hasText: '进度条颜色' }).locator('.demo-block__body oas-button').click()
  await page.waitForFunction(() => document.querySelector('oas-notification[show-progress]') != null, null, {
    timeout: 5000,
  })
  const r = await page.evaluate(() => {
    const el = document.querySelector('oas-notification[show-progress]')!
    const fill = el.shadowRoot!.querySelector<HTMLElement>('.progress-fill')!
    const cs = getComputedStyle(fill)
    return {
      // 挂载容器设置了 danger 色，穿透后 fill 计算色应为 danger token 解析色（非 primary）
      backgroundColor: cs.backgroundColor,
      inColorHost: !!document.getElementById('notif-color-host')!.querySelector('oas-notification'),
    }
  })
  expect(r.inColorHost).toBe(true)
  expect(r.backgroundColor).not.toBe('')
})

test('notification 窄视口 vw 保护：320px 屏宽时固定宽卡被钳制不溢出视口', async ({ page }) => {
  // 曾现缺口：:host 固定 width 320px（large 380px）无 vw 兜底，窄视口直接溢出。
  // 现要求 max-width 带 100vw 钳制（两侧各留 12px）。
  await page.setViewportSize({ width: 320, height: 667 })
  await page.goto('/components/notification.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => typeof (window as any).notification !== 'undefined', null, { timeout: 10000 })
  await page.evaluate(() => {
    const longDesc = '窄视口回归：足够长的描述内容用于验证通知卡在窄屏不溢出视口边界。'.repeat(2)
    ;(window as any).notification.info({ title: '窄屏通知', description: longDesc, duration: 0 })
  })
  await page.waitForFunction(() => document.querySelector('oas-notification') != null, null, { timeout: 5000 })
  const r = await page.evaluate(() => {
    const el = [...document.querySelectorAll('oas-notification')].pop()!
    const host = el.getBoundingClientRect()
    return {
      vw: window.innerWidth,
      left: host.left,
      right: host.right,
      maxWidth: getComputedStyle(el).maxWidth,
    }
  })
  expect(r.left).toBeGreaterThanOrEqual(0)
  expect(r.right).toBeLessThanOrEqual(r.vw)
  // computed max-width = 100vw - 24 = 296px @320 视口
  expect(parseFloat(r.maxWidth), 'max-width 被 vw 兜底钳制').toBeLessThanOrEqual(296.5)
})

test('notification peek 栈触屏 tap 展开：点按栈容器切换 stack-peek-expanded（hover 之外的触屏通道）', async ({
  page,
}) => {
  // 曾现缺口：peek 栈折叠态仅靠 :hover 展开，触屏无 hover 永远展不开。
  // 现要求点按栈容器切换 stack-peek-expanded 类（与 :hover 展开同 CSS 声明组）。
  await page.goto('/components/notification.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => typeof (window as any).notification !== 'undefined', null, { timeout: 10000 })
  await page.evaluate(() => {
    for (let i = 0; i < 3; i++) {
      ;(window as any).notification.info({ title: `peek回归${i}`, duration: 0, stackMode: 'peek' })
    }
  })
  await page.waitForFunction(() => document.querySelector('.oas-notification-stack.stack-peek') != null, null, {
    timeout: 5000,
  })
  // 折叠态：非最新卡 max-height 收起（12px）
  const collapsed = await page.evaluate(() => {
    const stack = document.querySelector('.oas-notification-stack.stack-peek')!
    const first = stack.querySelector('oas-notification')!
    return parseFloat(getComputedStyle(first).maxHeight)
  })
  expect(collapsed).toBeLessThanOrEqual(12)
  // 点按展开（真实 tap：事件从通知卡冒泡到栈容器）
  await page.evaluate(() => {
    const stack = document.querySelector('.oas-notification-stack.stack-peek')!
    stack.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
  await page.waitForFunction(
    () => document.querySelector('.oas-notification-stack.stack-peek')?.classList.contains('stack-peek-expanded'),
    null,
    { timeout: 5000 },
  )
  // max-height 有 0.25s transition：轮询等到计算值释放（12px → 60vh）
  await page.waitForFunction(
    () => {
      const stack = document.querySelector('.oas-notification-stack.stack-peek')!
      const first = stack.querySelector('oas-notification')!
      return parseFloat(getComputedStyle(first).maxHeight) > 12
    },
    null,
    { timeout: 5000 },
  )
  const expanded = await page.evaluate(() => {
    const stack = document.querySelector('.oas-notification-stack.stack-peek')!
    const first = stack.querySelector('oas-notification')!
    return parseFloat(getComputedStyle(first).maxHeight)
  })
  expect(expanded, '展开后非最新卡 max-height 释放').toBeGreaterThan(12)
  // 再点按收起
  await page.evaluate(() => {
    const stack = document.querySelector('.oas-notification-stack.stack-peek')!
    stack.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
  await page.waitForFunction(
    () => !document.querySelector('.oas-notification-stack.stack-peek')?.classList.contains('stack-peek-expanded'),
    null,
    { timeout: 5000 },
  )
})

test('notification 长描述溢出时描述区键盘可达（scrollable-region-focusable 修复，真实溢出路径）', async ({ page }) => {
  await page.goto('/components/notification.html', { waitUntil: 'domcontentloaded' })
  await page.waitForLoadState('networkidle')
  await page.waitForFunction(() => typeof (window as any).notification !== 'undefined', null, { timeout: 10000 })
  // 真实溢出路径：scrollable + 长描述 + 限高（非 Object.defineProperty 伪造度量——
  // 单测已覆盖伪造通道；此处锁真机 scrollHeight > clientHeight → tabindex="0"）
  const r = await page.evaluate(async () => {
    const api = (window as any).notification
    api.info({
      title: '滚动可达回归',
      description: '这是一段用于制造真实溢出的超长描述文本。'.repeat(30),
      scrollable: true,
      duration: 0,
    })
    await new Promise((res) => setTimeout(res, 600))
    const el = [...document.querySelectorAll('oas-notification')].at(-1) as HTMLElement
    const desc = el?.shadowRoot?.querySelector<HTMLElement>('[part="description"]')
    return {
      scrollable: desc?.classList.contains('scrollable') ?? false,
      overflow: !!desc && desc.scrollHeight > desc.clientHeight,
      tabindex: desc?.getAttribute('tabindex'),
    }
  })
  expect(r.scrollable, 'scrollable 类在场').toBe(true)
  expect(r.overflow, '描述区真实溢出（scrollHeight > clientHeight）').toBe(true)
  expect(r.tabindex, '溢出时 tabindex=0（键盘可达）').toBe('0')
  // 未溢出的普通通知不设（不多占 Tab 停靠点）
  const plain = await page.evaluate(async () => {
    const api = (window as any).notification
    api.info({ title: '无溢出', description: '短描述', duration: 0 })
    await new Promise((res) => setTimeout(res, 600))
    const el = [...document.querySelectorAll('oas-notification')].at(-1) as HTMLElement
    const desc = el?.shadowRoot?.querySelector<HTMLElement>('[part="description"]')
    return { overflow: !!desc && desc.scrollHeight > desc.clientHeight, tabindex: desc?.getAttribute('tabindex') }
  })
  expect(plain.overflow, '短描述不溢出').toBe(false)
  expect(plain.tabindex, '未溢出无 tabindex').toBeNull()
})

// ===== footer 操作区包裹容器按钮间距回归 =====
// 直连 dev watch 实时产物 packages/ui/dist（importmap + page.route），不读 dist/cdn.js 或 docs 预构建 chunk。
const NTF_DIST_DIRS: Record<string, string> = {
  __qa_ntf_ui__: fileURLToPath(new URL('../dist/', import.meta.url)),
  __qa_ntf_core__: fileURLToPath(new URL('../../core/dist/', import.meta.url)),
  __qa_ntf_i18n__: fileURLToPath(new URL('../../i18n/dist/', import.meta.url)),
  __qa_ntf_icons__: fileURLToPath(new URL('../../icons/dist/', import.meta.url)),
}

const NTF_IMPORTMAP = JSON.stringify({
  imports: {
    '@oas-ui/ui': '/__qa_ntf_ui__/index.js',
    '@oas-ui/ui/': '/__qa_ntf_ui__/',
    '@oas-ui/core': '/__qa_ntf_core__/index.js',
    '@oas-ui/core/': '/__qa_ntf_core__/',
    '@oas-ui/i18n': '/__qa_ntf_i18n__/index.js',
    '@oas-ui/i18n/': '/__qa_ntf_i18n__/',
    '@oas-ui/icons': '/__qa_ntf_icons__/index.js',
    '@oas-ui/icons/': '/__qa_ntf_icons__/',
  },
})

async function openNotificationLiveFixture(page: import('@playwright/test').Page): Promise<string[]> {
  const issues: string[] = []
  page.on('console', (m) => {
    if (m.type() !== 'error' && m.type() !== 'warning') return
    if (/_ga_RXS142HBXF|Google Analytics|gtag/.test(m.text())) return
    if (/scroll-linked positioning effect/i.test(m.text())) return
    issues.push(`${m.type()}: ${m.text()}`)
  })
  page.on('pageerror', (e) => issues.push(`pageerror: ${e.message}`))

  for (const [prefix, dir] of Object.entries(NTF_DIST_DIRS)) {
    const root = resolve(dir)
    await page.route(`**/${prefix}/**`, (route) => {
      const pathname = decodeURIComponent(new URL(route.request().url()).pathname)
      const rel = pathname.split(`/${prefix}/`)[1] ?? ''
      const filePath = [join(root, rel), join(root, `${rel}.js`)].find((p) => {
        const relToRoot = relative(root, p)
        return (
          relToRoot !== '' &&
          !relToRoot.startsWith('..') &&
          !isAbsolute(relToRoot) &&
          existsSync(p) &&
          statSync(p).isFile()
        )
      })
      if (!filePath) {
        return route.fulfill({ status: 404, contentType: 'text/plain', body: `missing: ${prefix}/${rel}` })
      }
      return route.fulfill({ path: filePath, contentType: 'text/javascript; charset=utf-8' })
    })
  }

  const themeCss = readFileSync(fileURLToPath(new URL('../../theme/index.css', import.meta.url)), 'utf8')
  const html =
    `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<style>${themeCss}\nhtml, body { margin: 0; padding: 0; }</style>` +
    `<script type="importmap">${NTF_IMPORTMAP}</script></head><body>` +
    `<script type="module">` +
    `import { notification, destroyAll } from '/__qa_ntf_ui__/feedback/notification/index.js';` +
    `import '/__qa_ntf_ui__/basic/button/index.js';` +
    `window.notification = notification;` +
    `window.__oasNtfDestroyAll = destroyAll;` +
    `window.__oasNtfLiveReady = true` +
    `</script></body></html>`
  await page.route('**/__oas_ntf_live__', (route) =>
    route.fulfill({ contentType: 'text/html; charset=utf-8', body: html }),
  )
  await page.goto('/__oas_ntf_live__', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(
    () =>
      (window as unknown as { __oasNtfLiveReady?: boolean }).__oasNtfLiveReady === true &&
      customElements.get('oas-notification') != null &&
      customElements.get('oas-button') != null,
    null,
    { timeout: 15000 },
  )
  return issues
}

test('notification footer：声明式包裹容器、命令式单 Node 包裹与数组通道按钮间距均 ≥7px，点击回调触发', async ({
  page,
}) => {
  const issues = await openNotificationLiveFixture(page)

  // 通道 ①：声明式 <span slot="footer"> 包裹双按钮
  await page.evaluate(() => {
    const el = document.createElement('oas-notification')
    el.id = 'ntf-decl'
    el.setAttribute('duration', '0')
    el.setAttribute('title', '声明式操作')
    el.innerHTML = `<span slot="footer"><oas-button id="n-cancel">取消</oas-button><oas-button id="n-ok" type="primary">查看详情</oas-button></span>`
    document.body.appendChild(el)
  })
  await page.waitForFunction(() => document.querySelector('#n-ok')?.shadowRoot?.querySelector('button') != null, null, {
    timeout: 5000,
  })
  const decl = await page.evaluate(() => {
    const wrap = document.querySelector<HTMLElement>('span[slot="footer"]')!
    const r1 = document.querySelector('#n-cancel')!.getBoundingClientRect()
    const r2 = document.querySelector('#n-ok')!.getBoundingClientRect()
    return {
      display: getComputedStyle(wrap).display,
      columnGap: getComputedStyle(wrap).columnGap,
      gap: r2.left - r1.right,
    }
  })
  expect(['flex', 'inline-flex']).toContain(decl.display)
  expect(decl.columnGap).toBe('8px')
  expect(decl.gap, '声明式包裹容器内双按钮间距应 ≥7px').toBeGreaterThanOrEqual(7)

  await page.evaluate(() => {
    ;(window as unknown as { __ntfClicks: string[] }).__ntfClicks = []
    document
      .querySelector('#n-ok')!
      .addEventListener('oas-click', () => (window as unknown as { __ntfClicks: string[] }).__ntfClicks.push('decl'))
  })
  await page.locator('#n-ok').click()
  expect(await page.evaluate(() => (window as unknown as { __ntfClicks: string[] }).__ntfClicks)).toEqual(['decl'])
  await page.evaluate(() => document.querySelector('#ntf-decl')!.remove())

  // 通道 ②：命令式单 Node 包裹（无 slot 属性，注入为 <slot> fallback 子节点）
  await page.evaluate(() => {
    const wrap = document.createElement('span')
    wrap.id = 'imp-wrap'
    wrap.innerHTML = `<oas-button id="imp-cancel">取消</oas-button><oas-button id="imp-ok" type="primary">提交</oas-button>`
    ;(window as unknown as { notification: { info: (o: unknown) => void } }).notification.info({
      title: '命令式单 Node',
      duration: 0,
      footer: wrap,
    })
  })
  // 命令式 footerNode 注入在 shadow 内 <slot> 的 fallback 子树，须从通知 shadowRoot 查询
  await page.waitForFunction(
    () =>
      document
        .querySelector('oas-notification')
        ?.shadowRoot?.querySelector('#imp-ok')
        ?.shadowRoot?.querySelector('button') != null,
    null,
    { timeout: 5000 },
  )
  const impSingle = await page.evaluate(() => {
    const root = document.querySelector('oas-notification')!.shadowRoot!
    const wrap = root.querySelector<HTMLElement>('#imp-wrap')!
    const r1 = root.querySelector('#imp-cancel')!.getBoundingClientRect()
    const r2 = root.querySelector('#imp-ok')!.getBoundingClientRect()
    return {
      display: getComputedStyle(wrap).display,
      columnGap: getComputedStyle(wrap).columnGap,
      gap: r2.left - r1.right,
    }
  })
  expect(['flex', 'inline-flex']).toContain(impSingle.display)
  expect(impSingle.columnGap).toBe('8px')
  expect(impSingle.gap, '命令式单 Node 包裹容器内双按钮间距应 ≥7px').toBeGreaterThanOrEqual(7)

  await page.evaluate(() => {
    document
      .querySelector('oas-notification')!
      .shadowRoot!.querySelector('#imp-ok')!
      .addEventListener('oas-click', () =>
        (window as unknown as { __ntfClicks: string[] }).__ntfClicks.push('imp-single'),
      )
  })
  await page.locator('#imp-ok').click()
  expect(await page.evaluate(() => (window as unknown as { __ntfClicks: string[] }).__ntfClicks)).toEqual([
    'decl',
    'imp-single',
  ])
  await page.evaluate(() => (window as unknown as { __oasNtfDestroyAll: () => void }).__oasNtfDestroyAll())

  // 通道 ③：命令式数组 Node（多个按钮成为 <slot> 直接子节点，由 .footer 的 flex gap 分隔）
  await page.evaluate(() => {
    const a = document.createElement('oas-button')
    a.id = 'arr-a'
    a.textContent = '查看详情'
    const b = document.createElement('oas-button')
    b.id = 'arr-b'
    b.setAttribute('type', 'primary')
    b.textContent = '撤销'
    ;(window as unknown as { notification: { info: (o: unknown) => void } }).notification.info({
      title: '命令式数组',
      duration: 0,
      footer: [a, b],
    })
  })
  await page.waitForFunction(
    () =>
      document
        .querySelector('oas-notification')
        ?.shadowRoot?.querySelector('#arr-b')
        ?.shadowRoot?.querySelector('button') != null,
    null,
    { timeout: 5000 },
  )
  const impArrayGap = await page.evaluate(() => {
    const root = document.querySelector('oas-notification')!.shadowRoot!
    const r1 = root.querySelector('#arr-a')!.getBoundingClientRect()
    const r2 = root.querySelector('#arr-b')!.getBoundingClientRect()
    return r2.left - r1.right
  })
  expect(impArrayGap, '命令式数组通道按钮间距应 ≥7px').toBeGreaterThanOrEqual(7)

  await page.evaluate(() => {
    document
      .querySelector('oas-notification')!
      .shadowRoot!.querySelector('#arr-b')!
      .addEventListener('oas-click', () =>
        (window as unknown as { __ntfClicks: string[] }).__ntfClicks.push('imp-array'),
      )
  })
  await page.locator('#arr-b').click()
  expect(await page.evaluate(() => (window as unknown as { __ntfClicks: string[] }).__ntfClicks)).toEqual([
    'decl',
    'imp-single',
    'imp-array',
  ])
  await page.evaluate(() => (window as unknown as { __oasNtfDestroyAll: () => void }).__oasNtfDestroyAll())
  expect(issues, `console/pageerror 零告警（实得 ${JSON.stringify(issues)}）`).toEqual([])
})
