// 复核回归：schema-form——渲染 / whenSchema 与 when 表达式联动 / 错误注入 / 受控 values / 自定义 widget /
// 数组增删 / 嵌套数组（含内层数组级错误条）/ 空态 / 宿主桥接。
// 全部走真实指针点击（helpers.realClick）+ 用户可见反馈断言（demo 输出区），不只看 console。

import { test, expect } from '@playwright/test'
import { up } from './helpers'

// 遗留流程套件：浮层组件 portal 缺省开启后，本套件维持原位路径覆盖（面板驻留组件
// shadow，shadow 作用域查询/几何断言才成立）。默认 portal 流由各组件 portal 专属回归覆盖
// （对齐 select / select-portal 先例）。全部已接线标签统一 patch；动态创建的实例也纳入：
// document 级 MutationObserver 在节点插入瞬间打上 portal="off"。
const PORTAL_TAGS = [
  'oas-select',
  'oas-dropdown',
  'oas-date-picker',
  'oas-time-picker',
  'oas-tree-select',
  'oas-cascader',
  'oas-combobox',
  'oas-auto-complete',
  'oas-mentions',
  'oas-popconfirm',
  'oas-context-menu',
  'oas-bottom-sheet',
  'oas-curtain',
  'oas-share-sheet',
  'oas-page-loading',
  'oas-backdrop',
  'oas-coupon',
  'oas-filter',
  'oas-avatar-group',
  'oas-chart',
  'oas-kanban',
  'oas-table',
]
test.beforeEach(async ({ page }) => {
  await page.addInitScript((tags) => {
    const obs = new MutationObserver((muts) => {
      for (const m of muts) {
        for (const n of m.addedNodes) {
          if (n instanceof Element) patchTree(n)
        }
      }
    })
    // 穿透 open shadow：字段在宿主组件 shadow 内动态创建时（如 schema-form），document 级
    // MutationObserver 够不到 shadow 边界——attachShadow hook + 递归穿透给所有 open shadow 挂观察
    const patchTree = (root: ParentNode) => {
      if (root instanceof Element && tags.includes(root.localName)) root.setAttribute('portal', 'off')
      for (const tag of tags) root.querySelectorAll?.(tag).forEach((el) => el.setAttribute('portal', 'off'))
      const nodes: ParentNode[] = [root, ...Array.from(root.querySelectorAll?.('*') ?? [])]
      for (const node of nodes) {
        if (node instanceof Element && node.shadowRoot) {
          patchTree(node.shadowRoot)
          obs.observe(node.shadowRoot, { childList: true, subtree: true })
        }
      }
    }
    const origAttach = Element.prototype.attachShadow
    Element.prototype.attachShadow = function (init: ShadowRootInit) {
      const root = origAttach.call(this, init)
      if (init.mode === 'open') {
        obs.observe(root, { childList: true, subtree: true })
        queueMicrotask(() => patchTree(root))
      }
      return root
    }
    obs.observe(document, { childList: true, subtree: true })
    patchTree(document)
  }, PORTAL_TAGS)
})

async function pickOption(page: import('@playwright/test').Page, selectSel: string, label: string): Promise<void> {
  await page.locator(`${selectSel} [part="trigger"]`).click()
  await page.locator(`${selectSel} [role="option"]`).filter({ hasText: label }).first().click()
}

test('schema-form 渲染：字段/初始值/值契约（叶子字符串）与提交回显', async ({ page }) => {
  await page.goto('/components/schema-form.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#sf-basic')

  // 5 个字段按默认映射渲染
  await expect(page.locator('#sf-basic oas-form-item')).toHaveCount(5)
  await expect(page.locator('#sf-basic oas-input[name="name"]')).toBeVisible()
  await expect(page.locator('#sf-basic oas-input-number[name="age"]')).toBeVisible()
  // 初始值写入：switch 选中、枚举选中 basic
  expect(await page.locator('#sf-basic oas-switch[name="vip"]').evaluate((el) => el.hasAttribute('checked'))).toBe(true)
  await expect(page.locator('#sf-basic oas-select[name="plan"]')).toHaveAttribute('value', 'basic')

  // 必填未填 → submit 拦截并给出可见反馈
  await page.locator('#sf-basic-submit').click()
  await expect(page.locator('#sf-basic-output')).toContainText('oas-validate-fail')
  await expect(page.locator('#sf-basic oas-input[name="name"]')).toHaveAttribute('aria-invalid', 'true')

  // 填对后提交：detail.values 为字符串语义
  await page.fill('#sf-basic oas-input[name="name"] input', '张三')
  await page.fill('#sf-basic oas-input[name="mail"] input', 'zhang@example.com')
  await page.locator('#sf-basic-submit').click()
  await expect(page.locator('#sf-basic-output')).toContainText('oas-submit')
  const text = await page.locator('#sf-basic-output').textContent()
  expect(text).toContain('"name":"张三"')
  expect(text).toContain('"vip":"true"')
})

test('schema-form whenSchema 联动：切换国家 → 字段卸载/复显与 required 同步', async ({ page }) => {
  await page.goto('/components/schema-form.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#sf-react')

  // CN：state 卸载、province 必填
  await expect(page.locator('#sf-react oas-input[name="state"]')).toHaveCount(0)
  const provinceItem = page.locator('#sf-react oas-form-item:has(oas-input[name="province"])')
  const stateItem = page.locator('#sf-react oas-form-item:has(oas-input[name="state"])')
  await expect(provinceItem).toHaveAttribute('required', '')

  // 切到 US：province 卸载、state 出现且必填
  await pickOption(page, '#sf-react oas-select[name="country"]', 'US')
  await expect(page.locator('#sf-react oas-input[name="province"]')).toHaveCount(0)
  await expect(page.locator('#sf-react oas-input[name="state"]')).toBeVisible()
  await expect(stateItem).toHaveAttribute('required', '')
  // 依赖图联动反馈（demo 输出当前值）
  await expect(page.locator('#sf-react-output')).toContainText('"country":"US"')

  // free 套餐：note 禁用
  await expect(page.locator('#sf-react oas-input[name="note"]')).toHaveAttribute('disabled', '')
})

test('schema-form 数组：初始行 / 真实增删 / 值随行号重绑 / 数组级错误条', async ({ page }) => {
  await page.goto('/components/schema-form.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#sf-array')

  const list = page.locator('#sf-array oas-form-list')
  await expect(list.locator('[data-oas-form-list-item]')).toHaveCount(1)
  await expect(page.locator('#sf-array oas-input[name="users.0.nick"]')).toHaveAttribute('value', '张三')

  // 真实点击「添加一项」→ 2 行，新增行按行号命名
  await page.locator('#sf-array oas-form-list [part="add"]').click()
  await expect(list.locator('[data-oas-form-list-item]')).toHaveCount(2)
  await expect(page.locator('#sf-array oas-input[name="users.1.nick"]')).toBeVisible()

  // 第二行必填未填 → submit 拦截，错误上屏
  await page.locator('#sf-array-submit').click()
  await expect(page.locator('#sf-array oas-input[name="users.1.nick"]')).toHaveAttribute('aria-invalid', 'true')

  // 删除第二行后只剩 1 行（错误态随元素移除）
  await page.locator('#sf-array oas-form-list [part="remove"]').nth(1).click()
  await expect(list.locator('[data-oas-form-list-item]')).toHaveCount(1)
  await expect(page.locator('#sf-array oas-input[name="users.0.nick"]')).not.toHaveAttribute('aria-invalid')

  // reset 回初始行数
  await page.locator('#sf-array-reset').click()
  await expect(list.locator('[data-oas-form-list-item]')).toHaveCount(1)
})

test('schema-form 数组级校验：空数组 + minItems → 错误条上屏，添加行后提交通过', async ({ page }) => {
  await page.goto('/components/schema-form.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#sf-array-required')
  const host = page.locator('#sf-array-required')
  const error = host.locator('[part="array-error"]')

  await expect(error).toBeHidden()
  await page.locator('#sf-array-required-submit').click()
  await expect(error).toBeVisible()
  await expect(error).toContainText('至少需要 1 项')
  await expect(page.locator('#sf-array-required-output')).toContainText('users=')

  // 添加一行并填写 → 提交通过，错误条隐藏
  await host.locator('oas-form-list [part="add"]').click()
  await page.fill('#sf-array-required oas-input[name="users.0.nick"] input', '李四')
  await page.locator('#sf-array-required-submit').click()
  await expect(page.locator('#sf-array-required-output')).toContainText('oas-submit')
  await expect(error).toBeHidden()
})

test('schema-form 嵌套数组：内层行命名 users.N.matrix.M.label 且值可读', async ({ page }) => {
  await page.goto('/components/schema-form.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#sf-nested')

  await expect(page.locator('#sf-nested oas-input[name="users.0.matrix.0.label"]')).toHaveAttribute('value', 'A')
  await expect(page.locator('#sf-nested oas-input[name="users.0.matrix.1.label"]')).toHaveAttribute('value', 'B')
  await page.locator('#sf-nested-values').click()
  await expect(page.locator('#sf-nested-output')).toContainText('matrix')
  await expect(page.locator('#sf-nested-output')).toContainText('B')
})

test('schema-form 错误注入：服务端 error / warning 双态 / clearErrors', async ({ page }) => {
  await page.goto('/components/schema-form.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#sf-errors')

  // 注入服务端错误 → 对应 form-item 错误位可见
  await page.locator('#sf-errors-server').click()
  const accountItem = page.locator('#sf-errors oas-form-item', { hasText: '账号' }).first()
  await expect(accountItem.locator('[part="error"]')).toBeVisible()
  await expect(accountItem.locator('[part="error"]')).toContainText('已被占用')
  await expect(page.locator('#sf-errors oas-input[name="account"]')).toHaveAttribute('aria-invalid', 'true')

  // 改值 → 回落（注入错误清除）
  await page.fill('#sf-errors oas-input[name="account"] input', 'alice2')
  await page.locator('#sf-errors oas-input[name="account"] input').blur()
  await expect(accountItem.locator('[part="error"]')).toBeHidden()

  // warning：role=status 可见、不阻断 validate
  await page.locator('#sf-errors-warning').click()
  const mailItem = page.locator('#sf-errors oas-form-item', { hasText: '邮箱' }).first()
  await expect(mailItem.locator('[part="warning"]')).toBeVisible()
  await expect(mailItem.locator('[part="warning"]')).toHaveAttribute('role', 'status')
  await expect(page.locator('#sf-errors oas-input[name="mail"]')).not.toHaveAttribute('aria-invalid')
  await page.locator('#sf-errors-validate').click()
  await expect(page.locator('#sf-errors-output')).toContainText('通过')

  // 清空注入
  await page.locator('#sf-errors-clear').click()
  await expect(mailItem.locator('[part="warning"]')).toBeHidden()
})

test('schema-form 空态：无 schema / 非法 schema / 零字段均有可见占位', async ({ page }) => {
  await page.goto('/components/schema-form.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#sf-empty-none')
  await expect(page.locator('#sf-empty-none [part="empty"]')).toBeVisible()
  await expect(page.locator('#sf-empty-bad [part="empty"]')).toBeVisible()
  await expect(page.locator('#sf-empty-fields [part="empty"]')).toBeVisible()
})

test('schema-form 标签页键盘可达：方向键切换 aria-selected 与面板', async ({ page }) => {
  await page.goto('/components/schema-form.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#sf-layout')
  const tabs = page.locator('#sf-layout [role="tab"]')
  await tabs.first().focus()
  await page.keyboard.press('ArrowRight')
  await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true')
  await expect(tabs.first()).toHaveAttribute('aria-selected', 'false')
  await expect(page.locator('#sf-layout [role="tabpanel"]').nth(1)).toBeVisible()

  // 栅格 span 生效：两个 span=12 容器并排（同顶、左右分布；body 不得成为中间层占列）
  const geom = await page.evaluate(() => {
    const host = document.getElementById('sf-layout')!
    const group = host.shadowRoot!.querySelector('[part="group"]')!.getBoundingClientRect()
    const tabsBox = host.shadowRoot!.querySelector('[part="tabs"]')!.getBoundingClientRect()
    return {
      groupTop: group.top,
      groupRight: group.right,
      tabsTop: tabsBox.top,
      tabsLeft: tabsBox.left,
    }
  })
  expect(Math.abs(geom.groupTop - geom.tabsTop)).toBeLessThan(4)
  expect(geom.tabsLeft).toBeGreaterThanOrEqual(geom.groupRight - 1)
})

test('schema-form 宿主桥接：Vue 下 schema/uiSchema 走 property 通道（未被序列化成 attribute）', async ({ page }) => {
  await page.goto('/components/schema-form.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#sf-basic')
  const bridge = await page.evaluate(() => {
    const el = document.getElementById('sf-basic') as HTMLElement & {
      schema?: { properties?: Record<string, unknown> }
      uiSchema?: unknown
    }
    return {
      schemaIsObject: typeof el.schema === 'object' && el.schema !== null,
      schemaAttr: el.getAttribute('schema'),
      formItemCount: el.shadowRoot?.querySelectorAll('oas-form-item').length ?? 0,
      declaredFields: Object.keys(el.schema?.properties ?? {}).length,
    }
  })
  expect(bridge.schemaIsObject, 'property 通道持有对象').toBe(true)
  expect(bridge.schemaAttr, '对象未被 Vue 序列化进 attribute').toBeNull()
  expect(bridge.formItemCount, 'form-item 渲染数 = demo schema.properties 声明字段数').toBe(bridge.declaredFields)
})

test('schema-form 联动 required 参与校验：province 未填时 validate() 返回 false 且 aria-invalid 上屏', async ({
  page,
}) => {
  await page.goto('/components/schema-form.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#sf-react')
  // demo 默认 CN：reaction fulfill required:true → province 必填
  await expect(page.locator('#sf-react oas-input[name="province"]')).toHaveAttribute('aria-required', 'true')
  const ok = await page.evaluate(async () => {
    const host = document.getElementById('sf-react') as HTMLElement & {
      validate?: () => Promise<boolean>
    }
    return host.validate!()
  })
  expect(ok, '联动必填必须真拦截（不只加星号）').toBe(false)
  await expect(page.locator('#sf-react oas-input[name="province"]')).toHaveAttribute('aria-invalid', 'true')
  // 填上后通过（plan=free 时 note 仅禁用，不参与校验）
  await page.fill('#sf-react oas-input[name="province"] input', 'CA')
  const okAfter = await page.evaluate(async () => {
    const host = document.getElementById('sf-react') as HTMLElement & {
      validate?: () => Promise<boolean>
    }
    return host.validate!()
  })
  expect(okAfter, '填上必填项后校验通过').toBe(true)
})

test('schema-form when 表达式轨：$self + 比较 + 函数驱动发票可见与备注必填', async ({ page }) => {
  await page.goto('/components/schema-form.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#sf-expr')

  const invoice = page.locator('#sf-expr oas-input[name="invoice"]')
  const noteItem = page.locator('#sf-expr oas-form-item:has(oas-input[name="note"])')
  // 初始 free / 3 人：invoice 卸载、note 非必填
  await expect(invoice).toHaveCount(0)
  await expect(noteItem).not.toHaveAttribute('required', '')

  // 切到 pro：note 必填（表达式 $self != 'free'），invoice 仍隐藏（seats < 5）
  await pickOption(page, '#sf-expr oas-select[name="plan"]', 'pro')
  await expect(noteItem).toHaveAttribute('required', '')
  await expect(invoice).toHaveCount(0)

  // 人数改到 5：invoice 出现（表达式 && 比较）
  await page.fill('#sf-expr oas-input-number[name="seats"] input', '5')
  await page.locator('#sf-expr oas-input-number[name="seats"] input').blur()
  await expect(page.locator('#sf-expr oas-input[name="invoice"]')).toBeVisible()
  await expect(page.locator('#sf-expr-output')).toContainText('"plan":"pro"')
})

test('schema-form 受控 values：宿主换值 diff 写入 / 删键清空 / dirty 可见', async ({ page }) => {
  await page.goto('/components/schema-form.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#sf-controlled')

  const name = page.locator('#sf-controlled oas-input[name="name"]')
  const tags = page.locator('#sf-controlled oas-checkbox-group[name="tags"]')
  await expect(name).toHaveAttribute('value', '张三')
  // 标量数组字段（array of enum → 单控件）整值写入：挂载基线即生效
  await expect(tags).toHaveAttribute('value', '["a","b"]')
  await expect(page.locator('#sf-controlled-output')).toContainText('dirty=false')

  // 宿主导入一批新值：diff 写入，输出可见（数组值字段按整值写，不静默停旧值）
  await page.locator('#sf-controlled-next').click()
  await expect(name).toHaveAttribute('value', '李四')
  await expect(page.locator('#sf-controlled oas-input[name="mail"]')).toHaveAttribute('value', 'li@example.com')
  await expect(tags).toHaveAttribute('value', '["c"]')
  await expect(page.locator('#sf-controlled-output')).toContainText('dirty=true')

  // 宿主删除 mail 键 → 字段清空
  await page.locator('#sf-controlled-clear').click()
  await expect(page.locator('#sf-controlled oas-input[name="mail"]')).toHaveAttribute('value', '')
  await expect(page.locator('#sf-controlled-output')).toContainText('mail')

  // 宿主删除 tags 键 → 数组值字段整清空（不残留旧勾选）
  await page.locator('#sf-controlled-clear-tags').click()
  await expect(tags).toHaveAttribute('value', '')
  await expect(page.locator('#sf-controlled oas-checkbox-group[name="tags"] oas-checkbox[checked]')).toHaveCount(0)

  // 宿主写不产生回环事件：输出仍是脚本主动写的文案（不是 values-change 文案）
  await expect(page.locator('#sf-controlled-output')).not.toContainText('用户编辑后')
})

test('schema-form 自定义 widget：注册名渲染为自定义元素，点击后值进收集', async ({ page }) => {
  await page.goto('/components/schema-form.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#sf-widget')

  const widget = page.locator('#sf-widget x-score-input')
  await expect(widget).toHaveCount(1)
  await expect(widget).toHaveAttribute('value', '4')
  // 真实点击五档评分（shadow 内按钮）
  await widget.locator('button').nth(1).click()
  await expect(widget).toHaveAttribute('value', '2')
  await expect(page.locator('#sf-widget-output')).toContainText('"score":"2"')
})

test('schema-form 嵌套数组数组级错误条：内层 minItems 落在该行自己的 part=array-error', async ({ page }) => {
  await page.goto('/components/schema-form.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#sf-array-nested-error')

  const innerList = page.locator('#sf-array-nested-error [data-oas-form-list-item] oas-form-list')
  await expect(innerList).toHaveCount(1)
  // 内层 0 行 → 提交触发内层数组级错误（errors 载荷路径 users.0.tags）
  await page.locator('#sf-array-nested-error-submit').click()
  await expect(page.locator('#sf-array-nested-error-output')).toContainText('users.0.tags=')
  const innerError = page
    .locator('#sf-array-nested-error [data-oas-form-list-item]')
    .first()
    .locator('[part="array-error"]')
    .last()
  await expect(innerError).toBeVisible()
  await expect(innerError).toContainText('至少需要 1 项')

  // 内层添加一行并填写 → 提交通过、错误条隐藏
  await innerList.locator('[part="add"]').click()
  await page.fill('#sf-array-nested-error oas-input[name="users.0.tags.0.label"] input', 'A')
  await page.locator('#sf-array-nested-error-submit').click()
  await expect(page.locator('#sf-array-nested-error-output')).toContainText('oas-submit')
  await expect(innerError).toBeHidden()
})

test('schema-form RTL：标签页顺序镜像 + 联动复显字段继承逻辑方向', async ({ page }) => {
  await page.goto('/components/schema-form.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#sf-layout')
  await up(page, '#sf-react')

  const tabLefts = (): Promise<number[]> =>
    page.evaluate(() =>
      [...document.getElementById('sf-layout')!.shadowRoot!.querySelectorAll<HTMLElement>('[role="tab"]')].map((tab) =>
        Math.round(tab.getBoundingClientRect().left),
      ),
    )

  // LTR 基线：文档序第一个 tab 在左
  const ltr = await tabLefts()
  expect(ltr, 'LTR 下应渲染 2 个标签页按钮').toHaveLength(2)
  expect(ltr[0]!, 'LTR 下首个标签页在左').toBeLessThan(ltr[1]!)

  await page.evaluate(() => {
    document.documentElement.dir = 'rtl'
  })
  // RTL：flex 行随方向镜像——文档序首个 tab 落到最右（容器未被物理 left/right 锁死）
  await expect
    .poll(
      async () => {
        const [first, second] = await tabLefts()
        return first! > second!
      },
      { timeout: 5000 },
    )
    .toBe(true)

  // 联动卸载区（#sf-react）：切到 US 复显的 state 字段继承 RTL 方向，且保持文档序在 country 之后
  await pickOption(page, '#sf-react oas-select[name="country"]', 'US')
  await expect(page.locator('#sf-react oas-input[name="state"]')).toBeVisible()
  const remounted = await page.evaluate(() => {
    const host = document.getElementById('sf-react')!
    const root = host.shadowRoot!
    const stateWidget = root.querySelector<HTMLElement>('[name="state"]')!
    const stateItem = stateWidget.closest('oas-form-item') as HTMLElement
    const countryItem = root.querySelector<HTMLElement>('[name="country"]')!.closest('oas-form-item') as HTMLElement
    return {
      direction: getComputedStyle(stateItem).direction,
      widgetDirection: getComputedStyle(stateWidget).direction,
      stateTop: Math.round(stateItem.getBoundingClientRect().top),
      countryTop: Math.round(countryItem.getBoundingClientRect().top),
    }
  })
  expect(remounted.direction, '复显字段容器必须继承 RTL 方向（逻辑属性，无物理锁死）').toBe('rtl')
  expect(remounted.widgetDirection, '复显字段控件同样继承 RTL').toBe('rtl')
  expect(remounted.stateTop, 'RTL 下纵向流不变：state 仍在 country 之后').toBeGreaterThan(remounted.countryTop)

  await page.evaluate(() => {
    document.documentElement.dir = 'ltr'
  })
})

test('schema-form 题型控件：matrix / rank 经 uiSchema 渲染真实控件（非空态）并可收集值', async ({ page }) => {
  await page.goto('/components/schema-form.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#sf-question-types')
  // 上方 #sf-options 的 350ms 异步选项落地（province 写入 options、city 空态状态块挂载）会撑高容器，
  // 把靠下的 #sf-question-types 整体下推；先等这波异步重排完成再操作目标控件
  await page.waitForFunction(
    () => {
      const root = document.getElementById('sf-options')?.shadowRoot
      const province = root?.querySelector('oas-select[name="province"]')
      const cityItem = root?.querySelector('oas-select[name="city"]')?.closest('oas-form-item')
      return !!province?.getAttribute('options')?.includes('zj') && !!cityItem?.querySelector('[part="options-status"]')
    },
    null,
    { timeout: 15000 },
  )

  // 控件必须真实渲染：matrix 有行与列，rank 有可选项（配置通道未开时会退化成空态或默认输入件）
  const rendered = await page.evaluate(() => {
    const host = document.querySelector('#sf-question-types')!
    const root = host.shadowRoot!
    const matrix = root.querySelector<HTMLElement>('[name="review"]')!
    const rank = root.querySelector<HTMLElement>('[name="priority"]')!
    return {
      matrixTag: matrix.tagName.toLowerCase(),
      matrixRows: matrix.shadowRoot!.querySelectorAll('fieldset.row').length,
      matrixColumns: matrix.shadowRoot!.querySelectorAll('.head-cell').length,
      rankTag: rank.tagName.toLowerCase(),
      rankOptions: rank.shadowRoot!.querySelectorAll('[part="option"]').length,
    }
  })
  expect(rendered.matrixTag).toBe('oas-matrix')
  expect(rendered.matrixRows, 'matrix 应渲染 2 行子问题').toBe(2)
  expect(rendered.matrixColumns, 'matrix 应渲染 3 列选项').toBe(3)
  expect(rendered.rankTag).toBe('oas-rank')
  expect(rendered.rankOptions, 'rank 应渲染 3 个可排序项').toBeGreaterThanOrEqual(3)

  // 等 matrix 行列与 rank 可选项渲染完成，且目标 input 连续两帧包围盒稳定（逐帧重查 DOM，节点重建不失效）
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        let last = ''
        let stableFrames = 0
        const timer = setTimeout(() => {
          const r = document
            .getElementById('sf-question-types')
            ?.shadowRoot?.querySelector('[name="review"]')
            ?.shadowRoot?.querySelector('input[value="good"]')
            ?.getBoundingClientRect()
          reject(
            new Error(
              `matrix 目标选项未在连续两帧内稳定：top=${Math.round(r?.top ?? -1)} left=${Math.round(r?.left ?? -1)}`,
            ),
          )
        }, 15000)
        const tick = () => {
          const root = document.getElementById('sf-question-types')?.shadowRoot
          const matrix = root?.querySelector<HTMLElement>('[name="review"]')
          const rank = root?.querySelector<HTMLElement>('[name="priority"]')
          const input = matrix?.shadowRoot?.querySelector<HTMLInputElement>('input[value="good"]')
          const ready =
            !!matrix &&
            !!rank &&
            !!input &&
            (matrix.shadowRoot?.querySelectorAll('fieldset.row').length ?? 0) === 2 &&
            (matrix.shadowRoot?.querySelectorAll('.head-cell').length ?? 0) === 3 &&
            (rank.shadowRoot?.querySelectorAll('[part="option"]').length ?? 0) >= 3
          const r = input?.getBoundingClientRect()
          if (!ready || !r || r.width <= 0 || r.height <= 0) {
            last = ''
            stableFrames = 0
          } else {
            const sig = [r.top, r.bottom, r.left, r.right].map((n) => Math.round(n)).join('|')
            stableFrames = sig === last ? stableFrames + 1 : 0
            last = sig
            if (stableFrames >= 2) {
              clearTimeout(timer)
              resolve()
              return
            }
          }
          requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
      }),
  )

  // 真实点选 matrix 单元格后提交：值以 JSON 串进入 detail.values（不用 force，恢复自动稳定与命中检查）
  const goodInput = page.locator('#sf-question-types oas-matrix[name="review"] input[value="good"]').first()
  await goodInput.click()
  // 提交前先确认点选已生效：未触发 change 时在点击步即暴露，不等到提交后读空值
  await expect(goodInput, 'matrix 点选后目标 input 应处于 checked').toBeChecked()
  await expect(page.locator('#sf-question-types-output'), 'matrix 点选后输出区应回显 good').toContainText('good')
  await page.locator('#sf-question-types-submit').click()
  await expect(page.locator('#sf-question-types-output')).toContainText('oas-submit')
  const text = (await page.locator('#sf-question-types-output').textContent()) ?? ''
  expect(text, 'matrix 选中值应作为 JSON 串参与提交').toContain('good')
})

test('schema-form 行内编辑表格：行操作真实点击（复制 / 上移 / 删除）+ 可见反馈与 aria-live', async ({ page }) => {
  await page.goto('/components/schema-form.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#sf-table')

  const table = page.locator('#sf-table oas-array-table')
  const rows = page.locator('#sf-table [data-oas-form-list-item]')
  await expect(rows).toHaveCount(2)
  // 表格语义：role=table + 列头（昵称 / 年龄 / 角色 / 行操作）
  await expect(table.locator('[role="table"]')).toBeVisible()
  const headers = await table.locator('[role="columnheader"]').allTextContents()
  expect(headers).toEqual(['昵称 *', '年龄', '角色', '行操作'])

  // 复制第 1 行：行数 +1，值深拷贝，输出区给出 oas-duplicate 回显
  await rows.nth(0).locator('[data-action="duplicate"]').click()
  await expect(rows).toHaveCount(3)
  await expect(page.locator('#sf-table-output')).toContainText('oas-duplicate')
  const live = await table.locator('[part="live"]').textContent()
  expect(live, '行操作需经 aria-live 播报').toContain('已复制第 2 行')

  // 上移第 2 行：值交换后首行为原第 2 行
  await rows.nth(1).locator('[data-action="move-up"]').click()
  await expect(page.locator('#sf-table-output')).toContainText('oas-move')
  const firstNick = await page
    .locator('#sf-table [data-oas-form-list-item]')
    .nth(0)
    .locator('oas-input[name="users.0.nick"]')
    .getAttribute('value')
  expect(firstNick).toBe('张三')

  // 删除第 1 行：行数 -1
  await rows.nth(0).locator('[data-action="remove"]').click()
  await expect(rows).toHaveCount(2)
  await expect(page.locator('#sf-table-output')).toContainText('oas-remove')
})

test('schema-form 值变换：键入后 getValues 换回宿主语义（元）', async ({ page }) => {
  await page.goto('/components/schema-form.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#sf-transform')
  // 组件内按「分」收集：初始 19.9 元 → 1990
  await expect(page.locator('#sf-transform oas-input-number[name="price"]')).toHaveAttribute('value', '1990')
  await page.locator('#sf-transform-values').click()
  await expect(page.locator('#sf-transform-output')).toContainText('"price":"19.90"')
})

test('schema-form 异步选项：省份加载 → 城市按依赖加载 → 失败项重试可见反馈', async ({ page }) => {
  await page.goto('/components/schema-form.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, '#sf-options')

  // 省份经 source 异步加载出选项
  const province = page.locator('#sf-options oas-select[name="province"]')
  await expect(province).not.toHaveAttribute('loading', '')
  await province.locator('[part="trigger"]').click()
  await expect(province.locator('[role="option"]').filter({ hasText: '浙江' })).toBeVisible()
  await province.locator('[role="option"]').filter({ hasText: '浙江' }).click()

  // 城市按 sourceDeps 重载出浙江下的城市
  const city = page.locator('#sf-options oas-select[name="city"]')
  await city.locator('[part="trigger"]').click()
  await expect(city.locator('[role="option"]').filter({ hasText: '杭州' })).toBeVisible()
  await page.keyboard.press('Escape')

  // 失败项：状态块 + 重试按钮（真实点击后成功）
  const status = page.locator('#sf-options [part="options-status"]')
  await expect(status).toContainText('选项加载失败')
  await status.locator('[part="options-retry"]').click()
  await expect(status).toHaveCount(0)
  const plan = page.locator('#sf-options oas-select[name="plan"]')
  await plan.locator('[part="trigger"]').click()
  await expect(plan.locator('[role="option"]').filter({ hasText: '标准版' })).toBeVisible()
})
