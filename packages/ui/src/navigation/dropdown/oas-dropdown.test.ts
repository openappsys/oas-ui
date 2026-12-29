import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import '@oas-ui/i18n' // 副作用：注册默认 zh-CN translator（内置文案断言依赖）
import { OASDropdown } from './index.js'
import { readShadowStyleText } from '@oas-ui/core/styles'
import { OASMenu } from '../menu/index.js' // side effect：确保 oas-menu 已注册
import { parseMenuChildLevel, menuChildLabel } from '../menu/oas-menu-item.js'
const ITEMS = JSON.stringify([
  { label: '编辑', value: 'edit' },
  { label: '删除', value: 'delete' },
])

const NESTED_ITEMS = JSON.stringify([
  {
    label: '文件',
    value: 'file',
    children: [
      {
        label: '新建',
        value: 'new',
        children: [
          { label: '文件', value: 'new-file' },
          { label: '窗口', value: 'new-window' },
        ],
      },
      { label: '打开', value: 'open' },
    ],
  },
  { label: '编辑', value: 'edit' },
])

function mount(attrs: Record<string, string> = {}): OASDropdown {
  const el = new OASDropdown()
  el.setAttribute('portal', 'off')
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  if (!attrs.items) el.setAttribute('items', ITEMS)
  el.innerHTML = `<button>操作</button>`
  document.body.appendChild(el)
  return el
}

/** 真实计时器等待（退场动画/防抖延时依赖） */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** 浮层锚点容器（fixed 定位，承载内层 oas-menu） */
function anchorEl(el: OASDropdown): HTMLElement {
  return el.shadowRoot!.querySelector('.menu-anchor')!
}

/** 内层 oas-menu 的影子根（menu 可能随 anchor 被 portal 到 body 级宿主——双位置解析） */
function innerMenuRoot(el: OASDropdown): ShadowRoot {
  const menu =
    (el.shadowRoot!.querySelector('oas-menu') as OASMenu | null) ??
    (document.querySelector('.oas-portal-dropdown')?.shadowRoot?.querySelector('oas-menu') as OASMenu | null)
  return menu!.shadowRoot!
}

describe('OASDropdown', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('open 时显示浮层菜单（内层 oas-menu 渲染 items）', async () => {
    const el = mount({ open: '' })
    await Promise.resolve()
    expect(anchorEl(el).hasAttribute('hidden')).toBe(false)
    expect(innerMenuRoot(el).querySelectorAll('[part="item"]').length).toBe(2)
  })

  it('点击触发切换 open', () => {
    const el = mount()
    ;(el.querySelector('button') as HTMLElement).click()
    expect(anchorEl(el).hasAttribute('hidden')).toBe(false)
  })

  it('选择菜单项派发 oas-select 并关闭', async () => {
    const el = mount({ open: '' })
    await Promise.resolve()
    let detail: unknown
    el.addEventListener('oas-select', (e: Event) => (detail = (e as CustomEvent).detail))
    ;(innerMenuRoot(el).querySelector('[part="item"]') as HTMLElement).click()
    expect(detail).toEqual({ value: 'edit' })
    expect(el.hasAttribute('open')).toBe(false)
    // 退场动画（fade/scale）结束后落 hidden
    await sleep(220)
    expect(anchorEl(el).hasAttribute('hidden')).toBe(true)
  })

  it('多级子菜单：hover 级联展开内层菜单子菜单，选中叶子项派发 select', async () => {
    const el = mount({ open: '', items: NESTED_ITEMS })
    await Promise.resolve()
    let detail: unknown
    el.addEventListener('oas-select', (e: Event) => (detail = (e as CustomEvent).detail))
    const root = innerMenuRoot(el)
    const file = root.querySelector<HTMLElement>('[part="item"][data-value="file"]')!
    file.dispatchEvent(new MouseEvent('mouseenter'))
    const newItem = root.querySelector<HTMLElement>('[part="item"][data-value="new"]')!
    newItem.dispatchEvent(new MouseEvent('mouseenter'))
    const windowItem = root.querySelector<HTMLElement>('[part="item"][data-value="new-window"]')!
    windowItem.click()
    expect(detail).toEqual({ value: 'new-window' })
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('关闭后重开：不残留级联子菜单展开态', async () => {
    const el = mount({ open: '', items: NESTED_ITEMS })
    await Promise.resolve()
    const root = innerMenuRoot(el)
    root.querySelector<HTMLElement>('[part="item"][data-value="file"]')!.dispatchEvent(new MouseEvent('mouseenter'))
    expect(root.querySelectorAll('.item.open').length, '仅 file 父项展开').toBe(1)
    // 外部点击关闭 → 重开：级联展开态应清空
    document.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(el.hasAttribute('open')).toBe(false)
    el.setAttribute('open', '')
    await Promise.resolve()
    expect(root.querySelectorAll('.item.open').length).toBe(0)
  })
})

// —— P1 补缺：下拉按钮（split 模式）——
// 主按钮 + 拆分箭头按钮：点箭头开菜单，主按钮点击派发 oas-action。

describe('OASDropdown split 下拉按钮', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function arrowBtn(el: OASDropdown): HTMLButtonElement {
    return el.shadowRoot!.querySelector<HTMLButtonElement>('.arrow-btn')!
  }

  it('split 属性列入 observedAttributes', () => {
    expect(OASDropdown.observedAttributes).toContain('split')
  })

  it('渲染箭头按钮；非 split 时隐藏（display:none）', () => {
    const plain = mount()
    const arrow = arrowBtn(plain)
    expect(arrow.getAttribute('aria-haspopup')).toBe('menu')
    const css = readShadowStyleText(plain.shadowRoot!)
    expect(css).toMatch(/:host\(:not\(\[split\]\)\)\s*\.arrow-btn\s*\{[^}]*display:\s*none/)
    const split = mount({ split: '' })
    expect(split.hasAttribute('split')).toBe(true)
  })

  it('split：点主按钮派发 oas-action 且不打开菜单', () => {
    const el = mount({ split: '' })
    let detail: unknown
    el.addEventListener('oas-action', (e: Event) => (detail = (e as CustomEvent).detail))
    ;(el.querySelector('button') as HTMLElement).click()
    expect(detail).toBeDefined()
    expect(el.hasAttribute('open')).toBe(false)
    expect(anchorEl(el).hasAttribute('hidden')).toBe(true)
  })

  it('split：点箭头按钮切换菜单', async () => {
    const el = mount({ split: '' })
    arrowBtn(el).click()
    expect(el.hasAttribute('open')).toBe(true)
    expect(anchorEl(el).hasAttribute('hidden')).toBe(false)
    arrowBtn(el).click()
    expect(el.hasAttribute('open')).toBe(false)
    await sleep(220)
    expect(anchorEl(el).hasAttribute('hidden')).toBe(true)
  })

  it('箭头按钮 aria-expanded 随 open 同步，aria-label 走 locale', () => {
    const el = mount({ split: '' })
    expect(arrowBtn(el).getAttribute('aria-expanded')).toBe('false')
    expect(arrowBtn(el).getAttribute('aria-label')).toBe('打开菜单')
    arrowBtn(el).click()
    expect(arrowBtn(el).getAttribute('aria-expanded')).toBe('true')
  })

  it('split：选择菜单项派发 oas-select 并关闭', async () => {
    const el = mount({ split: '' })
    arrowBtn(el).click()
    await Promise.resolve()
    let detail: unknown
    el.addEventListener('oas-select', (e: Event) => (detail = (e as CustomEvent).detail))
    ;(innerMenuRoot(el).querySelector('[part="item"]') as HTMLElement).click()
    expect(detail).toEqual({ value: 'edit' })
    expect(el.hasAttribute('open')).toBe(false)
    await sleep(220)
    expect(anchorEl(el).hasAttribute('hidden')).toBe(true)
  })

  it('split：打开菜单后点主按钮不开不关，点箭头关闭', async () => {
    const el = mount({ split: '' })
    arrowBtn(el).click()
    expect(el.hasAttribute('open')).toBe(true)
    ;(el.querySelector('button') as HTMLElement).click()
    expect(el.hasAttribute('open')).toBe(true)
    arrowBtn(el).click()
    expect(el.hasAttribute('open')).toBe(false)
    await sleep(220)
    expect(anchorEl(el).hasAttribute('hidden')).toBe(true)
  })

  it('非 split：主按钮点击仍是切换菜单（原行为不变）', () => {
    const el = mount()
    ;(el.querySelector('button') as HTMLElement).click()
    expect(el.hasAttribute('open')).toBe(true)
  })

  it('拆分箭头按钮 part=split-arrow（与浮层箭头 part=arrow 区分，避免 ::part(arrow) 一选二）', () => {
    const el = mount({ split: '' })
    expect(arrowBtn(el).getAttribute('part')).toBe('split-arrow')
  })
})

// —— P2 补缺：箭头——
// 面板带指向触发元素的箭头（默认显示）：`arrow="false"` 隐藏；箭头默认恒对准触发器中心投影
// 并按面板安全边距夹取（`arrow-point-at-center` 为兼容保留属性，设与不设行为一致）；
// `auto-adjust-overflow="false"` 关闭视口翻转。

describe('OASDropdown 箭头（arrow）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function arrowOf(el: OASDropdown): HTMLElement {
    return el.shadowRoot!.querySelector<HTMLElement>('[data-popper-arrow]')!
  }

  /** happy-dom 无布局引擎：stub 元素矩形，让定位拿到确定性尺寸 */
  function stubRect(el: Element, r: { left: number; top: number; width: number; height: number }): void {
    ;(el as HTMLElement).getBoundingClientRect = () =>
      ({
        x: r.left,
        y: r.top,
        width: r.width,
        height: r.height,
        left: r.left,
        top: r.top,
        right: r.left + r.width,
        bottom: r.top + r.height,
        toJSON: () => ({}),
      }) as DOMRect
  }

  /** 固定视口尺寸（翻转断言依赖确定性的 viewport） */
  function setViewport(w: number, h: number): void {
    Object.defineProperty(window, 'innerWidth', { value: w, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: h, configurable: true })
  }

  /** 组装：mount 后 stub 触发按钮/面板矩形与视口，再 setAttribute open 触发定位（中段坐标四向均不翻转） */
  function mountOpen(attrs: Record<string, string>): OASDropdown {
    const el = mount(attrs)
    stubRect(el.querySelector('button')!, { left: 400, top: 300, width: 80, height: 32 })
    stubRect(anchorEl(el), { left: 350, top: 332, width: 200, height: 100 })
    setViewport(1280, 800)
    el.setAttribute('open', '')
    return el
  }

  type RectInit = { left: number; top: number; width: number; height: number }

  /**
   * 按给定触发器/面板矩形与视口挂载并打开；面板桩矩形必须与 position() 实算 style.left/top
   * 完全一致（computePosition 落点），防止桩几何与组件真实定位脱节
   */
  function mountArrowAt(
    attrs: Record<string, string>,
    anchorRect: RectInit,
    panelRect: RectInit,
    beforeOpen?: (el: OASDropdown) => void,
  ): OASDropdown {
    setViewport(1280, 800)
    const el = mount(attrs)
    stubRect(el.querySelector('button')!, anchorRect)
    stubRect(anchorEl(el), panelRect)
    beforeOpen?.(el)
    el.setAttribute('open', '')
    expect(anchorEl(el).style.left).toBe(`${panelRect.left}px`)
    expect(anchorEl(el).style.top).toBe(`${panelRect.top}px`)
    return el
  }

  function arrowX(el: OASDropdown): string {
    return arrowOf(el).style.getPropertyValue('--arrow-x')
  }

  function arrowY(el: OASDropdown): string {
    return arrowOf(el).style.getPropertyValue('--arrow-y')
  }

  it('箭头元素存在：part=arrow + data-popper-arrow + aria-hidden，不破坏菜单渲染', async () => {
    const el = mount({ open: '' })
    await Promise.resolve()
    const arrow = arrowOf(el)
    expect(arrow.getAttribute('part')).toBe('arrow')
    expect(arrow.getAttribute('aria-hidden')).toBe('true')
    // 菜单项照常渲染（箭头骨架不破坏内层 oas-menu 内容）
    expect(innerMenuRoot(el).querySelectorAll('[part="item"]').length).toBe(2)
  })

  it('新增属性列入 observedAttributes', () => {
    expect(OASDropdown.observedAttributes).toEqual(
      expect.arrayContaining(['arrow', 'arrow-point-at-center', 'auto-adjust-overflow']),
    )
  })

  it('open 后面板写 data-placement，箭头按 4 向 placement 落边（外露边框对与面板描边衔接）', () => {
    const cases = {
      bottom: { edge: 'top', borders: ['border-top-width', 'border-left-width'] },
      top: { edge: 'bottom', borders: ['border-right-width', 'border-bottom-width'] },
      left: { edge: 'right', borders: ['border-top-width', 'border-right-width'] },
      right: { edge: 'left', borders: ['border-left-width', 'border-bottom-width'] },
    } as const
    for (const p of ['top', 'bottom', 'left', 'right'] as const) {
      const el = mountOpen({ placement: p })
      const panel = anchorEl(el)
      expect(panel.getAttribute('data-placement')).toBe(p)
      const arrow = arrowOf(el)
      // 悬空边半值外探：happy-dom 对 calc(var()/…) 不求最终数值（真实浏览器得 -6px，e2e 验证），
      // 锁「token 回退 12px 后按 /-2 求半值」的表达式形态
      expect(window.getComputedStyle(arrow).getPropertyValue(cases[p].edge)).toBe('calc(12px / -2)')
      // 边框对：var 颜色 happy-dom 不解析，锁样式规则文本（left/right 曾把外露边框对写反）
      // 12 向 placement（bottom-start 等）使 data-placement 带对齐后缀，箭头落边规则用前缀匹配
      const styleText = readShadowStyleText(el.shadowRoot!)
      const block = styleText.split(`.menu-anchor[data-placement^='${p}'] .arrow {`)[1]!.split('}')[0]!
      for (const prop of ['top', 'right', 'bottom', 'left']) {
        const expectBorder = (cases[p].borders as readonly string[]).includes(`border-${prop}-width`)
        const hasBorder = block.includes(`border-${prop}: 1px solid var(--oas-color-border)`)
        expect(hasBorder, `placement=${p} border-${prop} 应${expectBorder ? '' : '不'}出现在箭头规则中`).toBe(
          expectBorder,
        )
      }
    }
  })

  it('arrow="false" 隐藏箭头（hidden 属性驱动，骨架保留）', () => {
    const hidden = mount({ open: '', arrow: 'false' })
    expect(arrowOf(hidden).hasAttribute('hidden')).toBe(true)
    expect(arrowOf(hidden).getAttribute('part'), '骨架保留（DSD 快照结构稳定）').toBe('arrow')
    const shown = mount({ open: '' })
    expect(arrowOf(shown).hasAttribute('hidden')).toBe(false)
  })

  it('默认（不设 arrow-point-at-center）bottom-end 窄触发器 + 宽面板：箭头跟随触发器中心投影而非面板居中', () => {
    // 触发器 [400, 448] 中心 424；bottom-end 面板右缘对齐 448、宽 200 → left=248、面板中心 348
    const el = mountArrowAt(
      { placement: 'bottom-end' },
      { left: 400, top: 300, width: 48, height: 32 },
      { left: 248, top: 340, width: 200, height: 100 },
    )
    expect(anchorEl(el).getAttribute('data-placement')).toBe('bottom-end')
    // --arrow-x = 424 - 248 - 6 = 170；CSS 居中偏移为 200/2 - 6 = 94
    expect(arrowX(el)).toBe('170px')
    expect(arrowY(el)).toBe('')
    const offset = Number.parseFloat(arrowX(el))
    const arrowCenterX = 248 + offset + 12 / 2
    expect(Math.abs(arrowCenterX - 424)).toBeLessThanOrEqual(0.5)
    expect(Math.abs(offset - 94)).toBeGreaterThan(10)
  })

  it('默认居中 bottom 未被视口夹取（锚点中心与面板中心重合）：不写内联偏移，走 CSS 居中兜底', () => {
    // 触发器 [400, 480] 中心 440，面板 [340, 540] 中心同为 440 → 计算偏移 94 与 CSS calc(50% - 6px) 一致
    const el = mountArrowAt(
      { placement: 'bottom' },
      { left: 400, top: 300, width: 80, height: 32 },
      { left: 340, top: 340, width: 200, height: 100 },
    )
    expect(anchorEl(el).getAttribute('data-placement')).toBe('bottom')
    expect(arrowX(el)).toBe('')
    expect(arrowY(el)).toBe('')
    const styleText = readShadowStyleText(el.shadowRoot!)
    expect(styleText).toContain('left: var(--arrow-x, calc(50% - var(--oas-dropdown-arrow-width, 12px) / 2))')

    // 先处于非居中偏移态，再回到中心重合态：旧内联偏移必须被清掉（DOM 干净守卫）
    // bottom-end 实算 left = 400 + 80 - 200 = 280（桩同步为 280），x = 440 - 280 - 6 = 154
    stubRect(anchorEl(el), { left: 280, top: 340, width: 200, height: 100 })
    el.setAttribute('placement', 'bottom-end')
    expect(anchorEl(el).style.left).toBe('280px')
    expect(anchorEl(el).style.top).toBe('340px')
    expect(arrowX(el)).toBe('154px')
    stubRect(anchorEl(el), { left: 340, top: 340, width: 200, height: 100 })
    el.setAttribute('placement', 'bottom')
    expect(anchorEl(el).style.left).toBe('340px')
    expect(arrowX(el)).toBe('')
    expect(arrowY(el)).toBe('')
  })

  it('默认居中 bottom 被视口右缘挤偏：箭头内联偏移跟住触发器中心（不随面板停在偏移后的中心）', () => {
    // 触发器 [1192, 1240] 中心 1216；bottom 面板宽 200 理想 left=1116 超视口 → 被夹取到 1280-200-4=1076（面板中心 1176）
    const el = mountArrowAt(
      { placement: 'bottom' },
      { left: 1192, top: 300, width: 48, height: 32 },
      { left: 1076, top: 340, width: 200, height: 100 },
    )
    expect(anchorEl(el).getAttribute('data-placement')).toBe('bottom')
    expect(anchorEl(el).style.left).toBe('1076px')
    // x = clamp(1216 - 1076 - 6, 180) = 134（CSS 居中为 94，差 40 > 0.5 必须写内联）
    expect(arrowX(el)).toBe('134px')
    const arrowCenterX = 1076 + Number.parseFloat(arrowX(el)) + 6
    expect(Math.abs(arrowCenterX - 1216)).toBeLessThanOrEqual(0.5)
    expect(Math.abs(arrowCenterX - 1176)).toBeGreaterThan(10)
  })

  it('面板边缘安全夹取边界：投影超出窄面板时偏移夹在 [ARROW_PAD, panelWidth - ARROW_PAD - arrowW] 内', () => {
    // 面板宽 120、arrowW=12 → 合法区间 [8, 100]，CSS 居中为 54。
    // 左夹取：触发器 [0, 16] 中心 8，面板理想 left = 8-60 = -52 被视口左缘夹到 4（面板中心 64）→ x = clamp(8-4-6, 100) = 8
    const leftEl = mountArrowAt(
      { placement: 'bottom' },
      { left: 0, top: 300, width: 16, height: 32 },
      { left: 4, top: 340, width: 120, height: 100 },
    )
    expect(anchorEl(leftEl).getAttribute('data-placement')).toBe('bottom')
    expect(arrowX(leftEl)).toBe('8px')
    expect(Number.parseFloat(arrowX(leftEl))).toBeGreaterThanOrEqual(8)
    expect(Number.parseFloat(arrowX(leftEl))).toBeLessThanOrEqual(100)
    expect(Math.abs(Number.parseFloat(arrowX(leftEl)) - 54)).toBeGreaterThan(10)
    document.body.innerHTML = ''

    // 右夹取：触发器 [1264, 1280] 中心 1272，面板理想 left = 1272-60 = 1212 被视口右缘夹到 1280-120-4 = 1156 → x = clamp(110, 100) = 100
    const rightEl = mountArrowAt(
      { placement: 'bottom' },
      { left: 1264, top: 300, width: 16, height: 32 },
      { left: 1156, top: 340, width: 120, height: 100 },
    )
    expect(anchorEl(rightEl).getAttribute('data-placement')).toBe('bottom')
    expect(arrowX(rightEl)).toBe('100px')
    expect(Number.parseFloat(arrowX(rightEl))).toBeGreaterThanOrEqual(8)
    expect(Number.parseFloat(arrowX(rightEl))).toBeLessThanOrEqual(100)
    expect(Math.abs(Number.parseFloat(arrowX(rightEl)) - 54)).toBeGreaterThan(10)
  })

  it('极窄面板（panelWidth < 2*ARROW_PAD + arrowW）夹取上界小于下界时偏移仍收敛为确定性有限值、不产生 NaN', () => {
    // 面板宽 20 → 上界 max = 20 - 8 - 12 = 0 < 下界 8；触发器中心 8 使理想面板 left = 8-10 = -2 被视口左缘夹到 4
    // x = Math.max(8, Math.min(8-4-6, 0)) = Math.max(8, -2) = 8（CSS 居中为 4，差 4 > 0.5 写内联）；
    // 该超窄几何下菱形外角会略越出面板右缘，此处锁定的是偏移值确定性而非外角不出界。
    const el = mountArrowAt(
      { placement: 'bottom' },
      { left: 0, top: 300, width: 16, height: 32 },
      { left: 4, top: 340, width: 20, height: 100 },
    )
    expect(anchorEl(el).getAttribute('data-placement')).toBe('bottom')
    expect(arrowX(el)).toBe('8px')
    expect(arrowX(el).includes('NaN')).toBe(false)
    expect(Number.isFinite(Number.parseFloat(arrowX(el)))).toBe(true)
    expect(arrowY(el)).toBe('')
  })

  it('箭头尺寸与夹取边界读取 --oas-dropdown-arrow-width token（不读旋转后 getBoundingClientRect）', () => {
    // 右夹取几何：触发器中心 1272，面板宽 120 被夹到 left=1156；arrowW=20 在首次 positionArrow 即生效
    const el = mountArrowAt(
      { placement: 'bottom' },
      { left: 1264, top: 300, width: 16, height: 32 },
      { left: 1156, top: 340, width: 120, height: 100 },
      (node) => node.style.setProperty('--oas-dropdown-arrow-width', '20px'),
    )
    // arrowW=20 → max = 120 - 8 - 20 = 92，x = clamp(1272 - 1156 - 10 = 106, 92) = 92（默认 12px 时为 100）
    expect(anchorEl(el).style.left).toBe('1156px')
    expect(arrowX(el)).toBe('92px')
    expect(arrowY(el)).toBe('')
  })

  it('arrow-point-at-center 有/无在同一非居中几何下产生完全相同的偏移（兼容保留属性）', () => {
    const el = mountArrowAt(
      { placement: 'bottom-end' },
      { left: 400, top: 300, width: 48, height: 32 },
      { left: 248, top: 340, width: 200, height: 100 },
    )
    const withoutAttr = arrowX(el)
    expect(withoutAttr).toBe('170px')
    el.setAttribute('arrow-point-at-center', '')
    expect(arrowX(el)).toBe(withoutAttr)
    el.setAttribute('arrow-point-at-center', 'true')
    expect(arrowX(el)).toBe(withoutAttr)
    el.removeAttribute('arrow-point-at-center')
    expect(arrowX(el)).toBe(withoutAttr)
  })

  it('arrow="false" 隐藏箭头并清空已写入的 --arrow-x / --arrow-y；重新开启后恢复', () => {
    const el = mountArrowAt(
      { placement: 'bottom-end' },
      { left: 400, top: 300, width: 48, height: 32 },
      { left: 248, top: 340, width: 200, height: 100 },
    )
    expect(arrowX(el)).toBe('170px')
    el.setAttribute('arrow', 'false')
    expect(arrowOf(el).hasAttribute('hidden')).toBe(true)
    expect(arrowX(el)).toBe('')
    expect(arrowY(el)).toBe('')

    el.setAttribute('arrow', 'true')
    expect(arrowOf(el).hasAttribute('hidden')).toBe(false)
    expect(arrowX(el)).toBe('170px')

    // 竖直轴（left 基向 --arrow-y）在 arrow="false" 时同样清空
    // left-start 实算 left = 400 - 160 - 8 = 232、top = 300（触发器中心 Y=316 → y = 316-300-6 = 10）
    stubRect(anchorEl(el), { left: 232, top: 300, width: 160, height: 200 })
    el.setAttribute('placement', 'left-start')
    expect(anchorEl(el).style.left).toBe('232px')
    expect(anchorEl(el).style.top).toBe('300px')
    expect(arrowY(el)).toBe('10px')
    expect(arrowX(el)).toBe('')
    el.setAttribute('arrow', 'false')
    expect(arrowOf(el).hasAttribute('hidden')).toBe(true)
    expect(arrowX(el)).toBe('')
    expect(arrowY(el)).toBe('')
  })

  it('主轴切换清理另一轴内联偏移：left-start 写 --arrow-y → bottom-end 写 --arrow-x 且 --arrow-y 清空', () => {
    // 触发器中心 (624, 316)：left-start 面板 [432, 592]×[300, 500] → y = 316 - 300 - 6 = 10（CSS 居中 y=94）
    const el = mountArrowAt(
      { placement: 'left-start' },
      { left: 600, top: 300, width: 48, height: 32 },
      { left: 432, top: 300, width: 160, height: 200 },
    )
    expect(anchorEl(el).getAttribute('data-placement')).toBe('left-start')
    expect(arrowY(el)).toBe('10px')
    expect(arrowX(el)).toBe('')

    // 切 bottom-end：面板右缘贴触发器右缘 648、宽 160 → left=488，x = 624 - 488 - 6 = 130
    stubRect(anchorEl(el), { left: 488, top: 340, width: 160, height: 100 })
    el.setAttribute('placement', 'bottom-end')
    expect(anchorEl(el).style.left).toBe('488px')
    expect(anchorEl(el).style.top).toBe('340px')
    expect(anchorEl(el).getAttribute('data-placement')).toBe('bottom-end')
    expect(arrowX(el)).toBe('130px')
    expect(arrowY(el)).toBe('')
  })

  it('12 向按基向选交叉轴：top-start 用 --arrow-x 指水平中心，left-end 用 --arrow-y 指垂直中心', () => {
    // top-start：基向 top → 水平交叉轴；触发器中心 X=524、面板 left=500 → x = 524-500-6 = 18
    const topEl = mountArrowAt(
      { placement: 'top-start' },
      { left: 500, top: 400, width: 48, height: 32 },
      { left: 500, top: 292, width: 200, height: 100 },
    )
    expect(anchorEl(topEl).getAttribute('data-placement')).toBe('top-start')
    expect(arrowX(topEl)).toBe('18px')
    expect(arrowY(topEl)).toBe('')
    expect(Math.abs(500 + Number.parseFloat(arrowX(topEl)) + 6 - 524)).toBeLessThanOrEqual(0.5)
    document.body.innerHTML = ''

    // left-end：基向 left → 竖直交叉轴；面板 top = 432 - 200 = 232，触发器中心 Y=416 → y = 416-232-6 = 178
    const leftEl = mountArrowAt(
      { placement: 'left-end' },
      { left: 600, top: 400, width: 48, height: 32 },
      { left: 472, top: 232, width: 120, height: 200 },
    )
    expect(anchorEl(leftEl).getAttribute('data-placement')).toBe('left-end')
    expect(arrowY(leftEl)).toBe('178px')
    expect(arrowX(leftEl)).toBe('')
    expect(Math.abs(232 + Number.parseFloat(arrowY(leftEl)) + 6 - 416)).toBeLessThanOrEqual(0.5)
  })

  it('auto-adjust-overflow=false：视口不足不翻转（placement 严格保持请求值，可越出视口）', () => {
    const el = mount({ placement: 'top' })
    stubRect(el.querySelector('button')!, { left: 400, top: 0, width: 80, height: 32 })
    stubRect(anchorEl(el), { left: 350, top: 0, width: 200, height: 60 })
    setViewport(1280, 800)
    // 默认：贴视口顶 → 自动翻转到 bottom
    el.setAttribute('open', '')
    expect(anchorEl(el).getAttribute('data-placement')).toBe('bottom')
    el.removeAttribute('open')
    // auto-adjust-overflow=false：保持 top，位置 = 原始计算（不避让可越出视口）
    el.setAttribute('auto-adjust-overflow', 'false')
    el.setAttribute('open', '')
    expect(anchorEl(el).getAttribute('data-placement')).toBe('top')
    expect(anchorEl(el).style.top).toBe('-68px') // 0 - 60 - 8
  })
})

// —— 触发与定位增强（trigger / 12 向 placement / 事件 / 禁用 / 动画 / 滚动 / 偏移）——

describe('OASDropdown 触发方式（trigger）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('trigger / hover-delay / hover-hide-delay 列入 observedAttributes', () => {
    expect(OASDropdown.observedAttributes).toEqual(
      expect.arrayContaining(['trigger', 'hover-delay', 'hover-hide-delay']),
    )
  })

  it('trigger="hover"：悬停开、移出关（无 click 触发）', async () => {
    const el = mount({ trigger: 'hover', 'hover-delay': '0', 'hover-hide-delay': '0' })
    el.dispatchEvent(new MouseEvent('mouseenter'))
    await sleep(20)
    expect(el.hasAttribute('open')).toBe(true)
    expect(anchorEl(el).hasAttribute('hidden')).toBe(false)
    el.dispatchEvent(new MouseEvent('mouseleave'))
    await sleep(20)
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('hover 悬停到浮层面板不关闭（悬停区域 = 宿主 + 面板）', async () => {
    const el = mount({ trigger: 'hover', 'hover-delay': '0', 'hover-hide-delay': '0' })
    el.dispatchEvent(new MouseEvent('mouseenter'))
    await sleep(20)
    // 从宿主移入浮层面板：mouseleave 的 relatedTarget 在 shadow 内 → 不触发关闭
    el.dispatchEvent(new MouseEvent('mouseleave', { relatedTarget: anchorEl(el) }))
    await sleep(30)
    expect(el.hasAttribute('open')).toBe(true)
  })

  it('hover-delay / hover-hide-delay：开合防抖延时生效', async () => {
    const el = mount({ trigger: 'hover', 'hover-delay': '60', 'hover-hide-delay': '60' })
    el.dispatchEvent(new MouseEvent('mouseenter'))
    expect(el.hasAttribute('open')).toBe(false) // 开延时未到不开
    await sleep(90)
    expect(el.hasAttribute('open')).toBe(true)
    el.dispatchEvent(new MouseEvent('mouseleave'))
    expect(el.hasAttribute('open')).toBe(true) // 关延时未到仍开
    await sleep(90)
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('trigger="focus"：聚焦开、失焦（焦点移出宿主/面板）关', () => {
    const el = mount({ trigger: 'focus' })
    el.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    expect(el.hasAttribute('open')).toBe(true)
    el.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: document.body }))
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('trigger 多选 "click hover"：click 切换与 hover 开合共存', async () => {
    const el = mount({ trigger: 'click hover', 'hover-delay': '0', 'hover-hide-delay': '0' })
    ;(el.querySelector('button') as HTMLElement).click()
    expect(el.hasAttribute('open')).toBe(true)
    el.dispatchEvent(new MouseEvent('mouseleave'))
    await sleep(20)
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('trigger="hover"（无 click）：点击不切换', () => {
    const el = mount({ trigger: 'hover', 'hover-delay': '0' })
    ;(el.querySelector('button') as HTMLElement).click()
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('trigger="click focus"：鼠标点击由 click 接管，focusin 只响应键盘/程序化聚焦（不双开双关）', () => {
    const el = mount({ trigger: 'click focus' })
    const btn = el.querySelector('button') as HTMLElement
    // 真实鼠标点击序列：mousedown → focusin（被 click 触发接管，跳过 focus 打开）→ mouseup → click
    el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    el.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    expect(el.hasAttribute('open')).toBe(false) // focusin 不重复开
    btn.click()
    expect(el.hasAttribute('open')).toBe(true) // click 完成打开
    btn.click()
    expect(el.hasAttribute('open')).toBe(false) // 再点正常切换关闭
    // 键盘 Tab 聚焦（无 mousedown）：focusin 正常打开
    el.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    expect(el.hasAttribute('open')).toBe(true)
  })
})

describe('OASDropdown 12 向 placement', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function stubRect(el: Element, r: { left: number; top: number; width: number; height: number }): void {
    ;(el as HTMLElement).getBoundingClientRect = () =>
      ({
        x: r.left,
        y: r.top,
        width: r.width,
        height: r.height,
        left: r.left,
        top: r.top,
        right: r.left + r.width,
        bottom: r.top + r.height,
        toJSON: () => ({}),
      }) as DOMRect
  }

  function setViewport(w: number, h: number): void {
    Object.defineProperty(window, 'innerWidth', { value: w, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: h, configurable: true })
  }

  /** 中段坐标四向均不翻转的基准：锚点 {400,300,80,32}，面板 {350,332,200,100}，视口 1280x800 */
  function mountOpen(attrs: Record<string, string>): OASDropdown {
    const el = mount(attrs)
    stubRect(el.querySelector('button')!, { left: 400, top: 300, width: 80, height: 32 })
    stubRect(anchorEl(el), { left: 350, top: 332, width: 200, height: 100 })
    setViewport(1280, 800)
    el.setAttribute('open', '')
    return el
  }

  it('-start/-end 交叉轴对齐：bottom-start 左对齐（最常见形态）、bottom-end 右对齐', () => {
    const start = mountOpen({ placement: 'bottom-start' })
    expect(anchorEl(start).getAttribute('data-placement')).toBe('bottom-start')
    expect(anchorEl(start).style.top).toBe('340px') // 332 + 8
    expect(anchorEl(start).style.left).toBe('400px') // 面板左缘 = 锚点左缘
    const end = mountOpen({ placement: 'bottom-end' })
    expect(anchorEl(end).getAttribute('data-placement')).toBe('bottom-end')
    expect(anchorEl(end).style.left).toBe('280px') // 锚点右缘 480 - 面板宽 200
  })

  // RTL 回归：start/end 是逻辑语义（引擎按 direction 镜像），面板 -start 在 RTL 下必须
  // 右缘对齐触发器右缘；data-placement 取引擎返回值（与 date-picker 同口径）而非入参。
  // 曾现缺陷：交叉轴对齐用物理边覆写（RTL 仍左对齐）+ data-placement 回写入参 → 两种口径都错。
  it('RTL：bottom-start 镜像为右缘对齐（data-placement=bottom-end，与引擎返回一致）', () => {
    document.documentElement.setAttribute('dir', 'rtl')
    try {
      const el = mountOpen({ placement: 'bottom-start' })
      expect(anchorEl(el).getAttribute('data-placement')).toBe('bottom-end')
      expect(anchorEl(el).style.left).toBe('280px') // 锚点右缘 480 - 面板宽 200
    } finally {
      document.documentElement.removeAttribute('dir')
    }
  })

  it('RTL：bottom-end 镜像为左缘对齐（Logical start/end 双向）', () => {
    document.documentElement.setAttribute('dir', 'rtl')
    try {
      const el = mountOpen({ placement: 'bottom-end' })
      expect(anchorEl(el).getAttribute('data-placement')).toBe('bottom-start')
      expect(anchorEl(el).style.left).toBe('400px') // 锚点左缘
    } finally {
      document.documentElement.removeAttribute('dir')
    }
  })

  it('right-start：面板上缘对齐锚点上缘；top-end：下缘对齐', () => {
    const rs = mountOpen({ placement: 'right-start' })
    expect(anchorEl(rs).getAttribute('data-placement')).toBe('right-start')
    expect(anchorEl(rs).style.left).toBe('488px') // 480 + 8
    expect(anchorEl(rs).style.top).toBe('300px') // 面板上缘 = 锚点上缘
    const te = mountOpen({ placement: 'top-end' })
    expect(anchorEl(te).getAttribute('data-placement')).toBe('top-end')
    expect(anchorEl(te).style.top).toBe('192px') // 300 - 100 - 8
    expect(anchorEl(te).style.left).toBe('280px')
  })

  it('翻转保留对齐后缀：bottom-start 空间不足 → top-start（不再回落为无对齐 top）', () => {
    const el = mount({ placement: 'bottom-start' })
    stubRect(el.querySelector('button')!, { left: 400, top: 700, width: 80, height: 32 })
    stubRect(anchorEl(el), { left: 350, top: 732, width: 200, height: 100 })
    setViewport(1280, 800)
    el.setAttribute('open', '')
    expect(anchorEl(el).getAttribute('data-placement')).toBe('top-start')
    expect(anchorEl(el).style.top).toBe('592px') // 700 - 100 - 8
    expect(anchorEl(el).style.left).toBe('400px') // 对齐后缀在翻转后仍保留
  })

  it('对齐后再视口夹取：bottom-start 靠视口右缘不越界', () => {
    const el = mount({ placement: 'bottom-start' })
    stubRect(el.querySelector('button')!, { left: 1200, top: 300, width: 80, height: 32 })
    stubRect(anchorEl(el), { left: 350, top: 332, width: 200, height: 100 })
    setViewport(1280, 800)
    el.setAttribute('open', '')
    expect(anchorEl(el).style.left).toBe('1076px') // 1280 - 200 - 4
  })

  it('auto-adjust-overflow=false：bottom-start 严格保持不翻转不避让', () => {
    const el = mount({ placement: 'bottom-start', 'auto-adjust-overflow': 'false' })
    stubRect(el.querySelector('button')!, { left: 400, top: 700, width: 80, height: 32 })
    stubRect(anchorEl(el), { left: 350, top: 732, width: 200, height: 100 })
    setViewport(1280, 800)
    el.setAttribute('open', '')
    expect(anchorEl(el).getAttribute('data-placement')).toBe('bottom-start')
    expect(anchorEl(el).style.top).toBe('740px') // 732 + 8
  })

  it('12 向 placement 箭头仍按基向落边（data-placement 前缀匹配 + 默认锚点中心投影）', async () => {
    const el = mountOpen({ placement: 'bottom-start' })
    const arrow = el.shadowRoot!.querySelector<HTMLElement>('[data-popper-arrow]')!
    expect(window.getComputedStyle(arrow).getPropertyValue('top')).toBe('calc(12px / -2)')
    // happy-dom 的 stub 矩形不随 style.left 更新：把面板矩形同步为对齐落位（left=400）后
    // 重新定位（滚动触发），验证 12 向对齐下箭头投影仍指向锚点中心：440 - 400 - 6 = 34（arrowW/2 = 6）
    stubRect(anchorEl(el), { left: 400, top: 340, width: 200, height: 100 })
    window.dispatchEvent(new Event('scroll'))
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))
    expect(arrow.style.getPropertyValue('--arrow-x')).toBe('34px')
  })
})

describe('OASDropdown oas-open-change 事件', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('点击切换派发 oas-open-change（detail.open 布尔，开关各一次）', () => {
    const el = mount()
    const log: boolean[] = []
    el.addEventListener('oas-open-change', (e) => log.push((e as CustomEvent<{ open: boolean }>).detail.open))
    ;(el.querySelector('button') as HTMLElement).click()
    ;(el.querySelector('button') as HTMLElement).click()
    expect(log).toEqual([true, false])
  })

  it('受控回声抑制：宿主直接写 open 属性不派发（host 已知，避免双向绑定回环）', () => {
    const el = mount()
    const log: boolean[] = []
    el.addEventListener('oas-open-change', (e) => log.push((e as CustomEvent<{ open: boolean }>).detail.open))
    el.setAttribute('open', '')
    el.setAttribute('open', '') // 无状态迁移不派发
    el.removeAttribute('open')
    expect(log).toEqual([])
  })

  it('内部交互照常派发，宿主跟随写回属性不重复派发', () => {
    const el = mount()
    const log: boolean[] = []
    el.addEventListener('oas-open-change', (e) => log.push((e as CustomEvent<{ open: boolean }>).detail.open))
    ;(el.querySelector('button') as HTMLElement).click()
    expect(log, '点击打开派发一次').toEqual([true])
    // 受控宿主收到事件后把 open 属性写回：属性已是同值/或先移除，均不得回派
    el.removeAttribute('open')
    expect(log, '宿主跟随写回不回声').toEqual([true])
    ;(el.querySelector('button') as HTMLElement).click()
    expect(log, '继续交互仍派发').toEqual([true, true])
  })

  it('宿主写入后状态基线同步：随后内部关闭照常派发', () => {
    const el = mount()
    const log: boolean[] = []
    el.addEventListener('oas-open-change', (e) => log.push((e as CustomEvent<{ open: boolean }>).detail.open))
    el.setAttribute('open', '')
    expect(log, '宿主打开不回声').toEqual([])
    ;(el.querySelector('button') as HTMLElement).click() // 内部关闭（受控宿主已把状态置为打开）
    expect(log, '内部关闭派发 false').toEqual([false])
  })

  it('外点关闭仍派发 oas-open-change（内部写入不被抑制）', () => {
    const el = mount()
    const log: boolean[] = []
    el.addEventListener('oas-open-change', (e) => log.push((e as CustomEvent<{ open: boolean }>).detail.open))
    ;(el.querySelector('button') as HTMLElement).click()
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(log).toEqual([true, false])
  })

  it('初始 open 不派发（首帧无迁移，同 tooltip/popover）', () => {
    const el = mount({ open: '' })
    const log: boolean[] = []
    el.addEventListener('oas-open-change', (e) => log.push((e as CustomEvent<{ open: boolean }>).detail.open))
    el.removeAttribute('open')
    expect(log, '宿主移除 open 属性属受控写入，不回声').toEqual([])
  })

  it('选择菜单项关闭也派发 oas-open-change', async () => {
    const el = mount({ open: '' })
    await Promise.resolve()
    const log: boolean[] = []
    el.addEventListener('oas-open-change', (e) => log.push((e as CustomEvent<{ open: boolean }>).detail.open))
    ;(innerMenuRoot(el).querySelector('[part="item"]') as HTMLElement).click()
    expect(log).toEqual([false])
  })

  it('hover 触发开合同样派发 oas-open-change', async () => {
    const el = mount({ trigger: 'hover', 'hover-delay': '0', 'hover-hide-delay': '0' })
    const log: boolean[] = []
    el.addEventListener('oas-open-change', (e) => log.push((e as CustomEvent<{ open: boolean }>).detail.open))
    el.dispatchEvent(new MouseEvent('mouseenter'))
    await sleep(20)
    el.dispatchEvent(new MouseEvent('mouseleave'))
    await sleep(20)
    expect(log).toEqual([true, false])
  })
})

describe('OASDropdown disabled / hide-on-click / offset', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('disabled：click/hover/focus 触发均不响应', async () => {
    const el = mount({
      disabled: '',
      trigger: 'click hover focus',
      'hover-delay': '0',
      'hover-hide-delay': '0',
    })
    ;(el.querySelector('button') as HTMLElement).click()
    expect(el.hasAttribute('open')).toBe(false)
    el.dispatchEvent(new MouseEvent('mouseenter'))
    await sleep(20)
    expect(el.hasAttribute('open')).toBe(false)
    el.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('disabled：拆分箭头按钮 native disabled + 宿主 aria-disabled + 视觉降饱和规则', () => {
    const el = mount({ split: '', disabled: '' })
    const btn = el.shadowRoot!.querySelector<HTMLButtonElement>('.arrow-btn')!
    expect(btn.disabled).toBe(true)
    expect(el.getAttribute('aria-disabled')).toBe('true')
    const styleText = readShadowStyleText(el.shadowRoot!)
    expect(styleText).toMatch(/:host\(\[disabled\]\)\s*\{[^}]*opacity:\s*0\.6/)
  })

  it('hide-on-click="false"：选中菜单项不关闭（多选/勾选场景），value 仍更新', async () => {
    const el = mount({ open: '', 'hide-on-click': 'false' })
    await Promise.resolve()
    ;(innerMenuRoot(el).querySelector('[part="item"]') as HTMLElement).click()
    expect(el.getAttribute('value')).toBe('edit')
    expect(el.hasAttribute('open')).toBe(true)
    expect(anchorEl(el).hasAttribute('hidden')).toBe(false)
  })

  it('hide-on-click 默认 true：选中即关（行为回归）', async () => {
    const el = mount({ open: '' })
    await Promise.resolve()
    ;(innerMenuRoot(el).querySelector('[part="item"]') as HTMLElement).click()
    expect(el.hasAttribute('open')).toBe(false)
    await sleep(220)
    expect(anchorEl(el).hasAttribute('hidden')).toBe(true)
  })

  it('offset 偏移：面板与触发器间距可配（默认 8，offset=16 生效）', () => {
    const el = mount({ placement: 'bottom', 'auto-adjust-overflow': 'false', offset: '16' })
    ;(el.querySelector('button') as HTMLElement).getBoundingClientRect = () =>
      ({ left: 400, top: 300, width: 80, height: 32, right: 480, bottom: 332 }) as DOMRect
    ;(anchorEl(el) as HTMLElement).getBoundingClientRect = () =>
      ({ left: 350, top: 332, width: 200, height: 100, right: 550, bottom: 432 }) as DOMRect
    Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true })
    el.setAttribute('open', '')
    expect(anchorEl(el).style.top).toBe('348px') // 332 + 16
  })
})

describe('OASDropdown 开合动画与滚动重定位', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function stubRect(el: Element, r: { left: number; top: number; width: number; height: number }): void {
    ;(el as HTMLElement).getBoundingClientRect = () =>
      ({
        x: r.left,
        y: r.top,
        width: r.width,
        height: r.height,
        left: r.left,
        top: r.top,
        right: r.left + r.width,
        bottom: r.top + r.height,
        toJSON: () => ({}),
      }) as DOMRect
  }

  function setViewport(w: number, h: number): void {
    Object.defineProperty(window, 'innerWidth', { value: w, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: h, configurable: true })
  }

  function mountOpen(attrs: Record<string, string>): OASDropdown {
    const el = mount(attrs)
    stubRect(el.querySelector('button')!, { left: 400, top: 300, width: 80, height: 32 })
    stubRect(anchorEl(el), { left: 350, top: 332, width: 200, height: 100 })
    setViewport(1280, 800)
    el.setAttribute('open', '')
    return el
  }

  it('开合动画：入场/退场 keyframes + oas-closing 类 + transform-origin 变量 + 减少动效保护', () => {
    const styleText = readShadowStyleText(mount().shadowRoot!)
    expect(styleText).toContain('@keyframes oas-drop-in')
    expect(styleText).toContain('@keyframes oas-drop-out')
    expect(styleText).toContain('.menu-anchor.oas-closing oas-menu')
    expect(styleText).toMatch(/transform-origin:\s*var\(--oas-origin-x/)
    expect(styleText).toMatch(/@media \(prefers-reduced-motion: reduce\)/)
  })

  it('transform-origin 感知方向：bottom-start → 顶左（top left）、right-end → 左底', () => {
    const start = mountOpen({ placement: 'bottom-start' })
    const panel = anchorEl(start)
    expect(panel.style.getPropertyValue('--oas-origin-x')).toBe('left')
    expect(panel.style.getPropertyValue('--oas-origin-y')).toBe('top')
    const re = mountOpen({ placement: 'right-end' })
    const rePanel = anchorEl(re)
    expect(rePanel.style.getPropertyValue('--oas-origin-x')).toBe('left')
    expect(rePanel.style.getPropertyValue('--oas-origin-y')).toBe('bottom')
  })

  it('关闭播放退场动画后再落 hidden（oas-closing 类 + 延时隐藏）', async () => {
    const el = mount()
    const panel = anchorEl(el)
    ;(el.querySelector('button') as HTMLElement).click()
    expect(panel.hasAttribute('hidden')).toBe(false)
    ;(el.querySelector('button') as HTMLElement).click()
    expect(panel.classList.contains('oas-closing')).toBe(true)
    expect(panel.hasAttribute('hidden')).toBe(false) // 动画期间仍在屏
    await sleep(220)
    expect(panel.hasAttribute('hidden')).toBe(true)
    expect(panel.classList.contains('oas-closing')).toBe(false)
  })

  it('退场期间重开：取消隐藏、不残留 oas-closing 类', async () => {
    const el = mount()
    const panel = anchorEl(el)
    ;(el.querySelector('button') as HTMLElement).click()
    ;(el.querySelector('button') as HTMLElement).click() // 开始退场
    expect(panel.classList.contains('oas-closing')).toBe(true)
    ;(el.querySelector('button') as HTMLElement).click() // 重开
    expect(panel.classList.contains('oas-closing')).toBe(false)
    expect(panel.hasAttribute('hidden')).toBe(false)
    await sleep(220) // 旧退场定时器到点不应误关已重开的面板
    expect(panel.hasAttribute('hidden')).toBe(false)
    expect(el.hasAttribute('open')).toBe(true)
  })

  it('打开期间滚动：rAF 节流重算定位（fixed 与页面脱节的修复）', async () => {
    const el = mountOpen({ placement: 'bottom' })
    expect(anchorEl(el).style.top).toBe('340px') // 332 + 8
    // 模拟页面滚动：锚点随视口上移 50px
    stubRect(el.querySelector('button')!, { left: 400, top: 250, width: 80, height: 32 })
    window.dispatchEvent(new Event('scroll'))
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))
    expect(anchorEl(el).style.top).toBe('290px') // 282 + 8
  })

  it('close-on-scroll：滚动即关闭（fixed 脱节的兜底方案）', async () => {
    const el = mountOpen({ 'close-on-scroll': '' })
    expect(el.hasAttribute('open')).toBe(true)
    window.dispatchEvent(new Event('scroll'))
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('关闭后移除滚动监听（无孤儿）：再滚动不改变状态', async () => {
    const el = mountOpen({ placement: 'bottom' })
    el.removeAttribute('open')
    await sleep(220) // 退场动画结束落 hidden
    const before = anchorEl(el).style.top
    window.dispatchEvent(new Event('scroll'))
    await new Promise((resolve) => setTimeout(() => resolve(undefined), 20))
    expect(anchorEl(el).style.top).toBe(before)
    expect(el.hasAttribute('open')).toBe(false)
  })
})

// —— 子元素声明式通道（oas-dropdown-item / oas-dropdown-group / oas-dropdown-divider）——
// 与 menu 子元素通道同范式：items 属性显式设置时数据驱动优先，否则解析子元素收敛到同一渲染路径。
// 载体元素直接继承 menu 系数据载体（display:none + observedAttributes + render），宿主零重复实现。

/** 子元素通道挂载：light DOM 填触发按钮 + 数据载体（不设 items 属性） */
function mountDropdownChild(html: string, attrs: Record<string, string> = {}): OASDropdown {
  const el = document.createElement('oas-dropdown') as OASDropdown
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  // 遗留单测原位路径（portal 流由真浏览器 e2e 覆盖）
  el.setAttribute('portal', 'off')
  el.innerHTML = html
  document.body.appendChild(el)
  return el
}

describe('OASDropdown 子元素声明式通道', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('基础：普通项/分组/divider/嵌套子菜单混排解析渲染，点击选中事件 detail 与 items 通道一致', async () => {
    const el = mountDropdownChild(`
      <oas-button>操作</oas-button>
      <oas-dropdown-group label="导航">
        <oas-dropdown-item value="home">首页</oas-dropdown-item>
        <oas-dropdown-item value="about">关于</oas-dropdown-item>
      </oas-dropdown-group>
      <oas-dropdown-divider></oas-dropdown-divider>
      <oas-dropdown-item value="edit">编辑
        <oas-dropdown-item value="copy">复制</oas-dropdown-item>
        <oas-dropdown-item value="cut">剪切</oas-dropdown-item>
      </oas-dropdown-item>
    `)
    el.setAttribute('open', '')
    await Promise.resolve()
    const root = innerMenuRoot(el)
    // 分组标题 + 组内子项 + divider + 嵌套项（顶层 item = 首页/关于/编辑）
    expect(root.querySelector<HTMLElement>('[part="group"]')!.textContent).toBe('导航')
    const menuChildren = [...root.querySelector('.menu')!.children]
    expect(menuChildren.filter((c) => c.classList.contains('item')).length).toBe(3)
    expect(menuChildren.filter((c) => c.classList.contains('divider')).length).toBe(1)
    // 嵌套子菜单 hover 展开出子项（aria 语义与 items 通道一致）
    const edit = root.querySelector<HTMLElement>('[part="item"][data-value="edit"]')!
    expect(edit.getAttribute('role')).toBe('menuitem')
    edit.dispatchEvent(new MouseEvent('mouseenter'))
    expect(edit.getAttribute('aria-expanded')).toBe('true')
    expect(root.querySelectorAll('[part="item"][data-value="copy"]').length).toBe(1)
    // 点击选中事件 detail 与 items 通道一致（{ value } + 默认关闭）
    let detail: unknown
    el.addEventListener('oas-select', (e: Event) => (detail = (e as CustomEvent).detail))
    ;(root.querySelector('[part="item"][data-value="copy"]') as HTMLElement).click()
    expect(detail).toEqual({ value: 'copy' })
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('items 属性显式设置时优先（子元素被忽略）', async () => {
    const el = mountDropdownChild(
      `<oas-button>操作</oas-button><oas-dropdown-item value="home">首页</oas-dropdown-item>`,
      {
        items: JSON.stringify([
          { label: '数据项', value: 'data' },
          { label: '末项', value: 'last' },
        ]),
      },
    )
    el.setAttribute('open', '')
    await Promise.resolve()
    const labels = [...innerMenuRoot(el).querySelectorAll('[part="item"] .label')].map((l) => l.textContent)
    expect(labels).toEqual(['数据项', '末项'])
    expect(innerMenuRoot(el).querySelector('[data-value="home"]')).toBeNull()
  })

  it('属性映射：checkbox 勾选 / danger 红字 / href 链接项 / loading / disabled', async () => {
    const el = mountDropdownChild(`
      <oas-button>操作</oas-button>
      <oas-dropdown-item value="grid" kind="checkbox">网格线</oas-dropdown-item>
      <oas-dropdown-item value="del" danger>删除</oas-dropdown-item>
      <oas-dropdown-item value="docs" href="/guide" target="_blank" rel="noopener">文档</oas-dropdown-item>
      <oas-dropdown-item value="save" loading>加载中</oas-dropdown-item>
      <oas-dropdown-item value="off" disabled>禁用</oas-dropdown-item>
    `)
    el.setAttribute('open', '')
    await Promise.resolve()
    const root = innerMenuRoot(el)
    // checkbox：menuitemcheckbox + 方块勾选框
    const grid = root.querySelector<HTMLElement>('[part="item"][data-value="grid"]')!
    expect(grid.getAttribute('role')).toBe('menuitemcheckbox')
    expect(grid.querySelectorAll('.check--box').length).toBe(1)
    // danger 红字类
    expect(root.querySelector('[data-value="del"]')!.classList.contains('danger')).toBe(true)
    // href 链接项渲染为 <a>
    const docs = root.querySelector<HTMLAnchorElement>('[part="item"][data-value="docs"]')!
    expect(docs.tagName).toBe('A')
    expect(docs.getAttribute('href')).toBe('/guide')
    expect(docs.getAttribute('target')).toBe('_blank')
    expect(docs.getAttribute('rel')).toBe('noopener')
    // loading：spinner + aria-busy + 禁点
    const save = root.querySelector<HTMLElement>('[part="item"][data-value="save"]')!
    expect(save.classList.contains('loading')).toBe(true)
    expect(save.getAttribute('aria-busy')).toBe('true')
    expect(save.getAttribute('aria-disabled')).toBe('true')
    expect(save.querySelectorAll('.spin').length).toBe(1)
    // disabled 禁点
    const off = root.querySelector<HTMLElement>('[part="item"][data-value="off"]')!
    expect(off.getAttribute('aria-disabled')).toBe('true')
    // loading/disabled 点击不派发 select（oas-select 冒泡 composed，宿主收两次同值 detail——断言值而非计数）
    let detail: unknown
    el.addEventListener('oas-select', (e: Event) => (detail = (e as CustomEvent).detail))
    save.click()
    off.click()
    expect(detail).toBeUndefined()
    // checkbox 点击：派发 oas-select（detail 与 items 通道一致）+ 宿主 value 同步为 JSON 数组串形态（勾选集）
    grid.click()
    expect(detail).toMatchObject({ value: 'grid' })
    expect(el.getAttribute('value')).toBe('["grid"]')
  })

  it('前置媒体插槽（slot="leading"）：dropdown-item 声明头像类前置内容，渲染在 label 前（avatar 例）', async () => {
    const el = mountDropdownChild(`
      <oas-button>操作</oas-button>
      <oas-dropdown-item value="user">张三<template slot="leading"><span data-avatar>张</span></template></oas-dropdown-item>
      <oas-dropdown-item value="plain" icon="gear">纯图标</oas-dropdown-item>
    `)
    el.setAttribute('open', '')
    await Promise.resolve()
    const root = innerMenuRoot(el)
    const user = root.querySelector<HTMLElement>('[part="item"][data-value="user"]')!
    expect(user.querySelectorAll('.media [data-avatar]').length).toBe(1)
    expect(user.querySelector<HTMLElement>('.label')!.textContent).toBe('张三')
    const plain = root.querySelector<HTMLElement>('[part="item"][data-value="plain"]')!
    expect(plain.querySelectorAll('.icon').length).toBe(1)
    expect(plain.querySelector('.media')).toBeNull()
  })

  it('MutationObserver：运行时 append oas-dropdown-item 后菜单刷新出现新项', async () => {
    const el = mountDropdownChild(`
      <oas-button>操作</oas-button>
      <oas-dropdown-item value="home">首页</oas-dropdown-item>
    `)
    el.setAttribute('open', '')
    await Promise.resolve()
    expect(innerMenuRoot(el).querySelectorAll('[part="item"]').length).toBe(1)
    const item = document.createElement('oas-dropdown-item')
    item.setAttribute('value', 'about')
    item.textContent = '关于'
    el.appendChild(item)
    await new Promise((r) => setTimeout(r, 0))
    expect(innerMenuRoot(el).querySelectorAll('[part="item"]').length).toBe(2)
    expect(innerMenuRoot(el).querySelectorAll('[part="item"][data-value="about"]').length).toBe(1)
  })

  it('trigger click 开合不受影响（触发按钮仍为首子元素，载体不误当锚点）', async () => {
    const el = mountDropdownChild(`
      <button>操作</button>
      <oas-dropdown-item value="home">首页</oas-dropdown-item>
      <oas-dropdown-divider></oas-dropdown-divider>
    `)
    ;(el.querySelector('button') as HTMLElement).click()
    expect(el.hasAttribute('open')).toBe(true)
    await Promise.resolve()
    expect(innerMenuRoot(el).querySelectorAll('[part="item"][data-value="home"]').length).toBe(1)
    expect(innerMenuRoot(el).querySelectorAll('[part="divider"]').length).toBe(1)
    ;(el.querySelector('button') as HTMLElement).click()
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('placement 翻转不受影响（子元素通道数据同样走定位引擎）', () => {
    const el = mountDropdownChild(`<button>操作</button><oas-dropdown-item value="home">首页</oas-dropdown-item>`, {
      placement: 'bottom',
    })
    ;(el.querySelector('button') as HTMLElement).getBoundingClientRect = () =>
      ({ left: 400, top: 740, width: 80, height: 32, right: 480, bottom: 772 }) as DOMRect
    ;(anchorEl(el) as HTMLElement).getBoundingClientRect = () =>
      ({ left: 350, top: 0, width: 200, height: 60, right: 550, bottom: 60 }) as DOMRect
    Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true })
    el.setAttribute('open', '')
    // 底部空间不足（772+60+8 > 800）→ 翻转到 top
    expect(anchorEl(el).getAttribute('data-placement')).toBe('top')
  })
})

// ================= 触屏降级（P3 扩展）：coarse pointer 下 hover 回落 tap 切换 =================

describe('触屏降级（P3）：coarse pointer 下 trigger 含 hover 回落 tap 切换', () => {
  /** mock 触屏环境（pointer: coarse） */
  function mockCoarsePointer(): void {
    vi.spyOn(window, 'matchMedia').mockImplementation(() => ({ matches: true }) as MediaQueryList)
  }

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('coarse：hover 通道停用（mouseenter 不展开），点按锚点 tap 切换开/关', async () => {
    mockCoarsePointer()
    const el = mount({ trigger: 'hover', 'hover-delay': '0' })
    // hover 监听绑在宿主上（mouseenter 不冒泡，直接派发宿主）
    el.dispatchEvent(new MouseEvent('mouseenter'))
    await sleep(30)
    expect(el.hasAttribute('open'), '触屏下 hover 不得展开').toBe(false)
    // 点按开
    ;(el.querySelector('button') as HTMLElement).click()
    expect(el.hasAttribute('open')).toBe(true)
    // 再点按关
    ;(el.querySelector('button') as HTMLElement).click()
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('coarse：focusin 不打开（tap 会 focusin+click 连发，防"刚开即关"）', () => {
    mockCoarsePointer()
    const el = mount({ trigger: 'hover focus' })
    el.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('coarse：tap 展开后点按文档其他位置关闭（外点关闭，触屏无 hover-out 语义）', () => {
    mockCoarsePointer()
    const el = mount({ trigger: 'hover' })
    ;(el.querySelector('button') as HTMLElement).click()
    expect(el.hasAttribute('open')).toBe(true)
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('coarse：tap 切换仍派发 oas-open-change（受控闭环不变）', () => {
    mockCoarsePointer()
    const el = mount({ trigger: 'hover' })
    const detail: Array<{ open: boolean }> = []
    el.addEventListener('oas-open-change', (e: Event) => detail.push((e as CustomEvent).detail as { open: boolean }))
    ;(el.querySelector('button') as HTMLElement).click()
    expect(detail).toEqual([{ open: true }])
  })

  it('coarse：disabled 时点按不展开', () => {
    mockCoarsePointer()
    const el = mount({ trigger: 'hover', disabled: '' })
    ;(el.querySelector('button') as HTMLElement).click()
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('coarse：受控 open 属性显隐不受 tap 降级影响', async () => {
    mockCoarsePointer()
    const el = mount({ trigger: 'hover' })
    el.setAttribute('open', '')
    await Promise.resolve()
    expect(anchorEl(el).hasAttribute('hidden')).toBe(false)
    el.removeAttribute('open')
    await Promise.resolve()
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('fine pointer：hover 展开行为不受影响（回归保护）', async () => {
    const el = mount({ trigger: 'hover', 'hover-delay': '0' })
    el.dispatchEvent(new MouseEvent('mouseenter'))
    await sleep(30)
    expect(el.hasAttribute('open')).toBe(true)
  })
})

// ===== 能力缺口 P2：size / type 透传触发器 + max-height 面板限高 =====

describe('OASDropdown size / type / max-height（能力缺口 P2）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  /** 挂载 oas-button 触发器（未注册也能验证属性透传——透传只写属性，不依赖升级） */
  function mountWithButton(attrs: Record<string, string> = {}, buttonAttrs = ''): OASDropdown {
    const el = new OASDropdown()
    el.setAttribute('portal', 'off')
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    el.setAttribute('items', ITEMS)
    el.innerHTML = `<oas-button ${buttonAttrs}>操作</oas-button>`
    document.body.appendChild(el)
    return el
  }

  function triggerOf(el: OASDropdown): Element {
    return el.querySelector('oas-button')!
  }

  it('size 五档透传到触发器 oas-button（别名归一化转发）', () => {
    const el = mountWithButton({ size: 'large' })
    expect(triggerOf(el).getAttribute('size')).toBe('large')
    // sm/md/lg 别名等价归一化为全称（sm → small）
    el.setAttribute('size', 'sm')
    expect(triggerOf(el).getAttribute('size')).toBe('small')
  })

  it('size 非法值归一化回落 medium 并转发', () => {
    const el = mountWithButton({ size: 'huge' })
    expect(triggerOf(el).getAttribute('size')).toBe('medium')
  })

  it('type 透传到触发器；未设置的维度不改写触发器自身属性；移除后清除转发', () => {
    const el = mountWithButton({ type: 'primary' }, 'size="small"')
    const btn = triggerOf(el)
    expect(btn.getAttribute('type')).toBe('primary')
    // dropdown 未设置 size：触发器自身 size 保留不动
    expect(btn.getAttribute('size')).toBe('small')
    el.removeAttribute('type')
    expect(btn.hasAttribute('type')).toBe(false)
  })

  it('触发器非 oas-button 时不透传（native button 保持原样）', () => {
    const el = mount({ size: 'large', type: 'primary' })
    expect(el.querySelector('button')!.hasAttribute('size')).toBe(false)
    expect(el.querySelector('button')!.hasAttribute('type')).toBe(false)
  })

  it('max-height 转发内层 oas-menu（面板限高滚动，数字补 px 写 CSS 变量）', async () => {
    const el = mount({ open: '', 'max-height': '120' })
    await Promise.resolve()
    const menu = el.shadowRoot!.querySelector('oas-menu') as HTMLElement
    expect(menu.hasAttribute('max-height')).toBe(true)
    expect(menu.style.getPropertyValue('--oas-menu-max-height')).toBe('120px')
    el.removeAttribute('max-height')
    expect(menu.hasAttribute('max-height')).toBe(false)
  })
})

describe('OASDropdown reserve-width（触发器预留最宽选项，切值不抖）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function triggerBtn(el: OASDropdown): HTMLElement {
    return el.querySelector<HTMLElement>(':scope > button')!
  }

  it('设置后给触发元素写 min-width（px），移除属性恢复触发器原值', () => {
    const el = mount({ 'reserve-width': '' })
    const btn = triggerBtn(el)
    const w = btn.style.minWidth
    expect(w).toMatch(/^[\d.]+px$/)
    expect(Number.parseFloat(w), '选项「编辑/删除」最宽文本的预留宽度').toBe(72)
    // 移除属性 → 清除（无原值恢复为空）
    el.removeAttribute('reserve-width')
    expect(btn.style.minWidth).toBe('')
  })

  it('清除时恢复触发器自身原有的 inline min-width（不吞宿主样式）', () => {
    const el = new OASDropdown()
    el.setAttribute('portal', 'off')
    el.setAttribute('reserve-width', '')
    el.setAttribute('items', ITEMS)
    el.innerHTML = `<button style="min-width: 80px">操作</button>`
    document.body.appendChild(el)
    const btn = triggerBtn(el)
    // 组件接管期间覆盖为量测值
    expect(btn.style.minWidth).not.toBe('80px')
    el.removeAttribute('reserve-width')
    // 清除后恢复宿主原值
    expect(btn.style.minWidth).toBe('80px')
  })

  it('测最宽选项：选项变长后重测（items 属性变化触发）', () => {
    const el = mount({ 'reserve-width': '' })
    const btn = triggerBtn(el)
    const before = Number.parseFloat(btn.style.minWidth)
    el.setAttribute('items', JSON.stringify([{ label: '这是一个特别特别特别长的选项标签文本', value: 'long' }]))
    const after = Number.parseFloat(btn.style.minWidth)
    expect(after).toBeGreaterThan(before)
  })

  it('分组平铺项与顶层项都计入，divider 不计入', () => {
    const el = mount({
      'reserve-width': '',
      items: JSON.stringify([
        { type: 'group', label: '组', children: [{ label: '组内选项', value: 'g1' }] },
        { type: 'divider' },
        { label: '顶层', value: 'top' },
      ]),
    })
    expect(triggerBtn(el).style.minWidth).toMatch(/^[\d.]+px$/)
  })

  it('无 items（空菜单）时不写 min-width', () => {
    const el = new OASDropdown()
    el.setAttribute('portal', 'off')
    el.setAttribute('reserve-width', '')
    el.setAttribute('items', '[]')
    el.innerHTML = `<button>操作</button>`
    document.body.appendChild(el)
    expect(triggerBtn(el).style.minWidth).toBe('')
  })

  it('子元素通道（oas-dropdown-item）同样计入重测', () => {
    const el = new OASDropdown()
    el.setAttribute('portal', 'off')
    el.setAttribute('reserve-width', '')
    el.innerHTML = `<button>操作</button><oas-dropdown-item value="a">选项甲</oas-dropdown-item>`
    document.body.appendChild(el)
    expect(triggerBtn(el).style.minWidth).toMatch(/^[\d.]+px$/)
  })
})

// ===== 属性-方法撞名回归（observedAttributes 的 camelCase 与原型方法同名） =====
//
// 机制：宿主框架按 camelCase 做 property 桥接或用户 JS 写 `el.xxx = ...` 会在实例上
// 建自有属性遮蔽原型同名方法，组件内部 `this.xxx()` 随后抛 TypeError。
// 私有方法已改名（hoverDelay → hoverDelayMs）。
describe('OASDropdown 属性-方法撞名回归', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('property 写入 hoverDelay 后 hover 开关路径不抛错', async () => {
    const el = mount({ trigger: 'hover', 'hover-delay': '0', 'hover-hide-delay': '0' })
    ;(el as unknown as Record<string, unknown>).hoverDelay = 1
    expect(() => el.dispatchEvent(new MouseEvent('mouseenter'))).not.toThrow()
    await sleep(20)
    expect(el.hasAttribute('open')).toBe(true)
    expect(() => el.dispatchEvent(new MouseEvent('mouseleave'))).not.toThrow()
    await sleep(20)
    expect(el.hasAttribute('open')).toBe(false)
  })
  it('disconnect 解绑 coarse tap（SPA 重挂不叠加 pointerup）', () => {
    const el = mount()
    const anchor = el.querySelector('button')!
    const remove = vi.spyOn(anchor, 'removeEventListener')
    el.remove()
    expect(remove).toHaveBeenCalledWith('pointerup', expect.any(Function))
  })
})

// ===== 二次断连：全局监听幂等移除 =====
//
// 基类 onCleanup 首次 disconnect 执行后清空；重连后的 update() 会重新 addEventListener，
// 二次 disconnect 必须由组件自己再摘一次，否则 document/window 上残留已脱离的实例。
describe('OASDropdown 二次断连全局监听清理', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('重连后再断开：document click 与 window scroll/resize 监听被移除', () => {
    const el = mount({ open: '' })
    el.remove()
    document.body.appendChild(el) // 重连：update 重新挂载外点/滚动监听
    const docRemove = vi.spyOn(document, 'removeEventListener')
    const winRemove = vi.spyOn(window, 'removeEventListener')
    el.remove()
    expect(docRemove).toHaveBeenCalledWith('click', expect.any(Function), true)
    expect(winRemove).toHaveBeenCalledWith('scroll', expect.any(Function), expect.objectContaining({ capture: true }))
    expect(winRemove).toHaveBeenCalledWith('resize', expect.any(Function))
  })

  it('二次断开后 document click 不再关闭菜单（监听确实摘除）', () => {
    const el = mount({ open: '' })
    el.remove()
    document.body.appendChild(el)
    el.remove()
    document.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(el.hasAttribute('open'), '残留监听会移除 open').toBe(true)
  })
})

// ===== 触发器 ARIA + 键盘打开焦点（无障碍缺陷固化） =====

describe('OASDropdown 触发器语义与键盘焦点', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  /** 键盘打开后焦点所在元素：穿透两层 shadow（dropdown → oas-menu → .menu） */
  function activeMenuList(el: OASDropdown): HTMLElement | null {
    const menu = el.shadowRoot!.querySelector('oas-menu') as OASMenu
    const inner = menu?.shadowRoot?.activeElement as HTMLElement | null
    return inner
  }

  it('非 split 触发器同步 aria-haspopup=menu 与 aria-expanded', () => {
    const el = mount()
    const trigger = el.querySelector('button')!
    expect(trigger.getAttribute('aria-haspopup')).toBe('menu')
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    trigger.click()
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    trigger.click()
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
  })

  it('不覆盖宿主显式 aria-haspopup / aria-expanded', () => {
    const el = new OASDropdown()
    el.setAttribute('portal', 'off')
    el.setAttribute('items', ITEMS)
    el.innerHTML = `<button aria-haspopup="dialog" aria-expanded="false">操作</button>`
    document.body.appendChild(el)
    const trigger = el.querySelector('button')!
    el.setAttribute('open', '')
    expect(trigger.getAttribute('aria-haspopup'), '宿主显式属性不被改写').toBe('dialog')
    expect(trigger.getAttribute('aria-expanded'), '宿主显式 expanded 不被改写').toBe('false')
    el.removeAttribute('open')
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
  })

  it('打开后焦点进入菜单容器，方向键可高亮首项', async () => {
    const el = mount()
    ;(el.querySelector('button') as HTMLElement).click()
    await Promise.resolve()
    const list = activeMenuList(el)
    expect(list!.getAttribute('role'), '打开后焦点应进入内层菜单').toBe('menu')
    list!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }))
    const active = innerMenuRoot(el).querySelector<HTMLElement>('[part="item"].active')
    expect(active!.getAttribute('data-value'), 'ArrowDown 应高亮首项').toBe('edit')
  })

  it('Esc 关闭并把焦点还给触发器', async () => {
    const el = mount()
    const trigger = el.querySelector('button') as HTMLButtonElement
    trigger.click()
    await Promise.resolve()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
    expect(el.hasAttribute('open')).toBe(false)
    expect(el.shadowRoot!.activeElement === trigger || document.activeElement === trigger).toBe(true)
  })

  // C1 回归：焦点真实落在内层菜单上按 Esc，内层菜单无子菜单可收时零消费——
  // 事件冒泡到 document，由 dropdown 的共享 Esc 层关闭菜单并回焦触发器。
  // 此前内层菜单无条件 preventDefault 吞掉事件，dropdown 收不到 Esc 关不掉。
  it('焦点在内层菜单上按 Esc：菜单零消费，dropdown 层栈关闭并回焦触发器', async () => {
    const el = mount()
    const trigger = el.querySelector('button') as HTMLButtonElement
    trigger.click()
    await Promise.resolve()
    // 真实焦点落进内层菜单（dropdown 打开即聚焦 .menu ul）
    const list = innerMenuRoot(el).querySelector<HTMLElement>('.menu')!
    list.focus()
    expect(el.hasAttribute('open'), '前置：dropdown 开').toBe(true)
    // composed: true 对齐真实浏览器（KeyboardEvent 恒 composed）；happy-dom 缺省 false
    // 不跨 shadow 传播，补齐才能模拟「焦点在 shadow 内 → 冒泡到 document 层栈」的真实路径。
    // 内层菜单零消费的可观察结果 = 层栈收到未被内层消费的 Esc（若菜单 preventDefault，
    // 层栈见 defaultPrevented 即跳过，dropdown 不会关）→ dropdown 关闭且回焦触发器。
    const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, composed: true })
    list.dispatchEvent(e)
    expect(el.hasAttribute('open'), '外层 dropdown 共享 Esc 层关闭菜单（内层未吞 Esc）').toBe(false)
    expect(el.shadowRoot!.activeElement === trigger || document.activeElement === trigger).toBe(true)
  })

  it('hover 打开不抢焦点（悬停展开不移动键盘焦点）', async () => {
    const el = mount({ trigger: 'hover', 'hover-delay': '0' })
    const outside = document.createElement('button')
    document.body.appendChild(outside)
    outside.focus()
    el.dispatchEvent(new MouseEvent('mouseenter'))
    await sleep(20)
    expect(el.hasAttribute('open')).toBe(true)
    expect(document.activeElement).toBe(outside)
  })
})

// ===== dropdown 动作菜单语义修正（WCAG 4.1.2） =====
// 审计实抓：dropdown 的动作菜单（编辑/删除等命令项）曾缺省暴露为 menuitemradio +
// aria-checked=false——menuitemradio 只适用真正的选项组（单选互斥）；且 ul[role=menu]
// 的可访问名误用导航组件文案「导航」。契约：
// 1) 动作项（kind: "action"）→ role=menuitem、无 aria-checked、无勾选标记；
// 2) 选项项（缺省 radio）→ role=menuitemradio + aria-checked 如实（选中态打勾）；
// 3) 勾选项（kind: "checkbox"）→ role=menuitemcheckbox + aria-checked 如实；
// 4) 菜单可访问名 = 宿主 aria-label > 触发器可访问名（APG menu button：菜单由触发
//    按钮命名）> locale 缺省「打开菜单」；不再回落导航文案。
describe('OASDropdown ARIA 语义（动作项 menuitem / 选项组 menuitemradio / 菜单可访问名）', () => {
  /** 内层 ul[role=menu]（两层 shadow：dropdown.shadowRoot → oas-menu.shadowRoot） */
  function menuList(el: OASDropdown): HTMLElement {
    return innerMenuRoot(el).querySelector('.menu')!
  }

  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('动作项（kind: "action"）：role=menuitem、无 aria-checked、无勾选标记', async () => {
    const el = mount({
      open: '',
      items: JSON.stringify([
        { label: '编辑', value: 'edit', kind: 'action' },
        { label: '删除', value: 'delete', kind: 'action' },
      ]),
    })
    await Promise.resolve()
    for (const li of menuList(el).querySelectorAll<HTMLElement>('[part="item"]')) {
      expect(li.getAttribute('role'), `动作项 ${li.dataset.value} 应为 menuitem`).toBe('menuitem')
      expect(li.hasAttribute('aria-checked'), `动作项 ${li.dataset.value} 不得有 aria-checked`).toBe(false)
      expect(li.querySelector('.check'), '动作项不得渲染勾选标记').toBeNull()
    }
  })

  it('选项项（缺省 radio）：role=menuitemradio + aria-checked 如实（选中 true / 未选 false）', async () => {
    const el = mount({ open: '' })
    await Promise.resolve()
    const edit = menuList(el).querySelector<HTMLElement>('[data-value="edit"]')!
    expect(edit.getAttribute('role')).toBe('menuitemradio')
    expect(edit.getAttribute('aria-checked')).toBe('false')
    // 受控选中：value 写入后 aria-checked 如实更新
    el.setAttribute('value', 'edit')
    await Promise.resolve()
    expect(menuList(el).querySelector<HTMLElement>('[data-value="edit"]')!.getAttribute('aria-checked')).toBe('true')
    expect(menuList(el).querySelector<HTMLElement>('[data-value="delete"]')!.getAttribute('aria-checked')).toBe('false')
  })

  it('勾选项（kind: "checkbox"）：role=menuitemcheckbox + aria-checked 渲染如实（缺省未勾）', async () => {
    const el = mount({
      open: '',
      items: JSON.stringify([{ label: '网格线', value: 'grid', kind: 'checkbox' }]),
    })
    await Promise.resolve()
    const grid = menuList(el).querySelector<HTMLElement>('[data-value="grid"]')!
    expect(grid.getAttribute('role')).toBe('menuitemcheckbox')
    expect(grid.getAttribute('aria-checked')).toBe('false')
    expect(grid.querySelector('.check--box')).toBeInstanceOf(HTMLElement)
    // checkbox 勾选集经 dropdown value 转发的存留已由 value 矩阵修复锁定（本文件
    // 「ARIA 语义」describe 的 checkbox 往返用例：数组串形态保住、勾选集不清空）
  })

  it('ul[role=menu] 可访问名随触发器文本（APG menu button），不再是导航文案「导航」', async () => {
    const el = mount({ open: '' }) // 触发器 <button>操作</button>
    await Promise.resolve()
    const list = menuList(el)
    expect(list.getAttribute('aria-label'), '菜单名应取触发器文本').toBe('操作')
    expect(list.getAttribute('aria-label')).not.toBe('导航')
    expect(list.getAttribute('role')).toBe('menu')
  })

  it('触发器 aria-label 优先于可见文本', async () => {
    const el = new OASDropdown()
    el.setAttribute('portal', 'off')
    el.setAttribute('items', ITEMS)
    el.innerHTML = `<button aria-label="更多操作">操作</button>`
    document.body.appendChild(el)
    el.setAttribute('open', '')
    await Promise.resolve()
    expect(menuList(el).getAttribute('aria-label')).toBe('更多操作')
  })

  it('宿主 aria-label 优先于触发器名（显式标签最高）', async () => {
    const el = mount({ open: '', 'aria-label': '导出选项' })
    await Promise.resolve()
    expect(menuList(el).getAttribute('aria-label')).toBe('导出选项')
  })

  it('宿主 aria-labelledby 转发给内层菜单（活引用 + 文本快照进 ul aria-label）', async () => {
    const ref = document.createElement('span')
    ref.id = 't40-lbl'
    ref.textContent = '表格操作'
    document.body.appendChild(ref)
    const el = mount({ open: '', 'aria-labelledby': 't40-lbl' })
    await Promise.resolve()
    const menuHost = el.shadowRoot!.querySelector('oas-menu')!
    expect(menuHost.getAttribute('aria-labelledby'), 'labelledby 应原样转发给内层菜单').toBe('t40-lbl')
    expect(menuList(el).getAttribute('aria-label'), '引用文本快照应落进 ul aria-label').toBe('表格操作')
  })

  it('无文本触发器（图标按钮）回落 locale「打开菜单」', async () => {
    const el = new OASDropdown()
    el.setAttribute('portal', 'off')
    el.setAttribute('items', ITEMS)
    el.innerHTML = `<button aria-label=" "></button>`
    document.body.appendChild(el)
    el.setAttribute('open', '')
    await Promise.resolve()
    expect(menuList(el).getAttribute('aria-label')).toBe('打开菜单')
  })

  it('键盘流回归（角色变化不影响 ↑↓/Enter/Esc）：动作菜单 ArrowDown 高亮、Enter 派发 select、Esc 关闭', async () => {
    const el = mount({
      items: JSON.stringify([
        { label: '编辑', value: 'edit', kind: 'action' },
        { label: '删除', value: 'delete', kind: 'action' },
      ]),
    })
    ;(el.querySelector('button') as HTMLElement).click()
    await Promise.resolve()
    const list = menuList(el)
    expect(list.getAttribute('role')).toBe('menu')
    // ArrowDown 高亮首项（menuitem 与 menuitemradio 同键盘语义）
    list.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }))
    const active = innerMenuRoot(el).querySelector<HTMLElement>('[part="item"].active')
    expect(active!.getAttribute('data-value'), 'ArrowDown 应高亮首项').toBe('edit')
    // Enter 激活：派发 oas-select（action 语义）并关闭。宿主会收到两个 composed 事件：
    // details[0] = dropdown 转发的 oas-select（detail 仅 { value }）；
    // details[1] = 内层 menu 原始 oas-select 穿透 shadow 边界（detail 携带 kind，既有行为）
    const details: Array<Record<string, unknown>> = []
    el.addEventListener('oas-select', (e: Event) =>
      details.push({ ...((e as CustomEvent).detail as Record<string, unknown>) }),
    )
    list.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    expect(details[0], 'Enter 应激活当前项并派发 oas-select（dropdown 转发 detail 仅 value）').toEqual({
      value: 'edit',
    })
    expect(el.hasAttribute('open')).toBe(false)
  })
})

describe('OASDropdown value 转发形态（menu → dropdown 契约）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('checkbox 勾选集以 JSON 数组串回写宿主 value：多选往返（勾→加→取消）不丢勾选集', async () => {
    const el = mount({
      open: '',
      'hide-on-click': 'false',
      items: JSON.stringify([
        { label: '网格线', value: 'grid', kind: 'checkbox' },
        { label: '参考线', value: 'list', kind: 'checkbox' },
      ]),
    })
    await Promise.resolve()
    const root = innerMenuRoot(el)
    const grid = root.querySelector<HTMLElement>('[part="item"][data-value="grid"]')!
    const list = root.querySelector<HTMLElement>('[part="item"][data-value="list"]')!
    // 勾 grid：宿主 value 为数组串（非裸串），回显勾选
    grid.click()
    expect(el.getAttribute('value'), '勾选一项后宿主 value 应为 JSON 数组串').toBe('["grid"]')
    await Promise.resolve()
    const gridAfter = root.querySelector<HTMLElement>('[part="item"][data-value="grid"]')!
    expect(gridAfter.getAttribute('aria-checked')).toBe('true')
    // 加勾 list：勾选集累加（此前缺陷：宿主 value 被单项裸串覆盖 → 回灌 menu 后勾选集清空，
    // 表现为 hide-on-click=false 时勾选即点即消）
    list.click()
    expect(el.getAttribute('value'), '加勾第二项后勾选集应累加').toBe('["grid","list"]')
    await Promise.resolve()
    const listAfter = root.querySelector<HTMLElement>('[part="item"][data-value="list"]')!
    expect(listAfter.getAttribute('aria-checked')).toBe('true')
    // 取消 grid：往返语义保持
    grid.click()
    expect(el.getAttribute('value'), '取消勾选后应从数组串移除该项').toBe('["list"]')
  })

  it('action 项点击不写宿主 value（防污染 radio 选中回显），仍派发 oas-select', async () => {
    const el = mount({
      open: '',
      'hide-on-click': 'false',
      value: 'grid',
      items: JSON.stringify([
        { label: '网格布局', value: 'grid' },
        { label: '编辑', value: 'edit', kind: 'action' },
      ]),
    })
    await Promise.resolve()
    let details: Array<Record<string, unknown>> = []
    el.addEventListener('oas-select', (e: Event) =>
      details.push({ ...((e as CustomEvent).detail as Record<string, unknown>) }),
    )
    innerMenuRoot(el).querySelector<HTMLElement>('[part="item"][data-value="edit"]')!.click()
    // 宿主 value 保持 radio 选中态（不被 action 值污染）
    expect(el.getAttribute('value'), 'action 点击不得改写宿主 value').toBe('grid')
    // 双 composed 事件（同键盘流回归）：details[0] = dropdown 转发（detail 仅 { value } 契约），
    // details[1] = 内层 menu 原始事件穿透（detail 携带 kind）
    expect(details[0], 'action 点击仍派发 oas-select（dropdown 转发 detail 仅 value）').toEqual({ value: 'edit' })
    expect(details[1], 'menu 原始事件穿透携带 kind，宿主可辨动作语义').toEqual({ value: 'edit', kind: 'action' })
    // 重开回显：radio 项仍选中（此前缺陷：value 被污染后 radio 回显丢失）
    el.removeAttribute('open')
    await Promise.resolve()
    el.setAttribute('open', '')
    await Promise.resolve()
    const gridAgain = innerMenuRoot(el).querySelector<HTMLElement>('[part="item"][data-value="grid"]')!
    expect(gridAgain.getAttribute('aria-checked'), '重开后 radio 回显应保持').toBe('true')
  })

  it('无 value 的 action 项点击：照常派发 oas-select 并按 hide-on-click 决定关闭', async () => {
    // 无 value 的项只能从子元素通道进入菜单（items 属性通道按 value:string 过滤）
    const details: Array<Record<string, unknown>> = []
    const el = mountDropdownChild(
      `<oas-button>操作</oas-button><oas-dropdown-item kind="action">刷新</oas-dropdown-item>`,
    )
    el.setAttribute('open', '')
    await Promise.resolve()
    el.addEventListener('oas-select', (e: Event) =>
      details.push({ ...((e as CustomEvent).detail as Record<string, unknown>) }),
    )
    innerMenuRoot(el).querySelector<HTMLElement>('[part="item"]')!.click()
    // 默认 hide-on-click=true：点击即关；detail.value 缺省（toEqual 语义下 { value: undefined } ≡ {}）
    expect(details[0], '无 value 的 action 点击也应派发 oas-select（转发 detail 仅 value）').toEqual({})
    expect(details[1], 'menu 原始事件穿透携带 kind').toEqual({ value: undefined, kind: 'action' })
    expect(el.hasAttribute('open'), '默认 hide-on-click 时 action 点击应关闭面板').toBe(false)
    // hide-on-click=false：保持开启
    const el2 = mountDropdownChild(
      `<oas-button>操作</oas-button><oas-dropdown-item kind="action">刷新</oas-dropdown-item>`,
      { 'hide-on-click': 'false' },
    )
    el2.setAttribute('open', '')
    await Promise.resolve()
    innerMenuRoot(el2).querySelector<HTMLElement>('[part="item"]')!.click()
    expect(el2.hasAttribute('open'), 'hide-on-click=false 时 action 点击不关闭').toBe(true)
  })
})

// ===== visualViewport 可视带（offsetTop / offsetLeft）：翻转与夹取按可见带界定 =====

describe('OASDropdown visualViewport 可视带', () => {
  const savedVv = Object.getOwnPropertyDescriptor(window, 'visualViewport')

  function setViewport(w: number, h: number): void {
    Object.defineProperty(window, 'innerWidth', { value: w, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: h, configurable: true })
  }

  function stubRect(el: Element, r: { left: number; top: number; width: number; height: number }): void {
    ;(el as HTMLElement).getBoundingClientRect = () =>
      ({
        x: r.left,
        y: r.top,
        width: r.width,
        height: r.height,
        left: r.left,
        top: r.top,
        right: r.left + r.width,
        bottom: r.top + r.height,
        toJSON: () => ({}),
      }) as DOMRect
  }

  function stubBand(geo: { width: number; height: number; offsetLeft?: number; offsetTop?: number }) {
    const listeners = new Map<string, Set<() => void>>()
    const viewport = {
      width: geo.width,
      height: geo.height,
      offsetLeft: geo.offsetLeft ?? 0,
      offsetTop: geo.offsetTop ?? 0,
      scale: 1,
      addEventListener(type: string, fn: () => void) {
        let set = listeners.get(type)
        if (!set) listeners.set(type, (set = new Set()))
        set.add(fn)
      },
      removeEventListener(type: string, fn: () => void) {
        listeners.get(type)?.delete(fn)
      },
    }
    Object.defineProperty(window, 'visualViewport', { value: viewport, configurable: true, writable: true })
    return {
      set(patch: Partial<typeof viewport>) {
        Object.assign(viewport, patch)
      },
      fire(type: 'resize' | 'scroll') {
        for (const fn of listeners.get(type) ?? []) fn()
      },
      listenerCount() {
        let n = 0
        for (const set of listeners.values()) n += set.size
        return n
      },
    }
  }

  function mountOpenWith(
    attrs: Record<string, string>,
    trigger: { left: number; top: number; width: number; height: number },
    panel: { left: number; top: number; width: number; height: number },
  ): OASDropdown {
    const el = mount(attrs)
    stubRect(el.querySelector('button')!, trigger)
    stubRect(anchorEl(el), panel)
    el.setAttribute('open', '')
    return el
  }

  afterEach(() => {
    document.body.innerHTML = ''
    if (savedVv) Object.defineProperty(window, 'visualViewport', savedVv)
    else delete (window as { visualViewport?: unknown }).visualViewport
  })

  it('offsetTop=120、height=380：面板夹取落在可视带 [120, 500] 内', () => {
    setViewport(1024, 700)
    stubBand({ width: 1024, height: 380, offsetTop: 120 })
    const el = mountOpenWith(
      { placement: 'bottom' },
      { left: 400, top: 20, width: 80, height: 32 },
      { left: 350, top: 332, width: 200, height: 100 },
    )
    // 初算 top = 52 + 8 = 60 越出带顶 120 → 夹到 124（padding 4）；旧实现按 [0, 380] 保持 60
    expect(anchorEl(el).getAttribute('data-placement')).toBe('bottom')
    expect(anchorEl(el).style.top).toBe('124px')
  })

  it('offsetTop=120、height=380：下缘放不下时翻到上方并落在带内', () => {
    setViewport(1024, 700)
    stubBand({ width: 1024, height: 380, offsetTop: 120 })
    const el = mountOpenWith(
      { placement: 'bottom' },
      { left: 400, top: 440, width: 80, height: 32 },
      { left: 350, top: 0, width: 200, height: 100 },
    )
    // 下方 472 + 100 + 8 = 580 > 500 → 上翻；top = 440 - 100 - 8 = 332（旧实现被夹到 276）
    expect(anchorEl(el).getAttribute('data-placement')).toBe('top')
    expect(anchorEl(el).style.top).toBe('332px')
  })

  it('offsetLeft=40：水平夹取落在 [40, ...] 带内', () => {
    setViewport(1024, 700)
    stubBand({ width: 760, height: 380, offsetLeft: 40, offsetTop: 120 })
    const el = mountOpenWith(
      { placement: 'bottom' },
      { left: 0, top: 200, width: 80, height: 32 },
      { left: 0, top: 0, width: 200, height: 100 },
    )
    // 居中初值 40 - 100 = -60 → 夹到带左 40 + 4 = 44（旧实现夹到 4）
    expect(anchorEl(el).style.left).toBe('44px')
  })

  it('visualViewport scroll：可视带推起驱动开态重定位，关闭退订', async () => {
    setViewport(1024, 700)
    const band = stubBand({ width: 1024, height: 380, offsetTop: 120 })
    const el = mountOpenWith(
      { placement: 'bottom' },
      { left: 400, top: 20, width: 80, height: 32 },
      { left: 350, top: 332, width: 200, height: 100 },
    )
    expect(anchorEl(el).style.top).toBe('124px')
    expect(band.listenerCount(), '打开态订阅 vv resize + scroll 两路').toBe(2)
    band.set({ offsetTop: 200 })
    band.fire('scroll')
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))
    expect(anchorEl(el).style.top, '带顶推到 200 → 夹到 204').toBe('204px')
    el.removeAttribute('open')
    expect(band.listenerCount(), '关闭退订 vv 监听').toBe(0)
  })
})

// ===== trigger 多选 "click hover" 共存：hover 展开后点击触发按钮吸收切换回声 =====
// 曾现缺陷：hover 已展开菜单后点击触发按钮，click 通道 toggle 直接把菜单关掉；
// 鼠标停在触发器上不会再触发 mouseenter，菜单从此关死。通行悬停菜单语义：hover 展开后的
// 首次点击被吸收（保持打开并清掉 hover 标记），第二次点击才正常关闭。

describe('OASDropdown trigger="click hover" 悬停展开后点击吸收回声', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('hover 已展开后点击触发按钮：保持打开且不重复派发 open-change；再点一次正常关闭', async () => {
    const el = mount({ trigger: 'click hover', 'hover-delay': '0', 'hover-hide-delay': '0' })
    const changes: boolean[] = []
    el.addEventListener('oas-open-change', (e) => changes.push((e as CustomEvent<{ open: boolean }>).detail.open))
    const btn = el.querySelector('button') as HTMLElement
    // 前置：hover 展开（openedByHover = true）
    el.dispatchEvent(new MouseEvent('mouseenter'))
    await sleep(20)
    expect(el.hasAttribute('open'), '前置：hover 已展开').toBe(true)
    expect(changes).toEqual([true])
    // 紧随的 click：吸收回声，菜单保持打开、不重复派发
    btn.click()
    expect(el.hasAttribute('open'), 'hover 展开后的首次点击不得反手关闭菜单').toBe(true)
    await sleep(20)
    expect(el.hasAttribute('open')).toBe(true)
    expect(changes, '吸收路径不重复派发 oas-open-change').toEqual([true])
    // 第二次点击：正常切换关闭
    btn.click()
    expect(el.hasAttribute('open'), '第二次点击正常关闭').toBe(false)
    expect(changes).toEqual([true, false])
  })

  it('click 直接打开（未 hover）不被吸收：再点一次照常关闭', () => {
    const el = mount({ trigger: 'click hover', 'hover-delay': '0', 'hover-hide-delay': '0' })
    const btn = el.querySelector('button') as HTMLElement
    btn.click()
    expect(el.hasAttribute('open'), 'click 打开').toBe(true)
    btn.click()
    expect(el.hasAttribute('open'), 'click 打开的菜单再点即关（不误吸收）').toBe(false)
  })

  it('纯 click：连续点击两次 = 开 → 关（不受吸收逻辑影响）', () => {
    const el = mount({ trigger: 'click' })
    const btn = el.querySelector('button') as HTMLElement
    btn.click()
    expect(el.hasAttribute('open')).toBe(true)
    btn.click()
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('纯 hover：点击仍不展开，悬停开合照常', async () => {
    const el = mount({ trigger: 'hover', 'hover-delay': '0', 'hover-hide-delay': '0' })
    ;(el.querySelector('button') as HTMLElement).click()
    expect(el.hasAttribute('open'), '纯 hover 点击不展开').toBe(false)
    el.dispatchEvent(new MouseEvent('mouseenter'))
    await sleep(20)
    expect(el.hasAttribute('open'), '纯 hover 悬停展开').toBe(true)
    el.dispatchEvent(new MouseEvent('mouseleave'))
    await sleep(20)
    expect(el.hasAttribute('open'), '纯 hover 移出关闭').toBe(false)
  })

  it('coarse 触屏边界：tap 打开后再 tap 正常关闭（不触发吸收）', () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(() => ({ matches: true }) as MediaQueryList)
    const el = mount({ trigger: 'click hover', 'hover-delay': '0', 'hover-hide-delay': '0' })
    const btn = el.querySelector('button') as HTMLElement
    btn.click()
    expect(el.hasAttribute('open'), 'tap 打开').toBe(true)
    btn.click()
    expect(el.hasAttribute('open'), 'coarse 下再 tap 正常关闭（不吸收）').toBe(false)
  })

  it('click 先于 hover-delay：迟到的悬停定时器不得污染 openedByHover（随后点击仍可关闭）', async () => {
    const el = mount({ trigger: 'click hover', 'hover-delay': '60', 'hover-hide-delay': '0' })
    const changes: boolean[] = []
    el.addEventListener('oas-open-change', (e) => changes.push((e as CustomEvent<{ open: boolean }>).detail.open))
    const btn = el.querySelector('button') as HTMLElement
    el.dispatchEvent(new MouseEvent('mouseenter'))
    btn.click() // hover-delay 60ms 内 click 打开（openedByHover=false）
    expect(el.hasAttribute('open')).toBe(true)
    await sleep(120) // 跨过 60ms 悬停定时器触发点
    expect(el.hasAttribute('open'), '菜单仍打开').toBe(true)
    expect(changes, '只开过 1 次（迟到定时器不重复派发）').toEqual([true])
    // 迟到定时器若把 openedByHover 误置 true，此次点击会被吸收而关不掉
    btn.click()
    expect(el.hasAttribute('open'), '点击应正常关闭（openedByHover 未被污染）').toBe(false)
    expect(changes).toEqual([true, false])
  })

  it('click 先开后关先于 hover-delay：迟到悬停定时器不得重开刚关闭的菜单', async () => {
    const el = mount({ trigger: 'click hover', 'hover-delay': '80', 'hover-hide-delay': '0' })
    const btn = el.querySelector('button') as HTMLElement
    el.dispatchEvent(new MouseEvent('mouseenter'))
    btn.click()
    expect(el.hasAttribute('open')).toBe(true)
    btn.click()
    expect(el.hasAttribute('open')).toBe(false)
    await sleep(140) // 跨过 80ms 悬停定时器触发点
    expect(el.hasAttribute('open'), '迟到定时器不得自动重开刚点关的菜单').toBe(false)
  })
})

// 关闭后指针未离开「宿主 + 面板」联合区域时，面板收起/回插引发的合成 mouseenter
// 不得把菜单重新弹开（用户按 Esc/选中项关闭后菜单却自己弹回）；指针真正离开后再进恢复正常。
describe('OASDropdown 悬停关闭后合成 mouseenter 抑制', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('关闭后未离开悬停区的合成 mouseenter 不重开；指针离开联合区后再进正常展开', async () => {
    const el = mount({ trigger: 'click hover', 'hover-delay': '30', 'hover-hide-delay': '30' })
    el.dispatchEvent(new MouseEvent('mouseenter'))
    await sleep(50)
    expect(el.hasAttribute('open'), '前置：悬停展开').toBe(true)
    // 关闭（从 wasOpen=true 迁移到关闭分支）
    el.removeAttribute('open')
    expect(el.hasAttribute('open'), '前置：已关闭').toBe(false)
    // 模拟浏览器面板收起/回插引发的合成 mouseenter（指针未离开区域，不派发 mouseleave）
    el.dispatchEvent(new MouseEvent('mouseenter'))
    await sleep(80) // 跨过 30ms hover-delay
    expect(el.hasAttribute('open'), '关闭后未离开悬停区的合成 mouseenter 不得重开菜单').toBe(false)
    // 指针真正离开联合区（relatedTarget 不在宿主与面板内）→ 再进正常悬停展开
    el.dispatchEvent(new MouseEvent('mouseleave', { relatedTarget: document.body }))
    el.dispatchEvent(new MouseEvent('mouseenter'))
    await sleep(60)
    expect(el.hasAttribute('open'), '指针离开后再进入应恢复正常悬停展开').toBe(true)
  })

  it('初始挂载即关闭态不误置抑制：首次悬停正常展开', async () => {
    const el = mount({ trigger: 'click hover', 'hover-delay': '20' })
    el.dispatchEvent(new MouseEvent('mouseenter'))
    await sleep(50)
    expect(el.hasAttribute('open'), '初始关闭态的首次悬停必须正常展开').toBe(true)
  })

  it('抑制期间点击触发器立即打开（点击不受悬停抑制影响）', async () => {
    const el = mount({ trigger: 'click hover', 'hover-delay': '30', 'hover-hide-delay': '30' })
    const btn = el.querySelector('button') as HTMLElement
    el.dispatchEvent(new MouseEvent('mouseenter'))
    await sleep(50)
    expect(el.hasAttribute('open'), '前置：悬停展开').toBe(true)
    el.removeAttribute('open') // 进入悬停抑制
    el.dispatchEvent(new MouseEvent('mouseenter')) // 合成重命中（被抑制）
    btn.click()
    expect(el.hasAttribute('open'), '点击触发器应不受悬停抑制影响，立即打开').toBe(true)
  })

  describe('悬停抑制时间盒（hover-hide-delay 宽限窗）', () => {
    afterEach(() => {
      vi.useRealTimers()
    })

    it('抑制未过期（hover-hide-delay 宽限窗内）：合成 mouseenter 仍被拦截', () => {
      vi.useFakeTimers()
      const el = mount({ trigger: 'click hover', 'hover-delay': '20', 'hover-hide-delay': '200' })
      el.dispatchEvent(new MouseEvent('mouseenter'))
      vi.advanceTimersByTime(40)
      expect(el.hasAttribute('open'), '前置：悬停已展开').toBe(true)

      el.removeAttribute('open')
      expect(el.hasAttribute('open'), '前置：已关闭').toBe(false)

      // 宽限窗内两次合成 mouseenter（均未派发 mouseleave）：都不得触发重开
      el.dispatchEvent(new MouseEvent('mouseenter'))
      vi.advanceTimersByTime(60)
      expect(el.hasAttribute('open'), '宽限窗内首次合成 mouseenter 不得重开').toBe(false)
      el.dispatchEvent(new MouseEvent('mouseenter'))
      vi.advanceTimersByTime(60)
      expect(el.hasAttribute('open'), '宽限窗内第二次合成 mouseenter 不得重开').toBe(false)
    })

    it('抑制超过 hover-hide-delay 后过期：未收到 leave 时 mouseenter 清除抑制并放行展开', () => {
      vi.useFakeTimers()
      const el = mount({ trigger: 'click hover', 'hover-delay': '20', 'hover-hide-delay': '80' })
      el.dispatchEvent(new MouseEvent('mouseenter'))
      vi.advanceTimersByTime(40)
      expect(el.hasAttribute('open'), '前置：悬停已展开').toBe(true)

      el.removeAttribute('open')
      expect(el.hasAttribute('open'), '前置：已关闭').toBe(false)

      // 宽限窗内先验证拦截仍生效（时间盒不误伤窗内抑制）
      el.dispatchEvent(new MouseEvent('mouseenter', { clientX: 30, clientY: 12 }))
      vi.advanceTimersByTime(40)
      expect(el.hasAttribute('open'), '前置：宽限窗内仍抑制').toBe(false)

      // 全程不派发 mouseleave，推进到宽限窗期满之后（距置位 100ms > 80ms），指针已回到触发器区域
      vi.advanceTimersByTime(60)
      el.dispatchEvent(new MouseEvent('mouseenter', { clientX: 30, clientY: 12 }))
      expect(el.hasAttribute('open'), '过期放行仍受 hover-delay 防抖约束，不当帧立即打开').toBe(false)
      vi.advanceTimersByTime(30)
      expect(el.hasAttribute('open'), '抑制过期后合成 mouseenter 应清除抑制并恢复悬停展开').toBe(true)
    })

    it('指针仍在原面板区域内：超过 hover-hide-delay 晚到的合成 mouseenter 不重开，移到触发器区域后恢复', () => {
      vi.useFakeTimers()
      const el = mount({ trigger: 'click hover', 'hover-delay': '20', 'hover-hide-delay': '60' })
      // happy-dom 无布局：显式给定面板矩形（top=40..130），触发器在其上方（y=12）
      vi.spyOn(anchorEl(el), 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 40, 160, 90))
      el.dispatchEvent(new MouseEvent('mouseenter', { clientX: 30, clientY: 12 }))
      vi.advanceTimersByTime(30)
      expect(el.hasAttribute('open'), '前置：悬停已展开').toBe(true)

      el.removeAttribute('open')
      expect(el.hasAttribute('open'), '前置：已关闭').toBe(false)

      // 指针原地不动仍在面板坐标内，但合成 mouseenter 因事件延迟在宽限窗期满后才到达
      vi.advanceTimersByTime(120)
      el.dispatchEvent(new MouseEvent('mouseenter', { clientX: 80, clientY: 60, relatedTarget: null }))
      vi.advanceTimersByTime(30)
      expect(el.hasAttribute('open'), '指针仍在原面板区域内的迟到合成 mouseenter 不得因时间过期而重开菜单').toBe(false)

      // 随后指针移到触发器区域（不派发 mouseleave），抑制已过期 → 清除并正常悬停展开
      el.dispatchEvent(new MouseEvent('mouseenter', { clientX: 30, clientY: 12 }))
      vi.advanceTimersByTime(30)
      expect(el.hasAttribute('open'), '指针离开原面板区域且抑制过期后，不依赖 leave 也应恢复悬停展开').toBe(true)
    })
  })
})

describe('parseMenuChildLevel / menuChildLabel（子元素解析共享纯函数）', () => {
  const buildFixture = (prefix: string): HTMLElement => {
    const root = document.createElement('div')
    root.innerHTML = `
      <span>非载体忽略</span>
      <${prefix}-item value="a" disabled loading icon="gear" kind="checkbox" danger href="/edit" target="_blank" rel="noopener"></${prefix}-item>
      <${prefix}-divider></${prefix}-divider>
      <${prefix}-group label="分组标签" value="g"></${prefix}-group>
    `
    const itemA = root.children[1] as HTMLElement
    itemA.appendChild(document.createTextNode('标签'))
    const leading = document.createElement('span')
    leading.setAttribute('slot', 'leading')
    leading.textContent = '星标'
    itemA.appendChild(leading)
    itemA.appendChild(document.createTextNode('A'))
    const sub = document.createElement(`${prefix}-item`)
    sub.setAttribute('value', 'sub')
    sub.textContent = '子项'
    itemA.appendChild(sub)

    const group = root.children[3] as HTMLElement
    const itemB = document.createElement(`${prefix}-item`)
    itemB.setAttribute('value', 'b')
    itemB.textContent = '乙'
    group.appendChild(itemB)
    group.appendChild(document.createElement(`${prefix}-divider`))
    return root
  }

  it('dropdown / context-menu 两套标签解析结果同构，label 跳过 leading 与嵌套子项、属性逐字段保留', () => {
    const ddTags = { item: 'OAS-DROPDOWN-ITEM', group: 'OAS-DROPDOWN-GROUP', divider: 'OAS-DROPDOWN-DIVIDER' }
    const cmTags = {
      item: 'OAS-CONTEXT-MENU-ITEM',
      group: 'OAS-CONTEXT-MENU-GROUP',
      divider: 'OAS-CONTEXT-MENU-DIVIDER',
    }
    const ddRoot = buildFixture('oas-dropdown')
    const cmRoot = buildFixture('oas-context-menu')
    const ddItems = parseMenuChildLevel(ddRoot.children, ddTags)
    const cmItems = parseMenuChildLevel(cmRoot.children, cmTags)
    expect(ddItems).toEqual(cmItems)

    const first = ddItems[0] as Record<string, unknown>
    expect(menuChildLabel(ddRoot.children[1]!, ddTags)).toBe('标签A')
    const withoutLeading: Record<string, unknown> = { ...first }
    delete withoutLeading.leading
    expect(withoutLeading).toEqual({
      label: '标签A',
      value: 'a',
      disabled: true,
      loading: true,
      icon: 'gear',
      kind: 'checkbox',
      danger: true,
      href: '/edit',
      target: '_blank',
      rel: 'noopener',
      children: [{ label: '子项', value: 'sub' }],
    })
    const lead = first.leading as Node[]
    expect(lead.length).toBe(1)
    expect((lead[0] as HTMLElement).textContent).toBe('星标')
    expect(ddItems[1]).toEqual({ type: 'divider' })
    expect(ddItems[2]).toEqual({
      type: 'group',
      label: '分组标签',
      value: 'g',
      children: [{ label: '乙', value: 'b' }, { type: 'divider' }],
    })
  })

  it('group 缺省 label 回落空串、无嵌套子项时不带 children 字段', () => {
    const tags = { item: 'OAS-DROPDOWN-ITEM', group: 'OAS-DROPDOWN-GROUP', divider: 'OAS-DROPDOWN-DIVIDER' }
    const root = document.createElement('div')
    const g = document.createElement('oas-dropdown-group')
    root.appendChild(g)
    expect(parseMenuChildLevel(root.children, tags)).toEqual([{ type: 'group', label: '' }])
  })
})
