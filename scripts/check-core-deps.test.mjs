import assert from 'node:assert/strict'
import * as fs from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  auditCorePackageJson,
  auditCoreSources,
  classifyImport,
  extractImportSpecifiers,
  listCoreSourceFiles,
} from './check-core-deps.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const REAL_SRC = join(ROOT, 'packages/core/src')
const REAL_PKG_JSON = join(ROOT, 'packages/core/package.json')

/** 向临时目录写入若干相对路径文件（正斜杠分隔），自动建父目录 */
function writeFixtureFiles(baseDir, files) {
  for (const [rel, content] of Object.entries(files)) {
    const full = join(baseDir, ...rel.split('/'))
    fs.mkdirSync(dirname(full), { recursive: true })
    fs.writeFileSync(full, content, 'utf8')
  }
}

/* ------------------------- 真仓库锁（live 断言，进 CI release:check:test） ------------------------- */

test('真仓库锁：真实 packages/core/src 生产源文件依赖方向零违规（且非空扫描）', () => {
  const files = listCoreSourceFiles(REAL_SRC)
  assert.ok(files.length > 0, 'packages/core/src 应扫描到非空源文件集合（防空目录假绿）')
  assert.deepEqual(auditCoreSources(REAL_SRC), [])
})

test('真仓库锁：真实 packages/core/package.json 无 dependencies/peerDependencies/optionalDependencies', () => {
  assert.deepEqual(auditCorePackageJson(REAL_PKG_JSON), [])
})

/* ------------------------- AST 七形态红侧（逐一独立夹具） ------------------------- */

const SEVEN_FORMS = [
  {
    name: '静态 import from',
    file: 'probe.ts',
    code: `import btn from '@oas-ui/ui'\n`,
    specifier: '@oas-ui/ui',
  },
  {
    name: 'export from 再导出',
    file: 'probe.ts',
    code: `export { t } from '@oas-ui/i18n/locale'\n`,
    specifier: '@oas-ui/i18n/locale',
  },
  {
    name: 'import type 类型导入（源码级类型耦合同样拦截）',
    file: 'probe.ts',
    code: `import type { IconProps } from '@oas-ui/icons'\n`,
    specifier: '@oas-ui/icons',
  },
  {
    name: '副作用 import',
    file: 'probe.ts',
    code: `import '@oas-ui/theme'\n`,
    specifier: '@oas-ui/theme',
  },
  {
    name: 'import = require 外部模块引用',
    file: 'probe.ts',
    code: `import themeMod = require('@oas-ui/theme/base')\n`,
    specifier: '@oas-ui/theme/base',
  },
  {
    name: '动态 import() 字符串参数',
    file: 'probe.ts',
    code: `export const load = () => import('@oas-ui/ui/dialog')\n`,
    specifier: '@oas-ui/ui/dialog',
  },
  {
    name: "ImportType 类型查询 import('...')",
    file: 'probe.ts',
    code: `export type DemoField = import('@oas-ui/ui/form').FieldProps\n`,
    specifier: '@oas-ui/ui/form',
  },
]

for (const item of SEVEN_FORMS) {
  test(`AST 红侧形态抓出：${item.name}`, () => {
    const dir = fs.mkdtempSync(join(tmpdir(), 'core-deps-'))
    try {
      writeFixtureFiles(dir, { [`src/${item.file}`]: item.code })
      const violations = auditCoreSources(join(dir, 'src'))
      assert.equal(violations.length, 1)
      assert.equal(violations[0].reason, 'forbidden-upstream')
      assert.equal(violations[0].specifier, item.specifier)
      assert.equal(violations[0].line, 1)
      assert.ok(violations[0].message.length > 0)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
}

test('AST 汇总：单文件混排多形态与 export type from，按行号准确抓出', () => {
  const dir = fs.mkdtempSync(join(tmpdir(), 'core-deps-'))
  try {
    const code = [
      `import a from '@oas-ui/ui'`,
      `export * from '@oas-ui/i18n'`,
      `export type { T } from '@oas-ui/icons'`,
      `import type t from '@oas-ui/theme'`,
      `import req = require('@oas-ui/ui')`,
      `void import('@oas-ui/i18n')`,
      `export type Q = import('@oas-ui/icons').Kind`,
    ].join('\n')
    writeFixtureFiles(dir, { 'src/nested/mixed.mts': code })
    const violations = auditCoreSources(join(dir, 'src'))
    assert.equal(violations.length, 7)
    assert.ok(violations.every((v) => v.reason === 'forbidden-upstream'))
    assert.deepEqual(
      violations.map((v) => v.line),
      [1, 2, 3, 4, 5, 6, 7],
    )
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

/* ------------------------- 模板/字符串/注释防误报 与 无插值模板真动态 import ------------------------- */

test('漏网负侧防护：字符串与模板文本中内嵌的假 import 代码文本不误报', () => {
  const dir = fs.mkdtempSync(join(tmpdir(), 'core-deps-'))
  try {
    const code = [
      'const templateText = `',
      "import x from '@oas-ui/ui'",
      "export * from '@oas-ui/i18n'",
      "const y = import('@oas-ui/theme')",
      '`',
      `const plainStr = "import z from '@oas-ui/icons'"`,
      `// import side from '@oas-ui/ui'`,
      `/* import type { A } from '@oas-ui/ui'; import('@oas-ui/i18n') */`,
      `export const ok = templateText.length + plainStr.length`,
    ].join('\n')
    writeFixtureFiles(dir, { 'src/fake-text.ts': code })
    assert.deepEqual(auditCoreSources(join(dir, 'src')), [])
    // extractImportSpecifiers 同样不得把文本里的假 import 当导入说明符
    assert.deepEqual(extractImportSpecifiers(join(dir, 'src/fake-text.ts'), code), [])
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('漏网红侧：动态 import(`...`) 无插值模板静态串同样抓出（ImportType 模板串同口径）', () => {
  const dir = fs.mkdtempSync(join(tmpdir(), 'core-deps-'))
  try {
    const code = ['const m = import(`@oas-ui/ui`)', 'type K = import(`@oas-ui/i18n`).Locale'].join('\n')
    writeFixtureFiles(dir, { 'src/dyn-template.mts': code })
    const violations = auditCoreSources(join(dir, 'src'))
    assert.deepEqual(
      violations.map((v) => [v.reason, v.specifier, v.line]),
      [
        ['forbidden-upstream', '@oas-ui/ui', 1],
        ['forbidden-upstream', '@oas-ui/i18n', 2],
      ],
    )
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('带插值动态模板 import(`@oas-ui/${name}`) 非静态说明符不按固定包名误报', () => {
  const dir = fs.mkdtempSync(join(tmpdir(), 'core-deps-'))
  try {
    writeFixtureFiles(dir, {
      'src/dyn-expr.ts': 'declare const name: string\nexport const m = import(`@oas-ui/${name}`)\n',
    })
    assert.deepEqual(auditCoreSources(join(dir, 'src')), [])
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

/* ------------------------- 文件后缀覆盖与测试文件排除 ------------------------- */

test('后缀覆盖：.ts/.tsx/.mts/.cts 全部扫描；.test.* / .spec.* 默认排除且 includeTests 可开启', () => {
  const dir = fs.mkdtempSync(join(tmpdir(), 'core-deps-'))
  try {
    writeFixtureFiles(dir, {
      'src/a.ts': `import a from '@oas-ui/ui'\n`,
      'src/b.tsx': `const v = <div />\nexport default v\nimport b from '@oas-ui/ui'\n`,
      'src/c.mts': `import c from '@oas-ui/ui'\n`,
      'src/sub/d.cts': `import d = require('@oas-ui/ui')\n`,
      'src/a.test.ts': `import ta from '@oas-ui/i18n'\n`,
      'src/b.test.tsx': `import tb from '@oas-ui/i18n'\n`,
      'src/c.test.mts': `import tc from '@oas-ui/i18n'\n`,
      'src/sub/d.spec.cts': `import td from '@oas-ui/i18n'\n`,
      'src/notes.md': `import md from '@oas-ui/ui'\n`,
    })
    const prodOnly = auditCoreSources(join(dir, 'src'))
    assert.equal(prodOnly.length, 4)
    assert.deepEqual(
      prodOnly.map((v) => v.reason),
      ['forbidden-upstream', 'forbidden-upstream', 'forbidden-upstream', 'forbidden-upstream'],
    )
    assert.deepEqual(
      prodOnly.map((v) => v.line),
      [1, 3, 1, 1],
    )

    const withTests = auditCoreSources(join(dir, 'src'), { includeTests: true })
    assert.equal(withTests.length, 8)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

/* ------------------------- 相对逃逸 / node 内置 / 第三方裸导入 ------------------------- */

test('相对逃逸：../ui/... 越出 src 边界判 escape-relative（文件:行号齐全）', () => {
  const dir = fs.mkdtempSync(join(tmpdir(), 'core-deps-'))
  try {
    writeFixtureFiles(dir, { 'src/probe.ts': `\nimport btn from '../ui/button.js'\n` })
    const violations = auditCoreSources(join(dir, 'src'))
    assert.equal(violations.length, 1)
    assert.equal(violations[0].reason, 'escape-relative')
    assert.equal(violations[0].specifier, '../ui/button.js')
    assert.equal(violations[0].line, 2)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('node: 前缀内置模块导入判 stranger-bare', () => {
  const dir = fs.mkdtempSync(join(tmpdir(), 'core-deps-'))
  try {
    writeFixtureFiles(dir, { 'src/node-builtin.ts': `import { readFileSync } from 'node:fs'\n` })
    const violations = auditCoreSources(join(dir, 'src'))
    assert.equal(violations.length, 1)
    assert.equal(violations[0].reason, 'stranger-bare')
    assert.equal(violations[0].specifier, 'node:fs')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('裸名 Node 内置模块导入同样判 stranger-bare', () => {
  const dir = fs.mkdtempSync(join(tmpdir(), 'core-deps-'))
  try {
    writeFixtureFiles(dir, { 'src/node-builtin-bare.ts': `import path from 'path'\n` })
    const violations = auditCoreSources(join(dir, 'src'))
    assert.equal(violations.length, 1)
    assert.equal(violations[0].reason, 'stranger-bare')
    assert.equal(violations[0].specifier, 'path')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('第三方裸导入判 stranger-bare（其他外部 scope 包亦按裸导入拦截）', () => {
  const dir = fs.mkdtempSync(join(tmpdir(), 'core-deps-'))
  try {
    writeFixtureFiles(dir, {
      'src/third-party.ts': `import ext from 'some-external-lib'\nimport other from '@some-scope/other-lib/sub'\n`,
    })
    const violations = auditCoreSources(join(dir, 'src'))
    assert.equal(violations.length, 2)
    assert.ok(violations.every((v) => v.reason === 'stranger-bare'))
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

/* ------------------------- package.json dependencies-field ------------------------- */

test('package.json：dependencies / peerDependencies / optionalDependencies 空对象 {} 均判 dependencies-field', () => {
  for (const field of ['dependencies', 'peerDependencies', 'optionalDependencies']) {
    const dir = fs.mkdtempSync(join(tmpdir(), 'core-deps-'))
    try {
      const pkgPath = join(dir, 'package.json')
      fs.writeFileSync(pkgPath, JSON.stringify({ name: '@oas-ui/core', [field]: {} }, null, 2), 'utf8')
      const violations = auditCorePackageJson(pkgPath)
      assert.equal(violations.length, 1, `${field}: {} 也必须违规`)
      assert.equal(violations[0].reason, 'dependencies-field')
      assert.equal(violations[0].field, field)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  }
})

test('package.json：三类字段非空同时出现时各报一条，行号定位到字段行', () => {
  const dir = fs.mkdtempSync(join(tmpdir(), 'core-deps-'))
  try {
    const pkgPath = join(dir, 'package.json')
    fs.writeFileSync(
      pkgPath,
      JSON.stringify(
        {
          name: '@oas-ui/core',
          dependencies: { 'some-external-lib': '^1.0.0' },
          peerDependencies: { '@oas-ui/ui': '^2.0.0' },
          optionalDependencies: { 'node-optional-addon': '^1.0.0' },
        },
        null,
        2,
      ),
      'utf8',
    )
    const violations = auditCorePackageJson(pkgPath)
    assert.equal(violations.length, 3)
    assert.deepEqual(
      violations.map((v) => v.reason),
      ['dependencies-field', 'dependencies-field', 'dependencies-field'],
    )
    assert.ok(violations.every((v) => v.line >= 2))
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('package.json：三类字段皆无（含仅有 name/version/devDependencies）放行', () => {
  const dir = fs.mkdtempSync(join(tmpdir(), 'core-deps-'))
  try {
    const pkgPath = join(dir, 'package.json')
    fs.writeFileSync(pkgPath, JSON.stringify({ name: '@oas-ui/core', version: '0.0.0' }, null, 2), 'utf8')
    assert.deepEqual(auditCorePackageJson(pkgPath), [])
    assert.deepEqual(auditCorePackageJson({ name: '@oas-ui/core', devDependencies: { typescript: '^5.0.0' } }), [])
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

/* ------------------------- 放行项与 classifyImport 纯函数 ------------------------- */

test('放行：@oas-ui/core 自引用（含 / 子路径）与 src 内部相对导入', () => {
  const dir = fs.mkdtempSync(join(tmpdir(), 'core-deps-'))
  try {
    const srcDir = join(dir, 'src')
    writeFixtureFiles(dir, {
      'src/probe.ts': [
        `import core from '@oas-ui/core'`,
        `import { floatHelper } from '@oas-ui/core/floating'`,
        `import { x } from './x.js'`,
        `import { y } from './sub/y.js'`,
        `export * from './sub/y.js'`,
      ].join('\n'),
      'src/sub/nested.ts': `import { z } from '../z.js'\nimport type { M } from '@oas-ui/core/oas-element'\n`,
    })
    assert.deepEqual(auditCoreSources(srcDir), [])
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('classifyImport 纯函数：原因码、边界判定与放行返回值', () => {
  const srcDir = join('packages', 'core', 'src')
  const fromFile = join(srcDir, 'sub', 'a.ts')

  assert.equal(classifyImport('@oas-ui/ui', fromFile, srcDir)?.reason, 'forbidden-upstream')
  assert.equal(classifyImport('@oas-ui/ui/button', fromFile, srcDir)?.reason, 'forbidden-upstream')
  assert.equal(classifyImport('@oas-ui/i18n', fromFile, srcDir)?.reason, 'forbidden-upstream')
  assert.equal(classifyImport('@oas-ui/icons', fromFile, srcDir)?.reason, 'forbidden-upstream')
  assert.equal(classifyImport('@oas-ui/theme', fromFile, srcDir)?.reason, 'forbidden-upstream')

  assert.equal(classifyImport('../../ui/x.js', fromFile, srcDir)?.reason, 'escape-relative')
  // 同目录名以 .. 开头但并非父级引用（..foo 是合法目录名）——path.relative 口径不误伤
  assert.equal(classifyImport('../..foo/x.js', fromFile, srcDir), null)
  assert.equal(classifyImport('../b.js', fromFile, srcDir), null)
  assert.equal(classifyImport('./c.js', fromFile, srcDir), null)

  assert.equal(classifyImport('@oas-ui/core', fromFile, srcDir), null)
  assert.equal(classifyImport('@oas-ui/core/floating', fromFile, srcDir), null)

  assert.equal(classifyImport('node:path', fromFile, srcDir)?.reason, 'stranger-bare')
  assert.equal(classifyImport('fs', fromFile, srcDir)?.reason, 'stranger-bare')
  assert.equal(classifyImport('some-external-lib', fromFile, srcDir)?.reason, 'stranger-bare')
})
