import { OASElement } from '@oas-ui/core/oas-element'
import { isRtl } from '../../shared/direction.js'
import { safeUrl } from '../../shared/safe-url.js'
// slot 模板双形态克隆（静态 HTML 在 template.content；Vue 等 CSR 直插元素 childNodes）
import { cloneSlotContent } from '../../shared/slot-template.js'

const STYLE = `
:host {
  display: inline-block;
  font-family: inherit;
  color: var(--oas-color-text-primary);
}
:host([hidden]) {
  display: none;
}
[hidden] {
  display: none !important;
}
.previewable {
  cursor: zoom-in;
  display: inline-block;
}
img {
  display: block;
  max-width: 100%;
  height: auto;
  border-radius: var(--oas-radius-md);
}
.placeholder,
.fallback {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 160px;
  border-radius: var(--oas-radius-md);
  background: var(--oas-color-bg-hover);
  color: var(--oas-color-text-secondary);
  font-size: var(--oas-font-size-sm);
}
.previewable img {
  transition: transform var(--oas-transition-base) var(--oas-ease-out);
}
.previewable img:hover {
  transform: scale(1.02);
}
@media (prefers-reduced-motion: reduce) {
  .previewable img,
  .preview-img {
    transition: none;
  }
}
/* ---- 预览浮层 ---- */
.preview-mask {
  position: fixed;
  inset: 0;
  z-index: calc(var(--oas-z-index-base, 0) + var(--oas-z-modal, 1050));
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--oas-color-overlay);
  /* portal host 为 pointer-events:none，浮层自身恢复命中 */
  pointer-events: auto;
}
.preview-dialog {
  display: flex;
  flex-direction: column;
  max-width: 92vw;
  max-height: 92vh;
  /* vh → dvh 双声明（移动全屏预览跟随动态视口；旧引擎忽略本行回退 vh） */
  max-height: 92dvh;
}
.preview-stage {
  flex: 1;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  touch-action: none;
}
.preview-img {
  max-width: 88vw;
  max-height: 78vh;
  /* vh → dvh 双声明（移动全屏预览跟随动态视口；旧引擎忽略本行回退 vh） */
  max-height: 78dvh;
  object-fit: contain;
  border-radius: var(--oas-radius-md);
  background: var(--oas-color-bg);
  box-shadow: var(--oas-shadow-lg);
  transition: transform var(--oas-transition-base) var(--oas-ease-out);
}
.preview-stage.zoomed,
.preview-stage.zoomed .preview-img {
  cursor: grab;
}
.preview-stage[data-cursor='zoom-in'],
.preview-stage[data-cursor='zoom-in'] .preview-img {
  cursor: zoom-in;
}
.preview-stage[data-cursor='zoom-out'],
.preview-stage[data-cursor='zoom-out'] .preview-img {
  cursor: zoom-out;
}
/* 拖拽中 grabbing 优先级最高（置于动作光标之后，同特异度后者覆盖） */
.preview-stage.dragging,
.preview-stage.dragging .preview-img {
  cursor: grabbing;
}
.preview-error {
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 240px;
  min-height: 160px;
  padding: var(--oas-space-4);
  border-radius: var(--oas-radius-md);
  background: var(--oas-color-bg);
  color: var(--oas-color-text-secondary);
  font-size: var(--oas-font-size-sm);
}
.preview-counter {
  align-self: center;
  margin-top: var(--oas-space-2);
  padding: var(--oas-space-1) var(--oas-space-3);
  border-radius: var(--oas-radius-lg);
  background: var(--oas-color-bg);
  color: var(--oas-color-text-secondary);
  font-size: var(--oas-font-size-sm);
}
.preview-toolbar {
  display: flex;
  justify-content: center;
  gap: var(--oas-space-2);
  margin-top: var(--oas-space-3);
  padding: var(--oas-space-2);
  background: var(--oas-color-bg);
  border-radius: var(--oas-radius-lg);
}
.tool {
  min-width: 40px;
  height: var(--oas-control-height-md);
  padding: 0 var(--oas-space-2);
  border: 1px solid var(--oas-color-border);
  border-radius: var(--oas-radius-md);
  background: var(--oas-color-bg);
  color: var(--oas-color-text-primary);
  font-size: var(--oas-font-size-sm);
  font-family: inherit;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  text-decoration: none;
  box-sizing: border-box;
  /* 标签禁换行：窄屏挤压时逐字竖排（「放/大」分行）比横向溢出更糟 */
  white-space: nowrap;
}
.tool:hover {
  background: var(--oas-color-bg-hover);
}
.tool:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
/* 图集翻页箭头：悬浮在遮罩两侧 */
.nav-arrow {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  inset-inline-start: var(--oas-space-4);
  width: 40px;
  height: 40px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: var(--oas-color-bg);
  color: var(--oas-color-text-primary);
  opacity: 0.85;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-family: inherit;
}
.nav-arrow::before {
  content: '‹';
  font-size: var(--oas-font-size-xl);
  line-height: 1;
}
.nav-next {
  inset-inline-start: auto;
  inset-inline-end: var(--oas-space-4);
}
.nav-next::before {
  content: '›';
}
:dir(rtl) .nav-prev::before {
  content: '›';
}
:dir(rtl) .nav-next::before {
  content: '‹';
}
.nav-arrow:hover {
  background: var(--oas-color-bg-hover);
  opacity: 1;
}
.nav-arrow:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
.nav-arrow[disabled] {
  opacity: 0.4;
  cursor: default;
}
/* 自定义工具栏（slot="toolbar"）：宿主按钮给 token 化基础样式，light/dark 均可读 */
.preview-toolbar.custom :is(button, a) {
  min-width: 40px;
  height: var(--oas-control-height-md);
  padding: 0 var(--oas-space-2);
  border: 1px solid var(--oas-color-border);
  border-radius: var(--oas-radius-md);
  background: var(--oas-color-bg);
  color: var(--oas-color-text-primary);
  font-size: var(--oas-font-size-sm);
  font-family: inherit;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  text-decoration: none;
  box-sizing: border-box;
}
.preview-toolbar.custom :is(button, a):hover {
  background: var(--oas-color-bg-hover);
}
.preview-toolbar.custom :is(button, a):focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
/* ---- 触屏（pointer: coarse）：预览工具栏窄屏收纳 ---- */
/* 7 个工具钮一排约 330px，窄屏（375/320）一排放不下：钮体不缩不折（nowrap 防逐字竖排），
   工具栏限宽横向滚动收纳；缩放等命令逻辑不动，仅展示形态变化 */
@media (pointer: coarse) {
  .preview-toolbar {
    max-width: 100%;
    overflow-x: auto;
  }
  .preview-toolbar .tool {
    flex: none;
  }
}

@media (forced-colors: active) {
  /* 强制色下 box-shadow 被 UA 弃用：焦点环回退系统色实线 outline（WCAG 2.4.7） */
  .tool:focus-visible,
  .nav-arrow:focus-visible,
  .preview-toolbar.custom :is(button, a):focus-visible {
    outline: 1px solid CanvasText;
    outline-offset: 1px;
    box-shadow: none;
  }
}
`

/** 默认工具栏按钮组（模板渲染与自定义恢复共用，保证两份结构严格一致） */
const DEFAULT_TOOLBAR = `
  <button type="button" class="tool" part="preview-zoom-in"></button>
  <button type="button" class="tool" part="preview-zoom-out"></button>
  <button type="button" class="tool" part="preview-rotate"></button>
  <button type="button" class="tool" part="preview-flip-x"></button>
  <button type="button" class="tool" part="preview-flip-y"></button>
  <a class="tool" part="preview-download" download></a>
  <button type="button" class="tool" part="preview-close"></button>
`

/** 缩放参数默认值（CSS 变量 --oas-image-zoom-* 缺席时的回退） */
const ZOOM_DEFAULTS = { step: 0.5, min: 0.5, max: 3 }

const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v))

const round2 = (v: number): number => Math.round(v * 100) / 100

/**
 * oas-image —— 图片（v1.4 增强：内置预览浮层；懒加载；v2.4 能力扩展：图集预览、
 * 受控开合、自定义占位/失败插槽、翻转、拖拽平移、滚轮缩放、缩放参数 CSS 变量化）。
 *
 * 属性：`src`/`alt`/`fit`/`placeholder`/`fallback`/`lazy` 保持既有行为；
 * `width`/`height` 显式尺寸（数字按 px，任意 CSS 尺寸串原样透传，空值恢复 auto 布局）、
 * `referrerpolicy` 透传内层 img（隐私策略，空值回落浏览器默认）；
 * `preview` 存在时点击放大；`preview-src` 指定预览专用地址（缩略图/原图分离）；
 * `preview-src-list`（JSON URL 数组）开启图集模式：两侧箭头 + 键盘 ←→ 翻页 +
 * 页码指示（n/total），`infinite` 首尾循环；图集中某张加载失败显示失败占位
 * （复用 error 插槽内容）而非空白。
 * `preview-open` 受控属性：在场时驱动当前开合态，内部开合（点击/Esc/按钮/方法）
 * 反射回该属性并派发 `oas-preview-change`（detail `{ open }`），双向同步；
 * 仅有 `preview` 时为非受控内部开合。
 *
 * 事件：`oas-preview`（打开时，detail `{ src }`，src 为当前预览地址）；
 * `oas-preview-change`（受控开合变化，detail `{ open }`，属性驱动不派发）；
 * `oas-preview-nav`（图集翻页/跳转，detail `{ index, src }`，供 oas-image-group
 * 容器接管索引）；`openPreview(index?)` 可指定图集起始索引，`previewGoTo(index)`
 * 在预览打开时跳转到指定张（受控 current 驱动用，未打开不做事）；
 * `oas-load`/`oas-error`（主图加载成功/最终失败，detail `{ src }`；
 * fallback 重试期间不派发 oas-error，最终失败时 src 为兜底图地址）。
 *
 * 插槽：`template[slot="placeholder"]` / 任意 `[slot="placeholder"]` 元素克隆进加载占位；
 * `template[slot="error"]` / 任意 `[slot="error"]` 元素克隆进失败占位（主图与图集预览复用）；
 * `template[slot="toolbar"]` / 任意 `[slot="toolbar"]` 元素克隆进预览浮层工具栏区，
 * 替换默认按钮组（缺席维持默认，零变化向后兼容）。
 *
 * 自定义工具栏命令通道：克隆完成与每次打开预览时派发 `oas-toolbar-render`
 * （detail `{ element, actions }`）——element 为克隆后的工具栏容器（宿主在此绑定
 * 按钮事件），actions 为查看器命令集合 `{ zoomIn, zoomOut, rotateLeft, rotateRight,
 * flipX, flipY, download, close, prev, next }`（单图模式 prev/next 为 no-op）。
 *
 * 缩放参数：步进/上下限由 CSS 变量 `--oas-image-zoom-step`（默认 0.5）/
 * `--oas-image-zoom-min`（默认 0.5）/`--oas-image-zoom-max`（默认 3）控制，
 * 宿主/主题层覆盖即生效。
 *
 * 预览浮层交互：工具栏放大/缩小/旋转/水平翻转/垂直翻转/下载/关闭；放大后可在
 * 舞台拖拽平移（pointer events，按可视边界 clamp）滚轮缩放（preventDefault 阻断
 * 页面滚动，passive:false）；Esc 关闭、←→ 图集翻页、Tab 焦点陷阱；打开聚焦关闭
 * 按钮、关闭还原焦点。
 *
 * 点图动作：`preview-image-action`（默认 `'none'`）= `'none'` 点图无动作 /
 * `'close'` 点图即关 / `'zoom-or-close'` 未达最大倍率按点击点锚定放大、达最大倍率
 * 后点击关闭 / `'zoom'` 未达最大倍率放大一档、已达最大倍率还原 1×（不关闭）；
 * 非法值归一 `'none'`。单指位移 > 4px 或双指捏合的手势判为非点击（松手不触发动作，
 * 防拖拽/缩放误关）；光标按动作与倍率同步（zoom-in / zoom-out / grab / grabbing）。
 * `preview-mask-closable`（默认 `'true'`）：设为 `'false'` 时点击遮罩不关闭
 * （Esc / 关闭钮 / 点图动作不受影响）。
 *
 * 挂载点：fixed 定位在含 transform/filter 祖先的组件 Shadow DOM 内会失效（定位参照
 * 被改写），打开时浮层整体 teleport 到 document.body 下的 portal host（独立 open
 * shadow 注入同一份样式，样式作用域保真），关闭/断开连接时还原回组件 shadow。
 * portal 开启期间 `::part(preview-*)` 无法从宿主穿透（跨 shadow），定制走 CSS 变量。
 *
 * 懒加载边界：已在视口内（含缓存命中）同步判定立即加载，不等观察器异步回调；
 * 环境不支持 IntersectionObserver（老浏览器/无观察器宿主）时退化为立即加载（渐进增强）；
 * SSR/水合阶段不应用 src（快照为占位态），观察器在断开连接时统一清理；
 * 加载中/待加载时宿主带 aria-busy，图片成功/失败后复位。
 *
 * 其他边界：浮层在 Shadow DOM 内随组件销毁；document keydown 监听在关闭时
 * 移除，并在断开连接时兜底清理（无孤儿浮层/监听）；图集翻页重置缩放/旋转/
 * 翻转/平移状态；断开连接时portal 拆除、遮罩还原。
 */
export class OASImage extends OASElement {
  static override get observedAttributes(): string[] {
    return [
      'src',
      'alt',
      'width',
      'height',
      'referrerpolicy',
      'preview',
      'fit',
      'placeholder',
      'fallback',
      'lazy',
      'preview-src',
      'preview-src-list',
      'preview-open',
      'infinite',
      'preview-image-action',
      'preview-mask-closable',
    ]
  }

  private loaded = false
  private failed = false
  private fallbackTried = false
  private lastSrc = ''
  /** 懒加载：是否已对当前 src 发起加载（未触发前不设置 img src） */
  private loadTriggered = false
  private observer: IntersectionObserver | null = null

  // 预览状态
  private previewOpenState = false

  /** 预览开合 property 通道：写回 `preview-open` attribute（受控语义不变，Vue/React 桥接安全） */
  private get previewOpen(): boolean {
    return this.hasAttr('preview-open')
  }

  private set previewOpen(value: boolean | string) {
    // presence 语义：静态 `<oas-image preview-open>` 经框架 property 通道写入的是空串 `''`，
    // 空串必须视为 true（`!!value` 会 removeAttribute 导致失效/水合收起）；
    // 仅 false / 'false' 关闭。
    const on = value !== false && value !== 'false' && value != null
    this.toggleAttribute('preview-open', on)
  }
  private scale = 1
  private rotation = 0
  private flipX = false
  private flipY = false
  private panX = 0
  private panY = 0
  private previousFocus: HTMLElement | null = null
  /** 预览挂载点：body 下的 portal host（打开期间存在，关闭/断开即拆除） */
  private portalHost: HTMLElement | null = null
  /** 拖拽平移状态 */
  private dragging = false
  private dragStartX = 0
  private dragStartY = 0
  /** 预览舞台上按住的指针集合（pointerId → 最新坐标）：第二指落下进入双指捏合缩放 */
  private activePointers = new Map<number, { x: number; y: number }>()
  /** 捏合基准：双指齐按时的指距/缩放/中点/平移——锚定中点下的图像点此后跟随手指 */
  private pinchBase: { dist: number; scale: number; midX: number; midY: number; panX: number; panY: number } | null =
    null
  /** 点图手势起点（单指按下坐标）：位移超过 4px 判为非点击 */
  private gestureStart: { pointerId: number; x: number; y: number } | null = null
  /** 本次手势已判为非点击（拖拽 / 捏合）：紧随的 click 只清标记不执行点图动作 */
  private gestureSuppressClick = false
  /** 图集：解析后的 URL 列表（update 时缓存） */
  private gallery: string[] = []
  private galleryIndex = 0
  /** 图集当前张加载失败 */
  private previewFailed = false
  /** 自定义工具栏模式（template[slot="toolbar"] 在场且已克隆替换默认按钮组） */
  private toolbarCustom = false

  /** 纯函数：SSR 快照与客户端渲染共用同一份模板，保证两路径结构严格一致 */
  private template(): string {
    return `
      <style>${STYLE}</style>
      <div class="previewable" part="wrapper">
        <div class="placeholder" part="placeholder" hidden></div>
        <img part="image" alt="">
        <div class="fallback" part="fallback" hidden></div>
      </div>
      <div class="preview-mask" part="preview-mask" hidden>
        <button type="button" class="nav-arrow nav-prev" part="preview-prev" hidden></button>
        <button type="button" class="nav-arrow nav-next" part="preview-next" hidden></button>
        <div class="preview-dialog" part="preview-dialog" role="dialog" aria-modal="true" aria-label="">
          <div class="preview-stage" part="preview-stage">
            <img class="preview-img" part="preview-image" alt="" draggable="false">
            <div class="preview-error" part="preview-error" hidden></div>
          </div>
          <div class="preview-counter" part="preview-counter" hidden></div>
          <div class="preview-toolbar" part="preview-toolbar">
            ${DEFAULT_TOOLBAR}
          </div>
        </div>
      </div>
    `
  }

  /** 缓存节点引用 + 绑定事件 + 注册清理（render 与水合路径共用） */
  private bind(): void {
    const img = this.shadow.querySelector<HTMLImageElement>('img')
    if (img) {
      img.addEventListener('load', () => this.handleLoad())
      img.addEventListener('error', () => this.handleError())
    }
    this.shadow.querySelector('.previewable')?.addEventListener('click', () => {
      if (this.hasAttr('preview')) this.openPreview()
    })
    // 工具栏按钮走容器委托监听：自定义模板替换/恢复默认按钮组时无需重绑
    this.shadow.querySelector('.preview-toolbar')?.addEventListener('click', (e) => {
      const part = (e.target as HTMLElement | null)?.closest('[part]')?.getAttribute('part')
      switch (part) {
        case 'preview-zoom-in':
          this.zoom(1)
          break
        case 'preview-zoom-out':
          this.zoom(-1)
          break
        case 'preview-rotate':
          this.rotate(1)
          break
        case 'preview-flip-x':
          this.flip('x')
          break
        case 'preview-flip-y':
          this.flip('y')
          break
        case 'preview-close':
          this.closePreview()
          break
      }
    })
    this.shadow.querySelector<HTMLElement>('[part="preview-prev"]')?.addEventListener('click', () => this.stepImage(-1))
    this.shadow.querySelector<HTMLElement>('[part="preview-next"]')?.addEventListener('click', () => this.stepImage(1))
    this.shadow
      .querySelector<HTMLElement>('[part="preview-close"]')
      ?.addEventListener('click', () => this.closePreview())
    const pvImg = this.shadow.querySelector<HTMLImageElement>('[part="preview-image"]')
    if (pvImg) {
      pvImg.addEventListener('load', () => this.handlePreviewLoad())
      pvImg.addEventListener('error', () => this.handlePreviewError())
    }
    const stage = this.shadow.querySelector<HTMLElement>('.preview-stage')
    if (stage) {
      // 滚轮缩放：阻断页面滚动（passive:false 才能 preventDefault）
      stage.addEventListener('wheel', this.onWheel, { passive: false })
      // 拖拽平移（放大后查看超出视口部分）
      stage.addEventListener('pointerdown', this.onPointerDown)
      stage.addEventListener('pointermove', this.onPointerMove)
      stage.addEventListener('pointerup', this.onPointerUp)
      stage.addEventListener('pointercancel', this.onPointerUp)
      // 点图动作（绑在舞台：浮层 dialog 的 stopPropagation 不影响其内部监听）
      stage.addEventListener('click', this.onStageClick)
    }
    this.shadow.querySelector('.preview-dialog')?.addEventListener('click', (e) => e.stopPropagation())
    this.shadow.querySelector('.preview-mask')?.addEventListener('click', (e) => {
      if (e.target === e.currentTarget && this.maskClosable()) this.closePreview()
    })

    // 断开连接兜底：移除 document 监听 + 断开懒加载观察器 + 拆除预览 portal
    // （预览浮层还原回组件 shadow，无孤儿浮层/监听）；预览态整体复位并移除
    // 反射的 preview-open 属性——重连后按宿主属性重新驱动开合，无残留可见遮罩
    this.onCleanup(() => {
      document.removeEventListener('keydown', this.onKey)
      this.observer?.disconnect()
      this.observer = null
      this.resetGesture()
      this.previousFocus = null
      this.destroyPortal()
      this.previewOpenState = false
      this.shadow.querySelector('.preview-mask')?.setAttribute('hidden', '')
      this.removeAttribute('preview-open')
    })
  }

  protected override render(): void {
    this.shadow.innerHTML = this.template()
    this.bind()
    this.update()
  }

  /** 真水合：校验 SSR 快照结构（主图存在）后直接接管，跳过 shadow 重建 */
  protected override hydrate(): boolean {
    if (!this.shadow.querySelector('img')) return false
    this.bind()
    return true
  }

  private handleLoad(): void {
    this.loaded = true
    this.failed = false
    this.emit('load', { src: this.currentSrc() })
    this.sync()
  }

  private handleError(): void {
    const img = this.shadow.querySelector<HTMLImageElement>('img')
    const attempted = img?.getAttribute('src') ?? this.lastSrc
    if (this.hasAttr('fallback') && !this.fallbackTried) {
      // 首次失败：切换到兜底图继续加载（重试期间不派发 oas-error）
      this.fallbackTried = true
      this.loaded = false
      this.failed = false
      img?.setAttribute('src', this.getAttr('fallback', ''))
    } else {
      // 无兜底图或兜底图也失败：显示失败占位并派发 oas-error
      this.failed = true
      this.loaded = false
      this.emit('error', { src: attempted })
    }
    this.sync()
  }

  private sync(): void {
    // aria-busy：有 src 且未出结果（含懒加载等待期）→ true；成功/失败/无 src → false
    this.setAttribute('aria-busy', String(!!this.lastSrc && !this.loaded && !this.failed))
    const img = this.shadow.querySelector<HTMLElement>('img')
    const ph = this.shadow.querySelector<HTMLElement>('[part="placeholder"]')
    const fb = this.shadow.querySelector<HTMLElement>('[part="fallback"]')
    if (!img || !ph || !fb) return
    img.hidden = this.failed || (this.hasAttr('placeholder') && !this.loaded)
    ph.hidden = !this.hasAttr('placeholder') || this.loaded || this.failed
    fb.hidden = !this.failed
  }

  /* ---------------- 懒加载 ---------------- */

  /** 断开观察器（src 变化重挂 / 开始加载 / 卸载时） */
  private disconnectObserver(): void {
    this.observer?.disconnect()
    this.observer = null
  }

  /**
   * 懒加载观察器装配：视口内立即加载；否则挂 IO 等待进入视口。
   * 环境不支持 IO（老浏览器/无观察器宿主）→ 退化为立即加载（渐进增强）。
   */
  private armLazy(): void {
    if (this.loadTriggered) return
    if (typeof IntersectionObserver === 'undefined') {
      this.startLoad()
      return
    }
    // 已在视口内（含图片缓存命中等场景）→ 立即加载，不等观察器异步回调
    if (this.isInViewport()) {
      this.startLoad()
      return
    }
    this.observer ??= new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) this.startLoad()
      }
    })
    this.observer.observe(this)
  }

  /** 懒加载触发点：进入视口 / 视口内直挂 / 环境不支持 IO */
  private startLoad(): void {
    if (this.loadTriggered) return
    this.applySrc(this.getAttr('src', ''))
  }

  /** 对 img 应用 src 并刷新状态（非懒加载路径与懒加载触发路径共用） */
  private applySrc(src: string): void {
    this.disconnectObserver()
    this.loadTriggered = true
    this.shadow.querySelector<HTMLImageElement>('img')?.setAttribute('src', src)
    this.sync()
  }

  /** 同步视口判定：布局未定/隐藏（零尺寸）视为不在视口，交给观察器等待 */
  private isInViewport(): boolean {
    if (!this.isConnected) return false
    const rect = this.getBoundingClientRect()
    if (rect.width === 0 && rect.height === 0) return false
    const vw = window.innerWidth || 0
    const vh = window.innerHeight || 0
    return rect.top < vh && rect.bottom > 0 && rect.left < vw && rect.right > 0
  }

  /* ---------------- 插槽（template 克隆先例） ---------------- */

  /**
   * 占位/失败内容同步：template[slot] 克隆优先，其次任意 [slot] 元素克隆，
   * 皆无则回落 locale 文案。克隆而非移动：原节点保留在 light DOM。
   */
  private syncSlotContent(container: HTMLElement | null, slot: 'placeholder' | 'error'): void {
    if (!container) return
    // 字面量选择器：API 扫描以 `template[slot="..."]` 字面量为插槽发现通道（动态插值不可静态解析）
    const tpl =
      slot === 'placeholder'
        ? this.querySelector('template[slot="placeholder"]')
        : this.querySelector('template[slot="error"]')
    const el = this.querySelector(`:scope > [slot="${slot}"]:not(template)`)
    if (tpl instanceof HTMLTemplateElement) {
      container.replaceChildren(cloneSlotContent(tpl))
    } else if (el) {
      container.replaceChildren(el.cloneNode(true))
    } else {
      container.textContent = this.t(slot === 'placeholder' ? 'image.loading' : 'image.loadFailed')
    }
  }

  /* ---------------- 预览浮层：挂载点（portal） ---------------- */

  /** 预览浮层所在文档：portal 开启期间为 portal shadow，否则为组件 shadow */
  private previewRoot(): Document | ShadowRoot {
    return this.portalHost?.shadowRoot ?? this.shadow
  }

  private pquery<T extends Element = Element>(sel: string): T | null {
    return this.previewRoot().querySelector<T>(sel)
  }

  private maskEl(): HTMLElement | null {
    return this.pquery<HTMLElement>('.preview-mask')
  }

  /**
   * 预览浮层挂载点：fixed 定位在含 transform/filter 祖先的元素内会失效
   * （定位参照被改写为最近的有变换祖先）。打开时把遮罩移入 document.body 下的
   * portal host（div + 独立 open shadow，注入同一份 STYLE 保证样式作用域保真），
   * 关闭/断开连接时移回组件 shadow。事件监听绑在遮罩子元素上，随节点移动保留。
   */
  private ensurePortal(): void {
    const mask = this.maskEl()
    if (!mask || !this.isConnected) return
    if (this.portalHost?.shadowRoot?.contains(mask)) return
    const host = document.createElement('div')
    host.setAttribute('data-oas-image-preview-portal', '')
    host.style.cssText =
      'position: fixed; inset: 0; pointer-events: none; z-index: calc(var(--oas-z-index-base, 0) + var(--oas-z-modal, 1050));'
    const root = host.attachShadow({ mode: 'open' })
    root.innerHTML = `<style>${STYLE}</style>`
    root.appendChild(mask)
    document.body.appendChild(host)
    this.portalHost = host
  }

  /** 拆除 portal：遮罩还原回组件 shadow（遮罩为模板末节点，append 即原位） */
  private destroyPortal(): void {
    if (!this.portalHost) return
    const mask = this.maskEl()
    if (mask) this.shadow.appendChild(mask)
    this.portalHost.remove()
    this.portalHost = null
  }

  /* ---------------- 预览浮层：图集 ---------------- */

  /** 解析 preview-src-list（JSON URL 数组）；非法 JSON/非数组/空数组一律视为无图集 */
  private parseGallery(): string[] {
    const raw = this.getAttr('preview-src-list', '').trim()
    if (!raw) return []
    try {
      const parsed: unknown = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        return parsed.filter((s): s is string => typeof s === 'string' && s !== '')
      }
    } catch {
      // 非法 JSON：按无图集处理（回落单图预览）
    }
    return []
  }

  /** 当前预览地址：图集取当前张；单图 preview-src 优先，缺省回落主图 src */
  private currentPreviewSrc(): string {
    if (this.gallery.length > 0) return this.gallery[this.galleryIndex] ?? ''
    return this.getAttr('preview-src', '') || this.currentSrc()
  }

  /** 图集翻页（dir=±1）：infinite 首尾循环，否则到边界停住；翻页重置变换状态 */
  private stepImage(dir: 1 | -1): void {
    const total = this.gallery.length
    if (total < 2) return
    let i = this.galleryIndex + dir
    if (this.hasAttr('infinite')) i = (i + total) % total
    else i = clamp(i, 0, total - 1)
    if (i === this.galleryIndex) return
    this.showImage(i)
  }

  /** 展示图集第 i 张：重置变换/失败态，刷新页码/下载地址/失败占位 */
  private showImage(i: number): void {
    this.galleryIndex = i
    this.resetTransform()
    this.previewFailed = false
    const img = this.pquery<HTMLImageElement>('[part="preview-image"]')
    if (img) {
      img.setAttribute('src', this.currentPreviewSrc())
      img.setAttribute('alt', this.getAttr('alt', this.t('image.defaultAlt')))
    }
    this.syncPreviewChrome()
    this.syncPreviewError()
    // 翻页通知（含跳转）：供 oas-image-group 等容器接管索引/派发 oas-change
    this.emit('preview-nav', { index: i, src: this.currentPreviewSrc() })
  }

  /**
   * 图集跳转到第 index 张（预览打开时生效；未打开/无图集不做事，越界收敛）。
   * 供容器组件（oas-image-group）受控 `current` 属性驱动跳图。
   */
  previewGoTo(index: number): void {
    if (!this.previewOpenState || this.gallery.length === 0) return
    const i = clamp(Math.trunc(index), 0, this.gallery.length - 1)
    if (i === this.galleryIndex) return
    this.showImage(i)
  }

  private handlePreviewLoad(): void {
    if (!this.previewFailed) return
    this.previewFailed = false
    this.syncPreviewError()
  }

  private handlePreviewError(): void {
    if (this.previewFailed) return
    this.previewFailed = true
    this.syncPreviewError()
  }

  /** 失败占位显隐 + 内容（复用 error 插槽，缺省 locale 文案） */
  private syncPreviewError(): void {
    const img = this.pquery<HTMLElement>('[part="preview-image"]')
    if (img) img.hidden = this.previewFailed
    const box = this.pquery<HTMLElement>('.preview-error')
    if (!box) return
    box.hidden = !this.previewFailed
    if (this.previewFailed) this.syncSlotContent(box, 'error')
  }

  /* ---------------- 预览浮层：开合 ---------------- */

  private currentSrc(): string {
    return this.shadow.querySelector<HTMLImageElement>('img')?.getAttribute('src') ?? ''
  }

  /** 打开预览：图集模式可指定起始索引（缺省取主图 src 在列表中的位置，未命中从 0 开始） */
  openPreview(index?: number): void {
    if (!this.maskEl() || this.previewOpenState) return
    if (this.gallery.length > 0) {
      let i = typeof index === 'number' ? index : this.gallery.indexOf(this.currentSrc())
      if (i < 0) i = 0
      this.galleryIndex = clamp(i, 0, this.gallery.length - 1)
    } else if (!this.currentPreviewSrc()) {
      // 懒加载等待期（img 无 src）/异常空 src 时不打开空预览
      return
    }
    this.setOpen(true)
  }

  closePreview(): void {
    this.setOpen(false)
  }

  /**
   * 开合状态机：内部态为准，`preview-open` 属性双向反射——内部开合写回属性，
   * 属性变化（update 内发现不一致）驱动开合。opts.fromAttr 区分属性驱动
   * （不派发 oas-preview-change，外部已知情）。
   */
  private setOpen(open: boolean, opts: { fromAttr?: boolean } = {}): void {
    if (open === this.previewOpenState) return
    this.previewOpenState = open
    if (this.hasAttr('preview-open') !== open) {
      if (open) this.setAttribute('preview-open', '')
      else this.removeAttribute('preview-open')
    }
    if (open) {
      this.resetGesture()
      this.resetTransform()
      this.previewFailed = false
      const src = this.currentPreviewSrc()
      const img = this.pquery<HTMLImageElement>('[part="preview-image"]')
      if (img) {
        img.setAttribute('src', src)
        img.setAttribute('alt', this.getAttr('alt', this.t('image.defaultAlt')))
      }
      this.syncPreviewChrome()
      this.syncPreviewError()
      this.maskEl()?.removeAttribute('hidden')
      // teleport 到 body：规避 transform/filter 祖先导致 fixed 失效
      this.ensurePortal()
      this.previousFocus = document.activeElement as HTMLElement | null
      // 聚焦关闭按钮；自定义工具栏无关闭按钮时回落到首个可聚焦工具
      ;(this.pquery<HTMLElement>('[part="preview-close"]') ?? this.firstToolbarFocusable())?.focus()
      document.addEventListener('keydown', this.onKey)
      this.emit('preview', { src })
      // 自定义工具栏：打开时再次派发命令通道（宿主重复绑定幂等）
      this.emitToolbarRender()
    } else {
      this.resetGesture()
      this.maskEl()?.setAttribute('hidden', '')
      this.destroyPortal()
      document.removeEventListener('keydown', this.onKey)
      this.previousFocus?.focus()
      this.previousFocus = null
    }
    if (!opts.fromAttr) this.emit('preview-change', { open })
  }

  /** Esc 关闭 + ←→ 图集翻页（RTL 镜像）+ Tab 焦点陷阱（不逃逸出浮层） */
  private onKey = (e: KeyboardEvent): void => {
    // RTL 镜像：图集视觉序随书写方向反转，下一张/上一张键随之换向
    const nextKey = isRtl(this) ? 'ArrowLeft' : 'ArrowRight'
    const prevKey = isRtl(this) ? 'ArrowRight' : 'ArrowLeft'
    if (e.key === 'Escape') {
      e.preventDefault()
      this.closePreview()
    } else if (e.key === nextKey) {
      if (this.gallery.length > 1) {
        e.preventDefault()
        this.stepImage(1)
      }
    } else if (e.key === prevKey) {
      if (this.gallery.length > 1) {
        e.preventDefault()
        this.stepImage(-1)
      }
    } else if (e.key === 'Tab') {
      this.trapFocus(e)
    }
  }

  private trapFocus(e: KeyboardEvent): void {
    const mask = this.maskEl()
    if (!mask) return
    const focusables = [
      ...mask.querySelectorAll<HTMLElement>(
        '.tool, .nav-arrow, .preview-toolbar button, .preview-toolbar a, .preview-toolbar [tabindex]',
      ),
    ].filter(
      (el) =>
        !el.hasAttribute('hidden') &&
        !(el instanceof HTMLButtonElement && el.disabled) &&
        el.getAttribute('tabindex') !== '-1',
    )
    if (focusables.length === 0) return
    const first = focusables[0]!
    const last = focusables[focusables.length - 1]!
    // 浏览器对 shadow 内聚焦在 document 层重定向到 host（happy-dom 亦然），
    // 真实焦点须从预览 shadow 的 activeElement 读取，否则首尾环绕比较永不命中、Tab 逃逸出浮层
    const root = this.previewRoot()
    // happy-dom 的 shadow activeElement 在无聚焦元素时可能抛异常，防护回落
    let shadowActive: Element | null = null
    try {
      shadowActive = root.activeElement
    } catch {
      shadowActive = null
    }
    const active = (shadowActive ?? document.activeElement) as HTMLElement | null
    const inside = active != null && (active === this || active === this.portalHost || mask.contains(active))
    if (e.shiftKey) {
      if (active === first || !inside) {
        e.preventDefault()
        last.focus()
      }
    } else {
      if (active === last || !inside) {
        e.preventDefault()
        first.focus()
      }
    }
  }

  /* ---------------- 预览浮层：变换状态机（缩放/旋转/翻转/平移） ---------------- */

  private resetTransform(): void {
    this.scale = 1
    this.rotation = 0
    this.flipX = false
    this.flipY = false
    this.panX = 0
    this.panY = 0
    this.applyTransform()
  }

  /** 清空预览手势状态（关闭 / 断开连接 / 重开时复位，无残留标记） */
  private resetGesture(): void {
    this.dragging = false
    this.activePointers.clear()
    this.pinchBase = null
    this.gestureStart = null
    this.gestureSuppressClick = false
  }

  /** 点图动作配置：非法值归一 'none'（默认，向后兼容）；避开属性 camelCase 同名，防框架 property 写入遮蔽 */
  private resolvePreviewImageAction(): 'none' | 'close' | 'zoom-or-close' | 'zoom' {
    const raw = this.getAttr('preview-image-action', '').trim().toLowerCase()
    if (raw === 'close' || raw === 'zoom-or-close' || raw === 'zoom') return raw
    return 'none'
  }

  /** 遮罩点击是否可关闭预览：默认 true，仅显式 'false' 关闭该入口 */
  private maskClosable(): boolean {
    return this.getAttr('preview-mask-closable', 'true').trim().toLowerCase() !== 'false'
  }

  /** 缩放参数：步进/上下限走 CSS 变量（--oas-image-zoom-*），缺省用默认值 */
  private zoomConfig(): { step: number; min: number; max: number } {
    const read = (name: string, fb: number): number => {
      let raw = ''
      try {
        raw = getComputedStyle(this).getPropertyValue(name)
      } catch {
        raw = ''
      }
      const v = parseFloat(raw)
      return Number.isFinite(v) && v > 0 ? v : fb
    }
    return {
      step: read('--oas-image-zoom-step', ZOOM_DEFAULTS.step),
      min: read('--oas-image-zoom-min', ZOOM_DEFAULTS.min),
      max: read('--oas-image-zoom-max', ZOOM_DEFAULTS.max),
    }
  }

  private zoom(dir: number): void {
    const { step, min, max } = this.zoomConfig()
    const next = round2(clamp(this.scale + dir * step, min, max))
    if (next === this.scale) return
    // 缩放中心锚定：平移量按比例跟随，视野保持稳定
    const ratio = next / this.scale
    this.panX = round2(this.panX * ratio)
    this.panY = round2(this.panY * ratio)
    this.scale = next
    this.applyTransform()
  }

  /**
   * 以点击点为锚放大一档（步进/上限同滚轮）：点击处相对舞台中心的偏移 d，
   * 缩放倍率 k = next / scale，平移量按 `pan' = d - k * (d - pan)` 调整，
   * 使点击点下的图像点在放大前后保持视觉锚定；随后按拖拽边界 clamp。
   */
  private zoomAtPoint(clientX: number, clientY: number, dir: number = 1): void {
    const { step, min, max } = this.zoomConfig()
    const next = round2(clamp(this.scale + dir * step, min, max))
    if (next === this.scale) return
    const stage = this.pquery<HTMLElement>('.preview-stage')
    const sRect = stage?.getBoundingClientRect()
    const hasStage = !!sRect && sRect.width > 0 && sRect.height > 0
    const k = next / this.scale
    const dx = hasStage ? clientX - (sRect!.left + sRect!.width / 2) : 0
    const dy = hasStage ? clientY - (sRect!.top + sRect!.height / 2) : 0
    this.panX = round2(dx - k * (dx - this.panX))
    this.panY = round2(dy - k * (dy - this.panY))
    this.scale = next
    this.applyTransform()
    const [cx, cy] = this.clampPan(this.panX, this.panY)
    if (cx !== this.panX || cy !== this.panY) {
      this.panX = cx
      this.panY = cy
      this.applyTransform()
    }
  }

  /** 点图动作分发：手势守卫拦截拖拽/捏合松手；按 preview-image-action 执行 */
  private onStageClick = (e: MouseEvent): void => {
    if (!this.previewOpenState) return
    const suppress = this.gestureSuppressClick
    this.gestureSuppressClick = false
    this.gestureStart = null
    if (suppress) return
    const action = this.resolvePreviewImageAction()
    if (action === 'none') return
    if (action === 'close') {
      this.closePreview()
      return
    }
    const { max } = this.zoomConfig()
    const atMax = this.scale >= max - 0.001
    if (action === 'zoom-or-close') {
      if (atMax) this.closePreview()
      else this.zoomAtPoint(e.clientX, e.clientY, 1)
      return
    }
    // action === 'zoom'：未达 max 放大一档；已达 max 还原 1×（不关闭）
    if (atMax) {
      this.scale = 1
      this.panX = 0
      this.panY = 0
      this.applyTransform()
    } else {
      this.zoomAtPoint(e.clientX, e.clientY, 1)
    }
  }

  /** 光标同步：按点图动作与当前倍率设置 data-cursor（拖动中 grabbing 由样式层优先） */
  private syncPreviewCursor(): void {
    const stage = this.pquery<HTMLElement>('.preview-stage')
    if (!stage) return
    const action = this.resolvePreviewImageAction()
    let cursor = ''
    if (action === 'close') {
      cursor = 'zoom-out'
    } else if (action === 'zoom' || action === 'zoom-or-close') {
      // 未达 max 光标 zoom-in；达 max 后下一次点击是缩小方向（zoom-or-close 关闭 / zoom 还原 1×），切 zoom-out
      const { max } = this.zoomConfig()
      cursor = this.scale >= max - 0.001 ? 'zoom-out' : 'zoom-in'
    }
    if (cursor) stage.setAttribute('data-cursor', cursor)
    else stage.removeAttribute('data-cursor')
  }

  private rotate(dir: 1 | -1 = 1): void {
    this.rotation = (this.rotation + dir * 90 + 360) % 360
    this.applyTransform()
  }

  private flip(axis: 'x' | 'y'): void {
    if (axis === 'x') this.flipX = !this.flipX
    else this.flipY = !this.flipY
    this.applyTransform()
  }

  /** transform 状态机串接：translate → rotate → scale（翻转并入 scale 的轴向符号） */
  private applyTransform(): void {
    const img = this.pquery<HTMLElement>('[part="preview-image"]')
    if (!img) return
    const r = round2(this.scale)
    const sx = round2(this.scale * (this.flipX ? -1 : 1))
    const sy = round2(this.scale * (this.flipY ? -1 : 1))
    const scalePart = this.flipX || this.flipY ? `scale(${sx}, ${sy})` : `scale(${r})`
    img.style.transform = `translate(${this.panX}px, ${this.panY}px) rotate(${this.rotation}deg) ${scalePart}`
    const stage = this.pquery<HTMLElement>('.preview-stage')
    stage?.classList.toggle('zoomed', this.scale > 1)
    stage?.classList.toggle('dragging', this.dragging)
    this.syncPreviewCursor()
  }

  /** 拖拽平移边界 clamp：图片未超出舞台的方向不回拉（零尺寸布局未定时不 clamp） */
  private clampPan(x: number, y: number): [number, number] {
    const stage = this.pquery<HTMLElement>('.preview-stage')
    const img = this.pquery<HTMLElement>('[part="preview-image"]')
    if (!stage || !img) return [x, y]
    const sRect = stage.getBoundingClientRect()
    const iRect = img.getBoundingClientRect()
    if (!sRect.width || !sRect.height || !iRect.width || !iRect.height) return [x, y]
    const limitX = Math.max(0, (iRect.width - sRect.width) / 2)
    const limitY = Math.max(0, (iRect.height - sRect.height) / 2)
    return [clamp(x, -limitX, limitX), clamp(y, -limitY, limitY)]
  }

  /** 滚轮缩放：阻断页面滚动（passive:false），向上放大、向下缩小 */
  private onWheel = (e: WheelEvent): void => {
    if (!this.previewOpenState) return
    e.preventDefault()
    this.zoom(e.deltaY < 0 ? 1 : -1)
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (!this.previewOpenState || e.button !== 0) return
    if (this.activePointers.size === 0) {
      // 新手势开始：记录单指起点并复位非点击标记
      this.gestureSuppressClick = false
      this.gestureStart = { pointerId: e.pointerId, x: e.clientX, y: e.clientY }
    }
    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (this.activePointers.size >= 2) {
      // 第二指落下：进入双指捏合缩放，取消单指拖拽态（单指平移与捏合互斥）
      this.gestureSuppressClick = true
      const [mx, my] = this.pinchMidpoint()
      this.pinchBase = {
        dist: this.pinchDistance(),
        scale: this.scale,
        midX: mx,
        midY: my,
        panX: this.panX,
        panY: this.panY,
      }
      this.dragging = false
    } else {
      this.dragging = true
      this.dragStartX = e.clientX - this.panX
      this.dragStartY = e.clientY - this.panY
    }
    const stage = this.pquery<HTMLElement>('.preview-stage')
    try {
      stage?.setPointerCapture?.(e.pointerId)
    } catch {
      // 环境不支持指针捕获：拖拽仍跟随 move 事件，仅可能移出舞台中断
    }
    this.applyTransform()
  }

  private onPointerMove = (e: PointerEvent): void => {
    const tracked = this.activePointers.get(e.pointerId)
    if (tracked) {
      tracked.x = e.clientX
      tracked.y = e.clientY
    }
    if (this.pinchBase || this.activePointers.size >= 2) {
      this.gestureSuppressClick = true
      if (this.pinchBase && this.activePointers.size >= 2) {
        this.applyPinch()
        return
      }
    } else if (this.gestureStart && !this.gestureSuppressClick && e.pointerId === this.gestureStart.pointerId) {
      if (Math.hypot(e.clientX - this.gestureStart.x, e.clientY - this.gestureStart.y) > 4) {
        this.gestureSuppressClick = true
      }
    }
    if (!this.dragging) return
    const [x, y] = this.clampPan(e.clientX - this.dragStartX, e.clientY - this.dragStartY)
    this.panX = round2(x)
    this.panY = round2(y)
    this.applyTransform()
  }

  private onPointerUp = (e: PointerEvent): void => {
    this.activePointers.delete(e.pointerId)
    if (this.activePointers.size < 2) this.pinchBase = null
    if (!this.dragging) return
    this.dragging = false
    this.applyTransform()
  }

  /** 当前双指距离（取按下的前两指；不足两指返回 0） */
  private pinchDistance(): number {
    const [a, b] = [...this.activePointers.values()]
    if (!a || !b) return 0
    return Math.hypot(a.x - b.x, a.y - b.y)
  }

  /** 当前双指中点（锚定缩放中心；不足两指返回原点） */
  private pinchMidpoint(): [number, number] {
    const [a, b] = [...this.activePointers.values()]
    if (!a || !b) return [0, 0]
    return [(a.x + b.x) / 2, (a.y + b.y) / 2]
  }

  /** 双指捏合缩放：指距比例驱动缩放（相对双指齐按时的基准），锚定按下瞬间双指中点下的
      图像点——该点此后跟随中点移动（中点移动自带平移），缩放围绕该点进行；
      公式无状态（只依赖基准与当前帧），两指的 move 事件分别触发结果一致；上下限同滚轮配置 */
  private applyPinch(): void {
    if (!this.pinchBase || this.pinchBase.dist < 1) return
    const dist = this.pinchDistance()
    if (dist < 1) return
    const { min, max } = this.zoomConfig()
    const k = dist / this.pinchBase.dist
    const next = round2(clamp(this.pinchBase.scale * k, min, max))
    // pan = d - k*(d_base - pan_base)，d = 中点 - 舞台中心；舞台零尺寸布局未定时 d 退化为 0（锚舞台中心）
    const stage = this.pquery<HTMLElement>('.preview-stage')
    const sRect = stage?.getBoundingClientRect()
    const hasStage = !!sRect && sRect.width > 0 && sRect.height > 0
    const [mx, my] = this.pinchMidpoint()
    const baseDx = hasStage ? this.pinchBase.midX - (sRect!.left + sRect!.width / 2) : 0
    const baseDy = hasStage ? this.pinchBase.midY - (sRect!.top + sRect!.height / 2) : 0
    const dx = hasStage ? mx - (sRect!.left + sRect!.width / 2) : 0
    const dy = hasStage ? my - (sRect!.top + sRect!.height / 2) : 0
    const nextX = round2(dx - k * (baseDx - this.pinchBase.panX))
    const nextY = round2(dy - k * (baseDy - this.pinchBase.panY))
    // 缩放与平移都无变化才跳过（双指纯平移：指距不变但中点移动，同样要跟随）
    if (next === this.scale && nextX === this.panX && nextY === this.panY) return
    const [cx, cy] = this.clampPan(nextX, nextY)
    this.panX = cx
    this.panY = cy
    this.scale = next
    this.applyTransform()
  }

  /* ---------------- 预览浮层：自定义工具栏（slot=toolbar + oas-toolbar-render） ---------------- */

  /**
   * 自定义工具栏同步：template[slot="toolbar"]（或任意 `[slot="toolbar"]` 元素）在场时
   * 克隆进工具栏区并替换默认按钮组；模板缺席时恢复默认按钮组（零变化向后兼容）。
   * 克隆而非移动：原节点保留在 light DOM。状态翻转才重建，避免重复克隆丢宿主绑定。
   */
  private syncToolbar(): void {
    const bar = this.pquery<HTMLElement>('[part="preview-toolbar"]')
    if (!bar) return
    // 字面量选择器：API 扫描以 `template[slot="..."]` 字面量为插槽发现通道（动态插值不可静态解析）
    const tpl = this.querySelector('template[slot="toolbar"]')
    const el = this.querySelector(':scope > [slot="toolbar"]:not(template)')
    if (tpl instanceof HTMLTemplateElement || el) {
      if (this.toolbarCustom) return
      this.toolbarCustom = true
      bar.classList.add('custom')
      // template 克隆插槽内容（克隆 template 外壳会得到惰性节点；CSR 直插形态下 content 为空，
      // 双形态克隆兜底）；普通元素整节点克隆
      bar.replaceChildren(tpl instanceof HTMLTemplateElement ? cloneSlotContent(tpl) : el!.cloneNode(true))
      this.emitToolbarRender()
    } else if (this.toolbarCustom) {
      this.toolbarCustom = false
      bar.classList.remove('custom')
      bar.innerHTML = DEFAULT_TOOLBAR
    }
  }

  /**
   * 派发 oas-toolbar-render（detail `{ element, actions }`）：
   * element 为克隆后的工具栏容器（宿主在此绑定按钮事件）；actions 为查看器命令集合，
   * 单图模式 prev/next 为 no-op。挂载（首次克隆）与每次打开预览均派发，宿主重复绑定幂等。
   */
  private emitToolbarRender(): void {
    const bar = this.pquery<HTMLElement>('[part="preview-toolbar"]')
    if (!bar || !this.toolbarCustom) return
    this.emit('toolbar-render', { element: bar, actions: this.toolbarActions() })
  }

  /** 查看器命令集合：自定义工具栏按钮经 oas-toolbar-render detail.actions 调用 */
  private toolbarActions(): Record<string, () => void> {
    return {
      zoomIn: () => this.zoom(1),
      zoomOut: () => this.zoom(-1),
      rotateLeft: () => this.rotate(-1),
      rotateRight: () => this.rotate(1),
      flipX: () => this.flip('x'),
      flipY: () => this.flip('y'),
      download: () => this.downloadImage(),
      close: () => this.closePreview(),
      prev: () => this.stepImage(-1),
      next: () => this.stepImage(1),
    }
  }

  /** 命令通道下载：临时锚节点触发浏览器下载（等价默认工具栏下载链接） */
  private downloadImage(): void {
    const src = safeUrl(this.currentPreviewSrc())
    if (!src) return
    const a = document.createElement('a')
    a.setAttribute('href', src)
    a.setAttribute('download', '')
    document.body.appendChild(a)
    a.click()
    a.remove()
  }

  /** 自定义工具栏首个可聚焦元素（无关闭按钮时打开聚焦回落点） */
  private firstToolbarFocusable(): HTMLElement | null {
    const bar = this.pquery<HTMLElement>('[part="preview-toolbar"]')
    if (!bar) return null
    return (
      [...bar.querySelectorAll<HTMLElement>('button, a, [tabindex]')].find(
        (el) => !(el instanceof HTMLButtonElement && el.disabled) && el.getAttribute('tabindex') !== '-1',
      ) ?? null
    )
  }

  /* ---------------- 预览浮层：chrome 同步 ---------------- */

  /** 浮层文案/页码/翻页按钮/下载地址同步（locale 感知，update 与翻页共用） */
  private syncPreviewChrome(): void {
    // 自定义工具栏状态翻转（先于默认按钮文案同步，恢复默认后标签立即补齐）
    this.syncToolbar()
    const root = this.previewRoot()
    const dialog = root.querySelector<HTMLElement>('[part="preview-dialog"]')
    if (dialog) dialog.setAttribute('aria-label', this.t('image.preview.alt'))
    const labels: Record<string, string> = {
      'preview-zoom-in': this.t('image.preview.zoomIn'),
      'preview-zoom-out': this.t('image.preview.zoomOut'),
      'preview-rotate': this.t('image.preview.rotate'),
      'preview-flip-x': this.t('image.preview.flipX'),
      'preview-flip-y': this.t('image.preview.flipY'),
      'preview-download': this.t('image.preview.download'),
      'preview-close': this.t('image.preview.close'),
    }
    for (const [part, label] of Object.entries(labels)) {
      const el = root.querySelector<HTMLElement>(`[part="${part}"]`)
      if (el) {
        el.setAttribute('aria-label', label)
        el.textContent = label
      }
    }
    const navLabels: Record<string, string> = {
      'preview-prev': this.t('image.preview.prev'),
      'preview-next': this.t('image.preview.next'),
    }
    for (const [part, label] of Object.entries(navLabels)) {
      root.querySelector<HTMLElement>(`[part="${part}"]`)?.setAttribute('aria-label', label)
    }
    const total = this.gallery.length
    const counter = root.querySelector<HTMLElement>('[part="preview-counter"]')
    if (counter) {
      counter.hidden = total === 0
      if (total > 0) {
        const index = this.galleryIndex + 1
        counter.textContent = `${index}/${total}`
        counter.setAttribute('aria-label', this.t('image.preview.progress', { index, total }))
      }
    }
    const infinite = this.hasAttr('infinite')
    const prev = root.querySelector<HTMLButtonElement>('[part="preview-prev"]')
    const next = root.querySelector<HTMLButtonElement>('[part="preview-next"]')
    if (prev) {
      prev.hidden = total < 2
      prev.disabled = !infinite && this.galleryIndex <= 0
    }
    if (next) {
      next.hidden = total < 2
      next.disabled = !infinite && this.galleryIndex >= total - 1
    }
    const link = root.querySelector<HTMLAnchorElement>('[part="preview-download"]')
    if (link) {
      const href = safeUrl(this.currentPreviewSrc())
      if (href) link.setAttribute('href', href)
      else link.removeAttribute('href')
    }
  }

  protected override update(): void {
    const img = this.shadow.querySelector<HTMLImageElement>('img')
    if (!img) return
    const src = this.getAttr('src', '')
    const lazy = this.hasAttr('lazy')

    if (src !== this.lastSrc) {
      this.lastSrc = src
      this.loaded = false
      this.failed = false
      this.fallbackTried = false
      this.loadTriggered = false
      this.disconnectObserver()
    }

    if (src) {
      if (lazy && !this.loadTriggered) {
        // 懒加载等待期：暂不设置 src（避免提前发请求），进入视口才加载
        img.removeAttribute('src')
        this.armLazy()
      } else if (!this.loadTriggered) {
        // 非懒加载（或环境不支持 IO）：立即开始加载
        this.applySrc(src)
      }
    } else {
      // 无 src：清空图片（懒加载不挂观察器，避免无谓开销）
      img.removeAttribute('src')
      this.loadTriggered = false
    }

    img.setAttribute('alt', this.getAttr('alt', this.t('image.defaultAlt')))
    // 占位/失败内容：template[slot]/[slot] 元素克隆优先，缺省回落 locale 文案
    this.syncSlotContent(this.shadow.querySelector('[part="placeholder"]'), 'placeholder')
    this.syncSlotContent(this.shadow.querySelector('[part="fallback"]'), 'error')
    const fit = this.getAttr('fit', '')
    if (fit) img.style.objectFit = fit
    // 显式尺寸：数字视为 px，其余原样透传（任意 CSS 尺寸串如 50%/12vw）；空值清除恢复 auto 布局
    const applyImgSize = (raw: string, prop: 'width' | 'height'): void => {
      const v = raw.trim()
      if (!v) {
        img.style.removeProperty(prop)
        return
      }
      const n = Number(v)
      img.style.setProperty(prop, Number.isFinite(n) ? `${n}px` : v)
    }
    applyImgSize(this.getAttr('width', ''), 'width')
    applyImgSize(this.getAttr('height', ''), 'height')
    // referrerpolicy 透传内层 img（隐私策略；空值移除回落浏览器默认）
    const referrer = this.getAttr('referrerpolicy', '').trim()
    if (referrer) img.setAttribute('referrerpolicy', referrer)
    else img.removeAttribute('referrerpolicy')
    this.sync()

    // 图集列表缓存（翻页/键盘/事件处理共用）；列表变短时收敛当前索引
    this.gallery = this.parseGallery()
    if (this.gallery.length > 0 && this.galleryIndex >= this.gallery.length) {
      this.galleryIndex = this.gallery.length - 1
    }

    // 受控：preview-open 属性在场时驱动开合（内部态变化已反射回属性，双向一致）
    const attrOpen = this.hasAttr('preview-open')
    if (attrOpen !== this.previewOpenState) this.setOpen(attrOpen, { fromAttr: true })
    // 自愈：打开态但 portal 缺失（如断开期间被属性打开，ensurePortal 当时放弃）→ 补挂
    if (this.previewOpenState && !this.portalHost && this.isConnected) this.ensurePortal()

    // 预览浮层 chrome（locale 感知）
    this.syncPreviewChrome()
    this.syncPreviewError()
    this.syncPreviewCursor()
  }
}
