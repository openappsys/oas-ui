#!/usr/bin/env node
/**
 * table 分段计时测量台（T14）：同数据集（10 万行 × 12 列）对 table 五种数据形态跑
 * 「传输 / 序列化 / 组件处理 / 首窗可达 / 稳定」分段实测，含 CDP 弱网 + CPU 降频档位。
 *
 * 设计规格唯一权威：`docs/PRD.md`「未发布：table 三段计时测量台（T14，设计稿 v2 · 评审定稿）」。
 *
 * 测量协议要点（改前先读 PRD）：
 * - `data` property setter 内部即 `JSON.stringify` + `setAttribute`（oas-table.ts:1313），
 *   `attributeChangedCallback → update()` 全同步（oas-element.ts:108-127）——同步路径下
 *   「首行进 DOM」与「写入返回」属同一任务，故组件处理段 = 写入总时长 − 宿主序列化实测；
 *   解析/规范化/DOM 的细分宿主侧不可观测，本脚本**不做假拆解**，只报单一数值。
 * - CDP 前置（PRD「CDP 实操前置」五条）：先 goto + 等待注册再开网络限速；缓存禁用 +
 *   cache-buster + 服务端 no-store；每 page 重建 session 并重发节流；CPU 降频在数据生成与
 *   空表挂载之后施加（只覆盖被计时操作）；launch 加 `--no-proxy-server`。
 * - console error/warning 任一命中 = 该轮测量无效（失败信息带模式 + 档位）。
 * - 每轮硬超时 90s；超时 = 测量无效、非零退出（页面内 deadline + node 侧 race 双保险，
 *   绝不无限等待）。
 * - 一轮一 page（释放上一轮 24.3M 码元的 data 属性，避免第 5 轮比第 1 轮慢）。
 *
 * 用法：
 *   node scripts/perf/table-bench.mjs --quick                  # 基准组合（无限制 × 1×，3 轮）
 *   node scripts/perf/table-bench.mjs --update-baseline        # 全矩阵 + 写 docs/perf-table-bench.json
 *   node scripts/perf/table-bench.mjs --deep                   # 10 万行 render-chunk 单次（10 分钟硬超时）
 *   node scripts/perf/table-bench.mjs --check [path]           # 校验 JSON（schema + 阈值）
 *   node scripts/perf/table-bench.mjs --self-test              # 校验器自测（红绿两侧，不启浏览器）
 *   node scripts/perf/table-bench.mjs --print-md [--deviation <path>]  # 由 JSON 打印 md 表格
 *   node scripts/perf/table-bench.mjs --update-baseline --out <path>  # 复跑落另一份（算同机偏差）
 *
 * 阈值口径：实现方首跑实测中位数 × 2.5（CPU 1×）/ × 3（降频档，噪声更大）；JSON 内记录
 * 定阈值用的原始实测中位数（budgets[metric].median），`--check` 逐项强校验。
 */
import { spawnSync } from 'node:child_process'
import {
  createReadStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { createServer } from 'node:http'
import { dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import os from 'node:os'
import { chromium } from '@playwright/test'
import { build as viteBuild } from 'vite'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '../..')
const BASELINE_PATH = join(ROOT, 'docs/perf-table-bench.json')
// 独立缓存目录：browser-bench 的 prepareAssets 会 rmSync 自己的 WORK_ROOT，共用互毁。
const WORK_ROOT = join(ROOT, 'node_modules/.cache/oas-perf-table')
const OUT_DIR = join(WORK_ROOT, 'dist')
const ENTRY_DIR = join(WORK_ROOT, 'entries')

const SCHEMA_VERSION = 1
const ROUND_TIMEOUT_MS = 90_000
const DEEP_TIMEOUT_MS = 600_000
const ROW_COUNT = 100_000
const COLS = 12
const CHUNK_ROWS = 20_000
const CHUNK_SIZE = 100
const WINDOW_SIZE = 200
const FETCH_DELAY_MS = 120
const SCROLL_STEPS = 20
const SELECTED_TOGGLES = 5
const INFINITE_BATCHES = 3
const TABLE_WIDTH = 900
const TABLE_HEIGHT = 320
const ROW_HEIGHT = 36
// height=320 / row-height=36 下的窗口行数（computeVirtualWindow：ceil(320/36) + buffer）。
// 组件改虚拟窗口参数时这里会红——这是有意的结构断言（PRD「逐模式完成谓词」）。
const EXPECT_WINDOW_ROWS = 15

const NETWORKS = {
  none: { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 },
  fast3g: {
    offline: false,
    latency: 150,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
  },
  slow3g: {
    offline: false,
    latency: 400,
    downloadThroughput: (400 * 1024) / 8,
    uploadThroughput: (400 * 1024) / 8,
  },
}

/** 数据集生成器（node 与 page 共源：同一份源码保证 payload 字节与页内数据逐字节一致） */
const DATASET_SOURCE = `
  const COLUMN_KEYS = [
    'id', 'name', 'city', 'job', 'email', 'amount', 'date', 'status', 'note', 'score', 'tag', 'updatedAt',
  ]
  const CITIES = ['北京', '上海', '广州', '深圳', '杭州', '成都', '武汉', '西安']
  const JOBS = ['前端工程师', '后端工程师', '产品经理', '设计师', '数据分析师']
  const STATUS = ['active', 'pending', 'closed']
  function rowAt(i) {
    const day = (i % 27) + 1
    return {
      id: i,
      name: '用户' + i,
      city: CITIES[i % CITIES.length],
      job: JOBS[i % JOBS.length],
      email: 'user' + i + '@example.com',
      amount: ((i * 137.42) % 100000) + 0.5,
      date: '2026-11-' + String(day).padStart(2, '0'),
      status: STATUS[i % STATUS.length],
      note: '备注 ' + i + ' 用于模拟真实感字段长度',
      score: (i * 7) % 100,
      tag: 'tag-' + (i % 50),
      updatedAt: '2026-11-' + String(day).padStart(2, '0') + 'T10:00:00Z',
    }
  }
  function makeRows(n) {
    const out = new Array(n)
    for (let i = 0; i < n; i++) out[i] = rowAt(i)
    return out
  }
`

const nodeDataset = new Function(`${DATASET_SOURCE}; return { makeRows, rowAt, COLUMN_KEYS }`)()

/** 每个组合的轮次与档位（PRD「模式矩阵」） */
const PLAN = [
  { mode: 'height', cpu: 1, network: 'none', rounds: 5 },
  { mode: 'height', cpu: 4, network: 'none', rounds: 3 },
  { mode: 'height', cpu: 8, network: 'none', rounds: 3 },
  { mode: 'heightPreserialized', cpu: 1, network: 'none', rounds: 5 },
  { mode: 'heightPreserialized', cpu: 4, network: 'none', rounds: 3 },
  { mode: 'heightPreserialized', cpu: 8, network: 'none', rounds: 3 },
  { mode: 'renderChunk', cpu: 1, network: 'none', rounds: 3 },
  // 4× 档实测约 4.5×（2 万行在 320px 滚动容器里每帧都触发更大范围 layout）：
  // 1× 21s → 4× ~95s，超出 90s 默认硬超时（90s 是按评审「~12s@1×」估算定的，
  // 该估算用的是无高度约束的离屏表）。这里只给这一组合放宽到 180s，其余仍是 90s。
  { mode: 'renderChunk', cpu: 4, network: 'none', rounds: 3, timeoutMs: 180_000 },
  { mode: 'windowed', cpu: 1, network: 'none', rounds: 3 },
  { mode: 'windowed', cpu: 1, network: 'fast3g', rounds: 3 },
  { mode: 'windowed', cpu: 1, network: 'slow3g', rounds: 3 },
  { mode: 'windowed', cpu: 4, network: 'fast3g', rounds: 3 },
  { mode: 'infinite', cpu: 1, network: 'none', rounds: 3 },
  { mode: 'infinite', cpu: 1, network: 'fast3g', rounds: 3 },
  { mode: 'infinite', cpu: 1, network: 'slow3g', rounds: 3 },
  { mode: 'infinite', cpu: 4, network: 'fast3g', rounds: 3 },
  { mode: 'selected', cpu: 1, network: 'none', rounds: 5 },
  { mode: 'selected', cpu: 8, network: 'none', rounds: 5 },
  { mode: 'baseline', cpu: 1, network: 'none', rounds: 5 },
]

const MODE_META = {
  height: { label: '全量数据 + 虚拟窗口（height=320）' },
  heightPreserialized: { label: '全量数据 + 虚拟窗口 + 宿主预序列化' },
  renderChunk: { label: '时间切片全量渲染（render-chunk=100，非虚拟）' },
  windowed: { label: 'windowed（200 行/段，固定 120ms 延迟）' },
  infinite: { label: 'infinite（appendRows 装载 3 批）' },
  selected: { label: '仅切换 selected（24.3M 码元 data 属性在场）' },
  baseline: { label: '对照基线（stringify / parse / appendRows 200 行）' },
}

/** 阈值规则：首跑实测中位数 × 倍数（降频档 +0.5 噪声余量）；JSON 记 median 供 --check 复核 */
const BUDGET_RULES = {
  height: { componentMs: 2.5, firstWindowMs: 2.5, scrollP95: 3, domNodes: 1.5, heapMB: 1.6 },
  heightPreserialized: { componentMs: 2.5, firstWindowMs: 2.5, scrollP95: 3, domNodes: 1.5, heapMB: 1.6 },
  renderChunk: { componentMs: 2.5, tail20Ms: 3, maxFrameMs: 3, heapMB: 1.6 },
  windowed: { transportMs: 3, componentMs: 3, firstWindowMs: 3, requests: 1.5, heapMB: 1.6 },
  infinite: { transportMs: 3, componentMs: 3, firstWindowMs: 3, requests: 1.5, heapMB: 1.6 },
  selected: { selectedMs: 2.5 },
  baseline: { stringifyMs: 3, parseMs: 3, appendMs: 3 },
}

const QUICK_MODES = ['height', 'heightPreserialized', 'renderChunk', 'windowed', 'infinite', 'selected', 'baseline']
const METRIC_LABELS = {
  serializeMs: '序列化',
  componentMs: '组件处理',
  firstWindowMs: '首窗可达',
  stableMs: '稳定',
  scrollP95: '滚动帧 p95',
  domNodes: 'DOM 节点',
  heapMB: '堆',
  longtaskCount: 'longtask',
  transportMs: '传输',
  requests: '取数次数',
  selectedMs: '仅切换 selected',
  stringifyMs: 'JSON.stringify',
  parseMs: 'JSON.parse',
  appendMs: 'appendRows(200 行)',
  tail20Ms: '尾 20 帧均值',
  maxFrameMs: '最慢帧',
}
const SUMMARY_SKIP = new Set(['chars', 'pageNodes', 'listeners', 'round'])

function fail(message) {
  console.error(`FAIL [perf:table] ${message}`)
  process.exitCode = 1
}

/** 分位数（线性插值，与 browser-bench / 常见 p95 口径一致） */
function percentile(values, p) {
  const sorted = [...values].sort((a, b) => a - b)
  const index = (sorted.length - 1) * p
  const lower = Math.floor(index)
  const upper = Math.ceil(index)
  if (lower === upper) return sorted[lower]
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (index - lower)
}

const r2 = (value) => Math.round(value * 100) / 100

/**
 * JSON 序列化：短纯量数组并成一行，其余按 2 空格缩进展开——与 biome format 的口径一致
 * （`format:check` 覆盖 `docs/**\/*.json`，生成物必须写成格式化后的形态，否则每次复跑都会红）。
 */
function prettyJson(value, indent = '') {
  if (Array.isArray(value)) {
    const inline = `[${value.map((item) => JSON.stringify(item)).join(', ')}]`
    const scalars = value.every((item) => item === null || typeof item !== 'object')
    if (scalars && indent.length + inline.length <= 100) return inline
    return `[\n${value.map((item) => `${indent}  ${prettyJson(item, `${indent}  `)}`).join(',\n')}\n${indent}]`
  }
  if (value && typeof value === 'object') {
    const entries = Object.entries(value)
    if (!entries.length) return '{}'
    const body = entries
      .map(([key, item]) => `${indent}  ${JSON.stringify(key)}: ${prettyJson(item, `${indent}  `)}`)
      .join(',\n')
    return `{\n${body}\n${indent}}`
  }
  return JSON.stringify(value)
}

/** 每指标 min / median / max（PRD 固化口径：不报 p95——轮次 3~5，p95 无统计意义） */
function statsOf(samples) {
  const names = new Set()
  for (const sample of samples) {
    for (const [key, value] of Object.entries(sample)) {
      if (key !== 'round' && typeof value === 'number') names.add(key)
    }
  }
  const out = {}
  for (const name of names) {
    const values = samples.map((sample) => sample[name]).filter((value) => Number.isFinite(value))
    if (!values.length) continue
    out[name] = {
      count: values.length,
      min: r2(Math.min(...values)),
      median: r2(percentile(values, 0.5)),
      max: r2(Math.max(...values)),
    }
  }
  return out
}

function budgetsOf(plan, stats) {
  const rules = BUDGET_RULES[plan.mode] ?? {}
  const noise = plan.cpu > 1 ? 0.5 : 0
  const out = {}
  for (const [metric, base] of Object.entries(rules)) {
    const stat = stats[metric]
    if (!stat) continue
    const ratio = base + noise
    out[metric] = {
      median: stat.median,
      ratio: r2(ratio),
      budget: Math.max(1, Math.ceil(stat.median * ratio)),
    }
  }
  return out
}

function pnpmVersion() {
  const agent = process.env.npm_config_user_agent ?? ''
  const match = /pnpm\/(\d+\.\d+\.\d+[^\s]*)/.exec(agent)
  if (match) return match[1]
  const result = spawnSync('pnpm', ['-v'], { encoding: 'utf8', shell: true })
  return (result.stdout ?? '').trim() || 'unknown'
}

function playwrightVersion() {
  try {
    return JSON.parse(readFileSync(join(ROOT, 'node_modules/@playwright/test/package.json'), 'utf8')).version
  } catch {
    return 'unknown'
  }
}

function gitOutput(args) {
  const result = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' })
  return result.status === 0 ? result.stdout.trim() : ''
}

function gitMetadata() {
  return {
    gitSha: gitOutput(['rev-parse', 'HEAD']) || 'unknown',
    gitDirty: gitOutput(['status', '--porcelain']) !== '',
  }
}

function envMetadata(chromiumVersion) {
  const cpus = os.cpus()
  return {
    node: process.version,
    pnpm: pnpmVersion(),
    os: `${os.platform()} ${os.release()} (${os.arch()})`,
    cpu: cpus[0]?.model?.trim() ?? 'unknown',
    cpuCores: cpus.length,
    memoryGB: Math.round(os.totalmem() / 1024 ** 3),
    chromium: chromiumVersion,
    playwright: playwrightVersion(),
    headless: true,
  }
}

// ==================== 构建与 fixture server ====================

async function prepareAssets() {
  if (!existsSync(join(ROOT, 'packages/ui/dist/index.js'))) {
    fail('packages/ui/dist 不存在：请先运行 `pnpm build`')
    return false
  }
  rmSync(WORK_ROOT, { recursive: true, force: true })
  mkdirSync(ENTRY_DIR, { recursive: true })

  // 入口：默认入口注册组件 + advanced 子路径提供 createWindowedSource（默认入口不含该 helper）
  writeFileSync(
    join(ENTRY_DIR, 'entry.js'),
    `import '@oas-ui/ui'\nimport { createWindowedSource } from '@oas-ui/ui/data/table/advanced'\nwindow.__createWindowedSource = createWindowedSource\nwindow.__benchReady = true\n`,
    'utf8',
  )

  try {
    await viteBuild({
      configFile: false,
      root: ROOT,
      logLevel: 'warn',
      build: {
        outDir: OUT_DIR,
        emptyOutDir: true,
        target: 'es2022',
        minify: 'oxc',
        rollupOptions: {
          input: { app: join(ENTRY_DIR, 'entry.js') },
          output: {
            entryFileNames: '[name].js',
            chunkFileNames: 'chunks/[name]-[hash].js',
            assetFileNames: 'assets/[name]-[hash][extname]',
          },
        },
      },
    })
  } catch (error) {
    fail(`Vite 构建失败：${error?.message ?? error}`)
    return false
  }

  writeFileSync(
    join(OUT_DIR, 'index.html'),
    `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>OAS-UI table perf fixture</title>
<style>
  html, body { margin: 0; padding: 0; background: #fff; }
  oas-table { display: block; width: ${TABLE_WIDTH}px; height: ${TABLE_HEIGHT}px; }
</style>
</head>
<body>
<script type="module" src="/app.js"></script>
</body>
</html>`,
    'utf8',
  )
  return true
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
}

/**
 * 静态产物 + 行数据接口。`/api/rows?start&end` 按 index 现生成（与页内数据集同源），
 * 显式 `Cache-Control: no-store`（CDP 侧另开 setCacheDisabled 双保险）。
 */
function startServer() {
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1')
    if (url.pathname === '/api/rows') {
      const start = Math.max(0, Math.trunc(Number(url.searchParams.get('start') ?? 0)))
      const end = Math.min(ROW_COUNT, Math.max(start, Math.trunc(Number(url.searchParams.get('end') ?? start))))
      const rows = []
      for (let i = start; i < end; i++) rows.push(nodeDataset.rowAt(i))
      response.writeHead(200, {
        'content-type': MIME['.json'],
        'cache-control': 'no-store',
        'access-control-allow-origin': '*',
      })
      response.end(JSON.stringify(rows))
      return
    }
    const pathname = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)
    const file = resolve(OUT_DIR, `.${pathname}`)
    if (!file.startsWith(OUT_DIR) || !existsSync(file) || !statSync(file).isFile()) {
      response.writeHead(404, { 'content-type': 'text/plain' })
      response.end('not found')
      return
    }
    response.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' })
    createReadStream(file).pipe(response)
  })
  return new Promise((resolvePort, rejectPort) => {
    server.once('error', rejectPort)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      resolvePort({ server, port: typeof address === 'object' && address ? address.port : 0 })
    })
  })
}

// ==================== payload 字节固化 ====================

/** UTF-8 字节 / UTF-16 长度：逐行累加，避免在 node 里物化 22MB 整串 */
function payloadSize(rows) {
  let bytes = 2
  let chars = 2
  for (let i = 0; i < rows; i++) {
    const text = JSON.stringify(nodeDataset.rowAt(i))
    const separator = i > 0 ? 1 : 0
    bytes += Buffer.byteLength(text) + separator
    chars += text.length + separator
  }
  return { bytes, chars }
}

// ==================== 页内测量（每个函数自包含，不引用 node 侧作用域） ====================

const MOUNT_SOURCE = `
  window.scene = function scene() {
    return { width: ${TABLE_WIDTH}, height: ${TABLE_HEIGHT}, rowHeight: ${ROW_HEIGHT} }
  }
  // 视口外定位与 scale-perf 同款：测 JS + layout，不含 paint（paint 成本对虚拟模式恒为
  // 可视区一个窗口行，横向对比无影响；render-chunk 关掉 paint 才能让 4× 档落在 90s 硬超时内）
  window.createTable = function createTable(attrs) {
    const el = document.createElement('oas-table')
    const keys = window.__ds.COLUMN_KEYS
    el.style.cssText = 'position:fixed;left:-10000px;top:0'
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, String(value))
    el.setAttribute('row-key', 'id')
    el.columns = keys.map((key) => ({ key, title: key, width: 120 }))
    return el
  }
  window.mountTable = function mountTable(attrs) {
    const el = window.createTable(attrs)
    document.body.appendChild(el)
    return el
  }
  window.tbodyOf = function tbodyOf(el) {
    return el.shadowRoot ? el.shadowRoot.querySelector('tbody') : null
  }
  window.observeLongTasks = function observeLongTasks() {
    const durations = []
    let observer = null
    if (typeof PerformanceObserver === 'function') {
      try {
        observer = new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) durations.push(entry.duration)
        })
        observer.observe({ type: 'longtask', buffered: false })
      } catch {
        observer = null
      }
    }
    return {
      stop() {
        if (observer) observer.disconnect()
        return {
          count: durations.length,
          totalMs: durations.reduce((a, b) => a + b, 0),
          maxMs: durations.length ? Math.max(...durations) : 0,
        }
      },
    }
  }
`

/** 全量数据 + 虚拟窗口（可选宿主预序列化对照） */
async function pageRoundLocal(cfg) {
  const raf = () => new Promise((resolve) => requestAnimationFrame(() => resolve()))
  const raf2 = async () => {
    await raf()
    await raf()
  }
  const base = scene()
  const rows = window.__rows
  const el = mountTable({ height: base.height, 'row-height': base.rowHeight })
  await raf2()
  const body = () => tbodyOf(el)
  const longtask = observeLongTasks()

  const serializeStart = performance.now()
  const json = JSON.stringify(rows)
  const serializeEnd = performance.now()

  const writeStart = performance.now()
  el.data = cfg.preserialized ? json : rows
  const writeEnd = performance.now()
  const rowsAtReturn = body() ? body().children.length : 0

  await raf2()
  const stableEnd = performance.now()

  let scrollP95 = 0
  let scrollMax = 0
  if (cfg.scroll) {
    const scroll = el.shadowRoot.querySelector('.table-scroll')
    const maxScroll = Math.max(0, scroll.scrollHeight - scroll.clientHeight)
    const frames = []
    for (let step = 1; step <= cfg.scrollSteps; step++) {
      const startedAt = performance.now()
      scroll.scrollTop = (maxScroll * step) / cfg.scrollSteps
      await raf()
      frames.push(performance.now() - startedAt)
    }
    const sorted = [...frames].sort((a, b) => a - b)
    scrollP95 = sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)]
    scrollMax = sorted[sorted.length - 1]
  }

  const longtasks = longtask.stop()
  const serializeMs = serializeEnd - serializeStart
  const writeMs = writeEnd - writeStart
  // 预序列化对照组：字符串入参不触发内部 stringify，组件处理段直接等于写入耗时
  const componentMs = cfg.preserialized ? writeMs : writeMs - serializeMs
  window.__el = el
  return {
    serializeMs,
    componentMs,
    // 首窗可达 = 传输(0) + 序列化 + 组件处理（派生列，不重复计时）
    firstWindowMs: serializeMs + componentMs,
    writeMs,
    stableMs: stableEnd - writeEnd,
    rowsAtReturn,
    windowRows: body() ? body().children.length : 0,
    domNodes: el.shadowRoot.querySelectorAll('*').length,
    scrollP95,
    scrollMax,
    longtaskCount: longtasks.count,
    longtaskTotalMs: longtasks.totalMs,
    longtaskMaxMs: longtasks.maxMs,
    chars: json.length,
  }
}

/** 时间切片全量渲染（render-chunk，非虚拟） */
async function pageRoundChunk(cfg) {
  const raf = () => new Promise((resolve) => requestAnimationFrame(() => resolve()))
  const raf2 = async () => {
    await raf()
    await raf()
  }
  const rows = window.__rows
  const el = mountTable({ 'render-chunk': cfg.chunkSize })
  await raf2()
  const body = () => tbodyOf(el)
  const longtask = observeLongTasks()
  const deadline = performance.now() + cfg.deadlineMs

  const serializeStart = performance.now()
  const json = JSON.stringify(rows)
  const serializeEnd = performance.now()

  const writeStart = performance.now()
  el.data = rows
  const writeEnd = performance.now()
  const firstChunkRows = body() ? body().children.length : 0

  const gaps = []
  let previous = writeEnd
  while (body() && body().children.length < cfg.rows) {
    if (performance.now() > deadline) {
      const partialRows = body() ? body().children.length : 0
      window.__el = el
      return {
        timedOut: true,
        partialRows,
        frames: gaps.length,
        rows: cfg.rows,
        chars: json.length,
      }
    }
    await raf()
    const now = performance.now()
    gaps.push(now - previous)
    previous = now
  }
  const totalEnd = performance.now()
  const average = (values) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0)
  const longtasks = longtask.stop()
  const serializeMs = serializeEnd - serializeStart
  window.__el = el
  return {
    timedOut: false,
    serializeMs,
    // 组件处理 = 写入开始到全量铺完（含内部 parse + 首帧 + 全部切片帧）
    componentMs: totalEnd - writeStart,
    // 首窗可达 = 序列化 + 首帧 chunk（写完即已铺满可视窗口）
    firstWindowMs: serializeMs + (writeEnd - writeStart),
    firstChunkMs: writeEnd - writeStart,
    firstChunkRows,
    frames: gaps.length,
    head20Ms: average(gaps.slice(0, 20)),
    tail20Ms: average(gaps.slice(-20)),
    maxFrameMs: gaps.length ? Math.max(...gaps) : 0,
    rows: cfg.rows,
    domNodes: el.shadowRoot.querySelectorAll('*').length,
    longtaskCount: longtasks.count,
    longtaskTotalMs: longtasks.totalMs,
    longtaskMaxMs: longtasks.maxMs,
    chars: json.length,
  }
}

/** windowed：createWindowedSource 驱动，MutationObserver 取「写入返回」时点 */
async function pageRoundWindowed(cfg) {
  const raf = () => new Promise((resolve) => requestAnimationFrame(() => resolve()))
  const raf2 = async () => {
    await raf()
    await raf()
  }
  const base = scene()
  const el = mountTable({ height: base.height, 'row-height': base.rowHeight })
  await raf2()
  const longtask = observeLongTasks()
  const deadline = performance.now() + cfg.deadlineMs

  const requestTimes = []
  const writeTimes = []
  let resolveAt = 0
  let sliceChars = 0
  el.addEventListener('oas-window-request', () => requestTimes.push(performance.now()))
  const observer = new MutationObserver(() => {
    if (el.getAttribute('data') !== null) writeTimes.push(performance.now())
  })
  observer.observe(el, { attributes: true, attributeFilter: ['data'] })

  const source = window.__createWindowedSource(el, {
    total: cfg.total,
    windowSize: cfg.windowSize,
    fetchRows: async ({ start, end, signal }) => {
      await new Promise((resolve) => setTimeout(resolve, cfg.delayMs))
      const response = await fetch(`/api/rows?start=${start}&end=${end}&cb=${Math.random()}`, { signal })
      const rows = await response.json()
      sliceChars = JSON.stringify(rows).length
      resolveAt = performance.now()
      return { rows, total: cfg.total }
    },
  })

  while (writeTimes.length === 0) {
    if (performance.now() > deadline) {
      source.destroy()
      observer.disconnect()
      return { timedOut: true }
    }
    await raf()
  }
  const writeAt = writeTimes[0]
  await raf2()
  const longtasks = longtask.stop()
  const body = tbodyOf(el)
  window.__el = el
  window.__cleanup = () => {
    observer.disconnect()
    source.destroy()
  }
  return {
    timedOut: false,
    transportMs: requestTimes.length ? resolveAt - requestTimes[0] : 0,
    componentMs: requestTimes.length ? writeAt - resolveAt : 0,
    firstWindowMs: requestTimes.length ? writeAt - requestTimes[0] : 0,
    requests: requestTimes.length,
    windowRows: body ? body.children.length : 0,
    sliceChars,
    domNodes: el.shadowRoot.querySelectorAll('*').length,
    longtaskCount: longtasks.count,
    longtaskTotalMs: longtasks.totalMs,
    longtaskMaxMs: longtasks.maxMs,
  }
}

/** infinite：宿主响应 oas-rows-request 回填 appendRows，共 k 批 */
async function pageRoundInfinite(cfg) {
  const raf = () => new Promise((resolve) => requestAnimationFrame(() => resolve()))
  const raf2 = async () => {
    await raf()
    await raf()
  }
  const base = scene()
  // 首帧 init 请求在挂载（connectedCallback → update）时就派发：监听器必须先于 append 挂上
  const el = createTable({ infinite: '', total: cfg.total, height: base.height, 'row-height': base.rowHeight })
  const longtask = observeLongTasks()
  const deadline = performance.now() + cfg.deadlineMs
  const batches = []
  let firstRequestAt = 0
  let firstWindowAt = 0

  el.addEventListener('oas-rows-request', (event) => {
    const detail = event.detail
    const requestAt = performance.now()
    if (!firstRequestAt) firstRequestAt = requestAt
    setTimeout(() => {
      void (async () => {
        let rows = []
        try {
          const response = await fetch(
            `/api/rows?start=${detail.start}&end=${detail.start + cfg.windowSize}&cb=${Math.random()}`,
          )
          rows = await response.json()
        } catch {
          rows = []
        }
        const resolveAt = performance.now()
        const appendStart = performance.now()
        el.appendRows(rows, { requestId: detail.requestId, cursor: String(detail.start + rows.length) })
        const appendEnd = performance.now()
        batches.push({
          reason: detail.reason,
          start: detail.start,
          rows: rows.length,
          transportMs: resolveAt - requestAt,
          componentMs: appendEnd - appendStart,
        })
        if (batches.length === 1) firstWindowAt = appendEnd
      })()
    }, cfg.delayMs)
  })
  document.body.appendChild(el)
  await raf2()

  const scroll = el.shadowRoot.querySelector('.table-scroll')
  while (batches.length < cfg.batches) {
    if (performance.now() > deadline) {
      window.__el = el
      return { timedOut: true, batches: batches.length }
    }
    scroll.scrollTop = Math.max(0, scroll.scrollHeight - scroll.clientHeight)
    await raf()
  }
  await raf2()
  const longtasks = longtask.stop()
  const body = tbodyOf(el)
  const last = batches[batches.length - 1]
  window.__el = el
  return {
    timedOut: false,
    transportMs: batches[0].transportMs,
    componentMs: batches.reduce((sum, batch) => sum + batch.componentMs, 0),
    firstWindowMs: firstWindowAt ? firstWindowAt - firstRequestAt : 0,
    requests: batches.length,
    batches: batches.length,
    loadedRows: last.start + last.rows,
    windowRows: body ? body.children.length : 0,
    domNodes: el.shadowRoot.querySelectorAll('*').length,
    longtaskCount: longtasks.count,
    longtaskTotalMs: longtasks.totalMs,
    longtaskMaxMs: longtasks.maxMs,
  }
}

/** 交互对照：24.3M 码元 data 属性在场时仅切换 selected */
async function pageRoundSelected(cfg) {
  const raf = () => new Promise((resolve) => requestAnimationFrame(() => resolve()))
  const raf2 = async () => {
    await raf()
    await raf()
  }
  const base = scene()
  const el = mountTable({ height: base.height, 'row-height': base.rowHeight })
  await raf2()
  el.data = window.__rows
  await raf2()
  const times = []
  for (let i = 0; i < cfg.toggles; i++) {
    const startedAt = performance.now()
    el.setAttribute('selected', String((i * 997) % 1000))
    times.push(performance.now() - startedAt)
  }
  const sorted = [...times].sort((a, b) => a - b)
  const attribute = el.getAttribute('data') ?? ''
  window.__el = el
  return {
    selectedMs: sorted[Math.floor(sorted.length / 2)],
    toggleMinMs: sorted[0],
    toggleMaxMs: sorted[sorted.length - 1],
    toggles: times.length,
    domNodes: el.shadowRoot.querySelectorAll('*').length,
    attrMB: attribute.length / 1024 / 1024,
    chars: attribute.length,
  }
}

/** 对照基线：JSON.stringify / JSON.parse / appendRows(200 行) */
async function pageRoundBaseline(cfg) {
  const raf = () => new Promise((resolve) => requestAnimationFrame(() => resolve()))
  const raf2 = async () => {
    await raf()
    await raf()
  }
  const base = scene()
  const rows = window.__rows
  const el = mountTable({ infinite: '', total: cfg.total, height: base.height, 'row-height': base.rowHeight })
  await raf2()
  const deadline = performance.now() + cfg.deadlineMs
  const longtask = observeLongTasks()

  const stringifyStart = performance.now()
  const json = JSON.stringify(rows)
  const stringifyEnd = performance.now()

  const parseStart = performance.now()
  const parsed = JSON.parse(json)
  const parseEnd = performance.now()

  const appendStart = performance.now()
  el.appendRows(rows.slice(0, cfg.windowSize), {})
  const appendEnd = performance.now()

  while (performance.now() < deadline) {
    const body = tbodyOf(el)
    if (body && body.children.length > 0) break
    await raf()
  }
  await raf2()
  const longtasks = longtask.stop()
  window.__el = el
  return {
    stringifyMs: stringifyEnd - stringifyStart,
    parseMs: parseEnd - parseStart,
    appendMs: appendEnd - appendStart,
    chars: json.length,
    parsedRows: parsed.length,
    domNodes: el.shadowRoot.querySelectorAll('*').length,
    longtaskCount: longtasks.count,
    longtaskTotalMs: longtasks.totalMs,
    longtaskMaxMs: longtasks.maxMs,
  }
}

const ROUND_FN = {
  height: pageRoundLocal,
  heightPreserialized: pageRoundLocal,
  renderChunk: pageRoundChunk,
  windowed: pageRoundWindowed,
  infinite: pageRoundInfinite,
  selected: pageRoundSelected,
  baseline: pageRoundBaseline,
}

// ==================== 运行器 ====================

function withTimeout(promise, ms, label) {
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`测量超时（${ms}ms）：${label}`)), ms)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

async function installHarness(page) {
  await page.evaluate((source) => {
    const factory = new Function(`${source}; return { makeRows, rowAt, COLUMN_KEYS }`)
    window.__ds = factory()
  }, DATASET_SOURCE)
  await page.evaluate(`(() => { ${MOUNT_SOURCE} })()`)
}

async function runRound(context, baseUrl, plan, roundIndex) {
  const budgetMs = plan.timeoutMs ?? (plan.allowPartial ? DEEP_TIMEOUT_MS : ROUND_TIMEOUT_MS)
  const label = `${plan.mode}@${plan.cpu}x/${plan.network} 第 ${roundIndex + 1}/${plan.rounds} 轮`
  const page = await context.newPage()
  const problems = []
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') {
      problems.push(`console.${message.type()}: ${message.text()}`)
    }
  })
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`))
  page.setDefaultTimeout(budgetMs)
  try {
    const session = await context.newCDPSession(page)
    await session.send('Performance.enable')
    await page.goto(baseUrl, { waitUntil: 'load' })
    await page.waitForFunction(() => window.__benchReady === true && customElements.get('oas-table') != null)
    await installHarness(page)

    const isNetwork = plan.mode === 'windowed' || plan.mode === 'infinite'
    if (!isNetwork) {
      const count = plan.chunkRows ?? (plan.mode === 'renderChunk' ? CHUNK_ROWS : ROW_COUNT)
      await page.evaluate((rows) => {
        window.__rows = window.__ds.makeRows(rows)
      }, count)
    }

    // CDP 前置②③：CPU 降频在数据生成后施加；网络档在注册完成后施加，只包住数据 fetch
    if (plan.cpu > 1) await session.send('Emulation.setCPUThrottlingRate', { rate: plan.cpu })
    if (isNetwork) {
      await session.send('Network.enable')
      await session.send('Network.setCacheDisabled', { cacheDisabled: true })
      await session.send('Network.emulateNetworkConditions', NETWORKS[plan.network])
    }

    const cfg = {
      preserialized: plan.mode === 'heightPreserialized',
      scroll: plan.mode === 'height' || plan.mode === 'heightPreserialized',
      scrollSteps: SCROLL_STEPS,
      rows: plan.chunkRows ?? CHUNK_ROWS,
      chunkSize: plan.chunkSize ?? CHUNK_SIZE,
      total: ROW_COUNT,
      windowSize: WINDOW_SIZE,
      delayMs: FETCH_DELAY_MS,
      batches: INFINITE_BATCHES,
      toggles: SELECTED_TOGGLES,
      deadlineMs: budgetMs - 10_000,
    }
    const measured = await withTimeout(page.evaluate(ROUND_FN[plan.mode], cfg), budgetMs, label)
    if (measured.timedOut) {
      if (!plan.allowPartial) throw new Error(`页面内测量超时：${label}（${JSON.stringify(measured)}）`)
      console.warn(`WARN [perf:table] 部分完成（${label}）：${JSON.stringify(measured)}`)
    }

    // 内存：GC 后取 Performance.getMetrics（performance.memory 在 headless 不可用）
    await session.send('HeapProfiler.collectGarbage')
    await session.send('HeapProfiler.collectGarbage')
    const metrics = (await session.send('Performance.getMetrics')).metrics
    const metric = (name) => {
      const found = metrics.find((item) => item.name === name)
      return found ? found.value : 0
    }
    const heapMB = metric('JSHeapUsedSize') / 1024 / 1024
    const pageNodes = metric('Nodes')
    const listeners = metric('JSEventListeners')
    await page.evaluate(() => {
      if (typeof window.__cleanup === 'function') window.__cleanup()
      if (window.__el) window.__el.remove()
      window.__rows = null
      window.__el = null
    })
    if (problems.length) {
      throw new Error(`页面告警/异常（${label}）：\n${problems.join('\n')}`)
    }
    return { round: roundIndex + 1, ...measured, heapMB: r2(heapMB), pageNodes, listeners }
  } finally {
    await page.close().catch(() => {})
  }
}

function assertCompletion(plan, measured) {
  const mode = plan.mode
  if (mode === 'height' || mode === 'heightPreserialized') {
    if (measured.windowRows !== EXPECT_WINDOW_ROWS) {
      throw new Error(`${mode} 窗口行数 ${measured.windowRows} ≠ 期望 ${EXPECT_WINDOW_ROWS}（虚拟窗口参数变化？）`)
    }
    // 同步路径断言：写入返回时 DOM 已铺满窗口（PRD「首行进 DOM 与写入返回同一任务」）
    if (measured.rowsAtReturn !== EXPECT_WINDOW_ROWS) {
      throw new Error(`${mode} 写入返回时 DOM 行数 ${measured.rowsAtReturn} ≠ ${EXPECT_WINDOW_ROWS}（应同步铺满）`)
    }
  }
  if (mode === 'renderChunk' && !plan.allowPartial) {
    if (measured.rows !== CHUNK_ROWS || measured.firstChunkRows !== CHUNK_SIZE) {
      throw new Error(`renderChunk 完成谓词不满足：rows=${measured.rows} firstChunk=${measured.firstChunkRows}`)
    }
    if (measured.frames < 1) throw new Error('renderChunk 未观察到切片帧（render-chunk 未生效？）')
  }
  if (mode === 'windowed') {
    if (!(measured.requests >= 1) || !(measured.windowRows > 0)) {
      throw new Error(`windowed 完成谓词不满足：requests=${measured.requests} rows=${measured.windowRows}`)
    }
  }
  if (mode === 'infinite') {
    if (measured.batches !== INFINITE_BATCHES || !(measured.loadedRows >= INFINITE_BATCHES * WINDOW_SIZE)) {
      throw new Error(`infinite 完成谓词不满足：batches=${measured.batches} loaded=${measured.loadedRows}`)
    }
  }
  if (mode === 'selected' && measured.toggles !== SELECTED_TOGGLES) {
    throw new Error(`selected 同轮切换次数 ${measured.toggles} ≠ ${SELECTED_TOGGLES}`)
  }
  if (mode === 'baseline' && measured.parsedRows !== ROW_COUNT) {
    throw new Error(`baseline parse 行数 ${measured.parsedRows} ≠ ${ROW_COUNT}`)
  }
}

function completionPredicate(plan) {
  if (plan.mode === 'height' || plan.mode === 'heightPreserialized') return `窗口行 ${EXPECT_WINDOW_ROWS}`
  if (plan.mode === 'renderChunk') return `DOM 行 ${plan.chunkRows ?? CHUNK_ROWS}（全量）`
  if (plan.mode === 'windowed') return '切片行 + 占位'
  if (plan.mode === 'infinite') return `${INFINITE_BATCHES} 批装载`
  if (plan.mode === 'selected') return `${SELECTED_TOGGLES} 次切换`
  return 'parse 行数一致'
}

async function runCombo(context, baseUrl, plan) {
  const raw = []
  for (let i = 0; i < plan.rounds; i++) {
    const sample = await runRound(context, baseUrl, plan, i)
    assertCompletion(plan, sample)
    raw.push(sample)
    const brief = Object.entries(sample)
      .filter(([key, value]) => typeof value === 'number' && !SUMMARY_SKIP.has(key))
      .map(([key, value]) => `${key}=${r2(value)}`)
      .join(' ')
    console.log(
      `[perf:table] ${MODE_META[plan.mode].label} | cpu ${plan.cpu}× | net ${plan.network} | 第 ${i + 1} 轮 ${brief}`,
    )
  }
  const stats = statsOf(raw)
  return {
    cpu: plan.cpu,
    network: plan.network,
    rounds: plan.rounds,
    completion: { completed: true, predicate: completionPredicate(plan) },
    raw,
    stats,
    budgets: budgetsOf(plan, stats),
  }
}

function comboId(plan) {
  return plan.cpu > 1 || plan.network !== 'none' ? `cpu${plan.cpu}-${plan.network}` : 'base'
}

// ==================== JSON 校验（--check / --self-test 共用） ====================

const REQUIRED_ENV_STRINGS = ['node', 'pnpm', 'os', 'cpu', 'chromium', 'playwright']

/** 全矩阵覆盖率：防止只跑 --quick 就写盘当基线 */
function expectedCombos(quick = false) {
  const out = {}
  for (const plan of PLAN) {
    if (quick && !QUICK_MODES.includes(plan.mode)) continue
    if (quick && (plan.cpu !== 1 || plan.network !== 'none')) continue
    out[plan.mode] = out[plan.mode] ?? []
    out[plan.mode].push({ id: comboId(plan), rounds: quick ? 3 : plan.rounds })
  }
  return out
}

function validatePayload(payload, label = 'JSON') {
  const problems = []
  const check = (condition, message) => {
    if (!condition) problems.push(message)
  }
  check(payload && typeof payload === 'object', `${label} 不是对象`)
  if (!payload || typeof payload !== 'object') return problems
  check(payload.schemaVersion === SCHEMA_VERSION, `${label} schemaVersion 应为 ${SCHEMA_VERSION}`)
  check(
    typeof payload.generatedAt === 'string' && /^\d{4}-\d{2}-\d{2}/.test(payload.generatedAt),
    `${label} generatedAt`,
  )
  check(typeof payload.gitSha === 'string' && /^[0-9a-f]{7,40}$/i.test(payload.gitSha), `${label} gitSha`)
  check(typeof payload.gitDirty === 'boolean', `${label} gitDirty`)
  for (const key of REQUIRED_ENV_STRINGS) {
    const value = payload.env?.[key]
    check(typeof value === 'string' && value.length > 0 && value !== 'unknown', `${label} env.${key} 缺失/无效`)
  }
  check(Number.isFinite(payload.env?.cpuCores) && payload.env.cpuCores > 0, `${label} env.cpuCores`)
  check(Number.isFinite(payload.env?.memoryGB) && payload.env.memoryGB > 0, `${label} env.memoryGB`)
  check(payload.settings?.quick !== true, `${label} 是 --quick 产物，不能当基线（缺降频/网络组合）`)
  check(Number.isFinite(payload.payload?.bytes) && payload.payload.bytes > 0, `${label} payload.bytes`)

  const expected = expectedCombos(false)
  const modes = payload.modes
  check(modes && typeof modes === 'object', `${label} modes 缺失`)
  for (const [modeId, combos] of Object.entries(expected)) {
    const mode = modes?.[modeId]
    check(!!mode, `${label} 缺少模式 ${modeId}`)
    if (!mode) continue
    for (const combo of combos) {
      const entry = mode.combos?.[combo.id]
      const where = `${label} ${modeId}/${combo.id}`
      if (!entry) {
        problems.push(`${where} 缺失`)
        continue
      }
      check(entry.rounds === combo.rounds, `${where}.rounds 应为 ${combo.rounds}，实得 ${entry.rounds}`)
      check(Array.isArray(entry.raw) && entry.raw.length === combo.rounds, `${where}.raw 样本数应 ${combo.rounds}`)
      check(entry.completion?.completed === true, `${where} 测量未完成（超时/部分完成）`)
      const chars = new Set()
      for (const [index, sample] of (entry.raw ?? []).entries()) {
        check(!!sample && typeof sample === 'object', `${where}.raw[${index}] 不是对象`)
        for (const [key, value] of Object.entries(sample ?? {})) {
          if (key === 'round') continue
          if (typeof value === 'number') check(Number.isFinite(value), `${where}.raw[${index}].${key} 非有限数字`)
          else if (typeof value === 'boolean') continue
          else check(false, `${where}.raw[${index}].${key} 类型非法（${typeof value}）`)
        }
        if (Number.isFinite(sample?.chars)) chars.add(sample.chars)
      }
      check(chars.size <= 1, `${where} 各轮 payload chars 不一致（${[...chars].join('/')}）：数据集生成漂移`)
      const budgetKeys = Object.keys(entry.budgets ?? {})
      check(budgetKeys.length > 0, `${where}.budgets 为空`)
      for (const key of budgetKeys) {
        const budget = entry.budgets[key]
        const stat = entry.stats?.[key]
        const whereMetric = `${where}.${key}`
        if (!stat) {
          problems.push(`${whereMetric} 缺 stats`)
          continue
        }
        check(stat.count === combo.rounds, `${whereMetric}.stats.count 应为 ${combo.rounds}`)
        for (const field of ['min', 'median', 'max']) {
          check(Number.isFinite(stat[field]), `${whereMetric}.stats.${field} 非有限`)
        }
        check(Number.isFinite(budget.median), `${whereMetric}.budget.median 非有限`)
        check(Number.isFinite(budget.budget), `${whereMetric}.budget 非有限`)
        check(
          Math.abs(stat.median - budget.median) <= Math.max(0.02, budget.median * 1e-4),
          `${whereMetric} budget.median ${budget.median} 与实测中位 ${stat.median} 不一致（篡改或阈值未刷新）`,
        )
        check(stat.median <= budget.budget, `${whereMetric} 中位 ${stat.median} 超预算 ${budget.budget}`)
      }
    }
  }
  return problems
}

function readPayload(path) {
  if (!existsSync(path)) {
    fail(`文件不存在：${path}`)
    return null
  }
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch (error) {
    fail(`不可解析：${error?.message ?? error}`)
    return null
  }
}

function checkPayload(path) {
  const payload = readPayload(path)
  if (!payload) return
  const problems = validatePayload(payload, path)
  for (const problem of problems) fail(problem)
  if (!problems.length) console.log(`PASS [perf:table] ${path} schema + 阈值全绿`)
}

// ==================== --self-test ====================

function statsFor(values) {
  return {
    count: values.length,
    min: r2(Math.min(...values)),
    median: r2(percentile(values, 0.5)),
    max: r2(Math.max(...values)),
  }
}

/** 合成一份「形状合规」的 payload：自测用，不依赖真实测量 */
function makeFixturePayload() {
  const expected = expectedCombos(false)
  const modes = {}
  for (const [modeId, combos] of Object.entries(expected)) {
    modes[modeId] = { combos: {} }
    for (const combo of combos) {
      const values = Array.from({ length: combo.rounds }, (_, index) => 10 + index)
      const stats = { ms: statsFor(values) }
      modes[modeId].combos[combo.id] = {
        cpu: 1,
        network: 'none',
        rounds: combo.rounds,
        completion: { completed: true },
        raw: values.map((value, index) => ({ round: index + 1, ms: value })),
        stats,
        budgets: { ms: { median: stats.ms.median, ratio: 2.5, budget: Math.ceil(stats.ms.median * 2.5) } },
      }
    }
  }
  return {
    schemaVersion: SCHEMA_VERSION,
    generatedAt: '2026-11-27',
    method: 'self-test',
    gitSha: '0123456789abcdef0123456789abcdef01234567',
    gitDirty: false,
    env: {
      node: 'self-test',
      pnpm: 'self-test',
      os: 'self-test',
      cpu: 'self-test',
      cpuCores: 8,
      memoryGB: 16,
      chromium: 'self-test',
      playwright: 'self-test',
      headless: true,
    },
    settings: { quick: false },
    payload: { rows: 1, cols: 1, bytes: 1, chars: 1 },
    modes,
  }
}

function runSelfTest() {
  const dir = mkdtempSync(join(os.tmpdir(), 'oas-perf-table-selftest-'))
  const cases = [
    { name: '合法基线', mutate: () => {}, expectPass: true },
    {
      name: '阈值被篡改（中位超预算）',
      mutate: (payload) => {
        const combo = payload.modes.height.combos.base
        combo.stats.ms.median = combo.budgets.ms.budget * 10
      },
      expectPass: false,
    },
    {
      name: '缺字段（env.cpu）',
      mutate: (payload) => {
        delete payload.env.cpu
      },
      expectPass: false,
    },
    {
      name: 'NaN 样本',
      mutate: (payload) => {
        payload.modes.height.combos.base.raw[0].ms = null
      },
      expectPass: false,
    },
    {
      name: '超时（未完成）',
      mutate: (payload) => {
        payload.modes.renderChunk.combos.base.completion.completed = false
      },
      expectPass: false,
    },
    {
      name: '缺模式（selected）',
      mutate: (payload) => {
        delete payload.modes.selected
      },
      expectPass: false,
    },
  ]
  let failed = 0
  try {
    for (const item of cases) {
      const payload = makeFixturePayload()
      item.mutate(payload)
      const path = join(dir, `case-${cases.indexOf(item)}.json`)
      writeFileSync(path, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
      const result = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--check', path], {
        encoding: 'utf8',
      })
      const passed = result.status === 0
      if (passed !== item.expectPass) {
        failed++
        console.error(
          `FAIL [perf:table] 自测「${item.name}」退出码 ${result.status}（期望${item.expectPass ? ' 0' : ' 非 0'}）`,
        )
        console.error(`  stdout: ${(result.stdout ?? '').trim().split('\n').slice(-3).join(' | ')}`)
        console.error(`  stderr: ${(result.stderr ?? '').trim().split('\n').slice(-3).join(' | ')}`)
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
  if (failed) {
    fail(`自测失败 ${failed} 项`)
    return
  }
  console.log('PASS [perf:table] 自测：合法基线通过；篡改 / 缺字段 / NaN / 超时 / 缺模式 均非零退出')
}

// ==================== payload 组装 ====================

function buildPayload(modes, meta) {
  return {
    schemaVersion: SCHEMA_VERSION,
    generatedAt: new Date().toISOString().slice(0, 10),
    method:
      'Chromium headless + CDP（CPU 降频 / 网络限速）；页内 performance.now 打点；一轮一 page（每 page 重建 CDP session）；' +
      '数据生成在页内（本地模式）/ fixture server 按切片返回（网络模式）；' +
      '组件处理 = 写入总时长 − 宿主 JSON.stringify 实测（property 通道内部另有一次等价 stringify）；' +
      '内存 = HeapProfiler.collectGarbage 后 Performance.getMetrics.JSHeapUsedSize；console error/warning 命中即该轮无效',
    ...gitMetadata(),
    env: meta.env,
    settings: {
      quick: meta.quick,
      viewport: { width: 1280, height: 800 },
      table: { width: TABLE_WIDTH, height: TABLE_HEIGHT, rowHeight: ROW_HEIGHT, expectWindowRows: EXPECT_WINDOW_ROWS },
      rowCount: ROW_COUNT,
      cols: COLS,
      columnKeys: nodeDataset.COLUMN_KEYS,
      renderChunk: { rows: CHUNK_ROWS, size: CHUNK_SIZE },
      windowSize: WINDOW_SIZE,
      fetchDelayMs: FETCH_DELAY_MS,
      infiniteBatches: INFINITE_BATCHES,
      scrollSteps: SCROLL_STEPS,
      selectedToggles: SELECTED_TOGGLES,
      runTimeoutMs: ROUND_TIMEOUT_MS,
      timeoutOverrides: Object.fromEntries(
        PLAN.filter((item) => item.timeoutMs).map((item) => [
          `${item.mode}@${item.cpu}x-${item.network}`,
          item.timeoutMs,
        ]),
      ),
      networks: NETWORKS,
      cpuRates: [1, 4, 8],
      budgetRules: BUDGET_RULES,
      budgetNoiseCpuThrottled: 0.5,
      elapsedMs: meta.elapsedMs,
    },
    payload: meta.payload,
    modes,
  }
}

function printSummary(payload) {
  console.log('\n=== table 分段实测（Chromium headless，单 page 串行）===')
  for (const [modeId, mode] of Object.entries(payload.modes)) {
    console.log(`\n[${modeId}] ${MODE_META[modeId]?.label ?? modeId}`)
    for (const [id, combo] of Object.entries(mode.combos)) {
      const parts = Object.entries(combo.stats)
        .filter(([key]) => !SUMMARY_SKIP.has(key) && key !== 'attrMB')
        .map(([key, stat]) => `${METRIC_LABELS[key] ?? key} ${stat.median.toFixed(1)}`)
        .join(' · ')
      console.log(`  ${id.padEnd(12)} cpu ${combo.cpu}× net ${combo.network}: ${parts}`)
    }
  }
}

// ==================== md 输出 ====================

const md = (value, digits = 1) => (Number.isFinite(value) ? value.toFixed(digits) : '—')

function medianOf(payload, modeId, id, metric) {
  return payload.modes?.[modeId]?.combos?.[id]?.stats?.[metric]?.median
}

function deviationBetween(current, previous) {
  const diffs = []
  const coreDiffs = []
  const CORE = new Set([
    'componentMs',
    'firstWindowMs',
    'transportMs',
    'scrollP95',
    'selectedMs',
    'stringifyMs',
    'parseMs',
    'appendMs',
    'tail20Ms',
  ])
  for (const [modeId, mode] of Object.entries(current.modes ?? {})) {
    for (const [id, combo] of Object.entries(mode.combos ?? {})) {
      for (const [metric, stat] of Object.entries(combo.stats ?? {})) {
        const before = previous.modes?.[modeId]?.combos?.[id]?.stats?.[metric]?.median
        if (!Number.isFinite(stat?.median) || !Number.isFinite(before) || before <= 0) continue
        const diff = Math.abs(stat.median - before) / before
        diffs.push(diff)
        if (CORE.has(metric)) coreDiffs.push(diff)
      }
    }
  }
  if (!diffs.length) return null
  diffs.sort((a, b) => a - b)
  coreDiffs.sort((a, b) => a - b)
  return {
    count: diffs.length,
    median: percentile(diffs, 0.5),
    p90: percentile(diffs, 0.9),
    max: diffs[diffs.length - 1],
    coreCount: coreDiffs.length,
    coreMedian: coreDiffs.length ? percentile(coreDiffs, 0.5) : Number.NaN,
    coreP90: coreDiffs.length ? percentile(coreDiffs, 0.9) : Number.NaN,
    coreMax: coreDiffs.length ? coreDiffs[coreDiffs.length - 1] : Number.NaN,
  }
}

function printMarkdown(payload, deviation) {
  const payloadInfo = payload.payload
  const { env, settings } = payload
  const lines = []
  const combos = (modeId) => Object.entries(payload.modes?.[modeId]?.combos ?? {})
  const netLabel = (combo) => (combo.network === 'none' ? '无限制' : combo.network === 'fast3g' ? 'Fast 3G' : 'Slow 3G')

  lines.push('### 表 A：本地灌入模式（10 万行 × 12 列，单位 ms）')
  lines.push('')
  lines.push('| 模式 | CPU | 序列化 | 组件处理 | 首窗可达 | 稳定 | DOM 行数 | 堆 (MB) | 滚动帧 p95 | longtask |')
  lines.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |')
  for (const [, combo] of combos('height')) {
    const s = combo.stats
    lines.push(
      `| 全量数据 + 虚拟窗口 | ${combo.cpu}× | ${md(s.serializeMs?.median)} | ${md(s.componentMs?.median)} | ${md(
        s.firstWindowMs?.median,
      )} | ${md(s.stableMs?.median)} | ${s.windowRows?.median ?? '—'} | ${md(s.heapMB?.median)} | ${md(
        s.scrollP95?.median,
      )} | ${s.longtaskCount?.median ?? '—'} |`,
    )
  }
  for (const [, combo] of combos('heightPreserialized')) {
    const s = combo.stats
    lines.push(
      `| 全量数据 + 虚拟窗口（宿主预序列化） | ${combo.cpu}× | ${md(s.serializeMs?.median)} | ${md(
        s.componentMs?.median,
      )} | ${md(s.firstWindowMs?.median)} | ${md(s.stableMs?.median)} | ${s.windowRows?.median ?? '—'} | ${md(
        s.heapMB?.median,
      )} | ${md(s.scrollP95?.median)} | ${s.longtaskCount?.median ?? '—'} |`,
    )
  }
  for (const [, combo] of combos('renderChunk')) {
    const s = combo.stats
    lines.push(
      `| 时间切片全量渲染（非虚拟，2 万行 / chunk=100） | ${combo.cpu}× | ${md(s.serializeMs?.median)} | ${md(
        s.componentMs?.median,
      )} | ${md(s.firstWindowMs?.median)} | — | ${s.rows?.median ?? '—'} | ${md(s.heapMB?.median)} | — | ${
        s.longtaskCount?.median ?? '—'
      } |`,
    )
  }
  lines.push('')
  lines.push(
    '> 组件处理 = `el.data = rows` 写入总时长 − 宿主 `JSON.stringify` 实测；首窗可达 = 序列化 + 组件处理（派生列）。' +
      '预序列化行的组件处理不扣序列化（字符串入参不触发内部 stringify），用于分离宿主序列化成本。' +
      'render-chunk 行的组件处理 = 写入开始到 2 万行全部铺完，首窗可达 = 序列化 + 首帧 chunk（100 行已盖满可视窗口）。',
  )
  lines.push('')

  lines.push('### 表 B：网络模式（10 万 total / 200 行每段 / 固定 120ms 延迟，单位 ms）')
  lines.push('')
  lines.push('| 模式 | 网络 | CPU | 传输 | 组件处理 | 首窗可达 | 取数次数 | 窗口行数 | 堆 (MB) |')
  lines.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- |')
  for (const modeId of ['windowed', 'infinite']) {
    for (const [, combo] of combos(modeId)) {
      const s = combo.stats
      lines.push(
        `| ${
          modeId === 'windowed' ? 'windowed（服务端切片 + 占位）' : 'infinite（appendRows 3 批）'
        } | ${netLabel(combo)} | ${combo.cpu}× | ${md(s.transportMs?.median)} | ${md(s.componentMs?.median)} | ${md(
          s.firstWindowMs?.median,
        )} | ${s.requests?.median ?? '—'} | ${s.windowRows?.median ?? '—'} | ${md(s.heapMB?.median)} |`,
      )
    }
  }
  lines.push('')
  lines.push(
    '> 传输 = 取数请求派发 → 数据 Promise resolve（含固定 120ms 模拟延迟与 CDP 限速）；组件处理 = resolve → 表格写入返回；' +
      'infinite 的组件处理为 3 批 `appendRows` 之和、取数次数为 3（init + 2 次触底 load-more）。',
  )
  lines.push('')

  lines.push('### 表 C：对照基线（CPU 1×，`T_parse` = 同规模裸 `JSON.parse`）')
  lines.push('')
  lines.push('| 项目 | 中位 | 说明 |')
  lines.push('| --- | --- | --- |')
  const stringify = medianOf(payload, 'baseline', 'base', 'stringifyMs')
  const parse = medianOf(payload, 'baseline', 'base', 'parseMs')
  const append = medianOf(payload, 'baseline', 'base', 'appendMs')
  const selected1 = medianOf(payload, 'selected', 'base', 'selectedMs')
  const selected8 = medianOf(payload, 'selected', 'cpu8-none', 'selectedMs')
  const component1 = medianOf(payload, 'height', 'base', 'componentMs')
  lines.push(`| \`JSON.stringify\`（10 万行 × 12 列） | ${md(stringify)} ms | 宿主序列化成本 |`)
  lines.push(`| \`JSON.parse\`（同一份 JSON 文本） | ${md(parse)} ms | 纯解析基线 \`T_parse\` |`)
  lines.push(`| \`appendRows\`（200 行，对象通道） | ${md(append)} ms | 无 JSON 往返的组件处理下界 |`)
  lines.push(
    `| 仅切换 \`selected\`（24.3M 码元 data 属性在场） | ${md(selected1)} ms（1×）/ ${md(
      selected8,
    )} ms（8×） | 渲染签名读取全量 data 属性的交互税 |`,
  )
  if (Number.isFinite(component1) && Number.isFinite(parse) && parse > 0) {
    lines.push(
      `| 整理费比值（组件处理 ÷ \`T_parse\`） | ${(component1 / parse).toFixed(2)}× | ${md(component1)} ms ÷ ${md(
        parse,
      )} ms |`,
    )
  }
  lines.push('')
  lines.push(
    '> `data` property setter 内部即 `JSON.stringify` + `setAttribute`，故「组件处理」必然包含一次内部序列化与一次解析；' +
      '`appendRows` 是唯一不经 JSON 往返的通道，其数值（200 行）证明规范化 + 渲染本身极便宜，但**不可**线性外推到 10 万行' +
      '（DOM 成本超线性，render-chunk 的行内帧成本已证）。',
  )
  lines.push('')

  lines.push('### 口径与环境')
  lines.push('')
  const devText = deviation
    ? `同机两次 full run 的中位偏差：核心分段指标（组件处理 / 首窗可达 / 传输 / 滚动 p95 / 对照基线）中位 ${(
        deviation.coreMedian * 100
      ).toFixed(1)}%、p90 ${(deviation.coreP90 * 100).toFixed(1)}%、最大 ${(deviation.coreMax * 100).toFixed(
        1,
      )}%（${deviation.coreCount} 项）；全指标（含 \`stableMs\`、\`longtaskCount\` 等毫秒级抖动项）中位 ${(
        deviation.median * 100
      ).toFixed(1)}%、p90 ${(deviation.p90 * 100).toFixed(1)}%、最大 ${(deviation.max * 100).toFixed(
        1,
      )}%（${deviation.count} 项）`
    : '同机两次 full run 偏差：本次未采集（`--print-md --deviation <上一份 JSON>` 可补）'
  lines.push('- 计时源：页内 `performance.now`；CPU 降频下页面时钟照走（节流 = 暂停线程），数值即真实耗时。')
  lines.push(
    `- payload：${payloadInfo.rows.toLocaleString('en-US')} 行 × ${payloadInfo.cols} 列 = ${(
      payloadInfo.bytes / 1024 / 1024
    ).toFixed(2)} MB（UTF-8 JSON 文本）/ ${payloadInfo.chars.toLocaleString('en-US')} 个 UTF-16 码元。`,
  )
  lines.push(
    `- 环境：${env.cpu}（${env.cpuCores} 核 / ${env.memoryGB} GB）· ${env.os} · Chromium ${env.chromium}（headless，Playwright ${env.playwright}）· Node ${env.node}。`,
  )
  lines.push(
    `- 测量协议：表格定位于视口外（\`position:fixed;left:-10000px\`，与 scale-perf 同款），尺寸 ${settings.table.width}×${settings.table.height}、行高 ${settings.table.rowHeight}，` +
      '一轮一 page；CPU 降频在数据生成与空表挂载之后施加（只覆盖被计时操作）；网络档位在组件注册完成后施加并禁用缓存。' +
      '视口外定位意味着数值是 JS + layout 成本，不含 paint（paint 对虚拟模式恒为一个可视窗口，不改变横向对比）。',
  )
  lines.push(
    '- 降频语义：CPU 工作 ×6.9–9.9 @8×（stringify/parse 实测倍增）、rAF 节奏不变；不做「降频档 ≈ 手机型号」映射（layout/paint 倍率未逐项验证）。',
  )
  lines.push(
    `- 产物：\`docs/perf-table-bench.json\`（schema v${payload.schemaVersion}）· gitSha ${payload.gitSha} · ${payload.generatedAt}${
      payload.gitDirty ? ' · 工作树有未提交改动' : ''
    }。`,
  )
  lines.push(`- ${devText}。`)
  // 运行无关的常驻提示（手写进 md 会在下次 --print-md 重贴时丢失，必须落在生成器里）
  lines.push(
    '- 跨机器复跑请以本机 `--update-baseline` 为基线，不要沿用本文档绝对数值；纵向对比只看同一份 JSON 内的相对关系。',
  )
  lines.push('')
  return lines.join('\n')
}

// ==================== 主流程 ====================

function parseArgs(argv) {
  const flags = new Set(argv.filter((arg) => arg.startsWith('--')))
  const positional = argv.filter((arg) => !arg.startsWith('--'))
  const value = (name) => {
    const index = argv.indexOf(name)
    return index >= 0 ? argv[index + 1] : undefined
  }
  return {
    flags,
    positional,
    checkPath: flags.has('--check') ? (positional[0] ?? BASELINE_PATH) : undefined,
    out: value('--out'),
    outMd: value('--out-md'),
    deviation: value('--deviation'),
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2))

  if (args.flags.has('--self-test')) {
    runSelfTest()
    return
  }
  if (args.flags.has('--check')) {
    checkPayload(args.checkPath)
    return
  }
  if (args.flags.has('--print-md')) {
    const payload = readPayload(args.out ?? BASELINE_PATH)
    if (!payload) return
    const previous = args.deviation ? readPayload(args.deviation) : null
    const text = printMarkdown(payload, previous ? deviationBetween(payload, previous) : null)
    if (args.outMd) {
      writeFileSync(args.outMd, `${text}\n`, 'utf8')
      console.log(`[perf:table] md 已写入 ${args.outMd}`)
    } else {
      console.log(text)
    }
    return
  }

  const quick = args.flags.has('--quick')
  const deep = args.flags.has('--deep')
  const write = args.flags.has('--update-baseline')
  const onlyIndex = process.argv.indexOf('--only')
  const only = onlyIndex >= 0 ? (process.argv[onlyIndex + 1] ?? '').split(',').filter(Boolean) : null
  if (deep && write) {
    fail('--deep 是探索性测量（10 分钟硬超时 + 部分完成口径），不能写基线；请去掉 --update-baseline')
    return
  }
  const plan = deep
    ? [
        {
          mode: 'renderChunk',
          cpu: 1,
          network: 'none',
          rounds: 1,
          chunkRows: ROW_COUNT,
          chunkSize: 100,
          allowPartial: true,
        },
      ]
    : quick
      ? PLAN.filter((item) => item.cpu === 1 && item.network === 'none').map((item) => ({ ...item, rounds: 3 }))
      : PLAN
  // 调试用：只跑指定模式（写基线时仍会因覆盖不全被 validatePayload 拒绝）
  const selectedPlan = only ? plan.filter((item) => only.includes(item.mode)) : plan
  if (!selectedPlan.length) {
    fail(`--only ${only.join(',')} 未匹配任何模式（可用：${[...new Set(PLAN.map((item) => item.mode))].join('/')}）`)
    return
  }

  const prepared = await prepareAssets()
  if (!prepared) return

  const payloadInfo = payloadSize(ROW_COUNT)
  const chunkInfo = payloadSize(CHUNK_ROWS)
  console.log(
    `[perf:table] payload ${ROW_COUNT}×${COLS} = ${(payloadInfo.bytes / 1024 / 1024).toFixed(2)} MB；组合 ${selectedPlan.length} 个`,
  )

  const { server, port } = await startServer()
  const baseUrl = `http://127.0.0.1:${port}`
  const browser = await chromium.launch({ headless: true, args: ['--no-proxy-server'] })
  const startedAt = Date.now()
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 })
    const modes = {}
    for (const item of selectedPlan) {
      const combo = await runCombo(context, baseUrl, item)
      modes[item.mode] = modes[item.mode] ?? { combos: {} }
      modes[item.mode].combos[comboId(item)] = combo
    }
    const elapsedMs = Date.now() - startedAt
    const payload = buildPayload(modes, {
      env: envMetadata(browser.version()),
      quick,
      elapsedMs,
      payload: {
        rows: ROW_COUNT,
        cols: COLS,
        bytes: payloadInfo.bytes,
        chars: payloadInfo.chars,
        renderChunk: chunkInfo,
      },
    })
    printSummary(payload)

    if (write) {
      const problems = validatePayload(payload, '待写入基线')
      if (problems.length) {
        for (const problem of problems) fail(problem)
        console.error('[perf:table] 测量结果未通过校验：拒绝写入')
        return
      }
      const outPath = args.out ?? BASELINE_PATH
      writeFileSync(outPath, `${prettyJson(payload)}\n`, 'utf8')
      console.log(`\n[perf:table] 已写入 ${outPath}`)
      console.log(`[perf:table] 总耗时 ${(elapsedMs / 1000).toFixed(1)} s`)
    } else {
      console.log('\n[perf:table] 仅测量，未写盘（写基线请加 --update-baseline）')
      console.log(`[perf:table] 总耗时 ${(elapsedMs / 1000).toFixed(1)} s`)
    }
  } catch (error) {
    fail(error?.message ?? String(error))
  } finally {
    await browser.close().catch(() => {})
    await new Promise((resolveClose) => server.close(resolveClose))
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main()
}

export { validatePayload, expectedCombos, makeFixturePayload, prettyJson }
