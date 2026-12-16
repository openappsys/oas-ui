// 复核回归：form + data 浮层可视带定位统一（真实 Chromium / Firefox / WebKit）。
//
// 背景：捏合缩放与 iOS 软键盘会把可视视口在布局视口内推移（offsetTop / offsetLeft > 0），
// 布局视口坐标系下的翻转与二次夹取必须按可视带 [offsetLeft, offsetLeft+width] ×
// [offsetTop, offsetTop+height] 界定，而不是旧 [0, width] × [0, height]。
// 自动化无法唤起真键盘/缩放，用 addInitScript 注入可控 visualViewport 桩（先于页面脚本）+
// resize/scroll 派发，在真实构建产物 cdn.js 上验证：
// 1. date-picker / cascader / tree-select / color-picker / table 过滤面板在 offsetTop=120、
//    height=380（布局高 700）、offsetLeft=40 下完整落在可视带内，且真实点击选项写回值
// 2. date-picker / color-picker 开态下 vv scroll 动态推起后重定位贴合新可视带
// 3. 桌面 offset=0 基线逐像素锚定不变；console 零告警
//
// fixture 独立页：路由空 HTML（全新 document + custom element registry）加载真实构建产物
// cdn.js；显式 charset=utf-8（避免 Firefox latin1 解码中文告警），内联主题 token CSS。

import { readFileSync } from 'node:fs'
import { test, expect } from '@playwright/test'
import { fileURLToPath } from 'node:url'

const builtCdn = fileURLToPath(new URL('../dist/cdn.js', import.meta.url))
const themeCss = readFileSync(fileURLToPath(new URL('../../theme/index.css', import.meta.url)), 'utf8')

type ConsolePage = import('@playwright/test').Page & { __oasConsole: string[] }
type VvStub = { set: (p: Record<string, number>) => void; fire: (t?: string) => void }
type RectBox = { left: number; top: number; right: number; bottom: number; width: number; height: number }

test.beforeEach(async ({ page }) => {
  const p = page as ConsolePage
  p.__oasConsole = []
  page.on('console', (msg) => {
    if (msg.type() !== 'error' && msg.type() !== 'warning') return
    p.__oasConsole.push(`${msg.type()}: ${msg.text()}`)
  })
})

const consoleOf = (page: import('@playwright/test').Page): string[] => (page as ConsolePage).__oasConsole

/** 可控 visualViewport：默认水平 [40, 800]（width=760, offsetLeft=40）、纵向 [120, 500]（height=380, offsetTop=120） */
const VV_INIT = `
  const listeners = new Map()
  const viewport = {
    width: 760, height: 380, offsetLeft: 40, offsetTop: 120, scale: 1,
    addEventListener(type, fn) {
      let set = listeners.get(type)
      if (!set) listeners.set(type, (set = new Set()))
      set.add(fn)
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn)
    },
  }
  Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => viewport })
  window.__oasVv = {
    set(patch) { Object.assign(viewport, patch) },
    fire(type = 'scroll') {
      for (const fn of [...(listeners.get(type) ?? [])]) fn(new Event(type))
    },
  }
`

const TAGS = ['oas-date-picker', 'oas-cascader', 'oas-tree-select', 'oas-color-picker', 'oas-table']

async function openIsolatedPage(page: import('@playwright/test').Page, body: string): Promise<void> {
  await page.addInitScript(VV_INIT)
  await page.route('**/__qa_vv_fd_cdn__/**', (route) =>
    route.fulfill({ path: builtCdn, contentType: 'text/javascript' }),
  )
  await page.route('**/__qa_vv_fd_page__', (route) =>
    route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>${themeCss}</style></head><body style="margin:0;padding:0">${body}<script type="module">import '/__qa_vv_fd_cdn__/cdn.js'</script></body></html>`,
    }),
  )
  await page.goto('/__qa_vv_fd_page__')
  await page.waitForFunction((tags) => tags.every((t) => customElements.get(t) != null), TAGS)
}

const setVv = (page: import('@playwright/test').Page, patch: Record<string, number>, type = 'scroll'): Promise<void> =>
  page.evaluate(
    ({ patch, type }) => {
      const vv = (window as unknown as { __oasVv: VvStub }).__oasVv
      vv.set(patch)
      vv.fire(type)
    },
    { patch, type },
  )

/** 页面内现算当前可视带（布局视口坐标系） */
const readBand = (page: import('@playwright/test').Page): Promise<RectBox> =>
  page.evaluate(() => {
    const vv = window.visualViewport
    const left = vv?.offsetLeft ?? 0
    const top = vv?.offsetTop ?? 0
    const width = vv?.width ?? window.innerWidth
    const height = vv?.height ?? window.innerHeight
    return { left, top, right: left + width, bottom: top + height, width, height }
  })

/** 在组件 shadow 或 body 级 portal 宿主 shadow 中定位面板元素（页面单实例，按宿主类名查） */
function panelHandle(page: import('@playwright/test').Page, id: string, portalClass: string, selector: string) {
  return page.evaluateHandle(
    ({ id, portalClass, selector }) => {
      const portal = document.querySelector<HTMLElement>(`.${portalClass}`)
      const owner = document.getElementById(id)
      return (
        portal?.shadowRoot?.querySelector<HTMLElement>(selector) ??
        owner?.shadowRoot?.querySelector<HTMLElement>(selector) ??
        null
      )
    },
    { id, portalClass, selector },
  )
}

async function boxOf(
  page: import('@playwright/test').Page,
  id: string,
  portalClass: string,
  selector: string,
): Promise<RectBox> {
  const handle = await panelHandle(page, id, portalClass, selector)
  const box = await handle.evaluate((el) => {
    if (!(el instanceof HTMLElement)) throw new Error(`面板不存在：${selector}`)
    const r = el.getBoundingClientRect()
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }
  })
  await handle.dispose()
  return box
}

/** 真实鼠标点击选择器中心（走 hit-test 完整路径；shadow 内元素由页面内取坐标后派发真实鼠标事件） */
async function realClickSelector(
  page: import('@playwright/test').Page,
  id: string,
  portalClass: string,
  selector: string,
): Promise<void> {
  const handle = await panelHandle(page, id, portalClass, selector)
  const pt = await handle.evaluate((el) => {
    if (!(el instanceof HTMLElement)) throw new Error(`点击目标不存在：${selector}`)
    const r = el.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })
  await handle.dispose()
  await page.mouse.click(pt.x, pt.y)
}

/** 真实鼠标点击 portal 面板内指定文本的选项（可限定列容器，如级联第二列） */
async function realClickByText(
  page: import('@playwright/test').Page,
  portalClass: string,
  selector: string,
  text: string,
  scopeSelector?: string,
): Promise<void> {
  const pt = await page.evaluate(
    ({ portalClass, selector, text, scopeSelector }) => {
      const root = document.querySelector<HTMLElement>(`.${portalClass}`)?.shadowRoot
      const scope = scopeSelector ? root?.querySelector(scopeSelector) : root
      const el = [...(scope?.querySelectorAll<HTMLElement>(selector) ?? [])].find((n) => n.textContent?.includes(text))
      if (!el) throw new Error(`未找到可点击项：${selector} "${text}"`)
      const r = el.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    },
    { portalClass, selector, text, scopeSelector },
  )
  await page.mouse.click(pt.x, pt.y)
}

async function openByTrigger(
  page: import('@playwright/test').Page,
  id: string,
  triggerSelector: string,
): Promise<void> {
  await page.waitForFunction((cid) => document.getElementById(cid)?.shadowRoot != null, id)
  await realClickSelector(page, id, '__none__', triggerSelector)
}

/** 断言面板完整落在当前可视带内（0.5px 亚像素容差，跨引擎分数布局不误判；旧缺陷偏移 50px+ 必被抓） */
async function expectWithinBand(
  page: import('@playwright/test').Page,
  id: string,
  portalClass: string,
  selector: string,
): Promise<RectBox> {
  const band = await readBand(page)
  await expect
    .poll(async () => {
      const r = await boxOf(page, id, portalClass, selector)
      const ok =
        r.top >= band.top - 0.5 &&
        r.bottom <= band.bottom + 0.5 &&
        r.left >= band.left - 0.5 &&
        r.right <= band.right + 0.5
      return ok ? 'ok' : `out-of-band rect=${JSON.stringify(r)} band=${JSON.stringify(band)}`
    })
    .toBe('ok')
  return boxOf(page, id, portalClass, selector)
}

test.describe('form + data 可视带定位（offsetTop=120, height=380, offsetLeft=40）', () => {
  test.use({ viewport: { width: 800, height: 700 } })

  test('date-picker：面板完整落在可视带内，vv scroll 推起后重定位，真实点击日期写回', async ({ page }) => {
    await openIsolatedPage(
      page,
      `<div style="position:fixed;left:60px;top:200px;width:220px;">
        <oas-date-picker id="dp" value="2026-08-09" placeholder="选择日期"></oas-date-picker>
      </div>`,
    )
    await openByTrigger(page, 'dp', '[part="trigger"]')
    await page.waitForFunction(() => document.querySelector('.oas-portal-date-picker') != null)

    // 单栏日期面板自然高 378px：可视带高 420（[120, 540]）容下面板 + 上下 8px 边距；
    // 旧实现忽略 offsetTop 会把面板顶夹到 34px（越出带顶 120）
    await setVv(page, { height: 420 }, 'resize')
    const first = await expectWithinBand(page, 'dp', 'oas-portal-date-picker', '[part="dropdown"]')
    expect(first.top).toBeGreaterThanOrEqual(120)

    // 键盘推起：可视带 [120, 540] → [160, 580]（vv scroll 通道驱动重定位）
    await setVv(page, { offsetTop: 160 }, 'scroll')
    const pushed = await expectWithinBand(page, 'dp', 'oas-portal-date-picker', '[part="dropdown"]')
    expect(pushed.top).toBeGreaterThanOrEqual(160)

    // 真实点击 2026-08-15 → value 写回 + oas-change 派发 + 面板收起
    await page.evaluate(() => {
      ;(window as unknown as { __changes: unknown[] }).__changes = []
      document.getElementById('dp')!.addEventListener('oas-change', (e) => {
        ;(window as unknown as { __changes: unknown[] }).__changes.push((e as CustomEvent).detail)
      })
    })
    await realClickSelector(page, 'dp', 'oas-portal-date-picker', '.day[data-date="2026-08-15"]')
    await expect
      .poll(() => page.evaluate(() => document.getElementById('dp')!.getAttribute('value')))
      .toBe('2026-08-15')
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __changes: unknown[] }).__changes))
      .toEqual([{ value: '2026-08-15' }])
    await expect.poll(() => page.evaluate(() => document.querySelector('.oas-portal-date-picker'))).toBeNull()
    expect(consoleOf(page), 'console 零告警').toEqual([])
  })

  test('cascader：可滚动长列面板落在可视带内，真实点击下钻两级写回', async ({ page }) => {
    const roots = [
      {
        label: '浙江',
        value: 'zj',
        children: [
          { label: '杭州', value: 'hz' },
          { label: '宁波', value: 'nb' },
        ],
      },
      ...Array.from({ length: 11 }, (_, i) => ({ label: `省份${i + 1}`, value: `p${i + 1}` })),
    ]
    await openIsolatedPage(
      page,
      `<div style="position:fixed;left:60px;top:200px;width:220px;">
        <oas-cascader id="cs" placeholder="选择地区" options='${JSON.stringify(roots)}'></oas-cascader>
      </div>`,
    )
    await openByTrigger(page, 'cs', '[part="trigger"]')
    await page.waitForFunction(() => document.querySelector('.oas-portal-cascader') != null)

    const box = await expectWithinBand(page, 'cs', 'oas-portal-cascader', '.dropdown')
    expect(box.height).toBeGreaterThan(200)
    expect(box.top).toBeGreaterThanOrEqual(120)

    // 第一级真实点击「浙江」下钻出第二列，再真实点击「杭州」提交叶子路径
    await realClickByText(page, 'oas-portal-cascader', '.option', '浙江')
    await page.waitForFunction(
      () =>
        document.querySelector<HTMLElement>('.oas-portal-cascader')?.shadowRoot?.querySelectorAll('.panel').length ===
        2,
    )
    await expectWithinBand(page, 'cs', 'oas-portal-cascader', '.dropdown')

    await realClickByText(page, 'oas-portal-cascader', '.option', '杭州', '.panel:nth-child(2)')
    await expect
      .poll(() => page.evaluate(() => document.getElementById('cs')!.getAttribute('value')))
      .toBe('["zj","hz"]')
    await expect.poll(() => page.evaluate(() => document.querySelector('.oas-portal-cascader'))).toBeNull()
    expect(consoleOf(page), 'console 零告警').toEqual([])
  })

  test('tree-select：长树面板落在可视带内，真实点击节点写回', async ({ page }) => {
    const nodes = Array.from({ length: 12 }, (_, i) => ({ label: `节点${i}`, value: `n${i}` }))
    await openIsolatedPage(
      page,
      `<div style="position:fixed;left:60px;top:200px;width:220px;">
        <oas-tree-select id="ts" placeholder="选择节点" options='${JSON.stringify(nodes)}'></oas-tree-select>
      </div>`,
    )
    await openByTrigger(page, 'ts', '[part="trigger"]')
    await page.waitForFunction(() => document.querySelector('.oas-portal-tree-select') != null)

    const box = await expectWithinBand(page, 'ts', 'oas-portal-tree-select', '.dropdown')
    expect(box.height).toBeGreaterThan(240)
    expect(box.top).toBeGreaterThanOrEqual(120)

    await page.evaluate(() => {
      ;(window as unknown as { __changes: unknown[] }).__changes = []
      document.getElementById('ts')!.addEventListener('oas-change', (e) => {
        ;(window as unknown as { __changes: unknown[] }).__changes.push((e as CustomEvent).detail)
      })
    })
    await realClickSelector(page, 'ts', 'oas-portal-tree-select', '.node[data-index="0"] .label')
    await expect.poll(() => page.evaluate(() => document.getElementById('ts')!.getAttribute('value'))).toBe('n0')
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __changes: unknown[] }).__changes))
      .toEqual([{ value: 'n0', labels: ['节点0'] }])
    await expect.poll(() => page.evaluate(() => document.querySelector('.oas-portal-tree-select'))).toBeNull()
    expect(consoleOf(page), 'console 零告警').toEqual([])
  })

  test('color-picker：面板完整落在可视带内，vv scroll 推起后重定位，真实点击预设色写回', async ({ page }) => {
    await openIsolatedPage(
      page,
      `<div style="position:fixed;left:60px;top:200px;width:160px;">
        <oas-color-picker id="cp" value="#ff0000" preset='["#ff0000","#00ff00","#0000ff"]'></oas-color-picker>
      </div>`,
    )
    await openByTrigger(page, 'cp', '[part="trigger"]')
    await page.waitForFunction(() => document.querySelector('.oas-portal-color-picker') != null)

    const first = await expectWithinBand(page, 'cp', 'oas-portal-color-picker', '[part="panel"]')
    expect(first.height).toBeGreaterThan(240)
    expect(first.top).toBeGreaterThanOrEqual(120)

    // 键盘推起：可视带 [120, 500] → [180, 560]（面板自然高 363.25px，带高保持 380px）
    await setVv(page, { offsetTop: 180 }, 'scroll')
    const pushed = await expectWithinBand(page, 'cp', 'oas-portal-color-picker', '[part="panel"]')
    expect(pushed.top).toBeGreaterThanOrEqual(180)

    await realClickSelector(page, 'cp', 'oas-portal-color-picker', '[part="preset"][aria-label="#00ff00"]')
    await expect.poll(() => page.evaluate(() => document.getElementById('cp')!.getAttribute('value'))).toBe('#00ff00')
    expect(consoleOf(page), 'console 零告警').toEqual([])
  })

  test('table 过滤面板：按可视带翻转/夹取落在带内，真实点击选项过滤写回', async ({ page }) => {
    const cols = [
      {
        key: 'name',
        title: '姓名',
        filterable: true,
        filters: [
          { label: '张三', value: '张三' },
          { label: '李四', value: '李四' },
          { label: '王五', value: '王五' },
        ],
      },
      { key: 'age', title: '年龄' },
    ]
    const data = [
      { name: '张三', age: 30 },
      { name: '李四', age: 25 },
      { name: '王五', age: 35 },
    ]
    // 表头位于可视带中下部：旧按 [0, 380] 会把面板翻转到带顶 120 之上；水平 left=10 < 带左缘 40
    await openIsolatedPage(
      page,
      `<div style="position:fixed;left:10px;top:240px;width:600px;">
        <oas-table id="tb" columns='${JSON.stringify(cols)}' data='${JSON.stringify(data)}'></oas-table>
      </div>`,
    )
    await page.waitForFunction(() => document.getElementById('tb')?.shadowRoot?.querySelector('.filter-btn') != null)
    await realClickSelector(page, 'tb', '__none__', 'th[data-key="name"] .filter-btn')
    await page.waitForFunction(() => document.querySelector('.oas-portal-table-filter') != null)

    const box = await expectWithinBand(page, 'tb', 'oas-portal-table-filter', '.filter-panel')
    expect(box.top).toBeGreaterThanOrEqual(120)
    expect(box.left).toBeGreaterThanOrEqual(40)

    await page.evaluate(() => {
      ;(window as unknown as { __filters: unknown[] }).__filters = []
      document.getElementById('tb')!.addEventListener('oas-filter-change', (e) => {
        ;(window as unknown as { __filters: unknown[] }).__filters.push((e as CustomEvent).detail)
      })
    })
    await realClickByText(page, 'oas-portal-table-filter', '.filter-option', '李四')

    await expect
      .poll(() => page.evaluate(() => document.getElementById('tb')!.getAttribute('filter-values')))
      .toBe('{"name":"李四"}')
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __filters: unknown[] }).__filters))
      .toEqual([{ filters: { name: '李四' } }])
    await expect
      .poll(() =>
        page.evaluate(() => document.getElementById('tb')!.shadowRoot!.querySelectorAll('[part="row"]').length),
      )
      .toBe(1)
    await expect.poll(() => page.evaluate(() => document.querySelector('.oas-portal-table-filter'))).toBeNull()
    expect(consoleOf(page), 'console 零告警').toEqual([])
  })

  test('桌面 offset=0 基线：date-picker 锚定触发器下方 4px，不翻转不偏移', async ({ page }) => {
    await openIsolatedPage(
      page,
      `<div style="position:fixed;left:100px;top:200px;width:220px;">
        <oas-date-picker id="dp" value="2026-08-09"></oas-date-picker>
      </div>`,
    )
    await setVv(page, { width: 800, height: 700, offsetLeft: 0, offsetTop: 0 }, 'resize')
    await openByTrigger(page, 'dp', '[part="trigger"]')
    await page.waitForFunction(() => document.querySelector('.oas-portal-date-picker') != null)

    const geom = await page.evaluate(() => {
      const trig = document.getElementById('dp')!.shadowRoot!.querySelector('[part="trigger"]')!.getBoundingClientRect()
      const panel = document
        .querySelector('.oas-portal-date-picker')!
        .shadowRoot!.querySelector('[part="dropdown"]')!
        .getBoundingClientRect()
      return { trigBottom: trig.bottom, trigLeft: trig.left, panelTop: panel.top, panelLeft: panel.left }
    })
    expect(geom.panelTop).toBe(geom.trigBottom + 4)
    expect(geom.panelLeft).toBe(geom.trigLeft)
    expect(consoleOf(page), 'console 零告警').toEqual([])
  })

  test('RTL + offsetLeft=40：交叉轴按方向对齐触发器右缘/左缘，真实点击写回', async ({ page }) => {
    await openIsolatedPage(
      page,
      `<div dir="rtl" style="position:fixed;left:560px;top:150px;width:220px;">
        <oas-date-picker id="dp" value="2026-08-09" placement="bottom-start"></oas-date-picker>
      </div>
      <div dir="rtl" style="position:fixed;left:60px;top:150px;width:160px;">
        <oas-color-picker id="cp" value="#ff0000" placement="bottom-end" preset='["#ff0000","#00ff00","#0000ff"]'></oas-color-picker>
      </div>`,
    )
    // 纵向带放宽到 [120, 600]，让两块面板自然落在带内；水平带保持 [40, 800]（offsetLeft=40）
    await setVv(page, { height: 480 }, 'resize')

    // date-picker：RTL bottom-start = 面板右缘对齐触发器右缘（旧实现按 LTR 右溢出误翻到左缘对齐）
    await openByTrigger(page, 'dp', '[part="trigger"]')
    await page.waitForFunction(() => document.querySelector('.oas-portal-date-picker') != null)
    await expect
      .poll(async () => {
        const geom = await page.evaluate(() => {
          const trig = document
            .getElementById('dp')!
            .shadowRoot!.querySelector('[part="trigger"]')!
            .getBoundingClientRect()
          const panel = document
            .querySelector('.oas-portal-date-picker')!
            .shadowRoot!.querySelector('[part="dropdown"]')!
            .getBoundingClientRect()
          return { trigRight: trig.right, panelRight: panel.right, panelLeft: panel.left, panelWidth: panel.width }
        })
        return Math.abs(geom.panelRight - geom.trigRight) <= 0.5 &&
          Math.abs(geom.panelLeft - (geom.trigRight - geom.panelWidth)) <= 0.5
          ? 'ok'
          : JSON.stringify(geom)
      })
      .toBe('ok')
    await expectWithinBand(page, 'dp', 'oas-portal-date-picker', '[part="dropdown"]')

    await realClickSelector(page, 'dp', 'oas-portal-date-picker', '.day[data-date="2026-08-15"]')
    await expect
      .poll(() => page.evaluate(() => document.getElementById('dp')!.getAttribute('value')))
      .toBe('2026-08-15')
    await expect.poll(() => page.evaluate(() => document.querySelector('.oas-portal-date-picker'))).toBeNull()

    // color-picker：RTL bottom-end = 面板左缘对齐触发器左缘（旧实现按 LTR 左溢出误翻到右缘对齐）
    await openByTrigger(page, 'cp', '[part="trigger"]')
    await page.waitForFunction(() => document.querySelector('.oas-portal-color-picker') != null)
    await expect
      .poll(async () => {
        const geom = await page.evaluate(() => {
          const trig = document
            .getElementById('cp')!
            .shadowRoot!.querySelector('[part="trigger"]')!
            .getBoundingClientRect()
          const panel = document
            .querySelector('.oas-portal-color-picker')!
            .shadowRoot!.querySelector('[part="panel"]')!
            .getBoundingClientRect()
          return { trigLeft: trig.left, panelLeft: panel.left }
        })
        return Math.abs(geom.panelLeft - geom.trigLeft) <= 0.5 ? 'ok' : JSON.stringify(geom)
      })
      .toBe('ok')
    await expectWithinBand(page, 'cp', 'oas-portal-color-picker', '[part="panel"]')

    await realClickSelector(page, 'cp', 'oas-portal-color-picker', '[part="preset"][aria-label="#00ff00"]')
    await expect.poll(() => page.evaluate(() => document.getElementById('cp')!.getAttribute('value'))).toBe('#00ff00')
    expect(consoleOf(page), 'console 零告警').toEqual([])
  })
})
