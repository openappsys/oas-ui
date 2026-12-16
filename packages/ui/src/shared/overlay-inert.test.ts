import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { acquireModalInert } from './overlay-inert.js'
import { setConfigContextAnchor, clearConfigContextAnchor } from '@oas-ui/core/config-context'

/** 造一个 body 直接子节点（背景兄弟或模态壳） */
function child(id: string): HTMLElement {
  const el = document.createElement('div')
  el.id = id
  document.body.appendChild(el)
  return el
}

describe('shared/overlay-inert', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('body 兄弟子树设 inert：模态与 body/html 自身豁免，释放还原', () => {
    const modal = child('m')
    const bgA = child('bg-a')
    const bgB = child('bg-b')
    const release = acquireModalInert(modal)
    expect(bgA.hasAttribute('inert'), '背景兄弟 A 被屏蔽').toBe(true)
    expect(bgB.hasAttribute('inert'), '背景兄弟 B 被屏蔽').toBe(true)
    expect(modal.hasAttribute('inert'), '模态自身不屏蔽').toBe(false)
    expect(document.body.hasAttribute('inert'), '防自锁：body 永不 inert').toBe(false)
    expect(document.documentElement.hasAttribute('inert'), '防自锁：html 永不 inert').toBe(false)
    release()
    expect(bgA.hasAttribute('inert'), '释放后背景 A 还原').toBe(false)
    expect(bgB.hasAttribute('inert'), '释放后背景 B 还原').toBe(false)
  })

  it('含模态的祖先链豁免：路径节点不设 inert、路径外兄弟分支整棵屏蔽', () => {
    const app = child('app')
    const other = child('other')
    const modal = document.createElement('div')
    modal.id = 'm'
    const sidebar = document.createElement('div')
    sidebar.id = 'sidebar'
    app.append(modal, sidebar)
    const release = acquireModalInert(modal)
    expect(app.hasAttribute('inert'), '模态祖先（路径节点）豁免').toBe(false)
    expect(modal.hasAttribute('inert'), '模态自身豁免').toBe(false)
    expect(sidebar.hasAttribute('inert'), '路径内的兄弟分支屏蔽（钻取语义）').toBe(true)
    expect(other.hasAttribute('inert'), '路径外子树屏蔽').toBe(true)
    release()
    expect(sidebar.hasAttribute('inert'), '释放后兄弟分支还原').toBe(false)
    expect(other.hasAttribute('inert'), '释放后路径外还原').toBe(false)
  })

  it('portal 宿主豁免：交互面随面板在宿主，组件壳可被屏蔽（嵌套栈顶语义）', () => {
    const modal = child('modal-shell')
    const host = child('portal-host')
    const bg = child('bg')
    const release = acquireModalInert(modal, { getPortalHost: () => host })
    expect(host.hasAttribute('inert'), 'portal 宿主（交互面）豁免').toBe(false)
    expect(bg.hasAttribute('inert'), '背景屏蔽').toBe(true)
    expect(modal.hasAttribute('inert'), '组件壳不在豁免路径（面板已搬离，交互面在宿主）').toBe(true)
    release()
    expect(host.hasAttribute('inert')).toBe(false)
    expect(bg.hasAttribute('inert')).toBe(false)
    expect(modal.hasAttribute('inert')).toBe(false)
  })

  it('portal 宿主的祖先链同样豁免（宿主挂在深层容器内时不被祖先断链）', () => {
    const shell = child('deep-container')
    const host = document.createElement('div')
    host.id = 'portal-host'
    shell.appendChild(host)
    const modal = child('modal-shell')
    const release = acquireModalInert(modal, { getPortalHost: () => host })
    expect(shell.hasAttribute('inert'), '宿主祖先（路径节点）豁免').toBe(false)
    expect(host.hasAttribute('inert')).toBe(false)
    release()
    expect(shell.hasAttribute('inert')).toBe(false)
  })

  it('嵌套模态：栈顶屏蔽下层模态，关栈顶自动回退豁免下一层', () => {
    const a = child('modal-a')
    const b = child('modal-b')
    const bg = child('bg')
    const releaseA = acquireModalInert(a)
    expect(bg.hasAttribute('inert')).toBe(true)
    const releaseB = acquireModalInert(b)
    expect(a.hasAttribute('inert'), '下层模态被栈顶屏蔽').toBe(true)
    expect(b.hasAttribute('inert'), '栈顶模态豁免').toBe(false)
    expect(bg.hasAttribute('inert'), '背景保持屏蔽').toBe(true)
    releaseB()
    expect(a.hasAttribute('inert'), '栈顶关闭后回退豁免下层模态').toBe(false)
    expect(bg.hasAttribute('inert'), '下层模态仍在，背景保持屏蔽').toBe(true)
    releaseA()
    expect(bg.hasAttribute('inert'), '全部关闭后还原').toBe(false)
  })

  it('嵌套模态 portal 形态：栈顶宿主豁免、下层宿主被屏蔽', () => {
    const a = child('modal-a')
    const hostA = child('host-a')
    const b = child('modal-b')
    const hostB = child('host-b')
    const bg = child('bg')
    const releaseA = acquireModalInert(a, { getPortalHost: () => hostA })
    const releaseB = acquireModalInert(b, { getPortalHost: () => hostB })
    expect(hostB.hasAttribute('inert'), '栈顶宿主可交互').toBe(false)
    expect(hostA.hasAttribute('inert'), '下层模态宿主被栈顶屏蔽').toBe(true)
    expect(bg.hasAttribute('inert')).toBe(true)
    releaseB()
    expect(hostA.hasAttribute('inert'), '栈顶关闭后下层宿主恢复可交互').toBe(false)
    releaseA()
    expect(bg.hasAttribute('inert')).toBe(false)
  })

  it('嵌套 portal 宿主带 config-context 锚点：锚点跳转不得把下层宿主容器误豁免', () => {
    const a = child('modal-a2')
    const hostA = child('host-a2')
    const b = child('modal-b2')
    const hostB = child('host-b2')
    const bg = child('bg')
    // 真实 portal 会话形态：B.host 经锚点逻辑挂回 owner（B 元素物理在 A.host 内桥接）
    setConfigContextAnchor(hostB, b)
    hostA.appendChild(b)
    try {
      const releaseA = acquireModalInert(a, { getPortalHost: () => hostA })
      const releaseB = acquireModalInert(b, { getPortalHost: () => hostB })
      expect(hostB.hasAttribute('inert'), '栈顶宿主豁免').toBe(false)
      expect(hostA.hasAttribute('inert'), '锚点跳转不得豁免下层宿主容器（嵌套屏蔽保持）').toBe(true)
      releaseB()
      expect(hostA.hasAttribute('inert'), '栈顶关闭后下层宿主恢复').toBe(false)
      releaseA()
      expect(bg.hasAttribute('inert')).toBe(false)
    } finally {
      clearConfigContextAnchor(hostB)
    }
  })

  it('原带 inert 的节点释放后保持原状（不得替宿主移除）', () => {
    const modal = child('m')
    const bg = child('bg')
    bg.setAttribute('inert', '')
    const release = acquireModalInert(modal)
    expect(bg.hasAttribute('inert')).toBe(true)
    release()
    expect(bg.hasAttribute('inert'), '释放后仍保留宿主原有 inert').toBe(true)
    bg.removeAttribute('inert')
    const release2 = acquireModalInert(modal)
    expect(bg.hasAttribute('inert')).toBe(true)
    release2()
    expect(bg.hasAttribute('inert')).toBe(false)
  })

  it('多句柄释放幂等；同模态重复获取后旧句柄作废', () => {
    const a = child('a')
    const b = child('b')
    const bg = child('bg')
    const releaseA1 = acquireModalInert(a)
    const releaseA2 = acquireModalInert(a)
    const releaseB = acquireModalInert(b)
    expect(bg.hasAttribute('inert')).toBe(true)
    expect(() => releaseA1(), '作废旧句柄释放不抛错且无效果').not.toThrow()
    expect(a.hasAttribute('inert'), '旧句柄作废后 a 仍被新栈顶屏蔽').toBe(true)
    expect(() => releaseB(), '释放不抛错').not.toThrow()
    expect(() => releaseB(), '二次释放幂等').not.toThrow()
    expect(a.hasAttribute('inert'), 'b 关闭后 a 恢复为栈顶豁免').toBe(false)
    expect(bg.hasAttribute('inert')).toBe(true)
    releaseA2()
    expect(bg.hasAttribute('inert')).toBe(false)
  })

  it('无 document 环境不抛错（SSR/无 DOM 安全）', () => {
    const modal = document.createElement('div')
    vi.stubGlobal('document', undefined)
    try {
      let release: () => void = () => {}
      expect(() => {
        release = acquireModalInert(modal)
      }, '无 document 时获取为空操作').not.toThrow()
      expect(() => release()).not.toThrow()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('SSR 渲染段（__OAS_SSR__ 标记）空操作：不触碰背景', () => {
    const modal = child('m')
    const bg = child('bg')
    ;(window as unknown as { __OAS_SSR__?: boolean }).__OAS_SSR__ = true
    try {
      const release = acquireModalInert(modal)
      expect(bg.hasAttribute('inert'), '渲染段不设 inert').toBe(false)
      expect(() => release()).not.toThrow()
    } finally {
      delete (window as unknown as { __OAS_SSR__?: boolean }).__OAS_SSR__
    }
  })

  it('释放后重新获取：重算重新施加（开-关-开循环）', () => {
    const modal = child('m')
    const bg = child('bg')
    const r1 = acquireModalInert(modal)
    expect(bg.hasAttribute('inert')).toBe(true)
    r1()
    expect(bg.hasAttribute('inert')).toBe(false)
    const r2 = acquireModalInert(modal)
    expect(bg.hasAttribute('inert'), '再次获取重新施加').toBe(true)
    r2()
    expect(bg.hasAttribute('inert')).toBe(false)
  })

  it('断连残留兜底：登记模态被移出文档后重算视为失效（不屏蔽全页）', () => {
    const wrap = child('wrap')
    const modal = document.createElement('div')
    modal.id = 'm'
    wrap.appendChild(modal)
    const bg = child('bg')
    const release = acquireModalInert(modal)
    expect(bg.hasAttribute('inert')).toBe(true)
    // 模态被外力移除（组件断连兜底未及时释放的防御路径）：下次重算不得继续屏蔽
    modal.remove()
    const other = child('m2')
    const release2 = acquireModalInert(other)
    expect(bg.hasAttribute('inert'), '失效条目不参与屏蔽').toBe(true)
    expect(bg.getAttribute('inert')).toBe('')
    release()
    release2()
    expect(bg.hasAttribute('inert')).toBe(false)
  })

  // —— 跨 shadow 场景：模态栖身于自定义元素 shadowRoot 内（组合树判定）——

  function defineShadowHost(name: string): typeof HTMLElement {
    class XApp extends HTMLElement {
      constructor() {
        super()
        this.attachShadow({ mode: 'open' })
      }
    }
    if (!customElements.get(name)) customElements.define(name, XApp)
    return customElements.get(name) as typeof HTMLElement
  }

  it('shadow 内原位模态：host 与内部路径豁免、外部与 shadow 内兄弟屏蔽（跨 shadow 不自锁）', () => {
    defineShadowHost('x-app-inert-a')
    const bg = child('bg-x')
    const xApp = document.createElement('x-app-inert-a')
    xApp.id = 'x-app-a'
    document.body.appendChild(xApp)
    const wrap = document.createElement('div')
    wrap.className = 'wrap'
    const modal = document.createElement('div')
    modal.id = 'm-x'
    wrap.appendChild(modal)
    xApp.shadowRoot!.appendChild(wrap)
    const innerSibling = document.createElement('div')
    innerSibling.className = 'inner-sibling'
    xApp.shadowRoot!.appendChild(innerSibling)
    const release = acquireModalInert(modal)
    expect(xApp.hasAttribute('inert'), 'shadow host 不被 inert（跨 shadow contains=false 曾致宿主整棵自锁）').toBe(
      false,
    )
    expect(wrap.hasAttribute('inert'), 'shadow 内路径节点豁免').toBe(false)
    expect(modal.hasAttribute('inert'), '模态自身豁免').toBe(false)
    expect(bg.hasAttribute('inert'), 'x-app 外背景兄弟屏蔽').toBe(true)
    expect(innerSibling.hasAttribute('inert'), 'shadow 内路径外兄弟屏蔽（组合树钻取）').toBe(true)
    release()
    expect(xApp.hasAttribute('inert'), '释放后宿主还原').toBe(false)
    expect(bg.hasAttribute('inert'), '释放后背景还原').toBe(false)
    expect(innerSibling.hasAttribute('inert'), '释放后 shadow 内兄弟还原').toBe(false)
  })

  it('shadow 内模态 + portal 宿主在 body 下：背景（含 shadow host）屏蔽、宿主豁免', () => {
    defineShadowHost('x-app-inert-b')
    const xApp = document.createElement('x-app-inert-b')
    xApp.id = 'x-app-b'
    document.body.appendChild(xApp)
    const modal = document.createElement('div')
    modal.id = 'm-y'
    xApp.shadowRoot!.appendChild(modal)
    const host = child('portal-host-y')
    const release = acquireModalInert(modal, { getPortalHost: () => host })
    expect(host.hasAttribute('inert'), 'portal 宿主（交互面）豁免').toBe(false)
    expect(xApp.hasAttribute('inert'), 'owner 所在 shadow 宿主被屏蔽（host 在 body 下不豁免 owner 链——嵌套语义）').toBe(
      true,
    )
    release()
    expect(xApp.hasAttribute('inert'), '释放还原').toBe(false)
  })

  it('portal 宿主在 owner.shadowRoot 内：组合链经 owner，宿主与 owner 均不被 inert', () => {
    defineShadowHost('x-app-inert-c')
    const bg = child('bg-z')
    const xApp = document.createElement('x-app-inert-c')
    xApp.id = 'x-app-c'
    document.body.appendChild(xApp)
    // owner（模态组件）是自定义元素、自带 shadowRoot——fs===owner 形态下 portal 宿主落
    // owner.shadowRoot（overlay-fullscreen 的挂载目标解析），owner 整体栖身外层宿主 shadow
    const modal = document.createElement('x-app-inert-a')
    modal.id = 'm-z'
    xApp.shadowRoot!.appendChild(modal)
    const host = document.createElement('div')
    host.id = 'portal-host-z'
    modal.shadowRoot!.appendChild(host)
    const release = acquireModalInert(modal, { getPortalHost: () => host })
    expect(host.hasAttribute('inert'), '宿主（交互面）豁免').toBe(false)
    expect(xApp.hasAttribute('inert'), '组合链经 shadow host：外层宿主不被 inert').toBe(false)
    expect(modal.hasAttribute('inert'), 'owner 自身（路径节点）不被 inert').toBe(false)
    expect(bg.hasAttribute('inert'), 'x-app 外背景屏蔽').toBe(true)
    release()
    expect(bg.hasAttribute('inert'), '释放还原').toBe(false)
  })
})
