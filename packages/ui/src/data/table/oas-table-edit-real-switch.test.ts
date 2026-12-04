import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { setLocale } from '@oas-ui/i18n'

import '@oas-ui/i18n'
import { OASTable } from './index.js'
// 行内编辑用例经主路径 index 已默认含编辑能力（显式 import 幂等冗余，与既有测试文件同惯例）
import './edit/index.js'

/**
 * 真实鼠标双击切格回归（机制层）：既有切格用例全部以合成 dblclick 直接派发——绕过了
 * 真实输入的 click→click→dblclick 三段序列与行 click 选中重建管线，单测全绿而真实路径坏：
 * - 普通表：双击另一格的首击触发行选中重建 → update 管线 settleEdit 静默拆掉进行中的编辑
 *   （零事件、已输内容丢弃），第二击进入新格编辑——校验拦截完全被绕过；
 * - checkable 表：tr click 早退不重建，手工双击判定（click 委托）与原生 dblclick 双路都进
 *   enterEdit，同格重入守卫只去重「进入成功」，被校验拦截时不去重 → oas-edit-invalid 双派发。
 *
 * happy-dom 无 hit-test，用合成 click 派发走完同一事件管线（tr 处理器 → 表级手工双击判定
 * → 原生 dblclick 回声），真实浏览器终态由 qa-regression 真实鼠标 e2e（locator.dblclick）锁定。
 */

/** 恒拒校验（validate 函数不能走 attribute JSON，列经 property 赋值——rulesMount 同惯例） */
const reject = (): string => '校验不通过'

/** 合成 click（bubbles：tr 处理器与表级手工双击判定都在冒泡路径上） */
function click(td: HTMLTableCellElement): void {
  td.dispatchEvent(new MouseEvent('click', { bubbles: true }))
}

/** 合成 dblclick（真实序列第三段：浏览器在第二次 click 之后派发） */
function dblclick(td: HTMLTableCellElement): void {
  td.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
}

function mount(opts: { checkable?: boolean; codeValidate?: boolean } = {}): OASTable {
  const el = new OASTable()
  el.setAttribute('editable', '')
  if (opts.checkable) el.setAttribute('checkable', '')
  el.setAttribute('row-key', 'name')
  el.setAttribute('data', JSON.stringify([{ name: '张三', code: 'A1' }]))
  el.columns = [
    { key: 'name', title: '姓名', editable: true },
    { key: 'code', title: '编码', editable: true, ...(opts.codeValidate === false ? {} : { validate: reject }) },
  ]
  document.body.appendChild(el)
  return el
}

function cells(el: OASTable): HTMLTableCellElement[] {
  return [...el.shadowRoot!.querySelectorAll<HTMLTableCellElement>('tbody td[data-col]')]
}

function cellOf(el: OASTable, key: string): HTMLTableCellElement {
  return cells(el).filter((td) => td.getAttribute('data-col') === key)[0]!
}

describe('table 编辑真实鼠标双击切格（机制层）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('普通表：click→click→dblclick 切格被校验拦截（invalid 恰 1 次 + 留在旧格 + 不写数据）', () => {
    const el = mount()
    let invalids = 0
    el.addEventListener('oas-edit-invalid', () => invalids++)
    const codeTd = cellOf(el, 'code')
    dblclick(codeTd) // 进编辑
    const input = codeTd.querySelector<HTMLInputElement>('input.cell-editor')!
    expect(input, '前置：编辑器已挂载').toBeInstanceOf(HTMLElement)
    input.value = 'zzz'
    // 真实双击 name 格的完整三段：首击（行选中重建）/次击（手工双击判定命中）/原生回声
    click(cellOf(el, 'name'))
    click(cellOf(el, 'name'))
    dblclick(cellOf(el, 'name'))
    expect(invalids, '校验拦截恰派发一次 oas-edit-invalid（不静默拆、不双派发）').toBe(1)
    expect(codeTd.getAttribute('data-editing'), '留在旧格继续编辑').toBe('true')
    expect(cellOf(el, 'name').getAttribute('data-editing'), '目标格未进入编辑').toBeNull()
    expect(codeTd.getAttribute('data-invalid'), '旧格带校验失败标记').toBe('true')
    expect(JSON.parse(el.getAttribute('data')!)[0].code, '拦截不写数据').toBe('A1')
    expect(el.shadowRoot!.activeElement, '焦点交还旧格编辑器').toBe(input)
  })

  it('checkable 表：双路 dblclick 去重（invalid 恰 1 次）', () => {
    const el = mount({ checkable: true })
    let invalids = 0
    el.addEventListener('oas-edit-invalid', () => invalids++)
    const codeTd = cellOf(el, 'code')
    dblclick(codeTd)
    const input = codeTd.querySelector<HTMLInputElement>('input.cell-editor')!
    input.value = 'zzz'
    // checkable 无行选中重建：原生 dblclick 回声必达，与手工判定双路命中同一目标格
    click(cellOf(el, 'name'))
    click(cellOf(el, 'name'))
    dblclick(cellOf(el, 'name'))
    expect(invalids, '双路命中只派发一次 oas-edit-invalid').toBe(1)
    expect(codeTd.getAttribute('data-editing'), '留在旧格继续编辑').toBe('true')
    expect(cellOf(el, 'name').getAttribute('data-editing'), '目标格未进入编辑').toBeNull()
    expect(JSON.parse(el.getAttribute('data')!)[0].code, '拦截不写数据').toBe('A1')
  })

  it('普通表：合法值真实点击序列切格 = 提交旧格并切换新格（oas-edit 恰 1 次）', () => {
    const el = mount({ codeValidate: false })
    let edits = 0
    let invalids = 0
    el.addEventListener('oas-edit', () => edits++)
    el.addEventListener('oas-edit-invalid', () => invalids++)
    const codeTd = cellOf(el, 'code')
    dblclick(codeTd)
    const input = codeTd.querySelector<HTMLInputElement>('input.cell-editor')!
    input.value = 'B9'
    // 双击 name 格：旧格（code，合法值、非行键列）提交回写 → 切入新格编辑
    click(cellOf(el, 'name'))
    click(cellOf(el, 'name'))
    dblclick(cellOf(el, 'name'))
    expect(invalids, '合法值不拦截').toBe(0)
    expect(edits, '旧格提交恰派发一次 oas-edit').toBe(1)
    expect(JSON.parse(el.getAttribute('data')!)[0].code, '提交回写数据').toBe('B9')
    expect(cellOf(el, 'code').getAttribute('data-editing'), '旧格退出编辑').toBeNull()
    expect(cellOf(el, 'name').getAttribute('data-editing'), '新格进入编辑').toBe('true')
  })

  it('回声去重不吞真实二次双击：再次双击切格仍各派一次 invalid', () => {
    const el = mount()
    let invalids = 0
    el.addEventListener('oas-edit-invalid', () => invalids++)
    const codeTd = cellOf(el, 'code')
    dblclick(codeTd)
    codeTd.querySelector<HTMLInputElement>('input.cell-editor')!.value = 'zzz'
    // 第一次双击切格（拦截）
    click(cellOf(el, 'name'))
    click(cellOf(el, 'name'))
    dblclick(cellOf(el, 'name'))
    // 用户再试一次：新一轮 click→click→dblclick 必须照常判定、照常拦截
    click(cellOf(el, 'name'))
    click(cellOf(el, 'name'))
    dblclick(cellOf(el, 'name'))
    expect(invalids, '两次独立拦截各派发一次').toBe(2)
    expect(codeTd.getAttribute('data-editing'), '留在旧格继续编辑').toBe('true')
  })

  it('宿主在 oas-edit-invalid 移焦：提交重入守卫斩断 submitEdit ↔ focusout 递归', () => {
    const el = mount()
    let invalids = 0
    el.addEventListener('oas-edit-invalid', () => {
      invalids++
      // 宿主正当用法（table.md 错误汇总）：监听器内同步移焦到表格外 → 编辑器同步再失焦
      //（合成等价：真实浏览器 focus 转移派发 focusout，happy-dom 直派同一事件走同一处理器）
      const editor = cellOf(el, 'code').querySelector<HTMLElement>('input.cell-editor')
      editor?.dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true }))
    })
    const codeTd = cellOf(el, 'code')
    dblclick(codeTd)
    const input = codeTd.querySelector<HTMLInputElement>('input.cell-editor')!
    input.value = 'zzz'
    // 单次失焦提交（无守卫时：失焦提交 → invalid → 宿主移焦 → 编辑器再失焦 → 再提交 → …递归）
    input.dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true }))
    expect(invalids, '单次失焦只派发一次 oas-edit-invalid').toBe(1)
    expect(codeTd.getAttribute('data-editing'), '保持编辑态').toBe('true')
    expect(JSON.parse(el.getAttribute('data')!)[0].code, '拦截不写数据').toBe('A1')
  })
})
