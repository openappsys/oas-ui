// T34 WebKit/Safari 键盘可达兜底回归：Safari/WebKit 点击按钮不移动焦点（macOS 平台惯例，
// Playwright webkit 同样表现）——点击 trigger 打开面板后焦点仍在 body，Tab 的 keydown 落在
// body，trigger/面板通道全部收不到 → 面板悬空不收（修复前 webkit 本文件全挂：面板保持展开
// 且 activeElement 卡死 body）。修复：六族面板打开时挂 document 级 keydown capture，收到
// target 在组件外的 Tab 先收面板再放行原生导航（不 preventDefault）。
//
// 三引擎语义一致性：chromium/firefox 点击聚焦 trigger（平台惯例相反），Tab 由既有
// trigger/面板通道处置（target 在组件内，document 兜底不拦）——同一断言（面板收起 +
// 焦点不落 body 死角）在三条引擎上都应成立，本文件随 qa-regression 抽样被
// chromium/firefox/webkit 三个 project 各跑一遍。
//
// WebKit 探针说明：仅 select / tree-select 的 trigger 是无编程聚焦的 button（打开面板后
// 焦点确实停在 body——兜底路径的目标形态）；cascader 展开即编程聚焦面板容器、其余三族
// trigger 是 input（WebKit 点击文本框必然聚焦），WebKit 上走既有组件内通道，探针不适用。

import { test, expect, type Page } from '@playwright/test'
import { up } from './helpers'

interface PickerCase {
  /** 用例名（组件名） */
  name: string
  /** 组件标签名 */
  tag: string
  /** 组件文档页路径 */
  pagePath: string
  /** 注入实例的属性（options 一律 JSON 字符串） */
  attrs: Record<string, string>
  /** 承载 aria-expanded 的触发器选择器（shadow 内） */
  triggerSel: string
  /** WebKit 上点击后焦点是否应停留在 body（button 触发器且无编程聚焦的族） */
  webkitBodyProbe: boolean
  /** Tab 后附加断言（如 time-picker 不提交） */
  extraAssertAfterTab?: (el: ReturnType<Page['locator']>) => Promise<void>
}

const CASES: PickerCase[] = [
  {
    name: 'select',
    tag: 'oas-select',
    pagePath: '/components/select.html',
    attrs: {
      placeholder: 'T34 兜底',
      options: '[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"},{"label":"橙子","value":"orange"}]',
    },
    triggerSel: 'button[part="trigger"]',
    webkitBodyProbe: true,
  },
  {
    name: 'combobox',
    tag: 'oas-combobox',
    pagePath: '/components/combobox.html',
    attrs: {
      placeholder: 'T34 兜底',
      options: '[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"}]',
    },
    triggerSel: 'input[part="input"]',
    webkitBodyProbe: false, // trigger 是 input，WebKit 点击文本框必然聚焦（组件内通道）
  },
  {
    name: 'auto-complete',
    tag: 'oas-auto-complete',
    pagePath: '/components/auto-complete.html',
    attrs: {
      placeholder: 'T34 兜底',
      // trigger-on-focus：聚焦即展开（auto-complete 语义是「输入优先」，点击不展开）——
      // 让「真实点击打开面板」成立，其余形态保持基础
      'trigger-on-focus': '',
      options: '[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"}]',
    },
    triggerSel: 'input[part="input"]',
    webkitBodyProbe: false, // trigger 是 input，点击聚焦（组件内通道）
  },
  {
    name: 'cascader',
    tag: 'oas-cascader',
    pagePath: '/components/cascader.html',
    attrs: {
      placeholder: 'T34 兜底',
      options:
        '[{"label":"浙江","value":"zj","children":[{"label":"杭州","value":"hz"},{"label":"宁波","value":"nb"}]},{"label":"江苏","value":"js","children":[{"label":"南京","value":"nj"}]}]',
    },
    triggerSel: 'button[part="trigger"]',
    webkitBodyProbe: false, // 展开即编程聚焦面板容器（tabindex=-1），焦点在组件内
  },
  {
    name: 'tree-select',
    tag: 'oas-tree-select',
    pagePath: '/components/tree-select.html',
    attrs: {
      placeholder: 'T34 兜底',
      options:
        '[{"label":"前端","value":"fe","children":[{"label":"框架","value":"framework","children":[{"label":"React","value":"react"},{"label":"Vue","value":"vue"}]},{"label":"样式","value":"css"}]},{"label":"后端","value":"be","children":[{"label":"Node","value":"node"}]}]',
    },
    triggerSel: 'button[part="trigger"]',
    webkitBodyProbe: true,
  },
  {
    name: 'time-picker',
    tag: 'oas-time-picker',
    pagePath: '/components/time-picker.html',
    attrs: { value: '09:00:00', placeholder: 'T34 兜底' },
    triggerSel: 'input[part="trigger"]',
    webkitBodyProbe: false, // trigger 是 input，点击聚焦（组件内通道）
    // Safari 兜底口径：焦点在 body 时纯收面板不 commit——e2e 形态焦点在组件内走既有
    // 通道（trigger Tab=先 commitTyped 再收），列值未被调整时提交等于原值，value 不变
    extraAssertAfterTab: async (el) => {
      await expect(el, '值不被意外改写').toHaveAttribute('value', '09:00:00')
    },
  },
]

for (const c of CASES) {
  test(`${c.name}：点击打开面板 → Tab 收面板且焦点不落 body 死角（WebKit 悬空回归）`, async ({ page, browserName }) => {
    await page.goto(c.pagePath, { waitUntil: 'domcontentloaded' })
    await up(page, c.tag)

    // 注入基础形态实例（无 searchable/filterable/virtual）+ 组件后的锚 button：
    // 给 Tab 的原生导航一个确定落点，用于「焦点不落 body」断言
    const hostId = `t34-${c.name}`
    await page.evaluate(
      ({ tag, id, attrs }) => {
        const el = document.createElement(tag) as HTMLElement & { options: unknown }
        el.id = id
        for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
        // 固定定位容器：程序化元素裸挂 body 会与文档流/右侧 outline 锚点重叠（outline-link
        // 截获真实鼠标指针，click 30s 超时——与其他 qa-regression 夹具同款规避）
        const wrap = document.createElement('div')
        wrap.style.cssText = 'position:fixed;top:90px;left:340px;width:420px;z-index:50;background:#fff'
        wrap.appendChild(el)
        const anchor = document.createElement('button')
        anchor.id = `${id}-anchor`
        anchor.type = 'button'
        anchor.textContent = 'T34 锚点'
        wrap.appendChild(anchor)
        document.body.appendChild(wrap)
      },
      { tag: c.tag, id: hostId, attrs: c.attrs },
    )
    await up(page, `#${hostId}`)

    const el = page.locator(`#${hostId}`)
    const trigger = el.locator(c.triggerSel)
    // 真实点击打开面板（不用 evaluate 直调 requestOpen——必须走用户通道）
    await trigger.click()
    await expect(trigger, '前置：面板已展开').toHaveAttribute('aria-expanded', 'true')

    if (browserName === 'webkit' && c.webkitBodyProbe) {
      // 「WebKit 点击按钮不聚焦」是 macOS/Safari 的平台惯例；Linux WebKit（CI runner）点击
      // 会给按钮焦点。本用例覆盖的是「焦点在 body 时按 Tab 收面板」兜底通道——统一 blur 把
      // 焦点送回 body，让该形态在任意 WebKit 平台都可确定复现（不再依赖平台焦点惯例）。
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
      const focusOnBody = await page.evaluate(() => document.activeElement === document.body)
      expect(focusOnBody, '前置：焦点已归 body（WebKit 兜底通道的目标形态）').toBe(true)
    }

    await page.keyboard.press('Tab')
    await expect(trigger, 'Tab 后面板收起（WebKit 此前面板悬空不收）').toHaveAttribute('aria-expanded', 'false')
    await c.extraAssertAfterTab?.(el)

    const focusDead = await page.evaluate(() => {
      const ae = document.activeElement
      return ae === null || ae === document.body
    })
    expect(focusDead, '焦点不落 body 死角（收面板后原生顺序导航继续）').toBe(false)
  })
}

// 差异化回归（收口复核 3.3）：composedPath 修复前，嵌套 shadow 场景 document 兜底
// 与组件内通道会双重收面板（oas-open-change 派发两次）；修饰键无豁免则 Ctrl/Alt+Tab 误收面板。
// 两条用例在修复前必红、修复后绿——锁住判定逻辑本身而非仅终态。
test('select 嵌套 shadow：composed Tab 只经组件内通道收面板一次（兜底不重复派发）', async ({ page }) => {
  await page.goto('/components/select.html', { waitUntil: 'load' })
  await page.waitForFunction(() => !!customElements.get('oas-select'), null, { timeout: 20000 })
  // 外层自定义元素 shadow 内挂 select（嵌套 shadow 场景）
  await page.evaluate(() => {
    class T34OuterHost extends HTMLElement {
      constructor() {
        super()
        const root = this.attachShadow({ mode: 'open' })
        const sel = document.createElement('oas-select') as HTMLElement & { options: unknown }
        sel.id = 't34-nested'
        sel.setAttribute('placeholder', '嵌套')
        sel.options = [
          { label: '甲', value: 'a' },
          { label: '乙', value: 'b' },
        ]
        root.appendChild(sel)
        const anchor = document.createElement('button')
        anchor.textContent = '外层锚'
        root.appendChild(anchor)
      }
    }
    customElements.define('t34-outer-host', T34OuterHost, { extends: undefined })
    const host = document.createElement('t34-outer-host')
    host.style.cssText = 'position:fixed;top:90px;left:340px;width:420px;z-index:50;background:#fff'
    document.body.appendChild(host)
  })
  await page.waitForFunction(
    () =>
      !!customElements.get('oas-select') &&
      !!document.querySelector('t34-outer-host')?.shadowRoot?.querySelector('oas-select')?.shadowRoot,
    null,
    { timeout: 20000 },
  )
  const sel = page.locator('#t34-nested')
  const trigger = sel.locator('button[part="trigger"]')
  // 打开面板（真实点击）→ Tab（焦点落在 trigger 上派发 composed Tab）
  await trigger.click()
  await expect(trigger, '前置：面板已展开').toHaveAttribute('aria-expanded', 'true')
  const changeCount = await page.evaluate(() => {
    const s = document.querySelector('t34-outer-host')!.shadowRoot!.querySelector('oas-select')!
    let n = 0
    s.addEventListener('oas-open-change', () => n++)
    // 焦点已在 trigger（chromium 点击聚焦）：在 trigger 上派发 composed Tab——
    // 修复后 document 兜底 composedPath 含 select 不拦 → 既有 trigger 通道收面板 = 恰 1 次派发；
    // 修复前兜底误判组件外先收一次 + trigger 通道再收一次 = 2 次派发（RED）
    const triggerNode = s.shadowRoot!.querySelector('button[part="trigger"]')!
    triggerNode.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, composed: true, cancelable: true }),
    )
    return n
  })
  expect(changeCount, 'composed Tab 只收面板一次（兜底 composedPath 不误判嵌套 shadow）').toBe(1)
  await expect(trigger, '面板已收起').toHaveAttribute('aria-expanded', 'false')
})

test('select 修饰键 Tab：面板保持展开（兜底不收）', async ({ page }) => {
  await page.goto('/components/select.html', { waitUntil: 'load' })
  await page.waitForFunction(() => !!customElements.get('oas-select'), null, { timeout: 20000 })
  await page.evaluate(() => {
    const el = document.createElement('oas-select') as HTMLElement & { options: unknown }
    el.id = 't34-altkey'
    el.setAttribute('placeholder', '修饰键')
    el.options = [
      { label: '甲', value: 'a' },
      { label: '乙', value: 'b' },
    ]
    const wrap = document.createElement('div')
    wrap.style.cssText = 'position:fixed;top:90px;left:340px;width:420px;z-index:50;background:#fff'
    wrap.appendChild(el)
    document.body.appendChild(wrap)
  })
  const sel = page.locator('#t34-altkey')
  await sel.locator('button[part="trigger"]').click()
  await expect(sel.locator('button[part="trigger"]'), '前置：面板已展开').toHaveAttribute('aria-expanded', 'true')
  // Ctrl+Tab（target=body，Safari 形态）：修饰键组合非「离开面板」意图——兜底不收
  await page.evaluate(() => {
    document.body.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', altKey: true, ctrlKey: true, bubbles: true, composed: true }),
    )
  })
  await expect(sel.locator('button[part="trigger"]'), '修饰键 Tab 面板保持展开').toHaveAttribute(
    'aria-expanded',
    'true',
  )
})
