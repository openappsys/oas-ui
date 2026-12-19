import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setLocale } from '@oas-ui/i18n'
import en from '@oas-ui/i18n/en'
import '@oas-ui/i18n'
import { OASImage } from './index.js'

import { readShadowStyleText } from '@oas-ui/core/styles'
describe('OASImage', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('渲染图片', () => {
    const el = new OASImage()
    el.setAttribute('src', '/a.png')
    document.body.appendChild(el)
    expect(el.shadowRoot!.querySelectorAll('img[src="/a.png"]').length).toBe(1)
  })

  it('alt 透传', () => {
    const el = new OASImage()
    el.setAttribute('src', '/a.png')
    el.setAttribute('alt', '示例图')
    document.body.appendChild(el)
    expect(el.shadowRoot!.querySelector('img')!.getAttribute('alt')).toBe('示例图')
  })

  it('preview 时点击图片派发 oas-preview', () => {
    const el = new OASImage()
    el.setAttribute('src', '/a.png')
    el.setAttribute('preview', '')
    document.body.appendChild(el)
    let fired = 0
    el.addEventListener('oas-preview', () => fired++)
    ;(el.shadowRoot!.querySelector('.previewable') as HTMLElement).click()
    expect(fired).toBe(1)
  })

  it('placeholder 时加载前显示占位、隐藏图片', () => {
    const el = new OASImage()
    el.setAttribute('src', '/a.png')
    el.setAttribute('placeholder', '')
    document.body.appendChild(el)
    const img = el.shadowRoot!.querySelector<HTMLImageElement>('img')!
    expect(img.hasAttribute('hidden')).toBe(true)
    expect(el.shadowRoot!.querySelector('[part="placeholder"]')!.hasAttribute('hidden')).toBe(false)
  })

  it('图片 load 后显示图片、隐藏占位', () => {
    const el = new OASImage()
    el.setAttribute('src', '/a.png')
    el.setAttribute('placeholder', '')
    document.body.appendChild(el)
    const img = el.shadowRoot!.querySelector<HTMLImageElement>('img')!
    img.dispatchEvent(new Event('load'))
    expect(img.hasAttribute('hidden')).toBe(false)
    expect(el.shadowRoot!.querySelector('[part="placeholder"]')!.hasAttribute('hidden')).toBe(true)
  })

  it('加载失败显示兜底文案', () => {
    const el = new OASImage()
    el.setAttribute('src', '/bad.png')
    document.body.appendChild(el)
    const img = el.shadowRoot!.querySelector<HTMLImageElement>('img')!
    img.dispatchEvent(new Event('error'))
    const fb = el.shadowRoot!.querySelector('[part="fallback"]')!
    expect(fb.hasAttribute('hidden')).toBe(false)
    expect(fb.textContent).toContain('图片加载失败')
    expect(img.hasAttribute('hidden')).toBe(true)
  })

  it('fallback 属性时加载失败切换兜底图', () => {
    const el = new OASImage()
    el.setAttribute('src', '/bad.png')
    el.setAttribute('fallback', '/fallback.png')
    document.body.appendChild(el)
    const img = el.shadowRoot!.querySelector<HTMLImageElement>('img')!
    img.dispatchEvent(new Event('error'))
    expect(img.getAttribute('src')).toBe('/fallback.png')
    expect(el.shadowRoot!.querySelector('[part="fallback"]')!.hasAttribute('hidden')).toBe(true)
  })

  it('兜底图也失败时显示兜底文案', () => {
    const el = new OASImage()
    el.setAttribute('src', '/bad.png')
    el.setAttribute('fallback', '/fallback.png')
    document.body.appendChild(el)
    const img = el.shadowRoot!.querySelector<HTMLImageElement>('img')!
    img.dispatchEvent(new Event('error'))
    img.dispatchEvent(new Event('error'))
    expect(el.shadowRoot!.querySelector('[part="fallback"]')!.hasAttribute('hidden')).toBe(false)
  })

  it('locale：默认 alt 随 setLocale 切换，alt 属性优先', () => {
    const el = new OASImage()
    el.setAttribute('src', '/a.png')
    document.body.appendChild(el)
    const img = el.shadowRoot!.querySelector<HTMLImageElement>('img')!
    expect(img.getAttribute('alt')).toBe('图片')

    setLocale(en)
    expect(img.getAttribute('alt')).toBe('Image')

    setLocale('zh-CN')
    expect(img.getAttribute('alt')).toBe('图片')
  })

  it('locale：占位/失败文案随 setLocale 切换', () => {
    const el = new OASImage()
    el.setAttribute('src', '/bad.png')
    el.setAttribute('placeholder', '')
    document.body.appendChild(el)
    const img = el.shadowRoot!.querySelector<HTMLImageElement>('img')!
    expect(el.shadowRoot!.querySelector('[part="placeholder"]')!.textContent).toContain('加载中')

    img.dispatchEvent(new Event('error'))
    const fb = el.shadowRoot!.querySelector('[part="fallback"]')!
    expect(fb.textContent).toContain('图片加载失败')

    setLocale(en)
    expect(el.shadowRoot!.querySelector('[part="placeholder"]')!.textContent).toContain('Loading')
    expect(el.shadowRoot!.querySelector('[part="fallback"]')!.textContent).toContain('Image failed to load')

    setLocale('zh-CN')
    expect(el.shadowRoot!.querySelector('[part="fallback"]')!.textContent).toContain('图片加载失败')
  })
})

describe('OASImage preview 增强', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  function mountPreview(src = '/a.png'): OASImage {
    const el = new OASImage()
    el.setAttribute('src', src)
    el.setAttribute('preview', '')
    document.body.appendChild(el)
    el.focus()
    return el
  }

  /** 预览打开后遮罩被移入 body portal——按「portal shadow 优先」解析预览文档 */
  function previewDoc(el: OASImage): ShadowRoot {
    const portal = document.querySelector('[data-oas-image-preview-portal]')
    if (portal?.shadowRoot?.querySelector('.preview-mask')) return portal.shadowRoot
    return el.shadowRoot!
  }

  function q<T extends Element = HTMLElement>(el: OASImage, sel: string): T {
    return previewDoc(el).querySelector(sel) as T
  }

  function maskOf(el: OASImage): HTMLElement {
    return q(el, '.preview-mask')
  }

  function previewImg(el: OASImage): HTMLElement {
    return q(el, '[part="preview-image"]')
  }

  it('预览下载链接走 safeUrl：javascript: 不写入 href（downloadImage 与 preview-download 同口径）', () => {
    const el = mountPreview('javascript:window.__oas_xss=1')
    ;(el.shadowRoot!.querySelector('.previewable') as HTMLElement).click()
    const link = q<HTMLAnchorElement>(el, '[part="preview-download"]')
    expect(link.getAttribute('href') ?? '', '危险协议不得写入下载链接').not.toMatch(/^javascript:/i)
    // 合法 blob/相对地址不受影响
    el.setAttribute('src', 'blob:https://example.com/550e8400-e29b-41d4-a716-446655440000')
    expect(link.getAttribute('href')).toContain('blob:https://example.com/')
  })

  it('点击打开全屏浮层并派发 oas-preview（detail 含 src）', () => {
    const el = mountPreview()
    let detail: unknown
    el.addEventListener('oas-preview', (e: Event) => (detail = (e as CustomEvent).detail))
    ;(el.shadowRoot!.querySelector('.previewable') as HTMLElement).click()
    expect(maskOf(el).hasAttribute('hidden')).toBe(false)
    expect(detail).toEqual({ src: '/a.png' })
  })

  it('打开后焦点落在关闭按钮，浮层 role=dialog + aria-label', () => {
    const el = mountPreview()
    const close = q<HTMLElement>(el, '[part="preview-close"]')
    const spy = vi.spyOn(close, 'focus')
    ;(el.shadowRoot!.querySelector('.previewable') as HTMLElement).click()
    // happy-dom 对 Shadow DOM 内元素聚焦会重定向到宿主，用 spy 验证确实聚焦关闭按钮
    expect(spy).toHaveBeenCalled()
    spy.mockRestore()
    const dialog = q(el, '[part="preview-dialog"]')!
    expect(dialog.getAttribute('role')).toBe('dialog')
    expect(dialog.getAttribute('aria-modal')).toBe('true')
  })

  it('Esc 关闭预览并还原焦点到触发元素', () => {
    const el = mountPreview()
    ;(el.shadowRoot!.querySelector('.previewable') as HTMLElement).click()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(maskOf(el).hasAttribute('hidden')).toBe(true)
    expect(document.activeElement).toBe(el)
  })

  it('关闭按钮点击关闭预览', () => {
    const el = mountPreview()
    ;(el.shadowRoot!.querySelector('.previewable') as HTMLElement).click()
    q<HTMLElement>(el, '[part="preview-close"]').click()
    expect(maskOf(el).hasAttribute('hidden')).toBe(true)
    expect(document.activeElement).toBe(el)
  })

  it('放大/缩小更新预览图 transform（clamp 边界）', () => {
    const el = mountPreview()
    ;(el.shadowRoot!.querySelector('.previewable') as HTMLElement).click()
    const img = previewImg(el)
    const zoomIn = q<HTMLElement>(el, '[part="preview-zoom-in"]')
    const zoomOut = q<HTMLElement>(el, '[part="preview-zoom-out"]')
    zoomIn.click()
    zoomIn.click()
    expect(img.style.transform).toContain('scale(2)')
    zoomOut.click()
    expect(img.style.transform).toContain('scale(1.5)')
    // 缩小到下限后不再变化
    for (let i = 0; i < 10; i++) zoomOut.click()
    expect(img.style.transform).toContain('scale(0.5)')
  })

  it('旋转按钮循环 0/90/180/270', () => {
    const el = mountPreview()
    ;(el.shadowRoot!.querySelector('.previewable') as HTMLElement).click()
    const img = previewImg(el)
    const rotate = q<HTMLElement>(el, '[part="preview-rotate"]')
    rotate.click()
    expect(img.style.transform).toContain('rotate(90deg)')
    rotate.click()
    expect(img.style.transform).toContain('rotate(180deg)')
    rotate.click()
    rotate.click()
    expect(img.style.transform).toContain('rotate(0deg)')
  })

  it('下载链接带 download 属性且 href 指向当前图片', () => {
    const el = mountPreview('/photo.png')
    ;(el.shadowRoot!.querySelector('.previewable') as HTMLElement).click()
    const link = q<HTMLAnchorElement>(el, '[part="preview-download"]')!
    expect(link.getAttribute('download')).toBe('')
    expect(link.getAttribute('href')).toBe('/photo.png')
  })

  it('预览工具栏窄屏收纳：工具钮 nowrap 不竖排分行，coarse 下工具栏横向滚动', () => {
    const el = mountPreview()
    ;(el.shadowRoot!.querySelector('.previewable') as HTMLElement).click()
    const css = readShadowStyleText(el.shadowRoot!)
    // 工具钮标签（放大/缩小/水平翻转…）禁换行——窄屏挤压时曾逐字竖排成两行（「放/大」分行）
    const toolBlock = css.match(/\.tool \{([^}]*)\}/)?.[1] ?? ''
    expect(toolBlock).toMatch(/white-space:\s*nowrap/)
    // coarse 下工具栏横向滚动收纳（7 个钮一排放不下时滚动，不折行不挤压钮体）
    const coarseCss = css.slice(css.indexOf('@media (pointer: coarse)'))
    expect(coarseCss).toContain('.preview-toolbar')
    expect(coarseCss).toMatch(/overflow-x:\s*auto/)
  })

  it('无 preview 属性时点击不打开浮层、不派发事件', () => {
    const el = new OASImage()
    el.setAttribute('src', '/a.png')
    document.body.appendChild(el)
    let fired = 0
    el.addEventListener('oas-preview', () => fired++)
    ;(el.shadowRoot!.querySelector('.previewable') as HTMLElement).click()
    expect(fired).toBe(0)
    expect(maskOf(el).hasAttribute('hidden')).toBe(true)
  })

  it('关闭后移除 document keydown 监听（无孤儿监听：Esc 不再生效）', () => {
    const el = mountPreview()
    ;(el.shadowRoot!.querySelector('.previewable') as HTMLElement).click()
    q<HTMLElement>(el, '[part="preview-close"]').click()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(maskOf(el).hasAttribute('hidden')).toBe(true)
    // 再开一次仍可正常 Esc 关闭
    ;(el.shadowRoot!.querySelector('.previewable') as HTMLElement).click()
    expect(maskOf(el).hasAttribute('hidden')).toBe(false)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(maskOf(el).hasAttribute('hidden')).toBe(true)
  })

  it('断开连接时清理 document keydown 监听', () => {
    const spy = vi.spyOn(document, 'removeEventListener')
    const el = mountPreview()
    ;(el.shadowRoot!.querySelector('.previewable') as HTMLElement).click()
    el.remove()
    // 断开连接时应显式移除本组件的 Esc keydown 处理（无孤儿监听）
    expect(spy).toHaveBeenCalledWith('keydown', expect.any(Function))
    spy.mockRestore()
  })

  it('预览图 src 与主图一致，alt 透传', () => {
    const el = mountPreview('/photo.png')
    el.setAttribute('alt', '示例')
    ;(el.shadowRoot!.querySelector('.previewable') as HTMLElement).click()
    const img = previewImg(el)
    expect(img.getAttribute('src')).toBe('/photo.png')
    expect(img.getAttribute('alt')).toBe('示例')
  })
})

describe('OASImage lazy 懒加载', () => {
  /** 可控 IntersectionObserver 桩：记录实例，测试手动触发回调 */
  class FakeIO {
    static instances: FakeIO[] = []
    cb: (entries: Array<{ isIntersecting: boolean }>) => void
    observed: Element[] = []
    disconnected = false
    constructor(cb: (entries: Array<{ isIntersecting: boolean }>) => void) {
      this.cb = cb
      FakeIO.instances.push(this)
    }
    observe(target: Element): void {
      this.observed.push(target)
    }
    unobserve(): void {}
    disconnect(): void {
      this.disconnected = true
    }
  }

  function mountLazy(extra: Record<string, string> = {}): OASImage {
    const el = new OASImage()
    el.setAttribute('src', '/a.png')
    el.setAttribute('lazy', '')
    for (const [k, v] of Object.entries(extra)) el.setAttribute(k, v)
    document.body.appendChild(el)
    return el
  }

  function imgOf(el: OASImage): HTMLImageElement {
    return el.shadowRoot!.querySelector<HTMLImageElement>('img')!
  }

  beforeEach(() => {
    document.body.innerHTML = ''
    FakeIO.instances = []
    setLocale('zh-CN')
    vi.stubGlobal('IntersectionObserver', FakeIO)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('不在视口内：不设置 src、创建观察器观察宿主、aria-busy=true', () => {
    const el = mountLazy()
    const img = imgOf(el)
    expect(img.hasAttribute('src')).toBe(false)
    expect(FakeIO.instances.length).toBe(1)
    expect(FakeIO.instances[0]!.observed).toContain(el)
    expect(el.getAttribute('aria-busy')).toBe('true')
  })

  it('进入视口（IO 回调 isIntersecting）：开始加载并断开观察器', () => {
    const el = mountLazy()
    const img = imgOf(el)
    FakeIO.instances[0]!.cb([{ isIntersecting: true }])
    expect(img.getAttribute('src')).toBe('/a.png')
    expect(FakeIO.instances[0]!.disconnected).toBe(true)
  })

  it('加载成功后显示图片、aria-busy=false', () => {
    const el = mountLazy()
    const img = imgOf(el)
    FakeIO.instances[0]!.cb([{ isIntersecting: true }])
    img.dispatchEvent(new Event('load'))
    expect(img.hasAttribute('hidden')).toBe(false)
    expect(el.getAttribute('aria-busy')).toBe('false')
  })

  it('加载失败后 aria-busy 复位；fallback 协作（切换到兜底图，兜底加载中仍 busy）', () => {
    const el = mountLazy({ fallback: '/fallback.png' })
    const img = imgOf(el)
    FakeIO.instances[0]!.cb([{ isIntersecting: true }])
    img.dispatchEvent(new Event('error'))
    // 首次失败：切换到兜底图继续加载（此时仍 busy）
    expect(img.getAttribute('src')).toBe('/fallback.png')
    expect(el.getAttribute('aria-busy')).toBe('true')
    // 兜底图加载成功 → busy 复位
    img.dispatchEvent(new Event('load'))
    expect(el.getAttribute('aria-busy')).toBe('false')
  })

  it('兜底图也失败：显示失败占位且 aria-busy=false', () => {
    const el = mountLazy({ fallback: '/fallback.png' })
    const img = imgOf(el)
    FakeIO.instances[0]!.cb([{ isIntersecting: true }])
    img.dispatchEvent(new Event('error'))
    img.dispatchEvent(new Event('error'))
    expect(el.shadowRoot!.querySelector('[part="fallback"]')!.hasAttribute('hidden')).toBe(false)
    expect(el.getAttribute('aria-busy')).toBe('false')
  })

  it('已在视口内（rect 命中视口）：立即加载，不创建观察器', () => {
    const el = new OASImage()
    el.setAttribute('src', '/a.png')
    el.setAttribute('lazy', '')
    el.getBoundingClientRect = () =>
      ({
        top: 0,
        left: 0,
        right: 300,
        bottom: 200,
        width: 300,
        height: 200,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect
    document.body.appendChild(el)
    expect(imgOf(el).getAttribute('src')).toBe('/a.png')
    expect(FakeIO.instances.length).toBe(0)
  })

  it('环境不支持 IO：退化为立即加载（渐进增强）', () => {
    vi.stubGlobal('IntersectionObserver', undefined)
    const el = mountLazy()
    expect(imgOf(el).getAttribute('src')).toBe('/a.png')
    expect(FakeIO.instances.length).toBe(0)
  })

  it('卸载时断开观察器（无孤儿观察）', () => {
    const el = mountLazy()
    const inst = FakeIO.instances[0]!
    el.remove()
    expect(inst.disconnected).toBe(true)
  })

  it('placeholder 协作：等待期显示占位、隐藏图片；进入视口仍占位；load 后切换', () => {
    const el = mountLazy({ placeholder: '' })
    const img = imgOf(el)
    const ph = el.shadowRoot!.querySelector('[part="placeholder"]')!
    expect(img.hasAttribute('hidden')).toBe(true)
    expect(ph.hasAttribute('hidden')).toBe(false)

    FakeIO.instances[0]!.cb([{ isIntersecting: true }])
    // 加载中仍显示占位
    expect(img.hasAttribute('hidden')).toBe(true)
    expect(ph.hasAttribute('hidden')).toBe(false)

    img.dispatchEvent(new Event('load'))
    expect(img.hasAttribute('hidden')).toBe(false)
    expect(ph.hasAttribute('hidden')).toBe(true)
  })

  it('src 变化：懒加载重新等待视口，进入后加载新图', () => {
    const el = mountLazy()
    const img = imgOf(el)
    el.setAttribute('src', '/b.png')
    expect(img.hasAttribute('src')).toBe(false)
    expect(FakeIO.instances.length).toBe(2)
    FakeIO.instances[1]!.cb([{ isIntersecting: true }])
    expect(img.getAttribute('src')).toBe('/b.png')
  })

  it('移除 lazy 属性：立即加载并断开观察器', () => {
    const el = mountLazy()
    const inst = FakeIO.instances[0]!
    const img = imgOf(el)
    el.removeAttribute('lazy')
    expect(img.getAttribute('src')).toBe('/a.png')
    expect(inst.disconnected).toBe(true)
  })
})

describe('OASImage 图集预览', () => {
  const GALLERY = JSON.stringify(['/a.png', '/b.png', '/c.png'])

  function mountGallery(extra: Record<string, string> = {}, src = '/a.png'): OASImage {
    const el = new OASImage()
    el.setAttribute('src', src)
    el.setAttribute('preview', '')
    el.setAttribute('preview-src-list', GALLERY)
    for (const [k, v] of Object.entries(extra)) el.setAttribute(k, v)
    document.body.appendChild(el)
    return el
  }

  function pdoc(el: OASImage): ShadowRoot {
    const portal = document.querySelector('[data-oas-image-preview-portal]')
    if (portal?.shadowRoot?.querySelector('.preview-mask')) return portal.shadowRoot
    return el.shadowRoot!
  }

  function pq<T extends Element = HTMLElement>(el: OASImage, sel: string): T {
    return pdoc(el).querySelector(sel) as T
  }

  function openIt(el: OASImage): void {
    ;(el.shadowRoot!.querySelector('.previewable') as HTMLElement).click()
  }

  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('打开后预览图取列表第一张，页码 1/3，翻页按钮可见且 prev 禁用', () => {
    const el = mountGallery()
    openIt(el)
    expect(pq<HTMLImageElement>(el, '[part="preview-image"]').getAttribute('src')).toBe('/a.png')
    const counter = pq(el, '[part="preview-counter"]')
    expect(counter.hidden).toBe(false)
    expect(counter.textContent).toBe('1/3')
    expect(pq<HTMLElement>(el, '[part="preview-prev"]').hidden).toBe(false)
    expect(pq<HTMLButtonElement>(el, '[part="preview-prev"]').disabled).toBe(true)
    expect(pq<HTMLButtonElement>(el, '[part="preview-next"]').disabled).toBe(false)
  })

  it('next/prev 翻页更新预览图与页码，非 infinite 到边界后停住', () => {
    const el = mountGallery()
    openIt(el)
    const next = pq<HTMLButtonElement>(el, '[part="preview-next"]')
    const prev = pq<HTMLButtonElement>(el, '[part="preview-prev"]')
    next.click()
    expect(pq<HTMLImageElement>(el, '[part="preview-image"]').getAttribute('src')).toBe('/b.png')
    expect(pq(el, '[part="preview-counter"]').textContent).toBe('2/3')
    next.click()
    expect(pq(el, '[part="preview-counter"]').textContent).toBe('3/3')
    expect(next.disabled).toBe(true)
    // 已到末页：再点 next 停住
    next.click()
    expect(pq(el, '[part="preview-counter"]').textContent).toBe('3/3')
    prev.click()
    expect(pq(el, '[part="preview-counter"]').textContent).toBe('2/3')
  })

  it('键盘 ArrowRight/ArrowLeft 翻页', () => {
    const el = mountGallery()
    openIt(el)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    expect(pq<HTMLImageElement>(el, '[part="preview-image"]').getAttribute('src')).toBe('/b.png')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))
    expect(pq<HTMLImageElement>(el, '[part="preview-image"]').getAttribute('src')).toBe('/a.png')
  })

  it('RTL 镜像：ArrowRight 翻向上一张（视觉序反转）', () => {
    const el = mountGallery()
    el.setAttribute('dir', 'rtl')
    openIt(el)
    // 先翻到 2/3，RTL 下 ArrowRight（视觉右 = 后退）应回到 1/3
    pq<HTMLButtonElement>(el, '[part="preview-next"]').click()
    expect(pq(el, '[part="preview-counter"]').textContent).toBe('2/3')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    expect(pq(el, '[part="preview-counter"]').textContent).toBe('1/3')
  })

  it('infinite 首尾循环：末页 next 回第一页，首页 prev 跳最后一页', () => {
    const el = mountGallery({ infinite: '' })
    openIt(el)
    const next = pq<HTMLButtonElement>(el, '[part="preview-next"]')
    const prev = pq<HTMLButtonElement>(el, '[part="preview-prev"]')
    next.click()
    next.click()
    expect(pq(el, '[part="preview-counter"]').textContent).toBe('3/3')
    // infinite：末页再 next → 回第一页
    next.click()
    expect(pq(el, '[part="preview-counter"]').textContent).toBe('1/3')
    expect(pq<HTMLImageElement>(el, '[part="preview-image"]').getAttribute('src')).toBe('/a.png')
    // infinite：首页 prev → 跳最后一页
    prev.click()
    expect(pq(el, '[part="preview-counter"]').textContent).toBe('3/3')
    expect(pq<HTMLImageElement>(el, '[part="preview-image"]').getAttribute('src')).toBe('/c.png')
  })

  it('缩略图 src 命中列表时从对应索引打开', () => {
    const el = mountGallery({}, '/b.png')
    openIt(el)
    expect(pq(el, '[part="preview-counter"]').textContent).toBe('2/3')
  })

  it('翻页重置缩放/旋转/翻转/平移状态', () => {
    const el = mountGallery()
    openIt(el)
    pq<HTMLElement>(el, '[part="preview-zoom-in"]').click()
    pq<HTMLElement>(el, '[part="preview-rotate"]').click()
    pq<HTMLElement>(el, '[part="preview-flip-x"]').click()
    expect(previewImgAt(el).style.transform).toContain('rotate(90deg)')
    pq<HTMLElement>(el, '[part="preview-next"]').click()
    expect(previewImgAt(el).style.transform).toBe('translate(0px, 0px) rotate(0deg) scale(1)')
  })

  function previewImgAt(el: OASImage): HTMLElement {
    return pq(el, '[part="preview-image"]')
  }

  it('图集中某张加载失败显示失败占位（非空白），翻页后恢复', () => {
    const el = mountGallery()
    openIt(el)
    const img = pq<HTMLImageElement>(el, '[part="preview-image"]')
    img.dispatchEvent(new Event('error'))
    const errBox = pq<HTMLElement>(el, '[part="preview-error"]')
    expect(errBox.hidden).toBe(false)
    expect(errBox.textContent).toContain('图片加载失败')
    expect(img.hidden).toBe(true)
    // 翻到下一张：失败占位收起、预览图恢复显示
    pq<HTMLElement>(el, '[part="preview-next"]').click()
    expect(pq<HTMLElement>(el, '[part="preview-error"]').hidden).toBe(true)
    expect(pq<HTMLImageElement>(el, '[part="preview-image"]').hidden).toBe(false)
  })

  it('图集失败占位复用 error 插槽内容', () => {
    const el = mountGallery()
    el.innerHTML = '<template slot="error"><i class="custom-err">图挂了</i></template>'
    document.body.appendChild(el)
    openIt(el)
    pq<HTMLImageElement>(el, '[part="preview-image"]').dispatchEvent(new Event('error'))
    expect(pq(el, '[part="preview-error"]').querySelectorAll('.custom-err').length).toBe(1)
  })

  it('非法 JSON 按无图集处理：回落单图预览，页码与翻页隐藏', () => {
    const el = new OASImage()
    el.setAttribute('src', '/a.png')
    el.setAttribute('preview', '')
    el.setAttribute('preview-src-list', '{bad json')
    document.body.appendChild(el)
    openIt(el)
    expect(pq<HTMLImageElement>(el, '[part="preview-image"]').getAttribute('src')).toBe('/a.png')
    expect(pq<HTMLElement>(el, '[part="preview-counter"]').hidden).toBe(true)
    expect(pq<HTMLElement>(el, '[part="preview-prev"]').hidden).toBe(true)
  })

  it('单图模式页码与翻页按钮隐藏', () => {
    const el = new OASImage()
    el.setAttribute('src', '/a.png')
    el.setAttribute('preview', '')
    document.body.appendChild(el)
    openIt(el)
    expect(pq<HTMLElement>(el, '[part="preview-counter"]').hidden).toBe(true)
    expect(pq<HTMLElement>(el, '[part="preview-prev"]').hidden).toBe(true)
    expect(pq<HTMLElement>(el, '[part="preview-next"]').hidden).toBe(true)
  })

  it('图集打开派发 oas-preview，detail.src 为当前张地址', () => {
    const el = mountGallery({}, '/b.png')
    let detail: unknown
    el.addEventListener('oas-preview', (e: Event) => (detail = (e as CustomEvent).detail))
    openIt(el)
    expect(detail).toEqual({ src: '/b.png' })
  })

  it('图集翻页派发 oas-preview-nav（detail {index, src}），供容器组件接管索引', () => {
    const el = mountGallery()
    openIt(el)
    const navs: unknown[] = []
    el.addEventListener('oas-preview-nav', (e: Event) => navs.push((e as CustomEvent).detail))
    pq<HTMLElement>(el, '[part="preview-next"]').click()
    expect(navs).toEqual([{ index: 1, src: '/b.png' }])
    pq<HTMLElement>(el, '[part="preview-prev"]').click()
    expect(navs).toEqual([
      { index: 1, src: '/b.png' },
      { index: 0, src: '/a.png' },
    ])
  })

  it('previewGoTo(index)：预览打开时跳转到指定张并重置变换，越界收敛', () => {
    const el = mountGallery()
    openIt(el)
    pq<HTMLElement>(el, '[part="preview-zoom-in"]').click()
    el.previewGoTo(2)
    expect(pq(el, '[part="preview-counter"]').textContent).toBe('3/3')
    expect(previewImgAt(el).style.transform).toBe('translate(0px, 0px) rotate(0deg) scale(1)')
    // 越界收敛到末张；同索引重复调用不做事
    el.previewGoTo(99)
    expect(pq(el, '[part="preview-counter"]').textContent).toBe('3/3')
  })

  it('previewGoTo(index)：预览未打开时不做事', () => {
    const el = mountGallery()
    el.previewGoTo(1)
    expect(pq(el, '.preview-mask').hasAttribute('hidden')).toBe(true)
  })

  it('图集模式下 prev/next 加入 Tab 焦点序列（含翻页按钮的工具栏焦点陷阱不报错）', () => {
    const el = mountGallery()
    openIt(el)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }))
    expect(pq<HTMLElement>(el, '.preview-mask').hasAttribute('hidden')).toBe(false)
  })
})

describe('OASImage preview-src', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  function pdoc(el: OASImage): ShadowRoot {
    const portal = document.querySelector('[data-oas-image-preview-portal]')
    if (portal?.shadowRoot?.querySelector('.preview-mask')) return portal.shadowRoot
    return el.shadowRoot!
  }

  it('preview-src 优先作为预览地址（缩略图/原图分离）', () => {
    const el = new OASImage()
    el.setAttribute('src', '/thumb.png')
    el.setAttribute('preview-src', '/full.png')
    el.setAttribute('preview', '')
    document.body.appendChild(el)
    ;(el.shadowRoot!.querySelector('.previewable') as HTMLElement).click()
    const root = pdoc(el)
    expect(root.querySelector<HTMLImageElement>('[part="preview-image"]')!.getAttribute('src')).toBe('/full.png')
    expect(root.querySelector<HTMLAnchorElement>('[part="preview-download"]')!.getAttribute('href')).toBe('/full.png')
  })
})

describe('OASImage 受控预览', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  function maskOf(el: OASImage): HTMLElement {
    const portal = document.querySelector('[data-oas-image-preview-portal]')
    return (portal?.shadowRoot?.querySelector('.preview-mask') ??
      el.shadowRoot!.querySelector('.preview-mask')) as HTMLElement
  }

  it('preview-open 属性在场时初始即为打开态', () => {
    const el = new OASImage()
    el.setAttribute('src', '/a.png')
    el.setAttribute('preview', '')
    el.setAttribute('preview-open', '')
    document.body.appendChild(el)
    expect(maskOf(el).hasAttribute('hidden')).toBe(false)
  })

  it('外部设置 preview-open 打开、移除关闭（属性驱动）', () => {
    const el = new OASImage()
    el.setAttribute('src', '/a.png')
    el.setAttribute('preview', '')
    document.body.appendChild(el)
    expect(maskOf(el).hasAttribute('hidden')).toBe(true)
    el.setAttribute('preview-open', '')
    expect(maskOf(el).hasAttribute('hidden')).toBe(false)
    el.removeAttribute('preview-open')
    expect(maskOf(el).hasAttribute('hidden')).toBe(true)
  })

  it('previewOpen property 写入开合生效（getter/setter 走 preview-open attribute 通道）', () => {
    const el = new OASImage()
    el.setAttribute('src', '/a.png')
    el.setAttribute('preview', '')
    document.body.appendChild(el)
    expect(maskOf(el).hasAttribute('hidden')).toBe(true)
    const rec = el as unknown as Record<string, unknown>
    // 修复前私有字段 previewOpen 被实例属性遮蔽：写入不驱动浮层
    expect(() => {
      rec.previewOpen = true
    }).not.toThrow()
    expect(el.hasAttribute('preview-open')).toBe(true)
    expect(rec.previewOpen).toBe(true)
    expect(maskOf(el).hasAttribute('hidden')).toBe(false)
    rec.previewOpen = false
    expect(el.hasAttribute('preview-open')).toBe(false)
    expect(maskOf(el).hasAttribute('hidden')).toBe(true)
  })

  it("I-1 previewOpen property 四态：''/true 打开，false/'false' 关闭（presence 语义）", () => {
    const el = new OASImage()
    el.setAttribute('src', '/a.png')
    el.setAttribute('preview', '')
    document.body.appendChild(el)
    const rec = el as unknown as Record<string, unknown>
    // ''：Vue 静态 `<oas-image preview-open>` 经 property 写入的形态——必须视为打开
    rec.previewOpen = ''
    expect(el.hasAttribute('preview-open'), "property '' 应落地 preview-open 属性").toBe(true)
    expect(maskOf(el).hasAttribute('hidden')).toBe(false)
    rec.previewOpen = true
    expect(el.hasAttribute('preview-open')).toBe(true)
    rec.previewOpen = false
    expect(el.hasAttribute('preview-open')).toBe(false)
    expect(maskOf(el).hasAttribute('hidden')).toBe(true)
    rec.previewOpen = 'false'
    expect(el.hasAttribute('preview-open'), "'false' 应视为关闭").toBe(false)
  })

  it("I-1 元素已连接后写入 '' 不删属性（hydration 顺序安全）", () => {
    const el = new OASImage()
    el.setAttribute('src', '/a.png')
    el.setAttribute('preview', '')
    document.body.appendChild(el)
    el.setAttribute('preview-open', '')
    const rec = el as unknown as Record<string, unknown>
    rec.previewOpen = ''
    expect(el.hasAttribute('preview-open')).toBe(true)
    expect(maskOf(el).hasAttribute('hidden')).toBe(false)
  })

  it('内部开合反射 preview-open 属性（双向同步）', () => {
    const el = new OASImage()
    el.setAttribute('src', '/a.png')
    el.setAttribute('preview', '')
    document.body.appendChild(el)
    ;(el.shadowRoot!.querySelector('.previewable') as HTMLElement).click()
    expect(el.hasAttribute('preview-open')).toBe(true)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(el.hasAttribute('preview-open')).toBe(false)
  })

  it('oas-preview-change 在内部开合时派发 detail {open}，属性驱动不派发', () => {
    const el = new OASImage()
    el.setAttribute('src', '/a.png')
    el.setAttribute('preview', '')
    document.body.appendChild(el)
    const details: unknown[] = []
    el.addEventListener('oas-preview-change', (e: Event) => details.push((e as CustomEvent).detail))
    ;(el.shadowRoot!.querySelector('.previewable') as HTMLElement).click()
    expect(details).toEqual([{ open: true }])
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(details).toEqual([{ open: true }, { open: false }])
    // 属性驱动开合：不派发 preview-change（外部已知情）
    el.setAttribute('preview-open', '')
    el.removeAttribute('preview-open')
    expect(details).toEqual([{ open: true }, { open: false }])
  })

  it('openPreview()/closePreview() 方法受控开合并派发事件', () => {
    const el = new OASImage()
    el.setAttribute('src', '/a.png')
    el.setAttribute('preview', '')
    document.body.appendChild(el)
    const details: unknown[] = []
    el.addEventListener('oas-preview-change', (e: Event) => details.push((e as CustomEvent).detail))
    el.openPreview()
    expect(maskOf(el).hasAttribute('hidden')).toBe(false)
    expect(el.hasAttribute('preview-open')).toBe(true)
    el.closePreview()
    expect(maskOf(el).hasAttribute('hidden')).toBe(true)
    expect(details).toEqual([{ open: true }, { open: false }])
  })
})

describe('OASImage oas-load / oas-error 事件', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('oas-load detail {src}（加载成功时派发）', () => {
    const el = new OASImage()
    el.setAttribute('src', '/a.png')
    document.body.appendChild(el)
    let detail: unknown
    el.addEventListener('oas-load', (e: Event) => (detail = (e as CustomEvent).detail))
    el.shadowRoot!.querySelector('img')!.dispatchEvent(new Event('load'))
    expect(detail).toEqual({ src: '/a.png' })
  })

  it('oas-error detail {src}（无兜底最终失败时派发）', () => {
    const el = new OASImage()
    el.setAttribute('src', '/bad.png')
    document.body.appendChild(el)
    let detail: unknown
    el.addEventListener('oas-error', (e: Event) => (detail = (e as CustomEvent).detail))
    el.shadowRoot!.querySelector('img')!.dispatchEvent(new Event('error'))
    expect(detail).toEqual({ src: '/bad.png' })
  })

  it('fallback 重试期间不派发 oas-error，兜底图也失败时派发（detail.src 为最终失败地址）', () => {
    const el = new OASImage()
    el.setAttribute('src', '/bad.png')
    el.setAttribute('fallback', '/fallback.png')
    document.body.appendChild(el)
    const details: unknown[] = []
    el.addEventListener('oas-error', (e: Event) => details.push((e as CustomEvent).detail))
    const img = el.shadowRoot!.querySelector('img')!
    img.dispatchEvent(new Event('error'))
    expect(details).toEqual([])
    img.dispatchEvent(new Event('error'))
    expect(details).toEqual([{ src: '/fallback.png' }])
  })
})

describe('OASImage 自定义 placeholder / error 插槽', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('template[slot="placeholder"] 克隆进占位容器', () => {
    const el = new OASImage()
    el.setAttribute('src', '/a.png')
    el.setAttribute('placeholder', '')
    el.innerHTML = '<template slot="placeholder"><b class="custom-ph">加载中请稍候</b></template>'
    document.body.appendChild(el)
    const ph = el.shadowRoot!.querySelector('[part="placeholder"]')!
    expect(ph.querySelectorAll('.custom-ph').length).toBe(1)
    expect(ph.textContent).toContain('加载中请稍候')
  })

  it('template[slot="error"] 克隆进失败容器', () => {
    const el = new OASImage()
    el.setAttribute('src', '/bad.png')
    el.innerHTML = '<template slot="error"><i class="custom-err">图片不见了</i></template>'
    document.body.appendChild(el)
    el.shadowRoot!.querySelector('img')!.dispatchEvent(new Event('error'))
    const fb = el.shadowRoot!.querySelector('[part="fallback"]')!
    expect(fb.querySelectorAll('.custom-err').length).toBe(1)
    expect(fb.textContent).toContain('图片不见了')
  })

  it('普通元素 [slot="placeholder"] 亦被克隆，且原节点保留在 light DOM', () => {
    const el = new OASImage()
    el.setAttribute('src', '/a.png')
    el.setAttribute('placeholder', '')
    el.innerHTML = '<span slot="placeholder">等一等</span>'
    document.body.appendChild(el)
    const ph = el.shadowRoot!.querySelector('[part="placeholder"]')!
    expect(ph.textContent).toContain('等一等')
    expect(el.querySelectorAll('span[slot="placeholder"]').length).toBe(1)
  })

  it('插槽内容优先于 locale 文案，setLocale 不覆盖插槽', () => {
    const el = new OASImage()
    el.setAttribute('src', '/a.png')
    el.setAttribute('placeholder', '')
    el.innerHTML = '<template slot="placeholder"><b class="custom-ph">插槽占位</b></template>'
    document.body.appendChild(el)
    setLocale(en)
    const ph = el.shadowRoot!.querySelector('[part="placeholder"]')!
    expect(ph.querySelectorAll('.custom-ph').length).toBe(1)
    expect(ph.textContent).toContain('插槽占位')
    setLocale('zh-CN')
  })
})

describe('OASImage 自定义工具栏（slot=toolbar + oas-toolbar-render）', () => {
  const TOOLBAR_TPL = `<template slot="toolbar">
    <button type="button" data-cmd="zoom-in">放大</button>
    <button type="button" data-cmd="zoom-out">缩小</button>
    <button type="button" data-cmd="rotate-left">左旋</button>
    <button type="button" data-cmd="rotate-right">右旋</button>
    <button type="button" data-cmd="flip-x">水平翻转</button>
    <button type="button" data-cmd="flip-y">垂直翻转</button>
    <button type="button" data-cmd="prev">上一张</button>
    <button type="button" data-cmd="next">下一张</button>
    <button type="button" data-cmd="download">下载</button>
    <button type="button" data-cmd="close">关闭</button>
  </template>`

  /** 挂监听 → 挂载（挂载与打开均会派发 oas-toolbar-render，先挂监听确保不丢） */
  function mountToolbar(extra: Record<string, string> = {}): {
    el: OASImage
    details: Array<{ element: HTMLElement; actions: Record<string, () => void> }>
  } {
    const el = new OASImage()
    el.setAttribute('src', '/a.png')
    el.setAttribute('preview', '')
    for (const [k, v] of Object.entries(extra)) el.setAttribute(k, v)
    el.innerHTML = TOOLBAR_TPL
    const details: Array<{ element: HTMLElement; actions: Record<string, () => void> }> = []
    el.addEventListener('oas-toolbar-render', (e: Event) => details.push((e as CustomEvent).detail as never))
    document.body.appendChild(el)
    return { el, details }
  }

  function pdoc(el: OASImage): ShadowRoot {
    const portal = document.querySelector('[data-oas-image-preview-portal]')
    if (portal?.shadowRoot?.querySelector('.preview-mask')) return portal.shadowRoot
    return el.shadowRoot!
  }

  function openIt(el: OASImage): void {
    ;(el.shadowRoot!.querySelector('.previewable') as HTMLElement).click()
  }

  function barOf(el: OASImage): HTMLElement {
    return pdoc(el).querySelector('[part="preview-toolbar"]') as HTMLElement
  }

  function wire(el: OASImage, detail: { element: HTMLElement; actions: Record<string, () => void> }): void {
    for (const btn of detail.element.querySelectorAll<HTMLElement>('[data-cmd]')) {
      const cmd = btn.getAttribute('data-cmd')!.replace(/-([a-z])/g, (_, c) => c.toUpperCase())
      btn.onclick = detail.actions[cmd]!
    }
  }

  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('模板克隆进工具栏区并替换默认按钮组（原模板保留在 light DOM）', () => {
    const { el } = mountToolbar()
    openIt(el)
    const bar = barOf(el)
    expect(bar.querySelectorAll('[data-cmd="zoom-in"]').length).toBe(1)
    expect(bar.querySelectorAll('[data-cmd="close"]').length).toBe(1)
    // 默认按钮组被替换
    expect(bar.querySelector('[part="preview-zoom-in"]')).toBeNull()
    expect(bar.querySelector('[part="preview-close"]')).toBeNull()
    // 原模板节点不被移动
    expect(el.querySelectorAll('template[slot="toolbar"]').length).toBe(1)
  })

  it('oas-toolbar-render detail 携带 element 与 actions 命令全集（打开时再次派发）', () => {
    const { el, details } = mountToolbar()
    expect(details.length).toBeGreaterThanOrEqual(1)
    const d = details[0]!
    expect(d.element).toBe(el.shadowRoot!.querySelector('[part="preview-toolbar"]'))
    for (const name of [
      'zoomIn',
      'zoomOut',
      'rotateLeft',
      'rotateRight',
      'flipX',
      'flipY',
      'download',
      'close',
      'prev',
      'next',
    ]) {
      expect(typeof d.actions[name], `actions.${name} 应为函数`).toBe('function')
    }
    // 打开预览时再次派发（宿主可重复绑定，幂等）
    openIt(el)
    expect(details.length).toBeGreaterThanOrEqual(2)
    expect(details[details.length - 1]!.element).toBe(barOf(el))
  })

  it('自定义按钮经 actions 接线后实际生效：缩放/旋转/翻转/关闭', () => {
    const { el, details } = mountToolbar()
    openIt(el)
    const d = details[details.length - 1]!
    wire(el, d)
    const img = pdoc(el).querySelector('[part="preview-image"]') as HTMLElement
    const bar = barOf(el)
    bar.querySelector<HTMLElement>('[data-cmd="zoom-in"]')!.click()
    expect(img.style.transform).toContain('scale(1.5)')
    bar.querySelector<HTMLElement>('[data-cmd="zoom-out"]')!.click()
    expect(img.style.transform).toContain('scale(1)')
    bar.querySelector<HTMLElement>('[data-cmd="rotate-right"]')!.click()
    expect(img.style.transform).toContain('rotate(90deg)')
    bar.querySelector<HTMLElement>('[data-cmd="rotate-left"]')!.click()
    expect(img.style.transform).toContain('rotate(0deg)')
    bar.querySelector<HTMLElement>('[data-cmd="zoom-in"]')!.click()
    bar.querySelector<HTMLElement>('[data-cmd="flip-x"]')!.click()
    expect(img.style.transform).toContain('scale(-1.5, 1.5)')
    bar.querySelector<HTMLElement>('[data-cmd="flip-y"]')!.click()
    expect(img.style.transform).toContain('scale(-1.5, -1.5)')
    bar.querySelector<HTMLElement>('[data-cmd="close"]')!.click()
    expect(pdoc(el).querySelector('.preview-mask')!.hasAttribute('hidden')).toBe(true)
  })

  it('actions.download 触发下载链接点击', () => {
    const { el, details } = mountToolbar()
    openIt(el)
    const spy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    details[details.length - 1]!.actions.download!()
    expect(spy).toHaveBeenCalled()
    spy.mockRestore()
  })

  it('图集模式：prev/next 命令翻页生效（页码与预览图同步）', () => {
    const GALLERY = JSON.stringify(['/a.png', '/b.png', '/c.png'])
    const { el, details } = mountToolbar({ 'preview-src-list': GALLERY })
    openIt(el)
    wire(el, details[details.length - 1]!)
    const bar = barOf(el)
    bar.querySelector<HTMLElement>('[data-cmd="next"]')!.click()
    expect(pdoc(el).querySelector('[part="preview-counter"]')!.textContent).toBe('2/3')
    expect(pdoc(el).querySelector<HTMLImageElement>('[part="preview-image"]')!.getAttribute('src')).toBe('/b.png')
    bar.querySelector<HTMLElement>('[data-cmd="prev"]')!.click()
    expect(pdoc(el).querySelector('[part="preview-counter"]')!.textContent).toBe('1/3')
  })

  it('单图模式：prev/next 为 no-op（无副作用）', () => {
    const { el, details } = mountToolbar()
    openIt(el)
    const d = details[details.length - 1]!
    wire(el, d)
    const img = pdoc(el).querySelector('[part="preview-image"]') as HTMLElement
    barOf(el).querySelector<HTMLElement>('[data-cmd="prev"]')!.click()
    barOf(el).querySelector<HTMLElement>('[data-cmd="next"]')!.click()
    expect(img.style.transform).toBe('translate(0px, 0px) rotate(0deg) scale(1)')
    expect(pdoc(el).querySelector('.preview-mask')!.hasAttribute('hidden')).toBe(false)
  })

  it('移除模板后恢复默认工具栏（零变化向后兼容）', () => {
    const { el } = mountToolbar()
    el.innerHTML = ''
    el.setAttribute('alt', '触发 update')
    openIt(el)
    const bar = barOf(el)
    expect(bar.querySelector('[data-cmd]')).toBeNull()
    expect(bar.querySelectorAll('[part="preview-zoom-in"]').length).toBe(1)
    expect(bar.querySelectorAll('[part="preview-close"]').length).toBe(1)
    // 默认按钮仍可用
    bar.querySelector<HTMLElement>('[part="preview-zoom-in"]')!.click()
    expect(pdoc(el).querySelector<HTMLElement>('[part="preview-image"]')!.style.transform).toContain('scale(1.5)')
  })

  it('无模板时维持默认工具栏（oas-toolbar-render 不派发）', () => {
    const el = new OASImage()
    el.setAttribute('src', '/a.png')
    el.setAttribute('preview', '')
    let fired = 0
    el.addEventListener('oas-toolbar-render', () => fired++)
    document.body.appendChild(el)
    openIt(el)
    expect(fired).toBe(0)
    expect(barOf(el).querySelectorAll('.tool').length, '默认工具栏 7 个工具（6 钮 + 下载链接）').toBe(7)
  })

  it('自定义按钮参与 Tab 焦点陷阱（Tab/Shift+Tab 循环不逃逸、浮层保持打开）', () => {
    const { el, details } = mountToolbar()
    openIt(el)
    wire(el, details[details.length - 1]!)
    for (let i = 0; i < 12; i++) {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }))
    }
    expect(pdoc(el).querySelector('.preview-mask')!.hasAttribute('hidden')).toBe(false)
  })
})

describe('OASImage flip 翻转', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  function setup(): { el: OASImage; img: HTMLElement; root: () => ShadowRoot } {
    const el = new OASImage()
    el.setAttribute('src', '/a.png')
    el.setAttribute('preview', '')
    document.body.appendChild(el)
    ;(el.shadowRoot!.querySelector('.previewable') as HTMLElement).click()
    const portal = document.querySelector('[data-oas-image-preview-portal]')
    const root = () => (portal?.shadowRoot?.querySelector('.preview-mask') ? portal.shadowRoot : el.shadowRoot!)
    return { el, img: root().querySelector('[part="preview-image"]') as HTMLElement, root }
  }

  it('flipX/flipY 与缩放、旋转串接进 transform 状态机', () => {
    const { img, root } = setup()
    const q = (s: string) => root().querySelector(s) as HTMLElement
    q('[part="preview-zoom-in"]').click()
    q('[part="preview-zoom-in"]').click()
    expect(img.style.transform).toContain('scale(2)')
    q('[part="preview-flip-x"]').click()
    expect(img.style.transform).toContain('scale(-2, 2)')
    q('[part="preview-flip-x"]').click()
    expect(img.style.transform).toContain('scale(2)')
    q('[part="preview-flip-y"]').click()
    expect(img.style.transform).toContain('scale(2, -2)')
    q('[part="preview-rotate"]').click()
    expect(img.style.transform).toContain('rotate(90deg)')
    expect(img.style.transform).toContain('scale(2, -2)')
    // 再次 flipY 复位
    q('[part="preview-flip-y"]').click()
    expect(img.style.transform).toContain('scale(2)')
  })
})

describe('OASImage 拖拽平移与滚轮缩放', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  function setup(): { el: OASImage; stage: HTMLElement; img: HTMLElement } {
    const el = new OASImage()
    el.setAttribute('src', '/a.png')
    el.setAttribute('preview', '')
    document.body.appendChild(el)
    ;(el.shadowRoot!.querySelector('.previewable') as HTMLElement).click()
    const portal = document.querySelector('[data-oas-image-preview-portal]')!
    const stage = portal.shadowRoot!.querySelector('.preview-stage') as HTMLElement
    const img = portal.shadowRoot!.querySelector('[part="preview-image"]') as HTMLElement
    return { el, stage, img }
  }

  it('滚轮向上放大、向下缩小，并 preventDefault 阻断页面滚动', () => {
    const { stage, img } = setup()
    const up = new WheelEvent('wheel', { deltaY: -100, cancelable: true })
    stage.dispatchEvent(up)
    expect(up.defaultPrevented).toBe(true)
    expect(img.style.transform).toContain('scale(1.5)')
    const down = new WheelEvent('wheel', { deltaY: 100, cancelable: true })
    stage.dispatchEvent(down)
    expect(down.defaultPrevented).toBe(true)
    expect(img.style.transform).toContain('scale(1)')
  })

  it('缩放步进/上下限走 --oas-image-zoom-* CSS 变量', () => {
    const { el, stage, img } = setup()
    el.style.setProperty('--oas-image-zoom-step', '0.25')
    el.style.setProperty('--oas-image-zoom-max', '1.5')
    el.style.setProperty('--oas-image-zoom-min', '0.75')
    stage.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, cancelable: true }))
    expect(img.style.transform).toContain('scale(1.25)')
    // 顶到 max=1.5 后不再放大
    for (let i = 0; i < 5; i++) {
      stage.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, cancelable: true }))
    }
    expect(img.style.transform).toContain('scale(1.5)')
    // 顶到 min=0.75 后不再缩小
    for (let i = 0; i < 10; i++) {
      stage.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, cancelable: true }))
    }
    expect(img.style.transform).toContain('scale(0.75)')
  })

  it('pointer 拖拽平移更新 translate，pointerup 后停止跟随', () => {
    const { stage, img } = setup()
    stage.dispatchEvent(new PointerEvent('pointerdown', { clientX: 10, clientY: 10, button: 0, pointerId: 1 }))
    stage.dispatchEvent(new PointerEvent('pointermove', { clientX: 30, clientY: 25, pointerId: 1 }))
    expect(img.style.transform).toContain('translate(20px, 15px)')
    stage.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1 }))
    stage.dispatchEvent(new PointerEvent('pointermove', { clientX: 60, clientY: 60, pointerId: 1 }))
    expect(img.style.transform).toContain('translate(20px, 15px)')
  })

  it('拖拽超出可视范围时按边界 clamp', () => {
    const { stage, img } = setup()
    const rect = (w: number, h: number) =>
      ({
        width: w,
        height: h,
        top: 0,
        left: 0,
        right: w,
        bottom: h,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect
    stage.getBoundingClientRect = () => rect(1000, 800)
    img.getBoundingClientRect = () => rect(2000, 1600)
    stage.dispatchEvent(new PointerEvent('pointerdown', { clientX: 0, clientY: 0, button: 0, pointerId: 1 }))
    // 拖拽远超边界：x 限 500，y 限 400
    stage.dispatchEvent(new PointerEvent('pointermove', { clientX: 900, clientY: 900, pointerId: 1 }))
    expect(img.style.transform).toContain('translate(500px, 400px)')
  })

  it('非主键（右键）不触发拖拽', () => {
    const { stage, img } = setup()
    stage.dispatchEvent(new PointerEvent('pointerdown', { clientX: 10, clientY: 10, button: 2, pointerId: 1 }))
    stage.dispatchEvent(new PointerEvent('pointermove', { clientX: 30, clientY: 25, pointerId: 1 }))
    expect(img.style.transform).not.toContain('translate(20px, 15px)')
  })

  it('双指捏合缩放：指距比例驱动 scale，抬起一指后捏合结束', () => {
    const { stage, img } = setup()
    // 双指按下：指距 100
    stage.dispatchEvent(new PointerEvent('pointerdown', { clientX: 0, clientY: 0, button: 0, pointerId: 1 }))
    stage.dispatchEvent(new PointerEvent('pointerdown', { clientX: 100, clientY: 0, button: 0, pointerId: 2 }))
    // 撑开：指距 100 → 200（2 倍）
    stage.dispatchEvent(new PointerEvent('pointermove', { clientX: 0, clientY: 0, pointerId: 1 }))
    stage.dispatchEvent(new PointerEvent('pointermove', { clientX: 200, clientY: 0, pointerId: 2 }))
    expect(img.style.transform).toContain('scale(2)')
    // 捏回：指距 200 → 100（回到 1）
    stage.dispatchEvent(new PointerEvent('pointermove', { clientX: 50, clientY: 0, pointerId: 1 }))
    stage.dispatchEvent(new PointerEvent('pointermove', { clientX: 150, clientY: 0, pointerId: 2 }))
    expect(img.style.transform).toContain('scale(1)')
    // 抬起一指：捏合结束，剩余手指移动不再改缩放
    stage.dispatchEvent(new PointerEvent('pointerup', { pointerId: 2 }))
    stage.dispatchEvent(new PointerEvent('pointermove', { clientX: 400, clientY: 0, pointerId: 1 }))
    expect(img.style.transform).toContain('scale(1)')
  })

  it('双指中点锚定：捏合时中点下的图像位置不动（中点移动自带平移）', () => {
    const { stage, img } = setup()
    const rect = (w: number, h: number) =>
      ({
        width: w,
        height: h,
        top: 0,
        left: 0,
        right: w,
        bottom: h,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect
    stage.getBoundingClientRect = () => rect(400, 400)
    img.getBoundingClientRect = () => rect(800, 800)
    // 双指按下：中点恰在舞台中心 (200,200)，指距 200
    stage.dispatchEvent(new PointerEvent('pointerdown', { clientX: 100, clientY: 200, button: 0, pointerId: 1 }))
    stage.dispatchEvent(new PointerEvent('pointerdown', { clientX: 300, clientY: 200, button: 0, pointerId: 2 }))
    // 中点移到 (300,200)，指距 300（1.5 倍）：
    // 锚定按下瞬间中点下的图像点（此处恰为图像中心，舞台中心 (200,200)）：
    // 该点跟随中点 → pan = d = (100,0)，缩放围绕该点
    stage.dispatchEvent(new PointerEvent('pointermove', { clientX: 150, clientY: 200, pointerId: 1 }))
    stage.dispatchEvent(new PointerEvent('pointermove', { clientX: 450, clientY: 200, pointerId: 2 }))
    expect(img.style.transform).toContain('scale(1.5)')
    expect(img.style.transform).toContain('translate(100px, 0px)')
  })

  it('捏合缩放受 --oas-image-zoom-* 上下限约束', () => {
    const { el, stage, img } = setup()
    el.style.setProperty('--oas-image-zoom-max', '1.5')
    stage.dispatchEvent(new PointerEvent('pointerdown', { clientX: 0, clientY: 0, button: 0, pointerId: 1 }))
    stage.dispatchEvent(new PointerEvent('pointerdown', { clientX: 100, clientY: 0, button: 0, pointerId: 2 }))
    // 指距拉满：scale 顶到 max=1.5
    stage.dispatchEvent(new PointerEvent('pointermove', { clientX: -500, clientY: 0, pointerId: 1 }))
    stage.dispatchEvent(new PointerEvent('pointermove', { clientX: 1500, clientY: 0, pointerId: 2 }))
    expect(img.style.transform).toContain('scale(1.5)')
  })
})

describe('OASImage 预览挂载点（portal 到 body）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  function portal(): HTMLElement | null {
    return document.querySelector('[data-oas-image-preview-portal]')
  }

  it('打开后遮罩移入 body 下 portal host，关闭后还原回组件 shadow', () => {
    const el = new OASImage()
    el.setAttribute('src', '/a.png')
    el.setAttribute('preview', '')
    document.body.appendChild(el)
    ;(el.shadowRoot!.querySelector('.previewable') as HTMLElement).click()
    expect(portal()!.shadowRoot!.querySelectorAll('.preview-mask').length).toBe(1)
    expect(el.shadowRoot!.querySelector('.preview-mask')).toBeNull()
    ;(portal()!.shadowRoot!.querySelector('[part="preview-close"]') as HTMLElement).click()
    expect(portal()).toBeNull()
    expect(el.shadowRoot!.querySelectorAll('.preview-mask').length).toBe(1)
  })

  it('断开连接时拆除 portal 并还原遮罩（无孤儿浮层）', () => {
    const el = new OASImage()
    el.setAttribute('src', '/a.png')
    el.setAttribute('preview', '')
    document.body.appendChild(el)
    ;(el.shadowRoot!.querySelector('.previewable') as HTMLElement).click()
    expect(portal()!.shadowRoot!.querySelectorAll('.preview-mask').length).toBe(1)
    el.remove()
    expect(portal()).toBeNull()
    expect(el.shadowRoot!.querySelectorAll('.preview-mask').length).toBe(1)
  })

  it('打开态断开重连：遮罩隐藏无残留，preview-open 属性在场则重新打开', () => {
    const el = new OASImage()
    el.setAttribute('src', '/a.png')
    el.setAttribute('preview', '')
    document.body.appendChild(el)
    ;(el.shadowRoot!.querySelector('.previewable') as HTMLElement).click()
    expect(portal()!.shadowRoot!.querySelectorAll('.preview-mask').length).toBe(1)
    el.remove()
    // 无 preview-open：重连保持关闭，遮罩隐藏（无残留可见遮罩）
    document.body.appendChild(el)
    expect(portal()).toBeNull()
    expect(el.shadowRoot!.querySelector('.preview-mask')!.hasAttribute('hidden')).toBe(true)
    el.remove()
    // 有 preview-open：重连按属性重新打开（portal/keydown 重新装配）
    el.setAttribute('preview-open', '')
    document.body.appendChild(el)
    expect(portal()!.shadowRoot!.querySelector('.preview-mask')!.hasAttribute('hidden')).toBe(false)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(portal()).toBeNull()
  })
})

describe('OASImage 显式尺寸（width/height）与 referrerpolicy 透传', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('width/height/referrerpolicy 进入观察列表', () => {
    expect(OASImage.observedAttributes).toContain('width')
    expect(OASImage.observedAttributes).toContain('height')
    expect(OASImage.observedAttributes).toContain('referrerpolicy')
  })

  it('width/height 数字转 px 写入内层 img 内联样式；空值清除恢复 auto', () => {
    const el = new OASImage()
    el.setAttribute('src', '/a.png')
    el.setAttribute('width', '320')
    el.setAttribute('height', '200')
    document.body.appendChild(el)
    const img = el.shadowRoot!.querySelector('img')!
    expect(img.style.width).toBe('320px')
    expect(img.style.height).toBe('200px')
    el.removeAttribute('width')
    expect(img.style.width).toBe('')
    el.setAttribute('height', '120')
    expect(img.style.height).toBe('120px')
    el.removeAttribute('height')
    expect(img.style.height).toBe('')
  })

  it('width 支持任意 CSS 尺寸串（如 50%）原样透传', () => {
    const el = new OASImage()
    el.setAttribute('src', '/a.png')
    el.setAttribute('width', '50%')
    document.body.appendChild(el)
    expect(el.shadowRoot!.querySelector('img')!.style.width).toBe('50%')
  })

  it('referrerpolicy 透传内层 img；空值移除属性', () => {
    const el = new OASImage()
    el.setAttribute('src', '/a.png')
    el.setAttribute('referrerpolicy', 'no-referrer')
    document.body.appendChild(el)
    const img = el.shadowRoot!.querySelector('img')!
    expect(img.getAttribute('referrerpolicy')).toBe('no-referrer')
    el.setAttribute('referrerpolicy', 'origin')
    expect(img.getAttribute('referrerpolicy')).toBe('origin')
    el.removeAttribute('referrerpolicy')
    expect(img.hasAttribute('referrerpolicy')).toBe(false)
  })
})

describe('OASImage 预览点图动作与遮罩开关', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  interface Ctx {
    el: OASImage
    root: ShadowRoot
    stage: HTMLElement
    img: HTMLElement
    mask: HTMLElement
  }

  function setup(attrs: Record<string, string> = {}): Ctx {
    const el = new OASImage()
    el.setAttribute('src', '/a.png')
    el.setAttribute('preview', '')
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    document.body.appendChild(el)
    ;(el.shadowRoot!.querySelector('.previewable') as HTMLElement).click()
    const portal = document.querySelector('[data-oas-image-preview-portal]')!
    const root = portal.shadowRoot!
    return {
      el,
      root,
      stage: root.querySelector('.preview-stage') as HTMLElement,
      img: root.querySelector('[part="preview-image"]') as HTMLElement,
      mask: root.querySelector('.preview-mask') as HTMLElement,
    }
  }

  function pointer(stage: HTMLElement, type: string, x: number, y: number, id = 1): void {
    stage.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, button: 0, pointerId: id }))
  }

  function tap(ctx: Ctx, x = 100, y = 100): void {
    pointer(ctx.stage, 'pointerdown', x, y)
    pointer(ctx.stage, 'pointerup', x, y)
    ctx.img.dispatchEvent(new MouseEvent('click', { clientX: x, clientY: y, bubbles: true }))
  }

  function isOpen(): boolean {
    return document.querySelector('[data-oas-image-preview-portal]') !== null
  }

  function rect(w: number, h: number): DOMRect {
    return {
      width: w,
      height: h,
      top: 0,
      left: 0,
      right: w,
      bottom: h,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect
  }

  it('默认 none：点图无动作、合法外非法值归一 none、无动作光标', () => {
    const ctx = setup()
    tap(ctx)
    expect(isOpen()).toBe(true)
    expect(ctx.stage.hasAttribute('data-cursor')).toBe(false)
    ctx.el.setAttribute('preview-image-action', 'bogus')
    tap(ctx)
    expect(isOpen()).toBe(true)
    expect(ctx.stage.hasAttribute('data-cursor')).toBe(false)
    expect(ctx.img.style.transform).toContain('scale(1)')
  })

  it('close：点击大图即关闭预览', () => {
    const ctx = setup({ 'preview-image-action': 'close' })
    expect(ctx.stage.getAttribute('data-cursor')).toBe('zoom-out')
    tap(ctx)
    expect(isOpen()).toBe(false)
    expect(ctx.el.hasAttribute('preview-open')).toBe(false)
  })

  it('close：单指拖拽位移 > 4px 松手不触发关闭，清除标记后下一次点击正常关闭', () => {
    const ctx = setup({ 'preview-image-action': 'close' })
    pointer(ctx.stage, 'pointerdown', 10, 10)
    pointer(ctx.stage, 'pointermove', 30, 25)
    pointer(ctx.stage, 'pointerup', 30, 25)
    ctx.img.dispatchEvent(new MouseEvent('click', { clientX: 30, clientY: 25, bubbles: true }))
    expect(isOpen(), '拖拽松手不得误关').toBe(true)
    tap(ctx)
    expect(isOpen()).toBe(false)
  })

  it('close：单指位移 ≤ 4px 仍视为点击（阈值边界）', () => {
    const ctx = setup({ 'preview-image-action': 'close' })
    pointer(ctx.stage, 'pointerdown', 10, 10)
    pointer(ctx.stage, 'pointermove', 14, 10)
    pointer(ctx.stage, 'pointerup', 14, 10)
    ctx.img.dispatchEvent(new MouseEvent('click', { clientX: 14, clientY: 10, bubbles: true }))
    expect(isOpen()).toBe(false)
  })

  it('close：双指捏合松手不触发关闭', () => {
    const ctx = setup({ 'preview-image-action': 'close' })
    pointer(ctx.stage, 'pointerdown', 0, 0, 1)
    pointer(ctx.stage, 'pointerdown', 100, 0, 2)
    pointer(ctx.stage, 'pointermove', 200, 0, 2)
    pointer(ctx.stage, 'pointerup', 200, 0, 2)
    pointer(ctx.stage, 'pointerup', 0, 0, 1)
    ctx.img.dispatchEvent(new MouseEvent('click', { clientX: 100, clientY: 0, bubbles: true }))
    expect(isOpen(), '捏合松手不得误关').toBe(true)
    tap(ctx)
    expect(isOpen()).toBe(false)
  })

  it('zoom-or-close：以点击位置为锚点放大一档（点下图像点放大前后位置不动）', () => {
    const ctx = setup({ 'preview-image-action': 'zoom-or-close' })
    ctx.stage.getBoundingClientRect = () => rect(400, 400)
    ctx.img.getBoundingClientRect = () => rect(800, 800)
    // 舞台中心 (200,200)，点击 (300,200)：d=(100,0)，scale 1 → 1.5，k=1.5
    // pan' = d - k*(d - pan) = (100 - 150, 0) = (-50, 0)
    tap(ctx, 300, 200)
    expect(isOpen()).toBe(true)
    expect(ctx.img.style.transform).toContain('scale(1.5)')
    expect(ctx.img.style.transform).toContain('translate(-50px, 0px)')
  })

  it('zoom-or-close：逐档放大至最大倍率，达 max 后再次点击关闭', () => {
    const ctx = setup({ 'preview-image-action': 'zoom-or-close' })
    expect(ctx.stage.getAttribute('data-cursor')).toBe('zoom-in')
    for (const expected of ['scale(1.5)', 'scale(2)', 'scale(2.5)', 'scale(3)']) {
      tap(ctx)
      expect(isOpen()).toBe(true)
      expect(ctx.img.style.transform).toContain(expected)
    }
    expect(ctx.stage.getAttribute('data-cursor')).toBe('zoom-out')
    tap(ctx)
    expect(isOpen()).toBe(false)
  })

  it('zoom-or-close：max 边界受 --oas-image-zoom-max 约束（含浮点容差）', () => {
    const ctx = setup({ 'preview-image-action': 'zoom-or-close' })
    ctx.el.style.setProperty('--oas-image-zoom-max', '1.5')
    tap(ctx)
    expect(isOpen()).toBe(true)
    expect(ctx.img.style.transform).toContain('scale(1.5)')
    expect(ctx.stage.getAttribute('data-cursor')).toBe('zoom-out')
    tap(ctx)
    expect(isOpen()).toBe(false)
  })

  it('zoom：未达 max 逐档放大；达 max 再点还原 1×（平移归零）且不关闭', () => {
    const ctx = setup({ 'preview-image-action': 'zoom' })
    ctx.el.style.setProperty('--oas-image-zoom-max', '1.5')
    ctx.stage.getBoundingClientRect = () => rect(400, 400)
    ctx.img.getBoundingClientRect = () => rect(800, 800)
    tap(ctx, 300, 200)
    expect(isOpen()).toBe(true)
    expect(ctx.img.style.transform).toContain('scale(1.5)')
    expect(ctx.img.style.transform).not.toContain('translate(0px, 0px)')
    // 达 max 后下一次点击是还原 1×（缩小动作）：光标切 zoom-out（与 zoom-or-close 同口径）
    expect(ctx.stage.getAttribute('data-cursor')).toBe('zoom-out')
    tap(ctx)
    expect(isOpen(), 'zoom 模式不关闭预览').toBe(true)
    expect(ctx.img.style.transform).toContain('scale(1)')
    expect(ctx.img.style.transform).toContain('translate(0px, 0px)')
    // 还原 1× 后光标回到 zoom-in
    expect(ctx.stage.getAttribute('data-cursor')).toBe('zoom-in')
    // 还原后可再次放大
    tap(ctx)
    expect(ctx.img.style.transform).toContain('scale(1.5)')
  })

  it('preview-mask-closable="false"：点击遮罩不关闭，Esc 与关闭按钮仍可关闭', () => {
    const ctx = setup({ 'preview-mask-closable': 'false' })
    ctx.mask.click()
    expect(isOpen(), '遮罩点击不应关闭').toBe(true)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(isOpen()).toBe(false)
    ;(ctx.el.shadowRoot!.querySelector('.previewable') as HTMLElement).click()
    const portal = document.querySelector('[data-oas-image-preview-portal]')!
    portal.shadowRoot!.querySelector<HTMLElement>('[part="preview-close"]')!.click()
    expect(isOpen()).toBe(false)
  })

  it('preview-mask-closable 默认 true：点击遮罩关闭（默认行为零变化）', () => {
    const ctx = setup()
    ctx.mask.click()
    expect(isOpen()).toBe(false)
  })

  it('重开状态复位：缩放/平移复位，手势标记与指针集合清空', () => {
    const ctx = setup({ 'preview-image-action': 'zoom-or-close' })
    ctx.el.style.setProperty('--oas-image-zoom-max', '1.5')
    tap(ctx, 300, 200)
    expect(ctx.img.style.transform).toContain('scale(1.5)')
    // 制造捏合 + 拖拽残留手势标记后 Esc 关闭
    pointer(ctx.stage, 'pointerdown', 0, 0, 1)
    pointer(ctx.stage, 'pointerdown', 100, 0, 2)
    pointer(ctx.stage, 'pointermove', 200, 0, 2)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(isOpen()).toBe(false)
    ;(ctx.el.shadowRoot!.querySelector('.previewable') as HTMLElement).click()
    const portal = document.querySelector('[data-oas-image-preview-portal]')!
    const root = portal.shadowRoot!
    const stage = root.querySelector('.preview-stage') as HTMLElement
    const img = root.querySelector('[part="preview-image"]') as HTMLElement
    expect(img.style.transform).toContain('scale(1)')
    expect(img.style.transform).toContain('translate(0px, 0px)')
    // 重开后正常点击：放大而非被上次手势标记吞掉
    const ctx2: Ctx = { el: ctx.el, root, stage, img, mask: root.querySelector('.preview-mask') as HTMLElement }
    tap(ctx2)
    expect(isOpen()).toBe(true)
    expect(img.style.transform).toContain('scale(1.5)')
  })

  it('光标同步：按动作与倍率切换 data-cursor，拖拽态可叠加（CSS 优先 grabbing），none 恢复缩放抓取', () => {
    const ctx = setup({ 'preview-image-action': 'zoom-or-close' })
    ctx.el.style.setProperty('--oas-image-zoom-max', '1.5')
    expect(ctx.stage.getAttribute('data-cursor')).toBe('zoom-in')
    tap(ctx)
    expect(ctx.stage.getAttribute('data-cursor')).toBe('zoom-out')
    // 运行中切换动作：update 即时同步光标（当前 scale=1.5 已达 max：zoom 模式同样切 zoom-out）
    ctx.el.setAttribute('preview-image-action', 'zoom')
    expect(ctx.stage.getAttribute('data-cursor')).toBe('zoom-out')
    ctx.el.setAttribute('preview-image-action', 'close')
    expect(ctx.stage.getAttribute('data-cursor')).toBe('zoom-out')
    ctx.el.setAttribute('preview-image-action', 'none')
    expect(ctx.stage.hasAttribute('data-cursor')).toBe(false)
    expect(ctx.stage.classList.contains('zoomed')).toBe(true)
    // 拖拽中 dragging 类与动作光标并存（样式层 grabbing 优先级最高）
    ctx.el.setAttribute('preview-image-action', 'close')
    pointer(ctx.stage, 'pointerdown', 10, 10)
    expect(ctx.stage.classList.contains('dragging')).toBe(true)
    expect(ctx.stage.getAttribute('data-cursor')).toBe('zoom-out')
  })

  it('撞名回归：previewImageAction 不撞原型成员，close / zoom-or-close 属性路径点图正常', () => {
    const el = new OASImage()
    el.setAttribute('src', '/a.png')
    el.setAttribute('preview', '')
    document.body.appendChild(el)
    // 框架 patchProp 以 `'previewImageAction' in el` 判定 property 写入：原型无同名成员时才回落 setAttribute
    expect('previewImageAction' in el).toBe(false)

    const openAndGetCtx = (): Ctx => {
      ;(el.shadowRoot!.querySelector('.previewable') as HTMLElement).click()
      const portal = document.querySelector('[data-oas-image-preview-portal]')!
      const root = portal.shadowRoot!
      return {
        el,
        root,
        stage: root.querySelector('.preview-stage') as HTMLElement,
        img: root.querySelector('[part="preview-image"]') as HTMLElement,
        mask: root.querySelector('.preview-mask') as HTMLElement,
      }
    }

    // 即使宿主/用户直接写同名 expando，内部点图分发与光标同步也不得因遮蔽抛 TypeError
    ;(el as unknown as Record<string, unknown>).previewImageAction = 'close'
    el.setAttribute('preview-image-action', 'close')
    const closeCtx = openAndGetCtx()
    expect(closeCtx.stage.getAttribute('data-cursor')).toBe('zoom-out')
    tap(closeCtx)
    expect(isOpen()).toBe(false)
    expect(el.hasAttribute('preview-open')).toBe(false)

    el.setAttribute('preview-image-action', 'zoom-or-close')
    const zoomCtx = openAndGetCtx()
    expect(zoomCtx.stage.getAttribute('data-cursor')).toBe('zoom-in')
    tap(zoomCtx)
    expect(isOpen()).toBe(true)
    expect(zoomCtx.img.style.transform).toContain('scale(1.5)')
  })
})
