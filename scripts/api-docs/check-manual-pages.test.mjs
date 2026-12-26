/**
 * 纯函数页面 API 门禁自测（node:test，零第三方依赖）：
 * confirm 是纯函数模块（非自定义元素，无 oas-confirm manifest），api:gen 与手工类 Methods
 * 对账都不覆盖它——本门禁从源码导出与包根入口直接推导契约，对文档方法表做双向核对。
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { FUNCTION_API_PAGES } from './manual-pages.mjs'
import {
  auditFunctionPageMarkdown,
  auditNoConfirmOverride,
  collectFunctionContract,
  runFunctionPagesCheck,
} from './check-manual-pages.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const readRepo = (rel) => readFileSync(join(ROOT, rel), 'utf8')

const SRC = () => readRepo('packages/ui/src/feedback/confirm/confirm.ts')
const ENTRY = () => readRepo('packages/ui/src/index.ts')
const ZH_MD = () => readRepo('packages/docs/docs/components/confirm.md')
const EN_MD = () => readRepo('packages/docs/docs/en/components/confirm.md')

function realConfirmContract() {
  const c = collectFunctionContract(SRC(), ENTRY(), './feedback/confirm')
  assert.deepEqual(c.problems, [], `契约解析本身不应有问题：${c.problems.join('; ')}`)
  assert.deepEqual(c.unmappedExports, [], 'confirm.ts 导出函数都应从包根入口导出')
  return c
}

test('契约推导：包根导出的 confirm / destroyAllConfirm 与 ConfirmOptions 可选键完整', () => {
  const c = realConfirmContract()
  assert.deepEqual(c.functions.map((f) => f.publicName).sort(), ['confirm', 'destroyAllConfirm'])
  const confirmFn = c.functions.find((f) => f.publicName === 'confirm')
  assert.equal(confirmFn.returnType, 'Promise<void>')
  assert.equal(confirmFn.optionType, 'ConfirmOptions')
  assert.deepEqual(confirmFn.optionKeys, ['cancelText?', 'content?', 'okText?', 'onOk?', 'title?'])
  const destroyFn = c.functions.find((f) => f.publicName === 'destroyAllConfirm')
  assert.equal(destroyFn.optionType, null)
  assert.equal(destroyFn.paramsText.trim(), '')
})

test('真实页面集成：confirm 中英页 2 页全部通过且实际校验了函数项（非恒真）', () => {
  assert.equal(FUNCTION_API_PAGES.length, 1)
  const res = runFunctionPagesCheck({ root: ROOT, pages: FUNCTION_API_PAGES })
  assert.deepEqual(res.problems, [])
  assert.equal(res.checkedPages, 2)
  assert.equal(res.checkedFunctions, 4, '两页各 2 个函数（共 4 项函数签名）被真实核对')
})

test('真实中英 confirm 页逐页独立通过（基线无漂移）', () => {
  const fns = realConfirmContract().functions
  assert.deepEqual(auditFunctionPageMarkdown('zh', ZH_MD(), fns), [])
  assert.deepEqual(auditFunctionPageMarkdown('en', EN_MD(), fns), [])
})

test('变异检出：文档漏行 / 多出内部名 / 漏参数键 / 丢可选问号', () => {
  const fns = realConfirmContract().functions

  const noDestroyRow = ZH_MD()
    .split('\n')
    .filter((l) => !l.includes('`destroyAllConfirm()`'))
    .join('\n')
  assert.ok(auditFunctionPageMarkdown('m', noDestroyRow, fns).some((p) => p.includes('缺 destroyAllConfirm')))

  const extraRow = ZH_MD().replace(
    '| `destroyAllConfirm()`',
    '| `destroyAll()` | 错误暴露内部名 |\n| `destroyAllConfirm()`',
  )
  assert.ok(auditFunctionPageMarkdown('m', extraRow, fns).some((p) => p.includes('多出 destroyAll')))

  const missingKey = ZH_MD().replace('okText?, cancelText?, ', 'okText?, ')
  assert.ok(auditFunctionPageMarkdown('m', missingKey, fns).some((p) => p.includes('参数缺 cancelText?')))

  const lostOptional = EN_MD().replace('title?,', 'title,')
  const optProblems = auditFunctionPageMarkdown('m', lostOptional, fns)
  assert.ok(optProblems.some((p) => p.includes('参数缺 title?')))
  assert.ok(optProblems.some((p) => p.includes('参数多出 title')))
})

test('变异检出：源码新增 options 键 / 新增未导出函数 / 文档覆盖原生 window.confirm', () => {
  const fns = realConfirmContract().functions

  const srcNewOpt = SRC().replace('  title?: string', '  extraOpt?: string\n  title?: string')
  const contractNewOpt = collectFunctionContract(srcNewOpt, ENTRY(), './feedback/confirm')
  assert.deepEqual(contractNewOpt.problems, [])
  assert.ok(
    auditFunctionPageMarkdown('m', ZH_MD(), contractNewOpt.functions).some((p) => p.includes('参数缺 extraOpt?')),
  )

  const srcNewFn = SRC() + '\nexport function confirmAll(): void {}\n'
  const contractNewFn = collectFunctionContract(srcNewFn, ENTRY(), './feedback/confirm')
  assert.ok(contractNewFn.unmappedExports.includes('confirmAll'))

  const polluted = ZH_MD().replace('const { confirm,', 'window.confirm = confirm\n  const { confirm,')
  assert.ok(auditFunctionPageMarkdown('m', polluted, fns).some((p) => p.includes('window.confirm')))

  const pollutedBracket = EN_MD().replace('const { confirm,', "window['confirm'] = confirm\n  const { confirm,")
  assert.ok(auditFunctionPageMarkdown('m', pollutedBracket, fns).some((p) => p.includes('window.confirm')))
})

test('变异检出：文档返回类型漏 Promise<void> 或方法表缺失时报错', () => {
  const fns = realConfirmContract().functions
  const noPromiseType = ZH_MD().replace('`Promise<void>`', '`Promise`')
  assert.notEqual(noPromiseType, ZH_MD(), '变异替换须真实命中')
  assert.ok(auditFunctionPageMarkdown('m', noPromiseType, fns).some((p) => p.includes('Promise<void>')))

  const noTable = ZH_MD().replace(/^\|\s*方法\s*\|\s*说明/m, '| 名称 | 说明 |')
  assert.notEqual(noTable, ZH_MD(), '方法表头变异须真实命中')
  assert.ok(auditFunctionPageMarkdown('m', noTable, fns).some((p) => p.includes('方法表')))
})

test('原生 confirm 覆盖检测：兼容别名与括号写法、剥离注释、只读引用不误报，真实主题源码零覆盖', () => {
  assert.deepEqual(auditNoConfirmOverride('theme', readRepo('packages/docs/docs/.vitepress/theme/index.ts')), [])
  for (const bad of [
    'window.confirm = confirm',
    'w.confirm = mod.confirm',
    "window['confirm'] = mod.confirm",
    'globalThis . confirm = x',
  ]) {
    assert.equal(auditNoConfirmOverride('m', bad).length, 1, `应检出：${bad}`)
  }
  for (const ok of [
    '// w.confirm = mod.confirm\nconst a = 1',
    'const x = window.confirm("原生确认")',
    'const fn = window.confirm',
  ]) {
    assert.deepEqual(auditNoConfirmOverride('m', ok), [], `不应误报：${ok}`)
  }
})
