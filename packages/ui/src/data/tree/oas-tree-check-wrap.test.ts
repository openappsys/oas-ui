import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { setLocale } from '@oas-ui/i18n'
import { OASTree } from './index.js'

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
    // 再点：取消
    wrap.click()
    expect(JSON.parse(el.getAttribute('checked')!)).toEqual([])
  })
})
