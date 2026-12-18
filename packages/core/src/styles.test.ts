import { describe, it, expect, afterEach, vi } from 'vitest'
import {
  supportsAdoptedStyleSheets,
  getSharedStyleSheet,
  adoptSharedStyle,
  createInstanceStyleSheet,
  readShadowStyleText,
} from './styles.js'

function makeShadow(): ShadowRoot {
  const host = document.createElement('div')
  document.body.appendChild(host)
  return host.attachShadow({ mode: 'open' })
}

describe('styles 共享样式表设施', () => {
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

  it('同长度不同内容（潜在 hash 碰撞）返回不同实例', () => {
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

  it('createInstanceStyleSheet 每次创建独立实例且源文本可读', () => {
    const css = '.instance-probe { color: red; }'
    const a = createInstanceStyleSheet(css)
    const b = createInstanceStyleSheet(css)
    expect(a).not.toBeNull()
    expect(b).not.toBeNull()
    expect(a).not.toBe(b)
    expect(a).not.toBe(getSharedStyleSheet(css))
    const shadow = makeShadow()
    shadow.adoptedStyleSheets = [a!]
    expect(readShadowStyleText(shadow)).toBe(css)
  })

  it('readShadowStyleText 读取 <style> 与 adoptedStyleSheets；可按索引读取单张', () => {
    const shadow = makeShadow()
    const style = document.createElement('style')
    style.textContent = '.raw-style { color: red; }'
    shadow.appendChild(style)
    shadow.adoptedStyleSheets = [getSharedStyleSheet('.sheet-a { color: green; }')!]
    expect(readShadowStyleText(shadow)).toContain('.raw-style { color: red; }')
    expect(readShadowStyleText(shadow)).toContain('.sheet-a { color: green; }')
    expect(readShadowStyleText(shadow, 0)).toBe('.sheet-a { color: green; }')
    expect(readShadowStyleText(shadow, -1)).toBe('.sheet-a { color: green; }')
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
})
