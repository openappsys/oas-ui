// 复核回归：navigation-menu——历史缺陷固化断言。

import { test, expect, type Page } from '@playwright/test'
import { up } from './helpers'

// 遗留流程套件：浮层组件 portal 缺省开启后，本套件维持原位路径覆盖（面板驻留组件
// shadow，shadow 作用域查询/几何断言才成立）。默认 portal 流由各组件 portal 专属回归覆盖
// （对齐 select / select-portal 先例）。全部已接线标签统一 patch；动态创建的实例也纳入：
// document 级 MutationObserver 在节点插入瞬间打上 portal="off"。
const PORTAL_TAGS = [
  'oas-select',
  'oas-dropdown',
  'oas-date-picker',
  'oas-time-picker',
  'oas-tree-select',
  'oas-cascader',
  'oas-combobox',
  'oas-auto-complete',
  'oas-mentions',
  'oas-popconfirm',
  'oas-context-menu',
  'oas-bottom-sheet',
  'oas-curtain',
  'oas-share-sheet',
  'oas-page-loading',
  'oas-backdrop',
  'oas-coupon',
  'oas-filter',
  'oas-avatar-group',
  'oas-chart',
  'oas-kanban',
  'oas-table',
]
// 默认 portal 开态下 .viewport/.panel-footer/.sub-panel/.overflow-panel 等面板节点搬入
// body 级 .oas-portal-navigation-menu 宿主 shadow（宿主 __overlayPortalOwner === nav）；
// 面板相关查询统一经面板根：原位优先组件 shadow（.viewport 与 .overflow-panel 均在组件 shadow），
// portal 态激活面板被搬出（组件 shadow 缺其一）按 owner 反查宿主 shadow。触发器按钮
// （.top-item/.bar/.arrow/.indicator/.top-more）仍在 nav.shadowRoot，不经此 helper。
const PANEL_ROOT_INIT = () => {
  ;(window as unknown as { __navPanelRoot: (nav: Element) => ShadowRoot | null }).__navPanelRoot = (nav) => {
    const own = nav.shadowRoot
    if (own && own.querySelector('.viewport') && own.querySelector('.overflow-panel')) return own
    const hosts = [...document.querySelectorAll<HTMLElement>('.oas-portal-navigation-menu')]
    const host = hosts.find((h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === nav)
    return host?.shadowRoot ?? own
  }
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(PANEL_ROOT_INIT)
  await page.addInitScript((tags) => {
    const obs = new MutationObserver((muts) => {
      for (const m of muts) {
        for (const n of m.addedNodes) {
          if (n instanceof Element) patchTree(n)
        }
      }
    })
    // 穿透 open shadow：字段在宿主组件 shadow 内动态创建时（如 schema-form），document 级
    // MutationObserver 够不到 shadow 边界——attachShadow hook + 递归穿透给所有 open shadow 挂观察
    const patchTree = (root: ParentNode) => {
      if (root instanceof Element && tags.includes(root.localName)) root.setAttribute('portal', 'off')
      for (const tag of tags) root.querySelectorAll?.(tag).forEach((el) => el.setAttribute('portal', 'off'))
      const nodes: ParentNode[] = [root, ...Array.from(root.querySelectorAll?.('*') ?? [])]
      for (const node of nodes) {
        if (node instanceof Element && node.shadowRoot) {
          patchTree(node.shadowRoot)
          obs.observe(node.shadowRoot, { childList: true, subtree: true })
        }
      }
    }
    const origAttach = Element.prototype.attachShadow
    Element.prototype.attachShadow = function (init: ShadowRootInit) {
      const root = origAttach.call(this, init)
      if (init.mode === 'open') {
        obs.observe(root, { childList: true, subtree: true })
        queueMicrotask(() => patchTree(root))
      }
      return root
    }
    obs.observe(document, { childList: true, subtree: true })
    patchTree(document)
  }, PORTAL_TAGS)
})

test('navigation-menu 箭头跟随触发器：面板箭头 --arrow-x 随触发器切换而移动', async ({ page }) => {
  await page.goto('/components/navigation-menu.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#nav-arrow')
  const r = await page.evaluate(async () => {
    const host = document.querySelector('#nav-arrow')!
    host.scrollIntoView({ block: 'center' })
    await new Promise((res) => setTimeout(res, 300))
    const triggers = [...host.shadowRoot!.querySelectorAll<HTMLElement>('[aria-expanded]')]
    // 前提失败必须红：demo 结构变化导致触发器缺失时，把实况带回 Node 侧显式断言失败，
    // 不得 if(skip)return 静默跳过（假绿）。
    if (triggers.length < 2) return { triggerCount: triggers.length, x1: '', x2: '' }
    const t0 = triggers[0]!
    const t1 = triggers[1]!
    t0.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    await new Promise((res) => setTimeout(res, 450))
    const arrow1 = host.shadowRoot!.querySelector<HTMLElement>('.arrow, [class*="arrow"]')
    const x1 = arrow1 ? arrow1.style.getPropertyValue('--arrow-x') : ''
    t0.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }))
    await new Promise((res) => setTimeout(res, 400))
    t1.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    await new Promise((res) => setTimeout(res, 450))
    const arrow2 = host.shadowRoot!.querySelector<HTMLElement>('.arrow, [class*="arrow"]')
    const x2 = arrow2 ? arrow2.style.getPropertyValue('--arrow-x') : ''
    return { triggerCount: triggers.length, x1, x2 }
  })
  expect(
    r.triggerCount,
    '前提：#nav-arrow demo 应提供至少两个触发器（结构变化必须显式失败，不得静默跳过）',
  ).toBeGreaterThanOrEqual(2)
  expect(r.x1, '箭头变量应被 JS 写入（非空）').not.toBe('')
  expect(r.x2, '箭头变量应被 JS 写入（非空）').not.toBe('')
  expect(r.x1, '箭头位置应随触发器切换而变化').not.toBe(r.x2)
})

// —— 缺陷回归：breadcrumb ellipsis 模式项下拉不被 nav 自裁剪 ——
// 曾现缺陷：nav.ellipsis 的 overflow:hidden 双轴裁剪会裁掉向下展开的项下拉面板。
// 修复为 overflow-x:clip + overflow-y:visible（只裁横轴防溢出闪动，纵轴放行下拉）。
test('navigation-menu 箭头几何对准触发器中心（水平+垂直）且营销位不溢出面板（真实 rect 断言）', async ({ page }) => {
  await page.goto('/components/navigation-menu.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-navigation-menu')
  const probe = async (sel: string, vertical: boolean) =>
    page.evaluate(
      async ({ sel, vertical }) => {
        const host = document.querySelector(sel as string) as HTMLElement | null
        if (!host) return null
        host.scrollIntoView({ block: 'center' })
        await new Promise((res) => setTimeout(res, 250))
        const trig = [...host.shadowRoot!.querySelectorAll<HTMLElement>('[aria-expanded]')][0]
        trig?.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
        await new Promise((res) => setTimeout(res, 650))
        const panelRoot = (window as unknown as { __navPanelRoot: (n: Element) => ShadowRoot }).__navPanelRoot
        const ar = host.shadowRoot!.querySelector('.arrow') as HTMLElement
        const vp = panelRoot(host).querySelector('.viewport') as HTMLElement
        const pf = panelRoot(host).querySelector('.panel-footer') as HTMLElement | null
        const tr = trig!.getBoundingClientRect()
        const arR = ar.getBoundingClientRect()
        const vr = vp.getBoundingClientRect()
        const fr = pf && !pf.hidden ? pf.getBoundingClientRect() : null
        return {
          trigC: vertical ? (tr.top + tr.bottom) / 2 : (tr.left + tr.right) / 2,
          arrowC: vertical ? (arR.top + arR.bottom) / 2 : (arR.left + arR.right) / 2,
          // 箭头跨边悬置（探出面板边缘）：顶部可探出面板顶缘之上，但左右两侧不越面板、
          // 探出量收敛（顶边探出 ≤ 12px 半数对角，不悬空漂离）
          arrowInVp:
            arR.left >= vr.left - 2 &&
            arR.right <= vr.right + 2 &&
            vr.top - arR.top <= 10 &&
            arR.bottom <= vr.bottom + 2,
          pfOverflow: fr ? Math.round(fr.bottom - vr.bottom) : null,
        }
      },
      { sel, vertical },
    )
  const horiz = await probe('#nav-arrow', false)
  // （probe 返回 null 的情形由下方 horiz!.arrowC 解引用自然失败覆盖，冗余存在性检查已删）
  expect(Math.abs(horiz!.arrowC - horiz!.trigC), '水平箭头中心对准触发器中心（±2px）').toBeLessThanOrEqual(2)
  expect(horiz!.arrowInVp, '箭头不越出面板').toBe(true)
  const vert = await probe('oas-navigation-menu[orientation="vertical"]', true)
  expect(Math.abs(vert!.arrowC - vert!.trigC), '垂直箭头中心对准触发器中心（±2px）').toBeLessThanOrEqual(2)
  const footer = await probe('#nav-footer', false)
  expect(footer!.pfOverflow, '营销位底缘不超出面板（≤0px 溢出）').toBeLessThanOrEqual(0)
})

// —— 缺陷回归：navigation-menu 面板碰撞翻转后箭头脱节 ——
// 曾现缺陷：箭头位置写死「面板在 nav 下方/右侧」，flip-up（面板翻到触发器上方）后
// 箭头仍留在翻转前位置——悬空在面板外 49px 且背对触发器。修复：syncViewportPosition
// 把 flip 类镜像到箭头，CSS flip 变体换边贴合面板、尖端反向指向触发器。
test('navigation-menu flip-up 后箭头贴面板底边指向触发器（不悬空脱节）', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 420 })
  await page.goto('/components/navigation-menu.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#nav-arrow')
  const r = await page.evaluate(async () => {
    const host = document.querySelector('#nav-arrow')!
    host.scrollIntoView({ block: 'end' })
    await new Promise((res) => setTimeout(res, 300))
    const trig = [...host.shadowRoot!.querySelectorAll<HTMLElement>('[aria-expanded]')][0]
    trig?.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    await new Promise((res) => setTimeout(res, 700))
    const panelRoot = (window as unknown as { __navPanelRoot: (n: Element) => ShadowRoot }).__navPanelRoot
    const ar = host.shadowRoot!.querySelector('.arrow') as HTMLElement
    const vp = panelRoot(host).querySelector('.viewport') as HTMLElement
    const tr = trig!.getBoundingClientRect()
    const arR = ar.getBoundingClientRect()
    const vr = vp.getBoundingClientRect()
    const cs = getComputedStyle(ar)
    return {
      flipUp: vp.classList.contains('flip-up'),
      arrowFlip: ar.classList.contains('flip-up'),
      // flip-up 箭头朝向：贴面板底边、尖朝下指触发器——rotate45 菱形用右下两描边边
      // （border-right + border-bottom）构成 ▼ chevron；非 rotate 矩阵或缺描边即方向错
      tipDown:
        cs.transform.includes('matrix') && parseFloat(cs.borderRightWidth) > 0 && parseFloat(cs.borderBottomWidth) > 0,
      // 面板在触发器上方；箭头应贴面板底边（顶部 ≥ 面板底-12，底部 ≤ 面板底+12）
      arrowAttachedToPanel: arR.top >= vr.bottom - 12 && arR.bottom <= vr.bottom + 12,
      // 箭头在触发器与面板之间（不悬空到面板另一侧之外）
      arrowOnTriggerSide: arR.bottom <= tr.top + 2,
      arrowXCentered: Math.abs((arR.left + arR.right) / 2 - (tr.left + tr.right) / 2) <= 2,
    }
  })
  expect(r.flipUp, '短视口应触发 flip-up').toBe(true)
  expect(r.arrowFlip, '箭头应镜像 flip-up 类').toBe(true)
  expect(r.tipDown, 'flip-up 箭头尖端应朝下（clip-path 含底边中点，不反装）').toBe(true)
  expect(r.arrowAttachedToPanel, '箭头应贴翻转后面板底边').toBe(true)
  expect(r.arrowOnTriggerSide, '箭头应在触发器一侧').toBe(true)
  expect(r.arrowXCentered, '箭头 X 向对准触发器中心').toBe(true)
})

// —— 缺陷回归：navigation-menu 箭头内缩面板（用户三连实测揪出） ——
// 曾现缺陷：箭头 clip-path 直角三角 top:calc(100%+space-1-1px) 高 6px——5px 埋在面板
// 内部、仅 1px 探出顶边，视觉上缩成面板里的小凹槽而非「从面板探出的箭头」。
// 修复：改 menubar 同款 rotate45 描边菱形、跨面板边缘悬置（探出侧指向宿主）。
test('navigation-menu 箭头跨面板边缘探出指向宿主（rotate45 悬置，不内缩面板）', async ({ page }) => {
  await page.goto('/components/navigation-menu.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#nav-arrow')
  const r = await page.evaluate(async () => {
    const host = document.querySelector('#nav-arrow')!
    host.scrollIntoView({ block: 'center' })
    await new Promise((res) => setTimeout(res, 250))
    const trig = [...host.shadowRoot!.querySelectorAll<HTMLElement>('[aria-expanded]')][0]
    trig?.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    await new Promise((res) => setTimeout(res, 600))
    const panelRoot = (window as unknown as { __navPanelRoot: (n: Element) => ShadowRoot }).__navPanelRoot
    const ar = host.shadowRoot!.querySelector('.arrow') as HTMLElement
    const vp = panelRoot(host).querySelector('.viewport') as HTMLElement
    const tr = trig!.getBoundingClientRect()
    const arR = ar.getBoundingClientRect()
    const vr = vp.getBoundingClientRect()
    const cs = getComputedStyle(ar)
    return {
      // 探出面板顶缘：箭头顶部必须在面板顶之上（跨边悬置，不内缩）
      protrudeAbove: arR.top < vr.top,
      protrudeAmount: Math.round(vr.top - arR.top),
      // rotate45 菱形形态（computed transform 为旋转矩阵，描边 chevron 指向宿主）
      isRotated: cs.transform.includes('matrix'),
      hasBorder: parseFloat(cs.borderTopWidth) > 0,
      panelBelowTrigger: vr.top > tr.bottom,
      arrowXCentered: Math.abs((arR.left + arR.right) / 2 - (tr.left + tr.right) / 2) <= 2,
    }
  })
  expect(r.protrudeAbove, '箭头应探出面板顶缘（跨边悬置，不内缩面板）').toBe(true)
  expect(r.protrudeAmount, '探出量应明显（≥3px）').toBeGreaterThanOrEqual(3)
  expect(r.isRotated, '箭头应为 rotate45 菱形').toBe(true)
  expect(r.hasBorder, '箭头应有描边 chevron 轮廓').toBe(true)
  expect(r.panelBelowTrigger, '面板应在触发器下方').toBe(true)
  expect(r.arrowXCentered, '箭头 X 向对准触发器中心').toBe(true)
})

// —— 缺陷回归：dropdown 箭头开合时序与面板错位 ——
// 曾现缺陷：开合动画只挂 oas-menu（fade+scale），箭头是兄弟节点无动画——
// 打开瞬间箭头先显（描边线先亮后融）、关闭时箭头原地留守慢一拍消失。
// 修复：箭头补与面板同时长的 fade（仅透明度），两端时序对齐。
test('navigation-menu delay-duration=0 移入子菜单不收回（关闭宽限独立于打开延迟）', async ({ page }) => {
  // 坑：scheduleClose 曾复用 delay-duration 作关闭宽限——delay-duration="0" 的 demo
  // 指针离开触发器后 setTimeout(0) 先于 viewport mouseenter 执行，面板在指针到达前关闭
  await page.goto('/components/navigation-menu.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-navigation-menu')
  // 把 demo 滚进视口：真实指针必须能到达触发器与面板（面板在折叠线下时 elementFromPoint 为空，
  // 真实指针事件无法命中——先滚动到位再做真实交互）
  const trigPt = await page.evaluate(async () => {
    const nav = [...document.querySelectorAll('oas-navigation-menu')].find(
      (n) => n.getAttribute('delay-duration') === '0',
    )!
    nav.scrollIntoView({ block: 'center' })
    await new Promise((r) => setTimeout(r, 150))
    const trigger = nav.shadowRoot!.querySelectorAll('[part="top-item"]')[0] as HTMLElement
    const tr = trigger.getBoundingClientRect()
    return { x: tr.x + tr.width / 2, y: tr.y + tr.height / 2 }
  })
  // 记录 viewport 的 pointerenter（监听直接挂 shadow 内 viewport：document 层监听的 e.target
  // 会被 shadow retarget 成 host，contains 判定永远不中）
  await page.evaluate(() => {
    ;(window as unknown as { __vpEntered?: boolean }).__vpEntered = false
    const nav = [...document.querySelectorAll('oas-navigation-menu')].find(
      (n) => n.getAttribute('delay-duration') === '0',
    )!
    const panelRoot = (window as unknown as { __navPanelRoot: (n: Element) => ShadowRoot }).__navPanelRoot
    const vp = panelRoot(nav).querySelector('[part="viewport"]')!
    vp.addEventListener('pointerenter', () => {
      ;(window as unknown as { __vpEntered?: boolean }).__vpEntered = true
    })
  })
  // 真实悬停触发器开面板
  await page.mouse.move(trigPt.x, trigPt.y)
  // 等面板打开：viewport 可见（display 非 none 且 opacity > 0）
  await expect
    .poll(() =>
      page.evaluate(() => {
        const nav = [...document.querySelectorAll('oas-navigation-menu')].find(
          (n) => n.getAttribute('delay-duration') === '0',
        )!
        const panelRoot = (window as unknown as { __navPanelRoot: (n: Element) => ShadowRoot }).__navPanelRoot
        const cs = getComputedStyle(panelRoot(nav).querySelector('[part="viewport"]') as HTMLElement)
        return cs.display !== 'none' && Number(cs.opacity) > 0
      }),
    )
    .toBe(true)
  // 面板几何就绪后取进入点（视口中心偏上，避开边缘）
  const vpPt = await page.evaluate(() => {
    const nav = [...document.querySelectorAll('oas-navigation-menu')].find(
      (n) => n.getAttribute('delay-duration') === '0',
    )!
    const panelRoot = (window as unknown as { __navPanelRoot: (n: Element) => ShadowRoot }).__navPanelRoot
    const vr = panelRoot(nav).querySelector('[part="viewport"]')!.getBoundingClientRect()
    return { x: vr.x + vr.width / 2, y: vr.y + Math.min(vr.height * 0.3, 80) }
  })
  // 真实鼠标移动：跨过触发器→面板间隙进入面板（复现原 bug 的时序）
  await page.mouse.move(vpPt.x, vpPt.y, { steps: 8 })
  // 等指针真实进入面板（旧缺陷：setTimeout(0) 先关闭 → viewport display:none 收不到 enter，此 poll 超时）
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __vpEntered?: boolean }).__vpEntered === true))
    .toBe(true)
  const still = await page.evaluate(() => {
    const nav = [...document.querySelectorAll('oas-navigation-menu')].find(
      (n) => n.getAttribute('delay-duration') === '0',
    )!
    const panelRoot = (window as unknown as { __navPanelRoot: (n: Element) => ShadowRoot }).__navPanelRoot
    const vp = panelRoot(nav).querySelector('[part="viewport"]') as HTMLElement
    const cs = getComputedStyle(vp)
    return cs.display !== 'none' && Number(cs.opacity) > 0
  })
  expect(still, '移入面板后面板必须保持打开（关闭宽限独立于打开延迟）').toBe(true)
})

// —— 能力回归：菜单家族 per-item 图标颜色（iconColor / icon-color，2026-08-29） ——
// 曾缺：oas-menu / oas-menubar / oas-navigation-menu 图标固定 currentColor 随文字色，
// 仅 oas-sidebar 有 iconColor。修复后：items JSON 的 iconColor 与子元素 icon-color 通道
// 均固定图标色（svg 外层 stroke + 内置 path 的 currentColor 替换），缺省保持 currentColor。
test('navigation-menu 垂直方向指示条对准活动触发器（bottom 锚点未重置 + 同帧 offsetTop 旧值双坑）', async ({
  page,
}) => {
  await page.goto('/components/navigation-menu.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-navigation-menu')
  // 找垂直形态的 nav（bar.vertical），真实 hover 第一个带子项的触发器。
  // scrollIntoView 用 behavior:'instant' 同步滚动后立即读 rect（坐标不落在滚动半途，同 helpers
  // centerOf 的理由）；并返回触发器 data-value——轮询与末段断言都按它唯一定位，不再每轮用
  // 「aria-expanded || chevron」重找（hover 未生效时该谓词会退化为首个带箭头项，与被 hover 项
  // 可能是两个元素，几何对齐关系随之错位）。
  const target = await page.evaluate(async () => {
    const navs = [...document.querySelectorAll('oas-navigation-menu')]
    const nav = navs.find((n) => n.shadowRoot?.querySelector('.bar.vertical'))!
    const root = nav.shadowRoot!
    const trigger = [...root.querySelectorAll<HTMLElement>('[part="top-item"]')].find((t) =>
      t.querySelector('.chevron'),
    )!
    trigger.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior })
    await new Promise((r) => setTimeout(r, 150))
    const tr = trigger.getBoundingClientRect()
    return { value: trigger.getAttribute('data-value') ?? '', x: tr.x + tr.width / 2, y: tr.y + tr.height / 2 }
  })
  await page.mouse.move(target.x, target.y)
  // 语义收敛等待（不等固定时间点）：轮询到「指示条可见 + 几何与被 hover 触发器满足对齐关系」——
  // 指示条 Y 中心与触发器 Y 中心差 ≤2px、高度差 ≤2px，期望值由 DOM 每轮现算。
  // 组件垂直分支在 rAF 里写 --ind-y/--ind-h（syncIndicator 垂直分支），webkit 满载下 rAF 落帧
  // 被推迟时几何写入晚于默认 5s 谓词窗（flake 登记：predicate 5s 超时）——这里显式 15s 收敛窗，
  // 真错位照样红、慢落帧不再误报（测试侧收敛等待，不改组件源码）。容差 2px：终态是整数 offset
  // 写入 vs 浮点 rect 读数，本地实测差 <0.5px（webkit/chromium 单跑 1.8~1.9s 全绿），2px 只吸收
  // 亚像素与取整，不掩盖「贴错项/未对齐」类真缺陷。
  await expect
    .poll(
      () =>
        page.evaluate((v) => {
          const nav = [...document.querySelectorAll('oas-navigation-menu')].find((n) =>
            n.shadowRoot?.querySelector('.bar.vertical'),
          )
          const trigger = nav?.shadowRoot?.querySelector<HTMLElement>(`[part="top-item"][data-value="${v}"]`)
          const ind = nav?.shadowRoot?.querySelector<HTMLElement>('.indicator')
          if (!trigger || !ind) return false
          const tr = trigger.getBoundingClientRect()
          const ir = ind.getBoundingClientRect()
          const centerDiff = Math.abs((ir.top + ir.height) / 2 - (tr.top + tr.height) / 2)
          const heightDiff = Math.abs(ir.height - tr.height)
          return getComputedStyle(ind).opacity === '1' && centerDiff <= 2 && heightDiff <= 2
        }, target.value),
      { message: '垂直指示条应对准活动触发器（可见 + 中心差≤2px + 高度差≤2px）', timeout: 15_000 },
    )
    .toBe(true)
  // 末段断言读同一触发器（按 data-value，与轮询定位一致）：可见 + top/高度对齐（原口径 <4px）
  const r = await page.evaluate((v) => {
    const nav = [...document.querySelectorAll('oas-navigation-menu')].find((n) =>
      n.shadowRoot?.querySelector('.bar.vertical'),
    )!
    const root = nav.shadowRoot!
    const trigger = root.querySelector<HTMLElement>(`[part="top-item"][data-value="${v}"]`)!
    const ind = root.querySelector<HTMLElement>('.indicator')!
    const tr = trigger.getBoundingClientRect()
    const ir = ind.getBoundingClientRect()
    return {
      indVisible: getComputedStyle(ind).opacity === '1',
      topDiff: Math.abs(ir.top - tr.top),
      hDiff: Math.abs(ir.height - tr.height),
    }
  }, target.value)
  expect(r.indVisible, '指示条应可见').toBe(true)
  expect(r.topDiff, '指示条 top 应对准触发器 top').toBeLessThan(4)
  expect(r.hDiff, '指示条高度应等于触发器高度').toBeLessThan(4)
})

// —— 缺陷回归：navigation-menu 在 hidden→visible 浮层容器里首帧测量坍缩 ——
// 曾现缺陷：把组件动态挂载进 hidden→visible 的浮层容器（如 popover 面板）时，首帧面板不可测
// （0×0），尺寸状态（--vp-w/--vp-h）被留空且不复测——面板尺寸/翻转判定停在不可测帧。
// 修复：零尺寸不写入 + 宿主 ResizeObserver 在 0→非 0（浮层显示）时复测自愈 + 连接后一次性 rAF 复测。
// 断言：隐藏容器挂载并打开面板（A）在转为可见后，面板/视口与可见挂载（B）得到相同真实尺寸且内容可交互。
test('navigation-menu 浮层 hidden→visible：面板尺寸自愈，与可见挂载一致且可交互', async ({ page }) => {
  await page.goto('/components/navigation-menu.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-navigation-menu')
  const r = await page.evaluate(async () => {
    const items = JSON.stringify([
      { label: '总览', value: 'overview', children: [{ label: '仪表盘', value: 'dash', href: '#' }] },
      {
        label: '业务管理',
        value: 'biz',
        children: [
          { label: '订单列表', value: 'orders', href: '#' },
          { label: '客户管理', value: 'customers', href: '#' },
        ],
      },
      { label: '系统设置', value: 'sys', children: [{ label: '基础设置', value: 'settings', href: '#' }] },
    ])
    // rAF 在 headless firefox 停帧/长节流时不 resolve，等待必须 timer 驱动：rAF 与 50ms 定时器
    // 竞速——渲染健康时 rAF 先到（保持「等一帧」原语义），停帧时定时器兜底放行，await 不再
    // 无限悬挂（本用例 k<120 / k<90 循环上界挡不住体内 await，与 tooltip merge 用例同族 flake）。
    const frame = () =>
      Promise.race([new Promise((res) => requestAnimationFrame(res)), new Promise((res) => setTimeout(res, 50))])

    const build = async (hidden: boolean) => {
      const wrap = document.createElement('div')
      wrap.style.cssText = 'width:640px;padding:8px;background:#eee'
      if (hidden) wrap.style.display = 'none'
      document.body.appendChild(wrap)
      const nav = document.createElement('oas-navigation-menu') as HTMLElement
      nav.setAttribute('orientation', 'vertical')
      nav.setAttribute('items', items)
      // 受控打开：面板在挂载首帧即渲染（hidden 时即为「不可测帧」路径）
      nav.setAttribute('value', 'biz')
      wrap.appendChild(nav)
      // 等首帧渲染完成（shadow + viewport 出现）再翻可见——必须在 hidden 态完成首帧才
      // 是「不可测帧挂载」复现路径（条件门替代固定 tick(60)）
      const panelRoot = (window as unknown as { __navPanelRoot: (n: Element) => ShadowRoot }).__navPanelRoot
      for (let k = 0; k < 120 && !panelRoot(nav).querySelector('[part="viewport"]'); k++) await frame()
      if (hidden) {
        wrap.style.display = ''
      }
      // 等 RO 自愈 + width/height 过渡落定（.viewport transition 0.2s）：--vp-w 已写入且
      // viewport rect 连续 2 帧一致（条件门替代固定 tick(350)——高负载下固定 sleep 不够，
      // 全量 e2e 实测会量到过渡半途、尺寸断言抖动）
      const settled = async (): Promise<boolean> => {
        const vp0 = panelRoot(nav).querySelector('[part="viewport"]') as HTMLElement | null
        if (!vp0 || vp0.style.getPropertyValue('--vp-w') === '') return false
        const ra = vp0.getBoundingClientRect()
        await frame()
        await frame()
        const rb = vp0.getBoundingClientRect()
        return ra.x === rb.x && ra.y === rb.y && ra.width === rb.width && ra.height === rb.height
      }
      for (let k = 0; k < 90 && !(await settled()); k++) await frame()
      const sr = panelRoot(nav)
      const vp = sr.querySelector('[part="viewport"]') as HTMLElement
      const panel = sr.querySelector('[part="panel"]') as HTMLElement
      const grid = panel.querySelector('[part="grid"]') as HTMLElement | null
      const vr = vp.getBoundingClientRect()
      const pr = panel.getBoundingClientRect()
      // 先量测（不可被后续交互的重新渲染污染）
      const out = {
        vpW: vp.style.getPropertyValue('--vp-w'),
        vpH: vp.style.getPropertyValue('--vp-h'),
        viewportW: +vr.width.toFixed(2),
        viewportH: +vr.height.toFixed(2),
        panelW: +pr.width.toFixed(2),
        panelH: +pr.height.toFixed(2),
        gridVisible: !!grid && getComputedStyle(grid).visibility !== 'hidden' && grid.getBoundingClientRect().width > 0,
        links: panel.querySelectorAll('[part="card-link"], [part="section-links"] a').length,
        selected: '',
        open: vp.classList.contains('open'),
      }
      // 再验证可交互：叶子项点击派发 oas-select（在量测之后，避免重渲染污染尺寸读数）
      const onSelect = (e: Event) => {
        out.selected = (e as CustomEvent<{ value: string }>).detail?.value ?? ''
      }
      nav.addEventListener('oas-select', onSelect)
      ;(panel.querySelector('[part="card-link"]') as HTMLElement | null)?.click()
      await frame()
      nav.removeEventListener('oas-select', onSelect)
      nav.remove()
      wrap.remove()
      return out
    }

    const a = await build(true) // 隐藏容器挂载 → 置为可见（复现路径）
    const b = await build(false) // 可见容器挂载（对照）
    return { a, b }
  })

  // A 必须拿到与 B 相同的真实尺寸（改前 A 的尺寸状态留空 → RED）
  expect(r.a.vpW, 'A 视口宽度状态应写入真实值（非空）').toMatch(/^\d+(\.\d+)?px$/)
  expect(r.a.vpH, 'A 视口高度状态应写入真实值（非空）').toMatch(/^\d+(\.\d+)?px$/)
  // 下界理由：viewport/面板宽高随文档站视口尺寸变化（无固定像素值）；>0 锁定「尺寸状态写入的是
  // 真实测量值而非留空/0」（本用例的回归点，A/B 一致性由下方 ±1px 断言覆盖）
  expect(parseFloat(r.a.vpW), 'A 视口宽度状态 > 0').toBeGreaterThanOrEqual(1)
  expect(parseFloat(r.a.vpH), 'A 视口高度状态 > 0').toBeGreaterThanOrEqual(1)
  expect(r.a.viewportW, 'A 视口宽 > 0').toBeGreaterThanOrEqual(1)
  expect(r.a.viewportH, 'A 视口高 > 0').toBeGreaterThanOrEqual(1)
  expect(Math.abs(r.a.viewportW - r.b.viewportW), 'A 视口宽应与 B 一致（±1px）').toBeLessThanOrEqual(1)
  expect(Math.abs(r.a.viewportH - r.b.viewportH), 'A 视口高应与 B 一致（±1px）').toBeLessThanOrEqual(1)
  expect(r.a.panelW, 'A 面板宽 > 0').toBeGreaterThanOrEqual(1)
  expect(Math.abs(r.a.panelW - r.b.panelW), 'A 面板宽应与 B 一致（±1px）').toBeLessThanOrEqual(1)
  // 内容可见可交互
  expect(r.a.open, 'A 面板应处于打开态').toBe(true)
  expect(r.a.gridVisible, 'A 面板内容应可见').toBe(true)
  // 下界理由：面板内可交互链接数由该 demo 的 items 结构决定（≥1 即「有链接可交互」契约）
  expect(r.a.links, 'A 面板应有可交互链接').toBeGreaterThanOrEqual(1)
  expect(r.a.selected, 'A 面板叶子项点击应派发 oas-select').not.toBe('')
})

// 移动端专项：窄屏顶级溢出收纳——尾部顶级项收进「···」弹层，弹层项可打开大面板/派发选择
test('navigation-menu 移动端：窄屏顶级溢出收纳进「···」弹层，弹层项可交互', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true })
  const page = await ctx.newPage()
  try {
    // 手动新建上下文不继承 beforeEach 的 addInitScript：显式注入面板根 helper
    await page.addInitScript(PANEL_ROOT_INIT)
    await page.goto('/components/navigation-menu.html', { waitUntil: 'domcontentloaded' })
    await up(page, 'oas-navigation-menu')
    const r = await page.evaluate(async () => {
      const el = document.createElement('oas-navigation-menu')
      el.setAttribute(
        'items',
        JSON.stringify([
          { label: '产品中心', value: 'p', children: [{ label: '组件', value: 'c', href: '/c' }] },
          { label: '资源中心', value: 'r', children: [{ label: '主题', value: 't', href: '/t' }] },
          { label: '定价', value: 'pricing', href: '/pricing' },
          { label: '关于', value: 'about', href: '/about' },
          { label: '联系', value: 'contact', href: '/contact' },
        ]),
      )
      el.style.cssText = 'display:block;width:150px'
      document.body.appendChild(el)
      // 等 ResizeObserver 重算收纳
      await new Promise((res) => setTimeout(res, 300))
      const root = el.shadowRoot!
      const panelRoot = (window as unknown as { __navPanelRoot: (n: Element) => ShadowRoot }).__navPanelRoot
      const more = root.querySelector<HTMLElement>('[part="top-more"]')!
      if (more.hidden) return { collapsed: false as const }
      const collapsed = [...root.querySelectorAll('[part="top-item"][data-collapsed]')]
      more.click()
      await new Promise((res) => setTimeout(res, 200))
      const panel = panelRoot(el).querySelector<HTMLElement>('[part="overflow-panel"]')!
      const items = [...panel.querySelectorAll<HTMLElement>('[part="overflow-item"]')]
      // 弹层 children 项点击应打开大面板
      const withChildren = items.find((i) => i.tagName === 'BUTTON')!
      withChildren.click()
      await new Promise((res) => setTimeout(res, 200))
      const viewport = panelRoot(el).querySelector<HTMLElement>('[part="viewport"]')!
      const out = {
        collapsed: true as const,
        collapsedCount: collapsed.length,
        mirrorCount: items.length,
        panelOpensViewport: viewport.classList.contains('open'),
        vpMaxWidthCss: (window as unknown as { __oasShadowStyleText: (root: ShadowRoot) => string })
          .__oasShadowStyleText(root)
          .includes('100vw'),
      }
      el.remove()
      return out
    })
    expect(r.collapsed, '150px 窄容器应触发顶级溢出收纳').toBe(true)
    if (r.collapsed) {
      // 下界理由：150px 窄容器下被收纳的尾部项数与弹层镜像项数随容器宽与 items 结构变化（≥1 即收纳生效）
      expect(r.collapsedCount, '应有尾部顶级项被收纳').toBeGreaterThanOrEqual(1)
      expect(r.mirrorCount, '「···」弹层应有镜像项').toBeGreaterThanOrEqual(1)
      expect(r.panelOpensViewport, '弹层 children 项点击应打开大面板').toBe(true)
      expect(r.vpMaxWidthCss, 'viewport 应有 100vw 窄屏宽度兜底').toBe(true)
    }
  } finally {
    await ctx.close()
  }
})

// —— 缺陷回归：统一 viewport 位置不跟随激活触发器 ——
// 曾现缺陷：`.viewport` 固定 `inset-inline-start: 0`（贴 nav/最左项起点），hover 靠右的
// 顶级项时面板内容已切换、位置仍停在最左项下方——面板与激活项左右脱节（用户实测报障）。
// 修复：把激活触发器相对 nav 的逻辑偏移写入 `--vp-x`（回折写 `--vp-x-end`），面板与激活项对齐。
test('navigation-menu 面板左缘跟随激活触发器（hover 第 1 项 vs 最后一项均对齐 ≤2px）', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/components/navigation-menu.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-navigation-menu')
  await page.evaluate(() => {
    const host = document.createElement('oas-navigation-menu')
    host.id = 'nav-follow'
    host.setAttribute('delay-duration', '0')
    host.setAttribute(
      'items',
      JSON.stringify([
        { label: '产品', value: 'products', children: [{ label: '组件', value: 'c', href: '#c' }] },
        { label: '资源', value: 'resources', children: [{ label: '主题', value: 't', href: '#t' }] },
        { label: '定价', value: 'pricing', href: '#pricing' },
        { label: '示例', value: 'examples', children: [{ label: '示例一', value: 'x', href: '#x' }] },
      ]),
    )
    // 宽容器：避免进入回折分支，直接量「面板左缘 vs 激活项左缘」；
    // left:40px 避开 portal 态视口安全边距夹取（面板左缘贴边距会右移 3px，非本用例关注点）
    host.style.cssText = 'position:fixed;top:0;left:40px;display:block;width:1000px;z-index:99999'
    document.body.appendChild(host)
  })
  const measure = async (idx: number) => {
    const pt = await page.evaluate((i) => {
      const host = document.querySelector('#nav-follow') as HTMLElement
      const trig = [...host.shadowRoot!.querySelectorAll<HTMLElement>('[part="top-item"]')][i]!
      trig.scrollIntoView({ block: 'center' })
      const r = trig.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    }, idx)
    await page.mouse.move(pt.x, pt.y)
    // 等面板几何落定的真实信号：open 且连续两次 viewport 矩形一致（width/height 过渡 0.2s 结束）
    let prevKey: string | null = null
    await expect
      .poll(async () => {
        const key = await page.evaluate((i) => {
          const host = document.querySelector('#nav-follow') as HTMLElement
          const panelRoot = (window as unknown as { __navPanelRoot: (n: Element) => ShadowRoot }).__navPanelRoot
          const vp = panelRoot(host).querySelector<HTMLElement>('[part="viewport"]')!
          if (!vp.classList.contains('open')) return null
          const vr = vp.getBoundingClientRect()
          return `${Math.round(vr.left * 10)},${Math.round(vr.right * 10)},${Math.round(vr.top * 10)}`
        }, idx)
        const stable = key !== null && key === prevKey
        prevKey = key
        return stable
      })
      .toBe(true)
    return page.evaluate((i) => {
      const host = document.querySelector('#nav-follow') as HTMLElement
      const root = host.shadowRoot!
      const panelRoot = (window as unknown as { __navPanelRoot: (n: Element) => ShadowRoot }).__navPanelRoot
      const trig = [...root.querySelectorAll<HTMLElement>('[part="top-item"]')][i]!
      const vp = panelRoot(host).querySelector<HTMLElement>('[part="viewport"]')!
      const tr = trig.getBoundingClientRect()
      const vr = vp.getBoundingClientRect()
      return {
        label: (trig.textContent ?? '').trim(),
        triggerLeft: tr.left,
        panelLeft: vr.left,
        flip: vp.classList.contains('flip-right'),
        open: vp.classList.contains('open'),
      }
    }, idx)
  }
  const first = await measure(0)
  await page.mouse.move(5, 400)
  // 等面板关闭的真实信号：viewport open 类移除（再切第 4 项才能量到「全新打开」的几何）
  await expect
    .poll(() =>
      page.evaluate(() => {
        const host = document.querySelector('#nav-follow') as HTMLElement
        const panelRoot = (window as unknown as { __navPanelRoot: (n: Element) => ShadowRoot }).__navPanelRoot
        return !panelRoot(host).querySelector<HTMLElement>('[part="viewport"]')!.classList.contains('open')
      }),
    )
    .toBe(true)
  const last = await measure(3)
  expect(first.open, '第 1 项面板应打开').toBe(true)
  expect(last.open, '最后一项面板应打开').toBe(true)
  expect(first.flip, '宽容器下第 1 项不应回折').toBe(false)
  expect(last.flip, '宽容器下最后一项不应回折').toBe(false)
  expect(Math.abs(first.panelLeft - first.triggerLeft), `面板左缘应对齐「${first.label}」左缘`).toBeLessThanOrEqual(2)
  expect(Math.abs(last.panelLeft - last.triggerLeft), `面板左缘应对齐「${last.label}」左缘`).toBeLessThanOrEqual(2)
  // 面板位置确实随激活项移动（不是两边都停在容器起点）
  expect(Math.abs(last.panelLeft - first.panelLeft), '面板左缘应随激活项右移').toBeGreaterThan(50)
})

// —— 缺陷回归：回折边界取「导航栏右缘」导致子面板全部右对齐 ——
// 曾现缺陷：碰撞判定把导航栏盒宽当硬边界（boundRight = min(视口, 导航栏右缘)）。文档站 demo 的
// 导航栏是 shrink-to-fit（inline-block，宽仅 210px），面板 min-width 200 几乎必然越过栏右缘——
// 于是每个顶级项的面板都被判回折、右对齐贴触发器右缘（用户实测报障：「全都右对齐」）。
// 修复：回折边界只取视口（含 8px 安全边距）——导航栏盒宽不是裁切容器，面板本就允许越出栏外。
test('navigation-menu 子面板左缘跟随触发器（窄导航栏不误判回折，仅越出视口才回折）', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/components/navigation-menu.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#nav-arrow')
  // 右移 80px 避开 portal 态视口安全边距夹取（回折收窄视口后仍让面板左缘有余量贴触发器右缘）
  await page.evaluate(() => {
    ;(document.querySelector('#nav-arrow') as HTMLElement).style.marginInlineStart = '80px'
  })

  const measure = async (idx: number) => {
    const pt = await page.evaluate((i) => {
      const host = document.querySelector('#nav-arrow') as HTMLElement
      const trig = [...host.shadowRoot!.querySelectorAll<HTMLElement>('[part="top-item"]')][i]!
      trig.scrollIntoView({ block: 'center' })
      const r = trig.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    }, idx)
    await page.mouse.move(pt.x, pt.y)
    // 等面板几何落定的真实信号：open 且连续两次 viewport 矩形一致（width/height 过渡 0.2s 结束；
    // 矩形稳定与翻转/对齐方向无关，窄视口回折分支同样适用）
    let prevKey: string | null = null
    await expect
      .poll(async () => {
        const key = await page.evaluate((i) => {
          const host = document.querySelector('#nav-arrow') as HTMLElement
          const panelRoot = (window as unknown as { __navPanelRoot: (n: Element) => ShadowRoot }).__navPanelRoot
          const vp = panelRoot(host).querySelector<HTMLElement>('[part="viewport"]')!
          if (!vp.classList.contains('open')) return null
          const vr = vp.getBoundingClientRect()
          return `${Math.round(vr.left * 10)},${Math.round(vr.right * 10)},${Math.round(vr.top * 10)}`
        }, idx)
        const stable = key !== null && key === prevKey
        prevKey = key
        return stable
      })
      .toBe(true)
    return page.evaluate((i) => {
      const host = document.querySelector('#nav-arrow') as HTMLElement
      const root = host.shadowRoot!
      const panelRoot = (window as unknown as { __navPanelRoot: (n: Element) => ShadowRoot }).__navPanelRoot
      const trig = [...root.querySelectorAll<HTMLElement>('[part="top-item"]')][i]!
      const vp = panelRoot(host).querySelector<HTMLElement>('[part="viewport"]')!
      const navEl = root.querySelector<HTMLElement>('.nav')!
      const tr = trig.getBoundingClientRect()
      const vr = vp.getBoundingClientRect()
      const nr = navEl.getBoundingClientRect()
      return {
        label: (trig.textContent ?? '').trim(),
        triggerLeft: tr.left,
        triggerRight: tr.right,
        panelLeft: vr.left,
        panelRight: vr.right,
        panelWidth: vr.width,
        navRight: nr.right,
        vw: window.innerWidth,
        flip: vp.classList.contains('flip-right'),
        open: vp.classList.contains('open'),
      }
    }, idx)
  }

  const first = await measure(0)
  expect(first.open, '第 1 项面板应打开').toBe(true)
  expect(first.flip, '宽视口下第 1 项不应回折（导航栏盒宽不是回折边界）').toBe(false)
  expect(Math.abs(first.panelLeft - first.triggerLeft), `面板左缘应对齐「${first.label}」左缘`).toBeLessThanOrEqual(2)
  // 前提确认：该面板确实触发旧的「导航栏右缘 − 8px」判定（否则这条回归没覆盖到误判路径）
  expect(first.panelRight, '前提：面板越过窄导航栏右缘（含 8px 安全边距）').toBeGreaterThan(first.navRight - 8)

  await page.mouse.move(5, 5)
  // 等面板关闭：viewport open 类移除（下一步在干净状态读第 2 项）
  await expect
    .poll(() =>
      page.evaluate(() => {
        const host = document.querySelector('#nav-arrow') as HTMLElement
        const panelRoot = (window as unknown as { __navPanelRoot: (n: Element) => ShadowRoot }).__navPanelRoot
        return !panelRoot(host).querySelector<HTMLElement>('[part="viewport"]')!.classList.contains('open')
      }),
    )
    .toBe(true)
  const second = await measure(1)
  expect(second.open, '第 2 项面板应打开').toBe(true)
  expect(second.flip, '宽视口下第 2 项不应回折').toBe(false)
  expect(Math.abs(second.panelLeft - second.triggerLeft), `面板左缘应对齐「${second.label}」左缘`).toBeLessThanOrEqual(
    2,
  )
  // 前提确认：靠右的项面板已真实越出导航栏右缘，仍应保持左缘跟随
  expect(second.panelRight, '前提：面板真实越出窄导航栏右缘').toBeGreaterThan(second.navRight)

  // 反例：把视口压窄到「跟随后的面板」会越出视口右缘 → 必须回折（右缘贴触发器右缘）
  await page.mouse.move(5, 5)
  await expect
    .poll(() =>
      page.evaluate(() => {
        const host = document.querySelector('#nav-arrow') as HTMLElement
        const panelRoot = (window as unknown as { __navPanelRoot: (n: Element) => ShadowRoot }).__navPanelRoot
        return !panelRoot(host).querySelector<HTMLElement>('[part="viewport"]')!.classList.contains('open')
      }),
    )
    .toBe(true)
  await page.setViewportSize({ width: 300, height: 800 })
  const narrow = await measure(1)
  expect(narrow.open, '窄视口下第 2 项面板应打开').toBe(true)
  expect(narrow.triggerLeft + narrow.panelWidth, '前提：窄视口下跟随后面板会越出视口右缘').toBeGreaterThan(
    narrow.vw - 8,
  )
  expect(narrow.flip, '面板会越出视口右缘时必须回折').toBe(true)
  expect(Math.abs(narrow.panelRight - narrow.triggerRight), '回折后面板右缘应贴触发器右缘').toBeLessThanOrEqual(2)
  expect(narrow.panelRight, '回折后面板不应越出视口右缘').toBeLessThanOrEqual(narrow.vw - 6)
})

// 回归 缺陷：en 页导航面板卡片列文字相碰（长单词横向溢出列外、压到相邻列文字上）2026-09-23
// 现象：#nav-flip 卡片列被 minmax(0,1fr) 压到 90px，而卡片最长单词「Components」墨迹 97px 放不下 →
// 文字横向溢出列外 19px，越过 4px 列间距 + 12px 内边距，与相邻列文字重叠 3px（视觉贴死成 ComponentsDesign）；
// 同一页未触碰的 #nav-basic 亦然（列 90px / 内容 109px，section 内 Community 同样溢出）。
// zh 页因 CJK 可任意断行（min-content = 单字）不触发。
// 修法：卡片列最小宽度下限 = 内容 min-content（minmax(min-content,1fr)）+ 面板 min-width:min-content
// （--vp-w 由 panel.scrollWidth 测得，内容横向溢出内容盒时不含尾侧内边距，需面板自身兜底容下内容）。
// 三条不变量（修复前 ①② 必红）：
//   ① 每个卡片/分组内的文字墨迹不越出所在列（列内文字不横向溢出）
//   ② 同一行相邻两列的文字墨迹之间至少留出列间距（第二列左缘 ≥ 第一列右缘 + 列间距）
//   ③ 末列不越出面板内容盒（末列内边距与首列对称；锁定「面板 min-width:min-content」修法）
// 对照组：zh 页同结构面板宽度仍为 200px、两列仍等宽（min-content 下限在 CJK 下不生效 → 观感零变化）。
test('navigation-menu en 面板卡片列：文字不越出列外、相邻列不重叠（zh 对照组零变化）', async ({ page }) => {
  // 真实指针 hover 第 1 个触发器打开面板（#nav-flip delay-duration=0，#nav-basic 默认 200ms）
  const openFirst = async (sel: string): Promise<void> => {
    const pt = await page.evaluate(async (s) => {
      const host = document.querySelector(s) as HTMLElement
      host.scrollIntoView({ block: 'center' })
      await new Promise((res) => setTimeout(res, 250))
      const trig = host.shadowRoot!.querySelector<HTMLElement>('[part="top-item"]')!
      const r = trig.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    }, sel)
    await page.mouse.move(pt.x, pt.y)
    // 等面板完全落定的真实信号：open + opacity 过渡到 1 + 连续两次宽度一致
    // （width 过渡 0.2s 期间 grid 列宽随视口宽度逐帧重排，几何量测必须等宽度稳定）
    let prevW = -1
    await expect
      .poll(async () => {
        const w = await page.evaluate((s) => {
          const host = document.querySelector(s) as HTMLElement
          const panelRoot = (window as unknown as { __navPanelRoot: (n: Element) => ShadowRoot }).__navPanelRoot
          const vp = panelRoot(host).querySelector<HTMLElement>('[part="viewport"]')!
          if (!vp.classList.contains('open')) return -1
          if (getComputedStyle(vp).opacity !== '1') return -1
          return Math.round(vp.getBoundingClientRect().width * 10)
        }, sel)
        const stable = w > 0 && w === prevW
        prevW = w
        return stable
      })
      .toBe(true)
  }

  const geom = async (sel: string) =>
    page.evaluate((s) => {
      const host = document.querySelector(s) as HTMLElement
      const panelRoot = (window as unknown as { __navPanelRoot: (n: Element) => ShadowRoot }).__navPanelRoot
      const panel = panelRoot(host).querySelector<HTMLElement>('[part="panel"]')!
      const grid = panel.querySelector<HTMLElement>('[part="grid"]')!
      const round = (n: number) => Math.round(n * 100) / 100
      const box = (el: Element) => {
        const b = el.getBoundingClientRect()
        return { top: round(b.top), left: round(b.left), right: round(b.right), width: round(b.width) }
      }
      // 文字墨迹范围（Range 覆盖换行后的全部行盒）：比盒宽更能反映真实字形位置
      const ink = (el: Element) => {
        const range = document.createRange()
        range.selectNodeContents(el)
        const b = range.getBoundingClientRect()
        return { left: round(b.left), right: round(b.right) }
      }
      const pr = panel.getBoundingClientRect()
      const cs = getComputedStyle(panel)
      return {
        open: panelRoot(host).querySelector<HTMLElement>('[part="viewport"]')!.classList.contains('open'),
        panel: { left: round(pr.left), right: round(pr.right), width: round(pr.width) },
        contentRight: round(pr.right - (parseFloat(cs.paddingRight) || 0)),
        gap: parseFloat(getComputedStyle(grid).columnGap) || 0,
        cols: getComputedStyle(grid).gridTemplateColumns,
        cells: [...grid.children].map((li) => ({
          box: box(li),
          texts: [...li.querySelectorAll<HTMLElement>('.card-title, .card-desc, .section-title, .section-links a')].map(
            (t) => ({ text: (t.textContent ?? '').trim().slice(0, 20), ink: ink(t) }),
          ),
        })),
      }
    }, sel)

  type Geom = Awaited<ReturnType<typeof geom>>
  const rowsOf = (g: Geom) => {
    const rows = new Map<number, Geom['cells']>()
    for (const cell of g.cells) {
      const key = Math.round(cell.box.top)
      rows.set(key, [...(rows.get(key) ?? []), cell])
    }
    return [...rows.values()].map((row) => [...row].sort((a, b) => a.box.left - b.box.left))
  }

  const assertInvariants = (g: Geom, label: string): void => {
    expect(g.open, `${label}：第 1 个触发器面板应打开`).toBe(true)
    for (const cell of g.cells) {
      for (const t of cell.texts) {
        expect(t.ink.left, `${label}：「${t.text}」不应越出所在列左缘`).toBeGreaterThanOrEqual(cell.box.left - 1)
        expect(t.ink.right, `${label}：「${t.text}」不应横向溢出所在列（压到相邻列文字上）`).toBeLessThanOrEqual(
          cell.box.right + 1,
        )
      }
    }
    const rows = rowsOf(g)
    let pairs = 0
    for (const row of rows) {
      for (let i = 0; i + 1 < row.length; i++) {
        const a = row[i]!
        const b = row[i + 1]!
        const aRight = a.texts.length ? Math.max(...a.texts.map((t) => t.ink.right)) : a.box.right
        const bLeft = b.texts.length ? Math.min(...b.texts.map((t) => t.ink.left)) : b.box.left
        expect(bLeft, `${label}：相邻两列文字墨迹应至少留出 ${g.gap}px 列间距`).toBeGreaterThanOrEqual(aRight + g.gap)
        pairs++
      }
    }
    expect(pairs, `${label}：面板应有至少一行两列（否则断言空转，列对齐无从转换）`).toBeGreaterThanOrEqual(1)
    for (const row of rows) {
      const last = row[row.length - 1]!
      expect(last.box.right, `${label}：末列不应越出面板内容盒（内边距与首列对称）`).toBeLessThanOrEqual(
        g.contentRight + 1,
      )
    }
  }

  await page.goto('/en/components/navigation-menu.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#nav-flip')
  await openFirst('#nav-flip')
  const enFlip = await geom('#nav-flip')
  assertInvariants(enFlip, 'en #nav-flip')
  expect(enFlip.panel.width, 'en 面板应随内容最小宽度撑开（不再把列压到内容最小宽度以下）').toBeGreaterThan(200)

  await page.mouse.move(5, 5)
  // 等前一个面板（#nav-flip）关闭后再打开下一个 demo
  await expect
    .poll(() =>
      page.evaluate(() => {
        const host = document.querySelector('#nav-flip') as HTMLElement
        const panelRoot = (window as unknown as { __navPanelRoot: (n: Element) => ShadowRoot }).__navPanelRoot
        return !panelRoot(host).querySelector<HTMLElement>('[part="viewport"]')!.classList.contains('open')
      }),
    )
    .toBe(true)
  await up(page, '#nav-basic')
  await openFirst('#nav-basic')
  assertInvariants(await geom('#nav-basic'), 'en #nav-basic')

  // 对照组：zh 页（同一套样式，CJK min-content 远小于列宽 → 观感必须零变化）
  await page.mouse.move(5, 5)
  await page.goto('/components/navigation-menu.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#nav-flip')
  await openFirst('#nav-flip')
  const zhFlip = await geom('#nav-flip')
  assertInvariants(zhFlip, 'zh #nav-flip（对照组）')
  // 默认 portal 态面板在视口级宿主按内容 max-content 撑开（旧 200px 是原位受窄导航栏约束的测量值）——
  // 对照组核心回归：CJK 下不低于 min-width 200px、两列仍等宽（下方断言）、文字不溢出（assertInvariants）
  expect(zhFlip.panel.width, 'zh 面板宽度不低于 min-width 200px').toBeGreaterThanOrEqual(199)
  const zhCols = zhFlip.cols.split(' ').map((v) => Number.parseFloat(v))
  expect(
    Math.abs((zhCols[0] ?? 0) - (zhCols[1] ?? 0)),
    'zh 两列应仍等宽（1fr 均分，min-content 下限在 CJK 下不生效）',
  ).toBeLessThanOrEqual(1)
})

// 回归 缺陷：en 页二级覆盖面板（.sub-links）与卡片列同根——列被 minmax(0,1fr) 压到内容最小宽度以下 2026-09-23
// 量测（en 页 #nav-sub → 悬停第 1 个触发器 → 点二级触发器「Learn」）：子面板 229px、.sub-links 两列各 104.5px，
// 最长二级标签「Community」墨迹 86.11px + 左右内边距 24px = 110.11px > 104.5px → 文字横向溢出所在列内容盒 5.61px
// （吃进右内边距；靠 12px 内边距 + 4px 列间距缓冲才没与相邻列相碰，墨迹间隔 22.39px）。
// 换成更长的真实英文标签（如「Internationalization」）即真相碰：墨迹越过相邻列左缘 45.77px、与相邻列墨迹重叠 33.77px。
// zh 页因 CJK 可任意断行（min-content = 单字）不触发。
// 修法（与卡片列同原则、方向中性）：.sub-links 列下限 = 内容 min-content（minmax(min-content,1fr)）+
// .sub-panel min-width:min-content（--vp-w 由 sub.scrollWidth 测得，横向溢出内容盒时该值不含尾侧内边距，
// 需子面板自身兜底容下内容；否则末列越出 .sub-links 盒 8.47px、右内边距与左不对称）。
// 四条不变量（修复前 ① 必红）：
//   ① 每个二级链接的文字墨迹不越出所在列的内容盒（列宽不窄于内容最小宽度；左右两侧都查 → 方向中性）
//   ② 同一行相邻两列的文字墨迹之间至少留出列间距（不压到相邻列文字上）
//   ③ 末列不越出 .sub-links 盒（轨道不溢出；锁定「子面板 min-width:min-content」修法）
//   ④ 子面板不出现横向滚动条
// 对照组：zh 页同结构子面板仍 200px、.sub-links 仍 184px、两列仍等宽 90/90（min-content 下限在 CJK 下不生效 → 零变化）。

// 二级覆盖面板（.sub-links）共享量测助手：两个回归用例（真实 demo / 长标签）共用。
// 真实指针：悬停第 1 个触发器打开主面板 → 真实点击二级触发器打开覆盖式二级面板。
const openSubPanel = async (page: Page, sel: string): Promise<void> => {
  const pt = await page.evaluate(async (s) => {
    const host = document.querySelector(s) as HTMLElement
    host.scrollIntoView({ block: 'center' })
    await new Promise((res) => setTimeout(res, 250))
    const trig = host.shadowRoot!.querySelector<HTMLElement>('[part="top-item"]')!
    const r = trig.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  }, sel)
  await page.mouse.move(pt.x, pt.y)
  // 等主面板完全落定的真实信号：open + opacity=1 + 连续两次宽度一致（同 en 面板用例的 openFirst）
  let prevW = -1
  await expect
    .poll(async () => {
      const w = await page.evaluate((s) => {
        const host = document.querySelector(s) as HTMLElement
        const panelRoot = (window as unknown as { __navPanelRoot: (n: Element) => ShadowRoot }).__navPanelRoot
        const vp = panelRoot(host).querySelector<HTMLElement>('[part="viewport"]')!
        if (!vp.classList.contains('open')) return -1
        if (getComputedStyle(vp).opacity !== '1') return -1
        return Math.round(vp.getBoundingClientRect().width * 10)
      }, sel)
      const stable = w > 0 && w === prevW
      prevW = w
      return stable
    })
    .toBe(true)
  const sub = await page.evaluate((s) => {
    const host = document.querySelector(s) as HTMLElement
    const panelRoot = (window as unknown as { __navPanelRoot: (n: Element) => ShadowRoot }).__navPanelRoot
    const t = panelRoot(host).querySelector<HTMLElement>('[part="sub-trigger"]')!
    const r = t.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  }, sel)
  await page.mouse.click(sub.x, sub.y)
  // 等二级覆盖面板打开的真实信号：hidden 移除（入场动画仅 opacity/translateX，不影响布局量测）
  await expect
    .poll(() =>
      page.evaluate((s) => {
        const host = document.querySelector(s) as HTMLElement
        const panelRoot = (window as unknown as { __navPanelRoot: (n: Element) => ShadowRoot }).__navPanelRoot
        const sp = panelRoot(host).querySelector<HTMLElement>('[part="sub-panel"]')!
        return !sp.hidden
      }, sel),
    )
    .toBe(true)
}

const subGeom = async (page: Page, sel: string) =>
  page.evaluate((s) => {
    const host = document.querySelector(s) as HTMLElement
    const panelRoot = (window as unknown as { __navPanelRoot: (n: Element) => ShadowRoot }).__navPanelRoot
    const sp = panelRoot(host).querySelector<HTMLElement>('[part="sub-panel"]')!
    const ul = sp.querySelector<HTMLElement>('ul.sub-links')!
    const round = (n: number) => Math.round(n * 100) / 100
    // 文字墨迹范围（Range 覆盖换行后的全部行盒）：比盒宽更能反映真实字形位置
    const ink = (el: Element) => {
      const range = document.createRange()
      range.selectNodeContents(el)
      const b = range.getBoundingClientRect()
      return { left: round(b.left), right: round(b.right) }
    }
    const ur = ul.getBoundingClientRect()
    const ucs = getComputedStyle(ul)
    return {
      open: !sp.hidden,
      subPanel: {
        width: round(sp.getBoundingClientRect().width),
        scrollWidth: sp.scrollWidth,
        clientWidth: sp.clientWidth,
      },
      ul: {
        left: round(ur.left),
        right: round(ur.right),
        width: round(ur.width),
        cols: ucs.gridTemplateColumns,
        gap: parseFloat(ucs.columnGap) || 0,
      },
      items: [...ul.children].map((li) => {
        const a = li.querySelector<HTMLElement>('a')!
        const b = a.getBoundingClientRect()
        const cs = getComputedStyle(a)
        const padL = parseFloat(cs.paddingLeft) || 0
        const padR = parseFloat(cs.paddingRight) || 0
        return {
          text: (a.textContent ?? '').trim(),
          row: Math.round(b.top),
          box: { left: round(b.left), right: round(b.right), width: round(b.width) },
          content: { left: round(b.left + padL), right: round(b.right - padR) },
          ink: ink(a),
        }
      }),
    }
  }, sel)

type SubGeom = Awaited<ReturnType<typeof subGeom>>

const subRowsOf = (g: SubGeom) => {
  const rows = new Map<number, SubGeom['items']>()
  for (const it of g.items) rows.set(it.row, [...(rows.get(it.row) ?? []), it])
  return [...rows.values()].map((row) => [...row].sort((a, b) => a.box.left - b.box.left))
}

const assertSubInvariants = (g: SubGeom, label: string): void => {
  expect(g.open, `${label}：二级覆盖面板应已打开`).toBe(true)
  expect(g.items.length, `${label}：二级面板应有链接项（否则断言空转）`).toBeGreaterThanOrEqual(2)
  for (const it of g.items) {
    expect(
      it.ink.left,
      `${label}：「${it.text}」不应越出所在列内容盒左缘（列宽不窄于内容最小宽度）`,
    ).toBeGreaterThanOrEqual(it.content.left - 1)
    expect(
      it.ink.right,
      `${label}：「${it.text}」不应横向溢出所在列内容盒（列宽不窄于内容最小宽度）`,
    ).toBeLessThanOrEqual(it.content.right + 1)
    expect(it.ink.left, `${label}：「${it.text}」不应越出所在列盒左缘`).toBeGreaterThanOrEqual(it.box.left - 1)
    expect(it.ink.right, `${label}：「${it.text}」不应越出所在列盒右缘（压到相邻列文字上）`).toBeLessThanOrEqual(
      it.box.right + 1,
    )
  }
  const rows = subRowsOf(g)
  let pairs = 0
  for (const row of rows) {
    for (let i = 0; i + 1 < row.length; i++) {
      const a = row[i]!
      const b = row[i + 1]!
      expect(
        b.ink.left,
        `${label}：相邻两列（「${a.text}」/「${b.text}」）文字墨迹应至少留出 ${g.ul.gap}px 列间距`,
      ).toBeGreaterThanOrEqual(a.ink.right + g.ul.gap)
      pairs++
    }
  }
  expect(pairs, `${label}：应有至少一行两列（否则断言空转，列对齐无从转换）`).toBeGreaterThanOrEqual(1)
  for (const row of rows) {
    const last = row[row.length - 1]!
    expect(last.box.right, `${label}：末列不应越出 .sub-links 盒（右内边距与左对称）`).toBeLessThanOrEqual(
      g.ul.right + 1,
    )
  }
  expect(g.subPanel.scrollWidth, `${label}：子面板不应出现横向滚动条`).toBeLessThanOrEqual(g.subPanel.clientWidth + 1)
}

test('navigation-menu en 二级覆盖面板列：文字不越出列内容盒、相邻列不重叠（zh 对照组零变化）', async ({ page }) => {
  await page.goto('/en/components/navigation-menu.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#nav-sub')
  await openSubPanel(page, '#nav-sub')
  assertSubInvariants(await subGeom(page, '#nav-sub'), 'en #nav-sub')

  // 对照组：zh 页（同一套样式，CJK min-content 远小于列宽 → 观感必须零变化）
  await page.mouse.move(5, 5)
  await page.goto('/components/navigation-menu.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#nav-sub')
  await openSubPanel(page, '#nav-sub')
  const zh = await subGeom(page, '#nav-sub')
  assertSubInvariants(zh, 'zh #nav-sub（对照组）')
  // 默认 portal 态子面板随 portal 宿主沿内容 max-content 撑开（旧 200/184 是原位受窄导航栏约束的测量值）——
  // 对照组核心回归：CJK 下两列仍等宽（下方断言）、.sub-links 宽度 = 子面板宽减左右 padding、文字不溢出
  expect(zh.subPanel.width, 'zh 子面板宽度不低于 min-width 200px').toBeGreaterThanOrEqual(199)
  expect(
    Math.abs(zh.ul.width - (zh.subPanel.width - 16)),
    'zh .sub-links 宽度 = 子面板宽 - 左右 padding(8×2)',
  ).toBeLessThanOrEqual(1)
  const zhCols = zh.ul.cols.split(' ').map((v) => Number.parseFloat(v))
  expect(
    Math.abs((zhCols[0] ?? 0) - (zhCols[1] ?? 0)),
    'zh 两列应仍等宽（1fr 均分，min-content 下限在 CJK 下不生效）',
  ).toBeLessThanOrEqual(1)
})

// 回归 缺陷（真实相碰场景）：同一根因下把二级标签换成更长的真实英文单词（列宽不变、内容更宽）——
// 修复前「Internationalization」墨迹越过相邻列左缘 45.77px、与相邻列墨迹重叠 33.77px（压字）。
test('navigation-menu 二级覆盖面板长标签：文字不越出列、不与相邻列相碰', async ({ page }) => {
  await page.goto('/en/components/navigation-menu.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#nav-sub')
  await page.evaluate(() => {
    const host = document.querySelector('#nav-sub') as HTMLElement
    const items = JSON.parse(host.getAttribute('items') ?? '[]') as Array<{
      children: Array<{ sub?: Array<{ label?: string }> }>
    }>
    const sub = items[0]?.children[1]?.sub
    if (sub?.[2]) sub[2].label = 'Internationalization'
    host.setAttribute('items', JSON.stringify(items))
  })
  await openSubPanel(page, '#nav-sub')
  // 长标签渲染的真实信号：二级面板打开后文本已出现在 shadow 内（sub 项在面板打开路径渲染）
  await expect
    .poll(() =>
      page.evaluate(() => {
        const host = document.querySelector('#nav-sub') as HTMLElement
        const panelRoot = (window as unknown as { __navPanelRoot: (n: Element) => ShadowRoot }).__navPanelRoot
        return panelRoot(host).textContent!.includes('Internationalization')
      }),
    )
    .toBe(true)
  const long = await subGeom(page, '#nav-sub')
  expect(
    long.items.some((i) => i.text === 'Internationalization'),
    '长标签应已渲染（否则断言空转）',
  ).toBe(true)
  assertSubInvariants(long, 'en #nav-sub（长标签）')
})
