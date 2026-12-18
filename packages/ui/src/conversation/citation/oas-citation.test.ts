import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setLocale } from '@oas-ui/i18n'
import en from '@oas-ui/i18n/en'
import { OASCitation, type CitationSource } from './index.js'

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
    expect(el.shadowRoot!.querySelector('[part="host"]')).not.toBeNull()
    expect(el.shadowRoot!.querySelector('[part="number"]')!.textContent).toBe('1')
    expect(el.shadowRoot!.querySelector('[part="icon"]')).not.toBeNull()
    expect(el.shadowRoot!.querySelector('[part="label"]')).not.toBeNull()
    expect(el.shadowRoot!.querySelector('[part="card"]')).not.toBeNull()
    const css = el.shadowRoot!.querySelector('style')!.textContent!
    expect(css).toContain(':host([variant="number"])')
    expect(css).toContain(':host([variant="label"])')
    expect(css).toContain('vertical-align: super')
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
    const css = el.shadowRoot!.querySelector('style')!.textContent!
    expect(css).toContain('text-overflow: ellipsis')
    expect(css).toContain('white-space: nowrap')

    const slotted = mount({ variant: 'label', source: JSON.stringify(SOURCE) }, '<span slot="title">自定义标题</span>')
    const titleSlot = slotted.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="title"]')!
    expect(titleSlot.assignedNodes()).toHaveLength(1)
    // 可访问名仍以数据标题为准
    expect(triggerOf(slotted).getAttribute('aria-label')).toContain('OAS-UI 工程规范')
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

    const css = empty.shadowRoot!.querySelector('style')!.textContent!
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
    expect(sourceImg).not.toBeNull()
    expect(sourceIcon.querySelector('svg')).toBeNull()
    sourceImg.dispatchEvent(new Event('error'))
    expect(sourceIcon.querySelector('img')).toBeNull()
    expect(sourceIcon.querySelector('svg')).not.toBeNull()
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
    expect(host).not.toBeNull()
    expect(host!.parentNode).toBe(document.body)
    expect(host!.shadowRoot!.contains(cardOf(el))).toBe(true)
    expect(el.shadowRoot!.contains(cardOf(el))).toBe(false)

    // 关闭后宿主回收、卡片回到组件 shadow
    el.removeAttribute('open')
    expect(findPortalHost(el)).toBeNull()
    expect(el.shadowRoot!.contains(cardOf(el))).toBe(true)

    // 再开后直接断连：会话销毁、宿主零残留、卡片还原
    triggerOf(el).click()
    expect(findPortalHost(el)).not.toBeNull()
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
    expect(host).not.toBeNull()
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
    expect(host).not.toBeNull()
    expect(host!.querySelector('#cite-desc')).not.toBeNull()
    expect(host!.querySelector('#cite-body')).not.toBeNull()
    expect(el.querySelector('#cite-desc')).toBeNull()
    expect(cardOf(el).getAttribute('aria-hidden')).toBe('false')

    el.removeAttribute('open')
    expect(findPortalHost(el)).toBeNull()
    expect([...el.children].map((child) => child.id)).toEqual(['cite-desc', 'cite-body'])
  })

  it('portal 插槽桥接：打开期间新增 slotted 节点只桥接一次、无 update 回环抖动', async () => {
    const spy = vi.spyOn(OASCitation.prototype as unknown as { update: () => void }, 'update')
    const el = mount({ source: JSON.stringify(SOURCE) }, '<p slot="description">初始描述</p>')
    triggerOf(el).click()
    await flushSlotChange()
    const host = findPortalHost(el)!
    expect(host.querySelector('[slot="description"]')).not.toBeNull()
    const afterOpen = spy.mock.calls.length

    const extra = document.createElement('span')
    extra.id = 'extra-slot'
    extra.textContent = '追加片段'
    el.appendChild(extra)
    await flushSlotChange()
    expect(host.querySelector('#extra-slot')).not.toBeNull()
    expect(el.querySelector('#extra-slot')).toBeNull()
    const afterBridge = spy.mock.calls.length
    await new Promise((r) => setTimeout(r, 30))
    expect(spy.mock.calls.length, '桥接搬出不得自触发 update 回环').toBe(afterBridge)
    expect(afterBridge - afterOpen, '新增 slotted 节点只触发一次桥接 update').toBeLessThanOrEqual(2)
    expect(document.querySelectorAll('.oas-portal-citation').length).toBe(1)
    spy.mockRestore()
  })

  it('DSD 水合：结构匹配直接接管不重建，残缺快照回退 render', () => {
    const ref = mount({ source: JSON.stringify(SOURCE), number: '2' })
    const snapshot = ref.shadowRoot!.innerHTML
    ref.remove()

    const hydrated = new OASCitation()
    hydrated.setAttribute('source', JSON.stringify(SOURCE))
    hydrated.setAttribute('number', '2')
    hydrated.shadowRoot!.innerHTML = `<meta data-oas-ssr="oas-citation" data-oas-ssr-v="1">${snapshot}`
    const styleRef = hydrated.shadowRoot!.querySelector('style')
    document.body.appendChild(hydrated)
    mounted.push(hydrated)
    expect(hydrated.shadowRoot!.querySelector('style')).toBe(styleRef)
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
    const css = el.shadowRoot!.querySelector('style')!.textContent!
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    expect(css).not.toMatch(/rgba?\(/)
    expect(css).toContain('box-shadow: var(--oas-focus-ring)')
    expect(css).not.toMatch(/outline:\s*var\(--oas-focus-ring\)/)
    expect(css).toContain(':focus-visible')
    expect(css).toMatch(/@media\s*\(forced-colors:\s*active\)/)
    expect(css).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)/)
    expect(css).toContain(':host([hidden])')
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
