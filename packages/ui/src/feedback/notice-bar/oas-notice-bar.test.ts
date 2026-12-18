import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setLocale } from '@oas-ui/i18n'
import { OASNoticeBar } from './index.js'

import { readShadowStyleText } from '@oas-ui/core/styles'
/**
 * oas-notice-bar（移动原生形态批，feedback 族）—— 通告栏。
 *
 * 设计前必答清单（AGENTS.md 六问）：
 * 1. 取消路径：关闭按钮 → oas-close → 自隐藏（退场过渡）；宿主设 open 属性可恢复显示
 *    （组件关闭时自移除 open，恢复 = 宿主重设）。轮播计时器/退场计时器经 onCleanup 清理，
 *    断开连接零孤儿定时器；重连后轮播自动恢复（连接态指纹变化触发计时器重启）。
 * 2. 属性默认值：type=info（非法回落）；icon 缺省按 type 取默认图标、icon="none" 不显示；
 *    closable/scrollable 缺省关；items 缺省走默认插槽单条内容；interval 缺省 4000（非法回退）；
 *    action-text 缺省无 action；href 缺省 button 形态；open 缺省可见。
 * 3. 多步交互失败点：items JSON 非法/非数组/空 → 回退插槽内容；interval 非法 → 4000；
 *    关闭退场中重复点击不重复派发（closing 防重入）；单条 items 不启动轮播计时器；
 *    prefers-reduced-motion 下不自动轮播、关闭跳过过渡。
 * 4. 破坏性选项：无破坏性操作；关闭是显式动作且可恢复（open）。
 * 5. 键盘/ARIA：容器 role="region" + aria-label（i18n）；关闭按钮 aria-label（i18n）+
 *    focus-visible 焦点环；action 为 button 形态可聚焦、有可见文本；自动轮播 aria-live="off"
 *    （不打扰读屏），静态态 polite；图标 aria-hidden。
 * 6. 受控/非受控：显隐默认非受控（内部 closed 状态），open 属性为受控恢复通道；
 *    属性均为 kebab-case 且不与 HTMLElement 内建 property 冲突，Vue/React 桥接安全。
 *
 * happy-dom 限制：getComputedStyle 不解析 var()/color-mix()——颜色断言锁「样式表含
 * 语义 token 表达式」的机制形态，真实配色由 e2e（qa-regression/notice-bar.spec.ts）复核。
 * 轮播/关闭过渡等计时行为用 fake timers 驱动（真实计时器在 happy-dom 下有交付竞态）；
 * slot 投影内容不进 shadowRoot.textContent（textContent 不跨 shadow 边界）——投影断言走
 * probe 显隐与 slot.assignedNodes()。
 */

/** 轮播演示间隔：须大于淡出时长（200ms），保证每个 tick 的换文本在下一个 tick 前落定 */
const DEMO_INTERVAL = '300'

function mount(attrs: Record<string, string> = {}, inner = ''): OASNoticeBar {
  const el = new OASNoticeBar()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  if (inner) el.innerHTML = inner
  document.body.appendChild(el)
  return el
}

function bar(el: OASNoticeBar): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>('[part="bar"]')!
}

function closeBtn(el: OASNoticeBar): HTMLButtonElement {
  return el.shadowRoot!.querySelector<HTMLButtonElement>('[part="close"]')!
}

function itemText(el: OASNoticeBar): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>('.item-text')!
}

function carousel(el: OASNoticeBar): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>('[part="carousel"]')!
}

function probe(el: OASNoticeBar): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>('.probe')!
}

function marqueeEl(el: OASNoticeBar): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>('oas-marquee')!
}

function actionLink(el: OASNoticeBar): HTMLAnchorElement {
  return el.shadowRoot!.querySelectorAll<HTMLAnchorElement>('[part="action"]')[0] as HTMLAnchorElement
}

function actionBtn(el: OASNoticeBar): HTMLButtonElement {
  return el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="action"]')[1] as HTMLButtonElement
}

function styleText(el: OASNoticeBar): string {
  return readShadowStyleText(el.shadowRoot!)
}

describe('OASNoticeBar', () => {
  it('items 轮播：interval < FADE_MS（100ms）时跳过淡出直接换文，顺序正确（I-B 回归：曾二次自增致永不换文/乱序）', () => {
    const el = mount({ items: JSON.stringify(['甲', '乙', '丙']), interval: '100' })
    const text = () => el.shadowRoot!.querySelector('.item-text')!.textContent
    const seq: Array<string | null> = [text()]
    for (let i = 0; i < 4; i++) {
      vi.advanceTimersByTime(100)
      seq.push(text())
    }
    expect(seq).toEqual(['甲', '乙', '丙', '甲', '乙'])
  })
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  // ---------- 基础渲染与 a11y ----------

  it('基础渲染：role=region + aria-label（i18n），默认插槽内容投影（probe 可见）', () => {
    const el = mount({}, '系统维护通知')
    expect(bar(el).getAttribute('role')).toBe('region')
    expect(bar(el).getAttribute('aria-label')).toBe('通告')
    // 默认插槽内容经 probe 里的 <slot> 投影（textContent 不跨 shadow 边界，断言 probe 显隐）
    expect(probe(el).hidden).toBe(false)
    expect(
      Array.from(probe(el).querySelector<HTMLSlotElement>('slot')!.assignedNodes())
        .map((n) => n.textContent ?? '')
        .join(''),
    ).toContain('系统维护通知')
  })

  // ---------- type ----------

  it('type 四态：data-type 同步，非法值回落 info', () => {
    const el = mount()
    expect(bar(el).getAttribute('data-type')).toBe('info')
    for (const t of ['success', 'warning', 'error']) {
      el.setAttribute('type', t)
      expect(bar(el).getAttribute('data-type')).toBe(t)
    }
    el.setAttribute('type', 'bogus')
    expect(bar(el).getAttribute('data-type')).toBe('info')
  })

  it('type 配色走语义 token（样式表含 success/danger token 与 color-mix），零硬编码色值', () => {
    const el = mount({ type: 'success' })
    const css = styleText(el)
    expect(css).toContain('var(--oas-color-success)')
    expect(css).toContain('var(--oas-color-danger)')
    expect(css).toContain('color-mix')
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    expect(css).not.toMatch(/rgba?\(/)
  })

  // ---------- icon ----------

  it('icon：缺省按 type 渲染默认图标（SVG）；icon="none" 整体隐藏', () => {
    const el = mount()
    const icon = el.shadowRoot!.querySelector<HTMLElement>('[part="icon"]')!
    expect(icon.hidden).toBe(false)
    expect(icon.querySelectorAll('svg').length).toBe(1)
    expect(icon.querySelector<HTMLElement>('.icon-default')!.hidden).toBe(false)

    el.setAttribute('icon', 'none')
    expect(icon.hidden).toBe(true)
  })

  it('icon：自定义图标名渲染对应 SVG；非法名回落 type 默认', () => {
    const el = mount({ icon: 'star' })
    const fallback = el.shadowRoot!.querySelector<HTMLElement>('.icon-default')!
    expect(fallback.querySelectorAll('svg').length).toBe(1)
    // star 与默认 info 的 path 不同
    expect(fallback.innerHTML).not.toBe(mount().shadowRoot!.querySelector('.icon-default')!.innerHTML)
    const el2 = mount({ icon: 'not-exist-icon' })
    const fallback2 = el2.shadowRoot!.querySelector<HTMLElement>('.icon-default')!
    expect(fallback2.querySelectorAll('svg').length).toBe(1)
  })

  it('icon 插槽覆盖默认图标', () => {
    const el = mount({}, '<span slot="icon">ICON</span>')
    const icon = el.shadowRoot!.querySelector<HTMLElement>('[part="icon"]')!
    const iconSlot = icon.querySelector<HTMLSlotElement>('slot[name="icon"]')!
    const fallback = icon.querySelector<HTMLElement>('.icon-default')!
    expect(icon.hidden).toBe(false)
    expect(fallback.hidden).toBe(true)
    expect(
      Array.from(iconSlot.assignedNodes())
        .map((n) => n.textContent ?? '')
        .join(''),
    ).toContain('ICON')
  })

  // ---------- closable 与关闭流程 ----------

  it('closable：默认隐藏关闭按钮；closable 在场显示且 aria-label 走 i18n；运行时可增删', () => {
    const el = mount()
    expect(closeBtn(el).hidden).toBe(true)
    el.setAttribute('closable', '')
    expect(closeBtn(el).hidden).toBe(false)
    expect(closeBtn(el).getAttribute('aria-label')).toBe('关闭')
    el.removeAttribute('closable')
    expect(closeBtn(el).hidden).toBe(true)
  })

  it('点击关闭：派发 oas-close → 同步 hidden + data-closing → 过渡后落定；重复点击不重复派发', () => {
    const el = mount({ closable: '' })
    let close = 0
    el.addEventListener('oas-close', () => close++)
    closeBtn(el).click()
    expect(close).toBe(1)
    expect(el.hidden).toBe(true)
    expect(el.hasAttribute('data-closing')).toBe(true)
    closeBtn(el).click()
    expect(close).toBe(1)
    vi.advanceTimersByTime(300)
    expect(el.hasAttribute('data-closing')).toBe(false)
    expect(el.hidden).toBe(true)
  })

  it('关闭后可恢复：宿主设 open 属性恢复显示；组件关闭时自移除 open；恢复后可再关闭', () => {
    const el = mount({ closable: '' })
    closeBtn(el).click()
    vi.advanceTimersByTime(300)
    expect(el.hidden).toBe(true)
    // 恢复
    el.setAttribute('open', '')
    expect(el.hidden).toBe(false)
    // 再关闭仍有效
    closeBtn(el).click()
    expect(el.hidden).toBe(true)
    vi.advanceTimersByTime(300)
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('退场中宿主设 open：打断过渡恢复可见', () => {
    const el = mount({ closable: '' })
    closeBtn(el).click()
    expect(el.hasAttribute('data-closing')).toBe(true)
    el.setAttribute('open', '')
    expect(el.hasAttribute('data-closing')).toBe(false)
    expect(el.hidden).toBe(false)
    // 打断后计时器已清：推进时间不落关闭态
    vi.advanceTimersByTime(300)
    expect(el.hidden).toBe(false)
  })

  it('prefers-reduced-motion：关闭跳过过渡直接落定；items 多条不自动轮播', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    const el = mount({ closable: '', items: '["第一条","第二条"]', interval: DEMO_INTERVAL })
    closeBtn(el).click()
    expect(el.hidden).toBe(true)
    expect(el.hasAttribute('data-closing')).toBe(false)
    vi.advanceTimersByTime(10_000)
    // 不自动轮播：文本停留在第一条
    expect(itemText(el).textContent).toBe('第一条')
    // 静态态对读屏友好
    expect(carousel(el).getAttribute('aria-live')).toBe('polite')
  })

  // ---------- items 轮播 ----------

  it('items：合法 JSON 显示第一条；多条自动轮播推进文本且 aria-live=off', () => {
    const el = mount({ items: '["第一条公告","第二条公告"]', interval: DEMO_INTERVAL })
    expect(itemText(el).textContent).toBe('第一条公告')
    expect(carousel(el).hidden).toBe(false)
    expect(carousel(el).getAttribute('aria-live')).toBe('off')
    // 一个 interval tick（推进 idx）+ 淡出换文本（200ms）落定
    vi.advanceTimersByTime(500)
    expect(itemText(el).textContent).toBe('第二条公告')
    vi.advanceTimersByTime(300)
    expect(itemText(el).textContent).toBe('第一条公告')
  })

  it('items 单条：静态显示不轮播（aria-live=polite）', () => {
    const el = mount({ items: '["唯一一条"]', interval: DEMO_INTERVAL })
    expect(itemText(el).textContent).toBe('唯一一条')
    expect(carousel(el).getAttribute('aria-live')).toBe('polite')
    vi.advanceTimersByTime(10_000)
    expect(itemText(el).textContent).toBe('唯一一条')
  })

  it('items 非法 JSON / 空数组 / 非数组 → 回退默认插槽内容（probe 显示）', () => {
    const el = mount({ items: 'not-json' }, '插槽内容')
    expect(carousel(el).hidden).toBe(true)
    expect(probe(el).hidden).toBe(false)
    const el2 = mount({ items: '[]' }, '插槽内容2')
    expect(carousel(el2).hidden).toBe(true)
    expect(probe(el2).hidden).toBe(false)
    const el3 = mount({ items: '{"a":1}' }, '插槽内容3')
    expect(carousel(el3).hidden).toBe(true)
    expect(probe(el3).hidden).toBe(false)
  })

  it('items 优先于默认插槽内容', () => {
    const el = mount({ items: '["属性条目"]' }, '插槽内容')
    expect(itemText(el).textContent).toBe('属性条目')
    expect(probe(el).hidden).toBe(true)
  })

  it('items 渲染走纯文本通道（HTML 字符串不解析）', () => {
    const el = mount({ items: '["<img src=x onerror=alert(1)>"]' })
    expect(el.shadowRoot!.querySelector('img')).toBeNull()
    expect(itemText(el).textContent).toBe('<img src=x onerror=alert(1)>')
  })

  it('运行时更新 items：复位到第一条并按新列表轮播', () => {
    const el = mount({ items: '["a1","a2"]', interval: DEMO_INTERVAL })
    vi.advanceTimersByTime(500)
    expect(itemText(el).textContent).toBe('a2')
    el.setAttribute('items', '["b1","b2","b3"]')
    expect(itemText(el).textContent).toBe('b1')
    vi.advanceTimersByTime(500)
    expect(itemText(el).textContent).toBe('b2')
  })

  // ---------- action ----------

  it('action：href 在场渲染 <a href>，button 隐藏；缺 action-text 双双隐藏', () => {
    const el = mount({ 'action-text': '查看详情', href: 'https://example.com' })
    expect(actionLink(el).hidden).toBe(false)
    expect(actionLink(el).getAttribute('href')).toBe('https://example.com')
    expect(actionLink(el).textContent).toBe('查看详情')
    expect(actionBtn(el).hidden).toBe(true)

    const el2 = mount()
    expect(actionLink(el2).hidden).toBe(true)
    expect(actionBtn(el2).hidden).toBe(true)
  })

  it('action：无 href 渲染 <button>，点击派发 oas-action-click；href 形态点击不派发', () => {
    const el = mount({ 'action-text': '知道了' })
    expect(actionBtn(el).hidden).toBe(false)
    expect(actionLink(el).hidden).toBe(true)
    let n = 0
    el.addEventListener('oas-action-click', () => n++)
    actionBtn(el).click()
    expect(n).toBe(1)

    const el2 = mount({ 'action-text': '详情', href: '#top' })
    let n2 = 0
    el2.addEventListener('oas-action-click', () => n2++)
    actionLink(el2).click()
    expect(n2).toBe(0)
  })

  it('action：运行时增删 href 切换 a/button 形态', () => {
    const el = mount({ 'action-text': '操作' })
    expect(actionBtn(el).hidden).toBe(false)
    el.setAttribute('href', '/next')
    expect(actionLink(el).hidden).toBe(false)
    expect(actionBtn(el).hidden).toBe(true)
    el.removeAttribute('href')
    expect(actionBtn(el).hidden).toBe(false)
    expect(actionLink(el).hidden).toBe(true)
  })

  // ---------- scrollable（内嵌 marquee） ----------

  it('scrollable：默认 marquee 隐藏；开启后 marquee 显示、probe 隐藏、宿主内容克隆进 marquee', () => {
    const el = mount({}, '超长通告文本内容')
    expect(marqueeEl(el).hidden).toBe(true)
    el.setAttribute('scrollable', '')
    const mq = marqueeEl(el)
    expect(mq.hidden).toBe(false)
    expect(probe(el).hidden).toBe(true)
    // 宿主内容已物化为 marquee 的 light DOM 源份（marquee 自身克隆引擎可用）
    expect(mq.textContent).toContain('超长通告文本内容')
  })

  it('scrollable：宿主内容变化经 slotchange 同步到 marquee', async () => {
    vi.useRealTimers()
    const el = mount({ scrollable: '' }, '旧内容')
    const mq = marqueeEl(el)
    expect(mq.textContent).toContain('旧内容')
    el.textContent = '全新通告内容'
    // slotchange 异步派发
    await new Promise((r) => setTimeout(r, 0))
    expect(mq.textContent).toContain('全新通告内容')
    expect(mq.textContent).not.toContain('旧内容')
  })

  it('scrollable 与 items 并存：items 轮播优先，marquee 保持隐藏', () => {
    const el = mount({ scrollable: '', items: '["a","b"]' }, '插槽内容')
    expect(marqueeEl(el).hidden).toBe(true)
    expect(carousel(el).hidden).toBe(false)
  })

  // ---------- 清理与重连 ----------

  it('断开重连：轮播计时器经 onCleanup 清理，重连后自动恢复轮播', () => {
    const el = mount({ items: '["r1","r2"]', interval: DEMO_INTERVAL })
    el.remove()
    // 重连（render 不重建，交互恢复）：连接态指纹变化 → 计时器重启
    document.body.appendChild(el)
    expect(itemText(el).textContent).toBe('r1')
    vi.advanceTimersByTime(500)
    expect(itemText(el).textContent).toBe('r2')
  })

  it('断开重连：cleanup 登记随连接重建（首连/断开/重连/再断开零孤儿计时器）', () => {
    const el = mount({ items: '["c1","c2"]', interval: DEMO_INTERVAL })
    expect(vi.getTimerCount(), '首连启动轮播计时器').toBe(1)
    el.remove()
    expect(vi.getTimerCount(), '断开清理轮播计时器').toBe(0)
    document.body.appendChild(el)
    expect(vi.getTimerCount(), '重连重启轮播计时器').toBe(1)
    el.remove()
    // onCleanup 只在 bind 内注册，基类断开清空 cleanupFns 后不重登记 → 二次断开留下孤儿 setInterval
    expect(vi.getTimerCount(), '二次断开必须清理重连后新开的计时器').toBe(0)
  })

  it('关闭退场中被摘挂：重连落定，closeTimer 不孤儿', () => {
    const el = mount({ closable: '' }, '通告')
    closeBtn(el).click()
    expect(el.hasAttribute('data-closing')).toBe(true)
    expect(vi.getTimerCount(), '退场过渡计时器').toBe(1)
    el.remove()
    expect(vi.getTimerCount(), '断开清理 closeTimer').toBe(0)
    document.body.appendChild(el)
    expect(el.hasAttribute('data-closing'), '重连落定退场（不残留 data-closing）').toBe(false)
    expect(el.hidden).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
  })

  // ---------- DSD 真水合 ----------

  it('DSD 真水合：快照接管（shadow 不重建、指纹移除、交互可用）', () => {
    const w = window as Window & { __OAS_SSR__?: boolean }
    w.__OAS_SSR__ = true
    let snapshot = ''
    try {
      const ref = mount({ closable: '', type: 'warning' }, '水合通告')
      snapshot = ref.shadowRoot!.innerHTML
      ref.remove()
    } finally {
      delete w.__OAS_SSR__
    }
    expect(snapshot).toContain('<style>')

    const el = new OASNoticeBar()
    el.setAttribute('closable', '')
    el.setAttribute('type', 'warning')
    el.innerHTML = '水合通告'
    el.shadowRoot!.innerHTML = `<meta data-oas-ssr="oas-notice-bar" data-oas-ssr-v="1">${snapshot}`
    const anchorRef =
      Array.from(el.shadowRoot!.children).find((node) => node.tagName !== 'STYLE' && node.tagName !== 'META') ?? null
    document.body.appendChild(el)

    expect(el.shadowRoot!.querySelector('style')).toBeNull()
    expect(el.shadowRoot!.adoptedStyleSheets.length).toBeGreaterThanOrEqual(1)
    if (!anchorRef) throw new Error('缺少水合锚点')
    expect(el.shadowRoot!.contains(anchorRef), 'shadow 未重建（锚点节点保持）').toBe(true)
    expect(el.shadowRoot!.querySelector('meta[data-oas-ssr]')).toBeNull()
    expect(el.shadowRoot!.querySelectorAll('[part="bar"]').length).toBe(1)
    let close = 0
    el.addEventListener('oas-close', () => close++)
    closeBtn(el).click()
    expect(close).toBe(1)
    expect(el.hidden).toBe(true)
  })

  it('DSD 回退：快照缺关键结构时 render 全量重建', () => {
    const el = new OASNoticeBar()
    el.setAttribute('closable', '')
    el.shadowRoot!.innerHTML = '<meta data-oas-ssr="oas-notice-bar" data-oas-ssr-v="1"><span>broken</span>'
    document.body.appendChild(el)
    expect(el.shadowRoot!.querySelectorAll('[part="bar"]').length).toBe(1)
    expect(el.shadowRoot!.querySelector('meta[data-oas-ssr]')).toBeNull()
    expect(closeBtn(el).hidden).toBe(false)
  })

  // ---------- variant（tint 默认 / solid 实心） ----------

  it('variant：默认 data-variant=tint；solid 在场同步；非法值回落 tint', () => {
    const el = mount()
    expect(bar(el).getAttribute('data-variant')).toBe('tint')
    el.setAttribute('variant', 'solid')
    expect(bar(el).getAttribute('data-variant')).toBe('solid')
    el.setAttribute('variant', 'tint')
    expect(bar(el).getAttribute('data-variant')).toBe('tint')
    el.setAttribute('variant', 'bogus-variant-a')
    expect(bar(el).getAttribute('data-variant')).toBe('tint')
  })

  it('variant 非法值 devWarn 一次（同值去重、不同值各自告警）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const el = mount({ variant: 'bogus-variant-b' })
      expect(warn).toHaveBeenCalledTimes(1)
      el.setAttribute('variant', 'bogus-variant-b')
      expect(warn).toHaveBeenCalledTimes(1)
      el.setAttribute('variant', 'bogus-variant-c')
      expect(warn).toHaveBeenCalledTimes(2)
    } finally {
      warn.mockRestore()
    }
  })

  it('variant/size 缺省（无属性）不告警——空串是默认路径不是非法值（CI ssr-dsd 零告警门禁实抓回归）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      // 缺省挂载：无 variant/size 属性（现网全部既有 notice-bar 的形态）
      mount()
      expect(warn, '缺省 variant/size 不得 devWarn').not.toHaveBeenCalled()
      // 显式合法值也不告警
      mount({ variant: 'solid', size: 'sm' })
      expect(warn).not.toHaveBeenCalled()
    } finally {
      warn.mockRestore()
    }
  })

  it('variant solid：四档 type 各自 on-color token（样式表引用 text-on-* token，零硬编码色值）', () => {
    const el = mount({ variant: 'solid' })
    const css = styleText(el)
    expect(css).toContain("[data-variant='solid']")
    for (const t of ['primary', 'success', 'warning', 'danger']) {
      expect(css).toContain(`--oas-color-text-on-${t}`)
    }
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    expect(css).not.toMatch(/rgba?\(/)
  })

  it('variant solid：图标/action/关闭钮在实心底联动 on 色（含 hover 态规则）', () => {
    const el = mount({ variant: 'solid' })
    const css = styleText(el)
    expect(css).toContain(".bar[data-variant='solid'] .icon")
    expect(css).toContain(".bar[data-variant='solid'] .action")
    expect(css).toContain(".bar[data-variant='solid'] .close-btn")
  })

  // ---------- size（md 默认 / sm slim） ----------

  it('size：默认 data-size=medium；sm/md 别名与 small/medium 全称等价；非法值回落 medium', () => {
    const el = mount()
    expect(bar(el).getAttribute('data-size')).toBe('medium')
    for (const s of ['sm', 'small']) {
      el.setAttribute('size', s)
      expect(bar(el).getAttribute('data-size')).toBe('small')
    }
    for (const s of ['md', 'medium']) {
      el.setAttribute('size', s)
      expect(bar(el).getAttribute('data-size')).toBe('medium')
    }
    el.setAttribute('size', 'bogus-size-a')
    expect(bar(el).getAttribute('data-size')).toBe('medium')
  })

  it('size 非法值 devWarn 一次（同值去重）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const el = mount({ size: 'bogus-size-b' })
      expect(warn).toHaveBeenCalledTimes(1)
      el.setAttribute('size', 'bogus-size-b')
      expect(warn).toHaveBeenCalledTimes(1)
    } finally {
      warn.mockRestore()
    }
  })

  it('size slim：data-size=small 走收紧规则（token 化），md 基线档零变化', () => {
    const el = mount({ size: 'sm' })
    const css = styleText(el)
    expect(css).toContain(".bar[data-size='small']")
    expect(css).toContain('var(--oas-font-size-xs)')
    // sm 收紧 padding：space-1 纵向；md 基线保持 space-2 纵向（现有尺寸零变化）
    expect(css).toContain('padding: var(--oas-space-1) var(--oas-space-2)')
    expect(css).toContain('padding: var(--oas-space-2) var(--oas-space-3)')
    // 关闭钮字号随 bar 收缩（inherit），md 下与既有 sm 档等值
    expect(css).toContain('.close-btn')
    expect(css).toContain('font-size: inherit')
    // 图标同步降一档
    expect(css).toContain(".bar[data-size='small'] .icon")
  })

  // ---------- link（整条链接） ----------

  function linkAnchor(el: OASNoticeBar): HTMLAnchorElement {
    return el.shadowRoot!.querySelector<HTMLAnchorElement>('.link-anchor')!
  }

  it('link：与 href 联用 → bar data-link + role=link + tabindex=0；隐藏锚点承载 href/target；action 双形态隐藏', () => {
    const el = mount({ link: '', href: 'https://example.com/x', target: '_blank', 'action-text': '详情' })
    expect(bar(el).hasAttribute('data-link')).toBe(true)
    expect(bar(el).getAttribute('role')).toBe('link')
    expect(bar(el).getAttribute('tabindex')).toBe('0')
    expect(linkAnchor(el).getAttribute('href')).toBe('https://example.com/x')
    expect(linkAnchor(el).getAttribute('target')).toBe('_blank')
    // 整条即动作：侧边 action 区隐藏
    expect(actionLink(el).hidden).toBe(true)
    expect(actionBtn(el).hidden).toBe(true)
    // 无插槽正文时链接名称回落 region 标签（正文/条目文本的取名路径见下一用例）
    expect(bar(el).getAttribute('aria-label')).toBe('通告')
  })

  it('link：aria-label 取通告文本；items 模式取当前条目文本', () => {
    const el = mount({ link: '', href: '#x' }, '查看公告详情')
    expect(bar(el).getAttribute('aria-label')).toBe('查看公告详情')
    const el2 = mount({ link: '', href: '#x', items: '["第一条公告","第二条公告"]' })
    expect(bar(el2).getAttribute('aria-label')).toBe('第一条公告')
  })

  it('link：点击 bar 激活锚点导航；点击关闭钮不激活且照常派发 oas-close', () => {
    const el = mount({ link: '', href: '#section-a', closable: '' })
    const activate = vi.spyOn(linkAnchor(el), 'click').mockImplementation(() => {})
    bar(el).click()
    expect(activate).toHaveBeenCalledTimes(1)
    let close = 0
    el.addEventListener('oas-close', () => close++)
    closeBtn(el).click()
    expect(close).toBe(1)
    expect(activate).toHaveBeenCalledTimes(1)
  })

  it('link：键盘 Enter 激活；其他按键（Space/Escape）不激活', () => {
    const el = mount({ link: '', href: '#section-b' })
    const activate = vi.spyOn(linkAnchor(el), 'click').mockImplementation(() => {})
    bar(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(activate).toHaveBeenCalledTimes(1)
    bar(el).dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }))
    bar(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(activate).toHaveBeenCalledTimes(1)
  })

  it('link：无 href 时无效（role 保持 region、无 tabindex）+ devWarn 一次', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const el = mount({ link: '' })
      expect(bar(el).getAttribute('role')).toBe('region')
      expect(bar(el).hasAttribute('tabindex')).toBe(false)
      expect(bar(el).hasAttribute('data-link')).toBe(false)
      expect(linkAnchor(el).hasAttribute('href')).toBe(false)
      expect(warn).toHaveBeenCalledTimes(1)
      expect(String(warn.mock.calls[0]?.[0])).toContain('link')
    } finally {
      warn.mockRestore()
    }
  })

  it('link：href 经 safeUrl 白名单过滤——javascript: 视同无 href（devWarn + 普通通告渲染）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const el = mount({ link: '', href: 'javascript:alert(1)' })
      expect(bar(el).getAttribute('role')).toBe('region')
      expect(linkAnchor(el).hasAttribute('href')).toBe(false)
      expect(warn).toHaveBeenCalledTimes(1)
    } finally {
      warn.mockRestore()
    }
  })

  it('link：运行时移除 link / href 退出链接模式（role 复原 region、锚点清空）', () => {
    const el = mount({ link: '', href: 'https://example.com/y' })
    expect(bar(el).getAttribute('role')).toBe('link')
    el.removeAttribute('link')
    expect(bar(el).getAttribute('role')).toBe('region')
    expect(bar(el).hasAttribute('data-link')).toBe(false)
    expect(linkAnchor(el).hasAttribute('href')).toBe(false)
    el.setAttribute('link', '')
    expect(bar(el).getAttribute('role')).toBe('link')
    el.removeAttribute('href')
    expect(bar(el).getAttribute('role')).toBe('region')
    expect(linkAnchor(el).hasAttribute('href')).toBe(false)
  })

  it('link：无 target 时锚点不带 target；运行时增删 target 同步', () => {
    const el = mount({ link: '', href: 'https://example.com/z' })
    expect(linkAnchor(el).hasAttribute('target')).toBe(false)
    el.setAttribute('target', '_blank')
    expect(linkAnchor(el).getAttribute('target')).toBe('_blank')
    el.removeAttribute('target')
    expect(linkAnchor(el).hasAttribute('target')).toBe(false)
  })
})
