import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { OASModal } from './index.js'
import { OASDrawer } from '../drawer/index.js'
import { OASButton } from '../../basic/button/index.js'
import { OASInput } from '../../form/input/index.js'
// portal 桥接事件回传回归的插槽内真实组件（emit('change') 走 OASElement 统一派发）
import '../../form/checkbox/index.js'
import type { OASCheckbox } from '../../form/checkbox/index.js'
import '../../navigation/breadcrumb/index.js'
import type { OASBreadcrumb } from '../../navigation/breadcrumb/index.js'
import '../popover/index.js'
import type { OASPopover } from '../popover/index.js'
import '../tooltip/index.js'
import '../popconfirm/index.js'
import '../hover-card/index.js'
import '../../form/select/index.js'
import '../../form/tree-select/index.js'
import '../../navigation/command/index.js'
import '../../navigation/tour/index.js'
import '../../conversation/citation/index.js'
import { iconRegistry } from '@oas-ui/icons/registry'
import { t } from '@oas-ui/i18n'
import { getActiveOverlayMaxZ, mountOverlayPortal } from '../../shared/overlay-portal.js'
import type { OverlayPortalSession } from '../../shared/overlay-portal.js'

import { readShadowStyleText } from '@oas-ui/core/styles'
// 外部层级协调计数用可检桩包装（行为保持原实现——happy-dom 下仍按 NaN 兜底）
vi.mock('../../shared/overlay-portal.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../shared/overlay-portal.js')>()
  return { ...actual, getActiveOverlayMaxZ: vi.fn(actual.getActiveOverlayMaxZ) }
})

function mount(attrs: Record<string, string> = {}): OASModal {
  const el = new OASModal()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  el.innerHTML = `<p>内容</p>`
  document.body.appendChild(el)
  return el
}

/** 交互面所在 shadow 根：默认 portal 态取所属 portal 宿主 shadow；原位/关闭拆回后取组件 shadow */
function rootOf(el: Element): ShadowRoot {
  const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].find(
    (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
  )
  return host?.shadowRoot ?? el.shadowRoot!
}

/** 焦点宿主重定向目标：portal 态为 portal 宿主 div，原位为组件元素自身 */
function hostOrSelf(el: Element): HTMLElement {
  return rootOf(el).host as HTMLElement
}

function drawerRootOf(el: Element): ShadowRoot {
  const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-drawer')].find(
    (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
  )
  return host?.shadowRoot ?? el.shadowRoot!
}

describe('OASModal', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  // —— portal 桥接事件回传（断链修复回归）——
  it('portal 桥接插槽内 oas-checkbox 的 oas-change 冒泡到 modal，重开不叠监听', async () => {
    const el = mount({ visible: '' })
    await Promise.resolve()
    const cb = document.createElement('oas-checkbox') as OASCheckbox
    cb.setAttribute('value', 'price')
    cb.setAttribute('checked', '')
    el.appendChild(cb)
    // 动态挂载经宿主侧观察 → 消费方重同步 → bridgeSlots 搬移
    await Promise.resolve()
    const host = [...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
    )!
    expect(host, 'portal 宿主就位').toBeDefined()
    expect(host.contains(cb), 'checkbox 已桥接进 portal 宿主（物理脱离 modal）').toBe(true)

    const changes: CustomEvent[] = []
    // composedPath / target / currentTarget 在监听函数内读取（传播中 eventPhase 非 NONE，监听
    // 方标准读取时机——传播结束后读取拿到的是传播安全路径，见 overlay-portal.ts 转发实现的取舍注释）
    let changePathFirst: EventTarget | null = null
    let changePathHasModal = false
    let changeTarget: EventTarget | null = null
    el.addEventListener('oas-change', (e) => {
      const path = e.composedPath()
      changePathFirst = path[0] ?? null
      changePathHasModal = path.includes(el)
      changeTarget = e.target
      expect(e.currentTarget, 'modal 监听内 currentTarget 为 modal 自身').toBe(el)
      changes.push(e as CustomEvent)
    })
    const input = cb.shadowRoot!.querySelector<HTMLInputElement>('input')!
    input.click()
    await Promise.resolve()
    expect(changes.length, 'modal 恰好收到 1 次 oas-change').toBe(1)
    expect(changes[0]!.detail, 'detail 原样（取消勾选 + 映射值）').toEqual({ checked: false, value: 'price' })
    expect(changePathFirst, 'composedPath[0] 为事件原源（emit 派发元素 checkbox）').toBe(cb)
    expect(changePathHasModal, 'composedPath 包含 modal').toBe(true)
    expect(changeTarget, 'modal 监听内 target 为桥接子组件 checkbox（非 modal 自身）').toBe(cb)

    // 关闭再打开（销毁会话重建）：桥接还原后再次搬移，转发恰 1 次（不叠）
    el.removeAttribute('visible')
    await Promise.resolve()
    // 还原发生在关闭动画结束（onClosed → destroyPortal）：手动派发 transitionend 推进
    const host1 = [...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
    )!
    host1.shadowRoot!.querySelector('.dialog')!.dispatchEvent(new Event('transitionend'))
    await Promise.resolve()
    expect(el.contains(cb), '关闭后 checkbox 还原回 modal').toBe(true)
    el.setAttribute('visible', '')
    await Promise.resolve()
    const host2 = [...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
    )!
    expect(host2.contains(cb), '重开后再次桥接').toBe(true)
    cb.shadowRoot!.querySelector<HTMLInputElement>('input')!.click()
    await Promise.resolve()
    expect(changes.length, '重开后再收 1 次（共 2，转发监听不叠）').toBe(2)
  })

  it('no-mask 非模态：aria-modal=false（不谎报模态），移除 no-mask 恢复 true', () => {
    const el = mount({ visible: '', 'no-mask': '' })
    const dialog = rootOf(el).querySelector<HTMLElement>('[role="dialog"]')!
    expect(dialog.getAttribute('aria-modal'), 'no-mask 非模态').toBe('false')
    el.removeAttribute('no-mask')
    expect(dialog.getAttribute('aria-modal'), '恢复模态').toBe('true')
    el.remove()
  })

  it('visible 为 true 时渲染对话框，含 role=dialog + aria-modal + slot', async () => {
    const el = mount({ visible: '' })
    await Promise.resolve()
    const dialog = rootOf(el).querySelector('[role="dialog"]')!
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    expect(rootOf(el).querySelector<HTMLSlotElement>('slot:not([name])')!.assignedNodes().length).toBe(1)
    const assigned = rootOf(el)
      .querySelector<HTMLSlotElement>('.body slot:not([name])')!
      .assignedNodes()
      .map((n) => n.textContent)
      .join('')
    expect(assigned).toContain('内容')
  })

  it('visible 缺省时隐藏', () => {
    const el = mount()
    expect(rootOf(el).querySelector('[role="dialog"]')!.getAttribute('aria-hidden')).toBe('true')
  })

  it('body 滚动边缘有视觉指示（CSS-only scroll shadow：上下 bg 覆盖层 local + 径向阴影 scroll 分层）', () => {
    const el = mount({ visible: '' })
    const css = readShadowStyleText(el.shadowRoot!)
    const bodyRule = css.match(/\.body\s*\{[^}]*\}/)?.[0] ?? ''
    // 滚动阴影双层仅在 data-scrollable 时启用（玻璃下 base+cover 叠色出带的根因修复）
    expect(bodyRule).toContain('background-color: var(--oas-color-bg)')
    expect(bodyRule).toContain('background-image: none')
    const scRule = css.match(/\.body\[data-scrollable\]\s*\{[^}]*\}/)?.[0] ?? ''
    expect(scRule, '可滚时才有 bg 覆盖层（local attachment，边缘遮住阴影）').toContain(
      'background-attachment: local, local, scroll, scroll',
    )
    expect(scRule, '可滚时才有上下径向阴影（scroll attachment 固定视口边缘）').toContain('radial-gradient')
    // 门控属性：默认（内容不溢出）不带 data-scrollable；溢出时带上
    //（happy-dom 无布局 scrollHeight 恒 0——高度属性覆写驱动判定）
    const body = rootOf(el).querySelector('.body') as HTMLElement
    expect(body.hasAttribute('data-scrollable')).toBe(false)
    Object.defineProperty(body, 'scrollHeight', { value: 3000, configurable: true })
    Object.defineProperty(body, 'clientHeight', { value: 200, configurable: true })
    ;(el as unknown as { update: () => void }).update()
    expect(body.hasAttribute('data-scrollable')).toBe(true)
  })

  it('点击确定派发 oas-ok', async () => {
    const el = mount({ visible: '' })
    await Promise.resolve()
    let ok = 0
    el.addEventListener('oas-ok', () => ok++)
    ;(rootOf(el).querySelector('[part="ok"]') as HTMLElement).click()
    expect(ok).toBe(1)
  })

  it('点击遮罩触发 oas-cancel（maskClosable）', async () => {
    const el = mount({ visible: '' })
    await Promise.resolve()
    let cancel = 0
    el.addEventListener('oas-cancel', () => cancel++)
    rootOf(el)
      .querySelector('.mask')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(cancel).toBe(1)
  })

  it('Esc 关闭触发 oas-cancel', async () => {
    const el = mount({ visible: '' })
    await Promise.resolve()
    let cancel = 0
    el.addEventListener('oas-cancel', () => cancel++)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(cancel).toBe(1)
  })

  it('无 footer 时不渲染按钮', async () => {
    const el = mount({ visible: '', 'no-footer': '' })
    await Promise.resolve()
    expect(rootOf(el).querySelector('[part="ok"]')).toBeNull()
  })

  it('点击 ✕ 移除 visible 并派发 oas-cancel', async () => {
    const el = mount({ visible: '' })
    await Promise.resolve()
    let cancel = 0
    el.addEventListener('oas-cancel', () => cancel++)
    ;(rootOf(el).querySelector('[part="close"]') as HTMLElement).click()
    expect(el.hasAttribute('visible')).toBe(false)
    expect(cancel).toBe(1)
  })

  it('Esc 移除 visible', async () => {
    const el = mount({ visible: '' })
    await Promise.resolve()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(el.hasAttribute('visible')).toBe(false)
  })

  it('点击遮罩移除 visible', async () => {
    const el = mount({ visible: '' })
    await Promise.resolve()
    rootOf(el)
      .querySelector('.mask')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(el.hasAttribute('visible')).toBe(false)
  })

  it('点击确定移除 visible 并派发 oas-ok', async () => {
    const el = mount({ visible: '' })
    await Promise.resolve()
    let ok = 0
    el.addEventListener('oas-ok', () => ok++)
    ;(rootOf(el).querySelector('[part="ok"]') as HTMLElement).click()
    expect(el.hasAttribute('visible')).toBe(false)
    expect(ok).toBe(1)
  })

  it('width 属性控制对话框宽度（px 与百分比，动态切换）', async () => {
    const el = mount({ visible: '', width: '640px' })
    await Promise.resolve()
    const dialog = rootOf(el).querySelector<HTMLElement>('.dialog')!
    expect(dialog.style.width).toBe('640px')
    el.setAttribute('width', '60%')
    expect(dialog.style.width).toBe('60%')
  })

  it('未设置 width 时回退主题默认（无内联宽度），移除属性后恢复', async () => {
    const el = mount({ visible: '' })
    await Promise.resolve()
    const dialog = rootOf(el).querySelector<HTMLElement>('.dialog')!
    expect(dialog.style.width).toBe('')
    el.setAttribute('width', '520px')
    expect(dialog.style.width).toBe('520px')
    el.removeAttribute('width')
    expect(dialog.style.width).toBe('')
  })

  it('centered 属性驱动 data-centered 标记（增删同步）', async () => {
    const el = mount({ visible: '', centered: '' })
    await Promise.resolve()
    const dialog = rootOf(el).querySelector('.dialog')!
    expect(dialog.hasAttribute('data-centered')).toBe(true)
    el.removeAttribute('centered')
    expect(dialog.getAttribute('data-centered')).toBeNull()
  })

  it('无 centered 时不带 data-centered 标记', async () => {
    const el = mount({ visible: '' })
    await Promise.resolve()
    expect(rootOf(el).querySelector('.dialog')!.getAttribute('data-centered')).toBeNull()
  })

  // 协作缺陷回归：dialog 用 transform 居中会让后代 position:fixed 浮层（select 等）以它为
  // 包含块，computePosition 按视口算的 left/top 被错位解释（实测：modal 内下拉升到屏幕外）。
  // 居中必须走行内轴两端归零 + margin auto（inset-inline: 0 + margin-inline: auto），不用 transform
  it('dialog 居中不用 transform（margin auto 方案），fixed 后代浮层包含块不被劫持', async () => {
    const el = mount({ visible: '' })
    await Promise.resolve()
    const css = readShadowStyleText(el.shadowRoot!)
    // 断言针对真实声明：先剔除注释（注释里解释性文本可能含 "transform:" 字样，非声明）
    const clean = css.replace(/\/\*[\s\S]*?\*\//g, '')
    const base = /\.dialog\s*\{[^}]*\}/.exec(clean)?.[0] ?? ''
    // 逻辑属性居中：行内轴两端归零 + margin-inline auto（RTL 语义等价，无物理 left/right）
    expect(base).toMatch(/inset-inline:\s*0/)
    expect(base).toMatch(/margin-inline:\s*auto/)
    expect(base).not.toMatch(/transform\s*:/) // 无 transform 声明
    const centered = /\.dialog\[data-centered\]\s*\{[^}]*\}/.exec(clean)?.[0] ?? ''
    expect(centered).toMatch(/inset:\s*0/)
    expect(centered).not.toMatch(/transform\s*:/)
  })

  // 暗色下遮罩压暗背景与面板底色接近、黑投影不可见：面板外缘须有 token 描边保持辨识度；
  // border-box 保证 1px 描边不外扩默认 520px 外宽，全屏态去边框避免视口边缘残留描边
  it('dialog 外缘描边走 --oas-color-border 且 border-box 不膨胀，全屏态去除边框', () => {
    const el = mount({ visible: '' })
    const css = readShadowStyleText(el.shadowRoot!)
    const clean = css.replace(/\/\*[\s\S]*?\*\//g, '')
    const base = /\.dialog\s*\{[^}]*\}/.exec(clean)?.[0] ?? ''
    expect(base).toMatch(/box-sizing:\s*border-box/)
    expect(base).toMatch(/border:\s*1px solid var\(--oas-color-border\)/)
    const fullscreen = /\.dialog\[data-fullscreen\]\s*\{[^}]*\}/.exec(clean)?.[0] ?? ''
    expect(fullscreen).toMatch(/border:\s*0;/)
  })

  // fixed + inset:0 + height:auto 会按 CSS 2.1 §10.6.4 规则 1 拉伸填满视口；
  // height: fit-content 使短内容保持自然高，上下 auto margin 才能均分剩余空间实现真居中
  it('centered CSS：height 为 fit-content 防短内容拉伸填满视口，基础规则不写死 height', () => {
    const el = mount({ visible: '', centered: '' })
    const css = readShadowStyleText(el.shadowRoot!)
    const clean = css.replace(/\/\*[\s\S]*?\*\//g, '')
    const base = /\.dialog\s*\{[^}]*\}/.exec(clean)?.[0] ?? ''
    expect(base).not.toMatch(/(?:^|[\s;])height\s*:/)
    const centered = /\.dialog\[data-centered\]\s*\{[^}]*\}/.exec(clean)?.[0] ?? ''
    expect(centered).toMatch(/inset:\s*0/)
    expect(centered).toMatch(/margin:\s*auto/)
    expect(centered).toMatch(/height:\s*fit-content/)
  })

  // <slot> 为 display:contents 不生成盒，单个包裹容器（如 <span slot="footer">）是单一 flex 项，
  // 需经 ::slotted 给包裹容器补 inline-flex + gap；直接多子项则由 .footer 的 flex gap 分隔
  it('footer 插槽样式：::slotted([slot=footer]) 补 inline-flex + token gap，清除 slot 死规则', () => {
    const el = mount({ visible: '' })
    const css = readShadowStyleText(el.shadowRoot!)
    const clean = css.replace(/\/\*[\s\S]*?\*\//g, '')
    const slotted = /\.footer\s+::slotted\(\[slot='footer'\]\)\s*\{[^}]*\}/.exec(clean)?.[0] ?? ''
    expect(slotted).toMatch(/display:\s*inline-flex/)
    expect(slotted).toMatch(/align-items:\s*center/)
    expect(slotted).toMatch(/gap:\s*var\(--oas-space-2\)/)
    expect(clean).not.toMatch(/\.footer\s+slot\[name='footer'\]/)
  })

  it('draggable 时拖动标题栏改变对话框位置（内联 left/top），松手后停止跟随', async () => {
    const el = mount({ visible: '', draggable: '' })
    await Promise.resolve()
    const dialog = rootOf(el).querySelector<HTMLElement>('.dialog')!
    rootOf(el)
      .querySelector('.header')!
      .dispatchEvent(pointer('pointerdown', 0, 0))
    expect(el.hasAttribute('dragging')).toBe(true)
    document.dispatchEvent(pointer('pointermove', 100, 50))
    expect(dialog.style.left).toBe('100px')
    expect(dialog.style.top).toBe('50px')
    expect(dialog.style.transform).toBe('none')
    document.dispatchEvent(pointer('pointerup', 100, 50))
    expect(el.hasAttribute('dragging')).toBe(false)
    document.dispatchEvent(pointer('pointermove', 200, 100))
    expect(dialog.style.left).toBe('100px')
  })

  it('未开启 draggable 时标题栏拖动无效', async () => {
    const el = mount({ visible: '' })
    await Promise.resolve()
    const dialog = rootOf(el).querySelector<HTMLElement>('.dialog')!
    rootOf(el)
      .querySelector('.header')!
      .dispatchEvent(pointer('pointerdown', 0, 0))
    document.dispatchEvent(pointer('pointermove', 100, 50))
    expect(dialog.style.left).toBe('')
    expect(dialog.style.top).toBe('')
    expect(el.hasAttribute('dragging')).toBe(false)
  })

  it('拖动中 Esc 仍可关闭；关闭后重置拖拽位置', async () => {
    const el = mount({ visible: '', draggable: '' })
    await Promise.resolve()
    const dialog = rootOf(el).querySelector<HTMLElement>('.dialog')!
    let cancel = 0
    el.addEventListener('oas-cancel', () => cancel++)
    rootOf(el)
      .querySelector('.header')!
      .dispatchEvent(pointer('pointerdown', 0, 0))
    document.dispatchEvent(pointer('pointermove', 100, 50))
    expect(dialog.style.left).toBe('100px')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(el.hasAttribute('visible')).toBe(false)
    expect(cancel).toBe(1)
    expect(dialog.style.left).toBe('')
    expect(dialog.style.top).toBe('')
    expect(dialog.style.transform).toBe('')
  })

  // 拖拽残留回归：onDrag 写入的 margin:0 / right:auto / inset:auto（拆成 top/right/bottom/left
  // 长手）若不随关闭收尾清零，重开后内联 right:auto + margin:0 会压过 CSS 的
  // inset-inline:0 + margin-inline:auto 水平居中（钉死左缘），centered 下 margin:0 还压掉
  // 垂直居中——关闭收尾必须把拖拽写入的全部内联定位属性清空（非可视带压缩路径）。
  it('draggable 拖拽后关闭：right/bottom/inset/margin 等拖拽内联全部清空，重开不残留', async () => {
    const el = mount({ visible: '', draggable: '', centered: '' })
    await Promise.resolve()
    const dialog = rootOf(el).querySelector<HTMLElement>('.dialog')!
    rootOf(el)
      .querySelector('.header')!
      .dispatchEvent(pointer('pointerdown', 0, 0))
    document.dispatchEvent(pointer('pointermove', 120, 60))
    // 拖拽生效：内联定位与居中覆盖写入（happy-dom 不做 inset→长手展开，bottom 长手不在此断言）
    expect(dialog.style.left).toBe('120px')
    expect(dialog.style.top).toBe('60px')
    expect(dialog.style.right).toBe('auto')
    expect(dialog.style.margin).toBe('0px')
    expect(dialog.style.inset).toBe('auto')
    // 关闭：拖拽写入的全部内联清空（transform/原点变量同清理）
    el.removeAttribute('visible')
    expect(dialog.style.left).toBe('')
    expect(dialog.style.top).toBe('')
    expect(dialog.style.right).toBe('')
    expect(dialog.style.bottom).toBe('')
    expect(dialog.style.inset).toBe('')
    expect(dialog.style.margin).toBe('')
    expect(dialog.style.marginTop).toBe('')
    expect(dialog.style.marginRight).toBe('')
    expect(dialog.style.marginBottom).toBe('')
    expect(dialog.style.marginLeft).toBe('')
    expect(dialog.style.transform).toBe('')
    // 重开：无内联定位残留，几何回归 CSS 居中语义
    el.setAttribute('visible', '')
    await Promise.resolve()
    expect(dialog.style.left).toBe('')
    expect(dialog.style.top).toBe('')
    expect(dialog.style.right).toBe('')
    expect(dialog.style.margin).toBe('')
    expect(dialog.style.inset).toBe('')
  })

  // —— fullscreen 全屏（优先级：fullscreen > width/centered/draggable）——
  it('fullscreen：dialog 标记 data-fullscreen 并清除内联宽度（width 被忽略）', async () => {
    const el = mount({ visible: '', fullscreen: '', width: '640px' })
    await Promise.resolve()
    const dialog = rootOf(el).querySelector<HTMLElement>('.dialog')!
    expect(dialog.hasAttribute('data-fullscreen')).toBe(true)
    expect(dialog.style.width).toBe('')
    el.removeAttribute('fullscreen')
    expect(dialog.getAttribute('data-fullscreen')).toBeNull()
    expect(dialog.style.width).toBe('640px')
  })

  it('fullscreen + centered：标记共存，布局优先级由 CSS（fullscreen 后置规则）接管', async () => {
    const el = mount({ visible: '', fullscreen: '', centered: '' })
    await Promise.resolve()
    const dialog = rootOf(el).querySelector('.dialog')!
    expect(dialog.hasAttribute('data-fullscreen')).toBe(true)
    expect(dialog.hasAttribute('data-centered')).toBe(true)
  })

  it('fullscreen + draggable：拖拽被禁用（优先级 fullscreen 胜出）', async () => {
    const el = mount({ visible: '', fullscreen: '', draggable: '' })
    await Promise.resolve()
    const dialog = rootOf(el).querySelector<HTMLElement>('.dialog')!
    rootOf(el)
      .querySelector('.header')!
      .dispatchEvent(pointer('pointerdown', 0, 0))
    document.dispatchEvent(pointer('pointermove', 100, 50))
    expect(el.hasAttribute('dragging')).toBe(false)
    expect(dialog.style.left).toBe('')
    expect(dialog.style.top).toBe('')
  })

  it('fullscreen 下 Esc / 遮罩关闭照常', async () => {
    const el = mount({ visible: '', fullscreen: '' })
    await Promise.resolve()
    let cancel = 0
    el.addEventListener('oas-cancel', () => cancel++)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(el.hasAttribute('visible')).toBe(false)
    expect(cancel).toBe(1)
    el.setAttribute('visible', '')
    rootOf(el)
      .querySelector('.mask')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(el.hasAttribute('visible')).toBe(false)
  })

  it('fullscreen 下 ARIA 与焦点行为不变（打开聚焦取消按钮，关闭还原来源焦点）', async () => {
    const outside = document.createElement('button')
    document.body.appendChild(outside)
    outside.focus()
    const el = mount({ visible: '', fullscreen: '' })
    await Promise.resolve()
    const dialog = rootOf(el).querySelector('.dialog')!
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    expect(dialog.getAttribute('aria-hidden')).toBe('false')
    expect(rootOf(el).activeElement).toBe(rootOf(el).querySelector('[part="cancel"]'))
    el.removeAttribute('visible')
    await Promise.resolve()
    expect(dialog.getAttribute('aria-hidden')).toBe('true')
    expect(document.activeElement).toBe(outside)
  })

  // —— loading 确定按钮（禁止重复触发）——
  it('loading：确定按钮 disabled + aria-busy + spinner 显示，移除后恢复', async () => {
    const el = mount({ visible: '', loading: '' })
    await Promise.resolve()
    const okBtn = rootOf(el).querySelector<HTMLButtonElement>('[part="ok"]')!
    expect(okBtn.disabled).toBe(true)
    expect(okBtn.getAttribute('aria-busy')).toBe('true')
    expect(okBtn.querySelector('.spinner')!.hasAttribute('hidden')).toBe(false)
    el.removeAttribute('loading')
    await Promise.resolve()
    expect(okBtn.disabled).toBe(false)
    expect(okBtn.getAttribute('aria-busy')).toBe('false')
    expect(okBtn.querySelector('.spinner')!.hasAttribute('hidden')).toBe(true)
  })

  it('loading 期间点击确定不派发 oas-ok 也不关闭', async () => {
    const el = mount({ visible: '', loading: '' })
    await Promise.resolve()
    let ok = 0
    el.addEventListener('oas-ok', () => ok++)
    ;(rootOf(el).querySelector('[part="ok"]') as HTMLElement).click()
    expect(ok).toBe(0)
    expect(el.hasAttribute('visible')).toBe(true)
  })

  it('loading 移除后可正常确定', async () => {
    const el = mount({ visible: '', loading: '' })
    await Promise.resolve()
    el.removeAttribute('loading')
    let ok = 0
    el.addEventListener('oas-ok', () => ok++)
    ;(rootOf(el).querySelector('[part="ok"]') as HTMLElement).click()
    expect(ok).toBe(1)
    expect(el.hasAttribute('visible')).toBe(false)
  })

  it('loading 中 Esc 仍可关闭', async () => {
    const el = mount({ visible: '', loading: '' })
    await Promise.resolve()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(el.hasAttribute('visible')).toBe(false)
  })

  // —— 焦点陷阱（全屏与普通模式共用）——
  it('焦点陷阱：Tab 从末元素回到首元素，Shift+Tab 反向循环', async () => {
    const el = mount({ visible: '' })
    await Promise.resolve()
    const root = rootOf(el)
    const close = root.querySelector<HTMLElement>('[part="close"]')!
    const cancel = root.querySelector<HTMLElement>('[part="cancel"]')!
    const ok = root.querySelector<HTMLElement>('[part="ok"]')!
    ok.focus()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    expect(root.activeElement).toBe(close)
    close.focus()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }))
    expect(root.activeElement).toBe(ok)
    // 中间元素 Tab 不触发 preventDefault（happy-dom 不实现原生 Tab 移动，故不断言位置）
  })

  it('焦点陷阱：焦点逃逸到对话框外时 Tab 拉回对话框内', async () => {
    const el = mount({ visible: '' })
    await Promise.resolve()
    const outside = document.createElement('button')
    document.body.appendChild(outside)
    outside.focus()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    expect(rootOf(el).activeElement).toBe(rootOf(el).querySelector('[part="close"]'))
  })

  it('焦点陷阱：焦点在 slot 内嵌套输入框时不拉回（Tab 不打断嵌套控件导航）', async () => {
    const el = mount({ visible: '' })
    await Promise.resolve()
    // 模拟表单 modal：slot 内放一个嵌套 input，焦点落在其内层
    const input = document.createElement('input')
    el.appendChild(input)
    // 圈末位占位按钮：被聚焦的输入框不是圈边界 → Tab 不拦截不打断（末位拦截是正确循环语义）
    const tail = document.createElement('button')
    el.appendChild(tail)
    // portal 态下开态新增的 light 子节点经 update → bridgeSlots 补桥接进宿主
    ;(el as unknown as { update: () => void }).update()
    input.focus()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    // happy-dom 无原生 Tab 移动，断言焦点未被拉回对话框按钮（仍在输入框）
    expect(document.activeElement).toBe(input)
  })

  // —— M-3：圈首末位为嵌套自定义元素（oas-input / oas-button 内层控件）时，resolveActive
  //    须向下解析到真实焦点控件——否则首末位比较不成立，Tab/Shift+Tab 在圈边界漏出对话框 ——

  it('焦点陷阱：圈末位为嵌套自定义元素（oas-input 内层输入框）时 Tab 回圈首（M-3 inline）', async () => {
    const el = mount({ visible: '', 'no-footer': '', portal: 'off' })
    await Promise.resolve()
    const wrap = new OASInput()
    el.appendChild(wrap)
    await Promise.resolve()
    const inner = wrap.shadowRoot!.querySelector<HTMLElement>('input[part="input"]')!
    inner.focus()
    expect(document.activeElement).toBe(wrap) // happy-dom 把 shadow 焦点重定向为宿主
    // 圈末位 Tab：拦截回圈首（✕）——✕ 在组件 shadow 内，焦点宿主重定向为组件元素
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', cancelable: true }))
    expect(document.activeElement, 'Tab 从嵌套圈末回圈首（不漏出）').toBe(el)
  })

  it('焦点陷阱：圈首末位均为嵌套自定义元素时双向循环不漏出（M-3 inline：首位 Shift+Tab）', async () => {
    const el = mount({ visible: '', 'no-footer': '', 'no-close-btn': '', portal: 'off' })
    await Promise.resolve()
    const inWrap = new OASInput()
    const btnWrap = new OASButton()
    el.append(inWrap, btnWrap)
    await Promise.resolve()
    const innerInput = inWrap.shadowRoot!.querySelector<HTMLElement>('input[part="input"]')!
    const innerBtn = btnWrap.shadowRoot!.querySelector<HTMLElement>('button[part="button"]')!
    innerInput.focus()
    // 圈首（内层输入框）Shift+Tab → 回圈末（oas-button 内层按钮）
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, cancelable: true }))
    expect(document.activeElement, 'Shift+Tab 从嵌套圈首回嵌套圈末').toBe(btnWrap)
  })

  it('焦点陷阱：portal 态圈末位为嵌套自定义元素（oas-button）时 Tab 回圈首（M-3）', async () => {
    const el = new OASModal()
    el.setAttribute('visible', '')
    el.setAttribute('append-to', 'body')
    el.setAttribute('no-footer', '')
    el.innerHTML = '<p>内容</p>'
    const wrap = new OASButton()
    wrap.textContent = '确定'
    el.appendChild(wrap)
    document.body.appendChild(el)
    await Promise.resolve()
    const portal = document.querySelector('[data-oas-modal-portal]')!
    const inner = wrap.shadowRoot!.querySelector<HTMLElement>('button[part="button"]')!
    inner.focus()
    expect(document.activeElement).toBe(wrap)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', cancelable: true }))
    // 圈首 ✕ 在 portal 宿主 shadow 内：焦点宿主重定向为 portal 宿主 div
    expect(document.activeElement, 'Tab 从嵌套圈末回圈首（portal 态向下解析焦点）').toBe(portal)
    el.removeAttribute('visible')
    portal.shadowRoot!.querySelector('.dialog')!.dispatchEvent(new Event('transitionend'))
  })

  it('焦点陷阱：多实例并存时仅最上层 modal 接管', async () => {
    const first = mount({ visible: '' })
    await Promise.resolve()
    const second = mount({ visible: '' })
    await Promise.resolve()
    const firstRoot = rootOf(first)
    const secondRoot = rootOf(second)
    secondRoot.querySelector<HTMLElement>('[part="ok"]')!.focus()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    // 只有 second 接管陷阱 → Tab 从 ok 回到 second 的首个可聚焦元素
    expect(secondRoot.activeElement).toBe(secondRoot.querySelector('[part="close"]'))
  })

  it('视口高度保护：dialog 限高（max-height）且 body 可滚动（overflow auto）', () => {
    const el = mount({ visible: '' })
    const dialog = rootOf(el).querySelector<HTMLElement>('[part="dialog"]')!
    const body = rootOf(el).querySelector<HTMLElement>('[part="body"]')!
    const csD = getComputedStyle(dialog)
    const csB = getComputedStyle(body)
    // 弹窗天然该有视口高度保护：小窗口下内容不得溢出（标题/关闭钮始终可达）
    expect(csD.maxHeight).not.toBe('none')
    expect(csD.display).toBe('flex')
    expect(csD.flexDirection).toBe('column')
    expect(csB.overflowY).toBe('auto')
    expect(csB.flex).toContain('1')
  })

  // —— type 语义变体图标 ——
  it('type 渲染语义图标（info → info 图标），移除 type 后隐藏', async () => {
    const el = mount({ visible: '', type: 'info' })
    await Promise.resolve()
    const icon = rootOf(el).querySelector('[part="semantic-icon"]')!
    expect(icon.hasAttribute('hidden')).toBe(false)
    expect(icon.querySelectorAll('svg').length).toBe(1)
    expect(icon.getAttribute('aria-hidden')).toBe('true')
    el.removeAttribute('type')
    await Promise.resolve()
    expect(icon.hasAttribute('hidden')).toBe(true)
    expect(icon.querySelector('svg')).toBeNull()
  })

  it('type 语义图标映射与颜色选择器（host 属性命中，只走 token）', async () => {
    const el = mount({ visible: '', type: 'success' })
    await Promise.resolve()
    const icon = rootOf(el).querySelector('[part="semantic-icon"]')!
    // happy-dom 会把自闭合 SVG 标签序列化为显式闭合，用同源解析的参考元素比对
    const ref = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    ref.innerHTML = iconRegistry['check-circle']
    expect(icon.querySelector('svg')!.innerHTML).toBe(ref.innerHTML)
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toContain(":host([type='success']) .semantic-icon")
    expect(css).toContain(":host([type='warning']) .semantic-icon")
    expect(css).toContain(":host([type='error']) .semantic-icon")
    expect(css).toContain('var(--oas-color-success)')
    expect(css).toContain('var(--oas-color-warning)')
    expect(css).toContain('var(--oas-color-danger)')
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,6}/) // 无硬编码色值
  })

  it('非法 type 值不渲染图标（回退隐藏）', async () => {
    const el = mount({ visible: '', type: 'danger' })
    await Promise.resolve()
    const icon = rootOf(el).querySelector('[part="semantic-icon"]')!
    expect(icon.hasAttribute('hidden')).toBe(true)
  })

  // —— ok-text / cancel-text ——
  it('ok-text / cancel-text 覆盖内置文案（含 aria-label），移除后回退 locale', async () => {
    const el = mount({ visible: '', 'ok-text': '确认删除', 'cancel-text': '取消吧' })
    await Promise.resolve()
    const okBtn = rootOf(el).querySelector('[part="ok"]')!
    const cancelBtn = rootOf(el).querySelector('[part="cancel"]')!
    expect(okBtn.textContent).toContain('确认删除')
    expect(cancelBtn.textContent).toContain('取消吧')
    expect(okBtn.getAttribute('aria-label')).toBe('确认删除')
    expect(cancelBtn.getAttribute('aria-label')).toBe('取消吧')
    el.removeAttribute('ok-text')
    el.removeAttribute('cancel-text')
    await Promise.resolve()
    expect(okBtn.textContent).toContain('确定')
    expect(cancelBtn.textContent).toContain('取消')
  })

  // —— no-cancel ——
  it('no-cancel 隐藏取消按钮（hidden），焦点陷阱选择器排除隐藏按钮', async () => {
    const el = mount({ visible: '', 'no-cancel': '' })
    await Promise.resolve()
    const cancelBtn = rootOf(el).querySelector<HTMLElement>('[part="cancel"]')!
    expect(cancelBtn.hidden).toBe(true)
    // 焦点陷阱的 focusables 不含隐藏取消按钮：ok（末尾）Tab → close（首个）
    rootOf(el).querySelector<HTMLElement>('[part="ok"]')!.focus()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    expect(rootOf(el).activeElement).toBe(rootOf(el).querySelector('[part="close"]'))
  })

  // —— 打开聚焦目标（focus-ok / no-cancel）——
  it('focus-ok：打开聚焦「确定」按钮（默认聚焦取消）', async () => {
    const el = mount({ visible: '', 'focus-ok': '' })
    await Promise.resolve()
    expect(rootOf(el).activeElement).toBe(rootOf(el).querySelector('[part="ok"]'))
  })

  it('no-cancel（无 focus-ok）时打开回退聚焦「确定」按钮', async () => {
    const el = mount({ visible: '', 'no-cancel': '' })
    await Promise.resolve()
    expect(rootOf(el).activeElement).toBe(rootOf(el).querySelector('[part="ok"]'))
  })

  it('close() 为公开方法：编程关闭移除 visible 并派发 oas-cancel', async () => {
    const el = mount({ visible: '' })
    await Promise.resolve()
    let cancel = 0
    el.addEventListener('oas-cancel', () => cancel++)
    el.close('cancel')
    expect(el.hasAttribute('visible')).toBe(false)
    expect(cancel).toBe(1)
  })

  describe('title 吸收（消除宿主原生 tooltip）', () => {
    it('挂载后宿主不再残留 title 属性，标题照常渲染进标题区', async () => {
      const el = mount({ visible: '', title: '弹窗标题' })
      await Promise.resolve()
      expect(el.hasAttribute('title'), '宿主原生 title 应被吸收移除').toBe(false)
      expect(rootOf(el).querySelector('[part="title"]')!.textContent).toBe('弹窗标题')
    })

    it('吸收触发的二次 update 幂等（标题不丢失，aria-labelledby 指向不受影响）', async () => {
      const el = mount({ visible: '', title: '弹窗标题' })
      await Promise.resolve()
      el.setAttribute('width', '600px') // 触发二次 update
      expect(rootOf(el).querySelector('[part="title"]')!.textContent).toBe('弹窗标题')
      expect(el.hasAttribute('title')).toBe(false)
      expect(rootOf(el).querySelector('[role="dialog"]')!.getAttribute('aria-labelledby')).toBe('oas-modal-title')
    })

    it('运行时改 title 属性：新值吸收渲染，宿主仍无残留', async () => {
      const el = mount({ visible: '', title: '旧标题' })
      await Promise.resolve()
      el.setAttribute('title', '新标题')
      expect(rootOf(el).querySelector('[part="title"]')!.textContent).toBe('新标题')
      expect(el.hasAttribute('title')).toBe(false)
    })

    it('title="" 清空标题（属性在场=宿主意图）', async () => {
      const el = mount({ visible: '', title: '弹窗标题' })
      await Promise.resolve()
      el.setAttribute('title', '')
      expect(rootOf(el).querySelector('[part="title"]')!.textContent).toBe('')
      expect(el.hasAttribute('title')).toBe(false)
    })

    it('水合恢复：快照标题区有文本时恢复缓存，水合后标题不丢失', () => {
      const ref = new OASModal()
      ref.setAttribute('title', '水合标题')
      document.body.appendChild(ref)
      const snap = ref.shadowRoot!.innerHTML
      ref.remove()

      const el = new OASModal()
      el.shadowRoot!.innerHTML = `<meta data-oas-ssr="oas-modal" data-oas-ssr-v="1">${snap}`
      document.body.appendChild(el)
      expect(rootOf(el).querySelector('[part="title"]')!.textContent).toBe('水合标题')
      expect(el.hasAttribute('title')).toBe(false)
      el.remove()
    })
  })

  describe('title 双通道（slot 富内容覆盖属性文本）', () => {
    function mountWithSlot(title: string | null, slotHtml: string): OASModal {
      const el = new OASModal()
      el.setAttribute('visible', '')
      if (title !== null) el.setAttribute('title', title)
      el.innerHTML = `${slotHtml}<p>内容</p>`
      document.body.appendChild(el)
      return el
    }

    it('slot 有内容时覆盖属性文本，aria-labelledby 指向标题区容器（可访问名不丢）', async () => {
      const el = mountWithSlot('属性标题', '<span slot="title">插槽标题</span>')
      await Promise.resolve()
      const slot = rootOf(el).querySelector<HTMLSlotElement>('slot[name="title"]')!
      const fallback = rootOf(el).querySelector<HTMLElement>('.title-text')!
      expect(slot.assignedNodes().length).toBe(1)
      expect(fallback.hidden).toBe(true)
      // 宿主 title 仍被吸收（吸收状态机不变）
      expect(el.hasAttribute('title')).toBe(false)
      // aria-labelledby 继续指向 oas-modal-title（id 保留在 part="title" 容器上，
      // 容器含 slot，插槽内容/属性文本两路径都可访问名解析）
      const dialog = rootOf(el).querySelector('[role="dialog"]')!
      expect(dialog.getAttribute('aria-labelledby')).toBe('oas-modal-title')
      const titleContainer = rootOf(el).querySelector('[part="title"]')!
      expect(titleContainer.id).toBe('oas-modal-title')
    })

    it('仅 slot 无属性：标题区渲染 slot 内容且不隐藏', async () => {
      const el = mountWithSlot(null, '<span slot="title">插槽标题</span>')
      await Promise.resolve()
      const slot = rootOf(el).querySelector<HTMLSlotElement>('slot[name="title"]')!
      const fallback = rootOf(el).querySelector<HTMLElement>('.title-text')!
      expect(slot.assignedNodes().length).toBe(1)
      expect(fallback.hidden).toBe(true)
      expect(el.hasAttribute('title')).toBe(false)
    })

    it('双空（无 title 无 slot）：标题区不渲染文本（兜底为空、不隐藏）', async () => {
      const el = mountWithSlot(null, '')
      await Promise.resolve()
      const fallback = rootOf(el).querySelector<HTMLElement>('.title-text')!
      expect(fallback.hidden).toBe(false)
      expect(fallback.textContent).toBe('')
      expect(el.hasAttribute('title')).toBe(false)
    })

    it('动态移除 slot 内容后回落属性文本', async () => {
      const el = mountWithSlot('属性标题', '<span slot="title">插槽标题</span>')
      const fallback = rootOf(el).querySelector<HTMLElement>('.title-text')!
      expect(fallback.hidden).toBe(true)
      // portal 态下桥接节点位于 portal 宿主内，按文档查询移除（原位/portal 双态同源）
      document.querySelector('span[slot="title"]')!.remove()
      await new Promise((r) => setTimeout(r, 0))
      expect(fallback.hidden).toBe(false)
      expect(fallback.textContent).toBe('属性标题')
    })
  })
})

describe('OASModal 一期能力增强', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  // —— P1 body 滚动锁（多实例嵌套计数 + 滚动条宽度补偿 + 断开兜底解锁）——

  it('P1 打开锁 body 滚动（overflow hidden + padding 补偿），关闭还原', async () => {
    const el = mount({ visible: '' })
    await Promise.resolve()
    expect(document.body.style.overflow).toBe('hidden')
    // 滚动条宽度补偿：happy-dom 的 innerWidth/clientWidth 不可靠，仅断言设置了补偿（非空）；
    // 真实浏览器为 calc(原 padding + 滚动条宽度)，关闭时还原
    expect(document.body.style.paddingRight).not.toBe('')
    el.removeAttribute('visible')
    await Promise.resolve()
    expect(document.body.style.overflow).toBe('')
    expect(document.body.style.paddingRight).toBe('')
  })

  it('P1 多实例嵌套计数：全部关闭才解锁（最后一个解锁才恢复原值）', async () => {
    const a = mount({ visible: '' })
    const b = mount({ visible: '' })
    await Promise.resolve()
    expect(document.body.style.overflow).toBe('hidden')
    a.removeAttribute('visible')
    await Promise.resolve()
    expect(document.body.style.overflow, '仍有一个实例打开，锁不释放').toBe('hidden')
    b.removeAttribute('visible')
    await Promise.resolve()
    expect(document.body.style.overflow).toBe('')
  })

  it('P1 断开连接兜底解锁（未 closed 就被移除时不留残留锁）', async () => {
    const el = mount({ visible: '' })
    await Promise.resolve()
    expect(document.body.style.overflow).toBe('hidden')
    el.remove()
    expect(document.body.style.overflow).toBe('')
  })

  it('P1 no-scroll-lock 跳过滚动锁', async () => {
    const el = mount({ visible: '', 'no-scroll-lock': '' })
    await Promise.resolve()
    expect(document.body.style.overflow).toBe('')
  })

  // —— P2 before-close 拦截（cancelable，detail.source 标明来源）——

  it('P2 oas-before-close preventDefault 拦截关闭：不移除 visible、不派发 oas-close/oas-cancel', async () => {
    const el = mount({ visible: '' })
    await Promise.resolve()
    let close = 0
    let cancel = 0
    el.addEventListener('oas-close', () => close++)
    el.addEventListener('oas-cancel', () => cancel++)
    el.addEventListener('oas-before-close', (e) => {
      expect((e as CustomEvent).detail.source).toBe('cancel')
      e.preventDefault()
    })
    rootOf(el).querySelector<HTMLElement>('[part="cancel"]')!.click()
    expect(el.hasAttribute('visible')).toBe(true)
    expect(close).toBe(0)
    expect(cancel).toBe(0)
  })

  it('P2 before-close 放行（不拦截）时正常关闭；detail.source 携带来源', async () => {
    const el = mount({ visible: '' })
    await Promise.resolve()
    const sources: string[] = []
    el.addEventListener('oas-before-close', (e) => {
      sources.push((e as CustomEvent).detail.source)
    })
    rootOf(el).querySelector<HTMLElement>('[part="close"]')!.click()
    expect(el.hasAttribute('visible')).toBe(false)
    expect(sources).toEqual(['close-btn'])
  })

  // —— P12/A32 关闭来源与取消/关闭区分（oas-close.detail）——

  it('P12 oas-close 携带来源与动作：ok→confirm、取消按钮→cancel、✕/遮罩/Esc→close', async () => {
    const el = mount({ visible: '' })
    await Promise.resolve()
    const records: string[] = []
    el.addEventListener('oas-close', (e) => {
      records.push(`${(e as CustomEvent).detail.source}:${(e as CustomEvent).detail.action}`)
    })
    // ok
    rootOf(el).querySelector<HTMLElement>('[part="ok"]')!.click()
    expect(records).toEqual(['ok:confirm'])
    expect(el.hasAttribute('visible')).toBe(false)
    // 取消按钮
    el.setAttribute('visible', '')
    rootOf(el).querySelector<HTMLElement>('[part="cancel"]')!.click()
    expect(records).toEqual(['ok:confirm', 'cancel:cancel'])
    // ✕
    el.setAttribute('visible', '')
    rootOf(el).querySelector<HTMLElement>('[part="close"]')!.click()
    expect(records).toEqual(['ok:confirm', 'cancel:cancel', 'close-btn:close'])
    // 遮罩
    el.setAttribute('visible', '')
    rootOf(el)
      .querySelector('.mask')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(records).toEqual(['ok:confirm', 'cancel:cancel', 'close-btn:close', 'mask:close'])
    // Esc
    el.setAttribute('visible', '')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(records).toEqual(['ok:confirm', 'cancel:cancel', 'close-btn:close', 'mask:close', 'esc:close'])
  })

  it('A32 取消/关闭兼容：✕/遮罩/Esc 同时派发 oas-cancel（旧语义保留）；取消按钮也派发', async () => {
    const el = mount({ visible: '' })
    await Promise.resolve()
    let cancel = 0
    el.addEventListener('oas-cancel', () => cancel++)
    rootOf(el).querySelector<HTMLElement>('[part="close"]')!.click()
    expect(cancel).toBe(1)
    el.setAttribute('visible', '')
    rootOf(el)
      .querySelector('.mask')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(cancel).toBe(2)
    el.setAttribute('visible', '')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(cancel).toBe(3)
  })

  it('P12 编程 close("programmatic") 派发 oas-close(source=programmatic, action=close)', async () => {
    const el = mount({ visible: '' })
    await Promise.resolve()
    const detail = { source: '', action: '' }
    el.addEventListener('oas-close', (e) => {
      detail.source = (e as CustomEvent).detail.source
      detail.action = (e as CustomEvent).detail.action
    })
    el.close('programmatic')
    expect(el.hasAttribute('visible')).toBe(false)
    expect(detail.source).toBe('programmatic')
    expect(detail.action).toBe('close')
  })

  it('P2 编程关闭绕过 before-close 拦截（handle.close 必须可靠）', async () => {
    const el = mount({ visible: '' })
    await Promise.resolve()
    let beforeClose = 0
    el.addEventListener('oas-before-close', (e) => {
      beforeClose++
      e.preventDefault()
    })
    el.close('programmatic')
    expect(el.hasAttribute('visible')).toBe(false)
    expect(beforeClose).toBe(0)
  })

  // —— P4 三开关：close-on-esc / close-on-mask（no-mask-close 已有）/ ✕ 显隐 ——

  it('P4 no-esc-close 禁用 Esc 关闭（✕/遮罩不受影响）', async () => {
    const el = mount({ visible: '', 'no-esc-close': '' })
    await Promise.resolve()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(el.hasAttribute('visible')).toBe(true)
    rootOf(el).querySelector<HTMLElement>('[part="close"]')!.click()
    expect(el.hasAttribute('visible')).toBe(false)
  })

  it('P4 no-close-btn 隐藏关闭按钮（hidden，且不进入焦点陷阱）', async () => {
    const el = mount({ visible: '', 'no-close-btn': '' })
    await Promise.resolve()
    const close = rootOf(el).querySelector<HTMLElement>('[part="close"]')!
    expect(close.hidden).toBe(true)
    // 打开默认聚焦取消（close 隐藏不参与回退聚焦）
    expect(rootOf(el).activeElement).toBe(rootOf(el).querySelector('[part="cancel"]'))
  })

  it('P4 Esc 仅最上层 modal 响应（多实例嵌套逐层关闭）', async () => {
    const first = mount({ visible: '' })
    const second = mount({ visible: '' })
    await Promise.resolve()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(second.hasAttribute('visible')).toBe(false)
    expect(first.hasAttribute('visible')).toBe(true)
  })

  // —— P5 footer 插槽 ——

  it('P5 slot="footer" 有内容时隐藏内置确定/取消按钮，插槽内容渲染', async () => {
    const el = new OASModal()
    el.setAttribute('visible', '')
    el.innerHTML = '<span slot="footer"><button class="custom">自定义</button></span>'
    document.body.appendChild(el)
    await Promise.resolve()
    const actions = rootOf(el).querySelector<HTMLElement>('[part="footer-actions"]')!
    expect(actions.hidden).toBe(true)
    const slot = rootOf(el).querySelector<HTMLSlotElement>('slot[name="footer"]')!
    expect(slot.assignedNodes().length).toBe(1)
    // 插槽内容实际分配投影（portal 态桥接在宿主 light DOM，原位在组件 light DOM）
    expect(
      slot
        .assignedNodes()
        .map((n) => n.textContent)
        .join(''),
    ).toContain('自定义')
  })

  it('P5 无 footer 插槽内容时内置按钮照常显示', async () => {
    const el = mount({ visible: '' })
    await Promise.resolve()
    expect(rootOf(el).querySelector<HTMLElement>('[part="footer-actions"]')!.hidden).toBe(false)
  })

  // —— P10 destroy-on-close ——

  it('P10 destroy-on-close：关闭动画结束（oas-closed）后清空 light DOM 内容', async () => {
    const el = mount({ visible: '', 'destroy-on-close': '' })
    document.querySelector('p')!.className = 'modal-doc'
    ;(el as unknown as { update: () => void }).update()
    await Promise.resolve()
    expect(document.querySelector('.modal-doc'), '打开态内容已渲染（portal 态桥接在宿主内）').toBeInstanceOf(
      HTMLElement,
    )
    el.removeAttribute('visible')
    expect(document.querySelector('.modal-doc'), '动画未结束前不销毁').toBeInstanceOf(HTMLElement)
    rootOf(el).querySelector('.dialog')!.dispatchEvent(new Event('transitionend'))
    await Promise.resolve()
    expect(el.children.length).toBe(0)
    expect(document.querySelector('.modal-doc')).toBeNull()
  })

  it('P10 未开启 destroy-on-close：关闭动画结束后内容保留（默认不销毁 DOM）', async () => {
    const el = mount({ visible: '' })
    document.querySelector('p')!.className = 'modal-keep'
    ;(el as unknown as { update: () => void }).update()
    await Promise.resolve()
    expect(document.querySelector('.modal-keep')).toBeInstanceOf(HTMLElement)
    el.removeAttribute('visible')
    rootOf(el).querySelector('.dialog')!.dispatchEvent(new Event('transitionend'))
    await Promise.resolve()
    expect(el.children.length).toBe(1)
    expect(el.querySelector('.modal-keep')).toBeInstanceOf(HTMLElement)
  })

  // —— P7 append-to ——

  it('P7 append-to 把 mask/dialog 挂到指定容器 shadow（portal host），portal="off" 下移除属性后回挂组件 shadow', async () => {
    const el = mount({ visible: '', 'append-to': 'body', portal: 'off' })
    await Promise.resolve()
    const portal = document.querySelector('[data-oas-modal-portal]')!
    expect(portal.shadowRoot!.querySelectorAll('.mask').length).toBe(1)
    expect(portal.shadowRoot!.querySelectorAll('.dialog').length).toBe(1)
    expect(el.shadowRoot!.querySelector('.dialog')).toBeNull()
    el.removeAttribute('append-to')
    await Promise.resolve()
    expect(portal.shadowRoot!.querySelector('.dialog')).toBeNull()
    expect(rootOf(el).querySelectorAll('.dialog').length).toBe(1)
  })

  it('P7 append-to 选择器命中自定义容器；无效选择器回退组件 shadow', async () => {
    const host = document.createElement('div')
    host.id = 'modal-host'
    document.body.appendChild(host)
    const el = mount({ visible: '', 'append-to': '#modal-host' })
    await Promise.resolve()
    const portal = host.querySelector('[data-oas-modal-portal]')!
    expect(portal.shadowRoot!.querySelectorAll('.dialog').length).toBe(1)
    el.removeAttribute('append-to')
    await Promise.resolve()
    el.setAttribute('append-to', '#no-such-node')
    await Promise.resolve()
    expect(rootOf(el).querySelectorAll('.dialog').length).toBe(1)
  })

  // —— append-to portal：插槽桥接 + 上下文转发（裸宿主曾丢全部插槽内容 / 断主题与 RTL） ——

  /** append-to portal 场景专用挂载：内容先于连接写入（portal 桥接按连接时子节点全量搬运） */
  function mountPortal(content: string, attrs: Record<string, string> = {}): OASModal {
    const el = new OASModal()
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    el.innerHTML = content
    document.body.appendChild(el)
    return el
  }

  it('append-to=body 打开：portal 内默认插槽与命名插槽内容真实渲染；关闭后宿主子节点顺序逐字节复原', async () => {
    const el = mountPortal(
      `默认<strong>加粗</strong><span slot="title">标题</span><div slot="footer">自定义底栏</div>`,
      {
        visible: '',
        'append-to': 'body',
      },
    )
    await Promise.resolve()
    const portal = document.querySelector('[data-oas-modal-portal]')!
    // 全部 light 子节点桥接进 portal 宿主（含裸文本与命名插槽载体）——裸宿主时代全部 0×0 丢失
    expect(portal.textContent).toContain('默认')
    expect(portal.querySelector('strong')?.textContent).toBe('加粗')
    expect(portal.querySelector('span[slot="title"]')?.textContent).toBe('标题')
    expect(portal.querySelector('div[slot="footer"]')?.textContent).toBe('自定义底栏')
    // slot 分配真实命中：portal shadow 的 slot 元素从宿主 light DOM 投影
    const root = portal.shadowRoot!
    const titleAssigned = root.querySelector<HTMLSlotElement>('slot[name="title"]')!.assignedNodes()
    expect(titleAssigned.map((n) => n.textContent)).toContain('标题')
    expect(
      root
        .querySelector<HTMLSlotElement>('slot[name="footer"]')!
        .assignedNodes()
        .some((n) => n.textContent?.includes('自定义底栏')),
    ).toBe(true)
    expect(
      (root.querySelectorAll('.body slot:not([name])')[0] as HTMLSlotElement)
        .assignedNodes()
        .map((n) => n.textContent)
        .join(''),
    ).toBe('默认加粗')
    // 内置按钮组被 footer 插槽覆盖（footerActions 隐藏）——插槽判定在桥接态仍然生效
    expect(root.querySelector('.footer-actions')!.hasAttribute('hidden')).toBe(true)
    // 关闭：插槽节点按原文档序还原到宿主元素（关闭过渡在 portal 内播完后才回收——同帧拆会打断过渡）
    el.removeAttribute('visible')
    await Promise.resolve()
    expect(document.querySelector('[data-oas-modal-portal]')).toBeInstanceOf(HTMLElement)
    document
      .querySelector('[data-oas-modal-portal]')!
      .shadowRoot!.querySelector('.dialog')!
      .dispatchEvent(new Event('transitionend'))
    await Promise.resolve()
    expect(document.querySelector('[data-oas-modal-portal]')).toBeNull()
    expect(rootOf(el).querySelector('.dialog')).toBeInstanceOf(HTMLElement)
    const seq = [...el.childNodes].map((n) => (n.nodeType === Node.TEXT_NODE ? `#${n.textContent}` : n.nodeName))
    expect(seq).toEqual(['#默认', 'STRONG', 'SPAN', 'DIV'])
  })

  it('append-to + template[slot=footer]：模板节点打开/关闭内容不丢', async () => {
    const el = mountPortal(`<template slot="footer"><span>模板底栏</span></template>`, {
      visible: '',
      'append-to': 'body',
    })
    await Promise.resolve()
    const tpl = document.querySelector('[data-oas-modal-portal]')!.querySelector('template[slot="footer"]')!
    expect((tpl as HTMLTemplateElement).content.querySelector('span')?.textContent).toBe('模板底栏')
    // footer 插槽判定把模板视作真实内容（内置按钮组隐藏）——桥接态判定不失效
    expect(
      document
        .querySelector('[data-oas-modal-portal]')!
        .shadowRoot!.querySelector('.footer-actions')!
        .hasAttribute('hidden'),
    ).toBe(true)
    el.removeAttribute('visible')
    await Promise.resolve()
    expect(document.querySelector('[data-oas-modal-portal]')).toBeInstanceOf(HTMLElement)
    document
      .querySelector('[data-oas-modal-portal]')!
      .shadowRoot!.querySelector('.dialog')!
      .dispatchEvent(new Event('transitionend'))
    await Promise.resolve()
    expect(el.querySelector('template[slot="footer"]')).toBeInstanceOf(HTMLTemplateElement)
  })

  it('append-to portal 上下文转发：宿主局部 RTL / 排版继承 / 主题变量进 portal 宿主（inline 通道）', async () => {
    const el = mountPortal('内容', { visible: '', 'append-to': 'body' })
    el.style.direction = 'rtl'
    el.style.color = 'rgb(200, 30, 30)'
    el.style.setProperty('--oas-color-primary', '#123456')
    document.body.appendChild(el)
    el.setAttribute('visible', '')
    await Promise.resolve()
    const portal = document.querySelector('[data-oas-modal-portal]') as HTMLElement
    // 继承排版上下文（direction/color）不走 var 通道——bare host 时代全部退回浏览器默认
    expect(getComputedStyle(el).direction).toBe('rtl')
    expect(portal.style.direction).toBe('rtl')
    expect(portal.style.color).toBe('rgb(200, 30, 30)')
    // 主题变量：happy-dom 解析不出自定义属性 computed 时允许未污染（真实浏览器必转发）
    const varValue = getComputedStyle(el).getPropertyValue('--oas-color-primary')
    if (varValue) expect(portal.style.getPropertyValue('--oas-color-primary')).toBe('#123456')
  })

  it('append-to portal 状态属性镜像：loading/type 等宿主状态同步到 portal 宿主（:host([loading]) 规则前提）', async () => {
    const el = mountPortal('内容', { visible: '', 'append-to': 'body' })
    await Promise.resolve()
    const portal = document.querySelector('[data-oas-modal-portal]')!
    el.setAttribute('loading', '')
    await Promise.resolve()
    expect(portal.hasAttribute('loading')).toBe(true)
    el.setAttribute('type', 'success')
    await Promise.resolve()
    expect(portal.getAttribute('type')).toBe('success')
    el.removeAttribute('loading')
    await Promise.resolve()
    expect(portal.hasAttribute('loading')).toBe(false)
  })

  it('append-to portal 宿主层级跟随 mask 档位（根层叠上下文竞争），关闭即回收不占档', async () => {
    const el = mountPortal('内容', { visible: '', 'append-to': 'body', 'z-index': '2000' })
    await Promise.resolve()
    const portal = document.querySelector('[data-oas-modal-portal]') as HTMLElement
    const mask = portal.shadowRoot!.querySelector<HTMLElement>('.mask')!
    expect(mask.style.zIndex).toBe('calc(var(--oas-z-index-base, 0) + 2000)')
    expect(portal.style.zIndex).toBe(mask.style.zIndex)
    // 关闭：portal 宿主在关闭动画播完后回收（关闭态档位不进共享层级账本，再开重新挂载）
    el.removeAttribute('visible')
    await Promise.resolve()
    expect(document.querySelector('[data-oas-modal-portal]')).toBeInstanceOf(HTMLElement)
    document
      .querySelector('[data-oas-modal-portal]')!
      .shadowRoot!.querySelector('.dialog')!
      .dispatchEvent(new Event('transitionend'))
    await Promise.resolve()
    expect(document.querySelector('[data-oas-modal-portal]')).toBeNull()
  })

  it('append-to portal：普通 update 不重复做外部层级协调（自抬收窄到打开边沿/栈序，防内部下拉引发自抬）', async () => {
    const el = mountPortal('内容', { visible: '', 'append-to': 'body' })
    await Promise.resolve()
    vi.mocked(getActiveOverlayMaxZ).mockClear()
    // 触发多次 update（属性变化 / 宿主 mutation 回灌）：协调只在打开边沿与栈序变化时进行
    el.setAttribute('ok-text', '自定义确定')
    await Promise.resolve()
    el.setAttribute('cancel-text', '自定义取消')
    await Promise.resolve()
    el.querySelector('strong')?.setAttribute('data-x', '1')
    await Promise.resolve()
    expect(vi.mocked(getActiveOverlayMaxZ).mock.calls.length, '普通 update 期间零次外部协调').toBe(0)
  })

  it('append-to portal 焦点陷阱：no-footer 时隐藏内置按钮不入圈，插槽末项 Tab 回圈首（不漏 body）', async () => {
    const el = mountPortal(`<button id="slot-a">甲</button><button id="slot-b">乙</button>`, {
      visible: '',
      'append-to': 'body',
      'no-footer': '',
    })
    await Promise.resolve()
    const portal = document.querySelector('[data-oas-modal-portal]')!
    const btnB = portal.querySelector('#slot-b') as HTMLElement
    const closeBtn = portal.shadowRoot!.querySelector<HTMLElement>('.close-btn')!
    btnB.focus()
    expect(document.activeElement).toBe(btnB)
    // 焦点在圈末（插槽末项）：Tab 应被陷阱拦截回圈首 ✕；隐藏的内置按钮不得占据圈末位
    btnB.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }))
    expect(
      portal.shadowRoot!.activeElement === closeBtn || document.activeElement !== btnB,
      'Tab 从插槽末项回圈首（焦点陷阱在 portal 态识别插槽内焦点）',
    ).toBe(true)
  })

  it('打开中动态切换 append-to（body→自定义容器）：插槽内容跟随迁移不丢', async () => {
    const holder = document.createElement('div')
    holder.id = 'modal-target'
    document.body.appendChild(holder)
    const el = mountPortal(`<strong>正文</strong><div slot="footer">底栏</div>`, {
      visible: '',
      'append-to': 'body',
    })
    await Promise.resolve()
    expect(document.querySelector('[data-oas-modal-portal]')!.querySelector('strong')?.textContent).toBe('正文')
    el.setAttribute('append-to', '#modal-target')
    await Promise.resolve()
    const portal = holder.querySelector('[data-oas-modal-portal]')!
    expect(portal.querySelector('strong')?.textContent).toBe('正文')
    expect(portal.querySelector('div[slot="footer"]')?.textContent).toBe('底栏')
    // 旧宿主已回收
    expect(document.body.querySelectorAll(':scope > [data-oas-modal-portal]').length).toBe(0)
  })

  it('打开态直接移除 DOM：无孤儿宿主、插槽节点还原宿主、重连后 portal 重建', async () => {
    const el = mountPortal(`<strong>正文</strong><span slot="title">标题</span>`, {
      visible: '',
      'append-to': 'body',
    })
    await Promise.resolve()
    expect(document.querySelector('[data-oas-modal-portal]')).toBeInstanceOf(HTMLElement)
    el.remove()
    await Promise.resolve()
    expect(document.querySelector('[data-oas-modal-portal]')).toBeNull()
    expect(el.querySelector('strong')).toBeInstanceOf(HTMLElement)
    expect(el.querySelector('span[slot="title"]')).toBeInstanceOf(HTMLElement)
    // 重连：visible 属性仍在，portal 重建且插槽重新桥接
    document.body.appendChild(el)
    await Promise.resolve()
    expect(document.querySelector('[data-oas-modal-portal]')!.querySelector('strong')?.textContent).toBe('正文')
  })

  // —— P9 position top ——

  it('P9 position="top" 顶部贴边（CSS top: 0，默认 top: 100px 不受影响）', () => {
    const el = mount({ visible: '' })
    const css = readShadowStyleText(el.shadowRoot!)
    const topRule = /:host\(\[position='top'\]\) \.dialog\s*\{[^}]*\}/.exec(css)?.[0] ?? ''
    expect(topRule).toContain('top: 0')
    // 默认定位规则仍存在
    expect(css).toMatch(/\.dialog\s*\{[^}]*top:\s*100px/)
  })

  // —— P11 遮罩样式变量开口 + blur 可选 ——

  it('P11 遮罩背景走 --oas-modal-mask-bg 变量（回退 overlay token），blur 走变量开口，无硬编码色值', () => {
    const el = mount({ visible: '' })
    const css = readShadowStyleText(el.shadowRoot!)
    const maskRule = /\.mask\s*\{[^}]*\}/.exec(css)?.[0] ?? ''
    expect(maskRule).toContain('var(--oas-modal-mask-bg')
    expect(maskRule).toContain('var(--oas-color-overlay)')
    expect(maskRule).toContain('var(--oas-modal-mask-blur')
    expect(maskRule).not.toMatch(/#[0-9a-fA-F]{3,6}/)
  })

  // —— P13 焦点管理开关 + 焦点陷阱含 light DOM ——

  it('P13 no-focus-trap 关闭焦点陷阱：焦点逃逸不拉回', async () => {
    const el = mount({ visible: '', 'no-focus-trap': '' })
    await Promise.resolve()
    const outside = document.createElement('button')
    document.body.appendChild(outside)
    outside.focus()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    expect(document.activeElement).toBe(outside)
  })

  it('P13 initial-focus 打开聚焦指定元素（light DOM 命中优先于 shadow 回退）', async () => {
    const el = new OASModal()
    el.setAttribute('visible', '')
    el.setAttribute('initial-focus', '#focus-me')
    el.innerHTML = '<input id="focus-me">'
    document.body.appendChild(el)
    await Promise.resolve()
    expect(document.activeElement).toBe(document.querySelector('#focus-me'))
  })

  it('P13 initial-focus 未命中时回退默认聚焦（取消按钮）', async () => {
    const el = mount({ visible: '', 'initial-focus': '#none' })
    await Promise.resolve()
    expect(rootOf(el).activeElement).toBe(rootOf(el).querySelector('[part="cancel"]'))
  })

  it('PB5 焦点陷阱含 slot 分配的 light DOM 输入框：Tab 序包含输入框（末元素循环回首个）', async () => {
    const el = new OASModal()
    el.setAttribute('visible', '')
    el.innerHTML = '<input id="i1">'
    document.body.appendChild(el)
    await Promise.resolve()
    const root = rootOf(el)
    const ok = root.querySelector<HTMLElement>('[part="ok"]')!
    const close = root.querySelector<HTMLElement>('[part="close"]')!
    // ok 是陷阱末元素（输入框在中间）：Tab 循环回 close
    ok.focus()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    expect(root.activeElement).toBe(close)
    // 输入框是中间元素：Tab 不拦截（不打断输入框导航）
    const input = document.querySelector<HTMLElement>('#i1')!
    input.focus()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    expect(document.activeElement).toBe(input)
  })

  // —— P14 aria-describedby ——

  it('P14 description 插槽有内容时 dialog aria-describedby 关联描述容器；清空后移除', async () => {
    const el = new OASModal()
    el.setAttribute('visible', '')
    el.innerHTML = '<p slot="description">辅助说明</p>'
    document.body.appendChild(el)
    await Promise.resolve()
    const dialog = rootOf(el).querySelector('[role="dialog"]')!
    expect(dialog.getAttribute('aria-describedby')).toBe('oas-modal-desc')
    const desc = rootOf(el).querySelector<HTMLElement>('#oas-modal-desc')!
    expect(desc.hidden).toBe(false)
    // 清空插槽 → 移除关联 + 隐藏容器（portal 态桥接节点在宿主内，按文档查询移除双态同源）
    document.querySelector('p[slot="description"]')!.remove()
    await new Promise((r) => setTimeout(r, 0))
    expect(dialog.getAttribute('aria-describedby')).toBeNull()
    expect(desc.hidden).toBe(true)
  })

  it('P14 宿主 aria-describedby 属性透传（优先于插槽）', async () => {
    const el = mount({ visible: '', 'aria-describedby': 'ext-desc' })
    await Promise.resolve()
    const dialog = rootOf(el).querySelector('[role="dialog"]')!
    expect(dialog.getAttribute('aria-describedby')).toBe('ext-desc')
  })

  it('P14 无描述内容时不残留 aria-describedby', async () => {
    const el = mount({ visible: '' })
    await Promise.resolve()
    const dialog = rootOf(el).querySelector('[role="dialog"]')!
    expect(dialog.getAttribute('aria-describedby')).toBeNull()
  })

  // —— P24 role 属性（命令式确认/语义变体用 alertdialog）——

  it('P24 role 属性切换 dialog 语义（alertdialog），缺省保持 dialog', async () => {
    const el = mount({ visible: '', role: 'alertdialog' })
    await Promise.resolve()
    expect(rootOf(el).querySelectorAll('[role="alertdialog"]').length).toBe(1)
    expect(rootOf(el).querySelector('[role="dialog"]')).toBeNull()
  })
})

describe('OASModal 二期能力增强', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function dialogOf(el: OASModal): HTMLElement {
    return rootOf(el).querySelector('.dialog') as HTMLElement
  }

  /** 触发关闭动画结束（happy-dom 无真实过渡，手动派发 transitionend） */
  function endClose(el: OASModal): void {
    dialogOf(el).dispatchEvent(new Event('transitionend'))
  }

  /** 覆写视口尺寸并触发 resize（P19 断点测试） */
  function setViewport(width: number, height: number): void {
    Object.defineProperty(window, 'innerWidth', { value: width, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: height, configurable: true })
    window.dispatchEvent(new Event('resize'))
  }

  // ===== P3 开关动画 + opened/closed =====

  it('P3 打开：mask/dialog 写入 data-open、移除 data-closed（驱动 CSS 过渡），并派发 oas-open', async () => {
    const el = mount()
    let open = 0
    el.addEventListener('oas-open', () => open++)
    el.setAttribute('visible', '')
    await Promise.resolve()
    expect(open).toBe(1)
    expect(rootOf(el).querySelector('.mask')!.hasAttribute('data-open')).toBe(true)
    expect(dialogOf(el).hasAttribute('data-open')).toBe(true)
    expect(dialogOf(el).getAttribute('data-closed')).toBeNull()
  })

  it('P3 打开动画走 transform/opacity（CSS 含过渡），prefers-reduced-motion 关闭过渡', () => {
    const el = mount()
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toContain('transform')
    expect(css).toContain('opacity')
    expect(css).toContain('prefers-reduced-motion')
  })

  it('P3 动画结束（transitionend）后派发 oas-opened', () => {
    const el = mount({ visible: '' })
    let opened = 0
    el.addEventListener('oas-opened', () => opened++)
    expect(opened).toBe(0)
    endClose(el)
    expect(opened).toBe(1)
  })

  it('P3 visibility 的 0s 离散 transitionend 不提前触发 opened（等 transform/opacity 结束）', () => {
    const el = mount({ visible: '' })
    let opened = 0
    el.addEventListener('oas-opened', () => opened++)
    const vis = new Event('transitionend')
    Object.defineProperty(vis, 'propertyName', { value: 'visibility' })
    dialogOf(el).dispatchEvent(vis)
    expect(opened).toBe(0)
    endClose(el)
    expect(opened).toBe(1)
  })

  it('P3 关闭：移除 data-open + 加 data-closed，动画结束派发 oas-closed（事件在关闭开始时派发）', async () => {
    const el = mount({ visible: '' })
    await Promise.resolve()
    const closeDetail: { source: string } = { source: '' }
    let closed = 0
    el.addEventListener('oas-close', (e) => {
      closeDetail.source = (e as CustomEvent<{ source: string }>).detail.source
    })
    el.addEventListener('oas-closed', () => closed++)
    rootOf(el).querySelector<HTMLElement>('[part="cancel"]')!.click()
    expect(closeDetail.source).toBe('cancel')
    expect(el.hasAttribute('visible')).toBe(false)
    expect(dialogOf(el).getAttribute('data-open')).toBeNull()
    expect(dialogOf(el).hasAttribute('data-closed')).toBe(true)
    expect(closed).toBe(0)
    endClose(el)
    expect(closed).toBe(1)
  })

  it('P3 关闭动画结束前 opened/closing 语义：closing 期间再移除不重复走关闭边沿', async () => {
    const el = mount({ visible: '' })
    await Promise.resolve()
    expect(el.opened).toBe(true)
    expect(el.closing).toBe(false)
    rootOf(el).querySelector<HTMLElement>('[part="cancel"]')!.click()
    expect(el.opened).toBe(false)
    expect(el.closing).toBe(true)
    // closing 期间 removeAttribute 幂等（不重复解锁/派发）
    let close = 0
    el.addEventListener('oas-close', () => close++)
    el.removeAttribute('visible')
    expect(close).toBe(0)
    endClose(el)
    expect(el.closing).toBe(false)
  })

  it('P3 transition="none"：无过渡声明，动画结束事件同步完成（无 timer 依赖）', () => {
    const el = mount()
    let opened = 0
    let closed = 0
    el.addEventListener('oas-opened', () => opened++)
    el.addEventListener('oas-closed', () => closed++)
    el.setAttribute('transition', 'none')
    el.setAttribute('visible', '')
    // 打开瞬间 opened 已同步派发（无过渡可播）
    expect(opened).toBe(1)
    el.removeAttribute('visible')
    expect(closed).toBe(1)
    expect(dialogOf(el).getAttribute('data-open')).toBeNull()
  })

  it('P3 transition="fade"：data-closed 不写 transform（仅透明度淡入淡出）', () => {
    const el = mount({ visible: '', transition: 'fade' })
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toMatch(/:host\(\[transition='fade'\]\)[^{]*data-closed[^{]*\{[^}]*transform:\s*none/)
  })

  it('P3 命令式销毁时序：关闭后等 oas-closed 才卸载（本层由命令式 API 驱动）', async () => {
    const el = mount({ visible: '' })
    await Promise.resolve()
    el.addEventListener('oas-closed', () => el.remove())
    el.removeAttribute('visible')
    expect(el.isConnected).toBe(true)
    endClose(el)
    expect(el.isConnected).toBe(false)
  })

  // —— M-1：关闭动画中途 remove() 再重连（无 visible），closing 必须复位——否则命令式
  //    dispose（isNeverOpenedOrClosed 判定 closing）永久等待永不到来的 oas-closed ——

  it('关闭动画中途断开再重连：closing 复位、命令式销毁判定恢复（M-1）', async () => {
    const el = mount({ visible: '' })
    await Promise.resolve()
    el.removeAttribute('visible') // 关闭动画开始（closing=true）
    expect(el.closing).toBe(true)
    el.remove() // 动画中途直接拔除
    await new Promise((r) => setTimeout(r, 0))
    document.body.appendChild(el) // 重连（无 visible）
    await Promise.resolve()
    expect(el.closing, '断连复位 wasOpen：重连后 closing=false（dispose 不再永久等待）').toBe(false)
    // 命令式销毁判定（isNeverOpenedOrClosed 同口径）恢复「已完全关闭」→ dispose 可直接移除
    expect(!el.hasAttribute('visible') && !el.opened && !el.closing, '命令式销毁判定恢复').toBe(true)
    // 动画机制仍健康：重开 → 关闭 → oas-closed 正常派发
    const closed = new Promise<void>((resolve) => el.addEventListener('oas-closed', () => resolve(), { once: true }))
    el.setAttribute('visible', '')
    await Promise.resolve()
    el.removeAttribute('visible')
    dialogOf(el).dispatchEvent(new Event('transitionend'))
    await closed
    expect(el.closing, '重开再关后 closing 复位（动画链路无残留）').toBe(false)
  })

  // ===== P22 点击位置动画原点 =====

  it('P22 打开瞬间记录指针位置：transform-origin 走 CSS 变量指向点击点', () => {
    const el = mount()
    document.dispatchEvent(pointer('pointerdown', 700, 400))
    el.setAttribute('visible', '')
    const dialog = dialogOf(el)
    expect(dialog.style.getPropertyValue('--oas-modal-origin-x')).toBe('700px')
    expect(dialog.style.getPropertyValue('--oas-modal-origin-y')).toBe('400px')
  })

  it('P22 无近期指针记录（如键盘打开）时回退居中（CSS 变量清空）', () => {
    const el = mount()
    // 无 pointerdown（时间戳久远）：变量未写入，CSS 回退 center
    el.setAttribute('visible', '')
    const dialog = dialogOf(el)
    expect(dialog.style.getPropertyValue('--oas-modal-origin-x')).toBe('')
  })

  // ===== P8 no-mask 非模态 =====

  it('P8 no-mask：遮罩隐藏 + 焦点陷阱关闭（打开不聚焦、Tab 不拉回）', async () => {
    const outside = document.createElement('button')
    document.body.appendChild(outside)
    outside.focus()
    const el = mount({ visible: '', 'no-mask': '' })
    await Promise.resolve()
    const mask = rootOf(el).querySelector<HTMLElement>('.mask')!
    expect(mask.hidden).toBe(true)
    // 打开不抢焦点（非模态）
    expect(document.activeElement).toBe(outside)
    // Tab 逃逸不拉回
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    expect(document.activeElement).toBe(outside)
  })

  it('P8 无 no-mask 时遮罩照常显示、打开聚焦（回归对照）', async () => {
    const el = mount({ visible: '' })
    await Promise.resolve()
    expect(rootOf(el).querySelector<HTMLElement>('.mask')!.hidden).toBe(false)
    expect(rootOf(el).activeElement).toBe(rootOf(el).querySelector('[part="cancel"]'))
  })

  it('P8 no-mask 下关闭 / Esc 关闭语义保持（由 no-esc-close 另行关闭 Esc）', async () => {
    const el = mount({ visible: '', 'no-mask': '' })
    await Promise.resolve()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(el.hasAttribute('visible')).toBe(false)
  })

  // ===== P16 拖拽钳制在视口内 =====

  it('P16 拖拽钳制：超出视口右边/下边时坐标被夹回视口内（默认开启）', () => {
    const el = mount({ visible: '', draggable: '' })
    const dialog = dialogOf(el)
    const vw = window.innerWidth
    const vh = window.innerHeight
    const spy = vi.spyOn(dialog, 'getBoundingClientRect').mockReturnValue({
      left: 252,
      top: 100,
      width: 520,
      height: 260,
      right: 772,
      bottom: 360,
      x: 252,
      y: 100,
      toJSON: () => ({}),
    } as DOMRect)
    // 钳制读布局宽高（offsetWidth/offsetHeight，不含 transform，防开场动画中低估）：
    // happy-dom 无布局返回 0，这里按 mock 的 520×260 补齐
    Object.defineProperty(dialog, 'offsetWidth', { configurable: true, value: 520 })
    Object.defineProperty(dialog, 'offsetHeight', { configurable: true, value: 260 })
    // 起手于 (0,0)，拖到视口外右下
    rootOf(el)
      .querySelector('.header')!
      .dispatchEvent(pointer('pointerdown', 0, 0))
    document.dispatchEvent(pointer('pointermove', vw + 5000, vh + 5000))
    expect(dialog.style.left).toBe(`${vw - 520}px`)
    expect(dialog.style.top).toBe(`${vh - 260}px`)
    // 拖到视口外左上：夹回 0
    document.dispatchEvent(pointer('pointermove', -5000, -5000))
    expect(dialog.style.left).toBe('0px')
    expect(dialog.style.top).toBe('0px')
    document.dispatchEvent(pointer('pointerup', -5000, -5000))
    spy.mockRestore()
  })

  // ===== P18 声明式 trigger =====

  it('P18 trigger 绑定元素点击打开（只 setAttribute visible，不触碰受控模型）', async () => {
    const btn = document.createElement('button')
    btn.id = 'modal-trigger-a'
    document.body.appendChild(btn)
    const el = mount({ trigger: 'modal-trigger-a' })
    await Promise.resolve()
    expect(el.hasAttribute('visible')).toBe(false)
    btn.click()
    expect(el.hasAttribute('visible')).toBe(true)
    // 已打开时再次点击不重复副作用（保持打开）
    btn.click()
    expect(el.hasAttribute('visible')).toBe(true)
  })

  it('P18 trigger 目标不存在时不抛错、不绑定', () => {
    const el = mount({ trigger: 'no-such-id' })
    expect(() => el.setAttribute('visible', '')).not.toThrow()
  })

  // ===== P19 fullscreen-breakpoint + size 预设 =====

  it('P19 size 预设：sm/lg 映射宽度（width 显式优先，非法值回退主题默认）', async () => {
    const a = mount({ visible: '', size: 'sm' })
    const b = mount({ visible: '', size: 'lg' })
    const c = mount({ visible: '', size: 'xl', width: '640px' })
    const d = mount({ visible: '', size: 'bogus' })
    await Promise.resolve()
    expect(dialogOf(a).style.width).toBe('400px')
    expect(dialogOf(b).style.width).toBe('720px')
    expect(dialogOf(c).style.width).toBe('640px') // width 优先
    expect(dialogOf(d).style.width).toBe('') // 非法 size 回退主题默认
  })

  it('P19 fullscreen-breakpoint：视口窄于阈值自动全屏，宽于阈值恢复', async () => {
    const origW = window.innerWidth
    const origH = window.innerHeight
    try {
      setViewport(1280, 800)
      const el = mount({ visible: '', 'fullscreen-breakpoint': '900', width: '640px' })
      await Promise.resolve()
      expect(dialogOf(el).getAttribute('data-fullscreen')).toBeNull()
      // 收窄视口 → 自动全屏（标记 data-fullscreen + 清除内联宽度）
      setViewport(800, 600)
      expect(dialogOf(el).hasAttribute('data-fullscreen')).toBe(true)
      expect(dialogOf(el).style.width).toBe('')
      // 拉宽视口 → 恢复常规（宽度回到显式 width）
      setViewport(1280, 800)
      expect(dialogOf(el).getAttribute('data-fullscreen')).toBeNull()
      expect(dialogOf(el).style.width).toBe('640px')
    } finally {
      setViewport(origW, origH)
    }
  })

  // ===== P21 confirm-on-enter =====

  it('P21 confirm-on-enter：弹窗内无文本输入控件时 Enter 触发确定', async () => {
    const el = mount({ visible: '', 'confirm-on-enter': '', 'no-cancel': '' })
    await Promise.resolve()
    let ok = 0
    el.addEventListener('oas-ok', () => ok++)
    // 焦点落在非交互区域（tabindex=-1 的 div）
    const spot = document.createElement('div')
    spot.tabIndex = -1
    el.appendChild(spot)
    ;(el as unknown as { update: () => void }).update()
    spot.focus()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(ok).toBe(1)
    expect(el.hasAttribute('visible')).toBe(false)
  })

  it('P21 缺省（无 confirm-on-enter）时 Enter 不触发确定', async () => {
    const el = mount({ visible: '' })
    await Promise.resolve()
    let ok = 0
    el.addEventListener('oas-ok', () => ok++)
    const spot = document.createElement('div')
    spot.tabIndex = -1
    el.appendChild(spot)
    spot.focus()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(ok).toBe(0)
    expect(el.hasAttribute('visible')).toBe(true)
  })

  it('P21 弹窗内有文本输入控件（input）时 Enter 不触发确定（不打断输入流程）', async () => {
    const el = mount({ visible: '', 'confirm-on-enter': '', 'no-cancel': '' })
    await Promise.resolve()
    const input = document.createElement('input')
    el.appendChild(input)
    ;(el as unknown as { update: () => void }).update()
    input.focus()
    let ok = 0
    el.addEventListener('oas-ok', () => ok++)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(ok).toBe(0)
    expect(el.hasAttribute('visible')).toBe(true)
  })

  it('P21 焦点在原生按钮上时 Enter 不重复触发（交还按钮原生激活）', async () => {
    const el = mount({ visible: '', 'confirm-on-enter': '', 'no-cancel': '' })
    await Promise.resolve()
    const okBtn = rootOf(el).querySelector<HTMLElement>('[part="ok"]')!
    okBtn.focus()
    let ok = 0
    el.addEventListener('oas-ok', () => ok++)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(ok).toBe(0)
  })

  // ===== P23 shake 防误关反馈 =====

  it('P23 before-close 被拦截时对话框 shake 反馈（class 加后移除，可重播）', async () => {
    const el = mount({ visible: '' })
    await Promise.resolve()
    el.addEventListener('oas-before-close', (e) => e.preventDefault())
    const dialog = dialogOf(el)
    rootOf(el).querySelector<HTMLElement>('[part="close"]')!.click()
    expect(el.hasAttribute('visible')).toBe(true)
    expect(dialog.classList.contains('oas-shake')).toBe(true)
    await new Promise((r) => setTimeout(r, 400))
    expect(dialog.classList.contains('oas-shake')).toBe(false)
  })

  it('P23 shake keyframes 只走 transform（性能纪律），无硬编码色值', () => {
    const el = mount({ visible: '' })
    const css = readShadowStyleText(el.shadowRoot!)
    const kf = /@keyframes\s+oas-modal-shake[\s\S]*?\}/.exec(css)?.[0] ?? ''
    expect(kf).toMatch(/transform:\s*translateX/)
    expect(css).toContain('.dialog.oas-shake')
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,6}/)
  })

  // ===== P27 close-icon 插槽 =====

  it('P27 slot="close-icon" 覆盖默认 ✕（插槽内容渲染进关闭按钮）', async () => {
    const el = mount({ visible: '' })
    const icon = document.createElement('span')
    icon.setAttribute('slot', 'close-icon')
    icon.textContent = '关闭'
    el.appendChild(icon)
    // portal 态下开态新增的 light 子节点经 update → bridgeSlots 补桥接进宿主
    ;(el as unknown as { update: () => void }).update()
    await Promise.resolve()
    const slot = rootOf(el).querySelector<HTMLSlotElement>('slot[name="close-icon"]')!
    const assigned = slot.assignedNodes()
    expect(assigned.length).toBe(1)
    // 插槽分配内容即自定义关闭图标（shadow textContent 不扁平化，断言分配到 light DOM 节点）
    expect(assigned[0]!.textContent).toContain('关闭')
    // 关闭按钮本体仍可点
    expect(rootOf(el).querySelector<HTMLElement>('[part="close"]')!.hidden).toBe(false)
  })

  it('P27 无 close-icon 插槽内容时回退默认 ✕ 字符', async () => {
    const el = mount({ visible: '' })
    await Promise.resolve()
    const closeBtn = rootOf(el).querySelector<HTMLElement>('[part="close"]')!
    expect(closeBtn.textContent).toContain('✕')
  })
})

// ===== 根事件委托可达（React 等 document 级委托宿主；曾因 dialog stopPropagation 收不到） =====

describe('OASModal 对话框点击冒泡与关闭回写契约', () => {
  it('点击对话框 shadow 内区域：document 委托收到原生 click 且不误关', () => {
    const el = mount({ visible: '' })
    let docClicks = 0
    const onDoc = (): void => {
      docClicks++
    }
    document.addEventListener('click', onDoc)
    try {
      // 命中对话框 body 空白（非任何关闭入口）——模拟 React 根委托收 dialog 内点击
      rootOf(el)
        .querySelector<HTMLElement>('.body')!
        .dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    } finally {
      document.removeEventListener('click', onDoc)
    }
    expect(docClicks, 'dialog 内点击必须冒泡到 document（根事件委托可达）').toBe(1)
    expect(el.hasAttribute('visible'), '对话框内点击不得误触发遮罩关闭').toBe(true)
  })

  it('点击对话框内 ✕：document 委托收到，关闭路径照常（source=close-btn）', () => {
    const el = mount({ visible: '' })
    let docClicks = 0
    let source = ''
    const onDoc = (): void => {
      docClicks++
    }
    el.addEventListener('oas-close', (e) => {
      source = (e as CustomEvent).detail.source
    })
    document.addEventListener('click', onDoc)
    try {
      rootOf(el)
        .querySelector<HTMLElement>('[part="close"]')!
        .dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    } finally {
      document.removeEventListener('click', onDoc)
    }
    expect(docClicks).toBe(1)
    expect(source).toBe('close-btn')
    expect(el.hasAttribute('visible')).toBe(false)
  })

  it('关闭路径回写 visible attribute（四入口逐路径契约锁）', () => {
    const paths: Array<[string, (el: OASModal) => void]> = [
      [
        '遮罩点击',
        (el) =>
          rootOf(el)
            .querySelector('.mask')!
            .dispatchEvent(new MouseEvent('click', { bubbles: true })),
      ],
      ['✕ 按钮', (el) => rootOf(el).querySelector<HTMLElement>('[part="close"]')!.click()],
      ['Esc', () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))],
      ['编程 close()', (el) => el.close('programmatic')],
    ]
    for (const [name, act] of paths) {
      const el = mount({ visible: '' })
      let closeCount = 0
      el.addEventListener('oas-close', () => closeCount++)
      act(el)
      expect(el.hasAttribute('visible'), `${name} 后 visible 应被组件回写移除`).toBe(false)
      expect(closeCount).toBe(1)
      el.remove()
    }
  })
})

function pointer(type: string, clientX: number, clientY = 0): Event {
  const Ctor = (globalThis as Record<string, unknown>).PointerEvent as typeof PointerEvent | undefined
  if (typeof Ctor === 'function') {
    return new Ctor(type, { bubbles: true, clientX, clientY })
  }
  return new MouseEvent(type, { bubbles: true, clientX, clientY })
}

describe('OASModal z-index（层级覆盖，PRD P1-15）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function maskOf(el: OASModal): HTMLElement {
    return rootOf(el).querySelector('.mask')!
  }

  function dialogOf(el: OASModal): HTMLElement {
    return rootOf(el).querySelector('.dialog')!
  }

  it('z-index 进 observedAttributes', () => {
    expect(OASModal.observedAttributes).toContain('z-index')
  })

  it('z-index 缺省走 modal 档位 token（mask/dialog 内联镜像 CSS 规则，dialog 恒高 1）', () => {
    const el = mount({ visible: '' })
    expect(maskOf(el).style.zIndex).toBe('calc(var(--oas-z-index-base, 0) + var(--oas-z-modal, 1050))')
    expect(dialogOf(el).style.zIndex).toBe('calc(var(--oas-z-index-base, 0) + var(--oas-z-modal, 1050) + 1)')
  })

  it('z-index 属性显式覆盖档位（叠加在 --oas-z-index-base 之上，与 config-provider 起始值共存）', () => {
    const el = mount({ visible: '', 'z-index': '2000' })
    expect(maskOf(el).style.zIndex).toBe('calc(var(--oas-z-index-base, 0) + 2000)')
    expect(dialogOf(el).style.zIndex).toBe('calc(var(--oas-z-index-base, 0) + 2000 + 1)')
  })

  it('z-index 非法值回落 modal 档位 token', () => {
    const el = mount({ visible: '', 'z-index': 'abc' })
    expect(maskOf(el).style.zIndex).toBe('calc(var(--oas-z-index-base, 0) + var(--oas-z-modal, 1050))')
    expect(dialogOf(el).style.zIndex).toBe('calc(var(--oas-z-index-base, 0) + var(--oas-z-modal, 1050) + 1)')
  })

  it('z-index 动态切换/移除：即时重算，移除后回退档位', () => {
    const el = mount({ visible: '' })
    el.setAttribute('z-index', '3000')
    expect(maskOf(el).style.zIndex).toBe('calc(var(--oas-z-index-base, 0) + 3000)')
    el.removeAttribute('z-index')
    expect(maskOf(el).style.zIndex).toBe('calc(var(--oas-z-index-base, 0) + var(--oas-z-modal, 1050))')
    expect(dialogOf(el).style.zIndex).toBe('calc(var(--oas-z-index-base, 0) + var(--oas-z-modal, 1050) + 1)')
  })

  // —— 打开序栈深（多 modal 同开 z 递增；对齐 drawer 栈管理同构）——

  it('多 modal 同开：后开者按打开序栈深递增（mask/dialog 各占一档不撞车）', () => {
    const a = mount({ visible: '' })
    const b = mount({ visible: '' })
    expect(maskOf(a).style.zIndex).toBe('calc(var(--oas-z-index-base, 0) + var(--oas-z-modal, 1050))')
    expect(dialogOf(a).style.zIndex).toBe('calc(var(--oas-z-index-base, 0) + var(--oas-z-modal, 1050) + 1)')
    expect(maskOf(b).style.zIndex).toBe('calc(var(--oas-z-index-base, 0) + var(--oas-z-modal, 1050) + 2)')
    expect(dialogOf(b).style.zIndex).toBe('calc(var(--oas-z-index-base, 0) + var(--oas-z-modal, 1050) + 3)')
  })

  it('栈顶 modal 关闭后，下层 modal 保持默认档位（栈深回落）', () => {
    const a = mount({ visible: '' })
    const b = mount({ visible: '' })
    b.removeAttribute('visible')
    expect(maskOf(a).style.zIndex).toBe('calc(var(--oas-z-index-base, 0) + var(--oas-z-modal, 1050))')
    expect(maskOf(b).style.zIndex).toBe('calc(var(--oas-z-index-base, 0) + var(--oas-z-modal, 1050))')
  })

  it('中间层关闭：上层栈深回落（level 随打开序收紧）', () => {
    const a = mount({ visible: '' })
    const b = mount({ visible: '' })
    const c = mount({ visible: '' })
    b.removeAttribute('visible')
    expect(maskOf(c).style.zIndex).toBe('calc(var(--oas-z-index-base, 0) + var(--oas-z-modal, 1050) + 2)')
    expect(dialogOf(c).style.zIndex).toBe('calc(var(--oas-z-index-base, 0) + var(--oas-z-modal, 1050) + 3)')
    expect(a.hasAttribute('visible')).toBe(true)
  })

  it('打开态断开连接：出栈后新开 modal 从 level 0 起算（无幽灵栈深）', () => {
    const a = mount({ visible: '' })
    a.remove()
    const b = mount({ visible: '' })
    expect(maskOf(b).style.zIndex).toBe('calc(var(--oas-z-index-base, 0) + var(--oas-z-modal, 1050))')
  })

  it('显式 z-index="0"：level>0 不叠加栈深偏移（0 是合法显式值非缺省，层级语义使用方自管）', () => {
    const a = mount({ visible: '' })
    const b = mount({ visible: '', 'z-index': '0' })
    // b 是 level 1：显式 0 与显式 2000 同语义——不叠加 level*2 / level*2+1 栈深偏移
    expect(maskOf(b).style.zIndex).toBe('calc(var(--oas-z-index-base, 0) + 0)')
    expect(dialogOf(b).style.zIndex).toBe('calc(var(--oas-z-index-base, 0) + 0 + 1)')
    expect(a.hasAttribute('visible')).toBe(true)
  })

  it('Esc 按打开序关栈顶：DOM 序与打开序不一致时仍关后开者（旧 DOM 序判定误关先开者）', async () => {
    const a = new OASModal()
    const b = new OASModal()
    a.innerHTML = '<p>内容</p>'
    b.innerHTML = '<p>内容</p>'
    // DOM 序 a 在前、b 在后；打开序先 b 后 a——栈顶（最后打开）是 a
    document.body.append(a, b)
    b.setAttribute('visible', '')
    await Promise.resolve()
    a.setAttribute('visible', '')
    await Promise.resolve()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(a.hasAttribute('visible'), 'Esc 关后开者（栈顶）').toBe(false)
    expect(b.hasAttribute('visible'), '先开者保持打开').toBe(true)
  })
})

describe('OASModal maximizable（标题栏最大化/还原，PRD）', () => {
  function maxBtnOf(el: OASModal): HTMLButtonElement {
    return rootOf(el).querySelector<HTMLButtonElement>('[part="maximize"]')!
  }

  /** i18n key 收录前的组件侧英文兜底（与实现同一判定），收录后跟随 locale */
  function expectedLabel(maximized: boolean): string {
    const key = maximized ? 'modal.restore' : 'modal.maximize'
    // 新 key 尚未进 i18n 的 LocaleKey 词表：放宽签名调用（组件侧 this.t(key: string) 同样按串查）
    const label = (t as (k: string) => string)(key)
    return label === key ? (maximized ? 'Restore' : 'Maximize') : label
  }

  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('maximizable 进 observedAttributes；默认隐藏最大化按钮，开启后显示且位于 ✕ 之前', () => {
    const el = mount({ visible: '' })
    expect(OASModal.observedAttributes).toContain('maximizable')
    expect(maxBtnOf(el).hidden).toBe(true)
    el.setAttribute('maximizable', '')
    const btn = maxBtnOf(el)
    expect(btn.hidden).toBe(false)
    const close = rootOf(el).querySelector('[part="close"]')!
    expect(btn.compareDocumentPosition(close) & Node.DOCUMENT_POSITION_FOLLOWING, '最大化按钮应在 ✕ 之前').toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
  })

  it('点击最大化：data-fullscreen 标记 + width 内联清除 + oas-maximize(maximized=true)；再点还原', () => {
    const el = mount({ visible: '', maximizable: '', width: '640px' })
    const dialog = rootOf(el).querySelector<HTMLElement>('.dialog')!
    const btn = maxBtnOf(el)
    let detail: unknown
    el.addEventListener('oas-maximize', (e: Event) => (detail = (e as CustomEvent).detail))
    btn.click()
    expect(dialog.hasAttribute('data-fullscreen'), '最大化等同 fullscreen 语义').toBe(true)
    expect(dialog.style.width, '最大化下内联宽度清除').toBe('')
    expect(detail).toEqual({ maximized: true })
    expect(btn.getAttribute('aria-label')).toBe(expectedLabel(true))
    btn.click()
    expect(dialog.getAttribute('data-fullscreen')).toBeNull()
    expect(dialog.style.width, '还原后宽度恢复').toBe('640px')
    expect(detail).toEqual({ maximized: false })
    expect(btn.getAttribute('aria-label')).toBe(expectedLabel(false))
  })

  it('最大化等同 fullscreen 语义：draggable 失效，还原后恢复', () => {
    const el = mount({ visible: '', maximizable: '', draggable: '' })
    const dialog = rootOf(el).querySelector<HTMLElement>('.dialog')!
    maxBtnOf(el).click()
    rootOf(el)
      .querySelector('.header')!
      .dispatchEvent(pointer('pointerdown', 0, 0))
    document.dispatchEvent(pointer('pointermove', 100, 50))
    expect(el.hasAttribute('dragging'), '最大化下拖拽失效').toBe(false)
    expect(dialog.style.left).toBe('')
    document.dispatchEvent(pointer('pointerup', 100, 50))
    maxBtnOf(el).click()
    rootOf(el)
      .querySelector('.header')!
      .dispatchEvent(pointer('pointerdown', 0, 0))
    document.dispatchEvent(pointer('pointermove', 100, 50))
    expect(el.hasAttribute('dragging'), '还原后拖拽恢复').toBe(true)
    document.dispatchEvent(pointer('pointerup', 100, 50))
  })

  it('fullscreen 属性与 maximizable 同设：最大化按钮隐藏（宿主已强制全屏）；移除 fullscreen 后恢复', () => {
    const el = mount({ visible: '', maximizable: '', fullscreen: '' })
    expect(maxBtnOf(el).hidden).toBe(true)
    el.removeAttribute('fullscreen')
    expect(maxBtnOf(el).hidden).toBe(false)
  })

  it('从最大化按钮上按下不启动拖拽', () => {
    const el = mount({ visible: '', maximizable: '', draggable: '' })
    maxBtnOf(el).dispatchEvent(pointer('pointerdown', 0, 0))
    document.dispatchEvent(pointer('pointermove', 100, 50))
    expect(el.hasAttribute('dragging')).toBe(false)
    document.dispatchEvent(pointer('pointerup', 100, 50))
  })

  it('maximizable 移除时若处于最大化：静默还原（不残留无按钮的全屏态）', () => {
    const el = mount({ visible: '', maximizable: '' })
    const dialog = rootOf(el).querySelector<HTMLElement>('.dialog')!
    maxBtnOf(el).click()
    expect(dialog.hasAttribute('data-fullscreen')).toBe(true)
    el.removeAttribute('maximizable')
    expect(maxBtnOf(el).hidden).toBe(true)
    expect(dialog.getAttribute('data-fullscreen'), '移除 maximizable 应退出最大化').toBeNull()
  })

  it('max-btn focus-visible 走 --oas-focus-ring（全库聚焦环一致）', () => {
    const el = mount({ visible: '', maximizable: '' })
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toMatch(/\.max-btn:focus-visible\s*\{[^}]*box-shadow:\s*var\(--oas-focus-ring\)/)
  })
})

describe('OASModal media 插槽与 sticky-footer（三期）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function mediaOf(el: OASModal): HTMLElement {
    return rootOf(el).querySelector<HTMLElement>('[part="media"]')!
  }

  // ===== slot="media" 媒体区 =====

  it('media 无内容时媒体区隐藏（不占位），有内容时显示且 slot 分配', async () => {
    const el = mount({ visible: '' })
    await Promise.resolve()
    const media = mediaOf(el)
    const slot = rootOf(el).querySelector<HTMLSlotElement>('slot[name="media"]')!
    expect(media.hidden, '无内容隐藏（不占位）').toBe(true)
    // 注入媒体内容 → 显示并分配到媒体 slot
    const img = document.createElement('img')
    img.setAttribute('slot', 'media')
    img.src = 'thumb.png'
    el.appendChild(img)
    ;(el as unknown as { update: () => void }).update()
    await new Promise((r) => setTimeout(r, 0))
    expect(media.hidden, '有内容显示').toBe(false)
    expect(slot.assignedNodes()).toContain(img)
  })

  it('media 内容移除后媒体区重新隐藏（slotchange 增量同步）', async () => {
    const el = mount({ visible: '' })
    const img = document.createElement('img')
    img.setAttribute('slot', 'media')
    el.appendChild(img)
    ;(el as unknown as { update: () => void }).update()
    await new Promise((r) => setTimeout(r, 0))
    expect(mediaOf(el).hidden).toBe(false)
    // portal 态下桥接节点位于 portal 宿主内，按文档查询移除（原位/portal 双态同源）
    document.querySelector('img[slot="media"]')!.remove()
    await new Promise((r) => setTimeout(r, 0))
    expect(mediaOf(el).hidden).toBe(true)
  })

  it('media 媒体区样式走 token、无硬编码色值，且对插槽媒体做不溢出约束', () => {
    const el = mount({ visible: '' })
    const css = readShadowStyleText(el.shadowRoot!)
    const mediaRule = /\.media\s*\{[^}]*\}/.exec(css)?.[0] ?? ''
    expect(mediaRule).toContain('var(--oas-space-3)')
    expect(css).toContain('.media[hidden]')
    expect(css).toContain('::slotted')
    // 媒体内容默认不溢出正文宽度
    expect(css).toMatch(/\.media\s+::slotted\([^)]*\)[^{]*\{[^}]*max-width:\s*100%/)
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,6}/)
  })

  // ===== sticky-footer 页脚吸底 =====

  it('sticky-footer 进 observedAttributes，缺省时 base .body 无 max-height（默认非破坏）', () => {
    const el = mount({ visible: '' })
    expect(OASModal.observedAttributes).toContain('sticky-footer')
    const css = readShadowStyleText(el.shadowRoot!)
    // 剔除注释（注释解释性文本可能含 "max-height" 字样，非声明）
    const clean = css.replace(/\/\*[\s\S]*?\*\//g, '')
    const base = /\.body\s*\{[^}]*\}/.exec(clean)?.[0] ?? ''
    expect(base, '默认 body 不受限高（不设属性行为不变）').not.toContain('max-height')
  })

  it('sticky-footer CSS：仅开启时约束 body 高度（走 --oas-modal-body-max-height 变量），全屏态豁免', () => {
    const el = mount({ visible: '', 'sticky-footer': '' })
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toMatch(
      /:host\(\[sticky-footer\]\)\s+\.dialog:not\(\[data-fullscreen\]\)\s+\.body\s*\{[^}]*max-height:\s*var\(--oas-modal-body-max-height/,
    )
    expect(css).toContain('var(--oas-modal-body-max-height, 60vh)')
  })

  it('sticky-footer 下对话框仍为纵向 flex、body 可滚、footer 常驻（页脚吸底结构成立）', async () => {
    const el = mount({ visible: '', 'sticky-footer': '' })
    await Promise.resolve()
    const dialog = rootOf(el).querySelector<HTMLElement>('[part="dialog"]')!
    const body = rootOf(el).querySelector<HTMLElement>('[part="body"]')!
    expect(getComputedStyle(dialog).display).toBe('flex')
    expect(getComputedStyle(dialog).flexDirection).toBe('column')
    expect(getComputedStyle(body).overflowY).toBe('auto')
    // footer 是 body 的后续兄弟节点（flex 列布局下自然吸底，不随正文滚走）
    const footer = rootOf(el).querySelector<HTMLElement>('[part="footer"]')!
    expect(body.compareDocumentPosition(footer) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
  })

  it('sticky-footer 动态增删：属性往返不残留（CSS 由 host 属性门控，移除即回默认布局）', () => {
    const el = mount({ visible: '' })
    el.setAttribute('sticky-footer', '')
    expect(el.hasAttribute('sticky-footer')).toBe(true)
    el.removeAttribute('sticky-footer')
    expect(el.hasAttribute('sticky-footer')).toBe(false)
  })
})

// ===== 跨组件浮层栈（modal × drawer 共享 Esc 层栈 + 统一 body 滚动锁） =====

describe('浮层栈：modal × drawer 交叉', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    document.body.removeAttribute('style')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    document.body.removeAttribute('style')
  })

  function mountDrawer(attrs: Record<string, string> = {}): OASDrawer {
    const el = new OASDrawer()
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    document.body.appendChild(el)
    return el
  }

  function esc(): void {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
  }

  it('同开时一次 Esc 只关一层（modal 层级高于 drawer，先关 modal）', () => {
    const modal = mount({ visible: '' })
    const drawer = mountDrawer({ visible: '' })
    esc()
    expect(modal.hasAttribute('visible'), 'modal 与抽屉固定层级：modal 在上，Esc 先关 modal').toBe(false)
    expect(drawer.hasAttribute('visible')).toBe(true)
    esc()
    expect(drawer.hasAttribute('visible')).toBe(false)
  })

  it('modal 后开时 Esc 只关 modal，不穿透关闭下层抽屉', () => {
    const drawer = mountDrawer({ visible: '' })
    const modal = mount({ visible: '' })
    esc()
    expect(modal.hasAttribute('visible')).toBe(false)
    expect(drawer.hasAttribute('visible'), 'modal 在上时 Esc 不穿透').toBe(true)
    esc()
    expect(drawer.hasAttribute('visible')).toBe(false)
  })

  it('交叉滚动锁不再互抵消：先关 modal 后 body 仍锁定，drawer 关闭才解锁', () => {
    const modal = mount({ visible: '' })
    const drawer = mountDrawer({ visible: '' })
    expect(document.body.style.overflow).toBe('hidden')
    modal.removeAttribute('visible')
    expect(document.body.style.overflow, 'drawer 仍打开时不得解锁').toBe('hidden')
    drawer.removeAttribute('visible')
    drawerRootOf(drawer).querySelector('[part="panel"]')!.dispatchEvent(new Event('transitionend'))
    expect(document.body.style.overflow).toBe('')
  })

  it('交叉滚动锁恢复宿主 inline 原值（不被置空）', () => {
    document.body.style.overflow = 'scroll'
    const modal = mount({ visible: '' })
    const drawer = mountDrawer({ visible: '' })
    modal.removeAttribute('visible')
    drawer.removeAttribute('visible')
    drawerRootOf(drawer).querySelector('[part="panel"]')!.dispatchEvent(new Event('transitionend'))
    expect(document.body.style.overflow).toBe('scroll')
  })

  it('焦点返回：从不可聚焦的自定义元素宿主打开时，还原到其 shadow 内首个可聚焦控件', async () => {
    // oas-button 这类宿主：无 tabindex、未开 delegatesFocus——宿主自身 focus() 是 no-op，
    // 还原逻辑必须退化到 shadow 内首个可聚焦控件，否则关闭后焦点丢到 body
    class TestOpener extends HTMLElement {
      constructor() {
        super()
        this.attachShadow({ mode: 'open' }).innerHTML = '<button type="button">open</button>'
      }
    }
    if (!customElements.get('oas-test-opener')) customElements.define('oas-test-opener', TestOpener)
    const opener = document.createElement('oas-test-opener')
    document.body.appendChild(opener)
    const innerBtn = opener.shadowRoot!.querySelector('button')!
    innerBtn.focus()
    // happy-dom 把 shadow 焦点重定向为宿主：document.activeElement = 宿主
    expect(document.activeElement).toBe(opener)

    const el = mount({ visible: '' })
    await Promise.resolve()
    // 打开时 previousFocus 记录的是宿主（document.activeElement）
    rootOf(el).querySelector<HTMLElement>('.close-btn')!.click()
    await Promise.resolve()
    expect(el.hasAttribute('visible')).toBe(false)
    expect(document.activeElement, '焦点应经 shadow 内控件回到宿主').toBe(opener)
  })

  it('焦点返回：宿主 shadow 内首个按钮隐藏时，跳过它落到下一个可见控件（嵌套对话框实发）', async () => {
    // modal 的 .max-btn 默认 hidden——fallback 若不做可见性判断会聚焦隐藏按钮（no-op）掉 body
    class TestOpener2 extends HTMLElement {
      constructor() {
        super()
        this.attachShadow({ mode: 'open' }).innerHTML =
          '<button type="button" hidden>hidden-max</button><button type="button" id="visible-btn">open</button>'
      }
    }
    if (!customElements.get('oas-test-opener2')) customElements.define('oas-test-opener2', TestOpener2)
    const opener = document.createElement('oas-test-opener2')
    document.body.appendChild(opener)
    opener.shadowRoot!.querySelector<HTMLElement>('#visible-btn')!.focus()
    expect(document.activeElement).toBe(opener)

    const el = mount({ visible: '' })
    await Promise.resolve()
    rootOf(el).querySelector<HTMLElement>('.close-btn')!.click()
    await Promise.resolve()
    // 应跳过 hidden 按钮，落到可见按钮（焦点回宿主，而不是掉 body）
    expect(document.activeElement, '隐藏按钮被跳过，焦点回宿主').toBe(opener)
  })

  it('焦点返回：宿主本身可聚焦时直接还原（不走 shadow 退化）', async () => {
    const opener = document.createElement('button')
    opener.textContent = 'open'
    document.body.appendChild(opener)
    opener.focus()
    expect(document.activeElement).toBe(opener)

    const el = mount({ visible: '' })
    await Promise.resolve()
    rootOf(el).querySelector<HTMLElement>('.close-btn')!.click()
    await Promise.resolve()
    expect(document.activeElement).toBe(opener)
  })

  it('焦点归还守卫：仍有其它可见模态时关闭下层，焦点留在上层不被抢回（对齐 drawer 守卫①）', async () => {
    // 上层模态开在场 → 编程关掉下层：裸 restoreFocus 会把焦点从上层抢回下层打开前的
    // 触发元素（review 同族，drawer 已修，modal 补齐）；上层模态的焦点陷阱应接管
    const lowerTrigger = document.createElement('button')
    lowerTrigger.textContent = 'lower opener'
    document.body.appendChild(lowerTrigger)
    lowerTrigger.focus()

    const lower = mount({ visible: '' })
    await Promise.resolve()
    const upper = mount({ visible: '' })
    await Promise.resolve()
    expect(document.activeElement, '焦点在最上层模态交互宿主').toBe(hostOrSelf(upper))

    lower.removeAttribute('visible')
    await Promise.resolve()
    expect(lower.hasAttribute('visible')).toBe(false)
    expect(upper.hasAttribute('visible')).toBe(true)
    // 焦点必须仍在最上层模态（happy-dom 将 shadow 焦点重定向为宿主：portal 宿主或组件元素）
    expect(document.activeElement, '下层关闭后焦点不被抢回，留在上层模态').toBe(hostOrSelf(upper))
    lowerTrigger.remove()
  })

  // —— 断连 modal 不劫持浮层栈（M-3）：已渲染但断连的元素被设 visible 时只同步开态
  //    标记，不入栈/不持滚动锁/不压 Esc 层/不抢焦——否则幽灵栈顶会吞掉文档内 modal 的 Esc ——
  it('断连 modal 设 visible 不劫持 Esc：remove 后设 visible，文档内可见 modal 一次 Esc 正常关闭', () => {
    const keeper = mount({ visible: '' })
    const ghost = new OASModal()
    ghost.innerHTML = '<p>幽灵</p>'
    document.body.appendChild(ghost)
    ghost.remove() // 曾连接渲染，之后断连（不再挂回）
    ghost.setAttribute('visible', '') // 断连态设 visible：不得入栈/压 Esc 层
    esc()
    expect(keeper.hasAttribute('visible'), '一次 Esc 关掉文档内可见 modal（不被断连幽灵劫持）').toBe(false)
    expect(ghost.hasAttribute('visible'), '断连幽灵不响应 Esc（不在浮层栈）').toBe(true)
  })

  it('断连 modal 重新挂回：补走完整打开路径（入栈置顶响应 Esc）且 oas-open 只派发一次', () => {
    const ghost = new OASModal()
    ghost.innerHTML = '<p>幽灵</p>'
    const opens: Event[] = []
    const onOpen = (e: Event): void => {
      if (e.target === ghost) opens.push(e)
    }
    document.addEventListener('oas-open', onOpen)
    try {
      document.body.appendChild(ghost)
      ghost.remove()
      ghost.setAttribute('visible', '') // 断连态：降级只同步标记，不派发 open
      document.body.appendChild(ghost) // 重连：补走完整 startOpen
      expect(opens.length, 'oas-open 全周期恰好一次（断连降级不派发，重连补派）').toBe(1)
      esc()
      expect(ghost.hasAttribute('visible'), '重连后正常入栈置顶：Esc 一次关闭').toBe(false)
    } finally {
      document.removeEventListener('oas-open', onOpen)
    }
  })

  // —— inert-background：模态背景 inert 屏蔽（浮层宿主表面适配 ②）——

  it('模态打开沿祖先链屏蔽背景兄弟子树：modal 路径豁免、关闭还原', () => {
    const bg = document.createElement('div')
    bg.id = 'inert-bg'
    document.body.appendChild(bg)
    const el = mount({ visible: '' })
    expect(bg.hasAttribute('inert'), '打开即屏蔽背景').toBe(true)
    expect(hostOrSelf(el).hasAttribute('inert'), '交互面（组件或 portal 宿主）不屏蔽').toBe(false)
    expect(document.body.hasAttribute('inert'), '防自锁：body 不设 inert').toBe(false)
    el.removeAttribute('visible')
    expect(bg.hasAttribute('inert'), '关闭还原背景').toBe(false)
  })

  it('no-mask 非模态不屏蔽背景（交互留在页面其余部分）', () => {
    const bg = document.createElement('div')
    document.body.appendChild(bg)
    const el = mount({ visible: '', 'no-mask': '' })
    expect(bg.hasAttribute('inert'), '非模态不屏蔽').toBe(false)
    el.remove()
  })

  it('inert-background="off" 不屏蔽；开态动态切 off 即时还原、切回 on 重施加', () => {
    const bg = document.createElement('div')
    document.body.appendChild(bg)
    const el = mount({ visible: '', 'inert-background': 'off' })
    expect(bg.hasAttribute('inert'), 'off 回退不屏蔽').toBe(false)
    el.removeAttribute('inert-background')
    expect(bg.hasAttribute('inert'), '切回缺省 on 重施加').toBe(true)
    el.setAttribute('inert-background', 'off')
    expect(bg.hasAttribute('inert'), '开态动态切 off 即时还原').toBe(false)
    el.remove()
  })

  it('append-to=body portal 打开：portal 宿主豁免（交互面）、背景屏蔽', async () => {
    const bg = document.createElement('div')
    document.body.appendChild(bg)
    const el = mount({ visible: '', 'append-to': 'body' })
    await Promise.resolve()
    const hosts = document.querySelectorAll('.oas-portal-modal')
    expect(hosts.length, 'portal 宿主落位 body（恰好一个）').toBe(1)
    const host = hosts[0] as HTMLElement
    expect(host.hasAttribute('data-oas-modal-portal'), '宿主带 portal 标记属性').toBe(true)
    expect(bg.hasAttribute('inert'), '背景屏蔽').toBe(true)
    expect(host.hasAttribute('inert'), '宿主不屏蔽').toBe(false)
    el.removeAttribute('visible')
    expect(bg.hasAttribute('inert'), '关闭还原').toBe(false)
  })

  it('嵌套模态：内层打开时外层（下层模态）被屏蔽，内层关闭外层恢复', () => {
    const bg = document.createElement('div')
    document.body.appendChild(bg)
    const outer = mount({ visible: '' })
    expect(bg.hasAttribute('inert')).toBe(true)
    expect(hostOrSelf(outer).hasAttribute('inert'), '外层为栈顶时交互面豁免').toBe(false)
    const inner = mount({ visible: '' })
    expect(hostOrSelf(outer).hasAttribute('inert'), '下层模态交互面被栈顶屏蔽').toBe(true)
    expect(bg.hasAttribute('inert'), '背景保持屏蔽').toBe(true)
    inner.removeAttribute('visible')
    expect(hostOrSelf(outer).hasAttribute('inert'), '栈顶关闭后外层恢复可交互').toBe(false)
    outer.removeAttribute('visible')
    expect(bg.hasAttribute('inert'), '全部关闭还原').toBe(false)
  })

  it('打开态带插槽直接 remove()：断连微任务后背景无残留 inert', async () => {
    const bg = document.createElement('div')
    document.body.appendChild(bg)
    const el = mount({ visible: '' })
    expect(bg.hasAttribute('inert')).toBe(true)
    el.remove()
    // destroyPortal 还原插槽 → slotchange → update 重入（微任务）：断连门控必须防 inert 复活
    await Promise.resolve()
    await Promise.resolve()
    expect(bg.hasAttribute('inert'), '断连微任务无残留').toBe(false)
  })

  it('下层 modal 热切 append-to 不抢栈顶：B 保持交互、A 新宿主被屏蔽、关 B 回退豁免 A', async () => {
    const alt = document.createElement('div')
    alt.id = 'inert-alt'
    document.body.appendChild(alt)
    const hostOf = (owner: HTMLElement): HTMLElement =>
      [...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === owner,
      )!
    const a = mount({ visible: '', 'append-to': 'body' })
    await Promise.resolve()
    const b = mount({ visible: '', 'append-to': 'body' })
    await Promise.resolve()
    expect(hostOf(b).hasAttribute('inert'), '前置：B 为栈顶豁免').toBe(false)
    expect(hostOf(a).hasAttribute('inert'), '前置：A 宿主被 B 屏蔽').toBe(true)

    // A 热切 append-to：拆旧会话并在 alt 容器内新建宿主，仅刷新豁免根
    a.setAttribute('append-to', '#inert-alt')
    await Promise.resolve()
    const hostA = hostOf(a)
    expect(hostA.parentElement, 'A 新宿主落入 alt 容器').toBe(alt)
    expect(hostOf(b).hasAttribute('inert'), 'A 热切 append-to 后 B 仍为栈顶可交互').toBe(false)
    expect(hostA.closest('[inert]'), 'A 新宿主仍被栈顶 B 屏蔽').toBe(alt)
    expect(alt.hasAttribute('inert'), 'alt 容器被栈顶 B 屏蔽').toBe(true)

    b.removeAttribute('visible')
    expect(hostA.hasAttribute('inert'), '关 B 后 A 新宿主恢复可交互').toBe(false)
    expect(hostA.closest('[inert]'), '关 B 后 A 新宿主脱离屏蔽').toBeNull()
    expect(alt.hasAttribute('inert'), '关 B 后 alt 容器还原').toBe(false)
    a.removeAttribute('visible')
  })

  it('STYLE 末尾带 @media print 隐藏（原位未 portal 的打印语义）', () => {
    const el = mount()
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toContain('@media print')
    expect(css).toContain('display: none !important')
    el.remove()
  })

  describe('visualViewport 可视带适配', () => {
    const savedVv = Object.getOwnPropertyDescriptor(window, 'visualViewport')
    const savedW = Object.getOwnPropertyDescriptor(window, 'innerWidth')
    const savedH = Object.getOwnPropertyDescriptor(window, 'innerHeight')

    function setLayoutSize(width: number, height: number): void {
      Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: width })
      Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: height })
    }

    afterEach(() => {
      if (savedVv) Object.defineProperty(window, 'visualViewport', savedVv)
      else delete (window as { visualViewport?: VisualViewport }).visualViewport
      if (savedW) Object.defineProperty(window, 'innerWidth', savedW)
      if (savedH) Object.defineProperty(window, 'innerHeight', savedH)
      vi.restoreAllMocks()
    })

    function installVv(init: { width: number; height: number; offsetLeft?: number; offsetTop?: number }) {
      const listeners = new Map<string, Set<EventListener>>()
      const vv = {
        width: init.width,
        height: init.height,
        offsetLeft: init.offsetLeft ?? 0,
        offsetTop: init.offsetTop ?? 0,
        scale: 1,
        addEventListener: vi.fn((type: string, fn: EventListener) => {
          if (!listeners.has(type)) listeners.set(type, new Set())
          listeners.get(type)!.add(fn)
        }),
        removeEventListener: vi.fn((type: string, fn: EventListener) => {
          listeners.get(type)?.delete(fn)
        }),
      }
      Object.defineProperty(window, 'visualViewport', { configurable: true, value: vv })
      return {
        vv,
        set(patch: Partial<{ width: number; height: number; offsetLeft: number; offsetTop: number }>) {
          Object.assign(vv, patch)
        },
        fire(type: 'resize' | 'scroll') {
          for (const fn of [...(listeners.get(type) ?? [])]) fn(new Event(type))
        },
        count(): number {
          let total = 0
          for (const set of listeners.values()) total += set.size
          return total
        },
      }
    }

    function nextFrame(): Promise<void> {
      return new Promise((resolve) => requestAnimationFrame(() => resolve()))
    }

    function mockDialogBox(dialog: HTMLElement, width: number, height: number): void {
      Object.defineProperty(dialog, 'offsetWidth', { configurable: true, value: width })
      Object.defineProperty(dialog, 'offsetHeight', { configurable: true, value: height })
      dialog.getBoundingClientRect = () => {
        const parsedLeft = Number.parseFloat(dialog.style.left)
        const parsedTop = Number.parseFloat(dialog.style.top)
        const left = Number.isFinite(parsedLeft) ? parsedLeft : 140
        const top = Number.isFinite(parsedTop) ? parsedTop : 100
        return {
          x: left,
          y: top,
          top,
          left,
          width,
          height,
          right: left + width,
          bottom: top + height,
          toJSON: () => ({}),
        } as DOMRect
      }
    }

    it('offsetTop=120、height=380：默认 dialog 夹取进 [120, 500]；恢复正常清零；关闭清零且监听成对摘除', async () => {
      setLayoutSize(800, 700)
      const stub = installVv({ width: 800, height: 380, offsetTop: 120 })
      const el = mount({ title: '键盘适配' })
      const dialog = rootOf(el).querySelector<HTMLElement>('[part="dialog"]')!
      mockDialogBox(dialog, 520, 300)
      el.setAttribute('visible', '')

      expect(stub.count(), '打开订阅 resize + scroll').toBe(2)
      expect(dialog.style.top, '默认 top:100px 被推至可视带顶 + 8').toBe('128px')
      expect(dialog.style.maxHeight, 'max-height 收紧为 min(630, 500-8-128)').toBe('364px')
      expect(dialog.style.maxWidth).toBe('784px')

      stub.set({ offsetTop: 0, height: 700 })
      stub.fire('scroll')
      await nextFrame()
      expect(dialog.style.top, '可视带恢复后 top 清零').toBe('')
      expect(dialog.style.maxHeight, '可视带恢复后 max-height 清零').toBe('')
      expect(dialog.style.maxWidth, '可视带恢复后 max-width 清零').toBe('')

      stub.set({ offsetTop: 120, height: 380 })
      stub.fire('resize')
      await nextFrame()
      expect(dialog.style.top).toBe('128px')
      el.removeAttribute('visible')
      expect(stub.count(), '关闭边沿摘除全部 vv 监听').toBe(0)
      expect(dialog.style.top, '关闭动画期间保留夹取内联防跳变').toBe('128px')
      dialog.dispatchEvent(new Event('transitionend'))
      expect(dialog.style.top, '关闭动画结束后 top 无残留').toBe('')
      expect(dialog.style.maxHeight, '关闭动画结束后 max-height 无残留').toBe('')
      expect(dialog.style.maxWidth, '关闭动画结束后 max-width 无残留').toBe('')
    })

    it('centered 在可视带内居中（含 offsetLeft）；fullscreen 铺满可视带', () => {
      setLayoutSize(800, 700)
      const stub = installVv({ width: 720, height: 380, offsetLeft: 40, offsetTop: 120 })
      const centered = mount({ title: '居中', centered: '' })
      const cDialog = rootOf(centered).querySelector<HTMLElement>('[part="dialog"]')!
      mockDialogBox(cDialog, 400, 200)
      centered.setAttribute('visible', '')
      // CSS margin:auto 可视带内居中契约：top=bandTop(120)、bottom=innerHeight-bandBottom(200)、
      // maxHeight=min(630, 380-16)=364、上下 margin 保持 CSS auto（真实像素居中由 e2e 断言）
      expect(cDialog.style.top).toBe('120px')
      expect(cDialog.style.bottom).toBe('200px')
      expect(cDialog.style.maxHeight).toBe('364px')
      expect(cDialog.style.marginTop).toBe('')
      // left = 40 + max(8, (720-400)/2) = 200
      expect(cDialog.style.left).toBe('200px')
      centered.removeAttribute('visible')
      cDialog.dispatchEvent(new Event('transitionend'))
      expect(cDialog.style.top).toBe('')
      expect(cDialog.style.bottom).toBe('')
      expect(cDialog.style.marginTop).toBe('')
      expect(cDialog.style.left).toBe('')

      const fs = mount({ title: '全屏', fullscreen: '' })
      const fDialog = rootOf(fs).querySelector<HTMLElement>('[part="dialog"]')!
      mockDialogBox(fDialog, 720, 380)
      fs.setAttribute('visible', '')
      expect(fDialog.style.top).toBe('120px')
      expect(fDialog.style.left).toBe('40px')
      expect(fDialog.style.height).toBe('380px')
      expect(fDialog.style.width).toBe('720px')
      expect(fDialog.style.maxHeight).toBe('380px')
      fs.removeAttribute('visible')
      fDialog.dispatchEvent(new Event('transitionend'))
      expect(fDialog.style.top).toBe('')
      expect(fDialog.style.height).toBe('')
      expect(fDialog.style.width).toBe('')
      expect(stub.count()).toBe(0)
    })

    it('全屏 modal 压缩态关闭：关闭动画期间保留 (40,120,720,380) 夹取几何不跳位，动画结束后清零', () => {
      setLayoutSize(800, 700)
      const stub = installVv({ width: 720, height: 380, offsetLeft: 40, offsetTop: 120 })
      const el = mount({ fullscreen: '' })
      const dialog = rootOf(el).querySelector<HTMLElement>('[part="dialog"]')!
      mockDialogBox(dialog, 720, 380)
      el.setAttribute('visible', '')
      const fitted = '40px|120px|720px|380px'
      expect([dialog.style.left, dialog.style.top, dialog.style.width, dialog.style.height].join('|')).toBe(fitted)

      el.removeAttribute('visible')
      expect(stub.count()).toBe(0)
      expect(
        [dialog.style.left, dialog.style.top, dialog.style.width, dialog.style.height].join('|'),
        '关闭动画期间保留全屏夹取几何，不跳回 (0,0)',
      ).toBe(fitted)
      dialog.dispatchEvent(new Event('transitionend'))
      expect([dialog.style.left, dialog.style.top, dialog.style.width, dialog.style.height].join('|')).toBe('|||')
      el.remove()
    })

    it('压缩态退出 fullscreen 后 height 内联清除（含恢复 vv 后退出与重开无残留）', async () => {
      setLayoutSize(800, 700)
      const stub = installVv({ width: 800, height: 380, offsetTop: 120 })
      const el = mount({ fullscreen: '' })
      const dialog = rootOf(el).querySelector<HTMLElement>('[part="dialog"]')!
      mockDialogBox(dialog, 800, 380)
      el.setAttribute('visible', '')
      expect(dialog.style.height).toBe('380px')

      el.removeAttribute('fullscreen')
      expect(dialog.style.height, '压缩态退出 fullscreen 即清 height').toBe('')
      expect(dialog.style.top).toBe('128px')

      el.setAttribute('fullscreen', '')
      expect(dialog.style.height).toBe('380px')
      stub.set({ offsetTop: 0, height: 700 })
      el.removeAttribute('fullscreen')
      await nextFrame()
      expect(dialog.style.height, '恢复 vv 且退出 fullscreen 后 height 无残留').toBe('')
      expect(dialog.style.top).toBe('')

      el.removeAttribute('visible')
      dialog.dispatchEvent(new Event('transitionend'))
      el.setAttribute('visible', '')
      expect(dialog.style.height, '重开非全屏无 height 残留').toBe('')
      el.remove()
    })

    it('经典滚动条口径：vv.width 等于 documentElement.clientWidth（小于 innerWidth）时不写夹取内联', () => {
      setLayoutSize(800, 700)
      Object.defineProperty(document.documentElement, 'clientWidth', { configurable: true, value: 785 })
      Object.defineProperty(document.documentElement, 'clientHeight', { configurable: true, value: 700 })
      try {
        const stub = installVv({ width: 785, height: 700, offsetTop: 0 })
        const el = mount({ position: 'top', 'no-scroll-lock': '' })
        const dialog = rootOf(el).querySelector<HTMLElement>('[part="dialog"]')!
        mockDialogBox(dialog, 520, 300)
        el.setAttribute('visible', '')
        expect(stub.count()).toBe(2)
        expect(dialog.style.top).toBe('')
        expect(dialog.style.maxHeight).toBe('')
        expect(dialog.style.maxWidth).toBe('')
        expect(dialog.style.left).toBe('')
        el.remove()
      } finally {
        delete (document.documentElement as { clientWidth?: number }).clientWidth
        delete (document.documentElement as { clientHeight?: number }).clientHeight
      }
    })

    it('压缩态拖拽标题栏：落点两轴夹在可视带 [offset+8, bandEnd-8] 内', () => {
      setLayoutSize(800, 700)
      installVv({ width: 720, height: 380, offsetLeft: 40, offsetTop: 120 })
      const el = mount({ draggable: '', width: '320px' })
      const dialog = rootOf(el).querySelector<HTMLElement>('[part="dialog"]')!
      const header = rootOf(el).querySelector<HTMLElement>('.header')!
      mockDialogBox(dialog, 320, 200)
      el.setAttribute('visible', '')
      header.dispatchEvent(new PointerEvent('pointerdown', { clientX: 200, clientY: 150, button: 0, bubbles: true }))
      document.dispatchEvent(new PointerEvent('pointermove', { clientX: 500, clientY: 450, bubbles: true }))
      document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }))
      // availRight=752, w=320 → maxX=432；availBottom=492, h=200 → maxY=292
      expect(dialog.style.left).toBe('432px')
      expect(dialog.style.top).toBe('292px')
      el.remove()
    })

    it('窄可视带（vv.width=300）写 minWidth=0 防横向溢出，恢复后清除', async () => {
      setLayoutSize(800, 700)
      const stub = installVv({ width: 300, height: 380, offsetLeft: 0, offsetTop: 120 })
      const el = mount({})
      const dialog = rootOf(el).querySelector<HTMLElement>('[part="dialog"]')!
      mockDialogBox(dialog, 284, 200)
      el.setAttribute('visible', '')
      expect(dialog.style.minWidth).toBe('0px')
      expect(dialog.style.maxWidth).toBe('284px')
      stub.set({ width: 800, height: 700, offsetTop: 0 })
      stub.fire('resize')
      await nextFrame()
      expect(dialog.style.minWidth).toBe('')
      el.remove()
    })

    it('centered 拖拽后在压缩态两轴均按拖拽落点夹取（不跳回带中心）', () => {
      setLayoutSize(800, 700)
      const stub = installVv({ width: 800, height: 700, offsetTop: 0 })
      const el = mount({ centered: '', draggable: '' })
      const dialog = rootOf(el).querySelector<HTMLElement>('[part="dialog"]')!
      const header = rootOf(el).querySelector<HTMLElement>('.header')!
      mockDialogBox(dialog, 400, 200)
      el.setAttribute('visible', '')
      header.dispatchEvent(new PointerEvent('pointerdown', { clientX: 240, clientY: 130, button: 0, bubbles: true }))
      document.dispatchEvent(new PointerEvent('pointermove', { clientX: 120, clientY: 60, bubbles: true }))
      document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }))
      expect(dialog.style.left).toBe('20px')
      expect(dialog.style.top).toBe('30px')

      stub.set({ width: 720, height: 380, offsetLeft: 40, offsetTop: 120 })
      stub.fire('scroll')
      return nextFrame().then(() => {
        expect(dialog.style.left, '横向按拖拽落点夹到 48 而非带中心').toBe('48px')
        expect(dialog.style.top, '纵向按拖拽落点夹到 128').toBe('128px')
        el.remove()
      })
    })

    it('动态推起（scroll/resize rAF 节流）后贴合新可视带；既有 width 与拖拽位置在恢复后保留', async () => {
      setLayoutSize(800, 700)
      const stub = installVv({ width: 800, height: 700, offsetTop: 0 })
      const el = mount({ title: '拖拽', width: '600px', draggable: '' })
      const dialog = rootOf(el).querySelector<HTMLElement>('[part="dialog"]')!
      const header = rootOf(el).querySelector<HTMLElement>('.header')!
      mockDialogBox(dialog, 600, 300)
      el.setAttribute('visible', '')
      expect(dialog.style.width).toBe('600px')
      expect(stub.count()).toBe(2)

      // 拖拽到 left=120, top=140
      header.dispatchEvent(new PointerEvent('pointerdown', { clientX: 400, clientY: 120, button: 0, bubbles: true }))
      document.dispatchEvent(new PointerEvent('pointermove', { clientX: 380, clientY: 160, bubbles: true }))
      document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }))
      expect(dialog.style.left).toBe('120px')
      expect(dialog.style.top).toBe('140px')

      // 键盘推起 [200, 500]：top 被夹到 208，width 不被改写
      stub.set({ offsetTop: 200, height: 300 })
      stub.fire('scroll')
      stub.fire('resize')
      await nextFrame()
      expect(dialog.style.top).toBe('208px')
      expect(dialog.style.maxHeight).toBe('284px')
      expect(dialog.style.width).toBe('600px')

      // 键盘收起：恢复用户拖拽位置与声明宽度，夹取属性清零
      stub.set({ offsetTop: 0, height: 700 })
      stub.fire('scroll')
      await nextFrame()
      expect(dialog.style.top).toBe('140px')
      expect(dialog.style.left).toBe('120px')
      expect(dialog.style.width).toBe('600px')
      expect(dialog.style.maxHeight).toBe('')
      expect(dialog.style.maxWidth).toBe('')
      el.remove()
      expect(stub.count()).toBe(0)
    })

    it('无 visualViewport 不订阅不写内联；断连取消挂起 rAF 并摘除监听', async () => {
      setLayoutSize(800, 700)
      delete (window as { visualViewport?: VisualViewport }).visualViewport
      const plain = mount({ visible: '' })
      const plainDialog = rootOf(plain).querySelector<HTMLElement>('[part="dialog"]')!
      expect(plainDialog.style.top).toBe('')
      expect(plainDialog.style.maxHeight).toBe('')
      plain.remove()

      const stub = installVv({ width: 800, height: 380, offsetTop: 120 })
      const el = mount({ visible: '' })
      const cancelSpy = vi.spyOn(window, 'cancelAnimationFrame')
      stub.fire('scroll')
      el.remove()
      expect(stub.count()).toBe(0)
      expect(cancelSpy).toHaveBeenCalled()
      await nextFrame()
      const dialog = rootOf(el).querySelector<HTMLElement>('[part="dialog"]')!
      expect(dialog.style.top).toBe('')
    })
  })
})

describe('OASModal 动画监听治理（快速开关 / 清理累积）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function dialogOf(el: OASModal): HTMLElement {
    return rootOf(el).querySelector('.dialog') as HTMLElement
  }

  function cleanupFnsLength(el: OASModal): number {
    return (el as unknown as { cleanupFns: unknown[] }).cleanupFns.length
  }

  it('快速连续开关（不等动画结束）：transitionend 监听净增 ≤ 1，旧定时器及时清理', () => {
    const el = mount()
    const dialog = dialogOf(el)
    const addSpy = vi.spyOn(dialog, 'addEventListener')
    const removeSpy = vi.spyOn(dialog, 'removeEventListener')
    const clearSpy = vi.spyOn(globalThis, 'clearTimeout')
    el.setAttribute('visible', '')
    el.removeAttribute('visible')
    el.setAttribute('visible', '')
    el.removeAttribute('visible')
    const added = addSpy.mock.calls.filter(([type]) => type === 'transitionend').length
    const removed = removeSpy.mock.calls.filter(([type]) => type === 'transitionend').length
    expect(added, '四轮动画各注册一次 transitionend').toBe(4)
    expect(added - removed, '旧轮次 transitionend 监听已被摘除，净增 ≤ 1').toBeLessThanOrEqual(1)
    expect(clearSpy.mock.calls.length, '旧轮次兜底定时器被 clearTimeout 及时清理').toBeGreaterThanOrEqual(3)
    addSpy.mockRestore()
    removeSpy.mockRestore()
    clearSpy.mockRestore()
    el.remove()
  })

  it('反复完整开关 5 次：cleanupFns 长度不随开关次数线性增长', () => {
    const el = mount()
    const dialog = dialogOf(el)
    const baseline = cleanupFnsLength(el)
    for (let i = 0; i < 5; i++) {
      el.setAttribute('visible', '')
      dialog.dispatchEvent(new Event('transitionend'))
      el.removeAttribute('visible')
      dialog.dispatchEvent(new Event('transitionend'))
    }
    expect(cleanupFnsLength(el), '每轮动画不向基类 cleanupFns 追加闭包').toBe(baseline)
    el.remove()
  })

  it('过期动画的 transitionend / 定时器不执行旧回调，末次开/关各恰好一次', () => {
    const el = mount()
    const dialog = dialogOf(el)
    const opened: number[] = []
    const closed: number[] = []
    el.addEventListener('oas-opened', () => opened.push(1))
    el.addEventListener('oas-closed', () => closed.push(1))

    // 捕获每轮注册的 transitionend 监听与定时器回调（真实监听/定时仍照常生效）
    const listeners: EventListener[] = []
    const origAdd = dialog.addEventListener.bind(dialog)
    const addSpy = vi.spyOn(dialog, 'addEventListener').mockImplementation((type, listener, options) => {
      if (type === 'transitionend') listeners.push(listener as EventListener)
      origAdd(type, listener, options)
    })
    const timers: Array<() => void> = []
    const origSetTimeout = globalThis.setTimeout.bind(globalThis)
    const timerSpy = vi.spyOn(globalThis, 'setTimeout').mockImplementation(((
      handler: TimerHandler,
      timeout?: number,
      ...args: unknown[]
    ) => {
      if (typeof handler === 'function') timers.push(() => handler(...args))
      return origSetTimeout(handler, timeout, ...args)
    }) as unknown as typeof setTimeout)

    el.setAttribute('visible', '')
    el.removeAttribute('visible')
    el.setAttribute('visible', '')
    el.removeAttribute('visible')
    expect(listeners.length, '四轮动画各注册一次 transitionend 监听').toBe(4)
    expect(timers.length, '四轮动画各挂一个兜底定时器').toBe(4)

    // 过期轮次的监听/定时器被触发：不得执行旧回调
    const staleEvent = { target: dialog, propertyName: 'transform' } as unknown as Event
    for (const fn of listeners.slice(0, -1)) fn.call(dialog, staleEvent)
    for (const fn of timers.slice(0, -1)) fn()
    expect(opened.length, '过期打开回调不派发 oas-opened').toBe(0)
    expect(closed.length, '过期关闭回调不派发 oas-closed').toBe(0)

    // 当前代次关闭：恰好一次
    dialog.dispatchEvent(new Event('transitionend'))
    expect(closed.length, '末次关闭恰好一次').toBe(1)
    expect(opened.length).toBe(0)
    // 再开：恰好一次
    el.setAttribute('visible', '')
    dialog.dispatchEvent(new Event('transitionend'))
    expect(opened.length, '末次打开恰好一次').toBe(1)
    expect(closed.length).toBe(1)
    // 重复 transitionend 不再追加
    dialog.dispatchEvent(new Event('transitionend'))
    expect(opened.length).toBe(1)
    expect(closed.length).toBe(1)

    addSpy.mockRestore()
    timerSpy.mockRestore()
    el.remove()
  })

  it('自定义更长过渡时长：兜底定时器取 computed transitionDuration 最大值 + 60ms（0s / 解析失败回退 animMs + 60）', () => {
    const el = mount()
    const dialog = dialogOf(el)
    const realGcs = window.getComputedStyle.bind(window)
    let durationStub = '0.4s'
    const gcsSpy = vi.spyOn(window, 'getComputedStyle').mockImplementation((target, pseudo) => {
      const cs = realGcs(target, pseudo ?? undefined)
      if (target === dialog) {
        return new Proxy(cs, {
          get(t, prop, receiver) {
            if (prop === 'transitionDuration') return durationStub
            return Reflect.get(t, prop, receiver)
          },
        })
      }
      return cs
    })
    const timeouts: number[] = []
    const origSetTimeout = globalThis.setTimeout.bind(globalThis)
    const timerSpy = vi.spyOn(globalThis, 'setTimeout').mockImplementation(((
      handler: TimerHandler,
      timeout?: number,
      ...args: unknown[]
    ) => {
      if (typeof handler === 'function') timeouts.push(timeout ?? 0)
      return origSetTimeout(handler, timeout, ...args)
    }) as unknown as typeof setTimeout)

    try {
      durationStub = '0.4s'
      el.setAttribute('visible', '')
      expect(timeouts.at(-1), '0.4s → 400 + 60 = 460ms').toBe(460)
      dialog.dispatchEvent(new Event('transitionend'))

      durationStub = '0.1s, 400ms'
      el.removeAttribute('visible')
      expect(timeouts.at(-1), '多段混合单位取最大 0.4s → 460ms').toBe(460)
      dialog.dispatchEvent(new Event('transitionend'))

      durationStub = '0s, 0ms'
      el.setAttribute('visible', '')
      expect(timeouts.at(-1), '全 0s 回退默认 200 + 60 = 260ms').toBe(260)
      dialog.dispatchEvent(new Event('transitionend'))

      durationStub = 'calc(1s)'
      el.removeAttribute('visible')
      expect(timeouts.at(-1), '无法解析回退默认 260ms').toBe(260)
      dialog.dispatchEvent(new Event('transitionend'))
    } finally {
      gcsSpy.mockRestore()
      timerSpy.mockRestore()
      el.remove()
    }
  })
})

describe('默认 portal（portal 缺省 on）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
    delete (window as Window & { __OAS_SSR__?: boolean }).__OAS_SSR__
  })

  function hostOf(el: OASModal): HTMLElement | undefined {
    return [...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
    )
  }

  function mountRich(attrs: Record<string, string> = {}): OASModal {
    const el = new OASModal()
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    el.innerHTML = `裸文本<strong>加粗</strong><span slot="title">默认标题</span><span slot="description">默认描述</span><div slot="footer"><button id="def-footer-btn" type="button">底栏按钮</button></div>`
    document.body.appendChild(el)
    return el
  }

  it('portal 进 observedAttributes；不设 append-to 打开即挂入 body 下 .oas-portal-modal，全插槽（含裸文本与命名 slot）桥接可见', () => {
    expect(OASModal.observedAttributes).toContain('portal')
    const el = mountRich({ visible: '' })
    const host = hostOf(el)
    expect(host, '缺省 on：打开即建 portal 宿主').toBeInstanceOf(HTMLElement)
    expect(host!.parentElement, '未设 append-to 时宿主挂 document.body').toBe(document.body)
    expect(host!.hasAttribute('data-oas-modal-portal')).toBe(true)
    expect(el.shadowRoot!.querySelector('.dialog'), '面板已搬出组件 shadow').toBeNull()
    const root = host!.shadowRoot!
    expect(root.querySelectorAll('.mask').length).toBe(1)
    expect(root.querySelectorAll('.dialog').length).toBe(1)
    // 裸文本与元素/命名插槽载体全部桥接进宿主 light DOM
    expect(host!.textContent).toContain('裸文本')
    expect(host!.querySelector('strong')?.textContent).toBe('加粗')
    expect(host!.querySelector('span[slot="title"]')?.textContent).toBe('默认标题')
    expect(host!.querySelector('span[slot="description"]')?.textContent).toBe('默认描述')
    expect(host!.querySelector('#def-footer-btn')?.textContent).toBe('底栏按钮')
    // slot 分配真实命中
    expect(
      root
        .querySelector<HTMLSlotElement>('.body slot:not([name])')!
        .assignedNodes()
        .map((n) => n.textContent)
        .join(''),
    ).toBe('裸文本加粗')
    expect(
      root
        .querySelector<HTMLSlotElement>('slot[name="title"]')!
        .assignedNodes()
        .map((n) => n.textContent),
    ).toContain('默认标题')
    expect(
      root
        .querySelector<HTMLSlotElement>('slot[name="description"]')!
        .assignedNodes()
        .map((n) => n.textContent),
    ).toContain('默认描述')
    expect(
      root
        .querySelector<HTMLSlotElement>('slot[name="footer"]')!
        .assignedNodes()
        .some((n) => n.textContent?.includes('底栏按钮')),
    ).toBe(true)
    expect(root.querySelector<HTMLElement>('[part="description"]')!.hidden, '描述区随插槽内容解除隐藏').toBe(false)
    expect(root.querySelector<HTMLElement>('.footer-actions')!.hidden, 'footer 插槽覆盖内置按钮组').toBe(true)
  })

  it('portal="off"（大小写不敏感）保持组件 shadow 原位，不建 portal 宿主', () => {
    const el = mountRich({ visible: '', portal: 'OFF' })
    expect(hostOf(el)).toBeUndefined()
    expect(el.shadowRoot!.querySelector('.dialog')).toBeInstanceOf(HTMLElement)
    expect(el.shadowRoot!.querySelector('.dialog')!.hasAttribute('data-open')).toBe(true)
  })

  it('开态动态切 portal="off" 立即还原组件 shadow 原位，切回 on 重新挂载（同一节点复用）', () => {
    const el = mountRich({ visible: '' })
    const dialog = hostOf(el)!.shadowRoot!.querySelector<HTMLElement>('.dialog')!
    el.setAttribute('portal', 'off')
    expect(hostOf(el), '开态切 off 立即拆会话').toBeUndefined()
    expect(el.shadowRoot!.querySelector('.dialog'), '面板立即还原组件 shadow').toBe(dialog)
    expect(dialog.hasAttribute('data-open'), '还原后面板仍处打开态').toBe(true)
    el.setAttribute('portal', 'on')
    const host = hostOf(el)
    expect(host, '切回 on 重新挂载').toBeInstanceOf(HTMLElement)
    expect(host!.shadowRoot!.querySelector('.dialog')).toBe(dialog)
  })

  it('显式 append-to 优先（不受 portal="off" 影响）；选择器未命中立即拆回原位（不回退 body）', () => {
    const box = document.createElement('div')
    box.id = 'modal-explicit-box'
    document.body.appendChild(box)
    const el = mountRich({ visible: '', portal: 'off', 'append-to': '#modal-explicit-box' })
    expect(box.querySelector('.oas-portal-modal'), '显式 append-to 优先于 portal="off"').toBeInstanceOf(HTMLElement)
    // 开态改成未命中选择器：立即拆回原位，不回落默认 body
    el.setAttribute('append-to', '#no-such-modal-box')
    expect(document.querySelector('.oas-portal-modal')).toBeNull()
    expect(el.shadowRoot!.querySelector('.dialog')).toBeInstanceOf(HTMLElement)
    // 缺省 on 下选择器未命中同样立即原位，不回落 body
    el.removeAttribute('portal')
    expect(document.querySelector('.oas-portal-modal')).toBeNull()
    expect(el.shadowRoot!.querySelector('.dialog')).toBeInstanceOf(HTMLElement)
    // 改回 body 选择器：重新挂入 body
    el.setAttribute('append-to', 'body')
    expect(hostOf(el)!.parentElement).toBe(document.body)
  })

  it('内嵌他组件 shadowRoot（getRootNode() !== document）恒原位；移回 document 后按缺省 on 挂载', () => {
    const wrap = document.createElement('div')
    const wrapRoot = wrap.attachShadow({ mode: 'open' })
    document.body.appendChild(wrap)
    const el = new OASModal()
    el.setAttribute('visible', '')
    el.innerHTML = '<p>内嵌内容</p>'
    wrapRoot.appendChild(el)
    expect(el.getRootNode()).toBe(wrapRoot)
    expect(hostOf(el), '内嵌 shadow 内不建 portal 宿主').toBeUndefined()
    expect(el.shadowRoot!.querySelector('.dialog')).toBeInstanceOf(HTMLElement)
    // 移回 document：同一实例按缺省 on 挂载
    document.body.appendChild(el)
    expect(hostOf(el), '回到 document 后默认挂载').toBeInstanceOf(HTMLElement)
    expect(hostOf(el)!.querySelector('p')?.textContent).toBe('内嵌内容')
  })

  it('SSR 渲染段（__OAS_SSR__）不挂载：层容器拆净、mask/dialog 留组件 shadow 模板原位', () => {
    ;(window as Window & { __OAS_SSR__?: boolean }).__OAS_SSR__ = true
    const el = mountRich({ visible: '' })
    expect(hostOf(el), 'SSR 不建 portal 宿主').toBeUndefined()
    expect(el.shadowRoot!.querySelector('.modal-layer'), 'SSR 拒挂不残留层容器').toBeNull()
    const children = [...el.shadowRoot!.children].map((n) => `${n.tagName}.${n.className}`)
    expect(children).toEqual(['STYLE.', 'DIV.mask', 'DIV.dialog'])
  })

  it('关闭动画播完再拆会话：closing 期间宿主与插槽保留，transitionend 后宿主清零、插槽逐字节还原', () => {
    const el = mountRich({ visible: '' })
    const host = hostOf(el)!
    el.removeAttribute('visible')
    expect(el.closing).toBe(true)
    expect(hostOf(el), '关闭动画中会话保留（过渡在 portal 内播完）').toBe(host)
    expect(host.querySelector('#def-footer-btn'), '动画中插槽仍在宿主').toBeInstanceOf(HTMLElement)
    host.shadowRoot!.querySelector('.dialog')!.dispatchEvent(new Event('transitionend'))
    expect(el.closing).toBe(false)
    expect(hostOf(el), '动画结束后宿主清零').toBeUndefined()
    expect(el.shadowRoot!.querySelector('.dialog')).toBeInstanceOf(HTMLElement)
    const seq = [...el.childNodes].map((n) => (n.nodeType === Node.TEXT_NODE ? `#${n.textContent}` : n.nodeName))
    expect(seq).toEqual(['#裸文本', 'STRONG', 'SPAN', 'SPAN', 'DIV'])
  })

  it('焦点陷阱与归还：默认 portal 态 Tab 圈内循环不漏出，Esc 关闭动画后宿主清零且焦点归还触发器', () => {
    const trigger = document.createElement('button')
    trigger.id = 'def-portal-trigger'
    document.body.appendChild(trigger)
    trigger.focus()
    const el = new OASModal()
    el.setAttribute('no-footer', '')
    el.innerHTML = '<button id="def-a">甲</button><button id="def-b">乙</button>'
    document.body.appendChild(el)
    el.setAttribute('visible', '')
    const host = hostOf(el)!
    const closeBtn = host.shadowRoot!.querySelector<HTMLElement>('[part="close"]')!
    const btnB = host.querySelector<HTMLElement>('#def-b')!
    expect(document.activeElement, '打开默认聚焦圈首 ✕（portal 宿主重定向）').toBe(host)
    expect(host.shadowRoot!.activeElement).toBe(closeBtn)
    btnB.focus()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', cancelable: true }))
    expect(document.activeElement, '末位插槽按钮 Tab 回圈首不漏出').toBe(host)
    expect(host.shadowRoot!.activeElement).toBe(closeBtn)
    closeBtn.focus()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, cancelable: true }))
    expect(document.activeElement, '圈首 Shift+Tab 回末位插槽按钮').toBe(btnB)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(el.hasAttribute('visible')).toBe(false)
    expect(hostOf(el), 'Esc 后关闭动画期间宿主保留').toBe(host)
    host.shadowRoot!.querySelector('.dialog')!.dispatchEvent(new Event('transitionend'))
    expect(hostOf(el)).toBeUndefined()
    expect(document.activeElement, '关闭动画结束后焦点归还触发器').toBe(trigger)
  })

  it('焦点陷阱识别子组件默认 portal 宿主：菜单内聚焦不判逃逸，合并圈首尾双向循环', () => {
    const el = new OASModal()
    el.setAttribute('no-close-btn', '')
    const bc = document.createElement('oas-breadcrumb') as OASBreadcrumb
    bc.setAttribute('collapsed', '')
    bc.setAttribute('max-items', '2')
    bc.setAttribute(
      'items',
      JSON.stringify([
        { label: '首页', href: '#a' },
        { label: '组件', href: '#b' },
        { label: '导航', href: '#c' },
        { label: '当前页' },
      ]),
    )
    const after = document.createElement('button')
    after.id = 'after-bc'
    after.textContent = '后续'
    el.append(bc, after)
    document.body.appendChild(el)
    el.setAttribute('visible', '')
    try {
      const bcBtn = bc.shadowRoot!.querySelector<HTMLButtonElement>('.ellipsis-btn')!
      bcBtn.click()
      const bcHost = [...document.querySelectorAll<HTMLElement>('.oas-portal-breadcrumb')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === bc,
      )!
      const links = [...bcHost.shadowRoot!.querySelectorAll<HTMLAnchorElement>('.ellipsis-dropdown a')]
      expect(links.length).toBe(2)

      // 菜单首项 Tab：识别为圈内中间项，不判逃逸拉回、不拦截默认顺序导航
      links[0]!.focus()
      const ev1 = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true })
      document.dispatchEvent(ev1)
      expect(ev1.defaultPrevented, '菜单首项 Tab 不被误判逃逸拦截').toBe(false)
      expect(bcHost.shadowRoot!.activeElement).toBe(links[0])

      // 菜单末项（合并圈末位）Tab：回合并圈首位（modal 内 … 触发钮）
      links[1]!.focus()
      const ev2 = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true })
      document.dispatchEvent(ev2)
      expect(ev2.defaultPrevented).toBe(true)
      expect(document.activeElement).toBe(bc)
      expect(bc.shadowRoot!.activeElement).toBe(bc.shadowRoot!.querySelector('a[part="link"]'))

      // 合并圈首位 Shift+Tab：回合并圈末位（菜单末项）
      const ev3 = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, cancelable: true })
      document.dispatchEvent(ev3)
      expect(ev3.defaultPrevented).toBe(true)
      expect(bcHost.shadowRoot!.activeElement).toBe(links[1])
    } finally {
      bc.remove()
      el.remove()
    }
  })

  it('嵌套 modal 仅圈自身逻辑子树的子 portal 宿主，不把外层 modal 的旁路浮层拉进内层圈', () => {
    const outer = new OASModal()
    // 外层锁原位，避免外层 portal 搬移内层触发内层断连重连（全局监听重绑属另一迁移面）
    outer.setAttribute('portal', 'off')
    outer.setAttribute('no-close-btn', '')
    outer.setAttribute('no-footer', '')
    const outerAnchor = document.createElement('div')
    const outerShadow = outerAnchor.attachShadow({ mode: 'open' })
    outerShadow.innerHTML =
      '<div class="outer-panel"><button id="outer-pop-btn" type="button">外层浮层钮</button></div>'
    const inner = new OASModal()
    inner.setAttribute('no-close-btn', '')
    inner.setAttribute('no-footer', '')
    const innerBc = document.createElement('oas-breadcrumb') as OASBreadcrumb
    innerBc.setAttribute('collapsed', '')
    innerBc.setAttribute('max-items', '2')
    innerBc.setAttribute(
      'items',
      JSON.stringify([
        { label: '内一', href: '#i1' },
        { label: '内二', href: '#i2' },
        { label: '内三', href: '#i3' },
        { label: '内当前' },
      ]),
    )
    const innerAfter = document.createElement('button')
    innerAfter.type = 'button'
    innerAfter.textContent = '内层后续'
    inner.append(innerBc, innerAfter)
    outer.append(outerAnchor, inner)
    document.body.appendChild(outer)
    outer.setAttribute('visible', '')
    inner.setAttribute('visible', '')
    let outerSession: OverlayPortalSession | null = null
    try {
      outerSession = mountOverlayPortal({
        component: 'outer-pop',
        style: '',
        panel: outerShadow.querySelector<HTMLElement>('.outer-panel')!,
        owner: outerAnchor,
      })
      expect(outerSession?.host.isConnected).toBe(true)
      innerBc.shadowRoot!.querySelector<HTMLButtonElement>('.ellipsis-btn')!.click()
      const innerHost = [...document.querySelectorAll<HTMLElement>('.oas-portal-breadcrumb')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === innerBc,
      )!
      const innerLinks = [...innerHost.shadowRoot!.querySelectorAll<HTMLAnchorElement>('.ellipsis-dropdown a')]
      expect(innerLinks.length).toBe(2)

      // 内层末项 Tab：仅回内层 modal 圈首（内层 … 钮），不串到外层旁路浮层按钮
      innerLinks[1]!.focus()
      const ev = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true })
      document.dispatchEvent(ev)
      expect(ev.defaultPrevented).toBe(true)
      expect(document.activeElement).toBe(innerBc)
      expect(innerBc.shadowRoot!.activeElement).toBe(innerBc.shadowRoot!.querySelector('a[part="link"]'))

      // 内层圈首 Shift+Tab：回内层菜单末项，而非外层旁路浮层按钮
      const evBack = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, cancelable: true })
      document.dispatchEvent(evBack)
      expect(evBack.defaultPrevented).toBe(true)
      expect(innerHost.shadowRoot!.activeElement).toBe(innerLinks[1])
      expect(document.activeElement).not.toBe(outerSession!.host)
    } finally {
      outerSession?.destroy()
      innerBc.remove()
      inner.remove()
      outerAnchor.remove()
      outer.remove()
    }
  })

  it('关闭边沿级联收起逻辑子树内子浮层（portal 与 portal="off" 同规）：零孤儿宿主、不误发事件、嵌套子 modal 不关', () => {
    for (const portalMode of ['on', 'off'] as const) {
      const el = new OASModal()
      if (portalMode === 'off') el.setAttribute('portal', 'off')
      el.setAttribute('no-close-btn', '')
      el.setAttribute('no-footer', '')
      const bc = document.createElement('oas-breadcrumb') as OASBreadcrumb
      bc.setAttribute('collapsed', '')
      bc.setAttribute('max-items', '2')
      bc.setAttribute(
        'items',
        JSON.stringify([
          { label: '首页', href: '#a' },
          { label: '组件', href: '#b' },
          { label: '导航', href: '#c' },
          { label: '当前页' },
        ]),
      )
      const pop = document.createElement('oas-popover')
      pop.innerHTML = '<button type="button">pop 触发</button><button slot="content" type="button">pop 内容</button>'
      const tip = document.createElement('oas-tooltip')
      tip.setAttribute('content', '提示')
      tip.innerHTML = '<button type="button">tip 触发</button>'
      const hc = document.createElement('oas-hover-card')
      hc.innerHTML = '<button type="button">hc 触发</button><div slot="content">hc 内容</div>'
      const sel = document.createElement('oas-select')
      sel.setAttribute('options', JSON.stringify([{ label: '苹果', value: 'apple' }]))
      // 嵌套子 modal 及其内部浮层不归外层收
      const childModal = new OASModal()
      childModal.setAttribute('no-close-btn', '')
      childModal.setAttribute('no-footer', '')
      const childPop = document.createElement('oas-popover')
      childPop.setAttribute('open', '')
      childPop.innerHTML = '<button type="button">内层 pop</button><span slot="content">内层内容</span>'
      childModal.appendChild(childPop)

      el.append(bc, pop, tip, hc, sel, childModal)
      const childEvents: string[] = []
      for (const child of [bc, pop, tip, hc, sel]) {
        for (const type of ['oas-cancel', 'oas-finish', 'oas-open-change']) {
          child.addEventListener(type, () => childEvents.push(`${child.tagName}:${type}`))
        }
      }
      document.body.appendChild(el)
      try {
        el.setAttribute('visible', '')
        bc.shadowRoot!.querySelector<HTMLButtonElement>('.ellipsis-btn')!.click()
        // select 走非受控展开（键盘 ArrowDown 展开 trigger，不写 open 属性，内部 openState=true）
        sel
          .shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!
          .dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
        expect(sel.hasAttribute('open')).toBe(false)
        for (const child of [pop, tip, hc]) child.setAttribute('open', '')
        expect(
          document.querySelectorAll(
            '.oas-portal-breadcrumb, .oas-portal-popover, .oas-portal-tooltip, .oas-portal-hover-card, .oas-portal-select',
          ).length,
        ).toBeGreaterThanOrEqual(5)

        // 关闭边沿（编程移除 visible）：同步收起全部非模态子浮层（清空打开阶段交互事件，只断级联收起零误发）
        childEvents.length = 0
        el.removeAttribute('visible')
        expect(bc.shadowRoot!.querySelector('.ellipsis-btn')!.getAttribute('aria-expanded')).toBe('false')
        for (const child of [pop, tip, hc]) {
          expect(child.hasAttribute('open'), `${child.tagName} open 已清除`).toBe(false)
        }
        expect(
          sel.shadowRoot!.querySelector('[part="trigger"]')!.getAttribute('aria-expanded'),
          '非受控 select 已收起',
        ).toBe('false')
        expect(
          document.querySelectorAll(
            '.oas-portal-breadcrumb, .oas-portal-popover, .oas-portal-tooltip, .oas-portal-hover-card, .oas-portal-select',
          ).length,
          `${portalMode} 模式零子浮层孤儿宿主`,
        ).toBe(0)
        expect(childEvents, '级联收起不误发 oas-cancel / oas-finish / oas-open-change').toEqual([])

        // 嵌套子 modal 与其内部浮层不被外层级联误关
        childPop.setAttribute('open', '')
        childModal.setAttribute('visible', '')
        expect(childModal.hasAttribute('visible')).toBe(true)
        expect(childPop.hasAttribute('open')).toBe(true)
      } finally {
        childPop.remove()
        childModal.remove()
        bc.remove()
        pop.remove()
        tip.remove()
        hc.remove()
        sel.remove()
        el.remove()
      }
    }
  })

  it('关闭边沿级联收起 oas-citation（默认 portal 到 body）：open 清除、portal 宿主清零、不误发 oas-open-change', () => {
    const el = new OASModal()
    el.setAttribute('no-close-btn', '')
    el.setAttribute('no-footer', '')
    const cite = document.createElement('oas-citation') as HTMLElement & { open: boolean }
    cite.setAttribute('source', JSON.stringify({ title: 'OAS-UI 工程规范', url: 'https://example.com/spec' }))
    el.appendChild(cite)
    const changes: boolean[] = []
    cite.addEventListener('oas-open-change', (e) => changes.push((e as CustomEvent).detail.open))
    document.body.appendChild(el)
    try {
      el.setAttribute('visible', '')
      cite.shadowRoot!.querySelector<HTMLButtonElement>('[part="trigger"]')!.click()
      expect(cite.hasAttribute('open'), '前置：citation 已开').toBe(true)
      expect(document.querySelectorAll('.oas-portal-citation').length).toBeGreaterThanOrEqual(1)
      changes.length = 0
      el.removeAttribute('visible')
      expect(cite.hasAttribute('open'), 'modal 关闭边沿清除 citation open').toBe(false)
      expect(document.querySelectorAll('.oas-portal-citation').length, 'citation portal 宿主清零').toBe(0)
      expect(changes, '级联收起走宿主写属性静默（不误发 oas-open-change）').toEqual([])
    } finally {
      cite.remove()
      el.remove()
    }
  })

  it('级联收起跳过 virtual 宿主受控浮层（tooltip / popover / popconfirm 保留受控 open），普通浮层照常收起', () => {
    const el = new OASModal()
    el.setAttribute('no-close-btn', '')
    el.setAttribute('no-footer', '')
    const vTip = document.createElement('oas-tooltip')
    vTip.setAttribute('virtual', '')
    vTip.setAttribute('virtual-x', '100')
    vTip.setAttribute('virtual-y', '100')
    vTip.setAttribute('open', '')
    vTip.setAttribute('content', '受控提示')
    const plainTip = document.createElement('oas-tooltip')
    plainTip.setAttribute('content', '普通提示')
    plainTip.innerHTML = '<button type="button">tip</button>'
    plainTip.setAttribute('open', '')
    const vPop = document.createElement('oas-popover')
    vPop.setAttribute('virtual', '')
    vPop.setAttribute('virtual-x', '120')
    vPop.setAttribute('virtual-y', '120')
    vPop.setAttribute('open', '')
    vPop.innerHTML = '<span slot="content">受控浮层</span>'
    const plainPop = document.createElement('oas-popover')
    plainPop.setAttribute('open', '')
    plainPop.innerHTML = '<button type="button">pop</button><span slot="content">普通浮层</span>'
    const vPc = document.createElement('oas-popconfirm')
    vPc.setAttribute('virtual', '')
    vPc.setAttribute('virtual-x', '140')
    vPc.setAttribute('virtual-y', '140')
    vPc.setAttribute('open', '')
    vPc.setAttribute('title', '受控确认')
    const plainPc = document.createElement('oas-popconfirm')
    plainPc.setAttribute('open', '')
    plainPc.setAttribute('title', '普通确认')
    el.append(vTip, plainTip, vPop, plainPop, vPc, plainPc)
    document.body.appendChild(el)
    try {
      el.setAttribute('visible', '')
      el.removeAttribute('visible')
      expect(vTip.hasAttribute('open'), 'virtual tooltip 受控 open 保留').toBe(true)
      expect(vPop.hasAttribute('open'), 'virtual popover 受控 open 保留').toBe(true)
      expect(vPc.hasAttribute('open'), 'virtual popconfirm 受控 open 保留').toBe(true)
      expect(plainTip.hasAttribute('open'), '普通 tooltip 级联收起').toBe(false)
      expect(plainPop.hasAttribute('open'), '普通 popover 级联收起').toBe(false)
      expect(plainPc.hasAttribute('open'), '普通 popconfirm 级联收起').toBe(false)
    } finally {
      for (const child of [vTip, plainTip, vPop, plainPop, vPc, plainPc, el]) child.remove()
    }
  })

  it('级联收起补面：tree-select 双模 / command 静默 / tour 生命周期 / shadow 内自建浮层，焦点归还 modal 触发器', () => {
    const opener = document.createElement('button')
    opener.id = 'cascade-opener'
    document.body.appendChild(opener)
    opener.focus()

    const el = new OASModal()
    el.setAttribute('no-close-btn', '')
    el.setAttribute('no-footer', '')
    el.innerHTML = `
      <oas-tree-select id="cts-ctrl" open options='[{"label":"前端","value":"fe"}]'></oas-tree-select>
      <oas-tree-select id="cts-unctrl" options='[{"label":"前端","value":"fe"}]'></oas-tree-select>
      <oas-command id="c-cmd" items='[{"label":"新建","value":"new"}]'></oas-command>
      <div id="tour-anchor">锚点</div>
      <oas-tour id="c-tour" steps='[{"selector":"#tour-anchor","title":"第一步"}]'></oas-tour>
    `
    // M-1：子自定义元素 shadowRoot 内自建 popover（显式 append-to="body" 挂出 portal 宿主；
    // 组件本体在 shadow 内，不在 modal light DOM querySelectorAll 可达范围）
    const shadowBox = document.createElement('div')
    const boxShadow = shadowBox.attachShadow({ mode: 'open' })
    boxShadow.innerHTML =
      '<oas-popover id="shadow-pop" append-to="body" open><button type="button">影</button><span slot="content">影内</span></oas-popover>'
    el.appendChild(shadowBox)

    const ctrlTs = el.querySelector<HTMLElement>('#cts-ctrl')!
    const cmd = el.querySelector<HTMLElement>('#c-cmd')!
    const tour = el.querySelector<HTMLElement>('#c-tour')!
    const unctrl = el.querySelector<HTMLElement>('#cts-unctrl')!
    const childEvents: string[] = []
    let tourDestroy = 0
    for (const node of [el.querySelector('#cts-ctrl')!, unctrl, cmd]) {
      for (const type of ['oas-open-change', 'oas-cancel', 'oas-finish']) {
        node.addEventListener(type, () => childEvents.push(`${node.id}:${type}`))
      }
    }
    tour.addEventListener('oas-destroy', () => tourDestroy++)
    tour.addEventListener('oas-cancel', () => childEvents.push('tour:cancel'))
    tour.addEventListener('oas-finish', () => childEvents.push('tour:finish'))

    document.body.appendChild(el)
    try {
      el.setAttribute('visible', '')
      cmd.setAttribute('open', '')
      tour.setAttribute('open', '')
      unctrl
        .shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
      expect(unctrl.hasAttribute('open')).toBe(false)
      expect(
        document.querySelectorAll('.oas-portal-tree-select, .oas-portal-command, .oas-portal-tour, .oas-portal-popover')
          .length,
      ).toBeGreaterThanOrEqual(5)
      childEvents.length = 0

      el.removeAttribute('visible')
      expect(ctrlTs.shadowRoot!.querySelector('[part="trigger"]')!.getAttribute('aria-expanded')).toBe('false')
      expect(unctrl.shadowRoot!.querySelector('[part="trigger"]')!.getAttribute('aria-expanded')).toBe('false')
      expect(cmd.hasAttribute('open')).toBe(false)
      expect(tour.hasAttribute('open')).toBe(false)
      expect(boxShadow.querySelector('#shadow-pop')!.hasAttribute('open')).toBe(false)
      expect(
        document.querySelectorAll('.oas-portal-tree-select, .oas-portal-command, .oas-portal-tour, .oas-portal-popover')
          .length,
        '含 shadow 内自建浮层全部零孤儿宿主',
      ).toBe(0)
      expect(childEvents, 'command / tree-select / tour 零误发 open-change / cancel / finish').toEqual([])
      expect(tourDestroy, 'tour 外部移除 open 按既有契约派发 oas-destroy').toBe(1)
      expect(document.activeElement, '焦点最终归还 modal 打开前触发器').toBe(opener)
    } finally {
      el.remove()
      opener.remove()
    }
  })

  it('嵌套 modal 被外层默认 portal 搬移重连后：全局监听重绑有效（Tab 回绕 / Enter 确认 / Esc / 指针与 resize）', () => {
    const outer = new OASModal()
    outer.setAttribute('no-close-btn', '')
    outer.setAttribute('no-footer', '')
    const inner = new OASModal()
    inner.setAttribute('confirm-on-enter', '')
    inner.innerHTML = '<div id="inner-focus" tabindex="0">非按钮焦点</div>'
    outer.appendChild(inner)
    document.body.appendChild(outer)
    try {
      // 外层默认 portal 打开：物理搬移 inner 触发断连 + 重连
      outer.setAttribute('visible', '')
      expect(hostOf(inner)).toBeUndefined()
      inner.setAttribute('visible', '')
      const innerHost = hostOf(inner)!
      const okBtn = innerHost.shadowRoot!.querySelector<HTMLButtonElement>('[part="ok"]')!
      const box = innerHost.querySelector<HTMLElement>('#inner-focus')!

      // Tab 圈末回绕到圈首，不脱落
      okBtn.focus()
      const tabEv = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true })
      document.dispatchEvent(tabEv)
      expect(tabEv.defaultPrevented, '重连后 Tab 陷阱仍接管').toBe(true)
      expect(innerHost.shadowRoot!.activeElement).not.toBe(okBtn)

      // pointerdown 原点记录重绑
      document.dispatchEvent(new PointerEvent('pointerdown', { clientX: 120, clientY: 80 }))
      const pos = inner as unknown as { pointerX: number; pointerY: number }
      expect([pos.pointerX, pos.pointerY]).toEqual([120, 80])

      // resize 监听重绑
      const updateSpy = vi.spyOn(inner as unknown as { update(): void }, 'update')
      window.dispatchEvent(new Event('resize'))
      expect(updateSpy).toHaveBeenCalled()
      updateSpy.mockRestore()

      // confirm-on-enter：非按钮焦点按 Enter 恰好派发一次 oas-ok 并关闭内层
      let okCount = 0
      inner.addEventListener('oas-ok', () => okCount++)
      box.focus()
      const enterEv = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true })
      document.dispatchEvent(enterEv)
      expect(enterEv.defaultPrevented).toBe(true)
      expect(okCount).toBe(1)
      expect(inner.hasAttribute('visible')).toBe(false)
      expect(outer.hasAttribute('visible')).toBe(true)

      // 反复开关外层 3 次后重开内层：无重复监听，Esc 只关内层
      for (let i = 0; i < 3; i++) {
        outer.removeAttribute('visible')
        hostOf(outer)!.shadowRoot!.querySelector('.dialog')!.dispatchEvent(new Event('transitionend'))
        outer.setAttribute('visible', '')
      }
      inner.setAttribute('visible', '')
      hostOf(inner)!.querySelector<HTMLElement>('#inner-focus')!.focus()
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }))
      expect(okCount).toBe(2)
      inner.setAttribute('visible', '')
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
      expect(inner.hasAttribute('visible')).toBe(false)
      expect(outer.hasAttribute('visible')).toBe(true)
    } finally {
      inner.remove()
      outer.remove()
    }
  })

  it('焦点陷阱让位内层 popover[trap-focus] / [modal]：边界 Tab 不抢先拉出内层浮层', () => {
    const el = new OASModal()
    el.setAttribute('no-close-btn', '')
    el.setAttribute('no-footer', '')
    const before = document.createElement('button')
    before.id = 'pf-before'
    before.textContent = '前置'
    const pop = document.createElement('oas-popover') as OASPopover
    pop.setAttribute('trigger', 'focus')
    pop.setAttribute('trap-focus', '')
    pop.innerHTML =
      '<button id="pf-trigger" type="button">触发</button><button slot="content" id="pf-a" type="button">甲</button><button slot="content" id="pf-b" type="button">乙</button>'
    el.append(before, pop)
    document.body.appendChild(el)
    el.setAttribute('visible', '')
    try {
      pop.setAttribute('open', '')
      const popHost = [...document.querySelectorAll<HTMLElement>('.oas-portal-popover')].find(
        (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === pop,
      )!
      const beforeSpy = vi.spyOn(before, 'focus')
      const a = popHost.querySelector<HTMLButtonElement>('#pf-a')!
      const b = popHost.querySelector<HTMLButtonElement>('#pf-b')!

      for (const mode of ['trap-focus', 'modal'] as const) {
        pop.toggleAttribute('trap-focus', mode === 'trap-focus')
        pop.toggleAttribute('modal', mode === 'modal')
        beforeSpy.mockClear()

        b.focus()
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', cancelable: true }))
        expect(beforeSpy, `${mode} 末项 Tab 不被 modal 抢先拉回`).not.toHaveBeenCalled()
        expect(document.activeElement, `${mode} 末项 Tab 回内层首项`).toBe(a)
        expect(pop.hasAttribute('open')).toBe(true)

        a.focus()
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, cancelable: true }))
        expect(beforeSpy, `${mode} 首项 Shift+Tab 不被 modal 抢先拉走`).not.toHaveBeenCalled()
        expect(document.activeElement, `${mode} 首项 Shift+Tab 回内层末项`).toBe(b)
        expect(pop.hasAttribute('open')).toBe(true)
      }
    } finally {
      pop.remove()
      el.remove()
    }
  })

  it('开态向组件壳动态 appendChild 子节点（条件渲染/命令式后填内容）自动桥接进宿主，移除后同步回收', async () => {
    const el = mount({ visible: '', 'no-footer': '' })
    const host = hostOf(el)!
    expect(host.querySelector('#late-btn')).toBeNull()
    const btn = document.createElement('button')
    btn.id = 'late-btn'
    btn.textContent = '后补按钮'
    el.appendChild(btn)
    await Promise.resolve()
    expect(host.querySelector('#late-btn'), '新增子节点经观察器自动桥接进 portal 宿主').toBe(btn)
    expect(host.shadowRoot!.querySelector<HTMLSlotElement>('.body slot:not([name])')!.assignedElements()).toContain(btn)
    btn.remove()
    await Promise.resolve()
    expect(host.querySelector('#late-btn')).toBeNull()
  })

  it('initial-focus 打开边沿未命中、随后桥接补入命中元素时补焦；焦点已被外部显式移走则不抢', async () => {
    const el = new OASModal()
    el.setAttribute('initial-focus', 'input, textarea')
    document.body.appendChild(el)
    el.setAttribute('visible', '')
    const host = hostOf(el)!
    expect(document.activeElement, '未命中时回退聚焦内置按钮（重定向为宿主）').toBe(host)
    const input = document.createElement('input')
    el.appendChild(input)
    await Promise.resolve()
    expect(document.activeElement, '桥接补入输入框后按 initial-focus 补焦').toBe(input)

    // 对照：同步代码在追加后显式聚焦外部按钮，桥接补焦不得抢回
    const outside = document.createElement('button')
    document.body.appendChild(outside)
    const el2 = new OASModal()
    el2.setAttribute('initial-focus', 'input')
    el2.setAttribute('no-mask', '')
    document.body.appendChild(el2)
    el2.setAttribute('visible', '')
    const input2 = document.createElement('input')
    el2.appendChild(input2)
    outside.focus()
    await Promise.resolve()
    expect(document.activeElement, '外部已显式聚焦时不抢焦').toBe(outside)
  })

  it('打开后用户已聚焦对话框内其他控件（shadow 内按钮或插槽按钮），异步追加 initial-focus 目标不抢焦且清标记', async () => {
    for (const moveTo of ['shadow', 'slot'] as const) {
      const el = new OASModal()
      el.setAttribute('initial-focus', '#async-late')
      el.innerHTML = '<button id="other-slot-btn" type="button">插槽按钮</button>'
      document.body.appendChild(el)
      el.setAttribute('visible', '')
      const host = hostOf(el)!
      const cancelBtn = host.shadowRoot!.querySelector<HTMLElement>('[part="cancel"]')!
      expect(host.shadowRoot!.activeElement, '打开回退聚焦取消按钮').toBe(cancelBtn)
      // 用户 Tab / 点击移到对话框内其他控件（document.activeElement 在 shadow 按钮上仍重定向为宿主）
      const okBtn = host.shadowRoot!.querySelector<HTMLElement>('[part="ok"]')!
      const slotBtn = host.querySelector<HTMLElement>('#other-slot-btn')!
      const chosen = moveTo === 'shadow' ? okBtn : slotBtn
      chosen.focus()
      if (moveTo === 'shadow') expect(document.activeElement, 'shadow 内移焦后 activeElement 仍为宿主').toBe(host)
      else expect(document.activeElement).toBe(slotBtn)

      const input = document.createElement('input')
      input.id = 'async-late'
      el.appendChild(input)
      await Promise.resolve()
      await Promise.resolve()
      expect(document.activeElement, `${moveTo} 移焦后异步目标不得抢焦`).not.toBe(input)
      if (moveTo === 'shadow') expect(host.shadowRoot!.activeElement).toBe(okBtn)
      else expect(document.activeElement).toBe(slotBtn)
      const state = el as unknown as { pendingInitialFocus: boolean; initialFocusFallbackEl: HTMLElement | null }
      expect(state.pendingInitialFocus, '已移焦后待补焦标记清除').toBe(false)
      expect(state.initialFocusFallbackEl, '回退元素引用同步清空').toBeNull()
      el.remove()
    }
  })

  it('原位 portal="off" 下异步填入 initial-focus 目标正确补焦且清标记；用户已移焦则不抢焦', async () => {
    const el = new OASModal()
    el.setAttribute('portal', 'off')
    el.setAttribute('initial-focus', '#inline-late')
    el.innerHTML = '<p>正文</p>'
    document.body.appendChild(el)
    el.setAttribute('visible', '')
    expect(el.shadowRoot!.activeElement, '未命中时回退聚焦取消按钮').toBe(
      el.shadowRoot!.querySelector('[part="cancel"]'),
    )
    const input = document.createElement('input')
    input.id = 'inline-late'
    el.appendChild(input)
    await Promise.resolve()
    await Promise.resolve()
    expect(document.activeElement, '原位态迟到目标同样补焦').toBe(input)
    const state = el as unknown as { pendingInitialFocus: boolean; initialFocusFallbackEl: HTMLElement | null }
    expect(state.pendingInitialFocus, '原位补焦后标记清空').toBe(false)
    expect(state.initialFocusFallbackEl).toBeNull()
    el.remove()

    // 原位对照：用户已移焦到确定按钮时不抢焦
    const el2 = new OASModal()
    el2.setAttribute('portal', 'off')
    el2.setAttribute('initial-focus', '#inline-late-2')
    document.body.appendChild(el2)
    el2.setAttribute('visible', '')
    const okBtn = el2.shadowRoot!.querySelector<HTMLElement>('[part="ok"]')!
    okBtn.focus()
    const input2 = document.createElement('input')
    input2.id = 'inline-late-2'
    el2.appendChild(input2)
    await Promise.resolve()
    await Promise.resolve()
    expect(document.activeElement, '原位已移焦到确定按钮时不抢焦').not.toBe(input2)
    expect(el2.shadowRoot!.activeElement).toBe(okBtn)
    expect((el2 as unknown as { pendingInitialFocus: boolean }).pendingInitialFocus).toBe(false)
  })

  it('背景 inert 豁免：默认 portal 宿主豁免、背景屏蔽；嵌套模态仅栈顶宿主豁免，全关还原', () => {
    const bg = document.createElement('div')
    document.body.appendChild(bg)
    const outer = mountRich({ visible: '' })
    const outerHost = hostOf(outer)!
    expect(bg.hasAttribute('inert')).toBe(true)
    expect(outerHost.hasAttribute('inert'), '默认 portal 交互宿主豁免背景 inert').toBe(false)
    expect(document.body.hasAttribute('inert'), '防自锁：body 不设 inert').toBe(false)

    const inner = mountRich({ visible: '' })
    const innerHost = hostOf(inner)!
    expect(outerHost.hasAttribute('inert'), '下层模态 portal 宿主被栈顶屏蔽').toBe(true)
    expect(innerHost.hasAttribute('inert'), '栈顶模态宿主豁免').toBe(false)
    inner.removeAttribute('visible')
    expect(outerHost.hasAttribute('inert'), '关栈顶后下层宿主恢复豁免').toBe(false)
    outer.removeAttribute('visible')
    expect(bg.hasAttribute('inert')).toBe(false)
    expect(outer.hasAttribute('inert'), '全关后组件壳无残留 inert').toBe(false)
  })
})

describe('OASModal top-layer 后端（opt-in）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function hostOf(el: OASModal): HTMLElement | undefined {
    return [...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
    )
  }

  function mount(attrs: Record<string, string> = {}): OASModal {
    const el = new OASModal()
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    el.innerHTML = '<p>正文</p>'
    document.body.appendChild(el)
    return el
  }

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

  it('top-layer 进 observedAttributes；支持环境：宿主为 <dialog data-oas-top-layer-host>，跳过手动背景 inert', () => {
    expect(OASModal.observedAttributes).toContain('top-layer')
    const bg = document.createElement('div')
    document.body.appendChild(bg)
    const el = mount({ visible: '', 'top-layer': '' })
    const host = hostOf(el)!
    expect(host.tagName).toBe('DIALOG')
    expect(host.hasAttribute('data-oas-top-layer-host')).toBe(true)
    expect(host.hasAttribute('data-oas-modal-portal')).toBe(true)
    expect((host as HTMLDialogElement).open).toBe(true)
    expect(host.shadowRoot!.querySelectorAll('.dialog').length).toBe(1)
    // 原生 showModal 已由浏览器屏蔽背景：不重复手动施加 inert
    expect(bg.hasAttribute('inert'), 'top-layer 下不重复手动屏蔽背景').toBe(false)
    expect(document.body.hasAttribute('inert')).toBe(false)
    expect(host.hasAttribute('inert')).toBe(false)
    el.removeAttribute('visible')
    host.shadowRoot!.querySelector('.dialog')!.dispatchEvent(new Event('transitionend'))
  })

  it('缺省（无 top-layer）：仍为 div portal 且手动 inert 生效（零行为变化）', () => {
    const bg = document.createElement('div')
    document.body.appendChild(bg)
    const el = mount({ visible: '' })
    const host = hostOf(el)!
    expect(host.tagName).toBe('DIV')
    expect(host.hasAttribute('data-oas-top-layer-host')).toBe(false)
    expect(bg.hasAttribute('inert'), '缺省 portal 手动屏蔽背景').toBe(true)
    el.remove()
  })

  it('不支持环境（无 showModal）：top-layer 自动回退 div portal，手动 inert 恢复', () => {
    withShowModal(undefined, () => {
      const bg = document.createElement('div')
      document.body.appendChild(bg)
      const el = mount({ visible: '', 'top-layer': '' })
      const host = hostOf(el)!
      expect(host.tagName).toBe('DIV')
      expect(host.hasAttribute('data-oas-top-layer-host')).toBe(false)
      expect(host.hasAttribute('data-oas-modal-portal')).toBe(true)
      expect(bg.hasAttribute('inert'), '回退 portal 后手动 inert 正常').toBe(true)
      el.remove()
    })
  })

  it('showModal 抛错：回退 div portal 且手动 inert 生效，不抛错', () => {
    withShowModal(
      () => {
        throw new Error('blocked')
      },
      () => {
        const bg = document.createElement('div')
        document.body.appendChild(bg)
        let el: OASModal | null = null
        expect(() => {
          el = mount({ visible: '', 'top-layer': '' })
        }).not.toThrow()
        const host = hostOf(el!)!
        expect(host.tagName).toBe('DIV')
        expect(document.querySelectorAll('dialog[data-oas-top-layer-host]').length).toBe(0)
        expect(bg.hasAttribute('inert')).toBe(true)
        el!.remove()
      },
    )
  })

  it('开态动态切 top-layer：后端热切换（dialog ⇄ div portal），inert 协同随之切换', () => {
    const bg = document.createElement('div')
    document.body.appendChild(bg)
    const el = mount({ visible: '' })
    expect(hostOf(el)!.tagName).toBe('DIV')
    expect(bg.hasAttribute('inert')).toBe(true)

    el.setAttribute('top-layer', '')
    const topHost = hostOf(el)!
    expect(topHost.tagName).toBe('DIALOG')
    expect(topHost.hasAttribute('data-oas-top-layer-host')).toBe(true)
    expect(topHost.shadowRoot!.querySelector('.dialog'), '面板随新宿主重建').toBeInstanceOf(HTMLElement)
    expect(bg.hasAttribute('inert'), '切 top-layer 后释放手动 inert').toBe(false)

    el.removeAttribute('top-layer')
    const portalHost = hostOf(el)!
    expect(portalHost.tagName).toBe('DIV')
    expect(portalHost.hasAttribute('data-oas-top-layer-host')).toBe(false)
    expect(portalHost.shadowRoot!.querySelector('.dialog')).toBeInstanceOf(HTMLElement)
    expect(bg.hasAttribute('inert'), '切回 portal 后恢复手动 inert').toBe(true)
    el.remove()
  })

  it('cancel 事件：阻止浏览器直接关闭并走组件 Esc 关闭链（source=esc）；与 Esc 栈去重不双关', async () => {
    const el = mount({ visible: '', 'top-layer': '' })
    const host = hostOf(el)!
    const closes: string[] = []
    let beforeCloses = 0
    el.addEventListener('oas-before-close', (e) => {
      beforeCloses++
      e.preventDefault()
    })
    // 第一段：before-close 拦截时 cancel 仍被 preventDefault，模态保持打开
    const blocked = new Event('cancel', { cancelable: true })
    host.dispatchEvent(blocked)
    expect(blocked.defaultPrevented, 'cancel 始终阻止原生直接关闭').toBe(true)
    expect(el.hasAttribute('visible'), 'before-close 拦截生效').toBe(true)
    expect(beforeCloses).toBe(1)

    // 第二段：放行后 cancel 关闭，source=esc
    el.removeEventListener('oas-before-close', (e) => e.preventDefault())
    const el2 = mount({ visible: '', 'top-layer': '' })
    el2.addEventListener('oas-close', (e) => closes.push((e as CustomEvent).detail?.source ?? '?'))
    await Promise.resolve()
    // 移除旧监听后 el 的 before-close 仍存在但 el2 独立
    const host2 = hostOf(el2)!
    const ev1 = new Event('cancel', { cancelable: true })
    host2.dispatchEvent(ev1)
    expect(ev1.defaultPrevented).toBe(true)
    expect(closes).toEqual(['esc'])
    expect(el2.hasAttribute('visible')).toBe(false)

    // 第三段：Esc 键关闭后紧接 cancel（若引擎仍派发）不重复关闭/派发事件
    const el3 = mount({ visible: '', 'top-layer': '' })
    const closeEvents: string[] = []
    let beforeCount = 0
    el3.addEventListener('oas-before-close', () => {
      beforeCount++
    })
    el3.addEventListener('oas-close', (e) => closeEvents.push((e as CustomEvent).detail?.source ?? '?'))
    await Promise.resolve()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(el3.hasAttribute('visible'), 'Esc 经既有层栈关闭').toBe(false)
    expect(closeEvents).toEqual(['esc'])
    const host3 = hostOf(el3)!
    if (host3) {
      const after = new Event('cancel', { cancelable: true })
      host3.dispatchEvent(after)
      expect(after.defaultPrevented, '迟到的 cancel 仍被阻止').toBe(true)
    }
    expect(closeEvents, '一次 Esc 不双关').toEqual(['esc'])
    expect(beforeCount, 'before-close 只派发一次').toBe(1)
  })

  it('no-esc-close：cancel 被阻止且不关闭', () => {
    const el = mount({ visible: '', 'top-layer': '', 'no-esc-close': '' })
    const host = hostOf(el)!
    const ev = new Event('cancel', { cancelable: true })
    host.dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(true)
    expect(el.hasAttribute('visible')).toBe(true)
    el.remove()
  })

  it('焦点归还：showModal 抢走焦点后，关闭动画结束归还触发元素', async () => {
    const opener = document.createElement('button')
    opener.textContent = '打开'
    document.body.appendChild(opener)
    opener.focus()
    expect(document.activeElement).toBe(opener)
    // 模拟浏览器 showModal 的 focusing steps：打开即把焦点移给 dialog
    withShowModal(
      function (this: HTMLDialogElement) {
        this.setAttribute('open', '')
        this.setAttribute('tabindex', '-1')
        this.focus()
      },
      () => {
        const el = mount({ visible: '', 'top-layer': '' })
        const host = hostOf(el)!
        expect(document.activeElement, '前置：showModal 抢走焦点').toBe(host)
        el.removeAttribute('visible')
        host.shadowRoot!.querySelector('.dialog')!.dispatchEvent(new Event('transitionend'))
        expect(document.activeElement, '关闭后焦点归还触发元素').toBe(opener)
      },
    )
  })

  it('多层 top-layer 嵌套（modal A → modal B）：开动画中 Esc 与快速连按逐层退出、焦点逐层归还且不双关', async () => {
    const openerA = document.createElement('button')
    document.body.appendChild(openerA)
    openerA.focus()

    const modalA = new OASModal()
    modalA.setAttribute('top-layer', '')
    modalA.setAttribute('title', '外层 A')
    const openerB = document.createElement('button')
    openerB.textContent = '打开 B'
    const modalB = new OASModal()
    modalB.setAttribute('top-layer', '')
    modalB.setAttribute('title', '内层 B')
    modalA.append(openerB, modalB)
    const eventsA: string[] = []
    const eventsB: string[] = []
    // 按事件原源统计（composedPath()[0]）：桥接插槽内子组件（modalB）的冒泡 oas-close 经
    // portal 转发回传宿主（与原生 DOM 冒泡语义一致——B 是 A 的 light 子节点，其冒泡事件本就
    // 到达 A）。克隆 target 保留事件原源（桥接子组件），composedPath()[0] 为最内层源节点——
    // 「不双关」断言只统计 A 自身的关闭事件，插槽内子组件事件回传不计入
    modalA.addEventListener('oas-close', (e) => {
      if (e.composedPath()[0] === modalA) eventsA.push('close')
    })
    modalA.addEventListener('oas-opened', (e) => {
      if (e.composedPath()[0] === modalA) eventsA.push('opened')
    })
    modalB.addEventListener('oas-close', () => eventsB.push('close'))
    modalB.addEventListener('oas-opened', () => eventsB.push('opened'))
    document.body.appendChild(modalA)
    modalA.setAttribute('visible', '')
    await Promise.resolve()
    const hostA = hostOf(modalA)!
    openerB.focus()
    expect(document.activeElement).toBe(openerB)

    modalB.setAttribute('visible', '')
    await Promise.resolve()
    const hostB = hostOf(modalB)!
    expect(hostB).not.toBe(hostA)
    expect(hostA.contains(hostB), '内层 B 的顶层宿主挂在外层 A 宿主内').toBe(true)

    // B 开动画尚未结束即按 Esc：B 关闭（不再补发 opened），焦点归还 A 内的 openerB，A 保持打开
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    expect(modalB.hasAttribute('visible')).toBe(false)
    expect(modalA.hasAttribute('visible'), '第一次 Esc 只关栈顶 B').toBe(true)
    hostB.shadowRoot!.querySelector('.dialog')!.dispatchEvent(new Event('transitionend'))
    expect(eventsB, '开动画中关闭不补发 opened，close 恰好一次').toEqual(['close'])
    expect(document.activeElement, 'B 关闭后焦点归还 A 内的触发钮').toBe(openerB)

    // 快速连按两次 Esc：第一次关 A，第二次无活跃层不重复派发 A 的 close
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    hostA.shadowRoot!.querySelector('.dialog')!.dispatchEvent(new Event('transitionend'))
    expect(eventsA.filter((e) => e === 'close').length, 'A 的 close 恰好一次').toBe(1)
    expect(hostOf(modalA)).toBeUndefined()
    expect(hostOf(modalB)).toBeUndefined()
    expect(document.activeElement, 'A 关闭后焦点归还页面触发钮').toBe(openerA)
  })

  /** 临时安装/卸载 HTMLElement.prototype.showPopover / hidePopover */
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

  it('no-mask + top-layer：走 popover="manual" + showPopover()（不走 showModal），不抢焦不屏蔽背景，Esc 回收', () => {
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
        const bgBtn = document.createElement('button')
        document.body.appendChild(bgBtn)
        bgBtn.focus()
        const el = mount({ visible: '', 'top-layer': '', 'no-mask': '' })
        const host = hostOf(el)!
        expect(host.getAttribute('popover')).toBe('manual')
        expect(host.hasAttribute('data-oas-top-layer-host')).toBe(true)
        expect(showCalls).toBe(1)
        expect(bgBtn.hasAttribute('inert')).toBe(false)
        expect(document.activeElement, '非模态顶层不抢背景焦点').toBe(bgBtn)
        const root = host.shadowRoot!
        expect(root.querySelector<HTMLElement>('.mask')!.hidden).toBe(true)
        expect(root.querySelector('.dialog')!.getAttribute('aria-modal')).toBe('false')

        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
        expect(el.hasAttribute('visible')).toBe(false)
        root.querySelector('.dialog')!.dispatchEvent(new Event('transitionend'))
        expect(hostOf(el), '关闭动画后宿主回收').toBeUndefined()
        expect(hideCalls).toBe(1)
      },
    )
  })

  it('开态动态切 no-mask：top-layer 在 showModal 与 popover="manual" 之间重建切换', () => {
    let showCalls = 0
    withPopover(
      function (this: HTMLElement) {
        showCalls++
      },
      () => {},
      () => {
        const bg = document.createElement('div')
        document.body.appendChild(bg)
        const el = mount({ visible: '', 'top-layer': '' })
        const modalHost = hostOf(el)!
        expect(modalHost.tagName).toBe('DIALOG')
        expect((modalHost as HTMLDialogElement).open).toBe(true)

        el.setAttribute('no-mask', '')
        const popHost = hostOf(el)!
        expect(popHost.getAttribute('popover')).toBe('manual')
        expect(showCalls).toBe(1)
        expect((modalHost as HTMLDialogElement).open, '切非模态后原模态 dialog 关闭').toBe(false)
        expect(popHost.shadowRoot!.querySelector('.dialog')).toBeInstanceOf(HTMLElement)
        expect(bg.hasAttribute('inert')).toBe(false)

        el.removeAttribute('no-mask')
        const backHost = hostOf(el)!
        expect(backHost.tagName).toBe('DIALOG')
        expect(backHost.hasAttribute('popover')).toBe(false)
        expect((backHost as HTMLDialogElement).open).toBe(true)
        expect(backHost.shadowRoot!.querySelector('.dialog')).toBeInstanceOf(HTMLElement)
        el.remove()
      },
    )
  })

  it('no-mask + top-layer 在不支持 showPopover 的环境回退 div portal，保持非模态语义', () => {
    const bg = document.createElement('button')
    document.body.appendChild(bg)
    bg.focus()
    const el = mount({ visible: '', 'top-layer': '', 'no-mask': '' })
    const host = hostOf(el)!
    expect(host.tagName).toBe('DIV')
    expect(host.hasAttribute('popover')).toBe(false)
    expect(host.shadowRoot!.querySelector<HTMLElement>('.mask')!.hidden).toBe(true)
    expect(host.shadowRoot!.querySelector('.dialog')!.getAttribute('aria-modal')).toBe('false')
    expect(document.activeElement).toBe(bg)
    expect(bg.hasAttribute('inert')).toBe(false)
    el.remove()
  })
})

describe('OASModal 全屏切换与 resize 竞争（fullscreenElement 先翻转、fullscreenchange 后派发）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
    delete (document as unknown as { fullscreenElement?: unknown }).fullscreenElement
    delete (document as unknown as { webkitFullscreenElement?: unknown }).webkitFullscreenElement
  })

  function hostOf(el: OASModal): HTMLElement | undefined {
    const inOwnShadow = el.shadowRoot?.querySelector<HTMLElement>('.oas-portal-modal')
    if (inOwnShadow && (inOwnShadow as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el) {
      return inOwnShadow
    }
    return [...document.querySelectorAll<HTMLElement>('.oas-portal-modal')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
    )
  }

  function setFs(el: Element | null): void {
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: el })
  }

  function mountInFs(attrs: Record<string, string> = {}): { fs: HTMLElement; el: OASModal; input: HTMLInputElement } {
    const fs = document.createElement('div')
    document.body.appendChild(fs)
    const el = new OASModal()
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    el.innerHTML = '<input id="fs-race-input" type="text" />'
    fs.appendChild(el)
    el.setAttribute('visible', '')
    const input = hostOf(el)!.querySelector<HTMLInputElement>('#fs-race-input')!
    input.focus()
    return { fs, el, input }
  }

  it('普通 portal：退出全屏 resize 先于 fullscreenchange 时不销毁重建会话，迁移后宿主引用不变且焦点回到内层控件', () => {
    const { fs, el, input } = mountInFs()
    const host = hostOf(el)!
    expect(host.parentElement).toBe(document.body)

    // 进入全屏：fullscreenchange 共享监听把宿主迁入全屏元素
    setFs(fs)
    document.dispatchEvent(new Event('fullscreenchange'))
    expect(host.parentElement).toBe(fs)
    input.focus()

    // Firefox 退出全屏事件序：引擎先把焦点移到 body/宿主 → fullscreenElement 已翻转 → resize 先到
    setFs(null)
    document.body.focus()
    window.dispatchEvent(new Event('resize'))
    el.requestUpdate()

    expect(hostOf(el), 'resize 触发的 update 不得销毁重建 portal 会话').toBe(host)
    expect(host.isConnected, '原宿主保持连接未拆').toBe(true)

    // 随后的 fullscreenchange：共享监听经 retarget 无损迁回 body 并兜底恢复深焦点
    document.dispatchEvent(new Event('fullscreenchange'))
    expect(hostOf(el)).toBe(host)
    expect(host.parentElement).toBe(document.body)
    expect(document.activeElement, '焦点恢复到原内层控件而非裸宿主').toBe(input)

    el.removeAttribute('visible')
    host.shadowRoot!.querySelector('.dialog')!.dispatchEvent(new Event('transitionend'))
    expect(hostOf(el)).toBeUndefined()
  })

  it('fullscreenElement === owner（宿主在 owner.shadowRoot）：退出全屏 resize 先到同样复用会话并恢复焦点', () => {
    const { el, input } = mountInFs()
    setFs(el)
    document.dispatchEvent(new Event('fullscreenchange'))
    const host = hostOf(el)!
    expect(host.parentNode).toBe(el.shadowRoot)

    setFs(null)
    document.body.focus()
    window.dispatchEvent(new Event('resize'))
    expect(hostOf(el)).toBe(host)

    document.dispatchEvent(new Event('fullscreenchange'))
    expect(hostOf(el)).toBe(host)
    expect(host.parentElement).toBe(document.body)
    expect(document.activeElement).toBe(input)
  })

  it('进入全屏方向 resize 先到：同样不重建会话，交由 fullscreenchange retarget 迁入全屏元素', () => {
    const { fs, el } = mountInFs()
    const host = hostOf(el)!
    expect(host.parentElement).toBe(document.body)

    // fullscreenElement 已置为 fs，但 fullscreenchange 尚未派发即先触发 resize
    setFs(fs)
    window.dispatchEvent(new Event('resize'))
    expect(hostOf(el)).toBe(host)
    expect(host.parentElement).toBe(document.body)

    document.dispatchEvent(new Event('fullscreenchange'))
    expect(hostOf(el)).toBe(host)
    expect(host.parentElement).toBe(fs)
  })

  it('非全屏竞争的既有行为不变：普通 resize 复用宿主；无 fullscreenchange 的 DOM 移入已全屏容器仍按原逻辑重挂；显式 append-to 与 portal=off 即时生效', () => {
    const { fs, el } = mountInFs()
    const host = hostOf(el)!
    // 普通 resize（无全屏状态翻转）：复用宿主
    window.dispatchEvent(new Event('resize'))
    expect(hostOf(el)).toBe(host)

    // owner 在「已处于全屏态」期间被移出/移回全屏容器（fullscreenElement 未翻转、无 fullscreenchange）：
    // 不命中竞争窗口保护，仍按原逻辑重算挂载点
    setFs(fs)
    document.dispatchEvent(new Event('fullscreenchange'))
    expect(hostOf(el)!.parentElement).toBe(fs)
    document.body.appendChild(el)
    el.requestUpdate()
    expect(hostOf(el)!.parentElement, '非全屏翻转的 owner 移出仍按既有逻辑落位 body').toBe(document.body)
    fs.appendChild(el)
    el.requestUpdate()
    expect(hostOf(el)!.parentElement, '非全屏翻转的 owner 移回仍按既有逻辑落位 fs').toBe(fs)

    // 全屏翻转窗口内切 portal="off"：用户显式退出 portal，仍立即拆除
    setFs(null)
    el.setAttribute('portal', 'off')
    expect(hostOf(el), 'portal=off 立即拆会话').toBeUndefined()

    // 全屏翻转窗口内改显式 append-to：显式目标不受全屏劫持，立即重挂
    const box = document.createElement('div')
    box.id = 'fs-race-box'
    document.body.appendChild(box)
    el.setAttribute('portal', 'on')
    el.setAttribute('append-to', '#fs-race-box')
    setFs(fs)
    const explicitHost = hostOf(el)!
    expect(explicitHost.parentElement).toBe(box)
    const other = document.createElement('div')
    other.id = 'fs-race-other'
    document.body.appendChild(other)
    el.setAttribute('append-to', '#fs-race-other')
    expect(hostOf(el)).not.toBe(explicitHost)
    expect(hostOf(el)!.parentElement).toBe(other)
  })

  it('普通 portal 模态位于全屏容器内：进入全屏宿主迁入后解除背景容器 inert，退出全屏迁回 body 后恢复屏蔽', async () => {
    const { fs, el } = mountInFs()
    // 打开态宿主在 body：fs 是背景，被施加 inert
    expect(fs.hasAttribute('inert')).toBe(true)

    // 进入全屏：宿主迁入 fs，fs 成为宿主祖先，不得再屏蔽（否则全屏内模态整体不可交互）
    setFs(fs)
    document.dispatchEvent(new Event('fullscreenchange'))
    await Promise.resolve()
    expect(hostOf(el)!.parentElement).toBe(fs)
    expect(fs.hasAttribute('inert'), '宿主迁入全屏容器后背景容器不得残留 inert').toBe(false)

    // 退出全屏：宿主迁回 body，fs 重新成为背景，恢复 inert
    setFs(null)
    window.dispatchEvent(new Event('resize'))
    document.dispatchEvent(new Event('fullscreenchange'))
    await Promise.resolve()
    expect(hostOf(el)!.parentElement).toBe(document.body)
    expect(fs.hasAttribute('inert'), '退出全屏宿主迁回 body 后背景容器恢复 inert').toBe(true)
  })

  it('top-layer 宿主退出全屏：引擎先把焦点移到 dialog 宿主、retarget 重开 showModal 落到首个控件时，仍恢复原内层控件', async () => {
    const proto = Object.getPrototypeOf(document.createElement('dialog')) as Record<string, unknown>
    const desc = Object.getOwnPropertyDescriptor(proto, 'showModal')
    Object.defineProperty(proto, 'showModal', {
      configurable: true,
      writable: true,
      value: function (this: HTMLDialogElement) {
        this.setAttribute('open', '')
        // 模拟真实浏览器 showModal focusing steps：聚焦对话框内首个可聚焦控件（而非此前输入框）
        this.shadowRoot?.querySelector<HTMLElement>('button')?.focus()
      },
    })
    try {
      const { fs, el, input } = mountInFs({ 'top-layer': '' })
      const host = hostOf(el)!
      expect(host.tagName).toBe('DIALOG')
      setFs(fs)
      document.dispatchEvent(new Event('fullscreenchange'))
      expect(host.parentElement).toBe(fs)
      input.focus()

      // Firefox 退出全屏：引擎先把焦点移出内层控件（happy-dom 对 open dialog 拦截外部 focus，
      // 先 blur 当前控件模拟引擎 focusing steps 吞焦），fullscreenElement 已翻转
      setFs(null)
      const focusedBeforeExit = (host.shadowRoot?.activeElement ?? document.activeElement) as HTMLElement | null
      focusedBeforeExit?.blur()
      expect(document.activeElement === document.body || document.activeElement === host).toBe(true)
      window.dispatchEvent(new Event('resize'))
      expect(hostOf(el)).toBe(host)

      // 跨父级搬移使 dialog 短暂掉出 :modal → retarget close + showModal → 焦点落首个按钮
      let modalDropped = true
      const origMatches = host.matches.bind(host)
      vi.spyOn(host, 'matches').mockImplementation((sel: string) =>
        sel === ':modal' ? !modalDropped : origMatches(sel),
      )
      document.dispatchEvent(new Event('fullscreenchange'))
      modalDropped = false
      await Promise.resolve()
      expect(host.parentElement).toBe(document.body)
      expect(document.activeElement, 'showModal 抢焦后仍恢复原内层输入框').toBe(input)
    } finally {
      if (desc) Object.defineProperty(proto, 'showModal', desc)
      else delete proto.showModal
    }
  })

  it('补焦目标在迁移前变为 disabled：无后续搬移时无论补焦成败均清除冻结标记，后续用户聚焦正常更新记忆', async () => {
    const { fs, el, input } = mountInFs()
    setFs(fs)
    document.dispatchEvent(new Event('fullscreenchange'))
    await Promise.resolve()
    input.focus()

    // 退出全屏前目标被禁用（补焦将不生效）
    input.disabled = true
    input.blur()
    const btnB = document.createElement('button')
    btnB.id = 'modal-after-disabled-btn'
    btnB.textContent = '后续按钮'
    el.appendChild(btnB)
    await Promise.resolve()

    setFs(null)
    window.dispatchEvent(new Event('resize'))
    document.dispatchEvent(new Event('fullscreenchange'))
    await Promise.resolve()
    await Promise.resolve()

    const state = el as unknown as { fsFocusRestoreNeeded: boolean; lastPortalInnerFocus: HTMLElement | null }
    expect(hostOf(el)!.parentElement).toBe(document.body)
    expect(document.activeElement, 'disabled 目标补焦不生效').not.toBe(input)
    expect(state.fsFocusRestoreNeeded, '无后续搬移时补焦未生效也必须解除冻结标记').toBe(false)

    btnB.focus()
    expect(state.lastPortalInnerFocus, '冻结解除后宿主内新焦点正常写入记忆').toBe(
      hostOf(el)!.querySelector('#modal-after-disabled-btn'),
    )
  })

  it('浮层在 body 且无关元素进出全屏（引擎聚焦该全屏元素）：不把焦点拉回屏外浮层', async () => {
    const el = new OASModal()
    el.innerHTML = '<input id="body-modal-input" type="text" />'
    document.body.appendChild(el)
    el.setAttribute('visible', '')
    const host = hostOf(el)!
    const input = host.querySelector<HTMLInputElement>('#body-modal-input')!
    input.focus()
    expect(document.activeElement).toBe(input)

    const unrelated = document.createElement('div')
    unrelated.id = 'modal-unrelated-fs'
    unrelated.setAttribute('tabindex', '-1')
    document.body.appendChild(unrelated)

    // 无关 div 进入全屏：引擎 focusing steps 把焦点移到该全屏元素
    unrelated.focus()
    setFs(unrelated)
    window.dispatchEvent(new Event('resize'))
    document.dispatchEvent(new Event('fullscreenchange'))
    await Promise.resolve()
    await Promise.resolve()

    expect(host.parentElement, 'owner 不在全屏子树内：宿主不迁移').toBe(document.body)
    expect(document.activeElement, '焦点留在全屏元素，不被拉回屏外浮层').toBe(unrelated)

    // 退出无关全屏（引擎先把焦点移交 body）：同样不把焦点拉回浮层
    document.body.focus()
    setFs(null)
    window.dispatchEvent(new Event('resize'))
    document.dispatchEvent(new Event('fullscreenchange'))
    await Promise.resolve()
    await Promise.resolve()
    expect(document.activeElement, '退出无关全屏后焦点仍不被拉回屏外浮层').toBe(document.body)
  })

  it('会话销毁后全屏跟踪监听成对摘除，无常驻 window / document 监听泄漏', () => {
    const addSpy = vi.spyOn(document, 'addEventListener')
    const removeSpy = vi.spyOn(document, 'removeEventListener')
    const winAddSpy = vi.spyOn(window, 'addEventListener')
    const winRemoveSpy = vi.spyOn(window, 'removeEventListener')
    try {
      const { el } = mountInFs()
      el.removeAttribute('visible')
      hostOf(el)!.shadowRoot!.querySelector('.dialog')!.dispatchEvent(new Event('transitionend'))
      el.remove()
      const addedFs = addSpy.mock.calls.filter(([type]) => type === 'fullscreenchange').length
      const removedFs = removeSpy.mock.calls.filter(([type]) => type === 'fullscreenchange').length
      expect({ added: addedFs, removed: removedFs }, 'document fullscreenchange 监听注册 1 次并成对摘除').toEqual({
        added: 1,
        removed: 1,
      })
      const addedWinFs = winAddSpy.mock.calls.filter(([type]) => type === 'fullscreenchange').length
      const removedWinFs = winRemoveSpy.mock.calls.filter(([type]) => type === 'fullscreenchange').length
      expect(
        { added: addedWinFs, removed: removedWinFs },
        'window 捕获 fullscreenchange 监听注册 1 次并成对摘除',
      ).toEqual({
        added: 1,
        removed: 1,
      })
    } finally {
      addSpy.mockRestore()
      removeSpy.mockRestore()
      winAddSpy.mockRestore()
      winRemoveSpy.mockRestore()
    }
  })

  describe('T82 幽灵拖拽回归（pointercancel 收尾）', () => {
    it('拖拽中 pointercancel 后停止跟随（无 pointerup 的幽灵拖拽）', async () => {
      const el = mount({ visible: '', draggable: '' })
      await Promise.resolve()
      const dialog = rootOf(el).querySelector<HTMLElement>('.dialog')!
      rootOf(el)
        .querySelector('.header')!
        .dispatchEvent(pointer('pointerdown', 0, 0))
      expect(el.hasAttribute('dragging')).toBe(true)
      document.dispatchEvent(pointer('pointermove', 60, 30))
      expect(dialog.style.left).toBe('60px')
      // 触摸被系统手势抢占：pointercancel（此后不会再来 pointerup）
      document.dispatchEvent(pointer('pointercancel', 60, 30))
      expect(el.hasAttribute('dragging'), 'cancel 后拖拽态清理').toBe(false)
      // 用户无按键移动鼠标（buttons: 0 的真实指针移动）：弹窗不得再跟随
      document.dispatchEvent(pointer('pointermove', 300, 200))
      expect(dialog.style.left, '幽灵拖拽：cancel 后不得再位移').toBe('60px')
      expect(dialog.style.top, '幽灵拖拽：cancel 后不得再位移').toBe('30px')
    })
  })
})

describe('size 别名等价（modal 尺寸预设）', () => {
  afterEach(() => {
    document.body.innerHTML = ''
    for (const h of document.querySelectorAll('.oas-portal-modal')) h.remove()
  })

  it('size="small"/"large" 分别等价预设 sm/lg（width 显式仍优先）', async () => {
    const a = mount({ visible: '', size: 'small' })
    const b = mount({ visible: '', size: 'large' })
    await Promise.resolve()
    expect((rootOf(a).querySelector('.dialog') as HTMLElement).style.width).toBe('400px')
    expect((rootOf(b).querySelector('.dialog') as HTMLElement).style.width).toBe('720px')
    const c = mount({ visible: '', size: 'small', width: '640px' })
    await Promise.resolve()
    expect((rootOf(c).querySelector('.dialog') as HTMLElement).style.width).toBe('640px')
  })
})
