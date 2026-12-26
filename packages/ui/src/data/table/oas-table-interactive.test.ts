import { describe, expect, it } from 'vitest'
import { isInteractiveEvent, isTruthyCell } from './oas-table-interactive.js'

/** 构造一个事件并指定 composedPath（happy-dom 的 composedPath 由真实 DOM 决定，这里直接打桩） */
function eventWithPath(path: EventTarget[]): Event {
  const e = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true })
  Object.defineProperty(e, 'composedPath', { value: () => path })
  return e
}

describe('isInteractiveEvent', () => {
  it('路径含原生交互控件（button/input/a[href]）→ true', () => {
    const btn = document.createElement('button')
    expect(isInteractiveEvent(eventWithPath([btn, document.body]))).toBe(true)
    const input = document.createElement('input')
    expect(isInteractiveEvent(eventWithPath([input, document.body]))).toBe(true)
    const a = document.createElement('a')
    a.setAttribute('href', 'https://example.com')
    expect(isInteractiveEvent(eventWithPath([a, document.body]))).toBe(true)
  })

  it('路径含无 href 的 <a>（oas-card 的 .card-link 整卡包装）→ false（占位锚点非交互内容）', () => {
    const a = document.createElement('a')
    a.className = 'card-link'
    const td = document.createElement('td')
    expect(isInteractiveEvent(eventWithPath([td, a, document.body]))).toBe(false)
  })

  it('路径含交互角色（role=button/option 等）→ true；结构角色（grid/row/gridcell）→ false', () => {
    const roleBtn = document.createElement('div')
    roleBtn.setAttribute('role', 'button')
    expect(isInteractiveEvent(eventWithPath([roleBtn, document.body]))).toBe(true)
    const gridcell = document.createElement('td')
    gridcell.setAttribute('role', 'gridcell')
    expect(isInteractiveEvent(eventWithPath([gridcell, document.body]))).toBe(false)
  })

  it('真实 DOM 冒泡：oas-card 无 href 包装内的 td 键盘事件 → false（range 键盘扩展回归）', () => {
    // 模拟 oas-card 的 shadow 结构：<a class="card-link"> 包住 slot，slot 里是 table 的 td
    const card = document.createElement('div')
    const a = document.createElement('a')
    a.className = 'card-link'
    const td = document.createElement('td')
    td.setAttribute('data-col', 'name')
    a.appendChild(td)
    card.appendChild(a)
    document.body.appendChild(card)
    let result: boolean | null = null
    td.addEventListener('keydown', (e) => {
      result = isInteractiveEvent(e)
    })
    td.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', shiftKey: true, bubbles: true, composed: true }))
    expect(result).toBe(false)
    card.remove()
  })
})

// isTruthyCell 单一事实源在共享叶子本模块：宿主 oas-table.ts 仅内部 import 消费、不再兼容再导出
// （避免非公开模块多出源码未导出的 d.ts 声明面）；展示与编辑两侧行为由各自组件用例与本纯函数用例共同锁定。
describe('isTruthyCell（共享叶子唯一事实源：checkbox 展示与编辑初值判定同口径）', () => {
  it('真值形态（true / 1 / "true" / "1" / "on"）全部判 true', () => {
    for (const v of [true, 1, 'true', '1', 'on']) {
      expect(isTruthyCell(v), `isTruthyCell(${JSON.stringify(v)})`).toBe(true)
    }
  })

  it('非真值形态（false / 0 / 2 / "false" / "0" / 空串 / null / undefined / 对象）判 false', () => {
    for (const v of [false, 0, 2, 'false', '0', '', null, undefined, {}, []]) {
      expect(isTruthyCell(v), `isTruthyCell(${JSON.stringify(v)})`).toBe(false)
    }
  })
})
