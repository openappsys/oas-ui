import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { OASTabs } from './index.js'

// 插槽脏版本号机制（slot="label" / "icon" / "close-icon"）：
// 1) 结构签名以「元素身份 token + 脏版本号」承载插槽内容——update（含每次切换激活）不再
//    逐次序列化 innerHTML（此前 3×N 次读取/次，20 个带 SVG 图标的标签切换即数十 KB 字符串）；
// 2) MutationObserver 增听 characterData：宿主改写插槽文本/子内容即时刷新标签（此前要等
//    下次切换激活才由 innerHTML 懒比对发现）。

/** MutationObserver 回调为微任务：先冲微任务队列再冲宏任务，两段冲刷确保回调落定 */
async function flush(): Promise<void> {
  await Promise.resolve()
  await new Promise((r) => setTimeout(r, 0))
}

function mountSlot(attrs: Record<string, string> = {}): OASTabs {
  const el = new OASTabs()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  el.innerHTML = `
    <oas-tab-panel label="标签一" value="a"><span slot="label">旧名</span><p>内容一</p></oas-tab-panel>
    <oas-tab-panel label="标签二" value="b"><span slot="icon">★</span><p>内容二</p></oas-tab-panel>
  `
  document.body.appendChild(el)
  return el
}

function tabOf(el: OASTabs, value: string): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>(`[role="tab"][data-value="${value}"]`)!
}

function labelSpanOf(el: OASTabs): HTMLElement {
  return el.querySelector<HTMLElement>('oas-tab-panel[value="a"] > span[slot="label"]')!
}

describe('OASTabs 插槽脏版本号（即时刷新 + 零 innerHTML 序列化）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('宿主改写插槽 textContent：无需切换激活，标签即时刷新', async () => {
    const el = mountSlot()
    expect(tabOf(el, 'a').textContent).toContain('旧名')
    labelSpanOf(el).textContent = '新名'
    await flush()
    expect(tabOf(el, 'a').textContent).toContain('新名')
    expect(tabOf(el, 'a').textContent).not.toContain('旧名')
  })

  it('宿主改写插槽 innerHTML（子节点替换）：无需切换激活，标签即时刷新', async () => {
    const el = mountSlot()
    labelSpanOf(el).innerHTML = '<b>富文本新名</b>'
    await flush()
    expect(tabOf(el, 'a').querySelector('.tab-label')!.querySelectorAll('b').length).toBe(1)
    expect(tabOf(el, 'a').textContent).toContain('富文本新名')
  })

  it('插槽内文本节点 data 直改（characterData）：无需切换激活，标签即时刷新', async () => {
    const el = mountSlot()
    const textNode = labelSpanOf(el).firstChild as Text
    textNode.data = '直改文本'
    await flush()
    expect(tabOf(el, 'a').textContent).toContain('直改文本')
  })

  it('多次切换激活：插槽元素 innerHTML getter 零读取（签名用版本号，不再序列化 HTML）', async () => {
    const el = mountSlot()
    const spanA = labelSpanOf(el)
    const spanB = el.querySelector<HTMLElement>('oas-tab-panel[value="b"] > span[slot="icon"]')!
    const readA = vi.spyOn(spanA, 'innerHTML', 'get')
    const readB = vi.spyOn(spanB, 'innerHTML', 'get')
    readA.mockClear()
    readB.mockClear()
    tabOf(el, 'b').click()
    tabOf(el, 'a').click()
    tabOf(el, 'b').click()
    expect(readA.mock.calls.length, 'label 插槽零序列化').toBe(0)
    expect(readB.mock.calls.length, 'icon 插槽零序列化').toBe(0)
    // 切换真实生效（复用路径状态未坏）
    expect(tabOf(el, 'b').getAttribute('aria-selected')).toBe('true')
    expect(tabOf(el, 'a').getAttribute('aria-selected')).toBe('false')
  })

  it('closable 下 slot="close-icon" 内容改写即时刷新关闭钮', async () => {
    const el = mountSlot({ closable: '' })
    const panel = el.querySelector<HTMLElement>('oas-tab-panel[value="a"]')!
    const icon = document.createElement('span')
    icon.setAttribute('slot', 'close-icon')
    icon.textContent = '✕✕'
    panel.appendChild(icon)
    await flush()
    expect(tabOf(el, 'a').querySelector('.tab-close')!.textContent).toContain('✕✕')
    icon.textContent = '删除'
    await flush()
    expect(tabOf(el, 'a').querySelector('.tab-close')!.textContent).toContain('删除')
  })

  it('面板默认插槽内容区自治：深处文本/子节点变化不重建标签按钮', async () => {
    const el = mountSlot()
    await flush()
    const btnA = tabOf(el, 'a')
    const p = el.querySelector<HTMLElement>('oas-tab-panel[value="a"] > p')!
    // 深处 childList（子节点替换）
    p.textContent = '内容一改'
    await flush()
    expect(tabOf(el, 'a'), '内容区 childList 不重建标签钮').toBe(btnA)
    // 深处 characterData（既有文本节点直改）
    const textNode = p.firstChild as Text
    textNode.data = '内容一再改'
    await flush()
    expect(tabOf(el, 'a'), '内容区 characterData 不重建标签钮').toBe(btnA)
    // 标签文案仍是插槽克隆，未被内容区变化扰动
    expect(tabOf(el, 'a').textContent).toContain('旧名')
  })

  it('断开重连后插槽脏标记仍生效（onReconnect 重建 observer 口径一致）', async () => {
    const el = mountSlot()
    el.remove()
    document.body.appendChild(el)
    labelSpanOf(el).textContent = '重连新名'
    await flush()
    expect(tabOf(el, 'a').textContent).toContain('重连新名')
  })

  it('items 驱动模式：切换激活有限收敛、渲染正常（无 observer 循环）', async () => {
    const el = new OASTabs()
    el.setAttribute(
      'items',
      JSON.stringify([
        { label: '一', value: 'a' },
        { label: '二', value: 'b' },
      ]),
    )
    document.body.appendChild(el)
    await flush()
    expect(el.shadowRoot!.querySelectorAll('[role="tab"]').length).toBe(2)
    tabOf(el, 'b').click()
    await flush()
    tabOf(el, 'a').click()
    await flush()
    expect(tabOf(el, 'a').getAttribute('aria-selected')).toBe('true')
    expect(el.shadowRoot!.querySelectorAll('[role="tab"]').length).toBe(2)
  })

  it('嵌套 tabs：内层插槽文本变化内层即时刷新、外层标签钮不受扰动', async () => {
    const outer = new OASTabs()
    outer.innerHTML = `
      <oas-tab-panel label="外一" value="o1">
        <oas-tabs>
          <oas-tab-panel label="内一" value="i1"><span slot="label">内旧名</span><p>内内容</p></oas-tab-panel>
          <oas-tab-panel label="内二" value="i2"><p>内二内容</p></oas-tab-panel>
        </oas-tabs>
      </oas-tab-panel>
      <oas-tab-panel label="外二" value="o2"><p>外二内容</p></oas-tab-panel>
    `
    document.body.appendChild(outer)
    const outerBtn = tabOf(outer, 'o1')
    const inner = outer.querySelector('oas-tabs') as OASTabs
    const innerSpan = inner.querySelector<HTMLElement>('span[slot="label"]')!
    innerSpan.textContent = '内新名'
    await flush()
    expect(tabOf(inner, 'i1').textContent).toContain('内新名')
    expect(tabOf(outer, 'o1'), '外层标签钮不因内层插槽变化重建').toBe(outerBtn)
  })

  it('panel-mode=destroy 暂存/恢复往返：切换有限收敛、插槽克隆恢复（无 ping-pong）', async () => {
    const el = mountSlot({ 'panel-mode': 'destroy' })
    await flush()
    tabOf(el, 'b').click()
    await flush()
    tabOf(el, 'a').click()
    await flush()
    expect(tabOf(el, 'a').getAttribute('aria-selected')).toBe('true')
    // 往返后插槽克隆恢复（暂存内容回填 + 重建克隆）
    expect(tabOf(el, 'a').textContent).toContain('旧名')
  })
})

// ===== 复审修复批：observer 批处理不早退丢弃 / 插槽后代属性追踪 / slot 动态改名 / 重连补脏标记 =====
describe('OASTabs 插槽追踪完备性（复审修复）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('同批混合变更：宿主级插槽元素 append 不吞并同批插槽文本修改（无早退丢弃）', async () => {
    const el = mountSlot()
    // 记录 1：宿主直接子级带 slot 属性（childList target===this 路径）
    const actionsEl = document.createElement('i')
    actionsEl.setAttribute('slot', 'actions')
    el.appendChild(actionsEl)
    // 记录 2：同批的 label 插槽文本修改——早退实现下被静默丢弃，标签永久陈旧
    labelSpanOf(el).textContent = '同批新名'
    await flush()
    expect(tabOf(el, 'a').textContent, '同批后续插槽修改必须生效').toContain('同批新名')
  })

  it('同批混合变更：同值 panel label setAttribute 不吞并同批插槽文本修改', async () => {
    const el = mountSlot()
    const panelA = el.querySelector<HTMLElement>('oas-tab-panel[value="a"]')!
    // 记录 1：attributes on panel（同值 setAttribute 仍产出记录；签名不变走复用）
    panelA.setAttribute('label', panelA.getAttribute('label')!)
    // 记录 2：同批的 label 插槽文本修改
    labelSpanOf(el).textContent = '同批新名二'
    await flush()
    expect(tabOf(el, 'a').textContent, '同批后续插槽修改必须生效').toContain('同批新名二')
  })

  it('插槽后代元素属性变更（class）：即时刷新克隆', async () => {
    const el = mountSlot()
    const b = el.querySelector<HTMLElement>('oas-tab-panel[value="b"]')!
    const wrap = document.createElement('span')
    wrap.setAttribute('slot', 'label')
    const inner = document.createElement('b')
    inner.className = 'old'
    inner.textContent = '后代名'
    wrap.appendChild(inner)
    b.appendChild(wrap)
    await flush()
    expect(tabOf(el, 'b').querySelector('.tab-label b')!.getAttribute('class')).toBe('old')
    inner.setAttribute('class', 'new')
    await flush()
    expect(tabOf(el, 'b').querySelector('.tab-label b')!.getAttribute('class'), '插槽后代属性变更后克隆应同步').toBe(
      'new',
    )
  })

  it('插槽后代元素属性变更（oas-icon name）：即时刷新克隆', async () => {
    const el = mountSlot()
    // panelB 无 label 插槽（只有 icon 插槽）：label 位由 oas-icon 补入
    const panelB = el.querySelector<HTMLElement>('oas-tab-panel[value="b"]')!
    const icon = document.createElement('oas-icon')
    icon.setAttribute('name', 'star')
    panelB.appendChild(icon)
    icon.setAttribute('slot', 'label')
    await flush()
    expect(tabOf(el, 'b').querySelector('.tab-label oas-icon')!.getAttribute('name')).toBe('star')
    icon.setAttribute('name', 'heart')
    await flush()
    expect(
      tabOf(el, 'b').querySelector('.tab-label oas-icon')!.getAttribute('name'),
      '插槽后代属性变更后克隆应同步',
    ).toBe('heart')
  })

  it('动态 slot 属性新增（无 → label）：标签即时改用该元素', async () => {
    const el = new OASTabs()
    el.innerHTML = `
      <oas-tab-panel label="标签一" value="a"><b>动态插槽</b><p>内容一</p></oas-tab-panel>
      <oas-tab-panel label="标签二" value="b"><p>内容二</p></oas-tab-panel>
    `
    document.body.appendChild(el)
    const b = el.querySelector<HTMLElement>('oas-tab-panel[value="a"] > b')!
    // 初始无 slot：标签显示属性文本
    expect(tabOf(el, 'a').querySelector('.tab-label')!.textContent).toBe('标签一')
    b.setAttribute('slot', 'label')
    await flush()
    expect(tabOf(el, 'a').querySelector('.tab-label')!.textContent, 'slot 新增后标签应改用该元素').toBe('动态插槽')
  })

  it('动态 slot 属性改名（label → icon）：标签回落属性文本、图标位出现克隆', async () => {
    const el = new OASTabs()
    el.innerHTML = `
      <oas-tab-panel label="标签一" value="a"><b slot="label">改名前</b><p>内容一</p></oas-tab-panel>
      <oas-tab-panel label="标签二" value="b"><p>内容二</p></oas-tab-panel>
    `
    document.body.appendChild(el)
    const b = el.querySelector<HTMLElement>('oas-tab-panel[value="a"] > b')!
    expect(tabOf(el, 'a').querySelector('.tab-label')!.textContent).toBe('改名前')
    b.setAttribute('slot', 'icon')
    await flush()
    expect(tabOf(el, 'a').querySelector('.tab-label')!.textContent, 'label 插槽移除后回落属性文本').toBe('标签一')
    expect(tabOf(el, 'a').querySelector('.tab-icon')!.textContent, 'icon 插槽应接管该元素').toBe('改名前')
  })

  it('嵌套 [slot] 标记：内层标记不属扫描面时继续上溯命中外层插槽', async () => {
    const el = new OASTabs()
    el.innerHTML = `
      <oas-tab-panel label="标签一" value="a"><span slot="label"><i slot="label">内层名</i></span><p>内容一</p></oas-tab-panel>
      <oas-tab-panel label="标签二" value="b"><p>内容二</p></oas-tab-panel>
    `
    document.body.appendChild(el)
    const inner = el.querySelector<HTMLElement>('span[slot="label"] > i')!
    inner.textContent = '改内层'
    await flush()
    // 内层 i[slot=label] 的父是 span（非面板）——不属本实例扫描面时应上溯命中外层 span[slot=label]
    expect(tabOf(el, 'a').textContent, '外层插槽应随内层内容变化刷新').toContain('改内层')
  })

  it('断连期间改写插槽内容：重连后立即为新文案（重连补脏标记）', () => {
    const el = mountSlot()
    const span = labelSpanOf(el)
    el.remove()
    span.textContent = '脱机新名'
    document.body.appendChild(el)
    // 重连流程同步完成（onReconnect 补脏标记 → update 重建），无需切换激活、无需 flush
    expect(tabOf(el, 'a').textContent, '断连期间的插槽改写应在重连时立即生效').toContain('脱机新名')
  })
})

// ===== 终审收口批：editable 白名单补齐 / 嵌套 panel 属性不误触外层 / 重建保留滚动位置 =====
describe('OASTabs 终审收口（editable / 嵌套精度 / 滚动保留）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('宿主运行时增删面板 editable：签名即时失效刷新（白名单覆盖）', async () => {
    const el = mountSlot()
    const panelA = el.querySelector<HTMLElement>('oas-tab-panel[value="a"]')!
    const btnFirst = tabOf(el, 'a')
    panelA.setAttribute('editable', '')
    await flush()
    const btnSecond = tabOf(el, 'a')
    expect(btnSecond, 'editable 新增应触发重建（签名含 editable）').not.toBe(btnFirst)
    panelA.removeAttribute('editable')
    await flush()
    expect(tabOf(el, 'a'), 'editable 移除应再次触发重建').not.toBe(btnSecond)
  })

  it('嵌套内层面板属性变更：外层 update 不被误触（panel 命中收窄至直接子面板）', async () => {
    const outer = new OASTabs()
    outer.innerHTML = `
      <oas-tab-panel label="外一" value="o1">
        <oas-tabs>
          <oas-tab-panel label="内一" value="i1"><p>内一</p></oas-tab-panel>
          <oas-tab-panel label="内二" value="i2"><p>内二</p></oas-tab-panel>
        </oas-tabs>
      </oas-tab-panel>
      <oas-tab-panel label="外二" value="o2"><p>外二</p></oas-tab-panel>
    `
    document.body.appendChild(outer)
    const inner = outer.querySelector('oas-tabs') as OASTabs
    const updateSpy = vi.spyOn(outer as unknown as { update: () => void }, 'update')
    updateSpy.mockClear()
    const innerPanel = inner.querySelector('oas-tab-panel[value="i1"]')!
    innerPanel.setAttribute('label', '内一改')
    await flush()
    expect(updateSpy.mock.calls.length, '内层面板属性变更不应误触外层 update').toBe(0)
    // 内层自身照常刷新（spy 包装不改变原实现）
    expect(tabOf(inner, 'i1').textContent).toContain('内一改')
  })

  it('结构重建保留 tablist 滚动位置（重连/增删面板不再把横向滚动归零）', async () => {
    const el = mountSlot()
    const tablist = el.shadowRoot!.querySelector('.tablist') as HTMLElement
    // happy-dom 不模拟「清空子节点 → scrollLeft 钳制归零」：用带状态记录的属性描述符
    // 观测组件行为契约——重建时读取旧值保存、重建后恢复写回
    let storedLeft = 120
    let storedTop = 30
    const writes: string[] = []
    Object.defineProperty(tablist, 'scrollLeft', {
      configurable: true,
      get: () => storedLeft,
      set: (v) => {
        writes.push(`scrollLeft:${v}`)
        storedLeft = v
      },
    })
    Object.defineProperty(tablist, 'scrollTop', {
      configurable: true,
      get: () => storedTop,
      set: (v) => {
        writes.push(`scrollTop:${v}`)
        storedTop = v
      },
    })
    // 触发结构重建（签名失效 → rebuildTabs）
    el.querySelector<HTMLElement>('oas-tab-panel[value="a"]')!.setAttribute('label', '触发重建')
    await flush()
    expect(
      writes.includes('scrollLeft:120'),
      `重建后应恢复横向滚动位置（实际写入：${writes.join(', ') || '无'}）`,
    ).toBe(true)
    expect(writes.includes('scrollTop:30'), '重建后应恢复纵向滚动位置').toBe(true)
    expect(storedLeft).toBe(120)
    expect(storedTop).toBe(30)
  })
})
