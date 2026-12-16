import { describe, it, expect, afterEach, vi } from 'vitest'
import { registerOverlayLayer, getRegisteredOverlayMaxZ, resolveOverlayPortalTarget } from './overlay-z.js'
import { setConfigContextAnchor, clearConfigContextAnchor } from '@oas-ui/core/config-context'

/**
 * shared/overlay-z 单元测试：显式浮层层级注册表。
 *
 * happy-dom 的 computed z-index 不解析 calc/var——统一用可控桩按元素映射 zIndex 字符串，
 * 未命中映射的元素回落真实实现；SSR 分支以 stubGlobal 抹掉 document 验证。
 */

/** 注册句柄台账：afterEach 统一注销，防用例间串账 */
const releases: Array<() => void> = []

/** computed z-index 桩：map 命中的元素返回固定 zIndex，其余回落真实实现 */
function stubZ(map: Map<Element, string>): void {
  const real = window.getComputedStyle.bind(window)
  vi.stubGlobal('getComputedStyle', (el: Element) => {
    const z = map.get(el)
    if (z !== undefined) return { getPropertyValue: () => '', zIndex: z }
    return real(el)
  })
}

function div(parent?: Element): HTMLElement {
  const el = document.createElement('div')
  ;(parent ?? document.body).appendChild(el)
  return el
}

describe('shared/overlay-z', () => {
  afterEach(() => {
    for (const un of releases) un()
    releases.length = 0
    vi.unstubAllGlobals()
    document.body.innerHTML = ''
  })

  it('注册入账：查询返回注册层的最大 z-index；注销后不再计入；二次注销幂等', () => {
    const a = div()
    const b = div()
    const map = new Map<Element, string>([
      [a, '1000'],
      [b, '1042'],
    ])
    stubZ(map)
    releases.push(registerOverlayLayer(a))
    releases.push(registerOverlayLayer(b))
    expect(getRegisteredOverlayMaxZ()).toBe(1042)

    const unB = registerOverlayLayer(b)
    unB()
    expect(getRegisteredOverlayMaxZ()).toBe(1000)
    // 幂等：二次注销不抛错、不误删其他层
    expect(() => unB()).not.toThrow()
    expect(getRegisteredOverlayMaxZ()).toBe(1000)
  })

  it('重注册即刷新：同一层元素再次登记只更新 owner 归属，不产生重复条目', () => {
    const el = div()
    const ownerA = div()
    const ownerB = div()
    stubZ(new Map<Element, string>([[el, '1080']]))
    const unA = registerOverlayLayer(el, ownerA)
    const unB = registerOverlayLayer(el, ownerB)
    // owner 刷新为 ownerB 后，exclude=ownerB 命中跳过、exclude=ownerA 不命中计入
    expect(getRegisteredOverlayMaxZ(ownerB)).toBeNaN()
    expect(getRegisteredOverlayMaxZ(ownerA)).toBe(1080)
    // 代次守卫：unA 是重注册前的旧代句柄——调用不误删新登记（条目仍在、owner 仍为 ownerB）
    unA()
    expect(getRegisteredOverlayMaxZ(ownerA)).toBe(1080)
    expect(getRegisteredOverlayMaxZ(ownerB)).toBeNaN()
    // 当前代句柄才真正摘除；旧句柄此后幂等
    unB()
    expect(getRegisteredOverlayMaxZ()).toBeNaN()
    expect(() => unA()).not.toThrow()
    expect(() => unB()).not.toThrow()
  })

  it('代次守卫：注销后同元素重新登记，更旧的句柄不得删除新一轮登记', () => {
    const el = div()
    const owner = div()
    stubZ(new Map<Element, string>([[el, '1000']]))
    const un1 = registerOverlayLayer(el, owner)
    un1()
    expect(getRegisteredOverlayMaxZ()).toBeNaN()
    // 注销后重新登记（gen 递增）：旧句柄 un1 不得误删新条目
    const un2 = registerOverlayLayer(el, owner)
    un1()
    expect(getRegisteredOverlayMaxZ()).toBe(1000)
    un2()
    expect(getRegisteredOverlayMaxZ()).toBeNaN()
  })

  it('exclude / ignoreWithinVisibleModal 走逻辑子树：owner 经 portal 宿主桥接（物理断链）仍正确归属', () => {
    // 构造 portal 桥接拓扑：owner 物理挂在 body 级宿主 div 下，宿主经 config-context 锚点
    // 跳回可见 modal 子树——物理 contains / closest 查不到的归属，逻辑链判定补真
    const modal = document.createElement('oas-modal')
    modal.setAttribute('visible', '')
    document.body.appendChild(modal)
    const inner = document.createElement('div')
    modal.appendChild(inner)
    const bridgeHost = document.createElement('div')
    document.body.appendChild(bridgeHost)
    const ownerEl = div(bridgeHost)
    setConfigContextAnchor(bridgeHost, inner)
    const layer = div()
    stubZ(new Map<Element, string>([[layer, '1041']]))
    releases.push(registerOverlayLayer(layer, ownerEl))

    // exclude=modal：owner 逻辑上落在 modal 子树内 → 排除（modal 不抬升盖自己内容里的浮层）
    expect(getRegisteredOverlayMaxZ(modal)).toBeNaN()
    // ignoreWithinVisibleModal：owner 逻辑链命中可见 modal → 跳过
    expect(getRegisteredOverlayMaxZ(undefined, { ignoreWithinVisibleModal: true })).toBeNaN()

    // 锚点摘除后物理链不再归属 modal：exclude 解除排除、modal 归属消失
    clearConfigContextAnchor(bridgeHost)
    expect(getRegisteredOverlayMaxZ(modal)).toBe(1041)
    expect(getRegisteredOverlayMaxZ(undefined, { ignoreWithinVisibleModal: true })).toBe(1041)
  })

  it('NaN/非有限 z-index 跳过：不可解析层不影响其余层的最大值', () => {
    const a = div()
    const b = div()
    const c = div()
    stubZ(
      new Map<Element, string>([
        [a, 'auto'],
        [b, ''],
        [c, 'calc(var(--x) + 1000)'],
      ]),
    )
    releases.push(registerOverlayLayer(a))
    releases.push(registerOverlayLayer(b))
    releases.push(registerOverlayLayer(c))
    // 全部不可解析 → NaN（调用方回落确定性档位）
    expect(getRegisteredOverlayMaxZ()).toBeNaN()

    const d = div()
    stubZ(
      new Map<Element, string>([
        [a, 'auto'],
        [b, ''],
        [c, 'calc(var(--x) + 1000)'],
        [d, '900'],
      ]),
    )
    releases.push(registerOverlayLayer(d))
    expect(getRegisteredOverlayMaxZ()).toBe(900)
  })

  it('exclude：命中层元素、owner（含自身/子树/锚点链）的登记全部跳过', () => {
    const owner = div()
    const shadowLayer = div()
    const childLayer = div(owner) // light DOM 子树内层
    stubZ(new Map<Element, string>([[shadowLayer, '1040']]))
    releases.push(registerOverlayLayer(shadowLayer, owner))
    releases.push(registerOverlayLayer(childLayer, owner))

    // el === exclude / owner === exclude
    expect(getRegisteredOverlayMaxZ(shadowLayer)).toBeNaN()
    expect(getRegisteredOverlayMaxZ(owner)).toBeNaN()
    // exclude 不相关元素：与 exclude 无逻辑归属的层照常计入（childLayer 无可解析 z，NaN 跳过）
    const stranger = div()
    expect(getRegisteredOverlayMaxZ(stranger)).toBe(1040)
  })

  it('ignoreWithinVisibleModal：modal 归属层（owner 或 el 命中可见 modal）跳过', () => {
    const modal = document.createElement('oas-modal')
    modal.setAttribute('visible', '')
    document.body.appendChild(modal)
    const inModal = div(modal)
    const inModalOwner = div(modal)
    const ownerInModalLayer = div()
    const plain = div()
    const plainOwner = div()
    const map = new Map<Element, string>([
      [inModal, '1050'],
      [ownerInModalLayer, '1051'],
      [plain, '1040'],
    ])
    stubZ(map)
    releases.push(registerOverlayLayer(inModal)) // el 命中可见 modal
    releases.push(registerOverlayLayer(ownerInModalLayer, inModalOwner)) // owner 命中可见 modal（1051 档）
    releases.push(registerOverlayLayer(plain, plainOwner)) // 与 modal 无关

    expect(getRegisteredOverlayMaxZ(undefined, { ignoreWithinVisibleModal: true })).toBe(1040)
    // 不开启开关：modal 归属层照常计入
    expect(getRegisteredOverlayMaxZ()).toBe(1051)

    // modal 不可见（无 visible 属性）：归属层不跳过
    modal.removeAttribute('visible')
    expect(getRegisteredOverlayMaxZ(undefined, { ignoreWithinVisibleModal: true })).toBe(1051)
  })

  it('嵌套 shadow 内注册可见：层元素在 shadow 树内照常计入（零全树扫描，closest 沿宿主链上溯）', () => {
    const host = div()
    const shadow = host.attachShadow({ mode: 'open' })
    const inner = document.createElement('div')
    shadow.appendChild(inner)
    stubZ(new Map<Element, string>([[inner, '1041']]))
    releases.push(registerOverlayLayer(inner, host))
    expect(getRegisteredOverlayMaxZ()).toBe(1041)
    // exclude=宿主组件元素：其 shadow 内登记层照常命中 owner === exclude
    expect(getRegisteredOverlayMaxZ(host)).toBeNaN()
  })

  it('SSR 渲染段：无 document 环境返回 NaN（不触碰 DOM）', () => {
    vi.stubGlobal('document', undefined)
    expect(getRegisteredOverlayMaxZ()).toBeNaN()
  })

  // ===== resolveOverlayPortalTarget：modal/drawer 共用的挂载目标解析（消孪生协议） =====

  it('inactive → null：未激活时即使指定了选择器也不解析（visible 协议）', () => {
    expect(resolveOverlayPortalTarget('body', false)).toBeNull()
    expect(resolveOverlayPortalTarget('#target', false)).toBeNull()
  })

  it('空串/纯空白选择器 → null：未指定挂载点保持原位（原位缺省行为不变）', () => {
    expect(resolveOverlayPortalTarget('', true)).toBeNull()
    expect(resolveOverlayPortalTarget('   ', true)).toBeNull()
  })

  it("'body' → document.body", () => {
    expect(resolveOverlayPortalTarget('body', true)).toBe(document.body)
  })

  it('自定义选择器：命中返回元素；未命中/非法选择器 → null（静默不抛错）', () => {
    const target = document.createElement('section')
    target.id = 'portal-target-x'
    document.body.appendChild(target)
    expect(resolveOverlayPortalTarget('#portal-target-x', true)).toBe(target)
    expect(resolveOverlayPortalTarget('#portal-target-missing', true)).toBeNull()
    expect(resolveOverlayPortalTarget('[[[invalid', true)).toBeNull()
    // 多余空白不影响解析（trim 后查询）
    expect(resolveOverlayPortalTarget('  #portal-target-x  ', true)).toBe(target)
    target.remove()
  })
})
