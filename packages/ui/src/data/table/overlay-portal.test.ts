import { describe, it, expect, afterEach, vi } from 'vitest'
import { syncTableOverlayPortal } from './overlay-portal.js'
import type { OASTableBase } from './oas-table.js'
import type { OverlayPortalSession } from '../../shared/overlay-portal.js'

/** 短样式桩：helper 只透传给 mountOverlayPortal（注入宿主 shadow + 变量抽取同源） */
const STYLE = '.panel { color: var(--oas-panel-color, red); }'

describe('data/table/overlay-portal（syncTableOverlayPortal）', () => {
  let created: HTMLElement[] = []

  const track = <T extends HTMLElement>(el: T): T => {
    created.push(el)
    return el
  }

  /** 宿主桩：真实 div（isConnected / getAttribute / getComputedStyle 可用）按宿主类型传入 */
  const makeHost = (portal = 'on'): OASTableBase => {
    const el = track(document.createElement('div'))
    el.setAttribute('portal', portal)
    document.body.appendChild(el)
    return el as unknown as OASTableBase
  }

  /** 会话桩：宿主带 open shadow（复用判定走 contains），方法全部 spy */
  const stubSession = (panelInShadow?: HTMLElement): OverlayPortalSession => {
    const host = track(document.createElement('div'))
    const root = host.attachShadow({ mode: 'open' })
    if (panelInShadow) root.appendChild(panelInShadow)
    return {
      host,
      forwardVars: vi.fn(),
      bridgeSlots: vi.fn(),
      destroy: vi.fn(),
    }
  }

  afterEach(() => {
    for (const el of created) el.remove()
    created = []
    delete (window as Window & { __OAS_SSR__?: boolean }).__OAS_SSR__
    vi.restoreAllMocks()
    document.body.querySelectorAll('.oas-portal-table-filter, .oas-portal-table-tooltip').forEach((n) => n.remove())
  })

  it('portal="off"：销毁既有会话并返回 null（回退原位，大小写不敏感）', () => {
    const host = makeHost('off')
    const existing = stubSession()
    const el = document.createElement('div')
    expect(syncTableOverlayPortal(host, STYLE, 'table-filter', el, existing)).toBeNull()
    expect(existing.destroy, 'off 触发回收').toHaveBeenCalledTimes(1)
    expect(existing.forwardVars).not.toHaveBeenCalled()
    // 大小写不敏感：'OFF' 同样视为关闭
    const hostUpper = makeHost('OFF')
    const existingUpper = stubSession()
    expect(syncTableOverlayPortal(hostUpper, STYLE, 'table-filter', el, existingUpper)).toBeNull()
    expect(existingUpper.destroy).toHaveBeenCalledTimes(1)
  })

  it('el=null：销毁既有会话并返回 null（关闭/断连回收路径）', () => {
    const host = makeHost('on')
    const existing = stubSession()
    expect(syncTableOverlayPortal(host, STYLE, 'table-tooltip', null, existing)).toBeNull()
    expect(existing.destroy, '回收调用').toHaveBeenCalledTimes(1)
  })

  it('同节点复用：portal 宿主仍包含目标节点 → 复用会话并刷新 forwardVars（不销毁）', () => {
    const host = makeHost('on')
    const panel = document.createElement('div')
    const existing = stubSession(panel)
    const result = syncTableOverlayPortal(host, STYLE, 'table-filter', panel, existing)
    expect(result, '返回既有会话').toBe(existing)
    expect(existing.forwardVars, '复用时刷新变量转发').toHaveBeenCalledTimes(1)
    expect(existing.destroy).not.toHaveBeenCalled()
  })

  it('异节点销毁重挂：宿主 shadow 不含目标节点 → 销毁旧会话后重新挂载新会话', () => {
    const host = makeHost('on')
    const stalePanel = document.createElement('div')
    const existing = stubSession() // stalePanel 不在旧宿主 shadow 内 → 异节点
    const el = track(document.createElement('div'))
    const result = syncTableOverlayPortal(host, STYLE, 'table-filter', el, existing)
    expect(existing.destroy, '旧会话销毁').toHaveBeenCalledTimes(1)
    expect(result, '重挂成功').toBeInstanceOf(Object)
    expect(result).not.toBe(existing)
    expect(result!.host.className, 'portal 宿主类名（::part 定位钩子）').toBe('oas-portal-table-filter')
    expect(document.body.contains(result!.host), '宿主落在 body 级').toBe(true)
    result!.destroy()
  })

  it('首挂：无既有会话时直接挂载（existing=null 路径）', () => {
    const host = makeHost('on')
    const el = track(document.createElement('div'))
    const result = syncTableOverlayPortal(host, STYLE, 'table-tooltip', el, null)
    expect(result).toBeInstanceOf(Object)
    expect(result!.host.className).toBe('oas-portal-table-tooltip')
    result!.destroy()
  })

  it('SSR 渲染段：mountOverlayPortal 短路返回 null，不落宿主残留', () => {
    ;(window as Window & { __OAS_SSR__?: boolean }).__OAS_SSR__ = true
    const host = makeHost('on')
    const el = track(document.createElement('div'))
    expect(syncTableOverlayPortal(host, STYLE, 'table-filter', el, null)).toBeNull()
    expect(document.querySelector('.oas-portal-table-filter'), '无宿主残留').toBeNull()
  })
})
