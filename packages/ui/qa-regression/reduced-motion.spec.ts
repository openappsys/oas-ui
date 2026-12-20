// prefers-reduced-motion 回归（14 个含 @keyframes 动画的组件）：
// 1. reduce 下：动画元素 computed animationName 全部为 none（无限旋转/流光/脉冲一律停用，
//    不用近零时长——高频 strobing 违反 WCAG 2.3.1；switch 滑块位移过渡降为近即时）
// 2. 降级不产生隐形态：骨架/进度条/转圈占位静态可见（非 display:none、非零尺寸）
// 3. 对照 no-preference：重新加载页面后动画名真实恢复（防恒真、防把基础样式改坏）
// 4. 交互期 console/pageerror 零告警
// 通道：gotoFixture 直连各包 dist 的真实 ESM 产物（与文档站同一 watch 产物）。
// 注意：probe 是 page.evaluate 的求值字符串——只能写纯 JS，不得用 TS 语法（! 断言等）。
import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { gotoFixture } from './helpers'

interface ProbeEntry {
  /** computed animationName（伪元素探针同样取 animationName） */
  a: string
  /** computed display（伪元素探针传空串） */
  d: string
  w: number
  h: number
}

type ProbeResult = Record<string, ProbeEntry>

interface RmCase {
  id: string
  waitFor: string[]
  body: string
  /** 自包含箭头函数源码（纯 JS）：page.evaluate 求值，返回各探针动画名/可见性 */
  probe: string
  /** no-preference 下各探针应恢复的动画名 */
  expected: Record<string, string>
  /** reduce 下须静态可见（display 非 none 且非零尺寸）的探针键 */
  visible: string[]
}

const MISSING: ProbeEntry = { a: 'MISSING', d: '', w: 0, h: 0 }

const CASES: RmCase[] = [
  {
    id: 'link',
    waitFor: ['oas-link'],
    body: '<oas-link href="#" loading>加载中</oas-link>',
    probe: `(async () => {
      await new Promise((r) => setTimeout(r, 60))
      const svg = document.querySelector('oas-link')?.shadowRoot?.querySelector('.icon.spinning svg')
      if (!svg) return { spin: ${JSON.stringify(MISSING)} }
      const cs = getComputedStyle(svg)
      const r = svg.getBoundingClientRect()
      return { spin: { a: cs.animationName, d: cs.display, w: r.width, h: r.height } }
    })()`,
    expected: { spin: 'oas-link-spin' },
    visible: ['spin'],
  },
  {
    id: 'list',
    waitFor: ['oas-list'],
    body: '<oas-list loading></oas-list>',
    probe: `(async () => {
      await new Promise((r) => setTimeout(r, 60))
      const line = document.querySelector('oas-list')?.shadowRoot?.querySelector('.sk-line')
      if (!line) return { sk: ${JSON.stringify(MISSING)} }
      const cs = getComputedStyle(line)
      const r = line.getBoundingClientRect()
      return { sk: { a: cs.animationName, d: cs.display, w: r.width, h: r.height } }
    })()`,
    expected: { sk: 'oas-list-shimmer' },
    visible: ['sk'],
  },
  {
    id: 'qrcode',
    waitFor: ['oas-qrcode'],
    body: '<oas-qrcode value="https://example.com/pay?ticket=abc123" status="loading"></oas-qrcode>',
    probe: `(async () => {
      await new Promise((r) => setTimeout(r, 60))
      const spinner = document.querySelector('oas-qrcode')?.shadowRoot?.querySelector('.spinner')
      if (!spinner) return { spin: ${JSON.stringify(MISSING)} }
      const cs = getComputedStyle(spinner)
      const r = spinner.getBoundingClientRect()
      return { spin: { a: cs.animationName, d: cs.display, w: r.width, h: r.height } }
    })()`,
    expected: { spin: 'oas-qrcode-spin' },
    visible: ['spin'],
  },
  {
    id: 'timeline',
    waitFor: ['oas-timeline-item'],
    body: '<oas-timeline-item pending>进行中</oas-timeline-item><oas-timeline-item loading>加载中</oas-timeline-item>',
    probe: `(async () => {
      await new Promise((r) => setTimeout(r, 60))
      const read = (host) => {
        const dot = host?.shadowRoot?.querySelector('.dot')
        if (!dot) return ${JSON.stringify(MISSING)}
        const cs = getComputedStyle(dot)
        const r = dot.getBoundingClientRect()
        return { a: cs.animationName, d: cs.display, w: r.width, h: r.height }
      }
      return {
        pulse: read(document.querySelector('oas-timeline-item[pending]')),
        spin: read(document.querySelector('oas-timeline-item[loading]')),
      }
    })()`,
    expected: { pulse: 'oas-timeline-pulse', spin: 'oas-timeline-spin' },
    visible: ['pulse', 'spin'],
  },
  {
    id: 'notification',
    waitFor: ['oas-notification'],
    body: '<oas-notification type="loading" title="加载中" show-progress duration="60000"></oas-notification>',
    probe: `(async () => {
      await new Promise((r) => setTimeout(r, 60))
      const root = document.querySelector('oas-notification')?.shadowRoot
      const spinner = root?.querySelector('.spinner')
      const fill = root?.querySelector('.progress-fill')
      if (!spinner || !fill) return { spin: ${JSON.stringify(MISSING)}, fill: ${JSON.stringify(MISSING)} }
      const scs = getComputedStyle(spinner)
      const fcs = getComputedStyle(fill)
      const sr = spinner.getBoundingClientRect()
      const fr = fill.getBoundingClientRect()
      return {
        spin: { a: scs.animationName, d: scs.display, w: sr.width, h: sr.height },
        fill: { a: fcs.animationName, d: fcs.display, w: fr.width, h: fr.height },
      }
    })()`,
    expected: { spin: 'oas-notification-spin', fill: 'oas-notification-progress' },
    visible: ['spin', 'fill'],
  },
  {
    id: 'progress',
    waitFor: ['oas-progress'],
    body: [
      '<oas-progress id="p-ind" indeterminate></oas-progress>',
      '<oas-progress id="p-indv" vertical indeterminate></oas-progress>',
      '<oas-progress id="p-stripe" striped-flow percent="60"></oas-progress>',
      '<oas-progress id="p-circle" type="circle" indeterminate></oas-progress>',
      '<oas-progress id="p-dash" type="dashboard" indeterminate></oas-progress>',
    ].join(''),
    probe: `(async () => {
      await new Promise((r) => setTimeout(r, 60))
      const q = (id, sel) => {
        const el = document.querySelector(id)?.shadowRoot?.querySelector(sel)
        if (!el) return ${JSON.stringify(MISSING)}
        const cs = getComputedStyle(el)
        const r = el.getBoundingClientRect()
        return { a: cs.animationName, d: cs.display, w: r.width, h: r.height }
      }
      return {
        ind: q('#p-ind', '.bar'),
        indv: q('#p-indv', '.bar'),
        stripe: q('#p-stripe', '.bar'),
        circle: q('#p-circle', '.bar-circle'),
        dash: q('#p-dash', '.bar-circle'),
      }
    })()`,
    expected: {
      ind: 'oas-progress-indeterminate',
      indv: 'oas-progress-indeterminate-v',
      stripe: 'oas-progress-stripe-flow',
      circle: 'oas-progress-spin-circle',
      dash: 'oas-progress-spin-dashboard',
    },
    // 圆环是 SVG stroke 弧段（静态弧可读由 dasharray 保证），几何可见性只对线形态断言
    visible: ['ind', 'stripe'],
  },
  {
    id: 'skeleton-item',
    waitFor: ['oas-skeleton-item'],
    body: '<oas-skeleton-item effect="sheen"></oas-skeleton-item><oas-skeleton-item effect="pulse"></oas-skeleton-item>',
    probe: `(async () => {
      await new Promise((r) => setTimeout(r, 60))
      const read = (host) => {
        const el = host?.shadowRoot?.querySelector('[part="indicator"]')
        if (!el) return ${JSON.stringify(MISSING)}
        const cs = getComputedStyle(el)
        const r = el.getBoundingClientRect()
        return { a: cs.animationName, d: cs.display, w: r.width, h: r.height }
      }
      const items = document.querySelectorAll('oas-skeleton-item')
      return { sheen: read(items[0]), pulse: read(items[1]) }
    })()`,
    expected: { sheen: 'oas-skeleton-item-shimmer', pulse: 'oas-skeleton-item-pulse' },
    visible: ['sheen', 'pulse'],
  },
  {
    id: 'skeleton',
    waitFor: ['oas-skeleton'],
    body: '<oas-skeleton effect="sheen" avatar title rows="2"></oas-skeleton><oas-skeleton effect="pulse" avatar title rows="2"></oas-skeleton>',
    probe: `(async () => {
      await new Promise((r) => setTimeout(r, 60))
      const read = (host) => {
        const el = host?.shadowRoot?.querySelector('[part="title"]')
        if (!el) return ${JSON.stringify(MISSING)}
        const cs = getComputedStyle(el)
        const r = el.getBoundingClientRect()
        return { a: cs.animationName, d: cs.display, w: r.width, h: r.height }
      }
      const els = document.querySelectorAll('oas-skeleton')
      return { sheen: read(els[0]), pulse: read(els[1]) }
    })()`,
    expected: { sheen: 'oas-skeleton-shimmer', pulse: 'oas-skeleton-pulse' },
    visible: ['sheen', 'pulse'],
  },
  {
    id: 'pin-input',
    waitFor: ['oas-pin-input'],
    body: '<oas-pin-input length="4" loading></oas-pin-input>',
    probe: `(async () => {
      await new Promise((r) => setTimeout(r, 60))
      const spinner = document.querySelector('oas-pin-input')?.shadowRoot?.querySelector('.spinner')
      if (!spinner) return { spin: ${JSON.stringify(MISSING)} }
      // 动画在 ::after 伪元素上：取伪元素 animationName；宿主容器可见性由容器矩形表达
      const after = getComputedStyle(spinner, '::after')
      const r = spinner.getBoundingClientRect()
      return { spin: { a: after.animationName, d: r.width > 0 ? 'shown' : 'zero', w: r.width, h: r.height } }
    })()`,
    expected: { spin: 'oas-pin-input-spin' },
    visible: [],
  },
  {
    id: 'switch',
    waitFor: ['oas-switch'],
    body: '<oas-switch loading></oas-switch>',
    probe: `(async () => {
      await new Promise((r) => setTimeout(r, 60))
      const root = document.querySelector('oas-switch')?.shadowRoot
      const spinner = root?.querySelector('.spinner')
      const thumb = root?.querySelector('.thumb')
      if (!spinner || !thumb) return { spin: ${JSON.stringify(MISSING)}, thumbMs: ${JSON.stringify(MISSING)} }
      const scs = getComputedStyle(spinner)
      const sr = spinner.getBoundingClientRect()
      return {
        spin: { a: scs.animationName, d: scs.display, w: sr.width, h: sr.height },
        thumbMs: { a: getComputedStyle(thumb).transitionDuration, d: '', w: 0, h: 0 },
      }
    })()`,
    expected: { spin: 'oas-spin' },
    visible: ['spin'],
  },
  {
    id: 'tree-select',
    waitFor: ['oas-tree-select'],
    body: [
      '<oas-tree-select id="ts-load" loading></oas-tree-select>',
      '<oas-tree-select id="ts-lazy" lazy options=\'[{"label":"节点","value":"n1"}]\'></oas-tree-select>',
    ].join(''),
    probe: `(async () => {
      await new Promise((r) => setTimeout(r, 60))
      const panelSpin = document.querySelector('#ts-load')?.shadowRoot?.querySelector('.loading-spinner')
      if (!panelSpin) return { panelSpin: ${JSON.stringify(MISSING)}, nodeSpin: ${JSON.stringify(MISSING)} }
      const pcs = getComputedStyle(panelSpin)
      // 懒加载：开面板 → 点展开钮 → loadingSet 置位 → 展开位换成 spinner（宿主未回填，spinner 常驻）。
      // 注意：展开时 dropdown 经 overlay portal 移入 document 下 .oas-portal-tree-select——树行要从 portal 容器找
      const lazy = document.querySelector('#ts-lazy')
      const trigger = lazy?.shadowRoot?.querySelector('.trigger')
      if (!trigger) return { panelSpin: { a: pcs.animationName, d: pcs.display, w: 0, h: 0 }, nodeSpin: ${JSON.stringify(MISSING)} }
      trigger.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
      await new Promise((r) => setTimeout(r, 150))
      // portal 宿主自带 open shadow：dropdown 面板在其 shadowRoot 内
      const portalRoot = document.querySelector('.oas-portal-tree-select')?.shadowRoot
      const diag =
        'open=' +
        String(lazy.open) +
        ' portal=' +
        String(!!portalRoot) +
        ' nodesShadow=' +
        String(lazy.shadowRoot.querySelectorAll('.node').length) +
        ' nodesPortal=' +
        String(portalRoot?.querySelectorAll('.node').length ?? -1)
      const findRow = (sel) => lazy.shadowRoot.querySelector(sel) || portalRoot?.querySelector(sel)
      const toggle = findRow('.toggle')
      if (toggle) {
        toggle.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
        await new Promise((r) => setTimeout(r, 150))
      }
      const nodeSpin = findRow('.toggle-spinner')
      if (!nodeSpin) return { panelSpin: { a: pcs.animationName, d: pcs.display, w: 0, h: 0 }, nodeSpin: { a: 'MISSING(' + diag + ')', d: '', w: 0, h: 0 } }
      const ncs = getComputedStyle(nodeSpin, '::before')
      return {
        panelSpin: { a: pcs.animationName, d: pcs.display, w: 0, h: 0 },
        nodeSpin: { a: ncs.animationName, d: '', w: 0, h: 0 },
      }
    })()`,
    expected: { panelSpin: 'oas-tree-select-spin', nodeSpin: 'oas-tree-select-spin' },
    visible: [],
  },
  {
    id: 'menu',
    waitFor: ['oas-menu'],
    body: '<oas-menu items=\'[{"label":"加载中","value":"pending","loading":true}]\'></oas-menu>',
    probe: `(async () => {
      await new Promise((r) => setTimeout(r, 60))
      const spin = document.querySelector('oas-menu')?.shadowRoot?.querySelector('.spin')
      if (!spin) return { spin: ${JSON.stringify(MISSING)} }
      const cs = getComputedStyle(spin)
      const r = spin.getBoundingClientRect()
      return { spin: { a: cs.animationName, d: cs.display, w: r.width, h: r.height } }
    })()`,
    expected: { spin: 'oas-spin' },
    visible: ['spin'],
  },
  {
    id: 'steps',
    waitFor: ['oas-steps'],
    body: '<oas-steps steps=\'[{"title":"第一步","loading":true}]\'></oas-steps>',
    probe: `(async () => {
      await new Promise((r) => setTimeout(r, 60))
      const spinner = document.querySelector('oas-steps')?.shadowRoot?.querySelector('.icon .spinner')
      if (!spinner) return { spin: ${JSON.stringify(MISSING)} }
      const cs = getComputedStyle(spinner)
      const r = spinner.getBoundingClientRect()
      return { spin: { a: cs.animationName, d: cs.display, w: r.width, h: r.height } }
    })()`,
    expected: { spin: 'oas-steps-spin' },
    visible: ['spin'],
  },
  {
    id: 'tabs',
    waitFor: ['oas-tabs'],
    body: '<oas-tabs animated><oas-tab-panel label="甲" value="a"><p>内容甲</p></oas-tab-panel><oas-tab-panel label="乙" value="b"><p>内容乙</p></oas-tab-panel></oas-tabs>',
    probe: `(async () => {
      await new Promise((r) => setTimeout(r, 60))
      const panel = document.querySelector('oas-tab-panel')
      if (!panel) return { fade: ${JSON.stringify(MISSING)} }
      const cs = getComputedStyle(panel)
      const r = panel.getBoundingClientRect()
      return { fade: { a: cs.animationName, d: cs.display, w: r.width, h: r.height } }
    })()`,
    expected: { fade: 'oas-tabs-fade-in' },
    visible: ['fade'],
  },
]

async function runUnder(page: Page, motion: 'reduce' | 'no-preference', testCase: RmCase): Promise<ProbeResult> {
  await page.emulateMedia({ reducedMotion: motion })
  const errors = await gotoFixture(page, { body: testCase.body, waitFor: testCase.waitFor })
  expect(errors, `console/pageerror 零告警（${motion}）：${errors.join(' | ')}`).toEqual([])
  const result = (await page.evaluate(testCase.probe)) as ProbeResult
  return result
}

for (const testCase of CASES) {
  test(`reduced-motion 降级：${testCase.id}（reduce 停用 / 静态可见 / no-preference 恢复）`, async ({ page }) => {
    const reduced = await runUnder(page, 'reduce', testCase)
    for (const [key] of Object.entries(testCase.expected)) {
      const entry = reduced[key]
      expect(entry, `${testCase.id}.${key} 探针应返回数据`).toBeDefined()
      expect(entry!.a, `${testCase.id}.${key} 探针元素应存在`).not.toBe('MISSING')
      expect(entry!.a, `${testCase.id}.${key} reduce 下 animationName 应为 none`).toBe('none')
    }
    // 降级不产生隐形态：静态形态可见（骨架/进度条/转圈占位）
    for (const key of testCase.visible) {
      const entry = reduced[key]!
      expect(entry.d, `${testCase.id}.${key} reduce 下不应 display:none`).not.toBe('none')
      expect(entry.w, `${testCase.id}.${key} reduce 下应静态可见（宽>0）`).toBeGreaterThanOrEqual(1)
      expect(entry.h, `${testCase.id}.${key} reduce 下应静态可见（高>0）`).toBeGreaterThanOrEqual(1)
    }
    // switch 滑块位移过渡近即时（状态即达，无滑动动画）
    if (testCase.id === 'switch') {
      const seconds = Number.parseFloat(reduced.thumbMs!.a)
      expect(
        seconds,
        `switch .thumb reduce 下 transition-duration 应近即时，实际 ${reduced.thumbMs!.a}`,
      ).toBeLessThanOrEqual(0.05)
    }

    const normal = await runUnder(page, 'no-preference', testCase)
    for (const [key, expectedName] of Object.entries(testCase.expected)) {
      expect(normal[key]!.a, `${testCase.id}.${key} no-preference 下动画应恢复为 ${expectedName}`).toBe(expectedName)
    }
    // switch no-preference 下过渡为真实时长（防把基础样式改坏）
    if (testCase.id === 'switch') {
      const seconds = Number.parseFloat(normal.thumbMs!.a)
      expect(seconds, `switch .thumb no-preference 下应保留基础过渡，实际 ${normal.thumbMs!.a}`).toBeGreaterThan(0.05)
    }
  })
}
