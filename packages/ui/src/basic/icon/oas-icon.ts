import { OASElement } from '@oas-ui/core/oas-element'
import { getIconLibrary, lookupIcon, resolveIconAlias } from '@oas-ui/icons/runtime'
import { hintUnresolvedIcon } from '../../shared/icon-hint.js'
import { parseAndRebuildSvg, sanitizeSvgElement } from '../../shared/svg-sanitize.js'

// 注册 / 查询 API 由 `@oas-ui/icons` 运行时统一提供（组件与本模块共用同一注册表，不含内置全量集）；
// 此处 re-export 保持既有导入路径兼容（`@oas-ui/ui/basic/icon`）。
export { registerIcon, registerIconAlias, registerIconLibrary, lookupIcon } from '@oas-ui/icons/runtime'
export type { IconLibraryOptions } from '@oas-ui/icons'

/** iconfont 项目脚本：URL → 加载 Promise（去重，同一 URL 只注入一次） */
const iconfontScripts = new Map<string, Promise<void>>()

/** 已成功加载的 iconfont 脚本 URL 集合 */
const loadedIconfonts = new Set<string>()

/** 加载完成后刷新所有使用该脚本的 `<oas-icon>`（按 URL 匹配，避免全量重渲染） */
function refreshIconfontConsumers(url: string): void {
  if (typeof document === 'undefined') return
  for (const el of Array.from(document.querySelectorAll('oas-icon'))) {
    if (el instanceof OASIcon && el.getAttribute('iconfont-url') === url) el.requestUpdate()
  }
}

/**
 * 注入 iconfont 项目脚本（iconfont.cn 等生成的 symbol sprite JS）。
 *
 * - 去重：同一 URL 共享同一 Promise，只注入一个 `<script>`；
 * - 加载成功后标记 URL 并刷新使用方（`refreshIconfontConsumers`）；
 * - 加载失败静默兜底（resolve 但不标记，使用方保持空态、不抛错）。
 */
function loadIconfontScript(url: string): Promise<void> {
  const cached = iconfontScripts.get(url)
  if (cached) return cached
  const promise = new Promise<void>((resolve) => {
    if (typeof document === 'undefined' || loadedIconfonts.has(url)) {
      resolve()
      return
    }
    const script = document.createElement('script')
    script.src = url
    script.async = true
    script.dataset.oasIconfont = url
    script.addEventListener('load', () => {
      loadedIconfonts.add(url)
      resolve()
      refreshIconfontConsumers(url)
    })
    script.addEventListener('error', () => resolve())
    try {
      document.head.appendChild(script)
    } catch {
      // 环境禁用脚本加载（如测试沙箱）时静默兜底，保持空态
      resolve()
    }
  })
  iconfontScripts.set(url, promise)
  return promise
}

const STYLE = `
:host {
  /* inline-flex：宿主收缩包裹 svg，消除 inline 上下文行高撑出基线支撑导致的垂直偏心 */
  display: inline-flex;
  /* duotone 双层着色变量：用户可在宿主元素上通过自定义属性覆盖 */
  --oas-icon-primary-color: currentColor;
  --oas-icon-secondary-color: currentColor;
  --oas-icon-primary-opacity: 1;
  --oas-icon-secondary-opacity: 0.4;
}
:host([hidden]) {
  display: none;
}
/* fill 默认值只在没有显式 fill 属性时兜底：CSS 优先级高于表现属性，
   裸写 svg{fill} 会盖掉 slot/远程图标自带的 fill="none"（描边图标变实心块） */
svg:not([fill]) {
  fill: currentColor;
}
svg {
  transform-origin: center;
}
/* 用户经 slot 提供的原始 svg 不直接显示（内容已克隆进内部 svg）：
   slot 不出盒则分配内容不渲染——shadow 内部规则，宿主页面全局 reset
   （img/svg{display:block} 等）够不到，无需 ::slotted 对抗 */
slot {
  display: none;
}
/* duotone：优先 data-layer 显式分层，其次按前两个直接子图形元素着色。
   fallback 选择器带 :not([data-layer]) 排除显式分层元素（特异性随之升至 0,3,1，
   高于显式规则的 0,2,1，但两选择器命中集互斥不冲突）。不排除的话声明序在后的
   序号兜底会压过显式分层（同特异性 0,2,1 时后者胜：SVG 按绘制序摆放时底色层
   在前，primary 命中 > :nth-child(2) 的 secondary 兜底，透明度错乱） */
svg[data-duotone='true'] [data-layer='primary'],
svg[data-duotone='true'] > :first-child:not([data-layer]) {
  color: var(--oas-icon-primary-color);
  opacity: var(--oas-icon-primary-opacity);
}
svg[data-duotone='true'] [data-layer='secondary'],
svg[data-duotone='true'] > :nth-child(2):not([data-layer]) {
  color: var(--oas-icon-secondary-color);
  opacity: var(--oas-icon-secondary-opacity);
}
/* swap-opacity：交换两层透明度 */
svg[data-duotone='true'][data-swap='true'] [data-layer='primary'],
svg[data-duotone='true'][data-swap='true'] > :first-child:not([data-layer]) {
  opacity: var(--oas-icon-secondary-opacity);
}
svg[data-duotone='true'][data-swap='true'] [data-layer='secondary'],
svg[data-duotone='true'][data-swap='true'] > :nth-child(2):not([data-layer]) {
  opacity: var(--oas-icon-primary-opacity);
}
@keyframes oas-icon-spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
@keyframes oas-icon-spin-reverse {
  from { transform: rotate(360deg); }
  to { transform: rotate(0deg); }
}
@keyframes oas-icon-spin-snap {
  0% { transform: rotate(0deg); }
  10% { transform: rotate(45deg); }
  12.5% { transform: rotate(45deg); }
  22.5% { transform: rotate(90deg); }
  25% { transform: rotate(90deg); }
  35% { transform: rotate(135deg); }
  37.5% { transform: rotate(135deg); }
  47.5% { transform: rotate(180deg); }
  50% { transform: rotate(180deg); }
  60% { transform: rotate(225deg); }
  62.5% { transform: rotate(225deg); }
  72.5% { transform: rotate(270deg); }
  75% { transform: rotate(270deg); }
  85% { transform: rotate(315deg); }
  87.5% { transform: rotate(315deg); }
  97.5% { transform: rotate(360deg); }
  100% { transform: rotate(360deg); }
}
@keyframes oas-icon-beat {
  0%, 100% { transform: scale(1); }
  15% { transform: scale(1.15); }
}
@keyframes oas-icon-fade {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.5; }
}
@keyframes oas-icon-beat-fade {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.6; transform: scale(1.1); }
}
@keyframes oas-icon-bounce {
  0%, 100% { transform: translateY(0); }
  30% { transform: translateY(-25%); }
  50% { transform: translateY(0); }
  70% { transform: translateY(-12%); }
}
@keyframes oas-icon-shake {
  0%, 100% { transform: translateX(0); }
  10%, 30%, 50%, 70%, 90% { transform: translateX(-8%); }
  20%, 40%, 60%, 80% { transform: translateX(8%); }
}
@keyframes oas-icon-swing {
  0% { transform-origin: top center; transform: rotate(0deg); }
  20% { transform: rotate(14deg); }
  40% { transform: rotate(-11deg); }
  60% { transform: rotate(7deg); }
  80% { transform: rotate(-4deg); }
  100% { transform: rotate(0deg); }
}
@keyframes oas-icon-wag {
  0% { transform-origin: bottom center; transform: rotate(0deg); }
  20% { transform: rotate(9deg); }
  40% { transform: rotate(-9deg); }
  60% { transform: rotate(5deg); }
  80% { transform: rotate(-5deg); }
  100% { transform: rotate(0deg); }
}
@keyframes oas-icon-buzz {
  0% { transform: rotate(0deg); }
  10% { transform: rotate(3deg); }
  20% { transform: rotate(-3deg); }
  30% { transform: rotate(2.4deg); }
  40% { transform: rotate(-2.4deg); }
  50% { transform: rotate(1.8deg); }
  60% { transform: rotate(-1.8deg); }
  70% { transform: rotate(1.2deg); }
  80% { transform: rotate(-1.2deg); }
  90% { transform: rotate(0.6deg); }
  100% { transform: rotate(0deg); }
}
@keyframes oas-icon-float {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-10%); }
}
@keyframes oas-icon-jello {
  0%, 100% { transform: scale(1, 1); }
  20% { transform: scale(1.08, 0.92); }
  40% { transform: scale(0.92, 1.08); }
  60% { transform: scale(1.04, 0.96); }
  80% { transform: scale(0.96, 1.04); }
}
/* 尊重系统减弱动态偏好：一律停用图标动画 */
@media (prefers-reduced-motion: reduce) {
  svg { animation: none !important; }
}
`

/** animation 属性预设 → CSS animation 简写（自制 keyframes，非第三方实现） */
const ANIMATIONS: Record<string, string> = {
  spin: 'oas-icon-spin 1s linear infinite',
  'spin-pulse': 'oas-icon-spin 1.2s steps(8, end) infinite',
  'spin-reverse': 'oas-icon-spin-reverse 1s linear infinite',
  'spin-snap': 'oas-icon-spin-snap 2.4s ease-in-out infinite',
  beat: 'oas-icon-beat 1.2s ease-in-out infinite',
  fade: 'oas-icon-fade 1.5s ease-in-out infinite',
  'beat-fade': 'oas-icon-beat-fade 1.6s ease-in-out infinite',
  bounce: 'oas-icon-bounce 1.5s ease-in-out infinite',
  shake: 'oas-icon-shake 0.8s linear infinite',
  swing: 'oas-icon-swing 2s ease-in-out infinite',
  wag: 'oas-icon-wag 1.5s ease-in-out infinite',
  buzz: 'oas-icon-buzz 0.9s linear infinite',
  float: 'oas-icon-float 3s ease-in-out infinite',
  jello: 'oas-icon-jello 1.2s linear infinite',
}

/** canvas 占位框模式（auto 单独处理：自然宽 × 1em 高） */
const CANVAS: Record<string, { w: string; h: string }> = {
  fixed: { w: '1.25em', h: '1em' },
  square: { w: '1.25em', h: '1.25em' },
  roomy: { w: '1.5em', h: '1.5em' },
}

/**
 * 允许从远程/slot 根 <svg> 复制到宿主 svg 的属性白名单：仅 SVG 表现属性
 * （fill/stroke 等继承给子图形、viewBox 定坐标系、transform/opacity 参与绘制）。
 * style/id/class/role/aria-*、data-*、width/height、xmlns/xml:* 一律不复制——
 * 防止远程源覆盖 syncAppearance 管理的内联 transform/animation/opacity、aria-hidden
 * 与组件 data-* 标记（style/tabindex 等危险属性另由 svg-sanitize 消毒层剔除）。
 */
const HOST_COPY_ATTRS = new Set([
  'viewBox',
  'preserveAspectRatio',
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-opacity',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-dasharray',
  'stroke-dashoffset',
  'stroke-miterlimit',
  'stroke-width',
  'clip-rule',
  'opacity',
  'color',
  'transform',
  'paint-order',
  'shape-rendering',
  'vector-effect',
])

/** 是否允许复制到宿主 svg（含 marker-* 表现属性前缀） */
function isHostCopyAttr(name: string): boolean {
  return HOST_COPY_ATTRS.has(name) || name.startsWith('marker-')
}

export class OASIcon extends OASElement {
  static override get observedAttributes(): string[] {
    return [
      'name',
      'size',
      'color',
      'label',
      'spin',
      'rotate',
      'flip',
      'src',
      'animation',
      'duotone',
      'swap-opacity',
      'canvas',
      'depth',
      'library',
      'family',
      'variant',
      'iconfont-url',
    ]
  }

  private svgHost: SVGSVGElement | null = null
  /** src 异步加载的竞态令牌：仅最新一次请求的结果会写入 */
  private fetchId = 0

  /** 纯函数：SSR 快照与客户端渲染共用同一份模板，保证两路径结构严格一致 */
  private template(): string {
    return `<style>${STYLE}</style><svg part="icon"></svg><slot></slot>`
  }

  /** 缓存节点引用 + 绑定 slotchange（render 与水合路径共用） */
  private bind(): void {
    this.svgHost = this.shadow.querySelector('svg')
    this.shadow.querySelector('slot')?.addEventListener('slotchange', () => this.update())
  }

  protected override render(): void {
    this.shadow.innerHTML = this.template()
    this.bind()
  }

  /** 真水合：SVG 骨架缺失（非法 name 时快照为空 shadow）也属有效快照，由 update 按属性决定是否重建 */
  protected override hydrate(): boolean {
    this.bind()
    return true
  }

  /** 查询 light DOM 中用户经 slot 提供的内联 svg */
  private slotSvg(): SVGSVGElement | null {
    return this.querySelector('svg') as SVGSVGElement | null
  }

  /** 将用户 slot 的内联 svg 克隆进内部 svgHost（表现属性白名单复制——fill/stroke 等继承给
      子图形；width/height 由组件 size/canvas 管理除外）。纵深防御：插槽内容同样不可信
      （宿主页面可能被注入），克隆后过同一消毒器再写入 */
  private renderSlotSvg(host: SVGSVGElement, slotSvg: SVGSVGElement): void {
    const clone = slotSvg.cloneNode(true) as SVGSVGElement
    sanitizeSvgElement(clone)
    for (const attr of Array.from(clone.attributes)) {
      if (!isHostCopyAttr(attr.name)) continue
      host.setAttribute(attr.name, attr.value)
    }
    if (!slotSvg.hasAttribute('viewBox')) host.setAttribute('viewBox', '0 0 16 16')
    host.replaceChildren(...Array.from(clone.childNodes))
  }

  /** 通用远程 SVG 加载：fetch 文本 + 防竞态令牌（仅最新一次请求的响应写入），失败静默兜底 */
  private fetchSvg(url: string, onSuccess: (text: string) => void): void {
    const id = ++this.fetchId
    const host = this.svgHost
    if (!host || typeof fetch !== 'function' || typeof document === 'undefined') return
    fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`icon fetch failed: ${url}`)
        return res.text()
      })
      .then((text) => {
        if (id !== this.fetchId || !this.svgHost) return
        onSuccess(text)
      })
      .catch(() => {
        // 加载失败静默兜底：保持空内容（aria-hidden 由 update 同步）
      })
  }

  /** src 异步加载：fetch 远程/本地 SVG，解析后内联渲染（颜色走 currentColor） */
  private loadSrc(src: string): void {
    this.fetchSvg(src, (text) => {
      if (!this.svgHost) return
      this.applyFetchedSvg(this.svgHost, text)
    })
  }

  /** 把 fetch 到的 SVG 文本应用到 svgHost：不可信内容先经 XML 模式（inert 文档）解析 +
      白名单消毒 + 主文档 SVG 命名空间重建（原 div.innerHTML 解析会真实执行 foreignObject 内
      img onerror 等载荷），再写入。根的表现属性按白名单复制（fill/stroke 等继承给子图形），
      其余属性（style/id/class/aria 等）一律不复制；width/height 由 size/canvas 管理除外 */
  private applyFetchedSvg(host: SVGSVGElement, text: string): void {
    const svg = parseAndRebuildSvg(text)
    if (!svg) return
    for (const attr of Array.from(svg.attributes)) {
      if (!isHostCopyAttr(attr.name)) continue
      host.setAttribute(attr.name, attr.value)
    }
    if (!host.hasAttribute('viewBox')) host.setAttribute('viewBox', '0 0 16 16')
    host.replaceChildren(...Array.from(svg.childNodes))
  }

  /**
   * library 异步加载：resolver 解析图标名 → SVG URL。
   * sprite 模式渲染 `<use href="url#name">`（不 fetch 不内联）；
   * 否则 fetch 内联渲染后调 mutator 调整 SVG（如 fill/stroke=currentColor）。
   */
  private loadLibrary(library: string, name: string, family: string, variant: string): void {
    const options = getIconLibrary(library)
    const host = this.svgHost
    if (!options || !host) return
    const url = options.resolver(name, family || undefined, variant || undefined)
    if (options.spriteSheet) {
      // sprite 模式：使在途 src/library 请求失效，防止旧响应覆盖 <use>
      ++this.fetchId
      host.replaceChildren()
      const use = document.createElementNS('http://www.w3.org/2000/svg', 'use')
      use.setAttribute('href', `${url}#${name}`)
      host.appendChild(use)
      return
    }
    this.fetchSvg(url, (text) => {
      if (!this.svgHost) return
      this.applyFetchedSvg(this.svgHost, text)
      options.mutator?.(this.svgHost)
    })
  }

  /**
   * 渲染 iconfont 符号：脚本未就绪时保持空态并触发加载（完成后自动刷新）。
   *
   * 就绪后把项目脚本注入的 `<symbol id="name">` 内容克隆进内部 svg 内联渲染——
   * Shadow DOM 内 `<use href="#id">` 无法跨树引用 light DOM 的 symbol（实测不渲染，
   * 同为 `#fragment` 的 shadow 内引用被树作用域隔离；外部 URL 的 sprite 引用不受影响）。
   * symbol 的 viewBox 与表现属性一并复制，保证缩放与描边/填充语义与源一致。
   */
  private renderIconfont(host: SVGSVGElement, url: string, name: string): void {
    if (!loadedIconfonts.has(url)) {
      host.innerHTML = ''
      host.removeAttribute('viewBox')
      void loadIconfontScript(url)
      return
    }
    // 使在途 src/library 请求失效，防止旧响应覆盖
    ++this.fetchId
    host.innerHTML = ''
    const symbol = Array.from(document.querySelectorAll('symbol')).find((s): s is SVGSymbolElement => s.id === name)
    if (!symbol) {
      host.removeAttribute('viewBox')
      return
    }
    const viewBox = symbol.getAttribute('viewBox')
    if (viewBox) host.setAttribute('viewBox', viewBox)
    else host.removeAttribute('viewBox')
    for (const attr of Array.from(symbol.attributes)) {
      if (attr.name === 'id' || attr.name === 'viewBox') continue
      host.setAttribute(attr.name, attr.value)
    }
    for (const child of Array.from(symbol.childNodes)) {
      host.appendChild(child.cloneNode(true))
    }
  }

  /** 增量同步外观：尺寸/颜色/变换/动画/透明度/duotone/aria */
  private syncAppearance(host: SVGSVGElement): void {
    // canvas 占位框模式（size 显式时优先，canvas 缺省保持旧行为 1em×1em）
    const size = this.getAttr('size', '')
    const canvas = this.getAttr('canvas', '')
    if (size) {
      host.setAttribute('width', size)
      host.setAttribute('height', size)
    } else if (canvas === 'auto') {
      host.removeAttribute('width')
      host.setAttribute('height', '1em')
    } else if (canvas && CANVAS[canvas]) {
      host.setAttribute('width', CANVAS[canvas].w)
      host.setAttribute('height', CANVAS[canvas].h)
    } else {
      host.setAttribute('width', '1em')
      host.setAttribute('height', '1em')
    }
    host.setAttribute('aria-hidden', 'true')
    host.setAttribute('focusable', 'false')

    // 颜色
    this.style.color = this.getAttr('color', '')

    // rotate + flip 静态变换叠加
    const transforms: string[] = []
    const rotate = this.getAttr('rotate', '')
    if (rotate) transforms.push(`rotate(${rotate}deg)`)
    const flip = this.getAttr('flip', '')
    if (flip === 'x' || flip === 'both') transforms.push('scaleX(-1)')
    if (flip === 'y' || flip === 'both') transforms.push('scaleY(-1)')
    host.style.transform = transforms.join(' ')

    // 动画：animation 属性优先，spin 为布尔快捷方式
    const animation = this.getAttr('animation', '')
    host.style.animation = animation
      ? (ANIMATIONS[animation] ?? '')
      : this.hasAttr('spin')
        ? (ANIMATIONS.spin ?? '')
        : ''

    // depth 透明度层级：1=100% … 5=20%（整数运算避免浮点误差）
    const depth = Number.parseInt(this.getAttr('depth', ''), 10)
    host.style.opacity = depth >= 1 && depth <= 5 ? String((6 - depth) / 5) : ''

    // duotone / swap-opacity 标记（实际着色由 shadow CSS 按变量完成）
    if (this.hasAttr('duotone')) host.setAttribute('data-duotone', 'true')
    else host.removeAttribute('data-duotone')
    if (this.hasAttr('swap-opacity')) host.setAttribute('data-swap', 'true')
    else host.removeAttribute('data-swap')

    // 无障碍：label 提供可读名称
    const label = this.getAttr('label', '')
    if (label) {
      this.setAttribute('role', 'img')
      this.setAttribute('aria-label', label)
      this.removeAttribute('aria-hidden')
    } else {
      this.setAttribute('aria-hidden', 'true')
      this.removeAttribute('role')
      this.removeAttribute('aria-label')
    }
  }

  protected override update(): void {
    const rawName = this.getAttr('name', '')
    // 别名解析后统一用于库 resolver / iconfont 符号名查找（lookupIcon 内部同样先解析别名）
    const name = resolveIconAlias(rawName)
    const src = this.getAttr('src', '')
    const library = this.getAttr('library', '')
    const iconfontUrl = this.getAttr('iconfont-url', '')
    const family = this.getAttr('family', '')
    const variant = this.getAttr('variant', '')
    const slotSvg = this.slotSvg()
    const content = slotSvg ? undefined : src ? undefined : lookupIcon(rawName)
    const libOptions = library ? getIconLibrary(library) : undefined

    if (!this.svgHost) {
      this.shadow.innerHTML = this.template()
      this.bind()
    }
    const host = this.svgHost
    if (!host) return

    // 在途请求统一失效：任何属性变化触发的 update 都令旧 src/library fetch 响应作废，
    // 切到 name / slot / iconfont / 空态后旧响应绝不回写覆盖（回调内比对 fetchId 丢弃）
    ++this.fetchId
    // 清理上一轮内容源从根 <svg> 复制来的表现属性（fill/stroke/viewBox 等），
    // 避免旧 fill="red" 污染后续内置图标/空态；width/height/aria-*/data-* 由 syncAppearance 统一管理
    for (const attr of Array.from(host.attributes)) {
      if (isHostCopyAttr(attr.name)) host.removeAttribute(attr.name)
    }

    // 内容源优先级：slot 内联 svg > src 异步加载 > library 注册库 > iconfont-url > name 注册表
    if (slotSvg) {
      this.renderSlotSvg(host, slotSvg)
    } else if (src) {
      this.loadSrc(src)
    } else if (libOptions) {
      this.loadLibrary(library, name, family, variant)
    } else if (iconfontUrl && name) {
      this.renderIconfont(host, iconfontUrl, name)
    } else if (content) {
      host.innerHTML = content
      host.setAttribute('viewBox', '0 0 16 16')
    } else {
      host.replaceChildren()
    }

    const hasSource = !!slotSvg || !!src || !!libOptions || !!(iconfontUrl && name) || !!content
    if (!hasSource) {
      // dev-only 提示：给了 name 却暂未解析——推迟到宽限窗口结束再判，覆盖异步 registerIcon /
      // registerIconLibrary / 补挂 iconfont-url 的晚注册；库已注册或已挂 iconfont 来源时按对应通道判，
      // 不按 lookupIcon（仅内联表）判缺失；生产构建剔除
      if (rawName) {
        hintUnresolvedIcon(rawName, {
          library: library || undefined,
          iconfontUrl: iconfontUrl || undefined,
          isResolved: () => {
            const curLibrary = this.getAttr('library', '')
            if (curLibrary !== '' && getIconLibrary(curLibrary) !== undefined) return true
            return this.getAttr('iconfont-url', '') !== ''
          },
        })
      }
      // 空态兜底：保留骨架，清空内容与宿主样式
      host.removeAttribute('data-duotone')
      host.removeAttribute('data-swap')
      host.style.transform = ''
      host.style.animation = ''
      host.style.opacity = ''
      this.style.color = ''
      this.setAttribute('aria-hidden', 'true')
      this.removeAttribute('role')
      this.removeAttribute('aria-label')
      return
    }

    this.syncAppearance(host)
  }
}
