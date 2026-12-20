import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, dirname, basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mountOverlayPortal, PORTAL_FORWARDED_EVENTS, type OverlayPortalSession } from './overlay-portal.js'

/**
 * portal 桥接子树冒泡事件回传（owner 断链修复）：
 *
 * `bridgeSlots()` 把 owner 的 light DOM 子节点物理搬进 portal 宿主后，桥接子节点的
 * 冒泡事件（原生 click / change 与本库 oas-* 自定义事件）物理祖先链不再经过 owner——
 * 宿主 owner 上的事件委托与框架根容器（如应用挂载根）的事件委托同时失联。
 * 本套测试固化「转发回传」契约：
 * - 桥接子树冒泡事件在 owner 与外层容器均可达（detail / composedPath / 取消语义同步）；
 * - 非冒泡不转发、面板自身不误转发、未命中 slotSelector 不双发、destroy 重开不叠监听；
 * - 转发事件清单（原生全集 + oas-* 冒泡全集）与源码静态扫描对账，防未来漏登记。
 */

/** 组装桥接场景：外层容器（模拟框架挂载根）> owner（组件元素语义）> light 桥接子树 */
function rigBridge() {
  const root = document.createElement('div')
  root.className = 'app-root'
  document.body.appendChild(root)
  const owner = document.createElement('div')
  const shadow = owner.attachShadow({ mode: 'open' })
  shadow.innerHTML = `<style>.panel{color:var(--oas-x,red)}</style><div class="panel" part="panel"><slot></slot></div>`
  root.appendChild(owner)
  const wrap = document.createElement('div')
  wrap.className = 'slot-content'
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.textContent = '插槽按钮'
  wrap.appendChild(btn)
  owner.appendChild(wrap)
  const panel = shadow.querySelector<HTMLElement>('.panel')!
  return { root, owner, shadow, panel, wrap, btn }
}

/** 挂载全量桥接会话（`:scope > *`：搬走 owner 全部 light 子节点，modal/drawer 默认形态） */
function mountFullBridge(owner: HTMLElement, panel: HTMLElement, style = '.panel{color:var(--oas-x,red)}') {
  return mountOverlayPortal({
    component: 'demo-fwd',
    style,
    panel,
    owner,
    slotSelector: ':scope > *',
  })!
}

describe('shared/overlay-portal 桥接事件回传', () => {
  let sessions: OverlayPortalSession[] = []

  beforeEach(() => {
    sessions = []
  })

  afterEach(() => {
    for (const s of sessions) s.destroy()
    document.body.innerHTML = ''
  })

  it('桥接子节点 oas-change 与原生 click 冒泡可达 owner 与外层容器', () => {
    const { root, owner, panel, wrap, btn } = rigBridge()
    const s = mountFullBridge(owner, panel)
    sessions.push(s)
    // 前提：节点确已物理搬入 portal 宿主（脱离 owner 物理子树）
    expect(owner.contains(wrap), '桥接生效：wrap 已搬离 owner').toBe(false)
    expect(s.host.contains(wrap), 'wrap 在 portal 宿主内').toBe(true)

    const ownerChanges: CustomEvent[] = []
    owner.addEventListener('oas-change', (e) => ownerChanges.push(e as CustomEvent))
    const rootClicks: Event[] = []
    root.addEventListener('click', (e) => rootClicks.push(e))

    // 本库自定义冒泡事件（emit 形态：bubbles + composed + detail）
    btn.dispatchEvent(
      new CustomEvent('oas-change', { bubbles: true, composed: true, detail: { checked: false, value: 'price' } }),
    )
    expect(ownerChanges.length, 'owner 收到 oas-change 恰 1 次').toBe(1)

    // 原生 click（用户真实点击形态）
    btn.click()
    expect(rootClicks.length, '外层容器（框架挂载根）委托收到 click').toBe(1)
  })

  it('转发副本保留 detail 原样、composedPath 含原目标与 owner', () => {
    const { root, owner, panel, btn } = rigBridge()
    const s = mountFullBridge(owner, panel)
    sessions.push(s)
    const atOwner: CustomEvent[] = []
    const atRoot: CustomEvent[] = []
    // 监听方视角断言：composedPath / target / currentTarget 均在监听函数内读取（事件传播中，
    // eventPhase 非 NONE——这是监听方的标准读取时机；传播结束后的读取拿到的是传播安全路径，
    // 见实现注释取舍）
    let pathFirst: EventTarget | null = null
    let pathHasOwner = false
    let pathHasRoot = false
    let targetAtOwner: EventTarget | null = null
    let targetAtRoot: EventTarget | null = null
    owner.addEventListener('oas-change', (e) => {
      const path = e.composedPath()
      pathFirst = path[0] ?? null
      pathHasOwner = path.includes(owner)
      pathHasRoot = path.includes(root)
      targetAtOwner = e.target
      expect(e.currentTarget, 'owner 监听内 currentTarget 为 owner').toBe(owner)
      atOwner.push(e as CustomEvent)
    })
    root.addEventListener('oas-change', (e) => {
      targetAtRoot = e.target
      expect(e.currentTarget, '外层容器监听内 currentTarget 为容器').toBe(root)
      atRoot.push(e as CustomEvent)
    })

    btn.dispatchEvent(
      new CustomEvent('oas-change', { bubbles: true, composed: true, detail: { checked: false, value: 'price' } }),
    )
    expect(atOwner.length, 'owner 恰好收到 1 次').toBe(1)
    expect(atRoot.length, '外层容器恰好收到 1 次').toBe(1)
    const atOwnerEvent = atOwner[0]!
    expect(atOwnerEvent.detail, 'detail 原样透传').toEqual({ checked: false, value: 'price' })
    expect(pathFirst, 'composedPath[0] 为原始触发元素').toBe(btn)
    expect(pathHasOwner, 'composedPath 包含 owner（逻辑链保真）').toBe(true)
    expect(pathHasRoot, 'composedPath 包含外层容器').toBe(true)
    expect(targetAtOwner, 'owner 监听内 target 为桥接子节点（非 owner 自身）').toBe(btn)
    expect(targetAtRoot, '外层容器监听内 target 为桥接子节点').toBe(btn)
  })

  it('owner 侧 preventDefault 回传原事件（dispatchEvent 返回 false）', () => {
    const { owner, panel, btn } = rigBridge()
    const s = mountFullBridge(owner, panel)
    sessions.push(s)
    owner.addEventListener('oas-change', (e) => e.preventDefault())
    const original = new CustomEvent('oas-change', {
      bubbles: true,
      composed: true,
      cancelable: true,
      detail: 'x',
    })
    const notPrevented = btn.dispatchEvent(original)
    expect(notPrevented, 'owner 已拦截 → dispatchEvent 返回 false').toBe(false)
    expect(original.defaultPrevented, '原事件 defaultPrevented 同步为 true').toBe(true)
  })

  it('owner 侧 stopPropagation 拦断：外层容器与 document 不再收到', () => {
    const { root, owner, panel, btn } = rigBridge()
    const s = mountFullBridge(owner, panel)
    sessions.push(s)
    owner.addEventListener('oas-change', (e) => e.stopPropagation())
    const rootSeen: Event[] = []
    root.addEventListener('oas-change', (e) => rootSeen.push(e))
    const docSeen: Event[] = []
    document.addEventListener('oas-change', (e) => docSeen.push(e))
    btn.dispatchEvent(new CustomEvent('oas-change', { bubbles: true, composed: true, detail: null }))
    expect(rootSeen.length, 'owner 已拦截 → 外层容器收不到').toBe(0)
    expect(docSeen.length, 'owner 已拦截 → document 收不到（原事件同步停播）').toBe(0)
  })

  it('slotSelector 未命中节点时不挂转发监听（懒挂接：首次实际桥接才挂）', () => {
    const root = document.createElement('div')
    document.body.appendChild(root)
    const owner = document.createElement('div')
    const shadow = owner.attachShadow({ mode: 'open' })
    shadow.innerHTML = `<style>.panel{}</style><div class="panel" part="panel"><slot name="content"></slot></div>`
    root.appendChild(owner)
    const panel = shadow.querySelector<HTMLElement>('.panel')!
    // slotSelector 匹配 0 个节点（tooltip/select 等浮层常见形态）：零桥接零监听开销
    const s = mountOverlayPortal({
      component: 'demo-fwd',
      style: '.panel{}',
      panel,
      owner,
      slotSelector: '[slot="content"]',
    })!
    sessions.push(s)
    const spy = vi.spyOn(s.host, 'addEventListener')
    s.bridgeSlots() // 幂等重跑仍 0 命中
    expect(spy, '0 命中不产生任何转发监听挂接').not.toHaveBeenCalled()
    spy.mockRestore()
    // 行为面：宿主子树内事件不经转发到达 owner（无桥接无转发通道）
    const seen: Event[] = []
    owner.addEventListener('oas-ghost', (e) => seen.push(e))
    s.host
      .shadowRoot!.querySelector<HTMLElement>('.panel')!
      .dispatchEvent(new CustomEvent('oas-ghost', { bubbles: true, composed: true }))
    expect(seen.length, '无桥接时面板事件不转发').toBe(0)

    // 动态命中：后续挂入命中节点并重跑桥接 → 0→1 懒挂接生效，转发可用
    const node = document.createElement('div')
    node.setAttribute('slot', 'content')
    const nodeBtn = document.createElement('button')
    node.appendChild(nodeBtn)
    owner.appendChild(node)
    const attachSpy = vi.spyOn(s.host, 'addEventListener')
    s.bridgeSlots()
    expect(attachSpy, '首次实际桥接即挂接转发监听').toHaveBeenCalled()
    attachSpy.mockRestore()
    const clicks: Event[] = []
    owner.addEventListener('click', (e) => clicks.push(e))
    nodeBtn.click()
    expect(clicks.length, '懒挂接后桥接子树事件正常转发恰 1 次').toBe(1)
    expect(clicks[0]!.target, '转发副本 target 为事件源节点').toBe(nodeBtn)
  })

  it('owner 自身事件与桥接子节点转发可经 e.target === owner 区分', () => {
    const { root, owner, panel, btn } = rigBridge()
    const s = mountFullBridge(owner, panel)
    sessions.push(s)
    // 模拟组容器语义：组自身派发的事件 target 为 owner，桥接子项冒泡的转发副本 target 为
    // 子节点——监听方以 target 区分两者（组内子项监听 e.target === el 早退不误回环）
    const selfClicks: Event[] = []
    const childClicks: Event[] = []
    owner.addEventListener('click', (e) => {
      if (e.target === owner) selfClicks.push(e)
      else childClicks.push(e)
    })
    let rootTargets: Array<EventTarget | null> = []
    root.addEventListener('click', (e) => {
      rootTargets.push(e.target)
      expect(e.currentTarget, '外层容器监听内 currentTarget 为容器自身').toBe(root)
    })

    owner.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true })) // owner 自身派发
    btn.click() // 桥接子节点冒泡（经转发回传）
    expect(selfClicks.length, 'owner 自身事件按 target 归类为自身').toBe(1)
    expect(selfClicks[0]!.target, 'owner 自身事件 target 为 owner').toBe(owner)
    expect(childClicks.length, '桥接子节点事件按 target 归类为子项').toBe(1)
    expect(childClicks[0]!.target, '桥接子节点转发副本 target 为子节点').toBe(btn)
    expect(rootTargets, '外层容器按到达序区分两类事件源（自身 / 桥接子节点）').toEqual([owner, btn])
  })

  it('fs===owner 形态挂载后 retarget 迁出补挂转发（退出全屏迁回 body 不断链）', () => {
    const root = document.createElement('div')
    document.body.appendChild(root)
    const owner = document.createElement('div')
    const shadow = owner.attachShadow({ mode: 'open' })
    shadow.innerHTML = `<style>.panel{}</style><div class="panel" part="panel"><slot></slot></div>`
    root.appendChild(owner)
    const wrap = document.createElement('div')
    const btn = document.createElement('button')
    btn.type = 'button'
    wrap.appendChild(btn)
    owner.appendChild(wrap)
    const panel = shadow.querySelector<HTMLElement>('.panel')!
    // 模拟 fs===owner 形态：宿主挂进 owner.shadowRoot（全屏元素为组件自身的挂载形态）
    const s = mountOverlayPortal({
      component: 'demo-fwd',
      style: '.panel{}',
      panel,
      owner,
      slotSelector: ':scope > *',
      target: owner.shadowRoot as unknown as HTMLElement,
    })!
    sessions.push(s)
    expect(s.host.parentNode, '宿主挂进 owner.shadowRoot（形态前提）').toBe(shadow)
    s.bridgeSlots()
    expect(owner.contains(wrap), '桥接生效').toBe(false)

    // 形态内：handler 在宿主处截断原事件，统一由克隆从 owner 向上回传，恰 1 次
    const beforeClicks: Event[] = []
    owner.addEventListener('click', (e) => beforeClicks.push(e))
    btn.click()
    expect(beforeClicks.length, 'fs===owner 形态内经转发恰 1 次（原事件截断不双收）').toBe(1)
    expect(beforeClicks[0]!.target, '形态内转发 target 为桥接子节点').toBe(btn)

    // 迁出 owner.shadowRoot（退出全屏迁回 body）：监听随宿主保留，转发持续不断链
    expect(s.retarget(document.body), 'retarget 迁出成功').toBe(true)
    expect(s.host.parentNode, '宿主已迁至 body').toBe(document.body)
    const afterClicks: Event[] = []
    const rootClicks: Event[] = []
    owner.addEventListener('click', (e) => afterClicks.push(e))
    root.addEventListener('click', (e) => rootClicks.push(e))
    btn.click()
    expect(afterClicks.length, '迁出后 owner 经转发恰 1 次').toBe(1)
    expect(afterClicks[0]!.target, '转发副本 target 为事件源节点').toBe(btn)
    expect(rootClicks.length, '迁出后外层容器经转发恰 1 次').toBe(1)

    // 迁回 owner.shadowRoot（重新全屏）：转发继续（原事件截断 + 克隆回传），恰 1 次不双发
    expect(s.retarget(shadow), 'retarget 迁回成功').toBe(true)
    const backClicks: Event[] = []
    owner.addEventListener('click', (e) => backClicks.push(e))
    btn.click()
    expect(backClicks.length, '迁回后经转发恰 1 次（原事件截断不双发）').toBe(1)
    expect(backClicks[0]!.target, '迁回后转发 target 仍为桥接子节点').toBe(btn)
  })

  it('混合形态嵌套：外层 fs===owner + 内层 body portal，change 与 click 逐层回传', () => {
    // 外层 M：宿主挂 M.shadowRoot（fs===owner）；内层 P：宿主挂 body。
    // 内层克隆的语义链经 ShadowRoot.host 上溯会含外层 owner——重入守卫若按路径判 owner
    // 会把内层事件误判为「已送达外层」，导致外层与 #root 失联（会话级 ownClones 回归）
    const rootM = document.createElement('div')
    document.body.appendChild(rootM)
    const mOwner = document.createElement('div')
    const mShadow = mOwner.attachShadow({ mode: 'open' })
    mShadow.innerHTML = `<style>.panel{}</style><div class="panel" part="panel"><slot></slot></div>`
    const mPanel = mShadow.querySelector<HTMLElement>('.panel')!
    const pOwner = document.createElement('div')
    const pShadow = pOwner.attachShadow({ mode: 'open' })
    pShadow.innerHTML = `<style>.panel{}</style><div class="panel" part="panel"><slot name="content"></slot></div>`
    const pPanel = pShadow.querySelector<HTMLElement>('.panel')!
    const content = document.createElement('div')
    content.setAttribute('slot', 'content')
    const btn = document.createElement('button')
    btn.type = 'button'
    content.appendChild(btn)
    pOwner.appendChild(content)
    mOwner.appendChild(pOwner)
    rootM.appendChild(mOwner)
    const sm = mountOverlayPortal({
      component: 'demo-fwd-m',
      style: '.panel{}',
      panel: mPanel,
      owner: mOwner,
      slotSelector: ':scope > *',
      target: mOwner.shadowRoot as unknown as HTMLElement,
    })!
    const sp = mountOverlayPortal({
      component: 'demo-fwd-p',
      style: '.panel{}',
      panel: pPanel,
      owner: pOwner,
      slotSelector: '[slot="content"]',
    })!
    sessions.push(sm, sp)
    expect(sm.host.parentNode, '外层宿主在 M.shadowRoot 内（fs===owner 前提）').toBe(mShadow)
    expect(sm.host.contains(pOwner), '外层已桥接内层').toBe(true)
    expect(sp.host.contains(content), '内层已桥接内容按钮').toBe(true)

    const atP: Event[] = []
    const atMClicks: Array<{ target: EventTarget | null }> = []
    const atMChanges: Event[] = []
    const atRoot: Event[] = []
    pOwner.addEventListener('click', (e) => atP.push(e))
    mOwner.addEventListener('click', (e) => atMClicks.push({ target: e.target }))
    mOwner.addEventListener('change', (e) => atMChanges.push(e))
    rootM.addEventListener('click', (e) => atRoot.push(e))

    // composed click：P → M → #root 各恰 1 次，M 的 target 为 P 的桥接子节点
    btn.click()
    expect(atP.length, 'click 内层恰 1 次').toBe(1)
    expect(atMClicks.length, 'click 外层恰 1 次（内层克隆不被误判已送达）').toBe(1)
    expect(atMClicks[0]!.target, '外层监听内 target 为内层桥接子节点').toBe(btn)
    expect(atRoot.length, 'click 外层容器恰 1 次').toBe(1)

    // 非 composed change：同样逐层回传
    btn.dispatchEvent(new Event('change', { bubbles: true }))
    expect(atMChanges.length, 'change 外层恰 1 次').toBe(1)
    expect(atMChanges[0]!.target, 'change 外层 target 为内层桥接子节点').toBe(btn)
  })

  it('恢复移动事件：pointermove 冒泡转发且坐标字段保真', () => {
    const { root, owner, panel, btn } = rigBridge()
    const s = mountFullBridge(owner, panel)
    sessions.push(s)
    const atOwner: PointerEvent[] = []
    const atRoot: PointerEvent[] = []
    owner.addEventListener('pointermove', (e) => atOwner.push(e as PointerEvent))
    root.addEventListener('pointermove', (e) => atRoot.push(e as PointerEvent))
    btn.dispatchEvent(
      new PointerEvent('pointermove', { bubbles: true, composed: true, pointerId: 1, clientX: 12, clientY: 34 }),
    )
    expect(atOwner.length, 'owner 恰 1 次').toBe(1)
    expect(atRoot.length, '外层容器恰 1 次').toBe(1)
    expect(atOwner[0]!.clientX, 'clientX 保真').toBe(12)
    expect(atOwner[0]!.clientY, 'clientY 保真').toBe(34)
    expect(atOwner[0]!.pointerId, 'pointerId 保真').toBe(1)
    expect(atOwner[0]!.target, 'target 为事件源节点').toBe(btn)
  })

  it('composedPath 返回副本：监听方修改不影响后续监听', () => {
    const { root, owner, panel, btn, wrap } = rigBridge()
    const s = mountFullBridge(owner, panel)
    sessions.push(s)
    const first: EventTarget[] = []
    const second: EventTarget[] = []
    owner.addEventListener('click', (e) => {
      const p = e.composedPath()
      first.push(...p)
      p.length = 0 // 第一个监听清空共享数组
    })
    owner.addEventListener('click', (e) => second.push(...e.composedPath()))
    btn.click()
    // 精确语义路径（happy-dom 形态）：src 前缀保留事件源与宿主间的中间包裹层（wrap），
    // 后接 owner 影子感知逻辑链至 window——共 [btn, wrap, owner, root, body, html, document, window]
    expect(first, '第一个监听读到完整语义路径').toEqual([
      btn,
      wrap,
      owner,
      root,
      document.body,
      document.documentElement,
      document,
      window,
    ])
    expect(second, '第二个监听不受第一个监听的修改影响（副本语义）').toEqual(first)
  })

  it('转发克隆 composedPath 完整保留事件源与宿主间的中间逻辑祖先链', () => {
    const root = document.createElement('div')
    document.body.appendChild(root)
    const owner = document.createElement('div')
    const shadow = owner.attachShadow({ mode: 'open' })
    shadow.innerHTML = `<style>.panel{}</style><div class="panel" part="panel"><slot></slot></div>`
    root.appendChild(owner)
    // 中间自定义元素（带 shadow slot 的浮层形态）：其 light DOM 内多层包裹事件源——模拟
    // 「curtain 桥接 popover、popover 插槽内按钮」的真实嵌套。宿主监听方的外点/包含判定依赖
    // composedPath 含自身与完整中间世系，转发克隆不得截断
    if (customElements.get('mid-host-fwd') == null) {
      customElements.define(
        'mid-host-fwd',
        class extends HTMLElement {
          constructor() {
            super()
            this.attachShadow({ mode: 'open' }).innerHTML = '<div class="mid-frame"><slot></slot></div>'
          }
        },
      )
    }
    const mid = document.createElement('mid-host-fwd')
    const midInner = document.createElement('div')
    midInner.className = 'mid'
    const btn = document.createElement('button')
    btn.type = 'button'
    midInner.appendChild(btn)
    mid.appendChild(midInner)
    owner.appendChild(mid)
    const panel = shadow.querySelector<HTMLElement>('.panel')!
    const s = mountFullBridge(owner, panel)
    sessions.push(s)
    expect(s.host.contains(mid), '中间组件已桥接进宿主').toBe(true)

    let path: EventTarget[] = []
    let seenTarget: EventTarget | null = null
    owner.addEventListener('click', (e) => {
      path = e.composedPath()
      seenTarget = e.target
    })
    btn.click()
    expect(seenTarget, '监听内 target 为事件源').toBe(btn)
    // 精确序列（happy-dom 形态：composedPath 不含 slot/shadowRoot 世系；真实浏览器前缀更完整，
    // 语义契约一致——「事件源 → 宿主」间中间祖先不截断、owner 逻辑链与 window 收尾）：
    // [btn, midInner, mid, owner, root, body, html, document, window]
    expect(path).toEqual([btn, midInner, mid, owner, root, document.body, document.documentElement, document, window])
  })

  it('桥接子组件内部原生事件回传（C2：shadow 内原生事件不被 contains 丢弃）', () => {
    const root = document.createElement('div')
    document.body.appendChild(root)
    const owner = document.createElement('div')
    const shadow = owner.attachShadow({ mode: 'open' })
    shadow.innerHTML = `<style>.panel{}</style><div class="panel" part="panel"><slot></slot></div>`
    root.appendChild(owner)
    // 桥接元素自带 shadowRoot（内部按钮即「shadow 子组件的原生事件源」——如 oas-checkbox 内
    // input）：contains 跨 shadow 为 false，转发归属判定不得因此丢弃
    if (customElements.get('inner-host-fwd') == null) {
      customElements.define(
        'inner-host-fwd',
        class extends HTMLElement {
          constructor() {
            super()
            this.attachShadow({ mode: 'open' }).innerHTML = '<button class="inner" type="button">内部按钮</button>'
          }
        },
      )
    }
    const widget = document.createElement('inner-host-fwd')
    owner.appendChild(widget)
    const panel = shadow.querySelector<HTMLElement>('.panel')!
    const s = mountFullBridge(owner, panel)
    sessions.push(s)
    expect(s.host.contains(widget), '桥接生效').toBe(true)
    const ownerClicks: Event[] = []
    const rootClicks: Event[] = []
    let ownerTarget: EventTarget | null = null
    // composedPath / target 在监听内读取（传播中 eventPhase 非 NONE，监听方标准读取时机；
    // 传播结束后读取拿到的是 owner 居首的逻辑链，见 overlay-portal.ts 取舍注释）
    let srcFirst: EventTarget | null = null
    let pathHasWidget = false
    // 引擎能力探测（capture 探针）：事件从 shadow 内源节点冒泡时，真实浏览器在跨 widget
    // shadow 边界后将 target 重定向为 widget；happy-dom 恒保持最内层源节点。探针只读不拦
    let engineRetargets = false
    const probe = (e: Event): void => {
      engineRetargets = e.target === widget
    }
    widget.addEventListener('click', probe, true)
    owner.addEventListener('click', (e) => {
      const p = e.composedPath()
      srcFirst = p[0] ?? null
      pathHasWidget = p.includes(widget)
      ownerTarget = e.target
      ownerClicks.push(e)
    })
    root.addEventListener('click', (e) => rootClicks.push(e))
    widget.shadowRoot!.querySelector('button')!.click()
    expect(ownerClicks.length, '内部原生 click 经转发恰 1 次').toBe(1)
    expect(rootClicks.length, '外层容器恰 1 次').toBe(1)
    // 严格单一期望：按探针判定的引擎行为取唯一目标值，禁止析取模糊通过
    const innerBtn = widget.shadowRoot!.querySelector('button')
    const expectedTarget = engineRetargets ? widget : innerBtn
    expect(ownerTarget, 'target 严格等于引擎重定向后的唯一期望值').toBe(expectedTarget)
    expect(srcFirst, 'composedPath[0] 为最内层源节点').toBe(innerBtn)
    expect(pathHasWidget, 'composedPath 含桥接子组件').toBe(true)
  })

  it('body 与 document 冒泡恰各 1 次（C3：公共祖先不双收）', () => {
    const { root, owner, panel, btn } = rigBridge()
    const s = mountFullBridge(owner, panel)
    sessions.push(s)
    const counts = { owner: 0, root: 0, body: 0, document: 0 }
    owner.addEventListener('click', () => counts.owner++)
    root.addEventListener('click', () => counts.root++)
    document.body.addEventListener('click', () => counts.body++)
    document.addEventListener('click', () => counts.document++)
    btn.click()
    expect(counts.owner, 'owner 恰 1 次').toBe(1)
    expect(counts.root, '外层容器恰 1 次').toBe(1)
    expect(counts.body, 'body 恰 1 次（原事件截断改由克隆沿 owner 逻辑链冒泡）').toBe(1)
    expect(counts.document, 'document 恰 1 次').toBe(1)
  })

  it('嵌套 portal 逐层回传（C4：内层克隆经外层宿主逐层上抛）', () => {
    const rootM = document.createElement('div')
    document.body.appendChild(rootM)
    // 内层 P：普通组件元素语义（桥接 [slot=content] 内容按钮）
    const pOwner = document.createElement('div')
    const pShadow = pOwner.attachShadow({ mode: 'open' })
    pShadow.innerHTML = `<style>.panel{}</style><div class="panel" part="panel"><slot name="content"></slot></div>`
    const pPanel = pShadow.querySelector<HTMLElement>('.panel')!
    const content = document.createElement('div')
    content.setAttribute('slot', 'content')
    const btn = document.createElement('button')
    btn.type = 'button'
    content.appendChild(btn)
    pOwner.appendChild(content)
    // 外层 M：桥接 P（P 成为 M 的桥接子树节点）
    const mOwner = document.createElement('div')
    const mShadow = mOwner.attachShadow({ mode: 'open' })
    mShadow.innerHTML = `<style>.panel{}</style><div class="panel" part="panel"><slot></slot></div>`
    const mPanel = mShadow.querySelector<HTMLElement>('.panel')!
    mOwner.appendChild(pOwner)
    rootM.appendChild(mOwner)
    const sm = mountOverlayPortal({
      component: 'demo-fwd-m',
      style: '.panel{}',
      panel: mPanel,
      owner: mOwner,
      slotSelector: ':scope > *',
    })!
    const sp = mountOverlayPortal({
      component: 'demo-fwd-p',
      style: '.panel{}',
      panel: pPanel,
      owner: pOwner,
      slotSelector: '[slot="content"]',
    })!
    sessions.push(sm, sp)
    expect(sm.host.contains(pOwner), '外层已桥接内层').toBe(true)
    expect(sp.host.contains(content), '内层已桥接内容按钮').toBe(true)

    const atP: Event[] = []
    const atM: EventTarget[][] = []
    const atRoot: Event[] = []
    const atDoc: Event[] = []
    pOwner.addEventListener('click', (e) => atP.push(e))
    mOwner.addEventListener('click', (e) => atM.push(e.composedPath()))
    rootM.addEventListener('click', (e) => atRoot.push(e))
    document.addEventListener('click', (e) => atDoc.push(e))
    btn.click()
    expect(atP.length, '内层 owner 恰 1 次').toBe(1)
    expect(atM.length, '外层 owner 恰 1 次（内层克隆逐层上抛）').toBe(1)
    expect(atRoot.length, '外层容器恰 1 次').toBe(1)
    expect(atDoc.length, 'document 恰 1 次').toBe(1)
    const mPath = atM[0]!
    expect(
      mPath.indexOf(btn) >= 0 &&
        mPath.indexOf(btn) < mPath.indexOf(pOwner) &&
        mPath.indexOf(pOwner) < mPath.indexOf(mOwner),
      '外层监听内路径含 [btn, P, M] 顺序',
    ).toBe(true)
  })

  it('fs===owner 形态：click 与非 composed change 均经转发恰 1 次（无特判统一回传）', () => {
    const root = document.createElement('div')
    document.body.appendChild(root)
    const owner = document.createElement('div')
    const shadow = owner.attachShadow({ mode: 'open' })
    shadow.innerHTML = `<style>.panel{}</style><div class="panel" part="panel"><slot></slot></div>`
    root.appendChild(owner)
    const wrap = document.createElement('div')
    const btn = document.createElement('button')
    btn.type = 'button'
    wrap.appendChild(btn)
    owner.appendChild(wrap)
    const panel = shadow.querySelector<HTMLElement>('.panel')!
    // 宿主挂 owner.shadowRoot（fs===owner 形态）
    const s = mountOverlayPortal({
      component: 'demo-fwd',
      style: '.panel{}',
      panel,
      owner,
      slotSelector: ':scope > *',
      target: owner.shadowRoot as unknown as HTMLElement,
    })!
    sessions.push(s)
    s.bridgeSlots()
    expect(owner.contains(wrap), '桥接生效').toBe(false)
    // handler 在 host 截断原事件（含 composed——原生那次 target 已被重定向为边界宿主，丢失
    // 子组件身份），统一由克隆从 owner 向上回传：两类事件 owner 均恰收 1 次
    const clicks: Array<{ target: EventTarget | null; currentTarget: EventTarget | null }> = []
    const changes: Event[] = []
    owner.addEventListener('click', (e) => {
      clicks.push({ target: e.target, currentTarget: e.currentTarget })
    })
    owner.addEventListener('change', (e) => changes.push(e))
    btn.click()
    expect(clicks.length, 'composed click 经转发恰 1 次（原事件已截断不双收）').toBe(1)
    expect(clicks[0]!.target, 'owner 监听内 target 为桥接子节点（非重定向后的 owner）').toBe(btn)
    expect(clicks[0]!.currentTarget, 'owner 监听内 currentTarget 为 owner').toBe(owner)
    btn.dispatchEvent(new Event('change', { bubbles: true }))
    expect(changes.length, '非 composed change 经转发恰 1 次').toBe(1)
    expect(changes[0]!.target, 'change 转发 target 为桥接子节点').toBe(btn)
  })

  it('owner 嵌套于外层元素 shadow 内：逻辑链穿 ShadowRoot 到外层宿主与 window（I4）', () => {
    if (customElements.get('outer-host-fwd') == null) {
      customElements.define(
        'outer-host-fwd',
        class extends HTMLElement {
          constructor() {
            super()
            this.attachShadow({ mode: 'open' }).innerHTML = '<section class="outer-frame"><slot></slot></section>'
          }
        },
      )
    }
    const outer = document.createElement('outer-host-fwd')
    document.body.appendChild(outer)
    const owner = document.createElement('div')
    const shadow = owner.attachShadow({ mode: 'open' })
    shadow.innerHTML = `<style>.panel{}</style><div class="panel" part="panel"><slot></slot></div>`
    const wrap = document.createElement('div')
    const btn = document.createElement('button')
    btn.type = 'button'
    wrap.appendChild(btn)
    owner.appendChild(wrap)
    // owner 物理在外层组件 shadowRoot 内（parentNode 为 ShadowRoot——旧链止于此）
    outer.shadowRoot!.appendChild(owner)
    const panel = shadow.querySelector<HTMLElement>('.panel')!
    const s = mountFullBridge(owner, panel)
    sessions.push(s)
    let path: EventTarget[] = []
    owner.addEventListener('click', (e) => {
      path = e.composedPath()
    })
    btn.click()
    // 精确序列（happy-dom 形态）：[btn, wrap, owner, outer.shadowRoot, outer, body, html,
    // document, window]——影子感知链穿越 ShadowRoot.host，且以 window 收尾
    expect(path).toEqual([
      btn,
      wrap,
      owner,
      outer.shadowRoot!,
      outer,
      document.body,
      document.documentElement,
      document,
      window,
    ])
  })

  it('Tab keydown 不经克隆重派发、原事件不被截断（WebKit 焦点导航同步提交的引擎约束）', () => {
    const { root, owner, panel, btn } = rigBridge()
    const s = mountFullBridge(owner, panel)
    sessions.push(s)
    // Tab 的 keydown 禁止克隆重派发：WebKit 在 keydown(Tab) 冒泡监听中同步重派发会立即提交
    // 原生焦点导航（focusout 先行），随后的焦点陷阱（挂 document / 宿主）看到焦点已落 body
    // 而无法 preventDefault 回绕。原事件沿宿主 → body → document 原生冒泡，库内焦点陷阱完整可达
    const seen: { atHost: Event | null; atDoc: Event | null } = { atHost: null, atDoc: null }
    const hostCapture = (e: Event): void => {
      if (!seen.atHost) seen.atHost = e
    }
    const docCapture = (e: Event): void => {
      if (!seen.atDoc) seen.atDoc = e
    }
    s.host.addEventListener('keydown', hostCapture, true)
    document.addEventListener('keydown', docCapture, true)
    const ownerClicks: Event[] = []
    owner.addEventListener('keydown', (e) => ownerClicks.push(e))
    btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, composed: true, cancelable: true }))
    expect(seen.atHost !== null, '原事件在宿主处可见（未截断）').toBe(true)
    expect(seen.atDoc !== null, '原事件沿宿主 → document 原生冒泡（焦点陷阱可达）').toBe(true)
    expect(seen.atDoc, 'document 收到的是同一事件对象（无克隆重派发）').toBe(seen.atHost)
    expect(ownerClicks.length, 'owner 不经克隆收到 keydown（Tab 不重派发）').toBe(0)
    s.host.removeEventListener('keydown', hostCapture, true)
    document.removeEventListener('keydown', docCapture, true)
  })

  it('非冒泡事件不转发（focus / mouseenter 形态）', () => {
    const { owner, panel, btn } = rigBridge()
    const s = mountFullBridge(owner, panel)
    sessions.push(s)
    const seen: Event[] = []
    owner.addEventListener('focus', (e) => seen.push(e))
    owner.addEventListener('mouseenter', (e) => seen.push(e))
    btn.dispatchEvent(new Event('focus')) // bubbles 缺省 false
    btn.dispatchEvent(new Event('mouseenter')) // bubbles 缺省 false
    expect(seen.length, '非冒泡事件不产生冒泡副本').toBe(0)
  })

  it('面板自身冒泡事件不经本机制在 owner 上二次触发', () => {
    const { root, owner, panel } = rigBridge()
    const s = mountFullBridge(owner, panel)
    sessions.push(s)
    const panelBtn = document.createElement('button')
    panelBtn.type = 'button'
    panel.appendChild(panelBtn)
    const ownerClicks: Event[] = []
    owner.addEventListener('click', (e) => ownerClicks.push(e))
    const rootClicks: Event[] = []
    root.addEventListener('click', (e) => rootClicks.push(e))
    panelBtn.click()
    expect(s.host.shadowRoot!.contains(panelBtn), '面板内按钮就位').toBe(true)
    expect(ownerClicks.length, '面板事件不转发到 owner').toBe(0)
    expect(rootClicks.length, '面板事件不转发到外层容器').toBe(0)
  })

  it('未命中 slotSelector 的 light 子节点原生冒泡恰 1 次（不双发）', () => {
    const root = document.createElement('div')
    document.body.appendChild(root)
    const owner = document.createElement('div')
    const shadow = owner.attachShadow({ mode: 'open' })
    shadow.innerHTML = `<style>.panel{}</style><div class="panel" part="panel"><slot name="content"></slot></div>`
    root.appendChild(owner)
    const bridged = document.createElement('div')
    bridged.setAttribute('slot', 'content')
    const btn = document.createElement('button')
    bridged.appendChild(btn)
    owner.appendChild(bridged)
    const stay = document.createElement('button')
    stay.textContent = '未命中节点'
    owner.appendChild(stay)
    const panel = shadow.querySelector<HTMLElement>('.panel')!
    const s = mountOverlayPortal({
      component: 'demo-fwd',
      style: '.panel{}',
      panel,
      owner,
      slotSelector: '[slot="content"]',
    })!
    sessions.push(s)
    expect(owner.contains(bridged), '命中节点已搬走').toBe(false)
    expect(owner.contains(stay), '未命中节点留在 owner').toBe(true)

    const clicks: Event[] = []
    owner.addEventListener('click', (e) => clicks.push(e))
    stay.click()
    expect(clicks.length, '未命中节点原生冒泡恰 1 次（转发过滤防双发）').toBe(1)
    // 命中节点依旧走转发通道（同用例交叉验证；以快照增量区分两次点击的到达）
    const beforeBridged = clicks.length
    btn.click()
    expect(clicks.length, '命中节点经转发恰 1 次').toBe(beforeBridged + 1)
    expect(clicks[beforeBridged]!.target, '转发副本 target 为事件源节点（非宿主自身）').toBe(btn)
  })

  it('destroy 清理转发、重开不叠监听（点击恰 1 次）', () => {
    const { owner, panel, btn, wrap } = rigBridge()
    const s1 = mountFullBridge(owner, panel)
    sessions.push(s1)
    s1.destroy()
    expect(owner.contains(wrap), 'destroy 还原桥接节点').toBe(true)
    const clicks: Event[] = []
    owner.addEventListener('click', (e) => clicks.push(e))
    btn.click()
    expect(clicks.length, 'destroy 后原生冒泡恰 1 次').toBe(1)

    // 重开：新会话重新桥接，转发通道不叠（仍恰 1 次）
    const s2 = mountFullBridge(owner, panel)
    sessions.push(s2)
    expect(owner.contains(wrap), '重开后再次桥接').toBe(false)
    const afterFirst = clicks.length
    btn.click()
    expect(clicks.length, '重开 + 点击 → owner 恰好再收 1 次（共 2）').toBe(afterFirst + 1)
    s2.destroy()
    btn.click()
    expect(clicks.length, '二次 destroy 后恢复原生冒泡恰 1 次（共 3）').toBe(3)
  })

  it('未传 slotSelector：无桥接无转发（行为与无 portal 一致）', () => {
    const { owner, panel, btn, wrap } = rigBridge()
    const s = mountOverlayPortal({ component: 'demo-fwd', style: '.panel{}', panel, owner })!
    sessions.push(s)
    expect(owner.contains(wrap), '未传 slotSelector 不搬移').toBe(true)
    const clicks: Event[] = []
    owner.addEventListener('click', (e) => clicks.push(e))
    const panelMarks: Event[] = []
    owner.addEventListener('oas-panel-mark', (e) => panelMarks.push(e as Event))
    btn.click()
    expect(clicks.length, 'light 子节点原生冒泡').toBe(1)
    // panel 已被搬进 portal 宿主 shadow（slotSelector 只管辖 light 子节点桥接）
    const panelInHost = s.host.shadowRoot!.querySelector<HTMLElement>('.panel')!
    panelInHost.dispatchEvent(new CustomEvent('oas-panel-mark', { bubbles: true, composed: true }))
    expect(panelMarks.length, '面板事件不冒泡出宿主到达 owner').toBe(0)
  })
})

/**
 * 静态守卫：源码冒泡事件需登记进转发清单。
 *
 * DOM 无通配事件监听，转发清单是「原生冒泡清单 + oas-* 冒泡清单」的显式枚举——本库组件
 * 事件经 OASElement.emit 恒定 bubbles: true，从源码静态核对。扫描三通道：
 * 1. emit('x') / emit?.('x') / emit(`x`) 第一参数字面量 → oas-x；
 * 2. emit(cond ? 'a' : 'b') 三元字面量 → oas-a / oas-b；
 * 3. new CustomEvent('oas-x') / new CustomEvent(`oas-x`) 且 bubbles: true（emit 之外的直接派发）。
 * 变量参数 / 带括号表达式 / 多行等无法静态穷举事件名的调用点，经「调用点计数差」落入文件
 * 白名单核对——新文件出现此类动态 emit 即红灯，提示人工核对其事件名并登记。
 * 覆盖边界（如实说明）：识别覆盖常规派发形态与常见可选链（emit?.）/模板串写法；正则近似
 * 无法穷举全部语法形态（如注释里的 emit( 会误计入总数，方向偏保守——宁可多进白名单人工
 * 核对，不漏登记）；字符串字面量内的 emit( 同理。守卫价值在「新增事件漏登记」与「新文件
 * 出现动态派发」两类高频失误的自动拦截。
 */
describe('shared/overlay-portal 转发清单静态守卫', () => {
  const SRC_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
  /** 动态事件名调用点白名单：相对路径 → 人工核对结论（事件名已并入清单） */
  const DYNAMIC_EMIT_WHITELIST: Record<string, string> = {
    'form/dynamic-input/oas-dynamic-input.ts': "emit(kind: 'focus' | 'blur')",
    'navigation/tabs/oas-tabs.ts': "notifyManager(kind: 'add' | 'close' | 'rename' | 'reorder')",
    'data/gantt/recurring/index.ts': '局部工具函数，非组件事件派发',
    'data/table/oas-table.ts': 'api.emit(name) 为运行时开放名，内建静态事件已登记；开放自定义事件名不在静态清单覆盖内',
    'data/table/detail/index.ts': '局部回调 emit()（派发 oas-detail-change，经 CustomEvent 通道已登记）',
  }

  function walkSources(dir: string, out: string[]): void {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name)
      const st = statSync(p)
      if (st.isDirectory()) walkSources(p, out)
      else if (name.endsWith('.ts') && !name.endsWith('.test.ts') && !name.endsWith('.d.ts')) out.push(p)
    }
  }

  /**
   * 单文本扫描（主扫描循环与内联样例自测共用）：返回可静态识别的 oas-* 事件名集合与
   * 「存在未识别形态的 emit 调用点」标记。
   */
  function scanEventNames(text: string): { names: Set<string>; dynamic: boolean } {
    const names = new Set<string>()
    let recognized = 0
    // 通道 1：emit('x') / emit?.('x') / emit(`x`) 第一参数字面量（单引号 / 双引号 / 模板串）
    for (const m of text.matchAll(/\bemit\??\.?\(\s*['"`]([a-z][\w-]*)['"`]/g)) {
      if (m[1]) names.add('oas-' + m[1])
      recognized++
    }
    // 通道 2：emit(cond ? 'a' : 'b') 三元字面量两侧（第一参数段不含括号/逗号，与通道 1 对
    // 非三元调用互斥；极端「字面量三元」形态可能双计，负差按 0 兜底）
    for (const m of text.matchAll(
      /\bemit\??\.?\(\s*[^,()]*\?\s*['"`]([a-z][\w-]*)['"`]\s*:\s*['"`]([a-z][\w-]*)['"`]/g,
    )) {
      if (m[1] && m[2]) {
        names.add('oas-' + m[1])
        names.add('oas-' + m[2])
      }
      recognized++
    }
    // 通道 2b：全部 emit( 调用点计数减去已识别数，差值 > 0 即存在变量参数 / 带括号表达式 /
    // 多行调用等无法静态穷举事件名的形态——该文件计入白名单人工核对
    const emitCallCount = (text.match(/\bemit\??\.?\s*\(/g) ?? []).length
    const dynamic = emitCallCount - recognized > 0
    // 通道 3：new CustomEvent('oas-x')（含模板串）且 bubbles: true（300 字符窗口判定）
    for (const m of text.matchAll(/new\s+CustomEvent(?:<[^>]*>)?\(\s*['"`](oas-[\w-]+)['"`]/g)) {
      if (m[1] && /bubbles:\s*true/.test(text.slice(m.index ?? 0, (m.index ?? 0) + 300))) names.add(m[1])
    }
    return { names, dynamic }
  }

  it('识别函数覆盖可选链与模板字符串形态（内联样例自测）', () => {
    expect(scanEventNames(`this.emit?.('change', 1)`).names.has('oas-change')).toBe(true)
    expect(scanEventNames('host.emit(`submit`, detail)').names.has('oas-submit')).toBe(true)
    expect(scanEventNames("btn.addEventListener('click', () => this.emit?.('tap'))").names.has('oas-tap')).toBe(true)
    expect(
      scanEventNames('el.dispatchEvent(new CustomEvent(`oas-batch`, { detail: x, bubbles: true }))').names.has(
        'oas-batch',
      ),
    ).toBe(true)
    // 变量参数 → 动态标记（走文件白名单核对）
    expect(scanEventNames('this.emit(kind, detail)').dynamic).toBe(true)
    // 带括号表达式 → 动态标记（正则近似不识别第一参数结构，靠计数差兜底）
    expect(scanEventNames("host.emit(name.startsWith('oas-') ? name.slice(4) : name, d)").dynamic).toBe(true)
    // 非事件派发的同名前缀不误报（emitOnAnimEnd / emitTo 等单词内子串）
    expect(scanEventNames('this.emitOnAnimEnd(fn); this.emitTo(w, msg)').dynamic).toBe(false)
  })

  it('源码冒泡事件（emit / 三元 / CustomEvent）已登记进转发清单，动态形态已过白名单核对', () => {
    const registered = new Set(PORTAL_FORWARDED_EVENTS)
    // 清单 oas-* 段已去前缀存储（挂接时拼前缀），导出值恒带前缀——核对口径一致
    expect(registered.has('oas-change')).toBe(true)

    const files: string[] = []
    walkSources(SRC_ROOT, files)
    const missing = new Map<string, string[]>()
    const dynamicHits: string[] = []

    for (const f of files) {
      const text = readFileSync(f, 'utf8')
      const rel = f.slice(SRC_ROOT.length + 1).replace(/\\/g, '/')
      const { names, dynamic } = scanEventNames(text)
      if (dynamic) dynamicHits.push(rel)
      const absent = [...names].filter((n) => !registered.has(n))
      if (absent.length > 0) missing.set(rel, absent)
    }

    const dynamicUnlisted = [...new Set(dynamicHits)].filter((rel) => !(rel in DYNAMIC_EMIT_WHITELIST))
    const missingLines = [...missing.entries()].map(([f, ns]) => `${f}: ${ns.join(', ')}`)
    expect(
      missingLines.length === 0 && dynamicUnlisted.length === 0,
      `发现未登记的冒泡事件（补进 overlay-portal.ts 的转发清单）：\n${missingLines.join('\n')}\n动态事件名调用点未过白名单核对：\n${dynamicUnlisted.join('\n')}`,
    ).toBe(true)
  })
})

/**
 * 静态守卫：overlay-inert / overlay-portal 源码静态依赖闭包 ↔ modal-inert e2e 白名单对账。
 *
 * qa-regression/modal-inert.spec.ts 的「共享 inert 真实浏览器契约」用原生 ESM 直挂真实
 * dist/shared 模块：相对 `./` 导入按 SHARED_INERT_MODULES 白名单按文件名路由（未登记即
 * 404，整条动态导入链失败）；`@oas-ui/*` 裸包说明符由页面 importmap 映射（未映射即解析
 * 失败）。overlay-portal 新增 ./portal-event-origin.js 依赖时白名单漏登记曾致三引擎全红
 * ——本守卫从两个入口出发递归解析静态依赖求源码闭包，断言三件事：
 * 1. 闭包**精确等于**当前已知 6 模块集合（EXPECTED_CLOSURE_JS）：相对导入解析失效
 *   （正则漏配新语法 → 闭包缺模块）或新增合法依赖未同步更新期望与白名单都必红——
 *   仅断言「入口在内」防不住传递依赖解析失效；
 * 2. `./` 相对说明符必须匹配 `./<file>.js` 单文件形态（禁止 `./sub/x.js` 被 basename
 *   压平、或 `.d.ts` 产物 `foo.d.js` 混进按文件名路由的 e2e）；
 * 3. 闭包内 `@oas-ui/*` 裸包静态说明符必须已被 e2e importmap 映射（防新增第三个
 *   `@oas-ui/core/*` 子路径只在单测绿、真实浏览器解析失败）。
 * 覆盖边界（如实说明）：`../` 跨目录相对导入与其他包名不在该 e2e 路由范围，跳过不报；
 * `import type` 在 dist 产物无对应 import，源码侧一并识别属保守多算（dist/shared 产物
 * 齐全，白名单多登记不报错）；动态导入只识别 `import('./x.js')` 同目录形态，裸包动态
 * 导入按运行时条件加载处理不纳入静态对账；正则近似无法穷举全部语法形态，方向保守——
 * 宁可多报人工核对，不漏登记。
 */
describe('shared/overlay-inert 源码依赖闭包 ↔ modal-inert e2e 白名单对账', () => {
  const SHARED_DIR = dirname(fileURLToPath(import.meta.url))
  const INERT_SPEC_PATH = join(SHARED_DIR, '..', '..', 'qa-regression', 'modal-inert.spec.ts')
  /**
   * 当前已知闭包集合（字典序，与下方 closureJs 排序口径一致）。
   * 维护约定：shared 新增合法依赖时，同步更新此期望 + modal-inert.spec.ts 的
   * SHARED_INERT_MODULES 白名单（裸包依赖还要同步 importmap），三处缺一即红。
   */
  const EXPECTED_CLOSURE_JS = [
    'overlay-fullscreen.js',
    'overlay-inert.js',
    'overlay-portal.js',
    'overlay-z.js',
    'portal-event-origin.js',
    'ssr-runtime.js',
  ]

  /**
   * 单文本静态依赖扫描：相对（`./`）与裸包（`@oas-ui/*`）说明符分桶。
   * 覆盖 import ... from / export ... from / 裸副作用 import / 动态 import('./x.js')；
   * `import type` 无运行时 import，一并识别属保守多算（dist/shared 产物齐全，无害）。
   */
  function staticImports(text: string): { relative: string[]; bare: string[] } {
    const relative: string[] = []
    const bare: string[] = []
    const push = (spec: string | undefined): void => {
      if (!spec) return
      if (spec.startsWith('./')) relative.push(spec)
      else if (spec.startsWith('@oas-ui/')) bare.push(spec)
      // 其余（../ 跨目录相对、其他包名）不在该 e2e 路由范围
    }
    for (const m of text.matchAll(/\b(?:import|export)\b[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]/g)) push(m[1])
    for (const m of text.matchAll(/\bimport\s*['"](\.?[^'"]+)['"]/g)) push(m[1])
    // 动态导入 import('./x.js')（裸包动态导入按运行时条件加载处理，不在静态对账范围）
    for (const m of text.matchAll(/\bimport\s*\(\s*['"](\.[^'"]+)['"]/g)) push(m[1])
    return { relative, bare }
  }

  /** 提取 e2e 页面 `<script type="importmap">` 的 imports 键集（结构漂移按空集处理 → 对账必红）。 */
  function importmapKeys(text: string): Set<string> {
    const keys = new Set<string>()
    const block = text.match(/<script\s+type="importmap">\s*([\s\S]*?)<\/script>/)
    if (!block) return keys
    try {
      const parsed = JSON.parse(block[1]!) as { imports?: Record<string, string> }
      for (const key of Object.keys(parsed.imports ?? {})) keys.add(key)
    } catch {
      // importmap JSON 损坏按空集处理，下方裸包对账必红提示人工核对
    }
    return keys
  }

  it('闭包精确等于已知模块集合并登记白名单；`./` 说明符形态合规；裸包说明符已被 importmap 映射', () => {
    const entries = ['overlay-inert.ts', 'overlay-portal.ts'].map((f) => join(SHARED_DIR, f))
    const closure = new Set<string>()
    const bare = new Set<string>()
    const queue = [...entries]
    while (queue.length > 0) {
      const file = queue.pop()!
      if (closure.has(file)) continue
      closure.add(file)
      const { relative, bare: fileBare } = staticImports(readFileSync(file, 'utf8'))
      for (const spec of fileBare) bare.add(spec)
      for (const spec of relative) {
        // 说明符形态设防：`./sub/x.js` 会被 basename 压平成 x.js 破坏按文件名路由，
        // `.d.ts` 产物 `foo.d.js` 不是合法模块——出现即显式报错（带文件与说明符）
        if (!/^\.\/[\w.-]+\.js$/.test(spec) || spec.endsWith('.d.js')) {
          throw new Error(
            `相对说明符 ${spec}（来自 ${file}）不符合 ./<file>.js 单文件形态：modal-inert e2e 按文件名路由 dist/shared，请改为同目录单文件相对导入`,
          )
        }
        queue.push(join(SHARED_DIR, spec.replace(/\.js$/, '.ts')))
      }
    }
    const closureJs = [...closure].map((f) => basename(f).replace(/\.ts$/, '.js')).sort()
    // 闭包解析有效性强断言（分层报错）：入口自身恒在闭包内
    expect(closureJs, '闭包须含两个入口自身（守卫解析有效性）').toEqual(
      expect.arrayContaining(['overlay-inert.js', 'overlay-portal.js']),
    )
    // 精确集合对账：相对导入解析失效或新增依赖未同步三处（期望/白名单/importmap）都必红
    expect(
      closureJs,
      `闭包须精确等于当前已知模块集合：${EXPECTED_CLOSURE_JS.join(', ')}（新增合法 shared 依赖须同步更新 EXPECTED_CLOSURE_JS 与 e2e 白名单）`,
    ).toEqual(EXPECTED_CLOSURE_JS)

    const specText = readFileSync(INERT_SPEC_PATH, 'utf8')
    const declared = new Set<string>()
    const block = specText.match(/SHARED_INERT_MODULES\s*=\s*new\s+Set\(\[([\s\S]*?)\]\)/)
    if (block?.[1]) {
      for (const m of block[1].matchAll(/['"]([\w.-]+\.js)['"]/g)) {
        if (m[1]) declared.add(m[1])
      }
    }
    const missing = closureJs.filter((name) => !declared.has(name))
    expect(missing, `SHARED_INERT_MODULES 漏登记（modal-inert e2e 共享设施页将 404）：${missing.join(', ')}`).toEqual(
      [],
    )
    const unmapped = [...bare].filter((spec) => !importmapKeys(specText).has(spec))
    expect(unmapped, `闭包裸包说明符未被 e2e importmap 映射（真实浏览器解析失败）：${unmapped.join(', ')}`).toEqual([])
  })
})
