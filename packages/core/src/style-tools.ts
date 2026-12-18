/** 动态持有共享样式表：按 shadow 引用计数，归零摘除；SSR/不支持/赋值失败返回 null。 */
type SheetWithText = CSSStyleSheet & { __oasCssText?: string }
const sheets = new Map<string, CSSStyleSheet>()
const refs = new WeakMap<ShadowRoot, Map<CSSStyleSheet, number>>()

function sharedSheet(cssText: string): CSSStyleSheet | null {
  if (
    typeof ShadowRoot === 'undefined' ||
    typeof CSSStyleSheet === 'undefined' ||
    !('adoptedStyleSheets' in ShadowRoot.prototype) ||
    !('replaceSync' in CSSStyleSheet.prototype)
  ) {
    return null
  }
  let sheet = sheets.get(cssText)
  if (sheet) return sheet
  try {
    sheet = new CSSStyleSheet()
    sheet.replaceSync(cssText)
    ;(sheet as SheetWithText).__oasCssText = cssText
    sheets.set(cssText, sheet)
    return sheet
  } catch {
    return null
  }
}

export function acquireSharedStyle(shadow: ShadowRoot, cssText: string): (() => void) | null {
  if (typeof window === 'undefined' || (window as Window & { __OAS_SSR__?: boolean }).__OAS_SSR__ === true) return null
  const sheet = sharedSheet(cssText)
  if (!sheet) return null
  let counts = refs.get(shadow)
  if (!counts) refs.set(shadow, (counts = new Map()))
  const prev = counts.get(sheet) ?? 0
  if (prev === 0) {
    try {
      const cur = shadow.adoptedStyleSheets ?? []
      if (!cur.includes(sheet)) shadow.adoptedStyleSheets = [...cur, sheet]
    } catch {
      return null
    }
  }
  counts.set(sheet, prev + 1)
  let done = false
  return () => {
    if (done) return
    done = true
    const next = (counts!.get(sheet) ?? 1) - 1
    if (next) return void counts!.set(sheet, next)
    counts!.delete(sheet)
    if (!counts!.size) refs.delete(shadow)
    try {
      const list = Array.from(shadow.adoptedStyleSheets ?? [])
      if (list.includes(sheet)) shadow.adoptedStyleSheets = list.filter((item) => item !== sheet)
    } catch {
      // 摘除失败不阻断释放
    }
  }
}
