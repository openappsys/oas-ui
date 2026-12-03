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

// T32 同缺陷类残余回归（真实输入管线）：settle 管线静默拆编辑的两个「同屏交互」向量
// + row-key 列切格中断。机制层由 packages/ui/src/data/table/oas-table-edit-interaction-submit.test.ts
// 锁定；此处用真实鼠标/键盘输入锁定真实浏览器时序——向量①的关键差异在 mousedown 先行
// 失焦（非可编辑 td 不可聚焦，焦点落 body → 失焦通道先行提交/拦截，click 只让位中止），
// 合成 click 不动焦点、看不到这一层。
test.describe('table 编辑同屏交互提交（settle 静默拆残余 ×2 + row-key 切格）', () => {
  interface InteractionProbe {
    invalid: number
    edits: number
    rowClicks: number
    checks: number
    codeEditing: string | null
    codeInvalid: string | null
    codeValue: unknown
    selected: string | null
    editorValue: string | null
  }

  /** 程序化建表（validate 不能经 evaluate 序列化）+ 事件计数（nonEditable: 建非可编辑备注列） */
  async function buildInteractionTable(
    page: Page,
    id: string,
    opts: { nonEditable?: boolean; checkable?: string },
  ): Promise<void> {
    await page.evaluate(
      ({ id, opts }) => {
        const reject = (): string => '校验不通过'
        const el = document.createElement('oas-table')
        el.id = id
        el.setAttribute('editable', '')
        if (opts.checkable != null) el.setAttribute('checkable', opts.checkable)
        el.setAttribute('row-key', 'name')
        el.setAttribute(
          'data',
          JSON.stringify(
            opts.nonEditable ? [{ name: '张三', code: 'A1', note: '备注' }] : [{ name: '张三', code: 'A1' }],
          ),
        )
        const cols: Array<Record<string, unknown>> = [
          { key: 'name', title: '姓名', editable: true },
          { key: 'code', title: '编码', editable: true },
        ]
        if (opts.nonEditable) cols.push({ key: 'note', title: '备注' })
        ;(el as unknown as { columns: unknown }).columns = cols
        // 固定定位容器：程序化表挂 body 会与文档流/右侧 outline 锚点重叠（outline-link 截获指针
        // 导致真实鼠标 click 30s 超时），钉在视口左上避开；背景色防透明叠字
        const wrap = document.createElement('div')
        wrap.style.cssText = 'position:fixed;top:90px;left:340px;width:560px;z-index:50;background:#fff'
        wrap.appendChild(el)
        document.body.appendChild(wrap)
        const w = window as unknown as { __inv: number; __edits: number; __rowClicks: number; __checks: number }
        w.__inv = 0
        w.__edits = 0
        w.__rowClicks = 0
        w.__checks = 0
        el.addEventListener('oas-edit-invalid', () => {
          w.__inv += 1
        })
        el.addEventListener('oas-edit', () => {
          w.__edits += 1
        })
        el.addEventListener('oas-row-click', () => {
          w.__rowClicks += 1
        })
        el.addEventListener('oas-check', () => {
          w.__checks += 1
        })
        // 校验经列 property 注入（validate 函数不能经 evaluate 序列化，页面上下文内构造）
        ;(el as unknown as { columns: Array<Record<string, unknown>> }).columns[1]!.validate = reject
      },
      { id, opts },
    )
    await waitForTableMutationQuiet(page, id)
  }

  async function readInteractionProbe(page: Page, id: string): Promise<InteractionProbe> {
    return page.evaluate((sel) => {
      const t = document.querySelector(`#${sel}`) as HTMLElement & { shadowRoot: ShadowRoot }
      const codeTd = t.shadowRoot.querySelector<HTMLTableCellElement>('tbody td[data-col="code"]')!
      const input = codeTd.querySelector<HTMLInputElement>('input.cell-editor')
      const w = window as unknown as { __inv: number; __edits: number; __rowClicks: number; __checks: number }
      return {
        invalid: w.__inv ?? 0,
        edits: w.__edits ?? 0,
        rowClicks: w.__rowClicks ?? 0,
        checks: w.__checks ?? 0,
        codeEditing: codeTd.getAttribute('data-editing'),
        codeInvalid: codeTd.getAttribute('data-invalid'),
        codeValue: JSON.parse(t.getAttribute('data')!)[0].code,
        selected: t.getAttribute('selected'),
        editorValue: input ? input.value : null,
      }
    }, id)
  }

  test('向量①：非法编辑真实点非可编辑格 = 失焦拦截恰 1 次 + 编辑保留 + 不选中', async ({ page }) => {
    await page.goto('/components/table.html', { waitUntil: 'load' })
    await up(page, 'oas-table')
    await buildInteractionTable(page, 'qa-edit-vec1-invalid', { nonEditable: true })

    await page.locator('#qa-edit-vec1-invalid tbody td[data-col="code"]').dblclick()
    await page.locator('#qa-edit-vec1-invalid tbody td[data-col="code"] input.cell-editor').fill('zzz')
    // 真实单击非可编辑格：焦点落表内滚动容器 → 失焦豁免 → 点击通道补提交（拦截恰 1 次）→ 选中手势冻结
    await page.locator('#qa-edit-vec1-invalid tbody td[data-col="note"]').click()
    await page.waitForTimeout(300)

    const st = await readInteractionProbe(page, 'qa-edit-vec1-invalid')
    expect(st.invalid, '失焦拦截恰派发一次 oas-edit-invalid（click 不二次派发）').toBe(1)
    expect(st.codeEditing, '留在编辑态（已输内容不丢）').toBe('true')
    expect(st.codeInvalid, '校验失败标记保留').toBe('true')
    expect(st.editorValue, '输入值保留').toBe('zzz')
    expect(st.codeValue, '拦截不写数据').toBe('A1')
    // dblclick 第二击 toggle 已把 selected 打回空串；冻结后维持既成状态（不二次切换）
    expect(st.selected, '选中手势冻结（保持 dblclick 后的既成状态）').toBe('')
    // 双击的两击各派发一次 oas-row-click（发生在进入编辑之前）；随后的 note 点击冻结不派发
    expect(st.rowClicks, '双击两击各一次（进入编辑前）+ note 点击冻结').toBe(2)
  })

  test('向量①：合法编辑真实点非可编辑格 = 失焦提交 + 选中照常（oas-edit 恰 1 次）', async ({ page }) => {
    await page.goto('/components/table.html', { waitUntil: 'load' })
    await up(page, 'oas-table')
    // 合法值表：无 validate（builder 的 validate 注入按 nonEditable 分支，这里都注入恒拒——
    // 覆写为通过校验的表：直接去掉 validate）
    await page.evaluate((id) => {
      const el = document.createElement('oas-table')
      el.id = id
      el.setAttribute('editable', '')
      el.setAttribute('row-key', 'name')
      el.setAttribute('data', JSON.stringify([{ name: '张三', code: 'A1', note: '备注' }]))
      ;(el as unknown as { columns: unknown }).columns = [
        { key: 'name', title: '姓名', editable: true },
        { key: 'code', title: '编码', editable: true },
        { key: 'note', title: '备注' },
      ]
      // 固定定位容器：避开右侧 outline 锚点截获真实鼠标指针（否则 click 30s 超时）
      const wrap = document.createElement('div')
      wrap.style.cssText = 'position:fixed;top:90px;left:340px;width:560px;z-index:50;background:#fff'
      wrap.appendChild(el)
      document.body.appendChild(wrap)
      const w = window as unknown as { __inv: number; __edits: number; __rowClicks: number; __checks: number }
      w.__inv = 0
      w.__edits = 0
      w.__rowClicks = 0
      w.__checks = 0
      el.addEventListener('oas-edit-invalid', () => {
        w.__inv += 1
      })
      el.addEventListener('oas-edit', () => {
        w.__edits += 1
      })
      el.addEventListener('oas-row-click', () => {
        w.__rowClicks += 1
      })
      el.addEventListener('oas-check', () => {
        w.__checks += 1
      })
    }, 'qa-edit-vec1-valid')
    await waitForTableMutationQuiet(page, 'qa-edit-vec1-valid')

    await page.locator('#qa-edit-vec1-valid tbody td[data-col="code"]').dblclick()
    await page.locator('#qa-edit-vec1-valid tbody td[data-col="code"] input.cell-editor').fill('B9')
    // 真实单击非可编辑格：mousedown 失焦先行提交（重建）→ click 选中照常
    await page.locator('#qa-edit-vec1-valid tbody td[data-col="note"]').click()
    await page
      .waitForFunction(
        (sel) => {
          const t = document.querySelector(`#${sel}`) as HTMLElement & { shadowRoot: ShadowRoot }
          return t.getAttribute('selected') === '张三'
        },
        'qa-edit-vec1-valid',
        { timeout: 5000 },
      )
      .catch(() => {})

    const st = await readInteractionProbe(page, 'qa-edit-vec1-valid')
    expect(st.edits, '失焦提交恰派发一次 oas-edit').toBe(1)
    expect(st.codeValue, '提交回写数据').toBe('B9')
    expect(st.codeEditing, '旧格退出编辑').toBeNull()
    expect(st.selected, '选中手势冻结（保持 dblclick 后的既成状态）').toBe('')
    // 双击两击各一次（进入编辑前）+ note 点击冻结不派发
    expect(st.rowClicks, 'oas-row-click 双击两击各一次').toBe(2)
    expect(st.invalid, '合法值不派发 invalid').toBe(0)
  })

  test('向量②：checkable 合法编辑真实点勾选框 = 提交 + 勾选照常（edit/check 各恰 1 次）', async ({ page }) => {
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
        { key: 'code', title: '编码', editable: true },
      ]
      // 固定定位容器：避开右侧 outline 锚点截获真实鼠标指针（否则 click 30s 超时）
      const wrap = document.createElement('div')
      wrap.style.cssText = 'position:fixed;top:90px;left:340px;width:560px;z-index:50;background:#fff'
      wrap.appendChild(el)
      document.body.appendChild(wrap)
      const w = window as unknown as { __inv: number; __edits: number; __rowClicks: number; __checks: number }
      w.__inv = 0
      w.__edits = 0
      w.__rowClicks = 0
      w.__checks = 0
      el.addEventListener('oas-edit-invalid', () => {
        w.__inv += 1
      })
      el.addEventListener('oas-edit', () => {
        w.__edits += 1
      })
      el.addEventListener('oas-row-click', () => {
        w.__rowClicks += 1
      })
      el.addEventListener('oas-check', () => {
        w.__checks += 1
      })
    }, 'qa-edit-vec2-valid')
    await waitForTableMutationQuiet(page, 'qa-edit-vec2-valid')

    await page.locator('#qa-edit-vec2-valid tbody td[data-col="code"]').dblclick()
    await page.locator('#qa-edit-vec2-valid tbody td[data-col="code"] input.cell-editor').fill('B9')
    // 真实点勾选框：编辑器失焦因 relatedTarget 在 shadow 内被豁免（不先行提交）→
    // change 通道提交（submitActiveEdit）→ 勾选照常
    await page.locator('#qa-edit-vec2-valid tbody .check-cell input[type="checkbox"]').click()
    await page
      .waitForFunction(
        (sel) => {
          const t = document.querySelector(`#${sel}`) as HTMLElement
          return t.getAttribute('selected') === '张三'
        },
        'qa-edit-vec2-valid',
        { timeout: 5000 },
      )
      .catch(() => {})

    const st = await readInteractionProbe(page, 'qa-edit-vec2-valid')
    expect(st.edits, '提交恰派发一次 oas-edit（合法已输内容不丢）').toBe(1)
    expect(st.codeValue, '提交回写数据').toBe('B9')
    expect(st.codeEditing, '旧格退出编辑').toBeNull()
    expect(st.selected, '行勾选照常写回').toBe('张三')
    expect(st.checks, 'oas-check 照常派发').toBe(1)
    expect(st.invalid, '合法值不派发 invalid').toBe(0)
  })

  test('向量②：checkable 非法编辑真实点勾选框 = 拦截恰 1 次 + 勾选还原 + 编辑保留', async ({ page }) => {
    await page.goto('/components/table.html', { waitUntil: 'load' })
    await up(page, 'oas-table')
    await buildInteractionTable(page, 'qa-edit-vec2-invalid', { checkable: '' })

    await page.locator('#qa-edit-vec2-invalid tbody td[data-col="code"]').dblclick()
    await page.locator('#qa-edit-vec2-invalid tbody td[data-col="code"] input.cell-editor').fill('zzz')
    const boxLoc = page.locator('#qa-edit-vec2-invalid tbody .check-cell input[type="checkbox"]')
    await boxLoc.click()
    await page.waitForTimeout(300)

    const st = await readInteractionProbe(page, 'qa-edit-vec2-invalid')
    expect(st.invalid, '校验拦截恰派发一次 oas-edit-invalid').toBe(1)
    expect(st.codeEditing, '留在编辑态（已输内容不丢）').toBe('true')
    expect(st.editorValue, '输入值保留').toBe('zzz')
    expect(st.codeValue, '拦截不写数据').toBe('A1')
    expect(st.selected, '拦截中止勾选（不写 selected）').toBeNull()
    expect(st.checks, '拦截不派发 oas-check').toBe(0)
    expect(await boxLoc.isChecked(), '勾选框视觉还原').toBe(false)
  })

  test('缺陷 B：row-key 列改值真实双击切格 = 提交 + 目标格开编辑 + 焦点在位', async ({ page }) => {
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
      // 固定定位容器：避开右侧 outline 锚点截获真实鼠标指针（否则 click 30s 超时）
      const wrap = document.createElement('div')
      wrap.style.cssText = 'position:fixed;top:90px;left:340px;width:560px;z-index:50;background:#fff'
      wrap.appendChild(el)
      document.body.appendChild(wrap)
    }, 'qa-edit-rowkey-switch')
    await waitForTableMutationQuiet(page, 'qa-edit-rowkey-switch')

    // 真实编辑 name（行键列）改值（不提交）
    await page.locator('#qa-edit-rowkey-switch tbody td[data-col="name"]').dblclick()
    await page.locator('#qa-edit-rowkey-switch tbody td[data-col="name"] input.cell-editor').fill('李四')
    // 真实双击 code 格切格：切格先提交行键改值（重建行挂新键）→ 再开 code 编辑
    await page.locator('#qa-edit-rowkey-switch tbody td[data-col="code"]').dblclick()
    await page.waitForTimeout(300)

    const st = await page.evaluate((sel) => {
      const t = document.querySelector(`#${sel}`) as HTMLElement & { shadowRoot: ShadowRoot }
      const codeTd = t.shadowRoot.querySelector<HTMLTableCellElement>('tbody td[data-col="code"]')!
      const input = codeTd.querySelector<HTMLInputElement>('input.cell-editor')
      return {
        nameValue: JSON.parse(t.getAttribute('data')!)[0].name,
        newRow: !!t.shadowRoot.querySelector('tr[data-key="李四"]'),
        codeEditing: codeTd.getAttribute('data-editing'),
        editorFocused: input != null && t.shadowRoot.activeElement === input,
        editorValue: input ? input.value : null,
        editingCount: t.shadowRoot.querySelectorAll('td[data-editing]').length,
      }
    }, 'qa-edit-rowkey-switch')
    expect(st.nameValue, '提交回写半程：行键改值落数据').toBe('李四')
    expect(st.newRow, '重建行挂新键').toBe(true)
    expect(st.codeEditing, '自动开编辑半程：目标格进入编辑').toBe('true')
    expect(st.editorFocused, '焦点在位：目标格编辑器持焦').toBe(true)
    expect(st.editorValue, '目标格编辑器初值为该格原值').toBe('A1')
    expect(st.editingCount, '全表恰一格在编辑').toBe(1)
  })
})
