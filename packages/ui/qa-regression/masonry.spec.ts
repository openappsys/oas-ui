// 复核回归：masonry——列数契约（含断点简写）、两值 gap 分离、items 数据通道与 column 指定列固化断言。
// 布局测量：先 scrollIntoViewIfNeeded，再等 DOM 静止后读几何；列数断言用几何/计算值，不依赖像素绝对值。

import { test, expect, type Page } from '@playwright/test'
import { up } from './helpers'

/** DOM 静止等待：body 序列化长度连续 150ms 无变化（稳定等待，断言本身仍轮询/计算值） */
async function settleDom(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
    let last = document.body.innerHTML.length
    for (let i = 0; i < 20; i++) {
      await wait(150)
      const now = document.body.innerHTML.length
      if (now === last) return
      last = now
    }
  })
}

test('masonry 列数契约：columns=3 生效且子项分布 ≤3 列、断点简写命中 lg 4 列、两值 gap 行/列距分离', async ({
  page,
}) => {
  await page.goto('/components/masonry.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-masonry')
  await page.locator('oas-masonry[columns="3"]').first().scrollIntoViewIfNeeded()
  await settleDom(page)
  const r = await page.evaluate(() => {
    const rootOf = (el: Element) => el.shadowRoot!.querySelector<HTMLElement>('.masonry')!
    const three = document.querySelector('oas-masonry[columns="3"]')!
    const lefts = new Set(
      [...three.querySelectorAll('oas-card')].map((c) => Math.round(c.getBoundingClientRect().left)),
    )
    const bp = document.querySelector('oas-masonry[columns="2 md:3 lg:4"]')!
    const two = document.querySelector('oas-masonry[gap="12 24"]')!
    return {
      col3: getComputedStyle(rootOf(three)).columnCount,
      gap16: getComputedStyle(rootOf(three)).columnGap,
      leftGroups: lefts.size,
      bpCol: getComputedStyle(rootOf(bp)).columnCount,
      bpWidth: bp.getBoundingClientRect().width,
      rowGapVar: rootOf(two).style.getPropertyValue('--oas-masonry-item-gap'),
      colGap24: getComputedStyle(rootOf(two)).columnGap,
    }
  })
  expect(r.col3, 'columns=3 → column-count 3').toBe('3')
  expect(r.gap16, 'gap=16 → 列距 16px（纯数字补 px）').toBe('16px')
  expect(r.leftGroups, '子项分布不超过 3 列（列 x 坐标分组）').toBeLessThanOrEqual(3)
  // 容器口径：列数断点按组件自身宽度判定（不再按视口）——期望值由实测宽度现算，
  // 文档正文列宽（约 570px）命中基础值 2，不是窗口 1280 的 lg=4。
  const expectedBpCol = r.bpWidth >= 1024 ? '4' : r.bpWidth >= 768 ? '3' : '2'
  expect(r.bpCol, `断点简写按宿主宽度 ${Math.round(r.bpWidth)}px 命中 → ${expectedBpCol} 列`).toBe(expectedBpCol)
  expect(r.rowGapVar, '两值 gap「行 列」：行距 12px 写入子项 margin 变量').toBe('12px')
  expect(r.colGap24, '两值 gap：列距 24px').toBe('24px')
})

test('masonry items 数据通道：shadow 渲染、slot 隐藏、property 赋值热更新；column 指定列 DOM 重排', async ({
  page,
}) => {
  await page.goto('/components/masonry.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-masonry[items]')
  await page.locator('oas-masonry[items]').first().scrollIntoViewIfNeeded()
  // 期望值现算自组件 items 数据通道（渲染项数 = 数据条数），不锚常数
  const dataLen = await page.evaluate(
    () => (document.querySelector('oas-masonry[items]')! as HTMLElement & { items: unknown[] }).items.length,
  )
  await expect
    .poll(() =>
      page.evaluate(
        () => document.querySelector('oas-masonry[items]')!.shadowRoot!.querySelectorAll('.masonry-item').length,
      ),
    )
    .toBe(dataLen)
  const slotHidden = await page.evaluate(
    () => document.querySelector('oas-masonry[items]')!.shadowRoot!.querySelector<HTMLElement>('slot')!.hidden,
  )
  expect(slotHidden, 'items 显式非空时 slot 子元素通道隐藏').toBe(true)

  // property 通道热更新：赋数组 → 渲染项重建为最新数据（setter 反射 attribute 统一解析链路）
  const hotItems = [{ text: '热更新 A' }, { text: '热更新 B' }, { text: '热更新 C' }]
  await page.evaluate((items) => {
    const el = document.querySelector('oas-masonry[items]')! as HTMLElement & { items: unknown }
    el.items = items
  }, hotItems)
  await expect
    .poll(() =>
      page.evaluate(
        () => document.querySelector('oas-masonry[items]')!.shadowRoot!.querySelectorAll('.masonry-item').length,
      ),
    )
    .toBe(hotItems.length)
  const after = await page.evaluate(() => {
    const el = document.querySelector('oas-masonry[items]')!
    return {
      firstText: el.shadowRoot!.querySelector('.masonry-item')!.textContent,
      attrReflected: (el.getAttribute('items') ?? '').includes('热更新 A'),
    }
  })
  expect(after.firstText, 'property 赋值渲染最新数据').toBe('热更新 A')
  expect(after.attrReflected, 'items setter 反射到 attribute（统一解析链路）').toBe(true)
  // 回归：曾现缺陷——syncItems 解析结果未回写内部状态，property getter 恒返回空数组
  const back = await page.evaluate(() => {
    const el = document.querySelector('oas-masonry[items]')! as HTMLElement & { items: Array<{ text: string }> }
    return { len: el.items.length, first: el.items[0]?.text ?? '' }
  })
  expect(back.len, 'items getter 应回读解析结果（不再恒为空数组）').toBe(3)
  expect(back.first).toBe('热更新 A')

  // column 指定列：7 项 4 列 → 每列 2 槽；column=2 → 槽位 2、column=4 → 槽位 6（重排幂等稳定）
  // 容器口径下列数按宿主宽度判定：在 body 下新建 1100px 定宽宿主（lg → 4 列）复现同一份 items，
  // 才能稳定断言 4 列槽位（文档正文列宽只命中 md=2 列；demo 块正文是 flex 容器，宽盒会被 max-width 夹住）。
  await page.evaluate(() => {
    const src = [...document.querySelectorAll('oas-masonry[items]')][1]!
    const box = document.createElement('div')
    box.id = 'masonry-pin-box'
    box.style.cssText = 'width: 1100px;'
    const el = document.createElement('oas-masonry')
    el.id = 'cq-masonry-pin'
    el.setAttribute('columns', '1 md:2 lg:4')
    el.setAttribute('items', src.getAttribute('items')!)
    box.appendChild(el)
    document.body.appendChild(box)
  })
  await up(page, '#cq-masonry-pin')
  await expect
    .poll(() =>
      page.evaluate(() =>
        [...document.getElementById('cq-masonry-pin')!.shadowRoot!.querySelectorAll('.masonry-item')].map((i) =>
          i.getAttribute('column'),
        ),
      ),
    )
    .toEqual([null, null, '2', null, null, null, '4'])
})

// —— 公开覆盖通道：宿主覆盖 --oas-masonry-columns 时 JS 列数须跟随实际渲染列数（否则钉列 / 顺序重排错列） ——
test('masonry 覆盖通道：宿主覆盖 --oas-masonry-columns 后顺序重排按渲染列数（不是断点计算列数）', async ({ page }) => {
  await page.goto('/components/masonry.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-masonry[sequential]')
  await page.evaluate(() => {
    const box = document.createElement('div')
    box.id = 'masonry-override-box'
    box.style.cssText = 'width: 1100px;' // lg 命中 → 断点计算 4 列
    const el = document.createElement('oas-masonry')
    el.id = 'cq-masonry-override'
    el.setAttribute('columns', '1 md:2 lg:4')
    el.setAttribute('sequential', '')
    el.style.setProperty('--oas-masonry-columns', '3') // 覆盖通道 → CSS 恒定 3 列
    el.innerHTML = [1, 2, 3, 4, 5, 6].map((n) => `<div class="ov-${n}">${n}</div>`).join('')
    box.appendChild(el)
    document.body.appendChild(box)
  })
  await up(page, '#cq-masonry-override')
  const r = await page.evaluate(() => {
    const el = document.getElementById('cq-masonry-override')!
    const root = el.shadowRoot!.querySelector<HTMLElement>('.masonry')!
    return {
      columnCount: getComputedStyle(root).columnCount,
      order: [...el.children].map((c) => c.className),
    }
  })
  expect(r.columnCount, 'CSS 端被公开覆盖通道钉成 3 列').toBe('3')
  // 3 列轮转 → 列1: 1,4 / 列2: 2,5 / 列3: 3,6；4 列会得到 1,5,2,6,3,4
  expect(r.order, 'JS 顺序重排跟随渲染列数 3（不是断点计算的 4 列）').toEqual([
    'ov-1',
    'ov-4',
    'ov-2',
    'ov-5',
    'ov-3',
    'ov-6',
  ])
})

// —— PRD ：sequential 顺序瀑布流（按原始顺序逐列轮转，物理重排 DOM） ——
test('masonry sequential：按原始顺序逐列轮转重排（DOM 序 1,4,2,5,3,6）（PRD）', async ({ page }) => {
  await page.goto('/components/masonry.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-masonry[sequential]')
  await page.locator('oas-masonry[sequential]').first().scrollIntoViewIfNeeded()
  const r = await page.evaluate(() => {
    const el = document.querySelector('oas-masonry[sequential]')!
    return Array.from(el.children).map((c) => c.className)
  })
  // 6 项 / 3 列轮转：列1: 1,4；列2: 2,5；列3: 3,6 → CSS columns 均衡填充下 DOM 序即列拼接序
  expect(r, 'sequential 应按列轮转重排 DOM').toEqual(['seq-1', 'seq-4', 'seq-2', 'seq-5', 'seq-3', 'seq-6'])
})
