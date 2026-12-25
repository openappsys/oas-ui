// 复核回归：--oas-focus-ring 是 box-shadow 阴影简写（`0 0 0 2px ...`），写进 outline 属非法 CSS
// 会被浏览器整条丢弃，常规模式下键盘焦点环完全不可见。本 spec 覆盖 8 组件共 12 处 :focus-visible 规则：
// 真实键盘 Tab 聚焦命中 :focus-visible 后，断言 outline: none 生效、box-shadow 焦点环存在且非透明、
// 扩散非零，并锁定 5 处内嵌（inset，防 overflow 裁切）与 7 处外扩语义，同时收集 console/pageerror。

import { test, expect, type Page } from '@playwright/test'
import { gotoFixture } from './helpers'

interface FocusRingSample {
  label: string
  body: string
  waitFor: string[]
  host: string
  /** 聚焦落点（shadow 内选择器） */
  focus: string
  /** 焦点环绘制元素（shadow 内选择器） */
  probe: string
  /** 期望内嵌焦点环（box-shadow: inset ...） */
  inset: boolean
}

const SCROLL_ROWS = Array.from(
  { length: 8 },
  (_, i) => `<div style="height: 36px; flex: none">row ${i + 1}</div>`,
).join('')

const SHARE_SHEET_BODY =
  '<oas-share-sheet id="s" portal="off" open heading="分享" channels=\'[{"key":"wechat","name":"微信"},{"key":"copy","name":"复制链接"}]\'></oas-share-sheet>'

const SAMPLES: FocusRingSample[] = [
  {
    label: '#1 attachment-group .group',
    body: `<oas-attachment-group id="s" style="width: 320px">
      <oas-attachment name="photo-1.png" detail="PNG"></oas-attachment>
      <oas-attachment name="photo-2.png" detail="PNG"></oas-attachment>
      <oas-attachment name="design.pdf" detail="PDF"></oas-attachment>
      <oas-attachment name="demo.mp4" detail="MP4"></oas-attachment>
    </oas-attachment-group>`,
    waitFor: ['oas-attachment-group', 'oas-attachment'],
    host: '#s',
    focus: '.group',
    probe: '.group',
    inset: true,
  },
  {
    label: '#2 attachment a.trigger',
    body: '<oas-attachment id="s" name="doc.pdf" detail="PDF" href="https://example.com/doc.pdf"></oas-attachment>',
    waitFor: ['oas-attachment'],
    host: '#s',
    focus: 'a.trigger',
    probe: 'a.trigger',
    inset: false,
  },
  {
    label: '#3 attachment .actions button',
    body: '<oas-attachment id="s" name="doc.pdf" detail="PDF" removable></oas-attachment>',
    waitFor: ['oas-attachment'],
    host: '#s',
    focus: '[part="remove"]',
    probe: '[part="remove"]',
    inset: false,
  },
  {
    label: '#4 bubble .reaction',
    body: `<oas-bubble id="s" reactions='[{"emoji":"👍","count":3}]'>hello</oas-bubble>`,
    waitFor: ['oas-bubble'],
    host: '#s',
    focus: '.reaction',
    probe: '.reaction',
    inset: false,
  },
  {
    label: '#5 message-scroller .viewport',
    body: `<oas-message-scroller id="s" default-position="start" style="height: 140px; width: 300px">${SCROLL_ROWS}</oas-message-scroller>`,
    waitFor: ['oas-message-scroller'],
    host: '#s',
    focus: '.viewport',
    probe: '.viewport',
    inset: true,
  },
  {
    label: '#6 message-scroller .jump',
    body: `<oas-message-scroller id="s" default-position="start" style="height: 140px; width: 300px">${SCROLL_ROWS}</oas-message-scroller>`,
    waitFor: ['oas-message-scroller'],
    host: '#s',
    focus: '.jump',
    probe: '.jump',
    inset: false,
  },
  {
    label: '#7 message .close',
    body: '<oas-message id="s" type="success" duration="0" closable>消息文本</oas-message>',
    waitFor: ['oas-message'],
    host: '#s',
    focus: '.close',
    probe: '.close',
    inset: false,
  },
  {
    label: '#8 pull-refresh .root',
    body:
      '<oas-pull-refresh id="s" style="display: block; height: 200px; width: 300px">' +
      '<div style="height: 480px">内容</div></oas-pull-refresh>',
    waitFor: ['oas-pull-refresh'],
    host: '#s',
    focus: '.root',
    probe: '.root',
    inset: true,
  },
  {
    label: '#9 curtain .close-btn',
    body: '<oas-curtain id="s" portal="off" open persist="false" heading="标题">内容</oas-curtain>',
    waitFor: ['oas-curtain'],
    host: '#s',
    focus: '.close-btn',
    probe: '.close-btn',
    inset: false,
  },
  {
    label: '#10 share-sheet .close-btn',
    body: SHARE_SHEET_BODY,
    waitFor: ['oas-share-sheet'],
    host: '#s',
    focus: '.close-btn',
    probe: '.close-btn',
    inset: false,
  },
  {
    label: '#11 share-sheet .channel',
    body: SHARE_SHEET_BODY,
    waitFor: ['oas-share-sheet'],
    host: '#s',
    focus: '.channel',
    probe: '.channel',
    inset: true,
  },
  {
    label: '#12 share-sheet .cancel',
    body: SHARE_SHEET_BODY,
    waitFor: ['oas-share-sheet'],
    host: '#s',
    focus: '.cancel',
    probe: '.cancel',
    inset: true,
  },
]

interface FocusRingState {
  focusVisible: boolean
  outlineStyle: string
  outlineWidth: string
  outlineColor: string
  boxShadow: string
  width: number
  height: number
}

/** 等待聚合根内目标元素渲染完成且尺寸 > 0（覆盖组件 update() 后动态创建/显隐收敛） */
async function waitVisibleTarget(page: Page, host: string, selector: string): Promise<void> {
  await page.waitForFunction(
    ({ hostSel, sel }) => {
      const h = document.querySelector(hostSel)
      const el = h?.shadowRoot?.querySelector<HTMLElement>(sel)
      if (!el) return false
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden') return false
      const r = el.getBoundingClientRect()
      return r.width > 0 && r.height > 0
    },
    { hostSel: host, sel: selector },
    { timeout: 5000 },
  )
}

/** 真实键盘 Tab 循环聚焦目标；Tab 难直达（焦点陷阱/弹层）时先建立键盘模态再程序聚焦 */
async function focusByKeyboard(page: Page, sample: FocusRingSample): Promise<void> {
  await page.evaluate(() => {
    const deepActive = (): HTMLElement | null => {
      let el: Element | null = document.activeElement
      while (el && el.shadowRoot?.activeElement) el = el.shadowRoot.activeElement
      return el instanceof HTMLElement ? el : null
    }
    deepActive()?.blur()
  })
  let reached = false
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press('Tab')
    reached = await page.evaluate(
      ({ hostSel, sel }) => {
        const h = document.querySelector(hostSel)
        const target = h?.shadowRoot?.querySelector<HTMLElement>(sel)
        if (!h || !target) return false
        let el: Element | null = document.activeElement
        while (el && el.shadowRoot?.activeElement) el = el.shadowRoot.activeElement
        return el === target
      },
      { hostSel: sample.host, sel: sample.focus },
    )
    if (reached) break
  }
  if (!reached) {
    await page.keyboard.press('Tab')
    await page.evaluate(
      ({ hostSel, sel }) => {
        document.querySelector(hostSel)?.shadowRoot?.querySelector<HTMLElement>(sel)?.focus()
      },
      { hostSel: sample.host, sel: sample.focus },
    )
  }
}

async function readState(page: Page, sample: FocusRingSample): Promise<FocusRingState> {
  return page.evaluate(
    ({ hostSel, focusSel, probeSel }) => {
      const h = document.querySelector<HTMLElement>(hostSel)!
      const root = h.shadowRoot!
      const target = root.querySelector<HTMLElement>(focusSel)!
      const ringEl = root.querySelector<HTMLElement>(probeSel)!
      const cs = getComputedStyle(ringEl)
      const rect = ringEl.getBoundingClientRect()
      return {
        focusVisible: target.matches(':focus-visible'),
        outlineStyle: cs.outlineStyle,
        outlineWidth: cs.outlineWidth,
        outlineColor: cs.outlineColor,
        boxShadow: cs.boxShadow,
        width: rect.width,
        height: rect.height,
      }
    },
    { hostSel: sample.host, focusSel: sample.focus, probeSel: sample.probe },
  )
}

/** box-shadow 是否透明（none / transparent / alpha 为 0） */
function isTransparentShadow(shadow: string): boolean {
  if (shadow === 'none') return true
  if (/\btransparent\b/.test(shadow)) return true
  if (/rgba?\([^)]*,\s*0(?:\.0+)?\s*\)/.test(shadow)) return true
  if (/color\([^)]*\/\s*0(?:\.0+)?\s*\)/.test(shadow)) return true
  return false
}

test('样本表覆盖全部 12 处焦点环规则（防漏项假绿）', () => {
  expect(SAMPLES).toHaveLength(12)
  expect(new Set(SAMPLES.map((s) => s.label)).size, '样本 label 不得重复').toBe(12)
  expect(
    SAMPLES.filter((s) => s.inset),
    '内嵌样本恰为 5 处',
  ).toHaveLength(5)
})

for (const sample of SAMPLES) {
  test(`${sample.label}：常规模式键盘焦点环可见（outline: none + box-shadow 焦点环）`, async ({ page }) => {
    expect(SAMPLES).toHaveLength(12)
    const errors = await gotoFixture(page, { body: sample.body, waitFor: sample.waitFor })
    await page.waitForFunction((host) => document.querySelector(host)?.shadowRoot != null, sample.host, {
      timeout: 5000,
    })
    await waitVisibleTarget(page, sample.host, sample.probe)
    await focusByKeyboard(page, sample)
    const state = await readState(page, sample)

    expect(state.width, `${sample.label}：目标元素存在且可见（宽 > 0）`).toBeGreaterThanOrEqual(4)
    expect(state.height, `${sample.label}：目标元素存在且可见（高 > 0）`).toBeGreaterThanOrEqual(4)
    expect(state.focusVisible, `${sample.label}：键盘聚焦命中 :focus-visible`).toBe(true)
    expect(state.outlineStyle, `${sample.label}：outline: none 生效（不落回 UA 默认 outline）`).toBe('none')
    expect(state.boxShadow, `${sample.label}：box-shadow 焦点环存在`).not.toBe('none')
    expect(
      isTransparentShadow(state.boxShadow),
      `${sample.label}：box-shadow 焦点环非透明（got ${state.boxShadow}）`,
    ).toBe(false)
    expect(state.boxShadow, `${sample.label}：焦点环含非零扩散像素（got ${state.boxShadow}）`).toMatch(
      /0px 0px 0px [1-9]\d*(?:\.\d+)?px/,
    )
    expect(
      /\binset\b/.test(state.boxShadow),
      `${sample.label}：${sample.inset ? '内嵌焦点环保留 inset（防裁切）' : '外扩焦点环不含 inset'}（got ${state.boxShadow}）`,
    ).toBe(sample.inset)

    await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())))
    expect(errors, `${sample.label}：无 console error/pageerror`).toEqual([])
  })
}

test('强制色下全部 12 处焦点环回退为可见实线 outline 且 box-shadow 清零（WCAG 2.4.7 无回退）', async ({ page }) => {
  expect(SAMPLES).toHaveLength(12)
  await page.emulateMedia({ forcedColors: 'active' })
  for (const sample of SAMPLES) {
    await gotoFixture(page, { body: sample.body, waitFor: sample.waitFor })
    await waitVisibleTarget(page, sample.host, sample.probe)
    await focusByKeyboard(page, sample)
    const state = await readState(page, sample)
    expect(state.focusVisible, sample.label + '：强制色下仍命中 :focus-visible').toBe(true)
    expect(state.outlineStyle, sample.label + '：强制色下 outline 线型非 none').not.toBe('none')
    expect(state.outlineWidth, sample.label + '：强制色下 outline 宽度非 0').not.toBe('0px')
    expect(state.outlineColor, sample.label + '：强制色下 outline 颜色非透明').not.toBe('transparent')
    expect(state.boxShadow, sample.label + '：强制色下 box-shadow 清零').toBe('none')
  }
  await page.emulateMedia({ forcedColors: 'none' })
})
