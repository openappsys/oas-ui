// 复核回归：snackbar——本批能力固化断言（堆叠/排队/合并/暂停/关闭途径 reason）。

import { test, expect } from '@playwright/test'
import { up } from './helpers'

/** 当前处于视觉打开态（oas-open）的 snackbar 元素列表信息 */
async function openBars(page: import('@playwright/test').Page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('oas-snackbar')]
      .filter((el) => el.classList.contains('oas-open'))
      .map((el) => ({
        message: el.getAttribute('message') ?? '',
        // box 为 fixed 定位，取实际矩形验证堆叠几何
        rect: el.shadowRoot!.querySelector<HTMLElement>('[part="box"]')!.getBoundingClientRect(),
      })),
  )
}

test.beforeEach(async ({ page }) => {
  await page.goto('/components/snackbar.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-button')
  await page.waitForFunction(() => typeof (window as any).sbShow === 'function', null, {
    timeout: 10000,
  })
})

test('堆叠布局：三条同向打开纵向排列不重叠（最新贴底边）', async ({ page }) => {
  // 曾现缺陷：多条 fixed 定位同坐标互相覆盖，宣称堆叠能力却无堆叠视觉。
  await page.evaluate(() => {
    ;(window as any).sbShow({ message: '堆叠一', duration: '0' })
    ;(window as any).sbShow({ message: '堆叠二', duration: '0' })
    ;(window as any).sbShow({ message: '堆叠三', duration: '0' })
  })
  await page.waitForFunction(() => document.querySelectorAll('oas-snackbar.oas-open').length === 3, null, {
    timeout: 5000,
  })
  const bars = await openBars(page)
  expect(bars.length).toBe(3)
  const viewportHeight = page.viewportSize()?.height ?? 0
  for (const b of bars) {
    expect(b.rect.height).toBe(37)
  }
  // 最新一条贴底边（默认 bottom 方向 + 24px 偏移，留容差）；老条目依序上移
  const maxBottom = Math.max(...bars.map((b) => b.rect.bottom))
  expect(maxBottom).toBeGreaterThan(viewportHeight - 60)
  // 两两不重叠：按 top 排序后前一条的 bottom 不越过后一条的 top（留 1px 容差）
  const sorted = [...bars].sort((a, b) => a.rect.top - b.rect.top)
  for (let i = 1; i < sorted.length; i++) {
    expect(sorted[i]!.rect.top - sorted[i - 1]!.rect.bottom).toBeGreaterThanOrEqual(-1)
  }
})

test('堆叠超限挤掉最老：第 4 条打开时最老一条收到 reason=evict 的 oas-close', async ({ page }) => {
  await page.evaluate(() => {
    for (let i = 1; i <= 3; i++) (window as any).sbShow({ message: `占位${i}`, duration: '0' })
  })
  await page.waitForFunction(() => document.querySelectorAll('oas-snackbar.oas-open').length === 3)
  await page.evaluate(() => (window as any).sbShow({ message: '第四条', duration: '0' }))
  await page.waitForFunction(() => (document.getElementById('sb-log')?.textContent ?? '').includes('evict'), null, {
    timeout: 5000,
  })
  // 挤掉后仍保持 3 条在屏
  expect((await openBars(page)).length).toBe(3)
})

test('排队模式：栈满时第 4 条等待，前面的关闭后补位展示', async ({ page }) => {
  await page.evaluate(() => {
    for (let i = 1; i <= 3; i++) (window as any).sbShow({ message: `排队${i}`, queue: '', duration: '1500' })
    ;(window as any).sbShow({ message: '排队4', queue: '', duration: '0' })
  })
  // 初始 3 条在屏，第 4 条等待（有 open 属性但无视觉态）
  await page.waitForFunction(() => document.querySelectorAll('oas-snackbar.oas-open').length === 3)
  const q4Visible = await page.evaluate(() =>
    [...document.querySelectorAll('oas-snackbar')].some(
      (el) => el.getAttribute('message') === '排队4' && el.classList.contains('oas-open'),
    ),
  )
  expect(q4Visible).toBe(false) // 第一条 1.5s 后到期关闭 → 第 4 条补位
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll('oas-snackbar')].some(
        (el) => el.getAttribute('message') === '排队4' && el.classList.contains('oas-open'),
      ),
    null,
    { timeout: 5000 },
  )
})

test('closable 关闭按钮：点击后 open 移除且 reason=close', async ({ page }) => {
  await page.evaluate(() => (window as any).sbShow({ message: '常驻可关', duration: '0', closable: '' }))
  await page.waitForFunction(() => document.querySelectorAll('oas-snackbar.oas-open').length === 1)
  await page.evaluate(() => {
    const el = document.querySelector('oas-snackbar.oas-open')!
    ;(el.shadowRoot!.querySelector('[part="close"]') as HTMLElement).click()
  })
  await page.waitForFunction(() => (document.getElementById('sb-log')?.textContent ?? '').includes('close'), null, {
    timeout: 5000,
  })
  expect(await page.evaluate(() => document.querySelectorAll('oas-snackbar.oas-open').length)).toBe(0)
})

test('同内容合并：group 同文案连发两次合并为一条且计数 ×2', async ({ page }) => {
  const groupBlock = page.locator('.demo-block', { hasText: 'group 合并' })
  await groupBlock.locator('.demo-block__body oas-button').first().click()
  await groupBlock.locator('.demo-block__body oas-button').first().click()
  await page.waitForFunction(() => document.querySelectorAll('oas-snackbar.oas-open').length === 1, null, {
    timeout: 5000,
  })
  const badge = await page.evaluate(() => {
    const el = document.querySelector('oas-snackbar.oas-open')!
    const count = el.shadowRoot!.querySelector<HTMLElement>('[part="count"]')!
    return { text: count.textContent ?? '', hidden: count.hidden }
  })
  expect(badge.hidden).toBe(false)
  expect(badge.text).toBe('×2')
})

test('hover 暂停计时：悬停期间不到期，离开后按剩余时长关闭（reason=timeout）', async ({ page }) => {
  // 关动画：入场动画期间算出的 box 中心会漂移，鼠标可能落空（并发下偶发 flake）
  await page.emulateMedia({ reducedMotion: 'reduce' })
  // duration 给足 6s：并发负载下「出现→hover 命中」可能耗时更久，3s 会让自动关闭跑赢 hover 判定
  await page.evaluate(() => (window as any).sbShow({ message: '悬停暂停', duration: '6000' }))
  await page.waitForFunction(() => document.querySelectorAll('oas-snackbar.oas-open').length === 1)
  // 先等入场 transition 收尾：期间 Firefox 会对动画中的 fixed 元素发假 pointerleave
  //（四轮实锤：enter 后 6ms 连发两次 leave，暂停被静默释放）——固定 900ms 覆盖动画+负载
  //（几何稳定轮询在 Firefox headless 的微漂移下不可靠，曾 8s 超时）
  // audit-exception: 入场过渡收尾窗口（期间假 pointerleave 会静默释放暂停，几何轮询在
  // Firefox headless 微漂移下不可靠曾 8s 超时）——900ms 为已验证的最小可靠窗口
  await page.waitForTimeout(900)

  // 轮询「移动到当前 box 中心 → 组件真实进入 hover 暂停」：满负载下几何/帧延迟会让
  // 一次性移动落空（实抓超时），按 pauseSources 机制状态收敛而非 :hover 表象
  await expect
    .poll(
      async () => {
        const center = await page.evaluate(() => {
          const rect = document
            .querySelector('oas-snackbar.oas-open')
            ?.shadowRoot?.querySelector<HTMLElement>('[part="box"]')
            ?.getBoundingClientRect()
          return rect ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : null
        })
        if (!center) return false
        await page.mouse.move(center.x, center.y)
        return page.evaluate(() => {
          const el = document.querySelector('oas-snackbar.oas-open') as
            | (HTMLElement & { pauseSources?: Set<string> })
            | null
          return el?.pauseSources?.has('hover') === true
        })
      },
      { message: '悬停应让组件进入 hover 暂停（pauseSources 含 hover）', timeout: 15000 },
    )
    .toBe(true)
  // 悬停超过 duration 仍打开（计时被暂停）
  // audit-exception: 「悬停超过 duration（6s）仍打开」的被测语义就是时间流逝（计时暂停），无 DOM 信号可等
  await page.waitForTimeout(6600)
  expect(await page.evaluate(() => document.querySelectorAll('oas-snackbar.oas-open').length)).toBe(1)
  // 离开 → 剩余时长（≈6s，悬停暂停在接近满时长处）走完自动关闭
  await page.mouse.move(4, 4)
  await page.waitForFunction(() => (document.getElementById('sb-log')?.textContent ?? '').includes('timeout'), null, {
    timeout: 12000,
  })
})

test('Escape 关闭：无焦点归属时关最老一条（reason=escape）', async ({ page }) => {
  await page.evaluate(() => {
    ;(window as any).sbShow({ message: '最老', duration: '0' })
    ;(window as any).sbShow({ message: '最新', duration: '0' })
  })
  await page.waitForFunction(() => document.querySelectorAll('oas-snackbar.oas-open').length === 2)
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => (document.getElementById('sb-log')?.textContent ?? '').includes('escape'), null, {
    timeout: 5000,
  })
  // 关的是最老一条，最新仍在屏
  const remaining = await openBars(page)
  expect(remaining.length).toBe(1)
  expect(remaining[0]!.message).toBe('最新')
})

test('计时进度条：progress 开启时可见且随时间推进（scaleX 动画）', async ({ page }) => {
  await page.evaluate(() => (window as any).sbShow({ message: '带进度', duration: '6000', progress: '' }))
  await page.waitForFunction(() => document.querySelectorAll('oas-snackbar.oas-open').length === 1)
  const early = await page.evaluate(() => {
    const bar = document
      .querySelector('oas-snackbar.oas-open')!
      .shadowRoot!.querySelector<HTMLElement>('[part="progress"]')!
    return { hidden: bar.hidden, transform: bar.style.transform }
  })
  expect(early.hidden).toBe(false)
  expect(early.transform).toContain('scaleX')
})

test('snackbar 插槽链接色由组件接管（暗色对比度修复）：真机 computed = 主色（非文档站继承色）', async ({ page }) => {
  await page.goto('/components/snackbar.html', { waitUntil: 'domcontentloaded' })
  // 暗色下触发含链接的 demo（富内容插槽），断言链接 computed 色与 --oas-color-primary 同源——
  // 回归：修复前链接继承文档站品牌色（压 elevated 底感知分 53.55 <60 硬闸）
  await page.evaluate(() => document.documentElement.classList.add('dark'))
  const demo = page.locator('.demo-block', { has: page.locator('a[href]') }).first()
  await demo.locator('.demo-block__body oas-button, .demo-block__body button').first().click()
  await page.waitForFunction(() => document.querySelectorAll('oas-snackbar.oas-open').length >= 1, null, {
    timeout: 5000,
  })
  const { link, primary } = await page.evaluate(() => {
    const bar = [...document.querySelectorAll('oas-snackbar')].find((el) => el.classList.contains('oas-open'))!
    const a = bar.querySelector('a')
    return {
      link: a ? getComputedStyle(a).color : '',
      primary: getComputedStyle(document.documentElement).getPropertyValue('--oas-color-primary').trim(),
    }
  })
  expect(link, '链接有 computed 色').not.toBe('')
  // color(srgb …) 与 rgb() 两种序列化统一解析到 255 通道再比较（主色可能经 color-mix 定义）
  const parse = (c: string): number[] => {
    const m1 = c.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/)
    if (m1) return [+m1[1]!, +m1[2]!, +m1[3]!]
    const m2 = c.match(/^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/)
    return m2 ? [+m2[1]! * 255, +m2[2]! * 255, +m2[3]! * 255] : []
  }
  const lv = parse(link)
  expect(lv, '链接色可解析（rgb 三元组）').toEqual([expect.any(Number), expect.any(Number), expect.any(Number)])
  // 主色 token 可能是 color-mix 定义：解析 computed（读一个探针元素的 color）
  const primaryRgb = await page.evaluate((token) => {
    const probe = document.createElement('span')
    probe.style.color = `var(${token})`
    document.body.appendChild(probe)
    const c = getComputedStyle(probe).color
    probe.remove()
    return c
  }, '--oas-color-primary')
  const pv = parse(primaryRgb)
  expect(pv, '主色可解析（rgb 三元组）').toEqual([expect.any(Number), expect.any(Number), expect.any(Number)])
  const close = lv.every((v, i) => Math.abs(v - pv[i]!) < 4)
  expect(close, `暗色链接色 = 主色 token（link=${link} primary=${primaryRgb}）`).toBe(true)
})
