import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { acquireModalInert } from './overlay-inert.js'
import { mountOverlayPortal, type OverlayPortalSession } from './overlay-portal.js'
import { setConfigContextAnchor, clearConfigContextAnchor } from '@oas-ui/core/config-context'
import { OASModal } from '../feedback/modal/oas-modal.js'

/** 造一个 body 直接子节点（背景兄弟或模态壳） */
function child(id: string): HTMLElement {
  const el = document.createElement('div')
  el.id = id
  document.body.appendChild(el)
  return el
}

describe('shared/overlay-inert', () => {
  let portalSessions: OverlayPortalSession[] = []

  beforeEach(() => {
    portalSessions = []
    document.body.innerHTML = ''
  })

  afterEach(() => {
    for (const s of portalSessions) s.destroy()
    portalSessions = []
    document.body.innerHTML = ''
  })

  /** 真实 portal 会话骨架：在 owner.shadowRoot 内造面板并挂载（登记 activeHosts + 锚点 + owner 反引） */
  function portalRig(
    owner: HTMLElement,
    component: string,
    options?: { target?: HTMLElement; slotSelector?: string },
  ): OverlayPortalSession {
    const shadow = owner.shadowRoot ?? owner.attachShadow({ mode: 'open' })
    const panel = document.createElement('div')
    panel.className = `${component}-panel`
    shadow.appendChild(panel)
    const session = mountOverlayPortal({
      component,
      style: '',
      panel,
      owner,
      ...(options?.target ? { target: options.target } : {}),
      ...(options?.slotSelector ? { slotSelector: options.slotSelector } : {}),
    })!
    portalSessions.push(session)
    return session
  }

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

  it('modal 内已打开的 append-to 浮层宿主豁免，外部无关 append-to 浮层仍屏蔽，释放全部还原', () => {
    const bg = child('bg-portal')
    const modal = child('modal-portal')
    const modalSession = portalRig(modal, 'modal', { slotSelector: ':scope > *' })

    // modal light DOM 内的 tooltip（随桥接进 modal 宿主）+ 外部无关 tooltip
    const tip = document.createElement('div')
    modal.appendChild(tip)
    const outsideTip = child('outside-tip')
    const tipSession = portalRig(tip, 'tooltip', { target: document.body })
    const outsideSession = portalRig(outsideTip, 'tooltip', { target: document.body })
    // modal shadow 内的 select（跨 shadow 归属）
    const sel = document.createElement('div')
    modal.shadowRoot!.appendChild(sel)
    const selSession = portalRig(sel, 'select')

    // 模态晚于浮层激活（或另一模态开关触发全量重算）：兄弟节点上的浮层宿主不得被误屏蔽
    const release = acquireModalInert(modal, { getPortalHost: () => modalSession.host })
    expect(modalSession.host.hasAttribute('inert'), '栈顶模态宿主豁免').toBe(false)
    expect(tipSession.host.hasAttribute('inert'), 'modal light DOM 内 append-to tooltip 宿主豁免').toBe(false)
    expect(selSession.host.hasAttribute('inert'), 'modal shadow 内 select 宿主豁免').toBe(false)
    expect(outsideSession.host.hasAttribute('inert'), '外部无关 append-to 浮层仍被屏蔽').toBe(true)
    expect(bg.hasAttribute('inert'), '背景仍被屏蔽').toBe(true)

    release()
    for (const [label, el] of [
      ['modalHost', modalSession.host],
      ['tipHost', tipSession.host],
      ['selHost', selSession.host],
      ['outsideHost', outsideSession.host],
      ['bg', bg],
    ] as const) {
      expect(el.hasAttribute('inert'), `释放后 ${label} 还原`).toBe(false)
    }
  })

  it('多级 portal 浮层（modal → tooltip → popover → select）逆序挂载：不动点逐级收敛豁免', () => {
    const modal = child('modal-multi')
    const tip = document.createElement('div')
    const tipContent = document.createElement('div')
    tipContent.setAttribute('slot', 'content')
    const pop = document.createElement('div')
    const popContent = document.createElement('div')
    popContent.setAttribute('slot', 'content')
    const sel = document.createElement('div')
    popContent.appendChild(sel)
    pop.appendChild(popContent)
    tipContent.appendChild(pop)
    tip.appendChild(tipContent)
    modal.appendChild(tip)

    // 自底向上挂载（activeHosts 登记序 = select → popover → tooltip → modal），且每级桥接
    // 都切断物理链、只靠 config-context 锚点跳回 owner——单趟扫描无法豁免，必须不动点收敛
    const selSession = portalRig(sel, 'select')
    const popSession = portalRig(pop, 'popover', { slotSelector: '[slot="content"]' })
    const tipSession = portalRig(tip, 'tooltip', { target: document.body, slotSelector: '[slot="content"]' })
    const modalSession = portalRig(modal, 'modal', { slotSelector: ':scope > *' })

    expect(modal.contains(pop), '前置：桥接后物理链已断（popover 内容在 tooltip 宿主内）').toBe(false)
    expect(tip.contains(sel), '前置：select 在 popover 宿主内，物理链已断').toBe(false)

    const release = acquireModalInert(modal, { getPortalHost: () => modalSession.host })
    expect(modalSession.host.hasAttribute('inert')).toBe(false)
    expect(tipSession.host.hasAttribute('inert'), '第一级浮层（tooltip）豁免').toBe(false)
    expect(popSession.host.hasAttribute('inert'), '第二级浮层（tooltip 内 popover）豁免').toBe(false)
    expect(selSession.host.hasAttribute('inert'), '第三级浮层（popover 内 select）豁免').toBe(false)
    release()
  })

  it('嵌套模态栈顶切换：下层模态的 append-to 浮层仍屏蔽，回退下层后恢复豁免', () => {
    const bg = child('bg-nested-portal')
    // 兄弟双模态：B 的 owner 不在 A 内（反之亦然），栈顶只豁免自己一条交互链
    const modalA = child('modal-a-portal')
    const tipA = document.createElement('div')
    modalA.appendChild(tipA)
    const modalB = child('modal-b-portal')
    const selB = document.createElement('div')
    modalB.appendChild(selB)

    const hostA = portalRig(modalA, 'modal', { slotSelector: ':scope > *' })
    const hostTipA = portalRig(tipA, 'tooltip', { target: document.body })
    const hostB = portalRig(modalB, 'modal', { target: document.body, slotSelector: ':scope > *' })
    const hostSelB = portalRig(selB, 'select')

    const releaseA = acquireModalInert(modalA, { getPortalHost: () => hostA.host })
    const releaseB = acquireModalInert(modalB, { getPortalHost: () => hostB.host })
    expect(hostB.host.hasAttribute('inert'), '栈顶模态宿主豁免').toBe(false)
    expect(hostSelB.host.hasAttribute('inert'), '栈顶模态内浮层豁免').toBe(false)
    expect(hostA.host.hasAttribute('inert'), '下层模态宿主被栈顶屏蔽').toBe(true)
    expect(hostTipA.host.hasAttribute('inert'), '下层模态的浮层同样被栈顶屏蔽').toBe(true)
    expect(bg.hasAttribute('inert')).toBe(true)

    releaseB()
    expect(hostA.host.hasAttribute('inert'), '回退下层后模态宿主恢复豁免').toBe(false)
    expect(hostTipA.host.hasAttribute('inert'), '回退下层后其浮层恢复豁免').toBe(false)
    expect(hostB.host.hasAttribute('inert'), 'owner 不在栈顶子树内的原栈顶模态转为被屏蔽').toBe(true)
    expect(hostSelB.host.hasAttribute('inert'), '原栈顶模态的浮层转为被屏蔽').toBe(true)
    expect(bg.hasAttribute('inert')).toBe(true)

    // light DOM 嵌套（B 元素在 A 内并随桥接进 A 宿主）：B 在顶时 A 及其浮层仍被屏蔽；
    // B 关闭回收宿主后回退 A，A 及其浮层恢复可交互
    const nestedB = document.createElement('div')
    const selNested = document.createElement('div')
    nestedB.appendChild(selNested)
    modalA.appendChild(nestedB)
    hostA.bridgeSlots()
    const hostNestedB = portalRig(nestedB, 'drawer', { target: document.body, slotSelector: ':scope > *' })
    const hostSelNested = portalRig(selNested, 'select')
    const releaseNested = acquireModalInert(nestedB, { getPortalHost: () => hostNestedB.host })
    expect(hostNestedB.host.hasAttribute('inert')).toBe(false)
    expect(hostSelNested.host.hasAttribute('inert')).toBe(false)
    expect(hostA.host.hasAttribute('inert'), 'light DOM 嵌套时外层宿主被内层屏蔽').toBe(true)
    expect(hostTipA.host.hasAttribute('inert'), 'light DOM 嵌套时外层浮层被内层屏蔽').toBe(true)
    releaseNested()
    hostSelNested.destroy()
    hostNestedB.destroy()
    expect(hostA.host.hasAttribute('inert'), '内层关闭回收后外层宿主恢复豁免').toBe(false)
    expect(hostTipA.host.hasAttribute('inert'), '内层关闭回收后外层浮层恢复豁免').toBe(false)

    releaseA()
    for (const el of [hostA.host, hostTipA.host, hostB.host, hostSelB.host, bg]) {
      expect(el.hasAttribute('inert'), '全部释放后还原').toBe(false)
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

  it('非栈顶模态重复获取原位刷新豁免根：不重排栈序，栈顶模态保持可交互，旧句柄释放为 no-op', () => {
    const a = child('modal-a-refresh')
    const hostA1 = child('host-a1')
    const hostA2 = child('host-a2')
    const b = child('modal-b-refresh')
    const hostB = child('host-b-refresh')
    const bg = child('bg-refresh')

    const releaseA1 = acquireModalInert(a, { getPortalHost: () => hostA1 })
    const releaseB = acquireModalInert(b, { getPortalHost: () => hostB })
    expect(hostA1.hasAttribute('inert'), '下层宿主 A1 被栈顶 B 屏蔽').toBe(true)
    expect(hostB.hasAttribute('inert'), '栈顶 B 可交互').toBe(false)

    // A 的 portal 宿主迁移/热拆（迁入外层容器 hostA1 内的 A2 接管），仅重取 A 句柄刷新豁免根
    hostA1.appendChild(hostA2)
    const releaseA2 = acquireModalInert(a, { getPortalHost: () => hostA2 })
    expect(hostB.hasAttribute('inert'), 'A 刷新豁免根后栈顶仍是 B').toBe(false)
    expect(hostA2.closest('[inert]'), 'A 的新宿主所在子树仍被栈顶 B 屏蔽').toBe(hostA1)
    expect(bg.hasAttribute('inert'), '背景保持屏蔽').toBe(true)

    // 旧句柄在新句柄返回后调用为 no-op，不得误删新登记或重排
    releaseA1()
    expect(hostB.hasAttribute('inert'), '旧句柄释放不影响栈顶 B').toBe(false)
    expect(hostA2.closest('[inert]'), '旧句柄释放不误删 A 的新登记').toBe(hostA1)

    // 关闭栈顶 B：豁免回退到 A 的新宿主 A2，其外层容器（上一轮被 B 屏蔽的 hostA1）精确还原为路径豁免
    releaseB()
    expect(hostA2.hasAttribute('inert'), 'B 关闭后 A 的新宿主恢复可交互').toBe(false)
    expect(hostA1.hasAttribute('inert'), 'A 新宿主的外层容器恢复豁免，无上一轮 inert 残留').toBe(false)
    expect(bg.hasAttribute('inert'), 'A 仍在，背景保持屏蔽').toBe(true)
    hostA1.remove()

    releaseA2()
    expect(bg.hasAttribute('inert'), '全部关闭后背景还原').toBe(false)
  })

  it('真实 portal 会话热拆重建宿主后重复获取：栈顶保持 B，A 旧宿主还原、新宿主被屏蔽', () => {
    const modalA = child('modal-a-portal-refresh')
    const modalB = child('modal-b-portal-refresh')
    const bg = child('bg-portal-refresh')
    const sessionA1 = portalRig(modalA, 'modal', { slotSelector: ':scope > *' })
    const sessionB = portalRig(modalB, 'modal', { target: document.body, slotSelector: ':scope > *' })

    acquireModalInert(modalA, { getPortalHost: () => sessionA1.host })
    const releaseB = acquireModalInert(modalB, { getPortalHost: () => sessionB.host })
    expect(sessionA1.host.hasAttribute('inert')).toBe(true)
    expect(sessionB.host.hasAttribute('inert')).toBe(false)

    // A 热拆 append-to：旧会话销毁（旧宿主断连），原位会话重建后再取句柄
    const oldHost = sessionA1.host
    sessionA1.destroy()
    const sessionA2 = portalRig(modalA, 'modal', { slotSelector: ':scope > *' })
    const releaseA2 = acquireModalInert(modalA, { getPortalHost: () => sessionA2.host })

    expect(sessionB.host.hasAttribute('inert'), '栈顶 B 保持可交互').toBe(false)
    expect(sessionA2.host.hasAttribute('inert'), 'A 新宿主被栈顶 B 屏蔽').toBe(true)
    expect(oldHost.isConnected, 'A 旧宿主已随会话销毁断连（重算不操作断连节点）').toBe(false)
    expect(bg.hasAttribute('inert')).toBe(true)

    releaseB()
    expect(sessionA2.host.hasAttribute('inert'), 'B 关闭后 A 新宿主恢复豁免').toBe(false)
    releaseA2()
    expect(bg.hasAttribute('inert')).toBe(false)
  })

  it('宿主 shadow 子树重建：重算不对断连旧节点新增 inert，但清除本轮由我们加上的 inert；原带 inert 的断连节点不触碰', () => {
    defineShadowHost('x-app-inert-rebuild')
    const xApp = document.createElement('x-app-inert-rebuild')
    document.body.appendChild(xApp)
    const bg = child('bg-rebuild')
    const oldWrap = document.createElement('div')
    const modal = document.createElement('div')
    oldWrap.appendChild(modal)
    const oldSibling = document.createElement('div')
    const preInertSibling = document.createElement('div')
    preInertSibling.setAttribute('inert', '')
    xApp.shadowRoot!.replaceChildren(oldWrap, oldSibling, preInertSibling)

    const release = acquireModalInert(modal)
    expect(oldSibling.hasAttribute('inert'), '旧 shadow 兄弟分支已施加 inert').toBe(true)
    expect(bg.hasAttribute('inert')).toBe(true)

    // 重建宿主 shadow 子树：modal 移入新分支保持连接，两个旧兄弟节点脱离文档
    const newWrap = document.createElement('div')
    newWrap.appendChild(modal)
    const newSibling = document.createElement('div')
    xApp.shadowRoot!.replaceChildren(newWrap, newSibling)
    expect(oldSibling.isConnected).toBe(false)
    expect(preInertSibling.isConnected).toBe(false)

    const setSpy = vi.spyOn(oldSibling, 'setAttribute')
    const removeSpy = vi.spyOn(oldSibling, 'removeAttribute')
    const preSetSpy = vi.spyOn(preInertSibling, 'setAttribute')
    const preRemoveSpy = vi.spyOn(preInertSibling, 'removeAttribute')
    // 触发全量重算（同模态重取句柄刷新豁免根）
    const release2 = acquireModalInert(modal)
    expect(setSpy, '重算不对断连旧节点新增 inert').not.toHaveBeenCalled()
    expect(removeSpy, '本轮由我们加上的 inert 即使在断连节点上也必须清除').toHaveBeenCalledTimes(1)
    expect(removeSpy).toHaveBeenCalledWith('inert')
    expect(oldSibling.hasAttribute('inert'), '断连旧节点重挂前已恢复干净').toBe(false)
    expect(preSetSpy, '原带 inert 的断连节点不重写').not.toHaveBeenCalled()
    expect(preRemoveSpy, '原带 inert 的断连节点不移除其原有 inert').not.toHaveBeenCalled()
    expect(preInertSibling.hasAttribute('inert'), '原带 inert 保持原状').toBe(true)
    expect(newSibling.hasAttribute('inert'), '新 shadow 兄弟分支正常屏蔽').toBe(true)
    expect(modal.hasAttribute('inert'), 'modal 保持可交互').toBe(false)
    expect(bg.hasAttribute('inert')).toBe(true)

    release()
    release2()
    expect(bg.hasAttribute('inert')).toBe(false)
    expect(newSibling.hasAttribute('inert')).toBe(false)
  })

  it('背景节点摘下→重算→插回：摘下期间清掉本轮 inert，插回后无残留，再重算仍屏蔽且关模态可还原', () => {
    const modal = child('modal-detach-bg')
    const bg = child('bg-detach')
    const release1 = acquireModalInert(modal)
    expect(bg.hasAttribute('inert')).toBe(true)

    // 框架在模态期间摘下背景节点，随后发生全量重算
    bg.remove()
    expect(bg.isConnected).toBe(false)
    const release2 = acquireModalInert(modal)
    expect(bg.hasAttribute('inert'), '断连期间重算必须清除本轮由我们加上的 inert').toBe(false)

    // 重新插回（模态仍开）：不得携带残留 inert；再次重算后恢复屏蔽
    document.body.appendChild(bg)
    expect(bg.hasAttribute('inert'), '重挂后无 inert 残留').toBe(false)
    const release3 = acquireModalInert(modal)
    expect(bg.hasAttribute('inert'), '模态仍开时重算重新屏蔽插回的背景').toBe(true)

    release1()
    release2()
    release3()
    expect(bg.hasAttribute('inert'), '模态关闭后背景精确还原（不得因断连重挂被误记为原生 inert）').toBe(false)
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

  // —— slot 投影宿主场景：模态位于自定义元素 light DOM、经其 shadow 内 <slot> 投影至扁平树 ——

  function defineXCard(name: string): typeof HTMLElement {
    class XCard extends HTMLElement {
      constructor() {
        super()
        this.attachShadow({ mode: 'open' })
      }
    }
    if (!customElements.get(name)) customElements.define(name, XCard)
    return customElements.get(name) as typeof HTMLElement
  }

  it('slot 投影宿主（x-card shadow 包裹）内原位模态：shadow 路径链豁免、slot 外控件仍屏蔽、关闭精确还原', () => {
    defineXCard('x-card-inert-slot')
    const bg = child('bg-slot')
    const xCard = document.createElement('x-card-inert-slot')
    xCard.id = 'x-card-slot'
    document.body.appendChild(xCard)
    // 真实卡片形态：shadow 内 .card-link > .card > .body > <slot>；slot 之外另有独立可聚焦按钮与兄弟分支
    xCard.shadowRoot!.innerHTML =
      '<div class="card-link"><div class="card"><div class="body"><slot></slot></div></div></div>' +
      '<button class="outside" type="button">slot 外按钮</button><div class="shadow-sibling"></div>'
    const demoBody = document.createElement('div')
    demoBody.className = 'demo-body'
    const modal = document.createElement('div')
    modal.id = 'modal-basic'
    modal.setAttribute('role', 'dialog')
    demoBody.appendChild(modal)
    const header = document.createElement('div')
    header.className = 'demo-header'
    // 宿主 light DOM：投影内容容器（路径）与兄弟分支（非路径）
    xCard.append(header, demoBody)
    const root = xCard.shadowRoot!
    const cardLink = root.querySelector<HTMLElement>('.card-link')!
    const card = root.querySelector<HTMLElement>('.card')!
    const body = root.querySelector<HTMLElement>('.body')!
    const slot = root.querySelector<HTMLElement>('slot')!
    const outside = root.querySelector<HTMLElement>('.outside')!
    const shadowSibling = root.querySelector<HTMLElement>('.shadow-sibling')!

    const release = acquireModalInert(modal)
    expect(xCard.hasAttribute('inert'), '宿主自身豁免').toBe(false)
    expect(cardLink.hasAttribute('inert'), 'shadow 路径 .card-link 豁免（扁平树 slot 投影链）').toBe(false)
    expect(card.hasAttribute('inert'), 'shadow 路径 .card 豁免').toBe(false)
    expect(body.hasAttribute('inert'), 'shadow 路径 .body 豁免').toBe(false)
    expect(slot.hasAttribute('inert'), 'shadow 路径 <slot> 豁免').toBe(false)
    expect(modal.hasAttribute('inert'), '投影 modal 自身豁免').toBe(false)
    expect(header.hasAttribute('inert'), 'light DOM 路径外兄弟分支屏蔽').toBe(true)
    expect(outside.hasAttribute('inert'), 'shadow 内 slot 之外的独立控件仍屏蔽（不过度豁免）').toBe(true)
    expect(shadowSibling.hasAttribute('inert'), 'shadow 内路径外兄弟分支屏蔽').toBe(true)
    expect(bg.hasAttribute('inert'), 'x-card 外背景兄弟屏蔽').toBe(true)

    release()
    for (const [label, el] of [
      ['card-link', cardLink],
      ['card', card],
      ['body', body],
      ['slot', slot],
      ['header', header],
      ['outside', outside],
      ['shadow-sibling', shadowSibling],
      ['bg', bg],
    ] as const) {
      expect(el.hasAttribute('inert'), `释放后 ${label} 精确还原`).toBe(false)
    }
  })

  it('嵌套 oas-modal（外层 light DOM 内原位内层，portal="off"）：外层 dialog 无 inert、内层可聚焦、关内层焦点与豁免回退外层', async () => {
    if (!customElements.get('oas-modal')) customElements.define('oas-modal', OASModal)
    const bg = child('bg-nest')
    const outer = document.createElement('oas-modal') as HTMLElement
    outer.id = 'outer'
    outer.setAttribute('visible', '')
    outer.setAttribute('transition', 'none')
    outer.setAttribute('portal', 'off')
    outer.innerHTML = '<p>外层</p>'
    document.body.appendChild(outer)
    await Promise.resolve()
    const outerDialog = outer.shadowRoot!.querySelector<HTMLElement>('.dialog')!
    const outerFooter = outer.shadowRoot!.querySelector<HTMLElement>('.footer')!
    const outerCancel = outer.shadowRoot!.querySelector<HTMLElement>('[part="cancel"]')!
    expect(outer.shadowRoot!.activeElement, '外层打开后默认聚焦取消按钮').toBe(outerCancel)

    const inner = document.createElement('oas-modal') as HTMLElement
    inner.id = 'inner'
    inner.setAttribute('visible', '')
    inner.setAttribute('transition', 'none')
    inner.setAttribute('portal', 'off')
    inner.innerHTML = '<p>内层</p>'
    outer.appendChild(inner)
    await Promise.resolve()
    const innerCancel = inner.shadowRoot!.querySelector<HTMLElement>('[part="cancel"]')!
    expect(inner.hasAttribute('inert'), '内层（栈顶锚点）豁免').toBe(false)
    expect(outerDialog.hasAttribute('inert'), '外层 .dialog（扁平树经 slot 的路径节点）豁免').toBe(false)
    expect(outerFooter.hasAttribute('inert'), '外层路径外区域（footer）被栈顶屏蔽').toBe(true)
    expect(bg.hasAttribute('inert'), '背景保持屏蔽').toBe(true)
    expect(innerCancel.hasAttribute('inert'), '内层取消按钮可交互').toBe(false)
    expect(inner.shadowRoot!.activeElement, '内层可聚焦（打开即聚焦取消按钮）').toBe(innerCancel)

    inner.removeAttribute('visible')
    await Promise.resolve()
    expect(outerDialog.hasAttribute('inert'), '关内层后外层 .dialog 保持豁免').toBe(false)
    expect(outerFooter.hasAttribute('inert'), '关内层后外层 footer 恢复可交互').toBe(false)
    expect(bg.hasAttribute('inert'), '外层仍在，背景保持屏蔽').toBe(true)
    expect(document.activeElement, '焦点回退外层模态').toBe(outer)

    outer.removeAttribute('visible')
    await Promise.resolve()
    expect(bg.hasAttribute('inert'), '全部关闭后背景还原').toBe(false)
  })
})
