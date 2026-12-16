// 复核回归：config-provider 上下文跨 portal 断链修复 + portal 继承排版属性补全。
//
// 机制（修复前实证）：浮层 portal 把面板/slot 内容搬进 body 级宿主后，桥接子组件的物理
// DOM 链与原 config-provider 断开——injectDisabled / injectLocale / injectValue 沿当前物理
// 父链查找全部落空（全局禁用失效、文案不跟随 locale），桥接后动态新增的组件连 provider
// 订阅都挂不上（provider 属性变化不再触达）。修复：portal 挂载时登记「宿主 → owner」
// 上下文锚点，core findConfigProvider 在宿主处跳回 owner 原祖先链。
//
// 本 spec 在真实三引擎锁定「用户看到的感知」：
// 1. 注入跟随：provider disabled 动态加/删 → portal 内桥接按钮禁用态即时切换；
//    locale 动态切换 → portal 内桥接 select 的 placeholder 文案即时跟随；
//    非 portal 对照（bottom-sheet portal="off"）行为一致。
// 2. 排版继承：宿主局部 font-size/text-align/direction → popover 面板与 select 下拉面板
//    的 computed 样式全量跟随（inheritContext 全量属性转发）；select portal="off" 原位对照。

import { expect, test, type Page } from '@playwright/test'
import { up } from './helpers'

declare global {
  interface Window {
    __ovlHost: (el: Element | null | undefined) => HTMLElement | null
    __ovlRoot: (el: Element | null | undefined) => ShadowRoot | null
    __ovlLight: (el: Element | null | undefined) => Element | null
    __ovlInner: (scope: string, tag: string) => Element | null
  }
}

/** 页面就绪：en 语言包已注册（demo 脚本 setCpLocale 挂载晚于 registerLocale，即注册完成信号） */
async function pageReady(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/components/config-provider.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(
    () => typeof (window as unknown as Record<string, unknown>).setCpLocale === 'function',
    undefined,
    { timeout: 15000 },
  )
}

/** 组装 fixture：provider(disabled) 包裹 bottom-sheet（桥接按钮）+ popover append-to=body（内含 select）+ off 对照 */
async function mountFixture(page: Page): Promise<void> {
  await page.evaluate(() => {
    const provider = document.createElement('oas-config-provider')
    provider.id = 'ctx-provider'
    provider.setAttribute('disabled', '')

    // portal 组：bottom-sheet 默认 portal，open 时内容（按钮 + 裸文本）桥接进 .oas-portal-bottom-sheet
    const sheet = document.createElement('oas-bottom-sheet')
    sheet.id = 'ctx-sheet'
    const sheetBtn = document.createElement('oas-button')
    sheetBtn.id = 'ctx-sheet-btn'
    sheetBtn.textContent = '操作'
    sheet.append(sheetBtn, '底部说明文本')

    // popover append-to=body：content slot 内的 select 随面板桥接进 .oas-portal-popover
    const pop = document.createElement('oas-popover')
    pop.id = 'ctx-pop'
    pop.setAttribute('append-to', 'body')
    pop.setAttribute('title', '选择')
    pop.setAttribute('placement', 'bottom-start')
    const popTrigger = document.createElement('oas-button')
    popTrigger.id = 'ctx-pop-trigger'
    popTrigger.textContent = '打开选择器'
    pop.appendChild(popTrigger)
    const content = document.createElement('div')
    content.setAttribute('slot', 'content')
    const sel = document.createElement('oas-select')
    sel.id = 'ctx-select'
    sel.setAttribute(
      'options',
      JSON.stringify([
        { label: '甲', value: 'a' },
        { label: '乙', value: 'b' },
      ]),
    )
    content.appendChild(sel)
    pop.appendChild(content)

    // 非 portal 对照：portal="off" 的 bottom-sheet 原位（物理链直连 provider）
    const offSheet = document.createElement('oas-bottom-sheet')
    offSheet.id = 'ctx-sheet-off'
    offSheet.setAttribute('portal', 'off')
    const offBtn = document.createElement('oas-button')
    offBtn.id = 'ctx-off-btn'
    offBtn.textContent = '对照'
    offSheet.appendChild(offBtn)

    provider.append(sheet, pop, offSheet)
    document.body.appendChild(provider)
  })
  // 等 upgrade 完成（动态创建后首帧渲染）
  await up(page, '#ctx-sheet-btn')
  await up(page, '#ctx-sheet-off')
  await up(page, '#ctx-select')
}

/** 桥接按钮的原生 disabled（bottom-sheet portal 宿主 light DOM 内） */
async function bridgedBtnDisabled(page: Page, portal: boolean): Promise<boolean> {
  return page.evaluate((portaled) => {
    const btnId = portaled ? '#ctx-sheet-btn' : '#ctx-off-btn'
    const btn = (
      portaled
        ? document.querySelector<HTMLElement>('.oas-portal-bottom-sheet')?.querySelector(btnId)
        : document.querySelector<HTMLElement>(btnId)
    ) as (HTMLElement & { shadowRoot: ShadowRoot }) | null
    if (!btn) throw new Error('桥接按钮不存在: ' + btnId)
    return (btn.shadowRoot.querySelector('button') as HTMLButtonElement).disabled
  }, portal)
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.__ovlHost = (el) => {
      if (!el) return null
      const comp = el.tagName.toLowerCase().replace(/^oas-/, '')
      const cls = '.oas-portal-' + comp
      // fullscreenElement === owner 时宿主挂在 owner.shadowRoot 直接子级；其余在 document 树
      const inOwnShadow = el.shadowRoot?.querySelector<HTMLElement>(cls)
      if (
        inOwnShadow &&
        (inOwnShadow as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el
      ) {
        return inOwnShadow
      }
      return (
        [...document.querySelectorAll<HTMLElement>(cls)].find(
          (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
        ) ?? null
      )
    }
    window.__ovlRoot = (el) => (el ? (window.__ovlHost(el)?.shadowRoot ?? el.shadowRoot) : null)
    window.__ovlLight = (el) => (el ? (window.__ovlHost(el) ?? el) : null)
  })
})

test('provider disabled 动态加/删：portal 内桥接按钮禁用态即时跟随，非 portal 对照一致', async ({ page }) => {
  await pageReady(page)
  await mountFixture(page)

  // 打开两个 bottom-sheet（portal + off 对照）：内容桥接 / 原位
  await page.evaluate(() => {
    document.querySelector('#ctx-sheet')!.setAttribute('open', '')
    document.querySelector('#ctx-sheet-off')!.setAttribute('open', '')
  })
  await page.waitForSelector('.oas-portal-bottom-sheet', { state: 'attached' })
  await page.waitForFunction(
    () => {
      const host = document.querySelector('.oas-portal-bottom-sheet')
      return !!host && host.contains(document.querySelector('#ctx-sheet-btn'))
    },
    undefined,
    { timeout: 5000 },
  )

  // 注入禁用初始态：portal 内桥接按钮与非 portal 对照一致
  expect(await bridgedBtnDisabled(page, true), 'portal 内桥接按钮吃到全局禁用').toBe(true)
  expect(await bridgedBtnDisabled(page, false), '非 portal 对照按钮吃到全局禁用').toBe(true)

  // 动态删 disabled：portal 内（经锚点订阅通道）即时恢复
  await page.evaluate(() => document.querySelector('#ctx-provider')!.removeAttribute('disabled'))
  await page.waitForFunction(
    () => {
      const btn = document.querySelector<HTMLElement>('.oas-portal-bottom-sheet #ctx-sheet-btn') as
        | (HTMLElement & { shadowRoot: ShadowRoot })
        | null
      return !!btn && !(btn.shadowRoot.querySelector('button') as HTMLButtonElement).disabled
    },
    undefined,
    { timeout: 5000 },
  )
  expect(await bridgedBtnDisabled(page, false), '对照按钮同步恢复').toBe(false)

  // 动态加回 disabled：portal 内即时禁用
  await page.evaluate(() => document.querySelector('#ctx-provider')!.setAttribute('disabled', ''))
  await page.waitForFunction(
    () => {
      const btn = document.querySelector<HTMLElement>('.oas-portal-bottom-sheet #ctx-sheet-btn') as
        | (HTMLElement & { shadowRoot: ShadowRoot })
        | null
      return !!btn && (btn.shadowRoot.querySelector('button') as HTMLButtonElement).disabled
    },
    undefined,
    { timeout: 5000 },
  )
  expect(await bridgedBtnDisabled(page, false), '对照按钮同步禁用').toBe(true)
})

test('provider locale 动态切换：portal 内桥接 select 的 placeholder 文案即时跟随', async ({ page }) => {
  await pageReady(page)
  await mountFixture(page)

  // 打开 popover：content slot 的 select 随面板桥接进 .oas-portal-popover
  await page.evaluate(() => {
    document.querySelector('#ctx-pop')!.setAttribute('open', '')
  })
  await page.waitForSelector('.oas-portal-popover', { state: 'attached' })
  await page.waitForFunction(
    () => {
      const host = document.querySelector('.oas-portal-popover')
      return !!host && host.contains(document.querySelector('#ctx-select'))
    },
    undefined,
    { timeout: 5000 },
  )

  const placeholder = () =>
    page.evaluate(() => {
      const sel = document.querySelector<HTMLElement>('.oas-portal-popover #ctx-select') as
        | (HTMLElement & { shadowRoot: ShadowRoot })
        | null
      if (!sel) throw new Error('桥接 select 不存在')
      return sel.shadowRoot.querySelector<HTMLElement>('.placeholder')?.textContent ?? ''
    })

  // 初始（provider 无 locale）：全局默认 zh-CN
  await expect.poll(placeholder).toBe('请选择')

  // 动态切 en-US：桥接 select 的 placeholder 即时跟随（经锚点订阅 + t() 通道）
  await page.evaluate(() => document.querySelector('#ctx-provider')!.setAttribute('locale', 'en-US'))
  await expect.poll(placeholder, { timeout: 5000 }).toBe('Please select')

  // 切回：移除 locale 回落全局 zh-CN
  await page.evaluate(() => document.querySelector('#ctx-provider')!.removeAttribute('locale'))
  await expect.poll(placeholder, { timeout: 5000 }).toBe('请选择')
})

test('排版上下文跨 portal 继承：宿主 18px/right/rtl → popover 面板与 select 下拉面板 computed 全跟随', async ({
  page,
}) => {
  await pageReady(page)

  // 排版 fixture：宿主局部排版上下文
  // - popover(append-to=body) 内含桥接 select（slot 内容通道）
  // - 直属 wrapper 的 select（无 slot 中间层：下拉面板三值全量断言路径）
  await page.evaluate(() => {
    const wrap = document.createElement('div')
    wrap.id = 'ctx-typo-wrap'
    // z-index 抬过文档站侧栏/导航 chrome：fixture 落点不被页面级浮层拦截（真实点击 hit-test 需要）
    wrap.style.cssText =
      'position: fixed; top: 80px; left: 20px; z-index: 2000; font-size: 18px; text-align: right; direction: rtl;'

    const pop = document.createElement('oas-popover')
    pop.id = 'ctx-typo-pop'
    pop.setAttribute('append-to', 'body')
    pop.setAttribute('placement', 'bottom-start')
    const trigger = document.createElement('oas-button')
    trigger.id = 'ctx-typo-trigger'
    trigger.textContent = '排版'
    pop.appendChild(trigger)
    const content = document.createElement('div')
    content.setAttribute('slot', 'content')
    const sel = document.createElement('oas-select')
    sel.id = 'ctx-typo-select'
    sel.setAttribute(
      'options',
      JSON.stringify([
        { label: '甲', value: 'a' },
        { label: '乙', value: 'b' },
      ]),
    )
    content.appendChild(sel)
    pop.appendChild(content)

    const sel2 = document.createElement('oas-select')
    sel2.id = 'ctx-typo-select-2'
    sel2.setAttribute(
      'options',
      JSON.stringify([
        { label: '甲', value: 'a' },
        { label: '乙', value: 'b' },
      ]),
    )

    const sel3 = document.createElement('oas-select')
    sel3.id = 'ctx-typo-select-off'
    sel3.setAttribute('portal', 'off')
    sel3.setAttribute(
      'options',
      JSON.stringify([
        { label: '甲', value: 'a' },
        { label: '乙', value: 'b' },
      ]),
    )

    wrap.append(pop, sel2, sel3)
    document.body.appendChild(wrap)
  })
  await up(page, '#ctx-typo-select')
  await up(page, '#ctx-typo-select-2')
  await up(page, '#ctx-typo-select-off')

  // 打开 popover：面板进 .oas-portal-popover，slot 内容桥接进宿主
  await page.evaluate(() => document.querySelector('#ctx-typo-pop')!.setAttribute('open', ''))
  await page.waitForSelector('.oas-portal-popover', { state: 'attached' })
  await page.waitForFunction(
    () => document.querySelector('.oas-portal-popover')?.contains(document.querySelector('#ctx-typo-select')),
    undefined,
    { timeout: 5000 },
  )

  // popover 面板 computed 三值全跟随（面板自身无字号/对齐/方向声明，走继承——即本修复的用户可见面）
  const panelStyle = await page.evaluate(() => {
    const panel = document
      .querySelector<HTMLElement>('.oas-portal-popover')!
      .shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!
    const cs = getComputedStyle(panel)
    return { fontSize: cs.fontSize, textAlign: cs.textAlign, direction: cs.direction }
  })
  expect(panelStyle.fontSize, 'popover 面板字号跟随宿主 18px').toBe('18px')
  expect(panelStyle.textAlign, 'popover 面板 text-align 跟随宿主 right').toBe('right')
  expect(panelStyle.direction, 'popover 面板 direction 跟随宿主 rtl').toBe('rtl')

  // 桥接 select host 的方向/对齐同样跟随（slotted 内容继承走面板 slot 通道，字号被面板
  // .title/.body 的 token 档位契约压住——组件既定行为，不在本断言口径内）
  const slottedStyle = await page.evaluate(() => {
    const cs = getComputedStyle(document.querySelector<HTMLElement>('#ctx-typo-select')!)
    return { textAlign: cs.textAlign, direction: cs.direction }
  })
  expect(slottedStyle.textAlign, '桥接 select text-align 跟随宿主 right').toBe('right')
  expect(slottedStyle.direction, '桥接 select direction 跟随宿主 rtl').toBe('rtl')

  // 直属 wrapper 的 select 打开下拉（select 默认 portal）：面板 computed 三值全跟随
  await page.locator('#ctx-typo-select-2').click()
  await page.waitForSelector('.oas-portal-select', { state: 'attached' })
  await page.waitForFunction(
    () => {
      const host = document.querySelector('.oas-portal-select')
      const dd = host?.shadowRoot?.querySelector<HTMLElement>('.dropdown')
      return !!dd && dd.classList.contains('open')
    },
    undefined,
    { timeout: 5000 },
  )

  const dropdownStyle = await page.evaluate(() => {
    const dd = document
      .querySelector<HTMLElement>('.oas-portal-select')!
      .shadowRoot!.querySelector<HTMLElement>('.dropdown')!
    const cs = getComputedStyle(dd)
    return { fontSize: cs.fontSize, textAlign: cs.textAlign, direction: cs.direction }
  })
  expect(dropdownStyle.fontSize, 'select 下拉面板字号跟随宿主 18px').toBe('18px')
  expect(dropdownStyle.textAlign, 'select 下拉面板 text-align 跟随宿主 right').toBe('right')
  expect(dropdownStyle.direction, 'select 下拉面板 direction 跟随宿主 rtl').toBe('rtl')

  // 对照：portal="off" 的原位下拉 select（独立实例）同样继承排版上下文（物理链语义不失修）。
  // 先收上方浮层（popover 面板与下拉覆盖 wrapper 下半区，不收会挡住 sel3 的点击）
  await page.evaluate(() => document.body.dispatchEvent(new MouseEvent('click', { bubbles: true })))
  await page.waitForFunction(
    () =>
      !document.querySelector('.oas-portal-select') &&
      !document.querySelector('.oas-portal-popover') &&
      (() => {
        const sel2 = document.querySelector<HTMLElement>('#ctx-typo-select-2') as HTMLElement & {
          shadowRoot: ShadowRoot
        }
        const dd = sel2.shadowRoot.querySelector<HTMLElement>('.dropdown')
        return !dd || !dd.classList.contains('open')
      })(),
    undefined,
    { timeout: 5000 },
  )
  await page.locator('#ctx-typo-select-off').click()
  await page.waitForFunction(
    () => {
      const sel = document.querySelector<HTMLElement>('#ctx-typo-select-off') as HTMLElement & {
        shadowRoot: ShadowRoot
      }
      const dd = sel.shadowRoot.querySelector<HTMLElement>('.dropdown')
      return !!dd && dd.classList.contains('open')
    },
    undefined,
    { timeout: 5000 },
  )

  const inlineStyle = await page.evaluate(() => {
    const sel = document.querySelector<HTMLElement>('#ctx-typo-select-off') as HTMLElement & { shadowRoot: ShadowRoot }
    const dd = sel.shadowRoot.querySelector<HTMLElement>('.dropdown')!
    const cs = getComputedStyle(dd)
    return { fontSize: cs.fontSize, textAlign: cs.textAlign, direction: cs.direction }
  })
  expect(inlineStyle.fontSize, '原位下拉字号同样 18px').toBe('18px')
  expect(inlineStyle.textAlign, '原位下拉 text-align 同样 right').toBe('right')
  expect(inlineStyle.direction, '原位下拉 direction 同样 rtl').toBe('rtl')
})

test('嵌套 provider 开态切 dark：popover 面板背景与 color-scheme 跟随变暗（与 select 一致）+ --oas-popover-bg 变量转发', async ({
  page,
}) => {
  await pageReady(page)

  // fixture：provider(theme=light) 包三个浮层（popover 覆写版/无覆写版 + select）。
  // --oas-popover-bg 覆写源收窄在只包 pop1 的中间层：变量转发断言用 pop1（覆写生效），
  // 「面板背景跟随变暗」用无覆写的 pop2 / select（覆写会遮蔽主题 token——组件级覆写优先）
  await page.evaluate(() => {
    const provider = document.createElement('oas-config-provider')
    provider.id = 'ctx-theme-provider'
    provider.setAttribute('theme', 'light')

    const midWrap = document.createElement('div')
    midWrap.id = 'ctx-theme-mid'
    midWrap.style.cssText = '--oas-popover-bg: #123456;'
    const pop = document.createElement('oas-popover')
    pop.id = 'ctx-theme-pop'
    pop.setAttribute('append-to', 'body')
    pop.setAttribute('title', '主题')
    pop.setAttribute('placement', 'bottom-start')
    const trigger = document.createElement('oas-button')
    trigger.id = 'ctx-theme-trigger'
    trigger.textContent = '主题'
    pop.appendChild(trigger)
    midWrap.appendChild(pop)

    // 无覆写的第二个 popover：--oas-popover-bg 会遮蔽 --oas-color-bg（组件级覆写优先），
    // 「面板背景跟随变暗」须用无覆写实例验证
    const pop2 = document.createElement('oas-popover')
    pop2.id = 'ctx-theme-pop-plain'
    pop2.setAttribute('append-to', 'body')
    pop2.setAttribute('placement', 'bottom-start')
    const trigger2 = document.createElement('oas-button')
    trigger2.id = 'ctx-theme-trigger-plain'
    trigger2.textContent = '无覆写'
    pop2.appendChild(trigger2)

    const sel = document.createElement('oas-select')
    sel.id = 'ctx-theme-select'
    sel.setAttribute(
      'options',
      JSON.stringify([
        { label: '甲', value: 'a' },
        { label: '乙', value: 'b' },
      ]),
    )

    provider.append(midWrap, pop2, sel)
    // fixed 定位钉视口内 + z-index 抬过文档站 chrome：fixture 落点不被页面级浮层拦截
    const wrap = document.createElement('div')
    wrap.id = 'ctx-theme-wrap'
    wrap.style.cssText = 'position: fixed; top: 80px; left: 20px; z-index: 2000;'
    wrap.appendChild(provider)
    document.body.appendChild(wrap)
  })
  await up(page, '#ctx-theme-select')

  // 变量转发真机断言：宿主局部 --oas-popover-bg 覆写随面板进 portal，面板底色取到覆写色
  await page.evaluate(() => document.querySelector('#ctx-theme-pop')!.setAttribute('open', ''))
  await page.waitForSelector('.oas-portal-popover', { state: 'attached' })
  const bgForward = await page.evaluate(() => {
    const host = document.querySelector<HTMLElement>('.oas-portal-popover')!
    const panel = host.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!
    return {
      inline: host.style.getPropertyValue('--oas-popover-bg'),
      panelBg: getComputedStyle(panel).backgroundColor,
    }
  })
  expect(bgForward.inline, '--oas-popover-bg 变量转发到宿主 inline').toBe('#123456')
  expect(bgForward.panelBg, 'popover 面板底色取到宿主覆写色').toBe('rgb(18, 52, 86)')

  // 开态切嵌套 provider 的 theme（light → dark）：provider data-theme 作用域 token 全变暗，
  // 复用会话分支按最新 computed 刷新宿主 inline（I-1：forwardVars 不缺席）
  await page.evaluate(() => document.querySelector('#ctx-theme-provider')!.setAttribute('theme', 'dark'))
  await page.waitForFunction(
    () => {
      const host = document.querySelector<HTMLElement>('.oas-portal-popover')
      return host?.style.getPropertyValue('--oas-color-bg')?.trim() === '#18181b'
    },
    undefined,
    { timeout: 5000 },
  )
  const darkState = await page.evaluate(() => {
    const host = document.querySelector<HTMLElement>('.oas-portal-popover')!
    const panel = host.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!
    const cs = getComputedStyle(panel)
    return {
      colorSchemeInline: host.style.getPropertyValue('color-scheme'),
      panelBg: cs.backgroundColor,
      panelColorScheme: cs.colorScheme,
    }
  })
  expect(darkState.colorSchemeInline, '宿主 inline color-scheme 跟随 dark').toBe('dark')
  // 面板底色保持宿主覆写色：--oas-popover-bg 是组件级覆写（优先于主题 token），主题切换
  // 不得冲掉用户覆写——变量通道刷新后覆写值原样重写
  expect(darkState.panelBg, '覆写色稳定：--oas-popover-bg 优先于主题 token 且不被主题切换冲掉').toBe('rgb(18, 52, 86)')
  expect(darkState.panelColorScheme, '面板 color-scheme 跟随 dark').toBe('dark')

  // 无覆写实例：面板背景跟随主题 token 变暗（「跟随变暗」的正确观测面）
  await page.evaluate(() => document.body.dispatchEvent(new MouseEvent('click', { bubbles: true })))
  await page.waitForFunction(() => !document.querySelector('.oas-portal-popover'), undefined, { timeout: 5000 })
  await page.evaluate(() => document.querySelector('#ctx-theme-pop-plain')!.setAttribute('open', ''))
  await page.waitForFunction(
    () => {
      const hosts = document.querySelectorAll<HTMLElement>('.oas-portal-popover')
      return Array.from(hosts).some(
        (h) =>
          (h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner?.id ===
          'ctx-theme-pop-plain',
      )
    },
    undefined,
    { timeout: 5000 },
  )
  const plainState = await page.evaluate(() => {
    const hosts = document.querySelectorAll<HTMLElement>('.oas-portal-popover')
    const host = Array.from(hosts).find(
      (h) =>
        (h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner?.id === 'ctx-theme-pop-plain',
    )!
    const panel = host.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!
    const cs = getComputedStyle(panel)
    return { panelBg: cs.backgroundColor, panelColorScheme: cs.colorScheme }
  })
  expect(plainState.panelBg, '无覆写 popover 面板背景跟随变暗').toBe('rgb(24, 24, 27)')
  expect(plainState.panelColorScheme, '无覆写 popover 面板 color-scheme 跟随 dark').toBe('dark')

  // select 同场景一致性：暗色下 select 下拉面板宿主 inline 与面板背景同样跟随
  await page.evaluate(() => document.body.dispatchEvent(new MouseEvent('click', { bubbles: true })))
  await page.waitForFunction(() => !document.querySelector('.oas-portal-popover'), undefined, { timeout: 5000 })
  await page.locator('#ctx-theme-select').click()
  await page.waitForSelector('.oas-portal-select', { state: 'attached' })
  const selState = await page.evaluate(() => {
    const host = document.querySelector<HTMLElement>('.oas-portal-select')!
    const dropdown = host.shadowRoot!.querySelector<HTMLElement>('.dropdown')!
    return {
      colorBgInline: host.style.getPropertyValue('--oas-color-bg'),
      colorSchemeInline: host.style.getPropertyValue('color-scheme'),
      dropdownBg: getComputedStyle(dropdown).backgroundColor,
    }
  })
  expect(selState.colorBgInline, 'select 宿主 inline --oas-color-bg 同为暗色').toBe('#18181b')
  expect(selState.colorSchemeInline, 'select 宿主 inline color-scheme 同为 dark').toBe('dark')
  expect(selState.dropdownBg, 'select 下拉面板背景与 popover 面板一致变暗').toBe('rgb(24, 24, 27)')
})

/** 断连回归的窗口组件：断连实例逐出记录 / 元素引用暂存（page.evaluate 间传递用） */
interface DisconnectStore {
  __dcEvictions?: string[]
  __dcPop?: HTMLElement
}

test('tooltip open+disabled+append-to 不挂 portal 宿主：后续 modal mask 不被推高；移除 disabled 正常挂载并恢复推高', async ({
  page,
}) => {
  await pageReady(page)

  // 禁用 tooltip（open 挂着但不可见）：有效 open = open && !disabled → 不得挂 1080 宿主。
  // 曾缺陷（M-2）：ensurePortal 按原始属性判定，不可见 tip 仍挂宿主——层级协调检测到它，
  // 后续打开的 modal 被抬到 1081（比正常 1050 高一档）
  await page.evaluate(() => {
    const tt = document.createElement('oas-tooltip')
    tt.id = 'm2-tt'
    tt.setAttribute('append-to', 'body')
    tt.setAttribute('open', '')
    tt.setAttribute('disabled', '')
    tt.setAttribute('content', '禁用提示')
    const trigger = document.createElement('button')
    trigger.textContent = '锚点'
    tt.appendChild(trigger)
    document.body.appendChild(tt)
  })
  await up(page, '#m2-tt')
  await page.waitForFunction(() => !document.querySelector('[data-oas-tooltip-portal]'), undefined, {
    timeout: 5000,
  })

  // 禁用态打开普通 modal：无既有浮层宿主 → mask 恒 1050（不被抬到 1081）
  await page.evaluate(() => {
    const m = document.createElement('oas-modal')
    m.id = 'm2-modal'
    m.setAttribute('visible', '')
    m.setAttribute('title', '普通弹窗')
    document.body.appendChild(m)
  })
  await page.waitForFunction(
    () =>
      window
        .__ovlRoot(document.querySelector('#m2-modal'))
        ?.querySelector('[part="mask"]')
        ?.hasAttribute('data-open') === true,
    undefined,
    { timeout: 5000 },
  )
  const zDisabled = await page.evaluate(() => {
    const mask = window.__ovlRoot(document.querySelector('#m2-modal'))!.querySelector<HTMLElement>('[part="mask"]')!
    return Number(getComputedStyle(mask).zIndex)
  })
  expect(zDisabled, '禁用 tooltip 不推高 modal：mask z 保持 1050').toBe(1050)
  await page.evaluate(() => document.querySelector('#m2-modal')!.remove())

  // 移除 disabled：正常挂载 portal 宿主（打开态入账）
  await page.evaluate(() => document.querySelector('#m2-tt')!.removeAttribute('disabled'))
  await page.waitForFunction(() => document.querySelector('[data-oas-tooltip-portal]') != null, undefined, {
    timeout: 5000,
  })
  const hostZ = await page.evaluate(() =>
    Number(getComputedStyle(document.querySelector<HTMLElement>('[data-oas-tooltip-portal]')!).zIndex),
  )
  expect(hostZ, '启用后宿主以 tooltip 档位（1080）挂载').toBe(1080)

  // 再开 modal：被合法打开的 tooltip 宿主抬到 1081——层级协调恢复工作
  await page.evaluate(() => {
    const m = document.createElement('oas-modal')
    m.id = 'm2-modal-2'
    m.setAttribute('visible', '')
    m.setAttribute('title', '第二个弹窗')
    document.body.appendChild(m)
  })
  await page.waitForFunction(
    () =>
      window
        .__ovlRoot(document.querySelector('#m2-modal-2'))
        ?.querySelector('[part="mask"]')
        ?.hasAttribute('data-open') === true,
    undefined,
    { timeout: 5000 },
  )
  const zEnabled = await page.evaluate(() => {
    const mask = window.__ovlRoot(document.querySelector('#m2-modal-2'))!.querySelector<HTMLElement>('[part="mask"]')!
    return Number(getComputedStyle(mask).zIndex)
  })
  expect(zEnabled, '合法打开的 tooltip 正常入账：modal 被抬到 1081').toBe(1081)
})

test('popover 断连后微任务复活防御：remove 后滚动锁/监听零残留，Esc 不误伤其他浮层，重连恢复正常开关', async ({
  page,
}) => {
  await pageReady(page)

  // fixture（收敛复审同款）：打开态带命名插槽 + modal/trap-focus 的 popover remove() 后，
  // destroyPortal 还原插槽触发微任务 slotchange → update()——断连态 open 分支曾把 document
  // keydown、modal 滚动锁、window scroll 监听、外点监听全部重挂（整页滚动被锁、按键被吞）。
  // close-on-scroll 让滚动监听复活可观测（复活即滚动关闭 → before-close 逐出记录非空）
  await page.evaluate(() => {
    const pp = document.createElement('oas-popover')
    pp.id = 'dc-pop'
    pp.setAttribute('append-to', 'body')
    pp.setAttribute('modal', '')
    pp.setAttribute('trap-focus', '')
    pp.setAttribute('close-on-scroll', '')
    pp.setAttribute('title', '断连回归')
    const trigger = document.createElement('oas-button')
    trigger.textContent = '触发'
    pp.appendChild(trigger)
    const title = document.createElement('span')
    title.setAttribute('slot', 'title')
    title.textContent = '标题'
    pp.appendChild(title)
    const content = document.createElement('button')
    content.id = 'dc-content'
    content.setAttribute('slot', 'content')
    content.textContent = '内容'
    pp.appendChild(content)

    // 页面上另一个浮层：断连后 Esc 应回归正常归属（只作用于它）
    const other = document.createElement('oas-popover')
    other.id = 'dc-other'
    other.setAttribute('title', '其他浮层')
    const otherTrigger = document.createElement('oas-button')
    otherTrigger.textContent = '其他'
    other.appendChild(otherTrigger)

    const wrap = document.createElement('div')
    wrap.id = 'dc-wrap'
    // fixed 定位钉视口内 + z-index 抬过文档站 chrome：fixture 落点不被页面级浮层拦截
    wrap.style.cssText = 'position: fixed; top: 80px; left: 20px; z-index: 2000;'
    wrap.append(pp, other)
    document.body.appendChild(wrap)
    const w = window as unknown as DisconnectStore
    w.__dcEvictions = []
  })
  await up(page, '#dc-pop')
  await up(page, '#dc-other')

  // 打开 + 布防逐出监听（断连实例若被复活路径关闭，before-close 会落记录）
  await page.evaluate(() => {
    const w = window as unknown as DisconnectStore
    const pp = document.querySelector('#dc-pop')!
    pp.setAttribute('open', '')
    pp.addEventListener('oas-before-close', (e) => {
      ;(window as unknown as DisconnectStore).__dcEvictions!.push((e as CustomEvent).detail.source as string)
    })
    w.__dcPop = pp as HTMLElement
  })
  await page.waitForSelector('.oas-portal-popover', { state: 'attached' })
  await page.waitForFunction(
    // 桥接后节点已移入宿主（脱离 #dc-pop 子树），按 id 直查
    () => !!document.querySelector('.oas-portal-popover')?.contains(document.querySelector('#dc-content')),
    undefined,
    { timeout: 5000 },
  )

  // 断连 + 等微任务（slotchange → update）+ 宏任务（rAF / 定时器排空）
  await page.evaluate(() => {
    const w = window as unknown as DisconnectStore
    w.__dcPop!.remove()
  })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => setTimeout(() => r(undefined), 50))))

  // 残留面探测：wheel / 滚动方向键不被拦截（modal 滚动锁未复活）、外点 click 与 scroll
  // 不触发断连实例关闭（外点 / 滚动跟随未复活）、body 滚动锁零残留、宿主不复活
  const residual = await page.evaluate(() => {
    const w = window as unknown as DisconnectStore
    const wheel = new WheelEvent('wheel', { cancelable: true, deltaY: 10 })
    window.dispatchEvent(wheel)
    const key = new KeyboardEvent('keydown', { key: ' ', cancelable: true })
    window.dispatchEvent(key)
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    window.dispatchEvent(new Event('scroll'))
    const orphanHosts = Array.from(document.querySelectorAll<HTMLElement>('[data-oas-popover-portal]')).filter(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner === w.__dcPop,
    ).length
    return {
      bodyOverflow: document.body.style.overflow,
      wheelPrevented: wheel.defaultPrevented,
      keyPrevented: key.defaultPrevented,
      orphanHosts,
    }
  })
  // scroll 路径经 rAF 节流，等一帧落定后再读逐出记录
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => setTimeout(() => r(undefined), 30))))
  const evictions = await page.evaluate(() => (window as unknown as DisconnectStore).__dcEvictions ?? [])
  expect(residual.bodyOverflow, 'body 滚动锁零残留').toBe('')
  expect(residual.wheelPrevented, 'modal 滚动锁不得复活（wheel 不被拦截）').toBe(false)
  expect(residual.keyPrevented, '滚动方向键拦截不得复活').toBe(false)
  expect(evictions, '断连实例不得被复活路径关闭（外点/滚动零逐出）').toEqual([])
  expect(residual.orphanHosts, '断连实例 portal 宿主不复活').toBe(0)

  // Esc 归属：只作用于当前最上层浮层，断连实例不抢占、不影响其他浮层
  await page.evaluate(() => document.querySelector('#dc-other')!.setAttribute('open', ''))
  await page.waitForFunction(
    () =>
      window
        .__ovlRoot(document.querySelector('#dc-other'))
        ?.querySelector('[part="panel"]')
        ?.getAttribute('aria-hidden') === 'false',
    undefined,
    { timeout: 5000 },
  )
  await page.evaluate(() => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
  })
  const escState = await page.evaluate(() => ({
    otherClosed: !document.querySelector('#dc-other')!.hasAttribute('open'),
    evictions: (window as unknown as DisconnectStore).__dcEvictions ?? [],
  }))
  expect(escState.otherClosed, 'Esc 正常关闭当前最上层浮层').toBe(true)
  expect(escState.evictions, '断连实例不借 Esc 逐出').toEqual([])

  // 重连：portal 宿主重建、面板恢复打开态，随后正常关闭、滚动锁释放
  await page.evaluate(() =>
    document.querySelector('#dc-wrap')!.appendChild((window as unknown as DisconnectStore).__dcPop!),
  )
  await page.waitForFunction(
    () => {
      const w = window as unknown as DisconnectStore
      return Array.from(document.querySelectorAll<HTMLElement>('[data-oas-popover-portal]')).some(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner === w.__dcPop,
      )
    },
    undefined,
    { timeout: 5000 },
  )
  const reopened = await page.evaluate(() => {
    const w = window as unknown as DisconnectStore
    const host = Array.from(document.querySelectorAll<HTMLElement>('[data-oas-popover-portal]')).find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner === w.__dcPop,
    )
    const panel = host?.shadowRoot?.querySelector<HTMLElement>('[part="panel"]')
    return { hostBack: !!host, panelVisible: panel?.getAttribute('aria-hidden') === 'false' }
  })
  expect(reopened.hostBack, '重连后 portal 宿主重建').toBe(true)
  expect(reopened.panelVisible, '重连后面板恢复打开态').toBe(true)

  await page.evaluate(() => (window as unknown as DisconnectStore).__dcPop!.removeAttribute('open'))
  await page.waitForFunction(
    () => {
      const w = window as unknown as DisconnectStore
      const stillHosted = Array.from(document.querySelectorAll<HTMLElement>('[data-oas-popover-portal]')).some(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner === w.__dcPop,
      )
      return !w.__dcPop!.hasAttribute('open') && !stillHosted
    },
    undefined,
    { timeout: 5000 },
  )
  const afterClose = await page.evaluate(() => {
    const ev = new WheelEvent('wheel', { cancelable: true })
    window.dispatchEvent(ev)
    return ev.defaultPrevented
  })
  expect(afterClose, '重连关闭后滚动锁释放').toBe(false)
})
