import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { OASContextMenu } from './index.js'

const ITEMS = JSON.stringify([
  { label: '复制', value: 'copy' },
  { label: '粘贴', value: 'paste' },
])

function mount(): OASContextMenu {
  const el = new OASContextMenu()
  el.setAttribute('portal', 'off')
  el.setAttribute('items', ITEMS)
  el.innerHTML = `<div style="width:200px;height:100px">右键区域</div>`
  document.body.appendChild(el)
  return el
}

/** 内层 oas-menu 的影子根 */
function innerMenuRoot(el: OASContextMenu): ShadowRoot {
  const menu =
    (el.shadowRoot!.querySelector('oas-menu') as HTMLElement | null) ??
    (document.querySelector('.oas-portal-contextmenu')?.shadowRoot?.querySelector('oas-menu') as HTMLElement | null)
  return menu!.shadowRoot!
}

function anchor(el: OASContextMenu): HTMLElement {
  return (
    (el.shadowRoot!.querySelector('.menu-anchor') as HTMLElement | null) ??
    (document.querySelector('.oas-portal-contextmenu')?.shadowRoot!.querySelector('.menu-anchor') as HTMLElement)
  )
}

/** 构造带 touches 的 touch 事件（happy-dom 不完整支持 Touch，挂数组兜底） */
function touchEvent(type: string, touches: Array<{ clientX: number; clientY: number }>): TouchEvent {
  const e = new Event(type, { bubbles: true }) as unknown as TouchEvent
  Object.defineProperty(e, 'touches', { value: touches })
  return e
}

describe('OASContextMenu', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    vi.useRealTimers()
  })

  afterEach(() => {
    document.body.innerHTML = ''
    vi.useRealTimers()
  })

  it('contextmenu 事件打开菜单并定位到鼠标位置', async () => {
    const el = mount()
    const target = el.querySelector('div')!
    target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 120, clientY: 80 }))
    await Promise.resolve()
    expect(anchor(el).hasAttribute('hidden')).toBe(false)
    expect(anchor(el).getAttribute('style')).toContain('120px')
    expect(innerMenuRoot(el).querySelectorAll('[part="item"]').length).toBe(2)
  })

  it('选择菜单项派发 oas-select 并关闭', async () => {
    const el = mount()
    el.querySelector('div')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }))
    await Promise.resolve()
    let detail: unknown
    el.addEventListener('oas-select', (e: Event) => (detail = (e as CustomEvent).detail))
    ;(innerMenuRoot(el).querySelector('[part="item"]') as HTMLElement).click()
    expect(detail).toEqual({ value: 'copy' })
    expect(anchor(el).hasAttribute('hidden')).toBe(true)
  })

  it('Esc 关闭菜单', async () => {
    const el = mount()
    el.querySelector('div')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }))
    await Promise.resolve()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(anchor(el).hasAttribute('hidden')).toBe(true)
  })

  // ===== 打开后的键盘可达（真实缺陷：show 后不移焦、方向键不可用、Esc 不回焦） =====

  it('打开后焦点进入菜单容器（role=menu），方向键可高亮项', async () => {
    const el = mount()
    el.querySelector('div')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }))
    await Promise.resolve()
    const menu =
      (el.shadowRoot!.querySelector('oas-menu') as (HTMLElement & { shadowRoot: ShadowRoot }) | null) ??
      (document.querySelector('.oas-portal-contextmenu')?.shadowRoot?.querySelector('oas-menu') as
        | (HTMLElement & { shadowRoot: ShadowRoot })
        | null)!
    const list = menu.shadowRoot.activeElement as HTMLElement | null
    expect(list!.getAttribute('role'), '打开后焦点应落入内层菜单').toBe('menu')
    list!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }))
    expect(innerMenuRoot(el).querySelectorAll('[part="item"].active').length).toBe(1)
  })

  it('Esc 关闭后焦点回到触发源元素', async () => {
    const el = mount()
    const target = el.querySelector('div') as HTMLElement
    target.tabIndex = 0
    target.focus()
    target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }))
    await Promise.resolve()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
    expect(anchor(el).hasAttribute('hidden')).toBe(true)
    expect(document.activeElement, '回焦到右键触发源').toBe(target)
  })

  // C1 回归：焦点真实落在内层菜单上按 Esc，菜单无子菜单可收时零消费——
  // 事件冒泡到 document，由 context-menu 的共享 Esc 层关闭菜单并回焦触发源。
  it('焦点在内层菜单上按 Esc：菜单零消费，context-menu 层栈关闭并回焦触发源', async () => {
    const el = mount()
    const target = el.querySelector('div') as HTMLElement
    target.tabIndex = 0
    target.focus()
    target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }))
    await Promise.resolve()
    const menu = ((el.shadowRoot!.querySelector('oas-menu') as (HTMLElement & { shadowRoot: ShadowRoot }) | null) ??
      (document.querySelector('.oas-portal-contextmenu')?.shadowRoot?.querySelector('oas-menu') as
        | (HTMLElement & { shadowRoot: ShadowRoot })
        | null))!
    const list = menu.shadowRoot.activeElement as HTMLElement
    expect(list!.getAttribute('role'), '前置：焦点在内层菜单').toBe('menu')
    // composed: true 对齐真实浏览器（KeyboardEvent 恒 composed）；happy-dom 缺省 false
    // 不跨 shadow 传播，补齐才能模拟「焦点在 shadow 内 → 冒泡到 document 层栈」的真实路径。
    // 内层菜单零消费的可观察结果 = 层栈收到未被内层消费的 Esc（若菜单 preventDefault，
    // 层栈见 defaultPrevented 即跳过，context-menu 不会关）→ 菜单关闭且回焦触发源。
    const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, composed: true })
    list.dispatchEvent(e)
    expect(anchor(el).hasAttribute('hidden'), '外层 context-menu 共享 Esc 层关闭菜单（内层未吞 Esc）').toBe(true)
    expect(document.activeElement, '回焦到右键触发源').toBe(target)
  })

  describe('长按触发（移动端）', () => {
    it('长按默认 500ms 打开菜单并定位到触点', async () => {
      vi.useFakeTimers()
      const el = mount()
      const target = el.querySelector('div')!
      target.dispatchEvent(touchEvent('touchstart', [{ clientX: 100, clientY: 90 }]))
      vi.advanceTimersByTime(499)
      expect(anchor(el).hasAttribute('hidden')).toBe(true)
      vi.advanceTimersByTime(1)
      await Promise.resolve()
      expect(anchor(el).hasAttribute('hidden')).toBe(false)
      expect(anchor(el).getAttribute('style')).toContain('100px')
      expect(anchor(el).getAttribute('style')).toContain('90px')
    })

    it('long-press-delay 属性自定义长按时长', async () => {
      vi.useFakeTimers()
      const el = mount()
      el.setAttribute('long-press-delay', '200')
      const target = el.querySelector('div')!
      target.dispatchEvent(touchEvent('touchstart', [{ clientX: 50, clientY: 40 }]))
      vi.advanceTimersByTime(200)
      await Promise.resolve()
      expect(anchor(el).hasAttribute('hidden')).toBe(false)
    })

    it('property 写入 closeOnScroll / longPressDelay 后打开与长按不抛（内部方法改名防实例遮蔽）', async () => {
      vi.useFakeTimers()
      const el = mount()
      const rec = el as unknown as Record<string, unknown>
      // Vue/React 桥接的 camelCase property 会遮蔽同名私有方法；内部判定仍读 attribute
      rec.closeOnScroll = false
      rec.longPressDelay = 10
      const target = el.querySelector('div')!
      expect(() =>
        target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 30, clientY: 20 })),
      ).not.toThrow()
      await Promise.resolve()
      expect(anchor(el).hasAttribute('hidden')).toBe(false)
      // close-on-scroll 缺省 true：滚动关闭（property 写入不改变 attribute 通道语义）
      window.dispatchEvent(new Event('scroll'))
      expect(anchor(el).hasAttribute('hidden')).toBe(true)
      // long-press-delay 缺省 500ms：长按按属性通道触发
      target.dispatchEvent(touchEvent('touchstart', [{ clientX: 10, clientY: 10 }]))
      vi.advanceTimersByTime(499)
      expect(anchor(el).hasAttribute('hidden')).toBe(true)
      vi.advanceTimersByTime(1)
      await Promise.resolve()
      expect(anchor(el).hasAttribute('hidden')).toBe(false)
    })

    it('长按前大幅滑动视为滚动手势，不触发', async () => {
      vi.useFakeTimers()
      const el = mount()
      const target = el.querySelector('div')!
      target.dispatchEvent(touchEvent('touchstart', [{ clientX: 100, clientY: 90 }]))
      target.dispatchEvent(touchEvent('touchmove', [{ clientX: 150, clientY: 95 }]))
      vi.advanceTimersByTime(600)
      expect(anchor(el).hasAttribute('hidden')).toBe(true)
    })

    it('计时结束前抬手不触发', async () => {
      vi.useFakeTimers()
      const el = mount()
      const target = el.querySelector('div')!
      target.dispatchEvent(touchEvent('touchstart', [{ clientX: 100, clientY: 90 }]))
      target.dispatchEvent(touchEvent('touchend', []))
      vi.advanceTimersByTime(600)
      expect(anchor(el).hasAttribute('hidden')).toBe(true)
    })
  })

  describe('编程式定位', () => {
    it('show(x, y) 任意坐标打开菜单', () => {
      const el = mount()
      el.show(200, 150)
      expect(anchor(el).hasAttribute('hidden')).toBe(false)
      expect(anchor(el).getAttribute('style')).toContain('200px')
      expect(anchor(el).getAttribute('style')).toContain('150px')
    })

    it('已打开时 show(x, y) 重定位不闪关', () => {
      const el = mount()
      el.show(100, 100)
      let opened = 0
      let closed = 0
      el.addEventListener('oas-open-change', (e: Event) => {
        if ((e as CustomEvent).detail.open) opened++
        else closed++
      })
      el.show(300, 250)
      expect(anchor(el).getAttribute('style')).toContain('300px')
      expect(anchor(el).getAttribute('style')).toContain('250px')
      expect(opened).toBe(0)
      expect(closed).toBe(0)
    })

    it('close() 编程式关闭', () => {
      const el = mount()
      el.show(100, 100)
      expect(anchor(el).hasAttribute('hidden')).toBe(false)
      el.close()
      expect(anchor(el).hasAttribute('hidden')).toBe(true)
    })
  })

  describe('受控 open + oas-open-change', () => {
    it('open 属性受控开关菜单', () => {
      const el = mount()
      el.setAttribute('open', '')
      expect(anchor(el).hasAttribute('hidden')).toBe(false)
      el.removeAttribute('open')
      expect(anchor(el).hasAttribute('hidden')).toBe(true)
      el.setAttribute('open', '')
      expect(anchor(el).hasAttribute('hidden')).toBe(false)
    })

    it('open 变化派发 oas-open-change（detail.open 布尔）', () => {
      const el = mount()
      const changes: boolean[] = []
      el.addEventListener('oas-open-change', (e: Event) =>
        changes.push((e as CustomEvent<{ open: boolean }>).detail.open),
      )
      el.setAttribute('open', '')
      expect(changes).toEqual([true])
      el.removeAttribute('open')
      expect(changes).toEqual([true, false])
    })

    it('初始 open 不派发 oas-open-change（仅变化时）', () => {
      const el = new OASContextMenu()
      el.setAttribute('portal', 'off')
      el.setAttribute('open', '')
      el.setAttribute('items', ITEMS)
      document.body.appendChild(el)
      let called = 0
      el.addEventListener('oas-open-change', () => called++)
      el.removeAttribute('open')
      expect(called).toBe(1)
      el.setAttribute('open', '')
      expect(called).toBe(2)
    })

    it('右键触发也派发 oas-open-change', async () => {
      const el = mount()
      const changes: boolean[] = []
      el.addEventListener('oas-open-change', (e: Event) =>
        changes.push((e as CustomEvent<{ open: boolean }>).detail.open),
      )
      el.querySelector('div')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 50, clientY: 60 }))
      await Promise.resolve()
      expect(changes).toEqual([true])
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
      expect(changes).toEqual([true, false])
    })

    it('show(x, y) 触发也派发 oas-open-change', () => {
      const el = mount()
      const changes: boolean[] = []
      el.addEventListener('oas-open-change', (e: Event) =>
        changes.push((e as CustomEvent<{ open: boolean }>).detail.open),
      )
      el.show(100, 100)
      expect(changes).toEqual([true])
      el.close()
      expect(changes).toEqual([true, false])
    })
  })

  describe('右键别处关闭/重定位', () => {
    it('页面别处右键关闭已打开的菜单（避免多菜单并存）', () => {
      const el = mount()
      el.show(100, 100)
      expect(anchor(el).hasAttribute('hidden')).toBe(false)
      document.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 500, clientY: 400 }))
      expect(anchor(el).hasAttribute('hidden')).toBe(true)
    })

    it('组件自身区域内右键不关闭且重定位', () => {
      const el = mount()
      el.show(100, 100)
      el.querySelector('div')!.dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, clientX: 200, clientY: 180 }),
      )
      expect(anchor(el).hasAttribute('hidden')).toBe(false)
      expect(anchor(el).getAttribute('style')).toContain('200px')
    })

    it('外部点击关闭后再次右键可重新打开', async () => {
      const el = mount()
      const target = el.querySelector('div')!
      target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }))
      await Promise.resolve()
      document.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 999, clientY: 999 }))
      expect(anchor(el).hasAttribute('hidden')).toBe(true)
      target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 80, clientY: 70 }))
      await Promise.resolve()
      expect(anchor(el).hasAttribute('hidden')).toBe(false)
    })
  })

  describe('滚动关闭', () => {
    it('默认滚动页面关闭菜单（fixed 定位与滚动脱节修复）', () => {
      const el = mount()
      el.show(100, 100)
      expect(anchor(el).hasAttribute('hidden')).toBe(false)
      window.dispatchEvent(new Event('scroll'))
      expect(anchor(el).hasAttribute('hidden')).toBe(true)
    })

    it('close-on-scroll="false" 时滚动不关闭', () => {
      const el = mount()
      el.setAttribute('close-on-scroll', 'false')
      el.show(100, 100)
      window.dispatchEvent(new Event('scroll'))
      expect(anchor(el).hasAttribute('hidden')).toBe(false)
    })

    it('滚动关闭后菜单不再持有滚动监听（再次打开滚动仍关闭）', () => {
      const el = mount()
      el.show(100, 100)
      window.dispatchEvent(new Event('scroll'))
      el.show(100, 100)
      window.dispatchEvent(new Event('scroll'))
      expect(anchor(el).hasAttribute('hidden')).toBe(true)
    })
  })
})

// —— 子元素声明式通道（oas-context-menu-item / oas-context-menu-group / oas-context-menu-divider）——
// 与 menu 子元素通道同范式：items 属性显式设置时数据驱动优先，否则解析子元素收敛到同一渲染路径。
// 载体元素直接继承 menu 系数据载体（display:none + observedAttributes + render），宿主零重复实现。

/** 子元素通道挂载：light DOM 填右键区域 + 数据载体（不设 items 属性） */
function mountContextChild(html: string, attrs: Record<string, string> = {}): OASContextMenu {
  const el = document.createElement('oas-context-menu') as OASContextMenu
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  el.innerHTML = html
  document.body.appendChild(el)
  return el
}

describe('OASContextMenu 子元素声明式通道', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    vi.useRealTimers()
  })

  afterEach(() => {
    document.body.innerHTML = ''
    vi.useRealTimers()
  })

  it('基础：普通项/分组/divider/嵌套子菜单混排解析渲染，右键打开后菜单项齐全、点击选中事件 detail 与 items 通道一致', async () => {
    const el = mountContextChild(`
      <div>右键区域</div>
      <oas-context-menu-group label="剪贴板">
        <oas-context-menu-item value="copy">复制</oas-context-menu-item>
        <oas-context-menu-item value="paste">粘贴</oas-context-menu-item>
      </oas-context-menu-group>
      <oas-context-menu-divider></oas-context-menu-divider>
      <oas-context-menu-item value="edit">编辑
        <oas-context-menu-item value="select-all">全选</oas-context-menu-item>
      </oas-context-menu-item>
    `)
    el.querySelector('div')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }))
    await Promise.resolve()
    const root = innerMenuRoot(el)
    // 分组标题 + 组内子项 + divider + 嵌套项（顶层 item = 复制/粘贴/编辑）
    expect(root.querySelector<HTMLElement>('[part="group"]')!.textContent).toBe('剪贴板')
    const menuChildren = [...root.querySelector('.menu')!.children]
    expect(menuChildren.filter((c) => c.classList.contains('item')).length).toBe(3)
    expect(menuChildren.filter((c) => c.classList.contains('divider')).length).toBe(1)
    // 嵌套子菜单 hover 展开出子项（与 items 通道一致）
    const edit = root.querySelector<HTMLElement>('[part="item"][data-value="edit"]')!
    expect(edit.getAttribute('role')).toBe('menuitem')
    edit.dispatchEvent(new MouseEvent('mouseenter'))
    expect(edit.getAttribute('aria-expanded')).toBe('true')
    expect(root.querySelectorAll('[part="item"][data-value="select-all"]').length).toBe(1)
    // 点击选中事件 detail 与 items 通道一致（{ value } + 关闭）
    let detail: unknown
    el.addEventListener('oas-select', (e: Event) => (detail = (e as CustomEvent).detail))
    ;(root.querySelector('[part="item"][data-value="copy"]') as HTMLElement).click()
    expect(detail).toEqual({ value: 'copy' })
    expect(anchor(el).hasAttribute('hidden')).toBe(true)
  })

  it('items 属性显式设置时优先（子元素被忽略）', async () => {
    const el = mountContextChild(
      `<div>右键区域</div><oas-context-menu-item value="home">首页</oas-context-menu-item>`,
      { items: JSON.stringify([{ label: '数据项', value: 'data' }]) },
    )
    el.querySelector('div')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }))
    await Promise.resolve()
    const labels = [...innerMenuRoot(el).querySelectorAll('[part="item"] .label')].map((l) => l.textContent)
    expect(labels).toEqual(['数据项'])
    expect(innerMenuRoot(el).querySelector('[data-value="home"]')).toBeNull()
  })

  it('共享子元素解析函数在 context-menu 标签集下的接线：value/disabled/icon 字段全等 + group 嵌套 + divider 分支', async () => {
    const el = mountContextChild(
      `<div>右键区域</div>
       <oas-context-menu-item value="save" disabled icon="check">保存</oas-context-menu-item>
       <oas-context-menu-group label="更多">
         <oas-context-menu-item value="more1">更多一</oas-context-menu-item>
       </oas-context-menu-group>
       <oas-context-menu-divider></oas-context-menu-divider>`,
      { portal: 'off' },
    )
    el.querySelector('div')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }))
    await Promise.resolve()
    const menuEl = el.shadowRoot!.querySelector('oas-menu') as HTMLElement
    const itemsAttr = menuEl.getAttribute('items')
    expect(typeof itemsAttr).toBe('string')
    expect(JSON.parse(itemsAttr!)).toEqual([
      { label: '保存', value: 'save', disabled: true, icon: 'check' },
      {
        type: 'group',
        label: '更多',
        children: [{ label: '更多一', value: 'more1' }],
      },
      { type: 'divider' },
    ])
    // 真实渲染同步核对：内层菜单按解析出的项与分组标签渲染
    const root = innerMenuRoot(el)
    expect(root.querySelector<HTMLElement>('[part="group"]')!.textContent).toBe('更多')
    expect(root.querySelectorAll('[part="item"][data-value="save"]').length).toBe(1)
  })

  it('属性映射：checkbox 勾选 / danger 红字 / href 链接项 / loading / disabled', async () => {
    const el = mountContextChild(`
      <div>右键区域</div>
      <oas-context-menu-item value="grid" kind="checkbox">网格线</oas-context-menu-item>
      <oas-context-menu-item value="del" danger>删除</oas-context-menu-item>
      <oas-context-menu-item value="docs" href="/guide" target="_blank" rel="noopener">文档</oas-context-menu-item>
      <oas-context-menu-item value="save" loading>加载中</oas-context-menu-item>
      <oas-context-menu-item value="off" disabled>禁用</oas-context-menu-item>
    `)
    el.querySelector('div')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }))
    await Promise.resolve()
    const root = innerMenuRoot(el)
    // checkbox：menuitemcheckbox + 方块勾选框
    const grid = root.querySelector<HTMLElement>('[part="item"][data-value="grid"]')!
    expect(grid.getAttribute('role')).toBe('menuitemcheckbox')
    expect(grid.querySelectorAll('.check--box').length).toBe(1)
    // danger 红字类
    expect(root.querySelector('[data-value="del"]')!.classList.contains('danger')).toBe(true)
    // href 链接项渲染为 <a>
    const docs = root.querySelector<HTMLAnchorElement>('[part="item"][data-value="docs"]')!
    expect(docs.tagName).toBe('A')
    expect(docs.getAttribute('href')).toBe('/guide')
    expect(docs.getAttribute('target')).toBe('_blank')
    expect(docs.getAttribute('rel')).toBe('noopener')
    // loading：spinner + aria-busy + 禁点
    const save = root.querySelector<HTMLElement>('[part="item"][data-value="save"]')!
    expect(save.classList.contains('loading')).toBe(true)
    expect(save.getAttribute('aria-busy')).toBe('true')
    expect(save.getAttribute('aria-disabled')).toBe('true')
    expect(save.querySelectorAll('.spin').length).toBe(1)
    // disabled 禁点
    const off = root.querySelector<HTMLElement>('[part="item"][data-value="off"]')!
    expect(off.getAttribute('aria-disabled')).toBe('true')
    // loading/disabled 点击不派发 select
    let detail: unknown
    el.addEventListener('oas-select', (e: Event) => (detail = (e as CustomEvent).detail))
    save.click()
    off.click()
    expect(detail).toBeUndefined()
    // checkbox 点击：勾选写回内层菜单 value（数组），宿主转发 { value }（与 items 通道一致）
    grid.click()
    expect(detail).toMatchObject({ value: 'grid' })
    expect(
      innerMenuRoot(el).querySelector<HTMLElement>('[part="item"][data-value="grid"]')!.getAttribute('aria-checked'),
    ).toBe('true')
    // checkbox 勾选切换写回宿主 value（勾选态跨开合保留——修复前不写回致勾选态丢失，
    // kind=checkbox 形同虚设）；普通项/action 项不写回（纯事件语义不变）
    expect(el.getAttribute('value')).toBe('["grid"]')
  })

  it('MutationObserver：运行时 append oas-context-menu-item 后菜单刷新出现新项', async () => {
    const el = mountContextChild(`
      <div>右键区域</div>
      <oas-context-menu-item value="copy">复制</oas-context-menu-item>
    `)
    el.querySelector('div')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }))
    await Promise.resolve()
    expect(innerMenuRoot(el).querySelectorAll('[part="item"]').length).toBe(1)
    const item = document.createElement('oas-context-menu-item')
    item.setAttribute('value', 'paste')
    item.textContent = '粘贴'
    el.appendChild(item)
    await new Promise((r) => setTimeout(r, 0))
    expect(innerMenuRoot(el).querySelectorAll('[part="item"]').length).toBe(2)
    expect(innerMenuRoot(el).querySelectorAll('[part="item"][data-value="paste"]').length).toBe(1)
  })

  it('右键打开定位 + Escape 关闭不受影响（子元素通道下同样走定位/Esc 关闭路径）', async () => {
    const el = mountContextChild(`
      <div>右键区域</div>
      <oas-context-menu-item value="copy">复制</oas-context-menu-item>
    `)
    el.querySelector('div')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 120, clientY: 80 }))
    await Promise.resolve()
    expect(anchor(el).hasAttribute('hidden')).toBe(false)
    expect(anchor(el).getAttribute('style')).toContain('120px')
    expect(anchor(el).getAttribute('style')).toContain('80px')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(anchor(el).hasAttribute('hidden')).toBe(true)
  })
})

describe('oas-context-menu kind=checkbox 勾选项链路（value 下传/写回/不收起）', () => {
  const KIND_ITEMS = JSON.stringify([
    { label: '网格线', value: 'grid', kind: 'checkbox' },
    { label: '标尺', value: 'ruler', kind: 'checkbox' },
    { label: '删除', value: 'del', kind: 'action', danger: true },
  ])
  function mountKind(value?: string): OASContextMenu {
    const el = new OASContextMenu()
    el.setAttribute('portal', 'off')
    el.setAttribute('items', KIND_ITEMS)
    if (value) el.setAttribute('value', value)
    el.innerHTML = '<div style="width:200px;height:100px">右键区域</div>'
    document.body.appendChild(el)
    return el
  }
  const innerMenu = (el: OASContextMenu): HTMLElement | null => el.shadowRoot!.querySelector('oas-menu')

  it('宿主 value 下传内层 menu（初始勾选态回显）', () => {
    const el = mountKind('["grid"]')
    el.show(10, 10)
    expect(innerMenu(el)!.getAttribute('value'), '内层 menu value 应随打开下传').toBe('["grid"]')
  })

  it('checkbox 勾选切换：写回宿主 value + 转发 detail 带 checked + 不收起菜单', async () => {
    const el = mountKind('["grid"]')
    el.show(10, 10)
    let detail: unknown = null
    el.addEventListener('oas-select', (e) => (detail = (e as CustomEvent).detail))
    // 经内层 menu 的真实选择链路（checkbox 项）
    const menu = innerMenu(el)!
    const ruler = [...menu.shadowRoot!.querySelectorAll<HTMLElement>('[role="menuitemcheckbox"]')].find((i) =>
      i.textContent?.includes('标尺'),
    )!
    ruler.click()
    expect(el.getAttribute('value'), '勾选标尺后宿主 value 写回双勾选').toBe('["grid","ruler"]')
    expect((detail as { value: string; checked: boolean }).value).toBe('ruler')
    expect((detail as { checked: boolean }).checked).toBe(true)
    expect(el.hasAttribute('open'), 'checkbox 切换不收起').toBe(true)
    // 再点取消勾选（写回触发宿主 update → 内层重建——等一拍再取新节点）
    await new Promise((r) => setTimeout(r, 0))
    const menu2 = innerMenu(el)!
    const ruler2 = [...menu2.shadowRoot!.querySelectorAll<HTMLElement>('[role="menuitemcheckbox"]')].find((i) =>
      i.textContent?.includes('标尺'),
    )!
    ruler2.click()
    expect(el.getAttribute('value'), '再次点击取消勾选').toBe('["grid"]')
  })

  it('打开期间宿主受控改 value：内层 menu 勾选集即时跟随（value 入 observedAttributes）', async () => {
    const el = mountKind('["grid"]')
    el.show(10, 10)
    el.setAttribute('value', '["ruler"]')
    await new Promise((r) => setTimeout(r, 0))
    expect(innerMenu(el)!.getAttribute('value'), '受控改写即时下传').toBe('["ruler"]')
  })

  it('action 项：不触碰 value，仅转发并关闭', () => {
    const el = mountKind('["grid"]')
    el.show(10, 10)
    let detail: unknown = null
    el.addEventListener('oas-select', (e) => (detail = (e as CustomEvent).detail))
    const menu = innerMenu(el)!
    const del = [...menu.shadowRoot!.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((i) =>
      i.textContent?.includes('删除'),
    )!
    del.click()
    expect(el.getAttribute('value'), 'action 项不改宿主 value').toBe('["grid"]')
    expect((detail as { value: string }).value).toBe('del')
    expect(el.hasAttribute('open'), 'action 项点击后关闭').toBe(false)
  })
})

// ===== 二次断连：全局监听幂等移除 =====
//
// 基类 onCleanup 首次 disconnect 执行后清空；重连后的 update() 会重新挂
// document click/contextmenu 与 window scroll，二次 disconnect 必须再摘一次。
describe('OASContextMenu 二次断连全局监听清理', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    vi.useRealTimers()
  })

  afterEach(() => {
    document.body.innerHTML = ''
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('重连后再断开：document click/contextmenu 与 window scroll 监听被移除', () => {
    const el = mount()
    el.show(10, 10)
    el.remove()
    document.body.appendChild(el) // 重连：update 重新挂载全局监听
    const docRemove = vi.spyOn(document, 'removeEventListener')
    const winRemove = vi.spyOn(window, 'removeEventListener')
    el.remove()
    expect(docRemove).toHaveBeenCalledWith('click', expect.any(Function), true)
    expect(docRemove).toHaveBeenCalledWith('contextmenu', expect.any(Function))
    expect(winRemove).toHaveBeenCalledWith('scroll', expect.any(Function), true)
  })

  it('二次断开后 document click 不再关闭菜单（监听确实摘除）', () => {
    const el = mount()
    el.show(10, 10)
    el.remove()
    document.body.appendChild(el)
    el.remove()
    document.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(el.hasAttribute('open'), '残留监听会关闭菜单').toBe(true)
  })
})

// ===== visualViewport 可视带（offsetTop / offsetLeft）：视口定位回退按可见带夹取 =====

describe('OASContextMenu visualViewport 可视带', () => {
  const savedVv = Object.getOwnPropertyDescriptor(window, 'visualViewport')

  function stubAnchorRect(el: OASContextMenu, w = 160, h = 180): void {
    const a = anchor(el)
    a.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: w, bottom: h, width: w, height: h, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect
  }

  afterEach(() => {
    document.body.innerHTML = ''
    if (savedVv) Object.defineProperty(window, 'visualViewport', savedVv)
    else delete (window as { visualViewport?: unknown }).visualViewport
  })

  it('offsetTop=120、height=380：菜单下落点按可视带 [120, 500] 判定回退', () => {
    Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 700, configurable: true })
    Object.defineProperty(window, 'visualViewport', {
      value: { width: 800, height: 380, offsetLeft: 0, offsetTop: 120, scale: 1 },
      configurable: true,
      writable: true,
    })
    const el = mount()
    stubAnchorRect(el)
    el.show(700, 300)
    // 落点下缘 300 + 180 = 480 <= 带底 500 → 保持 300
    // （旧实现按 height=380：480 > 380 → 回退 300 - 180 = 120）
    expect(anchor(el).style.top).toBe('300px')
    // 右缘 700 + 160 = 860 > 带右 800 → 回退到 x - width = 540
    expect(anchor(el).style.left).toBe('540px')
    el.close()
  })

  it('offsetLeft=40：水平回退按可视带右缘 [40, 800] 判定', () => {
    Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 700, configurable: true })
    Object.defineProperty(window, 'visualViewport', {
      value: { width: 760, height: 380, offsetLeft: 40, offsetTop: 120, scale: 1 },
      configurable: true,
      writable: true,
    })
    const el = mount()
    stubAnchorRect(el)
    el.show(620, 300)
    // 620 + 160 = 780 <= 带右 40 + 760 = 800 → 保持 620（旧按 width=760：780 > 760 → 回退 460）
    expect(anchor(el).style.left).toBe('620px')
    expect(anchor(el).style.top).toBe('300px')
    el.close()
  })
})
