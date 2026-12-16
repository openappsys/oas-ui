import { describe, it, expect, afterEach } from 'vitest'
import {
  CONFIG_PROVIDER_TAG,
  clearConfigContextAnchor,
  closestLogicalOverlay,
  findConfigProvider,
  injectDisabled,
  isWithinLogicalSubtree,
  notifyConfigProviders,
  readConfigValue,
  setConfigContextAnchor,
  subscribeConfigProvider,
} from './config-context.js'

/** 未注册的 provider 标签：findConfigProvider 只按 tagName 判定，无需真实组件 */
function makeProvider(): HTMLElement {
  return document.createElement(CONFIG_PROVIDER_TAG)
}

function cleanup(): void {
  document.body.innerHTML = ''
}

describe('core/config-context 锚点（跨 portal 上下文）', () => {
  afterEach(cleanup)

  it('setConfigContextAnchor：portal 宿主内子组件经锚点沿 owner 链找到原 provider', () => {
    // 物理结构：provider > owner；portal 宿主 host 挂 body，桥接子组件在 host 内（物理链无 provider）
    const provider = makeProvider()
    provider.setAttribute('disabled', '')
    const owner = document.createElement('div')
    provider.appendChild(owner)
    const host = document.createElement('div')
    document.body.appendChild(host)
    const child = document.createElement('div')
    host.appendChild(child)

    // 未设锚点：物理链找不到 provider（跨 portal 断链根因）
    expect(findConfigProvider(child)).toBeNull()

    // 设锚点（host → owner）：桥接子组件沿锚点回到原祖先链
    setConfigContextAnchor(host, owner)
    expect(findConfigProvider(child)).toBe(provider)
    expect(injectDisabled(child)).toBe(true)
  })

  it('桥接后动态新增的子组件同样经锚点找到 provider', () => {
    const provider = makeProvider()
    provider.setAttribute('config', '{"oas-button":{"variant":"outlined"}}')
    const owner = document.createElement('div')
    provider.appendChild(owner)
    const host = document.createElement('div')
    document.body.appendChild(host)
    setConfigContextAnchor(host, owner)

    // 桥接后宿主侧动态挂载（connectedCallback 此刻才跑查找）
    const late = document.createElement('div')
    host.appendChild(late)
    expect(findConfigProvider(late)).toBe(provider)
    expect(readConfigValue(late, 'oas-button', 'variant')).toBe('outlined')
  })

  it('锚点跳转跨越 owner 的 ShadowRoot 边界继续上溯', () => {
    // owner 原生在某个 shadow 内：锚点跳到 owner 后继续沿 shadowRoot.host 上溯命中 provider
    const outer = document.createElement('div')
    const shadow = outer.attachShadow({ mode: 'open' })
    const provider = makeProvider()
    shadow.appendChild(provider)
    const owner = document.createElement('div')
    provider.appendChild(owner)
    document.body.appendChild(outer)

    const host = document.createElement('div')
    document.body.appendChild(host)
    const child = document.createElement('div')
    host.appendChild(child)
    setConfigContextAnchor(host, owner)
    expect(findConfigProvider(child)).toBe(provider)
  })

  it('内层嵌套 provider 优先：桥接内容自带的 provider 命中于外部 provider', () => {
    const outer = makeProvider()
    outer.setAttribute('locale', 'en')
    const owner = document.createElement('div')
    outer.appendChild(owner)
    const host = document.createElement('div')
    document.body.appendChild(host)
    // 桥接内容自带内层 provider（挂在 host 内、child 之上）
    const inner = makeProvider()
    inner.setAttribute('locale', 'fr')
    host.appendChild(inner)
    const child = document.createElement('div')
    inner.appendChild(child)
    setConfigContextAnchor(host, owner)

    expect(findConfigProvider(child)).toBe(inner)
  })

  it('内层 provider 在锚点链（owner 侧）而非 host 侧时同样按就近命中', () => {
    const outer = makeProvider()
    const inner = makeProvider()
    const owner = document.createElement('div')
    outer.appendChild(inner)
    inner.appendChild(owner)
    const host = document.createElement('div')
    document.body.appendChild(host)
    const child = document.createElement('div')
    host.appendChild(child)
    setConfigContextAnchor(host, owner)

    // child → host（锚点）→ owner → inner（先于 outer 命中）
    expect(findConfigProvider(child)).toBe(inner)
  })

  it('clearConfigContextAnchor：清除后回落物理链（锚点不再劫持上溯）', () => {
    const provider = makeProvider()
    const owner = document.createElement('div')
    provider.appendChild(owner)
    const host = document.createElement('div')
    document.body.appendChild(host)
    const child = document.createElement('div')
    host.appendChild(child)
    setConfigContextAnchor(host, owner)
    expect(findConfigProvider(child)).toBe(provider)

    clearConfigContextAnchor(host)
    expect(findConfigProvider(child)).toBeNull()
  })

  it('锚点链无 provider 时返回 null，不进 document.body 死链误命中 host 外元素', () => {
    // 锚点目标 owner 挂在与 provider 无关的分支（sibling 下）：锚点链上无 provider → null，
    // 不得继续沿 body 上溯误命中 body 侧其它分支里的 provider
    const provider = makeProvider()
    const owner = document.createElement('div')
    const sibling = document.createElement('div')
    sibling.appendChild(owner)
    const host = document.createElement('div')
    document.body.append(host, sibling, provider)
    const child = document.createElement('div')
    host.appendChild(child)
    setConfigContextAnchor(host, owner)

    expect(findConfigProvider(child)).toBeNull()
  })

  it('锚点成环（互相指）不死循环：visited 防护直接返回 null', () => {
    const a = document.createElement('div')
    const b = document.createElement('div')
    document.body.append(a, b)
    const child = document.createElement('div')
    a.appendChild(child)
    setConfigContextAnchor(a, b)
    setConfigContextAnchor(b, a)

    expect(() => findConfigProvider(child)).not.toThrow()
    expect(findConfigProvider(child)).toBeNull()
  })

  it('锚点跳到自身（自环）不死循环', () => {
    const a = document.createElement('div')
    document.body.appendChild(a)
    const child = document.createElement('div')
    a.appendChild(child)
    setConfigContextAnchor(a, a)

    expect(findConfigProvider(child)).toBeNull()
  })

  it('多层嵌套 portal 锚点链：host2 → owner2（在 host1 内）→ host1 → owner1 → provider 注入与动态刷新', () => {
    // 嵌套 portal 形态（popover 内再开 popover / modal 内开 select）：第二层 portal 的 owner
    // 物理位于第一层 portal 宿主内，查找需连续两次锚点跳转回到 provider
    const provider = makeProvider()
    provider.setAttribute('config', '{"oas-button":{"variant":"outlined"}}')
    const owner1 = document.createElement('div')
    provider.appendChild(owner1)
    const host1 = document.createElement('div')
    document.body.appendChild(host1)
    const owner2 = document.createElement('div')
    host1.appendChild(owner2)
    const host2 = document.createElement('div')
    document.body.appendChild(host2)
    const child = document.createElement('div')
    host2.appendChild(child)

    setConfigContextAnchor(host1, owner1)
    setConfigContextAnchor(host2, owner2)

    expect(findConfigProvider(child), '两级锚点跳转命中原 provider').toBe(provider)
    expect(readConfigValue(child, 'oas-button', 'variant')).toBe('outlined')

    // 动态刷新：组件经锚点链订阅 provider 后，provider 属性变化的通知触达 + 读取取新值
    const seen: string[] = []
    const unsubscribe = subscribeConfigProvider(provider, () => seen.push('refresh'))
    provider.setAttribute('config', '{"oas-button":{"variant":"dashed"}}')
    notifyConfigProviders(provider)
    expect(seen, '订阅回调经通知通道触发').toEqual(['refresh'])
    expect(readConfigValue(child, 'oas-button', 'variant'), '锚点链读取取到新 config').toBe('dashed')
    unsubscribe()

    // 中间锚点清除（host1 会话销毁）→ 链断：host2 内组件不再命中 provider（回落物理链语义）
    clearConfigContextAnchor(host1)
    expect(findConfigProvider(child)).toBeNull()
  })
})

describe('core/config-context 逻辑子树判定（isWithinLogicalSubtree / closestLogicalOverlay）', () => {
  afterEach(cleanup)

  it('物理子树：直系与深嵌套命中；自身 === ancestor 命中', () => {
    const ancestor = document.createElement('div')
    const mid = document.createElement('div')
    const el = document.createElement('div')
    ancestor.appendChild(mid)
    mid.appendChild(el)
    document.body.appendChild(ancestor)
    expect(isWithinLogicalSubtree(el, ancestor)).toBe(true)
    expect(isWithinLogicalSubtree(el, el)).toBe(true)
    expect(isWithinLogicalSubtree(mid, ancestor)).toBe(true)
  })

  it('跨 shadow：宿主内元素经 ShadowRoot.host 上溯命中外层 ancestor', () => {
    const ancestor = document.createElement('div')
    const inner = document.createElement('div')
    ancestor.appendChild(inner)
    document.body.appendChild(ancestor)
    const shadow = inner.attachShadow({ mode: 'open' })
    const el = document.createElement('div')
    shadow.appendChild(el)
    expect(isWithinLogicalSubtree(el, ancestor)).toBe(true)
  })

  it('portal 宿主 → owner 逻辑子树：物理不在 ancestor 内但锚点链命中（清除锚点后回落物理链）', () => {
    const ancestor = document.createElement('div')
    const owner = document.createElement('div')
    ancestor.appendChild(owner)
    document.body.appendChild(ancestor)
    const host = document.createElement('div')
    document.body.appendChild(host)
    const el = document.createElement('div')
    host.appendChild(el)
    setConfigContextAnchor(host, owner)

    // 物理判定 false（portal 断链），逻辑判定 true（modal.contains(select) 失真的消解路径）
    expect(ancestor.contains(el)).toBe(false)
    expect(isWithinLogicalSubtree(el, ancestor)).toBe(true)

    clearConfigContextAnchor(host)
    expect(isWithinLogicalSubtree(el, ancestor), '锚点清除后回落物理链语义').toBe(false)
  })

  it('非子树与空参：兄弟/无关链返回 false，el/ancestor 空参返回 false', () => {
    const a = document.createElement('div')
    const b = document.createElement('div')
    document.body.append(a, b)
    const el = document.createElement('div')
    a.appendChild(el)
    expect(isWithinLogicalSubtree(el, b)).toBe(false)
    expect(isWithinLogicalSubtree(null, a)).toBe(false)
    expect(isWithinLogicalSubtree(el, null)).toBe(false)
    expect(isWithinLogicalSubtree(undefined, a)).toBe(false)
  })

  it('防环：锚点互指且 ancestor 不在环上时 visited 终止返回 false（不挂死）', () => {
    const a = document.createElement('div')
    const b = document.createElement('div')
    const c = document.createElement('div')
    document.body.append(a, b, c)
    const el = document.createElement('div')
    a.appendChild(el)
    setConfigContextAnchor(a, b)
    setConfigContextAnchor(b, a)

    expect(() => isWithinLogicalSubtree(el, c)).not.toThrow()
    expect(isWithinLogicalSubtree(el, c)).toBe(false)
  })

  it('锚点互指但 ancestor 在环上：跳转命中返回 true（环上 ancestor 是合法锚点目标）', () => {
    const a = document.createElement('div')
    const b = document.createElement('div')
    document.body.append(a, b)
    const el = document.createElement('div')
    a.appendChild(el)
    setConfigContextAnchor(a, b)
    setConfigContextAnchor(b, a)

    // a 的锚点指向 b → el 逻辑上属于 b 的子树
    expect(isWithinLogicalSubtree(el, b)).toBe(true)
  })

  it('closestLogicalOverlay：物理链 / portal 锚点链上溯匹配选择器，未命中返回 null', () => {
    const modal = document.createElement('oas-modal')
    modal.setAttribute('visible', '')
    const owner = document.createElement('div')
    modal.appendChild(owner)
    document.body.appendChild(modal)
    const host = document.createElement('div')
    document.body.appendChild(host)
    const el = document.createElement('div')
    host.appendChild(el)
    setConfigContextAnchor(host, owner)

    // 物理链命中
    expect(closestLogicalOverlay(owner, 'oas-modal[visible]')).toBe(modal)
    // portal 锚点链命中（物理 closest 判定为 null——跨 portal 归属判定的消解路径）
    expect(el.closest('oas-modal[visible]')).toBeNull()
    expect(closestLogicalOverlay(el, 'oas-modal[visible]')).toBe(modal)
    // 未命中返回 null
    const drawer = document.createElement('oas-drawer')
    drawer.setAttribute('visible', '')
    document.body.appendChild(drawer)
    expect(closestLogicalOverlay(el, 'oas-drawer[visible]')).toBeNull()
    // 空参返回 null
    expect(closestLogicalOverlay(null, 'oas-modal[visible]')).toBeNull()
  })
})
