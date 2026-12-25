import { describe, expect, it } from 'vitest'
import { syncInputChecked, syncInputValue, syncOptionsSelected } from './native-state.js'

describe('native-state 原生控件状态与属性同步', () => {
  it('syncInputValue：input 同步 .value 与 value 属性；textarea 同步 .value 与子文本；null 安全无操作', () => {
    const input = document.createElement('input')
    input.type = 'text'
    syncInputValue(input, '张三')
    expect(input.value).toBe('张三')
    expect(input.getAttribute('value')).toBe('张三')

    input.value = '用户草稿'
    syncInputValue(input, '外部覆盖')
    expect(input.value).toBe('外部覆盖')
    expect(input.getAttribute('value')).toBe('外部覆盖')

    const ta = document.createElement('textarea')
    syncInputValue(ta, '示例路 1 号')
    expect(ta.value).toBe('示例路 1 号')
    expect(ta.textContent).toBe('示例路 1 号')
    expect(ta.outerHTML).toBe('<textarea>示例路 1 号</textarea>')

    expect(() => syncInputValue(null, 'x')).not.toThrow()
  })

  it('syncInputChecked：checkbox/radio 同时同步 .checked 与 checked 属性；null 安全无操作', () => {
    const cb = document.createElement('input')
    cb.type = 'checkbox'
    syncInputChecked(cb, true)
    expect(cb.checked).toBe(true)
    expect(cb.getAttribute('checked')).toBe('')

    cb.checked = false
    syncInputChecked(cb, true)
    expect(cb.checked).toBe(true)
    expect(cb.hasAttribute('checked')).toBe(true)

    syncInputChecked(cb, false)
    expect(cb.checked).toBe(false)
    expect(cb.hasAttribute('checked')).toBe(false)
    expect(() => syncInputChecked(null, true)).not.toThrow()
  })

  it('syncOptionsSelected：按 select.value 写各 option 的 selected 属性（含取消其余项）；null 安全无操作', () => {
    const sel = document.createElement('select')
    for (const v of ['a', 'b', 'c']) {
      const opt = document.createElement('option')
      opt.value = v
      opt.textContent = v.toUpperCase()
      sel.appendChild(opt)
    }
    document.body.appendChild(sel)
    sel.value = 'b'
    syncOptionsSelected(sel)
    expect(sel.options[0]!.hasAttribute('selected')).toBe(false)
    expect(sel.options[1]!.getAttribute('selected')).toBe('')
    expect(sel.options[2]!.hasAttribute('selected')).toBe(false)
    expect(sel.outerHTML).toContain('<option value="b" selected="">B</option>')

    sel.value = 'c'
    syncOptionsSelected(sel)
    expect(sel.options[1]!.hasAttribute('selected')).toBe(false)
    expect(sel.options[2]!.hasAttribute('selected')).toBe(true)
    sel.remove()
    expect(() => syncOptionsSelected(null)).not.toThrow()
  })
})
