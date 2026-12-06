#!/usr/bin/env node
/**
 * 发布包内容门禁：校验 npm 包 tarball 里**真实存在**的文件清单。
 *
 * 背景：`pnpm exports:check`（scripts/check-exports.mjs）只验证「源码裸导入能解析到 dist」，
 * 不验证发出去的包里有没有文件——曾有声明文件落包根、`files`/`exports` 同步改过，却没有任何
 * 门禁核对 tarball 内容，消费者拿到的包缺文件才在下游暴露。本门禁对各可发布包跑
 * `npm pack --dry-run --json`（只读、离线可用、不产生 tarball），断言四件事：
 *
 *  1. **exports 全覆盖**：`package.json#exports` 每个子路径的每个条件值（types/default/
 *     import/require/嵌套条件；`null` 跳过）都出现在 tarball 清单里；通配子路径（`./*`、
 *     `./cdn/*` 等）按「至少展开出一个真实文件」校验。
 *  2. **files 声明兑现**：`package.json#files` 每个顶层条目（`dist`、`custom-elements.json`、
 *     `LICENSE-APACHE`…）在 tarball 里真实存在。
 *  3. **包级必需清单**（数据表 REQUIRED_FILES，便于扩展）：ui → `custom-elements.json` +
 *     `dist/types/tag-names.d.ts` + `dist/cdn/*.js`；其余包 → `dist` 非空 + `README.md` +
 *     声明过的 LICENSE 文件（theme 产物是根级 token CSS、无 dist，按表覆写）。
 *  4. **泄漏守卫**：tarball 不得出现 `src/`、`*.test.ts`、`*.spec.ts`
 *     （确需发布 src 的包在 LEAK_EXEMPT 豁免并注释理由）。
 *
 * 用法：
 *   pnpm pack:check                       # 全部可发布包（build 之后跑，CI 强制）
 *   pnpm pack:check --package @oas-ui/ui  # 单包（包名可写全名或短名 ui）
 *
 * 自测：`node scripts/pack-check.test.mjs`（fixture 文件清单，不真跑 npm pack；
 * 已接入 `pnpm release:check:test`）。
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

// ---------- 数据表：包级必需清单（包名 → 必需路径 glob，便于扩展） ----------
// glob 语义见 globToRegExp：`*` 单段、`**` 跨段；未登记的包走 DEFAULT_REQUIRED。
const REQUIRED_FILES = {
  '@oas-ui/ui': ['custom-elements.json', 'dist/types/tag-names.d.ts', 'dist/cdn/*.js'],
  // theme 产物是根级 token CSS/d.ts（无 dist 目录，见其 package.json#files），按表覆写
  '@oas-ui/theme': ['index.css'],
}
const DEFAULT_REQUIRED = ['dist/**', 'README.md']

// ---------- 泄漏守卫：tarball 里不得出现的路径模式 ----------
// 若某包确需发布 src（现无），在 LEAK_EXEMPT 登记该包的豁免模式并写明理由。
const LEAK_PATTERNS = [
  { re: /(?:^|\/)src\//, label: 'src 源码目录' },
  { re: /\.test\.ts$/, label: '*.test.ts 测试文件' },
  { re: /\.spec\.ts$/, label: '*.spec.ts 测试文件' },
]
const LEAK_EXEMPT = new Map()

// ---------- 纯函数（供单测直接断言判定行为，不触碰 npm/文件系统） ----------

/**
 * glob → RegExp：`**` 跨段匹配、`*` 单段匹配，其余字符按字面量转义。
 */
export function globToRegExp(glob) {
  if (typeof glob !== 'string') throw new TypeError(`glob 需要字符串，收到 ${typeof glob}`)
  let body = ''
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i]
    if (c === '*' && glob[i + 1] === '*') {
      body += '.*'
      i++
      while (glob[i + 1] === '*') i++
    } else if (c === '*') {
      body += '[^/]*'
    } else {
      body += c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    }
  }
  return new RegExp(`^${body}$`)
}

/** 递归收集导出条件里的字符串目标：条件路径点号连接（如 react-server.types），null 跳过 */
function collectConditionValues(entry, path = null) {
  if (entry == null || typeof entry === 'boolean') return []
  if (typeof entry === 'string') return [{ condition: path, target: entry }]
  if (Array.isArray(entry)) return entry.flatMap((e) => collectConditionValues(e, path))
  if (typeof entry === 'object') {
    return Object.entries(entry).flatMap(([k, v]) => collectConditionValues(v, path === null ? k : `${path}.${k}`))
  }
  return []
}

/**
 * 展开 `package.json#exports` 为 [{ subpath, targets }]（字符串形态整体视为 `.` 的目标）。
 * targets 元素含 condition（条件路径，可 null）与 target（包内相对路径，通配保留 `*`）。
 */
export function collectExportTargets(exportsMap) {
  if (exportsMap == null) return []
  if (typeof exportsMap === 'string') {
    return [{ subpath: '.', targets: collectConditionValues(exportsMap) }]
  }
  if (typeof exportsMap !== 'object') {
    throw new TypeError(`exports 映射形态非法（${typeof exportsMap}）`)
  }
  return Object.entries(exportsMap).map(([subpath, entry]) => ({
    subpath,
    targets: collectConditionValues(entry),
  }))
}

/** 目录式 files 条目（`dist`）或 glob 条目是否被 tarball 清单兑现 */
function filesEntryPresent(files, entry) {
  const re = globToRegExp(entry)
  return files.some((f) => f === entry || f.startsWith(`${entry}/`) || re.test(f))
}

/**
 * 对单包做全部断言（纯函数）。
 * @param {{ pkg: object, files: string[] }} input pkg = 解析后的 package.json；
 *   files = npm pack 报告的 tarball 路径清单（无 `./` 前缀，如 `dist/index.js`）
 * @returns {string[]} 失败原因清单（空数组 = 通过），每条可直接展示
 */
export function checkPackage({ pkg, files }) {
  const failures = []
  const present = new Set(files)
  const name = typeof pkg?.name === 'string' ? pkg.name : '(未具名包)'

  // 1. exports 全覆盖
  if (pkg.exports == null) {
    failures.push(`${name} → 缺 package.json#exports 映射（公开包必须声明导出面）`)
  } else {
    for (const { subpath, targets } of collectExportTargets(pkg.exports)) {
      for (const { condition, target } of targets) {
        const where = condition === null ? subpath : `${subpath}（${condition} 条件值）`
        if (subpath.includes('*') || target.includes('*')) {
          const re = globToRegExp(target.replace(/^\.\//, ''))
          if (!files.some((f) => re.test(f))) {
            failures.push(`${name} → exports '${where}' → ${target}：通配在 tarball 中一个真实文件都没展开`)
          }
          continue
        }
        const exact = target.replace(/^\.\//, '')
        if (!present.has(exact)) {
          failures.push(`${name} → exports '${where}' → ${target} 缺失于 tarball`)
        }
      }
    }
  }

  // 2. files 声明兑现
  for (const entry of pkg.files ?? []) {
    if (!filesEntryPresent(files, entry)) {
      failures.push(`${name} → files 声明 '${entry}' 在 tarball 中不存在`)
    }
  }

  // 3. 包级必需清单（表登记条目覆写默认清单）+ 声明过的 LICENSE 文件
  const required = [
    ...(REQUIRED_FILES[name] ?? DEFAULT_REQUIRED),
    ...(pkg.files ?? []).filter((f) => /^LICENSE/i.test(f)),
  ]
  for (const glob of required) {
    if (!filesEntryPresent(files, glob)) {
      failures.push(`${name} → 必需清单 '${glob}' 缺失于 tarball`)
    }
  }

  // 4. 泄漏守卫
  const exemptions = LEAK_EXEMPT.get(name) ?? []
  for (const f of files) {
    for (const { re, label } of LEAK_PATTERNS) {
      if (!re.test(f)) continue
      if (exemptions.some((e) => e.re.test(f))) continue
      failures.push(`${name} → 泄漏守卫：${f}（${label}不应出现在发布包里）`)
    }
  }

  return failures
}

// ---------- CLI 胶水 ----------

/** 枚举可发布包：packages/ 下有 package.json 且非 private（docs/react/playground 等消费型包被排除） */
function discoverPackages() {
  const out = []
  const packagesDir = join(ROOT, 'packages')
  for (const entry of readdirSync(packagesDir)) {
    const pkgFile = join(packagesDir, entry, 'package.json')
    if (!existsSync(pkgFile)) continue
    let pkg
    try {
      pkg = JSON.parse(readFileSync(pkgFile, 'utf8'))
    } catch (err) {
      console.error(`[pack:check] packages/${entry}/package.json 解析失败：${err.message}`)
      process.exit(1)
    }
    if (pkg.private === true) continue
    if (typeof pkg.name !== 'string' || !pkg.name.startsWith('@oas-ui/')) continue
    out.push({ name: pkg.name, dir: join(packagesDir, entry), pkg })
  }
  return out
}

/** 跑 `npm pack --dry-run --json`（只读、离线可用、不产生 tarball），返回 tarball 路径清单 */
function packDryRun(pkgDir) {
  const r = spawnSync('npm pack --dry-run --json', {
    cwd: pkgDir,
    encoding: 'utf8',
    shell: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  if (r.status !== 0) {
    throw new Error(`npm pack --dry-run 失败（exit ${r.status}）：${String(r.stderr).trim()}`)
  }
  let list
  try {
    list = JSON.parse(r.stdout)
  } catch (err) {
    throw new Error(`npm pack --json 输出无法解析：${err.message}`)
  }
  const info = Array.isArray(list) ? list[0] : list
  if (!info || !Array.isArray(info.files)) {
    throw new Error('npm pack --json 输出缺 files 清单（npm 行为变化？fail closed）')
  }
  return info.files.map((f) => f.path)
}

function main() {
  const argv = process.argv.slice(2)
  const idx = argv.indexOf('--package')
  let only = null
  if (idx !== -1) {
    only = argv[idx + 1]
    if (!only || only.startsWith('--')) {
      console.error('[pack:check] --package 需要一个包名（如 --package @oas-ui/ui 或 --package ui）')
      process.exit(1)
    }
  }

  let packages = discoverPackages()
  if (only !== null) {
    packages = packages.filter((p) => p.name === only || p.name === `@oas-ui/${only}`)
    if (packages.length === 0) {
      console.error(
        `[pack:check] 未找到可发布包「${only}」（可发布包：${discoverPackages()
          .map((p) => p.name)
          .join(', ')}）`,
      )
      process.exit(1)
    }
  }

  let failed = false
  for (const { name, dir, pkg } of packages) {
    let files
    try {
      files = packDryRun(dir)
    } catch (err) {
      console.error(`[pack:check] ${name} → ${err.message}`)
      failed = true
      continue
    }
    const failures = checkPackage({ pkg, files })
    if (failures.length > 0) {
      failed = true
      for (const f of failures) console.error(`[pack:check] ${f}`)
    } else {
      console.log(`[pack:check] ${name} → ${files.length} 个文件 · 通过`)
    }
  }

  if (failed) {
    console.error('[pack:check] 发布包内容门禁未通过（逐条见上），exit 1')
    process.exit(1)
  }
  console.log(`[pack:check] ${packages.length} 个可发布包 tarball 内容全部通过`)
}

// 供单测 import 纯函数；直接执行时才跑 CLI（node --test 会加载本模块）
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main()
}
