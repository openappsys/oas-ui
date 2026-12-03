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

// M-5 回归：失焦提交被拦截通道此前只有合成 focusout 断言——真实 Tab 离开非法编辑器时，
// focusout 期间重新聚焦与浏览器默认导航存在 UA 时序竞争，最终焦点必须交还回编辑器内部
// 控件（不是停在 Tab 默认目标上）。用 light-DOM attribute-only 编辑器（无 shadow、内部
// 控件直接是宿主子节点）：真浏览器里宿主兜底 focus() 是不可聚焦 no-op，交还只能靠
// light-DOM 兜底分支——本用例同时锁住该分支的真实浏览器行为。
test('table 非法编辑器真实 Tab 离开：失焦提交被拦截且焦点交还回编辑器内部控件', async ({ page }) => {
  await page.goto('/components/table.html', { waitUntil: 'load' })
  await up(page, 'oas-table')
  await page.evaluate((id) => {
    const reject = (): string => '校验不通过'
    // light-DOM attribute-only 外部编辑器（无 shadow，input 直接是宿主子节点）
    customElements.define(
      'light-dom-cell-editor',
      class LightDomCellEditor extends HTMLElement {
        connectedCallback(): void {
          if (this.querySelector('input')) return
          const input = document.createElement('input')
          input.className = 'light-inner'
          this.appendChild(input)
        }
      },
    )
    const el = document.createElement('oas-table')
    el.id = id
    el.setAttribute('editable', '')
    el.setAttribute('row-key', 'name')
    el.setAttribute('data', JSON.stringify([{ name: '张三', light: 'L1' }]))
    ;(el as unknown as { columns: unknown }).columns = [
      { key: 'name', title: '姓名', editable: true },
      { key: 'light', title: '轻量', editable: true, editComponent: 'light-dom-cell-editor', validate: reject },
    ]
    document.body.appendChild(el)
    // 锚点紧随表格之后：编辑器 input 是表格 shadow 内最后一个可聚焦元素（其余单元格
    // tabindex 收归 -1），Tab 默认导航落锚（离开表格 → relatedTarget 不在表内 → 提交拦截）
    const anchor = document.createElement('button')
    anchor.id = 'qa-tab-anchor'
    anchor.textContent = '下一停靠点'
    el.after(anchor)
  }, 'qa-real-tab-focus-return')
  await waitForTableMutationQuiet(page, 'qa-real-tab-focus-return')

  // 进编辑 + 焦点落到编辑器内部控件（真实浏览器路径：进编辑对宿主 focus() 是 no-op）
  const editorSel = '#qa-real-tab-focus-return'
  await page.locator(`${editorSel} tbody td[data-col="light"]`).dblclick()
  await page.waitForFunction(
    (sel) => {
      const t = document.querySelector(sel) as HTMLElement & { shadowRoot: ShadowRoot }
      const td = t.shadowRoot.querySelector<HTMLTableCellElement>('tbody td[data-col="light"]')
      return !!td && td.getAttribute('data-editing') === 'true' && td.querySelector('input.light-inner') != null
    },
    editorSel,
    { timeout: 10000 },
  )
  await page.evaluate((sel) => {
    const t = document.querySelector(sel) as HTMLElement & { shadowRoot: ShadowRoot }
    const td = t.shadowRoot.querySelector<HTMLTableCellElement>('tbody td[data-col="light"]')!
    td.querySelector<HTMLElement>('input.light-inner')!.focus()
  }, editorSel)
  await page.waitForFunction(
    (sel) => {
      const t = document.querySelector(sel) as HTMLElement & { shadowRoot: ShadowRoot }
      const td = t.shadowRoot.querySelector<HTMLTableCellElement>('tbody td[data-col="light"]')!
      return t.shadowRoot.activeElement === td.querySelector('input.light-inner')
    },
    editorSel,
    { timeout: 5000 },
  )

  // 真实 Tab 离开：focusout → 提交被 validate 拦截 → 焦点交还回编辑器内部控件。
  // focusout 期间重新聚焦与默认导航的 UA 时序有竞争，用 expect.poll 收敛最终态。
  await page.keyboard.press('Tab')
  await expect
    .poll(
      async () =>
        page.evaluate((s) => {
          const t = document.querySelector(s) as HTMLElement & { shadowRoot: ShadowRoot }
          const td = t.shadowRoot.querySelector<HTMLTableCellElement>('tbody td[data-col="light"]')!
          const inner = td.querySelector<HTMLElement>('input.light-inner')!
          return {
            editing: td.getAttribute('data-editing'),
            invalid: td.getAttribute('data-invalid'),
            anchorFocused: document.activeElement === document.querySelector('#qa-tab-anchor'),
            bodyFocused: document.activeElement === document.body || document.activeElement === null,
            innerFocused: t.shadowRoot.activeElement === inner,
          }
        }, editorSel),
      { timeout: 5000 },
    )
    .toEqual({ editing: 'true', invalid: 'true', anchorFocused: false, bodyFocused: false, innerFocused: true })
})

// 真实鼠标双击切格回归：此前切格用例全部以 dispatchEvent 合成 dblclick——绕过了真实输入的
// mousedown/click 序列与行 click 选中重建管线（首击触发行选中 → update 管线 settleEdit 静默
// 拆编辑 / 原生 dblclick 回声），合成路径全绿而真实鼠标路径坏。以下用例一律走真实输入管线
//（locator.dblclick = CDP 真实按下抬起×2 → 浏览器合成 click/click/dblclick 完整序列）。
test.describe('table 编辑真实鼠标双击切格', () => {
  interface RealSwitchProbe {
    invalid: number
    codeEditing: string | null
    codeInvalid: string | null
    nameEditing: string | null
    codeValue: unknown
    editorFocused: boolean
  }

  async function readProbe(page: Page, id: string): Promise<RealSwitchProbe> {
    return page.evaluate((sel) => {
      const t = document.querySelector(`#${sel}`) as HTMLElement & { shadowRoot: ShadowRoot }
      const codeTd = t.shadowRoot.querySelector<HTMLTableCellElement>('tbody td[data-col="code"]')!
      const nameTd = t.shadowRoot.querySelector<HTMLTableCellElement>('tbody td[data-col="name"]')!
      const input = codeTd.querySelector<HTMLElement>('input.cell-editor')
      return {
        invalid: (window as unknown as { __inv: number }).__inv ?? 0,
        codeEditing: codeTd.getAttribute('data-editing'),
        codeInvalid: codeTd.getAttribute('data-invalid'),
        nameEditing: nameTd.getAttribute('data-editing'),
        codeValue: JSON.parse(t.getAttribute('data')!)[0].code,
        editorFocused: input != null && t.shadowRoot.activeElement === input,
      }
    }, id)
  }

  /** 程序化建表（validate 不能经 evaluate 序列化——列在页面上下文内构造）+ invalid 计数 */
  async function buildSwitchTable(page: Page, id: string, checkable: boolean): Promise<void> {
    await page.evaluate(
      ({ id, checkable }) => {
        const el = document.createElement('oas-table')
        el.id = id
        el.setAttribute('editable', '')
        if (checkable) el.setAttribute('checkable', '')
        el.setAttribute('row-key', 'name')
        el.setAttribute('data', JSON.stringify([{ name: '张三', code: 'A1' }]))
        ;(el as unknown as { columns: unknown }).columns = [
          { key: 'name', title: '姓名', editable: true },
          { key: 'code', title: '编码', editable: true, validate: (): string => '校验不通过' },
        ]
        document.body.appendChild(el)
        ;(window as unknown as { __inv: number }).__inv = 0
        el.addEventListener('oas-edit-invalid', () => {
          ;(window as unknown as { __inv: number }).__inv += 1
        })
      },
      { id, checkable },
    )
    await waitForTableMutationQuiet(page, id)
  }

  test('普通表：非法编辑真实双击切格被拦截（恰 1 次 invalid + 留在旧格 + 焦点回编辑器 + 不写数据）', async ({
    page,
  }) => {
    await page.goto('/components/table.html', { waitUntil: 'load' })
    await up(page, 'oas-table')
    await buildSwitchTable(page, 'qa-edit-real-switch', false)

    // 真实双击进编辑 + 真实输入非法值
    await page.locator('#qa-edit-real-switch tbody td[data-col="code"]').dblclick()
    await page.locator('#qa-edit-real-switch tbody td[data-col="code"] input.cell-editor').fill('zzz')
    // 真实鼠标双击 name 格切格
    await page.locator('#qa-edit-real-switch tbody td[data-col="name"]').dblclick()
    await page.waitForTimeout(300)

    const st = await readProbe(page, 'qa-edit-real-switch')
    expect(st.invalid, '校验拦截恰派发一次 oas-edit-invalid（不静默拆、不双派发）').toBe(1)
    expect(st.codeEditing, '留在旧格继续编辑').toBe('true')
    expect(st.codeInvalid, '旧格带校验失败标记').toBe('true')
    expect(st.nameEditing, '目标格未进入编辑').toBeNull()
    expect(st.codeValue, '拦截不写数据').toBe('A1')
    expect(st.editorFocused, '焦点交还旧格编辑器').toBe(true)
  })

  test('checkable 表：真实双击切格 oas-edit-invalid 恰 1 次（双路 dblclick 去重）', async ({ page }) => {
    await page.goto('/components/table.html', { waitUntil: 'load' })
    await up(page, 'oas-table')
    await buildSwitchTable(page, 'qa-edit-real-switch-chk', true)

    await page.locator('#qa-edit-real-switch-chk tbody td[data-col="code"]').dblclick()
    await page.locator('#qa-edit-real-switch-chk tbody td[data-col="code"] input.cell-editor').fill('zzz')
    await page.locator('#qa-edit-real-switch-chk tbody td[data-col="name"]').dblclick()
    await page.waitForTimeout(300)

    const st = await readProbe(page, 'qa-edit-real-switch-chk')
    expect(st.invalid, '手工双击判定与原生回声双路只派发一次 oas-edit-invalid').toBe(1)
    expect(st.codeEditing, '留在旧格继续编辑').toBe('true')
    expect(st.nameEditing, '目标格未进入编辑').toBeNull()
    expect(st.codeValue, '拦截不写数据').toBe('A1')
  })

  test('普通表：合法值真实双击切格 = 提交旧格并切换新格（恰 1 次 edit）', async ({ page }) => {
    await page.goto('/components/table.html', { waitUntil: 'load' })
    await up(page, 'oas-table')
    await page.evaluate((id) => {
      const el = document.createElement('oas-table')
      el.id = id
      el.setAttribute('editable', '')
      el.setAttribute('row-key', 'name')
      el.setAttribute('data', JSON.stringify([{ name: '张三', code: 'A1' }]))
      ;(el as unknown as { columns: unknown }).columns = [
        { key: 'name', title: '姓名', editable: true },
        { key: 'code', title: '编码', editable: true },
      ]
      document.body.appendChild(el)
      ;(window as unknown as { __edits: number }).__edits = 0
      el.addEventListener('oas-edit', () => {
        ;(window as unknown as { __edits: number }).__edits += 1
      })
    }, 'qa-edit-real-valid')
    await waitForTableMutationQuiet(page, 'qa-edit-real-valid')

    await page.locator('#qa-edit-real-valid tbody td[data-col="code"]').dblclick()
    await page.locator('#qa-edit-real-valid tbody td[data-col="code"] input.cell-editor').fill('B9')
    // 真实双击 name 格：旧格（code，合法值、非行键列）提交回写 → 切入新格编辑
    await page.locator('#qa-edit-real-valid tbody td[data-col="name"]').dblclick()
    await page.waitForTimeout(300)

    const st = await page.evaluate((sel) => {
      const t = document.querySelector(`#${sel}`) as HTMLElement & { shadowRoot: ShadowRoot }
      const nameTd = t.shadowRoot.querySelector<HTMLTableCellElement>('tbody td[data-col="name"]')!
      const codeTd = t.shadowRoot.querySelector<HTMLTableCellElement>('tbody td[data-col="code"]')!
      return {
        edits: (window as unknown as { __edits: number }).__edits ?? 0,
        nameEditing: nameTd.getAttribute('data-editing'),
        codeEditing: codeTd.getAttribute('data-editing'),
        codeValue: JSON.parse(t.getAttribute('data')!)[0].code,
      }
    }, 'qa-edit-real-valid')
    expect(st.edits, '旧格提交恰派发一次 oas-edit（真实双击此前静默丢弃已输内容）').toBe(1)
    expect(st.codeEditing, '旧格退出编辑').toBeNull()
    expect(st.nameEditing, '新格进入编辑').toBe('true')
    expect(st.codeValue, '提交回写数据').toBe('B9')
  })

  test('宿主在 oas-edit-invalid 移焦（错误汇总用法）：单次失焦只派发一次，不再递归', async ({ page }) => {
    test.setTimeout(30_000)
    await page.goto('/components/table.html', { waitUntil: 'load' })
    await up(page, 'oas-table')
    await page.evaluate((id) => {
      const el = document.createElement('oas-table')
      el.id = id
      el.setAttribute('editable', '')
      el.setAttribute('checkable', '')
      el.setAttribute('row-key', 'name')
      el.setAttribute('data', JSON.stringify([{ name: '张三', code: 'A1' }]))
      ;(el as unknown as { columns: unknown }).columns = [
        { key: 'name', title: '姓名', editable: true },
        { key: 'code', title: '编码', editable: true, validate: (): string => '校验不通过' },
      ]
      document.body.appendChild(el)
      const target = document.createElement('button')
      target.id = `${id}-target`
      target.textContent = 'error-summary'
      el.after(target)
      ;(window as unknown as { __n: number }).__n = 0
      // 宿主正当用法（table.md 错误汇总）：每次 invalid 把焦点移到表格外汇总元素
      el.addEventListener('oas-edit-invalid', () => {
        ;(window as unknown as { __n: number }).__n += 1
        ;(document.getElementById(`${id}-target`) as HTMLElement).focus()
      })
    }, 'qa-edit-invalid-loop')
    await waitForTableMutationQuiet(page, 'qa-edit-invalid-loop')

    await page.locator('#qa-edit-invalid-loop tbody td[data-col="code"]').dblclick()
    await page.locator('#qa-edit-invalid-loop tbody td[data-col="code"] input.cell-editor').fill('zzz')
    // 编辑器是 shadow 内最后一个可聚焦元素（code 为末列）：真实 Tab 焦点离开表格 →
    // 失焦提交被拦截 → 宿主移焦 → （无守卫时）编辑器 focusout 再提交 → 递归直至栈溢出
    await page.keyboard.press('Tab')
    await page.waitForTimeout(500)

    const st = await page.evaluate((sel) => {
      const t = document.querySelector(`#${sel}`) as HTMLElement & { shadowRoot: ShadowRoot }
      const codeTd = t.shadowRoot.querySelector<HTMLTableCellElement>('tbody td[data-col="code"]')!
      return {
        n: (window as unknown as { __n: number }).__n ?? 0,
        codeEditing: codeTd.getAttribute('data-editing'),
        codeInvalid: codeTd.getAttribute('data-invalid'),
        targetFocused: document.activeElement === document.querySelector(`#${sel}-target`),
      }
    }, 'qa-edit-invalid-loop')
    expect(st.n, '单次失焦只派发一次 oas-edit-invalid').toBe(1)
    expect(st.codeEditing, '保持编辑态').toBe('true')
    expect(st.codeInvalid, '带校验失败标记').toBe('true')
    expect(st.targetFocused, '宿主移焦生效（错误汇总元素持焦）').toBe(true)
  })
})
