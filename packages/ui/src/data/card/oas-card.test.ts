import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { OASCard } from './index.js'

import { readShadowStyleText } from '@oas-ui/core/styles'
function mount(attrs: Record<string, string> = {}, slot = '<p>卡片内容</p>'): OASCard {
  const el = new OASCard()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  el.innerHTML = slot
  document.body.appendChild(el)
  return el
}

function part(el: OASCard, name: string): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`)!
}

describe('OASCard', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('渲染标题与内容', () => {
    const el = mount({ title: '卡片标题' })
    const sr = el.shadowRoot!
    expect(sr.querySelector('[part="title"]')!.textContent).toBe('卡片标题')
    expect(sr.querySelectorAll('slot:not([name])').length).toBe(1)
  })

  it('无 title 且无 extra：header 应设 hidden（逻辑层）', () => {
    const el = mount({}, '<p>卡片内容</p>')
    expect(part(el, 'header').hidden).toBe(true)
  })

  it('header[hidden] CSS 兜底：作者级 .header{display:flex} 不覆盖 hidden 属性（渲染层不空占位）', () => {
    const el = mount({}, '<p>卡片内容</p>')
    const css = readShadowStyleText(el.shadowRoot!)
    // 与 .cover[hidden] 同款兜底（46-50 行有 cover 先例，header 曾是遗漏）
    expect(css).toMatch(/\.header\[hidden\]\s*\{[^}]*display:\s*none/)
  })

  it('extra / actions 插槽包裹容器样式：::slotted 补 inline-flex + space-2 gap', () => {
    const el = mount({ title: 'T' }, '<p>正文</p>')
    const css = readShadowStyleText(el.shadowRoot!)
    const clean = css.replace(/\/\*[\s\S]*?\*\//g, '')
    const rule =
      /\.extra\s+::slotted\(\[slot='extra'\]\)\s*,\s*\.actions\s+::slotted\(\[slot='actions'\]\)\s*\{[^}]*\}/.exec(
        clean,
      )?.[0] ?? ''
    expect(rule).toMatch(/display:\s*inline-flex/)
    expect(rule).toMatch(/align-items:\s*center/)
    expect(rule).toMatch(/gap:\s*var\(--oas-space-2\)/)
  })

  it('cover-img[hidden] CSS 兜底：作者级 .cover-img{display:block} 不覆盖 hidden 属性（无 cover-src 不渲染空 src 破图占位）', () => {
    const el = mount({ title: 'T' })
    const img = el.shadowRoot!.querySelector('.cover-img')!
    // 隐藏态：无 cover-src 时 hidden 属性在位（逻辑层既有行为）
    expect(img.hasAttribute('hidden'), '无 cover-src 时 cover-img 应带 hidden 属性').toBe(true)
    // CSS 层兜底：display:block 压过 UA [hidden]，必须显式补回（与 .header[hidden] 同款）
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css, '作者层 display:block 压过 UA hidden，必须有 .cover-img[hidden] 兜底').toMatch(
      /\.cover-img\[hidden\]\s*\{[^}]*display:\s*none/,
    )
    // 非 hidden 态：基础 display 语义保持 block（有 cover-src 时正常渲染封面）
    el.setAttribute('cover-src', 'https://example.com/a.png')
    expect(img.hasAttribute('hidden')).toBe(false)
    expect(css).toMatch(/\.cover-img\s*\{[^}]*display:\s*block/)
  })

  describe('title 双通道（slot 富内容覆盖属性文本）', () => {
    it('slot 有内容时覆盖属性文本（slot 优先渲染）', () => {
      const el = mount({ title: '属性标题' }, '<span slot="title">插槽标题</span><p>正文</p>')
      const slot = el.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="title"]')!
      const fallback = el.shadowRoot!.querySelector<HTMLElement>('.title-text')!
      expect(slot.assignedNodes().length).toBe(1)
      expect(fallback.hidden).toBe(true)
      // 宿主 title 仍被吸收（吸收状态机不变）
      expect(el.hasAttribute('title')).toBe(false)
      // 标题区有标题语义：不隐藏
      expect(part(el, 'header').hidden).toBe(false)
    })

    it('仅 slot 无属性：标题区渲染 slot 内容且不隐藏', () => {
      const el = mount({}, '<span slot="title">插槽标题</span><p>正文</p>')
      const slot = el.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="title"]')!
      const fallback = el.shadowRoot!.querySelector<HTMLElement>('.title-text')!
      expect(slot.assignedNodes().length).toBe(1)
      expect(fallback.hidden).toBe(true)
      expect(part(el, 'header').hidden).toBe(false)
      expect(el.hasAttribute('title')).toBe(false)
    })

    it('双空（无 title 无 slot）：标题区隐藏逻辑保持', () => {
      const el = mount({}, '<p>正文</p>')
      const fallback = el.shadowRoot!.querySelector<HTMLElement>('.title-text')!
      expect(part(el, 'header').hidden).toBe(true)
      // 兜底 span 无文本、不隐藏（属性通道空态）
      expect(fallback.hidden).toBe(false)
      expect(fallback.textContent).toBe('')
    })

    it('动态移除 slot 内容后回落属性文本', async () => {
      const el = mount({ title: '属性标题' }, '<span slot="title">插槽标题</span>')
      const fallback = el.shadowRoot!.querySelector<HTMLElement>('.title-text')!
      expect(fallback.hidden).toBe(true)
      const node = el.querySelector('span[slot="title"]')!
      el.removeChild(node)
      await new Promise((r) => setTimeout(r, 0))
      expect(fallback.hidden).toBe(false)
      expect(fallback.textContent).toBe('属性标题')
    })
  })

  describe('title 吸收（消除宿主原生 tooltip）', () => {
    it('挂载后宿主不再残留 title 属性，标题渲染进标题区', () => {
      const el = mount({ title: '偏好设置' })
      expect(el.hasAttribute('title'), '宿主原生 title 应被吸收移除').toBe(false)
      expect(part(el, 'title').textContent).toBe('偏好设置')
      expect(part(el, 'header').hidden).toBe(false)
    })

    it('吸收触发的二次 update 幂等（标题不丢失、无死循环）', () => {
      const el = mount({ title: '偏好设置' })
      el.setAttribute('data-x', '1')
      expect(part(el, 'title').textContent).toBe('偏好设置')
      expect(el.hasAttribute('title')).toBe(false)
    })

    it('运行时改 title 属性：新值吸收渲染，宿主仍无残留', () => {
      const el = mount({ title: '旧标题' })
      el.setAttribute('title', '新标题')
      expect(part(el, 'title').textContent).toBe('新标题')
      expect(el.hasAttribute('title')).toBe(false)
    })

    it('title="" 清空标题（属性在场=宿主意图），头部隐藏', () => {
      const el = mount({ title: '偏好设置' })
      el.setAttribute('title', '')
      expect(part(el, 'title').textContent).toBe('')
      expect(part(el, 'header').hidden).toBe(true)
      expect(el.hasAttribute('title')).toBe(false)
    })

    it('el.title 属性通道（原生反射到 attribute）同样被吸收', () => {
      const el = mount()
      el.title = '编程式标题'
      expect(part(el, 'title').textContent).toBe('编程式标题')
      expect(el.hasAttribute('title')).toBe(false)
    })

    it('title 从无到有动态设置：标题区由隐藏转为渲染（消费式同步，非仅首连读取一次）', () => {
      const el = mount({}, '<p>正文</p>')
      expect(part(el, 'header').hidden).toBe(true)
      el.setAttribute('title', '动态标题')
      expect(part(el, 'header').hidden).toBe(false)
      expect(part(el, 'title').textContent).toBe('动态标题')
      expect(el.hasAttribute('title')).toBe(false)
    })
  })

  it('hoverable 映射为 shadow-hover 悬浮阴影类（兼容别名）', () => {
    const el = mount({ hoverable: '' })
    expect(part(el, 'card').classList.contains('shadow-hover')).toBe(true)
  })

  describe('封面 cover', () => {
    it('cover-src 渲染封面图并设 src/alt', () => {
      const el = mount({ 'cover-src': 'https://example.com/pic.jpg' })
      const img = el.shadowRoot!.querySelector<HTMLImageElement>('[part="cover-img"]')!
      expect(img.getAttribute('src')).toBe('https://example.com/pic.jpg')
      expect(part(el, 'cover').hasAttribute('hidden')).toBe(false)
      expect(img.hasAttribute('hidden')).toBe(false)
    })

    it('无封面时 cover 容器隐藏（不占位）', () => {
      const el = mount({})
      expect(part(el, 'cover').hasAttribute('hidden')).toBe(true)
    })

    it('cover 插槽有内容时封面区显示', () => {
      const el = mount({}, '<img slot="cover" src="x.jpg"><p>正文</p>')
      expect(part(el, 'cover').hasAttribute('hidden')).toBe(false)
      expect(el.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="cover"]')!.hasAttribute('hidden')).toBe(false)
    })

    it('cover-src 与 cover 插槽同存在时 cover-src 优先', () => {
      const el = mount({ 'cover-src': 'https://example.com/a.jpg' }, '<img slot="cover" src="b.jpg">')
      const img = el.shadowRoot!.querySelector<HTMLImageElement>('[part="cover-img"]')!
      expect(img.hasAttribute('hidden')).toBe(false)
      expect(el.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="cover"]')!.hasAttribute('hidden')).toBe(true)
    })
  })

  describe('操作区 actions', () => {
    it('actions 插槽有内容时显示，带分隔线样式', () => {
      const el = mount({}, '<oas-button slot="actions">查看</oas-button><p>正文</p>')
      expect(part(el, 'actions').hasAttribute('hidden')).toBe(false)
    })

    it('无 actions 插槽内容时隐藏', () => {
      const el = mount({})
      expect(part(el, 'actions').hasAttribute('hidden')).toBe(true)
    })
  })

  describe('clickable', () => {
    it('clickable → tabindex=0 可聚焦，不挂缺省 role（内嵌控件时不形成交互嵌套）', () => {
      const el = mount({ clickable: '' })
      expect(el.hasAttribute('role'), '缺省 role=button 会把内嵌按钮/链接裹进交互元素').toBe(false)
      expect(el.getAttribute('tabindex')).toBe('0')
    })

    it('点击整卡派发 oas-click（bubbles + composed），detail 含 originalEvent', () => {
      const el = mount({ clickable: '' })
      let fired = 0
      let detail: unknown
      el.addEventListener('oas-click', (e: Event) => {
        fired++
        detail = e
      })
      el.click()
      expect(fired).toBe(1)
      const ev = detail as CustomEvent
      expect(ev.bubbles).toBe(true)
      expect(ev.composed).toBe(true)
      expect(ev.detail).toHaveProperty('originalEvent')
    })

    it('clickable + Enter/Space 键盘触发 oas-click', () => {
      const el = mount({ clickable: '' })
      let fired = 0
      el.addEventListener('oas-click', () => fired++)
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      expect(fired).toBe(1)
      fired = 0
      el.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }))
      expect(fired).toBe(1)
    })

    it('非 clickable：无按钮语义、点击不派发 oas-click', () => {
      const el = mount({})
      let fired = 0
      el.addEventListener('oas-click', () => fired++)
      el.click()
      expect(fired).toBe(0)
      expect(el.hasAttribute('role')).toBe(false)
      expect(el.hasAttribute('tabindex')).toBe(false)
    })

    it('clickable：点击操作区内的按钮不触发整卡 oas-click', () => {
      const el = mount({ clickable: '' }, '<button slot="actions">删除</button><p>正文</p>')
      let fired = 0
      el.addEventListener('oas-click', () => fired++)
      el.querySelector('button')!.click()
      expect(fired).toBe(0)
    })

    it('clickable：点击正文（事件路径穿过包装锚点）仍派发 oas-click', () => {
      const el = mount({ clickable: '' }, '<p id="t">正文</p>')
      let fired = 0
      el.addEventListener('oas-click', () => fired++)
      // 点击 light DOM 正文：composedPath 含 shadow 内的 .card 包装锚点，
      // 包装锚点是卡自身结构，不算「内部交互元素」
      const evt = new MouseEvent('click', { bubbles: true, cancelable: true, composed: true })
      el.querySelector('#t')!.dispatchEvent(evt)
      expect(fired).toBe(1)
      expect(evt.defaultPrevented).toBe(false)
      // 再从 shadow 内部节点派发（happy-dom 下 light DOM 路径不进 shadow，双路覆盖）
      let fired2 = 0
      el.addEventListener('oas-click', () => fired2++)
      const evt2 = new MouseEvent('click', { bubbles: true, cancelable: true, composed: true })
      el.shadowRoot!.querySelector('[part="body"]')!.dispatchEvent(evt2)
      expect(fired2).toBe(1)
      expect(evt2.defaultPrevented).toBe(false)
    })

    it('href：点击正文不阻止锚点默认导航（包装锚点不算内部交互元素）', () => {
      const el = mount({ href: 'https://example.com' }, '<p id="t">正文</p>')
      const evt = new MouseEvent('click', { bubbles: true, cancelable: true, composed: true })
      el.querySelector('#t')!.dispatchEvent(evt)
      expect(evt.defaultPrevented).toBe(false)
      const evt2 = new MouseEvent('click', { bubbles: true, cancelable: true, composed: true })
      el.shadowRoot!.querySelector('[part="body"]')!.dispatchEvent(evt2)
      expect(evt2.defaultPrevented).toBe(false)
    })

    it('clickable 属性移除后恢复普通容器语义', () => {
      const el = mount({ clickable: '' })
      el.removeAttribute('clickable')
      expect(el.hasAttribute('role')).toBe(false)
      expect(el.hasAttribute('tabindex')).toBe(false)
    })
  })

  describe('样式契约（shadow CSS 断言）', () => {
    function styleText(el: OASCard): string {
      return readShadowStyleText(el.shadowRoot!)
    }

    it('shadow-hover：悬停阴影 + 指针 + 提升过渡（hoverable 映射同一套规则）', () => {
      const el = mount({ hoverable: '' })
      const css = styleText(el)
      expect(css).toMatch(/\.card\.shadow-hover\s*\{[^}]*transition:/)
      expect(css).toMatch(/\.card\.shadow-hover:hover\s*\{[^}]*box-shadow:/)
      expect(css).toMatch(/\.card\.shadow-hover:hover\s*\{[^}]*transform:/)
      expect(css).toMatch(/\.card\.shadow-hover\s*\{[^}]*cursor:\s*pointer/)
    })

    it('shadow-always：常显阴影走阴影 token', () => {
      const el = mount({ shadow: 'always' })
      const css = styleText(el)
      expect(css).toMatch(/\.card\.shadow-always\s*\{[^}]*box-shadow:\s*var\(--oas-shadow-sm\)/)
    })

    it('clickable：focus-visible 焦点环（--oas-focus-ring）', () => {
      const el = mount({ clickable: '' })
      const css = styleText(el)
      expect(css).toMatch(
        /:host\(\[clickable\]:focus-visible\)\s*\.card\s*\{[^}]*box-shadow:\s*var\(--oas-focus-ring\)/,
      )
    })

    it('封面图自适应裁切：object-fit cover + 全宽', () => {
      const el = mount({})
      const css = styleText(el)
      expect(css).toMatch(/object-fit:\s*cover/)
      expect(css).toMatch(/\.cover-img\s*\{[^}]*width:\s*100%/)
    })

    it('actions 分隔线用 border token', () => {
      const el = mount({})
      const css = styleText(el)
      expect(css).toMatch(/\.actions\s*\{[^}]*border-top:\s*1px\s+solid\s+var\(--oas-color-border\)/)
    })
  })

  describe('loading 骨架屏', () => {
    it('loading：骨架区显示、正文插槽隐藏、宿主 aria-busy', () => {
      const el = mount({ loading: '' })
      expect(part(el, 'skeleton').hasAttribute('hidden')).toBe(false)
      const bodySlot = el.shadowRoot!.querySelector<HTMLSlotElement>('slot:not([name])')!
      expect(bodySlot.hasAttribute('hidden')).toBe(true)
      expect(el.getAttribute('aria-busy')).toBe('true')
    })

    it('非 loading：骨架区隐藏、正文插槽显示', () => {
      const el = mount({})
      expect(part(el, 'skeleton').hasAttribute('hidden')).toBe(true)
      const bodySlot = el.shadowRoot!.querySelector<HTMLSlotElement>('slot:not([name])')!
      expect(bodySlot.hasAttribute('hidden')).toBe(false)
      expect(el.hasAttribute('aria-busy')).toBe(false)
    })

    it('动态切换 loading：骨架显隐跟随', () => {
      const el = mount({})
      el.setAttribute('loading', '')
      expect(part(el, 'skeleton').hasAttribute('hidden')).toBe(false)
      el.removeAttribute('loading')
      expect(part(el, 'skeleton').hasAttribute('hidden')).toBe(true)
    })

    it('骨架样式走 token（底色 --oas-color-bg-hover + 微光动画）', () => {
      const el = mount({ loading: '' })
      const css = readShadowStyleText(el.shadowRoot!)
      expect(css).toMatch(/var\(--oas-color-bg-hover\)/)
      expect(css).toMatch(/@keyframes\s+oas-card-sk/)
      expect(css).toMatch(/animation:/)
    })
  })

  describe('size 紧凑尺寸', () => {
    it('size="small"：正文/标题区紧凑 padding 与标题字号（CSS 契约）', () => {
      const el = mount({ size: 'small' })
      const css = readShadowStyleText(el.shadowRoot!)
      expect(css).toMatch(/:host\(\[size="small"\]\)\s*\.body[^{]*\{[^}]*padding:\s*var\(--oas-space-3\)/)
      expect(css).toMatch(/:host\(\[size="small"\]\)\s*\.title[^{]*\{[^}]*font-size:\s*var\(--oas-font-size-md\)/)
    })
  })

  describe('density 紧凑密度', () => {
    it('density 进 observedAttributes（API 扫描发现通道）', () => {
      expect(OASCard.observedAttributes).toContain('density')
    })

    it('density="compact"：内边距与分区间距同时收紧（CSS 契约，全走 token）', () => {
      const el = mount({ density: 'compact' })
      const css = readShadowStyleText(el.shadowRoot!)
      // 内边距收紧（正文 / 标题区 / 操作区）
      expect(css).toMatch(/:host\(\[density="compact"\]\)\s*\.body\s*\{[^}]*padding:\s*var\(--oas-space-2\)/)
      expect(css).toMatch(/:host\(\[density="compact"\]\)\s*\.header\s*\{[^}]*padding:\s*var\(--oas-space-2\)/)
      expect(css).toMatch(/:host\(\[density="compact"\]\)\s*\.actions[^{]*\{[^}]*padding:\s*var\(--oas-space-2\)/)
      // 分区间距收紧（header / head-row / extra 的 gap）
      expect(css).toMatch(/:host\(\[density="compact"\]\)\s*\.header\s*\{[^}]*gap:\s*var\(--oas-space-2\)/)
      expect(css).toMatch(/:host\(\[density="compact"\]\)\s*\.head-row\s*\{[^}]*gap:\s*var\(--oas-space-2\)/)
      expect(css).toMatch(/:host\(\[density="compact"\]\)\s*\.extra\s*\{[^}]*gap:\s*var\(--oas-space-1\)/)
    })

    it('默认档 density="default"/未设：正文保持常规内边距（无 compact 规则命中）', () => {
      const el = mount({})
      const css = readShadowStyleText(el.shadowRoot!)
      expect(css).toMatch(/\.body\s*\{[^}]*padding:\s*var\(--oas-space-4\)/)
    })
  })

  describe('variant 形态', () => {
    it('默认 outlined：宿主带边框 token', () => {
      const el = mount({})
      const css = readShadowStyleText(el.shadowRoot!)
      expect(css).toMatch(/:host\s*\{[^}]*border:\s*1px\s+solid\s+var\(--oas-color-border\)/)
    })

    it('variant="borderless"：无边框规则（CSS 契约）', () => {
      const el = mount({ variant: 'borderless' })
      const css = readShadowStyleText(el.shadowRoot!)
      expect(css).toMatch(/:host\(\[variant="borderless"\]\)\s*\{[^}]*border:\s*none/)
    })
  })

  describe('type 语义状态变体', () => {
    /** 主题 token 落到文档根上，happy-dom 才能把 var() 解析成可断言的颜色值 */
    const TOKENS: Record<string, string> = {
      '--oas-color-bg': '#ffffff',
      '--oas-color-border': '#e4e4e7',
      '--oas-color-primary': '#0b6cff',
      '--oas-color-success': '#16a34a',
      '--oas-color-warning': '#d97706',
      '--oas-color-danger': '#dc2626',
      '--oas-color-info-text': '#0e7490',
    }
    const setTokens = () => {
      for (const [k, v] of Object.entries(TOKENS)) document.documentElement.style.setProperty(k, v)
    }
    const clearTokens = () => {
      for (const k of Object.keys(TOKENS)) document.documentElement.style.removeProperty(k)
    }
    const styleOf = (el: OASCard) => readShadowStyleText(el.shadowRoot!)

    it('type 进 observedAttributes（API 扫描发现通道）', () => {
      expect(OASCard.observedAttributes).toContain('type')
    })

    it('CSS 契约：4 档各自 6% 语义混底 + 语义色描边（与选中态 6% 混底同口径）', () => {
      const css = styleOf(mount())
      const expectRule = (type: string, token: string) => {
        const re = new RegExp(
          `:host\\(\\[type="${type}"\\]\\)\\s*\\{[^}]*background:\\s*color-mix\\(in srgb, var\\(${token}\\) 6%, var\\(--oas-color-bg\\)\\)[^}]*border-color:\\s*var\\(${token}\\)`,
        )
        expect(css, `${type} 档混底与描边都走 ${token}`).toMatch(re)
      }
      expectRule('success', '--oas-color-success')
      expectRule('warning', '--oas-color-warning')
      expectRule('danger', '--oas-color-danger')
      // info 无本色 token：主题以 --oas-color-info-text 为本色锚
      expectRule('info', '--oas-color-info-text')
    })

    it('计算样式：4 档描边取对应语义色（var 解析后的实际值）', () => {
      setTokens()
      try {
        const cases: Array<[string, string]> = [
          ['success', TOKENS['--oas-color-success']!],
          ['warning', TOKENS['--oas-color-warning']!],
          ['danger', TOKENS['--oas-color-danger']!],
          ['info', TOKENS['--oas-color-info-text']!],
        ]
        for (const [type, color] of cases) {
          const el = mount({ type })
          expect(getComputedStyle(el).borderTopColor, `type=${type} 描边应为语义色`).toBe(color)
          el.remove()
        }
      } finally {
        clearTokens()
      }
    })

    it('缺省零漂移：无 type 时底色与描边仍是通用 token（background=bg / border=border）', () => {
      setTokens()
      try {
        const el = mount()
        const cs = getComputedStyle(el)
        expect(cs.backgroundColor).toBe(TOKENS['--oas-color-bg'])
        expect(cs.borderTopColor).toBe(TOKENS['--oas-color-border'])
        // 宿主属性面不变：不写 data-* 之类派生标记
        expect(el.hasAttribute('type')).toBe(false)
        expect(el.hasAttribute('data-type')).toBe(false)
      } finally {
        clearTokens()
      }
    })

    it('非法值静默按缺席：不命中任何语义规则（描边回落通用 border token、无告警）', () => {
      setTokens()
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      try {
        const el = mount({ type: 'weird' })
        expect(getComputedStyle(el).borderTopColor).toBe(TOKENS['--oas-color-border'])
        expect(warn).not.toHaveBeenCalled()
      } finally {
        warn.mockRestore()
        clearTokens()
      }
    })

    it('与 selected 叠加：选中态规则在 type 之后且特异性更高（选中描边 primary 优先）', () => {
      const css = styleOf(mount({ selectable: '', selected: '' }))
      // lastIndexOf：注释里也提到该选择器，真实规则在样式表靠后
      const selectedIdx = css.lastIndexOf(':host([selectable][selected])')
      const typeIdx = css.indexOf(':host([type="danger"])')
      expect(selectedIdx, '选中态规则存在').toBeGreaterThan(-1)
      expect(typeIdx, '语义规则存在').toBeGreaterThan(-1)
      expect(selectedIdx, '选中态（交互态）声明在语义态之后').toBeGreaterThan(typeIdx)
      // 选中规则自身只消费 primary：语义色不参与选中描边
      const selectedRule = css.slice(selectedIdx, css.indexOf('}', selectedIdx))
      expect(selectedRule).toContain('var(--oas-color-primary)')
      expect(selectedRule).not.toContain('--oas-color-danger')
    })

    it('计算样式：type=danger + selectable + selected 叠加时描边为 primary（选中优先）', () => {
      setTokens()
      try {
        const el = mount({ type: 'danger', selectable: '', selected: '' })
        expect(getComputedStyle(el).borderTopColor).toBe(TOKENS['--oas-color-primary'])
      } finally {
        clearTokens()
      }
    })

    it('与 variant="borderless" 叠加：语义规则只改描边色、不重开描边（无边框形态保持无框）', () => {
      const css = styleOf(mount({ type: 'success', variant: 'borderless' }))
      // borderless 走 border 简写归零；语义规则只声明 border-color（无宽度/style 声明）
      expect(css).toMatch(/:host\(\[variant="borderless"\]\)\s*\{[^}]*border:\s*none/)
      for (const type of ['success', 'warning', 'danger', 'info']) {
        const start = css.indexOf(`:host([type="${type}"])`)
        const rule = css.slice(start, css.indexOf('}', start))
        expect(rule, `${type} 档只改描边色（不重开描边宽度）`).toContain('border-color:')
        expect(rule.replace(/border-color:/g, ''), `${type} 档不含 border 简写`).not.toMatch(/(^|[^-\w])border:/)
      }
    })

    it('语义卡副文案取次级文字安全档（6% 混底属弱化背景：secondary 在该底上仅 4.4:1 < AA 4.5）', () => {
      const css = styleOf(mount({ type: 'danger', description: '副文案' }))
      // 4 档都要覆盖：逐档断言规则命中（片段相邻，grouped 规则按档列出）
      for (const type of ['success', 'warning', 'danger', 'info']) {
        expect(css, `${type} 档副文案需走 -secondary-strong`).toMatch(
          new RegExp(`:host\\(\\[type="${type}"\\]\\)\\s+\\.description`),
        )
      }
      expect(css).toMatch(/--oas-color-text-secondary-strong/)
      // 标题/正文不受语义影响：不新增 title/body 的文字色规则
      expect(css).not.toMatch(/:host\(\[type="[a-z]+"\]\)\s+\.title/)
      expect(css).not.toMatch(/:host\(\[type="[a-z]+"\]\)\s+\.body/)
    })
  })

  describe('footer 底条', () => {
    it('slot="footer" 有内容时显示，无内容隐藏', () => {
      const el = mount({}, '<p slot="footer">底条说明</p><p>正文</p>')
      expect(part(el, 'footer').hasAttribute('hidden')).toBe(false)
      const empty = mount({})
      expect(part(empty, 'footer').hasAttribute('hidden')).toBe(true)
    })

    it('footer 与 actions 是两个独立底区，可同时存在', () => {
      const el = mount({}, '<button slot="actions">操作</button><p slot="footer">说明</p><p>正文</p>')
      expect(part(el, 'actions').hasAttribute('hidden')).toBe(false)
      expect(part(el, 'footer').hasAttribute('hidden')).toBe(false)
    })

    it('footer 分隔线用 border token', () => {
      const el = mount({})
      const css = readShadowStyleText(el.shadowRoot!)
      expect(css).toMatch(/\.footer\s*\{[^}]*border-top:\s*1px\s+solid\s+var\(--oas-color-border\)/)
    })
  })

  describe('header-bordered 标题分割线', () => {
    it('默认有分割线（header 底部 border）', () => {
      const el = mount({ title: '卡片标题' })
      const css = readShadowStyleText(el.shadowRoot!)
      expect(css).toMatch(/\.header\s*\{[^}]*border-bottom:\s*1px\s+solid\s+var\(--oas-color-border\)/)
      expect(el.hasAttribute('header-bordered')).toBe(false)
    })

    it('header-bordered="false"：关闭分割线（CSS 契约）', () => {
      const el = mount({ title: '卡片标题', 'header-bordered': 'false' })
      const css = readShadowStyleText(el.shadowRoot!)
      expect(css).toMatch(/:host\(\[header-bordered="false"\]\)\s*\.header\s*\{[^}]*border-bottom:\s*none/)
    })
  })

  describe('shadow 三态与 hoverable 映射', () => {
    it('C-1 shadow property 写入字符串不覆盖 ShadowRoot：映射 attribute 且组件照常渲染', () => {
      // 框架（Vue SPA 跳转）按「key in el」把静态 shadow="always" 写成 property：
      // 基类字段 shadow 若是实例 own 属性会被字符串覆盖 → this.shadow.querySelector 抛错、demo 空白。
      const el = mount()
      const rec = el as unknown as { shadow: string | ShadowRoot }
      expect(() => (rec.shadow = 'always')).not.toThrow()
      expect(el.getAttribute('shadow')).toBe('always')
      expect(part(el, 'card').classList.contains('shadow-always')).toBe(true)
      // 内部读通道仍返回真实 ShadowRoot（组件结构未被污染）
      expect(el.shadowRoot!.querySelectorAll('[part="link"]').length).toBe(1)
      expect(rec.shadow).toBe(el.shadowRoot)
      // 再切态：属性通道持续生效
      rec.shadow = 'hover'
      expect(el.getAttribute('shadow')).toBe('hover')
      expect(part(el, 'card').classList.contains('shadow-hover')).toBe(true)
      expect(part(el, 'card').classList.contains('shadow-always')).toBe(false)
    })

    it('C-1 构造器写入 ShadowRoot 经 setter 保存（原型 accessor 不吞 root）', () => {
      const el = mount()
      expect((el as unknown as { shadow: ShadowRoot }).shadow).toBe(el.shadowRoot)
      // 事件路径依赖 this.shadow.querySelector（交互元素判定）——写入字符串后仍可用
      ;(el as unknown as { shadow: string }).shadow = 'always'
      let fired = 0
      el.setAttribute('clickable', '')
      el.addEventListener('oas-click', () => fired++)
      ;(el.shadowRoot!.querySelector('[part="body"]') as HTMLElement).dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true, composed: true }),
      )
      expect(fired).toBe(1)
    })

    it('C-2 shadow property 写 null：回缺省态（移除 attribute、阴影类消失、读通道仍是 ShadowRoot）', () => {
      // Vue `:shadow="cond ? 'always' : null"` 转假时写 null——旧实现什么都不做，旧阴影残留
      const el = mount({ shadow: 'always' })
      expect(part(el, 'card').classList.contains('shadow-always')).toBe(true)
      const rec = el as unknown as { shadow: string | ShadowRoot | null }
      expect(() => (rec.shadow = null)).not.toThrow()
      expect(el.hasAttribute('shadow')).toBe(false)
      expect(part(el, 'card').classList.contains('shadow-always')).toBe(false)
      expect(part(el, 'card').classList.contains('shadow-hover')).toBe(false)
      expect(rec.shadow).toBe(el.shadowRoot)
      // 再写字符串：属性通道仍生效
      rec.shadow = 'hover'
      expect(el.getAttribute('shadow')).toBe('hover')
      expect(part(el, 'card').classList.contains('shadow-hover')).toBe(true)
    })

    it('C-2 shadow property 写 undefined 同 null（回缺省态）', () => {
      const el = mount({ shadow: 'always' })
      const rec = el as unknown as { shadow: string | ShadowRoot | undefined }
      rec.shadow = undefined
      expect(el.hasAttribute('shadow')).toBe(false)
      expect(part(el, 'card').classList.contains('shadow-always')).toBe(false)
      expect(rec.shadow).toBe(el.shadowRoot)
    })

    it('C-3 异型写入不污染内部 ShadowRoot，且 devWarn 只告警一次', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      try {
        const el = mount({ shadow: 'always' })
        const rec = el as unknown as { shadow: unknown }
        expect(() => (rec.shadow = 123)).not.toThrow()
        // 属性与渲染不受影响；内部读通道仍是真实 root
        expect(el.getAttribute('shadow')).toBe('always')
        expect(rec.shadow).toBe(el.shadowRoot)
        expect(part(el, 'card').classList.contains('shadow-always')).toBe(true)
        // 同实例再写其他异型：不再重复告警
        rec.shadow = true
        rec.shadow = {}
        expect(warn).toHaveBeenCalledTimes(1)
      } finally {
        warn.mockRestore()
      }
    })

    it('shadow="always"：常显阴影类', () => {
      const el = mount({ shadow: 'always' })
      expect(part(el, 'card').classList.contains('shadow-always')).toBe(true)
      expect(part(el, 'card').classList.contains('shadow-hover')).toBe(false)
    })

    it('shadow="hover"：悬浮阴影类', () => {
      const el = mount({ shadow: 'hover' })
      expect(part(el, 'card').classList.contains('shadow-hover')).toBe(true)
    })

    it('shadow="none"：无阴影类', () => {
      const el = mount({ shadow: 'none' })
      const card = part(el, 'card')
      expect(card.classList.contains('shadow-hover')).toBe(false)
      expect(card.classList.contains('shadow-always')).toBe(false)
    })

    it('hoverable 无 shadow：映射 shadow-hover（兼容旧用法）', () => {
      const el = mount({ hoverable: '' })
      expect(part(el, 'card').classList.contains('shadow-hover')).toBe(true)
    })

    it('显式 shadow 优先于 hoverable：shadow="none" + hoverable 无阴影', () => {
      const el = mount({ shadow: 'none', hoverable: '' })
      const card = part(el, 'card')
      expect(card.classList.contains('shadow-hover')).toBe(false)
      expect(card.classList.contains('shadow-always')).toBe(false)
    })

    it('运行时切换 shadow 属性：阴影类跟随', () => {
      const el = mount({ shadow: 'always' })
      el.setAttribute('shadow', 'hover')
      expect(part(el, 'card').classList.contains('shadow-hover')).toBe(true)
      expect(part(el, 'card').classList.contains('shadow-always')).toBe(false)
    })
  })

  describe('Meta（avatar + description）', () => {
    it('description 属性渲染副文案到标题下方', () => {
      const el = mount({ title: '成员', description: '前端工程师' })
      expect(part(el, 'description').hasAttribute('hidden')).toBe(false)
      expect(part(el, 'description').textContent).toContain('前端工程师')
    })

    it('slot="description" 覆盖属性文案（双通道，与 title 同款机制）', () => {
      const el = mount(
        { title: '成员', description: '属性文案' },
        '<span slot="description">插槽文案</span><p>正文</p>',
      )
      const fallback = el.shadowRoot!.querySelector<HTMLElement>('.desc-text')!
      expect(fallback.hidden).toBe(true)
      const descSlot = el.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="description"]')!
      expect(descSlot.assignedNodes().length).toBe(1)
    })

    it('仅 description（无 title/extra）：标题区仍显示', () => {
      const el = mount({ description: '仅副文案' }, '<p>正文</p>')
      expect(part(el, 'header').hidden).toBe(false)
      expect(part(el, 'description').hasAttribute('hidden')).toBe(false)
      expect(part(el, 'title').textContent).toBe('')
    })

    it('description="" 且无插槽：副文案区隐藏', () => {
      const el = mount({ title: '成员', description: '' })
      expect(part(el, 'description').hasAttribute('hidden')).toBe(true)
    })

    it('slot="avatar" 有内容时头像区显示，无内容隐藏', () => {
      const el = mount({}, '<oas-avatar slot="avatar">晓</oas-avatar><p>正文</p>')
      expect(part(el, 'avatar').hasAttribute('hidden')).toBe(false)
      const empty = mount({})
      expect(part(empty, 'avatar').hasAttribute('hidden')).toBe(true)
    })

    it('副文案为次级小字（font-size sm + text-secondary token）', () => {
      const el = mount({ description: '副文案' })
      const css = readShadowStyleText(el.shadowRoot!)
      expect(css).toMatch(/\.description\s*\{[^}]*font-size:\s*var\(--oas-font-size-sm\)/)
      expect(css).toMatch(/\.description\s*\{[^}]*color:\s*var\(--oas-color-text-secondary\)/)
    })
  })

  describe('href 链接卡', () => {
    it('href：内部锚点带 href，host 不设按钮角色', () => {
      const el = mount({ href: 'https://example.com/doc' })
      const link = el.shadowRoot!.querySelector<HTMLAnchorElement>('[part="link"]')!
      expect(link.getAttribute('href')).toBe('https://example.com/doc')
      expect(el.hasAttribute('role')).toBe(false)
      expect(el.hasAttribute('tabindex')).toBe(false)
    })

    it('href + target：target 透传到锚点', () => {
      const el = mount({ href: 'https://example.com', target: '_blank' })
      const link = el.shadowRoot!.querySelector<HTMLAnchorElement>('[part="link"]')!
      expect(link.getAttribute('target')).toBe('_blank')
    })

    it('clickable + href：焦点交给内部锚点，host 不设 role/tabindex（避免嵌套交互语义）', () => {
      const el = mount({ clickable: '', href: 'https://example.com' })
      expect(el.hasAttribute('role')).toBe(false)
      expect(el.hasAttribute('tabindex')).toBe(false)
      const link = el.shadowRoot!.querySelector<HTMLAnchorElement>('[part="link"]')!
      expect(link.getAttribute('href')).toBe('https://example.com')
    })

    it('无 href：锚点不带 href 属性（普通容器卡）', () => {
      const el = mount({})
      const link = el.shadowRoot!.querySelector<HTMLAnchorElement>('[part="link"]')!
      expect(link.hasAttribute('href')).toBe(false)
    })

    it('href 时点击内部交互元素：阻止锚点默认导航且不派发 oas-click', () => {
      const el = mount(
        { href: 'https://example.com', clickable: '' },
        '<button slot="actions">删除</button><p>正文</p>',
      )
      let fired = 0
      el.addEventListener('oas-click', () => fired++)
      const btn = el.querySelector('button')!
      const evt = new MouseEvent('click', { bubbles: true, cancelable: true, composed: true })
      btn.dispatchEvent(evt)
      expect(evt.defaultPrevented).toBe(true)
      expect(fired).toBe(0)
    })

    it('无 href 时点击内部按钮不阻止默认行为', () => {
      const el = mount({ clickable: '' }, '<button slot="actions">删除</button><p>正文</p>')
      const btn = el.querySelector('button')!
      const evt = new MouseEvent('click', { bubbles: true, cancelable: true, composed: true })
      btn.dispatchEvent(evt)
      expect(evt.defaultPrevented).toBe(false)
    })

    it('href 焦点环落在内部锚点上（.card-link:focus-visible）', () => {
      const el = mount({ href: 'https://example.com' })
      const css = readShadowStyleText(el.shadowRoot!)
      expect(css).toMatch(/\.card-link:focus-visible\s+\.card\s*\{[^}]*box-shadow:\s*var\(--oas-focus-ring\)/)
    })
  })

  describe('selectable 可选中卡', () => {
    it('selectable：tabindex=0 可聚焦；无宿主角色时不挂缺省 role/aria-checked', () => {
      const el = mount({ selectable: '' })
      expect(el.hasAttribute('role')).toBe(false)
      expect(el.getAttribute('tabindex')).toBe('0')
      expect(el.hasAttribute('aria-checked'), '无角色承载时 aria-checked 非法').toBe(false)
    })

    it('selected 初始在场（宿主显式角色）：aria-checked=true', () => {
      const el = mount({ selectable: '', selected: '', role: 'radio' })
      expect(el.getAttribute('aria-checked')).toBe('true')
    })

    it('点击整卡切换选中（非受控）：selected 属性反射 + 派发 oas-change（detail.selected 为新状态）', () => {
      const el = mount({ selectable: '', role: 'radio' })
      const events: boolean[] = []
      el.addEventListener('oas-change', (e: Event) => {
        events.push((e as CustomEvent).detail.selected)
        expect(e.bubbles).toBe(true)
        expect((e as CustomEvent).composed).toBe(true)
      })
      el.click()
      expect(events).toEqual([true])
      expect(el.hasAttribute('selected')).toBe(true)
      expect(el.getAttribute('aria-checked')).toBe('true')
      el.click()
      expect(events).toEqual([true, false])
      expect(el.hasAttribute('selected')).toBe(false)
      expect(el.getAttribute('aria-checked')).toBe('false')
    })

    it('键盘 Enter/Space 切换选中', () => {
      const el = mount({ selectable: '' })
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      expect(el.hasAttribute('selected')).toBe(true)
      el.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }))
      expect(el.hasAttribute('selected')).toBe(false)
    })

    it('点击卡内交互元素（按钮）不触发选中切换', () => {
      const el = mount({ selectable: '' }, '<button slot="actions">删除</button><p>正文</p>')
      let fired = 0
      el.addEventListener('oas-change', () => fired++)
      const evt = new MouseEvent('click', { bubbles: true, cancelable: true, composed: true })
      el.querySelector('button')!.dispatchEvent(evt)
      expect(fired).toBe(0)
      expect(el.hasAttribute('selected')).toBe(false)
    })

    it('受控模式：selected 由宿主管理时，点击只派发 oas-change、不改属性', () => {
      const el = mount({ selectable: '', selected: '' })
      let fired = 0
      el.addEventListener('oas-change', (e: Event) => {
        fired++
        // 受控语义：事件 detail 是新状态，但属性不被组件自改
        expect((e as CustomEvent).detail.selected).toBe(false)
      })
      el.click()
      expect(fired).toBe(1)
      expect(el.hasAttribute('selected')).toBe(true)
    })

    it('受控回写：宿主监听 oas-change 回写属性 → aria-checked 跟随（宿主显式角色）', () => {
      const el = mount({ selectable: '', role: 'radio' })
      el.addEventListener('oas-change', (e: Event) => {
        const { selected } = (e as CustomEvent).detail as { selected: boolean }
        if (selected) el.setAttribute('selected', '')
        else el.removeAttribute('selected')
      })
      el.click()
      expect(el.getAttribute('aria-checked')).toBe('true')
      el.click()
      expect(el.getAttribute('aria-checked')).toBe('false')
    })

    it('loading 骨架态不可选：点击/键盘均不切换、无 checkbox 语义', () => {
      const el = mount({ selectable: '', loading: '' })
      let fired = 0
      el.addEventListener('oas-change', () => fired++)
      el.click()
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      expect(fired).toBe(0)
      expect(el.hasAttribute('selected')).toBe(false)
      expect(el.hasAttribute('role')).toBe(false)
    })

    it('selectable + clickable：不挂缺省 role，焦点 + 选中行为不受影响', () => {
      const el = mount({ selectable: '', clickable: '' })
      expect(el.hasAttribute('role')).toBe(false)
      expect(el.getAttribute('tabindex')).toBe('0')
      el.click()
      expect(el.hasAttribute('selected')).toBe(true)
    })

    it('href + selectable：点击正文选中并阻止锚点默认导航（选中优先，内部链接仍走各自）', () => {
      const el = mount({ selectable: '', href: 'https://example.com' }, '<p id="t">正文</p>')
      // href 在场：焦点交给内部锚点，宿主不叠加 role/tabindex（同 clickable 语义）
      expect(el.hasAttribute('role')).toBe(false)
      const evt = new MouseEvent('click', { bubbles: true, cancelable: true, composed: true })
      el.querySelector('#t')!.dispatchEvent(evt)
      expect(evt.defaultPrevented).toBe(true)
      expect(el.hasAttribute('selected')).toBe(true)
    })

    it('宿主显式角色优先：role="radio" 不被覆盖，aria-checked 照常同步', () => {
      const el = mount({ selectable: '', role: 'radio' })
      expect(el.getAttribute('role')).toBe('radio')
      expect(el.getAttribute('aria-checked')).toBe('false')
      el.click()
      expect(el.getAttribute('role')).toBe('radio')
      expect(el.getAttribute('aria-checked')).toBe('true')
    })

    it('非 selectable：无 checkbox 语义、点击不派发 oas-change', () => {
      const el = mount({})
      let fired = 0
      el.addEventListener('oas-change', () => fired++)
      el.click()
      expect(fired).toBe(0)
      expect(el.hasAttribute('role')).toBe(false)
      expect(el.getAttribute('aria-checked')).toBe(null)
    })

    it('选中态视觉钩子：勾选角标显隐跟随 selected（shadow 结构）', () => {
      const el = mount({ selectable: '' })
      const badge = el.shadowRoot!.querySelector<HTMLElement>('[part="check-badge"]')!
      expect(badge.hasAttribute('hidden')).toBe(true)
      el.click()
      expect(badge.hasAttribute('hidden')).toBe(false)
    })

    it('选中态 CSS 契约：primary 描边（含 borderless 兼容的 inset 环）+ 浅 primary 底 + 角标 token', () => {
      const el = mount({ selectable: '', selected: '' })
      const css = readShadowStyleText(el.shadowRoot!)
      expect(css).toMatch(/:host\(\[selectable\]\[selected\]\)\s*\{[^}]*border-color:\s*var\(--oas-color-primary\)/)
      expect(css).toMatch(/:host\(\[selectable\]\[selected\]\)\s*\{[^}]*background:[^}]*var\(--oas-color-primary\)/)
      expect(css).toMatch(/\.check-badge\s*\{[^}]*position:\s*absolute/)
      expect(css).toMatch(/check-corner[^}]*var\(--oas-color-primary\)/)
      expect(css).toMatch(/check-icon[^}]*var\(--oas-color-text-on-primary\)/)
    })
  })

  describe('真水合（hydrate 接管 SSR 快照）', () => {
    /** 用组件自身 template() 产快照内容（保证与客户端渲染结构严格一致），前置指纹 meta */
    function snapshotWith(el: OASCard, fingerprintTag: string): string {
      const template = (el as unknown as { template(): string }).template()
      return `<meta data-oas-ssr="${fingerprintTag}" data-oas-ssr-v="1">${template}`
    }

    it('指纹匹配 + 结构完整：跳过重建、事件已绑定（含 clickable 的 oas-click）', () => {
      const el = new OASCard()
      el.setAttribute('clickable', '')
      el.shadowRoot!.innerHTML = snapshotWith(el, 'oas-card')
      const cardEl = part(el, 'card')
      el.textContent = '卡片'
      document.body.appendChild(el)

      // 真水合：card 是同一对象（未重建）
      expect(part(el, 'card')).toBe(cardEl)
      expect(el.shadowRoot!.querySelector('meta[data-oas-ssr]')).toBeNull()

      // host 级 click 已绑定：整卡点击派发 oas-click
      let clickFired = 0
      el.addEventListener('oas-click', () => clickFired++)
      el.click()
      expect(clickFired).toBe(1)
    })

    it('指纹 tag 不匹配：回退 render() 重建', () => {
      const el = new OASCard()
      el.shadowRoot!.innerHTML = snapshotWith(el, 'oas-button')
      const pre = part(el, 'card')
      document.body.appendChild(el)

      expect(part(el, 'card')).not.toBe(pre)
      expect(el.shadowRoot!.querySelector('meta[data-oas-ssr]')).toBeNull()
      el.remove()
    })
  })

  it('extra 操作区 flex 带 gap（用户实测：header 内多按钮曾紧贴无空隙）', () => {
    const el = document.createElement('oas-card')
    document.body.appendChild(el)
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toMatch(/\.extra\s*\{[^}]*gap:\s*var\(--oas-space-2\)/)
    el.remove()
  })

  it('RTL：dir=rtl 下卡片布局无物理方向残留（间距/分隔线均为对称值或逻辑属性）', () => {
    const el = document.createElement('oas-card')
    el.setAttribute('dir', 'rtl')
    document.body.appendChild(el)
    const css = readShadowStyleText(el.shadowRoot!)
    // 选中角标等定位走逻辑属性；无 margin/padding 物理方向值（border-top/bottom 为对称分隔线）
    expect(css).toContain('inset-inline-end')
    expect(css).not.toMatch(/margin-left:/)
    expect(css).not.toMatch(/margin-right:/)
    expect(css).not.toMatch(/padding-left:/)
    expect(css).not.toMatch(/padding-right:/)
    expect(el.shadowRoot!.querySelectorAll('[part="card"]').length).toBe(1)
    el.remove()
  })

  describe('disabled 禁用态', () => {
    it('disabled 进 observedAttributes；开启后同步 aria-disabled', () => {
      expect(OASCard.observedAttributes).toContain('disabled')
      const el = mount({ disabled: '' })
      expect(el.getAttribute('aria-disabled')).toBe('true')
      el.removeAttribute('disabled')
      expect(el.hasAttribute('aria-disabled')).toBe(false)
    })

    it('clickable 卡禁用：不可聚焦（无 tabindex），点击/键盘不派发 oas-click', () => {
      const el = mount({ clickable: '', disabled: '' })
      let fired = 0
      el.addEventListener('oas-click', () => fired++)
      expect(el.getAttribute('tabindex'), '禁用态不进 Tab 序列').toBe(null)
      part(el, 'body').click()
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true }))
      expect(fired, '禁用态不派发交互事件').toBe(0)
    })

    it('selectable 卡禁用：点击/键盘不切换选中、不派发 oas-change', () => {
      const el = mount({ selectable: '', disabled: '' })
      let fired = 0
      el.addEventListener('oas-change', () => fired++)
      part(el, 'body').click()
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true }))
      expect(fired).toBe(0)
      expect(el.hasAttribute('selected'), '禁用态不反射选中').toBe(false)
    })

    it('href 链接卡禁用：内部锚点摘除 href/target（不可导航、不可聚焦）', () => {
      const el = mount({ href: 'https://example.com', target: '_blank', disabled: '' })
      const link = el.shadowRoot!.querySelector<HTMLAnchorElement>('[part="link"]')!
      expect(link.hasAttribute('href'), '禁用态摘除 href（原生导航/锚点聚焦一并失效）').toBe(false)
      expect(link.hasAttribute('target')).toBe(false)
      el.removeAttribute('disabled')
      expect(link.getAttribute('href')).toBe('https://example.com')
      expect(link.getAttribute('target')).toBe('_blank')
    })

    it('样式契约：禁用灰化（opacity）+ 内部锚点 pointer-events 断链 + cursor 默认', () => {
      const el = mount({ disabled: '' })
      const css = readShadowStyleText(el.shadowRoot!)
      expect(css).toMatch(/:host\(\[disabled\]\)\s*\{[^}]*opacity/)
      expect(css).toMatch(/:host\(\[disabled\]\)\s*\{[^}]*cursor:\s*default/)
      expect(css).toMatch(/:host\(\[disabled\]\)\s+\.card-link\s*\{[^}]*pointer-events:\s*none/)
    })

    it('selectable 选中卡禁用：选中视觉保留（已选态不丢），仅停止交互', () => {
      const el = mount({ selectable: '', selected: '', disabled: '' })
      expect(el.hasAttribute('selected')).toBe(true)
      expect(part(el, 'check-badge').hidden, '勾选角标视觉保留').toBe(false)
    })
  })

  describe('orientation="horizontal" 横向布局', () => {
    it('orientation 进 observedAttributes；horizontal 时卡片切横向 flex、封面左置', () => {
      expect(OASCard.observedAttributes).toContain('orientation')
      const el = mount({ orientation: 'horizontal', 'cover-src': 'https://example.com/a.png' })
      const css = readShadowStyleText(el.shadowRoot!)
      expect(css).toMatch(/:host\(\[orientation='horizontal'\]\)\s+\.card\s*\{[^}]*flex-direction:\s*row/)
      expect(css).toMatch(/:host\(\[orientation='horizontal'\]\)\s+\.cover\s*\{[^}]*width/)
      // 封面图在横向下撑满列高（不锁 16:9）
      expect(css).toMatch(/:host\(\[orientation='horizontal'\]\)[^{]*\.cover-img\s*\{[^}]*height:\s*100%/)
    })

    it('模板含内容列包装容器（header/body/actions/footer 收进 .card-main），默认纵向布局不受影响', () => {
      const el = mount({ title: 'T' })
      const card = part(el, 'card')!
      const main = card.querySelector('.card-main')!
      expect(main.querySelectorAll('[part="header"]').length).toBe(1)
      expect(main.querySelectorAll('[part="body"]').length).toBe(1)
      expect(main.querySelectorAll('[part="actions"]').length).toBe(1)
      expect(main.querySelectorAll('[part="footer"]').length).toBe(1)
      // 纵向（默认）：包装容器为普通块级（flex-direction: column 上下排布）
      const css = readShadowStyleText(el.shadowRoot!)
      expect(css).toMatch(/\.card-main\s*\{[^}]*display:\s*flex[^}]*flex-direction:\s*column/)
    })

    it('非法 orientation 回落纵向（data-orientation 摘除，默认卡片宿主属性面零漂移）', () => {
      const el = mount({ orientation: 'horizontal' })
      expect(el.getAttribute('data-orientation')).toBe('horizontal')
      el.setAttribute('orientation', 'weird')
      expect(el.hasAttribute('data-orientation'), '非横向不写 data-orientation').toBe(false)
    })
  })

  describe('容器模式（无 href 渲染 <div>，有 href 渲染 <a>）', () => {
    it('href 切换触发 render 重渲染后：<style> 无残留、共享 sheet 不重复', () => {
      const el = mount({ href: 'https://example.com' })
      expect(el.shadowRoot!.querySelector('style')).toBeNull()
      const sheet = el.shadowRoot!.adoptedStyleSheets[0]
      expect(sheet).toBeDefined()
      const linkBefore = el.shadowRoot!.querySelector('[part="link"]')
      expect(linkBefore!.tagName).toBe('A')

      el.removeAttribute('href')
      expect(el.shadowRoot!.querySelector('style'), '重渲染后静态 <style> 已再次置换').toBeNull()
      expect(el.shadowRoot!.adoptedStyleSheets.length, '共享 sheet 不重复追加').toBe(1)
      expect(el.shadowRoot!.adoptedStyleSheets[0]).toBe(sheet)
      const linkAfter = el.shadowRoot!.querySelector('[part="link"]')
      expect(linkAfter!.tagName).toBe('DIV')
      expect(linkAfter, '换标签触发重渲染（旧节点被替换）').not.toBe(linkBefore)

      el.setAttribute('href', 'https://example.com/back')
      expect(el.shadowRoot!.querySelector('style')).toBeNull()
      expect(el.shadowRoot!.adoptedStyleSheets.length).toBe(1)
      expect(el.shadowRoot!.adoptedStyleSheets[0]).toBe(sheet)
      expect(el.shadowRoot!.querySelector('[part="link"]')!.tagName).toBe('A')
    })

    it('无 href：包装为 <div>（通用容器，不把内容裹进锚点）', () => {
      const el = mount()
      const link = el.shadowRoot!.querySelector('[part="link"]')!
      expect(link.tagName.toLowerCase(), '无 href 应为 div 容器').toBe('div')
      expect(link.getAttribute('href')).toBeNull()
    })

    it('有 href：包装为 <a> 并承载 href/target', () => {
      const el = mount({ href: 'https://example.com', target: '_blank' })
      const link = el.shadowRoot!.querySelector<HTMLAnchorElement>('[part="link"]')!
      expect(link.tagName.toLowerCase(), '有 href 应为锚点').toBe('a')
      expect(link.getAttribute('href')).toBe('https://example.com')
      expect(link.getAttribute('target')).toBe('_blank')
      expect(link.getAttribute('rel')).toBe('noopener noreferrer')
    })

    it('动态加 href：div 重渲染为 <a>（宿主监听不重复，slot 内容保留）', async () => {
      const el = mount()
      el.innerHTML = '<span id="probe">内容</span>'
      await Promise.resolve()
      expect(el.shadowRoot!.querySelector('[part="link"]')!.tagName.toLowerCase()).toBe('div')
      el.setAttribute('href', 'https://example.com')
      await Promise.resolve()
      const link = el.shadowRoot!.querySelector('[part="link"]')!
      expect(link.tagName.toLowerCase(), '加 href 后重渲染为锚点').toBe('a')
      if (!el.querySelector('#probe')) throw new Error('slot 内容在重渲染后丢失')
    })

    it('动态移除 href：<a> 重渲染为 <div> 容器', async () => {
      const el = mount({ href: 'https://example.com' })
      expect(el.shadowRoot!.querySelector('[part="link"]')!.tagName.toLowerCase()).toBe('a')
      el.removeAttribute('href')
      await Promise.resolve()
      expect(el.shadowRoot!.querySelector('[part="link"]')!.tagName.toLowerCase(), '移除 href 后重渲染为容器').toBe(
        'div',
      )
    })

    it('href 为被拦截协议（javascript:）：退化为 <div> 容器且不渲染锚点（与 update 同走 safeUrl，不递归）', () => {
      const el = mount({ href: 'javascript:window.__oas_xss=1' })
      const link = el.shadowRoot!.querySelector('[part="link"]')!
      expect(link.tagName.toLowerCase(), '拦截协议应退化为容器').toBe('div')
      expect(el.shadowRoot!.querySelectorAll('a[href]').length, '不得残留带 href 的锚点').toBe(0)
    })
  })
})

describe('size 别名等价（card 紧凑档 CSS）', () => {
  const normCss = (s: string): string => s.replace(/\s+/g, ' ').trim()
  const ruleBodyOf = (rawCss: string, target: string): string => {
    const css = rawCss.replace(/\/\*[\s\S]*?\*\//g, '')
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const sels = (m[1] ?? '').split(',').map(normCss)
      if (sels.includes(normCss(target))) return normCss(m[2] ?? '')
    }
    return ''
  }

  it('size="sm" 与 size="small" 五个分区规则体一致', () => {
    const el = mount({ size: 'sm' })
    const css = readShadowStyleText(el.shadowRoot!)
    for (const partName of ['header', 'title', 'body', 'actions', 'footer']) {
      const fullBody = ruleBodyOf(css, ':host([size="small"]) .' + partName)
      expect(fullBody, partName + ' full rule').not.toBe('')
      expect(ruleBodyOf(css, ':host([size="sm"]) .' + partName), partName + ' alias rule').toBe(fullBody)
    }
    el.remove()
  })
})
