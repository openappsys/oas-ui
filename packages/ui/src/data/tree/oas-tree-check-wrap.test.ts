import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { setLocale } from '@oas-ui/i18n'
// 副作用导入必须显式：仅 `import { OASTree } from './index.js'` 会在类型擦除后变成
// 未使用导入被丢弃，customElements.define 不执行、createElement 不升级（C-1 教训）
import './index.js'
import type { OASTree } from './index.js'

describe('tree 勾选框热区委托（R2 取证）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('wrap.click() 程序化委托：勾选翻转 + 宿主回写', async () => {
    const el = document.createElement('oas-tree') as OASTree
    el.setAttribute('checkable', '')
    el.setAttribute(
      'data',
      JSON.stringify([
        { key: 'n1', label: '节点一' },
        { key: 'n2', label: '节点二' },
      ]),
    )
    document.body.appendChild(el)
    await new Promise((r) => setTimeout(r, 30))
    const box = el.shadowRoot!.querySelector<HTMLInputElement>('input.check')!
    const wrap = el.shadowRoot!.querySelector<HTMLElement>('.check-wrap')!
    expect(box.checked, '初始未勾选').toBe(false)
    wrap.click()
    // tree 数据键字段 = key（默认 fields.idField）
    expect(JSON.parse(el.getAttribute('checked')!), 'wrap.click() 委托勾选落盘').toEqual(['n1'])
    // I-1 回归：热区外圈点击不得连带行选中（selected 不被改写）
    expect(el.getAttribute('selected'), '热区点击不触发行选中').toBe(null)
    // 再点：取消
    wrap.click()
    expect(JSON.parse(el.getAttribute('checked')!)).toEqual([])
  })

  it('去重窗：委托切换后短窗内的 label 转发 change 被吞（防双重翻转净零）', async () => {
    const el = document.createElement('oas-tree') as OASTree
    el.setAttribute('checkable', '')
    el.setAttribute(
      'data',
      JSON.stringify([
        { key: 'n1', label: '节点一' },
        { key: 'n2', label: '节点二' },
      ]),
    )
    document.body.appendChild(el)
    await new Promise((r) => setTimeout(r, 30))
    const box = el.shadowRoot!.querySelector<HTMLInputElement>('input.check')!
    const wrap = el.shadowRoot!.querySelector<HTMLElement>('.check-wrap')!
    // 委托切换（真点击的主路径）
    wrap.click()
    expect(JSON.parse(el.getAttribute('checked')!)).toEqual(['n1'])
    // 模拟 label 默认激活转发的重复 change（100ms 去重窗内）：不得把勾选翻转回去
    box.checked = false
    box.dispatchEvent(new Event('change'))
    expect(JSON.parse(el.getAttribute('checked')!), '去重窗内的转发 change 被吞，勾选不回退').toEqual(['n1'])
    // 窗外 change 照常生效
    await new Promise((r) => setTimeout(r, 120))
    box.checked = false
    box.dispatchEvent(new Event('change'))
    expect(JSON.parse(el.getAttribute('checked')!), '窗外 change 正常切换').toEqual([])
  })
})
