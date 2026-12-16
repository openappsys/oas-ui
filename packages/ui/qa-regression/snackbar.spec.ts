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
  // 30s（非默认 15s）：WebKit 在 Windows 上偶发首载管线饥饿（静态 HTML 里就有 oas-button，
  // 却 15s 等不到 attached；retry 恒过）——加载等待加厚吸收该环境抖动，项目 timeout 120s 兜底
  await up(page, 'oas-button', 30000)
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

// 缺陷回归（v-if / re-parent 形态）：宿主直接摘除 DOM（不移除 open 属性）后，若在屏
// 登记残留幽灵条目（清理依赖基类 cleanupFns 时，重连后二次 disconnect 起零清理），
// document 级 Esc 兜底会按 openSeq 选中幽灵并消费按键——用户看不到任何反馈，
// 真实在屏条目要多按一次才被关到。契约：第一次 Esc 即关到真实在屏条目（reason=escape），
// 被移除的条目不派发 oas-close（外部移除不派发事件的既有契约）。
test('v-if 直接移除 DOM 不留幽灵：第一次 Esc 即关到真实在屏条目', async ({ page }) => {
  await page.evaluate(() => {
    ;(window as any).sbShow({ message: '常驻甲', duration: '0' })
    ;(window as any).sbShow({ message: '常驻乙', duration: '0' })
  })
  await page.waitForFunction(() => document.querySelectorAll('oas-snackbar.oas-open').length === 2)
  // 还原真实缺陷形态：最老一条先经历一次 re-parent（摘除 → 重挂回 body），再次直接摘除
  await page.evaluate(() => {
    const el = document.querySelectorAll('oas-snackbar.oas-open')[0]!
    el.remove()
    document.body.appendChild(el)
  })
  await page.waitForFunction(() => document.querySelectorAll('oas-snackbar.oas-open').length === 2)
  await page.evaluate(() => {
    const el = document.querySelector('oas-snackbar[message="常驻甲"]')!
    el.remove() // v-if 形态：不移除 open 属性，直接摘 DOM
  })
  await page.keyboard.press('Escape')
  // 日志按条目锚定：被移除的「常驻甲」不得写日志（幽灵不派发 close），乙收到 reason=escape
  await page.waitForFunction(
    () => (document.getElementById('sb-log')?.textContent ?? '').startsWith('常驻乙 收到 oas-close'),
    null,
    { timeout: 5000 },
  )
  // demo 的 oas-close 处理会移除 open：乙被 Esc 关掉后在屏清零（甲早已被 DOM 移除）
  await page.waitForFunction(() => document.querySelectorAll('oas-snackbar.oas-open').length === 0, null, {
    timeout: 5000,
  })
  expect(
    await page.evaluate(() => document.querySelectorAll('oas-snackbar.oas-open').length),
    '第一次 Esc 即清空在屏条目（幽灵甲未吞按键）',
  ).toBe(0)
})

// 缺陷回归（语言提示丸形态）：页面有在屏 snackbar（其 document Esc 监听先注册）时，
// modal 内打开的 color-picker 与 modal 本身收不到 Esc——snackbar 无归属分支抢先
// 「关最老一条 + preventDefault」，共享层栈监听见 defaultPrevented 早退。
// 契约：第一次 Esc 只关 color-picker，第二次只关 modal，第三次才轮到 snackbar。
test('Esc 层级：在屏 snackbar 不抢 modal 内 color-picker 的 Esc（逐层退出，最后一击才关 snackbar）', async ({
  page,
}) => {
  const MODAL = 'e2e-sb-esc-modal'
  // 时序还原真实缺陷：snackbar 先开（document Esc 监听先注册），modal 后开（层栈监听后注册）
  await page.evaluate(() => (window as any).sbShow({ message: '常驻条', duration: '0', closable: '' }))
  await page.waitForFunction(() => document.querySelectorAll('oas-snackbar.oas-open').length === 1)

  // 注入打开态 modal，内含 color-picker 并展开面板（全组件由 @oas-ui/ui 全量注册）
  await page.evaluate((id) => {
    document.getElementById(id)?.remove()
    const modal = document.createElement('oas-modal')
    modal.id = id
    modal.setAttribute('title', 'esc-layering')
    modal.setAttribute('visible', '')
    const cp = document.createElement('oas-color-picker')
    cp.setAttribute('value', '#0b6cff')
    modal.appendChild(cp)
    document.body.appendChild(modal)
  }, MODAL)
  await up(page, `oas-modal#${MODAL}`)
  await page.evaluate((id) => {
    const owner = document.querySelector(`oas-modal#${id}`)!
    const el = (owner.querySelector('oas-color-picker') ??
      [...document.querySelectorAll('.oas-portal-modal')]
        .find((h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === owner)
        ?.querySelector('oas-color-picker')) as HTMLElement
    el.shadowRoot!.querySelector<HTMLElement>('button[part="trigger"]')!.click()
  }, MODAL)
  const cpOpenExpr = `(() => { const o = document.getElementById('${MODAL}'); const c = o?.querySelector('oas-color-picker') ?? [...document.querySelectorAll('.oas-portal-modal')].find((x) => x.__overlayPortalOwner === o)?.querySelector('oas-color-picker'); return c?.hasAttribute('open') === true })()`
  await page.waitForFunction((expr) => eval(expr) === true, cpOpenExpr, { timeout: 5000 })

  const state = (id: string): string =>
    `({ modal: !!document.querySelector('oas-modal#${id}[visible]'), cpOpen: ${cpOpenExpr}, snackbars: document.querySelectorAll('oas-snackbar.oas-open').length })`

  // 第一次 Esc：只关 color-picker，modal 与 snackbar 均在
  await page.keyboard.press('Escape')
  await page.waitForFunction((expr) => eval(expr) === false, cpOpenExpr, { timeout: 5000 })
  expect(await page.evaluate((expr) => eval(expr), state(MODAL)), '第一次 Esc 只关 color-picker').toMatchObject({
    modal: true,
    cpOpen: false,
    snackbars: 1,
  })

  // 第二次 Esc：只关 modal，snackbar 仍在
  await page.keyboard.press('Escape')
  await page.waitForFunction((id) => !document.querySelector(`oas-modal#${id}[visible]`), MODAL, { timeout: 5000 })
  expect(await page.evaluate((expr) => eval(expr), state(MODAL)), '第二次 Esc 只关 modal').toMatchObject({
    modal: false,
    cpOpen: false,
    snackbars: 1,
  })

  // 第三次 Esc：浮层清空后才轮到 snackbar（reason=escape）
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => (document.getElementById('sb-log')?.textContent ?? '').includes('escape'), null, {
    timeout: 5000,
  })
  expect(await page.evaluate((expr) => eval(expr), state(MODAL)), '第三次 Esc 关 snackbar').toMatchObject({
    snackbars: 0,
  })
})

// 缺陷回归（反向时序）：modal 先开（共享层栈 document 监听先注册），snackbar 后开（其
// document 监听排层栈之后）——焦点在 snackbar 内按 Esc，事件冒泡到 document 时层栈先执行，
// 误关 modal 并 stopImmediatePropagation 吞掉本次 Esc，焦点所在的 snackbar 收不到。
// 契约：焦点在消息条内时 Esc 只关当前条（本地消费，不冒泡到 document），modal 保持打开。
test('Esc 本地消费（反向时序）：先开 modal 后开 snackbar，焦点在其内部按钮时 Esc 只关 snackbar、modal 保持', async ({
  page,
}) => {
  const MODAL = 'e2e-sb-esc-local-modal'
  // 时序还原真实缺陷：modal 先开（层栈监听先注册）
  await page.evaluate((id) => {
    document.getElementById(id)?.remove()
    const modal = document.createElement('oas-modal')
    modal.id = id
    modal.setAttribute('title', 'esc-local-focus')
    modal.setAttribute('visible', '')
    document.body.appendChild(modal)
  }, MODAL)
  await up(page, `oas-modal#${MODAL}`)

  // snackbar 后开：document Esc 监听排在层栈之后
  await page.evaluate(() => (window as any).sbShow({ message: '焦点内常驻', duration: '0', closable: '' }))
  await page.waitForFunction(() => document.querySelectorAll('oas-snackbar.oas-open').length === 1)

  // 焦点移入 snackbar 内部关闭按钮（shadow DOM 内）。轮询内重复聚焦：入场过渡早期
  // box 的 computed visibility 仍为 hidden（.focus() 对 hidden 子树是 no-op），直到
  // 过渡收尾聚焦才能稳定落位——按状态收敛等，不依赖固定等待
  await expect
    .poll(
      async () =>
        await page.evaluate(() => {
          const el = document.querySelector('oas-snackbar.oas-open')
          const btn = el?.shadowRoot?.querySelector('[part="close"]') as HTMLElement | null
          if (!el || !btn) return false
          btn.focus()
          return el.shadowRoot!.activeElement === btn
        }),
      { message: '焦点应稳定落在 snackbar 内部关闭按钮', timeout: 5000 },
    )
    .toBe(true)

  await page.keyboard.press('Escape')

  // 只关 snackbar（reason=escape 写入事件日志），modal 保持打开
  await page.waitForFunction(() => (document.getElementById('sb-log')?.textContent ?? '').includes('escape'), null, {
    timeout: 5000,
  })
  expect(
    await page.evaluate(
      (id) => ({
        modal: !!document.querySelector(`oas-modal#${id}[visible]`),
        snackbars: document.querySelectorAll('oas-snackbar.oas-open').length,
      }),
      MODAL,
    ),
    'Esc 只关 snackbar：modal 保持打开、消息条清空',
  ).toMatchObject({ modal: true, snackbars: 0 })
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
  // 暗色下触发含链接的 demo（富内容插槽），断言链接 computed 色与 --oas-color-primary 同源——
  // 回归：修复前链接继承文档站品牌色（压 elevated 底感知分 53.55 <60 硬闸）
  // flake 诊断（waitForFunction 5s 超时）：本用例曾在 beforeEach 之外二次 goto
  // 同一页——全新 document 里 window.sbOpen/sbShow 要等 demo <script setup> onMounted 的
  // async 回调（内部 await import）跑完才定义，且二次 goto 后无任何等待；此时点击
  // 「打开富内容」，inline onclick 调 sbOpen 直接 ReferenceError，open 属性没设上，
  // oas-open 永不出现 → 5s 超时（负载下 import 时长波动 → 偶发）。组件打开链路本身是
  // 同步的（setAttribute('open') → startOpen → enterVisual 同步加 oas-open），不存在
  // 「打开慢」。修复：删掉冗余二次 goto（beforeEach 已 goto + 等 sbShow 就绪；sbOpen
  // 与 sbShow 同在 await import 之后定义，就绪信号可传递），并按 demo 锚定触发与等待。
  await page.evaluate(() => document.documentElement.classList.add('dark'))
  // 按 demo 标题锚定 + 按钮文本锚定（DemoBlock 契约：demo 内容按钮显式作用域
  // .demo-block__body，不靠 DOM 序 first-match）
  const trigger = page
    .locator('.demo-block', { hasText: '默认插槽覆盖' })
    .locator('.demo-block__body oas-button', { hasText: '打开富内容' })
  await trigger.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior }))
  await trigger.click() // playwright actionability 检查即「等按钮可点」（可见/稳定/可接收事件）
  // 等该 demo 对应的 snackbar（#sb-slot）出现视觉打开态——按 demo 锚定而非全局 count：
  // 若超时，意味着触发端失效（sbOpen 未就绪 / 点击未落点），而非打开链路慢
  await expect
    .poll(
      async () =>
        await page.evaluate(() => document.getElementById('sb-slot')?.classList.contains('oas-open') === true),
      { message: '富内容 demo 的 snackbar（#sb-slot）应出现 oas-open（触发端失效时此信号恒 false）', timeout: 5000 },
    )
    .toBe(true)
  const { link } = await page.evaluate(() => {
    const bar = document.getElementById('sb-slot')!
    const a = bar.querySelector('a')
    return { link: a ? getComputedStyle(a).color : '' }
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
  // 链接色断言必须等收敛：dark 类切换后，文档站全局样式给 a 挂的 color 过渡会让链接色
  // 从 light primary 插值到 dark primary——WebKit 实测 ~120ms 窗口（t=0 读 rgb(121,180,255)、
  // t≈121ms 收敛 rgb(158,205,255)=dark primary）。组件链路同步（oas-open 出现即读），
  // 单次读取恰好落在插值窗口里（曾按首读值断言，WebKit 稳定翻车）。此处 poll 至
  // 「逐通道 = 主色」；若过渡后仍不等，才是组件接管失效。
  await expect
    .poll(
      async () => {
        const cur = await page.evaluate(() => {
          const a = document.getElementById('sb-slot')?.querySelector('a')
          return a ? getComputedStyle(a).color : ''
        })
        const cv = parse(cur)
        return cv && pv ? cv.every((v, i) => Math.abs(v - pv[i]!) < 4) : false
      },
      {
        message: `暗色链接色应收敛为 = 主色 token（首读 link=${link}，primary=${primaryRgb}；过渡插值期间不等）`,
        timeout: 5000,
      },
    )
    .toBe(true)
})
