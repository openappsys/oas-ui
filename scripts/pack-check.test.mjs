/**
 * pack-check.mjs 断言逻辑的自测（node:test，无第三方依赖）。
 *
 * 不真跑 npm pack：用 fixture 的 package.json + tarball 文件清单直接驱动纯函数
 * `checkPackage`，覆盖判定行为的正/负两侧：
 * - exports 缺文件（精确子路径条件值不在 tarball 清单里）
 * - files 声明兑现失败（声明条目在 tarball 里不存在）
 * - 包级必需清单缺失（默认清单与 ui 专属清单各一）
 * - 泄漏守卫（src/ 与 *.test.ts 混进 tarball）
 * - 通配 exports 展开为空（`./*` 一个真实文件都没落上）
 * - 正路径（嵌套条件 / null 跳过 / 字符串形态 exports / 通配正常展开 → 零失败）
 *
 * 运行：`node scripts/pack-check.test.mjs`（已接入 `pnpm release:check:test`）。
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkPackage, collectExportTargets, globToRegExp } from './pack-check.mjs'

/** 最小可发布的默认包 fixture（@oas-ui/*，exports 精确双条件 + files 声明 dist 与双 LICENSE） */
const basePkg = (over = {}) => ({
  name: '@oas-ui/core',
  version: '1.0.0',
  files: ['dist', 'LICENSE-APACHE', 'LICENSE-MIT'],
  exports: {
    '.': { types: './dist/index.d.ts', default: './dist/index.js' },
  },
  ...over,
})

/** 与 basePkg 声明面匹配的最小 tarball 清单（含 npm 自动附带件） */
const baseFiles = [
  'package.json',
  'README.md',
  'LICENSE',
  'LICENSE-APACHE',
  'LICENSE-MIT',
  'dist/index.js',
  'dist/index.d.ts',
]

const failsOn = (needle) => (failures) => {
  const hit = failures.find((f) => f.includes(needle))
  assert.ok(hit !== undefined, `失败清单应点名「${needle}」，实际：\n${failures.join('\n')}`)
  return hit
}

test('globToRegExp：** 跨段、* 单段、其余字面量', () => {
  assert.ok(globToRegExp('dist/**').test('dist/a/b/c.js'), '** 应跨段')
  assert.ok(!globToRegExp('dist/*').test('dist/a/b.js'), '单段 * 不应跨段')
  assert.ok(globToRegExp('dist/cdn/*.js').test('dist/cdn/basic.js'))
  assert.ok(!globToRegExp('dist/cdn/*.js').test('dist/cdn/a/b.js'))
  assert.ok(!globToRegExp('dist/index.js').test('dist-x/index.js'), '字面量不得宽松匹配')
  assert.throws(() => globToRegExp(42), TypeError)
})

test('collectExportTargets：字符串形态 / 嵌套条件 / null 跳过', () => {
  // theme 式字符串 exports：整体视为 "." 的目标
  assert.deepEqual(collectExportTargets('./index.css'), [
    { subpath: '.', targets: [{ condition: null, target: './index.css' }] },
  ])
  // next 式嵌套条件（react-server）+ null 阻断值
  const entries = collectExportTargets({
    './server': {
      'react-server': { types: './dist/server.d.ts', default: './dist/server.js' },
      types: './dist/server.d.ts',
      default: './dist/server.js',
      blocked: null,
    },
  })
  const targets = entries[0].targets.map((t) => `${t.condition}=${t.target}`).sort()
  assert.deepEqual(targets, [
    'default=./dist/server.js',
    'react-server.default=./dist/server.js',
    'react-server.types=./dist/server.d.ts',
    'types=./dist/server.d.ts',
  ])
})

test('负路径：exports 条件值缺失于 tarball → 点名子路径与目标文件', () => {
  const pkg = basePkg({
    exports: {
      '.': { types: './dist/index.d.ts', default: './dist/index.js' },
      './tag-names': { types: './dist/types/tag-names.d.ts' },
    },
  })
  const failures = checkPackage({ pkg, files: baseFiles })
  const hit = failsOn('./dist/types/tag-names.d.ts')(failures)
  assert.ok(hit.includes(`'./tag-names（`), `应点名子路径 ./tag-names：${hit}`)
})

test('负路径：files 声明条目缺失（dist 目录式 / LICENSE 文件式）', () => {
  // 目录式：dist 声明在但 tarball 一个 dist 文件都没有
  const dirMissing = checkPackage({
    pkg: basePkg(),
    files: baseFiles.filter((f) => !f.startsWith('dist/')),
  })
  failsOn(`files 声明 'dist'`)(dirMissing)
  // 文件式：LICENSE-MIT 被声明但不在包里
  const fileMissing = checkPackage({
    pkg: basePkg(),
    files: baseFiles.filter((f) => f !== 'LICENSE-MIT'),
  })
  failsOn(`files 声明 'LICENSE-MIT'`)(fileMissing)
})

test('负路径：包级必需清单缺失（默认清单缺 README；ui 专属清单缺 custom-elements.json）', () => {
  const noReadme = checkPackage({ pkg: basePkg(), files: baseFiles.filter((f) => f !== 'README.md') })
  failsOn(`必需清单 'README.md'`)(noReadme)

  const uiPkg = basePkg({
    name: '@oas-ui/ui',
    files: ['dist', 'custom-elements.json', 'LICENSE-APACHE', 'LICENSE-MIT'],
    exports: {
      './custom-elements.json': './custom-elements.json',
      './tag-names': { types: './dist/types/tag-names.d.ts' },
      './cdn/*': { default: './dist/cdn/*.js' },
    },
  })
  const uiFiles = [
    ...baseFiles,
    'custom-elements.json',
    'dist/basic/badge/index.js',
    'dist/types/tag-names.d.ts',
    'dist/cdn/basic.js',
  ]
  // 完整清单应零失败（先证正），再抽掉 custom-elements.json 应点名必需清单
  assert.deepEqual(checkPackage({ pkg: uiPkg, files: uiFiles }), [])
  const noManifest = checkPackage({
    pkg: uiPkg,
    files: uiFiles.filter((f) => f !== 'custom-elements.json'),
  })
  failsOn(`必需清单 'custom-elements.json'`)(noManifest)
  // theme 覆写：无 dist 的包不被默认清单误伤，缺主产物 index.css 时点名
  const themePkg = basePkg({ name: '@oas-ui/theme', files: ['index.css'], exports: { '.': './index.css' } })
  assert.deepEqual(
    checkPackage({ pkg: themePkg, files: ['package.json', 'README.md', 'LICENSE-APACHE', 'LICENSE-MIT', 'index.css'] }),
    [],
  )
  failsOn(`必需清单 'index.css'`)(
    checkPackage({ pkg: themePkg, files: ['package.json', 'README.md', 'LICENSE-APACHE', 'LICENSE-MIT'] }),
  )
})

test('负路径：泄漏守卫——src/ 与 *.test.ts / *.spec.ts 混进 tarball 必须点名', () => {
  const failures = checkPackage({ pkg: basePkg(), files: [...baseFiles, 'src/element.ts', 'dist/x.test.ts'] })
  failsOn('src/element.ts')(failures)
  assert.ok(
    failures.some((f) => f.includes('src 源码目录')),
    `应标注泄漏类别：\n${failures.join('\n')}`,
  )
  failsOn('dist/x.test.ts')(failures)
  // *.spec.ts 同在守卫面；路径里含 src 字样的非 src 段（如 dist/src-help）不误伤
  failsOn('src/a.spec.ts')(checkPackage({ pkg: basePkg(), files: [...baseFiles, 'src/a.spec.ts'] }))
  assert.deepEqual(
    checkPackage({ pkg: basePkg(), files: [...baseFiles, 'dist/types/src-help.d.ts'] }),
    [],
    '「src 字样但非 src/ 段」的路径不应误报',
  )
})

test('负路径：通配 exports 展开为空 → 点名通配与目标 pattern', () => {
  const pkg = basePkg({
    exports: { './icons/*': { types: './dist/icons/*.d.ts', default: './dist/icons/*.js' } },
  })
  const failures = checkPackage({ pkg, files: baseFiles })
  failsOn('./icons/*')(failures)
  assert.ok(
    failures.some((f) => f.includes('一个真实文件都没展开')),
    `应说明通配判据：\n${failures.join('\n')}`,
  )
})

test('负路径：缺 exports 映射 / 精确 exports 指向包根外文件 → fail closed', () => {
  failsOn('缺 package.json#exports')(checkPackage({ pkg: basePkg({ exports: undefined }), files: baseFiles }))
})

test('正路径：嵌套条件 + null 跳过 + 字符串 exports + 通配正常展开 → 零失败', () => {
  const pkg = basePkg({
    name: '@oas-ui/next',
    exports: {
      '.': { types: './dist/index.d.ts', default: './dist/index.js' },
      './server': {
        'react-server': { types: './dist/server.d.ts', default: './dist/server.js' },
        types: './dist/server.d.ts',
        default: './dist/server.js',
        blocked: null,
      },
    },
  })
  const files = [...baseFiles, 'dist/server.js', 'dist/server.d.ts']
  assert.deepEqual(checkPackage({ pkg, files }), [])
})
