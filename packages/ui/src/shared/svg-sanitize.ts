/**
 * SVG 消毒（内部设施：仅供组件内部使用，不进对外导出清单）。
 *
 * 远程（src / library fetch）与插槽来源的 SVG 一律视为不可信内容：
 *
 * 1. 文本经 preflight（拒绝 DTD/实体声明、裸 `&` 归一、裸片段包裹）后用 XML 模式
 *    （`image/svg+xml`）在 `DOMParser` 的 inert 文档中解析——不触发资源加载、不派发事件
 *    （对比 `div.innerHTML` 的 HTML 解析上下文：`<foreignObject><img onerror>` 会真实执行，
 *    见 `qa-regression/security.spec.ts` 回归）；
 * 2. 根元素必须是 `svg` 且元素走白名单：白名单外整棵子树剔除（阻断 `script` / `foreignObject`
 *    / `image` / SMIL 动画家族 / `iframe` 等向量）；标签/属性名先按 HTML5 foreign content
 *    调整表归一（`viewbox`→`viewBox`、`clippath`→`clipPath` 等），容忍小写源；
 * 3. 属性走黑名单：`on*` 事件属性（大小写不敏感）、`srcdoc` / `is` / `autofocus` / `tabindex`
 *    一律删除；`href` / `xlink:href` 仅允许同文档 `#fragment`（阻断 `javascript:` /
 *    `data:image/svg+xml` 经 `<use>` 执行脚本的经典向量）；`xml:*` 仅放行 `xml:lang` /
 *    `xml:space`；`style` 与表现属性值先按 CSS Syntax §3.2 反转义再判定（`\75rl(...)` 类
 *    转义绕过失效），含 `expression(` / `javascript:` / `vbscript:` / `@import` / 外部
 *    `url(...)` 引用时整条删除；其余属性值中出现非 `#fragment` 的 `url(...)` 引用时删除该属性；
 * 4. 消毒后的树按主文档 SVG 命名空间**重建**后交给调用方——XML 模式下无 `xmlns` 声明的源
 *    解析结果在无命名空间，直接 importNode 进 shadow 后浏览器不渲染；重建与旧 HTML 解析路径
 *    的命名空间行为对齐，同时剥离多余的 xmlns 声明、恢复 `xlink:href` 的真命名空间；
 * 5. 深度上限 128（防深度炸弹），全流程 try/catch 包裹，任何异常安全返回 null 不抛出。
 *
 * 白名单取图形绘制、渐变、裁剪/遮罩、滤镜、文本等「图标表达」所需元素（不含 `<style>` 与
 * `feImage`）；`url(#id)` 这类同文档 `#fragment` 引用是渐变/裁剪/滤镜的合法必需能力，原样保留。
 */

const SVG_NS = 'http://www.w3.org/2000/svg'
const XLINK_NS = 'http://www.w3.org/1999/xlink'
const XML_NS = 'http://www.w3.org/XML/1998/namespace'
const ELEMENT_NODE = 1
const TEXT_NODE = 3
const COMMENT_NODE = 8
const CDATA_NODE = 4
/** 嵌套深度上限（防深度炸弹：消毒遍历与重建都受其约束） */
const MAX_DEPTH = 128

/** SVG 命名空间下的元素白名单（ tagName 精确匹配，经调整表归一后查询） */
const SVG_ALLOWED_TAGS = new Set([
  // 结构与基础图形
  'svg',
  'g',
  'path',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'polygon',
  'rect',
  // 渐变与绘制资源
  'defs',
  'linearGradient',
  'radialGradient',
  'stop',
  // 裁剪 / 遮罩 / 标记 / 图案 / 符号
  'clipPath',
  'mask',
  'marker',
  'pattern',
  'symbol',
  // 无障碍描述
  'title',
  'desc',
  // 引用与文本
  'use',
  'text',
  'tspan',
  // 滤镜原语（不含 style / feImage）
  'filter',
  'feGaussianBlur',
  'feOffset',
  'feMerge',
  'feMergeNode',
  'feFlood',
  'feComposite',
  'feColorMatrix',
  'feComponentTransfer',
  'feFuncR',
  'feFuncG',
  'feFuncB',
  'feFuncA',
  'feConvolveMatrix',
  'feDropShadow',
  'feBlend',
  'feMorphology',
  'feTurbulence',
  'feTile',
  'feDisplacementMap',
  'feDiffuseLighting',
  'feSpecularLighting',
  'feDistantLight',
  'fePointLight',
  'feSpotLight',
])

/**
 * HTML5 foreign content 的 SVG tag name 调整表（HTML 规范 §13.1.2.3 同源行为）：
 * 严格 XML 解析保留原始大小写，小写源（`clippath` / `lineargradient` 等）归一后再查白名单。
 */
const TAG_ADJUST: Record<string, string> = {
  altglyph: 'altGlyph',
  altglyphdef: 'altGlyphDef',
  altglyphitem: 'altGlyphItem',
  animatecolor: 'animateColor',
  animatemotion: 'animateMotion',
  animatetransform: 'animateTransform',
  clippath: 'clipPath',
  feblend: 'feBlend',
  fecolormatrix: 'feColorMatrix',
  fecomponenttransfer: 'feComponentTransfer',
  fecomposite: 'feComposite',
  feconvolvematrix: 'feConvolveMatrix',
  fediffuselighting: 'feDiffuseLighting',
  fedisplacementmap: 'feDisplacementMap',
  fedistantlight: 'feDistantLight',
  fedropshadow: 'feDropShadow',
  feflood: 'feFlood',
  fefunca: 'feFuncA',
  fefuncb: 'feFuncB',
  fefuncg: 'feFuncG',
  fefuncr: 'feFuncR',
  fegaussianblur: 'feGaussianBlur',
  feimage: 'feImage',
  femerge: 'feMerge',
  femergenode: 'feMergeNode',
  femorphology: 'feMorphology',
  feoffset: 'feOffset',
  fepointlight: 'fePointLight',
  fespecularlighting: 'feSpecularLighting',
  fespotlight: 'feSpotLight',
  fetile: 'feTile',
  feturbulence: 'feTurbulence',
  foreignobject: 'foreignObject',
  glyphref: 'glyphRef',
  lineargradient: 'linearGradient',
  radialgradient: 'radialGradient',
  textpath: 'textPath',
}

/**
 * HTML5 foreign content 的 SVG attribute 调整表（HTML 规范 §13.1.2.3 同源行为）：
 * `viewbox`→`viewBox`、`preserveaspectratio`→`preserveAspectRatio` 等，缺失则 24 网格图标
 * 被兜底 viewBox 裁坏、渐变/裁剪坐标系失效。
 */
const ATTR_ADJUST: Record<string, string> = {
  attributename: 'attributeName',
  attributetype: 'attributeType',
  basefrequency: 'baseFrequency',
  baseprofile: 'baseProfile',
  calcmode: 'calcMode',
  clippathunits: 'clipPathUnits',
  diffuseconstant: 'diffuseConstant',
  edgemode: 'edgeMode',
  filterunits: 'filterUnits',
  gradienttransform: 'gradientTransform',
  gradientunits: 'gradientUnits',
  kernelmatrix: 'kernelMatrix',
  kernelunitlength: 'kernelUnitLength',
  keypoints: 'keyPoints',
  keysplines: 'keySplines',
  keytimes: 'keyTimes',
  lengthadjust: 'lengthAdjust',
  limitingconeangle: 'limitingConeAngle',
  markerheight: 'markerHeight',
  markerunits: 'markerUnits',
  markerwidth: 'markerWidth',
  maskcontentunits: 'maskContentUnits',
  maskunits: 'maskUnits',
  numoctaves: 'numOctaves',
  pathlength: 'pathLength',
  patterncontentunits: 'patternContentUnits',
  patterntransform: 'patternTransform',
  patternunits: 'patternUnits',
  pointsatx: 'pointsAtX',
  pointsaty: 'pointsAtY',
  pointsatz: 'pointsAtZ',
  preservealpha: 'preserveAlpha',
  preserveaspectratio: 'preserveAspectRatio',
  primitiveunits: 'primitiveUnits',
  refx: 'refX',
  refy: 'refY',
  repeatcount: 'repeatCount',
  repeatdur: 'repeatDur',
  requiredextensions: 'requiredExtensions',
  requiredfeatures: 'requiredFeatures',
  specularconstant: 'specularConstant',
  specularexponent: 'specularExponent',
  spreadmethod: 'spreadMethod',
  startoffset: 'startOffset',
  stddeviation: 'stdDeviation',
  stitchtiles: 'stitchTiles',
  surfacescale: 'surfaceScale',
  systemlanguage: 'systemLanguage',
  tablevalues: 'tableValues',
  targetx: 'targetX',
  targety: 'targetY',
  textlength: 'textLength',
  viewbox: 'viewBox',
  viewtarget: 'viewTarget',
  xchannelselector: 'xChannelSelector',
  ychannelselector: 'yChannelSelector',
  zoomandpan: 'zoomAndPan',
}

/** 名称黑名单属性（图标内部不应抢焦点 / 不应有文档语义） */
const FORBIDDEN_ATTRS = new Set(['srcdoc', 'is', 'autofocus', 'tabindex'])

/** style 值中的可执行 / 外部加载特征 */
const UNSAFE_STYLE_PATTERN = /expression\s*\(|javascript:|vbscript:|@import/i

/** URL 引用：`url(...)`（引号可省略） */
const URL_REF_PATTERN = /url\s*\(/i

/** 合法同文档引用：`url( #fragment )`（剥引号/空白） */
const FRAGMENT_URL_PATTERN = /url\s*\(\s*(['"]?)\s*#[^)'"]*\1\s*\)/gi

/** XML 前导序（XML 声明 / 注释 / 空白），供片段根判定前剥除 */
const PROLOG_PATTERN = /^(?:\s|<\?[\s\S]*?\?>|<!--[\s\S]*?-->)+/

/** 裸 `&`：非 XML 实体/字符引用形态（负向前瞻排除合法引用，`R&D` → `R&amp;D`） */
const BARE_AMPERSAND_PATTERN = /&(?!(?:[a-zA-Z][a-zA-Z0-9]{1,31}|#\d{1,7}|#x[0-9a-fA-F]{1,6});)/g

/** DTD / 实体声明特征（图标不需要，出现即拒绝——根治 billion laughs） */
const DTD_PATTERN = /<!DOCTYPE|<!ENTITY/i

/** 归一化：剥控制字符（`java\nscript:` 类绕过与浏览器解析行为对齐，见 safe-url.ts 同思路） */
function normalizeAttrValue(value: string): string {
  return value.replace(/[\u0000-\u001f\u007f]/g, '')
}

/**
 * CSS 转义反转义（CSS Syntax §3.2 「consume an escaped code point」）：
 * `\` + 1~6 位 hex + 可选单个空白 → 对应字符（0 / 代理项 / 越界归 U+FFFD）；
 * `\` + 换行（LF/CRLF/FF）→ 删除（续行）；`\` + 其他字符 → 该字符；末尾孤立 `\` → U+FFFD。
 */
function decodeCssEscapes(value: string): string {
  let out = ''
  for (let i = 0; i < value.length; i++) {
    const ch = value[i]
    if (ch !== '\\') {
      out += ch
      continue
    }
    let j = i + 1
    let hex = ''
    while (j < value.length && hex.length < 6 && /[\dA-Fa-f]/.test(value[j] ?? '')) {
      hex += value[j]
      j++
    }
    if (hex) {
      const code = Number.parseInt(hex, 16)
      const valid = code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)
      out += valid ? String.fromCodePoint(code) : '\uFFFD'
      // 消费转义序列后的单个空白（含 \r\n 整体）
      if (value[j] === '\r' && value[j + 1] === '\n') j += 2
      else if (value[j] === '\n' || value[j] === '\r' || value[j] === '\f' || value[j] === '\t' || value[j] === ' ')
        j += 1
      i = j - 1
      continue
    }
    const next = value[i + 1]
    if (next === undefined) {
      out += '\uFFFD'
    } else if (next === '\n' || next === '\f') {
      i += 1
    } else if (next === '\r') {
      i += value[i + 2] === '\n' ? 2 : 1
    } else {
      out += next
      i += 1
    }
  }
  return out
}

/** 值中存在无法归约为 `#fragment` 的 `url(...)` 引用（含畸形未闭合）→ 不安全 */
function isUnsafeUrlRef(value: string): boolean {
  if (!URL_REF_PATTERN.test(value)) return false
  const rest = value.replace(FRAGMENT_URL_PATTERN, '')
  return URL_REF_PATTERN.test(rest)
}

/** 危险判定统一走「字面 + CSS 反转义」双份，转义写法（`\75rl` / `\6a avascript:`）不构成绕过 */
function isUnsafeValue(value: string): boolean {
  const decoded = decodeCssEscapes(value)
  return (
    UNSAFE_STYLE_PATTERN.test(value) ||
    UNSAFE_STYLE_PATTERN.test(decoded) ||
    isUnsafeUrlRef(value) ||
    isUnsafeUrlRef(decoded)
  )
}

/** 单个属性是否应删除（name / value 为解析文档中的原始值） */
function isForbiddenAttr(name: string, value: string): boolean {
  const lower = name.toLowerCase()
  // on* 事件属性（onload / onclick / ONERROR 等大小写变体）
  if (lower.startsWith('on')) return true
  if (FORBIDDEN_ATTRS.has(lower)) return true
  // xml:* 仅放行 xml:lang / xml:space（xml:base 可改写相对 URL 解析基址）
  if (lower.startsWith('xml:')) return lower !== 'xml:lang' && lower !== 'xml:space'
  const cleaned = normalizeAttrValue(value)
  // href / xlink:href 仅允许同文档 #fragment（use data:image/svg+xml 执行脚本的经典向量）；
  // DOM 属性值无 CSS 转义语义，用字面值判定
  if (lower === 'href' || lower === 'xlink:href') return !cleaned.trim().startsWith('#')
  // style 与表现属性：CSS 反转义后判定（`\75rl(...)` / `\6a avascript:` 类绕过失效）
  return isUnsafeValue(cleaned)
}

/** 调整 qualified 属性名到规范拼写（仅无前缀属性在调整表内） */
function adjustAttrName(name: string): string {
  if (name.includes(':')) return name
  return ATTR_ADJUST[name] ?? name
}

/** 写入带命名空间的属性（`xlink:href` 等需要真命名空间才能被 SVG 引用解析识别） */
function copyAttribute(target: Element, source: Attr): void {
  const name = adjustAttrName(source.name)
  const value = source.value
  if (name.startsWith('xlink:')) {
    target.setAttributeNS(XLINK_NS, name, value)
    return
  }
  if (name.startsWith('xml:')) {
    target.setAttributeNS(XML_NS, name, value)
    return
  }
  // xmlns / xmlns:* 声明不复制——重建节点由 createElementNS 决定命名空间
  if (name === 'xmlns' || name.startsWith('xmlns:')) return
  target.setAttribute(name, value)
}

/**
 * 原位消毒一棵 SVG 子树：白名单外元素整棵剔除、危险属性删除（深度超限剔除）。
 * 主文档节点（slot 克隆）与 inert 解析文档节点均适用。
 */
export function sanitizeSvgElement(el: Element, depth = 0): void {
  for (const attr of Array.from(el.attributes)) {
    if (isForbiddenAttr(attr.name, attr.value)) el.removeAttribute(attr.name)
  }
  if (depth > MAX_DEPTH) return
  for (const child of Array.from(el.childNodes)) {
    if (child.nodeType !== ELEMENT_NODE) continue
    // localName 匹配白名单（经调整表归一容忍小写源；前缀元素取无前缀部分）
    const localName = TAG_ADJUST[(child as Element).localName] ?? (child as Element).localName
    if (SVG_ALLOWED_TAGS.has(localName)) sanitizeSvgElement(child as Element, depth + 1)
    else child.remove()
  }
}

/** 把消毒后的 inert 文档节点重建为主文档 SVG 命名空间节点（深度超限返回空注释） */
function rebuildSvgNode(source: Node, doc: Document, depth = 0): Node {
  if (source.nodeType === TEXT_NODE || source.nodeType === CDATA_NODE) {
    return doc.createTextNode(source.textContent ?? '')
  }
  if (source.nodeType === COMMENT_NODE) return doc.createComment(source.textContent ?? '')
  if (source.nodeType !== ELEMENT_NODE || depth > MAX_DEPTH) {
    // 处理指令等无关节点 / 深度超限：以空注释占位
    return doc.createComment('')
  }
  const el = source as Element
  // 消毒器已保证 localName 在白名单内（此处再做调整表归一，容忍小写源重建出规范拼写）
  const rebuilt = doc.createElementNS(SVG_NS, TAG_ADJUST[el.localName] ?? el.localName)
  for (const attr of Array.from(el.attributes)) {
    if (!isForbiddenAttr(attr.name, attr.value)) copyAttribute(rebuilt, attr)
  }
  for (const child of Array.from(el.childNodes)) rebuilt.appendChild(rebuildSvgNode(child, doc, depth + 1))
  return rebuilt
}

/** 解析前规整：拒绝 DTD/实体声明；裸 `&` 归一；非 `<svg` 开头的元素片段用 svg 根包裹 */
function preflight(text: string): string | null {
  if (DTD_PATTERN.test(text)) return null
  // 裸 `&` 归一（属性值同样受益：XML 要求 `&amp;`，`R&D` 类文本不再 parsererror）
  const normalized = text.replace(BARE_AMPERSAND_PATTERN, '&amp;')
  // 剥前导 XML 声明/注释/空白后判断内容形态：空 / 纯文本无图形语义 → 拒绝；
  // <svg 开头按原样解析（<svg: 前缀形式不包裹）；其余元素片段包裹进 svg 根
  const body = normalized.replace(PROLOG_PATTERN, '').trim()
  if (!body.startsWith('<')) return null
  if (/^<svg(?:\s|>)/i.test(body)) return normalized
  return `<svg xmlns="${SVG_NS}">${body}</svg>`
}

/**
 * 解析不可信 SVG 文本 → 白名单消毒 → 以主文档 SVG 命名空间重建根元素。
 * 解析失败（`parsererror`）/ 含 DTD / 环境无 DOMParser / 任何异常时安全返回 null
 * （调用方保持空态），不抛异常。
 */
export function parseAndRebuildSvg(text: string): SVGSVGElement | null {
  try {
    if (typeof DOMParser === 'undefined') return null
    const preflighted = preflight(text)
    if (!preflighted) return null
    const doc = new DOMParser().parseFromString(preflighted, 'image/svg+xml')
    if (doc.querySelector('parsererror')) return null
    const root = doc.documentElement
    if (!root || root.localName !== 'svg') return null
    sanitizeSvgElement(root)
    const target = typeof document !== 'undefined' ? document : root.ownerDocument
    return rebuildSvgNode(root, target) as SVGSVGElement
  } catch {
    return null
  }
}
