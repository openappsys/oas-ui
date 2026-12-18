#!/usr/bin/env node
/**
 * IDE 支持三件套生成器（ESM，零依赖）：以 docs/api-manifest/*.json 为唯一数据源，
 * 产出随 @oas-ui/ui 发布的编辑器支持产物（TDD 自测见 generate.test.mjs）：
 *
 * 1. packages/ui/custom-elements.json —— Custom Elements Manifest 2.1（包根；
 *    package.json `customElements` 字段指向）。结构对齐 CEM schema 与主流语言服务器消费：
 *    modules[].kind = 'javascript-module'（按 manifest sourceFile 分组，同模块多 tag 合并），
 *    declarations[]：kind/class/name/tagName/customElement=true/attributes/events/slots/
 *    parts/members/cssProperties——type 一律 `{ text }` 包装；events 恒 `CustomEvent`（manifest
 *    detail 进 description）；cssVars 映射为标准 cssProperties（name + description 承载默认值，
 *    并附 manifest 元数据扩展字段 visibility / derived / formula / defaultToken）；parts 映射为
 *    标准部件条目并附扩展字段 visualProps；exports 每类一对（custom-element-definition + js）。
 * 2. packages/ui/dist/types/tag-names.d.ts —— 全量 HTMLElementTagNameMap 增强（**opt-in 独立入口**：
 *    class 直引；const-only 导出用 InstanceType<typeof …>；import 路径按 manifest
 *    sourceFile 的 src/ 后相对路径映射到 dist/types 镜像布局，错位时以 dist/types 实体自愈）。
 *    落 dist/types 而非包根：内容里的相对导入（./basic/…）以产物所在目录为基准解析，
 *    只有落在 dist/types 才解析得到真实 .d.ts；且包根文件会被仓库根 tsconfig 的
 *    packages/** glob include 扫入（声明失真即全仓 DOM 类型退化），不进仓库 tsconfig
 *    作用域才是真正的 opt-in。
 *    不默认并入 types/index.d.ts 自动链——全局 tag 映射与 monorepo src/dist 双声明、
 *    用户侧其他 WC 库的全局增强存在冲突面（本仓实测：组件自查询 closest('oas-icon')
 *    在 src/dist 双声明下 reduced to never）；消费方在自己的 d.ts 写一行
 *    `/// <reference types="@oas-ui/ui/tag-names" />` 显式启用。
 * 3. package.json 增加 `customElements` / `exports['./tag-names']` / files 三处接线。
 *
 * 用法：
 *   node scripts/ide/generate.mjs                 # 生成 / 覆盖（@oas-ui/ui build 末尾自动执行）
 *   node scripts/ide/generate.mjs --check         # 内存重算与磁盘逐字节比对，漂移 exit 1（对齐 ssr:check）
 *   node scripts/ide/generate.mjs --check --manifest-dir <dir> --dist-dir <dir>   # 测试注入路径
 *
 * 幂等：重复运行零 diff（modules 顺序 = index.json 首现顺序；键序固定）。
 * fail closed：manifest 类在 dist/types 找不到实体、module path/tagName 重复 → 抛错
 * （build 失败），绝不产出残缺产物。
 * 边界：manifest 的 unresolved（扫描盲区登记）不进 CEM；manifest 无 parts 的组件不发射
 * declaration.parts（零漂移）。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(HERE, '..', '..')
const DEFAULT_MANIFEST_DIR = path.join(REPO_ROOT, 'docs', 'api-manifest')
const DEFAULT_DIST_DIR = path.join(REPO_ROOT, 'packages', 'ui', 'dist')

const BUILD_HINT = '先跑 pnpm --filter @oas-ui/ui build 产出 dist/types'

/** manifest sourceFile → CEM module path（packages/ui/src/x/y.ts → ./dist/x/y.js，包根相对） */
export function modulePathFromSourceFile(sourceFile) {
  const marker = 'packages/ui/src/'
  const i = sourceFile.indexOf(marker)
  const rel = (i >= 0 ? sourceFile.slice(i + marker.length) : sourceFile).replace(/\.ts$/, '.js')
  return `./dist/${rel}`
}

/** manifest sourceFile → dist/types 相对 import 路径（→ ./x/y.js） */
export function typesRelPathFromSourceFile(sourceFile) {
  return modulePathFromSourceFile(sourceFile).replace(/^\.\/dist\//, './')
}

/**
 * 类引用形态：class 直接引用；const-only 导出（如 typography 的 OASText 是
 * `export declare const OASText: TypographyConstructor`）用 InstanceType<typeof …> 取实例类型。
 */
function typeRefExpr(relPath, className, constOnly) {
  return constOnly ? `InstanceType<typeof import('${relPath}').${className}>` : `import('${relPath}').${className}`
}

const CLASS_DECL_RE = (className) => new RegExp(`(?:export )?declare (?:abstract )?class ${className}\\b`)
const CONST_DECL_RE = (className) => new RegExp(`(?:export )?declare const ${className}\\b`)

/**
 * dist/types 自愈索引：className → 真实 .d.ts 相对路径（懒构建，仅 sourceFile 校验失败时走一次全树扫描）。
 * 背景：manifest 的 sourceFile 对少数子件组件记录的是所属实现文件而非类定义文件
 * （dropdown/context-menu 子件、oas-table）；自愈让类型引用永远指向真实定义文件。
 */
function buildSelfHealIndex(typesDir) {
  const index = new Map()
  const walk = (dir) => {
    let entries
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.name.endsWith('.d.ts')) {
        const text = fs.readFileSync(full, 'utf8')
        for (const m of text.matchAll(/(?:export )?declare (?:abstract )?class ([A-Za-z0-9_]+)\b/g)) {
          if (!index.has(m[1])) index.set(m[1], path.relative(typesDir, full).replaceAll('\\', '/'))
        }
      }
    }
  }
  walk(typesDir)
  return index
}

/**
 * 解析单条 manifest 的类引用（sourceFile 校验 → dist/types 自愈）。
 * 返回 { modulePath, typesRel, typeExpr }；找不到实体时**抛错**（fail closed）。
 */
function resolveClassRef(manifest, tagName, typesDir) {
  const sourceRel = typesRelPathFromSourceFile(manifest.sourceFile)
  const check = (rel) => {
    const dts = fs.readFileSync(path.join(typesDir, rel.replace(/\.js$/, '.d.ts')), 'utf8')
    if (CLASS_DECL_RE(manifest.className).test(dts)) return { constOnly: false }
    if (CONST_DECL_RE(manifest.className).test(dts)) return { constOnly: true }
    return null
  }
  if (fs.existsSync(path.join(typesDir, sourceRel.replace(/\.js$/, '.d.ts')))) {
    const shape = check(sourceRel)
    if (shape) {
      return {
        modulePath: modulePathFromSourceFile(manifest.sourceFile),
        typesRel: sourceRel,
        typeExpr: typeRefExpr(sourceRel, manifest.className, shape.constOnly),
      }
    }
  }
  // 自愈：全树定位真实类定义文件（错位场景量小，每次重建索引以简洁为准）
  const healed = buildSelfHealIndex(typesDir).get(manifest.className)
  if (healed) {
    const rel = `./${healed.replace(/\.d\.ts$/, '.js')}`
    const shape = check(rel)
    return {
      modulePath: `./dist/${rel.replace(/^\.\//, '')}`,
      typesRel: rel,
      typeExpr: typeRefExpr(rel, manifest.className, shape ? shape.constOnly : false),
    }
  }
  throw new Error(
    `[ide:generate] ${tagName}（${manifest.className}）在 dist/types 找不到类定义（sourceFile=${manifest.sourceFile}）；${BUILD_HINT}，或核对 api-manifest sourceFile`,
  )
}

/** attrs → CEM attributes（type = { text } 或省略；default 缺失即省略键；observed 不透传） */
function toAttributes(attrs) {
  return (attrs ?? []).map((attr) => {
    const out = { name: attr.name }
    if (attr.type !== undefined) out.type = { text: attr.type }
    if (attr.default !== undefined) out.default = attr.default
    return out
  })
}

/** props/methods → CEM members（field type = { text } 或省略 + privacy public；method 无 type） */
function toMembers(props, methods) {
  const members = (props ?? []).map((prop) => {
    const out = { kind: 'field', name: prop.name }
    if (prop.type !== undefined) out.type = { text: prop.type }
    out.privacy = 'public'
    return out
  })
  for (const method of methods ?? []) members.push({ kind: 'method', name: method.name })
  return members
}

/** 单个 manifest → CEM declaration（customElement/attributes/events/slots/members/cssProperties） */
export function buildDeclaration(manifest) {
  const declaration = {
    kind: 'class',
    name: manifest.className,
    tagName: manifest.tagName,
    customElement: true,
  }
  declaration.attributes = toAttributes(manifest.attrs)
  declaration.events = (manifest.events ?? []).map((event) => ({
    name: event.name,
    type: { text: 'CustomEvent' },
    description: event.detail ?? '',
  }))
  declaration.slots = (manifest.slots ?? []).map((slot) => ({ name: slot.name || '' }))
  const parts = (manifest.parts ?? []).map((part) => {
    const out = { name: part.name }
    if (Array.isArray(part.visualProps) && part.visualProps.length > 0) out.visualProps = part.visualProps
    return out
  })
  if (parts.length > 0) declaration.parts = parts
  declaration.members = toMembers(manifest.props, manifest.methods)
  const cssProperties = (manifest.cssVars ?? []).map((v) => {
    const out =
      v.default !== undefined && v.default !== null
        ? { name: v.name, description: `默认 ${v.default}` }
        : { name: v.name }
    if (v.visibility !== undefined) out.visibility = v.visibility
    if (v.derived === true) {
      out.derived = true
      if (v.formula !== undefined && v.formula !== null) out.formula = v.formula
    }
    if (v.defaultToken !== undefined && v.defaultToken !== null) out.defaultToken = v.defaultToken
    return out
  })
  if (cssProperties.length > 0) declaration.cssProperties = cssProperties
  return declaration
}

/**
 * manifest index（tag 数组）+ 读 manifest 回调 → CEM 2.1 对象。
 * 模块粒度 = sourceFile（→dist 路径）分组：同模块多 tag 合并为一条 module（多 declaration
 * + 多 exports）。fail closed：类找不到 / tagName 重复 → 抛错。
 */
export function buildCem(index, loadManifest, typesDir) {
  const byModule = new Map()
  for (const tag of index) {
    const manifest = loadManifest(tag)
    const ref = typesDir ? resolveClassRef(manifest, tag, typesDir) : null
    const modulePath = ref ? ref.modulePath : modulePathFromSourceFile(manifest.sourceFile)
    let bucket = byModule.get(modulePath)
    if (!bucket) {
      bucket = { modulePath, declarations: [], exports: [] }
      byModule.set(modulePath, bucket)
    }
    bucket.declarations.push(buildDeclaration({ ...manifest, tagName: tag }))
    bucket.exports.push(
      { kind: 'custom-element-definition', name: tag, declaration: { name: manifest.className } },
      { kind: 'js', name: manifest.className, declaration: { name: manifest.className } },
    )
  }
  // 守卫：tagName 全局唯一（重复 tag 或解析失败 → fail closed）
  const seenTags = new Set()
  const modules = []
  for (const bucket of byModule.values()) {
    for (const decl of bucket.declarations) {
      if (seenTags.has(decl.tagName)) throw new Error(`[ide:generate] tagName 重复：${decl.tagName}`)
      seenTags.add(decl.tagName)
    }
    modules.push({
      kind: 'javascript-module',
      path: bucket.modulePath,
      declarations: bucket.declarations,
      exports: bucket.exports,
    })
  }
  if (seenTags.size !== index.length) {
    throw new Error(
      `[ide:generate] tagName 数 ${seenTags.size} ≠ index 组件数 ${index.length}（重复 tag 或解析失败，fail closed）`,
    )
  }
  return { schemaVersion: '2.1.0', modules }
}

/** → tag-names.d.ts 全文（declare global HTMLElementTagNameMap，全量 tag） */
export function buildTagNames(index, loadManifest, typesDir) {
  const lines = []
  for (const tag of index) {
    const manifest = loadManifest(tag)
    const ref = typesDir ? resolveClassRef(manifest, tag, typesDir) : null
    const expr = ref
      ? ref.typeExpr
      : typeRefExpr(typesRelPathFromSourceFile(manifest.sourceFile), manifest.className, false)
    lines.push(`    '${tag}': ${expr}`)
  }
  return [
    '/**',
    ' * 全量 HTMLElementTagNameMap 增强（构建期由 scripts/ide/generate.mjs 生成，勿手改）。',
    ' * 数据源：docs/api-manifest/*.json —— TS 里 oas-* 的 DOM API 返回类型（createElement /',
    ' * querySelector 直取组件类）与类 property 类型检查随依赖生效。',
    ' */',
    'declare global {',
    '  interface HTMLElementTagNameMap {',
    ...lines,
    '  }',
    '}',
    'export {}',
    '',
  ].join('\n')
}

/** 读 manifest 目录 + dist/types 校验目录 → 两产物内容（确定性） */
export function computeArtifacts({ manifestDir, distDir }) {
  const index = JSON.parse(fs.readFileSync(path.join(manifestDir, 'index.json'), 'utf8'))
  const loadManifest = (tag) => JSON.parse(fs.readFileSync(path.join(manifestDir, `${tag}.json`), 'utf8'))
  const cem = buildCem(index, loadManifest, path.join(distDir, 'types'))
  return {
    // 清单落包根（package.json customElements 字段指向 ./custom-elements.json）
    'custom-elements.json': `${JSON.stringify(cem, null, 2)}\n`,
    // 类型增强为 opt-in 独立入口（落 dist/types，与 buildTagNames 的导入基准目录一致；
    // 不并入 types/index.d.ts 自动链）：全局 tag 映射与 monorepo src/dist 双声明、
    // 用户侧其他 WC 库的全局增强存在冲突面——显式一行引用才生效，是 WC 生态通行做法。
    'tag-names.d.ts': buildTagNames(index, loadManifest, path.join(distDir, 'types')),
  }
}

/**
 * 产物落盘路径。tag-names.d.ts 必须落 dist/types：内容里的相对导入（./basic/…）以产物
 * 所在目录为基准，落 dist/types 才解析得到真实 .d.ts（落包根全部解析失败 → 增强空转退化为
 * any）；同时避开仓库根 tsconfig 的 packages/** glob include（包根声明失真会扫进仓库
 * typecheck，致全仓 DOM 查询退化为 any）。custom-elements.json 保持包根
 * （package.json customElements 字段指向）。
 */
function artifactPaths(distDir) {
  const packageRoot = path.resolve(distDir, '..')
  return [
    { rel: 'custom-elements.json', abs: path.join(packageRoot, 'custom-elements.json') },
    { rel: 'tag-names.d.ts', abs: path.join(distDir, 'types', 'tag-names.d.ts') },
  ]
}

const readIndexDts = () => null

/** 写盘产物（generate 模式；dist/types 缺失时拒绝写入——先 build 产出类型基底） */
export function generateArtifacts({ manifestDir, distDir }) {
  const typesDir = path.join(distDir, 'types')
  if (!fs.existsSync(typesDir)) {
    throw new Error(`[ide:generate] ${typesDir} 不存在——${BUILD_HINT}`)
  }
  const artifacts = computeArtifacts({ manifestDir, distDir })
  for (const { rel, abs } of artifactPaths(distDir)) {
    fs.mkdirSync(path.dirname(abs), { recursive: true })
    fs.writeFileSync(abs, artifacts[rel])
  }
  return artifacts
}

/**
 * tag-names.d.ts 导入可解析守卫：内容里每个 `import('./x/y.js')` 说明符从产物所在目录
 * 必须解析到实际存在的 .d.ts（`./x/y.js` → `<dir>/x/y.d.ts`）。返回缺失说明符列表
 * （空 = 通过）。纯函数（内容 + 目录 → 缺失清单），--check 与单测共用。
 */
export function unresolvedImportSpecifiers(content, artifactDir) {
  const missing = []
  for (const m of content.matchAll(/import\('(\.[^']+)'\)/g)) {
    const dts = path.join(artifactDir, m[1].replace(/\.js$/, '.d.ts'))
    if (!fs.existsSync(dts)) missing.push(m[1])
  }
  return missing
}

/** 包根历史落点守卫：packages/ui/tag-names.d.ts 残留（旧版产物落点）会误导消费方解析，存在即报路径 */
export function staleRootTagNames(distDir) {
  const legacy = path.join(path.resolve(distDir, '..'), 'tag-names.d.ts')
  return fs.existsSync(legacy) ? legacy : null
}

/** 内存重算 vs 磁盘逐字节比对 → { ok, drift: [路径] }（--check 模式核心；产物缺失 = 漂移，一次性列全） */
export function checkArtifacts({ manifestDir, distDir }) {
  const typesDir = path.join(distDir, 'types')
  const drift = []
  const artifacts = computeArtifacts({ manifestDir, distDir })
  for (const { rel, abs } of artifactPaths(distDir)) {
    const actual = fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : null
    if (actual !== artifacts[rel]) drift.push(rel)
  }
  // 守卫 a：导入说明符必须从产物目录解析到真实 .d.ts（相对导入可解析 = 类型增强真正生效）
  const missingImports = unresolvedImportSpecifiers(artifacts['tag-names.d.ts'], typesDir)
  if (missingImports.length > 0) {
    drift.push(`tag-names.d.ts 导入不可解析（产物目录下找不到 .d.ts）：${missingImports.join(', ')}`)
  }
  // 守卫 b：包根历史落点不得残留（存在即提示删除）
  const staleRoot = staleRootTagNames(distDir)
  if (staleRoot) {
    drift.push(`包根残留 tag-names.d.ts（历史落点，请删除）：${staleRoot}`)
  }
  return { ok: drift.length === 0, drift }
}

const KNOWN_FLAGS = new Set(['--check', '--manifest-dir', '--dist-dir'])

export function parseArgs(argv) {
  const args = { check: false, manifestDir: DEFAULT_MANIFEST_DIR, distDir: DEFAULT_DIST_DIR }
  for (let i = 0; i < argv.length; i++) {
    if (!KNOWN_FLAGS.has(argv[i])) {
      // 未知参数 fail fast（防 --chek 拼错被静默忽略）
      throw new Error(`[ide:generate] 未知参数「${argv[i]}」；可用：--check / --manifest-dir <dir> / --dist-dir <dir>`)
    }
    if (argv[i] === '--check') args.check = true
    else if (argv[i] === '--manifest-dir') {
      if (argv[i + 1] === undefined || argv[i + 1].startsWith('--')) {
        throw new Error('[ide:generate] --manifest-dir 需要一个目录参数（用法：--manifest-dir <dir>）')
      }
      args.manifestDir = path.resolve(argv[++i])
    } else if (argv[i] === '--dist-dir') {
      if (argv[i + 1] === undefined || argv[i + 1].startsWith('--')) {
        throw new Error('[ide:generate] --dist-dir 需要一个目录参数（用法：--dist-dir <dir>）')
      }
      args.distDir = path.resolve(argv[++i])
    }
  }
  return args
}

function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.check) {
    const { ok, drift } = checkArtifacts(args)
    if (!ok) {
      console.error(
        `[ide:generate] IDE 产物漂移（${BUILD_HINT} 后重新跑 scripts/ide/generate.mjs 刷新）：${drift.join(', ')}`,
      )
      process.exit(1)
    }
    console.log('[ide:generate] IDE 产物校验通过（custom-elements.json / tag-names.d.ts）')
    return
  }
  const artifacts = generateArtifacts(args)
  const paths = artifactPaths(args.distDir)
    .map(({ abs }) => abs)
    .join(' / ')
  console.log(`[ide:generate] 已写 ${Object.keys(artifacts).length} 个 IDE 产物：${paths}`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main()
}
