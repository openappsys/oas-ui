import { expect, test, type Page } from '@playwright/test'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { waitForTableMutationQuiet } from './helpers'

// server 行模型（row-model="server"）真实浏览器回归：请求协议、失败反馈、模式切换、
// hover 可读性（修复的视觉层——happy-dom 测不了真 hover，这里以真实渲染计算样式闭环）。
// mock 宿主写法与 table.spec.ts 的 windowed spec 同构：动态注入 fixture 元素 + 事件监听回填。

/** packages/ui/dist 真实路径：helper 不在 docs bundle 的全局，路由映射 dist 后动态 import（同 table.spec.ts 先例） */
const builtUiDist = fileURLToPath(new URL('../dist', import.meta.url))

/** 把构建产物按稳定前缀暴露给页面，保证浏览器回归跑的是真实构建产物 */
async function serveBuiltUi(page: Page): Promise<void> {
  await page.route('**/__qa_ui__/**', (route) => {
    const pathname = new URL(route.request().url()).pathname
    const relative = decodeURIComponent(pathname.replace(/^\/__qa_ui__\//, ''))
    return route.fulfill({
      path: join(builtUiDist, relative),
      contentType: 'text/javascript',
    })
  })
}

/** 收集 console error / [oas-table] warning / pageerror（零告警门禁口径，与 table.spec.ts 同构） */
function collectConsoleIssues(page: Page): string[] {
  const issues: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error' || (m.type() === 'warning' && m.text().includes('[oas-')))
      issues.push(`${m.type()}: ${m.text()}`)
  })
  page.on('pageerror', (e) => issues.push(`pageerror: ${e.message}`))
  return issues
}

async function gotoTablePage(page: Page): Promise<void> {
  await page.goto('/components/table.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => customElements.get('oas-table') != null, null, { timeout: 15000 })
}

/** 注入 server fixture：挂载即派 init 请求；initState 可预置 hold/failNext（挂载前生效） */
async function mountServerFixture(
  page: Page,
  id: string,
  attrs: Record<string, string> = {},
  initState: { failNext?: boolean; hold?: boolean } = {},
): Promise<void> {
  await page.evaluate(
    ({ id, attrs, initState }) => {
      const el = document.createElement('oas-table')
      el.id = id
      el.setAttribute('columns', JSON.stringify([{ key: 'name', title: '名称', sortable: true }]))
      el.setAttribute('row-model', 'server')
      el.setAttribute('total', '40')
      el.setAttribute('pagination', '')
      el.setAttribute('page-size', '10')
      el.setAttribute('data', '[]')
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
      const state = {
        reqs: [] as Array<{
          requestId: number
          reason: string
          start: number
          end: number
        }>,
        errors: [] as Array<{ requestId: number; reason?: string }>,
        /** 置 true 后下一轮请求不回填而改走 reportRowsError（模拟失败轮） */
        failNext: false,
        /** 置 true 后请求只收集不响应（loading 永久在途，供稳定断言在途态） */
        hold: false,
        ...initState,
      }
      ;(window as any)[`__srvState_${id}`] = state
      el.addEventListener('oas-rows-request', (e) => {
        const d = (e as CustomEvent).detail
        state.reqs.push({
          requestId: d.requestId,
          reason: d.reason,
          start: d.start,
          end: d.end,
        })
        // mock 宿主异步响应（对齐真实宿主 fetch 时序）：不在派发同步栈内嵌套写属性
        //（同步写会在 update 渲染管线中途重入 attributeChangedCallback，与外层 update 竞态）
        setTimeout(() => {
          if (state.hold) return
          if (state.failNext) {
            state.failNext = false
            ;(el as any).reportRowsError({
              requestId: d.requestId,
              reason: d.reason,
              error: new Error('mock failure'),
            })
            return
          }
          const rows = Array.from({ length: d.end - d.start }, (_, i) => ({
            id: `r${d.start + i}`,
            name: `行${d.start + i}`,
          }))
          el.setAttribute('total', '40')
          el.setAttribute('data', JSON.stringify(rows))
        }, 0)
      })
      el.addEventListener('oas-rows-error', (e) => {
        const d = (e as CustomEvent).detail
        state.errors.push({ requestId: d.requestId, reason: d.reason })
      })
      // fixed 定位隔离容器：fixture 不进文档流——文档站页面的右侧目录浮层（aside）会
      // 拦截落在视口右缘的 pointer 事件（click/hover 卡 actionability 重试直到超时）
      const host = document.createElement('div')
      host.style.cssText = 'position:fixed;left:8px;top:8px;z-index:2147483647;background:#fff;padding:4px'
      host.appendChild(el)
      document.body.appendChild(host)
    },
    { id, attrs, initState },
  )
}

const stateOf = (page: Page, id: string) => page.evaluate((id) => (window as any)[`__srvState_${id}`], id)

const shadow = (page: Page, id: string) => page.locator(`#${id}`)

test('table server：请求序列 init/paginate/sort/filter + 页码重置 + 同值去重 + requestId 单调 + console 零告警', async ({
  page,
}) => {
  const issues = collectConsoleIssues(page)
  await gotoTablePage(page)
  await mountServerFixture(page, 'table-server-seq')

  // ① init：挂载即派首载请求（requestId 1、区间 [0,10)），宿主回填后行渲染
  await page.waitForFunction(() => (window as any)['__srvState_table-server-seq'].reqs.length >= 1, null, {
    timeout: 15000,
  })
  let state = await stateOf(page, 'table-server-seq')
  expect(state.reqs[0]).toMatchObject({
    requestId: 1,
    reason: 'init',
    start: 0,
    end: 10,
  })
  await expect(shadow(page, 'table-server-seq').locator('tbody tr[part="row"]').first()).toContainText('行0')

  // ② 纯翻页：current 2 → paginate（不重置页码），requestId 2、区间 [10,20)
  await page.evaluate(() => {
    document.querySelector('#table-server-seq')!.setAttribute('current', '2')
  })
  await page.waitForFunction(() => (window as any)['__srvState_table-server-seq'].reqs.length >= 2, null, {
    timeout: 15000,
  })
  state = await stateOf(page, 'table-server-seq')
  expect(state.reqs[1]).toMatchObject({
    requestId: 2,
    reason: 'paginate',
    start: 10,
    end: 20,
  })
  await expect(shadow(page, 'table-server-seq').locator('tbody tr[part="row"]').first()).toContainText('行10')

  // ③ 排序：表头真点 → sort + 页码重置回 1（区间回 [0,10)），requestId 3
  await shadow(page, 'table-server-seq').locator('thead th.sortable').click()
  await page.waitForFunction(() => (window as any)['__srvState_table-server-seq'].reqs.length >= 3, null, {
    timeout: 15000,
  })
  state = await stateOf(page, 'table-server-seq')
  expect(state.reqs[2]).toMatchObject({
    requestId: 3,
    reason: 'sort',
    start: 0,
    end: 10,
  })
  // 页码重置写回宿主属性（用户看到新口径首页）
  await page.waitForFunction(() => document.querySelector('#table-server-seq')!.getAttribute('current') === '1', null, {
    timeout: 15000,
  })

  // ④ 过滤：filter-values 变更 → filter + 页码保持 1，requestId 4
  await page.evaluate(() => {
    document.querySelector('#table-server-seq')!.setAttribute('filter-values', JSON.stringify({ name: '行' }))
  })
  await page.waitForFunction(() => (window as any)['__srvState_table-server-seq'].reqs.length >= 4, null, {
    timeout: 15000,
  })
  state = await stateOf(page, 'table-server-seq')
  expect(state.reqs[3]).toMatchObject({ requestId: 4, reason: 'filter' })
  expect(state.reqs[3].start).toBe(0)
  const beforeDedup = state.reqs.length

  // ② 同值去重：重复写同值 current / sort / filter-values → 零新请求；requestId 单调不回退
  await page.evaluate(() => {
    const el = document.querySelector('#table-server-seq')!
    el.setAttribute('current', '1')
    el.setAttribute('filter-values', JSON.stringify({ name: '行' }))
  })
  state = await stateOf(page, 'table-server-seq')
  expect(state.reqs.length, '同值属性写去重：零新请求（请求数相对写前不增）').toBe(beforeDedup)
  expect(
    state.reqs.map((r: { requestId: number }) => r.requestId),
    'requestId 严格单调递增',
  ).toEqual([1, 2, 3, 4])

  // ⑥ console 零告警（error + [oas-] 前缀 warning）
  expect(issues, `console 零告警（实得 ${JSON.stringify(issues)}）`).toEqual([])
})

test('table server：失败保留旧数据 + 错误条真点重试恢复 + console 零告警', async ({ page }) => {
  const issues = collectConsoleIssues(page)
  await gotoTablePage(page)
  await mountServerFixture(page, 'table-server-fail')

  // init 成功回填（首屏数据可见）
  await page.waitForFunction(() => (window as any)['__srvState_table-server-fail'].reqs.length >= 1, null, {
    timeout: 15000,
  })
  await expect(shadow(page, 'table-server-fail').locator('tbody tr[part="row"]').first()).toContainText('行0')

  // 翻页 → mock 宿主本轮不回填而是报告失败（模拟网络失败轮）
  await page.evaluate(() => {
    ;(window as any)['__srvState_table-server-fail'].failNext = true
    document.querySelector('#table-server-fail')!.setAttribute('current', '2')
  })
  await page.waitForFunction(() => (window as any)['__srvState_table-server-fail'].errors.length >= 1, null, {
    timeout: 15000,
  })

  // 错误条可见（role=alert + 重试按钮）+ oas-rows-error 派发 + 旧数据保留（第 1 页行仍在）
  const errorBar = shadow(page, 'table-server-fail').locator('.rows-error')
  await expect(errorBar).toBeVisible()
  await expect(errorBar).toHaveAttribute('role', 'alert')
  await expect(errorBar.locator('.rows-error-retry')).toContainText('重试')
  const errState = await stateOf(page, 'table-server-fail')
  expect(errState.errors).toEqual([{ requestId: 2, reason: 'paginate' }])
  await expect(shadow(page, 'table-server-fail').locator('tbody tr[part="row"]').first()).toContainText('行0')

  // 真点重试：refresh 请求（requestId 3）→ mock 回填第 2 页 → 错误条消失、新页渲染
  await shadow(page, 'table-server-fail').locator('.rows-error-retry').click()
  await page.waitForFunction(() => (window as any)['__srvState_table-server-fail'].reqs.length >= 3, null, {
    timeout: 15000,
  })
  const retryState = await stateOf(page, 'table-server-fail')
  expect(retryState.reqs[2]).toMatchObject({
    requestId: 3,
    reason: 'refresh',
    start: 10,
    end: 20,
  })
  await expect(errorBar).toBeHidden()
  await expect(shadow(page, 'table-server-fail').locator('tbody tr[part="row"]').first()).toContainText('行10')

  // 收紧请求总数（此前 >= 阈值对监听叠加回归不敏感）：单击重试恰新增 1 个 refresh
  //（总数 = 失败落定时的请求数 + 1，由重试前状态现算）——监听叠加/重复派发会多出请求被此处拦下
  const settledState = await stateOf(page, 'table-server-fail')
  expect(settledState.reqs.length, '重试单击只派 1 个 refresh（总数 = 失败时 + 1）').toBe(errState.reqs.length + 1)
  expect(
    settledState.reqs.map((r: { requestId: number }) => r.requestId),
    'requestId 严格单调 [1,2,3]',
  ).toEqual([1, 2, 3])

  // ⑥ console 零告警
  expect(issues, `console 零告警（实得 ${JSON.stringify(issues)}）`).toEqual([])
})

test('table server：重试按钮 hover 前后可读（F1：hover 文字 text-on-danger 实底反色，light/dark 双主题）', async ({
  page,
}) => {
  await gotoTablePage(page)
  // hold 预置于挂载前（失败上报时序确定性）：init 请求只收集不响应——失败上报与异步
  // 回填零竞态（时序固定：请求在途 → 直接报告失败），错误条必现；回填后同号失败同生效
  //（登记语义收窄后成功回填不占序号），此处 hold 仅为断言时序稳定
  await mountServerFixture(page, 'table-server-hover', {}, { hold: true })

  // 进入失败态（错误条 + 重试按钮在场）
  await page.waitForFunction(() => (window as any)['__srvState_table-server-hover'].reqs.length >= 1, null, {
    timeout: 15000,
  })
  await page.evaluate(() => {
    const el = document.querySelector('#table-server-hover') as any
    const state = (window as any)['__srvState_table-server-hover']
    el.reportRowsError({
      requestId: state.reqs.at(-1).requestId,
      reason: 'init',
      error: new Error('x'),
    })
  })
  const retry = shadow(page, 'table-server-hover').locator('.rows-error-retry')
  await expect(retry).toBeVisible()

  // 静置态：danger 描边 + danger 文字（描边按钮）
  const readColors = () =>
    retry.evaluate((el) => {
      const cs = getComputedStyle(el)
      return { color: cs.color, background: cs.backgroundColor }
    })
  // 颜色走 180ms 过渡：满负载下按钮出现后的首帧可能读到中间色，轮询收敛到终态再断言
  //（断言目标不变，只把「立刻读」换成「等它到」）
  await expect
    .poll(
      async () => {
        const { color, background } = await readColors()
        return color === 'rgb(220, 38, 38)' && background !== 'rgb(220, 38, 38)'
      },
      { timeout: 5000, message: '静置态颜色收敛（danger 文字、非 danger 实底）' },
    )
    .toBe(true)

  // hover 态（修复）：danger 实底 + text-on-danger 反色文字——light 下白字红底可读
  //（修复前 hover 用 danger-text：light 下 #d82525 文字压 #dc2626 底近乎不可读）
  // 文档站页面流的 actionability 拦截（目录浮层/滚动容器）会卡 locator.hover()——
  // 改用真实鼠标坐标移动（scrollIntoView 居中后取 boundingBox 中心，等价真 hover）
  await retry.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  // 精确契约替代存在性断言：boundingBox 与按钮自身布局盒一致（缺席 → null 不过
  // objectContaining；数值漂移 → 与 DOM 现算值不等一并拦下），下游鼠标坐标移动才可信
  const boxRect = await retry.evaluate((el) => {
    const r = el.getBoundingClientRect()
    return { x: r.x, y: r.y, width: r.width, height: r.height }
  })
  const box = await retry.boundingBox()
  expect(box, '重试按钮可取到视口坐标，且与自身布局盒一致').toEqual(
    expect.objectContaining({
      x: boxRect.x,
      y: boxRect.y,
      width: boxRect.width,
      height: boxRect.height,
    }),
  )
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2)
  // hover 颜色同样经过渡落地：轮询到终态再断言（终态值与原断言一致）
  await expect
    .poll(
      async () => {
        const cs = await readColors()
        return `${cs.background}|${cs.color}`
      },
      { timeout: 5000, message: 'hover 态颜色收敛（light：danger 实底 + 白字）' },
    )
    .toBe('rgb(220, 38, 38)|rgb(255, 255, 255)')

  // dark 主题：text-on-danger=#18181b 深字压 #fbb2b2 亮红底（修复前 danger-text=#fbb2b2 与底同值全隐）
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'))
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2)
  await expect
    .poll(
      async () => {
        const cs = await readColors()
        return `${cs.background}|${cs.color}`
      },
      { timeout: 5000, message: 'hover 态颜色收敛（dark：亮红实底 + 深字）' },
    )
    .toBe('rgb(251, 178, 178)|rgb(24, 24, 27)')
  await page.evaluate(() => document.documentElement.removeAttribute('data-theme'))
})

test('table server：模式切换三态复位（loading/错误条/请求状态； 真实渲染链）', async ({ page }) => {
  const issues = collectConsoleIssues(page)
  await gotoTablePage(page)
  // hold 预置于挂载前：init 请求只收集不响应 → loading 稳定在途
  await mountServerFixture(page, 'table-server-switch', {}, { hold: true })

  // 首载 hold（init 不响应）→ loading 行稳定在途 → 切 client：loading 消失（①）
  await page.waitForFunction(() => (window as any)['__srvState_table-server-switch'].reqs.length >= 1, null, {
    timeout: 15000,
  })
  const loading = shadow(page, 'table-server-switch').locator('td.loading')
  await expect(loading).toBeVisible()
  await page.evaluate(() => document.querySelector('#table-server-switch')!.setAttribute('row-model', 'client'))
  await expect(loading).toHaveCount(0)

  // 释放 hold 并切回 server：请求状态已复位 → 重新派 init（requestId 2，此轮回填）→ 数据渲染（③）
  await page.evaluate(() => {
    ;(window as any)['__srvState_table-server-switch'].hold = false
    document.querySelector('#table-server-switch')!.setAttribute('row-model', 'server')
  })
  await page.waitForFunction(() => (window as any)['__srvState_table-server-switch'].reqs.length >= 2, null, {
    timeout: 15000,
  })
  const s2 = await stateOf(page, 'table-server-switch')
  expect(s2.reqs[1]).toMatchObject({ requestId: 2, reason: 'init' })
  await expect(shadow(page, 'table-server-switch').locator('tbody tr[part="row"]').first()).toContainText('行0')

  // 翻页 hold（请求挂起不响应）→ 手动报告失败（requestId=当前在途）→ 错误条（②）。
  // 不用 failNext 轮：预置 flag 与上一轮异步响应回调存在消费错位竞态（webkit flaky 实抓）
  await page.evaluate(() => {
    ;(window as any)['__srvState_table-server-switch'].hold = true
    document.querySelector('#table-server-switch')!.setAttribute('current', '2')
  })
  await page.waitForFunction(() => (window as any)['__srvState_table-server-switch'].reqs.length >= 3, null, {
    timeout: 15000,
  })
  await page.evaluate(() => {
    const el = document.querySelector('#table-server-switch') as any
    const state = (window as any)['__srvState_table-server-switch']
    el.reportRowsError({
      requestId: state.reqs.at(-1).requestId,
      reason: 'paginate',
      error: new Error('x'),
    })
  })
  const bar = shadow(page, 'table-server-switch').locator('.rows-error')
  await expect(bar).toBeVisible()
  await page.evaluate(() => document.querySelector('#table-server-switch')!.setAttribute('row-model', 'client'))
  await expect(bar).toBeHidden()

  // 切回 server（hold 释放，init 回填）→ 再造一轮 hold 失败 → ：错误态下写同值 total → 错误条消失
  await page.evaluate(() => {
    ;(window as any)['__srvState_table-server-switch'].hold = false
    document.querySelector('#table-server-switch')!.setAttribute('row-model', 'server')
  })
  await page.waitForFunction(() => (window as any)['__srvState_table-server-switch'].reqs.length >= 4, null, {
    timeout: 15000,
  })
  await page.evaluate(() => {
    ;(window as any)['__srvState_table-server-switch'].hold = true
    document.querySelector('#table-server-switch')!.setAttribute('current', '3')
  })
  await page.waitForFunction(() => (window as any)['__srvState_table-server-switch'].reqs.length >= 5, null, {
    timeout: 15000,
  })
  await page.evaluate(() => {
    const el = document.querySelector('#table-server-switch') as any
    const state = (window as any)['__srvState_table-server-switch']
    el.reportRowsError({
      requestId: state.reqs.at(-1).requestId,
      reason: 'paginate',
      error: new Error('x'),
    })
  })
  await expect(bar).toBeVisible()
  await page.evaluate(() => {
    const el = document.querySelector('#table-server-switch')!
    el.setAttribute('total', el.getAttribute('total')!)
  })
  await expect(bar).toBeHidden()

  // ⑥ console 零告警
  expect(issues, `console 零告警（实得 ${JSON.stringify(issues)}）`).toEqual([])
})

test('table server helper：竞态丢弃——慢响应晚到不覆盖快响应（两档延迟 + requestId 单调 + console 零告警）', async ({
  page,
}) => {
  const issues = collectConsoleIssues(page)
  await serveBuiltUi(page)
  await gotoTablePage(page)

  // createServerSource 接管取数：fetchRows 两档延迟（慢 600ms / 快 100ms），档位在请求
  // 发起时快照进内容标识（慢响应 resolve 时档位可能已切快，标识必须在发起时定死）。
  // mock 不响应 signal——helper 的 requestId 守卫是「fetcher 不响应取消时」的兜底路径，
  // 本用例固化正是这条兜底：晚到旧响应静默丢弃。
  await page.evaluate(async () => {
    const moduleUrl = '/__qa_ui__/data/table/advanced/server-rows.js'
    const { createServerSource } = (await import(moduleUrl)) as {
      createServerSource: (table: HTMLElement, options: Record<string, unknown>) => { destroy(): void }
    }
    const el = document.createElement('oas-table')
    el.id = 'table-server-race'
    el.setAttribute('columns', JSON.stringify([{ key: 'name', title: '名称', sortable: true }]))
    const host = document.createElement('div')
    host.style.cssText = 'position:fixed;left:8px;top:8px;z-index:2147483647;background:#fff;padding:4px'
    host.appendChild(el)
    document.body.appendChild(host)
    const state = {
      /** 取数延迟档位：slow=600ms / fast=100ms */
      mode: 'fast' as 'fast' | 'slow',
      /** helper 收到的请求（requestId 单调性断言输入） */
      reqs: [] as Array<{ requestId: number; reason: string }>,
      /** fetcher 实际 resolve 的 requestId 序列（慢响应到齐观测——条件等待用，不盲等时长） */
      resolved: [] as number[],
    }
    ;(window as any)['__srvState_table-server-race'] = state
    const source = createServerSource(el, {
      total: 40,
      fetchRows: (req: { requestId: number; reason: string; start: number; end: number; signal: AbortSignal }) => {
        // 发起时快照档位（resolve 时读全局 mode 会把慢响应误标成快内容）
        const reqMode = state.mode
        state.reqs.push({ requestId: req.requestId, reason: req.reason })
        return new Promise((resolve) =>
          setTimeout(
            () => {
              state.resolved.push(req.requestId)
              resolve({
                rows: Array.from({ length: req.end - req.start }, (_, i) => ({
                  id: `r${req.start + i}`,
                  name: `${reqMode === 'slow' ? '慢' : '快'}${req.start + i}`,
                })),
                total: 40,
              })
            },
            reqMode === 'slow' ? 600 : 100,
          ),
        )
      },
    })
    ;(window as any)['__srvSource_table-server-race'] = source
  })

  // ① init（快档 100ms）→ 首屏渲染快内容
  await page.waitForFunction(() => (window as any)['__srvState_table-server-race'].reqs.length >= 1, null, {
    timeout: 15000,
  })
  // toContainText 同样对齐本文件 15s 墙钟预算（共享 CI 宿主高负载下 Firefox 墙钟节流，默认 5s 曾连续误红）
  await expect(shadow(page, 'table-server-race').locator('tbody tr[part="row"]').first()).toContainText('快0', {
    timeout: 15000,
  })

  // ② 切慢档 → 第一次排序（requestId 2，600ms 在途）
  await page.evaluate(() => {
    ;(window as any)['__srvState_table-server-race'].mode = 'slow'
    document.querySelector('#table-server-race')!.shadowRoot!.querySelector<HTMLElement>('th.sortable')!.click()
  })
  await page.waitForFunction(() => (window as any)['__srvState_table-server-race'].reqs.length >= 2, null, {
    timeout: 15000,
  })

  // ③ 在慢请求 600ms 窗口内切回快档 → 第二次排序反向（requestId 3，100ms）——快速触发两次请求
  await page.evaluate(() => {
    ;(window as any)['__srvState_table-server-race'].mode = 'fast'
    document.querySelector('#table-server-race')!.shadowRoot!.querySelector<HTMLElement>('th.sortable')!.click()
  })

  // ④ 快响应回填（100ms）→ data 只含快请求内容
  await page.waitForFunction(
    () => document.querySelector('#table-server-race')!.getAttribute('data')?.includes('"快0"') === true,
    null,
    { timeout: 15000 },
  )
  await expect(shadow(page, 'table-server-race').locator('tbody tr[part="row"]').first()).toContainText('快0', {
    timeout: 15000,
  })

  // ⑤ 慢响应晚到（600ms 到期）→ 不得覆盖快内容。条件等待「慢 fetcher 已 resolve」：
  // 竞态用例共 3 个请求（init/慢 sort/快 sort），resolved 计数达 3 即最后一个（慢）已到——
  // 替代固定 650ms 盲等，慢档真正到期即放行，不依赖时长估计
  await page.waitForFunction(() => (window as any)['__srvState_table-server-race'].resolved.length >= 3, null, {
    timeout: 15000,
  })
  const dataAfter = await page.evaluate(() => document.querySelector('#table-server-race')!.getAttribute('data'))
  expect(dataAfter, '慢响应晚到后 data 仍只含快请求结果').toContain('"快0"')
  expect(dataAfter, 'data 无慢请求内容').not.toContain('"慢')
  await expect(shadow(page, 'table-server-race').locator('tbody tr[part="row"]').first()).toContainText('快0', {
    timeout: 15000,
  })

  // ⑥ requestId 严格单调
  const state = await stateOf(page, 'table-server-race')
  expect(
    state.reqs.map((r: { requestId: number }) => r.requestId),
    'requestId 严格单调',
  ).toEqual([1, 2, 3])
  expect(
    state.reqs.map((r: { reason: string }) => r.reason),
    '原因序列 init→sort→sort',
  ).toEqual(['init', 'sort', 'sort'])

  // ⑦ console 零告警
  expect(issues, `console 零告警（实得 ${JSON.stringify(issues)}）`).toEqual([])
})

/**
 * server 分组协议真实浏览器回归：混合行渲染、聚合值列对齐、折叠本地过滤
 * （不重取）、虚拟滚动窗口切片下组行照常、dark 主题组行可读、console 零告警。
 */
test('table server 分组：混合行渲染 + 聚合值按列 + 折叠本地过滤 + 滚动窗口组行 + dark 可读 + console 零告警', async ({
  page,
}) => {
  const issues = collectConsoleIssues(page)
  await gotoTablePage(page)

  // 注入 server 分组 fixture：mock 宿主回填混合行（组行 kind:'group' + 数据行，两组，
  // aggregates 由「宿主」计算）；收集请求以断言 detail.groupBy 与折叠不重取
  await page.evaluate(() => {
    const el = document.createElement('oas-table')
    el.id = 'table-server-group'
    el.setAttribute(
      'columns',
      JSON.stringify([
        { key: 'name', title: '名称' },
        { key: 'amount', title: '金额', aggregate: true, type: 'number' },
      ]),
    )
    el.setAttribute('row-model', 'server')
    el.setAttribute('total', '5')
    el.setAttribute('group-by', 'dept')
    el.setAttribute('data', '[]')
    const state = {
      reqs: [] as Array<{
        requestId: number
        reason: string
        groupBy?: string
      }>,
    }
    ;(window as any)['__srvState_table-server-group'] = state
    el.addEventListener('oas-rows-request', (e) => {
      const d = (e as CustomEvent).detail
      state.reqs.push({
        requestId: d.requestId,
        reason: d.reason,
        groupBy: d.groupBy,
      })
      // mock 宿主异步回填（不在派发同步栈内嵌套写属性——与真实 fetch 时序对齐）：
      // 组行 + 组内数据行按宿主顺序（含层级：第二组带 depth=1 子组）
      setTimeout(() => {
        const rows = [
          {
            kind: 'group',
            groupKey: '研发',
            groupLabel: '研发组',
            groupCount: 3,
            aggregates: { amount: 60 },
          },
          { kind: 'data', key: 'a1', name: '张三', amount: 20, dept: '研发' },
          { kind: 'data', key: 'a2', name: '李四', amount: 25, dept: '研发' },
          { kind: 'data', key: 'a3', name: '王五', amount: 15, dept: '研发' },
          {
            kind: 'group',
            groupKey: '销售',
            groupLabel: '销售组',
            groupCount: 2,
            aggregates: { amount: 100 },
          },
          { kind: 'data', key: 'b1', name: '赵六', amount: 60, dept: '销售' },
          { kind: 'data', key: 'b2', name: '钱七', amount: 40, dept: '销售' },
        ]
        el.setAttribute('data', JSON.stringify(rows))
      }, 0)
    })
    const host = document.createElement('div')
    host.style.cssText = 'position:fixed;left:8px;top:8px;z-index:2147483647;background:#fff;padding:4px'
    host.appendChild(el)
    document.body.appendChild(host)
  })

  // ① init 请求 detail 携带 groupBy（协议落地面）
  await page.waitForFunction(() => (window as any)['__srvState_table-server-group'].reqs.length >= 1, null, {
    timeout: 15000,
  })
  let state = await stateOf(page, 'table-server-group')
  expect(state.reqs[0]).toMatchObject({
    requestId: 1,
    reason: 'init',
    groupBy: 'dept',
  })

  const root = page.locator('#table-server-group')

  // ② 混合行渲染：组行 label/count + 数据行宿主顺序；聚合值在对应列可见 + 数值列右对齐
  await expect(root.locator('tbody tr.group-header[data-group="研发"]')).toContainText('研发组')
  await expect(root.locator('tbody tr.group-header[data-group="研发"]')).toContainText('3')
  const devTds = root.locator('tbody tr.group-header[data-group="研发"] td')
  await expect(devTds).toHaveCount(2)
  await expect(devTds.nth(1)).toHaveText('60')
  await expect(devTds.nth(1)).toHaveAttribute('data-col', 'amount')
  await expect(devTds.nth(1)).toHaveClass(/align-right/)
  await expect(root.locator('tbody tr[part="row"]').first()).toContainText('张三')
  await expect(root.locator('tbody tr[part="row"]')).toHaveCount(5)

  // ③ 折叠：点研发组折叠钮 → 组内 3 行本地隐藏（销售组不受影响），零新请求（本地过滤不重取）
  const reqsBefore = (await stateOf(page, 'table-server-group')).reqs.length
  await root.locator('tbody tr.group-header[data-group="研发"] button.toggle').click()
  await expect(root.locator('tbody tr[part="row"]')).toHaveCount(2)
  await expect(root.locator('tbody tr.group-header')).toHaveCount(2)
  expect((await stateOf(page, 'table-server-group')).reqs.length, '折叠在已装载行内本地过滤，不触发重取').toBe(
    reqsBefore,
  )
  // aria-expanded 同步 + 再展开恢复
  await expect(root.locator('tbody tr.group-header[data-group="研发"] button.toggle')).toHaveAttribute(
    'aria-expanded',
    'false',
  )
  await root.locator('tbody tr.group-header[data-group="研发"] button.toggle').click()
  await expect(root.locator('tbody tr[part="row"]')).toHaveCount(5)
  expect((await stateOf(page, 'table-server-group')).reqs.length).toBe(reqsBefore)

  // ④ 虚拟滚动：height 开启虚拟窗口 + 大量混合行（16 组 × 组行+数据行 > 视口；末组为
  // depth=1 子组供缩进断言），窗口切片中的组行照常渲染（buildVirtualRow 分派）
  await page.evaluate(() => {
    const el = document.querySelector('#table-server-group')!
    el.setAttribute('height', '260')
    const rows: Array<Record<string, unknown>> = []
    for (let g = 0; g < 16; g++) {
      rows.push({
        kind: 'group',
        groupKey: `组${g}`,
        groupLabel: `组${g}`,
        groupCount: 2,
        aggregates: { amount: g },
        ...(g === 15 ? { depth: 1 } : {}),
      })
      for (let i = 0; i < 2; i++) {
        rows.push({
          kind: 'data',
          key: `g${g}-${i}`,
          name: `${g}-${i}号`,
          amount: i,
          dept: `组${g}`,
        })
      }
    }
    el.setAttribute('total', String(rows.filter((r) => r.kind !== 'group').length))
    el.setAttribute('data', JSON.stringify(rows))
  })
  // 初始窗口：首组行渲染 + 顶层组行无内联缩进（既有视觉零漂移）
  await expect(root.locator('tbody tr.group-header[data-group="组0"]')).toContainText('组0', { timeout: 15000 })
  const flatIndent = await root
    .locator('tbody tr.group-header[data-group="组0"] td')
    .first()
    .evaluate((td) => (td as HTMLElement).style.paddingInlineStart)
  expect(flatIndent, '顶层组行无内联缩进（既有视觉零漂移）').toBe('')
  // 滚动到底 → 窗口切片：末组行（depth=1 子组）缩进与末数据行渲染（虚拟窗口重建路径的 kind 分派）
  await root.locator('.table-scroll').evaluate((wrap) => {
    wrap.scrollTop = wrap.scrollHeight
  })
  await expect(root.locator('tbody tr.group-header[data-group="组15"]')).toContainText('组15', { timeout: 15000 })
  const subIndent = await root
    .locator('tbody tr.group-header[data-group="组15"] td')
    .first()
    .evaluate((td) => (td as HTMLElement).style.paddingInlineStart)
  expect(subIndent, '层级组行 depth 缩进（树形同款公式，逻辑属性 padding-inline-start）').toBe('40px')
  await expect(root.locator('tbody tr[part="row"]').last()).toContainText('15-1号')

  // ⑤ 滚动后折叠末组：窗口内本地过滤生效（不重取——滚动场景折叠语义不变）
  const reqsBeforeScroll = (await stateOf(page, 'table-server-group')).reqs.length
  await root.locator('tbody tr.group-header[data-group="组15"] button.toggle').click()
  await expect(root.locator('tbody tr[part="row"]').last()).not.toContainText('15-1号')
  expect((await stateOf(page, 'table-server-group')).reqs.length).toBe(reqsBeforeScroll)

  // ⑦ dark 主题：组行底色/文字 = token 实际解析值（收紧断言：此前只断「非透明/≠底色」，
  // 与注释「= token 值」不符——现以探针元素解析同款 token 逐值比对）
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'))
  const tokenColors = await page.evaluate(() => {
    const probe = (styleDecl: string): string => {
      const d = document.createElement('div')
      d.style.cssText = styleDecl
      document.body.appendChild(d)
      const v = getComputedStyle(d).backgroundColor
      d.remove()
      return v
    }
    return {
      bgHover: probe('background: var(--oas-color-bg-hover)'),
      textPrimary: probe('background: var(--oas-color-text-primary)'),
    }
  })
  const darkGroupCell = root.locator('tbody tr.group-header[data-group="组15"] td').first()
  const groupBg = await darkGroupCell.evaluate((td) => getComputedStyle(td).backgroundColor)
  expect(groupBg, 'dark 组行背景 = --oas-color-bg-hover 实际解析值').toBe(tokenColors.bgHover)
  const groupText = await darkGroupCell.evaluate((td) => getComputedStyle(td).color)
  expect(groupText, 'dark 组行文字 = --oas-color-text-primary 实际解析值（非刺眼硬编码色）').toBe(
    tokenColors.textPrimary,
  )
  expect(groupText, 'dark 组行文字与背景不同值（可读）').not.toBe(groupBg)
  await page.evaluate(() => document.documentElement.removeAttribute('data-theme'))

  // ⑧ console 零告警
  expect(issues, `console 零告警（实得 ${JSON.stringify(issues)}）`).toEqual([])
})

/**
 * 增量 D：server 分组组行 × 固定列 sticky 接线——组行聚合格与数据行同口径逐格吸附
 * （复用同一 applyColumnOffset offsets）；label 覆盖区含固定列时拆格：固定区 label 格
 * （前导附加列 + fixed-left 前缀，sticky left:0 承载折叠钮/组名/计数）+ 非固定续格逐格
 * 空渲染——深滚全区间组行与数据行吸附同步、组名保持可见。
 * 几何设计（全为让断言非恒真）：容器 520px（clientWidth 518）× 列 120/400/120（行宽 736，
 * 实际滚动上限 scrollLeft=218 > 「行宽 − 单 label 宽 584」= 152——旧单一跨列 label 格在此
 * 越过引擎行盒钳制、组名左缘被裁）；拆格后 label 只覆盖 name 吸附区（152px），218 全区间
 * 全量吸附。断言：label 与数据 name 左缘一致、label 左缘不越出视口、组名 span 完整可见
 * （均为几何断言，滚动前天然=吸附位置的对照在前段，深滚段天然位置 -45/+21 与吸附位置
 * 可区分——断言成立当且仅当拆格吸附真实生效）。
 */
test('table server 分组 × 固定列：组行聚合格/label 格 sticky 与数据行横滚吸附同步', async ({ page }) => {
  const issues = collectConsoleIssues(page)
  await gotoTablePage(page)

  await page.evaluate(() => {
    const el = document.createElement('oas-table')
    el.id = 'table-server-group-fixed'
    el.setAttribute(
      'columns',
      JSON.stringify([
        { key: 'name', title: '名称', fixed: 'left', width: '120px' },
        { key: 'note', title: '备注', width: '400px' },
        {
          key: 'amount',
          title: '金额',
          aggregate: true,
          type: 'number',
          fixed: 'right',
          width: '120px',
        },
      ]),
    )
    el.setAttribute('row-model', 'server')
    el.setAttribute('total', '4')
    el.setAttribute('group-by', 'dept')
    el.setAttribute('table-layout', 'fixed')
    el.style.width = '520px'
    el.setAttribute('data', '[]')
    el.addEventListener('oas-rows-request', (e) => {
      const d = (e as CustomEvent).detail
      setTimeout(() => {
        if (d.reason !== 'init') return
        el.setAttribute(
          'data',
          JSON.stringify([
            {
              kind: 'group',
              groupKey: '研发',
              groupLabel: '研发组',
              groupCount: 2,
              aggregates: { amount: 90 },
            },
            {
              kind: 'data',
              key: 'a1',
              name: '张三',
              note: '备注甲内容',
              amount: 50,
            },
            {
              kind: 'data',
              key: 'a2',
              name: '李四',
              note: '备注乙内容',
              amount: 40,
            },
            {
              kind: 'group',
              groupKey: '销售',
              groupLabel: '销售组',
              groupCount: 1,
              aggregates: { amount: 60 },
            },
            {
              kind: 'data',
              key: 'b1',
              name: '王五',
              note: '备注丙内容',
              amount: 60,
            },
          ]),
        )
      }, 0)
    })
    document.body.prepend(el)
  })

  const root = page.locator('#table-server-group-fixed')
  await expect(root.locator('tbody tr.group-header[data-group="研发"]')).toBeAttached({ timeout: 15000 })
  await expect(root.locator('tbody tr[part="row"]')).toHaveCount(3)

  // 吸附语义：组行聚合格（fixed-right）与 label 格（覆盖 fixed-left 叶子）写 sticky
  const stickyOf = (sel: string) =>
    root.locator(`tbody tr.group-header[data-group="研发"] ${sel}`).evaluate((td) => {
      const cs = getComputedStyle(td)
      return { position: cs.position, fixed: td.getAttribute('data-fixed') }
    })
  expect(await stickyOf('td[data-col="amount"]'), '组行聚合格 sticky（fixed-right）').toEqual({
    position: 'sticky',
    fixed: 'right',
  })
  expect(await stickyOf('td:first-child'), '组行 label 格 sticky（fixed-left，跨列格左缘吸附）').toEqual({
    position: 'sticky',
    fixed: 'left',
  })

  // 横向滚动前：组行与数据行固定格几何逐一对齐（同口径吸附）
  const geom = async () =>
    page.evaluate(() => {
      const el = document.querySelector('#table-server-group-fixed')!
      const rect = (td: Element): { left: number; right: number } => {
        const r = td.getBoundingClientRect()
        return {
          left: Math.round(r.left * 100) / 100,
          right: Math.round(r.right * 100) / 100,
        }
      }
      const group = el.shadowRoot!.querySelector('tbody tr.group-header')!
      const data = el.shadowRoot!.querySelector('tbody tr[part="row"]')!
      return {
        label: rect(group.querySelector('td')!),
        dataName: rect(data.querySelector('td[data-col="name"]')!),
        agg: rect(group.querySelector('td[data-col="amount"]')!),
        dataAmount: rect(data.querySelector('td[data-col="amount"]')!),
      }
    })
  const before = await geom()
  expect(Math.abs(before.label.left - before.dataName.left), '滚动前 label 格与数据行固定列左缘对齐').toBeLessThan(1)
  expect(Math.abs(before.agg.right - before.dataAmount.right), '滚动前聚合格与数据行固定列右缘对齐').toBeLessThan(1)

  // 横向滚动到实际上限（容器 518 → 行宽 736 − 518 = 218；超出旧单格钳制窗口 152——
  // 旧结构下组名左缘在此被裁，拆格后 label 只覆盖固定区，全区间与数据行同步）
  await root.locator('.table-scroll').evaluate((wrap) => {
    ;(wrap as HTMLElement).scrollLeft = 999
  })
  await page.waitForFunction(
    () => {
      const el = document.querySelector('#table-server-group-fixed')!
      return (el.shadowRoot!.querySelector('.table-scroll') as HTMLElement).scrollLeft >= 200
    },
    null,
    { timeout: 5000 },
  )
  const after = await geom()
  const viewportLeft = await root.locator('.table-scroll').evaluate((w) => {
    const r = (w as HTMLElement).getBoundingClientRect()
    return Math.round(r.left * 100) / 100
  })
  expect(Math.abs(after.label.left - after.dataName.left), '深滚后 label 格与数据行固定列左缘一致').toBeLessThan(1)
  expect(Math.abs(after.agg.right - after.dataAmount.right), '深滚后聚合格与数据行固定列右缘一致').toBeLessThan(1)
  // 组行信息完整可见（几何断言）：label 格左缘不越出视口（拆格前实测 -45 被裁）
  expect(after.label.left, '深滚后 label 左缘不越出视口（组名不被裁）').toBeGreaterThanOrEqual(viewportLeft - 1)
  // 组名文本 span 完整落在视口内（左缘 ≥ 视口左缘）——「组名完整可见」的直接证据
  const nameSpanBox = await root
    .locator('tbody tr.group-header[data-group="研发"] td:first-child span:not(.group-count)')
    .evaluate((s) => {
      const r = (s as HTMLElement).getBoundingClientRect()
      return {
        left: Math.round(r.left * 100) / 100,
        right: Math.round(r.right * 100) / 100,
      }
    })
  expect(nameSpanBox.left, '组名 span 左缘不越出视口（完整可见）').toBeGreaterThanOrEqual(viewportLeft - 1)
  await expect(root.locator('tbody tr.group-header[data-group="研发"] td:first-child')).toContainText('研发组')

  // 暗色：固定区 label / 聚合格的背景与文字颜色必须等于对应 token 的计算值（探针现算，
  // 不写硬编码色）——sticky 格须不透明且随 token 翻转，否则深滚时底层内容透出、暗色下文字不可读
  const readGroupColors = () =>
    page.evaluate(() => {
      const token = (prop: 'color' | 'background-color', name: string): string => {
        const probe = document.createElement('div')
        probe.style.setProperty(prop, `var(${name})`)
        document.body.appendChild(probe)
        const v = getComputedStyle(probe).getPropertyValue(prop)
        probe.remove()
        return v
      }
      const el = document.querySelector('#table-server-group-fixed')!
      const group = el.shadowRoot!.querySelector('tbody tr.group-header[data-group="研发"]')!
      const cell = (td: Element) => {
        const cs = getComputedStyle(td)
        return { bg: cs.backgroundColor, color: cs.color }
      }
      return {
        label: cell(group.querySelector('td:first-child')!),
        agg: cell(group.querySelector('td[data-col="amount"]')!),
        // 组行分节头底色 token（tr.group-header td 规则）与正文文字 token（:host 继承）
        bgHover: token('background-color', '--oas-color-bg-hover'),
        textPrimary: token('color', '--oas-color-text-primary'),
      }
    })
  const lightColors = await readGroupColors()
  expect(lightColors.label.bg, '亮色固定区 label 背景 = bg-hover token').toBe(lightColors.bgHover)
  expect(lightColors.label.color, '亮色固定区 label 文字 = text-primary token').toBe(lightColors.textPrimary)
  await page.evaluate(() => document.documentElement.classList.add('dark'))
  // 暗色切换可能有过渡插值：轮询到格子与 token 同值（同一次 evaluate 内取两侧，避免读到跨帧快照）
  await expect
    .poll(async () => {
      const c = await readGroupColors()
      return (
        c.label.bg === c.bgHover &&
        c.agg.bg === c.bgHover &&
        c.label.color === c.textPrimary &&
        c.agg.color === c.textPrimary
      )
    })
    .toBe(true)
  const darkColors = await readGroupColors()
  expect(darkColors.label.bg, '暗色固定区 label 背景 = 暗色 bg-hover token 计算值').toBe(darkColors.bgHover)
  expect(darkColors.agg.bg, '暗色聚合格背景 = 暗色 bg-hover token 计算值').toBe(darkColors.bgHover)
  expect(darkColors.label.color, '暗色固定区 label 文字 = 暗色 text-primary token 计算值').toBe(darkColors.textPrimary)
  expect(darkColors.agg.color, '暗色聚合格文字 = 暗色 text-primary token 计算值').toBe(darkColors.textPrimary)
  // 反面证据：token 确实翻转（否则上面的等同断言可能是「两边都停在亮色」而恒真）
  expect(darkColors.bgHover, '暗色 bg-hover 与亮色不同（token 暗色变体生效）').not.toBe(lightColors.bgHover)
  expect(darkColors.textPrimary, '暗色 text-primary 与亮色不同（token 暗色变体生效）').not.toBe(lightColors.textPrimary)
  // sticky 格必须不透明（透明会让深滚时底层数据格透出）
  const opaque = (bg: string): boolean => !/^(transparent|rgba\(0, 0, 0, 0\))$/.test(bg)
  expect(opaque(darkColors.label.bg), '暗色固定区 label 格背景不透明').toBe(true)
  expect(opaque(darkColors.agg.bg), '暗色聚合格背景不透明').toBe(true)

  expect(issues, `console 零告警（实得 ${JSON.stringify(issues)}）`).toEqual([])
  await page.evaluate(() => {
    document.documentElement.classList.remove('dark')
    document.querySelector('#table-server-group-fixed')?.remove()
  })
})

/**
 * 增量 D 补充：checkable × 仅 fixed-right（无 fixed-left 前缀）——前导附加列只做空占位吸附，
 * 组名放非固定续格。几何断言均为现算矩形（不写死 px），证明占位格不吃数据勾选格宽度、
 * 组名不挤进勾选列。
 */
test('table server 分组 × 固定列（checkable + 仅 fixed-right）：附加列空占位格与数据勾选格同宽，组名不落占位格', async ({
  page,
}) => {
  const issues = collectConsoleIssues(page)
  await gotoTablePage(page)

  await page.evaluate(() => {
    const el = document.createElement('oas-table')
    el.id = 'table-server-group-check-fixed'
    el.setAttribute(
      'columns',
      JSON.stringify([
        { key: 'name', title: '名称', width: '200px' },
        { key: 'note', title: '备注', width: '240px' },
        {
          key: 'amount',
          title: '金额',
          aggregate: true,
          type: 'number',
          fixed: 'right',
          width: '120px',
        },
      ]),
    )
    el.setAttribute('row-model', 'server')
    el.setAttribute('total', '2')
    el.setAttribute('group-by', 'dept')
    el.setAttribute('checkable', '')
    el.setAttribute('table-layout', 'fixed')
    el.style.width = '520px'
    el.setAttribute('data', '[]')
    el.addEventListener('oas-rows-request', (e) => {
      const d = (e as CustomEvent).detail
      setTimeout(() => {
        if (d.reason !== 'init') return
        el.setAttribute(
          'data',
          JSON.stringify([
            {
              kind: 'group',
              groupKey: '研发',
              groupLabel: '研发组',
              groupCount: 2,
              aggregates: { amount: 90 },
            },
            {
              kind: 'data',
              key: 'a1',
              name: '张三',
              note: '备注甲',
              amount: 50,
            },
            {
              kind: 'data',
              key: 'a2',
              name: '李四',
              note: '备注乙',
              amount: 40,
            },
          ]),
        )
      }, 0)
    })
    document.body.prepend(el)
  })

  const root = page.locator('#table-server-group-check-fixed')
  await expect(root.locator('tbody tr.group-header[data-group="研发"]')).toBeAttached({ timeout: 15000 })
  await expect(root.locator('tbody tr[part="row"]')).toHaveCount(2)

  const boxes = await page.evaluate(() => {
    const el = document.querySelector('#table-server-group-check-fixed')!
    const round = (n: number): number => Math.round(n * 100) / 100
    const box = (node: Element) => {
      const r = node.getBoundingClientRect()
      return {
        left: round(r.left),
        right: round(r.right),
        width: round(r.width),
      }
    }
    const group = el.shadowRoot!.querySelector('tbody tr.group-header[data-group="研发"]')!
    const data = el.shadowRoot!.querySelector('tbody tr[part="row"]')!
    const gTds = [...group.querySelectorAll('td')] as HTMLTableCellElement[]
    const dTds = [...data.querySelectorAll('td')] as HTMLTableCellElement[]
    const carrier = gTds.find((td) => (td.textContent ?? '').includes('研发组'))!
    return {
      spacer: {
        box: box(gTds[0]!),
        fixed: gTds[0]!.getAttribute('data-fixed'),
        left: gTds[0]!.style.left,
        text: gTds[0]!.textContent ?? '',
        hasGroupName: (gTds[0]!.textContent ?? '').includes('研发组'),
        hasToggle: gTds[0]!.querySelector('button.toggle') !== null,
      },
      carrier: {
        box: box(carrier),
        fixed: carrier.getAttribute('data-fixed'),
        text: carrier.textContent ?? '',
      },
      dataCheck: {
        box: box(dTds[0]!),
        className: dTds[0]!.className,
        fixed: dTds[0]!.getAttribute('data-fixed'),
      },
      groupCells: gTds.map((td) => ({
        col: td.getAttribute('data-col'),
        span: td.colSpan,
        fixed: td.getAttribute('data-fixed'),
      })),
      groupSpanSum: gTds.reduce((n, td) => n + td.colSpan, 0),
      dataSpanSum: dTds.reduce((n, td) => n + td.colSpan, 0),
    }
  })

  // 数据行勾选格（前导附加列）是对照基准：占位格与它同宽同左缘
  expect(boxes.dataCheck.className, '数据行首格是勾选格').toContain('check-cell')
  expect(boxes.dataCheck.fixed, '数据勾选格吸附（hasFixed）').toBe('left')
  expect(boxes.spacer.fixed, '组行附加列空占位格吸附').toBe('left')
  expect(boxes.spacer.left).toBe('0px')
  expect(
    Math.abs(boxes.spacer.box.width - boxes.dataCheck.box.width),
    '占位格与数据勾选格等宽（几何比较）',
  ).toBeLessThan(1)
  expect(Math.abs(boxes.spacer.box.left - boxes.dataCheck.box.left), '占位格与数据勾选格同左缘').toBeLessThan(1)
  // 组名承载格紧贴占位格右缘：不重叠、不留缝
  expect(boxes.carrier.box.left, '组名承载格左缘 = 占位格右缘').toBeGreaterThanOrEqual(boxes.spacer.box.right - 1)
  expect(Math.abs(boxes.carrier.box.left - boxes.spacer.box.right), '组名承载格与占位格无缝相邻').toBeLessThan(1)
  // 组名 / 折叠钮 / 计数都不落在占位格里（不挤进勾选列宽度）
  expect(boxes.spacer.text, '占位格为空').toBe('')
  expect(boxes.spacer.hasGroupName, '组名不落在占位格').toBe(false)
  expect(boxes.spacer.hasToggle, '折叠钮不落在占位格').toBe(false)
  expect(boxes.carrier.text).toContain('研发组')
  expect(boxes.carrier.fixed, '组名承载格为非固定格').toBe(null)
  // 行宽闭合：组行与数据行 ΣcolSpan 相等（= 勾选 1 + 全列 3）
  expect(boxes.groupSpanSum, '组行 ΣcolSpan 与数据行同构').toBe(boxes.dataSpanSum)
  expect(boxes.groupSpanSum).toBe(4)
  // 聚合格（fixed-right）照常吸附
  expect(boxes.groupCells[boxes.groupCells.length - 1]!.fixed, '组行聚合格吸附（fixed-right）').toBe('right')

  expect(issues, `console 零告警（实得 ${JSON.stringify(issues)}）`).toEqual([])
  await page.evaluate(() => document.querySelector('#table-server-group-check-fixed')?.remove())
})

/**
 * 交叉审修复批回归：按列聚合 × 可展开行的列位几何 + total 数据行口径。
 label 跨度只计前导附加列 + 首个聚合列之前的叶子列，尾部展开列逐格补占位——
 * 聚合格与数据行同列位、不与展开列重叠（此前 labelSpan 把尾部展开列计入导致整行右移
 * 一列、金额列被 label 覆盖、聚合值落到展开箭头列下方）。
 `total` 只计数据行（组行是装饰行不计入）——分页页数按数据行算（fixture 示范 +
 * 页数断言双锁定）。
 */
test('table server 分组修复批：按列聚合 × 可展开行列位几何 + total 数据行口径（分页页数）+ console 零告警', async ({
  page,
}) => {
  const issues = collectConsoleIssues(page)
  await gotoTablePage(page)

  await page.evaluate(() => {
    const el = document.createElement('oas-table')
    el.id = 'table-server-group-fix'
    el.setAttribute(
      'columns',
      JSON.stringify([
        { key: 'name', title: '名称' },
        { key: 'amount', title: '金额', aggregate: true, type: 'number' },
      ]),
    )
    el.setAttribute('row-model', 'server')
    // total 只计数据行（4 数据行；组行是装饰行不计入——错误示范 rows.length=6 会算出 3 页）
    el.setAttribute('total', '4')
    el.setAttribute('pagination', '')
    el.setAttribute('page-size', '2')
    el.setAttribute('group-by', 'dept')
    el.setAttribute('data', '[]')
    const state = { reqs: [] as Array<{ requestId: number; reason: string }> }
    ;(window as any)['__srvState_table-server-group-fix'] = state
    el.addEventListener('oas-rows-request', (e) => {
      const d = (e as CustomEvent).detail
      state.reqs.push({ requestId: d.requestId, reason: d.reason })
      setTimeout(() => {
        const rows = [
          {
            kind: 'group',
            groupKey: '研发',
            groupLabel: '研发组',
            groupCount: 2,
            aggregates: { amount: 130 },
          },
          {
            kind: 'data',
            key: 'a1',
            name: '张三',
            amount: 70,
            dept: '研发',
            expand: '<p>张三明细</p>',
          },
          { kind: 'data', key: 'a2', name: '李四', amount: 60, dept: '研发' },
          {
            kind: 'group',
            groupKey: '销售',
            groupLabel: '销售组',
            groupCount: 2,
          },
          { kind: 'data', key: 'b1', name: '王五', amount: 40, dept: '销售' },
          { kind: 'data', key: 'b2', name: '赵六', amount: 30, dept: '销售' },
        ]
        el.setAttribute('data', JSON.stringify(rows))
      }, 0)
    })
    const host = document.createElement('div')
    host.style.cssText = 'position:fixed;left:8px;top:8px;z-index:2147483647;background:#fff;padding:4px'
    host.appendChild(el)
    document.body.appendChild(host)
  })
  const root = page.locator('#table-server-group-fix')
  await page.waitForFunction(() => (window as any)['__srvState_table-server-group-fix'].reqs.length >= 1, null, {
    timeout: 15000,
  })
  await expect(root.locator('tbody tr.group-header[data-group="研发"]')).toContainText('研发组')

  // ① 格子序列：label 格（colSpan=1，无附加列 + name 叶子）+ amount 聚合格 + 尾部展开占位格
  const devTds = root.locator('tbody tr.group-header[data-group="研发"] td')
  await expect(devTds).toHaveCount(3)
  await expect(devTds.nth(1)).toHaveAttribute('data-col', 'amount')
  await expect(devTds.nth(1)).toHaveAttribute('part', 'cell')
  await expect(devTds.nth(1)).toHaveText('130')
  await expect(devTds.nth(1)).toHaveClass(/align-right/)
  // 无 aggregates 的组行同形（表级形态统一）：聚合格留空、尾部占位格在位
  const salesTds = root.locator('tbody tr.group-header[data-group="销售"] td')
  await expect(salesTds).toHaveCount(3)
  await expect(salesTds.nth(1)).toHaveAttribute('data-col', 'amount')
  await expect(salesTds.nth(1)).toHaveText('')

  // ② 几何：聚合格与数据行 amount 列同列位；不与尾部展开列重叠
  const aggBox = await devTds.nth(1).evaluate((td) => {
    const r = (td as HTMLElement).getBoundingClientRect()
    return { x: r.x, right: r.right }
  })
  const dataAmountBox = await root.locator('tbody tr[data-key="a1"] td[data-col="amount"]').evaluate((td) => {
    const r = (td as HTMLElement).getBoundingClientRect()
    return { x: r.x, right: r.right }
  })
  expect(Math.abs(aggBox.x - dataAmountBox.x), '聚合格与数据行 amount 列同列位（不再右移一列）').toBeLessThan(2)
  const expandBox = await root.locator('tbody tr[data-key="a1"] td.expand-toggle-cell').evaluate((td) => {
    const r = (td as HTMLElement).getBoundingClientRect()
    return { x: r.x }
  })
  expect(aggBox.right, '聚合格右缘不越过尾部展开列左缘（不与展开箭头列重叠）').toBeLessThanOrEqual(expandBox.x + 1)

  // ③ 分页页数按数据行算：total=4 数据行 / pageSize 2 → 2 页（若误把组行计入 total=6 → 3 页）
  const pageButtons = await root.locator('.pagination oas-pagination').evaluate((p) => {
    const sr = (p as HTMLElement).shadowRoot
    return sr ? [...sr.querySelectorAll<HTMLElement>('[part="page"]')].map((b) => b.textContent!.trim()) : []
  })
  expect(pageButtons, '分页页数按数据行算（组行不计入 total 口径）').toEqual(['1', '2'])

  // ④ console 零告警
  expect(issues, `console 零告警（实得 ${JSON.stringify(issues)}）`).toEqual([])
})

/**
 * 数据层缓存真实浏览器回归：createServerSource 默认缓存下翻页往返命中
 * 不重调 fetchRows（调用计数不增 + 渲染层回填的是缓存内容——代次标记区分）、
 * refresh({ purge: true }) 清空全部缓存后各键全重取、console 零告警。
 *
 * helper 用例走真实构建产物（serveBuiltUi 路由映射 dist + 动态 import，同上方
 * 竞态用例）；fetchRows 每次调用给行名加代次前缀（第 n 次 → 「行n-下标」），
 * 「渲染行代次 = 历史调用代次」即「内容来自缓存」的可观测证据。
 */
test('table server helper 缓存：翻页往返命中不重调 fetchRows + purge 清空重取 + console 零告警', async ({ page }) => {
  const issues = collectConsoleIssues(page)
  await serveBuiltUi(page)
  await gotoTablePage(page)

  await page.evaluate(async () => {
    const moduleUrl = '/__qa_ui__/data/table/advanced/server-rows.js'
    const { createServerSource } = (await import(moduleUrl)) as {
      createServerSource: (
        table: HTMLElement,
        options: Record<string, unknown>,
      ) => { refresh(options?: { purge?: boolean }): void; destroy(): void }
    }
    const el = document.createElement('oas-table')
    el.id = 'table-server-cache'
    el.setAttribute('columns', JSON.stringify([{ key: 'name', title: '名称', sortable: true }]))
    const host = document.createElement('div')
    host.style.cssText = 'position:fixed;left:8px;top:8px;z-index:2147483647;background:#fff;padding:4px'
    host.appendChild(el)
    document.body.appendChild(host)
    const state = { fetches: 0 }
    ;(window as any)['__srvState_table-server-cache'] = state
    let count = 0
    const source = createServerSource(el, {
      total: 40,
      fetchRows: (req: { start: number; end: number }) => {
        count++
        state.fetches = count
        const gen = count
        return new Promise((resolve) =>
          setTimeout(
            () =>
              resolve({
                rows: Array.from({ length: req.end - req.start }, (_, i) => ({
                  id: `r${req.start + i}`,
                  name: `行${gen}-${req.start + i}`,
                })),
                total: 40,
              }),
            20,
          ),
        )
      },
    })
    ;(window as any)['__srvSource_table-server-cache'] = source
  })

  const root = page.locator('#table-server-cache')
  const stateOf = () => page.evaluate(() => (window as any)['__srvState_table-server-cache'].fetches as number)

  // ① init（第 1 次取数）→ 首屏渲染代次 1 内容
  await expect(root.locator('tbody tr[part="row"]').first()).toContainText('行1-0', { timeout: 15000 })
  expect(await stateOf(), 'init 恰 1 次取数').toBe(1)

  // ② 翻页 2（第 2 次取数）→ 页 2 内容渲染
  await page.evaluate(() => document.querySelector('#table-server-cache')!.setAttribute('current', '2'))
  await expect(root.locator('tbody tr[part="row"]').first()).toContainText('行2-10', { timeout: 15000 })
  expect(await stateOf()).toBe(2)

  // ③ 翻回页 1：同键命中缓存——不调 fetchRows（计数不增）且渲染层回填的是缓存内容（代次 1）
  await page.evaluate(() => document.querySelector('#table-server-cache')!.setAttribute('current', '1'))
  await expect(root.locator('tbody tr[part="row"]').first()).toContainText('行1-0', { timeout: 15000 })
  expect(await stateOf(), '翻页往返命中缓存：fetchRows 调用计数不增').toBe(2)

  // ④ refresh({ purge: true })：清空全部缓存 + 强制重取当前页（页 1）→ 计数 +1、内容换新代次（第 3 次）
  await page.evaluate(() => (window as any)['__srvSource_table-server-cache'].refresh({ purge: true }))
  await expect(root.locator('tbody tr[part="row"]').first()).toContainText('行3-0', { timeout: 15000 })
  expect(await stateOf(), 'purge 后当前页重新取数').toBe(3)

  // ⑤ purge 后翻页 2：页 2 缓存已随 purge 清空 → 重新取数（第 4 次、代次 4）
  await page.evaluate(() => document.querySelector('#table-server-cache')!.setAttribute('current', '2'))
  await expect(root.locator('tbody tr[part="row"]').first()).toContainText('行4-10', { timeout: 15000 })
  expect(await stateOf(), 'purge 后各键缓存已清：翻页重新取数').toBe(4)

  // ⑥ purge 的强刷自身取数（第 3 次）已重新写入页1 缓存：翻回页1 命中不重取——
  // 「purge 清全部」由 ⑤（页2 重取）覆盖，此处固化 purge 后缓存链路完好（purge 不是禁用缓存）
  await page.evaluate(() => document.querySelector('#table-server-cache')!.setAttribute('current', '1'))
  await expect(root.locator('tbody tr[part="row"]').first()).toContainText('行3-0', { timeout: 15000 })
  expect(await stateOf(), 'purge 强刷写入的缓存正常命中（purge 后缓存仍在工作）').toBe(4)

  // ⑦ console 零告警
  expect(issues, `console 零告警（实得 ${JSON.stringify(issues)}）`).toEqual([])
})

/**
 * 缓存键分组维度（修复批）：createServerSource 的缓存键含`groupBy`——
 * 同区间/排序/过滤不同分组各自取数（不会拿 A 分组缓存顶 B 分组的页），回切原分组命中
 * 缓存不重调 fetchRows；fetchRows 收到 detail.groupBy 透传（契约在 helper 侧补齐）。
 * 走真实构建产物（同上方 helper 用例）；每次取数内容带代次标记，渲染层代次即可区分
 * 「缓存命中」与「重新取数」。
 */
test('table server helper 缓存 × 分组：group-by 切换重取新分组 + 回切命中原分组缓存 + groupBy 透传 + console 零告警', async ({
  page,
}) => {
  const issues = collectConsoleIssues(page)
  await serveBuiltUi(page)
  await gotoTablePage(page)

  await page.evaluate(async () => {
    const moduleUrl = '/__qa_ui__/data/table/advanced/server-rows.js'
    const { createServerSource } = (await import(moduleUrl)) as {
      createServerSource: (table: HTMLElement, options: Record<string, unknown>) => { destroy(): void }
    }
    const el = document.createElement('oas-table')
    el.id = 'table-server-cache-group'
    el.setAttribute('columns', JSON.stringify([{ key: 'name', title: '名称' }]))
    // row-model / total 由 helper 创建时写入（其监听先挂、激活 init 即被接住——
    // 预写 data 会挡首载兜底刷新，故不设；group-by 先设好让 init 请求即携带分组键）
    el.setAttribute('group-by', 'dept')
    const host = document.createElement('div')
    host.style.cssText = 'position:fixed;left:8px;top:8px;z-index:2147483647;background:#fff;padding:4px'
    host.appendChild(el)
    document.body.appendChild(host)
    const state = {
      fetches: 0,
      /** fetchRows 收到的 groupBy 序列（透传断言输入） */
      groupBys: [] as Array<string | undefined>,
    }
    ;(window as any)['__srvState_table-server-cache-group'] = state
    let count = 0
    const source = createServerSource(el, {
      total: 6,
      fetchRows: (req: { groupBy?: string }) => {
        count++
        state.fetches = count
        state.groupBys.push(req.groupBy)
        const gen = count
        const label = req.groupBy === 'city' ? '销售' : '研发'
        return new Promise((resolve) =>
          setTimeout(
            () =>
              resolve({
                rows: [
                  {
                    kind: 'group',
                    groupKey: `${req.groupBy}-g`,
                    groupLabel: `${label}组·代次${gen}`,
                    groupCount: 2,
                  },
                  {
                    kind: 'data',
                    key: `${req.groupBy}-a`,
                    name: `${label}-${gen}-甲`,
                  },
                  {
                    kind: 'data',
                    key: `${req.groupBy}-b`,
                    name: `${label}-${gen}-乙`,
                  },
                ],
                total: 6,
              }),
            20,
          ),
        )
      },
    })
    ;(window as any)['__srvSource_table-server-cache-group'] = source
  })

  const root = page.locator('#table-server-cache-group')
  const stateOf = () =>
    page.evaluate(
      () =>
        (window as any)['__srvState_table-server-cache-group'] as {
          fetches: number
          groupBys: Array<string | undefined>
        },
    )

  // ① init：fetchRows 收到 groupBy='dept'（透传），渲染 dept 分组（代次 1）
  await expect(root.locator('tbody tr.group-header').first()).toContainText('研发组·代次1', { timeout: 15000 })
  let state = await stateOf()
  expect(state.fetches, 'init 恰 1 次取数').toBe(1)
  expect(state.groupBys[0], 'detail.groupBy 原样透传 fetcher').toBe('dept')

  // ② 切分组 dept → city：groupBy 进缓存键 → 不同键 → 重新取数（代次 2），渲染 city 分组
  await page.evaluate(() => document.querySelector('#table-server-cache-group')!.setAttribute('group-by', 'city'))
  await expect(root.locator('tbody tr.group-header').first()).toContainText('销售组·代次2', { timeout: 15000 })
  state = await stateOf()
  expect(state.fetches, '不同分组是新查询：重新取数（不会拿 dept 缓存顶 city 页）').toBe(2)
  expect(state.groupBys[1]).toBe('city')

  // ③ 回切 city → dept：同键（区间/排序/过滤全同，groupBy 回到 dept）命中缓存——
  // 不调 fetchRows（计数不增）且渲染的是 dept 的首次取数内容（代次 1）
  await page.evaluate(() => document.querySelector('#table-server-cache-group')!.setAttribute('group-by', 'dept'))
  await expect(root.locator('tbody tr.group-header').first()).toContainText('研发组·代次1', { timeout: 15000 })
  state = await stateOf()
  expect(state.fetches, '分组回切命中 groupBy 键维度的缓存条目').toBe(2)

  // ④ console 零告警
  expect(issues, `console 零告警（实得 ${JSON.stringify(issues)}）`).toEqual([])
})

/**
 * 兼容批（server 分组 × column-virtual 取代降级方案）：组行参与列窗口——
 * 初始窗口组行逐格与数据行同构（ΣcolSpan 闭合、聚合值列位对齐）；横向滚动窗口切换后
 * 组行 label 按 current 可见集重算（不跨窗口错位、不吞占位格、聚合列滚出窗口即不渲染）；
 * 滚动态折叠本地过滤可用；dark 组行 token 可读；console 零告警（无降级 devWarn）。
 */
test('table server 分组 × column-virtual：组行参与列窗口（滚动重算/逐格同构/折叠可用）+ dark 可读 + console 零告警', async ({
  page,
}) => {
  const issues = collectConsoleIssues(page)
  await gotoTablePage(page)

  // 注入 32 列宽表 + server 分组 + column-virtual 组合 fixture（mock 宿主回填混合行）
  await page.evaluate(() => {
    const el = document.createElement('oas-table')
    el.id = 'table-server-group-colvirtual'
    el.setAttribute(
      'columns',
      JSON.stringify([
        { key: 'name', title: '名称' },
        { key: 'amount', title: '金额', aggregate: true, type: 'number' },
        ...Array.from({ length: 30 }, (_, i) => ({
          key: `c${i}`,
          title: `列${i}`,
          width: '80px',
        })),
      ]),
    )
    el.setAttribute('row-model', 'server')
    el.setAttribute('total', '5')
    el.setAttribute('group-by', 'dept')
    el.setAttribute('column-virtual', '')
    el.setAttribute('data', '[]')
    const state = {
      reqs: [] as Array<{
        requestId: number
        reason: string
        groupBy?: string
      }>,
    }
    ;(window as any)['__srvState_table-server-group-colvirtual'] = state
    el.addEventListener('oas-rows-request', (e) => {
      const d = (e as CustomEvent).detail
      state.reqs.push({
        requestId: d.requestId,
        reason: d.reason,
        groupBy: d.groupBy,
      })
      // mock 宿主异步回填（对齐真实 fetch 时序）：组行 + 组内数据行按宿主顺序
      setTimeout(() => {
        el.setAttribute(
          'data',
          JSON.stringify([
            {
              kind: 'group',
              groupKey: '研发',
              groupLabel: '研发组',
              groupCount: 2,
              aggregates: { amount: 90 },
            },
            { kind: 'data', key: 'a1', name: '张三', amount: 50, dept: '研发' },
            { kind: 'data', key: 'a2', name: '李四', amount: 40, dept: '研发' },
            {
              kind: 'group',
              groupKey: '销售',
              groupLabel: '销售组',
              groupCount: 1,
              aggregates: { amount: 60 },
            },
            { kind: 'data', key: 'b1', name: '王五', amount: 60, dept: '销售' },
          ]),
        )
      }, 0)
    })
    const host = document.createElement('div')
    host.style.cssText = 'position:fixed;left:8px;top:8px;width:520px;z-index:2147483647;background:#fff;padding:4px'
    host.appendChild(el)
    document.body.appendChild(host)
  })

  // ① init 请求 detail 携带 groupBy（协议落地面，组合下取数口径不变）
  await page.waitForFunction(() => (window as any)['__srvState_table-server-group-colvirtual'].reqs.length >= 1, null, {
    timeout: 15000,
  })
  const state = await stateOf(page, 'table-server-group-colvirtual')
  expect(state.reqs[0]).toMatchObject({
    requestId: 1,
    reason: 'init',
    groupBy: 'dept',
  })

  const root = page.locator('#table-server-group-colvirtual')
  /** 组行/数据行的 td colSpan 序列（格几何同构断言用） */
  const spansOf = (selector: string): Promise<number[]> =>
    page.evaluate(
      ({ selector }) => {
        const el = document.querySelector('#table-server-group-colvirtual')!
        const tr = el.shadowRoot!.querySelector(selector)!
        return [...tr.querySelectorAll('td')].map((td) => (td as HTMLTableCellElement).colSpan)
      },
      { selector },
    )

  // ② 初始窗口（scrollLeft=0）：组行 label 独立承载格 + 聚合值与数据行同列位；逐格与数据行同构
  await expect(root.locator('tbody tr.group-header[data-group="研发"]')).toContainText('研发组', { timeout: 15000 })
  await expect(root.locator('tbody tr.group-header[data-group="研发"]')).toContainText('2')
  const amountTd = root.locator('tbody tr.group-header[data-group="研发"] td[data-col="amount"]')
  await expect(amountTd).toHaveText('90')
  await expect(amountTd).toHaveClass(/align-right/)
  const dataSpansInit = await spansOf('tbody tr[part="row"]')
  const groupSpansInit = await spansOf('tbody tr.group-header[data-group="研发"]')
  expect(
    dataSpansInit.reduce((a, b) => a + b, 0),
    '数据行 ΣcolSpan = 全列 32（窗口列 + 占位归并）',
  ).toBe(32)
  expect(groupSpansInit, '组行逐格 colSpan 序列与数据行同构（首格 label 承载 name 列）').toEqual(dataSpansInit)
  // 表头窗口与表体窗口一致（横向虚拟既有口径在组合下不破）
  const headKeysInit = await page.evaluate(() => {
    const el = document.querySelector('#table-server-group-colvirtual')!
    return [...el.shadowRoot!.querySelectorAll('thead th[data-key]')].map((th) => th.getAttribute('data-key'))
  })
  const dataKeysInit = await page.evaluate(() => {
    const el = document.querySelector('#table-server-group-colvirtual')!
    const row = el.shadowRoot!.querySelector('tbody tr[part="row"]')!
    return [...row.querySelectorAll('td[data-col]')].map((td) => td.getAttribute('data-col'))
  })
  expect(headKeysInit, '表头窗口列与表体窗口列一一对应').toEqual(dataKeysInit)

  // ③ 横向滚动窗口切换：组行 label 重算——聚合列滚出窗口不再渲染、label 并入首个真实列格
  await root.locator('.table-scroll').evaluate((wrap) => {
    wrap.scrollLeft = 2000
    wrap.dispatchEvent(new Event('scroll'))
  })
  await page.waitForFunction(
    () => {
      const el = document.querySelector('#table-server-group-colvirtual')!
      const first = el.shadowRoot!.querySelector('tbody tr[part="row"] td')!
      return first.getAttribute('data-col') !== 'name'
    },
    null,
    { timeout: 10000 },
  )
  // 列窗口落定后再读 DOM / 再点折叠钮：横向滚动帧会整帧重建 tbody（含组行），
  // 滚动后的重算可能跨多帧。在风暴中读到的组行/colSpan 与点击命中的折叠钮可能是
  // 即将被替换的旧节点（点击落在脱离文档的节点上则静默无效果）。等 tbody 重建静默
  // 后再动作，断言口径不变（下方仍是精确 count / aria-expanded）。
  await waitForTableMutationQuiet(page, 'table-server-group-colvirtual')
  const amountGone = await page.evaluate(() => {
    const el = document.querySelector('#table-server-group-colvirtual')!
    return el.shadowRoot!.querySelectorAll('tbody tr.group-header[data-group="研发"] td[data-col="amount"]').length
  })
  expect(amountGone, '聚合列滚出窗口后组行无其聚合格（窗口外不渲染）').toBe(0)
  const carrierInfo = await page.evaluate(() => {
    const el = document.querySelector('#table-server-group-colvirtual')!
    const g = el.shadowRoot!.querySelector('tbody tr.group-header[data-group="研发"]')!
    const carrier = [...g.querySelectorAll('td')].find((td) => (td.textContent ?? '').includes('研发组'))!
    return {
      hasCol: carrier.hasAttribute('data-col'),
      isPlaceholder: carrier.classList.contains('col-virtual-placeholder'),
    }
  })
  expect(carrierInfo.hasCol, '窗口前移后 label 并入首个可见真实列格').toBe(true)
  expect(carrierInfo.isPlaceholder, 'label 不落入占位格（不覆盖窗口外区域）').toBe(false)
  const dataSpansScrolled = await spansOf('tbody tr[part="row"]')
  const groupSpansScrolled = await spansOf('tbody tr.group-header[data-group="研发"]')
  expect(groupSpansScrolled, '窗口切换后组行逐格 colSpan 序列仍与数据行同构').toEqual(dataSpansScrolled)
  expect(
    groupSpansScrolled.reduce((a, b) => a + b, 0),
    '窗口切换后组行 ΣcolSpan 恒闭合',
  ).toBe(32)

  // ④ 滚动态折叠：组行折叠钮可用——组内行本地隐藏 + aria-expanded 同步 + 零新请求
  const reqsBeforeFold = (await stateOf(page, 'table-server-group-colvirtual')).reqs.length
  await root.locator('tbody tr.group-header[data-group="研发"] button.toggle').click()
  await expect(root.locator('tbody tr[part="row"]')).toHaveCount(1)
  // 滚动态可见列为 c 系窗口列（fixture 数据行只有 name/amount/dept 字段）——按行键断言存活行
  await expect(root.locator('tbody tr[part="row"]').first()).toHaveAttribute('data-key', 'b1')
  await expect(root.locator('tbody tr.group-header[data-group="研发"] button.toggle')).toHaveAttribute(
    'aria-expanded',
    'false',
  )
  expect((await stateOf(page, 'table-server-group-colvirtual')).reqs.length, '折叠本地过滤不重取').toBe(reqsBeforeFold)
  await root.locator('tbody tr.group-header[data-group="研发"] button.toggle').click()
  await expect(root.locator('tbody tr[part="row"]')).toHaveCount(3)

  // ⑤ dark 主题：组行底色/文字 = token 实际解析值（与既有 dark 断言同口径）
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'))
  const tokenColors = await page.evaluate(() => {
    const probe = (styleDecl: string): string => {
      const d = document.createElement('div')
      d.style.cssText = styleDecl
      document.body.appendChild(d)
      const v = getComputedStyle(d).backgroundColor
      d.remove()
      return v
    }
    return {
      bgHover: probe('background: var(--oas-color-bg-hover)'),
      textPrimary: probe('background: var(--oas-color-text-primary)'),
    }
  })
  const darkGroupCell = root.locator('tbody tr.group-header[data-group="研发"] td').first()
  const groupBg = await darkGroupCell.evaluate((td) => getComputedStyle(td).backgroundColor)
  expect(groupBg, 'dark 组行背景 = --oas-color-bg-hover 实际解析值').toBe(tokenColors.bgHover)
  const groupText = await darkGroupCell.evaluate((td) => getComputedStyle(td).color)
  expect(groupText, 'dark 组行文字 = --oas-color-text-primary 实际解析值').toBe(tokenColors.textPrimary)
  expect(groupText, 'dark 组行文字与背景不同值（可读）').not.toBe(groupBg)
  await page.evaluate(() => document.documentElement.removeAttribute('data-theme'))

  // ⑥ console 零告警（组合兼容——无降级 devWarn）
  expect(issues, `console 零告警（实得 ${JSON.stringify(issues)}）`).toEqual([])
})

test('table server 分组空值组：宿主返回空值组行 → 「（空）」组头渲染 + 聚合照常 + 折叠可用 + console 零告警', async ({
  page,
}) => {
  const issues = collectConsoleIssues(page)
  await gotoTablePage(page)

  // 注入 server 分组 fixture：组行 groupKey 空串 / null / 缺失 = 合法空值组（无 devWarn 预期）
  await page.evaluate(() => {
    const el = document.createElement('oas-table')
    el.id = 'table-server-empty-group'
    el.setAttribute(
      'columns',
      JSON.stringify([
        { key: 'name', title: '名称' },
        { key: 'amount', title: '金额', aggregate: true, type: 'number' },
      ]),
    )
    el.setAttribute('row-model', 'server')
    el.setAttribute('total', '40')
    el.setAttribute('group-by', 'dept')
    el.setAttribute('data', '[]')
    el.addEventListener('oas-rows-request', () => {
      // mock 宿主异步回填（对齐真实 fetch 时序）：空值组（''/null/缺失）+ 正常组
      setTimeout(() => {
        el.setAttribute(
          'data',
          JSON.stringify([
            {
              kind: 'group',
              groupKey: '',
              groupCount: 1,
              aggregates: { amount: 30 },
            }, // 空串 = 空值组
            { kind: 'data', key: 'a', name: '张三', amount: 30, dept: '' },
            { kind: 'group', groupKey: null, groupCount: 1 }, // null = 空值组
            { key: 'b', name: '李四', amount: null },
            { kind: 'group', groupCount: 1 }, // 缺失 = 空值组
            { key: 'c', name: '王五', amount: 50 },
            { kind: 'group', groupKey: '研发', groupCount: 1 },
            { key: 'd', name: '赵六', amount: 60, dept: '研发' },
          ]),
        )
      }, 0)
    })
    const host = document.createElement('div')
    host.style.cssText = 'position:fixed;left:8px;top:8px;width:480px;z-index:2147483647;background:#fff;padding:4px'
    host.appendChild(el)
    document.body.appendChild(host)
  })

  const root = page.locator('#table-server-empty-group')
  // ① 空值组渲染：三种空值形态的分节头均渲染「（空）」文案（键归一 ''），数据行全在（不剔除）
  const emptyHeaders = root.locator('tbody tr.group-header[data-group=""]')
  await expect(emptyHeaders).toHaveCount(3, { timeout: 15000 })
  for (let i = 0; i < 3; i++) await expect(emptyHeaders.nth(i)).toContainText('（空）')
  await expect(root.locator('tbody tr.group-header[data-group="研发"]')).toHaveCount(1)
  await expect(root.locator('tbody tr[part="row"]')).toHaveCount(4)
  // ② 聚合照常：空串组的宿主 aggregates 渲染在聚合列
  await expect(emptyHeaders.nth(0).locator('td[data-col="amount"]')).toHaveText('30')
  // ③ 折叠可用（普通组对照——空值组键共享折叠态已由单测固化）：折叠「研发」→ 赵六隐藏，空值组行不受影响
  await root.locator('tbody tr.group-header[data-group="研发"] button.toggle').click()
  await expect(root.locator('tbody tr[part="row"]')).toHaveCount(3)
  await expect(root.locator('tbody tr[part="row"]').first()).toContainText('张三')
  await root.locator('tbody tr.group-header[data-group="研发"] button.toggle').click()
  await expect(root.locator('tbody tr[part="row"]')).toHaveCount(4)
  // ④ console 零告警（空值组是合法协议表达——不触发 groupKey 保留字段提示）
  expect(issues, `console 零告警（实得 ${JSON.stringify(issues)}）`).toEqual([])
})

test('table server 全表合计：summary-scope="all" + summary-values 宿主合计值 → 合计行按宿主值渲染（列布局一致/无值列留空）+ console 零告警', async ({
  page,
}) => {
  const issues = collectConsoleIssues(page)
  await gotoTablePage(page)

  // 注入 server fixture：当前页切片 2 行（本地聚合 = 3），宿主全量合计 9999
  await page.evaluate(() => {
    const el = document.createElement('oas-table')
    el.id = 'table-server-summary-values'
    el.setAttribute(
      'columns',
      JSON.stringify([
        { key: 'name', title: '名称' },
        { key: 'age', title: '年龄', type: 'number' },
      ]),
    )
    el.setAttribute('row-model', 'server')
    el.setAttribute('total', '100')
    el.setAttribute('summary', JSON.stringify([{ key: 'age', type: 'sum', label: '全量合计' }]))
    el.setAttribute('summary-values', JSON.stringify({ age: 9999 }))
    el.setAttribute('data', '[]')
    el.addEventListener('oas-rows-request', () => {
      setTimeout(() => {
        el.setAttribute(
          'data',
          JSON.stringify([
            { name: '甲', age: 1 },
            { name: '乙', age: 2 },
          ]),
        )
      }, 0)
    })
    const host = document.createElement('div')
    host.style.cssText = 'position:fixed;left:8px;top:8px;width:480px;z-index:2147483647;background:#fff;padding:4px'
    host.appendChild(el)
    document.body.appendChild(host)
  })

  const root = page.locator('#table-server-summary-values')
  // ① 合计行渲染（scope=all 不再禁用），值取宿主全量口径（9999，非切片本地聚合 3）
  const summaryRow = root.locator('tbody tr.summary')
  await expect(summaryRow).toHaveCount(1, { timeout: 15000 })
  const summaryCells = await page.evaluate(() => {
    const el = document.querySelector('#table-server-summary-values')!
    const tds = [...el.shadowRoot!.querySelectorAll('tbody tr.summary td')]
    return tds.map((td) => td.textContent ?? '')
  })
  expect(summaryCells.length, '合计行列布局与数据列一一对应（name / age 两列）').toBe(2)
  expect(summaryCells[0]).toContain('全量合计')
  expect(summaryCells[1]).toBe('9999')
  // ② 宿主改写 summary-values → 合计行随属性更新（受控通道）
  await page.evaluate(() => {
    document
      .querySelector('#table-server-summary-values')!
      .setAttribute('summary-values', JSON.stringify({ age: 1234 }))
  })
  await expect(summaryRow).toContainText('1234')
  // ③ 移除 summary-values → 回到现状（scope=all 禁用，合计行消失）
  await page.evaluate(() => document.querySelector('#table-server-summary-values')!.removeAttribute('summary-values'))
  await expect(root.locator('tbody tr.summary')).toHaveCount(0)
  // ④ console 零 error（summary-values 合法时无告警；移除后的禁用提示是预期 devWarn——只收集 error 级）
  const errorsOnly = issues.filter((i) => i.startsWith('error') || i.startsWith('pageerror'))
  expect(errorsOnly, `console 零 error（实得 ${JSON.stringify(errorsOnly)}）`).toEqual([])
})
