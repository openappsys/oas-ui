/**
 * Shadow DOM 共享样式表设施（adoptedStyleSheets）。
 *
 * 背景：传统 `<style>` 节点在每个组件实例的 shadow 内各存一份 CSS 文本，
 * 同页 N 个同组件实例会产生 N 份重复解析/内存占用。这里把静态 CSS 文本按内容缓存为
 * 唯一 `CSSStyleSheet`，各 shadow 以 `adoptedStyleSheets` 共享同一实例。
 *
 * 约束：
 * - 懒创建：首次请求某种 CSS 文本才构造 sheet；
 * - 缓存以「长度 + FNV-1a 轻量 hash」索引，命中后比对完整文本防 hash 碰撞；
 * - SSR / 不支持环境返回 null，调用方回退原有 `<style>` 路径；
 * - 源文本登记在 WeakMap，供测试/调试读取时保持与源 CSS 完全一致的格式。
 */

/** CSS 文本指纹缓存：key = `${length}:${hash}`，bucket 内逐条比对完整文本防碰撞 */
const sheetCache = new Map<string, Array<{ cssText: string; sheet: CSSStyleSheet }>>()
/** sheet → 源 CSS 文本（读取时优先返回，避免 CSSOM 规范化改写格式） */
const sheetTexts = new WeakMap<CSSStyleSheet, string>()

/** 轻量内容 hash（FNV-1a 32 位）：只用于缩小比对范围，正确性由完整文本比对保证 */
function hashCss(cssText: string): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < cssText.length; i++) {
    hash ^= cssText.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return `${cssText.length}:${(hash >>> 0).toString(36)}`
}

/** 当前运行环境是否支持构造式样式表（adoptedStyleSheets + replaceSync） */
export function supportsAdoptedStyleSheets(): boolean {
  return (
    typeof ShadowRoot !== 'undefined' &&
    'adoptedStyleSheets' in ShadowRoot.prototype &&
    typeof CSSStyleSheet !== 'undefined' &&
    typeof CSSStyleSheet.prototype.replaceSync === 'function'
  )
}

/**
 * 获取按 CSS 文本缓存共享的唯一 `CSSStyleSheet`。
 * 不支持环境、无 document 或 `replaceSync` 抛错时返回 null（调用方回退 `<style>`）。
 */
export function getSharedStyleSheet(cssText: string): CSSStyleSheet | null {
  if (typeof document === 'undefined' || !supportsAdoptedStyleSheets()) return null
  const key = hashCss(cssText)
  const bucket = sheetCache.get(key)
  if (bucket) {
    for (const entry of bucket) {
      if (entry.cssText === cssText) return entry.sheet
    }
  }
  let sheet: CSSStyleSheet
  try {
    sheet = new CSSStyleSheet()
    sheet.replaceSync(cssText)
  } catch {
    return null
  }
  sheetTexts.set(sheet, cssText)
  const next = bucket ? [...bucket, { cssText, sheet }] : [{ cssText, sheet }]
  sheetCache.set(key, next)
  return sheet
}

/**
 * 创建按实例持有的样式表（不共享缓存）：供断点规则等随实例变化的动态样式使用。
 * 同样登记源文本，`readShadowStyleText` 可读回原始 CSS。
 */
export function createInstanceStyleSheet(cssText: string): CSSStyleSheet | null {
  if (typeof document === 'undefined' || !supportsAdoptedStyleSheets()) return null
  try {
    const sheet = new CSSStyleSheet()
    return updateStyleSheet(sheet, cssText) ? sheet : null
  } catch {
    return null
  }
}

/**
 * 更新实例级样式表内容并同步登记源文本（`replaceSync` + 源文本缓存更新）。
 * 返回 false 表示环境不支持或 `replaceSync` 抛错（调用方回退 `<style>`）。
 */
export function updateStyleSheet(sheet: CSSStyleSheet, cssText: string): boolean {
  if (!supportsAdoptedStyleSheets()) return false
  try {
    sheet.replaceSync(cssText)
    sheetTexts.set(sheet, cssText)
    return true
  } catch {
    return false
  }
}

/**
 * 把 CSS 文本对应的共享 sheet 幂等并入 `shadow.adoptedStyleSheets`。
 * 已含同一 sheet 时不重复追加；成功返回 true，不支持/创建失败返回 false。
 */
export function adoptSharedStyle(shadow: ShadowRoot, cssText: string): boolean {
  if (!supportsAdoptedStyleSheets()) return false
  const sheet = getSharedStyleSheet(cssText)
  if (!sheet) return false
  try {
    const current = Array.from(shadow.adoptedStyleSheets ?? [])
    if (current.includes(sheet)) return true
    shadow.adoptedStyleSheets = [...current, sheet]
    return true
  } catch {
    return false
  }
}

/** 读取 sheet 对应文本：优先源文本缓存，回退 CSSOM 序列化（测试/调试用） */
function sheetText(sheet: CSSStyleSheet): string {
  const known = sheetTexts.get(sheet)
  if (known !== undefined) return known
  try {
    return Array.from(sheet.cssRules)
      .map((rule) => rule.cssText)
      .join('\n')
  } catch {
    return ''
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
