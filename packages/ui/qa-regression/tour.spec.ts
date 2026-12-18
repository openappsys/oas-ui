// 复核回归：tour——历史缺陷固化断言。

import { test, expect } from '@playwright/test'
import { lockInPlacePortal } from './helpers'

// 遗留流程套件锁定原位路径；默认 portal 行为见 overlay-default-portal.spec.ts
test.beforeEach(async ({ page }) => {
  await lockInPlacePortal(page)
})

test('tour-basic 2 步流程：点下一步高亮移到区域二 + 按钮变完成 + 不消失，点完成才关闭', async ({ page }) => {
  await page.goto('/components/tour.html', { waitUntil: 'networkidle' })
  await page.waitForSelector('#tour-basic', { state: 'attached', timeout: 15000 })
  await page.waitForFunction(() => document.querySelector('#tour-basic')?.shadowRoot != null, {
    timeout: 15000,
  })
  const step = async () =>
    page.evaluate(() => {
      const host = document.querySelector('#tour-basic')!
      const sr = host.shadowRoot!
      const hl = sr.querySelector('.highlight, [part=highlight]') as HTMLElement | null
      const popup = sr.querySelector('.popup, [part=popup]')
      const hlR = hl?.getBoundingClientRect()
      const b1 = document.querySelector('#tour-b1')?.getBoundingClientRect()
      const b2 = document.querySelector('#tour-b2')?.getBoundingClientRect()
      const near = (a: any, b: any) => a && b && Math.abs(a.x - b.x) < 10 && Math.abs(a.y - b.y) < 10
      return {
        open: host.hasAttribute('open'),
        current: host.getAttribute('current'),
        onB1: near(hlR, b1),
        onB2: near(hlR, b2),
        popupText: popup ? popup.textContent!.replace(/\s+/g, ' ').slice(0, 30) : null,
        btnText: (sr.querySelector('[part=next]') as HTMLElement)?.textContent?.trim(),
      }
    })
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('oas-button')].find((x) => /开始引导/.test(x.textContent))!
    ;(btn as HTMLElement).click()
  })
  // 打开+定位完成的真实信号：open 且高亮已落在区域一（即 s1 断言条件本身）
  await expect
    .poll(async () => {
      const s = await step()
      return s.open && s.onB1
    })
    .toBe(true)
  const s1 = await step()
  expect(s1.open, '打开后 open').toBe(true)
  expect(s1.onB1, 'step1 高亮在区域一').toBe(true)
  // 点下一步
  await page.evaluate(() =>
    (document.querySelector('#tour-basic')!.shadowRoot!.querySelector('[part=next]') as HTMLElement).click(),
  )
  // 步进完成的真实信号：current=1 且高亮已落到区域二（即 s2 断言条件本身）
  await expect
    .poll(async () => {
      const s = await step()
      return s.current === '1' && s.onB2
    })
    .toBe(true)
  const s2 = await step()
  expect(s2.open, '点下一步后不应消失').toBe(true)
  expect(s2.current, '应推进到第 2 步').toBe('1')
  expect(s2.onB2, '点下一步后高亮应移到区域二').toBe(true)
  expect(s2.onB1, '不应还停留在区域一').toBe(false)
  expect(s2.btnText, '最后一步按钮应变「完成」').toBe('完成')
  // 点完成才关闭
  await page.evaluate(() =>
    (document.querySelector('#tour-basic')!.shadowRoot!.querySelector('[part=next]') as HTMLElement).click(),
  )
  // 关闭完成的真实信号：open 属性移除
  await expect.poll(() => page.evaluate(() => !document.querySelector('#tour-basic')!.hasAttribute('open'))).toBe(true)
  const s3 = await step()
  expect(s3.open, '点完成后才关闭').toBe(false)
})

// —— 缺陷回归：tour 弹窗 pointer-events:none 致点击穿透遮罩误关（实测：点弹窗任意位置消失） ——
// 曾现缺陷：.overlay 是 pointer-events:none，.popup 未补 auto 继承 none → 整个弹窗点击透明，
// 真实鼠标点击穿透到下层遮罩（pointer-events:auto）触发 onMaskClick 关闭。
// 元素级 .click() 跳过命中测试会造成假通过——必须用真实鼠标点击（page.mouse，带命中测试）验证。
test('tour 弹窗可交互：真实鼠标点击弹窗内部不关闭（pointer-events 修复回归）', async ({ page }) => {
  await page.goto('/components/tour.html', { waitUntil: 'networkidle' })
  // tour 宿主关闭态零尺寸（overlay/popup display:none），up() 的 visible 判定不适用——用 attached + shadowRoot
  await page.waitForSelector('#tour-basic', { state: 'attached', timeout: 15000 })
  await page.waitForFunction(() => document.querySelector('#tour-basic')?.shadowRoot != null, {
    timeout: 15000,
  })
  await page.evaluate(() => {
    ;[...document.querySelectorAll<HTMLElement>('oas-button')].find((x) => /开始引导/.test(x.textContent))!.click()
  })
  // 弹窗渲染完成的真实信号：popup 有非零尺寸（可点中心坐标）
  await expect
    .poll(() =>
      page.evaluate(() => {
        const p = document.querySelector('#tour-basic')!.shadowRoot!.querySelector('.popup') as HTMLElement | null
        if (!p) return false
        const r = p.getBoundingClientRect()
        return r.width > 0 && r.height > 0
      }),
    )
    .toBe(true)
  const center = await page.evaluate(() => {
    const r = document.querySelector('#tour-basic')!.shadowRoot!.querySelector('.popup')!.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })
  // 真实鼠标点击弹窗中心（带 pointerdown + 命中测试）
  await page.mouse.click(center.x, center.y)
  // 命中测试结果（若缺陷复发的遮罩误关）同步生效，立即读取
  const open = await page.evaluate(() => document.querySelector('#tour-basic')!.hasAttribute('open'))
  expect(open, '真实点击弹窗内部不应关闭（pointer-events 须为 auto）').toBe(true)
})

// —— 缺陷回归：tour append-to portal host display:none 致浮层 0×0 不可见（实测：点了没反应） ——
// 曾现缺陷：ensurePortal 镜像 data-open 属性，但共享 STYLE 的 :host([open]) 显示门控只认 open
// 属性——portal host（普通 div，只有 data-open）不命中 → display:none，浮层全 0×0 不可见。
// 修复：host 显示规则同时认 [open] 与 [data-open]。
test('tour append-to=body：portal host 显示 + 弹窗非零尺寸 + 高亮框住挂载目标', async ({ page }) => {
  await page.goto('/components/tour.html', { waitUntil: 'networkidle' })
  await page.waitForSelector('#tour-portal', { state: 'attached', timeout: 15000 })
  await page.waitForFunction(() => document.querySelector('#tour-portal')?.shadowRoot != null, {
    timeout: 15000,
  })
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll<HTMLElement>('oas-button')].find((x) =>
      /append-to body/.test(x.textContent),
    )!
    btn.scrollIntoView({ block: 'center' })
    btn.click()
  })
  // portal 弹窗就绪的真实信号：portal host 显示、弹窗非零、高亮框住目标（即末段断言条件本身）。
  // 断言直接吃「轮询成功那一轮的快照」——不再 poll 后再读一次：两次读取之间浮层仍在定位/滚动收敛，
  // 旧写法给了终态断言一个竞态窗口（本地 webkit 实抓到 flaky）。
  const holder: {
    snap: { hostDisplay: string; popupW: number; popupH: number; hlOnTarget: boolean } | null
  } = { snap: null }
  await expect
    .poll(
      async () => {
        const snap = await page.evaluate(() => {
          const ph = [...document.body.children].find((c) => c.shadowRoot && c.shadowRoot.querySelector('.popup'))
          if (!ph) return null
          const sr = ph.shadowRoot!
          const popup = sr.querySelector('.popup') as HTMLElement
          const hl = sr.querySelector('.highlight') as HTMLElement | null
          const target = document.querySelector('#tour-pp1')
          if (!popup || !target) return null
          const pr = popup.getBoundingClientRect()
          const hr = hl?.getBoundingClientRect()
          const tr = target.getBoundingClientRect()
          return {
            hostDisplay: getComputedStyle(ph).display,
            popupW: pr.width,
            popupH: pr.height,
            hlOnTarget: !!hr && Math.abs(hr.x - tr.x) < 12 && Math.abs(hr.y - tr.y) < 12,
          }
        })
        holder.snap = snap
        return !!snap && snap.hostDisplay !== 'none' && snap.popupW > 50 && snap.popupH > 20 && snap.hlOnTarget
      },
      { timeout: 10000 },
    )
    .toBe(true)
  const r = holder.snap!
  expect(r.hostDisplay, 'portal host 应显示').not.toBe('none')
  expect(r.popupW, '弹窗应有宽度').toBeGreaterThan(50)
  expect(r.popupH, '弹窗应有高度').toBeGreaterThan(20)
  expect(r.hlOnTarget, '高亮应框住挂载目标').toBe(true)
})

// —— 缺陷回归：tour typewriter 布尔属性误判致打字机不生效（实测：没看到逐字效果） ——
// 曾现缺陷：typewriter 是 opt-in 布尔属性，getAttribute 对无值布尔返回 ''，检查
// getAttr('typewriter')!=='true' 把布尔写法误判为关（''!=='true' → 跳过打字机全量赋值）。
// 修复：改 hasAttr + getAttr(...)!=='false' 判定。
test('tour typewriter：描述逐字增长（非一次性全显示）', async ({ page }) => {
  await page.goto('/components/tour.html', { waitUntil: 'networkidle' })
  await page.waitForSelector('#tour-tw', { state: 'attached', timeout: 15000 })
  await page.waitForFunction(() => document.querySelector('#tour-tw')?.shadowRoot != null, {
    timeout: 15000,
  })
  const samples = await page.evaluate(async () => {
    const btn = [...document.querySelectorAll<HTMLElement>('oas-button')].find(
      (x) => /开始引导/.test(x.textContent) && x.closest('.demo-block')?.textContent.includes('打字机动画'),
    )!
    const host = document.querySelector('#tour-tw')!
    btn.scrollIntoView({ block: 'center' })
    btn.click()
    const desc = () => host.shadowRoot!.querySelector('[part="desc"]')!.textContent ?? ''
    const out: number[] = []
    // 采样改为「等到增长」而非固定 150ms×5：满负载下打字机首字可能晚于固定窗口，
    // 旧写法会采到全 0（或被压成一次到位）而假红。语义仍是「长度随时间递增」。
    const deadline = performance.now() + 5000
    while (performance.now() < deadline) {
      const n = desc().length
      if (out.at(-1) !== n) out.push(n)
      if (out.length >= 2 && (out.at(-1) ?? 0) > (out[0] ?? 0)) break
      await new Promise((r) => setTimeout(r, 100))
    }
    // 收尾再采一次：确认增长已落定（避免把抖动当增长）
    await new Promise((r) => setTimeout(r, 200))
    out.push(desc().length)
    return out
  })
  // 逐字增长：长度应随时间递增（非一开始就满长）
  expect(samples[0]!, '初始应未显示完整').toBeLessThan(samples[samples.length - 1]!)
  const increasing = samples.every((v, i) => i === 0 || v >= (samples[i - 1] ?? 0))
  expect(increasing, '描述长度应单调递增（逐字出现）').toBe(true)
})

// —— 缺陷回归：tour 首次打开目标在视口外时弹窗闪现错位 ——
// 曾现缺陷：目标初始在视口外，position() 按错位目标位置算「安全兜底位」显示弹窗，
// scrollToTarget 平滑滚动期间弹窗卡在错位处（长滚动时明显），滚动末尾才跳正——「首次点击错位」。
// 修复：目标需滚动进视口时弹窗进入「定位待定」（opacity 0 隐藏），scrollend/定位正确后显示。
test('tour 目标在视口外首次打开：滚动期间弹窗隐藏（不闪现错位），滚动停止后正确显示', async ({ page }) => {
  await page.goto('/components/tour.html', { waitUntil: 'networkidle' })
  await page.waitForSelector('#tour-interact', { state: 'attached', timeout: 15000 })
  await page.waitForFunction(() => document.querySelector('#tour-interact')?.shadowRoot != null, {
    timeout: 15000,
  })
  await page.evaluate(() => window.scrollTo(0, 0))
  // 回顶完成的真实信号：scrollY 归零（采样起点必须静止，否则把回顶帧混入滚动帧分析）
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
  // rAF 逐帧采样整个「打开 + 滚动 + 落定」过程（先开采样再点击，覆盖零死角）——
  // 不定长定时器采样（旧实现 150ms×12）在滚动动画存在的断续窗口里会漏帧
  const samples = await page.evaluate(async () => {
    const host = document.querySelector('#tour-interact')!
    const popup = host.shadowRoot!.querySelector('.popup') as HTMLElement
    const out: Array<{
      scrollY: number
      pending: boolean
      opacity: number
      placement: string | null
    }> = []
    let running = true
    const tick = () => {
      if (!running) return
      out.push({
        scrollY: Math.round(window.scrollY),
        pending: popup.classList.contains('oas-tour-pending'),
        opacity: parseFloat(getComputedStyle(popup).opacity),
        placement: popup.getAttribute('data-placement'),
      })
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
    const btn = [...document.querySelectorAll<HTMLElement>('oas-button')].find(
      (x) => x.textContent.trim() === '高亮区可交互',
    )!
    btn.click()
    await new Promise((r) => setTimeout(r, 2500))
    running = false
    return out
  })

  // 不变量断言（环境自适应）：弹窗绝不在「滚动途中」以错位位置可见。
  // headless Chromium 把 behavior:'smooth' 瞬跳（无中间帧，pending 窗口合法塌缩——
  // 瞬跳后 position() 同任务内按最终几何计算，本无错位风险）；有动画帧的环境则必须
  // 全程 pending 隐藏。两种形态都满足「不在错位处闪现」这个真不变量。
  const scrollFrames = samples.filter((s, i) => i > 0 && s.scrollY !== samples[i - 1]!.scrollY)
  const animated = scrollFrames.length > 0
  if (animated) {
    // 滚动有动画帧：途中每帧弹窗都必须隐藏（pending 或近透明）
    const midScroll = samples.filter((s, i) => {
      if (i === 0) return false
      const prev = samples[i - 1]!
      const moving =
        s.scrollY !== prev.scrollY || (s.scrollY !== samples.at(-1)!.scrollY && s.scrollY !== samples[0]!.scrollY)
      return moving && s.scrollY !== samples.at(-1)!.scrollY
    })
    // 中间帧数只作「确实观察到动画滚动」的前置信号：CI 满负载下 rAF 采样可能稀到只命中一个
    // 中间位置（采样稀疏 ≠ 无动画）；真不变量是下方「每个被采到的中间帧都隐藏」。
    expect(
      new Set(midScroll.map((s) => s.scrollY)).size,
      '平滑滚动期间应至少观察到一个中间滚动位置（帧数随浏览器滚动实现与采样疏密不同）',
    ).toBeGreaterThanOrEqual(1)
    for (const s of midScroll) {
      expect(s.pending || s.opacity < 0.1, `滚动途中帧（scrollY=${s.scrollY}）弹窗应隐藏（pending 或近透明）`).toBe(
        true,
      )
    }
  }
  // 终态断言（两种形态都必须满足）：滚动停止后弹窗正确显示
  const settled = samples[samples.length - 1]!
  expect(settled.opacity, '滚动停止后弹窗显示').toBe(1)
  expect(settled.placement, '滚动停止后 placement 已设').toBe('bottom')
  expect(settled.pending, '滚动停止后不再待定').toBe(false)
})

// —— 缺陷回归：oas-splitter + sidebar 拖拽调宽（实测真缺陷） ——
// 曾现缺陷：demo 用内联 style="--oas-sidebar-width: 100%" 想让 sidebar 填满 splitter 左面板，
// 但 sidebar update() 在无 width 属性时会 removeProperty('--oas-sidebar-width')——内联变量被清、
// sidebar 回落 220px 固定宽，被 22% 窄面板遮住（宽度不随拖拽变化）。修复：demo 改用 width="100%"
// 属性（update 保留并写入）。本断言真实拖拽分割条，验证 sidebar 宽度实时跟随面板变化。

// 移动端专项：coarse 下关闭钮（整钮 44px 方块）与步骤钮最小高度 ≥44px（触控目标抬升）
test('tour 移动端：coarse 下关闭钮/步骤钮触控 ≥44px', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true })
  const page = await ctx.newPage()
  await lockInPlacePortal(page)
  try {
    await page.goto('/components/tour.html', { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => customElements.get('oas-tour') != null, null, { timeout: 15000 })
    const r = await page.evaluate(async () => {
      const target = document.createElement('div')
      target.id = 'qa-tour-target'
      target.style.cssText = 'width:120px;height:40px;margin:120px 0 0 20px'
      document.body.appendChild(target)
      const el = document.createElement('oas-tour')
      el.setAttribute('steps', JSON.stringify([{ selector: '#qa-tour-target', title: '引导', description: '描述' }]))
      el.setAttribute('open', '')
      document.body.appendChild(el)
      await new Promise((res) => setTimeout(res, 300))
      const root = el.shadowRoot!
      const close = root.querySelector<HTMLElement>('[part="close"]')!
      const next = root.querySelector<HTMLElement>('[part="next"]')!
      const out = {
        closeBox: close.getBoundingClientRect().height,
        nextMin: parseFloat(getComputedStyle(next).minHeight),
      }
      el.remove()
      target.remove()
      return out
    })
    expect(r.closeBox, '关闭钮 coarse 下应为 ≥44px 触控方块').toBeGreaterThanOrEqual(44)
    expect(r.nextMin, '步骤钮 coarse 下最小高度 ≥44px').toBeGreaterThanOrEqual(44)
  } finally {
    await ctx.close()
  }
})
