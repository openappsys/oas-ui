// 复核回归：跨组件/全局场景——历史缺陷固化断言。

import { test, expect } from '@playwright/test'
import { up, waitForHydration } from './helpers'

test('docs chrome：语言入口/侧栏条目保留原生 reset（无 UA 边框/段落外边距）', async ({ browser }) => {
  // 桌面 ≥48rem：默认语言 flyout 已被分段切换器接替（隐藏），但切换器与侧栏仍依赖
  // Preflight 宿主 reset（oas-* 排除后的原生元素样式）
  const ctx = await browser.newContext({ viewport: { width: 1126, height: 800 } })
  const page = await ctx.newPage()
  await page.goto('/guide/getting-started', { waitUntil: 'networkidle' })
  await expect(page.locator('.VPNavBarTranslations'), '桌面默认语言下拉应隐藏（切换器接替）').toBeHidden()
  await expect(page.locator('.oas-locale-switch'), '分段切换器应可见').toBeVisible()
  await expect(
    page.locator('.VPSidebar a[href="/guide/getting-started"]'),
    '侧栏条目选择器须命中（否则下方高度断言恒真）',
  ).toBeAttached()
  const r = await page.evaluate(() => {
    const item = document.querySelector<HTMLElement>('.VPSidebar a[href="/guide/getting-started"]')
    const text = item?.querySelector<HTMLElement>('.text')
    return {
      itemHeight: item?.getBoundingClientRect().height ?? 0,
      textMargin: text ? getComputedStyle(text).margin : '',
    }
  })
  expect(r.itemHeight, '侧栏条目应紧凑，不应被 p 默认 margin 撑到 60px').toBeLessThan(40)
  expect(r.textMargin, '侧栏 p.text 外边距应归零').toBe('0px')
  await ctx.close()

  // 移动端：汉堡菜单内仍是原生 <button>（.VPNavScreenTranslations .title），同一份 reset 继续守护
  const ctxMob = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const pMob = await ctxMob.newPage()
  await pMob.goto('/guide/getting-started', { waitUntil: 'networkidle' })
  await pMob.locator('.VPNavBarHamburger').click()
  await expect(pMob.locator('.VPNavScreenTranslations')).toBeVisible()
  const mobBorder = await pMob.evaluate(() => {
    const btn = document.querySelector<HTMLElement>('.VPNavScreenTranslations .title')
    return btn ? getComputedStyle(btn).borderTopWidth : ''
  })
  expect(mobBorder, '移动菜单语言按钮不应出现 UA 2px outset').toBe('0px')
  await ctxMob.close()
})

test('硬隐私模式（storage 禁用）：横幅静默不出现、切换器可用、无空让位残留', async ({ browser }) => {
  // localStorage 读写抛异常（「阻止所有 Cookie」类硬隐私配置）：全部语言触点（head 脚本 /
  // LangHint / LocaleSwitch / Layout watcher）都必须静默降级——横幅不出现、页面不崩、
  // 切换器照常跳转、预测让位类无残留。注意：VitePress 框架自身的外观持久化读取在此场景
  // 会抛 SecurityError（上游行为，非本项目代码），故本用例不断言 console 干净。
  const ctx = await browser.newContext({ locale: 'en-US' })
  await ctx.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('Access denied for this document', 'SecurityError')
      },
      configurable: true,
    })
  })
  const p = await ctx.newPage()
  const pageErrors: string[] = []
  p.on('pageerror', (e) => pageErrors.push(String(e)))
  await p.goto('/guide/getting-started', { waitUntil: 'domcontentloaded' })
  // 页面本身正常渲染（不受语言层影响）
  await expect(p.locator('.vp-doc h1').first()).toBeVisible({ timeout: 15000 })
  // 提示丸静默不出现（visible=false → v-if 移除节点）
  await expect(p.locator('oas-snackbar[group="lang-hint"]')).toHaveCount(0)
  // 已删除的预测让位类不得复活（提示丸改覆盖式浮层后该机制已移除）
  expect(await p.evaluate(() => document.documentElement.classList.contains('oas-lang-hint-predict'))).toBe(false)
  // 切换器可用：点击跳对应英文页（偏好写入静默失败，导航不受影响）
  await expect(p.locator('.oas-locale-switch')).toBeVisible()
  await p.locator('.oas-locale-switch a[lang="en"]').click()
  await expect.poll(() => new URL(p.url()).pathname, { timeout: 15000 }).toBe('/en/guide/getting-started')
  // 未捕获异常只允许来自框架 bundle（ Appearance 持久化，上游行为）；断言没有指向
  // 本项目 head 内联脚本/组件的页面级异常（head 脚本与组件都在 try/catch 内）
  expect(pageErrors.filter((e) => e.includes('oas-lang')).length, '语言层不得产生未捕获异常').toBe(0)
  await ctx.close()
})

test('demo 事件反馈（点击 button 弹出 message）', async ({ page }) => {
  await page.goto('/components/button.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-button')
  await page.waitForFunction(() => typeof (window as any).message !== 'undefined', null, {
    timeout: 10000,
  })
  await page.locator('.demo-block', { hasText: '点击事件' }).locator('.demo-block__body oas-button').click()
  await page.waitForFunction(() => document.querySelectorAll('oas-message').length > 0, null, {
    timeout: 5000,
  })
  const message = await page.evaluate(() => {
    const first = document.querySelector('oas-message')
    return { count: document.querySelectorAll('oas-message').length, text: first?.textContent?.trim() ?? '' }
  })
  expect(message.count, '点击后应恰好出现一条 message').toBe(1)
  expect(message.text, 'message 文案应来自 oas-click 事件').toContain('oas-click')
})

test('size 五档：button/tag/switch 在 demo 中渲染对应 size class（不静默吞值）', async ({ page }) => {
  const SIZES = ['xs', 'small', 'medium', 'large', 'xl']
  // button：shadow button 应带对应 size class
  await page.goto('/components/button.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-button')
  const buttonSizes = await page.evaluate((list) => {
    return list.map((s) => {
      const el = document.querySelector(`oas-button[size="${s}"]`)
      return el?.shadowRoot?.querySelector('button')?.classList.contains(s) ?? false
    })
  }, SIZES)
  expect(buttonSizes).toEqual([true, true, true, true, true])

  // tag：.tag 应带对应 size class
  await page.goto('/components/tag.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-tag')
  const tagSizes = await page.evaluate((list) => {
    return list.map((s) => {
      const el = document.querySelector(`oas-tag[size="${s}"]`)
      return el?.shadowRoot?.querySelector('.tag')?.classList.contains(s) ?? false
    })
  }, SIZES)
  expect(tagSizes).toEqual([true, true, true, true, true])

  // switch：shadow button className 应等于对应 size（白名单修复：不再吞掉 xs/xl）
  await page.goto('/components/switch.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-switch')
  const switchSizes = await page.evaluate((list) => {
    return list.map((s) => {
      const el = document.querySelector(`oas-switch[size="${s}"]`)
      return el?.shadowRoot?.querySelector('button')?.className ?? null
    })
  }, SIZES)
  expect(switchSizes).toEqual(['xs', 'small', 'medium', 'large', 'xl'])
})

test('DemoBlock 示例代码：连排闭合标签逐行拆分（</svg></oas-icon> 不挤一行）', async ({ page }) => {
  // 曾现 bug：formatHtml 的「闭合标签间换行」正则把下一个闭合标签的 `</` 消费掉，
  // `</path></svg></oas-icon>` 连排时第二次匹配失败 → duotone demo 代码里 </svg></oas-icon>
  // 挤一行且其后缩进全乱（canvas demo 闭合标签前是文本不受影响，所以表现正常）。
  // 修复：正则尾部 `</` 改前瞻不消费。此处锁定「连排闭合标签必须拆行 + 顶层标签不缩进」。
  await page.goto('/components/icon.html', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.demo-block', { state: 'attached' })
  // 折叠钮点击走 Vue 监听：须等 SSR hydration 信号再交互，否则事件静默丢失
  await waitForHydration(page)
  const block = page.locator('.demo-block', { hasText: 'duotone 双色' }).first()
  await block.locator('.demo-block__toggle').click()
  // oas-code shadow 首个 <code> 是隐藏的 inline 元素，必须按 part 定位真正的代码容器
  const code = block.locator('.demo-block__code [part="code-inner"]').first()
  // 点击后异步高亮，自动重试等待非空
  await expect(code).not.toBeEmpty()
  const text = await code.innerText()
  expect(text, '连排闭合标签不允许挤一行').not.toContain('</svg></oas-icon>')
  expect(text).toContain('</svg>\n</oas-icon>')
  // 顶层 oas-icon 之间换行且不缩进（depth 归零）
  expect(text).toMatch(/<\/oas-icon>\n<oas-icon/)
  // 空元素保持一行（canvas demo 的 <oas-icon ...></oas-icon> 不被拆）
  const canvasBlock = page.locator('.demo-block', { hasText: 'canvas 占位框模式' }).first()
  await canvasBlock.locator('.demo-block__toggle').click()
  const canvasCode = canvasBlock.locator('.demo-block__code [part="code-inner"]').first()
  await expect(canvasCode).not.toBeEmpty()
  const canvasText = await canvasCode.innerText()
  expect(canvasText).toContain('<oas-icon name="check" canvas="fixed" color="var(--oas-color-primary)"></oas-icon>')
})

test('展示型组件字号继承：A 类跟随外层 font-size、B 类大数字默认固定且组件级变量可覆盖', async ({ page }) => {
  // 设计决策（通用做法，详见组件 :host 注释）：
  //   A 类展示文本（gradient-text/comment/equation/log/timeline/breadcrumb/descriptions-item）
  //     :host font-size = var(--组件级变量, inherit) → 跟随外层；code 特例 0.875em 略缩
  //   B 类大数字（statistic/countdown/number-animation）
  //     :host font-size = var(--组件级变量, var(--全局lg)) → 默认固定 16px（语义同 h1），
  //     组件级变量（--oas-statistic-font 等）显式覆盖
  // 曾现 bug：首页统计条外层 font-size:32px 对 oas-statistic 无效（:host 显式全局 token 阻断继承）
  await page.goto('/components/statistic.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-statistic')
  const r = await page.evaluate(() => {
    const wrap = document.createElement('div')
    wrap.style.fontSize = '32px'
    wrap.innerHTML = `
      <oas-statistic value="42"></oas-statistic>
      <oas-countdown value="60000"></oas-countdown>
      <oas-number-animation value="42"></oas-number-animation>
      <oas-gradient-text>g</oas-gradient-text>
      <oas-comment author="a" content="c"></oas-comment>
      <oas-equation code="x"></oas-equation>
      <oas-log></oas-log>
      <oas-timeline></oas-timeline>
      <oas-breadcrumb items='[{"label":"a"}]'></oas-breadcrumb>
      <oas-descriptions><oas-descriptions-item label="l">v</oas-descriptions-item></oas-descriptions>
      <oas-code code="x"></oas-code>
    `
    document.body.append(wrap)
    const fs = (sel: string, inner?: string) => {
      const el = wrap.querySelector(sel)!
      if (!inner) return getComputedStyle(el).fontSize
      return getComputedStyle(el.shadowRoot!.querySelector(inner)!).fontSize
    }
    const out: Record<string, string> = {
      statistic: fs('oas-statistic'),
      countdown: fs('oas-countdown'),
      numberAnimation: fs('oas-number-animation'),
      gradientText: fs('oas-gradient-text'),
      comment: fs('oas-comment'),
      commentTime: fs('oas-comment', '.time'),
      equation: fs('oas-equation'),
      log: fs('oas-log'),
      timeline: fs('oas-timeline'),
      breadcrumb: fs('oas-breadcrumb'),
      descriptionsItem: fs('oas-descriptions-item'),
      code: fs('oas-code'),
    }
    // B 类开口验证：组件级变量覆盖
    ;(wrap.querySelector('oas-statistic') as HTMLElement).style.setProperty('--oas-statistic-font', '40px')
    out.statisticOverride = getComputedStyle(wrap.querySelector('oas-statistic')!).fontSize
    wrap.remove()
    return out
  })
  // B 类：默认固定 lg(16px)，不随外层 32px；组件级变量开口生效
  expect(r.statistic, 'statistic 默认固定 16px').toBe('16px')
  expect(r.countdown, 'countdown 默认固定 16px').toBe('16px')
  expect(r.numberAnimation, 'number-animation 默认固定 16px').toBe('16px')
  expect(r.statisticOverride, '--oas-statistic-font 覆盖开口应生效').toBe('40px')
  // A 类：跟随外层 32px（code 0.875em = 28px）
  expect(r.gradientText).toBe('32px')
  expect(r.comment).toBe('32px')
  // em 舍入引擎差异（Chromium 27.424 / Firefox 27.4375）：比数值不比特异性字符串
  expect(parseFloat(r.commentTime ?? '0'), 'comment 次级文本 0.857em 比例跟随').toBeCloseTo(27.424, 1)
  expect(r.equation).toBe('32px')
  expect(r.log).toBe('32px')
  expect(r.timeline).toBe('32px')
  expect(r.breadcrumb).toBe('32px')
  expect(r.descriptionsItem).toBe('32px')
  expect(r.code, 'code 0.875em 略缩跟随').toBe('28px')
})

test('slider/input-number 受控写回：交互后宿主 value 属性同步（真实浏览器）', async ({ page }) => {
  // 集成反馈固化：曾单向受控不写回，宿主 getAttribute 永远初始值，集成方被迫缓存事件 detail
  await page.goto('/components/slider.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-slider[show-input]')
  const r = await page.evaluate(() => {
    const el = document.querySelector('oas-slider[show-input]')!
    const num = el.shadowRoot!.querySelector<HTMLInputElement>('[role="textbox"], input[type="number"]')
    return { before: el.getAttribute('value'), hasNum: !!num }
  })
  expect(r.before).toBe('40')
  // 真实交互：改数值输入框并提交（change 事件）
  const written = await page.evaluate(() => {
    const el = document.querySelector('oas-slider[show-input]')!
    const num = el.shadowRoot!.querySelector<HTMLInputElement>('input[type="number"]')
    if (!num) return null
    num.value = '60'
    num.dispatchEvent(new Event('change', { bubbles: true }))
    return el.getAttribute('value')
  })
  expect(written).toBe('60')
})

test('菜单家族 iconColor：menu/menubar/navigation-menu 图标固定颜色，缺省 currentColor 不回归', async ({ page }) => {
  await page.goto('/components/menu.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-menu')
  await page.evaluate(() => {
    const menu = document.createElement('oas-menu')
    menu.setAttribute(
      'items',
      JSON.stringify([
        { label: '着色', value: 'a', icon: 'star', iconColor: '#f50' },
        { label: '缺省', value: 'b', icon: 'gear' },
      ]),
    )
    document.body.appendChild(menu)
  })
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll('oas-menu')].some(
        (m) => m.getAttribute('value') === null && m.shadowRoot?.querySelector('.icon svg path'),
      ),
    undefined,
    { timeout: 5000 },
  )
  const menuColored = await page.evaluate(() => {
    const menus = [...document.querySelectorAll('oas-menu')]
    const el = menus[menus.length - 1]!
    const icons = [...el.shadowRoot!.querySelectorAll('.icon svg')]
    const read = (svg: Element) => ({
      outer: svg.getAttribute('stroke'),
      path: svg.querySelector('path')?.getAttribute('stroke') ?? null,
    })
    return { colored: read(icons[0]!), plain: read(icons[1]!) }
  })
  expect(menuColored.colored).toEqual({ outer: '#f50', path: '#f50' })
  expect(menuColored.plain).toEqual({ outer: 'currentColor', path: 'currentColor' })

  await page.goto('/components/menubar.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-menubar')
  await page.evaluate(() => {
    const bar = document.createElement('oas-menubar')
    bar.setAttribute(
      'items',
      JSON.stringify([
        {
          label: '文件',
          value: 'file',
          icon: 'gear',
          iconColor: '#f50',
          children: [{ label: '新建', value: 'new', icon: 'plus' }],
        },
      ]),
    )
    document.body.appendChild(bar)
  })
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll('oas-menubar')].some((m) =>
        m.shadowRoot?.querySelector('.top-item .icon svg path'),
      ),
    undefined,
    { timeout: 5000 },
  )
  const barResult = await page.evaluate(() => {
    const el = [...document.querySelectorAll('oas-menubar')][[...document.querySelectorAll('oas-menubar')].length - 1]!
    const root = el.shadowRoot!
    const read = (svg: Element) => ({
      outer: svg.getAttribute('stroke'),
      path: svg.querySelector('path')?.getAttribute('stroke') ?? null,
    })
    return {
      top: read(root.querySelector('.top-item .icon svg')!),
      sub: read(root.querySelector('[part="item"] .icon svg')!),
    }
  })
  expect(barResult.top).toEqual({ outer: '#f50', path: '#f50' })
  expect(barResult.sub).toEqual({ outer: 'currentColor', path: 'currentColor' })

  await page.goto('/components/navigation-menu.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-navigation-menu')
  await page.evaluate(() => {
    const nav = document.createElement('oas-navigation-menu')
    nav.setAttribute('delay-duration', '0')
    nav.setAttribute('value', 'products')
    nav.setAttribute(
      'items',
      JSON.stringify([
        {
          label: '产品',
          value: 'products',
          children: [
            {
              label: '组件',
              value: 'components',
              href: '/components',
              icon: 'star',
              iconColor: '#f50',
            },
            { label: '文档', value: 'docs', href: '/docs', icon: 'user' },
          ],
        },
      ]),
    )
    document.body.appendChild(nav)
  })
  // 默认 portal 开态面板节点在 .oas-portal-navigation-menu 宿主 shadow（按 owner 反查），
  // 与原位 nav.shadowRoot 双位置兼容（本用例受控 value 打开，走默认 portal 路径）
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll('oas-navigation-menu')].some((m) => {
        const own = m.shadowRoot?.querySelector('.card .icon svg path')
        if (own) return true
        const host = [...document.querySelectorAll('.oas-portal-navigation-menu')].find(
          (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === m,
        )
        return !!host?.shadowRoot?.querySelector('.card .icon svg path')
      }),
    undefined,
    { timeout: 5000 },
  )
  const navResult = await page.evaluate(() => {
    const all = [...document.querySelectorAll('oas-navigation-menu')]
    const el = all[all.length - 1]!
    const host = [...document.querySelectorAll('.oas-portal-navigation-menu')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
    )
    const root = host?.shadowRoot ?? el.shadowRoot!
    const icons = [...root.querySelectorAll('.card .icon svg')]
    const read = (svg: Element) => ({
      outer: svg.getAttribute('stroke'),
      path: svg.querySelector('path')?.getAttribute('stroke') ?? null,
    })
    return { colored: read(icons[0]!), plain: read(icons[1]!) }
  })
  expect(navResult.colored).toEqual({ outer: '#f50', path: '#f50' })
  expect(navResult.plain).toEqual({ outer: 'currentColor', path: 'currentColor' })
})

test('menubar/navigation-menu/sidebar 粗指针触控目标 ≥48px xl 档（pointer:coarse 设备模拟）', async ({ browser }) => {
  // 三页连跳 + sidebar 大页加载，总时长易超默认 test timeout——test.slow() 三倍放宽
  test.slow()
  // 模板方反馈：窄屏 ☰ 弹出菜单顶级项 52×32px，粗指针设备不达标（目标 ≥44px）
  // 库侧治本：三组件 STYLE 内 @media (pointer: coarse) 触控基线；模板临时 ::part 补丁可移除
  // 移动设备模拟（isMobile+hasTouch → DevTools 设备仿真把 pointer 翻为 coarse）
  const context = await browser.newContext({
    viewport: { width: 760, height: 700 },
    isMobile: true,
    hasTouch: true,
  })
  const page = await context.newPage()
  const coarse = await page.evaluate(() => matchMedia('(pointer: coarse)').matches)
  expect(coarse, '设备模拟应使 pointer:coarse 命中').toBe(true)
  const r: Record<string, number> = {}
  await page.goto('/components/menubar.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-menubar')
  r.menubarTop = await page.evaluate(() => {
    const t = document.querySelector('oas-menubar')!.shadowRoot!.querySelector('[part="top-item"]') as HTMLElement
    return Math.round(t.getBoundingClientRect().height)
  })
  await page.goto('/components/navigation-menu.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-navigation-menu')
  r.navTop = await page.evaluate(() => {
    const t = document
      .querySelector('oas-navigation-menu')!
      .shadowRoot!.querySelector('[part="top-item"]') as HTMLElement
    return Math.round(t.getBoundingClientRect().height)
  })
  // sidebar（.item 桌面 lg 40 → coarse xl 48，.item.sub 子项同类名一并覆盖）
  // 该页用独立 page 直接打开：coarse 模拟下同 page 第三次跨页 goto 偶发不换页（Chromium/vitepress
  // 交互层问题，量测语义与到达方式无关），独立 page 稳定且加载更快
  const sidebarPage = await context.newPage()
  await sidebarPage.goto('/components/sidebar.html', { waitUntil: 'domcontentloaded' })
  await sidebarPage.waitForSelector('oas-sidebar', { state: 'attached', timeout: 45000 })
  await sidebarPage.waitForFunction(
    () => {
      const s = document.querySelector('oas-sidebar')
      return s != null && s.shadowRoot != null
    },
    { timeout: 15000 },
  )
  // 侧栏 rail 渲染完成的真实信号：菜单项已渲染且量到非零高度（即读取条件本身）
  await expect
    .poll(() =>
      sidebarPage.evaluate(() =>
        [...document.querySelectorAll('oas-sidebar')]
          .flatMap((s) => [...(s.shadowRoot?.querySelectorAll('.item') ?? [])])
          .some((i) => Math.round(i.getBoundingClientRect().height) > 0),
      ),
    )
    .toBe(true)
  r.sidebarItem = await sidebarPage.evaluate(() => {
    const items = [...document.querySelectorAll('oas-sidebar')]
      .flatMap((s) => [...(s.shadowRoot?.querySelectorAll('.item') ?? [])])
      .map((i) => Math.round(i.getBoundingClientRect().height))
      .filter((h) => h > 0)
    return items.length ? Math.max(...items) : 0
  })
  expect(r.sidebarItem, 'sidebar 菜单项粗指针高度应 ≥48（有布局实例）').toBeGreaterThanOrEqual(48)
  await context.close()
  expect(r.menubarTop, `menubar 顶级项粗指针高度应 ≥48（实测 ${r.menubarTop}）`).toBeGreaterThanOrEqual(48)
  expect(r.navTop, `navigation-menu 顶级项粗指针高度应 ≥48（实测 ${r.navTop}）`).toBeGreaterThanOrEqual(48)
  expect(r.sidebarItem, `sidebar 菜单项粗指针高度应 ≥48（实测 ${r.sidebarItem}）`).toBeGreaterThanOrEqual(48)
})

// 移动端专项：视口/指针形态变化（窗口缩放/设备仿真/横竖屏）时，浮层组件重判定移动/PC 形态（不强刷）
test('浮层组件视口切换：PC↔窄视口不刷新即重判定移动形态', async ({ page }) => {
  const pages = ['select', 'date-picker', 'cascader', 'tree-select', 'time-picker', 'combobox']
  for (const name of pages) {
    const tag = `oas-${name}`
    // PC 起步（宽视口，fine pointer——无触摸模拟）
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto(`/components/${name}.html`, { waitUntil: 'domcontentloaded' })
    await up(page, tag)
    const host = page.locator(tag).first()
    // PC（宽视口）：不带 data-mobile-sheet
    await expect(host, `${tag} PC 宽视口不应带 data-mobile-sheet`).not.toHaveAttribute('data-mobile-sheet')
    // 缩到窄视口（不刷新）→ 应变移动形态
    await page.setViewportSize({ width: 375, height: 667 })
    await expect(host, `${tag} 缩窄后应带 data-mobile-sheet`).toHaveAttribute('data-mobile-sheet', '')
    // 拉宽回 PC（不刷新）→ 应回落
    await page.setViewportSize({ width: 1280, height: 800 })
    await expect(host, `${tag} 拉宽后应回落 PC（去掉 data-mobile-sheet）`).not.toHaveAttribute('data-mobile-sheet')
  }
})

// 组合回归：badge 默认插槽内嵌 oas-spin（「徽标内含加载圈」组合能力）
test('badge × spin 组合：默认插槽内嵌 oas-spin 保持角标定位与 spin 渲染', async ({ page }) => {
  await page.goto('/components/badge.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-badge')
  const r = await page.evaluate(async () => {
    const badge = document.createElement('oas-badge')
    badge.setAttribute('value', '3')
    const spin = document.createElement('oas-spin')
    spin.setAttribute('size', 'medium')
    badge.appendChild(spin)
    document.body.appendChild(badge)
    await new Promise((res) => setTimeout(res, 120))
    const badgeEl = badge.shadowRoot!.querySelector<HTMLElement>('.badge')!
    const spinIndicator = spin.shadowRoot!.querySelector('[part="indicator"]')
    const b = badgeEl.getBoundingClientRect()
    const s = spin.getBoundingClientRect()
    const out = {
      hidden: badgeEl.hidden,
      standalone: badgeEl.classList.contains('standalone'),
      text: badgeEl.textContent,
      hasSpinIndicator: !!spinIndicator,
      // 角标位于内容右上角：角标中心应落在 spin 的右半区、上半区
      rightOfCenter: b.left + b.width / 2 > s.left + s.width / 2,
      aboveCenter: b.top + b.height / 2 < s.top + s.height / 2,
    }
    badge.remove()
    return out
  })
  expect(r.hidden, '有值徽标可见').toBe(false)
  expect(r.standalone, '默认插槽有内容时不回落 standalone').toBe(false)
  expect(r.text).toBe('3')
  expect(r.hasSpinIndicator, 'oas-spin 正常渲染指示器').toBe(true)
  expect(r.rightOfCenter, '角标位于内容右上角（水平）').toBe(true)
  expect(r.aboveCenter, '角标位于内容右上角（垂直）').toBe(true)
})

// 组合回归：empty 内容组合（illustration 插槽放头像组、默认插槽放输入框）
test('empty 组合：illustration 插槽头像组替换内置插画、默认插槽输入框覆盖描述', async ({ page }) => {
  await page.goto('/components/empty.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-empty')
  const r = await page.evaluate(async () => {
    const mk = () => {
      const el = document.createElement('oas-empty')
      el.setAttribute('title', 'T')
      return el
    }
    // 媒体插槽：avatar-group 替换内置插画
    const g = mk()
    const group = document.createElement('oas-avatar-group')
    group.setAttribute('slot', 'illustration')
    group.setAttribute('size', '32')
    for (const t of ['A', 'B', 'C']) {
      const a = document.createElement('oas-avatar')
      a.textContent = t
      group.appendChild(a)
    }
    g.appendChild(group)
    document.body.appendChild(g)
    // 默认插槽：input 覆盖描述文案
    const s = mk()
    const input = document.createElement('oas-input')
    input.setAttribute('placeholder', 'search')
    s.appendChild(input)
    document.body.appendChild(s)
    await new Promise((res) => setTimeout(res, 150))
    const gSlot = g.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="illustration"]')!
    const gIllu = g.shadowRoot!.querySelector<HTMLElement>('[part="illustration"]')!
    const sDesc = s.shadowRoot!.querySelector<HTMLElement>('[part="description"]')!
    const sSlot = s.shadowRoot!.querySelector<HTMLSlotElement>('slot:not([name])')!
    const out = {
      groupAssigned: gSlot.assignedNodes().length > 0,
      builtinHidden: gIllu.hidden,
      inputAssigned: sSlot.assignedNodes().length > 0,
      descHidden: sDesc.hidden,
    }
    g.remove()
    s.remove()
    return out
  })
  expect(r.groupAssigned, '头像组投影到 illustration 插槽').toBe(true)
  expect(r.builtinHidden, '插槽有内容时内置插画隐藏').toBe(true)
  expect(r.inputAssigned, '输入框投影到默认插槽').toBe(true)
  expect(r.descHidden, '默认插槽有内容时描述属性/内置文案隐藏').toBe(true)
})

// 跨 shadow aria-labelledby：idref 不跨 shadow 边界解析——宿主引用列表即使镜像给内层
// 控件，真实引擎可访问名计算也解析不到 light DOM 引用元素（name 为空 / 回退名）。
// 混合通道修复（shared/aria-named：ariaLabelledByElements 活引用 + 引用文本快照兜底）
// 后，在真实 Chromium AX 树里内层控件 name 必须等于引用文本。六组件逐一实测；
// menu/pagination/json-viewer 的 locale 回退名恒非空，「name 非空」证明不了修复——
// 必须断言「等于引用文本」才能证明引用通道真实生效而非走了回退名。
test('aria-labelledby 跨 shadow：真实 Chromium AX 树内层控件 name 等于引用文本（六组件）', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'CDP Accessibility 域仅 Chromium 实现')
  const cdp = await page.context().newCDPSession(page)

  // [组件标签, 注入页面, 内层控件 AX role, 唯一引用文本, 额外属性]
  // json-viewer 空 text 态会把 viewport role 降级为 group（空树不是 tree）——带数据保持 role=tree
  const CASES: Array<[string, string, string, string, Record<string, string>]> = [
    ['oas-checkbox', '/components/checkbox.html', 'checkbox', 'AX引用名·勾选', {}],
    ['oas-switch', '/components/switch.html', 'switch', 'AX引用名·开关', {}],
    ['oas-segmented', '/components/segmented.html', 'radiogroup', 'AX引用名·分段', {}],
    ['oas-menu', '/components/menu.html', 'menu', 'AX引用名·菜单', {}],
    ['oas-pagination', '/components/pagination.html', 'navigation', 'AX引用名·分页', {}],
    ['oas-json-viewer', '/components/json-viewer.html', 'tree', 'AX引用名·树', { text: '{"a":1}' }],
  ]

  for (const [tag, pageUrl, role, name, extraAttrs] of CASES) {
    await page.goto(pageUrl, { waitUntil: 'domcontentloaded' })
    await up(page, tag)
    await page.evaluate(
      ({ tag, name, extraAttrs }) => {
        const hint = document.createElement('span')
        hint.id = 'ax-labelledby-src'
        hint.textContent = name
        document.body.appendChild(hint)
        const host = document.createElement(tag)
        for (const [k, v] of Object.entries(extraAttrs)) host.setAttribute(k, v)
        host.setAttribute('aria-labelledby', 'ax-labelledby-src')
        document.body.appendChild(host)
      },
      { tag, name, extraAttrs },
    )
    await expect
      .poll(
        async () => {
          const tree = (await cdp.send('Accessibility.getFullAXTree', {})) as {
            nodes: Array<{ role?: { value?: unknown }; name?: { value?: unknown } }>
          }
          return tree.nodes.some((n) => n.role?.value === role && n.name?.value === name)
        },
        {
          timeout: 10000,
          message: `${tag} 内层控件（role=${role}）AX 树 name 应等于引用文本「${name}」（跨根引用不生效时为空/回退名）`,
        },
      )
      .toBe(true)
  }
})

test('首页桥接卡：href oas-card 内部链接与 body 不塌缩、桥接名横排', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', '首页桥接卡几何回归在 chromium 验证（任务口径）')
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-card.hcode-bridge')
  await expect(page.locator('oas-card.hcode-bridge'), '首页桥接卡应有 6 张').toHaveCount(6)
  await page.locator('oas-card.hcode-bridge').first().scrollIntoViewIfNeeded()
  // 等 shadow 内锚点包装与 body part 就位（oas-card 升级渲染完成后再量几何）
  await page.waitForFunction(
    () => !!document.querySelector('oas-card.hcode-bridge')?.shadowRoot?.querySelector('a.card-link [part="body"]'),
    null,
    { polling: 250 },
  )
  const m = await page.evaluate(() => {
    const host = document.querySelector<HTMLElement>('oas-card.hcode-bridge')
    const link = host?.shadowRoot?.querySelector<HTMLElement>('a.card-link')
    const body = host?.shadowRoot?.querySelector<HTMLElement>('[part="body"]')
    const nm = host?.querySelector<HTMLElement>('.hcode-bridge-nm')
    return {
      hostW: host?.getBoundingClientRect().width ?? 0,
      linkW: link?.getBoundingClientRect().width ?? 0,
      bodyW: body?.getBoundingClientRect().width ?? 0,
      nmW: nm?.getBoundingClientRect().width ?? 0,
    }
  })
  expect(m.hostW, '桥接卡宿主应有正常网格宽度（先排除选择器未命中）').toBeGreaterThan(100)
  expect(m.linkW, `a.card-link 宽度（${m.linkW}）应 ≥ 宿主宽 80%（${m.hostW * 0.8}）`).toBeGreaterThanOrEqual(
    m.hostW * 0.8,
  )
  expect(m.bodyW, `::part(body) 宽度（${m.bodyW}）应 ≥ 宿主宽 80%（${m.hostW * 0.8}）`).toBeGreaterThanOrEqual(
    m.hostW * 0.8,
  )
  expect(m.nmW, `桥接名 .hcode-bridge-nm 宽度（${m.nmW}）应 > 30px（不竖排）`).toBeGreaterThan(30)
})
