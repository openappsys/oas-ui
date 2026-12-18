/**
 * Shadow DOM 共享样式表公开门面（@oas-ui/core/styles）。
 * 热路径设施从 oas-element.js 转发；动态持有工具从 style-tools.js 转发；
 * 实例级动态样式表与样式文本读取（非热路径）在此实现。
 */
import { supportsAdoptedStyleSheets } from './oas-element.js'

export { supportsAdoptedStyleSheets, getSharedStyleSheet, adoptSharedStyle } from './oas-element.js'
export { acquireSharedStyle } from './style-tools.js'

type SheetWithText = CSSStyleSheet & { __oasCssText?: string }

function sheetText(sheet: CSSStyleSheet): string {
  const known = (sheet as SheetWithText).__oasCssText
  if (known !== undefined) return known
  try {
    return Array.from(sheet.cssRules)
      .map((rule) => rule.cssText)
      .join('\n')
  } catch {
    return ''
  }
}

/** 创建按实例持有的样式表（不共享缓存）：供断点规则等随实例变化的动态样式使用 */
export function createInstanceStyleSheet(cssText: string): CSSStyleSheet | null {
  if (typeof document === 'undefined' || !supportsAdoptedStyleSheets()) return null
  try {
    const sheet = new CSSStyleSheet()
    return updateStyleSheet(sheet, cssText) ? sheet : null
  } catch {
    return null
  }
}

/** 写入（或补齐）动态 `<style data-oas-dynamic-style>` 回退节点 */
export function writeDynamicStyle(shadow: ShadowRoot, attr: string, css: string): void {
  let el = shadow.querySelector<HTMLStyleElement>(`style[${attr}]`)
  if (!el) {
    el = document.createElement('style')
    el.setAttribute(attr, '')
    el.setAttribute('data-oas-dynamic-style', '')
    shadow.appendChild(el)
  }
  el.textContent = css
}

/** 更新实例级样式表内容并同步源文本；不支持或 replaceSync 抛错返回 false */
export function updateStyleSheet(sheet: CSSStyleSheet, cssText: string): boolean {
  if (!supportsAdoptedStyleSheets()) return false
  try {
    sheet.replaceSync(cssText)
    ;(sheet as SheetWithText).__oasCssText = cssText
    return true
  } catch {
    return false
  }
}

/**
 * 读取 shadow 内样式文本（测试/调试用）：
 * - 无目标参数：按层叠顺序拼接 shadow 顶层 `<style>` 文本与全部 `adoptedStyleSheets` 文本；
 * - 传入 sheet 或索引（支持负索引，如 `-1` 取最后一张）：只读对应 sheet 的文本。
 */
export function readShadowStyleText(shadow: ShadowRoot, target?: CSSStyleSheet | number): string {
  if (target !== undefined) {
    if (typeof target === 'number') {
      const sheets = Array.from(shadow.adoptedStyleSheets ?? [])
      const sheet = sheets.at(target)
      return sheet ? sheetText(sheet) : ''
    }
    return sheetText(target)
  }
  const parts: string[] = []
  for (const node of Array.from(shadow.children)) {
    if (node.tagName === 'STYLE') parts.push(node.textContent ?? '')
  }
  for (const sheet of Array.from(shadow.adoptedStyleSheets ?? [])) {
    parts.push(sheetText(sheet))
  }
  return parts.join('\n')
}
