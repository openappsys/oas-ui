import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { setLocale } from '@oas-ui/i18n'

import '@oas-ui/i18n'
import { OASTable } from './index.js'
// 行内编辑用例经主路径 index 已默认含编辑能力（显式 import 幂等冗余，与既有测试文件同惯例）
import './edit/index.js'

/**
 * T32 同缺陷类残余（settle 管线静默拆编辑的「同屏交互」向量 ×2）+ row-key 列切格中断：
 *
 * settleEdit 三条调用路径（update 增量快路径 / update 全量 / 虚拟滚动帧）对进行中编辑
 * 无差别静默 exitEdit。同屏交互触发的两条路径此前绕过了 T32#1 的「可编辑格点击让位」
 * 守卫：
 * - 向量①：编辑被校验拦截后单击非可编辑格 → 行点击选中重建 → settleEdit 静默拆编辑
 *   （零事件、已输内容丢弃、invalid 标记同被抹掉）；
 * - 向量②：checkable 表编辑中点勾选框 → blur 因 relatedTarget 在 shadow 内被豁免不提交
 *   → change → update → settleEdit 静默拆（合法已输内容也无事件丢弃）。
 *
 * 修法（与切格/失焦同语义）：同屏交互处理器在写 selected 前先经 submitActiveEdit() 走
 * 提交校验——成功则编辑正常收尾（oas-edit / oas-edit-cancel 派发）后继续选中/勾选；拦截
 * 则留编辑态 + oas-edit-invalid，中止本次交互（不写 selected → update 管线无从拆编辑）。
 * 虚拟滚动 / 外部数据变化的 settle 静默拆语义属刻意设计（视野外编辑器无意义），不在此列。
 *
 * row-key 列切格中断（缺陷 B）：切格先提交行键列改值 → 非受控回写同步重建 tbody →
 * enterEdit 活节点重查按游离 td 上的旧键 findRow 落空（重建行 data-key 已是新键）→
 * 目标格不开编辑器、焦点丢失。修法：重查键感知「行键列已编辑」（新键回落 + 游离行
 * data-row-index 兜底），提交半程 focusCell 同式键感知。
 */

/** 恒拒校验（validate 函数不能走 attribute JSON，列经 property 赋值——既有同惯例） */
const reject = (): string => '校验不通过'

/** 合成 click（bubbles：tr 处理器与表级手工双击判定都在冒泡路径上） */
function click(td: HTMLTableCellElement): void {
  td.dispatchEvent(new MouseEvent('click', { bubbles: true }))
}

/** 合成 dblclick（真实序列第三段：浏览器在第二次 click 之后派发） */
function dblclick(td: HTMLTableCellElement): void {
  td.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
}

/** 向量①建模：name/code 可编辑（code 带可选校验）+ note 非可编辑格 */
function mountVec1(opts: { codeValidate?: boolean } = {}): OASTable {
  const el = new OASTable()
  el.setAttribute('editable', '')
  el.setAttribute('row-key', 'name')
  el.setAttribute('data', JSON.stringify([{ name: '张三', code: 'A1', note: '备注' }]))
  el.columns = [
    { key: 'name', title: '姓名', editable: true },
    { key: 'code', title: '编码', editable: true, ...(opts.codeValidate === false ? {} : { validate: reject }) },
    { key: 'note', title: '备注' },
  ]
  document.body.appendChild(el)
  return el
}

/** 向量②建模：checkable（可选 radio 单选档）+ name/code 可编辑（code 带可选校验） */
function mountVec2(opts: { radio?: boolean; codeValidate?: boolean } = {}): OASTable {
  const el = new OASTable()
  el.setAttribute('editable', '')
  el.setAttribute('checkable', opts.radio ? 'radio' : '')
  el.setAttribute('row-key', 'name')
  el.setAttribute('data', JSON.stringify([{ name: '张三', code: 'A1' }]))
  el.columns = [
    { key: 'name', title: '姓名', editable: true },
    { key: 'code', title: '编码', editable: true, ...(opts.codeValidate === false ? {} : { validate: reject }) },
  ]
  document.body.appendChild(el)
  return el
}

function cellOf(el: OASTable, key: string): HTMLTableCellElement {
  return [...el.shadowRoot!.querySelectorAll<HTMLTableCellElement>('tbody td[data-col]')].filter(
    (td) => td.getAttribute('data-col') === key,
  )[0]!
}

describe('table 编辑：同屏交互触发提交（settle 静默拆残余 ×2）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('向量①：非法值点非可编辑格 = 失焦拦截恰 1 次 + 点击中止选中（编辑态与输入全保留）', () => {
    const el = mountVec1()
    let invalids = 0
    let rowClicks = 0
    el.addEventListener('oas-edit-invalid', () => invalids++)
    el.addEventListener('oas-row-click', () => rowClicks++)
    const codeTd = cellOf(el, 'code')
    dblclick(codeTd)
    const input = codeTd.querySelector<HTMLInputElement>('input.cell-editor')!
    expect(input, '前置：编辑器已挂载').toBeInstanceOf(HTMLElement)
    input.value = 'zzz'
    // 真实浏览器时序：mousedown 先把焦点移到 body（非可编辑 td 不可聚焦）→ 编辑器失焦
    // 先行提交 → 校验拦截（留编辑态 + invalid）。合成等价：直派 focusout 走同一处理器
    input.dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true }))
    expect(invalids, '失焦拦截恰派发一次 oas-edit-invalid').toBe(1)
    // 随后的 click：行点击处理器让位中止（不重复提交 → 不二次派发 invalid；不写 selected
    // → update 管线 settleEdit 无从拆编辑）
    click(cellOf(el, 'note'))
    expect(invalids, 'click 不重复提交（同一非法值不二次派发 invalid）').toBe(1)
    expect(cellOf(el, 'code').getAttribute('data-editing'), '留在旧格继续编辑（已输内容不丢）').toBe('true')
    expect(cellOf(el, 'code').getAttribute('data-invalid'), '旧格保留校验失败标记').toBe('true')
    expect(cellOf(el, 'code').querySelector<HTMLInputElement>('input.cell-editor')?.value, '输入值保留').toBe('zzz')
    expect(JSON.parse(el.getAttribute('data')!)[0].code, '拦截不写数据').toBe('A1')
    expect(el.getAttribute('selected'), '中止行选中（不写 selected）').toBeNull()
    expect(rowClicks, '中止行点击选中（不派发 oas-row-click）').toBe(0)
  })

  it('向量①：合法值点非可编辑格 = 失焦提交 + 选中照常（oas-edit 恰 1 次）', () => {
    const el = mountVec1({ codeValidate: false })
    let edits = 0
    let rowClicks = 0
    el.addEventListener('oas-edit', () => edits++)
    el.addEventListener('oas-row-click', () => rowClicks++)
    const codeTd = cellOf(el, 'code')
    dblclick(codeTd)
    codeTd.querySelector<HTMLInputElement>('input.cell-editor')!.value = 'B9'
    // 「焦点出组件」分支模型（合成 focusout relatedTarget=null → 失焦链真实提交）：提交后
    // editState 清空 → 行点击守卫 hasActiveEdit 落空 → 选中/row-click 照常执行（合法已输内容不丢）。
    // 真浏览器点非可编辑格的焦点实际落表内滚动容器（失焦被豁免），走的是「点击通道补提交 + 冻结」
    // 分支——与 qa-regression 真实鼠标用例（selected 冻结为 ''）互补，两分支终态都不丢输入
    codeTd
      .querySelector<HTMLInputElement>('input.cell-editor')!
      .dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true }))
    expect(edits, '失焦提交恰派发一次 oas-edit').toBe(1)
    click(cellOf(el, 'note'))
    expect(JSON.parse(el.getAttribute('data')!)[0].code, '提交回写数据').toBe('B9')
    expect(cellOf(el, 'code').getAttribute('data-editing'), '旧格退出编辑').toBeNull()
    expect(el.getAttribute('selected'), '行选中照常切换').toBe('张三')
    expect(rowClicks, 'oas-row-click 照常派发').toBe(1)
  })

  it('向量①：合法编辑点非可编辑格（无失焦环境合成 click）= 提交照做 + 选中手势冻结（与真实浏览器同语义）', () => {
    const el = mountVec1({ codeValidate: false })
    let edits = 0
    let rowClicks = 0
    el.addEventListener('oas-edit', () => edits++)
    el.addEventListener('oas-row-click', () => rowClicks++)
    const codeTd = cellOf(el, 'code')
    dblclick(codeTd)
    codeTd.querySelector<HTMLInputElement>('input.cell-editor')!.value = 'B9'
    // 「焦点在表内容器被豁免」分支模型（合成 click 不移动焦点、无失焦提交）：点击通道直接
    // 提交 + 选中手势冻结（不 toggle、不派 row-click）。真实浏览器该形态由失焦豁免记账
    // （lastInvalid 同值去重兜住不二次派发）——终态与真实鼠标用例（data-editing null 之前
    // 的拦截形态）互补；绝不落回「settleEdit 静默拆」旧行为
    click(cellOf(el, 'note'))
    expect(edits, '合法已输内容提交（oas-edit 恰 1 次）').toBe(1)
    expect(rowClicks, '编辑期选中手势冻结（不派发 oas-row-click）').toBe(0)
    expect(cellOf(el, 'code').getAttribute('data-editing'), '编辑态收尾').toBeNull()
    expect(JSON.parse(el.getAttribute('data')!)[0].code, '提交回写数据').toBe('B9')
    expect(el.getAttribute('selected'), '选中手势冻结（合成 dblclick 无先行 click 选中）').toBeNull()
  })

  it('向量②：checkable 非法值点勾选框 = 校验拦截（留编辑态 + 勾选还原 + 不派发 oas-check）', () => {
    const el = mountVec2()
    let invalids = 0
    let checks = 0
    el.addEventListener('oas-edit-invalid', () => invalids++)
    el.addEventListener('oas-check', () => checks++)
    const codeTd = cellOf(el, 'code')
    dblclick(codeTd)
    const input = codeTd.querySelector<HTMLInputElement>('input.cell-editor')!
    input.value = 'zzz'
    const box = el.shadowRoot!.querySelector<HTMLInputElement>('tbody .check-cell input[type="checkbox"]')!
    box.click()
    expect(invalids, '校验拦截恰派发一次 oas-edit-invalid（不静默拆）').toBe(1)
    expect(cellOf(el, 'code').getAttribute('data-editing'), '留在旧格继续编辑（已输内容不丢）').toBe('true')
    expect(cellOf(el, 'code').querySelector<HTMLInputElement>('input.cell-editor')?.value, '输入值保留').toBe('zzz')
    expect(JSON.parse(el.getAttribute('data')!)[0].code, '拦截不写数据').toBe('A1')
    expect(el.getAttribute('selected'), '拦截中止勾选（不写 selected）').toBeNull()
    expect(checks, '拦截不派发 oas-check').toBe(0)
    expect(box.checked, '勾选框视觉还原（原生激活已翻转，拦截后写回）').toBe(false)
  })

  it('向量②：checkable 合法值点勾选框 = 提交旧格后继续勾选（oas-edit / oas-check 各恰 1 次）', () => {
    const el = mountVec2({ codeValidate: false })
    let edits = 0
    let checks = 0
    el.addEventListener('oas-edit', () => edits++)
    el.addEventListener('oas-check', () => checks++)
    const codeTd = cellOf(el, 'code')
    dblclick(codeTd)
    codeTd.querySelector<HTMLInputElement>('input.cell-editor')!.value = 'B9'
    const box = el.shadowRoot!.querySelector<HTMLInputElement>('tbody .check-cell input[type="checkbox"]')!
    box.click()
    expect(edits, '提交恰派发一次 oas-edit（合法已输内容不丢）').toBe(1)
    expect(JSON.parse(el.getAttribute('data')!)[0].code, '提交回写数据').toBe('B9')
    expect(cellOf(el, 'code').getAttribute('data-editing'), '旧格退出编辑').toBeNull()
    expect(el.getAttribute('selected'), '行勾选照常写回').toBe('张三')
    expect(checks, 'oas-check 照常派发').toBe(1)
  })

  it('向量②：radio 单选档非法值点单选钮 = 校验拦截（留编辑态 + 单选钮还原 + 不派发 oas-check）', () => {
    const el = mountVec2({ radio: true })
    let invalids = 0
    let checks = 0
    el.addEventListener('oas-edit-invalid', () => invalids++)
    el.addEventListener('oas-check', () => checks++)
    const codeTd = cellOf(el, 'code')
    dblclick(codeTd)
    const input = codeTd.querySelector<HTMLInputElement>('input.cell-editor')!
    input.value = 'zzz'
    const radio = el.shadowRoot!.querySelector<HTMLInputElement>('tbody .check-cell input[type="radio"]')!
    radio.click()
    expect(invalids, '校验拦截恰派发一次 oas-edit-invalid').toBe(1)
    expect(cellOf(el, 'code').getAttribute('data-editing'), '留在旧格继续编辑').toBe('true')
    expect(JSON.parse(el.getAttribute('data')!)[0].code, '拦截不写数据').toBe('A1')
    expect(el.getAttribute('selected'), '拦截中止勾选').toBeNull()
    expect(checks, '拦截不派发 oas-check').toBe(0)
    expect(radio.checked, '单选钮还原未选态（click 默认激活被拦截）').toBe(false)
  })
})

describe('table 编辑：row-key 列改值后的切格与焦点（缺陷 B）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('row-key 列改值提交成功后切格（原生 dblclick 通道）：目标格正常开编辑 + 焦点在位', () => {
    const el = mountVec1({ codeValidate: false })
    // 进 name（行键列）编辑并改值（不提交）
    dblclick(cellOf(el, 'name'))
    const input = cellOf(el, 'name').querySelector<HTMLInputElement>('input.cell-editor')!
    expect(input, '前置：编辑器已挂载').toBeInstanceOf(HTMLElement)
    input.value = '李四'
    // 单发 dblclick 切格 = 原生 dblclick 通道（onTableDblClick）：真实慢速双击（超过 500ms
    // 手工判定窗口）/ 无 click 前缀的 dblclick 都走此路径——切格先提交 name（行键改值，
    // 非受控回写同步重建 tbody）→ enterEdit 活节点重查按游离 td 旧键落空 → 目标格不开
    // 编辑器、焦点丢失。快路径（click→click→dblclick）曾被「回声键不匹配误入兜底通道」
    // 巧合救活，此通道无回声可救、是真断路径
    dblclick(cellOf(el, 'code'))
    expect(JSON.parse(el.getAttribute('data')!)[0].name, '提交回写半程：行键改值落数据').toBe('李四')
    expect(
      el.shadowRoot!.querySelector('tr[data-key="李四"]'),
      '重建行挂新键（提交回写半程已恢复的口径）',
    ).toBeInstanceOf(HTMLTableRowElement)
    const codeTd = cellOf(el, 'code')
    expect(codeTd.getAttribute('data-editing'), '自动开编辑半程：目标格进入编辑').toBe('true')
    const editor = codeTd.querySelector<HTMLInputElement>('input.cell-editor')
    expect(el.shadowRoot!.activeElement, '焦点在位：目标格编辑器持焦').toBe(editor)
    expect(editor?.value, '目标格编辑器初值为该格原值').toBe('A1')
  })

  it('row-key 列改值提交成功后快路径三段切格（click→click→dblclick）：提交 + 切格 + 单一编辑格', () => {
    // 快路径端到端回归：修复前由「回声键不匹配误入兜底通道」巧合救活，修复后由切格重查
    // 正常完成——锁定终态（提交回写 + 目标格编辑 + 全表恰一格在编辑）不回归
    const el = mountVec1({ codeValidate: false })
    dblclick(cellOf(el, 'name'))
    const input = cellOf(el, 'name').querySelector<HTMLInputElement>('input.cell-editor')!
    input.value = '李四'
    click(cellOf(el, 'code'))
    click(cellOf(el, 'code'))
    dblclick(cellOf(el, 'code'))
    expect(JSON.parse(el.getAttribute('data')!)[0].name, '提交回写半程：行键改值落数据').toBe('李四')
    const codeTd = cellOf(el, 'code')
    expect(codeTd.getAttribute('data-editing'), '自动开编辑半程：目标格进入编辑').toBe('true')
    const editor = codeTd.querySelector<HTMLInputElement>('input.cell-editor')
    expect(el.shadowRoot!.activeElement, '焦点在位：目标格编辑器持焦').toBe(editor)
    expect(
      el.shadowRoot!.querySelectorAll('td[data-editing]').length,
      '全表恰一格在编辑（回声兜底与切格重查不双开编辑器）',
    ).toBe(1)
  })

  it('row-key 列改值 Enter 提交：焦点还给（新键下的）原格', () => {
    const el = mountVec1({ codeValidate: false })
    dblclick(cellOf(el, 'name'))
    const input = cellOf(el, 'name').querySelector<HTMLInputElement>('input.cell-editor')!
    input.value = '李四'
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(JSON.parse(el.getAttribute('data')!)[0].name, '提交回写数据').toBe('李四')
    expect(cellOf(el, 'name').getAttribute('data-editing'), '退出编辑').toBeNull()
    expect(el.shadowRoot!.activeElement, '焦点还给重建后的原格 td（按新键重查）').toBe(cellOf(el, 'name'))
  })
})

it('Important-A：排序态行键列改值跨位 = index 回落校验行键，绝不错行开编辑器', () => {
  // 排序态（asc）编辑显示末行 name 'c' → 改 'aa' 提交跨位（新序 [a, aa, b]）→ 切列提交
  // 的旧 index 回落命中 'b' 行——无行键校验时会在 'b' 行开编辑器（用户继续输入将覆写
  // 他行数据）。行键校验后维持安全失败：提交已回写、不自动切格、不错行。
  const el = new OASTable()
  el.setAttribute('editable', '')
  el.setAttribute('row-key', 'name')
  el.setAttribute('sort-key', 'name')
  el.setAttribute('sort-order', 'asc')
  el.setAttribute(
    'data',
    JSON.stringify([
      { name: 'c', code: 'C3' },
      { name: 'b', code: 'B2' },
      { name: 'a', code: 'A1' },
    ]),
  )
  el.columns = [
    { key: 'name', title: '姓名', editable: true },
    { key: 'code', title: '编码', editable: true },
  ]
  document.body.appendChild(el)
  let edits = 0
  el.addEventListener('oas-edit', () => edits++)
  const rows = () => el.shadowRoot!.querySelectorAll('tbody tr')
  // asc 展示序 [a, b, c]：显示末行（idx2）= name 'c' 行
  const lastRow = () => rows()[rows().length - 1] as HTMLTableRowElement
  expect(lastRow().getAttribute('data-key')).toBe('c')
  // 编辑显示末行 name → 改 'aa'
  dblclick(lastRow().querySelector('td[data-col="name"]') as HTMLTableCellElement)
  const nameInput = lastRow().querySelector('td[data-col="name"] input.cell-editor') as HTMLInputElement
  nameInput.value = 'aa'
  // 双击同 row 的 code 格（切列提交路径）：提交跨位重建 → 回落命中 idx2='b' → 行键校验拦下
  dblclick(lastRow().querySelector('td[data-col="code"]') as HTMLTableCellElement)
  // 提交已回写（数据 name c→aa，其余不动）
  expect(JSON.parse(el.getAttribute('data')!).map((r: { name: string }) => r.name)).toEqual(['aa', 'b', 'a'])
  // 绝不错行：'b' 行（新序 idx2）不得被开编辑器；全表无任何存活编辑器
  const bRow = [...rows()].find((r) => r.getAttribute('data-key') === 'b')!
  expect(bRow.querySelector('input.cell-editor')).toBeNull()
  expect(el.shadowRoot!.querySelectorAll('input.cell-editor').length).toBe(0)
  expect(edits, '提交成功派发一次 oas-edit').toBe(1)
  el.remove()
})
