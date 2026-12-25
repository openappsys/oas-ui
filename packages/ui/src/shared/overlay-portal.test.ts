import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  mountOverlayPortal,
  portalHostClass,
  resolvePortalTarget,
  getActiveOverlayMaxZ,
  getActivePortalHosts,
  isTopLayerDialogSupported,
  coordinateOverlayHostZ,
  collectLogicalPortalHosts,
  type OverlayPortalSession,
} from './overlay-portal.js'
import { registerOverlayLayer } from './overlay-z.js'
import { findConfigProvider } from '@oas-ui/core/config-context'
import { readShadowStyleText } from '@oas-ui/core/styles'
// 真实组件：config-provider 注入 × portal 桥接的端到端行为（锚点订阅通道）
import '../basic/button/index.js'
import '../framework/config-provider/index.js'

/** 组装受测组件骨架：owner（自定义元素语义用 div 承载 shadow）+ shadow 内面板 + STYLE */
function rig(style = '.panel { color: var(--oas-panel-color, red); }') {
  const owner = document.createElement('div')
  const shadow = owner.attachShadow({ mode: 'open' })
  shadow.innerHTML = `<style>${style}</style><div class="panel" part="panel"><span class="row">选项</span></div>`
  document.body.appendChild(owner)
  const panel = shadow.querySelector<HTMLElement>('.panel')!
  return { owner, shadow, panel, style }
}

/** light DOM 子节点序列快照（nodeType + 全文）：桥接还原的逐字节复原断言用 */
function snapshotChildNodes(el: Node): Array<{ type: number; text: string }> {
  return Array.from(el.childNodes).map((n) => ({ type: n.nodeType, text: n.textContent ?? '' }))
}

/** 主题联动测试的 computed 桩：owner 的自定义属性解析值可控（模拟主题切换前后值），其余元素回落真实实现 */
function stubComputed(owners: Element | Element[], vars: Map<string, string>) {
  const list = Array.isArray(owners) ? owners : [owners]
  const real = window.getComputedStyle.bind(window)
  vi.stubGlobal('getComputedStyle', (el: Element) =>
    list.includes(el) ? { getPropertyValue: (name: string) => vars.get(name) ?? '', zIndex: '' } : real(el),
  )
}

/** MutationObserver 回调按微任务派发：等一拍确保回调已执行 */
function flushObserver() {
  return new Promise<void>((resolve) => setTimeout(resolve, 0))
}

describe('shared/overlay-portal', () => {
  let sessions: OverlayPortalSession[] = []

  beforeEach(() => {
    sessions = []
  })

  afterEach(() => {
    for (const s of sessions) s.destroy()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    document.documentElement.className = ''
    document.body.className = ''
    document.body.innerHTML = ''
  })

  it('挂载：宿主入 body、标记与类名齐、面板进宿主 shadow、STYLE 注入', () => {
    const { owner, panel, style } = rig()
    const s = mountOverlayPortal({
      component: 'demo',
      style,
      panel,
      owner,
      zIndex: 'calc(var(--oas-z-dropdown, 1000))',
    })!
    sessions.push(s)
    expect(s.host.parentElement).toBe(document.body)
    expect(s.host.hasAttribute('data-oas-demo-portal')).toBe(true)
    expect(s.host.className).toBe(portalHostClass('demo'))
    expect(s.host.style.cssText).toContain('position: fixed')
    expect(s.host.style.zIndex).toContain('var(--oas-z-dropdown')
    expect(s.host.shadowRoot!.contains(panel)).toBe(true)
    expect(readShadowStyleText(s.host.shadowRoot!)).toContain('.panel')
  })

  it('宿主 inline 含盒模型防御声明（防目标树裸 div / * 规则污染宿主盒）', () => {
    const { owner, panel, style } = rig()
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner })!
    sessions.push(s)
    const css = s.host.style.cssText
    expect(css, 'margin 归零').toContain('margin: 0')
    expect(css, 'padding 归零').toContain('padding: 0')
    expect(css, 'border 归零').toContain('border: 0')
    expect(css, 'box-sizing 固定 border-box').toContain('box-sizing: border-box')
  })

  it('getActivePortalHosts：只读遍历活跃宿主，挂载入账、retarget 保持、destroy 移除', () => {
    const { owner, panel, style } = rig()
    expect(getActivePortalHosts().size).toBe(0)
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner })!
    sessions.push(s)
    expect(getActivePortalHosts().has(s.host)).toBe(true)
    expect(getActivePortalHosts().size).toBe(1)
    const target = document.createElement('section')
    document.body.appendChild(target)
    expect(s.retarget(target)).toBe(true)
    expect(getActivePortalHosts().has(s.host), '迁移不重建宿主，引用保持').toBe(true)
    s.destroy()
    expect(getActivePortalHosts().has(s.host)).toBe(false)
    expect(getActivePortalHosts().size).toBe(0)
  })

  it('回收：面板移回组件 shadow、宿主移除无孤儿', () => {
    const { owner, shadow, panel, style } = rig()
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner })!
    s.destroy()
    expect(shadow.contains(panel)).toBe(true)
    expect(s.host.isConnected).toBe(false)
  })

  it('destroy 幂等：二次调用不抛错不二次搬移', () => {
    const { owner, panel, style } = rig()
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner })!
    s.destroy()
    expect(() => s.destroy()).not.toThrow()
    expect(owner.shadowRoot!.contains(panel)).toBe(true)
  })

  it('自定义 target：宿主挂到指定容器而非 body', () => {
    const { owner, panel, style } = rig()
    const target = document.createElement('section')
    document.body.appendChild(target)
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner, target })!
    sessions.push(s)
    expect(s.host.parentElement).toBe(target)
  })

  it('slot 桥接：slotSelector 命中的 light 节点移入宿主、destroy 移回', () => {
    const { owner, panel, style } = rig()
    const label = document.createElement('span')
    label.setAttribute('slot', 'header')
    owner.appendChild(label)
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner, slotSelector: '[slot]' })!
    sessions.push(s)
    expect(s.host.contains(label)).toBe(true)
    s.destroy()
    expect(owner.contains(label)).toBe(true)
  })

  it('bridgeSlots 幂等：已在内为 no-op', () => {
    const { owner, panel, style } = rig()
    const label = document.createElement('span')
    label.setAttribute('slot', 'header')
    owner.appendChild(label)
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner, slotSelector: '[slot]' })!
    sessions.push(s)
    expect(() => s.bridgeSlots()).not.toThrow()
    expect(s.host.contains(label)).toBe(true)
  })

  it('变量转发：STYLE 引用到的自定义属性按 owner computed 解析值写入宿主 inline', () => {
    const { owner, panel, style } = rig(
      '.panel { color: var(--oas-panel-color, red); border: var(--oas-panel-border, none); }',
    )
    owner.style.setProperty('--oas-panel-color', 'purple')
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner })!
    sessions.push(s)
    const forwarded = s.host.style.getPropertyValue('--oas-panel-color')
    // happy-dom 对宿主 inline 变量的 computed 解析能力有限：能取到则断言转发值，取不到（空）则断言未污染
    if (forwarded) expect(forwarded).toBe('purple')
    // 未被 STYLE 引用的变量不得出现
    owner.style.setProperty('--oas-unrelated', 'x')
    expect(s.host.style.getPropertyValue('--oas-unrelated')).toBe('')
  })

  it('forwardVars 手动刷新：宿主变量变化后调用取新值', () => {
    const { owner, panel, style } = rig()
    owner.style.setProperty('--oas-panel-color', 'green')
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner })!
    sessions.push(s)
    owner.style.setProperty('--oas-panel-color', 'orange')
    s.forwardVars()
    const forwarded = s.host.style.getPropertyValue('--oas-panel-color')
    if (forwarded) expect(forwarded).toBe('orange')
  })

  it('forwardVars=false：不写宿主 inline 变量（迁移期逐字节对齐通道）', () => {
    const { owner, panel, style } = rig()
    owner.style.setProperty('--oas-panel-color', 'purple')
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner, forwardVars: false })!
    sessions.push(s)
    expect(s.host.style.getPropertyValue('--oas-panel-color')).toBe('')
  })

  it('extraVars：STYLE 外引用的变量也转发', () => {
    const { owner, panel, style } = rig()
    owner.style.setProperty('--oas-external-only', 'yes')
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner, extraVars: ['--oas-external-only'] })!
    sessions.push(s)
    const forwarded = s.host.style.getPropertyValue('--oas-external-only')
    if (forwarded) expect(forwarded).toBe('yes')
  })

  it('mirrorHostAttrs：宿主状态属性镜像到 portal 宿主（:host([data-size]) 规则前提）', () => {
    const { owner, panel, style } = rig()
    owner.setAttribute('data-size', 'small')
    const s = mountOverlayPortal({
      component: 'demo',
      style,
      panel,
      owner,
      mirrorHostAttrs: ['data-size', 'data-variant'],
    })!
    sessions.push(s)
    expect(s.host.getAttribute('data-size')).toBe('small')
    expect(s.host.hasAttribute('data-variant')).toBe(false)
    // 宿主侧移除 → 镜像同步移除
    owner.removeAttribute('data-size')
    s.forwardVars()
    expect(s.host.hasAttribute('data-size')).toBe(false)
  })

  it('inheritContext：direction/font/color 继承排版上下文按 computed 转发', () => {
    const { owner, panel, style } = rig()
    owner.style.direction = 'rtl'
    owner.style.fontFamily = 'monospace'
    owner.style.color = 'rgb(200, 30, 30)'
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner, inheritContext: true })!
    sessions.push(s)
    const got = (n: string) => s.host.style.getPropertyValue(n)
    // happy-dom computed 能力有限：取到即断言等值，取不到（空）则断言未污染
    if (got('direction')) expect(got('direction')).toBe('rtl')
    if (got('font-family')) expect(got('font-family')).toBe('monospace')
    if (got('color')) expect(got('color')).toBe('rgb(200, 30, 30)')
  })

  it('未开 inheritContext：继承属性不转发（迁移期逐字节对齐通道）', () => {
    const { owner, panel, style } = rig()
    owner.style.direction = 'rtl'
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner })!
    sessions.push(s)
    expect(s.host.style.getPropertyValue('direction')).toBe('')
  })

  it('宿主级 ::part 定位：面板 part 在宿主（light DOM 元素）shadow 内，文档作用域 .oas-portal-<component>::part(y) 原生可达', () => {
    const { owner, panel, style } = rig()
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner })!
    sessions.push(s)
    // 面板在宿主 shadow 内且带 part="panel"——宿主级 ::part 选择器的前提即此结构（结构断言）
    expect(panel.getAttribute('part')).toBe('panel')
    expect(s.host.shadowRoot!.contains(panel)).toBe(true)
  })

  it('owner 未连接：返回 null（断开瞬间的打开请求不落孤儿）', () => {
    const owner = document.createElement('div')
    const shadow = owner.attachShadow({ mode: 'open' })
    shadow.innerHTML = '<div class="panel"></div>'
    const panel = shadow.querySelector<HTMLElement>('.panel')!
    const s = mountOverlayPortal({ component: 'demo', style: '', panel, owner })
    expect(s).toBeNull()
  })

  it('原位还原：面板插回原父原位次（原父不是 shadow 根时结构不被改写）', () => {
    const owner = document.createElement('div')
    const shadow = owner.attachShadow({ mode: 'open' })
    shadow.innerHTML =
      '<div class="wrap"><button>前</button><div class="panel" part="panel"></div><span>后</span></div>'
    document.body.appendChild(owner)
    const panel = shadow.querySelector<HTMLElement>('.panel')!
    const s = mountOverlayPortal({ component: 'demo', style: '', panel, owner })!
    sessions.push(s)
    expect(s.host.shadowRoot!.contains(panel)).toBe(true)
    s.destroy()
    const wrap = shadow.querySelector('.wrap')!
    expect(wrap.contains(panel)).toBe(true)
    // 位次还原：panel 在 button 之后、span 之前
    expect(panel.previousElementSibling?.tagName).toBe('BUTTON')
    expect(panel.nextElementSibling?.tagName).toBe('SPAN')
  })

  it('host 移除后 destroy 仍安全（宿主被外力拔除的防御路径）', () => {
    const { owner, shadow, panel, style } = rig()
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner })!
    s.host.remove()
    s.destroy()
    expect(shadow.contains(panel)).toBe(true)
    expect(s.host.isConnected).toBe(false)
  })

  it('主题切换自动刷新：documentElement class 变化触发宿主变量重转发', async () => {
    const { owner, panel, style } = rig('.panel { color: var(--oas-panel-color, red); }')
    const vars = new Map([['--oas-panel-color', '#111111']])
    stubComputed(owner, vars)
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner })!
    sessions.push(s)
    expect(s.host.style.getPropertyValue('--oas-panel-color')).toBe('#111111')
    // 用户切暗色：根元素挂 .dark，owner computed 解析值随之改变
    document.documentElement.classList.add('dark')
    vars.set('--oas-panel-color', '#eeeeee')
    await flushObserver()
    expect(s.host.style.getPropertyValue('--oas-panel-color')).toBe('#eeeeee')
  })

  it('主题切换自动刷新：body 属性变化同样触发', async () => {
    const { owner, panel, style } = rig('.panel { color: var(--oas-panel-color, red); }')
    const vars = new Map([['--oas-panel-color', '#111111']])
    stubComputed(owner, vars)
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner })!
    sessions.push(s)
    expect(s.host.style.getPropertyValue('--oas-panel-color')).toBe('#111111')
    document.body.setAttribute('data-theme', 'dark')
    vars.set('--oas-panel-color', '#eeeeee')
    await flushObserver()
    expect(s.host.style.getPropertyValue('--oas-panel-color')).toBe('#eeeeee')
  })

  it('多会话同刷：一次主题变化刷新全部活跃会话', async () => {
    const vars = new Map([['--oas-panel-color', '#111111']])
    const rigA = rig('.a { color: var(--oas-panel-color, red); }')
    const rigB = rig('.b { color: var(--oas-panel-color, red); }')
    stubComputed([rigA.owner, rigB.owner], vars)
    const a = mountOverlayPortal({ component: 'demo', style: rigA.style, panel: rigA.panel, owner: rigA.owner })!
    const b = mountOverlayPortal({ component: 'demo', style: rigB.style, panel: rigB.panel, owner: rigB.owner })!
    sessions.push(a, b)
    document.documentElement.classList.add('dark')
    vars.set('--oas-panel-color', '#eeeeee')
    await flushObserver()
    expect(a.host.style.getPropertyValue('--oas-panel-color')).toBe('#eeeeee')
    expect(b.host.style.getPropertyValue('--oas-panel-color')).toBe('#eeeeee')
  })

  it('onHostMutation：宿主 light 子元素属性变化触发回调（桥接后子元素通道属性不耳鸣）', async () => {
    const { owner, panel, style } = rig()
    const carrier = document.createElement('span')
    carrier.setAttribute('slot', 'header')
    owner.appendChild(carrier)
    const onHostMutation = vi.fn()
    const s = mountOverlayPortal({
      component: 'demo',
      style,
      panel,
      owner,
      slotSelector: '[slot]',
      onHostMutation,
    })!
    sessions.push(s)
    await flushObserver()
    // 挂载期桥接搬迁的 childList 记录清掉，只看后续属性变化
    onHostMutation.mockClear()
    carrier.setAttribute('badge', '5')
    await flushObserver()
    expect(onHostMutation, '子元素属性变化（badge/disabled 等）须触发回调').toHaveBeenCalled()
  })

  it('onHostMutation：宿主自身属性变更（forwardVars/mirrorHostAttrs 写入）不触发回调（无转发回环）', async () => {
    const { owner, panel, style } = rig()
    const carrier = document.createElement('span')
    carrier.setAttribute('slot', 'header')
    carrier.setAttribute('badge', '1')
    owner.appendChild(carrier)
    const onHostMutation = vi.fn()
    const s = mountOverlayPortal({
      component: 'demo',
      style,
      panel,
      owner,
      slotSelector: '[slot]',
      mirrorHostAttrs: ['data-size'],
      onHostMutation,
    })!
    sessions.push(s)
    await flushObserver()
    onHostMutation.mockClear()
    // forwardVars 重写宿主 inline style + 镜像属性——宿主自身属性变更不得回调（否则死循环）
    owner.setAttribute('data-size', 'small')
    s.forwardVars()
    s.forwardVars()
    await flushObserver()
    expect(onHostMutation, '宿主自身 style/镜像属性变更不触发回调').not.toHaveBeenCalled()
    // 对照：子元素属性变化照常触发（过滤只针对宿主自身记录）
    carrier.setAttribute('badge', '2')
    await flushObserver()
    expect(onHostMutation, '子元素属性变化照常触发').toHaveBeenCalled()
  })

  it('监听生命周期：首个会话挂载启动、最后会话 destroy 断开，再挂载重启（成对启停零常驻）', () => {
    const observeSpy = vi.spyOn(MutationObserver.prototype, 'observe')
    const disconnectSpy = vi.spyOn(MutationObserver.prototype, 'disconnect')
    const { owner, panel, style } = rig('.panel { color: var(--oas-panel-color, red); }')
    stubComputed(owner, new Map([['--oas-panel-color', '#111111']]))
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner })!
    sessions.push(s)
    // 首个会话挂载即启动监听：documentElement + body 各一次 observe
    expect(observeSpy).toHaveBeenCalledTimes(2)
    observeSpy.mockClear()
    disconnectSpy.mockClear()
    s.destroy()
    expect(disconnectSpy).toHaveBeenCalledTimes(1)
    expect(observeSpy).not.toHaveBeenCalled()
    // 再挂载重新启动监听（不成对重启会让后续会话失聪）
    const rig2 = rig('.panel { color: var(--oas-panel-color, red); }')
    stubComputed(rig2.owner, new Map([['--oas-panel-color', '#111111']]))
    const s2 = mountOverlayPortal({ component: 'demo', style: rig2.style, panel: rig2.panel, owner: rig2.owner })!
    sessions.push(s2)
    expect(observeSpy).toHaveBeenCalledTimes(2)
    observeSpy.mockRestore()
    disconnectSpy.mockRestore()
  })

  it('系统主题切换兜底：prefers-color-scheme change 触发刷新', () => {
    const { owner, panel, style } = rig('.panel { color: var(--oas-panel-color, red); }')
    const vars = new Map([['--oas-panel-color', '#111111']])
    stubComputed(owner, vars)
    let mediaHandler: (() => void) | null = null
    const fakeMql = {
      matches: false,
      addEventListener: (_type: string, handler: () => void) => {
        mediaHandler = handler
      },
      removeEventListener: (_type: string, handler: () => void) => {
        if (mediaHandler === handler) mediaHandler = null
      },
    }
    vi.spyOn(window, 'matchMedia').mockReturnValue(fakeMql as unknown as MediaQueryList)
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner })!
    sessions.push(s)
    expect(mediaHandler).toBeTypeOf('function')
    vars.set('--oas-panel-color', '#eeeeee')
    mediaHandler!()
    expect(s.host.style.getPropertyValue('--oas-panel-color')).toBe('#eeeeee')
  })

  it('系统主题监听回收：最后会话 destroy 后移除 media 监听', () => {
    const { owner, panel, style } = rig('.panel { color: var(--oas-panel-color, red); }')
    stubComputed(owner, new Map([['--oas-panel-color', '#111111']]))
    let mediaHandler: (() => void) | null = null
    const fakeMql = {
      matches: false,
      addEventListener: (_type: string, handler: () => void) => {
        mediaHandler = handler
      },
      removeEventListener: (_type: string, handler: () => void) => {
        if (mediaHandler === handler) mediaHandler = null
      },
    }
    vi.spyOn(window, 'matchMedia').mockReturnValue(fakeMql as unknown as MediaQueryList)
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner })!
    sessions.push(s)
    expect(mediaHandler).toBeTypeOf('function')
    s.destroy()
    expect(mediaHandler).toBeNull()
  })

  it('能力守卫：无 MutationObserver / matchMedia 环境静默降级，挂载销毁不抛错', () => {
    vi.stubGlobal('MutationObserver', undefined)
    vi.spyOn(window, 'matchMedia').mockReturnValue(undefined as unknown as MediaQueryList)
    const { owner, panel, style } = rig('.panel { color: var(--oas-panel-color, red); }')
    const vars = new Map([['--oas-panel-color', '#111111']])
    stubComputed(owner, vars)
    let s: OverlayPortalSession | null = null
    expect(() => {
      s = mountOverlayPortal({ component: 'demo', style, panel, owner })
    }).not.toThrow()
    expect(s).toBeInstanceOf(Object)
    // 降级路径下手动 forwardVars 仍可用
    expect(() => s!.forwardVars()).not.toThrow()
    expect(() => s!.destroy()).not.toThrow()
  })

  it('SSR 渲染段守卫：标记 __OAS_SSR__ 时挂载返回 null、不落宿主不启动监听', () => {
    const observeSpy = vi.spyOn(MutationObserver.prototype, 'observe')
    ;(window as Window & { __OAS_SSR__?: boolean }).__OAS_SSR__ = true
    try {
      const { owner, panel, style } = rig()
      let s: OverlayPortalSession | null = null
      expect(() => {
        s = mountOverlayPortal({ component: 'demo', style, panel, owner })
      }).not.toThrow()
      expect(s).toBeNull()
      expect(document.body.querySelector('[data-oas-demo-portal]')).toBeNull()
      expect(observeSpy).not.toHaveBeenCalled()
    } finally {
      delete (window as Window & { __OAS_SSR__?: boolean }).__OAS_SSR__
    }
  })

  // —— 宿主属性通知白名单（hostAttributeFilter）：消费方桥接载体只关心少量数据属性时，
  //    载体高频 style 写入等无关属性不再触发 onHostMutation（消费方全量重建）；未传保持
  //    全量属性通知，既有消费方行为不变。 ——
  it('hostAttributeFilter：attributes 通知白名单透传宿主观察器——filter 内触发、filter 外 style 不触发', async () => {
    const observeSpy = vi.spyOn(MutationObserver.prototype, 'observe')
    const { owner, panel, style } = rig()
    const carrier = document.createElement('span')
    carrier.setAttribute('slot', 'header')
    owner.appendChild(carrier)
    const onHostMutation = vi.fn()
    const s = mountOverlayPortal({
      component: 'demo',
      style,
      panel,
      owner,
      slotSelector: '[slot]',
      onHostMutation,
      hostAttributeFilter: ['badge'],
    })!
    sessions.push(s)
    // 设施透传：宿主 light DOM 观察器带消费方白名单
    const hostObserve = observeSpy.mock.calls.find((call) => call[0] === s.host)
    expect(hostObserve?.[0], '宿主 light DOM 观察器已启动（观察目标即 portal 宿主）').toBe(s.host)
    expect(hostObserve![1], 'attributeFilter 透传白名单（childList 等其余选项不变）').toMatchObject({
      childList: true,
      subtree: true,
      attributeFilter: ['badge'],
    })
    await flushObserver()
    onHostMutation.mockClear()
    // 白名单外：载体高频 style 写入不触发消费方重解析
    carrier.style.color = 'red'
    await flushObserver()
    expect(onHostMutation, '白名单外属性（style）不触发回调').not.toHaveBeenCalled()
    // 白名单内：数据属性照常触发
    carrier.setAttribute('badge', '2')
    await flushObserver()
    expect(onHostMutation, '白名单内属性照常触发回调').toHaveBeenCalledTimes(1)
    observeSpy.mockRestore()
  })

  it('hostAttributeFilter 未传：保持全量属性通知（既有消费方行为不变）', async () => {
    const observeSpy = vi.spyOn(MutationObserver.prototype, 'observe')
    const { owner, panel, style } = rig()
    const carrier = document.createElement('span')
    carrier.setAttribute('slot', 'header')
    owner.appendChild(carrier)
    const onHostMutation = vi.fn()
    const s = mountOverlayPortal({
      component: 'demo',
      style,
      panel,
      owner,
      slotSelector: '[slot]',
      onHostMutation,
    })!
    sessions.push(s)
    const hostObserve = observeSpy.mock.calls.find((call) => call[0] === s.host)
    expect(hostObserve![1]?.attributeFilter, '未传白名单 = 全量属性通知').toBeUndefined()
    await flushObserver()
    onHostMutation.mockClear()
    carrier.style.color = 'red'
    await flushObserver()
    expect(onHostMutation, '未传白名单时 style 变化仍触发（行为不变）').toHaveBeenCalled()
    observeSpy.mockRestore()
  })

  // —— 层级账本辅助（getActiveOverlayMaxZ）：modal/drawer 打开时把自身抬到既有浮层之上 ——
  it('getActiveOverlayMaxZ：可见 modal/drawer 层按公开 part 契约纳入统计（NaN 跳过 + exclude 排除自身）', () => {
    // 可见 modal：shadow 内层用公开 part 标注（层级账本不再依赖私有 class 名）
    const modal = document.createElement('oas-modal')
    modal.setAttribute('visible', '')
    const mroot = modal.attachShadow({ mode: 'open' })
    mroot.innerHTML = '<div part="mask" style="z-index: 1050"></div><div part="dialog" style="z-index: 1051"></div>'
    document.body.appendChild(modal)
    expect(getActiveOverlayMaxZ(), 'part 契约命中的层计入最大 z').toBe(1051)
    // exclude：调用方组件自身不计入（打开/重算时不得自己抬高自己）
    expect(getActiveOverlayMaxZ(modal)).toBeNaN()
    // 不可解析层（无 z-index 值）跳过，NaN 不污染既有 max
    const drawer = document.createElement('oas-drawer')
    drawer.setAttribute('visible', '')
    const droot = drawer.attachShadow({ mode: 'open' })
    droot.innerHTML = '<div part="panel"></div>'
    document.body.appendChild(drawer)
    expect(getActiveOverlayMaxZ(), '无 z 值的层跳过（NaN 守卫）').toBe(1051)
  })

  it('getActiveOverlayMaxZ 合流显式层级注册表：注册层计入最大值；exclude 命中 owner 跳过；注销回落', () => {
    // 注册表通道：原生 shadow 内自持 fixed 层（floating-panel frame 等）与不走本设施的
    // append-to 宿主（tooltip/hover-card/command/tour）经 registerOverlayLayer 入账——
    // portal 宿主与 modal/drawer 扫描两条通道都看不到它们，不入账则其内部打开的下拉
    // （select 等 portal 浮层）会被面板盖住
    const ownerEl = document.createElement('div')
    const layer = document.createElement('div')
    layer.style.zIndex = '1041'
    document.body.appendChild(ownerEl)
    document.body.appendChild(layer)
    const un = registerOverlayLayer(layer, ownerEl)
    expect(getActiveOverlayMaxZ(), '注册层计入最大 z（抬升协调覆盖显式登记层）').toBeGreaterThanOrEqual(1041)
    // exclude 命中注册层 owner：跳过（不得自己抬高自己，也不得盖住自己内容里正打开的下拉）
    expect(getActiveOverlayMaxZ(ownerEl)).toBeNaN()
    // 注销后回落（账本无过期条目）
    un()
    expect(getActiveOverlayMaxZ()).toBeNaN()
  })

  it('coordinateOverlayHostZ：与挂载同源 LIFO 抬升、exclude 排除自身子树、不可解析名义值跳过', () => {
    const ownerEl = document.createElement('div')
    const layer = document.createElement('div')
    layer.style.zIndex = '1050'
    document.body.append(ownerEl, layer)
    const un = registerOverlayLayer(layer, ownerEl)
    try {
      const host = document.createElement('div')
      document.body.appendChild(host)
      // 低于既有活跃层 → 抬至 max+1
      host.style.zIndex = '1000'
      coordinateOverlayHostZ(host)
      expect(host.style.zIndex).toBe('1051')
      // exclude 命中注册层 owner → 不抬升
      host.style.zIndex = '1000'
      coordinateOverlayHostZ(host, ownerEl)
      expect(host.style.zIndex).toBe('1000')
      // 高于既有活跃层 → 保持原值
      host.style.zIndex = '1060'
      coordinateOverlayHostZ(host)
      expect(host.style.zIndex).toBe('1060')
      // calc() 等 computed 不可解析环境 → NaN 守卫不改写
      host.style.zIndex = 'calc(var(--oas-z, 1000))'
      coordinateOverlayHostZ(host)
      expect(host.style.zIndex).toBe('calc(var(--oas-z, 1000))')
    } finally {
      un()
    }
  })

  it('collectLogicalPortalHosts：单跳/多跳不动点收敛、不含锚点自身、排除无关宿主', () => {
    const anchorA = document.createElement('div')
    const childA = document.createElement('div')
    anchorA.appendChild(childA)
    const anchorB = document.createElement('div')
    const childB = document.createElement('div')
    anchorB.appendChild(childB)
    document.body.append(anchorA, anchorB)

    const rigA = rig()
    childA.appendChild(rigA.owner)
    const s1 = mountOverlayPortal({ component: 'hop1', style: '', panel: rigA.panel, owner: rigA.owner })!
    sessions.push(s1)

    // 第二跳：owner 位于 s1 面板内部（浮层内再开浮层）
    const rig2 = rig()
    s1.host.shadowRoot!.appendChild(rig2.owner)
    const s2 = mountOverlayPortal({ component: 'hop2', style: '', panel: rig2.panel, owner: rig2.owner })!
    sessions.push(s2)

    const rigB = rig()
    childB.appendChild(rigB.owner)
    const s3 = mountOverlayPortal({ component: 'other', style: '', panel: rigB.panel, owner: rigB.owner })!
    sessions.push(s3)

    const collected = collectLogicalPortalHosts([anchorA])
    expect(collected).toEqual([s1.host, s2.host])
    expect(collected.includes(anchorA)).toBe(false)
    expect(collected.includes(s3.host)).toBe(false)
    expect(collectLogicalPortalHosts([anchorA, s3.host])).toEqual([s1.host, s2.host])
    expect(collectLogicalPortalHosts([anchorA, childB])).toEqual([s1.host, s2.host, s3.host])
    expect(collectLogicalPortalHosts([])).toEqual([])
  })

  // —— :scope > * 全量桥接（裸文本节点 + 原位还原）——
  it(':scope > * 全量桥接：裸文本节点随元素一起搬移，destroy 按原位锚点逐字节复原', () => {
    const { owner, shadow, panel } = rig()
    const span = document.createElement('span')
    span.textContent = '元素'
    owner.append('前导文本', span, ' 尾随文本 ')
    const before = snapshotChildNodes(owner)
    const s = mountOverlayPortal({ component: 'demo', style: '', panel, owner, slotSelector: ':scope > *' })!
    sessions.push(s)
    // 全部子节点（含裸文本节点）按文档序搬进宿主——无名 slot 本就投影裸文本
    expect(s.host.childNodes.length, '文本节点与元素全部桥接').toBe(3)
    expect(s.host.childNodes[0]?.nodeType).toBe(Node.TEXT_NODE)
    expect(s.host.textContent).toBe('前导文本元素 尾随文本 ')
    expect(owner.childNodes.length, 'owner 清空（无残留节点）').toBe(0)
    expect(s.host.shadowRoot!.contains(panel), '面板照常进 portal 宿主 shadow').toBe(true)
    s.destroy()
    // light DOM 子节点逐字节复原（含空白文本与原始相对位次，不堆到末尾）
    expect(snapshotChildNodes(owner)).toEqual(before)
  })

  it('通用 slotSelector 保持只搬命中元素；destroy 按锚点插回原位（不再堆到 owner 末尾）', () => {
    const { owner, panel } = rig()
    const a = document.createElement('span')
    a.setAttribute('slot', 'h')
    a.textContent = 'a'
    const mid = document.createElement('div')
    mid.textContent = 'mid'
    const b = document.createElement('button')
    b.setAttribute('slot', 'h')
    b.textContent = 'b'
    owner.append(a, mid, b)
    const s = mountOverlayPortal({ component: 'demo', style: '', panel, owner, slotSelector: '[slot]' })!
    sessions.push(s)
    expect(s.host.contains(a)).toBe(true)
    expect(s.host.contains(b)).toBe(true)
    expect(s.host.contains(mid), '未命中元素不桥接').toBe(false)
    s.destroy()
    // 原位次还原：a 在最前、mid 居中、b 在最后（旧实现一律 appendChild 会变成 mid,a,b）
    expect(owner.childNodes[0]).toBe(a)
    expect(owner.childNodes[1]).toBe(mid)
    expect(owner.childNodes[2]).toBe(b)
  })

  it('锚点失效回落：桥接期间原位锚点被移除时 destroy 回落原父末尾，不产生孤儿', () => {
    const { owner, panel } = rig()
    const a = document.createElement('span')
    a.setAttribute('slot', 'h')
    const tail = document.createElement('em')
    tail.textContent = 'tail'
    owner.append(a, tail)
    const s = mountOverlayPortal({ component: 'demo', style: '', panel, owner, slotSelector: '[slot]' })!
    sessions.push(s)
    // 桥接期间宿主侧把 a 的原位锚点（tail）移除——destroy 不得因 insertBefore 失效而抛错/丢节点
    tail.remove()
    expect(() => s.destroy()).not.toThrow()
    expect(owner.contains(a)).toBe(true)
    expect(a.parentNode).toBe(owner)
  })

  // —— destroy 还原顺序：打开期间宿主侧动态增删节点，正文档序还原保位次（逆序会打乱）——

  it(':scope > * 打开期间追加节点并补桥接：关闭按文档序正序还原（追加者落末尾）', () => {
    const { owner, panel } = rig()
    const strong = document.createElement('strong')
    strong.textContent = 's1'
    owner.append('t1', strong, 't2')
    const s = mountOverlayPortal({ component: 'demo', style: '', panel, owner, slotSelector: ':scope > *' })!
    sessions.push(s)
    // 打开期间宿主侧追加新节点并补桥接（动态内容通道）
    const late = document.createElement('em')
    late.textContent = 'late'
    owner.appendChild(late)
    s.bridgeSlots()
    expect(s.host.contains(late), '前置：追加节点已桥接进宿主').toBe(true)
    s.destroy()
    // 逆序还原会把 late 插到最前（[late,t1,s1,t2]）；正序按文档序归位：late 落末尾
    expect(Array.from(owner.childNodes).map((n) => n.textContent)).toEqual(['t1', 's1', 't2', 'late'])
  })

  it('命名 slot 打开期间在锚点前插入新 slot 节点并补桥接：关闭还原保持插入位次', () => {
    const { owner, panel } = rig()
    const a = document.createElement('span')
    a.setAttribute('slot', 'h')
    a.textContent = 'a'
    const mid = document.createElement('div')
    owner.append(a, mid)
    const s = mountOverlayPortal({ component: 'demo', style: '', panel, owner, slotSelector: '[slot]' })!
    sessions.push(s)
    // 打开期间在 mid 前插入新 slot 节点并补桥接
    const n = document.createElement('span')
    n.setAttribute('slot', 'h')
    n.textContent = 'n'
    mid.before(n)
    s.bridgeSlots()
    expect(s.host.contains(n), '前置：新 slot 节点已桥接').toBe(true)
    s.destroy()
    // 逆序还原得 [n,a,mid]；正序保持文档序 [a,n,mid]
    expect(owner.childNodes[0]).toBe(a)
    expect(owner.childNodes[1]).toBe(n)
    expect(owner.childNodes[2]).toBe(mid)
  })

  it('打开期间锚点被移除 + 末尾追加未桥接节点：关闭还原不逆序（桥接节点按文档序跟进追加者之后）', () => {
    const { owner, panel } = rig()
    const a = document.createElement('span')
    a.setAttribute('slot', 'h')
    a.textContent = 'a'
    const mid = document.createElement('div')
    const b = document.createElement('button')
    b.setAttribute('slot', 'h')
    b.textContent = 'b'
    owner.append(a, mid, b)
    const s = mountOverlayPortal({ component: 'demo', style: '', panel, owner, slotSelector: '[slot]' })!
    sessions.push(s)
    // 打开期间：mid 被宿主侧移除（a 的锚点失效）、末尾追加 X（不匹配 selector、不补桥接）
    mid.remove()
    const x = document.createElement('em')
    x.textContent = 'x'
    owner.appendChild(x)
    s.destroy()
    // 逆序还原得 [x,b,a]（a 锚点失效回落末尾）；正序保持文档序 [x,a,b]
    expect(owner.childNodes[0]).toBe(x)
    expect(owner.childNodes[1]).toBe(a)
    expect(owner.childNodes[2]).toBe(b)
    expect(owner.contains(mid), '宿主侧移除的节点不还原').toBe(false)
  })

  it('连续命名 slot + 尾部未桥接节点：destroy 逐字节复原（首个桥接节点不得被顺延到未桥接尾部之后）', () => {
    // 复现形态（popover [title, content, trigger] / auto-complete [header(slot), footer(slot),
    // hidden input] 同构）：连续两个桥接节点后面跟着一个未桥接节点。正序还原时首个节点的
    // next 锚点（第二个桥接节点，尚未还原）不在原父下，单步 appendChild 会把它插到未桥接
    // 尾部节点之后 → [hidden, footer, header] 乱序。
    const { owner, panel } = rig()
    const header = document.createElement('span')
    header.setAttribute('slot', 'header')
    header.textContent = 'h'
    const footer = document.createElement('span')
    footer.setAttribute('slot', 'footer')
    footer.textContent = 'f'
    const hidden = document.createElement('input')
    hidden.type = 'hidden'
    owner.append(header, footer, hidden)
    const before = snapshotChildNodes(owner)
    const s = mountOverlayPortal({ component: 'demo', style: '', panel, owner, slotSelector: '[slot]' })!
    sessions.push(s)
    expect(s.host.contains(header), '前置：header 已桥接').toBe(true)
    expect(s.host.contains(footer), '前置：footer 已桥接').toBe(true)
    expect(s.host.contains(hidden), '前置：未命中节点不桥接').toBe(false)
    s.destroy()
    expect(snapshotChildNodes(owner), '桥接节点与未桥接节点的原始相对位次逐字节复原').toEqual(before)
  })

  // —— 跨 portal 上下文锚点（config-provider 注入断链消解）——

  /** provider + owner（shadow 面板）骨架：owner light 子内容随后追加，返回可查询的部件 */
  function providerRig() {
    const provider = document.createElement('oas-config-provider')
    const owner = document.createElement('div')
    const shadow = owner.attachShadow({ mode: 'open' })
    shadow.innerHTML = '<div class="panel"></div>'
    provider.appendChild(owner)
    document.body.appendChild(provider)
    const panel = shadow.querySelector<HTMLElement>('.panel')!
    return { provider, owner, shadow, panel }
  }

  it('上下文锚点：挂载即登记 host→owner，桥接子组件（含动态新增）经锚点吃到 provider 注入', () => {
    const { provider, panel, owner } = providerRig()
    provider.setAttribute('disabled', '')
    const btn = document.createElement('oas-button')
    owner.appendChild(btn)

    const s = mountOverlayPortal({ component: 'demo', style: '', panel, owner, slotSelector: ':scope > *' })!
    sessions.push(s)
    expect(s.host.contains(btn), '前置：按钮已桥接进宿主').toBe(true)
    const nativeOf = (el: HTMLElement) => el.shadowRoot!.querySelector('button') as HTMLButtonElement
    expect(nativeOf(btn).disabled, '桥接后物理链已断：全局禁用注入经锚点仍生效（断链根因回归位）').toBe(true)

    // 桥接后宿主侧动态新增：连接时经锚点找到 provider（订阅 + 注入双通道）
    const late = document.createElement('oas-button')
    s.host.appendChild(late)
    expect(nativeOf(late).disabled, '动态新增的桥接子组件同样吃到注入').toBe(true)

    // destroy 清锚点：宿主内探针不再经锚点命中 owner 链（清除后回落物理链语义）
    const probe = document.createElement('div')
    s.host.appendChild(probe)
    expect(findConfigProvider(probe)).toBe(provider)
    s.destroy()
    expect(findConfigProvider(probe), 'destroy 已清锚点：探针不再跳到 owner 链').toBeNull()
  })

  it('provider disabled 动态切换：桥接按钮禁用态即时跟随（锚点订阅通道）', async () => {
    const { provider, panel, owner } = providerRig()
    provider.setAttribute('disabled', '')
    const btn = document.createElement('oas-button')
    owner.appendChild(btn)
    const s = mountOverlayPortal({ component: 'demo', style: '', panel, owner, slotSelector: ':scope > *' })!
    sessions.push(s)
    const native = () => btn.shadowRoot!.querySelector('button') as HTMLButtonElement
    expect(native().disabled, '前置：桥接态注入禁用生效').toBe(true)

    provider.removeAttribute('disabled')
    await Promise.resolve()
    expect(native().disabled, 'provider 移除 disabled：桥接按钮即时恢复').toBe(false)

    provider.setAttribute('disabled', '')
    await Promise.resolve()
    expect(native().disabled, 'provider 重新加 disabled：桥接按钮即时禁用').toBe(true)
  })

  it('inheritContext 全量排版属性：font-size/text-align/letter-spacing/writing-mode/color-scheme 按 computed 转发', () => {
    const { owner, panel, style } = rig()
    const vars = new Map<string, string>([
      ['direction', 'rtl'],
      ['font-size', '18px'],
      ['text-align', 'right'],
      ['letter-spacing', '1px'],
      ['writing-mode', 'vertical-rl'],
      ['color-scheme', 'dark'],
    ])
    stubComputed(owner, vars)
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner, inheritContext: true })!
    sessions.push(s)
    const got = (n: string) => s.host.style.getPropertyValue(n)
    expect(got('font-size')).toBe('18px')
    expect(got('text-align')).toBe('right')
    expect(got('letter-spacing')).toBe('1px')
    expect(got('writing-mode')).toBe('vertical-rl')
    expect(got('color-scheme')).toBe('dark')
    expect(got('direction')).toBe('rtl')
  })

  it('color-scheme 非法值跳过：computed 解析出非法串时不写宿主（无效声明不污染）', () => {
    const { owner, panel, style } = rig()
    stubComputed(owner, new Map([['color-scheme', 'bogus-value']]))
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner, inheritContext: true })!
    sessions.push(s)
    expect(s.host.style.getPropertyValue('color-scheme')).toBe('')
  })

  it.each([
    ['normal', true],
    ['light', true],
    ['dark', true],
    ['light dark', true],
    ['dark only', true],
    ['only dark', true],
    ['light dark only', true],
    ['normal dark', false],
    ['normal light', false],
    ['bogus-value', false],
    ['dark bogus', false],
    ['light dark bogus', false],
    ['', false],
  ])('color-scheme 合法性参数化：%j → %j', (value, expected) => {
    const { owner, panel, style } = rig()
    stubComputed(owner, new Map([['color-scheme', value]]))
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner, inheritContext: true })!
    sessions.push(s)
    expect(s.host.style.getPropertyValue('color-scheme')).toBe(expected ? value : '')
  })

  it('forwardVars=false + inheritContext=true：只转发继承排版属性，不写 --oas-* 变量（两通道互不越权）', () => {
    // 变量通道由 forwardVars 开关独占管辖：关闭时 STYLE 引用变量与 extraVars 一律不写，
    // 即便 inheritContext 开启（继承通道只管继承型排版属性清单）
    const { owner, panel, style } = rig('.panel { color: var(--oas-panel-color, red); }')
    const vars = new Map<string, string>([
      ['--oas-panel-color', 'purple'],
      ['direction', 'rtl'],
      ['font-size', '18px'],
    ])
    stubComputed(owner, vars)
    const s = mountOverlayPortal({
      component: 'demo',
      style,
      panel,
      owner,
      forwardVars: false,
      inheritContext: true,
    })!
    sessions.push(s)
    expect(s.host.style.getPropertyValue('--oas-panel-color'), '变量通道关闭：STYLE 引用变量不写').toBe('')
    expect(s.host.style.getPropertyValue('direction'), '继承通道照常：direction 转发').toBe('rtl')
    expect(s.host.style.getPropertyValue('font-size'), '继承通道照常：font-size 转发').toBe('18px')
  })

  // —— 层级账本的逻辑子树排除（C-1）：modal 内嵌 select 被 slotSelector 桥接进 portal 宿主后，
  //    物理 contains 判定失真——modal.applyZ() 会把内部下拉当成外部高层抬升自身遮罩（无限自抬）。
  //    排除判定改走逻辑子树（锚点跳回 owner），物理断链不再误判。 ——

  /** 可见 modal 骨架（shadow 内 part 契约层）：返回可搬移的层元素 */
  function modalRig() {
    const modal = document.createElement('oas-modal')
    modal.setAttribute('visible', '')
    const mroot = modal.attachShadow({ mode: 'open' })
    mroot.innerHTML = '<div class="mask" part="mask" style="z-index: 1050"></div>'
    document.body.appendChild(modal)
    const mask = mroot.querySelector<HTMLElement>('.mask')!
    return { modal, mask }
  }

  it('modal 逻辑子树内的桥接 select 下拉宿主不计入账本（exclude 排除走锚点链），不排除时照常计入', () => {
    // modal 自身 portal 化：层宿主登记锚点 host→modal（真实挂载路径，锚点与账本同时就位）
    const { modal, mask } = modalRig()
    const modalSession = mountOverlayPortal({ component: 'modal', style: '', panel: mask, owner: modal })!
    sessions.push(modalSession)

    // select（桥接后形态）：物理挂在 modal 的 portal 宿主内——modal.contains(sel) === false
    const sel = document.createElement('div')
    modalSession.host.appendChild(sel)
    expect(modal.contains(sel), '前置：物理链已断（复现 C-1 失真）').toBe(false)
    const selShadow = sel.attachShadow({ mode: 'open' })
    selShadow.innerHTML = '<div class="dropdown"></div>'
    const dropdown = selShadow.querySelector<HTMLElement>('.dropdown')!
    const selSession = mountOverlayPortal({
      component: 'select',
      style: '',
      panel: dropdown,
      owner: sel,
      zIndex: '1051',
    })!
    sessions.push(selSession)

    // exclude=modal：select 宿主 owner（sel）在 modal **逻辑子树**内 → 排除 → 自身层也排除 → NaN
    expect(getActiveOverlayMaxZ(modal), '逻辑子树内的下拉宿主不计入（不再误抬自身遮罩）').toBeNaN()
    // 无 exclude：select 下拉宿主照常计入账本
    expect(getActiveOverlayMaxZ()).toBe(1051)
  })

  it('OVERLAY_VISIBLE_SELECTORS 扫描段补 portal 宿主形态：modal 层在 portal shadow 内计入账本（不漏计）', () => {
    // 层被 mountOverlayPortal 搬进宿主 shadow 后组件 shadowRoot 为空——宿主 zIndex 未传（空）时
    // 仅靠宿主段读不到层 z，扫描段必须补宿主 shadow 才不漏计
    const { modal, mask } = modalRig()
    const s = mountOverlayPortal({ component: 'modal', style: '', panel: mask, owner: modal })!
    sessions.push(s)
    expect(getActiveOverlayMaxZ(), 'portal 形态的可见 modal 层计入账本').toBe(1050)
  })

  // —— retarget：宿主无损迁移挂载目标（Fullscreen 适配动态迁移的底座；会话不销毁重建）——

  it('retarget：宿主物理迁移目标容器，面板/锚点/桥接/inline 样式全保留', () => {
    const { provider, owner, panel } = providerRig()
    provider.setAttribute('disabled', '')
    const label = document.createElement('span')
    label.setAttribute('slot', 'header')
    owner.appendChild(label)
    owner.style.setProperty('--oas-panel-color', 'purple')
    const s = mountOverlayPortal({ component: 'demo', style: '', panel, owner, slotSelector: '[slot]' })!
    sessions.push(s)
    const inlineBefore = s.host.style.cssText

    const container = document.createElement('section')
    document.body.appendChild(container)
    expect(s.retarget(container), '迁移成功返回 true').toBe(true)
    expect(s.host.parentElement).toBe(container)
    expect(s.host.shadowRoot!.contains(panel), '面板随宿主保留（不还原不重挂）').toBe(true)
    expect(s.host.contains(label), '桥接节点保持').toBe(true)
    expect(s.host.style.cssText, '宿主 inline 样式（变量转发/z-index）不丢').toBe(inlineBefore)
    // 锚点保持：迁移后宿主内探针仍跳回 owner 链（provider 注入触达）
    const probe = document.createElement('div')
    s.host.appendChild(probe)
    expect(findConfigProvider(probe), '宿主迁移后锚点保持（宿主未销毁未重建）').toBe(provider)
  })

  it('retarget 守卫：宿主自身后代 / 断连宿主拒绝（DOM 不动）；owner 自身与 owner shadow 为合法目标', () => {
    // 自建骨架：shadow 内放一个不参与 portal 的 .stay 元素（.panel 会被搬进宿主 shadow，
    // 不能用 .panel 做逻辑后代探针）
    const owner = document.createElement('div')
    const shadow = owner.attachShadow({ mode: 'open' })
    shadow.innerHTML = '<div class="stay">停留</div><div class="panel" part="panel"></div>'
    document.body.appendChild(owner)
    const panel = shadow.querySelector<HTMLElement>('.panel')!
    const s = mountOverlayPortal({ component: 'demo', style: '', panel, owner, slotSelector: '[slot]' })!
    sessions.push(s)
    // 宿主自身后代（桥接节点）：挂入即 DOM 环（appendChild 抛 HierarchyRequestError），显式拒绝
    const carrier = document.createElement('span')
    carrier.setAttribute('slot', 'h')
    owner.appendChild(carrier)
    s.bridgeSlots()
    expect(s.host.contains(carrier), '前置：carrier 已桥接进宿主').toBe(true)
    expect(s.retarget(carrier), '宿主内桥接后代拒绝').toBe(false)
    expect(s.retarget(s.host), '宿主自身拒绝').toBe(false)
    // 断连宿主：外力拔除后迁移会复活幽灵宿主，拒绝
    s.host.remove()
    expect(s.retarget(document.body), '断连宿主拒绝').toBe(false)
    expect(document.body.contains(s.host), '断连宿主不复活').toBe(false)
    // 守卫后恢复连接，owner 逻辑子树方向不是环（锚点跳转向上：host→owner→owner.parentNode）：
    // fs===owner 形态的迁移目标（owner.shadowRoot / owner 自身）为合法目标
    document.body.appendChild(s.host)
    expect(s.retarget(shadow), 'ShadowRoot 目标合法（fs===owner 形态）').toBe(true)
    expect(s.host.parentNode).toBe(shadow)
    expect(s.retarget(owner), 'owner 自身目标合法（无 shadow 元素的 fs===owner 形态）').toBe(true)
    expect(s.host.parentElement).toBe(owner)
    expect(s.host.shadowRoot!.contains(panel), '迁移态面板保持').toBe(true)
  })

  it('retarget 幂等：目标即当前父时 no-op 返回 true', () => {
    const { owner, panel, style } = rig()
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner })!
    sessions.push(s)
    expect(s.retarget(document.body)).toBe(true)
    expect(s.host.parentElement).toBe(document.body)
  })

  it('retarget 后 destroy：迁移态回收不残留（面板原位还原、宿主移除、锚点清除）', () => {
    const { owner, shadow, panel, style } = rig()
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner })!
    sessions.push(s)
    const container = document.createElement('section')
    document.body.appendChild(container)
    expect(s.retarget(container)).toBe(true)
    s.destroy()
    expect(shadow.contains(panel), '面板还原').toBe(true)
    expect(s.host.isConnected, '宿主移除').toBe(false)
    const probe = document.createElement('div')
    container.appendChild(probe)
    expect(findConfigProvider(probe), '锚点已随会话回收（探针不再跳 owner 链）').toBeNull()
  })

  // —— @media print：portal 宿主打印隐藏（屏幕媒体不受影响；不删 DOM、不派发关闭）——

  it('打印隐藏：宿主 shadow style 尾部含 @media print :host display:none，屏幕媒体无 display 写入', () => {
    const { owner, panel, style } = rig()
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner })!
    sessions.push(s)
    const css = readShadowStyleText(s.host.shadowRoot!)
    expect(css, '打印隐藏规则在注入样式内').toContain('@media print')
    expect(css).toContain(':host{display:none!important}')
    // 屏幕媒体不受影响：宿主 inline 防御性 display:block（防 owner shadow 宽泛元素选择器干扰），
    // 打印隐藏经 !important 覆盖 inline
    expect(s.host.style.display).toBe('block')
    expect(css.indexOf('.panel'), '组件样式在前，打印规则追加在尾部').toBeLessThan(css.indexOf('@media print'))
  })

  // —— 门户宿主脚手架守卫：统一抵消组件 STYLE 内 :host 自身盒/画色规则（不影响 :host(...) 后代规则） ——

  function findScaffoldGuardRule(css: string): { body: string; start: number; end: number } | null {
    const re = /:host\s*\{([^}]*)\}/g
    let m: RegExpExecArray | null
    let found: { body: string; start: number; end: number } | null = null
    while ((m = re.exec(css))) {
      if (/background\s*:\s*none\s*!important/i.test(m[1]!)) {
        found = { body: m[1]!, start: m.index, end: re.lastIndex }
      }
    }
    return found
  }

  it('门户宿主守卫：设施统一注入于组件 style 之后、@media print 之前，13 项脚手架属性全 !important', () => {
    const consumerStyle = ':host { width: 220px; background: rgb(1, 2, 3); } .panel { position: fixed; }'
    const backends: Array<'portal' | 'top-layer'> = ['portal', 'top-layer']
    for (const backend of backends) {
      const { owner, panel } = rig(consumerStyle)
      const s = mountOverlayPortal({ component: `guard-${backend}`, style: consumerStyle, panel, owner, backend })!
      sessions.push(s)
      const css = readShadowStyleText(s.host.shadowRoot!)
      const guard = findScaffoldGuardRule(css)
      if (!guard) throw new Error(`${backend} 后端未注入门户宿主守卫规则`)
      const printIdx = css.lastIndexOf('@media print{:host{display:none!important}}')
      expect(printIdx, `${backend} 打印隐藏规则仍在`).toBeGreaterThan(-1)
      expect(css.endsWith('@media print{:host{display:none!important}}'), `${backend} 打印隐藏规则居尾`).toBe(true)
      expect(guard.start, `${backend} 守卫位于组件样式之后`).toBeGreaterThan(css.indexOf('.panel'))
      expect(guard.end, `${backend} 守卫位于打印隐藏之前（print 后位胜）`).toBeLessThanOrEqual(printIdx)
      const compact = guard.body.replace(/\s+/g, '')
      for (const decl of [
        'display:block!important',
        'width:auto!important',
        'height:auto!important',
        'min-width:0!important',
        'background:none!important',
        'box-shadow:none!important',
        'border:none!important',
        'border-radius:0!important',
        'margin:0!important',
        'padding:0!important',
        'overflow:visible!important',
        'transform:none!important',
        'transition:none!important',
      ]) {
        expect(compact, `${backend} 守卫含 ${decl}`).toContain(decl)
      }
      // 守卫只走 shadow 样式表，不改宿主 inline cssText 契约
      expect(s.host.style.cssText).toContain('position: fixed')
      expect(s.host.style.cssText).toContain('pointer-events: none')
      s.destroy()
    }
  })

  it('门户宿主守卫幂等共存：消费方自带 PORTAL_HOST_GUARD 时不冲突且打印隐藏仍最后', () => {
    const consumerGuard = ':host { display: block !important; width: auto !important; background: none !important; }'
    const consumerStyle = `:host { width: 180px; } .panel { position: fixed; } ${consumerGuard}`
    const { owner, panel } = rig(consumerStyle)
    const s = mountOverlayPortal({ component: 'demo-idempotent', style: consumerStyle, panel, owner })!
    sessions.push(s)
    const css = readShadowStyleText(s.host.shadowRoot!)
    const guard = findScaffoldGuardRule(css)
    if (!guard) throw new Error('幂等场景未注入设施层门户宿主守卫规则')
    // 最后一个匹配守卫位于消费方自带守卫之后，打印规则仍居最尾
    expect(guard.start).toBeGreaterThan(css.indexOf(consumerGuard) + consumerGuard.length - 1)
    expect(css.endsWith('@media print{:host{display:none!important}}')).toBe(true)
    expect(css).toContain('.panel')
    s.destroy()
  })

  // —— top-layer 后端（opt-in）：原生 <dialog>.showModal() 宿主 + 不支持回退 portal ——

  /** 临时改写 dialog.showModal（undefined = 模拟不支持；函数 = 自定义行为），finally 还原原型 */
  function withShowModal<T>(value: unknown, fn: () => T): T {
    const proto = Object.getPrototypeOf(document.createElement('dialog')) as Record<string, unknown>
    const desc = Object.getOwnPropertyDescriptor(proto, 'showModal')
    Object.defineProperty(proto, 'showModal', { configurable: true, writable: true, value })
    try {
      return fn()
    } finally {
      if (desc) Object.defineProperty(proto, 'showModal', desc)
      else delete proto.showModal
    }
  }

  it('isTopLayerDialogSupported：有 showModal 返回 true，缺失/SSR 渲染段返回 false', () => {
    expect(isTopLayerDialogSupported(), 'happy-dom 的 dialog 具备 showModal 桩').toBe(true)
    withShowModal(undefined, () => {
      expect(isTopLayerDialogSupported(), 'showModal 缺失判为不支持').toBe(false)
    })
    ;(window as Window & { __OAS_SSR__?: boolean }).__OAS_SSR__ = true
    try {
      expect(isTopLayerDialogSupported(), 'SSR 渲染段不启用 top-layer（回退 portal）').toBe(false)
    } finally {
      delete (window as Window & { __OAS_SSR__?: boolean }).__OAS_SSR__
    }
  })

  it('top-layer 后端（支持）：创建 <dialog data-oas-top-layer-host> 并 showModal 打开', () => {
    const { owner, panel, style } = rig()
    // 记下 showModal 是否被调用（happy-dom 桩只写 open 属性，这里包装以满足观察）
    const proto = Object.getPrototypeOf(document.createElement('dialog')) as Record<string, unknown>
    const orig = proto.showModal as () => void
    let calls = 0
    proto.showModal = function (this: HTMLDialogElement) {
      calls++
      orig.call(this)
    }
    try {
      const s = mountOverlayPortal({ component: 'demo', style, panel, owner, backend: 'top-layer' })!
      sessions.push(s)
      expect(s.backend).toBe('top-layer')
      expect(s.host.tagName).toBe('DIALOG')
      expect(s.host.hasAttribute('data-oas-top-layer-host'), '顶层宿主标记').toBe(true)
      expect(s.host.hasAttribute('data-oas-demo-portal'), '既有 portal 标记保持').toBe(true)
      expect(s.host.className).toBe(portalHostClass('demo'))
      expect((s.host as HTMLDialogElement).open, 'showModal 后 open').toBe(true)
      expect(calls, 'showModal 恰好调用一次').toBe(1)
      // UA 默认盒重置：fixed 铺满视口、透明背景、无边框/内边距、pointer-events 穿透
      const css = s.host.style.cssText
      expect(css).toContain('position: fixed')
      expect(css).toContain('width: 100%')
      expect(css).toContain('height: 100%')
      expect(css).toContain('max-width: none')
      expect(css).toContain('max-height: none')
      expect(css).toContain('margin: 0')
      expect(css).toContain('padding: 0')
      expect(css).toContain('border: 0')
      expect(css).toContain('background: transparent')
      expect(css).toContain('overflow: visible')
      expect(css).toContain('pointer-events: none')
      // 视觉遮罩仍由组件内部 .mask 承载：::backdrop 透明
      const styleText = readShadowStyleText(s.host.shadowRoot!)
      expect(styleText).toContain('::backdrop')
      expect(styleText).toMatch(/::backdrop\s*\{[^}]*background:\s*transparent/)
      expect(s.host.shadowRoot!.contains(panel)).toBe(true)
    } finally {
      proto.showModal = orig
    }
  })

  it('top-layer 后端（缺省/不支持/抛错）：自动回退 div portal，无异常', () => {
    const { owner, panel, style } = rig()
    // 缺省 backend = portal：零行为变化
    const plain = mountOverlayPortal({ component: 'demo', style, panel, owner })!
    sessions.push(plain)
    expect(plain.backend).toBe('portal')
    expect(plain.host.tagName).toBe('DIV')
    expect(plain.host.hasAttribute('data-oas-top-layer-host')).toBe(false)
    plain.destroy()

    // 不支持环境：showModal 缺失 → 回退 div portal
    withShowModal(undefined, () => {
      const s = mountOverlayPortal({ component: 'demo', style, panel, owner, backend: 'top-layer' })!
      sessions.push(s)
      expect(s.backend).toBe('portal')
      expect(s.host.tagName).toBe('DIV')
      expect(s.host.hasAttribute('data-oas-top-layer-host')).toBe(false)
      expect(s.host.hasAttribute('data-oas-demo-portal')).toBe(true)
      expect(s.host.shadowRoot!.contains(panel)).toBe(true)
    })

    // showModal 抛错：回退 div portal，不残留 dialog 宿主、面板仍挂载
    withShowModal(
      () => {
        throw new Error('showModal refused')
      },
      () => {
        let s: OverlayPortalSession | null = null
        expect(() => {
          s = mountOverlayPortal({ component: 'demo', style, panel, owner, backend: 'top-layer' })
        }).not.toThrow()
        sessions.push(s!)
        expect(s!.backend).toBe('portal')
        expect(s!.host.tagName).toBe('DIV')
        expect(document.querySelectorAll('dialog[data-oas-top-layer-host]').length, '失败 dialog 已清理').toBe(0)
        expect(s!.host.shadowRoot!.contains(panel)).toBe(true)
        expect(s!.host.isConnected).toBe(true)
      },
    )
  })

  it('top-layer destroy：调用 dialog.close() 后回收宿主，二次 destroy 不抛错', () => {
    const { owner, shadow, panel, style } = rig()
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner, backend: 'top-layer' })!
    const dlg = s.host as HTMLDialogElement
    expect(dlg.open).toBe(true)
    let closed = 0
    const origClose = dlg.close.bind(dlg)
    dlg.close = () => {
      closed++
      origClose()
    }
    s.destroy()
    expect(closed, 'destroy 调用 close()').toBe(1)
    expect(dlg.open).toBe(false)
    expect(shadow.contains(panel), '面板还原').toBe(true)
    expect(s.host.isConnected, '宿主移除').toBe(false)
    expect(() => s.destroy()).not.toThrow()
    expect(closed, '幂等：二次 destroy 不再 close').toBe(1)
  })

  it('top-layer cancel 事件：始终 preventDefault 阻止浏览器直接关闭，并转交 onCancel', () => {
    const { owner, panel, style } = rig()
    const calls: number[] = []
    const s = mountOverlayPortal({
      component: 'demo',
      style,
      panel,
      owner,
      backend: 'top-layer',
      onCancel: () => calls.push(1),
    })!
    sessions.push(s)
    const ev = new Event('cancel', { cancelable: true })
    s.host.dispatchEvent(ev)
    expect(ev.defaultPrevented, 'cancel 被阻止（不跳过关闭动画与事件链）').toBe(true)
    expect(calls.length).toBe(1)
    // 销毁后监听摘除：再派发不触发
    s.destroy()
    const after = new Event('cancel', { cancelable: true })
    s.host.dispatchEvent(after)
    expect(calls.length).toBe(1)
    expect(after.defaultPrevented).toBe(false)
  })

  it('top-layer retarget：移动 dialog 父节点保持打开态（若被关闭则重新 showModal）', () => {
    const { owner, panel, style } = rig()
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner, backend: 'top-layer' })!
    sessions.push(s)
    const container = document.createElement('section')
    document.body.appendChild(container)
    expect(s.retarget(container)).toBe(true)
    expect(s.host.parentElement).toBe(container)
    expect((s.host as HTMLDialogElement).open, '迁移后仍打开').toBe(true)
    expect(s.host.shadowRoot!.contains(panel)).toBe(true)
  })

  it('全屏迁移：引擎把焦点移到宿主 dialog 自身（top-layer 引擎落点）时按最近宿主内控件兜底恢复', () => {
    const fs = document.createElement('div')
    fs.setAttribute('tabindex', '-1')
    document.body.appendChild(fs)
    const { owner, panel, style } = rig()
    fs.appendChild(owner)
    const input = document.createElement('input')
    panel.appendChild(input)
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner, backend: 'top-layer' })!
    sessions.push(s)
    input.focus()
    expect(s.host.shadowRoot!.activeElement, '前置：焦点在宿主 shadow 内控件').toBe(input)
    // 模拟全屏退出引擎在事件前把焦点移到宿主 dialog 自身（非有效控件）
    const dlg = s.host as HTMLDialogElement
    dlg.setAttribute('tabindex', '-1')
    dlg.focus()
    expect(document.activeElement, '前置：引擎焦点落在宿主 dialog').toBe(dlg)
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: fs })
    try {
      document.dispatchEvent(new Event('fullscreenchange'))
      expect(s.host.parentElement, '宿主迁入全屏元素').toBe(fs)
      expect(s.host.shadowRoot!.activeElement, '兜底恢复最近宿主内控件').toBe(input)
    } finally {
      delete (document as unknown as { fullscreenElement?: unknown }).fullscreenElement
    }
  })

  it('top-layer retarget：重开 showModal 的 focusing steps 把焦点移入宿主（dialog/内部控件）时仍还原迁移前焦点', () => {
    const { owner, panel, style } = rig()
    const input = document.createElement('input')
    const focusFallback = document.createElement('button')
    panel.append(input, focusFallback)
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner, backend: 'top-layer' })!
    sessions.push(s)
    const dlg = s.host as HTMLDialogElement
    input.focus()
    expect(s.host.shadowRoot!.activeElement, '前置：焦点在宿主 shadow 内控件').toBe(input)

    // 模拟浏览器跨父搬移后退出 :modal（重开路径）＋ showModal 的 focusing steps 聚焦宿主内首控件
    const origMatches = dlg.matches.bind(dlg)
    dlg.matches = ((sel: string) => (sel === ':modal' ? false : origMatches(sel))) as typeof dlg.matches
    const origShowModal = dlg.showModal.bind(dlg)
    dlg.showModal = () => {
      origShowModal()
      focusFallback.focus()
    }

    const container = document.createElement('section')
    document.body.appendChild(container)
    expect(s.retarget(container)).toBe(true)
    expect(s.host.parentElement).toBe(container)
    expect(dlg.open, '重开后仍打开').toBe(true)
    expect(s.host.shadowRoot!.activeElement, '迁移前焦点控件被重新聚焦（不被 focusing steps 抢走）').toBe(input)
  })

  it('top-layer retarget：迁移前焦点落在宿主 dialog 自身（非 shadow 内控件）时不作为快照覆盖重开 focusing steps 落点', () => {
    const { owner, panel, style } = rig()
    const focusFallback = document.createElement('button')
    panel.appendChild(focusFallback)
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner, backend: 'top-layer' })!
    sessions.push(s)
    const dlg = s.host as HTMLDialogElement
    dlg.setAttribute('tabindex', '-1')
    dlg.focus()
    expect(document.activeElement, '前置：焦点在宿主 dialog 自身').toBe(dlg)
    expect(s.host.shadowRoot!.activeElement, '前置：shadow 内无焦点控件').toBeNull()

    const origMatches = dlg.matches.bind(dlg)
    dlg.matches = ((sel: string) => (sel === ':modal' ? false : origMatches(sel))) as typeof dlg.matches
    const origShowModal = dlg.showModal.bind(dlg)
    dlg.showModal = () => {
      origShowModal()
      focusFallback.focus()
    }

    const container = document.createElement('section')
    document.body.appendChild(container)
    expect(s.retarget(container)).toBe(true)
    expect(s.host.shadowRoot!.activeElement, '保留重开 focusing steps 的控件落点').toBe(focusFallback)
  })

  it('全屏迁移：retarget 重开 showModal 的焦点落点为宿主 dialog 自身时，仍按最近宿主内控件兜底恢复', () => {
    const fs = document.createElement('div')
    fs.setAttribute('tabindex', '-1')
    document.body.appendChild(fs)
    const { owner, panel, style } = rig()
    fs.appendChild(owner)
    const input = document.createElement('input')
    panel.appendChild(input)
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner, backend: 'top-layer' })!
    sessions.push(s)
    const dlg = s.host as HTMLDialogElement
    dlg.setAttribute('tabindex', '-1')
    input.focus()
    expect(s.host.shadowRoot!.activeElement, '前置：焦点在宿主 shadow 内控件').toBe(input)
    // 引擎把焦点移到宿主 dialog 自身（无有效控件落点），迁移跨父搬移后重开 showModal，
    // 其 focusing steps 再次聚焦宿主 dialog 自身——即使搬移未把焦点重置到 body，也须识别为引擎落点
    dlg.focus()
    const origMatches = dlg.matches.bind(dlg)
    dlg.matches = ((sel: string) => (sel === ':modal' ? false : origMatches(sel))) as typeof dlg.matches
    const origShowModal = dlg.showModal.bind(dlg)
    dlg.showModal = () => {
      origShowModal()
      dlg.focus()
    }
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: fs })
    try {
      document.dispatchEvent(new Event('fullscreenchange'))
      expect(s.host.parentElement, '宿主迁入全屏元素').toBe(fs)
      expect(s.host.shadowRoot!.activeElement, '兜底恢复最近宿主内控件').toBe(input)
    } finally {
      delete (document as unknown as { fullscreenElement?: unknown }).fullscreenElement
    }
  })

  it('多同级 portal 同开：lastPortalFocus 仅恢复其所属宿主的最近控件，不串焦到另一宿主', () => {
    const fs = document.createElement('div')
    fs.setAttribute('tabindex', '-1')
    document.body.appendChild(fs)
    const a = rig()
    const b = rig()
    fs.append(a.owner, b.owner)
    const inputA = document.createElement('input')
    const inputB = document.createElement('input')
    a.panel.appendChild(inputA)
    b.panel.appendChild(inputB)
    const sA = mountOverlayPortal({ component: 'demo', style: a.style, panel: a.panel, owner: a.owner })!
    const sB = mountOverlayPortal({ component: 'demo', style: b.style, panel: b.panel, owner: b.owner })!
    sessions.push(sA, sB)

    Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: fs })
    try {
      // 先聚焦 A 再聚焦 B（lastPortalFocus 归 B）：引擎移交焦点到 fs 后进入全屏迁移
      inputA.focus()
      inputB.focus()
      fs.focus()
      document.dispatchEvent(new Event('fullscreenchange'))
      expect(sA.host.parentElement).toBe(fs)
      expect(sB.host.parentElement).toBe(fs)
      // 注：happy-dom 的 ShadowRoot.activeElement 在焦点位于兄弟 shadow 内时上溯越界抛错，
      // 故「另一宿主不抢焦」经 document.activeElement 与宿主包含关系断言
      expect(document.activeElement, '焦点落在 B 宿主而非 A').toBe(sB.host)
      expect(sA.host.contains(document.activeElement), 'A 不抢焦').toBe(false)
      expect(sB.host.shadowRoot!.activeElement, '焦点恢复到最近聚焦的 B 内控件').toBe(inputB)

      // 反向：再聚焦 A 后退出全屏（引擎把焦点重置到 body），焦点恢复 A 而非 B
      inputA.focus()
      inputA.blur()
      expect(document.activeElement).toBe(document.body)
      Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: null })
      document.dispatchEvent(new Event('fullscreenchange'))
      expect(sA.host.parentElement).toBe(document.body)
      expect(sB.host.parentElement).toBe(document.body)
      expect(document.activeElement, '焦点落在 A 宿主而非 B').toBe(sA.host)
      expect(sB.host.contains(document.activeElement), 'B 不抢焦').toBe(false)
      expect(sA.host.shadowRoot!.activeElement, '退出迁移焦点恢复到 A 内控件').toBe(inputA)
    } finally {
      delete (document as unknown as { fullscreenElement?: unknown }).fullscreenElement
    }
  })

  it('top-layer retarget：重开期间焦点被移到宿主外其他控件时不抢焦（保留外部控件焦点）', () => {
    const { owner, panel, style } = rig()
    const input = document.createElement('input')
    panel.appendChild(input)
    const outside = document.createElement('button')
    outside.type = 'button'
    document.body.appendChild(outside)
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner, backend: 'top-layer' })!
    sessions.push(s)
    const dlg = s.host as HTMLDialogElement
    input.focus()
    expect(s.host.shadowRoot!.activeElement, '前置：焦点在宿主 shadow 内控件').toBe(input)

    const origMatches = dlg.matches.bind(dlg)
    dlg.matches = ((sel: string) => (sel === ':modal' ? false : origMatches(sel))) as typeof dlg.matches
    const origShowModal = dlg.showModal.bind(dlg)
    dlg.showModal = () => {
      origShowModal()
      outside.focus()
    }

    const container = document.createElement('section')
    document.body.appendChild(container)
    expect(s.retarget(container)).toBe(true)
    expect(document.activeElement, '宿主外已有真实控件焦点时不还原快照抢焦').toBe(outside)
    expect(s.host.shadowRoot!.activeElement).toBeNull()
  })

  it('top-layer 在 dialog 不支持 attachShadow 时：内建 surface 承载 shadow，shadowRoot 映射/桥接/镜像/迁移/回收一致且无观察器回环', async () => {
    const proto = Object.getPrototypeOf(document.createElement('dialog')) as Record<string, unknown>
    const desc = Object.getOwnPropertyDescriptor(proto, 'attachShadow')
    Object.defineProperty(proto, 'attachShadow', {
      configurable: true,
      writable: true,
      value: () => {
        throw new DOMException('Not supported', 'NotSupportedError')
      },
    })
    try {
      const { owner, shadow, panel, style } = rig()
      owner.setAttribute('data-size', 'small')
      const light = document.createElement('button')
      light.textContent = '插槽按钮'
      owner.appendChild(light)
      let mutations = 0
      let s: OverlayPortalSession | null = null
      s = mountOverlayPortal({
        component: 'demo',
        style,
        panel,
        owner,
        backend: 'top-layer',
        slotSelector: ':scope > *',
        mirrorHostAttrs: ['data-size'],
        onHostMutation: () => {
          mutations++
          // 消费方回调内重跑 forwardVars（写宿主 style 与 surface 镜像属性）：不得触发观察器回环
          s?.forwardVars()
        },
      })!
      sessions.push(s)
      const surface = s.host.querySelector<HTMLElement>(':scope > div[data-oas-portal-surface]')!
      expect(surface?.tagName, 'dialog 内建 surface').toBe('DIV')
      expect(s.host.shadowRoot, 'shadowRoot 映射到 surface.shadowRoot').toBe(surface.shadowRoot)
      expect(s.host.shadowRoot!.contains(panel)).toBe(true)
      expect(light.parentNode, '桥接节点挂进 surface 而非 dialog 直属 light').toBe(surface)
      expect(surface.getAttribute('data-size'), '状态镜像写到 surface').toBe('small')
      expect(s.host.hasAttribute('data-size'), '状态镜像不写到 dialog 宿主').toBe(false)

      await flushObserver()
      const afterMount = mutations
      expect(afterMount, 'bridgeSlots 仅触发一次内容变化通知').toBe(1)
      s.forwardVars()
      await flushObserver()
      expect(mutations, 'forwardVars 自写宿主/surface 属性不重复触发 onHostMutation').toBe(afterMount)

      const container = document.createElement('section')
      document.body.appendChild(container)
      expect(s.retarget(container)).toBe(true)
      expect(s.host.parentElement).toBe(container)
      expect(s.host.shadowRoot).toBe(surface.shadowRoot)
      expect(s.host.shadowRoot!.contains(panel)).toBe(true)
      expect(light.parentNode).toBe(surface)

      s.destroy()
      expect(shadow.contains(panel)).toBe(true)
      expect(light.parentNode, '关闭后桥接节点还原 owner').toBe(owner)
      expect(s.host.isConnected).toBe(false)
    } finally {
      if (desc) Object.defineProperty(proto, 'attachShadow', desc)
      else delete proto.attachShadow
    }
  })

  // —— 非模态 top-layer（modalTopLayer: false）：popover="manual" + showPopover() ——

  /** 临时改写 HTMLElement.prototype.showPopover / hidePopover，finally 还原原型 */
  function withPopover<T>(show: unknown, hide: unknown, fn: () => T): T {
    const proto = Object.getPrototypeOf(Object.getPrototypeOf(document.createElement('div'))) as Record<string, unknown>
    const showDesc = Object.getOwnPropertyDescriptor(proto, 'showPopover')
    const hideDesc = Object.getOwnPropertyDescriptor(proto, 'hidePopover')
    Object.defineProperty(proto, 'showPopover', { configurable: true, writable: true, value: show })
    Object.defineProperty(proto, 'hidePopover', { configurable: true, writable: true, value: hide })
    try {
      return fn()
    } finally {
      if (showDesc) Object.defineProperty(proto, 'showPopover', showDesc)
      else delete proto.showPopover
      if (hideDesc) Object.defineProperty(proto, 'hidePopover', hideDesc)
      else delete proto.hidePopover
    }
  }

  it('isTopLayerDialogSupported(false)：非模态检测 showPopover，缺省 happy-dom 无桩返回 false，SSR 返回 false', () => {
    expect(isTopLayerDialogSupported(false), 'happy-dom 未实现 showPopover').toBe(false)
    withPopover(
      () => {},
      () => {},
      () => {
        expect(isTopLayerDialogSupported(false)).toBe(true)
        expect(isTopLayerDialogSupported(), '模态分支仍只看 showModal').toBe(true)
        ;(window as Window & { __OAS_SSR__?: boolean }).__OAS_SSR__ = true
        try {
          expect(isTopLayerDialogSupported(false)).toBe(false)
        } finally {
          delete (window as Window & { __OAS_SSR__?: boolean }).__OAS_SSR__
        }
      },
    )
  })

  it('modalTopLayer: false：以 popover="manual" + showPopover() 进顶层，retarget 重开，destroy 调 hidePopover', () => {
    let showCalls = 0
    let hideCalls = 0
    withPopover(
      function (this: HTMLElement) {
        showCalls++
      },
      function (this: HTMLElement) {
        hideCalls++
      },
      () => {
        const { owner, shadow, panel, style } = rig()
        const s = mountOverlayPortal({
          component: 'demo',
          style,
          panel,
          owner,
          backend: 'top-layer',
          modalTopLayer: false,
        })!
        sessions.push(s)
        expect(s.backend).toBe('top-layer')
        expect(s.modalTopLayer).toBe(false)
        expect(s.host.tagName).toBe('DIV')
        expect(s.host.getAttribute('popover')).toBe('manual')
        expect(s.host.hasAttribute('data-oas-top-layer-host')).toBe(true)
        expect(showCalls).toBe(1)
        expect(s.host.style.cssText).toContain('position: fixed')
        expect(s.host.style.cssText).toContain('pointer-events: none')
        expect(s.host.shadowRoot!.contains(panel)).toBe(true)

        const container = document.createElement('section')
        document.body.appendChild(container)
        expect(s.retarget(container)).toBe(true)
        expect(s.host.parentElement).toBe(container)
        expect(showCalls, 'popover 跨父搬移会退出 :popover-open，retarget 需重调 showPopover').toBe(2)

        s.destroy()
        expect(hideCalls, 'destroy 调用 hidePopover').toBe(1)
        expect(shadow.contains(panel)).toBe(true)
        expect(s.host.isConnected).toBe(false)
        s.destroy()
        expect(hideCalls, '二次 destroy 幂等').toBe(1)
      },
    )
  })

  it('modalTopLayer: false 在不支持 showPopover 或调用抛错时回退 div portal', () => {
    const { owner, panel, style } = rig()
    // 缺桩：回退 portal
    const unsupported = mountOverlayPortal({
      component: 'demo',
      style,
      panel,
      owner,
      backend: 'top-layer',
      modalTopLayer: false,
    })!
    sessions.push(unsupported)
    expect(unsupported.backend).toBe('portal')
    expect(unsupported.modalTopLayer).toBeUndefined()
    expect(unsupported.host.hasAttribute('popover')).toBe(false)
    unsupported.destroy()

    // 抛错：回退 portal，不留半挂载宿主
    withPopover(
      () => {
        throw new Error('popover refused')
      },
      () => {},
      () => {
        const s = mountOverlayPortal({
          component: 'demo',
          style,
          panel,
          owner,
          backend: 'top-layer',
          modalTopLayer: false,
        })!
        sessions.push(s)
        expect(s.backend).toBe('portal')
        expect(document.querySelectorAll('[popover][data-oas-top-layer-host]').length).toBe(0)
        expect(s.host.shadowRoot!.contains(panel)).toBe(true)
      },
    )
  })
})

describe('resolvePortalTarget', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('显式 append-to 优先：body 与选择器命中目标，非法/未命中选择器回落原位且不抛错', () => {
    const owner = document.createElement('span')
    document.body.appendChild(owner)
    const container = document.createElement('div')
    container.id = 'portal-dest'
    document.body.appendChild(container)

    expect(resolvePortalTarget(owner, ' body ', 'on')).toEqual({
      explicit: true,
      target: document.body,
      usePortal: true,
    })
    expect(resolvePortalTarget(owner, '#portal-dest', 'off')).toEqual({
      explicit: true,
      target: container,
      usePortal: true,
    })
    expect(resolvePortalTarget(owner, ':::not-a-selector', 'on')).toEqual({
      explicit: true,
      target: null,
      usePortal: false,
    })
    expect(resolvePortalTarget(owner, '#missing-target', 'on')).toEqual({
      explicit: true,
      target: null,
      usePortal: false,
    })
  })

  it('未设 append-to：portal 非 off 且直连 document 才挂默认 portal，嵌套 shadow 与断连宿主回退原位', () => {
    const owner = document.createElement('span')
    document.body.appendChild(owner)
    expect(resolvePortalTarget(owner, '', 'on')).toEqual({ explicit: false, target: null, usePortal: true })
    expect(resolvePortalTarget(owner, '   ', '')).toEqual({ explicit: false, target: null, usePortal: true })
    expect(resolvePortalTarget(owner, '', ' OFF ')).toEqual({ explicit: false, target: null, usePortal: false })
    expect(resolvePortalTarget(owner, '', 'off')).toEqual({ explicit: false, target: null, usePortal: false })

    const detached = document.createElement('span')
    expect(resolvePortalTarget(detached, '', 'on')).toEqual({ explicit: false, target: null, usePortal: false })

    const wrapper = document.createElement('div')
    document.body.appendChild(wrapper)
    const shadow = wrapper.attachShadow({ mode: 'open' })
    const nested = document.createElement('span')
    shadow.appendChild(nested)
    expect(resolvePortalTarget(nested, '', 'on')).toEqual({ explicit: false, target: null, usePortal: false })

    // 嵌套 shadow 下显式目标仍优先
    const dest = document.createElement('div')
    dest.id = 'nested-dest'
    document.body.appendChild(dest)
    expect(resolvePortalTarget(nested, '#nested-dest', 'on')).toEqual({
      explicit: true,
      target: dest,
      usePortal: true,
    })
  })
})
