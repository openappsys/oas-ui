import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { OASSwitch } from './index.js'

import { readShadowStyleText } from '@oas-ui/core/styles'
function mount(attrs: Record<string, string> = {}): OASSwitch {
  const el = new OASSwitch()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  document.body.appendChild(el)
  return el
}

function sw(el: OASSwitch): HTMLButtonElement {
  return el.shadowRoot!.querySelector('button')!
}

function extLabel(el: OASSwitch): HTMLLabelElement {
  return el.shadowRoot!.querySelector('label.ext-label')!
}

function flushSlot(): Promise<void> {
  // MutationObserver 回调是微任务后的任务，等一个宏任务
  return new Promise((r) => setTimeout(r, 0))
}

describe('OASSwitch', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('渲染 button 且 role=switch，aria-checked 随 checked 同步', async () => {
    const el = mount({ checked: '' })
    const btn = sw(el)
    await Promise.resolve()
    expect(btn.tagName).toBe('BUTTON')
    expect(btn.getAttribute('role')).toBe('switch')
    expect(btn.getAttribute('aria-checked')).toBe('true')
  })

  it('点击切换状态并派发 oas-change（detail 含 checked 与映射 value）', () => {
    const el = mount()
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    sw(el).click()
    expect(detail).toEqual({ checked: true, value: true })
    expect(el.hasAttribute('checked')).toBe(true)
    expect(sw(el).getAttribute('aria-checked')).toBe('true')
  })

  it('disabled 不可点击', () => {
    const el = mount({ disabled: '', checked: '' })
    sw(el).click()
    expect(sw(el).getAttribute('aria-checked')).toBe('true')
  })

  it('loading 显示 spinner 且禁止切换', () => {
    const el = mount({ loading: '', checked: '' })
    expect(sw(el).querySelectorAll('.spinner').length).toBe(1)
    sw(el).click()
    expect(sw(el).getAttribute('aria-checked')).toBe('true')
  })

  it('属性变化增量更新：改 checked 同步 aria-checked 且不重建引用', () => {
    const el = mount()
    const btn = sw(el)
    el.setAttribute('checked', '')
    expect(sw(el)).toBe(btn)
    expect(btn.getAttribute('aria-checked')).toBe('true')
  })

  it('checked-text/unchecked-text：初始关闭显示 unchecked-text，点击切换为 checked-text', () => {
    const el = mount({ 'checked-text': '开', 'unchecked-text': '关' })
    const label = sw(el).querySelector<HTMLElement>('.label')!
    expect(label.hidden).toBe(false)
    expect(label.textContent).toBe('关')
    sw(el).click()
    expect(label.textContent).toBe('开')
  })

  it('改 checked-text 增量更新文案且不重建引用', () => {
    const el = mount({ checked: '', 'checked-text': '开', 'unchecked-text': '关' })
    const label = sw(el).querySelector<HTMLElement>('.label')!
    expect(label.textContent).toBe('开')
    el.setAttribute('checked-text', 'YES')
    expect(label.textContent).toBe('YES')
    expect(sw(el).querySelector('.label')).toBe(label)
  })

  it('未设置文案时轨道内 label 隐藏', () => {
    const el = mount()
    const label = sw(el).querySelector<HTMLElement>('.label')!
    expect(label.hidden).toBe(true)
  })

  it('size 类名：small / 默认 medium / large', () => {
    const small = mount({ size: 'small' })
    expect(sw(small).className).toBe('small')
    const medium = mount()
    expect(sw(medium).className).toBe('medium')
    const large = mount({ size: 'large' })
    expect(sw(large).className).toBe('large')
  })

  it('size 五档：xs/small/medium/large/xl 均反映到 class', () => {
    for (const s of ['xs', 'small', 'medium', 'large', 'xl'] as const) {
      const el = mount({ size: s })
      expect(sw(el).className).toBe(s)
      el.remove()
    }
  })

  it('size 非法值回落 medium 且 dev 下 console.warn 一次（白名单修复）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const el = mount({ size: 'huge' })
    expect(sw(el).className).toBe('medium')
    expect(sw(el).classList.contains('huge')).toBe(false)
    el.setAttribute('size', 'huge')
    expect(warn).toHaveBeenCalledTimes(1)
    warn.mockRestore()
    el.remove()
  })

  it('size=xs 且设置文案时文案放轨道外侧（outside-label），同 small 行为', () => {
    const el = mount({ size: 'xs', 'checked-text': '开', 'unchecked-text': '关' })
    const outside = el.shadowRoot!.querySelector<HTMLElement>('.outside-label')!
    expect(outside.hidden).toBe(false)
    expect(outside.textContent).toBe('关')
    expect(sw(el).querySelector<HTMLElement>('.label')!.hidden).toBe(true)
    expect(el.classList.contains('has-outside-label')).toBe(true)
    sw(el).click()
    expect(outside.textContent).toBe('开')
  })

  it('size=small 且设置文案时文案放轨道外侧（outside-label）', () => {
    const el = mount({ size: 'small', 'checked-text': '开', 'unchecked-text': '关' })
    const outside = el.shadowRoot!.querySelector<HTMLElement>('.outside-label')!
    expect(outside.hidden).toBe(false)
    expect(outside.textContent).toBe('关')
    expect(sw(el).querySelector<HTMLElement>('.label')!.hidden).toBe(true)
    expect(el.classList.contains('has-outside-label')).toBe(true)
    sw(el).click()
    expect(outside.textContent).toBe('开')
  })

  it('size=medium 时文案显示在轨道内而非外侧', () => {
    const el = mount({ size: 'medium', 'checked-text': '开', 'unchecked-text': '关' })
    const outside = el.shadowRoot!.querySelector<HTMLElement>('.outside-label')!
    const label = sw(el).querySelector<HTMLElement>('.label')!
    expect(label.hidden).toBe(false)
    expect(outside.hidden).toBe(true)
    expect(el.classList.contains('has-outside-label')).toBe(false)
  })

  it('color 内联样式：--oas-color-primary 覆盖 + 玻璃轨道 mix 钉 100%，移除属性后清除', () => {
    const el = mount({ color: '#16a34a', checked: '' })
    expect(sw(el).style.getPropertyValue('--oas-color-primary')).toBe('#16a34a')
    // 自定义色是实底轨道：必须钉住 100%，不得被玻璃档 88% 混深（pickOnColor 仍按原色择 on 色）
    expect(sw(el).style.getPropertyValue('--oas-glass-switch-track-mix')).toBe('100%')
    el.removeAttribute('color')
    expect(sw(el).style.getPropertyValue('--oas-color-primary')).toBe('')
    expect(sw(el).style.getPropertyValue('--oas-glass-switch-track-mix')).toBe('')
  })

  // ===== label 外部标签（本批新增） =====

  it('label 属性渲染外部标签，label for 与 button id 配对（可访问名称 + 点击切换）', () => {
    const el = mount({ label: '消息通知' })
    const lab = extLabel(el)
    const btn = sw(el)
    expect(lab.hidden).toBe(false)
    expect(lab.querySelector('.label-text')!.textContent).toBe('消息通知')
    expect(lab.getAttribute('for')).toBe(btn.id)
    expect(btn.id).not.toBe('')
    lab.click()
    expect(el.hasAttribute('checked')).toBe(true)
  })

  it('label 默认插槽内容优先于 label 属性', async () => {
    const el = mount({ label: '属性文案' })
    el.innerHTML = '<b>插槽文案</b>'
    await flushSlot()
    const lab = extLabel(el)
    expect(lab.hidden).toBe(false)
    expect(lab.querySelector<HTMLElement>('.slot-wrap')!.hidden).toBe(false)
    expect(lab.querySelector<HTMLElement>('.label-text')!.hidden).toBe(true)
  })

  it('label-position 镜像 data-label-position（默认 end，非法回落 end）', () => {
    const el = mount({ label: '标签', 'label-position': 'start' })
    expect(el.getAttribute('data-label-position')).toBe('start')
    el.setAttribute('label-position', 'middle')
    expect(el.getAttribute('data-label-position')).toBe('end')
    const el2 = mount({ label: '标签' })
    expect(el2.getAttribute('data-label-position')).toBe('end')
  })

  it('aria-label 镜像到内部 button（无可访问名称的便捷通道）', () => {
    const el = mount()
    el.setAttribute('aria-label', '夜间模式')
    expect(sw(el).getAttribute('aria-label')).toBe('夜间模式')
    el.removeAttribute('aria-label')
    expect(sw(el).hasAttribute('aria-label')).toBe(false)
  })

  it('aria-labelledby 镜像到内部 button（idref 列表原样拷贝，移除同步摘除）', () => {
    const el = mount()
    expect(sw(el).hasAttribute('aria-labelledby')).toBe(false)
    el.setAttribute('aria-labelledby', 'sw-title sw-desc')
    expect(sw(el).getAttribute('aria-labelledby')).toBe('sw-title sw-desc')
    el.removeAttribute('aria-labelledby')
    expect(sw(el).hasAttribute('aria-labelledby')).toBe(false)
  })

  it('空 aria-labelledby 不镜像（不产生空 idref 引用）', () => {
    const el = mount({ 'aria-labelledby': '' })
    expect(sw(el).hasAttribute('aria-labelledby')).toBe(false)
  })

  it('aria-label 与 aria-labelledby 同时在场：两通道各自镜像互不覆盖（原生名计算 labelledby 优先）', () => {
    const el = mount({ 'aria-label': '夜间模式', 'aria-labelledby': 'sw-title' })
    expect(sw(el).getAttribute('aria-label')).toBe('夜间模式')
    expect(sw(el).getAttribute('aria-labelledby')).toBe('sw-title')
  })

  it('跨根引用解析：引用元素存在时内层 aria-label 写引用文本快照（真实 AT 可用名）', () => {
    const hint = document.createElement('span')
    hint.id = 'sw-live'
    hint.textContent = '夜间模式开关'
    document.body.appendChild(hint)
    const el = mount({ 'aria-labelledby': 'sw-live' })
    expect(sw(el).getAttribute('aria-labelledby')).toBe('sw-live')
    expect(sw(el).getAttribute('aria-label')).toBe('夜间模式开关')
  })

  it('aria-labelledby 有有效引用：可访问名以引用文本优先（覆盖 aria-label 通道）', () => {
    const hint = document.createElement('span')
    hint.id = 'sw-hint'
    hint.textContent = '引用优先名'
    document.body.appendChild(hint)
    const el = mount({ 'aria-label': '宿主名', 'aria-labelledby': 'sw-hint' })
    expect(sw(el).getAttribute('aria-label')).toBe('引用优先名')
    expect(sw(el).getAttribute('aria-labelledby')).toBe('sw-hint')
  })

  it('部分 idref 缺失容错：跳过缺失项，只用可解析元素文本', () => {
    const hint = document.createElement('span')
    hint.id = 'sw-part'
    hint.textContent = '有效项'
    document.body.appendChild(hint)
    const el = mount({ 'aria-labelledby': 'sw-ghost sw-part' })
    expect(sw(el).getAttribute('aria-label')).toBe('有效项')
  })

  it('引用全缺失容错：aria-label 回落宿主 aria-label 通道（不写空名）', () => {
    const el = mount({ 'aria-label': '宿主名', 'aria-labelledby': 'sw-ghost-only' })
    expect(sw(el).getAttribute('aria-label')).toBe('宿主名')
  })

  it('运行时移除 aria-labelledby（引用曾解析成功）：内层摘除且 aria-label 恢复宿主通道', () => {
    const hint = document.createElement('span')
    hint.id = 'sw-rm'
    hint.textContent = '引用名'
    document.body.appendChild(hint)
    const el = mount({ 'aria-labelledby': 'sw-rm' })
    expect(sw(el).getAttribute('aria-label')).toBe('引用名')
    el.removeAttribute('aria-labelledby')
    expect(sw(el).hasAttribute('aria-labelledby')).toBe(false)
    expect(sw(el).hasAttribute('aria-label')).toBe(false)
    // 宿主 aria-label 通道恢复独立可用
    el.setAttribute('aria-label', '宿主名')
    expect(sw(el).getAttribute('aria-label')).toBe('宿主名')
  })

  it('disabled 时镜像 data-disabled（label 视觉联动钩子）', () => {
    const el = mount({ disabled: '' })
    expect(el.hasAttribute('data-disabled')).toBe(true)
  })

  // ===== 滑块图标（本批新增） =====

  it('checked-icon/unchecked-icon：滑块渲染 oas-icon 且随状态切换', () => {
    const el = mount({ 'checked-icon': 'star-filled', 'unchecked-icon': 'star' })
    const icon = sw(el).querySelector<HTMLElement>('.thumb-icon')!
    expect(icon.hidden).toBe(false)
    expect(icon.querySelector('oas-icon')!.getAttribute('name')).toBe('star')
    sw(el).click()
    expect(icon.querySelector('oas-icon')!.getAttribute('name')).toBe('star-filled')
    // 增量：改当前态（checked）图标名不重建容器
    el.setAttribute('checked-icon', 'check')
    expect(icon.querySelector('oas-icon')!.getAttribute('name')).toBe('check')
  })

  it('未设置或非法图标名时滑块图标隐藏', () => {
    const el = mount({ 'unchecked-icon': 'not-exist' })
    const icon = sw(el).querySelector<HTMLElement>('.thumb-icon')!
    expect(icon.hidden).toBe(true)
    el.setAttribute('unchecked-icon', 'close')
    expect(icon.hidden).toBe(false)
    expect(icon.querySelector('oas-icon')!.getAttribute('name')).toBe('close')
  })

  // ===== true-value / false-value（本批新增） =====

  it('true-value/false-value：change detail.value 返回映射值', () => {
    const el = mount({ 'true-value': 'YES', 'false-value': 'NO' })
    const details: unknown[] = []
    el.addEventListener('oas-change', (e: Event) => details.push((e as CustomEvent).detail))
    sw(el).click()
    sw(el).click()
    expect(details).toEqual([
      { checked: true, value: 'YES' },
      { checked: false, value: 'NO' },
    ])
  })

  it('value getter/setter：读写映射值（未匹配的值忽略）', () => {
    const el = mount({ 'true-value': 'YES', 'false-value': 'NO' })
    expect(el.value).toBe('NO')
    el.value = 'YES'
    expect(el.hasAttribute('checked')).toBe(true)
    expect(el.value).toBe('YES')
    el.value = 'UNMATCHED'
    expect(el.hasAttribute('checked')).toBe(true)
    const plain = mount()
    expect(plain.value).toBe(false)
    plain.value = true
    expect(plain.hasAttribute('checked')).toBe(true)
  })

  // ===== before-change 拦截（本批新增） =====

  it('beforeChange 返回 false：不切换、不派发 change', async () => {
    const el = mount()
    let fired = 0
    el.addEventListener('oas-change', () => fired++)
    el.beforeChange = () => false
    sw(el).click()
    await vi.waitFor(() => expect(sw(el).disabled).toBe(false))
    expect(el.hasAttribute('checked')).toBe(false)
    expect(fired).toBe(0)
  })

  it('beforeChange 返回 true：放行切换', async () => {
    const el = mount()
    el.beforeChange = () => true
    sw(el).click()
    await vi.waitFor(() => expect(el.hasAttribute('checked')).toBe(true))
  })

  it('beforeChange 异步在途期间按钮禁用 + spinner，resolve(true) 后切换', async () => {
    const el = mount()
    let resolveFn: ((ok: boolean) => void) | null = null
    el.beforeChange = () => new Promise<boolean>((res) => (resolveFn = res))
    const btn = sw(el)
    btn.click()
    expect(btn.disabled).toBe(true)
    expect(btn.querySelector<HTMLElement>('.spinner')!.hidden).toBe(false)
    await vi.waitFor(() => expect(typeof resolveFn).toBe('function'))
    resolveFn!(true)
    await vi.waitFor(() => expect(el.hasAttribute('checked')).toBe(true))
    expect(btn.disabled).toBe(false)
    expect(btn.querySelector<HTMLElement>('.spinner')!.hidden).toBe(true)
  })

  it('beforeChange reject：不切换且恢复可点（拒绝=否决，不产生未处理 rejection）', async () => {
    const el = mount()
    el.beforeChange = () => Promise.reject(new Error('denied'))
    const btn = sw(el)
    btn.click()
    await vi.waitFor(() => expect(btn.disabled).toBe(false))
    expect(el.hasAttribute('checked')).toBe(false)
  })

  it('beforeChange 在途期间重复点击不重复触发', async () => {
    const el = mount()
    let calls = 0
    let resolveFn: ((ok: boolean) => void) | null = null
    el.beforeChange = () => {
      calls++
      return new Promise<boolean>((res) => (resolveFn = res))
    }
    sw(el).click()
    await Promise.resolve() // 钩子在微任务中调用
    expect(calls).toBe(1)
    sw(el).click()
    expect(calls).toBe(1)
    await vi.waitFor(() => expect(typeof resolveFn).toBe('function'))
    resolveFn!(true)
    await vi.waitFor(() => expect(el.hasAttribute('checked')).toBe(true))
  })

  // ===== status 校验态（本批新增） =====

  it('status 镜像 data-status；error 联动 aria-invalid，切换/清理时所有权正确', () => {
    const el = mount({ status: 'error' })
    expect(el.getAttribute('data-status')).toBe('error')
    expect(el.getAttribute('aria-invalid')).toBe('true')
    el.setAttribute('status', 'warning')
    expect(el.getAttribute('data-status')).toBe('warning')
    expect(el.hasAttribute('aria-invalid')).toBe(false)
    el.removeAttribute('status')
    expect(el.hasAttribute('data-status')).toBe(false)
  })

  it('宿主自设 aria-invalid 不被 status 清理吞掉', () => {
    const el = mount()
    el.setAttribute('aria-invalid', 'true')
    el.setAttribute('status', 'error')
    el.removeAttribute('status')
    expect(el.getAttribute('aria-invalid')).toBe('true')
  })

  it('status 非法值静默回落（不镜像）', () => {
    const el = mount({ status: 'critical' })
    expect(el.hasAttribute('data-status')).toBe(false)
  })

  // ===== focus / blur（本批新增） =====

  it('oas-focus / oas-blur 事件随内部 button 焦点派发', () => {
    const el = mount()
    const events: string[] = []
    el.addEventListener('oas-focus', () => events.push('focus'))
    el.addEventListener('oas-blur', () => events.push('blur'))
    sw(el).dispatchEvent(new FocusEvent('focus'))
    sw(el).dispatchEvent(new FocusEvent('blur'))
    expect(events).toEqual(['focus', 'blur'])
  })

  it('focus()/blur() 委托到内部 button', () => {
    const el = mount()
    const btn = sw(el)
    const focusSpy = vi.spyOn(btn, 'focus')
    const blurSpy = vi.spyOn(btn, 'blur')
    el.focus()
    el.blur()
    expect(focusSpy).toHaveBeenCalled()
    expect(blurSpy).toHaveBeenCalled()
  })

  // ===== 热区修复（机制层断言；视觉以浏览器复核为准） =====

  it('宿主宽度收缩到内容宽（width: fit-content 进样式表，防竖向容器整行拉伸）', () => {
    mount()
    const style = readShadowStyleText(document.querySelector('oas-switch')!.shadowRoot!)
    expect(style).toContain('width: fit-content')
  })

  it('CSS 变量宽度通道：--oas-switch-width/--oas-switch-height/--oas-switch-thumb-size 进样式表（各尺寸档兜底）', () => {
    mount()
    const style = readShadowStyleText(document.querySelector('oas-switch')!.shadowRoot!)
    expect(style).toContain('var(--oas-switch-width, 40px)')
    expect(style).toContain('var(--oas-switch-width, 28px)')
    expect(style).toContain('var(--oas-switch-height, 22px)')
    expect(style).toContain('var(--oas-switch-thumb-size, 18px)')
  })

  it('开启态文字回落实色 on-primary（glass 的 --oas-color-bg 半透明，禁止再作文字色）', () => {
    mount()
    const style = readShadowStyleText(document.querySelector('oas-switch')!.shadowRoot!)
    expect(style).toContain('var(--oas-switch-on-color, var(--oas-color-text-on-primary))')
    expect(style, '开启态文字不得回落半透明 bg token').not.toContain('var(--oas-switch-on-color, var(--oas-color-bg))')
  })

  it('开启态轨道消费 --oas-glass-switch-track-mix（无玻璃层回落 100%，原色零变化）', () => {
    mount()
    const style = readShadowStyleText(document.querySelector('oas-switch')!.shadowRoot!)
    expect(style).toContain(
      'color-mix(in srgb, var(--oas-color-primary) var(--oas-glass-switch-track-mix, 100%), black)',
    )
  })

  it('开启态 loading spinner 吃 --oas-switch-on-color 自定义 on 色（回落实色 on-primary）', () => {
    mount()
    const style = readShadowStyleText(document.querySelector('oas-switch')!.shadowRoot!)
    const rule = style.match(/button\[aria-checked='true'\] \.spinner\s*\{[^}]*\}/)?.[0] ?? ''
    // 自定义浅色轨（color 属性）下 JS 注入深色 on 色：spinner 必须与轨道内文案同源，否则固定
    // 白色 spinner 压在浅轨上不可见；无自定义色时回落实色 on-primary（glass 半透明 bg 不可读）。
    expect(rule, 'checked spinner 规则应存在').toContain('var(--oas-switch-on-color, var(--oas-color-text-on-primary))')
    expect(rule, 'checked spinner 不得再回落到半透明 bg token').not.toContain('var(--oas-color-bg)')
  })

  // ===== 块级拉伸热区：宿主被显式拉宽时整行可点（对齐 iOS 设置项点击语义） =====

  it('块级拉伸时点击宿主自身空白区可切换（宿主 click 委托 toggle）', () => {
    const el = mount()
    el.style.width = '360px' // 模拟竖向容器把宿主拉成整行宽
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(el.hasAttribute('checked')).toBe(true)
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(el.hasAttribute('checked')).toBe(false)
  })

  it('宿主委托不重复触发：点击内部 button 仍只切换一次', () => {
    const el = mount()
    let count = 0
    el.addEventListener('oas-change', () => count++)
    sw(el).click()
    expect(count).toBe(1)
    expect(el.hasAttribute('checked')).toBe(true)
  })

  it('点击外部 label 区域走 label for 通道，不重复触发', () => {
    const el = mount({ label: '消息通知' })
    let count = 0
    el.addEventListener('oas-change', () => count++)
    extLabel(el).click()
    expect(count).toBe(1)
    expect(el.hasAttribute('checked')).toBe(true)
  })

  it('disabled/loading 时宿主空白区点击不切换（拦截与 button 一致）', () => {
    const disabled = mount({ disabled: '' })
    disabled.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(disabled.hasAttribute('checked')).toBe(false)
    const loading = mount({ loading: '' })
    loading.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(loading.hasAttribute('checked')).toBe(false)
  })
})

describe('OASSwitch RTL 逻辑方向化', () => {
  it('dir=rtl 时宿主镜像 data-rtl，默认 LTR 不带该标记', () => {
    const ltr = mount()
    expect(ltr.hasAttribute('data-rtl')).toBe(false)
    const rtl = mount({ dir: 'rtl' })
    expect(rtl.hasAttribute('data-rtl')).toBe(true)
  })

  it('CSS 含滑块锚定侧反向覆盖（data-rtl 下未开启贴视觉终点、开启贴视觉起点），label/spinner 走逻辑属性', () => {
    const el = mount()
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toContain(":host([data-rtl]) button:not([aria-checked='true']) .thumb")
    expect(css).toContain(":host([data-rtl]) button[aria-checked='true'] .thumb")
    // 轨道内文案让位与 spinner 对侧定位逻辑化（物理 padding-left/right、left/right 定位清零）
    expect(css).not.toMatch(/padding-(left|right)/)
    expect(css).not.toMatch(/\.spinner \{[^}]*[^-a-z](left|right):/)
  })
})

describe('form-associated（原生表单集成）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  const fakeInternals = (el: OASSwitch) => {
    const fake = { setFormValue: vi.fn(), setValidity: vi.fn(), labels: null, form: null }
    ;(el as unknown as { internals_: unknown }).internals_ = fake
    return fake
  }

  it('静态声明 formAssociated = true；无 ElementInternals 环境下 labels/form 为 null（静默降级）', () => {
    expect((OASSwitch as unknown as { formAssociated: boolean }).formAssociated).toBe(true)
    const el = mount({})
    expect(el.labels).toBeNull()
    expect(el.form).toBeNull()
  })

  it('开提交 true-value（缺省 on）；关提交 null（false-value 不进 FormData，照 checkbox「开才提交」语义）', () => {
    const el = mount({})
    const fake = fakeInternals(el)
    sw(el).click()
    expect(fake.setFormValue).toHaveBeenLastCalledWith('on')
    sw(el).click()
    expect(fake.setFormValue).toHaveBeenLastCalledWith(null)

    const mapped = mount({ 'true-value': 'YES', 'false-value': 'NO' })
    const fakeMapped = fakeInternals(mapped)
    sw(mapped).click()
    expect(fakeMapped.setFormValue).toHaveBeenLastCalledWith('YES')
    sw(mapped).click()
    expect(fakeMapped.setFormValue).toHaveBeenLastCalledWith(null)
  })

  it('受控 checked 写入同步原生表单数据', () => {
    const el = mount({})
    const fake = fakeInternals(el)
    el.setAttribute('checked', '')
    expect(fake.setFormValue).toHaveBeenLastCalledWith('on')
    el.removeAttribute('checked')
    expect(fake.setFormValue).toHaveBeenLastCalledWith(null)
  })

  it('formResetCallback：恢复 checked 属性初始态并重同步，不派发事件', () => {
    const el = mount({ checked: '' }) // 初始开
    const fake = fakeInternals(el)
    sw(el).click() // 用户切到关（翻转属性、置脏冻结基线在「开」）
    expect(el.hasAttribute('checked')).toBe(false)
    let fired = 0
    el.addEventListener('oas-change', () => fired++)
    el.formResetCallback()
    expect(el.hasAttribute('checked')).toBe(true)
    expect(fake.setFormValue).toHaveBeenLastCalledWith('on')
    expect(fired).toBe(0)

    const off = mount() // 初始关
    const fakeOff = fakeInternals(off)
    sw(off).click() // 用户切到开
    off.formResetCallback()
    expect(off.hasAttribute('checked')).toBe(false)
    expect(fakeOff.setFormValue).toHaveBeenLastCalledWith(null)
  })

  it('required 校验链：关 → valueMissing、开 → 合法；required 属性变化即时重同步', () => {
    const el = mount({ required: '' })
    const fake = fakeInternals(el)
    // 解构断言 flags/message，不编码基类 setValidity 的传参细节（anchor 是否显式传 undefined 属实现细节）
    const lastFlags = (): unknown => fake.setValidity.mock.calls.at(-1)?.[0]
    el.setAttribute('size', 'small') // 触发 update 重同步校验链（required+关 → valueMissing）
    expect(lastFlags()).toEqual({ valueMissing: true })
    expect(typeof fake.setValidity.mock.calls.at(-1)?.[1]).toBe('string')
    sw(el).click()
    expect(lastFlags()).toEqual({})
    el.removeAttribute('required')
    expect(lastFlags()).toEqual({})
    sw(el).click() // 切回关（开态下重加 required 是合法的，先恢复关态再验证）
    el.setAttribute('required', '')
    expect(lastFlags()).toEqual({ valueMissing: true })
  })

  it('formDisabledCallback：表单链路禁用并入（不回写 disabled 属性防自锁），解除后恢复', () => {
    const el = mount({})
    el.formDisabledCallback(true)
    expect(el.hasAttribute('disabled'), '不回写 disabled 属性（自锁防线）').toBe(false)
    expect(sw(el).disabled).toBe(true)
    expect(el.hasAttribute('data-disabled')).toBe(true)
    el.formDisabledCallback(false)
    expect(sw(el).disabled).toBe(false)
    expect(el.hasAttribute('data-disabled')).toBe(false)
  })

  it('label 点击（派到宿主的 click）聚焦内层 button；点击内层不再重复聚焦', () => {
    const el = mount({})
    const spy = vi.spyOn(sw(el), 'focus')
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(spy).toHaveBeenCalledTimes(1)
    spy.mockClear()
    sw(el).dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(spy).not.toHaveBeenCalled()
  })

  it('innerControl 覆盖为内层 button；focus() 转递', () => {
    const el = mount({})
    expect((el as unknown as { innerControl: HTMLElement | null }).innerControl).toBe(sw(el))
    const spy = vi.spyOn(sw(el), 'focus')
    el.focus()
    expect(spy).toHaveBeenCalledTimes(1)
  })
})

describe('OASSwitch description 与 variant=card（对齐 checkbox/radio 选择卡形态）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function descWrap(el: OASSwitch): HTMLElement {
    return el.shadowRoot!.querySelector('.description')!
  }

  function flushSlot(): Promise<void> {
    // MutationObserver / slotchange 回调在宏任务后，等一个宏任务
    return new Promise((r) => setTimeout(r, 0))
  }

  it('description 属性渲染描述文本（副文本，弱化色）', () => {
    const el = mount({ label: '消息通知', description: '接收产品与运营消息' })
    expect(descWrap(el).hidden).toBe(false)
    expect(descWrap(el).querySelector<HTMLElement>('.desc-text')!.textContent).toBe('接收产品与运营消息')
  })

  it('无 description 时描述区隐藏（零足迹）', () => {
    const el = mount({ label: '消息通知' })
    expect(descWrap(el).hidden).toBe(true)
  })

  it('slot[name=description] 有内容时优先于属性文本（属性文本让位隐藏）', async () => {
    const el = mount({ label: '消息通知', description: '属性描述' })
    const rich = document.createElement('span')
    rich.setAttribute('slot', 'description')
    rich.textContent = '富描述'
    el.appendChild(rich)
    await flushSlot()
    expect(descWrap(el).hidden).toBe(false)
    expect(descWrap(el).querySelector<HTMLElement>('.desc-text')!.hidden).toBe(true)
  })

  it('variant=card 镜像 data-variant；非法值回落 default（不加 data-variant=card）', () => {
    expect(mount({ variant: 'card' }).getAttribute('data-variant')).toBe('card')
    expect(mount({ variant: 'card' }).hasAttribute('data-variant')).toBe(true)
    expect(mount().getAttribute('data-variant')).toBe('default')
    expect(mount({ variant: 'huge' }).getAttribute('data-variant')).toBe('default')
  })

  it('card：点击宿主空白区切换（整卡可点，热区=卡片盒）', () => {
    const el = mount({ variant: 'card', label: '消息通知', description: '副文本' })
    expect(el.hasAttribute('checked')).toBe(false)
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(el.hasAttribute('checked')).toBe(true)
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(el.hasAttribute('checked')).toBe(false)
  })

  it('card disabled：宿主空白点击不切换', () => {
    const el = mount({ variant: 'card', disabled: '', label: '禁用卡' })
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(el.hasAttribute('checked')).toBe(false)
  })

  it('card + description 组合：描述渲染在卡片内（结构语义对齐 checkbox card 的 content/description）', () => {
    const el = mount({ variant: 'card', label: '云端同步', description: '更改将自动保存' })
    expect(el.getAttribute('data-variant')).toBe('card')
    expect(descWrap(el).textContent).toContain('更改将自动保存')
  })

  it('CSS：card 形态规则存在（描边容器 / hover / checked 着色 / disabled / status 三色）', () => {
    const css = readShadowStyleText(mount({ variant: 'card' }).shadowRoot!)
    expect(css).toMatch(/:host\(\[data-variant='card'\]\)\s*{[^}]*--oas-color-border/)
    expect(css).toMatch(/:host\(\[data-variant='card'\]:hover\)\s*{[^}]*--oas-color-primary/)
    expect(css).toMatch(/:host\(\[data-variant='card'\]\[checked\]\)\s*{[^}]*color-mix\(/)
    expect(css).toMatch(/:host\(\[data-variant='card'\]\[disabled\]\)[^{]*{[^}]*--oas-color-bg-disabled/)
    expect(css).toMatch(/:host\(\[data-variant='card'\]\[data-status='success'\]\)\s*{[^}]*--oas-color-success/)
    expect(css).toMatch(/:host\(\[data-variant='card'\]\[data-status='warning'\]\)\s*{[^}]*--oas-color-warning/)
    expect(css).toMatch(/:host\(\[data-variant='card'\]\[data-status='error'\]\)[^{]*{[^}]*--oas-color-danger/)
  })

  it('CSS：描述样式规则存在（块级副文本 + 隐藏态零足迹）', () => {
    const css = readShadowStyleText(mount().shadowRoot!)
    expect(css).toMatch(/\.description\s*{[^}]*display:\s*block/)
    expect(css).toMatch(/\.description\[hidden\]\s*{[^}]*display:\s*none/)
  })
})

/** 提取全部 @media (prefers-reduced-motion: reduce) 块（花括号计数，支持嵌套规则） */
function collectReducedMotionBlocks(css: string): string[] {
  const blocks: string[] = []
  let idx = css.indexOf('@media (prefers-reduced-motion: reduce)')
  while (idx !== -1) {
    const open = css.indexOf('{', idx)
    let depth = 0
    let end = -1
    for (let i = open; i < css.length; i++) {
      if (css[i] === '{') depth++
      else if (css[i] === '}') {
        depth--
        if (depth === 0) {
          end = i + 1
          break
        }
      }
    }
    if (end === -1) break
    blocks.push(css.slice(idx, end))
    idx = css.indexOf('@media (prefers-reduced-motion: reduce)', end)
  }
  return blocks
}

describe('OASSwitch prefers-reduced-motion 降级', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('reduce 下 loading 转圈停用、滑块位移过渡降为近即时（状态即达）', () => {
    const css = readShadowStyleText(mount({ loading: '' }).shadowRoot!)
    expect(css).toContain('@keyframes oas-spin')
    expect(css).toMatch(/\.spinner\s*\{[^}]*animation:\s*oas-spin/)
    expect(css).toMatch(/\.thumb\s*\{[^}]*transition:\s*left/)
    const blocks = collectReducedMotionBlocks(css)
    expect(blocks.length, '存在 prefers-reduced-motion: reduce 降级块').toBeGreaterThanOrEqual(1)
    const joined = blocks.join('\n')
    expect(joined).toContain('.spinner')
    expect(joined).toMatch(/\.spinner\s*\{[^}]*animation:\s*none/)
    // 滑块过渡近即时：transition-duration 0.01ms（位移即达，无滑动动画）
    expect(joined).toMatch(/\.thumb\s*\{[^}]*transition-duration:\s*0\.01ms/)
  })
})
