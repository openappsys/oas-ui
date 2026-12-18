// 复核回归：conversation 族（oas-bubble / oas-attachment / oas-message-scroller / oas-marker / oas-message-row）
// ——会话族首批五件的真实浏览器固化。覆盖：scroller 跳底按钮真交互、AI 式底部跟随（离底不打扰 /
// 回底跟随）、IM 式钉底、scroll-state demo 反馈、attachment 内置操作事件可见反馈、暗色 token 切换。

import { test, expect } from '@playwright/test'
import { up, realClick } from './helpers'

/** 读 scroller shadow 视口滚动几何 */
function readScroll(page: import('@playwright/test').Page, sel: string) {
  return page.evaluate((s) => {
    const host = document.querySelector(s) as HTMLElement
    const vp = host.shadowRoot!.querySelector('.viewport') as HTMLElement
    return {
      top: vp.scrollTop,
      height: vp.scrollHeight,
      client: vp.clientHeight,
    }
  }, sel)
}

/** 在 shadow 视口上执行确定性滚动并触发 scroll 事件 */
async function scrollTo(page: import('@playwright/test').Page, sel: string, top: number): Promise<void> {
  await page.evaluate(
    ({ s, top }) => {
      const host = document.querySelector(s) as HTMLElement
      const vp = host.shadowRoot!.querySelector('.viewport') as HTMLElement
      vp.scrollTop = top
      vp.dispatchEvent(new Event('scroll'))
    },
    { s: sel, top },
  )
}

/** 等待 scroller 布局稳定（upgrade + 首帧定位 + 内容布局就位） */
async function waitLayout(page: import('@playwright/test').Page, sel: string): Promise<void> {
  await expect
    .poll(
      async () => {
        const { height, client } = await readScroll(page, sel)
        return height > client
      },
      { timeout: 5000 },
    )
    .toBe(true)
}

test('message-scroller 跳底按钮：离底显形、点击落底、到底隐藏（真交互链）', async ({ page }) => {
  await page.goto('/components/message-scroller.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#msc-jump')
  await waitLayout(page, '#msc-jump')
  const jump = page.locator('#msc-jump').locator('[part="button"]')

  // 初始在底部（default-position=end）→ 按钮隐藏
  await expect(jump).toBeHidden()

  // 真实滚到顶 → 按钮显形
  const height = await page.evaluate(() => {
    const host = document.querySelector('#msc-jump') as HTMLElement
    const vp = host.shadowRoot!.querySelector('.viewport') as HTMLElement
    return vp.scrollHeight - vp.clientHeight
  })
  expect(height, 'demo 内容应超出视口（可滚）').toBeGreaterThan(50)
  await scrollTo(page, '#msc-jump', 0)
  await expect(jump).toBeVisible()
  // 可读名称走 locale（中文页）
  await expect(jump).toHaveAttribute('aria-label', '滚动到底部')

  // 点击跳底 → 落底 + 按钮隐藏
  await jump.click()
  await expect
    .poll(
      async () => {
        const { top, height: h, client } = await readScroll(page, '#msc-jump')
        return h - client - top
      },
      { timeout: 5000 },
    )
    .toBeLessThanOrEqual(8)
  await expect(jump).toBeHidden()
})

test('message-scroller AI 式 auto-scroll：离底追加不打扰、回底后跟随（读者意图优先）', async ({ page }) => {
  await page.goto('/components/message-scroller.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#msc-ai')

  // 先追加数行使内容溢出视口（内容不满屏时 atBottom 恒真，「离底」语义不成立）
  // 每条追加后双 rAF：让滚动器的逐条处理（跟随判定）确定性地跑完一帧节流窗口
  for (let i = 0; i < 6; i++) {
    await page.evaluate(() => {
      const host = document.querySelector('#msc-ai') as HTMLElement
      const row = document.createElement('p')
      row.textContent = '铺垫行 ' + Date.now()
      host.appendChild(row)
    })
    await page.evaluate(
      () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    )
  }
  await expect
    .poll(
      async () => {
        const { height: h, client } = await readScroll(page, '#msc-ai')
        return h - client
      },
      { timeout: 5000 },
    )
    .toBeGreaterThan(50)

  // 真实滚离底部（读者上翻阅读）
  await scrollTo(page, '#msc-ai', 0)
  const topBefore = (await readScroll(page, '#msc-ai')).top

  // 流式追加：离底阅读时不被拉回（每条追加后双 rAF，滚动器逐条处理窗口确定性跑完）
  for (let i = 0; i < 5; i++) {
    await page.evaluate(() => {
      const host = document.querySelector('#msc-ai') as HTMLElement
      const row = document.createElement('p')
      row.textContent = '流式行 ' + Date.now()
      host.appendChild(row)
    })
    await page.evaluate(
      () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    )
  }
  const afterAway = await readScroll(page, '#msc-ai')
  expect(afterAway.top, '离底阅读时不被拉回').toBe(topBefore)

  // 滚回底部释放跟随（auto-scroll 模式：到底即恢复跟随）
  const max = await page.evaluate(() => {
    const host = document.querySelector('#msc-ai') as HTMLElement
    const vp = host.shadowRoot!.querySelector('.viewport') as HTMLElement
    return vp.scrollHeight - vp.clientHeight
  })
  await scrollTo(page, '#msc-ai', max)
  await page.evaluate(() => {
    const host = document.querySelector('#msc-ai') as HTMLElement
    const row = document.createElement('p')
    row.textContent = '回底后的新行 ' + Date.now()
    host.appendChild(row)
  })
  await expect
    .poll(
      async () => {
        const { top, height: h, client } = await readScroll(page, '#msc-ai')
        return h - client - top
      },
      { timeout: 5000 },
    )
    .toBeLessThanOrEqual(8)
})

test('message-scroller IM 式 pin-to-bottom：上翻也被拉回底部', async ({ page }) => {
  await page.goto('/components/message-scroller.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#msc-im')
  await scrollTo(page, '#msc-im', 0)
  await page.evaluate(() => {
    const host = document.querySelector('#msc-im') as HTMLElement
    const row = document.createElement('oas-message-row')
    row.setAttribute('align', 'end')
    const bubble = document.createElement('oas-bubble')
    bubble.setAttribute('variant', 'secondary')
    bubble.textContent = '钉底回归 ' + Date.now()
    row.appendChild(bubble)
    host.appendChild(row)
  })
  await expect
    .poll(
      async () => {
        const { top, height: h, client } = await readScroll(page, '#msc-im')
        return h - client - top
      },
      { timeout: 5000 },
    )
    .toBeLessThanOrEqual(8)
})

test('message-scroller oas-scroll-state demo 反馈可见（非 console）', async ({ page }) => {
  await page.goto('/components/message-scroller.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#msc-jump')
  await waitLayout(page, '#msc-jump')
  await scrollTo(page, '#msc-jump', 0)
  await expect(page.locator('#msc-jump-out')).toHaveText(/atTop=true/, {
    timeout: 5000,
  })
  const max = await page.evaluate(() => {
    const host = document.querySelector('#msc-jump') as HTMLElement
    const vp = host.shadowRoot!.querySelector('.viewport') as HTMLElement
    return vp.scrollHeight - vp.clientHeight
  })
  await scrollTo(page, '#msc-jump', max)
  await expect(page.locator('#msc-jump-out')).toHaveText(/atBottom=true/, {
    timeout: 5000,
  })
})

test('message-scroller 视口 resize 刷新边缘状态（ResizeObserver 观察 viewport，此前是盲区）', async ({ page }) => {
  await page.goto('/components/message-scroller.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#msc-jump')
  await waitLayout(page, '#msc-jump')
  const jump = page.locator('#msc-jump').locator('[part="button"]')

  // 滚到底 → 按钮隐藏（初始态）
  const max = async () =>
    page.evaluate(() => {
      const host = document.querySelector('#msc-jump') as HTMLElement
      const vp = host.shadowRoot!.querySelector('.viewport') as HTMLElement
      return vp.scrollHeight - vp.clientHeight
    })
  await scrollTo(page, '#msc-jump', await max())
  await expect(jump).toBeHidden()

  // 容器变矮（不滚动）：scrollTop 不动 → 距底超出阈值 → 状态/按钮须经视口 resize 通道刷新
  await page.evaluate(() => {
    const host = document.querySelector('#msc-jump') as HTMLElement
    host.style.height = '110px'
  })
  await expect(jump, '视口 resize 后跳底按钮显形（无滚动介入）').toBeVisible({
    timeout: 5000,
  })
})

test('message-scroller 首帧广播：宿主监听晚于元素连接（upgrade 时序）也能收到初始态', async ({ page }) => {
  await page.goto('/components/message-scroller.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#msc-jump')
  const result = await page.evaluate(async () => {
    // 真实 upgrade 时序复现：元素先创建并连接（同步段已跑完），宿主此后才挂监听
    const el = document.createElement('oas-message-scroller') as HTMLElement & {
      scrollToEnd: () => void
    }
    // 显式高度让内容可滚（height auto 时 viewport 被内容撑开、恒不可滚，定位恒 0）
    el.style.height = '160px'
    el.style.width = '320px'
    for (let i = 0; i < 12; i++) {
      const p = document.createElement('p')
      p.textContent = '广播验证行 ' + i
      el.appendChild(p)
    }
    document.body.appendChild(el)
    const states: Array<Record<string, unknown>> = []
    el.addEventListener('oas-scroll-state', (e) => states.push((e as CustomEvent).detail))
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    const vp = el.shadowRoot!.querySelector('.viewport') as HTMLElement
    const out = {
      count: states.length,
      last: states.at(-1) ?? null,
      top: vp.scrollTop,
    }
    el.remove()
    return out
  })
  expect(result.count, '首帧（rAF）恰好广播一次初始态').toBe(1)
  expect(result.top, '初始定位（end）已在广播前生效').toBe(304)
  expect(result.last).toMatchObject({ atBottom: true })
})

test('message-scroller 加载历史 demo：滚到顶触发 prepend 且保位补偿（原生 scroll 不冒泡，须挂 shadow 视口）', async ({
  page,
}) => {
  await page.goto('/components/message-scroller.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#msc-history')
  const sel = '#msc-history'
  const rows = () => page.evaluate((s) => document.querySelector(s)!.querySelectorAll('oas-message-row').length, sel)
  // 初始 8 条
  await expect.poll(rows, { timeout: 15000 }).toBe(8)
  // demo 内容须超出视口（否则 atTop 恒真、加载语义不成立）
  await expect
    .poll(
      async () => {
        const { height, client } = await readScroll(page, sel)
        return height - client
      },
      { timeout: 15000 },
    )
    .toBeGreaterThan(50)

  // 真实滚到顶部 → demo 的 shadow 视口 loader 触发（宿主监听原生 scroll 收不到 → 旧实现永不触发）
  await scrollTo(page, sel, 0)
  const before = await readScroll(page, sel)
  await expect.poll(rows, { timeout: 15000 }).toBe(13)

  // 保位补偿：scrollTop 落在插入高度差上（未补偿会停在 0，阅读位置被新内容顶走）。
  // 期望值按 DOM 现算（插入前后 scrollHeight 差），不写跨引擎像素常数——行高取整差异会让
  // 绝对高度逐引擎不同（Chromium 318 / WebKit 317，差 1px 属亚像素取整）
  await expect
    .poll(
      async () => {
        const after = await readScroll(page, sel)
        const inserted = after.height - before.height
        return inserted > 0 ? Math.abs(after.top - inserted) : Number.POSITIVE_INFINITY
      },
      { timeout: 15000 },
    )
    .toBeLessThanOrEqual(1)
})

// ---------- B 批：滚动的精确性（异步保位 / 首屏防跳 / last-anchor / 轮次锚定）真交互固化 ----------

test('message-scroller 异步保位：prepend 历史含延迟图片，撑高后锚行位置不漂移', async ({ page }) => {
  await page.goto('/components/message-scroller.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#msc-async')
  // 等 demo 动态填充完成（锚行带 message-id）
  await expect
    .poll(() => page.evaluate(() => document.querySelectorAll('#msc-async oas-message-row').length), { timeout: 15000 })
    .toBeGreaterThanOrEqual(12)
  await waitLayout(page, '#msc-async')

  // 真点「插入历史（含延迟图片）」→ demo 内部 150ms 后图片撑高、500ms 后输出漂移结果
  await realClick(page, '#msc-async-load', null)
  await expect(page.locator('#msc-async-out')).toHaveText(/保位锚生效/, {
    timeout: 10000,
  })
})

test('message-scroller 首屏防跳：连接时 data-pending-scroll 在场，定位后同帧移除且已落底', async ({ page }) => {
  await page.goto('/components/message-scroller.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#msc-basic')
  const result = await page.evaluate(async () => {
    const el = document.createElement('oas-message-scroller')
    el.style.height = '160px'
    el.style.width = '320px'
    for (let i = 0; i < 12; i++) {
      const p = document.createElement('p')
      p.textContent = '防跳验证行 ' + i
      el.appendChild(p)
    }
    document.body.appendChild(el)
    // 同步段（upgrade 完成）：防跳反射必须已在场
    const duringConnect = el.hasAttribute('data-pending-scroll')
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    const vp = el.shadowRoot!.querySelector('.viewport') as HTMLElement
    const out = {
      duringConnect,
      removed: !el.hasAttribute('data-pending-scroll'),
      top: vp.scrollTop,
      atBottom: vp.scrollHeight - vp.clientHeight - vp.scrollTop <= 8,
    }
    el.remove()
    return out
  })
  expect(result.duringConnect, '连接即反射 data-pending-scroll（隐藏未定位帧）').toBe(true)
  expect(result.removed, '首帧定位后移除（不永久隐藏）').toBe(true)
  expect(result.top, '初始定位（end）已生效').toBe(304)
  expect(result.atBottom).toBe(true)
})

test('message-scroller last-anchor：打开定位在最后提问行顶部；scrollToMessage 精确跳转有可见反馈', async ({ page }) => {
  await page.goto('/components/message-scroller.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#msc-last-anchor')
  // 等 demo 动态填充（1 + 6 + 1 轮 = 16 行，锚行 8 条）
  await expect
    .poll(() => page.evaluate(() => document.querySelectorAll('#msc-last-anchor oas-message-row').length), {
      timeout: 15000,
    })
    .toBeGreaterThanOrEqual(16)
  // demo 填充后由宿主 scrollToMessage 补定位（客户端异步填充场景；demo 内部轮询收敛页面级晚应用样式）。
  // 注意语义边界：最后锚点靠底时「顶对齐」物理不可达（下方内容不足一屏，浏览器 clamp 贴底）——
  // 断言「锚顶对齐或贴底 + 锚行可见」
  await expect
    .poll(
      async () => {
        const state = await page.evaluate(() => {
          const host = document.querySelector('#msc-last-anchor') as HTMLElement
          const vp = host.shadowRoot!.querySelector('.viewport') as HTMLElement
          const anchor = [...host.querySelectorAll('oas-message-row[anchor]')].at(-1) as HTMLElement
          return {
            offset: Math.abs(anchor.getBoundingClientRect().top - vp.getBoundingClientRect().top),
            bottomGap: vp.scrollHeight - vp.clientHeight - vp.scrollTop,
            visible: anchor.getBoundingClientRect().top < vp.getBoundingClientRect().top + vp.clientHeight,
          }
        })
        return state.offset <= 8 || state.bottomGap <= 8 ? (state.visible ? 'settled' : 'invisible') : 'drifted'
      },
      { timeout: 15000 },
    )
    .toBe('settled')

  // scrollToMessage 真点：可见反馈（返回值 true + 输出行更新）
  await realClick(page, '#msc-la-first', null)
  await expect(page.locator('#msc-la-out')).toHaveText(/→ true/, {
    timeout: 5000,
  })
  // 首条顶端对齐：demo 异步填充/字体落定可能晚一拍，轮询收敛（不用固定等待）
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const host = document.querySelector('#msc-last-anchor') as HTMLElement
          const vp = host.shadowRoot!.querySelector('.viewport') as HTMLElement
          const first = host.querySelector('oas-message-row') as HTMLElement
          return Math.abs(first.getBoundingClientRect().top - vp.getBoundingClientRect().top)
        }),
      { timeout: 5000 },
    )
    .toBeLessThanOrEqual(8)
})

test('message-scroller turn-anchor：锚顶跟随中流式追加，提问钉在视口顶不漂移', async ({ page }) => {
  await page.goto('/components/message-scroller.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#msc-turn')
  // 等 demo 动态填充（1 锚 + 8 回答行）
  await expect
    .poll(() => page.evaluate(() => document.querySelectorAll('#msc-turn oas-message-row').length), { timeout: 15000 })
    .toBeGreaterThanOrEqual(9)

  // 真点「跳到当前提问」→ scrollToMessage 精确到锚顶（offset ≈0）
  await realClick(page, '#msc-turn-anchor', null)
  // 跳转滚动落定的真实信号：锚行顶对视口顶偏差进入 ±8px（即断言条件本身）
  const readAnchorOffset = () =>
    page.evaluate(() => {
      const host = document.querySelector('#msc-turn') as HTMLElement
      const vp = host.shadowRoot!.querySelector('.viewport') as HTMLElement
      const anchor = [...host.querySelectorAll('oas-message-row[anchor]')].at(-1) as HTMLElement
      return anchor.getBoundingClientRect().top - vp.getBoundingClientRect().top
    })
  await expect.poll(async () => Math.abs(await readAnchorOffset()), { timeout: 5000 }).toBeLessThanOrEqual(8)
  expect(Math.abs(await readAnchorOffset()), '跳转后锚行顶对视口顶（±8px）').toBeLessThanOrEqual(8)

  // 真点「流式追加回答」：首行把锚对齐到 prev-peek 位（demo 首锚在内容顶，contentY-peek<0
  // clamp 到 0 → 锚保持在顶）；后续追加锚顶不动
  await realClick(page, '#msc-turn-stream', null)
  await expect(page.locator('#msc-turn-out')).toHaveText(/锚顶跟随/, {
    timeout: 10000,
  })
  const offsetAfter = await readAnchorOffset()
  expect(offsetAfter, '追加后锚钉在视口顶（peek 被 clamp，锚上无上文可露）').toBeLessThanOrEqual(8)
  expect(offsetAfter, '锚不漂移为负').toBeGreaterThanOrEqual(-8)
})

test('attachment 内置操作钮：点击派发事件且 demo 可见反馈（消息出现）', async ({ page }) => {
  await page.goto('/components/attachment.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#att-remove-demo')
  const remove = page.locator('#att-remove-demo').locator('[part="remove"]')
  await expect(remove).toHaveAttribute('aria-label', '移除 draft-v1.docx')
  await remove.click()
  await expect(page.locator('oas-message')).toHaveCount(1, { timeout: 5000 })
  await expect(page.locator('oas-message')).toContainText('oas-remove')

  const download = page.locator('#att-remove-demo').locator('[part="download"]')
  await expect(download).toHaveAttribute('aria-label', '下载 draft-v1.docx')
  await download.click()
  await expect(page.locator('oas-message').last()).toContainText('oas-download')
})

test('暗色：bubble/attachment/marker 渲染无异常且底色随主题 token 翻转', async ({ page }) => {
  await page.goto('/components/bubble.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#bubble-loading-demo')
  const bubble = page.locator('.demo-block').first().locator('oas-bubble').first()

  const bgOf = () =>
    bubble.evaluate((el) => getComputedStyle(el.shadowRoot!.querySelector('.bubble') as HTMLElement).backgroundColor)
  const lightBg = await bgOf()

  await page.evaluate(() => document.documentElement.classList.add('dark'))
  const darkBg = await bgOf()
  expect(darkBg, 'dark 下气泡底色与 light 不同（token 驱动）').not.toBe(lightBg)
  // 语义校验：light 的 bg-hover 是浅灰（亮度高），dark 是深灰（亮度低）
  const lum = (c: string) => {
    const m = c.match(/\d+(\.\d+)?/g) ?? ['0', '0', '0']
    return m.slice(0, 3).reduce((a, v) => a + Number(v), 0) / 3
  }
  expect(lum(lightBg), 'light 底色偏亮').toBeGreaterThan(lum(darkBg))

  // 暗色下 attachment/marker 正常渲染（无透明/丢失）
  await page.goto('/components/attachment.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#att-remove-demo')
  const attBg = await page.evaluate(() => {
    const host = document.querySelector('#att-remove-demo') as HTMLElement
    return getComputedStyle(host.shadowRoot!.querySelector('[part="attachment"]') as HTMLElement).backgroundColor
  })
  expect(attBg, 'attachment 卡底在 dark 下仍有着色').not.toBe('rgba(0, 0, 0, 0)')
})

// ---------- 增强批：bubble reactions / marker status·shimmer / scroller visibility / attachment group ----------

test('bubble reactions：真点反应按钮派发 oas-reaction 且 demo 有可见反馈（aria-pressed/输出文案）', async ({
  page,
}) => {
  await page.goto('/components/bubble.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#bubble-reactions-demo')
  const box = page.locator('#bubble-reactions-demo').locator('[part="reactions"]')
  await expect(box).toBeVisible()
  await expect(box).toHaveAttribute('role', 'group')
  const btn = box.locator('button.reaction').first()
  await expect(btn, '选中态经 aria-pressed 表达（不只靠颜色）').toHaveAttribute('aria-pressed', 'true')
  await expect(btn).toHaveAttribute('aria-label', '👍 3')

  await realClick(page, '#bubble-reactions-demo', '[part="reactions"] button.reaction')
  await expect(page.locator('#bubble-reactions-out')).toHaveText(/oas-reaction/, { timeout: 5000 })
})

test('marker status 语义色 / shimmer 生效（计算样式）', async ({ page }) => {
  await page.goto('/components/marker.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-marker')
  const result = await page.evaluate(() => {
    const colorOf = (sel: string) => {
      const host = document.querySelector(sel) as HTMLElement | null
      const inner = host?.shadowRoot?.querySelector('.marker') as HTMLElement | null
      return inner ? getComputedStyle(inner).color : ''
    }
    const shimmerHost = document.querySelector('oas-marker[shimmer]') as HTMLElement | null
    const content = shimmerHost?.shadowRoot?.querySelector('.content') as HTMLElement | null
    const cs = content ? getComputedStyle(content) : null
    return {
      danger: colorOf('oas-marker[status="danger"]'),
      info: colorOf('oas-marker[status="info"]'),
      plain: colorOf('oas-marker:not([status])'),
      clip: cs ? cs.getPropertyValue('background-clip') || cs.getPropertyValue('-webkit-background-clip') : '',
      anim: cs ? cs.animationName : '',
    }
  })
  expect(result.danger).not.toBe(result.plain)
  expect(result.info).not.toBe(result.plain)
  expect(result.info).not.toBe(result.danger)
  expect(result.clip, 'shimmer 走 background-clip:text').toBe('text')
  expect(result.anim, 'shimmer 动画生效').toContain('marker-shimmer')
})

test('message-scroller track-visible：滚动后 oas-visible-change 更新可见集与当前锚点', async ({ page }) => {
  await page.goto('/components/message-scroller.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#msc-visible')
  await expect
    .poll(() => page.evaluate(() => document.querySelectorAll('#msc-visible oas-message-row').length), {
      timeout: 15000,
    })
    .toBeGreaterThanOrEqual(6)
  await expect(page.locator('#msc-visible-out')).toHaveText(/当前锚点/, {
    timeout: 15000,
  })

  // 几何现算期望（语义不变量；CI run 2230 实挂教训）：可见集条数 = 视口能容纳多少行
  // （字体度量/视口高度敏感），不得拿「滚动前快照」当对照基线——一旦视口容得下全部行，
  // 滚动前后可见集按构造相同，「not.toEqual 基线」必假红。改为现场按几何现算期望集并与
  // visibleMessageIds deep-equals，口径对齐组件实现（oas-message-scroller.ts
  // observeVisibility：IntersectionObserver root=viewport、threshold 0，正面积相交即算；
  // 无 IO 环境的 computeVisible 回退同口径：bottom > vpTop && top < vpBottom）。
  const readVisible = () =>
    page.evaluate(() => {
      const host = document.querySelector('#msc-visible') as HTMLElement & {
        visibleMessageIds: string[]
      }
      const vp = host.shadowRoot!.querySelector('.viewport') as HTMLElement
      const vpRect = vp.getBoundingClientRect()
      // 正面积相交（threshold 0 口径：边贴边零面积不算相交），与 IO 判定一致
      const hitsViewport = (r: DOMRect) =>
        r.bottom > vpRect.top && r.top < vpRect.bottom && r.right > vpRect.left && r.left < vpRect.right
      const expected = [...document.querySelectorAll('#msc-visible oas-message-row')]
        .map((row) => ({ id: row.getAttribute('message-id') ?? '', rect: row.getBoundingClientRect() }))
        .filter(({ id, rect }) => id !== '' && hitsViewport(rect))
        .map(({ id }) => id)
      return { actual: [...host.visibleMessageIds], expected }
    })
  const sameSet = (a: string[], b: string[]) => JSON.stringify(a) === JSON.stringify(b)
  /**
   * 轮询到「可见集 = 几何现算集」并返回**该轮**快照。不再「poll 成功后再读一次」：
   * 两次读取之间 IO 仍可能落定新一帧，旧写法给快照断言制造了竞态窗口（CI 实挂面）。
   */
  const waitVisibleMatchesGeometry = async () => {
    const holder: { snap: { actual: string[]; expected: string[] } | null } = { snap: null }
    await expect
      .poll(
        async () => {
          const r = await readVisible()
          holder.snap = r
          return sameSet(r.actual, r.expected)
        },
        { timeout: 5000 },
      )
      .toBe(true)
    if (!holder.snap) throw new Error('可见集快照缺失（轮询未产出）')
    return holder.snap
  }

  // 底部（初始自动滚到底落定：可滚时贴底；视口容得下全部行时本就在底）。
  // demo 行由页面脚本在组件连接后追加，高并发下可能晚于首帧 default-position=end 定位——
  // demo 的 auto-scroll 按组件边界（首帧后的内容增长由 auto-scroll/pin-to-bottom 接管）兜底跟随
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const host = document.querySelector('#msc-visible') as HTMLElement
          const vp = host.shadowRoot!.querySelector('.viewport') as HTMLElement
          return vp.scrollHeight - vp.clientHeight - vp.scrollTop
        }),
      { timeout: 5000 },
    )
    .toBeLessThanOrEqual(8)
  // 底部可见集 deep-equals 该滚动位置的几何现算集（IO 回调异步落定 → 轮询收敛）
  const bottom = await waitVisibleMatchesGeometry()
  expect(Array.isArray(bottom.actual)).toBe(true)
  // 视口内必有行：几何期望非空，可见集与其逐项一致
  expect(bottom.expected.length, '几何现算集非空（视口内必有行）').toBeGreaterThanOrEqual(1)
  expect(bottom.actual, '可见集与几何现算集逐项一致').toEqual(bottom.expected)

  // 滚到顶部（确定性程序滚动 + 显式 scroll 事件）→ 滚动确实生效
  await page.evaluate(() => {
    const host = document.querySelector('#msc-visible') as HTMLElement
    const vp = host.shadowRoot!.querySelector('.viewport') as HTMLElement
    vp.scrollTop = 0
    vp.dispatchEvent(new Event('scroll'))
  })
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const vp = (document.querySelector('#msc-visible') as HTMLElement).shadowRoot!.querySelector(
            '.viewport',
          ) as HTMLElement
          return vp.scrollTop
        }),
      { timeout: 5000 },
    )
    .toBe(0)
  // 顶部可见集 deep-equals 顶部几何现算集
  const top = await waitVisibleMatchesGeometry()
  // 视口内必有行：几何期望非空，可见集与其逐项一致
  expect(top.expected.length, '几何现算集非空（视口内必有行）').toBeGreaterThanOrEqual(1)
  expect(top.actual, '可见集与几何现算集逐项一致').toEqual(top.expected)
  const rowIds = await page.evaluate(() =>
    [...document.querySelectorAll('#msc-visible oas-message-row')].map((row) => row.getAttribute('message-id') ?? ''),
  )
  expect(
    top.actual.every((id) => rowIds.includes(id)),
    '可见集每个 id 都对应真实渲染行（无伪 id）',
  ).toBe(true)

  // 「滚动改变可见集」是条件断言：仅当几何现算集在顶/底确实不同时才断言可见集变化，
  // 并要求 oas-visible-change 事件文案出现（demo 监听同步写文案）；视口容得下全部行时
  // 两集合按构造相同，不变量退化为「两次集合都等于各自几何期望」（上方已断言）。
  if (!sameSet(bottom.expected, top.expected)) {
    expect(sameSet(top.actual, bottom.actual), '滚动改变了可见集').toBe(false)
    await expect(page.locator('#msc-visible-out')).toHaveText(/oas-visible-change/, { timeout: 5000 })
  }
})

test('attachment-group：横向溢出反射边缘可滚 + 滚动到端改变 data-scrollable', async ({ page }) => {
  await page.goto('/components/attachment.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, 'oas-attachment-group')
  const readState = () =>
    page.evaluate(
      () => (document.querySelector('oas-attachment-group') as HTMLElement).getAttribute('data-scrollable') ?? '',
    )
  await expect.poll(readState, { timeout: 15000 }).toContain('end')

  // 滚到结束端：起始端可滚（start），结束端不可滚
  await page.evaluate(() => {
    const host = document.querySelector('oas-attachment-group') as HTMLElement
    const g = host.shadowRoot!.querySelector('.group') as HTMLElement
    g.scrollLeft = g.scrollWidth
    g.dispatchEvent(new Event('scroll'))
  })
  await expect.poll(readState, { timeout: 5000 }).toContain('start')
})

test('attachment-group RTL：data-rtl 反射 + 边缘可滚按逻辑方向归一 + 渐隐方向翻转', async ({ page }) => {
  await page.goto('/components/attachment.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, 'oas-attachment-group')
  await page.evaluate(() => {
    document.querySelector('oas-attachment-group')!.setAttribute('dir', 'rtl')
  })
  await expect
    .poll(() =>
      page.evaluate(() => (document.querySelector('oas-attachment-group') as HTMLElement).hasAttribute('data-rtl')),
    )
    .toBe(true)

  // RTL 下滚到内联末端（scrollLeft 负值）：应得 start（起始端可滚），且渐隐方向翻转为 to left
  const probe = await page.evaluate(() => {
    const host = document.querySelector('oas-attachment-group') as HTMLElement
    const g = host.shadowRoot!.querySelector('.group') as HTMLElement
    g.scrollLeft = -(g.scrollWidth - g.clientWidth)
    g.dispatchEvent(new Event('scroll'))
    const cs = getComputedStyle(g)
    return {
      scrollable: host.getAttribute('data-scrollable') ?? '',
      mask: (cs as unknown as { webkitMaskImage: string; maskImage: string }).webkitMaskImage || cs.maskImage,
    }
  })
  expect(probe.scrollable, 'RTL 内联末端：起始端可滚（逻辑 start）').toContain('start')
  expect(probe.mask, 'RTL 下 start 渐隐方向翻转（to left，淡出右缘）').toContain('to left')
})

// —— 缺陷回归：bubble reactions 的 side/align 曾在块布局宿主下不生效（order/align-self 无效）——
// 修复为 flex 列容器后，用真布局几何断言防回归
test('bubble reactions：side=top 反应条在气泡上方、align 显式覆盖对齐（flex 布局生效）', async ({ page }) => {
  await page.goto('/components/bubble.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-bubble')
  const geo = await page.evaluate(() => {
    const mk = (attrs: Record<string, string>, align?: string) => {
      const el = document.createElement('oas-bubble')
      el.setAttribute('reactions', JSON.stringify([{ emoji: '👍', count: 2 }]))
      if (align) el.setAttribute('align', align)
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
      el.innerHTML = '<p>消息体文本</p>'
      el.style.cssText = 'position:fixed;top:0;left:0;width:400px;z-index:9999;background:#fff'
      document.body.appendChild(el)
      const bubble = (el.shadowRoot!.querySelector('[part="bubble"]') as HTMLElement).getBoundingClientRect()
      const reactions = (el.shadowRoot!.querySelector('[part="reactions"]') as HTMLElement).getBoundingClientRect()
      const host = el.getBoundingClientRect()
      el.remove()
      return { host, bubble, reactions }
    }
    const round = (r: { host: DOMRect; bubble: DOMRect; reactions: DOMRect }) => ({
      hostLeft: r.host.left,
      hostRight: r.host.right,
      bubbleTop: r.bubble.top,
      bubbleBottom: r.bubble.bottom,
      bubbleLeft: r.bubble.left,
      bubbleRight: r.bubble.right,
      reactionsTop: r.reactions.top,
      reactionsBottom: r.reactions.bottom,
      reactionsLeft: r.reactions.left,
      reactionsRight: r.reactions.right,
    })
    return {
      bottom: round(mk({})),
      top: round(mk({ 'reactions-side': 'top' })),
      alignEnd: round(mk({ 'reactions-align': 'end' })),
      hostEndAlignStart: round(mk({ 'reactions-align': 'start' }, 'end')),
    }
  })

  // 缺省（bottom）：反应条在气泡下方
  expect(geo.bottom.reactionsTop).toBeGreaterThanOrEqual(geo.bottom.bubbleBottom - 0.5)
  // side=top：反应条在气泡上方
  expect(geo.top.reactionsBottom).toBeLessThanOrEqual(geo.top.bubbleTop + 0.5)
  // reactions-align=end：反应条右缘与宿主右缘对齐（≤1px 容差）
  expect(Math.abs(geo.alignEnd.reactionsRight - geo.alignEnd.hostRight)).toBeLessThanOrEqual(1)
  // 宿主 align=end + reactions-align=start：显式覆盖优先，反应条左缘贴宿主左缘
  expect(Math.abs(geo.hostEndAlignStart.reactionsLeft - geo.hostEndAlignStart.hostLeft)).toBeLessThanOrEqual(1)
})

// —— 缺陷回归：bubble 宿主改 flex 列容器（reactions side/align 生效化）后，
// message-row 的 text-align 继承落位断链（flex 项不响应 text-align），align=end 行气气泡不再右对齐。
// 修复为 update() 把继承的 text-align 计算值反射为 data-inherit-end；此处用真布局几何守住契约
test('message-row align=end：行内气泡右对齐贴头像（text-align 继承 → data-inherit-end 反射）', async ({ page }) => {
  await page.goto('/components/message-scroller.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#msc-basic')
  await up(page, '#msc-basic oas-message-row[align="end"] oas-bubble')
  await page.waitForFunction(() =>
    document.querySelector('#msc-basic oas-message-row[align="end"] oas-bubble')?.hasAttribute('data-inherit-end'),
  )
  const geo = await page.evaluate(() => {
    const row = document.querySelector('#msc-basic oas-message-row[align="end"]') as HTMLElement
    const bubble = row.querySelector('oas-bubble')!
    const b = (bubble.shadowRoot!.querySelector('[part="bubble"]') as HTMLElement).getBoundingClientRect()
    const a = (row.querySelector('oas-avatar') as HTMLElement).getBoundingClientRect()
    return {
      bubbleRight: b.right,
      avatarLeft: a.left,
      reflected: bubble.hasAttribute('data-inherit-end'),
    }
  })
  expect(geo.reflected, 'align=end 行的气泡应反射 data-inherit-end').toBe(true)
  // 气泡右缘贴近头像左缘（行内间隙 ≤ 16px）
  expect(Math.abs(geo.avatarLeft - geo.bubbleRight)).toBeLessThanOrEqual(16)
})

test('bubble 显式 align="start"：在 align=end 行内不被容器对齐拉右（显式属性优先于继承反射）', async ({ page }) => {
  await page.goto('/components/bubble.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-bubble')
  const geo = await page.evaluate(() => {
    const row = document.createElement('oas-message-row')
    row.setAttribute('align', 'end')
    const bubble = document.createElement('oas-bubble')
    bubble.setAttribute('align', 'start')
    bubble.innerHTML = '<p>显式靠左</p>'
    row.appendChild(bubble)
    row.style.cssText = 'position:fixed;top:0;left:0;width:400px;z-index:9999;background:#fff'
    document.body.appendChild(row)
    const b = (bubble.shadowRoot!.querySelector('[part="bubble"]') as HTMLElement).getBoundingClientRect()
    const host = bubble.getBoundingClientRect()
    const reflected = bubble.hasAttribute('data-inherit-end')
    row.remove()
    return { bubbleLeft: b.left, hostLeft: host.left, reflected }
  })
  expect(geo.reflected, '显式 align 在场时不应残留 data-inherit-end').toBe(false)
  expect(Math.abs(geo.bubbleLeft - geo.hostLeft)).toBeLessThanOrEqual(1)
})

test('bubble align 动态切换：setAttribute 即时改对齐（align 已入 observedAttributes）', async ({ page }) => {
  await page.goto('/components/bubble.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-bubble')
  const geo = await page.evaluate(() => {
    const row = document.createElement('oas-message-row')
    row.setAttribute('align', 'end')
    const bubble = document.createElement('oas-bubble')
    bubble.innerHTML = '<p>动态对齐</p>'
    row.appendChild(bubble)
    row.style.cssText = 'position:fixed;top:0;left:0;width:400px;z-index:9999;background:#fff'
    document.body.appendChild(row)
    const rect = () => (bubble.shadowRoot!.querySelector('[part="bubble"]') as HTMLElement).getBoundingClientRect()
    const host = bubble.getBoundingClientRect()
    const before = {
      right: rect().right,
      hostRight: host.right,
      reflected: bubble.hasAttribute('data-inherit-end'),
    }
    // 动态加显式 align="start"：应即时清反射并靠左
    bubble.setAttribute('align', 'start')
    const mid = {
      left: rect().left,
      hostLeft: host.left,
      reflected: bubble.hasAttribute('data-inherit-end'),
    }
    // 动态移除 align：应重新按容器 text-align 反射回右
    bubble.removeAttribute('align')
    const after = {
      right: rect().right,
      hostRight: host.right,
      reflected: bubble.hasAttribute('data-inherit-end'),
    }
    row.remove()
    return { before, mid, after }
  })
  expect(geo.before.reflected).toBe(true)
  expect(Math.abs(geo.before.right - geo.before.hostRight)).toBeLessThanOrEqual(1)
  expect(geo.mid.reflected, '显式 align="start" 后反射应被清除').toBe(false)
  expect(Math.abs(geo.mid.left - geo.mid.hostLeft)).toBeLessThanOrEqual(1)
  expect(geo.after.reflected, '移除 align 后应重新按容器 text-align 反射').toBe(true)
  expect(Math.abs(geo.after.right - geo.after.hostRight)).toBeLessThanOrEqual(1)
})
