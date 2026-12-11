// 容器查询试点回归（首批四件：transfer / upload / time-select / card）。
//
// 目的：锁定「组件内部适配按**容器宽度**而非视口宽度」这一口径——用例统一是
// 「桌面视口（1280）+ 宿主容器定宽 320px」，只有容器查询生效时组件才会呈现紧凑/堆叠形态；
// 视口媒体查询在此场景下不会触发（这正是迁移要消除的缺陷）。
//
// 口径说明：happy-dom 不计算容器查询布局，几何断言只能在真浏览器里做（本文件）；
// CSS 文本层面的断言（@container 规则与命名容器）在 style-conventions.test.ts。

import { test, expect, type Page } from '@playwright/test'
import { up } from './helpers'

/** 把目标元素包进一个定宽 div（模拟「被嵌入窄栏 / 窄卡片」），返回容器宽度实测值 */
async function wrapIn(page: Page, selector: string, width: number): Promise<number> {
  return page.evaluate(
    ([sel, w]) => {
      const el = document.querySelector(sel as string) as HTMLElement | null
      if (!el) throw new Error(`未找到 ${sel}`)
      const wrap = document.createElement('div')
      wrap.id = 'cq-wrap'
      wrap.style.cssText = `width:${w}px;`
      el.parentElement!.insertBefore(wrap, el)
      wrap.appendChild(el)
      return Math.round(wrap.getBoundingClientRect().width)
    },
    [selector, width],
  )
}

test('transfer：桌面视口 + 320px 容器 → 双面板纵向堆叠；容器放宽后回到横向', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/components/transfer.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#transfer-basic')

  const narrowWrap = await wrapIn(page, '#transfer-basic', 320)
  expect(narrowWrap, '容器宽度应为 320（视口仍是 1280）').toBe(320)

  const narrow = await page.evaluate(() => {
    const host = document.querySelector('#transfer-basic') as HTMLElement
    const panels = [...host.shadowRoot!.querySelectorAll<HTMLElement>('.panel')]
    const actions = host.shadowRoot!.querySelector<HTMLElement>('.actions')!
    const rects = panels.map((p) => p.getBoundingClientRect())
    return {
      containerType: getComputedStyle(host).containerType,
      hostW: Math.round(host.getBoundingClientRect().width),
      firstBottom: Math.round(rects[0]!.bottom),
      secondTop: Math.round(rects[1]!.top),
      panelWs: rects.map((r) => Math.round(r.width)),
      actionsDir: getComputedStyle(actions).flexDirection,
    }
  })
  expect(narrow.containerType, '宿主应是 inline-size 容器').toBe('inline-size')
  expect(narrow.hostW).toBeLessThanOrEqual(320)
  // 纵向堆叠：第二块面板整体在第一块下方（同一列）
  expect(narrow.secondTop, '第二块面板应在第一块下方（纵向堆叠）').toBeGreaterThanOrEqual(narrow.firstBottom)
  for (const w of narrow.panelWs) expect(w, '面板应占满容器宽度').toBeLessThanOrEqual(320)
  expect(narrow.actionsDir, '堆叠时穿梭按钮改横排').toBe('row')

  // 容器放宽 → 回到横向（容器查询随容器宽度变化，不需要改视口）
  await page.evaluate(() => {
    const wrap = document.querySelector('#cq-wrap') as HTMLElement
    wrap.style.width = '900px'
  })
  await expect
    .poll(() =>
      page.evaluate(() => {
        const host = document.querySelector('#transfer-basic') as HTMLElement
        const panels = [...host.shadowRoot!.querySelectorAll<HTMLElement>('.panel')]
        return Math.round(Math.abs(panels[0]!.getBoundingClientRect().top - panels[1]!.getBoundingClientRect().top))
      }),
    )
    .toBeLessThanOrEqual(1)
})

test('upload：320px 容器内打开裁剪框 → 舞台缩放降档；宽容器不缩放', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/components/upload.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#upload-wall')

  const openCrop = async (id: string, width: number) => {
    const opened = await page.evaluate(
      async ([hostId, w]) => {
        if (!customElements.get('oas-upload')) await customElements.whenDefined('oas-upload')
        const cv = document.createElement('canvas')
        cv.width = 640
        cv.height = 480
        const ctx = cv.getContext('2d')!
        ctx.fillStyle = '#0b6cff'
        ctx.fillRect(0, 0, 640, 480)
        const blob = await new Promise<Blob>((res) => cv.toBlob((b) => res(b!), 'image/png'))
        const file = new File([blob], `${hostId}.png`, { type: 'image/png' })
        const host = document.createElement('oas-upload')
        host.id = hostId as string
        host.setAttribute('crop', '')
        host.setAttribute('list-type', 'picture-card')
        host.setAttribute('accept', 'image/*')
        const wrap = document.createElement('div')
        wrap.style.cssText = `width:${w}px;position:fixed;top:80px;left:20px;z-index:9999;`
        wrap.appendChild(host)
        document.body.appendChild(wrap)
        const zone = host.shadowRoot!.querySelector('.zone')!
        const dt = new DataTransfer()
        dt.items.add(file)
        zone.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }))
        return host.id
      },
      [id, width],
    )
    expect(opened).toBe(id)
    // 对话框真的打开（mask 去掉 hidden）——只在真正打开时量缩放才有意义
    await page.waitForFunction(
      (hostId) => {
        const host = document.getElementById(hostId)
        const mask = host?.shadowRoot?.querySelector('.crop-mask')
        return !!mask && !mask.hasAttribute('hidden') && !!host?.shadowRoot?.querySelector('.crop-canvas')
      },
      id,
      { timeout: 8000 },
    )
  }

  await openCrop('cq-upload-narrow', 320)
  const zoomNarrow = await page.evaluate(() => {
    const host = document.getElementById('cq-upload-narrow')!
    const stage = host.shadowRoot!.querySelector<HTMLElement>('.crop-stage')!
    return { zoom: Number(getComputedStyle(stage).zoom || '1'), containerType: getComputedStyle(host).containerType }
  })
  expect(zoomNarrow.containerType, '宿主应是 inline-size 容器').toBe('inline-size')
  expect(zoomNarrow.zoom, '320px 容器应命中 ≤340px 档（0.75 缩放）').toBeLessThanOrEqual(0.75)

  await openCrop('cq-upload-wide', 640)
  const zoomWide = await page.evaluate(() => {
    const host = document.getElementById('cq-upload-wide')!
    const stage = host.shadowRoot!.querySelector<HTMLElement>('.crop-stage')!
    return Number(getComputedStyle(stage).zoom || '1')
  })
  expect(zoomWide, '宽容器不应触发缩放').toBe(1)
})

test('time-select：320px 容器 → 日期列与时段区纵向排布；宽容器回到横向', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/components/time-select.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#ts-schedule')

  await wrapIn(page, '#ts-schedule', 320)
  const narrow = await page.evaluate(() => {
    const host = document.querySelector('#ts-schedule') as HTMLElement
    const picker = host.shadowRoot!.querySelector<HTMLElement>('.picker')!
    const dates = host.shadowRoot!.querySelector<HTMLElement>('.dates')!
    return {
      containerType: getComputedStyle(host).containerType,
      pickerDir: getComputedStyle(picker).flexDirection,
      datesDir: getComputedStyle(dates).flexDirection,
    }
  })
  expect(narrow.containerType).toBe('inline-size')
  expect(narrow.pickerDir, '窄容器下日期/时段纵向排布').toBe('column')
  expect(narrow.datesDir, '日期一横排（可横滚）').toBe('row')

  await page.evaluate(() => {
    ;(document.querySelector('#cq-wrap') as HTMLElement).style.width = '900px'
  })
  await expect
    .poll(() =>
      page.evaluate(() => {
        const host = document.querySelector('#ts-schedule') as HTMLElement
        return getComputedStyle(host.shadowRoot!.querySelector('.picker')!).flexDirection
      }),
    )
    .toBe('row')
})

test('card：横向卡在 320px 容器内堆叠（封面在上），宽容器保持左图右文', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/components/card.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-card[orientation="horizontal"]')

  const makeCard = async (id: string, width: number) => {
    await page.evaluate(
      ([cardId, w]) => {
        const wrap = document.createElement('div')
        wrap.id = `${cardId}-wrap`
        wrap.style.cssText = `width:${w}px;`
        const card = document.createElement('oas-card')
        card.id = cardId as string
        card.setAttribute('orientation', 'horizontal')
        card.setAttribute('title', '容器查询')
        card.setAttribute('cover-src', '/assets/demo-square-1.svg')
        card.textContent = '卡片内文'
        wrap.appendChild(card)
        document.body.appendChild(wrap)
      },
      [id, width],
    )
    await up(page, `#${id}`)
  }

  await makeCard('cq-card-narrow', 320)
  const narrow = await page.evaluate(() => {
    const host = document.getElementById('cq-card-narrow')!
    const card = host.shadowRoot!.querySelector<HTMLElement>('.card')!
    const cover = host.shadowRoot!.querySelector<HTMLElement>('.cover')!
    return {
      cardDir: getComputedStyle(card).flexDirection,
      coverW: Math.round(cover.getBoundingClientRect().width),
      hostW: Math.round(host.getBoundingClientRect().width),
      containerName: getComputedStyle(host.shadowRoot!.querySelector('.card-link')!).containerName,
    }
  })
  expect(narrow.containerName, '卡片容器命名为 oas-card').toBe('oas-card')
  expect(narrow.cardDir, '窄容器下横向卡应堆叠').toBe('column')
  expect(narrow.coverW, '堆叠后封面占满卡片宽度').toBeGreaterThanOrEqual(narrow.hostW - 4)

  await makeCard('cq-card-wide', 640)
  const wide = await page.evaluate(() => {
    const host = document.getElementById('cq-card-wide')!
    const card = host.shadowRoot!.querySelector<HTMLElement>('.card')!
    const cover = host.shadowRoot!.querySelector<HTMLElement>('.cover')!
    return {
      cardDir: getComputedStyle(card).flexDirection,
      ratio: cover.getBoundingClientRect().width / host.getBoundingClientRect().width,
    }
  })
  expect(wide.cardDir, '宽容器保持横向（左图右文）').toBe('row')
  expect(wide.ratio, '宽容器下封面列约占 40%').toBeGreaterThan(0.3)
  expect(wide.ratio).toBeLessThan(0.5)
})
