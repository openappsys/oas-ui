// portal 宿主 `:host` 样式泄漏治理回归：门户宿主是 fixed 全视口透明脚手架（pointer-events:none），
// 消费方 STYLE 注入宿主 shadow 后，组件 `:host` 规则不得把宿主压成控件宽色条、画上背景/边框/圆角/阴影，
// 也不得给宿主留下 overflow 裁剪/滚动容器或 transform 包含块改写。几何与样式归宿主脚手架契约。
//
// 覆盖：
// 1. 宽度压缩型代表（select 220px、cascader 240px）：宿主满视口 + 透明无描边阴影 + 面板可见可交互；
// 2. 溢出/圆角型代表（table 过滤面板 overflow:hidden + border-radius）：宿主 overflow:visible + 圆角 0；
// 3. 设施层直接对抗样式（:host 与 :host([data-state]) 全画色/几何/变换/过渡属性）统一兜底 + destroy 原位还原；
// 4. 契约保全：打印媒体仍隐藏宿主（守卫不得压掉 PRINT_HIDE_CSS）、:host 自定义属性仍继承进宿主内面板。

import { expect, test, type Page } from '@playwright/test'
import { gotoFixture, up } from './helpers'

interface HostMetrics {
  bg: string
  boxShadow: string
  minWidth: string
  borderWidths: string[]
  radii: string[]
  overflowX: string
  overflowY: string
  transform: string
  position: string
  display: string
  pointerEvents: string
  transitionDuration: string
  width: number
  height: number
  left: number
  top: number
  vw: number
  vh: number
}

/** 在页面内按 owner 反查 fixture 自己的 portal 宿主（排除页面其它同组件会话干扰） */
async function findFixtureHost(page: Page, ownerId: string, cls: string): Promise<boolean> {
  await page.waitForFunction(
    ({ id, klass }) => {
      const owner = document.getElementById(id)
      if (!owner) return false
      return [...document.querySelectorAll<HTMLElement>(`.${klass}`)].some(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === owner,
      )
    },
    { id: ownerId, klass: cls },
    { timeout: 5000, polling: 100 },
  )
  return true
}

async function readHostMetrics(page: Page, ownerId: string, cls: string): Promise<HostMetrics> {
  return page.evaluate(
    ({ id, klass }) => {
      const owner = document.getElementById(id)
      const host = [...document.querySelectorAll<HTMLElement>(`.${klass}`)].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === owner,
      )
      if (!host) throw new Error(`fixture portal 宿主不存在: ${klass} for ${id}`)
      const cs = getComputedStyle(host)
      const r = host.getBoundingClientRect()
      return {
        bg: cs.backgroundColor,
        boxShadow: cs.boxShadow,
        minWidth: cs.minWidth,
        borderWidths: [cs.borderTopWidth, cs.borderRightWidth, cs.borderBottomWidth, cs.borderLeftWidth],
        radii: [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius],
        overflowX: cs.overflowX,
        overflowY: cs.overflowY,
        transform: cs.transform,
        position: cs.position,
        display: cs.display,
        pointerEvents: cs.pointerEvents,
        transitionDuration: cs.transitionDuration,
        width: r.width,
        height: r.height,
        left: r.left,
        top: r.top,
        vw: window.innerWidth,
        vh: window.innerHeight,
      }
    },
    { id: ownerId, klass: cls },
  )
}

function expectScaffoldHost(m: HostMetrics): void {
  expect(m.bg, '宿主 backgroundColor 透明').toBe('rgba(0, 0, 0, 0)')
  expect(m.boxShadow, '宿主无 box-shadow').toBe('none')
  expect(m.minWidth, '宿主 min-width 归零（reserve-width 的 :host min-width 不顶宽宿主）').toBe('0px')
  expect(m.borderWidths, '宿主四边 border 宽度为 0').toEqual(['0px', '0px', '0px', '0px'])
  expect(m.radii, '宿主圆角归零').toEqual(['0px', '0px', '0px', '0px'])
  expect(m.overflowX, '宿主 overflow-x 保持 visible 不裁剪面板').toBe('visible')
  expect(m.overflowY, '宿主 overflow-y 保持 visible 不裁剪面板').toBe('visible')
  expect(m.transform, '宿主无 transform（不改写 fixed 后代包含块）').toBe('none')
  expect(m.position, '宿主 position 保持 fixed').toBe('fixed')
  expect(m.display, '宿主 display 保持 block').toBe('block')
  expect(m.pointerEvents, '宿主 pointer-events 保持 none 不吞页面点击').toBe('none')
  expect(
    m.transitionDuration.split(',').every((d) => Number.parseFloat(d) === 0),
    `宿主过渡时长全为 0（实际 transitionDuration=${m.transitionDuration}）`,
  ).toBe(true)
  expect(Math.round(m.width), '宿主宽度铺满视口（不被压成控件宽色条）').toBe(Math.round(m.vw))
  expect(Math.round(m.height), '宿主高度铺满视口').toBe(Math.round(m.vh))
  expect(Math.round(m.left), '宿主左缘贴视口左缘').toBe(0)
  expect(Math.round(m.top), '宿主顶缘贴视口顶缘').toBe(0)
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
})

test('select portal 打开：宿主满视口透明无溢出/圆角泄漏，面板可见且选项点选生效', async ({ page }) => {
  const errors = await gotoFixture(page, { waitFor: ['oas-select'] })
  await page.evaluate(() => {
    const el = document.createElement('oas-select')
    el.id = 'qa-host-guard-select'
    el.setAttribute('portal', 'on')
    el.style.cssText = 'position:fixed;top:60px;left:640px;width:220px'
    el.setAttribute(
      'options',
      JSON.stringify([
        { label: '选项甲', value: 'a' },
        { label: '选项乙', value: 'b' },
      ]),
    )
    document.body.appendChild(el)
  })
  await up(page, '#qa-host-guard-select')
  await page.locator('#qa-host-guard-select .trigger').click()
  await findFixtureHost(page, 'qa-host-guard-select', 'oas-portal-select')
  await page.waitForFunction(
    () => {
      const owner = document.getElementById('qa-host-guard-select')
      const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-select')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === owner,
      )
      const panel = host?.shadowRoot?.querySelector<HTMLElement>('.dropdown')
      return !!panel && getComputedStyle(panel).display !== 'none'
    },
    undefined,
    { timeout: 5000, polling: 100 },
  )
  expectScaffoldHost(await readHostMetrics(page, 'qa-host-guard-select', 'oas-portal-select'))

  // 面板本身未被守卫破坏：选项在宿主 shadow 内真实渲染，点击第二项更新 value 并收起
  const optionCount = await page.locator('.oas-portal-select [role="option"]').count()
  expect(optionCount, 'portal 内选项渲染完整').toBe(2)
  await page.locator('.oas-portal-select [role="option"]').nth(1).click()
  await expect(page.locator('#qa-host-guard-select')).toHaveAttribute('value', 'b')
  expect(errors, 'console/pageerror 零告警').toEqual([])
})

test('select reserve-width portal：:host min-width（--oas-select-reserve）不顶宽宿主', async ({ page }) => {
  const errors = await gotoFixture(page, { waitFor: ['oas-select'] })
  await page.evaluate(() => {
    const el = document.createElement('oas-select')
    el.id = 'qa-host-guard-select-reserve'
    el.setAttribute('portal', 'on')
    el.setAttribute('reserve-width', '')
    el.style.cssText = 'position:fixed;top:40px;left:10px;width:100px'
    el.setAttribute(
      'options',
      JSON.stringify([{ label: '这是一个非常非常非常非常非常长的选项标签文本用来撑大预留宽度', value: 'long' }]),
    )
    document.body.appendChild(el)
  })
  await up(page, '#qa-host-guard-select-reserve')
  await page.locator('#qa-host-guard-select-reserve .trigger').click()
  await findFixtureHost(page, 'qa-host-guard-select-reserve', 'oas-portal-select')
  expectScaffoldHost(await readHostMetrics(page, 'qa-host-guard-select-reserve', 'oas-portal-select'))
  expect(errors, 'console/pageerror 零告警').toEqual([])
})

test('cascader portal 打开：宿主满视口透明无宽度泄漏（240px :host 宽度不压宿主）', async ({ page }) => {
  const errors = await gotoFixture(page, { waitFor: ['oas-cascader'] })
  await page.evaluate(() => {
    const el = document.createElement('oas-cascader')
    el.id = 'qa-host-guard-cascader'
    el.setAttribute('portal', 'on')
    el.style.cssText = 'position:fixed;top:80px;left:520px;width:240px'
    el.setAttribute(
      'options',
      JSON.stringify([
        { label: '甲省', value: 'a', children: [{ label: '甲市', value: 'a1' }] },
        { label: '乙省', value: 'b', children: [{ label: '乙市', value: 'b1' }] },
      ]),
    )
    document.body.appendChild(el)
  })
  await up(page, '#qa-host-guard-cascader')
  await page.locator('#qa-host-guard-cascader [part="trigger"]').click()
  await findFixtureHost(page, 'qa-host-guard-cascader', 'oas-portal-cascader')
  await page.waitForFunction(
    () => {
      const owner = document.getElementById('qa-host-guard-cascader')
      const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-cascader')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === owner,
      )
      const panel = host?.shadowRoot?.querySelector<HTMLElement>('.dropdown')
      return !!panel && panel.classList.contains('open') && panel.getBoundingClientRect().width > 0
    },
    undefined,
    { timeout: 5000, polling: 100 },
  )
  expectScaffoldHost(await readHostMetrics(page, 'qa-host-guard-cascader', 'oas-portal-cascader'))
  expect(errors, 'console/pageerror 零告警').toEqual([])
})

test('table 过滤面板 portal：宿主无 overflow:hidden / border-radius 泄漏，面板可点选过滤', async ({ page }) => {
  const errors = await gotoFixture(page, { waitFor: ['oas-table'] })
  await page.evaluate(() => {
    const el = document.createElement('oas-table')
    el.id = 'qa-host-guard-table'
    el.setAttribute('portal', 'on')
    el.setAttribute(
      'columns',
      JSON.stringify([
        { key: 'name', title: '名称', filterable: true },
        { key: 'age', title: '年龄' },
      ]),
    )
    el.setAttribute(
      'data',
      JSON.stringify([
        { name: '甲', age: 1 },
        { name: '乙', age: 2 },
      ]),
    )
    document.body.appendChild(el)
  })
  await up(page, '#qa-host-guard-table')
  await page.evaluate(() => {
    const el = document.getElementById('qa-host-guard-table')!
    ;(el.shadowRoot?.querySelector('th[data-key="name"] .filter-btn') as HTMLElement | null)?.click()
  })
  await findFixtureHost(page, 'qa-host-guard-table', 'oas-portal-table-filter')
  await page.waitForFunction(
    () => {
      const owner = document.getElementById('qa-host-guard-table')
      const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-table-filter')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === owner,
      )
      const panel = host?.shadowRoot?.querySelector<HTMLElement>('.filter-panel')
      return !!panel && panel.getBoundingClientRect().width > 50
    },
    undefined,
    { timeout: 5000, polling: 100 },
  )
  expectScaffoldHost(await readHostMetrics(page, 'qa-host-guard-table', 'oas-portal-table-filter'))

  // 面板交互不被守卫影响：点选候选后关闭回收宿主
  await page.evaluate(() => {
    const owner = document.getElementById('qa-host-guard-table')
    const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-table-filter')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === owner,
    )
    ;(host?.shadowRoot?.querySelector('.filter-option') as HTMLElement | null)?.click()
  })
  await page.waitForFunction(
    () =>
      ![...document.querySelectorAll<HTMLElement>('.oas-portal-table-filter')].some(
        (h) =>
          (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner ===
          document.getElementById('qa-host-guard-table'),
      ),
    undefined,
    { timeout: 5000, polling: 100 },
  )
  expect(errors, 'console/pageerror 零告警').toEqual([])
})

test('设施层直测：对抗 :host 与 :host([data-state]) 画色/几何/变换/过渡全被守卫兜底，destroy 原位还原', async ({
  page,
}) => {
  const errors = await gotoFixture(page, { waitFor: [] })
  const r = await page.evaluate(async () => {
    const portalUrl = '/__qa_dist_ui__/shared/overlay-portal.js'
    const { mountOverlayPortal } = (await import(portalUrl)) as {
      mountOverlayPortal: (opts: {
        component: string
        style: string
        panel: HTMLElement
        owner: HTMLElement
        mirrorHostAttrs?: string[]
        zIndex?: string
      }) => { host: HTMLElement; destroy(): void } | null
    }
    const owner = document.createElement('div')
    owner.id = 'qa-direct-hostile-owner'
    owner.setAttribute('data-state', 'on')
    const root = owner.attachShadow({ mode: 'open' })
    const panel = document.createElement('div')
    panel.className = 'panel'
    panel.textContent = '面板内容'
    root.appendChild(panel)
    document.body.appendChild(owner)
    const style = `
      :host {
        width: 96px; height: 48px; background: rgb(10, 20, 30); box-shadow: 0 0 12px rgb(1, 2, 3);
        border: 6px solid rgb(4, 5, 6); border-radius: 18px; margin: 14px; padding: 11px;
        overflow: hidden; transform: scale(0.5); transition: width 0.8s linear;
      }
      :host([data-state='on']) { background: rgb(200, 10, 20); width: 120px; box-shadow: 2px 2px 8px rgb(0, 0, 0); }
      .panel { position: fixed; top: 20px; left: 30px; width: 160px; height: 60px; background: var(--oas-color-bg, #fff); }
    `
    const session = mountOverlayPortal({
      component: 'qa-hostile',
      style,
      panel,
      owner,
      mirrorHostAttrs: ['data-state'],
      zIndex: '5000',
    })!
    const host = session.host
    const cs = getComputedStyle(host)
    const rect = host.getBoundingClientRect()
    const pRect = panel.getBoundingClientRect()
    const during = {
      bg: cs.backgroundColor,
      boxShadow: cs.boxShadow,
      minWidth: cs.minWidth,
      borderWidths: [cs.borderTopWidth, cs.borderRightWidth, cs.borderBottomWidth, cs.borderLeftWidth],
      radii: [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius],
      overflowX: cs.overflowX,
      overflowY: cs.overflowY,
      transform: cs.transform,
      position: cs.position,
      display: cs.display,
      pointerEvents: cs.pointerEvents,
      transitionDuration: cs.transitionDuration,
      width: rect.width,
      height: rect.height,
      left: rect.left,
      top: rect.top,
      vw: window.innerWidth,
      vh: window.innerHeight,
      panelVisible: pRect.width === 160 && getComputedStyle(panel).display !== 'none',
    }
    session.destroy()
    return {
      during,
      panelBackInOwner: owner.shadowRoot!.contains(panel),
      hostRemoved: !host.isConnected,
    }
  })
  expectScaffoldHost(r.during)
  expect(r.during.panelVisible, '宿主内 fixed 面板仍按视口正常渲染').toBe(true)
  expect(r.panelBackInOwner, 'destroy 后面板原位归还 owner shadow').toBe(true)
  expect(r.hostRemoved, 'destroy 后宿主移除无残留').toBe(true)
  expect(errors, 'console/pageerror 零告警').toEqual([])
})

test('top-layer 后端（modal 模态 dialog/surface 与非模态 popover）：守卫与顶层宿主复位共存且打印隐藏仍生效', async ({
  page,
}) => {
  const errors = await gotoFixture(page, { waitFor: ['oas-modal'] })
  for (const [id, noMask] of [
    ['qa-toplayer-modal', false],
    ['qa-toplayer-popover', true],
  ] as const) {
    await page.evaluate(
      ({ ownerId, nm }) => {
        const m = document.createElement('oas-modal')
        m.id = ownerId
        m.setAttribute('top-layer', '')
        if (nm) m.setAttribute('no-mask', '')
        m.setAttribute('visible', '')
        document.body.appendChild(m)
      },
      { ownerId: id, nm: noMask },
    )
    await up(page, `#${id}`)
    await page.waitForFunction(
      (ownerId) => {
        const owner = document.getElementById(ownerId)
        return [...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].some(
          (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === owner,
        )
      },
      id,
      { timeout: 5000, polling: 100 },
    )
    const screen = await page.evaluate((ownerId) => {
      const owner = document.getElementById(ownerId)
      const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === owner,
      )!
      // 承载 shadow 的 shadowHost（普通 div、popover div 或 dialog 内 surface）由守卫直接约束
      const shadowHost = host.shadowRoot!.host as HTMLElement
      const scs = getComputedStyle(shadowHost)
      const sr = shadowHost.getBoundingClientRect()
      const hcs = getComputedStyle(host)
      return {
        shadowW: sr.width,
        shadowH: sr.height,
        shadowLeft: sr.left,
        shadowTop: sr.top,
        shadowBg: scs.backgroundColor,
        shadowOverflowX: scs.overflowX,
        shadowBorderTopWidth: scs.borderTopWidth,
        hostBg: hcs.backgroundColor,
        hostPosition: hcs.position,
        vw: window.innerWidth,
        vh: window.innerHeight,
      }
    }, id)
    expect(Math.round(screen.shadowW)).toBe(Math.round(screen.vw))
    expect(Math.round(screen.shadowH)).toBe(Math.round(screen.vh))
    expect(Math.round(screen.shadowLeft)).toBe(0)
    expect(Math.round(screen.shadowTop)).toBe(0)
    expect(screen.shadowBg).toBe('rgba(0, 0, 0, 0)')
    expect(screen.shadowOverflowX).toBe('visible')
    expect(screen.shadowBorderTopWidth).toBe('0px')
    expect(screen.hostBg).toBe('rgba(0, 0, 0, 0)')
    expect(screen.hostPosition).toBe('fixed')

    await page.emulateMedia({ media: 'print' })
    await page.waitForFunction(
      (ownerId) => {
        const owner = document.getElementById(ownerId)
        const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].find(
          (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === owner,
        )
        return !!host?.shadowRoot && getComputedStyle(host.shadowRoot.host as HTMLElement).display === 'none'
      },
      id,
      { timeout: 5000, polling: 100 },
    )
    await page.emulateMedia({ media: 'screen' })
    await page.waitForFunction(
      (ownerId) => {
        const owner = document.getElementById(ownerId)
        const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].find(
          (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === owner,
        )
        return !!host?.shadowRoot && getComputedStyle(host.shadowRoot.host as HTMLElement).display === 'block'
      },
      id,
      { timeout: 5000, polling: 100 },
    )

    await page.evaluate((ownerId) => {
      document.getElementById(ownerId)?.remove()
    }, id)
    await page.waitForFunction(
      (ownerId) =>
        ![...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].some(
          (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner?.id === ownerId,
        ),
      id,
      { timeout: 5000, polling: 100 },
    )
  }
  expect(errors, 'console/pageerror 零告警').toEqual([])
})

test('守卫契约保全：打印媒体仍隐藏宿主（print 规则后位胜），切回屏幕恢复打开态', async ({ page }) => {
  await gotoFixture(page, { waitFor: ['oas-select'] })
  await page.evaluate(() => {
    const el = document.createElement('oas-select')
    el.id = 'qa-print-select'
    el.setAttribute('portal', 'on')
    el.setAttribute('options', JSON.stringify([{ label: 'A', value: 'a' }]))
    document.body.appendChild(el)
  })
  await up(page, '#qa-print-select')
  await page.locator('#qa-print-select .trigger').click()
  await findFixtureHost(page, 'qa-print-select', 'oas-portal-select')

  await page.emulateMedia({ media: 'print' })
  await page.waitForFunction(
    () => {
      const owner = document.getElementById('qa-print-select')
      const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-select')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === owner,
      )
      return !!host && getComputedStyle(host).display === 'none'
    },
    undefined,
    { timeout: 5000, polling: 100 },
  )
  await page.emulateMedia({ media: 'screen' })
  await page.waitForFunction(
    () => {
      const owner = document.getElementById('qa-print-select')
      const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-select')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === owner,
      )
      return !!host && getComputedStyle(host).display === 'block'
    },
    undefined,
    { timeout: 5000, polling: 100 },
  )
  expectScaffoldHost(await readHostMetrics(page, 'qa-print-select', 'oas-portal-select'))
})

test('守卫契约保全：:host 上的自定义属性定义不被清掉，仍继承进宿主 shadow 内面板', async ({ page }) => {
  await gotoFixture(page, { waitFor: ['oas-select'] })
  await page.evaluate(() => {
    const el = document.createElement('oas-select')
    el.id = 'qa-vars-select'
    el.setAttribute('portal', 'on')
    el.setAttribute('options', JSON.stringify([{ label: 'A', value: 'a' }]))
    document.body.appendChild(el)
  })
  await up(page, '#qa-vars-select')
  await page.locator('#qa-vars-select .trigger').click()
  await findFixtureHost(page, 'qa-vars-select', 'oas-portal-select')
  const vars = await page.evaluate(() => {
    const owner = document.getElementById('qa-vars-select')
    const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-select')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === owner,
    )
    const panel = host?.shadowRoot?.querySelector<HTMLElement>('.dropdown')
    if (!panel) return { dropdownH: '', ch: '' }
    const pcs = getComputedStyle(panel)
    return {
      dropdownH: pcs.getPropertyValue('--oas-select-dropdown-height').trim(),
      ch: pcs.getPropertyValue('--_ch').trim(),
    }
  })
  expect(vars.dropdownH, ':host 自定义属性 --oas-select-dropdown-height 仍下发到面板').toMatch(/^\d+(?:\.\d+)?px$/)
  expect(vars.ch, ':host 自定义属性 --_ch 仍下发到面板').toMatch(/\d/)
})
