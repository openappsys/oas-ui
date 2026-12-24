// WCAG 2.2 delta 全组件审计回归（SC 2.5.8 / 2.5.7 / 2.4.11）。
//
// 背景：4206 全站探针（187 组件页，穿透 open shadow 量 getBoundingClientRect + 24px 圆
// 间距例外判定）测得一批 <24×24 交互目标。机械可修的（透明 ::before 热区 / 轨道盒加高负
// margin 补偿 / 滚动容器 scroll-padding）已随本批修复并配套
// packages/ui/src/a11y-target-size.test.ts（样式规则源码级守卫）；本文件锁真实浏览器行为：
//
// Part 1  修复后目标命中区 ≥24×24（合成挂载 + 3×3 采样 elementFromPoint——::before 热区
//         在 hit-test 中归属宿主元素，采样点是「用户指针能否命中」的直接证明）。
// Part 2  2.5.7 拖拽替代（单指针/键盘路径真实可用，不只 DOM 存在性）。
// Part 3  2.4.11 焦点不被遮挡：table 吸顶表头下滚动容器 scroll-padding 按表头实测高度预留。
// Part 4  全站目标尺寸巡检：遍历全部组件页，<24×24 目标按命中感知判定——24×24 环带采样
//         （命中自身/后代/包装祖先/shadow 宿主链 = 有效热区覆盖）+ 24px 圆间距例外（Spacing），
//         均不成立的 = 新缺口；登记缺口走 ALLOWLIST（audit 报告编号），出现清单外新缺口即红
//         （防漂移门）。
//
// 运行前提：pnpm --filter @oas-ui/ui build 后的 dist（preview 4173）。

import { expect, test, type Page } from '@playwright/test'
import { readdirSync } from 'node:fs'
import { resolve, basename } from 'node:path'

test.describe.configure({ mode: 'parallel' })

/** 渲染 settle：等浏览器空闲（requestIdleCallback——脚本/渲染/异步任务落定）+ 两帧布局绘制。
 *  语义等价「等页面稳定」，比固定毫秒更准；qa 卫生规则零固定等待。 */
async function settle(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const done = (): void => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        }
        if ('requestIdleCallback' in window)
          requestIdleCallback(
            () => {
              done()
            },
            { timeout: 500 },
          )
        else setTimeout(done, 50)
      }),
  )
}

/** 探测重试：负载/引擎（尤其 webkit）时序差异下轮询重试（两帧一档）。
 *  判定标准不放宽——超时仍 null 即按失败处理。 */
async function probeWithRetry<T>(page: Page, fn: () => Promise<T | null>, tries = 24): Promise<T | null> {
  for (let i = 0; i < tries; i++) {
    const r = await fn()
    if (r !== null) return r
    await settle(page)
  }
  return null
}

/** 合成挂载前置等待：webkit 高并发下页面模块脚本（含组件注册）可能晚于固定等待——
 *  customElements 未注册时 innerHTML 合成元素不升级，shadowRoot 全空、全部查询落空。
 *  等待注册（判定标准不变：超时也不放宽，后续断言照常失败） */
async function waitDefined(page: Page, tag: string): Promise<void> {
  await page.waitForFunction((t) => customElements.get(t) !== undefined, tag, { timeout: 15000 }).catch(() => {})
}

interface HitCheckResult {
  ok: boolean
  why: string
  /** 未找到目标时缺省（调用方以 `r.size ?? '?'` 兜底展示） */
  size?: string
}

/** 穿透 open shadow 找第一个含可见目标的 host（oas-* 组件）——必须是真实函数：
    字符串表达式经 evaluate 只会得到函数对象本身（序列化为 undefined，43 用例全挂的根因）。
    返回类型显式标注：各 return 分支形状不一，交给 evaluate 泛型推断会失配 */
const FIND_VISIBLE_HOST = (args: { host: string; target: string; synth?: string }): HitCheckResult => {
  const visibleTargetIn = (h: Element) => {
    const el = (h as Element & { shadowRoot?: ShadowRoot }).shadowRoot?.querySelector(args.target)
    if (!el) return null
    const r = el.getBoundingClientRect()
    return r.width > 0 && r.height > 0 ? el : null
  }
  const find = (root: Document | ShadowRoot | Element, depth: number): Element | null => {
    if (depth > 12) return null
    const candidates = (root as Document | ShadowRoot | Element).querySelectorAll
      ? [...(root as Document | ShadowRoot).querySelectorAll(args.host)]
      : []
    for (const h of candidates) {
      if ((h as Element & { shadowRoot?: ShadowRoot }).shadowRoot && visibleTargetIn(h)) return h
    }
    for (const el of (root as Document | ShadowRoot).querySelectorAll('*')) {
      if ((el as Element & { shadowRoot?: ShadowRoot }).shadowRoot) {
        const hit = find((el as Element & { shadowRoot?: ShadowRoot }).shadowRoot!, depth + 1)
        if (hit) return hit
      }
    }
    return null
  }
  let h = find(document, 0)
  if (!h && args.synth) {
    const holder = document.createElement('div')
    holder.style.cssText = 'position:fixed;top:60px;left:60px;z-index:99999;background:var(--oas-color-bg,#fff)'
    holder.innerHTML = args.synth
    document.body.appendChild(holder)
    h = holder.querySelector(args.host)
  }
  if (!h) return { ok: false, why: 'host/target not found' }
  const el = visibleTargetIn(h)
  if (!el) return { ok: false, why: 'target not visible' }
  el.scrollIntoView({ block: 'center', behavior: 'instant' })
  const r = el.getBoundingClientRect()
  // 3×3 采样（中心 ±11px，覆盖 24×24 四角与边中点）：全部命中目标自身（含 ::before 热区，
  // hit-test 归属宿主）或其后代/host 即热区 ≥24
  const misses: string[] = []
  for (const dx of [-11, 0, 11]) {
    for (const dy of [-11, 0, 11]) {
      const hit = document.elementFromPoint(r.x + r.width / 2 + dx, r.y + r.height / 2 + dy)
      const ok =
        hit === el ||
        hit === h ||
        (hit !== null && el.contains(hit)) ||
        (hit !== null && h.contains(hit)) ||
        (hit !== null && hit.contains(el))
      if (!ok) misses.push(dx + ',' + dy + '->' + (hit ? hit.tagName.toLowerCase() : 'null'))
    }
  }
  return {
    ok: misses.length === 0,
    why: misses.length ? misses.join(' ') : '9/9 sample points hit target',
    size: Math.round(r.width) + 'x' + Math.round(r.height),
  }
}

async function checkTarget(page: Page, args: { host: string; target: string; page: string; synth?: string }) {
  await page.goto(args.page, { waitUntil: 'load' })
  // 组件渲染 settle（shadow root 建立 + 首帧布局）
  await settle(page)
  // 单次探测；就绪哨兵（'host/target not found' / 'target not visible' = 页面尚未 settle，
  // 与「缺口」语义无关）的重试在唯一调用点按哨兵判定做——真实测量结果不重试（见 cases 循环处注释）
  return page.evaluate(FIND_VISIBLE_HOST, args)
}

test.describe('Part 1 · SC 2.5.8 修复后目标命中区 ≥24×24', () => {
  const BASE = '/components'
  const cases: Array<{
    name: string
    host: string
    target: string
    path: string
    synth?: string
  }> = [
    {
      name: 'tag 关闭 ×（12×12 视觉，::before 24 热区）',
      host: 'oas-tag',
      target: 'button[part="close"]',
      path: `${BASE}/tag`,
      synth: '<oas-tag closable>标签</oas-tag>',
    },
    {
      name: 'chips-input 删除 ×（16×16 视觉）',
      host: 'oas-chips-input',
      target: '.chip-remove',
      path: `${BASE}/chips-input`,
    },
    {
      name: 'dynamic-tags 删除 ×',
      host: 'oas-dynamic-tags',
      target: '.tag-remove',
      path: `${BASE}/dynamic-tags`,
    },
    {
      name: 'dynamic-tags 排序钮',
      host: 'oas-dynamic-tags',
      target: '.tag-sort',
      path: `${BASE}/dynamic-tags`,
    },
    {
      name: 'input 清除钮',
      host: 'oas-input',
      target: '.clear-btn',
      path: `${BASE}/input`,
      synth: '<oas-input clearable value="示例文本"></oas-input>',
    },
    {
      name: 'input 密码可见钮',
      host: 'oas-input',
      target: '.eye-btn',
      path: `${BASE}/input`,
      synth: '<oas-input show-password type="password" value="secret"></oas-input>',
    },
    {
      name: 'input-number 清除钮',
      host: 'oas-input-number',
      target: '.clear-btn',
      path: `${BASE}/input-number`,
      synth: '<oas-input-number clearable value="5"></oas-input-number>',
    },
    {
      name: 'select chip 移除 ×',
      host: 'oas-select',
      target: '.chip button',
      path: `${BASE}/select`,
    },
    {
      name: 'cascader chip 移除 ×（span 形态）',
      host: 'oas-cascader',
      target: '.chip .remove',
      path: `${BASE}/cascader`,
    },
    {
      name: 'rate 星形（20×20 视觉，半区判定不受热区影响）',
      host: 'oas-rate',
      target: '.star',
      path: `${BASE}/rate`,
    },
    {
      name: 'carousel 指示点（12×12 视觉）',
      host: 'oas-carousel',
      target: '.dot',
      path: `${BASE}/carousel`,
    },
    {
      name: 'switch 轨道（40×22 视觉，calc 差额外扩）',
      host: 'oas-switch',
      target: 'button',
      path: `${BASE}/switch`,
    },
    {
      name: 'index-bar 索引字母（21×21 视觉）',
      host: 'oas-index-bar',
      target: '.letter',
      path: `${BASE}/index-bar`,
    },
    {
      name: 'tree 展开钮',
      host: 'oas-tree',
      target: '.toggle:not(.leaf)',
      path: `${BASE}/tree`,
    },
    {
      name: 'splitter 分隔条（6px 可视宽）',
      host: 'oas-splitter',
      target: '.splitter',
      path: `${BASE}/splitter`,
    },
    {
      name: 'splitter 折叠钮（18×18 视觉）',
      host: 'oas-splitter',
      target: '.collapse-btn',
      path: `${BASE}/splitter`,
    },
    {
      name: 'table 排序钮（21px 视觉高）',
      host: 'oas-table',
      target: '.sort-btn',
      path: `${BASE}/table`,
    },
    {
      name: 'table 行拖拽手柄（22×22 视觉）',
      host: 'oas-table',
      target: '.row-drag-handle',
      path: `${BASE}/table`,
    },
    {
      name: 'traffic-lights 圆点（12×12 视觉）',
      host: 'oas-traffic-lights',
      target: '.dot',
      path: `${BASE}/titlebar`,
    },
    {
      name: 'diff-viewer 折叠钮（20px 视觉高）',
      host: 'oas-diff-viewer',
      target: '.fold-btn',
      path: `${BASE}/diff-viewer`,
    },
  ]
  for (const c of cases) {
    test(c.name, async ({ page }) => {
      // 就绪哨兵重试（参照 probeWithRetry 风格，共 3 次、就绪等待 + settle 间隔）：满载下页面 demo
      // chunk/自定义元素升级晚于探针执行，'host/target not found' / 'target not visible' =
      // 页面尚未 settle 的就绪哨兵，与「缺口」语义无关——仅哨兵重试；其余 why（'9/9 …'、
      // '2/9 …'）是真实测量结果，立即返回不重试。判定不放宽：耗尽仍是哨兵就把该值送进
      // 断言按失败处理。重试会重复挂载 synth holder（每次新建独立 holder，采样在各自
      // holder 内进行），对采样无影响。
      const probe = (): Promise<HitCheckResult> =>
        checkTarget(page, { host: c.host, target: c.target, page: c.path, synth: c.synth })
      const isNotReady = (why: string): boolean => why === 'host/target not found' || why === 'target not visible'
      let r = await probe()
      for (let i = 1; i < 3 && isNotReady(r.why); i++) {
        // 确定性等待就绪（30s 预算、250ms 轮询、就绪即提前解除）：满载下主要时延是 VitePress
        // 异步 demo chunk 晚载——DOM 中尚无组件实例或目标不可见；synth 用例等宿主注册
        //（压测实证：注册 chunk 在饥饿线程上的解析执行呈重尾——p95 <1.5s，罕见尾巴 >30s，
        // 15s 预算曾 2/20 耗尽两轮仍哨兵，30s 覆盖观测极值）。等待与复测都在同一文档上进行、
        // 不再 goto：重导航会取消在途 chunk、从零重排队，满载下反而加剧饥饿
        await page
          .waitForFunction(
            (a: { host: string; target: string; synth?: string }) => {
              if (a.synth) {
                // synth 用例同样要等宿主组件注册：满载下页面模块 chunk 晚到，未注册时合成
                // 挂载不升级（shadowRoot 全空），探针只会得到哨兵——注册是升级的前置事实
                //（host 为纯标签名选择器，取首段 tag 名查注册表）
                const tag = /^[a-zA-Z][\w-]*/.exec(a.host)?.[0]
                return tag != null && customElements.get(tag) != null
              }
              const el = document.querySelector(a.host)?.shadowRoot?.querySelector(a.target)
              if (!el) return false
              const r = el.getBoundingClientRect()
              return r.width > 0 && r.height > 0
            },
            { host: c.host, target: c.target, synth: c.synth },
            { polling: 250, timeout: 30000 },
          )
          .catch(() => {})
        // 就绪后同文档复测一次（不再 goto）；复测得到的即真实测量结果，若仍是哨兵则进下一轮，
        // 耗尽后把哨兵值送进断言按失败处理（判定不放宽）
        await settle(page)
        r = await page.evaluate(FIND_VISIBLE_HOST, { host: c.host, target: c.target, synth: c.synth })
      }
      expect(r.why, `visual ${r.size ?? '?'}`).toBe('9/9 sample points hit target')
    })
  }

  test('slider 原生输入命中盒 24px（盒模型修复：高度 + 负 margin 补偿）', async ({ page }) => {
    await page.goto(`${BASE}/slider`, { waitUntil: 'load' })
    await waitDefined(page, 'oas-slider')
    await settle(page)
    const r = await page.evaluate(() => {
      const find = (root: Document | ShadowRoot, depth: number): HTMLInputElement | null => {
        if (depth > 12) return null
        for (const h of root.querySelectorAll('oas-slider')) {
          // 水平单值形态：vertical / range 双值 / multi 多把手全部排除。本组件所有原生
          // range input 都带 data-role（把手 range/range-min/range-max/thumb-N + 兼容旧契约
          // 的隐藏槽位）——旧选择器 `input[type="range"]:not([data-role])` 恒空是首跑全挂根因；
          // 真实把手是 DOM 序第一个 [data-role="range"]（隐藏兼容槽位在其后且 hidden）。
          if (h.hasAttribute('data-vertical') || h.hasAttribute('data-range') || h.hasAttribute('data-multi')) continue
          const el = h.shadowRoot?.querySelector<HTMLInputElement>('input[type="range"][data-role="range"]')
          if (el && !el.hidden && el.getBoundingClientRect().height > 0) return el
        }
        for (const el of root.querySelectorAll('*')) {
          if (el.shadowRoot) {
            const hit = find(el.shadowRoot, depth + 1)
            if (hit) return hit
          }
        }
        return null
      }
      const el = find(document, 0)
      if (!el) return null
      el.scrollIntoView({ block: 'center', behavior: 'instant' })
      const r = el.getBoundingClientRect()
      return { w: r.width, h: r.height }
    })
    expect(r?.h, '水平单值滑块输入命中盒高').toBeGreaterThanOrEqual(24)
    expect(r?.w).toBeGreaterThanOrEqual(24)
  })
})

test.describe('Part 2 · SC 2.5.7 拖拽替代（键盘/单指针路径真实可用）', () => {
  test('table 列重排单指针替代：hover 列头显形钮真实可点（2.5.7 鼠标路径收口）', async ({ page }) => {
    await page.goto('/components/table', { waitUntil: 'load' })
    await waitDefined(page, 'oas-table')
    await settle(page)
    // 挂事件探针（同 R7 用例锚点）
    const setup = await probeWithRetry(page, () =>
      page.evaluate(() => {
        const host = document.querySelector('#table-col-setting')
        if (!host || !(host as Element & { shadowRoot?: ShadowRoot }).shadowRoot) return null
        const sr = (host as Element & { shadowRoot?: ShadowRoot }).shadowRoot!
        const down = sr.querySelector<HTMLElement>('thead th[data-key="age"] .col-move.down')
        if (!down) return null
        ;(window as unknown as { __uvColOrder: string[][] }).__uvColOrder = []
        host.addEventListener('oas-column-order', (e) => {
          ;(window as unknown as { __uvColOrder: string[][] }).__uvColOrder.push(
            (e as CustomEvent<{ keys: string[] }>).detail.keys,
          )
        })
        return true
      }),
    )
    // 真鼠标 hover 列头右缘空白区（非标签）→ 隐身钮显形 → 真鼠标点击 → 重排派发
    // （交互契约：标签上 hover 保持隐身=点击排序；空白/右缘才显形=单指针重排入口）
    const th = page.locator('#table-col-setting').locator('thead th[data-key="age"]').first()
    const thBox = await th.boundingBox()
    await th.hover({ position: { x: (thBox?.width ?? 120) - 18, y: (thBox?.height ?? 40) / 2 } })
    const revealed = await probeWithRetry(page, () =>
      page.evaluate(() => {
        const sr = (document.querySelector('#table-col-setting') as Element & { shadowRoot?: ShadowRoot }).shadowRoot!
        const down = sr.querySelector<HTMLElement>('thead th[data-key="age"] .col-move.down')
        if (!down) return null
        return { opacity: getComputedStyle(down).opacity, pe: getComputedStyle(down).pointerEvents }
      }),
    )
    expect(revealed?.opacity, 'hover 列头后重排钮显形（单指针入口可见）').toBe('1')
    expect(revealed?.pe, '显形态可点').toBe('auto')
    // 用 locator 点击钮本体（hover 态下）
    const btn = page.locator('#table-col-setting').locator('thead th[data-key="age"] .col-move.down').first()
    await btn.click()
    const orders = await page.evaluate(() => (window as unknown as { __uvColOrder: string[][] }).__uvColOrder)
    expect(orders.length, '鼠标点击派发 oas-column-order（单指针重排真实生效，恰一次）').toBe(1)
    expect(orders[0], '相邻列交换契约（down：age 下移一格）').toEqual(['name', 'city', 'age', 'position'])
    // disabled 保持隐身：hover 首列右缘（name 的 up 钮 disabled）不显形
    const nameTh = page.locator('#table-col-setting').locator('thead th[data-key="name"]').first()
    const nameBox = await nameTh.boundingBox()
    await nameTh.hover({ position: { x: (nameBox?.width ?? 120) - 18, y: (nameBox?.height ?? 40) / 2 } })
    const disabledOp = await probeWithRetry(page, () =>
      page.evaluate(() => {
        const sr = (document.querySelector('#table-col-setting') as Element & { shadowRoot?: ShadowRoot }).shadowRoot
        const up = sr?.querySelector<HTMLElement>('thead th[data-key="name"] .col-move.up')
        if (!up) return null
        return getComputedStyle(up).opacity
      }),
    )
    expect(disabledOp, 'hover 列头 disabled 钮保持隐身').toBe('0')
  })
  test('table 列重排：桌面键盘通道真实可用（重排钮隐身保留 Tab 序 → 聚焦显形 → Enter 派发 oas-column-order）', async ({
    page,
  }) => {
    await page.goto('/components/table', { waitUntil: 'load' })
    await settle(page)
    // 挂事件探针 + 聚焦 th[data-key="age"] 的 down 钮（同 th 内 Shift+Tab 必达 up 钮——
    // 首列 up 钮 disabled，用第二列才能观察到有效重排）
    const setup = await probeWithRetry(page, () =>
      page.evaluate(() => {
        const host = document.querySelector('#table-col-setting')
        if (!host || !(host as Element & { shadowRoot?: ShadowRoot }).shadowRoot) return null
        const sr = (host as Element & { shadowRoot?: ShadowRoot }).shadowRoot!
        const down = sr.querySelector<HTMLElement>('thead th[data-key="age"] .col-move.down')
        const up = sr.querySelector<HTMLElement>('thead th[data-key="age"] .col-move.up')
        if (!down || !up) return null
        ;(window as unknown as { __colOrderKeys: string[][] }).__colOrderKeys = []
        host.addEventListener('oas-column-order', (e) => {
          ;(window as unknown as { __colOrderKeys: string[][] }).__colOrderKeys.push(
            (e as CustomEvent<{ keys: string[] }>).detail.keys,
          )
        })
        down.focus()
        return { before: host.getAttribute('column-keys') }
      }),
    )
    // 键盘 Shift+Tab 到相邻 up 钮：键盘发起的焦点移动 → :focus-visible 成立 → 隐身钮显形
    await page.keyboard.press('Shift+Tab')
    const revealed = await page.evaluate(() => {
      const host = document.querySelector('#table-col-setting') as Element & { shadowRoot?: ShadowRoot }
      const sr = host.shadowRoot!
      const up = sr.querySelector<HTMLElement>('thead th[data-key="age"] .col-move.up')!
      return {
        focused: sr.activeElement === up,
        // 常态隐身（opacity 0）但聚焦显形（opacity 1）：桌面键盘替代通道可见性真实成立
        opacity: getComputedStyle(up).opacity,
        tabIndex: up.tabIndex,
      }
    })
    expect(revealed.focused, 'Shift+Tab 聚焦重排钮（保留在 Tab 序）').toBe(true)
    expect(revealed.opacity, '键盘聚焦态显形（:focus-visible reveal）').toBe('1')
    expect(revealed.tabIndex, '未被移出 Tab 序').toBeGreaterThanOrEqual(0)
    // Enter 激活（原生 button 合成 click）→ 与触屏点击同契约：相邻列交换 + 事件派发
    await page.keyboard.press('Enter')
    const after = await page.evaluate(() => (window as unknown as { __colOrderKeys: string[][] }).__colOrderKeys)
    expect(after.length, 'Enter 激活派发 oas-column-order（桌面键盘重排真实生效，恰一次）').toBe(1)
    expect(after[0]).toEqual(['age', 'name', 'city', 'position'])
  })

  test('table 行重排：手柄 roving 单停靠 + 键盘模式真实可用（Tab→首手柄、↑/↓ 移焦、Enter 进入 → ↓ 移动派发 → Esc 结束）', async ({
    page,
  }) => {
    await page.goto('/components/table', { waitUntil: 'load' })
    await settle(page)
    await page.evaluate(() => {
      const holder = document.createElement('div')
      holder.id = 'wcag22-r8'
      holder.style.cssText = 'position:fixed;top:60px;left:60px;z-index:99999;background:var(--oas-color-bg,#fff)'
      holder.innerHTML =
        '<oas-table row-draggable row-key="name" columns=\'[{"key":"name","title":"Name"},{"key":"age","title":"Age"}]\' ' +
        'data=\'[{"name":"A","age":1},{"name":"B","age":2},{"name":"C","age":3}]\'></oas-table>'
      document.body.appendChild(holder)
      ;(window as unknown as { __rowReorders: unknown[] }).__rowReorders = []
      holder.addEventListener('oas-row-reorder', (e) => {
        ;(window as unknown as { __rowReorders: unknown[] }).__rowReorders.push((e as CustomEvent).detail)
        // ⚠️ 宿主同步属性回写（最主打契约通道）：setAttribute 直接触发组件同步重渲染，
        // 移除被聚焦手柄（Chromium 会同步派发 focusout）——此路径曾使会话按一次即死
        const h = holder.querySelector('oas-table')!
        const d = (e as CustomEvent<{ from: number; to: number }>).detail
        const rows = JSON.parse(h.getAttribute('data')!) as Array<Record<string, unknown>>
        const moved = rows.splice(d.from, 1)[0]
        if (moved) {
          rows.splice(d.to, 0, moved)
          h.setAttribute('data', JSON.stringify(rows))
        }
      })
    })
    await settle(page)
    // ⚠️ 必须 id 锚定：document.querySelector('oas-table') 命中的是页面 demo 区第一个表
    // roving 单停靠点：初始锚点 = 首行手柄（tabindex=0），其余手柄 -1 不进 Tab 序
    const focused = await probeWithRetry(page, () =>
      page.evaluate(() => {
        const h = document.querySelector('#wcag22-r8 oas-table') as Element & { shadowRoot?: ShadowRoot }
        const handle = h?.shadowRoot?.querySelector<HTMLElement>('.row-drag-handle')
        if (!handle) return null
        return { tabindex: handle.tabIndex, label: handle.getAttribute('aria-label') }
      }),
    )
    expect(focused?.tabindex, '首行手柄 roving 锚点（tabindex=0）').toBe(0)
    const stops = await page.evaluate(() => {
      const h = document.querySelector('#wcag22-r8 oas-table') as Element & { shadowRoot?: ShadowRoot }
      return [...h.shadowRoot!.querySelectorAll<HTMLElement>('.row-drag-handle')].map((x) => x.tabIndex)
    })
    expect(stops, 'roving 单停靠：仅首行手柄 0，其余 -1（大表 Tab 成本不随行数增长）').toEqual([0, -1, -1])
    // 真实 Tab 穿行到唯一停靠点：滚动容器 → thead 重排钮（列头键盘通道保留）… → 首行手柄。
    // thead 控件数随列数变化，循环按 Tab 探测（上限 8 次），首个命中的手柄必须是首行。
    await page.evaluate(() => {
      const h = document.querySelector('#wcag22-r8 oas-table') as Element & { shadowRoot?: ShadowRoot }
      h.shadowRoot!.querySelector<HTMLElement>('.table-scroll')!.focus()
    })
    let landed = -1
    for (let i = 0; i < 8 && landed < 0; i++) {
      await page.keyboard.press('Tab')
      landed = await page.evaluate(() => {
        const h = document.querySelector('#wcag22-r8 oas-table') as Element & { shadowRoot?: ShadowRoot }
        const handles = [...h.shadowRoot!.querySelectorAll<HTMLElement>('.row-drag-handle')]
        return handles.indexOf(h.shadowRoot!.activeElement as HTMLElement)
      })
    }
    expect(landed, 'Tab 到唯一手柄停靠点（首行；其余手柄 -1 不逐行穿行）').toBe(0)
    // roving ↑/↓（未进入模式）：在手柄间移焦、停靠点跟随；不派发重排、不进模式
    await page.keyboard.press('ArrowDown')
    const roved = await page.evaluate(() => {
      const h = document.querySelector('#wcag22-r8 oas-table') as Element & { shadowRoot?: ShadowRoot }
      const handles = [...h.shadowRoot!.querySelectorAll<HTMLElement>('.row-drag-handle')]
      const active = h.shadowRoot!.activeElement as HTMLElement | null
      return {
        index: handles.indexOf(active!),
        stops: handles.map((x) => x.tabIndex),
        marked: active?.hasAttribute('data-kb-reorder') ?? false,
        reorders: (window as unknown as { __rowReorders: unknown[] }).__rowReorders.length,
      }
    })
    expect(roved.index, '未进模式 ↓ 在手柄间移焦（到第 2 行手柄）').toBe(1)
    expect(roved.stops, '停靠点跟随焦点（第 2 行手柄 0，其余 -1）').toEqual([-1, 0, -1])
    expect(roved.marked, '移焦不进入重排模式').toBe(false)
    expect(roved.reorders, '移焦不派发 oas-row-reorder').toBe(0)
    // ↑ 回到首行手柄 → Enter 进入重排模式（契约不变）
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('Enter')
    const mode = await page.evaluate(() => {
      const h = document.querySelector('#wcag22-r8 oas-table') as Element & { shadowRoot?: ShadowRoot }
      const el = h.shadowRoot!.activeElement as HTMLElement | null
      return {
        isHandle: el?.classList?.contains('row-drag-handle') ?? false,
        marked: el?.hasAttribute('data-kb-reorder') ?? false,
        label: el?.getAttribute('aria-label') ?? '',
      }
    })
    expect(mode.isHandle, 'Enter 后焦点仍在手柄').toBe(true)
    expect(mode.marked, 'Enter 进入重排模式（模式标记在场）').toBe(true)
    expect(mode.label, 'aria-label 切换为模式指引（读屏可感知）').not.toBe(focused?.label)
    // 连按 ↓×3：同步回写宿主下逐次移动（focusout-on-removal 不误清会话）+ 焦点跟随到行尾
    // （3 行表 A 从首行连按到行尾：第 1/2 次派发交换、第 3 次越界不派发）
    const firstRow = await page.evaluate(() => {
      const h = document.querySelector('#wcag22-r8 oas-table') as Element & { shadowRoot?: ShadowRoot }
      return h.shadowRoot!.querySelector('tr.row')!.getAttribute('data-key')
    })
    expect(firstRow).toBe('A')
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press('ArrowDown')
      await settle(page)
    }
    const moved = await page.evaluate(() => {
      const reorders = (window as unknown as { __rowReorders: Array<{ from: number; to: number }> }).__rowReorders
      const h = document.querySelector('#wcag22-r8 oas-table') as Element & { shadowRoot?: ShadowRoot }
      return {
        reorders,
        rows: [...h.shadowRoot!.querySelectorAll('tr.row')].map((tr) => tr.getAttribute('data-key')),
        stillFocused: h.shadowRoot!.activeElement?.classList?.contains('row-drag-handle') ?? false,
        stillMarked: h.shadowRoot!.activeElement?.hasAttribute('data-kb-reorder') ?? false,
      }
    })
    expect(moved.reorders.length, '同步回写宿主下连按 ↓ 每次都派发（会话不中途死亡）').toBe(2)
    expect(moved.rows, '宿主回写落盘：A 连移到行尾').toEqual(['B', 'C', 'A'])
    expect(moved.stillFocused, '移动后焦点保持在手柄（模式连续可用）').toBe(true)
    expect(moved.stillMarked, '会话标记随归还迁移（不残留也不丢失）').toBe(true)
    // Esc 结束模式（焦点保持在手柄；roving 停靠点不受会话收尾影响）
    await page.keyboard.press('Escape')
    const exited = await page.evaluate(() => {
      const h = document.querySelector('#wcag22-r8 oas-table') as Element & { shadowRoot?: ShadowRoot }
      const el = h.shadowRoot!.activeElement as HTMLElement | null
      return {
        stillHandle: el?.classList?.contains('row-drag-handle') ?? false,
        marked: el?.hasAttribute('data-kb-reorder') ?? false,
        stops: [...h.shadowRoot!.querySelectorAll<HTMLElement>('.row-drag-handle')].map((x) => x.tabIndex),
      }
    })
    expect(exited.marked, 'Esc 结束重排模式').toBe(false)
    expect(exited.stillHandle, 'Esc 后焦点保持在手柄').toBe(true)
    expect(exited.stops.filter((t) => t === 0).length, '会话收尾后仍为单一 Tab 停靠点').toBe(1)
  })

  test('table 列宽：Ctrl+←/→ 键盘步进调宽真实可用（列头控件聚焦态）', async ({ page }) => {
    await page.goto('/components/table', { waitUntil: 'load' })
    await settle(page)
    await page.evaluate(() => {
      const holder = document.createElement('div')
      holder.id = 'wcag22-r9'
      holder.style.cssText = 'position:fixed;top:60px;left:60px;z-index:99999;background:var(--oas-color-bg,#fff)'
      holder.innerHTML =
        '<oas-table row-key="name" columns=\'[{"key":"name","title":"Name","width":"120px"},{"key":"age","title":"Age","width":"90px"}]\' ' +
        'data=\'[{"name":"A","age":1},{"name":"B","age":2}]\'></oas-table>'
      document.body.appendChild(holder)
      ;(window as unknown as { __colResizes: Array<{ key: string; width: number }> }).__colResizes = []
      holder.addEventListener('oas-column-resize', (e) => {
        ;(window as unknown as { __colResizes: Array<{ key: string; width: number }> }).__colResizes.push(
          (e as CustomEvent<{ key: string; width: number }>).detail,
        )
      })
    })
    await settle(page)
    // ⚠️ 必须 id 锚定（页面 demo 区先于合成表出现，querySelector('oas-table') 会命中 demo 表）
    const focusBtn = (): Promise<boolean> =>
      page.evaluate(() => {
        const h = document.querySelector('#wcag22-r9 oas-table') as Element & { shadowRoot?: ShadowRoot }
        const btn = h?.shadowRoot?.querySelector<HTMLElement>('thead th[data-key="age"] .col-move.up')
        if (!btn) return false
        btn.focus()
        return h.shadowRoot!.activeElement === btn
      })
    expect(
      await probeWithRetry(page, async () => ((await focusBtn()) ? true : null)),
      '列头重排钮可聚焦（键盘调宽锚点）',
    ).toBe(true)
    await page.keyboard.press('Control+ArrowRight')
    const widened = await page.evaluate(() => ({
      resizes: (window as unknown as { __colResizes: Array<{ key: string; width: number }> }).__colResizes,
      cols: JSON.parse((document.querySelector('#wcag22-r9 oas-table') as Element).getAttribute('columns')!) as Array<{
        key: string
        width?: string
      }>,
    }))
    expect(widened.resizes, 'Ctrl+→ 派发 oas-column-resize（+16 步进）').toEqual([{ key: 'age', width: 106 }])
    expect(widened.cols.find((c) => c.key === 'age')?.width).toBe('106px')
    // 焦点自动归还触发控件（重渲染重建节点后 rAF 回焦）——连按第二次不重新导航也生效
    await page.waitForFunction(
      () =>
        (
          document.querySelector('#wcag22-r9 oas-table') as Element & { shadowRoot?: ShadowRoot }
        ).shadowRoot!.activeElement?.classList.contains('col-move') === true,
      undefined,
      { timeout: 5000 },
    )
    await page.keyboard.press('Control+ArrowRight')
    const doubled = await page.evaluate(() => ({
      resizes: (window as unknown as { __colResizes: Array<{ key: string; width: number }> }).__colResizes,
      cols: JSON.parse((document.querySelector('#wcag22-r9 oas-table') as Element).getAttribute('columns')!) as Array<{
        key: string
        width?: string
      }>,
    }))
    expect(doubled.resizes[1], '连按不断（焦点归还后第二次步进生效）').toEqual({ key: 'age', width: 122 })
    expect(doubled.cols.find((c) => c.key === 'age')?.width).toBe('122px')
    // 写回后重渲染：重新聚焦新节点再缩回
    expect(await probeWithRetry(page, async () => ((await focusBtn()) ? true : null)), '重渲染后新钮仍可聚焦').toBe(
      true,
    )
    await page.keyboard.press('Control+ArrowLeft')
    const narrowed = await page.evaluate(() => {
      const h = document.querySelector('#wcag22-r9 oas-table') as Element & { shadowRoot?: ShadowRoot }
      return {
        resizes: (window as unknown as { __colResizes: Array<{ key: string; width: number }> }).__colResizes,
        cols: JSON.parse(h.getAttribute('columns')!) as Array<{ key: string; width?: string }>,
      }
    })
    expect(
      narrowed.resizes[2],
      '手动聚焦场景同样成立：写回重渲染，聚焦新节点再缩回（th 重建 → 旧按钮引用已失效）',
    ).toEqual({
      key: 'age',
      width: 106,
    })
    expect(narrowed.cols.find((c) => c.key === 'age')?.width).toBe('106px')
  })

  test('splitter 分隔条：role=separator 可聚焦 + 方向键真实调面板（percent 属性变化）', async ({ page }) => {
    await page.goto('/components/splitter', { waitUntil: 'load' })
    await settle(page)
    const r = await probeWithRetry(page, () =>
      page.evaluate(() => {
        const find = (root: Document | ShadowRoot, depth: number): HTMLElement | null => {
          if (depth > 12) return null
          for (const h of [...root.querySelectorAll('oas-splitter')] as HTMLElement[]) {
            const s = h.shadowRoot?.querySelector<HTMLElement>('[part="splitter"]')
            if (s && s.getBoundingClientRect().height > 0) return h
          }
          for (const el of root.querySelectorAll('*')) {
            if (el.shadowRoot) {
              const hit = find(el.shadowRoot, depth + 1)
              if (hit) return hit
            }
          }
          return null
        }
        const h = find(document, 0)
        if (!h) return null
        const sep = h.shadowRoot!.querySelector<HTMLElement>('[part="splitter"]')!
        sep.scrollIntoView({ block: 'center', behavior: 'instant' })
        sep.focus()
        const before = h.getAttribute('percent') ?? ''
        sep.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'ArrowLeft',
            bubbles: true,
            cancelable: true,
          }),
        )
        return {
          focusable: sep.tabIndex === 0,
          role: sep.getAttribute('role'),
          before,
          after: h.getAttribute('percent') ?? '',
        }
      }),
    )
    expect(r?.role).toBe('separator')
    expect(r?.focusable, '分隔条可键盘聚焦').toBe(true)
    expect(r?.after, 'ArrowLeft 改变面板占比（拖拽替代真实可用）').not.toBe(r?.before)
  })

  test('rate：键盘方向键改值（触屏拖拽滑选的替代通道）', async ({ page }) => {
    await page.goto('/components/rate', { waitUntil: 'load' })
    await settle(page)
    const r = await probeWithRetry(page, () =>
      page.evaluate(async () => {
        const holder = document.createElement('div')
        holder.style.cssText = 'position:fixed;top:60px;left:60px;z-index:99999'
        holder.innerHTML = '<oas-rate></oas-rate>'
        document.body.appendChild(holder)
        const h = holder.querySelector('oas-rate')!
        // webkit 高并发下自定义元素水合晚于固定等待：等 shadowRoot 就绪（判定标准不变）
        for (let i = 0; i < 20 && !h.shadowRoot; i++) await new Promise((resolve) => setTimeout(resolve, 50))
        const slider = h.shadowRoot?.querySelector<HTMLElement>('[role="slider"]')
        if (!slider) return null
        slider.focus()
        slider.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'ArrowRight',
            bubbles: true,
            cancelable: true,
          }),
        )
        return {
          after: h.getAttribute('value') ?? '0',
          now: slider.getAttribute('aria-valuenow'),
        }
      }),
    )
    expect(r?.after).toBe('1')
    expect(r?.now).toBe('1')
  })

  test('input-number：ArrowUp 步进（数字 scrub 拖拽的替代通道）', async ({ page }) => {
    await page.goto('/components/input-number', { waitUntil: 'load' })
    await waitDefined(page, 'oas-input-number')
    await settle(page)
    const r = await page.evaluate(() => {
      const holder = document.createElement('div')
      holder.style.cssText = 'position:fixed;top:60px;left:60px;z-index:99999'
      holder.innerHTML = '<oas-input-number value="5"></oas-input-number>'
      document.body.appendChild(holder)
      const h = holder.querySelector('oas-input-number')!
      const input = h.shadowRoot!.querySelector<HTMLInputElement>('input')!
      input.focus()
      input.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'ArrowUp',
          bubbles: true,
          cancelable: true,
        }),
      )
      return { after: h.getAttribute('value') }
    })
    expect(Number(r.after)).toBe(6)
  })

  test('swipe-cell：Tab 聚焦操作按钮自动显露（滑动显露的替代通道）', async ({ page }) => {
    await page.goto('/components/swipe-cell', { waitUntil: 'load' })
    await waitDefined(page, 'oas-swipe-cell')
    await settle(page)
    const r = await page.evaluate(async () => {
      const holder = document.createElement('div')
      holder.style.cssText = 'position:fixed;top:60px;left:60px;z-index:99999;width:280px'
      holder.innerHTML =
        '<oas-swipe-cell><div style="height:48px;line-height:48px;background:var(--oas-color-bg-hover,#eee)">内容</div>' +
        '<button slot="actions" type="button">删除</button></oas-swipe-cell>'
      document.body.appendChild(holder)
      const h = holder.querySelector('oas-swipe-cell')!
      // 操作按钮是 light DOM 直接子元素：slot="actions" 打在按钮自身上——旧选择器
      // '[slot="actions"] button' 找的是「带 slot 属性的容器里的按钮」，恒 null 即首跑
      // TypeError（reading 'focus'）根因
      const btn = h.querySelector<HTMLElement>('button[slot="actions"]')
      if (!btn) return null
      const before = h.hasAttribute('open')
      btn.focus()
      // webkit 下 focusin → 显露可能晚于 focus() 返回：轮询等待（判定标准不变）
      let after = h.hasAttribute('open')
      for (let i = 0; i < 20 && !after; i++) {
        await new Promise((resolve) => setTimeout(resolve, 50))
        after = h.hasAttribute('open')
      }
      return { before, after }
    })
    expect(r?.before, '初始收起').toBe(false)
    expect(r?.after, '键盘聚焦操作钮即显露（无需拖拽）').toBe(true)
  })

  test('image-cropper：方向键移动裁剪框（裁剪拖拽的替代通道）', async ({ page }) => {
    await page.goto('/components/image-cropper', { waitUntil: 'load' })
    await settle(page)
    // 注册等待先行（15s 预算，就绪即提前解除）：满载下模块脚本晚载是主要时延，
    // 确定性等 oas-image-cropper 注册；null 哨兵重试只兜渲染时序残余
    await waitDefined(page, 'oas-image-cropper')
    // 实例就绪确定性等待（15s 预算、250ms 轮询、提前解除，与命中区族同机制）：满载下
    // 主要时延是异步 demo chunk 晚载（实例未挂载），注册等待覆盖不了它；就绪谓词 =
    // 宿主已升级 + 裁剪框（[tabindex="0"]）存在且可见。超时静默——后续 probeWithRetry
    // 的 {fired}/null 语义照旧（判定不放宽）。
    await page
      .waitForFunction(
        () => {
          const el = document.querySelector('oas-image-cropper')
          const frame = el?.shadowRoot?.querySelector('[tabindex="0"]')
          if (!frame) return false
          const r = frame.getBoundingClientRect()
          return r.width > 0 && r.height > 0
        },
        undefined,
        { polling: 250, timeout: 15000 },
      )
      .catch(() => {})
    // 就绪哨兵重试（复用 probeWithRetry，共 3 次、settle 间隔）：find() 返回 null = 组件
    // 未升级/未就绪（满载下页面 demo chunk/自定义元素升级晚于探针，页面尚未 settle），
    // 触发重试；找到组件后返回的 { fired } 是真实键击测量结果——无论 fired 真假都立即
    // 返回不重试（真实键击失败重试无意义，且会掩盖回归）。判定不放宽：耗尽仍 null 时
    // r 为 null，r?.fired 为 undefined，断言照常红。
    const r = await probeWithRetry<{ fired: boolean }>(page, () =>
      page.evaluate((): { fired: boolean } | null => {
        const find = (root: Document | ShadowRoot, depth: number): HTMLElement | null => {
          if (depth > 12) return null
          for (const h of [...root.querySelectorAll('oas-image-cropper')] as HTMLElement[]) {
            if (h.shadowRoot?.querySelector('[tabindex="0"]')) return h
          }
          for (const el of root.querySelectorAll('*')) {
            if (el.shadowRoot) {
              const hit = find(el.shadowRoot, depth + 1)
              if (hit) return hit
            }
          }
          return null
        }
        const h = find(document, 0)
        // null = 就绪哨兵（组件未就绪），probeWithRetry 据此重试
        if (!h) return null
        const frame = h.shadowRoot!.querySelector<HTMLElement>('[tabindex="0"]')!
        frame.scrollIntoView({ block: 'center', behavior: 'instant' })
        let fired = false
        h.addEventListener('oas-change', () => {
          fired = true
        })
        frame.focus()
        frame.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'ArrowLeft',
            bubbles: true,
            cancelable: true,
          }),
        )
        return { fired }
      }),
    )
    expect(r?.fired, 'ArrowLeft 派发 oas-change（裁剪框位移）').toBe(true)
  })
})

test.describe('Part 3 · SC 2.4.11 焦点不被遮挡（table 吸顶表头 scroll-padding）', () => {
  test('滚动容器按表头实测高度预留 scroll-padding-block-start', async ({ page }) => {
    await page.goto('/components/table', { waitUntil: 'load' })
    await settle(page)
    const r = await probeWithRetry(page, () =>
      page.evaluate(() => {
        const find = (root: Document | ShadowRoot, depth: number): HTMLElement | null => {
          if (depth > 12) return null
          for (const h of [...root.querySelectorAll('oas-table')] as HTMLElement[]) {
            const sc = h.shadowRoot?.querySelector<HTMLElement>('.table-scroll')
            if (sc && sc.getBoundingClientRect().height > 0) return h
          }
          for (const el of root.querySelectorAll('*')) {
            if (el.shadowRoot) {
              const hit = find(el.shadowRoot, depth + 1)
              if (hit) return hit
            }
          }
          return null
        }
        const h = find(document, 0)
        if (!h) return null
        const sc = h.shadowRoot!.querySelector<HTMLElement>('.table-scroll')!
        const thead = h.shadowRoot!.querySelector('thead')!
        // 值走 CSS 变量通道（shade CSS var() 消费，宿主 ::part 可覆盖）：读 computed
        // 而非内联——真浏览器解析 var(--oas-table-sticky-scroll-pad) 为表头实测 px
        const pad = Number.parseFloat(getComputedStyle(sc).scrollPaddingBlockStart || '0')
        return { pad, headerH: thead.getBoundingClientRect().height }
      }),
    )
    expect(r, '滚动容器 scroll-padding 探针就绪').toMatchObject({
      pad: expect.any(Number),
      headerH: expect.any(Number),
    })
    expect(r?.pad, '与表头实测高一致（焦点行滚入视口时预留表头）').toBeCloseTo(r!.headerH, 0)
  })

  test('2.4.11 手工滚动路径：网格导航方向键滚动后焦点行不被吸顶表头遮挡', async ({ page }) => {
    await page.goto('/components/table', { waitUntil: 'domcontentloaded' })
    await waitDefined(page, 'oas-table')
    // 合成挂载：grid-navigation + max-height 限高（内容超高 → 容器内滚动 + 吸顶表头）+ 30 行
    const mounted = await probeWithRetry(page, () =>
      page.evaluate(() => {
        const holder = document.createElement('div')
        holder.id = 'wcag22-grid-scroll'
        holder.style.cssText =
          'position:fixed;top:40px;left:40px;z-index:99999;background:var(--oas-color-bg,#fff);width:560px'
        const rows = Array.from({ length: 30 }, (_, i) => ({ id: String(i), name: '行' + i, age: i }))
        holder.innerHTML = `<oas-table grid-navigation max-height="220" row-key="id" columns='[{"key":"name","title":"Name"},{"key":"age","title":"Age"}]' data='${JSON.stringify(rows)}'></oas-table>`
        document.body.appendChild(holder)
        const h = holder.querySelector('oas-table') as Element & { shadowRoot?: ShadowRoot }
        const sc = h.shadowRoot?.querySelector<HTMLElement>('.table-scroll')
        if (!sc || sc.scrollHeight <= sc.clientHeight) return null
        sc.focus()
        return { scrollable: true }
      }),
    )
    expect(mounted, 'grid 表可滚动且滚动容器可聚焦').toMatchObject({ scrollable: true })
    // 手工滚动路径：网格导航方向键触发组件自算 scrollTop（不走 UA scroll-padding）
    for (let i = 0; i < 22; i++) await page.keyboard.press('ArrowDown')
    const geo = await page.evaluate(() => {
      const h = document.querySelector('#wcag22-grid-scroll oas-table') as Element & { shadowRoot?: ShadowRoot }
      const sr = h.shadowRoot!
      const sc = sr.querySelector<HTMLElement>('.table-scroll')!
      const thead = sr.querySelector('thead')!
      const active = sr.activeElement as HTMLElement | null
      const tr = active?.closest('tr.row') ?? sr.querySelector('tr.row')!
      return {
        focusRowTop: tr.getBoundingClientRect().top,
        headerBottom: thead.getBoundingClientRect().bottom,
        scrollTop: sc.scrollTop,
        reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
      }
    })
    expect(geo.scrollTop, '方向键漫游使容器真实滚动（手工滚动路径在场）').toBeGreaterThanOrEqual(1)
    expect(
      geo.focusRowTop,
      `焦点行上沿（${Math.round(geo.focusRowTop)}）不得高于表头下沿（${Math.round(geo.headerBottom)}）`,
    ).toBeGreaterThanOrEqual(geo.headerBottom - 1)
  })
})

// ==================== Part 4 全站巡检 ====================

const PAGES = readdirSync(resolve(import.meta.dirname, '../../docs/docs/components'))
  .filter((f) => f.endsWith('.md'))
  .filter((f) => f !== 'index.md')
  .map((f) => `/components/${basename(f, '.md')}.html`)

/** 登记缺口（审计报告编号）：sweep 判 fail 时匹配即放行。清单外新缺口 = 红门。 */
interface RegisteredGap {
  id: string
  hostRe: RegExp
  targetRe?: RegExp
  reason: string
}
const ALLOWLIST: RegisteredGap[] = [
  {
    id: 'R1',
    hostRe: /oas-input-number/,
    targetRe: /^button$/,
    reason: '右侧堆叠步进钮 20×12：间距例外结构性不成立（两钮 24px 圆必相交），需控件高度 ≥52px 的设计变更',
  },
  {
    id: 'R6',
    hostRe: /oas-virtual-list|oas-tabs/,
    targetRe: /^(div)$/,
    reason: '滚动容器 tabindex=0（axe scrollable-region-focusable）：滚动非指针操作目标，不在 2.5.8 范围',
  },
  // （table 勾选格整格委托 / tree 勾选框热区 / transfer listbox 行语义）已达标移除；
  // （carousel 点距 13px 间距例外成立）/ （index-bar 行高 25 间距例外成立）/
  // （pagination xs 档钮高 24 直接达标）/ （traffic-lights 点距 13px 间距例外成立）
  // 已修移除；（scheduler 日期钮/事件芯片/更多/跨日条/时间线资源条全部 ≥24）/
  // （resource 条高 token 缺省 24，CSS+JS 同源）/ （gantt 条高 token 缺省 24、
  // 里程碑 ::before 横扩 24、连线命中带 24、展开钮热区）已修移除
  {
    id: 'R16',
    hostRe: /oas-sidebar/,
    targetRe: /^div$/,
    reason:
      '侧栏拖拽把手 6px 贴宿主边缘：命中区已定向向宿主内侧扩 21px（bounding box 27px ≥24，宿主内有效命中 24px，WCAG 2.5.8 口径达标）；本门禁以视觉盒中心 ±11 环带采样，比 WCAG 口径更严（命中区中心相对视觉盒偏移 9px）——贴缘交互语义与对称命中物理冲突，维持登记',
  },
]

/** 全站目标尺寸巡检判定（浏览器内执行）：命中感知覆盖 + 24px 圆间距例外，返回原始
    offender 串（host|tag.cls|WxH|uncovered=N）——复用于全站 sweep 与防漂移门活性哨兵 */
const SWEEP_FN = (): string[] => {
  const SEL =
    'button, a[href], input, select, textarea, [role="button"], [role="tab"], [role="option"], ' +
    '[role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"], [role="slider"], ' +
    '[role="spinbutton"], [role="switch"], [role="checkbox"], [role="radio"], [role="combobox"], ' +
    '[role="link"], [role="separator"][tabindex], [contenteditable="true"], [tabindex]:not([tabindex="-1"])'
  interface T {
    el: Element
    x: number
    y: number
    w: number
    h: number
    tag: string
    cls: string
    host: string
    interactable: boolean
  }
  const targets: T[] = []
  const hostChain = (el: Element): string => {
    const chain: string[] = []
    let host = el.getRootNode() instanceof ShadowRoot ? (el.getRootNode() as ShadowRoot).host : null
    while (host) {
      chain.unshift(host.tagName.toLowerCase())
      const next = host.getRootNode()
      host = next instanceof ShadowRoot ? next.host : null
    }
    return chain.join('<')
  }
  const isInteractable = (el: Element): boolean => {
    // 滚动容器（无角色 tabindex div）不是指针操作目标（WCAG Understanding 2.5.8）
    if (el.tagName === 'DIV' || el.tagName === 'SPAN') {
      const role = el.getAttribute('role')
      if (!role && el.getAttribute('tabindex') !== null) return false
    }
    return true
  }
  const walk = (root: Document | ShadowRoot, depth: number): void => {
    if (depth > 12) return
    for (const el of root.querySelectorAll(SEL)) {
      const r = el.getBoundingClientRect()
      if (r.width <= 0 || r.height <= 0) continue
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.pointerEvents === 'none') continue
      const host = hostChain(el)
      if (!host) continue // 只审组件目标；文档主题/页面自有内容不属组件库责任
      targets.push({
        el,
        x: r.x,
        y: r.y,
        w: r.width,
        h: r.height,
        tag: el.tagName.toLowerCase(),
        cls: (typeof el.className === 'string' ? el.className : '').split(/\s+/).filter(Boolean).slice(0, 3).join('.'),
        host: host.split('<').slice(-2).join('<'),
        interactable: isInteractable(el),
      })
    }
    for (const el of root.querySelectorAll('*')) {
      if (el.shadowRoot) walk(el.shadowRoot, depth + 1)
    }
  }
  walk(document, 0)
  // 采集后统一刷新几何：判定与采集之间可能已发生布局变化（字体落定/组件升级/主题样式到位），
  // 用采集瞬间的尺寸会把已正常渲染的目标误判为小目标（CI 实测：主题 token 晚到时按钮塌成
  // 36×18，采样命中正常尺寸却按旧尺寸记缺口）。尺寸判定一律以判定时实读为准。
  for (const t of targets) {
    const r = t.el.getBoundingClientRect()
    if (r.width === 0 && r.height === 0) continue
    t.x = r.x
    t.y = r.y
    t.w = r.width
    t.h = r.height
  }
  const insideViewport = (x: number, y: number): boolean => x >= 0 && y >= 0 && x <= innerWidth && y <= innerHeight
  // 命中感知覆盖：– 修复形态是命中区外扩（:before 透明热区 hit-test 归属宿主元素 /
  // 负 margin 原生 input），视觉 bbox 不变而命中区 ≥24——纯视觉尺寸判定会把已修复目标
  // 误报为缺口，必须按「用户指针能否命中」判定。
  const targetMap = new Map<Element, T>(targets.map((t) => [t.el, t]))
  const shadowHostsOf = (el: Element): Element[] => {
    const chain: Element[] = []
    let n: Element = el
    for (;;) {
      const r = n.getRootNode()
      if (!(r instanceof ShadowRoot)) break
      chain.push(r.host)
      n = r.host
    }
    return chain
  }
  const hitCovers = (hit: Element | null, t: T): boolean => {
    if (!hit) return false
    if (hit === t.el || t.el.contains(hit)) return true
    // 命中其他已收集交互目标：同族（同 host、同选择器形态的相邻成员——carousel 指示点/
    // index-bar 字母/红绿灯圆点/折叠钮等密集同动作组）= 该点被同组邻居热区接管，误触后果
    // 是操作相邻同类项而非无关内容，按 WCAG 密集组整组评估口径记为覆盖（该组间距例外
    // 仍不成立的事实如实登记审计报告「密集组例外」，不在本门假装达标）；异族 = 别的目标
    // 的热区，不算本目标覆盖（密度交给间距例外判定，防同宿主密集小目标互相掩护）。
    // cls 前缀互配以 `.` 分隔（cls 由 class 列表 join('.')）；cls 为空（SVG/无 class 元素）
    // 不并族——空串全等会让同 host 同 tag 的不同动作目标互相掩护
    const hitT = targetMap.get(hit)
    if (hitT) {
      const clsPair =
        t.cls !== '' &&
        hitT.cls !== '' &&
        (hitT.cls === t.cls || hitT.cls.startsWith(`${t.cls}.`) || t.cls.startsWith(`${hitT.cls}.`))
      return hitT.host === t.host && hitT.tag === t.tag && clsPair
    }
    // 包装祖先（label 包 input 的点击转发形态）
    if (hit.contains(t.el)) return true
    // shadow 宿主命中（elementFromPoint 对 shadow 内命中 retarget 到 host）：命中宿主自身
    // = 伪元素热区或宿主内非交互区域被命中。折叠演示块（demo-block--collapsed）裁剪态已被
    // display:none 跳过；此处**不做** h.contains(hit)（宿主 light 子树命中也算覆盖会把
    // 「组件中部新增小目标」放行——门禁漏检面扩大，评论与实现必须一致）
    const hosts = shadowHostsOf(t.el)
    if (hosts.some((h) => hit === h)) return true
    // hit 在嵌套 shadow 内：仅当与目标同属一个直接 shadow 宿主（同一组件渲染栈）才放行——
    // 链上相交但宿主不同 = 命中落进了别的子组件，不构成覆盖
    const hitHost = shadowHostsOf(hit)[0]
    return hitHost !== undefined && hitHost === hosts[0]
  }
  // 24px 圆间距例外（WCAG 2.5.8 Spacing）：以目标中心为圆心、直径 24 的圆不与任何其他
  // 可交互目标相交、也不与其他未达标目标的圆相交 → 例外成立（相切即视为相交）
  const spacingException = (t: T): boolean => {
    const cx = t.x + t.w / 2
    const cy = t.y + t.h / 2
    for (const o of targets) {
      if (o === t || !o.interactable) continue
      // 圆 vs 其他目标 bbox：圆心到矩形最近点距离 ≤ r 即相交
      const nx = Math.max(o.x, Math.min(cx, o.x + o.w))
      const ny = Math.max(o.y, Math.min(cy, o.y + o.h))
      const dx = cx - nx
      const dy = cy - ny
      if (dx * dx + dy * dy <= 12 * 12) return false
      // 圆 vs 其他未达标目标的圆：两圆 r=12，中心距 ≤ 24 即相交
      if (o.w < 24 || o.h < 24) {
        const ddx = cx - (o.x + o.w / 2)
        const ddy = cy - (o.y + o.h / 2)
        if (ddx * ddx + ddy * ddy <= 24 * 24) return false
      }
    }
    return true
  }
  const offenders: string[] = []
  for (const t of targets) {
    const disabled = (t.el as HTMLButtonElement | HTMLInputElement).disabled === true
    if (disabled || t.el.getAttribute('aria-disabled') === 'true') continue
    if (t.w >= 24 && t.h >= 24) continue
    // 采样前把目标滚入视口中心：文档站长页下方的目标不滚入则 9 点全在视口外被 continue
    // 跳过 = 「首屏以下目标全部不判」的漏检假绿。滚动后坐标即时重读（其余目标的判定
    // 各自滚动，互不影响）
    ;(t.el as HTMLElement).scrollIntoView({ block: 'center', behavior: 'instant' })
    const box = t.el.getBoundingClientRect()
    // display:none（折叠演示块内目标）：scrollIntoView 无效、rect 全 0——非真实指针目标不判
    // （与「视口外 continue」同口径，并防坐标 (0,0) 附近的误采样）
    if (box.width === 0 && box.height === 0) continue
    const cx = box.x + box.width / 2
    const cy = box.y + box.height / 2
    let uncovered = 0
    for (const dx of [-11, 0, 11]) {
      for (const dy of [-11, 0, 11]) {
        const px = cx + dx
        const py = cy + dy
        if (!insideViewport(px, py)) continue // scrollIntoView 后仍出视口（fixed 越界等）：不判
        const hit = document.elementFromPoint(px, py)
        if (!hitCovers(hit, t)) uncovered++
      }
    }
    // 有效热区 ≥24（环带全覆盖）或 24px 圆间距例外成立 = 合规不计；
    // 均不成立才进入 ALLOWLIST 比对（防漂移门：清单外新缺口必红）
    if (uncovered > 0 && !spacingException(t)) {
      // 诊断尾巴（仅在失败信息里出现）：把计算样式带上，便于区分「真实小目标」与
      // 「样式/主题未就绪导致的塌缩渲染」（CI 实抓过 36×18 且各项 token 缺失的样本）
      const cs = getComputedStyle(t.el)
      const tok = getComputedStyle(document.documentElement).getPropertyValue('--oas-control-height-md').trim()
      const root = t.el.getRootNode()
      const hostEl = root instanceof ShadowRoot ? root.host : null
      const demo = hostEl?.closest('.demo-block')?.querySelector('h3')?.textContent?.trim() ?? ''
      const diag = `demo=${demo.slice(0, 20)}|h=${cs.height}|lh=${cs.lineHeight}|pad=${cs.padding}|fs=${cs.fontSize}|tok=${tok || '∅'}`
      offenders.push(
        `${t.host}|${t.tag}.${t.cls}|${Math.round(box.width)}x${Math.round(box.height)}|uncovered=${uncovered}|${diag}`,
      )
    }
  }
  return offenders
}

test.describe('Part 4 · 全站目标尺寸巡检（防漂移门）', () => {
  for (const path of PAGES) {
    test(`target-size sweep: ${path}`, async ({ page }) => {
      await page.goto(path, { waitUntil: 'load' })
      // 主题设计 token 就绪：docs 主题样式在慢机可能晚于 load 生效，组件此时按无 token 渲染
      // （按钮塌成内容尺寸，CI 实测 36×18 假缺口）。目标尺寸必须在最终样式下判定。
      await page
        .waitForFunction(
          () => getComputedStyle(document.documentElement).getPropertyValue('--oas-control-height-md').trim() !== '',
          undefined,
          { timeout: 10_000 },
        )
        .catch(() => {})
      await page.evaluate(() => document.fonts.ready)
      await settle(page)
      let offenders = await page.evaluate(SWEEP_FN)
      // 布局稳定性守卫：目标尺寸是稳定布局属性，慢机首测可能撞上组件刚挂载/字体刚换行的一帧
      // （实测：CI 上单个按钮测得 36×18 的未套样式态，同机重试仍复现，但布局落定后不再出现）。
      // 命中未登记项时等一帧空闲再测一次，以第二次为准——真实的 <24 目标布局稳定，二次仍会被抓到。
      if (offenders.some((o) => !ALLOWLIST.some((a) => a.hostRe.test(o.split('|')[0] ?? '')))) {
        await settle(page)
        offenders = await page.evaluate(SWEEP_FN)
      }
      const unexpected = offenders.filter((o) => {
        const host = o.split('|')[0] ?? ''
        const targetTag = (o.split('|')[1] ?? '').split('.')[0] ?? ''
        return !ALLOWLIST.some((a) => a.hostRe.test(host) && (!a.targetRe || a.targetRe.test(targetTag)))
      })
      expect(
        unexpected,
        [
          '发现登记清单外的 <24×24 目标（全站巡检防漂移门）。',
          '新缺口请先登记审计编号并在 ALLOWLIST 挂编号，或直接修复。',
          ...unexpected.slice(0, 12),
        ].join('\n'),
      ).toEqual([])
    })
  }

  // 防漂移门活性哨兵：sweep 算法不得退化为「恒放行」。 登记缺口（input-number 右侧
  // 堆叠步进钮 20×12）必须仍被原始判定产出并经 ALLOWLIST 过滤——原始 offender 归零即
  // 门失效（命中感知判定被改坏时所有页面会静默全绿）。未来若修复该缺口，本哨兵与
  // 登记项一并移除。
  test('防漂移门活性哨兵：input-number 页原始缺口仍被产出且全部落在登记项', async ({ page }) => {
    await page.goto('/components/input-number.html', { waitUntil: 'load' })
    await waitDefined(page, 'oas-input-number')
    // webkit 高并发下组件注册晚于固定等待 → 页面无目标 → 产出 0（与「门退化」不可区分）：
    // matched>0 才接受（重试等待就绪），判定标准不放宽
    const res = await probeWithRetry(page, async () => {
      const raw = await page.evaluate(SWEEP_FN)
      const r1 = ALLOWLIST.find((a) => a.id === 'R1')!
      const matched = raw.filter((o) => {
        const host = o.split('|')[0] ?? ''
        const targetTag = (o.split('|')[1] ?? '').split('.')[0] ?? ''
        return r1.hostRe.test(host) && (!r1.targetRe || r1.targetRe.test(targetTag))
      })
      return matched.length > 0 ? { raw, matched } : null
    })
    expect(res?.matched.length, 'input-number 页不得出现之外的原始缺口').toBe(res?.raw.length)
  })
})
