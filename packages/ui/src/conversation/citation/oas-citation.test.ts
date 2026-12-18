import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setLocale } from '@oas-ui/i18n'
import en from '@oas-ui/i18n/en'
import { OASCitation, type CitationSource } from './index.js'

import { readShadowStyleText } from '@oas-ui/core/styles'
const SOURCE: CitationSource = {
  title: 'OAS-UI 工程规范',
  url: 'https://example.com/spec',
  description: '第 3 章：组件契约',
  domain: 'example.com',
  icon: '/logo.svg',
}

const MULTI: CitationSource[] = [
  { title: '安全来源', url: 'https://example.com/a', domain: 'example.com', description: '描述 A' },
  { title: '危险来源', url: 'javascript:alert(1)', description: '描述 B' },
  { title: '相对来源', url: '/docs/b' },
  { title: '缺地址' },
]

type PortalHost = HTMLElement & { __overlayPortalOwner?: Element }

const mounted: OASCitation[] = []

function mount(attrs: Record<string, string> = {}, inner = ''): OASCitation {
  const el = new OASCitation()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  if (inner) el.innerHTML = inner
  document.body.appendChild(el)
  mounted.push(el)
  return el
}

function triggerOf(el: OASCitation): HTMLButtonElement {
  return el.shadowRoot!.querySelector<HTMLButtonElement>('[part="trigger"]')!
}

function findPortalHost(el: OASCitation): PortalHost | null {
  const host = [...document.querySelectorAll<PortalHost>('.oas-portal-citation')].find(
    (h) => h.__overlayPortalOwner === el,
  )
  return host ?? null
}

function cardOf(el: OASCitation): HTMLElement {
  const host = findPortalHost(el)
  if (host) return host.shadowRoot!.querySelector<HTMLElement>('[part="card"]')!
  return el.shadowRoot!.querySelector<HTMLElement>('[part="card"]')!
}

async function flushSlotChange(): Promise<void> {
  await new Promise((r) => setTimeout(r, 0))
}

describe('oas-citation', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    mounted.length = 0
    setLocale('zh-CN')
    vi.useRealTimers()
  })

  afterEach(() => {
    for (const el of mounted) el.remove()
    mounted.length = 0
    document.body.innerHTML = ''
    setLocale('zh-CN')
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('默认 number 变体：原生 button 触发器、上标数字与部件骨架', () => {
    const el = mount({ source: JSON.stringify(SOURCE), number: '1' })
    const trigger = triggerOf(el)
    expect(trigger.tagName).toBe('BUTTON')
    expect(trigger.getAttribute('type')).toBe('button')
    expect(trigger.getAttribute('aria-haspopup')).toBe('dialog')
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    expect(trigger.getAttribute('aria-label')).toBe('引用 1：OAS-UI 工程规范')
    // ui-spec §2.3：启用态不输出 aria-disabled="false"（仅禁用态设 true）
    expect(trigger.hasAttribute('aria-disabled')).toBe(false)
    const hostPart = el.shadowRoot!.querySelector('[part="host"]')
    expect(hostPart?.tagName).toBe('SPAN')
    expect(hostPart?.classList.contains('root')).toBe(true)
    expect(el.shadowRoot!.querySelector('[part="number"]')!.textContent).toBe('1')
    const iconPart = el.shadowRoot!.querySelector('[part="icon"]')
    expect(iconPart?.tagName).toBe('SPAN')
    expect(iconPart?.getAttribute('aria-hidden')).toBe('true')
    const labelPart = el.shadowRoot!.querySelector('[part="label"]')
    expect(labelPart?.tagName).toBe('SPAN')
    const cardPart = el.shadowRoot!.querySelector('[part="card"]')
    expect(cardPart?.tagName).toBe('DIV')
    expect(cardPart?.getAttribute('role')).toBe('dialog')
    expect(cardPart?.getAttribute('tabindex')).toBe('-1')
    const css = readShadowStyleText(el.shadowRoot!)
    // 默认 :host 即 number 上标样式；label 由归一后的 data-variant 覆盖
    expect(css).toContain('vertical-align: super')
    expect(css).toContain(':host([data-variant="label"])')
    expect(el.dataset.variant).toBe('number')
  })

  it('variant 归一：缺省/非法值计算样式回落 number 上标缩小字号，label 回到基线', () => {
    const defaultEl = mount({ source: JSON.stringify(SOURCE) })
    const bogus = mount({ variant: 'bogus', source: JSON.stringify(SOURCE) })
    const label = mount({ variant: 'label', source: JSON.stringify(SOURCE) })
    expect(defaultEl.dataset.variant).toBe('number')
    expect(bogus.dataset.variant).toBe('number')
    expect(label.dataset.variant).toBe('label')
    const rootStyle = getComputedStyle(document.documentElement)
    const parentFont = parseFloat(rootStyle.fontSize)
    for (const el of [defaultEl, bogus]) {
      const style = getComputedStyle(el)
      expect(style.verticalAlign, '缺省/非法 variant 呈上标').toBe('super')
      expect(parseFloat(style.fontSize), '上标字号应小于正文字号').toBeLessThan(parentFont)
    }
    const labelStyle = getComputedStyle(label)
    expect(labelStyle.verticalAlign).toBe('baseline')
    // happy-dom 对 :host 级联的 font-size:inherit 解析不精确（与宿主字号一致由三引擎 e2e 断言），
    // 这里断言 label 规则显式声明继承且行高回到 normal
    expect(labelStyle.lineHeight).toBe('normal')
    const labelCss = readShadowStyleText(label.shadowRoot!)
    expect(labelCss).toMatch(/:host\(\[data-variant="label"\]\)\s*\{[^}]*font-size:\s*inherit/)
  })

  it('number：显式值优先，缺省按出处数量兜底；property 写回 attribute', () => {
    const single = mount({ source: JSON.stringify(SOURCE) })
    expect(single.shadowRoot!.querySelector('[part="number"]')!.textContent).toBe('1')
    const multi = mount({ sources: JSON.stringify(MULTI) })
    expect(multi.shadowRoot!.querySelector('[part="number"]')!.textContent).toBe('4')

    const el = mount({ source: JSON.stringify(SOURCE), number: '3' })
    expect(el.shadowRoot!.querySelector('[part="number"]')!.textContent).toBe('3')
    el.number = 7
    expect(el.getAttribute('number')).toBe('7')
    expect(el.shadowRoot!.querySelector('[part="number"]')!.textContent).toBe('7')
    el.number = 'A'
    expect(el.getAttribute('number')).toBe('A')
    expect(el.shadowRoot!.querySelector('[part="number"]')!.textContent).toBe('A')
    el.number = null
    expect(el.hasAttribute('number')).toBe(false)
    expect(el.shadowRoot!.querySelector('[part="number"]')!.textContent).toBe('1')
  })

  it('variant=label：来源图标 + 标题胶囊，title 槽可覆盖标题文本', () => {
    const el = mount({ variant: 'label', source: JSON.stringify(SOURCE) })
    expect(el.shadowRoot!.querySelector('.label-text')!.textContent).toBe('OAS-UI 工程规范')
    const img = el.shadowRoot!.querySelector<HTMLImageElement>('.icon-img')!
    expect(img.hidden).toBe(false)
    expect(img.getAttribute('src')).toBe('/logo.svg')
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toContain('text-overflow: ellipsis')
    expect(css).toContain('white-space: nowrap')

    const slotted = mount({ variant: 'label', source: JSON.stringify(SOURCE) }, '<span slot="title">自定义标题</span>')
    const titleSlot = slotted.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="title"]')!
    expect(titleSlot.assignedNodes()).toHaveLength(1)
    // Label in Name：label 变体下可访问名跟随 title 插槽可见文本
    expect(triggerOf(slotted).getAttribute('aria-label')).toBe('引用 1：自定义标题')
  })

  it('Label in Name：title 插槽可见文本进入可访问名（单/多出处、真实文本更新刷新），number 变体仍用数据标题', async () => {
    const el = mount(
      { variant: 'label', sources: JSON.stringify(MULTI.slice(0, 2)) },
      '<span slot="title">可见标题</span>',
    )
    expect(triggerOf(el).getAttribute('aria-label')).toBe('引用 2：可见标题 等 2 个来源')
    const titleSpan = el.querySelector<HTMLElement>('[slot="title"]')!
    // 真实纯文本节点变化（不手动派发 slotchange）→ 轻量 MutationObserver 刷新可访问名
    titleSpan.textContent = '更新后的标题'
    await flushSlotChange()
    expect(triggerOf(el).getAttribute('aria-label')).toBe('引用 2：更新后的标题 等 2 个来源')

    const emptySlot = mount({ variant: 'label', source: JSON.stringify(SOURCE) }, '<span slot="title">   </span>')
    // 插槽文本全空白：回退数据标题
    expect(triggerOf(emptySlot).getAttribute('aria-label')).toBe('引用 1：OAS-UI 工程规范')

    const numberWithSlot = mount({ source: JSON.stringify(SOURCE) }, '<span slot="title">可见标题</span>')
    // number 变体不展示 label 插槽，可访问名不被不可见文本改写成 Label-in-Name 冲突
    expect(triggerOf(numberWithSlot).getAttribute('aria-label')).toBe('引用 1：OAS-UI 工程规范')
  })

  it('title 插槽文本观察：断连后修改文本不触发更新、重连后恢复刷新（零监听泄漏）', async () => {
    const el = mount({ variant: 'label', source: JSON.stringify(SOURCE) }, '<span slot="title">初始标题</span>')
    const trigger = triggerOf(el)
    const titleSpan = el.querySelector<HTMLElement>('[slot="title"]')!
    expect(trigger.getAttribute('aria-label')).toBe('引用 1：初始标题')
    el.remove()
    titleSpan.textContent = '断连后标题'
    await flushSlotChange()
    expect(trigger.getAttribute('aria-label'), '断连后文本改动不触发更新（观察已断开）').toBe('引用 1：初始标题')
    document.body.appendChild(el)
    await flushSlotChange()
    expect(trigger.getAttribute('aria-label'), '重连后恢复观察并同步最新文本').toBe('引用 1：断连后标题')
    titleSpan.textContent = '重连后更新'
    await flushSlotChange()
    expect(trigger.getAttribute('aria-label')).toBe('引用 1：重连后更新')
  })

  it('多出处：sources 列表纵向渲染；合法 URL 渲染外链；危险/缺失 URL 降级纯文本', () => {
    const el = mount({ sources: JSON.stringify(MULTI), portal: 'off' })
    expect(triggerOf(el).getAttribute('aria-label')).toBe('引用 4：安全来源 等 4 个来源')
    triggerOf(el).click()
    const card = cardOf(el)
    expect(card.getAttribute('aria-hidden')).toBe('false')
    const items = [...card.querySelectorAll('[part="source"]')]
    expect(items).toHaveLength(4)
    expect(items.map((i) => i.querySelector('[part="source-title"]')!.textContent?.trim())).toEqual([
      '安全来源',
      '危险来源',
      '相对来源',
      '缺地址',
    ])
    const safeLink = items[0]!.querySelector<HTMLAnchorElement>('a[part="source-link"]')!
    expect(safeLink.getAttribute('href')).toBe('https://example.com/a')
    expect(safeLink.getAttribute('target')).toBe('_blank')
    expect(safeLink.getAttribute('rel')).toBe('noopener noreferrer')
    expect(items[0]!.textContent).toContain('example.com')
    expect(items[0]!.textContent).toContain('描述 A')
    // javascript: 降级为不可点纯文本
    expect(items[1]!.querySelector('a')).toBeNull()
    expect(items[1]!.querySelector('[part="source-link"]')).toBeNull()
    // 相对地址合法，渲染链接
    const relLink = items[2]!.querySelector<HTMLAnchorElement>('a[part="source-link"]')!
    expect(relLink.getAttribute('href')).toBe('/docs/b')
    // 缺地址纯文本
    expect(items[3]!.querySelector('a')).toBeNull()
    // 全卡不存在任何危险协议链接
    for (const anchor of card.querySelectorAll('a')) {
      expect(anchor.getAttribute('href') ?? '').not.toMatch(/^\s*(?:javascript|data|vbscript):/i)
    }
  })

  it('危险协议：控制字符绕过、data: 均不生成链接', () => {
    const el = mount({
      portal: 'off',
      sources: JSON.stringify([
        { title: '换行绕过', url: 'java\nscript:alert(1)' },
        { title: 'data 协议', url: 'data:text/html,<script>alert(1)</script>' },
        { title: '大小写', url: 'JaVaScRiPt:alert(1)' },
      ]),
    })
    triggerOf(el).click()
    const card = cardOf(el)
    expect(card.querySelectorAll('a')).toHaveLength(0)
    expect(card.querySelectorAll('[part="source-link"]')).toHaveLength(0)
  })

  it('sources 非空时优先于 source；空数组回退单来源', () => {
    const both = mount({
      portal: 'off',
      source: JSON.stringify(SOURCE),
      sources: JSON.stringify([{ title: '多出处胜出', url: 'https://example.com/m' }]),
    })
    expect(triggerOf(both).getAttribute('aria-label')).toContain('多出处胜出')
    expect(triggerOf(both).getAttribute('aria-label')).not.toContain('OAS-UI 工程规范')

    const emptySources = mount({
      portal: 'off',
      source: JSON.stringify(SOURCE),
      sources: '[]',
    })
    expect(triggerOf(emptySources).getAttribute('aria-label')).toContain('OAS-UI 工程规范')
  })

  it('property 通道 source / sources 反射 attribute 并渲染；非法 JSON 不抛错', () => {
    const el = mount()
    el.source = SOURCE
    expect(JSON.parse(el.getAttribute('source')!)).toMatchObject({ title: SOURCE.title })
    expect(el.source?.title).toBe(SOURCE.title)
    expect(triggerOf(el).getAttribute('aria-label')).toContain(SOURCE.title)

    el.sources = MULTI
    expect(JSON.parse(el.getAttribute('sources')!)).toHaveLength(4)
    expect(el.sources).toHaveLength(4)
    expect(triggerOf(el).getAttribute('aria-label')).toContain('安全来源')

    el.source = null
    expect(el.hasAttribute('source')).toBe(false)
    el.sources = []
    expect(el.sources).toEqual([])

    const broken = mount({ source: '{not-json', sources: 'also-broken' })
    expect(triggerOf(broken).getAttribute('aria-disabled')).toBe('true')
    expect(broken.hasAttribute('data-empty')).toBe(true)
  })

  it('HTML 注入安全：标题/描述/域名只走文本节点，不生成可执行 DOM', () => {
    const payload = '<img src=x onerror="window.__oas_x=1">'
    const el = mount({
      portal: 'off',
      source: JSON.stringify({
        title: payload,
        description: payload,
        domain: payload,
        url: 'javascript:window.__oas_x=1',
        icon: 'javascript:alert(1)',
      }),
    })
    triggerOf(el).click()
    const card = cardOf(el)
    expect(card.querySelector('img[src="x"]')).toBeNull()
    expect(card.querySelector('[onerror]')).toBeNull()
    expect(card.querySelector('a')).toBeNull()
    expect(card.querySelector('[part="source-title"]')!.textContent).toContain(payload)
    expect(card.textContent).toContain(payload)
  })

  it('受控 open：宿主写属性静默吸收不回派；内部点击切换派发 oas-open-change / oas-click', () => {
    const el = mount({ source: JSON.stringify(SOURCE), portal: 'off' })
    const openChanges: boolean[] = []
    const clicks: Array<{ number: unknown; source: CitationSource; sources: CitationSource[]; hasEvent: boolean }> = []
    el.addEventListener('oas-open-change', (e) => openChanges.push((e as CustomEvent).detail.open))
    el.addEventListener('oas-click', (e) => {
      const detail = (e as CustomEvent).detail
      clicks.push({
        number: detail.number,
        source: detail.source,
        sources: detail.sources,
        hasEvent: detail.originalEvent instanceof Event,
      })
    })

    // 宿主写 open 属性：静默吸收，不回派 open-change
    el.setAttribute('open', '')
    expect(cardOf(el).getAttribute('aria-hidden')).toBe('false')
    expect(triggerOf(el).getAttribute('aria-expanded')).toBe('true')
    expect(openChanges).toEqual([])
    el.removeAttribute('open')
    expect(cardOf(el).getAttribute('aria-hidden')).toBe('true')
    expect(openChanges).toEqual([])

    // property 通道同样静默
    el.open = true
    expect(cardOf(el).getAttribute('aria-hidden')).toBe('false')
    expect(openChanges).toEqual([])
    el.open = false
    expect(cardOf(el).getAttribute('aria-hidden')).toBe('true')
    expect(openChanges).toEqual([])

    // 内部点击切换：派发 oas-click 与 oas-open-change
    triggerOf(el).click()
    expect(openChanges).toEqual([true])
    expect(cardOf(el).getAttribute('aria-hidden')).toBe('false')
    expect(triggerOf(el).getAttribute('aria-expanded')).toBe('true')
    expect(clicks).toHaveLength(1)
    expect(clicks[0]).toMatchObject({
      number: 1,
      source: { title: SOURCE.title, url: SOURCE.url },
      hasEvent: true,
    })
    expect(clicks[0]!.sources).toHaveLength(1)

    triggerOf(el).click()
    expect(openChanges).toEqual([true, false])
    expect(clicks).toHaveLength(2)
    expect(cardOf(el).getAttribute('aria-hidden')).toBe('true')
  })

  it('断连态写 open：不压 Esc 层、不挂 document 监听；开态断连再改属性无幽灵层', () => {
    const addSpy = vi.spyOn(document, 'addEventListener')
    const detached = mount({ source: JSON.stringify(SOURCE), portal: 'off' })
    detached.remove()
    addSpy.mockClear()
    detached.setAttribute('open', '')
    expect(
      addSpy.mock.calls.some(([type]) => type === 'keydown' || type === 'pointerdown' || type === 'focusin'),
      '断连写 open 不挂 Esc/document 监听',
    ).toBe(false)
    const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    document.dispatchEvent(ev)
    expect(ev.defaultPrevented, '断连写 open 不压幽灵 Esc 层').toBe(false)

    // 开态断连（已压栈）→ 断连清理释放；再改属性仍不产生幽灵层
    const live = mount({ source: JSON.stringify(SOURCE), portal: 'off' })
    triggerOf(live).click()
    expect(live.hasAttribute('open')).toBe(true)
    live.remove()
    addSpy.mockClear()
    live.removeAttribute('open')
    live.setAttribute('open', '')
    expect(
      addSpy.mock.calls.some(([type]) => type === 'keydown' || type === 'pointerdown' || type === 'focusin'),
      '开态断连后改属性不重新挂全局监听',
    ).toBe(false)
    const ev2 = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    document.dispatchEvent(ev2)
    expect(ev2.defaultPrevented, '无幽灵 Esc 层').toBe(false)
  })

  it('disabled 与空态：不可点、aria-disabled、不打开空卡', () => {
    const disabled = mount({ source: JSON.stringify(SOURCE), disabled: '', portal: 'off' })
    expect(triggerOf(disabled).disabled).toBe(true)
    expect(triggerOf(disabled).getAttribute('aria-disabled')).toBe('true')
    const events: string[] = []
    disabled.addEventListener('oas-click', () => events.push('click'))
    disabled.addEventListener('oas-open-change', () => events.push('open'))
    triggerOf(disabled).click()
    expect(events).toEqual([])
    expect(cardOf(disabled).getAttribute('aria-hidden')).toBe('true')
    // 宿主强行写 open 也不打开
    disabled.setAttribute('open', '')
    expect(cardOf(disabled).getAttribute('aria-hidden')).toBe('true')
    expect(disabled.hasAttribute('open')).toBe(false)

    const empty = mount()
    expect(empty.hasAttribute('data-empty')).toBe(true)
    expect(triggerOf(empty).getAttribute('aria-disabled')).toBe('true')
    expect(triggerOf(empty).getAttribute('aria-label')).toBe('暂无出处')
    expect(empty.shadowRoot!.querySelector('[part="number"]')!.textContent).toBe('?')
    triggerOf(empty).click()
    expect(empty.hasAttribute('open')).toBe(false)
    expect(cardOf(empty).getAttribute('aria-hidden')).toBe('true')

    const emptyLabel = mount({ variant: 'label' })
    expect(emptyLabel.shadowRoot!.querySelector('.label-text')!.textContent).toBe('暂无出处')

    const css = readShadowStyleText(empty.shadowRoot!)
    expect(css).toContain(':host([disabled])')
    expect(css).toContain(':host([data-empty])')
  })

  it('图标降级：icon 加载失败与危险 icon 回退内置 SVG，无 URL 时用文档图标', () => {
    const el = mount({ variant: 'label', source: JSON.stringify(SOURCE) })
    const img = el.shadowRoot!.querySelector<HTMLImageElement>('.icon-img')!
    const linkSvg = el.shadowRoot!.querySelector<Element>('.icon-svg-link')!
    const docSvg = el.shadowRoot!.querySelector<Element>('.icon-svg-doc')!
    expect(img.hidden).toBe(false)
    expect(linkSvg.hasAttribute('hidden')).toBe(true)
    expect(docSvg.hasAttribute('hidden')).toBe(true)

    img.dispatchEvent(new Event('error'))
    expect(img.hidden).toBe(true)
    expect(linkSvg.hasAttribute('hidden')).toBe(false)

    const unsafe = mount({
      variant: 'label',
      source: JSON.stringify({ title: '危险图标', icon: 'javascript:alert(1)', url: 'https://example.com' }),
    })
    expect(unsafe.shadowRoot!.querySelector<HTMLImageElement>('.icon-img')!.hidden).toBe(true)
    expect(unsafe.shadowRoot!.querySelector<Element>('.icon-svg-link')!.hasAttribute('hidden')).toBe(false)

    const docIcon = mount({
      variant: 'label',
      source: JSON.stringify({ title: '无链接来源' }),
    })
    expect(docIcon.shadowRoot!.querySelector<HTMLImageElement>('.icon-img')!.hidden).toBe(true)
    expect(docIcon.shadowRoot!.querySelector<Element>('.icon-svg-doc')!.hasAttribute('hidden')).toBe(false)

    // 预览卡出处项图标同样回退内置 SVG
    const multi = mount({
      portal: 'off',
      source: JSON.stringify({ title: '破图', url: 'https://example.com', icon: 'https://example.com/x.png' }),
    })
    triggerOf(multi).click()
    const sourceIcon = cardOf(multi).querySelector<HTMLElement>('.source-icon')!
    const sourceImg = sourceIcon.querySelector<HTMLImageElement>('img')!
    expect(sourceImg.tagName).toBe('IMG')
    expect(sourceImg.getAttribute('src')).toBe('https://example.com/x.png')
    expect(sourceIcon.querySelector('svg')).toBeNull()
    sourceImg.dispatchEvent(new Event('error'))
    expect(sourceIcon.querySelector('img')).toBeNull()
    const fallbackSvg = sourceIcon.querySelector('svg')
    expect(fallbackSvg?.getAttribute('class')).toBe('icon-svg icon-svg-link')
    expect(fallbackSvg?.getAttribute('viewBox')).toBe('0 0 16 16')
  })

  it('悬停延迟开合 + 进入卡片取消关闭 + 键盘聚焦打开', () => {
    vi.useFakeTimers()
    const el = mount({ source: JSON.stringify(SOURCE), portal: 'off' })
    const changes: boolean[] = []
    el.addEventListener('oas-open-change', (e) => changes.push((e as CustomEvent).detail.open))
    const trigger = triggerOf(el)
    const card = cardOf(el)

    trigger.dispatchEvent(new MouseEvent('mouseenter'))
    vi.advanceTimersByTime(80)
    expect(card.getAttribute('aria-hidden')).toBe('true')
    vi.advanceTimersByTime(120)
    expect(card.getAttribute('aria-hidden')).toBe('false')
    expect(changes).toEqual([true])

    // 移出触发器 → 关闭延迟；进入卡片取消关闭
    trigger.dispatchEvent(new MouseEvent('mouseleave'))
    vi.advanceTimersByTime(60)
    card.dispatchEvent(new MouseEvent('mouseenter'))
    vi.advanceTimersByTime(500)
    expect(card.getAttribute('aria-hidden')).toBe('false')

    // 卡片移出 → 延迟关闭
    card.dispatchEvent(new MouseEvent('mouseleave'))
    vi.advanceTimersByTime(300)
    expect(card.getAttribute('aria-hidden')).toBe('true')
    expect(changes).toEqual([true, false])

    // 键盘聚焦直接打开
    trigger.focus()
    expect(card.getAttribute('aria-hidden')).toBe('false')
    expect(changes).toEqual([true, false, true])

    // 焦点移出到外部控件关闭；移入卡片内部保持打开
    const link = card.querySelector<HTMLElement>('a[part="source-link"]')!
    const outside = document.createElement('button')
    document.body.appendChild(outside)
    trigger.dispatchEvent(new FocusEvent('focusout', { relatedTarget: link }))
    expect(card.getAttribute('aria-hidden')).toBe('false')
    trigger.dispatchEvent(new FocusEvent('focusout', { relatedTarget: outside }))
    expect(card.getAttribute('aria-hidden')).toBe('true')
  })

  it('焦点落空（relatedTarget=null）：卡内 pointerdown 不误关；真正离开组件与 Tab 移出仍收起', async () => {
    vi.useFakeTimers()
    const el = mount({ source: JSON.stringify(SOURCE), portal: 'off' })
    const trigger = triggerOf(el)
    const card = cardOf(el)

    // 焦点真正离开组件（trigger 失焦、activeElement 落到 body）：延迟微任务判定后收起
    trigger.focus()
    expect(card.getAttribute('aria-hidden')).toBe('false')
    trigger.blur()
    trigger.dispatchEvent(new FocusEvent('focusout', { relatedTarget: null }))
    await Promise.resolve()
    expect(card.getAttribute('aria-hidden')).toBe('true')

    // 重新打开；卡内 pointerdown（点击不可聚焦文字/空白区）后焦点落空不得误关
    trigger.focus()
    expect(card.getAttribute('aria-hidden')).toBe('false')
    card.dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true }))
    trigger.blur()
    trigger.dispatchEvent(new FocusEvent('focusout', { relatedTarget: null }))
    await Promise.resolve()
    expect(card.getAttribute('aria-hidden')).toBe('false')

    // 深焦点仍在卡片内（如卡内链接获得焦点时重置）：同样保持打开
    const link = card.querySelector<HTMLElement>('a[part="source-link"]')!
    link.focus()
    card.dispatchEvent(new FocusEvent('focusout', { relatedTarget: null }))
    await Promise.resolve()
    expect(card.getAttribute('aria-hidden')).toBe('false')

    // 键盘焦点进入组件之外的控件（Tab 移出）：focusin 外部控件即收起
    const outside = document.createElement('button')
    document.body.appendChild(outside)
    outside.focus()
    outside.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: true }))
    expect(card.getAttribute('aria-hidden')).toBe('true')

    // 指针标记清除并过时间窗后，relatedTarget=null 且深焦点不在组件 → 收起
    trigger.focus()
    expect(card.getAttribute('aria-hidden')).toBe('false')
    card.dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true }))
    document.dispatchEvent(new Event('pointerup', { bubbles: true }))
    vi.advanceTimersByTime(500)
    trigger.blur()
    trigger.dispatchEvent(new FocusEvent('focusout', { relatedTarget: null }))
    await Promise.resolve()
    expect(card.getAttribute('aria-hidden')).toBe('true')
  })

  it('Esc：共享 Esc 层消费不穿透，焦点在卡内时回焦触发器', () => {
    const el = mount({ source: JSON.stringify(SOURCE), portal: 'off' })
    const changes: boolean[] = []
    el.addEventListener('oas-open-change', (e) => changes.push((e as CustomEvent).detail.open))
    triggerOf(el).click()
    const link = cardOf(el).querySelector<HTMLElement>('a[part="source-link"]')!
    link.focus()
    const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    document.dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(true)
    expect(cardOf(el).getAttribute('aria-hidden')).toBe('true')
    expect(changes).toEqual([true, false])
    expect(el.shadowRoot!.activeElement).toBe(triggerOf(el))

    // 关闭态 Esc 不消费、不抛错
    const again = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    document.dispatchEvent(again)
    expect(again.defaultPrevented).toBe(false)
  })

  it('键盘入卡：展开态 ArrowDown / Enter / Space 聚焦首个来源链接，无链接聚焦 tabindex=-1 卡片', () => {
    const el = mount({ source: JSON.stringify(SOURCE), portal: 'off' })
    const trigger = triggerOf(el)
    trigger.click()
    const card = cardOf(el)
    expect(card.getAttribute('tabindex')).toBe('-1')
    const link = card.querySelector<HTMLElement>('a[part="source-link"]')!
    for (const key of ['ArrowDown', 'Enter', ' ']) {
      trigger.focus()
      const ev = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
      trigger.dispatchEvent(ev)
      expect(ev.defaultPrevented, `${key} 入卡消费按键`).toBe(true)
      expect(el.shadowRoot!.activeElement, `${key} 聚焦来源链接`).toBe(link)
    }
    // 关闭态不拦截 Enter/Space（让原生 button 激活开卡）
    trigger.click()
    expect(card.getAttribute('aria-hidden')).toBe('true')
    const closedEv = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    trigger.dispatchEvent(closedEv)
    expect(closedEv.defaultPrevented).toBe(false)

    // 无链接来源：聚焦卡片本体
    const noLink = mount({ source: JSON.stringify({ title: '无链接' }), portal: 'off' })
    triggerOf(noLink).click()
    const ev = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })
    triggerOf(noLink).dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(true)
    expect(noLink.shadowRoot!.activeElement).toBe(cardOf(noLink))
  })

  it('oas-click 内宿主写 open 不被内部取反覆盖', () => {
    const el = mount({ source: JSON.stringify(SOURCE), portal: 'off' })
    el.addEventListener('oas-click', () => {
      el.open = true
    })
    triggerOf(el).click()
    expect(el.hasAttribute('open'), '宿主在 oas-click 中置 open=true 后保持打开').toBe(true)
    expect(cardOf(el).getAttribute('aria-hidden')).toBe('false')

    // 反向：开态点击时宿主在 oas-click 中收合 open=false，不被内部重新打开
    const closeEl = mount({ source: JSON.stringify(SOURCE), portal: 'off' })
    closeEl.open = true
    closeEl.addEventListener('oas-click', () => {
      closeEl.open = false
    })
    triggerOf(closeEl).click()
    expect(closeEl.hasAttribute('open'), '宿主在 oas-click 中置 open=false 后保持收起').toBe(false)
    expect(cardOf(closeEl).getAttribute('aria-hidden')).toBe('true')
  })

  it('property 序列化兜底：JSON.stringify 返回 undefined / 抛错时不写 "undefined"', () => {
    const el = mount({ source: JSON.stringify(SOURCE) })
    el.source = { toJSON: () => undefined } as unknown as CitationSource
    expect(el.getAttribute('source')).toBe(JSON.stringify(SOURCE))
    el.sources = [{ toJSON: () => undefined }] as unknown as CitationSource[]
    // 数组内 undefined 序列化为 null，保留字符串但不写裸 "undefined"
    expect(el.getAttribute('sources')).not.toBe('undefined')
    const thrower = mount()
    thrower.source = {
      toJSON: () => {
        throw new Error('boom')
      },
    } as unknown as CitationSource
    expect(thrower.hasAttribute('source')).toBe(false)
  })

  it('coarse pointer：focusout 豁免不关卡、tap 切换开合、外点关闭；pointercancel 参与清理', () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query) =>
        ({
          matches: query.includes('coarse'),
          media: query,
          onchange: null,
          addListener() {},
          removeListener() {},
          addEventListener() {},
          removeEventListener() {},
          dispatchEvent() {
            return false
          },
        }) as unknown as MediaQueryList,
    )
    const addSpy = vi.spyOn(document, 'addEventListener')
    const removeSpy = vi.spyOn(document, 'removeEventListener')
    const el = mount({ source: JSON.stringify(SOURCE), portal: 'off' })
    const trigger = triggerOf(el)
    const card = cardOf(el)

    trigger.focus()
    expect(card.getAttribute('aria-hidden'), 'coarse 下 focus 不自动开卡').toBe('true')
    trigger.click()
    expect(card.getAttribute('aria-hidden')).toBe('false')
    expect(addSpy.mock.calls.some(([type]) => type === 'pointercancel')).toBe(true)

    // focusout 在粗指针下豁免（统一走 tap/外点/Esc）
    trigger.dispatchEvent(new FocusEvent('focusout', { relatedTarget: null }))
    trigger.dispatchEvent(new FocusEvent('focusout', { relatedTarget: document.body }))
    expect(card.getAttribute('aria-hidden')).toBe('false')

    // 外点 pointerdown 仍可关闭并摘除含 pointercancel 的全局监听
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true }))
    expect(card.getAttribute('aria-hidden')).toBe('true')
    expect(removeSpy.mock.calls.some(([type]) => type === 'pointercancel')).toBe(true)
  })

  it('pointercancel 与 pointerup 同样清理卡内指针标记', async () => {
    const el = mount({ source: JSON.stringify(SOURCE), portal: 'off' })
    const trigger = triggerOf(el)
    const card = cardOf(el)
    trigger.focus()
    expect(card.getAttribute('aria-hidden')).toBe('false')
    card.dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true }))
    document.dispatchEvent(new Event('pointercancel', { bubbles: true }))
    trigger.blur()
    trigger.dispatchEvent(new FocusEvent('focusout', { relatedTarget: null }))
    await Promise.resolve()
    expect(card.getAttribute('aria-hidden'), 'pointercancel 清理标记后焦点真正离开 → 收起').toBe('true')
  })

  it('Esc 回焦：默认插槽内嵌嵌套 shadow 控件聚焦时同样回焦触发器', () => {
    const el = mount({ source: JSON.stringify(SOURCE), portal: 'off' })
    const wrapper = document.createElement('div')
    const shadow = wrapper.attachShadow({ mode: 'open' })
    const inner = document.createElement('button')
    inner.textContent = '嵌套按钮'
    shadow.appendChild(inner)
    el.appendChild(wrapper)
    triggerOf(el).click()
    inner.focus()
    const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    document.dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(true)
    expect(cardOf(el).getAttribute('aria-hidden')).toBe('true')
    expect(el.shadowRoot!.activeElement).toBe(triggerOf(el))
  })

  it('开态追加 description 插槽触发位置重算', async () => {
    const posSpy = vi.spyOn(OASCitation.prototype as unknown as { position: () => void }, 'position')
    const el = mount({ source: JSON.stringify(SOURCE), portal: 'off' })
    triggerOf(el).click()
    const card = cardOf(el)
    expect(card.style.maxHeight).toMatch(/^\d+px$/)
    const before = posSpy.mock.calls.length
    const p = document.createElement('p')
    p.setAttribute('slot', 'description')
    p.textContent = '追加描述'
    el.appendChild(p)
    await flushSlotChange()
    if (posSpy.mock.calls.length === before) {
      el.shadowRoot!.querySelector('slot[name="description"]')!.dispatchEvent(new Event('slotchange'))
    }
    expect(posSpy.mock.calls.length, '开态插槽变化触发 position 重算').toBeGreaterThan(before)
    expect(card.querySelector<HTMLElement>('.desc-slot')!.hidden).toBe(false)
    posSpy.mockRestore()
  })

  it('外点 pointerdown 关闭；卡内 pointerdown 不关闭', () => {
    const el = mount({ source: JSON.stringify(SOURCE), portal: 'off' })
    triggerOf(el).click()
    const card = cardOf(el)
    const link = card.querySelector<HTMLElement>('a[part="source-link"]')!
    link.dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true }))
    expect(card.getAttribute('aria-hidden')).toBe('false')
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true }))
    expect(card.getAttribute('aria-hidden')).toBe('true')
  })

  it('默认 portal：打开挂入 .oas-portal-citation，关闭与断连还原、零孤儿宿主', () => {
    const el = mount({ source: JSON.stringify(SOURCE) })
    triggerOf(el).click()
    const host = findPortalHost(el)
    expect(host?.tagName).toBe('DIV')
    expect(host?.hasAttribute('data-oas-citation-portal')).toBe(true)
    expect(host?.classList.contains('oas-portal-citation')).toBe(true)
    expect(host!.parentNode).toBe(document.body)
    expect(host!.shadowRoot!.contains(cardOf(el))).toBe(true)
    expect(el.shadowRoot!.contains(cardOf(el))).toBe(false)

    // 关闭后宿主回收、卡片回到组件 shadow
    el.removeAttribute('open')
    expect(findPortalHost(el)).toBeNull()
    expect(el.shadowRoot!.contains(cardOf(el))).toBe(true)

    // 再开后直接断连：会话销毁、宿主零残留、卡片还原
    triggerOf(el).click()
    const reopened = findPortalHost(el)
    expect(reopened?.hasAttribute('data-oas-citation-portal')).toBe(true)
    expect(reopened?.parentNode).toBe(document.body)
    el.remove()
    expect(document.querySelectorAll('.oas-portal-citation').length).toBe(0)
    expect(el.shadowRoot!.contains(cardOf(el))).toBe(true)
  })

  it('portal="off" 原位；append-to 显式目标优先；内嵌他组件 shadow 恒原位', () => {
    const off = mount({ source: JSON.stringify(SOURCE), portal: 'off' })
    triggerOf(off).click()
    expect(findPortalHost(off)).toBeNull()
    expect(off.shadowRoot!.contains(cardOf(off))).toBe(true)
    expect(cardOf(off).style.top).not.toBe('')
    expect(cardOf(off).style.left).not.toBe('')

    const target = document.createElement('div')
    target.id = 'citation-target'
    document.body.appendChild(target)
    const appended = mount({ source: JSON.stringify(SOURCE), 'append-to': '#citation-target' })
    triggerOf(appended).click()
    const host = findPortalHost(appended)
    expect(host?.tagName).toBe('DIV')
    expect(host?.hasAttribute('data-oas-citation-portal')).toBe(true)
    expect(host!.parentNode).toBe(target)
    // 目标未命中回退原位
    const missing = mount({ source: JSON.stringify(SOURCE), 'append-to': '#does-not-exist' })
    triggerOf(missing).click()
    expect(findPortalHost(missing)).toBeNull()
    expect(missing.shadowRoot!.contains(cardOf(missing))).toBe(true)

    // 内嵌他组件 shadow：getRootNode() !== document 恒原位
    const wrapper = document.createElement('div')
    document.body.appendChild(wrapper)
    const innerRoot = wrapper.attachShadow({ mode: 'open' })
    const nested = new OASCitation()
    nested.setAttribute('source', JSON.stringify(SOURCE))
    innerRoot.appendChild(nested)
    mounted.push(nested)
    triggerOf(nested).click()
    expect(findPortalHost(nested)).toBeNull()
    expect(nested.shadowRoot!.contains(cardOf(nested))).toBe(true)
  })

  it('description 与默认插槽：有内容显示包裹层、空时隐藏', async () => {
    const el = mount(
      { source: JSON.stringify(SOURCE), portal: 'off' },
      '<p slot="description">自定义描述</p><span>引用片段</span>',
    )
    await flushSlotChange()
    const descSlot = el.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="description"]')!
    const hostSlot = el.shadowRoot!.querySelector<HTMLSlotElement>('slot:not([name])')!
    expect(descSlot.assignedNodes()).toHaveLength(1)
    expect(hostSlot.assignedNodes().some((n) => (n.textContent ?? '').includes('引用片段'))).toBe(true)
    const descWrap = el.shadowRoot!.querySelector<HTMLElement>('.desc-slot')!
    const bodyWrap = el.shadowRoot!.querySelector<HTMLElement>('.body-slot')!
    expect(descWrap.hidden).toBe(false)
    expect(bodyWrap.hidden).toBe(false)

    const plain = mount({ source: JSON.stringify(SOURCE), portal: 'off' })
    await flushSlotChange()
    expect(plain.shadowRoot!.querySelector<HTMLElement>('.desc-slot')!.hidden).toBe(true)
    expect(plain.shadowRoot!.querySelector<HTMLElement>('.body-slot')!.hidden).toBe(true)
  })

  it('portal 期间桥接 description / 默认插槽进宿主 light DOM，关闭还原原位', () => {
    const el = mount(
      { source: JSON.stringify(SOURCE) },
      '<p id="cite-desc" slot="description">插槽描述</p><span id="cite-body">引用片段</span>',
    )
    triggerOf(el).click()
    const host = findPortalHost(el)
    expect(host?.hasAttribute('data-oas-citation-portal')).toBe(true)
    expect(host?.querySelector('#cite-desc')?.tagName).toBe('P')
    expect(host?.querySelector('#cite-desc')?.textContent).toBe('插槽描述')
    expect(host?.querySelector('#cite-body')?.tagName).toBe('SPAN')
    expect(host?.querySelector('#cite-body')?.textContent).toBe('引用片段')
    expect(el.querySelector('#cite-desc')).toBeNull()
    expect(cardOf(el).getAttribute('aria-hidden')).toBe('false')

    el.removeAttribute('open')
    expect(findPortalHost(el)).toBeNull()
    expect([...el.children].map((child) => child.id)).toEqual(['cite-desc', 'cite-body'])
  })

  it('portal 插槽桥接选择器收紧：仅直接子级 description/默认插槽元素，嵌套同名 slot 与 script/style 不搬', () => {
    const el = mount({ source: JSON.stringify(SOURCE) })
    const nested = document.createElement('div')
    nested.setAttribute('slot', 'icon')
    const nestedSlot = document.createElement('p')
    nestedSlot.setAttribute('slot', 'description')
    nestedSlot.id = 'nested-desc'
    nestedSlot.textContent = '嵌套同名'
    nested.appendChild(nestedSlot)
    el.appendChild(nested)
    const styleEl = document.createElement('style')
    styleEl.textContent = '.x{}'
    el.appendChild(styleEl)
    const direct = document.createElement('p')
    direct.setAttribute('slot', 'description')
    direct.id = 'direct-desc'
    direct.textContent = '直接描述'
    el.appendChild(direct)

    triggerOf(el).click()
    const host = findPortalHost(el)!
    expect(host.querySelector('#direct-desc')?.textContent).toBe('直接描述')
    expect(host.querySelector('#nested-desc')).toBeNull()
    expect(el.querySelector('#nested-desc')?.parentElement).toBe(nested)
    expect(el.querySelector('#nested-desc')?.textContent).toBe('嵌套同名')
    expect(host.querySelector('style')).toBeNull()
    expect(styleEl.parentNode).toBe(el)
  })

  it('portal 插槽桥接：打开期间新增 slotted 节点只桥接一次、无 update 回环抖动', async () => {
    const spy = vi.spyOn(OASCitation.prototype as unknown as { update: () => void }, 'update')
    const el = mount({ source: JSON.stringify(SOURCE) }, '<p slot="description">初始描述</p>')
    triggerOf(el).click()
    await flushSlotChange()
    const host = findPortalHost(el)!
    const bridgedDesc = host.querySelector('[slot="description"]')
    expect(bridgedDesc?.tagName).toBe('P')
    expect(bridgedDesc?.textContent).toBe('初始描述')
    const afterOpen = spy.mock.calls.length

    const extra = document.createElement('span')
    extra.id = 'extra-slot'
    extra.textContent = '追加片段'
    el.appendChild(extra)
    await flushSlotChange()
    const extraSlot = host.querySelector('#extra-slot')
    expect(extraSlot?.tagName).toBe('SPAN')
    expect(extraSlot?.textContent).toBe('追加片段')
    expect(el.querySelector('#extra-slot')).toBeNull()
    const afterBridge = spy.mock.calls.length
    await new Promise((r) => setTimeout(r, 30))
    expect(spy.mock.calls.length, '桥接搬出不得自触发 update 回环').toBe(afterBridge)
    // slotBridgeObserver 只补 bridgeSlots，onHostMutation 统一触发唯一一次 update
    expect(afterBridge - afterOpen, '新增 slotted 节点只触发一次桥接 update').toBeLessThanOrEqual(2)
    expect(document.querySelectorAll('.oas-portal-citation').length).toBe(1)
    spy.mockRestore()
  })

  it('DSD 水合：结构匹配直接接管不重建，残缺快照回退 render', () => {
    const w = window as Window & { __OAS_SSR__?: boolean }
    w.__OAS_SSR__ = true
    let snapshot = ''
    try {
      const ref = mount({ source: JSON.stringify(SOURCE), number: '2' })
      snapshot = ref.shadowRoot!.innerHTML
      ref.remove()
    } finally {
      delete w.__OAS_SSR__
    }

    const hydrated = new OASCitation()
    hydrated.setAttribute('source', JSON.stringify(SOURCE))
    hydrated.setAttribute('number', '2')
    hydrated.shadowRoot!.innerHTML = `<meta data-oas-ssr="oas-citation" data-oas-ssr-v="1">${snapshot}`
    const triggerRef = hydrated.shadowRoot!.querySelector('[part="trigger"]')
    document.body.appendChild(hydrated)
    mounted.push(hydrated)
    expect(hydrated.shadowRoot!.querySelector('style')).toBeNull()
    expect(hydrated.shadowRoot!.adoptedStyleSheets.length).toBeGreaterThanOrEqual(1)
    expect(hydrated.shadowRoot!.querySelector('[part="trigger"]'), 'shadow 未重建（锚点节点保持）').toBe(triggerRef)
    expect(hydrated.shadowRoot!.querySelector('meta[data-oas-ssr]')).toBeNull()
    expect(hydrated.shadowRoot!.querySelectorAll('[part="trigger"]')).toHaveLength(1)
    expect(hydrated.shadowRoot!.querySelector('[part="number"]')!.textContent).toBe('2')

    const broken = new OASCitation()
    broken.setAttribute('source', JSON.stringify(SOURCE))
    broken.shadowRoot!.innerHTML = '<meta data-oas-ssr="oas-citation" data-oas-ssr-v="1"><div part="trigger"></div>'
    document.body.appendChild(broken)
    mounted.push(broken)
    expect(broken.shadowRoot!.querySelectorAll('[part="card"]')).toHaveLength(1)
    expect(broken.shadowRoot!.querySelector('meta[data-oas-ssr]')).toBeNull()
  })

  it('样式契约：token 无硬编码色、焦点环走 --oas-focus-ring、强制色与减弱动效兜底', () => {
    const el = mount({ source: JSON.stringify(SOURCE) })
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    expect(css).not.toMatch(/rgba?\(/)
    expect(css).toContain('box-shadow: var(--oas-focus-ring)')
    expect(css).not.toMatch(/outline:\s*var\(--oas-focus-ring\)/)
    expect(css).toContain(':focus-visible')
    expect(css).toMatch(/@media\s*\(forced-colors:\s*active\)/)
    expect(css).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)/)
    expect(css).toContain(':host([hidden])')
    // forced-colors 焦点环实线 outline 回退（WCAG 2.4.7）
    const forced = css.slice(css.indexOf('@media (forced-colors: active)'))
    expect(forced).toContain('.trigger:focus-visible')
    expect(forced).toContain('.source-link:focus-visible')
    expect(forced).toContain('outline: 1px solid CanvasText')
    expect(forced).toContain('outline-offset: 1px')
    expect(forced).toContain('box-shadow: none')
    // 卡片高度约束与内部滚动
    expect(css).toContain('overflow-y: auto')
    expect(css).toContain('overscroll-behavior: contain')
    expect(css).toContain('max-height: calc(100dvh - 16px)')
    // 公开定制变量在 :host 暴露
    for (const name of [
      '--oas-citation-color',
      '--oas-citation-bg',
      '--oas-citation-border',
      '--oas-citation-radius',
      '--oas-citation-number-size',
      '--oas-citation-label-max-width',
      '--oas-citation-card-width',
    ]) {
      expect(css, `:host 应暴露 ${name}`).toContain(`${name}:`)
    }
  })

  it('i18n 可访问名：zh-CN 与 en 切换后刷新', () => {
    const el = mount({ source: JSON.stringify(SOURCE) })
    expect(triggerOf(el).getAttribute('aria-label')).toBe('引用 1：OAS-UI 工程规范')
    setLocale(en)
    expect(triggerOf(el).getAttribute('aria-label')).toBe('Citation 1: OAS-UI 工程规范')
    const multi = mount({ sources: JSON.stringify(MULTI.slice(0, 2)) })
    expect(triggerOf(multi).getAttribute('aria-label')).toBe('Citation 2: 安全来源 (2 sources)')
    setLocale('zh-CN')
    expect(triggerOf(el).getAttribute('aria-label')).toBe('引用 1：OAS-UI 工程规范')
  })

  it('滚动/缩放开态跟随触发器重新定位（挂载 window 监听，关闭后拆除）', () => {
    const addSpy = vi.spyOn(window, 'addEventListener')
    const removeSpy = vi.spyOn(window, 'removeEventListener')
    const el = mount({ source: JSON.stringify(SOURCE), portal: 'off' })
    triggerOf(el).click()
    expect(addSpy.mock.calls.some(([type]) => type === 'scroll')).toBe(true)
    expect(addSpy.mock.calls.some(([type]) => type === 'resize')).toBe(true)
    el.removeAttribute('open')
    expect(removeSpy.mock.calls.some(([type]) => type === 'scroll')).toBe(true)
  })
})
