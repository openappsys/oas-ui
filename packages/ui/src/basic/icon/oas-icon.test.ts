import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { OASIcon, registerIcon, registerIconLibrary, registerIconAlias } from './index.js'
import { lookupIcon } from './oas-icon.js'

import { readShadowStyleText } from '@oas-ui/core/styles'
function mount(attrs: Record<string, string> = {}): OASIcon {
  const el = new OASIcon()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  document.body.appendChild(el)
  return el
}

function svg(el: OASIcon): SVGSVGElement | null {
  return el.shadowRoot!.querySelector('svg')
}

/** 构造带命名空间的 slot 内联 svg */
function makeSlotSvg(viewBox: string, inner: string): SVGSVGElement {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  s.setAttribute('viewBox', viewBox)
  s.innerHTML = inner
  return s
}

/** 模拟 iconfont 项目脚本注入的 symbol sprite（挂到 body，供组件按 id 内联克隆） */
function makeSymbolSprite(defs: Array<[string, string]>): void {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  for (const [id, inner] of defs) {
    const sym = document.createElementNS('http://www.w3.org/2000/svg', 'symbol')
    sym.setAttribute('id', id)
    sym.setAttribute('viewBox', '0 0 1024 1024')
    sym.innerHTML = inner
    svg.appendChild(sym)
  }
  document.body.appendChild(svg)
}

describe('OASIcon', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('无 name 时渲染空 svg（骨架保留，不报错）', () => {
    const el = mount()
    const s = svg(el)
    expect(s!.childNodes.length).toBe(0)
    expect(el.getAttribute('aria-hidden')).toBe('true')
  })

  it('未知 name 渲染空 svg（空态兜底）', () => {
    const el = mount({ name: 'not-exist' })
    const s = svg(el)
    expect(s!.childNodes.length).toBe(0)
    expect(el.getAttribute('aria-hidden')).toBe('true')
  })

  it('按 name 渲染对应图标 SVG', () => {
    const el = mount({ name: 'check' })
    expect(el.shadowRoot!.querySelectorAll('svg').length).toBe(1)
    expect(svg(el)!.getAttribute('viewBox')).toBe('0 0 16 16')
    expect(el.shadowRoot!.querySelector('path')?.getAttribute('d')).toContain('M3.5 8.5')
  })

  it('size 属性控制宽度/高度，默认 1em', () => {
    const el = mount({ name: 'check' })
    expect(svg(el)!.getAttribute('width')).toBe('1em')
    expect(svg(el)!.getAttribute('height')).toBe('1em')
    el.setAttribute('size', '24')
    const s = svg(el)!
    expect(s.getAttribute('width')).toBe('24')
    expect(s.getAttribute('height')).toBe('24')
  })

  it('color 通过 style.color 应用，默认 currentColor', () => {
    const el = mount({ name: 'check' })
    expect(el.style.color).toBe('')
    el.setAttribute('color', 'red')
    expect(el.style.color).toBe('red')
  })

  it('默认 aria-hidden，设置 label 时 role=img 且 aria-label 同步', () => {
    const el = mount({ name: 'check' })
    expect(el.getAttribute('aria-hidden')).toBe('true')
    el.setAttribute('label', '对勾')
    expect(el.getAttribute('role')).toBe('img')
    expect(el.getAttribute('aria-label')).toBe('对勾')
  })

  it('属性变化增量更新：切换 name 不重建宿主引用', () => {
    const el = mount({ name: 'check' })
    const host = el.shadowRoot!.querySelector('svg')
    el.setAttribute('name', 'close')
    expect(el.shadowRoot!.querySelector('svg')).toBe(host)
    expect(el.shadowRoot!.querySelector('path')?.getAttribute('d')).toContain('M4 4 L12 12')
  })

  describe('spin / rotate / flip', () => {
    it('spin 属性 → svg 无限旋转动画，移除后清除', () => {
      const el = mount({ name: 'loading', spin: '' })
      expect(svg(el)!.style.animation).toBe('oas-icon-spin 1s linear infinite')
      el.removeAttribute('spin')
      expect(svg(el)!.style.animation).toBe('')
    })

    it('rotate 属性 → 静态角度旋转', () => {
      const el = mount({ name: 'check', rotate: '45' })
      expect(svg(el)!.style.transform).toContain('rotate(45deg)')
      el.setAttribute('rotate', '90')
      expect(svg(el)!.style.transform).toContain('rotate(90deg)')
    })

    it('flip 属性 → 镜像翻转，与 rotate 可叠加', () => {
      const el = mount({ name: 'check', flip: 'x' })
      expect(svg(el)!.style.transform).toContain('scaleX(-1)')
      el.setAttribute('flip', 'y')
      expect(svg(el)!.style.transform).toContain('scaleY(-1)')
      el.setAttribute('flip', 'both')
      const t = svg(el)!.style.transform
      expect(t).toContain('scaleX(-1)')
      expect(t).toContain('scaleY(-1)')
      el.setAttribute('rotate', '45')
      const combined = svg(el)!.style.transform
      expect(combined).toContain('rotate(45deg)')
      expect(combined).toContain('scaleX(-1)')
      expect(combined).toContain('scaleY(-1)')
    })
  })

  describe('自定义图标（src / slot）', () => {
    it('src 属性 → fetch 加载内联渲染（viewBox 同步、fill 走 currentColor）', async () => {
      const svgStr = '<svg viewBox="0 0 24 24"><path d="M1 1 L5 5"/></svg>'
      const fetchMock = vi.fn(() => Promise.resolve({ ok: true, text: () => Promise.resolve(svgStr) }))
      vi.stubGlobal('fetch', fetchMock)
      try {
        const el = mount({ name: 'check', src: '/demo-icon.svg' })
        await vi.waitFor(() => {
          expect(svg(el)!.querySelector('path')?.getAttribute('d')).toBe('M1 1 L5 5')
        })
        expect(svg(el)!.getAttribute('viewBox')).toBe('0 0 24 24')
        expect(fetchMock).toHaveBeenCalledWith('/demo-icon.svg')
      } finally {
        vi.unstubAllGlobals()
      }
    })

    it('src 加载失败静默兜底（空 svg，aria-hidden）', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(() => Promise.reject(new Error('network'))),
      )
      try {
        const el = mount({ name: 'check', src: '/missing.svg' })
        await vi.waitFor(() => {
          expect(svg(el)!.childNodes.length).toBe(0)
        })
        expect(el.getAttribute('aria-hidden')).toBe('true')
      } finally {
        vi.unstubAllGlobals()
      }
    })

    it('slot 内联 svg 优先于 name 渲染', () => {
      const el = mount({ name: 'check' })
      el.appendChild(makeSlotSvg('0 0 32 32', '<path d="M0 0 L9 9"/>'))
      el.setAttribute('size', '32') // 触发 update
      expect(svg(el)!.querySelector('path')?.getAttribute('d')).toBe('M0 0 L9 9')
      expect(svg(el)!.getAttribute('viewBox')).toBe('0 0 32 32')
      // 仍保留组件统一的外观控制（宽度来自 size）
      expect(svg(el)!.getAttribute('width')).toBe('32')
    })
  })

  describe('src 远程 SVG 消毒（XSS 防护回归：安全 spec 用 page.route 实测）', () => {
    /** stub fetch 返回指定 SVG 文本 */
    function stubFetchSvg(text: string): void {
      vi.stubGlobal(
        'fetch',
        vi.fn(() => Promise.resolve({ ok: true, text: () => Promise.resolve(text) })),
      )
    }

    /** shadow 内不允许出现的危险载荷清单（标签 + on* 属性 + 可执行协议 href） */
    function assertShadowSanitized(el: OASIcon): void {
      const host = svg(el)!
      for (const tag of [
        'script',
        'foreignObject',
        'img',
        'iframe',
        'image',
        'animate',
        'animateTransform',
        'animateMotion',
        'set',
        'discard',
        'a',
      ]) {
        expect(host.querySelector(tag), `shadow 内不应出现 <${tag}>`).toBeNull()
      }
      for (const node of host.querySelectorAll('*')) {
        for (const attr of Array.from(node.attributes)) {
          expect(attr.name.toLowerCase().startsWith('on'), `<${node.tagName}> 不应携带事件属性 ${attr.name}`).toBe(
            false,
          )
          const value = attr.value.replace(/[\u0000-\u001f\u007f]/g, '')
          expect(
            /^#/.test(value) || !/^(javascript|vbscript|data)\s*:/i.test(value),
            `${attr.name} 不应为可执行协议`,
          ).toBe(true)
        }
      }
    }

    it('恶意载荷（foreignObject img-onerror / script / animate / a / use data: / 危险 style）全部剔除，合法节点保留', async () => {
      stubFetchSvg(
        '<svg viewBox="0 0 24 24" onload="window.__xss=1" fill="red">' +
          '<foreignObject><img src="x" onerror="window.__xss=1"/></foreignObject>' +
          '<script>window.__xss=1</script>' +
          '<animate attributeName="href" values="javascript:window.__xss=1"/>' +
          '<a xlink:href="javascript:window.__xss=1"><path d="M-1 -1"/></a>' +
          '<use href="data:image/svg+xml;base64,PHN2Zz48L3N2Zz4="/>' +
          '<path d="M1 1" onclick="window.__xss=1" style="background:url(javascript:window.__xss=1)"/>' +
          '<path d="M2 2"/></svg>',
      )
      try {
        const el = mount({ src: '/xss-payload.svg' })
        await vi.waitFor(() => {
          expect(svg(el)!.querySelector('path[d="M2 2"]')).toBeInstanceOf(Element)
        })
        assertShadowSanitized(el)
        expect(svg(el)!.querySelector('path[d="M-1 -1"]')).toBeNull() // <a> 整棵剔除
        const clean = svg(el)!.querySelector('path[d="M1 1"]')!
        expect(clean.hasAttribute('onclick')).toBe(false)
        expect(clean.hasAttribute('style')).toBe(false)
        expect(svg(el)!.getAttribute('viewBox')).toBe('0 0 24 24')
        expect(svg(el)!.getAttribute('fill')).toBe('red')
        expect(el.getAttribute('aria-hidden')).toBe('true')
      } finally {
        vi.unstubAllGlobals()
      }
    })

    it('外层 svg 的 onload/onclick 事件属性不复制到 host', async () => {
      stubFetchSvg(
        '<svg viewBox="0 0 24 24" onload="window.__xss=1" onclick="window.__xss=1" stroke="currentColor"><path d="M3 3"/></svg>',
      )
      try {
        const el = mount({ src: '/xss-attrs.svg' })
        await vi.waitFor(() => {
          expect(svg(el)!.querySelector('path')?.getAttribute('d')).toBe('M3 3')
        })
        assertShadowSanitized(el)
        expect(svg(el)!.hasAttribute('onload')).toBe(false)
        expect(svg(el)!.hasAttribute('onclick')).toBe(false)
        expect(svg(el)!.getAttribute('stroke')).toBe('currentColor')
      } finally {
        vi.unstubAllGlobals()
      }
    })

    it('use 的 href 仅允许 #fragment（data:/javascript: 剔除），合法 use 保留', async () => {
      stubFetchSvg(
        '<svg viewBox="0 0 24 24"><defs><path id="ok-shape" d="M4 4"/></defs><use href="data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=" /><use href="javascript:window.__xss=1"/><use href="#ok-shape"/></svg>',
      )
      try {
        const el = mount({ src: '/xss-use.svg' })
        await vi.waitFor(() => {
          expect(svg(el)!.querySelector('use[href="#ok-shape"]')).toBeInstanceOf(Element)
        })
        assertShadowSanitized(el)
        const uses = svg(el)!.querySelectorAll('use')
        expect(uses.length).toBe(3)
        expect(uses[0]!.getAttribute('href')).toBeNull()
        expect(uses[1]!.getAttribute('href')).toBeNull()
      } finally {
        vi.unstubAllGlobals()
      }
    })

    it('合法多色/描边 SVG 完整保留（viewBox/stroke/fill-rule/defs+gradient+fill=url(#)/use href=#/clip-path）', async () => {
      stubFetchSvg(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill-rule="evenodd" stroke="currentColor" stroke-width="1.5">' +
          '<defs><linearGradient id="src-grad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f00"/><stop offset="1" stop-color="#00f"/></linearGradient>' +
          '<clipPath id="src-clip"><circle cx="12" cy="12" r="9"/></clipPath></defs>' +
          '<title>标题</title><desc>描述</desc>' +
          '<g clip-path="url(#src-clip)" opacity="0.9"><path d="M1 1 L5 5" fill="url(#src-grad)" stroke-linecap="round"/>' +
          '<use href="#src-clip-shape"/><rect width="2" height="2" fill="url(#src-grad)"/></g></svg>',
      )
      try {
        const el = mount({ src: '/legit-multicolor.svg' })
        await vi.waitFor(() => {
          expect(svg(el)!.querySelector('g rect')).toBeInstanceOf(Element)
        })
        assertShadowSanitized(el)
        const host = svg(el)!
        expect(host.getAttribute('viewBox')).toBe('0 0 24 24')
        expect(host.getAttribute('fill-rule')).toBe('evenodd')
        expect(host.getAttribute('stroke')).toBe('currentColor')
        expect(host.getAttribute('stroke-width')).toBe('1.5')
        expect(host.querySelector('linearGradient[id="src-grad"] stop[offset="1"]')).toBeInstanceOf(Element)
        expect(host.querySelector('clipPath[id="src-clip"] circle')).toBeInstanceOf(Element)
        expect(host.querySelector('title')).toBeInstanceOf(Element)
        expect(host.querySelector('desc')).toBeInstanceOf(Element)
        const g = host.querySelector('g')!
        expect(g.getAttribute('clip-path')).toBe('url(#src-clip)')
        expect(g.getAttribute('opacity')).toBe('0.9')
        expect(g.querySelector('path')!.getAttribute('fill')).toBe('url(#src-grad)')
        expect(g.querySelector('path')!.getAttribute('stroke-linecap')).toBe('round')
        expect(g.querySelector('use')!.getAttribute('href')).toBe('#src-clip-shape')
      } finally {
        vi.unstubAllGlobals()
      }
    })

    it('非法 XML 静默空态不抛错', async () => {
      stubFetchSvg('<svg><path d="M5 5')
      try {
        const el = mount({ src: '/broken.svg' })
        await vi.waitFor(() => {
          expect(svg(el)!.childNodes.length).toBe(0)
        })
        expect(el.getAttribute('aria-hidden')).toBe('true')
      } finally {
        vi.unstubAllGlobals()
      }
    })

    it('裸片段根（无 svg 包裹）包裹消毒后渲染（兼容旧片段用法），恶意片段仍剔除', async () => {
      stubFetchSvg(
        '<g fill="red"><path d="M6 6" onclick="window.__xss=1"/><foreignObject><img src="x" onerror="window.__xss=1"/></foreignObject></g>',
      )
      try {
        const el = mount({ src: '/bare-g.svg' })
        await vi.waitFor(() => {
          expect(svg(el)!.querySelector('g path')?.getAttribute('d')).toBe('M6 6')
        })
        assertShadowSanitized(el)
        expect(svg(el)!.querySelector('g path')!.hasAttribute('onclick')).toBe(false)
        // 片段包裹根不复制表现属性到 host（g 的 fill 留在 g 上，继承给子图形）
        expect(svg(el)!.hasAttribute('fill')).toBe(false)
        expect(svg(el)!.querySelector('g')!.getAttribute('fill')).toBe('red')
      } finally {
        vi.unstubAllGlobals()
      }
    })

    it('div 根包裹后子树剔除 → 空态', async () => {
      stubFetchSvg('<div><script>window.__xss=1</script></div>')
      try {
        const el = mount({ src: '/div-root.svg' })
        await vi.waitFor(() => {
          expect(svg(el)!.childNodes.length).toBe(0)
        })
        assertShadowSanitized(el)
        expect(el.getAttribute('aria-hidden')).toBe('true')
      } finally {
        vi.unstubAllGlobals()
      }
    })

    it('src 在途时切 name：update 分发前统一失效令牌，旧响应绝不回写', async () => {
      let resolveSlow!: (r: { ok: boolean; text: () => Promise<string> }) => void
      vi.stubGlobal(
        'fetch',
        vi.fn((url: string) =>
          url.includes('slow.svg')
            ? new Promise((r) => {
                resolveSlow = r
              })
            : Promise.resolve({
                ok: true,
                text: () => Promise.resolve('<svg viewBox="0 0 24 24"><path d="M9 9"/></svg>'),
              }),
        ),
      )
      try {
        const el = mount({ src: '/slow.svg' })
        // 切换内容源：移除 src 回退 name 注册表（两次 update 均在分发前 ++fetchId，
        // 在途响应的 id 与最新值必然不等 → 回写丢弃）
        el.removeAttribute('src')
        el.setAttribute('name', 'check')
        resolveSlow({
          ok: true,
          text: () =>
            Promise.resolve('<svg viewBox="0 0 99 99"><script>window.__xss=1</script><path d="M-9 -9"/></svg>'),
        })
        await vi.waitFor(() => {
          expect(svg(el)!.querySelector('path')?.getAttribute('d')).toContain('M3.5 8.5')
        })
        expect(svg(el)!.getAttribute('viewBox')).toBe('0 0 16 16')
        expect(svg(el)!.querySelector('path[d="M-9 -9"]')).toBeNull()
        assertShadowSanitized(el)
      } finally {
        vi.unstubAllGlobals()
      }
    })

    it('内容源切换清理上一轮远程根复制来的表现属性（fill/stroke 不污染内置图标）', async () => {
      stubFetchSvg('<svg viewBox="0 0 24 24" fill="red" stroke="blue"><path d="M8 8"/></svg>')
      try {
        const el = mount({ src: '/styled.svg' })
        await vi.waitFor(() => {
          expect(svg(el)!.querySelector('path')?.getAttribute('d')).toBe('M8 8')
        })
        expect(svg(el)!.getAttribute('fill')).toBe('red')
        expect(svg(el)!.getAttribute('stroke')).toBe('blue')
        el.removeAttribute('src')
        el.setAttribute('name', 'check')
        expect(svg(el)!.getAttribute('fill')).toBeNull()
        expect(svg(el)!.getAttribute('stroke')).toBeNull()
        expect(svg(el)!.querySelector('path')?.getAttribute('d')).toContain('M3.5 8.5')
      } finally {
        vi.unstubAllGlobals()
      }
    })

    it('远程根仅复制 SVG 表现属性白名单（id/class/role/aria/data 等不进 host）', async () => {
      stubFetchSvg(
        '<svg viewBox="0 0 24 24" id="ext" class="c" role="img" aria-label="x" data-x="1" style="opacity:0" tabindex="0" fill="green" stroke-width="2"><path d="M7 7"/></svg>',
      )
      try {
        const el = mount({ src: '/attrs.svg' })
        await vi.waitFor(() => {
          expect(svg(el)!.querySelector('path')?.getAttribute('d')).toBe('M7 7')
        })
        const host = svg(el)!
        expect(host.getAttribute('fill')).toBe('green')
        expect(host.getAttribute('stroke-width')).toBe('2')
        expect(host.getAttribute('viewBox')).toBe('0 0 24 24')
        expect(host.hasAttribute('id')).toBe(false)
        expect(host.hasAttribute('class')).toBe(false)
        expect(host.hasAttribute('role')).toBe(false)
        expect(host.hasAttribute('aria-label')).toBe(false)
        expect(host.hasAttribute('data-x')).toBe(false)
        expect(host.hasAttribute('style')).toBe(false)
        expect(host.hasAttribute('tabindex')).toBe(false)
      } finally {
        vi.unstubAllGlobals()
      }
    })

    it('registerIconLibrary 远程加载同样走消毒（mutator 收到消毒后的 svg）', async () => {
      registerIconLibrary('lib-sanitize', { resolver: (name: string) => `/s/${name}.svg` })
      stubFetchSvg('<svg viewBox="0 0 24 24"><script>window.__xss=1</script><path d="M7 7"/></svg>')
      try {
        const el = mount({ library: 'lib-sanitize', name: 'x' })
        await vi.waitFor(() => {
          expect(svg(el)!.querySelector('path')?.getAttribute('d')).toBe('M7 7')
        })
        assertShadowSanitized(el)
      } finally {
        vi.unstubAllGlobals()
      }
    })
  })

  describe('slot 内联 svg 消毒（纵深防御）', () => {
    /** 手动构造带危险载荷的 slot svg（绕开 happy-dom 对 SVG innerHTML 的解析限制） */
    function makeSlotSvgWithPayload(): SVGSVGElement {
      const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
      s.setAttribute('viewBox', '0 0 32 32')
      s.setAttribute('fill', 'blue')
      const script = document.createElementNS('http://www.w3.org/2000/svg', 'script')
      s.appendChild(script)
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
      path.setAttribute('d', 'M0 0 L9 9')
      path.setAttribute('onclick', 'window.__xss=1')
      path.setAttribute('fill', 'green')
      s.appendChild(path)
      const fo = document.createElementNS('http://www.w3.org/2000/svg', 'foreignObject')
      fo.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'image'))
      s.appendChild(fo)
      return s
    }

    it('slot svg 的 script/foreignObject/onclick 剔除，合法结构与表现属性保留', () => {
      const el = mount({ name: 'check' })
      el.appendChild(makeSlotSvgWithPayload())
      el.setAttribute('size', '32') // 触发 update
      const host = svg(el)!
      expect(host.querySelector('script')).toBeNull()
      expect(host.querySelector('foreignObject')).toBeNull()
      expect(host.querySelector('image')).toBeNull()
      const path = host.querySelector('path')!
      expect(path.hasAttribute('onclick')).toBe(false)
      expect(path.getAttribute('d')).toBe('M0 0 L9 9')
      expect(path.getAttribute('fill')).toBe('green')
      expect(host.getAttribute('viewBox')).toBe('0 0 32 32')
      expect(host.getAttribute('fill')).toBe('blue')
      expect(host.getAttribute('width')).toBe('32')
    })
  })

  describe('registerIcon 图标库注册', () => {
    it('注册后 name 可用（自定义注册优先于内置注册表）', () => {
      // 注意：用独有名字避免污染其他测试文件对内置 'check' 的断言（模块级注册表跨文件共享）
      registerIcon('custom-heart', '<path d="M2 2 L14 14"/>')
      const el = mount({ name: 'custom-heart' })
      expect(svg(el)!.querySelector('path')?.getAttribute('d')).toBe('M2 2 L14 14')
      expect(el.shadowRoot!.querySelectorAll('path').length).toBe(1)
    })
  })

  describe('registerIconLibrary 远程图标库', () => {
    it('注册后 <oas-icon library name> 调 resolver + fetch 加载并内联渲染', async () => {
      const resolver = vi.fn((name: string) => `/icons/${name}.svg`)
      registerIconLibrary('lib-demo', { resolver })
      const svgStr = '<svg viewBox="0 0 24 24"><path d="M2 2 L20 20"/></svg>'
      const fetchMock = vi.fn(() => Promise.resolve({ ok: true, text: () => Promise.resolve(svgStr) }))
      vi.stubGlobal('fetch', fetchMock)
      try {
        const el = mount({ library: 'lib-demo', name: 'heart' })
        expect(resolver).toHaveBeenCalledWith('heart', undefined, undefined)
        await vi.waitFor(() => {
          expect(svg(el)!.querySelector('path')?.getAttribute('d')).toBe('M2 2 L20 20')
        })
        expect(fetchMock).toHaveBeenCalledWith('/icons/heart.svg')
        expect(svg(el)!.getAttribute('viewBox')).toBe('0 0 24 24')
      } finally {
        vi.unstubAllGlobals()
      }
    })

    it('加载失败静默兜底（空 svg，aria-hidden）', async () => {
      registerIconLibrary('lib-fail', { resolver: (name: string) => `/nope/${name}.svg` })
      vi.stubGlobal(
        'fetch',
        vi.fn(() => Promise.reject(new Error('network'))),
      )
      try {
        const el = mount({ library: 'lib-fail', name: 'star' })
        await vi.waitFor(() => {
          expect(svg(el)!.childNodes.length).toBe(0)
        })
        expect(el.getAttribute('aria-hidden')).toBe('true')
      } finally {
        vi.unstubAllGlobals()
      }
    })

    it('mutator 收到消毒后的内部 svg 元素（内容写入后调用、危险载荷已剔除）', async () => {
      const mutator = vi.fn()
      registerIconLibrary('lib-mut', {
        resolver: (name: string) => `/m/${name}.svg`,
        mutator,
      })
      vi.stubGlobal(
        'fetch',
        vi.fn(() =>
          Promise.resolve({
            ok: true,
            text: () =>
              Promise.resolve(
                '<svg viewBox="0 0 24 24" fill="red"><script>window.__xss=1</script><path d="M1 1"/></svg>',
              ),
          }),
        ),
      )
      try {
        const el = mount({ library: 'lib-mut', name: 'star' })
        await vi.waitFor(() => {
          expect(mutator).toHaveBeenCalledTimes(1)
        })
        const mutatorArg = mutator.mock.calls[0]?.[0]
        expect(mutatorArg).toBe(svg(el))
        // 内联内容已就位且已消毒（mutator 在消毒内容写入之后执行）
        expect(mutatorArg.querySelector('path')?.getAttribute('d')).toBe('M1 1')
        expect(mutatorArg.querySelector('script')).toBeNull()
        expect(mutatorArg.getAttribute('fill')).toBe('red')
      } finally {
        vi.unstubAllGlobals()
      }
    })

    it('spriteSheet 模式渲染 <use href="url#name">，不 fetch 不内联', () => {
      const resolver = vi.fn(() => '/demo-sprite.svg')
      registerIconLibrary('lib-sprite', { resolver, spriteSheet: true })
      const fetchMock = vi.fn()
      vi.stubGlobal('fetch', fetchMock)
      try {
        const el = mount({ library: 'lib-sprite', name: 'heart' })
        const use = svg(el)!.querySelector('use')
        expect(use!.getAttribute('href')).toBe('/demo-sprite.svg#heart')
        expect(fetchMock).not.toHaveBeenCalled()
        // 外观控制仍生效（width 来自 size）
        expect(svg(el)!.getAttribute('width')).toBe('1em')
      } finally {
        vi.unstubAllGlobals()
      }
    })

    it('library 未注册回退 name 逻辑（内置/registerIcon 均可用）', () => {
      registerIcon('fallback-custom', '<path d="M1 1 L9 9"/>')
      const builtin = mount({ library: 'unregistered', name: 'check' })
      expect(builtin.shadowRoot!.querySelector('path')?.getAttribute('d')).toContain('M3.5 8.5')
      const custom = mount({ library: 'unregistered', name: 'fallback-custom' })
      expect(custom.shadowRoot!.querySelector('path')?.getAttribute('d')).toBe('M1 1 L9 9')
    })

    it('library 未注册且无有效 name → 空态兜底', () => {
      const el = mount({ library: 'unregistered' })
      expect(svg(el)!.childNodes.length).toBe(0)
      expect(el.getAttribute('aria-hidden')).toBe('true')
    })

    it('family/variant 属性透传给 resolver', async () => {
      const resolver = vi.fn((name: string, family?: string, variant?: string) => `/x/${family}/${variant}/${name}.svg`)
      registerIconLibrary('lib-fv', { resolver })
      const fetchMock = vi.fn(() =>
        Promise.resolve({
          ok: true,
          text: () => Promise.resolve('<svg viewBox="0 0 24 24"><path d="M1 1"/></svg>'),
        }),
      )
      vi.stubGlobal('fetch', fetchMock)
      try {
        const el = mount({
          library: 'lib-fv',
          name: 'arrow-right',
          family: 'outlined',
          variant: 'sharp',
        })
        expect(resolver).toHaveBeenCalledWith('arrow-right', 'outlined', 'sharp')
        await vi.waitFor(() => {
          expect(fetchMock).toHaveBeenCalledWith('/x/outlined/sharp/arrow-right.svg')
        })
      } finally {
        vi.unstubAllGlobals()
      }
    })

    it('library 异步加载防竞态：切换图标后旧响应不覆盖', async () => {
      let resolveA!: (r: { ok: boolean; text: () => Promise<string> }) => void
      let resolveB!: (r: { ok: boolean; text: () => Promise<string> }) => void
      registerIconLibrary('lib-race', { resolver: (name: string) => `/race/${name}.svg` })
      const fetchMock = vi.fn((url: string) =>
        url.includes('a.svg')
          ? new Promise((r) => {
              resolveA = r
            })
          : new Promise((r) => {
              resolveB = r
            }),
      )
      vi.stubGlobal('fetch', fetchMock)
      try {
        const el = mount({ library: 'lib-race', name: 'a' })
        el.setAttribute('name', 'b') // 后发请求先完成
        resolveA({
          ok: true,
          text: () => Promise.resolve('<svg viewBox="0 0 24 24"><path d="A"/></svg>'),
        })
        await Promise.resolve()
        resolveB({
          ok: true,
          text: () => Promise.resolve('<svg viewBox="0 0 24 24"><path d="B"/></svg>'),
        })
        await vi.waitFor(() => {
          expect(svg(el)!.querySelector('path')?.getAttribute('d')).toBe('B')
        })
      } finally {
        vi.unstubAllGlobals()
      }
    })

    it('library 图标支持 size/color/spin/rotate/flip/depth 外观组合', async () => {
      registerIconLibrary('lib-look', { resolver: (name: string) => `/look/${name}.svg` })
      vi.stubGlobal(
        'fetch',
        vi.fn(() =>
          Promise.resolve({
            ok: true,
            text: () => Promise.resolve('<svg viewBox="0 0 24 24"><path d="M1 1"/></svg>'),
          }),
        ),
      )
      try {
        const el = mount({
          library: 'lib-look',
          name: 'gear',
          size: '24',
          color: 'var(--oas-color-primary)',
          spin: '',
          rotate: '45',
          flip: 'x',
          depth: '2',
        })
        await vi.waitFor(() => {
          expect(svg(el)!.querySelector('path')?.tagName.toLowerCase()).toBe('path')
        })
        expect(svg(el)!.getAttribute('width')).toBe('24')
        expect(el.style.color).toBe('var(--oas-color-primary)')
        expect(svg(el)!.style.animation).toContain('oas-icon-spin')
        const t = svg(el)!.style.transform
        expect(t).toContain('rotate(45deg)')
        expect(t).toContain('scaleX(-1)')
        expect(svg(el)!.style.opacity).toBe('0.8')
      } finally {
        vi.unstubAllGlobals()
      }
    })
  })

  describe('animation 动画预设', () => {
    it('各预设映射到对应 CSS animation 简写', () => {
      const cases: Array<[string, string]> = [
        ['spin', 'oas-icon-spin 1s linear infinite'],
        ['spin-pulse', 'oas-icon-spin 1.2s steps(8, end) infinite'],
        ['spin-reverse', 'oas-icon-spin-reverse 1s linear infinite'],
        ['spin-snap', 'oas-icon-spin-snap 2.4s ease-in-out infinite'],
        ['beat', 'oas-icon-beat 1.2s ease-in-out infinite'],
        ['fade', 'oas-icon-fade 1.5s ease-in-out infinite'],
        ['beat-fade', 'oas-icon-beat-fade 1.6s ease-in-out infinite'],
        ['bounce', 'oas-icon-bounce 1.5s ease-in-out infinite'],
        ['shake', 'oas-icon-shake 0.8s linear infinite'],
        ['swing', 'oas-icon-swing 2s ease-in-out infinite'],
        ['wag', 'oas-icon-wag 1.5s ease-in-out infinite'],
        ['buzz', 'oas-icon-buzz 0.9s linear infinite'],
        ['float', 'oas-icon-float 3s ease-in-out infinite'],
        ['jello', 'oas-icon-jello 1.2s linear infinite'],
      ]
      for (const [anim, expected] of cases) {
        const el = mount({ name: 'check', animation: anim })
        expect(svg(el)!.style.animation).toBe(expected)
        el.remove()
      }
    })

    it('非法 animation 值清空动画', () => {
      const el = mount({ name: 'check', animation: 'nope' })
      expect(svg(el)!.style.animation).toBe('')
    })

    it('spin 属性优先于 animation 时以 animation 为准（预设更完整）', () => {
      const el = mount({ name: 'check', spin: '', animation: 'beat' })
      expect(svg(el)!.style.animation).toContain('oas-icon-beat')
    })

    it('shadow 内定义全部 keyframes 且尊重 prefers-reduced-motion', () => {
      const el = mount({ name: 'check' })
      const css = readShadowStyleText(el.shadowRoot!)
      expect(css).toContain('@keyframes oas-icon-spin')
      expect(css).toContain('@keyframes oas-icon-jello')
      expect(css).toContain('@media (prefers-reduced-motion: reduce)')
    })
  })

  describe('duotone 双色', () => {
    it('duotone/swap-opacity 切换 svg data 标记', () => {
      const el = mount({ name: 'check', duotone: '' })
      expect(svg(el)!.getAttribute('data-duotone')).toBe('true')
      expect(svg(el)!.getAttribute('data-swap')).toBeNull()
      el.setAttribute('swap-opacity', '')
      expect(svg(el)!.getAttribute('data-swap')).toBe('true')
      el.removeAttribute('duotone')
      expect(svg(el)!.getAttribute('data-duotone')).toBeNull()
      // swap-opacity 独立于 duotone 存在
      expect(svg(el)!.getAttribute('data-swap')).toBe('true')
      el.removeAttribute('swap-opacity')
      expect(svg(el)!.getAttribute('data-swap')).toBeNull()
    })

    it('shadow 样式定义变量默认值（primary 1 / secondary 0.4）与分层着色规则', () => {
      const el = mount({ name: 'check', duotone: '' })
      const css = readShadowStyleText(el.shadowRoot!)
      expect(css).toContain('--oas-icon-primary-opacity: 1')
      expect(css).toContain('--oas-icon-secondary-opacity: 0.4')
      expect(css).toContain("svg[data-duotone='true'] > :first-child")
      expect(css).toContain("svg[data-duotone='true'] > :nth-child(2)")
    })
  })

  describe('canvas 占位框模式', () => {
    it('canvas 各模式控制 svg 宽高，size 显式优先', () => {
      const el = mount({ name: 'check' })
      expect(svg(el)!.getAttribute('width')).toBe('1em')
      expect(svg(el)!.getAttribute('height')).toBe('1em')
      el.setAttribute('canvas', 'fixed')
      expect(svg(el)!.getAttribute('width')).toBe('1.25em')
      expect(svg(el)!.getAttribute('height')).toBe('1em')
      el.setAttribute('canvas', 'square')
      expect(svg(el)!.getAttribute('width')).toBe('1.25em')
      expect(svg(el)!.getAttribute('height')).toBe('1.25em')
      el.setAttribute('canvas', 'roomy')
      expect(svg(el)!.getAttribute('width')).toBe('1.5em')
      expect(svg(el)!.getAttribute('height')).toBe('1.5em')
      el.setAttribute('canvas', 'auto')
      expect(svg(el)!.getAttribute('width')).toBeNull()
      expect(svg(el)!.getAttribute('height')).toBe('1em')
      // size 显式优先于 canvas
      el.setAttribute('size', '24')
      expect(svg(el)!.getAttribute('width')).toBe('24')
      expect(svg(el)!.getAttribute('height')).toBe('24')
    })
  })

  describe('depth 透明度层级', () => {
    it('depth 1-5 对应 100%→20% 透明度', () => {
      const el = mount({ name: 'check', depth: '1' })
      expect(svg(el)!.style.opacity).toBe('1')
      el.setAttribute('depth', '2')
      expect(svg(el)!.style.opacity).toBe('0.8')
      el.setAttribute('depth', '3')
      expect(svg(el)!.style.opacity).toBe('0.6')
      el.setAttribute('depth', '4')
      expect(svg(el)!.style.opacity).toBe('0.4')
      el.setAttribute('depth', '5')
      expect(svg(el)!.style.opacity).toBe('0.2')
      el.removeAttribute('depth')
      expect(svg(el)!.style.opacity).toBe('')
    })

    it('非法 depth 忽略', () => {
      const el = mount({ name: 'check', depth: '9' })
      expect(svg(el)!.style.opacity).toBe('')
    })
  })

  describe('registerIconAlias 别名（含前缀）', () => {
    it('别名进入 index 公共导出', () => {
      expect(typeof registerIconAlias).toBe('function')
    })

    it('精确别名：name 解析到目标注册图标', () => {
      registerIcon('alias-target-exact', '<path d="M1 2 L3 4"/>')
      registerIconAlias('alias-home', 'alias-target-exact')
      const el = mount({ name: 'alias-home' })
      expect(svg(el)!.querySelector('path')?.getAttribute('d')).toBe('M1 2 L3 4')
    })

    it('前缀别名：别名前缀替换为目标前缀', () => {
      registerIcon('pfx-icon-star', '<path d="M5 5 L6 6"/>')
      registerIconAlias('pfx-', 'pfx-icon-')
      const el = mount({ name: 'pfx-star' })
      expect(svg(el)!.querySelector('path')?.getAttribute('d')).toBe('M5 5 L6 6')
    })

    it('lookupIcon 走别名解析（全消费方共享）', () => {
      registerIcon('alias-lookup-target', '<path d="M9 9"/>')
      registerIconAlias('al-', 'alias-lookup-')
      expect(lookupIcon('al-target')).toBe('<path d="M9 9"/>')
    })

    it('未注册别名时原样回退（不误伤内置图标）', () => {
      expect(lookupIcon('check')).toContain('M3.5 8.5')
    })
  })

  describe('iconfont-url 远程图标字体脚本', () => {
    // happy-dom 沙箱禁用脚本文件加载：真实注入 <script src> 会向其虚拟控制台抛诊断。
    // 这里拦截 document.head.appendChild 捕获节点（不连接），再手动派发 load/error
    // 驱动被测的「加载 → 重渲染」路径，既避免环境噪声又精确覆盖状态机。
    let appended: HTMLScriptElement[]
    let appendSpy: ReturnType<typeof vi.spyOn>
    beforeEach(() => {
      document.head.innerHTML = ''
      appended = []
      const head = document.head
      const orig = head.appendChild.bind(head)
      appendSpy = vi.spyOn(head, 'appendChild').mockImplementation(((node: Node) => {
        if (node instanceof HTMLScriptElement) {
          appended.push(node)
          return node
        }
        return orig(node)
      }) as typeof head.appendChild)
    })
    afterEach(() => {
      appendSpy.mockRestore()
    })

    it('进入 observedAttributes', () => {
      expect(OASIcon.observedAttributes).toContain('iconfont-url')
    })

    it('注入 project 脚本并按 URL 去重（同一 URL 只注入一次）', () => {
      const url = 'data:text/javascript,window.__oasIfA=1'
      mount({ 'iconfont-url': url, name: 'icon-star' })
      mount({ 'iconfont-url': url, name: 'icon-heart' })
      expect(appended.length).toBe(1)
      expect(appended[0]!.getAttribute('src')).toBe(url)
      expect(appended[0]!.getAttribute('data-oas-iconfont')).toBe(url)
    })

    it('加载前空态，加载完成后内联渲染 symbol 内容（Shadow DOM 跨树 #fragment 引用不可用）', async () => {
      const url = 'data:text/javascript,window.__oasIfB=1'
      makeSymbolSprite([
        ['icon-star', '<path d="M10 10" fill="currentColor"/>'],
        ['icon-heart', '<path d="M20 20" fill="currentColor"/>'],
      ])
      const a = mount({ 'iconfont-url': url, name: 'icon-star' })
      const b = mount({ 'iconfont-url': url, name: 'icon-heart' })
      expect(svg(a)!.querySelector('path')).toBeNull()
      appended[0]!.dispatchEvent(new Event('load'))
      await vi.waitFor(() => {
        expect(svg(a)!.querySelector('path')?.tagName.toLowerCase()).toBe('path')
      })
      expect(svg(a)!.querySelector('path')!.getAttribute('d')).toBe('M10 10')
      expect(svg(b)!.querySelector('path')!.getAttribute('d')).toBe('M20 20')
      // symbol 的 viewBox 一并复制；外观控制仍生效
      expect(svg(a)!.getAttribute('viewBox')).toBe('0 0 1024 1024')
      expect(svg(a)!.getAttribute('width')).toBe('1em')
    })

    it('无 name 时保持空态（不注入无意义内容）', () => {
      const el = mount({ 'iconfont-url': 'data:text/javascript,window.__oasIfC=1' })
      expect(svg(el)!.childNodes.length).toBe(0)
    })

    it('脚本加载失败静默兜底（保持空态不抛错）', () => {
      const url = 'data:text/javascript,window.__oasIfFail=1'
      const el = mount({ 'iconfont-url': url, name: 'icon-x' })
      appended[0]!.dispatchEvent(new Event('error'))
      expect(svg(el)!.querySelector('path')).toBeNull()
    })

    it('脚本已加载但项目无该 symbol 时保持空态', () => {
      const url = 'data:text/javascript,window.__oasIfMissing=1'
      const el = mount({ 'iconfont-url': url, name: 'icon-nope' })
      appended[0]!.dispatchEvent(new Event('load'))
      expect(svg(el)!.childNodes.length).toBe(0)
    })

    it('别名参与 iconfont 符号名解析', () => {
      const url = 'data:text/javascript,window.__oasIfAlias=1'
      registerIconAlias('if-', 'icon-')
      makeSymbolSprite([['icon-star', '<path d="M9 9"/>']])
      const el = mount({ 'iconfont-url': url, name: 'if-star' })
      appended[0]!.dispatchEvent(new Event('load'))
      expect(svg(el)!.querySelector('path')?.getAttribute('d')).toBe('M9 9')
    })

    it('显式移除 iconfont-url 后回退 name 注册表', () => {
      const url = 'data:text/javascript,window.__oasIfD=1'
      const el = mount({ 'iconfont-url': url, name: 'check' })
      el.removeAttribute('iconfont-url')
      expect(svg(el)!.querySelector('path')?.getAttribute('d')).toContain('M3.5 8.5')
    })
  })
})

describe('OASIcon 未解析 dev 提示（icon-hint）通道与宽限集成', () => {
  let appendedScripts: HTMLScriptElement[]
  let appendSpy: ReturnType<typeof vi.spyOn>
  const GRACE = 1000

  beforeEach(() => {
    vi.useFakeTimers()
    document.body.innerHTML = ''
    document.head.innerHTML = ''
    appendedScripts = []
    const head = document.head
    const orig = head.appendChild.bind(head)
    appendSpy = vi.spyOn(head, 'appendChild').mockImplementation(((node: Node) => {
      if (node instanceof HTMLScriptElement) {
        appendedScripts.push(node)
        return node
      }
      return orig(node)
    }) as typeof head.appendChild)
  })

  afterEach(() => {
    appendSpy.mockRestore()
    vi.clearAllTimers()
    vi.useRealTimers()
    vi.restoreAllMocks()
    document.body.innerHTML = ''
  })

  // 本文件前序 describe 在真实计时器下挂载过 'not-exist' 等未注册图标，其宽限期真实 timer 可能在本组用例期间到期；
  // 故统一按「本用例图标名 + 未解析」过滤计数，既保持断言强度又完全隔离跨用例真实 timer 串扰。
  const warningsFor = (spy: { mock: { calls: unknown[][] } }, name: string): string[] =>
    spy.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('未解析') && m.includes(name))

  it('⑥ library 通道：库已注册的正常渲染实例 → 完整观察窗 0 误报且 <use> 渲染正确', async () => {
    const { ICON_HINT_GRACE_MS } = await import('../../shared/icon-hint.js')
    const grace = ICON_HINT_GRACE_MS ?? GRACE
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    registerIconLibrary('hint-int-lib-ready', {
      resolver: () => '/sprite.svg',
      spriteSheet: true,
    })
    const el = mount({ library: 'hint-int-lib-ready', name: 'hint-int-sprite-a' })
    await vi.advanceTimersByTimeAsync(grace * 2)
    expect(warningsFor(spy, 'hint-int-sprite-a')).toEqual([])
    expect(svg(el)!.querySelector('use')?.getAttribute('href')).toBe('/sprite.svg#hint-int-sprite-a')
  })

  it('⑥ library 通道：先挂 library 属性、异步注册库后刷新（文档页 demo 时序）→ 0 误报且渲染成功', async () => {
    const { ICON_HINT_GRACE_MS } = await import('../../shared/icon-hint.js')
    const grace = ICON_HINT_GRACE_MS ?? GRACE
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const el = mount({ library: 'hint-int-lib-late', name: 'hint-int-sprite-b' })
    expect(svg(el)!.querySelector('use')).toBeNull()

    await vi.advanceTimersByTimeAsync(120)
    registerIconLibrary('hint-int-lib-late', {
      resolver: () => '/demo-sprite.svg',
      spriteSheet: true,
    })
    el.removeAttribute('library')
    el.setAttribute('library', 'hint-int-lib-late')

    await vi.advanceTimersByTimeAsync(grace * 2)
    expect(warningsFor(spy, 'hint-int-sprite-b')).toEqual([])
    expect(svg(el)!.querySelector('use')?.getAttribute('href')).toBe('/demo-sprite.svg#hint-int-sprite-b')
  })

  it('⑥ iconfont-url 通道：初始带 iconfont-url 的正常渲染实例 → 0 误报且 symbol 内联渲染', async () => {
    const { ICON_HINT_GRACE_MS } = await import('../../shared/icon-hint.js')
    const grace = ICON_HINT_GRACE_MS ?? GRACE
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    makeSymbolSprite([['hint-int-if-star', '<path d="M7 8"/>']])
    const el = mount({ 'iconfont-url': 'data:text/javascript,window.__hintIntIf1=1', name: 'hint-int-if-star' })
    appendedScripts[0]!.dispatchEvent(new Event('load'))

    await vi.advanceTimersByTimeAsync(grace * 2)
    expect(warningsFor(spy, 'hint-int-if-star')).toEqual([])
    expect(svg(el)!.querySelector('path')?.getAttribute('d')).toBe('M7 8')
  })

  it('⑥ iconfont 异步补挂场景（先只有 name，后设别名与 iconfont-url，文档页 i-star 时序）→ 0 误报且渲染成功', async () => {
    const { ICON_HINT_GRACE_MS } = await import('../../shared/icon-hint.js')
    const grace = ICON_HINT_GRACE_MS ?? GRACE
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const el = mount({ name: 'hintif-ist-late' })
    expect(svg(el)!.querySelector('path')).toBeNull()

    await vi.advanceTimersByTimeAsync(120)
    registerIconAlias('hintif-', 'hinticon-')
    makeSymbolSprite([['hinticon-ist-late', '<path d="M11 12"/>']])
    el.setAttribute('iconfont-url', 'data:text/javascript,window.__hintIntIfLate=1')
    appendedScripts[0]!.dispatchEvent(new Event('load'))

    await vi.advanceTimersByTimeAsync(grace * 2)
    expect(warningsFor(spy, 'hintif-ist-late')).toEqual([])
    expect(svg(el)!.querySelector('path')?.getAttribute('d')).toBe('M11 12')
  })

  it('⑥ 自定义图标异步晚注册（200ms 后 registerIcon 并刷新）→ 0 误报且内联渲染', async () => {
    const { ICON_HINT_GRACE_MS } = await import('../../shared/icon-hint.js')
    const grace = ICON_HINT_GRACE_MS ?? GRACE
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const el = mount({ name: 'hint-int-custom-late-star' })

    await vi.advanceTimersByTimeAsync(200)
    registerIcon('hint-int-custom-late-star', '<path d="M13 14"/>')
    el.setAttribute('size', '24')

    await vi.advanceTimersByTimeAsync(grace * 2)
    expect(warningsFor(spy, 'hint-int-custom-late-star')).toEqual([])
    expect(svg(el)!.querySelector('path')?.getAttribute('d')).toBe('M13 14')
  })

  it('⑥ 真缺失图标未被阉掉：无 library/iconfont 且永不注册 → 宽限后恰 warn 一次并含名字', async () => {
    const { ICON_HINT_GRACE_MS } = await import('../../shared/icon-hint.js')
    const grace = ICON_HINT_GRACE_MS ?? GRACE
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const name = 'oas-icon-definitely-missing-int-xyz'
    mount({ name })

    await vi.advanceTimersByTimeAsync(grace - 1)
    expect(warningsFor(spy, name)).toEqual([])
    await vi.advanceTimersByTimeAsync(1)
    expect(warningsFor(spy, name)).toHaveLength(1)

    await vi.advanceTimersByTimeAsync(grace * 2)
    expect(warningsFor(spy, name)).toHaveLength(1)
  })

  it('⑥ 错误库名且始终未注册（library 通道真异常）→ 宽限后仍 warn 一次', async () => {
    const { ICON_HINT_GRACE_MS } = await import('../../shared/icon-hint.js')
    const grace = ICON_HINT_GRACE_MS ?? GRACE
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    mount({ library: 'hint-int-typo-lib-never-reg', name: 'hint-int-typo-icon-xyz' })

    await vi.advanceTimersByTimeAsync(grace)
    expect(warningsFor(spy, 'hint-int-typo-icon-xyz')).toHaveLength(1)
  })
})
