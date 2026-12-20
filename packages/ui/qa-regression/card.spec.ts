// 复核回归：card——历史缺陷固化断言。

import { test, expect } from '@playwright/test'
import { gotoFixture, up } from './helpers'

test('card clickable：整卡 tabindex 存活（不挂缺省 role）、点击派发 oas-click 有可见反馈、内部按钮不触发整卡', async ({
  page,
}) => {
  // 曾现风险：clickable 属性被 Vue 剥离、整卡点击静默失败、actions 内按钮误触整卡
  await page.goto('/components/card.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-card[clickable]')
  await page.waitForFunction(() => typeof (window as any).message !== 'undefined', null, {
    timeout: 10000,
  })
  // 整卡可聚焦（Vue 下 clickable 存活 → tabindex 同步）；交互角色交由内层控件，整卡不挂缺省 role
  const r = await page.evaluate(() => {
    const card = document.querySelector('oas-card[clickable][cover-src]')!
    const cover = card.shadowRoot!.querySelector('[part="cover-img"]')
    const actions = card.shadowRoot!.querySelector('[part="actions"]')
    return {
      role: card.getAttribute('role'),
      tabindex: card.getAttribute('tabindex'),
      coverSrc: cover?.getAttribute('src') ?? '',
      actionsHidden: actions?.hasAttribute('hidden') ?? true,
    }
  })
  expect(r.role, 'clickable 卡不挂缺省 role（避免与行内按钮构成交互嵌套）').toBe(null)
  expect(r.tabindex).toBe('0')
  expect(r.coverSrc).toContain('/assets/demo-')
  expect(r.actionsHidden).toBe(false)

  // 点击整卡 → message 可见反馈（demo 监听 oas-click 弹消息）
  await page.evaluate(() => {
    const card = document.querySelector('oas-card[clickable][cover-src]')!
    ;(card.shadowRoot!.querySelector('[part="body"]') as HTMLElement).click()
  })
  await page.waitForFunction(() => document.querySelectorAll('oas-message').length > 0, null, {
    timeout: 5000,
  })
  const msgCount = await page.locator('oas-message').count()
  expect(msgCount).toBe(1)

  // 点击 actions 内按钮 → 不派发整卡 oas-click（演示反馈应不重复弹出）
  const before = await page.locator('oas-message').count()
  await page.locator('oas-card[clickable][cover-src] oas-button').first().click()
  // demo 弹消息为 oas-click 同步监听：若缺陷复发的误派发此刻已入列，立即读取
  const after = await page.locator('oas-message').count()
  expect(after, '点内部按钮不应再触发整卡 oas-click').toBe(before)
})

test('card title 吸收：宿主不残留原生 title（消除整卡悬浮 tooltip），标题照常渲染', async ({ page }) => {
  await page.goto('/components/card.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-card')
  const r = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('oas-card')]
    return {
      total: cards.length,
      residue: cards.filter((c) => c.hasAttribute('title')).length,
      renderedTitles: cards.filter((c) => (c.shadowRoot?.querySelector('[part="title"]')?.textContent ?? '') !== '')
        .length,
    }
  })
  expect(r.total, '页面应有 card demo（计数随 demo 新增同步，v2.7.0 容器模式批后实测 74）').toBe(74)
  expect(r.residue, '任何卡片宿主都不应残留原生 title（整卡悬停不弹原生提示）').toBe(0)
  expect(r.renderedTitles, '带 title 的卡片应照常渲染标题区').toBe(43)
})

test('card selectable：点击切换选中 + aria-checked/角标同步 + 内部按钮不触发 + 受控单选宿主回写', async ({ page }) => {
  await page.goto('/components/card.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-card[selectable]')
  await page.waitForFunction(() => typeof (window as any).message !== 'undefined', null, {
    timeout: 10000,
  })

  const clickBody = (selector: string) =>
    page.evaluate((sel) => {
      const card = document.querySelector(sel)!
      card
        .shadowRoot!.querySelector('[part="body"]')!
        .dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true }))
    }, selector)

  // Vue 下 selectable/selected 属性存活 + checkbox 语义 + 角标初始隐藏
  const r = await page.evaluate(() => {
    // 只统计多选卡 demo 块内的卡（页面上另有 disabled/orientation 等新 demo 的卡，不能全页数）。
    // 从 demo 内输出元素锚定 demo 块（方案 A 是卡片 title 属性、被组件吸收后宿主不残留——
    // 不能按 title 属性选；DemoBlock 三期起代码区 v-if 收起，也不能靠 light 文本搜索）
    const demo = document.querySelector('#card-select-count')!.closest('.demo-block')!
    const multi = [...demo.querySelectorAll<HTMLElement>('oas-card[selectable]')].filter(
      (c) => !c.hasAttribute('data-select-radio'),
    )
    const first = multi[0]!
    return {
      total: multi.length,
      selectableAttr: first.hasAttribute('selectable'),
      role: first.getAttribute('role'),
      ariaChecked: first.getAttribute('aria-checked'),
      badgeHidden: first.shadowRoot!.querySelector('[part="check-badge"]')!.hasAttribute('hidden'),
    }
  })
  expect(r.total, '多选卡 demo 应有 3 张').toBe(3)
  expect(r.selectableAttr, 'selectable 属性不被 Vue 剥离').toBe(true)
  // 无宿主角色时不挂缺省 role/aria-checked：卡内嵌操作按钮，缺省角色会构成交互嵌套
  expect(r.role).toBe(null)
  expect(r.ariaChecked).toBe(null)
  expect(r.badgeHidden).toBe(true)

  // 点击整卡 → 选中态全套钩子（属性反射 + aria-checked + 角标）+ 计数与消息可见反馈
  await clickBody('oas-card[selectable]:not([data-select-radio]):not([disabled])')
  await page.waitForFunction(() => document.querySelector('#card-select-count')?.textContent?.includes('1'), null, {
    timeout: 5000,
  })
  const after = await page.evaluate(() => {
    const card = document.querySelector<HTMLElement>('oas-card[selectable]:not([data-select-radio]):not([disabled])')!
    return {
      selected: card.hasAttribute('selected'),
      ariaChecked: card.getAttribute('aria-checked'),
      badgeHidden: card.shadowRoot!.querySelector('[part="check-badge"]')!.hasAttribute('hidden'),
      count: document.querySelector('#card-select-count')?.textContent ?? '',
    }
  })
  expect(after.selected).toBe(true)
  expect(after.ariaChecked, '无宿主角色时不挂 aria-checked（该属性需角色承载）').toBe(null)
  expect(after.badgeHidden, '选中后勾选角标应显示').toBe(false)
  expect(after.count).toContain('1')
  await page.waitForFunction(() => document.querySelectorAll('oas-message').length > 0, null, {
    timeout: 5000,
  })

  // 点击卡内 actions 按钮 → 不触发选中切换（选中态保持、计数不变、无新增选中）
  const beforeSelected = await page.evaluate(() => document.querySelectorAll('oas-card[selectable][selected]').length)
  await page.locator('oas-card[selectable]:not([data-select-radio]):not([disabled]) oas-button').first().click()
  // 选中切换为同步处理器：若缺陷复发的误切换此刻已生效，立即读取
  const afterSelected = await page.evaluate(() => document.querySelectorAll('oas-card[selectable][selected]').length)
  expect(afterSelected, '点内部按钮不应改变选中态').toBe(beforeSelected)

  // 键盘 Enter 切换（聚焦整卡后派发 keydown）
  await page.evaluate(() => {
    const card = document.querySelector<HTMLElement>('oas-card[selectable]:not([data-select-radio]):not([disabled])')!
    card.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  })
  const kb = await page.evaluate(() => {
    const card = document.querySelector<HTMLElement>('oas-card[selectable]:not([data-select-radio]):not([disabled])')!
    return {
      selected: card.hasAttribute('selected'),
      ariaChecked: card.getAttribute('aria-checked'),
    }
  })
  expect(kb.selected).toBe(false)
  expect(kb.ariaChecked, '无宿主角色时不挂 aria-checked').toBe(null)

  // 受控单选卡组：宿主角色 role=radio 保留；点第二张 → 互斥回写（第一张取消、第二张选中）
  const radio = await page.evaluate(() => {
    const cards = [...document.querySelectorAll<HTMLElement>('oas-card[data-select-radio]')]
    return {
      roles: cards.map((c) => c.getAttribute('role')),
      initial: cards.map((c) => c.hasAttribute('selected')),
    }
  })
  expect(radio.roles, '宿主显式 role=radio 不被组件覆盖').toEqual(['radio', 'radio', 'radio'])
  expect(radio.initial).toEqual([true, false, false])

  await clickBody('oas-card[data-select-radio]:nth-of-type(2)')
  await page.waitForFunction(
    () => {
      const cards = [...document.querySelectorAll<HTMLElement>('oas-card[data-select-radio]')]
      return !cards[0]!.hasAttribute('selected') && cards[1]!.hasAttribute('selected')
    },
    null,
    { timeout: 5000 },
  )
})

test('card title 动态更新：连接后 setAttribute title → 标题区文本即时更新（消费式，非仅首连一次）', async ({
  page,
}) => {
  // 反馈称 title 只读一次不再同步——实证消费式属性：任意时刻 set 都吸收渲染
  await page.goto('/components/card.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-card')
  const ok = await page.evaluate(() => {
    const card = document.querySelector('oas-card')
    if (!card) return false
    card.setAttribute('title', '动态更新标题')
    const text = card.shadowRoot?.querySelector('[part="title"]')?.textContent ?? ''
    return text === '动态更新标题' && !card.hasAttribute('title')
  })
  expect(ok, 'setAttribute title 后标题区应即时更新、宿主不残留原生 title').toBe(true)
})
test('card selectable：宿主显式 role="radio" 组仍同步 aria-checked（选中文案可见反馈）', async ({ page }) => {
  await page.goto('/components/card.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-card[data-select-radio]')
  const before = await page.evaluate(() => {
    const cards = Array.from(document.querySelectorAll('oas-card[data-select-radio]'))
    return {
      role: cards[0]!.getAttribute('role'),
      first: cards[0]!.getAttribute('aria-checked'),
      second: cards[1]!.getAttribute('aria-checked'),
    }
  })
  expect(before.role, '宿主显式角色不被覆盖').toBe('radio')
  expect(before.first, '初始第一张应选中').toBe('true')

  await page.evaluate(() => {
    const cards = Array.from(document.querySelectorAll('oas-card[data-select-radio]'))
    ;(cards[1] as HTMLElement).click()
  })
  // 组件属性同步是异步批处理：等互斥选中 + aria-checked 一起落地，不用固定等待
  await page.waitForFunction(() => {
    const cards = Array.from(document.querySelectorAll('oas-card[data-select-radio]'))
    return cards[1]?.getAttribute('aria-checked') === 'true' && cards[0]?.getAttribute('aria-checked') === 'false'
  })
  const after = await page.evaluate(() => {
    const cards = Array.from(document.querySelectorAll('oas-card[data-select-radio]'))
    return {
      firstSelected: cards[0]!.hasAttribute('selected'),
      secondSelected: cards[1]!.hasAttribute('selected'),
    }
  })
  expect(after.firstSelected).toBe(false)
  expect(after.secondSelected).toBe(true)
})

test('card disabled：灰化态属性存活 + 点击无 oas-click 反馈 + aria-disabled 同步', async ({ page }) => {
  await page.goto('/components/card.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-card[disabled]')
  await page.waitForFunction(() => typeof (window as any).message !== 'undefined', null, {
    timeout: 10000,
  })
  const r = await page.evaluate(() => {
    const disabled = document.querySelector('oas-card[clickable][disabled]')!
    return {
      ariaDisabled: disabled.getAttribute('aria-disabled'),
      tabindex: disabled.getAttribute('tabindex'),
    }
  })
  expect(r.ariaDisabled, '禁用卡 aria-disabled 同步').toBe('true')
  expect(r.tabindex, '禁用卡不进 Tab 序列').toBe(null)

  // 点击禁用卡：整卡 oas-click 停派 → demo 的 message 不弹出（对照：可点卡会弹）
  const before = await page.locator('oas-message').count()
  await page.evaluate(() => {
    const card = document.querySelector('oas-card[clickable][disabled]')!
    card
      .shadowRoot!.querySelector('[part="body"]')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true }))
  })
  // 同步派发：禁用守卫（若缺陷复发的误派发）此刻已生效，立即读取
  expect(await page.locator('oas-message').count(), '禁用卡点击不弹消息').toBe(before)
})

test('card orientation=horizontal：属性存活 + 横向布局规则在位（封面列定宽）', async ({ page }) => {
  await page.goto('/components/card.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-card[orientation="horizontal"]')
  const r = await page.evaluate(() => {
    const el = document.querySelector('oas-card[orientation="horizontal"]')!
    const css = (window as unknown as { __oasShadowStyleText: (root: ShadowRoot) => string }).__oasShadowStyleText(
      el.shadowRoot!,
    )
    const main = el.shadowRoot!.querySelector('.card-main')!
    return {
      dataOrientation: el.getAttribute('data-orientation'),
      hasMain: !!main,
      cssRow: /\[orientation=['"]horizontal['"]\]/.test(css) && css.includes('flex-direction: row'),
      coverInMain: main.querySelector('[part="cover"]') == null,
    }
  })
  expect(r.dataOrientation).toBe('horizontal')
  expect(r.hasMain, '内容列包装容器存在').toBe(true)
  expect(r.cssRow, '横向 flex 规则在样式表').toBe(true)
  expect(r.coverInMain, '封面在内容列外（左置兄弟）').toBe(true)
})

test('card horizontal × 外部拉伸：封面列填满宿主全高 + 宿主圆角裁切（issue 回归）', async ({ page }) => {
  await page.goto('/components/card.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-card[orientation="horizontal"]')
  // 文档 demo 的 grid 双卡（横向 + 纵向对照）天然是拉伸场景：纵向卡更高，横向宿主被 grid 撑高
  const r = await page.evaluate(() => {
    const el = document.querySelector('oas-card[orientation="horizontal"]')!
    const host = el.getBoundingClientRect()
    const card = el.shadowRoot!.querySelector('.card')!
    const cover = el.shadowRoot!.querySelector('.cover')!.getBoundingClientRect()
    return {
      hostH: host.height,
      coverH: cover.height,
      hostOverflow: getComputedStyle(el).overflow,
      cardRadius: getComputedStyle(card).borderTopLeftRadius,
      coverTop: cover.top,
      hostTop: host.top,
      coverLeft: cover.left,
      hostLeft: host.left,
    }
  })
  expect(r.hostOverflow, '宿主 overflow:visible（不裁 .card 层 hover 阴影与焦点环）').toBe('visible')
  expect(r.cardRadius, '.card 自带圆角（配合自身 overflow 裁切封面贴齐宿主圆角）').toBe('10px')
  expect(Math.abs(r.coverH - (r.hostH - 2)), '封面列填满宿主内容高（上下各 1px 边框）').toBeLessThanOrEqual(2)
  expect(r.coverTop, '封面上缘不越出宿主').toBeGreaterThanOrEqual(r.hostTop - 0.5)
  expect(r.coverLeft, '封面左缘不越出宿主').toBeGreaterThanOrEqual(r.hostLeft - 0.5)
})

test('card density=compact：属性存活 + 内边距/分区间距实际收紧（计算样式，非仅 CSS 契约）', async ({ page }) => {
  // 曾现风险：纯 CSS 属性被 Vue 剥离、或规则只在样式表却不生效——用计算样式对照默认档验证
  await page.goto('/components/card.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-card[density="compact"]')
  const r = await page.evaluate(() => {
    const compact = document.querySelector<HTMLElement>('oas-card[density="compact"]')!
    // 对照卡：紧凑密度 demo 块内的默认档卡（无 density 属性）——从已知元素锚定 demo 块，
    // 不靠代码区文本搜索（DemoBlock 三期起代码区 v-if 收起，文本不在 light DOM）
    const demo = compact.closest('.demo-block')!
    const normal = demo.querySelector<HTMLElement>('oas-card:not([density])')!
    const read = (el: HTMLElement) => {
      const root = el.shadowRoot!
      const body = root.querySelector<HTMLElement>('[part="body"]')!
      const header = root.querySelector<HTMLElement>('[part="header"]')!
      return {
        padding: parseFloat(getComputedStyle(body).paddingTop),
        gap: parseFloat(getComputedStyle(header).columnGap),
      }
    }
    return {
      attrAlive: compact.hasAttribute('density'),
      compact: read(compact),
      normal: read(normal),
    }
  })
  expect(r.attrAlive, 'density 属性不被 Vue 剥离').toBe(true)
  expect(r.compact.padding, '紧凑密度内边距应小于默认').toBeLessThan(r.normal.padding)
  expect(r.compact.gap, '紧凑密度分区间距应小于默认').toBeLessThan(r.normal.gap)
})

test('card type 语义状态：4 档语义底色/描边真实生效 + 缺省零漂移 + 非法值按缺席 + 选中优先', async ({ page }) => {
  // 曾现风险：纯 CSS 属性被 Vue 剥离、color-mix 混底不生效、语义规则把中性卡也染色、
  // 与选中态叠加时语义描边压过 primary（交互态必须优先）
  await page.goto('/components/card.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-card[type]')
  const r = await page.evaluate(() => {
    // token → 浏览器解析后的 rgb 串（与 computed 同格式，可直接比对）
    const resolve = (token: string) => {
      const probe = document.createElement('span')
      probe.style.color = `var(${token})`
      document.body.appendChild(probe)
      const v = getComputedStyle(probe).color
      probe.remove()
      return v
    }
    const read = (el: Element) => {
      const cs = getComputedStyle(el)
      return { bg: cs.backgroundColor, border: cs.borderTopColor }
    }
    // 语义卡 demo 块：从已知 type 卡锚定（不靠代码区文本搜索——DemoBlock 三期起代码区
    // v-if 收起，文本不在 light DOM）
    const demo = document.querySelector('oas-card[type="success"]')!.closest('.demo-block')!
    const types = ['success', 'warning', 'danger', 'info'] as const
    const token: Record<string, string> = {
      success: '--oas-color-success',
      warning: '--oas-color-warning',
      danger: '--oas-color-danger',
      info: '--oas-color-info-text',
    }
    const typed = Object.fromEntries(
      types.map((t) => {
        const el = demo.querySelector(`oas-card[type="${t}"]`)!
        return [t, { ...read(el), alive: el.hasAttribute('type'), expectBorder: resolve(token[t]!) }]
      }),
    ) as Record<string, { bg: string; border: string; alive: boolean; expectBorder: string }>

    // 中性对照：语义 demo 之外的普通卡
    const neutralEl = document.querySelector<HTMLElement>('.demo-block oas-card:not([type])')!
    const neutral = { ...read(neutralEl), expectBorder: resolve('--oas-color-border') }
    const neutralBg = resolve('--oas-color-bg')

    // 非法值：运行时写到中性卡上 → 全套语义值回落
    const illegalEl = neutralEl
    illegalEl.setAttribute('type', 'weird')
    const illegal = read(illegalEl)
    const illegalBg = neutralBg
    illegalEl.removeAttribute('type')

    // 选中优先：可选中卡叠加 type=danger 并选中 → 描边 primary
    const selEl = document.querySelector<HTMLElement>('oas-card[selectable]:not([data-select-radio])')!
    selEl.setAttribute('type', 'danger')
    selEl.setAttribute('selected', '')
    const selected = { ...read(selEl), expectBorder: resolve('--oas-color-primary') }
    selEl.removeAttribute('type')
    selEl.removeAttribute('selected')

    return {
      typed,
      neutral,
      neutralBg,
      illegal,
      illegalBg,
      selected,
    }
  })

  for (const [type, v] of Object.entries(r.typed)) {
    expect(v.alive, `type=${type} 属性不被 Vue 剥离`).toBe(true)
    expect(v.border, `type=${type} 描边取语义色`).toBe(v.expectBorder)
    expect(v.bg, `type=${type} 底色应有语义混底（不同于中性底色）`).not.toBe(r.neutralBg)
    expect(v.bg, `type=${type} 底色是 6% 混底而非实心语义色`).not.toBe(v.expectBorder)
  }
  // 4 档底色互不相同（语义可辨）
  const bgs = new Set(Object.values(r.typed).map((v) => v.bg))
  expect(bgs.size, '4 档语义底色应互不相同').toBe(4)

  // 缺省零漂移：无 type 的卡底色/描边仍是通用 token
  expect(r.neutral.bg, '缺省底色 = --oas-color-bg').toBe(r.neutralBg)
  expect(r.neutral.border, '缺省描边 = --oas-color-border').toBe(r.neutral.expectBorder)

  // 非法值静默按缺席（不染色、不报错）
  expect(r.illegal.bg, '非法 type 不染色').toBe(r.illegalBg)
  expect(r.illegal.border, '非法 type 描边回落通用 token').toBe(r.neutral.expectBorder)

  // 选中优先：交互态压过静态语义描边
  expect(r.selected.border, 'selected 描边为 primary（语义色让位）').toBe(r.selected.expectBorder)
})

test('card extra / actions 插槽：包裹双按钮间距均 ≥7px，点击事件正常派发且零告警', async ({ page }) => {
  const errors = await gotoFixture(page, {
    body:
      `<oas-card title="项目卡片">` +
      `<span slot="extra"><oas-button id="k-edit" size="small" type="text">编辑</oas-button><oas-button id="k-del" size="small" type="text">删除</oas-button></span>` +
      `<p>卡片正文</p>` +
      `<div slot="actions"><oas-button id="k-like" size="small">赞同</oas-button><oas-button id="k-comment" size="small" type="primary">评论</oas-button></div>` +
      `</oas-card>`,
    waitFor: ['oas-card', 'oas-button'],
  })
  await page.waitForFunction(
    () => document.querySelector('#k-comment')?.shadowRoot?.querySelector('button') != null,
    null,
    { timeout: 5000 },
  )
  const r = await page.evaluate(() => {
    const measure = (wrapSel: string, a: string, b: string) => {
      const wrap = document.querySelector<HTMLElement>(wrapSel)!
      const r1 = document.querySelector(a)!.getBoundingClientRect()
      const r2 = document.querySelector(b)!.getBoundingClientRect()
      return {
        display: getComputedStyle(wrap).display,
        columnGap: getComputedStyle(wrap).columnGap,
        gap: r2.left - r1.right,
      }
    }
    return {
      extra: measure('span[slot="extra"]', '#k-edit', '#k-del'),
      actions: measure('div[slot="actions"]', '#k-like', '#k-comment'),
      actionsHidden: document.querySelector('oas-card')!.shadowRoot!.querySelector<HTMLElement>('[part="actions"]')!
        .hidden,
    }
  })
  expect(r.actionsHidden).toBe(false)
  for (const [name, m] of [
    ['extra', r.extra],
    ['actions', r.actions],
  ] as const) {
    expect(['flex', 'inline-flex'], `${name} 包裹容器 display`).toContain(m.display)
    expect(m.columnGap, `${name} columnGap`).toBe('8px')
    expect(m.gap, `${name} 包裹容器内双按钮间距应 ≥7px`).toBeGreaterThanOrEqual(7)
  }

  await page.evaluate(() => {
    ;(window as unknown as { __cardClicks: string[] }).__cardClicks = []
    document
      .querySelector('#k-comment')!
      .addEventListener('oas-click', () =>
        (window as unknown as { __cardClicks: string[] }).__cardClicks.push('comment'),
      )
  })
  await page.locator('#k-comment').click()
  expect(await page.evaluate(() => (window as unknown as { __cardClicks: string[] }).__cardClicks)).toEqual(['comment'])
  expect(errors, `console/pageerror 零告警：${errors.join(' | ')}`).toEqual([])
})
