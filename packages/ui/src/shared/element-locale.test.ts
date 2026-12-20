import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { setLocale } from '@oas-ui/i18n'
import '@oas-ui/i18n'
import { resolveElementLocale, resolveLocaleCandidates } from './element-locale.js'

describe('resolveLocaleCandidates：纯候选链解析（无元素参与）', () => {
  it('候选按顺序取第一个合法且受支持的标签，规范化返回', () => {
    expect(resolveLocaleCandidates([null, '', 'de-DE'], 'en-US')).toBe('de-DE')
    expect(resolveLocaleCandidates(['zh-hans-cn'], 'en-US')).toBe('zh-Hans-CN')
    expect(resolveLocaleCandidates([], 'en-US')).toBe('en-US')
    expect(resolveLocaleCandidates([undefined], 'en-US')).toBe('en-US')
  })

  it('下划线别名归一（库统一契约）：zh_CN → zh-CN / en_US → en-US，不再当非法拒绝', () => {
    expect(resolveLocaleCandidates(['zh_CN', 'not-a-locale', 'xx-YY'], 'en-US')).toBe('zh-CN')
    expect(resolveLocaleCandidates(['zh_CN', 'en'], 'en-US')).toBe('zh-CN')
    expect(resolveLocaleCandidates(['en_US'], 'en-US')).toBe('en-US')
  })

  it('结构合法但不支持的标签（und / xx）被拒，走完候选链回落 fallback', () => {
    expect(resolveLocaleCandidates(['und', 'xx'], 'en-US')).toBe('en-US')
    expect(resolveLocaleCandidates(['und', 'de-DE'], 'en-US')).toBe('de-DE')
  })

  it('注入自定义支持度探针：探针决定候选取舍（消费者感知校验）', () => {
    // 只认 de-DE / en 的探针：fr 被拒继续走链，de-DE 命中返回
    const probe = (tag: string): boolean => tag === 'de-DE' || tag === 'en'
    expect(resolveLocaleCandidates(['de-DE', 'fr'], 'en-US', probe)).toBe('de-DE')
    expect(resolveLocaleCandidates(['fr', 'de-DE'], 'en-US', probe)).toBe('de-DE')
    expect(resolveLocaleCandidates(['fr'], 'en-US', probe)).toBe('en-US')
    // 探针收到的是规范化后的标签（zh_CN 先归一为 zh-CN 再问探针）
    const seen: string[] = []
    resolveLocaleCandidates(['zh_CN', 'de-DE'], 'en-US', (t) => {
      seen.push(t)
      return false
    })
    expect(seen).toEqual(['zh-CN', 'de-DE'])
  })

  it('默认探针为 NumberFormat 口径：NF 支持而自定义探针可收紧', () => {
    // 默认（缺省第三参）行为不变：de-DE 结构合法且受支持 → 返回
    expect(resolveLocaleCandidates(['de-DE'], 'en-US')).toBe('de-DE')
  })
})

describe('resolveElementLocale 候选校验（归一 + 支持性）', () => {
  let el: HTMLElement

  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
    el = document.createElement('div')
    document.body.appendChild(el)
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('下划线历史写法归一后生效（de_DE → de-DE / en_US → en-US）', () => {
    expect(resolveElementLocale(el, 'de_DE')).toBe('de-DE')
    expect(resolveElementLocale(el, 'en_US')).toBe('en-US')
  })

  it('结构合法但 NumberFormat 不支持的标签被拒（und / xx / foo），回落下一级候选', () => {
    // 全局默认 zh-CN 合法：自身候选被拒 → 走全局
    expect(resolveElementLocale(el, 'und')).toBe('zh-CN')
    expect(resolveElementLocale(el, 'xx')).toBe('zh-CN')
    expect(resolveElementLocale(el, 'foo')).toBe('zh-CN')
  })

  it('自身候选被拒后走 provider 的合法候选', () => {
    const cp = document.createElement('oas-config-provider')
    cp.setAttribute('locale', 'de-DE')
    const child = document.createElement('div')
    cp.appendChild(child)
    document.body.appendChild(cp)
    expect(resolveElementLocale(child, 'und')).toBe('de-DE')
  })

  it('非法候选不透传：解析结果始终是被 NumberFormat 支持的标签', () => {
    for (const bad of ['und', 'xx', 'foo', 'not_a_locale!']) {
      const resolved = resolveElementLocale(el, bad)
      expect(resolved, `非法候选 "${bad}" 不得原样透传`).not.toBe(bad)
      expect(Intl.NumberFormat.supportedLocalesOf([resolved]), `解析结果 "${resolved}" 必须受支持`).toContain(resolved)
    }
  })
})
