import { escapeAttr } from '@oas-ui/core/escape'
import { OASElement } from '@oas-ui/core/oas-element'
import { devWarn } from '../../../shared/dev-warn.js'
import type { MapRenderDetail, OASMap } from '../oas-map.js'
import type { MapPoint } from './points-radius.js'
import { bubbleFillExpr, normalizePoints, pointRadius, pointValueExtent } from './points-radius.js'

export type { MapPoint }

const STYLE = `
:host {
  /* 覆盖层定位基准 = 宿主的 relative 容器（与目标 oas-map 同容器同尺寸）；
     整层不拦截指针，交互穿透到底下地图，气泡本身可点 */
  position: absolute;
  inset: 0;
  display: block;
  pointer-events: none;
  z-index: 1;
}
:host([hidden]) {
  display: none !important;
}
.layer {
  position: absolute;
  inset: 0;
  pointer-events: none;
  /* 地图是坐标语义内容，与书写方向正交（同 oas-map 的 direction:ltr 先例） */
  direction: ltr;
}
.bubble {
  position: absolute;
  box-sizing: border-box;
  border-radius: 50%;
  pointer-events: auto;
  /* 描边 = 底色 token（与 map data-has-value 描边同口径：色块上保轮廓）；
     阴影走 token 层轻投影，浮起感不刺眼 */
  border: 1px solid var(--oas-color-bg);
  box-shadow: var(--oas-shadow-sm);
  /* 定心：left/top 为投影坐标，尺寸内联写入 */
  transform: translate(-50%, -50%);
}
.bubble:hover {
  /* 悬停反馈：描边转主色（token），与地图区域悬停同族 */
  border-color: var(--oas-color-primary);
}
/* 入场动画属装饰动画：prefers-reduced-motion 时整体关闭 */
@media (prefers-reduced-motion: no-preference) {
  .bubble {
    animation: oas-map-points-in var(--oas-transition-base) var(--oas-ease-out);
  }
}
@keyframes oas-map-points-in {
  from {
    opacity: 0;
    transform: translate(-50%, -50%) scale(0.6);
  }
}
/* 高对比模式：气泡轮廓由系统色兜底（填充被系统替换后仍可辨） */
@media (forced-colors: active) {
  .bubble {
    border-color: CanvasText;
    box-shadow: none;
  }
  .bubble:hover {
    border-color: Highlight;
  }
}
`

/**
 * oas-map-points —— 分区着色地图的气泡标注层（覆盖层元素，与目标 `<oas-map>` 放进同一
 * relative 容器）。
 *
 * 绑定：`map` property 指向目标 `<oas-map>`（元素引用，仓库惯例的 property 通道——结构化
 * 引用不走 attribute）；监听其 `oas-map-render` 事件，用 `detail.project` 把经纬度点位
 * 重定位到当前渲染帧 px 坐标（地图数据换新 / 容器 resize 重绘后自动跟随）。
 *
 * 数据：`points` property 注入 `MapPoint[]`（`{ lon, lat, value?, label? }`）；非法输入
 * （非数组 / 非对象项 / lon·lat 非有限）逐项剔除并 devWarn 一次；气泡大小按 value 线性
 * （6–18px），无 value 统一中档；填充色与地图色阶同一表达式族（color-mix token 端点），
 * `colors` property 覆盖渐变端点透传（null = token 蓝系缺省）。
 *
 * 交互：覆盖层自身 `pointer-events: none` 不挡地图（点击 / 悬停穿透到区域），仅气泡
 * `pointer-events: auto` 可交互；气泡 `title` 属性承载 label + 数值原生提示，
 * `aria-label` 同步（label 优先，缺省坐标描述）；`prefers-reduced-motion` 关入场动画、
 * `forced-colors` 系统色轮廓，与地图同口径。未绑定 map / 地图未渲染帧：覆盖层空态，
 * 不抛错。
 */
export class OASMapPoints extends OASElement {
  static override get observedAttributes(): string[] {
    return ['aria-label']
  }

  private pointsProp: MapPoint[] = []
  private colorsProp: [string, string] | null = null
  private mapEl: OASMap | null = null
  /** 当前渲染帧 detail（project 定位与宽度守卫的数据源；未渲染帧 null → 覆盖层空态） */
  private frame: MapRenderDetail | null = null
  /** 目标 map 事件解绑句柄（换绑 / 断连清理经 onCleanup 注册） */
  private unbindMap: (() => void) | null = null
  /** 非法 points 告警 once 标记（同一实例只警一次） */
  private warnedPoints = false

  /**
   * @apiProperty 气泡点位数组：`{ lon, lat, value?, label? }[]`（经纬度十进制度；value
   * 参与半径 6–18px 线性映射与色档，无 value 统一中档；label 作气泡可访问名与原生
   * `title` 提示）。非法项逐项剔除，非数组输入按空态渲染；剔除发生时 devWarn 一次。
   * 赋值即重排。
   */
  get points(): MapPoint[] {
    return this.pointsProp
  }

  set points(value: MapPoint[] | null) {
    const normalized = normalizePoints(value)
    if (Array.isArray(value) && normalized.length !== value.length && !this.warnedPoints) {
      this.warnedPoints = true
      devWarn('[oas-map-points] points 含非法点位（lon/lat 非有限数值或非对象项），已逐项剔除')
    }
    this.pointsProp = normalized
    if (this.isConnected) this.renderBubbles()
  }

  /**
   * @apiProperty 渐变端点覆盖：`[from, to]` 非空字符串二元数组（原样进 CSS `color-mix()`
   * 表达式，与地图色阶同族）。缺省 / 非法走 token 蓝系渐变。赋值即重绘。
   */
  get colors(): [string, string] | null {
    return this.colorsProp
  }

  set colors(value: [string, string] | null) {
    this.colorsProp =
      Array.isArray(value) && value.length === 2 && typeof value[0] === 'string' && typeof value[1] === 'string'
        ? [value[0], value[1]]
        : null
    if (this.colorsProp === null && value != null) {
      devWarn('[oas-map-points] colors 应为 [from, to] 非空字符串二元数组，已回退默认 token 渐变')
    }
    if (this.isConnected) this.renderBubbles()
  }

  /**
   * @apiProperty 目标地图元素：与气泡层放进同一 relative 容器的 `<oas-map>`。绑定后监听
   * 其 `oas-map-render`（bubbles + composed）重定位气泡；已渲染帧上赋值立即定位。
   * 换绑时旧监听解绑（onCleanup 统一清理）；非元素输入 devWarn + 解绑（空态）。
   */
  get map(): OASMap | null {
    return this.mapEl
  }

  set map(value: OASMap | null) {
    // 松耦合判定（localName，不 import map 本体类——二批子路径不拉一批组件进链）：
    // 未升级的 oas-map 元素 localName 同样是 'oas-map'（property 传入合法）
    if (value != null && !(value instanceof HTMLElement && value.localName === 'oas-map')) {
      devWarn('[oas-map-points] map 应为目标 <oas-map> 元素引用，已解绑（覆盖层空态）')
      value = null
    }
    this.bindMap(value)
    if (this.isConnected) this.renderBubbles()
  }

  /** 绑定 / 换绑目标地图：旧监听解绑 → 新监听注册 → 已渲染帧立即探测，未渲染帧等事件 */
  private bindMap(next: OASMap | null): void {
    this.unbindMap?.()
    this.unbindMap = null
    this.mapEl = next
    this.frame = null
    if (!next) return
    const handler = (e: Event): void => {
      this.frame = (e as CustomEvent<MapRenderDetail>).detail
      this.renderBubbles()
    }
    next.addEventListener('oas-map-render', handler)
    this.unbindMap = () => next.removeEventListener('oas-map-render', handler)
    this.onCleanup(() => this.unbindMap?.())
    // 赋值时目标已渲染（帧已存在）：事件不会再补发——立即探测合成当前帧（project 公共
    // 方法即绑定当前帧的投影，svg 宽高读其 attribute），气泡立即可定位
    if (next.project(0, 0)) {
      const svg = next.shadowRoot?.querySelector('svg')
      const w = Number(svg?.getAttribute('width') ?? 0)
      const h = Number(svg?.getAttribute('height') ?? 0)
      if (w > 0 && h > 0) {
        this.frame = { svgWidth: w, svgHeight: h, project: (lon, lat) => next.project(lon, lat) }
      }
    }
  }

  /** 纯函数：SSR 快照与客户端渲染共用同一份模板，保证两路径结构严格一致 */
  private template(): string {
    return `
      <style>${STYLE}</style>
      <div class="layer" part="layer" role="group"></div>
    `
  }

  protected override render(): void {
    this.shadow.innerHTML = this.template()
    this.update()
  }

  /** 真水合：校验 SSR 快照结构（覆盖层骨架存在）后直接接管 */
  protected override hydrate(): boolean {
    if (!this.shadow.querySelector('.layer')) return false
    return true
  }

  protected override onReconnect(): void {
    // 断开时 onCleanup 已解绑目标地图监听：重连后重绑恢复「地图重渲染 → 气泡跟随」
    // （bindMap 幂等：先解旧再绑新 + 已渲染帧立即重探测；气泡重绘由 connectedCallback 的 update 完成）
    if (this.mapEl) this.bindMap(this.mapEl)
  }

  protected override update(): void {
    const layer = this.shadow.querySelector<HTMLElement>('.layer')
    if (!layer) return
    // 宿主显式命名优先（缺省不给占位名——标注层是地图的辅助层，不与地图争可访问名）
    const label = this.getAttribute('aria-label')
    if (label) layer.setAttribute('aria-label', label)
    else layer.removeAttribute('aria-label')
    this.renderBubbles()
  }

  /** 全量重建气泡层：无帧（未绑定 / 未渲染）或空点位 → 覆盖层空态 */
  private renderBubbles(): void {
    const layer = this.shadow.querySelector<HTMLElement>('.layer')
    if (!layer) return
    const frame = this.frame
    const points = this.pointsProp
    if (!frame || points.length === 0) {
      layer.innerHTML = ''
      return
    }
    const extent = pointValueExtent(points)
    let html = ''
    for (const p of points) {
      const pos = frame.project(p.lon, p.lat)
      if (!pos) continue
      const r = pointRadius(p.value, extent)
      const fill = bubbleFillExpr(p.value, extent, this.colorsProp)
      const size = (r * 2).toFixed(2)
      // 文本：label 优先，缺省坐标描述（aria / title 一致；转义防注入）
      const text = p.label ?? `${p.lon}, ${p.lat}`
      const valueText = p.value !== undefined && extent ? ` ${p.value}` : ''
      const title = escapeAttr(`${text}${valueText}`)
      html +=
        `<div class="bubble" part="bubble" role="img" aria-label="${title}" title="${title}"` +
        ` style="left:${pos.x}px;top:${pos.y}px;width:${size}px;height:${size}px;background:${escapeAttr(fill)}"></div>`
    }
    layer.innerHTML = html
  }
}
