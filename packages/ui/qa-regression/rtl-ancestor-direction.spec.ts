// 外层 dir="rtl" 祖先下菜单方向一致性真浏览器回归（menu / menubar 局部 computed 回退 + SSR 门控 + menu 首帧微任务校准）：
// 根因：菜单组件 host 位于 shadow 内或 portal 桥接子树时 closest('[dir]') 不穿 shadow 边界 / 脱离外层物理祖先，
// 而 CSS direction 已继承为 rtl——共享 isRtl 默认不读 computed，导致 data-rtl / 键盘 / 镜像箭头漏判；
// 另有 portal 搬移同步栈内菜单首次 update 早于 portal 宿主 inline direction 写入，需微任务校准首帧收敛。
// happy-dom 不把 dir attribute 计入 computed direction，本组回归必须在真浏览器跑（三引擎项目均覆盖 qa-regression）。
import { test, expect } from '@playwright/test'
import { gotoFixture } from './helpers'

interface MbRefs {
  rtlOff: HTMLElement
  ltrOff: HTMLElement
  rtlPortal: HTMLElement
}

type MbRefKey = keyof MbRefs

const MB_ITEMS = JSON.stringify([
  {
    label: '文件',
    value: 'file',
    children: [
      {
        label: '新建',
        value: 'new',
        children: [{ label: '子文档', value: 'sub-doc' }],
      },
      { label: '打开', value: 'open' },
    ],
  },
  { label: '视图', value: 'view', children: [{ label: '放大', value: 'zoom-in' }] },
])

test('外层 <div dir="rtl"> 下 dropdown 内嵌 oas-menu 的 portal 与 portal="off" 态 data-rtl 一致为 true', async ({
  page,
}) => {
  const errors = await gotoFixture(page, { waitFor: ['oas-dropdown', 'oas-menu'] })
  await page.evaluate(() => {
    const wrap = document.createElement('div')
    wrap.id = 'outer-rtl'
    wrap.setAttribute('dir', 'rtl')
    wrap.style.cssText = 'padding:16px;'
    document.body.appendChild(wrap)

    const ddPortal = document.createElement('oas-dropdown')
    ddPortal.id = 'dd-portal'
    ddPortal.setAttribute('trigger', 'click')
    ddPortal.innerHTML = '<oas-dropdown-item value="a">菜单项甲</oas-dropdown-item>'
    const ddOff = document.createElement('oas-dropdown')
    ddOff.id = 'dd-off'
    ddOff.setAttribute('trigger', 'click')
    ddOff.setAttribute('portal', 'off')
    ddOff.innerHTML = '<oas-dropdown-item value="b">菜单项乙</oas-dropdown-item>'
    wrap.appendChild(ddPortal)
    wrap.appendChild(ddOff)
    ddPortal.setAttribute('open', '')
    ddOff.setAttribute('open', '')
  })

  await expect
    .poll(() =>
      page.evaluate(() => {
        const portalHost = document.querySelector('.oas-portal-dropdown')
        const ddOff = document.getElementById('dd-off')
        const mInPortal = portalHost?.shadowRoot?.querySelector('oas-menu')
        const mInOff = ddOff?.shadowRoot?.querySelector('oas-menu')
        return Boolean(mInPortal && mInOff && ddOff?.hasAttribute('open'))
      }),
    )
    .toBe(true)

  // 收敛后再读一次 data-rtl（微任务校准在 page.evaluate 返回前已完成）
  await expect
    .poll(() =>
      page.evaluate(() => {
        const portalHost = document.querySelector('.oas-portal-dropdown')!
        const ddOff = document.getElementById('dd-off')!
        const menuInPortal = portalHost.shadowRoot!.querySelector('oas-menu')!
        const menuInOff = ddOff.shadowRoot!.querySelector('oas-menu')!
        return { off: menuInOff.hasAttribute('data-rtl'), portal: menuInPortal.hasAttribute('data-rtl') }
      }),
    )
    .toEqual({ off: true, portal: true })

  const state = await page.evaluate(() => {
    const ddPortal = document.getElementById('dd-portal')!
    const ddOff = document.getElementById('dd-off')!
    const portalHost = document.querySelector('.oas-portal-dropdown')!
    const menuInPortal = portalHost.shadowRoot!.querySelector('oas-menu')!
    const menuInOff = ddOff.shadowRoot!.querySelector('oas-menu')!
    return {
      portalStillOpen: ddPortal.hasAttribute('open'),
      offStillOpen: ddOff.hasAttribute('open'),
      menuInPortalHost: portalHost.shadowRoot!.contains(menuInPortal),
      menuInDropdownShadowOff: ddOff.shadowRoot!.contains(menuInOff),
      portalDataRtl: menuInPortal.hasAttribute('data-rtl'),
      offDataRtl: menuInOff.hasAttribute('data-rtl'),
      portalComputedDir: getComputedStyle(menuInPortal).direction,
      offComputedDir: getComputedStyle(menuInOff).direction,
    }
  })
  expect(state.portalStillOpen && state.offStillOpen, '两个对照菜单都应保持打开').toBe(true)
  expect(state.menuInPortalHost, 'portal 态内嵌菜单确实已搬入 portal 宿主').toBe(true)
  expect(state.menuInDropdownShadowOff, 'portal="off" 态内嵌菜单留在 dropdown shadow 内').toBe(true)
  expect(state.portalComputedDir, 'portal 态 CSS computed direction 已为 rtl').toBe('rtl')
  expect(state.offComputedDir, 'portal="off" 态 CSS computed direction 已为 rtl').toBe('rtl')
  expect(state.offDataRtl, 'portal="off" 态 menu data-rtl 应为 true').toBe(true)
  expect(state.portalDataRtl, 'portal 态 menu data-rtl 应为 true').toBe(true)
  expect(state.portalDataRtl, '两种形态 data-rtl 必须一致').toBe(state.offDataRtl)
  expect(errors).toEqual([])
})

test('外层 <div dir="rtl"> 下跨 shadow 的 oas-menubar data-rtl 与宿主/portal 箭头镜像一致（含 LTR 对照）', async ({
  page,
}) => {
  const errors = await gotoFixture(page, { waitFor: ['oas-menubar'] })
  await page.evaluate((itemsJson) => {
    const mk = (id: string, dir: string, portal?: string) => {
      const wrap = document.createElement('div')
      wrap.id = id
      wrap.setAttribute('dir', dir)
      wrap.style.cssText = 'padding:12px;display:inline-block;'
      const shHost = document.createElement('div')
      wrap.appendChild(shHost)
      document.body.appendChild(wrap)
      const sr = shHost.attachShadow({ mode: 'open' })
      const mb = document.createElement('oas-menubar')
      mb.setAttribute('items', itemsJson)
      if (portal) mb.setAttribute('portal', portal)
      sr.appendChild(mb)
      return mb
    }
    // portal="off" 组（跨 shadow）测宿主 shadow 内箭头；portal 组挂在 <div dir="rtl"> 的 light DOM
    // （portalActive 要求 getRootNode() === document，内嵌 shadow 会自动回退原位），测 body 级 portal 宿主箭头。
    const pWrap = document.createElement('div')
    pWrap.id = 'mb-rtl-portal-wrap'
    pWrap.setAttribute('dir', 'rtl')
    pWrap.style.cssText = 'padding:12px;display:block;'
    const pMb = document.createElement('oas-menubar')
    pMb.setAttribute('items', itemsJson)
    pWrap.appendChild(pMb)
    document.body.appendChild(pWrap)
    const refs: MbRefs = {
      rtlOff: mk('mb-rtl-off-wrap', 'rtl', 'off'),
      ltrOff: mk('mb-ltr-off-wrap', 'ltr', 'off'),
      rtlPortal: pMb,
    }
    ;(window as unknown as { __mbRefs: MbRefs }).__mbRefs = refs
  }, MB_ITEMS)

  await expect
    .poll(() =>
      page.evaluate(() => {
        const refs = (window as unknown as { __mbRefs: MbRefs }).__mbRefs
        return {
          rtlOff: refs.rtlOff.hasAttribute('data-rtl'),
          ltrOff: refs.ltrOff.hasAttribute('data-rtl'),
          rtlPortal: refs.rtlPortal.hasAttribute('data-rtl'),
          rtlComputedDir: getComputedStyle(refs.rtlOff).direction,
        }
      }),
    )
    .toEqual({ rtlOff: true, ltrOff: false, rtlPortal: true, rtlComputedDir: 'rtl' })

  // 箭头测量点须先打开菜单并确认目标可见（rect.width > 0）：
  // Chromium 对 display:none 子树的 computed transform 恒返回 none，未展开直接读会把镜像误判为 scaleX=1。
  const clickTopFile = (key: MbRefKey) =>
    page.evaluate((k) => {
      const refs = (window as unknown as { __mbRefs: MbRefs }).__mbRefs
      refs[k].shadowRoot!.querySelector<HTMLElement>('[part="top-item"][data-value="file"]')?.click()
    }, key)

  const readVisibleHostArrow = (key: MbRefKey) =>
    page.evaluate((k) => {
      const scaleX = (el: Element): number => {
        const t = getComputedStyle(el).transform
        if (!t || t === 'none') return 1
        if (t.startsWith('matrix3d(')) return Number(t.slice('matrix3d('.length).split(',')[0])
        const m = t.match(/^matrix\(([^,]+),/)
        return m ? Number(m[1]) : Number.NaN
      }
      const refs = (window as unknown as { __mbRefs: MbRefs }).__mbRefs
      const mb = refs[k]
      const svg = mb.shadowRoot!.querySelector('[part="submenu"].open [part="item"][aria-haspopup] .arrow svg')
      if (!svg || svg.getBoundingClientRect().width <= 0) return null
      return {
        dataRtl: mb.hasAttribute('data-rtl'),
        arrowScaleX: scaleX(svg),
        rectW: svg.getBoundingClientRect().width,
      }
    }, key)

  // readVisibleHostArrow 仅在目标箭头可见（rect.width > 0）时返回数值对象，不可见返回 null；
  // poll 直接对完整语义对象做精确相等断言（不放宽为 truthy/non-null）。
  await clickTopFile('rtlOff')
  await expect
    .poll(() => readVisibleHostArrow('rtlOff'))
    .toEqual({
      dataRtl: true,
      arrowScaleX: expect.closeTo(-1, 5),
      rectW: expect.any(Number),
    })

  await clickTopFile('ltrOff')
  await expect
    .poll(() => readVisibleHostArrow('ltrOff'))
    .toEqual({
      dataRtl: false,
      arrowScaleX: expect.closeTo(1, 5),
      rectW: expect.any(Number),
    })

  await clickTopFile('rtlPortal')
  await expect
    .poll(() =>
      page.evaluate(() => {
        const scaleX = (el: Element): number => {
          const t = getComputedStyle(el).transform
          if (!t || t === 'none') return 1
          if (t.startsWith('matrix3d(')) return Number(t.slice('matrix3d('.length).split(',')[0])
          const m = t.match(/^matrix\(([^,]+),/)
          return m ? Number(m[1]) : Number.NaN
        }
        const hosts = [...document.querySelectorAll<HTMLElement>('.oas-portal-menubar')].filter((h) => {
          const ul = h.shadowRoot?.querySelector('ul.submenu[data-parent="file"]')
          const svg = ul?.querySelector('[part="item"][aria-haspopup] .arrow svg')
          return ul != null && svg != null && svg.getBoundingClientRect().width > 0
        })
        if (hosts.length === 0) return null
        const ph = hosts[0]!
        const ul = ph.shadowRoot!.querySelector('ul.submenu[data-parent="file"]')!
        const svg = ul.querySelector<HTMLElement>('[part="item"][aria-haspopup] .arrow svg')!
        return {
          panelInPortalHost: ph.shadowRoot!.contains(ul),
          portalHasDataRtl: ph.hasAttribute('data-rtl'),
          portalArrowScaleX: scaleX(svg),
          portalRectW: svg.getBoundingClientRect().width,
        }
      }),
    )
    .toEqual({
      panelInPortalHost: true,
      portalHasDataRtl: true,
      portalArrowScaleX: expect.closeTo(-1, 5),
      portalRectW: expect.any(Number),
    })

  expect(errors).toEqual([])
})
