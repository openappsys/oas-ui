import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { setLocale } from '@oas-ui/i18n'
import en from '@oas-ui/i18n/en'
import { OASResource } from './index.js'
import { mount, shadowOf, laneOf, barOf, RES } from './resource-test-utils.js'

describe('OASResource a11y 行网格（非 windowed 全量口径）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  const flushRaf = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))
  const lanesOf = (el: OASResource): HTMLElement[] => [
    ...shadowOf(el).querySelectorAll<HTMLElement>('.lanes .row.lane'),
  ]
  const scrollerOfLocal = (el: OASResource): HTMLElement => shadowOf(el).querySelector<HTMLElement>('.scroller')!

  it('泳道区 role=grid + aria-rowcount = 已装载行数；每行 role=row + aria-rowindex 连续 1 基；行内单元格角色就位', () => {
    const el = mount({
      resources: JSON.stringify([
        { id: 'r1', name: 'A' },
        { id: 'r2', name: 'B' },
        { id: 'r3', name: 'C' },
      ]),
      tasks: JSON.stringify([{ id: 't1', name: 'T', start: '2026-03-02', end: '2026-03-03', resources: ['r1'] }]),
    })
    const lanes = shadowOf(el).querySelector<HTMLElement>('.lanes')!
    expect(lanes.getAttribute('role'), '泳道区 role=grid').toBe('grid')
    expect(lanes.getAttribute('aria-rowcount'), '非 windowed：全量 = 已装载行数').toBe('3')
    const rows = lanesOf(el)
    expect(rows.length).toBe(3)
    expect(rows.map((r) => r.getAttribute('role'))).toEqual(['row', 'row', 'row'])
    expect(rows.map((r) => r.getAttribute('aria-rowindex'))).toEqual(['1', '2', '3'])
    expect(rows[0]!.querySelector('.name')!.getAttribute('role')).toBe('rowheader')
    expect(rows[0]!.querySelector('.track')!.getAttribute('role')).toBe('gridcell')
  })

  it('本地行虚拟化（非 windowed）下 aria-rowcount 仍为已装载行数，窗口首行 aria-rowindex 随滚动上移', async () => {
    const el = mount({
      resources: JSON.stringify(Array.from({ length: 200 }, (_, i) => ({ id: `r${i}`, name: `R${i}` }))),
      tasks: JSON.stringify([{ id: 't', name: 'T', start: '2026-03-02', end: '2026-03-03', resources: ['r0'] }]),
    })
    const sc = scrollerOfLocal(el)
    Object.defineProperty(sc, 'clientWidth', { value: 400, configurable: true })
    Object.defineProperty(sc, 'clientHeight', { value: 180, configurable: true })
    el.requestUpdate()
    expect(shadowOf(el).querySelector('.lanes')!.getAttribute('aria-rowcount'), '全量行数口径').toBe('200')
    const head = lanesOf(el)
    expect(head.length, '有行渲染（vh 180 → 5 行 + buffer 4）').toBe(9)
    expect(head.length, '窗口外行不进 DOM').toBeLessThan(200)
    expect(head[0]!.getAttribute('aria-rowindex'), '首行绝对行号 1').toBe('1')
    sc.scrollTop = 100 * 37
    sc.dispatchEvent(new Event('scroll'))
    await flushRaf()
    const mid = lanesOf(el)
    const midFirst = Number(mid[0]!.getAttribute('aria-rowindex'))
    expect(mid[0]!.dataset['resourceId'], '窗口已滚到本地第 95 行附近').not.toBe('r0')
    expect(midFirst, '窗口首行绝对行号 > 1').toBeGreaterThan(1)
    expect(midFirst, '绝对行号不超过全量行数').toBeLessThanOrEqual(200)
  })
})

describe('OASResource 可读性能力（opt-in，默认全关）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })
  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  /** r1 必超载（03-02 load 2 > cap 1）；r2 恒正常（cap 5） */
  const RES_OVER = JSON.stringify([
    { id: 'r1', name: '资源甲', capacity: 1 },
    { id: 'r2', name: '资源乙', capacity: 5 },
  ])
  const TASKS_OVER = JSON.stringify([
    { id: 'a', name: '任务A', start: '2026-03-02', end: '2026-03-02', resources: ['r1'] },
    { id: 'b', name: '任务B', start: '2026-03-02', end: '2026-03-04', resources: ['r1'] },
    { id: 'c', name: '任务C', start: '2026-03-02', end: '2026-03-02', resources: ['r2'] },
  ])

  it('① 默认全关：不渲染 load-value / over-badge / bar-label 任何新增节点（反证：去掉开关判断本组必红）', () => {
    const el = mount({ resources: RES_OVER, tasks: TASKS_OVER })
    expect(shadowOf(el).querySelectorAll('.load-value').length, '无负载值数字').toBe(0)
    expect(shadowOf(el).querySelectorAll('.over-badge').length, '无超载徽标').toBe(0)
    expect(shadowOf(el).querySelectorAll('.bar-label').length, '无条内标签').toBe(0)
    // 泳道名列仍是纯文本路径（无 name-text 结构）
    const laneName = laneOf(el, 'r1').querySelector('.name')!
    expect(laneName.textContent).toBe('资源甲')
    expect(laneName.querySelector('.name-text')).toBeNull()
  })

  it('skill-matrix：行=资源、列=技能并集，具备技能显示勾选；移除属性恢复泳道', () => {
    const el = mount({
      resources: JSON.stringify([
        { id: 'r1', name: '甲', skills: ['frontend', 'design'] },
        { id: 'r2', name: '乙', skills: ['backend'] },
      ]),
      tasks: JSON.stringify([{ id: 't', name: 'T', start: '2026-03-02', end: '2026-03-03', resources: ['r1'] }]),
      'skill-matrix': '',
    })
    const matrix = shadowOf(el).querySelector<HTMLElement>('.skill-matrix')!
    expect(matrix.hidden).toBe(false)
    expect(shadowOf(el).querySelector<HTMLElement>('.scroller')!.hidden).toBe(true)
    expect([...matrix.querySelectorAll<HTMLElement>('.skill-cell.header')].map((n) => n.textContent)).toEqual([
      '资源负载',
      'backend',
      'design',
      'frontend',
    ])
    expect([...matrix.querySelectorAll<HTMLElement>('.skill-cell.row-head')].map((n) => n.textContent)).toEqual([
      '甲',
      '乙',
    ])
    expect(matrix.querySelectorAll('.skill-cell.has').length).toBe(3)
    el.removeAttribute('skill-matrix')
    el.requestUpdate()
    expect(shadowOf(el).querySelector<HTMLElement>('.scroller')!.hidden).toBe(false)
    expect(shadowOf(el).querySelector<HTMLElement>('.skill-matrix')!.hidden).toBe(true)
  })

  it('heatmap：按负载/容量渲染热力格、图例与 title 提示', () => {
    const el = mount({ resources: RES_OVER, tasks: TASKS_OVER, heatmap: '' })
    const cells = [...shadowOf(el).querySelectorAll<HTMLElement>('.heat-cell')]
    expect(cells.length, '2 资源 × 3 天热力格').toBe(6)
    expect(cells.some((cell) => cell.classList.contains('over'))).toBe(true)
    expect(cells.every((cell) => !!cell.title && cell.title.includes('/'))).toBe(true)
    expect(shadowOf(el).querySelectorAll('.pillar').length, 'heatmap 模式不渲染柱体').toBe(0)
    const legend = shadowOf(el).querySelector('.heat-legend')
    expect(legend?.querySelectorAll('.heat-legend-item').length).toBe(4)
    expect(legend?.textContent).toContain('低')
  })

  it('heatmap：容量 0（holiday/workdays/override）且 load>0 → over 优先，与柱体 / oas-overload 同口径', () => {
    const cases: Array<[string, Record<string, unknown>]> = [
      ['holidays', { id: 'r1', name: '资源甲', capacity: 1, holidays: ['2026-03-02'] }],
      ['capacityOverrides', { id: 'r1', name: '资源甲', capacity: 1, capacityOverrides: { '2026-03-02': 0 } }],
      ['workdays', { id: 'r1', name: '资源甲', capacity: 1, workdays: [0, 2, 3, 4, 5, 6] }],
    ]
    for (const [label, resource] of cases) {
      const el = mount({
        resources: JSON.stringify([resource]),
        tasks: JSON.stringify([{ id: 'a', name: '任务A', start: '2026-03-02', end: '2026-03-02', resources: ['r1'] }]),
        heatmap: '',
      })
      const cell = shadowOf(el).querySelector<HTMLElement>('.load[data-resource-id="r1"] .heat-cell')!
      expect(cell.classList.contains('over'), `${label}：容量 0 + 负载 >0 应计为超载（旧实现只标 unavailable）`).toBe(
        true,
      )
      expect(cell.classList.contains('unavailable'), `${label}：保留不可用底纹标记`).toBe(true)
    }
    const el = mount({ resources: JSON.stringify([cases[0]![1]]), tasks: '[]', heatmap: '' })
    // 同特异性下顺序决定视觉：.heat-cell.over 必须写在 .heat-cell.unavailable 之后，否则红色被透明底覆盖
    const css = shadowOf(el).querySelector('style')!.textContent ?? ''
    expect(css.indexOf('.heat-cell.over')).toBeGreaterThan(css.indexOf('.heat-cell.unavailable'))
  })

  it('①-b 三开关各自开启即渲染、互不连带', () => {
    const lv = mount({ resources: RES_OVER, tasks: TASKS_OVER, 'show-load-values': '' })
    expect(shadowOf(lv).querySelectorAll('.load-value').length, '4 个 load>0 的柱都有数字').toBe(4)
    expect(shadowOf(lv).querySelectorAll('.over-badge').length, '未开徽标开关 → 无徽标').toBe(0)
    expect(shadowOf(lv).querySelectorAll('.bar-label').length, '未开条标签开关 → 无标签').toBe(0)

    const ob = mount({ resources: RES_OVER, tasks: TASKS_OVER, 'show-overload-badge': '' })
    expect(shadowOf(ob).querySelectorAll('.over-badge').length, '仅超载的 r1 有徽标').toBe(1)
    expect(shadowOf(ob).querySelectorAll('.load-value').length, '未开数字开关 → 无数字').toBe(0)

    const bl = mount({ resources: RES_OVER, tasks: TASKS_OVER, 'bar-label': '' })
    expect(shadowOf(bl).querySelectorAll('.bar-label').length, '3 条任务条都有标签').toBe(3)
    expect(shadowOf(bl).querySelectorAll('.load-value').length, '未开数字开关 → 无数字').toBe(0)
    expect(shadowOf(bl).querySelectorAll('.over-badge').length, '未开徽标开关 → 无徽标').toBe(0)
  })

  it('② show-load-values：只显示 load>0；数字 aria-hidden；超载数字带 over 类 + danger 色；bottom 按柱高钳制', () => {
    const el = mount({ resources: RES_OVER, tasks: TASKS_OVER, 'show-load-values': '' })
    const r1Cols = [...shadowOf(el).querySelectorAll<HTMLElement>('.load[data-resource-id="r1"] .col')]
    expect(r1Cols.length, 'r1 覆盖 3 个 period').toBe(3)
    const values = r1Cols.map((c) => c.querySelector<HTMLElement>('.load-value'))
    expect(
      values.map((v) => v?.textContent ?? null),
      '逐列数字与负载一致',
    ).toEqual(['2', '1', '1'])
    // 数字为装饰（列 aria-label 已描述负载）：aria-hidden 避免读屏重复播报
    expect(
      values.every((v) => v?.getAttribute('aria-hidden') === 'true'),
      '数字全部 aria-hidden',
    ).toBe(true)
    // 超载（load 2 > cap 1）带 over 类；满载非超载不带
    expect(values[0]!.classList.contains('over'), '超载档 over 类').toBe(true)
    expect(values[1]!.classList.contains('over'), 'load=cap 非超载').toBe(false)
    // bottom 钳制（trackH 回落 token 缺省 64；maxLoad=2）：load 2 → min(64+2, 52) = 52；load 1 → min(32+2, 52) = 34
    expect(values[0]!.style.bottom, '高柱数字钳在轨道内（不被裁）').toBe('52px')
    expect(values[1]!.style.bottom, '半高柱数字贴柱顶上方 2px').toBe('34px')
    // 颜色只走 token（机制断言；对比度/视觉待浏览器复核）
    const css = shadowOf(el).querySelector('style')!.textContent ?? ''
    const lvStart = css.indexOf('.load-value {')
    expect(lvStart, '存在 .load-value 规则').toBeGreaterThan(-1)
    const lvBlock = css.slice(lvStart, css.indexOf('}', lvStart))
    expect(lvBlock, '水平居中（所在列内）').toContain('text-align: center')
    expect(lvBlock, '普通数字用 text-primary（压浅蓝/暗蓝柱都可读）').toContain('color: var(--oas-color-text-primary)')
    const overStart = css.indexOf('.load-value.over')
    expect(overStart, '存在 .load-value.over 规则').toBeGreaterThan(-1)
    const overBlock = css.slice(overStart, css.indexOf('}', overStart))
    expect(overBlock, '超载数字用 text-on-primary（浅色主题白字/暗色主题深字）').toContain(
      'var(--oas-color-text-on-primary)',
    )
    expect(overBlock, '超载数字加粗').toContain('font-weight: 600')
  })

  it('③ show-overload-badge：仅 overCount>0 渲染；文案随全局 locale 即时切换；多资源/多实例隔离；徽标可见不 aria-hidden', () => {
    const zh = mount({ resources: RES_OVER, tasks: TASKS_OVER, 'show-overload-badge': '' })
    const zhName1 = laneOf(zh, 'r1').querySelector('.name')!
    const zhBadge = zhName1.querySelector<HTMLElement>('.over-badge')!
    expect(zhBadge.textContent, 'zh 文案（overCount=1）').toBe('超载 1 档')
    expect(zhBadge.getAttribute('aria-hidden'), '徽标是可见信息（不 aria-hidden）').toBeNull()
    expect(zhName1.querySelector<HTMLElement>('.name-text')!.textContent, '名字本体在 name-text 内').toBe('资源甲')
    // r2 无超载 → 无徽标、名字仍是纯文本
    const zhName2 = laneOf(zh, 'r2').querySelector('.name')!
    expect(zhName2.querySelector('.over-badge'), '无超载不渲染徽标').toBeNull()
    expect(zhName2.textContent, '正常资源名字保持纯文本').toBe('资源乙')

    // 全局 locale 切到 en：translator 变更触发 update，徽标即时改文案（实例隔离：互不串扰）
    setLocale(en)
    const enBadge = laneOf(zh, 'r1').querySelector<HTMLElement>('.over-badge')!
    expect(enBadge.textContent, 'en 文案').toBe('Overloaded ×1')
    // 独立新实例同样按当前 locale 渲染
    const en2 = mount({ resources: RES_OVER, tasks: TASKS_OVER, 'show-overload-badge': '' })
    expect(laneOf(en2, 'r1').querySelector('.over-badge')!.textContent).toBe('Overloaded ×1')
  })

  it('④ bar-label：条内任务名按纯文本渲染（HTML 注入不解析）；不影响 aria-label 与点击命中；CSS 不截获指针/单行裁切', () => {
    const xss = '<img src=x onerror="window.__pwned=1"><b>加粗</b>'
    const el = mount({
      resources: JSON.stringify([{ id: 'r1', name: 'A' }]),
      tasks: JSON.stringify([{ id: 't1', name: xss, start: '2026-03-02', end: '2026-03-04', resources: ['r1'] }]),
      'bar-label': '',
    })
    const bar = barOf(el, 't1', 'r1')
    const label = bar.querySelector<HTMLElement>('.bar-label')!
    expect(label.textContent, '按纯文本渲染（textContent 赋值，不解析 HTML）').toBe(xss)
    expect(label.children.length, '无任何子元素（防注入）').toBe(0)
    expect(label.getAttribute('aria-hidden'), '标签装饰性（条的 aria-label 已含任务名）').toBe('true')
    expect(bar.getAttribute('aria-label'), '条的 aria-label 不受影响').toContain('<b>加粗</b>')
    // 点击命中：label 上的 click 冒泡后仍定位到条（标签可选中，点击路径不变）
    const clicks: string[] = []
    el.addEventListener('oas-task-click', ((e: CustomEvent<{ id: string }>) => {
      clicks.push(e.detail.id)
    }) as EventListener)
    label.click()
    expect(clicks, '点击派发不受标签影响').toEqual(['t1'])
    // CSS 机制：标签文字可选中复制 + 单行 ellipsis
    const css = shadowOf(el).querySelector('style')!.textContent ?? ''
    const blStart = css.indexOf('.bar-label {')
    expect(blStart, '存在 .bar-label 规则').toBeGreaterThan(-1)
    const blBlock = css.slice(blStart, css.indexOf('}', blStart))
    expect(blBlock, '标签文字可选中').toContain('user-select: text')
    expect(blBlock, '条窄时裁切（单行 ellipsis）').toContain('text-overflow: ellipsis')
  })

  it('⑤ 日刻度抽稀（默认生效，无开关）：day 档 36px 列 step=2（全局偶数索引才写文案，blank 元素保留网格线）；week/month step=1 不变', () => {
    // day：6 个 period（03-02..03-07）→ 文案 ceil(6/2)=3 个；tick 元素仍 6 个（网格线不丢）
    const day = mount({
      resources: JSON.stringify([{ id: 'r1', name: 'A' }]),
      tasks: JSON.stringify([{ id: 't1', name: 'T', start: '2026-03-02', end: '2026-03-07', resources: ['r1'] }]),
    })
    const dayTicks = [...shadowOf(day).querySelectorAll<HTMLElement>('.ticks .tick')]
    expect(dayTicks.length, 'tick 元素数不变（抽稀只清文案）').toBe(6)
    expect(
      dayTicks.map((t) => t.textContent),
      '全局偶数索引才有文案',
    ).toEqual(['03-02', '', '03-04', '', '03-06', ''])
    expect(dayTicks.filter((t) => t.classList.contains('blank')).length, '奇数索引加 blank 类').toBe(3)
    expect(dayTicks[0]!.classList.contains('blank'), '首刻度（i=0）恒有文案').toBe(false)
    // blank 刻度保留几何与分隔线宿主（宽 = 列宽 36，画布/容器宽不变）
    expect(dayTicks[1]!.style.width).toBe('36px')
    expect(shadowOf(day).querySelector<HTMLElement>('.ticks')!.style.width).toBe(`${6 * 36}px`)

    // week：列宽 90 → step=1，全文案、无 blank
    const week = mount({
      scale: 'week',
      resources: JSON.stringify([{ id: 'r1', name: 'A' }]),
      tasks: JSON.stringify([{ id: 't1', name: 'T', start: '2026-03-02', end: '2026-03-10', resources: ['r1'] }]),
    })
    const weekTicks = [...shadowOf(week).querySelectorAll<HTMLElement>('.ticks .tick')]
    expect(weekTicks.length).toBe(2)
    expect(
      weekTicks.every((t) => (t.textContent ?? '') !== '' && !t.classList.contains('blank')),
      'week 不抽稀（全文案）',
    ).toBe(true)

    // month：列宽 110 → step=1
    const month = mount({
      scale: 'month',
      resources: JSON.stringify([{ id: 'r1', name: 'A' }]),
      tasks: JSON.stringify([{ id: 't1', name: 'T', start: '2026-03-02', end: '2026-03-31', resources: ['r1'] }]),
    })
    expect(
      [...shadowOf(month).querySelectorAll<HTMLElement>('.ticks .tick')].every(
        (t) => (t.textContent ?? '') !== '' && !t.classList.contains('blank'),
      ),
      'month 不抽稀',
    ).toBe(true)
  })

  it('⑥ 默认全关时 DOM 形态与旧实现一致：列内只有柱、条内无子节点、名列无子节点', () => {
    const el = mount({ resources: RES_OVER, tasks: TASKS_OVER })
    for (const col of shadowOf(el).querySelectorAll<HTMLElement>('.load .col')) {
      expect(
        [...col.children].every((c) => c.classList.contains('pillar')),
        '列内只允许柱（无数字节点）',
      ).toBe(true)
    }
    for (const bar of shadowOf(el).querySelectorAll<HTMLElement>('.lane .bar')) {
      expect(bar.children.length, '条内无子节点（无 bar-label）').toBe(0)
    }
    for (const name of shadowOf(el).querySelectorAll<HTMLElement>('.lane .name')) {
      expect(name.children.length, '名列无子节点（纯文本）').toBe(0)
    }
  })
})

describe('OASResource 资源颜色（color → 泳道任务条/负载柱着色）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('resources 带 color → 泳道行覆写公开 token（条/悬停）；负载行覆写负载色；缺省移除', () => {
    const el = mount({
      resources: JSON.stringify([
        { id: 'r1', name: '甲', capacity: 1, color: 'var(--oas-color-success)' },
        { id: 'r2', name: '乙', capacity: 1 },
      ]),
      tasks: JSON.stringify([
        { id: 't1', name: 'A', start: '2026-03-02', end: '2026-03-02', resources: ['r1'] },
        { id: 't2', name: 'B', start: '2026-03-02', end: '2026-03-02', resources: ['r2'] },
      ]),
    })
    const l1 = laneOf(el, 'r1')
    const l2 = laneOf(el, 'r2')
    expect(l1.style.getPropertyValue('--oas-resource-bar-bg').trim()).toBe(
      'color-mix(in srgb, var(--oas-color-success) 22%, var(--oas-color-bg))',
    )
    expect(l1.style.getPropertyValue('--oas-resource-bar-hover-bg').trim()).toBe(
      'color-mix(in srgb, var(--oas-color-success) 34%, var(--oas-color-bg))',
    )
    expect(l2.style.getPropertyValue('--oas-resource-bar-bg').trim()).toBe('')
    // 负载行同样按资源色覆写 load token（按资源 id 定位）
    const loads = shadowOf(el).querySelectorAll('[data-resource-id="r1"].row.load')
    expect(loads.length).toBe(1)
    expect((loads[0] as HTMLElement).style.getPropertyValue('--oas-resource-load-bg').trim()).toBe(
      'color-mix(in srgb, var(--oas-color-success) 45%, var(--oas-color-bg))',
    )
    // CSS 默认仍是公开 token + primary 派生（不泄漏内部变量）
    const css = shadowOf(el).querySelector('style')!.textContent ?? ''
    expect(css).toContain('var(--oas-resource-bar-bg, color-mix(in srgb, var(--oas-color-primary) 22%')
    expect(css).toContain('var(--oas-resource-load-bg, color-mix(in srgb, var(--oas-color-primary) 45%')
    expect(css).not.toContain('--_oas-res-color')
  })

  it('运行时改 resources 的 color → 复用行同步更新（不会残留旧色）', () => {
    const el = mount({
      resources: JSON.stringify([{ id: 'r1', name: '甲', capacity: 1, color: 'var(--oas-color-success)' }]),
      tasks: JSON.stringify([{ id: 't1', name: 'A', start: '2026-03-02', end: '2026-03-02', resources: ['r1'] }]),
    })
    expect(laneOf(el, 'r1').style.getPropertyValue('--oas-resource-bar-bg').trim()).toContain('success')
    el.resources = [{ id: 'r1', name: '甲', capacity: 1, color: 'var(--oas-color-danger)' }]
    expect(laneOf(el, 'r1').style.getPropertyValue('--oas-resource-bar-bg').trim()).toContain('danger')
    el.resources = [{ id: 'r1', name: '甲', capacity: 1 }]
    expect(laneOf(el, 'r1').style.getPropertyValue('--oas-resource-bar-bg').trim()).toBe('')
  })
})

describe('OASResource 表头吸顶（泳道周刻度）', () => {
  it('CSS：.row.head 纵向 sticky top 0；角落名列层级高于表头', () => {
    const el = mount({ resources: '[]', tasks: '[]' })
    const css = shadowOf(el).querySelector('style')!.textContent ?? ''
    const start = css.indexOf('.row.head {')
    expect(start, '存在 .row.head 规则').toBeGreaterThan(-1)
    const block = css.slice(start, css.indexOf('}', start)).replace(/\s+/g, ' ')
    expect(block, '纵向吸顶').toContain('position: sticky')
    expect(block, '贴容器顶').toContain('top: 0')
    expect(block, '高于泳道内容').toContain('z-index: 3')
    expect(block, '表头背景遮住下方行').toContain('background: var(--oas-resource-header-bg')
    const nameStart = css.indexOf('.head .name {')
    expect(nameStart, '存在 .head .name 规则').toBeGreaterThan(-1)
    const nameBlock = css.slice(nameStart, css.indexOf('}', nameStart)).replace(/\s+/g, ' ')
    expect(nameBlock, '角落名列高于刻度层').toContain('z-index: 4')
    // 开关：header-sticky="false" 时回到普通流（随内容滚动）
    const offStart = css.indexOf(":host([header-sticky='false']) .row.head")
    expect(offStart, '存在关闭吸顶规则').toBeGreaterThan(-1)
    const offBlock = css.slice(offStart, css.indexOf('}', offStart)).replace(/\s+/g, ' ')
    expect(offBlock, '关闭态非 sticky').toContain('position: static')
  })
})

describe('OASResource 滚动容器键盘可达（axe: scrollable-region-focusable）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  const RES_ONE = JSON.stringify([{ id: 'r1', name: 'A' }])
  const TASK_ONE = JSON.stringify([{ id: 't1', name: 'T', start: '2026-03-02', end: '2026-03-03', resources: ['r1'] }])

  /** happy-dom 无布局：伪造滚动容器尺寸（溢出判定读 scrollHeight/clientHeight 等） */
  function stubScroll(
    el: HTMLElement,
    box: { clientHeight?: number; scrollHeight?: number; clientWidth?: number; scrollWidth?: number },
  ): void {
    for (const [k, v] of Object.entries(box)) {
      Object.defineProperty(el, k, { value: v, configurable: true })
    }
  }

  it('内容真实溢出（纵向或横向）才补 tabindex=0；不溢出时移除（无空 Tab 停靠点）', () => {
    const el = mount({ resources: RES_ONE, tasks: TASK_ONE })
    const sc = shadowOf(el).querySelector<HTMLElement>('.scroller')!
    stubScroll(sc, { clientHeight: 180, scrollHeight: 1000, clientWidth: 400, scrollWidth: 400 })
    el.requestUpdate()
    expect(sc.getAttribute('tabindex'), '纵向溢出时键盘可达').toBe('0')

    stubScroll(sc, { scrollHeight: 180 })
    el.requestUpdate()
    expect(sc.hasAttribute('tabindex'), '不溢出时移除 tabindex').toBe(false)

    // 仅横向溢出同样需要键盘可达（overflow: auto 两轴）
    stubScroll(sc, { scrollWidth: 900 })
    el.requestUpdate()
    expect(sc.getAttribute('tabindex'), '横向溢出时键盘可达').toBe('0')
  })

  it('空态（scroller 隐藏）不补 tabindex', () => {
    const el = mount({ resources: '[]', tasks: '[]' })
    const sc = shadowOf(el).querySelector<HTMLElement>('.scroller')!
    stubScroll(sc, { clientHeight: 180, scrollHeight: 1000, clientWidth: 400, scrollWidth: 400 })
    el.requestUpdate()
    expect(sc.hidden, '空态隐藏 scroller').toBe(true)
    expect(sc.hasAttribute('tabindex'), '隐藏容器不成为 Tab 停靠点').toBe(false)
  })
})

describe('property 通道接受 JSON 字符串（框架把静态 attribute 写成 property）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  it('resources/tasks setter 字符串 → 解析为数组', () => {
    const el = mount({ resources: '[]', tasks: '[]' })
    // @ts-expect-error 以字符串写入：模拟框架把静态 attribute 当 property 传入
    el.resources = JSON.stringify([{ id: 'r1', name: '甲', capacity: 1 }])
    // @ts-expect-error 以字符串写入：模拟框架把静态 attribute 当 property 传入
    el.tasks = JSON.stringify([{ id: 't1', name: 'A', start: '2026-03-02', end: '2026-03-03', resources: ['r1'] }])
    expect(el.resources.length).toBe(1)
    expect(el.tasks.length).toBe(1)
    expect(el.tasks[0]!.resources).toEqual(['r1'])
  })
})

// ===== 二期 opt-in 扩展：show-cost 成本视图（默认关，默认形态零变化）=====

describe('OASResource show-cost 泳道成本合计（opt-in）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  /** 轴钉在 2026-03-01..03-31（排除按任务 min/max 推断的漂移） */
  const RANGE = { 'range-start': '2026-03-01', 'range-end': '2026-03-31' }
  const RESOURCES = JSON.stringify([
    { id: 'r1', name: '张三', costRate: 100 },
    { id: 'r2', name: '李四' },
    { id: 'r3', name: '王五', costRate: -5 },
  ])
  const TASKS = JSON.stringify([
    { id: 't1', name: '任务一', start: '2026-03-02', end: '2026-03-06', resources: ['r1', 'r2'] },
  ])

  it('默认关：无 .lane-cost 节点（默认形态零变化）', () => {
    const el = mount({ resources: RESOURCES, tasks: TASKS, ...RANGE })
    expect(shadowOf(el).querySelectorAll('.lane-cost').length).toBe(0)
  })

  it('显式 false 关闭（防宿主布尔绑定意外开启，同 show-load-values 口径）', () => {
    const el = mount({ resources: RESOURCES, tasks: TASKS, 'show-cost': 'false', ...RANGE })
    expect(shadowOf(el).querySelectorAll('.lane-cost').length).toBe(0)
  })

  it('开启：有费率 lane 行头显示「成本 Σ(天数 × 8h × rate)」两位小数；无费率/非法费率 lane 不显示', () => {
    const el = mount({ resources: RESOURCES, tasks: TASKS, 'show-cost': '', ...RANGE })
    // t1: 03-02..03-06 共 5 天 → 5 × 8 × 100 = 4000
    const cost1 = laneOf(el, 'r1').querySelector<HTMLElement>('.name .lane-cost')!
    expect(cost1.textContent).toBe('成本 4000.00')
    // r2 无 costRate → 不显示成本（名字保持纯文本）
    const name2 = laneOf(el, 'r2').querySelector<HTMLElement>('.name')!
    expect(name2.querySelector('.lane-cost')).toBeNull()
    expect(name2.textContent).toBe('李四')
    // r3 负费率（清洗归 null）→ 不显示
    expect(laneOf(el, 'r3').querySelector('.lane-cost')).toBeNull()
  })

  it('成本随已装载日期窗口重算（range 收窄 → 相交天数减少；走既有 update 路径）', () => {
    const el = mount({ resources: RESOURCES, tasks: TASKS, 'show-cost': '', ...RANGE })
    expect(laneOf(el, 'r1').querySelector<HTMLElement>('.lane-cost')!.textContent).toBe('成本 4000.00')
    el.setAttribute('range-start', '2026-03-04')
    el.setAttribute('range-end', '2026-03-08')
    // 03-04..03-08 与任务相交 3 天 → 3 × 8 × 100 = 2400
    expect(laneOf(el, 'r1').querySelector<HTMLElement>('.lane-cost')!.textContent).toBe('成本 2400.00')
    // 数据变化同样重算：任务缩到 1 天 → 1 × 8 × 100 = 800
    el.tasks = [{ id: 't1', name: '任务一', start: '2026-03-05', end: '2026-03-05', resources: ['r1'] }]
    expect(laneOf(el, 'r1').querySelector<HTMLElement>('.lane-cost')!.textContent).toBe('成本 800.00')
  })

  it('costRate 经 property 通道：非有限数值清洗为 null（不显示）；有限负数同样视为无效', () => {
    const el = mount({ resources: RESOURCES, tasks: TASKS, 'show-cost': '', ...RANGE })
    el.resources = [
      { id: 'r1', name: '甲', costRate: Number.NaN },
      { id: 'r2', name: '乙', costRate: 12.5 },
    ]
    expect(el.resources[0]!.costRate).toBeUndefined()
    expect(el.resources[1]!.costRate).toBe(12.5)
    // 03-02..03-06（5 天）× 8 × 12.5 = 500
    expect(laneOf(el, 'r2').querySelector<HTMLElement>('.lane-cost')!.textContent).toBe('成本 500.00')
  })

  it('成本元素样式：flex:none + tabular-nums + 次级文本 token（暗色随 token 切换，无硬编码色值）', () => {
    const el = mount({ resources: RESOURCES, tasks: TASKS, 'show-cost': '', ...RANGE })
    const css = shadowOf(el).querySelector('style')!.textContent ?? ''
    expect(css).toMatch(/\.name \.lane-cost \{[^}]*font-variant-numeric: tabular-nums/)
    expect(css).toMatch(/\.name \.lane-cost \{[^}]*color: var\(--oas-color-text-secondary-strong\)/)
  })

  it('成本与刻度档无关（托管轴端点求交）：range-start 晚于任务开始时 day/week/month 三档同值', () => {
    // 任务 03-02..03-06（5 天），托管轴 03-04..03-31 → 只计相交 3 天 → 3×8×100 = 2400；
    // 若误用 period 锚点（week 对齐周一 / month 对齐月初）会随档漂移 —— 本用例锁死三档同值
    const resources = JSON.stringify([{ id: 'r1', name: '甲', costRate: 100 }])
    const tasks = JSON.stringify([{ id: 't1', name: 'T1', start: '2026-03-02', end: '2026-03-06', resources: ['r1'] }])
    for (const scale of ['day', 'week', 'month'] as const) {
      const el = mount({
        resources,
        tasks,
        'show-cost': '',
        scale,
        'range-start': '2026-03-04',
        'range-end': '2026-03-31',
      })
      const cost = laneOf(el, 'r1').querySelector<HTMLElement>('.lane-cost')!
      expect(cost.textContent, `${scale} 档：相交 3 天 × 8h × 100 = 2400`).toBe('成本 2400.00')
    }
  })

  it('任务越过 range-end / 早于 range-start 都只计轴内天数（托管轴口径）', () => {
    const resources = JSON.stringify([{ id: 'r1', name: '甲', costRate: 100 }])
    // 任务 03-02..03-08；托管轴 03-04..03-05（endMs = 03-06 00:00）→ 相交 03-04..03-05 = 2 天 → 1600
    const tasks = JSON.stringify([{ id: 't1', name: 'T1', start: '2026-03-02', end: '2026-03-08', resources: ['r1'] }])
    for (const scale of ['day', 'week', 'month'] as const) {
      const el = mount({
        resources,
        tasks,
        'show-cost': '',
        scale,
        'range-start': '2026-03-04',
        'range-end': '2026-03-05',
      })
      expect(laneOf(el, 'r1').querySelector<HTMLElement>('.lane-cost')!.textContent, `${scale} 档：2 天`).toBe(
        '成本 1600.00',
      )
    }
    // 无托管轴回落 periods 全域（任务推导）：整条任务计费 = 7 天 → 5600（档对齐外扩不裁任务本体）
    const free = mount({ resources, tasks, 'show-cost': '', scale: 'month' })
    expect(laneOf(free, 'r1').querySelector<HTMLElement>('.lane-cost')!.textContent).toBe('成本 5600.00')
  })
})

describe('OASResource 泳道行 hover（hover 属性，默认开；hover="false" 关闭）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('① CSS：.row.lane:hover 与直方图行 .row.load:hover 底色走 --oas-resource-row-hover-bg（回落 bg-hover），行头 .name 同步变色', () => {
    const el = mount({ resources: JSON.stringify(RES), tasks: '[]' })
    const css = shadowOf(el).querySelector('style')!.textContent ?? ''
    expect(css).toMatch(/\.row\.lane:hover\s*\{[^}]*var\(--oas-resource-row-hover-bg,\s*var\(--oas-color-bg-hover\)\)/)
    expect(css).toMatch(
      /\.row\.lane:hover \.name\s*\{[^}]*var\(--oas-resource-row-hover-bg,\s*var\(--oas-color-bg-hover\)\)/,
    )
    // 直方图行（.row.load，只读汇总区）同口径 hover——行头列与泳道行头同为 sticky 自底色，同步变色
    expect(css).toMatch(/\.row\.load:hover\s*\{[^}]*var\(--oas-resource-row-hover-bg,\s*var\(--oas-color-bg-hover\)\)/)
    expect(css).toMatch(
      /\.row\.load:hover \.name\s*\{[^}]*var\(--oas-resource-row-hover-bg,\s*var\(--oas-color-bg-hover\)\)/,
    )
    expect(OASResource.observedAttributes, 'hover 进 observedAttributes 支持运行时切换').toContain('hover')
  })

  it('② hover="false"：泳道行与直方图行逐元素还原基础底色（行透明 / 行头 --oas-color-bg），视觉与未 hover 一致', () => {
    const el = mount({ resources: JSON.stringify(RES), tasks: '[]', hover: 'false' })
    const css = shadowOf(el).querySelector('style')!.textContent ?? ''
    expect(css).toMatch(/:host\(\[hover='false'\]\) \.row\.lane:hover\s*\{[^}]*background:\s*transparent/)
    expect(css).toMatch(
      /:host\(\[hover='false'\]\) \.row\.lane:hover \.name\s*\{[^}]*background:\s*var\(--oas-color-bg\)/,
    )
    expect(css).toMatch(/:host\(\[hover='false'\]\) \.row\.load:hover\s*\{[^}]*background:\s*transparent/)
    expect(css).toMatch(
      /:host\(\[hover='false'\]\) \.row\.load:hover \.name\s*\{[^}]*background:\s*var\(--oas-color-bg\)/,
    )
  })

  it('③ CSS：泳道 :hover 规则整体落在 @media (hover: hover) 内（触屏点按不粘住行底色）', () => {
    const el = mount({ resources: JSON.stringify(RES), tasks: '[]' })
    const css = shadowOf(el).querySelector('style')!.textContent ?? ''
    const media = css.match(/@media \(hover: hover\) \{([\s\S]*?)\n\}/)?.[1] ?? ''
    expect(media, '@media (hover: hover) 块存在').toContain('.row.lane:hover')
    // 两条正相关规则（行底色 + 行头同步）都必须在守卫内
    expect(media).toMatch(/\.row\.lane:hover\s*\{/)
    expect(media).toMatch(/\.row\.lane:hover \.name\s*\{/)
    // 关闭态规则同样在守卫内（与正相关规则同块，避免只在触屏生效的错序）
    expect(media).toMatch(/:host\(\[hover='false'\]\) \.row\.lane:hover\s*\{/)
  })
})

// ===== 行头技能 chip（show-skills opt-in，默认关，默认视觉零变化）=====

describe('OASResource show-skills 行头技能标签（opt-in）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  const RES_SKILLS = JSON.stringify([
    { id: 'r1', name: '张三', skills: ['frontend', 'design', 'frontend', '  ', 'vue'] },
    { id: 'r2', name: '李四', skills: 'not-an-array' },
    { id: 'r3', name: '王五' },
  ])
  const TASKS = JSON.stringify([
    { id: 't1', name: '任务一', start: '2026-03-02', end: '2026-03-04', resources: ['r1'] },
  ])

  function chipsOf(el: OASResource, resourceId: string): HTMLElement[] {
    return [...shadowOf(el).querySelectorAll<HTMLElement>(`.lane[data-resource-id="${resourceId}"] .skill-chip`)]
  }

  it('默认关：show-skills 不在场 → 无 .skill-chip / .skill-chips 节点（默认形态零变化）', () => {
    const el = mount({ resources: RES_SKILLS, tasks: TASKS })
    expect(shadowOf(el).querySelectorAll('.skill-chip, .skill-chips').length).toBe(0)
    expect(laneOf(el, 'r1').querySelector<HTMLElement>('.name')!.textContent).toBe('张三')
    expect(OASResource.observedAttributes, 'show-skills 进 observedAttributes 支持运行时切换').toContain('show-skills')
  })

  it('显式 false：show-skills="false" 与 show-cost 同口径视为关闭', () => {
    const el = mount({ resources: RES_SKILLS, tasks: TASKS, 'show-skills': 'false' })
    expect(shadowOf(el).querySelectorAll('.skill-chip, .skill-chips').length).toBe(0)
    el.setAttribute('show-skills', '')
    expect(chipsOf(el, 'r1').length).toBe(3)
  })

  it('开启：名称旁渲染 chip（顺序/文本随清洗后数据；重复与空白项丢弃、去重、trim）', () => {
    const el = mount({ resources: RES_SKILLS, tasks: TASKS, 'show-skills': '' })
    const chips = chipsOf(el, 'r1')
    // 'frontend' 去重、'  ' 空白丢弃 → frontend / design / vue（保持首现顺序）
    expect(chips.map((c) => c.textContent)).toEqual(['frontend', 'design', 'vue'])
    // 名字移入 .name-text 承接 ellipsis，chips 紧随其后
    expect(laneOf(el, 'r1').querySelector<HTMLElement>('.name .name-text')!.textContent).toBe('张三')
    expect(laneOf(el, 'r1').querySelectorAll('.name .skill-chips').length).toBe(1)
  })

  it('清洗边界：skills 非数组 → 无 chip 走默认路径；无 skills 字段 → 同样默认路径；全空清洗后同理', () => {
    const el = mount({ resources: RES_SKILLS, tasks: TASKS, 'show-skills': '' })
    // r2 skills 非数组（清洗为未声明）→ 默认路径（纯 textContent）
    expect(laneOf(el, 'r2').querySelectorAll('.skill-chip').length).toBe(0)
    expect(laneOf(el, 'r2').querySelector<HTMLElement>('.name')!.textContent).toBe('李四')
    // r3 无 skills 字段
    expect(laneOf(el, 'r3').querySelectorAll('.skill-chip').length).toBe(0)
  })

  it('上限 8：9 个技能只渲染 8 个 chip；容器 title 携全量（截断只影响展示）', () => {
    const many = JSON.stringify([
      {
        id: 'r1',
        name: '甲',
        skills: ['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9'],
      },
    ])
    const el = mount({ resources: many, tasks: TASKS, 'show-skills': '' })
    const chips = chipsOf(el, 'r1')
    expect(chips.length).toBe(8)
    expect(chips[7]!.textContent).toBe('s8')
    const container = laneOf(el, 'r1').querySelector<HTMLElement>('.skill-chips')!
    expect(container.title).toBe('s1, s2, s3, s4, s5, s6, s7, s8, s9')
    // 数据层保全量：property 读回 9 个（reassign 匹配不受渲染截断影响）
    expect(el.resources[0]!.skills?.length).toBe(9)
  })

  it('数据变化随 update 重算：resources 属性替换后 chips 换新（旧标签清掉）', () => {
    const el = mount({ resources: RES_SKILLS, tasks: TASKS, 'show-skills': '' })
    expect(chipsOf(el, 'r1').map((c) => c.textContent)).toEqual(['frontend', 'design', 'vue'])
    el.resources = [{ id: 'r1', name: '张三', skills: ['backend'] }]
    expect(chipsOf(el, 'r1').map((c) => c.textContent)).toEqual(['backend'])
    // 技能清空 → 回默认路径
    el.resources = [{ id: 'r1', name: '张三' }]
    expect(laneOf(el, 'r1').querySelectorAll('.skill-chip').length).toBe(0)
    expect(laneOf(el, 'r1').querySelector<HTMLElement>('.name')!.textContent).toBe('张三')
  })

  it('RTL：dir=rtl 下 DOM 顺序不变（视觉镜像由 flex 行向随 direction 自动翻转，无 JS 反转）', () => {
    const el = mount({ resources: RES_SKILLS, tasks: TASKS, 'show-skills': '' })
    el.setAttribute('dir', 'rtl')
    expect(chipsOf(el, 'r1').map((c) => c.textContent)).toEqual(['frontend', 'design', 'vue'])
    // CSS 不含 JS 式反转痕迹：chips 容器/片无 direction 覆写（继承宿主方向）
    const css = shadowOf(el).querySelector('style')!.textContent ?? ''
    expect(css).toMatch(/\.name \.skill-chips \{[^}]*text-overflow: ellipsis/)
    expect(css).not.toContain('direction:')
  })

  it('chips 与徽标/成本并存：三 opt-in 同开时节点齐备、序为 名字 → chips → 徽标 → 成本', () => {
    const resources = JSON.stringify([
      { id: 'r1', name: '张三', skills: ['frontend', 'backend'], costRate: 100 },
      { id: 'r2', name: '李四', capacity: 1 },
    ])
    // r1 双任务同档 → 超载 1 档（capacity 缺省 1）
    const tasks = JSON.stringify([
      { id: 't1', name: '任务一', start: '2026-03-02', end: '2026-03-04', resources: ['r1'] },
      { id: 't2', name: '任务二', start: '2026-03-02', end: '2026-03-04', resources: ['r1'] },
    ])
    const el = mount({
      resources,
      tasks,
      'show-skills': '',
      'show-overload-badge': '',
      'show-cost': '',
      'range-start': '2026-03-01',
      'range-end': '2026-03-31',
    })
    const name = laneOf(el, 'r1').querySelector<HTMLElement>('.name')!
    expect(name.querySelector<HTMLElement>('.name-text')!.textContent).toBe('张三')
    expect(name.querySelectorAll('.skill-chip').length).toBe(2)
    expect(name.querySelector<HTMLElement>('.over-badge')!.textContent).toContain('超载')
    expect(name.querySelector<HTMLElement>('.lane-cost')!.textContent).toMatch(/^成本 \d/)
    // 序：name-text → skill-chips → over-badge → lane-cost
    const order = [...name.children].map((c) => c.className)
    expect(order).toEqual(['name-text', 'skill-chips', 'over-badge', 'lane-cost'])
  })

  it('CSS：chip 弱底圆角小标签走 token（无硬编码色值），单行裁切不撑行高', () => {
    const el = mount({ resources: RES_SKILLS, tasks: TASKS, 'show-skills': '' })
    const css = shadowOf(el).querySelector('style')!.textContent ?? ''
    expect(css).toMatch(/\.name \.skill-chip \{[^}]*background: var\(--oas-color-bg-hover\)/)
    expect(css).toMatch(/\.name \.skill-chip \{[^}]*border-radius: var\(--oas-radius-sm\)/)
    expect(css).toMatch(/\.name \.skill-chip \{[^}]*color: var\(--oas-color-text-secondary-strong\)/)
    // 容器单行省略（不换行 → 行高不因 chips 变化）
    expect(css).toMatch(/\.name \.skill-chips \{[^}]*white-space: nowrap/)
    expect(css).toMatch(/\.name \.skill-chips \{[^}]*text-overflow: ellipsis/)
  })
})
