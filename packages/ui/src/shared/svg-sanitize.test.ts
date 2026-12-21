import { describe, expect, it } from 'vitest'
import { parseAndRebuildSvg, sanitizeSvgElement } from './svg-sanitize.js'

const SVG_NS = 'http://www.w3.org/2000/svg'

describe('parseAndRebuildSvg（远程 SVG 文本 → 消毒 + 主文档命名空间重建）', () => {
  it('解析合法 SVG：根为主文档 SVG 命名空间元素，表现属性保留', () => {
    const root = parseAndRebuildSvg(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M1 1 L5 5"/></svg>',
    )!
    expect(root).toBeInstanceOf(SVGSVGElement)
    expect(root.localName).toBe('svg')
    expect(root.namespaceURI).toBe(SVG_NS)
    expect(root.ownerDocument).toBe(document)
    expect(root.getAttribute('viewBox')).toBe('0 0 24 24')
    expect(root.getAttribute('stroke')).toBe('currentColor')
    expect(root.getAttribute('fill')).toBe('none')
    expect(root.querySelector('path')?.getAttribute('d')).toBe('M1 1 L5 5')
  })

  it('无 xmlns 声明的源同样重建为 SVG 命名空间（老图标库导出格式兼容），xmlns 声明剥离', () => {
    const root = parseAndRebuildSvg('<svg viewBox="0 0 24 24"><path d="M2 2"/></svg>')!
    expect(root.namespaceURI).toBe(SVG_NS)
    expect(root.querySelector('path')!.namespaceURI).toBe(SVG_NS)
    expect(root.hasAttribute('xmlns')).toBe(false)
  })

  it('xlink:href 重建为真 XLink 命名空间（<use xlink:href="#x"> 旧式引用不回归）', () => {
    const root = parseAndRebuildSvg(
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 24 24"><use xlink:href="#legacy-shape"/></svg>',
    )!
    const use = root.querySelector('use')!
    expect(use.getAttribute('xlink:href')).toBe('#legacy-shape')
    expect(use.getAttributeNS('http://www.w3.org/1999/xlink', 'href')).toBe('#legacy-shape')
  })

  it('foreignObject（含 img onerror 载荷）整棵剔除，合法兄弟节点保留', () => {
    const root = parseAndRebuildSvg(
      '<svg viewBox="0 0 24 24"><foreignObject><img src="x" onerror="window.__xss=1"/></foreignObject><path d="M1 1"/></svg>',
    )!
    expect(root.querySelector('foreignObject')).toBeNull()
    expect(root.querySelector('img')).toBeNull()
    expect(root.querySelector('path')?.getAttribute('d')).toBe('M1 1')
  })

  it('外层 svg 的 onload / 子元素 onclick 等事件属性剔除，viewBox/fill 保留', () => {
    const root = parseAndRebuildSvg(
      '<svg viewBox="0 0 24 24" onload="window.__xss=1"><g onclick="window.__xss=1" fill="red"><path d="M2 2"/></g></svg>',
    )!
    expect(root.hasAttribute('onload')).toBe(false)
    const g = root.querySelector('g')!
    expect(g.hasAttribute('onclick')).toBe(false)
    expect(g.getAttribute('fill')).toBe('red')
    // 大小写变体同样剔除（XML 下属性名大小写敏感，一律不放过）
    const root2 = parseAndRebuildSvg('<svg ONLOAD="window.__xss=1"><path d="M3 3"/></svg>')!
    expect(root2.hasAttribute('ONLOAD')).toBe(false)
    expect(root2.hasAttribute('onload')).toBe(false)
  })

  it('script 元素剔除', () => {
    const root = parseAndRebuildSvg('<svg><script>window.__xss=1</script><path d="M4 4"/></svg>')!
    expect(root.querySelector('script')).toBeNull()
    expect(root.querySelector('path')?.getAttribute('d')).toBe('M4 4')
  })

  it('SMIL 动画家族（animate/animateTransform/animateMotion/set/discard）整棵剔除', () => {
    const root = parseAndRebuildSvg(
      '<svg><animate attributeName="href" values="javascript:window.__xss=1"/><animateTransform attributeName="transform" type="scale"/><animateMotion/><set attributeName="x" to="1"/><discard begin="0"/><path d="M5 5"/></svg>',
    )!
    for (const tag of ['animate', 'animateTransform', 'animateMotion', 'set', 'discard']) {
      expect(root.querySelector(tag)).toBeNull()
    }
    expect(root.querySelector('path')?.getAttribute('d')).toBe('M5 5')
  })

  it('a（xlink:href javascript:）整棵剔除', () => {
    const root = parseAndRebuildSvg(
      '<svg><a xlink:href="javascript:window.__xss=1"><path d="M6 6"/></a><path d="M7 7"/></svg>',
    )!
    expect(root.querySelector('a')).toBeNull()
    expect(root.querySelector('path[d="M6 6"]')).toBeNull()
    expect(root.querySelector('path[d="M7 7"]')).toBeInstanceOf(Element)
  })

  it('use 的 href 仅允许 #fragment（阻断 data:image/svg+xml / javascript:）', () => {
    const root = parseAndRebuildSvg(
      '<svg><use href="data:image/svg+xml;base64,PHN2Zz48L3N2Zz4="/><use href="javascript:window.__xss=1"/><use href="#ok-shape" fill="currentColor"/></svg>',
    )!
    const uses = root.querySelectorAll('use')
    expect(uses.length).toBe(3)
    expect(uses[0]!.getAttribute('href')).toBeNull()
    expect(uses[1]!.getAttribute('href')).toBeNull()
    expect(uses[2]!.getAttribute('href')).toBe('#ok-shape')
    expect(uses[2]!.getAttribute('fill')).toBe('currentColor')
  })

  it('href / xlink:href 在任意白名单元素上仅允许 #fragment', () => {
    const root = parseAndRebuildSvg(
      '<svg><path href="javascript:window.__xss=1" d="M8 8"/><rect xlink:href="https://evil.example/x" width="2" height="2"/></svg>',
    )!
    expect(root.querySelector('path')!.hasAttribute('href')).toBe(false)
    expect(root.querySelector('rect')!.hasAttribute('xlink:href')).toBe(false)
  })

  it('危险 style 属性整条剔除（expression/javascript:/vbscript:/@import/外部 url），安全 style 保留', () => {
    const root = parseAndRebuildSvg(
      '<svg><path d="M9 9" style="background:url(javascript:window.__xss=1)"/><circle r="2" style="fill:red"/><rect width="1" height="1" style="content:@import url(evil.css)"/><ellipse rx="1" ry="1" style="width:expression(alert(1))"/><line x1="0" y1="0" x2="1" y2="1" style="fill:url(https://evil.example/i.png)"/></svg>',
    )!
    expect(root.querySelector('path')!.hasAttribute('style')).toBe(false)
    expect(root.querySelector('path')!.getAttribute('d')).toBe('M9 9')
    expect(root.querySelector('circle')!.getAttribute('style')).toBe('fill:red')
    expect(root.querySelector('rect')!.hasAttribute('style')).toBe(false)
    expect(root.querySelector('ellipse')!.hasAttribute('style')).toBe(false)
    expect(root.querySelector('line')!.hasAttribute('style')).toBe(false)
  })

  it('属性值中的外部 url(...) 引用剔除该属性，#fragment 引用保留', () => {
    const root = parseAndRebuildSvg(
      '<svg><path d="M10 10" fill="url(#grad-ok)" clip-path="url(#clip-ok)" filter="url(https://evil.example/f)"/></svg>',
    )!
    const path = root.querySelector('path')!
    expect(path.getAttribute('fill')).toBe('url(#grad-ok)')
    expect(path.getAttribute('clip-path')).toBe('url(#clip-ok)')
    expect(path.hasAttribute('filter')).toBe(false)
  })

  it('tabindex / autofocus / srcdoc / is 属性剔除', () => {
    const root = parseAndRebuildSvg(
      '<svg tabindex="1" autofocus="autofocus"><path d="M11 11" tabindex="2" is="oas-x" srcdoc="&lt;script&gt;"/></svg>',
    )!
    expect(root.hasAttribute('tabindex')).toBe(false)
    expect(root.hasAttribute('autofocus')).toBe(false)
    const path = root.querySelector('path')!
    expect(path.hasAttribute('tabindex')).toBe(false)
    expect(path.hasAttribute('is')).toBe(false)
    expect(path.hasAttribute('srcdoc')).toBe(false)
    expect(path.getAttribute('d')).toBe('M11 11')
  })

  it('image / iframe / html 嵌入元素剔除', () => {
    const root = parseAndRebuildSvg(
      '<svg><image href="https://evil.example/t.png"/><iframe src="https://evil.example"/><path d="M12 12"/></svg>',
    )!
    expect(root.querySelector('image')).toBeNull()
    expect(root.querySelector('iframe')).toBeNull()
    expect(root.querySelector('path')?.getAttribute('d')).toBe('M12 12')
  })

  it('合法多色/描边/滤镜/引用结构完整保留', () => {
    const svg = [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill-rule="evenodd" stroke="currentColor" stroke-width="1.5">',
      '<defs>',
      '<linearGradient id="grad-ok" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f00"/><stop offset="1" stop-color="#00f"/></linearGradient>',
      '<radialGradient id="rg-ok"><stop offset="0" stop-color="#fff"/></radialGradient>',
      '<clipPath id="clip-ok"><circle cx="12" cy="12" r="9"/></clipPath>',
      '<mask id="msk-ok"><rect width="20" height="20" fill="white"/></mask>',
      '<symbol id="sym-ok" viewBox="0 0 10 10"><rect width="10" height="10"/></symbol>',
      '<marker id="mk-ok" viewBox="0 0 10 10"><path d="M0 0 L10 5 L0 10"/></marker>',
      '<pattern id="pt-ok" width="4" height="4"><circle cx="2" cy="2" r="1"/></pattern>',
      '<filter id="fx-ok"><feGaussianBlur stdDeviation="1"/><feOffset dx="1" dy="1"/><feFlood flood-color="#000"/><feComposite in2="SourceAlpha" operator="in"/><feBlend in2="SourceGraphic"/><feColorMatrix type="matrix" values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 1 0"/><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>',
      '<filter id="fx2-ok"><feDropShadow dx="1" dy="1" stdDeviation="1"/><feMorphology operator="dilate" radius="1"/><feTurbulence type="fractalNoise" baseFrequency="0.1"/><feDisplacementMap in="SourceGraphic" scale="2"/></filter>',
      '</defs>',
      '<title>图标</title>',
      '<desc>合法多色图标</desc>',
      '<g opacity="0.9" clip-path="url(#clip-ok)" transform="translate(1 1)">',
      '<path d="M1 1 L5 5" fill="url(#grad-ok)"/>',
      '<circle cx="6" cy="6" r="2" fill="url(#rg-ok)" mask="url(#msk-ok)"/>',
      '<polyline points="1,1 2,2 3,3" fill="none"/>',
      '<polygon points="1,1 2,2 3,3"/>',
      '<ellipse cx="2" cy="2" rx="1" ry="2"/>',
      '<line x1="0" y1="0" x2="1" y2="1"/>',
      '<use href="#sym-ok"/>',
      '<text x="1" y="2" font-size="4">A<tspan dy="1">B</tspan></text>',
      '<path d="M8 8" filter="url(#fx-ok)" mask="url(#msk-ok)" marker-end="url(#mk-ok)" fill="url(#pt-ok)"/>',
      '</g>',
      '</svg>',
    ].join('')
    const root = parseAndRebuildSvg(svg)!
    expect(root.getAttribute('viewBox')).toBe('0 0 24 24')
    expect(root.getAttribute('fill-rule')).toBe('evenodd')
    expect(root.getAttribute('stroke')).toBe('currentColor')
    expect(root.getAttribute('stroke-width')).toBe('1.5')
    for (const sel of [
      'defs',
      'linearGradient[id="grad-ok"]',
      'linearGradient stop[offset="1"]',
      'radialGradient[id="rg-ok"]',
      'clipPath[id="clip-ok"]',
      'mask[id="msk-ok"]',
      'symbol[id="sym-ok"]',
      'marker[id="mk-ok"]',
      'pattern[id="pt-ok"]',
      'filter feGaussianBlur',
      'filter feOffset',
      'filter feMerge feMergeNode',
      'filter feFlood',
      'filter feComposite',
      'filter feColorMatrix',
      'filter feBlend',
      'feDropShadow',
      'feMorphology',
      'feTurbulence',
      'feDisplacementMap',
      'title',
      'desc',
      'g > path',
      'g circle',
      'g polyline',
      'g polygon',
      'g ellipse',
      'g line',
      'use[href="#sym-ok"]',
      'text tspan',
    ]) {
      expect(root.querySelector(sel), `应保留 ${sel}`).toBeInstanceOf(Element)
    }
    const g = root.querySelector('g')!
    expect(g.getAttribute('opacity')).toBe('0.9')
    expect(g.getAttribute('clip-path')).toBe('url(#clip-ok)')
    expect(g.getAttribute('transform')).toBe('translate(1 1)')
    expect(root.querySelector('g > path')!.getAttribute('fill')).toBe('url(#grad-ok)')
    expect(root.querySelector('g > path[d="M8 8"]')!.getAttribute('filter')).toBe('url(#fx-ok)')
    expect(root.querySelector('g > text')!.getAttribute('font-size')).toBe('4')
    // 文本内容保留（title / text）
    expect(root.querySelector('title')!.textContent).toBe('图标')
    expect(root.querySelector('text')!.textContent).toBe('AB')
  })

  it('嵌套 svg 视口保留', () => {
    const root = parseAndRebuildSvg(
      '<svg viewBox="0 0 24 24"><svg x="2" y="2" viewBox="0 0 8 8"><path d="M1 1"/></svg></svg>',
    )!
    expect(root.querySelector('svg > svg')?.getAttribute('viewBox')).toBe('0 0 8 8')
    expect(root.querySelector('svg > svg path')?.getAttribute('d')).toBe('M1 1')
  })

  it('非法 XML（未闭合/空串/纯文本）安全返回 null，不抛错', () => {
    expect(parseAndRebuildSvg('<svg><path d="M13 13')).toBeNull()
    expect(parseAndRebuildSvg('')).toBeNull()
    expect(parseAndRebuildSvg('not svg at all')).toBeNull()
    // 无值属性同样非法 XML（安全拒绝）
    expect(parseAndRebuildSvg('<svg tabindex="1" autofocus><path/></svg>')).toBeNull()
  })

  it('根不是 svg（div / html）包裹后子树剔除 → 空态', () => {
    // div/html 不在白名单：包裹进 svg 后消毒剔除整棵子树
    expect(parseAndRebuildSvg('<div><script>x</script></div>')!.querySelector('script')).toBeNull()
    expect(parseAndRebuildSvg('<div><script>x</script></div>')!.querySelector('div')).toBeNull()
    expect(parseAndRebuildSvg('<html><body><script>x</script></body></html>')!.querySelector('script')).toBeNull()
  })

  it('裸片段（无 svg 根）包裹后渲染：path / g / 多顶层图形恢复可渲染，恶意片段仍剔除', () => {
    const g = parseAndRebuildSvg('<g><path d="M3 3"/></g>')!
    expect(g.localName).toBe('svg')
    expect(g.querySelector('path')?.getAttribute('d')).toBe('M3 3')
    const multi = parseAndRebuildSvg('<path d="M1 1"/><path d="M2 2"/>')!
    expect(multi.querySelectorAll('path').length).toBe(2)
    // 带前导 XML 声明与注释的片段同样支持
    const prolog = parseAndRebuildSvg('<?xml version="1.0" encoding="UTF-8"?><!-- lead --><path d="M8 8"/>')!
    expect(prolog.querySelector('path')?.getAttribute('d')).toBe('M8 8')
    // 恶意片段包裹后白名单照常生效
    const evil = parseAndRebuildSvg(
      '<script>window.__xss=1</script><foreignObject><img onerror="window.__xss=1"/></foreignObject><path d="M4 4"/>',
    )!
    expect(evil.querySelector('script')).toBeNull()
    expect(evil.querySelector('foreignObject')).toBeNull()
    expect(evil.querySelector('path')?.getAttribute('d')).toBe('M4 4')
  })

  it('裸 & 归一：R&D 正常渲染，合法实体与字符引用保留', () => {
    const root = parseAndRebuildSvg('<svg><title>R&D</title><path d="M5 5"/></svg>')!
    expect(root.querySelector('title')!.textContent).toBe('R&D')
    expect(root.querySelector('path')?.getAttribute('d')).toBe('M5 5')
    const esc = parseAndRebuildSvg('<svg><title>a&amp;b &#65; &#x42;</title></svg>')!
    expect(esc.querySelector('title')!.textContent).toBe('a&b A B')
  })

  it('HTML5 SVG 大小写调整：viewbox→viewBox、小写标签归一后进白名单', () => {
    const root = parseAndRebuildSvg(
      '<svg viewbox="0 0 24 24" preserveaspectratio="xMidYMid meet"><clippath id="lc"><circle r="4"/></clippath><lineargradient id="lg"><stop offset="0" stop-color="#f00"/></lineargradient><g clip-path="url(#lc)" fill="url(#lg)" fill-rule="evenodd"><path d="M2 2"/></g></svg>',
    )!
    expect(root.getAttribute('viewBox')).toBe('0 0 24 24')
    expect(root.getAttribute('preserveAspectRatio')).toBe('xMidYMid meet')
    expect(root.querySelector('clipPath[id="lc"] circle')).toBeInstanceOf(Element)
    expect(root.querySelector('linearGradient[id="lg"] stop')).toBeInstanceOf(Element)
    const g = root.querySelector('g')!
    expect(g.getAttribute('clip-path')).toBe('url(#lc)')
    expect(g.getAttribute('fill')).toBe('url(#lg)')
    expect(g.getAttribute('fill-rule')).toBe('evenodd')
  })

  it('CSS 转义无法绕过 url(...) / 协议过滤（CSS Syntax §3.2 反转义后判定），合法值不误伤', () => {
    const root = parseAndRebuildSvg(
      '<svg><path d="M1 1" filter="\\75rl(https://evil.example/c.cur)" fill="u\\72 l(https://evil.example/i.png)"/><rect width="1" height="1" style="background:\\6a avascript:window.__xss=1"/><circle r="1" fill="url(#grad-ok)"/><ellipse rx="1" ry="1" fill="red"/><line x1="0" y1="0" x2="1" y2="1" style="fill:url(#grad-ok)"/></svg>',
    )!
    const path = root.querySelector('path')!
    expect(path.hasAttribute('filter')).toBe(false)
    expect(path.hasAttribute('fill')).toBe(false)
    expect(path.getAttribute('d')).toBe('M1 1')
    expect(root.querySelector('rect')!.hasAttribute('style')).toBe(false)
    expect(root.querySelector('circle')!.getAttribute('fill')).toBe('url(#grad-ok)')
    expect(root.querySelector('ellipse')!.getAttribute('fill')).toBe('red')
    expect(root.querySelector('line')!.getAttribute('style')).toBe('fill:url(#grad-ok)')
  })

  it('DOCTYPE / ENTITY 声明直接拒绝（根治实体膨胀）', () => {
    expect(parseAndRebuildSvg('<!DOCTYPE svg [<!ENTITY a "b">]><svg><path/></svg>')).toBeNull()
    expect(parseAndRebuildSvg('<!doctype html><svg/>')).toBeNull()
    expect(parseAndRebuildSvg('<svg><!ENTITY x "y"><path d="M1 1"/></svg>')).toBeNull()
  })

  it('嵌套深度超限剔除子树（防深度炸弹）', () => {
    let inner = '<path d="M1 1"/>'
    for (let i = 0; i < 140; i++) inner = `<g>${inner}</g>`
    const root = parseAndRebuildSvg(`<svg>${inner}</svg>`)!
    expect(root.querySelector('path')).toBeNull()
    // 正常深度（128 内）不受影响
    let ok = '<path d="M2 2"/>'
    for (let i = 0; i < 120; i++) ok = `<g>${ok}</g>`
    const root2 = parseAndRebuildSvg(`<svg>${ok}</svg>`)!
    expect(root2.querySelector('path')?.getAttribute('d')).toBe('M2 2')
  })

  it('xml:lang / xml:space 保留，xml:base 等其余 xml:* 删除', () => {
    const root = parseAndRebuildSvg(
      '<svg xmlns="http://www.w3.org/2000/svg" xml:lang="zh" xml:space="preserve" xml:base="https://evil.example/"><path d="M6 6" xml:base="x"/></svg>',
    )!
    expect(root.getAttribute('xml:lang')).toBe('zh')
    expect(root.getAttribute('xml:space')).toBe('preserve')
    expect(root.hasAttribute('xml:base')).toBe(false)
    expect(root.querySelector('path')!.hasAttribute('xml:base')).toBe(false)
  })

  it('补齐的滤镜原语保留（feComponentTransfer / feFunc* / feConvolveMatrix / feTile / 光照族）', () => {
    const root = parseAndRebuildSvg(
      '<svg><filter id="fx"><feComponentTransfer><feFuncR type="table" tableValues="0 1"/><feFuncG/><feFuncB/><feFuncA/></feComponentTransfer><feConvolveMatrix order="3"/><feTile/><feDiffuseLighting><feDistantLight/></feDiffuseLighting><feSpecularLighting><fePointLight/></feSpecularLighting><feSpotLight/></filter></svg>',
    )!
    for (const sel of [
      'feComponentTransfer',
      'feFuncR[tableValues="0 1"]',
      'feFuncG',
      'feFuncB',
      'feFuncA',
      'feConvolveMatrix',
      'feTile',
      'feDiffuseLighting feDistantLight',
      'feSpecularLighting fePointLight',
      'feSpotLight',
    ]) {
      expect(root.querySelector(sel), `应保留 ${sel}`).toBeInstanceOf(Element)
    }
    // style 与 feImage 持续排除
    const denied = parseAndRebuildSvg(
      '<svg><style>path{fill:red}</style><feImage href="https://evil.example/x"/><path d="M7 7"/></svg>',
    )!
    expect(denied.querySelector('style')).toBeNull()
    expect(denied.querySelector('feImage')).toBeNull()
    expect(denied.querySelector('path')?.getAttribute('d')).toBe('M7 7')
  })

  it('控制字符伪装的协议（java\\nscript:）无法绕过 href 过滤', () => {
    const root = parseAndRebuildSvg('<svg><use href="java\nscript:window.__xss=1"/></svg>')!
    expect(root.querySelector('use')!.hasAttribute('href')).toBe(false)
  })

  it('注释节点安全保留；CDATA 在 happy-dom XML 解析器不支持（parsererror 拒绝），真实浏览器下按文本保留', () => {
    // happy-dom 限制：<![CDATA[…]]> 一律解析失败 → 安全返回 null（拒绝即安全默认）
    expect(parseAndRebuildSvg('<svg><title><![CDATA[图标名]]></title><path d="M15 15"/></svg>')).toBeNull()
    // 注释节点（无风险）正常保留
    const root = parseAndRebuildSvg('<svg><!-- 保留的注释 --><path d="M15 15"/></svg>')!
    expect(root.querySelector('path')?.getAttribute('d')).toBe('M15 15')
    const comment = Array.from(root.childNodes).find((n) => n.nodeType === 8)
    expect(comment?.textContent).toBe(' 保留的注释 ')
  })
})

describe('sanitizeSvgElement（主文档内原位消毒，slot 克隆路径）', () => {
  /** 手动构造主文档 SVG 节点（绕开 happy-dom 对 SVG innerHTML 的解析限制） */
  function makeHostSvg(): SVGSVGElement {
    const s = document.createElementNS(SVG_NS, 'svg')
    s.setAttribute('viewBox', '0 0 32 32')
    s.setAttribute('fill', 'blue')
    const script = document.createElementNS(SVG_NS, 'script')
    s.appendChild(script)
    const path = document.createElementNS(SVG_NS, 'path')
    path.setAttribute('d', 'M0 0 L9 9')
    path.setAttribute('onclick', 'window.__xss=1')
    path.setAttribute('fill', 'green')
    s.appendChild(path)
    const fo = document.createElementNS(SVG_NS, 'foreignObject')
    const img = document.createElementNS(SVG_NS, 'image')
    img.setAttribute('href', 'https://evil.example/x')
    fo.appendChild(img)
    s.appendChild(fo)
    const animate = document.createElementNS(SVG_NS, 'animate')
    animate.setAttribute('attributeName', 'href')
    s.appendChild(animate)
    return s
  }

  it('剔除白名单外子树与危险属性，保留合法结构与表现属性', () => {
    const s = makeHostSvg()
    sanitizeSvgElement(s)
    expect(s.querySelector('script')).toBeNull()
    expect(s.querySelector('foreignObject')).toBeNull()
    expect(s.querySelector('image')).toBeNull()
    expect(s.querySelector('animate')).toBeNull()
    const path = s.querySelector('path')!
    expect(path.hasAttribute('onclick')).toBe(false)
    expect(path.getAttribute('d')).toBe('M0 0 L9 9')
    expect(path.getAttribute('fill')).toBe('green')
    expect(s.getAttribute('viewBox')).toBe('0 0 32 32')
    expect(s.getAttribute('fill')).toBe('blue')
  })
})
