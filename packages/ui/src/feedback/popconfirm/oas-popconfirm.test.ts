import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { OASPopconfirm } from './index.js'
import { isPortalBridgedEvent } from '../../shared/portal-event-origin.js'
import { pushEscapeLayer } from '../../shared/overlay-stack.js'

import { readShadowStyleText } from '@oas-ui/core/styles'
function mount(attrs: Record<string, string> = {}, inner = '<button>删除</button>'): OASPopconfirm {
  const el = new OASPopconfirm()
  el.setAttribute('portal', 'off')
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  el.innerHTML = inner
  document.body.appendChild(el)
  return el
}

/** 取面板元素 */
function pop(el: OASPopconfirm): HTMLElement {
  return el.shadowRoot!.querySelector('[part="popover"]')!
}

describe('OASPopconfirm', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('open 时渲染气泡，含 title 与操作按钮', async () => {
    const el = mount({ open: '', title: '确认删除？' })
    await Promise.resolve()
    const p = pop(el)
    expect(p.textContent).toContain('确认删除？')
    expect(el.shadowRoot!.querySelectorAll('[part="ok"]').length).toBe(1)
  })

  it('点击确定派发 oas-ok 并关闭，detail.source 指向本实例（修复 shadow retarget）', async () => {
    const el = mount({ open: '', title: '确认' })
    await Promise.resolve()
    let detail: unknown
    el.addEventListener('oas-ok', (e: Event) => (detail = (e as CustomEvent).detail))
    ;(el.shadowRoot!.querySelector('[part="ok"]') as HTMLElement).click()
    expect((detail as { source: unknown }).source).toBe(el)
    expect(pop(el).getAttribute('aria-hidden')).toBe('true')
  })

  it('点击取消派发 oas-cancel 并关闭', async () => {
    const el = mount({ open: '' })
    await Promise.resolve()
    let cancel = 0
    el.addEventListener('oas-cancel', () => cancel++)
    ;(el.shadowRoot!.querySelector('[part="cancel"]') as HTMLElement).click()
    expect(cancel).toBe(1)
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('点击 slot 内触发元素切换 open', async () => {
    const el = mount({ title: '确认' })
    await Promise.resolve()
    ;(el.querySelector('button') as HTMLElement).click()
    expect(pop(el).getAttribute('aria-hidden')).toBe('false')
  })

  it('键盘/脚本激活 ok（合成 click）后 open 不被误恢复', async () => {
    // element.click() 派发 composed=false 的 click，跨 shadow boundary 时浏览器会把
    // e.target retarget 成 host 自身；组件必须用 composedPath()[0] 判断，避免 toggle 误翻转。
    const el = mount({ open: '', title: '确认' })
    await Promise.resolve()
    const okBtn = el.shadowRoot!.querySelector('[part="ok"]') as HTMLElement
    okBtn.click()
    expect(el.hasAttribute('open')).toBe(false)
    expect(pop(el).getAttribute('aria-hidden')).toBe('true')
  })

  // —— ⑦-9 placement 12 向 + 引擎接入（替换 position，旧值兼容回落） ——

  describe('placement 12 向（定位引擎接入）', () => {
    it('12 向 placement 写入面板 data-placement（关溢出翻转后等于请求值）', async () => {
      const el = mount({ open: '', placement: 'bottom-start', 'auto-adjust-overflow': 'false' })
      await Promise.resolve()
      expect(pop(el).getAttribute('data-placement')).toBe('bottom-start')
    })

    it('打开时面板写入 fixed 视口坐标（style.top/left 为数字）', async () => {
      const el = mount({ open: '', 'auto-adjust-overflow': 'false' })
      await Promise.resolve()
      expect(pop(el).style.top).toMatch(/^-?\d+(\.\d+)?px$/)
      expect(pop(el).style.left).toMatch(/^-?\d+(\.\d+)?px$/)
    })

    it('非法 placement 回落 top', async () => {
      const el = mount({ open: '', placement: 'diagonal', 'auto-adjust-overflow': 'false' })
      await Promise.resolve()
      expect(pop(el).getAttribute('data-placement')).toBe('top')
    })

    it('旧 position 属性兼容：placement 缺席时作为定位源生效', async () => {
      const el = mount({ open: '', position: 'right', 'auto-adjust-overflow': 'false' })
      await Promise.resolve()
      expect(pop(el).getAttribute('data-placement')).toBe('right')
    })

    it('placement 优先于旧 position', async () => {
      const el = mount({
        open: '',
        position: 'bottom',
        placement: 'left-end',
        'auto-adjust-overflow': 'false',
      })
      await Promise.resolve()
      expect(pop(el).getAttribute('data-placement')).toBe('left-end')
    })

    it('默认溢出自动调整：视口放不下时主轴翻转（保留对齐后缀）', async () => {
      // 零尺寸弹层不翻转（引擎零尺寸保护，2026-09-24 引擎修复后契约）；
      // 翻转用真实尺寸桩：锚点贴近视口顶缘（top 放不下 120 高弹层）→ 翻转 bottom
      const el = mount({ placement: 'top-start' })
      const rect = (x: number, y: number, w: number, h: number) =>
        ({ left: x, top: y, right: x + w, bottom: y + h, width: w, height: h }) as DOMRect
      el.querySelector('button')!.getBoundingClientRect = () => rect(100, 100, 120, 40)
      pop(el).getBoundingClientRect = () => rect(0, 0, 200, 120)
      el.setAttribute('open', '')
      await Promise.resolve()
      expect(pop(el).getAttribute('data-placement')).toBe('bottom-start')
    })

    it('auto-adjust-overflow="false" 时不翻转', async () => {
      const el = mount({ open: '', placement: 'top-start', 'auto-adjust-overflow': 'false' })
      await Promise.resolve()
      expect(pop(el).getAttribute('data-placement')).toBe('top-start')
    })

    it('面板含箭头元素（默认显示）', async () => {
      const el = mount({ open: '' })
      await Promise.resolve()
      const arrow = pop(el).querySelector('[data-popper-arrow]') as HTMLElement
      expect(arrow.hidden).toBe(false)
    })

    it('arrow="false" 隐藏箭头', async () => {
      const el = mount({ open: '', arrow: 'false' })
      await Promise.resolve()
      expect((pop(el).querySelector('[data-popper-arrow]') as HTMLElement).hidden).toBe(true)
    })

    it('width 数字写入面板宽度（px）', async () => {
      const el = mount({ open: '', width: '240' })
      await Promise.resolve()
      expect(pop(el).style.width).toBe('240px')
    })

    it('width 缺省时面板宽度不被内联覆盖', async () => {
      const el = mount({ open: '' })
      await Promise.resolve()
      expect(pop(el).style.width).toBe('')
    })

    it('virtual 坐标锚点：virtual-x/y 定位打开不依赖 trigger', async () => {
      const el = mount({ open: '', virtual: '', 'virtual-x': '100', 'virtual-y': '200' }, '')
      await Promise.resolve()
      expect(pop(el).getAttribute('aria-hidden')).toBe('false')
      expect(pop(el).style.top).toMatch(/px$/)
    })

    it('virtual 模式不注册外部点击关闭（宿主控制生命周期）', async () => {
      const el = mount({ open: '', virtual: '', 'virtual-x': '10', 'virtual-y': '10' }, '')
      await Promise.resolve()
      document.body.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
      expect(el.hasAttribute('open')).toBe(true)
    })
  })

  // —— trigger 触发体系（默认 click 不变） ——

  describe('trigger 触发方式', () => {
    it('默认 click：trigger 元素点击 toggle', async () => {
      const el = mount({})
      await Promise.resolve()
      const btn = el.querySelector('button') as HTMLElement
      btn.click()
      expect(el.hasAttribute('open')).toBe(true)
      btn.click()
      expect(el.hasAttribute('open')).toBe(false)
    })

    it('trigger="manual"：点击不触发，仅 open 属性/方法控制', async () => {
      const el = mount({ trigger: 'manual' })
      await Promise.resolve()
      ;(el.querySelector('button') as HTMLElement).click()
      expect(el.hasAttribute('open')).toBe(false)
      el.setAttribute('open', '')
      expect(el.hasAttribute('open')).toBe(true)
    })

    it('trigger="hover"：mouseenter 打开（防抖后），mouseleave 关闭', async () => {
      vi.useFakeTimers()
      try {
        const el = mount({ trigger: 'hover' })
        await Promise.resolve()
        el.dispatchEvent(new MouseEvent('mouseenter'))
        expect(el.hasAttribute('open')).toBe(false) // 防抖期内未开
        vi.advanceTimersByTime(200)
        expect(el.hasAttribute('open')).toBe(true)
        el.dispatchEvent(new MouseEvent('mouseleave', { relatedTarget: document.body }))
        vi.advanceTimersByTime(200)
        expect(el.hasAttribute('open')).toBe(false)
      } finally {
        vi.useRealTimers()
      }
    })

    it('trigger="focus"：聚焦打开、失焦关闭', async () => {
      const el = mount({ trigger: 'focus' })
      await Promise.resolve()
      el.dispatchEvent(new FocusEvent('focusin'))
      expect(el.hasAttribute('open')).toBe(true)
      el.dispatchEvent(new FocusEvent('focusout', { relatedTarget: document.body }))
      expect(el.hasAttribute('open')).toBe(false)
    })

    it('trigger="contextmenu"：右键打开并阻止默认菜单', async () => {
      const el = mount({ trigger: 'contextmenu' })
      await Promise.resolve()
      const btn = el.querySelector('button') as HTMLElement
      const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
      btn.dispatchEvent(e)
      expect(e.defaultPrevented).toBe(true)
      expect(el.hasAttribute('open')).toBe(true)
    })

    it('trigger 多选空格分隔："click focus" 两种方式都触发', async () => {
      const el = mount({ trigger: 'click focus' })
      await Promise.resolve()
      el.dispatchEvent(new FocusEvent('focusin'))
      expect(el.hasAttribute('open')).toBe(true)
      el.removeAttribute('open')
      ;(el.querySelector('button') as HTMLElement).click()
      expect(el.hasAttribute('open')).toBe(true)
    })
  })

  // —— ⑦-4 disabled ——

  describe('disabled 禁用', () => {
    it('disabled 时不弹气泡（点击 trigger 无效）', async () => {
      const el = mount({ disabled: '' })
      await Promise.resolve()
      ;(el.querySelector('button') as HTMLElement).click()
      expect(el.hasAttribute('open')).toBe(false)
    })

    it('disabled 同步 aria-disabled 到宿主', async () => {
      const el = mount({ disabled: '' })
      await Promise.resolve()
      expect(el.getAttribute('aria-disabled')).toBe('true')
      el.removeAttribute('disabled')
      await Promise.resolve()
      expect(el.hasAttribute('aria-disabled')).toBe(false)
    })
  })

  // —— ⑦-6 oas-open-change（detail 带 reason） ——

  describe('oas-open-change（detail.reason 来源）', () => {
    it('trigger 点击打开 → reason=trigger', async () => {
      const el = mount({})
      await Promise.resolve()
      const reasons: unknown[] = []
      el.addEventListener('oas-open-change', (e: Event) => reasons.push((e as CustomEvent).detail))
      ;(el.querySelector('button') as HTMLElement).click()
      expect(reasons).toEqual([{ open: true, reason: 'trigger' }])
    })

    it('trigger 再次点击关闭 → reason=trigger', async () => {
      const el = mount({})
      await Promise.resolve()
      ;(el.querySelector('button') as HTMLElement).click()
      const reasons: unknown[] = []
      el.addEventListener('oas-open-change', (e: Event) => reasons.push((e as CustomEvent).detail))
      ;(el.querySelector('button') as HTMLElement).click()
      expect(reasons).toEqual([{ open: false, reason: 'trigger' }])
    })

    it('ok 关闭 → reason=ok；cancel 关闭 → reason=cancel', async () => {
      const el = mount({ open: '' })
      await Promise.resolve()
      const reasons: string[] = []
      el.addEventListener('oas-open-change', (e: Event) => reasons.push((e as CustomEvent).detail.reason))
      ;(el.shadowRoot!.querySelector('[part="ok"]') as HTMLElement).click()
      expect(reasons).toEqual(['ok'])
      // 宿主直改 open 重开（静默吸收，不回派）后再点取消
      el.setAttribute('open', '')
      ;(el.shadowRoot!.querySelector('[part="cancel"]') as HTMLElement).click()
      expect(reasons).toEqual(['ok', 'cancel'])
    })

    it('Esc 关闭 → reason=esc', async () => {
      const el = mount({ open: '' })
      await Promise.resolve()
      const reasons: string[] = []
      el.addEventListener('oas-open-change', (e: Event) => reasons.push((e as CustomEvent).detail.reason))
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
      expect(el.hasAttribute('open')).toBe(false)
      expect(reasons).toEqual(['esc'])
    })

    // 同族收敛回归：popconfirm 开态压入共享 Esc 层（与 popover 同配方）——
    // modal 先开时其层先消费 Esc 的注册顺序问题不再存在（一次 Esc 只关最上层）。
    it('modal 层先开时 Esc 关 popconfirm 而非误关 modal（共享 Esc 层 LIFO）', async () => {
      let modalClosed = 0
      const releaseModal = pushEscapeLayer({
        name: 'modal-test',
        handle: () => {
          modalClosed++
          return true
        },
      })
      const el = mount({ open: '' })
      await Promise.resolve()
      try {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
        expect(el.hasAttribute('open'), 'Esc 关 popconfirm（后开的层先收）').toBe(false)
        expect(modalClosed, '底层 modal 不被连带').toBe(0)

        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
        expect(modalClosed, '第二次 Esc 才轮到 modal').toBe(1)
      } finally {
        releaseModal()
      }
    })

    it('IME 组合态 Esc 不关闭（取消组词交还输入法）', async () => {
      const el = mount({ open: '' })
      await Promise.resolve()
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true, isComposing: true }))
      expect(el.hasAttribute('open'), 'IME 组合态保持打开').toBe(true)
    })

    it('外部点击关闭 → reason=outside', async () => {
      const el = mount({ open: '' })
      await Promise.resolve()
      const reasons: string[] = []
      el.addEventListener('oas-open-change', (e: Event) => reasons.push((e as CustomEvent).detail.reason))
      document.body.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
      expect(el.hasAttribute('open')).toBe(false)
      expect(reasons).toEqual(['outside'])
    })

    it('宿主直接写/删 open：静默吸收，不回派 oas-open-change', async () => {
      const el = mount({})
      await Promise.resolve()
      const details: unknown[] = []
      el.addEventListener('oas-open-change', (e: Event) => details.push((e as CustomEvent).detail))
      el.setAttribute('open', '')
      expect(pop(el).getAttribute('aria-hidden'), '宿主写 open 面板照常打开').toBe('false')
      el.removeAttribute('open')
      expect(pop(el).getAttribute('aria-hidden'), '宿主删 open 面板照常关闭').toBe('true')
      expect(details, '宿主写属性是吸收状态，不回派（避免受控双向绑定回环）').toEqual([])
    })

    it('宿主静默写 open 后内部 Esc 关闭仍派发（内部路径不消音）', async () => {
      const el = mount({})
      await Promise.resolve()
      const details: unknown[] = []
      el.addEventListener('oas-open-change', (e: Event) => details.push((e as CustomEvent).detail))
      el.setAttribute('open', '')
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
      expect(details).toEqual([{ open: false, reason: 'esc' }])
    })

    it('show()/hide() 方法 → reason=api', async () => {
      const el = mount({})
      await Promise.resolve()
      const details: unknown[] = []
      el.addEventListener('oas-open-change', (e: Event) => details.push((e as CustomEvent).detail))
      el.show()
      el.hide()
      expect(details).toEqual([
        { open: true, reason: 'api' },
        { open: false, reason: 'api' },
      ])
    })

    it('宿主重复同值写 open 不回派（静默吸收，零派发）', async () => {
      const el = mount({})
      await Promise.resolve()
      const details: unknown[] = []
      el.addEventListener('oas-open-change', (e: Event) => details.push((e as CustomEvent).detail))
      el.setAttribute('open', '')
      el.setAttribute('open', '')
      el.removeAttribute('open')
      el.removeAttribute('open')
      expect(details).toEqual([])
    })
  })

  // —— ⑦-7 oas-ok / oas-cancel detail 补原生 event ——

  describe('oas-ok / oas-cancel detail 补 event', () => {
    it('点击 ok 的 detail.event 是触发 click 事件', async () => {
      const el = mount({ open: '' })
      await Promise.resolve()
      let ev: unknown
      el.addEventListener('oas-ok', (e: Event) => (ev = (e as CustomEvent).detail.event))
      const okBtn = el.shadowRoot!.querySelector('[part="ok"]') as HTMLElement
      okBtn.click()
      expect(ev).toBeInstanceOf(Event)
      expect((ev as Event).type).toBe('click')
    })

    it('点击 cancel 的 detail.event 是触发 click 事件', async () => {
      const el = mount({ open: '' })
      await Promise.resolve()
      let ev: unknown
      el.addEventListener('oas-cancel', (e: Event) => (ev = (e as CustomEvent).detail.event))
      ;(el.shadowRoot!.querySelector('[part="cancel"]') as HTMLElement).click()
      expect((ev as Event).type).toBe('click')
    })
  })

  // —— ③ 焦点管理（恒定行为）+ role 升 alertdialog + aria 关联 ——

  describe('焦点管理与 ARIA', () => {
    it('面板 role="alertdialog"', async () => {
      const el = mount({ open: '' })
      await Promise.resolve()
      expect(pop(el).getAttribute('role')).toBe('alertdialog')
    })

    it('trigger 同步 aria-expanded + aria-controls 指向面板 id', async () => {
      const el = mount({})
      await Promise.resolve()
      const btn = el.querySelector('button') as HTMLElement
      const panelId = pop(el).id
      expect(panelId).not.toBe('')
      expect(btn.getAttribute('aria-controls')).toBe(panelId)
      expect(btn.getAttribute('aria-expanded')).toBe('false')
      btn.click()
      expect(btn.getAttribute('aria-expanded')).toBe('true')
    })

    it('trigger 同步 aria-haspopup="dialog"（开/关态保持，面板 role="alertdialog" 不变）', async () => {
      const el = mount({})
      await Promise.resolve()
      const btn = el.querySelector('button') as HTMLElement
      // 关闭态即写入弹层类型语义（与 popover 触发器同模式）
      expect(btn.getAttribute('aria-haspopup')).toBe('dialog')
      btn.click()
      expect(el.hasAttribute('open')).toBe(true)
      expect(btn.getAttribute('aria-haspopup')).toBe('dialog')
      expect(pop(el).getAttribute('role')).toBe('alertdialog')
      btn.click()
      expect(el.hasAttribute('open')).toBe(false)
      expect(btn.getAttribute('aria-haspopup')).toBe('dialog')

      // 锚点为 oas-button 宿主时同样写入宿主（内部原生按钮由 oas-button 自身转发承接）
      const hostEl = mount({}, '<oas-button>删除</oas-button>')
      await Promise.resolve()
      const hostBtn = hostEl.querySelector('oas-button') as HTMLElement
      hostEl.setAttribute('open', '')
      await Promise.resolve()
      expect(hostEl.hasAttribute('open')).toBe(true)
      expect(hostBtn.getAttribute('aria-haspopup')).toBe('dialog')
      expect(hostBtn.getAttribute('aria-controls')).toBe(pop(hostEl).id)
    })

    it('面板 aria-labelledby 关联标题区（有标题时）', async () => {
      const el = mount({ open: '', title: '确认' })
      await Promise.resolve()
      const labelledby = pop(el).getAttribute('aria-labelledby')
      expect(labelledby).toMatch(/^oas-popconfirm-title-[0-9a-z]+$/)
      expect(el.shadowRoot!.querySelector('[part="title"]')!.id).toBe(labelledby)
    })

    it('打开时焦点移入气泡（ok 按钮优先）', async () => {
      const el = mount({})
      await Promise.resolve()
      ;(el.querySelector('button') as HTMLElement).click()
      const okBtn = el.shadowRoot!.querySelector('[part="ok"]') as HTMLElement
      expect(el.shadowRoot!.activeElement).toBe(okBtn)
    })

    it('关闭时焦点回 trigger', async () => {
      const el = mount({})
      await Promise.resolve()
      const btn = el.querySelector('button') as HTMLElement
      btn.click()
      ;(el.shadowRoot!.querySelector('[part="ok"]') as HTMLElement).click()
      expect(document.activeElement).toBe(btn)
    })

    it('actions 插槽替代内置按钮时聚焦插槽内首个可聚焦元素', async () => {
      const el = mount({}, '<button>删除</button><div slot="actions"><button data-x="custom">自定义</button></div>')
      await Promise.resolve()
      ;(el.querySelector('button') as HTMLElement).click()
      const custom = el.querySelector('[data-x="custom"]') as HTMLElement
      expect(custom.textContent, 'slotted 自定义按钮存在').toBe('自定义')
      expect(document.activeElement, '焦点落在插槽内自定义按钮（light DOM）').toBe(custom)
      // 内置 ok 按钮已随 builtin-actions 隐藏，不持有焦点
      const builtin = el.shadowRoot!.querySelector('[part="ok"]') as HTMLElement
      expect(el.shadowRoot!.activeElement ?? document.activeElement).not.toBe(builtin)
    })

    it('多实例 Esc 只关最顶层（打开栈序）', async () => {
      const a = mount({ open: '' })
      const b = mount({ open: '' })
      await Promise.resolve()
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
      expect(a.hasAttribute('open'), '先开者保持').toBe(true)
      expect(b.hasAttribute('open'), '后开者（栈顶）关闭').toBe(false)
    })
  })

  // —— ⑦-1 ok-text / cancel-text ——

  describe('ok-text / cancel-text', () => {
    it('自定义按钮文案覆盖 locale', async () => {
      const el = mount({ open: '', 'ok-text': '删除', 'cancel-text': '再想想' })
      await Promise.resolve()
      expect(el.shadowRoot!.querySelector('[part="ok"]')!.textContent).toContain('删除')
      expect(el.shadowRoot!.querySelector('[part="cancel"]')!.textContent).toContain('再想想')
    })

    it('空值回落 locale 文案', async () => {
      const el = mount({ open: '' })
      await Promise.resolve()
      const ok = el.shadowRoot!.querySelector('[part="ok"]')!.textContent
      const cancel = el.shadowRoot!.querySelector('[part="cancel"]')!.textContent
      expect(ok).toBe(el['t']('popconfirm.ok'))
      expect(cancel).toBe(el['t']('popconfirm.cancel'))
    })
  })

  // —— ④ theme 语义主题 ——

  describe('theme 语义主题', () => {
    it('默认无 data-theme（default）', async () => {
      const el = mount({ open: '' })
      await Promise.resolve()
      expect(pop(el).hasAttribute('data-theme')).toBe(false)
    })

    it('theme="warning" 写入 data-theme', async () => {
      const el = mount({ open: '', theme: 'warning' })
      await Promise.resolve()
      expect(pop(el).getAttribute('data-theme')).toBe('warning')
    })

    it('theme="danger" 写入 data-theme，ok 按钮转危险色阶', async () => {
      const el = mount({ open: '', theme: 'danger' })
      await Promise.resolve()
      const ok = el.shadowRoot!.querySelector('[part="ok"]') as HTMLElement
      expect(pop(el).getAttribute('data-theme')).toBe('danger')
      expect(ok.getAttribute('data-tone')).toBe('danger')
    })

    it('非法 theme 值回落 default（无 data-theme）', async () => {
      const el = mount({ open: '', theme: 'purple' })
      await Promise.resolve()
      expect(pop(el).hasAttribute('data-theme')).toBe(false)
    })

    it('theme 联动默认图标：default=警示三角、danger=感叹圆', async () => {
      const a = mount({ open: '' })
      await Promise.resolve()
      const iconA = a.shadowRoot!.querySelector('[part="icon"] svg path')!
      const b = mount({ open: '', theme: 'danger' })
      await Promise.resolve()
      const iconB = b.shadowRoot!.querySelector('[part="icon"] svg path')!
      expect(iconA.getAttribute('d')).not.toBe(iconB.getAttribute('d'))
    })
  })

  // —— ⑦-2 图标族 ——

  describe('图标族', () => {
    it('默认渲染语义图标（svg 存在）', async () => {
      const el = mount({ open: '' })
      await Promise.resolve()
      const icon = el.shadowRoot!.querySelector('[part="icon"]')!
      expect(icon.querySelectorAll('svg').length).toBe(1)
    })

    it('hide-icon 隐藏图标区', async () => {
      const el = mount({ open: '', 'hide-icon': '' })
      await Promise.resolve()
      expect((el.shadowRoot!.querySelector('[part="icon"]') as HTMLElement).hidden).toBe(true)
    })

    it('icon 插槽有内容时覆盖默认图标', async () => {
      const el = mount({ open: '' }, '<button>删除</button><span slot="icon">⚠️</span>')
      await Promise.resolve()
      const icon = el.shadowRoot!.querySelector('[part="icon"]') as HTMLElement
      const slot = icon.querySelector('slot[name="icon"]') as HTMLSlotElement
      expect(slot.assignedNodes().length).toBe(1)
      expect(icon.querySelectorAll('svg').length).toBe(1) // 默认 svg 作为 slot fallback 保留在 DOM
    })
  })

  // —— ⑦-3 description 二级文案 ——

  describe('description 双通道', () => {
    it('description 属性渲染进描述区', async () => {
      const el = mount({ open: '', title: '确认', description: '删除后不可恢复' })
      await Promise.resolve()
      expect(el.shadowRoot!.querySelector('[part="description"]')!.textContent).toContain('删除后不可恢复')
    })

    it('description 插槽覆盖属性文案', async () => {
      const el = mount(
        { open: '', description: '属性描述' },
        '<button>删除</button><span slot="description">插槽描述</span>',
      )
      await Promise.resolve()
      const slot = el.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="description"]')!
      const fallback = el.shadowRoot!.querySelector<HTMLElement>('.description-text')!
      expect(slot.assignedNodes().length).toBe(1)
      expect(fallback.hidden).toBe(true)
    })

    it('无 description 无插槽：描述区不渲染文本', async () => {
      const el = mount({ open: '' })
      await Promise.resolve()
      const fallback = el.shadowRoot!.querySelector<HTMLElement>('.description-text')!
      expect(fallback.textContent).toBe('')
      expect(fallback.hidden).toBe(false)
    })
  })

  // —— ⑦-5 show-cancel ——

  describe('show-cancel', () => {
    it('默认显示取消按钮', async () => {
      const el = mount({ open: '' })
      await Promise.resolve()
      expect((el.shadowRoot!.querySelector('[part="cancel"]') as HTMLElement).hidden).toBe(false)
    })

    it('show-cancel="false" 隐藏取消按钮（单按钮确认）', async () => {
      const el = mount({ open: '', 'show-cancel': 'false' })
      await Promise.resolve()
      expect((el.shadowRoot!.querySelector('[part="cancel"]') as HTMLElement).hidden).toBe(true)
    })
  })

  // —— ② ok-loading 异步确认 ——

  describe('ok-loading 异步确认', () => {
    it('ok-loading 在场：ok 按钮 loading 态（aria-busy + data-loading）', async () => {
      const el = mount({ open: '', 'ok-loading': '' })
      await Promise.resolve()
      const ok = el.shadowRoot!.querySelector('[part="ok"]') as HTMLElement
      expect(ok.getAttribute('aria-busy')).toBe('true')
      expect(ok.hasAttribute('data-loading')).toBe(true)
    })

    it('loading 中点击 ok：不派发 oas-ok、不关闭', async () => {
      const el = mount({ open: '', 'ok-loading': '' })
      await Promise.resolve()
      let fired = 0
      el.addEventListener('oas-ok', () => fired++)
      ;(el.shadowRoot!.querySelector('[part="ok"]') as HTMLElement).click()
      expect(fired).toBe(0)
      expect(el.hasAttribute('open')).toBe(true)
    })

    it('无 loading 点击 ok 后同步置 ok-loading：气泡不自动关', async () => {
      const el = mount({ open: '' })
      await Promise.resolve()
      el.addEventListener('oas-ok', () => el.setAttribute('ok-loading', ''))
      ;(el.shadowRoot!.querySelector('[part="ok"]') as HTMLElement).click()
      expect(el.hasAttribute('open'), '宿主同步置 loading 后不自动关').toBe(true)
      expect(el.hasAttribute('ok-loading')).toBe(true)
    })

    it('异步完成移除 ok-loading 后手动关闭：正常路径恢复', async () => {
      const el = mount({ open: '' })
      await Promise.resolve()
      const syncLoading = () => el.setAttribute('ok-loading', '')
      el.addEventListener('oas-ok', syncLoading)
      ;(el.shadowRoot!.querySelector('[part="ok"]') as HTMLElement).click()
      el.removeEventListener('oas-ok', syncLoading)
      el.removeAttribute('ok-loading')
      el.removeAttribute('open')
      expect(el.hasAttribute('open')).toBe(false)
      // 再次点击 ok 正常派发并关闭（loading 闸门已解除）
      el.setAttribute('open', '')
      let fired = 0
      el.addEventListener('oas-ok', () => fired++)
      ;(el.shadowRoot!.querySelector('[part="ok"]') as HTMLElement).click()
      expect(fired).toBe(1)
      expect(el.hasAttribute('open')).toBe(false)
    })

    it('移除 ok-loading 属性：按钮退出 loading 态', async () => {
      const el = mount({ open: '', 'ok-loading': '' })
      await Promise.resolve()
      el.removeAttribute('ok-loading')
      const ok = el.shadowRoot!.querySelector('[part="ok"]') as HTMLElement
      expect(ok.hasAttribute('aria-busy')).toBe(false)
      expect(ok.hasAttribute('data-loading')).toBe(false)
    })
  })

  // —— ⑦-8 actions 插槽 + show()/hide() ——

  describe('actions 插槽 + show()/hide()', () => {
    it('actions 插槽有内容时隐藏内置按钮区', async () => {
      const el = mount({ open: '' }, '<button>删除</button><div slot="actions"><button>知道了</button></div>')
      await Promise.resolve()
      const builtin = el.shadowRoot!.querySelector('.builtin-actions') as HTMLElement
      expect(builtin.hidden).toBe(true)
    })

    it('无 actions 插槽内容时显示内置按钮区', async () => {
      const el = mount({ open: '' })
      await Promise.resolve()
      const builtin = el.shadowRoot!.querySelector('.builtin-actions') as HTMLElement
      expect(builtin.hidden).toBe(false)
    })

    it('show()/hide() 控制气泡显隐', async () => {
      const el = mount({})
      await Promise.resolve()
      el.show()
      expect(pop(el).getAttribute('aria-hidden')).toBe('false')
      el.hide()
      expect(pop(el).getAttribute('aria-hidden')).toBe('true')
    })

    it('show() 打开时派发 oas-open-change（reason=api）', async () => {
      const el = mount({})
      await Promise.resolve()
      let detail: unknown
      el.addEventListener('oas-open-change', (e: Event) => (detail = (e as CustomEvent).detail))
      el.show()
      expect(detail).toEqual({ open: true, reason: 'api' })
    })
  })

  // —— title 吸收（消除宿主原生 tooltip）——

  describe('title 吸收（消除宿主原生 tooltip）', () => {
    it('挂载后宿主不再残留 title 属性，标题照常渲染进气泡标题区', async () => {
      const el = mount({ open: '', title: '确认删除？' })
      await Promise.resolve()
      expect(el.hasAttribute('title'), '宿主原生 title 应被吸收移除').toBe(false)
      expect(el.shadowRoot!.querySelector('[part="title"]')!.textContent).toBe('确认删除？')
    })

    it('吸收触发的二次 update 幂等（标题不丢失）', async () => {
      const el = mount({ open: '', title: '确认删除？' })
      await Promise.resolve()
      el.setAttribute('placement', 'bottom') // 触发二次 update
      expect(el.shadowRoot!.querySelector('[part="title"]')!.textContent).toBe('确认删除？')
      expect(el.hasAttribute('title')).toBe(false)
    })

    it('运行时改 title 属性：新值吸收渲染，宿主仍无残留', async () => {
      const el = mount({ open: '', title: '旧标题' })
      await Promise.resolve()
      el.setAttribute('title', '新确认文案')
      expect(el.shadowRoot!.querySelector('[part="title"]')!.textContent).toBe('新确认文案')
      expect(el.hasAttribute('title')).toBe(false)
    })

    it('title="" 清空标题（属性在场=宿主意图）', async () => {
      const el = mount({ open: '', title: '确认删除？' })
      await Promise.resolve()
      el.setAttribute('title', '')
      expect(el.shadowRoot!.querySelector('[part="title"]')!.textContent).toBe('')
      expect(el.hasAttribute('title')).toBe(false)
    })

    it('水合恢复：快照标题区有文本时恢复缓存，水合后标题不丢失', () => {
      const ref = new OASPopconfirm()
      ref.setAttribute('portal', 'off')
      ref.setAttribute('title', '水合确认')
      document.body.appendChild(ref)
      const snap = ref.shadowRoot!.innerHTML
      ref.remove()

      const el = new OASPopconfirm()
      el.setAttribute('portal', 'off')
      el.shadowRoot!.innerHTML = `<meta data-oas-ssr="oas-popconfirm" data-oas-ssr-v="1">${snap}`
      document.body.appendChild(el)
      expect(el.shadowRoot!.querySelector('[part="title"]')!.textContent).toBe('水合确认')
      expect(el.hasAttribute('title')).toBe(false)
      el.remove()
    })
  })

  // —— title 双通道（slot 富内容覆盖属性文本）——

  describe('title 双通道（slot 富内容覆盖属性文本）', () => {
    it('slot 有内容时覆盖属性文本', async () => {
      const el = new OASPopconfirm()
      el.setAttribute('portal', 'off')
      el.setAttribute('open', '')
      el.setAttribute('title', '属性文案')
      el.innerHTML = '<button>删除</button><span slot="title">插槽文案</span>'
      document.body.appendChild(el)
      await Promise.resolve()
      const slot = el.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="title"]')!
      const fallback = el.shadowRoot!.querySelector<HTMLElement>('.title-text')!
      expect(slot.assignedNodes().length).toBe(1)
      expect(fallback.hidden).toBe(true)
      // 宿主 title 仍被吸收（吸收状态机不变）
      expect(el.hasAttribute('title')).toBe(false)
    })

    it('仅 slot 无属性：标题区渲染 slot 内容且不隐藏', async () => {
      const el = new OASPopconfirm()
      el.setAttribute('portal', 'off')
      el.setAttribute('open', '')
      el.innerHTML = '<button>删除</button><span slot="title">插槽文案</span>'
      document.body.appendChild(el)
      await Promise.resolve()
      const slot = el.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="title"]')!
      const fallback = el.shadowRoot!.querySelector<HTMLElement>('.title-text')!
      expect(slot.assignedNodes().length).toBe(1)
      expect(fallback.hidden).toBe(true)
      expect(el.hasAttribute('title')).toBe(false)
    })

    it('双空（无 title 无 slot）：标题区不渲染文本（兜底为空、不隐藏）', async () => {
      const el = new OASPopconfirm()
      el.setAttribute('portal', 'off')
      el.setAttribute('open', '')
      el.innerHTML = '<button>删除</button>'
      document.body.appendChild(el)
      await Promise.resolve()
      const fallback = el.shadowRoot!.querySelector<HTMLElement>('.title-text')!
      expect(fallback.hidden).toBe(false)
      expect(fallback.textContent).toBe('')
      expect(el.hasAttribute('title')).toBe(false)
    })
  })
})

// ================= 移动端缺口：窄视口 vw 保护 + coarse pointer hover 降级 =================

describe('移动端缺口（窄视口 vw 保护 + coarse pointer hover 降级）', () => {
  /** mock 触屏环境（pointer: coarse），与 popover 触屏降级测试同模式 */
  function mockCoarsePointer(): void {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      () => ({ matches: true, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList,
    )
  }

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('面板 max-width 含 100vw 兜底（窄视口不溢出视口）', () => {
    const el = mount({ title: '确认？' })
    const styleText = readShadowStyleText(el.shadowRoot!)
    expect(styleText).toContain('max-width: min(360px, calc(100vw - var(--oas-space-6)))')
  })

  it('actions 样式：容器补 space-2 gap（直接多子项分隔），::slotted 包裹容器补 inline-flex + gap', () => {
    const el = mount({ title: '确认？' })
    const css = readShadowStyleText(el.shadowRoot!)
    const clean = css.replace(/\/\*[\s\S]*?\*\//g, '')
    const base = /(?:^|\})\s*\.actions\s*\{[^}]*\}/.exec(clean)?.[0] ?? ''
    expect(base).toMatch(/display:\s*flex/)
    expect(base).toMatch(/gap:\s*var\(--oas-space-2\)/)
    const slotted = /\.actions\s+::slotted\(\[slot='actions'\]\)\s*\{[^}]*\}/.exec(clean)?.[0] ?? ''
    expect(slotted).toMatch(/display:\s*inline-flex/)
    expect(slotted).toMatch(/align-items:\s*center/)
    expect(slotted).toMatch(/gap:\s*var\(--oas-space-2\)/)
  })

  it('coarse：hover 通道停用（tap 合成的 mouseenter 不打开），点按锚点 tap 切换开/关', () => {
    mockCoarsePointer()
    const el = mount({ trigger: 'hover', title: '确认？' })
    const btn = el.querySelector('button')!
    // mouseenter 不冒泡：直接派发宿主（hover 监听绑在宿主上）
    el.dispatchEvent(new MouseEvent('mouseenter'))
    expect(el.hasAttribute('open'), '触屏下 hover 不得打开').toBe(false)
    // 点按开（无 150ms hover 防抖，tap 立即切换）
    btn.click()
    expect(el.hasAttribute('open')).toBe(true)
    // 再点按关
    btn.click()
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('coarse：tap 打开后点按文档其他位置关闭（外点关闭，触屏无 hover-out 语义）', () => {
    mockCoarsePointer()
    const el = mount({ trigger: 'hover', title: '确认？' })
    el.querySelector('button')!.click()
    expect(el.hasAttribute('open')).toBe(true)
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('coarse：focusin 不打开（tap 会 focusin+click 连发，防"刚开即关"）', () => {
    mockCoarsePointer()
    const el = mount({ trigger: 'hover focus', title: '确认？' })
    el.querySelector('button')!.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('coarse：tap 切换仍派发 oas-open-change（受控闭环不变）', () => {
    mockCoarsePointer()
    const el = mount({ trigger: 'hover', title: '确认？' })
    const detail: Array<{ open: boolean; reason?: string }> = []
    el.addEventListener('oas-open-change', (e) => detail.push((e as CustomEvent).detail as { open: boolean }))
    el.querySelector('button')!.click()
    expect(detail).toEqual([{ open: true, reason: 'trigger' }])
  })

  it('fine pointer：trigger=hover 行为不变（mouseenter 走防抖打开）', async () => {
    vi.useFakeTimers()
    try {
      const el = mount({ trigger: 'hover', title: '确认？' })
      await Promise.resolve()
      el.dispatchEvent(new MouseEvent('mouseenter'))
      expect(el.hasAttribute('open')).toBe(false) // 防抖期内未开
      vi.advanceTimersByTime(200)
      expect(el.hasAttribute('open')).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })
})

// ===== 属性-方法撞名回归（observedAttributes 与原型方法同名：position 单词无 camelCase 分叉） =====
//
// 机制：宿主框架（Vue 等按 camelCase 做 property 桥接）或用户 JS 写 `el.position = 'top'`
// 会在实例上建自有属性遮蔽原型同名方法，组件内部 `this.position()` 随后抛 TypeError。
// 私有方法已改名 placePanel，此处锁定：property 写入后 attribute 通道行为仍与未写入时等价。
describe('OASPopconfirm 属性-方法撞名回归', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it("property 写入 position='top' 后 setAttribute('open') 不抛错，面板定位照常", () => {
    const el = mount({ title: '确认？', 'auto-adjust-overflow': 'false' })
    ;(el as unknown as Record<string, unknown>).position = 'top'
    // attribute 变更同步触发 update → 内部 placePanel() 调用；改名前此处抛 TypeError
    expect(() => el.setAttribute('open', '')).not.toThrow()
    // 面板定位照常：面板打开 + data-placement 随旧 position 属性值落定（关翻转，确定性断言）
    expect(pop(el).getAttribute('aria-hidden')).toBe('false')
    expect(pop(el).getAttribute('data-placement')).toBe('top')
  })
})

// ===== 断开重连（append / re-parent / 路由缓存摘挂）=====
//
// 缺陷背景：打开态 remove() → append() 后 cleanup 执行 unregisterLayer（Esc 层出栈），
// 重连 update 因 wasOpen 仍为 true 跳过「打开瞬间」分支 → Esc 永久失效。修复后 onReconnect
// 幂等重压 Esc 层/外点/滚动监听，且不把 wasOpen 置 false（避免 applyInitialFocus 抢焦）。
describe('OASPopconfirm 断开重连（打开态）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function setViewport(w: number, h: number): void {
    Object.defineProperty(window, 'innerWidth', { value: w, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: h, configurable: true })
  }

  function stubRect(el: HTMLElement, r: { left: number; top: number; width: number; height: number }): void {
    el.getBoundingClientRect = () =>
      ({
        x: r.left,
        y: r.top,
        width: r.width,
        height: r.height,
        left: r.left,
        top: r.top,
        right: r.left + r.width,
        bottom: r.top + r.height,
        toJSON: () => ({}),
      }) as DOMRect
  }

  it('打开 → remove → append 后按 Esc 仍关闭（Esc 层重压，reason=esc）', async () => {
    const el = mount({ open: '', title: '确认？' })
    await Promise.resolve()
    const reasons: string[] = []
    el.addEventListener('oas-open-change', (e: Event) => reasons.push((e as CustomEvent).detail.reason))
    expect(pop(el).getAttribute('aria-hidden')).toBe('false')
    el.remove()
    document.body.appendChild(el)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(el.hasAttribute('open'), '重连后 Esc 应关闭气泡').toBe(false)
    expect(reasons).toEqual(['esc'])
  })

  it('重连不抢焦：保持重连前用户焦点（不在重连时重跑初始聚焦）', async () => {
    const outside = document.createElement('button')
    outside.id = 'pc-outside-focus'
    document.body.appendChild(outside)
    const el = mount({ open: '', title: '确认？' })
    await Promise.resolve()
    outside.focus()
    el.remove()
    document.body.appendChild(el)
    expect(document.activeElement, '重连不得抢焦').toBe(outside)
  })

  it('重连后外点关闭仍生效', async () => {
    const el = mount({ open: '', title: '确认？' })
    await Promise.resolve()
    el.remove()
    document.body.appendChild(el)
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('重连后滚动跟随重挂（滚动触发重新定位）', async () => {
    const el = mount({ open: '', title: '确认？', placement: 'bottom', 'auto-adjust-overflow': 'false' })
    await Promise.resolve()
    setViewport(1280, 800)
    stubRect(pop(el), { left: 0, top: 0, width: 200, height: 60 })
    el.remove()
    document.body.appendChild(el)
    // 重连后改锚点矩形：滚动监听若未重挂，面板定位不会更新
    stubRect(el.querySelector('button')! as HTMLElement, { left: 100, top: 500, width: 80, height: 32 })
    window.dispatchEvent(new Event('scroll'))
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))
    expect(pop(el).style.left).toBe('40px') // 100 + 80/2 - 200/2
    expect(pop(el).style.top).toBe('540px') // 500 + 32 + gap 8
  })

  it('重连后再次断开仍执行 cleanup（Esc 层不泄漏，文档监听不遗留）', async () => {
    const el = mount({ open: '', title: '确认？' })
    await Promise.resolve()
    el.remove()
    document.body.appendChild(el)
    el.remove()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(el.hasAttribute('open'), '已断开元素的残留 Esc 层不得再收事件').toBe(true)
  })

  // I-3 回归：模块 Esc 栈注册守卫——断连后写 open（attributeChangedCallback 在断连态仍跑
  // update，「打开瞬间」分支照进）不得登记幽灵实例：Esc 不被断连实例消费/误关；
  // 重连后 onReconnect 恢复注册，Esc 恢复关闭。
  it('断连写 open 后 Esc：实例不关闭、不消费事件；重连后恢复', async () => {
    const el = mount({ title: '确认' }) // 连接期保持收起（未开层不注册 Esc 栈）
    await Promise.resolve()
    el.remove()
    el.setAttribute('open', '') // 断连写 open：update 照跑，此前 registerLayer 无守卫 → 幽灵登记
    await Promise.resolve()
    const e = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true })
    document.dispatchEvent(e)
    expect(el.hasAttribute('open'), '断连态 Esc 不误关幽灵实例').toBe(true)
    expect(e.defaultPrevented, '断连态不消费 Esc').toBe(false)
    document.body.appendChild(el)
    await Promise.resolve()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
    expect(el.hasAttribute('open'), '重连后 Esc 恢复关闭').toBe(false)
  })

  // 幽灵外点监听回归：断连写 open 时 update 的 open 分支照跑——此前 addOutsideDismiss /
  // syncScrollFollow 无断连守卫，断连期间外点/滚动会驱动断连实例（外点直接误关）。
  // 断连态不挂全局监听，重连由 onReconnect 补挂。
  it('断连写 open 后外点点击不关闭断连实例；重连后外点正常关闭', async () => {
    const el = mount({ title: '确认' }) // 连接期保持收起（未挂任何全局监听）
    await Promise.resolve()
    el.remove()
    el.setAttribute('open', '') // 断连写 open：update 照跑，此前 addOutsideDismiss 无守卫 → 幽灵监听
    await Promise.resolve()
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(el.hasAttribute('open'), '断连态外点不关闭幽灵实例').toBe(true)
    document.body.appendChild(el)
    await Promise.resolve()
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(el.hasAttribute('open'), '重连后外点正常关闭（onReconnect 补挂）').toBe(false)
  })
})

// ===== visualViewport 可视带（offsetTop / offsetLeft）：定位夹取按可见带界定 =====

describe('OASPopconfirm visualViewport 可视带', () => {
  const savedVv = Object.getOwnPropertyDescriptor(window, 'visualViewport')

  function stubBand(geo: { width: number; height: number; offsetLeft?: number; offsetTop?: number }) {
    const listeners = new Map<string, Set<() => void>>()
    const viewport = {
      width: geo.width,
      height: geo.height,
      offsetLeft: geo.offsetLeft ?? 0,
      offsetTop: geo.offsetTop ?? 0,
      scale: 1,
      addEventListener(type: string, fn: () => void) {
        let set = listeners.get(type)
        if (!set) listeners.set(type, (set = new Set()))
        set.add(fn)
      },
      removeEventListener(type: string, fn: () => void) {
        listeners.get(type)?.delete(fn)
      },
    }
    Object.defineProperty(window, 'visualViewport', { value: viewport, configurable: true, writable: true })
    return {
      set(patch: Partial<typeof viewport>) {
        Object.assign(viewport, patch)
      },
      fire(type: 'resize' | 'scroll') {
        for (const fn of listeners.get(type) ?? []) fn()
      },
      listenerCount() {
        let n = 0
        for (const set of listeners.values()) n += set.size
        return n
      },
    }
  }

  function rectOf(x: number, y: number, w: number, h: number): DOMRect {
    return { left: x, top: y, right: x + w, bottom: y + h, width: w, height: h, x, y, toJSON: () => ({}) } as DOMRect
  }

  afterEach(() => {
    document.body.innerHTML = ''
    if (savedVv) Object.defineProperty(window, 'visualViewport', savedVv)
    else delete (window as { visualViewport?: unknown }).visualViewport
  })

  it('offsetTop=120、height=380：面板夹取落在可视带 [120, 500] 内', async () => {
    Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 700, configurable: true })
    stubBand({ width: 1024, height: 380, offsetTop: 120 })
    const el = mount({ placement: 'bottom-start', title: '确认？' })
    el.querySelector('button')!.getBoundingClientRect = () => rectOf(400, 20, 80, 32)
    pop(el).getBoundingClientRect = () => rectOf(0, 0, 200, 100)
    el.setAttribute('open', '')
    await Promise.resolve()
    // 初算 top = 52 + 8 = 60 越出带顶 120 → 夹到 124（padding 4）；旧实现按 [0, 380] 保持 60
    expect(pop(el).style.top).toBe('124px')
  })

  it('offsetTop=120、height=380：下缘放不下时翻到上方并落在带内', async () => {
    Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 700, configurable: true })
    stubBand({ width: 1024, height: 380, offsetTop: 120 })
    const el = mount({ placement: 'bottom-start', title: '确认？' })
    el.querySelector('button')!.getBoundingClientRect = () => rectOf(400, 440, 80, 32)
    pop(el).getBoundingClientRect = () => rectOf(0, 0, 200, 100)
    el.setAttribute('open', '')
    await Promise.resolve()
    // 下方 472 + 100 + 8 = 580 > 500 → 上翻 bottom-start→top-start；top = 440 - 100 - 8 = 332
    expect(pop(el).getAttribute('data-placement')).toBe('top-start')
    expect(pop(el).style.top).toBe('332px')
  })

  it('offsetLeft=40：水平夹取落在 [40, ...] 带内', async () => {
    Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 700, configurable: true })
    stubBand({ width: 760, height: 380, offsetLeft: 40, offsetTop: 120 })
    const el = mount({ placement: 'bottom-start', title: '确认？' })
    el.querySelector('button')!.getBoundingClientRect = () => rectOf(0, 200, 80, 32)
    pop(el).getBoundingClientRect = () => rectOf(0, 0, 200, 100)
    el.setAttribute('open', '')
    await Promise.resolve()
    // bottom-start 左缘贴锚点 0 → 夹到带左 40 + 4 = 44（旧实现夹到 4）
    expect(pop(el).style.left).toBe('44px')
  })

  it('visualViewport scroll：可视带推起驱动开态重定位，关闭退订', async () => {
    Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 700, configurable: true })
    const band = stubBand({ width: 1024, height: 380, offsetTop: 120 })
    const el = mount({ placement: 'bottom-start', title: '确认？' })
    el.querySelector('button')!.getBoundingClientRect = () => rectOf(400, 20, 80, 32)
    pop(el).getBoundingClientRect = () => rectOf(0, 0, 200, 100)
    el.setAttribute('open', '')
    await Promise.resolve()
    expect(pop(el).style.top).toBe('124px')
    expect(band.listenerCount(), '打开态订阅 vv resize + scroll 两路').toBe(2)
    band.set({ offsetTop: 200 })
    band.fire('scroll')
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))
    expect(pop(el).style.top, '带顶推到 200 → 夹到 204').toBe('204px')
    el.removeAttribute('open')
    await Promise.resolve()
    expect(band.listenerCount(), '关闭退订 vv 监听').toBe(0)
  })
})

describe('OASPopconfirm portal 桥接双绑定去重（宿主守卫顺序无关）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('桥接插槽内容 focusout：applyClose 恰处理 1 次（宿主守卫顺序无关锁定）', async () => {
    // 静态命名插槽（popconfirm 的 content 桥接无动态重同步通道，动态场景由 popover 的
    // slotBridgeObserver 覆盖）——探针锁定：宿主路径跳过后 applyClose 只经 owner 克隆回传
    // 处理 1 次
    const el = document.createElement('oas-popconfirm')
    el.setAttribute('trigger', 'focus')
    el.setAttribute('open', '')
    el.innerHTML = '<button>触发</button><div slot="content"><input id="pc-dedup-input" /></div>'
    document.body.appendChild(el)
    await Promise.resolve()
    const host = document.querySelector<HTMLElement>('.oas-portal-popconfirm')
    expect(host?.contains(document.getElementById('pc-dedup-input')), '插槽已桥接前置').toBe(true)
    const applyOrig = (el as unknown as { applyClose: (r: string) => void }).applyClose
    const spy = vi
      .spyOn(el as unknown as { applyClose: (r: string) => void }, 'applyClose')
      .mockImplementation((r: string) => applyOrig.call(el, r))
    // 宿主上挂测试探针（capture，与组件监听同节点）：捕获真实 focusout 事件对象，验证
    // 归属判定对真实事件（target=input）的输出
    let verdict = 'n/a'
    const probe = (ev: FocusEvent): void => {
      if (verdict !== 'n/a') return
      const s = (el as unknown as { portalSession?: { host: HTMLElement } }).portalSession
      verdict = s ? String(isPortalBridgedEvent(s.host, ev)) : 'no-session'
    }
    host?.addEventListener('focusout', probe, true)
    document
      .getElementById('pc-dedup-input')!
      .dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true }))
    expect(verdict, '真实 focusout 的归属判定为 true').toBe('true')
    expect(spy.mock.calls.length, 'focusout 迁移 applyClose 恰处理 1 次（宿主路径不双跑）').toBe(1)
    expect(el.hasAttribute('open'), '面板关闭（关闭链正常）').toBe(false)
  })
})
