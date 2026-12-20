// 复核回归：含文本输入框组件的 IME 组合态 Enter 防护。
// 中文/日文/韩文输入法确认候选时按 Enter，不得被组件 preventDefault 拦截候选上屏，
// 也不得误触发搜索/执行命令/保存重命名/跳页；compositionend 后普通 Enter 恢复正常语义。
// isComposing 无法用真实键盘注入，用 evaluate 在真实聚焦的 input 上合成事件走真实 handler（对齐 combobox 先例）。

import { test, expect } from '@playwright/test'
import { gotoFixture } from './helpers'

test('search-bar：IME 组合态 Enter 不拦截不搜索，compositionend 后正常搜索', async ({ page }) => {
  const errors = await gotoFixture(page, {
    body: `<oas-search-bar id="sb" value="卫衣"></oas-search-bar>`,
    waitFor: ['oas-search-bar'],
  })
  await page.locator('#sb [part="input"]').focus()
  const r = await page.evaluate(() => {
    const el = document.querySelector('#sb')!
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!
    const searches: unknown[] = []
    el.addEventListener('oas-search', (e) => searches.push((e as CustomEvent).detail))
    input.dispatchEvent(new Event('compositionstart', { bubbles: true }))
    const ev1 = new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true })
    input.dispatchEvent(ev1)
    const ev229 = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    Object.defineProperty(ev229, 'keyCode', { value: 229 })
    input.dispatchEvent(ev229)
    const valueDuring = input.value
    input.dispatchEvent(new Event('compositionend', { bubbles: true }))
    const evNormal = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    input.dispatchEvent(evNormal)
    return {
      preventedDuring: ev1.defaultPrevented || ev229.defaultPrevented,
      preventedNormal: evNormal.defaultPrevented,
      valueDuring,
      searches,
    }
  })
  expect(r.preventedDuring, '组合态 Enter 不得 preventDefault').toBe(false)
  expect(r.valueDuring, '组合态候选文本保留').toBe('卫衣')
  expect(r.preventedNormal, '组合结束后 Enter 正常 preventDefault').toBe(true)
  expect(r.searches).toEqual([{ value: '卫衣' }])
  expect(errors, `console/pageerror 零告警：${errors.join(' | ')}`).toEqual([])
})

test('command：IME 组合态 Enter/Arrow 不选中不移动高亮，compositionend 后正常执行', async ({ page }) => {
  const errors = await gotoFixture(page, {
    body: `<oas-command id="cmd" portal="off" open items='[{"label":"新建文件","value":"new"},{"label":"打开文件","value":"open"}]'></oas-command>`,
    waitFor: ['oas-command'],
  })
  await page.waitForFunction(
    () => document.querySelector('#cmd')?.shadowRoot?.querySelector('[part="search"], .search') != null,
    null,
    { timeout: 5000 },
  )
  const r = await page.evaluate(() => {
    const el = document.querySelector('#cmd')!
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search"], .search')!
    const selects: unknown[] = []
    el.addEventListener('oas-select', (e) => selects.push((e as CustomEvent).detail))
    const activeValue = () =>
      el.shadowRoot!.querySelector('[part="option"].active, .option.active')?.getAttribute('data-value') ??
      el.shadowRoot!.querySelector('[aria-selected="true"]')?.textContent ??
      ''
    input.focus()
    const before = activeValue()
    input.dispatchEvent(new Event('compositionstart', { bubbles: true }))
    const evEnter = new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true })
    input.dispatchEvent(evEnter)
    const evDown = new KeyboardEvent('keydown', {
      key: 'ArrowDown',
      isComposing: true,
      bubbles: true,
      cancelable: true,
    })
    input.dispatchEvent(evDown)
    const after = activeValue()
    const openDuring = el.hasAttribute('open')
    input.dispatchEvent(new Event('compositionend', { bubbles: true }))
    const evNormal = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    input.dispatchEvent(evNormal)
    return {
      preventedDuring: evEnter.defaultPrevented || evDown.defaultPrevented,
      preventedNormal: evNormal.defaultPrevented,
      before,
      after,
      openDuring,
      openAfter: el.hasAttribute('open'),
      selects,
    }
  })
  expect(r.preventedDuring).toBe(false)
  expect(r.before).not.toBe('')
  expect(r.after, '组合态方向键不移动命令高亮').toBe(r.before)
  expect(r.openDuring, '组合态 Enter 不执行命令').toBe(true)
  expect(r.preventedNormal).toBe(true)
  expect(r.openAfter, '组合结束后 Enter 正常执行并关闭').toBe(false)
  expect(r.selects).toHaveLength(1)
  expect(errors, `console/pageerror 零告警：${errors.join(' | ')}`).toEqual([])
})

test('toolbar-input：IME 组合态 Enter 不提交 change，compositionend 后正常提交', async ({ page }) => {
  const errors = await gotoFixture(page, {
    body: `<oas-toolbar><oas-toolbar-input id="ti" value="筛选词"></oas-toolbar-input></oas-toolbar>`,
    waitFor: ['oas-toolbar', 'oas-toolbar-input'],
  })
  await page.locator('#ti [part="input"]').focus()
  const r = await page.evaluate(() => {
    const el = document.querySelector('#ti')!
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('input')!
    const changes: unknown[] = []
    el.addEventListener('oas-change', (e) => changes.push((e as CustomEvent).detail))
    input.dispatchEvent(new Event('compositionstart', { bubbles: true }))
    const ev1 = new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true })
    input.dispatchEvent(ev1)
    const ev229 = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    Object.defineProperty(ev229, 'keyCode', { value: 229 })
    input.dispatchEvent(ev229)
    input.dispatchEvent(new Event('compositionend', { bubbles: true }))
    const evNormal = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    input.dispatchEvent(evNormal)
    return {
      preventedDuring: ev1.defaultPrevented || ev229.defaultPrevented,
      preventedNormal: evNormal.defaultPrevented,
      changes,
    }
  })
  expect(r.preventedDuring).toBe(false)
  expect(r.preventedNormal).toBe(true)
  expect(r.changes).toEqual([{ value: '筛选词' }])
  expect(errors, `console/pageerror 零告警：${errors.join(' | ')}`).toEqual([])
})

test('gantt：行内重命名 IME 组合态 Enter 不提交改名，compositionend 后正常提交', async ({ page }) => {
  const errors = await gotoFixture(page, {
    body: `<oas-gantt id="g" tasks='[{"id":"t1","name":"任务一","start":"2026-03-02","end":"2026-03-06"}]'></oas-gantt>`,
    waitFor: ['oas-gantt'],
  })
  await page.waitForFunction(
    () => document.querySelector('#g')?.shadowRoot?.querySelector('.row-name[data-key="t1"] .name') != null,
    null,
    { timeout: 5000 },
  )
  await page.evaluate(() => {
    const name = document.querySelector('#g')!.shadowRoot!.querySelector<HTMLElement>('.row-name[data-key="t1"] .name')!
    name.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, composed: true }))
  })
  await page.waitForFunction(
    () => document.querySelector('#g')?.shadowRoot?.querySelector('.rename-input') != null,
    null,
    {
      timeout: 5000,
    },
  )
  const r = await page.evaluate(async () => {
    const el = document.querySelector('#g') as HTMLElement & { tasks: Array<{ id: string; name: string }> }
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('.rename-input')!
    let changed = 0
    el.addEventListener('oas-tasks-change', () => changed++)
    input.value = '中文任务'
    input.dispatchEvent(new Event('compositionstart', { bubbles: true }))
    const ev1 = new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true })
    input.dispatchEvent(ev1)
    const ev229 = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    Object.defineProperty(ev229, 'keyCode', { value: 229 })
    input.dispatchEvent(ev229)
    const editingDuring = el.shadowRoot!.querySelector('.rename-input') != null
    const nameDuring = el.tasks[0]!.name
    input.dispatchEvent(new Event('compositionend', { bubbles: true }))
    const evNormal = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    input.dispatchEvent(evNormal)
    await Promise.resolve()
    return {
      preventedDuring: ev1.defaultPrevented || ev229.defaultPrevented,
      preventedNormal: evNormal.defaultPrevented,
      editingDuring,
      nameDuring,
      nameAfter: el.tasks[0]!.name,
      changed,
    }
  })
  expect(r.preventedDuring).toBe(false)
  expect(r.editingDuring, '组合态 Enter 不退出重命名').toBe(true)
  expect(r.nameDuring).toBe('任务一')
  expect(r.changed).toBe(1)
  expect(r.preventedNormal).toBe(true)
  expect(r.nameAfter).toBe('中文任务')
  expect(errors, `console/pageerror 零告警：${errors.join(' | ')}`).toEqual([])
})

test('tree：节点重命名 IME 组合态 Enter 不提交，compositionend 后正常提交', async ({ page }) => {
  const errors = await gotoFixture(page, {
    body: `<oas-tree id="tr" can-rename data='[{"key":"a","label":"节点A"}]'></oas-tree>`,
    waitFor: ['oas-tree'],
  })
  await page.waitForFunction(() => document.querySelector('#tr')?.shadowRoot?.querySelector('.label') != null, null, {
    timeout: 5000,
  })
  await page.evaluate(() => {
    const root = document.querySelector('#tr')!.shadowRoot!
    // 首击选中会重建行 DOM，第二击须重新查询当前已连接的同 key 行 label
    root.querySelector<HTMLElement>('.label')!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    root.querySelector<HTMLElement>('.label')!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
  })
  await page.waitForFunction(
    () => document.querySelector('#tr')?.shadowRoot?.querySelector('.rename-input') != null,
    null,
    {
      timeout: 5000,
    },
  )
  const r = await page.evaluate(() => {
    const el = document.querySelector('#tr')!
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('.rename-input')!
    const details: unknown[] = []
    el.addEventListener('oas-node-rename', (e) => details.push((e as CustomEvent).detail))
    input.value = '中文节点'
    input.dispatchEvent(new Event('compositionstart', { bubbles: true }))
    const ev1 = new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true })
    input.dispatchEvent(ev1)
    const ev229 = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    Object.defineProperty(ev229, 'keyCode', { value: 229 })
    input.dispatchEvent(ev229)
    const editingDuring = el.shadowRoot!.querySelector('.rename-input') != null
    input.dispatchEvent(new Event('compositionend', { bubbles: true }))
    const evNormal = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    input.dispatchEvent(evNormal)
    return {
      preventedDuring: ev1.defaultPrevented || ev229.defaultPrevented,
      preventedNormal: evNormal.defaultPrevented,
      editingDuring,
      editingAfter: el.shadowRoot!.querySelector('.rename-input') != null,
      details,
    }
  })
  expect(r.preventedDuring).toBe(false)
  expect(r.editingDuring).toBe(true)
  expect(r.preventedNormal).toBe(true)
  expect(r.editingAfter).toBe(false)
  expect(r.details).toEqual([{ key: 'a', label: '中文节点', oldLabel: '节点A' }])
  expect(errors, `console/pageerror 零告警：${errors.join(' | ')}`).toEqual([])
})

test('tabs：页签重命名 IME 组合态 Enter 不提交，compositionend 后正常提交', async ({ page }) => {
  const errors = await gotoFixture(page, {
    body: `<oas-tabs id="tabs"><oas-tab-panel label="文档一" value="a" editable><p>内容</p></oas-tab-panel></oas-tabs>`,
    waitFor: ['oas-tabs', 'oas-tab-panel'],
  })
  await page.waitForFunction(
    () => document.querySelector('#tabs')?.shadowRoot?.querySelector('[role="tab"][data-value="a"]') != null,
    null,
    { timeout: 5000 },
  )
  await page.evaluate(() => {
    const tab = document.querySelector('#tabs')!.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="a"]')!
    tab.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
  })
  await page.waitForFunction(
    () => document.querySelector('#tabs')?.shadowRoot?.querySelector('.tab-rename-input') != null,
    null,
    { timeout: 5000 },
  )
  const r = await page.evaluate(async () => {
    const el = document.querySelector('#tabs')!
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('.tab-rename-input')!
    const details: unknown[] = []
    el.addEventListener('oas-rename', (e) => details.push((e as CustomEvent).detail))
    input.value = '中文页签'
    input.dispatchEvent(new Event('compositionstart', { bubbles: true }))
    const ev1 = new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true })
    input.dispatchEvent(ev1)
    const ev229 = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    Object.defineProperty(ev229, 'keyCode', { value: 229 })
    input.dispatchEvent(ev229)
    const editingDuring = el.shadowRoot!.querySelector('.tab-rename-input') != null
    input.dispatchEvent(new Event('compositionend', { bubbles: true }))
    const evNormal = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    input.dispatchEvent(evNormal)
    await Promise.resolve()
    return {
      preventedDuring: ev1.defaultPrevented || ev229.defaultPrevented,
      preventedNormal: evNormal.defaultPrevented,
      editingDuring,
      details,
    }
  })
  expect(r.preventedDuring).toBe(false)
  expect(r.editingDuring).toBe(true)
  expect(r.preventedNormal).toBe(true)
  expect(r.details).toEqual([{ value: 'a', label: '中文页签' }])
  expect(errors, `console/pageerror 零告警：${errors.join(' | ')}`).toEqual([])
})

test('titlebar：文档标题 IME 组合态 Enter 不提交，compositionend 后正常提交', async ({ page }) => {
  const errors = await gotoFixture(page, {
    body: `<oas-titlebar id="tb" title="旧标题" editable></oas-titlebar>`,
    waitFor: ['oas-titlebar'],
  })
  await page.locator('#tb [part="doc-title"]').focus()
  const r = await page.evaluate(() => {
    const el = document.querySelector('#tb')!
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="doc-title"]')!
    const events: unknown[] = []
    el.addEventListener('oas-title-change', (e) => events.push((e as CustomEvent).detail))
    input.value = '中文标题'
    input.dispatchEvent(new Event('compositionstart', { bubbles: true }))
    const ev1 = new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true })
    input.dispatchEvent(ev1)
    const ev229 = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    Object.defineProperty(ev229, 'keyCode', { value: 229 })
    input.dispatchEvent(ev229)
    const safariEv = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    input.dispatchEvent(safariEv)
    const valueDuring = input.value
    input.dispatchEvent(new Event('compositionend', { bubbles: true }))
    const evNormal = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    input.dispatchEvent(evNormal)
    return {
      preventedDuring: ev1.defaultPrevented || ev229.defaultPrevented || safariEv.defaultPrevented,
      preventedNormal: evNormal.defaultPrevented,
      valueDuring,
      events,
    }
  })
  expect(r.preventedDuring).toBe(false)
  expect(r.valueDuring, '组合态标题文本保留').toBe('中文标题')
  expect(r.preventedNormal).toBe(true)
  expect(r.events).toEqual([{ title: '中文标题' }])
  expect(errors, `console/pageerror 零告警：${errors.join(' | ')}`).toEqual([])
})

test('pagination：跳页输入 IME 组合态 Enter 不跳页不清空，compositionend 后正常跳页', async ({ page }) => {
  const errors = await gotoFixture(page, {
    body: `<oas-pagination id="pg" show-jumper current="1" total="100"></oas-pagination>`,
    waitFor: ['oas-pagination'],
  })
  await page.locator('#pg [part="jumper"] input').focus()
  const r = await page.evaluate(() => {
    const el = document.querySelector('#pg')!
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="jumper"] input')!
    const changes: unknown[] = []
    el.addEventListener('oas-change', (e) => changes.push((e as CustomEvent).detail))
    input.value = '3'
    input.dispatchEvent(new Event('compositionstart', { bubbles: true }))
    const ev1 = new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true })
    input.dispatchEvent(ev1)
    const ev229 = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    Object.defineProperty(ev229, 'keyCode', { value: 229 })
    input.dispatchEvent(ev229)
    const pageDuring = el.getAttribute('current')
    const valueDuring = input.value
    input.dispatchEvent(new Event('compositionend', { bubbles: true }))
    const evNormal = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    input.dispatchEvent(evNormal)
    return {
      preventedDuring: ev1.defaultPrevented || ev229.defaultPrevented,
      pageDuring,
      valueDuring,
      pageAfter: el.getAttribute('current'),
      changes,
    }
  })
  expect(r.preventedDuring).toBe(false)
  expect(r.pageDuring).toBe('1')
  expect(r.valueDuring, '组合态 Enter 不清空跳页输入框').toBe('3')
  expect(r.pageAfter).toBe('3')
  expect(r.changes).toEqual([{ page: 3, pageSize: 10 }])
  expect(errors, `console/pageerror 零告警：${errors.join(' | ')}`).toEqual([])
})
