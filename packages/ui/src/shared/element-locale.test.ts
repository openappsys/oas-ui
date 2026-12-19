import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { setLocale } from '@oas-ui/i18n'
import '@oas-ui/i18n'
import { resolveElementLocale } from './element-locale.js'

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
