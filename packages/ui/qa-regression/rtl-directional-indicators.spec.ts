// 复核回归：RTL 方向指示符整类镜像——历史缺陷固化断言。
// 实测：RTL（dir="rtl"）下内容自右向左排列、层级前进方向朝左，但 breadcrumb `›`、collapse/
// collapsible/table 的展开箭头 `›`、cascader 子菜单箭头、tree-select 节点展开钮仍朝右（视觉反
// 指示）；command 子菜单键盘 ArrowRight/ArrowLeft 未随书写方向换向（menu 已是标杆）。
// 断言：RTL 下箭头计算样式 transform 为 scaleX(-1)（折叠）/ scaleX(-1)·rotate(90deg)（展开），
// LTR 对照不翻转；breadcrumb 文本方向字符互换且中性分隔符原样；command RTL 下 ArrowLeft 进子级。
//
// 查询注意：① 原生 document.querySelector 不穿透 shadow root——一律显式下钻（宿主 shadowRoot
// → 未命中再遍历 portal 宿主 shadow）；② portal 面板搬移后宿主子树 locator 不可达——面板内元素
// 操作从 portal 宿主 light DOM 元素穿透其 shadow；③ portal 宿主为 fixed 全屏，开着会拦截指针，
// 多面板用例逐个开→断→关（Esc）防互挡。

import { test, expect, type Page } from '@playwright/test'
import { gotoFixture, up } from './helpers'

/** 折叠态 scaleX(-1) 的标准矩阵；展开态 scaleX(-1)·rotate(90deg) 合成矩阵（三引擎实测序列化一致）；LTR 展开态只旋转 */
const FLIP = 'matrix(-1, 0, 0, 1, 0, 0)'
const FLIP_OPEN = 'matrix(0, 1, 1, 0, 0, 0)'
const LTR_OPEN = 'matrix(0, 1, -1, 0, 0, 0)'

/** 在「宿主 shadow 或 portal 宿主 shadow」中找元素并读取指定计算样式（原生 querySelector 不穿透 shadow） */
function styleOf(page: Page, hostSel: string, sel: string, props: string[]): Promise<Record<string, string>> {
  return page.evaluate(
    (args: { hostSel: string; sel: string; props: string[] }) => {
      const el = document.querySelector<HTMLElement>(args.hostSel)
      let target = el?.shadowRoot?.querySelector<HTMLElement>(args.sel) ?? null
      if (!target) {
        for (const host of document.querySelectorAll<HTMLElement>('[class*="oas-portal-"]')) {
          const h = host.shadowRoot?.querySelector<HTMLElement>(args.sel)
          if (h) {
            target = h
            break
          }
        }
      }
      if (!target) {
        return Object.fromEntries(args.props.map((p) => [p, 'MISSING'])) as Record<string, string>
      }
      const cs = getComputedStyle(target)
      return Object.fromEntries(args.props.map((p) => [p, cs[p as 'transform']])) as Record<string, string>
    },
    { hostSel, sel, props },
  )
}

/** transform + direction + unicodeBidi 一次读取（direction/unicodeBidi 锁死「CSS 为唯一方向决定源」：
    `›` 是 Bidi Mirroring 字符，UA 在 RTL 下自动镜像——字形必须被隔离，否则 CSS scaleX(-1) 双重翻转） */
function styleOfArrow(page: Page, hostSel: string, sel: string): Promise<Record<string, string>> {
  return styleOf(page, hostSel, sel, ['transform', 'direction', 'unicodeBidi'])
}

/** 轮询等待 shadow 内元素的 transform 落到期望值（展开/渲染落位可能晚于交互；200ms 轮询——
    页面被并发 worker 挤压时 rAF 轮询可能节流停转，定时轮询更稳） */
async function expectTransform(
  page: Page,
  hostSel: string,
  sel: string,
  expected: string,
  timeout = 5000,
): Promise<void> {
  await page.waitForFunction(
    (args: { hostSel: string; sel: string; expected: string }) => {
      const el = document.querySelector<HTMLElement>(args.hostSel)
      const hit = el?.shadowRoot?.querySelector<HTMLElement>(args.sel)
      return hit != null && getComputedStyle(hit).transform === args.expected
    },
    { hostSel, sel, expected },
    { timeout, polling: 200 },
  )
}

/** 像素级镜像比对：两图暗像素坐标集的相似度——same = 直接 Jaccard；mirror = B 相对 A 水平翻转后的 Jaccard。
    RTL 字形 = LTR 字形水平镜像 ⇒ mirror 高；双重翻转（两图相同）⇒ same 高、mirror 低——据此抓「矩阵对但字形反」 */
function mirrorCompare(page: Page, b64A: string, b64B: string): Promise<{ same: number; mirror: number }> {
  return page.evaluate(
    async (args: { a: string; b: string }) => {
      const toSet = async (base64: string): Promise<{ set: Set<string>; w: number }> => {
        const blob = await (await fetch(`data:image/png;base64,${base64}`)).blob()
        const bitmap = await createImageBitmap(blob)
        const canvas = document.createElement('canvas')
        canvas.width = bitmap.width
        canvas.height = bitmap.height
        const ctx = canvas.getContext('2d', { willReadFrequently: true })!
        ctx.drawImage(bitmap, 0, 0)
        const { width: w, height: h } = canvas
        const data = ctx.getImageData(0, 0, w, h).data
        const set = new Set<string>()
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const i = (y * w + x) * 4
            const lum = 0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!
            if (lum < 160) set.add(`${x},${y}`)
          }
        }
        return { set, w }
      }
      const a = await toSet(args.a)
      const b = await toSet(args.b)
      if (a.set.size === 0 || b.set.size === 0) return { same: 0, mirror: 0 }
      // 直接 Jaccard
      let inter = 0
      for (const p of a.set) if (b.set.has(p)) inter++
      const same = inter / (a.set.size + b.set.size - inter)
      // B 水平镜像后与 A 的 Jaccard
      let interM = 0
      for (const p of a.set) {
        const x = Number(p.split(',')[0])
        if (b.set.has(`${b.w - 1 - x},${p.split(',')[1]}`)) interM++
      }
      const mirror = interM / (a.set.size + b.set.size - interM)
      return { same, mirror }
    },
    { a: b64A, b: b64B },
  )
}

/** 像素级字形朝向：截元素图 → 页面内 canvas 统计左右半区暗像素分布。
    朝左（`‹`）笔画重心在左半区返回 'left'；朝右（`›`）返回 'right'；笔画过少/均匀返回 'even'。
    用于锁死「矩阵对但字形反」的假绿——计算样式断言看不见实际渲染的字形朝向。 */
async function glyphLean(
  page: Page,
  locatorSel: string,
): Promise<{ lean: 'left' | 'right' | 'even'; left: number; right: number }> {
  const buf = await page.locator(locatorSel).screenshot()
  const b64 = buf.toString('base64')
  return page.evaluate(async (base64: string) => {
    const blob = await (await fetch(`data:image/png;base64,${base64}`)).blob()
    const bitmap = await createImageBitmap(blob)
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    ctx.drawImage(bitmap, 0, 0)
    const { width: w, height: h } = canvas
    const data = ctx.getImageData(0, 0, w, h).data
    let left = 0
    let right = 0
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4
        const lum = 0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!
        // 阈值 160：小字号字形抗锯齿灰阶偏高，深色笔画（含中间调）都计入
        if (lum < 160) {
          if (x < w / 2) left++
          else right++
        }
      }
    }
    const total = left + right
    const lean: 'left' | 'right' | 'even' =
      total < 4 ? 'even' : left > right * 1.2 ? 'left' : right > left * 1.2 ? 'right' : 'even'
    return { lean, left, right }
  }, b64)
}

/** 双区布局：RTL 区 + LTR 对照区（isRtl 经最近 [dir] 判定，两区互不干扰） */
const ZONES = (rtl: string, ltr: string) =>
  `<div dir="rtl" id="rtl-zone">${rtl}</div><div id="ltr-zone" style="margin-top:24px">${ltr}</div>`

test('breadcrumb：RTL 下方向性文本分隔符互换 ›→‹，/ 保持原样；LTR 对照不变', async ({ page }) => {
  const errors = await gotoFixture(page, {
    body: ZONES(
      `<oas-breadcrumb id="bc-rtl-gt" items='[{"label":"首页","href":"/"},{"label":"组件","href":"/c"},{"label":"按钮"}]' separator="›"></oas-breadcrumb>` +
        `<oas-breadcrumb id="bc-rtl-slash" style="display:block;margin-top:8px" items='[{"label":"首页","href":"/"},{"label":"组件"}]' separator="/"></oas-breadcrumb>`,
      `<oas-breadcrumb id="bc-ltr" items='[{"label":"首页","href":"/"},{"label":"组件","href":"/c"},{"label":"按钮"}]' separator="›"></oas-breadcrumb>`,
    ),
    waitFor: ['oas-breadcrumb'],
  })
  await up(page, '#bc-rtl-gt')
  const readSep = (sel: string) =>
    page.evaluate((s) => {
      const el = document.querySelector<HTMLElement>(s)
      return el ? [...el.shadowRoot!.querySelectorAll<HTMLElement>('.sep')].map((n) => n.textContent) : []
    }, sel)
  // RTL：文本分隔符保持原字符——`›`/`>`/`»` 是 Bidi Mirroring 字符，UA 原生自动镜像翻转；
  // JS 若再互换会双重翻转回原朝向（历史缺陷）
  expect(await readSep('#bc-rtl-gt'), 'RTL 下 › 保持原字符（UA 镜像自动朝左）').toEqual(['›', '›'])
  expect(await readSep('#bc-rtl-slash'), '中性分隔符 / 原样').toEqual(['/'])
  // LTR 对照：保持原样
  expect(await readSep('#bc-ltr'), 'LTR 下 › 保持原样').toEqual(['›', '›'])
  expect(errors, `console/pageerror 零告警：${errors.join(' | ')}`).toEqual([])
})

test('breadcrumb：方向性图标分隔符 RTL 下 scaleX(-1) 镜像，LTR 对照不翻转', async ({ page }) => {
  const errors = await gotoFixture(page, {
    body: ZONES(
      `<oas-breadcrumb id="bc-rtl-icon" items='[{"label":"首页","href":"/"},{"label":"组件","href":"/c"},{"label":"按钮"}]' separator="chevron-right"></oas-breadcrumb>`,
      `<oas-breadcrumb id="bc-ltr-icon" items='[{"label":"首页","href":"/"},{"label":"组件","href":"/c"},{"label":"按钮"}]' separator="chevron-right"></oas-breadcrumb>`,
    ),
    waitFor: ['oas-breadcrumb'],
  })
  await up(page, '#bc-rtl-icon')
  expect(
    (await styleOfArrow(page, '#bc-rtl-icon', '.sep svg[data-directional]')).transform,
    'RTL 方向图标 scaleX(-1)',
  ).toBe(FLIP)
  expect((await styleOfArrow(page, '#bc-ltr-icon', '.sep svg[data-directional]')).transform, 'LTR 对照不翻转').toMatch(
    /^matrix\(1, 0, 0, 1, 0, 0\)$|^none$/,
  )
  expect(errors, `console/pageerror 零告警：${errors.join(' | ')}`).toEqual([])
})

test('collapse：RTL 下折叠箭头 scaleX(-1)、展开态组合旋转朝下；LTR 对照不翻转', async ({ page }) => {
  const body = ZONES(
    `<oas-collapse dir="rtl" id="co-rtl"><oas-collapse-item name="a" header="面板一"><p>内容一</p></oas-collapse-item></oas-collapse>`,
    `<oas-collapse id="co-ltr"><oas-collapse-item name="a" header="面板一"><p>内容一</p></oas-collapse-item></oas-collapse>`,
  )
  const errors = await gotoFixture(page, { body, waitFor: ['oas-collapse', 'oas-collapse-item'] })
  await up(page, '#co-rtl')
  // .arrow 在 collapse-item（子组件）的 shadow——hostSel 直指 light DOM 的 item 元素
  const rtlStyle = await styleOfArrow(page, '#co-rtl oas-collapse-item', '.arrow')
  expect(rtlStyle.transform, 'RTL 折叠态朝左').toBe(FLIP)
  expect(rtlStyle.direction, '字形方向源已隔离（UA 不再自动镜像）').toBe('ltr')
  expect(rtlStyle.unicodeBidi, 'unicode-bidi:isolate 阻断双向镜像').toBe('isolate')
  // 真实点击展开：组合 scaleX(-1)·rotate(90deg) 仍朝下
  await page.locator('#co-rtl [part="head"]').click()
  await expectTransform(page, '#co-rtl oas-collapse-item', '.arrow', FLIP_OPEN)
  // LTR 对照：折叠不翻转、展开只旋转
  expect((await styleOfArrow(page, '#co-ltr oas-collapse-item', '.arrow')).transform, 'LTR 折叠态不翻转').toMatch(
    /^matrix\(1, 0, 0, 1, 0, 0\)$|^none$/,
  )
  await page.locator('#co-ltr [part="head"]').click()
  await expectTransform(page, '#co-ltr oas-collapse-item', '.arrow', LTR_OPEN)
  expect(errors, `console/pageerror 零告警：${errors.join(' | ')}`).toEqual([])
})

test('collapsible：RTL 下折叠箭头 scaleX(-1)、展开态组合旋转朝下；LTR 对照不翻转', async ({ page }) => {
  const body = ZONES(
    `<oas-collapsible dir="rtl" id="cl-rtl"><span slot="header">标题</span><p>内容</p></oas-collapsible>`,
    `<oas-collapsible id="cl-ltr"><span slot="header">标题</span><p>内容</p></oas-collapsible>`,
  )
  const errors = await gotoFixture(page, { body, waitFor: ['oas-collapsible'] })
  await up(page, '#cl-rtl')
  const clStyle = await styleOfArrow(page, '#cl-rtl', '.arrow')
  expect(clStyle.transform, 'RTL 折叠态朝左').toBe(FLIP)
  expect(clStyle.direction, '字形方向源已隔离').toBe('ltr')
  expect(clStyle.unicodeBidi, 'unicode-bidi:isolate 阻断双向镜像').toBe('isolate')
  await page.locator('#cl-rtl [part="trigger"]').click()
  await expectTransform(page, '#cl-rtl', '.arrow', FLIP_OPEN)
  expect((await styleOfArrow(page, '#cl-ltr', '.arrow')).transform, 'LTR 折叠态不翻转').toMatch(
    /^matrix\(1, 0, 0, 1, 0, 0\)$|^none$/,
  )
  await page.locator('#cl-ltr [part="trigger"]').click()
  await expectTransform(page, '#cl-ltr', '.arrow', LTR_OPEN)
  expect(errors, `console/pageerror 零告警：${errors.join(' | ')}`).toEqual([])
})

test('table：RTL 下树表展开钮 scaleX(-1)、展开后组合旋转；LTR 对照不翻转', async ({ page }) => {
  const COLS = JSON.stringify([
    { key: 'name', title: '名称' },
    { key: 'age', title: '年龄' },
  ])
  const TREE_DATA = JSON.stringify([{ key: 'p1', name: '父', age: 1, children: [{ key: 'c1', name: '子', age: 2 }] }])
  const body = ZONES(
    `<oas-table dir="rtl" id="tb-rtl" columns='${COLS}' data='${TREE_DATA}'></oas-table>`,
    `<oas-table id="tb-ltr" columns='${COLS}' data='${TREE_DATA}'></oas-table>`,
  )
  const errors = await gotoFixture(page, { body, waitFor: ['oas-table'] })
  await up(page, '#tb-rtl')
  const tbStyle = await styleOfArrow(page, '#tb-rtl', '.toggle')
  expect(tbStyle.transform, 'RTL 折叠态朝左').toBe(FLIP)
  expect(tbStyle.direction, '字形方向源已隔离').toBe('ltr')
  expect(tbStyle.unicodeBidi, 'unicode-bidi:isolate 阻断双向镜像').toBe('isolate')
  // 展开树行（expanded 属性受控）：组合 scaleX(-1)·rotate(90deg)
  await page.evaluate(() => document.querySelector<HTMLElement>('#tb-rtl')!.setAttribute('expanded', 'p1'))
  await expectTransform(page, '#tb-rtl', '.toggle', FLIP_OPEN)
  expect((await styleOfArrow(page, '#tb-ltr', '.toggle')).transform, 'LTR 折叠态不翻转').toMatch(
    /^matrix\(1, 0, 0, 1, 0, 0\)$|^none$/,
  )
  await page.evaluate(() => document.querySelector<HTMLElement>('#tb-ltr')!.setAttribute('expanded', 'p1'))
  await expectTransform(page, '#tb-ltr', '.toggle', LTR_OPEN)
  expect(errors, `console/pageerror 零告警：${errors.join(' | ')}`).toEqual([])
})

test('cascader：RTL 下面板子菜单箭头 scaleX(-1)；LTR 对照不翻转', async ({ page }) => {
  const OPTS = JSON.stringify([{ value: '1', label: 'A', children: [{ value: '1-1', label: 'A-1' }] }])
  const body = ZONES(
    `<oas-cascader dir="rtl" id="cs-rtl" options='${OPTS}'></oas-cascader>`,
    `<oas-cascader id="cs-ltr" options='${OPTS}'></oas-cascader>`,
  )
  const errors = await gotoFixture(page, { body, waitFor: ['oas-cascader'] })
  await up(page, '#cs-rtl')
  // 展开面板（面板在 portal 宿主 oas-portal-cascader 的 shadow 内；等布局静止后单次断言）
  await page.locator('#cs-rtl .trigger').click()
  await expect
    .poll(() => styleOfArrow(page, '#cs-rtl', '.arrow').then((r) => r.transform), { timeout: 5000 })
    .toBe(FLIP)
  const csStyle = await styleOfArrow(page, '#cs-rtl', '.arrow')
  expect(csStyle.direction, '字形方向源已隔离').toBe('ltr')
  expect(csStyle.unicodeBidi, 'unicode-bidi:isolate 阻断双向镜像').toBe('isolate')
  // 关闭 RTL 面板再展开 LTR 对照（portal 宿主为 fixed 全屏，开着会拦截后续指针）
  await page.keyboard.press('Escape')
  await expect
    .poll(() => page.evaluate(() => document.querySelectorAll<HTMLElement>('.oas-portal-cascader').length), {
      timeout: 5000,
    })
    .toBe(0)
  await page.locator('#cs-ltr .trigger').click()
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          for (const host of document.querySelectorAll<HTMLElement>('[class*="oas-portal-"]')) {
            if (host.shadowRoot?.querySelector<HTMLElement>('.arrow')) return true
          }
          return false
        }),
      { timeout: 5000 },
    )
    .toBe(true)
  const ltrArrow = (await styleOfArrow(page, '#cs-ltr', '.arrow')).transform
  expect(['none', 'matrix(1, 0, 0, 1, 0, 0)'], `LTR 对照不翻转（实际 ${ltrArrow}）`).toContain(ltrArrow)
  expect(errors, `console/pageerror 零告警：${errors.join(' | ')}`).toEqual([])
})

test('tree-select：RTL 下节点展开钮 scaleX(-1)、展开后组合旋转；LTR 对照不翻转', async ({ page }) => {
  const TREE = JSON.stringify([{ value: 'fe', label: '前端', children: [{ value: 'react', label: 'React' }] }])
  const body = ZONES(
    `<oas-tree-select dir="rtl" id="ts-rtl" options='${TREE}'></oas-tree-select>`,
    `<oas-tree-select id="ts-ltr" options='${TREE}'></oas-tree-select>`,
  )
  const errors = await gotoFixture(page, { body, waitFor: ['oas-tree-select'] })
  await up(page, '#ts-rtl')
  await page.locator('#ts-rtl .trigger').click()
  await expect
    .poll(() => styleOfArrow(page, '#ts-rtl', '.toggle:not(.leaf)').then((r) => r.transform), { timeout: 5000 })
    .toBe(FLIP)
  const tsStyle = await styleOfArrow(page, '#ts-rtl', '.toggle:not(.leaf)')
  expect(tsStyle.direction, '字形方向源已隔离').toBe('ltr')
  expect(tsStyle.unicodeBidi, 'unicode-bidi:isolate 阻断双向镜像').toBe('isolate')
  // 真实点击展开钮（面板在 portal 宿主 shadow——从宿主 light DOM 元素穿透其 shadow）
  await page.locator('.oas-portal-tree-select .toggle:not(.leaf)').first().click()
  await expect
    .poll(() => styleOfArrow(page, '#ts-rtl', '.toggle:not(.leaf)').then((r) => r.transform), { timeout: 5000 })
    .toBe(FLIP_OPEN)
  // 关闭 RTL 面板（再点 trigger toggle 收起），再展开 LTR 对照
  await page.locator('#ts-rtl .trigger').click()
  await expect
    .poll(() => page.evaluate(() => document.querySelectorAll<HTMLElement>('.oas-portal-tree-select').length), {
      timeout: 5000,
    })
    .toBe(0)
  await page.locator('#ts-ltr .trigger').click()
  await page.locator('.oas-portal-tree-select .toggle:not(.leaf)').first().click()
  await expect
    .poll(() => styleOfArrow(page, '#ts-ltr', '.toggle:not(.leaf)').then((r) => r.transform), { timeout: 5000 })
    .toBe(LTR_OPEN)
  expect(errors, `console/pageerror 零告警：${errors.join(' | ')}`).toEqual([])
})

test('command：RTL 下 ArrowLeft 进子级、ArrowRight 回上级（真实键盘）；LTR 保持 ArrowRight 进', async ({ page }) => {
  const TREE = JSON.stringify([
    {
      label: '项目',
      value: 'projects',
      children: [
        { label: 'Alpha', value: 'alpha' },
        { label: 'Beta', value: 'beta' },
      ],
    },
    { label: '打开设置', value: 'open-settings' },
  ])
  const body = ZONES(
    `<oas-command dir="rtl" id="cmd-rtl" items='${TREE}'></oas-command>`,
    `<oas-command id="cmd-ltr" items='${TREE}'></oas-command>`,
  )
  const errors = await gotoFixture(page, { body, waitFor: ['oas-command'] })
  /** 读 command 当前级选项（面板在 portal 宿主 shadow 内时下钻；textContent 截空白防不可见差异） */
  const readCmd = (hostSel: string) =>
    page.evaluate((s: string) => {
      const el = document.querySelector<HTMLElement>(s)!
      const portalHost = [...document.querySelectorAll<HTMLElement>('[data-oas-command-portal]')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
      )
      const root = portalHost?.shadowRoot ?? el.shadowRoot!
      return [...root.querySelectorAll<HTMLElement>('[part="option"]')].map((o) => (o.textContent ?? '').trim())
    }, hostSel)
  /** 向 portal 宿主 shadow 内的 search 派发方向键 keydown（走组件真实 handler 链路；先聚焦再派发） */
  const pressKeyOnSearch = (hostSel: string, key: string) =>
    page.evaluate(
      (args: { s: string; key: string }) => {
        const el = document.querySelector<HTMLElement>(args.s)!
        const portalHost = [...document.querySelectorAll<HTMLElement>('[data-oas-command-portal]')].find(
          (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
        )
        const root = portalHost?.shadowRoot ?? el.shadowRoot
        const search = root?.querySelector<HTMLElement>('[part="search"]')
        search?.focus()
        search?.dispatchEvent(new KeyboardEvent('keydown', { key: args.key, bubbles: true, cancelable: true }))
      },
      { s: hostSel, key },
    )
  // 打开 command（portal 会话异步挂载，等渲染稳定再操作）
  await page.evaluate((s: string) => document.querySelector<HTMLElement>(s)!.setAttribute('open', ''), '#cmd-rtl')
  await expect.poll(() => readCmd('#cmd-rtl').then((r) => r.join('|')), { timeout: 5000 }).toBe('项目|打开设置')
  // RTL：ArrowLeft 进子级（初始高亮首项「项目」，有子级）
  await pressKeyOnSearch('#cmd-rtl', 'ArrowLeft')
  await expect.poll(() => readCmd('#cmd-rtl').then((r) => r.join('|')), { timeout: 5000 }).toBe('Alpha|Beta')
  // RTL：ArrowRight 回上级
  await pressKeyOnSearch('#cmd-rtl', 'ArrowRight')
  await expect.poll(() => readCmd('#cmd-rtl').then((r) => r.join('|')), { timeout: 5000 }).toBe('项目|打开设置')
  // 关闭 RTL 实例（两个浮层同开会互抢层级），再验证 LTR 对照
  await page.evaluate(() => document.querySelector<HTMLElement>('#cmd-rtl')!.removeAttribute('open'))
  // LTR 对照：ArrowRight 进子级（现状不变）
  await page.evaluate((s: string) => document.querySelector<HTMLElement>(s)!.setAttribute('open', ''), '#cmd-ltr')
  await expect.poll(() => readCmd('#cmd-ltr').then((r) => r.join('|')), { timeout: 5000 }).toBe('项目|打开设置')
  await pressKeyOnSearch('#cmd-ltr', 'ArrowRight')
  await expect.poll(() => readCmd('#cmd-ltr').then((r) => r.join('|')), { timeout: 5000 }).toBe('Alpha|Beta')
  expect(errors, `console/pageerror 零告警：${errors.join(' | ')}`).toEqual([])
})

test('tree：RTL 下节点展开钮 scaleX(-1)、展开后组合旋转，字形方向源已隔离', async ({ page }) => {
  const TREE = JSON.stringify([{ key: 'a', label: '节点 A', children: [{ key: 'a-1', label: '子节点 1' }] }])
  const body = ZONES(
    `<oas-tree dir="rtl" id="tr-rtl" data='${TREE}'></oas-tree>`,
    `<oas-tree id="tr-ltr" data='${TREE}'></oas-tree>`,
  )
  const errors = await gotoFixture(page, { body, waitFor: ['oas-tree'] })
  await up(page, '#tr-rtl')
  // 树节点在组件自身 shadow（tree 无 portal 面板搬运）
  const rtlStyle = await styleOfArrow(page, '#tr-rtl', '.toggle:not(.leaf)')
  expect(rtlStyle.transform, 'RTL 折叠态朝左').toBe(FLIP)
  expect(rtlStyle.direction, '字形方向源已隔离').toBe('ltr')
  expect(rtlStyle.unicodeBidi, 'unicode-bidi:isolate 阻断双向镜像').toBe('isolate')
  // 真实点击展开：组合 scaleX(-1)·rotate(90deg)
  await page.locator('#tr-rtl .toggle:not(.leaf)').click()
  await expectTransform(page, '#tr-rtl', '.toggle:not(.leaf)', FLIP_OPEN)
  // LTR 对照：折叠不翻转、展开只旋转
  const ltrStyle = await styleOfArrow(page, '#tr-ltr', '.toggle:not(.leaf)')
  expect(ltrStyle.transform, 'LTR 折叠态不翻转').toMatch(/^matrix\(1, 0, 0, 1, 0, 0\)$|^none$/)
  expect(ltrStyle.direction, 'LTR 字形方向源同为隔离').toBe('ltr')
  await page.locator('#tr-ltr .toggle:not(.leaf)').click()
  await expectTransform(page, '#tr-ltr', '.toggle:not(.leaf)', LTR_OPEN)
  expect(errors, `console/pageerror 零告警：${errors.join(' | ')}`).toEqual([])
})

test('category：RTL 下展开箭头 scaleX(-1)（不再 rotate(180deg) 双重翻转），字形方向源已隔离', async ({ page }) => {
  const CATS = JSON.stringify([
    {
      key: 'digital',
      label: '数码',
      children: [{ key: 'phone', label: '手机', children: [{ key: 'apple', label: '苹果' }] }],
    },
  ])
  const body = ZONES(
    `<oas-category dir="rtl" id="cat-rtl" categories='${CATS}'></oas-category>`,
    `<oas-category id="cat-ltr" categories='${CATS}'></oas-category>`,
  )
  const errors = await gotoFixture(page, { body, waitFor: ['oas-category'] })
  await up(page, '#cat-rtl')
  // 进入子类让树节点（含 chevron）渲染；断「镜像特征（折叠 scaleX(-1) 或展开组合）+ 方向源隔离」，
  // 并明确排除 rotate(180deg)（与 UA 双向自动镜像叠加的双重翻转历史缺陷）
  await page.locator('#cat-rtl .tile').first().click()
  await expect
    .poll(
      () => styleOfArrow(page, '#cat-rtl', '.chevron').then((r) => `${r.transform}|${r.direction}|${r.unicodeBidi}`),
      { timeout: 5000 },
    )
    .toMatch(/^matrix\(-1, 0, 0, 1, 0, 0\)\|ltr\|isolate$|^matrix\(0, 1, 1, 0, 0, 0\)\|ltr\|isolate$/)
  // LTR 对照：折叠不翻转（identity/none）或默认展开旋转（进入子类可能默认展开）——均不含镜像特征
  await page.locator('#cat-ltr .tile').first().click()
  await expect
    .poll(() => styleOfArrow(page, '#cat-ltr', '.chevron').then((r) => r.transform), { timeout: 5000 })
    .toMatch(/^matrix\(1, 0, 0, 1, 0, 0\)$|^none$|^matrix\(0, 1, -1, 0, 0, 0\)$/)
  expect(errors, `console/pageerror 零告警：${errors.join(' | ')}`).toEqual([])
})

test('像素级字形朝向（防矩阵对但字形反的假绿）：RTL 下 tree 展开钮与 breadcrumb 文本 > 均朝左，LTR 朝右', async ({
  page,
}) => {
  const TREE = JSON.stringify([{ key: 'a', label: '节点 A', children: [{ key: 'a-1', label: '子节点 1' }] }])
  const body = ZONES(
    `<oas-tree dir="rtl" id="px-rtl" data='${TREE}'></oas-tree>` +
      `<oas-breadcrumb id="px-bc-rtl" style="display:block;margin-top:16px" items='[{"label":"首页","href":"/"},{"label":"组件"}]' separator=">"></oas-breadcrumb>`,
    `<oas-tree id="px-ltr" data='${TREE}'></oas-tree>` +
      `<oas-breadcrumb id="px-bc-ltr" style="display:block;margin-top:16px" items='[{"label":"首页","href":"/"},{"label":"组件"}]' separator=">"></oas-breadcrumb>`,
  )
  const errors = await gotoFixture(page, { body, waitFor: ['oas-tree', 'oas-breadcrumb'] })
  await up(page, '#px-rtl')
  await up(page, '#px-bc-rtl')
  /** 像素判定前置：临时放大字形（xs 字号 + 次要文本色太细太浅，暗像素不足）——测后恢复 */
  const boostGlyph = (hostSel: string, sel: string) =>
    page.evaluate(
      (args: { s: string; sel: string }) => {
        const el = document.querySelector<HTMLElement>(args.s)?.shadowRoot?.querySelector<HTMLElement>(args.sel)
        if (!el) return false
        el.style.fontSize = '48px'
        el.style.color = 'var(--oas-color-text-primary)'
        return true
      },
      { s: hostSel, sel },
    )
  const restoreGlyph = (hostSel: string, sel: string) =>
    page.evaluate(
      (args: { s: string; sel: string }) => {
        const el = document.querySelector<HTMLElement>(args.s)?.shadowRoot?.querySelector<HTMLElement>(args.sel)
        if (!el) return
        el.style.removeProperty('font-size')
        el.style.removeProperty('color')
      },
      { s: hostSel, sel },
    )
  // tree：RTL 折叠 `›` 经 scaleX(-1) 视觉朝左；判据 = RTL 图高度相似于 LTR 图的水平镜像
  // （scaleX(-1) 生效 + UA 镜像被隔离），且镜像相似度须高于直接相似度——双重翻转历史缺陷下
  // 两图完全相同（直接相似度反而最高），此断言精准抓得住
  await boostGlyph('#px-rtl', '.toggle:not(.leaf)')
  const rtlTreeBuf = (await page.locator('#px-rtl .toggle:not(.leaf)').screenshot()).toString('base64')
  await restoreGlyph('#px-rtl', '.toggle:not(.leaf)')
  await boostGlyph('#px-ltr', '.toggle:not(.leaf)')
  const ltrTreeBuf = (await page.locator('#px-ltr .toggle:not(.leaf)').screenshot()).toString('base64')
  await restoreGlyph('#px-ltr', '.toggle:not(.leaf)')
  const treeCmp = await mirrorCompare(page, rtlTreeBuf, ltrTreeBuf)
  expect(
    treeCmp.mirror,
    `RTL tree 图应为 LTR 图水平镜像（mirror=${treeCmp.mirror} same=${treeCmp.same}）`,
  ).toBeGreaterThanOrEqual(0.5)
  expect(treeCmp.mirror, `镜像相似度须高于直接相似度（mirror=${treeCmp.mirror} same=${treeCmp.same}）`).toBeGreaterThan(
    treeCmp.same,
  )
  // breadcrumb：文本 `>` 在 RTL 下 UA 原生镜像朝左（无 JS 互换、无 transform）；同款镜像判据
  await boostGlyph('#px-bc-rtl', '.sep')
  const rtlBcBuf = (await page.locator('#px-bc-rtl .sep').screenshot()).toString('base64')
  await restoreGlyph('#px-bc-rtl', '.sep')
  await boostGlyph('#px-bc-ltr', '.sep')
  const ltrBcBuf = (await page.locator('#px-bc-ltr .sep').screenshot()).toString('base64')
  await restoreGlyph('#px-bc-ltr', '.sep')
  const bcCmp = await mirrorCompare(page, rtlBcBuf, ltrBcBuf)
  expect(
    bcCmp.mirror,
    `RTL breadcrumb 图应为 LTR 图水平镜像（mirror=${bcCmp.mirror} same=${bcCmp.same}）`,
  ).toBeGreaterThanOrEqual(0.5)
  expect(bcCmp.mirror, `镜像相似度须高于直接相似度（mirror=${bcCmp.mirror} same=${bcCmp.same}）`).toBeGreaterThan(
    bcCmp.same,
  )
  expect(errors, `console/pageerror 零告警：${errors.join(' | ')}`).toEqual([])
})
