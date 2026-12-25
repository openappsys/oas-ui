#!/usr/bin/env node
/**
 * core-deps：core 包依赖方向与运行时纯净度门禁。
 *
 * 为什么 core 必须零外部依赖、零上层耦合（浏览器 / SSR 共用运行时理由）：
 * - `@oas-ui/core` 是 Web Components 基座运行时，同一份代码既跑在浏览器端，也跑在
 *   SSR（服务端渲染）/ 非 DOM 或边缘运行时环境。反向依赖上层包（ui / i18n / icons / theme）
 *   会闭合成包级循环依赖，破坏分层、按需分包与 core 独立演进；
 * - core 运行时代码不得绑定第三方裸包，也不得绑定 `node:*` 或裸名 Node 内置模块
 *   （`node:fs` / `fs` 等）——Node 内置模块在浏览器端不存在，把 core 绑到 Node 专属能力
 *   会直接破坏浏览器 bundle 与跨运行时可用性；
 * - `import type` / `export type ... from` / `import('...')` 类型查询虽然不产生运行时代码，
 *   但同样在源码与类型声明层面把上层包拉进 core 的类型契约，故与值导入同口径检查；
 * - `packages/core/package.json` 禁止出现 `dependencies` / `peerDependencies` /
 *   `optionalDependencies` 字段——空对象 `{}` 同样违规：字段一旦存在，后续添加依赖不再需要
 *   改动结构，容易起步漂移，故从字段存在性上拦截。
 *
 * 规则（违规原因码 reason）：
 *   - forbidden-upstream：`@oas-ui/ui` / `@oas-ui/i18n` / `@oas-ui/icons` / `@oas-ui/theme`
 *     （含 `/` 子路径前缀）；
 *   - escape-relative：以 `.` 开头的相对导入经 path.resolve + path.relative 判定后越出
 *     `core/src` 目录（含 Windows 跨盘符解析为绝对路径的情形）；
 *   - stranger-bare：除相对导入与 `@oas-ui/core`（含 `@oas-ui/core/...` 自引用子路径）之外
 *     的一切非相对裸导入（第三方包、Node 内置模块、其他外部包均算）；
 *   - dependencies-field：`packages/core/package.json` 出现 `dependencies` /
 *     `peerDependencies` / `optionalDependencies` 任一字段（空对象 `{}` 也算）。
 *
 * 扫描范围与 AST 提取口径（禁止用正则解析 import）：
 * - 默认扫描 `packages/core/src` 下 `.ts` / `.tsx` / `.mts` / `.cts` 文件，默认排除
 *   `.test.*` 与 `.spec.*` 测试文件（测试夹具可用 vitest / Node API；`includeTests: true` 可开启）；
 * - 全部说明符通过 TypeScript 编译器 AST 遍历提取，覆盖：
 *   1) ImportDeclaration（含 import type、默认/命名/命名空间导入与副作用 import '...'）；
 *   2) ExportDeclaration 带 moduleSpecifier（export ... from / export * from / export type ... from）；
 *   3) ImportEqualsDeclaration 外部模块引用（import x = require('...')）；
 *   4) 动态 import(...)（ImportKeyword CallExpression 的字符串字面量或无插值模板字面量参数）；
 *   5) ImportTypeNode 类型查询 import('...')（LiteralType 内字面量或无插值模板字面量）。
 *   字符串、模板文本、注释里出现的假 import 代码文本不是 AST 导入节点，天然不误报；
 *   带插值的动态模板导入（模板串内嵌 ${name} 等占位表达式）非静态说明符，不按固定字面量误报。
 * - 引擎兼容：优先走经典编译器 `ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true)`
 *   （TypeScript ≤6 或含进程内 JS 编译器 API 的版本）；当前仓库 TypeScript 7 原生编译器根入口
 *   仅导出版本号、不再导出 JS `createSourceFile`，此时回退官方 `typescript/sync`（兼容 7.0 的
 *   `unstable/sync`）`API.createSourceFile` 解码出的本地 AST（节点带 `kind` / `forEachChild` /
 *   `getStart`，`SyntaxKind` 取自 `typescript/ast`）。每文件遍历完立即 `dispose()` 释放文件租约，
 *   进程退出前 `closeTs7Api()` 关闭服务实例，不留驻留子进程。
 *
 * 用法：node scripts/check-core-deps.mjs（脚本名 `core-deps:check`；自测 `scripts/check-core-deps.test.mjs`）
 */
import * as fs from 'node:fs'
import { builtinModules, createRequire } from 'node:module'
import * as path from 'node:path'
import { pathToFileURL } from 'node:url'

export const CORE_DEPS_RULE = 'core-deps'
export const UPSTREAM_PACKAGES = ['@oas-ui/ui', '@oas-ui/i18n', '@oas-ui/icons', '@oas-ui/theme']
export const DEPENDENCY_FIELDS = ['dependencies', 'peerDependencies', 'optionalDependencies']
export const SOURCE_EXTENSIONS = ['.ts', '.tsx', '.mts', '.cts']

const ROOT = path.resolve(import.meta.dirname, '..')
export const DEFAULT_SRC_DIR = path.join(ROOT, 'packages/core/src')
export const DEFAULT_PKG_JSON = path.join(ROOT, 'packages/core/package.json')
const SELF_PACKAGE = '@oas-ui/core'

const NODE_BUILTINS = new Set(builtinModules.flatMap((m) => [m, m.replace(/^node:/, '')]))

/* -------------------------------------------------------------------------- */
/* TypeScript AST 引擎（经典 ts.createSourceFile 优先；TS7 原生 sync API 回退） */
/* -------------------------------------------------------------------------- */

const requireTs = createRequire(import.meta.url)
const tsRoot = requireTs('typescript')
const hasClassicTs = typeof tsRoot.createSourceFile === 'function'

function loadTsSubpath(...specs) {
  for (const spec of specs) {
    try {
      return requireTs(spec)
    } catch (error) {
      if (error?.code !== 'ERR_PACKAGE_PATH_NOT_EXPORTED') throw error
    }
  }
  throw new Error(`无法加载 TypeScript 子路径导出：${specs.join(' / ')}`)
}

// K 为数值枚举常量（注意 TS7 反向映射含 FirstStatement / FirstTemplateToken 等别名，
// 比较一律用常量数值本身，不依赖 SyntaxKind[node.kind] 反查字符串名）
const K = hasClassicTs ? tsRoot.SyntaxKind : loadTsSubpath('typescript/ast', 'typescript/unstable/ast').SyntaxKind

let ts7State = null
if (!hasClassicTs) {
  const tsSync = loadTsSubpath('typescript/sync', 'typescript/unstable/sync')
  ts7State = { API: tsSync.API, api: null }
}

function getTs7Api() {
  if (!ts7State) throw new Error('内部错误：当前并非 TS7 引擎分支')
  if (!ts7State.api) {
    ts7State.api = new ts7State.API()
    process.once('exit', closeTs7Api)
  }
  return ts7State.api
}

/** 关闭 TS7 语法服务实例（幂等；CLI 收尾与进程退出钩子调用） */
export function closeTs7Api() {
  if (!ts7State?.api) return
  const api = ts7State.api
  ts7State.api = null
  try {
    api.close()
  } catch {
    // 进程退出阶段尽力关闭；忽略已关闭或句柄已释放异常
  }
}

function isStaticStringLiteralLike(node) {
  return Boolean(node) && (node.kind === K.StringLiteral || node.kind === K.NoSubstitutionTemplateLiteral)
}

function lineOfNode(sourceFile, node) {
  try {
    const pos = typeof node.getStart === 'function' ? node.getStart(sourceFile) : node.pos
    return sourceFile.getLineAndCharacterOfPosition(Math.max(0, pos)).line + 1
  } catch {
    return 1
  }
}

/**
 * 用 AST 提取单个源文件中的全部静态模块说明符（含 import type 与 ImportType 类型查询）。
 * 返回数组元素 `{ specifier, line }`（按源码遍历顺序，行号 1 起）。
 */
export function extractImportSpecifiers(fileName, code) {
  const out = []

  const visitWithSource = (sourceFile) => {
    const pushIfStringLike = (litNode, posNode) => {
      if (!isStaticStringLiteralLike(litNode)) return
      out.push({ specifier: litNode.text, line: lineOfNode(sourceFile, posNode ?? litNode) })
    }

    const visit = (node) => {
      if (!node || typeof node !== 'object') return

      if (node.kind === K.ImportDeclaration) {
        pushIfStringLike(node.moduleSpecifier, node)
      } else if (node.kind === K.ExportDeclaration) {
        if (node.moduleSpecifier) pushIfStringLike(node.moduleSpecifier, node)
      } else if (node.kind === K.ImportEqualsDeclaration) {
        const ref = node.moduleReference
        if (ref && ref.kind === K.ExternalModuleReference) pushIfStringLike(ref.expression, node)
      } else if (node.kind === K.CallExpression) {
        if (node.expression?.kind === K.ImportKeyword && node.arguments?.length) {
          pushIfStringLike(node.arguments[0], node)
        }
      } else if (node.kind === K.ImportType) {
        const arg = node.argument
        // import('...') 在 TS AST 中 argument 为 LiteralType（.literal 为字符串/无插值模板字面量）；
        // 同时兼容直接为字面量节点的形态
        const lit = arg && arg.kind === K.LiteralType ? arg.literal : arg
        pushIfStringLike(lit, node)
      }

      node.forEachChild((child) => {
        visit(child)
      })
    }

    visit(sourceFile)
  }

  if (hasClassicTs) {
    // 经典编译器 API：ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true)
    const sourceFile = tsRoot.createSourceFile(fileName, code, tsRoot.ScriptTarget.Latest, true)
    visitWithSource(sourceFile)
  } else {
    const retained = getTs7Api().createSourceFile(fileName, code)
    try {
      visitWithSource(retained.sourceFile)
    } finally {
      retained.dispose()
    }
  }

  return out
}

/* -------------------------------------------------------------------------- */
/* 纯函数判定（红绿两侧单测直接调用）                                          */
/* -------------------------------------------------------------------------- */

/**
 * 单条模块说明符分类：
 * @param {string} specifier 模块说明符
 * @param {string} [fromFile] 所在源文件路径（用于解析相对导入基准目录）
 * @param {string} [srcDir] core 源根目录（相对导入不得越出该目录）
 * @returns {null | { reason: 'forbidden-upstream' | 'escape-relative' | 'stranger-bare', message: string }}
 */
export function classifyImport(specifier, fromFile = path.join(DEFAULT_SRC_DIR, 'index.ts'), srcDir = DEFAULT_SRC_DIR) {
  if (typeof specifier !== 'string') return null

  // a) 上层包反向依赖（含 / 子路径）
  for (const pkg of UPSTREAM_PACKAGES) {
    if (specifier === pkg || specifier.startsWith(`${pkg}/`)) {
      return {
        reason: 'forbidden-upstream',
        message: `core 是最底层 Web Components 运行时，禁止反向依赖上层包 ${pkg}（含 import type / 类型查询——源码与类型均不得与上层包耦合）`,
      }
    }
  }

  // b) 相对导入逃逸检测（path.resolve + path.relative，兼容 Windows 盘符）
  if (specifier.startsWith('.')) {
    const fromAbs = path.resolve(fromFile)
    const srcAbs = path.resolve(srcDir)
    const target = path.resolve(path.dirname(fromAbs), specifier)
    const rel = path.relative(srcAbs, target)
    const escaped = rel === '..' || rel.startsWith(`..${path.sep}`) || rel.startsWith('../') || path.isAbsolute(rel)
    if (escaped) {
      return {
        reason: 'escape-relative',
        message: `相对导入解析后越出 core/src 边界（解析至 ${target}），core 不得借相对路径绕过包边界引用外部目录`,
      }
    }
    return null
  }

  // 自引用放行：@oas-ui/core 与 @oas-ui/core/* 子路径
  if (specifier === SELF_PACKAGE || specifier.startsWith(`${SELF_PACKAGE}/`)) return null

  // c) 其余一切裸导入（第三方包、Node 内置模块、其他外部包）
  const bareName = specifier.startsWith('node:') ? specifier.slice('node:'.length) : specifier
  if (specifier.startsWith('node:') || NODE_BUILTINS.has(bareName)) {
    return {
      reason: 'stranger-bare',
      message: `core 是浏览器与 SSR 共用运行时，运行时代码不得绑定 Node 内置模块（${specifier} 在浏览器端不可用）`,
    }
  }
  return {
    reason: 'stranger-bare',
    message: `core 运行时必须零外部裸依赖，禁止导入第三方/外部包裸说明符（${specifier}）；@oas-ui/core 自引用与 src 内相对导入除外`,
  }
}

/**
 * 递归列出目录下的源文件（.ts/.tsx/.mts/.cts）。
 * 默认排除 `.test.*` / `.spec.*` 测试文件；includeTests: true 时一并纳入。
 * 返回按路径排序的绝对路径数组，保证输出确定性。
 */
export function listCoreSourceFiles(srcDir = DEFAULT_SRC_DIR, { includeTests = false } = {}) {
  const base = path.resolve(srcDir)
  const out = []

  const walk = (dir) => {
    const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))
    for (const entry of entries) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules') continue
        walk(full)
        continue
      }
      if (!entry.isFile()) continue
      const ext = path.extname(entry.name).toLowerCase()
      if (!SOURCE_EXTENSIONS.includes(ext)) continue
      if (!includeTests) {
        const stem = entry.name.slice(0, -ext.length)
        if (stem.endsWith('.test') || stem.endsWith('.spec')) continue
      }
      out.push(full)
    }
  }

  walk(base)
  return out
}

function auditFiles(files, srcDir) {
  const violations = []
  for (const file of files) {
    const code = fs.readFileSync(file, 'utf8')
    for (const item of extractImportSpecifiers(file, code)) {
      const hit = classifyImport(item.specifier, file, srcDir)
      if (!hit) continue
      violations.push({
        rule: CORE_DEPS_RULE,
        reason: hit.reason,
        file,
        line: item.line,
        specifier: item.specifier,
        message: hit.message,
      })
    }
  }
  return violations
}

/**
 * 审计目录下全部（默认非测试）源文件的 import/export 说明符。
 * 返回违规数组（零违规为 `[]`）；违规项 `{ rule, reason, file, line, specifier, message }`。
 */
export function auditCoreSources(srcDir = DEFAULT_SRC_DIR, { includeTests = false } = {}) {
  const srcAbs = path.resolve(srcDir)
  return auditFiles(listCoreSourceFiles(srcAbs, { includeTests }), srcAbs)
}

function findJsonFieldLine(rawText, field) {
  const needle = `"${field}"`
  const lines = rawText.split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].includes(needle)) return i + 1
  }
  return 1
}

/**
 * 审计 package.json 的依赖字段：出现 dependencies / peerDependencies / optionalDependencies
 * 任一字段（哪怕值为空对象 `{}`）即违规，返回违规数组（零违规为 `[]`）。
 * @param {string | Record<string, unknown>} [pkgJsonPathOrObject] package.json 路径或已解析对象
 */
export function auditCorePackageJson(pkgJsonPathOrObject = DEFAULT_PKG_JSON) {
  const isPath = typeof pkgJsonPathOrObject === 'string'
  const file = isPath ? path.resolve(pkgJsonPathOrObject) : 'package.json'
  const rawText = isPath ? fs.readFileSync(file, 'utf8') : ''
  const pkg = isPath ? JSON.parse(rawText) : (pkgJsonPathOrObject ?? {})

  const violations = []
  for (const field of DEPENDENCY_FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(pkg, field)) continue
    violations.push({
      rule: CORE_DEPS_RULE,
      reason: 'dependencies-field',
      field,
      file,
      line: isPath ? findJsonFieldLine(rawText, field) : 1,
      specifier: field,
      message: `package.json 禁止出现 ${field} 字段（空对象 {} 同样违规——防起步漂移）；core 为浏览器/SSR 共用零外部依赖运行时，不允许声明运行、对等或可选依赖`,
    })
  }
  return violations
}

/* -------------------------------------------------------------------------- */
/* CLI（对真实仓库断言）                                                      */
/* -------------------------------------------------------------------------- */

function formatPathForDisplay(file) {
  const rel = path.relative(ROOT, file)
  const text = rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? rel : file
  return text.replaceAll('\\', '/')
}

function main() {
  try {
    const files = listCoreSourceFiles(DEFAULT_SRC_DIR)
    const violations = [...auditFiles(files, DEFAULT_SRC_DIR), ...auditCorePackageJson(DEFAULT_PKG_JSON)]

    if (violations.length > 0) {
      for (const v of violations) {
        const tag =
          v.reason === 'forbidden-upstream'
            ? '上层包依赖'
            : v.reason === 'escape-relative'
              ? '相对导入越界'
              : v.reason === 'stranger-bare'
                ? '外部裸依赖'
                : 'package.json 依赖字段'
        console.error(
          `FAIL [core-deps/${v.reason}｜${tag}] ${formatPathForDisplay(v.file)}:${v.line}  说明符/字段：${v.specifier}  原因：${v.message}`,
        )
      }
      console.error(
        `[core-deps] 依赖方向门禁未通过：共 ${violations.length} 处违规。core 必须保持不依赖上层包、零外部运行时依赖。`,
      )
      process.exitCode = 1
      return
    }

    console.log(
      `PASS [core-deps] 扫描 packages/core/src 下 ${files.length} 个源文件与 packages/core/package.json：` +
        '无上层包反向依赖、无相对路径逃逸、无外部裸依赖、无 dependencies/peerDependencies/optionalDependencies 字段',
    )
  } catch (error) {
    console.error(`[core-deps] 门禁执行异常（按失败处理）：${error?.stack ?? error?.message ?? String(error)}`)
    process.exitCode = 1
  } finally {
    closeTs7Api()
  }
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  main()
}
