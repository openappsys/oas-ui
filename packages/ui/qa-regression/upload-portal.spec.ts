// upload 预览/裁剪浮层默认 portal 回归（真实 Chromium / Firefox / WebKit）。
//
// 锁定契约：
// 1. transform: translateZ(0) + overflow: hidden 圆角卡片内，默认（portal="on"）预览/裁剪浮层
//    挂入 body 级 .oas-portal-upload-preview / .oas-portal-upload-crop，遮罩铺满视口、内容可见可点，
//    Esc / 关闭 / 确认后宿主回收、遮罩还原组件 shadow 原位并归还焦点；
// 2. 窄容器（320px / 360px）裁剪舞台缩放（0.75 / 0.85）经 data-crop-scale 镜像在 portal 态与
//    portal="off" 原位态一致；真实鼠标拖拽裁剪框按缩放比换算模型增量，确认后 canvas 结果入列；
// 3. 开态切换 portal 立即迁移承载形态，断连零孤儿宿主；全程 console 零 error / warning。
//
// fixture 独立页：路由 HTML（显式 charset=utf-8，避免 Firefox 未声明编码告警）加载真实构建产物 cdn.js。

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test, expect, type Page, type JSHandle } from '@playwright/test'

const builtCdn = fileURLToPath(new URL('../dist/cdn.js', import.meta.url))
const themeCss = readFileSync(fileURLToPath(new URL('../../theme/index.css', import.meta.url)), 'utf8')

type ConsolePage = Page & { __oasConsole: string[] }

test.beforeEach(async ({ page }) => {
  const p = page as ConsolePage
  p.__oasConsole = []
  page.on('console', (msg) => {
    if (msg.type() !== 'error' && msg.type() !== 'warning') return
    p.__oasConsole.push(`${msg.type()}: ${msg.text()}`)
  })
  page.on('pageerror', (err) => {
    p.__oasConsole.push(`pageerror: ${err.message}`)
  })
})

const consoleOf = (page: Page): string[] => (page as ConsolePage).__oasConsole

async function openIsolatedPage(page: Page, body: string): Promise<void> {
  await page.route('**/__qa_upload_portal_cdn__/**', (route) =>
    route.fulfill({ path: builtCdn, contentType: 'text/javascript; charset=utf-8' }),
  )
  await page.route('**/__qa_upload_portal_page__', (route) =>
    route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>${themeCss}</style></head><body style="margin:0;padding:0">${body}<script type="module">import '/__qa_upload_portal_cdn__/cdn.js'</script></body></html>`,
    }),
  )
  await page.goto('/__qa_upload_portal_page__', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => customElements.get('oas-upload') != null)
}

/** 页面内生成真实 PNG 文件句柄（canvas → Blob → File），供预览/裁剪解码与导出全链路走真数据 */
async function makePngFile(page: Page, name: string, width = 640, height = 480): Promise<JSHandle<File>> {
  return page.evaluateHandle(
    async ({ name, width, height }) => {
      const cv = document.createElement('canvas')
      cv.width = width
      cv.height = height
      const ctx = cv.getContext('2d')!
      const grad = ctx.createLinearGradient(0, 0, width, height)
      grad.addColorStop(0, '#0b6cff')
      grad.addColorStop(1, '#16a34a')
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, width, height)
      const blob = await new Promise<Blob>((resolve, reject) => {
        cv.toBlob((b) => (b ? resolve(b) : reject(new Error('canvas toBlob 失败'))), 'image/png')
      })
      return new File([blob], name, { type: 'image/png' })
    },
    { name, width, height },
  )
}

/** 取「portal 宿主 shadow 优先、组件 shadow 兜底」内目标元素的视口中心坐标 */
async function centerInOverlay(
  page: Page,
  id: string,
  portalClass: string,
  selector: string,
): Promise<{ x: number; y: number }> {
  return page.evaluate(
    ({ id, portalClass, selector }) => {
      const owner = document.getElementById(id)!
      const portal = [...document.querySelectorAll<HTMLElement>(`.${portalClass}`)].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === owner,
      )
      const el =
        portal?.shadowRoot?.querySelector<HTMLElement>(selector) ??
        owner.shadowRoot?.querySelector<HTMLElement>(selector)
      if (!el) throw new Error(`未找到浮层元素 ${selector}`)
      const r = el.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    },
    { id, portalClass, selector },
  )
}

test('预览默认 portal：transform + overflow:hidden 圆角卡片内遮罩满视口、图片可见、Esc 关闭还原；portal="off" 原位对照', async ({
  page,
}) => {
  await openIsolatedPage(
    page,
    `<div id="trap" style="position:relative;transform:translateZ(0);overflow:hidden;width:260px;height:300px;border-radius:12px;border:1px solid var(--oas-color-border);padding:12px;box-sizing:border-box;background:var(--oas-color-bg);">
       <oas-upload id="up" list-type="picture-card"></oas-upload>
     </div>`,
  )
  const fileHandle = await makePngFile(page, 'photo.png')
  await page.evaluate(
    async ({ file }) => {
      const el = document.getElementById('up') as HTMLElement & { files: File[] }
      el.files = [file]
      await customElements.whenDefined('oas-upload')
    },
    { file: fileHandle },
  )
  await fileHandle.dispose()
  await page.waitForFunction(() => document.getElementById('up')?.shadowRoot?.querySelector('.card .thumb') != null)

  const thumbPt = await page.evaluate(() => {
    const trap = document.getElementById('trap')!.getBoundingClientRect()
    const thumb = document.getElementById('up')!.shadowRoot!.querySelector<HTMLElement>('.card .thumb')!
    const r = thumb.getBoundingClientRect()
    return {
      thumbW: r.width,
      thumbH: r.height,
      insideTrap: r.top >= trap.top && r.bottom <= trap.bottom && r.left >= trap.left && r.right <= trap.right,
    }
  })
  expect(thumbPt.insideTrap, '缩略图完整落在 overflow:hidden 陷阱卡片内（真实可点前提）').toBe(true)

  // 键盘激活卡片「预览」按钮（跨引擎一致：WebKit 鼠标点按钮不聚焦，键盘 Enter 走真实 click 激活链）
  const focusPreviewBtn = () =>
    page.evaluate(() => {
      const el = document.getElementById('up')!
      el.shadowRoot!.querySelector<HTMLElement>('.card .actions .act')!.focus()
      return document.activeElement === el
    })
  expect(await focusPreviewBtn()).toBe(true)
  await page.keyboard.press('Enter')

  await page.waitForFunction(() => {
    const owner = document.getElementById('up')
    const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-upload-preview')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === owner,
    )
    const mask = host?.shadowRoot?.querySelector<HTMLElement>('.preview-mask')
    const img = host?.shadowRoot?.querySelector<HTMLImageElement>('.preview-body img')
    return !!mask && !mask.hasAttribute('hidden') && !!img && img.complete && img.naturalWidth === 640
  })

  const r = await page.evaluate(() => {
    const owner = document.getElementById('up')!
    const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-upload-preview')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === owner,
    )!
    const root = host.shadowRoot!
    const mask = root.querySelector<HTMLElement>('.preview-mask')!
    const img = root.querySelector<HTMLImageElement>('.preview-body img')!
    const mr = mask.getBoundingClientRect()
    const ir = img.getBoundingClientRect()
    const vw = window.innerWidth
    const vh = window.innerHeight
    const corner = document.elementFromPoint(vw - 4, vh - 4)
    return {
      directBodyChild: host.parentElement === document.body,
      inComponentShadow: owner.shadowRoot!.querySelector('.preview-mask') !== null,
      hostContainerType: getComputedStyle(host).containerType,
      hostContainerName: getComputedStyle(host).containerName,
      leftGap: Math.abs(mr.left),
      topGap: Math.abs(mr.top),
      wDiff: Math.abs(mr.width - vw),
      hDiff: Math.abs(mr.height - vh),
      imgNaturalW: img.naturalWidth,
      imgNaturalH: img.naturalHeight,
      imgW: ir.width,
      imgH: ir.height,
      cornerIsHost: corner === host,
    }
  })
  expect(r.directBodyChild, 'portal 宿主直挂 body').toBe(true)
  expect(r.inComponentShadow, '开态遮罩已迁出组件 shadow').toBe(false)
  expect(r.hostContainerType, 'portal 宿主复位 container-type，不作 @container oas-upload 查询容器').toBe('normal')
  expect(r.hostContainerName, 'portal 宿主复位 container-name').toBe('none')
  expect(r.leftGap, '遮罩贴视口左缘（未被卡片捕获）').toBeLessThanOrEqual(1)
  expect(r.topGap, '遮罩贴视口上缘（未被卡片捕获）').toBeLessThanOrEqual(1)
  expect(r.wDiff, '遮罩铺满视口宽').toBeLessThanOrEqual(1)
  expect(r.hDiff, '遮罩铺满视口高').toBeLessThanOrEqual(1)
  expect([r.imgNaturalW, r.imgNaturalH]).toEqual([640, 480])
  expect(r.imgW, '预览图大于卡片内 104px 缩略图').toBeGreaterThan(thumbPt.thumbW * 2)
  expect(r.imgH, '预览图大于卡片内缩略图').toBeGreaterThan(thumbPt.thumbH * 2)
  expect(r.cornerIsHost, '视口角落命中 portal 遮罩（无穿透）').toBe(true)

  // Esc 关闭：宿主回收、遮罩还原 shadow 原位（.list 与 .crop-mask 之间）、焦点归还触发按钮
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-upload-preview').length === 0)
  const afterEsc = await page.evaluate(() => {
    const el = document.getElementById('up')!
    const mask = el.shadowRoot!.querySelector<HTMLElement>('.preview-mask')!
    return {
      hidden: mask.hasAttribute('hidden'),
      prevIsList: mask.previousElementSibling?.classList.contains('list') === true,
      nextIsCrop: mask.nextElementSibling?.classList.contains('crop-mask') === true,
      focusBackToTrigger: el.shadowRoot!.activeElement?.classList.contains('act') === true,
    }
  })
  expect(afterEsc).toEqual({ hidden: true, prevIsList: true, nextIsCrop: true, focusBackToTrigger: true })

  // portal="off" 对照：遮罩驻留组件 shadow，fixed 被 transform 卡片捕获（仅卡片盒大小而非视口）
  await page.evaluate(() => document.getElementById('up')!.setAttribute('portal', 'off'))
  expect(await focusPreviewBtn()).toBe(true)
  await page.keyboard.press('Enter')
  await page.waitForFunction(
    () => document.getElementById('up')?.shadowRoot?.querySelector('.preview-mask')?.hasAttribute('hidden') === false,
  )
  const inPlace = await page.evaluate(() => {
    const el = document.getElementById('up')!
    const trap = document.getElementById('trap')!.getBoundingClientRect()
    const mr = el.shadowRoot!.querySelector<HTMLElement>('.preview-mask')!.getBoundingClientRect()
    return {
      portalCount: document.querySelectorAll('.oas-portal-upload-preview').length,
      maskInShadow: mr.width <= trap.width + 1 && mr.height <= trap.height + 1,
      trappedByTransform: mr.width < window.innerWidth / 2 && mr.height < window.innerHeight,
    }
  })
  expect(inPlace).toEqual({ portalCount: 0, maskInShadow: true, trappedByTransform: true })
  await page.keyboard.press('Escape')
  await page.waitForFunction(
    () => document.getElementById('up')?.shadowRoot?.querySelector('.preview-mask')?.hasAttribute('hidden') === true,
  )
  expect(consoleOf(page)).toEqual([])
})

test('窄容器裁剪：320/360px 宿主在 portal 与原位下舞台缩放 0.75/0.85 一致，真实拖拽换算精确、确认入列', async ({
  page,
}) => {
  await openIsolatedPage(
    page,
    `<div style="display:flex;gap:16px;padding:16px;align-items:flex-start;">
       <div style="width:320px;flex:none;"><oas-upload id="up-320" crop crop-aspect="1:1" list-type="picture-card" accept="image/*"></oas-upload></div>
       <div style="width:360px;flex:none;"><oas-upload id="up-360" crop crop-aspect="1:1" list-type="picture-card" accept="image/*"></oas-upload></div>
     </div>`,
  )

  const cases = [
    { id: 'up-320', expectedZoom: 0.75, expectedScale: 'xs' },
    { id: 'up-360', expectedZoom: 0.85, expectedScale: 'sm' },
  ]
  for (const { id, expectedZoom, expectedScale } of cases) {
    for (const mode of ['on', 'off'] as const) {
      const fileHandle = await makePngFile(page, 'shot.png')
      const origSize = await page.evaluate(
        async ({ id, mode, file }) => {
          const el = document.getElementById(id) as HTMLElement & { files: File[] }
          el.setAttribute('portal', mode)
          el.files = []
          el.shadowRoot!.querySelector<HTMLElement>('.zone')!.focus()
          const store = window as unknown as {
            __crops: Array<{ file: File; blob: Blob }>
            __cropBound?: Set<Element>
          }
          store.__crops = []
          store.__cropBound ??= new Set()
          if (!store.__cropBound.has(el)) {
            store.__cropBound.add(el)
            el.addEventListener('oas-crop', (e) => {
              store.__crops.push((e as CustomEvent<{ file: File; blob: Blob }>).detail)
            })
          }
          const dt = new DataTransfer()
          dt.items.add(file)
          el.shadowRoot!.querySelector('.zone')!.dispatchEvent(
            new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }),
          )
          return file.size
        },
        { id, mode, file: fileHandle },
      )
      await fileHandle.dispose()

      const portalClass = mode === 'on' ? 'oas-portal-upload-crop' : '__none__'
      await page.waitForFunction(
        ({ id, mode }) => {
          const el = document.getElementById(id)!
          const portal = [...document.querySelectorAll<HTMLElement>('.oas-portal-upload-crop')].find(
            (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
          )
          const root = mode === 'on' ? portal?.shadowRoot : el.shadowRoot
          const mask = root?.querySelector<HTMLElement>('.crop-mask')
          const canvas = root?.querySelector<HTMLCanvasElement>('.crop-canvas')
          if (!mask || mask.hasAttribute('hidden') || !canvas) return false
          if (mode === 'on' && !portal) return false
          if (mode === 'off' && portal) return false
          // 用 toDataURL 长度判定图像已绘制（避免轮询 getImageData 触发 Chromium Canvas2D 性能告警）
          return canvas.toDataURL().length > 1000
        },
        { id, mode },
        { timeout: 8000 },
      )

      const geo = await page.evaluate(
        ({ id, mode }) => {
          const el = document.getElementById(id)!
          const portal = [...document.querySelectorAll<HTMLElement>('.oas-portal-upload-crop')].find(
            (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
          )
          const root = (mode === 'on' ? portal?.shadowRoot : el.shadowRoot)!
          const stage = root.querySelector<HTMLElement>('.crop-stage')!
          const frame = root.querySelector<HTMLElement>('.crop-frame')!
          const fr = frame.getBoundingClientRect()
          return {
            hostScale: el.getAttribute('data-crop-scale'),
            mirrorScale: portal?.getAttribute('data-crop-scale') ?? null,
            zoom: Number(getComputedStyle(stage).zoom || '1'),
            stageW: stage.getBoundingClientRect().width,
            fx0: Number.parseFloat(frame.style.left),
            fy0: Number.parseFloat(frame.style.top),
            cx: fr.left + fr.width / 2,
            cy: fr.top + fr.height / 2,
          }
        },
        { id, mode },
      )
      expect(geo.zoom, `${id} portal=${mode} 舞台缩放档位`).toBeCloseTo(expectedZoom, 3)
      expect(geo.hostScale, '组件宿主 data-crop-scale').toBe(expectedScale)
      expect(geo.mirrorScale, 'portal 宿主镜像 data-crop-scale').toBe(mode === 'on' ? expectedScale : null)
      expect(Math.abs(geo.stageW - 320 * expectedZoom), '舞台视觉宽 = 320 × zoom').toBeLessThanOrEqual(1)
      expect([geo.fx0, geo.fy0], '1:1 初始框居中（模型坐标 64, 24）').toEqual([64, 24])

      // 真实鼠标拖拽裁剪框：视口增量 (-24, +16) × zoom，映射回模型坐标应精确移动 (-24, +16)
      const dxScreen = -24 * geo.zoom
      const dyScreen = 16 * geo.zoom
      await page.mouse.move(geo.cx, geo.cy)
      await page.mouse.down()
      await page.mouse.move(geo.cx + dxScreen, geo.cy + dyScreen, { steps: 4 })
      await page.mouse.up()

      const moved = await page.evaluate(
        ({ id, mode }) => {
          const el = document.getElementById(id)!
          const portal = document.querySelector<HTMLElement>('.oas-portal-upload-crop')
          const root = (mode === 'on' ? portal?.shadowRoot : el.shadowRoot)!
          const frame = root.querySelector<HTMLElement>('.crop-frame')!
          return { fx: Number.parseFloat(frame.style.left), fy: Number.parseFloat(frame.style.top) }
        },
        { id, mode },
      )
      expect(Math.abs(moved.fx - (geo.fx0 - 24)), '横向拖拽增量 ÷ zoom 还原模型位移').toBeLessThanOrEqual(2)
      expect(Math.abs(moved.fy - (geo.fy0 + 16)), '纵向拖拽增量 ÷ zoom 还原模型位移').toBeLessThanOrEqual(2)

      // 缩放按钮可见且可交互：按钮非空、内嵌图标有实际盒尺寸且可见；真实点击放大 → 读数变大，缩小回落
      const zoomUi = await page.evaluate(
        ({ id, mode }) => {
          const el = document.getElementById(id)!
          const portal = [...document.querySelectorAll<HTMLElement>('.oas-portal-upload-crop')].find(
            (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
          )
          const root = (mode === 'on' ? portal?.shadowRoot : el.shadowRoot)!
          const read = (dir: 'out' | 'in') => {
            const btn = root.querySelector<HTMLButtonElement>(`.crop-zoom-btn[data-zoom="${dir}"]`)!
            const icon = btn.querySelector<HTMLElement>('oas-icon')
            const rect = icon?.getBoundingClientRect()
            const btnRect = btn.getBoundingClientRect()
            return {
              children: btn.childElementCount,
              iconName: icon?.getAttribute('name') ?? null,
              iconW: rect?.width ?? 0,
              iconH: rect?.height ?? 0,
              btnW: btnRect.width,
              btnH: btnRect.height,
              visibility: icon ? getComputedStyle(icon).visibility : 'missing',
            }
          }
          return { out: read('out'), in: read('in') }
        },
        { id, mode },
      )
      for (const dir of ['out', 'in'] as const) {
        const info = zoomUi[dir]
        expect(info.children, `${id} portal=${mode} ${dir} 按钮恰含一个子元素`).toBe(1)
        expect(info.iconName, `${id} portal=${mode} ${dir} 按钮图标名`).toBe(dir === 'out' ? 'minus' : 'plus')
        // 图标有实际可渲染盒尺寸且不超出按钮：非空白方框
        expect(info.iconW, `${id} portal=${mode} ${dir} 图标有可见宽度`).toBeGreaterThanOrEqual(10)
        expect(info.iconH, `${id} portal=${mode} ${dir} 图标有可见高度`).toBeGreaterThanOrEqual(10)
        expect(info.iconW, `${id} portal=${mode} ${dir} 图标宽不超出按钮`).toBeLessThanOrEqual(info.btnW)
        expect(info.iconH, `${id} portal=${mode} ${dir} 图标高不超出按钮`).toBeLessThanOrEqual(info.btnH)
        expect(info.visibility, `${id} portal=${mode} ${dir} 图标 visibility`).not.toBe('hidden')
      }
      const zoomTextOf = (): Promise<string> =>
        page.evaluate(
          ({ id, mode }) => {
            const el = document.getElementById(id)!
            const portal = [...document.querySelectorAll<HTMLElement>('.oas-portal-upload-crop')].find(
              (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
            )
            const root = (mode === 'on' ? portal?.shadowRoot : el.shadowRoot)!
            return root.querySelector<HTMLElement>('.crop-zoom-text')!.textContent ?? ''
          },
          { id, mode },
        )
      expect(await zoomTextOf(), `${id} portal=${mode} 初始缩放读数`).toBe('100%')
      const inPt = await centerInOverlay(page, id, portalClass, '.crop-zoom-btn[data-zoom="in"]')
      await page.mouse.click(inPt.x, inPt.y)
      expect(await zoomTextOf(), `${id} portal=${mode} 点放大按钮读数变大`).toBe('125%')
      const outPt = await centerInOverlay(page, id, portalClass, '.crop-zoom-btn[data-zoom="out"]')
      await page.mouse.click(outPt.x, outPt.y)
      expect(await zoomTextOf(), `${id} portal=${mode} 点缩小按钮回落`).toBe('100%')

      // 真实鼠标点击确认：canvas 离屏导出 → oas-crop → 结果文件入列 + 宿主回收 + 焦点归还
      const okPt = await centerInOverlay(page, id, portalClass, '.crop-ok')
      await page.mouse.click(okPt.x, okPt.y)
      await page.waitForFunction(
        (id) => {
          const el = document.getElementById(id) as HTMLElement & { files: File[] }
          return (
            el.files.length === 1 &&
            el.shadowRoot!.querySelectorAll('.card').length === 1 &&
            document.querySelectorAll('.oas-portal-upload-crop').length === 0
          )
        },
        id,
        { timeout: 8000 },
      )
      const done = await page.evaluate((id) => {
        const el = document.getElementById(id) as HTMLElement & { files: File[] }
        const crops = (window as unknown as { __crops: Array<{ file: File; blob: Blob }> }).__crops
        const mask = el.shadowRoot!.querySelector<HTMLElement>('.crop-mask')!
        const f = el.files[0]!
        return {
          names: el.files.map((x) => x.name),
          type: f.type,
          size: f.size,
          cropNames: crops.map((c) => [c.file.name, c.blob.size, c.blob.type]),
          maskHidden: mask.hasAttribute('hidden'),
          inShadow: mask.parentNode === el.shadowRoot,
          focusBack: el.shadowRoot!.activeElement?.classList.contains('zone') === true,
        }
      }, id)
      expect(done.names).toEqual(['shot.png'])
      expect(done.type).toBe('image/png')
      expect(done.size < origSize, '裁剪结果体积小于 640×480 原图').toBe(true)
      expect(done.cropNames).toEqual([['shot.png', done.size, 'image/png']])
      expect(done.maskHidden).toBe(true)
      expect(done.inShadow).toBe(true)
      expect(done.focusBack).toBe(true)
    }
  }
  expect(consoleOf(page)).toEqual([])
})

test('开态切 portal 立即迁移承载形态；开态断连回收宿主无孤儿', async ({ page }) => {
  await openIsolatedPage(
    page,
    `<div style="width:320px;padding:12px;">
       <oas-upload id="up" crop crop-aspect="1:1" list-type="picture-card" accept="image/*"></oas-upload>
     </div>`,
  )
  const fileHandle = await makePngFile(page, 'toggle.png', 320, 240)
  await page.evaluate(
    async ({ file }) => {
      const el = document.getElementById('up')!
      el.shadowRoot!.querySelector<HTMLElement>('.zone')!.focus()
      const dt = new DataTransfer()
      dt.items.add(file)
      el.shadowRoot!.querySelector('.zone')!.dispatchEvent(
        new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }),
      )
    },
    { file: fileHandle },
  )
  await fileHandle.dispose()

  await page.waitForFunction(() => {
    const host = document.querySelector<HTMLElement>('.oas-portal-upload-crop')
    return (
      host?.getAttribute('data-crop-scale') === 'xs' && !!host.shadowRoot?.querySelector('.crop-mask:not([hidden])')
    )
  })

  // 开态切 off → 立即拆回 shadow，仍打开且 0.75 缩放保持
  await page.evaluate(() => document.getElementById('up')!.setAttribute('portal', 'off'))
  const offState = await page.evaluate(() => {
    const el = document.getElementById('up')!
    const mask = el.shadowRoot!.querySelector<HTMLElement>('.crop-mask')
    const stage = el.shadowRoot!.querySelector<HTMLElement>('.crop-stage')
    return {
      portals: document.querySelectorAll('.oas-portal-upload-crop').length,
      openInShadow: !!mask && !mask.hasAttribute('hidden'),
      zoom: stage ? Number(getComputedStyle(stage).zoom || '1') : 0,
    }
  })
  expect(offState.portals).toBe(0)
  expect(offState.openInShadow).toBe(true)
  expect(offState.zoom).toBeCloseTo(0.75, 3)

  // 切回 on → 重新迁入 portal；随后开态断连 → 零孤儿、遮罩复位隐藏
  await page.evaluate(() => document.getElementById('up')!.setAttribute('portal', 'on'))
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-upload-crop').length === 1)
  await page.evaluate(() => {
    const el = document.getElementById('up')!
    ;(window as unknown as { __detached: HTMLElement }).__detached = el
    el.remove()
  })
  const removed = await page.evaluate(() => {
    const detached = (window as unknown as { __detached: HTMLElement }).__detached
    return {
      portals: document.querySelectorAll('.oas-portal-upload-crop').length,
      maskBackHidden: detached.shadowRoot?.querySelector('.crop-mask')?.hasAttribute('hidden') === true,
    }
  })
  expect(removed).toEqual({ portals: 0, maskBackHidden: true })
  expect(consoleOf(page)).toEqual([])
})

test('picture-card 缩略图可聚焦：鼠标点击开预览 Esc 归还缩略图；Tab 聚焦 Enter 开预览；disabled 不可聚焦', async ({
  page,
}) => {
  await openIsolatedPage(
    page,
    `<div id="trap" style="position:relative;transform:translateZ(0);overflow:hidden;width:300px;padding:12px;border-radius:12px;">
       <oas-upload id="up" list-type="picture-card"></oas-upload>
       <oas-upload id="up-dis" list-type="picture-card" disabled></oas-upload>
     </div>`,
  )
  const fileHandle = await makePngFile(page, 'thumb.png')
  await page.evaluate(
    async ({ file }) => {
      await customElements.whenDefined('oas-upload')
      ;(document.getElementById('up') as HTMLElement & { files: File[] }).files = [file]
      ;(document.getElementById('up-dis') as HTMLElement & { files: File[] }).files = [file]
    },
    { file: fileHandle },
  )
  await fileHandle.dispose()
  await page.waitForFunction(
    () =>
      document.getElementById('up')?.shadowRoot?.querySelector('.card .thumb') != null &&
      document.getElementById('up-dis')?.shadowRoot?.querySelector('.card .thumb') != null,
  )

  const thumbCenter = await page.evaluate(() => {
    const thumb = document.getElementById('up')!.shadowRoot!.querySelector<HTMLElement>('.card .thumb')!
    const r = thumb.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })

  // 1. 鼠标点击缩略图（不先键盘聚焦）→ portal 预览打开 → Esc 关闭焦点归还该缩略图
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.())
  await page.mouse.click(thumbCenter.x, thumbCenter.y)
  await page.waitForFunction(
    () =>
      document
        .querySelector('.oas-portal-upload-preview')
        ?.shadowRoot?.querySelector('.preview-mask')
        ?.hasAttribute('hidden') === false,
  )
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-upload-preview').length === 0)
  const afterMouseEsc = await page.evaluate(
    () => document.getElementById('up')!.shadowRoot!.activeElement?.className ?? null,
  )
  expect(afterMouseEsc, '鼠标点击缩略图开预览后 Esc 焦点归还该缩略图').toBe('thumb')

  // 2. 键盘 Tab 从上传区聚焦到缩略图（真实 :focus-visible 焦点环可见）→ Enter 开预览 → Esc 归还缩略图
  await page.evaluate(() => document.getElementById('up')!.shadowRoot!.querySelector<HTMLElement>('.zone')!.focus())
  await page.keyboard.press('Tab')
  const afterTab = await page.evaluate(() => {
    const root = document.getElementById('up')!.shadowRoot!
    const active = root.activeElement as HTMLElement | null
    if (!active?.classList.contains('thumb')) return { isThumb: false, ring: '' }
    return { isThumb: true, ring: getComputedStyle(active).boxShadow }
  })
  expect(afterTab.isThumb, 'Tab 从 .zone 聚焦到 .card .thumb').toBe(true)
  expect(afterTab.ring, '键盘聚焦缩略图显示 inset 焦点环').not.toBe('none')
  await page.keyboard.press('Enter')
  await page.waitForFunction(
    () =>
      document
        .querySelector('.oas-portal-upload-preview')
        ?.shadowRoot?.querySelector('.preview-mask')
        ?.hasAttribute('hidden') === false,
  )
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-upload-preview').length === 0)
  const afterKeyEsc = await page.evaluate(
    () => document.getElementById('up')!.shadowRoot!.activeElement?.className ?? null,
  )
  expect(afterKeyEsc, '键盘 Enter 开预览后 Esc 焦点归还该缩略图').toBe('thumb')

  // 3. disabled：缩略图不挂 tabindex/role、不可聚焦、点击不开预览
  const disabledState = await page.evaluate(() => {
    const dis = document.getElementById('up-dis')!
    const thumb = dis.shadowRoot!.querySelector<HTMLElement>('.card .thumb')!
    const attrs = { tabindex: thumb.getAttribute('tabindex'), role: thumb.getAttribute('role') }
    thumb.focus()
    const focused = dis.shadowRoot!.activeElement === thumb
    thumb.click()
    return {
      ...attrs,
      focused,
      previewOpen: dis.shadowRoot!.querySelector('.preview-mask')!.hasAttribute('hidden') === false,
    }
  })
  expect(disabledState).toEqual({ tabindex: null, role: null, focused: false, previewOpen: false })
  expect(consoleOf(page)).toEqual([])
})

test('上传进度刷新列表重建缩略图后关闭预览：焦点回退上传区 .zone 而非 body', async ({ page }) => {
  await openIsolatedPage(page, `<oas-upload id="up" list-type="picture-card" auto-upload></oas-upload>`)
  const fileHandle = await makePngFile(page, 'progress.png')
  await page.evaluate(
    async ({ file }) => {
      await customElements.whenDefined('oas-upload')
      const el = document.getElementById('up') as HTMLElement & {
        files: File[]
        customRequest: ((opts: { onProgress: (e: { percent: number }) => void }) => void) | null
        startUpload: () => void
      }
      el.customRequest = (opts) => {
        ;(window as unknown as { __reportProgress: (e: { percent: number }) => void }).__reportProgress =
          opts.onProgress
      }
      el.files = [file]
      el.startUpload()
    },
    { file: fileHandle },
  )
  await fileHandle.dispose()
  await page.waitForFunction(
    () =>
      document.getElementById('up')?.shadowRoot?.querySelector('.card .thumb') != null &&
      typeof (window as unknown as { __reportProgress?: unknown }).__reportProgress === 'function',
  )

  const thumbPt = await page.evaluate(() => {
    const r = document
      .getElementById('up')!
      .shadowRoot!.querySelector<HTMLElement>('.card .thumb')!
      .getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })
  await page.mouse.click(thumbPt.x, thumbPt.y)
  await page.waitForFunction(
    () =>
      document
        .querySelector('.oas-portal-upload-preview')
        ?.shadowRoot?.querySelector('.preview-mask')
        ?.hasAttribute('hidden') === false,
  )

  // 上传进度回调触发 renderList 重建 .thumb：原触发节点断连
  const rebuilt = await page.evaluate(() => {
    const el = document.getElementById('up')!
    ;(window as unknown as { __reportProgress: (e: { percent: number }) => void }).__reportProgress({ percent: 45 })
    return {
      thumbCount: el.shadowRoot!.querySelectorAll('.card .thumb').length,
      percent: el.shadowRoot!.querySelector('[part="progress"]')?.getAttribute('percent'),
    }
  })
  expect(rebuilt.thumbCount).toBe(1)
  expect(rebuilt.percent).toBe('45')

  await page.keyboard.press('Escape')
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-upload-preview').length === 0)
  const afterEsc = await page.evaluate(() => {
    const el = document.getElementById('up')!
    return {
      focusOnHost: document.activeElement === el,
      activeClass: el.shadowRoot!.activeElement?.className ?? null,
    }
  })
  expect(afterEsc, '原触发缩略图已被进度刷新移除时，焦点回退 .zone 而非 body').toEqual({
    focusOnHost: true,
    activeClass: 'zone',
  })
  expect(consoleOf(page)).toEqual([])
})

test('窄视口（375px）+ 宽容器（600px）：portal 宿主不按视口宽误命中 @container，舞台缩放仅由 data-crop-scale 决定', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 700 })
  await openIsolatedPage(
    page,
    `<div style="width:600px;"><oas-upload id="up" crop crop-aspect="1:1" list-type="picture-card" accept="image/*"></oas-upload></div>`,
  )
  const fileHandle = await makePngFile(page, 'wide.png')
  await page.evaluate(
    async ({ file }) => {
      const el = document.getElementById('up')!
      el.shadowRoot!.querySelector<HTMLElement>('.zone')!.focus()
      const dt = new DataTransfer()
      dt.items.add(file)
      el.shadowRoot!.querySelector('.zone')!.dispatchEvent(
        new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }),
      )
    },
    { file: fileHandle },
  )
  await fileHandle.dispose()
  await page.waitForFunction(() => {
    const host = document.querySelector<HTMLElement>('.oas-portal-upload-crop')
    const canvas = host?.shadowRoot?.querySelector<HTMLCanvasElement>('.crop-canvas')
    return !!host?.shadowRoot?.querySelector('.crop-mask:not([hidden])') && !!canvas && canvas.toDataURL().length > 1000
  })

  const geo = await page.evaluate(() => {
    const el = document.getElementById('up')!
    const host = document.querySelector<HTMLElement>('.oas-portal-upload-crop')!
    const stage = host.shadowRoot!.querySelector<HTMLElement>('.crop-stage')!
    return {
      ownerWidth: el.clientWidth,
      hostScale: el.getAttribute('data-crop-scale'),
      mirrorScale: host.getAttribute('data-crop-scale'),
      containerType: getComputedStyle(host).containerType,
      zoom: Number(getComputedStyle(stage).zoom || '1'),
    }
  })
  expect(geo.ownerWidth).toBe(600)
  expect(geo.hostScale, '600px 宿主不降档').toBeNull()
  expect(geo.mirrorScale).toBeNull()
  expect(geo.containerType, 'portal 宿主不作 @container oas-upload 容器').toBe('normal')
  expect(geo.zoom, '视口 375px 不得经 portal 宿主误命中 @container 把舞台缩到 0.85').toBeCloseTo(1, 3)

  await page.keyboard.press('Escape')
  await page.waitForFunction(() => document.querySelectorAll('.oas-portal-upload-crop').length === 0)
  expect(consoleOf(page)).toEqual([])
})
