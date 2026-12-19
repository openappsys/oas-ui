import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'

/**
 * `@oas-ui/theme` 是纯 CSS token 包：`import '@oas-ui/theme'` 是副作用导入。
 * TS 7 新增 TS2882（副作用导入必须可解析到模块或类型声明），`*.css` 通配声明
 * 匹配不到无扩展名的裸包名，因此包自带 `index.d.ts`（仅 `export {}`）作为类型
 * 入口；打包器与 Node 忽略 exports 里的 `types` 条件仍走 `default` 加载 CSS，
 * 运行时零变化。
 *
 * 本测试固化该契约，防止回漂：
 * 1. 静态断言：package.json 的 types / exports['.'] / files 与 index.d.ts 内容；
 * 2. 真实 TS 解析：临时目录搭最小消费方（真实 package.json + index.d.ts 复制进
 *    node_modules），跑当前仓库 TypeScript 的 tsc 子进程验证各导入形态；
 * 3. 负对照：模拟修复前的旧清单形态必须报 TS2882——证明本测试真的抓得住回漂。
 */
const themeDir = import.meta.dirname
const pkg = JSON.parse(readFileSync(join(themeDir, 'package.json'), 'utf8'))

/** strip 注释（JSDoc 块 + 行注释）后的声明文件正文 */
function stripComments(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|\s)\/\/[^\n]*/g, '$1')
    .trim()
}

describe('theme 类型入口契约（package.json + index.d.ts）', () => {
  it('types 指向 index.d.ts（同步修复 node10 旧解析路径）', () => {
    expect(pkg.types).toBe('./index.d.ts')
  })

  it('exports["."] 为条件对象：types 在前、default（CSS）在后', () => {
    expect(pkg.exports['.']).toEqual({ types: './index.d.ts', default: './index.css' })
    expect(Object.keys(pkg.exports['.'])).toEqual(['types', 'default'])
  })

  it('files 同时包含 index.d.ts 与 index.css（两者都必须进发布包）', () => {
    expect(pkg.files).toContain('index.d.ts')
    expect(pkg.files).toContain('index.css')
  })

  it('index.d.ts 存在且去掉注释后仅剩 export {}（无任何运行时导出面）', () => {
    const dtsPath = join(themeDir, 'index.d.ts')
    expect(existsSync(dtsPath)).toBe(true)
    const body = stripComments(readFileSync(dtsPath, 'utf8'))
    expect(body).toBe('export {}')
  })
})

// ---------- 真实 TS 解析验证（tsc 子进程，bundler 解析 + esnext） ----------

const require = createRequire(import.meta.url)
const tsPkgJsonPath = require.resolve('typescript/package.json')
const tsPkg = JSON.parse(readFileSync(tsPkgJsonPath, 'utf8'))
const tscBin = join(dirname(tsPkgJsonPath), tsPkg.bin.tsc)

interface TempSuite {
  root: string
  /** 按消费方文件名（不含扩展名）归组的诊断码 */
  codesByFile: Map<string, string[]>
  exitCode: number | null
}

/** 在临时目录搭最小消费方（复制真实包文件进 node_modules）并跑一次 tsc */
function compileTempSuite(setup: (nmDir: string, root: string) => string[]): TempSuite {
  const root = mkdtempSync(join(tmpdir(), 'oas-theme-types-'))
  const nmDir = join(root, 'node_modules', '@oas-ui', 'theme')
  mkdirSync(nmDir, { recursive: true })
  copyFileSync(join(themeDir, 'package.json'), join(nmDir, 'package.json'))
  copyFileSync(join(themeDir, 'index.d.ts'), join(nmDir, 'index.d.ts'))
  copyFileSync(join(themeDir, 'index.css'), join(nmDir, 'index.css'))

  const consumers = setup(nmDir, root)
  const r = spawnSync(
    process.execPath,
    [
      tscBin,
      '--noEmit',
      '--moduleResolution',
      'bundler',
      '--module',
      'esnext',
      '--target',
      'es2022',
      '--strict',
      '--esModuleInterop',
      '--pretty',
      'false',
      ...consumers,
    ],
    { cwd: root, encoding: 'utf8' },
  )
  const codesByFile = new Map<string, string[]>()
  for (const m of `${r.stdout ?? ''}${r.stderr ?? ''}`.matchAll(/^([\w.-]+\.ts)\(\d+,\d+\): error (TS\d+)/gm)) {
    const file = m[1]
    const code = m[2]
    if (!file || !code) continue
    const list = codesByFile.get(file) ?? []
    list.push(code)
    codesByFile.set(file, list)
  }
  return { root, codesByFile, exitCode: r.status }
}

let main: TempSuite
let legacy: TempSuite
const suites: TempSuite[] = []

beforeAll(() => {
  // 主套件：当前真实清单形态，四种导入形态一次编译
  main = compileTempSuite((_nmDir, root) => {
    writeFileSync(join(root, 'side-effect.ts'), "import '@oas-ui/theme'\n")
    writeFileSync(join(root, 'default-import.ts'), "import theme from '@oas-ui/theme'\n")
    writeFileSync(join(root, 'named-import.ts'), "import { x } from '@oas-ui/theme'\n")
    writeFileSync(join(root, 'css-ambient.d.ts'), "declare module '*.css'\n")
    writeFileSync(join(root, 'css-subpath.ts'), "import '@oas-ui/theme/index.css'\n")
    return [
      join(root, 'side-effect.ts'),
      join(root, 'default-import.ts'),
      join(root, 'named-import.ts'),
      join(root, 'css-ambient.d.ts'),
      join(root, 'css-subpath.ts'),
    ]
  })
  suites.push(main)

  // 负对照套件：回写修复前的旧清单形态（types → index.css、exports "." 字符串、无 index.d.ts）
  legacy = compileTempSuite((nmDir, root) => {
    const legacyPkg = JSON.parse(readFileSync(join(nmDir, 'package.json'), 'utf8'))
    legacyPkg.types = './index.css'
    legacyPkg.exports['.'] = './index.css'
    writeFileSync(join(nmDir, 'package.json'), JSON.stringify(legacyPkg, null, 2))
    rmSync(join(nmDir, 'index.d.ts'))
    writeFileSync(join(root, 'side-effect.ts'), "import '@oas-ui/theme'\n")
    return [join(root, 'side-effect.ts')]
  })
  suites.push(legacy)
}, 120_000)

afterEach(() => {
  // 清理已跑完的临时目录（每次断言后不重复删，统一在这里兜底）
  while (suites.length > 0) {
    const s = suites.pop()
    if (s) rmSync(s.root, { recursive: true, force: true })
  }
})

describe('真实 TS 解析（bundler + esnext）', () => {
  it("副作用导入 import '@oas-ui/theme' 零诊断（TS2882 消除）", () => {
    expect(main.codesByFile.get('side-effect.ts') ?? []).toEqual([])
    // 整套文件里只有故意报错的两个负例文件有诊断
    expect([...main.codesByFile.keys()].sort()).toEqual(['default-import.ts', 'named-import.ts'])
  })

  it('默认导入报 TS1192（模块无默认导出）', () => {
    expect(main.codesByFile.get('default-import.ts')).toEqual(['TS1192'])
  })

  it('具名导入报 TS2305（模块无对应具名导出）', () => {
    expect(main.codesByFile.get('named-import.ts')).toEqual(['TS2305'])
  })

  it("子路径 import '@oas-ui/theme/index.css' 配合 declare module '*.css' 不回归", () => {
    expect(main.codesByFile.get('css-subpath.ts') ?? []).toEqual([])
  })

  it('负对照：旧清单形态（types 指向 CSS、exports 字符串）副作用导入必报 TS2882', () => {
    expect(legacy.codesByFile.get('side-effect.ts')).toEqual(['TS2882'])
  })
})
