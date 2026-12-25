// 复核回归：sidenav——浏览器级固化断言（Light-DOM 增强型，无 shadowRoot）。
// 覆盖：SSR 预渲染直出（raw HTML 无 inert、升级后节点身份不变）、分组开合（aria-expanded +
// 面板高度前后差 + inert + expanded 回写 + oas-expand-change）、当前页 aria-current 可见、
// 键盘 Tab 聚焦链接 + Enter 激活、真实键盘 focus-visible、hover 可见、受控 value/expanded
// 外部驱动、纯 CSR demo 渲染与交互、嵌套/禁用/外链契约、主题变量、暗色、console 零告警。
// 注意：oas-sidenav 直接 extends HTMLElement（无 Shadow DOM），等待注册用 customElements.get，
// 不能用共享 up() 助手（它断言 shadowRoot != null，会超时）。

import { test, expect, type Page } from '@playwright/test'
import { captureConsole, expectConsoleClean } from './helpers'

const PAGE = '/components/sidenav.html'

/** 等待 sidenav 升级完成（无 shadow：以「升级类 + nav 子树」为就绪信号） */
async function upSidenav(p: Page, sel: string): Promise<void> {
  await p.waitForSelector(sel, { state: 'attached', timeout: 15000 })
  await p.waitForFunction(
    (s) => {
      const el = document.querySelector(s)
      return (
        el instanceof HTMLElement && customElements.get('oas-sidenav') != null && el.classList.contains('is-enhanced')
      )
    },
    sel,
    { timeout: 15000, polling: 250 },
  )
}

test.beforeEach(async ({ page }) => {
  captureConsole(page)
})

test.afterEach(async ({ page }) => {
  expectConsoleClean(page)
})

test('sidenav SSR 预渲染：raw HTML 无 inert，升级后原位接管（节点身份不变）+ 当前页高亮', async ({ page }) => {
  // 先抓服务端直出的 raw HTML（SSG 产物）：预渲染子树不得带 inert（无 JS 面板可见可点的契约）
  const raw = await (await page.request.get(PAGE)).text()
  // 截取宿主标签本身（构建产物里 DemoBlock 已编译为 oas-card，无 </DemoBlock> 字面量；
  // prose 里的 <code>inert</code> 出现在 demo 之后，必须按 </oas-sidenav> 截断防止误伤）
  const ssrStart = raw.indexOf('id="sidenav-ssr"')
  const ssrEnd = raw.indexOf('</oas-sidenav>', ssrStart)
  const ssrBlock = raw.slice(ssrStart, ssrEnd + '</oas-sidenav>'.length)
  expect(ssrBlock, 'SSR 直出子树存在').toContain('nav class="oas-sidenav-nav"')
  expect(ssrBlock, 'SSR 直出不写 inert（无 JS 面板可见）').not.toContain('inert')
  expect(ssrBlock, 'SSR 直出 aria-current 保活').toContain('aria-current="page"')

  await page.goto(PAGE, { waitUntil: 'domcontentloaded' })
  await upSidenav(page, '#sidenav-ssr')
  const r = await page.evaluate(() => {
    const el = document.querySelector('#sidenav-ssr') as HTMLElement
    const active = el.querySelector('a[aria-current="page"]')
    const collapsedPanelBtn = el.querySelector<HTMLButtonElement>('#sidenav-ssr-btn-0')!
    collapsedPanelBtn.click()
    return {
      activeLabel: active?.getAttribute('data-value'),
      activeVisible: (active?.getBoundingClientRect().height ?? 0) > 0,
      styleTags: document.querySelectorAll('style[data-oas-sidenav-style]').length,
      collapsedInertNow: collapsedPanelBtn.nextElementSibling!.hasAttribute('inert'),
      inLightDom: el.querySelector('nav.oas-sidenav-nav') === el.firstElementChild,
      noShadow: (el as unknown as { shadowRoot: ShadowRoot | null }).shadowRoot === null,
    }
  })
  expect(r.activeLabel, '当前页 = sidenav').toBe('sidenav')
  expect(r.activeVisible, '当前页行真实可见').toBe(true)
  expect(r.styleTags, '样式标签全文档只一份').toBe(1)
  expect(r.collapsedInertNow, '升级后收起面板补 inert').toBe(true)
  expect(r.inLightDom, 'DOM 活在 light DOM（nav 是宿主子节点，无 shadow）').toBe(true)
  expect(r.noShadow).toBe(true)
})

test('sidenav 分组开合：aria-expanded + 面板高度前后差 + expanded 回写 + oas-expand-change 派发', async ({ page }) => {
  await page.goto(PAGE, { waitUntil: 'domcontentloaded' })
  await upSidenav(page, '#sidenav-ssr')
  const r = await page.evaluate(async () => {
    const el = document.querySelector('#sidenav-ssr') as HTMLElement
    const events: unknown[] = []
    el.addEventListener('oas-expand-change', (e) => events.push((e as CustomEvent).detail))
    const btn = el.querySelector<HTMLButtonElement>('#sidenav-ssr-btn-0')!
    const panel = btn.nextElementSibling as HTMLElement
    const innerList = panel.querySelector('ul')!
    const read = () => ({
      expanded: btn.getAttribute('aria-expanded'),
      height: innerList.getBoundingClientRect().height,
      inert: panel.hasAttribute('inert'),
      attr: el.getAttribute('expanded'),
    })
    const open0 = read()
    btn.click()
    await new Promise((res) => setTimeout(res, 450)) // 等折叠过渡（grid-template-rows 0.2s + 余量）
    const collapsed = read()
    btn.click()
    await new Promise((res) => setTimeout(res, 450))
    const reopened = read()
    return { open0, collapsed, reopened, events }
  })
  expect(r.open0.expanded).toBe('true')
  expect(r.open0.height, '升级态 SSR 已展开面板可容纳一行（行 min-height 30px）').toBeGreaterThan(30)
  expect(r.open0.inert).toBe(false)
  expect(r.collapsed.expanded, '点击收起 → aria-expanded=false').toBe('false')
  expect(r.collapsed.height, '收起后子列表高度归 0（语义不变量：不可见即 0）').toBe(0)
  expect(r.collapsed.inert, '收起面板 inert 生效').toBe(true)
  expect(r.collapsed.attr, '收起回写 expanded 属性（JSON 数组）').toBe('["group-components"]')
  expect(r.reopened.expanded).toBe('true')
  expect(r.reopened.height, '再展开高度恢复到一行以上').toBeGreaterThan(30)
  expect(r.reopened.inert).toBe(false)
  expect(r.events, '两次点击各派发一次 oas-expand-change（Set 插入序：重开后 group-0 追加在尾部）').toEqual([
    { expanded: ['group-components'] },
    { expanded: ['group-components', 'group-0'] },
  ])
})

test('sidenav 受控 demo：外部按钮改 value/expanded 原地同步（节点身份不变、零事件）', async ({ page }) => {
  await page.goto(PAGE, { waitUntil: 'domcontentloaded' })
  await upSidenav(page, '#sidenav-ctrl')
  await page.waitForFunction(
    () => (window as unknown as { sidenavCtrlReady?: boolean }).sidenavCtrlReady === true,
    undefined,
    { timeout: 15000, polling: 250 },
  )
  // 挂事件计数 + 记录节点身份基线（读状态走 evaluate，点击走真实 locator：Playwright 穿透
  // oas-button 的 shadow 命中内部 <button>，宿主 el.click() 不会触发 shadow 内 click 监听）
  await page.evaluate(() => {
    const el = document.querySelector('#sidenav-ctrl') as HTMLElement
    ;(el as HTMLElement & { __events?: number }).__events = 0
    el.addEventListener('oas-expand-change', () => {
      const host = document.querySelector('#sidenav-ctrl') as HTMLElement & { __events?: number }
      host.__events = (host.__events ?? 0) + 1
    })
  })
  const readState = () =>
    page.evaluate(() => {
      const el = document.querySelector('#sidenav-ctrl') as HTMLElement & { __events?: number }
      return {
        events: el.__events ?? 0,
        text: document.querySelector('#sidenav-ctrl-output')?.textContent ?? '',
        active: el.querySelector('a[aria-current="page"]')?.getAttribute('data-value') ?? null,
        expandedAttr: el.getAttribute('expanded'),
        ariaExpanded0: el.querySelector<HTMLElement>('#sidenav-ctrl-btn-0')?.getAttribute('aria-expanded'),
        linkFirst: el.querySelectorAll('a.oas-sidenav-link')[0]?.getAttribute('data-value'),
      }
    })
  const init = await readState()
  await page.locator('#sidenav-ctrl-highlight button').click()
  await page.waitForFunction(
    () => document.querySelector('#sidenav-ctrl a[aria-current="page"]')?.getAttribute('data-value') === 'tokens',
    undefined,
    { timeout: 5000 },
  )
  const afterHighlight = await readState()
  await page.locator('#sidenav-ctrl-clear button').click()
  await page.waitForFunction(() => document.querySelector('#sidenav-ctrl a[aria-current="page"]') === null, undefined, {
    timeout: 5000,
  })
  const afterClear = await readState()
  await page.locator('#sidenav-ctrl-collapse button').click()
  await page.waitForFunction(
    () => document.querySelector('#sidenav-ctrl')?.getAttribute('expanded') === '[]',
    undefined,
    { timeout: 5000 },
  )
  const afterCollapse = await readState()
  expect(init.active).toBe('sidenav')
  expect(afterHighlight.active, '外部改 value → aria-current 原地迁移到 tokens').toBe('tokens')
  expect(afterClear.active, '清除 value → 无高亮').toBeNull()
  expect(afterCollapse.expandedAttr, '外部改 expanded → 属性镜像').toBe('[]')
  expect(afterCollapse.ariaExpanded0, '组按钮 aria-expanded 原地同步为 false').toBe('false')
  expect(afterCollapse.events, '程序化写属性不派发 oas-expand-change').toBe(0)
  // 节点身份不变：首链接 data-value 一致（顺序未变）且无重建闪烁的 expanded 播种回写
  expect(afterCollapse.linkFirst).toBe(init.linkFirst)
  expect(afterHighlight.text).toContain('tokens')
  expect(afterCollapse.text).toContain('[]')
})

test('sidenav 纯 CSR demo：空标签客户端渲染 + 交互开合', async ({ page }) => {
  await page.goto(PAGE, { waitUntil: 'domcontentloaded' })
  await upSidenav(page, '#sidenav-csr')
  const r = await page.evaluate(async () => {
    const el = document.querySelector('#sidenav-csr') as HTMLElement
    const nav = el.querySelector('nav.oas-sidenav-nav')
    const label = nav?.getAttribute('aria-label')
    const linkCount = el.querySelectorAll('a.oas-sidenav-link').length
    const nested = el.querySelector<HTMLButtonElement>('#sidenav-csr-btn-1-0')!
    const nestedPanel = nested.nextElementSibling as HTMLElement
    nested.click()
    await new Promise((res) => setTimeout(res, 450))
    return {
      rendered: nav != null,
      label,
      linkCount,
      nestedOpen: nested.getAttribute('aria-expanded'),
      nestedPanelOpen: !nestedPanel.hasAttribute('inert'),
      nestedHeight: nestedPanel.querySelector('ul')!.getBoundingClientRect().height,
    }
  })
  expect(r.rendered, 'CSR 空标签首次连接自动渲染 nav').toBe(true)
  expect(r.label, 'nav 带可读名称').toBe('Site navigation')
  expect(r.linkCount, 'CSR 渲染完整条目数').toBe(8)
  expect(r.nestedOpen).toBe('true')
  expect(r.nestedPanelOpen).toBe(true)
  expect(r.nestedHeight, '嵌套面板展开可容纳一行以上').toBeGreaterThan(30)
})

test('sidenav 键盘可达：Tab 聚焦组按钮与链接 + Enter 激活跳锚点 + 真实键盘 focus-visible', async ({ page }) => {
  await page.goto(PAGE, { waitUntil: 'domcontentloaded' })
  await upSidenav(page, '#sidenav-ssr')
  await page.evaluate(() => {
    document.querySelector('#sidenav-ssr-btn-0')!.scrollIntoView({ block: 'center', behavior: 'instant' })
  })
  // 键盘可达（引擎容错组合）：
  // ① 真实键盘路径——点击同 demo 块「查看代码」toggle（紧邻 sidenav 的前一个 tabbable）后 Tab
  //    步进，组按钮（原生 <button>）在全部引擎可达且 focus-visible 焦点环可见；
  //    （WebKit 对 overflow:hidden 面板内的 fragment 锚点有 tab 序跳过怪癖，正向/反向均跳，
  //    故链接的键盘激活改走 ② 的聚焦后 Enter 路径——激活键路径本身是真键盘事件）
  const block = page.locator('.demo-block').filter({ has: page.locator('#sidenav-ssr') })
  await block.locator('.demo-block__toggle').click()
  let btnOutlineSeen = false
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('Tab')
    const s = await page.evaluate(() => {
      const ae = document.activeElement as HTMLElement | null
      return { cls: ae?.getAttribute('class') ?? '', outline: ae ? getComputedStyle(ae).outlineStyle : 'none' }
    })
    if (s.cls.includes('oas-sidenav-group-btn')) {
      if (s.outline !== 'none') btnOutlineSeen = true
      break
    }
  }
  // ② 链接聚焦 + Enter 激活（真实键盘事件）：跳转 demo 内锚点（防跨页）
  const linkHref = await page.evaluate(() => {
    const el = document.querySelector('#sidenav-ssr') as HTMLElement
    const link = el.querySelector('a.oas-sidenav-link') as HTMLAnchorElement
    link.focus()
    return {
      href: link.getAttribute('href'),
      tabindex: link.getAttribute('tabindex'),
      focused: document.activeElement === link,
    }
  })
  const hashBefore = await page.evaluate(() => location.hash)
  await page.keyboard.press('Enter')
  await page.waitForFunction((prev) => location.hash !== '' && location.hash !== prev, hashBefore, { timeout: 5000 })
  expect(linkHref.focused, '链接可聚焦').toBe(true)
  expect(linkHref.tabindex, '启用叶子无自定义 tabindex').toBeNull()
  expect(linkHref.href, 'demo 内锚点 href').toBe('#install')
  expect(btnOutlineSeen, '真实键盘 focus-visible：组按钮 outline 非 none').toBe(true)
})

test('sidenav hover 态可见（背景变化走 token）', async ({ page }) => {
  await page.goto(PAGE, { waitUntil: 'domcontentloaded' })
  await upSidenav(page, '#sidenav-ssr')
  const link = page.locator('#sidenav-ssr a.oas-sidenav-link').first()
  await link.scrollIntoViewIfNeeded()
  const before = await link.evaluate((el) => getComputedStyle(el).backgroundColor)
  await link.hover()
  const after = await link.evaluate((el) => getComputedStyle(el).backgroundColor)
  expect(after, 'hover 背景变化（token hover 底）').not.toBe(before)
})

test('sidenav 分组按钮 hover 态可见（背景变化走 token）+ 禁用组 hover 不变', async ({ page }) => {
  await page.goto(PAGE, { waitUntil: 'domcontentloaded' })
  await upSidenav(page, '#sidenav-ssr')
  // 非当前页分组（group-0 指南；当前页在 group-components）分组按钮
  const btn = page.locator('#sidenav-ssr #sidenav-ssr-btn-0')
  await btn.scrollIntoViewIfNeeded()
  const before = await btn.evaluate((el) => getComputedStyle(el).backgroundColor)
  await btn.hover()
  const after = await btn.evaluate((el) => getComputedStyle(el).backgroundColor)
  expect(after, '分组按钮 hover 背景变化（非透明）').not.toBe(before)
  expect(after, '分组按钮 hover 背景非全透明').not.toBe('rgba(0, 0, 0, 0)')

  // 禁用分组（动态构造：demo 无禁用分组示例）悬停背景不变
  const disabled = await page.evaluate(async () => {
    const el = document.createElement('oas-sidenav') as HTMLElement
    el.id = 'sidenav-hover-disabled'
    el.style.position = 'fixed'
    el.style.top = '200px'
    el.style.left = '20px'
    el.style.width = '200px'
    el.style.zIndex = '2147483647'
    el.setAttribute(
      'items',
      JSON.stringify([{ label: '禁用组', disabled: true, children: [{ label: '页', value: 'p', href: '#p' }] }]),
    )
    document.body.appendChild(el)
    await new Promise((res) => setTimeout(res, 100))
    const b = el.querySelector('button.oas-sidenav-group-btn') as HTMLButtonElement
    return { id: b.id, disabled: b.disabled, bg: getComputedStyle(b).backgroundColor }
  })
  expect(disabled.disabled, '禁用分组按钮带 disabled 属性').toBe(true)
  const db = page.locator(`#sidenav-hover-disabled #${disabled.id}`)
  await db.hover()
  const afterDisabled = await db.evaluate((el) => getComputedStyle(el).backgroundColor)
  expect(afterDisabled, '禁用分组按钮 hover 背景不变').toBe(disabled.bg)
})

test('sidenav 主题定制 demo：公开 CSS 变量真实生效（light DOM 无 shadow 注入）', async ({ page }) => {
  await page.goto(PAGE, { waitUntil: 'domcontentloaded' })
  await upSidenav(page, '#sidenav-themed')
  const r = await page.evaluate(() => {
    const el = document.querySelector('#sidenav-themed') as HTMLElement
    const link = el.querySelector('a[aria-current="page"]') as HTMLElement
    const normal = [...el.querySelectorAll('a.oas-sidenav-link')].find(
      (a) => !a.hasAttribute('aria-current'),
    ) as HTMLElement
    const sublist = el.querySelector('.oas-sidenav-sublist') as HTMLElement
    return {
      indent: getComputedStyle(el).getPropertyValue('--oas-sidenav-indent').trim(),
      sublistMargin: getComputedStyle(sublist).marginInlineStart,
      activeColor: getComputedStyle(link).color,
      normalColor: getComputedStyle(normal).color,
      noShadow: (el as unknown as { shadowRoot: ShadowRoot | null }).shadowRoot === null,
      inLight: el.querySelector('nav.oas-sidenav-nav') !== null,
    }
  })
  expect(r.indent, '宿主元素上的定制变量在场').toBe('20px')
  expect(r.sublistMargin, '--oas-sidenav-indent 真实作用于子列表缩进').toBe('20px')
  expect(r.activeColor, '当前页颜色非空').not.toBe('')
  expect(r.activeColor, '当前页色与普通链接色可区分（绿色系定制生效）').not.toBe(r.normalColor)
  expect(r.noShadow, '无 Shadow DOM').toBe(true)
  expect(r.inLight).toBe(true)
})

test('sidenav SSR 原位接管（页面内运行时构造）：签名一致保留节点身份、签名不符自动重建', async ({ page }) => {
  await page.goto(PAGE, { waitUntil: 'domcontentloaded' })
  await upSidenav(page, '#sidenav-ssr')
  const r = await page.evaluate(() => {
    const src = document.querySelector('#sidenav-ssr') as HTMLElement
    const itemsAttr = src.getAttribute('items')!
    const expandedAttr = src.getAttribute('expanded') ?? '[]'
    // 实验组：克隆既有预渲染 <nav>（携带 data-items-sig，前缀 = sidenav-ssr）。
    // 宿主 id 前缀必须与子树签名一致才谈得上「原位保留」——复用同一前缀（先移除原实例避免重 id）
    const nav = src.querySelector('nav.oas-sidenav-nav')!.cloneNode(true) as HTMLElement
    src.remove()
    const el = document.createElement('oas-sidenav') as HTMLElement
    el.id = 'sidenav-ssr'
    el.setAttribute('items', itemsAttr)
    el.setAttribute('value', 'sidenav')
    el.setAttribute('expanded', expandedAttr)
    el.appendChild(nav)
    const beforeNav = nav
    const beforeLink = nav.querySelector('a.oas-sidenav-link') as HTMLElement
    const beforeBtn = nav.querySelector('button.oas-sidenav-group-btn') as HTMLElement
    document.body.appendChild(el) // 升级同步发生
    const kept =
      el.querySelector('nav.oas-sidenav-nav') === beforeNav &&
      el.querySelector('a.oas-sidenav-link') === beforeLink &&
      el.querySelector('button.oas-sidenav-group-btn') === beforeBtn
    // 对照组：同样的克隆 <nav>，但 items 属性换成不同数据 → 签名不符应重建
    const nav2 = beforeNav.cloneNode(true) as HTMLElement
    const el2 = document.createElement('oas-sidenav') as HTMLElement
    el2.id = 'sidenav-takeover-rebuild'
    el2.setAttribute('items', JSON.stringify([{ label: '新数据', value: 'new', href: '#new' }]))
    el2.appendChild(nav2)
    document.body.appendChild(el2)
    const rebuilt = el2.querySelector('nav.oas-sidenav-nav') !== nav2
    const newLinkText = el2.querySelector('a.oas-sidenav-link')?.textContent ?? null
    el.remove()
    el2.remove()
    return { kept, enhanced: el.classList.contains('is-enhanced'), rebuilt, newLinkText }
  })
  expect(r.kept, '签名一致：nav / 链接 / 按钮三层引用全等（原位接管）').toBe(true)
  expect(r.enhanced, '接管后升级类已加').toBe(true)
  expect(r.rebuilt, '签名不符：DOM 被重建').toBe(true)
  expect(r.newLinkText, '重建后渲染新数据链接').toBe('新数据')
})

test('sidenav 焦点收敛：Tab 跳过收起（inert）面板内的链接', async ({ page }) => {
  await page.goto(PAGE, { waitUntil: 'domcontentloaded' })
  await upSidenav(page, '#sidenav-ssr')
  await page.evaluate(() => {
    const el = document.querySelector('#sidenav-ssr') as HTMLElement
    // 收起「指南」组（panel-0 补 inert）
    ;(el.querySelector('#sidenav-ssr-btn-0') as HTMLButtonElement).click()
    ;(el.querySelector('#sidenav-ssr-btn-0') as HTMLButtonElement).focus()
  })
  await page.keyboard.press('Tab')
  const active = await page.evaluate(() => {
    const ae = document.activeElement as HTMLElement | null
    const panel0 = document.querySelector('#sidenav-ssr-panel-0') as HTMLElement
    return {
      id: ae?.id ?? '',
      insideInertPanel: panel0.hasAttribute('inert') && panel0.contains(ae),
    }
  })
  expect(active.insideInertPanel, '焦点不落入 inert 面板内的链接').toBe(false)
  expect(active.id, 'Tab 步进到下一分组按钮').toBe('sidenav-ssr-btn-1')
})

test('sidenav RTL：收起态 chevron 指向与 LTR 相反（computed transform 双向断言）', async ({ page }) => {
  await page.goto(PAGE, { waitUntil: 'domcontentloaded' })
  await upSidenav(page, '#sidenav-ssr')
  const r = await page.evaluate(async () => {
    const items = JSON.stringify([{ label: '组', children: [{ label: '页', value: 'p', href: '#p' }] }])
    const make = (id: string, dir: 'ltr' | 'rtl'): HTMLElement => {
      const el = document.createElement('oas-sidenav') as HTMLElement
      el.id = id
      el.setAttribute('dir', dir)
      el.setAttribute('items', items)
      el.setAttribute('expanded', '[]') // 全部收起
      document.body.appendChild(el)
      return el
    }
    const settle = (): Promise<void> => new Promise((res) => setTimeout(res, 450)) // 等 chevron 过渡落定再读
    const ltr = make('sidenav-dir-ltr', 'ltr')
    const rtl = make('sidenav-dir-rtl', 'rtl')
    const read = async (el: HTMLElement): Promise<{ collapsed: string; expanded: string }> => {
      const btn = el.querySelector('button.oas-sidenav-group-btn') as HTMLButtonElement
      const chevron = btn.querySelector('.oas-sidenav-chevron') as HTMLElement
      const collapsed = getComputedStyle(chevron).transform
      btn.click() // 展开
      await settle()
      const expanded = getComputedStyle(chevron).transform
      return { collapsed, expanded }
    }
    const ltrT = await read(ltr)
    const rtlT = await read(rtl)
    ltr.remove()
    rtl.remove()
    return { ltrT, rtlT }
  })
  const rest = (t: string): boolean => t === 'none' || t === 'matrix(1, 0, 0, 1, 0, 0)'
  expect(r.ltrT.collapsed, 'LTR 收起 chevron 有旋转').not.toBe('none')
  expect(r.ltrT.collapsed, 'RTL 收起 chevron 与 LTR 指向相反').not.toBe(r.rtlT.collapsed)
  expect(r.rtlT.collapsed, 'RTL 收起态有旋转').not.toBe('none')
  expect(rest(r.ltrT.expanded), 'LTR 展开回正').toBe(true)
  expect(rest(r.rtlT.expanded), 'RTL 展开回正').toBe(true)
})

test('sidenav 嵌套/禁用/外链 demo：aria 契约与禁用拦截', async ({ page }) => {
  await page.goto(PAGE, { waitUntil: 'domcontentloaded' })
  await upSidenav(page, '#sidenav-nested')
  const r = await page.evaluate(async () => {
    const el = document.querySelector('#sidenav-nested') as HTMLElement
    const disabled = [...el.querySelectorAll('a.oas-sidenav-link')].find(
      (a) => a.getAttribute('data-value') === 'level-3-x',
    )!
    const evt = new MouseEvent('click', { bubbles: true, cancelable: true })
    disabled.dispatchEvent(evt)
    const ext = [...el.querySelectorAll('a.oas-sidenav-link')].find((a) => a.getAttribute('data-value') === 'ext')!
    return {
      disabledAttrs: {
        aria: disabled.getAttribute('aria-disabled'),
        tabindex: disabled.getAttribute('tabindex'),
        prevented: evt.defaultPrevented,
      },
      extAttrs: { target: ext.getAttribute('target'), rel: ext.getAttribute('rel') },
      active: el.querySelector('a[aria-current="page"]')?.getAttribute('data-value'),
      noMenuRole: el.querySelector('[role="menu"], [role="menuitem"]') === null,
    }
  })
  expect(r.disabledAttrs).toEqual({ aria: 'true', tabindex: '-1', prevented: true })
  expect(r.extAttrs).toEqual({ target: '_blank', rel: 'noopener noreferrer' })
  expect(r.active).toBe('level-3-a')
  expect(r.noMenuRole, '无 role=menu/menuitem 语义（导航链接树不是菜单）').toBe(true)
})

test('sidenav 默认皮肤：无竖向导轨线 + 胶囊内左侧短指示条 + 纯文字组对齐 + 分组呼吸间距', async ({ page }) => {
  await page.goto(PAGE, { waitUntil: 'domcontentloaded' })
  await upSidenav(page, '#sidenav-ssr')
  const r = await page.evaluate(() => {
    const el = document.querySelector('#sidenav-ssr') as HTMLElement
    const active = el.querySelector('a[aria-current="page"]') as HTMLElement
    const plainLink = [...el.querySelectorAll('a.oas-sidenav-link')].find(
      (a) => !a.hasAttribute('aria-current'),
    ) as HTMLElement
    const sublist = active.closest('.oas-sidenav-sublist') as HTMLElement
    const list = el.querySelector('.oas-sidenav-list') as HTMLElement
    const linkRect = active.getBoundingClientRect()
    const before = getComputedStyle(active, '::before')
    const leftRaw = before.left && before.left !== 'auto' ? before.left : before.getPropertyValue('inset-inline-start')
    const left = Number.parseFloat(leftRaw)
    const width = Number.parseFloat(before.width)
    const height = Number.parseFloat(before.height)
    // 纯文字分组（demo 里「组件」组无图标）：组名与子列表几何
    const plainGroupBtn = el.querySelector('#sidenav-ssr-btn-1') as HTMLElement
    const plainGroupLabel = plainGroupBtn.querySelector('.oas-sidenav-group-label') as HTMLElement
    const plainSublist = el.querySelector('#sidenav-ssr-panel-1 .oas-sidenav-sublist') as HTMLElement
    const btnRect = plainGroupBtn.getBoundingClientRect()
    return {
      barCenter: linkRect.left + left + width / 2,
      linkLeft: linkRect.left,
      barLeftOffset: left,
      barWidth: width,
      barHeight: height,
      barContent: before.content,
      barBg: before.backgroundColor,
      subBorderInlineStart: getComputedStyle(sublist).borderInlineStartWidth,
      subBorderLeft: getComputedStyle(sublist).borderLeftWidth,
      activePaddingLeft: getComputedStyle(active).paddingLeft,
      plainPaddingLeft: getComputedStyle(plainLink).paddingLeft,
      activeMinHeight: Number.parseFloat(getComputedStyle(active).minHeight),
      activeHeight: linkRect.height,
      sectionGap: getComputedStyle(list).rowGap,
      groupIconCount: el.querySelectorAll('.oas-sidenav-group-icon').length,
      textGroupLabelOffset: plainGroupLabel.getBoundingClientRect().left - btnRect.left,
      textGroupIndentOffset: plainSublist.getBoundingClientRect().left - btnRect.left,
    }
  })
  // 胶囊内左侧短指示条：位于链接盒子内部左缘（文字起点 10px 之前），不碰文字
  expect(r.barContent, '当前页链接 ::before 指示条存在').not.toBe('none')
  expect(r.barWidth, '指示条宽 3px').toBe(3)
  expect(r.barHeight, '指示条高 14px').toBe(14)
  expect(r.barBg, '指示条有可见底色').not.toBe('rgba(0, 0, 0, 0)')
  expect(r.barLeftOffset, '指示条起点不越出链接左缘').toBeGreaterThanOrEqual(0)
  expect(
    r.linkLeft <= r.barCenter && r.barCenter < r.linkLeft + 10,
    '指示条中心位于链接胶囊内左缘 10px 范围内（与文字起点不重叠）',
  ).toBe(true)
  // 子列表无竖向导轨线
  expect(r.subBorderInlineStart, '子列表无逻辑起点边框（去竖向导轨线）').toBe('0px')
  expect(r.subBorderLeft, '子列表无左边框').toBe('0px')
  // 选中态不改变文字位置：选中与普通链接 padding-inline 同为 10px
  expect(r.activePaddingLeft).toBe('10px')
  expect(r.plainPaddingLeft).toBe('10px')
  // 链接行盒模型：min-height 32px（border-box）
  expect(r.activeMinHeight).toBe(32)
  expect(r.activeHeight).toBeGreaterThanOrEqual(32)
  // 顶层分组之间呼吸间距 10px
  expect(r.sectionGap).toBe('10px')
  // 纯文字分组：无图标不输出图标槽位；组名距按钮左 8px；子列表缩进 16px（链接文字 26px，比组名右进 18px）
  expect(r.groupIconCount, '仅带图标的分组输出 group-icon 槽位').toBe(1)
  expect(r.textGroupLabelOffset).toBeCloseTo(8, 0)
  expect(r.textGroupIndentOffset).toBeCloseTo(16, 0)
  // 收起面板高度为 0 由「sidenav 分组开合」用例覆盖（沿用同一断言，不重复加）
})

test('sidenav tree-lines：动态开关即时生效（默认 0px → 1px）、节点身份不变、收起无残留、RTL 镜像', async ({ page }) => {
  await page.goto(PAGE, { waitUntil: 'domcontentloaded' })
  await upSidenav(page, '#sidenav-ssr')
  // 默认（未设属性）展开态子列表无连接线
  const initial = await page.evaluate(() => {
    const el = document.querySelector('#sidenav-ssr') as HTMLElement
    const sublist = el.querySelector('.oas-sidenav-sublist') as HTMLElement
    return {
      hasAttr: el.hasAttribute('tree-lines'),
      width: getComputedStyle(sublist).borderInlineStartWidth,
    }
  })
  expect(initial.hasAttr, '默认无 tree-lines 属性').toBe(false)
  expect(initial.width, '默认子列表无连接线（0px）').toBe('0px')

  // 动态创建（LTR）：toggleAttribute 即时生效，链接节点引用不变；收起后面板高度 0（无残留线头）
  const ltr = await page.evaluate(async () => {
    const items = JSON.stringify([
      {
        label: '组',
        children: [
          { label: '页一', value: 'p1', href: '#p1' },
          { label: '页二', value: 'p2', href: '#p2' },
        ],
      },
    ])
    const el = document.createElement('oas-sidenav') as HTMLElement
    el.id = 'sidenav-treelines-ltr'
    el.setAttribute('items', items)
    el.setAttribute('expanded', '["group-0"]')
    document.body.appendChild(el)
    await new Promise((res) => setTimeout(res, 60))
    const sublist = el.querySelector('.oas-sidenav-sublist') as HTMLElement
    const link = el.querySelector('a.oas-sidenav-link') as HTMLElement
    const before = getComputedStyle(sublist).borderInlineStartWidth
    el.toggleAttribute('tree-lines', true)
    const after = getComputedStyle(sublist).borderInlineStartWidth
    const afterLeft = getComputedStyle(sublist).borderLeftWidth
    const afterRight = getComputedStyle(sublist).borderRightWidth
    const sameLink = el.querySelector('a.oas-sidenav-link') === link
    const btn = el.querySelector('button.oas-sidenav-group-btn') as HTMLButtonElement
    const panel = btn.nextElementSibling as HTMLElement
    btn.click()
    await new Promise((res) => setTimeout(res, 450))
    const collapsedHeight = panel.querySelector('ul')!.getBoundingClientRect().height
    el.remove()
    return { before, after, afterLeft, afterRight, sameLink, collapsedHeight }
  })
  expect(ltr.before, '开启前 0px').toBe('0px')
  expect(ltr.after, '开启后 1px（不刷新即时生效）').toBe('1px')
  expect(ltr.afterLeft, 'LTR 连接线在左缘').toBe('1px')
  expect(ltr.afterRight).toBe('0px')
  expect(ltr.sameLink, '纯样式开关不重建链接节点').toBe(true)
  expect(ltr.collapsedHeight, '开启后收起面板高度归 0（连接线随 overflow 收拢无残留）').toBe(0)

  // RTL 镜像：连接线在右缘
  const rtl = await page.evaluate(async () => {
    const items = JSON.stringify([{ label: '组', children: [{ label: '页', value: 'p', href: '#p' }] }])
    const el = document.createElement('oas-sidenav') as HTMLElement
    el.id = 'sidenav-treelines-rtl'
    el.setAttribute('dir', 'rtl')
    el.setAttribute('items', items)
    el.setAttribute('expanded', '["group-0"]')
    el.toggleAttribute('tree-lines', true)
    document.body.appendChild(el)
    await new Promise((res) => setTimeout(res, 60))
    const sublist = el.querySelector('.oas-sidenav-sublist') as HTMLElement
    const out = {
      left: getComputedStyle(sublist).borderLeftWidth,
      right: getComputedStyle(sublist).borderRightWidth,
    }
    el.remove()
    return out
  })
  expect(rtl.right, 'RTL 连接线镜像到右缘').toBe('1px')
  expect(rtl.left, 'RTL 左缘无线').toBe('0px')
})

test('sidenav 暗色主题：demo 块跟随暗色 + 组件 token 自适应（无裸黑残留）', async ({ page }) => {
  await page.goto(PAGE, { waitUntil: 'domcontentloaded' })
  await upSidenav(page, '#sidenav-ssr')
  await page.evaluate(() => document.documentElement.classList.add('dark'))
  await expect
    .poll(() => page.evaluate(() => getComputedStyle(document.querySelector('.demo-block__body')!).backgroundColor))
    .toBe('rgb(24, 24, 27)')
  const r = await page.evaluate(() => {
    const el = document.querySelector('#sidenav-ssr') as HTMLElement
    const link = el.querySelector('a.oas-sidenav-link') as HTMLElement
    const active = el.querySelector('a[aria-current="page"]') as HTMLElement
    return {
      linkColor: getComputedStyle(link).color,
      activeColor: getComputedStyle(active).color,
    }
  })
  // token 驱动：暗色下链接色为暗色档次级文字色（非裸黑），当前页为 primary 档（与普通链接可区分）
  expect(r.linkColor).not.toBe('rgb(0, 0, 0)')
  expect(r.activeColor, '暗色当前页仍高亮（primary 档文字）').not.toBe(r.linkColor)
  expect(r.activeColor).not.toBe('rgb(0, 0, 0)')
})
