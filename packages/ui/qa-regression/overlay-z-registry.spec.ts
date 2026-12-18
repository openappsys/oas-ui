// 复核回归：显式浮层层级注册表（shared/overlay-z）+ 自建 append-to 族迁共享 portal 设施。
//
// 固化点（真实 Chromium / Firefox / WebKit）：
// 1. floating-panel（原生 shadow 内 fixed 层，打开/置前时入账层级注册表）内放 oas-select：
//    打开下拉时 portal 层级协调按注册表把下拉宿主抬到面板 frame 之上——下拉可见、
//    elementFromPoint 命中选项、真实点击写回选中值（修复「面板内下拉被面板盖住」）
// 2. transform 捕获祖先内 tooltip / command 的 append-to="body"：共享 portal 会话把宿主局部
//    主题变量与 RTL 继承上下文转发进浮层（浮层内计算值跟随宿主）
// 3. command portal 模式：输入聚焦 + 键盘导航 + Enter 选中写回保持可用
// 4. 全程 console 零告警

import { test, expect } from '@playwright/test'
import { fileURLToPath } from 'node:url'

declare global {
  interface Window {
    __ovlHost: (el: Element | null | undefined) => HTMLElement | null
    __ovlRoot: (el: Element | null | undefined) => ShadowRoot | null
    __ovlLight: (el: Element | null | undefined) => Element | null
    __ovlInner: (scope: string, tag: string) => Element | null
  }
}

/** packages/ui/dist/cdn.js：自包含构建产物，独立 fixture 页可直接加载（不依赖文档站模块图） */
const builtCdn = fileURLToPath(new URL('../dist/cdn.js', import.meta.url))

type ConsolePage = import('@playwright/test').Page & { __oasConsole: string[] }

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
  const p = page as ConsolePage
  p.__oasConsole = []
  page.on('console', (msg) => {
    if (msg.type() !== 'error' && msg.type() !== 'warning') return
    if (/_ga_RXS142HBXF|Google Analytics|gtag/.test(msg.text())) return
    p.__oasConsole.push(`${msg.type()}: ${msg.text()}`)
  })
})

/** 独立真实页面：路由一条空 HTML（全新 document + custom element registry）再加载真实构建产物 */
async function openIsolatedPage(page: import('@playwright/test').Page, body: string): Promise<void> {
  await page.route('**/__qa_overlayz_cdn__/**', (route) =>
    route.fulfill({ path: builtCdn, contentType: 'text/javascript' }),
  )
  await page.route('**/__qa_overlayz_page__', (route) =>
    route.fulfill({
      // 无 charset 的 text/html 会被按 latin1 解码：fixture 里的中文（items label 等）全乱码
      contentType: 'text/html; charset=utf-8',
      body: `<!doctype html><html lang="zh-CN"><body style="margin:0;padding:0">${body}<script type="module">import '/__qa_overlayz_cdn__/cdn.js'</script></body></html>`,
    }),
  )
  await page.goto('/__qa_overlayz_page__')
  await page.waitForFunction(() => customElements.get('oas-floating-panel') != null)
}

/** 真实鼠标点击 shadow 内目标（先读视口坐标再 CDP 派发；不 defocus——浮层链路对 blur 敏感） */
async function clickShadow(page: import('@playwright/test').Page, hostSel: string, innerSel: string): Promise<void> {
  const pt = await page.evaluate(
    ({ h, i }) => {
      const host = document.querySelector(h) as HTMLElement & { shadowRoot: ShadowRoot }
      const el = host.shadowRoot.querySelector(i) as HTMLElement
      el.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior })
      const r = el.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    },
    { h: hostSel, i: innerSel },
  )
  await page.mouse.click(pt.x, pt.y)
}

test('floating-panel 内嵌下拉不再被面板盖住：宿主 z 高于 frame、点选命中、真实点击写回', async ({ page }) => {
  await openIsolatedPage(
    page,
    `<div style="position:relative;min-height:480px">
      <oas-floating-panel id="fp-select" open movable panel-title="内嵌下拉" rect="24,24,420,260">
        <oas-select id="fp-inner-select" placeholder="选择一项"
          options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"},{"label":"橙子","value":"orange"}]'></oas-select>
      </oas-floating-panel>
    </div>`,
  )
  await page.waitForFunction(() => document.getElementById('fp-inner-select')?.shadowRoot != null)
  // 打开下拉（真实点击触发器）
  await clickShadow(page, '#fp-inner-select', '[part="trigger"]')
  await page.waitForSelector('.oas-portal-select')

  // 层级：下拉 portal 宿主计算 z 高于面板 frame（注册表入账 → 层级协调抬升）
  const z = await page.evaluate(() => {
    const frame = document.getElementById('fp-select')!.shadowRoot!.querySelector<HTMLElement>('[part="frame"]')!
    const host = document.querySelector<HTMLElement>('.oas-portal-select')!
    return {
      frameZ: Number.parseFloat(getComputedStyle(frame).zIndex),
      hostZ: Number.parseFloat(getComputedStyle(host).zIndex),
    }
  })
  expect(Number.isFinite(z.frameZ), '面板 frame z 可解析').toBe(true)
  expect(Number.isFinite(z.hostZ), '下拉宿主 z 可解析').toBe(true)
  expect(z.hostZ, `下拉宿主 z（${z.hostZ}）须高于面板 frame z（${z.frameZ}）`).toBeGreaterThan(z.frameZ)

  // 命中：选项中心 elementFromPoint 命中下拉内容（而非被面板 frame 截获）
  const hit = await page.evaluate(() => {
    const host = document.querySelector<HTMLElement>('.oas-portal-select')!
    const opt = host.shadowRoot!.querySelector<HTMLElement>('[part="option"]')!
    const r = opt.getBoundingClientRect()
    const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    const inside = el != null && (host.shadowRoot!.contains(el) || host.contains(el))
    return { inside, text: el?.textContent?.trim() ?? '' }
  })
  expect(hit.inside, `选项中心命中下拉内容（实际命中：${hit.text}）`).toBe(true)

  // 真实点击选项：写回选中值
  await clickShadow(page, '.oas-portal-select', '[part="option"]')
  await expect
    .poll(() => page.evaluate(() => document.getElementById('fp-inner-select')!.getAttribute('value')))
    .toBe('apple')
  expect((page as ConsolePage).__oasConsole, 'console 零告警').toEqual([])
})

test('transform 卡片内 tooltip append-to="body"：宿主局部主题变量与 RTL 在浮层内生效', async ({ page }) => {
  await openIsolatedPage(
    page,
    `<div dir="rtl" style="transform: translateZ(0); --oas-font-size-sm: 19px; padding: 24px; min-height:160px">
      <oas-tooltip id="tip-portal" append-to="body" content="portal 提示" open>
        <button type="button">触发</button>
      </oas-tooltip>
    </div>`,
  )
  await page.waitForFunction(() => document.getElementById('tip-portal')?.shadowRoot != null)
  await page.waitForSelector('.oas-portal-tooltip')
  const state = await page.evaluate(() => {
    const owner = document.getElementById('tip-portal')!
    const host = document.querySelector<HTMLElement>('.oas-portal-tooltip')!
    const tip = host.shadowRoot!.querySelector<HTMLElement>('[part="tip"]')!
    return {
      portaled: !!host.shadowRoot?.contains(tip),
      hostZ: Number.parseFloat(getComputedStyle(host).zIndex),
      ownerVar: getComputedStyle(owner).getPropertyValue('--oas-font-size-sm').trim(),
      forwardedVar: host.style.getPropertyValue('--oas-font-size-sm').trim(),
      tipFont: getComputedStyle(tip).fontSize,
      ownerDirection: getComputedStyle(owner).direction,
      tipDirection: getComputedStyle(tip).direction,
    }
  })
  expect(state.portaled, 'tip 已 portal 到共享宿主').toBe(true)
  expect(state.hostZ, 'tooltip 档位 1080（无更高浮层时不被抬升）').toBe(1080)
  expect(state.ownerVar, '宿主解析局部变量').toBe('19px')
  expect(state.forwardedVar, '变量转发到 portal 宿主 inline').toBe('19px')
  expect(state.tipFont, '浮层内计算字号跟随宿主（19px）').toBe('19px')
  expect(state.ownerDirection, '宿主 RTL').toBe('rtl')
  expect(state.tipDirection, 'RTL 继承上下文在浮层内生效').toBe('rtl')
  // 关闭即拆会话（与 popover/hover-card 一致）：宿主销毁、tip 回组件 shadow 且保持隐藏
  await page.evaluate(() => document.getElementById('tip-portal')!.removeAttribute('open'))
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('.oas-portal-tooltip').length)).toBe(0)
  await expect
    .poll(() =>
      page.evaluate(() => {
        const tip = document.getElementById('tip-portal')!.shadowRoot!.querySelector<HTMLElement>('[part="tip"]')
        return tip?.getAttribute('aria-hidden') ?? 'missing'
      }),
    )
    .toBe('true')
  // 移除 append-to：幂等，无孤儿
  await page.evaluate(() => document.getElementById('tip-portal')!.removeAttribute('append-to'))
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('.oas-portal-tooltip').length)).toBe(0)
  expect((page as ConsolePage).__oasConsole, 'console 零告警').toEqual([])
})

test('transform 卡片内 command append-to="body"：变量/RTL 转发 + 输入聚焦与键盘导航保持', async ({ page }) => {
  await openIsolatedPage(
    page,
    `<div dir="rtl" style="transform: translateZ(0); --oas-radius-lg: 3px; padding: 24px; min-height:160px">
      <oas-command id="cmd-portal" append-to="body" hotkey="false"
        items='[{"label":"新建文件","value":"new-file"},{"label":"保存文件","value":"save"},{"label":"撤销","value":"undo"}]'></oas-command>
    </div>`,
  )
  await page.waitForFunction(() => document.getElementById('cmd-portal')?.shadowRoot != null)
  await page.evaluate(() => document.getElementById('cmd-portal')!.setAttribute('open', ''))
  await page.waitForSelector('.oas-portal-command')
  const state = await page.evaluate(() => {
    const owner = document.getElementById('cmd-portal')!
    const host = document.querySelector<HTMLElement>('.oas-portal-command')!
    const search = host.shadowRoot!.querySelector<HTMLInputElement>('[part="search"]')!
    return {
      portaled: !!host.shadowRoot?.contains(host.shadowRoot!.querySelector('[part="overlay"]')),
      forwardedVar: host.style.getPropertyValue('--oas-radius-lg').trim(),
      searchDirection: getComputedStyle(search).direction,
      searchFocused: host.shadowRoot!.activeElement === search,
    }
  })
  expect(state.portaled, 'overlay 已 portal 到共享宿主').toBe(true)
  expect(state.forwardedVar, '宿主局部变量转发到 portal 宿主').toBe('3px')
  expect(state.searchDirection, 'RTL 继承上下文在浮层输入框生效').toBe('rtl')
  expect(state.searchFocused, '打开即聚焦搜索框（portal 模式保持）').toBe(true)

  // 键盘导航：打开默认高亮第 1 项 → 方向键移动高亮 → Enter 选中写回并关闭（portal 拆除无孤儿）
  const selected: string[] = []
  await page.evaluate(() => {
    document.getElementById('cmd-portal')!.addEventListener('oas-select', (e) => {
      ;(window as unknown as { __cmdPick?: string }).__cmdPick = (e as CustomEvent<{ value: string }>).detail.value
    })
  })
  await page.waitForFunction(
    () => {
      const host = document.querySelector('.oas-portal-command')
      return host?.shadowRoot?.querySelector('[part="option"].active')?.textContent === '新建文件'
    },
    undefined,
    { timeout: 5000 },
  )
  await page.keyboard.press('ArrowDown')
  await page.waitForFunction(
    () => {
      const host = document.querySelector('.oas-portal-command')
      return host?.shadowRoot?.querySelector('[part="option"].active')?.textContent === '保存文件'
    },
    undefined,
    { timeout: 5000 },
  )
  await page.keyboard.press('Enter')
  await expect.poll(() => page.evaluate(() => (window as { __cmdPick?: string }).__cmdPick)).toBe('save')
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('.oas-portal-command').length)).toBe(0)
  expect((page as ConsolePage).__oasConsole, 'console 零告警').toEqual([])
})

test('modal 内 append-to tooltip：另一 modal 开/关触发重算，前者不抬升盖 tooltip、tip 始终可命中', async ({ page }) => {
  // I-1 固化：tooltip 经 append-to 桥接到 body 级宿主后，其账本归属（owner）物理上仍在
  // m1 内——exclude / modal 归属判定走逻辑子树（锚点跳回），m1/m2 的层级重算不得把
  // 「m1 自己内容里打开的 tooltip」当外部高层自抬（遮罩自抬缺陷）
  await openIsolatedPage(
    page,
    `<oas-modal id="m1" visible>
      <div style="padding: 32px">
        <oas-tooltip id="tip-in-modal" append-to="body" interactive content="modal 内提示" open>
          <button type="button">触发</button>
        </oas-tooltip>
      </div>
    </oas-modal>`,
  )
  await page.waitForFunction(() => document.getElementById('tip-in-modal')?.shadowRoot != null)
  await page.waitForSelector('.oas-portal-tooltip')
  const read = () =>
    page.evaluate(() => {
      const m1Mask = window.__ovlRoot(document.getElementById('m1'))!.querySelector<HTMLElement>('[part="mask"]')!
      const host = document.querySelector<HTMLElement>('.oas-portal-tooltip')!
      const tip = host.shadowRoot!.querySelector<HTMLElement>('[part="tip"]')!
      const r = tip.getBoundingClientRect()
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      return {
        m1MaskZ: Number.parseFloat(getComputedStyle(m1Mask).zIndex),
        tipHostZ: Number.parseFloat(getComputedStyle(host).zIndex),
        hitInTip: host.shadowRoot!.contains(hit!) || host.contains(hit!),
      }
    })

  const before = await read()
  expect(before.tipHostZ, 'tooltip 宿主 1080 档').toBe(1080)
  expect(before.hitInTip, 'interactive tooltip 可命中').toBe(true)

  // 开第二个 modal：栈重算 → m2（栈顶）抬到 tooltip 之上（后开 modal 恒盖先开浮层），
  // m1 非栈顶不参与抬升——不得盖住自己内容里的 tooltip
  await page.evaluate(() => {
    const m2 = document.createElement('oas-modal')
    m2.id = 'm2'
    m2.setAttribute('visible', '')
    m2.innerHTML = '<div style="padding: 32px">第二层</div>'
    document.body.appendChild(m2)
  })
  await page.waitForFunction(() => document.getElementById('m2')?.shadowRoot != null)
  // 等 m2 栈顶抬升完成（mask z 数值化）而非固定睡眠
  await page.waitForFunction(
    () => {
      const mask = window.__ovlRoot(document.getElementById('m2'))?.querySelector('[part="mask"]')
      return mask != null && Number.isFinite(Number.parseFloat(getComputedStyle(mask).zIndex))
    },
    undefined,
    { timeout: 5000 },
  )
  const during = await read()
  expect(during.tipHostZ, 'tooltip 档位稳定').toBe(1080)
  expect(
    during.m1MaskZ,
    `m1 不抬升盖 tooltip（m1 mask ${during.m1MaskZ} < tooltip 宿主 ${during.tipHostZ}）`,
  ).toBeLessThan(during.tipHostZ)

  // 关闭第二个 modal：tooltip 恢复为最前，可命中可交互（等命中恢复而非固定睡眠）
  await page.evaluate(() => document.getElementById('m2')!.removeAttribute('visible'))
  await page.waitForFunction(
    () => {
      const host = document.querySelector('.oas-portal-tooltip')
      const tip = host?.shadowRoot?.querySelector('[part="tip"]')
      if (!host || !tip) return false
      const r = tip.getBoundingClientRect()
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      return hit != null && (host.shadowRoot!.contains(hit) || host.contains(hit))
    },
    undefined,
    { timeout: 5000 },
  )
  const after = await read()
  expect(after.tipHostZ).toBe(1080)
  expect(after.hitInTip, 'm2 关闭后 tooltip 仍可命中').toBe(true)
  expect((page as ConsolePage).__oasConsole, 'console 零告警').toEqual([])
})

test('tour 打开态（append-to + slot）直接 remove：滚动锁不复活、无幽灵浮层宿主', async ({ page }) => {
  await openIsolatedPage(
    page,
    `<oas-tour id="tour-x" append-to="body" open lock-scroll steps='[{"title":"t","mode":"dialog"}]'>
      <button slot="actions">操作</button>
    </oas-tour>`,
  )
  await page.waitForFunction(() => document.getElementById('tour-x')?.shadowRoot != null)
  await page.waitForSelector('.oas-portal-tour')
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe('hidden')

  // 打开态直接 remove：destroyPortal 还原插槽 → slotchange → update()（断连态微任务）；
  // 断连态的 update 挂载分支不得复活滚动锁与 portal 宿主
  await page.evaluate(() => document.getElementById('tour-x')!.remove())
  // 等微任务 + 宏任务（真实浏览器 slotchange 为异步派发）
  await page.evaluate(() => new Promise((r) => setTimeout(r, 80)))
  expect(await page.evaluate(() => document.body.style.overflow), '断连后滚动锁不得复活').toBe('')
  expect(await page.evaluate(() => document.querySelectorAll('.oas-portal-tour').length), '无幽灵浮层宿主').toBe(0)
  expect((page as ConsolePage).__oasConsole, 'console 零告警').toEqual([])
})

test('tour remove 后 Esc 交给可见 tooltip：幽灵层不吞键，重连 tour 后 Esc 恢复', async ({ page }) => {
  await openIsolatedPage(
    page,
    `<oas-tooltip id="tip-a" content="可见提示" open>
      <button type="button">触发</button>
    </oas-tooltip>`,
  )
  await page.waitForFunction(() => document.getElementById('tip-a')?.shadowRoot != null)
  // 再开一个带命名插槽的 tour（Esc 层压在 tooltip 之上）。remove 后元素脱离文档树，
  // getElementById 找不到——挂到 window 上持有引用供断连态断言与重连
  await page.evaluate(() => {
    const tour = document.createElement('oas-tour')
    tour.setAttribute('open', '')
    tour.setAttribute('append-to', 'body')
    tour.setAttribute('steps', '[{"title":"t","mode":"dialog"}]')
    tour.innerHTML = '<button slot="actions">操作</button>'
    tour.addEventListener('oas-cancel', () => {
      const w = window as unknown as { __ghostCancels?: number }
      w.__ghostCancels = (w.__ghostCancels ?? 0) + 1
    })
    document.body.appendChild(tour)
    ;(window as unknown as { __tourY?: Element }).__tourY = tour
  })
  await page.waitForFunction(() => {
    const owner = document.getElementById('tip-a')
    const portal = [...document.querySelectorAll<HTMLElement>('.oas-portal-tooltip')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === owner,
    )
    return (portal?.shadowRoot ?? owner?.shadowRoot)?.querySelector('[part="tip"]') != null
  })
  await page.waitForSelector('.oas-portal-tour')

  // 打开态直接 remove：断连微任务不得复活幽灵 Esc 层
  await page.evaluate(() => (window as unknown as { __tourY: Element }).__tourY.remove())
  await page.evaluate(() => new Promise((r) => setTimeout(r, 80)))

  // Esc 应关闭可见 tooltip（幽灵 tour 层不得抢消费）
  await page.keyboard.press('Escape')
  await expect
    .poll(() =>
      page.evaluate(() => {
        const owner = document.getElementById('tip-a')
        const portal = [...document.querySelectorAll<HTMLElement>('.oas-portal-tooltip')].find(
          (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === owner,
        )
        return (portal?.shadowRoot ?? owner?.shadowRoot)
          ?.querySelector<HTMLElement>('[part="tip"]')
          ?.getAttribute('aria-hidden')
      }),
    )
    .toBe('true')
  expect(
    await page.evaluate(() => (window as { __ghostCancels?: number }).__ghostCancels ?? 0),
    '已断连 tour 不得收到 oas-cancel',
  ).toBe(0)
  expect(
    await page.evaluate(() => (window as unknown as { __tourY: Element }).__tourY.hasAttribute('open')),
    '已断连 tour 的 open 不得被幽灵层摘除',
  ).toBe(true)

  // 重连 tour：Esc 层幂等补挂，Esc 恢复关闭 tour 自身
  await page.evaluate(() => document.body.appendChild((window as unknown as { __tourY: Element }).__tourY))
  await page.keyboard.press('Escape')
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __tourY: Element }).__tourY.hasAttribute('open')))
    .toBe(false)
  expect(
    await page.evaluate(() => (window as { __ghostCancels?: number }).__ghostCancels ?? 1),
    '重连后 Esc 恢复关闭 tour',
  ).toBe(1)
  expect((page as ConsolePage).__oasConsole, 'console 零告警').toEqual([])
})
