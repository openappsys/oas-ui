// 复核回归：原生表单集成（T77）——真实浏览器 new FormData(form).entries() 实测固化。
// 历史缺陷：slider / rate 未接入 OASFormElement（FormData 完全缺失）；radio-group 组内互斥
// name（oas-radio-group-N）泄漏——组提交 gender=f 的同时被选中子项又提交 oas-radio-group-N=f。
// 本 spec 以真实 FormData 收集锁死：8 类表单控件 entry 精确、range 双把手 name-start/name-end、
// 无 name 不提交、fieldset[disabled] 联动、form.reset() 恢复基线不派发事件。

import { test, expect, type Page } from '@playwright/test'
import { gotoFixture } from './helpers'

/** 读取表单 FormData entries（序列化为 k=v 字符串数组，多值同名保持顺序） */
function formEntries(page: Page, formSel: string): Promise<string[]> {
  return page.evaluate((s) => {
    const form = document.querySelector<HTMLFormElement>(s)!
    return [...new FormData(form).entries()].map(([k, v]) => `${k}=${String(v)}`)
  }, formSel)
}

const CONTROLS = [
  'oas-input',
  'oas-input-number',
  'oas-checkbox',
  'oas-switch',
  'oas-slider',
  'oas-rate',
  'oas-select',
  'oas-radio-group',
  'oas-radio',
]

test('完整表单：8 类控件 FormData entry 精确（radio-group 唯一提交、slider/rate 不再缺失）', async ({ page }) => {
  const errors = await gotoFixture(page, {
    body: `<form id="f">
      <oas-input name="username" value="alice"></oas-input>
      <oas-input-number name="age" value="30"></oas-input-number>
      <oas-checkbox name="agree" checked></oas-checkbox>
      <oas-switch name="notify" checked></oas-switch>
      <oas-slider name="volume" value="40"></oas-slider>
      <oas-rate name="stars" value="3"></oas-rate>
      <oas-select name="tags" multiple value='["a","b"]'></oas-select>
      <oas-radio-group name="gender" value="f">
        <oas-radio value="m">男</oas-radio>
        <oas-radio value="f">女</oas-radio>
      </oas-radio-group>
    </form>`,
    waitFor: CONTROLS,
  })
  await expect
    .poll(() => formEntries(page, '#f'), { timeout: 5000 })
    .toEqual([
      'username=alice',
      'age=30',
      'agree=on',
      'notify=on',
      'volume=40',
      'stars=3',
      'tags=a',
      'tags=b',
      'gender=f',
    ])
  // 组内互斥 name（oas-radio-group-N）不得泄漏
  const leaked = await page.evaluate(() =>
    [...new FormData(document.querySelector<HTMLFormElement>('#f')!).keys()].filter((k) =>
      k.startsWith('oas-radio-group'),
    ),
  )
  expect(leaked, '组内子项互斥 name 不泄漏进 FormData').toEqual([])
  expect(errors, `console/pageerror 零告警：${errors.join(' | ')}`).toEqual([])
})

test('slider range：FormData 含 name-start / name-end 两条 entry', async ({ page }) => {
  const errors = await gotoFixture(page, {
    body: `<form id="f"><oas-slider name="r" range value='[20,80]'></oas-slider></form>`,
    waitFor: ['oas-slider'],
  })
  await expect.poll(() => formEntries(page, '#f'), { timeout: 5000 }).toEqual(['r-start=20', 'r-end=80'])
  expect(errors, `console/pageerror 零告警：${errors.join(' | ')}`).toEqual([])
})

test('无 name：slider / rate 不进 FormData（FACE 规范自动省略）', async ({ page }) => {
  const errors = await gotoFixture(page, {
    body: `<form id="f"><oas-slider value="40"></oas-slider><oas-rate value="3"></oas-rate></form>`,
    waitFor: ['oas-slider', 'oas-rate'],
  })
  await expect.poll(() => formEntries(page, '#f'), { timeout: 5000 }).toEqual([])
  expect(errors, `console/pageerror 零告警：${errors.join(' | ')}`).toEqual([])
})

test('fieldset[disabled]：内部 slider / rate 联动禁用不提交（禁用写置弃用，动态变更生效）', async ({ page }) => {
  const errors = await gotoFixture(page, {
    body: `<form id="f">
      <fieldset disabled>
        <oas-slider name="volume" value="40"></oas-slider>
        <oas-rate name="stars" value="3"></oas-rate>
        <oas-input name="username" value="alice"></oas-input>
      </fieldset>
    </form>`,
    waitFor: ['oas-slider', 'oas-rate', 'oas-input'],
  })
  await expect.poll(() => formEntries(page, '#f'), { timeout: 5000 }).toEqual([])
  // 动态解除 fieldset disabled（不重写元素 disabled 属性）：恢复提交
  await page.evaluate(() => {
    ;(document.querySelector('#f fieldset') as HTMLFieldSetElement).disabled = false
  })
  await expect
    .poll(() => formEntries(page, '#f'), { timeout: 5000 })
    .toEqual(['volume=40', 'stars=3', 'username=alice'])
  expect(errors, `console/pageerror 零告警：${errors.join(' | ')}`).toEqual([])
})

test('form.reset()：slider / rate 恢复基线且不派发事件，用户改动值回退', async ({ page }) => {
  const errors = await gotoFixture(page, {
    body: `<form id="f">
      <oas-slider name="volume" value="40"></oas-slider>
      <oas-rate name="stars" value="3"></oas-rate>
      <div id="events"></div>
    </form>`,
    waitFor: ['oas-slider', 'oas-rate'],
  })
  // 记录事件（reset 不派发 input/change）
  await page.evaluate(() => {
    const box = document.querySelector('#events')!
    const form = document.querySelector('#f')!
    form.addEventListener('input', () => (box.textContent = `${box.textContent}input,`))
    form.addEventListener('change', () => (box.textContent = `${box.textContent}change,`))
  })
  // 用户交互：拖 slider 把手 40 → 70；点 rate 第 5 颗星 3 → 5
  await page.evaluate(() => {
    const el = document.querySelector<HTMLElement>('oas-slider[name="volume"]')!
    const thumb = el.shadowRoot!.querySelector<HTMLInputElement>('input[data-role="range"]')!
    thumb.value = '70'
    thumb.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await page.evaluate(() => {
    const el = document.querySelector<HTMLElement>('oas-rate[name="stars"]')!
    const star = el.shadowRoot!.querySelectorAll<HTMLElement>('.star')[4]!
    star.click()
  })
  await expect.poll(() => formEntries(page, '#f'), { timeout: 5000 }).toEqual(['volume=70', 'stars=5'])
  // reset：恢复基线且不派发事件
  await page.evaluate(() => document.querySelector<HTMLFormElement>('#f')!.reset())
  await expect.poll(() => formEntries(page, '#f'), { timeout: 5000 }).toEqual(['volume=40', 'stars=3'])
  const events = await page.evaluate(() => document.querySelector<HTMLElement>('#events')!.textContent ?? '')
  expect(events, 'form.reset 不派发 input/change').toBe('')
  expect(errors, `console/pageerror 零告警：${errors.join(' | ')}`).toEqual([])
})
