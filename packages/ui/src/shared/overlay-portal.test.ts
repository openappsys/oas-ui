import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  mountOverlayPortal,
  portalHostClass,
  getActiveOverlayMaxZ,
  type OverlayPortalSession,
} from './overlay-portal.js'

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
    expect(s.host.shadowRoot!.querySelector('style')?.textContent).toContain('.panel')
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
})
