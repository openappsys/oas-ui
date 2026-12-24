import { escapeText, escapeAttr } from '@oas-ui/core/escape'
import { OASElement } from '@oas-ui/core/oas-element'
import { devWarn } from '../../shared/dev-warn.js'
import { resolveElementLocale } from '../../shared/element-locale.js'
import { isSsrRuntime } from '../../shared/ssr-runtime.js'
import {
  createProjection,
  featureToPath,
  normalizeGeoJson,
  regionKeyOf,
  resolveMapProjection,
  mercatorRaw,
  type GeoFeature,
  type GeoFeatureCollection,
  type MapProjection,
  type MapRawProjection,
} from './map-geometry.js'
import {
  createInsetProjection,
  filterFeaturesInRegion,
  insetIndicatorRect,
  MAP_INSET_MAX,
  normalizeMapInsets,
  type MapInsetConfig,
  type MapInsetFrame,
  type MapInsetPosition,
  type MapInsetRegion,
} from './inset.js'
import {
  binIndex,
  binRange,
  legendGradientExpr,
  normalizeBins,
  normalizeColors,
  regionFillExpr,
  valueExtent,
  valueRatio,
} from './color-scale.js'

export type { GeoFeatureCollection, GeoFeature, MapProjection, MapInsetConfig, MapInsetPosition, MapInsetRegion }

/** `values` property 的数值映射（区域键 → 数值；非有限值按无数据参与） */
export interface MapValues {
  [regionKey: string]: number
}

/** `oas-map-render` 事件 detail（每帧一次，气泡 / 打点等覆盖层的重定位数据源） */
export interface MapRenderDetail {
  /** 当前帧 svg 输出宽（px） */
  svgWidth: number
  /** 当前帧 svg 输出高（px） */
  svgHeight: number
  /** 绑定当前渲染帧的投影函数（与组件公共 project() 同帧同精度） */
  project: (lon: number, lat: number) => { x: number; y: number } | null
}

/** `oas-region-click` 事件 detail */
export interface MapRegionClickDetail {
  /** 区域键（region-key 字段值；缺失为 null） */
  key: string | null
  /** 原始 GeoJSON feature.properties（缺失为 null） */
  properties: Record<string, unknown> | null
  /** 区域数值（无数据为 null） */
  value: number | null
  /** 点击发生在插图小窗内（主图区域点击无此字段） */
  inset?: boolean
  /** 插图小窗序号（0 起，按 insets 有效项保留顺序；仅 inset: true 时存在） */
  insetIndex?: number
}

/** devWarn 文案常量（property setter 与 attribute 解析两条路径共用，杜绝字面重复） */
const WARN_GEOJSON_INVALID =
  '[oas-map] geojson 不是含面要素（Polygon / MultiPolygon）的 FeatureCollection，已按空态渲染'
const WARN_VALUES_NOT_OBJECT = '[oas-map] values 不是对象（Record<区域键, number>），已按无数据渲染'
const WARN_COLORS_INVALID = '[oas-map] colors 应为 [from, to] 非空字符串二元数组，已回退默认 token 渐变'
const WARN_INSETS_NOT_ARRAY = '[oas-map] insets 应为数组（MapInsetConfig[]），已忽略'

const STYLE = `
:host {
  display: block;
  font-family: inherit;
  color: var(--oas-color-text-primary);
  font-size: var(--oas-font-size-md);
}
:host([hidden]) {
  display: none;
}
[part='wrapper'] {
  display: block;
}
/* 主图区（svg + inset 覆盖层的定位基准）：inset 角位相对地图可视区，不相对含图例的 wrapper */
.map-area {
  position: relative;
  display: block;
}
svg {
  display: block;
  width: 100%;
  /* 坐标直出 px（无 viewBox 变换）：高度由 update 按「容器宽 × 数据宽高比」设 attr，
     resize 时 ResizeObserver 驱动重绘对齐 */
  /* 地图是坐标语义内容，与书写方向正交（同 chart 的 direction:ltr 先例）：
     宿主 dir=rtl 会翻转 text-anchor 视觉语义并镜像坐标感知，在此钉死 ltr */
  direction: ltr;
}
[hidden] {
  display: none !important;
}
/* 区域 path：1px 底色描边分隔（与 chart 饼系 slice 同口径）；
   fill 走内联 color-mix 表达式（token 端点，暗色自动跟随），无数据走中性底色 */
.region {
  stroke: var(--oas-color-border);
  stroke-width: 1;
  cursor: pointer;
}
.region[data-has-value] {
  stroke: var(--oas-color-bg);
}
/* 悬停高亮：主色描边 + 加粗（色阶已编码数值，描边变化不干扰读色） */
.region:hover {
  stroke: var(--oas-color-primary);
  stroke-width: 1.5;
}
/* 图例 */
.legend {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--oas-space-2);
  margin-top: var(--oas-space-2);
  font-size: var(--oas-font-size-sm);
  color: var(--oas-color-text-secondary);
}
.legend-bar {
  width: 120px;
  height: 10px;
  border-radius: var(--oas-radius-sm);
}
.legend-swatch {
  width: 12px;
  height: 12px;
  border-radius: 2px;
  flex: none;
}
.legend-item {
  display: inline-flex;
  align-items: center;
  gap: var(--oas-space-1);
}
/* —— inset 插图小窗（印刷地图 inset 惯例：主图角位覆盖层，窗内独立放大渲染）——
   覆盖层不拦截指针（pointer-events: none），仅窗本体可交互（与地图区域共存于主图区）；
   物理角位与书写方向正交（direction: ltr，同 svg 先例），dir=rtl 下角位不翻转 */
.insets {
  position: absolute;
  inset: 0;
  pointer-events: none;
  direction: ltr;
}
.inset {
  position: absolute;
  pointer-events: auto;
  /* content-box：width 语义 = 窗内 svg 内容宽（配置 width 直通投影帧目标宽，不混入边框） */
  box-sizing: content-box;
  overflow: hidden;
  border: 1px solid var(--oas-color-border-strong);
  border-radius: var(--oas-radius-sm);
  background: var(--oas-color-bg);
  box-shadow: var(--oas-shadow-sm);
}
.inset-label {
  padding: var(--oas-space-1) var(--oas-space-2);
  border-bottom: 1px solid var(--oas-color-border);
  font-size: var(--oas-font-size-sm);
  color: var(--oas-color-text-secondary);
}
.inset-svg {
  display: block;
}
.pos-bottom-right {
  right: var(--oas-space-3);
  bottom: var(--oas-space-3);
}
.pos-bottom-left {
  left: var(--oas-space-3);
  bottom: var(--oas-space-3);
}
.pos-top-right {
  right: var(--oas-space-3);
  top: var(--oas-space-3);
}
.pos-top-left {
  left: var(--oas-space-3);
  top: var(--oas-space-3);
}
/* 主图上的区域指示框：token 虚线描边（印刷地图 inset 指示惯例），纯指示不可命中 */
.inset-indicator {
  fill: none;
  stroke: var(--oas-color-border-strong);
  stroke-width: 1;
  stroke-dasharray: 4 3;
  pointer-events: none;
}
/* 空态（非法 geojson） */
.empty {
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 160px;
  padding: var(--oas-space-4);
  border-radius: var(--oas-radius-md);
  background: var(--oas-color-bg-hover);
  color: var(--oas-color-text-secondary);
  font-size: var(--oas-font-size-sm);
}
/* 悬停描边过渡属装饰动画：prefers-reduced-motion 时整体关闭 */
@media (prefers-reduced-motion: no-preference) {
  .region {
    transition: stroke var(--oas-transition-base) var(--oas-ease-out);
  }
}
/* 高对比模式：色阶与描边被系统色替换后保住区域边界与图例轮廓；
   inset 窗边框 / 指示框虚线同步映射系统色 */
@media (forced-colors: active) {
  .region {
    stroke: CanvasText;
  }
  .legend-bar,
  .legend-swatch {
    border: 1px solid CanvasText;
  }
  .inset {
    border-color: CanvasText;
  }
  .inset-label {
    border-bottom-color: CanvasText;
  }
  .inset-indicator {
    stroke: CanvasText;
  }
}
`

/** 图例渐变条 5 stop 与 bins 图例色块共用同一占位比映射（25–96 压缩） */

/**
 * oas-map —— 分区着色数据地图（choropleth，自研纯 SVG，零第三方依赖）。
 *
 * 属性（kebab-case attribute）：
 * - `region-key`：区域键字段名（默认 `name`，可指 `adcode` 等要素属性）
 * - `bins`：分级段数（2–12 整数；缺省/非法 = 连续色阶）
 * - `legend`：色阶图例开关（默认开；`legend="false"` 关闭）
 * - `projection`：投影名（默认 `mercator`；`@oas-ui/ui/data/map/projections` 子路径 import 即注册
 *   `equirectangular` / `natural-earth`，未注册名 devWarn 一次并回落墨卡托，切换即时重绘）
 * - `locale`：数值格式化生效 locale（自身 > config-provider > 全局，非法标签安全回落）
 * - `aria-label`：宿主显式命名优先，缺省走 i18n
 *
 * JSON attribute 声明式通道（同 table 的 columns/data：property 赋值单向反射到 attribute，
 * attributeChangedCallback 统一解析，单一数据源；可序列化 JSON 数据，SSR 快照宿主属性保留
 * 原文、浏览器 upgrade 后按同 attribute 重解析，水合零漂移）：
 * - `geojson`：FeatureCollection（只收 Polygon / MultiPolygon 面要素）
 * - `values`：Record<区域键, number> 数值映射
 * - `insets`：插图小窗配置数组（最多 2 窗；主图角位独立放大渲染指定经纬度区域，
 *   印刷地图 inset 惯例——世界图尺度下低纬环带等小区域在主视口仅亚像素不可见，
 *   窗内独立投影帧放大可达；区域外要素不渲染，主图同步绘制虚线指示框）
 *
 * property 通道（非 JSON 可表达，只能走 JS）：
 * - `colors`：渐变端点覆盖 `[from, to]`（原样进 color-mix 表达式）
 *
 * 渲染：墨卡托投影按数据包围盒自适应，坐标直出 svg 像素（无 viewBox 变换——Chromium 在
 * shadow root 内对 viewBox 变换的 SVG 子元素命中测试错位的引擎缺陷会让点击 / 悬停 / title
 * 全部失效，px 直出从根上移除触发条件；容器宽变化由 ResizeObserver 驱动重绘）；连续色阶缺省（token 蓝系渐变）、
 * `bins` 切分级配色；无数据区域中性 token 底色；悬停高亮 + 每区域原生 `<title>`
 * （区域名 + 数值，生效 locale 的 Intl.NumberFormat）；点击派发 `oas-region-click`
 * （detail 含 key / properties / value，小窗内点击另附 inset / insetIndex，钻取编排由宿主消费）。
 * 颜色只用 token（含暗色变体），零裸色值；空 `values` / 非法 geojson 容错不抛错。
 */
export class OASMap extends OASElement {
  static override get observedAttributes(): string[] {
    return [
      'region-key',
      'bins',
      'legend',
      // 投影名（默认 mercator；projections 子路径注册 equirectangular / natural-earth，
      // 未注册回落墨卡托；切换属性 → attributeChangedCallback → update 重绘）
      'projection',
      'aria-label',
      // 数值格式化的生效 locale（自身 > provider > 全局，非法标签安全回落；详见 shared/element-locale）
      'locale',
      // JSON attribute 声明式通道（同 table columns/data：JSON 解析进 property 缓存，
      // property 赋值单向反射回 attribute，SSR 快照与浏览器 upgrade 后重解析共用同一条链）
      'geojson',
      'values',
      'insets',
    ]
  }

  /**
   * JSON attribute 声明式通道解析（先解析再交基类触发 update：基类 attributeChangedCallback
   * 在已渲染时立即 runUpdateAndNotify，数据必须先行就位）。非法 JSON 容错回退（geojson →
   * 空态、values/insets → 无数据/忽略），与 property 通道同一 devWarn 语义。
   * property 反射写入（geojsonFromProperty 等标记在位）跳过重解析——property 赋值保留原
   * 引用（getter 返回宿主赋的原对象，drill 等组合件以引用同一性判定「未变更」），attribute
   * 通道（宿主声明 / SSR renderToString / 浏览器 upgrade）解析产生等价对象。
   */
  override attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null): void {
    if (name === 'geojson') {
      if (this.geojsonFromProperty) this.geojsonFromProperty = false
      else this.applyGeoJsonAttr(newValue)
    } else if (name === 'values') {
      if (this.valuesFromProperty) this.valuesFromProperty = false
      else this.applyValuesAttr(newValue)
    } else if (name === 'insets') {
      if (this.insetsFromProperty) this.insetsFromProperty = false
      else this.applyInsetsAttr(newValue)
    }
    super.attributeChangedCallback(name, oldValue, newValue)
  }

  /** property 反射写入标记（setter → setAttribute 自触发路径跳过重解析，见 attributeChangedCallback） */
  private geojsonFromProperty = false
  private valuesFromProperty = false
  private insetsFromProperty = false

  private geojsonProp: GeoFeatureCollection | null = null
  private valuesProp: MapValues | null = null
  private colorsProp: [string, string] | null = null

  /** geojson attribute JSON 解析（非法/缺失 → null；解析失败 devWarn 一次） */
  private applyGeoJsonAttr(raw: string | null): void {
    if (raw === null) {
      this.setGeoJsonNormalized(null, null)
      return
    }
    let parsed: unknown = null
    try {
      parsed = JSON.parse(raw)
    } catch {
      parsed = raw
    }
    this.setGeoJsonNormalized(normalizeGeoJson(parsed), parsed)
  }

  /** values attribute JSON 解析（对象才收；解析失败 / 非对象 → null = 全部无数据） */
  private applyValuesAttr(raw: string | null): void {
    if (raw === null) {
      this.valuesProp = null
      return
    }
    let parsed: unknown = null
    try {
      parsed = JSON.parse(raw)
    } catch {
      parsed = raw
    }
    this.valuesProp = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as MapValues) : null
    if (this.valuesProp === null) {
      devWarn(WARN_VALUES_NOT_OBJECT)
    }
  }

  /** insets attribute JSON 解析（数组才收；解析失败 / 非数组 → null = 忽略） */
  private applyInsetsAttr(raw: string | null): void {
    if (raw === null) {
      this.insetsProp = null
      this.insetWarned = false
      return
    }
    let parsed: unknown = null
    try {
      parsed = JSON.parse(raw)
    } catch {
      parsed = raw
    }
    this.insetsProp = Array.isArray(parsed) ? (parsed as MapInsetConfig[]) : null
    this.insetWarned = false
    if (this.insetsProp === null) {
      devWarn(WARN_INSETS_NOT_ARRAY)
    }
  }

  /** geojson 归一结果落位 + 空数据告警（attribute / property 通道共用；投影告警标记随数据变更重置） */
  private setGeoJsonNormalized(normalized: GeoFeatureCollection | null, original: unknown): void {
    this.geojsonProp = normalized
    // 数据换新的投影结果未知：退化几何告警的 once 标记随数据变更重置
    this.projWarned = false
    if (normalized === null && original != null) {
      devWarn(WARN_GEOJSON_INVALID)
    }
  }

  /**
   * @apiProperty 区划边界数据：GeoJSON FeatureCollection（只收 `type: 'FeatureCollection'` 且
   * geometry 为 Polygon / MultiPolygon 的面要素；边界数据由宿主注入，组件不内置任何区划数据）。
   * JSON attribute 声明式通道：property 赋值单向反射到 `geojson` attribute（JSON 序列化，
   * 保留原引用语义——getter 归一缓存不变）；attribute 赋值解析进同一份缓存（非法 JSON /
   * 非法结构 devWarn 一次并渲染空态占位，不抛错）。赋值即重绘。
   */
  get geojson(): GeoFeatureCollection | null {
    return this.geojsonProp
  }

  set geojson(value: GeoFeatureCollection | null) {
    // property 赋值反射到 attribute（单一数据源 = attribute）：宿主框架（Vue/React）property
    // 赋值后宿主属性与快照契约同步。先序列化（不可序列化输入在此抛错、缓存不落半程态），
    // 再写缓存（归一语义与历史版本一致）并以反射标记短路自触发的重解析。
    if (value === null || value === undefined) {
      this.removeAttribute('geojson')
      return
    }
    const attr = JSON.stringify(value)
    this.setGeoJsonNormalized(normalizeGeoJson(value), value)
    this.geojsonFromProperty = true
    this.setAttribute('geojson', attr)
  }

  /**
   * @apiProperty 数值映射：`Record<区域键, number>`（键与 `region-key` 字段值字符串化匹配；
   * 非有限数值按无数据参与）。空对象 / 非对象输入 = 全部区域无数据底色，不抛错。
   * JSON attribute 声明式通道：property 赋值单向反射到 `values` attribute（保留原引用——
   * 组合件以引用同一性判定未变更）。赋值即重绘。
   */
  get values(): MapValues | null {
    return this.valuesProp
  }

  set values(value: MapValues | null) {
    if (value === null || value === undefined) {
      this.removeAttribute('values')
      return
    }
    const attr = JSON.stringify(value)
    this.valuesProp = value && typeof value === 'object' && !Array.isArray(value) ? value : null
    if (this.valuesProp === null) {
      devWarn(WARN_VALUES_NOT_OBJECT)
    }
    this.valuesFromProperty = true
    this.setAttribute('values', attr)
  }

  /**
   * @apiProperty 渐变端点覆盖：`[from, to]` 二元非空字符串数组（原样进 CSS `color-mix()`
   * 表达式，hex / rgb / CSS 变量均可；浏览器按当前主题求值）。缺省 / 非法输入走
   * token 蓝系渐变（底色 → 主色）。赋值即重绘。
   */
  get colors(): [string, string] | null {
    return this.colorsProp
  }

  set colors(value: [string, string] | null) {
    this.colorsProp = normalizeColors(value)
    if (this.colorsProp === null && value != null) {
      devWarn(WARN_COLORS_INVALID)
    }
    if (this.isConnected) this.update()
  }

  private insetsProp: MapInsetConfig[] | null = null
  /** insets 非法项告警 once 标记：同一赋值帧内重复 update 只告警一次，重新赋值重置 */
  private insetWarned = false

  /**
   * @apiProperty 插图小窗配置：`MapInsetConfig[]`（最多 2 窗）。每项
   * `{ region, position?, width?, label? }`——`region` 为十进制度经纬度矩形
   * `{ lonMin, latMin, lonMax, latMax }`（min < max，经度 ±180 / 纬度 ±90 内）；
   * `position` 为窗在主图区内的物理角位（缺省 `bottom-right`）；`width` 为窗内容宽 px
   * （缺省主图渲染宽 30%，超主图宽截断）；`label` 为窗顶标签（缺省/空白不渲染）。
   * 每窗对 `region` 用同一 geojson/values 独立投影放大渲染，区域外要素不渲染；
   * 小窗区域 path 全交互，点击 `oas-region-click` detail 附 `inset: true` 与
   * `insetIndex`（窗序号），主图上同步绘制该区域虚线指示框。非法项跳过并 devWarn
   * 一次（同一配置帧不重复告警，重新赋值重置）。JSON attribute 声明式通道：property
   * 赋值单向反射到 `insets` attribute。赋值即重绘。
   */
  get insets(): MapInsetConfig[] | null {
    return this.insetsProp
  }

  set insets(value: MapInsetConfig[] | null) {
    if (value === null || value === undefined) {
      this.removeAttribute('insets')
      return
    }
    const attr = JSON.stringify(value)
    this.insetsProp = Array.isArray(value) ? value : null
    this.insetWarned = false
    if (this.insetsProp === null) {
      devWarn(WARN_INSETS_NOT_ARRAY)
    }
    this.insetsFromProperty = true
    this.setAttribute('insets', attr)
  }

  /** 纯函数：SSR 快照与客户端渲染共用同一份模板，保证两路径结构严格一致 */
  private template(): string {
    return `
      <style>${STYLE}</style>
      <div class="wrapper" part="wrapper">
        <div class="map-area">
          <svg class="map" part="map" xmlns="http://www.w3.org/2000/svg" role="img" focusable="false"></svg>
          <div class="insets" part="insets" hidden></div>
        </div>
        <div class="legend" part="legend" hidden></div>
        <div class="empty" part="empty" hidden></div>
      </div>
    `
  }

  /** 当前渲染帧的投影（update 成功帧锁定；未渲染 / 空态帧为 null——project() 据此判定 null） */
  private frameProjection: MapProjection | null = null

  /** 容器尺寸监听（坐标直出 px：容器宽变化 → 重算投影重绘），rAF 合并高频回调 */
  private resizeObserver: ResizeObserver | null = null
  private resizeRaf = 0
  /** 上次渲染用的容器宽：宽度未变时 RO 回调跳过重绘（跨帧高度回环不冲掉 hover 态） */
  private lastRenderWidth = 0
  /** 退化几何告警 once 标记：同一数据帧内重复 update 只告警一次（文档口径），geojson 换新时重置 */
  private projWarned = false
  /** 未注册投影告警的最近名字：同名不重复告警，换名（含换回）再告警一次 */
  private projectionWarned: string | null = null

  /** 缓存节点引用与事件绑定（render 与水合路径共用，一次生命周期只走其中一条） */
  private bind(): void {
    // 点击委托挂在 wrapper（主图与小窗区域 path 统一冒泡入口；非区域点击在
    // handleRegionClick 内按 .region 判定短路）
    const wrapper = this.shadow.querySelector('[part="wrapper"]')
    wrapper?.addEventListener('click', this.handleRegionClick)
    // 坐标直出 px 后 svg 尺寸跟随容器宽：宿主布局变化（含响应式断点 / 侧栏开合）必须重算。
    // RO 生命周期必须经基类 onCleanup 注册（断开连接统一清理）——覆写 onCleanup 方法本体
    // 不会被基类执行（它是注册 API 不是钩子）。
    // SSR 渲染段不挂真实异步观察器（shared/ssr-runtime 契约，同 floating-panel 先例）：
    // 快照走 clientWidth=0 的默认渲染宽，浏览器 upgrade 后 RO 按真实尺寸校正。
    if (!isSsrRuntime() && typeof ResizeObserver !== 'undefined' && !this.resizeObserver) {
      this.resizeObserver = new ResizeObserver(() => this.scheduleResizeRedraw())
      this.resizeObserver.observe(this)
      this.onCleanup(() => this.disposeResize())
    }
  }

  /** resize 重绘：rAF 合并（窗口拖拽 / 断点切换时 RO 高频回调，重拼 path 按帧收敛） */
  private scheduleResizeRedraw(): void {
    if (this.resizeRaf) return
    this.resizeRaf = requestAnimationFrame(() => {
      this.resizeRaf = 0
      if (!this.isConnected) return
      // 宽度未变的 RO 回调直接跳过：跨帧高度回环（重绘 → 高度变化 → RO 再回调）会第二次
      // 全量 innerHTML 重建，冲掉用户悬停中的高亮态。短路只作用于 RO 路径——attr /
      // locale / values 等变更走 update() 不经此处，重绘语义不受影响。
      const wrapper = this.shadow.querySelector<HTMLElement>('[part="wrapper"]')
      const width = wrapper && wrapper.clientWidth > 0 ? wrapper.clientWidth : DEFAULT_MAP_WIDTH
      if (width === this.lastRenderWidth) return
      this.update()
    })
  }

  /** RO / rAF 清理（经 onCleanup 注册，断开连接执行；重连由 onReconnect 重新 bind） */
  private disposeResize(): void {
    this.resizeObserver?.disconnect()
    this.resizeObserver = null
    if (this.resizeRaf) {
      cancelAnimationFrame(this.resizeRaf)
      this.resizeRaf = 0
    }
  }

  protected override onReconnect(): void {
    this.bind()
  }

  protected override render(): void {
    this.shadow.innerHTML = this.template()
    this.bind()
    this.update()
  }

  /** 真水合：校验 SSR 快照结构（svg 骨架存在）后直接接管，跳过 shadow 重建 */
  protected override hydrate(): boolean {
    if (!this.shadow.querySelector('svg')) return false
    this.bind()
    return true
  }

  /**
   * 生效的原始投影：`projection` 属性（trim 后）经注册表解析；未注册名 devWarn 一次
   * （同名字只告一次，换名再告警）并回落墨卡托。属性缺省/空白 = 内置墨卡托（零漂移）。
   */
  private resolveRawProjection(): MapRawProjection {
    const name = this.getAttr('projection', 'mercator').trim() || 'mercator'
    const raw = resolveMapProjection(name)
    if (raw) return raw
    if (this.projectionWarned !== name) {
      this.projectionWarned = name
      devWarn(
        `[oas-map] projection "${name}" 未注册（可 import '@oas-ui/ui/data/map/projections' 或用 registerMapProjection 注册），已回落墨卡托`,
      )
    }
    return mercatorRaw
  }

  protected override update(): void {
    const svg = this.shadow.querySelector<SVGSVGElement>('svg')
    const legend = this.shadow.querySelector<HTMLElement>('[part="legend"]')
    const empty = this.shadow.querySelector<HTMLElement>('[part="empty"]')
    const insetsEl = this.shadow.querySelector<HTMLElement>('[part="insets"]')
    if (!svg || !legend || !empty || !insetsEl) return

    // aria-label：宿主属性优先，缺省走 i18n（translator 切换时基类自动触发 update 重刷）
    svg.setAttribute('aria-label', this.getAttribute('aria-label') ?? this.t('map.ariaLabel'))

    const fc = this.resolveGeoJson()
    if (!fc) {
      svg.removeAttribute('width')
      svg.removeAttribute('height')
      svg.innerHTML = ''
      legend.hidden = true
      empty.hidden = false
      empty.textContent = this.t('map.noData')
      // 空态帧无 inset 窗可给：小窗随 update 同生命周期清空（与主图口径一致）
      this.clearInsets(insetsEl)
      this.lastRenderWidth = 0
      // 空态帧不成立：投影引用失效（project() 返回 null），不派发渲染帧事件
      this.frameProjection = null
      return
    }
    empty.hidden = true

    // 坐标直出 px：按渲染容器（wrapper）当前内容宽算投影——量宿主 clientWidth 会把宿主
    // padding 计入，svg width:100% 是 wrapper 内容宽，两侧错位导致地图右缘被裁（实测
    // 20px padding 裁 18.7px）。SSR / 隐藏态无布局 → 回退默认渲染宽，水合或可见后 RO
    // 触发重绘对齐真实尺寸。
    const wrapper = this.shadow.querySelector<HTMLElement>('[part="wrapper"]')!
    const renderWidth = wrapper.clientWidth > 0 ? wrapper.clientWidth : DEFAULT_MAP_WIDTH
    this.lastRenderWidth = renderWidth

    const rawProj = this.resolveRawProjection()
    const proj = createProjection(fc, renderWidth, null, VIEWBOX_PAD_RATIO, rawProj)
    // 退化几何（全部点重合 / 无有效坐标点 → 数据帧宽高为 0）投影帧无法成立：统一回落
    // 空态分支（含 devWarn，同一数据帧内只告警一次），不渲染空白块
    if (!proj) {
      if (!this.projWarned) {
        this.projWarned = true
        devWarn('[oas-map] geojson 无有效面要素坐标（空环 / 退化几何），已按空态渲染')
      }
      svg.removeAttribute('width')
      svg.removeAttribute('height')
      svg.innerHTML = ''
      legend.hidden = true
      empty.hidden = false
      empty.textContent = this.t('map.noData')
      this.clearInsets(insetsEl)
      this.frameProjection = null
      return
    }
    svg.setAttribute('width', String(proj.svgWidth))
    svg.setAttribute('height', String(proj.svgHeight))

    const locale = this.currentLocale()
    const regionKey = this.getAttr('region-key', 'name').trim() || 'name'
    const bins = normalizeBins(this.numAttr('bins'))
    const colors = this.colorsProp
    const values = this.valuesProp ?? {}
    const extent = valueExtent(values)

    // 区域层：每 feature 一条 path（全部环保留为子路径），title 承载区域名 + 数值
    let inner = ''
    let hasValueCount = 0
    for (const feature of fc.features) {
      const built = this.regionPathHtml(feature, proj, { regionKey, values, extent, bins, colors, locale })
      if (!built) continue
      if (built.hasValue) hasValueCount++
      inner += built.html
    }

    // 插图小窗配置归一（非法项 devWarn 一次）→ 每窗在主图上画区域虚线指示框
    const frames = this.resolveInsetFrames(renderWidth)
    for (const frame of frames) {
      const rect = insetIndicatorRect(frame.region, proj)
      if (!rect) continue
      inner +=
        `<rect class="inset-indicator" data-inset-index="${frame.index}"` +
        ` x="${escapeAttr(rect.x)}" y="${escapeAttr(rect.y)}"` +
        ` width="${escapeAttr(rect.width)}" height="${escapeAttr(rect.height)}"></rect>`
    }
    svg.innerHTML = inner

    // 小窗渲染（每窗独立投影帧，随 update 同生命周期重建；SSR 快照路径共用同一模板）
    this.renderInsetWindows(insetsEl, fc, frames, { regionKey, values, extent, bins, colors, locale, raw: rawProj })

    // 图例：有数据时按模式渲染（连续渐变条 / bins 档位色块），legend="false" 关闭
    const legendOn = this.getAttr('legend', 'true').trim().toLowerCase() !== 'false'
    if (legendOn && hasValueCount > 0 && extent !== null) {
      legend.hidden = false
      legend.innerHTML =
        bins > 0 ? this.legendBinsHtml(bins, extent, locale, colors) : this.legendContinuousHtml(extent, locale, colors)
    } else {
      legend.hidden = true
      legend.innerHTML = ''
    }

    // 渲染帧锁定 + 派发 oas-map-render（每帧一次，供气泡 / 打点等覆盖层用 project() 重定位；
    // 空态帧无投影可给，不派发——空态分支已提前 return）
    this.frameProjection = proj
    const detail: MapRenderDetail = {
      svgWidth: proj.svgWidth,
      svgHeight: proj.svgHeight,
      project: (lon: number, lat: number) => this.project(lon, lat),
    }
    this.emit('map-render', detail)
  }

  /**
   * @apiMethod 当前渲染帧的经纬度 → svg 像素坐标投影。返回坐标与最近一次渲染的 path 坐标
   * 同帧同精度（数据换新 / 容器 resize 重绘后自动跟随新帧）；未渲染 / 空态帧 / 非有限
   * 经纬度返回 null。超界纬度分投影口径：内置墨卡托夹到 ±85.05° 后仍返回坐标（与渲染
   * 一致）；equirectangular / natural-earth 及自定义 raw 按各自定义计算、组件不做钳制
   * （超出 ±90° 属非法数据）；raw 返回 null 时 project 对有限经纬度同样返回 null。
   * 配合 `oas-map-render` 事件使用：覆盖层（气泡 / 打点）在该事件后用 `detail.project`
   * 批量重定位。
   */
  project(lon: number, lat: number): { x: number; y: number } | null {
    const proj = this.frameProjection
    if (!proj || typeof lon !== 'number' || typeof lat !== 'number') return null
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null
    return proj.project(lon, lat)
  }

  /** 点击委托：现场从 data-key + 当前 geojson/values 解析 detail（无实例状态，水合路径同样可用）；
   *  小窗区域 path（data-inset 属性）另附 inset / insetIndex 字段 */
  private handleRegionClick = (e: Event): void => {
    const target = e.target as Element | null
    const region = target?.closest?.('.region') as SVGPathElement | null
    if (!region || !region.classList.contains('region')) return
    const key = region.getAttribute('data-key')
    const feature = key !== null ? this.findFeatureByKey(key) : null
    const rawValue = key !== null && this.valuesProp ? this.valuesProp[key] : undefined
    const value = typeof rawValue === 'number' && Number.isFinite(rawValue) ? rawValue : null
    // 小窗归属：data-inset="窗序号"，主图区域无该属性（detail 形态保持不变）
    const insetAttr = region.getAttribute('data-inset')
    const insetIndex = insetAttr !== null ? Number(insetAttr) : null
    const inset = insetIndex !== null && Number.isInteger(insetIndex) && insetIndex >= 0
    this.emit('region-click', {
      key,
      properties: feature?.properties ?? null,
      value,
      ...(inset ? { inset: true, insetIndex: insetIndex as number } : {}),
    } satisfies MapRegionClickDetail)
  }

  /**
   * 单 feature → 区域 path HTML（主图与小窗共用同一构建口径：fill 色阶 / evenodd /
   * data-key / data-has-value / 原生 title；`insetIndex` 非 null 时附 `data-inset`
   * 窗归属标记）。d 为空串（无有效环）返回 null = 跳过该要素。
   */
  private regionPathHtml(
    feature: GeoFeature,
    proj: MapProjection,
    o: {
      regionKey: string
      values: MapValues
      extent: { min: number; max: number } | null
      bins: number
      colors: [string, string] | null
      locale: string
      insetIndex?: number
    },
  ): { html: string; hasValue: boolean } | null {
    const d = featureToPath(feature, proj)
    if (d === '') return null
    const key = regionKeyOf(feature, o.regionKey)
    const rawValue = key !== null ? o.values[key] : undefined
    const hasValue = key !== null && typeof rawValue === 'number' && Number.isFinite(rawValue) && o.extent !== null
    const name = this.regionNameOf(feature, o.regionKey, key)
    const fill = hasValue
      ? this.fillExprFor(rawValue as number, o.extent!, o.bins, o.colors)
      : 'var(--oas-color-bg-hover)'
    const titleText = hasValue
      ? `${name} ${formatMapValue(rawValue as number, o.locale)}`
      : `${name} ${this.t('map.noData')}`
    const html =
      // fill-rule="evenodd"：洞与嵌套岛的覆盖次数奇偶性决定填色，环绕向无关——
      // 默认 nonzero 下与外环同向的洞会被填实（map-geometry 头注释的契约由消费端兑现）
      `<path class="region" d="${escapeAttr(d)}" fill="${escapeAttr(fill)}" fill-rule="evenodd"` +
      (hasValue ? ' data-has-value=""' : '') +
      (key !== null ? ` data-key="${escapeAttr(key)}"` : '') +
      (o.insetIndex !== undefined ? ` data-inset="${o.insetIndex}"` : '') +
      `><title>${escapeText(titleText)}</title></path>`
    return { html, hasValue }
  }

  /** insets 配置归一：非法项跳过 + devWarn 一次（同一配置帧不重复告警，重新赋值重置） */
  private resolveInsetFrames(renderWidth: number): MapInsetFrame[] {
    if (!this.insetsProp) return []
    const { insets, invalidCount } = normalizeMapInsets(this.insetsProp, renderWidth)
    if (invalidCount > 0 && !this.insetWarned) {
      this.insetWarned = true
      devWarn(
        `[oas-map] insets 配置含 ${invalidCount} 项非法已跳过（最多 ${MAP_INSET_MAX} 窗；每项须为对象：` +
          'region 经纬度矩形 min < max 且经度 ±180 / 纬度 ±90 内，position 为四角位字面量，' +
          'width 为正数，label 为字符串）',
      )
    }
    return insets
  }

  /** 小窗清空（空态帧 / 无有效配置帧：容器隐藏 + 内容清空，与主图口径同生命周期） */
  private clearInsets(insetsEl: HTMLElement): void {
    insetsEl.hidden = true
    insetsEl.innerHTML = ''
  }

  /**
   * 小窗渲染：每窗对 region 用同一 geojson/values 建独立投影帧（createInsetProjection），
   * 区域外要素不渲染（filterFeaturesInRegion 要素级过滤，越界部分由 svg 视口裁剪）；
   * 帧随 update 同生命周期重建。区域矩形已由归一保证非退化，帧不成立的唯一来源是
   * 自定义 raw 对区域角返回 null——跳过该窗不抛错。
   */
  private renderInsetWindows(
    insetsEl: HTMLElement,
    fc: GeoFeatureCollection,
    frames: MapInsetFrame[],
    o: {
      regionKey: string
      values: MapValues
      extent: { min: number; max: number } | null
      bins: number
      colors: [string, string] | null
      locale: string
      raw: MapRawProjection
    },
  ): void {
    if (frames.length === 0) {
      this.clearInsets(insetsEl)
      return
    }
    let html = ''
    for (const frame of frames) {
      const proj = createInsetProjection(frame.region, frame.width, null, o.raw)
      if (!proj) continue
      let inner = ''
      for (const feature of filterFeaturesInRegion(fc, frame.region, o.raw)) {
        const built = this.regionPathHtml(feature, proj, { ...o, insetIndex: frame.index })
        if (!built) continue
        inner += built.html
      }
      html +=
        `<div class="inset pos-${frame.position}" part="inset" data-inset-index="${frame.index}"` +
        ` style="width:${frame.width}px">` +
        (frame.label !== null ? `<div class="inset-label">${escapeText(frame.label)}</div>` : '') +
        // 小窗与主图同为「整图一幅」语义：role=img 命名（label 优先，缺省回落地图名）
        `<svg class="inset-svg" xmlns="http://www.w3.org/2000/svg" role="img" focusable="false"` +
        ` aria-label="${escapeAttr(frame.label ?? this.t('map.ariaLabel'))}"` +
        ` width="${proj.svgWidth}" height="${proj.svgHeight}">${inner}</svg></div>`
    }
    if (html === '') {
      this.clearInsets(insetsEl)
      return
    }
    insetsEl.hidden = false
    insetsEl.innerHTML = html
  }

  /** region-key 匹配的 feature（点击 detail 用；O(features) 单次） */
  private findFeatureByKey(key: string): GeoFeatureCollection['features'][number] | null {
    const fc = this.resolveGeoJson()
    const regionKey = this.getAttr('region-key', 'name').trim() || 'name'
    if (!fc) return null
    for (const feature of fc.features) {
      if (regionKeyOf(feature, regionKey) === key) return feature
    }
    return null
  }

  /** 区域显示名：properties.name 优先，退回区域键值，再退回 aria 缺省（title 不给空名） */
  private regionNameOf(
    feature: GeoFeatureCollection['features'][number],
    regionKey: string,
    key: string | null,
  ): string {
    const props = feature.properties
    const name = props ? props.name : undefined
    if (typeof name === 'string' && name.trim() !== '') return name
    if (key !== null) return key
    if (typeof name === 'number' && Number.isFinite(name)) return String(name)
    return this.t('map.ariaLabel')
  }

  /** 填充表达式：连续模式 t 精确映射；bins 模式取档位代表色（同档同色） */
  private fillExprFor(
    value: number,
    extent: { min: number; max: number },
    bins: number,
    colors: readonly [string, string] | null,
  ): string {
    const t = valueRatio(value, extent.min, extent.max)
    if (bins > 0) {
      const index = binIndex(t, bins)
      return regionFillExpr((index + 0.5) / bins, colors)
    }
    return regionFillExpr(t, colors)
  }

  /** 连续模式图例：渐变条 + 两端数值（min / max，locale 格式化） */
  private legendContinuousHtml(
    extent: { min: number; max: number },
    locale: string,
    colors: readonly [string, string] | null,
  ): string {
    const gradient = escapeAttr(legendGradientExpr(colors))
    return (
      `<span class="legend-item"><span>${escapeText(formatMapValue(extent.min, locale))}</span>` +
      `<span class="legend-bar" part="legend-bar" style="background:${gradient}"></span>` +
      `<span>${escapeText(formatMapValue(extent.max, locale))}</span></span>`
    )
  }

  /**
   * bins 模式图例：每档「色块 + 区间标签」各自成独立 .legend-item——外层 .legend 是
   * flex-wrap，档数多（如 bins=12）时逐项换行不溢出；全部塞单个 inline-flex 容器会
   * 横向溢出（实测 12 档 668px > 容器 574px）。
   */
  private legendBinsHtml(
    bins: number,
    extent: { min: number; max: number },
    locale: string,
    colors: readonly [string, string] | null,
  ): string {
    let html = ''
    for (let i = 0; i < bins; i++) {
      // 档位代表色（同档同色，与区域填充同一表达式族）
      const t = (i + 0.5) / bins
      const swatchFill = regionFillExpr(t, colors)
      const range = binRange(i, bins, extent.min, extent.max)
      const label = `${formatMapValue(range.lo, locale)} – ${formatMapValue(range.hi, locale)}`
      html +=
        `<span class="legend-item"><span class="legend-swatch" part="legend-swatch" style="background:${escapeAttr(swatchFill)}"></span>` +
        `<span>${escapeText(label)}</span></span>`
    }
    return html
  }

  /** 属性 → 数值（非法/缺失 null） */
  private numAttr(name: string): number | null {
    const raw = this.getAttribute(name)
    if (raw === null || raw.trim() === '') return null
    const n = Number(raw)
    return Number.isFinite(n) ? n : null
  }

  /** 归一后的 geojson（attributeChangedCallback 已解析缓存，attribute / property 单一数据源） */
  private resolveGeoJson(): GeoFeatureCollection | null {
    return this.geojsonProp
  }

  /**
   * 数值格式化的生效 locale（resolveElementLocale 统一链：下划线别名归一 + BCP 47 规范化 +
   * Intl 支持度校验；自身 > config-provider > 全局，非法标签安全回落不抛错）
   */
  private currentLocale(): string {
    return resolveElementLocale(this, this.getAttr('locale'))
  }
}

/**
 * 留白 = 数据外延 × 该比例（相对值，与投影数据单位无关）：
 * 数据占可视域 1/(1+2×ratio)，0.04 → 数据约 92.6%、四周各留数据外延 4%，
 * 区域描边与 hover 加粗不出界。禁止改回绝对单位——投影空间是墨卡托弧度，
 * 绝对留白在世界地图（6.28 rad）与小省图（0.0003 rad）下行为天差地别。
 */
const VIEWBOX_PAD_RATIO = 0.04

/**
 * 坐标直出 px 的缺省渲染宽（px）：宿主无布局（SSR / display:none / happy-dom）时
 * clientWidth 为 0 的回退口径——水合或可见后 ResizeObserver 触发重绘对齐真实尺寸。
 */
const DEFAULT_MAP_WIDTH = 520

/** NumberFormat 缓存（locale 键控，FIFO 上限淘汰，防宿主持续注入不同非法 locale 撑爆内存） */
const VALUE_FORMATTER_CACHE_MAX = 64
const valueFormatterCache = new Map<string, Intl.NumberFormat>()

/** 构造（或复用）数值 formatter；非法 locale 回退一次 en-US，Intl 整体不可用再退化 toFixed */
function valueFormatterFor(locale: string): Intl.NumberFormat {
  const cached = valueFormatterCache.get(locale)
  if (cached) return cached
  const options: Intl.NumberFormatOptions = { maximumFractionDigits: 2 }
  let formatter: Intl.NumberFormat
  try {
    formatter = new Intl.NumberFormat(locale, options)
  } catch {
    try {
      formatter = new Intl.NumberFormat('en-US', options)
    } catch {
      formatter = { format: (value: number) => value.toFixed(2) } as unknown as Intl.NumberFormat
    }
  }
  if (valueFormatterCache.size >= VALUE_FORMATTER_CACHE_MAX) {
    const oldest = valueFormatterCache.keys().next().value
    if (oldest !== undefined) valueFormatterCache.delete(oldest)
  }
  valueFormatterCache.set(locale, formatter)
  return formatter
}

/**
 * 数值文案：千分位分组 + 最多 2 位小数（如 `3,600` / `44.16`）。
 * 非有限值直接字符串化（渲染层哨兵）；非法 locale 固定回退 en-US 不抛错。
 * 与 chart 的 formatChartValue 协议相同但物理隔离：避免 map 基础链携带 chart 的
 * 标签布局字节（批次边界即 tree-shaking 边界）。
 */
function formatMapValue(value: number, locale: string): string {
  if (!Number.isFinite(value)) return String(value)
  return valueFormatterFor(locale).format(value)
}
