import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import {
  OASWatermark,
  textTileDataUri,
  textTileCanvas,
  canvasAvailable,
  parseTextLines,
  resolveTileSize,
} from './index.js'

import { readShadowStyleText } from '@oas-ui/core/styles'
function mount(attrs: Record<string, string> = {}, content = ''): OASWatermark {
  const el = new OASWatermark()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  if (content) el.innerHTML = content
  document.body.appendChild(el)
  return el
}

function layerOf(el: OASWatermark): HTMLElement {
  return el.shadowRoot!.querySelector('[part="watermark"]')!
}

/** 内联样式（happy-dom 对超长 data-uri 的 CSS 解析有限，断言用 style 属性字符串） */
function styleOf(el: OASWatermark): string {
  return layerOf(el).getAttribute('style') ?? ''
}

interface MockTileCanvas {
  canvas: HTMLCanvasElement
  texts: string[]
  scales: Array<[number, number]>
}

/** 注入最小 2d canvas mock：记录每次绘制的文字、DPR scale 与 toDataURL 调用次数 */
function installCanvasMock(initialDpr = 1) {
  const originalGetContext = HTMLCanvasElement.prototype.getContext
  const originalToDataURL = HTMLCanvasElement.prototype.toDataURL
  const originalDpr = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio')
  const tiles: MockTileCanvas[] = []
  let dataUrlCalls = 0

  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string) {
    if (type !== '2d') return null
    const tile: MockTileCanvas = { canvas: this, texts: [], scales: [] }
    return {
      scale: (x: number, y: number) => {
        // 只收录实际开始绘制的 tile 画布，排除 canvasAvailable() 的探测画布
        if (!tiles.includes(tile)) tiles.push(tile)
        tile.scales.push([x, y])
      },
      save() {},
      restore() {},
      translate() {},
      rotate() {},
      fillText: (text: string) => {
        tile.texts.push(text)
      },
      font: '',
      fillStyle: '',
      textAlign: 'left',
      textBaseline: 'alphabetic',
    } as unknown as CanvasRenderingContext2D
  } as unknown as typeof HTMLCanvasElement.prototype.getContext

  HTMLCanvasElement.prototype.toDataURL = function () {
    dataUrlCalls += 1
    return `data:image/png;base64,MOCK_${dataUrlCalls}`
  } as unknown as typeof HTMLCanvasElement.prototype.toDataURL

  const setDpr = (dpr: number) => {
    Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: dpr })
  }
  setDpr(initialDpr)

  return {
    tiles,
    get dataUrlCalls() {
      return dataUrlCalls
    },
    setDpr,
    restore() {
      HTMLCanvasElement.prototype.getContext = originalGetContext
      HTMLCanvasElement.prototype.toDataURL = originalToDataURL
      if (originalDpr) {
        Object.defineProperty(window, 'devicePixelRatio', originalDpr)
      } else {
        delete (window as { devicePixelRatio?: number }).devicePixelRatio
      }
    },
  }
}

describe('OASWatermark', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('text 水印生成 SVG data-uri 背景，pointer-events 为 none', () => {
    const el = mount({ text: '内部资料' })
    const style = styleOf(el)
    expect(style).toContain('data:image/svg+xml')
    expect(style).toContain('pointer-events: none')
    expect(layerOf(el).getAttribute('aria-hidden')).toBe('true')
  })

  it('image 属性优先于 text', () => {
    const el = mount({ text: 'x', image: '/wm.png' })
    const style = styleOf(el)
    expect(style).toContain('/wm.png')
    expect(style).not.toContain('data:image/svg+xml')
  })

  it('opacity 属性生效且夹取 0–1', () => {
    const a = mount({ text: 'x', opacity: '0.4' })
    expect(layerOf(a).style.opacity).toBe('0.4')
    const b = mount({ text: 'x', opacity: '1.5' })
    expect(layerOf(b).style.opacity).toBe('1')
    const c = mount({ text: 'x', opacity: '-0.2' })
    expect(layerOf(c).style.opacity).toBe('0')
  })

  it('repeat 属性时平铺（无 single 类），缺省时单枚居中（single 类）', () => {
    const repeatEl = mount({ text: 'x', repeat: '' })
    expect(layerOf(repeatEl).classList.contains('single')).toBe(false)
    const singleEl = mount({ text: 'x' })
    expect(layerOf(singleEl).classList.contains('single')).toBe(true)
  })

  it('容器无内容也正常显示水印', () => {
    const el = mount({ text: '水印' })
    expect(el.querySelector('*')).toBeNull() // 无 slot 内容
    expect(styleOf(el)).toContain('data:image/svg+xml')
  })

  it('tile 自适应：未设 width/height 时按文字旋转外接框 + 内边距计算', () => {
    // 长文字 tile 更宽；短文字 tile 更小（密度更高）
    const short = resolveTileSize('水印')
    const long = resolveTileSize('演示水印演示水印')
    expect(long.width).toBeGreaterThan(short.width)
    // 多行 tile 更高
    const multi = resolveTileSize('第一行\n第二行')
    const single = resolveTileSize('第一行')
    expect(multi.height).toBeGreaterThan(single.height)
    // 显式 width/height 优先于自适应
    const fixed = resolveTileSize('水印', { width: 300, height: 150 })
    expect(fixed).toEqual({ width: 300, height: 150 })
    // 空文本回退 240/120
    expect(resolveTileSize('')).toEqual({ width: 240, height: 120 })
  })

  it('组件未设 width/height 时 background-size 用自适应 tile（非固定 240×120）', () => {
    const el = mount({ text: '水印', repeat: '' })
    const style = styleOf(el)
    expect(style).not.toContain('background-size: 240px 120px')
    // 显式设置时不变（向后兼容）
    const fixed = mount({ text: '水印', repeat: '', width: '240', height: '120' })
    expect(styleOf(fixed)).toContain('background-size: 240px 120px')
  })

  it('空容器兜底：:host(:empty) 宽度 100% 规则存在（flex 容器内空宿主塌缩回归）', () => {
    const el = mount({ text: '水印' })
    expect(el.childNodes.length).toBe(0)
    const style = readShadowStyleText(el.shadowRoot!)
    expect(style).toMatch(/:host\(:empty\)\s*\{[^}]*width:\s*100%/)
    // 非空容器不受该规则影响
    const filled = mount({ text: '水印' }, '<span>x</span>')
    expect(filled.childNodes.length).toBe(1)
  })

  it('装饰水印层 aria-hidden，slot 内容正常保留', () => {
    const el = mount({ text: '水印' }, '<button id="btn">按钮</button>')
    expect(el.shadowRoot!.querySelectorAll('slot:not([name])').length).toBe(1)
    expect(el.querySelectorAll('#btn').length).toBe(1)
  })

  it('text 中的 XML 特殊字符被转义（不破坏 data-uri）', () => {
    const el = mount({ text: 'a&b<c>"d\'' })
    expect(styleOf(el)).toContain('data:image/svg+xml')
    const uri = textTileDataUri('a&b<c>"d\'')
    const decoded = decodeURIComponent(uri)
    expect(decoded).toContain('&amp;')
    expect(decoded).toContain('&lt;')
    expect(decoded).toContain('&gt;')
    expect(decoded).toContain('&quot;')
    expect(decoded).toContain('&#39;')
  })

  it('text 为空且无 image 时不设背景（干净降级）', () => {
    const el = mount({})
    expect(styleOf(el)).toContain('background-image: none')
  })

  it('text 变化增量更新背景（不重建图层）', () => {
    const el = mount({ text: '第一版' })
    const layer = layerOf(el)
    const before = styleOf(el)
    el.setAttribute('text', '第二版')
    expect(layerOf(el)).toBe(layer)
    expect(styleOf(el)).not.toBe(before)
  })

  it('text 支持 JSON 数组与 \\n 多行（SVG 内多 <text> 行）', () => {
    const el = mount({ text: '["第一行","第二行"]', repeat: '' })
    expect(styleOf(el)).toContain('data:image/svg+xml')
    const svg = decodeURIComponent(textTileDataUri('甲\n乙'))
    expect(svg.match(/<text /g)!.length).toBe(2)
  })

  it('textTileDataUri 多行行距按字号比例排布', () => {
    // lineHeight = fontSize * 1.4 = 28；两行中线 = 60 ± 14
    const svg = decodeURIComponent(textTileDataUri('甲\n乙', { fontSize: 20 }))
    expect(svg).toContain('y="46"')
    expect(svg).toContain('y="74"')
  })

  it('textTileDataUri 支持 rotate / font-size / font-weight / font-family / width / height', () => {
    const svg = decodeURIComponent(
      textTileDataUri('x', {
        rotate: -45,
        fontSize: 24,
        fontWeight: '700',
        fontFamily: 'Georgia, "Times New Roman", serif',
        width: 300,
        height: 150,
      }),
    )
    expect(svg).toContain('rotate(-45 150 75)')
    expect(svg).toContain('font-size="24"')
    expect(svg).toContain('font-weight="700"')
    expect(svg).toContain('font-family="Georgia, &quot;Times New Roman&quot;, serif"')
    expect(svg).toContain('width="300" height="150"')
    expect(svg).toContain('viewBox="0 0 300 150"')
  })

  it('font-size/font-weight/font-family/width/height/rotate 属性进 data-uri', () => {
    const el = mount({
      text: 'x',
      repeat: '',
      rotate: '-22',
      'font-size': '20',
      'font-weight': '600',
      'font-family': 'monospace',
      width: '320',
      height: '160',
    })
    const style = styleOf(el)
    expect(style).toContain('data:image/svg+xml')
    const uriMatch = style.match(/data:image\/svg\+xml[^"]+/)
    expect(uriMatch![0]).toMatch(/^data:image\/svg\+xml/)
    const svg = decodeURIComponent(uriMatch![0])
    expect(svg).toContain('rotate(-22 160 80)')
    expect(svg).toContain('font-size="20"')
    expect(svg).toContain('font-weight="600"')
    expect(svg).toContain('font-family="monospace"')
  })

  it('gap 属性控制 background-size（JSON [x,y]，单值双等）', () => {
    const el = mount({ text: 'x', repeat: '', gap: '[160, 90]' })
    expect(styleOf(el)).toContain('background-size: 160px 90px')
    const single = mount({ text: 'x', repeat: '', gap: '[200]' })
    expect(styleOf(single)).toContain('background-size: 200px 200px')
  })

  it('offset 属性控制 background-position，缺省为 gap/2（tile 自适应尺寸）', () => {
    const el = mount({ text: 'x', repeat: '', offset: '[10, 20]' })
    expect(styleOf(el)).toContain('background-position: 10px 20px')
    const dft = mount({ text: 'x', repeat: '' })
    // 自适应 tile（文字 'x' 旋转外接框 + 内边距 ≈ 99×72）→ 缺省 offset = gap/2
    expect(styleOf(dft)).toContain('background-position: 49.5px 36px')
  })

  it('z-index 属性生效，默认 2', () => {
    const a = mount({ text: 'x' })
    expect(layerOf(a).style.zIndex).toBe('2')
    const b = mount({ text: 'x', 'z-index': '10' })
    expect(layerOf(b).style.zIndex).toBe('10')
  })

  it('staggered 时双层背景错位半 tile（第二层高斯偏移 gap/2）', () => {
    const el = mount({ text: 'x', repeat: '', gap: '[200, 100]', staggered: '' })
    const style = styleOf(el)
    expect(style.split('data:image/svg+xml').length - 1).toBe(2)
    expect(style).toContain('background-position: 100px 50px, 200px 100px')
  })

  it('color 预设名解析为 preset token，具体色值直接注入', () => {
    const a = mount({ text: 'x', color: 'geekblue' })
    expect(styleOf(a)).toContain('color: var(--oas-preset-geekblue)')
    const b = mount({ text: 'x', color: '#ff6b00' })
    expect(styleOf(b)).toContain('color: #ff6b00')
  })

  it('tamper-proof 默认开：水印层被移除后自动重挂并派发 oas-remove', async () => {
    const el = mount({ text: 'x', repeat: '' })
    const events: unknown[] = []
    el.addEventListener('oas-remove', (e) => events.push((e as CustomEvent).detail))
    const layer = layerOf(el)
    layer.remove()
    await new Promise((r) => setTimeout(r, 0))
    const restored = layerOf(el)
    expect(restored).not.toBe(layer)
    expect(restored.getAttribute('aria-hidden')).toBe('true')
    expect(styleOf(el)).toContain('data:image/svg+xml')
    expect(events).toEqual([{ type: 'removed' }])
  })

  it('tamper-proof：水印层样式被篡改后自动恢复并派发 oas-remove（modified）', async () => {
    const el = mount({ text: 'x', repeat: '' })
    const events: unknown[] = []
    el.addEventListener('oas-remove', (e) => events.push((e as CustomEvent).detail))
    layerOf(el).setAttribute('style', 'display: none')
    await new Promise((r) => setTimeout(r, 0))
    expect(events).toEqual([{ type: 'modified' }])
    expect(styleOf(el)).toContain('data:image/svg+xml')
  })

  it('自身属性更新不触发防篡改重建（无 oas-remove 风暴）', async () => {
    const el = mount({ text: 'x', repeat: '' })
    let count = 0
    el.addEventListener('oas-remove', () => count++)
    el.setAttribute('text', 'y')
    el.setAttribute('opacity', '0.5')
    el.setAttribute('rotate', '-10')
    await new Promise((r) => setTimeout(r, 0))
    expect(count).toBe(0)
  })

  it('tamper-proof="false" 关闭防篡改：移除后不重建', async () => {
    const el = mount({ text: 'x', repeat: '', 'tamper-proof': 'false' })
    layerOf(el).remove()
    await new Promise((r) => setTimeout(r, 0))
    expect(layerOf(el)).toBeNull()
  })

  it('tamper-proof 在断开重连后仍生效', async () => {
    const el = mount({ text: 'x', repeat: '' })
    el.remove()
    document.body.appendChild(el)
    layerOf(el).remove()
    await new Promise((r) => setTimeout(r, 0))
    expect(el.shadowRoot!.querySelectorAll('[part="watermark"]').length).toBe(1)
  })

  it('movable：拖拽更新 offset 属性（默认 offset=gap/2 起步）', async () => {
    const el = mount({ text: 'x', repeat: '', movable: '' })
    expect(styleOf(el)).toContain('pointer-events: auto')
    const layer = layerOf(el)
    layer.dispatchEvent(new PointerEvent('pointerdown', { clientX: 100, clientY: 100, bubbles: true, button: 0 }))
    document.dispatchEvent(new PointerEvent('pointermove', { clientX: 140, clientY: 130 }))
    await new Promise((r) => setTimeout(r, 0))
    // 起步 offset = 自适应 tile（约 99×72）/ 2 = [49.5,36]，+ 位移 (40,30) → [90,66]
    expect(el.getAttribute('offset')).toBe('[90,66]')
    expect(styleOf(el)).toContain('background-position: 90px 66px')
    document.dispatchEvent(new PointerEvent('pointerup', { clientX: 140, clientY: 130 }))
    await new Promise((r) => setTimeout(r, 0))
    // 松手后不再跟随
    document.dispatchEvent(new PointerEvent('pointermove', { clientX: 300, clientY: 300 }))
    await new Promise((r) => setTimeout(r, 0))
    expect(el.getAttribute('offset')).toBe('[90,66]')
  })

  it('非 movable 时水印层 pointer-events 为 none（不拦截交互）', () => {
    const el = mount({ text: 'x', repeat: '' })
    expect(styleOf(el)).toContain('pointer-events: none')
  })

  // —— canvas 引擎（任务①）：特性检测回退 / grayscale / 缓存约定 ——
  // happy-dom 无 canvas 2d 上下文，组件须自动回退 SVG data-uri 路径（SSR 同此约定）

  it('canvasAvailable 在 happy-dom 为 false，文字水印回退 SVG data-uri', () => {
    expect(canvasAvailable()).toBe(false)
    const el = mount({ text: 'canvas 回退' })
    expect(styleOf(el)).toContain('data:image/svg+xml')
  })

  it('textTileCanvas 在环境无 2d 上下文时返回 null（SSR/测试环境优雅降级）', () => {
    expect(textTileCanvas('x')).toBeNull()
    expect(textTileCanvas('')).toBeNull()
  })

  describe('canvas tile 缓存键（文字与 DPR）', () => {
    let mock: ReturnType<typeof installCanvasMock>

    beforeEach(() => {
      mock = installCanvasMock(1)
    })

    afterEach(() => {
      mock.restore()
    })

    it('text 变化触发 canvas 重绘并更新背景，同参 update 命中缓存不重绘', () => {
      const el = mount({ text: '机密A', width: '120', height: '60' })
      const initialBg = layerOf(el).style.backgroundImage
      expect(initialBg).toContain('data:image/png;base64,MOCK_')
      expect(mock.tiles.at(-1)?.texts).toEqual(['机密A'])
      expect(mock.dataUrlCalls).toBe(1)

      // 同参重复 update：命中缓存，不重复重绘
      el.requestUpdate()
      expect(mock.dataUrlCalls).toBe(1)
      expect(layerOf(el).style.backgroundImage).toBe(initialBg)

      // 宽高/旋转/字号/颜色不变，仅改 text：必须重绘且背景更新
      el.setAttribute('text', '机密B')
      expect(mock.dataUrlCalls).toBe(2)
      expect(mock.tiles.at(-1)?.texts).toEqual(['机密B'])
      const updatedBg = layerOf(el).style.backgroundImage
      expect(updatedBg).not.toBe(initialBg)
      expect(updatedBg).toContain('data:image/png;base64,MOCK_')

      // 改回初始 text：再次重绘，背景与 机密B 不同
      el.setAttribute('text', '机密A')
      expect(mock.dataUrlCalls).toBe(3)
      expect(mock.tiles.at(-1)?.texts).toEqual(['机密A'])
      expect(layerOf(el).style.backgroundImage).not.toBe(updatedBg)

      el.requestUpdate()
      expect(mock.dataUrlCalls).toBe(3)
    })

    it('devicePixelRatio 从 1 变为 2 后触发 update：按新 DPR 重绘，canvas 尺寸翻倍', () => {
      const el = mount({ text: '高清', width: '120', height: '60' })
      const first = mock.tiles.at(-1)!
      expect(first.canvas.width).toBe(120)
      expect(first.canvas.height).toBe(60)
      expect(first.scales).toEqual([[1, 1]])
      expect(mock.dataUrlCalls).toBe(1)

      mock.setDpr(2)
      el.requestUpdate()

      expect(mock.dataUrlCalls).toBe(2)
      const second = mock.tiles.at(-1)!
      expect(second).not.toBe(first)
      expect(second.canvas.width).toBe(240)
      expect(second.canvas.height).toBe(120)
      expect(second.scales).toEqual([[2, 2]])
      expect(second.texts).toEqual(['高清'])
    })
  })

  it('grayscale 属性进 observedAttributes', () => {
    expect(OASWatermark.observedAttributes).toContain('grayscale')
    expect(OASWatermark.observedAttributes).toContain('fullscreen')
  })

  it('grayscale：无 canvas 环境回退为图层 CSS filter（不丢能力）', () => {
    const el = mount({ image: '/wm.png', grayscale: '' })
    expect(styleOf(el)).toContain('filter: grayscale(1)')
    const plain = mount({ image: '/wm.png' })
    expect(styleOf(plain)).not.toContain('grayscale')
  })

  it('grayscale 属性变化增量更新（不重建图层）', () => {
    const el = mount({ image: '/wm.png' })
    const layer = layerOf(el)
    el.setAttribute('grayscale', '')
    expect(layerOf(el)).toBe(layer)
    expect(styleOf(el)).toContain('filter: grayscale(1)')
  })

  // —— fullscreen 全屏水印（任务②）——

  it('fullscreen：shadow 样式表含 :host([fullscreen]) fixed 全屏规则', () => {
    const el = mount({ text: 'x', fullscreen: '' })
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toContain(':host([fullscreen])')
    expect(css).toContain('position: fixed')
    expect(css).toContain('inset: 0')
    expect(css).toContain('pointer-events: none')
  })

  it('fullscreen + z-index 属性：宿主内联 z-index 写入（覆盖默认高层）', () => {
    const el = mount({ text: 'x', fullscreen: '', 'z-index': '999' })
    expect(el.style.zIndex).toBe('999')
  })

  it('fullscreen 缺省不写宿主 z-index（CSS 变量默认最高层兜底）', () => {
    const el = mount({ text: 'x', fullscreen: '' })
    expect(el.style.zIndex).toBe('')
  })

  it('非 fullscreen 不写宿主 z-index（容器模式宿主样式零干扰）', () => {
    const el = mount({ text: 'x', 'z-index': '10' })
    expect(el.style.zIndex).toBe('')
    expect(layerOf(el).style.zIndex).toBe('10')
  })

  it('fullscreen 关闭后清除宿主内联 z-index', () => {
    const el = mount({ text: 'x', fullscreen: '', 'z-index': '999' })
    expect(el.style.zIndex).toBe('999')
    el.removeAttribute('fullscreen')
    expect(el.style.zIndex).toBe('')
  })
})
