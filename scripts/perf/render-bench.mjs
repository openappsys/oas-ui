#!/usr/bin/env node
/**
 * 渲染基准（vision §5.8 性能领先落地的一部分）。
 *
 * 环境：happy-dom（与 packages/ssr/src/shim.ts 同思路的最小 DOM shim）——
 * 组件类求值需要全局 HTMLElement/customElements，先装 shim 再动态 import 组件 dist。
 * 需要大堆运行（`pnpm perf:bench` 已带 --max-old-space-size=8192）：
 * happy-dom 的 DOM retained 内存随组件面增长，100 迭代的 table/select/form 用例
 * 会超 Node 默认 4GB 堆上限（实测 OOM），8GB 一次通过。
 *
 * 测量对象（基于 `pnpm build` 之后的发布产物 dist）：
 *   - 首渲染：button、input、table（100 行）、select（100 选项）、tabs（10 面板）、form（10 字段）
 *   - update 增量：table 数据更新（data attribute 换新）、select 选项更新（options attribute 换新）
 *   每个场景 warmup 5 次 + 正式 100 次迭代，取均值/中位数/p95/min/max（ms）。
 *   时间口径：首渲染 = appendChild 触发 connectedCallback（render() + update()）的同步耗时；
 *   update = setAttribute 触发 attributeChangedCallback → update() 的同步耗时。
 *
 * 预算断言（量级防退化，非 CI 硬门槛）：本地/发布前跑。阈值取多轮实测 p95 的约 3~5 倍取整，
 * 留足机器抖动余量（happy-dom 耗时跨轮次波动明显，故不进 CI，见 .github/workflows/ci.yml 注释）。
 *
 * 产物：docs/perf-baseline.json 的 `render` section（与 size.mjs 各自 merge，互不覆盖）。
 *   ⚠️ 该基线是**入库文件**，本工具默认「只测不写」（同 size.mjs）：机器抖动会让耗时数字每次不同，
 *   写进去只会污染工作树，故更新需显式加 `--update-baseline`。
 *
 * 用法：先 `pnpm build`，再 `pnpm perf:bench`；确需更新入库基线时显式加 `--update-baseline`。
 */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { Window } from 'happy-dom'
import { ROOT, writeSection, today } from './lib/baseline.mjs'
// 渲染阈值单一真源（lib 内含 select 160ms 等定档依据）；happy-dom 版本读实装包而非手写
import { RENDER_BUDGETS, happyDomLabel } from './lib/render-budgets.mjs'

const UI_DIST = join(ROOT, 'packages/ui/dist')

// ---------- 预检：dist 必须先构建 ----------
if (!existsSync(join(UI_DIST, 'index.js'))) {
  console.error('[perf:bench] packages/ui/dist 未构建，请先运行 `pnpm build` 再测渲染。')
  process.exit(1)
}

// ---------- DOM shim（同 packages/ssr/src/shim.ts 思路；此处进程内无既有 DOM，直接覆盖） ----------
const win = new Window({ url: 'http://localhost/' })
const GLOBALS = [
  'window',
  'document',
  'customElements',
  'HTMLElement',
  'HTMLTemplateElement',
  'Node',
  'Element',
  'ShadowRoot',
  'DocumentFragment',
  'CustomEvent',
  'Event',
  'MutationObserver',
  'navigator',
  'getComputedStyle',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'ResizeObserver',
]
for (const name of GLOBALS) {
  const value = win[name]
  if (value === undefined) continue
  try {
    Object.defineProperty(globalThis, name, {
      value,
      writable: true,
      configurable: true,
      enumerable: true,
    })
  } catch {
    try {
      globalThis[name] = value
    } catch {
      // 忽略（正常不可达：Node 无内置 DOM 全局）
    }
  }
}
const g = globalThis
if (g.document !== win.document || g.customElements !== win.customElements) {
  console.error('[perf:bench] DOM shim 安装失败：当前环境不允许覆盖全局 document/customElements。')
  process.exit(1)
}
const document = win.document

// ---------- 装载被测组件（先 shim 后 import，dist ESM 经 workspace 链接解析） ----------
await import('@oas-ui/ui/basic/button')
await import('@oas-ui/ui/form/input')
await import('@oas-ui/ui/data/table')
await import('@oas-ui/ui/form/select')
await import('@oas-ui/ui/navigation/tabs') // 目录 index 同时 define oas-tabs + oas-tab-panel
await import('@oas-ui/ui/form/form')
await import('@oas-ui/ui/form/form-item')

// ---------- 统计 ----------
const ITERATIONS = 100
const WARMUP = 5
// 多批取 p95 中位数：单批 p95 易被一次 GC 尖峰拉高；3 批中位数保留回归信号又抑制环境抖动
const BATCHES = 3

function medianP95(runs) {
  return [...runs].sort((a, b) => a.p95Ms - b.p95Ms)[Math.floor(runs.length / 2)]
}

/** 单批内按时间序切 3 段各取 p95，再取中位数（不增加采样次数/内存） */
function stableStats(times) {
  const runs = []
  const size = Math.max(1, Math.ceil(times.length / BATCHES))
  for (let i = 0; i < times.length; i += size) runs.push(stats(times.slice(i, i + size)))
  return medianP95(runs)
}

function stats(arr) {
  const sorted = [...arr].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  const mean = arr.reduce((a, b) => a + b, 0) / arr.length
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
  const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] ?? 0
  return {
    meanMs: +mean.toFixed(3),
    medianMs: +median.toFixed(3),
    p95Ms: +p95.toFixed(3),
    minMs: +(sorted[0] ?? 0).toFixed(3),
    maxMs: +(sorted[sorted.length - 1] ?? 0).toFixed(3),
  }
}

function makeElement(tag, attrs = {}) {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  return el
}

/** 首渲染：构造元素 → 计时 appendChild（connectedCallback 同步 render+update）→ 移除 */
function benchFirstRender(tag, build) {
  for (let i = 0; i < WARMUP; i++) {
    const el = build(tag)
    document.body.appendChild(el)
    el.remove()
  }
  const times = []
  for (let i = 0; i < ITERATIONS; i++) {
    const el = build(tag)
    const t0 = performance.now()
    document.body.appendChild(el)
    times.push(performance.now() - t0)
    el.remove()
  }
  return stableStats(times)
}

/** update 增量：已连接元素上反复换属性值，计时 attributeChangedCallback → update() */
function benchUpdate(el, mutate) {
  for (let i = 0; i < WARMUP; i++) mutate(el, i)
  const times = []
  for (let i = 0; i < ITERATIONS; i++) {
    const t0 = performance.now()
    mutate(el, i)
    times.push(performance.now() - t0)
  }
  return stableStats(times)
}

// ---------- 场景数据 ----------
const COLUMNS = JSON.stringify([
  { key: 'a', title: '列A' },
  { key: 'b', title: '列B' },
  { key: 'c', title: '列C' },
  { key: 'd', title: '列D' },
  { key: 'e', title: '列E' },
])
const TABLE_ROWS = 100
function tableData(seed = 0) {
  return JSON.stringify(
    Array.from({ length: TABLE_ROWS }, (_, i) => ({
      a: `name-${i}`,
      b: i + seed,
      c: `x${i}`,
      d: i % 7,
      e: `str-${seed}-${i}`,
    })),
  )
}
const SELECT_OPTIONS = 100
function selectOptions(seed = 0) {
  return JSON.stringify(
    Array.from({ length: SELECT_OPTIONS }, (_, i) => ({
      label: `选项${seed}-${i}`,
      value: `v${seed}-${i}`,
    })),
  )
}

function buildTabs() {
  const el = makeElement('oas-tabs')
  let html = ''
  for (let i = 0; i < 10; i++) html += `<oas-tab-panel label="标签${i}" value="${i}"><p>内容${i}</p></oas-tab-panel>`
  el.innerHTML = html
  return el
}
function buildForm() {
  const el = makeElement('oas-form')
  let html = ''
  for (let i = 0; i < 10; i++)
    html += `<oas-form-item label="字段${i}"><oas-input name="f${i}"></oas-input></oas-form-item>`
  el.innerHTML = html
  return el
}

// ---------- 执行 ----------
console.log(`渲染基准（happy-dom 环境，迭代 ${ITERATIONS} 次）\n`)
console.log('=== 首渲染耗时（ms） ===')

const scenarios = {}
function run(id, label, stat) {
  scenarios[id] = { label, ...stat }
  console.log(
    `${label.padEnd(22)} mean ${String(stat.meanMs).padStart(7)}  median ${String(stat.medianMs).padStart(7)}  p95 ${String(stat.p95Ms).padStart(7)}`,
  )
}

run(
  'button-first-render',
  'button',
  benchFirstRender('oas-button', () => makeElement('oas-button', { type: 'primary', size: 'medium' })),
)
run(
  'input-first-render',
  'input',
  benchFirstRender('oas-input', () => makeElement('oas-input', { placeholder: '请输入', label: '姓名' })),
)
run(
  'table-100rows-first-render',
  'table(100 行)',
  benchFirstRender('oas-table', () => makeElement('oas-table', { columns: COLUMNS, data: tableData() })),
)
run(
  'select-100opt-first-render',
  'select(100 选项)',
  benchFirstRender('oas-select', () => makeElement('oas-select', { options: selectOptions() })),
)
run(
  'tabs-10panel-first-render',
  'tabs(10 面板)',
  benchFirstRender('oas-tabs', () => buildTabs()),
)
run(
  'form-10field-first-render',
  'form(10 字段)',
  benchFirstRender('oas-form', () => buildForm()),
)

const tableEl = makeElement('oas-table', { columns: COLUMNS, data: tableData() })
document.body.appendChild(tableEl)
const tableUpdate = benchUpdate(tableEl, (el, i) => el.setAttribute('data', tableData(i + 1)))

const selectEl = makeElement('oas-select', { options: selectOptions() })
document.body.appendChild(selectEl)
const selectUpdate = benchUpdate(selectEl, (el, i) => el.setAttribute('options', selectOptions(i + 1)))

console.log('\n=== update 增量耗时（ms） ===')
run('table-data-update', 'table 数据更新', tableUpdate)
run('select-options-update', 'select 选项更新', selectUpdate)

// ---------- 预算断言（量级防退化） ----------
// 阈值单一真源 = lib/render-budgets.mjs（含各档定档依据与 2026-10-19 select 160ms 放宽记录），
// 本脚本只消费；perf:size 校验 JSON/文档与该库一致。
// 本基准不进 CI（见 .github/workflows/ci.yml 注释），本地/发布前核对用。
const RENDER_BUDGET_IDS = new Set(RENDER_BUDGETS.map((b) => b.id))
for (const id of Object.keys(scenarios)) {
  if (!RENDER_BUDGET_IDS.has(id)) {
    console.error(`[perf:bench] 场景 '${id}' 不在 lib/render-budgets.mjs 阈值表中：先在阈值库登记，再测量。`)
    process.exit(1)
  }
}

console.log('\n=== 渲染预算断言 ===')
let fail = false
const budgetResults = RENDER_BUDGETS.map((b) => {
  const s = scenarios[b.id]
  const ok = s.p95Ms <= b.budgetMs
  if (!ok) fail = true
  console.log(
    `${ok ? 'PASS' : 'FAIL'} ${s.label.padEnd(22)} p95 ${String(s.p95Ms).padStart(7)} ms / 预算 ${String(b.budgetMs).padStart(3)} ms`,
  )
  return { id: b.id, label: b.label, budgetMs: b.budgetMs, p95Ms: s.p95Ms, pass: ok }
})

// ---------- 写入基线（merge，保留 size section；默认只测不写，见头部说明） ----------
if (process.argv.includes('--update-baseline')) {
  writeSection('render', {
    generatedAt: today(),
    env: {
      runtime: `node ${process.version}`,
      // 真实实装版本（读 node_modules/happy-dom/package.json）；perf:size 校验 JSON 与实装一致
      happyDom: happyDomLabel(ROOT),
      iterations: ITERATIONS,
      note: 'happy-dom 合成环境，非真实浏览器渲染口径；耗时仅供相对对比与退化监测',
    },
    scenarios,
    budgets: budgetResults,
  })

  console.log('\n基线已写入 docs/perf-baseline.json')
} else {
  console.log('\n[perf:bench] 仅测量，未改写入库基线（确需更新请加 --update-baseline）')
}
if (fail) {
  console.error('[perf:bench] 存在超预算场景，渲染性能疑似退化。')
  process.exit(1)
}
