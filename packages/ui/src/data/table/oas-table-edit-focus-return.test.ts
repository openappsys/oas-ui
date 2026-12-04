import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { setLocale } from '@oas-ui/i18n'

import '@oas-ui/i18n'
import { OASTable } from './index.js'
// 行内编辑用例经主路径 index 已默认含编辑能力（显式 import 幂等冗余，与既有测试文件同惯例）
import './edit/index.js'
// 三类组件编辑器副作用注册：oas-select / oas-date-picker（浮层通道）、oas-switch（checkbox 列组件通道）
import '../../form/select/index.js'
import '../../form/date-picker/index.js'
import '../../form/switch/index.js'

/**
 * 测试专用外部组件编辑器（attribute-only 宿主自定义 WC 契约形态）：
 * 不继承 OASFormElement（无基类 focus 委托 override）、value 走 attribute——
 * 模拟消费侧自带的编辑器组件（buildFormComponentEditor 注释声明的接入形态）。
 * 其 shadow 内 input 只有「穿透 shadow 找内部控件」的交还分支才能聚焦到。
 */
class BareCellEditor extends HTMLElement {
  constructor() {
    super()
    const root = this.attachShadow({ mode: 'open' })
    const input = document.createElement('input')
    input.className = 'bare-inner'
    root.appendChild(input)
  }
}
customElements.define('bare-cell-editor', BareCellEditor)

/**
 * light-DOM attribute-only 外部组件编辑器（无 shadow、input 直接作为宿主子节点）：
 * 部分消费侧 WC 不用 shadow DOM（attribute + light child 形态），其内部控件在 light DOM——
 * 穿透 shadow 的交还分支查不到，须有 light-DOM 兜底（旧 td.querySelector 时代能命中）。
 */
class LightDomCellEditor extends HTMLElement {
  connectedCallback(): void {
    if (this.querySelector('input')) return
    const input = document.createElement('input')
    input.className = 'light-inner'
    this.appendChild(input)
  }
}
customElements.define('light-dom-cell-editor', LightDomCellEditor)

/**
 * 编辑焦点交还回归：切格 / 失焦提交被校验拦截时，焦点必须回到原格编辑器。
 *
 * 缺陷史（T24 复审 Minor-1 → 实证修正）：切格拦截路径残存一份
 * td.querySelector('input, select') 交还实现——只覆盖原生编辑器，组件/浮层编辑器
 * （控件在各自 shadow 内）恒查 null。运行时焦点交还实际由 submitEdit 失败分支的
 * componentEl.focus() 兜住（库内组件经 OASFormElement 基类 override 委托内部控件），
 * 用户可见行为未失效；残行是误导性死代码——一旦 submitEdit 分支调整即静默退化。
 * 修复：交还收敛为编辑态统一 focus 通道（组件覆写 focus() 委托 / 无覆写穿透 shadow
 * 找内部控件 / 宿主兜底；原生通道聚焦 td 内编辑器），submitEdit 失败分支与切格
 * 中止两路共用，删除交还点的平行实现。
 *
 * 断言口径（happy-dom 与真实浏览器一致）：
 * - el.shadowRoot.activeElement：焦点在嵌套 shadow 内时 retarget 到宿主组件（修复前
 *   停在目标格 td，修复后为编辑器组件）；
 * - comp.shadowRoot.activeElement：仅在焦点确已回到该组件 shadow 内时查询（happy-dom
 *   对跨树查询的 retarget 实现有缺陷，焦点在表格外时不可用）。
 */

/** 恒拒校验（validate 函数不能走 attribute JSON，列经 property 赋值——rulesMount 同惯例） */
const reject = (): string => '校验不通过'

function focusMount(): OASTable {
  const el = new OASTable()
  el.setAttribute('editable', '')
  el.setAttribute('row-key', 'name')
  el.setAttribute(
    'data',
    JSON.stringify([
      { name: '张三', code: 'A1', dept: 'fe', joined: '2026-03-15', on: true, sel: 'fe', bare: 'B1', light: 'L1' },
    ]),
  )
  el.columns = [
    { key: 'name', title: '姓名', editable: true },
    { key: 'code', title: '编码', editable: true, validate: reject },
    {
      key: 'dept',
      title: '部门',
      editable: true,
      editComponent: 'oas-select',
      editOptions: [
        { value: 'fe', label: '前端部' },
        { value: 'be', label: '后端部' },
      ],
      validate: reject,
    },
    { key: 'joined', title: '入职日期', editable: true, editComponent: 'oas-date-picker', validate: reject },
    { key: 'on', title: '开关', editable: true, type: 'checkbox', validate: reject },
    {
      key: 'sel',
      title: '下拉',
      editable: true,
      editor: 'select',
      editOptions: [
        { value: 'fe', label: '前端部' },
        { value: 'be', label: '后端部' },
      ],
      validate: reject,
    },
    { key: 'bare', title: '外部', editable: true, editComponent: 'bare-cell-editor', validate: reject },
    { key: 'light', title: '轻量', editable: true, editComponent: 'light-dom-cell-editor', validate: reject },
  ]
  document.body.appendChild(el)
  return el
}

function cells(el: OASTable): HTMLTableCellElement[] {
  return [...el.shadowRoot!.querySelectorAll<HTMLTableCellElement>('tbody td[data-col]')]
}

function cellOf(el: OASTable, key: string, row = 0): HTMLTableCellElement {
  return cells(el).filter((td) => td.getAttribute('data-col') === key)[row]!
}

/** 把单元格拉进编辑态（沿用既有测试的双击派发惯例） */
function enterEdit(el: OASTable, key: string): HTMLTableCellElement {
  const td = cellOf(el, key)
  td.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
  return td
}

describe('table 行内编辑焦点交还（切格 / 提交拦截 → 统一 focus 通道）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('oas-select 编辑器：切格被校验拦截，焦点交还原格浮层触发器', () => {
    const el = focusMount()
    let invalids = 0
    el.addEventListener('oas-edit-invalid', () => invalids++)
    const srcTd = enterEdit(el, 'dept')
    const comp = srcTd.querySelector<HTMLElement>('oas-select.cell-editor-component')!
    const trigger = comp.shadowRoot!.querySelector<HTMLElement>('.trigger')!
    // 前置：双击/点击已把焦点带到目标格 td（真实浏览器焦点转移序列的手工模拟）
    cellOf(el, 'name').focus()
    expect(el.shadowRoot!.activeElement, '前置：焦点已离开编辑器落到目标格').toBe(cellOf(el, 'name'))
    // 切格：目标格进编辑 → 旧格提交被 validate 拦截 → 切格中止 + 焦点交还
    cellOf(el, 'name').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    expect(invalids, '校验拦截派发 oas-edit-invalid').toBe(1)
    expect(srcTd.getAttribute('data-editing'), '旧格保持编辑态').toBe('true')
    expect(cellOf(el, 'name').getAttribute('data-editing'), '目标格未进入编辑').toBeNull()
    expect(cellOf(el, 'dept').querySelector('oas-select.cell-editor-component'), '编辑器仍在原格').toBe(comp)
    expect(srcTd.querySelector('.edit-error'), '错误条仍在').toBeInstanceOf(HTMLElement)
    expect(el.shadowRoot!.activeElement, '焦点交还原格编辑器（host retarget 口径）').toBe(comp)
    expect(comp.shadowRoot!.activeElement, '焦点落在浮层触发器').toBe(trigger)
    expect(JSON.parse(el.getAttribute('data')!)[0].dept, '拦截不写数据').toBe('fe')
  })

  it('oas-date-picker 编辑器：切格被校验拦截，焦点交还原格浮层触发器（穿透 shadow）', () => {
    const el = focusMount()
    let invalids = 0
    el.addEventListener('oas-edit-invalid', () => invalids++)
    const srcTd = enterEdit(el, 'joined')
    const comp = srcTd.querySelector<HTMLElement>('oas-date-picker.cell-editor-component')!
    const trigger = comp.shadowRoot!.querySelector<HTMLElement>('input.trigger')!
    cellOf(el, 'name').focus()
    expect(el.shadowRoot!.activeElement, '前置：焦点已离开编辑器落到目标格').toBe(cellOf(el, 'name'))
    cellOf(el, 'name').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    expect(invalids, '校验拦截派发 oas-edit-invalid').toBe(1)
    expect(srcTd.getAttribute('data-editing'), '旧格保持编辑态').toBe('true')
    expect(cellOf(el, 'name').getAttribute('data-editing'), '目标格未进入编辑').toBeNull()
    expect(el.shadowRoot!.activeElement, '焦点交还原格编辑器（host retarget 口径）').toBe(comp)
    expect(comp.shadowRoot!.activeElement, '焦点落在浮层触发器').toBe(trigger)
    expect(JSON.parse(el.getAttribute('data')!)[0].joined, '拦截不写数据').toBe('2026-03-15')
  })

  it('oas-switch 编辑器（checkbox 列）：切格被校验拦截，焦点交还原格开关按钮', () => {
    const el = focusMount()
    let invalids = 0
    el.addEventListener('oas-edit-invalid', () => invalids++)
    const srcTd = enterEdit(el, 'on')
    const comp = srcTd.querySelector<HTMLElement>('oas-switch')!
    const btn = comp.shadowRoot!.querySelector<HTMLElement>('button')!
    cellOf(el, 'name').focus()
    expect(el.shadowRoot!.activeElement, '前置：焦点已离开编辑器落到目标格').toBe(cellOf(el, 'name'))
    cellOf(el, 'name').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    expect(invalids, '校验拦截派发 oas-edit-invalid').toBe(1)
    expect(srcTd.getAttribute('data-editing'), '旧格保持编辑态').toBe('true')
    expect(cellOf(el, 'name').getAttribute('data-editing'), '目标格未进入编辑').toBeNull()
    expect(el.shadowRoot!.activeElement, '焦点交还原格编辑器（host retarget 口径）').toBe(comp)
    expect(comp.shadowRoot!.activeElement, '焦点落在开关按钮').toBe(btn)
    expect(JSON.parse(el.getAttribute('data')!)[0].on, '拦截不写数据').toBe(true)
  })

  it('外部 attribute-only WC（无 focus 委托 override）：切格被拦截，焦点穿透 shadow 交还内部控件', () => {
    const el = focusMount()
    let invalids = 0
    el.addEventListener('oas-edit-invalid', () => invalids++)
    const srcTd = enterEdit(el, 'bare')
    const comp = srcTd.querySelector<HTMLElement>('bare-cell-editor.cell-editor-component')!
    const inner = comp.shadowRoot!.querySelector<HTMLElement>('input.bare-inner')!
    cellOf(el, 'name').focus()
    expect(el.shadowRoot!.activeElement, '前置：焦点已离开编辑器落到目标格').toBe(cellOf(el, 'name'))
    cellOf(el, 'name').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    expect(invalids, '校验拦截派发 oas-edit-invalid').toBe(1)
    expect(srcTd.getAttribute('data-editing'), '旧格保持编辑态').toBe('true')
    expect(cellOf(el, 'name').getAttribute('data-editing'), '目标格未进入编辑').toBeNull()
    expect(el.shadowRoot!.activeElement, '焦点交还原格编辑器宿主（host retarget 口径）').toBe(comp)
    // 关键凭据：无 focus override 的宿主 WC，只有「穿透 shadow 找内部控件」分支能把
    // 焦点真正落进 shadow 内 input（componentEl.focus() 宿主兜底在真浏览器是不可聚焦
    // no-op——happy-dom 宽松聚焦掩盖不了内部控件未被聚焦这一事实）
    expect(comp.shadowRoot!.activeElement, '焦点穿透 shadow 落在内部控件').toBe(inner)
    expect(JSON.parse(el.getAttribute('data')!)[0].bare, '拦截不写数据').toBe('B1')
  })

  it('light-DOM attribute-only WC（无 shadow）：切格被拦截，焦点交还 light DOM 内部控件', () => {
    const el = focusMount()
    let invalids = 0
    el.addEventListener('oas-edit-invalid', () => invalids++)
    const srcTd = enterEdit(el, 'light')
    const comp = srcTd.querySelector<HTMLElement>('light-dom-cell-editor.cell-editor-component')!
    const inner = comp.querySelector<HTMLElement>('input.light-inner')!
    cellOf(el, 'name').focus()
    expect(el.shadowRoot!.activeElement, '前置：焦点已离开编辑器落到目标格').toBe(cellOf(el, 'name'))
    cellOf(el, 'name').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    expect(invalids, '校验拦截派发 oas-edit-invalid').toBe(1)
    expect(srcTd.getAttribute('data-editing'), '旧格保持编辑态').toBe('true')
    expect(cellOf(el, 'name').getAttribute('data-editing'), '目标格未进入编辑').toBeNull()
    // 关键凭据：无 shadow 无 focus override 的宿主，宿主兜底 focus() 在真浏览器是不可聚焦
    // no-op——只有 light-DOM 兜底分支能把焦点真正落进宿主内 input（happy-dom 内部控件
    // 未被聚焦这一事实可观测）
    expect(el.shadowRoot!.activeElement, '焦点交还落在 light DOM 内部控件（非宿主兜底）').toBe(inner)
    expect(JSON.parse(el.getAttribute('data')!)[0].light, '拦截不写数据').toBe('L1')
  })

  it('原生 select 编辑器：切格被校验拦截，焦点交还原格 select（select 通道不回归）', () => {
    const el = focusMount()
    let invalids = 0
    el.addEventListener('oas-edit-invalid', () => invalids++)
    const srcTd = enterEdit(el, 'sel')
    const select = srcTd.querySelector<HTMLSelectElement>('select.cell-editor')!
    cellOf(el, 'name').focus()
    expect(el.shadowRoot!.activeElement, '前置：焦点已离开编辑器落到目标格').toBe(cellOf(el, 'name'))
    cellOf(el, 'name').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    expect(invalids, '校验拦截派发 oas-edit-invalid').toBe(1)
    expect(srcTd.getAttribute('data-editing'), '旧格保持编辑态').toBe('true')
    expect(el.shadowRoot!.activeElement, '焦点交还原格原生 select').toBe(select)
    expect(JSON.parse(el.getAttribute('data')!)[0].sel, '拦截不写数据').toBe('fe')
  })

  it('失焦提交直拦：oas-select 值非法失焦提交被拦，焦点回到原格浮层触发器', () => {
    const el = focusMount()
    let invalids = 0
    el.addEventListener('oas-edit-invalid', () => invalids++)
    const srcTd = enterEdit(el, 'dept')
    const comp = srcTd.querySelector<HTMLElement>('oas-select.cell-editor-component')!
    const trigger = comp.shadowRoot!.querySelector<HTMLElement>('.trigger')!
    // 编辑器当前值非法（如用户改选后失焦）：焦点先离开编辑器，再失焦触发提交
    comp.setAttribute('value', 'be')
    cellOf(el, 'name').focus()
    comp.dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true }))
    expect(invalids, '失焦提交被校验拦截').toBe(1)
    expect(srcTd.getAttribute('data-editing'), '保持编辑态').toBe('true')
    expect(el.shadowRoot!.activeElement, '焦点交还原格编辑器').toBe(comp)
    expect(comp.shadowRoot!.activeElement, '焦点落在浮层触发器').toBe(trigger)
    expect(JSON.parse(el.getAttribute('data')!)[0].dept, '拦截不写数据').toBe('fe')
  })

  it('原生 input 编辑器：切格被校验拦截，焦点交还原格 input（既有行为不回归）', () => {
    const el = focusMount()
    let invalids = 0
    el.addEventListener('oas-edit-invalid', () => invalids++)
    const srcTd = enterEdit(el, 'code')
    const input = srcTd.querySelector<HTMLInputElement>('input.cell-editor')!
    cellOf(el, 'name').focus()
    expect(el.shadowRoot!.activeElement, '前置：焦点已离开编辑器落到目标格').toBe(cellOf(el, 'name'))
    cellOf(el, 'name').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    expect(invalids, '校验拦截派发 oas-edit-invalid').toBe(1)
    expect(srcTd.getAttribute('data-editing'), '旧格保持编辑态').toBe('true')
    expect(el.shadowRoot!.activeElement, '焦点交还原格原生编辑器').toBe(input)
    expect(JSON.parse(el.getAttribute('data')!)[0].code, '拦截不写数据').toBe('A1')
  })
})
