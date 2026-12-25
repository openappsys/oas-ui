// 复核回归：dropdown——历史缺陷固化断言。

import { test, expect } from '@playwright/test'
import { gotoFixture, up, visibleSubmenuRects } from './helpers'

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
test.beforeEach(async ({ page }) => {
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

test('dropdown 多级子菜单贴近视口右缘：翻转后全部落在视口内', async ({ page }) => {
  await page.goto('/components/dropdown.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-dropdown')
  // 注入一个带两级子菜单的 dropdown 并平移到视口右缘
  await page.evaluate(() => {
    const dd = document.createElement('oas-dropdown')
    dd.setAttribute(
      'items',
      JSON.stringify([
        {
          label: '文件',
          value: 'file',
          children: [
            {
              label: '新建',
              value: 'new',
              children: [
                { label: '文件', value: 'new-file' },
                { label: '窗口', value: 'new-window' },
              ],
            },
            { label: '打开', value: 'open' },
          ],
        },
        { label: '编辑', value: 'edit' },
      ]),
    )
    dd.innerHTML = '<button>操作</button>'
    dd.style.cssText = 'position: fixed; right: 0; top: 240px; z-index: 9999'
    dd.dataset.e2eRightEdge = '1'
    document.body.appendChild(dd)
  })
  const dd = page.locator('oas-dropdown[data-e2e-right-edge]')
  // 注：dropdown shadow 内也有原生 button（拆分箭头按钮），必须限定 light DOM 直接子元素
  await dd.locator(':scope > button').click()
  await page.locator('oas-dropdown[data-e2e-right-edge] [part="item"][data-value="file"]').hover()
  await page.locator('oas-dropdown[data-e2e-right-edge] [part="item"][data-value="new"]').hover()
  // 级联展开完成的真实信号：可见子菜单 ≥2（即断言条件本身）
  await expect.poll(async () => (await visibleSubmenuRects(page)).length).toBeGreaterThanOrEqual(2)
  const rects = await visibleSubmenuRects(page)
  expect(rects.length).toBeGreaterThanOrEqual(2)
  expect(
    rects.some((r) => r.flipLeft),
    '贴右缘的子菜单应向左翻转（flip-left），而非被裁掉',
  ).toBe(true)
  for (const r of rects) {
    expect(r.left, `子菜单 left=${r.left} 越出视口左缘`).toBeGreaterThanOrEqual(-1)
    expect(r.right, `子菜单 right=${r.right} 越出视口右缘`).toBeLessThanOrEqual(r.vw + 1)
    expect(r.bottom, `子菜单 bottom=${r.bottom} 越出视口下缘`).toBeLessThanOrEqual(r.vh + 1)
  }
  await page.screenshot({ path: test.info().outputPath('fix8-dropdown-flip.png') })
})

// —— 回折边界普查（三缺陷之三）：dropdown RTL 未镜像 -start/-end 交叉轴对齐 ——
// 曾现缺陷：direction 已传给定位引擎，但随后用**物理**边覆写交叉轴对齐，且 data-placement 用
// **入参**而非引擎返回值 → placement="bottom-start" 在 RTL 仍左缘对齐、data-placement 也仍报
// bottom-start（同流程的 date-picker/select 等 Δright=0 且报 bottom-end）。start/end 是逻辑语义。
test('dropdown RTL：placement=bottom-start 镜像为右缘对齐（data-placement=bottom-end，引擎口径）', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/components/dropdown.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-dropdown')

  const measure = (rtl: boolean) =>
    page.evaluate(async (isRtl) => {
      document.documentElement.setAttribute('dir', isRtl ? 'rtl' : 'ltr')
      const dd = document.createElement('oas-dropdown')
      dd.id = 'zz-dd-rtl'
      dd.setAttribute('placement', 'bottom-start')
      dd.setAttribute(
        'items',
        JSON.stringify([
          { label: '编辑', value: 'edit' },
          { label: '删除', value: 'delete' },
        ]),
      )
      dd.innerHTML = '<oas-button>操作</oas-button>'
      dd.style.cssText = 'position: fixed; top: 300px; left: 1000px; z-index: 9999'
      document.body.appendChild(dd)
      dd.setAttribute('open', '')
      await new Promise((r) => setTimeout(r, 300))
      const anchor = dd.shadowRoot!.querySelector<HTMLElement>('.menu-anchor')!
      const trig = dd.querySelector('oas-button')!
      const tr = trig.getBoundingClientRect()
      const pr = anchor.getBoundingClientRect()
      const out = {
        placement: anchor.getAttribute('data-placement'),
        dLeft: Math.round(pr.left - tr.left),
        dRight: Math.round(pr.right - tr.right),
        panelLeft: Math.round(pr.left),
        panelRight: Math.round(pr.right),
        vw: window.innerWidth,
      }
      dd.remove()
      return out
    }, rtl)

  const ltr = await measure(false)
  expect(ltr.placement, 'LTR bottom-start 仍是 bottom-start').toBe('bottom-start')
  expect(Math.abs(ltr.dLeft), `LTR 面板左缘应对齐触发器左缘（偏差 ${ltr.dLeft}px）`).toBeLessThanOrEqual(2)

  const rtl = await measure(true)
  expect(rtl.placement, 'RTL bottom-start 应镜像为 bottom-end（引擎返回值）').toBe('bottom-end')
  expect(Math.abs(rtl.dRight), `RTL 面板右缘应对齐触发器右缘（偏差 ${rtl.dRight}px）`).toBeLessThanOrEqual(2)
  expect(rtl.panelRight, '面板右缘应落在视口内').toBeLessThanOrEqual(rtl.vw)
  await page.screenshot({ path: 'test-results/visual-review/dropdown-rtl-bottom-start.png' })
})

// ===== RTL + dark 实测（菜单族定位修复复测）=====
// RTL 下 placement=bottom-start 是逻辑语义 → 物理右缘对齐（引擎返回 bottom-end）；dark 下同样过一遍
// （对比度取内部 oas-menu 宿主——.menu-anchor 自身底色透明，量它得到的比值无意义）。
for (const theme of ['light', 'dark'] as const) {
  test(`dropdown RTL（${theme}）：bottom-start 镜像 bottom-end、右缘贴触发器 ≤2px、不越视口`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/components/dropdown.html', { waitUntil: 'domcontentloaded' })
    await up(page, 'oas-dropdown')
    await page.evaluate((dark) => {
      document.documentElement.setAttribute('dir', 'rtl')
      document.documentElement.classList.toggle('dark', dark)
    }, theme === 'dark')
    const r = await page.evaluate(async () => {
      const dd = document.createElement('oas-dropdown')
      dd.id = 'zz-dd-rtl-theme'
      dd.setAttribute('placement', 'bottom-start')
      dd.setAttribute(
        'items',
        JSON.stringify([
          { label: '编辑', value: 'edit' },
          { label: '删除', value: 'delete' },
        ]),
      )
      // 触发器用带标识的普通 button：demo 页同位置另有自带触发器，无标识时截图无法分辨归属
      dd.innerHTML =
        '<button style="outline:2px solid #e5484d;background:var(--oas-color-bg);color:var(--oas-color-text-primary);border:1px solid var(--oas-color-border);border-radius:6px;padding:6px 10px">RTL 探针</button>'
      dd.style.cssText = 'position: fixed; top: 320px; left: 1000px; z-index: 9999'
      document.body.appendChild(dd)
      dd.setAttribute('open', '')
      await new Promise((r) => setTimeout(r, 350))
      const anchor = dd.shadowRoot!.querySelector<HTMLElement>('.menu-anchor')!
      const trig = dd.querySelector('button')!
      const tr = trig.getBoundingClientRect()
      const pr = anchor.getBoundingClientRect()
      // 面板真实底色/文字色取内部 oas-menu 宿主（.menu-anchor 自身背景透明）
      const menuEl = anchor.querySelector<HTMLElement>('oas-menu')!
      const cs = getComputedStyle(menuEl)
      const parse = (c: string) => c.match(/\d+/g)!.slice(0, 3).map(Number)
      const lum = (rgb: number[]) => {
        const f = (v: number) => {
          v /= 255
          return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
        }
        return 0.2126 * f(rgb[0]!) + 0.7152 * f(rgb[1]!) + 0.0722 * f(rgb[2]!)
      }
      const a = lum(parse(cs.color))
      const b = lum(parse(cs.backgroundColor))
      const out = {
        placement: anchor.getAttribute('data-placement'),
        dRight: Math.round(pr.right - tr.right),
        panelLeft: Math.round(pr.left),
        panelRight: Math.round(pr.right),
        vw: window.innerWidth,
        color: cs.color,
        bg: cs.backgroundColor,
        ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
      }
      return out
    })
    expect(r.placement, 'RTL bottom-start 应镜像为 bottom-end（引擎返回值）').toBe('bottom-end')
    expect(Math.abs(r.dRight), `RTL 面板右缘应对齐触发器右缘（偏差 ${r.dRight}px）`).toBeLessThanOrEqual(2)
    expect(r.panelLeft, '面板左缘应在视口内').toBeGreaterThanOrEqual(0)
    expect(r.panelRight, `面板右缘 ${r.panelRight} 越出视口 ${r.vw}`).toBeLessThanOrEqual(r.vw)
    expect(r.ratio, `${theme} 面板文字 ${r.color} 对底色 ${r.bg} 对比度`).toBeGreaterThanOrEqual(4.5)
    await page.screenshot({ path: `test-results/visual-review/dropdown-rtl-bottom-start-${theme}.png` })
  })
}

// —— 缺陷 9：rate 半选视觉 ——
// 曾现 bug：半星整颗按 50% 透明度淡化，看起来是整颗黄描边星。
// 修复：半星 = 左半激活色（warning）+ 右半未激活色（border），由 .half-fill 覆盖层 +
// clip-path 垂直分割（inset(0 50% 0 0)）实现。断言：覆盖层存在、clip 只留左半、
// 覆盖层为 warning 色、基础星为未激活 border 色。

test('dropdown split：Vue demo 属性存活、箭头按钮 aria 同步、主按钮 oas-action 有可见反馈', async ({ page }) => {
  await page.goto('/components/dropdown.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-dropdown[split]')
  await page.waitForFunction(() => typeof (window as any).ddSplitAction === 'function', null, {
    timeout: 10000,
  })
  // 点拆分主按钮（host 中心落在主按钮上）→ oas-action → tag 回显（可见反馈）
  await page.locator('#dd-split').click()
  await page.waitForFunction(
    () => document.getElementById('dd-split-result')?.textContent === '主按钮已点击（oas-action）',
    null,
    { timeout: 5000 },
  )
  const r = await page.evaluate(() => {
    const dd = document.querySelector('#dd-split')!
    const arrow = dd.shadowRoot!.querySelector<HTMLElement>('[part="split-arrow"]')!
    const cs = getComputedStyle(arrow)
    return {
      splitAttr: dd.getAttribute('split'),
      hasArrow: !!arrow,
      haspoup: arrow.getAttribute('aria-haspopup'),
      expanded: arrow.getAttribute('aria-expanded'),
      label: arrow.getAttribute('aria-label'),
      open: dd.hasAttribute('open'),
      display: cs.display,
      height: cs.height,
      topLeftRadius: cs.borderTopLeftRadius,
      topRightRadius: cs.borderTopRightRadius,
    }
  })
  expect(r.splitAttr, 'split 属性被 Vue 剥离').toBe('')
  expect(r.hasArrow).toBe(true)
  expect(r.haspoup).toBe('menu')
  expect(r.expanded).toBe('false')
  expect(r.label).toBe('打开菜单') // locale 可访问名称
  expect(r.open).toBe(false)
  expect(r.display).not.toBe('none') // split 下箭头按钮可见
  expect(r.height).toBe('32px') // 与 --oas-control-height-md 主按钮等高（align-self stretch）
  expect(r.topLeftRadius).toBe('0px') // 左直右圆，与主按钮贴合
  expect(r.topRightRadius).toBe('6px')

  // 点箭头 → 展开菜单 + aria-expanded 同步
  await page.locator('#dd-split [part="split-arrow"]').click()
  await page.waitForFunction(
    () =>
      document.querySelector('#dd-split')?.hasAttribute('open') === true &&
      document
        .querySelector('#dd-split')!
        .shadowRoot!.querySelector<HTMLElement>('[part="split-arrow"]')!
        .getAttribute('aria-expanded') === 'true',
    null,
    { timeout: 5000 },
  )
})

test('dropdown loading 菜单项：spinner 视觉 + 禁点，异步恢复后还原可点', async ({ page }) => {
  await page.goto('/components/dropdown.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#dd-async')
  await page.waitForFunction(() => typeof (window as any).ddAsyncLog === 'function', null, {
    timeout: 10000,
  })
  // 打开异步 demo 菜单并选「保存」→ 该项转圈禁点（demo 1.5s 后恢复）
  // 异步 demo 是动作菜单（kind:"action"）→ 叶子 role=menuitem（曾是缺省 menuitemradio）
  await page.evaluate(() => document.querySelector('#dd-async')!.setAttribute('open', ''))
  await page.waitForSelector('#dd-async [role="menuitem"]', { timeout: 5000 })
  await page.locator('#dd-async [role="menuitem"]', { hasText: '保存' }).first().click()
  // loading 态原子快照：单任务内观察 items 属性与穿透两层 shadow 的元素态
  // （dd.shadowRoot → oas-menu.shadowRoot → li[part="item"]）。组件渲染链全同步
  // （core runUpdateAndNotify 内联，menu items setter 即时重渲染），items 翻转时
  // class/spin/aria 已一致——先前「waitForFunction → toHaveClass → evaluate」三次
  // CDP 往返可能跨过 demo 的 1.5s 恢复窗，满载下偶发读得 cleared 态；原子化后快照
  // 与观察同任务，该暴露类别消除（断言集与强度不变）
  const during = (await page
    .waitForFunction(
      (): {
        cls: string
        busy: string | null
        ariaDisabled: string | null
        hasSpin: boolean
        cursor: string
      } | null => {
        const dd = document.querySelector('#dd-async')!
        const save = JSON.parse(dd.getAttribute('items') ?? '[]').find((i: { value: string }) => i.value === 'save')
        if (!save?.loading) return null
        const item = dd
          .shadowRoot!.querySelector('oas-menu')!
          .shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="save"]')!
        return {
          cls: item.className,
          busy: item.getAttribute('aria-busy'),
          ariaDisabled: item.getAttribute('aria-disabled'),
          hasSpin: !!item.querySelector('.spin'),
          cursor: getComputedStyle(item).cursor,
        }
      },
      null,
      { polling: 100, timeout: 5000 },
    )
    .then((h) => h.jsonValue())) as {
    cls: string
    busy: string | null
    ariaDisabled: string | null
    hasSpin: boolean
    cursor: string
  }
  expect(during.cls, 'loading 类在列').toMatch(/loading/)
  expect(during.busy).toBe('true')
  expect(during.ariaDisabled).toBe('true')
  expect(during.hasSpin).toBe(true)
  expect(during.cursor).toBe('wait')

  // 等 1.5s 异步完成 → spinner 消失、禁点解除（恢复态同样原子快照：清除是同步渲染，
  // 首次观察到 !loading 时 class/spin/aria 已一致，不存在跨任务不一致窗口）
  const after = (await page
    .waitForFunction(
      (): { cls: string; hasSpin: boolean; busy: string | null } | null => {
        const dd = document.querySelector('#dd-async')!
        const save = JSON.parse(dd.getAttribute('items') ?? '[]').find((i: { value: string }) => i.value === 'save')
        if (!save || save.loading) return null
        const item = dd
          .shadowRoot!.querySelector('oas-menu')!
          .shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="save"]')!
        return { cls: item.className, hasSpin: !!item.querySelector('.spin'), busy: item.getAttribute('aria-busy') }
      },
      null,
      { polling: 100, timeout: 5000 },
    )
    .then((h) => h.jsonValue())) as { cls: string; hasSpin: boolean; busy: string | null }
  expect(after.cls, 'loading 类已移除').not.toMatch(/loading/)
  expect(after.hasSpin).toBe(false)
  expect(after.busy).toBeNull()
})

// —— tooltip P1 补缺：虚拟触发（virtual-trigger）——
// 曾现缺口：tooltip 只能绑定宿主元素 hover/focus，图表点位、拖拽中的浮层提示等
// 无触发元素的场景无法使用。本次补 virtual 模式：open 受控 + oas-open-change +
// virtual-anchor（锚点元素选择器）/ virtual-x、virtual-y（视口坐标）定位。

test('dropdown 箭头：#dd-arrow 打开后 .arrow 可见且位于面板顶部居中（placement=bottom 尖端朝上指向触发按钮）', async ({
  page,
}) => {
  await page.goto('/components/dropdown.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#dd-arrow')
  const dd = page.locator('#dd-arrow')
  await dd.locator(':scope > oas-button').click()
  await page.waitForFunction(() => {
    const d = document.querySelector('#dd-arrow')
    const anchor = d?.shadowRoot?.querySelector<HTMLElement>('.menu-anchor')
    return anchor != null && !anchor.hidden && anchor.getAttribute('data-placement') === 'bottom'
  })
  const r = await page.evaluate(() => {
    const d = document.querySelector('#dd-arrow')!
    const anchor = d.shadowRoot!.querySelector<HTMLElement>('.menu-anchor')!
    const arrow = anchor.querySelector<HTMLElement>('[data-popper-arrow]')!
    const ab = anchor.getBoundingClientRect()
    const bb = arrow.getBoundingClientRect()
    return {
      arrowPart: arrow.getAttribute('part'),
      arrowHidden: arrow.hasAttribute('hidden'),
      arrowVisible: bb.width > 0 && bb.height > 0,
      arrowAtTop: bb.top <= ab.top + 2, // 箭头横跨面板顶边（top: -4px → 旋转后更靠上）
      arrowCentered: Math.abs(bb.left + bb.width / 2 - (ab.left + ab.width / 2)) <= 6,
      arrowProtrudes: bb.top < ab.top, // 尖端探出面板外沿指向触发按钮
    }
  })
  expect(r.arrowPart).toBe('arrow')
  expect(r.arrowHidden).toBe(false)
  expect(r.arrowVisible, '箭头应真实渲染（宽高 > 0）').toBe(true)
  expect(r.arrowAtTop, 'bottom placement 箭头应在面板顶部').toBe(true)
  expect(r.arrowCentered, '触发按钮居中于面板下方 → 箭头指向触发元素中心').toBe(true)
  expect(r.arrowProtrudes, '箭头尖端应探出面板外沿指向触发按钮').toBe(true)
  await page.screenshot({ path: test.info().outputPath('fix-dropdown-arrow.png') })
})

test('dropdown 箭头 arrow="false"：#dd-arrow-none 打开后无箭头（hidden 属性）且菜单正常', async ({ page }) => {
  await page.goto('/components/dropdown.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#dd-arrow-none')
  const dd = page.locator('#dd-arrow-none')
  await dd.locator(':scope > oas-button').click()
  await page.waitForFunction(() => {
    const d = document.querySelector('#dd-arrow-none')
    return d?.shadowRoot?.querySelector<HTMLElement>('.menu-anchor')?.hidden === false
  })
  const r = await page.evaluate(() => {
    const d = document.querySelector('#dd-arrow-none')!
    const anchor = d.shadowRoot!.querySelector<HTMLElement>('.menu-anchor')!
    const arrow = anchor.querySelector<HTMLElement>('[data-popper-arrow]')!
    return {
      arrowExists: arrow != null,
      arrowHidden: arrow.hasAttribute('hidden'),
    }
  })
  expect(r.arrowExists, '骨架应保留').toBe(true)
  expect(r.arrowHidden, 'arrow="false" 应通过 hidden 隐藏箭头').toBe(true)
  // 菜单项照常渲染（穿透两层 shadow 断言，demo 数据为 1 项）
  expect(await page.locator('#dd-arrow-none [part="item"]').count()).toBe(1)
})

test('dropdown 关闭过程箭头与面板透明度逐帧同步（不慢一拍消失）', async ({ page }) => {
  await page.goto('/components/dropdown.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-dropdown')
  await page.evaluate(() => {
    const h = document.querySelector('oas-dropdown')!
    h.scrollIntoView({ block: 'center' })
    ;(h.shadowRoot!.querySelector('button') as HTMLElement).click()
  })
  // 展开动画完成的真实信号：menu opacity 过渡到 1（关闭采样须从完全展开态起测）
  await expect
    .poll(() =>
      page.evaluate(() => {
        const h = document.querySelector('oas-dropdown')!
        return parseFloat(getComputedStyle(h.shadowRoot!.querySelector('oas-menu')!).opacity)
      }),
    )
    .toBe(1)
  // 触发关闭并多帧采样
  const samples = await page.evaluate(async () => {
    const h = document.querySelector('oas-dropdown')!
    const menu = h.shadowRoot!.querySelector('oas-menu')!
    const arrow = h.shadowRoot!.querySelector('.arrow')!
    const out: Array<{ menu: number; arrow: number }> = []
    document.body.click()
    for (let i = 0; i < 4; i++) {
      await new Promise((r) => setTimeout(r, 30))
      out.push({
        menu: parseFloat(getComputedStyle(menu).opacity),
        arrow: parseFloat(getComputedStyle(arrow).opacity),
      })
    }
    return out
  })
  // 关闭过程中至少有一帧处于淡出中（opacity 在 0~1 之间），且每帧箭头与面板同步
  const fading = samples.filter((s) => s.menu > 0 && s.menu < 1)
  expect(
    fading.some((f) => f.menu > 0 && f.menu < 1 && f.arrow === f.menu),
    '应采样到箭头与面板同步的淡出过程帧',
  ).toBe(true)
  for (const s of fading) {
    expect(Math.abs(s.arrow - s.menu), '箭头与面板 opacity 应逐帧同步（差 ≤0.05）').toBeLessThanOrEqual(0.05)
  }
})

// —— 复核：tour 步骤推进流程（用户对「点下一步就消失」的反馈实测验证） ——

// 移动端专项 P3 扩展回归：coarse pointer 下 trigger 含 hover 的 dropdown 降级为 tap 切换
test.describe('触屏降级（P3 扩展，iPhone 仿真）：dropdown hover 回落 tap 切换', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 3,
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 15_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.0 Mobile/15E148 Safari/604.1',
  })

  test('coarse：hover 不展开，点按锚点 tap 切换开/关，外点关闭', async ({ page }) => {
    await page.goto('/components/dropdown.html', { waitUntil: 'domcontentloaded' })
    await up(page, 'oas-dropdown')
    await page.evaluate(() => {
      const dd = document.createElement('oas-dropdown')
      dd.setAttribute('trigger', 'hover')
      dd.setAttribute(
        'items',
        JSON.stringify([
          { label: '编辑', value: 'edit' },
          { label: '删除', value: 'delete' },
        ]),
      )
      dd.dataset.e2eCoarse = '1'
      dd.innerHTML = '<button>触屏操作</button>'
      dd.style.cssText = 'position: fixed; top: 300px; left: 20px; z-index: 9999'
      document.body.appendChild(dd)
    })
    const dd = page.locator('oas-dropdown[data-e2e-coarse]')
    const anchorHidden = () => dd.evaluate((e) => e.shadowRoot!.querySelector<HTMLElement>('.menu-anchor')!.hidden)
    const btn = dd.locator(':scope > button')
    await btn.scrollIntoViewIfNeeded()
    // 指针悬停不展开：hover-delay 150ms 的「不发生」断言，无可等待的 DOM 信号。
    // audit-exception: 否定断言（hover 不展开），250ms = hover-delay 150ms + 100ms 派发余量
    const box = (await btn.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.waitForTimeout(250)
    expect(await anchorHidden(), '触屏下 hover 不得展开 dropdown').toBe(true)
    // 点按展开
    await page.tap('oas-dropdown[data-e2e-coarse] > button')
    await page.waitForFunction(
      () =>
        document.querySelector('oas-dropdown[data-e2e-coarse]')?.shadowRoot?.querySelector<HTMLElement>('.menu-anchor')
          ?.hidden === false,
      { timeout: 5000 },
    )
    // 菜单项真实渲染
    expect(await page.locator('oas-dropdown[data-e2e-coarse] [part="item"]').count()).toBe(2)
    // 再点按收起
    await page.tap('oas-dropdown[data-e2e-coarse] > button')
    await page.waitForFunction(
      () => document.querySelector('oas-dropdown[data-e2e-coarse]')?.hasAttribute('open') === false,
      { timeout: 5000 },
    )
    // 再次展开后外点关闭（light dismiss）
    await page.tap('oas-dropdown[data-e2e-coarse] > button')
    await page.waitForFunction(
      () =>
        document.querySelector('oas-dropdown[data-e2e-coarse]')?.shadowRoot?.querySelector<HTMLElement>('.menu-anchor')
          ?.hidden === false,
      { timeout: 5000 },
    )
    // 外点坐标取视口右缘安全区：面板钳制贴左缘（x=4 起、宽约 170），x=6 仍落在面板上
    //（Chromium 命中菜单项触发选择关、Firefox 命中容器不关——外点语义两引擎不一致，实抓）
    await page.touchscreen.tap(page.viewportSize()!.width - 12, Math.floor(page.viewportSize()!.height / 2))
    await page.waitForFunction(
      () => document.querySelector('oas-dropdown[data-e2e-coarse]')?.hasAttribute('open') === false,
      { timeout: 5000 },
    )
    await page.screenshot({ path: test.info().outputPath('fix-dropdown-coarse-tap.png') })
  })
})

// ===== 能力缺口 P2：size / type 透传触发器 + max-height 面板限高 =====

test('dropdown size/type/max-height（P2）：Vue 下属性存活、size/type 透传触发器按钮、max-height 转发内层菜单', async ({
  page,
}) => {
  await page.goto('/components/dropdown.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-dropdown[size="xl"]')
  await page.locator('oas-dropdown[size="xl"]').scrollIntoViewIfNeeded()
  // size / type 透传：slotted oas-button 拿到对应属性
  const r1 = await page.evaluate(() => {
    const sizeEl = document.querySelector('oas-dropdown[size="xl"]')!
    const typeEl = document.querySelector('oas-dropdown[type="primary"]')!
    return {
      sizeSurvived: sizeEl.getAttribute('size'),
      btnSize: sizeEl.querySelector('oas-button')?.getAttribute('size'),
      typeSurvived: typeEl.getAttribute('type'),
      btnType: typeEl.querySelector('oas-button')?.getAttribute('type'),
    }
  })
  expect(r1.sizeSurvived, 'size 被 Vue 剥离').toBe('xl')
  expect(r1.btnSize, 'size 未透传到触发器 oas-button').toBe('xl')
  expect(r1.typeSurvived, 'type 被 Vue 剥离').toBe('primary')
  expect(r1.btnType, 'type 未透传到触发器 oas-button').toBe('primary')
  // max-height：点击打开后内层 oas-menu 拿到属性 + CSS 变量（面板限高滚动）
  await page.locator('oas-dropdown[max-height] oas-button').click()
  await page.waitForFunction(
    () => {
      const anchor = document
        .querySelector('oas-dropdown[max-height]')
        ?.shadowRoot?.querySelector<HTMLElement>('.menu-anchor')
      return anchor != null && anchor.hidden === false
    },
    { timeout: 5000 },
  )
  const r2 = await page.evaluate(() => {
    const el = document.querySelector('oas-dropdown[max-height]')!
    const menu = el.shadowRoot!.querySelector('oas-menu') as HTMLElement
    return {
      attrSurvived: el.getAttribute('max-height'),
      menuAttr: menu.getAttribute('max-height'),
      cssVar: menu.style.getPropertyValue('--oas-menu-max-height'),
    }
  })
  expect(r2.attrSurvived, 'max-height 被 Vue 剥离').toBe('120')
  expect(r2.menuAttr, 'max-height 未转发内层 oas-menu').toBe('120')
  expect(r2.cssVar, 'max-height CSS 变量未写入（面板不会限高）').toBe('120px')
  // 关闭面板（避免残留浮层影响后续 spec）
  await page.keyboard.press('Escape')
})

test('dropdown fine pointer 右键/中键不切换（回归：coarse-tap 曾无条件接管 pointerup，右键也开菜单）', async ({
  page,
}) => {
  await page.goto('/components/dropdown.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-dropdown')
  await page.evaluate(() => {
    const dd = document.createElement('oas-dropdown')
    dd.setAttribute('items', JSON.stringify([{ label: '编辑', value: 'edit' }]))
    dd.innerHTML = '<button>右键锚点</button>'
    dd.dataset.e2eRight = '1'
    dd.style.cssText = 'position: fixed; top: 240px; left: 20px; z-index: 9999'
    document.body.appendChild(dd)
  })
  const btn = page.locator('oas-dropdown[data-e2e-right] > button')
  await btn.scrollIntoViewIfNeeded()
  await btn.click({ button: 'right' })
  // 右键无 click 即无切换：同步链判定，立即读取
  expect(
    await page.locator('oas-dropdown[data-e2e-right]').evaluate((e) => e.hasAttribute('open')),
    '右键不得开合菜单（fine pointer 纯 click 语义，右键无 click 即无切换）',
  ).toBe(false)
  await btn.click({ button: 'middle' })
  expect(
    await page.locator('oas-dropdown[data-e2e-right]').evaluate((e) => e.hasAttribute('open')),
    '中键不得开合菜单',
  ).toBe(false)
  //（左键开合主路径由本 spec 既有 click 用例覆盖，此处不再重复——连发右/中/左序列的第三次
  //  click 在 harness 下不产出 click 事件，属输入编排伪影）
})

test('dropdown split 主按钮 oas-action 的 originalEvent 为真实事件（回归：pointerup 通道曾恒传 {} 占位）', async ({
  page,
}) => {
  await page.goto('/components/dropdown.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-dropdown')
  await page.evaluate(() => {
    const dd = document.createElement('oas-dropdown')
    dd.setAttribute('split', '')
    dd.setAttribute('items', JSON.stringify([{ label: '编辑', value: 'edit' }]))
    dd.innerHTML = '<button>split 主按钮</button>'
    dd.dataset.e2eSplit = '1'
    dd.style.cssText = 'position: fixed; top: 320px; left: 20px; z-index: 9999'
    document.body.appendChild(dd)
    ;(window as unknown as { __action?: unknown }).__action = undefined
    dd.addEventListener('oas-action', (e) => {
      ;(window as unknown as { __action?: unknown }).__action = (e as CustomEvent).detail?.originalEvent
    })
  })
  // 真实鼠标点击（produce pointerup+click 完整链）——程序性 .click() 无 pointerup，
  // 在 pre-fix 代码上同样得真实事件，无法捕获 {} 占位回归（五轮 review 实锤假绿）
  const btn = page.locator('oas-dropdown[data-e2e-split] > button')
  await btn.scrollIntoViewIfNeeded()
  await btn.click()
  // oas-action 派发完成的真实信号：__action 已捕获（pointerup→oas-action 同步链）
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __action?: unknown }).__action !== undefined))
    .toBe(true)
  const r = await page.evaluate(() => {
    const oe = (window as unknown as { __action?: unknown }).__action
    return {
      fired: oe !== undefined,
      type: (oe as MouseEvent | undefined)?.type ?? String(oe),
      isClick: oe instanceof MouseEvent,
    }
  })
  expect(r.fired, 'oas-action 应已派发').toBe(true)
  expect(r.isClick, 'originalEvent 应为真实 MouseEvent').toBe(true)
  expect(r.type).toBe('click')
})

test('dropdown reserve-width：触发器被锁 min-width，对照（无预留）不受影响', async ({ page }) => {
  await page.goto('/components/dropdown.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#dd-reserve')
  const r = await page.evaluate(() => {
    const w = (sel: string) => {
      const dd = document.querySelector(sel)
      const btn = dd?.querySelector(':scope > oas-button') as HTMLElement | null
      return btn ? btn.style.minWidth : null
    }
    return { reserved: w('#dd-reserve'), control: w('#dd-narrow') }
  })
  expect(r.reserved).toMatch(/^[\d.]+px$/)
  expect(Number.parseFloat(r.reserved!)).toBe(184)
  expect(r.control).toBe('')
})

test('dropdown reserve-width：预留宽度不得小于最宽 label 的真实渲染宽（canvas font 串必须生效，防 10px 默认低估）', async ({
  page,
}) => {
  await page.goto('/components/dropdown.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#dd-reserve')
  const r = await page.evaluate(() => {
    const dd = document.getElementById('dd-reserve')!
    const btn = dd.querySelector(':scope > oas-button') as HTMLElement
    const minW = Number.parseFloat(btn.style.minWidth)
    const cs = getComputedStyle(btn)
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')!
    ctx.font = `${cs.fontSize} ${cs.fontFamily}`
    // demo 三条选项的最宽 label（与 dropdown.md #dd-reserve items 一致）
    const labels = ['左对齐', '居中对齐', '两端对齐并自动换行']
    const widest = Math.max(...labels.map((t) => ctx.measureText(t).width))
    return { minW, widest }
  })
  // 预留 = 量测宽 + pad(≥0)，故必须 ≥ 最宽 label 的浏览器实测量宽；
  // 若 canvas font 串非法回落到 10px 默认值，minW 会明显小于 widest
  expect(r.minW).toBeGreaterThanOrEqual(r.widest)
})

// ===== 反馈 #3：非 split 触发器缺 aria-haspopup/expanded；键盘打开后焦点不进菜单 =====
test('dropdown 非 split 触发器：aria-haspopup/aria-expanded 同步，键盘打开后焦点入菜单、ArrowDown 高亮、Esc 回焦', async ({
  page,
}) => {
  await page.goto('/components/dropdown.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => !!customElements.get('oas-dropdown'))
  await page.evaluate(() => {
    document.getElementById('e2e-dd-kbd')?.remove()
    const dd = document.createElement('oas-dropdown')
    dd.id = 'e2e-dd-kbd'
    dd.style.cssText = 'position: fixed; top: 140px; left: 50%; transform: translateX(-50%); z-index: 2147483000'
    dd.setAttribute(
      'items',
      JSON.stringify([
        { label: '编辑', value: 'edit' },
        { label: '复制', value: 'copy' },
      ]),
    )
    dd.innerHTML = '<button id="e2e-dd-trigger">操作</button>'
    document.body.appendChild(dd)
  })
  const dd = page.locator('#e2e-dd-kbd')
  const trigger = page.locator('#e2e-dd-trigger')
  // 初始语义
  expect(await trigger.getAttribute('aria-haspopup')).toBe('menu')
  expect(await trigger.getAttribute('aria-expanded')).toBe('false')

  // 键盘打开：Enter → 菜单出现，焦点进入菜单容器，expanded=true
  await trigger.focus()
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => document.querySelector('oas-dropdown#e2e-dd-kbd')?.hasAttribute('open'))
  expect(await trigger.getAttribute('aria-expanded')).toBe('true')
  const focusIn = await page.evaluate(() => {
    const dd = document.querySelector('oas-dropdown#e2e-dd-kbd')! as HTMLElement & { shadowRoot: ShadowRoot }
    const menu = dd.shadowRoot.querySelector('oas-menu') as (HTMLElement & { shadowRoot: ShadowRoot }) | null
    const list = menu?.shadowRoot.activeElement as HTMLElement | null
    return { role: list?.getAttribute('role') ?? null, inMenu: !!list }
  })
  expect(focusIn.inMenu, '键盘打开后焦点必须进入菜单').toBe(true)
  expect(focusIn.role).toBe('menu')

  // 方向键高亮首项
  await page.keyboard.press('ArrowDown')
  await page.waitForFunction(() => {
    const dd = document.querySelector('oas-dropdown#e2e-dd-kbd')! as HTMLElement & { shadowRoot: ShadowRoot }
    const menu = dd.shadowRoot.querySelector('oas-menu') as (HTMLElement & { shadowRoot: ShadowRoot }) | null
    return !!menu?.shadowRoot.querySelector('[part="item"].active')
  })

  // Esc：关闭并回焦触发器
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('oas-dropdown#e2e-dd-kbd')?.hasAttribute('open'))
  expect(await trigger.getAttribute('aria-expanded')).toBe('false')
  const refocused = await page.evaluate(() => document.activeElement?.id ?? null)
  expect(refocused, 'Esc 关闭后焦点回到触发器').toBe('e2e-dd-trigger')
})

test('dropdown 非 split 触发器：hover 展开不移动键盘焦点', async ({ page }) => {
  await page.goto('/components/dropdown.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => !!customElements.get('oas-dropdown'))
  await page.evaluate(() => {
    document.getElementById('e2e-dd-hover')?.remove()
    const dd = document.createElement('oas-dropdown')
    dd.id = 'e2e-dd-hover'
    dd.setAttribute('trigger', 'hover')
    dd.setAttribute('hover-delay', '0')
    dd.setAttribute('items', JSON.stringify([{ label: '编辑', value: 'edit' }]))
    dd.style.cssText = 'position: fixed; top: 140px; left: 40px; z-index: 2147483000'
    dd.innerHTML = '<button id="e2e-dd-hover-trigger">悬停</button>'
    document.body.appendChild(dd)
    const other = document.createElement('button')
    other.id = 'e2e-outside'
    other.textContent = '外部'
    other.style.cssText = 'position: fixed; top: 240px; left: 40px; z-index: 2147483000'
    document.body.appendChild(other)
  })
  await page.locator('#e2e-outside').focus()
  await page.locator('#e2e-dd-hover-trigger').hover()
  await page.waitForFunction(() => document.querySelector('oas-dropdown#e2e-dd-hover')?.hasAttribute('open'))
  const activeId = await page.evaluate(() => document.activeElement?.id ?? null)
  expect(activeId, 'hover 展开不抢焦点').toBe('e2e-outside')
})

// ===== AX 树审计回归（WCAG 4.1.2）：动作菜单语义 =====
// 曾现缺陷：dropdown 的动作菜单（命令项）缺省暴露为 menuitemradio + aria-checked=false
// （menuitemradio 只适用真正的单选互斥选项组）；且 ul[role=menu] 可访问名误用导航文案「导航」。
test('dropdown ARIA 语义：动作项=menuitem 无 aria-checked，选项组=menuitemradio + aria-checked 如实，菜单名随触发器', async ({
  page,
}) => {
  await page.goto('/components/dropdown.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#dd-event')

  // 动作菜单（#dd-event，kind:"action"）：叶子 role=menuitem、无 aria-checked、无勾选标记；
  // 菜单可访问名 = 触发按钮文本（APG menu button），不得是「导航」
  await page.locator('#dd-event oas-button').click()
  await page.waitForSelector('#dd-event [part="item"][data-value="edit"]', { timeout: 5000 })
  const action = await page.evaluate(() => {
    const dd = document.querySelector('#dd-event')!
    const ul = dd.shadowRoot!.querySelector('oas-menu')!.shadowRoot!.querySelector('.menu')!
    const edit = ul.querySelector<HTMLElement>('[data-value="edit"]')!
    return {
      menuRole: ul.getAttribute('role'),
      menuName: ul.getAttribute('aria-label'),
      role: edit.getAttribute('role'),
      hasChecked: edit.hasAttribute('aria-checked'),
      hasCheckMark: !!edit.querySelector('.check'),
    }
  })
  expect(action.menuRole).toBe('menu')
  expect(action.menuName, '菜单可访问名应随触发按钮文本，而非误用「导航」').toBe('选择操作')
  expect(action.role, '动作项应为 menuitem').toBe('menuitem')
  expect(action.hasChecked, '动作项不得有 aria-checked').toBe(false)
  expect(action.hasCheckMark, '动作项不得渲染勾选标记').toBe(false)
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('#dd-event')?.hasAttribute('open'))

  // 选项组（#dd-reserve，缺省 radio 形态 + 受控 value="a"）：menuitemradio + aria-checked 如实
  await up(page, '#dd-reserve')
  await page.locator('#dd-reserve oas-button').click()
  await page.waitForSelector('#dd-reserve [part="item"][data-value="a"]', { timeout: 5000 })
  const radio = await page.evaluate(() => {
    const dd = document.querySelector('#dd-reserve')!
    const ul = dd.shadowRoot!.querySelector('oas-menu')!.shadowRoot!.querySelector('.menu')!
    const byValue = (v: string) => ul.querySelector<HTMLElement>(`[data-value="${v}"]`)!
    return {
      aRole: byValue('a')!.getAttribute('role'),
      aChecked: byValue('a')!.getAttribute('aria-checked'),
      bChecked: byValue('b')!.getAttribute('aria-checked'),
    }
  })
  expect(radio.aRole, '选项组叶子应为 menuitemradio').toBe('menuitemradio')
  expect(radio.aChecked, '受控 value=a 命中项 aria-checked=true').toBe('true')
  expect(radio.bChecked, '未命中项 aria-checked=false').toBe('false')
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('#dd-reserve')?.hasAttribute('open'))
})

// ===== trigger="click hover" 共存：悬停展开后点击触发按钮吸收回声 =====
// 曾现缺陷：hover 已展开菜单后点击触发按钮，click 通道 toggle 直接关闭菜单；鼠标停留触发器
// 上不会再触发 mouseenter，菜单从此关死。通行悬停菜单语义：hover 展开后的首次点击被吸收
// （保持打开并清掉 hover 标记），第二次点击才正常关闭；纯键盘/click 路径不受影响。
test('dropdown trigger="click hover"：hover 展开后点击保持打开、移出按 hover-hide-delay 关闭；键盘 Enter/Escape 路径不变', async ({
  page,
}) => {
  const errors = await gotoFixture(page, {
    body:
      `<button id="dd-ch-before" type="button">前</button>` +
      `<oas-dropdown id="dd-ch" trigger="click hover" hover-delay="20" hover-hide-delay="80" placement="bottom-end">` +
      `<button id="dd-ch-trigger" type="button">触发</button>` +
      `<oas-dropdown-item value="a">菜单项甲</oas-dropdown-item>` +
      `<oas-dropdown-item value="b">菜单项乙</oas-dropdown-item>` +
      `</oas-dropdown>`,
    waitFor: ['oas-dropdown'],
  })
  const dd = page.locator('#dd-ch')
  const trigger = page.locator('#dd-ch-trigger')
  const isOpen = (): Promise<boolean> => dd.evaluate((e) => e.hasAttribute('open'))

  const box = await trigger.boundingBox()
  expect(box, '触发按钮应有布局盒').not.toBeNull()
  const cx = box!.x + box!.width / 2
  const cy = box!.y + box!.height / 2

  // (a) 真实鼠标悬停展开 → 原地点击（鼠标不动）→ 菜单仍打开（吸收回声；修复前此处立刻关闭）
  await page.mouse.move(cx, cy)
  await expect.poll(isOpen, { timeout: 3000 }).toBe(true)
  await expect(trigger).toHaveAttribute('aria-expanded', 'true')
  await page.mouse.click(cx, cy)
  await expect.poll(isOpen).toBe(true)
  await expect(trigger).toHaveAttribute('aria-expanded', 'true')
  // 超过 hover-hide-delay（80ms）仍在：鼠标未离开宿主，不得被定时器关闭
  await page.waitForTimeout(200)
  expect(await isOpen(), '鼠标仍在触发器上时菜单应保持打开').toBe(true)

  // 移开鼠标到页面空白 → 按 hover-hide-delay 自然关闭
  await page.mouse.move(1100, 600)
  await expect.poll(isOpen, { timeout: 3000 }).toBe(false)
  await expect(trigger).toHaveAttribute('aria-expanded', 'false')

  // (b) 键盘路径：Tab 聚焦触发按钮 → Enter 打开（未 hover）→ Escape 关闭
  await page.locator('#dd-ch-before').focus()
  await page.keyboard.press('Tab')
  await expect(trigger).toBeFocused()
  await page.keyboard.press('Enter')
  await expect.poll(isOpen).toBe(true)
  await expect(trigger).toHaveAttribute('aria-expanded', 'true')
  await page.keyboard.press('Escape')
  await expect.poll(isOpen).toBe(false)
  await expect(trigger).toHaveAttribute('aria-expanded', 'false')

  // (c) console/pageerror 零告警
  expect(errors, `console/pageerror 告警：${errors.join(' | ')}`).toEqual([])
})

// ===== trigger="click hover"：关闭后指针未动不得被面板回插的合成 mouseenter 重开 =====
// 曾现缺陷：悬停打开的菜单经 Esc/选中项关闭后，portal 会话回收把面板插回宿主子树，指针仍停在
// 原面板坐标处 → 浏览器重命中派发合成 mouseenter 到宿主 → hover-delay 后菜单自己重新弹开。
// 修复：关闭后抑制合成 mouseenter，直至指针真正离开「宿主 + 面板」联合区域或用户明确点击触发器。
test('dropdown trigger="click hover"：Esc 关闭后面板回插不得自动重开；指针离开再悬停恢复、键盘 Enter/Escape 不变', async ({
  page,
}) => {
  const errors = await gotoFixture(page, {
    body:
      `<oas-dropdown id="dd-hs" trigger="click hover" hover-delay="40" hover-hide-delay="60" placement="bottom-end">` +
      `<button id="dd-hs-trigger" type="button">触发</button>` +
      `<oas-dropdown-item value="a">菜单项甲</oas-dropdown-item>` +
      `<oas-dropdown-item value="b">菜单项乙</oas-dropdown-item>` +
      `<oas-dropdown-item value="c">菜单项丙</oas-dropdown-item>` +
      `</oas-dropdown>`,
    waitFor: ['oas-dropdown'],
  })
  // 本 spec 的 beforeEach 统一给 dropdown 打 portal="off"；本用例需验证真实 portal 回插链路，
  // 在插入后的下一任务改回 portal="on"（避开 MutationObserver 的插入瞬间补丁）
  await page.evaluate(() => document.querySelector('#dd-hs')?.setAttribute('portal', 'on'))
  const dd = page.locator('#dd-hs')
  const trigger = page.locator('#dd-hs-trigger')
  const isOpen = (): Promise<boolean> => dd.evaluate((e) => e.hasAttribute('open'))
  const panelHidden = (): Promise<boolean> =>
    page.evaluate(() => {
      const el = document.querySelector('#dd-hs')
      const portal = document.querySelector('.oas-portal-dropdown')
      const anchor =
        el?.shadowRoot?.querySelector<HTMLElement>('.menu-anchor') ??
        portal?.shadowRoot?.querySelector<HTMLElement>('.menu-anchor') ??
        null
      return anchor === null || anchor.hasAttribute('hidden') || getComputedStyle(anchor).display === 'none'
    })

  const box = await trigger.boundingBox()
  expect(box, '触发按钮应有布局盒').not.toBeNull()
  const cx = box!.x + box!.width / 2
  const cy = box!.y + box!.height / 2

  // 1. 真实鼠标悬停触发按钮 → 按 hover-delay 展开
  await page.mouse.move(cx, cy)
  await expect.poll(isOpen, { timeout: 3000 }).toBe(true)

  // 2. 鼠标移入弹层面板内（真实 portal 面板），按 Escape 关闭
  const itemBox = await page.evaluate(() => {
    const el = document.querySelector('#dd-hs')
    const portal = document.querySelector('.oas-portal-dropdown')
    const menu = (portal?.shadowRoot?.querySelector('oas-menu') ?? el?.shadowRoot?.querySelector('oas-menu')) as
      | (HTMLElement & { shadowRoot: ShadowRoot })
      | null
    const item = menu?.shadowRoot?.querySelector<HTMLElement>('[part="item"]') ?? null
    if (!item) return null
    const r = item.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })
  expect(itemBox, '面板内菜单项应可见').not.toBeNull()
  await page.mouse.move(itemBox!.x, itemBox!.y)
  await page.keyboard.press('Escape')
  await expect.poll(isOpen, { timeout: 3000 }).toBe(false)
  await expect.poll(panelHidden, { timeout: 3000 }).toBe(true)

  // 3. 鼠标保持不动：跨过 hover-delay + 退场动画后间隔采样 3 次，菜单不得被合成 mouseenter 重开
  const samples: boolean[] = []
  await page.waitForTimeout(250) // hover-delay 40 + 退场动画 150 余量
  for (let i = 0; i < 3; i++) {
    samples.push(await isOpen())
    await page.waitForTimeout(80)
  }
  expect(samples, '关闭后指针未移动，菜单不得自动重新弹开').toEqual([false, false, false])

  // 4. 鼠标移到远处空白 → 再移回触发按钮：恢复正常悬停展开
  await page.mouse.move(1200, 700)
  await page.mouse.move(cx, cy)
  await expect.poll(isOpen, { timeout: 3000 }).toBe(true)

  // 5. 既有流程不破：悬停展开态 Esc 关闭不再弹回；键盘 Enter 打开 / Escape 关闭
  await page.keyboard.press('Escape')
  await expect.poll(isOpen, { timeout: 3000 }).toBe(false)
  await page.waitForTimeout(250)
  expect(await isOpen(), '悬停展开态 Esc 关闭后指针未动不得弹回').toBe(false)
  await page.mouse.move(1200, 700)
  await trigger.focus()
  await page.keyboard.press('Enter')
  await expect.poll(isOpen, { timeout: 3000 }).toBe(true)
  await page.keyboard.press('Escape')
  await expect.poll(isOpen, { timeout: 3000 }).toBe(false)

  // 6. console/pageerror 零告警
  expect(errors, `console/pageerror 告警：${errors.join(' | ')}`).toEqual([])
})
