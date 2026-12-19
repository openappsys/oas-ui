import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'

// Real-browser scale/performance/lifecycle regression.
// Thresholds are intentionally generous (headless CI / hardware variance), but
// they catch full-table rendering, per-scroll rect scans, and SPA listener leaks.

function collectErrors(page: Page): string[] {
  const out: string[] = []
  page.on('pageerror', (e) => out.push(`pageerror: ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error' || (m.type() === 'warning' && /^\[oas-/.test(m.text()))) {
      out.push(`${m.type()}: ${m.text()}`)
    }
  })
  return out
}

function p95(values: number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)]!
}

// 滚动帧采样口径（2026-12 修订）：
// 旧口径用「写 scrollTop → 下一 rAF」的墙钟间隔做 p95，会把宿主 CPU 抢占/调度挂起的空闲
// 时间也计入帧耗（实测满负载下零组件工作的空闲 rAF 间隔中位数就达 126ms，WebKit CI
// 偶发 p95 244ms/80ms 同源）；且 rAF 间隔只有 20 个样本时 p95 恰为次大值，两个调度尖峰即越界。
// 新口径只累计滚动帧内**组件实际执行的主线程工作量**：scroll/scrollend 监听、rAF 回调、
// IntersectionObserver/ResizeObserver 回调的同步耗时，以及紧随回调后的强制样式布局耗时；
// 不把等待显示帧边界/宿主调度的空闲墙钟间隔计入。采样值再加一个显示帧节拍
// （FRAME_CADENCE_MS），与旧口径「一帧间隔」同量纲（健康环境约 17~26ms，与原实测 16~32ms 相当，
// 不放松预算）；每步取 MEASURE_ROUNDS 轮最小值以剔除单次 OS 抢占（持续卡顿每轮都在，不会被抹掉）。
// 口径边界：每步 3 轮取 min 可剔除单次 OS 调度抢占；持续性每步回归（真实全量重渲染/逐帧
// 布局抖动）必被检出，但对低占空比（<50%）的间歇性偶发卡顿可能因 3 轮未全命中而被滤除——
// 这是为排除宿主调度噪声所接受的口径边界。
// 预算阈值（table 120/250、message-scroller 80/120）保持原值不变。
const FRAME_CADENCE_MS = 1000 / 60
const MEASURE_ROUNDS = 3

interface ScrollWorkProbe {
  begin(root: Element): void
  end(): number
  ownRaf(): Promise<void>
  restore(): void
}

/** 帧工作预算断言（生产用例与采样器自测共用同一口径） */
function expectFrameBudget(p95Ms: number, budgetMs: number, label: string): void {
  expect(p95Ms, label).toBeLessThan(budgetMs)
}

/**
 * 在页面内安装滚动帧工作探针（页面侧序列化执行，不依赖模块作用域）。
 * 必须在被测组件创建/挂载前安装，才能包住其注册的 scroll 监听与回调。
 */
function installScrollWorkProbe(): void {
  const origRaf = window.requestAnimationFrame.bind(window)
  const origAdd = EventTarget.prototype.addEventListener
  const origRemove = EventTarget.prototype.removeEventListener
  const state: { active: boolean; work: number; root: Element | null } = { active: false, work: 0, root: null }
  const now = (): number => performance.now()
  const forceLayout = (): void => {
    const root = state.root
    if (!root) return
    const t0 = now()
    // 读取布局属性触发同步样式重算 + 布局，把组件 DOM 变更的渲染代价计入本帧工作
    void root.getBoundingClientRect()
    void (root as HTMLElement).scrollHeight
    state.work += now() - t0
  }
  const wrapListener = (listener: EventListenerOrEventListenerObject): EventListener => {
    if (typeof listener === 'function') {
      const fn = listener
      return function (this: EventTarget, ev: Event): void {
        if (!state.active) return fn.call(this, ev)
        const t0 = now()
        try {
          fn.call(this, ev)
        } finally {
          state.work += now() - t0
          forceLayout()
        }
      }
    }
    if (listener && typeof listener.handleEvent === 'function') {
      const obj = listener
      return {
        handleEvent(ev: Event): void {
          if (!state.active) return obj.handleEvent(ev)
          const t0 = now()
          try {
            obj.handleEvent(ev)
          } finally {
            state.work += now() - t0
            forceLayout()
          }
        },
      } as unknown as EventListener
    }
    return listener as unknown as EventListener
  }
  const wrappedMap = new WeakMap<EventListenerOrEventListenerObject, EventListener>()
  const getWrapped = (listener: EventListenerOrEventListenerObject): EventListener => {
    let wrapped = wrappedMap.get(listener)
    if (!wrapped) {
      wrapped = wrapListener(listener)
      wrappedMap.set(listener, wrapped)
    }
    return wrapped
  }
  EventTarget.prototype.addEventListener = function (
    this: EventTarget,
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | AddEventListenerOptions,
  ) {
    if ((type === 'scroll' || type === 'scrollend') && listener) {
      return origAdd.call(this, type, getWrapped(listener), options)
    }
    return origAdd.call(this, type, listener, options)
  } as typeof EventTarget.prototype.addEventListener
  EventTarget.prototype.removeEventListener = function (
    this: EventTarget,
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | EventListenerOptions,
  ) {
    if ((type === 'scroll' || type === 'scrollend') && listener) {
      return origRemove.call(this, type, wrappedMap.get(listener) ?? listener, options)
    }
    return origRemove.call(this, type, listener, options)
  } as typeof EventTarget.prototype.removeEventListener

  const origIO = window.IntersectionObserver
  if (origIO) {
    class PatchedIO extends origIO {
      constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
        super((entries, observer) => {
          if (!state.active) {
            callback(entries, observer)
            return
          }
          const t0 = now()
          try {
            callback(entries, observer)
          } finally {
            state.work += now() - t0
            forceLayout()
          }
        }, options)
      }
    }
    window.IntersectionObserver = PatchedIO as unknown as typeof IntersectionObserver
  }
  const origRO = window.ResizeObserver
  if (origRO) {
    class PatchedRO extends origRO {
      constructor(callback: ResizeObserverCallback) {
        super((entries, observer) => {
          if (!state.active) {
            callback(entries, observer)
            return
          }
          const t0 = now()
          try {
            callback(entries, observer)
          } finally {
            state.work += now() - t0
            forceLayout()
          }
        })
      }
    }
    window.ResizeObserver = PatchedRO as unknown as typeof ResizeObserver
  }
  window.requestAnimationFrame = (cb: FrameRequestCallback): number =>
    origRaf((ts: number) => {
      if (!state.active) {
        cb(ts)
        return
      }
      const t0 = now()
      try {
        cb(ts)
      } finally {
        state.work += now() - t0
        forceLayout()
      }
    })
  const probe: ScrollWorkProbe = {
    begin(root: Element): void {
      state.work = 0
      state.root = root
      state.active = true
    },
    end(): number {
      state.active = false
      const work = state.work
      state.work = 0
      return work
    },
    ownRaf(): Promise<void> {
      return new Promise<void>((resolve) => {
        origRaf(() => resolve())
      })
    },
    restore(): void {
      state.active = false
      window.requestAnimationFrame = origRaf
      EventTarget.prototype.addEventListener = origAdd
      EventTarget.prototype.removeEventListener = origRemove
      if (origIO) window.IntersectionObserver = origIO
      if (origRO) window.ResizeObserver = origRO
    },
  }
  ;(window as unknown as { __oasScalePerfProbe: ScrollWorkProbe }).__oasScalePerfProbe = probe
}

test('table 10万行：真实浏览器首渲染、滚动帧与 DOM 上界', async ({ page, browserName }) => {
  const errors = collectErrors(page)
  await page.goto('/components/table.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => customElements.get('oas-table') != null, null, { timeout: 15000 })
  await page.evaluate(installScrollWorkProbe)

  const result = await page.evaluate(
    async ({ rounds }) => {
      const probe = (window as unknown as { __oasScalePerfProbe: ScrollWorkProbe }).__oasScalePerfProbe
      const raf = (): Promise<void> => probe.ownRaf()
      // 页面稳定后再量：load / 字体 / 首屏水合与首帧布局落定，避免启动边界帧混入
      if (document.readyState !== 'complete') {
        await new Promise<void>((resolve) => window.addEventListener('load', () => resolve(), { once: true }))
      }
      await document.fonts?.ready
      await new Promise<void>((resolve) => setTimeout(resolve, 0))
      for (let i = 0; i < 4; i++) await raf()

      const ROWS = 100_000
      const COLS = 6
      const el = document.createElement('oas-table') as HTMLElement & {
        columns: unknown
        data: unknown
        shadowRoot: ShadowRoot
      }
      el.id = 'qa-scale-perf-table'
      el.style.cssText = 'position:fixed;left:-10000px;top:0;width:900px'
      el.setAttribute('height', '320')
      el.setAttribute('row-height', '36')
      document.body.append(el)

      const columns = Array.from({ length: COLS }, (_, i) => ({
        key: `c${i}`,
        title: `C${i}`,
        width: 120,
      }))
      const data = Array.from({ length: ROWS }, (_, r) =>
        Object.fromEntries(Array.from({ length: COLS }, (_, c) => [`c${c}`, `r${r}c${c}`])),
      )

      const t0 = performance.now()
      el.columns = columns
      el.data = data
      for (let i = 0; i < 120; i++) {
        await raf()
        if (el.shadowRoot.querySelectorAll('tbody tr').length > 0) break
      }
      const buildMs = performance.now() - t0
      // 首窗渲染收尾帧（rAF 追加/布局）落定后再开始滚动采样
      for (let i = 0; i < 3; i++) await raf()

      const sr = el.shadowRoot
      const scroll = sr.querySelector<HTMLElement>('.table-scroll')!
      const rowCount = (): number => sr.querySelectorAll('tbody tr').length
      const beforeRows = rowCount()
      const maxScroll = Math.max(0, scroll.scrollHeight - scroll.clientHeight)
      const roundSamples: number[][] = []
      try {
        for (let round = 0; round < rounds; round++) {
          if (round > 0) {
            scroll.scrollTop = 0
            for (let k = 0; k < 3; k++) await raf()
          }
          const samples: number[] = []
          for (let i = 1; i <= 20; i++) {
            probe.begin(scroll)
            scroll.scrollTop = (maxScroll * i) / 20
            // 等 3 个显示帧：覆盖浏览器 scroll 事件派发 → 组件 rAF 反应帧 → 反应收尾；
            // 探针只累计这些帧内组件实际执行的回调 + 同步布局工作量，等待帧的空闲间隔不计。
            await raf()
            await raf()
            await raf()
            samples.push(probe.end())
          }
          roundSamples.push(samples)
        }
        // 每步取多轮最小值：剔除单次宿主调度抢占造成的偶发墙钟尖峰；持续卡顿每轮都在
        const workFrames = roundSamples[0]!.map((_, i) => Math.min(...roundSamples.map((s) => s[i]!)))
        await raf()
        await raf()
        const afterRows = rowCount()
        return {
          buildMs,
          beforeRows,
          afterRows,
          maxScroll,
          workFrames,
          shadowNodes: sr.querySelectorAll('*').length,
        }
      } finally {
        // 先移除元素（组件 disconnectedCallback 在 patched removeEventListener 下正确解绑 wrapped 监听），
        // 再还原原型方法，避免同页复用探针时的监听残留
        el.remove()
        probe.restore()
      }
    },
    { rounds: MEASURE_ROUNDS },
  )

  const isFirefox = browserName === 'firefox'
  const buildBudget = isFirefox ? 15_000 : 8_000
  const frameBudget = isFirefox ? 250 : 120
  // 帧工作 + 一个显示帧节拍：与旧口径「写滚动 → 下一 rAF」同量纲，只剔除宿主调度空闲等待
  const frames = result.workFrames.map((w) => w + FRAME_CADENCE_MS)
  const frameP95 = p95(frames)
  console.log(
    `[scale-perf] table 100k build=${result.buildMs.toFixed(0)}ms p95=${frameP95.toFixed(1)}ms (work p95=${p95(result.workFrames).toFixed(1)}ms) rows=${result.beforeRows}/${result.afterRows} nodes=${result.shadowNodes}`,
  )

  expect(result.buildMs, '100k 行首渲染不得退化为全量长任务').toBeLessThan(buildBudget)
  expect(result.beforeRows, '初始只能渲染可视窗口行').toBeLessThan(200)
  expect(result.afterRows, '滚动后仍只能渲染可视窗口行').toBeLessThan(200)
  expectFrameBudget(frameP95, frameBudget, '滚动帧 p95 超预算')
  expect(errors, 'console/page error').toEqual([])
})

test('message-scroller 500 行 track-visible：IO 驱动 data-visible + 滚动帧预算', async ({ page, browserName }) => {
  const errors = collectErrors(page)
  await page.goto('/components/message-scroller.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => customElements.get('oas-message-scroller') != null, null, { timeout: 15000 })
  await page.evaluate(installScrollWorkProbe)

  const result = await page.evaluate(
    async ({ rounds }) => {
      const probe = (window as unknown as { __oasScalePerfProbe: ScrollWorkProbe }).__oasScalePerfProbe
      const raf = (): Promise<void> => probe.ownRaf()
      if (document.readyState !== 'complete') {
        await new Promise<void>((resolve) => window.addEventListener('load', () => resolve(), { once: true }))
      }
      await document.fonts?.ready
      await new Promise<void>((resolve) => setTimeout(resolve, 0))
      for (let i = 0; i < 4; i++) await raf()

      const ROWS = 500
      const el = document.createElement('oas-message-scroller') as HTMLElement & {
        visibleMessageIds: string[]
        currentAnchorId: string | null
        shadowRoot: ShadowRoot
      }
      el.id = 'qa-scale-perf-msc'
      el.style.cssText = 'position:fixed;left:-10000px;top:0;width:400px;height:300px'
      el.setAttribute('track-visible', '')
      el.setAttribute('default-position', 'start')
      for (let i = 0; i < ROWS; i++) {
        const row = document.createElement('div')
        row.setAttribute('message-id', `m${i}`)
        row.textContent = `message ${i}`
        row.style.cssText = 'height:28px;box-sizing:border-box'
        el.append(row)
      }
      let events = 0
      el.addEventListener('oas-visible-change', () => events++)
      document.body.append(el)

      const vp = el.shadowRoot.querySelector<HTMLElement>('.viewport')!
      for (let i = 0; i < 60; i++) {
        await raf()
        if (el.querySelectorAll('[message-id][data-visible]').length > 0) break
      }
      const initialVisible = el.querySelectorAll('[message-id][data-visible]').length
      const maxScroll = Math.max(0, vp.scrollHeight - vp.clientHeight)
      const roundSamples: number[][] = []
      const roundEmitted: number[] = []
      const roundEvents: number[] = []
      try {
        for (let round = 0; round < rounds; round++) {
          if (round > 0) {
            vp.scrollTop = 0
            vp.dispatchEvent(new Event('scroll'))
            for (let k = 0; k < 3; k++) await raf()
          }
          const eventsAtRoundStart = events
          const samples: number[] = []
          let emitted = 0
          for (let i = 1; i <= 20; i++) {
            const beforeEvents = events
            probe.begin(vp)
            vp.scrollTop = (maxScroll * i) / 20
            vp.dispatchEvent(new Event('scroll'))
            await raf()
            // 可见性事件由 IO 回调异步驱动：等本次跨越落地再进下一步——否则高负载下相邻两次
            // 滚动会合并为一次 IO 观察，事件数少 1（全量 e2e 实测 19 vs 20 的 flake 根因）。
            // 帧预算只累计等待期间组件实际执行的工作（滚动监听 / rAF / IO 回调 + 同步布局），
            // 等待显示帧的空闲墙钟间隔不计入。若某步真未派发事件，emitted 计数按实数失败。
            for (let k = 0; k < 60 && events === beforeEvents; k++) await raf()
            if (events > beforeEvents) emitted++
            samples.push(probe.end())
          }
          roundSamples.push(samples)
          roundEmitted.push(emitted)
          roundEvents.push(events - eventsAtRoundStart)
        }
        const workFrames = roundSamples[0]!.map((_, i) => Math.min(...roundSamples.map((s) => s[i]!)))
        await raf()
        await raf()
        return {
          initialVisible,
          afterVisible: el.querySelectorAll('[message-id][data-visible]').length,
          visibleIds: el.visibleMessageIds.length,
          anchor: el.currentAnchorId,
          events,
          round0Events: roundEvents[0]!,
          emittedSteps: Math.min(...roundEmitted),
          workFrames,
          total: el.querySelectorAll('[message-id]').length,
        }
      } finally {
        // 先移除元素（组件 disconnectedCallback 在 patched removeEventListener 下正确解绑 wrapped 监听），
        // 再还原原型方法，避免同页复用探针时的监听残留
        el.remove()
        probe.restore()
      }
    },
    { rounds: MEASURE_ROUNDS },
  )

  const isFirefox = browserName === 'firefox'
  const frames = result.workFrames.map((w) => w + FRAME_CADENCE_MS)
  const frameP95 = p95(frames)
  console.log(
    `[scale-perf] message-scroller 500 rows visible=${result.initialVisible}/${result.afterVisible} ids=${result.visibleIds} events=${result.events} emitted=${result.emittedSteps} p95=${frameP95.toFixed(1)}ms (work p95=${p95(result.workFrames).toFixed(1)}ms)`,
  )

  expect(result.initialVisible, 'IO 初始应标记可见消息').toBe(7)
  expect(result.afterVisible, '滚动后仍应有可见消息').toBe(7)
  expect(result.afterVisible, '可见消息数不得退化为全量').toBeLessThan(result.total)
  expect(result.visibleIds, 'visibleMessageIds 应可从 IO 快照读取').toBe(7)
  expect(result.round0Events, '滚动跨越可见边界应派发 oas-visible-change').toBe(20)
  expect(result.emittedSteps, '每一轮滚动跨越可见边界都应派发 oas-visible-change').toBe(20)
  expectFrameBudget(frameP95, isFirefox ? 120 : 80, 'track-visible 滚动帧 p95 超预算')
  expect(errors, 'console/page error').toEqual([])
})

test('滚动帧采样器自测：scroll 监听 / rAF / IO 回调注入 50ms 同步忙等必须被帧工作采样计入（真实卡顿必红）', async ({
  page,
}) => {
  // 自测不依赖组件，用空白页排除文档站 demo 回调噪声，保证基线确定
  await page.goto('about:blank')
  await page.evaluate(installScrollWorkProbe)

  const result = await page.evaluate(
    async ({ rounds }) => {
      const probe = (window as unknown as { __oasScalePerfProbe: ScrollWorkProbe }).__oasScalePerfProbe
      const raf = (): Promise<void> => probe.ownRaf()
      if (document.readyState !== 'complete') {
        await new Promise<void>((resolve) => window.addEventListener('load', () => resolve(), { once: true }))
      }
      await document.fonts?.ready
      await new Promise<void>((resolve) => setTimeout(resolve, 0))
      for (let i = 0; i < 4; i++) await raf()

      const box = document.createElement('div')
      box.style.cssText = 'position:fixed;left:-10000px;top:0;width:400px;height:300px;overflow:auto'
      const inner = document.createElement('div')
      inner.style.cssText = 'height:14000px'
      box.append(inner)
      document.body.append(box)
      const maxScroll = 14000 - 300

      const busyWait = (ms: number): void => {
        if (ms <= 0) return
        const end = performance.now() + ms
        while (performance.now() < end) {
          // 同步忙等占满主线程
        }
      }
      const measure = async (channel: 'none' | 'scroll' | 'raf' | 'io', jankMs: number): Promise<number[]> => {
        const jankListener = (): void => busyWait(jankMs)
        if (channel === 'scroll' && jankMs > 0) box.addEventListener('scroll', jankListener)
        const roundSamples: number[][] = []
        try {
          for (let round = 0; round < rounds; round++) {
            if (round > 0) {
              box.scrollTop = 0
              for (let k = 0; k < 3; k++) await raf()
            }
            const samples: number[] = []
            for (let i = 1; i <= 20; i++) {
              probe.begin(box)
              if (channel === 'raf' && jankMs > 0) {
                // 与 table 滚动帧真实工作同通道：rAF 回调内同步阻塞
                requestAnimationFrame(() => busyWait(jankMs))
              }
              let io: IntersectionObserver | null = null
              let ioNode: HTMLElement | null = null
              if (channel === 'io' && jankMs > 0) {
                // 与 message-scroller 可见性通道同通道：IO 回调内同步阻塞
                ioNode = document.createElement('div')
                ioNode.style.cssText = 'position:absolute;left:0;top:0;width:1px;height:1px'
                box.append(ioNode)
                io = new IntersectionObserver(() => busyWait(jankMs))
                io.observe(ioNode)
              }
              box.scrollTop = (maxScroll * i) / 20
              await raf()
              await raf()
              await raf()
              samples.push(probe.end())
              io?.disconnect()
              ioNode?.remove()
            }
            roundSamples.push(samples)
          }
        } finally {
          if (channel === 'scroll' && jankMs > 0) box.removeEventListener('scroll', jankListener)
        }
        return roundSamples[0]!.map((_, i) => Math.min(...roundSamples.map((s) => s[i]!)))
      }

      // 自测注入是每步确定性同步忙等（20 步全命中），单轮即可验证采样敏感并控制用例时长
      const cleanWork = await measure('none', 0)
      const reset = async (): Promise<void> => {
        box.scrollTop = 0
        for (let k = 0; k < 3; k++) await raf()
      }
      await reset()
      const scrollWork = await measure('scroll', 50)
      await reset()
      const rafWork = await measure('raf', 50)
      await reset()
      const ioWork = await measure('io', 50)
      box.remove()
      probe.restore()
      return { cleanWork, scrollWork, rafWork, ioWork }
    },
    { rounds: 1 },
  )

  const cleanP95 = p95(result.cleanWork.map((w) => w + FRAME_CADENCE_MS))
  const scrollP95 = p95(result.scrollWork.map((w) => w + FRAME_CADENCE_MS))
  const rafP95 = p95(result.rafWork.map((w) => w + FRAME_CADENCE_MS))
  const ioP95 = p95(result.ioWork.map((w) => w + FRAME_CADENCE_MS))
  console.log(
    `[scale-perf] sampler self-test clean p95=${cleanP95.toFixed(1)}ms scroll(50ms) p95=${scrollP95.toFixed(1)}ms raf(50ms) p95=${rafP95.toFixed(1)}ms io(50ms) p95=${ioP95.toFixed(1)}ms`,
  )
  expect(cleanP95, '无卡顿基线应保持低开销').toBeLessThan(50)
  const jankCases: Array<[string, number]> = [
    ['scroll 监听', scrollP95],
    ['rAF 回调', rafP95],
    ['IntersectionObserver 回调', ioP95],
  ]
  for (const [channel, value] of jankCases) {
    expect(value - cleanP95, `${channel}注入 50ms 同步忙等必须被帧工作采样计入`).toBeGreaterThanOrEqual(45)
    expect(value, `${channel}注入 50ms 忙等后的采样值应超过 50ms`).toBeGreaterThan(50)
    expect(
      () => expectFrameBudget(value, 50, `${channel} 自测预算 50ms`),
      `${channel}真实卡顿（50ms 忙等）在 50ms 预算断言下必红`,
    ).toThrow()
  }
})

test('overlay SPA 重挂：document/window 监听净增长为 0', async ({ page }) => {
  await page.addInitScript(() => {
    const state = { adds: 0, removes: 0, byType: {} as Record<string, number> }
    const wrap = (target: EventTarget): void => {
      const add = target.addEventListener.bind(target)
      const remove = target.removeEventListener.bind(target)
      target.addEventListener = ((
        type: string,
        listener: EventListenerOrEventListenerObject,
        opts?: AddEventListenerOptions,
      ) => {
        state.adds++
        state.byType[type] = (state.byType[type] ?? 0) + 1
        return add(type, listener, opts)
      }) as typeof target.addEventListener
      target.removeEventListener = ((
        type: string,
        listener: EventListenerOrEventListenerObject,
        opts?: EventListenerOptions,
      ) => {
        state.removes++
        state.byType[type] = (state.byType[type] ?? 0) - 1
        return remove(type, listener, opts)
      }) as typeof target.removeEventListener
    }
    wrap(document)
    wrap(window)
    ;(window as unknown as { __oasListenerStats: typeof state }).__oasListenerStats = state
  })

  const errors = collectErrors(page)
  await page.goto('/components/tooltip.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(
    () => ['oas-tooltip', 'oas-dropdown', 'oas-hover-card'].every((t) => customElements.get(t) != null),
    null,
    { timeout: 15000 },
  )

  const readStats = () =>
    page.evaluate(
      () =>
        (window as unknown as { __oasListenerStats: { adds: number; removes: number; byType: Record<string, number> } })
          .__oasListenerStats,
    )
  const before = await readStats()

  await page.evaluate(async () => {
    const raf = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => r()))
    for (let i = 0; i < 20; i++) {
      const tooltip = document.createElement('oas-tooltip')
      tooltip.setAttribute('content', 'tip')
      tooltip.setAttribute('open', '')
      const tipAnchor = document.createElement('button')
      tipAnchor.textContent = 'tip'
      tooltip.append(tipAnchor)
      document.body.append(tooltip)

      const dropdown = document.createElement('oas-dropdown')
      dropdown.setAttribute('items', JSON.stringify([{ label: 'A', value: 'a' }]))
      dropdown.setAttribute('open', '')
      const ddAnchor = document.createElement('button')
      ddAnchor.textContent = 'menu'
      dropdown.append(ddAnchor)
      document.body.append(dropdown)

      const card = document.createElement('oas-hover-card')
      card.setAttribute('title', 'card')
      card.setAttribute('content', 'body')
      card.setAttribute('open', '')
      const cardAnchor = document.createElement('button')
      cardAnchor.textContent = 'card'
      card.append(cardAnchor)
      document.body.append(card)

      await raf()
      tooltip.remove()
      dropdown.remove()
      card.remove()
      await raf()
    }
  })

  const after = await readStats()
  console.log('[scale-perf] listener stats', { before, after })
  expect(after.adds - before.adds, '重挂后新增监听应被 remove 抵消').toBeLessThanOrEqual(after.removes - before.removes)
  // 页面级懒加载会带来少量无关事件；只盯 overlay 泄漏相关类型，且允许 1 次页面噪声。
  const leakProne = [
    'keydown',
    'pointerdown',
    'pointerup',
    'click',
    'scroll',
    'resize',
    'contextmenu',
    'focusin',
    'focusout',
  ]
  const unexpected = leakProne.filter((type) => (after.byType[type] ?? 0) - (before.byType[type] ?? 0) > 1)
  expect(unexpected, `overlay 重挂后监听净增长：${unexpected.join(', ')}`).toEqual([])
  expect(errors, 'console/page error').toEqual([])
})

test('list / tree windowed 5 万：真实浏览器首渲染与 DOM 上界', async ({ page, browserName }) => {
  const errors = collectErrors(page)
  await page.goto('/components/list.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(
    () => customElements.get('oas-list') != null && customElements.get('oas-tree') != null,
    null,
    { timeout: 15000 },
  )

  const result = await page.evaluate(async () => {
    const raf = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => r()))
    const raf2 = async (): Promise<void> => {
      await raf()
      await raf()
    }
    const makeList = (tag: string, rows: number, total: string, attrs: Record<string, string>) => {
      const el = document.createElement(tag) as HTMLElement & { data?: unknown; shadowRoot: ShadowRoot }
      el.style.cssText = 'position:fixed;left:-10000px;top:0;width:420px'
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
      el.setAttribute('windowed', '')
      el.setAttribute('window-start', '0')
      el.setAttribute('total', total)
      el.setAttribute('height', '240')
      el.setAttribute('row-height', '32')
      el.setAttribute(
        'data',
        JSON.stringify(
          Array.from({ length: rows }, (_, i) => ({ key: 'k' + i, title: 'row ' + i, label: 'row ' + i })),
        ),
      )
      document.body.append(el)
      return el
    }
    const list = makeList('oas-list', 120, '50000', { role: 'list' })
    const tree = makeList('oas-tree', 120, '50000', {})
    const t0 = performance.now()
    for (let i = 0; i < 120; i++) {
      await raf()
      if (
        list.shadowRoot.querySelectorAll('oas-list-item').length > 0 &&
        tree.shadowRoot.querySelectorAll('[role="treeitem"]').length > 0
      )
        break
    }
    const buildMs = performance.now() - t0
    const listRows = list.shadowRoot.querySelectorAll('oas-list-item').length
    const treeVirtual = tree.shadowRoot.querySelector('oas-virtual-list') as
      | (HTMLElement & { shadowRoot: ShadowRoot })
      | null
    // tree 的行渲染在虚拟列表 shadow 内；以实际子节点数做有界性证据，避免绑死内部 class。
    const treeRows = treeVirtual
      ? treeVirtual.shadowRoot.querySelectorAll('*').length
      : tree.shadowRoot.querySelectorAll('*').length
    // 窗口行数单测（几何合同）：.items 下实际渲染的 .item 行数
    const treeItemCount = treeVirtual ? treeVirtual.shadowRoot.querySelectorAll('.items .item').length : -1
    list.remove()
    tree.remove()
    return { buildMs, listRows, treeRows, treeItemCount }
  })
  const budget = browserName === 'firefox' ? 15000 : 8000
  console.log('[scale-perf] list/tree windowed', result)
  expect(result.buildMs).toBeLessThan(budget)
  expect(result.listRows).toBe(12)
  expect(result.listRows).toBeLessThan(1000)
  // 窗口行数按几何合同现算：ceil(height 240 / row-height 32) + buffer 4 = 12 行（5 万总量只渲染窗口）
  expect(result.treeItemCount).toBe(Math.ceil(240 / 32) + 4)
  // 元素总数 = 行数 × 每行元素（.item 包装 + .row + toggle + label = 4）+ 结构元素 6
  // （viewport / inner / 上下 padding / items 容器 + tree 注入 vlist 的行样式表）。
  // 样式静态规则已迁共享 adoptedStyleSheets，组件 shadow 内不再渲染自带 <style> 元素。
  expect(result.treeRows).toBe((Math.ceil(240 / 32) + 4) * 4 + 6)
  expect(result.treeRows).toBeLessThan(1000)
  expect(errors).toEqual([])
})

test('kanban 3000 cards：真实浏览器首渲染与卡片 DOM 上界', async ({ page, browserName }) => {
  const errors = collectErrors(page)
  await page.goto('/components/kanban.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => customElements.get('oas-kanban') != null, null, { timeout: 15000 })
  const result = await page.evaluate(async () => {
    const raf = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => r()))
    const card = (i: number) => ({ id: 'c' + i, column: 'col' + (i % 5), title: 'card ' + i })
    const el = document.createElement('oas-kanban') as HTMLElement & {
      columns: unknown
      cards: unknown
      shadowRoot: ShadowRoot
    }
    el.style.cssText = 'position:fixed;left:-10000px;top:0;width:1000px;height:320px'
    el.setAttribute('card-estimate', '60')
    document.body.append(el)
    const t0 = performance.now()
    el.columns = Array.from({ length: 5 }, (_, i) => ({ key: 'col' + i, title: 'C' + i }))
    el.cards = Array.from({ length: 3000 }, (_, i) => card(i))
    for (let i = 0; i < 120; i++) {
      await raf()
      if (el.shadowRoot.querySelectorAll('.card').length > 0) break
    }
    const buildMs = performance.now() - t0
    const cards = el.shadowRoot.querySelectorAll('.card').length
    const columns = el.shadowRoot.querySelectorAll('.column').length
    el.remove()
    return { buildMs, cards, columns }
  })
  const budget = browserName === 'firefox' ? 15000 : 8000
  console.log('[scale-perf] kanban 3000', result)
  expect(result.buildMs).toBeLessThan(budget)
  expect(result.cards).toBe(55)
  expect(result.cards).toBeLessThan(1500)
  expect(result.columns).toBe(5)
  expect(errors).toEqual([])
})

test('scheduler month 2000 events：真实浏览器首渲染与事件 DOM 上界', async ({ page, browserName }) => {
  const errors = collectErrors(page)
  await page.goto('/components/scheduler.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => customElements.get('oas-scheduler') != null, null, { timeout: 15000 })
  const result = await page.evaluate(async () => {
    const raf = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => r()))
    const el = document.createElement('oas-scheduler') as HTMLElement & { events: unknown; shadowRoot: ShadowRoot }
    el.style.cssText = 'position:fixed;left:-10000px;top:0;width:900px'
    el.setAttribute('view', 'month')
    el.setAttribute('page-show-date', '2026-08-10')
    document.body.append(el)
    const events = Array.from({ length: 2000 }, (_, i) => ({
      date: '2026-08-' + String(1 + (i % 28)).padStart(2, '0'),
      title: 'event ' + i,
    }))
    const t0 = performance.now()
    el.events = events
    for (let i = 0; i < 120; i++) {
      await raf()
      if (el.shadowRoot.querySelectorAll('.chip').length > 0) break
    }
    const buildMs = performance.now() - t0
    const chips = el.shadowRoot.querySelectorAll('.chip').length
    el.remove()
    return { buildMs, chips }
  })
  const budget = browserName === 'firefox' ? 15000 : 8000
  console.log('[scale-perf] scheduler 2000', result)
  expect(result.buildMs).toBeLessThan(budget)
  expect(result.chips).toBe(56)
  expect(result.chips).toBeLessThanOrEqual(2000)
  expect(errors).toEqual([])
})

test('SPA 路由切换：数据组件反复挂载/卸载无 pageerror', async ({ page }) => {
  const errors = collectErrors(page)
  await page.goto('/components/button.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(
    () => ['oas-list', 'oas-tree', 'oas-kanban', 'oas-scheduler'].every((t) => customElements.get(t) != null),
    null,
    { timeout: 15000 },
  )
  const result = await page.evaluate(async () => {
    const raf = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => r()))
    for (let i = 0; i < 10; i++) {
      const list = document.createElement('oas-list') as HTMLElement & { data: unknown }
      list.setAttribute('height', '120')
      list.setAttribute('row-height', '32')
      list.data = Array.from({ length: 20 }, (_, n) => ({ title: 'l' + n }))
      document.body.append(list)
      list.remove()

      const tree = document.createElement('oas-tree') as HTMLElement & { data: unknown }
      tree.setAttribute('height', '120')
      tree.setAttribute('row-height', '32')
      tree.data = Array.from({ length: 20 }, (_, n) => ({ key: 'k' + n, label: 't' + n }))
      document.body.append(tree)
      tree.remove()

      const kanban = document.createElement('oas-kanban') as HTMLElement & { columns: unknown; cards: unknown }
      kanban.setAttribute('height', '160')
      kanban.columns = [{ key: 'a', title: 'A' }]
      kanban.cards = [{ id: 'c' + i, column: 'a', title: 'card' }]
      document.body.append(kanban)
      kanban.remove()

      const scheduler = document.createElement('oas-scheduler') as HTMLElement & { events: unknown }
      scheduler.setAttribute('view', 'month')
      scheduler.setAttribute('page-show-date', '2026-08-10')
      scheduler.events = [{ date: '2026-08-10', title: 'e' }]
      document.body.append(scheduler)
      scheduler.remove()
      await raf()
    }
    return { ok: true }
  })
  expect(result.ok).toBe(true)
  expect(errors, 'SPA 反复挂载不得产生 pageerror/console error').toEqual([])
})
