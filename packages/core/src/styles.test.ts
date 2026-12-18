import { describe, it, expect, afterEach, vi } from 'vitest'
import { supportsAdoptedStyleSheets, getSharedStyleSheet, adoptSharedStyle } from './oas-element.js'
import * as facade from './styles.js'

function makeShadow(): ShadowRoot {
  const host = document.createElement('div')
  document.body.appendChild(host)
  return host.attachShadow({ mode: 'open' })
}

describe('Shadow DOM 共享样式表热路径（oas-element）', () => {
  afterEach(() => {
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('happy-dom 环境支持 adoptedStyleSheets 与 replaceSync', () => {
    expect(supportsAdoptedStyleSheets()).toBe(true)
  })

  it('相同 CSS 返回同一共享 sheet 实例；不同 CSS 返回不同实例', () => {
    const cssA = '.a-unique { color: red; }'
    const cssB = '.b-unique { color: blue; }'
    const a1 = getSharedStyleSheet(cssA)
    const a2 = getSharedStyleSheet(cssA)
    const b = getSharedStyleSheet(cssB)
    expect(a1).not.toBeNull()
    expect(a2).toBe(a1)
    expect(b).not.toBeNull()
    expect(b).not.toBe(a1)
    expect(a1!.cssRules.length).toBe(1)
  })

  it('同长度不同内容返回不同实例', () => {
    const a = getSharedStyleSheet('.x1 { color: red; }')
    const b = getSharedStyleSheet('.x2 { color: red; }')
    expect(a).not.toBeNull()
    expect(b).not.toBeNull()
    expect(a).not.toBe(b)
  })

  it('adoptSharedStyle 幂等并入；已含同一 sheet 不重复追加', () => {
    const shadow = makeShadow()
    const css = '.adopt-probe { color: rgb(1, 2, 3); }'
    expect(adoptSharedStyle(shadow, css)).toBe(true)
    expect(adoptSharedStyle(shadow, css)).toBe(true)
    expect(shadow.adoptedStyleSheets.length).toBe(1)
    expect(shadow.adoptedStyleSheets[0]).toBe(getSharedStyleSheet(css))
    const span = document.createElement('span')
    span.className = 'adopt-probe'
    shadow.appendChild(span)
    expect(getComputedStyle(span).color).toBe('rgb(1, 2, 3)')
  })

  it('replaceSync 抛错时回落 null（不缓存坏条目）', () => {
    const spy = vi.spyOn(CSSStyleSheet.prototype, 'replaceSync').mockImplementationOnce(() => {
      throw new Error('parse error')
    })
    const css = '.bad-unique-xyz { color: red; }'
    expect(getSharedStyleSheet(css)).toBeNull()
    spy.mockRestore()
    expect(getSharedStyleSheet(css)).not.toBeNull()
  })

  it('adoptSharedStyle 赋值抛错时返回 false（保留 <style> 回退，不抛错）', () => {
    const shadow = makeShadow()
    Object.defineProperty(shadow, 'adoptedStyleSheets', {
      configurable: true,
      get: () => [],
      set: () => {
        throw new DOMException('cross realm', 'NotAllowedError')
      },
    })
    expect(adoptSharedStyle(shadow, '.adopt-throw { color: red; }')).toBe(false)
  })

  it('styles.ts 公开门面转发同一组热路径函数', () => {
    expect(facade.supportsAdoptedStyleSheets).toBe(supportsAdoptedStyleSheets)
    expect(facade.getSharedStyleSheet).toBe(getSharedStyleSheet)
    expect(facade.adoptSharedStyle).toBe(adoptSharedStyle)
  })
})
