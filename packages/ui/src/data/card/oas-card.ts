import { OASElement } from '@oas-ui/core/oas-element'
import { devWarn } from '../../shared/dev-warn.js'
import { safeUrl } from '../../shared/safe-url.js'

const STYLE = `
:host {
  display: block;
  font-family: inherit;
  background: var(--oas-color-bg);
  border: 1px solid var(--oas-color-border);
  border-radius: var(--oas-radius-lg);
  color: var(--oas-color-text-primary);
}
:host([hidden]) {
  display: none;
}
/* 无边框形态：variant="borderless" 时去掉容器描边（默认 outlined 保持上边框） */
:host([variant="borderless"]) {
  border: none;
}
/* 语义状态变体（type）：语义色 6% 混底 + 语义色描边——与选中态的 6% 混底惯例同一口径，
   全走语义 token（dark/high-contrast 随主题档自动换值）。纯 CSS 消费（:host([type="..."])）：
   零 JS、SSR 快照安全；非法值不命中任何规则 → 自然按缺席处理（不告警，与 card 宽松口径一致）。
   文字色不随语义改（语义不由颜色单独承载，宿主需配合标题/图标文案表达）。
   位置在选中态规则之前，且 :host([selectable][selected]) 特异性更高 → 选中（交互态）优先。 */
:host([type="success"]) {
  background: color-mix(in srgb, var(--oas-color-success) 6%, var(--oas-color-bg));
  border-color: var(--oas-color-success);
}
:host([type="warning"]) {
  background: color-mix(in srgb, var(--oas-color-warning) 6%, var(--oas-color-bg));
  border-color: var(--oas-color-warning);
}
:host([type="danger"]) {
  background: color-mix(in srgb, var(--oas-color-danger) 6%, var(--oas-color-bg));
  border-color: var(--oas-color-danger);
}
/* info 无本色 token（主题里 --oas-color-info-text 即 info 的本色锚），故取 -text 档 */
:host([type="info"]) {
  background: color-mix(in srgb, var(--oas-color-info-text) 6%, var(--oas-color-bg));
  border-color: var(--oas-color-info-text);
}
/* 语义卡副文案取次级文字安全档：6% 语义混底属“弱化背景”，普通 secondary 落在该底上
   对比仅 4.4:1（< AA 4.5）——-secondary-strong 正是为弱化底预留的次级文字安全档。
   标题与正文不受影响（继承宿主文字色，语义不由颜色单独承载） */
:host([type="success"]) .description,
:host([type="warning"]) .description,
:host([type="danger"]) .description,
:host([type="info"]) .description {
  color: var(--oas-color-text-secondary-strong);
}
/* 链接卡：内部锚点做整卡包装，透明化锚点自身样式；有 href 时才呈现手型。
   容器型挂在「最外层 wrapper」（卡片自身即内容，内容节点不做容器）：
   .card-link 是 block（宽度由宿主给定），普通流满宽下 container-type 不塌缩内容；
   但 inline-size containment 使子树固有宽度贡献为 0——宿主处于 shrink-to-fit 上下文
   （flex item / inline-block 包裹，如 oas-badge 内嵌）且无显式宽度时会坍缩为边框宽，
   此类场景宿主必须显式给宽（如 style="width: 160px"）；
   带名查询防止被外层更近的匿名容器误命中。 */
.card-link {
  display: block;
  color: inherit;
  text-decoration: none;
  border-radius: inherit;
  container-type: inline-size;
  container-name: oas-card;
}
.card-link[href] {
  cursor: pointer;
}
.card-link:focus {
  outline: none;
}
/* href 卡焦点落在内部锚点上（host 不再可聚焦，焦点环跟随锚点） */
.card-link:focus-visible .card {
  box-shadow: var(--oas-focus-ring);
}
/* shadow-hover：悬停阴影 + 提升，过渡由 --oas-transition-base 控制（hoverable 布尔映射到这一态） */
.card.shadow-hover {
  transition:
    box-shadow var(--oas-transition-base) var(--oas-ease-out),
    transform var(--oas-transition-base) var(--oas-ease-out);
  cursor: pointer;
}
.card.shadow-hover:hover {
  box-shadow: var(--oas-shadow-md);
  transform: translateY(-2px);
}
/* shadow-always：常显阴影（比悬浮略浅，无位移） */
.card.shadow-always {
  box-shadow: var(--oas-shadow-sm);
}
/* clickable：整卡可点，指针 + focus-visible 焦点环（放在 hover 之后，聚焦时优先级更高） */
:host([clickable]) .card {
  cursor: pointer;
}
:host([clickable]:focus-visible) .card {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
/* 紧凑尺寸：size="small" 收紧内边距、标题小一号（medium 为默认档位，无需覆盖规则） */
:host([size="small"]) .header,
:host([size="sm"]) .header {
  padding: var(--oas-space-3) var(--oas-space-4);
}
:host([size="small"]) .title,
:host([size="sm"]) .title {
  font-size: var(--oas-font-size-md);
}
:host([size="small"]) .body,
:host([size="sm"]) .body {
  padding: var(--oas-space-3) var(--oas-space-4);
}
:host([size="small"]) .actions,
:host([size="sm"]) .actions {
  padding: var(--oas-space-2) var(--oas-space-4);
}
:host([size="small"]) .footer,
:host([size="sm"]) .footer {
  padding: var(--oas-space-2) var(--oas-space-4);
}
/* 密度档：density="compact" 独立于 size——同时收紧卡片内各分区的内边距与间距
   （比 size="small" 更紧），适合信息密集的看板/列表/设置面板；default 为默认档，
   无需覆盖规则。与 size（字号刻度）正交，可叠加使用。全程走间距 token。 */
:host([density="compact"]) .header {
  gap: var(--oas-space-2);
  padding: var(--oas-space-2) var(--oas-space-3);
}
:host([density="compact"]) .head-row {
  gap: var(--oas-space-2);
}
:host([density="compact"]) .extra {
  gap: var(--oas-space-1);
}
:host([density="compact"]) .body {
  padding: var(--oas-space-2) var(--oas-space-3);
}
:host([density="compact"]) .actions,
:host([density="compact"]) .footer {
  gap: var(--oas-space-1);
  padding: var(--oas-space-2) var(--oas-space-3);
}
:host([density="compact"]) .skeleton {
  padding: 0;
}
:host([density="compact"]) .sk-title {
  margin-bottom: var(--oas-space-2);
}
:host([density="compact"]) .sk-line {
  margin-bottom: var(--oas-space-1);
}
/* 封面区：顶部全宽，圆角贴合卡片（上圆下直），裁切溢出的图片 */
.cover {
  position: relative;
  overflow: hidden;
  border-radius: var(--oas-radius-lg) var(--oas-radius-lg) 0 0;
}
.cover-img {
  display: block;
  width: 100%;
  aspect-ratio: 16 / 9;
  object-fit: cover;
}
/* hidden 属性会被本类 .cover-img{display:block} 作者级覆盖，需显式补回（与 .cover[hidden] 同款兜底：
   无 cover-src 时 img.hidden=true，缺此规则会渲染空 src 破图占位） */
.cover-img[hidden] {
  display: none;
}
/* hidden 属性会被作者级 display 覆盖，需显式补回 */
.cover[hidden],
.cover slot[hidden] {
  display: none;
}
.header {
  display: flex;
  align-items: center;
  gap: var(--oas-space-3);
  padding: var(--oas-space-4);
  border-bottom: 1px solid var(--oas-color-border);
  /* 背景由宿主经 CSS 自定义属性注入（跨 shadow 穿透的既定通道）：
     --oas-card-header-bg 默认 transparent 保持现状；非透明时上两角随卡片圆角，
     否则色带会顶出卡片描边的圆角（宿主不设 overflow:hidden 以免裁掉卡内浮层）。 */
  background: var(--oas-card-header-bg, transparent);
  border-radius: var(--oas-radius-lg) var(--oas-radius-lg) 0 0;
}
/* 有封面时标题区不再是顶部圆角归属（封面已负责顶部圆角），避免色带盖住封面下缘 */
:host(:has(.cover:not([hidden]))) .header {
  border-radius: 0;
}
/* hidden 属性会被本类 .header{display:flex} 作者级覆盖，需显式补回（与 .cover[hidden] 同款兜底） */
.header[hidden] {
  display: none;
}
/* header-bordered="false"：关闭标题区底部分割线（默认恒有，兼容现状） */
:host([header-bordered="false"]) .header {
  border-bottom: none;
}
/* Meta 形态：头像区左置，标题/副文案纵排在右 */
.avatar {
  display: flex;
  align-items: center;
  flex: none;
}
.avatar[hidden],
.avatar slot[hidden] {
  display: none;
}
.head-main {
  flex: 1;
  min-width: 0;
}
.head-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--oas-space-3);
}
.title {
  font-weight: 600;
  font-size: var(--oas-font-size-lg);
}
.extra {
  display: flex;
  align-items: center;
  gap: var(--oas-space-2);
}
.description {
  margin-top: var(--oas-space-1);
  font-size: var(--oas-font-size-sm);
  color: var(--oas-color-text-secondary);
}
.description[hidden] {
  display: none;
}
.body {
  padding: var(--oas-space-4);
  font-size: var(--oas-font-size-md);
  line-height: 1.6;
}
/* loading：正文插槽隐藏，骨架占位显示 */
.body slot[hidden] {
  display: none;
}
.skeleton {
  padding: var(--oas-space-1) 0;
}
.skeleton[hidden] {
  display: none;
}
.sk-title,
.sk-line {
  border-radius: var(--oas-radius-sm);
  background: linear-gradient(
    90deg,
    var(--oas-skeleton-color, var(--oas-color-bg-hover)) 25%,
    var(--oas-skeleton-sheen, var(--oas-color-border)) 50%,
    var(--oas-skeleton-color, var(--oas-color-bg-hover)) 75%
  );
  background-size: 200% 100%;
  animation: oas-card-sk var(--oas-skeleton-duration, 1.5s) infinite;
}
.sk-title {
  width: 40%;
  height: var(--oas-control-height-sm);
  margin-bottom: var(--oas-space-3);
}
.sk-line {
  height: var(--oas-control-height-sm);
  margin-bottom: var(--oas-space-2);
}
.sk-line:last-child {
  margin-bottom: 0;
}
.sk-line:nth-child(odd) {
  width: 92%;
}
.sk-line:nth-child(even) {
  width: 76%;
}
@keyframes oas-card-sk {
  to {
    background-position: -200% 0;
  }
}
/* 减少动态偏好：骨架扫光动画关停（静态骨架仍可辨识加载态）—— reduced-motion 门禁实抓 */
@media (prefers-reduced-motion: reduce) {
  .sk-title,
  .sk-line {
    animation: none;
  }
}
/* 操作区：底部，上方分隔线 */
.actions {
  display: flex;
  align-items: center;
  gap: var(--oas-space-2);
  padding: var(--oas-space-3) var(--oas-space-4);
  border-top: 1px solid var(--oas-color-border);
}
.actions[hidden],
.actions slot[hidden] {
  display: none;
}
/* extra / actions 插槽包裹容器（如 <span slot="extra">、<div slot="actions">）：
   <slot> 为 display:contents，包裹容器成为单个 flex 项，补 inline-flex + 同容器的 gap 分隔内部按钮；
   文档侧作者样式优先级高于 ::slotted，消费方自定义布局不受影响 */
.extra ::slotted([slot='extra']),
.actions ::slotted([slot='actions']) {
  display: inline-flex;
  align-items: center;
  gap: var(--oas-space-2);
}
/* 底条：与操作区相互独立的任意底栏，同样上方分隔线 */
.footer {
  display: flex;
  align-items: center;
  gap: var(--oas-space-2);
  padding: var(--oas-space-3) var(--oas-space-4);
  border-top: 1px solid var(--oas-color-border);
  /* 与 header 同口径：--oas-card-footer-bg 默认 transparent；下两角随卡片圆角 */
  background: var(--oas-card-footer-bg, transparent);
  border-radius: 0 0 var(--oas-radius-lg) var(--oas-radius-lg);
}
.footer[hidden],
.footer slot[hidden] {
  display: none;
}
/* 卡体作为内部绝对定位（勾选角标）的包含块 */
.card {
  position: relative;
}
/* selectable：整卡点选切换选中态（大容器富内容的多选形态） */
:host([selectable]) {
  cursor: pointer;
}
:host([selectable][loading]) {
  cursor: default;
}
/* disabled 禁用态：灰化 + 指针恢复默认 + 内部锚点断链（href 卡的原生导航一并失效）。
   opacity 档位对齐 tree 整体禁用（0.55）；交互事件在监听层同样兜底拦截 */
:host([disabled]) {
  opacity: 0.55;
  cursor: default;
}
:host([disabled]) .card-link {
  pointer-events: none;
}
/* orientation="horizontal"：封面左置、内容列右置的横向排布。
   内容区（header/body/actions/footer）收进 .card-main 纵向列；封面列定宽并
   overflow:hidden 裁切（配合 .card 圆角），封面图撑满列高不锁 16:9 */
.card-main {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
}
:host([orientation='horizontal']) {
  /* flex 列让内容链填满宿主——被外部（grid/flex）拉伸时高度对百分比不可见，
     height:100% 会落空（grid 拉伸不产生确定高度）。
     注意：宿主不得加 overflow:hidden——.card 与宿主 padding box 四边零间隙，
     会裁掉 .card 层的 hover 阴影与 :focus-visible 焦点环（评审实抓） */
  display: flex;
  flex-direction: column;
}
:host([orientation='horizontal']) .card-link {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
:host([orientation='horizontal']) .card {
  display: flex;
  flex-direction: row;
  align-items: stretch;
  /* 封面列贴齐宿主圆角靠 .card 自带圆角 + overflow 裁切（元素自身 overflow 不裁自己的阴影），
     不能用宿主 overflow（会裁 hover 阴影与焦点环） */
  border-radius: var(--oas-radius-lg);
  overflow: hidden;
  flex: 1;
  min-height: 0;
}
/* 横向时 .card 已整体裁切圆角，header/footer 不再各自圆角（左上/左下会顶到封面列） */
:host([orientation='horizontal']) .header,
:host([orientation='horizontal']) .footer {
  border-radius: 0;
}
:host([orientation='horizontal']) .cover {
  width: 40%;
  flex: none;
  border-radius: 0;
  align-self: stretch;
}
:host([orientation='horizontal']) .cover-img {
  height: 100%;
  aspect-ratio: auto;
}
/* 窄容器（卡片容器 < 480px）：横向卡自动退化为「封面在上、内容在下」的堆叠形态。
   媒体查询做不到的容器级能力：卡片被放进窄栏 / 窄卡片列时按**容器宽度**自适应，
   与视口宽度无关；默认（纵向）卡片不受影响，宽容器下仍是横向图文。 */
@container oas-card (max-width: 480px) {
  :host([orientation='horizontal']) .card {
    flex-direction: column;
  }
  :host([orientation='horizontal']) .cover {
    width: 100%;
  }
  :host([orientation='horizontal']) .cover-img {
    height: auto;
    aspect-ratio: 16 / 9;
  }
}
/* 选中态：primary 描边 + 浅 primary 底（6% 混底，dark 下同样可读）；
   描边用 inset 环——与既有 1px 边框重合不增厚，borderless 形态也能呈现 */
:host([selectable][selected]) {
  background: color-mix(in srgb, var(--oas-color-primary) 6%, var(--oas-color-bg));
  border-color: var(--oas-color-primary);
  box-shadow: inset 0 0 0 1px var(--oas-color-primary);
}
/* 焦点环与 clickable 同款（落在 .card 层，与 host 层的选中 inset 环不冲突） */
:host([selectable]:focus-visible) .card {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
/* 右上勾选角标：直角三角（对角渐变裁出）+ 原创 ✓ SVG；逻辑属性 RTL 自动翻转 */
.check-badge {
  position: absolute;
  top: 0;
  inset-inline-end: 0;
  width: 26px;
  height: 26px;
  pointer-events: none;
  z-index: 1;
}
.check-badge[hidden] {
  display: none;
}
.check-badge .check-corner {
  position: absolute;
  inset: 0;
  background: linear-gradient(to bottom left, var(--oas-color-primary) 50%, transparent 50%);
  border-start-end-radius: var(--oas-radius-lg);
}
.check-badge .check-icon {
  position: absolute;
  top: 3px;
  inset-inline-end: 3px;
  width: 11px;
  height: 11px;
  color: var(--oas-color-text-on-primary);
}

@media (forced-colors: active) {
  /* 强制色下 box-shadow 被 UA 弃用：焦点环回退系统色实线 outline（WCAG 2.4.7） */
  :host([clickable]:focus-visible) .card,
  :host([selectable]:focus-visible) .card {
    outline: 1px solid CanvasText;
    outline-offset: 1px;
    box-shadow: none;
  }
  /* href 模式：锚点自身 outline 被压掉，焦点环画在 .card 层 */
  .card-link:focus-visible .card {
    outline: 1px solid CanvasText;
    outline-offset: 1px;
    box-shadow: none;
  }
}
`

/** 整卡点击的排除选择器：命中这些交互元素时不派发 oas-click（避免与内部按钮/链接冲突） */
const INTERACTIVE_SEL = 'button, a, input, select, textarea, [role="button"], oas-button, oas-link'

/** 可作 ShadowRoot 存储的对象判定（`querySelector` 是组件内部读通道的最小依赖）。
 *  `instanceof ShadowRoot` 在无 DOM 全局的 SSR 环境会抛 ReferenceError，故先判全局存在。 */
function isShadowLike(value: unknown): value is ShadowRoot {
  if (typeof ShadowRoot !== 'undefined' && value instanceof ShadowRoot) return true
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { querySelector?: unknown }).querySelector === 'function'
  )
}

export class OASCard extends OASElement {
  /**
   * 真实 ShadowRoot 存储（基类构造器 `this.shadow = root` 经下方 setter 落到这里）。
   *
   * 为什么需要遮蔽：`shadow` 既是本组件的 attribute（always/hover/never），也是 OASElement
   * 的基类字段。框架（Vue/React）按「key in el」把静态 attribute 写成 property——若基类字段
   * 直接是实例 own 属性，字符串会覆盖 ShadowRoot，后续 `this.shadow.querySelector` 抛
   * `is not a function` 崩宿主（SPA 跳转后 card demo 空白）。原型 accessor 让字符串写入
   * 安全地走 attribute 通道，基类写 root 时走存储通道。
   */
  private cardShadow!: ShadowRoot
  /** 异型写入只告警一次（同一实例重复写不再刷屏） */
  private shadowSetterWarned = false

  // TS 不允许 accessor 覆盖基类字段（TS2611），沿用树选择器的原型 defineProperty 遮蔽：
  // 基类构造器 `this.shadow = root` 命中本 setter 落盘真实 root；框架写字符串走 attribute。
  static {
    Object.defineProperty(this.prototype, 'shadow', {
      configurable: true,
      enumerable: false,
      get(this: OASCard): ShadowRoot {
        return this.cardShadow ?? this.shadowRoot!
      },
      set(this: OASCard, value: ShadowRoot | string | null | undefined): void {
        if (typeof value === 'string') {
          // 框架 property 写入（Vue 静态 `shadow="always"`）：映射回 attribute，语义不变
          this.setAttribute('shadow', value)
          return
        }
        if (value == null) {
          // 受控表达式转假（Vue `:shadow="cond ? 'always' : null"`）：回缺省无阴影态。
          // 必须移除 attribute——什么都不做会残留旧阴影态（内部 cardShadow 不动，读通道仍是 root）
          this.removeAttribute('shadow')
          return
        }
        if (isShadowLike(value)) {
          this.cardShadow = value
          return
        }
        // 异型（数字/布尔/无 querySelector 的对象）：丢弃写入防污染内部读通道，dev 告警一次
        if (!this.shadowSetterWarned) {
          this.shadowSetterWarned = true
          devWarn(`[oas-card] shadow 只接受 ShadowRoot 或 'always'/'hover'/'none' 字符串，已忽略 ${typeof value} 写入`)
        }
      },
    })
  }

  static override get observedAttributes(): string[] {
    // size / density / variant / header-bordered / type 为纯 CSS 属性（:host([..]) 选择器驱动）；
    // 仍进观察列表——API 扫描以观察列表为发现通道，且变更时重渲染无副作用
    return [
      'title',
      'hoverable',
      'cover-src',
      'cover-alt',
      'clickable',
      'loading',
      'size',
      'density',
      'variant',
      'type',
      'header-bordered',
      'shadow',
      'href',
      'target',
      'description',
      'selectable',
      'selected',
      'disabled',
      'orientation',
    ]
  }

  /** 纯函数：SSR 快照与客户端渲染共用同一份模板，保证两路径结构严格一致。
   *  容器模式：无 href 时渲染 <div>（通用容器，不把内容裹进锚点），有 href 才渲染 <a>（链接语义）。
   *  标签判定必须与 update() 同口径走 safeUrl——javascript: 等被拦截协议退化为容器 <div>，
   *  否则模板（原始属性非空 → <a>）与 update（safeUrl 为空 → <div>）打架，render↔update 递归 */
  private template(): string {
    const tag = safeUrl(this.getAttr('href', '')) !== '' ? 'a' : 'div'
    return `
      <style>${STYLE}</style>
      <${tag} class="card-link" part="link">
        <div class="card" part="card">
          <div class="cover" part="cover" hidden>
            <slot name="cover"></slot>
            <img class="cover-img" part="cover-img" alt="" hidden>
          </div>
          <div class="card-main">
            <div class="header" part="header">
              <span class="avatar" part="avatar" hidden><slot name="avatar"></slot></span>
              <div class="head-main">
                <div class="head-row">
                  <span class="title" part="title"><slot name="title"><span class="title-text"></span></slot></span>
                  <div class="extra"><slot name="extra"></slot></div>
                </div>
                <div class="description" part="description" hidden>
                  <span class="desc-text"></span>
                  <slot name="description"></slot>
                </div>
              </div>
            </div>
            <div class="body" part="body">
              <slot></slot>
              <div class="skeleton" part="skeleton" hidden aria-hidden="true">
                <div class="sk-title"></div>
                <div class="sk-line"></div>
                <div class="sk-line"></div>
                <div class="sk-line"></div>
              </div>
            </div>
            <div class="actions" part="actions" hidden>
              <slot name="actions"></slot>
            </div>
            <div class="footer" part="footer" hidden>
              <slot name="footer"></slot>
            </div>
          </div>
          <span class="check-badge" part="check-badge" hidden>
            <span class="check-corner"></span>
            <svg class="check-icon" viewBox="0 0 12 12" width="11" height="11" aria-hidden="true" focusable="false"><path d="M2.4 6.3 5 8.8 9.7 3.4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </span>
        </div>
      </${tag}>
    `
  }

  /** 事件绑定：shadow 级（每次渲染重绑）+ 宿主级（只挂一次，重渲染不重复） */
  private hostBound = false
  private bind(): void {
    this.bindShadow()
    if (!this.hostBound) {
      this.hostBound = true
      this.bindHost()
    }
  }

  /** shadow 级监听：插槽内容增减时重新同步封面/操作区/底条/标题区/Meta 区显隐（重渲染后需重绑） */
  private bindShadow(): void {
    for (const slot of ['cover', 'extra', 'actions', 'title', 'footer', 'avatar', 'description']) {
      this.shadow
        .querySelector<HTMLSlotElement>(`slot[name="${slot}"]`)
        ?.addEventListener('slotchange', () => this.update())
    }
  }

  /** 宿主级监听（click/keydown 挂在宿主上，innerHTML 重建不影响，只需挂一次） */
  private bindHost(): void {
    // 整卡可点（clickable）：点击/Enter/Space 派发 oas-click；命中内部交互元素时跳过。
    // selectable：点击/Enter/Space 切换选中（loading 骨架态不切换；命中内部交互元素时跳过）；
    // href 链接卡同设时命中卡本体优先选中并阻止默认导航（内部按钮/链接仍走各自操作）。
    // href 链接卡：命中内部交互元素时额外阻止锚点默认导航（同一批排除元素）
    // disabled 禁用态：交互事件一律不派发（视觉/锚点断链由 CSS 与 update 层兜底）
    this.addEventListener('click', (e: Event) => {
      if (this.hasAttr('disabled')) return
      const interactive = this.hitsInteractive(e)
      const href = safeUrl(this.getAttr('href', ''))
      if (interactive && href !== '') e.preventDefault()
      if (this.hasAttr('selectable') && !this.hasAttr('loading') && !interactive) {
        this.toggleSelected()
        if (href !== '') e.preventDefault()
      }
      if (!this.hasAttr('clickable')) return
      if (interactive) return
      this.emit('click', { originalEvent: e })
    })
    this.addEventListener('keydown', (e: Event) => {
      if (this.hasAttr('disabled')) return
      const k = e as KeyboardEvent
      if (k.key !== 'Enter' && k.key !== ' ') return
      if (this.hitsInteractive(e)) return
      if (this.hasAttr('selectable') && !this.hasAttr('loading')) {
        k.preventDefault()
        this.toggleSelected()
      }
      if (!this.hasAttr('clickable')) return
      k.preventDefault()
      this.emit('click', { originalEvent: k })
    })
  }

  /** selectable 受控探测：selected 属性变化来自宿主（非自身反射）→ 进入受控模式，
   *  此后只派发 oas-change、不再自改属性（宿主监听事件回写） */
  private reflectingSelected = false
  private selectedControlled = false

  override attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null): void {
    if (name === 'selected' && oldValue !== newValue && !this.reflectingSelected) {
      this.selectedControlled = true
    }
    super.attributeChangedCallback(name, oldValue, newValue)
  }

  /** 切换选中态：派发 oas-change（detail 为切换后的新状态）；
   *  非受控时反射 selected 属性（aria-checked / 视觉由 update() 增量同步） */
  private toggleSelected(): void {
    if (this.hasAttr('disabled')) return
    const next = !this.hasAttr('selected')
    this.emit('change', { selected: next })
    if (this.selectedControlled) return
    this.reflectingSelected = true
    if (next) this.setAttribute('selected', '')
    else this.removeAttribute('selected')
    this.reflectingSelected = false
  }

  /** 事件路径是否命中交互元素（composedPath 含 shadow 内部，排除内嵌按钮/链接；
   *  宿主自身与卡自身的包装锚点 [part="link"] 不算——它是卡结构的一部分） */
  private hitsInteractive(e: Event): boolean {
    const link = this.shadow.querySelector('[part="link"]')
    return e.composedPath().some((n) => n instanceof Element && n !== this && n !== link && n.matches(INTERACTIVE_SEL))
  }

  /** 标题插槽是否有真实内容（元素节点或非空白文本）—— slot 覆盖属性文案的判空依据 */
  private hasTitleSlotContent(slot: HTMLSlotElement): boolean {
    return slot.assignedNodes().some((n) => n.nodeType === Node.ELEMENT_NODE || (n.textContent ?? '').trim() !== '')
  }

  /** title 吸收缓存：宿主原生 title 被移除后的标题真值（null=无标题） */
  private titleCache: string | null = null

  protected override render(): void {
    this.shadow.innerHTML = this.template()
    this.bind()
    this.update()
  }

  /** 真水合：校验 SSR 快照结构（card 骨架存在）后直接接管，跳过 shadow 重建。
   *  title 吸收下宿主无 title 属性（SSR 快照同此）——从快照标题区恢复缓存，
   *  防水合后首次 update 把标题清掉 */
  protected override hydrate(): boolean {
    if (!this.shadow.querySelector('[part="card"]')) return false
    const snapTitle = this.shadow.querySelector('[part="title"]')?.textContent ?? ''
    if (snapTitle !== '') this.titleCache = snapTitle
    this.bind()
    return true
  }

  protected override update(): void {
    const card = this.shadow.querySelector('[part="card"]')
    if (!card) return

    // 阴影三态：显式 shadow 优先；hoverable 布尔是 shadow=hover 的兼容别名；默认无阴影
    const shadowAttr = this.getAttr('shadow', '')
    const shadowState = shadowAttr !== '' ? shadowAttr : this.hasAttr('hoverable') ? 'hover' : 'none'
    card.classList.toggle('shadow-hover', shadowState === 'hover')
    card.classList.toggle('shadow-always', shadowState === 'always')

    // title 吸收：title 渲染进可见标题区后即从宿主移除——title 是原生全局属性，
    // 残留在宿主上会让整卡悬停弹出浏览器原生提示（与可见标题重复的视觉干扰）。
    // 状态机：属性在场（含空串）= 宿主意图（写入新值/空串清空）→ 更新缓存并移除；
    // 属性缺席 = 内部吸收后的常态（或宿主 removeAttribute，此时保持已渲染标题，
    // 清空请用 title=""）。缓存驱动渲染，吸收触发的二次 update 幂等。
    if (this.hasAttribute('title')) {
      const raw = this.getAttr('title', '')
      this.titleCache = raw === '' ? null : raw
      this.removeAttribute('title')
    }
    const title = this.titleCache ?? ''
    // title 双通道：slot 有真实内容时隐藏兜底 span（富内容优先），无则渲染 titleCache 文本
    const titleSlot = this.shadow.querySelector<HTMLSlotElement>('slot[name="title"]')
    const titleFallback = this.shadow.querySelector<HTMLElement>('.title-text')
    let hasSlotTitle = false
    if (titleSlot && titleFallback) {
      hasSlotTitle = this.hasTitleSlotContent(titleSlot)
      titleFallback.textContent = title
      titleFallback.hidden = hasSlotTitle
    }

    // description 双通道（非原生全局属性，无需吸收）：slot 有真实内容时隐藏兜底 span
    const description = this.getAttr('description', '')
    const descSlot = this.shadow.querySelector<HTMLSlotElement>('slot[name="description"]')
    const descFallback = this.shadow.querySelector<HTMLElement>('.desc-text')
    const descEl = this.shadow.querySelector<HTMLElement>('[part="description"]')
    let hasDescSlot = false
    if (descSlot && descFallback && descEl) {
      hasDescSlot = this.hasTitleSlotContent(descSlot)
      descFallback.textContent = description
      descFallback.hidden = hasDescSlot
      descEl.hidden = description === '' && !hasDescSlot
    }

    // avatar 区：slot 有内容时显示
    const avatar = this.shadow.querySelector<HTMLElement>('[part="avatar"]')
    const avatarSlot = this.shadow.querySelector<HTMLSlotElement>('slot[name="avatar"]')
    let hasAvatar = false
    if (avatar && avatarSlot) {
      hasAvatar = avatarSlot.assignedNodes({ flatten: true }).length > 0
      avatar.hidden = !hasAvatar
    }

    // loading：内容区切骨架占位（正文插槽隐藏、骨架显示），宿主同步 aria-busy
    const loading = this.hasAttr('loading')
    const bodySlot = this.shadow.querySelector<HTMLSlotElement>('slot:not([name])')
    const skeleton = this.shadow.querySelector<HTMLElement>('[part="skeleton"]')
    if (bodySlot && skeleton) {
      bodySlot.hidden = loading
      skeleton.hidden = !loading
    }
    if (loading) this.setAttribute('aria-busy', 'true')
    else this.removeAttribute('aria-busy')

    // href 链接卡：整卡语义为链接——内部锚点承载 href/target 与焦点，
    // 宿主不再叠加 button 角色/焦点（避免嵌套交互语义；键盘 Enter 由锚点原生支持）。
    // disabled：摘除锚点 href/target——原生导航/锚点聚焦一并失效（灰化由 CSS 呈现）
    const disabled = this.hasAttr('disabled')
    if (disabled) this.setAttribute('aria-disabled', 'true')
    else this.removeAttribute('aria-disabled')
    const href = safeUrl(this.getAttr('href', ''))
    // 容器模式：href 在场性决定包装标签（有 href = <a> 链接，无 href = <div> 通用容器）。
    // 标签不匹配时重渲染换标签（宿主监听已在 bindHost 挂过一次，重渲染只重绑 shadow 监听）。
    const wantTag = href !== '' ? 'a' : 'div'
    const linkEl = this.shadow.querySelector('[part="link"]')
    if (linkEl && linkEl.tagName.toLowerCase() !== wantTag) {
      this.render()
      return
    }
    const link = this.shadow.querySelector<HTMLAnchorElement>('[part="link"]')
    if (link && link.tagName === 'A') {
      if (href !== '' && !disabled) {
        link.setAttribute('href', href)
        const target = this.getAttr('target', '')
        if (target !== '') link.setAttribute('target', target)
        else link.removeAttribute('target')
        if (target === '_blank') link.setAttribute('rel', 'noopener noreferrer')
        else link.removeAttribute('rel')
      } else {
        link.removeAttribute('href')
        link.removeAttribute('target')
        link.removeAttribute('rel')
      }
    }

    // orientation：horizontal 封面左置、内容列右置（默认 vertical 纵向堆叠；非法值回落 vertical）。
    // data-orientation 仅在横向时写入——默认卡片的宿主属性面保持原样（SSR 快照零漂移），
    // CSS 消费的是 orientation 属性本身（:host([orientation='horizontal'])）
    if (this.getAttr('orientation', '') === 'horizontal') this.setAttribute('data-orientation', 'horizontal')
    else this.removeAttribute('data-orientation')

    // clickable / selectable 的角色与焦点语义：
    // href 在场时例外：焦点已交给内部锚点，宿主保持普通容器语义（避免嵌套交互语义）。
    // 组件不挂缺省 role=button/checkbox：可点/可选卡常内嵌操作控件（按钮/链接），缺省角色会把
    // 它们裹进交互元素（axe: nested-interactive，屏幕阅读器也会丢失内部控件可读性）。
    // 宿主显式角色（多卡组 role="radio" 等）不覆盖：仅同步 aria-checked（无角色承载时该属性非法）。
    // loading 骨架态不可选：不挂交互语义（点击/键盘拦截在事件层同样兜底）；
    // disabled 禁用态：不进 Tab 序列、不挂交互语义（事件层拦截兜底）
    const clickableActive = this.hasAttr('clickable') && href === '' && !disabled
    const selectableActive = this.hasAttr('selectable') && href === '' && !loading && !disabled
    const authorRole = this.getAttribute('role')
    if (selectableActive) {
      this.setAttribute('tabindex', '0')
      if (authorRole != null) this.setAttribute('aria-checked', this.hasAttr('selected') ? 'true' : 'false')
      else this.removeAttribute('aria-checked')
    } else if (clickableActive) {
      this.setAttribute('tabindex', '0')
      this.removeAttribute('aria-checked')
    } else {
      // 只清理组件自己（含历史版本）挂的缺省角色；宿主显式角色（radio 等）不碰
      const role = this.getAttribute('role')
      if (role === 'checkbox' || role === 'button') this.removeAttribute('role')
      this.removeAttribute('tabindex')
      this.removeAttribute('aria-checked')
    }

    // 勾选角标：selectable 且选中时显示（CSS 层 :host([selectable][selected]) 配套呈现）
    const badge = this.shadow.querySelector<HTMLElement>('[part="check-badge"]')
    if (badge) badge.hidden = !(this.hasAttr('selectable') && this.hasAttr('selected'))

    // 标题区：title（属性或插槽）/extra/avatar/description 全空时隐藏（避免空条占位）
    const header = this.shadow.querySelector<HTMLElement>('[part="header"]')
    const extraSlot = this.shadow.querySelector<HTMLSlotElement>('slot[name="extra"]')
    if (header && extraSlot) {
      const hasTitle = title !== '' || hasSlotTitle
      const hasExtra = extraSlot.assignedNodes({ flatten: true }).length > 0
      const hasDesc = description !== '' || hasDescSlot
      header.hidden = !hasTitle && !hasExtra && !hasAvatar && !hasDesc
    }

    // 封面：cover-src 优先（渲染 <img>）；否则 cover 插槽有内容时显示插槽；都没有则隐藏整区
    const cover = this.shadow.querySelector<HTMLElement>('[part="cover"]')
    const coverSlot = this.shadow.querySelector<HTMLSlotElement>('slot[name="cover"]')
    const coverImg = this.shadow.querySelector<HTMLImageElement>('[part="cover-img"]')
    if (cover && coverSlot && coverImg) {
      const hasSrc = this.getAttr('cover-src', '') !== ''
      const hasSlot = coverSlot.assignedNodes({ flatten: true }).length > 0
      cover.hidden = !hasSrc && !hasSlot
      coverImg.hidden = !hasSrc
      coverSlot.hidden = hasSrc || !hasSlot
      coverImg.src = this.getAttr('cover-src', '')
      coverImg.alt = this.getAttr('cover-alt', '')
    }

    // 操作区：actions 插槽有内容时显示
    const actions = this.shadow.querySelector<HTMLElement>('[part="actions"]')
    const actionsSlot = this.shadow.querySelector<HTMLSlotElement>('slot[name="actions"]')
    if (actions && actionsSlot) {
      actions.hidden = actionsSlot.assignedNodes({ flatten: true }).length === 0
    }

    // 底条：footer 插槽有内容时显示（与 actions 相互独立）
    const footer = this.shadow.querySelector<HTMLElement>('[part="footer"]')
    const footerSlot = this.shadow.querySelector<HTMLSlotElement>('slot[name="footer"]')
    if (footer && footerSlot) {
      footer.hidden = footerSlot.assignedNodes({ flatten: true }).length === 0
    }
  }
}
