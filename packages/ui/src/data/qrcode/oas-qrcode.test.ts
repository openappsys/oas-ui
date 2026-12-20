import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setLocale } from '@oas-ui/i18n'
import en from '@oas-ui/i18n/en'
import '@oas-ui/i18n'
import { OASQRCode } from './index.js'
import { readShadowStyleText } from '@oas-ui/core/styles'

function mount(attrs: Record<string, string> = {}): OASQRCode {
  const el = new OASQRCode()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  document.body.appendChild(el)
  return el
}

function svgOf(el: OASQRCode): SVGSVGElement {
  return el.shadowRoot!.querySelector('svg')!
}

function wrapperOf(el: OASQRCode): HTMLElement {
  return el.shadowRoot!.querySelector('[part="wrapper"]')!
}

describe('OASQRCode', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('渲染 SVG，viewBox 与版本匹配（含默认静区 margin=4），含 path 图形', () => {
    const el = mount({ value: 'HELLO WORLD' })
    const svg = svgOf(el)
    // v1 矩阵 21 + 静区 2×4 = 29
    expect(svg.getAttribute('viewBox')).toBe('0 0 29 29')
    expect(svg.getAttribute('width')).toBe('128')
    expect(svg.getAttribute('height')).toBe('128')
    expect(svg.querySelectorAll('path').length).toBe(2)
  })

  it('size 属性控制宽高', () => {
    const el = mount({ value: 'hi', size: '200' })
    const svg = svgOf(el)
    expect(svg.getAttribute('width')).toBe('200')
    expect(svg.getAttribute('height')).toBe('200')
  })

  it('空 value 显示空态提示，不渲染二维码', () => {
    const el = mount({})
    const empty = el.shadowRoot!.querySelector('[part="empty"]')!
    expect(empty.hasAttribute('hidden')).toBe(false)
    expect(empty.textContent).toContain('暂无内容')
    expect(svgOf(el).hasAttribute('hidden')).toBe(true)
  })

  it('超长 value 显示超长提示', () => {
    const el = mount({ value: 'x'.repeat(2954) })
    const err = el.shadowRoot!.querySelector('[part="error"]')!
    expect(err.hasAttribute('hidden')).toBe(false)
    expect(err.textContent).toContain('内容过长')
    expect(svgOf(el).hasAttribute('hidden')).toBe(true)
  })

  it('error-correction 四级别真实实现：同值不同级别渲染产物两两不同（不再静默归一）', () => {
    const paths = new Set<string>()
    for (const ec of ['l', 'm', 'q', 'h']) {
      const el = mount({ value: 'HELLO WORLD', 'error-correction': ec })
      const svg = svgOf(el)
      expect(svg.querySelectorAll('path').length).toBe(2)
      paths.add(svg.querySelector('path')!.getAttribute('d')!)
      el.remove()
    }
    // L/M/Q 同版本但 ECC/格式信息不同；H 升入 v2（viewBox 更大）——至少 3 种不同产物
    expect(paths.size).toBeGreaterThanOrEqual(3)
  })

  it('error-correction="h" 时版本自动升高（HELLO WORLD → v2，viewBox 33）', () => {
    const el = mount({ value: 'HELLO WORLD', 'error-correction': 'h' })
    expect(svgOf(el).getAttribute('viewBox')).toBe('0 0 33 33')
  })

  it('aria-label 默认走 i18n，组件 aria-label 属性优先（挂在图形元素上）', () => {
    const el = mount({ value: 'hi' })
    expect(svgOf(el).getAttribute('aria-label')).toBe('二维码')
    el.setAttribute('aria-label', '商品链接二维码')
    expect(svgOf(el).getAttribute('aria-label')).toBe('商品链接二维码')
  })

  it('role="img" 挂在图形元素上，容器保持普通容器（避免与内部刷新按钮嵌套交互）', () => {
    const el = mount({ value: 'hi' })
    expect(svgOf(el).getAttribute('role')).toBe('img')
    expect(wrapperOf(el).getAttribute('role')).toBeNull()
  })

  it('locale：空态文案随 setLocale 切换', () => {
    const el = mount({})
    setLocale(en)
    expect(el.shadowRoot!.querySelector('[part="empty"]')!.textContent).toContain('No content')
    setLocale('zh-CN')
    expect(el.shadowRoot!.querySelector('[part="empty"]')!.textContent).toContain('暂无内容')
  })

  it('value 变化增量更新（不重建 svg 节点）', () => {
    const el = mount({ value: 'a' })
    const svg = svgOf(el)
    el.setAttribute('value', 'bbbbbbbbbb')
    expect(svgOf(el)).toBe(svg)
    expect(svg.querySelectorAll('path').length).toBe(2)
  })

  describe('背景/前景/静区（dark 可扫性修复）', () => {
    it('默认背景固定白（var 通道含 #ffffff fallback），不随主题色漂移', () => {
      const el = mount({ value: 'hi' })
      const rect = svgOf(el).querySelector('rect')!
      expect(rect.getAttribute('fill')).toBe('var(--oas-qrcode-bg, #ffffff)')
    })

    it('bg-color 属性覆盖背景', () => {
      const el = mount({ value: 'hi', 'bg-color': '#f5f5f5' })
      expect(svgOf(el).querySelector('rect')!.getAttribute('fill')).toBe('#f5f5f5')
    })

    it('color 属性控制前景：CSS 色值直注 / 预设名走 var(--oas-preset-*)', () => {
      const plain = mount({ value: 'hi', color: '#123456' })
      expect(svgOf(plain).querySelector('path')!.getAttribute('fill')).toBe('#123456')
      plain.remove()
      const preset = mount({ value: 'hi', color: 'blue' })
      expect(svgOf(preset).querySelector('path')!.getAttribute('fill')).toBe('var(--oas-preset-blue)')
      preset.remove()
      // 缺省固定深色（dark 可扫性：与固定白静区配套，currentColor 在 dark 下是浅色不可扫）
      const dft = mount({ value: 'hi' })
      expect(svgOf(dft).querySelector('path')!.getAttribute('fill')).toBe('var(--oas-qrcode-color, #18181b)')
    })

    it('margin 静区：默认 4 模块（定位图形与数据区整体偏移）；margin=0 贴边', () => {
      const el = mount({ value: 'hi' })
      const paths = [...el.shadowRoot!.querySelectorAll('path')]
      // 定位图形路径起点 = margin（默认 4）——静区不被码点侵占
      expect(paths.some((p) => /^M4 4/.test(p.getAttribute('d') ?? ''))).toBe(true)
      // 数据区（无 fill-rule 的那条）：所有起点 x ≥ margin（形状化后定位区已单独绘制）
      const data = paths.find((p) => p.getAttribute('fill-rule') == null)!
      const xs = [...(data.getAttribute('d') ?? '').matchAll(/M(\d+)/g)].map((m) => Number(m[1]))
      expect(Math.min(...xs)).toBeGreaterThanOrEqual(4)
      el.remove()
      const noMargin = mount({ value: 'hi', margin: '0' })
      // margin=0：定位图形从 (0,0) 起，贴边无静区
      const finder0 = [...noMargin.shadowRoot!.querySelectorAll('path')].find((p) => p.getAttribute('fill-rule'))!
      expect(finder0.getAttribute('d')).toMatch(/^M0 0/)
      expect(svgOf(noMargin).getAttribute('viewBox')).toBe('0 0 21 21')
    })
  })

  describe('中心 logo（icon + icon-size）', () => {
    it('icon 属性在 SVG 内嵌 <image> + 底色托，居中于矩阵', () => {
      const el = mount({ value: 'hi', icon: 'https://oas-ui.dev/logo.png' })
      const svg = svgOf(el)
      const image = svg.querySelector('image')!
      expect(image.getAttribute('href')).toBe('https://oas-ui.dev/logo.png')
      // 默认 icon-size = size/5 = 128/5 ≈ 26 → 以 viewBox 模块计（v1 总 29 模块）
      const w = Number(image.getAttribute('width'))
      expect(w).toBeCloseTo(5.89, 2) // size/5 = 25.6px → 29 模块 viewBox 下 5.89 模块
      expect(w).toBeLessThan(29 / 2)
    })

    it('icon-size 属性控制嵌入尺寸并收敛上限（≤ size/2）', () => {
      const el = mount({
        value: 'hi',
        icon: 'https://oas-ui.dev/logo.png',
        'icon-size': '999',
      })
      const image = svgOf(el).querySelector('image')!
      expect(Number(image.getAttribute('width'))).toBeLessThanOrEqual(29 / 2)
    })

    it('icon URL 转义：引号不破坏模板（属性序列化后仍可读回原值）', () => {
      const el = mount({ value: 'hi', icon: 'https://x.dev/a.png?b="1"&c=2' })
      const html = svgOf(el).innerHTML
      expect(html).not.toContain('?b="1"')
      expect(html).toContain('&quot;')
      expect(svgOf(el).querySelector('image')!.getAttribute('href')).toBe('https://x.dev/a.png?b="1"&c=2')
    })
  })

  describe('状态机（status + oas-refresh + slot="status"）', () => {
    it('status="active"（缺省）不显示覆盖层', () => {
      const el = mount({ value: 'hi' })
      expect(el.shadowRoot!.querySelector('[part="overlay"]')!.hasAttribute('hidden')).toBe(true)
    })

    it('status="expired"：覆盖层显示「已过期」+ 刷新按钮，点击派发 oas-refresh', () => {
      const el = mount({ value: 'hi', status: 'expired' })
      const overlay = el.shadowRoot!.querySelector<HTMLElement>('[part="overlay"]')!
      expect(overlay.hasAttribute('hidden')).toBe(false)
      expect(overlay.querySelector('[part="overlay-text"]')!.textContent).toContain('已过期')
      const refresh = overlay.querySelector<HTMLButtonElement>('[part="refresh"]')!
      expect(refresh.hidden).toBe(false)
      let fired = 0
      el.addEventListener('oas-refresh', () => fired++)
      refresh.click()
      expect(fired).toBe(1)
    })

    it('status="loading"：spinner 可见 + aria-busy，无刷新按钮', () => {
      const el = mount({ value: 'hi', status: 'loading' })
      const overlay = el.shadowRoot!.querySelector('[part="overlay"]')!
      expect(overlay.querySelector('[part="spinner"]')!.hasAttribute('hidden')).toBe(false)
      expect(overlay.querySelector<HTMLButtonElement>('[part="refresh"]')!.hidden).toBe(true)
      expect(wrapperOf(el).getAttribute('aria-busy')).toBe('true')
    })

    it('status="scanned"：只读文案，无 spinner/刷新按钮', () => {
      const el = mount({ value: 'hi', status: 'scanned' })
      const overlay = el.shadowRoot!.querySelector('[part="overlay"]')!
      expect(overlay.querySelector('[part="overlay-text"]')!.textContent).toContain('已扫描')
      expect(overlay.querySelector('[part="spinner"]')!.hasAttribute('hidden')).toBe(true)
      expect(overlay.querySelector<HTMLButtonElement>('[part="refresh"]')!.hidden).toBe(true)
    })

    it('状态切换增量同步（expired → active 覆盖层隐藏）', () => {
      const el = mount({ value: 'hi', status: 'expired' })
      expect(el.shadowRoot!.querySelector('[part="overlay"]')!.hasAttribute('hidden')).toBe(false)
      el.setAttribute('status', 'active')
      expect(el.shadowRoot!.querySelector('[part="overlay"]')!.hasAttribute('hidden')).toBe(true)
    })

    it('template[slot="status"] 克隆覆盖默认状态内容', () => {
      const el = mount({ value: 'hi', status: 'expired' })
      const tpl = document.createElement('template')
      tpl.setAttribute('slot', 'status')
      tpl.innerHTML = '<span class="custom-status">自定义过期</span>'
      el.appendChild(tpl)
      el.setAttribute('status', 'loading')
      const overlay = el.shadowRoot!.querySelector('[part="overlay"]')!
      expect(overlay.querySelector('.custom-status')!.textContent).toBe('自定义过期')
      // 默认形态隐藏
      expect(overlay.querySelector<HTMLElement>('[part="status-default"]')!.hidden).toBe(true)
    })
  })

  describe('download()（离屏 rasterize）', () => {
    it('生成独立 SVG 串：显式白底/前景/静区，无 currentColor 残留', () => {
      const el = mount({ value: 'https://oas-ui.dev' })
      const url = (
        el as unknown as { buildSvgDataUrl: (s: number, m: Uint8Array, k: number) => string }
      ).buildSvgDataUrl(21, new Uint8Array(21 * 21), 4)
      const svg = decodeURIComponent(url.replace('data:image/svg+xml;charset=utf-8,', ''))
      expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"')
      expect(svg).toContain('fill="#ffffff"')
      expect(svg).not.toContain('currentColor')
      expect(url.startsWith('data:image/svg+xml')).toBe(true)
    })

    it('download() 在无 canvas 环境下安全返回（不抛、不悬挂）', async () => {
      // happy-dom 的 Image 不触发 onload：用桩立即回调，canvas getContext 返回 null 时早退
      vi.stubGlobal(
        'Image',
        class {
          onload: (() => void) | null = null
          onerror: (() => void) | null = null
          set src(_v: string) {
            this.onload?.()
          }
        },
      )
      const el = mount({ value: 'hi' })
      await expect(el.download()).resolves.toBeUndefined()
      vi.unstubAllGlobals()
    })
  })
})

describe('OASQRCode 形状化 / 渐变 / 挖空（美化维度）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  const VALUE = 'https://oas-ui.dev'

  it('新属性进入 observedAttributes（属性变化可触发重渲染）', () => {
    for (const a of ['dot-shape', 'corner-shape', 'gradient', 'gradient-angle', 'icon-hide-dots']) {
      expect(OASQRCode.observedAttributes).toContain(a)
    }
  })

  it('dot-shape=dots：pattern 平铺圆点原型 + 合并路径填充，无 <use>（体积回落 square 量级）', () => {
    const svg = svgOf(mount({ value: VALUE, 'dot-shape': 'dots' }))
    const pattern = svg.querySelector('defs pattern#oas-qr-pat')!
    expect(pattern.querySelectorAll('circle').length).toBe(1)
    // 数据区 = 合并路径（run-length）+ pattern 填充；定位图形仍是独立 path（共 2 条）
    const paths = [...svg.querySelectorAll('path')]
    expect(paths).toHaveLength(2)
    const data = paths.find((p) => p.getAttribute('fill') === 'url(#oas-qr-pat)')!
    expect(data.getAttribute('shape-rendering')).toBeNull()
    expect(svg.querySelectorAll('use')).toHaveLength(0)
  })

  it('dot-shape=rounded：pattern 原型为圆角方块', () => {
    const rect = svgOf(mount({ value: VALUE, 'dot-shape': 'rounded' })).querySelector('defs pattern#oas-qr-pat rect')
    expect(rect!.getAttribute('rx')).toBe('0.35')
  })

  it('dot-shape 非法值静默回落 square（无 pattern、走合并路径）', () => {
    const svg = svgOf(mount({ value: VALUE, 'dot-shape': 'triangle' }))
    expect(svg.querySelector('defs pattern#oas-qr-pat')).toBeNull()
    expect(svg.querySelectorAll('path[shape-rendering="crispEdges"]').length).toBe(2)
  })

  it('体积回归守卫：dots 总量 < square × 1.5（逐模块 <use> 时代约为 5 倍）', () => {
    const value = 'x'.repeat(200)
    const dots = svgOf(mount({ value, 'dot-shape': 'dots' }))
    const square = svgOf(mount({ value }))
    expect(dots.innerHTML.length).toBeLessThan(square.innerHTML.length * 1.5)
  })

  it('渐变 + 形状化：gradient 转 userSpaceOnUse 跨整码映射，pattern 原型直接引用渐变', () => {
    const svg = svgOf(mount({ value: VALUE, 'dot-shape': 'dots', gradient: '["#0b6cff","#7c3aed"]' }))
    const grad = svg.querySelector('defs linearGradient#oas-qr-grad')!
    expect(grad.getAttribute('gradientUnits')).toBe('userSpaceOnUse')
    expect(svg.querySelectorAll('defs pattern#oas-qr-pat circle[fill="url(#oas-qr-grad)"]').length).toBe(1)
    expect(svg.querySelectorAll('path[fill="url(#oas-qr-pat)"]').length).toBe(1)
  })

  it('渐变 + square（缺省形状）：保持 objectBoundingBox（缺省路径渲染零变化）', () => {
    const svg = svgOf(mount({ value: VALUE, gradient: '["#0b6cff","#7c3aed"]' }))
    const grad = svg.querySelector('defs linearGradient#oas-qr-grad')!
    expect(grad.getAttribute('gradientUnits')).toBeNull()
    expect(svg.querySelectorAll('path[fill="url(#oas-qr-grad)"]').length).toBe(2)
  })

  it('corner-shape=rounded：定位图形路径带弧线', () => {
    const paths = [...svgOf(mount({ value: VALUE, 'corner-shape': 'rounded' })).querySelectorAll('path')]
    expect(paths.some((p) => /a\d/.test(p.getAttribute('d') ?? ''))).toBe(true)
  })

  it('gradient 生效时覆盖 color：defs 出 linearGradient，模块填充引用它', () => {
    const svg = svgOf(mount({ value: VALUE, gradient: '["#0b6cff","#7c3aed"]', color: '#ff0000' }))
    expect(svg.querySelectorAll('defs linearGradient#oas-qr-grad').length).toBe(1)
    expect(svg.querySelectorAll('path[fill="url(#oas-qr-grad)"]').length).toBe(2)
    expect(svg.querySelector('path[fill="#ff0000"]')).toBeNull()
  })

  it('gradient 非法值（非 JSON / 单色 / 非数组）回落 color', () => {
    for (const bad of ['not-json', '["#fff"]', '{"a":1}', '[]']) {
      const svg = svgOf(mount({ value: VALUE, gradient: bad, color: '#ff0000' }))
      expect(svg.querySelector('defs linearGradient')).toBeNull()
      expect(svg.querySelectorAll('path[fill="#ff0000"]').length).toBe(2)
    }
  })

  it('icon-hide-dots：中心覆盖区点阵被挖空（合并路径 run 被切断，覆盖格数减少）', () => {
    const withIcon = { value: VALUE, icon: 'https://example.com/logo.png', 'dot-shape': 'dots' }
    const covered = (el: OASQRCode): number => {
      const data = [...svgOf(el).querySelectorAll('path')].find((p) => p.getAttribute('fill') === 'url(#oas-qr-pat)')!
      let n = 0
      for (const m of (data.getAttribute('d') ?? '').matchAll(
        /M(\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)h(\d+(?:\.\d+)?)v1h-/g,
      ))
        n += Number(m[3])
      return n
    }
    const plain = mount({ ...withIcon })
    const hidden = mount({ ...withIcon, 'icon-hide-dots': '' })
    expect(covered(hidden)).toBeLessThan(covered(plain))
  })

  it('download 独立 SVG（dots）：concrete 色直注 pattern，无 currentColor 残留', () => {
    const el = mount({ value: VALUE, 'dot-shape': 'dots', color: '#123456' })
    const url = (el as unknown as { buildSvgDataUrl: (s: number, m: Uint8Array, k: number) => string }).buildSvgDataUrl(
      21,
      new Uint8Array(21 * 21),
      4,
    )
    const svg = decodeURIComponent(url.replace('data:image/svg+xml;charset=utf-8,', ''))
    expect(svg).toContain('<pattern')
    expect(svg).toContain('fill="#123456"')
    expect(svg).not.toContain('currentColor')
  })
})

// ===== 属性-方法撞名回归（observedAttributes 的 camelCase 与原型方法同名） =====
//
// 机制：宿主框架按 camelCase 做 property 桥接或用户 JS 写 `el.xxx = ...` 会在实例上
// 建自有属性遮蔽原型同名方法，组件内部 `this.xxx()` 随后抛 TypeError。
// 私有方法已改名（gradientAngle → gradientAngleValue / bgColor → bgColorValue）。
describe('OASQRCode 属性-方法撞名回归', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('property 写入 gradientAngle / bgColor 后重渲染路径不抛错', () => {
    const el = mount({ value: 'hi', gradient: '["#111111","#222222"]' })
    const rec = el as unknown as Record<string, unknown>
    rec.gradientAngle = 0
    rec.bgColor = '#000'
    expect(() => {
      el.setAttribute('gradient-angle', '90')
      el.setAttribute('bg-color', '#f5f5f5')
    }).not.toThrow()
    expect(svgOf(el).querySelectorAll('defs linearGradient#oas-qr-grad').length).toBe(1)
    expect(svgOf(el).querySelector('rect')!.getAttribute('fill')).toBe('#f5f5f5')
  })
})

/** 提取全部 @media (prefers-reduced-motion: reduce) 块（花括号计数，支持嵌套规则） */
function collectReducedMotionBlocks(css: string): string[] {
  const blocks: string[] = []
  let idx = css.indexOf('@media (prefers-reduced-motion: reduce)')
  while (idx !== -1) {
    const open = css.indexOf('{', idx)
    let depth = 0
    let end = -1
    for (let i = open; i < css.length; i++) {
      if (css[i] === '{') depth++
      else if (css[i] === '}') {
        depth--
        if (depth === 0) {
          end = i + 1
          break
        }
      }
    }
    if (end === -1) break
    blocks.push(css.slice(idx, end))
    idx = css.indexOf('@media (prefers-reduced-motion: reduce)', end)
  }
  return blocks
}

describe('OASQRCode prefers-reduced-motion 降级', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('reduce 下 loading 转圈停用（静态圆环 + 文本仍表达状态）', () => {
    const el = mount({ value: 'https://example.com', status: 'loading' })
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toContain('@keyframes oas-qrcode-spin')
    expect(css).toMatch(/\.spinner\s*\{[^}]*animation:\s*oas-qrcode-spin/)
    const blocks = collectReducedMotionBlocks(css)
    expect(blocks.length, '存在 prefers-reduced-motion: reduce 降级块').toBeGreaterThanOrEqual(1)
    const joined = blocks.join('\n')
    expect(joined).toContain('.spinner')
    expect(joined).toMatch(/animation:\s*none/)
  })
})
