/**
 * scripts/doctor/check-host.mjs 自测（node:test + 临时目录 fixture）。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { extractDefinedTags } from './check-host.mjs'

const SCRIPT = resolve(dirname(fileURLToPath(import.meta.url)), 'check-host.mjs')

/** 创建临时 fixture 目录并在测试结束时清理 */
function withFixture(files, fn) {
  const root = mkdtempSync(join(tmpdir(), 'oas-doctor-'))
  try {
    for (const [rel, content] of Object.entries(files)) {
      const abs = join(root, rel)
      mkdirSync(dirname(abs), { recursive: true })
      writeFileSync(abs, content)
    }
    return fn(root)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

function run(target, extra = []) {
  const res = spawnSync(process.execPath, [SCRIPT, target, ...extra], { encoding: 'utf8' })
  let json = null
  if (extra.includes('--json')) {
    try {
      json = JSON.parse(res.stdout)
    } catch {
      json = null
    }
  }
  return { status: res.status, stdout: res.stdout, stderr: res.stderr, json }
}

const codesOf = (json, severity) => json.findings.filter((f) => f.severity === severity).map((f) => f.code)

test('全量导入（@oas-ui/ui + @oas-ui/theme）通过', () => {
  withFixture(
    {
      'index.html': '<!doctype html><html><body><oas-button>hi</oas-button><oas-card>c</oas-card></body></html>',
      'src/main.ts': "import '@oas-ui/theme'\nimport '@oas-ui/ui'\n",
    },
    (root) => {
      const { status, json } = run(root, ['--json'])
      assert.equal(status, 0)
      assert.equal(json.ok, true)
      assert.equal(json.errors, 0)
      assert.equal(json.warnings, 0)
      assert.deepEqual(json.findings, [])
    },
  )
})

test('子路径注册导入 + theme 通过', () => {
  withFixture(
    {
      'index.html': '<oas-button type="primary">hi</oas-button>',
      'src/main.ts': "import '@oas-ui/theme'\nimport '@oas-ui/ui/basic/button'\n",
    },
    (root) => {
      const { status, json } = run(root, ['--json'])
      assert.equal(status, 0)
      assert.equal(json.ok, true)
      assert.equal(json.errors, 0)
    },
  )
})

test('使用标签但未引入 theme：FAIL missing-theme', () => {
  withFixture(
    {
      'index.html': '<oas-button>hi</oas-button>',
      'src/main.ts': "import '@oas-ui/ui/basic/button'\n",
    },
    (root) => {
      const { status, json } = run(root, ['--json'])
      assert.equal(status, 1)
      assert.equal(json.ok, false)
      assert.ok(codesOf(json, 'FAIL').includes('missing-theme'))
    },
  )
})

test('未注册标签：FAIL unregistered-tag 并给出对应子路径', () => {
  withFixture(
    {
      'index.html': '<oas-button>hi</oas-button>\n<oas-card>c</oas-card>',
      'src/main.ts': "import '@oas-ui/theme'\nimport '@oas-ui/ui/basic/button'\n",
    },
    (root) => {
      const { status, json } = run(root, ['--json'])
      assert.equal(status, 1)
      const finding = json.findings.find((f) => f.code === 'unregistered-tag')
      assert.ok(finding, '应报 unregistered-tag')
      assert.match(finding.message, /oas-card/)
      assert.match(finding.suggestion, /@oas-ui\/ui\/data\/card/)
      assert.equal(finding.file, 'index.html')
      assert.ok(finding.line > 0)
    },
  )
})

test('随父入口传递注册的子组件豁免（按实际源码注册关系推导）', () => {
  withFixture(
    {
      'index.html': '<oas-select><oas-option value="a">A</oas-option></oas-select>',
      'src/main.ts': "import '@oas-ui/theme'\nimport '@oas-ui/ui/form/select'\n",
    },
    (root) => {
      const { status, json } = run(root, ['--json'])
      assert.equal(status, 0, `oas-option 应随 form/select 豁免：${JSON.stringify(json.findings)}`)
      assert.equal(json.errors, 0)
    },
  )
  withFixture(
    {
      'index.html': '<oas-schema-form></oas-schema-form><oas-form-item label="x"></oas-form-item>',
      'src/main.ts': "import '@oas-ui/theme'\nimport '@oas-ui/ui/form/schema-form'\n",
    },
    (root) => {
      const { status, json } = run(root, ['--json'])
      // schema-form 入口静态 import 了 form-item 入口（实际注册关系），因此 oas-form-item 被带入
      assert.equal(status, 0, `oas-form-item 应随 form/schema-form 豁免：${JSON.stringify(json.findings)}`)
      assert.equal(json.errors, 0)
    },
  )
  withFixture(
    {
      'index.html': '<oas-table><oas-table-column></oas-table-column></oas-table>',
      'src/main.ts': "import '@oas-ui/theme'\nimport '@oas-ui/ui/data/table'\n",
    },
    (root) => {
      const { status, json } = run(root, ['--json'])
      assert.equal(status, 0, `oas-table-column 应随 data/table 豁免：${JSON.stringify(json.findings)}`)
      assert.equal(json.errors, 0)
    },
  )
})

test('循环元组注册入口：仅导入 layout/layout 五个标签全部通过', () => {
  withFixture(
    {
      'index.html':
        '<oas-layout><oas-header>h</oas-header><oas-sider>s</oas-sider><oas-content>c</oas-content><oas-footer>f</oas-footer></oas-layout>',
      'src/main.ts': "import '@oas-ui/theme'\nimport '@oas-ui/ui/layout/layout'\n",
    },
    (root) => {
      const { status, json } = run(root, ['--json'])
      assert.equal(status, 0, `layout 循环注册应识别 5 个标签：${JSON.stringify(json.findings)}`)
      assert.equal(json.errors, 0)
    },
  )
})

test('extractDefinedTags：兼容反引号字面量与循环元组，且不误认 querySelector', () => {
  const compressed = [
    'var L={};',
    'customElements.get(`oas-splitter`)||customElements.define(`oas-splitter`,Lt);',
    'for(let[e,t]of[[`oas-layout`,zt],[`oas-header`,Ht]])customElements.get(e)||customElements.define(e,t);',
    "document.querySelector('oas-card');",
  ].join('\n')
  const tags = extractDefinedTags(compressed)
  assert.ok(tags.has('oas-splitter'), '应提取反引号 define 字面量')
  assert.ok(tags.has('oas-layout') && tags.has('oas-header'), '应提取循环元组内的标签')
  assert.ok(!tags.has('oas-card'), 'querySelector 字符串不得算作已注册')

  // TS 源码形态（`] as const)`）：同样应能提取循环元组
  const tsSrc = [
    'for (const [tag, cls] of [',
    "  ['oas-layout', OASLayout],",
    "  ['oas-footer', OASFooter],",
    '] as const) {',
    '  if (!customElements.get(tag)) customElements.define(tag, cls)',
    '}',
  ].join('\n')
  const tsTags = extractDefinedTags(tsSrc)
  assert.ok(tsTags.has('oas-layout') && tsTags.has('oas-footer'))

  // 仅有选择器字符串、无任何注册语句时返回空集合
  assert.deepEqual([...extractDefinedTags("const el = root.querySelector('oas-card')")], [])
})

test('压缩产物反引号 define：目标扫描按已注册处理；仅 querySelector 不算注册', () => {
  withFixture(
    {
      'index.html': '<link rel="stylesheet" href="/theme/index.css"><oas-card>c</oas-card>',
      'build/app.js':
        "customElements.get(`oas-card`)||customElements.define(`oas-card`,Card);document.querySelector('oas-other');",
    },
    (root) => {
      const { status, json } = run(root, ['--json'])
      assert.equal(status, 0, `反引号 define 应算已注册：${JSON.stringify(json.findings)}`)
      assert.equal(json.errors, 0)
    },
  )
  withFixture(
    {
      'index.html': '<oas-card>c</oas-card>',
      'src/main.ts': "import '@oas-ui/theme'\nconst el = document.querySelector('oas-card')\nexport { el }\n",
    },
    (root) => {
      const { status, json } = run(root, ['--json'])
      assert.equal(status, 1)
      const finding = json.findings.find((f) => f.code === 'unregistered-tag')
      assert.ok(finding && finding.message.includes('oas-card'))
    },
  )
})

test('误用 dist 内部路径：FAIL internal-dist-import', () => {
  withFixture(
    {
      'index.html': '<oas-button>hi</oas-button>',
      'src/main.ts': "import '@oas-ui/theme'\nimport '@oas-ui/ui/dist/basic/button/oas-button.js'\n",
    },
    (root) => {
      const { status, json } = run(root, ['--json'])
      assert.equal(status, 1)
      const finding = json.findings.find((f) => f.code === 'internal-dist-import')
      assert.ok(finding, '应报 internal-dist-import')
      assert.match(finding.message, /dist\/basic\/button\/oas-button\.js/)
      assert.match(finding.suggestion, /@oas-ui\/ui\/basic\/button/)
    },
  )
  // 官方 CDN 入口 dist/cdn.js 与 dist/cdn/<family>.js 不应误报
  withFixture(
    {
      'index.html':
        '<link rel="stylesheet" href="https://unpkg.com/@oas-ui/theme@2/index.css" />\n<script src="https://unpkg.com/@oas-ui/ui@2/dist/cdn/basic.js"></script>\n<oas-button>hi</oas-button>',
    },
    (root) => {
      const { status, json } = run(root, ['--json'])
      assert.equal(status, 0, `官方 CDN 入口不应报错：${JSON.stringify(json.findings)}`)
      assert.equal(json.errors, 0)
    },
  )
  // 官方全量新包 dist/cdn.all.js 同待遇：不误报内部 dist 路径、不误报场景族标签未注册
  withFixture(
    {
      'index.html':
        '<link rel="stylesheet" href="https://unpkg.com/@oas-ui/theme@2/index.css" />\n<script src="https://unpkg.com/@oas-ui/ui@2/dist/cdn.all.js"></script>\n<oas-button>hi</oas-button><oas-price value="99"></oas-price>',
    },
    (root) => {
      const { status, json } = run(root, ['--json'])
      assert.equal(status, 0, `dist/cdn.all.js 官方全量入口不应报错：${JSON.stringify(json.findings)}`)
      assert.equal(json.errors, 0)
    },
  )
})

test('硬编码色值：WARN hardcoded-color 且退出码仍为 0', () => {
  withFixture(
    {
      'index.html':
        '<!doctype html><style>.a { color: #fff; background: rgb(1, 2, 3); }</style><div style="color:#1677ff;border:1px solid #000">x</div>',
    },
    (root) => {
      const { status, json } = run(root, ['--json'])
      assert.equal(status, 0)
      assert.equal(json.ok, true)
      assert.equal(json.errors, 0)
      assert.ok(json.warnings >= 2)
      assert.ok(codesOf(json, 'WARN').includes('hardcoded-color'))
      const finding = json.findings.find((f) => f.code === 'hardcoded-color')
      assert.ok(finding.line > 0)
      assert.match(finding.suggestion, /var\(--oas-/)
      // 人读输出含 PASS/WARN 分级与修复建议
      const human = run(root)
      assert.match(human.stdout, /\[PASS\] missing-theme/)
      assert.match(human.stdout, /\[WARN\] hardcoded-color/)
      assert.match(human.stdout, /修复：/)
    },
  )
})

test('Vue 模板冲突属性：WARN vue-hijack-attr', () => {
  withFixture(
    {
      'src/App.vue': [
        '<template>',
        '  <oas-button prepend="x" :prefix="p">hi</oas-button>',
        '</template>',
        '<script setup lang="ts">',
        "import '@oas-ui/theme'",
        "import '@oas-ui/ui/basic/button'",
        'const p = "￥"',
        '</script>',
      ].join('\n'),
    },
    (root) => {
      const { status, json } = run(root, ['--json'])
      assert.equal(status, 0, JSON.stringify(json.findings))
      assert.ok(codesOf(json, 'WARN').includes('vue-hijack-attr'))
      const list = json.findings.filter((f) => f.code === 'vue-hijack-attr')
      assert.equal(list.length, 2)
      assert.ok(list.every((f) => f.file === 'src/App.vue' && f.line === 2))
    },
  )
})

test('显式使用 <oas-icon> 未注册图标集：WARN icon-register；注册后消除', () => {
  withFixture(
    {
      'index.html': '<oas-icon name="check"></oas-icon>',
      'src/main.ts': "import '@oas-ui/theme'\nimport '@oas-ui/ui/basic/icon'\n",
    },
    (root) => {
      const { status, json } = run(root, ['--json'])
      assert.equal(status, 0, JSON.stringify(json.findings))
      assert.ok(codesOf(json, 'WARN').includes('icon-register'))
    },
  )
  withFixture(
    {
      'index.html': '<oas-icon name="check"></oas-icon>',
      'src/main.ts': "import '@oas-ui/theme'\nimport '@oas-ui/icons/register'\nimport '@oas-ui/ui/basic/icon'\n",
    },
    (root) => {
      const { status, json } = run(root, ['--json'])
      assert.equal(status, 0)
      assert.ok(!codesOf(json, 'WARN').includes('icon-register'))
    },
  )
})

test('--json 输出结构合法且只读不修改目标文件', () => {
  const html = '<oas-button>hi</oas-button>'
  const main = "import '@oas-ui/ui/basic/button'\n"
  withFixture({ 'index.html': html, 'src/main.ts': main }, (root) => {
    const { status, json } = run(root, ['--json'])
    assert.equal(status, 1)
    assert.deepEqual(Object.keys(json).sort(), ['errors', 'findings', 'ok', 'warnings'])
    assert.equal(typeof json.ok, 'boolean')
    assert.equal(typeof json.errors, 'number')
    assert.equal(typeof json.warnings, 'number')
    assert.ok(Array.isArray(json.findings))
    for (const f of json.findings) {
      assert.ok(['FAIL', 'WARN'].includes(f.severity))
      assert.equal(typeof f.code, 'string')
      assert.equal(typeof f.file, 'string')
      assert.equal(typeof f.line, 'number')
      assert.equal(typeof f.message, 'string')
      assert.equal(typeof f.suggestion, 'string')
    }
    assert.equal(json.errors, json.findings.filter((f) => f.severity === 'FAIL').length)
    // 只读：目标文件内容保持不变
    assert.equal(readFileSync(join(root, 'index.html'), 'utf8'), html)
    assert.equal(readFileSync(join(root, 'src/main.ts'), 'utf8'), main)
  })
})
