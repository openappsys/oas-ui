import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { OASAutoComplete } from './index.js'

const OPTIONS = JSON.stringify([
  { label: '苹果', value: 'apple' },
  { label: '香蕉', value: 'banana' },
  { label: '橙子', value: 'orange' },
])

// T81 时序敏感用例独立成文件：vitest 每文件独立 happy-dom 环境，避免同文件前序用例的
// 全局状态（合成焦点/异步过滤排程）污染 Esc capture 补听断言。
describe('OASAutoComplete Esc capture 补听（T81：WebKit/Safari 点击 input 不移动焦点，Esc 悬空回归）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  function mount(): OASAutoComplete {
    const el = new OASAutoComplete()
    el.setAttribute('portal', 'off')
    el.setAttribute('options', OPTIONS)
    document.body.appendChild(el)
    return el
  }

  function input(el: OASAutoComplete): HTMLInputElement {
    return el.shadowRoot!.querySelector('input')!
  }

  /** 模拟输入：设置值并派发 input 事件（默认即同步展开面板） */
  function type(el: OASAutoComplete, text: string): void {
    const i = input(el)
    i.value = text
    i.dispatchEvent(new Event('input', { bubbles: true }))
  }

  it('焦点在组件外（body target）：capture 关闭面板 + 消费事件 + 焦点归还输入框', () => {
    const el = mount()
    type(el, 'a')
    expect(input(el).getAttribute('aria-expanded')).toBe('true')
    const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    document.body.dispatchEvent(ev)
    expect(ev.defaultPrevented, 'capture 补听必须消费 Esc（防穿透到底层 modal）').toBe(true)
    expect(input(el).getAttribute('aria-expanded'), '面板真实关闭').toBe('false')
    const ae = document.activeElement
    expect(ae === input(el) || ae === el, '焦点归还触发输入框').toBe(true)
  })

  it('焦点在组件内（input target）：交本地通道处置（capture 不抢，本地仍能关闭）', () => {
    const el = mount()
    type(el, 'a')
    const i = input(el)
    i.focus()
    i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    expect(i.getAttribute('aria-expanded'), '本地 Esc 关闭').toBe('false')
  })

  it('IME 组合态（composing）Esc 不关闭不消费（取消组词语义，对齐本地 Tab 分支守卫）', () => {
    const el = mount()
    type(el, 'a')
    input(el).dispatchEvent(new Event('compositionstart', { bubbles: true }))
    const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, isComposing: true })
    document.body.dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(false)
    expect(input(el).getAttribute('aria-expanded'), '组合期面板保持').toBe('true')
  })

  it('事件已被上层 preventDefault 时 capture 不重复消费', () => {
    const el = mount()
    // 上层 capture 先于组件 capture 注册（先执行 preventDefault，模拟同层先到者已消费）
    const front = (e: Event): void => e.preventDefault()
    document.addEventListener('keydown', front, true)
    type(el, 'a')
    expect(input(el).getAttribute('aria-expanded'), '前置：展开').toBe('true')
    const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    document.body.dispatchEvent(ev)
    document.removeEventListener('keydown', front, true)
    expect(input(el).getAttribute('aria-expanded'), '面板保持展开').toBe('true')
  })

  it('Tab 分支不回归：焦点在 body 派发 Tab 仍收面板', () => {
    const el = mount()
    type(el, 'a')
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }))
    expect(input(el).getAttribute('aria-expanded')).toBe('false')
  })

  it('焦点被其他可聚焦元素接管时不消费 Esc（T81 回归：后开上层浮层抢焦点场景）', () => {
    const el = mount()
    type(el, 'a')
    expect(input(el).getAttribute('aria-expanded')).toBe('true')

    // 模拟上层浮层/其他可聚焦元素接管焦点（modal B 打开后聚焦自身 dialog）
    const other = document.createElement('button')
    other.textContent = '上层浮层'
    document.body.appendChild(other)
    other.focus()
    expect(document.activeElement).toBe(other)
    const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    document.dispatchEvent(ev)
    expect(ev.defaultPrevented, '焦点已被接管：不消费 Esc（交由 overlay-stack/宿主处理）').toBe(false)
    expect(input(el).getAttribute('aria-expanded'), '面板保持展开').toBe('true')
    expect(document.activeElement, '焦点不抢回 trigger').toBe(other)
  })

  it('断连清理：el.remove() 后已断开实例的 handleDocTabKey 不再被调用（无断连监听泄漏核实）', () => {
    const el = mount()
    type(el, 'a')
    expect(input(el).getAttribute('aria-expanded')).toBe('true')
    // 显式断连（onCleanup 应摘除 handleDocTabKey 的 document capture 监听）
    el.remove()
    const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    document.body.dispatchEvent(ev)
    expect(ev.defaultPrevented, '已断开实例不得再消费 Esc（若 true = 断连监听泄漏）').toBe(false)
    // 泄漏实例（openState=true 未清理）会消费并驱动内部状态：aria 不得被改写
    expect(input(el).getAttribute('aria-expanded'), '断开实例状态不被驱动').toBe('true')
  })
})
