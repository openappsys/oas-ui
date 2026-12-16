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
    // 对话框真的打开（mask 去掉 hidden）——只在真正打开时量缩放才有意义。
    // 默认 portal 形态下遮罩位于按 owner 配对的 .oas-portal-upload-crop shadow，原位形态回退组件 shadow。
    await page.waitForFunction(
      (hostId) => {
        const host = document.getElementById(hostId)
        if (!host) return false
        const portal = [...document.querySelectorAll<HTMLElement>('.oas-portal-upload-crop')].find(
          (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === host,
        )
        const root = portal?.shadowRoot ?? host.shadowRoot
        const mask = root?.querySelector('.crop-mask')
        return !!mask && !mask.hasAttribute('hidden') && !!root?.querySelector('.crop-canvas')
      },
      id,
      { timeout: 8000 },
    )
  }

  const readCropStage = (hostId: string) =>
    page.evaluate((id) => {
      const host = document.getElementById(id)!
      const portal = [...document.querySelectorAll<HTMLElement>('.oas-portal-upload-crop')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === host,
      )
      const root = (portal?.shadowRoot ?? host.shadowRoot)!
      const stage = root.querySelector<HTMLElement>('.crop-stage')!
      return {
        zoom: Number(getComputedStyle(stage).zoom || '1'),
        containerType: getComputedStyle(host).containerType,
        hostScale: host.getAttribute('data-crop-scale'),
        mirrorScale: portal?.getAttribute('data-crop-scale') ?? null,
      }
    }, hostId)

  await openCrop('cq-upload-narrow', 320)
  const zoomNarrow = await readCropStage('cq-upload-narrow')
  expect(zoomNarrow.containerType, '宿主应是 inline-size 容器').toBe('inline-size')
  expect(zoomNarrow.zoom, '320px 容器应命中 ≤340px 档（0.75 缩放）').toBeCloseTo(0.75, 3)
  expect(zoomNarrow.hostScale).toBe('xs')
  expect(zoomNarrow.mirrorScale, 'portal 宿主镜像窄档标记').toBe('xs')

  await openCrop('cq-upload-wide', 640)
  const zoomWide = await readCropStage('cq-upload-wide')
  expect(zoomWide.zoom, '宽容器不应触发缩放').toBe(1)
  expect(zoomWide.hostScale).toBeNull()
  expect(zoomWide.mirrorScale).toBeNull()

  // 开态移除两个实例：回收各自 portal 宿主，不留孤儿
  await page.evaluate(() => {
    document.getElementById('cq-upload-narrow')!.remove()
    document.getElementById('cq-upload-wide')!.remove()
  })
  expect(await page.evaluate(() => document.querySelectorAll('.oas-portal-upload-crop').length)).toBe(0)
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

// ===== 第二阶段：grid span 口径 / masonry·category·matrix 迁移 / flex·space opt-in =====
//
// 统一口径：桌面视口（1280）+ 宿主容器定宽——只有容器口径生效时才会呈现窄形态；
// 视口口径在此场景下不会切换（这正是容器口径要解决的情形）。

/** 在页面里新建一个定宽宿主盒并放一个组件进去（返回宿主 id） */
async function mountInBox(
  page: Page,
  id: string,
  tag: string,
  width: number,
  attrs: Record<string, string>,
  innerHtml = '',
): Promise<void> {
  await page.evaluate(
    ([boxId, tagName, w, attrEntries, html]) => {
      const box = document.createElement('div')
      box.id = `${boxId}-box`
      box.style.cssText = `width:${w}px;`
      const el = document.createElement(tagName as string)
      el.id = boxId as string
      for (const [k, v] of attrEntries as Array<[string, string]>) el.setAttribute(k, v)
      if (html) el.innerHTML = html as string
      box.appendChild(el)
      document.body.appendChild(box)
    },
    [id, tag, width, Object.entries(attrs), innerHtml],
  )
  await up(page, `#${id}`)
}

test('grid：breakpoint-scope="container" 按宿主宽度切 span，视口口径不受容器宽度影响', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/components/grid.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-grid')

  const itemsHtml = '<oas-grid-item span="24 md:12">A</oas-grid-item><oas-grid-item span="24 md:12">B</oas-grid-item>'
  await mountInBox(
    page,
    'cq-grid-container',
    'oas-grid',
    320,
    { 'breakpoint-scope': 'container', gap: '12px' },
    itemsHtml,
  )
  await mountInBox(page, 'cq-grid-viewport', 'oas-grid', 320, { gap: '12px' }, itemsHtml)

  const snapshot = (id: string) =>
    page.evaluate((boxId) => {
      const host = document.getElementById(boxId) as HTMLElement
      const items = [...host.querySelectorAll('oas-grid-item')] as HTMLElement[]
      const rects = items.map((i) => i.getBoundingClientRect())
      return {
        hostW: Math.round(host.getBoundingClientRect().width),
        itemWs: rects.map((r) => Math.round(r.width)),
        sameRow: Math.abs(rects[0]!.top - rects[1]!.top) <= 1,
        containerType: getComputedStyle(host).containerType,
        containerName: getComputedStyle(host).containerName,
      }
    }, id)

  const narrowContainer = await snapshot('cq-grid-container')
  const narrowViewport = await snapshot('cq-grid-viewport')
  expect(narrowContainer.containerType, '容器口径宿主是 inline-size 容器').toBe('inline-size')
  expect(narrowContainer.containerName, '容器命名为 oas-grid').toBe('oas-grid')
  expect(narrowContainer.sameRow, '320px 宿主 → 基础值 24：两项各占一整行（上下堆叠）').toBe(false)
  expect(narrowContainer.itemWs[0], '项宽约等于宿主宽').toBeGreaterThanOrEqual(narrowContainer.hostW - 2)
  // 视口口径：容器同样 320px，但窗口 1280 命中 md → 两项半行并排
  expect(narrowViewport.sameRow, '视口口径不随宿主宽度切换（仍并排）').toBe(true)
  expect(narrowViewport.itemWs[0]).toBeLessThan(narrowContainer.itemWs[0]!)

  // 容器放宽 → 容器口径回到 md（半行并排）
  await page.evaluate(() => {
    ;(document.getElementById('cq-grid-container-box') as HTMLElement).style.width = '900px'
  })
  await expect.poll(async () => (await snapshot('cq-grid-container')).sameRow).toBe(true)
})

test('masonry：列数断点跟随宿主宽度（320 → 基础 1 列，900 → md 2 列）', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/components/masonry.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-masonry')

  await mountInBox(
    page,
    'cq-masonry',
    'oas-masonry',
    320,
    { columns: '1 md:2 lg:4' },
    ['A', 'B', 'C'].map((t) => `<div class="card">卡片 ${t}</div>`).join(''),
  )
  const read = () =>
    page.evaluate(() => {
      const host = document.getElementById('cq-masonry') as HTMLElement
      const root = host.shadowRoot!.querySelector<HTMLElement>('.masonry')!
      return {
        containerType: getComputedStyle(host).containerType,
        containerName: getComputedStyle(host).containerName,
        cols: getComputedStyle(root).columnCount,
        hostW: Math.round(host.getBoundingClientRect().width),
      }
    })
  const narrow = await read()
  expect(narrow.containerType, 'masonry 宿主是 inline-size 容器').toBe('inline-size')
  expect(narrow.containerName).toBe('oas-masonry')
  expect(narrow.cols, '320px 宿主（<sm）→ 基础 1 列（窗口 1280 本会命中 lg=4）').toBe('1')

  await page.evaluate(() => {
    ;(document.getElementById('cq-masonry-box') as HTMLElement).style.width = '900px'
  })
  await expect.poll(async () => (await read()).cols).toBe('2')
})

test('category：窄容器改单列（类目树折到商品区上方），宽容器保持双栏', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/components/category.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-category')

  const cats =
    '[{"key":"a","label":"数码","children":[{"key":"b","label":"手机"}]},{"key":"c","label":"家居","items":[{"key":"p1","label":"收纳盒"}]}]'
  await mountInBox(page, 'cq-category', 'oas-category', 320, { categories: cats })
  const read = () =>
    page.evaluate(() => {
      const host = document.getElementById('cq-category') as HTMLElement
      const layout = host.shadowRoot!.querySelector<HTMLElement>('.layout')!
      return {
        containerType: getComputedStyle(host).containerType,
        columns: getComputedStyle(layout).gridTemplateColumns,
      }
    })
  const narrow = await read()
  expect(narrow.containerType, 'category 宿主是 inline-size 容器').toBe('inline-size')
  // 单列：grid-template-columns 只有一段（宽容器下是两段）
  expect(narrow.columns.split(' ').length, '320px 容器 → 单列').toBe(1)

  await page.evaluate(() => {
    ;(document.getElementById('cq-category-box') as HTMLElement).style.width = '900px'
  })
  await expect.poll(async () => (await read()).columns.split(' ').length).toBe(2)
})

test('matrix：窄容器行标题移到单元格上方（position 由 absolute 转 static）', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/components/matrix.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-matrix')

  await mountInBox(page, 'cq-matrix', 'oas-matrix', 320, {
    rows: '[{"key":"a","label":"速度"},{"key":"b","label":"质量"}]',
    columns: '[{"key":"x","label":"差"},{"key":"y","label":"好"}]',
  })
  const read = () =>
    page.evaluate(() => {
      const host = document.getElementById('cq-matrix') as HTMLElement
      const label = host.shadowRoot!.querySelector<HTMLElement>('.row-label')!
      return {
        containerType: getComputedStyle(host).containerType,
        position: getComputedStyle(label).position,
      }
    })
  const narrow = await read()
  expect(narrow.containerType, 'matrix 宿主是 inline-size 容器').toBe('inline-size')
  expect(narrow.position, '320px 容器 → 行标题 static（在单元格上方）').toBe('static')

  await page.evaluate(() => {
    ;(document.getElementById('cq-matrix-box') as HTMLElement).style.width = '900px'
  })
  await expect.poll(async () => (await read()).position).toBe('absolute')
})

test('flex：breakpoint-scope="container" 按宿主宽度切 direction/gap（缺省不受宿主宽度影响）', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/components/flex.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-flex')

  const inner = '<span>1</span><span>2</span><span>3</span>'
  await mountInBox(
    page,
    'cq-flex',
    'oas-flex',
    320,
    { 'breakpoint-scope': 'container', direction: 'column md:row', gap: '8px md:24px' },
    inner,
  )
  const read = () =>
    page.evaluate(() => {
      const host = document.getElementById('cq-flex') as HTMLElement
      const wrap = host.shadowRoot!.querySelector<HTMLElement>('[part="wrap"]')!
      return {
        containerType: getComputedStyle(host).containerType,
        dir: getComputedStyle(wrap).flexDirection,
        gap: getComputedStyle(wrap).columnGap,
      }
    })
  const narrow = await read()
  expect(narrow.containerType, 'flex 宿主是 inline-size 容器').toBe('inline-size')
  expect(narrow.dir, '320px 宿主 → 基础值 column').toBe('column')
  expect(narrow.gap, '320px 宿主 → 基础间距 8px').toBe('8px')

  await page.evaluate(() => {
    ;(document.getElementById('cq-flex-box') as HTMLElement).style.width = '900px'
  })
  await expect.poll(async () => (await read()).dir).toBe('row')
  await expect.poll(async () => (await read()).gap).toBe('24px')
})

test('space：breakpoint-scope="container" 按自身宽度切 direction（JS 观察 + 缺省不受影响）', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/components/space.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-space')

  const inner = '<oas-button>1</oas-button><oas-button>2</oas-button>'
  await mountInBox(
    page,
    'cq-space',
    'oas-space',
    320,
    { 'breakpoint-scope': 'container', direction: 'column md:row' },
    inner,
  )
  const readDir = () =>
    page.evaluate(() => {
      const host = document.getElementById('cq-space') as HTMLElement
      return getComputedStyle(host).flexDirection
    })
  expect(await readDir(), '320px 自身宽度 → 基础值 column').toBe('column')

  await page.evaluate(() => {
    ;(document.getElementById('cq-space-box') as HTMLElement).style.width = '900px'
  })
  await expect.poll(readDir).toBe('row')
})
