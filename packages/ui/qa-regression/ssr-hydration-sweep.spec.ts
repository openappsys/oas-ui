// 常驻回归：SSR 白名单全量 DSD 快照 → 真实浏览器升级水合对拍（178 组件穷尽）。
//
// 固化目标（防三类静默缺陷复发）：
//   1. 水合重复创建：hydrate() 未收养 SSR 既有节点时 update() 再建一套——
//      shadow 内可聚焦控件数翻倍（oas-slider 旧实现 1→2 在此必红）；
//   2. 可见文本漂移：升级后 SSR 直出的可见文本被改写（快照与首渲不一致）；
//   3. 升级报错：组件在 DSD 升级路径抛异常 / 吐 console error/warning。
//
// 机制：Node 测试侧用 @oas-ui/ssr 的 renderToString 预渲染全部白名单 DSD 页面（page.route
// 直出），浏览器侧 DSD 原生解析后、组件产物执行前记录「升级前」基线（未注册 + shadow 已在），
// 随后经 importmap 直连各包 dist ESM 真实产物触发全量注册升级，等 4 rAF + 200ms 后对账。
//
// 为什么不用 dist/cdn.js：它是独立全量构建产物、不在 dev watch 覆盖范围，直连会把陈旧代码
// 送进浏览器（假失败）——改用 page.route 把 /__qa_{ui,core,i18n,icons}__/* 映射到各包 dist/
// 真实 ESM 文件，页面 importmap 配好 @oas-ui/* 前缀映射后再 import 全量入口。
//
// 样本属性主体与 packages/ssr/src/whitelist-determinism.test.ts 的 SAMPLE_ATTRS 保持一致
// （该文件未导出、本批禁止改动它）——更新一侧时必须同步另一侧，避免双份样本漂移。
// 唯一单侧例外：oas-schema-form 仅本文件补最小合法 schema——空 schema 会按既定 devWarn
// 口径告警，本文件的「console 零告警」断言因此需要合法 schema，而 determinism 测试不收
// console，无需该条。
//
// 注意：renderToString 必须从 `../../ssr/src/index.js` 导入（与 slider.spec.ts 同一解析
// 路径、同一模块实例）——ssr 的 shim 安装的是 globalThis 全局（HTMLElement/customElements/
// window），同一 worker 里出现 src/dist 两份实例时共享全局、并发渲染互踩（实测快照残缺
// 成只剩指纹 meta）。组合运行 sweep + slider.spec.ts 时必须单实例。

import { test, expect } from '@playwright/test'
import { existsSync, statSync } from 'node:fs'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { captureConsole, expectConsoleClean } from './helpers'
import { renderToString, WHITELIST } from '../../ssr/src/index.js'

type Tag = (typeof WHITELIST)[number]

/** 最小样本属性（与 whitelist-determinism.test.ts 同源同步维护） */
const SAMPLE_ATTRS: Partial<Record<Tag, Record<string, string>>> = {
  'oas-picker': { columns: '[{"items":[{"label":"a"},{"label":"b"}]}]' },
  'oas-index-bar': { sections: '[{"title":"A","items":[{"label":"a1"}]}]' },
  'oas-chart': { data: '{"labels":["一","二"],"series":[{"name":"s","data":[1,2]}]}' },
  'oas-tabs': { active: 'a' },
  'oas-stepper': { steps: '[{"title":"一"}]', current: '0' },
  'oas-menu': { items: '[{"label":"首页"}]' },
  'oas-command': { items: '[{"label":"复制"}]' },
  'oas-select': { items: '[{"label":"甲","value":"1"}]' },
  'oas-combobox': { items: '[{"label":"甲","value":"1"}]' },
  'oas-auto-complete': { items: '[{"label":"甲","value":"1"}]' },
  'oas-mentions': { items: '[{"label":"甲","value":"1"}]' },
  'oas-tree-select': { items: '[{"label":"甲","value":"1"}]' },
  'oas-table': { columns: '[{"title":"列","key":"c"}]', data: '[{"c":"v"}]' },
  'oas-radio-group': { options: '[{"label":"甲","value":"1"}]' },
  'oas-segmented': { options: '[{"label":"甲","value":"1"}]' },
  'oas-checkbox-group': { options: '[{"label":"甲","value":"1"}]' },
  'oas-switch': { 'checked-text': '开' },
  'oas-checkbox': { value: 'v' },
  'oas-radio': { value: 'v', name: 'g' },
  'oas-navigation-menu': {
    items:
      '[{"label":"产品","value":"products","children":[{"label":"组件","value":"components","href":"/c"}]},{"label":"定价","value":"pricing","href":"/p"}]',
    'keep-mounted': '',
  },
  'oas-popover': { title: 'T', content: 'C' },
  'oas-tooltip': { content: 'TIP' },
  'oas-popconfirm': { title: '确认？' },
  'oas-floating-panel': { open: '', 'panel-title': 'P', rect: '0,0,300,200' },
  // 空 schema 会按既定 devWarn 口径告警（registry/编译器 onWarn）——补最小合法 schema
  // 保证「console 零告警」断言对全部组件严格成立
  'oas-schema-form': {
    schema: '{"type":"object","properties":{"name":{"type":"string","title":"姓名"}}}',
  },
}

/** 需要与 SSR 渲染窗宽对齐的宽容器组件（响应式测量型：容器过窄会改写可见文本/结构） */
const WIDE_CASE_TAGS = new Set<Tag>(['oas-gantt', 'oas-menubar'])

const here = import.meta.dirname
const DIST_DIRS: Record<string, string> = {
  __qa_ui__: join(here, '..', 'dist'),
  __qa_core__: join(here, '..', '..', 'core', 'dist'),
  __qa_i18n__: join(here, '..', '..', 'i18n', 'dist'),
  __qa_icons__: join(here, '..', '..', 'icons', 'dist'),
}

/** 页面 importmap：@oas-ui/* 前缀 → 各包 dist ESM 直连路径（含子路径引用，如 core/locale-tag） */
const IMPORTMAP_JSON = JSON.stringify({
  imports: {
    '@oas-ui/ui': '/__qa_ui__/index.js',
    '@oas-ui/ui/': '/__qa_ui__/',
    '@oas-ui/core': '/__qa_core__/index.js',
    '@oas-ui/core/': '/__qa_core__/',
    '@oas-ui/i18n': '/__qa_i18n__/index.js',
    '@oas-ui/i18n/': '/__qa_i18n__/',
    '@oas-ui/icons': '/__qa_icons__/index.js',
    '@oas-ui/icons/': '/__qa_icons__/',
  },
})

/**
 * 升级前探针（页面首个 module script，先于组件产物执行）：记录每个 .case 内宿主的
 * 未注册基线——customElements 未注册、DSD shadow 已解析、可聚焦控件数、剔除
 * STYLE/SCRIPT/META 后的 shadow 文本（空白归一）、宿主属性列表。
 *
 * 关键：超大 DSD 文档（178 组件 × 全量快照）下，deferred module 执行时点与
 * 「shadow root 内容 attach 完成」不是同一时刻——实测 shadow root 先创建、<style>
 * 先入，结构节点随后分块 attach（组合负载下必复现）。因此 probe 必须先轮询等待
 * 全部 shadow 内容稳定再记录基线；ESM 求值按文档序串行，loader/upgrade 仍在本
 * 探针完成之后，时序保证不破。
 */
const PROBE_SCRIPT = `
window.__oasSweep = (() => {
  const FOCUSABLE = 'a[href],button,input,select,textarea,[tabindex]'
  function focusables(root) {
    if (!root) return 0
    let n = 0
    for (const el of root.querySelectorAll(FOCUSABLE)) {
      if (el.closest('[hidden]')) continue
      if (el.closest('[aria-hidden="true"]')) continue
      if (el.getAttribute('tabindex') === '-1') continue
      n++
    }
    return n
  }
  function shadowText(root) {
    if (!root) return ''
    const walker = document.createTreeWalker(root, 4 /* SHOW_TEXT */, {
      acceptNode(n) {
        const p = n.parentElement && n.parentElement.closest('style,script,meta')
        return p ? 2 /* REJECT */ : 1 /* ACCEPT */
      },
    })
    let out = ''
    while (walker.nextNode()) out += walker.currentNode.textContent
    return out.replace(/\\s+/g, ' ').trim()
  }
  function snapshot(el) {
    const root = el.shadowRoot
    return {
      registered: customElements.get(el.tagName.toLowerCase()) != null,
      ctor: el.constructor.name,
      hasShadow: root != null,
      focus: focusables(root),
      text: shadowText(root),
      attrs: Array.from(el.attributes).map((a) => a.name + '=' + a.value),
      probeChildren: root ? root.children.length : -1,
      htmlHead: root ? root.innerHTML.slice(0, 240) : null,
    }
  }
  // 等待全部 DSD shadow 内容 attach 完成：Σ(shadowRoot.children.length) 连续 3 次
  // 轮询（间隔 50ms）相等且 > 0 即视为稳定（解析器按帧分块 attach，逐块 +1）
  async function waitDsdStable() {
    const cases = () => Array.from(document.querySelectorAll('.case'))
    let prev = -1
    let stable = 0
    for (let i = 0; i < 400; i++) {
      const total = cases().reduce((s, c) => {
        const el = c.firstElementChild
        return s + (el && el.shadowRoot ? el.shadowRoot.children.length : 0)
      }, 0)
      if (total === prev && total > 0) {
        stable++
        if (stable >= 3) return true
      } else {
        stable = 0
      }
      prev = total
      await new Promise((r) => setTimeout(r, 50))
    }
    return false
  }
  let preStable = null
  let preResolve
  const ready = new Promise((r) => (preResolve = r))
  const pre = new Map()
  async function collectPre() {
    try {
      preStable = await waitDsdStable()
    } finally {
      preResolve(preStable)
    }
    if (!preStable) return
    for (const c of document.querySelectorAll('.case')) {
      const el = c.firstElementChild
      if (el) pre.set(c.getAttribute('data-tag'), snapshot(el))
    }
  }
  void collectPre()
  async function collectPost() {
    await ready
    for (let i = 0; i < 4; i++) await new Promise((r) => requestAnimationFrame(r))
    await new Promise((r) => setTimeout(r, 200))
    const cases = []
    let backdropRemoved = null
    for (const c of document.querySelectorAll('.case')) {
      const tag = c.getAttribute('data-tag')
      const el = c.firstElementChild
      if (tag === 'oas-backdrop') {
        // 既定契约：无 open 属性的遮罩升级后自卸载（宿主从 DOM 移除、无孤儿宿主）；
        // pre 基线照常记录（前置有效性断言覆盖全部 178）
        const p = pre.get(tag)
        backdropRemoved = el == null && c.children.length === 0
        cases.push({
          tag,
          backdropRemoved,
          preRegistered: p ? p.registered : null,
          preHasShadow: p ? p.hasShadow : null,
          preCtor: p ? p.ctor : null,
        })
        continue
      }
      const post = snapshot(el)
      const p = pre.get(tag)
      cases.push({
        tag,
        preRegistered: p ? p.registered : null,
        preHasShadow: p ? p.hasShadow : null,
        preCtor: p ? p.ctor : null,
        preFocus: p ? p.focus : null,
        preText: p ? p.text : null,
        preAttrs: p ? p.attrs : null,
        preProbeChildren: p ? p.probeChildren : null,
        preHtmlHead: p ? p.htmlHead : null,
        postRegistered: post.registered,
        postCtor: post.ctor,
        postHasShadow: post.hasShadow,
        postFocus: post.focus,
        postText: post.text,
        postAttrs: post.attrs,
        postProbeChildren: post.probeChildren,
        postHtmlHead: post.htmlHead,
      })
    }
    return { cases, backdropRemoved, preStable }
  }
  return { collectPost, ready }
})()
`

/** 模块级构建对拍页面（每 worker 一次；178 tag × renderToString 为热渲染毫秒级） */
let sweepHtmlCache: string | null = null
async function sweepHtml(): Promise<string> {
  if (sweepHtmlCache) return sweepHtmlCache
  const cases: string[] = []
  for (const tag of WHITELIST) {
    const attrs = SAMPLE_ATTRS[tag] ?? {}
    const dsd = await renderToString(tag, attrs, '')
    const style = WIDE_CASE_TAGS.has(tag) ? ' style="width:1280px"' : ''
    cases.push(`<div class="case" data-tag="${tag}"${style}>${dsd}</div>`)
  }
  sweepHtmlCache =
    `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<style>html, body { margin: 0; padding: 0; }</style>` +
    `<script type="importmap">${IMPORTMAP_JSON}</script>` +
    `</head><body>${cases.join('')}` +
    `<script type="module">${PROBE_SCRIPT}</script>` +
    // TLA 门控：等探针完成 DSD 稳定等待 + 基线采集后，才 import 全量入口触发升级
    // （module 求值按文档序串行，但探针的异步采集不阻塞下一模块求值——必须显式 await）
    `<script type="module">` +
    `await window.__oasSweep.ready;` +
    `await import('/__qa_ui__/index.js');` +
    `window.__oasSweepReady = true</script>` +
    `</body></html>`
  return sweepHtmlCache
}

test('SSR 白名单全量 DSD 升级水合对拍：收养零翻倍 + 文本零漂移 + 零告警', async ({ page }) => {
  test.setTimeout(120_000)
  captureConsole(page)

  // 直连各包 dist 真实 ESM（禁走 dist/cdn.js：不在 watch 覆盖范围、会读到陈旧产物）。
  // 注意 playwright route 只支持 glob（不支持正则分组），逐前缀注册。
  const missingDist: string[] = []
  for (const prefix of Object.keys(DIST_DIRS)) {
    const root = resolve(DIST_DIRS[prefix]!)
    await page.route(`**/${prefix}/**`, (route) => {
      const url = new URL(route.request().url())
      const rel = decodeURIComponent(url.pathname.split(`/${prefix}/`)[1] ?? '')
      // 产物子路径既有 .js 也有无扩展名裸导入（importmap 前缀映射不补扩展名，
      // 如 @oas-ui/i18n/registry → /__qa_i18n__/registry）：无扩展名时自动补 .js 解析。
      // 候选须同时过「根目录包含性 + 普通文件」两道防护：穿越路径（.. 段）不得逃出 dist 根，
      // 目录名碰撞（如 core/dist/icons 是目录）不得当文件 fulfill——目录路径会让
      // route.fulfill 抛错、整页模块图炸掉（对齐 modal-drawer-keyboard.spec 的加固写法）。
      const filePath = [rel, rel === '' ? '' : `${rel}.js`]
        .map((r) => join(root, r))
        .find((p) => {
          const relToRoot = relative(root, p)
          return (
            relToRoot !== '' &&
            !relToRoot.startsWith('..') &&
            !isAbsolute(relToRoot) &&
            existsSync(p) &&
            statSync(p).isFile()
          )
        })
      if (!filePath) {
        missingDist.push(`${prefix}/${rel}`)
        return route.fulfill({ status: 404, contentType: 'text/plain', body: `missing dist file: ${prefix}/${rel}` })
      }
      return route.fulfill({ path: filePath, contentType: 'text/javascript; charset=utf-8' })
    })
  }
  const html = await sweepHtml()
  await page.route('**/__oas_sweep__', (route) =>
    route.fulfill({ contentType: 'text/html; charset=utf-8', body: html }),
  )
  await page.goto('/__oas_sweep__', { waitUntil: 'domcontentloaded' })
  try {
    await page.waitForFunction(
      () => (window as unknown as { __oasSweepReady?: boolean }).__oasSweepReady === true,
      null,
      { timeout: 60_000 },
    )
  } catch (e) {
    // 失败现场：dump 产物加载期的 console/pageerror 与 404 明细（importmap 未命中一目了然）
    const entries = (page as unknown as { __oasConsole: string[] }).__oasConsole
    throw new Error(
      `组件产物加载未完成（importmap/路由/模块图诊断）\n404 明细：${[...new Set(missingDist)].slice(0, 30).join(' | ')}\nconsole：${[...new Set(entries)].slice(0, 20).join('\n')}`,
      { cause: e },
    )
  }
  const s = await page.evaluate(() =>
    (window as unknown as { __oasSweep: { collectPost(): Promise<SweepResult> } }).__oasSweep.collectPost(),
  )

  // 前置有效性：升级前全部未注册且 DSD shadow 已解析（探针时点正确、快照非空）
  expect(s.preStable, 'DSD 内容稳定性等待必须成功（否则基线时点不可信，夹具失效）').toBe(true)
  expect(s.cases, '对拍样本数必须等于 WHITELIST.length（漏渲染即夹具失效）').toHaveLength(WHITELIST.length)
  const badPre = s.cases.filter(
    (c) => c.preRegistered !== false || c.preHasShadow !== true || (c.preCtor !== 'HTMLElement' && c.preCtor != null),
  )
  expect(
    badPre.map((c) => `${c.tag}(registered=${c.preRegistered},shadow=${c.preHasShadow},ctor=${c.preCtor})`),
    '升级前必须全部未注册（探针先于产物执行）且 DSD shadow 已解析',
  ).toEqual([])

  // backdrop 既定契约：无 open 自卸载（宿主从 .case 移除、无孤儿宿主）
  expect(s.backdropRemoved, 'oas-backdrop 无 open 升级后应自卸载').toBe(true)

  // 其余 177 个：升级后组件类接管（已注册、非 HTMLElement、shadow 保留）
  const badPost = s.cases.filter(
    (c) =>
      c.tag !== 'oas-backdrop' &&
      (c.postRegistered !== true || c.postCtor === 'HTMLElement' || c.postHasShadow !== true),
  )
  expect(
    badPost.map((c) => `${c.tag}(registered=${c.postRegistered},ctor=${c.postCtor},shadow=${c.postHasShadow})`),
    '升级后 hydrate/render 必须完成组件类接管',
  ).toEqual([])

  // 可聚焦控件数零非预期增长（水合重复创建在此必红）：
  // 唯一允许增量 = oas-color-picker 在支持 EyeDropper 的引擎 +1（渐进增强）
  const eyeDropper = await page.evaluate(() => 'EyeDropper' in window)
  const focusDrift = s.cases.filter((c) => {
    if (c.tag === 'oas-backdrop') return false
    const allowed = c.tag === 'oas-color-picker' && eyeDropper ? 1 : 0
    // fail-closed：postFocus 缺失按 -1 计（必然 ≠ allowed 而红灯），不允许静默通过
    return (c.postFocus ?? -1) - (c.preFocus ?? 0) !== allowed
  })
  expect(
    focusDrift.map(
      (c) =>
        `${c.tag}: ${c.preFocus} → ${c.postFocus}（升级前 children=${c.preProbeChildren}, preHead="${(c.preHtmlHead ?? '').slice(0, 120)}" | 升级后 children=${c.postProbeChildren}, postHead="${(c.postHtmlHead ?? '').slice(0, 120)}"）`,
    ),
    `shadow 内可聚焦控件数零非预期增长（EyeDropper=${eyeDropper}，仅 oas-color-picker 允许 +1）——水合重建把手/控件即在此红灯`,
  ).toEqual([])

  // 可见文本零非预期漂移（SSR 快照 ↔ 升级后 shadow 文本，剔除 STYLE/SCRIPT/META、空白归一）
  const textDrift = s.cases.filter((c) => c.tag !== 'oas-backdrop' && c.postText !== c.preText)
  expect(
    textDrift.map((c) => `${c.tag}: "${(c.preText ?? '').slice(0, 80)}" → "${(c.postText ?? '').slice(0, 80)}"`),
    '升级后可见文本必须与 SSR 快照一致（组件 bug 须修复；确有既定响应式原因的按组件名登记并附原因）',
  ).toEqual([])

  // 宿主属性名集合零漂移（SSR 序列化的宿主属性 ↔ 升级水合后宿主属性；只比属性名集合，
  // 值的重算属既定语义如相对时间/时钟类不在断言面；自卸载的 oas-backdrop 除外）。
  // 升级路径增删宿主属性名（如组件误删宿主属性、客户端多余反射 SSR 未序列化的属性）
  // 都会让 SSR 片段缓存键与真实水合产物漂移，在此必红。
  //
  // 既定设计语义的漂移逐条登记（点名 tag + 属性 + 源码依据；新漂移一律先查组件源码——
  // 是 SSR 序列化漏属性还是客户端多余反射——不得未定性就扩充本清单）：
  // - oas-segmented added class：升级后双 rAF 给宿主挂 .animated 启用指示器滑动过渡
  //   （源码 :host(.animated) 规则 + requestAnimationFrame 双帧挂类；SSR 快照必须无它——
  //   禁 JS 首帧不得播放入场动画，属渐进增强的既定语义）
  // - oas-message-scroller removed data-pending-scroll：首屏防跳——SSR 快照为未定位态
  //   （viewport visibility:hidden 保布局），升级后 rAF 完成初始定位即移除
  //   （「快照=未校正态、升级 rAF 校正」的既定测量组件设计语义，同 scroll-area/ellipsis 批次）
  const SANCTIONED_ATTR_DRIFT: Partial<Record<Tag, { added?: string[]; removed?: string[] }>> = {
    'oas-segmented': { added: ['class'] },
    'oas-message-scroller': { removed: ['data-pending-scroll'] },
  }
  const attrDrift = s.cases.filter((c) => {
    if (c.tag === 'oas-backdrop') return false
    const preNames = new Set((c.preAttrs ?? []).map((a) => a.split('=')[0]!))
    const postNames = new Set((c.postAttrs ?? []).map((a) => a.split('=')[0]!))
    const sanctioned = SANCTIONED_ATTR_DRIFT[c.tag as Tag]
    for (const name of sanctioned?.added ?? []) postNames.delete(name)
    for (const name of sanctioned?.removed ?? []) preNames.delete(name)
    if (preNames.size !== postNames.size) return true
    for (const name of preNames) {
      if (!postNames.has(name)) return true
    }
    return false
  })
  expect(
    attrDrift.map((c) => `${c.tag}: pre=[${(c.preAttrs ?? []).join(', ')}] → post=[${(c.postAttrs ?? []).join(', ')}]`),
    '升级前后宿主属性名集合零漂移（发现漂移先查组件源码：是 SSR 序列化漏属性还是客户端多余反射，不得盲目加白名单）',
  ).toEqual([])

  // 交互期 console/pageerror 零告警（helpers 精确豁免清单同口径，不做宽泛过滤）
  await expectConsoleClean(page)
})

interface SweepCase {
  tag: string
  backdropRemoved?: boolean
  preRegistered?: boolean | null
  preHasShadow?: boolean | null
  preCtor?: string | null
  preFocus?: number | null
  preText?: string | null
  preAttrs?: string[] | null
  preProbeChildren?: number | null
  preHtmlHead?: string | null
  postRegistered?: boolean
  postCtor?: string
  postHasShadow?: boolean
  postFocus?: number
  postText?: string
  postAttrs?: string[] | null
  postProbeChildren?: number
  postHtmlHead?: string | null
}
interface SweepResult {
  cases: SweepCase[]
  backdropRemoved: boolean | null
  preStable: boolean | null
}
