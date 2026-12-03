// 复核回归：table 行内编辑焦点交还——切格 / 失焦提交被校验拦截时，焦点必须回到原格
// 编辑器内部控件。覆盖四类编辑器形态：oas-select（浮层通道）、oas-date-picker（浮层通道、
// 触发器为 input）、oas-switch（checkbox 列组件通道）、attribute-only 外部自定义 WC
// （无 focus 委托 override，依赖穿透 shadow 找内部控件的交还分支）。
// 交还实现收敛在编辑态统一 focus 通道（submitEdit 失败分支 / 切格中止 / label 点击三路共用）。

import { expect, test, type Page } from '@playwright/test'
import { up, waitForTableMutationQuiet } from './helpers'

/** 程序化建表（validate 函数不能经 evaluate 序列化——列在页面上下文内构造） */
async function buildTable(page: Page, id: string): Promise<void> {
  await page.evaluate((id) => {
    const reject = (): string => '校验不通过'
    customElements.define(
      'bare-cell-editor',
      class BareCellEditor extends HTMLElement {
        constructor() {
          super()
          const root = this.attachShadow({ mode: 'open' })
          const input = document.createElement('input')
          input.className = 'bare-inner'
          root.appendChild(input)
        }
      },
    )
    const el = document.createElement('oas-table')
    el.id = id
    el.setAttribute('editable', '')
    el.setAttribute('row-key', 'name')
    el.setAttribute('data', JSON.stringify([{ name: '张三', dept: 'fe', joined: '2026-03-15', on: true, bare: 'B1' }]))
    ;(el as unknown as { columns: unknown }).columns = [
      { key: 'name', title: '姓名', editable: true },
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
      { key: 'bare', title: '外部', editable: true, editComponent: 'bare-cell-editor', validate: reject },
    ]
    document.body.appendChild(el)
  }, id)
  await page.waitForFunction(
    (sel) => {
      const t = document.querySelector(sel)
      return !!t && !!t.shadowRoot && t.shadowRoot.querySelectorAll('tbody td[data-col]').length > 0
    },
    `#${id}`,
    { timeout: 10000 },
  )
}

interface FocusProbe {
  error?: string
  editingSrc: string | null
  invalidFired: boolean
  tableActive: string | null
  compActive: string | null
}

/** 切格动作 + 焦点落点探针：编辑 src 列 → 焦点移到 name 列 → 双击 name 格触发切格拦截 */
async function switchCellProbe(page: Page, id: string, srcCol: string, innerSel: string): Promise<FocusProbe> {
  return page.evaluate(
    ({ id, srcCol, innerSel }) => {
      const t = document.querySelector(`#${id}`) as HTMLElement & { shadowRoot: ShadowRoot }
      const tds = [...t.shadowRoot.querySelectorAll<HTMLTableCellElement>('tbody td[data-col]')]
      const srcTd = tds.find((td) => td.getAttribute('data-col') === srcCol)!
      const nameTd = tds.find((td) => td.getAttribute('data-col') === 'name')!
      srcTd.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, composed: true }))
      const comp =
        srcTd.querySelector<HTMLElement>('.cell-editor-component') ?? srcTd.querySelector<HTMLElement>('.cell-editor')
      if (!comp)
        return {
          error: 'editor-not-mounted',
          editingSrc: null,
          invalidFired: false,
          tableActive: null,
          compActive: null,
        }
      let invalidFired = false
      t.addEventListener('oas-edit-invalid', () => (invalidFired = true), { once: true })
      // 真实序列前置：双击/点击已把焦点带到目标格
      nameTd.focus()
      nameTd.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, composed: true }))
      const compActive = comp.shadowRoot?.activeElement as Element | null
      const tableActive = t.shadowRoot.activeElement as Element | null
      return {
        editingSrc: srcTd.getAttribute('data-editing'),
        invalidFired,
        tableActive: tableActive === comp ? 'comp' : tableActive === nameTd ? 'nameTd' : 'other',
        compActive: compActive != null && compActive === comp.shadowRoot?.querySelector(innerSel) ? 'inner' : 'other',
      }
    },
    { id, srcCol, innerSel },
  )
}

/** Esc 复位：浮层编辑器先关面板（Esc 打 shadow 内 trigger——组件开合处理器在 shadow 内），
    再取消编辑（面板已关，Esc 打编辑器宿主 → document 守卫取消）；非浮层编辑器宿主一键即取消 */
async function resetEditing(page: Page, id: string, srcCol: string): Promise<void> {
  await page.evaluate(
    ({ id, srcCol }) => {
      const t = document.querySelector(`#${id}`) as HTMLElement & { shadowRoot: ShadowRoot }
      const td = [...t.shadowRoot.querySelectorAll<HTMLTableCellElement>('tbody td[data-col]')].find(
        (c) => c.getAttribute('data-col') === srcCol,
      )
      if (!td || td.getAttribute('data-editing') == null) return
      const editor = td.querySelector<HTMLElement>('.cell-editor')
      const trigger = editor?.shadowRoot?.querySelector<HTMLElement>('.trigger')
      const esc = (): void => {
        editor?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }))
      }
      trigger?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }))
      esc()
    },
    { id, srcCol },
  )
  await waitForTableMutationQuiet(page, id, 200)
}

test.describe('table 编辑焦点交还（切格拦截 → 统一 focus 通道）', () => {
  test('四类编辑器切格被校验拦截后焦点回到原格内部控件', async ({ page }) => {
    await page.goto('/components/table.html', { waitUntil: 'load' })
    await up(page, 'oas-table')
    await buildTable(page, 'qa-edit-focus-return')
    await waitForTableMutationQuiet(page, 'qa-edit-focus-return')

    const cases = [
      { srcCol: 'dept', innerSel: '.trigger' },
      { srcCol: 'joined', innerSel: 'input.trigger' },
      { srcCol: 'on', innerSel: 'button' },
      { srcCol: 'bare', innerSel: 'input.bare-inner' },
    ]
    for (const { srcCol, innerSel } of cases) {
      // 每列一轮独立探针：表格状态随提交拦截保持编辑态，焦点断言互不依赖
      const probe = await switchCellProbe(page, 'qa-edit-focus-return', srcCol, innerSel)
      expect(probe.error, `${srcCol}: 编辑器挂载`).toBeUndefined()
      expect(probe.invalidFired, `${srcCol}: 校验拦截派发 oas-edit-invalid`).toBe(true)
      expect(probe.editingSrc, `${srcCol}: 原格保持编辑态`).toBe('true')
      expect(probe.tableActive, `${srcCol}: 焦点交还原格编辑器（host retarget）`).toBe('comp')
      expect(probe.compActive, `${srcCol}: 焦点落在编辑器内部控件`).toBe('inner')
      // 复位：Esc 取消本轮编辑（浮层两层级），下一列从干净状态开始
      await resetEditing(page, 'qa-edit-focus-return', srcCol)
    }
  })
})
