import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { OASSpace } from './index.js'

import { readShadowStyleText } from '@oas-ui/core/styles'
function mount(attrs: Record<string, string> = {}): OASSpace {
  const el = new OASSpace()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  document.body.appendChild(el)
  return el
}

/** 客户端断点规则所在实例 sheet（adoptedStyleSheets 末尾）文本 */
function bpCss(el: OASSpace): string {
  return readShadowStyleText(el.shadowRoot!, -1)
}

function mountWith(attrs: Record<string, string>, html: string): OASSpace {
  const el = new OASSpace()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  el.innerHTML = html
  document.body.appendChild(el)
  return el
}

/** 尺寸桩：happy-dom 不布局，getBoundingClientRect 恒 0；容器口径判定需注入自身宽度 */
function stubWidth(el: Element, width: number): void {
  el.getBoundingClientRect = () =>
    ({
      width,
      height: 0,
      top: 0,
      left: 0,
      right: width,
      bottom: 0,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }) as DOMRect
}

/** ResizeObserver 替身：收集回调，手动 fire 模拟自身宽度变化 */
function stubResizeObserver(): { fire: () => void } {
  const callbacks: Array<{ cb: () => void; disconnected: boolean }> = []
  class FakeResizeObserver {
    private record: { cb: () => void; disconnected: boolean }
    constructor(cb: () => void) {
      this.record = { cb, disconnected: false }
      callbacks.push(this.record)
    }
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {
      this.record.disconnected = true
    }
  }
  vi.stubGlobal('ResizeObserver', FakeResizeObserver)
  return {
    fire: () => {
      for (const inst of callbacks) if (!inst.disconnected) inst.cb()
    },
  }
}

describe('OASSpace', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
    vi.unstubAllGlobals()
  })

  it('默认水平等距布局：flex-row + medium 间距', async () => {
    const el = mount()
    await Promise.resolve()
    expect(el.style.flexDirection).toBe('row')
    expect(el.style.columnGap).toBe('var(--oas-space-3)')
    expect(el.style.rowGap).toBe('var(--oas-space-3)')
  })

  it('direction=vertical 切换为列布局', () => {
    const el = mount({ direction: 'vertical' })
    expect(el.style.flexDirection).toBe('column')
  })

  it('size 支持 token 名与数字像素', () => {
    const small = mount({ size: 'small' })
    expect(small.style.columnGap).toBe('var(--oas-space-2)')
    small.remove()
    const large = mount({ size: 'large' })
    expect(large.style.columnGap).toBe('var(--oas-space-5)')
    large.remove()
    const num = mount({ size: '16' })
    expect(num.style.columnGap).toBe('16px')
  })

  it('size 五档：xs=space-1/small=space-2/medium=space-3/large=space-5/xl=space-6', () => {
    const map: Array<[string, string]> = [
      ['xs', 'var(--oas-space-1)'],
      ['small', 'var(--oas-space-2)'],
      ['medium', 'var(--oas-space-3)'],
      ['large', 'var(--oas-space-5)'],
      ['xl', 'var(--oas-space-6)'],
    ]
    for (const [size, gap] of map) {
      const el = mount({ size })
      expect(el.style.columnGap, `size=${size}`).toBe(gap)
      el.remove()
    }
  })

  it('size 非法值回落 medium 且 dev 下 console.warn 一次', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const el = mount({ size: 'huge' })
    expect(el.style.columnGap).toBe('var(--oas-space-3)')
    el.setAttribute('size', 'huge')
    expect(warn).toHaveBeenCalledTimes(1)
    warn.mockRestore()
    el.remove()
  })

  it('wrap 控制 flex-wrap', () => {
    const el = mount({ wrap: '' })
    expect(el.style.flexWrap).toBe('wrap')
  })

  it('align 控制 align-items', () => {
    const el = mount({ align: 'center' })
    expect(el.style.alignItems).toBe('center')
  })

  it('属性变化增量更新：改 direction/size 即时生效', () => {
    const el = mount()
    el.setAttribute('direction', 'vertical')
    el.setAttribute('size', 'large')
    expect(el.style.flexDirection).toBe('column')
    expect(el.style.columnGap).toBe('var(--oas-space-5)')
  })

  // ===== v2.0 能力补齐：separator / justify / reverse / size 数组 / fill =====

  it('separator：字符串在相邻子项间注入分隔符', () => {
    const el = mountWith({ separator: '|' }, '<button>一</button><button>二</button><button>三</button>')
    const seps = el.querySelectorAll<HTMLElement>(':scope > .oas-space-separator')
    expect(seps.length).toBe(2)
    expect(seps[0]!.textContent).toBe('|')
    expect(seps[1]!.textContent).toBe('|')
    expect(seps[0]!.getAttribute('aria-hidden')).toBe('true')
  })

  it('separator：重复 update 幂等，不产生重复分隔符', () => {
    const el = mountWith({ separator: '|' }, '<button>一</button><button>二</button>')
    expect(el.querySelectorAll(':scope > .oas-space-separator').length).toBe(1)
    // 同值再触发 update：分隔符数量不变
    el.setAttribute('separator', '|')
    expect(el.querySelectorAll(':scope > .oas-space-separator').length).toBe(1)
    // 改值同步更新内容
    el.setAttribute('separator', '/')
    const sep = el.querySelector<HTMLElement>(':scope > .oas-space-separator')
    expect(sep!.textContent).toBe('/')
    expect(el.querySelectorAll(':scope > .oas-space-separator').length).toBe(1)
    // 移除 separator：分隔符全部清理
    el.removeAttribute('separator')
    expect(el.querySelectorAll(':scope > .oas-space-separator').length).toBe(0)
  })

  it('separator：slot="separator" 自定义分隔优先于字符串', () => {
    const el = mountWith({ separator: '|' }, '<button>一</button><span slot="separator">·</span><button>二</button>')
    // 自定义分隔采纳：不注入字符串 span
    expect(el.querySelectorAll<HTMLElement>(':scope > [data-oas-space-sep]').length).toBe(0)
    // slot 元素去除 slot 属性并标记为分隔元素（留在原位参与布局）
    const custom = el.querySelector<HTMLElement>(':scope > span')
    expect(custom!.textContent).toBe('·')
    expect(custom!.hasAttribute('slot')).toBe(false)
    expect(custom!.classList.contains('oas-space-separator')).toBe(true)
  })

  it('justify 控制 justify-content（六值映射）', () => {
    const map: Array<[string, string]> = [
      ['start', 'flex-start'],
      ['center', 'center'],
      ['end', 'flex-end'],
      ['space-between', 'space-between'],
      ['space-around', 'space-around'],
      ['space-evenly', 'space-evenly'],
    ]
    for (const [v, expected] of map) {
      const el = mount({ justify: v })
      expect(el.style.justifyContent, `justify=${v}`).toBe(expected)
      el.remove()
    }
  })

  it('justify 缺省不设 justify-content', () => {
    const el = mount()
    expect(el.style.justifyContent).toBe('')
  })

  it('reverse 反向排列：horizontal→row-reverse / vertical→column-reverse', () => {
    const el = mount({ reverse: '' })
    expect(el.style.flexDirection).toBe('row-reverse')
    el.setAttribute('direction', 'vertical')
    expect(el.style.flexDirection).toBe('column-reverse')
    el.removeAttribute('reverse')
    expect(el.style.flexDirection).toBe('column')
  })

  it('size 数组：逗号分隔分别控制横向/纵向间距', () => {
    const el = mount({ size: '8,16' })
    expect(el.style.columnGap).toBe('8px')
    expect(el.style.rowGap).toBe('16px')
    el.remove()
    // 单值：两轴同值
    const single = mount({ size: 'small' })
    expect(single.style.columnGap).toBe('var(--oas-space-2)')
    expect(single.style.rowGap).toBe('var(--oas-space-2)')
  })

  it('fill：子项等分填满容器（flex: 1 等价物）', () => {
    const el = mountWith({ fill: '' }, '<span>一</span><span>二</span>')
    const items = el.querySelectorAll<HTMLElement>(':scope > span')
    expect(items[0]!.style.flex).toBe('1 1 0%')
    expect(items[1]!.style.flex).toBe('1 1 0%')
  })

  it('fill-ratio：子项按比例分配（100 为 1 份）', () => {
    const el = mountWith(
      { fill: '' },
      '<span>一</span><span fill-ratio="200">二</span><span fill-ratio="300">三</span>',
    )
    const items = el.querySelectorAll<HTMLElement>(':scope > span')
    expect(items[0]!.style.flex).toBe('1 1 0%')
    expect(items[1]!.style.flex).toBe('2 1 0%')
    expect(items[2]!.style.flex).toBe('3 1 0%')
  })

  it('fill 移除后清掉子项 flex；分隔符子项不受 fill 影响', () => {
    const el = mountWith({ fill: '', separator: '|' }, '<span>一</span><span>二</span>')
    const sep = el.querySelector<HTMLElement>(':scope > .oas-space-separator')
    expect(sep!.textContent).toBe('|')
    expect(sep!.style.flex).toBe('')
    const items = el.querySelectorAll<HTMLElement>(':scope > span:not(.oas-space-separator)')
    expect(items[0]!.style.flex).toBe('1 1 0%')
    el.removeAttribute('fill')
    expect(items[0]!.style.flex).toBe('')
  })

  // ===== v2.0 能力补齐：响应式断点（direction/size 断点简写） =====

  it('direction 断点简写：var() 兜底基础值 + 生成 @media 规则', () => {
    const el = mount({ direction: 'column md:row' })
    expect(el.style.flexDirection).toBe('var(--oas-space-direction, column)')
    const css = bpCss(el)
    expect(css).toContain('@media (min-width: 768px) { :host { --oas-space-direction: row } }')
  })

  it('size 断点简写：多断点生成对应 min-width 规则（变量名与值正确）', () => {
    const el = mount({ size: 'small md:large xl:xl' })
    expect(el.style.columnGap).toBe('var(--oas-space-column-gap, var(--oas-space-2))')
    expect(el.style.rowGap).toBe('var(--oas-space-row-gap, var(--oas-space-2))')
    const css = bpCss(el)
    expect(css).toContain(
      '@media (min-width: 768px) { :host { --oas-space-column-gap: var(--oas-space-5); --oas-space-row-gap: var(--oas-space-5) } }',
    )
    expect(css).toContain(
      '@media (min-width: 1280px) { :host { --oas-space-column-gap: var(--oas-space-6); --oas-space-row-gap: var(--oas-space-6) } }',
    )
  })

  it('断点简写与 reverse 组合：断点值同样应用 reverse', () => {
    const el = mount({ direction: 'column md:row', reverse: '' })
    expect(el.style.flexDirection).toBe('var(--oas-space-direction, column-reverse)')
    const css = bpCss(el)
    expect(css).toContain('--oas-space-direction: row-reverse')
  })

  it('size 断点值支持逗号 pair：横向/纵向分别切换', () => {
    const el = mount({ size: '8,16 md:24,48' })
    expect(el.style.columnGap).toBe('var(--oas-space-column-gap, 8px)')
    expect(el.style.rowGap).toBe('var(--oas-space-row-gap, 16px)')
    const css = bpCss(el)
    expect(css).toContain(
      '@media (min-width: 768px) { :host { --oas-space-column-gap: 24px; --oas-space-row-gap: 48px } }',
    )
  })

  it('无断点纯值不生成 @media 规则（保持原内联直写）；移除断点后规则清空', () => {
    const el = mount({ direction: 'vertical', size: 'large' })
    expect(el.style.flexDirection).toBe('column')
    expect(el.style.columnGap).toBe('var(--oas-space-5)')
    expect(bpCss(el)).toBe('')
    // 先带断点再移除：规则清空、回内联直写
    el.setAttribute('direction', 'column md:row')
    expect(bpCss(el)).toContain('@media (min-width: 768px)')
    el.setAttribute('direction', 'vertical')
    expect(el.style.flexDirection).toBe('column')
    expect(bpCss(el)).toBe('')
  })

  it('非法断点名：丢弃该断点 + dev 告警（同值去重）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const el = mount({ direction: 'column foo:row' })
    expect(el.style.flexDirection).toBe('var(--oas-space-direction, column)')
    const css = bpCss(el)
    expect(css).toBe('')
    el.setAttribute('direction', 'column foo:row')
    expect(warn).toHaveBeenCalledTimes(1)
    warn.mockRestore()
    el.remove()
  })

  it('非法断点值：回落基础值 + dev 告警', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const el = mount({ direction: 'column md:diagonal' })
    const css = bpCss(el)
    expect(css).toContain('@media (min-width: 768px) { :host { --oas-space-direction: column } }')
    expect(warn).toHaveBeenCalledTimes(1)
    warn.mockRestore()
    el.remove()
  })

  it('客户端动态断点走实例级 sheet：共享静态 sheet 在前、动态 sheet 在后，shadow 无 <style>', () => {
    const el = mount({ direction: 'column md:row', size: 'small md:large' })
    expect(el.shadowRoot!.querySelector('style')).toBeNull()
    const sheets = el.shadowRoot!.adoptedStyleSheets
    expect(sheets.length).toBe(2)
    expect(readShadowStyleText(el.shadowRoot!, 0)).toContain(':host')
    expect(readShadowStyleText(el.shadowRoot!, 1)).toContain('@media (min-width: 768px)')
    expect(readShadowStyleText(el.shadowRoot!, 1)).toContain('--oas-space-direction: row')
    const other = mount({ direction: 'row md:column' })
    expect(other.shadowRoot!.adoptedStyleSheets[0]).toBe(sheets[0])
    expect(other.shadowRoot!.adoptedStyleSheets[1]).not.toBe(sheets[1])
  })

  it('adoptedStyleSheets 赋值抛错时回退 <style data-oas-dynamic-style>', () => {
    const el = new OASSpace()
    el.setAttribute('direction', 'column md:row')
    Object.defineProperty(el.shadowRoot!, 'adoptedStyleSheets', {
      configurable: true,
      get: () => [],
      set: () => {
        throw new DOMException('cross realm', 'NotAllowedError')
      },
    })
    expect(() => document.body.appendChild(el)).not.toThrow()
    const style = el.shadowRoot!.querySelector('style[data-oas-space-breakpoints]')
    expect(style?.textContent).toContain('@media (min-width: 768px)')
  })

  it('SSR 快照含 @media 规则：shadow 样式与宿主 var() 兜底一并序列化', () => {
    ;(window as Window & { __OAS_SSR__?: boolean }).__OAS_SSR__ = true
    try {
      const el = mount({ direction: 'column md:row', size: 'small md:large' })
      // 序列化 shadow 内容（renderToString 对 shadowRoot.innerHTML 原样输出；
      // happy-dom 序列化带属性 style 为 `style data-oas-space-breakpoints=""`）
      const shadowHtml = el.shadowRoot!.innerHTML
      expect(shadowHtml).toContain('style data-oas-space-breakpoints')
      expect(shadowHtml).toContain('@media (min-width: 768px)')
      expect(shadowHtml).toContain('--oas-space-column-gap: var(--oas-space-5)')
      // 序列化宿主 style 属性（renderToString 遍历 el.attributes 输出）
      const styleAttr = el.getAttribute('style')!
      expect(styleAttr).toContain('flex-direction: var(--oas-space-direction, column)')
      expect(styleAttr).toContain('column-gap: var(--oas-space-column-gap, var(--oas-space-2))')
      expect(styleAttr).toContain('row-gap: var(--oas-space-row-gap, var(--oas-space-2))')
    } finally {
      delete (window as Window & { __OAS_SSR__?: boolean }).__OAS_SSR__
    }
  })

  it('RTL：dir=rtl 下间距走逻辑 gap（column-gap/row-gap 随 flex 主轴自动换向），无物理 margin', () => {
    const el = mount({ direction: 'row', dir: 'rtl' })
    // gap 经宿主内联 style 表达（column-gap/row-gap 通道），flex 行内轴 RTL 自动反转，组件无需级镜像
    expect(el.style.columnGap).not.toBe('')
    expect(el.style.rowGap).not.toBe('')
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toContain('display: inline-flex')
    expect(css).not.toMatch(/margin-left|margin-right|padding-left|padding-right/)
    expect(el.shadowRoot!.querySelectorAll('slot:not([name])').length).toBe(1)
  })

  // ===== 断点口径 opt-in（breakpoint-scope="container"）=====
  // 容器的响应式值写在宿主自身（flex-direction / gap 内联样式），@container 不能查询容器
  // 自身，故容器口径由 JS 观察自身宽度后判定（不挂 container-type：space 允许被宿主改成
  // inline-flex，尺寸包含会把行内盒压塌——见 /guide/responsive 的防塌缩三规）。
  it('容器口径：direction 按自身宽度命中（窄 → 基础值，宽 → 断点值）', () => {
    stubResizeObserver()
    const el = mount({ 'breakpoint-scope': 'container', direction: 'column md:row' })
    // 未布局（宽度 0）→ 基础值 column
    expect(el.style.flexDirection).toBe('var(--oas-space-direction, column)')
    expect(bpCss(el)).toBe('')
    stubWidth(el, 900)
    el.requestUpdate()
    expect(el.style.flexDirection).toBe('var(--oas-space-direction, row)')
  })

  it('容器口径：size 断点按自身宽度命中（含逗号 pair）', () => {
    stubResizeObserver()
    const el = mount({ 'breakpoint-scope': 'container', size: 'small md:24,48' })
    expect(el.style.columnGap).toBe('var(--oas-space-column-gap, var(--oas-space-2))')
    expect(el.style.rowGap).toBe('var(--oas-space-row-gap, var(--oas-space-2))')
    stubWidth(el, 800)
    el.requestUpdate()
    expect(el.style.columnGap).toBe('var(--oas-space-column-gap, 24px)')
    expect(el.style.rowGap).toBe('var(--oas-space-row-gap, 48px)')
    expect(bpCss(el)).toBe('')
  })

  it('容器口径：窄缩回时回落基础值（min-width 级联不残留）', () => {
    const ro = stubResizeObserver()
    const el = mount({ 'breakpoint-scope': 'container', direction: 'column md:row' })
    stubWidth(el, 900)
    el.requestUpdate()
    expect(el.style.flexDirection).toBe('var(--oas-space-direction, row)')
    // 自身宽度收窄 → 观察回调重跑 update → 回落基础值
    stubWidth(el, 320)
    ro.fire()
    expect(el.style.flexDirection).toBe('var(--oas-space-direction, column)')
  })

  it('容器口径：映射值不变时不重复写 DOM（自反馈减振）', () => {
    const ro = stubResizeObserver()
    const el = mount({ 'breakpoint-scope': 'container', direction: 'column md:row' })
    stubWidth(el, 900)
    el.requestUpdate()
    expect(el.style.flexDirection).toBe('var(--oas-space-direction, row)')
    const spy = vi.spyOn(el as unknown as { update: () => void }, 'update')
    // 同一断点区间内宽度变化：映射值不变 → 跳过 update（不重复写样式，不喂自反馈回路）
    stubWidth(el, 950)
    ro.fire()
    expect(spy, '映射值未变：跳过 update').not.toHaveBeenCalled()
    // 穿越断点：映射值变化 → 重跑 update 落新值
    stubWidth(el, 320)
    ro.fire()
    expect(spy).toHaveBeenCalledTimes(1)
    expect(el.style.flexDirection).toBe('var(--oas-space-direction, column)')
    spy.mockRestore()
  })

  it('容器口径 + reverse：断点值同样应用 reverse', () => {
    stubResizeObserver()
    const el = mount({ 'breakpoint-scope': 'container', direction: 'column md:row', reverse: '' })
    stubWidth(el, 800)
    el.requestUpdate()
    expect(el.style.flexDirection).toBe('var(--oas-space-direction, row-reverse)')
  })

  it('缺省视口口径不受自身宽度影响（零行为变化：仍生成 @media 规则）', () => {
    stubResizeObserver()
    const el = mount({ direction: 'column md:row' })
    stubWidth(el, 320)
    el.requestUpdate()
    expect(el.style.flexDirection).toBe('var(--oas-space-direction, column)')
    expect(bpCss(el)).toContain('@media (min-width: 768px) { :host { --oas-space-direction: row } }')
  })

  it('breakpoint-scope 非法值：dev 告警一次 + 回落视口口径', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const el = mount({ 'breakpoint-scope': 'page', direction: 'column md:row' })
    expect(bpCss(el)).toContain('@media (min-width: 768px)')
    expect(warn).toHaveBeenCalledTimes(1)
    el.setAttribute('breakpoint-scope', 'page')
    expect(warn).toHaveBeenCalledTimes(1)
    warn.mockRestore()
    el.remove()
  })

  it('breakpoint-scope 进入 observedAttributes（口径切换即时生效）', () => {
    expect(OASSpace.observedAttributes).toContain('breakpoint-scope')
  })
})
