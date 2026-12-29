// check-md-anchors.mjs 自测：引用提取正则 + 站路径归一 + 白名单豁免判定。
// 加固动机（S3）：跨页目标页面不存在时旧版静默跳过，放走「整页 404」级死链
// （demo items JSON 里的示意 href 曾因此漏检）——这里固化提取与豁免判定的行为契约。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { extractRefs, isAllowedMissingTarget, normalizeSitePath, ALLOW_MISSING_TARGETS } from './check-md-anchors.mjs'

test('normalizeSitePath：去 .html 后缀与尾斜杠，/ 归一为 index', () => {
  assert.equal(normalizeSitePath('/components/table'), 'components/table')
  assert.equal(normalizeSitePath('/components/table.html'), 'components/table')
  assert.equal(normalizeSitePath('/guide/faq/'), 'guide/faq')
  assert.equal(normalizeSitePath('/'), 'index')
})

test('extractRefs：五类引用全部提取，页内引用 crossPage=null', () => {
  const refs = extractRefs(
    '见 [A](#sec-a) 与 href="#sec-b"；跨页 [B](/guide/ssr#锚一) 与 href="/guide/faq#锚二"；相对 [C](../guide/x.md#sec-c)',
  )
  assert.equal(refs.length, 5)
  assert.deepEqual(refs[0], { frag: 'sec-a', crossPage: null })
  assert.deepEqual(refs[1], { frag: 'sec-b', crossPage: null })
  assert.equal(refs[2].sitePath, '/guide/ssr')
  assert.equal(refs[3].sitePath, '/guide/faq')
  assert.equal(refs[4].mdRel, '../guide/x.md')
})

test('extractRefs：demo items JSON 字符串里的 href 同样提取（加固目标场景）', () => {
  const refs = extractRefs(`items='[{"label":"国际化","value":"i18n","href":"/guide/faq#国际化-i18n"}]'`)
  assert.equal(refs.length, 1)
  assert.equal(refs[0].sitePath, '/guide/faq')
  assert.equal(refs[0].frag, '国际化-i18n')
})

test('extractRefs：不带 #frag 的站内 href 不参与锚点校验', () => {
  assert.deepEqual(extractRefs(`href="/guide/getting-started"`), [])
  assert.deepEqual(extractRefs(`](/guide/getting-started)`), [])
})

test('白名单豁免判定：空集全不豁免；命中条目按归一化站路径豁免（测试条目用后即清）', () => {
  assert.equal(ALLOW_MISSING_TARGETS.size, 0, '白名单空集起步——新增条目须附核实结论')
  assert.equal(isAllowedMissingTarget('/guide/not-built'), false)
  assert.equal(isAllowedMissingTarget('/guide/not-built.html'), false)
  try {
    ALLOW_MISSING_TARGETS.add('/guide/not-built')
    assert.equal(isAllowedMissingTarget('/guide/not-built'), true)
    assert.equal(isAllowedMissingTarget('/guide/not-built.html'), true, '.html 后缀容错')
    assert.equal(isAllowedMissingTarget('/guide/not-built/'), true, '尾斜杠容错')
    assert.equal(isAllowedMissingTarget('/guide/other'), false)
  } finally {
    ALLOW_MISSING_TARGETS.delete('/guide/not-built')
  }
  assert.equal(isAllowedMissingTarget('/guide/not-built'), false, '清理后恢复不豁免')
})
