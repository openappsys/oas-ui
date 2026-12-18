import { describe, it, expect, afterEach } from 'vitest'
import { getSharedStyleSheet, adoptSharedStyle as hotAdopt } from './oas-element.js'
import {
  supportsAdoptedStyleSheets,
  getSharedStyleSheet as facadeShared,
  adoptSharedStyle as facadeAdopt,
  createInstanceStyleSheet,
  updateStyleSheet,
  readShadowStyleText,
} from './styles.js'
import { createInstanceStyleSheet as toolCreate, updateStyleSheet as toolUpdate } from './style-tools.js'

function makeShadow(): ShadowRoot {
  const host = document.createElement('div')
  document.body.appendChild(host)
  return host.attachShadow({ mode: 'open' })
}

describe('style-tools 非热路径样式工具', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('styles.ts 公开门面保持完整导出（热路径 + 工具）', () => {
    expect(supportsAdoptedStyleSheets()).toBe(true)
    expect(facadeShared).toBe(getSharedStyleSheet)
    expect(facadeAdopt).toBe(hotAdopt)
    expect(createInstanceStyleSheet).toBe(toolCreate)
    expect(updateStyleSheet).toBe(toolUpdate)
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

  it('updateStyleSheet 更新规则与源文本，返回 false 表示环境不支持', () => {
    const sheet = createInstanceStyleSheet('.before { color: red; }')!
    expect(updateStyleSheet(sheet, '.after { color: blue; }')).toBe(true)
    expect(readShadowStyleText(makeShadowWith([sheet]))).toBe('.after { color: blue; }')
    expect(updateStyleSheet(sheet, '.after-two { color: green; }')).toBe(true)
    expect(sheet.cssRules.length).toBe(1)
    expect(readShadowStyleText(makeShadowWith([sheet]))).toBe('.after-two { color: green; }')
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

  it('共享 sheet 源文本可读回原始格式（热路径登记）', () => {
    const css = '.shared-source {\n  color: red;\n}'
    const sheet = getSharedStyleSheet(css)!
    const shadow = makeShadow()
    shadow.adoptedStyleSheets = [sheet]
    expect(readShadowStyleText(shadow)).toBe(css)
  })

  it('未登记源文本的外部 sheet 回退 CSSOM 序列化', () => {
    const sheet = new CSSStyleSheet()
    sheet.replaceSync('.external { color: red; }')
    const shadow = makeShadow()
    shadow.adoptedStyleSheets = [sheet]
    expect(readShadowStyleText(shadow)).toContain('.external')
    expect(readShadowStyleText(shadow, -1)).toContain('color: red')
  })
})

function makeShadowWith(sheets: CSSStyleSheet[]): ShadowRoot {
  const shadow = makeShadow()
  shadow.adoptedStyleSheets = sheets
  return shadow
}
