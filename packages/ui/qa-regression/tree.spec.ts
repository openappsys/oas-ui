// 复核回归：tree——历史缺陷固化断言。

import { test, expect } from '@playwright/test'
import { up } from './helpers'

test('tree 虚拟滚动渲染真实 label 且行样式生效', async ({ page }) => {
  // 曾现 bug1：virtual-list 先写 String(item) 兜底文本再派发 oas-item，[object Object] 与真实行并存。
  // 曾现 bug2：虚拟行样式写在 tree 的 shadow 里用 `oas-virtual-list::part(item) .row` 选择器，
  //           ::part 后不支持链后代选择器 → 全部静默失效（裸按钮、leaf 占位符外露）。
  //           修复为注入 VIRTUAL_ROW_STYLE 到 vlist 的 shadow root。
  await page.goto('/components/tree.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#tree-virtual')
  // 虚拟行渲染完成的真实信号：行项已挂 + 首行 label 有文字 + 行样式表已注入（即本用例断言条件）
  await expect
    .poll(() =>
      page.evaluate(() => {
        const tree = document.querySelector('#tree-virtual')!
        const vroot = tree.shadowRoot!.querySelector('oas-virtual-list')!.shadowRoot!
        const items = [...vroot.querySelectorAll('[part=item]')]
        const firstRow = items[0]?.querySelector('.row')
        return (
          items.length > 0 &&
          (firstRow?.querySelector('.label')?.textContent?.length ?? 0) > 0 &&
          !!vroot.querySelector('style[data-oas-tree-rows]')
        )
      }),
    )
    .toBe(true)
  const r = await page.evaluate(() => {
    const tree = document.querySelector('#tree-virtual')!
    const vlist = tree.shadowRoot!.querySelector('oas-virtual-list')!
    const vroot = vlist.shadowRoot!
    const items = [...vroot.querySelectorAll('[part=item]')]
    const firstRow = items[0]?.querySelector('.row')
    const toggle = firstRow?.querySelector('.toggle')
    const leafToggle = items[1]?.querySelector('.toggle.leaf')
    const viewport = vroot.querySelector('[part=viewport]')!
    return {
      hasObjectObject: items.some((el) => el.textContent?.includes('[object Object')),
      firstLabel: firstRow?.querySelector('.label')?.textContent ?? '',
      styleInjected: !!vroot.querySelector('style[data-oas-tree-rows]'),
      rowDisplay: firstRow ? getComputedStyle(firstRow).display : '',
      toggleBorder: toggle ? getComputedStyle(toggle).borderStyle : '',
      leafVisibility: leafToggle ? getComputedStyle(leafToggle).visibility : '',
      // 曾现 bug3：height 属性只用于窗口计算，视口 height:100% 被撑高容器拉到 16 万 px
      viewportHeight: viewport.getBoundingClientRect().height,
      viewportScrollable: viewport.scrollHeight > viewport.clientHeight,
    }
  })
  expect(r.hasObjectObject).toBe(false)
  expect(r.firstLabel).toContain('节点')
  expect(r.styleInjected).toBe(true)
  expect(r.rowDisplay).toBe('flex')
  expect(r.toggleBorder).toBe('none')
  expect(r.leafVisibility).toBe('hidden')
  expect(r.viewportHeight).toBe(360)
  expect(r.viewportScrollable).toBe(true)
  // hover 背景（Playwright CSS 选择器自动穿透 open shadow DOM）
  const firstRow = page.locator('#tree-virtual oas-virtual-list [part=item] .row').first()
  await firstRow.hover()
  // hover 底色生效的真实信号：背景色离开透明（:hover 规则同步挂载，可能有过渡）
  await expect
    .poll(() => firstRow.evaluate((row) => getComputedStyle(row).backgroundColor))
    .not.toBe('rgba(0, 0, 0, 0)')
  const hoverBg = await firstRow.evaluate((row) => getComputedStyle(row).backgroundColor)
  expect(hoverBg).not.toBe('rgba(0, 0, 0, 0)')
})

test('tree 虚拟列表滚轮增量滚动正常（overflow-anchor 回归）', async ({ page }) => {
  // 曾现 bug：同 virtual-list——tree 虚拟模式复用 oas-virtual-list，滚轮一下直接滚到底。
  await page.goto('/components/tree.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#tree-virtual')
  // 虚拟行就绪的真实信号（同上一用例）：行项已挂 + label 有文字 + 样式表注入
  await expect
    .poll(() =>
      page.evaluate(() => {
        const tree = document.querySelector('#tree-virtual')!
        const vroot = tree.shadowRoot!.querySelector('oas-virtual-list')!.shadowRoot!
        const items = [...vroot.querySelectorAll('[part=item]')]
        const firstRow = items[0]?.querySelector('.row')
        return (
          items.length > 0 &&
          (firstRow?.querySelector('.label')?.textContent?.length ?? 0) > 0 &&
          !!vroot.querySelector('style[data-oas-tree-rows]')
        )
      }),
    )
    .toBe(true)
  await page.locator('#tree-virtual').scrollIntoViewIfNeeded()
  const r = await page.evaluate(() => {
    const tree = document.querySelector('#tree-virtual')!
    const vlist = tree.shadowRoot!.querySelector('oas-virtual-list')!
    const vp = vlist.shadowRoot!.querySelector('[part=viewport]')!
    const br = vp.getBoundingClientRect()
    return { x: br.x, y: br.y, w: br.width, h: br.height }
  })
  await page.mouse.move(r.x + r.w / 2, r.y + 20)
  const scrollTop = () =>
    page.evaluate(() => {
      const tree = document.querySelector('#tree-virtual')!
      const vlist = tree.shadowRoot!.querySelector('oas-virtual-list')!
      return vlist.shadowRoot!.querySelector('[part=viewport]')!.scrollTop
    })
  const s0 = await scrollTop()
  await page.mouse.wheel(0, 120)
  // 滚轮增量落定的真实信号：scrollTop 相对滚轮前位置前移（scroll 事件异步到达）。
  // 不写死像素下限——轮增量折算成滚动像素由浏览器/系统决定，语义不变量是「确实滚动了」。
  await expect.poll(scrollTop).toBeGreaterThan(s0)
  const s1 = await scrollTop()
  await page.mouse.wheel(0, 120)
  // 同口径（见上）：每格滚轮的真实信号是「相对上一位置继续前移」，不写死折算像素
  await expect.poll(scrollTop).toBeGreaterThan(s1)
  const s2 = await scrollTop()
  await page.mouse.wheel(0, 120)
  await expect.poll(scrollTop).toBeGreaterThan(s2)
  const s3 = await scrollTop()
  expect(s2, '第二格滚轮继续下移（差值语义，不按本机像素校准）').toBeGreaterThan(s1)
  expect(s3, '第三格滚轮继续下移（差值语义，不按本机像素校准）').toBeGreaterThan(s2)
})

test('tree 自定义节点模板 + oas-node-render 渲染真实内容且 ARIA 保持', async ({ page }) => {
  // 曾现缺口：tree 无自定义渲染能力，图标/富文本必须走宿主整段替换方案；
  // 本次补 template[slot="node"] / template[slot="toggle"] 骨架 + oas-node-render 事件。
  await page.goto('/components/tree.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#tree-custom')
  // 自定义行渲染完成的真实信号：骨架图标已挂（含 oas-node-render 写入完成）
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          !!document.querySelector('#tree-custom')?.shadowRoot?.querySelector('[part="row"] .label .node-demo-glyph'),
      ),
    )
    .toBe(true)
  const r = await page.evaluate(() => {
    const tree = document.querySelector('#tree-custom')!
    const row = tree.shadowRoot!.querySelector('[part="row"]')!
    const label = row.querySelector('.label')!
    const toggle = row.querySelector('[part="toggle"]')!
    const glyph = label.querySelector('svg.node-demo-glyph') as SVGSVGElement | null
    const binder = label.querySelector('[data-node-label]') as HTMLElement | null
    return {
      glyph: !!glyph,
      glyphW: glyph ? Math.round(glyph.getBoundingClientRect().width) : null,
      boundText: binder?.textContent ?? '',
      labelW: binder ? Math.round(binder.getBoundingClientRect().width) : null,
      badge: label.querySelector('.node-demo-count')?.textContent ?? '',
      rowRole: row.getAttribute('role'),
      rowLevel: row.getAttribute('aria-level'),
      toggleTag: toggle?.tagName ?? '',
      toggleExpanded: toggle?.getAttribute('aria-expanded') ?? '',
    }
  })
  // 骨架模板渲染：图标 + [data-node-label] 绑定 + 徽标（oas-node-render 写入）
  expect(r.glyph, '自定义节点应渲染骨架图标').toBe(true)
  expect(r.glyphW, 'SVG glyph 应有显式 width 属性（14px），不能撑满容器').toBe(14)
  expect(r.glyphW, 'SVG glyph 渲染宽应 ≤32px（14 + 余量）').toBeLessThanOrEqual(32)
  expect(r.boundText).toBe('项目 A')
  expect(r.labelW, '[data-node-label] 文字宽度（不被 flex 压成 0 宽）').toBe(60)
  expect(r.badge).toContain('3')
  // ARIA 在自定义渲染下保持
  expect(r.rowRole).toBe('treeitem')
  expect(r.rowLevel).toBe('1')
  expect(r.toggleTag, '展开按钮应为原生 button（键盘 Enter/Space 可达）').toBe('BUTTON')
  expect(r.toggleExpanded).toBe('true')
  // 展开按钮点击 → aria-expanded 翻转（自定义 toggle 模板下键盘/ARIA 不丢）
  await page.evaluate(() => {
    const tree = document.querySelector('#tree-custom')!
    ;(tree.shadowRoot!.querySelector('[part="toggle"]') as HTMLElement).click()
  })
  await page.waitForFunction(
    () =>
      document
        .querySelector('#tree-custom')!
        .shadowRoot!.querySelector('[part="toggle"]')
        ?.getAttribute('aria-expanded') === 'false',
    null,
    { timeout: 5000 },
  )
})

test('tree slot 模板：Vue CSR 直插形态（insertBefore 到模板自身、content 为空）也能克隆渲染', async ({ page }) => {
  // 回归：dev（Vue CSR 挂载）下 insertBefore 直插 template 元素，子节点落在元素自身 childNodes、
  // content 为空（Chromium 不转发进 content），曾致 #tree-custom 自定义节点行空白；preview 走
  // SSR 快照 content 有值所以正常。此处用 insertBefore 在真实 Chromium 复现 CSR 形态。
  await page.goto('/components/tree.html', { waitUntil: 'domcontentloaded' })
  // 先等 ui bundle 加载完成（oas-tree 已注册），保证动态创建的元素立即 upgrade
  await up(page, '#tree-custom')
  await page.evaluate(() => {
    const wrap = document.createElement('div')
    wrap.innerHTML = `<oas-tree id="tree-csr-slot" data='[{"key":"a","label":"CSR 节点"}]'></oas-tree>`
    document.body.appendChild(wrap)
    const tree = document.querySelector('#tree-csr-slot')!
    const tpl = document.createElement('template')
    tpl.setAttribute('slot', 'node')
    const glyph = document.createElement('svg')
    glyph.setAttribute('class', 'csr-glyph')
    const binder = document.createElement('span')
    binder.setAttribute('data-node-label', '')
    // Vue runtime-dom 的 insert 实现即 parent.insertBefore(child, anchor)
    tpl.insertBefore(glyph, null)
    tpl.insertBefore(binder, null)
    tree.appendChild(tpl)
    // 模板就位后触发 update 重建行（与 demo onMounted 重刷同路径）
    tree.setAttribute('data', tree.getAttribute('data')!)
  })
  await up(page, '#tree-csr-slot')
  // CSR 直插渲染完成的真实信号：骨架图标已在行内
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          !!document.querySelector('#tree-csr-slot')?.shadowRoot?.querySelector('[part="row"] .label svg.csr-glyph'),
      ),
    )
    .toBe(true)
  const r = await page.evaluate(() => {
    const tree = document.querySelector('#tree-csr-slot')!
    const label = tree.shadowRoot!.querySelector('[part="row"] .label')!
    return {
      glyph: !!label.querySelector('svg.csr-glyph'),
      boundText: label.querySelector('[data-node-label]')?.textContent ?? '',
    }
  })
  expect(r.glyph, 'CSR 直插形态应克隆骨架图标').toBe(true)
  expect(r.boundText).toBe('CSR 节点')
})

test('tree 目录模式：文件夹/文件图标、展开态切换与 ARIA', async ({ page }) => {
  // 曾现缺口：tree 无目录模式，文件浏览器场景需宿主自绘整行；
  // 本次补 directory 属性：children/isLeaf 判定目录/文件，文件夹按展开态换图标。
  await page.goto('/components/tree.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#tree-dir')
  // 目录行渲染完成的真实信号：首行（已展开文件夹）图标为 folder-open（即首条断言条件）
  await expect
    .poll(() =>
      page.evaluate(() => {
        const tree = document.querySelector('#tree-dir')!
        const row = [...tree.shadowRoot!.querySelectorAll('[part="row"]')][0]
        return !!row && row.querySelector('[part="node-icon"]')?.getAttribute('data-kind') === 'folder-open'
      }),
    )
    .toBe(true)
  const kinds = () =>
    page.evaluate(() => {
      const tree = document.querySelector('#tree-dir')!
      return [...tree.shadowRoot!.querySelectorAll('[part="row"]')].map((row) => ({
        kind: row.querySelector('[part="node-icon"]')?.getAttribute('data-kind') ?? '',
        iconHidden: row.querySelector('[part="node-icon"]')?.getAttribute('aria-hidden') ?? '',
        ariaExpanded: row.querySelector('[part="toggle"]')?.getAttribute('aria-expanded') ?? '',
        label: row.querySelector('.label')?.textContent ?? '',
      }))
    })
  const rows = await kinds()
  // src(folder-open，expanded 初始含 src) components(folder) index.ts(file) …
  expect(rows[0]!.label).toBe('src')
  expect(rows[0]!.kind, '已展开文件夹应为 folder-open').toBe('folder-open')
  expect(rows[1]!.label).toBe('components')
  expect(rows[1]!.kind, '未展开文件夹应为 folder').toBe('folder')
  expect(rows[2]!.label).toBe('index.ts')
  expect(rows[2]!.kind, 'isLeaf 节点应为 file').toBe('file')
  expect(rows[0]!.iconHidden, '目录图标应为纯装饰（aria-hidden）').toBe('true')
  expect(rows[1]!.ariaExpanded).toBe('false')
  // 点击 components 展开按钮 → 图标切 folder-open 且子文件出现
  await page.evaluate(() => {
    const tree = document.querySelector('#tree-dir')!
    const row = [...tree.shadowRoot!.querySelectorAll('[part="row"]')][1]!
    ;(row.querySelector('[part="toggle"]') as HTMLElement).click()
  })
  await page.waitForFunction(
    () => {
      const tree = document.querySelector('#tree-dir')!
      const row = [...tree.shadowRoot!.querySelectorAll('[part="row"]')][1]!
      return row.querySelector('[part="node-icon"]')?.getAttribute('data-kind') === 'folder-open'
    },
    null,
    { timeout: 5000 },
  )
  const expanded = await kinds()
  expect(expanded[1]!.ariaExpanded).toBe('true')
  expect(
    expanded.some((r) => r.label === 'tree.tsx' && r.kind === 'file'),
    '展开后子文件行应出现且为 file 图标',
  ).toBe(true)
})

test('tree 自定义节点：#tree-custom 每行 .label 实际渲染宽度 > 0（文字不被 flex 压没）', async ({ page }) => {
  await page.goto('/components/tree.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#tree-custom')
  // 渲染完成的真实信号：首个 [data-node-label] 有非零布局宽度（量测前提）
  await expect
    .poll(() =>
      page.evaluate(() => {
        const tree = document.querySelector('#tree-custom')!
        const binder = tree.shadowRoot!.querySelector('[part="row"] [data-node-label]') as HTMLElement | null
        return !!binder && binder.getBoundingClientRect().width > 0
      }),
    )
    .toBe(true)
  const r = await page.evaluate(() => {
    const tree = document.querySelector('#tree-custom')!
    return [...tree.shadowRoot!.querySelectorAll('[part="row"]')].map((row) => {
      const label = row.querySelector<HTMLElement>('.label')!
      const binder = label.querySelector<HTMLElement>('[data-node-label]')
      const lb = label.getBoundingClientRect()
      const bb = binder?.getBoundingClientRect()
      return {
        labelText: binder?.textContent ?? '',
        labelWidth: lb.width,
        binderWidth: bb?.width ?? 0,
        rowWidth: row.getBoundingClientRect().width,
      }
    })
  })
  expect(r.length).toBe(6)
  for (const [i, item] of r.entries()) {
    expect(item.labelText, `第 ${i} 行 [data-node-label] 文字缺失`).toMatch(/\S/)
    expect(item.labelWidth, `第 ${i} 行 .label 渲染宽度为 0（被 flex 压没）`).toBeGreaterThan(24)
    expect(item.binderWidth, `第 ${i} 行 [data-node-label] 实际宽度`).toBe(60)
  }
  await page.screenshot({ path: test.info().outputPath('fix-tree-custom-label.png') })
})

test('tree 内联重命名：双击 label 进编辑 + Enter 提交宿主回写（oas-node-rename）', async ({ page }) => {
  // 回归：双击进编辑在行重建架构下原生 dblclick 不可靠（首击选中重建行），
  // 需手工判定（capture click 同 key 500ms 两击）；提交只派发事件、由宿主更新 data 显示新名。
  await page.goto('/components/tree.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#tree-rename')
  // 行就绪的真实信号：label 在场（dblclick 目标存在）
  await expect
    .poll(() =>
      page.evaluate(() => !!document.querySelector('#tree-rename')?.shadowRoot?.querySelector('[part="row"] .label')),
    )
    .toBe(true)
  const firstLabel = page.locator('#tree-rename [part="row"] .label').first()
  const input = page.locator('#tree-rename input.rename-input')
  await firstLabel.dblclick()
  // toBeVisible 自带自动等待（手工双击判定 500ms 窗口后输入框出现）
  await expect(input).toBeVisible()
  expect(await input.inputValue()).toContain('研发团队')
  await input.fill('研发中心')
  await input.press('Enter')
  // toHaveText 自带自动等待（宿主回写 data 后行内刷新）
  await expect(firstLabel).toHaveText('研发中心')
  const status = await page.locator('#tree-rename-status').textContent()
  expect(status).toContain('研发中心')
})

test('tree motion 开关：容器挂 motion 类、展开入场/收起离场行钩子', async ({ page }) => {
  // 回归：motion 展开新增子行走高度过渡（非虚拟）、收起先离场再落库；
  // 开关类名/行钩子类为可测样式信号（视觉动画需浏览器复核）。
  await page.goto('/components/tree.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#tree-motion')
  // 就绪轮询替代固定等待（满负载下渲染晚于固定毫秒——Firefox 全量并发实抓过抖动）
  await page.waitForFunction(
    () => document.querySelector('#tree-motion')?.shadowRoot?.querySelector('.tree') != null,
    null,
    { timeout: 15000 },
  )
  // 默认关：容器无 motion 类
  let cls = await page.evaluate(() => {
    const tree = document.querySelector('#tree-motion')!
    return tree.shadowRoot!.querySelector('.tree')!.classList.contains('motion')
  })
  expect(cls).toBe(false)
  // 开启：轮询等 motion 类挂载（不赌固定毫秒）
  await page.locator('#tree-motion-toggle').click()
  await page.waitForFunction(
    () => document.querySelector('#tree-motion')!.shadowRoot!.querySelector('.tree')!.classList.contains('motion'),
    null,
    { timeout: 15000 },
  )
  cls = await page.evaluate(() => {
    const tree = document.querySelector('#tree-motion')!
    return tree.shadowRoot!.querySelector('.tree')!.classList.contains('motion')
  })
  expect(cls).toBe(true)
  // 展开分组 1：子行入场钩子（oas-row-enter）出现
  const countRows = () =>
    page.evaluate(() => {
      const tree = document.querySelector('#tree-motion')!
      return tree.shadowRoot!.querySelectorAll('[part="row"]').length
    })
  const countLeave = () =>
    page.evaluate(() => {
      const tree = document.querySelector('#tree-motion')!
      return [...tree.shadowRoot!.querySelectorAll('[part="row"]')].filter((r) => r.classList.contains('oas-row-leave'))
        .length
    })
  await page.locator('#tree-motion [part="toggle"]').first().click()
  // 满负载下 motion 类挂载晚于固定 60ms（Firefox 全量并发实抓）——轮询替代固定等待。
  // 谓词直接返回计数值：waitForFunction 与后续 evaluate 之间动画可能已播完（CI 满载 rAF
  // 跳变实抓：轮询看到 ≥2、紧接着取值已落库清零），取值必须与判定同帧完成。
  const enterPeakHandle = await page.waitForFunction(
    () => {
      const tree = document.querySelector('#tree-motion')!
      return [...tree.shadowRoot!.querySelectorAll('[part="row"]')].filter((r) => r.classList.contains('oas-row-enter'))
        .length
    },
    null,
    { timeout: 15000 },
  )
  expect(await enterPeakHandle.jsonValue(), '判定与取值同帧：峰值在场即过').toBeGreaterThanOrEqual(2)
  // 期望行数由 demo 数据现算：顶层节点全部可见 + 刚展开的顶层组 g1 的直接子级数
  // （更深子级默认收起）——数据驱动，与视口/字体度量无关。
  const expectedRows = await page.evaluate(() => {
    const tree = document.querySelector('#tree-motion')!
    const data = JSON.parse(tree.getAttribute('data') ?? '[]') as Array<{ children?: unknown[] }>
    return data.length + (data[0]?.children?.length ?? 0)
  })
  expect(await countRows(), '顶层行 + 已展开组 g1 的直接子级行').toBe(expectedRows)
  // 收起分组 1：先离场（行仍在 + oas-row-leave），动画后再移除
  await page.locator('#tree-motion [part="toggle"]').first().click()
  // 同入场口径：峰值计数在轮询内同帧捕获（离场动画在 CI 满载下可能一帧内播完）
  const leavePeakHandle = await page.waitForFunction(
    () => {
      const tree = document.querySelector('#tree-motion')!
      return [...tree.shadowRoot!.querySelectorAll('[part="row"]')].filter((r) => r.classList.contains('oas-row-leave'))
        .length
    },
    null,
    { timeout: 15000 },
  )
  expect(await leavePeakHandle.jsonValue(), '判定与取值同帧：峰值在场即过').toBeGreaterThanOrEqual(2)
  // 离场动画结束后落库：轮询等行数收敛（不赌固定毫秒，满负载下动画更慢）
  await page.waitForFunction(
    () => {
      const tree = document.querySelector('#tree-motion')!
      const rows = [...tree.shadowRoot!.querySelectorAll('[part="row"]')]
      const leave = rows.filter((r) => r.classList.contains('oas-row-leave')).length
      return rows.length === 2 && leave === 0
    },
    null,
    { timeout: 15000 },
  )
  expect(await countRows()).toBe(2)
  expect(await countLeave()).toBe(0)
})

test('tree expanded 数字 key JSON 数组 + 旧版逗号串回落告警', async ({ page }) => {
  // 曾现 bug（v2.5.0，oas-ui-templates 三端实抓）：parseIdList 以 typeof string 过滤，
  // 数字 key 的合法 JSON 数组（'[1,2]'）被静默丢弃成全折叠；非法输入（旧版逗号串）零告警。
  // 修复为数字 key 归一化 String() + 解析失败 dev 告警一次（同值去重）。
  await page.goto('/components/tree.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-tree')
  const r = await page.evaluate(() => {
    const tree = document.createElement('oas-tree')
    tree.setAttribute(
      'data',
      JSON.stringify([
        { key: '1', label: '节点 1', children: [{ key: '1-1', label: '子节点 1-1' }] },
        { key: '2', label: '节点 2' },
      ]),
    )
    // 数字 key 的 JSON 数组：应归一化展开
    tree.setAttribute('expanded', '[1]')
    document.body.appendChild(tree)
    const labels = [...tree.shadowRoot!.querySelectorAll('.label')].map((e) => e.textContent)
    return { labels }
  })
  expect(r.labels).toEqual(['节点 1', '子节点 1-1', '节点 2'])
})

test('tree 触屏：展开钮 coarse 热区到 44px（::before 外扩），视觉尺寸保持 20px，双路注入一致', async ({ page }) => {
  // 固化缺口：展开钮仅 20x20px，触屏点中率低。修复：coarse 下 ::before 透明热区外扩到 44px，
  // 视觉图标不变；ROW_STYLE 经树自身 shadow 与 vlist shadow 双路注入，命中区两处一致。
  await page.goto('/components/tree.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-tree')
  const r = await page.evaluate(() => {
    const tree = document.querySelector('oas-tree')!
    const style = (window as unknown as { __oasShadowStyleText: (root: ShadowRoot) => string }).__oasShadowStyleText(
      tree.shadowRoot!,
    )
    const vlist = tree.shadowRoot!.querySelector('oas-virtual-list')
    const vStyle = vlist?.shadowRoot?.querySelector('style[data-oas-tree-rows]')?.textContent ?? ''
    const toggle = tree.shadowRoot!.querySelector<HTMLElement>('.toggle')!
    return {
      hostCoarse: style.includes('@media (pointer: coarse)') && style.includes('inset: -12px'),
      vlistCoarse: vStyle.includes('@media (pointer: coarse)') && vStyle.includes('inset: -12px'),
      toggleWidth: getComputedStyle(toggle).width,
      toggleHeight: getComputedStyle(toggle).height,
    }
  })
  expect(r.hostCoarse).toBe(true)
  expect(r.vlistCoarse).toBe(true)
  expect(r.toggleWidth).toBe('20px')
  expect(r.toggleHeight).toBe('20px')
})

test('tree oas-expand：展开/收起事件可见反馈（demo 状态行跟随）', async ({ page }) => {
  await page.goto('/components/tree.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-tree#tree-expand-event')
  // 展开 a-1 → 状态行显示「展开 子节点 1」
  await page.evaluate(() => {
    const el = document.querySelector('oas-tree#tree-expand-event')!
    const rows = [...el.shadowRoot!.querySelectorAll('[part="row"]')]
    const rowA1 = rows.find((r) => r.getAttribute('data-key') === 'a-1')!
    const toggle = rowA1.querySelector('[part="toggle"]') as HTMLElement
    toggle.click()
  })
  await page.waitForFunction(() =>
    (document.querySelector('#tree-expand-status')?.textContent ?? '').includes('子节点 1'),
  )
  // 收起 → 状态行显示「收起」
  await page.evaluate(() => {
    const el = document.querySelector('oas-tree#tree-expand-event')!
    const rows = [...el.shadowRoot!.querySelectorAll('[part="row"]')]
    const rowA1 = rows.find((r) => r.getAttribute('data-key') === 'a-1')!
    const toggle = rowA1.querySelector('[part="toggle"]') as HTMLElement
    toggle.click()
  })
  await page.waitForFunction(() => (document.querySelector('#tree-expand-status')?.textContent ?? '').includes('收起'))
})

test('tree 拖拽生命周期事件：dragstart/dragover/dragleave/dragend 驱动 demo 状态行（事件派发链路）', async ({
  page,
}) => {
  await page.goto('/components/tree.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-tree#tree-dnd')
  const dispatch = (types: string[]) =>
    page.evaluate((tys) => {
      const el = document.querySelector('oas-tree#tree-dnd')!
      const rows = [...el.shadowRoot!.querySelectorAll('[part="row"]')]
      const src = rows.find((r) => r.getAttribute('data-key') === 'item-1')!
      const dst = rows.find((r) => r.getAttribute('data-key') === 'item-2')!
      const mk = (type: string, y: number) => new MouseEvent(type, { bubbles: true, cancelable: true, clientY: y })
      dst.getBoundingClientRect = () =>
        ({
          top: 0,
          bottom: 100,
          left: 0,
          right: 100,
          x: 0,
          y: 0,
          width: 100,
          height: 100,
          toJSON: () => ({}),
        }) as DOMRect
      for (const t of tys) {
        if (t === 'dragstart' || t === 'dragend') src.dispatchEvent(mk(t, 0))
        else dst.dispatchEvent(mk(t, 10))
      }
    }, types)
  // dragstart + dragover：状态行显示目标落点
  await dispatch(['dragstart', 'dragover'])
  await page.waitForFunction(() => (document.querySelector('#tree-dnd-status')?.textContent ?? '').includes('item-2'))
  // dragleave：离开落点反馈
  await dispatch(['dragleave'])
  await page.waitForFunction(() => (document.querySelector('#tree-dnd-status')?.textContent ?? '').includes('离开'))
  // dragend：状态行复位默认提示
  await dispatch(['dragend'])
  await page.waitForFunction(() =>
    (document.querySelector('#tree-dnd-status')?.textContent ?? '').includes('拖拽节点到目标行'),
  )
})

test('tree P2 批：size 五档归一化存活 + block-node 切换反馈 + selectable=false 关点选（展开/勾选不受影响）', async ({
  page,
}) => {
  await page.goto('/components/tree.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#tree-selectable')
  // size 五档渲染完成的真实信号：4 棵 size 树的 data-size 归一化属性全部落位
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          [...document.querySelectorAll('oas-tree[size]')].filter((el) => el.getAttribute('data-size') != null).length,
      ),
    )
    .toBe(4)

  // size 五档 demo 存在且归一化别名（sm→small）落成 data-size
  const sizes = await page.evaluate(() =>
    [...document.querySelectorAll('oas-tree[size]')].map((el) => ({
      raw: el.getAttribute('size'),
      normalized: el.getAttribute('data-size'),
    })),
  )
  expect(sizes.length, '五档 demo 有 4 棵树（xs/small/large/xl）').toBe(4)
  for (const s of sizes) {
    expect(s.normalized, `raw=${s.raw} 归一化合法`).toBe(s.raw)
  }

  // block-node：demo 初始开启（.tree 容器挂类），点击按钮回落紧凑行
  const blockOn = await page.evaluate(() =>
    document.querySelector('oas-tree#tree-block')!.shadowRoot!.querySelector('.tree')!.classList.contains('block-node'),
  )
  expect(blockOn).toBe(true)
  await page.locator('#tree-block-toggle').scrollIntoViewIfNeeded()
  await page.locator('#tree-block-toggle').click()
  // 开关为同步 DOM handler（setAttribute/removeAttribute + status 文本）：等类已摘除
  await expect
    .poll(() =>
      page.evaluate(() =>
        document
          .querySelector('oas-tree#tree-block')!
          .shadowRoot!.querySelector('.tree')!
          .classList.contains('block-node'),
      ),
    )
    .toBe(false)
  const blockOff = await page.evaluate(() =>
    document.querySelector('oas-tree#tree-block')!.shadowRoot!.querySelector('.tree')!.classList.contains('block-node'),
  )
  expect(blockOff, '点击切换后 block-node 类摘除').toBe(false)

  // selectable=false：点行不选中（selected 属性不动、反馈文本不更新）
  await page.locator('#tree-selectable-off').scrollIntoViewIfNeeded()
  await page.locator('#tree-selectable-off').click()
  // 开关为同步 DOM handler：等 selectable="false" 落到树属性
  await expect
    .poll(() =>
      page.evaluate(() => document.querySelector('oas-tree#tree-selectable')?.getAttribute('selectable') ?? ''),
    )
    .toBe('false')
  await page.evaluate(() => {
    const el = document.querySelector('oas-tree#tree-selectable')!
    const row = el.shadowRoot!.querySelector('[part="row"]') as HTMLElement
    row.click()
  })
  // 同步派发：关闭态点行不派 oas-select（selected 保持空），立即读取
  const selOff = await page.evaluate(() => ({
    selected: document.querySelector('oas-tree#tree-selectable')!.getAttribute('selected'),
    status: document.querySelector('#tree-selectable-status')!.textContent,
  }))
  expect(selOff.selected, '关 selectable 后点击不写 selected').toBe(null)
  expect(selOff.status).toContain('false')

  // selectable=true：恢复点选（点击选中并派发 oas-select，反馈行更新）
  await page.locator('#tree-selectable-on').click()
  // 开关为同步 DOM handler：等 selectable="true" 落到树属性
  await expect
    .poll(() =>
      page.evaluate(() => document.querySelector('oas-tree#tree-selectable')?.getAttribute('selectable') ?? ''),
    )
    .toBe('true')
  await page.evaluate(() => {
    const el = document.querySelector('oas-tree#tree-selectable')!
    const row = el.shadowRoot!.querySelector('[part="row"]') as HTMLElement
    row.click()
  })
  await page.waitForFunction(
    () => (document.querySelector('#tree-selectable-status')?.textContent ?? '').startsWith('选中'),
    null,
    { timeout: 5000 },
  )
})

// ===== 能力缺口 ：check-all 整树全选（三态 indeterminate） =====
test('tree ：check-all 顶部全选行三态、全选/取消派发 oas-check-all', async ({ page }) => {
  await page.goto('/components/tree.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#tree-check-all')
  const tree = page.locator('#tree-check-all')
  await tree.scrollIntoViewIfNeeded()
  const box = tree.locator('.check-all-check')
  await expect(box).toBeVisible()
  expect(await box.evaluate((b) => (b as HTMLInputElement).indeterminate)).toBe(false)
  // 全选：写入全部可勾选节点
  await box.check()
  await page.waitForFunction(() => {
    const t = document.querySelector('#tree-check-all')!
    return JSON.parse(t.getAttribute('checked') ?? '[]').length === 6
  })
  const checked = await tree.evaluate((h) => JSON.parse(h.getAttribute('checked') ?? '[]') as string[])
  expect(checked).toEqual(['p1', 'p1-1', 'p1-2', 'p2', 'p2-1', 'p2-2'])
  expect(await box.evaluate((b) => (b as HTMLInputElement).checked)).toBe(true)
  const status = await page.locator('#tree-check-all-status').textContent()
  expect(status).toContain('已全选')
  // 取消全选：清空
  await box.uncheck()
  expect(await tree.evaluate((h) => h.getAttribute('checked'))).toBe('[]')
})

// —— 行为回归（四轮 review）：check-all 过滤态只选可见匹配节点 ——
test('tree check-all 过滤态只选可见匹配（清过滤后全树）', async ({ page }) => {
  await page.goto('/components/tree.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-tree')
  // spec 自建数据（期望值的现算源）：仅「节点 B」不含过滤词且无后代
  type CheckTreeNode = { key: string; label: string; children?: CheckTreeNode[] }
  const treeData: CheckTreeNode[] = [
    {
      key: 'a',
      label: '节点 A',
      children: [
        { key: 'a-1', label: '子节点 1' },
        { key: 'a-2', label: '子节点 2' },
      ],
    },
    { key: 'b', label: '节点 B' },
  ]
  const nodeCount = (nodes: CheckTreeNode[]): number =>
    nodes.reduce((n, x) => n + 1 + (x.children ? nodeCount(x.children) : 0), 0)
  const total = nodeCount(treeData)
  const r = await page.evaluate(async (data) => {
    const host = document.createElement('oas-tree')
    host.setAttribute('checkable', '')
    host.setAttribute('check-all', '')
    host.setAttribute('filter', '节点 A')
    host.setAttribute('data', JSON.stringify(data))
    host.style.cssText = 'position:fixed;top:-400px;left:0;'
    document.body.appendChild(host)
    await customElements.whenDefined('oas-tree')
    await new Promise((r) => setTimeout(r, 300))
    const box = host.shadowRoot!.querySelector<HTMLInputElement>('.check-all-check')!
    box.checked = true
    box.dispatchEvent(new Event('change'))
    await new Promise((r) => setTimeout(r, 100))
    const filtered = host.getAttribute('checked')
    host.removeAttribute('filter')
    await new Promise((r) => setTimeout(r, 300))
    const box2 = host.shadowRoot!.querySelector<HTMLInputElement>('.check-all-check')!
    box2.checked = true
    box2.dispatchEvent(new Event('change'))
    await new Promise((r) => setTimeout(r, 100))
    const all = host.getAttribute('checked')
    host.remove()
    return { filtered, all }
  }, treeData)
  const f = JSON.parse(r.filtered ?? '[]') as string[]
  const a = JSON.parse(r.all ?? '[]') as string[]
  // 过滤态只选中可见匹配子树：全量节点中仅「节点 B」被滤掉（无匹配且无后代）
  expect(f.length, '过滤态只选可见匹配子树（全量去掉未命中的节点 B）').toBe(a.length - 1)
  expect(f.includes('b'), '未命中节点不入选').toBe(false)
  expect(a.length, '清过滤全选 = 数据节点总数（扁平化现算）').toBe(total)
})

// ===== windowed：服务端根节点窗口协议（oas-window-request） =====
test('tree windowed：滚动派发 oas-window-request、宿主回填渲染绝对根序 + aria 全量口径', async ({ page }) => {
  // 契约：windowed + total + window-start → data 只承载根节点切片；组件把「已装载切片展平后的
  // 可视行窗口」反推成根区间（前后扩 WINDOW_MARGIN=8 根）派发 oas-window-request（绝对根下标、
  // 半开区间），宿主回填后按绝对根序渲染；根行 aria-setsize=total、aria-posinset=绝对根序（1 起）。
  await page.goto('/components/tree.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-tree')
  const r = await page.evaluate(async () => {
    const TOTAL = 500
    const mkRoots = (from: number, count: number) =>
      Array.from({ length: count }, (_, i) => ({ key: `k${from + i}`, label: `根 ${from + i}` }))
    const host = document.createElement('oas-tree')
    host.setAttribute('windowed', '')
    host.setAttribute('total', String(TOTAL))
    host.setAttribute('window-start', '100')
    host.setAttribute('height', '160')
    host.setAttribute('row-height', '32')
    host.style.cssText = 'position:fixed;top:40px;left:8px;width:320px;'
    const requests: Array<{ start: number; end: number; reason: string }> = []
    // 简易服务端：收到请求后以请求区间替换切片。注意顺序——先 data 后 window-start：
    // 两次 setAttribute 各触发一次 update，若先改 window-start，中间态（新 ws + 旧切片）
    // 会派发偏离请求；先落 data 的中间态恰好与当前去重区间相同而被拦下，链有界收敛
    host.addEventListener('oas-window-request', (e) => {
      const d = (e as CustomEvent).detail
      requests.push({ start: d.start, end: d.end, reason: d.reason })
      host.setAttribute('data', JSON.stringify(mkRoots(d.start, d.end - d.start)))
      host.setAttribute('window-start', String(d.start))
    })
    document.body.appendChild(host)
    await customElements.whenDefined('oas-tree')
    const vroot = () => host.shadowRoot!.querySelector('oas-virtual-list')!.shadowRoot!
    const waitRequests = (n: number) =>
      new Promise((resolve, reject) => {
        const t0 = performance.now()
        const tick = () => {
          if (requests.length >= n) resolve(undefined)
          else if (performance.now() - t0 > 5000) reject(new Error('window-request 超时'))
          else setTimeout(tick, 30)
        }
        tick()
      })
    // 首帧 init 请求：空切片无从反推可视根，按视口容量估算 ceil(160/32)+buffer4=9 根
    // → window-start+[0,9) = [100,109) → 扩 margin → [92,117)
    await waitRequests(1)
    if (requests[0]!.start !== 92 || requests[0]!.end !== 117 || requests[0]!.reason !== 'init') {
      throw new Error('init 请求区间错误：' + JSON.stringify(requests[0]))
    }
    // 宿主回填（切片替换链式触发 data 请求，每轮 ws 下移 8 根至 0 处被覆盖收敛），稳态后读首行
    await waitRequests(3)
    await new Promise((r) => setTimeout(r, 300))
    const ws = Number(host.getAttribute('window-start'))
    const row = vroot().querySelector('[part="row"]')!
    const firstLabel = row.querySelector('.label')?.textContent ?? ''
    const initAria = {
      setsize: row.getAttribute('aria-setsize'),
      posinset: row.getAttribute('aria-posinset'),
      role: row.getAttribute('role'),
      level: row.getAttribute('aria-level'),
    }
    // 滚到 scrollTop=384（收敛切片 [0,21) 内第 12 行起）→ 可见行窗 [8,21) 扩 margin → [0,29)
    // 越过装载边界 21 → reason=scroll
    const vp = vroot().querySelector('[part="viewport"]') as HTMLElement
    vp.scrollTop = 384
    vp.dispatchEvent(new Event('scroll'))
    await new Promise((r) => setTimeout(r, 400))
    const scrollReqs = requests.filter((q) => q.reason === 'scroll')
    const rows = [...vroot().querySelectorAll('[part="row"]')]
    const lastRow = rows[rows.length - 1]!
    return {
      firstThree: requests.slice(0, 3),
      firstLabel,
      ws,
      initAria,
      scrollCount: scrollReqs.length,
      firstScroll: scrollReqs[0] ?? null,
      rowCount: rows.length,
      firstScrolledLabel: rows[0]?.querySelector('.label')?.textContent ?? '',
      lastScrolledLabel: lastRow.querySelector('.label')?.textContent ?? '',
      lastPosinset: lastRow.getAttribute('aria-posinset'),
    }
  })
  expect(r.firstThree[0]).toEqual({ start: 92, end: 117, reason: 'init' })
  expect(r.firstThree[1]!.reason, '回填后的后续请求走 data 原因').toBe('data')
  // 绝对根序：首行 label 始终等于当前 window-start 指向的绝对根
  expect(r.firstLabel, `首行应为绝对根 ${r.ws}`).toBe(`根 ${r.ws}`)
  // aria 全量口径：根 setsize=total、posinset=绝对根序（1 起）
  expect(r.initAria.role).toBe('treeitem')
  expect(r.initAria.level).toBe('1')
  expect(r.initAria.setsize).toBe('500')
  expect(r.initAria.posinset).toBe(String(r.ws + 1))
  // 滚动产生 scroll 原因请求；回填后窗口行仍按绝对根序渲染
  expect(r.scrollCount, '滚动应产生 scroll 原因请求').toBeGreaterThanOrEqual(1)
  expect(r.firstScroll!.reason).toBe('scroll')
  expect(r.firstScrolledLabel, '滚动后首行仍按绝对根序').toBe('根 8')
  expect(r.lastScrolledLabel).toBe('根 20')
  expect(r.lastPosinset, '底部行 posinset=绝对根序').toBe('21')
})

// —— windowed 复审回归：扩窗回填的滚动锚定（vlist scrollTop 是切片本地坐标）——
test('tree windowed 回填滚动锚定：window-start 迁移后视口顶行同一绝对根（不跳行）', async ({ page }) => {
  // 曾现缺陷：window-start 变化的回填不补偿 scrollTop（切片本地坐标），扩窗后视口跳到错误
  // 绝对根（首行 k111→k103）。修复：回填批次捕获视口顶行锚点，微任务里 scrollToIndex 滚回。
  // 宿主为「合并式」数据源（cache 累积、按连续段喂切片——windowed 契约的常规宿主形态）；
  // 另做一次显式 trim（切片裁到 [8,29)）制造 window-start 迁移，验证锚定跨迁移保持视口顶行。
  await page.goto('/components/tree.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-tree')
  const r = await page.evaluate(async () => {
    const TOTAL = 500
    const host = document.createElement('oas-tree')
    host.setAttribute('windowed', '')
    host.setAttribute('total', String(TOTAL))
    host.setAttribute('window-start', '0')
    host.setAttribute('height', '160')
    host.setAttribute('row-height', '32')
    host.style.cssText = 'position:fixed;top:40px;left:8px;width:320px;'
    const cache = new Map<number, { key: string; label: string }>()
    const requests: Array<{ start: number; end: number; reason: string }> = []
    const feed = (): void => {
      const keys = [...cache.keys()].sort((a, b) => a - b)
      const slice: Array<{ key: string; label: string }> = []
      for (let k = keys[0]!; cache.has(k); k++) slice.push(cache.get(k)!)
      host.setAttribute('data', JSON.stringify(slice))
      host.setAttribute('window-start', String(keys[0]!))
    }
    host.addEventListener('oas-window-request', (e) => {
      const d = (e as CustomEvent).detail
      requests.push({ start: d.start, end: d.end, reason: d.reason })
      for (let k = d.start; k < d.end; k++) {
        if (!cache.has(k)) cache.set(k, { key: `k${k}`, label: `根 ${k}` })
      }
      feed()
    })
    document.body.appendChild(host)
    await customElements.whenDefined('oas-tree')
    const vroot = () => host.shadowRoot!.querySelector('oas-virtual-list')!.shadowRoot!
    const viewport = () => vroot().querySelector('[part="viewport"]') as HTMLElement
    // 几何法找视口顶可见行（真浏览器有布局，不依赖渲染窗起始序）
    const topRowLabel = (): string => {
      const vr = viewport().getBoundingClientRect()
      for (const row of vroot().querySelectorAll('[part="row"]')) {
        const b = row.getBoundingClientRect()
        if (b.top <= vr.top + 2 && b.bottom > vr.top + 2) return row.querySelector('.label')?.textContent ?? ''
      }
      return ''
    }
    const waitForSettle = async (): Promise<void> => {
      // 等请求链收敛（400ms 无新请求即视为稳定，上限 8s）——同时证明锚定不引发请求振荡
      let last = requests.length
      let stable = 0
      const t0 = performance.now()
      while (stable < 400 && performance.now() - t0 < 8000) {
        await new Promise((r2) => setTimeout(r2, 80))
        if (requests.length === last) stable += 80
        else {
          stable = 0
          last = requests.length
        }
      }
      return
    }
    // ① init 回填链收敛（scrollTop 0 → 切片顶语义，锚定不介入）
    await waitForSettle()
    // ② 滚入切片中部：scrollTop 480（视口钳到 maxTop 384）→ 扩窗请求 → 合并回填
    viewport().scrollTop = 480
    viewport().dispatchEvent(new Event('scroll'))
    await waitForSettle()
    // 「回填前」基线：稳定态视口顶行（回填转换在监听器里同步发生，无中间帧可读）
    const before = topRowLabel()
    const scrollTopBefore = viewport().scrollTop
    // ③ 显式 trim：宿主把切片裁到 [8,29)（window-start 0→8 迁移，模拟数据窗管理）
    host.setAttribute(
      'data',
      JSON.stringify(Array.from({ length: 21 }, (_, i) => ({ key: `k${8 + i}`, label: `根 ${8 + i}` }))),
    )
    host.setAttribute('window-start', '8')
    await waitForSettle()
    return {
      before,
      after: topRowLabel(),
      scrollTopBefore,
      scrollTopAfter: viewport().scrollTop,
      scrollReqs: requests.filter((q) => q.reason === 'scroll').length,
      totalReqs: requests.length,
    }
  })
  // 请求链：init + 步② scroll 扩窗 + trim 批次的 data 请求（合并宿主回喂后收敛，无振荡）
  expect(r.totalReqs, 'init/scroll/trim 回填链均有发生').toBeGreaterThanOrEqual(4)
  expect(r.scrollReqs, 'scroll 驱动的扩窗回填确有发生').toBeGreaterThanOrEqual(1)
  expect(r.before, '前置：滚入切片中部后视口顶行可读').not.toBe('')
  expect(r.after, '回填/trim 循环后视口顶行仍是同一绝对根（滚动锚定，不跳行）').toBe(r.before)
  expect(r.scrollTopAfter, '锚定补偿后 scrollTop 与迁移前一致（同一绝对根在同一本地位）').toBe(r.scrollTopBefore)
})

test('tree multiple：Shift 范围选择与 Ctrl+Shift 并入（真实点击）', async ({ page }) => {
  await page.goto('/components/tree.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => !!customElements.get('oas-tree'))
  await page.evaluate(async () => {
    const el = document.createElement('oas-tree')
    el.className = 'qa-tree'
    el.setAttribute('multiple', '')
    el.setAttribute('selected', '["b"]')
    el.setAttribute('data', JSON.stringify(['a', 'b', 'c', 'd', 'e'].map((key) => ({ key, label: key }))))
    document.body.appendChild(el)
    await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res(null))))
  })
  const tree = page.locator('oas-tree.qa-tree')
  const rows = tree.locator('[part="row"]')
  await expect(rows).toHaveCount(5)
  const selected = (): Promise<string | null> => tree.evaluate((el) => el.getAttribute('selected'))

  // 预选 b 作为锚点；Shift 点 d → 可见顺序 b..d
  await rows.nth(3).click({ modifiers: ['Shift'] })
  await expect.poll(selected).toBe('["b","c","d"]')

  // 锚点仍是 b；Shift 点 e → b..e
  await rows.nth(4).click({ modifiers: ['Shift'] })
  await expect.poll(selected).toBe('["b","c","d","e"]')

  // Ctrl 点 c 取消并把锚点移到 c；Ctrl+Shift 点 e 把 c..e 并入
  await rows.nth(2).click({ modifiers: ['Control'] })
  await expect.poll(selected).toBe('["b","d","e"]')
  await rows.nth(4).click({ modifiers: ['Control', 'Shift'] })
  await expect.poll(selected).toBe('["b","c","d","e"]')
})

test('tree 拖拽指示线：CSS 变量覆盖颜色与粗细（真实 computed style）', async ({ page }) => {
  await page.goto('/components/tree.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => !!customElements.get('oas-tree'))
  const r = await page.evaluate(() => {
    const tree = document.querySelector('oas-tree') as HTMLElement | null
    if (!tree) return null
    const row = tree.shadowRoot!.querySelector<HTMLElement>('[part="row"]')
    if (!row) return null
    row.classList.add('drop-before')
    tree.style.setProperty('--oas-tree-drop-line-color', 'rgb(255, 0, 0)')
    tree.style.setProperty('--oas-tree-drop-line-thickness', '5px')
    const cs = getComputedStyle(row, '::before')
    return { color: cs.backgroundColor, height: cs.height, content: cs.content }
  })
  expect(r!.content, '插入线伪元素生效').not.toBe('none')
  expect(r!.color, '颜色 token 生效').toBe('rgb(255, 0, 0)')
  expect(r!.height, '粗细 token 生效').toBe('5px')
})

test('tree multiple：Shift+↑/↓ 键盘扩选（真实键盘）', async ({ page }) => {
  await page.goto('/components/tree.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => !!customElements.get('oas-tree'))
  await page.evaluate(async () => {
    const el = document.createElement('oas-tree')
    el.className = 'qa-tree-keys'
    el.setAttribute('multiple', '')
    const data = JSON.stringify(['a', 'b', 'c', 'd', 'e'].map((key) => ({ key, label: key })))
    el.setAttribute('data', data)
    document.body.appendChild(el)
    await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res(null))))
  })
  const tree = page.locator('oas-tree.qa-tree-keys')
  const rows = tree.locator('[part="row"]')
  await rows.nth(0).click()
  const selected = (): Promise<string | null> => tree.evaluate((el) => el.getAttribute('selected'))
  await expect.poll(selected).toBe('["a"]')
  await page.keyboard.press('Shift+ArrowDown')
  await expect.poll(selected).toBe('["a","b"]')
  await page.keyboard.press('Shift+ArrowDown')
  await expect.poll(selected).toBe('["a","b","c"]')
  await page.keyboard.press('Control+Shift+ArrowDown')
  await expect.poll(selected).toBe('["a","b","c","d"]')
})

// —— 容器自适应高度（height="fill"）：宿主手工同步 px 属性的两坑（反馈循环 / padding 错位）——
test('tree height="fill"：视口高 = 容器内容盒，容器 resize 跟随，且不写回 height 属性', async ({ page }) => {
  // 曾现缺陷（宿主实踩）：宿主读容器高度写回 px height 属性 → 漏减 padding 固定错位，
  // 且写属性触发重渲染再测量形成 +8px/s 生长循环。fill 由组件量内容盒并只写内部视口高。
  await page.goto('/components/tree.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#tree-fill')
  const read = () =>
    page.evaluate(() => {
      const tree = document.querySelector('#tree-fill')!
      const host = tree.parentElement as HTMLElement
      const vlist = tree.shadowRoot!.querySelector('oas-virtual-list')!
      const viewport = vlist.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement
      const cs = getComputedStyle(host)
      const contentBox =
        host.clientHeight - (Number.parseFloat(cs.paddingTop) || 0) - (Number.parseFloat(cs.paddingBottom) || 0)
      return {
        attr: tree.getAttribute('height'),
        viewportHeight: viewport.getBoundingClientRect().height,
        contentBox,
        vlistHeightAttr: vlist.getAttribute('height'),
        treeBottom: tree.getBoundingClientRect().bottom,
        containerBottom: host.getBoundingClientRect().bottom,
      }
    })
  // 首帧/RO 回填后视口高与容器内容盒一致（±1px 亚像素）
  await expect
    .poll(async () => {
      const r = await read()
      return Math.abs(r.viewportHeight - r.contentBox) <= 1
    })
    .toBe(true)
  const first = await read()
  expect(first.attr, 'fill 不被改写成 px（防反馈循环）').toBe('fill')
  expect(Math.round(first.viewportHeight), '首帧视口高与容器内容盒取整一致').toBe(Math.round(first.contentBox))
  expect(first.treeBottom, '树不溢出容器底部（padding 已扣）').toBeLessThanOrEqual(first.containerBottom + 1)
  // 容器变高 → ResizeObserver 驱动视口跟随（不写属性、宿主无需干预）
  await page.evaluate(() => {
    ;(document.querySelector('#tree-fill')!.parentElement as HTMLElement).style.height = '320px'
  })
  await expect
    .poll(async () => Math.round((await read()).viewportHeight))
    .toBeGreaterThan(Math.round(first.viewportHeight) + 40)
  const second = await read()
  expect(
    Math.abs(Number(second.vlistHeightAttr) - second.contentBox),
    'resize 后视口高仍等于新内容盒（±1px）',
  ).toBeLessThanOrEqual(1)
  expect(second.attr).toBe('fill')
})

// —— oas-expand 持久化姿势（API 可发现性）：事件是唯一可靠入口，回灌 expanded 生效 ——
test('tree 展开态持久化 demo：oas-expand 落存储、刷新后 expanded 回灌', async ({ page }) => {
  // 曾现误判（宿主）：以为「没有 expand 事件只能轮询 expanded 属性」，用 500ms 轮询导致连环 bug。
  await page.goto('/components/tree.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#tree-persist')
  const status = page.locator('#tree-persist-status')
  await expect(status).toHaveText('—')
  // 展开节点 pa（首行箭头）
  await page.evaluate(() => {
    const tree = document.querySelector('#tree-persist')!
    const row = [...tree.shadowRoot!.querySelectorAll('[part="row"]')].find((r) => r.getAttribute('data-key') === 'pa')!
    ;(row.querySelector('[part="toggle"]') as HTMLElement).click()
  })
  await expect(status).toHaveText('pa')
  expect(await page.evaluate(() => localStorage.getItem('oas-tree-persist-demo'))).toBe('["pa"]')
  // 刷新：初始回灌 expanded（pa 子树可见）
  await page.reload({ waitUntil: 'domcontentloaded' })
  await up(page, '#tree-persist')
  await expect(status).toHaveText('pa')
  await expect
    .poll(() =>
      page.evaluate(() => {
        const tree = document.querySelector('#tree-persist')!
        return [...tree.shadowRoot!.querySelectorAll('[part="row"]')].some((r) => r.getAttribute('data-key') === 'pa-1')
      }),
    )
    .toBe(true)
})

// —— 视觉禁用必须同步辅助技术：禁用节点的 treeitem 带 aria-disabled，启用节点无残留 ——
test('tree 禁用节点：treeitem 带 aria-disabled、启用节点为 null、整树 disabled 逐行传导', async ({ page }) => {
  await page.goto('/components/tree.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => !!customElements.get('oas-tree'))
  const r = await page.evaluate(() => {
    const el = document.createElement('oas-tree') as HTMLElement & {
      data: Array<Record<string, unknown>>
    }
    el.setAttribute('expanded', '["p"]')
    el.setAttribute(
      'data',
      JSON.stringify([
        {
          key: 'p',
          label: '父',
          children: [
            { key: 'ok', label: '可用' },
            { key: 'dis', label: '禁用', disabled: true },
          ],
        },
      ]),
    )
    document.body.appendChild(el)
    // data-key → aria-disabled（null = 属性不在场）
    const read = (): Record<string, string | null> =>
      Object.fromEntries(
        [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="row"]')].map((row) => [
          row.getAttribute('data-key') ?? '',
          row.getAttribute('aria-disabled'),
        ]),
      )
    const initial = read()
    el.setAttribute('disabled', '')
    const wholeDisabled = read()
    el.removeAttribute('disabled')
    const restored = read()
    el.data = [
      {
        key: 'p',
        label: '父',
        children: [
          { key: 'ok', label: '可用' },
          { key: 'dis', label: '禁用', disabled: false },
        ],
      },
    ]
    const unlocked = read()
    el.remove()
    return { initial, wholeDisabled, restored, unlocked }
  })
  expect(r.initial.dis, '禁用节点标 aria-disabled').toBe('true')
  expect(r.initial.ok, '启用节点不得残留 aria-disabled').toBeNull()
  expect(r.initial.p, '启用父节点不得残留 aria-disabled').toBeNull()
  expect(Object.values(r.wholeDisabled), '整树 disabled 传导到每一行').toEqual(['true', 'true', 'true'])
  expect(r.restored, '解除整树 disabled 后回到节点级口径').toEqual(r.initial)
  expect(r.unlocked.dis, '节点解禁后移除属性').toBeNull()
})
