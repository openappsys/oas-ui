#!/usr/bin/env node
/**
 * 体积基准（vision §5.8 性能领先落地的一部分）。
 *
 * 测量对象（全部基于 `pnpm build` 之后的发布产物 dist）：
 *   - 各包发布体积：@oas-ui/ui（dist 总大小 / 浏览器可加载 JS / 全量入口链 / dist/cdn.js）、
 *     @oas-ui/theme（index.css）、@oas-ui/ssr、@oas-ui/i18n、@oas-ui/core、@oas-ui/icons
 *   - 单组件按需引入链：`import '@oas-ui/ui/basic/button'` 等目录入口的"入口 + 依赖"实际加载文件集合
 *     （静态 import 图遍历：入口 index.js → 相对依赖 + @oas-ui/* 包 exports 解析到各自 dist）
 *     —— 验证 tree-shaking / 按需引入叙事成立（单组件链远小于全量入口）。
 *   - CDN 族包 bundle：`dist/cdn/<family>.js`（自包含 IIFE，逐族单文件计量 + 独立预算档；
 *     收集清单 = dist/cdn 实际产物，预算覆盖 fail closed——新族包无预算档或预算档指向
 *     已下线族包均报红。背景：2026-11-25 复用权衡 review——跨族边对族包膨胀无门禁，
 *     推演 commerce 族包内联 select 闭包 +20~27KB gz 无告警）。
 *
 * 压缩口径：
 *   - gzip：zlib.gzipSync 默认档；brotli：zlib.brotliCompressSync q11（CDN/HTTP 常见档）
 *   - 单组件链 = 逐文件 gzip 求和（浏览器原生 ESM 逐文件加载的上界估计；
 *     若经打包器合并，单文件 gzip 会更低，见 docs/perf-baseline.md）
 *
 * 预算断言：超预算打印 FAIL 并以非零退出（CI 已在 .github/workflows/ci.yml 接线 `pnpm perf:size`）。
 * 预算定档依据：2026-08-12 首测值上浮 ~15%（量纲取整），注释写明各条实测与余量。
 *
 * 结构门禁（同样非零退出）：
 *   - 裸导入：发布产物只允许相对导入 + `@oas-ui/*` 工作区包；其余裸导入必须列进
 *     EXTERNAL_IMPORT_ALLOW（当前仅 `@oas-ui/ssr` 的 happy-dom）——否则图遍历会静默跳过、
 *     体积少算而不报红。改动例外须同步 docs/engineering.md「零第三方」口径。
 *   - 可选层零泄漏：theme 可选层文件 / 图标全量注册表不得进任何基础链闭包。
 *   - 已移除入口零残留：`data/table/core` 别名已删除（DEP-EXPORT-0001），dist 不得残留。
 *   - L3 分层登记（lib/l3-registry.mjs 单一登记表）：注册型 L3 必须含于 L1 与所属 CDN
 *     族包（族包 sourcemap 构建输入 = 真实静态图）、纯函数/宿主 helper 型 L3 不得混入
 *     L1/族包、默认 table 链零 L3（含 edit）、登记为 measured 的 L3（table 家族 +
 *     layout/scroll-area/infinite）独立计量且各有独立预算档。
 *   - 性能档案一致性（lib/baseline-docs.mjs）：perf-baseline.md 生成块 ↔ JSON、JSON ↔
 *     渲染阈值库、JSON env ↔ 实装 happy-dom 版本、JSON 预算 pass 自洽——只报红不自动刷新，
 *     刷新走 `perf:size/bench --update-baseline` + `pnpm perf:docs`；`perf:size
 *     --update-baseline` 会顺带把 render.env.happyDom 独立同步为实装版本（不动渲染耗时数据）。
 *
 * 自测（不依赖已构建 dist，覆盖上述判定函数的红绿两侧）：
 *   `node scripts/perf/size.mjs --self-test`
 *
 * 产物：docs/perf-baseline.json 的 `size` section（与 render-bench.mjs 各自 merge，互不覆盖）。
 *   ⚠️ 该基线是**入库文件**，本工具默认「只测不写」：gzip 字节跨 zlib 版本/平台存在差异，
 *   若每次运行都写入，会污染工作树（本地跑一次就脏一个 tracked 文件），并让读这份基线的
 *   `stats:check` 在 CI 里误报（perf:size 与 stats:check 同 job 时尤其明显）。
 *
 * 用法：先 `pnpm build`，再 `pnpm perf:size`；确需更新入库基线时显式加 `--update-baseline`。
 */
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync, realpathSync } from 'node:fs'
import { dirname, join, resolve, relative } from 'node:path'
import { pathToFileURL } from 'node:url'
import { gzipSync, brotliCompressSync, constants } from 'node:zlib'
import {
  ROOT,
  BASELINE_PATH,
  loadBaseline,
  saveBaseline,
  writeSection,
  fmtKB,
  fmtBytes,
  today,
} from './lib/baseline.mjs'
import {
  L3_REGISTRY,
  l1InclusionViolations,
  familyInclusionViolations,
  proLeakViolations,
  budgetCoverageViolations,
  importSideEffectViolations,
  registryFamilies,
} from './lib/l3-registry.mjs'
import { checkPerfDocs } from './lib/baseline-docs.mjs'
import { happyDomLabel } from './lib/render-budgets.mjs'

const UI_DIST = join(ROOT, 'packages/ui/dist')

// ---------- 压缩工具 ----------
function gzip(buf) {
  return gzipSync(buf).length
}
function brotli(buf) {
  return brotliCompressSync(buf, {
    params: { [constants.BROTLI_PARAM_QUALITY]: 11 },
  }).length
}

// ---------- 模块图遍历（按发布产物静态解析 import） ----------
const FROM_RE = /from\s*["']([^"']+)["']/g
// 语句边界（行首 / ; { } 之后的 import），避免把注释/字符串里的示例 import 当真导入
const SIDE_IMPORT_RE = /(?:^|[;{}])\s*import\s*["']([^"']+)["']/gm
const DYNAMIC_IMPORT_RE = /import\(\s*["']([^"']+)["']\s*\)/g

function extractSpecs(code) {
  const out = new Set()
  // 只跟静态导入——动态 import() 是运行时按需下载的懒 chunk（如 i18n 语言包按需加载），
  // 不属于「初始负载」，计入会虚增闭包体积（RTL 批实测：方向助手引 i18n 后每浮层组件虚增 ~40KB gzip）
  for (const re of [FROM_RE, SIDE_IMPORT_RE]) {
    re.lastIndex = 0
    let m
    while ((m = re.exec(code))) out.add(m[1])
  }
  return out
}

/**
 * 解析 import 说明符为绝对路径。
 * - 相对路径：相对当前文件目录，仅认 .js（发布产物无 .css 导入，样式全内联为模板字符串）
 * - @oas-ui/*：按 node_modules 逐级向上查找包（pnpm workspace 依赖链在
 *   packages/<pkg>/node_modules），再按 package.json 的 `exports`（含 `./*` 通配）解析到 dist
 * - 非本库裸导入（外部依赖）返回 null——本库发布产物零第三方运行时依赖，正常不会出现
 */
function resolveSpec(spec, fromFile) {
  if (spec.startsWith('.')) {
    const p = resolve(dirname(fromFile), spec)
    return p.endsWith('.js') && existsSync(p) ? p : null
  }
  const m = /^(@oas-ui)\/([^/]+)(\/.*)?$/.exec(spec)
  if (!m) return null
  const sub = m[3] ?? ''
  let pkgDir = null
  let dir = dirname(fromFile)
  for (;;) {
    const cand = join(dir, 'node_modules', m[1], m[2])
    if (existsSync(cand)) {
      pkgDir = realpathSync(cand)
      break
    }
    const parent = dirname(dir)
    if (parent === dir) break
    dir = parent
  }
  if (!pkgDir) return null
  const pkg = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8'))
  for (const [key, val] of Object.entries(pkg.exports)) {
    const norm = key.startsWith('.') ? key.slice(1) : key
    const target = typeof val === 'string' ? val : val.default
    if (norm.includes('*')) {
      const [prefix, suffix] = norm.split('*')
      if (sub.startsWith(prefix) && sub.endsWith(suffix)) {
        const star = sub.slice(prefix.length, sub.length - suffix.length)
        return join(pkgDir, target.replace('*', star))
      }
    } else if (norm === sub) {
      return join(pkgDir, target)
    }
  }
  return null
}

/** 收集入口的静态 import 可达闭包（去重），返回文件绝对路径数组 */
function collectGraph(entry) {
  const visited = new Set()
  const order = []
  const stack = [entry]
  while (stack.length) {
    const file = stack.pop()
    if (visited.has(file)) continue
    visited.add(file)
    order.push(file)
    const code = readFileSync(file, 'utf8')
    for (const spec of extractSpecs(code)) {
      const abs = resolveSpec(spec, file)
      if (abs) stack.push(abs)
    }
  }
  return order
}

/** 测量一组文件：数量 + raw/gzip/brotli 字节（逐文件求和） */
function measureFiles(files) {
  let raw = 0
  let gz = 0
  let br = 0
  for (const f of files) {
    const buf = readFileSync(f)
    raw += buf.length
    gz += gzip(buf)
    br += brotli(buf)
  }
  return { files: files.length, rawBytes: raw, gzipBytes: gz, brotliBytes: br }
}

/** 遍历目录收集 .js 文件（含子目录，排除 .map/.d.ts）；exts 可放宽，供裸导入扫描覆盖 .mjs/.cjs */
function collectJs(dir, exts = ['.js']) {
  const out = []
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) {
      out.push(...collectJs(full, exts))
    } else if (exts.some((ext) => full.endsWith(ext))) {
      out.push(full)
    }
  }
  return out
}

// ---------- 门禁核心函数（纯函数，`--self-test` 覆盖） ----------
// 模块说明符合法字符集：不含空白/引号/括号/逗号——`from` 出现在字符串或属性名里
// （如 `setAttribute("data-from", …)`）时，正则捕获到的不是模块说明符，靠这道形状检查挡掉。
const MODULE_SPECIFIER_RE = /^[A-Za-z0-9@_.~:/+-]+$/
// `from` 紧贴这些字符时不是模块导入（`"from"` 属性名 / `data-from` / `obj.from`）
const INVALID_BEFORE_FROM = new Set(['"', "'", '-', '.', '`'])

/**
 * 已声明的外部依赖例外（唯一权威；改动必须同步 docs/engineering.md 的「零第三方」口径）。
 * 约束：按「包 + 说明符」精确匹配，不做包名前缀放宽。
 */
const EXTERNAL_IMPORT_ALLOW = [
  {
    pkg: 'ssr',
    spec: 'happy-dom',
    reason: '服务端 DOM shim：仅 @oas-ui/ssr 在 Node 端渲染时安装全局 DOM，不进浏览器产物',
  },
  {
    pkg: 'next',
    spec: 'react',
    reason: 'Next.js 适配器 peer 依赖：构建/服务端渲染时由宿主提供',
  },
  {
    pkg: 'next',
    spec: 'react-dom/server',
    reason: 'Next.js 适配器 peer 依赖：服务端静态渲染入口，由宿主提供',
  },
  {
    pkg: 'nuxt',
    spec: '@nuxt/kit',
    reason: 'Nuxt 模块适配器 peer 依赖：构建期由 Nuxt 提供',
  },
]
/** 允许使用 `node:` 内建模块的包（Node 端运行时包） */
const NODE_BUILTIN_PKGS = new Set(['ssr'])

function isDeclaredExternal(pkg, spec) {
  if (NODE_BUILTIN_PKGS.has(pkg) && spec.startsWith('node:')) return true
  return EXTERNAL_IMPORT_ALLOW.some((allow) => allow.pkg === pkg && allow.spec === spec)
}

/** 提取静态 import 说明符及其位置（区分 from 子句与副作用导入，供裸导入判定使用） */
function extractSpecifiers(code) {
  const out = []
  for (const [re, anchored] of [
    [FROM_RE, false],
    [SIDE_IMPORT_RE, true],
  ]) {
    re.lastIndex = 0
    let m
    while ((m = re.exec(code))) out.push({ spec: m[1], index: m.index, anchored })
  }
  return out
}

/**
 * 判定一段发布产物代码里的「未解析裸导入」。
 * 返回违规说明符数组（去重）；相对导入与 @oas-ui/* 工作区包不算外部依赖。
 */
function staticImportViolations(code, pkg) {
  const out = []
  const seen = new Set()
  for (const { spec, index, anchored } of extractSpecifiers(code)) {
    if (!spec || spec.startsWith('.') || spec.startsWith('@oas-ui/')) continue
    if (!anchored && INVALID_BEFORE_FROM.has(code[index - 1])) continue
    if (!MODULE_SPECIFIER_RE.test(spec)) continue
    if (isDeclaredExternal(pkg, spec)) continue
    if (seen.has(spec)) continue
    seen.add(spec)
    out.push(spec)
  }
  return out
}

/**
 * 只把 `render.env.happyDom` 刷新为实装版本，其余 render 数据（generatedAt/scenarios/
 * budgets/耗时）一律不动——happy-dom 升版后 `perf:size --update-baseline` 可独立消除
 * env 漂移，不必为了一个版本号跑 perf:bench 重写全部耗时测量（避免测量噪声进基线）。
 * 返回是否发生了修改；无 render 节（从未跑过 perf:bench）时不创建、返回 false。
 */
function patchRenderHappyDom(baseline, label) {
  const env = baseline.render?.env
  if (!env || env.happyDom === label) return false
  baseline.render.env = { ...env, happyDom: label }
  return true
}

/**
 * CDN 族包预算覆盖判定（fail closed，与族包计量收集解耦的纯函数）：
 * - 实测族缺预算档（`dist/cdn/` 新增族包无看守）→ `{ family, reason: 'no-budget' }`；
 * - 预算档（familyId 标签）指向不存在的族（族包下线/改名后残留档）→ `{ family, reason: 'stale-budget' }`。
 * 两侧都违规才正确：只查单侧会漏「测量清单与预算清单脱节」的另一半。
 */
function familyBudgetCoverageViolations(measuredFamilies, budgetFamilyIds) {
  const measured = new Set(measuredFamilies)
  const budgeted = new Set(budgetFamilyIds)
  const out = []
  for (const family of measured) if (!budgeted.has(family)) out.push({ family, reason: 'no-budget' })
  for (const family of budgeted) if (!measured.has(family)) out.push({ family, reason: 'stale-budget' })
  return out
}

/**
 * 族包预算取值安全化（纯函数）：`dist/cdn/<family>.js` 缺失（产物被删 / dist/cdn 整体未构建）
 * 时不抛 TypeError，返回 0——预算断言循环先于覆盖检查执行，直接解引用
 * `familyBundles.<family>.gzipBytes` 会让未捕获堆栈抢在 stale-budget / 目录缺失
 * 诊断之前炸掉（接线 bug，判定函数正确也救不回）。缺失族的违规由
 * `familyBudgetCoverageViolations` 报告，这里只保证「读得到不炸」。
 */
function safeFamilyGzip(familyBundles, family) {
  return familyBundles[family]?.gzipBytes ?? 0
}

/**
 * --update-baseline 写基线守卫（纯函数）：存在结构性覆盖问题（族包缺档/残档、
 * dist/cdn 整体不可核对）时**禁止写基线**——产物缺失时安全 getter 返回 0，
 * 流程若继续走到 writeSection 会把 `cdnFamilies` 缺失 + `actualBytes: 0, pass: true`
 * 的坏基线写进入库，读基线的 stats:check / perf 文档生成全部跟着错。
 * 数值超预算**不**属结构性问题：超预算允许刷新基线（「如实记录当前实测」的
 * 既有行为保留），由预算行自身的 FAIL 输出与 JSON 的 pass 布尔如实记录。
 */
function updateBaselineBlocked(coverageProblems) {
  return coverageProblems.length > 0
}

/**
 * CDN 全量单文件（cdn.js + cdn.all.js）产物与预算接线判定（纯函数，--self-test 覆盖）：
 * 两份全量 IIFE 产物均须「产物在盘 + 预算档在册 + ceiling 天花板制 + headroomWarn 余量预警 + 正数 limit」。
 * 任一项缺失都报违规（fail closed）——防「产物漏构建 → 体积读数回落 0 → 预算 0 ≤ limit 假绿」
 * 或「新增档漏接 headroomWarn 余量预警」。cdn.js 既有档同样受本检查保护，不回退。
 */
function fullCdnBudgetViolations(budgets, artifacts) {
  const out = []
  for (const file of ['cdn.js', 'cdn.all.js']) {
    const label = `dist/${file}`
    const entry = budgets.find((b) => b.name === `${label} gzip`)
    if (!artifacts[file]) out.push({ file, reason: 'no-artifact' })
    if (!entry) {
      out.push({ file, reason: 'no-budget' })
      continue
    }
    if (entry.kind !== 'ceiling') out.push({ file, reason: 'not-ceiling' })
    if (entry.headroomWarn !== true) out.push({ file, reason: 'no-headroom-warn' })
    if (!(entry.limit > 0)) out.push({ file, reason: 'invalid-limit' })
  }
  return out
}

/**
 * cdn.js 贴线余量预警阈值（字节）：dist/cdn.js gzip 距档上限的余量（limit − actual）
 * 小于此值时，perf:size 输出醒目 WARN（预警不是失败，不触发预算 FAIL）。
 * 依据：一次性进基础链的能力批典型 2~6 KB（单组件本体 + i18n 文案 + 共享设施分摊），
 * 8 KB = 一批能力余量 + 缓冲；余量低于此值意味着下一批基础链能力大概率顶穿档上限。
 */
const CDN_HEADROOM_WARN_BYTES = 8 * 1024

/**
 * cdn.js 贴线余量预警判定（纯函数，--self-test 覆盖）：余量 ∈ [0, headroomWarn) 时
 * 返回余量字节数（出预警），否则返回 null。余量为负（已超预算）返回 null——超预算由
 * 预算断言自身的 FAIL 处理，本预警只管「贴线但未破」的预警区。
 */
function cdnHeadroomWarnBytes(actualBytes, limitBytes, headroomWarnBytes = CDN_HEADROOM_WARN_BYTES) {
  const headroom = limitBytes - actualBytes
  return headroom >= 0 && headroom < headroomWarnBytes ? headroom : null
}

/** 自测：`node scripts/perf/size.mjs --self-test`（不跑体积测量；`pnpm perf:size` 会先跑它，判定函数红绿两侧因此进 CI） */
function runSelfTest() {
  const results = []
  const check = (name, actual, expected) => {
    const ok = actual === expected
    results.push({ name, ok })
    console.log(`${ok ? 'PASS' : 'FAIL'} [self-test] ${name}${ok ? '' : `：期望 ${expected}，实得 ${actual}`}`)
  }
  // 任务 A：裸导入门禁
  check('相对导入放行', staticImportViolations("import './dep.js'", 'ui').length, 0)
  check('@oas-ui 工作区包放行', staticImportViolations("import { x } from '@oas-ui/core'", 'ui').length, 0)
  check('未声明裸导入报错', staticImportViolations("import pad from 'left-pad'", 'ui').join(','), 'left-pad')
  check('副作用裸导入报错', staticImportViolations("import 'polyfill-x'", 'ui').join(','), 'polyfill-x')
  check(
    'happy-dom 在 ui 包报错',
    staticImportViolations("import { Window } from 'happy-dom'", 'ui').join(','),
    'happy-dom',
  )
  check(
    'happy-dom 在 ssr 包放行（已声明例外）',
    staticImportViolations("import { Window } from 'happy-dom'", 'ssr').length,
    0,
  )
  check('node: 内建在 ssr 包放行', staticImportViolations("import { readFileSync } from 'node:fs'", 'ssr').length, 0)
  check(
    'node: 内建在浏览器包报错',
    staticImportViolations("import { readFileSync } from 'node:fs'", 'ui').join(','),
    'node:fs',
  )
  check(
    '字符串/属性名中的 from 不误报',
    staticImportViolations('n.setAttribute("data-from", t.task.id)\nconst v = el.getAttribute("from")', 'ui').length,
    0,
  )

  // 任务 B：L3 分层登记判定（红绿两侧；判定函数来自 lib/l3-registry.mjs，live dist 断言见主流程 3.2/3.3）
  {
    const TREG = [
      { id: 'tE', entry: 'data/table/edit', kind: 'capability', measured: true },
      { id: 'tA', entry: 'data/table/advanced', kind: 'helper', measured: true },
    ]
    const reasons = (violations) => violations.map((v) => `${v.item.id}:${v.reason}`).join(',')
    check('L1 包含：capability 在链内放行', l1InclusionViolations(TREG, ['p/ui/dist/data/table/edit/x.js']).length, 0)
    check('L1 包含：capability 缺席报 missing', reasons(l1InclusionViolations(TREG, [])), 'tE:missing')
    check(
      'L1 包含：helper 混入 union 报 leaked（capability 缺席一并报）',
      reasons(l1InclusionViolations(TREG, ['p/ui/dist/data/table/advanced/x.js'])),
      'tE:missing,tA:leaked',
    )
    check(
      'L1 包含：Windows 反斜杠路径归一后判定',
      l1InclusionViolations(TREG, ['p\\ui\\dist\\data\\table\\edit\\x.js']).length,
      0,
    )
    check(
      'L2 零泄漏：默认链含 edit 报 leaked',
      reasons(proLeakViolations(TREG, ['p/ui/dist/data/table/edit/index.js'])),
      'tE:leaked',
    )
    check('L2 零泄漏：默认链干净放行', proLeakViolations(TREG, ['p/ui/dist/data/table/index.js']).length, 0)
    // import 副作用声明 vs 源码（kind 只管打包包含策略，不代表有没有副作用）
    const TREG_SIDE = [
      { id: 'sideYes', entry: 'a', kind: 'helper', registersOnImport: true },
      { id: 'sideNo', entry: 'b', kind: 'helper' },
    ]
    const sideSrc = (entry) => ({ a: "registerTableCapability('x', () => {})", b: 'export const x = 1' })[entry] ?? null
    check('import 副作用：声明与源码一致放行', importSideEffectViolations(TREG_SIDE, sideSrc).length, 0)
    check(
      'import 副作用：声明 helper 无副作用但源码顶层注册 → 报错',
      importSideEffectViolations(
        [{ id: 'sideNo', entry: 'b', kind: 'helper' }],
        () => "registerTableCapability('x', () => {})",
      )
        .map((v) => `${v.item.id}:${v.declared}/${v.actual}`)
        .join(','),
      'sideNo:false/true',
    )
    check(
      'import 副作用：声明有副作用但源码无 → 报错',
      importSideEffectViolations(
        [{ id: 'sideYes', entry: 'a', kind: 'helper', registersOnImport: true }],
        () => 'export const x = 1',
      )
        .map((v) => `${v.item.id}:${v.declared}/${v.actual}`)
        .join(','),
      'sideYes:true/false',
    )
    check(
      '独立预算：measured 未测量/未预算报双违规',
      reasons(budgetCoverageViolations(TREG, ['tA'], ['tA'])),
      'tE:unmeasured,tE:no-budget',
    )
    check('独立预算：已测量已预算放行', budgetCoverageViolations(TREG, ['tE', 'tA'], ['tE', 'tA']).length, 0)
    // CDN 族包包含关系（真实静态图 = 族包 sourcemap 的构建输入 sources）
    {
      const TREG_FAM = [
        { id: 'tE', entry: 'data/table/edit', family: 'data', kind: 'capability', measured: true },
        { id: 'tA', entry: 'data/table/advanced', family: 'data', kind: 'helper', measured: true },
      ]
      const FAM_OK = { data: ['../../src/data/table/edit/index.ts', '../../src/data/table/index.ts'] }
      const famReasons = (violations) => violations.map((v) => `${v.item.id}@${v.family}:${v.reason}`).join(',')
      check('族包包含：capability 在族包构建输入放行', familyInclusionViolations(TREG_FAM, FAM_OK).length, 0)
      check(
        '族包包含：capability 缺席族包报 missing',
        famReasons(familyInclusionViolations(TREG_FAM, { data: ['../../src/data/table/index.ts'] })),
        'tE@data:missing',
      )
      check(
        '族包包含：helper 混入族包报 leaked',
        famReasons(
          familyInclusionViolations(TREG_FAM, { data: [...FAM_OK.data, '../../src/data/table/advanced/pivot.ts'] }),
        ),
        'tA@data:leaked',
      )
      check(
        '族包包含：sourcemap 不可解析（键存在但非数组）报 no-map',
        famReasons(familyInclusionViolations(TREG_FAM, { data: null })),
        'tE@data:no-map,tA@data:no-map',
      )
      check(
        '族包包含：Windows 反斜杠 sources 归一后判定',
        // 拼接构造盘符路径（约定守卫禁硬编码绝对路径字面量）
        familyInclusionViolations(TREG_FAM, { data: ['D:' + '\\repo\\packages\\ui\\src\\data\\table\\edit\\index.ts'] })
          .length,
        0,
      )
      check(
        '族包包含：条目缺 family 报 missing-family（不静默跳过）',
        famReasons(
          familyInclusionViolations([{ id: 'tN', entry: 'data/table/view', kind: 'helper', measured: false }], FAM_OK),
        ),
        'tN@null:missing-family',
      )
      check(
        '族包包含：未知 family 报 unknown-family（收集清单与登记表脱节）',
        famReasons(familyInclusionViolations(TREG_FAM, { other: [] })),
        'tE@data:unknown-family,tA@data:unknown-family',
      )
      check(
        '族包清单：registryFamilies 派生去重保序（缺 family 不产生族）',
        registryFamilies([{ family: 'b' }, { family: 'a' }, { family: 'b' }, { id: 'x' }]).join(','),
        'b,a',
      )
    }
    // render.env.happyDom 独立刷新（perf:size --update-baseline 不重写渲染测量数据）
    {
      const baseline = {
        render: {
          generatedAt: '2026-10-28',
          env: { runtime: 'node v26', happyDom: 'happy-dom@20.x', iterations: 100 },
          scenarios: { 'select-options-update': { medianMs: 4.9, p95Ms: 59.8 } },
          budgets: [{ id: 'select-options-update', budgetMs: 160 }],
        },
      }
      check('env 刷新：旧版本被更新', patchRenderHappyDom(baseline, 'happy-dom@21.0.3'), true)
      check('env 刷新：happyDom 已更新', baseline.render.env.happyDom, 'happy-dom@21.0.3')
      check('env 刷新：scenarios 原值未动', baseline.render.scenarios['select-options-update'].p95Ms, 59.8)
      check(
        'env 刷新：budgets/generatedAt 未动',
        `${baseline.render.generatedAt}/${baseline.render.budgets[0].budgetMs}`,
        '2026-10-28/160',
      )
      const same = { render: { env: { happyDom: 'happy-dom@21.0.3' }, scenarios: {} } }
      check('env 刷新：已一致时不动并返回 false', patchRenderHappyDom(same, 'happy-dom@21.0.3'), false)
      const noRender = { size: {} }
      check('env 刷新：无 render 节时不创建', patchRenderHappyDom(noRender, 'happy-dom@21.0.3'), false)
      check('env 刷新：无 render 节时基线未被改动', noRender.render, undefined)
    }
    // CDN 族包预算覆盖（红绿两侧；live dist 断言见主流程族包预算覆盖节）
    {
      const reasons = (violations) =>
        violations
          .map((v) => `${v.family}:${v.reason}`)
          .sort()
          .join(',')
      check('族包预算覆盖：两侧齐备放行', familyBudgetCoverageViolations(['a', 'b'], ['a', 'b']).length, 0)
      check(
        '族包预算覆盖：实测族缺档报 no-budget',
        reasons(familyBudgetCoverageViolations(['a', 'new'], ['a'])),
        'new:no-budget',
      )
      check(
        '族包预算覆盖：残档报 stale-budget',
        reasons(familyBudgetCoverageViolations(['a'], ['a', 'gone'])),
        'gone:stale-budget',
      )
      check(
        '族包预算覆盖：两侧同时脱节报双违规',
        reasons(familyBudgetCoverageViolations(['fresh'], ['stale'])),
        'fresh:no-budget,stale:stale-budget',
      )
      check('族包预算覆盖：空对空放行（无族包无档属一致）', familyBudgetCoverageViolations([], []).length, 0)
      // 预算 getter 安全化（接线修复的红绿两侧）：缺失族不抛错
      check('族包预算取值：缺失族安全返回 0（不抛 TypeError）', safeFamilyGzip({}, 'basic'), 0)
      check('族包预算取值：存在族取 gzipBytes', safeFamilyGzip({ basic: { gzipBytes: 5 } }, 'basic'), 5)
      // 写基线守卫（红绿两侧）：结构性覆盖问题阻塞、空数组放行
      check('写基线守卫：无结构性问题不阻塞', updateBaselineBlocked([]), false)
      check('写基线守卫：覆盖违规（残档）阻塞', updateBaselineBlocked(['stale-budget:workbench']), true)
      check('写基线守卫：覆盖违规（缺档）阻塞', updateBaselineBlocked(['no-budget:fresh']), true)
      check('写基线守卫：dist/cdn 目录缺失阻塞', updateBaselineBlocked(['no-cdn-dir']), true)
    }
    // 任务 C：cdn.js 贴线余量预警（mock 数据，不依赖 dist；红绿两侧临界值）
    {
      const CDN_LIMIT = 927 * 1024 // 949248 B，与 BUDGETS cdn.js 档同口径
      const CDN_ACTUAL = CDN_LIMIT - 4442 // 余量 4442 B ≈ 4.3 KB < 8 KB（保持原 4.3 KB 边界场景）
      check('cdn 余量预警：实测 4.3 KB 余量出预警', cdnHeadroomWarnBytes(CDN_ACTUAL, CDN_LIMIT), 4442)
      check('cdn 余量预警：余量恰 8 KB 不出预警（< 才预警）', cdnHeadroomWarnBytes(CDN_LIMIT - 8192, CDN_LIMIT), null)
      check('cdn 余量预警：余量 8 KB − 1 B 出预警', cdnHeadroomWarnBytes(CDN_LIMIT - 8191, CDN_LIMIT), 8191)
      check('cdn 余量预警：余量 0（恰好贴线）出预警', cdnHeadroomWarnBytes(CDN_LIMIT, CDN_LIMIT), 0)
      check('cdn 余量预警：余量 9 KB 不出预警', cdnHeadroomWarnBytes(CDN_LIMIT - 9 * 1024, CDN_LIMIT), null)
      check('cdn 余量预警：已超预算不出预警（FAIL 已覆盖）', cdnHeadroomWarnBytes(CDN_LIMIT + 1, CDN_LIMIT), null)
      check(
        'cdn 余量预警：自定义阈值参数生效（4 KB 阈值不覆盖 5 KB 余量）',
        cdnHeadroomWarnBytes(CDN_LIMIT - 5 * 1024, CDN_LIMIT, 4 * 1024),
        null,
      )
      check(
        'cdn 余量预警：同余量按默认 8 KB 阈值出预警',
        cdnHeadroomWarnBytes(CDN_LIMIT - 5 * 1024, CDN_LIMIT),
        5 * 1024,
      )
    }
    // CDN 全量双文件预算接线（cdn.js + cdn.all.js 产物与预算档双侧齐备、ceiling + headroomWarn 才放行）
    {
      const L = 925 * 1024
      const OK_B = [
        { name: 'dist/cdn.js gzip', kind: 'ceiling', headroomWarn: true, limit: L },
        { name: 'dist/cdn.all.js gzip', kind: 'ceiling', headroomWarn: true, limit: L },
      ]
      const BOTH_FILES = { 'cdn.js': true, 'cdn.all.js': true }
      const codes = (v) =>
        v
          .map((x) => `${x.file}:${x.reason}`)
          .sort()
          .join(',')
      check('全量双文件预算：两档齐备且接线完整放行', fullCdnBudgetViolations(OK_B, BOTH_FILES).length, 0)
      check(
        '全量双文件预算：cdn.all.js 产物缺失报 no-artifact（防 0 字节假绿）',
        codes(fullCdnBudgetViolations(OK_B, { 'cdn.js': true, 'cdn.all.js': false })),
        'cdn.all.js:no-artifact',
      )
      check(
        '全量双文件预算：cdn.all.js 缺档报 no-budget',
        codes(fullCdnBudgetViolations([OK_B[0]], BOTH_FILES)),
        'cdn.all.js:no-budget',
      )
      check(
        '全量双文件预算：cdn.all.js 误用 absolute 制式报 not-ceiling',
        codes(fullCdnBudgetViolations([OK_B[0], { ...OK_B[1], kind: 'absolute' }], BOTH_FILES)),
        'cdn.all.js:not-ceiling',
      )
      check(
        '全量双文件预算：cdn.all.js 漏接 headroomWarn 报 no-headroom-warn',
        codes(fullCdnBudgetViolations([OK_B[0], { ...OK_B[1], headroomWarn: false }], BOTH_FILES)),
        'cdn.all.js:no-headroom-warn',
      )
      check(
        '全量双文件预算：cdn.js 档漏接 headroomWarn 同样拦截（既有档不回退）',
        codes(fullCdnBudgetViolations([{ ...OK_B[0], headroomWarn: undefined }, OK_B[1]], BOTH_FILES)),
        'cdn.js:no-headroom-warn',
      )
      check(
        '全量双文件预算：limit 非正数报 invalid-limit',
        codes(fullCdnBudgetViolations([OK_B[0], { ...OK_B[1], limit: 0 }], BOTH_FILES)),
        'cdn.all.js:invalid-limit',
      )
    }
  }

  const failed = results.filter((r) => !r.ok)
  if (failed.length) {
    console.error(`[perf:size] self-test 失败 ${failed.length}/${results.length} 项`)
    process.exit(1)
  }
  console.log(`[perf:size] self-test 通过 ${results.length}/${results.length} 项`)
  process.exit(0)
}

if (process.argv.includes('--self-test')) runSelfTest()

// ---------- 预检：dist 必须先构建 ----------
if (!existsSync(join(UI_DIST, 'index.js'))) {
  console.error('[perf:size] packages/ui/dist 未构建，请先运行 `pnpm build` 再测体积。')
  process.exit(1)
}

// ---------- 1. 各包发布体积 ----------
console.log('=== 各包发布体积 ===')

/** dist 全部文件原始字节（发布物含 map/d.ts，体积口径之一） */
function dirTotalRaw(dir) {
  let total = 0
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) total += dirTotalRaw(full)
    else total += statSync(full).size
  }
  return total
}

/** 包内全部浏览器可加载 JS（不含 .map/.d.ts）的 raw/gzip 求和 */
function packageJsMeasure(pkgDir) {
  const files = collectJs(join(ROOT, 'packages', pkgDir, 'dist'))
  return measureFiles(files)
}

const uiDistTotal = dirTotalRaw(UI_DIST)
const uiJs = packageJsMeasure('ui')
const core = packageJsMeasure('core')
const i18n = packageJsMeasure('i18n')
const ssr = packageJsMeasure('ssr')
const icons = packageJsMeasure('icons')

const themeCss = readFileSync(join(ROOT, 'packages/theme/index.css'))
const theme = {
  rawBytes: themeCss.length,
  gzipBytes: gzip(themeCss),
  brotliBytes: brotli(themeCss),
}
// 动态流动感运行时（theme 包的可选 JS 层，独立预算档）
const glassFluid = readFileSync(join(ROOT, 'packages/theme/glass-fluid.js'))
const fluidJs = {
  rawBytes: glassFluid.length,
  gzipBytes: gzip(glassFluid),
  brotliBytes: brotli(glassFluid),
}
// 玻璃静态层 / 皮肤层（theme 包的可选 CSS 层，独立预算档）
const readCss = (name) => {
  const buf = readFileSync(join(ROOT, `packages/theme/${name}`))
  return { rawBytes: buf.length, gzipBytes: gzip(buf), brotliBytes: brotli(buf) }
}
const glassCss = readCss('glass.css')
const skinsCss = readCss('skins.css')
/** 可选层文件（不得泄漏进任何基础链闭包；见文末「可选层零泄漏」断言） */
const OPTIONAL_LAYER_FILES = ['packages/theme/glass-fluid.js', 'packages/theme/glass.css', 'packages/theme/skins.css']

// ui 全量入口链：`import '@oas-ui/ui'`（dist/index.js）的实际加载集合
const fullEntryGraph = collectGraph(join(UI_DIST, 'index.js'))
const fullEntry = {
  ...measureFiles(fullEntryGraph),
  fileList: fullEntryGraph.map((f) => relative(ROOT, f).replaceAll('\\', '/')),
}

// dist/cdn.js 单文件 IIFE bundle
const cdnBuf = readFileSync(join(UI_DIST, 'cdn.js'))
const cdn = {
  files: 1,
  rawBytes: cdnBuf.length,
  gzipBytes: gzip(cdnBuf),
  brotliBytes: brotli(cdnBuf),
}

// dist/cdn.all.js 单文件全量 IIFE bundle（与 cdn.js 同入口同管线；独立计量 + 独立预算档）。
// 缺失时读数置 0 但不放行——由 3.0b 的 fullCdnBudgetViolations 报 no-artifact 置 fail，预算行跳过（不假绿）。
const CDN_ALL_PATH = join(UI_DIST, 'cdn.all.js')
const cdnAllBuf = existsSync(CDN_ALL_PATH) ? readFileSync(CDN_ALL_PATH) : null
const cdnAll = cdnAllBuf
  ? {
      files: 1,
      rawBytes: cdnAllBuf.length,
      gzipBytes: gzip(cdnAllBuf),
      brotliBytes: brotli(cdnAllBuf),
    }
  : { files: 0, rawBytes: 0, gzipBytes: 0, brotliBytes: 0 }

// dist/cdn/<family>.js CDN 族包 bundle（自包含 IIFE，逐族单文件计量）。
// 收集清单 = dist/cdn 实际产物（新族包自动纳入计量）；预算覆盖由
// familyBudgetCoverageViolations fail closed（缺档/残档都报红，见 BUDGETS familyId 标签）。
const CDN_DIR = join(UI_DIST, 'cdn')
const familyBundles = {}
if (existsSync(CDN_DIR)) {
  for (const name of readdirSync(CDN_DIR)) {
    if (!name.endsWith('.js')) continue
    const buf = readFileSync(join(CDN_DIR, name))
    familyBundles[name.replace(/\.js$/, '')] = {
      files: 1,
      rawBytes: buf.length,
      gzipBytes: gzip(buf),
      brotliBytes: brotli(buf),
    }
  }
}

// ---------- 1.5 裸导入门禁（发布产物不得引入未声明的外部依赖） ----------
// 为什么必须显式报错：resolveSpec 只解析相对路径与 @oas-ui/*，外部裸导入一律返回 null，
// 图遍历会**静默跳过**——若 ui 链混入外部包，体积断言少算而不报红（门禁形同虚设）。
// 口径：允许相对导入、@oas-ui/* 工作区包、EXTERNAL_IMPORT_ALLOW 精确声明的例外；
// 其余裸导入 = FAIL，并列出说明符 + 文件。
// 覆盖边界：只查静态 import/export（与体积口径一致）；动态 import() 属运行时按需下载，不计入初始负载，
// 也不在本门禁范围。
function packageOfFile(file) {
  const rel = relative(join(ROOT, 'packages'), file).replaceAll('\\', '/')
  return rel.split('/')[0]
}

const publishedJs = [
  ...new Set([
    ...['ui', 'core', 'i18n', 'icons', 'ssr', 'next', 'nuxt'].flatMap((pkg) =>
      collectJs(join(ROOT, 'packages', pkg, 'dist'), ['.js', '.mjs', '.cjs']),
    ),
    join(ROOT, 'packages/theme/glass-fluid.js'),
  ]),
]

let fail = false
console.log('\n=== 裸导入门禁（发布产物：相对导入 + @oas-ui/* + 已声明例外） ===')
const importViolations = []
for (const file of publishedJs) {
  const pkg = packageOfFile(file)
  for (const spec of staticImportViolations(readFileSync(file, 'utf8'), pkg)) {
    importViolations.push({ file: relative(ROOT, file).replaceAll('\\', '/'), pkg, spec })
  }
}
if (importViolations.length) {
  fail = true
  for (const v of importViolations) {
    console.error(`FAIL [裸导入] ${v.file}：'${v.spec}'（所在包 @oas-ui/${v.pkg}）不是已声明外部依赖`)
  }
  console.error(
    '  未解析的依赖不会被计入体积（会少算而不报红）：改成相对/工作区导入，或在 EXTERNAL_IMPORT_ALLOW 声明并同步 docs/engineering.md',
  )
} else {
  console.log(`PASS 扫描 ${publishedJs.length} 个发布 JS 文件：无未声明外部依赖`)
}

// ---------- 1.6 CDN 默认文案完整性（回归锁，2026-10-31） ----------
// 旧 i18n 入口只有 re-export 语句：裸 `import '@oas-ui/i18n'` 在打包时整模块被摇掉，
// CDN 消费者拿到空 defaultMessages（全部 raw key）——现改为「值导入 + registerDefaultMessages」。
// 本断言锁定 dist/cdn.js 里确实带每个家族切片的文案（防未来再动 sideEffects / CDN alias 时复发）。
{
  const CDN_SLICE_FAMILIES = [
    'basic',
    'commerce',
    'conversation',
    'data',
    'feedback',
    'form',
    'framework',
    'layout',
    'navigation',
    'workbench',
  ]
  const cdnText = cdnBuf.toString('utf8')
  const missing = []
  for (const family of CDN_SLICE_FAMILIES) {
    try {
      const mod = await import(pathToFileURL(join(ROOT, 'packages/i18n/dist/slices', `${family}.js`)).href)
      const messages = mod[`${family}Messages`] ?? {}
      const [key, value] = Object.entries(messages)[0] ?? []
      if (!key) missing.push(`${family}：切片为空或未导出 ${family}Messages`)
      else if (typeof value !== 'string' || !cdnText.includes(value)) {
        missing.push(`${family}：${key} 的文案不在 dist/cdn.js`)
      }
    } catch (error) {
      missing.push(`${family}：无法读取 i18n 切片 dist（${String(error?.message ?? error).slice(0, 120)}）`)
    }
  }
  if (missing.length) {
    fail = true
    console.error(`FAIL [CDN 默认文案] ${missing.join('；')}`)
  } else {
    console.log('PASS [CDN 默认文案] 10 个家族切片的文案均在 dist/cdn.js')
  }
}

// ---------- 1.7 i18n 公共入口的注册调用（防「只副作用 import → 打包后文案全丢」） ----------
// 入口必须形成「值导入 + 显式 registerDefaultMessages 调用」的产物；纯副作用 import 会被
// 打包器按 sideEffects 摇掉（2026-10-31 实测：公共入口因此整体丢文案、渲染 raw key）。
{
  const idx = readFileSync(join(ROOT, 'packages/i18n/dist/index.js'), 'utf8')
  const calls = (idx.match(/registerDefaultMessages\(/g) ?? []).length
  if (calls < 10) {
    fail = true
    console.error(
      `FAIL [i18n 主入口] dist/index.js 只有 ${calls} 次 registerDefaultMessages 调用（应 ≥ 10）——公共入口默认文案会丢`,
    )
  } else {
    console.log(`PASS [i18n 主入口] dist/index.js 含 ${calls} 次显式注册调用（值导入，不依赖副作用）`)
  }
}

const packageRows = [
  ['@oas-ui/ui (dist 总大小)', `${fmtBytes(uiDistTotal)}`, '', ''],
  ['@oas-ui/ui (浏览器可加载 JS)', `${uiJs.files} 文件`, fmtKB(uiJs.rawBytes), fmtKB(uiJs.gzipBytes)],
  ['@oas-ui/ui (全量入口链)', `${fullEntry.files} 文件`, fmtKB(fullEntry.rawBytes), fmtKB(fullEntry.gzipBytes)],
  ['@oas-ui/ui (dist/cdn.js)', '1 文件', fmtKB(cdn.rawBytes), fmtKB(cdn.gzipBytes)],
  ['@oas-ui/ui (dist/cdn.all.js)', cdnAll.files ? '1 文件' : '缺失', fmtKB(cdnAll.rawBytes), fmtKB(cdnAll.gzipBytes)],
  ['@oas-ui/theme (index.css)', '1 文件', fmtKB(theme.rawBytes), fmtKB(theme.gzipBytes)],
  ['@oas-ui/core', `${core.files} 文件`, fmtKB(core.rawBytes), fmtKB(core.gzipBytes)],
  ['@oas-ui/i18n', `${i18n.files} 文件`, fmtKB(i18n.rawBytes), fmtKB(i18n.gzipBytes)],
  ['@oas-ui/icons', `${icons.files} 文件`, fmtKB(icons.rawBytes), fmtKB(icons.gzipBytes)],
  ['@oas-ui/ssr (Node 端)', `${ssr.files} 文件`, fmtKB(ssr.rawBytes), fmtKB(ssr.gzipBytes)],
]
console.log(`${'包'.padEnd(30)}${'文件'.padEnd(12)}${'raw'.padEnd(10)}gzip`)
for (const [name, files, raw, gz] of packageRows) {
  console.log(`${name.padEnd(30)}${files.padEnd(12)}${raw.padEnd(10)}${gz}`)
}

// ---------- 2. 单组件按需引入链 ----------
console.log('\n=== 单组件按需引入链（入口 + 依赖静态 import 闭包） ===')
const COMPONENT_ENTRIES = [
  { id: 'button', entry: 'basic/button', spec: '@oas-ui/ui/basic/button' },
  { id: 'table', entry: 'data/table', spec: '@oas-ui/ui/data/table' },
  // table/edit：注册型 L3（import 即注册编辑能力）；v2.6.4 起默认 table 不含 edit，
  // L1/CDN 显式包含——独立计量是「默认不含 edit/Pro」叙事的量化前提（L3 登记表驱动）
  { id: 'tableEdit', entry: 'data/table/edit', spec: '@oas-ui/ui/data/table/edit' },
  {
    id: 'tableStructuralRender',
    entry: 'data/table/structural-render',
    spec: '@oas-ui/ui/data/table/structural-render',
  },
  { id: 'tableAdvanced', entry: 'data/table/advanced', spec: '@oas-ui/ui/data/table/advanced' },
  { id: 'tableFormat', entry: 'data/table/format', spec: '@oas-ui/ui/data/table/format' },
  { id: 'tableView', entry: 'data/table/view', spec: '@oas-ui/ui/data/table/view' },
  { id: 'tableRange', entry: 'data/table/range', spec: '@oas-ui/ui/data/table/range' },
  { id: 'tableHistory', entry: 'data/table/history', spec: '@oas-ui/ui/data/table/history' },
  { id: 'tableDetail', entry: 'data/table/detail', spec: '@oas-ui/ui/data/table/detail' },
  // table 数据加工 helper 型 L3（细分职责拆包）：透视 / 值格式化 / 查询纯函数子路径
  { id: 'tablePivot', entry: 'data/table/pivot', spec: '@oas-ui/ui/data/table/pivot' },
  { id: 'tableAudit', entry: 'data/table/audit', spec: '@oas-ui/ui/data/table/audit' },
  { id: 'tableImport', entry: 'data/table/import', spec: '@oas-ui/ui/data/table/import' },
  { id: 'tableValueFormat', entry: 'data/table/value-format', spec: '@oas-ui/ui/data/table/value-format' },
  { id: 'tableQuery', entry: 'data/table/query', spec: '@oas-ui/ui/data/table/query' },
  { id: 'tableModel', entry: 'data/table/model', spec: '@oas-ui/ui/data/table/model' },
  { id: 'tableAutoHeight', entry: 'data/table/auto-height', spec: '@oas-ui/ui/data/table/auto-height' },
  // layout 家族 helper 型 L3：无限滚动 headless 控制器（不进 L1/layout 族包）
  {
    id: 'infiniteScroll',
    entry: 'layout/scroll-area/infinite',
    spec: '@oas-ui/ui/layout/scroll-area/infinite',
  },
  // data 家族 helper 型 L3：gantt / resource 纯函数子路径（不进 L1/data 族包，显式 import 按需函数）
  { id: 'ganttExport', entry: 'data/gantt/export', spec: '@oas-ui/ui/data/gantt/export' },
  { id: 'ganttEvm', entry: 'data/gantt/evm', spec: '@oas-ui/ui/data/gantt/evm' },
  { id: 'ganttAlap', entry: 'data/gantt/alap', spec: '@oas-ui/ui/data/gantt/alap' },
  { id: 'ganttRecurring', entry: 'data/gantt/recurring', spec: '@oas-ui/ui/data/gantt/recurring' },
  { id: 'resourceCost', entry: 'data/resource/cost', spec: '@oas-ui/ui/data/resource/cost' },
  { id: 'resourcePool', entry: 'data/resource/pool', spec: '@oas-ui/ui/data/resource/pool' },
  { id: 'resourceLoad', entry: 'data/resource/load', spec: '@oas-ui/ui/data/resource/load' },
  { id: 'resourceLevel', entry: 'data/resource/level', spec: '@oas-ui/ui/data/resource/level' },
  // commerce 家族 helper 型 L3（2026-11-26 L3 能力包批；不进 L1/commerce 族包，显式 import）
  { id: 'cartBatch', entry: 'commerce/cart/batch', spec: '@oas-ui/ui/commerce/cart/batch' },
  { id: 'filterPersist', entry: 'commerce/filter/persist', spec: '@oas-ui/ui/commerce/filter/persist' },
  { id: 'goodsListPaged', entry: 'commerce/goods-list/paged', spec: '@oas-ui/ui/commerce/goods-list/paged' },
  { id: 'form', entry: 'form/form', spec: '@oas-ui/ui/form/form' },
  // schema-form 受限表达式轨（parser + evaluator 独立预算档，L3 登记表驱动）
  { id: 'schemaFormExpr', entry: 'form/schema-form/expr', spec: '@oas-ui/ui/form/schema-form/expr' },
  { id: 'gantt', entry: 'data/gantt', spec: '@oas-ui/ui/data/gantt' },
  { id: 'jsonViewer', entry: 'data/json-viewer', spec: '@oas-ui/ui/data/json-viewer' },
  { id: 'diffViewer', entry: 'data/diff-viewer', spec: '@oas-ui/ui/data/diff-viewer' },
  { id: 'map', entry: 'data/map', spec: '@oas-ui/ui/data/map' },
  // data/map 二批独立子路径（钻取编排 / 气泡标注层）：注册 custom element 但不进全量入口
  // src/index.ts（tree-shaking 边界即批次边界），逐链独立预算档
  { id: 'mapDrill', entry: 'data/map/drill', spec: '@oas-ui/ui/data/map/drill' },
  { id: 'mapPoints', entry: 'data/map/points', spec: '@oas-ui/ui/data/map/points' },
  // data/map 三批独立子路径（世界投影 / TopoJSON 解码）：纯函数子路径，不注册 custom element
  // 也不进全量入口，逐链独立预算档（零组件依赖：链上只有 map-geometry 纯函数 + dev-warn）
  { id: 'mapProjections', entry: 'data/map/projections', spec: '@oas-ui/ui/data/map/projections' },
  { id: 'mapTopojson', entry: 'data/map/topojson', spec: '@oas-ui/ui/data/map/topojson' },
  // —— commerce 族逐链计量（2026-11-25 包体分级批首建：commerce 本体冻结大众功能集，
  // 逐链预算拦截膨胀；新增 L3 能力子路径另登记 l3-registry + 独立档） ——
  { id: 'commercePrice', entry: 'commerce/price', spec: '@oas-ui/ui/commerce/price' },
  { id: 'commerceSubmitBar', entry: 'commerce/submit-bar', spec: '@oas-ui/ui/commerce/submit-bar' },
  { id: 'commerceGoodsAction', entry: 'commerce/goods-action', spec: '@oas-ui/ui/commerce/goods-action' },
  { id: 'commerceCoupon', entry: 'commerce/coupon', spec: '@oas-ui/ui/commerce/coupon' },
  { id: 'commerceSku', entry: 'commerce/sku', spec: '@oas-ui/ui/commerce/sku' },
  { id: 'commerceAddress', entry: 'commerce/address', spec: '@oas-ui/ui/commerce/address' },
  { id: 'commerceInvoice', entry: 'commerce/invoice', spec: '@oas-ui/ui/commerce/invoice' },
  { id: 'commerceECard', entry: 'commerce/ecard', spec: '@oas-ui/ui/commerce/ecard' },
  { id: 'commerceCategory', entry: 'commerce/category', spec: '@oas-ui/ui/commerce/category' },
  { id: 'commerceTimeSelect', entry: 'commerce/time-select', spec: '@oas-ui/ui/commerce/time-select' },
  { id: 'commerceCart', entry: 'commerce/cart', spec: '@oas-ui/ui/commerce/cart' },
  { id: 'commerceOrderCard', entry: 'commerce/order-card', spec: '@oas-ui/ui/commerce/order-card' },
  { id: 'commerceProductCard', entry: 'commerce/product-card', spec: '@oas-ui/ui/commerce/product-card' },
  { id: 'commerceFilter', entry: 'commerce/filter', spec: '@oas-ui/ui/commerce/filter' },
  { id: 'commerceGoodsList', entry: 'commerce/goods-list', spec: '@oas-ui/ui/commerce/goods-list' },
  // —— 电商扩容二波轻量四件（2026-11-25 随批登记逐链预算档） ——
  { id: 'commerceSearchBar', entry: 'commerce/search-bar', spec: '@oas-ui/ui/commerce/search-bar' },
  { id: 'commerceLogistics', entry: 'commerce/logistics', spec: '@oas-ui/ui/commerce/logistics' },
  { id: 'commerceOrderList', entry: 'commerce/order-list', spec: '@oas-ui/ui/commerce/order-list' },
  { id: 'commerceMemberCard', entry: 'commerce/member-card', spec: '@oas-ui/ui/commerce/member-card' },
  // —— 复用决策基线五链（2026-11-25 复用基建配套批：select 链从未计量是复用估算错 3 倍的
  // 根因——共享内核下沉决策需要「宿主组件链真实体积」做输入，补齐 form/feedback/basic
  // 高频复用候选的逐链档；button 链既有条目在此前批次已登记，此处不重复） ——
  { id: 'select', entry: 'form/select', spec: '@oas-ui/ui/form/select' },
  { id: 'input', entry: 'form/input', spec: '@oas-ui/ui/form/input' },
  { id: 'picker', entry: 'form/picker', spec: '@oas-ui/ui/form/picker' },
  { id: 'bottomSheet', entry: 'feedback/bottom-sheet', spec: '@oas-ui/ui/feedback/bottom-sheet' },
]
const componentMeasures = {}
for (const { id, entry } of COMPONENT_ENTRIES) {
  const files = collectGraph(join(UI_DIST, entry, 'index.js'))
  const m = measureFiles(files)
  componentMeasures[id] = {
    entry,
    spec: `@oas-ui/ui/${entry}`,
    ...m,
    fileList: files.map((f) => relative(ROOT, f).replaceAll('\\', '/')),
  }
  console.log(
    `${id.padEnd(8)} ${fmtKB(m.rawBytes)} raw / ${fmtKB(m.gzipBytes)} gzip / ${fmtKB(m.brotliBytes)} brotli（${m.files} 文件）`,
  )
}

// ---------- 2.5 CDN 族包 bundle 逐族计量（自包含 IIFE，单文件） ----------
if (Object.keys(familyBundles).length) {
  console.log('\n=== CDN 族包 bundle（dist/cdn/<family>.js，自包含 IIFE 单文件） ===')
  for (const [family, m] of Object.entries(familyBundles)) {
    console.log(
      `${family.padEnd(14)} ${fmtKB(m.rawBytes)} raw / ${fmtKB(m.gzipBytes)} gzip / ${fmtKB(m.brotliBytes)} brotli`,
    )
  }
}

// ---------- 3. 预算断言 ----------
// 预算依据：2026-08-12 首测值上浮 ~15%（再取整，留出组件/图标增长的合理余量）。
// 2026-09-09 重定档：能力增强批次全量落地后实测值上浮 ~15%（天花板制：防灾难性膨胀，
// 随版本能力增长重定档是既定机制——预算注释的设计即此）。
// 量纲：字节。超预算 → FAIL 非零退出，CI 拦截。
const BUDGETS = [
  {
    // 全量类预算 = 天花板制（2026-08-23 定夺）：组件能力持续增强，体积随之增长属预期内行为，
    // 天花板只为防灾难性膨胀；达 90% 预警线提前亮黄，触发时启动瘦身评估或再定档。
    // 增长纪律由单组件链预算（绝对值制）与按需叙事守住。
    // kind 参与生成文档与 JSON 自洽校验（ceiling=天花板制 / absolute=绝对值制）。
    name: 'dist/cdn.js gzip',
    kind: 'ceiling',
    // 贴线预警口径：余量（limit − actual）< CDN_HEADROOM_WARN_BYTES（8 KB）时打醒目 WARN
    // （预警不是失败，不触发预算 FAIL）；8 KB = 一批基础链能力典型增量（2~6 KB）+ 缓冲
    headroomWarn: true,
    get: () => cdn.gzipBytes,
    limit: 927 * 1024, // 927 KB 天花板（2026-12-26 RTL 正确性修复批：resolveRtl helper + 首帧微任务收敛边际 +135 B gzip，926 KB 档余量仅 15 B 触档——用户拍板「体积不是大问题」，按归因重定档先例 +1 KiB，basis 记 RTL 修复归因；实测 948,344 B 余量 904 B）
    basis:
      '天花板制：v2.6.9 批（26 新组件 + schema-form V1a/V1b 全家）实测 775.4 KB 触前档 770 KB（schema-form 链 23.5KB + matrix/rank + commerce 10 件/time-select/drag 等累计增量真实；表达式轨已分离独立预算档——实测 2.9KB / 档 3.4KB）；交易链路 3 组件批（cart/order-card/product-card）+19.0KB 实测触 800 档，微调 810 KB（2026-11-24）；大数组虚拟化 + 上传体验批（form-list/array-table 虚拟滚动内核 + image-picker compress/EXIF 管线 + cropper 触控板缩放 + number-keyboard 长按连删）+9.3KB 实测 811.9 触 810 档，归因后微调 820 KB（2026-11-25）；电商扩容（oas-filter + oas-goods-list 两组件本体与复核修复 + commerce 增强子批交互收口叠加）+8.3KB 实测 820.2 触 820 档，归因后微调 830 KB（2026-11-25）；同日电商扩容二波（search-bar / logistics / order-list / member-card 轻量四件本体与 i18n 文案，union 基座共享不重计）实测 825.4 KB，仍在 830 KB 天花板内（90% 预警线已越过，随下批增长再评估重定档）。前档 800 KB 定档于 2026-11-23；再前档 770 KB 定档于 2026-10-08（665.4 KB 实测），再前档 730 KB（2026-10-07 / 628.7 KB 实测）；2026-12-01 重定档 840 KB：该批（table 插件机制 12 成员 Host API + oas-cell-context 九键协议 / address 1~10 级 + regionPath 双 key / form 内置 phone·email 规则 / input credit-card 预设 + 6 品牌图标 / card 语义 type）实测 831.7 KB 越 830 档——归因：本批 src 净增约 3.5k 行（data 1.9k / form 1.2k / commerce 0.3k）且 i18n 16 语言新增键，属真实能力增量而非重复代码；按「触档 → 归因 → 微调」节奏上调至 840 KB（约 1% 余量）；2026-12-04 无障碍收口批（table caption 表题通道 + 行重排单指针按钮组 + 列宽双击自适应，另含滚动锚行补偿与目标尺寸修正）实测 842.5 KB 越 840 档——归因：三通道均为新增交互能力（caption 独立同步通道与重入守卫、行按钮组与键盘同契约、列宽采样自适应）而非重复代码，属真实能力增量；按同节奏上调至 850 KB（约 0.9% 余量）；2026-12-15 浮层 portal 默认化与连带修复批后实测 858.96 KB 顶穿前档 850 KB（本批前已 847.6 KB 贴线，更早未发布批次累积）——归因：本批为真实能力增量与缺陷修复——浮层 portal 默认化（21+ 组件接入共享 overlay-portal：transform/filter/contain 捕获逃逸防护、主题变量转发、插槽桥接、焦点保全，共享设施多组件复用只计一次）+ sidebar 抽屉/flyout + tabs-manager + color-picker（会话/渐变拖动/WebKit Esc/IME）+ table 行高测量死锁修复，均非重复代码；按实测留约 2.4% 余量重定档 880 KB，预算门禁恢复贴线约束（90% 预警线随实测处于预警区，WARN 照实亮黄，沿先例口径如实记入）；2026-12-17 嵌入布局收口与 top-layer 试点批后实测 880.63 KB（901768 B）顶穿前档 880 KB——归因：浮层 Fullscreen 适配与 retarget、模态背景 inert（扁平树 slot 路径与模态内浮层不动点豁免）、全库 getViewportRect 可视带定位统一、modal/drawer/upload 默认 portal 与原生 top-layer 后端试点（dialog showModal / popover manual + surface 兼容）、sheet-max-height 统一解析，均为真实能力增量与缺陷修复而非重复代码，共享设施多组件复用只计一次；按实测留约 5.0% 余量重定档 925 KB，预算门禁恢复贴线约束（90% 预警线随实测处于预警区，WARN 照实亮黄，沿先例口径如实记入）；2026-12-24 i18n data 域切片收口批复核（review 修复批重测更正）：data 族组件入口全部改引各自域切片——聚合片仅 @oas-ui/i18n 根入口与测试消费，CDN 族包/全量链经组件入口域切片自注册（families/data.ts 全量 import 图已不含聚合片）；bypass 重建 dist/cdn.js 后实测 942758 B = 920.7 KB（前记 918.4 KB 系 9:31 旧产物、证据过期），较重建前记录 940470 B 净 +2288 B——归因：同树 inset 批 inset.js 纯函数模块随全量入口进 bundle（源 gzip 1176 B），余约 1.1 KB 为域切片迁移的模块结构差（11 域切片文件替代聚合 spread 进 bundle，单文件词典全局共享、域拆分本身近零成本，键集零变化）；仍在 925 KB 天花板内（余量约 4.3 KB，预警区 WARN 照实亮黄），limit 不动；2026-12-25 sidenav 批（新组件 oas-sidenav：Light-DOM 增强型站点导航链接树，进全量入口 + navigation 族包）后实测 945830 B = 923.7 KB（较改前基线 942758 B 净 +3072 B ≈ +2.7 KB，A/B 剥离法实测：临时摘除 sidenav 两条 import 重建同口径产物 943109 B，边际 +2721 B）——归因：组件本体 4 文件（index / oas-sidenav / render / sidenav-style，ESM 链逐文件 gzip 求和 4.4 KB，bundle 内 gzip 字典共享后边际 +2.7 KB），无 i18n 新键、chevron 复用内置图标路径；sidebar portal 宿主守卫修复（同日已入库批次，+351 B 含在改前基线与 A/B 基线两读数内）；余量收窄至 1.3 KB 触发贴线 WARN（非失败，沿先例口径如实记入），limit 不动；2026-12-25 内置图标主题三件套批（@oas-ui/icons 新增原创 sun/moon/monitor 三枚 SVG，内置集 54→57，全量 registry 内置于 cdn.js）：同环境 A/B 剥离法实测（vite build write:false 内存构建，以插件在内存中摘除 registry.ts 三键与三 import 得 A、不落地改源码；B 与 dist/cdn.js 逐字节一致）——不含三件套 A = 946693 B（924.50 KB），含三件套 B = 946909 B（924.72 KB），三件套边际增量 +216 B gzip（≈ +0.21 KB）/ +599 B brotli / +816 B raw（775 B 纯 SVG 源字符串 + registry 键与 import 接线；因 fill="none" stroke="currentColor" stroke-width="1.5" 等样板与既有 54 枚共享 bundle 压缩字典，压缩后边际远小于源字符数）——属真实内置图标能力增量而非重复代码。注：A 较 sidenav 首批基线记录 945830 B 高 +863 B，为基线录制后已入库的 sidenav tree-lines 批（971c7b157，非本批）带入的增量，不归入本批归因；B 仍在 925 KB 天花板内（余量 291 B ≈ 0.28 KB，贴线 WARN 照实亮黄、exit 0 非失败，收口若刷基线须以实态复测值为准），limit 不动；2026-12-25 无障碍焦点环收口批（8 组件 12 处 :focus-visible 焦点环由非法 outline 改回 box-shadow 并补 forced-colors 系统色实线 outline 兜底，含同日 anchor/dropdown 已入库修复累计）实测 dist/cdn.js 947214 B ≈ 924.92 KB，触前档 925 KB 余量仅剩 65 B 被顶穿——归因：基础无障碍焦点可见能力补齐（含高对比强制色兜底，非装饰性增量、非重复代码），8 组件本批对全量包边际净增 +79 B gzip（947135→947214 B）；用户拍板按「触档 → 归因 → 微调」重定档至 926 KB（948224 B，余量约 1 KB）',
  },
  {
    // CDN 双形态批一：dist/cdn.all.js = 全量 11 族单文件（与 cdn.js 同入口 src/index.ts、同 IIFE 构建管线），
    // v2.7.3 起先行可用；v2.8.0 起 cdn.js 切通用集后，全量单文件体积由本档独立看守。
    // 与 cdn.js 现有档互不替代；本档独立设 ceiling + headroomWarn 余量预警（首档 925 KB，现行口径见 limit 与 basis）。
    name: 'dist/cdn.all.js gzip',
    kind: 'ceiling',
    headroomWarn: true,
    get: () => cdnAll.gzipBytes,
    limit: 927 * 1024, // 927 KB 天花板（2026-12-26 RTL 批：与 cdn.js 同批经用户拍板同步重定档至 927 KB）
    basis:
      '天花板制（925 KB 同档口径）：与 cdn.js 语义等价，数值微差来自尾部 sourceMappingURL 注释行长度；2026-12-25 CDN 双形态批一首档（点式命名 cdn.all.js 为用户拍板定稿）——v2.7.3 起 cdn.all.js 与 cdn.js 同入口（src/index.ts）同管线（IIFE / minify / sourcemap 口径一致）双产物构建，真实浏览器探针验证 customElements.get 注册全集 256/256 双向差集均为 0、OASUI 导出键一致；构建实测去尾部 sourceMappingURL 行后两份 JS 逐字节一致，gzip 差仅 +4 B（注释行中 map 文件名 cdn.all.js.map 比 cdn.js.map 多 4 字符的压缩差；绝对字节随全仓源码变化浮动，以每次实测为准），属同义产物而非独立实现，故直接对齐 cdn.js 现行 925 KB 天花板与 headroomWarn 8 KB 余量预警口径（贴线 WARN 照实亮黄非失败，沿先例口径如实记入）；v2.8.0 cdn.js 切通用集后本档继续独立看守全量单文件体积，上限调整须按「触档 → 归因 → 微调」另行评审，不随 cdn.js 档联动放宽；2026-12-25 无障碍焦点环收口批实测本档 947218 B（与 cdn.js 差 +4 B sourceMappingURL 注释行长度）触 925 KB 首档——归因：8 组件 12 处焦点环 box-shadow 修复与 forced-colors 实线 outline 兜底的无障碍增量；经用户拍板与 cdn.js 同批同步重定档至 926 KB（同一决策两档同值）',
  },
  {
    name: '@oas-ui/ui 全量入口链 gzip',
    kind: 'ceiling',
    get: () => fullEntry.gzipBytes,
    limit: 1430 * 1024, // 1430 KB（2026-12-21 icon 远程 SVG 白名单消毒批微调：实测 1360.1 KB 顶穿前档 1360，归因后微调 1430 KB）
    basis:
      '天花板制：实测 gzip 984.6 KB（并入 workbench 构件族后），上浮约 15% 定档 1140 KB；前档 1080 KB 定档于 2026-10-07（917.7 KB 实测），再前档 1024 KB 定档于 2026-10-05（890.9 KB 实测）；2026-11-03 core 子路径导入批后实测 1015.4 KB（逐文件上界口径随子路径拆分的文件数微涨 +0.7 KB 属求和特性；真实 bundler 打包下非表单链普遍 -5.9~-6.7 KB）；2026-11-06 gantt 资源增强批（reassign/泳道缩略）+1.2 KB 与 scheduler resource-timeline 视图批 +2.7 KB 后实测 1027.9 KB，触前档预警线（1024）——双批增量均为新视图/新引擎的合理增长，上浮定档 1180 KB（余量约 15%）；2026-11-24 schema-form V2 批 1（array-table 容器 + 行操作共用机制 + 行数快照/受控缩容）后实测 1188.5 KB，顶穿前档 1180——增量为真实新组件与新契约（共享行操作实现只计一次），按实测上浮约 4% 重定档 1240 KB；2026-11-25 电商扩容首波（oas-filter 筛选栏 + oas-goods-list 商品列表容器）后实测 1244.0 KB 顶穿前档 1240——边际增量 ≈ +11 KB（两组件本体与 i18n 文案，core/i18n 基座共享不重计），按实测微调 1255 KB；同日电商扩容二波（search-bar / logistics / order-list / member-card 轻量四件）后实测 1257.4 KB 顶穿前档 1255——边际增量 ≈ +12.0 KB（1257.4−1245.4，四组件本体与 i18n 文案，基座共享不重计），按实测微调 1270 KB；2026-12-02 table 对齐三件套（列级 sorter/树形懒加载/声明式 rules）+ 虚拟列表读屏通道批（select 族 live region/焦点委托 + option.announce 16 语言）后实测 1272.3 KB 顶穿前档 1270——边际增量 ≈ +14.9 KB（1272.3−1257.4，三件套模型/校验/占位行与读屏通道本体及 i18n 文案，core/i18n 基座共享不重计），按实测微调 1285 KB；2026-12-15 浮层 portal 默认化与连带修复批后实测 1299.72 KB 顶穿前档 1285——边际增量 ≈ +10 KB（本批前全量入口链已贴线：浮层 portal 默认化 21+ 组件接入共享 overlay-portal 设施——transform/filter/contain 捕获逃逸防护 + 主题变量转发 + 插槽桥接 + 焦点保全，多组件复用只计一次；其余为 sidebar 抽屉/flyout + tabs-manager + color-picker（会话/渐变拖动/WebKit Esc/IME）与 table 行高测量死锁修复，均为真实能力增量与缺陷修复而非重复代码），按实测留约 2.3% 余量重定档 1330 KB，预算门禁恢复贴线约束（90% 预警线随实测处于预警区，WARN 照实亮黄，沿先例口径如实记入）；2026-12-18 浮层默认 portal 统一与模态上下文收口批（5 浮层组件 + breadcrumb + menubar 默认 portal、模态子浮层生命周期级联、`collectLogicalPortalHosts` 单源复用）后实测 1334.0 KB 顶穿前档 1330——增量为真实能力接线与缺陷修复而非重复代码，共享设施多组件复用只计一次；按实测留约 1.9% 余量微调 1360 KB，WARN 照实亮黄，沿先例口径如实记入；commerce 逐链预算已独立建立（commerce* 档位）；2026-12-21 icon 远程/插槽 SVG 白名单消毒批（新增 shared/svg-sanitize：XML inert 解析 + 元素/属性白名单 + CSS 反转义 + HTML5 驼峰调整表 + 实体/深度防护，修 DOM XSS 与在途竞态）后实测 1360.1 KB 顶穿前档 1360——归因：安全消毒设施随 icon 入链（已剔除 25 条非白名单死映射，无冗余可清），属真实安全缺陷修复而非重复代码；按实测留约 5.1% 余量重定档 1430 KB，WARN 照实亮黄，沿先例口径如实记入；2026-12-24 i18n data 域切片收口批（data 域 5→11：resource/scheduler/jsonViewer/diffViewer/kanban/image 建域）后实测 1376.4 KB / 674 文件（较改前基线 1406151 B 净 +3283 B ≈ +3.2 KB / +6 文件）——review 修复批实测拆解更正（旧记「全为拆分税」失实，与 map basis 拆解口径一致）：+1176 B 为同树 inset 批 inset.js 纯函数模块（data/map 基础链新增，单文件 gzip）；+2139 B 为 6 个新域切片逐文件 gzip 求和（resource 320 / scheduler 350 / jsonViewer 426 / diffViewer 368 / kanban 318 / image 357——各域独立成词典的增量，跨文件 gzip 去重损失随域数微增，拆分税只落在这一段）；-260 B 为聚合壳 data.js 移出全量图（data 族入口全量迁域切片后组件图不再引聚合片）；余约 +228 B 为既有 5 域键集再平衡微增（gantt 域 resource 12 键归位 core 域等）；文件 +6 = 新增 inset.js 与 6 域切片、聚合壳出图 -1；真实 bundler 单文件打包近零成本（bypass 重建 dist/cdn.js 实测 942758 B = 920.7 KB、净 +2288 B，归因见 cdn.js 档），limit 不动；2026-12-25 内置图标主题三件套批（@oas-ui/icons 54→57）：icons/register 全量表入全量入口链，链文件 678→681（+3 新图标模块 sun.js/moon.js/monitor.js）并扩充 icons/dist/registry.js 与 icons/dist/icons/index.js；同环境 A/B 剥离实测（同一链文件集合摘除三件套接线与 3 新模块求和对比）A = 1415524 B（678 文件），B = 1416232 B = 1383.0 KB（681 文件），三件套净增量 +708 B gzip（≈ +0.69 KB，+3 文件）——拆解：3 个新模块逐文件 gzip 求和 +654 B，registry.js + icons/index.js 键与 import 接线 +54 B（逐文件 gzip 上界口径无跨文件字典共享，故高于 cdn.js 单 bundle 边际 +216 B）；A 较基线记录 1414409 B 高 +1115 B 为基线录制后已入库批次（sidenav tree-lines 等）的同环境 dist 漂移，非本批引入。仍远低于 1430 KB 上限，limit 不动',
  },
  {
    name: '@oas-ui/ui/basic/button 链 gzip',
    kind: 'absolute',
    componentId: 'button',
    get: () => componentMeasures.button.gzipBytes,
    limit: 30 * 1024, // 30 KB（2026-10-12 重定档：dev-warn 统一告警通道入链，实测 26.7 KB）
    basis:
      '实测 gzip 26.7 KB（2026-10-12：dev-warn 统一告警通道（101 处 console.warn 迁移，含模块本体）+ 当批行为修复增量；此前 25.0 KB 为图标库 opt-in 后口径），上浮约 12% 定档 30 KB；前档 29 KB 定档于 2026-10-08（25.0 KB 实测），再前档 39 KB 定档于 2026-10-05（33.5 KB 实测，含全量图标注册表）；2026-11-03 core 子路径导入批后实测 19.5 KB（内部源码改走 core 模块子路径绕开 barrel，button 值链只携带 oas-element/escape/config-context）',
  },
  {
    name: '@oas-ui/ui/data/table 链 gzip',
    kind: 'absolute',
    componentId: 'table',
    get: () => componentMeasures.table.gzipBytes,
    limit: 103 * 1024, // 103 KB（2026-12-20 portal 桥接事件回传批：实测 98.0 KB 顶穿前档 97 KB，归因后微调 103 KB）
    basis:
      '实测 gzip 66.2 KB（v2.6.4 默认入口 = 基础表格，不含 edit；链含 core 骨架 + virtual-list + i18n + pagination + 列设置/导出/移动降级与展示集快照，不含编辑器族），上浮约 12% 定档 74 KB；前档 108 KB 为默认入口含 edit 口径；2026-11-03 core 子路径导入批后实测 60.7 KB（绕开 barrel 不再连带 form-element+escape 虚重，回落至预警线以下）；2026-11-14 行模型数据层接线批后实测 73.0 KB（前测 70.7 KB，+2.3 KB / +5 文件），触前档预警线——增量为 preserveModules 拆分税（headless 公开面与组件同源接线，model-core 实现文件随组件链拆分入链；真实 bundler 单 bundle 打包下为中性或更小，同 2026-11-03 core 子路径批先例），同源搬迁无真实代码增量，上浮约 15% 重定档 84 KB；2026-11-15 server 分组批后实测 76.1 KB（前档 75.0，+1.1 KB：请求协议 groupBy/分组行分区接线/组行双形态渲染与层级折叠），顶穿前预警线 75.6，按实测上浮约 12% 重定档 85 KB（预警线恢复有效）；2026-11-15 渲染组织批后实测 77.1 KB（前档 76.1，+1.0 KB：render-chunk 分批渲染接线——首帧 chunk + rAF 追加 + 代次守卫），顶穿前预警线 76.5，按实测上浮约 12% 重定档 87 KB（预警线恢复有效）；2026-11-16 缺口补齐续批 + 列虚拟×server 分组兼容后实测 78.6 KB（前档 77.9，+1.5 KB：缓冲上界淘汰/空值组/宿主合计行 + 组行列窗口兼容），按实测上浮约 12% 重定档 88 KB（预警线恢复有效）；2026-11-27 插件机制接线批（.plugins 实例注入运行时 + 宿主 API 懒构造）后实测 80.4 KB（预警线 79.2 首次越过：+1.4 KB 为插件运行时接线与契约实现；按「接线相对增量 ≤ +1.5 KB」的预算口径达标，绝对基线含渲染签名税修复批同值写入 +0.3 KB 先行），触预警线归因在此记录、暂不重定档（档内余量 7.6 KB）；2026-11-29 单元格右键菜单协议（oas-cell-context 派发 + 委托监听 + 占位行 payload，随 oas-table 本体入链）后实测 80.8 KB（+0.4 KB；预警线 79.2 仍在预警区，档内余量 7.2 KB，暂不重定档）；2026-12-15 浮层 portal 默认化与连带修复批后实测 88.2 KB 顶穿前档 88（本批前 85.7 KB，+2.5 KB：共享 overlay-portal 设施随链入链——transform/filter/contain 捕获逃逸防护 + 主题变量转发 + 插槽桥接 + 焦点保全，多组件复用只计一次；table 行高测量死锁修复属缺陷修复而非重复代码），按实测留约 4.3% 余量重定档 92 KB，预算门禁恢复贴线约束（90% 预警线随实测处于预警区，WARN 照实亮黄，沿先例口径如实记入）；2026-12-16 跨 portal 上下文保活与浮层宿主表面适配批后实测 92.2 KB（94445 B）顶穿前档 92 KB——归因：core/config-context 逻辑锚点与逻辑子树上溯 + floating 新增 getViewportRect（可视视口 offset 夹取）+ overlay-portal 全屏 retarget/焦点保持与打印隐藏随链入链，属真实能力接线与缺陷修复而非重复代码，共享设施多组件复用只计一次；按实测留约 5.2% 余量重定档 97 KB（WARN 照实亮黄，沿先例口径如实记入）；2026-12-20 portal 桥接插槽事件回传与双绑定去重批后实测 98.0 KB（100390 B）顶穿前档 97 KB——归因：shared/overlay-portal 新增桥接子树冒泡事件逻辑回传（原生冒泡事件与本库 oas-* 事件清单、影子感知语义路径与 target 保留、懒挂接与全屏迁移补偿）+ 新增零依赖叶子模块 shared/portal-event-origin（桥接根账本与嵌套克隆压平溯源）+ outside-dismiss 同派发链去重，属真实缺陷修复而非重复代码，共享设施多组件复用只计一次；按实测留约 5.1% 余量重定档 103 KB（WARN 照实亮黄，沿先例口径如实记入）；2026-12-23 i18n data 域切片细分批后实测 98326 B = 96.0 KB / 55 文件（较改前基线 101103 B 净 -2777 B / -2.71 KB）——归因：data 家族大切片（218 键）按组件域细分（gen-slices.mjs DATA_KEY_DOMAINS 映射单一真相源），主入口改引 table 域切片（table/dynamicInput 25 键）替代全量聚合片，链上不再携带 gantt/resource/chart/map/core 域键；分页文案（pagination.*）仍由链内 navigation/pagination 入口副作用导入注册，运行时覆盖不变（i18n-entry-registration 静态测试守卫）；limit 不动；2026-12-26 D2 减重批②（C1a computeVirtualWindow 共享叶子化 + C4 type-cell 抽离降压，limit 不动）后实测 94931 B = 92.71 KiB / 55 文件（较改前基线 98420 B / 55 文件净 -3489 B / -3.41 KiB）——归因：① C1a 把定高纯函数 computeVirtualWindow 从 oas-virtual-list.ts 迁至零依赖新叶子 data/virtual-list/virtual-window.ts（oas-virtual-list.ts 原路径转发公开导出不变，oas-table.ts 改引叶子），oas-virtual-list.js（4004 B gz，组件类/样式在 table 零消费）与仅被它引用的 json-array.js（240 B gz）出默认链，新增 virtual-window.js（298 B gz）入链；② C4 为核文件行数 ratchet 降压把尾部 type 列默认渲染纯函数块抽至新叶子 type-cell.ts（1470 B gz，oas-table.js 减 1014 B gz，拆分税净 +456 B gz），使 oas-table.ts countSourceLines 由 8331 降至 8152（-179 行，core-growth 上限 8336 不动、余量 5→184 行），且未触 portalOn/getAttr（api 面零漂移）；C4 拆分税使净降幅 -3489 B 距 90% 预警线 94925 B 仅高 6 B，WARN 照实亮黄（非 FAIL，档内余量 10541 B ≈ 10.29 KiB，较基线 7052 B 净增 3489 B）；cdn.js / cdn.all.js 磁盘实测 948414 / 948417 B（较批①后 948533 / 948537 B 各 -119 / -120 B，均 < 927 KiB 上限，贴线 WARN 态不变）',
  },
  {
    // table/model：helper 型 L3（headless 数据层入口壳 + model-core 实现分离）。
    // 2026-11-14 首次独立定档：组件同源接线批（过滤→排序→分页切片→分组→展平→可见集
    // 纯函数管道；组件与公开面共享同一份实现），入口路径无属性触发面不进 L1/族包。
    name: '@oas-ui/ui/data/table/model 链 gzip',
    kind: 'absolute',
    componentId: 'tableModel',
    get: () => componentMeasures.tableModel.gzipBytes,
    limit: 6 * 1024, // 6 KB（2026-11-15 重定档：server 分组批后实测 5.0 KB，分区纯函数公开面增量）
    basis:
      'helper 纯函数子路径，按需引入；首档 2026-11-14：实测 gzip 4.3 KB / 8 文件（入口壳转发 1 + 行模型管道实现 7：过滤解析/匹配 + 排序状态解析与类型感知比较器 + 分页切片三态 + 分组展平 + 可见集 + 管道入口 computeRowModel；oas-table 组件同源 import 同一份实现，组件侧消费不重复计体积），上浮约 16% 定档 5 KB；2026-11-15 server 分组批后实测 5.0 KB（前档 4.3，+0.8 KB / +1 文件：server-group.ts 分区纯函数 partitionServerGroupRows/groupAggregateValue + visible 层级折叠增强 + FlatRow.aggregates 类型），上浮约 20% 定档 6 KB；2026-12-26 D2 减重批③（computeRowModel 实现叶子化，limit 6 KiB 不动）后实测 5506 B = 5.38 KiB / 9 文件 / raw 11302 B（较基线 5790 B / 9 文件 / raw 12113 B 净 -284 B gz，链文件数不变）——归因：computeRowModel 实现原居 model-core/index.ts，而 index.ts 同为 vite 入口（产物含 19 名 re-export 桶样板共 818 B gz），data/table/model/index.js 仅为 computeRowModel 即把整份 model-core/index.js 拉进按需链；现将 computeRowModel 与 EMPTY_SET 逐字迁至同目录纯叶子 model-core/pipeline.ts（仅引 ./group.js ./paginate.js ./visible.js 与 type ./types.js），index.ts 改纯再导出桶（19 值导出 + 16 类型导出清单与公开 data/table/model/index.d.ts 100% 不变），rolldown 将消费者 import 直达实现叶子，使 model-core/index.js 桶（818 B gz）出链、新叶子 pipeline.js（534 B gz）入链（另入口壳 index.js raw +3 B 文件内 gzip 微差合计 -284 B）；默认 table 链（94931 B）、tableEdit 链与 cdn.js / cdn.all.js（948414 / 948417 B）实测均 0 B 变化；实测低于 90% 预警线 5530 B（差 24 B），WARN 解除恢复 PASS，纯桶守卫见 same-origin-guard.test.ts ⑥',
  },
  {
    // table/edit：注册型 L3（L1/CDN 含、默认 table 不含）。2026-10-28 首次独立定档：
    // 此前 edit 混在「默认入口含 edit」的旧 table 档里，默认入口去 edit 后没有独立档，
    // L3 登记表（lib/l3-registry.mjs）要求 measured L3 必须有独立预算档。
    name: '@oas-ui/ui/data/table/edit 链 gzip',
    kind: 'absolute',
    componentId: 'tableEdit',
    get: () => componentMeasures.tableEdit.gzipBytes,
    limit: 147 * 1024, // 147 KB（2026-12-20 portal 桥接事件回传批：实测 139.8 KB 顶穿前档 139 KB，归因后微调 147 KB）
    basis:
      '实测 gzip 89.7 KB / 43 文件（首次独立计量：链含 edit 控制器 + 编辑器族 + select/switch 浮层编辑通道 + i18n；edit 链大于默认 table 链是「编辑器族依赖浮层组件」的合理结果，也正是默认入口不含 edit 的原因）；2026-11-06 重定档 105 KB（实测 94.0×1.12≈105）：首档后多批增量已把实测推到 94.0，原预警线 93.6 被日常增量常态化顶穿、WARN 失焦，按实测上浮 12% 重定；2026-11-15 server 分组批后实测 106.0 KB（前档 105，+1.0 KB：oas-table 本体 server 分组协议接线——detail.groupBy/buildGroupRow 双形态/层级折叠判定），前预警线 94.5 已被日常增量常态化顶穿（WARN 失焦），按实测上浮约 12% 重定档 120 KB（预警线恢复有效 108 KB）。首档→现档主要增量来源（已归因汇总，均为 oas-table 本体随链进入 edit 链的合理增长）：行高批（多行单元格三件套 + 虚拟截断/wrap 三态）、结构渲染批（structural-render 七槽壳接线）、print 感知（打印媒体口径）、无限滚动 + cursor 分页接线（appendRows/装载缓冲/load-more 协议）、server 分组批接线（groupBy/组行双形态渲染）；2026-12-05 a11y 备案三项批后实测 120.2 KB（前档 120，+0.2 KB：行拖拽手柄 roving 单停靠——渲染尾收敛/focusin 跟随/↑/↓ 移焦/键盘分支 + handleRovingActive 单点判定；scroll-padding 改 CSS 变量通道 syncStickyScrollPad + 三条渲染尾接线 + onWrapResize 重测），贴近预算上限且新档预警线（109.8）随即被顶穿（WARN 失焦，沿 2026-11-15 先例口径如实记入），重定档 122 KB（增量与渲染管线紧耦合、外置有跨模块时序风险，守卫测试已锁行为）；2026-12-13 手势参数层批后实测 122.7 KB（前档 122，+0.7 KB：edit 链含 select 浮层编辑通道，其移动形态由 oas-bottom-sheet 承载列表浮层——本批 bottom-sheet 接入 shared/gesture 速度采样与落定判定、detents 档位实现、16 语言档位播报文案，随上游宿主链传导至 edit 链），属真实交互能力增量而非重复代码，按实测上浮约 2% 重定档 125 KB（预警线 112.5 KB）；2026-12-15 浮层 portal 默认化与连带修复批后实测 127.6 KB 顶穿前档 125（本批前 124.0 KB，+3.6 KB：oas-table 本体浮层 portal 接线 + 上游 select/bottom-sheet portal 传导随宿主链入链，属真实能力接线与缺陷修复而非重复代码；共享 overlay-portal 设施多组件复用只计一次），按实测留约 3.4% 余量重定档 132 KB，预算门禁恢复贴线约束（90% 预警线随实测处于预警区，WARN 照实亮黄，沿先例口径如实记入）；2026-12-16 跨 portal 上下文保活与浮层宿主表面适配批后实测 132.4 KB（135535 B）顶穿前档 132 KB——归因：config-context 逻辑子树 + floating getViewportRect 可视视口偏移夹取 + overlay-portal 全屏 retarget/焦点保持与打印隐藏 + bottom-sheet/select 键盘感知随编辑浮层链入链，属真实能力接线与缺陷修复而非重复代码；按实测留约 5.0% 余量重定档 139 KB（WARN 照实亮黄，沿先例口径如实记入）；2026-12-20 portal 桥接插槽事件回传与双绑定去重批后实测 139.8 KB（143167 B）顶穿前档 139 KB——归因：随编辑浮层链入链的共享 overlay-portal 桥接事件逻辑回传 + shared/portal-event-origin 叶子模块 + outside-dismiss 同派发链去重 + popover/popconfirm/bottom-sheet 宿主双绑定守卫（与默认 table 链同源设施，多组件复用只计一次），属真实缺陷修复而非重复代码；按实测留约 5.1% 余量重定档 147 KB（WARN 照实亮黄，沿先例口径如实记入）；2026-12-24 i18n data 域切片收口批后实测 140.1 KB（较改前基线 143.7 KB 净 -3.6 KB）——归因：edit 入口改引 table 域切片（table/dynamicInput 25 键）替代全量聚合片（218 键）；16 个跨族键由闭包内其他族切片运行期覆盖（review 修复批逐键实测更正，旧记 6 键不全）：form 族 13（select.search / select.placeholder / select.empty / select.create / select.remove / select.noMatch / input.clear / option.announce / schemaForm.minLength / schemaForm.maxLength / schemaForm.pattern / form.valueMissing / loading.loading，经闭包内 form/select 与 form/switch 副作用入口注册的 form 族切片覆盖——校验缺省文案 form.valueMissing 与 schemaForm.* 三键在链内 oas-table-edit.ts 宿主侧 t() 消费，余为 select 浮层编辑通道本体文案）+ feedback 族 3（bottomSheet.detentFull / bottomSheet.detentHalf / bottomSheet.detentLabel，经 form/select 移动形态承载的 feedback/bottom-sheet 入口注册的 feedback 族切片覆盖）（i18n-entry-registration 静态测试守卫，覆盖判据实测零缺口），limit 不动；2026-12-26 D2 减重批①（isTruthyCell 共享叶子归位）后实测 89665 B = 87.56 KiB / 62 文件（较改前 143734 B / 81 文件净 -54069 B / -52.80 KiB）——归因：oas-table-edit.ts 曾为复用 checkbox 真值判定从 ./oas-table.js 值导入 isTruthyCell，把宿主核心（38955 B gz）连同样式/导出/model-core 等 18 个独占文件（合计 19 文件 54101 B gz）拖进 edit L3 闭包，偏离「能力包 → 共享叶子 → 宿主核心」既定依赖方向（ROW_INTERACTIVE_EXCLUSION / rowKeyValue 同先例）；现将 isTruthyCell 本体移入已有零依赖共享叶子 oas-table-interactive.ts（oas-table.ts 保留内部 import 消费、不再兼容再导出，isTruthyCell 单一事实源居叶子），edit 侧改引该叶子后 19 个宿主核心文件全部出链（净 -54069 = -54101 - 8 + 40：19 文件出链 -54101 B、存量 oas-table-edit.js -8 B、oas-table-interactive.js +40 B）；90% 预警线 135475 B 不再触及，WARN 解除恢复 PASS（档内余量 60863 B ≈ 59.44 KiB）；默认 table 链 55 文件数不变（+9 B），cdn.js / cdn.all.js 磁盘实测 948533 / 948537 B（较改前各 +189 B，均 < 927 KiB 上限，贴线 WARN 态不变），limit 不动；2026-12-26 D2 减重批② C1a 连带订正：computeVirtualWindow 本体抽至 virtual-window.ts 纯叶子并由 oas-virtual-list.ts 转发后，链内 oas-select → data/virtual-list/index.js → oas-virtual-list.js 闭包新增加载 virtual-window.js 叶子（298 B gz），同时 oas-virtual-list.js 内函数体缩减抵消部分字节，实测由 89665 B / 62 文件（87.56 KiB）变为 89849 B / 63 文件（87.74 KiB，+182 B / +1 文件）——属共享叶子抽离的 preserveModules 逐文件求和拆分税，limit 147 KiB 不动，仍远低于 90% 预警线 135475 B（PASS 无 WARN）',
  },
  {
    // table/auto-height：注册型 L3（row-auto-height 逐行动态行高）。首档 2026-11-04：
    // 运行时仅依赖能力注册表 + dynamic-height 几何模块（core/oas-table 类型导入编译期擦除）。
    name: '@oas-ui/ui/data/table/auto-height 链 gzip',
    kind: 'absolute',
    componentId: 'tableAutoHeight',
    get: () => componentMeasures.tableAutoHeight.gzipBytes,
    limit: 2.8 * 1024, // 2.8 KB（2026-11-04 首档：实测 2.0 KB，上浮约 40% 取整）
    basis:
      '注册型 L3（逐行动态行高：HeightCache 前缀和几何 + RO 生命周期 + 收缩轮询），按需引入；首档 2026-11-04：实测 gzip 2.0 KB / 1.8 KB brotli / 3 文件（能力注册表 + dynamic-height 几何 + 本模块；core/oas-table 为类型导入编译期擦除——table 本体消费方自带），上浮约 40% 定档 2.8 KB；核心判空钩子（row-geometry 锚定数学 + 几何接缝）随默认 table 链计亚 KB 常数',
  },
  {
    // table/structural-render：注册型 L3（L1/CDN data 族含、默认 table 不含）。轻量委托能力——
    // 只引能力注册表不引 table 本体（host 由注册表工厂注入），链 ≈ 注册表 + 委托模块。
    name: '@oas-ui/ui/data/table/structural-render 链 gzip',
    kind: 'absolute',
    componentId: 'tableStructuralRender',
    get: () => componentMeasures.tableStructuralRender.gzipBytes,
    limit: 1.2 * 1024,
    basis:
      '注册型 L3（结构级渲染四槽委托：headerRow/headerCell/bodyRow/bodyCell），按需引入；首档 2026-11-04：实测 gzip 649 B / 2 文件（能力注册表 + 委托控制器，零生命周期、零组件依赖——table 本体由消费方自带），上浮约 40% 取整定档 1.2 KB',
  },
  {
    name: '@oas-ui/ui/form/form 链 gzip',
    kind: 'absolute',
    componentId: 'form',
    get: () => componentMeasures.form.gzipBytes,
    limit: 29 * 1024, // 29 KB（2026-10-07 重定档；2026-10-29 动态 label observer 后实测 29692 B / 上限 29696 B，余量 4 B——全库最危险预算）
    basis:
      '实测 gzip 29692 B / 预算 29696 B（余量仅 4 B，全库最危险档；链含 core + i18n；四批合并后 25.6 KB 上浮约 15% 定档 29 KB，前档 28 KB 定档于 2026-10-05 24.8 KB 实测）。预算上限不抬高：2026-10-29 新增外部 label 动态 observer 后已饱和，后续 form 链任何扩展前必须先评估/瘦身或按流程重新定档，禁止把余量当常量；2026-11-03 core 子路径导入批后实测 16.8 KB（绕开 barrel，余量恢复充裕，但预算上限仍按上述纪律不自行抬高）',
  },
  {
    // schema-form 受限表达式轨（parser + evaluator）：L3 登记表（lib/l3-registry.mjs）要求
    // measured 条目必须有独立计量与独立预算档。
    name: '@oas-ui/ui/form/schema-form/expr 链 gzip',
    kind: 'absolute',
    componentId: 'schemaFormExpr',
    get: () => componentMeasures.schemaFormExpr.gzipBytes,
    limit: 4.6 * 1024, // 4.6 KB（2026-11-24 重定档：表达式函数库 20 个 + 宿主优先 devWarn 后实测 4.11 KB，前档 3.4 KB）
    basis:
      '受限表达式轨（parser + evaluator）独立计量：按需链为单文件实现（粘性正则单遍词法 + Pratt 递归下降 + 解析期闭包求值 + 冻结函数库 + 宿主函数注册表，零第三方依赖，不拉 path.js）。2026-11-23 首测：实测 gzip 2.90 KB / 7.0 KB raw / 1 文件。设计稿目标 ≤2.5 KB 未达成——已做两轮瘦身（AST 改为解析期闭包、词法改粘性正则单遍、路径占位校验本地化以免连带 path.js 进链），仍差约 0.4 KB：差距来自仓库体积口径为「逐文件 gzip 上界 + 未压缩 dist」与完整中文诊断文案；继续压到 2.5 KB 需把诊断文案降级为 ASCII 错误码（错误信息在调用层拼装）或收窄通配读值能力。按实测上浮约 17% 定档 3.4 KB；2026-11-23 用户已批按实测定档收口（PRD 口径同步为「实测定档 3.4 KB」），超原 2.5 KB 设计目标部分登记在组件 README「已知差距」。2026-11-24 V2 批 2：函数库扩到 20 个（文本 5 + 数学 4 + 日期 2，含 formatDate 冻结 token 拼装与 dateAdd 单位表）+ 宿主优先 devWarn 通道（新增 dev-warn 共享模块入链，链文件数 1 → 2），实测 gzip 4.11 KB / 10.0 KB raw / 2 文件——增量全部是真实函数实现与告警通道（无冗余可清：函数表以 [min,max,fn] 元组形式已是最紧凑表达），按实测上浮约 12% 重定档 4.6 KB；预警线恢复有效（4.05 KB）；2026-12-26 D2 减重批③ 逐文件复读归因（源码零改动，limit 4.6 KiB 不动）：链实测 4332 B gz / 10648 B raw / 2 文件（expr/index.js 4096 B + dev-warn.js 236 B），高于 90% 预警线 4239 B 共 93 B；本批内存 A/B 实测多组行为与文案完全等价的改写（内联单次调用包装 negate / toNumberOr、sum 去单元素临时数组并内联 numbers、toDate 同构分支合并、返回结果去 spread 拷贝、formatDate 元组表改字典表）单点/组合净收益仅 -0 ~ -44 B gz（组合实测 4288~4295 B，仍高于预警线 49~56 B），互有抵消不足解除预警；更大杠杆即首档已记录的「中文诊断文案改 ASCII 错误码」或「收窄通配读值能力」，分别改变公开错误文案与功能边界，按减重不改功能/公开面纪律不采用；dev-warn 为统一告警通道不复制内联。故如实保留现状 WARN（4332 <= limit 4710 预算断言 PASS），limit 不动',
  },
  {
    name: '@oas-ui/ui/data/gantt 链 gzip',
    kind: 'absolute',
    componentId: 'gantt',
    get: () => componentMeasures.gantt.gzipBytes,
    limit: 80 * 1024, // 80 KB（2026-11-03 再定档：pool 超配检测 + 资源负荷视图两个 opt-in 特性增量）
    basis:
      'v2.6.2 定档 70 KB → 2026-11-03 定档 75 KB（P2 审计无冗余）→ 2026-11-03 定档 80 KB：其后增量全部已归因真实特性——pool 超配检测 +2.2 KB（静态引 resourcePool + 检测/事件/tooltip）、show-resource-load 负荷面板 +2.9 KB（shared 实现本体 1.74 + 渲染/CSS 1 + i18n 3 键 0.15，@oas-ui/ui/data/resource/load helper 档独立计量 1.8 KB）；2026-11-02 P2 式归因审计结论继续有效（无冗余）；2026-11-03 core 子路径导入批后实测 62.3 KB——此前「core barrel 上界口径产物真实可摇除」已由「内部源码直走 core 模块子路径绕开 barrel」取代，非表单链实测普遍 -5.9~-6.7 KB。预警线 72 KB；下次扩展仍须先归因评估；2026-12-23 i18n data 域切片细分批后实测 76856 B = 75.1 KB / 28 文件（较改前基线 79417 B 净 -2561 B / -2.50 KB）——归因：主入口改引 gantt 域切片替代全量聚合片（218 键）；同日 review 修复批复核：经独立审实测 gantt 运行期 import 闭包命中 0 个 resource.* 键（12 个 resource 键全由 oas-resource 组件消费，gantt 链携带 resource 本体的唯一路径是 pool 的 type-only import、运行期擦除），resource 前缀从 gantt 域归位 core 域——gantt 域定稿 30 键 = data 大切片运行期口径 ~13.8%（此前 42 键/~19.5% 口径含未消费的 resource 12 键，归因失实已修正），复核实测 76719 B = 74.9 KB / 28 文件（较细分批再 -137 B，链上仅携带 slices/data/gantt 30 键域切片）；域映射与覆盖性由 gen-slices DATA_KEY_DOMAINS + i18n-entry-registration 静态测试守卫；limit 不动；2026-12-26 D2 减重批② C1a 白赚订正（gantt 组件源码零改动）：computeVirtualWindow 本体抽至共享叶子 virtual-window.ts 并由 oas-virtual-list.ts 转发后，gantt 主入口经纯再导出解析直接消费叶子，组件模块 oas-virtual-list.js 与仅随它加载的 json-array.js 从 gantt 链出链，实测由 76719 B / 28 文件降至 72179 B / 27 文件（白赚 -4540 B，raw 降至 243696 B），limit 80 KiB 不动',
  },
  {
    name: '@oas-ui/ui/data/json-viewer 链 gzip',
    kind: 'absolute',
    componentId: 'jsonViewer',
    get: () => componentMeasures.jsonViewer.gzipBytes,
    limit: 35 * 1024, // 35 KB：实测 gzip 31.5 KB（core + i18n + 组件，无第三方运行时），上浮约 10%
    basis:
      '实测 gzip 31.5 KB（链含 core + i18n + 树模型/虚拟窗口/工具栏/搜索/复制/复制浮层；无第三方运行时、无图标全量注册），上浮约 10% 定档 35 KB；PRD 目标 ≤32 KB；2026-11-03 core 子路径导入批后实测 22.8 KB（绕开 barrel）；2026-12-24 i18n data 域切片收口批后实测 25.5 KB（较改前基线 29.3 KB 净 -3.8 KB）——归因：入口改引 jsonViewer 域切片（16 键）替代全量聚合片（218 键），limit 不动',
  },
  {
    name: '@oas-ui/ui/data/diff-viewer 链 gzip',
    kind: 'absolute',
    componentId: 'diffViewer',
    get: () => componentMeasures.diffViewer.gzipBytes,
    limit: 34 * 1024, // 34 KB：实测 gzip 29.9 KB（core + i18n + 自研 Myers/折叠/并排），上浮约 14%
    basis:
      '实测 gzip 30.6 KB（链含 core + i18n + 自研 Myers 行级差异/词级高亮/折叠/并排/虚拟窗口；无第三方 diff 依赖、无图标全量注册），上浮约 11% 定档 34 KB；PRD 目标 ≤32 KB；2026-11-03 core 子路径导入批后实测 21.3 KB（绕开 barrel）；2026-12-24 i18n data 域切片收口批后实测 23.6 KB（较改前基线 27.4 KB 净 -3.8 KB）——归因：入口改引 diffViewer 域切片（12 键）替代全量聚合片（218 键），limit 不动',
  },
  {
    name: '@oas-ui/ui/data/map 链 gzip',
    kind: 'absolute',
    componentId: 'map',
    get: () => componentMeasures.map.gzipBytes,
    limit: 28 * 1024, // 28 KB：实测 gzip 24.7 KB（core + i18n + 组件本体），上浮约 13%
    basis:
      'oas-map 数据地图一批 MVP 首档 2026-12-23：实测 gzip 25289 B = 24.7 KB / 15 文件（链含 core + i18n registry + slices/data + element-locale 基座；组件本体 4 文件 5876 B = 5.7 KB——墨卡托投影/path 生成/色阶纯函数 + 组件，数据帧 px 直出 + ResizeObserver 重渲染，i18n slices/data 为 data 族共享切片随族内组件复用），上浮约 13% 定档 28 KB；二批（钻取编排/气泡标注层）与三批（投影选项/TopoJSON 输入）为独立子路径另立档，不进本档（tree-shaking 边界即批次边界）。2026-12-23 二批接线后复核：基础链新增 project() 公共方法 + oas-map-render 事件（约 +0.1 KB，公共 API 与覆盖层协作的最小增量），实测仍在档内；2026-12-23 round-2 修复批复核：三批投影选项批的基础链侧增量（投影注册表 registerMapProjection/resolveMapProjection/mercatorRaw 内置注册 + 组件 resolveRawProjection 属性解析与回落告警路径）与 project()/oas-map-render 接线合计 +514 B，实测 gzip 25803 B = 25.2 KB / 15 文件——仍在 28 KB 档内但已贴预警线 25.2 KB（28×0.9），无冗余可清（注册表是 projections 子路径按名切换的机制本体），如实记录；下次基础链扩展须先归因评估；2026-12-23 i18n data 域切片细分批：data 聚合片改为域切片聚合壳（向后兼容，键集不变）后本链 +922 B——拆分税实测拆解：逐文件求和口径的框架性常量约 90 B + 聚合壳模块本体（5 个域切片 import/spread 转发）约 180 B + 逐文件词典共享损失约 650 B（原单文件词典按 gzip 字典跨键去重，拆 6 文件后各域独立成字典），实测 26725 B = 26.1 KB / 20 文件——WARN 照实亮黄如实记录，limit 不动；本组件下批迁 map 域切片后可回收该拆分税；2026-12-24 i18n data 域切片收口批（兑现上句）：入口改引 map 域切片（5 键）替代聚合壳，实测 24.5 KB（较改前基线 26759 B 净 -1.7 KB）——拆分税全额回收，回落到预警线 25.2 KB 之下（WARN 解除），limit 不动；2026-12-24 inset 插图小窗批归因（上句 24.5 KB = 25038 B 实测为同树两批叠加值）：本批基础链新增 inset 纯函数模块（inset.js 单文件 1176 B gzip——配置归一/区域矩形独立投影帧/区域要素过滤/主图指示框几何，零 DOM 依赖 SSR 客户端同构）+ 组件接线（insets property 归一与 once 告警 / regionPathHtml 主图小窗共用构建器 / renderInsetWindows 小窗渲染 / 点击 detail inset 字段 / map-area+insets 模板容器 / CSS 角位 token 样式），inset 增量合计约 +2.0 KB；叠加态拆解：域切片收口回收约 -3.7 KB、inset 增量约 +2.0 KB、净 -1.7 KB（与上句净值一致）——inset 进基础链属核心属性口径（印刷地图 inset 通用机制，任何区域/宿主场景可用），无冗余可清，28 KB 档内余量约 3.6 KB，limit 不动',
  },
  {
    name: '@oas-ui/ui/data/map/drill 链 gzip',
    kind: 'absolute',
    componentId: 'mapDrill',
    get: () => componentMeasures.mapDrill.gzipBytes,
    limit: 32 * 1024, // 32 KB：实测 gzip 28.6 KB，上浮约 12%
    basis:
      'oas-map 二批钻取编排首档 2026-12-23：实测 gzip 29296 B = 28.6 KB / 18 文件（链 = map 基础链全量 + drill 编排层：层级栈纯函数 + 组件本体 + i18n 三键——组合件形态随 import ../index.js 携带基础链，与族包/全量入口解耦），上浮约 12% 定档 32 KB；预警线 28.8 KB；2026-12-23 round-2 修复批复核：基础链注册表/解析路径增量（+514 B）随 import ../index.js 传导进 drill 链（共享 i18n 切片不重复计），实测 gzip 29740 B = 29.0 KB / 18 文件——触预警线 28.8 KB（WARN 照实亮黄），仍在 32 KB 档内；drill 编排层自身无新增冗余，增量全部来自基础链传导；下次扩展须先归因评估；2026-12-24 i18n data 域切片收口批：drill 入口同步改引 map 域切片，实测 28.3 KB（较改前基线 29740 B 净 -0.7 KB），回落到预警线 28.8 KB 之下（WARN 解除），limit 不动；2026-12-24 inset 插图小窗批（基础链 inset 模块随 import ../index.js 传导进本链，与域切片收口同树叠加）：实测 28977 B = 28.3 KB / 19 文件——传导净效应为负（inset 约 +2.0 KB 被域切片收口回收约 -3.7 KB 部分抵消后仍净降），预警线以下维持，limit 不动',
  },
  {
    name: '@oas-ui/ui/data/map/points 链 gzip',
    kind: 'absolute',
    componentId: 'mapPoints',
    get: () => componentMeasures.mapPoints.gzipBytes,
    limit: 18.5 * 1024, // 18.5 KB：实测 gzip 16.2 KB，上浮约 14%
    basis:
      'oas-map 二批气泡标注层首档 2026-12-23：实测 gzip 16599 B = 16.2 KB / 11 文件（松耦合链：core + i18n registry + slices/data + element-locale 基座 + color-scale 纯函数复用 + 半径映射纯函数 + 组件本体；**不含 map 组件本体**——目标地图经 map property 松耦合传入，localName 判定 + import type 类型通道），上浮约 14% 定档 18.5 KB；预警线 16.7 KB',
  },
  {
    name: '@oas-ui/ui/data/map/projections 链 gzip',
    kind: 'absolute',
    componentId: 'mapProjections',
    get: () => componentMeasures.mapProjections.gzipBytes,
    limit: 2.2 * 1024, // 2.2 KB：实测 gzip 1.87 KB，上浮约 18%
    basis:
      'oas-map 三批世界投影选项首档 2026-12-23：实测 gzip 1910 B = 1.87 KB / 2 文件（纯函数链：projections 入口（等矩形 + Natural Earth 伪圆柱标准多项式 + import 即注册）+ map-geometry 注册表与投影帧；零组件依赖、零第三方运行时），上浮约 18% 定档 2.2 KB；预警线 1.98 KB',
  },
  {
    name: '@oas-ui/ui/data/map/topojson 链 gzip',
    kind: 'absolute',
    componentId: 'mapTopojson',
    get: () => componentMeasures.mapTopojson.gzipBytes,
    limit: 2.1 * 1024, // 2.1 KB：实测 gzip 1.83 KB，上浮约 15%
    basis:
      'oas-map 三批 TopoJSON 输入首档 2026-12-23：实测 gzip 1875 B = 1.83 KB / 2 文件（纯函数链：topoToGeo 入口（arcs delta 解码 + 量化 transform 反解 + 负索引弧段反向拼接 + Polygon/MultiPolygon + properties 透传 + devWarn 容错）+ dev-warn 通道；**不含 map-geometry**——GeoFeature 类型走 import type 构建期擦除，零组件依赖、零第三方运行时），上浮约 15% 定档 2.1 KB；预警线 1.89 KB；2026-12-23 round-2 边角修复批（decodeArcs 非有限坐标守卫 + 嵌套 GeometryCollection 拒绝 + 环独立点口径对齐 ringToPath + objectName trim 查表）+73 B，实测 gzip 1948 B = 1.90 KB / 2 文件——微超预警线 1.89 KB（WARN 照实亮黄）、仍在 2.1 KB 档内；增量全部为容错守卫与口径对齐（无冗余可清），如实记录',
  },
  {
    name: '@oas-ui/theme index.css gzip',
    kind: 'absolute',
    get: () => theme.gzipBytes,
    limit: 4 * 1024, // 4 KB（2026-10-05 重定档：skins.css 皮肤层变量 + 阴影精修，实测 3.52 KB）
    basis:
      '实测 gzip 3.52 KB（skins 皮肤层变量族 + 阴影双层精修后），上浮约 15%；前档 3.5 KB 定档于 2026-09-15（3.0 KB 实测）',
  },
  {
    name: '@oas-ui/theme glass-fluid.js gzip',
    kind: 'absolute',
    get: () => fluidJs.gzipBytes,
    limit: 9.5 * 1024, // 9.5 KB（2026-10-31 复核重定档：逐文件复读无冗余可清，实测 8278 B，利用率 85.1%）
    basis:
      '实测 gzip 8.0 KB（B 档 + 修复批：注册表 + 注入样式表并入运行时——ui 包相应减少同量玻璃规则体；高光层改「surface 背景之上、文字之下」，补 .box 基态/命中成对、isolation:isolate、z-index:-1、禁用守卫（含链接形态 aria-disabled，且同时 background/box-shadow:none）、实心按钮 hover 高光 + 按压边缘内描边（:where 归零特异性）、全根观察 + 帧内 prune 防泄漏）。2026-10-31 复核：把派生式生成器烘焙成静态字面量实测只省 108 B（不值得牺牲「派生防漂移」），无操作三元 7 B、HIT_SELECTORS 函数包装 0 B —— 无冗余可清；前档 8.5 KB 时利用率 95.1%、×1.10 档会让实测距预警线只差 16 B，故按实测上浮 17.5% 重定档 9.5 KB（利用率 85.1%，预警线恢复有效）。再次加功能前先做包体评估。前档 4.5 / 4 KB 首次定档于 2026-10-07（3.6 / 2.97 KB 实测）（指针镜面高光运行时：监听/命中/坐标/rAF/守卫/清理）',
  },
  {
    name: '@oas-ui/theme glass.css gzip',
    kind: 'absolute',
    get: () => glassCss.gzipBytes,
    limit: 6 * 1024, // 6 KB（可选玻璃静态层，首次定档 2026-10-08；本次实测 3516 B）
    basis:
      '本次实测 gzip 3516 B（2026-10-29；玻璃静态层新增 switch 轨道加深 token 后复核：surface 半透明 token + 折光边 + 阴影 + switch mix；独立可选，不进 union），保留 6 KB 上限',
  },
  {
    name: '@oas-ui/theme skins.css gzip',
    kind: 'absolute',
    get: () => skinsCss.gzipBytes,
    limit: 2 * 1024, // 2 KB（可选皮肤层，首次定档 2026-10-08；实测约 0.91 KB）
    basis: '实测 gzip 约 0.91 KB（皮肤层变量族：预设色板皮肤档；独立可选，不进 union），上浮定档 2 KB',
  },
  {
    name: '@oas-ui/ui/data/table/advanced 链 gzip',
    kind: 'absolute',
    componentId: 'tableAdvanced',
    get: () => componentMeasures.tableAdvanced.gzipBytes,
    limit: 12 * 1024, // 12 KB（2026-11-15 修复批重定档：数据层缓存批定档 11 KB 时误按 10342 B 记实测；修复批复核实测并计入本批增量（分组键维度 + epoch + LRU 上界 + ttlMs 守卫）= 10962 B——按实测上浮约 12% 定档 12288 B（利用率 89.2%），预警线 11059 恢复有效）
    basis:
      '首档 2026-10-25：实测 7.0 KB 上浮约 14% 定档 8 KB。2026-10-28 收口：视觉适配器协议批使链增至 8146 B（余量仅 46 B 触顶）；无行为变化瘦身（公式解析器 class → 模块函数，消除产物方法名税）后实测 8011 B。2026-10-31 复核重定档：逐文件复读 8 个模块（formula 2317 / windowed 1996 / pivot 1097 / query 851 / conditional 565 / history 490 / clipboard 363 / index 332），无可无行为变化清除的冗余（最大可清项 evaluateFormula 仅 19 B 且属公开导出，geometrySummary 的 try/catch 25 B 属已声明防御路径）；2.2% 余量已无预警意义，按实测上浮 15% 重定档 9 KB（利用率 86.9%）。2026-11-14 重定档 9.5 KB：createServerSource 重复创建守卫引入共享 dev-warn（236 B，统一告警通道，dev 提示、生产静默）——宿主同时使用 table 主链时 dev-warn 已被包含，advanced 侧真实增量为 0；再次扩展前必须先做包体评估或瘦身。2026-11-15 数据层缓存重构定档 11 KB：server-rows-cache 签名/TTL/在途合并纯逻辑 596 B + 缓存接线（fresh/陈旧/复用/正常四路 + SWR 背景控制器 + purge/destroy）487 B——缓存功能集固有体量，无行为变化瘦身空间（评估 60-120 B 不足）；动态拆分规避计量已否决（属规避且默认启用语义下首屏时序复杂化）；定档时误按 10342 B 记实测（缓存批交割时点实测 10585 B，原预警线 10138 已被顶穿、WARN 失焦）。2026-11-15 同批修复批（交叉审 R1-R3 + ttlMs 0/非法值守卫：分组键维度 + epoch 写缓存分层 + LRU 上界/过期即删，较 10585 B +377 B）后复核实测 10962 B，按实测上浮约 12% 重定档 12 KB（12288 B，利用率 89.2%，预警线 11059 恢复有效）',
  },
  {
    name: '@oas-ui/ui/data/table/format 链 gzip',
    kind: 'absolute',
    componentId: 'tableFormat',
    get: () => componentMeasures.tableFormat.gzipBytes,
    limit: 6 * 1024, // 6 KB（2026-10-25 首次定档：实测 4.7 KB）
    basis: '实测 gzip 4.7 KB（条件格式 capability + 规则引擎，无表单控件；不进入 table 默认链），上浮约 27% 定档 6 KB',
  },
  {
    name: '@oas-ui/ui/data/table/view 链 gzip',
    kind: 'absolute',
    componentId: 'tableView',
    get: () => componentMeasures.tableView.gzipBytes,
    limit: 1.5 * 1024, // 1.5 KB（2026-10-25 首次定档：实测 0.6 KB）
    basis: '实测 gzip 1.0 KB（完整视图快照 + 可配置 key 的持久化适配器，无 table 运行时依赖），上浮定档 1.5 KB',
  },
  {
    name: '@oas-ui/ui/data/table/range 链 gzip',
    kind: 'absolute',
    componentId: 'tableRange',
    get: () => componentMeasures.tableRange.gzipBytes,
    limit: 15 * 1024, // 15 KB（2026-11-05 重定档：fill-handle 批 +1.2 KB 实测 13.4，90% 预警线 13.5）
    basis:
      '实测 gzip 12181 B（range/index 9715 = 选区控制器本体，未内联 table 运行时；window-data 840 / interactive 626 / clipboard 363 / capability 340 / row-key 297），其中 662 B 为本链未使用的导出（window-data 534 / clipboard 128），真实消费者构建经 tree-shaking 不携带，故真实量级约 11.5 KB。2026-10-31 复核：唯一可去重项是 findRowPath 与 indexRowPaths 的双实现（69 B），低于瘦身阈值；旧宿主视图签名回退（30 B）无测试覆盖但属 getDisplaySnapshot? 兼容契约，保留。按实测上浮 13.5% 重定档 13.5 KB（利用率 88.1%）',
  },
  {
    name: '@oas-ui/ui/data/table/history 链 gzip',
    kind: 'absolute',
    componentId: 'tableHistory',
    get: () => componentMeasures.tableHistory.gzipBytes,
    limit: 4 * 1024,
    basis:
      '实测 gzip 3.4 KB（撤销/重做栈 + 受控记录/事务 + oas-edit 行键/原类型回写 + 树形子行递归 + 交互宿主穿透），上浮约 18% 定档 4 KB',
  },
  {
    name: '@oas-ui/ui/data/table/detail 链 gzip',
    kind: 'absolute',
    componentId: 'tableDetail',
    get: () => componentMeasures.tableDetail.gzipBytes,
    limit: 4.5 * 1024,
    basis:
      '实测 gzip 3805 B（detail/index 2882 / interactive 626 / row-key 297，无未用导出虚高）。2026-10-31 复核：唯一重复实现是 isInputTarget 与 isInteractiveEvent（排除清单已含 input/select/textarea/[contenteditable]），实测仅 60 B；其余（内联 findIndex / activeEscapeClose 冗余状态）合计 ≤25 B。无冗余可清，按实测上浮 18% 重定档 4.5 KB（利用率 82.6%）',
  },
  // —— table 数据加工 helper 型 L3（细分职责拆包）：透视 / 值格式化 / 查询 ——
  {
    name: '@oas-ui/ui/data/table/pivot 链 gzip',
    kind: 'absolute',
    componentId: 'tablePivot',
    get: () => componentMeasures.tablePivot.gzipBytes,
    limit: 1.75 * 1024,
    basis:
      'helper 纯函数子路径，按需引入；首档 2026-11-03：实测 gzip 1276 B / 1 文件（二维透视矩阵：行列分组 + 5 种聚合 + 多值指标展列 + 可选合计行/列/全表，单文件零依赖），上浮约 40% 取整定档 1.75 KB',
  },
  {
    name: '@oas-ui/ui/data/table/audit 链 gzip',
    kind: 'absolute',
    componentId: 'tableAudit',
    get: () => componentMeasures.tableAudit.gzipBytes,
    limit: 0.75 * 1024,
    basis:
      'helper 型 L3（审计记录器：订阅 oas-edit 事件流，行 key × 列 环形记录旧值→新值+时间戳；与 history 撤销栈正交，不回放不撤销，内存环形不做持久化）；首档 2026-11-04：实测 gzip 470 B / 1 文件（类型导入零运行时依赖），上浮约 60% 定档 0.75 KB',
  },
  {
    name: '@oas-ui/ui/data/table/import 链 gzip',
    kind: 'absolute',
    componentId: 'tableImport',
    get: () => componentMeasures.tableImport.gzipBytes,
    limit: 1.75 * 1024,
    basis:
      'helper 型 L3（数据导入：TSV/CSV 文本→二维矩阵→对象数组；TSV 复用 clipboard 的 parseTsv，CSV 本地 RFC 4180 状态机，分隔符引号外嗅探，行列不齐/空行如实计数）；首档 2026-11-06：实测 gzip 1.4 KB / 1 文件（链含 clipboard 同文件的 toTsv——同文件无法摇除，~0.3 KB；导入本体约 1.1 KB），上浮约 25% 取整定档 1.75 KB',
  },
  {
    name: '@oas-ui/ui/data/table/value-format 链 gzip',
    kind: 'absolute',
    componentId: 'tableValueFormat',
    get: () => componentMeasures.tableValueFormat.gzipBytes,
    limit: 2.5 * 1024,
    basis:
      'helper 纯函数子路径，按需引入；首档 2026-11-03：实测 gzip 1899 B / 2 文件（格式化器本体 1651 + 统一 dev-warn 248；数值/日期/文本/自定义四类 spec + 本地时区 ISO 子集 token + 非法 spec 告警回落），上浮约 35% 取整定档 2.5 KB',
  },
  {
    name: '@oas-ui/ui/data/table/query 链 gzip',
    kind: 'absolute',
    componentId: 'tableQuery',
    get: () => componentMeasures.tableQuery.gzipBytes,
    limit: 2.5 * 1024,
    basis:
      'helper 纯函数子路径，按需引入；首档 2026-11-03：实测 gzip 1818 B / 1 文件（查询状态 + 过滤树 13 种算子 + 稳定排序 + 分页，纯函数零依赖），上浮约 41% 取整定档 2.5 KB',
  },
  {
    // layout 家族 helper 型 L3（不进 L1/layout 族包）：无限滚动 headless 控制器。
    // 独立档的意义：证明「消费 scroll-area 但不把控制器塞进组件/族包」的按需叙事。
    name: '@oas-ui/ui/layout/scroll-area/infinite 链 gzip',
    kind: 'absolute',
    componentId: 'infiniteScroll',
    get: () => componentMeasures.infiniteScroll.gzipBytes,
    limit: 5 * 1024, // 5 KB（2026-10-29 首次定档：实测 3916 B / 3.8 KB，上浮约 31% 取整）
    basis:
      '实测 gzip 3916 B / 3.8 KB / 3 文件（2026-10-29 首次独立定档；headless 控制器：滚动/尺寸/资源监听、双边缘状态机、prepend 锚定与 keyed 重查、ResizeObserver 资源补偿；仅 dev-warn 一个共享依赖，无滚动引擎/无自定义元素），上浮约 31% 定档 5 KB 绝对值',
  },
  // —— data 家族 helper 型 L3：gantt / resource 纯函数子路径（独立预算档；不进 L1/data 族包） ——
  // helper 纯函数子路径，按需引入；首档 2026-11-01：构建后实测上浮 ~30% 取整。
  {
    name: '@oas-ui/ui/data/gantt/export 链 gzip',
    kind: 'absolute',
    componentId: 'ganttExport',
    get: () => componentMeasures.ganttExport.gzipBytes,
    limit: 1.5 * 1024, // 1.5 KB（2026-11-01 首档：实测 1110 B 上浮 ~30% 取整）
    basis:
      'helper 纯函数子路径，按需引入；首档 2026-11-01：实测 gzip 1110 B / 2 文件（csv 本体 1056 + 入口转发 54，链含拍平/类型推导/CSV 转义，无组件运行时/无 core/i18n），上浮约 30% 取整定档 1.5 KB',
  },
  {
    name: '@oas-ui/ui/data/gantt/evm 链 gzip',
    kind: 'absolute',
    componentId: 'ganttEvm',
    get: () => componentMeasures.ganttEvm.gzipBytes,
    limit: 1.5 * 1024, // 1.5 KB（2026-11-01 首档：实测 1097 B 上浮 ~30% 取整）
    basis:
      'helper 纯函数子路径，按需引入；首档 2026-11-01：实测 gzip 1097 B / 1 文件（EVM 预算/PV/EV/AC/指标 + 拍平 + DST 安全日索引，单文件零依赖），上浮约 30% 取整定档 1.5 KB',
  },
  {
    name: '@oas-ui/ui/data/gantt/alap 链 gzip',
    kind: 'absolute',
    componentId: 'ganttAlap',
    get: () => componentMeasures.ganttAlap.gzipBytes,
    limit: 2 * 1024, // 2 KB（2026-11-01 首档：实测 1423 B 上浮 ~30% 取整）
    basis:
      'helper 纯函数子路径，按需引入；首档 2026-11-01：实测 gzip 1423 B / 1 文件（后向 CPM 反推最晚日期：Kahn 拓扑 + 四类依赖 lag 公式 + 环 best-effort + hour 成分保留，单文件零依赖），上浮约 30% 取整定档 2 KB',
  },
  {
    name: '@oas-ui/ui/data/gantt/recurring 链 gzip',
    kind: 'absolute',
    componentId: 'ganttRecurring',
    get: () => componentMeasures.ganttRecurring.gzipBytes,
    limit: 2 * 1024, // 2 KB（2026-11-01 首档：实测 1380 B 上浮 ~30% 取整）
    basis:
      'helper 纯函数子路径，按需引入；首档 2026-11-01：实测 gzip 1380 B / 1 文件（daily/weekly/monthly 周期展开 + count/until/窗口终止 + 短月跳过 + hour 成分保留，单文件零依赖），上浮约 30% 取整定档 2 KB',
  },
  {
    name: '@oas-ui/ui/data/resource/cost 链 gzip',
    kind: 'absolute',
    componentId: 'resourceCost',
    get: () => componentMeasures.resourceCost.gzipBytes,
    limit: 1.25 * 1024, // 1.25 KB（2026-11-01 首档：实测 828 B 上浮 ~30% 取整）
    basis:
      'helper 纯函数子路径，按需引入；首档 2026-11-01：实测 gzip 828 B / 1 文件（任务成本核算：taskCost 优先 + 资源时薪推导 + resourceIds 限定 + perResource 均摊，单文件零依赖），上浮约 30% 取整定档 1.25 KB',
  },
  {
    name: '@oas-ui/ui/data/resource/pool 链 gzip',
    kind: 'absolute',
    componentId: 'resourcePool',
    get: () => componentMeasures.resourcePool.gzipBytes,
    limit: 0.75 * 1024, // 0.75 KB（2026-11-01 首档：实测 490 B 上浮 ~30% 取整）
    basis:
      '运行时依赖（gantt pool 静态引入）+ 可独立按需 import；实测 gzip 490 B / 1 文件（ResourcePool id 去重登记表 + version 变更计数 + globalThis Symbol.for 共享单例，单文件零依赖），上浮约 30% 取整定档 0.75 KB',
  },
  {
    name: '@oas-ui/ui/data/resource/load 链 gzip',
    kind: 'absolute',
    componentId: 'resourceLoad',
    get: () => componentMeasures.resourceLoad.gzipBytes,
    limit: 2.5 * 1024, // 2.5 KB（2026-11-03 首档：实测 1822 B 上浮 ~37% 取整）
    basis:
      'helper 纯函数子路径，按需引入；首档 2026-11-03：实测 gzip 1822 B / 2 文件（shared/resource-load 实现本体 1740（day/week/month 三粒度 + 周锚定/部分桶/超配累计 + gantt 清洗最小子集；本体与 gantt show-resource-load 属性共用，随组件链进 L1/族包，helper 入口路径不进）+ 入口转发 82），上浮约 37% 取整定档 2.5 KB',
  },
  {
    name: '@oas-ui/ui/data/resource/level 链 gzip',
    kind: 'absolute',
    componentId: 'resourceLevel',
    get: () => componentMeasures.resourceLevel.gzipBytes,
    limit: 10 * 1024, // 10 KB（2026-12-23 locale 收口拆离批：兑现前档预告的「拆纯日历/locale 两层收窄」，实测 8.9 KB 重定档）
    basis:
      'levelResources 算法核抽核子路径，按需引入；首档 2026-11-06：实测 gzip 13478 B / 7 文件（level 引擎本体 2870 + model 清洗层 3065（算法入参必须清洗后的 RS/RT，清洗层随核同走）+ date-grid 2783 + dev-warn 236 + config-context 1990 + i18n registry/translator 2528——date-grid 为单文件模块，formatToken/isoWeek 的 locale 设施（config-context/i18n）被连带进链，preserveModules 粒度下无法跨文件摇除；后续可拆「纯日历/locale 文案」两层收窄）。抽核前该算法只能随组件模块消费（oas-resource 单文件 16.25 KB gz 起步、桶链 40.88 KB）；抽核后独立瘦链 13.16 KB，组件单文件降至 12.62 KB（-22%）；2026-12-16 跨 portal 上下文保活批后实测 17.2 KB（17608 B）顶穿前档 16 KB——归因：core/config-context 新增逻辑上下文锚点与逻辑子树上溯（跨 portal 注入保活 + 模态逻辑子树排除），单文件 preserveModules 粒度随 date-grid locale 依赖连带进链（+1.3 KB），属真实缺陷修复而非重复代码；按实测留约 4.7% 余量重定档 18 KB；2026-12-23 locale 收口拆离批：resolveLocale/dateTimeFormatProbe 移出 date-grid 独立 shared/resolve-locale（calendar 系消费方改 import 源），level 链断开 element-locale→config-context/i18n 基座连带（6 基座件共 8864 B 出链），实测 gzip 9087 B / 6 文件（model 3029 + resource-level 2826 + date-grid 2670 + hints 251 + dev-warn 236 + level/index 75），留约 12% 余量重定档 10 KB',
  },
  // —— commerce 族逐链预算档（2026-11-25 包体分级批首建，实测上浮 ~15% 取整定档） ——
  // 链底常数：core（oas-element/config-context）+ i18n registry/translator ≈ 16 KB——
  // commerce 全族轻组件链 17 KB 起、重组件链 25 KB+，是「带基座的按需链」口径（同 button 链 20.6 KB）。
  // 预算增长纪律：commerce 本体冻结大众功能集（architecture §3.1），增强走 L3 能力子路径独立计量。
  {
    name: '@oas-ui/ui/commerce/price 链 gzip',
    kind: 'absolute',
    componentId: 'commercePrice',
    get: () => componentMeasures.commercePrice.gzipBytes,
    limit: 20 * 1024,
    basis:
      '首档 2026-11-25（commerce 逐链初建）：实测 gzip 16.9 KB / 11 文件（全族最小链——纯格式化展示件，链含 core + i18n 设施），上浮 ~15% 取整定档 20 KB',
  },
  {
    name: '@oas-ui/ui/commerce/submit-bar 链 gzip',
    kind: 'absolute',
    componentId: 'commerceSubmitBar',
    get: () => componentMeasures.commerceSubmitBar.gzipBytes,
    limit: 25 * 1024,
    basis:
      '首档 2026-11-25（commerce 逐链初建）：实测 gzip 21.5 KB / 15 文件（含内嵌 oas-price 与安全区逻辑），上浮 ~15% 取整定档 25 KB',
  },
  {
    name: '@oas-ui/ui/commerce/goods-action 链 gzip',
    kind: 'absolute',
    componentId: 'commerceGoodsAction',
    get: () => componentMeasures.commerceGoodsAction.gzipBytes,
    limit: 24 * 1024,
    basis:
      '首档 2026-11-25（commerce 逐链初建）：实测 gzip 20.3 KB / 15 文件（icon 注册表查表 + 主按钮组），上浮 ~15% 取整定档 24 KB',
  },
  {
    name: '@oas-ui/ui/commerce/coupon 链 gzip',
    kind: 'absolute',
    componentId: 'commerceCoupon',
    get: () => componentMeasures.commerceCoupon.gzipBytes,
    limit: 35 * 1024, // 35 KB（2026-12-20 portal 桥接事件回传批：实测 33.1 KB 顶穿前档 31 KB，归因后微调 35 KB）
    basis:
      '首档 2026-11-25（commerce 逐链初建）：实测 gzip 22.1 KB / 15 文件（券面卡 + 选择弹层 + 多选叠加规则），上浮 ~15% 取整定档 26 KB；2026-12-16 跨 portal 上下文保活与浮层收敛批后实测 27.5 KB（28163 B / 18 文件）顶穿前档 26 KB——归因：core/config-context 逻辑上下文锚点与逻辑子树上溯 + shared/overlay-portal 上下文继承补全/层级注册表合流随链入链，属真实能力接线与缺陷修复而非重复代码，共享设施多组件复用只计一次；按实测留约 5.4% 余量重定档 29 KB（90% 预警线随实测处于预警区，WARN 照实亮黄，沿先例口径如实记入）；2026-12-17 top-layer 后端试点批后实测 29.5 KB（30255 B）顶穿前档 29 KB——归因：overlay-portal 新增 opt-in top-layer 后端（dialog showModal / popover manual + surface shadow 兼容 + preOpenFocus + cancel 去重）随链入链，属真实能力增量而非重复代码，共享设施多组件复用只计一次；按实测留约 5.2% 余量重定档 31 KB（WARN 照实亮黄，沿先例口径如实记入）；2026-12-20 portal 桥接插槽事件回传与双绑定去重批后实测 33.1 KB（33853 B / 22 文件）顶穿前档 31 KB（本批前已 31585 B 贴线，余量仅 159 B）——归因：券选择弹层 modal 随共享 overlay-portal 桥接事件逻辑回传 + shared/portal-event-origin 叶子模块 + outside-dismiss 同派发链去重入链，属真实缺陷修复而非重复代码，共享设施多组件复用只计一次；按实测留约 5.9% 余量重定档 35 KB（WARN 照实亮黄，沿先例口径如实记入）',
  },
  {
    name: '@oas-ui/ui/commerce/sku 链 gzip',
    kind: 'absolute',
    componentId: 'commerceSku',
    get: () => componentMeasures.commerceSku.gzipBytes,
    limit: 46 * 1024, // 46 KB（2026-12-20 bottom-sheet 暗色顶缘描边与 0 上限塌缩批：实测 45067 B 超贴线前档 44 KB 11 B，归因后微调 46 KB）
    basis:
      '首档 2026-11-25（commerce 逐链初建）：实测 gzip 27.5 KB / 20 文件（组合匹配算法 + 底部弹层承载 oas-bottom-sheet，全族最重链——跨组件依赖为设计内），上浮 ~15% 取整定档 32 KB；2026-12-13 手势参数层批后实测 30.4 KB（预警线 28.8 已越过）——sku 弹层的移动形态同样走 bottom-sheet，其 gesture 速度采样/落定 + detents 档位实现 + 16 语言档位播报文案随承载链进入本链，属真实交互能力增量；按既有节奏仅归因、限额不变（实测仍在 32 KB 档内）；2026-12-15 浮层 portal 默认化批后实测 34.1 KB 顶穿前档 32 KB——归因：sku 自身接入共享 overlay-portal 宿主类名通道，且移动形态承载的 oas-bottom-sheet 默认 portal 化接入共享 overlay-portal 设施（transform/filter/contain 捕获逃逸防护 + 主题变量转发 + 插槽桥接 + 焦点保全），自身接线与上游承载链传导共同入链，属真实能力接线而非重复代码，共享设施多组件复用只计一次；按实测留约 5.6% 余量重定档 36 KB，预算门禁恢复贴线约束（90% 预警线随实测处于预警区，WARN 照实亮黄，沿先例口径如实记入）；2026-12-16 跨 portal 上下文保活批后实测 37.0 KB（37911 B / 26 文件）顶穿前档 36 KB——归因：core/config-context 逻辑上下文锚点与逻辑子树上溯 + shared/overlay-z 注册表与 overlay-portal 继承/账本合流随 bottom-sheet 承载链入链（+2.9 KB），属真实缺陷修复与设施收敛而非重复代码；按实测留约 5.3% 余量重定档 39 KB（WARN 照实亮黄，沿先例口径如实记入）；2026-12-16 浮层上限解析统一批后实测 39.1 KB（40027 B）顶穿前档 39 KB——归因：bottom-sheet 接入共享 sheet-max-height（同 shadow 同父瞬时探针原生求值复杂 calc/% 上限 + 无布局回退）随承载链入链（+2.1 KB），属真实缺陷修复与设施收敛而非重复代码；按实测留约 4.9% 余量重定档 41 KB（WARN 照实亮黄，沿先例口径如实记入）；2026-12-18 Shadow DOM 共享样式表迁移批：OASElement 内聚共享 sheet 置换热路径（+503 B gzip），同页 N 实例共享单份 CSSOM、消除重复 <style> 节点；实测 41.5 KB 微超贴线前档，按实测留约 6% 余量微调 44 KB；2026-12-20 实测 44.0 KB（45067 B）超贴线前档 44 KB 11 B——归因：bottom-sheet 补暗色顶缘 1px token 描边（border-box + passive 豁免）与 0 上限 data-zero-cap 塌缩守卫随 sku 移动弹层承载链入链，属真实视觉缺陷修复而非重复代码；按实测留约 4.5% 余量微调 46 KB（WARN 照实亮黄，沿先例口径如实记入）',
  },
  {
    name: '@oas-ui/ui/commerce/address 链 gzip',
    kind: 'absolute',
    componentId: 'commerceAddress',
    get: () => componentMeasures.commerceAddress.gzipBytes,
    limit: 27 * 1024, // 27 KB（2026-12-18 Shadow DOM 共享样式表迁移批：实测 25.3 KB 微超贴线前档 25 KB，归因后微调 27 KB）
    basis:
      '首档 2026-11-25（commerce 逐链初建）：实测 gzip 21.7 KB / 21 文件（编辑表单 + 列表 + 三级联动），上浮 ~15% 取整定档 25 KB；2026-12-18 Shadow DOM 共享样式表迁移批：OASElement 内聚共享 sheet 置换热路径（+503 B gzip），同页 N 实例共享单份 CSSOM、消除重复 <style> 节点；实测 25.3 KB 微超贴线前档，按实测留约 6.7% 余量微调 27 KB',
  },
  {
    name: '@oas-ui/ui/commerce/invoice 链 gzip',
    kind: 'absolute',
    componentId: 'commerceInvoice',
    get: () => componentMeasures.commerceInvoice.gzipBytes,
    limit: 24.5 * 1024, // 24.5 KB（2026-12-16 跨 portal 上下文保活批：实测 23.0 KB 顶穿前档 23 KB，归因后微调 24.5 KB）
    basis:
      '首档 2026-11-25（commerce 逐链初建）：实测 gzip 19.8 KB（55508723 实测），上浮 ~15% 取整定档 23 KB（首档记录 21 文件与后续实测不可对齐；基线 28ee1fdf 复测 20.0 KB，链实况即 11 文件轻链：core + i18n + dev-warn + json-array）；2026-11-26 chevron 同源批（内联 path 迁 icons 包 chevronDownPath）+1 文件（icons/icons/chevron-down）→ 实测 20.4 KB / 12 文件，仍在 23 KB 档内（--update-baseline 刷新）；2026-12-16 跨 portal 上下文保活批后实测 23.0 KB（23587 B / 16 文件）顶穿前档 23 KB——归因：core/config-context 逻辑上下文锚点与逻辑子树上溯（单文件 preserveModules 粒度随 core 依赖入链）+ shared/overlay-z 注册表合流，属真实缺陷修复与设施收敛而非重复代码；按实测留约 6.4% 余量重定档 24.5 KB（WARN 照实亮黄，沿先例口径如实记入）',
  },
  {
    name: '@oas-ui/ui/commerce/ecard 链 gzip',
    kind: 'absolute',
    componentId: 'commerceECard',
    get: () => componentMeasures.commerceECard.gzipBytes,
    limit: 21 * 1024,
    basis:
      '首档 2026-11-25（commerce 逐链初建）：实测 gzip 18.3 KB / 21 文件（卡面列表 + 自定义面额 + 协议确认），上浮 ~15% 取整定档 21 KB',
  },
  {
    name: '@oas-ui/ui/commerce/category 链 gzip',
    kind: 'absolute',
    componentId: 'commerceCategory',
    get: () => componentMeasures.commerceCategory.gzipBytes,
    limit: 22 * 1024,
    basis:
      '首档 2026-11-25（commerce 逐链初建）：实测 gzip 18.6 KB / 21 文件（左类右品双栏联动），上浮 ~15% 取整定档 22 KB',
  },
  {
    name: '@oas-ui/ui/commerce/time-select 链 gzip',
    kind: 'absolute',
    componentId: 'commerceTimeSelect',
    get: () => componentMeasures.commerceTimeSelect.gzipBytes,
    limit: 25 * 1024,
    basis:
      '首档 2026-11-25（commerce 逐链初建）：实测 gzip 21.0 KB / 22 文件（日期列 + 时段网格 + roving 键盘），上浮 ~15% 取整定档 25 KB',
  },
  {
    name: '@oas-ui/ui/commerce/cart 链 gzip',
    kind: 'absolute',
    componentId: 'commerceCart',
    get: () => componentMeasures.commerceCart.gzipBytes,
    limit: 29 * 1024,
    basis:
      '首档 2026-11-25（commerce 逐链初建）：实测 gzip 24.7 KB / 28 文件（条目勾选/步进/滑动删除 + 全选联动 + 增量同步），上浮 ~15% 取整定档 29 KB',
  },
  {
    name: '@oas-ui/ui/commerce/order-card 链 gzip',
    kind: 'absolute',
    componentId: 'commerceOrderCard',
    get: () => componentMeasures.commerceOrderCard.gzipBytes,
    limit: 26 * 1024,
    basis:
      '首档 2026-11-25（commerce 逐链初建）：实测 gzip 22.1 KB / 17 文件（状态徽标映射 + 金额区 + 折叠明细），上浮 ~15% 取整定档 26 KB',
  },
  {
    name: '@oas-ui/ui/commerce/product-card 链 gzip',
    kind: 'absolute',
    componentId: 'commerceProductCard',
    get: () => componentMeasures.commerceProductCard.gzipBytes,
    limit: 23 * 1024,
    basis:
      '首档 2026-11-25（commerce 逐链初建）：实测 gzip 20.0 KB / 14 文件（图片比例 + 三插槽纯展示卡），上浮 ~15% 取整定档 23 KB',
  },
  {
    name: '@oas-ui/ui/commerce/filter 链 gzip',
    kind: 'absolute',
    componentId: 'commerceFilter',
    get: () => componentMeasures.commerceFilter.gzipBytes,
    limit: 37 * 1024, // 37 KB（2026-12-20 portal 桥接事件回传批：实测 35.0 KB 微超贴线前档 35 KB，归因后微调 37 KB）
    basis:
      '首档 2026-11-25（电商扩容首波随批定档）：实测 gzip 21.2 KB / 13 文件（排序 toggle + 两形态条件面板 + chips 回显撤销；面板自实现轻量浮层，零跨组件依赖——链只含 core + i18n），上浮 ~15% 取整定档 25 KB；条件持久化 / 服务端筛选协议等重增强走 L3 能力子路径另立档；2026-12-15 浮层 portal 默认化批后实测 25.7 KB 顶穿前档 25 KB——归因：filter 筛选面板自身由手写浮层迁移接入共享 overlay-portal 设施（transform/filter/contain 捕获逃逸防护 + 主题变量转发 + 焦点保全；仍为零跨组件依赖，仅新增共享设施入链，多组件复用只计一次），属真实能力接线而非重复代码；按实测留约 5.1% 余量重定档 27 KB，预算门禁恢复贴线约束（90% 预警线随实测处于预警区，WARN 照实亮黄，沿先例口径如实记入）；2026-12-16 跨 portal 上下文保活批后实测 28.6 KB（29244 B / 20 文件）顶穿前档 27 KB——归因：core/config-context 逻辑上下文锚点与逻辑子树上溯 + shared/overlay-z 注册表与 overlay-portal 继承/账本合流随链入链（+2.9 KB），仍为零跨组件依赖，属真实缺陷修复与设施收敛而非重复代码；按实测留约 5.0% 余量重定档 30 KB（WARN 照实亮黄，沿先例口径如实记入）；2026-12-16 可视带定位统一批后实测 30.6 KB（31372 B）顶穿前档 30 KB——归因：筛选面板翻转/夹取由 getViewport 切 getViewportRect（含可视带 offsetLeft/offsetTop）入链（+2.1 KB 含前批未刷基线增量），属真实缺陷修复而非重复代码；按实测留约 4.5% 余量重定档 32 KB（WARN 照实亮黄，沿先例口径如实记入）；2026-12-18 Shadow DOM 共享样式表迁移批：OASElement 内聚共享 sheet 置换热路径（+503 B gzip），同页 N 实例共享单份 CSSOM、消除重复 <style> 节点；实测 32.5 KB 微超贴线前档，按实测留约 7.7% 余量微调 35 KB；2026-12-20 portal 桥接插槽事件回传与双绑定去重批后实测 35.0 KB（35874 B）微超贴线前档 35 KB——归因：筛选面板随共享 overlay-portal 桥接事件逻辑回传 + shared/portal-event-origin 叶子模块 + outside-dismiss 同派发链去重入链，属真实缺陷修复而非重复代码，共享设施多组件复用只计一次；按实测留约 5.6% 余量重定档 37 KB（WARN 照实亮黄，沿先例口径如实记入）',
  },
  {
    name: '@oas-ui/ui/commerce/goods-list 链 gzip',
    kind: 'absolute',
    componentId: 'commerceGoodsList',
    get: () => componentMeasures.commerceGoodsList.gzipBytes,
    limit: 26 * 1024,
    basis:
      '首档 2026-11-25（电商扩容首波随批定档）：实测 gzip 22.1 KB / 16 文件（瀑布流列均衡纯函数内核 + items 内建简版卡（内嵌 oas-price）+ 触底加载更多状态机；列分配与触底判定为纯函数可摇除面），上浮 ~15% 取整定档 26 KB；分页协议 / 虚拟滚动等重增强走 L3 能力子路径另立档',
  },
  {
    name: '@oas-ui/ui/commerce/search-bar 链 gzip',
    kind: 'absolute',
    componentId: 'commerceSearchBar',
    get: () => componentMeasures.commerceSearchBar.gzipBytes,
    limit: 21 * 1024,
    basis:
      '首档 2026-11-25（电商扩容二波随批定档）：实测 gzip 17.6 KB / 12 文件（胶囊输入行 + 聚焦惯例面板三分组（历史/热门/联想）+ 触发语义状态机；零跨组件依赖——链只含 core + i18n + icons 两枚精确 path，与 oas-input 的边界见组件 README），上浮 ~15% 取整定档 21 KB；搜索历史持久化 / 联想防抖取消器走 L3 能力子路径另立档',
  },
  {
    name: '@oas-ui/ui/commerce/logistics 链 gzip',
    kind: 'absolute',
    componentId: 'commerceLogistics',
    get: () => componentMeasures.commerceLogistics.gzipBytes,
    limit: 21 * 1024,
    basis:
      '首档 2026-11-25（电商扩容二波随批定档）：实测 gzip 17.7 KB / 11 文件（steps 解析 + 状态推导纯规则 + 折叠状态机 + ol/li 时间线渲染；零跨组件依赖——链只含 core + i18n），上浮 ~15% 取整定档 21 KB；地图轨迹联动 / 复制动作内建走 L3 能力子路径另立档',
  },
  {
    name: '@oas-ui/ui/commerce/order-list 链 gzip',
    kind: 'absolute',
    componentId: 'commerceOrderList',
    get: () => componentMeasures.commerceOrderList.gzipBytes,
    limit: 23.5 * 1024, // 23.5 KB（2026-12-17 i18n 幂等批：实测 22.02 KB 微超 18 B 顶穿前档 22 KB，归因后微调 23.5 KB）
    basis:
      '首档 2026-11-25（电商扩容二波随批定档）：实测 gzip 19.1 KB / 13 文件（页签 roving tabindex 状态机 + 触底协议——shouldRequestMore 复用 goods-list 导出纯函数不增链 + 插槽化零卡片渲染；链只含 core + i18n + goods-list 的 column-assign 单文件），上浮 ~15% 取整定档 22 KB；分页协议 / 页签溢出指示走 L3 能力子路径另立档；2026-12-17 交互与动效加固批后实测 22.02 KB（22546 B）微超 18 B 顶穿前档 22 KB——归因：@oas-ui/i18n setLocale 同引用幂等早退守卫（消除全库重复二次 update）随共享 i18n 链入链，组件自身零改动，属真实缺陷修复而非重复代码；按实测留约 6.8% 余量重定档 23.5 KB（WARN 照实亮黄，沿先例口径如实记入）',
  },
  {
    name: '@oas-ui/ui/commerce/member-card 链 gzip',
    kind: 'absolute',
    componentId: 'commerceMemberCard',
    get: () => componentMeasures.commerceMemberCard.gzipBytes,
    limit: 19 * 1024,
    basis:
      '首档 2026-11-25（电商扩容二波随批定档）：实测 gzip 16.4 KB / 10 文件（纯展示卡零事件——属性反射 + 两插槽显隐 + variant token 化底色；链只含 core + i18n，为 commerce 最轻链），上浮 ~15% 取整定档 19 KB；等级进度条 / 卡面二维码走 L3 能力子路径另立档',
  },
  // —— commerce 家族 helper 型 L3 三件（2026-11-26 L3 能力包批，实测 ×1.15 取整定档） ——
  // helper 子路径（不进 L1/commerce 族包），按需显式 import；三账制首应用：
  // 按需链 = 本档（batch 因注入禁用判定 import core/config-context，链含 core 一档；
  // persist / paged 单文件零依赖）；CDN 族包增量 = 0（helper 无 HTML/属性触发面，
  // 进 union 即死重——l3-registry familyInclusionViolations 断言「不在」）；
  // 消费者共载概率见各组件 README 三账表。
  {
    name: '@oas-ui/ui/commerce/cart/batch 链 gzip',
    kind: 'absolute',
    componentId: 'cartBatch',
    get: () => componentMeasures.cartBatch.gzipBytes,
    limit: 5 * 1024, // 5 KB（2026-12-16 跨 portal 上下文保活批：实测 4.5 KB 顶穿前档 4 KB，归因后微调 5 KB）
    basis:
      'helper 编排子路径，按需引入；首档 2026-11-26 实测 gzip 1.1 KB / 2 文件（编排 + dev-warn）；真实浏览器复核修复批（数据破坏：config-provider 注入禁用时 executeBatch 仍执行删除——只判 attribute 漏掉注入判定）引入 core 的 injectDisabled 同语义判定后链实测 gzip 3.2 KB / 3 文件（编排 + dev-warn + core/config-context 的 findConfigProvider/parseProviderConfig——禁用判定与本体 isDisabled 同一实现，注入禁用下 helper 与本体行为一致），按实测 ×1.15 取整定档 4 KB；2026-12-16 跨 portal 上下文保活批后实测 4.5 KB（4616 B / 3 文件）顶穿前档 4 KB——归因：core/config-context 单文件新增逻辑上下文锚点与逻辑子树上溯（+1.3 KB），preserveModules 粒度下随 findConfigProvider 同文件入链，属真实缺陷修复而非重复代码；按实测留约 10.9% 余量重定档 5 KB',
  },
  {
    name: '@oas-ui/ui/commerce/filter/persist 链 gzip',
    kind: 'absolute',
    componentId: 'filterPersist',
    get: () => componentMeasures.filterPersist.gzipBytes,
    limit: 1.5 * 1024, // 1.5 KB（2026-11-26 首档：实测 0.7 KB 上浮；<1KB gz 目标达成）
    basis:
      'helper 纯函数子路径，按需引入；首档 2026-11-26（L3 能力包三件随批定档）：实测 gzip ~0.7 KB / 1 文件（conditions 编解码——URL encodeURIComponent 往返 + Storage try-catch 降级，单文件零依赖，<1KB gz 目标达成），上浮 ~15% 取整定档 1.5 KB',
  },
  {
    name: '@oas-ui/ui/commerce/goods-list/paged 链 gzip',
    kind: 'absolute',
    componentId: 'goodsListPaged',
    get: () => componentMeasures.goodsListPaged.gzipBytes,
    limit: 2 * 1024, // 2 KB（2026-11-26 首档：实测 0.6 KB 上浮——余量留给状态机演进）
    basis:
      'helper 纯函数子路径，按需引入；首档 2026-11-26（L3 能力包三件随批定档）：实测 gzip ~0.6 KB / 1 文件（createPagedSource cursor 状态机——代际守卫 reset / 在途防重 / 错误恢复，单文件零依赖；headless 先例同 layout/scroll-area/infinite），上浮 ~15% 取整定档 2 KB',
  },
  // —— 复用决策基线五链（2026-11-25 复用基建配套批补齐，实测 ×1.15 取整定档） ——
  // 背景：2026-11-25 复用权衡框架 review——select 链从未计量是估算错 3 倍的根因，
  // 共享内核下沉决策需要「宿主组件链真实体积」为输入，故补齐 form/feedback 高频
  // 复用候选的逐链档（button 链此前批次已有档 30 KB，实测 20.6 KB 无需重定）。
  {
    name: '@oas-ui/ui/form/select 链 gzip',
    kind: 'absolute',
    componentId: 'select',
    get: () => componentMeasures.select.gzipBytes,
    limit: 69 * 1024, // 69 KB（2026-12-20 portal 桥接事件回传批：实测 65.7 KB 顶穿前档 65 KB，归因后微调 69 KB）
    basis:
      '首档 2026-11-25（复用基建配套批）：实测 gzip 46.0 KB / 30 文件（form 族最重组件链——列表浮层承载 bottom-sheet + 虚拟滚动 virtual-list + 浮层定位 floating + choice/measure-text/outside-dismiss 等共享件；复用决策基线：2026-11-25 复用权衡框架 review——select 链从未计量是估算错 3 倍的根因，共享内核下沉决策以宿主链真实体积为输入），上浮 ~15% 取整定档 53 KB；2026-11-26 chevron 同源批（内联 path 迁 icons 包 chevronDownPath）后链 +1 文件（icons/icons/chevron-down），实测 46.2 KB / 31 文件，仍在 53 KB 档内（--update-baseline 刷新）；2026-12-13 手势参数层批后实测 50.8 KB（前测 46.2，限额 53 KB，预警线 47.7 已越过）——bottom-sheet（shared/gesture 速度采样与落定判定 + detents 档位实现 + 16 语言档位播报文案）随 select 移动形态的列表浮层承载进链，属真实交互能力增量而非重复代码；按既有节奏仅归因、限额不变（实测仍在档内，余量约 2.3 KB）；2026-12-15 浮层 portal 默认化批后实测 55.0 KB 顶穿前档 53 KB（本批前 50.8 KB）——归因：select 首批接入共享 overlay-portal 设施与 portal 会话同步（transform/filter/contain 捕获逃逸防护 + 主题变量转发 + 插槽桥接 + 焦点保全），属真实能力接线而非重复代码，共享设施多组件复用只计一次；按实测留约 5.5% 余量重定档 58 KB，预算门禁恢复贴线约束（90% 预警线随实测处于预警区，WARN 照实亮黄，沿先例口径如实记入）；2026-12-16 跨 portal 上下文保活批后实测 58.3 KB（59674 B / 40 文件）顶穿前档 58 KB——归因：core/config-context 逻辑上下文锚点与逻辑子树上溯 + shared/overlay-z 注册表与 overlay-portal 继承/账本合流（+3.3 KB），属真实缺陷修复与设施收敛而非重复代码，共享设施多组件复用只计一次；按实测留约 5.5% 余量重定档 61.5 KB（WARN 照实亮黄，沿先例口径如实记入）；2026-12-17 可视带定位统一与 top-layer 试点批后实测 61.7 KB（63137 B）顶穿前档 61.5 KB——归因：overlay-portal 新增 opt-in top-layer 后端（dialog showModal / popover manual + surface shadow 兼容）与 getViewportRect 可视带定位入链，属真实能力增量与缺陷修复而非重复代码，共享设施多组件复用只计一次；按实测留约 5.5% 余量重定档 65 KB（WARN 照实亮黄，沿先例口径如实记入）；2026-12-20 portal 桥接插槽事件回传与双绑定去重批后实测 65.7 KB（67245 B）顶穿前档 65 KB——归因：共享 overlay-portal 桥接事件逻辑回传 + shared/portal-event-origin 叶子模块 + outside-dismiss 同派发链去重 + bottom-sheet 宿主双绑定守卫随链入链，属真实缺陷修复而非重复代码，共享设施多组件复用只计一次；按实测留约 5.1% 余量重定档 69 KB（WARN 照实亮黄，沿先例口径如实记入）',
  },
  {
    name: '@oas-ui/ui/form/input 链 gzip',
    kind: 'absolute',
    componentId: 'input',
    get: () => componentMeasures.input.gzipBytes,
    limit: 37 * 1024,
    basis:
      '首档 2026-11-25（复用基建配套批）：实测 gzip 31.4 KB / 14 文件（输入基座：core + i18n + icons eye 精确 path + dev-warn/direction；复用决策基线（2026-11-25 复用权衡框架 review：select 链从未计量是估算错 3 倍的根因，input 为表单共享内核下沉的主要候选宿主）），上浮 ~15% 取整定档 37 KB',
  },
  {
    name: '@oas-ui/ui/form/picker 链 gzip',
    kind: 'absolute',
    componentId: 'picker',
    get: () => componentMeasures.picker.gzipBytes,
    limit: 30 * 1024,
    basis:
      '首档 2026-11-25（复用基建配套批）：实测 gzip 25.1 KB / 11 文件（滚轮选择器：core + i18n + stable-id，无浮层/虚拟滚动依赖；复用决策基线同 select 档——2026-11-25 复用权衡框架 review 补齐的宿主链计量），上浮 ~15% 取整定档 30 KB',
  },
  {
    name: '@oas-ui/ui/feedback/bottom-sheet 链 gzip',
    kind: 'absolute',
    componentId: 'bottomSheet',
    get: () => componentMeasures.bottomSheet.gzipBytes,
    limit: 32 * 1024, // 32 KB（2026-12-18 Shadow DOM 共享样式表迁移批：实测 29.1 KB 微超贴线前档 29 KB，归因后微调 32 KB）
    basis:
      '首档 2026-11-25（复用基建配套批）：实测 gzip 13.2 KB / 7 文件（底部弹层：core + overlay-stack，feedback 族轻链——被 select/sku 作为弹层承载复用的共享底座；复用决策基线（2026-11-25 复用权衡框架 review：select 链从未计量是估算错 3 倍的根因，bottom-sheet 链体积是评估「复用 vs 自实现弹层」的关键输入）），上浮 ~15% 取整定档 16 KB；2026-12-13 手势参数层批：接入 shared/gesture（速度关断 / 档位判定）并新增 detents 档位读屏文案（入口注册 feedbackMessages 切片，链文件 7 → 11），实测 gzip 18.1 KB / 11 文件，上浮 ~15% 重定档 21 KB；2026-12-13 软键盘适配批：接入 shared/soft-keyboard（内插计算 + resize/scroll 订阅）并新增 keyboard-aware 属性、可见视口上限收紧与输入聚焦滚入（链 +1 文件，12 文件），实测 gzip 19.3 KB（前预警线 18.9 被顶穿），上浮 ~15% 重定档 22 KB（预警线 19.8 KB）；2026-12-15 浮层 portal 默认化与连带修复批后实测 22.2 KB 顶穿前档 22 KB（链文件数不变，纯逻辑增量）——归因：默认插槽 slotSelector=":scope > *" 本批升级为「含裸文本节点按文档序桥接 + 记录原位锚点正序精确还原 + 连续命名 slot 向后匹配最近同父在位锚点」，共享 overlay-portal 增量随承载链入链，属真实能力修复而非重复代码；按实测留约 12.6% 余量重定档 25 KB（90% 预警线 22.5 KB，实测贴近预警线但未越线，无 WARN，如实记入）；2026-12-16 浮层宿主表面适配批后实测 25.6 KB（26264 B）顶穿前档 25 KB——归因：soft-keyboard 扣除 offsetTop + overlay-portal 全屏 retarget/深焦点保持与打印隐藏随链入链（+1.1 KB 含前批未刷基线增量），属真实缺陷修复与能力接线而非重复代码；按实测留约 5.3% 余量重定档 27 KB（WARN 照实亮黄，沿先例口径如实记入）；2026-12-17 浮层边界清零与 top-layer 试点批后实测 27.7 KB（28365 B）顶穿前档 27 KB——归因：sheet-max-height 精确夹取解析 + overlay-portal opt-in top-layer 后端（dialog showModal / popover manual + surface 兼容）随链入链，属真实缺陷修复与能力增量而非重复代码，共享设施多组件复用只计一次；按实测留约 4.7% 余量重定档 29 KB（WARN 照实亮黄，沿先例口径如实记入）；2026-12-18 Shadow DOM 共享样式表迁移批：OASElement 内聚共享 sheet 置换热路径（+503 B gzip），同页 N 实例共享单份 CSSOM、消除重复 <style> 节点；实测 29.1 KB 微超贴线前档，按实测留约 10% 余量微调 32 KB',
  },
  // —— CDN 族包逐档预算（2026-11-25 复用基建配套批首建，实测 ×1.15 取整定档） ——
  // 背景（2026-11-25 复用权衡 review）：跨族边对族包膨胀无门禁——推演 commerce 族包
  // 内联 select 闭包 +20~27KB gz 无任何告警。族包是 CDN「一把梭」消费的交付单元，
  // 从此每个族包都有独立看守；收集清单 = dist/cdn 实际产物，覆盖 fail closed
  // （familyBudgetCoverageViolations：新族包缺档 / 族包下线后残档都报红）。
  {
    name: 'CDN 族包 dist/cdn/basic.js gzip',
    kind: 'absolute',
    familyId: 'basic',
    get: () => safeFamilyGzip(familyBundles, 'basic'),
    limit: 48 * 1024,
    basis:
      '首档 2026-11-25（复用基建配套批）：实测 gzip 40.8 KB，上浮 ~15% 取整定档 48 KB；门禁归因——2026-11-25 复用权衡 review：跨族边对族包膨胀无门禁（推演 commerce 族内联 select 闭包 +20~27KB gz 无告警）',
  },
  {
    name: 'CDN 族包 dist/cdn/commerce.js gzip',
    kind: 'absolute',
    familyId: 'commerce',
    get: () => safeFamilyGzip(familyBundles, 'commerce'),
    limit: 88 * 1024, // 88 KB（2026-12-20 portal 桥接事件回传批：实测 83.7 KB 顶穿前档 83 KB，归因后微调 88 KB）
    basis:
      '首档 2026-11-25（复用基建配套批）：实测 gzip 71.4 KB，上浮 ~15% 取整定档 83 KB；门禁归因——2026-11-25 复用权衡 review：跨族边对族包膨胀无门禁（推演 commerce 族内联 select 闭包 +20~27KB gz 无告警——本档即该推演的看守）；2026-12-20 portal 桥接插槽事件回传与双绑定去重批后实测 83.7 KB（85669 B）顶穿前档 83 KB——归因：共享 overlay-portal 桥接事件逻辑回传 + shared/portal-event-origin 叶子模块 + outside-dismiss 同派发链去重随 commerce 族浮层入链，属真实缺陷修复而非重复代码，共享设施多组件复用只计一次；按实测留约 5.2% 余量重定档 88 KB（WARN 照实亮黄，沿先例口径如实记入）',
  },
  {
    name: 'CDN 族包 dist/cdn/conversation.js gzip',
    kind: 'absolute',
    familyId: 'conversation',
    get: () => safeFamilyGzip(familyBundles, 'conversation'),
    limit: 42 * 1024,
    basis:
      '首档 2026-11-25（复用基建配套批）：实测 gzip 26.0 KB，上浮 ~15% 取整定档 30 KB；门禁归因——2026-11-25 复用权衡 review：跨族边对族包膨胀无门禁（推演 commerce 族内联 select 闭包 +20~27KB gz 无告警）；2026-12-18 新增 oas-citation 引用标注组件后实测 37.1 KB 顶穿前档 30 KB——归因：citation 接入共享 overlay-portal + overlay/floating 定位内核 + overlay-stack/overlay-z（conversation 族此前未带入浮层设施，多组件复用只计一次），属真实能力增量而非重复代码；按实测上浮约 15% 取整定档 42 KB，WARN 照实亮黄，沿先例口径如实记入',
  },
  {
    name: 'CDN 族包 dist/cdn/data.js gzip',
    kind: 'absolute',
    familyId: 'data',
    get: () => safeFamilyGzip(familyBundles, 'data'),
    limit: 344 * 1024,
    basis:
      '首档 2026-11-25（复用基建配套批）：实测 gzip 298.7 KB（全库最重族——table/gantt/scheduler 大件所在），上浮 ~15% 取整定档 344 KB；门禁归因——2026-11-25 复用权衡 review：跨族边对族包膨胀无门禁（推演 commerce 族内联 select 闭包 +20~27KB gz 无告警）',
  },
  {
    name: 'CDN 族包 dist/cdn/feedback.js gzip',
    kind: 'absolute',
    familyId: 'feedback',
    get: () => safeFamilyGzip(familyBundles, 'feedback'),
    limit: 112 * 1024, // 112 KB（2026-12-17 交互与动效加固批：全新构建实测 106.1 KB 顶穿前档 104.5 KB，归因后微调 112 KB）
    basis:
      '首档 2026-11-25（复用基建配套批）：实测 gzip 84.0 KB，上浮 ~15% 取整定档 97 KB；门禁归因——2026-11-25 复用权衡 review：跨族边对族包膨胀无门禁（推演 commerce 族内联 select 闭包 +20~27KB gz 无告警）；2026-12-13 手势参数层批后实测 87.6 KB（预警线 87.3 已越过）——feedback 组注册含 bottom-sheet，其 gesture 速度采样/落定 + detents 档位实现 + 16 语言档位播报文案随族包进链，属真实交互能力增量；按既有节奏仅归因、限额不变（实测仍在 97 KB 档内）；2026-12-16 浮层宿主表面适配复审修复批后实测 99.2 KB（101609 B）顶穿前档 97 KB——归因：modal/drawer 开态 visualViewport 可视带夹取、popover 可视带快照分流、share-sheet 键盘上限 min 收紧、overlay-inert 扁平树 slot 投影路径与 overlay-portal 防御盒模型入链，属真实缺陷修复与能力补齐而非重复代码；按实测留约 5.3% 余量重定档 104.5 KB（WARN 照实亮黄，沿先例口径如实记入）；2026-12-17 交互与动效加固批全新构建实测 106.1 KB（108688 B）顶穿前档 104.5 KB——归因：modal/drawer 全屏翻转会话保持、背景 inert 随 retarget 重算与深焦点防抢焦恢复，bottom-sheet 视口重算/键盘让位合成与 passive 边缘清理入链，属真实缺陷修复与能力补齐而非重复代码；按实测留约 5.5% 余量重定档 112 KB（WARN 照实亮黄，沿先例口径如实记入）',
  },
  {
    name: 'CDN 族包 dist/cdn/form.js gzip',
    kind: 'absolute',
    familyId: 'form',
    get: () => safeFamilyGzip(familyBundles, 'form'),
    limit: 297 * 1024,
    basis:
      '首档 2026-11-25（复用基建配套批）：实测 gzip 258.2 KB（第二重组件族——date-picker/upload/table-select 等表单大件所在），上浮 ~15% 取整定档 297 KB；门禁归因——2026-11-25 复用权衡 review：跨族边对族包膨胀无门禁（推演 commerce 族内联 select 闭包 +20~27KB gz 无告警）',
  },
  {
    name: 'CDN 族包 dist/cdn/framework.js gzip',
    kind: 'absolute',
    familyId: 'framework',
    get: () => safeFamilyGzip(familyBundles, 'framework'),
    limit: 16 * 1024,
    basis:
      '首档 2026-11-25（复用基建配套批）：实测 gzip 13.1 KB（全库最轻族——app/config-provider/theme-editor），上浮 ~15% 取整定档 16 KB；门禁归因——2026-11-25 复用权衡 review：跨族边对族包膨胀无门禁（推演 commerce 族内联 select 闭包 +20~27KB gz 无告警）',
  },
  {
    name: 'CDN 族包 dist/cdn/layout.js gzip',
    kind: 'absolute',
    familyId: 'layout',
    get: () => safeFamilyGzip(familyBundles, 'layout'),
    limit: 52.5 * 1024, // 52.5 KB（2026-12-20 portal 桥接事件回传批：实测 49.6 KB 顶穿前档 49 KB，归因后微调 52.5 KB）
    basis:
      '首档 2026-11-25（复用基建配套批）：实测 gzip 39.1 KB，上浮 ~15% 取整定档 46 KB；门禁归因——2026-11-25 复用权衡 review：跨族边对族包膨胀无门禁（推演 commerce 族内联 select 闭包 +20~27KB gz 无告警）；2026-12-17 top-layer 后端试点批全新构建实测 46.6 KB 顶穿前档 46 KB——归因：共享 overlay-portal 新增 opt-in top-layer 后端与全屏 retarget/逻辑宿主解析随 layout 族浮层承载入链，属真实能力增量而非重复代码；按实测留约 5.2% 余量重定档 49 KB（WARN 照实亮黄，沿先例口径如实记入）；2026-12-20 portal 桥接插槽事件回传与双绑定去重批后实测 49.6 KB（50782 B）顶穿前档 49 KB——归因：共享 overlay-portal 桥接事件逻辑回传 + shared/portal-event-origin 叶子模块 + outside-dismiss 同派发链去重随 layout 族浮层入链，属真实缺陷修复而非重复代码，共享设施多组件复用只计一次；按实测留约 5.9% 余量重定档 52.5 KB（WARN 照实亮黄，沿先例口径如实记入）',
  },
  {
    name: 'CDN 族包 dist/cdn/navigation.js gzip',
    kind: 'absolute',
    familyId: 'navigation',
    get: () => safeFamilyGzip(familyBundles, 'navigation'),
    limit: 148 * 1024,
    basis:
      '首档 2026-11-25（复用基建配套批）：实测 gzip 128.5 KB（menubar/menu/navigation-menu 大件所在），上浮 ~15% 取整定档 148 KB；门禁归因——2026-11-25 复用权衡 review：跨族边对族包膨胀无门禁（推演 commerce 族内联 select 闭包 +20~27KB gz 无告警）',
  },
  {
    name: 'CDN 族包 dist/cdn/overlay.js gzip',
    kind: 'absolute',
    familyId: 'overlay',
    get: () => safeFamilyGzip(familyBundles, 'overlay'),
    limit: 34.5 * 1024, // 34.5 KB（2026-12-21 icon 远程 SVG 白名单消毒批：实测 33.0 KB 顶穿前档 32.5 KB，归因后微调 34.5 KB）
    basis:
      '首档 2026-11-25（复用基建配套批）：实测 gzip 23.1 KB，上浮 ~15% 取整定档 27 KB；门禁归因——2026-11-25 复用权衡 review：跨族边对族包膨胀无门禁（推演 commerce 族内联 select 闭包 +20~27KB gz 无告警）；2026-12-16 跨 portal 上下文保活与浮层宿主表面适配批后实测 27.2 KB（27890 B）顶穿前档 27 KB——归因：floating 新增 getViewportRect 可视视口偏移夹取 + config-context 逻辑子树与 overlay-portal 继承/全屏 retarget 入链，属真实能力接线与缺陷修复而非重复代码；按实测留约 4.6% 余量重定档 28.5 KB（WARN 照实亮黄，沿先例口径如实记入）；2026-12-17 top-layer 后端试点批全新构建实测 28.7 KB 顶穿前档 28.5 KB——归因：overlay-portal 新增 opt-in top-layer 后端（dialog showModal / popover manual + surface shadow 兼容）随 overlay 族入链，属真实能力增量而非重复代码；按实测留约 6.3% 余量重定档 30.5 KB（WARN 照实亮黄，沿先例口径如实记入）；2026-12-20 portal 桥接插槽事件回传与双绑定去重批后实测 30.8 KB（31537 B）顶穿前档 30.5 KB——归因：共享 overlay-portal 桥接事件逻辑回传 + shared/portal-event-origin 叶子模块 + outside-dismiss 同派发链去重随 overlay 族入链，属真实缺陷修复而非重复代码，共享设施多组件复用只计一次；按实测留约 5.5% 余量重定档 32.5 KB（WARN 照实亮黄，沿先例口径如实记入）；2026-12-21 icon 远程/插槽 SVG 白名单消毒批后实测 33.0 KB 顶穿前档 32.5 KB——归因：shared/svg-sanitize 白名单消毒设施随 icon 入链，属真实安全缺陷修复而非重复代码；按实测留约 4.5% 余量重定档 34.5 KB（WARN 照实亮黄，沿先例口径如实记入）',
  },
  {
    name: 'CDN 族包 dist/cdn/workbench.js gzip',
    kind: 'absolute',
    familyId: 'workbench',
    get: () => safeFamilyGzip(familyBundles, 'workbench'),
    limit: 36 * 1024,
    basis:
      '首档 2026-11-25（复用基建配套批）：实测 gzip 30.5 KB，上浮 ~15% 取整定档 36 KB；门禁归因——2026-11-25 复用权衡 review：跨族边对族包膨胀无门禁（推演 commerce 族内联 select 闭包 +20~27KB gz 无告警）',
  },
]

// ---------- 3.0 CDN 族包预算覆盖（先于预算断言循环执行——接线修复：
// 覆盖检查报 stale-budget / dist/cdn 缺失诊断时，预算循环里的安全 getter
// （safeFamilyGzip）保证不抛 TypeError，诊断文案可达。
// 覆盖违规属「结构性问题」，计入 cdnCoverageProblems：--update-baseline 时
// 阻止写基线（见写基线守卫），防止坏基线入库） ----------
const cdnCoverageProblems = []
{
  if (!existsSync(CDN_DIR)) {
    fail = true
    cdnCoverageProblems.push('no-cdn-dir')
    console.error('FAIL [CDN 族包预算覆盖] dist/cdn 目录不存在：族包体积门禁无从核对，请 pnpm build 重建 dist')
  } else {
    const measuredFamilies = Object.keys(familyBundles)
    const budgetFamilyIds = BUDGETS.map((b) => b.familyId).filter(Boolean)
    const violations = familyBudgetCoverageViolations(measuredFamilies, budgetFamilyIds)
    for (const { family, reason } of violations) {
      fail = true
      cdnCoverageProblems.push(`${reason}:${family}`)
      console.error(
        reason === 'no-budget'
          ? `FAIL [CDN 族包预算覆盖] 族包 ${family} 无独立预算档（BUDGETS 缺 familyId='${family}' 条目）：新族包必须有看守，禁止无门禁交付`
          : `FAIL [CDN 族包预算覆盖] 预算档 familyId='${family}' 指向不存在的族包：先确认 dist 已完整构建（pnpm build）——多数场景是产物缺失而非真下线；构建完整后仍缺失 = 族包已下线/改名，请删除或更名该预算档`,
      )
    }
    if (!violations.length) {
      console.log(
        `PASS [CDN 族包预算覆盖] ${measuredFamilies.length} 个族包（${measuredFamilies.join('/')}）均有独立预算档`,
      )
    }
  }
}

// ---------- 3.0b CDN 全量单文件产物与预算覆盖（cdn.js + cdn.all.js 双侧 fail closed） ----------
{
  const fullCdnViolations = fullCdnBudgetViolations(BUDGETS, {
    'cdn.js': existsSync(join(UI_DIST, 'cdn.js')),
    'cdn.all.js': existsSync(CDN_ALL_PATH),
  })
  const fullCdnReasonText = {
    'no-artifact': (f) =>
      `产物 dist/${f} 不存在：请先运行 CDN 构建（vite build --config vite.cdn.config.ts）生成双产物`,
    'no-budget': (f) => `BUDGETS 缺少 dist/${f} gzip 预算档：全量产物必须有独立预算看守`,
    'not-ceiling': (f) => `dist/${f} gzip 预算档 kind 必须为 ceiling（天花板制）`,
    'no-headroom-warn': (f) => `dist/${f} gzip 预算档必须开启 headroomWarn 余量预警`,
    'invalid-limit': (f) => `dist/${f} gzip 预算档 limit 必须为正数`,
  }
  for (const v of fullCdnViolations) {
    fail = true
    cdnCoverageProblems.push(`${v.reason}:${v.file}`)
    console.error(`FAIL [CDN 全量预算覆盖] ${fullCdnReasonText[v.reason](v.file)}`)
  }
  if (!fullCdnViolations.length) {
    console.log(
      'PASS [CDN 全量预算覆盖] dist/cdn.js 与 dist/cdn.all.js 产物均在盘，且均有 ceiling 预算档 + headroomWarn 余量预警',
    )
  }
}

console.log('\n=== 体积预算断言（全量类=天花板制；单组件链/theme=绝对值制；90% 预警线） ===')
const WARN_RATIO = 0.9
const budgetResults = []
for (const b of BUDGETS) {
  // 族包产物缺失的预算档不出数值行（安全 getter 返回 0 会让「0 ≤ 预算」输出
  // pass:true 假绿；覆盖检查已报红，这里只标记 SKIP，两者不重复报但也不假绿）
  if (b.familyId && !(b.familyId in familyBundles)) {
    console.log(`SKIP ${b.name.padEnd(42)} 族包产物缺失（结构性覆盖违规已单独报红，预算行不计）`)
    budgetResults.push({
      name: b.name,
      kind: b.kind,
      familyId: b.familyId,
      actualBytes: null,
      limitBytes: b.limit,
      pass: false,
      warn: false,
      basis: b.basis,
      skipped: true,
    })
    continue
  }
  if (b.name === 'dist/cdn.all.js gzip' && !cdnAllBuf) {
    console.log(`SKIP ${b.name.padEnd(42)} 产物缺失（结构性覆盖违规已单独报红，预算行不计）`)
    budgetResults.push({
      name: b.name,
      kind: b.kind,
      actualBytes: null,
      limitBytes: b.limit,
      pass: false,
      warn: false,
      basis: b.basis,
      skipped: true,
    })
    continue
  }
  const actual = b.get()
  const ok = actual <= b.limit
  const warnAtBytes = Math.round(b.limit * WARN_RATIO)
  const warn = ok && actual >= warnAtBytes
  if (!ok) fail = true
  const status = ok ? (warn ? 'WARN' : 'PASS') : 'FAIL'
  console.log(
    `${status} ${b.name.padEnd(42)} ${fmtBytes(actual).padStart(10)} / 预算 ${fmtBytes(b.limit)}（预警线 ${fmtBytes(warnAtBytes)}）（依据：${b.basis}）`,
  )
  // cdn.js 贴线余量预警（headroomWarn 档的增量维度，与 90% 预警线互不替代）：
  // 余量 < CDN_HEADROOM_WARN_BYTES 时打醒目 WARN 与行动指引——预警不是失败，不打 fail、
  // 不改上方 pass/warn 判定与 budgetResults 语义（JSON 基线行为不变）。
  if (b.headroomWarn) {
    const headroom = cdnHeadroomWarnBytes(actual, b.limit)
    if (headroom !== null) {
      console.warn(
        `WARN [cdn 余量预警] ${b.name} 贴线：当前 ${fmtKB(actual)} / 上限 ${fmtKB(b.limit)} / 余量 ${fmtKB(headroom)}（< ${CDN_HEADROOM_WARN_BYTES / 1024} KB 预警线）——下一批基础链能力前先立项减重或申请重定档，勿静默贴线`,
      )
    }
  }
  budgetResults.push({
    name: b.name,
    kind: b.kind,
    componentId: b.componentId,
    actualBytes: actual,
    limitBytes: b.limit,
    warnAtBytes,
    pass: ok,
    warn,
    basis: b.basis,
  })
}

// ---------- 3.2 L2 默认链零 L3（登记表驱动：含 edit——v2.6.4「默认不含 edit」此前漏断言） ----------
for (const { item, files } of proLeakViolations(L3_REGISTRY, componentMeasures.table.fileList)) {
  fail = true
  console.error(`FAIL [Pro 零泄漏] table 默认链包含 ${item.id}（${item.entry}）：${files.join(', ')}`)
}
for (const item of L3_REGISTRY) {
  if (!item.entry.startsWith('data/table/')) continue
  console.log(`PASS [Pro 零泄漏] table 默认链不含 ${item.id}`)
}

// ---------- 3.3 L1 包含关系与独立预算覆盖（登记表 = lib/l3-registry.mjs，规则见该模块头注释） ----------
// 关系不变量（docs/architecture.md §3.1）：注册型 L3 必须含于 L1（CDN 一把梭消费者可用）；
// 纯函数/宿主侧 helper 型 L3 不得混入 L1（无触发面，进 union 即死重）；table 家族 L3 独立计量 + 独立预算档。
// 另有第三个轴：`registersOnImport`（模块加载副作用）必须与源码一致——kind 只表达打包包含策略。
{
  const { existsSync: exists, readFileSync: read } = await import('node:fs')
  const violations = importSideEffectViolations(L3_REGISTRY, (entry) => {
    const file = `packages/ui/src/${entry}/index.ts`
    return exists(file) ? read(file, 'utf8') : null
  })
  for (const { item, declared, actual } of violations) {
    fail = true
    console.error(
      `FAIL [import 副作用] ${item.id}（${item.entry}）登记表声明 registersOnImport=${declared}，源码实为 ${actual}——` +
        'kind 只表达打包包含策略，副作用必须显式声明（否则「helper = 无副作用」会被误读）',
    )
  }
}
for (const { item, reason } of l1InclusionViolations(L3_REGISTRY, fullEntry.fileList)) {
  fail = true
  if (reason === 'missing') {
    console.error(
      `FAIL [L1 包含关系] 注册型 L3 ${item.id}（${item.entry}）不在全量入口链：CDN/L1 消费者声明对应属性时能力静默失效`,
    )
  } else {
    console.error(
      `FAIL [L1 包含关系] helper 型 L3 ${item.id}（${item.entry}）混入全量入口链：无宿主调用面，进 union 即死重`,
    )
  }
}
for (const item of L3_REGISTRY) {
  console.log(
    `PASS [L1 包含关系] ${item.kind === 'capability' ? '注册型（须在 L1）' : 'helper 型（须不在 L1）'} ${item.id}`,
  )
}
{
  const violations = budgetCoverageViolations(
    L3_REGISTRY,
    Object.keys(componentMeasures),
    BUDGETS.map((b) => b.componentId).filter(Boolean),
  )
  for (const { item, reason } of violations) {
    fail = true
    console.error(
      reason === 'unmeasured'
        ? `FAIL [独立预算] 登记为独立计量的 L3 ${item.id} 缺少按需链测量（COMPONENT_ENTRIES 无 '${item.id}'）`
        : `FAIL [独立预算] L3 ${item.id} 缺少独立预算档（BUDGETS 无 componentId='${item.id}' 条目）`,
    )
  }
  if (!violations.length)
    console.log(
      `PASS [独立预算] ${L3_REGISTRY.filter((i) => i.measured).length} 个 measured L3 均独立计量且各有独立预算档`,
    )
}

// ---------- 3.4 CDN 族包包含关系（真实静态图 = 族包 sourcemap 的构建输入 sources） ----------
// 族包产物（dist/cdn/<family>.js）是自包含 IIFE bundle，无静态 import 可遍历；
// 其 .map 的 sources 数组是 bundler 实际解析的输入模块清单，即精确的构建输入图。
// 族包收集清单由登记表 family 集合派生（registryFamilies），不另手工维护第二份清单；
// 登记缺 family / 未知 family / map 缺失一律显式违规（fail closed），不静默跳过。
{
  const FAMILY_BUNDLES = registryFamilies(L3_REGISTRY)
  const familySources = {}
  const brokenMaps = []
  for (const family of FAMILY_BUNDLES) {
    const mapPath = join(UI_DIST, 'cdn', `${family}.js.map`)
    try {
      familySources[family] = JSON.parse(readFileSync(mapPath, 'utf8')).sources
      if (!Array.isArray(familySources[family])) throw new Error('sources 不是数组')
    } catch (error) {
      familySources[family] = null
      brokenMaps.push({ family, error: String(error?.message ?? error) })
    }
  }
  const violations = familyInclusionViolations(L3_REGISTRY, familySources)
  const printed = new Set()
  for (const { item, family, reason } of violations) {
    fail = true
    const detail = {
      'missing-family': `登记条目 ${item.id} 缺少 family 字段：无法核对 CDN 族包包含关系（登记表不完整）`,
      'unknown-family': `登记条目 ${item.id} 的 family '${family}' 不在族包收集清单：登记表与族包收集脱节（清单应由 L3_REGISTRY 的 family 集合派生）`,
      'no-map': `${family} 族包 sourcemap 不可解析（${brokenMaps.find((b) => b.family === family)?.error ?? '未知原因'}）：无法核对 ${item.id}（${item.entry}）的族包包含关系，请 pnpm build 重建 dist（勿禁用族包 sourcemap）`,
      missing: `注册型 L3 ${item.id}（${item.entry}）不在 ${family} 族包构建输入：CDN 一把梭消费者声明对应属性时能力静默失效`,
      leaked: `helper 型 L3 ${item.id}（${item.entry}）混入 ${family} 族包构建输入：无 HTML/属性触发面，进族包即死重`,
    }[reason]
    const message = `FAIL [族包包含关系] ${detail}`
    if (!printed.has(message)) {
      printed.add(message)
      console.error(message)
    }
  }
  if (!violations.length) {
    console.log(
      `PASS [族包包含关系] ${FAMILY_BUNDLES.length} 个族包 × 登记表 ${L3_REGISTRY.length} 个 L3（注册型在族包、helper 不在，全部条目有 family 且族包可核对）`,
    )
  }
}

// ---------- 3.5 性能档案一致性（脚本/JSON/Markdown 单一真源；只报红不自动刷新，见 lib/baseline-docs.mjs） ----------
{
  const problems = checkPerfDocs(ROOT)
  if (problems.length) {
    fail = true
    for (const problem of problems) console.error(`FAIL [性能档案一致性] ${problem}`)
  } else {
    console.log('PASS [性能档案一致性] perf-baseline.md 生成块 / JSON / 渲染阈值库 / 实装 happy-dom 版本一致')
  }
}

// ---------- 3.x 已移除入口零残留 ----------
// `@oas-ui/ui/data/table/core` 兼容别名已删除（v2.6.5，用户批准的 minor 单点例外，
// 见 docs/deprecations.json DEP-EXPORT-0001）：package exports 的 `./*` 通配会把任何
// dist 残留重新变成可 import 入口，因此删除后必须保证 dist / dist/types 零残留。
// （原先「core 严格小于 table」的预算断言随双入口语义一并退役。）
for (const residue of ['data/table/core', join('types', 'data/table/core')]) {
  const residueDir = join(UI_DIST, residue)
  if (existsSync(residueDir)) {
    fail = true
    console.error(
      `FAIL [已移除入口零残留] ${relative(ROOT, residueDir)} 不应存在：` +
        'data/table/core 已于 v2.6.5 移除（DEP-EXPORT-0001），请 pnpm build 重建 dist 或检查源码回流',
    )
  } else {
    console.log(`PASS [已移除入口零残留] ${relative(ROOT, residueDir)} 不存在`)
  }
}

// ---------- 3.y CDN 族包预算覆盖（已前移至预算断言循环之前，见 3.0） ----------

// ---------- 4. 写入基线（默认只测不写：基线是入库文件，见头部说明） ----------
// 写基线守卫：结构性覆盖问题（族包缺档/残档 / dist/cdn 不可核对）时拒绝写入——
// 产物缺失时安全 getter 返回 0，不守卫会把坏基线（cdnFamilies 缺失 + 预算 0 字节
// pass:true）写进入库。数值超预算不阻塞（如实记录当前实测是既有行为）。
if (process.argv.includes('--update-baseline')) {
  if (updateBaselineBlocked(cdnCoverageProblems)) {
    fail = true
    console.error(
      `[perf:size] 拒绝写基线：族包覆盖存在结构性违规（${cdnCoverageProblems.join(', ')}）——` +
        '坏基线入库会污染 stats:check 与 perf 文档，请先 pnpm build 修复产物再 --update-baseline',
    )
  } else {
    writeSection('size', {
      generatedAt: today(),
      method:
        'gzip = zlib gzipSync；brotli = zlib.brotliCompressSync q11；单组件链 = 静态 import 图遍历 + 逐文件压缩求和（上界估计；2026-11-03 起 core 内部消费走模块子路径，barrel 不再连带入链——非表单链因此普遍 -5.9~-6.7 KB，而子路径拆分使逐文件求和口径微涨属正常）',
      packages: {
        '@oas-ui/ui': {
          distTotalBytes: uiDistTotal,
          browserJs: uiJs,
          fullEntry,
          cdn,
          cdnAll,
        },
        '@oas-ui/theme': { indexCss: theme },
        '@oas-ui/core': core,
        '@oas-ui/i18n': i18n,
        '@oas-ui/icons': icons,
        '@oas-ui/ssr': ssr,
      },
      components: componentMeasures,
      cdnFamilies: familyBundles,
      budgets: budgetResults,
    })

    console.log(`\n基线已写入 docs/perf-baseline.json`)

    // render.env.happyDom 独立同步：happy-dom 升版后无需为版本号跑 perf:bench 重写全部
    // 耗时测量（避免测量噪声进基线）；scenarios/budgets/generatedAt 一律不动。
    const baseline = loadBaseline()
    if (patchRenderHappyDom(baseline, happyDomLabel(ROOT))) {
      saveBaseline(baseline)
      console.log(
        `[perf:size] render.env.happyDom 已同步为 ${baseline.render.env.happyDom}（渲染耗时数据未动；需要刷新耗时请跑 pnpm perf:bench --update-baseline）`,
      )
    }
  }
} else {
  console.log(`\n[perf:size] 仅测量，未改写入库基线（确需更新请加 --update-baseline）`)
}
// ---------- 可选层零泄漏断言（结构断言：可选层文件不得出现在任何基础链闭包） ----------
const baseChainFiles = {
  全量入口链: fullEntry.fileList,
  ...Object.fromEntries(Object.entries(componentMeasures).map(([id, m]) => [`${id} 链`, m.fileList])),
}
let leaked = false
for (const [chain, list] of Object.entries(baseChainFiles)) {
  const hit = OPTIONAL_LAYER_FILES.filter((f) => list.includes(f))
  if (hit.length) {
    leaked = true
    console.error(`FAIL [可选层泄漏] ${chain} 含可选层文件：${hit.join(', ')}`)
  }
  // 图标全量注册表不得进入**按需组件链**（opt-in 图标库：组件链只应走 runtime/lookupIcon 或精确 path；
  // 全量入口链内含有属预期——它经 `@oas-ui/icons/register` 注册全量集以开箱即用）
  if (chain !== '全量入口链' && list.includes('packages/icons/dist/registry.js')) {
    leaked = true
    console.error(`FAIL [图标税] ${chain} 含图标全量注册表 registry.js（应走 runtime + 精确 path）`)
  }
}
if (leaked) fail = true

if (fail) {
  console.error('[perf:size] 存在超预算项，性能门槛未通过。')
  process.exit(1)
}
